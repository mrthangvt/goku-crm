// Goku CRM V5.4 · Công cụ modul: kiểm tra, đồng bộ index.html, đóng gói, cài / cập nhật 1 modul, quay lại bản trước.
// Dùng qua scripts/modules.mjs (npm run module:*). Hàm thuần, nhận `root` để kiểm thử trên thư mục tạm.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { REGISTRY_REL, readRegistry, validateRegistry, moduleFiles, clientPlan, coreVersion, semverCmp, safeRel, webPath, hasServer, ID_RE } from '../../server/modules.js';
import { writeZip, readZip } from './zip.mjs';

export const PKG_FORMAT = 1;
const CORE_MSG = 'Lõi (core) không cập nhật riêng – đổi lõi phải cập nhật TOÀN BỘ CRM (giải nén bản đầy đủ + bash deploy/update.sh).';
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const fail = (msg, code = 'EMOD') => { throw Object.assign(new Error(msg), { code }); };
const stamp = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 19).replace(/[:T]/g, '-'); // giờ Việt Nam
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

// ---------- đọc .env (giống server/config.js) để biết thư mục dữ liệu
function readEnv(file) {
  const out = {}; if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) { const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line); if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2'); }
  return out;
}
export const dataDirOf = (root, override) => path.resolve(root, override || process.env.DATA_DIR || readEnv(path.join(root, '.env')).DATA_DIR || './data');

// ---------- ghi sổ đăng ký (giữ định dạng gọn: mỗi tệp JS/CSS 1 dòng)
export function formatRegistry(reg) {
  return JSON.stringify(reg, null, 2).replace(/\{\n\s+"path": ("[^"]+"),\n\s+"order": ([\d.]+)\n\s+\}/g, '{ "path": $1, "order": $2 }') + '\n';
}
function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), '.' + path.basename(file) + '.goku-tmp-' + process.pid);
  fs.writeFileSync(tmp, data); fs.renameSync(tmp, file);
}
export const writeRegistry = (root, reg) => writeAtomic(path.join(root, REGISTRY_REL), formatRegistry(reg));

// Không đi qua liên kết tượng trưng & không thoát khỏi thư mục dự án
function destOf(root, rel) {
  if (!safeRel(rel)) fail('Đường dẫn không được phép: ' + rel);
  const realRoot = fs.realpathSync(root), dest = path.resolve(realRoot, rel);
  if (!dest.startsWith(realRoot + path.sep)) fail('Đường dẫn thoát khỏi thư mục dự án: ' + rel);
  let cur = realRoot;
  for (const part of rel.split('/')) {
    cur = path.join(cur, part);
    try { if (fs.lstatSync(cur).isSymbolicLink()) fail('Không ghi qua liên kết tượng trưng: ' + rel); } catch (e) { if (e.code === 'EMOD') throw e; break; }
  }
  return dest;
}

