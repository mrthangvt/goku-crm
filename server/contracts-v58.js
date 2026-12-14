// Goku CRM V5.8 · Hợp đồng: lịch thanh toán theo điều khoản & mốc chứng từ, ngày dự kiến tiền về + mức tin cậy, đối trừ đúng đợt,
// tự tạo việc / cảnh báo phát hành hoá đơn. Được nạp từ server/contracts-v51.js (mount có sẵn của modul Hợp đồng – không đổi lõi).
//  - Mọi thao tác của vai trò không phải Admin hồ sơ đi qua API /api/contracts58/... (máy chủ kiểm tra quyền theo bảng trách nhiệm)
//    và ghi bằng serverUpdate. `schedule[i].due` = Ngày đến hạn theo HĐ (máy chủ tự tính) để reminders.js / workflow.js của lõi
//    tiếp tục nhắc đúng; đợt chưa đủ mốc → `due` rỗng (lõi bỏ qua).
//  - onCommit: (1) trình duyệt lưu hợp đồng với bản cũ → giữ nguyên các trường do API quản lý (mốc, ngày hẹn, lịch sử, điều khoản);
//    (2) tự tính lại `due` khi mốc / phiếu thu / hoá đơn / điều khoản đổi (idempotent, ghi lịch sử khi hạn đổi);
//    (3) HĐ chuyển ký → việc cho Kế toán & Sales Admin; ký BBBG / NTTL hoặc nhận tiền tạm ứng mà chưa có hoá đơn → việc
//        "Phát hành hoá đơn" cho Kế toán (không trùng – khoá autoKey, chỉ khi phát sinh mới).
//  - Hằng ngày: đợt "chờ mốc" quá ngày mốc dự kiến N ngày → nhắc người phụ trách mốc.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, audit } from './db.js';
import { ROOT } from './config.js';
import { peek, getKey, serverUpdate, onCommit, PREPARERS } from './state.js';
import { stripRecord } from './field-guard.js';
import { makeScope } from './scope.js';
import { notifyUsers } from './push.js';

let PT = null;
/** Lõi tính dùng chung với trình duyệt: public/assets/js/v58/payment-terms.js */
export function payTerms() {
  if (PT) return PT;
  const src = fs.readFileSync(path.join(ROOT, 'public/assets/js/v58/payment-terms.js'), 'utf8');
  const m = { exports: {} };
  new Function('module', 'window', src)(m, undefined);
  return (PT = m.exports);
}

const list = v => Array.isArray(v) ? v : [];
const err = (m, status = 400) => Object.assign(new Error(m), { status });
const norm = v => String(v ?? '').normalize('NFC').trim().toLowerCase();
const vnDay = (n = 0) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString();
const fmt = d => String(d || '').slice(0, 10).split('-').reverse().join('/') || '—';
const VND = n => Math.round(Number(n) || 0).toLocaleString('vi-VN') + ' đ';
const users = () => db.prepare('SELECT id, name, username, role FROM users WHERE active=1').all();
const isName = (u, name) => !!name && [norm(u.name), norm(u.username)].includes(norm(name));

// ---------- Vai trò theo bảng trách nhiệm ----------
/** Sales Admin trong quy trình công nợ = vai trò "Admin hồ sơ dự án" (project_admin) của CRM (+ Quản trị hệ thống) */
export const SALES_ADMIN = PREPARERS; // ['admin', 'project_admin']
export const SALES_ROLES = ['sales', 'sales_lead', 'sales_director'];
export const ACCOUNT_ROLES = ['account_lead', 'account_staff'];
const BOD = 'bod', ACC = 'accountant';
const SIGNED = ['Đã ký', 'Đang thực hiện', 'Hoàn thành'];
/** Trường do API V5.8 quản lý – trình duyệt (Admin hồ sơ lưu cả hợp đồng) không ghi đè được */
export const PROTECTED_CONTRACT = ['payMilestones', 'payLog'];
export const PROTECTED_STAGE = ['basis', 'basisDate', 'basisSource', 'termDays', 'dayMode', 'expectedDate', 'confidence', 'expectedNote', 'expectedHistory', 'invoiceDate', 'dueLog'];

db.exec(`CREATE TABLE IF NOT EXISTS contract58_log (k TEXT PRIMARY KEY, sent_at TEXT NOT NULL DEFAULT (datetime('now')));`);

