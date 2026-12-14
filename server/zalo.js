// Kết nối Zalo Official Account (Open API v3.0 + OAuth v4).
// - Webhook nhận tin nhắn / sự kiện của khách → lưu vào bảng SQL `zalo_messages` (V4.7)
// - Danh bạ + thông tin hội thoại (người phụ trách, tag, trạng thái) vẫn ở khối kv `v29Zalo` cho gọn
// - Nhân viên trả lời trong CRM → gửi tin "tư vấn" thật qua POST /v3.0/oa/message/cs (header access_token)
// Tài liệu: https://developers.zalo.me/docs/official-account (tin tư vấn, thông tin người dùng, webhook)
import crypto from 'node:crypto';
import { config } from './config.js';
import { db, getToken, setToken, audit } from './db.js';
import { serverUpdate, getKey } from './state.js';
import { makeScope, allUsers } from './scope.js';

const Z = config.zalo;
// V4.7: đổi được máy chủ Zalo (kiểm thử bằng máy chủ giả lập cục bộ)
const OAUTH = () => (process.env.ZALO_OAUTH_BASE || 'https://oauth.zaloapp.com').replace(/\/+$/, '') + '/v4/oa';
const OPENAPI = () => (process.env.ZALO_API_BASE || 'https://openapi.zalo.me').replace(/\/+$/, '');

export const zaloEnabled = () => !!(Z.appId && Z.appSecret);

export function zaloStatus() {
  const t = getToken('zalo');
  return {
    configured: zaloEnabled(), connected: !!t?.refresh_token,
    oaId: t?.oa_id || Z.oaId || '', accessExpires: t?.access_exp ? new Date(t.access_exp).toISOString() : null,
    refreshExpires: t?.refresh_exp ? new Date(t.refresh_exp).toISOString() : null,
    webhookUrl: `${config.publicUrl}/api/zalo/webhook`, callbackUrl: `${config.publicUrl}/api/zalo/oauth/callback`,
    verifySignature: Z.verifySignature && !!Z.oaSecret,
    lastError: t?.last_error || ''
  };
}

// ---------- Bảng SQL (V4.7) ----------
db.exec(`
CREATE TABLE IF NOT EXISTS zalo_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conv_id TEXT NOT NULL,
  user_id TEXT NOT NULL DEFAULT '',
  msg_key TEXT NOT NULL,
  zalo_msg_id TEXT NOT NULL DEFAULT '',
  dir TEXT NOT NULL DEFAULT 'in',
  sender_type TEXT NOT NULL DEFAULT 'customer',
  kind TEXT NOT NULL DEFAULT 'text',
  text TEXT NOT NULL DEFAULT '',
  media TEXT NOT NULL DEFAULT '',
  sender_name TEXT NOT NULL DEFAULT '',
  sender_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  error_code TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL,
  upd INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(conv_id, msg_key)
);
CREATE INDEX IF NOT EXISTS zalo_messages_conv_at ON zalo_messages(conv_id, at);
CREATE INDEX IF NOT EXISTS zalo_messages_user_at ON zalo_messages(user_id, at);
CREATE INDEX IF NOT EXISTS zalo_messages_conv_upd ON zalo_messages(conv_id, upd);
CREATE INDEX IF NOT EXISTS zalo_messages_zid ON zalo_messages(zalo_msg_id);
CREATE TABLE IF NOT EXISTS zalo_threads (conv_id TEXT PRIMARY KEY, read_at INTEGER NOT NULL DEFAULT 0, read_by TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS zalo_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, conv_id TEXT NOT NULL, text TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '', author_id TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS zalo_notes_conv ON zalo_notes(conv_id, at);
`);

