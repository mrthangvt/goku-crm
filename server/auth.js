// Đăng nhập, phiên làm việc và phân quyền cơ bản.
import crypto from 'node:crypto';
import { db, audit } from './db.js';
import { config } from './config.js';

export const ROLES = {
  admin: 'Quản trị hệ thống',
  bod: 'Ban giám đốc', // V5.1: điều phối mọi phòng ban (không sửa cấu hình hệ thống)
  sales_director: 'Sales Director',
  sales_lead: 'Trưởng phòng Kinh doanh',
  sales: 'Nhân viên Sales',
  mkt_lead: 'Trưởng nhóm Marketing',
  mkt_staff: 'Nhân viên Marketing',
  account_lead: 'Trưởng phòng Account',
  account_staff: 'Nhân viên Account',
  production_lead: 'Trưởng phòng Sản xuất',
  production: 'Nhân viên Sản xuất',
  project_admin: 'Admin hồ sơ dự án',
  accountant: 'Kế toán',
  hr: 'Hành chính nhân sự' // V5.2: HCNS – chấm công, đơn từ, hồ sơ nhân sự (không có quyền tài chính / hoa hồng)
};
// Vai trò được xác nhận phiếu thu & xem toàn bộ doanh thu
export const FINANCE_ROLES = ['admin', 'accountant', 'sales_director', 'bod'];

const COOKIE = 'goku_sid';

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(pw), salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
export function verifyPassword(pw, stored) {
  const [alg, saltHex, hashHex] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
  const hash = crypto.scryptSync(String(pw), Buffer.from(saltHex, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(hashHex, 'hex');
  return want.length === hash.length && crypto.timingSafeEqual(want, hash);
}
export function validPassword(pw) {
  return typeof pw === 'string' && pw.length >= 8 && pw.length <= 128;
}

export function publicUser(u) {
  if (!u) return null;
  return { id: u.id, username: u.username, name: u.name, role: u.role, roleTitle: ROLES[u.role] || u.role, email: u.email, gender: u.gender, phone: u.phone || '', team: u.team || '', scope: u.scope || '', title: u.title || '', level: u.level || '', prodTeam: u.prod_team || '', avatar: u.avatar || '', statusText: u.status_text || '', presence: u.presence || '', active: !!u.active, mustChange: !!u.must_change, lastLogin: u.last_login, createdAt: u.created_at };
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) { const v = part.slice(i + 1).trim(); try { out[part.slice(0, i).trim()] = decodeURIComponent(v); } catch { out[part.slice(0, i).trim()] = v; } } // V4.6.2: cookie lạ có % không làm sập đăng nhập
  }
  return out;
}

export function createSession(res, req, user) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = Date.now() + config.sessionDays * 86400000;
  db.prepare('INSERT INTO sessions(token,user_id,expires_at,ip,agent) VALUES(?,?,?,?,?)')
    .run(token, user.id, expires, req.ip || '', String(req.headers['user-agent'] || '').slice(0, 200));
  db.prepare("UPDATE users SET last_login=datetime('now') WHERE id=?").run(user.id);
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${config.sessionDays * 86400}${config.cookieSecure ? '; Secure' : ''}`);
}
export function destroySession(req, res) {
  const t = parseCookies(req)[COOKIE];
  if (t) db.prepare('DELETE FROM sessions WHERE token=?').run(t);
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${config.cookieSecure ? '; Secure' : ''}`);
}

export function sessionUser(req) {
  const t = parseCookies(req)[COOKIE];
  if (!t) return null;
  const row = db.prepare('SELECT u.*, s.expires_at, s.rowid AS session_id, s.last_seen FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?').get(t);
  if (!row) return null;
  if (row.expires_at < Date.now() || !row.active) { db.prepare('DELETE FROM sessions WHERE token=?').run(t); return null; }
  if (!row.last_seen || Date.now() - row.last_seen > 300000) db.prepare('UPDATE sessions SET last_seen=? WHERE token=?').run(Date.now(), t);
  return row;
}

