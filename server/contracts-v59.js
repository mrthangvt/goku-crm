// Goku CRM V5.9 · Nhập / xuất dữ liệu Hợp đồng (tệp Lark Base .base và Excel theo mẫu nhập).
// Được nạp từ server/contracts-v51.js (mount có sẵn của modul Hợp đồng – không đổi lõi).
//  - Bộ chuyển đổi dùng chung với trình duyệt: public/assets/js/v59/lark-base.js (máy chủ tự giải nén .base bằng zlib, làm sạch
//    dữ liệu Excel gửi lên – không tin dữ liệu trình duyệt).
//  - Xem trước: Admin, BOD, Sales Admin (project_admin) và Kế toán (Kế toán CHỈ xem trước, không nhập).
//  - Nhập: Admin, BOD, Sales Admin – chạy ở MÁY CHỦ trong MỘT giao dịch SQLite (ghi thẳng theo bản ghi vào kv_items như lõi
//    state.js, tăng rev để trình duyệt đồng bộ chênh lệch). KHÔNG đi qua applyOps / serverUpdate → luồng tự động của lõi
//    (cơ hội Chốt → hợp đồng nháp + dự án + việc, phiếu thu chờ → việc / thông báo Kế toán) KHÔNG chạy cho dữ liệu lịch sử:
//    không tạo việc / thông báo hàng loạt. Dữ liệu được dựng sẵn để các lần lưu sau của người dùng cũng không sinh việc:
//    cơ hội Chốt có closedAt, đợt thanh toán không có `due` (chờ Sales Admin nhập căn cứ tính hạn), phiếu chờ ở bước "issued".
//  - Idempotent: mỗi bản ghi giữ larkId + importSource; nhập lại cùng tệp không tạo trùng (khớp larkId → mã → …).
//  - Sau khi nhập: tính lại lịch thanh toán V5.8 (trong bộ nhớ trước khi ghi) và đồng bộ phiếu thu "Đã xác nhận" → Sổ thu chi
//    (server/finance-v56.js syncReceipts; phiếu đánh dấu importedHistoric → Tài chính bỏ qua khi người nhập tắt tuỳ chọn).
//  - Lịch sử nhập (ai, lúc nào, tệp, số lượng) + Hoàn tác lần nhập gần nhất: xoá bản ghi do lần đó tạo, khôi phục bản ghi bị
//    ghi đè – chỉ khi các bản ghi chưa bị sửa sau khi nhập (so dấu vân tay) và không có chứng từ mới gắn vào.
//  - V5.9.1: "Cập nhật số liệu từ Lark" (refresh) – HĐ đã có cùng larkId được cập nhật trường tiền / phát sinh / larkRef ở mọi chế độ
//    (tự bật khi phát hiện HĐ nhập từ Lark bằng bản trước, chưa có larkRef); phiếu thu đã xác nhận không đổi, không thêm dòng sổ trùng,
//    không tạo việc / thông báo. Bảng "Đối chiếu với Lark" (xem trước + kết quả nhập).
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { db, tx, audit, meta } from './db.js';
import { ROOT } from './config.js';
import { peek } from './state.js';
import { payTerms } from './contracts-v58.js';

let LBM = null;
/** Bộ chuyển đổi dùng chung: public/assets/js/v59/lark-base.js */
export function larkBase() {
  if (LBM) return LBM;
  const m = { exports: {} };
  new Function('module', 'window', fs.readFileSync(path.join(ROOT, 'public/assets/js/v59/lark-base.js'), 'utf8'))(m, undefined);
  return (LBM = m.exports);
}
const err = (m, status = 400) => Object.assign(new Error(m), { status });
const list = v => Array.isArray(v) ? v : [];
const KEYS = ['customers', 'contacts', 'deals', 'contracts', 'receipts'];
export const IMPORT_ROLES = ['admin', 'bod', 'project_admin'];
export const PREVIEW_ROLES = [...IMPORT_ROLES, 'accountant'];
const vnDay = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const sha = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);
// Trường do luồng tự động / chuẩn hoá của lõi bổ sung sau khi nhập (không coi là "người dùng đã sửa")
const BENIGN = new Set(['projectId', 'notes', 'history', 'closedAt', 'closedAtAuto', 'acceptanceAdjust', 'priceAfterAcceptance', 'commissionRateSource', 'brands', 'brief', 'quotationDoc', 'service', 'year']);
const fp = r => sha(JSON.stringify(Object.keys(r || {}).filter(k => !BENIGN.has(k)).sort().map(k => [k, r[k]])));
const users = () => db.prepare('SELECT id, name, username, role FROM users WHERE active=1').all();
const ITEMS_MARKER = JSON.stringify({ __storage: 'kv_items', note: 'V4.7: dữ liệu khoá này lưu theo từng bản ghi trong bảng kv_items' });

