// Goku CRM V5.6 · Modul "Tài chính & Tài sản nội bộ" (menu Tài chính & Tài sản)
// - BOD (toàn quyền), Kế toán (mặc định ghi sổ) và – từ V5.7 – Quản trị hệ thống (mặc định CHỈ XEM toàn bộ + quản lý phân quyền,
//   KHÔNG ghi sổ / duyệt chi trừ khi BOD nâng mức). Mức của vai trò Kế toán / Admin và quyền riêng từng tài khoản chỉnh trong
//   Cài đặt → Phân quyền (BOD luôn toàn quyền, không ai hạ được). Vai trò khác bị chặn 403 ở MÁY CHỦ trừ khi được cấp riêng.
// - V5.7: xuất Excel lưu trữ nhiều sheet (dựng ở trình duyệt từ /api/finance/data + /api/finance/logs), ghi lịch sử "Xuất Excel".
// - Dữ liệu tài chính KHÔNG đi qua kv `state` chung: lưu bảng SQL riêng fin_* (chỉ THÊM bảng – cài đè bản cũ không cần cấu hình).
// - Mọi thao tác ghi chạy trong 1 giao dịch (BEGIN IMMEDIATE): đánh số phiếu PT/PC, mã tài sản, số đề xuất ở máy chủ → không trùng.
// - Phiếu thu CRM "Đã xác nhận" → tự ghi dòng "Thu" vào Sổ thu chi (onCommit sau khi lưu + nút "Đồng bộ phiếu thu"), idempotent
//   theo mã phiếu thu (id dòng sổ = rcp_<id phiếu thu>); sửa phiếu → cập nhật; huỷ / bỏ xác nhận / xoá → dòng sổ bị gỡ (đánh dấu huỷ).
//   Chi hoa hồng Kế toán ghi nhận (commissionPayouts) → dòng "Chi" tương tự (hh_<id>).
// - Lõi tính toán & thao tác dùng chung với bản offline: public/assets/js/v56/finance-calc.js.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, tx, audit } from './db.js';
import { ROOT } from './config.js';
import { peek, onCommit } from './state.js';

let CORE = null;
export function finCore() {
  if (CORE) return CORE;
  const src = fs.readFileSync(path.join(ROOT, 'public/assets/js/v56/finance-calc.js'), 'utf8');
  const m = { exports: {} };
  new Function('module', 'window', src)(m, undefined);
  return (CORE = m.exports);
}

db.exec(`
CREATE TABLE IF NOT EXISTS fin_config (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_by TEXT DEFAULT '', updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS fin_accounts (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS fin_txns (
  id TEXT PRIMARY KEY, date TEXT NOT NULL, kind TEXT NOT NULL, account_id TEXT NOT NULL, amount INTEGER NOT NULL,
  ref TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'manual', source_id TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'active',
  data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS fin_txns_date ON fin_txns(date);
CREATE INDEX IF NOT EXISTS fin_txns_ref ON fin_txns(ref);
CREATE INDEX IF NOT EXISTS fin_txns_acc ON fin_txns(account_id);
CREATE UNIQUE INDEX IF NOT EXISTS fin_txns_src ON fin_txns(source, source_id) WHERE source_id <> '';
CREATE TABLE IF NOT EXISTS fin_assets (id TEXT PRIMARY KEY, code TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE UNIQUE INDEX IF NOT EXISTS fin_assets_code ON fin_assets(code);
CREATE TABLE IF NOT EXISTS fin_licenses (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS fin_proposals (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS fin_audits (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS fin_audit_items (id TEXT PRIMARY KEY, audit_id TEXT NOT NULL, asset_id TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS fin_audit_items_audit ON fin_audit_items(audit_id);
CREATE TABLE IF NOT EXISTS fin_seq (prefix TEXT PRIMARY KEY, n INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS fin_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, user_id INTEGER, user_name TEXT DEFAULT '',
  action TEXT DEFAULT '', entity TEXT DEFAULT '', entity_id TEXT DEFAULT '', summary TEXT DEFAULT '', legacy_key TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS fin_logs_at ON fin_logs(at);
`);

const TABLE = { accounts: 'fin_accounts', txns: 'fin_txns', assets: 'fin_assets', licenses: 'fin_licenses', proposals: 'fin_proposals', audits: 'fin_audits', auditItems: 'fin_audit_items' };
const err = (m, status = 400) => Object.assign(new Error(m), { status });
const parse = r => { try { return JSON.parse(r.data); } catch { return null; } };
const tbl = col => { const t = TABLE[col]; if (!t) throw err('Bộ dữ liệu không hợp lệ.', 500); return t; };

