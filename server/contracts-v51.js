// Goku CRM V5.1 · Hợp đồng V5.1 (link báo giá, phát sinh nghiệm thu, nhắc công nợ, chuyển Kế toán)
//  1) Ẩn % / tiền hoa hồng Sales & MKT với Admin (admin, project_admin) ngay tại MÁY CHỦ (field-guard).
//     % hoa hồng do Sales Director điền (API riêng) hoặc tự lấy theo Chính sách hoa hồng khi hợp đồng mới chưa có %.
//  2) Phát sinh nghiệm thu thực tế: nhiều dòng tăng / giảm → tính lại giá trị HĐ, VAT, lịch thanh toán còn lại và
//     cộng / trừ vào giá trị Cơ hội của Sales (deal.acceptanceAdjust, deal.priceAfterAcceptance – giữ nguyên giá báo giá gốc).
//  3) Hồ sơ đã hoàn thiện (Admin xác nhận) → chuyển Kế toán → nháp có file → Chờ xác nhận → Khách xác nhận → Xuất chính thức.
//  4) Nhắc Sales theo dõi thu công nợ (trước hạn N ngày, đúng hạn, quá hạn) – chỉ khi hồ sơ đã hoàn thiện, không nhắc trùng.
import express from 'express';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { db, audit } from './db.js';
import { peek, getKey, serverUpdate, PREPARERS } from './state.js';
import { registerFieldGuard, stripRecord } from './field-guard.js';
import { makeScope } from './scope.js';
import { notifyUsers } from './push.js';
import { saveUpload, fileRow, openFile, MAX_FILE } from './mkt.js';
import { salesCalc } from './commission.js';
import { ACC_STEPS, accStepOf, acceptanceSum, contractMoney, rebalanceSchedule, setContractHooks, lineHasVat } from './workflow.js';
import { mount58, payTerms } from './contracts-v58.js';
import { autoReceiptOnDraft, autoReceiptOnIssue } from './contracts-v515.js';
import { mount515 } from './contracts-v515.js'; // V5.15: trạng thái đợt thanh toán Hoá đơn nháp → Chờ thanh toán → Đã thanh toán // V5.8: lịch thanh toán theo mốc chứng từ, ngày dự kiến tiền về, đối trừ đúng đợt
import { mountOrphans } from './receipt-orphans.js'; // V5.10.1: sửa phiếu thu trỏ tới hợp đồng không còn
import { mount59 } from './contracts-v59.js'; // V5.9: nhập / xuất dữ liệu hợp đồng (Lark Base .base, Excel)

// ---------- Vai trò (hằng số dùng chung – thêm 'bod' (Ban giám đốc) vào VIEW khi có vai trò này) ----------
/** Không được nhìn % / số tiền hoa hồng Sales & MKT trong hợp đồng */
export const COMMISSION_HIDDEN_ROLES = ['admin', 'project_admin'];
/** Được sửa % hoa hồng của hợp đồng */
export const COMMISSION_EDIT_ROLES = ['sales_director'];
/** Được xem % hoa hồng (Kế toán xem để chi; Sales xem hợp đồng của mình theo phạm vi dữ liệu) */
export const COMMISSION_VIEW_ROLES = ['sales_director', 'accountant', 'sales_lead', 'sales', 'bod'];
/** Bên kinh doanh xác nhận hợp đồng / hoá đơn nháp với khách (cùng Admin hồ sơ) */
export const SALES_CONFIRM_ROLES = ['sales', 'sales_lead', 'sales_director', 'bod', 'admin']; // V5.12: Admin bán hàng · V5.4: BOD bán hàng – xác nhận với khách, nhận nhắc công nợ deal mình đứng tên
export const COMMISSION_FIELDS = ['commissionRate', 'marketingShare', 'mktRate', 'commissionRateSource', 'commissionLog', 'commissionBy', 'commissionAt'];
const hideCommission = user => COMMISSION_HIDDEN_ROLES.includes(user?.role);
registerFieldGuard('contracts', COMMISSION_FIELDS, hideCommission);
// % hoa hồng cũ trên Cơ hội (V2.2) cũng là hoa hồng → ẩn với Admin như trong hợp đồng
registerFieldGuard('deals', ['commissionRate', 'marketingShare'], hideCommission);

export const DOC_ITEMS = [
  { id: 'contract', label: 'Hợp đồng / phụ lục đã soạn đúng báo giá' },
  { id: 'legal', label: 'Thông tin pháp lý bên A (MST, địa chỉ, người đại diện)' },
  { id: 'schedule', label: 'Lịch thanh toán & điều kiện từng đợt' },
  { id: 'acceptance', label: 'Hồ sơ nghiệm thu / bàn giao (nếu có)' }
];
const FILE_KINDS = { draft_contract: 'Hợp đồng nháp', draft_invoice: 'Hoá đơn nháp', official_contract: 'Hợp đồng chính thức', official_invoice: 'Hoá đơn chính thức', customer_confirm: 'Khách xác nhận xuất hoá đơn', other: 'Hồ sơ khác' };
const ACTIONS = {
  submit: { from: ['drafting'], to: 'accounting', roles: PREPARERS, text: 'Admin hồ sơ chuyển Kế toán' },
  recall: { from: ['accounting'], to: 'drafting', roles: [...PREPARERS, 'accountant'], text: 'Trả lại Admin hồ sơ', note: true },
  send_confirm: { from: ['accounting'], to: 'confirming', roles: ['accountant', 'admin'], text: 'Kế toán gửi nháp – chờ xác nhận với khách', files: 'draft_' },
  customer_ok: { from: ['confirming'], to: 'confirmed', roles: [...PREPARERS, ...SALES_CONFIRM_ROLES], text: 'Khách đã xác nhận nháp' },
  need_fix: { from: ['confirming', 'confirmed'], to: 'accounting', roles: [...PREPARERS, ...SALES_CONFIRM_ROLES, 'accountant'], text: 'Yêu cầu Kế toán sửa nháp', note: true },
  issue: { from: ['confirmed'], to: 'official', roles: ['accountant', 'admin'], text: 'Kế toán xuất chính thức', files: 'official_' }
};

