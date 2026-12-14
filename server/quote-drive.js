// Goku CRM V5.10 · Cơ hội → thư mục & file Excel báo giá trên Google Drive dùng chung (vd goku.kinhdoanh@gmail.com).
// Cấu trúc:  Goku - Báo giá / <Năm> / [QUOTE#### - Khách hàng /]  QUOTE#### - Khách hàng - Tên cơ hội.xlsx
//   (thư mục riêng cho từng Quote là TUỲ CHỌN – mặc định tắt, đúng cấu trúc "Goku - Báo giá - Năm - Excel báo giá").
// - Admin cấu hình MỘT lần trong Cấu hình hệ thống: Client ID, Client Secret (mã hoá), tên thư mục gốc, email Drive dùng chung,
//   rồi bấm "Kết nối Google Drive" và đăng nhập đúng tài khoản đó. Token làm mới lưu mã hoá; KHÔNG BAO GIỜ gửi xuống trình duyệt.
// - Nhân viên chỉ thấy trạng thái (đã kết nối / chưa) và dùng nút trên Cơ hội; tệp Excel do trình duyệt dựng theo MẪU BÁO GIÁ
//   đang chọn (thư viện mẫu V5.5) rồi gửi lên, máy chủ đưa vào Drive.
// - Không tạo trùng: mỗi cơ hội 1 tệp (bảng gdrive_files); bấm lại / nhiều người cùng bấm → cập nhật đúng tệp đó (giữ nguyên link,
//   Drive lưu phiên bản cũ). Tệp / thư mục bị xoá trên Drive → tự tạo lại. Có nhật ký từng lần.
// - Quyền: người tạo phải XEM ĐƯỢC cơ hội đó (filterForUser) và được phân quyền ở Cơ hội (V5.15: theo Phân quyền dữ liệu, canQuote). Được gắn vào máy chủ từ server/admin-v51.js.
import crypto from 'node:crypto';
import { db, audit } from './db.js';
import { config } from './config.js';
import { peek, serverUpdate } from './state.js';
import { filterForUser, makeScope } from './scope.js';
import fs from 'node:fs';
import { fileRow as uploadRow, openFile } from './mkt.js';
import { getSecret, setSecret } from './settings.js';
import * as D from './gdrive.js';

db.exec(`
CREATE TABLE IF NOT EXISTS gdrive_config (k TEXT PRIMARY KEY, v TEXT, updated_by TEXT DEFAULT '', updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS gdrive_oauth (state TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS gdrive_files (
  deal_id TEXT PRIMARY KEY, file_id TEXT NOT NULL, name TEXT DEFAULT '', link TEXT DEFAULT '', folder_id TEXT DEFAULT '', folder_link TEXT DEFAULT '',
  year TEXT DEFAULT '', template TEXT DEFAULT '', created_by TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT DEFAULT '', updated_at TEXT NOT NULL DEFAULT (datetime('now')), versions INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS gdrive_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL DEFAULT (datetime('now')), user_name TEXT DEFAULT '', deal_id TEXT DEFAULT '',
  action TEXT DEFAULT '', ok INTEGER NOT NULL DEFAULT 1, msg TEXT DEFAULT ''
);
`);

export const QUOTE_ROLES = ['admin', 'bod', 'sales_director', 'sales_lead', 'sales', 'account_lead', 'account_staff', 'project_admin'];
/**
 * V5.15 · Ai được tạo folder & file báo giá: MỌI tài khoản được phân quyền ở phân hệ Cơ hội (Cấu hình → Phân quyền dữ liệu:
 * mức xem khác "Không xem" và không bị đặt "Chỉ xem"), không còn giới hạn theo danh sách vai trò cố định. Vẫn phải xem được
 * đúng cơ hội đó (filterForUser). Admin luôn được.
 */
