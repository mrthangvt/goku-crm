// Goku CRM V4.9 · Hồ sơ cá nhân: ảnh đại diện, chức danh, câu trạng thái, trạng thái làm việc, ngày sinh.
// Ảnh do trình duyệt cắt vuông & nén (WebP 256px) rồi gửi lên; máy chủ chỉ kiểm tra định dạng / dung lượng và lưu file.
// Chỉ THÊM cột mới vào bảng users – không đụng dữ liệu cũ.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, audit } from './db.js';
import { config } from './config.js';

{
  const cols = new Set(db.prepare('PRAGMA table_info(users)').all().map(c => c.name));
  for (const [c, def] of [['avatar', "TEXT DEFAULT ''"], ['status_text', "TEXT DEFAULT ''"], ['presence', "TEXT DEFAULT ''"], ['birthday', "TEXT DEFAULT ''"]]) {
    if (!cols.has(c)) db.exec(`ALTER TABLE users ADD COLUMN ${c} ${def}`);
  }
  db.exec(`CREATE TABLE IF NOT EXISTS profile_config (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')))`);
}

export const AVATAR_DIR = () => path.join(config.dataDir, 'avatars');
export const MAX_AVATAR = 600 * 1024;
export const PRESENCE = { '': 'Đang làm việc', busy: 'Đang bận', meeting: 'Đang họp', leave: 'Nghỉ phép', remote: 'Làm từ xa' };
const err = (m, s = 400) => Object.assign(new Error(m), { status: s });

export function profileConfig() {
  const r = db.prepare("SELECT v FROM profile_config WHERE k='main'").get();
  let v = {}; try { v = r ? JSON.parse(r.v) : {}; } catch {}
  return { lockAvatar: !!v.lockAvatar, lockTitle: !!v.lockTitle };
}
export function setProfileConfig(b, by) {
  const v = { ...profileConfig(), ...(b.lockAvatar !== undefined ? { lockAvatar: !!b.lockAvatar } : {}), ...(b.lockTitle !== undefined ? { lockTitle: !!b.lockTitle } : {}) };
  db.prepare("INSERT INTO profile_config(k,v,updated_by) VALUES('main',?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_by=excluded.updated_by, updated_at=datetime('now')").run(JSON.stringify(v), by || '');
  return v;
}

/** Nhận diện ảnh theo "chữ ký" đầu file – không tin Content-Type do trình duyệt gửi */
export function imageType(buf) {
  if (!buf || buf.length < 12) return '';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return '';
}
const MIME = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/** Thông tin hiển thị gọn cho danh bạ (ai cũng xem được) */
export function personOut(u) {
  return { id: u.id, name: u.name, username: u.username, role: u.role, team: u.team || '', title: u.title || '', prodTeam: u.prod_team || '', avatar: u.avatar || '', statusText: u.status_text || '', presence: u.presence || '', active: !!u.active };
}
export function people({ all = false } = {}) {
  return db.prepare(`SELECT * FROM users ${all ? '' : 'WHERE active=1'} ORDER BY name`).all().map(personOut);
}
export function myProfile(user) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
  return { ...personOut(u), email: u.email || '', phone: u.phone || '', birthday: u.birthday || '', gender: u.gender || '', config: profileConfig() };
}

export function updateProfile(user, b = {}, target = null) {
  const id = target || user.id, admin = user.role === 'admin', cfg = profileConfig();
  if (id !== user.id && !admin) throw err('Chỉ Admin sửa hồ sơ người khác.', 403);
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(id); if (!u) throw err('Không tìm thấy tài khoản.', 404);
  const set = (c, v) => db.prepare(`UPDATE users SET ${c}=? WHERE id=?`).run(v, id);
  if (b.statusText !== undefined) set('status_text', String(b.statusText).replace(/[\r\n]+/g, ' ').trim().slice(0, 80));
  if (b.presence !== undefined) { if (!(b.presence in PRESENCE)) throw err('Trạng thái không hợp lệ.'); set('presence', b.presence); }
  if (b.phone !== undefined) set('phone', String(b.phone).trim().slice(0, 30));
  if (b.birthday !== undefined) { const d = String(b.birthday || ''); if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw err('Ngày sinh dạng YYYY-MM-DD.'); set('birthday', d); }
  if (b.title !== undefined) { if (cfg.lockTitle && !admin) throw err('Chức danh do Admin quản lý.', 403); set('title', String(b.title).trim().slice(0, 80)); }
  audit(user.username, 'profile', 'update', id, Object.keys(b).join(','));
  return myProfile({ id });
}