// ================= KIỂM TRA =================
// Mọi tệp nạp ở index.html / manifest.json / CSS / server/*.js / test/*.test.js thuộc ĐÚNG 1 modul, thứ tự khớp sổ đăng ký.
export function check(root) {
  const errors = [], warnings = [];
  let reg;
  try { reg = JSON.parse(fs.readFileSync(path.join(root, REGISTRY_REL), 'utf8')); } catch (e) { return { errors: ['Không đọc được ' + REGISTRY_REL + ': ' + e.message], warnings }; }
  errors.push(...validateRegistry(reg));
  if (errors.length) return { errors, warnings };
  const owner = new Map();
  for (const m of reg.modules) for (const p of moduleFiles(m)) { owner.set(p, m.id); if (!fs.existsSync(path.join(root, p))) errors.push(`${m.id}: thiếu tệp ${p}`); }
  const plan = clientPlan(root, reg);
  const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  const inHtml = JSON.parse((html.match(/window\.GOKU_MODULES=(\[[^\]]*\])/) || [0, '[]'])[1]);
  const cssHtml = [...html.matchAll(/<link rel="stylesheet" href="(assets\/css\/[^"?]+)[^"]*">/g)].map(m => m[1]);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/js/manifest.json'), 'utf8'));
  const want = plan.js.map(x => x.src), wantCss = plan.css.map(x => x.href);
  for (const f of new Set([...inHtml, ...manifest, ...cssHtml])) if (!owner.has('public/' + f)) errors.push('Tệp chưa thuộc modul nào: public/' + f);
  if (JSON.stringify(inHtml) !== JSON.stringify(want)) errors.push('Thứ tự JS trong index.html khác sổ đăng ký (chạy: npm run module:sync)');
  if (JSON.stringify(manifest) !== JSON.stringify(want)) errors.push('manifest.json khác sổ đăng ký (chạy: npm run module:sync)');
  if (JSON.stringify(cssHtml) !== JSON.stringify(wantCss)) errors.push('Thứ tự CSS trong index.html khác sổ đăng ký (chạy: npm run module:sync)');
  for (const f of fs.readdirSync(path.join(root, 'server')).filter(f => f.endsWith('.js'))) if (!owner.has('server/' + f)) errors.push('Tệp máy chủ chưa thuộc modul nào: server/' + f);
  if (fs.existsSync(path.join(root, 'test'))) for (const f of fs.readdirSync(path.join(root, 'test')).filter(f => f.endsWith('.test.js'))) if (!owner.has('test/' + f)) errors.push('Tệp kiểm thử chưa thuộc modul nào: test/' + f);
  for (const m of reg.modules) if (m.id !== 'core' && semverCmp(m.minCore, coreVersion(reg)) > 0) warnings.push(`${m.id} cần lõi ≥ ${m.minCore} (đang ${coreVersion(reg)})`);
  return { errors, warnings, modules: reg.modules.length, js: want.length, css: wantCss.length };
}

// ================= ĐỒNG BỘ index.html + manifest.json theo sổ đăng ký (danh sách tĩnh dự phòng & bản offline) =================
export function sync(root) {
  const reg = readRegistry(root), plan = clientPlan(root, reg);
  const htmlFile = path.join(root, 'public/index.html');
  let html = fs.readFileSync(htmlFile, 'utf8');
  const ver = (html.match(/<link rel="stylesheet" href="assets\/css\/[^"?]+\?v=([^"]*)"/) || [0, ''])[1];
  const list = plan.js.map(x => x.src);
  html = html.replace(/window\.GOKU_MODULES=\[[^\]]*\];/, () => 'window.GOKU_MODULES=[' + list.map(s => JSON.stringify(s)).join(', ') + '];');
  const linkRe = /<link rel="stylesheet" href="assets\/css\/[^"]*">\n?/g, first = html.search(linkRe);
  html = html.replace(linkRe, '');
  html = html.slice(0, first) + plan.css.map(x => `<link rel="stylesheet" href="${x.href}${ver ? '?v=' + ver : ''}">\n`).join('') + html.slice(first);
  writeAtomic(htmlFile, html);
  writeAtomic(path.join(root, 'public/assets/js/manifest.json'), JSON.stringify(list, null, 1) + '\n');
  return { js: list.length, css: plan.css.length };
}

// ================= TĂNG PHIÊN BẢN 1 MODUL =================
export function bump(root, id, version) {
  const reg = readRegistry(root), m = reg.modules.find(x => x.id === id) || fail('Không có modul ' + id);
  const next = version || m.version.replace(/^(\d+)\.(\d+)\.(\d+).*$/, (_, a, b, c) => `${a}.${b}.${+c + 1}`);
  if (!/^\d+\.\d+\.\d+$/.test(next)) fail('Phiên bản không hợp lệ: ' + next);
  m.version = next; m.updatedAt = today(); writeRegistry(root, reg);
  return { id, version: next };
}

