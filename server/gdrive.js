// Goku CRM V5.10 · Kết nối Google Drive (OAuth2 authorization code + refresh token) – chỉ dùng fetch của Node, không thêm thư viện.
// Tài liệu: https://developers.google.com/identity/protocols/oauth2/web-server · https://developers.google.com/drive/api/guides/manage-uploads
//   - Đăng nhập: https://accounts.google.com/o/oauth2/v2/auth?client_id&redirect_uri&response_type=code&scope&access_type=offline&prompt=consent&state
//   - Đổi mã / làm mới: POST https://oauth2.googleapis.com/token
//   - Drive API v3: /drive/v3/files (thư mục, tìm, xem) · /upload/drive/v3/files?uploadType=multipart (tạo / thay nội dung tệp)
// Phạm vi `drive.file`: CRM chỉ thấy các thư mục / tệp do CRM tạo ra (an toàn, không đọc được tài liệu khác trong Drive).
// Bí mật (client secret, token) KHÔNG BAO GIỜ trả về trình duyệt – nơi gọi lưu mã hoá bằng setSecret (AES-256-GCM).

export const SCOPES = ['https://www.googleapis.com/auth/drive.file', 'openid', 'email'];
export const FOLDER_MIME = 'application/vnd.google-apps.folder';
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const fail = (msg, status = 400, extra = {}) => Object.assign(new Error(msg), { status }, extra);

/** Địa chỉ máy chủ Google. GDRIVE_TEST_BASE (chỉ http://127.0.0.1 / localhost) dùng cho kiểm thử với máy chủ giả lập. */
export function bases() {
  const t = String(process.env.GDRIVE_TEST_BASE || '').replace(/\/$/, '');
  if (t && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(t)) return { auth: t + '/o/oauth2/v2/auth', token: t + '/token', revoke: t + '/revoke', api: t, userinfo: t + '/v1/userinfo', test: true };
  return { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', revoke: 'https://oauth2.googleapis.com/revoke', api: 'https://www.googleapis.com', userinfo: 'https://openidconnect.googleapis.com/v1/userinfo' };
}

export function authUrl({ clientId, redirectUri, state, loginHint }) {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state });
  if (loginHint) q.set('login_hint', loginHint);
  return bases().auth + '?' + q.toString();
}

async function tokenCall(params) {
  let r;
  try { r = await fetch(bases().token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString(), signal: AbortSignal.timeout(20000) }); }
  catch (e) { throw fail('Không kết nối được máy chủ đăng nhập Google: ' + e.message, 502); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error || !d.access_token) {
    const e = String(d.error || ('HTTP ' + r.status));
    const hint = e === 'invalid_client' ? ' (kiểm tra Client ID / Client Secret)' : e === 'invalid_grant' ? ' (mã đã hết hạn hoặc quyền đã bị thu hồi – Admin bấm Kết nối lại Google Drive)' : e === 'redirect_uri_mismatch' ? ' (Authorized redirect URI trong Google Cloud phải đúng địa chỉ CRM hiển thị)' : '';
    throw fail('Google từ chối: ' + e + hint, 502, { grant: e === 'invalid_grant' });
  }
  return d;
}
/** Đổi authorization code → { access_token, refresh_token, expires_in } */
export const exchange = ({ clientId, clientSecret, redirectUri, code }) => tokenCall({ grant_type: 'authorization_code', client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, code });
export const refresh = ({ clientId, clientSecret, refreshToken }) => tokenCall({ grant_type: 'refresh_token', client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken });
export async function revoke(token) { try { await fetch(bases().revoke + '?token=' + encodeURIComponent(token), { method: 'POST', signal: AbortSignal.timeout(8000) }); } catch {} }