function scopeOf(user) { return makeScope(user, peek); }
function loadContract(user, id) {
  const c = list(peek('contracts')).find(x => String(x.id) === String(id));
  if (!c) throw err('Không tìm thấy hợp đồng.', 404);
  if (user.role !== 'admin' && !scopeOf(user).visibleIds('contracts').has(String(c.id))) throw err('Không có quyền với hợp đồng này.', 403);
  return c;
}
const projectsOf = c => list(peek('projects')).filter(p => (p.contractId != null && String(p.contractId) === String(c.id)) || (c.dealId != null && c.dealId !== '' && String(p.dealId) === String(c.dealId)));
/** Account / PM của hợp đồng: vai trò Account thấy hợp đồng (phạm vi) hoặc là PM / Account của dự án gắn hợp đồng */
export function isAccountOf(user, c) {
  if (projectsOf(c).some(p => isName(user, p.pm) || isName(user, p.account))) return true;
  return ACCOUNT_ROLES.includes(user.role) && (user.role === 'account_lead' || scopeOf(user).visibleIds('contracts').has(String(c.id)));
}
const isSalesOf = (user, c) => SALES_ROLES.includes(user.role) && (user.role !== 'sales' || isName(user, c.sales));
/** Quyền theo nhóm việc: terms (điều khoản), ms:<mốc>, expected (ngày hẹn), invoice (ngày hoá đơn), allocate (đối trừ đợt), receipt (lập phiếu) */
export function can(user, what, c) {
  const r = user?.role;
  if (r === BOD) return true; // BOD xem & sửa được tất cả (ghi lịch sử)
  if (what === 'terms') return SALES_ADMIN.includes(r);
  if (what.startsWith('ms:')) {
    const m = payTerms().MS[what.slice(3)]; if (!m) return false;
    if (m.who === 'prep') return SALES_ADMIN.includes(r);
    return SALES_ADMIN.includes(r) || isAccountOf(user, c);
  }
  if (what === 'expected') return r === 'admin' || isSalesOf(user, c) || isAccountOf(user, c);
  if (what === 'invoice') return r === ACC || r === 'admin';
  if (what === 'allocate' || what === 'receipt') return r === ACC || SALES_ADMIN.includes(r);
  return false;
}
function rights(user, c) {
  const P = payTerms();
  return { terms: can(user, 'terms', c), expected: can(user, 'expected', c), invoice: can(user, 'invoice', c), allocate: can(user, 'allocate', c), receipt: can(user, 'receipt', c), ms: Object.fromEntries(P.MILESTONES.map(m => [m.id, can(user, 'ms:' + m.id, c)])) };
}

const pushLog = (c, entry, max = 300) => { c.payLog = list(c.payLog).concat([{ at: nowIso(), ...entry }]).slice(-max); };
/** Sửa 1 hợp đồng (trong giao dịch) + tự tính lại hạn ngay → trả bản đã lọc theo người xem */
function updateContract(user, id, fn) {
  serverUpdate('contracts', arr => {
    const c = (arr || []).find(x => String(x.id) === String(id));
    if (!c) throw err('Không tìm thấy hợp đồng.', 404);
    fn(c);
    applyRecompute(c, list(peek('receipts')), user.name);
    c.updatedBy = user.name; c.updatedAt = nowIso();
    return arr;
  }, user.username);
  return stripRecord('contracts', list(peek('contracts')).find(x => String(x.id) === String(id)), user);
}
/** Tính lại hạn 1 hợp đồng (mutate) + ghi lịch sử từng đợt khi hạn đổi */
function applyRecompute(c, receipts, by = 'Hệ thống') {
  const ch = payTerms().recompute(c, receipts);
  for (const x of ch) {
    const s = list(c.schedule).find(y => String(y.id) === String(x.stageId)); if (!s) continue;
    s.dueLog = list(s.dueLog).concat([{ at: nowIso(), by, from: x.from, to: x.to }]).slice(-30);
    pushLog(c, { by, text: `Ngày đến hạn HĐ ${x.label || 'đợt'}: ${x.from ? fmt(x.from) : 'chờ mốc'} → ${x.to ? fmt(x.to) : 'chờ mốc'}` });
  }
  return ch.length;
}

