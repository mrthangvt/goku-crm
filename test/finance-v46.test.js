// V4.6 · Chiết khấu / refund, lịch thanh toán, hồ sơ hoá đơn, KPI & hoa hồng theo chính sách, quyền xem
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v46-'));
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

test('V4.6 hợp đồng, phiếu thu theo bước, KPI & hoa hồng', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env: { ...env, REMINDERS_ENABLED: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const ids = {};
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); ids[username] = r.data.user.id; };
    await mk('hoso', 'Admin hồ sơ', 'project_admin'); await mk('ketoan', 'Kế toán', 'accountant'); await mk('thanh', 'Nguyễn Thành', 'sales'); await mk('hong', 'Lê Hồng', 'sales');
    await mk('giamdoc', 'Giám đốc KD', 'sales_director'); await mk('mkt.a', 'MKT A', 'mkt_staff');
    const pa = await login('hoso'), kt = await login('ketoan'), th = await login('thanh'), ho = await login('hong'), gd = await login('giamdoc'), ma = await login('mkt.a');
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const items = (key, ups, dels = []) => [{ key, type: 'items', upserts: ups, deletes: dels }];
    const st = async c => (await req('/api/state', { cookie: c })).data.data;
    const set = (key, value) => [{ key, type: 'set', value }];

    // ---- Kế hoạch doanh số & chính sách
    const plan = { years: { 2026: { kpi: 1200000000, challengePct: 125, months: Array(12).fill(100000000), brands: [{ id: 'kame', name: 'Kame', pct: 20, services: [{ name: 'Ảnh', pct: 100, avg: 20000000 }] }, { id: 'goku', name: 'Goku', pct: 80, services: [{ name: 'Tour 360', pct: 100, avg: 400000000 }] }], people: [{ id: 'p1', name: 'Thành', userId: ids.thanh, weight: 50 }, { id: 'p2', name: 'Hồng', userId: ids.hong, weight: 30 }] } } };
    assert.equal((await ops(th, set('salesPlan', plan))).status, 400, 'Sales không sửa kế hoạch');
    assert.equal((await ops(gd, set('salesPlan', plan))).status, 200, 'Sales Director lập kế hoạch');
    assert.equal((await ops(gd, set('commissionPolicy', { enabled: true }))).status, 400, 'chính sách chỉ Admin');
    assert.equal((await st(ho)).salesPlan.years['2026'].people.map(p => p.name).join(), 'Hồng', 'Sales chỉ thấy phân bổ của mình');
    assert.equal((await st(gd)).salesPlan.years['2026'].people.length, 2);

    // ---- Hợp đồng có chiết khấu + refund
    const c1 = { id: 'hd1', code: 'HĐ-2026-001', customer: 'Sun Group', name: 'Phim TVC', sales: 'Nguyễn Thành', mktOwner: 'MKT A', grossValue: 120000000, discount: 20000000, refund: 10000000, value: 100000000, vatRate: '8', vatAmount: 8000000, total: 108000000, status: 'Đã ký', signDate: '2026-03-05', contractType: 'contract', invoiceRequired: true, dealType: 'auto',
      schedule: [{ id: 1, label: 'Tạm ứng', percent: 50, due: '2026-03-10', condition: 'sau ký' }, { id: 2, label: 'Nghiệm thu', percent: 50, due: '2026-04-20' }] };
    assert.equal((await ops(pa, items('contracts', [c1]))).status, 200);
    let tasks = (await st(admin)).tasks;
    assert.ok(tasks.some(t => t.autoKey === 'contract-stage-hd1-1' && t.due === '2026-03-10T09:00'), 'việc nhắc thu đợt 1 theo hạn');
    assert.ok(tasks.some(t => t.autoKey === 'contract-stage-hd1-2' && t.due === '2026-04-20T09:00'));

    // ---- Phiếu thu: hoá đơn nháp → CĐT xác nhận → xuất HĐ → tiền về
    const r1 = { id: 'pt1', code: 'PT-2026-001', contractId: 'hd1', stageId: 1, date: '2026-03-10', amount: 54000000, method: 'Chuyển khoản', payer: 'Sun Group', status: 'Chờ xác nhận', noInvoice: false, step: 'draft', invoiceDraftDate: '2026-03-06', invoiceConfirmDue: '2026-03-13' };
    assert.equal((await ops(kt, items('receipts', [r1]))).status, 400, 'Kế toán không lập phiếu thu');
    let r = await ops(pa, items('receipts', [r1])); assert.equal(r.status, 200, r.text);
    tasks = (await st(admin)).tasks;
    assert.ok(tasks.some(t => t.autoKey === 'receipt-invoice-pt1' && !t.done), 'việc xuất hoá đơn nháp');
    assert.ok(tasks.some(t => t.autoKey === 'receipt-invoice-confirm-pt1' && t.due === '2026-03-13T08:30'), 'việc nhắc CĐT xác nhận theo ngày hẹn');
    assert.ok(!tasks.some(t => t.autoKey === 'receipt-confirm-pt1'), 'chưa giao Kế toán xác nhận tiền khi còn ở bước hoá đơn');
    assert.ok(tasks.find(t => t.autoKey === 'contract-stage-hd1-1').done, 'đã lập hồ sơ đợt 1 → đóng việc nhắc thu');
    // Kế toán: cập nhật bước hoá đơn, không đổi số tiền
    assert.equal((await ops(kt, items('receipts', [{ ...r1, amount: 1 }]))).status, 400, 'Kế toán không đổi số tiền');
    const r1b = { ...r1, step: 'invoice_confirmed', invoiceConfirmedAt: '2026-03-12' };
    assert.equal((await ops(kt, items('receipts', [r1b]))).status, 200);
    tasks = (await st(admin)).tasks;
    assert.ok(tasks.find(t => t.autoKey === 'receipt-invoice-confirm-pt1').done, 'CĐT xác nhận → đóng nhắc');
    assert.equal((await ops(kt, items('receipts', [{ ...r1b, step: 'bogus' }]))).status, 400);
    const r1c = { ...r1b, step: 'issued', invoiceNo: '0000123', invoiceDate: '2026-03-12', invoiceLink: 'https://drive.example/hd123.pdf' };
    assert.equal((await ops(kt, items('receipts', [r1c]))).status, 200);
    tasks = (await st(admin)).tasks;
    assert.ok(tasks.some(t => t.autoKey === 'receipt-confirm-pt1' && !t.done), 'xuất hoá đơn xong → Kế toán chờ tiền về');
    // Kế toán xác nhận với ngày tiền về thực tế
    assert.equal((await ops(kt, items('receipts', [{ ...r1c, status: 'Đã xác nhận', receivedDate: '2026-03-15', confirmedBy: 'Kế toán', ref: 'FT123' }]))).status, 200);

    // ---- Hoa hồng Sales (theo KPI tháng 3: 90tr / mục tiêu 50tr = 180% → mức 3, New deal 11%)
    r = await req('/api/sales/commission', { cookie: th }); assert.equal(r.status, 200, r.text);
    const row = r.data.rows.find(x => x.contractId === 'hd1' && x.kind === 'Sales');
    assert.equal(row.base, 90000000, 'trừ chiết khấu & refund, trước VAT'); assert.equal(row.type, 'new'); assert.equal(row.month, '2026-03'); assert.equal(row.tier, 2); assert.equal(row.rate, 11);
    assert.equal(row.planned, 9900000); assert.equal(row.earned, Math.round(54000000 * 90 / 108 * 0.11));
    assert.ok(!r.data.rows.some(x => x.kind === 'Giám đốc'), 'Sales không thấy dòng của GĐ');
    assert.equal((await req('/api/sales/commission', { cookie: admin })).status, 403, 'Quản trị không xem hoa hồng Sales');
    assert.equal((await req('/api/sales/commission', { cookie: ma })).status, 403, 'MKT không xem hoa hồng Sales');
    assert.equal((await req('/api/sales/commission', { cookie: ho })).data.rows.length, 0, 'Sales khác không thấy');
    r = await req('/api/sales/commission', { cookie: gd }); assert.equal(r.data.rows.length, 1); assert.equal(r.data.rows[0].kind, 'Giám đốc'); assert.equal(r.data.rows[0].planned, 1350000);
    r = await req('/api/sales/commission?from=2026-03-01&to=2026-03-31', { cookie: kt }); assert.equal(r.data.rows.length, 2, 'Kế toán xem để chi trả');
    // ---- Hoa hồng MKT: chỉ MKT, trừ refund
    assert.equal((await req('/api/mkt/commission', { cookie: admin })).status, 403, 'Quản trị không xem hoa hồng MKT');
    assert.equal((await req('/api/mkt/commission', { cookie: th })).status, 403, 'Sales không xem hoa hồng MKT');
    await ops(admin, set('mktCommission', { v41: true, enabled: true, basis: 'net', defaultRate: 5 }));
    r = await req('/api/mkt/commission', { cookie: ma }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.rows[0].base, 90000000); assert.equal(r.data.rows[0].commissionAll, Math.round(54000000 * 90 / 108 * 0.05));
    // tỷ lệ MKT riêng hợp đồng
    // V5.1: Admin hồ sơ không còn đặt được % (bị ẩn & giữ nguyên tại máy chủ) – chỉ Sales Director sửa qua API hợp đồng
    await ops(pa, items('contracts', [{ ...(await st(pa)).contracts.find(c => c.id === 'hd1'), mktRate: 3 }]));
    assert.equal((await req('/api/mkt/commission', { cookie: ma })).data.rows[0].rate, 5, 'Admin hồ sơ không đổi được % MKT');
    assert.equal((await req('/api/contracts51/hd1/commission', { method: 'POST', cookie: gd, body: { mktRate: 3 } })).status, 200);
    assert.equal((await req('/api/mkt/commission', { cookie: ma })).data.rows[0].rate, 3);
    // ---- Renewal: cùng khách trong 9 tháng
    await ops(pa, items('contracts', [{ id: 'hd2', code: 'HĐ-2026-002', customer: 'Sun Group', sales: 'Nguyễn Thành', grossValue: 50000000, discount: 0, refund: 0, value: 50000000, vatRate: '8', vatAmount: 4000000, total: 54000000, status: 'Đã ký', signDate: '2026-08-01', schedule: [{ id: 1, label: '100%', percent: 100, due: '2026-08-05' }] }]));
    r = await req('/api/sales/commission', { cookie: th });
    const r2 = r.data.rows.find(x => x.contractId === 'hd2'); assert.equal(r2.type, 'renewal'); assert.equal(r2.tier, 1, '50tr / 50tr = 100% → Đạt KPI'); assert.equal(r2.rate, 7, 'Renewal mức Đạt KPI = 7%');
    // ---- KPI
    r = await req('/api/sales/kpi?year=2026', { cookie: th }); assert.equal(r.data.scope, 'own'); assert.equal(r.data.people.length, 1); assert.equal(r.data.people[0].months[2], 90000000); assert.equal(r.data.people[0].targets[2], 50000000);
    r = await req('/api/sales/kpi?year=2026', { cookie: gd }); assert.equal(r.data.scope, 'all'); assert.equal(r.data.company[2], 90000000); assert.equal(r.data.mkt.length, 2);
    r = await req('/api/sales/kpi?year=2026', { cookie: ma }); assert.equal(r.data.scope, 'mkt'); assert.ok(!r.data.people, 'MKT không thấy KPI từng Sales');
    // ---- Chi hoa hồng: Kế toán và Admin (V5.20); vai trò khác bị chặn
    assert.equal((await ops(th, items('commissionPayouts', [{ id: 'x0', person: 'Nguyễn Thành', kind: 'Sales', amount: 1000000 }]))).status, 400);
    assert.equal((await ops(kt, items('commissionPayouts', [{ id: 'x1', person: 'Nguyễn Thành', kind: 'Sales', amount: 1000000, date: '2026-04-01' }]))).status, 200);
    assert.ok((await st(admin)).commissionPayouts, 'V5.20: Quản trị thấy lịch sử chi hoa hồng');
    assert.equal((await req('/api/sales/commission', { cookie: th })).data.totals.paid, 1000000);
    // ---- Dự án không ký HĐ, không hoá đơn
    await ops(pa, items('contracts', [{ id: 'tt1', code: 'TT-2026-001', customer: 'Anh Minh', sales: 'Lê Hồng', contractType: 'nocontract', invoiceRequired: false, grossValue: 20000000, discount: 0, refund: 0, value: 20000000, vatRate: 'KCT', vatAmount: 0, total: 20000000, status: 'Đã ký', signDate: '2026-05-02', schedule: [{ id: 1, label: '100%', percent: 100, due: '2026-05-05' }] }]));
    assert.equal((await ops(pa, items('receipts', [{ id: 'pt9', code: 'PT-2026-009', contractId: 'tt1', stageId: 1, date: '2026-05-05', amount: 20000000, method: 'Chuyển khoản cá nhân', status: 'Chờ xác nhận', noInvoice: true, step: 'paid' }]))).status, 200);
    tasks = (await st(admin)).tasks;
    assert.ok(tasks.some(t => t.autoKey === 'receipt-confirm-pt9'), 'không hoá đơn → giao Kế toán xác nhận tiền ngay');
    assert.ok(!tasks.some(t => t.autoKey === 'receipt-invoice-pt9'));
    // ---- Nhắc việc hằng ngày
    await ops(pa, items('receipts', [{ id: 'pt3', code: 'PT-2026-003', contractId: 'hd1', stageId: 2, date: '2026-04-20', amount: 54000000, status: 'Chờ xác nhận', step: 'draft', invoiceConfirmDue: '2026-04-11' }]));
    r = await req('/api/reminders/run', { method: 'POST', cookie: admin, body: { day: '2026-04-10' } }); assert.equal(r.status, 200, r.text); assert.ok(r.data.sent >= 2, JSON.stringify(r.data));
    r = await req('/api/notifications?limit=20', { cookie: pa }); assert.ok(JSON.stringify(r.data).includes('xác nhận hoá đơn'), r.text.slice(0, 300));
    assert.equal((await req('/api/reminders/run', { method: 'POST', cookie: pa, body: {} })).status, 403);
  } finally { child.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
