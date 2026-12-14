// Goku CRM V5.15 · Hợp đồng → trạng thái từng ĐỢT THANH TOÁN (Hoá đơn nháp → Chờ thanh toán → Đã thanh toán)
// Được nạp từ server/contracts-v51.js (mount có sẵn của modul Hợp đồng – không đổi lõi). Quy tắc trạng thái: public/assets/js/v515/invoice-flow.js.
//  - "Hoá đơn nháp" (Sales phụ trách / Account / Admin hồ sơ / Kế toán / BOD): tạo phiếu thu cho đợt (số tiền đợt còn lại, bước "Chờ Kế toán
//    lập hoá đơn nháp") → báo Kế toán (thông báo + việc "Xuất hoá đơn nháp & gửi khách xác nhận" do luồng tự động của lõi tạo).
//  - "Khách đã xác nhận HĐ nháp": phiếu sang bước CĐT xác nhận → báo Kế toán xuất hoá đơn chính thức (thông báo + việc) → đợt "Chờ thanh toán".
//  - Kế toán tích "Đã thanh toán" ở phiếu thu (xác nhận tiền về – kiểm tra của lõi) → đợt "Đã thanh toán"; hợp đồng ghi lịch sử
//    "Đã thanh toán Đợt 1" và báo Sales phụ trách. Tiền về trước khi xuất hoá đơn vẫn được (đợt nhảy thẳng sang Đã thanh toán).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, audit } from './db.js';
import { ROOT } from './config.js';
import { peek, getKey, serverUpdate, onCommit, PREPARERS } from './state.js';
import { stripRecord } from './field-guard.js';
import { makeScope } from './scope.js';
import { notifyUsers } from './push.js';
import { payTerms, isAccountOf, SALES_ROLES } from './contracts-v58.js';

let FL = null;
export function flowLib() {
  if (FL) return FL;
  const m = { exports: {} };
  new Function('module', 'window', fs.readFileSync(path.join(ROOT, 'public/assets/js/v515/invoice-flow.js'), 'utf8'))(m, undefined);
  return (FL = m.exports);
}
const list = v => Array.isArray(v) ? v : [];
const err = (m, status = 400) => Object.assign(new Error(m), { status });
const norm = v => String(v ?? '').normalize('NFC').trim().toLowerCase();
const vnDay = (n = 0) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString();
const VND = n => Math.round(Number(n) || 0).toLocaleString('vi-VN') + ' đ';
const users = () => db.prepare('SELECT id, name, username, role FROM users WHERE active=1').all();
const byRole = (us, roles) => us.filter(u => roles.includes(u.role)).map(u => u.id);
const byName = (us, name) => us.filter(u => name && [norm(u.name), norm(u.username)].includes(norm(name))).map(u => u.id);
const ACC = 'accountant';
const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

function loadContract(user, id) {
  const c = list(peek('contracts')).find(x => String(x.id) === String(id));
  if (!c) throw err('Không tìm thấy hợp đồng.', 404);
  if (user.role !== 'admin' && !makeScope(user, peek).visibleIds('contracts').has(String(c.id))) throw err('Không có quyền với hợp đồng này.', 403);
  return c;
}
/** Ai bấm "Hoá đơn nháp" / "Khách đã xác nhận": Admin, BOD, Admin hồ sơ, Kế toán, Sales phụ trách (Sales Lead / Director), Account / PM của dự án */
export function canFlow(user, c) {
  const r = user?.role;
  if (!r) return false;
  if (['admin', 'bod', ACC].includes(r) || PREPARERS.includes(r)) return true;
  if (SALES_ROLES.includes(r)) return r !== 'sales' || [norm(user.name), norm(user.username)].includes(norm(c.sales));
  return isAccountOf(user, c);
}
function stageOf(c, stageId, receipts) {
  const row = payTerms().stageRows(c, receipts).find(x => String(x.id) === String(stageId));
  if (!row) throw err('Không tìm thấy đợt thanh toán.', 404);
  return row;
}
const label = c => `${c.code || ''} · ${c.customer || ''}`.slice(0, 120);
function notify(actor, ids, payload) {
  const uniq = [...new Set(ids.filter(id => id && id !== actor?.id))];
  if (uniq.length) notifyUsers(uniq, 'contract_flow', payload, getKey);
}
function logContract(user, id, text, extra = {}) {
  serverUpdate('contracts', arr => {
    const c = (arr || []).find(x => String(x.id) === String(id)); if (!c) return undefined;
    c.payLog = list(c.payLog).concat([{ at: nowIso(), by: user?.name || 'Hệ thống', role: user?.role || '', kind: 'flow', text, ...extra }]).slice(-300);
    return arr;
  }, user?.username || 'flow515');
}
function addTask(t) {
  serverUpdate('tasks', arr => {
    arr = Array.isArray(arr) ? arr : [];
    const ex = arr.find(x => x.autoKey === t.autoKey);
    if (ex && !ex.done) return undefined;
    if (ex) { ex.done = false; delete ex.completedAt; delete ex.completedBy; ex.text = t.text; ex.due = t.due; return arr; }
    arr.unshift(t); return arr;
  }, 'flow515');
}
function closeTasks(keys, by) {
  if (!keys.length) return;
  serverUpdate('tasks', arr => {
    let ch = false;
    for (const t of arr || []) if (keys.includes(t.autoKey) && !t.done) { t.done = true; t.completedAt = nowIso(); t.completedBy = by; ch = true; }
    return ch ? arr : undefined;
  }, 'flow515');
}

