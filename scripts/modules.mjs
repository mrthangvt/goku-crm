#!/usr/bin/env node
// Goku CRM V5.4 · Quản lý modul theo menu (xem docs/MODULES.md)
//
//   npm run module:list                       → danh sách modul, phiên bản, số tệp
//   npm run module:check                      → kiểm tra mọi tệp thuộc đúng 1 modul, thứ tự nạp khớp index.html
//   npm run module:sync                       → ghi lại danh sách JS/CSS trong public/index.html + manifest.json theo sổ đăng ký
//   npm run module:bump -- <id> [x.y.z]       → tăng phiên bản 1 modul (mặc định +1 bản vá)
//   npm run module:pack -- <id> | --all       → dist/modules/goku-module-<id>-<phiên bản>.zip   [--notes "ghi chú"]
//   npm run module:install -- <tệp.zip>       → cài / cập nhật 1 modul trên VPS                   [--dry-run] [--no-restart] [--force]
//   npm run module:rollback -- <id>           → quay lại bản trước của modul                     [--to <tên bản sao lưu>] [--list]
// Tuỳ chọn chung: --root <thư mục dự án> (mặc định thư mục chứa scripts/), --data-dir <thư mục dữ liệu>, --json (in kết quả JSON).
import path from 'node:path';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import * as L from './lib/modules-lib.mjs';

const argv = process.argv.slice(2);
const opt = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const has = n => argv.includes(n);
const VALUED = new Set(['--root', '--data-dir', '--notes', '--to', '--out']);
const pos = argv.filter((a, i) => !a.startsWith('--') && !VALUED.has(argv[i - 1]));
const cmd = pos[0], arg = pos[1];
const ROOT = path.resolve(process.env.INIT_CWD || process.cwd(), opt('--root') || path.join(import.meta.dirname, '..'));
const DEFAULT_ROOT = path.resolve(import.meta.dirname, '..') === ROOT;
const JSON_OUT = has('--json');
const say = s => { if (!JSON_OUT) console.log(s); };
const ok = s => say('  ✓ ' + s), warn = s => say('  ⚠ ' + s);
const rel = f => { const r = path.relative(ROOT, f); return r.startsWith('..') ? f : r; };
const PM2_APP = process.env.GOKU_PM2_APP || 'goku-crm'; // giống deploy/update.sh

function restartServer(reason) {
  if (has('--no-restart') || !DEFAULT_ROOT) { warn('Cần khởi động lại máy chủ (' + reason + '): pm2 reload ' + PM2_APP); return 'manual'; }
  const pm2 = spawnSync('pm2', ['jlist'], { encoding: 'utf8' });
  if (pm2.error) { warn('Chưa có PM2 – khởi động lại thủ công (npm start) để nạp phần máy chủ mới.'); return 'manual'; }
  let running = false; try { running = JSON.parse(pm2.stdout || '[]').some(p => p.name === PM2_APP); } catch {}
  if (!running) { warn(`PM2 không có tiến trình "${PM2_APP}" – khởi động lại thủ công.`); return 'manual'; }
  say(`• Khởi động lại máy chủ: pm2 reload ${PM2_APP} (${reason})`);
  const r = spawnSync('pm2', ['reload', PM2_APP, '--update-env'], { stdio: JSON_OUT ? 'ignore' : 'inherit' });
  return r.status === 0 ? 'reloaded' : 'failed';
}

function configCheck() {
  if (!DEFAULT_ROOT || JSON_OUT) return;
  say('\n• Kiểm tra cấu hình (AI, Zalo OA, Lark, .env) vẫn nguyên:');
  spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'scripts/migrate-from.js'), '--check'], { cwd: ROOT, stdio: 'inherit' });
}