const list = v => Array.isArray(v) ? v : [];
const err = (m, status = 400) => Object.assign(new Error(m), { status });
const norm = v => String(v ?? '').normalize('NFC').trim().toLowerCase();
const vnNow = () => new Date(Date.now() + 7 * 3600e3);
const vnDay = (d = vnNow()) => d.toISOString().slice(0, 10);
const fmt = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
const VND = n => Math.round(Number(n) || 0).toLocaleString('vi-VN') + ' đ';
const nowIso = () => new Date().toISOString();
const rid = p => p + crypto.randomBytes(5).toString('hex');
const users = () => db.prepare('SELECT id, name, username, role, active FROM users WHERE active=1').all();
const byRole = (us, roles) => us.filter(u => roles.includes(u.role)).map(u => u.id);
const byName = (us, name) => us.filter(u => name && [norm(u.name), norm(u.username)].includes(norm(name))).map(u => u.id);

db.exec(`CREATE TABLE IF NOT EXISTS contract51_config (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS contract51_reminder_log (k TEXT PRIMARY KEY, user_id INTEGER, sent_at TEXT NOT NULL DEFAULT (datetime('now')));`);
const CFG_DEFAULT = { remindDays: 3, overdueEvery: 3 };
export function reminderConfig() {
  const r = db.prepare("SELECT v FROM contract51_config WHERE k='reminders'").get();
  let v = {}; try { v = r ? JSON.parse(r.v) : {}; } catch {}
  return { ...CFG_DEFAULT, ...v };
}

// ---------- % hoa hồng theo Chính sách (hợp đồng mới chưa có %) ----------
export function policyRate(c, get = getKey) {
  const calc = salesCalc(), pol = calc.policy(get('commissionPolicy'));
  if (!pol.enabled) return 0;
  const contracts = list(get('contracts')), receipts = list(get('receipts'));
  const type = calc.TYPES[c.dealType] ? c.dealType : calc.dealType(c, contracts, receipts, pol).type;
  const ym = vnDay().slice(0, 7), u = users().find(x => [calc.norm(x.name), calc.norm(x.username)].includes(calc.norm(c.sales)));
  if (u && u.role === 'bod' && !pol.bodCommission) return 0; // V5.4: BOD đứng tên – mặc định không tính hoa hồng Sales
  let tier = pol.noTargetTier;
  const tgt = calc.monthTarget(get('salesPlan') || {}, ym, u ? { id: u.id, name: u.name } : c.sales);
  if (tgt > 0) {
    const rev = contracts.filter(x => String(x.id) !== String(c.id) && calc.norm(x.sales) === calc.norm(c.sales) && calc.recognized(x, receipts).slice(0, 7) === ym).reduce((s, x) => s + calc.base(x), 0);
    tier = calc.tierFor(pol, rev / tgt * 100);
  }
  return Number((pol.tiers[tier] || { rates: {} }).rates[type]) || 0;
}
setContractHooks({ policyRate });

// ---------- Truy cập ----------
function scopeOf(user) { return makeScope(user, peek); }
function loadContract(user, id) {
  const c = list(peek('contracts')).find(x => String(x.id) === String(id));
  if (!c) throw err('Không tìm thấy hợp đồng.', 404);
  if (user.role !== 'admin' && !scopeOf(user).visibleIds('contracts').has(String(c.id))) throw err('Không có quyền với hợp đồng này.', 403);
  return c;
}
/** Sửa 1 hợp đồng tại máy chủ (trong giao dịch, luồng tự động chạy sau đó) → trả bản đã lọc theo người xem */
function updateContract(user, id, fn) {
  serverUpdate('contracts', arr => {
    const c = (arr || []).find(x => String(x.id) === String(id));
    if (!c) throw err('Không tìm thấy hợp đồng.', 404);
    fn(c, arr);
    c.updatedBy = user.name; c.updatedAt = nowIso();
    return arr;
  }, user.username);
  const c = list(peek('contracts')).find(x => String(x.id) === String(id));
  return stripRecord('contracts', c, user);
}
const pushLog = (c, field, entry, max = 200) => { c[field] = list(c[field]).concat([{ at: nowIso(), ...entry }]).slice(-max); };
const covered = (c, statuses = null) => list(peek('receipts')).filter(r => String(r.contractId) === String(c.id) && (statuses ? statuses.includes(r.status) : r.status !== 'Đã huỷ')).reduce((n, r) => n + (Number(r.amount) || 0), 0);
function notifyFlow(actor, ids, payload) {
  const uniq = [...new Set(ids.filter(id => id && id !== actor?.id))];
  if (uniq.length) notifyUsers(uniq, 'contract_flow', payload, getKey);
}

