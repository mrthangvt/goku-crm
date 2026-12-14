// V5.6 · Modul Tài chính & Tài sản nội bộ: quyền (chỉ BOD + Kế toán, cấp quyền riêng), phiếu thu → sổ thu chi,
// dự kiến tiền về / quá hạn, số dư & báo cáo tháng, số phiếu không trùng, nhập JSON bản cũ, đề xuất chi → tài sản.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const F = (() => { const m = { exports: {} }; new Function('module', 'window', fs.readFileSync(path.join(root, 'public/assets/js/v56/finance-calc.js'), 'utf8'))(m, undefined); return m.exports; })();
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- Kho trong bộ nhớ (giống bản offline) để kiểm lõi đồng bộ
function memStore() {
  const D = { accounts: {}, txns: {}, assets: {}, licenses: {}, proposals: {}, audits: {}, auditItems: {} }, seq = {}, logs = []; let cfg = null, n = 0;
  return {
    D, logs,
    all: c => Object.values(D[c]).map(x => structuredClone(x)), get: (c, id) => D[c][id] ? structuredClone(D[c][id]) : null,
    put: (c, r) => { D[c][r.id] = structuredClone(r); }, del: (c, id) => { delete D[c][id]; },
    seq: (p, init) => (seq[p] = (seq[p] === undefined ? Number(init()) || 0 : seq[p]) + 1),
    refExists: (ref, ex) => Object.values(D.txns).some(t => t.ref === ref && t.id !== ex && t.status !== 'void'),
    codeExists: (code, ex) => Object.values(D.assets).some(a => a.code === code && a.id !== ex),
    uid: p => p + '_' + (++n), cfg: () => cfg, setCfg: c => { cfg = structuredClone(c); }, log: (u, a, e, id, s) => logs.push({ a, e, id, s })
  };
}