// ---------- 1) Đợt → Hoá đơn nháp ----------
export function requestDraftInvoice(user, id, stageId, b = {}, internal = {}) {
  const official = internal.official === true, draftSent = internal.draftSent === true; // V5.21: Kế toán đã gửi HĐN → phiếu vào thẳng bước "đã gửi khách" // V5.18: bỏ qua bước nháp – yêu cầu xuất hoá đơn chính thức ngay
  const F = flowLib(), c0 = loadContract(user, id);
  if (!canFlow(user, c0)) throw err('Chỉ Sales phụ trách, Account / PM, Admin hồ sơ, Kế toán hoặc BOD chuyển đợt sang Hoá đơn nháp.', 403);
  if ((c0.status === 'Nháp' && internal.auto !== true) || c0.status === 'Đã huỷ') throw err('Hợp đồng chưa ký hoặc đã huỷ – chưa chuyển hoá đơn nháp được.');
  const receipts = list(peek('receipts')), row = stageOf(c0, stageId, receipts), f = F.stageFlow(c0, row, receipts);
  if (f.state === 'paid') throw err(`${row.label} đã thanh toán đủ.`);
  if (f.state === 'draft') return { ok: true, already: true, receipt: f.receipt, contract: stripRecord('contracts', c0, user) };
  if (f.state === 'awaiting') throw err(`${row.label} đã qua bước hoá đơn nháp (đang chờ thanh toán).`);
  const amount = F.requestAmount(row);
  if (!(amount > 1)) throw err(`${row.label} đã có phiếu thu đủ số tiền.`);
  const noInvoice = c0.invoiceRequired === false || c0.contractType === 'nocontract';
  const due = isDate(b.invoiceConfirmDue) ? String(b.invoiceConfirmDue) : '';
  const note = String(b.note || '').trim().slice(0, 500);
  let created = null;
  serverUpdate('receipts', arr => {
    arr = Array.isArray(arr) ? arr : [];
    const y = vnDay().slice(0, 4), re = new RegExp('^PT-' + y + '-(\\d+)$'); let max = 0;
    for (const r of arr) { const m = String(r.code || '').match(re); if (m) max = Math.max(max, +m[1]); }
    const r = { id: 'pt_' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'), code: `PT-${y}-${String(max + 1).padStart(3, '0')}`, contractId: c0.id, date: vnDay(), amount,
      method: noInvoice ? 'Chuyển khoản cá nhân' : 'Chuyển khoản', payer: String(c0.customer || '').slice(0, 200), ref: '', note, stageId: row.id, documentType: 'Thanh toán',
      noInvoice, step: noInvoice ? 'paid' : official ? 'invoice_confirmed' : draftSent ? 'draft' : 'request', status: 'Chờ xác nhận', createdBy: user.name, createdById: user.id, createdAt: nowIso(), confirmedBy: '', confirmedAt: '',
      flow515: { requestedBy: user.name, requestedAt: nowIso() } };
    if (!noInvoice && draftSent) r.invoiceDraftDate = vnDay();
    if (!noInvoice && due && !official) r.invoiceConfirmDue = due;
    if (!noInvoice && official) { r.invoiceConfirmedAt = vnDay(); r.flow515.official = true; }
    r.stepLog = [{ at: nowIso(), by: user.name, text: `${row.label}: ` + (official && !noInvoice ? 'báo Kế toán xuất hoá đơn chính thức (không qua hoá đơn nháp)' : draftSent ? 'Kế toán đã lập & gửi hoá đơn nháp – phiếu thu tự lập, chờ khách xác nhận' : 'chuyển Hoá đơn nháp – báo Kế toán lập hoá đơn nháp gửi khách') + (note ? ' · ' + note : '') }];
    created = r; arr.unshift(r); return arr;
  }, user.username);
  logContract(user, c0.id, `${row.label}: ${noInvoice ? 'chuyển chờ thanh toán (không xuất hoá đơn)' : official ? 'báo Kế toán xuất hoá đơn chính thức' : 'báo Kế toán xuất hoá đơn nháp'} – phiếu ${created.code} ${VND(amount)}`, { stageId: row.id });
  audit(user.username, 'contracts', 'flow-draft', c0.id, `${c0.code || ''} ${row.label} → ${created.code} ${amount}`);
  const us = users();
  if (draftSent) return { ok: true, receipt: created, contract: stripRecord('contracts', list(peek('contracts')).find(x => String(x.id) === String(c0.id)), user) };
  if (official && !noInvoice) {
    addTask({ id: 'auto_inv515-issue-' + created.id, autoKey: 'inv515-issue-' + created.id, text: `Xuất hoá đơn chính thức ${row.label} (${VND(amount)}) · ${created.code} – HĐ ${label(c0)}`.slice(0, 300),
      sales: '', owners: [], start: '', done: false, due: vnDay(1) + 'T17:00', priority: 'Cao', listId: 'finance', ownerRole: ACC, refType: 'receipt', refId: created.id,
      projectId: c0.dealId ? `prj_deal_${c0.dealId}` : '', createdBy: 'Luồng tự động Goku CRM', createdAt: nowIso(), subtasks: [], comments: [] });
    notify(user, byRole(us, [ACC]), { title: '🧾 Xuất hoá đơn chính thức', body: `${label(c0)} – ${row.label} ${VND(amount)}: ${user.name} yêu cầu xuất hoá đơn chính thức.`, url: '/#receipts', tag: 'flow515-' + created.id, ref: { type: 'receipt', id: created.id } });
  } else
  notify(user, byRole(us, [ACC]), { title: noInvoice ? '💰 Đợt thanh toán chờ tiền về' : '🧾 Xuất hoá đơn nháp', body: `${label(c0)} – ${row.label} ${VND(amount)}: ${noInvoice ? 'không xuất hoá đơn, theo dõi tiền về.' : 'lập hoá đơn nháp & gửi khách xác nhận.'}`, url: '/#receipts', tag: 'flow515-' + created.id, ref: { type: 'receipt', id: created.id } });
  return { ok: true, receipt: created, contract: stripRecord('contracts', list(peek('contracts')).find(x => String(x.id) === String(c0.id)), user) };
}

