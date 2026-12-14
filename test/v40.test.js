// V4.0 · Phân quyền chi tiết theo nhân viên, "chỉ xem", hộp thông báo trong CRM
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v40-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js')) && fs.existsSync(path.join(root, 'node_modules/web-push'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, headers: r.headers, data: await r.text().then(t => { try { return JSON.parse(t); } catch { return t; } }) };
}

test('V4.0 phân quyền theo nhân viên · chỉ xem · hộp thông báo', { skip: ok ? false : 'thiếu express/web-push' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const ids = {};
    const mk = async (username, name, role, extra = {}) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456', ...extra } }); assert.equal(r.status, 200, JSON.stringify(r.data)); ids[username] = r.data.user.id; };
    await mk('sales.a', 'Sales A', 'sales', { team: 'KD1' });
    await mk('sales.b', 'Sales B', 'sales', { team: 'KD1' });
    await mk('tp.kd1', 'TP KD1', 'sales_lead', { team: 'KD1' });
    await mk('mkt.a', 'Mkt A', 'mkt_staff');
    const sa = await login('sales.a'), sb = await login('sales.b'), tp = await login('tp.kd1'), mkc = await login('mkt.a');
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const st = async c => (await req('/api/state', { cookie: c })).data;

    // dữ liệu: 2 Lead (A, B), 1 cơ hội của B
    assert.equal((await ops(admin, [{ key: 'leads', type: 'items', upserts: [{ id: 1, name: 'Lead A', sales: 'Sales A', status: 'Mới' }, { id: 2, name: 'Lead B', sales: 'Sales B', status: 'Mới' }], deletes: [] }, { key: 'deals', type: 'items', upserts: [{ id: 10, name: 'Deal B', sales: 'Sales B', status: 'Brief' }], deletes: [] }])).status, 200);
    assert.deepEqual((await st(sa)).data.leads.map(l => l.id), [1], 'mặc định Sales chỉ thấy của mình');

    // ---- Theo nhân viên: Sales A xem Cả phòng Lead, Cơ hội Cả phòng nhưng chỉ xem; Sales B: Lead tự sửa (không cần duyệt)
    const ds = { matrix: {}, users: { [ids['sales.a']]: { leads: 'team', deals: 'team', readonly: { deals: true } }, [ids['sales.b']]: { editPolicy: 'free' } } };
    assert.equal((await ops(sa, [{ key: 'dataScopes', type: 'set', value: ds }])).status, 400, 'nhân viên không tự sửa phân quyền');
    assert.equal((await ops(admin, [{ key: 'dataScopes', type: 'set', value: ds }])).status, 200);
    let s = await st(sa);
    assert.deepEqual(s.data.leads.map(l => l.id).sort(), [1, 2]);
    assert.deepEqual(s.data.deals.map(d => d.id), [10]);
    assert.equal(s.scope.levels.leads, 'team'); assert.equal(s.scope.readonly.deals, true); assert.equal(s.scope.readonly.leads, false);
    assert.deepEqual(Object.keys(s.data.dataScopes.users), [String(ids['sales.a'])], 'không lộ phân quyền riêng của người khác');
    // chỉ xem: không sửa / thêm / xoá; gửi lại nguyên bản thì được
    const d10 = s.data.deals[0];
    let r = await ops(sa, [{ key: 'deals', type: 'items', upserts: [{ ...d10, status: 'Chốt' }], deletes: [] }]);
    assert.equal(r.status, 400); assert.match(r.data.error, /chỉ được XEM/);
    assert.equal((await ops(sa, [{ key: 'deals', type: 'items', upserts: [{ id: 11, name: 'Mới', sales: 'Sales A' }], deletes: [] }])).status, 400);
    assert.equal((await ops(sa, [{ key: 'deals', type: 'items', upserts: [], deletes: ['10'] }])).status, 400);
    assert.equal((await ops(sa, [{ key: 'deals', type: 'items', upserts: [d10], deletes: [] }])).status, 200, 'không đổi gì → không báo lỗi');
    assert.equal((await st(admin)).data.deals.find(d => d.id === 10).status, 'Brief');
    // Sales B vẫn mặc định "của mình"
    assert.deepEqual((await st(sb)).data.leads.map(l => l.id), [2]);
    // editPolicy riêng: B tự sửa Lead do người khác (admin) giao → được; A vẫn cần duyệt
    const l2 = (await st(sb)).data.leads[0];
    assert.equal((await ops(sb, [{ key: 'leads', type: 'items', upserts: [{ ...l2, phone: '0909' }], deletes: [] }])).status, 200);
    const l1 = (await st(sa)).data.leads.find(l => l.id === 1);
    assert.equal((await ops(sa, [{ key: 'leads', type: 'items', upserts: [{ ...l1, phone: '0101' }], deletes: [] }])).status, 400);
    // phân quyền theo vai trò "chỉ xem"
    assert.equal((await ops(admin, [{ key: 'dataScopes', type: 'set', value: { ...ds, readonly: { sales: { leads: true } } } }])).status, 200);
    assert.equal((await st(sb)).scope.readonly.leads, true);
    assert.equal((await ops(sb, [{ key: 'leads', type: 'items', upserts: [{ ...l2, phone: '0808' }], deletes: [] }])).status, 400);
    // ghi đè riêng thắng vai trò: A đặt leads readonly=false
    const ds2 = { ...ds, readonly: { sales: { leads: true } }, users: { ...ds.users, [ids['sales.a']]: { ...ds.users[ids['sales.a']], readonly: { deals: true, leads: false } } } };
    await ops(admin, [{ key: 'dataScopes', type: 'set', value: ds2 }]);
    assert.equal((await st(sa)).scope.readonly.leads, false);
    // về mặc định
    await ops(admin, [{ key: 'dataScopes', type: 'set', value: {} }]);

    // ---- Hộp thông báo: không cần đăng ký thiết bị
    r = await req('/api/notifications', { cookie: sa });
    assert.equal(r.status, 200); const base = r.data.unread;
    await ops(mkc, [{ key: 'leads', type: 'items', upserts: [{ id: 20, name: 'Lead từ Facebook', source: 'Facebook', sales: 'Sales A', status: 'Mới' }], deletes: [] }]);
    await sleep(200);
    r = await req('/api/notifications', { cookie: sa });
    assert.ok(r.data.unread >= base + 1);
    const after = r.data.unread;
    const n = r.data.items.find(x => x.ref?.type === 'lead' && x.ref.id === 20);
    assert.equal(n.event, 'lead_assigned'); assert.deepEqual(n.ref, { type: 'lead', id: 20 }); assert.equal(n.read, false);
    assert.ok((await req('/api/notifications', { cookie: tp })).data.items.some(x => x.event === 'lead_new'), 'trưởng phòng nhận lead mới');
    assert.ok(!(await req('/api/notifications', { cookie: sb })).data.items.some(x => x.ref?.id === 20), 'Sales khác không nhận');
    assert.ok(!(await req('/api/notifications', { cookie: mkc })).data.items.some(x => x.ref?.id === 20), 'người tạo không tự nhận');
    assert.equal(fs.existsSync(path.join(dataDir, 'push-dryrun.jsonl')), false, 'không có thiết bị → không gửi đẩy');
    // đếm qua đồng bộ
    r = await req('/api/state/changes?since=0', { cookie: sa }); assert.equal(r.data.unread, after);
    // không trùng: cập nhật lead giao lại cho A (đã có thông báo chưa đọc cùng tag)
    await ops(mkc, [{ key: 'leads', type: 'items', upserts: [{ id: 20, name: 'Lead từ Facebook', sales: 'Sales B', status: 'Mới' }], deletes: [] }]);
    await ops(mkc, [{ key: 'leads', type: 'items', upserts: [{ id: 20, name: 'Lead từ Facebook', sales: 'Sales A', status: 'Mới' }], deletes: [] }]);
    await sleep(200);
    assert.equal((await req('/api/notifications', { cookie: sa })).data.items.filter(x => x.ref?.type === 'lead' && x.ref.id === 20 && !x.read).length, 1, 'không tạo trùng');
    // đọc / xoá
    const before = (await req('/api/notifications/count', { cookie: sa })).data.unread;
    r = await req('/api/notifications/read', { method: 'POST', cookie: sa, body: { ids: [n.id] } });
    assert.equal(r.data.unread, before - 1);
    assert.equal((await req('/api/notifications?unread=1', { cookie: sa })).data.items.some(x => x.id === n.id), false);
    // không đọc được thông báo của người khác
    const tpn = (await req('/api/notifications', { cookie: tp })).data.items[0];
    await req('/api/notifications/read', { method: 'POST', cookie: sa, body: { ids: [tpn.id] } });
    assert.equal((await req('/api/notifications', { cookie: tp })).data.items[0].read, false);
    r = await req('/api/notifications/read', { method: 'POST', cookie: tp, body: { all: true } }); assert.equal(r.data.unread, 0);
    r = await req('/api/notifications/clear', { method: 'POST', cookie: tp }); assert.ok(r.data.removed >= 1);
    assert.equal((await req('/api/notifications', { cookie: tp })).data.items.length, 0);
    // yêu cầu duyệt → người duyệt có trong hộp thư
    r = await req('/api/requests', { method: 'POST', cookie: sa, body: { recordId: 20, action: 'update', changes: { phone: '0999' }, reason: 'đổi số' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await sleep(200);
    assert.ok((await req('/api/notifications', { cookie: tp })).data.items.some(x => x.event === 'approval' && x.ref?.id === 20));
    assert.equal((await req('/api/notifications')).status, 401);
  } finally { child.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