/** Gọi Drive API. 401 → lỗi có `auth = true` để bên gọi làm mới token rồi thử lại. 404 → `notFound = true`. */
export async function api(token, method, pathname, { query, json, raw, contentType } = {}) {
  const url = bases().api + pathname + (query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString() : '');
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/json' };
  let body;
  if (json !== undefined) { headers['Content-Type'] = 'application/json; charset=UTF-8'; body = JSON.stringify(json); }
  else if (raw !== undefined) { headers['Content-Type'] = contentType; body = raw; }
  let r;
  try { r = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(60000) }); }
  catch (e) { throw fail('Không kết nối được Google Drive: ' + e.message, 502); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) throw fail('Phiên Google Drive hết hạn.', 502, { auth: true });
  if (r.status === 404) throw fail('Không tìm thấy trên Google Drive (đã xoá hoặc CRM không còn quyền).', 404, { notFound: true });
  if (!r.ok) {
    const reason = d?.error?.errors?.[0]?.reason || d?.error?.status || '';
    const msg = d?.error?.message || ('HTTP ' + r.status);
    const hint = /insufficient/i.test(reason + msg) || reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' ? ' – tài khoản chưa cấp quyền Google Drive cho CRM: Admin bấm Kết nối lại và TICK ô quyền Google Drive trên trang của Google' : reason === 'storageQuotaExceeded' ? ' – Drive đã hết dung lượng' : /accessNotConfigured|SERVICE_DISABLED/.test(reason + msg) ? ' – hãy bật "Google Drive API" trong Google Cloud Console' : '';
    throw fail('Google Drive báo lỗi: ' + msg + hint, r.status === 403 || r.status === 429 ? r.status : 502, { reason, scope: !!/insufficient/i.test(reason + msg) });
  }
  return d;
}

const q = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const FIELDS = 'id,name,mimeType,webViewLink,trashed,parents,modifiedTime';
export const getFile = (token, id) => api(token, 'GET', '/drive/v3/files/' + encodeURIComponent(id), { query: { fields: FIELDS, supportsAllDrives: 'true' } });
export async function findFolder(token, name, parentId) {
  const d = await api(token, 'GET', '/drive/v3/files', { query: { q: `name='${q(name)}' and mimeType='${FOLDER_MIME}' and '${q(parentId)}' in parents and trashed=false`, fields: 'files(' + FIELDS + ')', spaces: 'drive', pageSize: '10', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' } });
  return (d.files || [])[0] || null;
}
export const createFolder = (token, name, parentId) => api(token, 'POST', '/drive/v3/files', { query: { fields: FIELDS, supportsAllDrives: 'true' }, json: { name, mimeType: FOLDER_MIME, parents: [parentId] } });

function multipart(meta, bytes, mime) {
  const boundary = 'goku' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  const head = Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`, 'utf8');
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return { raw: Buffer.concat([head, Buffer.from(bytes), tail]), contentType: 'multipart/related; boundary=' + boundary };
}
/** Tạo tệp mới trong thư mục `parentId`. */
export function uploadNew(token, { name, parentId, bytes, mime = XLSX_MIME }) {
  const m = multipart({ name, parents: [parentId], mimeType: mime }, bytes, mime);
  return api(token, 'POST', '/upload/drive/v3/files', { query: { uploadType: 'multipart', fields: FIELDS, supportsAllDrives: 'true' }, raw: m.raw, contentType: m.contentType });
}
/** Thay nội dung (và tên) tệp đã có – GIỮ NGUYÊN mã tệp & đường dẫn; Drive tự lưu phiên bản cũ. */
export function uploadReplace(token, { id, name, bytes, mime = XLSX_MIME }) {
  const m = multipart(name ? { name } : {}, bytes, mime);
  return api(token, 'PATCH', '/upload/drive/v3/files/' + encodeURIComponent(id), { query: { uploadType: 'multipart', fields: FIELDS, supportsAllDrives: 'true' }, raw: m.raw, contentType: m.contentType });
}
/** Email tài khoản Google đã đăng nhập (Drive about → dự phòng OpenID userinfo). */
export async function whoami(token) {
  try { const a = await api(token, 'GET', '/drive/v3/about', { query: { fields: 'user(emailAddress,displayName)' } }); if (a?.user?.emailAddress) return { email: String(a.user.emailAddress).toLowerCase(), name: a.user.displayName || '' }; } catch (e) { if (e.auth) throw e; }
  let r; try { r = await fetch(bases().userinfo, { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(15000) }); } catch (e) { throw fail('Không đọc được tài khoản Google: ' + e.message, 502); }
  const d = await r.json().catch(() => ({}));
  if (!d.email) throw fail('Không đọc được email tài khoản Google đã đăng nhập.', 502);
  return { email: String(d.email).toLowerCase(), name: d.name || '' };
}
export const folderLink = id => 'https://drive.google.com/drive/folders/' + encodeURIComponent(id);
