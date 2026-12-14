// Goku CRM V5.4 · Modul theo menu – sổ đăng ký `modules/registry.json`
// - Mỗi menu là một modul (Trò chuyện, Dự án, Hợp đồng…), `core` là phần dùng chung. Mỗi modul có phiên bản riêng.
// - Trang chính (index.html) lấy danh sách JS/CSS từ sổ đăng ký, sắp theo `order` (thứ tự nạp TOÀN CỤC, giữ nguyên như trước khi tách),
//   mỗi tệp gắn `?v=<phiên bản modul>-<băm nội dung modul>` → cập nhật 1 modul thì trình duyệt / service worker chỉ tải lại tệp của modul đó.
// - Không đọc .env / CSDL, không có tác dụng phụ khi import → dùng chung cho máy chủ và công cụ dòng lệnh (scripts/lib/modules-lib.mjs).
// - Sổ đăng ký bị lỗi / thiếu → máy chủ dùng danh sách tĩnh trong public/index.html như các bản trước.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const REGISTRY_REL = 'modules/registry.json';
export const ID_RE = /^[a-z][a-z0-9-]{1,31}$/;
// mã phiên bản tài nguyên của modul: <semver>-<10 ký tự hex> (service worker coi là "bất biến")
export const TOKEN_RE = /^\d+\.\d+\.\d+[\w.+]*-[0-9a-f]{10}$/;

export const webPath = p => String(p).replace(/^public\//, '');
export function semverCmp(a, b) {
  const pa = String(a || '0').split(/[.+-]/).map(n => parseInt(n, 10) || 0), pb = String(b || '0').split(/[.+-]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0) ? -1 : 1; }
  return 0;
}

export function readRegistry(root) {
  const reg = JSON.parse(fs.readFileSync(path.join(root, REGISTRY_REL), 'utf8'));
  const errs = validateRegistry(reg);
  if (errs.length) throw new Error('Sổ đăng ký modul lỗi: ' + errs.slice(0, 5).join('; '));
  return reg;
}

// Mọi tệp thuộc modul (đường dẫn tính từ thư mục gốc, không trùng lặp)
export function moduleFiles(mod) {
  const c = mod.client || {};
  return [...new Set([...(c.js || []).map(x => x.path), ...(c.css || []).map(x => x.path), ...(c.files || []), ...(mod.server || []), ...(mod.tests || []), ...(mod.docs || [])])];
}
export const clientFiles = mod => [...(mod.client?.js || []).map(x => x.path), ...(mod.client?.css || []).map(x => x.path), ...(mod.client?.files || [])];
export const hasServer = mod => (mod.server || []).length > 0;
export const coreVersion = reg => (reg.modules.find(m => m.id === 'core') || {}).version || '0.0.0';