function main() {
  switch (cmd) {
    case 'list': {
      const rows = L.list(ROOT);
      if (JSON_OUT) return console.log(JSON.stringify(rows));
      console.log('Modul'.padEnd(15) + 'Phiên bản'.padEnd(11) + 'JS'.padStart(4) + 'CSS'.padStart(5) + ' Máy chủ'.padStart(9) + '  Cập nhật    Tên');
      for (const r of rows) console.log(r.id.padEnd(15) + r.version.padEnd(11) + String(r.js).padStart(4) + String(r.css).padStart(5) + String(r.server).padStart(9) + '  ' + (r.updatedAt || '').padEnd(11) + ' ' + r.name);
      return;
    }
    case 'check': {
      const r = L.check(ROOT);
      if (JSON_OUT) { console.log(JSON.stringify(r)); process.exitCode = r.errors.length ? 1 : 0; return; }
      r.warnings.forEach(w => warn(w));
      if (r.errors.length) { r.errors.forEach(e => console.log('  ✗ ' + e)); console.log(`\n✗ Sổ đăng ký modul có ${r.errors.length} lỗi.`); process.exitCode = 1; return; }
      ok(`${r.modules} modul · ${r.js} tệp JS · ${r.css} tệp CSS – mọi tệp thuộc đúng 1 modul, thứ tự nạp khớp index.html`);
      return;
    }
    case 'sync': { const r = L.sync(ROOT); ok(`Đã ghi public/index.html + manifest.json: ${r.js} JS, ${r.css} CSS`); return; }
    case 'bump': { if (!arg) throw new Error('Thiếu id modul. Ví dụ: npm run module:bump -- chat 5.4.1'); const r = L.bump(ROOT, arg, pos[2]); ok(`${r.id} → ${r.version}`); return; }
    case 'pack': {
      const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'modules/registry.json'), 'utf8'));
      const ids = has('--all') ? reg.modules.map(m => m.id).filter(x => x !== 'core') : [arg];
      if (!ids[0]) throw new Error('Thiếu id modul. Ví dụ: npm run module:pack -- chat  (hoặc --all)');
      const out = [];
      for (const id of ids) { const r = L.pack(ROOT, id, { notes: opt('--notes'), outDir: opt('--out') && path.resolve(process.env.INIT_CWD || process.cwd(), opt('--out')) }); out.push(r); ok(`${r.id} ${r.version}: ${rel(r.file)} (${r.files} tệp, ${(r.bytes / 1024).toFixed(0)} KB${r.hasServer ? ', có phần máy chủ' : ', chỉ giao diện'})`); }
      if (has('--all')) say('  (core không đóng gói riêng – đổi lõi phải cập nhật toàn bộ CRM)');
      if (JSON_OUT) console.log(JSON.stringify(out));
      return;
    }
    case 'install': {
      if (!arg) throw new Error('Thiếu tệp gói. Ví dụ: npm run module:install -- goku-module-chat-5.4.1.zip');
      const file = path.resolve(process.env.INIT_CWD || process.cwd(), arg); // npm run chạy ở thư mục dự án → tính theo thư mục người gõ lệnh
      if (!fs.existsSync(file)) throw new Error('Không thấy tệp ' + file);
      say(`Goku CRM · cài modul từ ${path.basename(file)} vào ${ROOT}`);
      const r = L.install(ROOT, file, { dryRun: has('--dry-run'), force: has('--force'), dataDir: opt('--data-dir') });
      say(`• Modul: ${r.name} (${r.id}) ${r.from} → ${r.to}${r.dryRun ? '  [CHẠY THỬ – không ghi gì]' : ''}`);
      if (r.changes) say('• Ghi chú thay đổi:\n' + r.changes.trim().split('\n').map(l => '    ' + l).join('\n'));
      ok(`Tệp mới / thay đổi: ${r.written.length}` + (r.written.length ? '\n      ' + r.written.join('\n      ') : ''));
      if (r.unchanged.length) ok(`Giữ nguyên (không đổi): ${r.unchanged.length}`);
      if (r.removed.length) ok(`Gỡ khỏi modul: ${r.removed.join(', ')}`);
      if (r.backupDir) ok(`Đã sao lưu bản cũ: ${rel(r.backupDir)}  (quay lại: npm run module:rollback -- ${r.id})`);
      if (r.deps.length) {
        say('• Modul cần thư viện mới: ' + r.deps.join(', '));
        if (!r.dryRun) { const n = spawnSync('npm', ['install', '--omit=dev', ...r.deps], { cwd: ROOT, stdio: JSON_OUT ? 'ignore' : 'inherit' }); if (n.status !== 0) warn('npm install lỗi – chạy lại thủ công: npm install ' + r.deps.join(' ')); }
      }
      if (r.dryRun) r.restartAction = r.restart ? 'needed' : 'none';
      else if (r.restart || r.deps.length) r.restartAction = restartServer(r.restart ? 'phần máy chủ thay đổi: ' + r.serverChanged.join(', ') : 'thư viện mới');
      else { r.restartAction = 'none'; ok('Modul chỉ có giao diện → KHÔNG khởi động lại máy chủ. Người dùng nhận bản mới khi tải lại trang (CRM tự báo "Có bản cập nhật").'); }
      if (r.configKept) ok('.env và data/secret.key giữ nguyên');
      if (!r.dryRun) configCheck();
      say(`\n✓ Xong: ${r.name} ${r.to}`);
      if (JSON_OUT) console.log(JSON.stringify(r));
      return;
    }
    case 'rollback': {
      if (!arg) throw new Error('Thiếu id modul. Ví dụ: npm run module:rollback -- chat');
      if (has('--list')) { const b = L.listBackups(ROOT, arg, opt('--data-dir')); if (JSON_OUT) return console.log(JSON.stringify(b.map(x => ({ name: x.name, from: x.fromVersion, to: x.toVersion, createdAt: x.createdAt, rolledBackAt: x.rolledBackAt })))); b.forEach(x => say(`  ${x.name}  (${x.fromVersion} → ${x.toVersion}${x.rolledBackAt ? ', đã quay lại' : ''})`)); if (!b.length) say('  (chưa có bản sao lưu)'); return; }
      const r = L.rollback(ROOT, arg, { to: opt('--to'), dataDir: opt('--data-dir') });
      say(`• Quay lại modul ${r.id}: ${r.from} → ${r.to} (bản sao lưu ${r.backup})`);
      ok(`Khôi phục ${r.restored.length} tệp` + (r.deleted.length ? `, gỡ ${r.deleted.length} tệp mới thêm` : ''));
      r.restartAction = r.restart ? restartServer('phần máy chủ thay đổi') : 'none';
      if (!r.restart) ok('Chỉ giao diện → không khởi động lại máy chủ.');
      configCheck();
      if (JSON_OUT) console.log(JSON.stringify(r));
      return;
    }
    default:
      console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 11).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
      if (cmd) process.exitCode = 1;
  }
}

try { main(); }
catch (e) {
  if (JSON_OUT) console.log(JSON.stringify({ ok: false, error: e.message, code: e.code }));
  else console.error('\n✗ ' + e.message + '\n');
  process.exitCode = 1;
}