// ---------- V5.21: tự lập phiếu thu theo bước Kế toán của hợp đồng ----------
function nextStage(c0, receipts) {
  const F = flowLib(), rows = payTerms().stageRows(c0, receipts);
  return rows.find(r => { const f = F.stageFlow(c0, r, receipts); return (f.state === 'none' || f.state === 'partial') && F.requestAmount(r) > 1; });
}
/** Kế toán bấm "gửi nháp – chờ xác nhận" → tự lập Phiếu thu cho đợt kế tiếp (đã gửi HĐN, chờ khách xác nhận) */
export function autoReceiptOnDraft(user, id) {
  const c0 = loadContract(user, id);
  if (c0.invoiceRequired === false || c0.contractType === 'nocontract' || c0.status === 'Đã huỷ') return null; // hợp đồng còn Nháp vẫn tự lập phiếu (ký sau khi khách xác nhận)
  const receipts = list(peek('receipts'));
  if (receipts.some(r => String(r.contractId) === String(c0.id) && r.status === 'Chờ xác nhận' && r.noInvoice !== true && ['request', 'draft'].includes(r.step))) return null; // đã có phiếu đang chờ khách xác nhận
  const row = nextStage(c0, receipts); if (!row) return null;
  return requestDraftInvoice(user, id, row.id, {}, { draftSent: true, auto: true });
}
/** Kế toán "xuất chính thức" → phiếu của đợt chuyển "Đã xuất hoá đơn – chờ tiền về" (chưa có phiếu thì tự lập luôn) */
export function autoReceiptOnIssue(user, id) {
  const c0 = loadContract(user, id);
  if (c0.invoiceRequired === false || c0.contractType === 'nocontract' || c0.status === 'Đã huỷ') return null; // hợp đồng còn Nháp vẫn tự lập phiếu (ký sau khi khách xác nhận)
  let receipts = list(peek('receipts'));
  let r = receipts.filter(x => String(x.contractId) === String(c0.id) && x.status === 'Chờ xác nhận' && x.noInvoice !== true && ['request', 'draft', 'invoice_confirmed'].includes(x.step)).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
  if (!r) {
    const row = nextStage(c0, receipts); if (!row) return null;
    r = requestDraftInvoice(user, id, row.id, {}, { official: true, auto: true }).receipt;
  }
  const day = vnDay();
  serverUpdate('receipts', arr => {
    const x = (arr || []).find(y => String(y.id) === String(r.id)); if (!x || x.status !== 'Chờ xác nhận') return undefined;
    x.step = 'issued'; x.invoiceDate = x.invoiceDate || day; x.invoiceConfirmedAt = x.invoiceConfirmedAt || day;
    x.stepLog = list(x.stepLog).concat([{ at: nowIso(), by: user.name, text: 'Kế toán xuất hoá đơn chính thức (từ bước Hợp đồng) – chờ tiền về' }]).slice(-30);
    x.updatedBy = user.name; x.updatedAt = nowIso();
    return arr;
  }, user.username);
  return r;
}
/** V5.21: phiếu thu đã xác nhận tiền về → ĐÓNG luồng hồ sơ của đợt: tệp đính kèm chuyển vào "Lưu trữ", hợp đồng mở lại bước lập nháp cho đợt sau (nếu còn đợt chưa thu) */
function archiveCycle(c0, r, full, left) {
  if (!list(c0.accFiles).length && c0.accStep !== 'official') return;
  const by = r.confirmedBy || 'Kế toán', at = nowIso();
  serverUpdate('contracts', arr => {
    const c = (arr || []).find(x => String(x.id) === String(c0.id)); if (!c) return undefined;
    c.accArchive = list(c.accArchive).concat([{ at, by, receiptCode: r.code || '', amount: Number(r.amount) || 0, stageId: r.stageId || '', files: list(c.accFiles) }]).slice(-40);
    c.accFiles = [];
    if (left > 1) { c.accStep = 'accounting'; c.accStepAt = at; c.accStepBy = 'Hệ thống'; }
    c.accLog = list(c.accLog).concat([{ at, by: 'Hệ thống', action: 'close', text: `Phiếu ${r.code || ''} đã thu tiền → kết thúc luồng hồ sơ đợt này (${list(c0.accFiles).length} tệp chuyển vào Lưu trữ)` + (left > 1 ? '; mở lại bước Kế toán lập nháp cho đợt sau.' : '; hợp đồng đã thu đủ.') }]).slice(-200);
    return arr;
  }, 'flow521');
}