const now = () => Date.now();
// upd luôn tăng (để trình duyệt hỏi "thay đổi sau mốc X" không bỏ sót 2 thay đổi cùng mili-giây)
let lastUpd = 0;
const tick = () => (lastUpd = Math.max(now(), lastUpd + 1));
const httpUrl = v => { const s = String(v || '').trim(); return /^https?:\/\/[^\s"'<>]+$/i.test(s) ? s.slice(0, 2000) : ''; };
const clip = (v, n) => String(v ?? '').slice(0, n);

// ---------- Lỗi Zalo → tiếng Việt ----------
const TOKEN_ERRORS = new Set([-124, -216, -220, -14014, -14019]);
const VI = {
  '-32': 'Gọi Zalo quá nhiều lần trong thời gian ngắn. Đợi ít phút rồi gửi lại.',
  '-124': 'Phiên truy cập Zalo (access token) đã hết hạn hoặc không hợp lệ.',
  '-201': 'Dữ liệu gửi sang Zalo không hợp lệ (mã khách hoặc nội dung sai định dạng / quá dài).',
  '-204': 'OA đã bị xoá hoặc vô hiệu hoá.',
  '-205': 'Không tìm thấy OA – kiểm tra OA đã liên kết với ứng dụng Zalo chưa.',
  '-209': 'Ứng dụng Zalo chưa được hỗ trợ API này.',
  '-210': 'Nội dung vượt giới hạn của Zalo (tối đa 2.000 ký tự).',
  '-211': 'OA đã dùng hết hạn mức (quota) gửi tin.',
  '-212': 'OA chưa được cấp quyền dùng API này – Admin kiểm tra quyền của ứng dụng trong Zalo Developers rồi cấp quyền lại.',
  '-213': 'Khách chưa quan tâm (follow) OA hoặc đã bỏ quan tâm, nên OA không gửi được tin tư vấn.',
  '-216': 'Phiên truy cập Zalo (access token) không hợp lệ hoặc đã hết hạn.',
  '-217': 'Khách đã chặn tin nhắn từ OA.',
  '-218': 'Khách đã nhận quá số tin cho phép từ OA.',
  '-219': 'Ứng dụng Zalo đã bị gỡ hoặc tạm khoá.',
  '-220': 'Phiên truy cập Zalo đã hết hạn hoặc bị thu hồi.',
  '-221': 'OA chưa được xác thực hoặc chưa đủ điều kiện dùng API này.',
  '-223': 'OA đã vượt hạn mức (quota) gửi tin.',
  '-224': 'Gói dịch vụ hiện tại của OA không hỗ trợ tính năng này – cần nâng cấp gói OA.',
  '-227': 'Tài khoản Zalo của khách bị khoá hoặc lâu không hoạt động.',
  '-230': 'Đã hết khung tương tác: khách chưa tương tác với OA trong thời gian Zalo cho phép gửi tin tư vấn. Chờ khách nhắn lại (hoặc dùng tin Giao dịch / ZNS).',
  '-232': 'Đã gửi hết số tin tư vấn được phép trong khung tương tác hiện tại. Chờ khách nhắn lại rồi trả lời tiếp.',
  '-235': 'Loại OA này không được Zalo hỗ trợ API.',
  '-240': 'API Zalo phiên bản cũ đã ngừng hỗ trợ.',
  '-321': 'Tài khoản Zalo Cloud liên kết với ứng dụng đã hết số dư hoặc không thanh toán được.',
  '-14002': 'Refresh token Zalo không hợp lệ hoặc đã dùng – Admin vào Kết nối OA bấm "Cấp quyền lại".',
  '-14003': 'Refresh token Zalo đã hết hạn – Admin vào Kết nối OA bấm "Cấp quyền lại".',
  '-14014': 'Mã xác thực Zalo không hợp lệ – Admin bấm "Cấp quyền lại".',
  '-14019': 'Mã xác thực Zalo đã hết hạn – Admin bấm "Cấp quyền lại".',
  not_connected: 'Zalo OA chưa được kết nối (chưa có refresh token). Admin vào Zalo OA → Kết nối OA để cấp quyền.',
  not_configured: 'Chưa cấu hình App ID / App Secret của Zalo OA.',
  network: 'Không kết nối được máy chủ Zalo. Kiểm tra mạng của máy chủ CRM rồi thử lại.'
};
export class ZaloError extends Error {
  constructor(code, raw = '') {
    const key = String(code);
    const vi = VI[key] || `Zalo báo lỗi${raw ? ': ' + raw : ''}.`;
    super(/^-?\d+$/.test(key) ? `${vi} (mã ${key})` : vi);
    this.code = key; this.raw = String(raw || '');
  }
}
export const translateError = (code, raw) => new ZaloError(code, raw).message;

// ---------- OAuth v4 có PKCE ----------
const pkce = new Map();
export function oauthStartUrl() {
  if (!zaloEnabled()) throw new Error('Chưa cấu hình ZALO_APP_ID / ZALO_APP_SECRET.');
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(12).toString('hex');
  for (const [k, v] of pkce) if (Date.now() - v.at > 15 * 60000) pkce.delete(k); // V4.6.2: dọn state cũ
  pkce.set(state, { verifier, at: Date.now() });
  const u = new URL(`${OAUTH()}/permission`);
  u.searchParams.set('app_id', Z.appId);
  u.searchParams.set('redirect_uri', `${config.publicUrl}/api/zalo/oauth/callback`);
  u.searchParams.set('code_challenge', challenge);
  u.searchParams.set('state', state);
  return u.toString();
}

// POST https://oauth.zaloapp.com/v4/oa/access_token  (header secret_key, form app_id + grant_type + code|refresh_token)
async function tokenRequest(params) {
  if (!zaloEnabled()) throw new ZaloError('not_configured');
  let res;
  try {
    res = await fetch(`${OAUTH()}/access_token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', secret_key: Z.appSecret },
      body: new URLSearchParams({ app_id: Z.appId, ...params })
    });
  } catch { throw new ZaloError('network'); }
  const j = await res.json().catch(() => ({}));
  const prev = getToken('zalo') || {};
  if (!j.access_token) {
    const code = j.error ?? j.error_code ?? 'oauth';
    const err = new ZaloError(code, j.error_description || j.message || j.error_name || JSON.stringify(j).slice(0, 200));
    if (prev.refresh_token) setToken('zalo', { ...prev, last_error: err.message });
    throw err;
  }
  const data = {
    ...prev, access_token: j.access_token, refresh_token: j.refresh_token || prev.refresh_token,
    // access token ~25 giờ; refresh token 3 tháng, chỉ dùng được 1 lần (Zalo trả refresh token mới mỗi lần làm mới)
    access_exp: Date.now() + (Number(j.expires_in) || 90000) * 1000 - 300000,
    refresh_exp: Date.now() + 90 * 86400000, last_error: ''
  };
  setToken('zalo', data);
  return data;
}

export async function oauthCallback(query) {
  const s = pkce.get(String(query.state || ''));
  if (!s) throw new Error('Phiên kết nối Zalo đã hết hạn, hãy bấm Kết nối lại.');
  pkce.delete(String(query.state));
  const data = await tokenRequest({ code: String(query.code || ''), grant_type: 'authorization_code', code_verifier: s.verifier });
  if (query.oa_id) setToken('zalo', { ...data, oa_id: String(query.oa_id) });
  audit('zalo', 'zalo', 'connect', query.oa_id || '', 'Kết nối OA thành công');
  markConnected(true);
  return true;
}

let refreshing = null;
export async function accessToken(force = false) {
  let t = getToken('zalo');
  if (!t && Z.refreshToken) { setToken('zalo', { refresh_token: Z.refreshToken, access_exp: 0 }); t = getToken('zalo'); }
  if (!t?.refresh_token) throw new ZaloError('not_connected');
  if (!force && t.access_token && Date.now() < t.access_exp) return t.access_token;
  // refresh token chỉ dùng được 1 lần → khoá để không gọi trùng
  refreshing ||= tokenRequest({ refresh_token: t.refresh_token, grant_type: 'refresh_token' }).finally(() => { refreshing = null; });
  return (await refreshing).access_token;
}

async function openapi(method, path, { query, body } = {}, retried = false) {
  const url = new URL(OPENAPI() + path);
  for (const [k, v] of Object.entries(query || {})) url.searchParams.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  const token = await accessToken(retried);
  let res;
  try {
    res = await fetch(url, { method, headers: { access_token: token, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  } catch { throw new ZaloError('network'); }
  const j = await res.json().catch(() => ({ error: res.ok ? 0 : 'http' + res.status }));
  const code = Number(j.error ?? 0);
  if (j.error !== undefined && j.error !== 0 && j.error !== '0') {
    // token hết hạn trước thời điểm dự kiến (bị thu hồi / máy chủ đổi giờ) → làm mới 1 lần rồi gọi lại
    if (!retried && TOKEN_ERRORS.has(code)) return openapi(method, path, { query, body }, true);
    throw new ZaloError(Number.isFinite(code) ? code : j.error, j.message || '');
  }
  return j.data ?? j;
}

// Tin tư vấn: POST https://openapi.zalo.me/v3.0/oa/message/cs  {recipient:{user_id}, message:{text}}
export async function sendText(userId, text) {
  const r = await openapi('POST', '/v3.0/oa/message/cs', { body: { recipient: { user_id: String(userId) }, message: { text: String(text).slice(0, 2000) } } });
  return r?.message_id || '';
}

// Thông tin người dùng: GET https://openapi.zalo.me/v3.0/oa/user/detail?data={"user_id":"..."}
export async function userProfile(userId) {
  const d = await openapi('GET', '/v3.0/oa/user/detail', { query: { data: { user_id: String(userId) } } });
  const sh = d?.shared_info || {};
  return {
    name: String(d?.display_name || d?.user_alias || sh.name || '').trim().slice(0, 120),
    avatar: httpUrl(d?.avatar || d?.avatars?.['240'] || d?.avatars?.['120']),
    phone: String(sh.phone || '').replace(/[^\d+]/g, '').slice(0, 20),
    follower: d?.user_is_follower === undefined ? undefined : !!d.user_is_follower,
    lastInteraction: d?.user_last_interaction_date || ''
  };
}

// ---------- Webhook ----------
// Chữ ký: X-ZEvent-Signature = "mac=" + sha256(appId + rawBody + timestamp + OASecretKey)
export function verifySignature(raw, headers, body) {
  if (!Z.verifySignature) return true;
  // V4.6.2: chưa nhập OA Secret Key thì KHÔNG nhận webhook (trước đây ai cũng gửi tin giả vào CRM được)
  if (!Z.oaSecret) { console.warn('[zalo] Bỏ qua webhook: chưa cấu hình OA Secret Key (Admin → Zalo OA).'); return false; }
  const sig = String(headers['x-zevent-signature'] || '').replace(/^mac=/, '').trim().toLowerCase();
  if (!sig) return false;
  const ts = String(body?.timestamp ?? '');
  const ids = [body?.app_id, Z.appId, body?.oa_id, Z.oaId].filter(Boolean).map(String);
  return [...new Set(ids)].some(id => {
    const mac = crypto.createHash('sha256').update(id + raw + ts + Z.oaSecret).digest('hex');
    return mac.length === sig.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(sig));
  });
}

const blankZ = () => ({ connected: true, settings: {}, contacts: [], conversations: [], knowledge: [], logs: [] });
function markConnected(v) {
  serverUpdate('v29Zalo', z => {
    if (!z) return undefined;
    z.connected = v; z.settings ||= {}; z.settings.oaId = getToken('zalo')?.oa_id || Z.oaId || z.settings.oaId || '';
    z.settings.appId = Z.appId; return z;
  }, 'zalo');
}

const KINDS = new Set(['text', 'image', 'file', 'link', 'sticker', 'location', 'audio', 'video', 'gif', 'business_card', 'list']);
/** Chuẩn hoá tin nhắn Zalo (user_send_* / oa_send_*) thành { kind, text, media } */
export function parseZaloMessage(ev, message = {}) {
  let kind = String(ev).replace(/^(user|oa)_send_/, '');
  if (!KINDS.has(kind)) kind = 'text';
  const att = Array.isArray(message.attachments) ? message.attachments[0] : null;
  const p = att?.payload || {};
  let media = null;
  if (kind === 'image' || kind === 'gif') media = { url: httpUrl(p.url), thumb: httpUrl(p.thumbnail) };
  else if (kind === 'sticker') media = { url: httpUrl(p.url), id: clip(p.id, 60) };
  else if (kind === 'file') media = { url: httpUrl(p.url), name: clip(p.name || 'Tệp đính kèm', 200), size: Number(p.size) || 0, type: clip(p.type, 20) };
  else if (kind === 'link') media = { url: httpUrl(p.url), thumb: httpUrl(p.thumbnail), title: clip(p.description || p.title, 300) };
  else if (kind === 'location') { const c = p.coordinates || p; const lat = Number(c.latitude), lng = Number(c.longitude); media = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null; }
  else if (kind === 'audio' || kind === 'video') media = { url: httpUrl(p.url), thumb: httpUrl(p.thumbnail), title: clip(p.description, 200) };
  else if (kind === 'business_card') media = { thumb: httpUrl(p.thumbnail), title: clip(p.description, 400) };
  else if (kind === 'list' || (att && kind === 'text')) media = att ? { title: clip(p.elements?.[0]?.title || '', 300), url: httpUrl(p.elements?.[0]?.default_action?.url || '') } : null;
  return { kind, text: clip(message.text || '', 4000), media };
}

const SNIP = { image: 'Ảnh', gif: 'GIF', sticker: 'Sticker', file: 'Tệp', link: 'Liên kết', location: 'Vị trí', audio: 'Tin nhắn thoại', video: 'Video', business_card: 'Danh thiếp', list: 'Tin dạng danh sách' };
export function snippet(m) {
  if (!m) return '';
  let media = m.media;
  if (typeof media === 'string') { try { media = media ? JSON.parse(media) : null; } catch { media = null; } }
  if (m.kind === 'event') return m.text;
  if (SNIP[m.kind]) return `[${SNIP[m.kind]}]${m.kind === 'file' && media?.name ? ' ' + media.name : ''}${m.text ? ' ' + m.text : ''}`.slice(0, 160);
  return String(m.text || '').slice(0, 160);
}

const PLACEHOLDER = /^(Khách Zalo|Khách hàng Zalo)\b/i;
export const needsName = c => !c || !String(c.name || '').trim() || PLACEHOLDER.test(c.name) || c.nameTemp === true;
const profileTry = new Map(); // uid → lần thử gần nhất (đỡ gọi Zalo mỗi tin)
const RETRY_MS = () => Number(process.env.ZALO_PROFILE_RETRY_MS ?? 10 * 60000);

async function refreshProfile(uid, { force = false } = {}) {
  const last = profileTry.get(uid) || 0;
  if (!force && Date.now() - last < RETRY_MS()) return { skipped: true };
  profileTry.set(uid, Date.now());
  let p = null, err = null;
  try { p = await userProfile(uid); } catch (e) { err = e; }
  let changed = false;
  serverUpdate('v29Zalo', z => {
    const c = (z?.contacts || []).find(x => x.zaloUserId === uid);
    if (!c) return undefined;
    c.profileAt = Date.now();
    if (err) { c.profileError = err.message; return z; }
    delete c.profileError;
    if (p.name && (needsName(c) || c.nameSource === 'zalo') && c.name !== p.name) { c.name = p.name; changed = true; }
    if (p.name) { c.zaloName = p.name; c.nameTemp = false; c.nameSource = c.nameSource === 'manual' ? 'manual' : 'zalo'; }
    if (p.avatar && c.avatar !== p.avatar) { c.avatar = p.avatar; changed = true; }
    if (p.phone && !c.phone) { c.phone = p.phone; changed = true; }
    if (p.follower !== undefined) c.followed = p.follower;
    return z;
  }, 'zalo-profile');
  return err ? { error: err.message, code: err.code } : { ok: true, changed, name: p.name };
}

/** Bảo đảm có khách + hội thoại trong v29Zalo; cập nhật tóm tắt hội thoại. Trả về {contact, conv}. */
function ensureThread(uid, mutate) {
  let out = null;
  serverUpdate('v29Zalo', z => {
    z ||= blankZ();
    z.contacts ||= []; z.conversations ||= [];
    let c = z.contacts.find(x => x.zaloUserId === uid);
    if (!c) { c = { id: 'zu_' + uid, zaloUserId: uid, name: 'Khách Zalo ' + uid.slice(-4), nameTemp: true, company: '', phone: '', segment: 'Lead mới', manager: 'Chưa phân công', createdAt: Date.now() }; z.contacts.unshift(c); }
    let conv = z.conversations.find(x => x.contactId === c.id);
    if (!conv) { conv = { id: 'zc_' + uid, contactId: c.id, assigned: c.manager || 'Chưa phân công', status: 'Chưa xử lý', tags: [], autoFor: null, reviewedFor: null, messages: [], createdAt: Date.now() }; z.conversations.unshift(conv); }
    mutate?.(z, c, conv);
    Object.assign(conv, summaryOf(conv.id));
    conv.messages = [];
    z.connected = true;
    out = { contact: { ...c }, conv: { ...conv } };
    return z;
  }, 'zalo-webhook');
  return out;
}

const insertStmt = () => db.prepare(`INSERT OR IGNORE INTO zalo_messages(conv_id,user_id,msg_key,zalo_msg_id,dir,sender_type,kind,text,media,sender_name,sender_id,status,error,error_code,note,at,upd)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
function insertMessage(convId, uid, m) {
  const r = insertStmt().run(convId, uid || '', clip(m.key, 120), clip(m.zaloMsgId || '', 120), m.dir || 'in', m.by || 'customer', m.kind || 'text', clip(m.text, 4000),
    m.media ? JSON.stringify(m.media) : '', clip(m.sender || '', 120), String(m.senderId ?? ''), m.status || '', clip(m.error || '', 500), String(m.errorCode || ''), clip(m.note || '', 300), Number(m.at) || now(), tick());
  return r.changes > 0;
}
function updateMessage(convId, key, fields) {
  const cols = Object.keys(fields);
  db.prepare(`UPDATE zalo_messages SET ${cols.map(c => c + '=?').join(',')}, upd=? WHERE conv_id=? AND msg_key=?`).run(...cols.map(c => fields[c]), tick(), convId, key);
}
const rowOut = r => r && ({
  id: r.msg_key, rowId: r.id, convId: r.conv_id, dir: r.dir, by: r.sender_type, kind: r.kind, text: r.text,
  media: r.media ? (() => { try { return JSON.parse(r.media); } catch { return null; } })() : null,
  sender: r.sender_name, senderId: r.sender_id, status: r.status, error: r.error, errorCode: r.error_code, note: r.note, at: r.at, upd: r.upd
});
const getRow = (convId, key) => rowOut(db.prepare('SELECT * FROM zalo_messages WHERE conv_id=? AND msg_key=?').get(convId, key));

// ---------- Tóm tắt hội thoại (tính từ SQL) ----------
const REPLIED = "('sent','received','seen','')";
const SUMMARY_SQL = `SELECT m.conv_id, COUNT(*) n, MAX(m.at) last_at,
  MAX(CASE WHEN m.dir='in' AND m.kind<>'event' THEN m.at END) last_in,
  MAX(CASE WHEN m.dir='out' AND m.status IN ${REPLIED} THEN m.at END) last_out,
  SUM(CASE WHEN m.dir='in' AND m.kind<>'event' AND m.at > COALESCE(t.read_at,0) THEN 1 ELSE 0 END) unread
  FROM zalo_messages m LEFT JOIN zalo_threads t ON t.conv_id=m.conv_id WHERE 1=1`;
const LAST_SQL = `SELECT * FROM (SELECT conv_id, kind, text, media, sender_type, sender_name, status, at, ROW_NUMBER() OVER (PARTITION BY conv_id ORDER BY at DESC, id DESC) rn FROM zalo_messages) WHERE rn=1`;
export function summaries(convIds) {
  const one = convIds && convIds.length === 1;
  const agg = one ? db.prepare(SUMMARY_SQL + ' AND m.conv_id=? GROUP BY m.conv_id').all(convIds[0]) : db.prepare(SUMMARY_SQL + ' GROUP BY m.conv_id').all();
  const last = one ? db.prepare(LAST_SQL.replace('FROM zalo_messages)', 'FROM zalo_messages WHERE conv_id=?)')).all(convIds[0]) : db.prepare(LAST_SQL).all();
  const lm = new Map(last.map(r => [r.conv_id, r]));
  const out = new Map();
  for (const a of agg) {
    const l = lm.get(a.conv_id);
    out.set(a.conv_id, {
      msgCount: a.n, lastAt: a.last_at || 0, lastInAt: a.last_in || 0, lastOutAt: a.last_out || 0, unread: a.unread || 0,
      lastText: l ? snippet({ kind: l.kind, text: l.text, media: l.media }) : '', lastKind: l?.kind || '', lastBy: l?.sender_type || '', lastSender: l?.sender_name || '', lastStatus: l?.status || ''
    });
  }
  return out;
}
function summaryOf(convId) {
  const s = summaries([convId]).get(convId);
  if (!s) return {};
  const { unread, lastStatus, lastSender, ...keep } = s; // kv chỉ giữ phần chung (không đổi theo người đọc)
  return keep;
}

// ---------- Chuyển tin nhắn cũ trong v29Zalo sang bảng SQL ----------
function legacyRow(m) {
  const note = String(m.note || '');
  const by = ['customer', 'agent', 'bot', 'system'].includes(m.by) ? m.by : 'agent';
  let kind = 'text', text = String(m.text || ''), media = null;
  const mm = /^\[(image|sticker|file|link|gif|audio|video|location|business_card)\]\s*(\S*)\s*$/.exec(text);
  if (mm) { kind = mm[1]; const u = httpUrl(mm[2]); media = u ? (kind === 'file' ? { url: u, name: 'Tệp đính kèm' } : { url: u }) : null; text = u ? '' : text; }
  let status = by === 'customer' ? 'received' : 'sent';
  if (by !== 'customer') {
    if (/thất bại|lỗi/i.test(note)) status = 'failed';
    else if (/mô phỏng|chưa gửi|nội bộ|demo/i.test(note)) status = 'local';
    else if (/đang gửi/i.test(note)) status = 'failed';
  }
  return { key: clip(m.id || ('legacy_' + (m.at || 0) + '_' + crypto.createHash('md5').update(text).digest('hex').slice(0, 8)), 120), dir: by === 'customer' ? 'in' : 'out', by, kind, text, media,
    sender: m.sender || (by === 'bot' ? 'Trả lời tự động' : by === 'agent' && /Zalo OA Manager/.test(note) ? 'Zalo OA Manager' : ''), status, error: status === 'failed' ? note.replace(/^Gửi thất bại:\s*/, '') : '', note, at: Number(m.at) || 0 };
}
/** Chuyển mọi tin còn nằm trong v29Zalo.conversations[].messages sang zalo_messages (giữ nguyên, không trùng). */
export function migrateLegacy(by = 'zalo-migrate') {
  const z = getKey('v29Zalo');
  if (!z || !(z.conversations || []).some(c => Array.isArray(c.messages) && c.messages.length)) return { moved: 0 };
  let moved = 0, convs = 0;
  serverUpdate('v29Zalo', cur => {
    if (!cur) return undefined;
    let touched = false;
    for (const conv of cur.conversations || []) {
      if (!Array.isArray(conv.messages) || !conv.messages.length) continue;
      const uid = (cur.contacts || []).find(c => c.id === conv.contactId)?.zaloUserId || '';
      for (const m of conv.messages) { if (m && typeof m === 'object' && insertMessage(conv.id, uid, legacyRow(m))) moved++; }
      conv.messages = [];
      Object.assign(conv, summaryOf(conv.id));
      touched = true; convs++;
    }
    return touched ? cur : undefined;
  }, by);
  if (moved) { audit(by, 'zalo', 'migrate', '', `Chuyển ${moved} tin nhắn của ${convs} hội thoại sang bảng zalo_messages`); console.log(`[zalo] Đã chuyển ${moved} tin nhắn cũ sang bảng zalo_messages`); }
  return { moved, convs };
}
/** Đồng bộ lại phần tóm tắt trong kv nếu bị trình duyệt cũ ghi đè. */
export function reconcileSummaries() {
  const z = getKey('v29Zalo');
  if (!z?.conversations?.length) return 0;
  const sums = summaries();
  const KEYS = ['msgCount', 'lastAt', 'lastInAt', 'lastOutAt', 'lastText', 'lastKind', 'lastBy'];
  const bad = z.conversations.filter(c => { const s = sums.get(c.id); return s && KEYS.some(k => c[k] !== s[k]); }).map(c => c.id);
  if (!bad.length) return 0;
  serverUpdate('v29Zalo', cur => {
    for (const c of cur?.conversations || []) if (bad.includes(c.id)) { const s = sums.get(c.id); for (const k of KEYS) c[k] = s[k]; }
    return cur;
  }, 'zalo-sync');
  return bad.length;
}
export function sweep() {
  try { migrateLegacy(); } catch (e) { console.error('[zalo migrate]', e.message); }
  try { reconcileSummaries(); } catch (e) { console.error('[zalo sync]', e.message); }
}

// ---------- Xử lý sự kiện webhook ----------
export async function handleWebhook(body) {
  const ev = String(body?.event_name || '');
  const msgId = String(body?.message?.msg_id || '') || null;
  try { db.prepare('INSERT INTO zalo_events(event,msg_id,payload) VALUES(?,?,?)').run(ev, msgId, JSON.stringify(body).slice(0, 20000)); }
  catch { return { duplicate: true }; } // Zalo có thể gửi trùng 1 sự kiện
  const at = Number(body?.timestamp) || now();
  if (ev === 'follow' || ev === 'unfollow') {
    const uid = String(body?.follower?.id || body?.user_id_by_app || '');
    if (!uid) return { ok: true };
    const t = ensureThread(uid, (z, c) => { c.followed = ev === 'follow'; if (ev === 'unfollow') c.unfollowed = true; else delete c.unfollowed; });
    insertMessage(t.conv.id, uid, { key: `ev_${ev}_${at}`, dir: 'in', by: 'system', kind: 'event', text: ev === 'follow' ? 'Khách đã quan tâm OA' : 'Khách đã bỏ quan tâm OA', status: 'received', at });
    ensureThread(uid);
    if (ev === 'follow') await refreshProfile(uid, { force: true }).catch(() => {});
    return { ok: true, convId: t.conv.id };
  }
  if (ev.startsWith('user_send_')) {
    const uid = String(body?.sender?.id || '');
    if (!uid) return { ok: true };
    const { kind, text, media } = parseZaloMessage(ev, body?.message || {});
    const key = 'zm_' + (msgId || at + '_' + crypto.randomBytes(3).toString('hex'));
    let convId = '';
    const t = ensureThread(uid, (z, c, conv) => {
      convId = conv.id;
      insertMessage(conv.id, uid, { key, zaloMsgId: msgId || '', dir: 'in', by: 'customer', kind, text, media, status: 'received', at });
      if (['Đã xử lý', 'Đang xử lý', ''].includes(conv.status || '')) conv.status = 'Chưa xử lý';
      z.logs ||= []; z.logs.unshift({ id: 'lg' + Date.now() + Math.random().toString(36).slice(2, 5), at: Date.now(), actor: 'zalo', text: 'Nhận tin Zalo từ ' + c.name });
      z.logs = z.logs.slice(0, 120);
    });
    // Khách đang hiện tên tạm → lấy lại hồ sơ khi có tin mới
    if (needsName(t.contact)) await refreshProfile(uid).catch(() => {});
    return { ok: true, convId };
  }
  if (ev.startsWith('oa_send_')) {
    // tin do OA gửi (từ CRM hoặc Zalo OA Manager) → bổ sung lịch sử, không trùng tin CRM vừa gửi
    const uid = String(body?.recipient?.id || '');
    if (!uid) return { ok: true };
    const { kind, text, media } = parseZaloMessage(ev, body?.message || {});
    if (msgId && db.prepare('SELECT 1 FROM zalo_messages WHERE zalo_msg_id=?').get(msgId)) return { ok: true, duplicate: true };
    const convId = 'zc_' + uid;
    const mine = db.prepare("SELECT msg_key FROM zalo_messages WHERE conv_id=? AND dir='out' AND zalo_msg_id='' AND text=? AND at>? ORDER BY at DESC LIMIT 1").get(convId, text, at - 120000);
    if (mine) { updateMessage(convId, mine.msg_key, { zalo_msg_id: msgId || '' }); return { ok: true, duplicate: true }; }
    ensureThread(uid, (z, c, conv) => {
      insertMessage(conv.id, uid, { key: 'zm_' + (msgId || at), zaloMsgId: msgId || '', dir: 'out', by: 'agent', kind, text, media, sender: 'Zalo OA Manager', status: 'sent', note: 'Gửi từ ứng dụng Zalo OA', at });
    });
    return { ok: true };
  }
  if (ev === 'user_seen_message' || ev === 'user_received_message') {
    const ids = [...(body?.message?.msg_ids || []), body?.message?.msg_id].filter(Boolean).map(String).slice(0, 50);
    const st = ev === 'user_seen_message' ? 'seen' : 'received';
    for (const id of ids) {
      const r = db.prepare('SELECT conv_id, msg_key, status FROM zalo_messages WHERE zalo_msg_id=?').get(id);
      if (r && !(st === 'received' && r.status === 'seen')) updateMessage(r.conv_id, r.msg_key, { status: st });
    }
    return { ok: true };
  }
  return { ok: true, ignored: ev };
}

// ---------- Gửi tin từ CRM ----------
export async function sendFromCrm({ convId, uid, text, user, clientKey }) {
  const key = /^[A-Za-z0-9_\-]{6,80}$/.test(String(clientKey || '')) ? 'out_' + clientKey : 'out_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex');
  const existing = getRow(convId, key);
  if (existing && existing.status !== 'failed') return existing; // bấm gửi 2 lần → không gửi trùng
  const base = { key, dir: 'out', by: 'agent', kind: 'text', text: clip(text, 2000), sender: user.name, senderId: user.id, status: 'sending', at: now() };
  if (existing) updateMessage(convId, key, { status: 'sending', error: '', error_code: '' });
  else insertMessage(convId, uid, base);
  let ok = false, zid = '', err = null;
  try {
    if (!uid) throw new ZaloError('-201', 'Hội thoại không có mã người dùng Zalo');
    zid = await sendText(uid, text); ok = true;
  } catch (e) { err = e instanceof ZaloError ? e : new ZaloError('network', e.message); }
  if (ok) updateMessage(convId, key, { status: 'sent', zalo_msg_id: String(zid || ''), error: '', error_code: '' });
  else updateMessage(convId, key, { status: 'failed', error: err.message, error_code: err.code });
  audit(user.username, 'zalo', ok ? 'send' : 'send-failed', convId, (ok ? '' : `[${err.code}] `) + clip(text, 120));
  serverUpdate('v29Zalo', z => {
    const conv = (z?.conversations || []).find(c => c.id === convId);
    if (!conv) return undefined;
    Object.assign(conv, summaryOf(convId)); conv.messages = [];
    if (ok && conv.status === 'Chưa xử lý') conv.status = 'Đang xử lý';
    return z;
  }, user.username);
  return getRow(convId, key);
}

// ---------- Phân quyền & API ----------
export const SEND_ROLES = ['admin', 'bod', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff'];
const STATUSES = ['Chưa xử lý', 'Đang xử lý', 'Đã xử lý'];
const fail = (status, msg) => Object.assign(new Error(msg), { status });

function ctx(user) {
  const s = makeScope(user, getKey);
  if (s.level('zalo') === 'none') throw fail(403, 'Tài khoản không có quyền với Hội thoại Zalo OA.');
  return s;
}
function loadConv(user, id, write) {
  const s = ctx(user);
  const z = getKey('v29Zalo') || {};
  const conv = (z.conversations || []).find(c => c.id === String(id));
  if (!conv) throw fail(404, 'Không tìm thấy hội thoại.');
  if (!s.zaloVisible(conv)) { audit(user.username, 'zalo', 'deny', conv.id, 'Hội thoại ngoài phạm vi'); throw fail(403, 'Hội thoại này không thuộc phạm vi của anh/chị.'); }
  if (write && s.isReadOnly('zalo')) throw fail(403, 'Tài khoản chỉ được XEM hội thoại Zalo OA.');
  const contact = (z.contacts || []).find(c => c.id === conv.contactId) || null;
  return { s, z, conv, contact };
}
const canSend = (user, s) => SEND_ROLES.includes(user.role) && !s.isReadOnly('zalo');

export function mount(app, { wrap, requireAuth, requireRole }) {
  app.get('/api/zalo/status', requireAuth, (req, res) => res.json({ ok: true, ...zaloStatus() }));
  app.get('/api/zalo/oauth/start', requireRole('admin'), wrap((req, res) => { res.redirect(oauthStartUrl()); }));
  app.get('/api/zalo/oauth/callback', wrap(async (req, res) => {
    try { await oauthCallback(req.query); res.redirect('/?zalo=connected#zalo'); }
    catch (e) { res.redirect('/?zalo=error&msg=' + encodeURIComponent(e.message) + '#zalo'); }
  }));

  // Danh sách tóm tắt hội thoại (chưa đọc, tin cuối…) trong phạm vi của người xem
  app.get('/api/zalo/threads', requireAuth, wrap(req => {
    const s = ctx(req.user);
    migrateLegacy(); // tin vừa được trình duyệt bản cũ / dữ liệu mẫu ghi vào kv → chuyển ngay
    const z = getKey('v29Zalo') || {};
    const sums = summaries();
    const threads = (z.conversations || []).filter(c => s.zaloVisible(c)).map(c => ({ id: c.id, ...(sums.get(c.id) || { msgCount: 0, lastAt: 0, lastInAt: 0, lastOutAt: 0, unread: 0, lastText: '' }) }));
    const st = zaloStatus();
    return { ok: true, threads, connected: st.connected, configured: st.configured, me: { level: s.level('zalo'), readonly: s.isReadOnly('zalo'), canSend: canSend(req.user, s) } };
  }));
  // Tìm theo nội dung tin nhắn (trả về id hội thoại)
  app.get('/api/zalo/search', requireAuth, wrap(req => {
    const s = ctx(req.user);
    const q = String(req.query.q || '').trim().slice(0, 100);
    if (q.length < 2) return { ok: true, ids: [] };
    const z = getKey('v29Zalo') || {};
    const visible = new Set((z.conversations || []).filter(c => s.zaloVisible(c)).map(c => c.id));
    const rows = db.prepare("SELECT DISTINCT conv_id FROM zalo_messages WHERE text LIKE ? ESCAPE '\\' LIMIT 500").all('%' + q.replace(/[\\%_]/g, m => '\\' + m) + '%');
    return { ok: true, ids: rows.map(r => r.conv_id).filter(id => visible.has(id)) };
  }));
  // Tin nhắn của một hội thoại: mới nhất trước (limit), ?before=<at> trang cũ hơn, ?since=<upd> thay đổi mới
  app.get('/api/zalo/conversations/:id/messages', requireAuth, wrap(req => {
    const { conv } = loadConv(req.user, req.params.id);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    let rows, more = false;
    if (req.query.since !== undefined) rows = db.prepare('SELECT * FROM zalo_messages WHERE conv_id=? AND upd>? ORDER BY at, id LIMIT 500').all(conv.id, Number(req.query.since) || 0);
    else {
      const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
      rows = db.prepare('SELECT * FROM zalo_messages WHERE conv_id=? AND at<? ORDER BY at DESC, id DESC LIMIT ?').all(conv.id, before, limit + 1);
      more = rows.length > limit; rows = rows.slice(0, limit).reverse();
    }
    const upd = db.prepare('SELECT MAX(upd) u FROM zalo_messages WHERE conv_id=?').get(conv.id)?.u || 0;
    return { ok: true, messages: rows.map(rowOut), more, upd };
  }));
  app.post('/api/zalo/conversations/:id/read', requireAuth, wrap(req => {
    const { conv } = loadConv(req.user, req.params.id);
    db.prepare("INSERT INTO zalo_threads(conv_id,read_at,read_by) VALUES(?,?,?) ON CONFLICT(conv_id) DO UPDATE SET read_at=excluded.read_at, read_by=excluded.read_by").run(conv.id, now(), req.user.name);
    return { ok: true };
  }));
  // Người phụ trách, trạng thái, tag, ưu tiên
  app.patch('/api/zalo/conversations/:id', requireAuth, wrap(req => {
    const { s, conv } = loadConv(req.user, req.params.id, true);
    const b = req.body || {}, patch = {};
    if (b.assigned !== undefined) {
      const a = String(b.assigned || '').trim() || 'Chưa phân công';
      const names = new Set(allUsers().filter(u => u.active).map(u => u.name));
      if (a !== 'Chưa phân công' && !names.has(a)) throw fail(400, 'Người phụ trách phải là tài khoản đang hoạt động.');
      if (s.level('zalo') === 'own' && a !== req.user.name) throw fail(403, 'Chỉ trưởng phòng hoặc Quản trị được giao hội thoại cho người khác.');
      patch.assigned = a;
    }
    if (b.status !== undefined) { if (!STATUSES.includes(b.status)) throw fail(400, 'Trạng thái không hợp lệ.'); patch.status = b.status; }
    if (b.tags !== undefined) { if (!Array.isArray(b.tags)) throw fail(400, 'Tag không hợp lệ.'); patch.tags = [...new Set(b.tags.map(t => String(t).trim().slice(0, 30)).filter(Boolean))].slice(0, 12); }
    if (b.priority !== undefined) patch.priority = !!b.priority;
    let out;
    serverUpdate('v29Zalo', z => {
      const c = z.conversations.find(x => x.id === conv.id); if (!c) return undefined;
      Object.assign(c, patch, { updatedAt: Date.now(), updatedBy: req.user.name });
      if (patch.assigned) { const k = z.contacts.find(x => x.id === c.contactId); if (k) k.manager = patch.assigned; }
      out = { ...c }; return z;
    }, req.user.username);
    audit(req.user.username, 'zalo', patch.assigned ? 'assign' : 'update', conv.id, Object.entries(patch).map(([k, v]) => k + '=' + (Array.isArray(v) ? v.join('|') : v)).join(', ').slice(0, 300));
    return { ok: true, conversation: out };
  }));
  // Thông tin khách: SĐT, tên hiển thị trong CRM, liên kết Lead / Khách hàng / Người liên hệ
  app.patch('/api/zalo/conversations/:id/contact', requireAuth, wrap(req => {
    const { conv, contact } = loadConv(req.user, req.params.id, true);
    if (!contact) throw fail(404, 'Không tìm thấy khách.');
    const b = req.body || {}, patch = {};
    if (b.phone !== undefined) { const p = String(b.phone || '').replace(/[^\d+]/g, '').slice(0, 20); if (p && !/^\+?\d{8,15}$/.test(p)) throw fail(400, 'Số điện thoại không hợp lệ.'); patch.phone = p; }
    if (b.name !== undefined) { const n = String(b.name || '').trim().slice(0, 120); if (!n) throw fail(400, 'Tên không được để trống.'); patch.name = n; patch.nameSource = 'manual'; patch.nameTemp = false; }
    if (b.company !== undefined) patch.company = String(b.company || '').trim().slice(0, 160);
    for (const f of ['leadId', 'customerId', 'crmContactId']) if (b[f] !== undefined) patch[f] = b[f] === null || b[f] === '' ? null : String(b[f]).slice(0, 60);
    let out;
    serverUpdate('v29Zalo', z => { const k = z.contacts.find(x => x.id === contact.id); if (!k) return undefined; Object.assign(k, patch); out = { ...k }; return z; }, req.user.username);
    audit(req.user.username, 'zalo', 'contact', conv.id, Object.keys(patch).join(','));
    return { ok: true, contact: out };
  }));
  app.post('/api/zalo/conversations/:id/profile', requireAuth, wrap(async req => {
    const { contact } = loadConv(req.user, req.params.id);
    if (!contact?.zaloUserId) throw fail(400, 'Khách này không có mã người dùng Zalo (hội thoại mẫu).');
    const r = await refreshProfile(contact.zaloUserId, { force: true });
    if (r.error) throw fail(400, 'Chưa lấy được tên khách: ' + r.error);
    return { ok: true, ...r };
  }));
  // Ghi chú nội bộ (không gửi cho khách)
  app.get('/api/zalo/conversations/:id/notes', requireAuth, wrap(req => {
    const { conv } = loadConv(req.user, req.params.id);
    return { ok: true, notes: db.prepare('SELECT id, text, author, author_id authorId, at FROM zalo_notes WHERE conv_id=? ORDER BY at DESC LIMIT 200').all(conv.id) };
  }));
  app.post('/api/zalo/conversations/:id/notes', requireAuth, wrap(req => {
    const { conv } = loadConv(req.user, req.params.id, true);
    const text = String(req.body?.text || '').trim().slice(0, 2000);
    if (!text) throw fail(400, 'Nhập nội dung ghi chú.');
    const r = db.prepare('INSERT INTO zalo_notes(conv_id,text,author,author_id,at) VALUES(?,?,?,?,?)').run(conv.id, text, req.user.name, String(req.user.id), now());
    audit(req.user.username, 'zalo', 'note', conv.id, text.slice(0, 120));
    return { ok: true, note: { id: Number(r.lastInsertRowid), text, author: req.user.name, authorId: String(req.user.id), at: now() } };
  }));
  app.delete('/api/zalo/conversations/:id/notes/:nid', requireAuth, wrap(req => {
    const { conv } = loadConv(req.user, req.params.id, true);
    const n = db.prepare('SELECT * FROM zalo_notes WHERE id=? AND conv_id=?').get(Number(req.params.nid), conv.id);
    if (!n) throw fail(404, 'Không tìm thấy ghi chú.');
    if (n.author_id !== String(req.user.id) && req.user.role !== 'admin') throw fail(403, 'Chỉ người viết hoặc Quản trị được xoá ghi chú.');
    db.prepare('DELETE FROM zalo_notes WHERE id=?').run(n.id);
    return { ok: true };
  }));

  // Gửi tin tư vấn thật qua OA. Nhận convId (mới) hoặc userId (tương thích bản cũ).
  app.post('/api/zalo/send', requireRole(...SEND_ROLES), wrap(async req => {
    const b = req.body || {};
    const text = String(b.text || '').trim();
    if (!text) throw fail(400, 'Nhập nội dung tin nhắn.');
    if (text.length > 2000) throw fail(400, 'Tin nhắn Zalo tối đa 2.000 ký tự.');
    let convId = b.convId;
    if (!convId && b.userId) convId = (getKey('v29Zalo')?.conversations || []).find(c => c.id === 'zc_' + String(b.userId))?.id;
    if (!convId) throw fail(400, 'Thiếu hội thoại người nhận.');
    const { s, conv, contact } = loadConv(req.user, convId, true);
    if (!canSend(req.user, s)) throw fail(403, 'Tài khoản không có quyền gửi tin Zalo OA.');
    if (!contact?.zaloUserId) throw fail(400, 'Hội thoại mẫu không có khách Zalo thật – không gửi được.');
    const message = await sendFromCrm({ convId: conv.id, uid: contact.zaloUserId, text, user: req.user, clientKey: b.clientKey });
    return { ok: message.status !== 'failed', message, id: message.id, error: message.status === 'failed' ? message.error : undefined };
  }));
  app.post('/api/zalo/conversations/:id/messages/:key/retry', requireRole(...SEND_ROLES), wrap(async req => {
    const { s, conv, contact } = loadConv(req.user, req.params.id, true);
    if (!canSend(req.user, s)) throw fail(403, 'Tài khoản không có quyền gửi tin Zalo OA.');
    const m = getRow(conv.id, String(req.params.key));
    if (!m || m.dir !== 'out' || m.status !== 'failed') throw fail(400, 'Chỉ gửi lại được tin bị lỗi.');
    const message = await sendFromCrm({ convId: conv.id, uid: contact?.zaloUserId, text: m.text, user: req.user, clientKey: m.id.replace(/^out_/, '') });
    return { ok: message.status !== 'failed', message };
  }));

  // Kho mẫu trả lời nhanh (gõ "/" trong khung chat). Trưởng phòng thêm/sửa → chờ Admin duyệt.
  const KB_ROLES = ['admin', 'bod', 'sales_director', 'sales_lead', 'mkt_lead'];
  app.post('/api/zalo/knowledge', requireRole(...KB_ROLES), wrap(req => {
    const b = req.body || {};
    const topic = String(b.topic || '').trim().slice(0, 100), answer = String(b.answer || '').trim().slice(0, 1800), keywords = String(b.keywords || '').trim().slice(0, 200);
    if (!topic || !answer) throw fail(400, 'Nhập tên mẫu và nội dung trả lời.');
    let item;
    serverUpdate('v29Zalo', z => {
      z ||= blankZ(); z.knowledge ||= [];
      const old = b.id ? z.knowledge.find(k => k.id === String(b.id)) : null;
      if (b.id && !old) throw fail(404, 'Không tìm thấy mẫu.');
      item = old || { id: 'k' + Date.now() + crypto.randomBytes(2).toString('hex') };
      Object.assign(item, { topic, answer, keywords, approved: req.user.role === 'admin', updatedBy: req.user.name, updatedAt: Date.now() });
      if (!old) z.knowledge.push(item);
      return z;
    }, req.user.username);
    audit(req.user.username, 'zalo', 'template', item.id, topic);
    return { ok: true, item };
  }));
  app.post('/api/zalo/knowledge/:id/approve', requireRole('admin'), wrap(req => {
    serverUpdate('v29Zalo', z => { const k = (z?.knowledge || []).find(x => x.id === req.params.id); if (!k) throw fail(404, 'Không tìm thấy mẫu.'); k.approved = true; return z; }, req.user.username);
    return { ok: true };
  }));
  app.delete('/api/zalo/knowledge/:id', requireRole('admin'), wrap(req => {
    serverUpdate('v29Zalo', z => { if (!z?.knowledge) return undefined; z.knowledge = z.knowledge.filter(x => x.id !== req.params.id); return z; }, req.user.username);
    audit(req.user.username, 'zalo', 'template-delete', req.params.id);
    return { ok: true };
  }));

  // Admin: lấy lại tên cho mọi khách đang hiện tên tạm (hoặc tất cả)
  app.post('/api/zalo/refresh-names', requireRole('admin'), wrap(async req => {
    const all = !!req.body?.all;
    const list = (getKey('v29Zalo')?.contacts || []).filter(c => c.zaloUserId && (all || needsName(c)));
    const out = { checked: list.length, updated: 0, failed: 0, errors: [] };
    for (const c of list.slice(0, 500)) {
      const r = await refreshProfile(c.zaloUserId, { force: true });
      if (r.error) { out.failed++; if (out.errors.length < 5 && !out.errors.includes(r.error)) out.errors.push(r.error); }
      else if (r.changed) out.updated++;
    }
    audit(req.user.username, 'zalo', 'refresh-names', '', JSON.stringify(out).slice(0, 400));
    return { ok: true, ...out };
  }));

  migrateLegacy('zalo-migrate');
  setInterval(sweep, Number(process.env.ZALO_SWEEP_MS) || 20000).unref();
}
