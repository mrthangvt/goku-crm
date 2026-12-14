// V5.8 · Lịch thanh toán theo mốc chứng từ (máy chủ): quyền từng vai trò theo bảng trách nhiệm, tự tính hạn khi mốc / hoá đơn đổi,
// lịch sử ngày hẹn, trình duyệt lưu bản cũ không ghi đè trường API, việc / cảnh báo tự tạo không trùng, đối trừ đúng đợt,
// Kế toán lập phiếu thu qua API, công nợ theo phạm vi + dự báo theo mức tin cậy, nhắc hạn của lõi (reminders.js) dùng `due` mới.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v58c-'));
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

test('V5.8 lịch thanh toán & công nợ: quyền, tự tính hạn, lịch sử, việc / cảnh báo, đối trừ, dự báo', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env: { ...env, REMINDERS_ENABLED: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const cookieOf = async u => { const r = await fetch(baseUrl + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Password!123456' }) }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await cookieOf('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); };
    await mk('hoso', 'Admin hồ sơ', 'project_admin'); await mk('ketoan', 'Kế toán', 'accountant'); await mk('thanh', 'Nguyễn Thành', 'sales'); await mk('tranlan', 'Trần Lan', 'sales');
    await mk('accminh', 'Account Minh', 'account_staff'); await mk('giamdoc', 'Ban Giám đốc', 'bod');
    const [pa, kt, th, lan, minh, bod] = await Promise.all(['hoso', 'ketoan', 'thanh', 'tranlan', 'accminh', 'giamdoc'].map(cookieOf));
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const items = (key, ups) => [{ key, type: 'items', upserts: ups, deletes: [] }];
    const st = async c => (await req('/api/state', { cookie: c })).data.data;
    const contractOf = async id => ((await st(admin)).contracts || []).find(x => x.id === id);
    const tasksOf = async (prefix) => ((await st(admin)).tasks || []).filter(t => String(t.autoKey || '').startsWith(prefix));
    const api = (who, url, body, method = 'POST') => req('/api/contracts58/' + url, { method, cookie: who, body });

    // Cơ hội chốt (Sales Thành, Account Minh) → hợp đồng nháp + dự án; 100tr + VAT 8% = 108tr
    const deal = { id: 701, name: 'Job A – Tour 360', customer: 'Sao Việt', sales: 'Nguyễn Thành', account: 'Account Minh', status: 'Báo giá', price: 100000000, vat: '8' };
    let r = await ops(th, items('deals', [deal])); assert.equal(r.status, 200, r.text);
    r = await ops(th, items('deals', [{ ...deal, status: 'Chốt' }])); assert.equal(r.status, 200, r.text);
    const id = 'hd_auto_701';
    let c = await contractOf(id); assert.ok(c); assert.equal(c.total, 108000000);

    // ---- Sales Admin ký HĐ (lịch cũ nhập tay) → tự tạo việc cho Kế toán & Sales Admin (không trùng)
    r = await ops(pa, items('contracts', [{ ...c, status: 'Đã ký', signDate: '2026-10-15', docsComplete: true, schedule: [{ id: 1, label: 'Tạm ứng', percent: 50, due: '2026-10-20' }, { id: 2, label: 'Nghiệm thu', percent: 50, due: '' }] }]));
    assert.equal(r.status, 200, r.text); await sleep(300);
    let t = await tasksOf('pay58-');
    assert.deepEqual(t.map(x => x.autoKey).sort(), [`pay58-acc-${id}`, `pay58-docs-${id}`]);
    assert.equal(t.find(x => x.autoKey === `pay58-acc-${id}`).ownerRole, 'accountant');
    assert.match(t.find(x => x.autoKey === `pay58-docs-${id}`).text, /căn cứ tính hạn/, 'đợt cũ chưa có căn cứ → nhắc Sales Admin nhập');
    c = await contractOf(id);
    r = await ops(pa, items('contracts', [{ ...c, note: 'lưu lại' }])); assert.equal(r.status, 200); await sleep(250);
    assert.equal((await tasksOf('pay58-')).length, 2, 'không tạo trùng');
    assert.equal((await contractOf(id)).schedule[0].due, '2026-10-20', 'đợt cũ giữ hạn nhập tay');

    // ---- Điều khoản: chỉ Sales Admin (và BOD); Sales / Account / Kế toán bị chặn
    const terms = [{ id: 1, label: 'Đợt 1 – Tạm ứng', percent: 50, basis: 'docs_received', termDays: 7, condition: '7 ngày kể từ ngày nhận đủ hồ sơ' }, { id: 2, label: 'Đợt 2 – Nghiệm thu', amount: 54000000, basis: 'invoice', termDays: 14 }];
    for (const who of [th, minh, kt]) assert.equal((await api(who, id + '/terms', { stages: terms }, 'PUT')).status, 403);
    assert.equal((await api(pa, id + '/terms', { stages: [{ id: 1, percent: 100, basis: 'nope', termDays: 3 }] }, 'PUT')).status, 400);
    r = await api(pa, id + '/terms', { stages: terms }, 'PUT'); assert.equal(r.status, 200, r.text);
    c = r.data.contract;
    assert.equal(c.schedule[0].basis, 'docs_received'); assert.equal(c.schedule[0].due, '', 'chờ mốc nhận đủ hồ sơ → chưa có hạn');
    assert.equal(c.schedule[1].percent, 50); assert.equal(c.schedule[1].amount, 54000000);
    assert.ok(c.payLog.some(x => x.kind === 'terms'));

    // ---- Mốc: Sales / Account / Kế toán không nhập được ngày nhận hồ sơ; Sales Admin nhập → hạn tự tính
    for (const who of [th, minh, kt]) assert.equal((await api(who, id + '/milestone', { key: 'docsReceived', value: '2026-10-20' })).status, 403);
    assert.equal((await api(pa, id + '/milestone', { key: 'docsReceived', value: '2099-01-01' })).status, 400, 'ngày thực tế không ở tương lai');
    r = await api(pa, id + '/milestone', { key: 'docsReceived', value: '2026-10-20', note: 'Khách ký nhận bộ hồ sơ lần 2' }); assert.equal(r.status, 200, r.text);
    c = r.data.contract;
    assert.equal(c.schedule[0].due, '2026-10-27'); assert.deepEqual(c.schedule[0].dueLog.map(x => x.to), ['', '2026-10-27'], 'lịch sử hạn: điều khoản mới (chờ mốc) → có mốc');
    assert.ok(c.payLog.some(x => x.kind === 'milestone' && /lần 2/.test(x.text)));

    // ---- Sales không sửa được hạn / điều khoản qua đồng bộ; trình duyệt Admin hồ sơ gửi bản cũ → giữ trường API, hạn tính lại
    r = await ops(th, items('contracts', [{ ...c, schedule: c.schedule.map(s => ({ ...s, due: '2026-12-31' })) }]));
    assert.notEqual(r.status, 200, 'Sales không sửa hợp đồng');
    r = await ops(pa, items('contracts', [{ ...c, note: 'bản cũ', payMilestones: {}, schedule: c.schedule.map(s => ({ ...s, due: '2026-12-31', basis: 'sign', expectedDate: '2026-12-01' })) }]));
    assert.equal(r.status, 200, r.text); await sleep(300);
    c = await contractOf(id);
    assert.equal(c.note, 'bản cũ'); assert.equal(c.payMilestones.docsReceived, '2026-10-20', 'mốc được giữ');
    assert.equal(c.schedule[0].basis, 'docs_received'); assert.equal(c.schedule[0].due, '2026-10-27', 'hạn tính lại theo mốc'); assert.equal(c.schedule[0].expectedDate, undefined);

    // ---- Ngày dự kiến tiền về: Sales phụ trách / Account / BOD; có lịch sử; Sales khác & Sales Admin / Kế toán không được
    assert.equal((await api(lan, id + '/expected', { stageId: 1, expectedDate: '2026-11-25', confidence: 'medium' })).status, 403);
    for (const who of [pa, kt]) assert.equal((await api(who, id + '/expected', { stageId: 1, expectedDate: '2026-11-25', confidence: 'medium' })).status, 403);
    assert.equal((await api(th, id + '/expected', { stageId: 1, expectedDate: '', confidence: 'high' })).status, 400, 'mức tin cậy cần ngày');
    r = await api(th, id + '/expected', { stageId: 1, expectedDate: '2026-11-25', confidence: 'medium', note: 'Khách chờ giải ngân' }); assert.equal(r.status, 200, r.text);
    r = await api(minh, id + '/expected', { stageId: 1, expectedDate: '2026-11-28', confidence: 'low', note: 'Khách lùi lịch' }); assert.equal(r.status, 200, r.text);
    c = r.data.contract;
    assert.equal(c.schedule[0].due, '2026-10-27', 'ngày đến hạn HĐ giữ nguyên khi khách hẹn muộn');
    assert.equal(c.schedule[0].expectedDate, '2026-11-28'); assert.equal(c.schedule[0].confidence, 'low');
    assert.deepEqual(c.schedule[0].expectedHistory.map(h => [h.by, h.fromDate, h.toDate, h.toConf]), [['Nguyễn Thành', '', '2026-11-25', 'medium'], ['Account Minh', '2026-11-25', '2026-11-28', 'low']]);

    // ---- Account / PM nhập ngày nghiệm thu dự kiến & thực tế → cảnh báo Kế toán phát hành hoá đơn đợt 2
    assert.equal((await api(th, id + '/milestone', { key: 'acceptancePlan', value: '2026-11-20' })).status, 403, 'Sales không nhập mốc');
    r = await api(minh, id + '/milestone', { key: 'acceptancePlan', value: '2026-11-20' }); assert.equal(r.status, 200, r.text);
    let rows = await req('/api/contracts58/debt?day=2026-11-08', { cookie: admin });
    let row2 = rows.data.debt.rows.find(x => x.contractId === id && x.stageId === 2);
    assert.equal(row2.status, 'waiting'); assert.equal(row2.projected, '2026-12-04', 'hạn dự kiến theo ngày nghiệm thu dự kiến');
    r = await api(minh, id + '/milestone', { key: 'acceptanceDate', value: '2026-10-30' }); assert.equal(r.status, 200, r.text);
    await sleep(300);
    t = await tasksOf(`pay58-inv-${id}-`);
    assert.equal(t.length, 1); assert.equal(t[0].autoKey, `pay58-inv-${id}-2`); assert.equal(t[0].ownerRole, 'accountant'); assert.match(t[0].text, /Phát hành hoá đơn/);

    // ---- Kế toán nhập ngày hoá đơn → mốc tự cập nhật → hạn = hoá đơn + 14; việc phát hành hoá đơn tự đóng
    assert.equal((await api(th, id + '/invoice-date', { stageId: 2, invoiceDate: '2026-10-30' })).status, 403);
    assert.equal((await api(kt, id + '/milestone', { key: 'docsReceived', value: '2026-10-21' })).status, 403, 'Kế toán không nhập mốc hồ sơ');
    r = await api(kt, id + '/invoice-date', { stageId: 2, invoiceDate: '2026-10-30' }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.contract.schedule[1].due, '2026-11-13');
    await sleep(300);
    assert.equal((await tasksOf(`pay58-inv-${id}-2`))[0].done, true, 'đã có hoá đơn → đóng việc');

    // ---- Kế toán lập phiếu thu đợt 1 (API) → xác nhận tiền tạm ứng về → cảnh báo phát hành hoá đơn đợt 1 (1 lần)
    assert.equal((await api(th, id + '/receipts', { stageId: 1, amount: 54000000 })).status, 403);
    assert.equal((await api(kt, id + '/receipts', { stageId: 1, amount: 999000000 })).status, 400, 'vượt phần còn phải thu');
    r = await api(kt, id + '/receipts', { stageId: 1, amount: 54000000, documentType: 'Tạm ứng', invoiceDraftDate: '2026-10-28' }); assert.equal(r.status, 200, r.text);
    const rc = r.data.receipt; assert.equal(rc.status, 'Chờ xác nhận'); assert.equal(String(rc.stageId), '1'); assert.match(rc.code, /^PT-\d{4}-\d{3}$/);
    r = await ops(kt, items('receipts', [{ ...rc, status: 'Đã xác nhận', receivedDate: '2026-11-02', confirmedBy: 'Kế toán', confirmedAt: new Date().toISOString() }]));
    assert.equal(r.status, 200, r.text); await sleep(300);
    t = await tasksOf(`pay58-inv-${id}-1`); assert.equal(t.length, 1, 'cảnh báo hoá đơn tạm ứng'); assert.match(t[0].text, /tạm ứng/);
    c = await contractOf(id); r = await ops(pa, items('contracts', [{ ...c, note: 'x' }])); await sleep(250);
    assert.equal((await tasksOf(`pay58-inv-${id}-1`)).length, 1, 'không trùng');

    // ---- Đối trừ đúng đợt: Kế toán chuyển phiếu sang đợt 2 → đợt 1 lại còn nợ, đợt 2 đã thu; Sales không được
    assert.equal((await api(th, `receipts/${rc.id}/stage`, { stageId: 2 })).status, 403);
    assert.equal((await api(pa, `receipts/${rc.id}/stage`, { stageId: 2 })).status, 403, 'phiếu đã xác nhận: chỉ Kế toán');
    r = await api(kt, `receipts/${rc.id}/stage`, { stageId: 2 }); assert.equal(r.status, 200, r.text);
    rows = (await req('/api/contracts58/debt?day=2026-11-08', { cookie: admin })).data.debt;
    const sr = n => rows.rows.find(x => x.contractId === id && x.stageId === n);
    assert.ok(sr(1) && sr(1).left === 54000000, 'đợt 1 còn nợ đủ'); assert.equal(sr(2), undefined, 'đợt 2 đã thu đủ');
    assert.equal(sr(1).status, 'overdue'); assert.equal(sr(1).overdueDays, 12, 'quá hạn theo ngày đến hạn HĐ 27/10 dù khách hẹn 28/11');
    r = await api(kt, `receipts/${rc.id}/stage`, { stageId: 1 }); assert.equal(r.status, 200);

    // ---- Công nợ theo phạm vi: Sales Thành thấy HĐ của mình, Sales Lan không thấy; Chưa xác định không vào tháng hiện tại
    const d2 = { ...deal, id: 702, name: 'Job B', status: 'Chốt' };
    r = await ops(th, items('deals', [{ ...d2, status: 'Báo giá' }])); r = await ops(th, items('deals', [d2])); assert.equal(r.status, 200, r.text);
    let c2 = await contractOf('hd_auto_702');
    r = await ops(pa, items('contracts', [{ ...c2, status: 'Đã ký', signDate: '2026-11-01' }])); assert.equal(r.status, 200); await sleep(200);
    r = await api(pa, 'hd_auto_702/terms', { stages: [{ label: 'Một lần', percent: 100, basis: 'sign', termDays: 10 }] }, 'PUT'); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.contract.schedule[0].due, '2026-11-11');
    const sid702 = r.data.contract.schedule[0].id;
    const mine = (await req('/api/contracts58/debt?day=2026-11-08', { cookie: th })).data.debt;
    assert.ok(mine.rows.some(x => x.contractId === id)); assert.ok(mine.unknown.some(x => x.contractId === 'hd_auto_702'), 'HĐ chưa có ngày hẹn → Chưa xác định');
    assert.equal(mine.months[0].month, '2026-11'); assert.equal(mine.months[0].total, 0, 'không tự gán vào tháng 11');
    assert.equal((await req('/api/contracts58/debt?day=2026-11-08', { cookie: lan })).data.debt.rows.length, 0);
    const all = (await req('/api/contracts58/debt?day=2026-11-08', { cookie: bod })).data.debt;
    assert.equal(all.totals.receivable, 54000000 + 108000000); assert.equal(all.aging.reduce((s, a) => s + a.amount, 0), all.totals.overdue);

    // ---- BOD sửa được (ghi lịch sử); Account không sửa điều khoản
    r = await api(bod, 'hd_auto_702/expected', { stageId: sid702, expectedDate: '2026-11-20', confidence: 'high', note: 'BOD chốt với khách' }); assert.equal(r.status, 200, r.text);
    const fc = (await req('/api/contracts58/debt?day=2026-11-08', { cookie: bod })).data.debt;
    assert.equal(fc.months[0].high, 108000000, 'tháng 11 – khả năng cao');

    // ---- Lõi reminders.js vẫn nhắc đúng theo `due` mới (đợt chờ mốc không nhắc)
    let rem = await req('/api/reminders/run', { method: 'POST', cookie: admin, body: { day: '2026-11-11' } });
    assert.equal(rem.status, 200); assert.ok(rem.data.sent >= 1, 'hạn 11/11 được nhắc');
    r = await req(`/api/contracts51/${id}/docs`, { method: 'POST', cookie: pa, body: { complete: true, checklist: { contract: true, legal: true, schedule: true, acceptance: true } } }); assert.equal(r.status, 200, r.text);
    const dry = await req('/api/contracts51/reminders/run', { method: 'POST', cookie: admin, body: { day: '2026-11-13', dry: true } });
    assert.ok(dry.data.items.some(x => x.contractId === id && String(x.stageId) === '2' && x.kind === 'due') && !dry.data.items.some(x => x.contractId === id && String(x.stageId) === '1'), 'nhắc Sales đúng ngày đến hạn HĐ');

    // ---- Đợt chờ mốc quá ngày mốc dự kiến → nhắc người phụ trách mốc
    r = await api(pa, 'hd_auto_702/terms', { stages: [{ id: sid702, label: 'Một lần', percent: 100, basis: 'handover', termDays: 7 }] }, 'PUT'); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.contract.schedule[0].due, '');
    r = await api(minh, 'hd_auto_702/milestone', { key: 'handoverPlan', value: '2026-11-02' }); assert.equal(r.status, 200, r.text);
    const miss = await req('/api/contracts58/daily/run', { method: 'POST', cookie: admin, body: { day: '2026-11-08', dry: true } });
    assert.equal(miss.status, 200); assert.ok(miss.data.items.some(x => x.contractId === 'hd_auto_702' && x.basis === 'handover'));

    // ---- Tài chính (BOD): Tiền về theo mức tin cậy + Công nợ dùng chung lõi V5.8
    const fin = await req('/api/finance/data', { cookie: bod }); assert.equal(fin.status, 200, fin.text);
    assert.equal(fin.data.inflow.v58, true); assert.ok(fin.data.inflow.forecastConf); assert.ok(fin.data.inflow.debt.rows.some(x => x.contractId === 'hd_auto_702'));
    assert.equal((await req('/api/finance/data', { cookie: th })).status, 403, 'Sales không vào Tài chính');

    // ---- meta
    const meta = await req('/api/contracts58/meta', { cookie: th });
    assert.equal(meta.data.bases.length, 9); assert.equal(meta.data.roles.salesAdminLabel, 'Sales Admin (Admin hồ sơ)');
  } finally {
    child.kill();
    await sleep(100);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
