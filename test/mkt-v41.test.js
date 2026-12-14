// V4.1 · Phòng Marketing: tách dữ liệu theo nhân viên, kế hoạch có file + duyệt, hoa hồng MKT tự động
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v41-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body, raw } = {}) {
  const headers = { ...(cookie ? { Cookie: cookie } : {}) };
  if (body) headers['Content-Type'] = 'application/json';
  if (raw) headers['Content-Type'] = 'application/octet-stream';
  const r = await fetch(baseUrl + url, { method, headers, body: raw || (body ? JSON.stringify(body) : undefined) });
  const t = await r.text();
  return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

test('V4.1 Phòng Marketing', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const ids = {};
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); ids[username] = r.data.user.id; };
    await mk('mkt.lead', 'MKT Lead', 'mkt_lead'); await mk('mkt.a', 'MKT A', 'mkt_staff'); await mk('mkt.b', 'MKT B', 'mkt_staff'); await mk('sales.a', 'Sales A', 'sales'); await mk('ketoan', 'Kế toán', 'accountant');
    const kt = await login('ketoan'), lead = await login('mkt.lead'), a = await login('mkt.a'), b = await login('mkt.b'), sa = await login('sales.a');
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const items = (key, ups, dels = []) => [{ key, type: 'items', upserts: ups, deletes: dels }];
    const st = async c => (await req('/api/state', { cookie: c })).data.data;

    // ---- Giao việc
    assert.equal((await ops(a, items('mktTasks', [{ id: 't1', title: 'Viết bài Goku', owner: 'MKT A', brand: 'Goku', status: 'Chưa bắt đầu' }]))).status, 200);
    let r = await ops(a, items('mktTasks', [{ id: 't2', title: 'Giao cho B', owner: 'MKT B' }]));
    assert.equal(r.status, 400); assert.match(r.data.error, /chính mình/);
    assert.equal((await ops(lead, items('mktTasks', [{ id: 't3', title: 'Chạy Ads Kame', owner: 'MKT B', brand: 'Kame', status: 'Chưa bắt đầu' }]))).status, 200);
    assert.deepEqual((await st(a)).mktTasks.map(t => t.id), ['t1'], 'A chỉ thấy việc của A');
    assert.deepEqual((await st(b)).mktTasks.map(t => t.id), ['t3'], 'B chỉ thấy việc của B');
    assert.equal((await st(lead)).mktTasks.length, 2, 'Trưởng phòng thấy cả phòng');
    assert.equal((await st(sa)).mktTasks.length, 0, 'Sales không thấy việc MKT');
    const t3 = (await st(b)).mktTasks[0];
    assert.equal((await ops(b, items('mktTasks', [{ ...t3, status: 'Đang làm', progress: 40, result: 'đã lên camp' }]))).status, 200);
    r = await ops(b, items('mktTasks', [{ ...t3, title: 'Đổi tên' }])); assert.equal(r.status, 400);
    assert.equal((await ops(b, items('mktTasks', [], ['t3']))).status, 400, 'nhân viên không xoá việc được giao');
    assert.equal((await ops(b, items('mktTasks', [{ id: 't1', title: 'Chen việc A', owner: 'MKT B' }]))).status, 400, 'không sửa việc người khác');

    // ---- Kế hoạch & duyệt
    const plan = { id: 'p1', name: 'Facebook Ads tháng 11', brand: 'Goku', owner: 'MKT A', start: '2026-11-01', end: '2026-11-30', budget: 10000000, status: 'Nháp', files: [] };
    assert.equal((await ops(a, items('mktPlans', [plan]))).status, 200);
    r = await ops(a, items('mktPlans', [{ ...plan, status: 'Chờ duyệt' }])); assert.equal(r.status, 400); assert.match(r.data.error, /file đính kèm/);
    r = await req('/api/files?name=' + encodeURIComponent('virus.exe'), { method: 'POST', cookie: a, raw: Buffer.from('MZ') }); assert.equal(r.status, 400);
    r = await req('/api/files?name=' + encodeURIComponent('KeHoach FB.pdf'), { method: 'POST', cookie: a, raw: Buffer.from('%PDF-1.4 kế hoạch') });
    assert.equal(r.status, 200, r.text); const file = r.data.file;
    r = await ops(a, items('mktPlans', [{ ...plan, files: [{ id: 'fake' }], status: 'Chờ duyệt' }])); assert.equal(r.status, 400, 'file giả bị chặn');
    assert.equal((await ops(a, items('mktPlans', [{ ...plan, files: [file], status: 'Chờ duyệt' }]))).status, 200);
    await sleep(150);
    assert.ok((await req('/api/notifications', { cookie: admin })).data.items.some(n => n.ref?.type === 'mktPlan'), 'Admin nhận thông báo chờ duyệt');
    assert.equal((await st(b)).mktPlans.length, 0, 'B không thấy kế hoạch của A');
    assert.equal((await req('/api/files/' + file.id, { cookie: b })).status, 404, 'B không mở được file của A');
    let p1 = (await st(lead)).mktPlans[0];
    r = await ops(lead, items('mktPlans', [{ ...p1, status: 'Đã duyệt' }])); assert.equal(r.status, 400, 'Trưởng phòng chưa được giao quyền duyệt');
    p1 = (await st(admin)).mktPlans[0];
    r = await ops(admin, items('mktPlans', [{ ...p1, status: 'Đã duyệt' }])); assert.equal(r.status, 400); assert.match(r.data.error, /mở xem hết file/);
    r = await req('/api/files/' + file.id, { cookie: admin }); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /pdf/); assert.match(r.headers.get('content-disposition'), /inline/);
    assert.ok((await req('/api/files-viewed?ids=' + file.id, { cookie: admin })).data.viewed[file.id]);
    r = await ops(admin, items('mktPlans', [{ ...p1, status: 'Cần sửa' }])); assert.equal(r.status, 400, 'trả lại phải có lý do');
    assert.equal((await ops(admin, items('mktPlans', [{ ...p1, status: 'Đã duyệt', reviewedBy: 'giả mạo' }]))).status, 200);
    p1 = (await st(a)).mktPlans[0];
    assert.equal(p1.reviewedBy, 'Quản trị'); assert.ok(p1.history.some(h => /Duyệt/.test(h.text)));
    await sleep(150);
    assert.ok((await req('/api/notifications', { cookie: a })).data.items.some(n => n.ref?.type === 'mktPlan' && /duyệt/.test(n.title)));
    r = await ops(a, items('mktPlans', [{ ...p1, budget: 99000000 }])); assert.equal(r.status, 400, 'đã duyệt không sửa ngân sách');
    assert.equal((await ops(a, items('mktPlans', [{ ...p1, status: 'Đang chạy', actualCost: 4000000 }]))).status, 200);
    assert.equal((await ops(a, items('mktPlans', [], ['p1']))).status, 400, 'không xoá kế hoạch đã duyệt');
    // phân công: chỉ Trưởng phòng / Admin; quyền duyệt chỉ Admin giao
    assert.equal((await ops(a, [{ key: 'mktTeam', type: 'set', value: { brands: ['Goku'] } }])).status, 400);
    assert.equal((await ops(lead, [{ key: 'mktTeam', type: 'set', value: { brands: ['Goku', 'Kame'], staff: { 'MKT A': { brands: ['Goku'] } } } }])).status, 200);
    assert.equal((await ops(lead, [{ key: 'mktTeam', type: 'set', value: { brands: ['Goku', 'Kame'], leadCanApprove: true } }])).status, 400);
    assert.equal((await ops(admin, [{ key: 'mktTeam', type: 'set', value: { brands: ['Goku', 'Kame'], staff: { 'MKT A': { brands: ['Goku'] } }, leadCanApprove: true } }])).status, 200);
    assert.equal((await req('/api/mkt/meta', { cookie: lead })).data.canApprove, true);
    assert.equal((await req('/api/mkt/meta', { cookie: a })).data.staff.length, 1, 'nhân viên chỉ thấy chính mình');
    assert.equal((await req('/api/mkt/meta', { cookie: lead })).data.staff.length, 3);

    // ---- Mục tiêu
    assert.equal((await ops(a, items('mktGoals', [{ id: 'g0', month: '2026-11', owner: 'MKT A', leads: 999 }]))).status, 400);
    assert.equal((await ops(lead, items('mktGoals', [{ id: 'g1', month: '2026-11', owner: 'MKT A', leads: 40 }, { id: 'g2', month: '2026-11', owner: 'MKT B', leads: 20 }]))).status, 200);
    assert.deepEqual((await st(a)).mktGoals.map(g => g.id), ['g1']);

    // ---- Hoa hồng MKT
    assert.equal((await ops(lead, [{ key: 'mktCommission', type: 'set', value: { v41: true, defaultRate: 50 } }])).status, 400, 'chỉ Admin cài tỷ lệ');
    assert.equal((await ops(admin, [{ key: 'mktCommission', type: 'set', value: { v41: true, enabled: true, basis: 'net', defaultRate: 5, brandRates: { Kame: 4 } } }])).status, 200);
    assert.equal((await ops(a, items('leads', [{ id: 501, name: 'Sun Group – Phim TVC', mktOwner: 'MKT A', brand: 'Goku', sales: 'Sales A', status: 'Mới', created: '2026-11-02' }]))).status, 200);
    await ops(admin, items('deals', [{ id: 601, name: 'Sun Group – Phim TVC', customer: 'Sun Group', sales: 'Sales A', leadId: 501, status: 'Chốt', price: 100000000 }]));
    await ops(admin, items('contracts', [{ id: 'hd1', code: 'HĐ-2026-001', dealId: 601, customer: 'Sun Group', sales: 'Sales A', value: 100000000, vatRate: '8', vatAmount: 8000000, total: 108000000, status: 'Đã ký' }]));
    const rc = (id, date, amount) => ({ id, code: id, contractId: 'hd1', date, amount, status: 'Chờ xác nhận' });
    r = await ops(admin, items('receipts', [rc('pt1', '2026-11-10', 54000000), rc('pt2', '2026-11-12', 20000000)]));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    r = await ops(kt, items('receipts', [{ ...rc('pt1', '2026-11-10', 54000000), status: 'Đã xác nhận' }]));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const sa_ = await st(a); assert.equal((sa_.contracts || []).length, 0, 'MKT không xem hợp đồng'); assert.equal((sa_.receipts || []).length, 0, 'MKT không xem phiếu thu');
    r = await req('/api/mkt/commission?from=2026-11-01&to=2026-11-30', { cookie: a });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.rows.length, 1);
    assert.equal(r.data.rows[0].collected, 50000000, 'trước VAT'); assert.equal(r.data.rows[0].rate, 5); assert.equal(r.data.rows[0].commission, 2500000);
    assert.equal(r.data.rows[0].code, undefined, 'không lộ số hợp đồng');
    assert.equal((await req('/api/mkt/commission', { cookie: b })).data.rows.length, 0, 'B không thấy hoa hồng của A');
    assert.equal((await req('/api/mkt/commission', { cookie: lead })).data.people[0].commissionAll, 2500000);
    assert.equal((await req('/api/mkt/commission?from=2026-12-01&to=2026-12-31', { cookie: a })).data.rows[0].commission, 0, 'ngoài kỳ');
    assert.equal((await req('/api/mkt/commission', { cookie: sa })).status, 403);
    // tiền về thêm → tự cộng
    assert.equal((await ops(kt, items('receipts', [{ ...rc('pt2', '2026-11-12', 20000000), status: 'Đã xác nhận' }]))).status, 200);
    r = await req('/api/mkt/commission', { cookie: a }); assert.equal(r.data.totals.commissionAll, Math.round(74000000 * 100 / 108 * 0.05));
    // tỷ lệ riêng nhân viên
    await ops(admin, [{ key: 'mktCommission', type: 'set', value: { v41: true, defaultRate: 5, staffRates: { [ids['mkt.a']]: 10 } } }]);
    assert.equal((await req('/api/mkt/commission', { cookie: a })).data.rows[0].rate, 10);
  } finally { child.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