// ---------- Điều khoản (Sales Admin) ----------
export function setTerms(user, id, stages) {
  const c0 = loadContract(user, id);
  if (!can(user, 'terms', c0)) throw err('Chỉ Sales Admin (Admin hồ sơ) nhập điều khoản, tỷ lệ, mốc tính hạn và số ngày thanh toán. Sales không sửa được ngày đến hạn theo HĐ.', 403);
  if (c0.status === 'Đã huỷ') throw err('Hợp đồng đã huỷ.');
  const P = payTerms();
  let clean;
  try { clean = P.cleanTerms(c0, stages, { newId: i => Date.now() * 100 + i }); } catch (e) { throw err(e.message); }
  const paid = P.paidOf(c0, list(peek('receipts')));
  // đợt đã có tiền về không được xoá (đối trừ sẽ lệch)
  list(c0.schedule).forEach((s, i) => { if (paid[i] > 0 && !clean.some(x => String(x.id) === String(s.id))) throw err(`Đợt "${s.label || i + 1}" đã có tiền về – không xoá được.`); });
  return updateContract(user, id, c => {
    const before = JSON.stringify(list(c.schedule).map(s => [s.id, s.label, s.percent, s.basis, s.termDays, s.dayMode, s.basisDate, s.condition]));
    c.schedule = clean;
    const after = JSON.stringify(clean.map(s => [s.id, s.label, s.percent, s.basis, s.termDays, s.dayMode, s.basisDate, s.condition]));
    if (before !== after) {
      const txt = clean.map(s => `${s.label} ${Math.round(s.percent * 100) / 100}%` + (s.basis ? ` · ${P.BASIS[s.basis].label.toLowerCase()} + ${s.termDays} ngày${s.dayMode === 'work' ? ' làm việc' : ''}` : '')).join(' | ');
      pushLog(c, { by: user.name, role: user.role, kind: 'terms', text: 'Cập nhật điều khoản thanh toán: ' + txt.slice(0, 700) });
      audit(user.username, 'contracts', 'pay-terms', c.id, (c.code || '') + ': ' + txt.slice(0, 300));
    }
  });
}

// ---------- Mốc chứng từ (một nơi nhập cho cả hợp đồng) ----------
export function setMilestone(user, id, key, value, note = '') {
  const P = payTerms(), m = P.MS[key];
  if (!m) throw err('Mốc không hợp lệ.');
  const c0 = loadContract(user, id);
  if (!can(user, 'ms:' + key, c0)) throw err(m.who === 'prep' ? `Chỉ Sales Admin (Admin hồ sơ) cập nhật "${m.label}".` : `Chỉ Sales Admin, Account / PM của dự án cập nhật "${m.label}".`, 403);
  if (c0.status === 'Đã huỷ') throw err('Hợp đồng đã huỷ.');
  const v = String(value ?? '').slice(0, 10);
  if (v && !P.isDate(v)) throw err('Ngày không hợp lệ.');
  if (v && !m.plan && v > vnDay(1)) throw err(`"${m.label}" là ngày thực tế – không nhập ngày trong tương lai (dùng ngày dự kiến).`);
  return updateContract(user, id, c => {
    const ms = { ...(c.payMilestones || {}) }, was = ms[key] || '';
    if (was === v) return;
    if (v) ms[key] = v; else delete ms[key];
    c.payMilestones = ms;
    pushLog(c, { by: user.name, role: user.role, kind: 'milestone', key, from: was, to: v, text: `${m.label}: ${was ? fmt(was) : '—'} → ${v ? fmt(v) : '(xoá)'}` + (note ? ' · ' + String(note).slice(0, 200) : '') });
  });
}

