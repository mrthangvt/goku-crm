// Goku CRM V5.7 · Email (trang menu "Email") – lấy CRM làm trung tâm, độc lập nhà cung cấp, sẵn sàng Zoho Mail.
// - Nhà cung cấp: Zoho Mail (OAuth2, mỗi nhân viên kết nối hộp thư của CHÍNH MÌNH – mặc định; hoặc hộp thư chung công ty do Admin
//   kết nối). Lark Mail cũ vẫn là nhà cung cấp tuỳ chọn (mặc định ẩn ở trang Email, không đụng lịch Lark).
// - Quyền: chỉ các vai trò dùng email (như Lark Mail trước đây); mỗi người chỉ đọc thư của hộp thư mình (hoặc hộp thư chung khi
//   Admin bật chế độ đó); liên kết CRM chỉ tính trên bản ghi người đó được xem (filterForUser).
// - Bí mật: Client Secret + token lưu mã hoá (settings.setSecret – AES-256-GCM), KHÔNG BAO GIỜ trả về trình duyệt.
// - Lưu tạm metadata thư (không lưu nội dung) để gắn CRM / nhóm theo khách hàng – cơ hội – hợp đồng.
// - Nhật ký email CRM: thư gửi qua CRM (Zoho) hoặc "Mở trong ứng dụng mail" (mailto) + ghi chú vào Cơ hội / Lead liên quan.
// - Chỉ THÊM bảng mới, không đổi dữ liệu cũ. Được gắn vào máy chủ từ server/calendar-v54.js (mount).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, audit } from './db.js';
import { config, ROOT } from './config.js';
import { peek, applyOps } from './state.js';
import { filterForUser } from './scope.js';
import { getSecret, setSecret } from './settings.js';
import * as Z from './zoho-mail.js';

db.exec(`
CREATE TABLE IF NOT EXISTS mail57_config (k TEXT PRIMARY KEY, v TEXT, updated_by TEXT DEFAULT '', updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS mail57_accounts (
  owner_id INTEGER PRIMARY KEY, provider TEXT NOT NULL DEFAULT 'zoho', email TEXT DEFAULT '', display_name TEXT DEFAULT '',
  account_id TEXT DEFAULT '', dc TEXT DEFAULT 'com', folders TEXT DEFAULT '{}', connected_by TEXT DEFAULT '',
  connected_at TEXT NOT NULL DEFAULT (datetime('now')), last_sync TEXT, last_error TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS mail57_messages (
  owner_id INTEGER NOT NULL, provider TEXT NOT NULL, msg_id TEXT NOT NULL, folder TEXT NOT NULL DEFAULT 'inbox', folder_id TEXT DEFAULT '',
  thread_id TEXT DEFAULT '', from_addr TEXT DEFAULT '', from_name TEXT DEFAULT '', to_addr TEXT DEFAULT '', cc_addr TEXT DEFAULT '',
  subject TEXT DEFAULT '', summary TEXT DEFAULT '', at INTEGER NOT NULL DEFAULT 0, unread INTEGER NOT NULL DEFAULT 0, has_att INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (owner_id, provider, msg_id)
);
CREATE INDEX IF NOT EXISTS mail57_msg_at ON mail57_messages(owner_id, at);
CREATE TABLE IF NOT EXISTS mail57_links (
  owner_id INTEGER NOT NULL, provider TEXT NOT NULL, msg_id TEXT NOT NULL, ref_type TEXT NOT NULL, ref_id TEXT NOT NULL,
  by_name TEXT DEFAULT '', at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (owner_id, provider, msg_id, ref_type, ref_id)
);
CREATE TABLE IF NOT EXISTS mail57_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, user_name TEXT DEFAULT '', provider TEXT NOT NULL DEFAULT 'mailto',
  from_addr TEXT DEFAULT '', to_addr TEXT DEFAULT '', cc_addr TEXT DEFAULT '', subject TEXT DEFAULT '', body TEXT DEFAULT '',
  ref_type TEXT DEFAULT '', ref_id TEXT DEFAULT '', msg_id TEXT DEFAULT '', template TEXT DEFAULT '', at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS mail57_log_user ON mail57_log(user_id, id);
CREATE TABLE IF NOT EXISTS mail57_oauth (state TEXT PRIMARY KEY, user_id INTEGER NOT NULL, owner_id INTEGER NOT NULL, created_at INTEGER NOT NULL);
`);

