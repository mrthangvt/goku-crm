// V5.9.1 · Khớp 100% với Lark: HĐ gốc / phát sinh / giá trị nghiệm thu thực tế từng HĐ (kể cả phát sinh thiếu "Tiền thuế (thay đổi)"),
// thu thừa & còn lại ròng, bảng đối chiếu (đếm chéo theo tên), "Cập nhật số liệu từ Lark" khi nhập lại dữ liệu đã nhập bằng bản trước
// (không trùng sổ thu chi, không tạo việc / thông báo), nhận diện tệp Excel không đúng mẫu (tệp báo cáo).
// Dữ liệu thử là tệp .base NHỎ TỰ DỰNG (tên giả) – không dùng dữ liệu thật của khách.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const load = f => { const m = { exports: {} }; new Function('module', 'window', fs.readFileSync(path.join(root, f), 'utf8'))(m, undefined); return m.exports; };
const LB = load('public/assets/js/v59/lark-base.js');
const PT = load('public/assets/js/v58/payment-terms.js');
const PER = load('public/assets/js/v59/period.js');
const gunzip = (b, max) => zlib.gunzipSync(b, { maxOutputLength: max });
const ms = d => Date.parse(d + 'T00:00:00+07:00');

function buildBase() {
  const tables = [];
  const T = (id, name, fields, recs) => {
    const fieldMap = {}, byName = {};
    fields.forEach(([fid, fname, type, prop]) => { fieldMap[fid] = { id: fid, name: fname, type, property: prop || {} }; byName[fname] = fid; });
    const recordMap = {}, recordMeta = {};
    Object.entries(recs).forEach(([rid, v]) => { recordMap[rid] = {}; Object.entries(v).forEach(([k, val]) => { if (val !== undefined) recordMap[rid][byName[k]] = { value: val }; }); recordMeta[rid] = { recMeta: { createdTime: 1751530404 } }; });
    tables.push({ id, name, data: { table: { meta: { id, name: '' }, fieldMap, primaryKey: fields[0][0] }, recordMap, recordMeta } });
  };
  const txt = s => [{ type: 'text', text: s }];
  T('tblK', 'Khách hàng', [['fK1', 'Tên Khách hàng', 1], ['fK2', 'MST', 1]], { recK1: { 'Tên Khách hàng': txt('Khách Thử Một'), 'MST': txt('0399999991') }, recK2: { 'Tên Khách hàng': txt('Khách Thử Hai'), 'MST': txt('0399999992') } });
  const H = [['fH1', 'Mã Hợp đồng', 1], ['fH2', 'Tên Hợp đồng', 1], ['fH3', 'KH', 21], ['fH4', 'Ngày ký Hợp đồng', 5], ['fH5', 'Giá bán', 2], ['fH6', 'Chiết khấu', 2], ['fH7', 'Giá trước VAT', 2], ['fH8', 'Tiền Thuế', 2], ['fH9', 'Thuế GTGT', 2],
    ['fH10', 'Giá sau VAT', 2], ['fH11', 'Phát sinh +/-', 2], ['fH12', 'Tiền thuế (thay đổi)', 2], ['fH13', 'Giá trị nghiệm thu thực tế trước Thuế GTGT', 2], ['fH14', 'Giá trị nghiệm thu thực tế sau Thuế GTGT', 2], ['fH15', 'Số tiền đã thanh toán', 2], ['fH16', 'Số tiền còn lại', 2], ['fH17', 'Đợt 1', 2], ['fH18', 'Đợt 2', 2]];
  const hd = (code, name, kh, sign, pre, tax, vat, o = {}) => {
    const total = pre + tax, adj = o.adj || 0, actualPre = pre + adj, actualTotal = o.actualTotal ?? (o.taxOv != null ? actualPre + o.taxOv : total), paid = o.paid || 0;
    return { 'Mã Hợp đồng': txt(code), 'Tên Hợp đồng': txt(name), 'KH': [kh], 'Ngày ký Hợp đồng': sign ? ms(sign) : undefined, 'Giá bán': pre, 'Chiết khấu': 0, 'Giá trước VAT': pre, 'Tiền Thuế': tax, 'Thuế GTGT': vat, 'Giá sau VAT': total + 4e-9,
      'Phát sinh +/-': adj || undefined, 'Tiền thuế (thay đổi)': o.taxOv, 'Giá trị nghiệm thu thực tế trước Thuế GTGT': actualPre, 'Giá trị nghiệm thu thực tế sau Thuế GTGT': actualTotal, 'Số tiền đã thanh toán': paid, 'Số tiền còn lại': actualTotal - paid, 'Đợt 1': o.s1, 'Đợt 2': o.s2 };
  };
  T('tblH', 'Hợp đồng', H, {
    recA: hd('Goku/QUOTE701', 'HĐ A - Tour 360', 'recK1', '2026-02-01', 200000000, 16000000, 0.08, { adj: 20000000, taxOv: 17600000, paid: 108000000, s1: 108000000, s2: 108000000 }),
    recB: hd('Kame/QUOTE702', 'HĐ B - Retouch', 'recK1', '2026-03-10', 12000000, 1200000, 0.1, { adj: 3950000, actualTotal: 15950000 }),     // phát sinh thiếu thuế: Lark ghi nghiệm thu thực tế = trước thuế
    recC: hd('Goku/QUOTE703', 'HĐ C - Ảnh', 'recK2', '2026-04-15', 10000000, 800000, 0.08, { paid: 12000000 }),                             // khách trả thừa 1,2tr
    recD: hd('Goku/QUOTE704', 'Hợp đồng Trùng Tên - Phim', 'recK2', '2022-12-01', 5000000, 400000, 0.08, { paid: 5400000 }),               // Lark đếm chéo phiếu thu theo tên
    recE: hd('Goku/QUOTE704', 'Hợp đồng Trùng Tên - Phim', 'recK2', '2023-01-05', 5000000, 400000, 0.08, { paid: 5400000 }),
    recF: hd('Goku/QUOTE706', 'HĐ F - chưa ký', 'recK1', '', 3000000, 240000, 0.08, {}),
    recG: hd('Goku/QUOTE707', 'HĐ G - VAT hỗn hợp', 'recK2', '2025-05-05', 30000000, 1850000, 0.0616666667, { paid: 31850000 })
  });
  const ht = { options: [{ id: 'hCK', name: 'Chuyển khoản Công ty' }] };
  const pt = (hdid, label, day, amount) => ({ 'Tên Phiếu thu': txt(label), 'Hợp đồng': [hdid], 'Đợt': txt(label.split(' - ')[0]), 'Ngày thanh toán': day ? ms(day) : undefined, 'Tổng tiền thanh toán': amount, 'Hình thức thanh toán': 'hCK' });
  T('tblR', 'Phiếu thu', [['fR1', 'Tên Phiếu thu', 1], ['fR2', 'Hợp đồng', 21], ['fR3', 'Đợt', 1], ['fR4', 'Ngày thanh toán', 5], ['fR5', 'Tổng tiền thanh toán', 2], ['fR6', 'Hình thức thanh toán', 3, ht]], {
    recR1: pt('recA', 'Đợt 1 - HĐ A', '2026-02-20', 108000000), recR2: pt('recC', 'Đợt 1 - HĐ C', '2026-05-01', 12000000), recR3: pt('recE', 'Đợt 1 - HĐ E', '2023-02-01', 5400000),
    recR4: pt('recG', 'Đợt 1 - HĐ G', '2025-06-01', 31850000), recR5: pt('recB', 'Đợt 1 - HĐ B chờ', '', 5000000)
  });
  const tableMap = Object.fromEntries(tables.map(t => [t.id, { id: t.id, name: t.name }]));
  return JSON.stringify({ gzipSnapshot: zlib.gzipSync(Buffer.from(JSON.stringify(tables.map(t => ({ schema: { base: { name: 'CRM thử' }, tableMap, data: t.data } }))))).toString('base64'), sign: 'x' });
}
const BASE = buildBase();
const bundleOf = async () => LB.sanitize(LB.convert(await LB.readBase(Buffer.from(BASE), { gunzip }), { file: 'thu591.base' }));
const LARK = { recA: [216000000, 237600000, 220000000], recB: [13200000, 15950000, 15950000], recC: [10800000, 10800000, 10000000], recD: [5400000, 5400000, 5000000], recE: [5400000, 5400000, 5000000], recF: [3240000, 3240000, 3000000], recG: [31850000, 31850000, 30000000] };
/** Bản sao công thức contractMoney của lõi (server/workflow.js) – để chắc CRM tính lại ra đúng số đã nhập */
function coreMoney(c) {
  const vp = v => v === 'KCT' || v === '' || v == null ? 0 : Number(v) || 0;
  let net = 0, legacy = 0, own = 0;
  for (const x of c.acceptance || []) { const s = x.kind === 'dec' ? -1 : 1, a = Math.max(0, Math.round(+x.amount || 0)); net += s * a; if (x.vatRate !== undefined && x.vatRate !== null && x.vatRate !== '') own += s * Math.round(a * vp(x.vatRate) / 100); else legacy += s * a; }
  const g = Math.max(0, +c.grossValue || 0), d = Math.max(0, Math.min(g, +c.discount || 0)), value = Math.max(0, g - d + net);
  return { value, total: value + Math.round(Math.max(0, g - d + legacy) * vp(c.vatRate) / 100) + own };
}