// ================= ĐÓNG GÓI =================
export function pack(root, id, { outDir, notes } = {}) {
  const reg = readRegistry(root), m = reg.modules.find(x => x.id === id) || fail('Không có modul "' + id + '" trong sổ đăng ký');
  const files = moduleFiles(m);
  const entries = [], sums = [];
  for (const p of files) {
    const f = path.join(root, p); if (!fs.existsSync(f)) fail('Thiếu tệp ' + p);
    const data = fs.readFileSync(f); entries.push({ name: 'files/' + p, data }); sums.push(sha256(data) + '  ' + p);
  }
  const notesFile = path.join(root, 'modules/notes', id + '.md');
  const changes = notes || (fs.existsSync(notesFile) ? fs.readFileSync(notesFile, 'utf8') : '');
  const pkgJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const manifest = { ...m, package: { format: PKG_FORMAT, createdAt: new Date().toISOString(), app: pkgJson.version, core: coreVersion(reg), files: files.length } };
  const head = [{ name: 'module.json', data: Buffer.from(JSON.stringify(manifest, null, 2) + '\n') }, { name: 'checksums.sha256', data: Buffer.from(sums.join('\n') + '\n') }];
  if (changes) head.push({ name: 'CHANGES.md', data: Buffer.from(changes) });
  const dir = outDir || path.join(root, 'dist/modules');
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `goku-module-${id}-${m.version}.zip`);
  fs.writeFileSync(out, writeZip([...head, ...entries]));
  return { id, version: m.version, file: out, files: files.length, bytes: fs.statSync(out).size, hasServer: hasServer(m) };
}

// ================= ĐỌC & KIỂM TRA GÓI =================
export function readPackage(zipFile) {
  const entries = readZip(fs.readFileSync(zipFile));
  const by = new Map(entries.map(e => [e.name, e.data]));
  for (const e of entries) if (!(e.name === 'module.json' || e.name === 'checksums.sha256' || e.name === 'CHANGES.md' || e.name.startsWith('files/'))) fail('Gói có tệp lạ ngoài cấu trúc cho phép: ' + e.name);
  if (!by.has('module.json') || !by.has('checksums.sha256')) fail('Gói thiếu module.json hoặc checksums.sha256');
  let mod; try { mod = JSON.parse(by.get('module.json').toString('utf8')); } catch { fail('module.json không đọc được'); }
  if (!mod || !ID_RE.test(mod.id || '')) fail('id modul không hợp lệ');
  if (mod.id === 'core') fail(CORE_MSG);
  if (!/^\d+\.\d+\.\d+$/.test(mod.version || '')) fail('Phiên bản modul không hợp lệ: ' + mod.version);
  if (!mod.package || mod.package.format !== PKG_FORMAT) fail('Định dạng gói không hỗ trợ (cần format ' + PKG_FORMAT + ')');
  const sums = new Map();
  for (const line of by.get('checksums.sha256').toString('utf8').split('\n').filter(Boolean)) {
    const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(line); if (!m) fail('Dòng checksum sai: ' + line.slice(0, 80));
    sums.set(m[2], m[1]);
  }
  const declared = moduleFiles(mod);
  for (const p of declared) {
    if (!safeRel(p)) fail('Đường dẫn không được phép trong gói: ' + p);
    const data = by.get('files/' + p); if (!data) fail('Gói thiếu tệp ' + p);
    if (!sums.has(p)) fail('Thiếu checksum cho ' + p);
    if (sha256(data) !== sums.get(p)) fail('Sai checksum: ' + p + ' (gói bị hỏng hoặc bị sửa)', 'ECHECKSUM');
  }
  const set = new Set(declared);
  for (const e of entries) if (e.name.startsWith('files/') && !set.has(e.name.slice(6))) fail('Gói có tệp không khai báo trong module.json: ' + e.name.slice(6));
  for (const p of sums.keys()) if (!set.has(p)) fail('Checksum cho tệp không khai báo: ' + p);
  const { package: meta, ...entry } = mod;
  return { entry, meta, files: new Map(declared.map(p => [p, by.get('files/' + p)])), changes: by.has('CHANGES.md') ? by.get('CHANGES.md').toString('utf8') : '' };
}

const fingerprint = (root, dataDir) => ['.env', path.join(path.relative(root, dataDir) || '.', 'secret.key')].map(rel => {
  const f = path.resolve(root, rel); return rel + ':' + (fs.existsSync(f) ? sha256(fs.readFileSync(f)) : '-');
}).join('|');

