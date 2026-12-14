// V4.4 · Công trình trọng điểm, khu công nghiệp, ❤ Tiềm năng, giao tìm hiểu sâu
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v44-'));
const port = 35000 + Math.floor(Math.random() * 15000), mport = port + 1;
const baseUrl = `http://127.0.0.1:${port}`, mock = `http://127.0.0.1:${mport}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', HUNTER_ALLOW_PRIVATE_URLS: '1',
  ANTHROPIC_API_KEY: 'sk-ant-test-key-0000000000000000', ANTHROPIC_BASE_URL: mock, OPENAI_API_KEY: 'sk-test-openai-000000000000000000', OPENAI_BASE_URL: mock, AI_MONTHLY_BUDGET_USD: '50' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

test('V4.4 nhóm dự án, ❤ Tiềm năng & giao tìm hiểu', { skip: ok ? false : 'thiếu express' }, async () => {
  const m = spawn(process.execPath, ['test/fixtures/ai-mock.mjs', String(mport)], { cwd: root, stdio: 'ignore' });
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    await mk('mkt.lead', 'MKT Lead', 'mkt_lead'); const idA = await mk('mkt.a', 'MKT A', 'mkt_staff'); const idS = await mk('sales.a', 'Sales A', 'sales'); await mk('sales.b', 'Sales B', 'sales'); await mk('ketoan', 'Kế toán', 'accountant');
    const lead = await login('mkt.lead'), a = await login('mkt.a'), sa = await login('sales.a'), sb = await login('sales.b'), kt = await login('ketoan');
    const run = async (c, body) => { const r = await req('/api/hunter/run', { method: 'POST', cookie: c, body }); assert.equal(r.status, 200, r.text); for (let i = 0; i < 400; i++) { const x = await req('/api/hunter/runs/' + r.data.runId, { cookie: c }); if (x.data.run.status !== 'running') return x.data.run; await sleep(100); } throw new Error('timeout'); };

    // ---- 3 nhóm: BĐS, công trình trọng điểm, khu công nghiệp
    let x = await run(a, { kind: 'projects', provider: 'claude' }); assert.equal(x.status, 'done', x.error);
    x = await run(a, { kind: 'keyworks', provider: 'claude' }); assert.equal(x.status, 'done', x.error); assert.equal(x.added, 1);
    x = await run(a, { kind: 'industrial', provider: 'openai' }); assert.equal(x.status, 'done', x.error); assert.equal(x.added, 1);
    let all = (await req('/api/hunter/projects', { cookie: sa })).data.items;
    const road = all.find(p => /Cao tốc/.test(p.name)), kcn = all.find(p => /KCN/.test(p.name)), kdt = all.find(p => /Sông Xanh/.test(p.name));
    assert.equal(road.category, 'trongdiem'); assert.equal(road.contractor, 'Liên danh Xây dựng Mẫu Thử'); assert.match(road.capital, /18\.000/);
    assert.equal(kcn.category, 'kcn', 'không có category vẫn gán theo loại quét'); assert.equal(kdt.category, 'bds');
    assert.equal((await req('/api/hunter/projects?category=kcn', { cookie: sa })).data.items.length, 1);
    assert.equal((await req('/api/hunter/run', { method: 'POST', cookie: a, body: { kind: 'xyz' } })).status, 400);

    // ---- ❤ Tiềm năng
    assert.equal((await req('/api/hunter/projects/' + road.id, { method: 'PATCH', cookie: sa, body: { potential: true } })).status, 403, 'Sales chỉ xem');
    assert.equal((await req('/api/hunter/projects/' + road.id, { method: 'PATCH', cookie: kt, body: { potential: true } })).status, 403);
    assert.equal((await req('/api/hunter/projects/' + road.id, { method: 'PATCH', cookie: a, body: { potential: true } })).status, 200);
    const dev = (await req('/api/hunter/developers', { cookie: a })).data.items[0];
    assert.equal((await req('/api/hunter/developers/' + dev.id, { method: 'PATCH', cookie: a, body: { potential: true } })).status, 200);
    let bd = (await req('/api/hunter/board', { cookie: sa })).data;
    assert.equal(bd.potential.length, 1); assert.equal(bd.potential[0].potential_by, 'MKT A'); assert.equal(bd.potentialDevs.length, 1);
    assert.equal((await req('/api/hunter/projects?potential=1', { cookie: sa })).data.items.length, 1);
    // bảng tin ngày cũ vẫn giữ mục tiềm năng
    assert.equal((await req('/api/hunter/board?day=2020-01-01', { cookie: sa })).data.potential.length, 1);
    await req('/api/hunter/developers/' + dev.id, { method: 'PATCH', cookie: a, body: { potential: false } });
    assert.equal((await req('/api/hunter/board', { cookie: sa })).data.potentialDevs.length, 0);
    let csv = await req('/api/hunter/export/projects?potential=1', { cookie: sa }); assert.match(csv.text, /Cao tốc/); assert.doesNotMatch(csv.text, /Sông Xanh/);

    // ---- giao tìm hiểu sâu
    assert.equal((await req('/api/hunter/assignees', { cookie: a })).status, 403, 'chỉ người có quyền duyệt');
    const us = (await req('/api/hunter/assignees', { cookie: lead })).data.users;
    assert.ok(us.some(u => u.id === idS) && us.some(u => u.id === idA) && !us.some(u => u.role === 'accountant'));
    assert.equal((await req('/api/hunter/projects/' + kcn.id + '/assign', { method: 'POST', cookie: a, body: { userId: idS } })).status, 403);
    let r = await req('/api/hunter/projects/' + kcn.id + '/assign', { method: 'POST', cookie: lead, body: { userId: idS, due: '2026-12-01', target: 'developer', note: 'Tìm phòng truyền thông nhà đầu tư' } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.task.key, 'tasks');
    await sleep(150);
    let task = (await req('/api/state', { cookie: sa })).data.data.tasks.find(t => t.id === r.data.task.id);
    assert.ok(task, 'Sales A thấy việc được giao'); assert.match(task.text, /chủ đầu tư Công ty Hạ tầng KCN Mẫu Thử/); assert.match(task.notes, /Tìm phòng truyền thông/); assert.match(task.notes, /Việc cần làm/); assert.equal(task.due, '2026-12-01T17:00');
    assert.ok(!(await req('/api/state', { cookie: sb })).data.data.tasks?.some(t => t.id === r.data.task.id), 'Sales B không thấy việc của A');
    r = await req('/api/hunter/projects/' + road.id + '/assign', { method: 'POST', cookie: lead, body: { userId: idA } });
    assert.equal(r.data.task.key, 'mktTasks');
    await sleep(150);
    const mt = (await req('/api/state', { cookie: a })).data.data.mktTasks.find(t => t.id === r.data.task.id);
    assert.ok(mt); assert.equal(mt.ownerId, idA); assert.equal(mt.channel, 'Nghiên cứu thị trường'); assert.match(mt.title, /công trình trọng điểm Cao tốc/);
    all = (await req('/api/hunter/projects?potential=1', { cookie: lead })).data.items;
    assert.equal(all.length, 2, 'giao tìm hiểu tự đánh dấu Tiềm năng');
    assert.equal(all.find(p => p.id === kcn.id).research.name, 'Sales A'); assert.equal(all.find(p => p.id === kcn.id).status, 'following');

    // ---- người được giao ghi kết quả
    let mine = (await req('/api/hunter/research/mine', { cookie: sa })).data;
    assert.equal(mine.projects.length, 1); assert.equal(mine.projects[0].id, kcn.id);
    assert.equal((await req('/api/hunter/research/mine', { cookie: sb })).data.projects.length, 0);
    assert.equal((await req('/api/hunter/projects/' + kcn.id, { method: 'PATCH', cookie: sb, body: { finding: 'chen' } })).status, 403, 'không phải người được giao');
    assert.equal((await req('/api/hunter/projects/' + kcn.id, { method: 'PATCH', cookie: sa, body: { finding: 'Đã gặp trưởng phòng truyền thông, cần phim xúc tiến đầu tư tháng 12.', done: true } })).status, 200);
    // Account / người không có quyền bảng tin vẫn ghi được việc của mình
    await req('/api/hunter/config', { method: 'PUT', cookie: admin, body: { access: { [idS]: { board: false } } } });
    assert.equal((await req('/api/hunter/board', { cookie: sa })).status, 403);
    assert.equal((await req('/api/hunter/projects/' + kcn.id, { method: 'PATCH', cookie: sa, body: { finding: 'Bổ sung: hẹn gửi báo giá.' } })).status, 200);
    assert.equal((await req('/api/hunter/projects/' + kcn.id, { method: 'PATCH', cookie: sa, body: { potential: false } })).status, 403);
    const rs = (await req('/api/hunter/projects?potential=1', { cookie: lead })).data.items.find(p => p.id === kcn.id).research;
    assert.equal(rs.findings.length, 2); assert.ok(rs.doneAt); assert.equal(rs.findings[0].by, 'Sales A');
    // ---- cấu hình nhóm quét hằng ngày
    r = await req('/api/hunter/config', { method: 'PUT', cookie: admin, body: { dailyCats: ['kcn', 'xx'] } });
    assert.deepEqual(r.data.conf.dailyCats, ['kcn']);
    x = await run(admin, { kind: 'daily' }); assert.equal(x.status, 'done', x.error);
  } finally { child.kill(); m.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