/** Kho SQL cho lõi dùng chung (gọi bên trong tx()) */
function sqlStore() {
  return {
    all: col => db.prepare(`SELECT data FROM ${tbl(col)}`).all().map(parse).filter(Boolean),
    get: (col, id) => { const r = db.prepare(`SELECT data FROM ${tbl(col)} WHERE id=?`).get(String(id)); return r ? parse(r) : null; },
    put(col, rec) {
      const t = tbl(col), id = String(rec.id), data = JSON.stringify(rec);
      if (col === 'txns') db.prepare(`INSERT INTO fin_txns(id,date,kind,account_id,amount,ref,source,source_id,status,data,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,datetime('now'))
        ON CONFLICT(id) DO UPDATE SET date=excluded.date, kind=excluded.kind, account_id=excluded.account_id, amount=excluded.amount, ref=excluded.ref, source=excluded.source, source_id=excluded.source_id, status=excluded.status, data=excluded.data, updated_at=excluded.updated_at`)
        .run(id, rec.date, rec.kind, String(rec.accountId || ''), Math.round(Number(rec.amount) || 0), rec.ref || '', rec.source || 'manual', rec.sourceId != null ? String(rec.sourceId) : '', rec.status || 'active', data);
      else if (col === 'assets') db.prepare(`INSERT INTO fin_assets(id,code,data,updated_at) VALUES(?,?,?,datetime('now')) ON CONFLICT(id) DO UPDATE SET code=excluded.code, data=excluded.data, updated_at=excluded.updated_at`).run(id, String(rec.code || id), data);
      else if (col === 'auditItems') db.prepare(`INSERT INTO fin_audit_items(id,audit_id,asset_id,data,updated_at) VALUES(?,?,?,?,datetime('now')) ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at`).run(id, String(rec.auditId), String(rec.assetId), data);
      else db.prepare(`INSERT INTO ${t}(id,data,updated_at) VALUES(?,?,datetime('now')) ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at`).run(id, data);
    },
    del: (col, id) => { db.prepare(`DELETE FROM ${tbl(col)} WHERE id=?`).run(String(id)); },
    seq(prefix, init) {
      const r = db.prepare('SELECT n FROM fin_seq WHERE prefix=?').get(prefix);
      const n = (r ? Number(r.n) : Math.max(0, Number(init()) || 0)) + 1;
      db.prepare('INSERT INTO fin_seq(prefix,n) VALUES(?,?) ON CONFLICT(prefix) DO UPDATE SET n=excluded.n').run(prefix, n);
      return n;
    },
    refExists: (ref, exceptId = '') => !!db.prepare("SELECT 1 FROM fin_txns WHERE ref=? AND status<>'void' AND id<>? LIMIT 1").get(String(ref), String(exceptId || '')),
    codeExists: (code, exceptId = '') => !!db.prepare('SELECT 1 FROM fin_assets WHERE code=? AND id<>? LIMIT 1').get(String(code), String(exceptId || '')),
    sourced: sources => db.prepare(`SELECT data FROM fin_txns WHERE source IN (${sources.map(() => '?').join(',')})`).all(...sources).map(parse).filter(Boolean),
    uid: p => p + '_' + Date.now().toString(36) + crypto.randomBytes(4).toString('hex'),
    cfg: () => getConfig(),
    setCfg(c, u) { db.prepare("INSERT INTO fin_config(k,v,updated_by,updated_at) VALUES('main',?,?,datetime('now')) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_by=excluded.updated_by, updated_at=excluded.updated_at").run(JSON.stringify(c), u?.name || ''); },
    log(u, action, entity, entityId, summary) {
      db.prepare('INSERT INTO fin_logs(at,user_id,user_name,action,entity,entity_id,summary) VALUES(?,?,?,?,?,?,?)')
        .run(new Date().toISOString(), Number(u?.id) || null, String(u?.name || ''), String(action || ''), String(entity || ''), String(entityId ?? ''), String(summary || '').slice(0, 1000));
    },
    legacyLogKeys: () => db.prepare("SELECT legacy_key k FROM fin_logs WHERE legacy_key<>''").all().map(r => r.k),
    legacyLog(k, l) {
      db.prepare('INSERT INTO fin_logs(at,user_id,user_name,action,entity,entity_id,summary,legacy_key) VALUES(?,?,?,?,?,?,?,?)')
        .run(/^\d{4}-\d{2}-\d{2}T/.test(String(l.at || '')) ? String(l.at) : new Date().toISOString(), null, 'Bản cũ', String(l.action || '').slice(0, 80), String(l.entity || '').slice(0, 80), String(l.entityId || '').slice(0, 80), String(l.summary || '').slice(0, 1000), k);
    }
  };
}

