// V5.17 · Project Manager: cột PM + nhân sự triển khai ở hạng mục, feedback báo nhân sự triển khai, xếp dữ liệu cũ, sửa nhanh tên;
// font Be Vietnam Pro toàn CRM. Dữ liệu thử là dữ liệu giả.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-pmx517-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', PMX_SCHEDULER: '0' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const vnDay = (o = 0) => new Date(Date.now() + 7 * 3600e3 + o * 86400e3).toISOString().slice(0, 10);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

test('V5.17 Project Manager: PM hạng mục / nhân sự triển khai, feedback báo nhân sự triển khai, xếp dữ liệu cũ, sửa nhanh tên', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 250; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, r.text); return String(r.data.user.id); };
    const id = { acc: await mk('acc.pm', 'Acc PM', 'account_staff'), acc2: await mk('acc.hai', 'Acc Hai', 'account_staff'), art: await mk('art.mot', 'Artist Một', 'production'), art2: await mk('art.hai', 'Artist Hai', 'production') };
    const C = { acc: await login('acc.pm'), acc2: await login('acc.hai'), art: await login('art.mot'), art2: await login('art.hai') };
    const B = async (pid, c = admin) => { const r = await req('/api/pmx/projects/' + pid + '/board', { cookie: c }); assert.equal(r.status, 200, r.text); return r.data; };
    const tasks = async () => ((await req('/api/state', { cookie: admin })).data.data.tasks || []);
    const delOf = (b, did) => b.modules.flatMap(m => m.deliverables).find(d => d.id === did);
    const ids = l => l.map(u => u.id).sort();

    let r = await req('/api/pmx/projects', { method: 'POST', cookie: C.acc, body: { name: 'Dự án thử Gamma' } }); const pid = r.data.id;
    r = await req('/api/pmx/modules', { method: 'POST', cookie: C.acc, body: { projectId: pid, name: 'Ảnh đơn' } }); const mid = r.data.id;
    r = await req('/api/pmx/deliverables', { method: 'POST', cookie: C.acc, body: { moduleId: mid, name: 'Cam 1' } }); const d1 = r.data.id;

    // ---- 2 nhóm người ở hạng mục: PM và nhân sự triển khai; chỉ PM trở lên được gán
    assert.equal((await req('/api/pmx/deliverables/' + d1 + '/staff', { method: 'PUT', cookie: C.art, body: { userIds: [id.art] } })).status, 403);
    assert.equal((await req('/api/pmx/deliverables/' + d1 + '/members', { method: 'PUT', cookie: C.acc, body: { userIds: [id.acc2] } })).status, 200);
    assert.equal((await req('/api/pmx/deliverables/' + d1 + '/staff', { method: 'PUT', cookie: C.acc, body: { userIds: [id.art, id.art2] } })).status, 200);
    let b = await B(pid, C.acc), d = delOf(b, d1);
    assert.deepEqual(ids(d.members), [id.acc2]); assert.deepEqual(ids(d.staff), [id.art, id.art2].sort());
    assert.equal((await req('/api/pmx/projects', { cookie: C.art2 })).data.projects.length, 1, 'nhân sự triển khai thấy dự án');
    assert.equal((await req('/api/pmx/projects', { cookie: C.acc2 })).data.projects.length, 1, 'PM hạng mục thấy dự án');
    // một người chỉ ở một nhóm: thêm art2 làm PM → rời nhóm nhân sự; lưu lại nhóm PM không xoá nhóm nhân sự
    await req('/api/pmx/deliverables/' + d1 + '/members', { method: 'PUT', cookie: C.acc, body: { userIds: [id.acc2, id.art2] } });
    d = delOf(await B(pid, C.acc), d1); assert.deepEqual(ids(d.members), [id.acc2, id.art2].sort()); assert.deepEqual(ids(d.staff), [id.art]);
    await req('/api/pmx/deliverables/' + d1 + '/members', { method: 'PUT', cookie: C.acc, body: { userIds: [id.acc2] } });
    d = delOf(await B(pid, C.acc), d1); assert.deepEqual(ids(d.members), [id.acc2]); assert.deepEqual(ids(d.staff), [id.art]);

    // ---- feedback → việc cho NHÂN SỰ TRIỂN KHAI (không phải PM hạng mục)
    r = await req('/api/pmx/deliverables/' + d1 + '/nodes', { method: 'POST', cookie: C.acc, body: { kind: 'feedback', content: 'Chỉnh góc máy' } }); assert.equal(r.status, 200, r.text);
    await sleep(250); let t = (await tasks()).find(x => x.autoKey === 'pmx-fb-' + r.data.id);
    assert.deepEqual(t.owners, ['Artist Một'], 'chỉ nhân sự triển khai nhận việc');
    // nhân sự triển khai bấm Đã xử lý được
    assert.equal((await req('/api/pmx/nodes/' + r.data.id + '/resolve', { method: 'POST', cookie: C.art, body: {} })).status, 200);
    // chưa có nhân sự triển khai → PM hạng mục nhận
    r = await req('/api/pmx/deliverables', { method: 'POST', cookie: C.acc, body: { moduleId: mid, name: 'Cam 2' } }); const d2 = r.data.id;
    await req('/api/pmx/deliverables/' + d2 + '/members', { method: 'PUT', cookie: C.acc, body: { userIds: [id.acc2] } });
    r = await req('/api/pmx/deliverables/' + d2 + '/nodes', { method: 'POST', cookie: C.acc, body: { kind: 'feedback', content: 'Thiếu logo' } });
    await sleep(250); assert.deepEqual((await tasks()).find(x => x.autoKey === 'pmx-fb-' + r.data.id).owners, ['Acc Hai']);
    // phân tích tiến độ + xuất: tách PM / nhân sự triển khai
    r = await req('/api/pmx/export?format=xml&project=' + pid, { cookie: C.acc });
    assert.match(r.text, /<deliverable>.*<deliverable>Cam 1<\/deliverable>.*<pms>Acc Hai<\/pms><members>Artist Một<\/members>/);

    // ---- nhân bản giữ nguyên nhóm
    r = await req('/api/pmx/deliverables/' + d1 + '/copy', { method: 'POST', cookie: C.acc }); assert.equal(r.status, 200, r.text);
    d = delOf(await B(pid, C.acc), r.data.id); assert.deepEqual(ids(d.members), [id.acc2]); assert.deepEqual(ids(d.staff), [id.art]);

    // ---- sửa nhanh tên: chỉ gửi name
    assert.equal((await req('/api/pmx/projects/' + pid, { method: 'PATCH', cookie: C.acc, body: { name: 'Dự án thử Gamma 2' } })).status, 200);
    assert.equal((await req('/api/pmx/modules/' + mid, { method: 'PATCH', cookie: C.acc, body: { name: 'Ảnh đơn diễn hoạ' } })).status, 200);
    assert.equal((await req('/api/pmx/deliverables/' + d1, { method: 'PATCH', cookie: C.acc, body: { name: 'Cam 01' } })).status, 200);
    assert.equal((await req('/api/pmx/deliverables/' + d1, { method: 'PATCH', cookie: C.art, body: { name: 'X' } })).status, 403);
    b = await B(pid, C.acc); assert.equal(b.project.name, 'Dự án thử Gamma 2'); assert.equal(b.modules.find(m => m.id === mid).name, 'Ảnh đơn diễn hoạ'); assert.equal(delOf(b, d1).name, 'Cam 01');
    assert.deepEqual(b.project.pmIds, [id.acc], 'đổi tên không làm mất PM');

    // ---- dữ liệu trước V5.17 (role NULL): quyền PM trở lên → cột PM, còn lại → nhân sự triển khai
    child.kill('SIGTERM'); await sleep(400);
    const { DatabaseSync } = await import('node:sqlite');
    const dbf = fs.readdirSync(dataDir).find(f => /\.(sqlite|db)$/.test(f)); assert.ok(dbf, 'có tệp CSDL');
    const db = new DatabaseSync(path.join(dataDir, dbf)); db.exec('UPDATE pmx_deliverable_members SET role = NULL'); db.close();
    const child2 = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      for (let i = 0; i < 250; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
      const c2 = await login('acc.pm');
      d = delOf(await B(pid, c2), d1); assert.deepEqual(ids(d.members), [id.acc2], 'Account → PM'); assert.deepEqual(ids(d.staff), [id.art], 'Sản xuất → nhân sự triển khai');
    } finally { child2.kill('SIGTERM'); }
  } finally { child.kill('SIGTERM'); await sleep(150); fs.rmSync(dataDir, { recursive: true, force: true }); }
});