test('V5.6 lõi: phiếu thu → sổ thu chi idempotent (tạo, sửa, huỷ, ghi lại), báo cáo tháng cân đối', () => {
  const S = memStore(), bod = { id: 1, name: 'Giám đốc', role: 'bod' };
  S.put('accounts', { id: 'cash', name: 'Quỹ tiền mặt', type: 'TM', opening: 1000000, openingDate: '2026-01-01', order: 1 });
  S.put('accounts', { id: 'bank', name: 'TCB', type: 'NH', opening: 50000000, openingDate: '2026-01-01', order: 2 });
  S.put('accounts', { id: 'own', name: 'TK cá nhân', type: 'NH', opening: 0, openingDate: '2026-01-01', order: 3 });
  S.setCfg(F.cfgOf({ methodMap: { 'Chuyển khoản': 'bank', 'Tiền mặt': 'cash', 'Chuyển khoản cá nhân': 'own' } }));
  const contracts = [{ id: 'c1', code: 'HĐ-1', customer: 'Sun Group', sales: 'Thành', total: 100000000, status: 'Đã ký', schedule: [{ id: 1, label: 'Tạm ứng', percent: 50 }] }];
  const r = (id, method, amount, status = 'Đã xác nhận', receivedDate = '2026-03-05') => ({ id, code: 'PT-' + id, contractId: 'c1', stageId: 1, amount, method, status, date: '2026-03-01', receivedDate });
  let receipts = [r('a', 'Chuyển khoản', 30000000), r('b', 'Tiền mặt', 2000000), r('c', 'Chuyển khoản cá nhân', 3000000), r('d', 'Bù trừ công nợ', 4000000), r('e', 'Chuyển khoản', 5000000, 'Chờ xác nhận')];
  const sync = () => F.run(S, 'syncReceipts', {}, bod, 'full', { receipts, contracts, payouts: [] });
  let res = sync();
  assert.equal(res.created, 3); assert.equal(res.skipped, 1, 'Bù trừ công nợ không ghi sổ');
  assert.equal(S.D.txns.rcp_a.accountId, 'bank'); assert.equal(S.D.txns.rcp_b.accountId, 'cash'); assert.equal(S.D.txns.rcp_c.accountId, 'own');
  assert.equal(S.D.txns.rcp_a.ref, 'PT-a'); assert.equal(S.D.txns.rcp_a.party, 'Sun Group'); assert.equal(S.D.txns.rcp_a.category, 'Cung cấp dịch vụ'); assert.equal(S.D.txns.rcp_a.date, '2026-03-05');
  assert.ok(!S.D.txns.rcp_e, 'phiếu chờ xác nhận chưa vào sổ');
  res = sync(); assert.equal(res.created + res.updated + res.voided, 0, 'chạy lại không trùng'); assert.equal(Object.keys(S.D.txns).length, 3);
  receipts = receipts.map(x => x.id === 'a' ? { ...x, amount: 31000000, receivedDate: '2026-03-06' } : x);
  res = sync(); assert.equal(res.updated, 1); assert.equal(S.D.txns.rcp_a.amount, 31000000); assert.equal(S.D.txns.rcp_a.date, '2026-03-06');
  // Kế toán đổi tài khoản nhận → đồng bộ không ghi đè
  F.run(S, 'saveTxn', { id: 'rcp_a', accountId: 'own' }, { id: 2, name: 'KT', role: 'accountant' }, 'write');
  assert.throws(() => F.run(S, 'saveTxn', { id: 'rcp_a', amount: 1 }, { id: 2, name: 'KT' }, 'write'), /Phiếu thu/);
  assert.throws(() => F.run(S, 'delTxn', { id: 'rcp_a' }, bod, 'full'), /huỷ phiếu thu/);
  sync(); assert.equal(S.D.txns.rcp_a.accountId, 'own', 'giữ tài khoản Kế toán chọn');
  receipts = receipts.map(x => x.id === 'b' ? { ...x, status: 'Đã huỷ' } : x).filter(x => x.id !== 'c');
  res = sync(); assert.equal(res.voided, 2); assert.equal(S.D.txns.rcp_b.status, 'void'); assert.equal(S.D.txns.rcp_c.status, 'void');
  receipts = receipts.map(x => x.id === 'b' ? { ...x, status: 'Đã xác nhận' } : x);
  res = sync(); assert.equal(res.restored, 1); assert.equal(S.D.txns.rcp_b.status, 'active');
  // báo cáo tháng: dư đầu + tiền vào − tiền ra = dư cuối; nội bộ không tính doanh thu
  F.run(S, 'transfer', { from: 'bank', to: 'cash', amount: 7000000, date: '2026-03-10' }, bod, 'full');
  F.run(S, 'saveTxn', { kind: 'chi', accountId: 'bank', amount: 4000000, date: '2026-03-11', category: 'Lương' }, bod, 'full');
  F.run(S, 'saveTxn', { kind: 'chi', accountId: 'cash', amount: 500000, date: '2026-02-11', category: 'CP đào tạo' }, bod, 'full');
  const txns = S.all('txns'), R = F.monthReport(S.all('accounts'), txns, S.cfg(), '2026-03');
  const tin = R.rows.find(x => x.l === 'Tổng tiền vào').v, tout = R.rows.find(x => x.l === 'Tổng tiền ra').v;
  R.accs.forEach((a, i) => assert.equal(R.open[i] + tin[i] - tout[i], R.close[i], 'cân đối ' + a.name));
  assert.deepEqual(R.open, [500000, 50000000, 0]);
  assert.equal(R.p.thu, 33000000, 'doanh thu = 31tr + 2tr (không gồm chuyển nội bộ)'); assert.equal(R.p.chi, 4000000);
  const bal = F.balances(S.all('accounts'), txns);
  assert.equal(bal.cash, 1000000 - 500000 + 2000000 + 7000000); assert.equal(bal.bank, 50000000 - 7000000 - 4000000); assert.equal(bal.own, 31000000);
});