// ---------- Ngày dự kiến tiền về + mức tin cậy (Sales / Account) ----------
export function setExpected(user, id, b = {}) {
  const P = payTerms(), c0 = loadContract(user, id);
  if (!can(user, 'expected', c0)) throw err('Chỉ Sales phụ trách, Account / PM của dự án (hoặc BOD) cập nhật ngày khách hẹn chuyển tiền.', 403);
  const sid = String(b.stageId ?? '');
  if (!list(c0.schedule).some(s => String(s.id) === sid)) throw err('Không tìm thấy đợt thanh toán.', 404);
  const date = String(b.expectedDate ?? '').slice(0, 10), conf = String(b.confidence || (date ? 'medium' : 'unknown')), note = String(b.note ?? '').trim().slice(0, 500);
  if (date && !P.isDate(date)) throw err('Ngày dự kiến không hợp lệ.');
  if (!P.CONFL[conf]) throw err('Mức độ tin cậy không hợp lệ.');
  if (conf !== 'unknown' && !date) throw err('Nhập ngày khách hẹn chuyển tiền (hoặc chọn "Chưa xác định").');
  return updateContract(user, id, c => {
    const s = list(c.schedule).find(x => String(x.id) === sid);
    const from = { date: s.expectedDate || '', confidence: s.confidence || '', note: s.expectedNote || '' };
    if (from.date === date && (from.confidence || '') === conf && from.note === note) return;
    if (date) s.expectedDate = date; else delete s.expectedDate;
    s.confidence = conf;
    if (note) s.expectedNote = note; else delete s.expectedNote;
    s.expectedHistory = list(s.expectedHistory).concat([{ at: nowIso(), by: user.name, role: user.role, fromDate: from.date, fromConf: from.confidence, toDate: date, toConf: conf, note }]).slice(-50);
    pushLog(c, { by: user.name, role: user.role, kind: 'expected', stageId: s.id, text: `${s.label || 'Đợt'}: ngày dự kiến tiền về ${from.date ? fmt(from.date) : '—'} → ${date ? fmt(date) : '—'} · tin cậy ${P.CONFL[conf]}` + (note ? ' · ' + note : '') });
  });
}

// ---------- Ngày xuất hoá đơn của đợt (Kế toán) ----------
export function setInvoiceDate(user, id, b = {}) {
  const P = payTerms(), c0 = loadContract(user, id);
  if (!can(user, 'invoice', c0)) throw err('Chỉ Kế toán nhập ngày xuất hoá đơn.', 403);
  const sid = String(b.stageId ?? ''), v = String(b.invoiceDate ?? '').slice(0, 10);
  if (!list(c0.schedule).some(s => String(s.id) === sid)) throw err('Không tìm thấy đợt thanh toán.', 404);
  if (v && !P.isDate(v)) throw err('Ngày hoá đơn không hợp lệ.');
  return updateContract(user, id, c => {
    const s = list(c.schedule).find(x => String(x.id) === sid), was = s.invoiceDate || '';
    if (was === v) return;
    if (v) s.invoiceDate = v; else delete s.invoiceDate;
    pushLog(c, { by: user.name, role: user.role, kind: 'invoice', stageId: s.id, text: `${s.label || 'Đợt'}: ngày xuất hoá đơn ${was ? fmt(was) : '—'} → ${v ? fmt(v) : '(xoá)'}` });
  });
}

// ---------- Đối trừ phiếu thu vào đợt (Kế toán / Sales Admin) ----------
export function allocateReceipt(user, rid, stageId) {
  const r0 = list(peek('receipts')).find(x => String(x.id) === String(rid));
  if (!r0) throw err('Không tìm thấy phiếu thu.', 404);
  const c0 = loadContract(user, r0.contractId);
  if (!can(user, 'allocate', c0)) throw err('Chỉ Kế toán hoặc Sales Admin đối trừ phiếu thu vào đợt.', 403);
  if (r0.status === 'Đã huỷ') throw err('Phiếu thu đã huỷ.');
  if (r0.status === 'Đã xác nhận' && ![ACC, BOD, 'admin'].includes(user.role)) throw err('Phiếu đã xác nhận – chỉ Kế toán đối trừ lại đợt.', 403);
  const s = list(c0.schedule).find(x => String(x.id) === String(stageId));
  if (!s) throw err('Không tìm thấy đợt thanh toán.', 404);
  if (String(r0.stageId) === String(s.id)) return { receipt: r0, contract: stripRecord('contracts', c0, user) };
  serverUpdate('receipts', arr => {
    const r = (arr || []).find(x => String(x.id) === String(rid));
    if (!r) throw err('Không tìm thấy phiếu thu.', 404);
    const old = list(c0.schedule).find(x => String(x.id) === String(r.stageId));
    r.stageId = s.id;
    r.stepLog = list(r.stepLog).concat([{ at: nowIso(), by: user.name, text: `Đối trừ vào ${s.label || 'đợt'}${old ? ' (trước: ' + (old.label || '') + ')' : ''}` }]).slice(-30);
    r.updatedBy = user.name; r.updatedAt = nowIso();
    return arr;
  }, user.username);
  audit(user.username, 'receipts', 'allocate', rid, `${r0.code || ''} → ${s.label || s.id}`);
  const out = updateContract(user, c0.id, c => { pushLog(c, { by: user.name, role: user.role, kind: 'allocate', text: `Phiếu thu ${r0.code || ''} đối trừ vào ${s.label || 'đợt'}` }); });
  return { receipt: list(peek('receipts')).find(x => String(x.id) === String(rid)), contract: out };
}

