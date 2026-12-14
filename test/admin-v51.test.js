// V5.1 · Quản trị: đổi tên đăng nhập, xoá tài khoản, Ban giám đốc (BOD), thứ tự menu (khoá quản trị v24)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-admin51-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', SKIP_LEGACY_SCAN: '1' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PW = 'Password!123456';
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

test('V5.1 quản trị: username, xoá tài khoản, Ban giám đốc, thứ tự menu', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let errs = ''; child.stderr.on('data', b => errs += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', PW], { cwd: root, env, stdio: 'pipe' });
    const loginRes = (u, pw = PW) => req('/api/auth/login', { method: 'POST', body: { username: u, password: pw } });
    const login = async u => { const r = await loginRes(u); assert.equal(r.status, 200, u + ' ' + r.text + errs); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const me = (await req('/api/auth/me', { cookie: admin })).data.user;
    const mk = async (username, name, role, extra = {}) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: PW, mustChange: false, ...extra } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    const ops = (cookie, list) => req('/api/state/ops', { method: 'POST', cookie, body: { ops: list } });
    let r0;

    // ---------- Ban giám đốc: vai trò mới có trong danh mục, tạo được tài khoản BOD
    const roles = (await req('/api/users', { cookie: admin })).data.roles;
    assert.equal(roles.bod, 'Ban giám đốc');
    const ids = {
      bod: await mk('bgd.quan', 'Đỗ Minh Quân', 'bod', { team: 'BOD' }),
      sales: await mk('sales.a', 'Sales A', 'sales'),
      sales2: await mk('sales.b', 'Sales B', 'sales'),
      mkt: await mk('mkt.c', 'MKT C', 'mkt_staff'),
      admin2: await mk('admin.hai', 'Admin Hai', 'admin')
    };
    const bod = await login('bgd.quan'), sales = await login('sales.a'), sales2 = await login('sales.b'), mkt = await login('mkt.c');

    // ---------- BOD thấy dữ liệu toàn bộ
    await ops(admin, [{ key: 'leads', type: 'items', upserts: [{ id: 501, name: 'Lead A', sales: 'Sales A', createdBy: 'Sales A' }, { id: 502, name: 'Lead B', sales: 'Sales B', createdBy: 'Sales B', mktOwner: 'MKT C' }] }]);
    await ops(admin, [{ key: 'deals', type: 'items', upserts: [{ id: 601, name: 'Deal A', sales: 'Sales A', customer: 'KH A', status: 'Brief' }, { id: 602, name: 'Deal B', sales: 'Sales B', customer: 'KH B', status: 'Brief' }] }]);
    await ops(admin, [{ key: 'contracts', type: 'items', upserts: [{ id: 'hd1', dealId: 601, code: 'HĐ-01', customer: 'KH A', sales: 'Sales A', value: 1000, status: 'Đã ký' }] }]);
    r0 = await ops(admin, [{ key: 'receipts', type: 'items', upserts: [{ id: 'pt1', contractId: 'hd1', amount: 1000, ref: 'UNC-01', bankAccount: '0123', status: 'Chờ xác nhận', createdById: me.id }] }]);
    assert.equal(r0.status, 200, r0.text);
    let st = await req('/api/state', { cookie: bod });
    assert.equal(st.status, 200);
    assert.deepEqual(st.data.data.leads.map(l => l.id).sort(), [501, 502], 'BOD thấy mọi Lead');
    assert.deepEqual(st.data.data.deals.map(l => l.id).sort(), [601, 602], 'BOD thấy mọi Cơ hội');
    assert.equal(st.data.data.receipts[0].ref, 'UNC-01', 'BOD xem đủ chứng từ phiếu thu');
    assert.ok(Object.values(st.data.scope.levels).every(v => v === 'all'), 'phạm vi mặc định Toàn bộ mọi phân hệ: ' + JSON.stringify(st.data.scope.levels));
    const salesSt = await req('/api/state', { cookie: sales });
    assert.deepEqual(salesSt.data.data.leads.map(l => l.id), [501], 'Sales chỉ thấy Lead của mình (đối chứng)');

    // ---------- BOD duyệt được: yêu cầu sửa Lead, kế hoạch MKT, kế hoạch doanh số, quản lý dự án
    let r = await req('/api/requests', { method: 'POST', cookie: sales, body: { recordId: 501, action: 'delete', reason: 'trùng' } });
    assert.equal(r.status, 200, 'Sales gửi yêu cầu xoá Lead: ' + r.text);
    const lr = await req('/api/requests', { cookie: bod });
    assert.ok(lr.data.canApprove, 'BOD có quyền duyệt yêu cầu');
    const pend = (lr.data.toApprove || []).find(x => String(x.record_id ?? x.recordId) === '501');
    assert.ok(pend, 'yêu cầu nằm trong danh sách chờ BOD duyệt: ' + JSON.stringify(lr.data));
    r = await req(`/api/requests/${pend.id}/decide`, { method: 'POST', cookie: bod, body: { approve: true } });
    assert.equal(r.status, 200, 'BOD duyệt yêu cầu: ' + r.text);
    assert.equal((await req('/api/mkt/meta', { cookie: bod })).data.canApprove, true, 'BOD duyệt kế hoạch Marketing');
    assert.equal((await req('/api/mkt/meta', { cookie: mkt })).data.canApprove, false, 'Nhân viên MKT không duyệt (đối chứng)');
    r = await ops(bod, [{ key: 'salesPlan', type: 'set', value: { years: { 2026: { kpi: 1000000000 } } } }]);
    assert.equal(r.status, 200, 'BOD lập kế hoạch doanh số: ' + r.text);
    assert.equal((await ops(sales, [{ key: 'salesPlan', type: 'set', value: { years: {} } }])).status, 400, 'Sales không sửa kế hoạch doanh số');
    assert.equal((await req('/api/sales/kpi?year=2026', { cookie: bod })).data.scope, 'all', 'BOD xem KPI toàn công ty');
    assert.equal((await req('/api/sales/commission', { cookie: bod })).status, 200, 'BOD xem hoa hồng Sales');

    // ---------- BOD KHÔNG sửa cấu hình hệ thống
    assert.equal((await req('/api/admin/settings', { cookie: bod })).status, 403, 'không xem cấu hình tích hợp');
    assert.equal((await req('/api/admin/settings/ai', { method: 'PUT', cookie: bod, body: { values: { model: 'x' } } })).status, 403, 'không sửa khoá AI');
    assert.equal((await req('/api/zalo/disconnect', { method: 'POST', cookie: bod })).status, 403, 'không ngắt Zalo OA');
    for (const key of ['dataScopes', 'v24', 'commissionPolicy']) {
      r = await ops(bod, [{ key, type: 'set', value: { menuOrder: { ops: ['deals'], sys: [] } } }]);
      assert.equal(r.status, 400, `BOD không ghi ${key}`);
      assert.match(r.data.error, /Chỉ Admin/);
    }

    // ---------- Thứ tự menu: chỉ Admin lưu được (khoá v24)
    const order = { ops: ['dashboard', 'deals', 'chat', 'customers'], sys: ['reports', 'settings'], updatedAt: new Date().toISOString(), by: 'Quản trị' };
    r = await ops(admin, [{ key: 'v24', type: 'set', value: { menuOrder: order } }]);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual((await req('/api/state', { cookie: sales })).data.data.v24.menuOrder.ops, order.ops, 'mọi tài khoản nhận cùng thứ tự menu');
    assert.equal((await ops(sales, [{ key: 'v24', type: 'set', value: { menuOrder: { ops: [], sys: [] } } }])).status, 400, 'nhân viên không lưu thứ tự menu');

    // ---------- BOD quản lý tài khoản: xem danh sách đầy đủ, đổi phòng / vai trò của nhân viên; không đụng Admin / BOD, không tạo / xoá
    const bodUsers = (await req('/api/users', { cookie: bod })).data.users;
    assert.ok(bodUsers.find(u => u.id === ids.sales)?.username === 'sales.a', 'BOD thấy tên đăng nhập (danh sách đầy đủ)');
    assert.equal((await req('/api/users', { cookie: sales })).data.users[0].username, undefined, 'nhân viên chỉ thấy danh bạ');
    r = await req(`/api/users/${ids.sales2}`, { method: 'PATCH', cookie: bod, body: { role: 'account_staff', team: 'Account HN' } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.user.role, 'account_staff');
    assert.equal((await req(`/api/users/${ids.sales2}`, { method: 'PATCH', cookie: bod, body: { role: 'admin' } })).status, 403, 'BOD không cấp quyền Admin');
    assert.equal((await req(`/api/users/${ids.sales2}`, { method: 'PATCH', cookie: bod, body: { role: 'bod' } })).status, 403, 'BOD không cấp vai trò BOD');
    assert.equal((await req(`/api/users/${ids.sales2}`, { method: 'PATCH', cookie: bod, body: { password: 'Khac!12345678' } })).status, 403, 'BOD không đặt mật khẩu');
    assert.equal((await req(`/api/users/${ids.sales2}`, { method: 'PATCH', cookie: bod, body: { active: false } })).status, 403, 'BOD không khoá tài khoản');
    assert.equal((await req(`/api/users/${ids.admin2}`, { method: 'PATCH', cookie: bod, body: { team: 'X' } })).status, 403, 'BOD không sửa tài khoản Admin');
    assert.equal((await req(`/api/users/${ids.bod}`, { method: 'PATCH', cookie: bod, body: { role: 'sales' } })).status, 403, 'BOD không tự đổi vai trò');
    assert.equal((await req('/api/users', { method: 'POST', cookie: bod, body: { username: 'x.y', name: 'X Y', role: 'sales', password: PW } })).status, 403, 'BOD không tạo tài khoản');
    assert.equal((await req(`/api/users/${ids.sales2}`, { method: 'DELETE', cookie: bod, body: { confirm: 'sales.b' } })).status, 403, 'BOD không xoá tài khoản');
    assert.equal((await req(`/api/users/${ids.sales2}/username`, { method: 'PATCH', cookie: bod, body: { username: 'zz.zz' } })).status, 403, 'BOD không đổi tên đăng nhập');

    // ---------- Đổi tên đăng nhập (Admin)
    assert.equal((await req(`/api/users/${ids.sales}/username`, { method: 'PATCH', cookie: sales, body: { username: 'abc.def' } })).status, 403, 'nhân viên không đổi được');
    for (const bad of ['ab', 'Có Dấu', 'a b c', 'x'.repeat(41), 'ten@mien']) {
      r = await req(`/api/users/${ids.sales}/username`, { method: 'PATCH', cookie: admin, body: { username: bad } });
      assert.equal(r.status, 400, 'sai định dạng bị chặn: ' + bad);
    }
    r = await req(`/api/users/${ids.sales}/username`, { method: 'PATCH', cookie: admin, body: { username: 'MKT.C' } });
    assert.equal(r.status, 409, 'trùng tên đăng nhập (không phân biệt hoa thường) bị chặn');
    r = await req(`/api/users/${ids.sales}/username`, { method: 'PATCH', cookie: admin, body: { username: '  Sales.Moi ' } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.user.username, 'sales.moi');
    assert.equal((await loginRes('sales.a')).status, 401, 'tên cũ không đăng nhập được');
    const salesNew = await login('sales.moi');
    assert.equal((await req('/api/auth/me', { cookie: salesNew })).data.user.id, ids.sales, 'đăng nhập bằng tên mới');
    assert.equal((await req('/api/auth/me', { cookie: sales })).status, 200, 'phiên cũ vẫn dùng tiếp');

    // ---------- Xoá tài khoản (Admin)
    await req('/api/chat/admin/sync', { method: 'POST', cookie: admin });
    let boot = await req('/api/chat/bootstrap', { cookie: mkt });
    assert.equal(boot.status, 200, boot.text);
    const company = boot.data.channels.find(c => c.refType === 'company');
    const memberIds = async () => ((await req(`/api/chat/channels/${company.id}/members`, { cookie: admin })).data.members || []).map(m => m.id ?? m.userId);
    const before = await memberIds();
    assert.ok(before.includes(ids.mkt), 'MKT C đang ở nhóm Toàn công ty');
    assert.ok(before.includes(ids.bod), 'BOD trong nhóm Toàn công ty');
    const bodMem = (await req(`/api/chat/channels/${company.id}/members`, { cookie: admin })).data.members.find(m => m.id === ids.bod);
    assert.equal(bodMem.role, 'admin', 'BOD là quản trị nhóm Toàn công ty (được @Tất cả)');
    assert.equal((await req(`/api/users/${me.id}`, { method: 'DELETE', cookie: admin, body: { confirm: 'admin' } })).status, 400, 'không tự xoá chính mình');
    r = await req(`/api/users/${ids.mkt}`, { method: 'DELETE', cookie: admin, body: { confirm: 'sai.ten' } });
    assert.equal(r.status, 400, 'phải gõ đúng tên đăng nhập'); assert.match(r.data.error, /tên đăng nhập/);
    r = await req(`/api/users/${ids.mkt}`, { method: 'DELETE', cookie: admin, body: { confirm: 'MKT.C' } });
    assert.equal(r.status, 200, r.text);
    assert.ok(r.data.removed.sessions >= 1, 'đã gỡ phiên đăng nhập');
    assert.equal((await req('/api/auth/me', { cookie: mkt })).status, 401, 'phiên của tài khoản đã xoá hết hiệu lực');
    assert.equal((await loginRes('mkt.c')).status, 401, 'xoá xong không đăng nhập được');
    assert.ok(!(await req('/api/users', { cookie: admin })).data.users.some(u => u.id === ids.mkt), 'không còn trong danh sách');
    assert.ok(!(await memberIds()).includes(ids.mkt), 'đã gỡ khỏi nhóm Toàn công ty');
    // dữ liệu CRM ghi theo họ tên vẫn giữ
    st = await req('/api/state', { cookie: admin });
    assert.equal(st.data.data.leads.find(l => l.id === 502)?.mktOwner, 'MKT C', 'Lead ghi theo họ tên vẫn giữ');
    const audit = (await req('/api/audit?limit=50', { cookie: admin })).data.rows;
    assert.ok(audit.some(a => a.key === 'users' && a.action === 'delete' && /mkt\.c/.test(a.summary)), 'ghi nhật ký xoá');
    assert.ok(audit.some(a => a.key === 'users' && a.action === 'rename-username' && /sales\.a → sales\.moi/.test(a.summary)), 'ghi nhật ký đổi tên đăng nhập');

    // Admin cuối cùng: xoá Admin Hai được (còn admin), nhưng không bao giờ xoá được Admin cuối (Admin không tự xoá)
    r = await req(`/api/users/${ids.admin2}`, { method: 'DELETE', cookie: admin, body: { confirm: 'admin.hai' } });
    assert.equal(r.status, 200, r.text);
    const admins = (await req('/api/users', { cookie: admin })).data.users.filter(u => u.role === 'admin');
    assert.equal(admins.length, 1);
    assert.equal((await req(`/api/users/${me.id}`, { method: 'DELETE', cookie: admin, body: { confirm: 'admin' } })).status, 400, 'không xoá Admin cuối cùng');
    child.kill(); await sleep(300);
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(path.join(dataDir, 'goku-crm.sqlite'));
    assert.equal(db.prepare('SELECT COUNT(*) n FROM chat_members WHERE user_id=?').get(ids.mkt).n, 0, 'không còn là thành viên nhóm chat nào');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id=?').get(ids.mkt).n, 0);
    db.close();
  } finally { child.kill(); }
});