// ---------- Phát sinh nghiệm thu ----------
// V5.3: mỗi dòng có số lượng, đơn giá, thành tiền (trước VAT), % VAT riêng (0/5/8/10 hoặc tự nhập 0–100), tiền VAT, sau VAT.
// Dòng cũ V5.1 không có `vatRate` → giữ nguyên (VAT theo % VAT hợp đồng) cho tới khi người sửa chọn % VAT cho dòng đó.
const money = v => Math.round(Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0);
const vatOf = v => (v === 'KCT' ? 0 : Number(v) || 0);
function cleanLines(lines, old, user) {
  if (!Array.isArray(lines)) throw err('Danh sách phát sinh không hợp lệ.');
  if (lines.length > 200) throw err('Tối đa 200 dòng phát sinh.');
  const prev = new Map(list(old).map(x => [String(x.id), x]));
  return lines.map((x, i) => {
    const content = String(x?.content || '').trim().slice(0, 300);
    const kind = x?.kind === 'dec' ? 'dec' : 'inc';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(x?.date || '')) ? String(x.date) : '';
    const note = String(x?.note || '').trim().slice(0, 500);
    const unit = String(x?.unit || '').trim().slice(0, 20);
    let qty = x?.qty === undefined || x?.qty === null || x?.qty === '' ? 1 : Number(String(x.qty).replace(',', '.'));
    if (!Number.isFinite(qty) || qty <= 0 || qty > 1e6) throw err(`Dòng phát sinh ${i + 1}: số lượng không hợp lệ.`);
    qty = Math.round(qty * 100) / 100;
    const hasUnit = x?.unitPrice !== undefined && x?.unitPrice !== null && x?.unitPrice !== '';
    const given = x?.amount !== undefined && x?.amount !== null && x?.amount !== '' ? money(x.amount) : 0;
    // Thành tiền gửi lên được ưu tiên (người dùng có thể nhập thẳng thành tiền); thiếu thành tiền → SL × đơn giá
    let unitPrice = hasUnit ? money(x.unitPrice) : 0, amount = given || Math.round(qty * unitPrice);
    if (!hasUnit || Math.abs(Math.round(qty * unitPrice) - amount) > Math.max(1, Math.ceil(qty))) unitPrice = Math.round(amount / qty);
    if (!content) throw err(`Dòng phát sinh ${i + 1}: chưa nhập nội dung.`);
    if (!(amount > 0) || amount > 1e13) throw err(`Dòng phát sinh ${i + 1}: số tiền không hợp lệ.`);
    const id = x?.id && prev.has(String(x.id)) ? String(x.id) : rid('ps_');
    const p = prev.get(id);
    let vatRate, vatFixed;
    // V5.18: "Khác…" = nhập VAT bằng SỐ TIỀN (vatFixed). Lưu kèm % VAT chính xác = tiền VAT ÷ thành tiền để mọi phép tính dùng % ra đúng số tiền đã nhập.
    const fx = x?.vatFixed;
    if (fx !== undefined && fx !== null && fx !== '') {
      vatFixed = money(fx);
      if (!Number.isFinite(vatFixed) || vatFixed < 0 || vatFixed > amount) throw err(`Dòng phát sinh ${i + 1}: tiền VAT phải từ 0 đến thành tiền trước VAT.`);
      vatRate = vatFixed * 100 / amount;
      for (let k = 0; k < 6 && Math.round(amount * vatRate / 100) !== vatFixed; k++) vatRate += (vatFixed - Math.round(amount * vatRate / 100)) * 50 / amount; // chống sai số dấu phẩy động
    }
    else if (x?.vatRate === 'hd') vatRate = undefined; // V5.15: chọn rõ "Theo % VAT HĐ" (tỷ lệ thực của HĐ, kể cả HĐ nhập VAT bằng số tiền)
    else if (x?.vatRate === undefined || x?.vatRate === null || x?.vatRate === '') vatRate = p && lineHasVat(p) ? p.vatRate : undefined; // dòng cũ không gửi % → giữ như trước
    else {
      vatRate = vatOf(x.vatRate);
      // V5.9.1: dòng nhập từ Lark có % VAT chính xác (VAT hỗn hợp / suy từ giá trị nghiệm thu thực tế, có thể âm) – giữ nguyên khi không đổi
      const keep = p && lineHasVat(p) && Number.isFinite(vatRate) && Math.abs(vatRate - Number(p.vatRate)) < 0.005;
      if (keep) vatRate = Number(p.vatRate);
      else { if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100) throw err(`Dòng phát sinh ${i + 1}: % VAT từ 0 đến 100.`); vatRate = Math.round(vatRate * 100) / 100; }
    }
    const row = { id, content, kind, qty, unit, unitPrice, amount, date, note, by: p?.by || user.name, at: p?.at || nowIso() };
    if (vatRate !== undefined) { row.vatRate = vatRate; row.vatAmount = Math.round(amount * vatRate / 100); row.totalAmount = amount + row.vatAmount; }
    if (vatFixed !== undefined) row.vatFixed = vatFixed;
    const sig = r => JSON.stringify([r.content, r.kind, r.amount, r.date, r.note, r.qty ?? 1, r.unit || '', r.unitPrice ?? r.amount, lineHasVat(r) ? r.vatRate : null, r.vatFixed ?? null]);
    if (p && sig(p) !== sig(row)) { row.updatedBy = user.name; row.updatedAt = nowIso(); }
    else if (p?.updatedBy) { row.updatedBy = p.updatedBy; row.updatedAt = p.updatedAt; }
    return row;
  });
}
const lineText = x => `${x.kind === 'dec' ? '−' : '+'}${VND(x.amount)}${x.vatFixed != null ? ` (VAT ${VND(x.vatFixed)})` : lineHasVat(x) ? ` (VAT ${x.vatRate}%)` : ''} · ${x.content}`;
export function setAcceptance(user, id, lines) {
  if (!PREPARERS.includes(user.role)) throw err('Chỉ Admin hồ sơ được sửa phát sinh nghiệm thu.', 403);
  const c0 = loadContract(user, id);
  if (c0.status === 'Đã huỷ') throw err('Hợp đồng đã huỷ.');
  const rows = cleanLines(lines, c0.acceptance, user);
  return updateContract(user, id, c => {
    const oldLines = list(c.acceptance), oldAcc = Number(c.acceptanceTotal) || 0, newAcc = acceptanceSum(rows);
    if (c.grossValue == null || c.grossValue === '') c.grossValue = Math.max(0, (Number(c.value) || 0) + (Number(c.discount) || 0) - oldAcc);
    const oldTotal = Number(c.total) || contractMoney(c).total;
    // V5.15: HĐ nhập VAT bằng SỐ TIỀN → % VAT thực = tiền VAT ÷ giá trị trước VAT của HĐ gốc (không tính phần phát sinh),
    // để dòng "Theo % VAT HĐ" (nghiệm thu thiếu / phát sinh) tăng / giảm VAT đúng tỷ lệ đó; HĐ gốc vẫn ra đúng số tiền VAT đã nhập.
    const manual = c.vatManual !== undefined && c.vatManual !== null && c.vatManual !== '' && Number.isFinite(Number(c.vatManual));
    if (manual) { const base = Math.max(0, (Number(c.grossValue) || 0) - Math.min(Number(c.grossValue) || 0, Number(c.discount) || 0)); c.vatRate = base > 0 ? Math.max(0, Math.round(Number(c.vatManual))) * 100 / base : 0; }
    const m = contractMoney({ ...c, acceptance: rows, acceptanceTotal: newAcc });
    if ((Number(c.grossValue) || 0) - (Number(c.discount) || 0) + newAcc < 0) throw err('Tổng phần giảm lớn hơn giá trị hợp đồng.');
    const got = covered(c, ['Đã xác nhận']);
    if (m.total + 1 < got) throw err(`Tổng sau phát sinh (${VND(m.total)}) nhỏ hơn số tiền đã thu (${VND(got)}).`);
    // nhật ký: thêm / sửa / xoá từng dòng
    const before = new Map(oldLines.map(x => [String(x.id), x])), after = new Map(rows.map(x => [x.id, x]));
    const notes = [];
    for (const x of rows) { const p = before.get(x.id); if (!p) notes.push('Thêm ' + lineText(x)); else if (x.updatedAt && x.updatedAt !== p.updatedAt) notes.push('Sửa ' + lineText(p) + ' → ' + lineText(x)); }
    for (const p of oldLines) if (!after.has(String(p.id))) notes.push('Xoá ' + lineText(p));
    if (!notes.length) return;
    c.schedule = rebalanceSchedule(c.schedule, oldTotal, m.total, covered(c));
    c.acceptance = rows; c.acceptanceTotal = newAcc;
    c.value = m.value; c.vatAmount = m.vatAmount; c.total = m.total;
    pushLog(c, 'acceptanceLog', { by: user.name, text: notes.join(' · ').slice(0, 900), total: newAcc, before: oldAcc });
    audit(user.username, 'contracts', 'acceptance', c.id, `${c.code || ''}: phát sinh ${oldAcc} → ${newAcc}`);
  });
}