test('V5.6 lõi: dự kiến tiền về 30/60/90 ngày và đợt quá hạn', () => {
  const day = '2026-10-28', add = n => F.addDays(day, n);
  const contracts = [
    { id: 'h1', code: 'HĐ-1', customer: 'A', sales: 'S1', total: 100000000, status: 'Đã ký', schedule: [{ id: 1, percent: 30, due: '2026-01-10' }, { id: 2, percent: 30, due: add(20) }, { id: 3, percent: 40, due: add(50) }] },
    { id: 'h2', code: 'HĐ-2', customer: 'B', sales: 'S2', total: 50000000, status: 'Đang thực hiện', schedule: [{ id: 1, percent: 50, due: add(-10), label: 'Đợt 1' }, { id: 2, percent: 50, due: add(80) }] },
    { id: 'h3', code: 'HĐ-3', customer: 'C', total: 90000000, status: 'Nháp', schedule: [{ id: 1, percent: 100, due: add(5) }] }
  ];
  const receipts = [
    { id: 'p1', contractId: 'h1', amount: 30000000, status: 'Đã xác nhận', date: '2026-01-12' },
    { id: 'p2', contractId: 'h2', amount: 15000000, status: 'Đã xác nhận', date: day },
    { id: 'p3', contractId: 'h2', amount: 5000000, status: 'Chờ xác nhận', date: day, expectedPayDate: add(5) },
    { id: 'p4', contractId: 'h2', amount: 9000000, status: 'Đã huỷ', date: day }
  ];
  const I = F.inflow(contracts, receipts, day);
  assert.equal(I.monthPaid, 15000000); assert.equal(I.pending.count, 1); assert.equal(I.pending.total, 5000000);
  assert.equal(I.overdue.count, 1); assert.equal(I.overdue.total, 5000000); assert.equal(I.overdue.list[0].days, 10); assert.equal(I.overdue.list[0].customer, 'B');
  assert.equal(I.forecast.d30.total, 35000000); assert.equal(I.forecast.d60.total, 75000000); assert.equal(I.forecast.d90.total, 100000000);
  const cur = I.monthly.find(m => m.month === '2026-10'); assert.equal(cur.actual, 15000000); assert.equal(cur.expected, 5000000, 'đợt quá hạn tính vào tháng này');
  assert.equal(I.monthly.find(m => m.month === '2026-11').expected, 30000000 + 5000000, 'tháng sau: đợt đến hạn + phiếu chờ xác nhận');
});