test('V5.9.1 tiền HĐ khớp ĐÚNG TỪNG ĐỒNG với Lark: gốc = "Giá sau VAT", tổng = giá trị nghiệm thu thực tế, larkRef chỉ đọc', async () => {
  const b = await bundleOf();
  const p = LB.plan(b, {}, [], { by: 'Thử' });
  assert.equal(p.upserts.contracts.length, 7);
  for (const c of p.upserts.contracts) {
    const [orig, actual, actualPre] = LARK[c.larkId];
    assert.equal(c.total, actual, c.code + ' tổng sau phát sinh = giá trị nghiệm thu thực tế sau thuế');
    assert.equal(LB.split(c).orig, orig, c.code + ' HĐ gốc = Giá sau VAT');
    assert.equal(PER.split(c).orig, orig, c.code + ' (period.js tách giống lark-base)');
    assert.deepEqual(coreMoney(c), { value: actualPre, total: actual }, c.code + ' lõi tính lại không lệch 1 đồng');
    assert.equal(c.larkRef.total, orig); assert.equal(c.larkRef.actualTotal, actual);
  }
  const B = p.upserts.contracts.find(c => c.larkId === 'recB');
  assert.equal(B.acceptance.length, 1); assert.equal(B.acceptance[0].amount, 3950000); assert.ok(B.acceptance[0].vatRate < 0, 'Lark thiếu thuế phát sinh → VAT phát sinh suy từ giá trị nghiệm thu thực tế (âm)');
  assert.match(B.acceptance[0].note, /suy từ giá trị nghiệm thu thực tế/);
  const G = p.upserts.contracts.find(c => c.larkId === 'recG');
  assert.notEqual(G.vatRate, '6.17'); assert.equal(Math.round(30000000 * Number(G.vatRate) / 100), 1850000, 'VAT hỗn hợp: % chính xác để tiền thuế đúng từng đồng');
  assert.equal(p.upserts.contracts.find(c => c.larkId === 'recA').vatRate, '8', 'VAT chuẩn giữ nguyên 8');
  assert.equal(p.warnings.filter(w => w.kind === 'money_diff').length, 0);
  // thu thừa: còn lại ròng âm, mọi đợt coi như đã thu đủ (không nhắc nợ / không dự báo)
  const C = p.upserts.contracts.find(c => c.larkId === 'recC');
  const m = PER.money(C, 12000000); assert.deepEqual([m.left, m.over, m.net], [0, 1200000, -1200000]);
  assert.ok(PT.stageRows(C, p.upserts.receipts, '2026-11-08').every(x => x.status === 'paid' && x.left === 0));
  assert.equal(PT.debtReport([C], p.upserts.receipts, '2026-11-08').rows.length, 0);
});