/**
 * V5.3 · Tổng hợp giá trị: HĐ gốc / phát sinh / tổng (trước VAT, VAT, sau VAT), đã thanh toán (phiếu thu Đã xác nhận),
 * đang chờ xác nhận, còn lại = tổng − đã thanh toán. `total` trùng `c.total` (dùng cho công nợ, nhắc thu, lịch thanh toán).
 */
export function contractSummary(c, receipts = list(peek('receipts'))) {
  const m = contractMoney(c), rs = receipts.filter(r => String(r.contractId) === String(c.id));
  const sum = st => rs.filter(r => r.status === st).reduce((n, r) => n + (Number(r.amount) || 0), 0);
  const paid = sum('Đã xác nhận'), pending = sum('Chờ xác nhận');
  return {
    base: { value: m.baseValue, vat: m.baseVat, total: m.baseValue + m.baseVat },
    acceptance: { value: m.accNet, vat: m.accVat, total: m.accNet + m.accVat, lines: list(c.acceptance).length },
    total: { value: m.value, vat: m.vatAmount, total: m.total },
    paid, pending, remaining: Math.max(0, m.total - paid)
  };
}

// ---------- Hồ sơ hoàn thiện ----------
export function setDocs(user, id, b = {}) {
  if (!PREPARERS.includes(user.role)) throw err('Chỉ Admin hồ sơ xác nhận hồ sơ.', 403);
  const c0 = loadContract(user, id);
  if (c0.status === 'Đã huỷ') throw err('Hợp đồng đã huỷ.');
  const checklist = {}; for (const d of DOC_ITEMS) checklist[d.id] = !!b.checklist?.[d.id];
  const complete = b.complete === true;
  if (complete && DOC_ITEMS.some(d => !checklist[d.id])) throw err('Đánh dấu đủ các mục hồ sơ trước khi xác nhận hoàn thiện.');
  return updateContract(user, id, c => {
    const was = c.docsComplete === true;
    c.docsChecklist = checklist; c.docsNote = String(b.note ?? c.docsNote ?? '').trim().slice(0, 500);
    c.docsComplete = complete;
    if (complete && !was) { c.docsCompleteBy = user.name; c.docsCompleteAt = nowIso(); }
    if (!complete && was) { delete c.docsCompleteBy; delete c.docsCompleteAt; }
    if (complete !== was) pushLog(c, 'docsLog', { by: user.name, text: complete ? 'Xác nhận hồ sơ đã hoàn thiện' : 'Bỏ xác nhận hồ sơ hoàn thiện' });
  });
}

