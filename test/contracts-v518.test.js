// V5.18 · Hợp đồng: (1) nghiệm thu thiếu / phát sinh chọn "Khác…" = nhập VAT bằng SỐ TIỀN (vatFixed);
// (2) mỗi đợt thanh toán có nút "Báo Kế toán xuất hoá đơn nháp" và "Xuất hoá đơn chính thức". Dữ liệu thử là dữ liệu giả.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { contractMoney } from '../server/workflow.js';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v518c-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', PMX_SCHEDULER: '0' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

test('V5.18 máy chủ: nghiệm thu thiếu nhập VAT bằng số tiền + nút Báo Kế toán xuất hoá đơn nháp / Xuất hoá đơn chính thức ở từng đợt', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 200; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const cookieOf = async u => { const r = await fetch(baseUrl + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Password!123456' }) }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await cookieOf('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, r.text); };
    await mk('hoso', 'Admin hồ sơ', 'project_admin'); await mk('ketoan', 'Kế toán Giả', 'accountant'); await mk('thanh', 'Nguyễn Thành', 'sales'); await mk('tranlan', 'Trần Lan', 'sales');
    const [pa, kt, th, lan] = await Promise.all(['hoso', 'ketoan', 'thanh', 'tranlan'].map(cookieOf));
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const items = (key, ups) => [{ key, type: 'items', upserts: ups, deletes: [] }];
    const st = async () => (await req('/api/state', { cookie: admin })).data.data;
    const contractOf = async id => ((await st()).contracts || []).find(x => x.id === id);
    const receiptOf = async id => ((await st()).receipts || []).find(x => x.id === id);

    // Cơ hội chốt (Sales Thành) → HĐ 100tr; HĐ nhập VAT bằng số tiền 7.777.777
    const deal = { id: 901, name: 'Dự án giả – Tour 360', customer: 'Khách Giả', sales: 'Nguyễn Thành', status: 'Báo giá', price: 100000000, vat: '8' };
    let r = await ops(th, items('deals', [deal])); assert.equal(r.status, 200, r.text);
    r = await ops(th, items('deals', [{ ...deal, status: 'Chốt' }])); assert.equal(r.status, 200, r.text);
    const id = 'hd_auto_901'; let c = await contractOf(id); assert.ok(c);
    const rate = 7777777 * 100 / 100000000;
    r = await ops(pa, items('contracts', [{ ...c, status: 'Đã ký', signDate: '2026-11-01', docsComplete: true, grossValue: 100000000, discount: 0, vatManual: 7777777, vatRate: rate, value: 100000000, vatAmount: 7777777, total: 107777777,
      schedule: [{ id: 1, label: 'Đợt 1', percent: 50, due: '2026-11-20' }, { id: 2, label: 'Đợt 2', percent: 50, due: '' }] }]));
    assert.equal(r.status, 200, r.text); await sleep(250);

    const acc = l => req('/api/contracts51/' + id + '/acceptance', { method: 'PUT', cookie: pa, body: { lines: l } });
    // ---- (1) "Khác…" = nhập VAT bằng số tiền: thiếu 20tr, VAT giảm đúng 1.234.567 đ (không tính lại theo %)
    r = await acc([{ content: 'Thiếu 1 phim 60s', kind: 'dec', qty: 1, unitPrice: 20000000, amount: 20000000, vatFixed: 1234567, date: '2026-11-13' }]); assert.equal(r.status, 200, r.text);
    c = await contractOf(id); let ln = c.acceptance[0];
    assert.equal(ln.vatFixed, 1234567); assert.equal(ln.vatAmount, 1234567); assert.equal(ln.totalAmount, 21234567);
    assert.equal(Math.round(ln.amount * ln.vatRate / 100), 1234567, '% lưu kèm ra đúng số tiền');
    assert.equal(c.value, 80000000); assert.equal(c.vatAmount, 7777777 - 1234567); assert.equal(c.total, 80000000 + 7777777 - 1234567);
    assert.equal(contractMoney(c).vatAmount, 7777777 - 1234567, 'lõi tính lại vẫn đúng');
    assert.match(c.acceptanceLog.at(-1).text, /VAT 1\.234\.567/);
    // số lẻ khó: 33.333.333 với VAT 2.999.999 và 1 đ
    for (const [a, v] of [[33333333, 2999999], [7, 1], [999999999, 123456789], [20000000, 0], [20000000, 20000000]]) {
      r = await acc([{ id: ln.id, content: 'Thiếu', kind: 'dec', amount: a > 100000000 ? 20000000 : a, vatFixed: a > 100000000 ? 1 : v, date: '2026-11-13' }]); assert.equal(r.status, 200, r.text);
      const x = (await contractOf(id)).acceptance[0]; assert.equal(x.vatAmount, x.vatFixed); assert.equal(Math.round(x.amount * x.vatRate / 100), x.vatFixed);
    }
    // tiền VAT lớn hơn thành tiền → từ chối
    assert.equal((await acc([{ content: 'Sai', kind: 'dec', amount: 1000000, vatFixed: 1000001 }])).status, 400);
    // đổi lại sang % → bỏ vatFixed
    r = await acc([{ id: ln.id, content: 'Thiếu 1 phim 60s', kind: 'dec', amount: 20000000, vatRate: 8, date: '2026-11-13' }]); assert.equal(r.status, 200, r.text);
    ln = (await contractOf(id)).acceptance[0]; assert.equal(ln.vatFixed, undefined); assert.equal(ln.vatAmount, 1600000);
    // phát sinh tăng cũng nhập VAT bằng số tiền được
    r = await acc([{ content: 'Thêm 2 ảnh', kind: 'inc', amount: 5000000, vatFixed: 444444 }]); assert.equal(r.status, 200, r.text);
    c = await contractOf(id); assert.equal(c.vatAmount, 7777777 + 444444); assert.equal(c.total, 105000000 + 7777777 + 444444);
    r = await acc([]); assert.equal(r.status, 200, r.text); c = await contractOf(id); assert.equal(c.total, 107777777);

    // ---- (2) Đợt 1: nút "Báo Kế toán xuất hoá đơn nháp" rồi "Xuất hoá đơn chính thức"
    const tasks = async () => (await st()).tasks || [];
    r = await req(`/api/contracts515/${id}/stages/1/draft-invoice`, { method: 'POST', cookie: th, body: {} }); assert.equal(r.status, 200, r.text);
    const r1 = r.data.receipt; assert.equal(r1.step, 'request');
    r = await req(`/api/contracts515/${id}/stages/1/official-invoice`, { method: 'POST', cookie: th, body: {} }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.receipt.id, r1.id, 'dùng lại phiếu của đợt'); assert.equal(r.data.receipt.step, 'invoice_confirmed');
    await sleep(250); assert.ok((await tasks()).some(t => t.autoKey === 'inv515-issue-' + r1.id && !t.done && t.ownerRole === 'accountant'), 'việc Kế toán: xuất hoá đơn chính thức');
    // bấm lại → chỉ nhắc Kế toán, không tạo thêm phiếu
    r = await req(`/api/contracts515/${id}/stages/1/official-invoice`, { method: 'POST', cookie: th, body: {} }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.reminded, true); assert.equal(((await st()).receipts || []).filter(x => x.contractId === id).length, 1);
    assert.match((await contractOf(id)).payLog.at(-1).text, /nhắc Kế toán xuất hoá đơn chính thức/);

    // ---- (3) Đợt 2: bấm thẳng "Xuất hoá đơn chính thức" (không qua nháp) → phiếu ở bước chờ Kế toán xuất, đợt = Chờ thanh toán
    r = await req(`/api/contracts515/${id}/stages/2/official-invoice`, { method: 'POST', cookie: lan, body: {} }); assert.equal(r.status, 403, 'Sales không phụ trách');
    r = await req(`/api/contracts515/${id}/stages/2/official-invoice`, { method: 'POST', cookie: pa, body: {} }); assert.equal(r.status, 200, r.text);
    const r2 = r.data.receipt; assert.equal(r.data.official, true); assert.equal(r2.step, 'invoice_confirmed'); assert.equal(r2.stageId, 2); assert.ok(r2.invoiceConfirmedAt);
    assert.equal(r2.amount, 107777777 - r1.amount, 'đúng số tiền còn lại của đợt');
    await sleep(250); const t2 = (await tasks()).find(t => t.autoKey === 'inv515-issue-' + r2.id); assert.ok(t2 && !t2.done); assert.match(t2.text, /Xuất hoá đơn chính thức Đợt 2/);
    assert.match((await contractOf(id)).payLog.at(-1).text, /Đợt 2: báo Kế toán xuất hoá đơn chính thức/);
    // hợp đồng nháp / không tìm thấy đợt
    assert.equal((await req(`/api/contracts515/${id}/stages/99/official-invoice`, { method: 'POST', cookie: pa, body: {} })).status, 404);
    assert.equal((await req(`/api/contracts515/${id}/stages/2/official-invoice`, { method: 'POST', body: {} })).status, 401);
  } finally { child.kill('SIGTERM'); await sleep(150); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
