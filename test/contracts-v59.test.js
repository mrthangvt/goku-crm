// V5.9 · Nhập / xuất dữ liệu Hợp đồng: bộ chuyển đổi Lark Base (.base) dùng chung, Excel theo mẫu, so khớp trùng & chế độ trùng,
// nhập ở máy chủ 1 giao dịch (idempotent), quyền, không sinh việc / thông báo hàng loạt, ghi Sổ thu chi, hoàn tác, xuất → nhập vòng tròn.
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
const gunzip = (b, max) => zlib.gunzipSync(b, { maxOutputLength: max });
const ms = d => Date.parse(d + 'T00:00:00+07:00'); // ngày giờ VN → ms (như Lark)

// ---------------------------------------------------------------- tệp .base mẫu (tên giả)
function buildBase() {
  const opt = (id, name) => ({ id, name });
  const tables = [];
  const T = (id, name, fields, recs) => {
    const fieldMap = {}, byName = {};
    fields.forEach(([fid, fname, type, prop]) => { fieldMap[fid] = { id: fid, name: fname, type, property: prop || {} }; byName[fname] = fid; });
    const recordMap = {}, recordMeta = {};
    Object.entries(recs).forEach(([rid, v]) => { recordMap[rid] = {}; Object.entries(v).forEach(([k, val]) => { recordMap[rid][byName[k]] = { value: val }; }); recordMeta[rid] = { recMeta: { createdTime: 1751530404 } }; });
    tables.push({ id, name, data: { table: { meta: { id, name: '' }, fieldMap, primaryKey: fields[0][0] }, recordMap, recordMeta } });
  };
  const txt = s => [{ type: 'text', text: s }], url = (t, l) => [{ type: 'url', text: t, link: l }], user = n => ({ users: [{ userId: '1', name: n, enName: n }] });
  const bus = (types, data) => JSON.stringify({ bus_type: types, data });
  T('tblP', 'Dự án', [['fP1', 'Dự án', 1], ['fP2', 'Miền', 3, { options: [opt('optMN', 'Miền Nam'), opt('optMB', 'Miền Bắc')] }], ['fP3', 'Khu vực', 3, { options: [opt('optHCM', 'HCM')] }]],
    { recP1: { 'Dự án': txt('Khu đô thị Sông Xanh'), 'Miền': 'optMN', 'Khu vực': 'optHCM' } });
  T('tblK', 'Khách hàng', [['fK1', 'Tên Khách hàng', 1], ['fK2', 'Tên Công ty', 1], ['fK3', 'MST', 1], ['fK4', 'Địa chỉ trên GPKD', 1], ['fK5', 'Email nhận hoá đơn', 1], ['fK6', 'Brand', 3, { options: [opt('optG', 'Goku'), opt('optKa', 'Kame')] }],
    ['fK7', 'Sales', 11], ['fK8', 'mã định danh', 1005], ['fK9', 'Dự án', 21, { tableId: 'tblP' }], ['fK10', 'Ngày nhập', 5]],
  { recK1: { 'Tên Khách hàng': txt('Sao Mai Land'), 'Tên Công ty': txt('CÔNG TY CP ĐỊA ỐC SAO MAI'), 'MST': txt('0311111111'), 'Địa chỉ trên GPKD': txt('1 Đường A, TP.HCM'), 'Email nhận hoá đơn': url('ketoan@saomai.vn', 'mailto:ketoan@saomai.vn'), 'Brand': 'optG', 'Sales': user('Nguyễn Văn An'), 'mã định danh': [{ sequence: '7', number: '7' }], 'Dự án': ['recP1'], 'Ngày nhập': ms('2025-03-01') },
    recK2: { 'Tên Khách hàng': txt('Hoà Bình Group'), 'MST': txt('0322222222'), 'Brand': 'optKa', 'Sales': user('Trần Thị Bình'), 'Ngày nhập': ms('2024-05-02') },
    recK3: { 'Tên Khách hàng': txt('Khách <script>alert(1)</script>'), 'Brand': 'optG' } });
  T('tblC', 'Contact', [['fC1', 'Tên liên hệ', 1], ['fC2', 'Số điện thoại', 1], ['fC3', 'Email', 1], ['fC4', 'Chức vụ', 1], ['fC5', 'Khách hàng', 21, { tableId: 'tblK' }], ['fC6', 'Sales', 11], ['fC7', 'Sinh nhật', 5], ['fC8', 'Mức độ thân thiết', 3, { options: [opt('optT', 'Thân thiết')] }]],
    { recC1: { 'Tên liên hệ': txt('Chị Mai'), 'Số điện thoại': txt('0909 111 222'), 'Chức vụ': txt('Trưởng phòng MKT'), 'Khách hàng': ['recK1'], 'Sales': user('Nguyễn Văn An'), 'Sinh nhật': ms('1990-07-15'), 'Mức độ thân thiết': 'optT' },
      recC2: { 'Tên liên hệ': txt('Anh Bình'), 'Email': url('binh@hoabinh.vn', 'mailto:binh@hoabinh.vn'), 'Khách hàng': ['recK2'] },
      recC3: {} });
  const svc = { options: [opt('optAnh', 'Ảnh'), opt('optPhim', 'Phim'), opt('optWeb', 'Web')] };
  const st = { options: [opt('oMoi', 'Mới'), opt('oBG', 'Báo giá'), opt('oChot', 'Chốt'), opt('oXong', 'Xong'), opt('oTB', 'Thất bại')] };
  const hdst = { options: [opt('oCo', 'Có Hợp đồng'), opt('oKo', 'Không có Hợp đồng'), opt('oCancel', 'Cancel')] };
  T('tblD', 'Cơ hội', [['fD1', 'Mã định danh', 1005], ['fD2', 'Tên Dự án', 1], ['fD3', 'Khách hàng', 21, { tableId: 'tblK' }], ['fD4', 'Contact', 21, { tableId: 'tblC' }], ['fD5', 'Dịch vụ', 4, svc], ['fD6', 'Giá bán', 2], ['fD7', 'Chiết khấu', 2], ['fD8', 'Tiền Thuế', 2],
    ['fD9', 'Tình trạng', 24, st], ['fD10', 'Sales', 11], ['fD11', 'Account', 11], ['fD12', 'Ngày tạo', 5], ['fD13', 'Ngày chốt', 5], ['fD14', 'Link Báo giá', 15], ['fD15', 'Nguồn', 3, { options: [opt('oMkt', 'Marketing'), opt('oSales', 'Sales')] }], ['fD16', 'Trạng thái Hợp đồng', 3, hdst], ['fD17', 'Mã Báo giá', 20], ['fD18', 'Lý do không chốt', 3, { options: [opt('oGia', 'Giá cao')] }]],
  { recD1: { 'Mã định danh': [{ number: '901' }], 'Tên Dự án': txt('Tour 360 Sông Xanh'), 'Khách hàng': ['recK1'], 'Contact': ['recC1'], 'Dịch vụ': ['optAnh', 'optWeb'], 'Giá bán': 200000000, 'Chiết khấu': 0, 'Tiền Thuế': 16000000, 'Tình trạng': 'oChot', 'Sales': user('Nguyễn Văn An'), 'Account': user('nguyen van an'), 'Ngày tạo': ms('2026-01-05'), 'Ngày chốt': ms('2026-01-20'), 'Link Báo giá': url('BG', 'https://drive.example.com/bg901'), 'Nguồn': 'oMkt', 'Trạng thái Hợp đồng': 'oCo', 'Mã Báo giá': null },
    recD2: { 'Mã định danh': [{ number: '702' }], 'Tên Dự án': txt('Ảnh tiến độ'), 'Khách hàng': ['recK2'], 'Dịch vụ': ['optAnh'], 'Giá bán': 50000000, 'Chiết khấu': 5000000, 'Tiền Thuế': 3600000, 'Tình trạng': 'oXong', 'Sales': user('Trần Thị Bình'), 'Ngày tạo': ms('2025-02-01'), 'Ngày chốt': ms('2025-02-10'), 'Nguồn': 'oSales', 'Trạng thái Hợp đồng': 'oKo' },
    recD3: { 'Mã định danh': [{ number: '703' }], 'Tên Dự án': txt('Phim 3D'), 'Khách hàng': ['recK2'], 'Dịch vụ': ['optPhim'], 'Giá bán': 80000000, 'Tình trạng': 'oTB', 'Sales': user('Lê Văn Cường'), 'Ngày tạo': ms('2025-06-01'), 'Lý do không chốt': 'oGia' },
    recD4: { 'Mã định danh': [{ number: '904' }], 'Tên Dự án': txt('Web dự án'), 'Khách hàng': ['recK1'], 'Dịch vụ': ['optWeb'], 'Giá bán': 30000000, 'Tình trạng': 'oBG', 'Sales': user('Nguyễn Văn An'), 'Ngày tạo': ms('2026-09-01') } });
  const look = { targetField: 'fldX' };
  T('tblH', 'Hợp đồng', [['fH1', 'Mã Hợp đồng', 20], ['fH2', 'Tên Hợp đồng', 20], ['fH3', 'Mã Báo giá', 19, look], ['fH4', 'Cơ hội', 21, { tableId: 'tblD' }], ['fH5', 'KH', 21, { tableId: 'tblK' }], ['fH6', 'Contact', 21, { tableId: 'tblC' }],
    ['fH7', 'Sales', 19, look], ['fH8', 'Account', 19, look], ['fH9', 'Người làm', 11], ['fH10', 'Ngày ký Hợp đồng', 5], ['fH11', 'Giá bán', 19, look], ['fH12', 'Chiết khấu', 19, look], ['fH13', 'Giá trước VAT', 19, look], ['fH14', 'Tiền Thuế', 19, look],
    ['fH15', 'Thuế GTGT', 20], ['fH16', 'Giá sau VAT', 19, look], ['fH17', 'Phát sinh +/-', 2], ['fH18', 'Tiền thuế (thay đổi)', 2], ['fH19', 'Giá trị nghiệm thu thực tế sau Thuế GTGT', 20], ['fH20', 'Số tiền đã thanh toán', 19, look], ['fH21', 'Số tiền còn lại', 20],
    ['fH22', 'Đợt 1', 2], ['fH23', 'Đợt 2', 2], ['fH24', 'Số đợt thanh toán', 2], ['fH25', '6/2026', 2], ['fH26', '7/2026', 2], ['fH27', 'Link scan Hợp đồng', 15], ['fH28', 'Trạng thái Hợp đồng', 19, look], ['fH29', 'Luồng Hợp đồng', 24, { options: [opt('lMoi', 'Mới'), opt('lCho', 'Chờ thanh toán'), opt('lXong', 'Xong')] }], ['fH30', 'Brand', 19, look]],
  { recH1: { 'Mã Hợp đồng': bus([201], ['Goku/QUOTE901']), 'Tên Hợp đồng': bus([201], ['Hợp đồng Sao Mai Land - Tour 360 Sông Xanh - Ảnh,Web']), 'Mã Báo giá': bus([201], ['QUOTE901']), 'Cơ hội': ['recD1'], 'KH': ['recK1'], 'Contact': ['recC1'],
      'Sales': bus([11], [{ name: 'Nguyễn Văn An' }]), 'Account': bus([11], [null]), 'Người làm': user('Phạm Thu Hà'), 'Ngày ký Hợp đồng': ms('2026-02-01'), 'Giá bán': bus([2], [200000000]), 'Chiết khấu': bus([2], [0]), 'Giá trước VAT': bus([202], [200000000]), 'Tiền Thuế': bus([2], [16000000]),
      'Thuế GTGT': bus([202], [0.08]), 'Giá sau VAT': bus([202], [216000000]), 'Phát sinh +/-': 20000000, 'Tiền thuế (thay đổi)': 17600000, 'Giá trị nghiệm thu thực tế sau Thuế GTGT': bus([202], [237600000]), 'Số tiền đã thanh toán': bus([202], [108000000]), 'Số tiền còn lại': bus([202], [129600000]),
      'Đợt 1': 108000000, 'Đợt 2': 108000000, 'Số đợt thanh toán': 2, '7/2026': 129600000, 'Link scan Hợp đồng': url('Scan', 'https://drive.example.com/scan1'), 'Trạng thái Hợp đồng': bus([3], ['oCo']), 'Luồng Hợp đồng': 'lCho', 'Brand': bus([3], ['optG']) },
    recH2: { 'Mã Hợp đồng': bus([201], ['Kame/QUOTE702']), 'Tên Hợp đồng': bus([201], ['Hợp đồng Hoà Bình Group - Ảnh tiến độ - Ảnh']), 'Mã Báo giá': bus([201], ['QUOTE702']), 'Cơ hội': ['recD2'], 'KH': ['recK2'], 'Sales': bus([11], [{ name: 'Trần Thị Bình' }]), 'Ngày ký Hợp đồng': ms('2025-02-12'),
      'Giá bán': bus([2], [50000000]), 'Chiết khấu': bus([2], [5000000]), 'Giá trước VAT': bus([202], [45000000]), 'Tiền Thuế': bus([2], [3600000]), 'Thuế GTGT': bus([202], [0.08]), 'Giá sau VAT': bus([202], [48600000]), 'Giá trị nghiệm thu thực tế sau Thuế GTGT': bus([202], [48600000]), 'Số tiền đã thanh toán': bus([202], [48600000]), 'Số tiền còn lại': bus([202], [0]),
      'Trạng thái Hợp đồng': bus([3], ['oKo']), 'Luồng Hợp đồng': 'lXong' },
    recH3: { 'Mã Hợp đồng': bus([201], ['/']), 'Tên Hợp đồng': bus([201], ['Hợp đồng']), 'Giá bán': bus([2], [10000000]), 'Giá trước VAT': bus([202], [10000000]), 'Tiền Thuế': bus([2], [800000]), 'Thuế GTGT': bus([202], [0.08]), 'Giá sau VAT': bus([202], [10800000]), 'Trạng thái Hợp đồng': bus([3], ['oCancel']), 'Luồng Hợp đồng': 'lMoi' },
    recH4: { 'Mã Hợp đồng': bus([201], ['Kame/QUOTE702']), 'Tên Hợp đồng': bus([201], ['Hợp đồng phụ lục']), 'KH': ['recK2'], 'Giá bán': bus([2], [20000000]), 'Giá trước VAT': bus([202], [20000000]), 'Tiền Thuế': bus([2], [1600000]), 'Thuế GTGT': bus([202], [0.08]), 'Giá sau VAT': bus([202], [21600000]), 'Đợt 1': 10000000, 'Trạng thái Hợp đồng': bus([3], ['oCo']), 'Luồng Hợp đồng': 'lMoi' } });
  const inv = { options: [opt('iCo', 'Có'), opt('iKo', 'Không có')] }, ht = { options: [opt('hCK', 'Chuyển khoản Công ty'), opt('hTM', 'Tiền mặt')] };
  const fl = { options: [opt('fXong', 'Xong'), opt('fCho', 'Chờ thanh toán'), opt('fKT', 'Đã kết thúc')] };
  T('tblR', 'Phiếu thu', [['fR1', 'Tên Phiếu thu', 20], ['fR2', 'Hợp đồng', 21, { tableId: 'tblH' }], ['fR3', 'Đợt', 1], ['fR4', 'Ngày thanh toán', 5], ['fR5', 'Tổng tiền thanh toán', 2], ['fR6', 'Hình thức thanh toán', 3, ht], ['fR7', 'Trạng thái Hoá đơn', 3, inv], ['fR8', 'Ngày ký Hoá đơn', 5],
    ['fR9', 'Người làm', 11], ['fR10', 'Luồng phiếu thu thường', 24, fl], ['fR11', 'Luồng phiếu thu có hoá đơn', 24, fl], ['fR12', 'Ngày tạo phiếu thu', 5], ['fR13', 'Tên Công ty', 19, look]],
  { recR1: { 'Tên Phiếu thu': bus([201], ['Đợt 1 (50%) - Hợp đồng Sao Mai']), 'Hợp đồng': ['recH1'], 'Đợt': txt('Đợt 1 (50%)'), 'Ngày thanh toán': ms('2025-12-20'), 'Tổng tiền thanh toán': 108000000, 'Hình thức thanh toán': 'hCK', 'Trạng thái Hoá đơn': 'iCo', 'Ngày ký Hoá đơn': ms('2025-12-18'), 'Người làm': user('Đỗ Kế Toán'), 'Luồng phiếu thu thường': 'fXong', 'Luồng phiếu thu có hoá đơn': 'fXong', 'Ngày tạo phiếu thu': ms('2025-12-15'), 'Tên Công ty': bus([1], [{ type: 'text', text: 'CÔNG TY CP ĐỊA ỐC SAO MAI' }]) },
    recR2: { 'Tên Phiếu thu': bus([201], ['Đợt 2 (50%) - Hợp đồng Sao Mai']), 'Hợp đồng': ['recH1'], 'Đợt': txt('Đợt 2 (50%)'), 'Tổng tiền thanh toán': 129600000, 'Hình thức thanh toán': 'hCK', 'Trạng thái Hoá đơn': 'iCo', 'Luồng phiếu thu thường': 'fCho', 'Luồng phiếu thu có hoá đơn': 'fCho', 'Ngày tạo phiếu thu': ms('2026-10-01') },
    recR3: { 'Tên Phiếu thu': bus([201], ['Chi phí chụp hình - Hoà Bình']), 'Hợp đồng': ['recH2'], 'Đợt': txt('Chi phí chụp hình'), 'Ngày thanh toán': ms('2026-02-15'), 'Tổng tiền thanh toán': 48600000, 'Hình thức thanh toán': 'hTM', 'Trạng thái Hoá đơn': 'iKo', 'Luồng phiếu thu thường': 'fXong', 'Luồng phiếu thu có hoá đơn': 'fXong' },
    recR4: { 'Tên Phiếu thu': bus([201], ['Đợt 1 - không gắn HĐ']), 'Đợt': txt('Đợt 1'), 'Ngày thanh toán': ms('2026-03-01'), 'Tổng tiền thanh toán': 5000000, 'Hình thức thanh toán': 'hTM' },
    recR5: { 'Tên Phiếu thu': bus([201], ['Đợt 1 - phụ lục (đã kết thúc)']), 'Hợp đồng': ['recH4'], 'Đợt': txt('Đợt 1'), 'Tổng tiền thanh toán': 10000000, 'Hình thức thanh toán': 'hCK', 'Trạng thái Hoá đơn': 'iCo', 'Luồng phiếu thu thường': 'fKT', 'Luồng phiếu thu có hoá đơn': 'fKT' } });
  const tableMap = Object.fromEntries(tables.map(t => [t.id, { id: t.id, name: t.name }]));
  const snap = tables.map(t => ({ schema: { base: { name: 'CRM thử' }, tableMap, data: t.data } }));
  return JSON.stringify({ gzipSnapshot: zlib.gzipSync(Buffer.from(JSON.stringify(snap))).toString('base64'), sign: 'x' });
}
const BASE = buildBase();
const bundleOf = async () => LB.sanitize(LB.convert(await LB.readBase(Buffer.from(BASE), { gunzip }), { file: 'thu.base' }));