// ---------- % hoa hồng (Sales Director) ----------
export function setCommission(user, id, b = {}) {
  if (!COMMISSION_EDIT_ROLES.includes(user.role)) throw err('Chỉ Sales Director được sửa % hoa hồng.', 403);
  loadContract(user, id);
  const pct = v => { const n = Number(v); if (!Number.isFinite(n) || n < 0 || n > 100) throw err('% hoa hồng phải từ 0 đến 100.'); return Math.round(n * 1000) / 1000; };
  return updateContract(user, id, c => {
    const parts = [];
    if ('commissionRate' in b) {
      if (b.commissionRate === '' || b.commissionRate === null) { c.commissionRate = policyRate(c); c.commissionRateSource = 'policy'; parts.push(`% Sales theo chính sách (${c.commissionRate}%)`); }
      else { const v = pct(b.commissionRate); if (v !== Number(c.commissionRate) || c.commissionRateSource !== 'director') parts.push(`% Sales ${c.commissionRate ?? '—'}% → ${v}%`); c.commissionRate = v; c.commissionRateSource = 'director'; }
    }
    if ('mktRate' in b) {
      if (b.mktRate === '' || b.mktRate === null) { if (c.mktRate !== undefined) parts.push('% MKT theo cấu hình Marketing'); delete c.mktRate; }
      else { const v = pct(b.mktRate); if (v !== c.mktRate) parts.push(`% MKT ${c.mktRate ?? 'theo cấu hình'} → ${v}%`); c.mktRate = v; }
    }
    if (!parts.length) return;
    c.commissionBy = user.name; c.commissionAt = nowIso();
    pushLog(c, 'commissionLog', { by: user.name, text: parts.join(' · ') });
    audit(user.username, 'contracts', 'commission', c.id, parts.join(' · '));
  });
}

