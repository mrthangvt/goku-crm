// V3.7 · Phân quyền dữ liệu theo người / phòng / toàn bộ (kiểm tra ở máy chủ)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v38-pm-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '' };
const expressInstalled = fs.existsSync(path.join(root, 'node_modules/express/index.js'));

async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, headers: r.headers, data: await r.text().then(t => { try { return JSON.parse(t); } catch { return t; } }) };
}

test('V3.8 duyệt chỉnh sửa Lead & quản lý dự án', { skip: expressInstalled ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role, extra = {}) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456', ...extra } }); assert.equal(r.status, 200, JSON.stringify(r.data)); };
    await mk('sales.a', 'Sales A', 'sales', { team: 'KD1' });
    await mk('tp.kd1', 'TP KD1', 'sales_lead', { team: 'KD1' });
    await mk('mkt.a', 'Mkt A', 'mkt_staff');
    await mk('acc.a', 'Account A', 'account_staff');
    await mk('prod.a', 'Dựng 3D A', 'production', { level: 'Junior', prodTeam: '3D' });
    await mk('prod.b', 'Dựng 3D B', 'production');
    await mk('lead.sx', 'Lead SX', 'production_lead');
    const sa = await login('sales.a'), tp = await login('tp.kd1'), mkc = await login('mkt.a'), ac = await login('acc.a'), pa = await login('prod.a'), pb = await login('prod.b'), lsx = await login('lead.sx');
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const st = async c => (await req('/api/state', { cookie: c })).data.data;

    // ---- Lead: MKT tạo & giao cho Sales A; Sales A tự tạo 1 Lead
    let r = await ops(mkc, [{ key: 'leads', type: 'items', upserts: [{ id: 1, name: 'Ecopark Thanh Hóa', phone: '0983', sales: 'Sales A', status: 'Mới', note: [] }], deletes: [] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    r = await ops(sa, [{ key: 'leads', type: 'items', upserts: [{ id: 2, name: 'Lead của A', sales: 'Sales A', createdBy: 'Sales A' }], deletes: [] }]);
    assert.equal(r.status, 200);
    let l1 = (await st(sa)).leads.find(l => l.id === 1);
    // chăm sóc được: trạng thái, ghi chú
    r = await ops(sa, [{ key: 'leads', type: 'items', upserts: [{ ...l1, status: 'Đang liên hệ', bucket: 'Tiềm năng', note: [{ text: 'gọi lại' }] }], deletes: [] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    l1 = (await st(sa)).leads.find(l => l.id === 1);
    // sửa số điện thoại / xoá → bị chặn
    r = await ops(sa, [{ key: 'leads', type: 'items', upserts: [{ ...l1, phone: '0999' }], deletes: [] }]);
    assert.equal(r.status, 400); assert.match(r.data.error, /cần quản lý duyệt/);
    assert.equal((await ops(sa, [{ key: 'leads', type: 'items', upserts: [], deletes: ['1'] }])).status, 400);
    // Lead tự tạo: sửa / xoá tự do
    const l2 = (await st(sa)).leads.find(l => l.id === 2);
    assert.equal((await ops(sa, [{ key: 'leads', type: 'items', upserts: [{ ...l2, phone: '0111' }], deletes: [] }])).status, 200);
    // Gửi yêu cầu → Sales không tự duyệt; Trưởng phòng duyệt → áp dụng
    r = await req('/api/requests', { method: 'POST', cookie: sa, body: { recordId: 1, action: 'update', changes: { phone: '0999', status: 'x' }, reason: 'Khách đổi số' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const reqId = r.data.id;
    assert.equal((await req('/api/requests', { cookie: sa })).data.toApprove.length, 0);
    assert.equal((await req(`/api/requests/${reqId}/decide`, { method: 'POST', cookie: sa, body: { approve: true } })).status, 400);
    const list = (await req('/api/requests', { cookie: tp })).data;
    assert.equal(list.toApprove.length, 1); assert.deepEqual(list.toApprove[0].changes, { phone: '0999' }, 'chỉ trường cần duyệt');
    r = await req(`/api/requests/${reqId}/decide`, { method: 'POST', cookie: tp, body: { approve: true } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    l1 = (await st(sa)).leads.find(l => l.id === 1);
    assert.equal(l1.phone, '0999'); assert.match(l1.note.at(-1).text, /Đã duyệt/);
    // yêu cầu xoá → Admin duyệt
    r = await req('/api/requests', { method: 'POST', cookie: sa, body: { recordId: 1, action: 'delete', reason: 'trùng' } });
    assert.equal((await req(`/api/requests/${r.data.id}/decide`, { method: 'POST', cookie: admin, body: { approve: true } })).status, 200);
    assert.ok(!(await st(admin)).leads.some(l => l.id === 1));
    // Admin cho Sales sửa tự do
    assert.equal((await ops(admin, [{ key: 'dataScopes', type: 'set', value: { matrix: {}, editPolicy: { sales: 'free' } } }])).status, 200);

    // ---- Quản lý dự án
    r = await ops(admin, [{ key: 'deals', type: 'set', value: [{ id: 50, name: 'Ecopark – 3D + Tour', customer: 'Ecopark', sales: 'Sales A', account: 'Account A', status: 'Brief', price: 100, service: '3D, Tour 360' }] }]);
    r = await ops(admin, [{ key: 'deals', type: 'set', value: [{ id: 50, name: 'Ecopark – 3D + Tour', customer: 'Ecopark', sales: 'Sales A', account: 'Account A', status: 'Chốt', price: 100, service: '3D, Tour 360' }] }]);
    assert.equal(r.status, 200);
    let p = (await st(ac)).projects.find(x => x.dealId === 50);
    assert.ok(p, 'Account A (PM) thấy dự án tự tạo khi chốt'); assert.equal(p.stage, 'Not Started'); assert.equal(p.pm, 'Account A');
    assert.deepEqual(p.services, ['3D', 'Tour 360']);
    assert.equal((await st(pa)).projects.length, 0, 'nhân viên sản xuất chưa tham gia → không thấy');
    // Sales xem được dự án của cơ hội mình nhưng không sửa
    assert.ok((await st(sa)).projects.some(x => x.id === p.id));
    assert.equal((await ops(sa, [{ key: 'projects', type: 'items', upserts: [{ ...p, priority: 'Urgent' }], deletes: [] }])).status, 400);
    // PM chuyển giai đoạn khi thiếu thông tin → báo thiếu
    r = await ops(ac, [{ key: 'projects', type: 'items', upserts: [{ ...p, stage: 'In Progress' }], deletes: [] }]);
    assert.equal(r.status, 400); assert.match(r.data.error, /Lead sản xuất.*Nhân sự tham gia.*Epic/);
    // PM bổ sung thành viên, Epic, Sprint
    p = { ...p, productionLead: 'Lead SX', members: ['Dựng 3D A'], drive: 'https://drive', actualStart: '2026-10-18', deadline: '2026-11-30' };
    assert.equal((await ops(ac, [{ key: 'projects', type: 'items', upserts: [p], deletes: [] }])).status, 200);
    assert.equal((await ops(ac, [{ key: 'pmSprints', type: 'items', upserts: [{ id: 's1', name: 'Sprint 10/2026', start: '2026-10-13', end: '2026-10-26', status: 'Active' }], deletes: [] }])).status, 200);
    assert.equal((await ops(pa, [{ key: 'pmSprints', type: 'items', upserts: [{ id: 's2', name: 'x' }], deletes: [] }])).status, 400, 'nhân viên không tạo Sprint');
    assert.equal((await ops(ac, [{ key: 'pmEpics', type: 'items', upserts: [{ id: 'e1', projectId: p.id, name: 'Dựng 3D phối cảnh', status: 'In Progress' }], deletes: [] }])).status, 200);
    assert.equal((await ops(pa, [{ key: 'pmEpics', type: 'items', upserts: [{ id: 'e2', projectId: p.id, name: 'x' }], deletes: [] }])).status, 400);
    r = await ops(ac, [{ key: 'projects', type: 'items', upserts: [{ ...p, stage: 'In Progress' }], deletes: [] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    // Thành viên thấy dự án, Epic; người ngoài không thấy
    let vpa = await st(pa);
    assert.ok(vpa.projects.some(x => x.id === p.id)); assert.equal(vpa.pmEpics.length, 1);
    assert.equal((await st(pb)).projects.length, 0); assert.equal((await st(pb)).pmEpics.length, 0);
    // PM giao task; thành viên chỉ đổi trạng thái/kết quả; điều kiện chuyển trạng thái
    const t = { id: 't1', projectId: p.id, epicId: 'e1', task: 'Dựng 5 góc phối cảnh', tag: 'Task', team: ['3D'], point: 8, priority: 'Cao', sprintId: 's1', assignee: 'Dựng 3D A', status: 'Backlog', deadline: '2026-10-25' };
    assert.equal((await ops(ac, [{ key: 'pmTasks', type: 'items', upserts: [t], deletes: [] }])).status, 200);
    assert.equal((await st(pb)).pmTasks.length, 0);
    vpa = await st(pa); let tt = vpa.pmTasks[0];
    assert.equal((await ops(pa, [{ key: 'pmTasks', type: 'items', upserts: [{ ...tt, point: 20 }], deletes: [] }])).status, 400, 'không tự sửa điểm');
    r = await ops(pa, [{ key: 'pmTasks', type: 'items', upserts: [{ ...tt, status: 'Done' }], deletes: [] }]);
    assert.equal(r.status, 400); assert.match(r.data.error, /Kết quả/);
    r = await ops(pa, [{ key: 'pmTasks', type: 'items', upserts: [{ ...tt, status: 'In Progress' }], deletes: [] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    tt = (await st(pa)).pmTasks[0]; assert.ok(tt.actualStart, 'tự ghi ngày bắt đầu');
    r = await ops(pa, [{ key: 'pmTasks', type: 'items', upserts: [{ ...tt, status: 'Done', result: 'Đã bàn giao 5 góc' }], deletes: [] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok((await st(pa)).pmTasks[0].actualFinish);
    assert.equal((await ops(pa, [{ key: 'pmTasks', type: 'items', upserts: [], deletes: ['t1'] }])).status, 400, 'nhân viên không xoá task');
    // thành viên tự tạo task cho mình được, giao cho người khác thì không
    assert.equal((await ops(pa, [{ key: 'pmTasks', type: 'items', upserts: [{ id: 't2', projectId: p.id, task: 'Tự ghi', assignee: 'Dựng 3D A', status: 'Backlog' }], deletes: [] }])).status, 200);
    assert.equal((await ops(pa, [{ key: 'pmTasks', type: 'items', upserts: [{ id: 't3', projectId: p.id, task: 'Giao B', assignee: 'Dựng 3D B', status: 'Backlog' }], deletes: [] }])).status, 400);
    // Lead sản xuất (trưởng phòng SX) quản lý được
    assert.equal((await ops(lsx, [{ key: 'pmTasks', type: 'items', upserts: [{ id: 't4', projectId: p.id, task: 'QC', assignee: 'Dựng 3D B', status: 'Backlog' }], deletes: [] }])).status, 200);
    assert.equal((await st(pb)).pmTasks.map(x => x.id).join(), 't4', 'B thấy task được giao');
    // meta
    const m = (await req('/api/pm/meta', { cookie: pa })).data;
    assert.equal(m.LEVEL_BASELINE.Junior, 25); assert.ok(m.TASK_RULES.Backlog.length);
    assert.equal((await req('/api/users', { cookie: pa })).data.users.find(u => u.name === 'Dựng 3D A').level, 'Junior');
  } finally {
    child.kill('SIGTERM');
    await new Promise(r => { child.once('exit', r); setTimeout(r, 2000); });
    fs.rmSync(dataDir, { recursive: true, force: true });
    if (err) process.stderr.write(err.slice(0, 2500));
  }
});