test('V5.9.1 bảng đối chiếu với Lark theo năm: Khớp 100%, đếm chéo theo tên → "tổng khớp", lệch có lý do', async () => {
  const b = await bundleOf();
  const p = LB.plan(b, {}, [], {});
  const R = LB.reconcile(p.upserts.contracts, p.upserts.receipts);
  assert.equal(R.count, 7); assert.equal(R.ok, true); assert.equal(R.diffCount, 0);
  const y26 = R.years.find(y => y.year === '2026');
  assert.deepEqual(y26.lark, { orig: 240000000, adj: 21600000 + 2750000, total: 264350000, paid: 120000000, net: 144350000 });
  assert.deepEqual(y26.crm, y26.lark, '2026: Giá sau VAT gốc, phát sinh, nghiệm thu thực tế, đã thu, còn lại ròng (gồm thu thừa −1,2tr) khớp');
  assert.ok(R.years.find(y => y.year === 'none'), 'mục "Chưa có ngày ký"');
  const y22 = R.years.find(y => y.year === '2022');
  assert.equal(y22.ok, true); assert.equal(y22.rawOk, false, 'số Lark ghi nhận đếm chéo khác CRM'); assert.equal(y22.cross, 1); assert.equal(y22.crossPaid, 5400000);
  assert.equal(R.crossCount, 1); assert.equal(R.diffs[0].cross, true); assert.equal(R.diffs[0].ok, true); assert.match(R.diffs[0].reason, /đếm chéo/);
  // xem trước: số Lark lấy từ tệp, số CRM là dữ liệu SAU khi nhập
  const pre = LB.reconcilePlan(b, {}, p); assert.equal(pre.ok, true); assert.equal(pre.count, 7);
  // CRM xác nhận thêm phiếu thu sau khi nhập → lệch có lý do
  const extra = p.upserts.receipts.concat([{ id: 'pt_x', contractId: p.upserts.contracts.find(c => c.larkId === 'recF').id, amount: 1000000, status: 'Đã xác nhận' }]);
  const R2 = LB.reconcile(p.upserts.contracts, extra);
  assert.equal(R2.ok, false); assert.equal(R2.diffCount, 1); assert.match(R2.diffs.find(d => !d.ok).reason, /Đã thu trong CRM khác/);
  assert.equal(R2.years.find(y => y.year === 'none').diff.paid, 1000000);
});