// ---------- 2) Khách đã xác nhận hoá đơn nháp ----------
export function customerConfirmed(user, rid, b = {}) {
  const r0 = list(peek('receipts')).find(x => String(x.id) === String(rid));
  if (!r0) throw err('Không tìm thấy phiếu thu.', 404);
  const c0 = loadContract(user, r0.contractId);
  if (!canFlow(user, c0)) throw err('Chỉ Sales phụ trách, Account / PM, Admin hồ sơ, Kế toán hoặc BOD xác nhận thay khách.', 403);
  if (r0.status === 'Đã huỷ') throw err('Phiếu thu đã huỷ.');
  if (r0.status === 'Đã xác nhận') return { ok: true, already: 'paid', receipt: r0 };
  if (r0.noInvoice || ['invoice_confirmed', 'issued', 'paid'].includes(r0.step || 'paid')) return { ok: true, already: r0.step || 'paid', receipt: r0 };
  const at = isDate(b.date) && b.date <= vnDay() ? b.date : vnDay();
  const st = list(c0.schedule).find(s => String(s.id) === String(r0.stageId)), sl = st?.label || 'Đợt';
  serverUpdate('receipts', arr => {
    const r = (arr || []).find(x => String(x.id) === String(rid));
    if (!r || r.status !== 'Chờ xác nhận') throw err('Phiếu thu vừa được người khác cập nhật – tải lại để xem.', 409);
    r.step = 'invoice_confirmed'; r.invoiceConfirmedAt = at;
    r.stepLog = list(r.stepLog).concat([{ at: nowIso(), by: user.name, text: `Khách đã xác nhận hoá đơn nháp (${at.split('-').reverse().join('/')}) – báo Kế toán xuất hoá đơn` }]).slice(-30);
    r.updatedBy = user.name; r.updatedAt = nowIso();
    return arr;
  }, user.username);
  logContract(user, c0.id, `${sl}: khách đã xác nhận hoá đơn nháp (${r0.code || ''}) → chờ thanh toán, Kế toán xuất hoá đơn`, { stageId: r0.stageId });
  addTask({ id: 'auto_inv515-issue-' + r0.id, autoKey: 'inv515-issue-' + r0.id, text: `Xuất hoá đơn chính thức ${sl} (${VND(r0.amount)}) – khách đã xác nhận nháp · ${r0.code || ''} – HĐ ${label(c0)}`.slice(0, 300),
    sales: '', owners: [], start: '', done: false, due: vnDay(1) + 'T17:00', priority: 'Cao', listId: 'finance', ownerRole: ACC, refType: 'receipt', refId: r0.id,
    projectId: c0.dealId ? `prj_deal_${c0.dealId}` : '', createdBy: 'Luồng tự động Goku CRM', createdAt: nowIso(), subtasks: [], comments: [] });
  audit(user.username, 'receipts', 'flow-customer-ok', r0.id, `${r0.code || ''} ${sl}`);
  const us = users();
  notify(user, byRole(us, [ACC]), { title: '🧾 Khách đã xác nhận hoá đơn nháp', body: `${label(c0)} – ${sl} ${VND(r0.amount)}: xuất hoá đơn chính thức.`, url: '/#receipts', tag: 'flow515-' + r0.id, ref: { type: 'receipt', id: r0.id } });
  return { ok: true, receipt: list(peek('receipts')).find(x => String(x.id) === String(rid)), contract: stripRecord('contracts', list(peek('contracts')).find(x => String(x.id) === String(c0.id)), user) };
}

