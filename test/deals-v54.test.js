// V5.4 · Ban giám đốc (BOD) bán hàng như Sales + chống tạo cơ hội trùng / không tên (kiểm tra tại MÁY CHỦ)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { guardNewDeals, _resetDealGuard } from '../server/deals-v54.js';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v54-deals-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0' };
const expressInstalled = fs.existsSync(path.join(root, 'node_modules/express/index.js'));

async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, headers: r.headers, data: await r.text().then(t => { try { return JSON.parse(t); } catch { return t; } }) };
}

test('guardNewDeals – thuần (không cần máy chủ)', () => {
  _resetDealGuard();
  const u = { id: 7, role: 'sales' };
  assert.throws(() => guardNewDeals('deals', { type: 'items', upserts: [{ id: 1, name: '  ' }] }, u, []), /phải có tên/);
  // dữ liệu cũ không tên vẫn sửa được
  assert.doesNotThrow(() => guardNewDeals('deals', { type: 'items', upserts: [{ id: 2, name: '', status: 'Báo giá' }] }, u, [{ id: 2, name: '' }]));
  // Admin khôi phục cả khối (set) không bị chặn tên
  assert.doesNotThrow(() => guardNewDeals('deals', { type: 'set', value: [{ id: 3 }] }, { id: 1, role: 'admin' }, []));
  // cùng clientRequestId trong một lần gửi → chỉ giữ một
  let op = guardNewDeals('deals', { type: 'items', upserts: [{ id: 10, name: 'A', clientRequestId: 'x' }, { id: 11, name: 'A', clientRequestId: 'x' }] }, u, []);
  assert.deepEqual(op.upserts.map(x => x.id), [10]);
  // cùng người + tên + khách ở lần gửi sau (id khác) trong 1 phút → bỏ; sau 1 phút → cho tạo
  op = guardNewDeals('deals', { type: 'items', upserts: [{ id: 20, name: 'Tour 360', customer: 'KH' }] }, u, [], 1000);
  assert.equal(op.upserts.length, 1);
  op = guardNewDeals('deals', { type: 'items', upserts: [{ id: 21, name: 'tour 360 ', customer: 'kh' }] }, u, [], 20000);
  assert.equal(op.upserts.length, 0, 'bản trùng trong 1 phút bị bỏ');
  op = guardNewDeals('deals', { type: 'items', upserts: [{ id: 20, name: 'Tour 360', customer: 'KH' }] }, u, [], 20000);
  assert.equal(op.upserts.length, 1, 'gửi lại đúng id thì vẫn nhận');
  op = guardNewDeals('deals', { type: 'items', upserts: [{ id: 22, name: 'Tour 360', customer: 'KH' }] }, { id: 8, role: 'sales' }, [], 20000);
  assert.equal(op.upserts.length, 1, 'người khác tạo cùng tên vẫn được');
  op = guardNewDeals('deals', { type: 'items', upserts: [{ id: 23, name: 'Tour 360', customer: 'KH' }] }, u, [], 90000);
  assert.equal(op.upserts.length, 1, 'quá 1 phút thì cho tạo');
  _resetDealGuard();
});