// ---------- Kế toán lập phiếu thu / hoá đơn nháp cho đợt (lõi chỉ cho Admin hồ sơ lập qua đồng bộ) ----------
export function createReceipt(user, id, b = {}) {
  const P = payTerms(), c0 = loadContract(user, id);
  if (!can(user, 'receipt', c0)) throw err('Chỉ Kế toán hoặc Sales Admin lập phiếu thu.', 403);
  if (c0.status === 'Nháp' || c0.status === 'Đã huỷ') throw err('Hợp đồng chưa ký hoặc đã huỷ – chưa lập phiếu thu được.');
  const s = list(c0.schedule).find(x => String(x.id) === String(b.stageId));
  if (list(c0.schedule).length && !s) throw err('Chọn đợt thanh toán để đối trừ.');
  const amount = Math.round(Number(String(b.amount ?? '').replace(/[^\d]/g, '')) || 0);
  if (!(amount > 0)) throw err('Số tiền phiếu thu phải lớn hơn 0.');
  const left = (Number(c0.total) || 0) - list(peek('receipts')).filter(r => String(r.contractId) === String(c0.id) && r.status !== 'Đã huỷ').reduce((n, r) => n + (Number(r.amount) || 0), 0);
  if (amount > left + 1) throw err(`Số tiền vượt phần còn phải thu của hợp đồng (${VND(Math.max(0, left))}).`);
  const d = k => { const v = String(b[k] ?? '').slice(0, 10); if (v && !P.isDate(v)) throw err('Ngày không hợp lệ.'); return v; };
  const noInvoice = b.noInvoice === true || c0.invoiceRequired === false || c0.contractType === 'nocontract';
  const date = d('date') || vnDay();
  let created = null;
  serverUpdate('receipts', arr => {
    arr = Array.isArray(arr) ? arr : [];
    const y = vnDay().slice(0, 4), re = new RegExp('^PT-' + y + '-(\\d+)$'); let max = 0;
    for (const r of arr) { const m = String(r.code || '').match(re); if (m) max = Math.max(max, +m[1]); }
    const r = { id: 'pt_' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'), code: `PT-${y}-${String(max + 1).padStart(3, '0')}`, contractId: c0.id, date, amount,
      method: String(b.method || (noInvoice ? 'Chuyển khoản cá nhân' : 'Chuyển khoản')).slice(0, 60), payer: String(b.payer || c0.customer || '').slice(0, 200), ref: '', note: String(b.note || '').slice(0, 500),
      stageId: s ? s.id : '', documentType: ['Tạm ứng', 'Nghiệm thu', 'Thanh toán'].includes(b.documentType) ? b.documentType : 'Thanh toán', acceptanceDate: d('acceptanceDate'), acceptanceLink: String(b.acceptanceLink || '').slice(0, 500),
      noInvoice, step: noInvoice ? 'paid' : 'draft', status: 'Chờ xác nhận', createdBy: user.name, createdById: user.id, createdAt: nowIso(), confirmedBy: '', confirmedAt: '' };
    if (!noInvoice) { r.invoiceDraftDate = d('invoiceDraftDate'); r.invoiceConfirmDue = d('invoiceConfirmDue'); r.invoiceDraftLink = String(b.invoiceDraftLink || '').slice(0, 500); }
    r.stepLog = [{ at: nowIso(), by: user.name, text: (user.role === ACC ? 'Kế toán lập phiếu thu' : 'Lập phiếu thu') + (s ? ' cho ' + (s.label || 'đợt') : '') + (noInvoice ? ' (không xuất hoá đơn)' : ' · hoá đơn nháp') }];
    created = r; arr.unshift(r); return arr;
  }, user.username);
  audit(user.username, 'receipts', 'create58', created.id, `${created.code} ${amount}`);
  return created;
}