// ---------- 2b) V5.18: nút "Xuất hoá đơn chính thức" của từng đợt ----------
/** Đợt chưa yêu cầu → tạo phiếu & báo Kế toán xuất HĐ chính thức ngay; đang Hoá đơn nháp → như "khách đã xác nhận nháp"; đã báo rồi → nhắc lại Kế toán */
export function requestOfficialInvoice(user, id, stageId, b = {}) {
  const F = flowLib(), c0 = loadContract(user, id);
  if (!canFlow(user, c0)) throw err('Chỉ Sales phụ trách, Account / PM, Admin hồ sơ, Kế toán hoặc BOD yêu cầu xuất hoá đơn.', 403);
  if (c0.status === 'Nháp' || c0.status === 'Đã huỷ') throw err('Hợp đồng chưa ký hoặc đã huỷ – chưa xuất hoá đơn được.');
  const receipts = list(peek('receipts')), row = stageOf(c0, stageId, receipts), f = F.stageFlow(c0, row, receipts);
  if (f.state === 'paid') throw err(`${row.label} đã thanh toán đủ.`);
  if (f.state === 'draft' && f.receipt) return customerConfirmed(user, f.receipt.id, b);
  if (f.state === 'awaiting' && f.receipt) {
    const r = f.receipt;
    if (r.noInvoice) return { ok: true, already: 'noinvoice', receipt: r };
    if (r.step !== 'invoice_confirmed') return { ok: true, already: 'issued', receipt: r };
    // đã yêu cầu, Kế toán chưa xuất → nhắc lại
    notify(user, byRole(users(), [ACC]), { title: '🧾 Nhắc xuất hoá đơn chính thức', body: `${label(c0)} – ${row.label} ${VND(r.amount)}: ${user.name} nhắc xuất hoá đơn chính thức (${r.code || ''}).`, url: '/#receipts', tag: 'flow515-' + r.id, ref: { type: 'receipt', id: r.id } });
    logContract(user, c0.id, `${row.label}: nhắc Kế toán xuất hoá đơn chính thức (${r.code || ''})`, { stageId: row.id });
    return { ok: true, already: 'requested', reminded: true, receipt: r };
  }
  return { ...requestDraftInvoice(user, id, stageId, b, { official: true }), official: true };
}

