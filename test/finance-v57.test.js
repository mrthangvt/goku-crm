// V5.7 · Tài chính & Tài sản: Quản trị hệ thống (Admin) xem toàn bộ + quản lý phân quyền (không ghi sổ trừ khi được cấp),
// mức quyền theo vai trò, BOD luôn toàn quyền, xuất Excel lưu trữ nhiều sheet (dữ liệu + bộ ghi .xlsx tối giản), ghi lịch sử xuất.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const F = (() => { const m = { exports: {} }; new Function('module', 'window', fs.readFileSync(path.join(root, 'public/assets/js/v56/finance-calc.js'), 'utf8'))(m, undefined); return m.exports; })();
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Đọc ZIP (không nén / deflate) → { tên: chuỗi } để kiểm tra tệp .xlsx */
function unzip(buf) {
  const out = {}; let p = 0;
  while (p + 30 <= buf.length && buf.readUInt32LE(p) === 0x04034b50) {
    const method = buf.readUInt16LE(p + 8), csz = buf.readUInt32LE(p + 18), nl = buf.readUInt16LE(p + 26), xl = buf.readUInt16LE(p + 28);
    const name = buf.slice(p + 30, p + 30 + nl).toString('utf8'), data = buf.slice(p + 30 + nl + xl, p + 30 + nl + xl + csz);
    out[name] = (method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8');
    p += 30 + nl + xl + csz;
  }
  return out;
}

test('V5.7 lõi: mức quyền theo vai trò, cấp riêng ưu tiên, BOD luôn toàn quyền', () => {
  const cfg0 = F.cfgOf(null);
  assert.deepEqual(cfg0.roleLevels, { accountant: 'write', admin: 'view' });
  const bod = { id: 1, role: 'bod' }, kt = { id: 2, role: 'accountant' }, ad = { id: 3, role: 'admin' }, sale = { id: 4, role: 'sales' };
  assert.equal(F.levelOf(bod, cfg0), 'full'); assert.equal(F.levelOf(kt, cfg0), 'write'); assert.equal(F.levelOf(ad, cfg0), 'view'); assert.equal(F.levelOf(sale, cfg0), null);
  assert.ok(F.canManage(ad, cfg0) && F.canManage(bod, cfg0) && !F.canManage(kt, cfg0) && !F.canManage(sale, cfg0));
  assert.ok(!F.privileged(ad, cfg0) && F.privileged(bod, cfg0));
  const cfg1 = F.cfgOf({ roleLevels: { accountant: 'none', admin: 'write', bod: 'none' }, grants: [{ userId: 2, level: 'view' }, { userId: 1, level: 'none' }] });
  assert.equal(F.levelOf(kt, cfg1), 'view', 'cấp riêng ưu tiên hơn mức vai trò');
  assert.equal(F.levelOf(bod, cfg1), 'full', 'BOD luôn toàn quyền');
  assert.equal(F.levelOf(ad, cfg1), 'write');
  assert.equal(F.levelOf({ id: 9, role: 'accountant' }, cfg1), null, 'Kế toán mức "Không truy cập"');
  assert.equal(F.cfgOf({ roleLevels: { admin: 'bogus' } }).roleLevels.admin, 'view', 'giá trị lạ → mặc định');
});

test('V5.7 lõi: workbook lưu trữ đủ sheet, số tiền là số, kỳ tháng / quý / năm / tất cả, tệp .xlsx hợp lệ', () => {
  const day = '2026-11-02';
  const D = {
    today: day, config: F.cfgOf(null),
    accounts: [{ id: 'cash', name: 'Quỹ TM', type: 'TM', opening: 10000000, openingDate: '2026-01-01', order: 1 }, { id: 'bank', name: 'TCB', type: 'NH', opening: 500000000, openingDate: '2026-01-01', order: 2 }],
    txns: [
      { id: 't1', date: '2026-10-05', kind: 'chi', accountId: 'bank', amount: 12500000, category: 'Lương', dept: 'Kinh doanh', ref: 'PC2610-001', status: 'active' },
      { id: 't2', date: '2026-10-08', kind: 'thu', accountId: 'bank', amount: 80000000, category: 'Cung cấp dịch vụ', source: 'receipt', receiptCode: 'PT-01', party: 'Sun Group', ref: 'PT-01', status: 'active' },
      { id: 't3', date: '2026-08-08', kind: 'chi', accountId: 'cash', amount: 3000000, category: 'CP đào tạo', dept: 'Marketing', ref: 'PC2608-001', status: 'active' },
      { id: 't4', date: '2026-10-09', kind: 'chi', accountId: 'cash', amount: 999, status: 'void', ref: 'PC2610-002' },
      { id: 't5', date: '2025-12-30', kind: 'thu', accountId: 'bank', amount: 1000, category: 'Cung cấp dịch vụ', status: 'active', ref: 'PT2512-001' }
    ],
    assets: [{ id: 'a1', code: 'TS-26-0001', name: 'Laptop', type: 'TSHH', price: 20000000, vat: 2000000, total: 22000000 }],
    licenses: [{ id: 'l1', name: 'ChatGPT', cycle: 'thang', cost: 750000, expiry: '2026-12-01' }],
    proposals: [{ id: 'p1', no: 'DX2610-001', date: '2026-10-02', title: 'Màn hình', status: 'cho_duyet', items: [{ name: 'LG', qty: 2, price: 5000000, vat: 10 }] }, { id: 'p2', no: 'DX2601-001', date: '2026-01-02', title: 'Cũ', status: 'hoan_tat', items: [] }],
    audits: [{ id: 'k1', name: 'Kiểm kê Q4', status: 'Đang kiểm kê', start: '2026-10-20' }], auditItems: [{ id: 'k1_a1', auditId: 'k1', assetId: 'a1', status: 'Có mặt' }],
    inflow: F.inflow([], [], day)
  };
  const logs = [{ at: '2026-10-05T03:00:00.000Z', by: 'Kế toán', action: 'Tạo', entity: 'Giao dịch', summary: 'x' }, { at: '2026-06-01T03:00:00.000Z', by: 'A', action: 'Tạo', entity: 'Tài sản', summary: 'ngoài kỳ' }];
  const Pq = F.periodOf('quarter', '2026-Q4', day);
  assert.deepEqual([Pq.from, Pq.to, Pq.tag], ['2026-10-01', '2026-12-31', 'Q4-2026']);
  assert.equal(F.archiveFileName(Pq, day), 'Goku_TaiChinh_Q4-2026_2026-11-02.xlsx');
  assert.equal(F.periodOf('month', '2026-10', day).tag, 'T10-2026'); assert.equal(F.periodOf('year', '2026', day).tag, 'Nam2026');
  const Pall = F.periodOf('all', '', day, D.txns, D.accounts); assert.equal(Pall.from, '2025-12-01'); assert.equal(Pall.tag, 'TatCa');
  const sh = F.archiveSheets(D, Pq, logs, { by: 'Admin', at: 'now' });
  const names = sh.map(s => s.name);
  assert.deepEqual(names, ['Tổng hợp', 'Sổ thu chi', 'BC tháng', 'BC quý-năm', 'CP phòng ban', 'Tiền về & dự kiến', 'Phiếu thu ghi sổ', 'Đề xuất chi', 'Tài sản', 'License', 'Kiểm kê', 'Lịch sử']);
  const by = n => sh.find(s => s.name === n);
  const led = by('Sổ thu chi').rows;
  assert.equal(led.length, 1 + 2 + 1, 'chỉ dòng còn hiệu lực trong kỳ + dòng cộng');
  assert.equal(typeof led[1][6], 'number'); assert.equal(led[1][6], 12500000); assert.equal(led[2][5], 80000000);
  assert.deepEqual(led.at(-1).slice(5, 7), [80000000, 12500000]);
  assert.equal(by('Phiếu thu ghi sổ').rows.length, 3); assert.equal(by('Đề xuất chi').rows.length, 2, 'đề xuất theo ngày trong kỳ');
  assert.equal(by('Lịch sử').rows.length, 2, 'lịch sử trong kỳ');
  const bcT = by('BC tháng').rows; assert.equal(bcT.filter(r => /^Tháng \d\d\/2026$/.test(r[0])).length, 3, '3 tháng của quý');
  const sum = by('Tổng hợp').rows; assert.equal(sum.find(r => r[0] === 'Doanh thu (thực thu)')[1], 80000000); assert.equal(sum.find(r => r[0] === 'Chi phí (thực chi)')[1], 12500000);
  // dư đầu kỳ + vào − ra = dư cuối kỳ (dòng Cộng)
  const tot = sum.find(r => r[0] === 'Cộng'); assert.equal(tot[3] + tot[4] - tot[5], tot[6]);
  assert.equal(tot[3], 510000000 - 3000000, 'dư đầu quý gồm phát sinh trước kỳ (bỏ giao dịch trước ngày số dư đầu kỳ)');
  // tệp .xlsx: đủ sheet, số tiền là số định dạng #,##0 (numFmtId 3), tiêu đề in đậm
  const bin = Buffer.from(F.xlsxLite(sh)); const z = unzip(bin);
  assert.ok(z['[Content_Types].xml'] && z['xl/workbook.xml'] && z['xl/styles.xml']);
  assert.equal((z['xl/workbook.xml'].match(/<sheet /g) || []).length, 12);
  assert.ok(z['xl/workbook.xml'].includes('name="Tiền về &amp; dự kiến"'));
  const s2 = z['xl/worksheets/sheet2.xml'];
  assert.match(s2, /<c r="G2" s="1"><v>12500000<\/v><\/c>/, 'số tiền là ô số, kiểu #,##0');
  assert.match(s2, /<c r="A1" t="inlineStr" s="2">/, 'tiêu đề in đậm');
  assert.match(z['xl/styles.xml'], /numFmtId="3"/);
  // kỳ "Tất cả" gồm cả năm trước
  const shAll = F.archiveSheets(D, Pall, logs, {}); assert.equal(shAll.find(s => s.name === 'Sổ thu chi').rows.length, 1 + 4 + 1);
  assert.equal(shAll.find(s => s.name === 'BC quý-năm').rows.filter(r => /^Năm \d{4}$/.test(r[0])).length, 2);
});

test('V5.7 máy chủ: Admin xem toàn bộ + phân quyền, không ghi sổ trừ khi được cấp, không gỡ được BOD, ghi lịch sử', { skip: ok ? false : 'thiếu express' }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v57-'));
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
    await mk('giamdoc', 'Giám đốc', 'bod'); await mk('ketoan', 'Kế toán', 'accountant'); await mk('sale1', 'Nguyễn Thành', 'sales'); await mk('admin2', 'Quản trị 2', 'admin');
    const gd = await login('giamdoc'), kt = await login('ketoan'), sale = await login('sale1'), ad2 = await login('admin2');
    const op = (c, name, body) => req('/api/finance/op/' + name, { method: 'POST', cookie: c, body });
    const me = async c => (await req('/api/finance/me', { cookie: c })).data;
    const day = F.today();

    // ---- Admin mặc định: xem toàn bộ (mọi API đọc), quản lý phân quyền, KHÔNG ghi sổ / duyệt chi / cài đặt
    assert.deepEqual(await me(admin), { ok: true, access: true, level: 'view', manage: true });
    assert.deepEqual(await me(kt), { ok: true, access: true, level: 'write', manage: false });
    assert.equal((await me(sale)).access, false);
    let r = await req('/api/finance/data', { cookie: admin }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.level, 'view'); assert.equal(r.data.manage, true); assert.equal(r.data.privileged, false); assert.ok(Array.isArray(r.data.users), 'người phân quyền nhận danh sách tài khoản');
    assert.equal((await req('/api/finance/data', { cookie: kt })).data.users, undefined, 'Kế toán không nhận danh sách tài khoản');
    assert.equal((await req('/api/finance/logs', { cookie: admin })).status, 200);
    assert.equal((await req('/api/finance/inflow', { cookie: admin })).status, 200);
    assert.equal((await op(admin, 'saveTxn', { kind: 'chi', amount: 1000, date: day, accountId: 'acc_bank' })).status, 403, 'Admin không ghi sổ');
    assert.equal((await req('/api/finance/sync', { method: 'POST', cookie: admin })).status, 403, 'Admin không đồng bộ');
    assert.equal((await op(admin, 'saveConfig', { alertDays: 9 })).status, 403);
    assert.equal((await op(admin, 'saveAccount', { name: 'TK lạ', type: 'NH' })).status, 403);
    // Kế toán / Sales không phân quyền
    assert.equal((await op(kt, 'setRoleLevels', { roleLevels: { accountant: 'full' } })).status, 403);
    assert.equal((await op(sale, 'setGrants', { grants: [] })).status, 403);

    // ---- Admin cấp quyền riêng cho Sales (ghi, rồi chỉ xem), đổi mức của Kế toán
    r = await op(admin, 'setGrants', { grants: [{ userId: ids.sale1, level: 'write' }] }); assert.equal(r.status, 200, r.text);
    assert.equal((await op(sale, 'saveTxn', { kind: 'chi', amount: 50000, date: day, accountId: 'acc_cash', category: 'CP đào tạo' })).status, 200, 'Sales được Admin cấp ghi');
    r = await op(admin, 'setGrants', { grants: [{ userId: ids.sale1, level: 'view' }] }); assert.equal(r.status, 200, r.text);
    assert.equal((await op(sale, 'saveTxn', { kind: 'chi', amount: 1, date: day, accountId: 'acc_cash' })).status, 403);
    assert.equal((await op(admin, 'setGrants', { grants: [{ userId: ids.sale1, level: 'full' }] })).status, 403, 'Admin không cấp được Toàn quyền');
    assert.equal((await op(admin, 'setGrants', { grants: [{ userId: ids.sale1, level: 'view' }, { userId: ids.admin2, level: 'write' }] })).status, 403, 'Admin không tự nâng quyền tài khoản Admin');
    r = await op(admin, 'setRoleLevels', { roleLevels: { accountant: 'view' } }); assert.equal(r.status, 200, r.text);
    assert.equal((await me(kt)).level, 'view');
    assert.equal((await op(kt, 'saveTxn', { kind: 'chi', amount: 1, date: day, accountId: 'acc_cash' })).status, 403, 'Kế toán bị hạ chỉ xem');
    assert.equal((await op(admin, 'setRoleLevels', { roleLevels: { accountant: 'write' } })).status, 200);
    assert.equal((await op(admin, 'setRoleLevels', { roleLevels: { admin: 'write' } })).status, 403, 'Admin không tự nâng mức Admin');
    assert.equal((await op(admin, 'setRoleLevels', { roleLevels: { accountant: 'full' } })).status, 403, 'Admin không cấp Toàn quyền');

    // ---- Không ai gỡ / hạ được BOD
    assert.equal((await op(admin, 'setRoleLevels', { roleLevels: { bod: 'view' } })).status, 400);
    assert.equal((await op(gd, 'setRoleLevels', { roleLevels: { bod: 'none' } })).status, 400);
    assert.equal((await op(admin, 'setGrants', { grants: [{ userId: ids.giamdoc, level: 'none' }] })).status, 400);
    assert.equal((await op(gd, 'setGrants', { grants: [{ userId: ids.giamdoc, level: 'view' }] })).status, 400);
    assert.equal((await me(gd)).level, 'full');

    // ---- BOD: cấp ghi cho Admin (riêng 1 tài khoản) → ghi được; Admin thường không thu hồi được quyền do BOD cấp
    r = await op(gd, 'setGrants', { grants: [{ userId: ids.sale1, level: 'view' }, { userId: ids.admin2, level: 'write' }] }); assert.equal(r.status, 200, r.text);
    assert.equal((await op(ad2, 'saveTxn', { kind: 'chi', amount: 70000, date: day, accountId: 'acc_cash', category: 'CP đào tạo' })).status, 200, 'Admin được BOD cấp ghi');
    assert.equal((await op(admin, 'setGrants', { grants: [{ userId: ids.sale1, level: 'view' }] })).status, 403, 'Admin không thu hồi quyền BOD cấp cho Admin khác');
    r = await op(admin, 'setGrants', { grants: [{ userId: ids.admin2, level: 'write' }] }); assert.equal(r.status, 200, 'Admin thu hồi quyền riêng của Sales, giữ nguyên mục do BOD cấp');
    assert.equal((await me(sale)).access, false);
    // BOD đặt Admin "Không truy cập" → Admin mất quyền xem & phân quyền
    r = await op(gd, 'setRoleLevels', { roleLevels: { admin: 'none' } }); assert.equal(r.status, 200, r.text);
    assert.equal((await req('/api/finance/data', { cookie: admin })).status, 403);
    assert.equal((await op(admin, 'setGrants', { grants: [] })).status, 403);
    assert.equal((await req('/api/finance/data', { cookie: ad2 })).status, 200, 'cấp riêng vẫn ưu tiên');
    r = await op(gd, 'setRoleLevels', { roleLevels: { admin: 'view' } }); assert.equal(r.status, 200);

    // ---- Lịch sử: phân quyền + xuất Excel (ai có quyền xem đều ghi được)
    r = await op(admin, 'logExport', { file: 'Goku_TaiChinh_TatCa_' + day + '.xlsx', entity: 'Lưu trữ', summary: 'Xuất Excel lưu trữ Tất cả dữ liệu' }); assert.equal(r.status, 200, r.text);
    assert.equal((await op(sale, 'logExport', { file: 'x.xlsx' })).status, 403, 'không có quyền xem → không xuất');
    const logs = (await req('/api/finance/logs', { cookie: gd })).data.logs;
    assert.ok(logs.some(l => l.action === 'Phân quyền' && l.by === 'Quản trị' && /Kế toán: Ghi → Chỉ xem/.test(l.summary)), 'ghi lịch sử đổi mức vai trò');
    assert.ok(logs.some(l => l.action === 'Phân quyền' && l.by === 'Quản trị' && /Nguyễn Thành/.test(l.summary)), 'ghi lịch sử cấp quyền riêng');
    assert.ok(logs.some(l => l.action === 'Xuất Excel' && l.entity === 'Lưu trữ' && l.by === 'Quản trị'));
    // lấy lịch sử theo khoảng thời gian (dùng cho xuất lưu trữ)
    const ranged = (await req('/api/finance/logs?limit=50000&from=2000-01-01T00:00:00&to=2000-12-31T23:59:59', { cookie: admin })).data.logs;
    assert.equal(ranged.length, 0);
    const now = (await req('/api/finance/logs?limit=50000&from=' + F.addDays(day, -1) + 'T00:00:00&to=' + F.addDays(day, 1) + 'T23:59:59', { cookie: admin })).data.logs;
    assert.ok(now.length >= 5);
    // dữ liệu Admin nhận đủ để dựng workbook lưu trữ
    const D = (await req('/api/finance/data', { cookie: admin })).data;
    const sh = F.archiveSheets(D, F.periodOf('all', '', D.today, D.txns, D.accounts), now, { by: 'Quản trị' });
    assert.equal(sh.length, 12); assert.ok(sh.find(s => s.name === 'Sổ thu chi').rows.length >= 4);
  } finally {
    child.kill();
    await sleep(100);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