// Đường dẫn an toàn: tương đối, không "..", không ký tự lạ, nằm trong các thư mục được phép
export const ALLOWED_PREFIX = ['public/', 'server/', 'test/', 'docs/'];
export const FORBIDDEN = [/^\.env/i, /^data\//, /^node_modules\//, /^\.git\//, /^modules\/registry\.json$/, /^package(-lock)?\.json$/];
export function safeRel(p) {
  if (typeof p !== 'string' || !p || p.length > 200) return false;
  if (p.includes('\\') || p.includes('\0') || p.startsWith('/') || /^[a-zA-Z]:/.test(p)) return false;
  const parts = p.split('/');
  if (parts.some(s => !s || s === '.' || s === '..' || !/^[\w.@+-]+$/.test(s))) return false;
  if (path.posix.normalize(p) !== p) return false;
  if (!ALLOWED_PREFIX.some(x => p.startsWith(x))) return false;
  return !FORBIDDEN.some(re => re.test(p));
}

export function validateRegistry(reg) {
  const errs = [];
  if (!reg || !Array.isArray(reg.modules)) return ['thiếu "modules"'];
  const ids = new Set(), owner = new Map(), orders = new Map();
  for (const m of reg.modules) {
    if (!m || !ID_RE.test(m.id || '')) { errs.push('id modul không hợp lệ: ' + (m && m.id)); continue; }
    if (ids.has(m.id)) errs.push('trùng id ' + m.id); ids.add(m.id);
    if (!/^\d+\.\d+\.\d+/.test(m.version || '')) errs.push(m.id + ': phiên bản không hợp lệ');
    for (const p of moduleFiles(m)) {
      if (!safeRel(p)) errs.push(m.id + ': đường dẫn không hợp lệ ' + p);
      if (owner.has(p) && owner.get(p) !== m.id) errs.push(p + ' thuộc 2 modul: ' + owner.get(p) + ', ' + m.id);
      owner.set(p, m.id);
    }
    for (const kind of ['js', 'css']) for (const x of m.client?.[kind] || []) {
      if (!Number.isFinite(x.order)) errs.push(m.id + ': thiếu order cho ' + x.path);
      const k = kind + ':' + x.order;
      if (orders.has(k)) errs.push('trùng order ' + x.order + ' (' + orders.get(k) + ', ' + x.path + ')'); orders.set(k, x.path);
    }
  }
  if (!ids.has('core')) errs.push('thiếu modul core');
  return errs;
}

const sha = (algo, buf) => crypto.createHash(algo).update(buf).digest('hex');
export const sha256File = f => sha('sha256', fs.readFileSync(f));
// Băm nội dung phần giao diện của modul (đổi 1 tệp → mã đổi, kể cả khi quên tăng phiên bản)
export function moduleHash(root, mod) {
  const h = crypto.createHash('sha1');
  for (const p of clientFiles(mod).sort()) { h.update(p); try { h.update(fs.readFileSync(path.join(root, p))); } catch { h.update('missing'); } }
  return h.digest('hex').slice(0, 10);
}

// Kế hoạch nạp giao diện: JS/CSS sắp theo order, kèm mã phiên bản của modul chứa tệp
export function clientPlan(root, reg) {
  const js = [], css = [], tokens = {};
  for (const m of reg.modules) {
    const token = m.version + '-' + moduleHash(root, m);
    for (const x of m.client?.js || []) js.push({ src: webPath(x.path), order: x.order, module: m.id, v: token });
    for (const x of m.client?.css || []) css.push({ href: webPath(x.path), order: x.order, module: m.id, v: token });
    for (const p of clientFiles(m)) if (p.startsWith('public/')) tokens['/' + webPath(p)] = token;
  }
  js.sort((a, b) => a.order - b.order); css.sort((a, b) => a.order - b.order);
  return { js, css, tokens };
}

// Tóm tắt cho tab "Modul & phiên bản" (Trung tâm quản trị) và bản offline
export function summary(root, reg) {
  const plan = (() => { try { return clientPlan(root, reg); } catch { return { tokens: {} }; } })();
  return {
    core: coreVersion(reg),
    modules: reg.modules.map(m => ({
      id: m.id, name: m.name, version: m.version, menu: m.menu || [], note: m.note || '', minCore: m.minCore || '', updatedAt: m.updatedAt || '',
      js: (m.client?.js || []).length, css: (m.client?.css || []).length, other: (m.client?.files || []).length,
      server: (m.server || []).length, tests: (m.tests || []).length, hasServer: hasServer(m),
      token: m.client?.js?.[0] ? plan.tokens['/' + webPath(m.client.js[0].path)] : ''
    }))
  };
}

// Thay danh sách tĩnh trong index.html bằng danh sách theo sổ đăng ký
export function renderIndex(baseHtml, plan, build) {
  let html = baseHtml;
  const re = /window\.GOKU_MODULES=\[[^\]]*\];/;
  if (!re.test(html)) throw new Error('index.html thiếu window.GOKU_MODULES');
  const v = {}; plan.js.forEach(x => { v[x.src] = x.v; });
  html = html.replace(re, () => 'window.GOKU_MODULES=' + JSON.stringify(plan.js.map(x => x.src)) + ';window.GOKU_ASSET_V=' + JSON.stringify(v) + ';');
  const linkRe = /<link rel="stylesheet" href="assets\/css\/[^"]*">\n?/g;
  const first = html.search(linkRe);
  if (first < 0) throw new Error('index.html thiếu CSS');
  html = html.replace(linkRe, '');
  const links = plan.css.map(x => `<link rel="stylesheet" href="${x.href}?v=${x.v}">\n`).join('');
  html = html.slice(0, first) + links + html.slice(first);
  // boot.js / pwa.js (khởi động) dùng mã bản dựng chung
  html = html.replace(/(<script src="assets\/[^"'?]+\.js)\?v=[^"']*/g, '$1?v=' + build);
  return html.replace('<script src="assets/js/boot.js', '<script>window.GOKU_BUILD=' + JSON.stringify(build) + ';</script>\n<script src="assets/js/boot.js');
}