// ---------- 3) Tự động theo phiếu thu: xuất hoá đơn → đóng việc; đã thanh toán → lịch sử HĐ + báo Sales ----------
export function handleCommit(pre) {
  if (!pre.has('receipts')) return;
  const before = new Map(list(pre.get('receipts')).map(r => [String(r.id), r])), contracts = list(peek('contracts'));
  const close = [], paid = [];
  for (const r of list(peek('receipts'))) {
    const p = before.get(String(r.id));
    if (r.status !== 'Chờ xác nhận' || ['issued', 'paid'].includes(r.step)) close.push('inv515-issue-' + r.id);
    if (r.status === 'Đã xác nhận' && p && p.status !== 'Đã xác nhận') paid.push(r);
  }
  const open = new Set(list(peek('tasks')).filter(t => !t.done && String(t.autoKey || '').startsWith('inv515-issue-')).map(t => t.autoKey));
  const keys = close.filter(k => open.has(k));
  if (keys.length) closeTasks(keys, 'Hệ thống (đã xuất hoá đơn / đã thanh toán)');
  if (!paid.length) return;
  const P = payTerms(), receipts = list(peek('receipts')), us = users();
  for (const r of paid) {
    const c = contracts.find(x => String(x.id) === String(r.contractId)); if (!c) continue;
    const row = P.stageRows(c, receipts).find(x => String(x.id) === String(r.stageId));
    const sl = row?.label || 'Đợt', full = row ? row.left <= 1 : false;
    logContract({ name: r.confirmedBy || 'Kế toán', role: ACC, username: 'flow515' }, c.id, `✓ ${full ? 'Đã thanh toán ' + sl : sl + ': đã thu ' + VND(r.amount) + ' (còn ' + VND(row?.left || 0) + ')'} – phiếu ${r.code || ''}`, { stageId: r.stageId || '', kind: 'paid' });
    try { if (r.noInvoice !== true) archiveCycle(c, r, full, P.stageRows(c, receipts).reduce((n, x) => n + Math.max(0, Number(x.left) || 0), 0)); } catch (e) { console.error('[contracts521] archive', e.message); }
    notify(null, byName(us, c.sales).concat(byRole(us, ['project_admin'])), { title: full ? `✓ Đã thanh toán ${sl}` : `💰 Đã thu một phần ${sl}`, body: `${label(c)}: ${VND(r.amount)} (${r.code || ''}).`, url: '/#contracts', tag: 'flow515-paid-' + r.id, ref: { type: 'contract', id: c.id } });
  }
}
onCommit(pre => { try { handleCommit(pre); } catch (e) { console.error('[contracts515]', e.message); } });

export function mount515(app, { wrap, requireAuth }) {
  app.post('/api/contracts515/:id/stages/:sid/draft-invoice', requireAuth, wrap(req => requestDraftInvoice(req.user, req.params.id, req.params.sid, req.body || {})));
  app.post('/api/contracts515/:id/stages/:sid/official-invoice', requireAuth, wrap(req => requestOfficialInvoice(req.user, req.params.id, req.params.sid, req.body || {})));
  app.post('/api/contracts515/receipts/:rid/customer-confirmed', requireAuth, wrap(req => customerConfirmed(req.user, req.params.rid, req.body || {})));
}