function getConfig() {
  const r = db.prepare("SELECT v FROM fin_config WHERE k='main'").get();
  let v = null; try { v = r ? JSON.parse(r.v) : null; } catch {}
  return finCore().cfgOf(v);
}
// Lần đầu: tạo cấu hình mặc định + 2 tài khoản quỹ (số dư 0 từ đầu năm – BOD sửa lại số dư đầu kỳ thật trong Cài đặt)
function ensureInit() {
  if (db.prepare("SELECT 1 FROM fin_config WHERE k='main'").get()) return;
  tx(() => {
    const S = sqlStore(), F = finCore(), cfg = F.cfgOf(null), y = F.today().slice(0, 4);
    if (!S.all('accounts').length) {
      const now = new Date().toISOString();
      S.put('accounts', { id: 'acc_cash', name: 'Quỹ tiền mặt', type: 'TM', bank: '', order: 1, opening: 0, openingDate: y + '-01-01', seeded: true, createdAt: now, createdBy: 'Hệ thống' });
      S.put('accounts', { id: 'acc_bank', name: 'TK ngân hàng chính', type: 'NH', bank: '', order: 2, opening: 0, openingDate: y + '-01-01', seeded: true, createdAt: now, createdBy: 'Hệ thống' });
      cfg.methodMap = { 'Chuyển khoản': 'acc_bank', 'Tiền mặt': 'acc_cash', 'Chuyển khoản cá nhân': 'acc_bank', 'Bù trừ công nợ': 'skip', 'Khác': 'acc_bank' };
    }
    S.setCfg(cfg, { name: 'Hệ thống' });
  });
}
ensureInit();

// V5.8: lõi điều khoản thanh toán của modul Hợp đồng (đối trừ đúng đợt, ngày dự kiến tiền về + mức tin cậy, công nợ).
// Đọc an toàn: modul Hợp đồng cũ (chưa có tệp) → Tiền về tính như V5.7.
let PTERMS;
function payTerms() {
  if (PTERMS !== undefined) return PTERMS;
  try { const src = fs.readFileSync(path.join(ROOT, 'public/assets/js/v58/payment-terms.js'), 'utf8'); const m = { exports: {} }; new Function('module', 'window', src)(m, undefined); PTERMS = m.exports && m.exports.stageRows ? m.exports : null; }
  catch { PTERMS = null; }
  return PTERMS;
}
const inflowNow = day => finCore().inflow(peek('contracts') || [], peek('receipts') || [], day, { terms: payTerms() });
const activeUsers = () => db.prepare('SELECT id, name, username, role FROM users WHERE active=1 ORDER BY name').all();
export function finLevel(user) { return finCore().levelOf(user, getConfig()); }
const DENY = 'Modul Tài chính & Tài sản chỉ dành cho Ban giám đốc (BOD), Kế toán và Quản trị hệ thống (hoặc tài khoản được cấp quyền). Liên hệ BOD để được cấp quyền.';

function ctxNow() { return { receipts: peek('receipts') || [], contracts: peek('contracts') || [], payouts: peek('commissionPayouts') || [], users: activeUsers() }; }
const SYS = { id: 0, name: 'Hệ thống (đồng bộ phiếu thu)', role: 'system' };
/** Đồng bộ phiếu thu / chi hoa hồng → sổ thu chi (idempotent) */
export function syncReceipts(user = SYS, manual = false) {
  const ctx = ctxNow();
  return tx(() => finCore().run(sqlStore(), 'syncReceipts', { manual }, user, 'full', ctx));
}
let syncTimer = null;
function scheduleSync() {
  if (syncTimer) return;
  syncTimer = setTimeout(() => { syncTimer = null; try { syncReceipts(); } catch (e) { console.error('[finance] đồng bộ phiếu thu:', e.message); } }, 50);
  syncTimer.unref?.();
}
onCommit(pre => { if (pre.has('receipts') || pre.has('commissionPayouts') || pre.has('contracts')) scheduleSync(); });

