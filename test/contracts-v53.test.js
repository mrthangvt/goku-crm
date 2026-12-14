// V5.3 · Phát sinh nghiệm thu có số lượng / đơn giá / % VAT riêng từng dòng → tổng HĐ + phát sinh, đã thanh toán, còn lại;
// quyền sửa kiểm tra tại máy chủ; dữ liệu phát sinh V5.1 (không có % VAT) vẫn tính đúng theo % VAT hợp đồng.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v53c-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const headers = { ...(cookie ? { Cookie: cookie } : {}) };
  if (body) headers['Content-Type'] = 'application/json';
  const r = await fetch(baseUrl + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  return { status: r.status, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

test('V5.3 hợp đồng: phát sinh có VAT từng dòng, tổng + đã thanh toán + còn lại, quyền, dữ liệu cũ', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env: { ...env, REMINDERS_ENABLED: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const cookieOf = async u => { const r = await fetch(baseUrl + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Password!123456' }) }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await cookieOf('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); };
    await mk('hoso', 'Admin hồ sơ', 'project_admin'); await mk('ketoan', 'Kế toán', 'accountant'); await mk('thanh', 'Nguyễn Thành', 'sales'); await mk('giamdoc', 'Giám đốc KD', 'sales_director');
    const [pa, kt, th, gd] = await Promise.all(['hoso', 'ketoan', 'thanh', 'giamdoc'].map(cookieOf));
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const items = (key, ups) => [{ key, type: 'items', upserts: ups, deletes: [] }];
    const st = async c => (await req('/api/state', { cookie: c })).data.data;
    const contractOf = async (c, id) => ((await st(c)).contracts || []).find(x => x.id === id);
    const put = (who, id, lines) => req(`/api/contracts51/${id}/acceptance`, { method: 'PUT', cookie: who, body: { lines } });
    const sum = async (who, id) => { const r = await req(`/api/contracts51/${id}/summary`, { cookie: who }); assert.equal(r.status, 200, r.text); return r.data.summary; };

    // Cơ hội chốt → hợp đồng 100tr, VAT 8% → 108tr
    const deal = { id: 601, name: 'Masterise – Phim dự án', customer: 'Masterise', sales: 'Nguyễn Thành', status: 'Báo giá', price: 100000000, vat: '8' };
    let r = await ops(th, items('deals', [deal])); assert.equal(r.status, 200, r.text);
    r = await ops(th, items('deals', [{ ...deal, status: 'Chốt' }])); assert.equal(r.status, 200, r.text);
    const id = 'hd_auto_601';
    let c = await contractOf(admin, id); assert.ok(c); assert.equal(c.total, 108000000);
    // ký + lịch 2 đợt 50/50
    r = await ops(pa, items('contracts', [{ ...c, status: 'Đã ký', signDate: '2026-10-01', schedule: [{ id: 1, label: 'Tạm ứng', percent: 50, due: '2026-10-05' }, { id: 2, label: 'Nghiệm thu', percent: 50, due: '2026-12-01' }] }])); assert.equal(r.status, 200, r.text);

    // ---- quyền: chỉ Admin / Admin hồ sơ (như V5.1)
    const lines = [
      { content: 'Thêm 3 góc render', kind: 'inc', qty: 3, unitPrice: 5000000, vatRate: 10, date: '2026-10-20' },
      { content: 'Bớt flycam', kind: 'dec', amount: 2000000, vatRate: 8 }
    ];
    for (const who of [th, kt, gd]) assert.equal((await put(who, id, lines)).status, 403, 'không có quyền sửa phát sinh');
    assert.equal((await contractOf(admin, id)).acceptanceTotal, undefined, 'không ghi được gì');
    assert.equal((await put(pa, id, [{ content: 'X', kind: 'inc', qty: 1, unitPrice: 1000, vatRate: 150 }])).status, 400, '% VAT ngoài 0–100');
    assert.equal((await put(pa, id, [{ content: 'X', kind: 'inc', qty: -2, unitPrice: 1000 }])).status, 400, 'số lượng âm');

    // ---- thêm dòng có VAT
    r = await put(pa, id, lines); assert.equal(r.status, 200, r.text);
    c = r.data.contract;
    assert.equal(c.acceptance[0].amount, 15000000, 'SL × đơn giá'); assert.equal(c.acceptance[0].vatAmount, 1500000); assert.equal(c.acceptance[0].totalAmount, 16500000);
    assert.equal(c.acceptance[1].qty, 1); assert.equal(c.acceptance[1].unitPrice, 2000000); assert.equal(c.acceptance[1].vatAmount, 160000);
    assert.equal(c.acceptanceTotal, 13000000, 'phát sinh trước VAT');
    assert.equal(c.value, 113000000); assert.equal(c.vatAmount, 8000000 + 1500000 - 160000); assert.equal(c.total, 113000000 + 9340000);
    assert.ok(!('commissionRate' in c), 'Admin hồ sơ không thấy hoa hồng');
    let s = await sum(admin, id);
    assert.deepEqual(s.base, { value: 100000000, vat: 8000000, total: 108000000 });
    assert.deepEqual(s.acceptance, { value: 13000000, vat: 1340000, total: 14340000, lines: 2 });
    assert.deepEqual(s.total, { value: 113000000, vat: 9340000, total: 122340000 });
    assert.equal(s.paid, 0); assert.equal(s.remaining, 122340000);
    assert.ok(Math.abs(c.schedule.reduce((a, x) => a + x.percent, 0) - 100) < 1e-6, 'lịch thanh toán đủ 100% trên tổng mới');
    // Cơ hội của Sales: + phát sinh trước VAT (như V5.1)
    let d = (await st(th)).deals.find(x => x.id === 601); assert.equal(d.acceptanceAdjust, 13000000); assert.equal(d.priceAfterAcceptance, 113000000);
    // Admin cũng sửa được, và vẫn không thấy hoa hồng
    r = await put(admin, id, [c.acceptance[0], { ...c.acceptance[1], vatRate: 10 }]); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.contract.vatAmount, 8000000 + 1500000 - 200000); assert.ok(!('commissionRate' in r.data.contract));
    assert.ok(/Sửa .*VAT 8%.*→.*VAT 10%/.test(r.data.contract.acceptanceLog.at(-1).text), r.data.contract.acceptanceLog.at(-1).text);
    c = r.data.contract;

    // ---- phiếu thu → đã thanh toán / còn lại
    const rc1 = { id: 'pt601a', code: 'PT-601-1', contractId: id, amount: 54000000, date: '2026-10-05', status: 'Chờ xác nhận' };
    const rc2 = { id: 'pt601b', code: 'PT-601-2', contractId: id, amount: 10000000, date: '2026-10-25', status: 'Chờ xác nhận' };
    r = await ops(pa, items('receipts', [rc1, rc2])); assert.equal(r.status, 200, r.text);
    s = await sum(th, id); assert.equal(s.paid, 0); assert.equal(s.pending, 64000000, 'chờ xác nhận chưa tính là đã thanh toán');
    r = await ops(kt, items('receipts', [{ ...rc1, status: 'Đã xác nhận' }])); assert.equal(r.status, 200, r.text);
    s = await sum(th, id); assert.equal(s.total.total, 122300000); assert.equal(s.paid, 54000000); assert.equal(s.pending, 10000000); assert.equal(s.remaining, 122300000 - 54000000);
    // phần giảm làm tổng < đã thu → từ chối
    r = await put(pa, id, [{ content: 'Giảm lớn', kind: 'dec', qty: 1, unitPrice: 60000000, vatRate: 0 }]); assert.equal(r.status, 400, 'tổng sau phát sinh nhỏ hơn đã thu');
    assert.equal((await contractOf(admin, id)).total, 122300000, 'giữ nguyên khi bị từ chối');
    // lưu hợp đồng từ trình duyệt (bản cũ, tổng cũ) → máy chủ tính lại theo dòng phát sinh có VAT
    const stale = await contractOf(pa, id);
    r = await ops(pa, items('contracts', [{ ...stale, total: 108000000, vatAmount: 8000000, value: 100000000, note: 'Bản cũ' }])); assert.equal(r.status, 200, r.text);
    c = await contractOf(admin, id); assert.equal(c.total, 122300000); assert.equal(c.vatAmount, 9300000);

    // ---- dữ liệu V5.1 (dòng không có % VAT) → VAT theo % VAT hợp đồng, tổng không đổi so với V5.1
    const deal2 = { id: 602, name: 'Novaland – Ảnh', customer: 'Novaland', sales: 'Nguyễn Thành', status: 'Báo giá', price: 50000000, vat: '8' };
    await ops(th, items('deals', [deal2])); await ops(th, items('deals', [{ ...deal2, status: 'Chốt' }]));
    const id2 = 'hd_auto_602';
    r = await put(pa, id2, [{ content: 'Thêm 1 phim', kind: 'inc', amount: 10000000 }]); assert.equal(r.status, 200, r.text); // định dạng V5.1
    c = r.data.contract;
    assert.ok(!('vatRate' in c.acceptance[0]), 'dòng cũ không gắn % VAT');
    assert.equal(c.value, 60000000); assert.equal(c.vatAmount, 4800000); assert.equal(c.total, 64800000, 'giống hệt cách tính V5.1');
    s = await sum(admin, id2); assert.deepEqual(s.acceptance, { value: 10000000, vat: 800000, total: 10800000, lines: 1 });
    // đổi % VAT hợp đồng → dòng cũ theo % mới
    r = await ops(pa, items('contracts', [{ ...(await contractOf(pa, id2)), vatRate: '10' }])); assert.equal(r.status, 200, r.text);
    c = await contractOf(admin, id2); assert.equal(c.vatAmount, 6000000); assert.equal(c.total, 66000000);
    // gửi lại dòng cũ (không % VAT) → vẫn là dòng cũ; chọn % VAT riêng → thành dòng V5.3
    r = await put(pa, id2, [{ ...c.acceptance[0], vatRate: '' }]); assert.equal(r.status, 200, r.text); assert.ok(!('vatRate' in r.data.contract.acceptance[0]));
    r = await put(pa, id2, [{ ...c.acceptance[0], vatRate: 0 }]); assert.equal(r.status, 200, r.text);
    c = r.data.contract; assert.equal(c.acceptance[0].vatRate, 0); assert.equal(c.vatAmount, 5000000); assert.equal(c.total, 65000000);
    d = (await st(th)).deals.find(x => x.id === 602); assert.equal(d.priceAfterAcceptance, 60000000);
    // người ngoài phạm vi không xem được tổng hợp hợp đồng của người khác
    await mk('hong', 'Lê Hồng', 'sales'); const ho = await cookieOf('hong');
    assert.equal((await req(`/api/contracts51/${id2}/summary`, { cookie: ho })).status, 403);
    // V5.3: trình duyệt Sales chỉ bổ sung trường mặc định cho HĐ cũ → lượt lưu không lỗi, HĐ giữ nguyên; sửa giá trị thật → bị chặn
    c = await contractOf(th, id2); assert.ok(c, 'Sales thấy HĐ của mình');
    r = await ops(th, items('contracts', [{ ...c, v53DefaultOnly: 0 }])); assert.equal(r.status, 200, r.text);
    assert.ok(!('v53DefaultOnly' in (await contractOf(admin, id2))), 'không ghi trường Sales tự thêm');
    r = await ops(th, items('contracts', [{ ...c, total: 1 }])); assert.notEqual(r.status, 200, 'Sales không sửa được giá trị HĐ');
    assert.equal((await contractOf(admin, id2)).total, c.total);
  } finally { child.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