db.exec(`CREATE TABLE IF NOT EXISTS contract59_imports (
  id TEXT PRIMARY KEY, at TEXT NOT NULL, user_id INTEGER, user_name TEXT DEFAULT '', file TEXT DEFAULT '', source TEXT DEFAULT '',
  mode TEXT DEFAULT '', years TEXT DEFAULT '', to_ledger INTEGER DEFAULT 1, counts TEXT DEFAULT '{}', totals TEXT DEFAULT '[]',
  written TEXT DEFAULT '{}', before TEXT DEFAULT '{}', warnings INTEGER DEFAULT 0, ledger TEXT DEFAULT '', status TEXT DEFAULT 'done',
  undone_at TEXT, undone_by TEXT
);`);

// ---------- Phiên xem trước (bộ nhớ, 30 phút) ----------
const SESSIONS = new Map();
function putSession(user, bundle) {
  const now = Date.now();
  for (const [k, s] of SESSIONS) if (now - s.at > 30 * 60e3) SESSIONS.delete(k);
  while (SESSIONS.size >= 8) SESSIONS.delete(SESSIONS.keys().next().value);
  const token = crypto.randomBytes(12).toString('hex');
  SESSIONS.set(token, { userId: user.id, bundle, at: now });
  return token;
}
function getSession(user, token) {
  const s = SESSIONS.get(String(token || ''));
  if (!s || s.userId !== user.id || Date.now() - s.at > 30 * 60e3) throw err('Phiên xem trước đã hết hạn – chọn lại tệp để xem trước.', 410);
  s.at = Date.now();
  return s.bundle;
}

function canPreview(user) { if (!PREVIEW_ROLES.includes(user?.role)) throw err('Chỉ Admin, BOD, Sales Admin (Admin hồ sơ) và Kế toán được xem trước dữ liệu nhập.', 403); }
function canImport(user) { if (!IMPORT_ROLES.includes(user?.role)) throw err(user?.role === 'accountant' ? 'Kế toán chỉ xem trước – nhờ Sales Admin / Admin bấm Nhập.' : 'Chỉ Admin, BOD, Sales Admin (Admin hồ sơ) được nhập dữ liệu hợp đồng.', 403); }
const current = () => Object.fromEntries(KEYS.map(k => [k, list(peek(k))]));
function options(b = {}) {
  const LB = larkBase();
  const years = Array.isArray(b.years) ? b.years.map(String).filter(y => /^(\d{4}|none)$/.test(y)).slice(0, 30) : null;
  return { mode: LB.MODES.includes(b.mode) ? b.mode : 'skip', years: years && years.length ? years : null, toLedger: b.toLedger !== false, refresh: b.refresh === true ? true : b.refresh === false ? false : undefined };
}
/** HĐ đã nhập từ Lark bằng bản trước 5.9.1 (chưa có larkRef để đối chiếu) */
const legacyLark = () => list(peek('contracts')).filter(c => c && c.larkId && c.importSource === 'lark-base' && !c.larkRef).length;
/** Mặc định "Cập nhật số liệu từ Lark": bật khi tệp .base và CRM còn HĐ nhập bằng bản trước */
function withRefresh(bundle, opt) { return { ...opt, refresh: opt.refresh === undefined ? (bundle.source !== 'excel' && legacyLark() > 0) : opt.refresh }; }
function reconOf(bundle, cur, p) { if (bundle.source === 'excel') return null; try { return larkBase().reconcilePlan(bundle, cur, p); } catch (e) { console.error('[contracts59 recon]', e.message); return null; } }
/** Tóm tắt trả về trình duyệt (không gửi toàn bộ bản ghi) */
function summary(bundle, p, user, token, cur) {
  const LB = larkBase();
  return { ok: true, token, file: bundle.file, source: bundle.source, tables: bundle.tables, stats: bundle.stats, years: LB.yearsOf(bundle), counts: p.counts, totals: p.totals,
    filtered: p.filtered, people: p.people, matches: p.matches || [], warnings: p.warnings.slice(0, 1500), warningCount: p.warnings.length, canImport: IMPORT_ROLES.includes(user.role), mode: p.mode,
    refresh: !!p.refresh, legacyLark: bundle.source === 'excel' ? 0 : legacyLark(), recon: reconOf(bundle, cur || current(), p) };
}