function lock(dataDir) {
  const dir = path.join(dataDir, 'backups/modules'); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, '.lock');
  try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); }
  catch {
    const age = Date.now() - (fs.statSync(f).mtimeMs || 0);
    if (age < 10 * 60e3) fail('Đang có một lần cài modul khác chạy (data/backups/modules/.lock). Chờ xong rồi thử lại.');
    fs.writeFileSync(f, String(process.pid));
  }
  return () => { try { fs.unlinkSync(f); } catch {} };
}

// ================= CÀI / CẬP NHẬT 1 MODUL =================
// opts: { dataDir, dryRun, force } → { id, from, to, written, unchanged, removed, serverChanged, restart, backupDir, deps }
export function install(root, zipFile, opts = {}) {
  const pkg = readPackage(zipFile), next = pkg.entry, id = next.id;
  const reg = readRegistry(root);
  if (id === 'core') fail(CORE_MSG);
  const idx = reg.modules.findIndex(m => m.id === id);
  if (idx < 0) fail('Modul "' + id + '" chưa có trong CRM này – modul mới đi kèm bản cập nhật toàn bộ.');
  const old = reg.modules[idx], core = coreVersion(reg);
  if (semverCmp(next.minCore || '0.0.0', core) > 0) fail(`Modul ${id} ${next.version} cần lõi ≥ ${next.minCore}, máy chủ đang chạy lõi ${core}. Cập nhật TOÀN BỘ CRM trước.`, 'EMINCORE');
  if (semverCmp(next.version, old.version) < 0 && !opts.force) fail(`Gói ${next.version} cũ hơn bản đang chạy ${old.version}. Muốn hạ phiên bản dùng: npm run module:rollback -- ${id} (hoặc thêm --force).`);
  // Sổ đăng ký sau khi cài phải hợp lệ: không tệp nào của modul khác, không trùng thứ tự nạp
  const merged = { ...reg, modules: reg.modules.map((m, i) => i === idx ? { ...next, updatedAt: today() } : m) };
  const errs = validateRegistry(merged);
  if (errs.length) fail('Gói xung đột với CRM hiện tại: ' + errs.slice(0, 5).join('; '));
  for (const p of moduleFiles(next)) destOf(root, p); // chặn đường dẫn nguy hiểm / symlink trước khi ghi bất cứ thứ gì

  const oldFiles = moduleFiles(old), newFiles = moduleFiles(next);
  const removed = oldFiles.filter(p => !newFiles.includes(p));
  const cur = p => { const f = path.join(root, p); return fs.existsSync(f) ? fs.readFileSync(f) : null; };
  const written = [], unchanged = [];
  for (const [p, data] of pkg.files) { const c = cur(p); (c && sha256(c) === sha256(data) ? unchanged : written).push(p); }
  const serverSet = new Set([...(old.server || []), ...(next.server || [])]);
  const serverChanged = [...written, ...removed].filter(p => serverSet.has(p));
  const deps = Object.entries(next.dependencies || {}).filter(([name]) => !fs.existsSync(path.join(root, 'node_modules', name, 'package.json'))).map(([n, v]) => n + '@' + v);
  const result = { id, name: next.name, from: old.version, to: next.version, written, unchanged, removed, serverChanged, restart: serverChanged.length > 0, deps, changes: pkg.changes, backupDir: null, dryRun: !!opts.dryRun };
  if (opts.dryRun) return result;

  const dataDir = dataDirOf(root, opts.dataDir), before = fingerprint(root, dataDir), unlock = lock(dataDir);
  try {
    // 1) Sao lưu tệp cũ của modul + mục sổ đăng ký
    const bdir = path.join(dataDir, 'backups/modules', `${id}-${old.version}-${stamp()}`);
    fs.mkdirSync(bdir, { recursive: true });
    const saved = [];
    for (const p of [...new Set([...oldFiles, ...newFiles])]) {
      const c = cur(p); saved.push({ path: p, existed: !!c });
      if (c) { const f = path.join(bdir, 'files', p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, c); }
    }
    fs.writeFileSync(path.join(bdir, 'backup.json'), JSON.stringify({ id, fromVersion: old.version, toVersion: next.version, createdAt: new Date().toISOString(), entry: old, files: saved }, null, 2));
    result.backupDir = bdir;
    // 2) Ghi tệp mới (từng tệp ghi tạm rồi đổi tên), xoá tệp không còn thuộc modul, cập nhật sổ đăng ký sau cùng
    for (const p of written) writeAtomic(destOf(root, p), pkg.files.get(p));
    for (const p of removed) { try { fs.unlinkSync(destOf(root, p)); } catch {} }
    writeRegistry(root, merged);
  } finally { unlock(); }
  if (fingerprint(root, dataDir) !== before) fail('CẢNH BÁO: .env hoặc data/secret.key đã thay đổi trong lúc cài – kiểm tra ngay!');
  result.configKept = true;
  return result;
}

