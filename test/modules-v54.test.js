// V5.4 · Tách CRM thành modul theo menu: sổ đăng ký, thứ tự nạp không đổi, đóng gói / cài 1 modul (checksum, zip-slip, minCore,
// sao lưu & quay lại), modul chỉ giao diện → không khởi động lại máy chủ (máy chủ tự đọc lại sổ đăng ký, chỉ đổi mã ?v= của modul đó).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import * as L from '../scripts/lib/modules-lib.mjs';
import { writeZip, readZip } from '../scripts/lib/zip.mjs';
import { readRegistry, clientPlan, TOKEN_RE, moduleFiles } from '../server/modules.js';

const root = path.resolve(import.meta.dirname, '..');
const CV = readRegistry(root).modules.find(m => m.id === 'chat').version, CVn = n => CV.replace(/\d+$/, x => String(Number(x) + n)); // phiên bản modul Trò chuyện hiện tại (+n bản vá)
const sleep = ms => new Promise(r => setTimeout(r, ms));
const hasExpress = fs.existsSync(path.join(root, 'node_modules/express/index.js'));

// Thứ tự nạp của V5.4 trước khi tách modul (không được đổi)
const BASE_JS = ['js/modules/01-core.js', 'js/modules/02-deal-filters.js', 'js/modules/03-quote-commission.js', 'js/modules/04-calendar-mail.js', 'js/modules/05-admin-center.js', 'js/modules/06-ai-knowledge.js', 'js/lib/excel-v26.js', 'data/template-v26.js', 'js/modules/07-quote-builder.js', 'js/lib/excel-v27.js', 'data/template-v27.js', 'js/modules/08-quote-permissions.js', 'data/ratecard-2026.js', 'data/template-v28.js', 'js/modules/09-ratecard-vat.js', 'js/modules/10-zalo-oa.js', 'js/modules/11-assistant.js', 'data/template-v31.js', 'js/modules/12-ratecard-ops.js', 'js/v32/sync.js', 'js/v32/accounts.js', 'js/v32/revenue.js', 'js/v32/integrations.js', 'js/v33/diagnostics.js', 'js/v34/quote-advisor.js', 'js/v35/workflow.js', 'js/v36/quote-flow.js', 'js/v37/core.js', 'js/v37/customers.js', 'js/v37/settings.js', 'js/v37/ai.js', 'js/v37/reports.js', 'js/v38/requests.js', 'js/v38/projects.js', 'js/v39/app.js', 'js/v40/notifications.js', 'js/v40/tasks-simple.js', 'js/v40/permissions.js', 'js/v41/mkt-calc.js', 'js/v46/sales-calc.js', 'js/v41/marketing.js', 'js/v43/hunter.js', 'js/v46/targets.js', 'js/v47/zalo-oa.js', 'js/v47/email-mkt.js', 'js/v47/projects.js', 'js/v47/mkt-plan.js', 'js/v49/chat-demo.js', 'js/v49/profile.js', 'js/v49/chat.js', 'js/v50/upgrade-check.js', 'js/v51/projects.js', 'js/v51/contracts.js', 'js/v51/customers.js', 'js/v51/admin.js', 'js/v51/tasks-mine.js', 'js/v52/workplace-demo.js', 'js/v52/workplace.js', 'js/v53/ui.js', 'js/v53/assistant-core.js', 'js/v53/assistant.js', 'js/v54/projects.js', 'js/v54/deals.js', 'js/v54/lunar.js', 'js/v54/calendar.js', 'js/v54/chat-format.js', 'js/v54/chat.js', 'js/v54/workplace.js', 'js/v46/ui-v463.js', 'js/v32/finalize.js'].map(s => 'assets/' + s);
const BASE_CSS = 'app v32 v33 v34 v35 v36 v37 v38 v39 v40 v41 v43 v46 v47-zalo-oa v47-email-mkt v47-projects v47-mkt-plan v49-chat v51-projects v51-contracts v51-customers v51-admin v52-workplace v53-ui v53-assistant v54-projects v54-deals v54-calendar v54-chat'.split(' ').map(s => `assets/css/${s}.css`);