export async function bundleFromUpload(req) {
  const LB = larkBase();
  const kind = String(req.query.kind || req.body?.kind || '');
  if (kind === 'base') {
    const buf = Buffer.isBuffer(req.body) ? req.body : null;
    if (!buf || !buf.length) throw err('Chưa nhận được tệp .base.');
    if (buf.length > LB.MAX_BYTES) throw err('Tệp lớn hơn 30 MB – không nhận.', 413);
    const snap = await LB.readBase(buf, { gunzip: (b, max) => { try { return zlib.gunzipSync(b, { maxOutputLength: max }); } catch (e) { throw err(/maxOutputLength|buffer/i.test(e.message) ? 'Dữ liệu sau giải nén quá lớn.' : 'Không giải nén được tệp .base (tệp hỏng?).'); } } });
    const b = LB.convert(snap, { file: String(req.query.name || 'tep.base').slice(0, 200) });
    return LB.sanitize(b);
  }
  if (kind === 'bundle') {
    const b = req.body?.bundle;
    if (!b || typeof b !== 'object') throw err('Dữ liệu nhập không hợp lệ.');
    b.source = 'excel'; b.file = String(req.body?.file || 'excel.xlsx').slice(0, 200);
    return LB.sanitize(b);
  }
  throw err('Loại tệp không hỗ trợ (chỉ .base của Lark hoặc Excel theo mẫu).');
}

// ---------- Ghi theo lô trong 1 giao dịch (cùng định dạng lưu của lõi state.js) ----------
function itemsOnFor(key) {
  const row = db.prepare('SELECT items FROM kv WHERE key=?').get(key);
  if (row) return !!row.items;
  return process.env.STORAGE_V47 !== '0' && !!meta('storage_v47');
}
function writeBatch(changes, by) {
  const out = {};
  for (const key of Object.keys(changes)) {
    const ups = list(changes[key].upserts), dels = list(changes[key].deletes).map(String);
    if (!ups.length && !dels.length) continue;
    const rev = Number(meta('rev') || 0) + 1; meta('rev', rev);
    if (itemsOnFor(key)) {
      const exist = new Map(db.prepare('SELECT id, ord, deleted FROM kv_items WHERE key=?').all(key).map(r => [r.id, r]));
      let minOrd = db.prepare('SELECT MIN(ord) m FROM kv_items WHERE key=? AND deleted=0').get(key)?.m;
      minOrd = Number.isFinite(minOrd) ? minOrd : 0;
      const fresh = ups.filter(r => { const e = exist.get(String(r.id)); return !e || e.deleted; });
      const put = db.prepare("INSERT INTO kv_items(key,id,ord,value,rev,deleted,updated_by,updated_at) VALUES(?,?,?,?,?,0,?,datetime('now')) ON CONFLICT(key,id) DO UPDATE SET ord=excluded.ord, value=excluded.value, rev=excluded.rev, deleted=0, updated_by=excluded.updated_by, updated_at=excluded.updated_at");
      const upd = db.prepare("UPDATE kv_items SET value=?, rev=?, updated_by=?, updated_at=datetime('now') WHERE key=? AND id=?");
      let i = 0;
      for (const r of ups) {
        const id = String(r.id), j = JSON.stringify(r), e = exist.get(id);
        if (j.length > 1024 * 1024) throw err(`Bản ghi ${id} quá lớn.`);
        if (e && !e.deleted) upd.run(j, rev, by, key, id);
        else put.run(key, id, minOrd - fresh.length + (i++), j, rev, by); // bản ghi mới lên đầu danh sách (như lõi), giữ thứ tự nhập
      }
      const del = db.prepare("UPDATE kv_items SET deleted=1, rev=?, updated_by=?, updated_at=datetime('now') WHERE key=? AND id=? AND deleted=0");
      for (const id of dels) del.run(rev, by, key, id);
      db.prepare("INSERT INTO kv(key,value,rev,updated_by,updated_at,items) VALUES(?,?,?,?,datetime('now'),1) ON CONFLICT(key) DO UPDATE SET value=excluded.value, rev=excluded.rev, updated_by=excluded.updated_by, updated_at=excluded.updated_at, items=1").run(key, ITEMS_MARKER, rev, by);
    } else {
      const row = db.prepare('SELECT value FROM kv WHERE key=?').get(key);
      let arr = []; try { arr = row ? JSON.parse(row.value) : []; } catch { arr = []; }
      if (!Array.isArray(arr)) throw err(`Khoá ${key} không phải danh sách.`);
      const map = new Map(arr.map(x => [String(x?.id), x]));
      const fresh = [];
      for (const r of ups) { if (map.has(String(r.id))) map.set(String(r.id), r); else fresh.push(r); }
      const ds = new Set(dels);
      arr = [...fresh, ...arr.map(x => map.get(String(x?.id)))].filter(x => x && !ds.has(String(x.id)));
      const json = JSON.stringify(arr);
      if (json.length > 8 * 1024 * 1024) throw err(`Dữ liệu "${key}" vượt quá giới hạn lưu dạng khối (8 MB) – cần bật lưu theo bản ghi (V4.7).`);
      db.prepare("INSERT INTO kv(key,value,rev,updated_by,updated_at,items) VALUES(?,?,?,?,datetime('now'),0) ON CONFLICT(key) DO UPDATE SET value=excluded.value, rev=excluded.rev, updated_by=excluded.updated_by, updated_at=excluded.updated_at").run(key, json, rev, by);
    }
    out[key] = { upserts: ups.length, deletes: dels.length, rev };
  }
  return out;
}

