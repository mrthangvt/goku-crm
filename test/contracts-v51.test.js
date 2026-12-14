// V5.1 · Hợp đồng: ẩn hoa hồng với Admin, % hoa hồng (Sales Director / theo chính sách), phát sinh nghiệm thu → giá trị Cơ hội,
// luồng chuyển Kế toán (nháp có file → chờ xác nhận → chính thức) đúng quyền, nhắc Sales thu công nợ khi hồ sơ hoàn thiện.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v51c-'));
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

test('V5.1 hợp đồng: hoa hồng ẩn với Admin, phát sinh nghiệm thu, chuyển Kế toán, nhắc công nợ', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env: { ...env, REMINDERS_ENABLED: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const cookieOf = async u => { const r = await fetch(baseUrl + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Password!123456' }) }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await cookieOf('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); };
    await mk('hoso', 'Admin hồ sơ', 'project_admin'); await mk('ketoan', 'Kế toán', 'accountant'); await mk('thanh', 'Nguyễn Thành', 'sales'); await mk('hong', 'Lê Hồng', 'sales'); await mk('giamdoc', 'Giám đốc KD', 'sales_director');
    const [pa, kt, th, ho, gd] = await Promise.all(['hoso', 'ketoan', 'thanh', 'hong', 'giamdoc'].map(cookieOf));
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const items = (key, ups, dels = []) => [{ key, type: 'items', upserts: ups, deletes: dels }];
    const st = async c => (await req('/api/state', { cookie: c })).data.data;
    const contractOf = async (c, id) => ((await st(c)).contracts || []).find(x => x.id === id);

    // ---- Sales chốt Cơ hội → hợp đồng nháp tự sinh, % hoa hồng tự lấy theo Chính sách (mặc định: New deal, chưa có KPI → 9%)
    const deal = { id: 501, name: 'Vinhomes – Tour 360', customer: 'Vinhomes', sales: 'Nguyễn Thành', status: 'Báo giá', price: 100000000, vat: '8', commissionRate: 0, quotationDoc: 'https://drive.example/bao-gia-501.pdf', quoteItems: [{ code: 'T1', name: 'Tour 360', qty: 1, price: 100000000, vat: '8' }] };
    let r = await ops(th, items('deals', [deal])); assert.equal(r.status, 200, r.text);
    r = await ops(th, items('deals', [{ ...deal, status: 'Chốt' }])); assert.equal(r.status, 200, r.text);
    const id = 'hd_auto_501';
    let c = await contractOf(gd, id);
    assert.ok(c, 'hợp đồng nháp tự sinh');
    assert.equal(c.commissionRate, 9, '% theo chính sách (New deal, bậc mặc định)');
    assert.equal(c.commissionRateSource, 'policy');
    assert.equal(c.quoteDoc, deal.quotationDoc, 'link báo giá của Sales đi theo hợp đồng');
    // Admin / Admin hồ sơ không nhận % hoa hồng Sales & MKT (cả trong hợp đồng lẫn Cơ hội)
    for (const who of [admin, pa]) {
      const s = await st(who), cc = s.contracts.find(x => x.id === id);
      assert.ok(cc, 'Admin vẫn thấy hợp đồng');
      for (const f of ['commissionRate', 'marketingShare', 'mktRate', 'commissionRateSource']) assert.ok(!(f in cc), 'ẩn ' + f);
      const dd = s.deals.find(x => x.id === 501); assert.ok(dd && !('commissionRate' in dd) && !('marketingShare' in dd), 'ẩn % trên Cơ hội');
    }
    assert.equal((await contractOf(kt, id)).commissionRate, 9, 'Kế toán xem % để chi');
    assert.equal((await contractOf(th, id)).commissionRate, 9, 'Sales thấy % hợp đồng của mình');
    // Admin hồ sơ lưu hợp đồng (bản không có %) → không làm mất %; cố ghi % → bị bỏ qua
    let pc = await contractOf(pa, id);
    r = await ops(pa, items('contracts', [{ ...pc, note: 'Đã soát hợp đồng' }])); assert.equal(r.status, 200, r.text);
    r = await ops(pa, items('contracts', [{ ...pc, commissionRate: 50, mktRate: 20 }])); assert.equal(r.status, 200, r.text);
    c = await contractOf(gd, id); assert.equal(c.commissionRate, 9, 'giữ nguyên %'); assert.ok(!('mktRate' in c));
    // Chỉ Sales Director sửa %
    for (const who of [admin, pa, kt, th]) assert.equal((await req(`/api/contracts51/${id}/commission`, { method: 'POST', cookie: who, body: { commissionRate: 30 } })).status, 403);
    r = await req(`/api/contracts51/${id}/commission`, { method: 'POST', cookie: gd, body: { commissionRate: 12, mktRate: 3 } }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.contract.commissionRate, 12); assert.equal(r.data.contract.commissionRateSource, 'director'); assert.equal(r.data.contract.mktRate, 3);
    assert.equal((await req(`/api/contracts51/${id}/commission`, { method: 'POST', cookie: gd, body: { commissionRate: 120 } })).status, 400);
    assert.ok(!('commissionRate' in (await contractOf(pa, id))), 'vẫn ẩn sau khi SD sửa');

    // ---- Phát sinh nghiệm thu: cộng / trừ vào giá trị HĐ, VAT, lịch thanh toán còn lại & giá trị Cơ hội
    const lines = [{ content: 'Thêm 2 phim 60s', kind: 'inc', amount: 20000000, date: '2026-10-20', note: 'Theo biên bản' }, { content: 'Bớt flycam', kind: 'dec', amount: 5000000 }];
    assert.equal((await req(`/api/contracts51/${id}/acceptance`, { method: 'PUT', cookie: th, body: { lines } })).status, 403, 'Sales không sửa phát sinh');
    assert.equal((await req(`/api/contracts51/${id}/acceptance`, { method: 'PUT', cookie: pa, body: { lines: [{ content: '', kind: 'inc', amount: 1 }] } })).status, 400);
    r = await req(`/api/contracts51/${id}/acceptance`, { method: 'PUT', cookie: pa, body: { lines } }); assert.equal(r.status, 200, r.text);
    c = r.data.contract;
    assert.equal(c.acceptanceTotal, 15000000); assert.equal(c.grossValue, 100000000, 'giữ giá trị gốc'); assert.equal(c.value, 115000000); assert.equal(c.vatAmount, 9200000); assert.equal(c.total, 124200000);
    assert.equal(c.schedule.length, 2); assert.equal(c.schedule[0].percent, Math.round(54000000 / 124200000 * 1e10) / 1e8, 'đợt 1 giữ số tiền');
    assert.ok(Math.abs(c.schedule.reduce((s, x) => s + x.percent, 0) - 100) < 1e-6, 'lịch đủ 100%');
    assert.equal(c.acceptanceLog.length, 1); assert.ok(/Thêm/.test(c.acceptanceLog[0].text) && c.acceptanceLog[0].by === 'Admin hồ sơ');
    let d = (await st(th)).deals.find(x => x.id === 501);
    assert.equal(d.price, 100000000, 'giá báo giá gốc giữ nguyên'); assert.equal(d.acceptanceAdjust, 15000000); assert.equal(d.priceAfterAcceptance, 115000000);
    // sửa 1 dòng → nhật ký; Admin hồ sơ lưu hợp đồng từ bản cũ không làm mất phát sinh
    r = await req(`/api/contracts51/${id}/acceptance`, { method: 'PUT', cookie: pa, body: { lines: [c.acceptance[0], { ...c.acceptance[1], amount: 10000000 }] } }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.contract.acceptanceTotal, 10000000); assert.equal(r.data.contract.acceptanceLog.length, 2); assert.ok(/Sửa/.test(r.data.contract.acceptanceLog[1].text));
    r = await ops(pa, items('contracts', [{ ...pc, note: 'Bản cũ trong trình duyệt' }])); assert.equal(r.status, 200, r.text);
    c = await contractOf(gd, id);
    assert.equal(c.acceptanceTotal, 10000000, 'không mất phát sinh'); assert.equal(c.value, 110000000, 'giá trị tính lại tại máy chủ'); assert.equal(c.commissionRate, 12);
    assert.equal((await st(th)).deals.find(x => x.id === 501).priceAfterAcceptance, 110000000);
    // Sales sửa giá báo giá → giá trị sau phát sinh tính lại; không tự ghi đè được trường phát sinh
    d = (await st(th)).deals.find(x => x.id === 501);
    r = await ops(th, items('deals', [{ ...d, price: 120000000, acceptanceAdjust: 0, priceAfterAcceptance: 1 }])); assert.equal(r.status, 200, r.text);
    d = (await st(th)).deals.find(x => x.id === 501); assert.equal(d.acceptanceAdjust, 10000000); assert.equal(d.priceAfterAcceptance, 130000000);

    // ---- Luồng chuyển Kế toán
    const step = (who, action, body = {}) => req(`/api/contracts51/${id}/step`, { method: 'POST', cookie: who, body: { action, ...body } });
    const up = (who, kind, name = 'hop-dong-nhap.pdf') => req(`/api/contracts51/${id}/files?name=${encodeURIComponent(name)}&kind=${kind}`, { method: 'POST', cookie: who, raw: Buffer.from('%PDF-1.4 thu nghiem') });
    r = await step(pa, 'submit'); assert.equal(r.status, 400, 'chưa hoàn thiện hồ sơ'); assert.match(r.data.error, /Hồ sơ đã hoàn thiện/);
    assert.equal((await req(`/api/contracts51/${id}/docs`, { method: 'POST', cookie: pa, body: { complete: true, checklist: { contract: true } } })).status, 400, 'thiếu mục hồ sơ');
    assert.equal((await req(`/api/contracts51/${id}/docs`, { method: 'POST', cookie: th, body: { complete: true } })).status, 403);
    const all = { contract: true, legal: true, schedule: true, acceptance: true };
    r = await req(`/api/contracts51/${id}/docs`, { method: 'POST', cookie: pa, body: { complete: true, checklist: all } }); assert.equal(r.status, 200, r.text); assert.equal(r.data.contract.docsComplete, true);
    assert.equal((await step(kt, 'submit')).status, 403, 'Kế toán không tự nhận hồ sơ');
    r = await step(pa, 'submit'); assert.equal(r.status, 200, r.text); assert.equal(r.data.contract.accStep, 'accounting');
    assert.equal((await step(pa, 'submit')).status, 409, 'không chuyển lặp');
    let tasks = (await st(admin)).tasks;
    assert.ok(tasks.some(t => t.autoKey === `contract-acc-${id}-1` && t.ownerRole === 'accountant' && !t.done), 'việc cho Kế toán');
    assert.ok((await req('/api/notifications', { cookie: kt })).data.items.some(n => n.event === 'task_assigned' && /hợp đồng nháp/.test(n.body)), 'Kế toán nhận thông báo');
    assert.equal((await step(th, 'send_confirm')).status, 403);
    r = await step(kt, 'send_confirm'); assert.equal(r.status, 400, 'chưa có file nháp');
    assert.equal((await up(pa, 'draft_contract')).status, 403, 'Admin hồ sơ không đính kèm nháp thay Kế toán');
    r = await up(kt, 'draft_contract'); assert.equal(r.status, 200, r.text);
    const fid = r.data.contract.accFiles[0].id;
    r = await step(kt, 'send_confirm'); assert.equal(r.status, 200, r.text); assert.equal(r.data.contract.accStep, 'confirming');
    tasks = (await st(admin)).tasks;
    assert.ok(tasks.find(t => t.autoKey === `contract-acc-${id}-1`).done, 'đóng việc Kế toán');
    assert.ok(tasks.some(t => t.autoKey.startsWith(`contract-confirm-${id}-`) && t.owners.includes('Nguyễn Thành') && !t.done), 'việc xác nhận cho Sales');
    assert.equal((await step(kt, 'issue')).status, 409, 'chưa xác nhận thì chưa xuất');
    assert.equal((await step(ho, 'customer_ok')).status, 403, 'Sales khác không xác nhận');
    r = await step(th, 'need_fix'); assert.equal(r.status, 400, 'yêu cầu sửa phải có nội dung');
    r = await step(th, 'need_fix', { note: 'Sửa tên người đại diện' }); assert.equal(r.status, 200, r.text); assert.equal(r.data.contract.accStep, 'accounting');
    tasks = (await st(admin)).tasks;
    assert.ok(tasks.some(t => /^contract-acc-/.test(t.autoKey) && t.refId === id && !t.done && t.autoKey !== `contract-acc-${id}-1`), 'vòng sửa mới → việc mới cho Kế toán');
    r = await step(kt, 'send_confirm'); assert.equal(r.status, 200, r.text);
    r = await step(th, 'customer_ok'); assert.equal(r.status, 200, r.text); assert.equal(r.data.contract.accStep, 'confirmed');
    r = await step(kt, 'issue'); assert.equal(r.status, 400, 'chưa có file chính thức');
    assert.equal((await up(kt, 'official_invoice', 'hoa-don.pdf')).status, 200);
    assert.equal((await step(pa, 'issue')).status, 403, 'chỉ Kế toán xuất chính thức');
    r = await step(kt, 'issue'); assert.equal(r.status, 200, r.text); assert.equal(r.data.contract.accStep, 'official');
    c = await contractOf(gd, id);
    assert.deepEqual(c.accLog.filter(x => x.from).map(x => x.to), ['accounting', 'confirming', 'accounting', 'confirming', 'confirmed', 'official']);
    tasks = (await st(admin)).tasks;
    assert.ok(tasks.some(t => t.autoKey.startsWith(`contract-sign-${id}-`) && t.ownerRole === 'project_admin' && !t.done), 'hợp đồng còn Nháp → việc hoàn tất ký');
    assert.ok(!tasks.some(t => t.refId === id && /^contract-(acc|confirm|issue)-/.test(t.autoKey) && !t.done), 'đóng hết việc các bước trước');
    assert.ok((await req('/api/notifications', { cookie: th })).data.items.some(n => n.event === 'contract_flow' && /chính thức/.test(n.title)), 'Sales nhận thông báo xuất chính thức');
    // Admin hồ sơ không tự đổi bước qua lưu hợp đồng
    pc = await contractOf(pa, id);
    r = await ops(pa, items('contracts', [{ ...pc, accStep: 'drafting', docsComplete: false, status: 'Đã ký', signDate: '2026-10-21' }])); assert.equal(r.status, 200, r.text);
    c = await contractOf(gd, id); assert.equal(c.accStep, 'official'); assert.equal(c.docsComplete, true); assert.equal(c.status, 'Đã ký');
    assert.ok((await st(admin)).tasks.find(t => t.autoKey.startsWith(`contract-sign-${id}-`)).done, 'ký xong → đóng việc');
    // tệp: Sales phụ trách mở được, Sales khác không
    assert.equal((await req(`/api/contracts51/files/${fid}`, { cookie: th })).status, 200);
    assert.equal((await req(`/api/contracts51/files/${fid}`, { cookie: ho })).status, 404);
    // hoa hồng Sales theo % Sales Director chốt
    r = await req('/api/sales/commission', { cookie: th }); assert.equal(r.status, 200, r.text);
    const row = r.data.rows.find(x => x.contractId === id); assert.equal(row.rate, 12); assert.equal(row.base, 110000000, 'doanh số tính theo giá trị sau phát sinh');

    // ---- Nhắc Sales thu công nợ: chỉ khi hồ sơ hoàn thiện, đúng Sales, không trùng
    const c2 = { id: 'hd2', code: 'HĐ-2026-002', customer: 'Sun Group', name: 'Ảnh dự án', sales: 'Nguyễn Thành', grossValue: 50000000, discount: 0, refund: 0, value: 50000000, vatRate: '8', vatAmount: 4000000, total: 54000000, status: 'Đã ký', signDate: '2026-11-01', contractType: 'contract',
      schedule: [{ id: 1, label: 'Tạm ứng', percent: 50, due: '2026-11-13' }, { id: 2, label: 'Nghiệm thu', percent: 50, due: '2026-11-10' }, { id: 3, label: 'Xa hạn', percent: 0, due: '2026-12-30' }] };
    r = await ops(pa, items('contracts', [c2])); assert.equal(r.status, 200, r.text);
    assert.equal((await contractOf(gd, 'hd2')).accStep, undefined, 'hợp đồng tạo kiểu cũ không bị gán bước');
    const run = body => req('/api/contracts51/reminders/run', { method: 'POST', cookie: admin, body });
    assert.equal((await req('/api/contracts51/reminders/run', { method: 'POST', cookie: pa, body: {} })).status, 403);
    r = await run({ day: '2026-11-10' }); assert.equal(r.status, 200, r.text);
    assert.ok(!r.data.items.some(x => x.contractId === 'hd2'), 'chưa hoàn thiện hồ sơ → không nhắc');
    r = await req('/api/contracts51/hd2/docs', { method: 'POST', cookie: pa, body: { complete: true, checklist: all } }); assert.equal(r.status, 200, r.text);
    r = await run({ day: '2026-11-10' });
    const mine = r.data.items.filter(x => x.contractId === 'hd2');
    assert.deepEqual(mine.map(x => x.kind).sort(), ['before', 'due'], JSON.stringify(r.data));
    const ids = (await req('/api/users', { cookie: admin })).data.users;
    const thId = ids.find(u => u.username === 'thanh').id;
    assert.ok(mine.every(x => x.userId === thId), 'gửi đúng Sales phụ trách');
    r = await run({ day: '2026-11-10' }); assert.equal(r.data.items.filter(x => x.contractId === 'hd2').length, 0, 'không nhắc trùng');
    r = await run({ day: '2026-11-11' }); assert.deepEqual(r.data.items.filter(x => x.contractId === 'hd2').map(x => x.kind), ['over0'], 'quá hạn nhắc 1 lần');
    const inbox = (await req('/api/notifications', { cookie: th })).data.items.filter(n => n.event === 'payment_due');
    assert.ok(inbox.some(n => /Sắp đến hạn thu công nợ/.test(n.title)) && inbox.some(n => /quá hạn/i.test(n.title)), JSON.stringify(inbox));
    assert.ok(!(await req('/api/notifications', { cookie: ho })).data.items.some(n => n.event === 'payment_due'), 'Sales khác không nhận');
    // cấu hình số ngày nhắc trước hạn
    assert.equal((await req('/api/contracts51/config', { method: 'POST', cookie: th, body: { remindDays: 5 } })).status, 403);
    r = await req('/api/contracts51/config', { method: 'POST', cookie: gd, body: { remindDays: 5 } }); assert.equal(r.status, 200, r.text); assert.equal(r.data.reminders.remindDays, 5);
    r = await req('/api/contracts51/reminders/mine', { cookie: th }); assert.equal(r.status, 200, r.text); assert.ok(r.data.items.every(x => x.userId === thId));
  } finally { child.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