function snapshot(level, user) {
  const S = sqlStore(), F = finCore(), cfg = getConfig(), manage = F.canManage(user, cfg), accounts = F.accList(S.all('accounts')), txns = S.all('txns');
  const bal = F.balances(accounts, txns);
  const day = F.today();
  return {
    ok: true, level, levelLabel: F.LEVEL_LABEL[level], today: day, opLevels: F.opLevels(), manage, privileged: F.privileged(user, cfg),
    config: cfg, accounts: accounts.map(a => ({ ...a, balance: bal[a.id] || 0 })), txns: txns.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''))),
    assets: S.all('assets'), licenses: S.all('licenses'), proposals: S.all('proposals'), audits: S.all('audits'), auditItems: S.all('auditItems'),
    inflow: inflowNow(day),
    users: manage ? activeUsers() : undefined
  };
}

export function mount(app, { wrap, requireAuth }) {
  const guard = (req, res, next) => {
    const lv = finLevel(req.user);
    if (!lv) { audit(req.user?.username, 'finance', 'deny', req.path, 'Không có quyền modul Tài chính'); return res.status(403).json({ ok: false, error: DENY }); }
    req.finLevel = lv; next();
  };
  /** Mức quyền của tôi (để hiện / ẩn menu) – không trả dữ liệu */
  app.get('/api/finance/me', requireAuth, (req, res) => { const lv = finLevel(req.user); res.json({ ok: true, access: !!lv, level: lv || null, manage: !!lv && finCore().canManage(req.user, getConfig()) }); });
  app.get('/api/finance/data', requireAuth, guard, wrap(req => snapshot(req.finLevel, req.user)));
  app.get('/api/finance/inflow', requireAuth, guard, wrap(() => ({ ok: true, inflow: inflowNow(finCore().today()) })));
  app.get('/api/finance/logs', requireAuth, guard, wrap(req => {
    // V5.7: xuất lưu trữ lấy theo khoảng thời gian (from / to = ISO, so với cột at) – tối đa 50.000 dòng
    const from = String(req.query.from || ''), to = String(req.query.to || ''), ranged = /^\d{4}-\d{2}-\d{2}/.test(from) || /^\d{4}-\d{2}-\d{2}/.test(to);
    const lim = Math.max(1, Math.min(ranged ? 50000 : 3000, Number(req.query.limit) || 800));
    const ent = String(req.query.entity || '');
    const where = [], args = [];
    if (ent) { where.push('entity=?'); args.push(ent); }
    if (/^\d{4}-\d{2}-\d{2}/.test(from)) { where.push('at>=?'); args.push(from); }
    if (/^\d{4}-\d{2}-\d{2}/.test(to)) { where.push('at<=?'); args.push(to); }
    const rows = db.prepare('SELECT * FROM fin_logs' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id DESC LIMIT ?').all(...args, lim);
    const ents = db.prepare('SELECT DISTINCT entity FROM fin_logs ORDER BY entity').all().map(r => r.entity).filter(Boolean);
    return { ok: true, logs: rows.map(r => ({ id: r.id, at: r.at, by: r.user_name, byId: r.user_id, action: r.action, entity: r.entity, entityId: r.entity_id, summary: r.summary, legacy: !!r.legacy_key })), entities: ents };
  }));
  app.post('/api/finance/sync', requireAuth, guard, wrap(req => {
    if (!finCore().can(req.finLevel, 'write')) throw err('Tài khoản chỉ có quyền xem.', 403);
    return { ok: true, result: syncReceipts(req.user, true) };
  }));
  app.post('/api/finance/op/:name', requireAuth, guard, wrap(req => {
    const name = String(req.params.name || '');
    const F = finCore();
    const ctx = name === 'setGrants' || name === 'setRoleLevels' ? { users: activeUsers() } : name === 'syncReceipts' ? ctxNow() : {};
    const out = tx(() => F.run(sqlStore(), name, req.body || {}, req.user, req.finLevel, ctx));
    if (out && out.resync) { try { syncReceipts(); } catch (e) { console.error('[finance] đồng bộ sau cài đặt:', e.message); } }
    audit(req.user.username, 'finance', name, String(req.body?.id || ''), '');
    return { ok: true, result: out };
  }));
  setTimeout(() => { try { syncReceipts(); } catch (e) { console.error('[finance] đồng bộ khi khởi động:', e.message); } }, 3000).unref();
}
