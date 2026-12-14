// V5.7 · Cơ hội: dựng dòng xuất Excel (số tiền là số, hoa hồng chỉ khi được xem) + tệp .xlsx tối giản hợp lệ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const X = (() => { const m = { exports: {} }; new Function('module', 'window', fs.readFileSync(path.join(root, 'public/assets/js/v57/deals-export.js'), 'utf8'))(m, undefined); return m.exports; })();

const deals = [
  { id: 1, quote: 'QUOTE3801', name: 'Tour 360 Vạn Xuân', customer: 'Sun Group', contactId: 7, contact: 'Lan', sales: 'Phạm Tiến Sỹ', brand: 'Goku', status: 'Chốt', price: 100000000, acceptanceAdjust: 5000000, discount: 2000000, refund: 1000000,
    serviceItems: [{ service: 'Tour 360', amount: 60000000, vat: '8' }, { service: 'Lập trình Tour 360', amount: 40000000, vat: 'KCT' }], origin: 'Marketing', leadSource: 'Facebook', year: '2026', created: '2026-09-01', createdBy: 'Sỹ',
    closedAt: '2026-10-15T03:00:00.000Z', history: [{ at: '10:00:00 20/10/2026', text: 'Sửa' }], notes: [{ text: 'Gọi lại', date: '01/10/2026' }, 'Khách ưng'], commissionRate: 5, marketingShare: 20 },
  { id: 2, quote: 'QUOTE3802', name: 'Chụp ảnh <Kame>', customer: 'Kame & Co', sales: 'BOD', status: 'Brief', price: '12.500.000', serviceItems: [{ service: 'Chụp ảnh', amount: 12500000, vat: '8' }], created: '2026-10-02' }
];
const contactOf = d => d.contactId === 7 ? { name: 'Nguyễn Lan', phone: '0909 123 456', email: 'lan@sun.vn' } : null;

test('V5.7 cơ hội: dòng xuất đủ cột, số tiền là số, giá trị sau nghiệm thu, ngày', () => {
  const sh = X.dealSheet(deals, { contactOf, commission: false });
  const [head, r1, r2, tot] = sh.rows;
  for (const c of ['Mã Quote', 'Tên cơ hội', 'Khách hàng', 'Người liên hệ', 'SĐT liên hệ', 'Email liên hệ', 'Sales phụ trách', 'Dịch vụ', 'Giá trị dự kiến (trước VAT)', 'Giá trị sau nghiệm thu', 'Trạng thái', 'Nguồn', 'Ngày tạo', 'Ngày cập nhật', 'Ngày chốt', 'Ghi chú']) assert.ok(head.includes(c), c);
  assert.ok(!head.some(h => /hoa hồng/i.test(h)), 'không xuất hoa hồng khi không được xem');
  const at = c => head.indexOf(c);
  assert.equal(r1[at('Mã Quote')], 'QUOTE3801'); assert.equal(r1[at('Người liên hệ')], 'Nguyễn Lan'); assert.equal(r1[at('SĐT liên hệ')], '0909 123 456');
  assert.equal(r1[at('Giá trị dự kiến (trước VAT)')], 100000000); assert.equal(r1[at('Tiền VAT')], 4800000, 'VAT theo dòng dịch vụ, KCT = 0');
  assert.equal(r1[at('Giá trị sau nghiệm thu')], 102000000);
  assert.equal(r1[at('Dịch vụ')], 'Tour 360, Lập trình Tour 360'); assert.equal(r1[at('Nguồn')], 'Marketing · Facebook');
  assert.equal(r1[at('Ngày chốt')], '2026-10-15'); assert.equal(r1[at('Ngày cập nhật')], '2026-10-20'); assert.equal(r1[at('Ngày tạo')], '2026-09-01');
  assert.match(r1[at('Ghi chú')], /Gọi lại \| Khách ưng/);
  assert.equal(r2[at('Giá trị dự kiến (trước VAT)')], 12500000, 'chuỗi tiền → số'); assert.equal(r2[at('Ngày chốt')], '', 'chưa chốt');
  assert.equal(tot[at('Giá trị dự kiến (trước VAT)')], 112500000);
  sh.money.forEach(c => assert.equal(typeof r1[c], 'number', head[c]));
  const withCom = X.dealSheet(deals, { contactOf, commission: true });
  assert.ok(withCom.rows[0].includes('% Hoa hồng')); assert.equal(withCom.rows[1].at(-2), 5);
  // dữ liệu đã bị máy chủ ẩn hoa hồng (Admin) → không có cột dù vai trò được xem
  assert.ok(!X.dealSheet(deals.map(({ commissionRate, marketingShare, ...d }) => d), { commission: true }).rows[0].includes('% Hoa hồng'));
  assert.equal(X.fileName('2026-11-02'), 'Goku_CoHoi_2026-11-02.xlsx');
  assert.ok(!X.COMMISSION_ROLES.includes('admin'));
});

test('V5.7 cơ hội: tệp .xlsx tối giản hợp lệ (ZIP, ô số #,##0, chuỗi được escape)', () => {
  const bin = Buffer.from(X.xlsxLite([X.dealSheet(deals, { contactOf }), X.infoSheet({ scope: 'x', count: 2 })]));
  assert.equal(bin.readUInt32LE(0), 0x04034b50);
  const s = bin.toString('utf8');
  assert.ok(s.includes('<sheet name="Cơ hội"') && s.includes('<sheet name="Thông tin xuất"'));
  assert.ok(s.includes('Chụp ảnh &lt;Kame&gt;') && s.includes('Kame &amp; Co'));
  assert.match(s, /<c r="K2" s="1"><v>100000000<\/v><\/c>/);
  assert.ok(bin.includes(Buffer.from([0x50, 0x4b, 0x05, 0x06])), 'có bản ghi kết thúc ZIP');
});