test('V5.4 BOD bán hàng như Sales + chống tạo cơ hội trùng', { skip: expressInstalled ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 100; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + JSON.stringify(r.data)); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    for (const [username, name, role] of [['gd.quan', 'Đỗ Minh Quân', 'bod'], ['sales.a', 'Sales A', 'sales'], ['hs.lan', 'Admin hồ sơ Lan', 'project_admin']]) {
      const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456', mustChange: false } });
      assert.equal(r.status, 200, JSON.stringify(r.data));
    }
    const ops = (cookie, o) => req('/api/state/ops', { method: 'POST', cookie, body: { ops: o } });
    const view = async c => (await req('/api/state', { cookie: c })).data.data;
    const bod = await login('gd.quan');
    const sa = await login('sales.a');

    // BOD tạo Lead + khách hàng + cơ hội đứng tên mình (như một Sales)
    let r = await ops(bod, [
      { key: 'leads', type: 'items', upserts: [{ id: 101, name: 'Lead GĐ tự tìm', person: 'Anh Bình', phone: '0901234567', sales: 'Đỗ Minh Quân', createdBy: 'Đỗ Minh Quân', status: 'Mới' }] },
      { key: 'customers', type: 'items', upserts: [{ id: 201, name: 'CĐT Vạn Xuân', owner: 'Đỗ Minh Quân' }] },
      { key: 'contacts', type: 'items', upserts: [{ id: 202, name: 'Anh Bình', customerId: 201, primary: true }] },
      { key: 'deals', type: 'items', upserts: [{ id: 301, name: 'Tour 360 Vạn Xuân', customer: 'CĐT Vạn Xuân', customerId: 201, contactId: 202, contact: 'Anh Bình', sales: 'Đỗ Minh Quân', status: 'Brief', price: 400000000, vat: '8', leadId: 101, clientRequestId: 'dr_bod_1' }] }
    ]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    let v = await view(bod);
    const d = v.deals.find(x => x.id === 301);
    assert.equal(d.sales, 'Đỗ Minh Quân');
    assert.equal(d.createdById !== undefined, true, 'máy chủ ghi người tạo');

    // Chốt → hợp đồng nháp + dự án tự động như deal của Sales
    r = await ops(bod, [{ key: 'deals', type: 'items', upserts: [{ ...d, status: 'Chốt' }] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    v = await view(bod);
    const hd = v.contracts.find(c => c.id === 'hd_auto_301');
    assert.ok(hd, 'có hợp đồng nháp');
    assert.equal(hd.sales, 'Đỗ Minh Quân'); assert.equal(hd.status, 'Nháp');
    assert.ok(v.projects.find(p => p.id === 'prj_deal_301' && p.sales === 'Đỗ Minh Quân'), 'có dự án');
    assert.ok(v.tasks.some(t => t.autoKey === 'deal-won-contract-301'), 'có việc soạn hợp đồng');
    // trình duyệt BOD gửi lại hợp đồng nháp tự động (luồng V3.5 trên trình duyệt) không bị chặn
    r = await ops(bod, [{ key: 'contracts', type: 'items', upserts: [hd] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));

    // Admin hồ sơ ký hợp đồng → doanh số ghi nhận cho BOD theo người
    const all = await view(admin);
    const c0 = all.contracts.find(c => c.id === 'hd_auto_301');
    const signDay = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
    r = await ops(admin, [{ key: 'contracts', type: 'items', upserts: [{ ...c0, status: 'Đã ký', signDate: signDay }] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const kpi = (await req('/api/sales/kpi?year=' + signDay.slice(0, 4), { cookie: bod })).data;
    assert.equal(kpi.scope, 'all');
    const me = kpi.people.find(p => p.name === 'Đỗ Minh Quân');
    assert.ok(me, 'BOD có trong doanh số theo người: ' + JSON.stringify(kpi.people));
    assert.equal(me.total, 400000000);

    // Hoa hồng: mặc định KHÔNG tính cho BOD; Admin bật trong chính sách thì tính như Sales
    let com = (await req('/api/sales/commission', { cookie: bod })).data;
    assert.equal(com.ok, true);
    assert.ok(!com.rows.some(x => x.kind === 'Sales' && x.person === 'Đỗ Minh Quân'), 'mặc định không tính hoa hồng BOD');
    assert.equal((await view(bod)).contracts.find(c => c.id === 'hd_auto_301').commissionRate, 0, '% hoa hồng theo chính sách = 0 cho BOD');
    r = await ops(admin, [{ key: 'commissionPolicy', type: 'set', value: { bodCommission: true } }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    com = (await req('/api/sales/commission', { cookie: bod })).data;
    assert.ok(com.rows.some(x => x.kind === 'Sales' && x.person === 'Đỗ Minh Quân'), 'bật chính sách → có hoa hồng BOD');

    // BOD được nhắc / xác nhận như Sales của hợp đồng mình đứng tên
    const meta = (await req('/api/contracts51/meta', { cookie: bod })).data;
    assert.ok(meta.roles.confirm.includes('bod'));

    // BOD vẫn KHÔNG sửa cấu hình hệ thống
    for (const key of ['dataScopes', 'commissionPolicy', 'v24', 'customFields']) {
      r = await ops(bod, [{ key, type: 'set', value: key === 'customFields' ? ['x'] : { hacked: true } }]);
      assert.ok(r.status === 400 || r.status === 403, key + ' ' + JSON.stringify(r.data));
      assert.match(r.data.error, /Chỉ Admin/);
    }

    // Cơ hội mới không tên bị từ chối (cả BOD lẫn Sales); bản ghi cũ không bị ảnh hưởng
    r = await ops(sa, [{ key: 'deals', type: 'items', upserts: [{ id: 401, name: '', sales: 'Sales A', status: 'Brief' }] }]);
    assert.equal(r.status, 400, JSON.stringify(r.data));
    assert.match(r.data.error, /phải có tên/);
    r = await ops(bod, [{ key: 'deals', type: 'items', upserts: [{ id: 402, name: '   ', sales: 'Đỗ Minh Quân' }] }]);
    assert.equal(r.status, 400);

    // Gửi 2 lần cùng clientRequestId (id khác nhau – vd bấm 2 lần) → chỉ 1 bản ghi
    const mk = id => ({ id, name: 'Chụp ảnh Pearl', customer: 'SSG', sales: 'Sales A', status: 'Brief', price: 0, clientRequestId: 'dr_sales_dup' });
    r = await ops(sa, [{ key: 'deals', type: 'items', upserts: [mk(501)] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    r = await ops(sa, [{ key: 'deals', type: 'items', upserts: [mk(502)] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    r = await ops(sa, [{ key: 'deals', type: 'items', upserts: [mk(501)] }]); // gửi lại đúng bản đầu
    assert.equal(r.status, 200);
    let mine = (await view(sa)).deals.filter(x => x.clientRequestId === 'dr_sales_dup');
    assert.deepEqual(mine.map(x => x.id), [501], 'chỉ một cơ hội');
    // cùng người + tên + khách trong ~1 phút (không có clientRequestId – trình duyệt cũ) → bỏ bản sau
    r = await ops(sa, [{ key: 'deals', type: 'items', upserts: [{ id: 601, name: 'Cơ hội mới', customer: '', sales: 'Sales A' }] }]);
    r = await ops(sa, [{ key: 'deals', type: 'items', upserts: [{ id: 602, name: 'Cơ hội mới', customer: '', sales: 'Sales A' }] }]);
    assert.equal(r.status, 200);
    mine = (await view(sa)).deals.filter(x => x.name === 'Cơ hội mới');
    assert.equal(mine.length, 1, 'bấm 2 lần nút tạo (bản cũ) chỉ còn 1 cơ hội');
  } finally {
    child.kill();
    if (err.trim()) console.error(err.slice(0, 2000));
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