// Bộ máy chạy trong máy chủ: tự đọc lại sổ đăng ký khi tệp thay đổi (cài modul chỉ giao diện → KHÔNG cần khởi động lại)
export function createRuntime(root, version, { log = console } = {}) {
  const regFile = path.join(root, REGISTRY_REL), pub = path.join(root, 'public');
  let sig = null, checkedAt = 0, cur = null;
  const computeBuild = regText => {
    const h = crypto.createHash('sha1');
    const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.(js|css|html|json|webmanifest)$/.test(f.name)) { h.update(path.relative(root, p)); h.update(fs.readFileSync(p)); } } };
    try { walk(pub); } catch { h.update(String(Date.now())); }
    if (regText) h.update(regText);
    return version + '-' + h.digest('hex').slice(0, 10);
  };
  function load() {
    let st = null; try { st = fs.statSync(regFile); } catch {}
    const s = st ? st.mtimeMs + ':' + st.size : 'none';
    if (cur && s === sig) return cur;
    sig = s;
    const baseHtml = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
    let regText = '', reg = null, plan = null, html, error = '';
    try {
      regText = fs.readFileSync(regFile, 'utf8');
      reg = readRegistry(root); plan = clientPlan(root, reg);
    } catch (e) { error = e.message; reg = null; plan = null; }
    const build = computeBuild(regText);
    try { if (plan) html = renderIndex(baseHtml, plan, build); } catch (e) { error = e.message; plan = null; }
    if (!plan) {
      // Dự phòng: hành vi V4.8 – danh sách tĩnh trong index.html, mọi tài nguyên gắn mã bản dựng chung
      if (error && log) log.warn('[modul] ' + error + ' → dùng danh sách tĩnh trong index.html');
      html = baseHtml.replace(/(assets\/[^"'?]+\.(?:js|css))\?v=[^"']*/g, '$1?v=' + build)
        .replace('<script src="assets/js/boot.js', '<script>window.GOKU_BUILD=' + JSON.stringify(build) + ';</script>\n<script src="assets/js/boot.js');
    }
    cur = { reg, plan, build, html, error, tokens: plan ? plan.tokens : {} };
    return cur;
  }
  const get = () => { const now = Date.now(); if (!cur || now - checkedAt > 1500) { checkedAt = now; try { load(); } catch (e) { if (!cur) throw e; } } return cur; };
  return {
    get,
    build: () => get().build,
    html: () => get().html,
    // tài nguyên đúng mã → lưu đệm lâu (immutable)
    isCurrent: (urlPath, v) => !!v && (v === get().build || get().tokens['/assets' + urlPath] === v),
    summary: () => { const c = get(); return c.reg ? { ...summary(root, c.reg), build: c.build } : { error: c.error || 'Không đọc được sổ đăng ký', build: c.build, modules: [] }; }
  };
}

// GET /api/modules – chỉ Quản trị hệ thống (xem, không có thao tác cài từ trình duyệt)
export function mount(app, { wrap, requireAuth, requireRole }, runtime) {
  app.get('/api/modules', requireAuth, requireRole('admin'), wrap(() => ({ ok: true, ...runtime.summary() })));
}
