// V3.7 · Phân quyền dữ liệu theo người / phòng / toàn bộ (kiểm tra ở máy chủ)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v372-reset-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '' };
const expressInstalled = fs.existsSync(path.join(root, 'node_modules/express/index.js'));

async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, headers: r.headers, data: await r.text().then(t => { try { return JSON.parse(t); } catch { return t; } }) };
}

test('V3.7.2 xoá dữ liệu mẫu trên máy chủ, kể cả phiếu thu đã xác nhận; dọn chứng từ mồ côi', { skip: expressInstalled ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'ketoan', 'Kế toán', 'Password!123456', 'accountant'], { cwd: root, env, stdio: 'pipe' });
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'sy.pham', 'Phạm Tiến Sỹ', 'Password!123456', 'sales'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => (await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } })).headers.get('set-cookie').split(';')[0];
    const admin = await login('admin'), kt = await login('ketoan');
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const seed = async () => {
      assert.equal((await ops(admin, [{ key: 'contracts', type: 'set', value: [{ id: 'hd1', code: 'HĐ1', status: 'Đã ký', total: 100, sales: 'Phạm Tiến Sỹ' }] }, { key: 'deals', type: 'set', value: [{ id: 1, sales: 'Demo' }] }, { key: 'target', type: 'set', value: { Demo: 1 } }])).status, 200);
      assert.equal((await ops(admin, [{ key: 'receipts', type: 'items', upserts: [{ id: 'p1', contractId: 'hd1', amount: 50, status: 'Chờ xác nhận' }], deletes: [] }])).status, 200);
      assert.equal((await ops(kt, [{ key: 'receipts', type: 'items', upserts: [{ id: 'p1', contractId: 'hd1', amount: 50, status: 'Đã xác nhận' }], deletes: [] }])).status, 200);
    };
    await seed();
    // Cách cũ (trình duyệt tự xoá): phiếu thu đã xác nhận bị chặn → còn sót
    assert.equal((await ops(admin, [{ key: 'receipts', type: 'set', value: [] }])).status, 400);
    // V5.11: không xoá được hợp đồng đang có phiếu thu "Đã xác nhận" → không sinh phiếu thu mồ côi
    const rc = await ops(admin, [{ key: 'contracts', type: 'set', value: [] }]);
    assert.equal(rc.status, 400); assert.match(rc.data.error, /Đã xác nhận/);
    const state = async () => (await req('/api/state', { cookie: admin })).data.data;
    assert.deepEqual([(await state()).receipts.length, (await state()).contracts.length], [1, 1]);
    // "Dọn chứng từ còn sót" (V5.11) không bao giờ xoá phiếu thu / chi hoa hồng
    let r = await req('/api/admin/reset-sample', { method: 'POST', cookie: admin, body: { mode: 'orphans' } });
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.removed.receipts, undefined); assert.equal(r.data.kept.receipts, 0);
    assert.equal((await state()).receipts.length, 1);
    assert.ok(fs.existsSync(path.join(dataDir, 'backups', r.data.backup)), 'sao lưu trước khi dọn');
    // Xoá toàn bộ dữ liệu mẫu (cụm từ xác nhận) – vẫn xoá cả phiếu thu đã xác nhận như trước
    assert.equal((await req('/api/admin/reset-sample', { method: 'POST', cookie: kt, body: { confirm: 'XOA DU LIEU MAU' } })).status, 403);
    assert.equal((await req('/api/admin/reset-sample', { method: 'POST', cookie: admin, body: { confirm: 'sai' } })).status, 400);
    r = await req('/api/admin/reset-sample', { method: 'POST', cookie: admin, body: { confirm: 'XOA DU LIEU MAU' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const st = await state();
    assert.deepEqual([st.receipts.length, st.contracts.length, st.deals.length], [0, 0, 0]);
    assert.deepEqual(st.target, {}); assert.deepEqual(st.sales, ['Tất cả Sales', 'Phạm Tiến Sỹ']); assert.ok(st.g32RealData.since);
  } finally {
    child.kill('SIGTERM');
    await new Promise(r => { child.once('exit', r); setTimeout(r, 2000); });
    fs.rmSync(dataDir, { recursive: true, force: true });
    if (err) process.stderr.write(err.slice(0, 1500));
  }
});