test('V5.9 bộ chuyển đổi .base: giải mã ô / tra cứu / lựa chọn / ngày, ánh xạ trạng thái, cảnh báo, tiền phát sinh', async () => {
  await assert.rejects(LB.readBase('x'.repeat(31 * 1024 * 1024), { gunzip }), /30 MB/);
  await assert.rejects(LB.readBase('không phải json', { gunzip }), /không phải JSON/);
  await assert.rejects(LB.readBase(JSON.stringify({ a: 1 }), { gunzip }), /gzipSnapshot/);
  const b = await bundleOf();
  assert.deepEqual(b.stats.counts, { customers: 3, contacts: 2, deals: 4, contracts: 4, receipts: 5, projects: 1 });
  const k1 = b.customers.find(x => x.larkId === 'recK1');
  assert.equal(k1.legalName, 'CÔNG TY CP ĐỊA ỐC SAO MAI'); assert.equal(k1.taxCode, '0311111111'); assert.equal(k1.invoiceEmail, 'ketoan@saomai.vn');
  assert.deepEqual(k1.brands, ['Goku']); assert.equal(k1.owner, 'Nguyễn Văn An'); assert.deepEqual(k1.projects, ['Khu đô thị Sông Xanh']); assert.equal(k1.region, 'Miền Nam'); assert.equal(k1.created, '2025-03-01');
  assert.equal(b.contacts.find(x => x.larkId === 'recC1').birthday, '1990-07-15');
  assert.equal(b.contacts.find(x => x.larkId === 'recC2').email, 'binh@hoabinh.vn');
  const d1 = b.deals.find(x => x.larkId === 'recD1');
  assert.equal(d1.quote, 'QUOTE901', 'Mã Báo giá = "QUOTE" & Mã định danh khi công thức rỗng');
  assert.equal(d1.name, 'Sao Mai Land - Tour 360 Sông Xanh - Ảnh,Web');
  assert.deepEqual(d1.services, ['Ảnh', 'Web']); assert.equal(d1.status, 'Chốt'); assert.equal(d1.origin, 'Marketing'); assert.equal(d1.closedDate, '2026-01-20'); assert.equal(d1.vatRate, '8');
  assert.equal(b.deals.find(x => x.larkId === 'recD2').status, 'Hoàn thành', 'Xong → Hoàn thành');
  assert.equal(b.deals.find(x => x.larkId === 'recD3').status, 'Thất bại');
  const h1 = b.contracts.find(x => x.larkId === 'recH1'), h2 = b.contracts.find(x => x.larkId === 'recH2'), h3 = b.contracts.find(x => x.larkId === 'recH3');
  assert.equal(h1.code, 'Goku/QUOTE901'); assert.equal(h1.signDate, '2026-02-01'); assert.equal(h1.status, 'Đang thực hiện'); assert.equal(h1.sales, 'Nguyễn Văn An'); assert.equal(h1.brand, 'Goku', 'lookup lựa chọn (bus 3) tra mã lựa chọn bảng khác');
  assert.equal(h1.larkContractStatus, 'Có Hợp đồng'); assert.deepEqual(h1.months, [{ ym: '2026-07', amount: 129600000 }]);
  assert.equal(LB.money5(h1).total, 237600000, 'HĐ gốc 216tr + phát sinh 20tr với "Tiền thuế (thay đổi)" 17,6tr');
  assert.equal(h2.contractType, 'nocontract'); assert.equal(h2.status, 'Hoàn thành');
  assert.ok(!h3.code, 'mã "/" → rỗng'); assert.equal(h3.status, 'Đã huỷ');
  const kinds = b.stats.warnings;
  for (const k of ['no_sign_date', 'empty_code', 'dup_code', 'receipt_nocontract', 'receipt_unpaid']) assert.ok(kinds[k] > 0, k);
  assert.ok(b.people.some(p => p.name === 'Phạm Thu Hà' && p.roles.includes('Người làm (Sales Admin)')));
  assert.equal(b.customers.find(x => x.larkId === 'recK3').name, 'Khách <script>alert(1)</script>', 'giữ nguyên văn bản – giao diện escape khi hiển thị');
  // năm ký
  assert.deepEqual(LB.yearsOf(b).map(y => y.year), ['none', '2026', '2025']);
});