async function ledgerSync() {
  try { const m = await import('./finance-v56.js'); return typeof m.syncReceipts === 'function' ? m.syncReceipts() : null; }
  catch (e) { console.error('[contracts59] đồng bộ sổ thu chi:', e.message); return { error: e.message }; }
}
/** Phiếu thu đã xác nhận có ngày trước ngày số dư đầu kỳ của tài khoản quỹ → không vào số dư (đã nằm trong số dư đầu kỳ) */
function ledgerNote() {
  try {
    const accs = db.prepare('SELECT data FROM fin_accounts').all().map(r => { try { return JSON.parse(r.data); } catch { return null; } }).filter(Boolean);
    const rows = db.prepare("SELECT account_id, date, amount FROM fin_txns WHERE source='receipt' AND status<>'void'").all();
    const od = Object.fromEntries(accs.map(a => [a.id, a.openingDate || '0000-00-00']));
    let before = 0, beforeN = 0, inN = 0, inAmt = 0;
    for (const r of rows) { if (r.date < (od[r.account_id] || '0000-00-00')) { before += r.amount; beforeN++; } else { inAmt += r.amount; inN++; } }
    return { accounts: accs.map(a => ({ id: a.id, name: a.name, openingDate: a.openingDate || '' })), beforeOpening: { count: beforeN, amount: before }, inPeriod: { count: inN, amount: inAmt } };
  } catch { return null; }
}

export function runImport(user, bundle, opt) {
  canImport(user);
  const LB = larkBase(), PT = payTerms();
  const importId = 'imp' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
  const p = LB.plan(bundle, current(), users(), { ...opt, importId, by: user.name, now: new Date().toISOString(), today: vnDay() });
  // V5.8: tính lại lịch thanh toán (đợt có căn cứ) trên bản ghi sẽ ghi
  const rcAll = list(peek('receipts')).filter(r => !p.upserts.receipts.some(x => String(x.id) === String(r.id))).concat(p.upserts.receipts);
  for (const c of p.upserts.contracts) { try { PT.recompute(c, rcAll.filter(r => String(r.contractId) === String(c.id))); } catch {} }
  const changes = Object.fromEntries(KEYS.map(k => [k, { upserts: p.upserts[k] }]));
  const written = Object.fromEntries(KEYS.map(k => [k, Object.fromEntries(p.upserts[k].map(r => [String(r.id), fp(r)]))]));
  const created = Object.fromEntries(KEYS.map(k => [k, p.created[k].map(String)]));
  const before = Object.fromEntries(KEYS.map(k => [k, p.before[k]]));
  const n = KEYS.reduce((a, k) => a + p.upserts[k].length, 0);
  let wrote = {};
  if (n) tx(() => {
    wrote = writeBatch(changes, user.username || 'import59');
    db.prepare('INSERT INTO contract59_imports(id,at,user_id,user_name,file,source,mode,years,to_ledger,counts,totals,written,before,warnings,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(importId, new Date().toISOString(), user.id, user.name, bundle.file || '', bundle.source || '', p.mode, (opt.years || []).join(','), opt.toLedger === false ? 0 : 1,
        JSON.stringify(p.counts), JSON.stringify(p.totals), JSON.stringify({ written, created }), JSON.stringify(before), p.warnings.length, 'done');
  });
  audit(user.username, 'contracts', 'import59', importId, `${bundle.file || ''}: ` + KEYS.map(k => `${k} +${p.counts[k].new}/~${p.counts[k].update}`).join(' '));
  return { importId, p, n, wrote };
}