test('V5.17 font Be Vietnam Pro: tệp font nằm trong modul Quản trị, có bí danh Open Sans, không tải font từ ngoài', () => {
  const css = fs.readFileSync(path.join(root, 'public/assets/css/v517-font.css'), 'utf8');
  const files = [...css.matchAll(/url\(fonts\/([\w.-]+\.woff2)\)/g)].map(m => m[1]);
  assert.equal(new Set(files).size, 10, '5 độ đậm × (latin + tiếng Việt)');
  for (const f of new Set(files)) { const b = fs.readFileSync(path.join(root, 'public/assets/css/fonts', f)); assert.equal(b.subarray(0, 4).toString('latin1'), 'wOF2', f); }
  assert.match(css, /font-family:'Be Vietnam Pro'/); assert.match(css, /font-family:'Open Sans'/); assert.match(css, /body\{font-family:'Be Vietnam Pro'/); assert.match(css, /U\+1EA0-1EF9/);
  assert.doesNotMatch(css, /https?:\/\//);
  const reg = JSON.parse(fs.readFileSync(path.join(root, 'modules/registry.json'), 'utf8')), adminMod = reg.modules.find(m => m.id === 'admin');
  assert.ok(adminMod.client.css.some(c => c.path === 'public/assets/css/v517-font.css'));
  for (const f of new Set(files)) assert.ok(adminMod.client.files.includes('public/assets/css/fonts/' + f), f);
  assert.ok(fs.existsSync(path.join(root, 'public/assets/css/fonts/BeVietnamPro-OFL.txt')), 'kèm giấy phép OFL');
  assert.match(fs.readFileSync(path.join(root, 'public/index.html'), 'utf8'), /assets\/css\/v517-font\.css/);
});