test('V5.9.1 "Cập nhật số liệu từ Lark": dữ liệu nhập bằng bản trước được cập nhật tiền / phát sinh / larkRef, phiếu đã xác nhận không đổi', async () => {
  const b = await bundleOf();
  const fresh = LB.plan(b, {}, [], {}).upserts;
  // giả lập dữ liệu nhập bằng 5.9.0: không có larkRef; HĐ B phát sinh tính VAT 10% (17.545.000 thay vì 15.950.000)
  const old = JSON.parse(JSON.stringify(fresh));
  old.contracts.forEach(c => { delete c.larkRef; });
  const oB = old.contracts.find(c => c.larkId === 'recB');
  oB.acceptance[0].vatRate = 10; Object.assign(oB, coreMoney(oB)); oB.vatAmount = oB.total - oB.value;
  oB.schedule = [{ id: 1, label: 'Thanh toán 100%', percent: 100, amount: oB.total, due: '' }];
  assert.equal(oB.total, 17545000);
  const skip = LB.plan(b, old, [], { mode: 'skip' });
  assert.equal(skip.counts.contracts.update, 0, 'không bật cập nhật → Bỏ qua giữ nguyên');
  assert.equal(LB.reconcilePlan(b, old, skip).ok, false, 'đối chiếu báo lệch HĐ B');
  for (const mode of ['skip', 'fill']) {
    const ref = LB.plan(b, old, [], { mode, refresh: true });
    assert.equal(ref.refresh, true);
    assert.equal(ref.counts.contracts.update, 7, mode + ': mọi HĐ được bổ sung larkRef'); assert.equal(ref.counts.contracts.refresh, 7);
    assert.equal(ref.counts.contracts.new, 0); assert.equal(ref.counts.receipts.new + ref.counts.receipts.update, 0, 'không tạo / sửa phiếu thu');
    const nB = ref.upserts.contracts.find(c => c.larkId === 'recB');
    assert.equal(nB.total, 15950000); assert.equal(nB.schedule[0].amount, 15950000, 'số tiền đợt theo tổng mới'); assert.equal(nB.id, oB.id);
    assert.deepEqual(nB.importLog.at(-1).mode, 'refresh');
    assert.equal(ref.upserts.contracts.find(c => c.larkId === 'recA').total, 237600000);
    assert.equal(LB.reconcilePlan(b, old, ref).ok, true, 'sau cập nhật: Khớp 100%');
    // nhập lại lần nữa → không còn gì để ghi
    const merged = { ...old, contracts: old.contracts.map(c => ref.upserts.contracts.find(x => x.id === c.id) || c) };
    const again = LB.plan(b, merged, [], { mode, refresh: true });
    assert.equal(again.counts.contracts.update + again.counts.receipts.update + again.counts.contracts.new, 0, mode + ': idempotent');
  }
  // HĐ có phiếu thu lập trong CRM (ngoài Lark) → không đổi tiền / lịch, chỉ bổ sung số liệu đối chiếu
  const own = JSON.parse(JSON.stringify(old));
  own.receipts.push({ id: 'pt_crm', contractId: oB.id, amount: 1000000, status: 'Chờ xác nhận' });
  const r3 = LB.plan(b, own, [], { refresh: true }), b3 = r3.upserts.contracts.find(c => c.larkId === 'recB');
  assert.equal(b3.total, 17545000); assert.ok(b3.larkRef);
});