export function saveAvatar(user, buf, target = null) {
  const id = target || user.id, admin = user.role === 'admin';
  if (id !== user.id && !admin) throw err('Chỉ Admin đổi ảnh người khác.', 403);
  if (id === user.id && !admin && profileConfig().lockAvatar) throw err('Admin đã khoá đổi ảnh đại diện. Liên hệ Admin để cập nhật.', 403);
  if (!db.prepare('SELECT 1 FROM users WHERE id=?').get(id)) throw err('Không tìm thấy tài khoản.', 404);
  const t = imageType(buf);
  if (!t) throw err('Ảnh đại diện phải là JPG, PNG hoặc WebP.');
  if (buf.length > MAX_AVATAR) throw err('Ảnh quá lớn (tối đa 600 KB sau khi nén).');
  const dir = AVATAR_DIR(); fs.mkdirSync(dir, { recursive: true });
  const ver = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 10) + '.' + t;
  const old = db.prepare('SELECT avatar FROM users WHERE id=?').get(id)?.avatar;
  fs.writeFileSync(path.join(dir, `${id}-${ver}`), buf);
  db.prepare('UPDATE users SET avatar=? WHERE id=?').run(ver, id);
  if (old && old !== ver) fs.rm(path.join(dir, `${id}-${old}`), { force: true }, () => {});
  audit(user.username, 'profile', 'avatar', id, `${buf.length} B`);
  return { ok: true, avatar: ver };
}
export function removeAvatar(user, target = null) {
  const id = target || user.id;
  if (id !== user.id && user.role !== 'admin') throw err('Chỉ Admin.', 403);
  if (id === user.id && user.role !== 'admin' && profileConfig().lockAvatar) throw err('Admin đã khoá đổi ảnh đại diện.', 403);
  const old = db.prepare('SELECT avatar FROM users WHERE id=?').get(id)?.avatar;
  db.prepare("UPDATE users SET avatar='' WHERE id=?").run(id);
  if (old) fs.rm(path.join(AVATAR_DIR(), `${id}-${old}`), { force: true }, () => {});
  return { ok: true, avatar: '' };
}

export function mount(app, { wrap, requireAuth, requireRole }) {
  app.get('/api/profile', requireAuth, (req, res) => res.json({ ok: true, profile: myProfile(req.user), presence: PRESENCE }));
  app.put('/api/profile', requireAuth, wrap(req => ({ ok: true, profile: updateProfile(req.user, req.body || {}, req.query.user ? Number(req.query.user) : null) })));
  app.get('/api/people', requireAuth, (req, res) => res.json({ ok: true, people: people(), presence: PRESENCE }));
  const raw = (req, res, next) => { const chunks = []; let n = 0; req.on('data', c => { n += c.length; if (n > MAX_AVATAR + 1024) { req.destroy(); return; } chunks.push(c); }); req.on('end', () => { req.rawBody = Buffer.concat(chunks); next(); }); req.on('error', next); };
  app.post('/api/profile/avatar', requireAuth, raw, wrap(req => saveAvatar(req.user, req.rawBody, req.query.user ? Number(req.query.user) : null)));
  app.delete('/api/profile/avatar', requireAuth, wrap(req => removeAvatar(req.user, req.query.user ? Number(req.query.user) : null)));
  app.get('/api/profile/config', requireRole('admin'), (req, res) => res.json({ ok: true, config: profileConfig() }));
  app.put('/api/profile/config', requireRole('admin'), wrap(req => ({ ok: true, config: setProfileConfig(req.body || {}, req.user.username) })));
  // Ảnh đại diện: đường dẫn có mã phiên bản (?v=) → lưu đệm lâu; đổi ảnh là đổi mã, mọi máy thấy ngay
  app.get('/api/avatar/:id', requireAuth, (req, res) => {
    const u = db.prepare('SELECT id, avatar FROM users WHERE id=?').get(Number(req.params.id));
    if (!u || !u.avatar) return res.status(404).end();
    const file = path.join(AVATAR_DIR(), `${u.id}-${u.avatar}`);
    if (!fs.existsSync(file)) return res.status(404).end();
    res.setHeader('Content-Type', MIME[u.avatar.split('.').pop()] || 'image/webp');
    res.setHeader('Cache-Control', req.query.v === u.avatar ? 'private, max-age=31536000, immutable' : 'private, no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
}