// ---------- Công nợ (theo phạm vi người xem) ----------
export function debtFor(user, day = vnDay()) {
  const P = payTerms(), vis = user.role === 'admin' ? null : scopeOf(user).visibleIds('contracts');
  const cs = list(peek('contracts')).filter(c => !vis || vis.has(String(c.id)));
  return P.debtReport(cs, list(peek('receipts')), day);
}

// ---------- Tự tạo việc / cảnh báo ----------
function mkTask(key, text, ownerRole, listId, c, dayOffset = 1, owners = []) {
  return { id: 'auto_' + key, text: String(text).slice(0, 300), sales: owners[0] || '', owners, start: '', done: false, due: vnDay(dayOffset) + 'T17:00', priority: 'Cao', listId, ownerRole,
    refType: 'contract', refId: c.id, projectId: c.dealId ? `prj_deal_${c.dealId}` : '', createdBy: 'Luồng tự động Goku CRM', createdAt: nowIso(), subtasks: [], comments: [], autoKey: key };
}
/** So sánh trước / sau → việc cần tạo / đóng. Trả về { add:[task], close:[autoKey] } (thuần, dễ kiểm thử) */
export function plannedTasks(beforeContracts, afterContracts, beforeReceipts, afterReceipts, existingTasks) {
  const P = payTerms(), have = new Set(list(existingTasks).map(t => t.autoKey).filter(Boolean)), open = list(existingTasks).filter(t => !t.done && String(t.autoKey || '').startsWith('pay58-inv-'));
  const before = new Map(list(beforeContracts).map(c => [String(c.id), c])), add = [], close = [];
  const label = c => `${c.code || ''} – ${c.customer || ''}`.trim();
  const day = vnDay();
  for (const c of list(afterContracts)) {
    if (!c || c.status === 'Đã huỷ') continue;
    const prev = before.get(String(c.id));
    // V5.9: hợp đồng lịch sử nhập từ Lark / Excel (ký trước hôm nay) mới xuất hiện → không sinh việc hàng loạt
    if (!prev && c.importSource && (!c.signDate || String(c.signDate).slice(0, 10) < day)) continue;
    // HĐ được ký → luồng kế toán + luồng hồ sơ chạy song song
    if (SIGNED.includes(c.status) && prev && prev.status === 'Nháp') {
      const k1 = `pay58-acc-${c.id}`, k2 = `pay58-docs-${c.id}`;
      const n = list(c.schedule).length;
      if (!have.has(k1)) add.push(mkTask(k1, `Lập phiếu thu & hoá đơn nháp cho khách kiểm tra (${n} đợt) – HĐ ${label(c)}`, ACC, 'finance', c, 1));
      const noTerms = list(c.schedule).some(s => P.isLegacy(s));
      if (!have.has(k2)) add.push(mkTask(k2, `Hoàn thiện ĐNTT / BBBG / NTTL, cập nhật ngày khách nhận hồ sơ${noTerms ? ' & nhập căn cứ tính hạn từng đợt' : ''} – HĐ ${label(c)}`, 'project_admin', 'docs', c, 2));
    }
    // cảnh báo phát hành hoá đơn: chỉ nhu cầu MỚI phát sinh (ký BBBG / NTTL, xác nhận tiền tạm ứng)
    const was = new Set(prev ? P.invoiceNeeds(prev, beforeReceipts).map(x => String(x.stageId)) : []);
    for (const need of P.invoiceNeeds(c, afterReceipts)) {
      const k = `pay58-inv-${c.id}-${need.stageId}`;
      if (was.has(String(need.stageId)) || have.has(k)) continue;
      add.push(mkTask(k, `Phát hành hoá đơn ${need.label} (${VND(need.amount)}) – HĐ ${label(c)} · ${need.reason}`, ACC, 'finance', c, 0));
    }
  }
  // đóng việc phát hành hoá đơn khi đợt đã có ngày hoá đơn / hợp đồng huỷ
  const after = new Map(list(afterContracts).map(c => [String(c.id), c]));
  for (const t of open) {
    const c = after.get(String(t.refId));
    const sid = String(t.autoKey).slice(`pay58-inv-${t.refId}-`.length);
    const s = c && list(c.schedule).find(x => String(x.id) === sid);
    if (!c || c.status === 'Đã huỷ' || !s || P.stageInvoiceDate(c, s, afterReceipts)) close.push(t.autoKey);
  }
  return { add, close };
}
function writeTasks(plan) {
  if (!plan.add.length && !plan.close.length) return;
  serverUpdate('tasks', arr => {
    arr = Array.isArray(arr) ? arr : [];
    const keys = new Set(arr.map(t => t.autoKey));
    let ch = false;
    for (const t of plan.add) if (!keys.has(t.autoKey)) { arr.unshift(t); ch = true; }
    for (const k of plan.close) { const t = arr.find(x => x.autoKey === k); if (t && !t.done) { t.done = true; t.completedAt = nowIso(); t.completedBy = 'Hệ thống (đã có hoá đơn)'; ch = true; } }
    return ch ? arr : undefined;
  }, 'workflow58');
}

