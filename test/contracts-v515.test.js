// V5.15 · Hợp đồng: (1) Nghiệm thu thiếu trừ tiền & VAT đúng % của HĐ (kể cả HĐ nhập VAT bằng số tiền);
// (2) đợt thanh toán: "Hoá đơn nháp" → báo Kế toán → khách xác nhận → "Chờ thanh toán" (báo Kế toán xuất HĐ) → Kế toán tích
// "Đã thanh toán" ở phiếu thu → hợp đồng hiện "Đã thanh toán Đợt 1". Quyền: Sales phụ trách / Account / Admin hồ sơ / Kế toán / BOD.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { contractMoney } from '../server/workflow.js';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v515c-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', PMX_SCHEDULER: '0' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

test('V5.15 nghiệm thu thiếu: VAT giảm theo % thực của HĐ gốc (HĐ nhập VAT bằng số tiền) – máy chủ', () => {
  // HĐ 500tr, VAT tự nhập 40tr (8%) → thiếu 50tr theo % HĐ: VAT giảm 4tr; thiếu 10tr hạng mục KCT: không giảm VAT
  const rate = 40000000 * 100 / 500000000;
  const m = contractMoney({ grossValue: 500000000, discount: 0, vatRate: rate, acceptance: [{ kind: 'dec', amount: 50000000 }, { kind: 'dec', amount: 10000000, vatRate: 0 }], acceptanceTotal: -60000000 });
  assert.equal(m.value, 440000000); assert.equal(m.vatAmount, 36000000); assert.equal(m.total, 476000000); assert.equal(m.accVat, -4000000);
  // VAT lẻ: 37.777.777 / 500tr → thiếu 123.456.789 → VAT giảm làm tròn 9.327.... (cùng tỷ lệ)
  const r2 = 37777777 * 100 / 500000000, m2 = contractMoney({ grossValue: 500000000, discount: 0, vatRate: r2, acceptance: [{ kind: 'dec', amount: 123456789 }], acceptanceTotal: -123456789 });
  assert.equal(m2.vatAmount, Math.round((500000000 - 123456789) * r2 / 100));
  assert.ok(Math.abs(m2.vatAmount - (37777777 - 123456789 * 37777777 / 500000000)) <= 1);
});