test('V5.9 kế hoạch nhập: khớp trùng, chế độ trùng, lọc năm, idempotent, đợt V5.8, phiếu thu, người dùng', async () => {
  const b = await bundleOf();
  const users = [{ id: 1, name: 'Nguyễn Văn An', username: 'an', role: 'sales' }, { id: 2, name: 'Trần Thị Bình', username: 'binh', role: 'sales' }, { id: 3, name: 'Phạm Thu Hà', username: 'ha', role: 'project_admin' }];
  const p = LB.plan(b, {}, users, { by: 'Admin' });
  assert.deepEqual(Object.fromEntries(Object.entries(p.counts).map(([k, v]) => [k, v.new])), { customers: 3, contacts: 2, deals: 4, contracts: 4, receipts: 4 });
  assert.equal(p.counts.receipts.error, 1, 'phiếu không gắn HĐ = lỗi, bỏ qua');
  const c1 = p.upserts.contracts.find(c => c.larkId === 'recH1');
  assert.equal(c1.total, 237600000); assert.equal(c1.acceptance.length, 1); assert.equal(c1.acceptanceTotal, 20000000);
  assert.equal(c1.status, 'Đang thực hiện'); assert.equal(c1.preparer, 'Phạm Thu Hà'); assert.equal(c1.account, 'Nguyễn Văn An', 'Account lấy từ cơ hội, khớp tên không dấu / hoa thường');
  // lịch thanh toán: đợt Lark 108tr + 108tr (theo HĐ gốc) ≠ tổng sau phát sinh → giữ tỷ lệ 50/50, chưa có căn cứ tính hạn (due rỗng)
  assert.deepEqual(c1.schedule.map(s => [s.id, s.label, s.percent, s.due]), [[1, 'Đợt 1', 50, ''], [2, 'Đợt 2', 50, '']]);
  assert.deepEqual(c1.schedule.map(x => x.expectedDate), ['2026-07-31', '2026-07-31'], 'cột kế hoạch 7/2026 (129,6tr = phần còn lại đợt 1 + đợt 2) → ngày dự kiến cuối tháng');
  assert.equal(c1.schedule[1].confidence, 'medium');
  const deal = p.upserts.deals.find(d => d.larkId === 'recD1');
  assert.equal(c1.dealId, deal.id); assert.equal(typeof deal.id, 'number', 'id cơ hội dạng số (giao diện so sánh +id)');
  assert.ok(deal.closedAt, 'cơ hội Chốt có closedAt → luồng tự động không ghi ngày chốt = hôm nay');
  assert.equal(deal.customerId, p.upserts.customers.find(k => k.larkId === 'recK1').id);
  const r1 = p.upserts.receipts.find(r => r.larkId === 'recR1'), r2 = p.upserts.receipts.find(r => r.larkId === 'recR2'), r3 = p.upserts.receipts.find(r => r.larkId === 'recR3'), r5 = p.upserts.receipts.find(r => r.larkId === 'recR5');
  assert.equal(r1.status, 'Đã xác nhận'); assert.equal(r1.stageId, 1); assert.equal(r1.date, '2025-12-20'); assert.equal(r1.invoiceDate, '2025-12-18'); assert.equal(r1.method, 'Chuyển khoản');
  assert.equal(r2.status, 'Chờ xác nhận'); assert.equal(r2.stageId, 2); assert.equal(r2.step, 'issued', 'phiếu chờ không ở bước request/draft → lõi không sinh việc hoá đơn nháp');
  assert.equal(r3.status, 'Đã xác nhận'); assert.equal(r3.noInvoice, true); assert.equal(r3.method, 'Tiền mặt'); assert.equal(r3.stageId, 1, 'HĐ 1 đợt → phiếu "Chi phí…" vào đợt duy nhất');
  assert.equal(r5.status, 'Đã huỷ', 'luồng "Đã kết thúc" chưa thu → huỷ');
  // đối trừ V5.8 đúng đợt
  const rows = PT.stageRows(c1, p.upserts.receipts, '2026-11-08');
  assert.deepEqual(rows.map(x => [x.paid, x.left]), [[108000000, 10800000], [0, 118800000]]);
  assert.ok(p.people.find(x => x.name === 'Lê Văn Cường' && !x.matched)); assert.ok(p.warnings.some(w => w.kind === 'user_unmatched'));
  assert.equal(p.upserts.deals.find(d => d.larkId === 'recD3').sales, 'Lê Văn Cường', 'không khớp → giữ tên văn bản');
  // idempotent: kế hoạch trên chính dữ liệu đã nhập → toàn bộ trùng, không ghi
  for (const mode of ['skip', 'fill', 'overwrite']) {
    const again = LB.plan(b, p.upserts, users, { mode });
    for (const k of Object.keys(again.counts)) assert.equal(again.counts[k].new + again.counts[k].update, 0, mode + ' ' + k);
  }
  // khớp dữ liệu CRM có sẵn (không có larkId): HĐ theo mã, khách theo MST, liên hệ theo SĐT, cơ hội theo mã Quote
  const cur = { customers: [{ id: 11, name: 'Sao Mai (cũ)', taxCode: '0311-111-111', address: '' }], contacts: [{ id: 21, name: 'Mai', phone: '+84909111222' }], deals: [{ id: 31, quote: 'QUOTE901', name: 'Deal cũ', customer: 'Sao Mai Land', status: 'Chốt', price: 1 }, { id: 32, quote: 'QUOTE904', name: 'Deal CRM khác', customer: 'Công ty khác', status: 'Brief' }],
    contracts: [{ id: 'hd_old', code: 'Goku/QUOTE901', name: 'HĐ cũ', total: 216000000, status: 'Đã ký', schedule: [{ id: 1, percent: 100 }] }], receipts: [] };
  const skip = LB.plan(b, cur, users, { mode: 'skip' });
  assert.equal(skip.counts.customers.dup, 1); assert.equal(skip.counts.contacts.dup, 1); assert.equal(skip.counts.deals.dup, 1); assert.equal(skip.counts.contracts.dup, 1);
  assert.equal(skip.upserts.deals.some(d => d.larkId === 'recD4'), true, 'cùng số Quote nhưng khác khách hàng → KHÔNG gộp (CRM đánh số Quote riêng)');
  assert.deepEqual(skip.matches.map(m => m.key + ':' + m.by).sort(), ['contacts:SĐT', 'contracts:mã HĐ', 'customers:MST', 'deals:mã Quote']);
  assert.equal(skip.upserts.contracts.some(c => c.id === 'hd_old'), false, 'Bỏ qua: không sửa bản ghi đã có');
  assert.equal(skip.upserts.receipts.find(r => r.larkId === 'recR1').contractId, 'hd_old', 'phiếu thu gắn vào HĐ đã có');
  const fill = LB.plan(b, cur, users, { mode: 'fill' });
  const k = fill.upserts.customers.find(x => x.id === 11);
  assert.equal(k.name, 'Sao Mai (cũ)', 'Điền trống: giữ tên đang có'); assert.equal(k.address, '1 Đường A, TP.HCM', 'điền trường trống'); assert.equal(k.larkId, 'recK1');
  assert.deepEqual(fill.before.customers.map(x => x.id), [11], 'lưu bản cũ để hoàn tác');
  const over = LB.plan(b, cur, users, { mode: 'overwrite' });
  assert.equal(over.upserts.customers.find(x => x.id === 11).name, 'Sao Mai Land');
  assert.equal(over.upserts.contracts.find(x => x.id === 'hd_old').total, 237600000);
  // lọc năm ký 2025 → chỉ HĐ 2025 + phiếu, cơ hội, khách liên quan
  const y = LB.plan(b, {}, users, { years: ['2025'] });
  assert.equal(y.counts.contracts.total, 1); assert.equal(y.counts.receipts.total, 1); assert.deepEqual(y.upserts.customers.map(x => x.larkId), ['recK2']);
  // không ghi sổ → đánh dấu lịch sử
  assert.equal(LB.plan(b, {}, users, { toLedger: false }).upserts.receipts.every(r => r.importedHistoric === true), true);
});

