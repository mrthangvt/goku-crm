// V5.1 · Khách hàng gộp Người liên hệ: liên kết contacts[].customerId, deal.customerId / deal.contactId
// Kiểm tra giả định phân quyền ở MÁY CHỦ: nhân viên "Của mình" thấy người liên hệ của khách hàng mình được xem
// (khách mình phụ trách hoặc khách của cơ hội mình phụ trách – kể cả khi chỉ liên kết bằng customerId),
// không thấy / không sửa được liên hệ của khách hàng người khác.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v51-cust-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0' };
const expressInstalled = fs.existsSync(path.join(root, 'node_modules/express/index.js'));

async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, headers: r.headers, data: await r.text().then(t => { try { return JSON.parse(t); } catch { return t; } }) };
}

test('V5.1 khách hàng – người liên hệ – cơ hội', { skip: expressInstalled ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 100; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + JSON.stringify(r.data)); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    for (const [username, name] of [['sales.a', 'Sales A'], ['sales.b', 'Sales B']]) {
      const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role: 'sales', password: 'Password!123456', mustChange: false } });
      assert.equal(r.status, 200, JSON.stringify(r.data));
    }
    const ops = (cookie, o) => req('/api/state/ops', { method: 'POST', cookie, body: { ops: o } });
    let r = await ops(admin, [
      { key: 'customers', type: 'set', value: [
        { id: 1, name: 'KH riêng A', owner: 'Sales A' },
        { id: 2, name: 'KH đổi tên', owner: '' },           // chỉ liên kết với cơ hội của A qua customerId (tên trên cơ hội là tên cũ)
        { id: 3, name: 'KH của B', owner: 'Sales B' }] },
      { key: 'contacts', type: 'set', value: [
        { id: 11, name: 'Liên hệ 1', customerId: 1, primary: true },
        { id: 12, name: 'Liên hệ 2', customerId: 2 },
        { id: 13, name: 'Liên hệ 3', customerId: 3, owner: 'Sales B' },
        { id: 14, name: 'Liên hệ cũ', company: 'KH riêng A' }] },  // dữ liệu cũ: chỉ có tên công ty
      { key: 'deals', type: 'set', value: [
        { id: 21, name: 'Deal A', customer: 'Tên cũ', customerId: 2, contactId: 12, contact: 'Liên hệ 2', sales: 'Sales A', status: 'Brief', price: 0 },
        { id: 22, name: 'Deal B', customer: 'KH của B', customerId: 3, sales: 'Sales B', status: 'Brief', price: 0 }] }
    ]);
    assert.equal(r.status, 200, JSON.stringify(r.data));

    const A = await login('sales.a');
    const view = async c => (await req('/api/state', { cookie: c })).data.data;
    const ids = rows => (rows || []).map(x => x.id).sort((a, b) => a - b);
    let v = await view(A);
    assert.deepEqual(ids(v.customers), [1, 2], 'A thấy KH mình phụ trách + KH của cơ hội mình (qua customerId)');
    assert.deepEqual(ids(v.contacts), [11, 12, 14], 'A thấy liên hệ của các KH đó (kể cả liên hệ cũ ghép theo tên công ty)');
    const d21 = v.deals.find(d => d.id === 21);
    assert.equal(d21.customerId, 2); assert.equal(d21.contactId, 12);

    // A thêm liên hệ cho KH mình được xem, sửa liên hệ trong phạm vi, ghép liên hệ cũ vào customerId
    r = await ops(A, [{ key: 'contacts', type: 'items', upserts: [
      { id: 15, name: 'Liên hệ mới', customerId: 2, company: 'KH đổi tên', position: 'Kế toán', phone: '0901000000', owner: 'Sales A', primary: false },
      { id: 14, name: 'Liên hệ cũ', company: 'KH riêng A', customerId: 1 }], deletes: [] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    v = await view(A);
    assert.deepEqual(ids(v.contacts), [11, 12, 14, 15]);
    assert.equal(v.contacts.find(c => c.id === 14).customerId, 1);

    // A không sửa / xoá được liên hệ của KH người khác (máy chủ chặn dù trình duyệt gửi lên)
    r = await ops(A, [{ key: 'contacts', type: 'items', upserts: [{ id: 13, name: 'Sửa trộm', customerId: 3 }], deletes: [] }]);
    assert.ok(r.status === 400 || r.status === 403, JSON.stringify(r.data));
    assert.match(r.data.error, /Không có quyền sửa/);
    r = await ops(A, [{ key: 'contacts', type: 'items', upserts: [], deletes: ['13'] }]);
    assert.equal(r.status, 200);
    const all = await view(admin);
    assert.equal(all.contacts.find(c => c.id === 13).name, 'Liên hệ 3', 'liên hệ của B còn nguyên');

    // A cập nhật cơ hội: chọn KH / liên hệ trong hệ thống → customerId / contactId được lưu, tên giữ để tương thích
    r = await ops(A, [{ key: 'deals', type: 'items', upserts: [{ ...d21, customer: 'KH đổi tên', customerId: 2, contactId: 15, contact: 'Liên hệ mới' }], deletes: [] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const d = (await view(admin)).deals.find(x => x.id === 21);
    assert.deepEqual([d.customer, d.customerId, d.contact, d.contactId], ['KH đổi tên', 2, 'Liên hệ mới', 15]);

    // B không thấy KH / liên hệ của A
    const B = await login('sales.b');
    v = await view(B);
    assert.deepEqual(ids(v.customers), [3]);
    assert.deepEqual(ids(v.contacts), [13]);
  } finally {
    child.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