export function canQuote(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  try { const sc = makeScope(user, peek); return sc.level('deals') !== 'none' && !sc.isReadOnly('deals'); } catch { return false; }
}
export const DEFAULT_ROOT = 'Goku - Báo giá';
export const DEFAULT_EMAIL = 'goku.kinhdoanh@gmail.com';
export const MAX_BYTES = 8 * 1024 * 1024;
const SECRET_KEY = 'gdrive.clientSecret', TOKEN_KEY = 'gdrive.token';
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
const EMAIL_RE = /^[A-Z0-9._%+'-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

const cfgGet = k => db.prepare('SELECT v FROM gdrive_config WHERE k=?').get(k)?.v ?? '';
const cfgSet = (k, v, by) => db.prepare("INSERT INTO gdrive_config(k,v,updated_by,updated_at) VALUES(?,?,?,datetime('now')) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_by=excluded.updated_by, updated_at=excluded.updated_at").run(k, String(v ?? ''), by || '');
const cfgDel = prefix => db.prepare('DELETE FROM gdrive_config WHERE k LIKE ?').run(prefix + '%');
export const redirectUri = () => config.publicUrl + '/api/gdrive/callback';
function cfg() {
  return {
    clientId: cfgGet('clientId'), secret: getSecret(SECRET_KEY), rootName: cfgGet('rootName') || DEFAULT_ROOT,
    email: (cfgGet('email') || DEFAULT_EMAIL).toLowerCase(), perQuote: cfgGet('perQuote') === '1', auto: cfgGet('auto') !== '0',
    account: cfgGet('account.email'), accountName: cfgGet('account.name'), connectedAt: cfgGet('account.at'), connectedBy: cfgGet('account.by'),
    lastError: cfgGet('lastError'), rootId: cfgGet('folder.root')
  };
}
const connected = c => !!(c.account && getSecret(TOKEN_KEY));
function log(user, dealId, action, ok, msg) {
  try { db.prepare('INSERT INTO gdrive_log(user_name,deal_id,action,ok,msg) VALUES(?,?,?,?,?)').run(user?.name || user?.username || '', String(dealId || ''), action, ok ? 1 : 0, String(msg || '').slice(0, 400)); } catch {}
}
const mustAdmin = user => { if (user?.role !== 'admin') throw fail('Chỉ Quản trị hệ thống cấu hình Google Drive.', 403); };

// ---------------------------------------------------------------- cấu hình (Admin)
/** Trạng thái cho MỌI người dùng đã đăng nhập (không chứa bí mật). Admin thấy thêm Client ID / redirect URI / nhật ký. */
export function getConfig(user) {
  const c = cfg(), admin = user?.role === 'admin';
  const out = {
    ok: true, configured: !!(c.clientId && c.secret), connected: connected(c), account: c.account, rootName: c.rootName, perQuote: c.perQuote, auto: c.auto,
    canCreate: canQuote(user), rootLink: c.rootId ? D.folderLink(c.rootId) : ''
  };
  if (admin) Object.assign(out, {
    clientId: c.clientId, hasSecret: !!c.secret, email: c.email, redirectUri: redirectUri(), origin: config.publicUrl, connectedAt: c.connectedAt, connectedBy: c.connectedBy,
    lastError: c.lastError, files: db.prepare('SELECT COUNT(*) n FROM gdrive_files').get().n,
    log: db.prepare('SELECT at,user_name,deal_id,action,ok,msg FROM gdrive_log ORDER BY id DESC LIMIT 30').all().map(r => ({ ...r, ok: !!r.ok }))
  });
  return out;
}
export function saveConfig(user, b = {}) {
  mustAdmin(user);
  if (b.clientId !== undefined) {
    const v = String(b.clientId).trim();
    if (v && !/^[A-Za-z0-9._-]{10,200}$/.test(v)) throw fail('Client ID không hợp lệ (dạng 1234…-xxxx.apps.googleusercontent.com).');
    if (v !== cfgGet('clientId')) cfgSet('clientId', v, user.username);
  }
  if (b.clientSecret !== undefined && String(b.clientSecret).trim()) {
    const v = String(b.clientSecret).trim();
    if (!/^[A-Za-z0-9._~+/=-]{8,200}$/.test(v)) throw fail('Client Secret không hợp lệ.');
    setSecret(SECRET_KEY, v, user.username);
  }
  if (b.email !== undefined) {
    const v = String(b.email).trim().toLowerCase();
    if (v && !EMAIL_RE.test(v)) throw fail('Email tài khoản Drive không hợp lệ.');
    cfgSet('email', v, user.username);
  }
  if (b.rootName !== undefined) {
    const v = cleanName(b.rootName, 120);
    if (!v) throw fail('Cần tên thư mục gốc.');
    if (v !== (cfgGet('rootName') || DEFAULT_ROOT)) { cfgSet('rootName', v, user.username); cfgDel('folder.'); } // đổi tên gốc → tạo / tìm lại thư mục
  }
  if (b.perQuote !== undefined) cfgSet('perQuote', b.perQuote ? '1' : '0', user.username);
  if (b.auto !== undefined) cfgSet('auto', b.auto ? '1' : '0', user.username);
  audit(user.username, 'gdrive', 'config', '', 'Cập nhật cấu hình Google Drive');
  return getConfig(user);
}
export function connectUrl(user) {
  mustAdmin(user);
  const c = cfg();
  if (!c.clientId || !c.secret) throw fail('Nhập Client ID và Client Secret rồi bấm Lưu trước khi kết nối.');
  const state = crypto.randomBytes(18).toString('hex');
  db.prepare('DELETE FROM gdrive_oauth WHERE created_at < ?').run(Date.now() - 15 * 60 * 1000);
  db.prepare('INSERT INTO gdrive_oauth(state,user_id,created_at) VALUES(?,?,?)').run(state, user.id, Date.now());
  return { ok: true, url: D.authUrl({ clientId: c.clientId, redirectUri: redirectUri(), state, loginHint: c.email }) };
}
export async function callback(user, q = {}) {
  const st = db.prepare('SELECT * FROM gdrive_oauth WHERE state=?').get(String(q.state || ''));
  if (!st || st.user_id !== user.id || Date.now() - st.created_at > 15 * 60 * 1000) throw fail('Phiên kết nối không hợp lệ hoặc đã hết hạn – bấm Kết nối lại.');
  db.prepare('DELETE FROM gdrive_oauth WHERE state=?').run(st.state);
  mustAdmin(user);
  if (q.error) throw fail('Google: ' + String(q.error).slice(0, 100) + (q.error === 'access_denied' ? ' (chưa đồng ý cấp quyền, hoặc tài khoản chưa có trong danh sách Test users)' : ''));
  if (!q.code) throw fail('Thiếu mã xác thực từ Google.');
  const c = cfg();
  const t = await D.exchange({ clientId: c.clientId, clientSecret: c.secret, redirectUri: redirectUri(), code: String(q.code) });
  // V5.10.1: màn hình đồng ý của Google cho bỏ tick từng quyền → bắt buộc có quyền Drive (drive.file)
  if (t.scope && !String(t.scope).split(/\s+/).includes('https://www.googleapis.com/auth/drive.file')) {
    if (t.refresh_token) await D.revoke(t.refresh_token);
    throw fail('Chưa cấp quyền Google Drive: trên trang của Google cần TICK ô "Xem, chỉnh sửa, tạo và xoá các tệp Google Drive cụ thể mà bạn dùng với ứng dụng này" (hoặc "Chọn tất cả") rồi bấm Tiếp tục. Bấm Kết nối lại để làm lại.');
  }
  if (!t.refresh_token) throw fail('Google không trả refresh token – vào myaccount.google.com → Bảo mật → Ứng dụng bên thứ ba, gỡ quyền của ứng dụng rồi kết nối lại.');
  const me = await D.whoami(t.access_token);
  if (c.email && me.email !== c.email) { await D.revoke(t.refresh_token); throw fail(`Đã đăng nhập ${me.email} – cần đăng nhập đúng tài khoản Drive dùng chung ${c.email}.`); }
  const old = getSecret(TOKEN_KEY);
  setSecret(TOKEN_KEY, JSON.stringify({ access: t.access_token, refresh: t.refresh_token, exp: Date.now() + (Number(t.expires_in) || 3600) * 1000 }), user.username);
  if (cfgGet('account.email') && cfgGet('account.email') !== me.email) { cfgDel('folder.'); db.prepare('DELETE FROM gdrive_files').run(); } // đổi tài khoản → thư mục / tệp cũ không còn thấy
  cfgSet('account.email', me.email, user.username); cfgSet('account.name', me.name, user.username);
  cfgSet('account.at', new Date().toISOString(), user.username); cfgSet('account.by', user.name || user.username, user.username); cfgSet('lastError', '', user.username);
  try { if (old) { const o = JSON.parse(old); if (o.refresh && o.refresh !== t.refresh_token) D.revoke(o.refresh); } } catch {}
  audit(user.username, 'gdrive', 'connect', '', me.email);
  log(user, '', 'connect', true, me.email);
  return { ok: true, email: me.email };
}
export async function disconnect(user) {
  mustAdmin(user);
  let tok = {}; try { tok = JSON.parse(getSecret(TOKEN_KEY) || '{}'); } catch {}
  if (tok.refresh) await D.revoke(tok.refresh);
  setSecret(TOKEN_KEY, '', user.username);
  for (const k of ['account.email', 'account.name', 'account.at', 'account.by', 'lastError']) cfgSet(k, '', user.username);
  audit(user.username, 'gdrive', 'disconnect', '', '');
  log(user, '', 'disconnect', true, '');
  return getConfig(user);
}

/** Gọi Drive bằng token chung; tự làm mới access token (hết hạn / 401). */
async function withToken(fn) {
  const c = cfg();
  if (!c.clientId || !c.secret) throw fail('Admin chưa cấu hình Google Drive (Cấu hình hệ thống → Google Drive báo giá).', 409);
  let tok = {}; try { tok = JSON.parse(getSecret(TOKEN_KEY) || '{}'); } catch {}
  if (!tok.refresh || !c.account) throw fail('Google Drive chưa kết nối – Admin vào Cấu hình hệ thống → Google Drive báo giá → Kết nối.', 409);
  const renew = async () => {
    const t = await D.refresh({ clientId: c.clientId, clientSecret: c.secret, refreshToken: tok.refresh });
    tok = { ...tok, access: t.access_token, exp: Date.now() + (Number(t.expires_in) || 3600) * 1000, ...(t.refresh_token ? { refresh: t.refresh_token } : {}) };
    setSecret(TOKEN_KEY, JSON.stringify(tok), 'gdrive');
  };
  try {
    if (!tok.access || !tok.exp || tok.exp - 60000 < Date.now()) await renew();
    let out;
    try { out = await fn(tok.access); }
    catch (e) { if (!e.auth) throw e; await renew(); out = await fn(tok.access); }
    if (cfgGet('lastError')) cfgSet('lastError', '', 'gdrive');
    return out;
  } catch (e) {
    cfgSet('lastError', String(e.message).slice(0, 300), 'gdrive');
    if (e.grant) e.message = 'Kết nối Google Drive đã hết hiệu lực (quyền bị thu hồi / ứng dụng đang ở chế độ Testing quá 7 ngày) – Admin bấm Kết nối lại.';
    throw e;
  }
}

// ---------------------------------------------------------------- thư mục
export function cleanName(s, max = 150) {
  return String(s ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[\\/:*?"<>|#%]+/g, '-').replace(/\s+/g, ' ').replace(/^[\s.-]+|[\s.]+$/g, '').slice(0, max).trim();
}
export function fileNameFor(d) {
  const parts = [d.quote || ('CH-' + d.id), d.customer, d.name].map(x => cleanName(x, 80)).filter(Boolean);
  const uniq = parts.filter((x, i) => parts.findIndex(y => y.toLowerCase() === x.toLowerCase()) === i);
  return cleanName(uniq.join(' - '), 180) + '.xlsx';
}
export const quoteFolderName = d => cleanName([d.quote || ('CH-' + d.id), d.customer].map(x => cleanName(x, 80)).filter(Boolean).join(' - '), 150);
const vnYear = () => String(new Date(Date.now() + 7 * 3600e3).getUTCFullYear());

async function ensureFolder(token, cacheKey, name, parentId) {
  const cached = cacheKey ? cfgGet(cacheKey) : '';
  if (cached) {
    try { const f = await D.getFile(token, cached); if (f && !f.trashed && f.mimeType === D.FOLDER_MIME && (!parentId || parentId === 'root' || (f.parents || []).includes(parentId))) return f; }
    catch (e) { if (!e.notFound) throw e; }
  }
  const found = await D.findFolder(token, name, parentId) || await D.createFolder(token, name, parentId);
  if (cacheKey) cfgSet(cacheKey, found.id, 'gdrive');
  return found;
}
async function folderFor(token, d, year) {
  const c = cfg();
  const root = await ensureFolder(token, 'folder.root', c.rootName, 'root');
  const y = await ensureFolder(token, 'folder.year.' + year, year, root.id);
  if (!c.perQuote) return y;
  return ensureFolder(token, '', quoteFolderName(d), y.id);
}
export async function testFolder(user) {
  mustAdmin(user);
  const year = vnYear();
  const out = await withToken(async token => {
    const c = cfg(), root = await ensureFolder(token, 'folder.root', c.rootName, 'root'), y = await ensureFolder(token, 'folder.year.' + year, year, root.id);
    return { root: { id: root.id, link: root.webViewLink || D.folderLink(root.id) }, year: { name: year, link: y.webViewLink || D.folderLink(y.id) } };
  });
  log(user, '', 'test', true, 'Thư mục ' + cfg().rootName + ' / ' + year);
  return { ok: true, ...out };
}

// ---------------------------------------------------------------- báo giá của cơ hội
function dealFor(user, id) {
  if (!canQuote(user)) throw fail('Tài khoản chưa được phân quyền ở Cơ hội (hoặc chỉ được xem) nên không tạo báo giá.', 403);
  const all = peek('deals') || [];
  const d = all.find(x => String(x.id) === String(id));
  if (!d) throw fail('Không tìm thấy cơ hội.', 404);
  const vis = filterForUser({ deals: all }, user, peek).deals || [];
  if (!vis.some(x => String(x.id) === String(id))) throw fail('Bạn không có quyền với cơ hội này.', 403);
  return d;
}
const fileRow = id => db.prepare('SELECT * FROM gdrive_files WHERE deal_id=?').get(String(id));
const rowOut = r => r ? { fileId: r.file_id, name: r.name, link: r.link, folderLink: r.folder_link, year: r.year, template: r.template, createdBy: r.created_by, createdAt: r.created_at, updatedBy: r.updated_by, updatedAt: r.updated_at, versions: r.versions } : null;
export function dealStatus(user, id) {
  dealFor(user, id);
  const c = cfg();
  return { ok: true, connected: connected(c), configured: !!(c.clientId && c.secret), perQuote: c.perQuote, auto: c.auto, file: rowOut(fileRow(id)) };
}

const locks = new Map(); // cơ hội → lần ghi đang chạy (bấm nhiều lần / nhiều người cùng bấm chỉ tạo 1 tệp)
function decodeXlsx(b64) {
  const s = String(b64 || '').replace(/^data:[^,]*,/, '');
  if (!s || !/^[A-Za-z0-9+/=\s]+$/.test(s)) throw fail('Thiếu tệp Excel báo giá.');
  const buf = Buffer.from(s, 'base64');
  if (buf.length < 100) throw fail('Tệp Excel báo giá rỗng.');
  if (buf.length > MAX_BYTES) throw fail('Tệp báo giá quá lớn (tối đa 8 MB).', 413);
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) throw fail('Tệp gửi lên không phải Excel (.xlsx).');
  return buf;
}
/**
 * Tạo hoặc cập nhật file Excel báo giá của cơ hội trên Drive.
 * body: { file: base64 .xlsx, template: tên mẫu, setLink: true|false (ghi link vào "Link báo giá" kể cả khi đang có link khác) }
 */
export async function saveQuote(user, id, b = {}) {
  const d = dealFor(user, id);
  const bytes = decodeXlsx(b.file);
  const key = String(id);
  while (locks.has(key)) { try { await locks.get(key); } catch {} }
  const p = (async () => {
    const name = fileNameFor(d), prev = fileRow(key), tpl = cleanName(b.template || '', 80);
    const res = await withToken(async token => {
      if (prev) {
        let f = null;
        try { f = await D.getFile(token, prev.file_id); } catch (e) { if (!e.notFound) throw e; }
        if (f && !f.trashed) {
          const u = await D.uploadReplace(token, { id: prev.file_id, name, bytes });
          return { file: { ...f, ...u }, folder: { id: prev.folder_id, webViewLink: prev.folder_link }, year: prev.year, updated: true };
        }
      }
      const year = vnYear(), folder = await folderFor(token, d, year);
      const f = await D.uploadNew(token, { name, parentId: folder.id, bytes });
      return { file: f, folder, year, updated: false, recreated: !!prev };
    });
    const link = res.file.webViewLink || ('https://docs.google.com/spreadsheets/d/' + res.file.id + '/edit'), fl = res.folder.webViewLink || D.folderLink(res.folder.id);
    if (prev && res.updated) db.prepare("UPDATE gdrive_files SET name=?,link=?,template=?,updated_by=?,updated_at=datetime('now'),versions=versions+1 WHERE deal_id=?").run(name, link, tpl, user.name || user.username, key);
    else db.prepare(`INSERT INTO gdrive_files(deal_id,file_id,name,link,folder_id,folder_link,year,template,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(deal_id) DO UPDATE SET file_id=excluded.file_id,name=excluded.name,link=excluded.link,folder_id=excluded.folder_id,folder_link=excluded.folder_link,year=excluded.year,template=excluded.template,updated_by=excluded.updated_by,updated_at=datetime('now'),versions=1`)
      .run(key, res.file.id, name, link, res.folder.id, fl, res.year, tpl, user.name || user.username, user.name || user.username);
    // ghi link vào cơ hội (máy chủ ghi trực tiếp các trường Drive – người dùng đã được kiểm tra quyền ở trên)
    let linkSet = false;
    const oldLink = String(d.quotationDoc || '').trim();
    const replaceable = !oldLink || oldLink === prev?.link || /drive\.google\.com|docs\.google\.com/.test(oldLink) && prev && oldLink.includes(prev.file_id);
    const at = new Date().toISOString(), by = user.name || user.username;
    serverUpdate('deals', list => {
      if (!Array.isArray(list)) return undefined;
      const i = list.findIndex(x => String(x.id) === key); if (i < 0) return undefined;
      const x = { ...list[i] };
      if (replaceable || b.setLink) { x.quotationDoc = link; linkSet = true; }
      x.quoteIssued = true;
      x.driveQuote = { fileId: res.file.id, name, link, folderLink: fl, year: res.year, template: tpl, at, by };
      x.notes = Array.isArray(x.notes) ? x.notes.slice() : [];
      x.notes.unshift({ text: (res.updated ? '☁ Cập nhật file báo giá trên Google Drive: ' : '☁ Tạo file báo giá trên Google Drive: ') + name + (tpl ? ' (mẫu ' + tpl + ')' : ''), date: new Date().toLocaleDateString('vi-VN'), by, kind: 'drive' });
      x.updatedAt = at;
      const next = list.slice(); next[i] = x; return next;
    }, user.username);
    audit(user.username, 'gdrive', res.updated ? 'update' : 'create', key, name);
    log(user, key, res.updated ? 'update' : res.recreated ? 'recreate' : 'create', true, name);
    return { ok: true, updated: res.updated, recreated: !!res.recreated, linkSet, link, folderLink: fl, name, year: res.year, file: rowOut(fileRow(key)) };
  })();
  locks.set(key, p);
  try { return await p; }
  catch (e) { log(user, key, 'save', false, e.message); throw e; }
  finally { if (locks.get(key) === p) locks.delete(key); }
}

/**
 * V5.15 · Tải tệp MẪU BÁO GIÁ cho người làm báo giá: mẫu do Admin / Sales Director / BOD tải lên (POST /api/files) trước đây chỉ
 * Admin + người tải lên (hoặc thành viên nhóm chat được chia sẻ) mở được → Sales khác không dựng được file. Nay ai có quyền làm
 * báo giá đều tải được – nhưng CHỈ những tệp đang nằm trong thư viện mẫu (v31.quoteTemplates), không mở được tệp bất kỳ.
 */
export function templateFile(user, fileId) {
  if (!canQuote(user)) throw fail('Tài khoản chưa được phân quyền ở Cơ hội.', 403);
  const q = (peek('v31') || {}).quoteTemplates, listed = (q && Array.isArray(q.list) ? q.list : []).some(t => t && String(t.fileId) === String(fileId));
  const f = listed && uploadRow(fileId);
  if (!f) throw fail('Không tìm thấy mẫu báo giá.', 404);
  const o = openFile(user, f.id);
  if (!o || !fs.existsSync(o.path)) throw fail('Tệp mẫu đã bị xoá khỏi máy chủ.', 404);
  return o;
}

export function mount(app, h) {
  const { wrap, requireAuth } = h;
  const P = '/api/gdrive';
  app.get(P + '/config', requireAuth, wrap(req => getConfig(req.user)));
  app.put(P + '/config', requireAuth, wrap(req => saveConfig(req.user, req.body || {})));
  app.get(P + '/connect', requireAuth, wrap(req => connectUrl(req.user)));
  app.get(P + '/callback', requireAuth, async (req, res) => {
    try { const r = await callback(req.user, req.query || {}); res.redirect('/#settings?gdrive=connected&email=' + encodeURIComponent(r.email)); }
    catch (e) { res.redirect('/#settings?gdrive=error&msg=' + encodeURIComponent(String(e.message).slice(0, 240))); }
  });
  app.post(P + '/disconnect', requireAuth, wrap(req => disconnect(req.user)));
  app.post(P + '/test', requireAuth, wrap(req => testFolder(req.user)));
  app.get(P + '/deals/:id', requireAuth, wrap(req => dealStatus(req.user, req.params.id)));
  app.get(P + '/template/:fileId', requireAuth, (req, res) => {
    try {
      const o = templateFile(req.user, req.params.fileId);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(o.name || 'mau-bao-gia.xlsx'));
      res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
      const st = fs.createReadStream(o.path); st.on('error', () => res.destroy()); st.pipe(res);
    } catch (e) { res.status(e.status || 400).json({ ok: false, error: e.message }); }
  });
  app.post(P + '/deals/:id/quote', requireAuth, wrap(req => saveQuote(req.user, req.params.id, req.body || {})));
}