// ---------- Chuyển bước Kế toán ----------
export function stepAction(user, id, action, b = {}) {
  const a = ACTIONS[action];
  if (!a) throw err('Thao tác không hợp lệ.');
  const c0 = loadContract(user, id);
  if (c0.status === 'Đã huỷ') throw err('Hợp đồng đã huỷ.');
  if (!a.roles.includes(user.role)) throw err('Vai trò của anh/chị không được thực hiện bước này.', 403);
  const from = accStepOf(c0);
  if (!a.from.includes(from)) throw err('Hợp đồng không ở bước phù hợp (đang ở: ' + STEP_LABEL[from] + ').', 409);
  const note = String(b.note || '').trim().slice(0, 500);
  if (a.note && !note) throw err('Nhập lý do / nội dung cần sửa.');
  if (action === 'submit') {
    if (c0.docsComplete !== true) throw err('Xác nhận "Hồ sơ đã hoàn thiện" trước khi chuyển Kế toán.');
    if (!(Number(c0.value) > 0)) throw err('Hợp đồng chưa có giá trị.');
    const pct = list(c0.schedule).reduce((s, x) => s + (Number(x.percent) || 0), 0);
    if (list(c0.schedule).length && Math.abs(pct - 100) > 0.01) throw err('Lịch thanh toán phải đủ 100% trước khi chuyển Kế toán.');
  }
  if (a.files && !list(c0.accFiles).some(f => String(f.kind).startsWith(a.files))) throw err(a.files === 'draft_' ? 'Đính kèm hợp đồng nháp / hoá đơn nháp trước khi gửi xác nhận.' : 'Đính kèm hợp đồng / hoá đơn chính thức trước khi xác nhận xuất.');
  const out = updateContract(user, id, c => {
    if (accStepOf(c) !== from) throw err('Hợp đồng vừa được người khác chuyển bước – tải lại để xem.', 409);
    c.accStep = a.to; c.accStepAt = nowIso(); c.accStepBy = user.name;
    pushLog(c, 'accLog', { by: user.name, role: user.role, action, from, to: a.to, text: a.text + (note ? ': ' + note : '') });
  });
  audit(user.username, 'contracts', 'step', id, `${c0.code || ''}: ${from} → ${a.to}`);
  // thông báo bổ sung (việc cần làm cho Kế toán / Sales đã tự gửi thông báo "Việc mới")
  const us = users(), label = `${c0.code || ''} · ${c0.customer || ''}`.slice(0, 120);
  const ref = { type: 'contract', id: c0.id }, tag = 'cflow-' + c0.id;
  // V5.21: Kế toán gửi HĐN → tự lập Phiếu thu cho đợt kế tiếp; xuất chính thức → phiếu chuyển "Đã xuất hoá đơn, chờ tiền về"
  if (action === 'send_confirm') { try { autoReceiptOnDraft(user, id); } catch (e) { console.error('[contracts51] tự lập phiếu thu (HĐN):', e.message); } }
  if (action === 'issue') { try { autoReceiptOnIssue(user, id); } catch (e) { console.error('[contracts51] tự lập phiếu thu (xuất HĐ):', e.message); } }
  if (action === 'send_confirm') notifyFlow(user, byRole(us, PREPARERS.filter(r => r !== 'admin')), { title: '📄 Hợp đồng chờ xác nhận với khách', body: `${label}: Kế toán đã gửi nháp. Sales / Admin hồ sơ xác nhận với khách.`, url: '/#contracts', tag, ref });
  if (action === 'customer_ok') notifyFlow(user, byName(us, c0.sales), { title: '✓ Khách đã xác nhận nháp', body: `${label}: chờ Kế toán xuất chính thức.`, url: '/#contracts', tag, ref });
  if (action === 'issue') notifyFlow(user, [...byName(us, c0.sales), ...byRole(us, ['project_admin'])], { title: '🏁 Đã xuất hợp đồng / hoá đơn chính thức', body: label, url: '/#contracts', tag, ref });
  if (action === 'need_fix') notifyFlow(user, byName(us, c0.sales), { title: '↺ Nháp hợp đồng cần sửa', body: `${label}: ${note}`.slice(0, 300), url: '/#contracts', tag, ref });
  return out;
}
export const STEP_LABEL = { drafting: 'Admin soạn hồ sơ', accounting: 'Kế toán lập nháp', confirming: 'Chờ xác nhận', confirmed: 'Khách đã xác nhận', official: 'Đã xuất chính thức' };

