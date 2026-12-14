// V5.21 · Hợp đồng: Kế toán gửi HĐN → tự lập Phiếu thu; xuất chính thức → phiếu "đã xuất hoá đơn"; phiếu thu tiền về → đóng luồng hồ sơ (lưu trữ tệp);
// đính kèm bằng link, tệp XML, loại "Khách xác nhận xuất hoá đơn"; tab Chờ xác nhận / Chờ thanh toán.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v521-'));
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
  return { status: r.status, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

test('V5.21 hợp đồng: tự lập phiếu thu, đóng luồng, link + XML', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env: { ...env, REMINDERS_ENABLED: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const cookieOf = async u => { const r = await fetch(baseUrl + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Password!123456' }) }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await cookieOf('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); };
    await mk('hoso', 'Admin hồ sơ', 'project_admin'); await mk('ketoan', 'Kế toán', 'accountant'); await mk('thanh', 'Nguyễn Thành', 'sales');
    const [pa, kt, th] = await Promise.all(['hoso', 'ketoan', 'thanh'].map(cookieOf));
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const items = (key, ups, dels = []) => [{ key, type: 'items', upserts: ups, deletes: dels }];
    const st = async c => (await req('/api/state', { cookie: c })).data.data;
    const contractOf = async (c, id) => ((await st(c)).contracts || []).find(x => x.id === id);
    const deal = { id: 601, name: 'Tour 360 A', customer: 'Khách A', sales: 'Nguyễn Thành', status: 'Báo giá', price: 100000000, vat: '8', commissionRate: 0, quoteItems: [{ code: 'T1', name: 'Tour 360', qty: 1, price: 100000000, vat: '8' }] };
    let r = await ops(th, items('deals', [deal])); assert.equal(r.status, 200, r.text);
    r = await ops(th, items('deals', [{ ...deal, status: 'Chốt' }])); assert.equal(r.status, 200, r.text);
    const id = 'hd_auto_601';
    let c = await contractOf(pa, id); assert.ok(c);
    r = await ops(pa, items('contracts', [{ ...c, invoiceEmail: 'ketoan@khach-a.vn', invoiceNote: 'Gửi bản PDF',
      schedule: [{ id: 1, label: 'Đợt 1', percent: 50, due: '2026-11-20' }, { id: 2, label: 'Đợt 2', percent: 50, due: '2026-12-20' }] }])); assert.equal(r.status, 200, r.text);
    c = await contractOf(pa, id); assert.equal(c.invoiceEmail, 'ketoan@khach-a.vn', 'Admin hồ sơ lưu được email nhận hoá đơn');
    const step = (who, action, body = {}) => req(`/api/contracts51/${id}/step`, { method: 'POST', cookie: who, body: { action, ...body } });
    const up = (who, kind, name) => req(`/api/contracts51/${id}/files?name=${encodeURIComponent(name)}&kind=${kind}`, { method: 'POST', cookie: who, raw: Buffer.from('<hoadon/>') });
    const all = { contract: true, legal: true, schedule: true, acceptance: true };
    assert.equal((await req(`/api/contracts51/${id}/docs`, { method: 'POST', cookie: pa, body: { complete: true, checklist: all } })).status, 200);
    r = await step(pa, 'submit'); assert.equal(r.status, 200, r.text);
    // Tệp XML + link + loại "Khách xác nhận xuất hoá đơn"
    assert.equal((await up(kt, 'draft_invoice', 'hdn.xml')).status, 200, 'nhận tệp XML');
    r = await req(`/api/contracts51/${id}/links`, { method: 'POST', cookie: kt, body: { url: 'javascript:alert(1)', kind: 'draft_contract' } }); assert.equal(r.status, 400, 'chỉ nhận link http(s)');
    r = await req(`/api/contracts51/${id}/links`, { method: 'POST', cookie: kt, body: { url: 'https://drive.google.com/file/d/abc', name: 'HĐ nháp', kind: 'draft_contract' } }); assert.equal(r.status, 200, r.text);
    assert.ok(r.data.contract.accFiles.some(f => f.link === 'https://drive.google.com/file/d/abc'));
    r = await req(`/api/contracts51/${id}/links`, { method: 'POST', cookie: th, body: { url: 'https://zalo.me/x', name: 'Khách OK', kind: 'customer_confirm' } }); assert.equal(r.status, 200, 'Sales gắn xác nhận của khách: ' + r.text);
    r = await req(`/api/contracts51/${id}/links`, { method: 'POST', cookie: th, body: { url: 'https://zalo.me/x', kind: 'draft_invoice' } }); assert.equal(r.status, 403, 'Sales không gắn nháp thay Kế toán');
    // Kế toán gửi HĐN → phiếu thu tự lập cho Đợt 1
    r = await step(kt, 'send_confirm'); assert.equal(r.status, 200, r.text);
    let rc = (await st(admin)).receipts.filter(x => x.contractId === id);
    assert.equal(rc.length, 1, 'tự lập 1 phiếu thu'); assert.equal(rc[0].step, 'draft'); assert.equal(rc[0].status, 'Chờ xác nhận'); assert.equal(rc[0].stageId, 1);
    assert.equal(rc[0].amount, 54000000, 'đợt 1 = 50% của 108 triệu');
    // khách xác nhận → Kế toán xuất chính thức → phiếu sang "đã xuất hoá đơn"
    r = await step(th, 'customer_ok'); assert.equal(r.status, 200, r.text);
    assert.equal((await up(kt, 'official_invoice', 'hd-chinh-thuc.xml')).status, 200);
    assert.equal((await step(kt, 'issue')).status, 200);
    rc = (await st(admin)).receipts.filter(x => x.contractId === id);
    assert.equal(rc.length, 1, 'không lập trùng phiếu'); assert.equal(rc[0].step, 'issued'); assert.ok(rc[0].invoiceDate);
    c = await contractOf(pa, id); r = await ops(pa, items('contracts', [{ ...c, status: 'Đã ký', signDate: '2026-11-05' }])); assert.equal(r.status, 200, r.text); // ký xong sau khi xuất chính thức
    // tiền về: Kế toán xác nhận phiếu → đóng luồng hồ sơ
    r = await ops(kt, items('receipts', [{ ...rc[0], status: 'Đã xác nhận', receivedDate: '2026-11-18', confirmedBy: 'Kế toán', confirmedAt: new Date().toISOString(), step: 'paid' }])); assert.equal(r.status, 200, r.text);
    await sleep(300);
    c = await contractOf(admin, id);
    assert.equal(c.accFiles.length, 0, 'tệp chuyển vào lưu trữ'); assert.equal(c.accArchive.length, 1); assert.ok(c.accArchive[0].files.length >= 3);
    assert.equal(c.accStep, 'accounting', 'còn Đợt 2 → mở lại bước lập nháp');
  } finally { child.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});

const CF = (() => { const m = { exports: {} }; new Function('module', 'window', fs.readFileSync(path.join(root, 'public/assets/js/v519/contracts-filter.js'), 'utf8'))(m, undefined); return m.exports; })();
test('V5.21 tab Chờ xác nhận / Chờ thanh toán theo loại dự án', () => {
  const X = { paid: () => 0 };
  const inv = (accStep, over = {}) => ({ id: 'a', total: 100, status: 'Đã ký', accStep, ...over });
  assert.equal(CF.tabOf(inv('confirming'), X), 'confirm', 'có HĐ: đã lập HĐN gửi xác nhận');
  assert.equal(CF.tabOf(inv('official'), X), 'pay', 'có HĐ: đã xuất hoá đơn');
  assert.equal(CF.tabOf(inv('accounting'), X), '');
  assert.equal(CF.tabOf(inv('official'), { paid: () => 100 }), '', 'hết công nợ thì không còn chờ thanh toán');
  const no = (m) => inv(undefined, { invoiceRequired: false, payMilestones: m });
  assert.equal(CF.tabOf(no({ acceptanceDate: '2026-11-01' }), X), 'confirm', 'không HĐ: đã nghiệm thu');
  assert.equal(CF.tabOf(no({ acceptanceDate: '2026-11-01', dnttDate: '2026-11-03' }), X), 'pay', 'không HĐ: đã gửi ĐNTT');
  assert.equal(CF.tabOf(no({}), X), '');
  assert.equal(CF.tabOf(inv('official', { status: 'Đã huỷ' }), X), '');
});
