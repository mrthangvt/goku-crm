// V5.15 · Mẫu báo giá công ty tự cập nhật theo cơ hội: ô giữ chỗ viết kiểu khác (có dấu, tiếng Anh) và mẫu KHÔNG có ô giữ chỗ
// (điền theo nhãn "Khách hàng:", "Dịch vụ:", "Người phụ trách:", "Ngày:" ở phần đầu báo giá).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
vm.runInThisContext(fs.readFileSync(path.join(root, 'public/assets/js/v55/quote-template.js'), 'utf8'), { filename: 'quote-template.js' });
const T = globalThis.GokuQuoteTemplate;
const dec = new TextDecoder(), enc = new TextEncoder();
const unx = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const cellXml = (xml, ref) => (xml.match(new RegExp(`<c\\b[^>]*\\br="${ref}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`)) || [])[0] || '';
const strOf = c => { const m = /<t[^>]*>([\s\S]*?)<\/t>/.exec(c); return m ? unx(m[1]) : null; };
const is = (ref, t) => `<c r="${ref}" t="inlineStr"><is><t>${t}</t></is></c>`;
async function workbook(rowsXml, merges = '') {
  const files = await T.unzip(await T.blankTemplate());
  const sheet = files.find(f => f.name === 'xl/worksheets/sheet1.xml');
  sheet.data = enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + rowsXml + '</sheetData>' + merges + '</worksheet>');
  return T.zip(files);
}
const DETAILS = { quote: 'QUOTE3901', customer: 'Công ty Giả Định', project: 'Khu đô thị Mẫu', sales: 'Nguyễn Sales', salesPhone: '0900000000', services: 'Tour 360, Phim 3D', contact: 'Anh Minh',
  items: [{ group: 'Tour 360', name: 'Tour 360', unit: 'Gói', qty: 1, price: 50000000, vat: '8' }] };

test('V5.15 ô giữ chỗ viết khác (có dấu / tiếng Anh / tên quen) vẫn điền đúng', async () => {
  const wb = await workbook('<row r="1">' + is('A1', '{{Khách hàng}}') + is('B1', '{{ dich vu }}') + is('C1', 'Phụ trách: {{ten_kinh_doanh}} – {{SĐT sales}}') + is('D1', '{{customer}}') + is('E1', '{{la_hoan_toan}}') + '</row>');
  const out = await T.fill(wb, T.quoteData(DETAILS));
  const x = dec.decode((await T.unzip(out.bytes)).find(f => f.name === 'xl/worksheets/sheet1.xml').data);
  assert.equal(strOf(cellXml(x, 'A1')), 'Công ty Giả Định'); assert.equal(strOf(cellXml(x, 'B1')), 'Tour 360, Phim 3D');
  assert.equal(strOf(cellXml(x, 'C1')), 'Phụ trách: Nguyễn Sales – 0900000000'); assert.equal(strOf(cellXml(x, 'D1')), 'Công ty Giả Định');
  assert.deepEqual(out.unknown, ['la_hoan_toan']); assert.ok(T.isKnown('Tên khách hàng') && T.isKnown('nhân viên kinh doanh'));
});

test('V5.15 mẫu không có ô giữ chỗ: điền theo nhãn ở phần đầu, không đụng bảng hạng mục / chân trang', async () => {
  const rows =
    '<row r="1">' + is('A1', 'BÁO GIÁ DỊCH VỤ') + '</row>' +
    '<row r="2">' + is('A2', 'Kính gửi:') + '<c r="B2"/>' + is('C2', 'Số báo giá:') + is('D2', '..........') + '</row>' +
    '<row r="3">' + is('A3', 'Dịch vụ: Chụp ảnh (mẫu)') + is('C3', 'Ngày: 01/01/2025') + '</row>' +
    '<row r="4">' + is('A4', 'Người phụ trách:') + '</row>' +
    '<row r="5">' + is('A5', 'Dự án:') + is('C5', 'Khách hàng:') + '</row>' +
    '<row r="7">' + is('A7', 'STT') + is('B7', 'Dịch vụ') + '</row>' +
    '<row r="8">' + is('A8', '{{#items}}{{stt}}') + is('B8', '{{hang_muc}}') + '</row>' +
    '<row r="10">' + is('A10', 'Khách hàng: ký tên') + '</row>';
  const wb = await workbook(rows, '<mergeCells count="1"><mergeCell ref="A4:B4"/></mergeCells>');
  const out = await T.fill(wb, T.quoteData(DETAILS, { date: new Date(2026, 10, 12) }));
  const x = dec.decode((await T.unzip(out.bytes)).find(f => f.name === 'xl/worksheets/sheet1.xml').data);
  assert.equal(strOf(cellXml(x, 'B2')), 'Công ty Giả Định', 'ô trống bên phải nhãn');
  assert.equal(strOf(cellXml(x, 'D2')), 'QUOTE3901', 'ô chấm chấm bên phải');
  assert.equal(strOf(cellXml(x, 'A3')), 'Dịch vụ: Tour 360, Phim 3D', 'thay phần chữ mẫu sau dấu :');
  assert.equal(strOf(cellXml(x, 'C3')), 'Ngày: 12/11/2026');
  assert.equal(strOf(cellXml(x, 'C4')), 'Nguyễn Sales', 'sau vùng gộp A4:B4 (ô chưa có trong mẫu → thêm)');
  assert.equal(strOf(cellXml(x, 'B5')), 'Khu đô thị Mẫu');
  assert.equal(strOf(cellXml(x, 'C5')), 'Khách hàng:', 'mỗi trường chỉ điền 1 lần');
  assert.equal(strOf(cellXml(x, 'B7')), 'Dịch vụ', 'tiêu đề bảng (không có dấu :) giữ nguyên');
  assert.equal(strOf(cellXml(x, 'A10')), 'Khách hàng: ký tên', 'dưới bảng hạng mục không đụng');
  assert.deepEqual(out.labels, ['du_an', 'khach_hang', 'ma_bao_gia', 'dich_vu', 'ngay', 'sales'].sort());
  assert.match(x, /<row r="4"[^>]*><c r="A4"[^>]*>[\s\S]*?<\/c><c r="C4"/, 'ô thêm đúng thứ tự cột');
});

test('V5.15 mẫu ĐÃ có ô giữ chỗ cho trường đó → không điền thêm theo nhãn', async () => {
  const wb = await workbook('<row r="1">' + is('A1', 'Khách hàng:') + is('B1', '{{khach_hang}}') + is('C1', 'Dịch vụ:') + '</row>');
  const out = await T.fill(wb, T.quoteData(DETAILS));
  const x = dec.decode((await T.unzip(out.bytes)).find(f => f.name === 'xl/worksheets/sheet1.xml').data);
  assert.equal(strOf(cellXml(x, 'A1')), 'Khách hàng:'); assert.equal(strOf(cellXml(x, 'B1')), 'Công ty Giả Định'); assert.equal(strOf(cellXml(x, 'D1')), 'Tour 360, Phim 3D');
  assert.deepEqual(out.labels, ['dich_vu']);
});
