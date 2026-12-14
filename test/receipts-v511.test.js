// V5.11 · Phiếu thu lịch sử mất liên kết hợp đồng – 7 quy tắc:
// 1) phiếu cũ mất liên kết, KHÔNG đổi → không chặn thao tác hợp lệ của phiếu khác; 2) phiếu MỚI phải gắn HĐ tồn tại;
// 3) phiếu mất liên kết khi được sửa / gửi xác nhận → phải gắn HĐ hợp lệ; 4) không tự xoá phiếu, không tạo HĐ giả, không tự đổi contractId;
// 5) giữ kiểm tra quyền Kế toán, trạng thái HĐ, số tiền, tổng đã thu; 6) phiếu đã xác nhận không đổi khi không có chứng từ điều chỉnh;
// 7) cấm xoá hợp đồng đang có phiếu "Đã xác nhận".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('V5.11 phiếu thu lịch sử mất liên kết hợp đồng', { skip: ok ? false : 'thiếu express' }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v511-'));
  const port = 35000 + Math.floor(Math.random() * 20000), baseUrl = `http://127.0.0.1:${port}`;
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', LARK_APP_ID: '', ZALO_APP_ID: '' };
  let child;
  const start = async () => { child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'ignore', 'pipe'] }); for (let i = 0; i < 80; i++) { try { if ((await fetch(baseUrl + '/api/health')).status === 200) return; } catch {} await sleep(100); } };
  const stop = async () => { child.kill(); await new Promise(r => child.once('exit', r)); };
  const req = async (url, { method = 'GET', cookie = '', body } = {}) => { const r = await fetch(baseUrl + url, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json().catch(() => null) }; };
  const login = async u => (await fetch(baseUrl + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Password!123456' }) })).headers.get('set-cookie').split(';')[0];
  try {
    await start();
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    let admin = await login('admin');
    for (const [u, n, role] of [['ketoan.a', 'Kế toán A', 'accountant'], ['hoso.a', 'Hồ sơ A', 'project_admin'], ['sales.a', 'Sales A', 'sales']])
      assert.equal((await req('/api/users', { method: 'POST', cookie: admin, body: { username: u, name: n, role, password: 'Password!123456' } })).status, 200);
    const C = (id, extra = {}) => ({ id, code: 'HĐ-' + id, quote: 'QUOTE' + id.slice(1), customer: 'Khách ' + id, status: 'Đã ký', total: 100000000, value: 100000000, vatRate: '0', schedule: [{ id: 1, label: 'Thanh toán', percent: 100 }], ...extra });
    const R = (id, c, extra = {}) => ({ id, code: 'PT-' + id, contractId: c, amount: 10000000, status: 'Chờ xác nhận', date: '2026-11-01', payer: 'Khách', ...extra });
    let r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [
      { key: 'contracts', type: 'items', upserts: [C('c1'), C('c2'), C('c3'), C('c4', { status: 'Nháp' })] },
      { key: 'receipts', type: 'items', upserts: [R('r1', 'c1'), R('r2', 'c2'), R('r3', 'c2'), R('r4', 'c3'), R('r5', 'c1')] }] } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const kt0 = await login('ketoan.a');
    r = await req('/api/state/ops', { method: 'POST', cookie: kt0, body: { ops: [{ key: 'receipts', type: 'items', upserts: [{ ...R('r3', 'c2'), status: 'Đã xác nhận', confirmedBy: 'Kế toán cũ' }] }] } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    // ---- 7) cấm xoá HĐ có phiếu đã xác nhận (items.deletes và set thiếu bản ghi); HĐ còn phiếu chờ → không tự xoá phiếu
    r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'contracts', type: 'items', deletes: ['c2'] }] } });
    assert.equal(r.status, 400); assert.match(r.data.error, /Đã xác nhận.*PT-r3/);
    const cur = (await req('/api/state', { cookie: admin })).data.data;
    r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'contracts', type: 'set', value: cur.contracts.filter(c => c.id !== 'c2') }] } });
    assert.equal(r.status, 400, 'set thiếu HĐ cũng bị chặn'); assert.match(r.data.error, /Đã xác nhận/);
    r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'contracts', type: 'items', deletes: ['c3'] }] } });
    assert.equal(r.status, 400); assert.match(r.data.error, /còn 1 phiếu thu.*PT-r4/);
    // xoá HĐ lập nhầm KÈM phiếu chờ của nó trong cùng lần ghi (người dùng đồng ý) → được
    r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'contracts', type: 'items', deletes: ['c3'] }, { key: 'receipts', type: 'items', deletes: ['r4'] }] } });
    assert.equal(r.status, 200, JSON.stringify(r.data));

    // ---- tạo dữ liệu lịch sử mất liên kết (HĐ c2 đã bị xoá ở bản cũ): sửa thẳng CSDL khi máy chủ dừng
    await stop();
    const { DatabaseSync } = await import('node:sqlite');
    const sdb = new DatabaseSync(path.join(dataDir, 'goku-crm.sqlite'));
    sdb.prepare("UPDATE kv_items SET deleted=1 WHERE key='contracts' AND id='c2'").run(); sdb.close();
    await start();
    admin = await login('admin');
    const kt = await login('ketoan.a'), hs = await login('hoso.a'), sales = await login('sales.a');
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const get = async () => (await req('/api/state', { cookie: admin })).data.data;
    let st = await get();
    assert.ok(!st.contracts.some(c => c.id === 'c2') && st.receipts.some(x => x.id === 'r2') && st.receipts.some(x => x.id === 'r3'), 'có 2 phiếu mất liên kết');
    const r2 = st.receipts.find(x => x.id === 'r2'), r3 = st.receipts.find(x => x.id === 'r3');

    // ---- 1) phiếu cũ mất liên kết, không đổi → Kế toán xác nhận phiếu khác được (kể cả khi trình duyệt gửi kèm cả danh sách)
    r = await ops(kt, [{ key: 'receipts', type: 'items', upserts: [{ ...st.receipts.find(x => x.id === 'r1'), status: 'Đã xác nhận', confirmedBy: 'Kế toán A' }] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    st = await get();
    const reorder = o => Object.fromEntries(Object.keys(o).reverse().map(k => [k, o[k]])); // khác thứ tự khoá vẫn là "không đổi"
    r = await ops(hs, [{ key: 'receipts', type: 'set', value: st.receipts.map(x => x.id === 'r5' ? { ...x, note: 'Đợt 2' } : x.id === 'r2' ? reorder(x) : x) }]);
    assert.equal(r.status, 200, 'gửi cả danh sách (có phiếu mất liên kết không đổi) vẫn lưu được: ' + JSON.stringify(r.data));

    // ---- 2) phiếu MỚI phải gắn HĐ tồn tại; không tạo HĐ giả
    r = await ops(hs, [{ key: 'receipts', type: 'items', upserts: [R('r9', 'c2')] }]);
    assert.equal(r.status, 400); assert.match(r.data.error, /PT-r9 phải liên kết với hợp đồng tồn tại/);
    r = await ops(hs, [{ key: 'receipts', type: 'items', upserts: [R('r9', 'khong-co')] }]); assert.equal(r.status, 400);

    // ---- 3) phiếu mất liên kết khi SỬA / gửi XÁC NHẬN → phải gắn HĐ hợp lệ
    r = await ops(hs, [{ key: 'receipts', type: 'items', upserts: [{ ...r2, note: 'sửa ghi chú' }] }]);
    assert.equal(r.status, 400); assert.match(r.data.error, /PT-r2 phải liên kết với hợp đồng tồn tại/);
    r = await ops(kt, [{ key: 'receipts', type: 'items', upserts: [{ ...r2, status: 'Đã xác nhận', confirmedBy: 'Kế toán A' }] }]);
    assert.equal(r.status, 400); assert.match(r.data.error, /phải liên kết với hợp đồng tồn tại/);

    // ---- 6) phiếu ĐÃ XÁC NHẬN mất liên kết: không sửa / đổi trạng thái được
    r = await ops(kt, [{ key: 'receipts', type: 'items', upserts: [{ ...r3, status: 'Đã huỷ' }] }]); assert.equal(r.status, 400); assert.match(r.data.error, /đã xác nhận không được sửa/);
    r = await ops(hs, [{ key: 'receipts', type: 'items', upserts: [{ ...r3, contractId: 'c1' }] }]); assert.equal(r.status, 400); assert.match(r.data.error, /đã xác nhận không được sửa/);
    r = await ops(hs, [{ key: 'receipts', type: 'items', deletes: ['r3'] }]); assert.equal(r.status, 400, 'không xoá phiếu đã xác nhận');

    // ---- 5) giữ nguyên các kiểm tra khác
    r = await ops(hs, [{ key: 'receipts', type: 'items', upserts: [R('r10', 'c4')] }]); assert.equal(r.status, 200);
    r = await ops(kt, [{ key: 'receipts', type: 'items', upserts: [{ ...R('r10', 'c4'), status: 'Đã xác nhận' }] }]); assert.equal(r.status, 400); assert.match(r.data.error, /chưa ký hoặc đã hủy/);
    r = await ops(hs, [{ key: 'receipts', type: 'items', upserts: [{ ...R('r10', 'c4'), status: 'Đã xác nhận' }] }]); assert.equal(r.status, 400); assert.match(r.data.error, /Chỉ Kế toán/);
    r = await ops(hs, [{ key: 'receipts', type: 'items', upserts: [R('r11', 'c1', { amount: 0 })] }]); assert.equal(r.status, 400); assert.match(r.data.error, /lớn hơn 0/);
    r = await ops(hs, [{ key: 'receipts', type: 'items', upserts: [R('r12', 'c1', { amount: 95000000 })] }]); assert.equal(r.status, 200);
    r = await ops(kt, [{ key: 'receipts', type: 'items', upserts: [{ ...R('r12', 'c1', { amount: 95000000 }), status: 'Đã xác nhận' }] }]); assert.equal(r.status, 400); assert.match(r.data.error, /vượt tổng giá trị/);
    r = await ops(sales, [{ key: 'receipts', type: 'items', upserts: [R('r13', 'c1')] }]); assert.notEqual(r.status, 200, 'Sales không lập phiếu thu');

    // ---- 4) không tự xoá / đổi: phiếu lịch sử vẫn nguyên vẹn; "Dọn chứng từ còn sót" không xoá phiếu thu
    r = await req('/api/admin/reset-sample', { method: 'POST', cookie: admin, body: { mode: 'orphans' } });
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.kept.receipts, 2); assert.equal(r.data.removed.receipts, undefined);
    st = await get();
    assert.deepEqual(st.receipts.find(x => x.id === 'r2'), r2, 'r2 giữ nguyên'); assert.deepEqual(st.receipts.find(x => x.id === 'r3'), r3, 'r3 giữ nguyên');
    assert.ok(!st.contracts.some(c => c.id === 'c2'), 'không tạo HĐ giả');

    // ---- công cụ xử lý thủ công (Admin hồ sơ): liệt kê; chỉ phiếu CHỜ XÁC NHẬN được gắn lại / xoá, qua đúng kiểm tra của lõi
    assert.equal((await req('/api/receipts510/orphans', { cookie: sales })).status, 403);
    r = await req('/api/receipts510/orphans', { cookie: kt }); assert.equal(r.data.count, 2); assert.equal(r.data.canFix, false);
    assert.equal((await req('/api/receipts510/orphans/fix', { method: 'POST', cookie: kt, body: { id: 'r2', action: 'link', contractId: 'c1' } })).status, 403);
    r = await req('/api/receipts510/orphans/fix', { method: 'POST', cookie: hs, body: { id: 'r3', action: 'link', contractId: 'c1' } });
    assert.equal(r.status, 400); assert.match(r.data.error, /chứng từ điều chỉnh/);
    r = await req('/api/receipts510/orphans/fix', { method: 'POST', cookie: hs, body: { id: 'r2', action: 'link', contractId: 'c4' } });
    assert.equal(r.status, 200, 'gắn vào HĐ nháp vẫn được (chưa xác nhận tiền)'); assert.equal(r.data.count, 1);
    st = await get(); assert.equal(st.receipts.find(x => x.id === 'r2').contractId, 'c4'); assert.equal(st.receipts.find(x => x.id === 'r2').relinkedFrom, 'c2');
    r = await ops(kt, [{ key: 'receipts', type: 'items', upserts: [{ ...st.receipts.find(x => x.id === 'r2'), status: 'Đã xác nhận' }] }]);
    assert.equal(r.status, 400, 'sau khi gắn lại vẫn kiểm tra trạng thái HĐ'); assert.match(r.data.error, /chưa ký/);
  } finally { if (child && child.exitCode === null) child.kill(); }
});