// V3.9: quản lý phiên đăng nhập theo thiết bị
export function listSessions(userId, currentId) {
  return db.prepare('SELECT rowid AS id, created_at, expires_at, ip, agent, last_seen FROM sessions WHERE user_id=? ORDER BY COALESCE(last_seen,0) DESC').all(userId)
    .map(s => ({ ...s, current: s.id === currentId, device: deviceName(s.agent) }));
}
export function revokeSession(userId, id) { return db.prepare('DELETE FROM sessions WHERE user_id=? AND rowid=?').run(userId, Number(id)).changes; }
export function revokeAllSessions(userId, exceptId) {
  return exceptId ? db.prepare('DELETE FROM sessions WHERE user_id=? AND rowid<>?').run(userId, exceptId).changes : db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId).changes;
}
export function deviceName(ua = '') {
  ua = String(ua);
  const os = /iPhone|iPad|iPod/.test(ua) ? (/iPad/.test(ua) ? 'iPad' : 'iPhone') : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Thiết bị';
  const br = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return os + (br ? ' · ' + br : '');
}

export function requireAuth(req, res, next) {
  const u = sessionUser(req);
  if (!u) return res.status(401).json({ ok: false, error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' });
  req.user = u;
  next();
}
export function requireRole(...roles) {
  return (req, res, next) => requireAuth(req, res, () => {
    if (!roles.includes(req.user.role)) return res.status(403).json({ ok: false, error: 'Tài khoản không có quyền thực hiện thao tác này.' });
    next();
  });
}

// Chống dò mật khẩu: tối đa 8 lần sai / 15 phút cho mỗi IP + tài khoản
const attempts = new Map();
// V4.6.2: dọn bộ đếm đăng nhập sai mỗi giờ (tránh phình bộ nhớ khi bị dò tên đăng nhập ngẫu nhiên)
setInterval(() => { const now = Date.now(); for (const [k, a] of attempts) if (!a.some(t => now - t < 15 * 60000)) attempts.delete(k); }, 3600e3).unref();
export function loginThrottled(key) {
  const now = Date.now();
  const a = (attempts.get(key) || []).filter(t => now - t < 15 * 60000);
  attempts.set(key, a);
  return a.length >= 8;
}
export function loginFailed(key) { (attempts.get(key) || attempts.set(key, []).get(key)).push(Date.now()); }
export function loginOk(key) { attempts.delete(key); }

export function cleanupSessions() {
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  // V4.6.2: dọn dữ liệu kỹ thuật cũ để CSDL không phình mãi (nhật ký nghiệp vụ giữ 2 năm)
  for (const q of ["DELETE FROM zalo_events WHERE at < datetime('now','-90 days')", "DELETE FROM audit WHERE at < datetime('now','-730 days')", "DELETE FROM hunt_runs WHERE started_at < datetime('now','-365 days')"]) { try { db.prepare(q).run(); } catch {} }
}

export const SCOPE_OVERRIDES = ['', 'own', 'team', 'all'];
export function createUser({ username, name, role = 'sales', email = '', gender = 'Không xác định', password, mustChange = true, team = '', scope = '', title = '', phone = '', level = '', prodTeam = '' }, by = 'system') {
  username = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new Error('Tên đăng nhập 3–40 ký tự, chỉ gồm chữ thường không dấu, số, dấu chấm, gạch.');
  if (!String(name || '').trim()) throw new Error('Thiếu họ tên.');
  if (!ROLES[role]) throw new Error('Vai trò không hợp lệ.');
  if (!validPassword(password)) throw new Error('Mật khẩu tối thiểu 8 ký tự.');
  if (!SCOPE_OVERRIDES.includes(scope || '')) throw new Error('Phạm vi dữ liệu không hợp lệ.');
  if (db.prepare('SELECT 1 FROM users WHERE lower(name)=lower(?)').get(String(name).trim())) throw new Error('Đã có tài khoản trùng họ tên. Thêm tên đệm hoặc ký hiệu để phân biệt (CRM gắn khách hàng/cơ hội theo họ tên).');
  const r = db.prepare('INSERT INTO users(username,name,role,email,gender,password_hash,must_change,team,scope,title,phone,level,prod_team) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(username, String(name).trim(), role, String(email || '').trim(), gender, hashPassword(password), mustChange ? 1 : 0, String(team || '').trim().slice(0, 60), scope || '', String(title || '').trim().slice(0, 80), String(phone || '').trim().slice(0, 30), String(level || ''), String(prodTeam || '').trim().slice(0, 40));
  audit(by, 'users', 'create', r.lastInsertRowid, `${username} (${role})`);
  return db.prepare('SELECT * FROM users WHERE id=?').get(r.lastInsertRowid);
}