// ---------- onCommit: giữ trường API, tự tính lại, việc / cảnh báo ----------
function restoreProtected(cur, prev) {
  let changed = false;
  for (const f of PROTECTED_CONTRACT) {
    if (JSON.stringify(cur[f]) === JSON.stringify(prev[f])) continue;
    if (prev[f] === undefined) delete cur[f]; else cur[f] = JSON.parse(JSON.stringify(prev[f]));
    changed = true;
  }
  const pmap = new Map(list(prev.schedule).map(s => [String(s.id), s]));
  for (const s of list(cur.schedule)) {
    const p = pmap.get(String(s.id)); if (!p) continue;
    for (const f of PROTECTED_STAGE) {
      if (JSON.stringify(s[f]) === JSON.stringify(p[f])) continue;
      if (p[f] === undefined) delete s[f]; else s[f] = JSON.parse(JSON.stringify(p[f]));
      changed = true;
    }
  }
  return changed;
}
export function handleCommit(pre, user) {
  if (!pre.has('contracts') && !pre.has('receipts')) return;
  const beforeC = pre.has('contracts') ? list(pre.get('contracts')) : list(peek('contracts'));
  const beforeR = pre.has('receipts') ? list(pre.get('receipts')) : list(peek('receipts'));
  const prevById = new Map(beforeC.map(c => [String(c.id), c]));
  const receipts = list(peek('receipts'));
  if (!list(peek('contracts')).length) return;
  // (1) + (2): một lần ghi duy nhất, chỉ khi có thay đổi thật (fn trả undefined → serverUpdate không ghi)
  serverUpdate('contracts', arr => {
    let ch = false;
    for (const c of arr || []) {
      const p = user && pre.has('contracts') ? prevById.get(String(c.id)) : null;
      if (p && restoreProtected(c, p)) ch = true;
      if (applyRecompute(c, receipts)) ch = true;
    }
    return ch ? arr : undefined;
  }, 'workflow58');
  // (3) việc / cảnh báo
  try { writeTasks(plannedTasks(beforeC, list(peek('contracts')), beforeR, receipts, list(peek('tasks')))); } catch (e) { console.error('[contracts58 tasks]', e.message); }
}
onCommit((pre, _peek, user) => { try { handleCommit(pre, user); } catch (e) { console.error('[contracts58]', e.message); } });