// ================= QUAY LẠI BẢN TRƯỚC =================
export function listBackups(root, id, dataDir) {
  const dir = path.join(dataDirOf(root, dataDir), 'backups/modules');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(n => n.startsWith(id + '-') && fs.existsSync(path.join(dir, n, 'backup.json')))
    .map(n => ({ dir: path.join(dir, n), name: n, ...JSON.parse(fs.readFileSync(path.join(dir, n, 'backup.json'), 'utf8')) }))
    .filter(b => b.id === id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
export function rollback(root, id, opts = {}) {
  const reg = readRegistry(root), idx = reg.modules.findIndex(m => m.id === id);
  if (idx < 0) fail('Không có modul ' + id);
  const all = listBackups(root, id, opts.dataDir);
  const b = opts.to ? all.find(x => x.name === opts.to) : all.find(x => !x.rolledBackAt);
  if (!b) fail('Không có bản sao lưu nào của modul ' + id + ' để quay lại.');
  const curEntry = reg.modules[idx], dataDir = dataDirOf(root, opts.dataDir);
  const merged = { ...reg, modules: reg.modules.map((m, i) => i === idx ? b.entry : m) };
  const errs = validateRegistry(merged); if (errs.length) fail('Không quay lại được: ' + errs.join('; '));
  const serverSet = new Set([...(curEntry.server || []), ...(b.entry.server || [])]);
  const restored = [], deleted = [], serverChanged = [];
  const before = fingerprint(root, dataDir), unlock = lock(dataDir);
  try {
    for (const f of b.files) {
      const dest = destOf(root, f.path), had = fs.existsSync(dest);
      if (f.existed) {
        const data = fs.readFileSync(path.join(b.dir, 'files', f.path));
        if (had && sha256(fs.readFileSync(dest)) === sha256(data)) continue;
        writeAtomic(dest, data); restored.push(f.path);
      } else if (had) { fs.unlinkSync(dest); deleted.push(f.path); }
      else continue;
      if (serverSet.has(f.path)) serverChanged.push(f.path);
    }
    writeRegistry(root, merged);
    const meta = JSON.parse(fs.readFileSync(path.join(b.dir, 'backup.json'), 'utf8'));
    meta.rolledBackAt = new Date().toISOString(); fs.writeFileSync(path.join(b.dir, 'backup.json'), JSON.stringify(meta, null, 2));
  } finally { unlock(); }
  if (fingerprint(root, dataDir) !== before) fail('CẢNH BÁO: .env hoặc data/secret.key đã thay đổi – kiểm tra ngay!');
  return { id, from: curEntry.version, to: b.entry.version, backup: b.name, restored, deleted, serverChanged, restart: serverChanged.length > 0 };
}

export function list(root) {
  const reg = readRegistry(root);
  return reg.modules.map(m => ({ id: m.id, name: m.name, version: m.version, menu: (m.menu || []).join(','), js: (m.client?.js || []).length, css: (m.client?.css || []).length, server: (m.server || []).length, files: moduleFiles(m).length, updatedAt: m.updatedAt || '' }));
}
export { webPath };