/** Hoàn tác lần nhập gần nhất còn hiệu lực (an toàn: dừng nếu bản ghi đã bị sửa sau khi nhập / có chứng từ mới gắn vào) */
export function undoImport(user, id) {
  canImport(user);
  const row = db.prepare('SELECT * FROM contract59_imports WHERE id=?').get(String(id));
  if (!row) throw err('Không tìm thấy lần nhập.', 404);
  if (row.status !== 'done') throw err('Lần nhập này đã được hoàn tác.');
  const last = db.prepare("SELECT id FROM contract59_imports WHERE status='done' ORDER BY at DESC LIMIT 1").get();
  if (!last || last.id !== row.id) throw err('Chỉ hoàn tác được lần nhập GẦN NHẤT (hoàn tác lần sau trước).');
  const W = JSON.parse(row.written || '{}'), written = W.written || {}, created = W.created || {}, before = JSON.parse(row.before || '{}');
  const cur = current(), conflicts = [];
  const byId = k => new Map(cur[k].map(r => [String(r.id), r]));
  const maps = Object.fromEntries(KEYS.map(k => [k, byId(k)]));
  for (const k of KEYS) for (const [rid, h] of Object.entries(written[k] || {})) {
    const r = maps[k].get(rid);
    if (!r) continue; // đã bị xoá
    if (fp(r) !== h) conflicts.push(`${k === 'contracts' ? 'Hợp đồng' : k === 'receipts' ? 'Phiếu thu' : k === 'deals' ? 'Cơ hội' : k === 'customers' ? 'Khách hàng' : 'Liên hệ'} ${r.code || r.quote || r.name || rid} đã được sửa sau khi nhập`);
  }
  const newC = new Set(created.contracts || []), newD = new Set((created.deals || []).map(String)), newK = new Set((created.customers || []).map(String));
  for (const r of cur.receipts) if (newC.has(String(r.contractId)) && !(written.receipts || {})[String(r.id)]) conflicts.push(`Phiếu thu ${r.code || r.id} (lập sau khi nhập) gắn với hợp đồng do lần nhập tạo`);
  for (const c of cur.contracts) if (c.dealId != null && newD.has(String(c.dealId)) && !(written.contracts || {})[String(c.id)]) conflicts.push(`Hợp đồng ${c.code || c.id} (tạo sau khi nhập) gắn với cơ hội do lần nhập tạo`);
  for (const d of cur.deals) if (d.customerId != null && newK.has(String(d.customerId)) && !(written.deals || {})[String(d.id)]) conflicts.push(`Cơ hội ${d.quote || d.name || d.id} (tạo sau khi nhập) gắn với khách hàng do lần nhập tạo`);
  if (conflicts.length) throw err(`Không hoàn tác được an toàn (${conflicts.length} vướng mắc): ` + conflicts.slice(0, 8).join('; ') + (conflicts.length > 8 ? '…' : '') + '. Sửa / xoá thủ công các bản ghi này rồi thử lại.', 409);
  const changes = {};
  for (const k of KEYS) {
    const dels = (created[k] || []).map(String).filter(id => maps[k].has(id));
    const ups = list(before[k]).filter(r => maps[k].has(String(r.id)));
    changes[k] = { upserts: ups, deletes: dels };
  }
  let res = {};
  tx(() => {
    res = writeBatch(changes, user.username || 'import59-undo');
    db.prepare("UPDATE contract59_imports SET status='undone', undone_at=?, undone_by=? WHERE id=?").run(new Date().toISOString(), user.name, row.id);
  });
  audit(user.username, 'contracts', 'import59-undo', row.id, JSON.stringify(Object.fromEntries(KEYS.map(k => [k, changes[k].deletes.length + '/' + changes[k].upserts.length]))));
  return { ok: true, id: row.id, removed: Object.fromEntries(KEYS.map(k => [k, changes[k].deletes.length])), restored: Object.fromEntries(KEYS.map(k => [k, changes[k].upserts.length])), wrote: res };
}