test('V5.6 máy chủ: quyền, phiếu thu → sổ, tiền về, số phiếu, nhập bản cũ, đề xuất → tài sản', { skip: ok ? false : 'thiếu express' }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v56-'));
  const port = 35000 + Math.floor(Math.random() * 20000), baseUrl = `http://127.0.0.1:${port}`;
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', REMINDERS_ENABLED: '0' };
  const req = async (url, { method = 'GET', cookie = '', body } = {}) => {
    const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text(); return { status: r.status, text: t, headers: r.headers, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
  };
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin'), ids = {};
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); ids[username] = r.data.user.id; };
    await mk('giamdoc', 'Giám đốc', 'bod'); await mk('ketoan', 'Kế toán', 'accountant'); await mk('sale1', 'Nguyễn Thành', 'sales'); await mk('hcns', 'Hành chính', 'hr'); await mk('hoso', 'Admin hồ sơ', 'project_admin');
    const gd = await login('giamdoc'), kt = await login('ketoan'), sale = await login('sale1'), hr = await login('hcns'), pa = await login('hoso');
    const op = (c, name, body) => req('/api/finance/op/' + name, { method: 'POST', cookie: c, body });
    const data = async (c = gd) => { const r = await req('/api/finance/data', { cookie: c }); assert.equal(r.status, 200, r.text); return r.data; };
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const items = (key, ups) => [{ key, type: 'items', upserts: ups, deletes: [] }];
    const waitFor = async (fn, msg) => { for (let i = 0; i < 60; i++) { const v = await fn(); if (v) return v; await sleep(80); } assert.fail(msg); };

    // ---- Quyền: BOD + Kế toán; vai trò khác bị chặn (V5.7: Admin được XEM – xem test/finance-v57.test.js)
    assert.equal((await req('/api/finance/data', { cookie: admin })).status, 200, 'V5.7: Admin xem được');
    assert.equal((await op(admin, 'saveTxn', { kind: 'chi', amount: 1000, date: '2026-10-01', accountId: 'acc_bank' })).status, 403, 'Admin không ghi sổ');
    for (const [c, who] of [[sale, 'Sales'], [hr, 'HCNS'], [pa, 'Admin hồ sơ']]) {
      assert.equal((await req('/api/finance/data', { cookie: c })).status, 403, who + ' không xem được');
      assert.equal((await op(c, 'saveTxn', { kind: 'chi', amount: 1000, date: '2026-10-01', accountId: 'acc_bank' })).status, 403, who + ' không ghi được');
      assert.equal((await req('/api/finance/me', { cookie: c })).data.access, false);
    }
    assert.equal((await req('/api/finance/data')).status, 401, 'chưa đăng nhập');
    assert.equal((await req('/api/finance/me', { cookie: gd })).data.level, 'full');
    let D = await data(kt); assert.equal(D.level, 'write'); assert.equal(D.users, undefined, 'Kế toán không nhận danh sách cấp quyền');
    D = await data(gd); assert.ok(D.accounts.some(a => a.id === 'acc_cash' && a.type === 'TM') && D.accounts.some(a => a.id === 'acc_bank'), 'tạo sẵn 2 tài khoản quỹ');
    // Kế toán không sửa cài đặt quyền / danh mục / tài khoản quỹ
    assert.equal((await op(kt, 'setGrants', { grants: [{ userId: ids.hcns, level: 'write' }] })).status, 403);
    assert.equal((await op(kt, 'saveConfig', { alertDays: 10 })).status, 403);
    assert.equal((await op(kt, 'saveAccount', { name: 'TK lạ', type: 'NH' })).status, 403);
    // BOD cấp quyền riêng cho HCNS
    let r = await op(gd, 'setGrants', { grants: [{ userId: ids.hcns, level: 'write' }] }); assert.equal(r.status, 200, r.text);
    assert.equal((await req('/api/finance/data', { cookie: hr })).status, 200, 'được cấp quyền thì vào được');
    r = await op(hr, 'saveTxn', { kind: 'chi', amount: 120000, date: '2026-10-02', accountId: 'acc_cash', category: 'CP đào tạo' }); assert.equal(r.status, 200, r.text);
    assert.equal((await op(hr, 'setGrants', { grants: [] })).status, 403, 'được cấp ghi vẫn không sửa quyền');
    await op(gd, 'setGrants', { grants: [{ userId: ids.hcns, level: 'view' }] });
    assert.equal((await op(hr, 'saveTxn', { kind: 'chi', amount: 1000, date: '2026-10-02', accountId: 'acc_cash' })).status, 403, 'chỉ xem');
    assert.equal((await req('/api/finance/data', { cookie: hr })).status, 200);
    await op(gd, 'setGrants', { grants: [] });
    assert.equal((await req('/api/finance/data', { cookie: hr })).status, 403, 'thu hồi quyền');
    let logs = (await req('/api/finance/logs', { cookie: gd })).data.logs;
    assert.ok(logs.some(l => l.action === 'Phân quyền' && /Hành chính/.test(l.summary) && l.by === 'Giám đốc'), 'ghi lịch sử phân quyền');

    // ---- Tài khoản quỹ + ánh xạ hình thức thanh toán
    const y = F.today().slice(0, 4);
    assert.equal((await op(gd, 'saveAccount', { id: 'acc_bank', name: 'TK NH TCB', type: 'NH', opening: 100000000, openingDate: y + '-01-01' })).status, 200);
    assert.equal((await op(gd, 'saveAccount', { id: 'acc_cash', name: 'Quỹ tiền mặt', type: 'TM', opening: 5000000, openingDate: y + '-01-01' })).status, 200);
    r = await op(gd, 'saveAccount', { name: 'TK cá nhân GĐ', type: 'NH', opening: 0, openingDate: y + '-01-01' }); assert.equal(r.status, 200, r.text);
    const own = r.data.result.id;
    r = await op(gd, 'saveConfig', { methodMap: { 'Chuyển khoản': 'acc_bank', 'Tiền mặt': 'acc_cash', 'Chuyển khoản cá nhân': own, 'Bù trừ công nợ': 'skip' } }); assert.equal(r.status, 200, r.text);
    assert.equal((await op(gd, 'saveConfig', { methodMap: { 'Tiền mặt': 'acc_khong_co' } })).status, 400);

    // ---- Phiếu thu CRM → Sổ thu chi
    const day = F.today(), add = n => F.addDays(day, n);
    const c1 = { id: 'hd1', code: 'HĐ-2026-001', customer: 'Sun Group', name: 'Tour 360', sales: 'Nguyễn Thành', value: 100000000, vatRate: '0', vatAmount: 0, total: 100000000, status: 'Đã ký', signDate: y + '-01-05', schedule: [{ id: 1, label: 'Tạm ứng', percent: 30, due: y + '-01-10' }, { id: 2, label: 'Đợt 2', percent: 30, due: add(20) }, { id: 3, label: 'Nghiệm thu', percent: 40, due: add(50) }] };
    const c2 = { id: 'hd2', code: 'HĐ-2026-002', customer: 'Vin Homes', name: 'Phim', sales: 'Nguyễn Thành', value: 50000000, vatRate: '0', vatAmount: 0, total: 50000000, status: 'Đã ký', signDate: y + '-02-05', schedule: [{ id: 1, label: 'Đợt 1', percent: 50, due: add(-10) }, { id: 2, label: 'Đợt 2', percent: 50, due: add(80) }] };
    r = await ops(pa, items('contracts', [c1, c2])); assert.equal(r.status, 200, r.text);
    const rc = (id, contractId, amount, method, extra = {}) => ({ id, code: 'PT-' + id, contractId, stageId: 1, date: day, amount, method, payer: 'KH', status: 'Chờ xác nhận', noInvoice: true, ...extra });
    const r1 = rc('pt1', 'hd1', 30000000, 'Chuyển khoản'), r2 = rc('pt2', 'hd2', 10000000, 'Tiền mặt'), r3 = rc('pt3', 'hd2', 5000000, 'Chuyển khoản cá nhân'), r4 = rc('pt4', 'hd2', 5000000, 'Chuyển khoản', { expectedPayDate: add(5) });
    r = await ops(pa, items('receipts', [r1, r2, r3, r4])); assert.equal(r.status, 200, r.text);
    const conf = (x, d) => ({ ...x, status: 'Đã xác nhận', receivedDate: d, confirmedBy: 'Kế toán' });
    r = await ops(kt, items('receipts', [conf(r1, y + '-01-12'), conf(r2, day), conf(r3, day)])); assert.equal(r.status, 200, r.text);
    D = await waitFor(async () => { const d = await data(kt); return d.txns.filter(t => t.source === 'receipt').length === 3 ? d : null; }, 'phiếu thu xác nhận phải tự vào sổ');
    const tx1 = D.txns.find(t => t.id === 'rcp_pt1');
    assert.equal(tx1.kind, 'thu'); assert.equal(tx1.accountId, 'acc_bank'); assert.equal(tx1.amount, 30000000); assert.equal(tx1.ref, 'PT-pt1'); assert.equal(tx1.party, 'Sun Group'); assert.equal(tx1.category, 'Cung cấp dịch vụ'); assert.equal(tx1.contractId, 'hd1'); assert.equal(tx1.sales, 'Nguyễn Thành'); assert.equal(tx1.date, y + '-01-12');
    assert.equal(D.txns.find(t => t.id === 'rcp_pt2').accountId, 'acc_cash');
    assert.equal(D.txns.find(t => t.id === 'rcp_pt3').accountId, own, 'Chuyển khoản cá nhân → tài khoản cấu hình riêng');
    assert.ok(!D.txns.some(t => t.id === 'rcp_pt4'), 'phiếu chờ xác nhận chưa vào sổ');
    // không sửa số tiền / không xoá dòng từ phiếu thu; được đổi tài khoản nhận
    assert.equal((await op(kt, 'saveTxn', { id: 'rcp_pt1', amount: 1 })).status, 409);
    assert.equal((await op(gd, 'delTxn', { id: 'rcp_pt1' })).status, 409);
    // sửa hợp đồng (tên khách) → dòng sổ cập nhật; đồng bộ lại không trùng
    r = await ops(pa, items('contracts', [{ ...c1, customer: 'Sun Group JSC' }])); assert.equal(r.status, 200, r.text);
    await waitFor(async () => (await data(kt)).txns.find(t => t.id === 'rcp_pt1').party === 'Sun Group JSC', 'đổi khách hàng → cập nhật đối tượng');
    r = await req('/api/finance/sync', { method: 'POST', cookie: kt }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.result.created, 0); assert.equal(r.data.result.updated, 0);
    assert.equal((await data(kt)).txns.filter(t => t.source === 'receipt').length, 3, 'không trùng');
    // phiếu chờ xác nhận bị huỷ → không vào sổ
    r = await ops(kt, items('receipts', [{ ...r4, status: 'Đã huỷ', cancelledBy: 'Kế toán' }])); assert.equal(r.status, 200, r.text);
    // chi hoa hồng Kế toán ghi nhận → dòng Chi
    r = await ops(kt, [{ key: 'commissionPayouts', type: 'set', value: [{ id: 'hh1', contractId: 'hd1', person: 'Nguyễn Thành', kind: 'Sales', amount: 2000000, date: day, note: 'Đợt 1', by: 'Kế toán' }] }]); assert.equal(r.status, 200, r.text);
    D = await waitFor(async () => { const d = await data(kt); return d.txns.some(t => t.id === 'hh_hh1') ? d : null; }, 'chi hoa hồng vào sổ');
    const hh = D.txns.find(t => t.id === 'hh_hh1'); assert.equal(hh.kind, 'chi'); assert.equal(hh.category, 'Hoa hồng đối tác / Sales'); assert.equal(hh.amount, 2000000);
    r = await ops(kt, [{ key: 'commissionPayouts', type: 'set', value: [] }]); assert.equal(r.status, 200, r.text);
    await waitFor(async () => (await data(kt)).txns.find(t => t.id === 'hh_hh1').status === 'void', 'xoá chi hoa hồng → gỡ khỏi sổ');

    // ---- Tiền về
    D = await data(kt); const I = D.inflow;
    assert.equal(I.monthPaid, 15000000, 'tiền đã về tháng này');
    assert.equal(I.pending.count, 0);
    assert.equal(I.overdue.count, 1); assert.equal(I.overdue.total, 10000000, 'đợt 1 HĐ-2 còn 10tr (25tr − 15tr)'); assert.equal(I.overdue.list[0].days, 10); assert.equal(I.overdue.list[0].contractCode, 'HĐ-2026-002');
    assert.equal(I.forecast.d30.total, 30000000); assert.equal(I.forecast.d60.total, 70000000); assert.equal(I.forecast.d90.total, 95000000);

    // ---- Ghi sổ thủ công, chuyển nội bộ, số dư & báo cáo tháng
    const m = day.slice(0, 7);
    r = await op(kt, 'saveTxn', { kind: 'chi', accountId: 'acc_bank', amount: 20000000, date: day, category: 'Lương', dept: 'Kinh doanh' }); assert.equal(r.status, 200, r.text);
    assert.match(r.data.result.ref, /^PC\d{4}-\d{3}$/);
    r = await op(kt, 'transfer', { from: 'acc_bank', to: 'acc_cash', amount: 10000000, date: day, desc: 'Rút tiền mặt' }); assert.equal(r.status, 200, r.text);
    D = await data(kt);
    const bal = Object.fromEntries(D.accounts.map(a => [a.id, a.balance]));
    assert.equal(bal.acc_bank, 100000000 + 30000000 - 20000000 - 10000000);
    assert.equal(bal.acc_cash, 5000000 - 120000 + 10000000 + 10000000);
    assert.equal(bal[own], 5000000);
    const R = F.monthReport(D.accounts, D.txns, D.config, m);
    const tin = R.rows.find(x => x.l === 'Tổng tiền vào').v, tout = R.rows.find(x => x.l === 'Tổng tiền ra').v;
    R.accs.forEach((a, i) => assert.equal(R.open[i] + tin[i] - tout[i], R.close[i], 'dư đầu + vào − ra = dư cuối: ' + a.name));
    assert.equal(R.totalClose, Object.values(bal).reduce((s, x) => s + x, 0));
    assert.equal(R.p.thu, 15000000, 'doanh thu tháng (không gồm chuyển nội bộ)');
    assert.equal(R.p.chi, 20000000 + (m === y + '-10' ? 120000 : 0), 'chi phí tháng (không gồm chuyển nội bộ, đã gỡ hoa hồng)');

    // ---- Kiểm tra dữ liệu & số phiếu không trùng
    assert.equal((await op(kt, 'saveTxn', { kind: 'chi', accountId: 'acc_bank', amount: -5, date: day })).status, 400);
    assert.equal((await op(kt, 'saveTxn', { kind: 'chi', accountId: 'acc_bank', amount: 5000, date: '2026-02-30' })).status, 400);
    assert.equal((await op(kt, 'saveTxn', { kind: 'bogus', accountId: 'acc_bank', amount: 5000, date: day })).status, 400);
    assert.equal((await op(kt, 'saveTxn', { kind: 'chi', accountId: 'khong_co', amount: 5000, date: day })).status, 400);
    const many = await Promise.all(Array.from({ length: 15 }, (_, i) => op(kt, 'saveTxn', { kind: 'chi', accountId: 'acc_cash', amount: 1000 + i, date: day, category: 'CP hành chính – phúc lợi' })));
    many.forEach(x => assert.equal(x.status, 200, x.text));
    const refs = many.map(x => x.data.result.ref); assert.equal(new Set(refs).size, 15, 'số phiếu không trùng khi ghi đồng thời');
    assert.equal((await op(kt, 'saveTxn', { kind: 'chi', accountId: 'acc_cash', amount: 1000, date: day, ref: refs[0] })).status, 409, 'trùng số phiếu nhập tay');
    assert.equal((await op(gd, 'delAccount', { id: 'acc_bank' })).status, 409, 'không xoá tài khoản có giao dịch');
    // Kế toán chỉ xoá giao dịch mình lập
    const hrTx = (await data(gd)).txns.find(t => t.createdBy === 'Hành chính');
    assert.equal((await op(kt, 'delTxn', { id: hrTx.id })).status, 403);
    assert.equal((await op(kt, 'delTxn', { id: many[0].data.result.id })).status, 200);

    // ---- Tài sản & đề xuất chi
    r = await op(kt, 'saveAsset', { name: 'Laptop Dell', type: 'TSHH', price: 20000000, vat: 2000000, dept: 'Kinh doanh', user: 'Nguyễn Thành', status: 'Đang sử dụng' }); assert.equal(r.status, 200, r.text);
    assert.match(r.data.result.code, /^TS-\d{2}-0001$/);
    assert.equal((await op(kt, 'saveAsset', { name: 'Trùng', code: r.data.result.code })).status, 409);
    assert.equal((await op(kt, 'lifecycle', { id: r.data.result.id, act: 'thu' })).status, 200);
    r = await op(kt, 'saveProposal', { title: 'Mua màn hình', date: day, items: [{ name: 'Màn hình 27"', kind: 'CCDC', qty: 2, price: 5000000, vat: 10, users: 'A, B' }] }); assert.equal(r.status, 200, r.text);
    const pid = r.data.result.id;
    assert.equal((await op(kt, 'decideProposal', { id: pid, decision: 'approve' })).status, 403, 'Kế toán không duyệt');
    assert.equal((await op(kt, 'payProposal', { id: pid, accountId: 'acc_bank', amount: 11000000 })).status, 409, 'chưa duyệt không chi');
    assert.equal((await op(gd, 'decideProposal', { id: pid, decision: 'approve' })).status, 200);
    r = await op(kt, 'payProposal', { id: pid, accountId: 'acc_bank', amount: 11000000, date: day, category: 'CP CCDC/TSCĐ vận hành' }); assert.equal(r.status, 200, r.text);
    r = await op(kt, 'receiveProposal', { id: pid }); assert.equal(r.status, 200, r.text); assert.equal(r.data.result.codes.length, 2);
    D = await data(kt); assert.equal(D.assets.filter(a => a.proposalId === pid && a.status === 'Đang sử dụng').length, 2);

    // ---- Nhập JSON bản cũ (goku-fin-local-v1) – chỉ BOD, xem trước, không trùng khi nhập lại
    const legacy = {
      config: { offices: ['VP Hà Nội', 'VP Đà Nẵng'], depts: ['Kinh doanh'], chiCats: ['Lương'], thuCats: [], assetGroups: [] },
      accounts: { lgacc1: { name: 'TK cũ VCB', type: 'NH', opening: 1000000, openingDate: y + '-01-01', order: 9 } },
      txns: { lgt1: { date: y + '-02-01', kind: 'chi', accountId: 'lgacc1', amount: 200000, ref: 'PC2602-001', category: 'Lương' }, lgt2: { date: y + '-02-02', kind: 'xx', accountId: 'lgacc1', amount: 1 }, lgt3: { date: y + '-02-03', kind: 'thu', accountId: 'lgacc1', amount: 900000, category: 'Cung cấp dịch vụ' } },
      assets: { lga1: { code: 'TS-25-0099', name: 'Máy ảnh Sony', type: 'TSHH', status: 'Đang sử dụng', user: 'Lê Hồng' } },
      assetfin: { lga1: { price: 30000000, vat: 3000000, total: 33000000, depMonths: 36 } },
      licenses: { lgl1: { name: 'ChatGPT Team', cycle: 'thang', expiry: add(10), type: 'AI tool' } }, licfin: { lgl1: { cost: 750000 } },
      proposals: {}, audits: { lgk1: { name: 'Kiểm kê 2025', start: '2025-12-01', status: 'Đã kết thúc' } }, auditItems: { lgk1_lga1: { auditId: 'lgk1', assetId: 'lga1', status: 'Có mặt' } },
      logs: { lglog1: { at: '2026-02-01T01:00:00.000Z', action: 'Tạo', entity: 'Tài sản', entityId: 'lga1', summary: 'TS-25-0099 Máy ảnh Sony' } }, roles: { x: { role: 'hr' } }, people: {}
    };
    assert.equal((await op(kt, 'importLegacy', { data: legacy })).status, 403, 'chỉ BOD nhập bản cũ');
    r = await op(gd, 'importLegacy', { data: legacy, dryRun: true }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.result.txns.created, 2); assert.equal(r.data.result.txns.invalid, 1); assert.equal(r.data.result.assets.created, 1);
    assert.ok(!(await data(gd)).accounts.some(a => a.id === 'lgacc1'), 'xem trước không ghi');
    r = await op(gd, 'importLegacy', { data: legacy, fileName: 'goku-fin.json' }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.result.accounts.created, 1); assert.equal(r.data.result.licenses.created, 1); assert.equal(r.data.result.logs.created, 1); assert.ok(r.data.result.categoriesAdded >= 1);
    r = await op(gd, 'importLegacy', { data: legacy }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.result.totalCreated, 0, 'nhập lại không trùng'); assert.equal(r.data.result.txns.exists, 2);
    D = await data(gd);
    assert.equal(D.accounts.find(a => a.id === 'lgacc1').balance, 1000000 - 200000 + 900000);
    assert.equal(D.assets.find(a => a.id === 'lga1').total, 33000000); assert.equal(D.licenses.find(l => l.id === 'lgl1').cost, 750000);
    assert.ok(D.config.offices.includes('VP Đà Nẵng'));
    logs = (await req('/api/finance/logs', { cookie: gd })).data.logs;
    assert.ok(logs.some(l => l.action === 'Nhập bản cũ')); assert.ok(logs.some(l => l.legacy && /Máy ảnh/.test(l.summary)));
    // nhập Excel sổ thu chi: dòng trùng bỏ qua
    const rows = [{ date: day, account: 'TK cũ VCB', kind: 'Chi', category: 'Lương', amount: 300000, desc: 'Lương thử' }, { date: day, account: 'Không có', kind: 'Chi', amount: 1 }];
    r = await op(kt, 'importTxns', { rows }); assert.equal(r.data.result.created, 1); assert.equal(r.data.result.invalid, 1);
    r = await op(kt, 'importTxns', { rows }); assert.equal(r.data.result.created, 0); assert.equal(r.data.result.duplicate, 1);
    // dữ liệu tài chính không đi qua kv state
    const st = (await req('/api/state', { cookie: gd })).data.data;
    assert.ok(!JSON.stringify(st).includes('TK cũ VCB'), 'không lộ qua state');
  } finally {
    child.kill();
    await sleep(100);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
