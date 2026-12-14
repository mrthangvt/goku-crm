// Goku CRM V5.3 · Thương hiệu trên menu trái (logo, tên, dòng mô tả) – Quản trị hệ thống (admin) tuỳ biến, mọi người dùng thấy giống nhau.
// - Lưu ở bảng `settings`, khoá `brand.v53` (JSON). Chưa đặt → giữ mặc định "GOKU CRM / Không gian kinh doanh" + logo Goku.
// - Logo: chỉ nhận PNG / JPG / WebP (nhận diện theo chữ ký đầu file, không tin Content-Type), tối đa 1 MB.
//   KHÔNG nhận SVG (SVG có thể chứa mã chạy được → XSS). File lưu trong data/avatars/brand-<mã>.<đuôi> (cùng thư mục ảnh đại diện
//   nên công cụ chuyển dữ liệu sang bản mới vẫn chép theo).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, audit } from './db.js';
import { AVATAR_DIR, imageType } from './profile.js';

export const BRAND_KEY = 'brand.v53';
export const MAX_LOGO = 1024 * 1024;
export const BRAND_DEFAULT = { name: 'GOKU CRM', tagline: 'Không gian kinh doanh', logo: '' };
const MIME = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const err = (m, s = 400) => Object.assign(new Error(m), { status: s });
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function stored() {
  const r = db.prepare('SELECT v, updated_by, updated_at FROM settings WHERE k=?').get(BRAND_KEY);
  let v = {}; try { v = r ? JSON.parse(r.v) : {}; } catch {}
  return { v: v && typeof v === 'object' ? v : {}, by: r?.updated_by || '', at: r?.updated_at || '' };
}
function write(v, by) {
  db.prepare("INSERT INTO settings(k,v,updated_by,updated_at) VALUES(?,?,?,datetime('now')) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_by=excluded.updated_by, updated_at=excluded.updated_at").run(BRAND_KEY, JSON.stringify(v), by || '');
}
const logoFile = name => path.join(AVATAR_DIR(), 'brand-' + name);
const validLogoName = n => /^[a-f0-9]{12}\.(png|jpeg|webp)$/.test(String(n || ''));

/** Thương hiệu đang dùng (đã ghép mặc định) */
export function getBrand() {
  const s = stored(), v = s.v;
  const logo = validLogoName(v.logo) && fs.existsSync(logoFile(v.logo)) ? v.logo : '';
  return {
    name: clean(v.name, 40) || BRAND_DEFAULT.name,
    tagline: v.tagline === undefined ? BRAND_DEFAULT.tagline : clean(v.tagline, 60),
    logo, logoUrl: logo ? '/api/brand/logo?v=' + logo : '',
    custom: !!(v.name || v.tagline !== undefined || logo), updatedBy: s.by, updatedAt: s.at
  };
}
export function setBrand(user, b = {}) {
  if (user?.role !== 'admin') throw err('Chỉ Quản trị hệ thống được đổi thương hiệu.', 403);
  const v = { ...stored().v };
  if (b.reset === true) { const old = v.logo; write({}, user.username); if (validLogoName(old)) fs.rm(logoFile(old), { force: true }, () => {}); audit(user.username, 'brand', 'reset', '', ''); return getBrand(); }
  if (b.name !== undefined) { const n = clean(b.name, 40); if (!n) throw err('Nhập tên thương hiệu.'); v.name = n; }
  if (b.tagline !== undefined) v.tagline = clean(b.tagline, 60);
  write(v, user.username);
  audit(user.username, 'brand', 'update', '', `${v.name || ''} · ${v.tagline ?? ''}`.slice(0, 200));
  return getBrand();
}
export function setLogo(user, buf) {
  if (user?.role !== 'admin') throw err('Chỉ Quản trị hệ thống được đổi logo.', 403);
  if (!buf || !buf.length) throw err('Chưa có tệp logo.');
  if (buf.length > MAX_LOGO) throw err('Logo tối đa 1 MB.');
  const t = imageType(buf);
  if (!t) throw err('Logo phải là ảnh PNG, JPG hoặc WebP (không nhận SVG vì lý do bảo mật).');
  const name = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12) + '.' + t;
  fs.mkdirSync(AVATAR_DIR(), { recursive: true });
  fs.writeFileSync(logoFile(name), buf);
  const v = { ...stored().v }, old = v.logo; v.logo = name; write(v, user.username);
  if (validLogoName(old) && old !== name) fs.rm(logoFile(old), { force: true }, () => {});
  audit(user.username, 'brand', 'logo', '', `${buf.length} B`);
  return getBrand();
}
export function removeLogo(user) {
  if (user?.role !== 'admin') throw err('Chỉ Quản trị hệ thống được đổi logo.', 403);
  const v = { ...stored().v }, old = v.logo; delete v.logo; write(v, user.username);
  if (validLogoName(old)) fs.rm(logoFile(old), { force: true }, () => {});
  audit(user.username, 'brand', 'logo-remove', '', '');
  return getBrand();
}

export function mount(app, { wrap, requireAuth }) {
  app.get('/api/brand', requireAuth, (req, res) => res.json({ ok: true, brand: getBrand() }));
  app.put('/api/brand', requireAuth, wrap(req => ({ ok: true, brand: setBrand(req.user, req.body || {}) })));
  const raw = (req, res, next) => {
    if (req.user?.role !== 'admin') return res.status(403).json({ ok: false, error: 'Chỉ Quản trị hệ thống được đổi logo.' });
    const chunks = []; let n = 0, over = false;
    req.on('data', c => { n += c.length; if (n > MAX_LOGO + 1024) { over = true; return; } chunks.push(c); });
    req.on('end', () => { if (over) return res.status(413).json({ ok: false, error: 'Logo tối đa 1 MB.' }); req.rawBody = Buffer.concat(chunks); next(); });
    req.on('error', next);
  };
  app.post('/api/brand/logo', requireAuth, raw, wrap(req => ({ ok: true, brand: setLogo(req.user, req.rawBody) })));
  app.delete('/api/brand/logo', requireAuth, wrap(req => ({ ok: true, brand: removeLogo(req.user) })));
  app.get('/api/brand/logo', requireAuth, (req, res) => {
    const b = getBrand();
    if (!b.logo) return res.status(404).end();
    const t = b.logo.split('.').pop();
    res.setHeader('Content-Type', MIME[t] || 'application/octet-stream');
    res.setHeader('Cache-Control', req.query.v === b.logo ? 'private, max-age=31536000, immutable' : 'private, no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    fs.createReadStream(logoFile(b.logo)).on('error', () => res.destroy()).pipe(res);
  });
}