function history() {
  const rows = db.prepare('SELECT id, at, user_name, file, source, mode, years, to_ledger, counts, totals, warnings, ledger, status, undone_at, undone_by FROM contract59_imports ORDER BY at DESC LIMIT 50').all();
  const lastDone = rows.find(r => r.status === 'done');
  return rows.map(r => ({ id: r.id, at: r.at, by: r.user_name, file: r.file, source: r.source, mode: r.mode, years: r.years ? r.years.split(',') : [], toLedger: !!r.to_ledger, counts: JSON.parse(r.counts || '{}'), totals: JSON.parse(r.totals || '[]'),
    warnings: r.warnings, ledger: r.ledger ? JSON.parse(r.ledger) : null, status: r.status, undoneAt: r.undone_at, undoneBy: r.undone_by, undoable: !!lastDone && lastDone.id === r.id }));
}

export function mount59(app, { wrap, requireAuth }) {
  // .base gửi dạng nhị phân (≤ 30 MB); Excel đã đọc ở trình duyệt gửi dạng JSON (gói chuẩn hoá – máy chủ làm sạch lại)
  const raw = express.raw({ type: req => !/json/i.test(String(req.headers['content-type'] || '')), limit: 31 * 1024 * 1024 });
  app.post('/api/contracts59/import/preview', requireAuth, raw, wrap(async req => {
    canPreview(req.user);
    const bundle = await bundleFromUpload(req);
    const LB = larkBase(), opt = withRefresh(bundle, options(req.body && !Buffer.isBuffer(req.body) ? req.body : req.query.opt ? JSON.parse(String(req.query.opt)) : {}));
    const cur = current(), p = LB.plan(bundle, cur, users(), { ...opt, by: req.user.name, today: vnDay() });
    audit(req.user.username, 'contracts', 'import59-preview', '', `${bundle.file}: ${bundle.stats?.counts?.contracts || 0} HĐ`);
    return summary(bundle, p, req.user, putSession(req.user, bundle), cur);
  }));
  app.post('/api/contracts59/import/plan', requireAuth, wrap(req => {
    canPreview(req.user);
    const bundle = getSession(req.user, req.body?.token), LB = larkBase();
    const cur = current(), p = LB.plan(bundle, cur, users(), { ...withRefresh(bundle, options(req.body)), by: req.user.name, today: vnDay() });
    return summary(bundle, p, req.user, req.body.token, cur);
  }));
  app.post('/api/contracts59/import/commit', requireAuth, wrap(async req => {
    canImport(req.user);
    const bundle = getSession(req.user, req.body?.token), opt = withRefresh(bundle, options(req.body));
    const t0 = Date.now();
    const r = runImport(req.user, bundle, opt);
    const ledger = r.n ? await ledgerSync() : null, note = ledgerNote();
    if (r.n) db.prepare('UPDATE contract59_imports SET ledger=? WHERE id=?').run(JSON.stringify({ sync: ledger, ...(note || {}) }), r.importId);
    SESSIONS.delete(String(req.body.token));
    // đối chiếu với Lark trên dữ liệu CRM SAU khi ghi (số Lark = larkRef lưu trên HĐ)
    let recon = null;
    if (bundle.source !== 'excel') { try { const ids = new Set(list(r.p.filteredLarkIds)); recon = larkBase().reconcile(list(peek('contracts')).filter(c => c && ids.has(c.larkId)), list(peek('receipts'))); } catch (e) { console.error('[contracts59 recon]', e.message); } }
    return { ok: true, importId: r.importId, counts: r.p.counts, totals: r.p.totals, warnings: r.p.warnings.length, written: r.n, ledger, ledgerNote: note, ms: Date.now() - t0, refresh: !!r.p.refresh, recon };
  }));
  app.get('/api/contracts59/import/history', requireAuth, wrap(req => { canPreview(req.user); return { ok: true, items: history(), canImport: IMPORT_ROLES.includes(req.user.role) }; }));
  app.post('/api/contracts59/import/:id/undo', requireAuth, wrap(async req => {
    const out = undoImport(req.user, req.params.id);
    out.ledger = await ledgerSync();
    return out;
  }));
}