export const MAIL_ROLES = ['admin', 'bod', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff', 'account_lead', 'account_staff'];
const REF_TYPES = ['contact', 'customer', 'lead', 'deal', 'contract'];
const REF_KEY = { contact: 'contacts', customer: 'customers', lead: 'leads', deal: 'deals', contract: 'contracts' };
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
const EMAIL_RE = /^[A-Z0-9._%+'-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;
const SECRET_KEY = 'mail57.zoho.clientSecret', TOKEN_KEY = owner => 'mail57.zoho.token.' + owner;

let LINK = null;
export function linker() {
  if (LINK) return LINK;
  const src = fs.readFileSync(path.join(ROOT, 'public/assets/js/v57/mail-link.js'), 'utf8');
  const m = { exports: {} }; new Function('module', 'window', src)(m, undefined);
  return (LINK = m.exports);
}

// ---------------------------------------------------------------- cấu hình
const cfgGet = k => db.prepare('SELECT v FROM mail57_config WHERE k=?').get(k)?.v ?? '';
const cfgSet = (k, v, by) => db.prepare("INSERT INTO mail57_config(k,v,updated_by,updated_at) VALUES(?,?,?,datetime('now')) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_by=excluded.updated_by, updated_at=excluded.updated_at").run(k, String(v ?? ''), by || '');
function zcfg() {
  return { clientId: cfgGet('zoho.clientId'), dc: Z.DCS[cfgGet('zoho.dc')] ? cfgGet('zoho.dc') : 'com', mode: cfgGet('zoho.mode') === 'shared' ? 'shared' : 'user', secret: getSecret(SECRET_KEY) };
}
export const redirectUri = () => config.publicUrl + '/api/mail57/zoho/callback';
const larkVisible = () => cfgGet('lark.visible') === '1';
function mustMail(user) { if (!user || !MAIL_ROLES.includes(user.role)) throw fail('Tài khoản không dùng trang Email.', 403); }
const accountRow = owner => db.prepare('SELECT * FROM mail57_accounts WHERE owner_id=?').get(owner);
/** Hộp thư người dùng này đọc được: hộp thư riêng (đã kết nối) → nếu không, hộp thư chung (chế độ "shared"). */
export function ownerFor(user) {
  if (accountRow(user.id)) return user.id;
  if (zcfg().mode === 'shared' && accountRow(0)) return 0;
  return null;
}
const accOut = a => a ? { connected: true, email: a.email, name: a.display_name, provider: a.provider, connectedAt: a.connected_at, lastSync: a.last_sync, lastError: a.last_error || '' } : { connected: false };

export function getConfig(user) {
  mustMail(user);
  const c = zcfg(), admin = user.role === 'admin';
  let lark = { enabled: false, mailbox: '' };
  try { lark = { enabled: !!(config.lark?.appId && config.lark?.appSecret && config.lark?.mailbox), mailbox: config.lark?.mailbox || '' }; } catch {}
  return {
    ok: true, provider: 'zoho', configured: !!(c.clientId && c.secret), mode: c.mode, dc: c.dc, dcs: Object.fromEntries(Object.entries(Z.DCS).map(([k, v]) => [k, v.label])),
    redirectUri: redirectUri(), scopes: Z.SCOPES, larkVisible: larkVisible(), lark, isAdmin: admin,
    me: accOut(accountRow(user.id)), shared: accOut(accountRow(0)), reading: ownerFor(user) === 0 ? 'shared' : ownerFor(user) === user.id ? 'me' : '',
    ...(admin ? { clientId: c.clientId, hasSecret: !!c.secret } : {})
  };
}
export function saveConfig(user, b = {}) {
  if (user?.role !== 'admin') throw fail('Chỉ Admin cấu hình kết nối email.', 403);
  if (b.clientId !== undefined) { const v = String(b.clientId).trim(); if (v && !/^[A-Za-z0-9._-]{6,120}$/.test(v)) throw fail('Client ID không hợp lệ.'); cfgSet('zoho.clientId', v, user.username); }
  if (b.clientSecret) { const v = String(b.clientSecret).trim(); if (!/^[A-Za-z0-9._-]{6,200}$/.test(v)) throw fail('Client Secret không hợp lệ.'); setSecret(SECRET_KEY, v, user.username); }
  if (b.clearSecret === true) setSecret(SECRET_KEY, '', user.username);
  if (b.dc !== undefined) { if (!Z.DCS[b.dc]) throw fail('Trung tâm dữ liệu không hợp lệ.'); cfgSet('zoho.dc', b.dc, user.username); }
  if (b.mode !== undefined) cfgSet('zoho.mode', b.mode === 'shared' ? 'shared' : 'user', user.username);
  if (b.larkVisible !== undefined) cfgSet('lark.visible', b.larkVisible ? '1' : '0', user.username);
  audit(user.username, 'mail57', 'config', '', Object.keys(b).filter(k => k !== 'clientSecret').join(', ') + (b.clientSecret ? ', clientSecret' : ''));
  return getConfig(user);
}

// ---------------------------------------------------------------- OAuth
export function connectUrl(user, target) {
  mustMail(user);
  const c = zcfg();
  if (!c.clientId || !c.secret) throw fail('Admin chưa cấu hình Zoho Mail (Client ID, Client Secret) trong Email → Cài đặt kết nối.');
  const owner = target === 'shared' ? 0 : user.id;
  if (owner === 0 && user.role !== 'admin') throw fail('Chỉ Admin kết nối hộp thư chung.', 403);
  const state = crypto.randomBytes(18).toString('hex');
  db.prepare('DELETE FROM mail57_oauth WHERE created_at < ?').run(Date.now() - 15 * 60 * 1000);
  db.prepare('INSERT INTO mail57_oauth(state,user_id,owner_id,created_at) VALUES(?,?,?,?)').run(state, user.id, owner, Date.now());
  return { ok: true, url: Z.authUrl({ dc: c.dc, clientId: c.clientId, redirectUri: redirectUri(), state }) };
}
export async function callback(user, q = {}) {
  const st = db.prepare('SELECT * FROM mail57_oauth WHERE state=?').get(String(q.state || ''));
  if (!st || st.user_id !== user.id || Date.now() - st.created_at > 15 * 60 * 1000) throw fail('Phiên kết nối không hợp lệ hoặc đã hết hạn – bấm Kết nối lại.');
  db.prepare('DELETE FROM mail57_oauth WHERE state=?').run(st.state);
  if (q.error) throw fail('Zoho: ' + String(q.error).slice(0, 100));
  if (!q.code) throw fail('Thiếu mã xác thực từ Zoho.');
  const c = zcfg();
  const t = await Z.exchange({ dc: c.dc, clientId: c.clientId, clientSecret: c.secret, redirectUri: redirectUri(), code: String(q.code) });
  if (!t.refresh_token) throw fail('Zoho không trả refresh token – hãy thu hồi quyền cũ của ứng dụng trong Zoho rồi kết nối lại.');
  const tok = { access: t.access_token, refresh: t.refresh_token, exp: Date.now() + (Number(t.expires_in) || 3600) * 1000 };
  const accs = await Z.api(c.dc, tok.access, 'GET', '/api/accounts');
  const a = (Array.isArray(accs) ? accs : [])[0];
  if (!a?.accountId) throw fail('Không đọc được tài khoản Zoho Mail của người đăng nhập.');
  let folders = {};
  try { folders = Z.pickFolders(await Z.api(c.dc, tok.access, 'GET', `/api/accounts/${encodeURIComponent(a.accountId)}/folders`)); } catch {}
  setSecret(TOKEN_KEY(st.owner_id), JSON.stringify(tok), user.username);
  const email = String(a.primaryEmailAddress || a.mailboxAddress || a.emailAddress?.[0]?.mailId || '').toLowerCase();
  db.prepare(`INSERT INTO mail57_accounts(owner_id,provider,email,display_name,account_id,dc,folders,connected_by,connected_at,last_error) VALUES(?,?,?,?,?,?,?,?,datetime('now'),'')
    ON CONFLICT(owner_id) DO UPDATE SET provider=excluded.provider,email=excluded.email,display_name=excluded.display_name,account_id=excluded.account_id,dc=excluded.dc,folders=excluded.folders,connected_by=excluded.connected_by,connected_at=excluded.connected_at,last_error=''`)
    .run(st.owner_id, 'zoho', email, String(a.displayName || a.accountDisplayName || ''), String(a.accountId), c.dc, JSON.stringify(folders), user.username);
  db.prepare('DELETE FROM mail57_messages WHERE owner_id=?').run(st.owner_id); // hộp thư mới → bỏ bộ đệm cũ
  audit(user.username, 'mail57', 'connect', String(st.owner_id), email);
  return { ok: true, email, owner: st.owner_id === 0 ? 'shared' : 'me' };
}
export function disconnect(user, target) {
  mustMail(user);
  const owner = target === 'shared' ? 0 : user.id;
  if (owner === 0 && user.role !== 'admin') throw fail('Chỉ Admin ngắt hộp thư chung.', 403);
  db.prepare('DELETE FROM mail57_accounts WHERE owner_id=?').run(owner);
  db.prepare('DELETE FROM mail57_messages WHERE owner_id=?').run(owner);
  db.prepare('DELETE FROM mail57_links WHERE owner_id=?').run(owner);
  setSecret(TOKEN_KEY(owner), '', user.username);
  audit(user.username, 'mail57', 'disconnect', String(owner), '');
  return { ok: true };
}

/** Gọi Zoho bằng token của hộp thư `owner`; tự làm mới access token (hết hạn / 401). */
async function withToken(owner, fn) {
  const a = accountRow(owner); if (!a) throw fail('Hộp thư chưa kết nối.', 400);
  const c = zcfg();
  let tok = {}; try { tok = JSON.parse(getSecret(TOKEN_KEY(owner)) || '{}'); } catch {}
  if (!tok.refresh) throw fail('Mất token Zoho – bấm Kết nối lại hộp thư.', 400);
  const renew = async () => {
    const t = await Z.refresh({ dc: a.dc || c.dc, clientId: c.clientId, clientSecret: c.secret, refreshToken: tok.refresh });
    tok = { ...tok, access: t.access_token, exp: Date.now() + (Number(t.expires_in) || 3600) * 1000 };
    setSecret(TOKEN_KEY(owner), JSON.stringify(tok), 'mail57');
  };
  try {
    if (!tok.access || !tok.exp || tok.exp - 60000 < Date.now()) await renew();
    try { return await fn(tok.access, a); }
    catch (e) { if (!e.auth) throw e; await renew(); return await fn(tok.access, a); }
  } catch (e) { db.prepare('UPDATE mail57_accounts SET last_error=? WHERE owner_id=?').run(String(e.message).slice(0, 300), owner); throw e; }
}

// ---------------------------------------------------------------- dữ liệu CRM trong quyền + gắn liên kết
function crmFor(user) {
  const data = {}; for (const k of Object.values(REF_KEY)) data[k] = peek(k) || [];
  return filterForUser(data, user, peek);
}
function selfEmails(user, owner) { const a = owner !== null && owner !== undefined ? accountRow(owner) : null; return [a?.email, user.email].filter(Boolean).map(x => String(x).toLowerCase()); }
const msgOut = r => ({ id: r.msg_id, provider: r.provider, folder: r.folder, folderId: r.folder_id, threadId: r.thread_id, from: r.from_addr, fromName: r.from_name, to: r.to_addr ? r.to_addr.split(',') : [], cc: r.cc_addr ? r.cc_addr.split(',') : [], subject: r.subject, summary: r.summary, at: r.at, unread: !!r.unread, hasAtt: !!r.has_att });
function withLinks(user, owner, list) {
  const L = linker(), idx = L.index(crmFor(user)), self = selfEmails(user, owner);
  const manual = new Map();
  if (owner !== null) for (const r of db.prepare('SELECT * FROM mail57_links WHERE owner_id=?').all(owner)) { const k = r.provider + ':' + r.msg_id; if (!manual.has(k)) manual.set(k, []); manual.get(k).push({ type: r.ref_type, id: r.ref_id }); }
  return list.map(m => ({ ...m, links: L.linksFor([m.from, ...(m.to || []), ...(m.cc || [])], idx, self, manual.get(m.provider + ':' + m.id) || []) }));
}

// ---------------------------------------------------------------- hộp thư
const upsertMsg = db.prepare(`INSERT INTO mail57_messages(owner_id,provider,msg_id,folder,folder_id,thread_id,from_addr,from_name,to_addr,cc_addr,subject,summary,at,unread,has_att,synced_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now')) ON CONFLICT(owner_id,provider,msg_id) DO UPDATE SET folder=excluded.folder,folder_id=excluded.folder_id,thread_id=excluded.thread_id,
  from_addr=excluded.from_addr,from_name=excluded.from_name,to_addr=excluded.to_addr,cc_addr=excluded.cc_addr,subject=excluded.subject,summary=excluded.summary,at=excluded.at,unread=excluded.unread,has_att=excluded.has_att,synced_at=excluded.synced_at`);
async function syncFolder(owner, folder, start = 1, limit = 50) {
  return withToken(owner, async (token, a) => {
    let folders = {}; try { folders = JSON.parse(a.folders || '{}'); } catch {}
    if (!folders[folder]) { folders = Z.pickFolders(await Z.api(a.dc, token, 'GET', `/api/accounts/${encodeURIComponent(a.account_id)}/folders`)); db.prepare('UPDATE mail57_accounts SET folders=? WHERE owner_id=?').run(JSON.stringify(folders), owner); }
    if (!folders[folder]) return 0;
    const list = await Z.api(a.dc, token, 'GET', `/api/accounts/${encodeURIComponent(a.account_id)}/messages/view`, { query: { folderId: folders[folder], start, limit, status: 'all', includeto: 'true' } });
    let n = 0;
    for (const raw of Array.isArray(list) ? list : []) {
      const m = Z.normalize(raw, folder); if (!m.id || m.id === 'undefined') continue;
      upsertMsg.run(owner, 'zoho', m.id, folder, m.folderId || folders[folder], m.threadId, m.from, m.fromName, m.to, m.cc, m.subject, m.summary, m.at, m.unread, m.hasAtt); n++;
    }
    db.prepare("UPDATE mail57_accounts SET last_sync=datetime('now'), last_error='' WHERE owner_id=?").run(owner);
    return n;
  });
}
export async function listMessages(user, q = {}) {
  mustMail(user);
  const owner = ownerFor(user);
  if (owner === null) return { ok: true, connected: false, messages: [] };
  const folders = ['inbox', 'sent', 'drafts'];
  let syncError = '';
  if (q.sync === '1' || q.sync === true) {
    const only = folders.includes(q.folder) ? [q.folder] : folders;
    const start = Math.max(1, Number(q.start) || 1), limit = Math.min(100, Math.max(1, Number(q.limit) || 40));
    for (const f of only) { try { await syncFolder(owner, f, start, limit); } catch (e) { syncError = e.message; break; } }
  }
  const rows = db.prepare('SELECT * FROM mail57_messages WHERE owner_id=? AND provider=? ORDER BY at DESC LIMIT 600').all(owner, 'zoho');
  return { ok: true, connected: true, mailbox: owner === 0 ? 'shared' : 'me', email: accountRow(owner)?.email || '', syncError, messages: withLinks(user, owner, rows.map(msgOut)) };
}
function ownMsg(user, provider, id) {
  const owner = ownerFor(user); if (owner === null) throw fail('Không tìm thấy thư.', 404);
  const r = db.prepare('SELECT * FROM mail57_messages WHERE owner_id=? AND provider=? AND msg_id=?').get(owner, provider, String(id));
  if (!r) throw fail('Không tìm thấy thư.', 404);
  return { owner, r };
}
export async function messageContent(user, id) {
  mustMail(user);
  const { owner, r } = ownMsg(user, 'zoho', id);
  const data = await withToken(owner, (token, a) => Z.api(a.dc, token, 'GET', `/api/accounts/${encodeURIComponent(a.account_id)}/folders/${encodeURIComponent(r.folder_id)}/messages/${encodeURIComponent(r.msg_id)}/content`));
  if (r.unread) db.prepare('UPDATE mail57_messages SET unread=0 WHERE owner_id=? AND provider=? AND msg_id=?').run(owner, 'zoho', r.msg_id);
  return { ok: true, id: r.msg_id, content: String(data?.content || '').slice(0, 2_000_000) };
}

// ---------------------------------------------------------------- gửi thư, nhật ký, gắn CRM
function cleanAddrs(v, label) {
  const list = String(Array.isArray(v) ? v.join(',') : v || '').split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);
  for (const e of list) if (!EMAIL_RE.test(e)) throw fail(`${label} không hợp lệ: ${e.slice(0, 80)}`);
  if (list.length > 30) throw fail('Tối đa 30 người nhận.');
  return list.map(x => x.toLowerCase());
}
function refCheck(user, ref) {
  if (!ref || !ref.type) return null;
  if (!REF_TYPES.includes(ref.type)) throw fail('Bản ghi CRM không hợp lệ.');
  const rec = (crmFor(user)[REF_KEY[ref.type]] || []).find(x => String(x.id) === String(ref.id));
  if (!rec) throw fail('Không tìm thấy bản ghi CRM (hoặc anh/chị không có quyền xem).', 404);
  return { type: ref.type, id: String(rec.id), rec };
}
/** Ghi nhật ký liên hệ vào Cơ hội / Lead (ghi chú) – theo quyền của chính người gửi; không được thì chỉ lưu nhật ký email. */
function noteToRecord(user, ref, text) {
  if (!ref || !['deal', 'lead'].includes(ref.type)) return false;
  const key = REF_KEY[ref.type], cur = (peek(key) || []).find(x => String(x.id) === ref.id); if (!cur) return false;
  const next = structuredClone(cur), field = ref.type === 'deal' ? 'notes' : 'note';
  next[field] = Array.isArray(next[field]) ? next[field] : [];
  next[field].unshift({ text, date: new Date().toLocaleDateString('vi-VN'), by: user.name, kind: 'email' });
  try { applyOps([{ key, type: 'items', upserts: [next] }], user); return true; } catch { return false; }
}
function writeLog(user, o) {
  const r = db.prepare('INSERT INTO mail57_log(user_id,user_name,provider,from_addr,to_addr,cc_addr,subject,body,ref_type,ref_id,msg_id,template) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(user.id, user.name, o.provider, o.from || '', o.to.join(','), (o.cc || []).join(','), o.subject, String(o.body || '').slice(0, 20000), o.ref?.type || '', o.ref?.id || '', o.msgId || '', o.template || '');
  const noted = noteToRecord(user, o.ref, `✉ Email "${o.subject.slice(0, 120)}" → ${o.to.join(', ').slice(0, 160)}${o.provider === 'mailto' ? ' (mở bằng ứng dụng mail)' : ' (gửi qua ' + (o.provider === 'zoho' ? 'Zoho Mail' : o.provider) + ')'}`);
  return { id: Number(r.lastInsertRowid), noted };
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export async function sendMail(user, b = {}) {
  mustMail(user);
  const to = cleanAddrs(b.to, 'Người nhận'), cc = cleanAddrs(b.cc, 'CC');
  if (!to.length) throw fail('Cần ít nhất 1 người nhận.');
  const subject = String(b.subject || '').trim().slice(0, 300), body = String(b.body || '').slice(0, 100000);
  if (!subject) throw fail('Cần nhập tiêu đề.');
  const ref = refCheck(user, b.ref);
  const owner = ownerFor(user);
  if (owner === null) throw fail('Chưa kết nối hộp thư Zoho – dùng "Mở trong ứng dụng mail" hoặc kết nối trong Email → Cài đặt.', 400);
  const content = '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.55">' + esc(body).replace(/\r?\n/g, '<br>').replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>') + '</div>';
  const res = await withToken(owner, (token, a) => Z.api(a.dc, token, 'POST', `/api/accounts/${encodeURIComponent(a.account_id)}/messages`, { body: { fromAddress: a.email, toAddress: to.join(','), ...(cc.length ? { ccAddress: cc.join(',') } : {}), subject, content, mailFormat: 'html' } }));
  const a = accountRow(owner);
  const log = writeLog(user, { provider: 'zoho', from: a?.email, to, cc, subject, body, ref, msgId: String(res?.messageId || ''), template: String(b.template || '').slice(0, 30) });
  audit(user.username, 'mail57', 'send', String(res?.messageId || ''), `${to.join(',')} · ${subject}`.slice(0, 300));
  return { ok: true, messageId: String(res?.messageId || ''), log };
}
export function logMail(user, b = {}) {
  mustMail(user);
  const to = cleanAddrs(b.to, 'Người nhận'), cc = cleanAddrs(b.cc, 'CC');
  if (!to.length) throw fail('Cần ít nhất 1 người nhận.');
  const subject = String(b.subject || '').trim().slice(0, 300); if (!subject) throw fail('Cần nhập tiêu đề.');
  const ref = refCheck(user, b.ref);
  return { ok: true, log: writeLog(user, { provider: 'mailto', from: user.email || '', to, cc, subject, body: b.body, ref, template: String(b.template || '').slice(0, 30) }) };
}
/** Nhật ký email CRM của chính người dùng + email Email Marketing đã gửi tới khách hàng trong quyền. */
export function listLog(user) {
  mustMail(user);
  const rows = db.prepare('SELECT * FROM mail57_log WHERE user_id=? ORDER BY id DESC LIMIT 300').all(user.id).map(r => ({
    id: 'log-' + r.id, provider: 'log', via: r.provider, folder: 'sent', from: r.from_addr || '', fromName: r.user_name, to: r.to_addr ? r.to_addr.split(',') : [], cc: r.cc_addr ? r.cc_addr.split(',') : [],
    subject: r.subject, summary: r.body.slice(0, 300), body: r.body, at: Date.parse(r.at.replace(' ', 'T') + 'Z') || Date.now(), unread: false, ref: r.ref_type ? { type: r.ref_type, id: r.ref_id } : null
  }));
  // Email Marketing: chỉ thư gửi tới địa chỉ thuộc bản ghi CRM người này được xem
  try {
    const idx = linker().index(crmFor(user));
    const known = Object.keys(idx.email);
    if (known.length) {
      const q = db.prepare(`SELECT s.id, s.email, s.sent_at, c.subject, c.name FROM em_sends s LEFT JOIN em_campaigns c ON c.id=s.campaign_id WHERE s.status='sent' AND s.sent_at IS NOT NULL AND lower(s.email) IN (${known.slice(0, 900).map(() => '?').join(',')}) ORDER BY s.id DESC LIMIT 100`).all(...known.slice(0, 900));
      for (const s of q) rows.push({ id: 'em-' + s.id, provider: 'emkt', via: 'emkt', folder: 'sent', from: '', fromName: 'Email Marketing', to: [String(s.email).toLowerCase()], cc: [], subject: s.subject || s.name || 'Chiến dịch email', summary: 'Chiến dịch: ' + (s.name || ''), body: '', at: Date.parse(String(s.sent_at).replace(' ', 'T') + (String(s.sent_at).endsWith('Z') ? '' : 'Z')) || 0, unread: false });
    }
  } catch { /* chưa có bảng Email Marketing */ }
  const owner = ownerFor(user);
  return { ok: true, items: withLinks(user, owner, rows).map(m => m.ref && !m.links.some(l => l.type === m.ref.type && String(l.id) === String(m.ref.id)) ? { ...m, links: [...m.links, ...manualLink(user, m.ref)] } : m) };
}
function manualLink(user, ref) { try { const r = refCheck(user, ref); return [{ type: r.type, id: r.id, name: r.rec.code ? r.rec.code + ' · ' + (r.rec.name || r.rec.customer || '') : (r.rec.name || r.rec.person || r.id), via: 'gắn khi gửi' }]; } catch { return []; } }
export function linkMessage(user, b = {}, remove = false) {
  mustMail(user);
  const { owner, r } = ownMsg(user, 'zoho', b.msgId);
  const ref = refCheck(user, { type: b.type, id: b.id });
  if (remove) db.prepare('DELETE FROM mail57_links WHERE owner_id=? AND provider=? AND msg_id=? AND ref_type=? AND ref_id=?').run(owner, 'zoho', r.msg_id, ref.type, ref.id);
  else db.prepare('INSERT OR IGNORE INTO mail57_links(owner_id,provider,msg_id,ref_type,ref_id,by_name) VALUES(?,?,?,?,?,?)').run(owner, 'zoho', r.msg_id, ref.type, ref.id, user.name);
  return { ok: true };
}

export function mount(app, h) {
  const { wrap, requireAuth } = h;
  const P = '/api/mail57';
  app.get(P + '/config', requireAuth, wrap(req => getConfig(req.user)));
  app.put(P + '/config', requireAuth, wrap(req => saveConfig(req.user, req.body || {})));
  app.get(P + '/zoho/connect', requireAuth, wrap(req => connectUrl(req.user, req.query.target)));
  app.get(P + '/zoho/callback', requireAuth, async (req, res) => {
    try { const r = await callback(req.user, req.query || {}); res.redirect('/#mail?mail57=connected&box=' + r.owner); }
    catch (e) { res.redirect('/#mail?mail57=error&msg=' + encodeURIComponent(String(e.message).slice(0, 200))); }
  });
  app.post(P + '/disconnect', requireAuth, wrap(req => disconnect(req.user, req.body?.target)));
  app.get(P + '/messages', requireAuth, wrap(req => listMessages(req.user, req.query || {})));
  app.get(P + '/messages/:id/content', requireAuth, wrap(req => messageContent(req.user, req.params.id)));
  app.post(P + '/send', requireAuth, wrap(req => sendMail(req.user, req.body || {})));
  app.post(P + '/log', requireAuth, wrap(req => logMail(req.user, req.body || {})));
  app.get(P + '/log', requireAuth, wrap(req => listLog(req.user)));
  app.post(P + '/link', requireAuth, wrap(req => linkMessage(req.user, req.body || {}, false)));
  app.post(P + '/unlink', requireAuth, wrap(req => linkMessage(req.user, req.body || {}, true)));
}