test('V5.9 Excel theo mẫu: làm sạch dữ liệu, xuất → sửa → nhập lại vòng tròn', async () => {
  const b = await bundleOf();
  const p = LB.plan(b, {}, [], {});
  const cur = p.upserts;
  // dựng sheet giống nút "Xuất Excel" (cột mẫu nhập + mã tham chiếu)
  const H = LB.TPL.contracts.map(c => c[1]);
  const refOf = x => x.larkId || 'crm_' + x.id;
  const rows = [H].concat(cur.contracts.map(c => {
    const st = c.schedule.map(s => Math.round(c.total * s.percent / 100));
    const v = { code: c.code, quote: c.quote, name: c.name, customer: c.customer, sales: c.sales, signDate: c.signDate ? c.signDate.split('-').reverse().join('/') : '', status: c.status, contractType: c.contractType === 'nocontract' ? 'Không HĐ' : 'Hợp đồng',
      grossValue: c.grossValue, discount: c.discount, vatRate: Number(c.vatRate), adjust: c.acceptanceTotal || 0, total: c.total, stage1: st[0] || '', stage2: st[1] || '', ref: refOf(c) };
    return LB.TPL.contracts.map(x => v[x[0]] ?? '');
  }));
  const R = [LB.TPL.receipts.map(c => c[1])].concat(cur.receipts.map(r => { const c = cur.contracts.find(x => x.id === r.contractId); return [c.code, 'Đợt ' + r.stageId, r.receivedDate ? r.receivedDate.split('-').reverse().join('/') : '', r.amount, r.method, '', r.noInvoice ? 'x' : '', r.note, refOf(r)]; }));
  const xb = LB.fromSheets({ contracts: rows, receipts: R }, { file: 'xuat.xlsx' });
  const back = LB.plan(LB.sanitize(xb), cur, [], { mode: 'overwrite' });
  for (const k of ['contracts', 'receipts']) assert.equal(back.counts[k].new, 0, 'nhập lại tệp vừa xuất không tạo trùng: ' + k);
  assert.equal(back.counts.contracts.dup, cur.contracts.length);
  // sửa 1 dòng (ghi chú) → chỉ cập nhật đúng hợp đồng đó
  rows[1][LB.TPL.contracts.findIndex(c => c[0] === 'note')] = 'Đã đối chiếu';
  const back2 = LB.plan(LB.sanitize(LB.fromSheets({ contracts: rows }, {})), cur, [], { mode: 'overwrite' });
  assert.equal(back2.counts.contracts.update, 1); assert.equal(back2.upserts.contracts[0].note, 'Đã đối chiếu');
  // HĐ mới từ Excel + làm sạch: trường lạ bị bỏ, URL không hợp lệ bị bỏ, ngày dd/mm/yyyy, số có dấu chấm
  const nb = LB.fromSheets({ contracts: [H, LB.TPL.contracts.map(c => ({ code: 'HĐ-X-1', customer: 'Khách mới', signDate: '05/11/2026', grossValue: '100.000.000', vatRate: '10', scanLink: 'javascript:alert(1)', stage1: 55000000, stage2: 55000000 })[c[0]] ?? '')] }, { file: 'moi.xlsx' });
  nb.contracts[0].evil = '<img src=x onerror=alert(1)>'; nb.contracts[0].larkId = 'x"><script>';
  const sb = LB.sanitize(nb), c = sb.contracts[0];
  assert.equal(c.evil, undefined); assert.equal(c.scanLink, undefined); assert.equal(c.signDate, '2026-11-05'); assert.equal(c.grossValue, 100000000); assert.equal(c.larkId, 'xscript');
  const pn = LB.plan(sb, cur, [], {});
  assert.equal(pn.counts.contracts.new, 1); assert.equal(pn.upserts.contracts[0].total, 110000000); assert.equal(pn.upserts.contracts[0].status, 'Đã ký');
  assert.throws(() => LB.fromSheets({ contracts: [['A', 'B'], [1, 2]] }), /mẫu/);
});