// ---------- Hằng ngày: đợt chờ mốc quá ngày mốc dự kiến → nhắc người phụ trách mốc ----------
export function runMissingMilestones({ day = vnDay(), dry = false, graceDays = 3 } = {}) {
  const P = payTerms(), us = users(), out = [];
  const seen = db.prepare('SELECT 1 FROM contract58_log WHERE k=?'), log = db.prepare('INSERT OR IGNORE INTO contract58_log(k) VALUES(?)');
  for (const c of list(getKey('contracts'))) {
    if (!SIGNED.includes(c.status)) continue;
    for (const x of P.stageRows(c, list(peek('receipts')), day)) {
      if (x.status !== 'waiting' || !x.plan) continue;
      const late = P.diffDays(day, x.plan);
      if (late < graceDays) continue;
      const b = P.BASIS[x.basis] || {};
      let ids;
      if (x.basis === 'handover' || x.basis === 'acceptance') { const ps = projectsOf(c); ids = us.filter(u => ps.some(p => isName(u, p.pm) || isName(u, p.account))).map(u => u.id); if (!ids.length) ids = us.filter(u => u.role === 'account_lead').map(u => u.id); ids = ids.concat(us.filter(u => u.role === 'project_admin').map(u => u.id)); }
      else if (x.basis === 'invoice') ids = us.filter(u => u.role === ACC).map(u => u.id);
      else ids = us.filter(u => u.role === 'project_admin').map(u => u.id);
      const k = `miss|${c.id}|${x.id}|${x.plan}|${Math.floor(late / 3)}`;
      if (seen.get(k)) continue;
      out.push({ contractId: c.id, stageId: x.id, basis: x.basis, late, users: [...new Set(ids)] });
      if (!dry) { log.run(k); notifyUsers([...new Set(ids)], 'payment_due', { title: '⏳ Đợt thanh toán đang chờ mốc', body: `${c.code || ''} · ${c.customer || ''}: ${x.label} chưa có "${(b.label || '').toLowerCase()}" (dự kiến ${fmt(x.plan)}, đã quá ${late} ngày). Cập nhật ngày thực tế để hệ thống tính hạn thanh toán.`, url: '/#contracts', tag: `miss58-${c.id}-${x.id}`, ref: { type: 'contract', id: c.id } }, getKey); }
    }
  }
  if (!dry) db.prepare("DELETE FROM contract58_log WHERE sent_at < datetime('now','-200 days')").run();
  return { ok: true, day, sent: out.length, items: out };
}
let lastDay = '';
function startDaily() {
  if (process.env.REMINDERS_ENABLED === '0') return;
  const tick = () => {
    try { const d = vnDay(), t = new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 16); if (lastDay === d || t < (process.env.REMINDER_TIME || '08:00')) return; lastDay = d; runMissingMilestones({ day: d }); }
    catch (e) { console.error('[contracts58 daily]', e.message); }
  };
  setInterval(tick, 5 * 60000).unref(); setTimeout(tick, 40000).unref();
}

// ---------- API ----------
export function mount58(app, { wrap, requireAuth }) {
  const P = payTerms();
  app.get('/api/contracts58/meta', requireAuth, wrap(req => ({
    ok: true, today: vnDay(), bases: P.BASES, milestones: P.MILESTONES, confidence: P.CONF, aging: P.AGING,
    roles: { salesAdmin: SALES_ADMIN, salesAdminLabel: 'Sales Admin (Admin hồ sơ)', sales: SALES_ROLES, account: ACCOUNT_ROLES, accountant: [ACC], bod: [BOD] }
  })));
  app.get('/api/contracts58/:id/rights', requireAuth, wrap(req => ({ ok: true, rights: rights(req.user, loadContract(req.user, req.params.id)) })));
  app.put('/api/contracts58/:id/terms', requireAuth, wrap(req => ({ ok: true, contract: setTerms(req.user, req.params.id, req.body?.stages) })));
  app.post('/api/contracts58/:id/milestone', requireAuth, wrap(req => ({ ok: true, contract: setMilestone(req.user, req.params.id, String(req.body?.key || ''), req.body?.value, req.body?.note) })));
  app.post('/api/contracts58/:id/expected', requireAuth, wrap(req => ({ ok: true, contract: setExpected(req.user, req.params.id, req.body || {}) })));
  app.post('/api/contracts58/:id/invoice-date', requireAuth, wrap(req => ({ ok: true, contract: setInvoiceDate(req.user, req.params.id, req.body || {}) })));
  app.post('/api/contracts58/:id/receipts', requireAuth, wrap(req => ({ ok: true, receipt: createReceipt(req.user, req.params.id, req.body || {}) })));
  app.post('/api/contracts58/receipts/:rid/stage', requireAuth, wrap(req => ({ ok: true, ...allocateReceipt(req.user, req.params.rid, req.body?.stageId) })));
  app.get('/api/contracts58/debt', requireAuth, wrap(req => {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.day || '')) ? String(req.query.day) : vnDay();
    return { ok: true, debt: debtFor(req.user, day) };
  }));
  app.post('/api/contracts58/daily/run', requireAuth, wrap(req => {
    if (req.user.role !== 'admin') throw err('Chỉ Admin.', 403);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(req.body?.day || '') ? req.body.day : undefined;
    return runMissingMilestones({ day, dry: req.body?.dry === true });
  }));
  startDaily();
}
