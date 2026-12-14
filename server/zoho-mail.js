// Goku CRM V5.7 · Kết nối Zoho Mail (OAuth2 authorization code + refresh token) – chỉ dùng fetch của Node, không thêm thư viện.
// Tài liệu: https://www.zoho.com/mail/help/api/using-oauth-2.html · https://www.zoho.com/mail/help/api/getting-started-with-api.html
//   - Đăng nhập: https://accounts.zoho.<dc>/oauth/v2/auth?client_id&response_type=code&redirect_uri&scope&access_type=offline&prompt=consent&state
//   - Đổi mã / làm mới: POST https://accounts.zoho.<dc>/oauth/v2/token (grant_type=authorization_code | refresh_token)
//   - Mail API: https://mail.zoho.<dc>/api/accounts · /api/accounts/{accountId}/folders · /messages/view · /folders/{fid}/messages/{mid}/content
//     gửi thư: POST /api/accounts/{accountId}/messages; tiêu đề "Authorization: Zoho-oauthtoken <access_token>".
// Bí mật (client secret, token) KHÔNG BAO GIỜ trả về trình duyệt – lưu mã hoá bằng setSecret (AES-256-GCM, data/secret.key).

export const SCOPES = ['ZohoMail.messages.ALL', 'ZohoMail.accounts.READ', 'ZohoMail.folders.READ'];
export const DCS = {
  com: { label: 'Mỹ / Quốc tế (zoho.com)', accounts: 'https://accounts.zoho.com', mail: 'https://mail.zoho.com' },
  eu: { label: 'Châu Âu (zoho.eu)', accounts: 'https://accounts.zoho.eu', mail: 'https://mail.zoho.eu' },
  in: { label: 'Ấn Độ (zoho.in)', accounts: 'https://accounts.zoho.in', mail: 'https://mail.zoho.in' },
  'com.au': { label: 'Úc (zoho.com.au)', accounts: 'https://accounts.zoho.com.au', mail: 'https://mail.zoho.com.au' },
  jp: { label: 'Nhật Bản (zoho.jp)', accounts: 'https://accounts.zoho.jp', mail: 'https://mail.zoho.jp' },
  ca: { label: 'Canada (zohocloud.ca)', accounts: 'https://accounts.zohocloud.ca', mail: 'https://mail.zohocloud.ca' },
  sa: { label: 'Ả Rập Xê Út (zoho.sa)', accounts: 'https://accounts.zoho.sa', mail: 'https://mail.zoho.sa' },
  ae: { label: 'UAE (zoho.ae)', accounts: 'https://accounts.zoho.ae', mail: 'https://mail.zoho.ae' },
  'com.cn': { label: 'Trung Quốc (zoho.com.cn)', accounts: 'https://accounts.zoho.com.cn', mail: 'https://mail.zoho.com.cn' }
};
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });

/** Địa chỉ máy chủ Zoho theo trung tâm dữ liệu. ZOHO_MAIL_TEST_BASE (chỉ http://127.0.0.1 / localhost) dùng cho kiểm thử với máy chủ giả lập. */
export function bases(dc) {
  const t = String(process.env.ZOHO_MAIL_TEST_BASE || '').replace(/\/$/, '');
  if (t && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(t)) return { accounts: t, mail: t, test: true };
  const d = DCS[dc] || DCS.com;
  return { accounts: d.accounts, mail: d.mail };
}

export function authUrl({ dc, clientId, redirectUri, state }) {
  const q = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: redirectUri, scope: SCOPES.join(','), access_type: 'offline', prompt: 'consent', state });
  return bases(dc).accounts + '/oauth/v2/auth?' + q.toString();
}

async function tokenCall(dc, params) {
  let r;
  try { r = await fetch(bases(dc).accounts + '/oauth/v2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString(), signal: AbortSignal.timeout(20000) }); }
  catch (e) { throw fail('Không kết nối được máy chủ đăng nhập Zoho: ' + e.message, 502); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error || !d.access_token) throw fail('Zoho từ chối: ' + (d.error || ('HTTP ' + r.status)) + (d.error === 'invalid_client' ? ' (kiểm tra Client ID / Client Secret và trung tâm dữ liệu)' : d.error === 'invalid_code' ? ' (mã đã hết hạn – bấm Kết nối lại)' : ''), 502);
  return d;
}
/** Đổi authorization code → { access_token, refresh_token, expires_in, api_domain } */
export async function exchange({ dc, clientId, clientSecret, redirectUri, code }) {
  return tokenCall(dc, { grant_type: 'authorization_code', client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, code });
}
export async function refresh({ dc, clientId, clientSecret, refreshToken }) {
  return tokenCall(dc, { grant_type: 'refresh_token', client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken });
}

/** Gọi Mail API. Lỗi 401 → ném lỗi có `auth = true` để bên gọi làm mới token rồi thử lại. */
export async function api(dc, token, method, pathname, { query, body } = {}) {
  const url = bases(dc).mail + pathname + (query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString() : '');
  let r;
  try { r = await fetch(url, { method, headers: { Authorization: 'Zoho-oauthtoken ' + token, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25000) }); }
  catch (e) { throw fail('Không kết nối được Zoho Mail: ' + e.message, 502); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 || d?.data?.errorCode === 'INVALID_OAUTHTOKEN') throw Object.assign(fail('Phiên Zoho Mail hết hạn.', 502), { auth: true });
  if (!r.ok || (d.status && d.status.code && d.status.code >= 400)) throw fail('Zoho Mail báo lỗi: ' + (d?.status?.description || d?.data?.errorCode || ('HTTP ' + r.status)), 502);
  return d.data;
}

const unesc = s => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
export const emailsIn = s => [...new Set((unesc(s).match(/[A-Z0-9._%+'-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []).map(x => x.toLowerCase()))];
/** Chuẩn hoá 1 thư từ /messages/view về dạng dùng chung của CRM. */
export function normalize(m, folder) {
  const from = emailsIn(m.fromAddress || m.sender)[0] || '';
  return {
    id: String(m.messageId), folderId: String(m.folderId || ''), threadId: String(m.threadId || ''), folder,
    from, fromName: unesc(m.sender || '').replace(/<[^>]*>/g, '').trim() || from,
    to: emailsIn(m.toAddress).join(','), cc: emailsIn(m.ccAddress).join(','),
    subject: unesc(m.subject || ''), summary: unesc(m.summary || '').slice(0, 400),
    at: Number(m.receivedTime || m.sentDateInGMT || 0) || Date.now(),
    unread: String(m.status) === '0' || m.status === 0 || m.isRead === false ? 1 : 0,
    hasAtt: String(m.hasAttachment) === '1' || m.hasAttachment === true ? 1 : 0
  };
}
/** Thư mục Hộp thư đến / Đã gửi / Nháp theo folderType (dự phòng theo tên). */
export function pickFolders(list) {
  const out = {};
  for (const f of list || []) {
    const t = String(f.folderType || f.folderName || '').toLowerCase();
    const k = /inbox/.test(t) ? 'inbox' : /sent/.test(t) ? 'sent' : /draft/.test(t) ? 'drafts' : '';
    if (k && !out[k]) out[k] = String(f.folderId);
  }
  return out;
}