// Bản sao tối thiểu của dự án trong thư mục tạm (để cài thử không đụng repo thật)
function cloneRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-mod54-'));
  for (const d of ['modules', 'public', 'server', 'scripts', 'test']) fs.cpSync(path.join(root, d), path.join(dir, d), { recursive: true });
  fs.copyFileSync(path.join(root, 'package.json'), path.join(dir, 'package.json'));
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.env'), 'PORT=3999\nOPENAI_API_KEY=sk-giu-nguyen\n');
  fs.writeFileSync(path.join(dir, 'data/secret.key'), 'khoa-bi-mat-khong-duoc-doi');
  return dir;
}
const read = (dir, p) => fs.readFileSync(path.join(dir, p), 'utf8');
const editReg = (dir, fn) => { const reg = readRegistry(dir); fn(reg); L.writeRegistry(dir, reg); };
// gói "tự chế" từ module.json + tệp, có thể cố ý làm sai
function craft(file, mod, files, { badSum = false, extra = [] } = {}) {
  const sha = b => createHash('sha256').update(b).digest('hex');
  const sums = Object.entries(files).map(([p, d]) => (badSum ? '0'.repeat(64) : sha(Buffer.from(d))) + '  ' + p).join('\n') + '\n';
  const entries = [{ name: 'module.json', data: Buffer.from(JSON.stringify({ ...mod, package: { format: 1 } })) }, { name: 'checksums.sha256', data: Buffer.from(sums) },
    ...Object.entries(files).map(([p, d]) => ({ name: 'files/' + p, data: Buffer.from(d) })), ...extra];
  fs.writeFileSync(file, writeZip(entries));
  return file;
}

test('V5.4 modul: mọi tệp nạp ở index.html thuộc đúng 1 modul, thứ tự nạp không đổi', () => {
  const r = L.check(root);
  assert.deepEqual(r.errors, [], r.errors.join('\n'));
  const reg = readRegistry(root), plan = clientPlan(root, reg);
  const html = read(root, 'public/index.html');
  const inHtml = JSON.parse(html.match(/window\.GOKU_MODULES=(\[[^\]]*\])/)[1]);
  const manifest = JSON.parse(read(root, 'public/assets/js/manifest.json'));
  assert.deepEqual(plan.js.map(x => x.src), inHtml);
  assert.deepEqual(manifest, inHtml);
  // tệp cũ giữ nguyên thứ tự tương đối; tệp mới (vd tab Modul) chỉ được chèn thêm
  assert.deepEqual(inHtml.filter(s => BASE_JS.includes(s)), BASE_JS);
  assert.deepEqual(plan.css.map(x => x.href).filter(s => BASE_CSS.includes(s)), BASE_CSS);
  assert.ok(inHtml.indexOf('assets/js/v46/ui-v463.js') === inHtml.length - 2 && inHtml.at(-1) === 'assets/js/v32/finalize.js', 'ui-v463 & finalize luôn nạp sau cùng');
  // mỗi tệp đúng 1 modul
  const count = new Map();
  for (const m of reg.modules) for (const p of moduleFiles(m)) count.set(p, (count.get(p) || 0) + 1);
  for (const f of [...inHtml, ...plan.css.map(x => x.href)]) assert.equal(count.get('public/' + f), 1, f);
  for (const f of fs.readdirSync(path.join(root, 'server')).filter(f => f.endsWith('.js'))) assert.equal(count.get('server/' + f), 1, 'server/' + f);
  for (const f of fs.readdirSync(path.join(root, 'test')).filter(f => f.endsWith('.test.js'))) assert.equal(count.get('test/' + f), 1, 'test/' + f);
  // modul chính theo menu
  for (const id of ['core', 'chat', 'dashboard', 'customers', 'leads', 'zalo', 'deals', 'quotes', 'projects', 'contracts', 'revenue', 'tasks', 'calendar', 'workplace', 'notifications', 'marketing', 'email', 'reports', 'hunter', 'admin', 'assistant'])
    assert.ok(reg.modules.some(m => m.id === id), 'thiếu modul ' + id);
  for (const f of ['public/assets/js/v54/modules-admin.js', 'public/sw.js', 'public/assets/js/boot.js']) assert.doesNotThrow(() => new vm.Script(read(root, f), { filename: f }));
});