test('V5.9.1 nhận diện tệp Excel không đúng mẫu (chọn nhầm tệp báo cáo) – 1 thông báo, không liệt kê lỗi', () => {
  const report = [['Mã HĐ', 'Năm ký', 'Khách hàng', 'Sales', 'Trạng thái CRM', 'Giá sau VAT (Lark)'], ['Goku/QUOTE1', '2026', 'Khách', 'A', 'Đã ký', 1000]];
  const names = ['Tổng hợp', 'Cảnh báo', 'Khớp người dùng', 'Hợp đồng', 'Công nợ còn lại'];
  assert.equal(LB.excelKind(names, report), 'report');
  assert.throws(() => LB.fromSheets({ contracts: report }, { sheetNames: names }), e => e.code === 'wrong_file' && e.message === LB.WRONG_FILE && /CRM\.base/.test(e.message) && /tải mẫu nhập/.test(e.message));
  // báo cáo đối chiếu xuất từ CRM: sheet đầu ghi "KHÔNG DÙNG TỆP NÀY ĐỂ NHẬP"
  assert.equal(LB.excelKind(['Hướng dẫn', 'Đối chiếu theo năm', 'HĐ lệch'], [['BÁO CÁO ĐỐI CHIẾU LARK ↔ GOKU CRM – KHÔNG DÙNG TỆP NÀY ĐỂ NHẬP']]), 'report');
  assert.equal(LB.excelKind(['Sheet1'], [['A', 'B'], [1, 2]]), 'unknown');
  assert.throws(() => LB.fromSheets({ contracts: [['A', 'B'], [1, 2]] }, { sheetNames: ['Sheet1'] }), e => e.code === 'wrong_file' && /không đúng mẫu nhập/.test(e.message));
  // mẫu nhập / tệp "Xuất Excel" của CRM (kể cả cột thêm V5.9.1) vẫn nhập được
  const H = LB.TPL.contracts.map(c => c[1]).concat(['Đã thu (đã xác nhận)', 'Giá trị HĐ gốc (sau VAT)', 'Tổng sau phát sinh', 'Lark: Giá sau VAT']);
  const row = LB.TPL.contracts.map(c => ({ code: 'HĐ-1', customer: 'Khách', grossValue: 100000000, vatRate: 8, total: 108000000 })[c[0]] ?? '').concat([0, 108000000, 108000000, 108000000]);
  assert.equal(LB.excelKind(['Hợp đồng', 'Lịch thanh toán', 'Phiếu thu'], [H, row]), 'template');
  const xb = LB.fromSheets({ contracts: [H, row] }, { sheetNames: ['Hợp đồng', 'Lịch thanh toán', 'Phiếu thu'] });
  assert.equal(xb.contracts.length, 1); assert.equal(xb.warnings.filter(w => w.level === 'error').length, 0);
});