// ---------- Tệp đính kèm (hợp đồng / hoá đơn nháp & chính thức) ----------
function canUploadKind(user, kind, step) {
  if (!FILE_KINDS[kind]) return false;
  if (user.role === 'admin') return true; // V5.20: Admin đính kèm được mọi loại tệp như Kế toán
  if (kind === 'customer_confirm') return [...PREPARERS, ...SALES_CONFIRM_ROLES, 'accountant'].includes(user.role); // V5.21
  if (user.role === 'accountant') return step !== 'drafting' || kind === 'other';
  if (PREPARERS.includes(user.role)) return kind === 'other';
  return false;
}
export function addFile(user, id, name, buf, kind) {
  const c0 = loadContract(user, id);
  if (!canUploadKind(user, kind, accStepOf(c0))) throw err(user.role === 'accountant' ? 'Chuyển hồ sơ sang Kế toán trước khi đính kèm nháp.' : 'Chỉ Kế toán đính kèm hợp đồng / hoá đơn; Admin hồ sơ đính kèm hồ sơ khác.', 403);
  if (list(c0.accFiles).length >= 60) throw err('Tối đa 60 tệp mỗi hợp đồng.');
  const f = saveUpload(user, name, buf, 'contracts');
  return updateContract(user, id, c => {
    c.accFiles = list(c.accFiles).concat([{ id: f.id, name: f.name, size: f.size, at: f.at, by: user.name, byId: user.id, kind, step: accStepOf(c) }]);
    pushLog(c, 'accLog', { by: user.name, role: user.role, action: 'file', text: `Đính kèm ${FILE_KINDS[kind]}: ${f.name}` });
  });
}
/** V5.21: đính kèm bằng LINK (Drive, Lark…) thay cho tải tệp */
export function addLink(user, id, name, url, kind) {
  const c0 = loadContract(user, id);
  if (!canUploadKind(user, kind, accStepOf(c0))) throw err('Vai trò hoặc bước hiện tại chưa cho phép đính kèm loại tài liệu này.', 403);
  if (list(c0.accFiles).length >= 60) throw err('Tối đa 60 tệp mỗi hợp đồng.');
  url = String(url || '').trim();
  if (!/^https?:\/\/[^\s"'<>]{4,1000}$/i.test(url)) throw err('Link phải bắt đầu bằng http:// hoặc https://.');
  name = String(name || '').replace(/[\r\n]/g, ' ').trim().slice(0, 180) || url.replace(/^https?:\/\//i, '').slice(0, 60);
  return updateContract(user, id, c => {
    c.accFiles = list(c.accFiles).concat([{ id: 'lnk_' + crypto.randomBytes(6).toString('hex'), name, link: url, at: nowIso(), by: user.name, byId: user.id, kind, step: accStepOf(c) }]);
    pushLog(c, 'accLog', { by: user.name, role: user.role, action: 'file', text: `Gắn link ${FILE_KINDS[kind]}: ${name}` });
  });
}
export function removeFile(user, id, fid) {
  const c0 = loadContract(user, id);
  const f = list(c0.accFiles).find(x => String(x.id) === String(fid));
  if (!f) throw err('Không tìm thấy tệp.', 404);
  if (user.role !== 'admin' && f.byId !== user.id) throw err('Chỉ người tải lên được gỡ tệp.', 403);
  if (accStepOf(c0) === 'official' && String(f.kind).startsWith('official_')) throw err('Không gỡ tệp chính thức đã xuất.');
  return updateContract(user, id, c => {
    c.accFiles = list(c.accFiles).filter(x => String(x.id) !== String(fid));
    pushLog(c, 'accLog', { by: user.name, role: user.role, action: 'file', text: `Gỡ tệp ${f.name}` });
  });
}

// ---------- Nhắc Sales theo dõi thu công nợ ----------
export function runDueReminders({ day = vnDay(), dry = false, all = false } = {}) {
  const cfg = reminderConfig(), N = Math.max(0, Math.min(30, Number(cfg.remindDays) || 0)), every = Math.max(1, Number(cfg.overdueEvery) || 3);
  const us = users(), contracts = list(getKey('contracts')), receipts = list(getKey('receipts')), deals = list(peek('deals'));
  const seen = db.prepare('SELECT 1 FROM contract51_reminder_log WHERE k=?'), log = db.prepare('INSERT OR IGNORE INTO contract51_reminder_log(k,user_id) VALUES(?,?)');
  const out = [];
  for (const c of contracts) {
    if (c.docsComplete !== true || c.status === 'Đã huỷ') continue;
    const salesName = c.sales || deals.find(d => String(d.id) === String(c.dealId))?.sales || '';
    const targets = byName(us, salesName).filter(id => us.find(u => u.id === id && SALES_CONFIRM_ROLES.includes(u.role)));
    if (!targets.length) continue;
    // V5.8: phiếu thu đối trừ đúng đợt (stageId); phiếu không gắn đợt phân bổ tuần tự
    const covAll = payTerms().coveredOf(c, receipts);
    for (const [i, s] of list(c.schedule).entries()) {
      const amt = Math.round((Number(c.total) || 0) * (Number(s.percent) || 0) / 100), cov = Math.min(amt, covAll[i] || 0);
      const due = String(s.due || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || cov >= amt - 1) continue;
      const left = Math.round((Date.parse(due) - Date.parse(day)) / 864e5);
      let kind = '';
      if (left > 0 && left <= N) kind = 'before';
      else if (left === 0) kind = 'due';
      else if (left < 0) kind = 'over' + Math.floor((-left - 1) / every);
      if (!kind) continue;
      const title = kind === 'before' ? '📅 Sắp đến hạn thu công nợ' : kind === 'due' ? '💰 Hôm nay đến hạn thu công nợ' : '⚠ Công nợ quá hạn';
      const when = kind === 'before' ? `đến hạn ${fmt(due)} (còn ${left} ngày)` : kind === 'due' ? 'đến hạn hôm nay' : `quá hạn ${-left} ngày (từ ${fmt(due)})`;
      const promise = /^\d{4}-\d{2}-\d{2}$/.test(String(s.expectedDate || '')) && s.expectedDate !== due ? ` Khách hẹn ${fmt(s.expectedDate)}.` : ''; // V5.8
      const payload = { title, body: `${c.code || ''} · ${c.customer || ''}: ${s.label || 'Đợt thanh toán'} ${VND(amt - cov)} ${when} (ngày đến hạn theo HĐ).${promise} Nhắc khách thanh toán & cập nhật ngày khách hẹn chuyển.`, url: '/#contracts', tag: `due51-${c.id}-${s.id}-${kind}`, ref: { type: 'contract', id: c.id } };
      for (const uid of targets) {
        const k = `${c.id}|${s.id}|${due}|${kind}|${uid}`;
        if (!all && seen.get(k)) continue;
        out.push({ userId: uid, contractId: c.id, stageId: s.id, kind, due });
        if (!dry) { log.run(k, uid); notifyUsers([uid], 'payment_due', payload, getKey); }
      }
    }
  }
  if (!dry) db.prepare("DELETE FROM contract51_reminder_log WHERE sent_at < datetime('now','-200 days')").run();
  return { ok: true, day, remindDays: N, sent: out.length, items: out };
}
let lastRun = '';
export function startDueReminderScheduler() {
  if (process.env.REMINDERS_ENABLED === '0') return;
  const tick = () => {
    try {
      const now = vnNow(), day = vnDay(now);
      if (lastRun === day || now.toISOString().slice(11, 16) < (process.env.REMINDER_TIME || '08:00')) return;
      lastRun = day; runDueReminders({ day });
    } catch (e) { console.error('[contracts51 reminders]', e.message); }
  };
  setInterval(tick, 5 * 60000).unref();
  setTimeout(tick, 30000).unref();
}

// ---------- API ----------
export function mount(app, { wrap, requireAuth }) {
  mountOrphans(app, { wrap, requireAuth });
  app.get('/api/contracts51/meta', requireAuth, wrap(req => ({
    ok: true, today: vnDay(), steps: ACC_STEPS, stepLabels: STEP_LABEL, docItems: DOC_ITEMS, fileKinds: FILE_KINDS, reminders: reminderConfig(),
    roles: { hidden: COMMISSION_HIDDEN_ROLES, edit: COMMISSION_EDIT_ROLES, view: COMMISSION_VIEW_ROLES, confirm: SALES_CONFIRM_ROLES, preparers: PREPARERS },
    actions: Object.fromEntries(Object.entries(ACTIONS).map(([k, a]) => [k, { from: a.from, to: a.to, roles: a.roles, note: !!a.note, files: a.files || '' }]))
  })));
  app.post('/api/contracts51/config', requireAuth, wrap(req => {
    if (!['admin', 'sales_director'].includes(req.user.role)) throw err('Chỉ Admin hoặc Sales Director cài đặt nhắc công nợ.', 403);
    const n = Math.round(Number(req.body?.remindDays));
    if (!Number.isFinite(n) || n < 0 || n > 30) throw err('Số ngày nhắc trước hạn từ 0 đến 30.');
    const v = { ...reminderConfig(), remindDays: n };
    db.prepare("INSERT INTO contract51_config(k,v,updated_by,updated_at) VALUES('reminders',?,?,datetime('now')) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_by=excluded.updated_by, updated_at=excluded.updated_at").run(JSON.stringify(v), req.user.username);
    return { ok: true, reminders: v };
  }));
  app.put('/api/contracts51/:id/acceptance', requireAuth, wrap(req => ({ ok: true, contract: setAcceptance(req.user, req.params.id, req.body?.lines) })));
  app.get('/api/contracts51/:id/summary', requireAuth, wrap(req => ({ ok: true, summary: contractSummary(loadContract(req.user, req.params.id)) })));
  app.post('/api/contracts51/:id/docs', requireAuth, wrap(req => ({ ok: true, contract: setDocs(req.user, req.params.id, req.body || {}) })));
  app.post('/api/contracts51/:id/commission', requireAuth, wrap(req => ({ ok: true, contract: setCommission(req.user, req.params.id, req.body || {}) })));
  app.post('/api/contracts51/:id/step', requireAuth, wrap(req => ({ ok: true, contract: stepAction(req.user, req.params.id, String(req.body?.action || ''), req.body || {}) })));
  app.post('/api/contracts51/:id/files', requireAuth, express.raw({ type: () => true, limit: MAX_FILE + 1024 }), wrap(req => {
    const name = decodeURIComponent(String(req.query.name || req.get('x-file-name') || ''));
    return { ok: true, contract: addFile(req.user, req.params.id, name, req.body, String(req.query.kind || 'other')) };
  }));
  app.post('/api/contracts51/:id/links', requireAuth, wrap(req => ({ ok: true, contract: addLink(req.user, req.params.id, String(req.body?.name || ''), String(req.body?.url || ''), String(req.body?.kind || 'other')) })));
  app.delete('/api/contracts51/:id/files/:fid', requireAuth, wrap(req => ({ ok: true, contract: removeFile(req.user, req.params.id, req.params.fid) })));
  app.get('/api/contracts51/files/:fid', requireAuth, (req, res) => {
    const f = fileRow(req.params.fid);
    const sc = req.user.role === 'admin' ? null : scopeOf(req.user);
    const okSee = f && f.ref_key === 'contracts' && list(peek('contracts')).some(c => (!sc || sc.visibleIds('contracts').has(String(c.id))) && list(c.accFiles).some(x => String(x.id) === f.id));
    if (!okSee) return res.status(404).json({ ok: false, error: 'Không tìm thấy tệp hoặc không có quyền xem.' });
    const o = openFile(req.user, f.id);
    if (!fs.existsSync(o.path)) return res.status(404).json({ ok: false, error: 'Tệp đã bị xoá khỏi máy chủ.' });
    const inline = /^(application\/pdf|image\/|text\/)/.test(o.mime || '') && req.query.download !== '1';
    res.setHeader('Content-Type', o.mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', (inline ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(o.name));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const stream = fs.createReadStream(o.path); stream.on('error', () => res.destroy()); stream.pipe(res);
  });
  app.post('/api/contracts51/reminders/run', requireAuth, wrap(req => {
    if (req.user.role !== 'admin') throw err('Chỉ Admin.', 403);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(req.body?.day || '') ? req.body.day : undefined;
    return runDueReminders({ day, dry: req.body?.dry === true });
  }));
  /** Nhắc của tôi (Trợ lý AI): đợt sắp / đến / quá hạn của các hợp đồng đã hoàn thiện hồ sơ mà tôi phụ trách */
  app.get('/api/contracts51/reminders/mine', requireAuth, wrap(req => {
    const r = runDueReminders({ dry: true, all: true, day: vnDay() });
    return { ok: true, remindDays: r.remindDays, items: r.items.filter(x => x.userId === req.user.id) };
  }));
  startDueReminderScheduler();
  mount58(app, { wrap, requireAuth }); // V5.8
  mount515(app, { wrap, requireAuth }); // V5.15
  mount59(app, { wrap, requireAuth }); // V5.9
}