// ---------------------------------------------------------------- máy chủ
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v59-'));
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

test('V5.9 máy chủ: quyền, nhập 1 lần idempotent, không spam việc / thông báo, Sổ thu chi, hoàn tác', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const cookieOf = async u => { const r = await fetch(baseUrl + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Password!123456' }) }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await cookieOf('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); };
    await mk('hoso', 'Phạm Thu Hà', 'project_admin'); await mk('ketoan', 'Đỗ Kế Toán', 'accountant'); await mk('vanan', 'Nguyễn Văn An', 'sales'); await mk('binh', 'Trần Thị Bình', 'sales'); await mk('giamdoc', 'Ban Giám đốc', 'bod');
    const [pa, kt, an, bod] = await Promise.all(['hoso', 'ketoan', 'vanan', 'giamdoc'].map(cookieOf));
    const st = async c => (await req('/api/state', { cookie: c })).data.data;
    // dữ liệu nền (như trình duyệt tạo khi mở lần đầu) + 1 hợp đồng có sẵn
    let r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'tasks', type: 'set', value: [] }, { key: 'deals', type: 'items', upserts: [{ id: 1, quote: 'QUOTE1', name: 'Deal sẵn', customer: 'Khách sẵn', sales: 'Nguyễn Văn An', status: 'Báo giá', price: 1000000 }] }] } });
    assert.equal(r.status, 200, r.text);
    const notif0 = (await req('/api/notifications', { cookie: kt })).data.items.length;
    const preview = who => req('/api/contracts59/import/preview?kind=base&name=thu.base', { method: 'POST', cookie: who, raw: Buffer.from(BASE) });
    // quyền
    assert.equal((await preview(an)).status, 403, 'Sales không xem trước / nhập');
    r = await preview(kt); assert.equal(r.status, 200, r.text); assert.equal(r.data.canImport, false);
    assert.equal(r.data.counts.contracts.new, 4); assert.ok(r.data.warnings.length > 0); assert.equal(r.data.stats.counts.receipts, 5);
    assert.equal((await req('/api/contracts59/import/commit', { method: 'POST', cookie: kt, body: { token: r.data.token } })).status, 403, 'Kế toán chỉ xem trước');
    assert.equal((await req('/api/contracts59/import/commit', { method: 'POST', cookie: pa, body: { token: r.data.token } })).status, 410, 'phiên xem trước của người khác không dùng được');
    assert.equal((await req('/api/contracts59/import/preview?kind=base', { method: 'POST', cookie: pa, raw: Buffer.from('{"a":1}') })).status, 400);
    // làm sạch gói Excel gửi lên
    r = await req('/api/contracts59/import/preview', { method: 'POST', cookie: pa, body: { kind: 'bundle', file: 'x.xlsx', bundle: { contracts: [{ larkId: 'xl_1', code: 'HĐ-E1', name: '<b>HĐ</b>', grossValue: 1000, vatRate: '8', evil: 'x', status: 'Hack', signDate: 'abc' }], receipts: [{ larkId: 'r', contractLarkId: 'xl_1', amount: -5 }] } } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.counts.contracts.new, 1); assert.equal(r.data.source, 'excel');
    // năm + chế độ (xem trước lại theo tuỳ chọn)
    r = await preview(pa); const token = r.data.token;
    let pl = await req('/api/contracts59/import/plan', { method: 'POST', cookie: pa, body: { token, years: ['2025'] } });
    assert.equal(pl.status, 200); assert.equal(pl.data.counts.contracts.total, 1);
    // nhập thật (Sales Admin)
    r = await req('/api/contracts59/import/commit', { method: 'POST', cookie: pa, body: { token, mode: 'skip' } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.counts.contracts.new, 4); assert.equal(r.data.counts.receipts.new, 4); assert.equal(r.data.ledger.created, 2, '2 phiếu đã xác nhận → 2 dòng Thu');
    assert.ok(r.data.ledgerNote.beforeOpening.count >= 1, 'phiếu năm 2025 có ngày trước ngày số dư đầu kỳ (01/01 năm nay)');
    const imp1 = r.data.importId;
    await sleep(400);
    let s = await st(admin);
    assert.equal(s.contracts.length, 4); assert.equal(s.receipts.length, 4); assert.equal(s.deals.length, 5); assert.equal(s.customers.length, 3);
    assert.equal(s.tasks.length, 0, 'không tạo việc cho dữ liệu lịch sử'); assert.equal((s.projects || []).length, 0, 'không tạo dự án PM');
    assert.equal((await req('/api/notifications', { cookie: kt })).data.items.length, notif0, 'Kế toán không nhận thông báo hàng loạt');
    assert.equal((await req('/api/notifications', { cookie: pa })).data.items.length, 0);
    // phạm vi dữ liệu: Sales An chỉ thấy HĐ của mình
    const sa = await st(an); assert.ok(sa.contracts.every(c => c.sales === 'Nguyễn Văn An')); assert.ok(sa.contracts.length >= 1);
    // Sổ thu chi
    const fin = await req('/api/finance/data', { cookie: kt });
    const rc = fin.data.txns.filter(t => t.source === 'receipt' && t.status === 'active');
    assert.equal(rc.length, 2); assert.deepEqual(rc.map(t => t.amount).sort(), [108000000, 48600000].sort());
    assert.equal(rc.find(t => t.amount === 48600000).accountId, 'acc_cash', 'Tiền mặt → quỹ tiền mặt');
    // người dùng lưu tiếp (Sales sửa cơ hội Chốt, Sales Admin sửa HĐ, Kế toán sửa phiếu chờ) → luồng tự động không sinh việc cho bản ghi nhập
    const d1 = s.deals.find(d => d.larkId === 'recD1'), c1 = s.contracts.find(c => c.larkId === 'recH1'), r2 = s.receipts.find(x => x.larkId === 'recR2');
    r = await req('/api/state/ops', { method: 'POST', cookie: an, body: { ops: [{ key: 'deals', type: 'items', upserts: [{ ...d1, note: 'gọi lại' }] }] } }); assert.equal(r.status, 200, r.text);
    r = await req('/api/state/ops', { method: 'POST', cookie: pa, body: { ops: [{ key: 'contracts', type: 'items', upserts: [{ ...c1, note: 'kiểm tra' }] }] } }); assert.equal(r.status, 200, r.text);
    r = await req('/api/state/ops', { method: 'POST', cookie: kt, body: { ops: [{ key: 'receipts', type: 'items', upserts: [{ ...r2, invoiceNo: '0001' }] }] } }); assert.equal(r.status, 200, r.text);
    await sleep(500);
    s = await st(admin);
    assert.equal(s.tasks.filter(t => !t.done).length, 0, 'không sinh việc: ' + JSON.stringify(s.tasks.map(t => t.autoKey)));
    assert.equal((s.projects || []).length, 0);
    assert.equal(s.deals.find(d => d.larkId === 'recD1').closedAt.slice(0, 10), '2026-01-20');
    assert.equal(s.contracts.find(c => c.larkId === 'recH1').total, 237600000, 'lõi tính lại tiền phát sinh ra đúng giá trị đã nhập');
    // nhập lại cùng tệp → không ghi gì
    r = await preview(pa); assert.equal(r.data.counts.contracts.new, 0);
    r = await req('/api/contracts59/import/commit', { method: 'POST', cookie: pa, body: { token: r.data.token } }); assert.equal(r.status, 200); assert.equal(r.data.written, 0);
    // hoàn tác: bản ghi đã sửa sau khi nhập → dừng an toàn
    let h = await req('/api/contracts59/import/history', { cookie: kt }); assert.equal(h.status, 200); assert.equal(h.data.items.length, 1); assert.equal(h.data.items[0].undoable, true);
    assert.equal((await req(`/api/contracts59/import/${imp1}/undo`, { method: 'POST', cookie: kt })).status, 403);
    r = await req(`/api/contracts59/import/${imp1}/undo`, { method: 'POST', cookie: pa }); assert.equal(r.status, 409, r.text); assert.match(r.data.error, /đã được sửa/);
    // trả lại như lúc nhập rồi hoàn tác được
    s = await st(admin);
    const orig = LB.plan(await bundleOf(), {}, [], {});
    void orig;
    r = await req('/api/state/ops', { method: 'POST', cookie: an, body: { ops: [{ key: 'deals', type: 'items', upserts: [{ ...s.deals.find(d => d.larkId === 'recD1'), note: undefined }] }] } }); assert.equal(r.status, 200);
    r = await req('/api/state/ops', { method: 'POST', cookie: pa, body: { ops: [{ key: 'contracts', type: 'items', upserts: [{ ...s.contracts.find(c => c.larkId === 'recH1'), note: c1.note }] }] } }); assert.equal(r.status, 200);
    r = await req('/api/state/ops', { method: 'POST', cookie: kt, body: { ops: [{ key: 'receipts', type: 'items', upserts: [{ ...s.receipts.find(x => x.larkId === 'recR2'), invoiceNo: undefined }] }] } }); assert.equal(r.status, 200);
    r = await req(`/api/contracts59/import/${imp1}/undo`, { method: 'POST', cookie: bod }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.removed.contracts, 4); assert.equal(r.data.ledger.voided, 2, 'dòng sổ của phiếu đã xoá bị gỡ');
    s = await st(admin);
    assert.equal(s.contracts.length, 0); assert.equal(s.receipts.length, 0); assert.deepEqual(s.deals.map(d => d.id), [1]);
    // nhập lại với tuỳ chọn KHÔNG ghi Sổ thu chi → phiếu "lịch sử", Tài chính bỏ qua
    r = await preview(pa);
    r = await req('/api/contracts59/import/commit', { method: 'POST', cookie: pa, body: { token: r.data.token, toLedger: false } }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.ledger.created + r.data.ledger.restored, 0); assert.ok(r.data.ledger.skipped >= 2);
    s = await st(admin); assert.ok(s.receipts.filter(x => x.status === 'Đã xác nhận').every(x => x.importedHistoric === true));
    const fin2 = await req('/api/finance/data', { cookie: kt });
    assert.equal(fin2.data.txns.filter(t => t.source === 'receipt' && t.status === 'active').length, 0);
    h = await req('/api/contracts59/import/history', { cookie: pa });
    assert.deepEqual(h.data.items.map(x => [x.status, x.undoable]), [['done', true], ['undone', false]]);
    assert.equal(h.data.items[0].toLedger, false);
  } finally { child.kill(); }
});