test('V5.15 máy chủ: nghiệm thu thiếu "Theo % VAT HĐ" + luồng Hoá đơn nháp → Chờ thanh toán → Đã thanh toán', { skip: ok ? false : 'thiếu express' }, async () => {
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

    // ---- (1) nghiệm thu thiếu 20tr theo % VAT HĐ → VAT giảm 1.555.555 (tỷ lệ thực), dồn vào đợt chưa thu cuối
    r = await req(`/api/contracts51/${id}/acceptance`, { method: 'PUT', cookie: pa, body: { lines: [{ content: 'Thiếu 1 phim 60s', kind: 'dec', qty: 1, unitPrice: 20000000, amount: 20000000, vatRate: 'hd' }] } });
    assert.equal(r.status, 200, r.text);
    c = await contractOf(id);
    assert.equal(c.value, 80000000); assert.equal(c.vatAmount, Math.round(80000000 * rate / 100)); assert.equal(c.vatAmount, 6222222);
    assert.equal(c.total, 86222222); assert.equal(c.acceptance[0].vatRate, undefined, '"Theo % VAT HĐ" không lưu % riêng');
    assert.equal(Math.round(c.total * c.schedule[0].percent / 100), 53888889, 'đợt 1 giữ nguyên số tiền'); // 107.777.777 × 50%
    assert.equal(Math.round(c.total * c.schedule[1].percent / 100), 86222222 - 53888889, 'phần giảm trừ vào đợt chưa thu cuối');
    assert.equal((await req(`/api/contracts51/${id}/acceptance`, { method: 'PUT', cookie: pa, body: { lines: [{ content: 'quá lớn', kind: 'dec', amount: 150000000, vatRate: 'hd' }] } })).status, 400, 'không giảm quá giá trị HĐ');

    // ---- (2) Đợt 1 → Hoá đơn nháp: Sales khác không được; Sales phụ trách được → phiếu thu "request", việc + thông báo Kế toán
    const flow = (who, url, body = {}) => req('/api/contracts515/' + url, { method: 'POST', cookie: who, body });
    assert.equal((await flow(lan, `${id}/stages/1/draft-invoice`)).status, 403);
    r = await flow(th, `${id}/stages/1/draft-invoice`); assert.equal(r.status, 200, r.text);
    const rc = r.data.receipt; assert.equal(rc.step, 'request'); assert.equal(rc.amount, 53888889); assert.equal(rc.stageId, 1); assert.equal(rc.status, 'Chờ xác nhận');
    r = await flow(th, `${id}/stages/1/draft-invoice`); assert.equal(r.data.already, true, 'bấm lại không tạo trùng');
    await sleep(300);
    let s = await st();
    assert.ok((s.tasks || []).some(t => t.autoKey === `receipt-invoice-${rc.id}` && t.ownerRole === 'accountant' && !t.done), 'việc cho Kế toán: lập hoá đơn nháp');
    let n = await req('/api/notifications', { cookie: kt }); assert.ok(n.data.items.some(x => /Xuất hoá đơn nháp/.test(x.title)), 'Kế toán nhận thông báo');
    assert.ok((await contractOf(id)).payLog.some(x => /Đợt 1: báo Kế toán xuất hoá đơn nháp/.test(x.text)));

    // ---- khách xác nhận nháp → Chờ thanh toán + việc Kế toán xuất hoá đơn
    assert.equal((await flow(lan, `receipts/${rc.id}/customer-confirmed`)).status, 403);
    r = await flow(th, `receipts/${rc.id}/customer-confirmed`); assert.equal(r.status, 200, r.text); assert.equal(r.data.receipt.step, 'invoice_confirmed');
    await sleep(300); s = await st();
    assert.ok(s.tasks.some(t => t.autoKey === `inv515-issue-${rc.id}` && !t.done && t.ownerRole === 'accountant'));
    assert.ok(s.tasks.find(t => t.autoKey === `receipt-invoice-${rc.id}`).done, 'việc lập nháp tự đóng');
    n = await req('/api/notifications', { cookie: kt }); assert.ok(n.data.items.some(x => /Khách đã xác nhận hoá đơn nháp/.test(x.title)));

    // ---- Kế toán tích "Đã thanh toán" (xác nhận tiền về) trước khi xuất hoá đơn → đợt Đã thanh toán, HĐ ghi lịch sử, báo Sales
    let pt = await receiptOf(rc.id);
    r = await ops(kt, items('receipts', [{ ...pt, status: 'Đã xác nhận', receivedDate: '2026-11-12', confirmedBy: 'Kế toán Giả', confirmedAt: new Date().toISOString() }])); assert.equal(r.status, 200, r.text);
    await sleep(400); s = await st(); c = s.contracts.find(x => x.id === id);
    assert.ok(c.payLog.some(x => x.kind === 'paid' && /Đã thanh toán Đợt 1/.test(x.text)), JSON.stringify(c.payLog.slice(-3)));
    assert.equal(c.status, 'Đang thực hiện');
    assert.ok(s.tasks.find(t => t.autoKey === `inv515-issue-${rc.id}`).done, 'việc xuất hoá đơn đóng khi đã thanh toán');
    n = await req('/api/notifications', { cookie: th }); assert.ok(n.data.items.some(x => /Đã thanh toán Đợt 1/.test(x.title)), 'Sales phụ trách được báo');
    assert.equal((await flow(th, `${id}/stages/1/draft-invoice`)).status, 400, 'đợt đã thanh toán');
    r = await flow(th, `receipts/${rc.id}/customer-confirmed`); assert.equal(r.data.already, 'paid');

    // trạng thái đợt dùng chung (invoice-flow.js)
    const m = { exports: {} }; new Function('module', 'window', fs.readFileSync(path.join(root, 'public/assets/js/v58/payment-terms.js'), 'utf8'))(m, undefined);
    const f = { exports: {} }; new Function('module', 'window', fs.readFileSync(path.join(root, 'public/assets/js/v515/invoice-flow.js'), 'utf8'))(f, undefined);
    const rows = m.exports.stageRows(c, s.receipts);
    assert.equal(f.exports.stageFlow(c, rows[0], s.receipts).state, 'paid'); assert.equal(f.exports.stageFlow(c, rows[0], s.receipts).label, 'Đã thanh toán Đợt 1');
    assert.equal(f.exports.stageFlow(c, rows[1], s.receipts).state, 'none');
    // Đợt 2 qua Kế toán: không thuộc Sales khác; Kế toán chuyển → xuất hoá đơn → Chờ thanh toán
    r = await flow(kt, `${id}/stages/2/draft-invoice`); assert.equal(r.status, 200, r.text);
    s = await st(); let r2 = s.receipts.find(x => x.id === r.data.receipt.id);
    assert.equal(f.exports.stageFlow(c, m.exports.stageRows(c, s.receipts)[1], s.receipts).state, 'draft');
    r = await ops(kt, items('receipts', [{ ...r2, step: 'issued', invoiceNo: '0000123', invoiceDate: '2026-11-12' }])); assert.equal(r.status, 200, r.text);
    s = await st(); assert.equal(f.exports.stageFlow(c, m.exports.stageRows(c, s.receipts)[1], s.receipts).state, 'awaiting');
    // hợp đồng nháp không chuyển được
    r = await ops(th, items('deals', [{ ...deal, id: 902, status: 'Báo giá' }])); r = await ops(th, items('deals', [{ ...deal, id: 902, status: 'Chốt' }]));
    const c2 = await contractOf('hd_auto_902');
    if (c2 && (c2.schedule || []).length) assert.equal((await flow(th, `hd_auto_902/stages/${c2.schedule[0].id}/draft-invoice`)).status, 400);
  } finally { child.kill(); await sleep(150); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
