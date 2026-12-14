// V5.5 · Mẫu báo giá tải lên: kiểm tra tệp, quét ô giữ chỗ, điền dữ liệu giữ nguyên định dạng (public/assets/js/v55/quote-template.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
vm.runInThisContext(fs.readFileSync(path.join(root, 'public/assets/js/v55/quote-template.js'), 'utf8'), { filename: 'quote-template.js' });
const T = globalThis.GokuQuoteTemplate;
const dec = new TextDecoder(), enc = new TextEncoder();
const part = async (bytes, name) => { const f = (await T.unzip(bytes)).find(x => x.name === name); return f ? dec.decode(f.data) : null; };
const rowXml = (xml, r) => (xml.match(new RegExp(`<row\\b[^>]*\\br="${r}"[^>]*>[\\s\\S]*?</row>`)) || [])[0] || '';
const cellXml = (xml, ref) => (xml.match(new RegExp(`<c\\b[^>]*\\br="${ref}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`)) || [])[0] || '';
const unx = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const strOf = c => { const m = /<t[^>]*>([\s\S]*?)<\/t>/.exec(c); return m ? unx(m[1]) : null; };
const numOf = c => { const m = /<v>([^<]*)<\/v>/.exec(c); return m && !/\bt="/.test(c.slice(0, c.indexOf('>'))) ? Number(m[1]) : null; };

const DETAILS = {
  quote: 'GK-2026-001', customer: 'Công ty <A&B> "Hưng Thịnh" \u0001', project: 'Dự án Sky', location: 'TP.HCM', sales: 'Lan', brief: 'Chụp ảnh 6 đợt',
  items: [
    { group: 'Ảnh', code: 'PROD-A004-R7', sourceCode: 'A004', name: 'Chụp ảnh tiến độ', description: '6 đợt', unit: 'Đợt', qty: 6, price: 5500000, vat: '8' },
    { group: 'Phim', code: 'B001', name: 'Phim 60s', unit: 'Phim', qty: 3, price: 12000000, vat: '10' },
    { group: 'UE', code: 'UE1', name: 'UE app', unit: 'Gói', qty: 1, price: null, vat: 'KCT' },
    { group: '3D', code: 'D1', name: 'Model _x0041_ <b>', unit: 'Gói', qty: 2, price: 1000001, vat: 'KCT' },
    { group: 'Ảnh', code: 'A9', name: 'Ảnh lẻ', unit: 'Ảnh', qty: 3, price: 333333, vat: '' }
  ]
};
// cách tính trên màn hình (09-ratecard-vat.js totals())
function screenTotals(rows) { let net = 0, vat = 0, missing = 0; for (const row of rows) { if (row.price === null || row.price === '' || row.price === undefined || !Number.isFinite(Number(row.price))) { missing++; continue; } const base = Math.round(Math.max(0, +row.qty || 0) * Math.max(0, +row.price || 0)); net += base; vat += row.vat === 'KCT' ? 0 : Math.round(base * (+row.vat || 0) / 100); } return { net, vat, total: net + vat, missing }; }

test('V5.5 quoteData: tổng / VAT từng dòng khớp đúng màn hình, số tiền bằng chữ', () => {
  const d = T.quoteData(DETAILS, { date: new Date(2026, 9, 27) });
  assert.deepEqual(d.totals, screenTotals(DETAILS.items));
  assert.equal(d.fields.tong_truoc_vat, d.totals.net); assert.equal(d.fields.vat, d.totals.vat); assert.equal(d.fields.tong_sau_vat, d.totals.total);
  assert.equal(d.fields.ngay, '27/10/2026'); assert.equal(d.fields.so_dong_cho_gia, 1); assert.equal(d.fields.nhom_dich_vu, 'Ảnh, Phim, UE, 3D');
  assert.equal(d.items[0].ma, 'A004'); assert.equal(d.items[0].thanh_tien, 33000000); assert.equal(d.items[0].tien_vat, 2640000); assert.equal(d.items[0].vat_pct, '8%'); assert.equal(d.items[0].vat_rate, 0.08);
  assert.equal(d.items[2].don_gia, null); assert.equal(d.items[2].thanh_tien, null, 'chưa có giá → để trống, không tính là 0');
  assert.equal(d.items[3].vat_pct, 'KCT'); assert.equal(d.items[3].tien_vat, 0);
  assert.equal(d.items[4].thanh_tien, 999999); assert.equal(d.items[4].tien_vat, 0, 'VAT trống tính 0 như màn hình');
  const W = T.moneyWords;
  assert.equal(W(0), 'Không đồng'); assert.equal(W(15), 'Mười lăm đồng'); assert.equal(W(21), 'Hai mươi mốt đồng'); assert.equal(W(24), 'Hai mươi tư đồng');
  assert.equal(W(105), 'Một trăm linh năm đồng'); assert.equal(W(1000005), 'Một triệu không trăm linh năm đồng'); assert.equal(W(1005000), 'Một triệu không trăm linh năm nghìn đồng');
  assert.equal(W(2000000000), 'Hai tỷ đồng'); assert.equal(W(1234567891), 'Một tỷ hai trăm ba mươi tư triệu năm trăm sáu mươi bảy nghìn tám trăm chín mươi mốt đồng');
});

test('V5.5 mẫu trắng: quét ô giữ chỗ, nhân bản dòng hạng mục, dời hàng / ô gộp / vùng in, giữ style, số là số, escape XML', async () => {
  const blank = await T.blankTemplate({ guide: true });
  const info = await T.inspect(blank);
  assert.deepEqual(info.unknown, []); assert.deepEqual(info.itemRows, [{ sheet: 'Báo giá', row: 8 }]);
  for (const k of ['khach_hang', 'du_an', 'ngay', 'ma_bao_gia', 'tong_truoc_vat', 'vat', 'tong_sau_vat', 'sales', 'stt', 'hang_muc', 'mo_ta', 'dvt', 'so_luong', 'don_gia', 'thanh_tien', 'vat_pct']) assert.ok(info.placeholders.includes(k), k);
  assert.equal(info.warnings.length, 0, info.warnings.join('|'));
  const data = T.quoteData(DETAILS), r = await T.fill(blank, data);
  assert.deepEqual(r.unknown, []);
  const xml = await part(r.bytes, 'xl/worksheets/sheet1.xml'), wb = await part(r.bytes, 'xl/workbook.xml');
  // 5 hạng mục → dòng 8..12, khối tổng (10..16) dời xuống 4 hàng
  for (let k = 0; k < 5; k++) { const row = rowXml(xml, 8 + k); assert.ok(row, 'dòng ' + (8 + k)); assert.equal(numOf(cellXml(row, 'A' + (8 + k))), k + 1); }
  assert.equal(strOf(cellXml(xml, 'B8')), 'Chụp ảnh tiến độ');
  assert.equal(numOf(cellXml(xml, 'F8')), 5500000, 'đơn giá ghi dạng số'); assert.equal(numOf(cellXml(xml, 'G8')), 33000000); assert.equal(numOf(cellXml(xml, 'I8')), 2640000);
  assert.match(cellXml(xml, 'G9'), /\bs="5"/, 'dòng nhân bản giữ style số của dòng mẫu');
  assert.equal(numOf(cellXml(xml, 'F10')), null, 'chưa có giá → ô trống'); assert.doesNotMatch(cellXml(xml, 'F10'), /<v>/);
  assert.equal(strOf(cellXml(xml, 'H10')), 'KCT');
  assert.equal(strOf(cellXml(xml, 'A14')), 'Tổng trước VAT'); assert.equal(numOf(cellXml(xml, 'J14')), data.totals.net);
  assert.equal(numOf(cellXml(xml, 'J15')), data.totals.vat); assert.equal(numOf(cellXml(xml, 'J16')), data.totals.total);
  assert.match(cellXml(xml, 'J16'), /\bs="8"/);
  assert.equal(strOf(cellXml(xml, 'A17')), 'Bằng chữ: ' + T.moneyWords(data.totals.total));
  assert.equal(strOf(cellXml(xml, 'A20')), 'Lan · Goku');
  assert.ok(xml.includes('<mergeCell ref="A14:I14"/>') && xml.includes('<mergeCell ref="A17:J17"/>') && xml.includes('<mergeCell ref="A1:J1"/>'), 'ô gộp phía dưới dời theo, phía trên giữ nguyên');
  assert.match(xml, /<dimension ref="A1:J20"\/>/);
  assert.ok(unx(wb).includes("'Báo giá'!$A$1:$J$20"), 'vùng in mở rộng'); assert.match(wb, /fullCalcOnLoad="1"/);
  // ký tự đặc biệt: escape XML, bỏ ký tự điều khiển, bảo vệ chuỗi _xHHHH_
  const c3 = cellXml(xml, 'C3');
  assert.ok(c3.includes('Công ty &lt;A&amp;B&gt; &quot;Hưng Thịnh&quot;'), c3); assert.ok(!c3.includes('\u0001'));
  assert.ok(cellXml(xml, 'B11').includes('Model _x005F_x0041_ &lt;b&gt;'));
  // trang Hướng dẫn không bị điền / không có ô giữ chỗ lạ
  assert.ok((await part(r.bytes, 'xl/worksheets/sheet2.xml')).includes('khach_hang'));
  // không có hạng mục → giữ 1 dòng trống, không dời
  const r0 = await T.fill(blank, T.quoteData({ ...DETAILS, items: [] }));
  const x0 = await part(r0.bytes, 'xl/worksheets/sheet1.xml');
  assert.equal(strOf(cellXml(x0, 'A10')), 'Tổng trước VAT'); assert.equal(numOf(cellXml(x0, 'J10')), 0); assert.doesNotMatch(cellXml(x0, 'A8'), /<v>|<t>/);
});

// Mẫu "tự làm" giống tệp Excel thật: chuỗi dùng chung (sharedStrings), công thức, công thức dùng chung, ô gộp trong dòng hạng mục,
// kiểm tra dữ liệu, định dạng có điều kiện, hình ảnh bên dưới bảng, vùng in, calcChain, ô giữ chỗ lạ, tham chiếu sang trang khác.
async function customTemplate({ extraFiles = [], ct = '' } = {}) {
  const ss = ['Kính gửi: {{khach_hang}} ({{ma_khach}})', '{{#items}}{{stt}}', '{{hang_muc}}', '{{don_gia}}', '{{so_luong}}', 'Tổng', '{{tong_sau_vat}}', 'Ghi chú cuối', '{{vat_pct}}'];
  const si = ss.map(s => `<si><t xml:space="preserve">${s.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</t></si>`).join('');
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:F12"/><sheetData>
<row r="1"><c r="A1" s="1" t="s"><v>0</v></c></row>
<row r="3" ht="20" customHeight="1"><c r="A3" s="2" t="s"><v>1</v></c><c r="B3" s="2" t="s"><v>2</v></c><c r="D3" s="3" t="s"><v>3</v></c><c r="E3" s="3" t="s"><v>4</v></c><c r="F3" s="3"><f>D3*E3</f><v>0</v></c><c r="G3" t="s"><v>8</v></c></row>
<row r="5"><c r="E5" t="s"><v>5</v></c><c r="F5" s="3"><f>SUM(F3:F3)</f><v>0</v></c><c r="G5"><f>F5*'Báo giá'!F3+Khac!A3</f><v>0</v></c></row>
<row r="6"><c r="F6" s="3" t="s"><v>6</v></c></row>
<row r="7"><c r="A7"><f t="shared" ref="A7:A8" si="0">F5/2</f><v>0</v></c></row>
<row r="8"><c r="A8"><f t="shared" si="0"/><v>0</v></c></row>
<row r="12"><c r="A12" t="s"><v>7</v></c><c r="B12"><f>"F3 không phải tham chiếu: F3"&amp;F3</f></c></row>
</sheetData><mergeCells count="3"><mergeCell ref="B3:C3"/><mergeCell ref="A12:F12"/><mergeCell ref="A1:F1"/></mergeCells>
<conditionalFormatting sqref="F3"><cfRule type="cellIs" dxfId="0" priority="1" operator="greaterThan"><formula>100</formula></cfRule></conditionalFormatting>
<dataValidations count="1"><dataValidation type="list" sqref="G3 G5"><formula1>"8%,10%"</formula1></dataValidation></dataValidations>
<drawing r:id="rId1"/></worksheet>`;
  const drawing = `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"><xdr:twoCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>1</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to></xdr:twoCellAnchor><xdr:oneCellAnchor><xdr:from><xdr:col>4</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>8</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from></xdr:oneCellAnchor></xdr:wsDr>`;
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/calcChain.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.calcChain+xml"/>${ct}</Types>`],
    ['_rels/.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Báo giá" sheetId="1" r:id="rId1"/><sheet name="Khac" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'Báo giá'!$A$1:$F$12</definedName><definedName name="TienKhac">Khac!$A$3</definedName></definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/calcChain" Target="calcChain.xml"/></Relationships>`],
    ['xl/sharedStrings.xml', `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${ss.length}" uniqueCount="${ss.length}">${si}</sst>`],
    ['xl/worksheets/sheet1.xml', sheet],
    ['xl/worksheets/_rels/sheet1.xml.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>`],
    ['xl/drawings/drawing1.xml', drawing],
    ['xl/worksheets/sheet2.xml', `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="3"><c r="A3"><v>7</v></c><c r="B3"><f>'Báo giá'!F5</f><v>0</v></c></row></sheetData></worksheet>`],
    ['xl/calcChain.xml', `<?xml version="1.0"?><calcChain xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><c r="F3" i="1"/></calcChain>`],
    ...extraFiles
  ];
  return T.zip(files.map(([name, data]) => ({ name, data: typeof data === 'string' ? enc.encode(data) : data })));
}

test('V5.5 mẫu có sharedStrings / công thức / hình ảnh: dời tham chiếu, nhân bản ô gộp, báo ô giữ chỗ lạ', async () => {
  const tpl = await customTemplate();
  const info = await T.inspect(tpl);
  assert.deepEqual(info.unknown, ['ma_khach']); assert.ok(info.warnings.some(w => w.includes('{{ma_khach}}')));
  assert.deepEqual(info.itemRows, [{ sheet: 'Báo giá', row: 3 }]); assert.deepEqual(info.sheets, ['Báo giá', 'Khac']);
  const r = await T.fill(tpl, T.quoteData({ ...DETAILS, items: DETAILS.items.slice(0, 3) }));
  assert.deepEqual(r.unknown, ['ma_khach']);
  const files = await T.unzip(r.bytes), names = files.map(f => f.name);
  assert.ok(!names.includes('xl/calcChain.xml'), 'bỏ calcChain cũ');
  assert.doesNotMatch(await part(r.bytes, '[Content_Types].xml'), /calcChain/); assert.doesNotMatch(await part(r.bytes, 'xl/_rels/workbook.xml.rels'), /calcChain/);
  const x = await part(r.bytes, 'xl/worksheets/sheet1.xml');
  assert.equal(strOf(cellXml(x, 'A1')), 'Kính gửi: Công ty <A&B> "Hưng Thịnh"  ()', 'ô ghép chữ, ô giữ chỗ lạ để trống'); assert.match(cellXml(x, 'A1'), /t="inlineStr"/); assert.match(cellXml(x, 'A1'), /\bs="1"/);
  // dòng 3 nhân bản thành 3..5; công thức trong dòng dời theo dòng; giá trị lưu sẵn bị bỏ để Excel tính lại
  assert.match(cellXml(x, 'F3'), /<f>D3\*E3<\/f>/); assert.match(cellXml(x, 'F4'), /<f>D4\*E4<\/f>/); assert.match(cellXml(x, 'F5'), /<f>D5\*E5<\/f>/);
  assert.doesNotMatch(cellXml(x, 'F4'), /<v>/);
  assert.equal(numOf(cellXml(x, 'D4')), 12000000); assert.equal(strOf(cellXml(x, 'G5')), 'KCT'); assert.equal(strOf(cellXml(x, 'B5')), 'UE app');
  assert.match(rowXml(x, 4), /ht="20"/, 'chiều cao dòng mẫu được giữ');
  // khối dưới dời 2 hàng; SUM mở rộng; tham chiếu cùng trang (có tên trang) dời, trang khác giữ nguyên; chuỗi trong công thức giữ nguyên
  assert.match(cellXml(x, 'F7'), /<f>SUM\(F3:F5\)<\/f>/);
  assert.ok(cellXml(x, 'G7').includes("<f>F7*&apos;Báo giá&apos;!F3+Khac!A3</f>"), cellXml(x, 'G7'));
  assert.equal(numOf(cellXml(x, 'F8')), DETAILS.items.slice(0, 3).reduce((s, it) => s + (it.price == null ? 0 : Math.round(it.qty * it.price * (1 + (+it.vat || 0) / 100))), 0));
  assert.match(cellXml(x, 'A9'), /<f t="shared" ref="A9:A10" si="0">F7\/2<\/f>/); assert.match(cellXml(x, 'A10'), /<f t="shared" si="0"\/>/);
  assert.ok(cellXml(x, 'B14').includes('<f>&quot;F3 không phải tham chiếu: F3&quot;&amp;F3</f>'), cellXml(x, 'B14'));
  assert.ok(x.includes('<mergeCell ref="B3:C3"/><mergeCell ref="B4:C4"/><mergeCell ref="B5:C5"/>') && x.includes('<mergeCell ref="A14:F14"/>') && x.includes('<mergeCells count="5">'));
  assert.match(x, /<conditionalFormatting sqref="F3:F5">/); assert.match(x, /<dataValidation type="list" sqref="G3:G5 G7">/);
  assert.match(x, /<dimension ref="A1:F14"\/>/);
  const dr = await part(r.bytes, 'xl/drawings/drawing1.xml');
  assert.match(dr, /<xdr:from><xdr:col>0<\/xdr:col><xdr:colOff>0<\/xdr:colOff><xdr:row>0<\/xdr:row>/, 'logo phía trên giữ nguyên');
  assert.match(dr, /<xdr:oneCellAnchor><xdr:from><xdr:col>4<\/xdr:col><xdr:colOff>0<\/xdr:colOff><xdr:row>10<\/xdr:row>/, 'ảnh phía dưới dời 2 hàng');
  const wb = await part(r.bytes, 'xl/workbook.xml');
  assert.ok(wb.includes("&apos;Báo giá&apos;!$A$1:$F$14") && wb.includes('Khac!$A$3'), wb);
  assert.ok(wb.includes('</definedNames><calcPr fullCalcOnLoad="1"/></workbook>'), 'calcPr đặt đúng thứ tự lược đồ');
  const s2 = await part(r.bytes, 'xl/worksheets/sheet2.xml');
  assert.ok(s2.includes('<f>&apos;Báo giá&apos;!F5</f>'), 'tham chiếu từ trang khác chưa dời (chỉ dời trong trang có bảng) – Excel tính lại khi mở');
});

test('V5.5 từ chối tệp không phải .xlsx, quá lớn, có macro, mã hoá / .xls, ZIP không có workbook', async () => {
  const bad = async (bytes, re) => { await assert.rejects(T.inspect(bytes), e => { assert.match(e.message, re); assert.equal(e.userMessage, true); return true; }); };
  await bad(enc.encode('%PDF-1.7 không phải excel ......................'), /không phải Excel \.xlsx/);
  await bad(new Uint8Array([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, ...new Array(40).fill(0)]), /\.xls|mật khẩu/);
  const big = new Uint8Array(T.MAX_BYTES + 1); big.set([0x50, 0x4B, 0x03, 0x04]); await bad(big, /tối đa 2 MB/);
  const docx = await T.zip([{ name: '[Content_Types].xml', data: enc.encode('<Types/>') }, { name: 'word/document.xml', data: enc.encode('<w:document/>') }]);
  await bad(docx, /không có workbook/);
  await bad(await T.zip([{ name: 'a.txt', data: enc.encode('x') }]), /\[Content_Types\]/);
  const macro = await customTemplate({ extraFiles: [['xl/vbaProject.bin', new Uint8Array([1, 2, 3])]] });
  await bad(macro, /macro/);
  const trunc = (await T.blankTemplate()).slice(0, 300); await bad(trunc, /hỏng/);
  // .xlsx hợp lệ do Excel/openpyxl tạo bị nén deflate → giải nén được (zip() của thư viện cũng nén deflate)
  const blank = await T.blankTemplate(); assert.equal(new DataView(blank.buffer).getUint16(8, true), 8, 'tệp tạo ra dùng nén deflate');
  assert.equal((await T.inspect(blank)).ok, true);
});

test('V5.5 dời công thức: tham chiếu tuyệt đối / tương đối, hàm có số trong tên, khoảng', () => {
  const ins = (T0, d) => (r, abs, role) => role === 'end' ? (r >= T0 ? r + d : r) : (r > T0 ? r + d : r);
  assert.equal(T.shiftFormula('SUM($H$13:H13)+LOG10(A20)+ATAN2(1,2)', 'S', ins(13, 3)), 'SUM($H$13:H16)+LOG10(A23)+ATAN2(1,2)');
  assert.equal(T.shiftFormula("'Trang A'!B20+'S'!B20+S!B20", 'S', ins(13, 1)), "'Trang A'!B20+'S'!B21+S!B21");
  assert.equal(T.shiftFormula('A1:B5*2', 'S', ins(13, 1)), 'A1:B5*2');
});
