// V3.7 · Phân quyền dữ liệu theo người / phòng / toàn bộ (kiểm tra ở máy chủ)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v37-scope-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '' };
const expressInstalled = fs.existsSync(path.join(root, 'node_modules/express/index.js'));

async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, headers: r.headers, data: await r.text().then(t => { try { return JSON.parse(t); } catch { return t; } }) };
}

test('V3.7 phân quyền dữ liệu', { skip: expressInstalled ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + JSON.stringify(r.data)); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role, extra = {}) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456', ...extra } }); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data.user; };
    await mk('sales.a', 'Sales A', 'sales', { team: 'KD1' });
    await mk('sales.b', 'Sales B', 'sales', { team: 'KD1' });
    await mk('sales.c', 'Sales C', 'sales', { team: 'KD2' });
    const lead = await mk('truong.phong', 'Trưởng phòng KD1', 'sales', { team: 'KD1', scope: 'team', title: 'Trưởng phòng Kinh doanh' });
    await mk('giam.doc', 'Giám đốc KD', 'sales_director');
    await mk('mkt.mot', 'Mkt Một', 'mkt_staff');
    await mk('ke.toan', 'Kế toán', 'accountant');
    await mk('acc.lead', 'Trưởng Account', 'account_lead');
    await mk('acc.staff', 'Account Một', 'account_staff');
    assert.equal(lead.scope, 'team');
    // trùng họ tên bị chặn (CRM gắn dữ liệu theo họ tên)
    assert.equal((await req('/api/users', { method: 'POST', cookie: admin, body: { username: 'sales.a2', name: 'sales a', role: 'sales', password: 'Password!123456' } })).status, 400);

    const ops = async (cookie, o) => req('/api/state/ops', { method: 'POST', cookie, body: { ops: o } });
    let r = await ops(admin, [
      { key: 'leads', type: 'set', value: [
        { id: 1, name: 'Lead A', sales: 'Sales A' }, { id: 2, name: 'Lead B', sales: 'Sales B' }, { id: 3, name: 'Lead C', sales: 'Sales C' },
        { id: 4, name: 'Lead chưa giao', sales: '' }, { id: 5, name: 'Lead của MKT', sales: 'Sales C', mktOwner: 'Mkt Một' }] },
      { key: 'deals', type: 'set', value: [
        { id: 11, name: 'Deal A', customer: 'KH Alpha', sales: 'Sales A', price: 100, status: 'Brief' },
        { id: 12, name: 'Deal B', customer: 'KH Beta', sales: 'Sales B', price: 200, status: 'Brief' },
        { id: 13, name: 'Deal C', customer: 'KH Gamma', sales: 'Sales C', price: 300, status: 'Brief', leadId: 5 }] },
      { key: 'customers', type: 'set', value: [{ id: 21, name: 'KH Alpha' }, { id: 22, name: 'KH Beta' }, { id: 23, name: 'KH Gamma' }, { id: 24, name: 'KH riêng của A', owner: 'Sales A' }] },
      { key: 'contacts', type: 'set', value: [{ id: 31, name: 'Chị Alpha', customerId: 21 }, { id: 32, name: 'Anh Beta', customerId: 22 }, { id: 33, name: 'Anh Gamma', company: 'KH Gamma' }] },
      { key: 'tasks', type: 'set', value: [{ id: 41, text: 'Việc A', owners: ['Sales A'] }, { id: 42, text: 'Việc B', sales: 'Sales B' }, { id: 43, text: 'Việc của deal C', refType: 'deal', refId: 13 }] },
      { key: 'target', type: 'set', value: { 'Sales A': 1, 'Sales B': 2, 'Sales C': 3 } }
    ]);
    assert.equal(r.status, 200, JSON.stringify(r.data));

    const view = async c => (await req('/api/state', { cookie: c })).data.data;
    const ids = rows => (rows || []).map(x => x.id).sort((a, b) => a - b);
    const sa = await login('sales.a'), sb = await login('sales.b'), tp = await login('truong.phong'), gd = await login('giam.doc'), mkc = await login('mkt.mot'), kt = await login('ke.toan');

    let v = await view(sa);
    assert.deepEqual(ids(v.leads), [1], 'Sales A chỉ thấy Lead của mình');
    assert.deepEqual(ids(v.deals), [11]);
    assert.deepEqual(ids(v.customers), [21, 24], 'Khách hàng có cơ hội của mình + khách mình phụ trách');
    assert.deepEqual(ids(v.contacts), [31], 'Liên hệ thuộc khách hàng của mình');
    assert.deepEqual(ids(v.tasks), [41]);
    assert.deepEqual(Object.keys(v.target), ['Sales A']);

    v = await view(tp);
    assert.deepEqual(ids(v.leads), [1, 2, 4], 'Trưởng phòng KD1 thấy cả phòng + Lead chưa giao, không thấy KD2');
    assert.deepEqual(ids(v.deals), [11, 12]);
    assert.deepEqual(ids(v.customers), [21, 22, 24]);

    // Vai trò riêng "Trưởng phòng Kinh doanh" (sales_lead): mặc định xem cả phòng/nhóm
    await mk('tp.kd2', 'Trưởng phòng KD2', 'sales_lead', { team: 'KD2' });
    const tp2 = await login('tp.kd2');
    v = await view(tp2);
    assert.deepEqual(ids(v.leads), [3, 4, 5], 'Trưởng phòng KD2 thấy Lead của Sales C + Lead chưa giao');
    assert.deepEqual(ids(v.deals), [13]);
    assert.equal((await req('/api/auth/me', { cookie: tp2 })).data.user.roleTitle, 'Trưởng phòng Kinh doanh');
    assert.equal((await req('/api/ai/status', { cookie: tp2 })).status, 200, 'Trưởng phòng KD dùng được AI Báo giá');
    v = await view(gd);
    assert.deepEqual(ids(v.leads), [1, 2, 3, 4, 5], 'Giám đốc kinh doanh thấy toàn bộ');
    assert.deepEqual(ids(v.deals), [11, 12, 13]);

    v = await view(mkc);
    assert.deepEqual(ids(v.leads), [5], 'Marketing thấy Lead mình phụ trách');
    assert.deepEqual(ids(v.deals), [13], 'và cơ hội chuyển từ Lead đó');
    assert.deepEqual(ids(v.customers), [23]);
    assert.deepEqual(ids(v.contacts), [33]);
    assert.deepEqual(ids(v.tasks), [], 'Việc của deal C thuộc Sales C');

    v = await view(kt);
    assert.deepEqual(ids(v.leads), [], 'Kế toán không xem Lead');
    assert.deepEqual(ids(v.deals), [11, 12, 13]);

    // Ghi: không sửa được bản ghi của người khác
    r = await ops(sa, [{ key: 'deals', type: 'items', upserts: [{ id: 12, name: 'Sửa trộm', sales: 'Sales B' }], deletes: [] }]);
    assert.equal(r.status, 400); assert.match(r.data.error, /nhân viên khác/);
    // Gửi cả danh sách (type:set) chỉ gồm bản ghi của mình → bản ghi người khác vẫn còn
    r = await ops(sa, [{ key: 'deals', type: 'set', value: [{ id: 11, name: 'Deal A sửa', customer: 'KH Alpha', sales: 'Sales A', price: 150, status: 'Báo giá' }] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    v = await view(gd);
    assert.deepEqual(ids(v.deals), [11, 12, 13]);
    assert.equal(v.deals.find(d => d.id === 11).price, 150);
    // Danh sách rỗng không xoá dữ liệu người khác
    r = await ops(sb, [{ key: 'leads', type: 'set', value: [] }]);
    assert.equal(r.status, 400, 'V3.8: Lead do người khác giao – xoá cần quản lý duyệt');
    v = await view(gd);
    assert.deepEqual(ids(v.leads), [1, 2, 3, 4, 5], 'không mất Lead nào');
    // Xoá bản ghi không nhìn thấy: bị bỏ qua
    r = await ops(sa, [{ key: 'leads', type: 'items', upserts: [], deletes: ['3'] }]);
    assert.equal(r.status, 200);
    assert.ok((await view(gd)).leads.some(l => l.id === 3));
    // Tạo mới: tự gắn người tạo → vẫn thấy dù giao cho người khác
    r = await ops(sa, [{ key: 'customers', type: 'items', upserts: [{ id: 25, name: 'KH mới của A' }], deletes: [] }]);
    assert.equal(r.status, 200);
    assert.ok((await view(sa)).customers.some(c => c.id === 25));
    assert.ok(!(await view(sb)).customers.some(c => c.id === 25));
    // Kế toán không ghi được Lead
    r = await ops(kt, [{ key: 'leads', type: 'items', upserts: [{ id: 99, name: 'x' }], deletes: [] }]);
    assert.equal(r.status, 400);
    // Thứ tự bản ghi người khác giữ nguyên khi nhân viên sắp xếp
    const before = (await view(gd)).deals.map(d => d.id);
    r = await ops(sa, [{ key: 'deals', type: 'items', upserts: [], deletes: [], order: ['11'] }]);
    assert.deepEqual((await view(gd)).deals.map(d => d.id), before);
    // Trường thông tin động & kho huấn luyện chỉ Admin
    r = await ops(sa, [{ key: 'customFields', type: 'set', value: [{ id: 1, label: 'x' }] }]);
    assert.equal(r.status, 400);
    r = await ops(admin, [{ key: 'v34QuoteKnowledge', type: 'set', value: [{ id: 1, title: 'bí quyết' }] }]);
    assert.equal(r.status, 200);
    assert.equal((await view(gd)).v34QuoteKnowledge, undefined);
    // Admin đổi họ tên → dữ liệu theo người phụ trách đi theo
    const users = (await req('/api/users', { cookie: admin })).data.users;
    const ua = users.find(u => u.username === 'sales.a');
    r = await req('/api/users/' + ua.id, { method: 'PATCH', cookie: admin, body: { name: 'Sales An' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    v = await view(sa);
    assert.deepEqual(ids(v.deals), [11]);
    assert.equal(v.deals[0].sales, 'Sales An');
    // Nhân viên tự sửa thông tin liên hệ, không tự đổi họ tên / vai trò
    r = await req('/api/auth/profile', { method: 'PATCH', cookie: sa, body: { phone: '0909', email: 'an@goku.agency', role: 'admin', name: 'Hack' } });
    assert.equal(r.status, 200);
    assert.equal(r.data.user.phone, '0909'); assert.equal(r.data.user.role, 'sales'); assert.equal(r.data.user.name, 'Sales An');
    // Ma trận phạm vi do Admin cấu hình: cho Sales xem cả phòng với Khách hàng
    r = await ops(admin, [{ key: 'dataScopes', type: 'set', value: { matrix: { sales: { customers: 'team' } } } }]);
    assert.equal(r.status, 200);
    assert.deepEqual(ids((await view(sb)).customers), [21, 22, 24, 25]);
    // Hội thoại Zalo OA theo người được phân công
    r = await ops(admin, [{ key: 'v29Zalo', type: 'set', value: { contacts: [{ id: 'k1' }, { id: 'k2' }, { id: 'k3' }], conversations: [
      { id: 'z1', contactId: 'k1', assigned: 'Sales An', messages: [{ id: 'm1', at: 1 }] }, { id: 'z2', contactId: 'k2', assigned: 'Sales B', messages: [] }, { id: 'z3', contactId: 'k3', assigned: 'Chưa phân công', messages: [] }] } }]);
    assert.equal(r.status, 200);
    const zv = async c => ((await view(c)).v29Zalo.conversations || []).map(x => x.id).sort();
    assert.deepEqual(await zv(sa), ['z1']);
    assert.deepEqual(await zv(tp), ['z1', 'z2', 'z3'], 'Trưởng phòng KD1 thấy hội thoại của A, B + chưa phân công');
    assert.deepEqual(await zv(sb), ['z2']);
    assert.deepEqual(await zv(gd), ['z1', 'z2', 'z3']);
    // Sales A gửi bản cũ có z2 sửa trộm + yêu cầu xoá z2 → bị bỏ qua
    r = await ops(sa, [{ key: 'v29Zalo', type: 'set', value: { contacts: [], conversations: [{ id: 'z1', contactId: 'k1', assigned: 'Sales An', status: 'Đã xử lý', messages: [{ id: 'm1', at: 1 }] }, { id: 'z2', contactId: 'k2', assigned: 'Sales An', messages: [] }], _deleted: ['z2'] } }]);
    assert.equal(r.status, 200);
    const all = (await view(gd)).v29Zalo.conversations;
    assert.equal(all.length, 3); assert.equal(all.find(x => x.id === 'z2').assigned, 'Sales B'); assert.equal(all.find(x => x.id === 'z1').status, 'Đã xử lý');
    // Account: dự án chờ nhận → Trưởng phòng Account thấy; giao cho nhân viên Account → nhân viên thấy dự án + hợp đồng + cơ hội + khách hàng
    r = await ops(admin, [{ key: 'contracts', type: 'set', value: [{ id: 'hd11', dealId: 11, sales: 'Sales An', status: 'Đã ký', total: 100, customer: 'KH Alpha' }] },
      { key: 'projects', type: 'set', value: [{ id: 'p11', dealId: 11, contractId: 'hd11', sales: 'Sales An', account: '', status: 'Chờ triển khai' }] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const al = await login('acc.lead'), as = await login('acc.staff');
    v = await view(al);
    assert.deepEqual(v.projects.map(x => x.id), ['p11']); assert.deepEqual(v.contracts.map(x => x.id), ['hd11']);
    assert.deepEqual(ids((await view(as)).projects), []);
    r = await ops(al, [{ key: 'projects', type: 'items', upserts: [{ id: 'p11', dealId: 11, contractId: 'hd11', sales: 'Sales An', account: 'Account Một', status: 'Chờ triển khai' }], deletes: [] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    v = await view(as);
    assert.deepEqual(v.projects.map(x => x.id), ['p11']); assert.deepEqual(v.contracts.map(x => x.id), ['hd11']);
    assert.deepEqual(ids(v.deals), [11]); assert.deepEqual(ids(v.customers), [21]);
    // Cấu hình tích hợp & kho học AI: chỉ Quản trị hệ thống
    assert.equal((await req('/api/admin/settings', { cookie: gd })).status, 403);
    assert.equal((await req('/api/admin/settings', { cookie: admin })).status, 200);
    assert.equal((await req('/api/ai/memory', { cookie: gd })).status, 403);
    r = await req('/api/admin/settings/zalo', { method: 'PUT', cookie: admin, body: { values: { appId: '1234567', appSecret: 'abcdefgh1234' } } });
    assert.equal(r.status, 200); assert.equal(r.data.zalo.configured, true); assert.equal(r.data.settings.zalo.fields.appSecret.hint, '••••1234');
    // Nhân viên không thấy nhà cung cấp / model AI
    const st = (await req('/api/ai/status', { cookie: sa })).data;
    assert.equal(st.model, undefined); assert.equal(st.provider, undefined); assert.equal(typeof st.enabled, 'boolean');
    const me = (await req('/api/auth/me', { cookie: sb })).data.scope;
    assert.equal(me.levels.customers, 'team'); assert.equal(me.levels.deals, 'own');
  } finally {
    child.kill('SIGTERM');
    await new Promise(r => { child.once('exit', r); setTimeout(r, 2000); });
    fs.rmSync(dataDir, { recursive: true, force: true });
    if (err) process.stderr.write(err.slice(0, 1500));
  }
});