// ---------------------------------------------------------------- máy chủ: nhập lại dữ liệu đã nhập bằng bản trước
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v591-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', REMINDERS_ENABLED: '0' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = t => new Promise(r => setTimeout(r, t));
async function req(url, { method = 'GET', cookie = '', body, raw } = {}) {
  const headers = { ...(cookie ? { Cookie: cookie } : {}) };
  if (body) headers['Content-Type'] = 'application/json';
  if (raw) headers['Content-Type'] = 'application/octet-stream';
  const r = await fetch(baseUrl + url, { method, headers, body: raw || (body ? JSON.stringify(body) : undefined) });
  const t = await r.text();
  return { status: r.status, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

test('V5.9.1 máy chủ: nhập lại cập nhật số liệu Lark (mặc định bật khi có dữ liệu cũ), không trùng sổ thu chi, không việc / thông báo, Khớp 100%', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const cookieOf = async u => { const r = await fetch(baseUrl + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Password!123456' }) }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await cookieOf('admin');
    for (const [u, n, r] of [['hoso', 'Phạm Thu Hà', 'project_admin'], ['ketoan', 'Đỗ Kế Toán', 'accountant']]) assert.equal((await req('/api/users', { method: 'POST', cookie: admin, body: { username: u, name: n, role: r, password: 'Password!123456' } })).status, 200);
    const [pa, kt] = await Promise.all(['hoso', 'ketoan'].map(cookieOf));
    const st = async c => (await req('/api/state', { cookie: c })).data.data;
    assert.equal((await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'tasks', type: 'set', value: [] }] } })).status, 200);
    const preview = () => req('/api/contracts59/import/preview?kind=base&name=thu591.base', { method: 'POST', cookie: pa, raw: Buffer.from(BASE) });
    let r = await preview(); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.refresh, false, 'CRM chưa có dữ liệu Lark cũ → không bật'); assert.equal(r.data.recon.ok, true, 'xem trước: Khớp 100%');
    r = await req('/api/contracts59/import/commit', { method: 'POST', cookie: pa, body: { token: r.data.token } }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.recon.ok, true); assert.equal(r.data.recon.count, 7); assert.equal(r.data.recon.crossCount, 1);
    await sleep(300);
    // giả lập dữ liệu nhập bằng 5.9.0: không có larkRef, HĐ B tính VAT phát sinh 10%
    let s = await st(admin);
    const legacy = s.contracts.map(c => { const x = { ...c }; delete x.larkRef; return x; });
    r = await req('/api/state/ops', { method: 'POST', cookie: pa, body: { ops: [{ key: 'contracts', type: 'items', upserts: legacy }] } }); assert.equal(r.status, 200, r.text);
    const cB = s.contracts.find(c => c.larkId === 'recB');
    // sửa phát sinh qua API giữ nguyên % VAT chính xác (âm) của dòng nhập từ Lark khi không đổi …
    r = await req(`/api/contracts51/${cB.id}/acceptance`, { method: 'PUT', cookie: pa, body: { lines: cB.acceptance.map(l => ({ ...l, vatRate: Math.round(l.vatRate * 100) / 100, note: 'kiểm tra' })) } }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.contract.total, 15950000, 'không làm tròn % VAT dòng nhập từ Lark khi người dùng không đổi');
    // … và giả lập bản 5.9.0: VAT phát sinh 10%
    r = await req(`/api/contracts51/${cB.id}/acceptance`, { method: 'PUT', cookie: pa, body: { lines: cB.acceptance.map(l => ({ ...l, vatRate: 10 })) } }); assert.equal(r.status, 200, r.text);
    await sleep(300);
    s = await st(admin);
    assert.equal(s.contracts.find(c => c.larkId === 'recB').total, 17545000, 'lõi tính lại theo VAT cũ');
    assert.ok(s.contracts.every(c => !c.larkRef));
    const fin0 = (await req('/api/finance/data', { cookie: kt })).data.txns.filter(t => t.source === 'receipt');
    const notif0 = (await req('/api/notifications', { cookie: kt })).data.items.length;
    const tasks0 = s.tasks.length, rcpt0 = JSON.stringify(s.receipts.filter(x => x.status === 'Đã xác nhận'));
    // nhập lại cùng tệp sau khi cài 5.9.1: "Cập nhật số liệu từ Lark" bật sẵn, chế độ mặc định "Bỏ qua"
    r = await preview(); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.legacyLark, 7); assert.equal(r.data.refresh, true, 'phát hiện dữ liệu cũ → bật sẵn'); assert.equal(r.data.mode, 'skip');
    assert.equal(r.data.counts.contracts.refresh, 7); assert.equal(r.data.recon.ok, true);
    const off = await req('/api/contracts59/import/plan', { method: 'POST', cookie: pa, body: { token: r.data.token, refresh: false } });
    assert.equal(off.data.counts.contracts.update, 0); assert.equal(off.data.recon.ok, false, 'tắt cập nhật → đối chiếu báo lệch HĐ B');
    assert.equal((await req('/api/contracts59/import/commit', { method: 'POST', cookie: kt, body: { token: r.data.token } })).status, 403, 'Kế toán chỉ xem trước');
    r = await req('/api/contracts59/import/commit', { method: 'POST', cookie: pa, body: { token: r.data.token, mode: 'skip' } }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.counts.contracts.update, 7); assert.equal(r.data.counts.receipts.update + r.data.counts.receipts.new, 0);
    assert.equal(r.data.ledger.created, 0, 'không thêm dòng sổ thu chi'); assert.equal(r.data.recon.ok, true, 'kết quả nhập: Khớp 100%');
    await sleep(400);
    s = await st(admin);
    assert.equal(s.contracts.find(c => c.larkId === 'recB').total, 15950000); assert.ok(s.contracts.every(c => c.larkRef && c.larkRef.actualTotal > 0));
    assert.equal(JSON.stringify(s.receipts.filter(x => x.status === 'Đã xác nhận')), rcpt0, 'phiếu đã xác nhận không đổi');
    assert.equal(s.tasks.length, tasks0, 'không tạo việc');
    assert.equal((await req('/api/notifications', { cookie: kt })).data.items.length, notif0, 'không thông báo');
    const fin1 = (await req('/api/finance/data', { cookie: kt })).data.txns.filter(t => t.source === 'receipt');
    assert.deepEqual(fin1.map(t => t.id).sort(), fin0.map(t => t.id).sort(), 'sổ thu chi không trùng');
    // lần sau: không còn dữ liệu cũ → không bật, không có gì để ghi
    r = await preview(); assert.equal(r.data.refresh, false); assert.equal(r.data.legacyLark, 0);
    assert.equal(Object.values(r.data.counts).reduce((a, c) => a + c.new + c.update, 0), 0);
    // lịch sử ghi chế độ, hoàn tác lần cập nhật khôi phục bản cũ
    const h = await req('/api/contracts59/import/history', { cookie: pa });
    assert.equal(h.data.items[0].counts.contracts.refresh, 7);
  } finally { child.kill(); }
});