test('V5.4 modul: zip đọc/ghi được, chặn zip-slip & symlink', () => {
  const z = writeZip([{ name: 'a/b.txt', data: Buffer.from('xin chào') }, { name: 'c.bin', data: Buffer.alloc(5000, 7) }]);
  const back = readZip(z);
  assert.equal(back[0].name, 'a/b.txt'); assert.equal(back[0].data.toString('utf8'), 'xin chào');
  assert.equal(back[1].name, 'c.bin'); assert.ok(back[1].data.equals(Buffer.alloc(5000, 7)));
  for (const bad of ['../evil.js', 'files/../../evil.js', '/etc/passwd', 'files\\..\\x.js', 'C:/x.js', 'files/./x.js'])
    assert.throws(() => readZip(writeZip([{ name: bad, data: Buffer.from('x') }])), /đường dẫn nguy hiểm/, bad);
  // unzip hệ thống mở được gói (định dạng chuẩn)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-zip-'));
  fs.writeFileSync(path.join(tmp, 'x.zip'), z);
  try { execFileSync('unzip', ['-o', '-q', path.join(tmp, 'x.zip'), '-d', path.join(tmp, 'out')]); assert.equal(fs.readFileSync(path.join(tmp, 'out/a/b.txt'), 'utf8'), 'xin chào'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
});

test('V5.4 modul: đóng gói → cài 1 modul (chỉ giao diện / có máy chủ), chặn gói sai, quay lại bản trước', () => {
  const A = cloneRepo(), B = cloneRepo(), dataB = path.join(B, 'data');
  // --- bản mới của modul Trò chuyện: chỉ sửa giao diện
  fs.appendFileSync(path.join(A, 'public/assets/js/v54/chat.js'), '\n/* bản vá 5.4.1 */\n');
  L.bump(A, 'chat', CVn(1));
  const p1 = L.pack(A, 'chat', { notes: 'Sửa lỗi nhỏ trò chuyện' });
  assert.match(path.basename(p1.file), new RegExp('^goku-module-chat-' + CVn(1).replace(/\./g, '\\.') + '\\.zip$'));
  const pk = L.readPackage(p1.file);
  assert.equal(pk.entry.version, CVn(1)); assert.equal(pk.changes, 'Sửa lỗi nhỏ trò chuyện');
  assert.ok(pk.files.has('server/chat.js') && pk.files.has('public/assets/js/v49/chat.js') && pk.files.has('test/chat-v54.test.js'));
  assert.ok(![...pk.files.keys()].some(p => p.startsWith('data/') || p === '.env' || p.startsWith('server/index')), 'gói chỉ có tệp của modul');

  const dry = L.install(B, p1.file, { dryRun: true, dataDir: dataB });
  assert.deepEqual(dry.written, ['public/assets/js/v54/chat.js']);
  assert.equal(dry.restart, false, 'modul chỉ đổi giao diện → không khởi động lại');
  assert.equal(readRegistry(B).modules.find(m => m.id === 'chat').version, CV, 'chạy thử không ghi gì');

  const envBefore = read(B, '.env'), keyBefore = read(B, 'data/secret.key'), oldChat = read(B, 'public/assets/js/v54/chat.js');
  const r1 = L.install(B, p1.file, { dataDir: dataB });
  assert.equal(r1.restart, false); assert.equal(r1.to, CVn(1)); assert.ok(r1.configKept);
  assert.equal(read(B, 'public/assets/js/v54/chat.js'), read(A, 'public/assets/js/v54/chat.js'));
  assert.equal(readRegistry(B).modules.find(m => m.id === 'chat').version, CVn(1));
  assert.equal(read(B, '.env'), envBefore); assert.equal(read(B, 'data/secret.key'), keyBefore);
  assert.ok(fs.existsSync(path.join(r1.backupDir, 'files/public/assets/js/v54/chat.js')) && r1.backupDir.startsWith(path.join(dataB, 'backups/modules/chat-' + CV + '-')));
  assert.deepEqual(L.check(B).errors, []);

  // --- modul có phần máy chủ thay đổi → cần khởi động lại
  fs.appendFileSync(path.join(A, 'server/chat.js'), '\n// bản vá máy chủ 5.4.2\n');
  L.bump(A, 'chat', CVn(2));
  const p2 = L.pack(A, 'chat');
  const r2 = L.install(B, p2.file, { dataDir: dataB });
  assert.deepEqual(r2.serverChanged, ['server/chat.js']); assert.equal(r2.restart, true);

  // --- quay lại 2 lần: 5.4.2 → 5.4.1 → 5.4.0
  const rb1 = L.rollback(B, 'chat', { dataDir: dataB });
  assert.equal(rb1.to, CVn(1)); assert.equal(rb1.restart, true);
  assert.equal(read(B, 'server/chat.js'), read(root, 'server/chat.js'));
  const rb2 = L.rollback(B, 'chat', { dataDir: dataB });
  assert.equal(rb2.to, CV); assert.equal(rb2.restart, false);
  assert.equal(read(B, 'public/assets/js/v54/chat.js'), oldChat);
  assert.equal(readRegistry(B).modules.find(m => m.id === 'chat').version, CV);
  assert.throws(() => L.rollback(B, 'chat', { dataDir: dataB }), /Không có bản sao lưu/);

  // --- gói hỏng / nguy hiểm đều bị chặn, không ghi gì
  const reg = readRegistry(B), chat = reg.modules.find(m => m.id === 'chat');
  const base = { ...chat, version: CVn(9) };
  const files = Object.fromEntries(moduleFiles(chat).map(p => [p, read(B, p)]));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-badpkg-'));
  const expectFail = (name, mod, f, re, o) => assert.throws(() => L.install(B, craft(path.join(tmp, name + '.zip'), mod, f, o), { dataDir: dataB }), re, name);
  expectFail('checksum', base, files, /Sai checksum/, { badSum: true });
  expectFail('mincore', { ...base, minCore: '9.0.0' }, files, /cần lõi ≥ 9\.0\.0/);
  expectFail('core', { ...reg.modules.find(m => m.id === 'core'), version: '9.9.9' }, {}, /Lõi \(core\) không cập nhật riêng/);
  expectFail('unknown', { ...base, id: 'la-hoac' }, files, /chưa có trong CRM/);
  expectFail('dotdot', { ...base, server: [...base.server, 'server/../.env'] }, { ...files, 'server/../.env': 'X=1' }, /không được phép|nguy hiểm/);
  expectFail('env', { ...base, server: [...base.server, '.env'] }, { ...files, '.env': 'X=1' }, /không được phép/);
  expectFail('data', { ...base, tests: [...base.tests, 'data/goku-crm.sqlite'] }, { ...files, 'data/goku-crm.sqlite': 'x' }, /không được phép/);
  expectFail('steal', { ...base, server: [...base.server, 'server/state.js'] }, { ...files, 'server/state.js': '// chiếm tệp của lõi' }, /thuộc 2 modul/);
  expectFail('extra', base, files, /không khai báo/, { extra: [{ name: 'files/server/evil.js', data: Buffer.from('x') }] });
  expectFail('stray', base, files, /tệp lạ/, { extra: [{ name: 'run.sh', data: Buffer.from('rm -rf /') }] });
  expectFail('slip', base, files, /nguy hiểm/, { extra: [{ name: 'files/../../../tmp/evil.js', data: Buffer.from('x') }] });
  expectFail('older', { ...base, version: '5.3.9' }, files, /cũ hơn/);
  // symlink ở đích → không ghi xuyên qua
  fs.rmSync(path.join(B, 'public/assets/js/v54/chat.js')); fs.symlinkSync('/etc/hostname', path.join(B, 'public/assets/js/v54/chat.js'));
  expectFail('symlink', base, { ...files, 'public/assets/js/v54/chat.js': 'x' }, /liên kết tượng trưng/);
  assert.equal(read(B, 'server/state.js'), read(root, 'server/state.js'));
  assert.equal(read(B, '.env'), envBefore);
  assert.equal(readRegistry(B).modules.find(m => m.id === 'chat').version, CV);

  // --- CLI: gói --all + install --dry-run --json
  const out = JSON.parse(execFileSync(process.execPath, ['scripts/modules.mjs', 'pack', '--all', '--json', '--root', A], { cwd: root, encoding: 'utf8' }).trim().split('\n').pop());
  assert.ok(out.length >= 20 && !out.some(x => x.id === 'core'));
  const cli = JSON.parse(execFileSync(process.execPath, ['scripts/modules.mjs', 'install', path.join(A, 'dist/modules/goku-module-tasks-5.4.0.zip'), '--dry-run', '--json', '--root', B, '--data-dir', dataB], { cwd: root, encoding: 'utf8' }).trim().split('\n').pop());
  assert.equal(cli.id, 'tasks'); assert.equal(cli.restart, false); assert.equal(cli.restartAction, 'none');
  for (const d of [A, B, tmp]) fs.rmSync(d, { recursive: true, force: true });
});

test('V5.4 modul: máy chủ nạp theo sổ đăng ký, ?v= theo modul, cài modul giao diện không cần khởi động lại', { skip: hasExpress ? false : 'thiếu express' }, async () => {
  const B = cloneRepo(), A = cloneRepo();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-mod54-data-'));
  const port = 35000 + Math.floor(Math.random() * 15000), base = `http://127.0.0.1:${port}`;
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: base, HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', PUSH_DRY_RUN: '1', SKIP_LEGACY_SCAN: '1', WEB_SETUP_TOKEN: '' };
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: B, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    let h; for (let i = 0; i < 100; i++) { try { h = await (await fetch(base + '/api/health')).json(); break; } catch { await sleep(100); } }
    assert.ok(h, err);
    const page = async () => { const html = await (await fetch(base + '/')).text(); return { html, list: JSON.parse(html.match(/window\.GOKU_MODULES=(\[[^\]]*\])/)[1]), v: JSON.parse(html.match(/window\.GOKU_ASSET_V=(\{[^}]*\})/)[1]) }; };
    const p0 = await page();
    assert.deepEqual(p0.list, JSON.parse(read(root, 'public/assets/js/manifest.json')), 'thứ tự nạp trên máy chủ = danh sách tĩnh');
    assert.ok(Object.values(p0.v).every(v => TOKEN_RE.test(v)));
    const chatV = p0.v['assets/js/v54/chat.js'], pmV = p0.v['assets/js/v54/projects.js'];
    assert.match(chatV, new RegExp('^' + CV.replace(/\./g, '\\.') + '-[0-9a-f]{10}$')); assert.notEqual(chatV, pmV);
    assert.ok(p0.html.includes(`assets/css/v54-chat.css?v=${chatV}`), 'CSS gắn mã của modul');
    assert.ok(p0.html.includes('assets/js/boot.js?v=' + h.build));
    // đúng mã modul → lưu đệm lâu; sai mã → luôn hỏi lại
    assert.match((await fetch(base + '/assets/css/v54-chat.css?v=' + chatV)).headers.get('cache-control'), /immutable/);
    assert.equal((await fetch(base + '/assets/css/v54-chat.css?v=' + pmV)).headers.get('cache-control'), 'no-cache');
    assert.equal((await fetch(base + '/api/modules')).status, 401, 'chỉ người đăng nhập (Admin)');
    const sw = await (await fetch(base + '/sw.js')).text();
    assert.ok(sw.includes("const ASSETS = 'goku-assets-v54'") && sw.includes(`const VERSION = '${h.build}'`));

    // Admin xem danh sách modul
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: B, env, stdio: 'pipe' });
    const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'Password!123456' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const mods = await (await fetch(base + '/api/modules', { headers: { Cookie: cookie } })).json();
    assert.equal(mods.ok, true); assert.equal(mods.core, JSON.parse(fs.readFileSync(path.join(B, 'modules/registry.json'), 'utf8')).modules.find(m => m.id === 'core').version);
    const mc = mods.modules.find(m => m.id === 'chat');
    assert.equal(mc.hasServer, true); assert.equal(mc.js, 5); assert.equal(mc.token, chatV);
    assert.equal(mods.modules.find(m => m.id === 'tasks').hasServer, false);

    // Cài bản mới modul Trò chuyện (chỉ giao diện) TRONG LÚC máy chủ đang chạy → không khởi động lại
    fs.appendFileSync(path.join(A, 'public/assets/js/v54/chat.js'), '\n/* 5.4.1 */\n');
    L.bump(A, 'chat', CVn(1));
    const r = L.install(B, L.pack(A, 'chat').file, { dataDir });
    assert.equal(r.restart, false);
    await sleep(1700);
    const p1 = await page(), h1 = await (await fetch(base + '/api/health')).json();
    assert.match(p1.v['assets/js/v54/chat.js'], new RegExp('^' + CVn(1).replace(/\./g, '\\.') + '-'));
    assert.notEqual(p1.v['assets/js/v49/chat.js'], chatV, 'mọi tệp của modul đổi mã');
    assert.equal(p1.v['assets/js/v54/projects.js'], pmV, 'modul khác giữ nguyên mã → trình duyệt không tải lại');
    assert.equal(p1.v['assets/js/modules/01-core.js'], p0.v['assets/js/modules/01-core.js']);
    assert.notEqual(h1.build, h.build, 'mã bản dựng đổi → giao diện báo "Có bản cập nhật"');
    assert.ok((await (await fetch(base + '/assets/js/v54/chat.js?v=' + p1.v['assets/js/v54/chat.js'], { headers: { Cookie: cookie } })).text()).includes('/* 5.4.1 */'));
    assert.equal(child.exitCode, null, 'máy chủ vẫn chạy');

    // Sổ đăng ký hỏng → dùng danh sách tĩnh trong index.html (không sập)
    fs.writeFileSync(path.join(B, 'modules/registry.json'), '{ hỏng');
    await sleep(1700);
    const p2 = await (await fetch(base + '/')).text();
    assert.ok(p2.includes('window.GOKU_MODULES=["assets/js/modules/01-core.js"') && !p2.includes('GOKU_ASSET_V'));
  } finally { child.kill(); for (const d of [A, B, dataDir]) fs.rmSync(d, { recursive: true, force: true }); }
});
