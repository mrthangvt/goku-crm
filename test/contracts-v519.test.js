// V5.19 · Bộ lọc nhiều điều kiện + sắp xếp danh sách Hợp đồng (hàm thuần public/assets/js/v519/contracts-filter.js) – dữ liệu tự dựng.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const m = { exports: {} };
new Function('module', 'window', fs.readFileSync(path.join(root, 'public/assets/js/v519/contracts-filter.js'), 'utf8'))(m, undefined);
const F = m.exports;

const C = [
  { id: 'a', code: 'HĐ-01', customer: 'Công ty Đại Việt', sales: 'Lan', account: 'Minh', status: 'Đã ký', signDate: '2025-03-10', total: 110000000, invoiceRequired: true },
  { id: 'b', code: 'HĐ-02', customer: 'Khách lẻ', sales: 'Hùng', status: 'Đã ký', signDate: '2026-02-01', total: 50000000, invoiceRequired: false },
  { id: 'c', code: 'HĐ-03', customer: 'Đông Á', sales: 'Lan', status: 'Đã huỷ', signDate: '2024-12-31', total: 80000000, contractType: 'nocontract' },
  { id: 'd', code: 'HĐ-04', customer: 'Tây Nguyên', sales: 'Hùng', status: 'Đang thực hiện', signDate: '', total: 20000000 }
];
const PAID = { a: 110000000, b: 20000000, c: 0, d: 0 };
const X = { paid: c => PAID[c.id], account: c => c.account || (c.id === 'd' ? 'Thảo' : ''), statuses: ['Đã ký', 'Đã huỷ'], step: () => 'drafting', steps: [['drafting', 'Admin soạn hồ sơ']] };
const ids = rows => rows.map(r => r.id).join('');
const run = (conds, logic = 'and', sorts = []) => F.applyState(C, { conds, logic, sorts }, X);

test('Loại dự án: không xuất hoá đơn hoặc không ký HĐ → "Không hoá đơn"', () => {
  assert.deepEqual(C.map(F.invKind), ['inv', 'none', 'none', 'inv']);
  assert.equal(ids(run([{ f: 'projType', op: 'eq', v: 'none' }])), 'bc');
  assert.equal(ids(run([{ f: 'projType', op: 'eq', v: 'inv' }])), 'ad');
});

test('Số tiền còn lại > 0 tìm đúng job còn công nợ (HĐ đã huỷ coi là 0)', () => {
  assert.equal(F.leftOf(C[2], X), 0);
  assert.equal(ids(run([{ f: 'left', op: 'gt', v: '0' }])), 'bd');
  assert.equal(ids(run([{ f: 'left', op: 'eq', v: '0' }])), 'ac');
  assert.equal(ids(run([{ f: 'left', op: 'ge', v: '30.000.000' }])), 'b');
});

test('Nhiều điều kiện: TẤT CẢ (and) và BẤT KỲ (or)', () => {
  assert.equal(ids(run([{ f: 'left', op: 'gt', v: '0' }, { f: 'sales', op: 'eq', v: 'hung' }], 'and')), 'bd');
  assert.equal(ids(run([{ f: 'left', op: 'gt', v: '0' }, { f: 'customer', op: 'contains', v: 'dai viet' }], 'or')), 'abd');
  assert.equal(ids(run([{ f: 'left', op: 'gt', v: '0' }, { f: 'signDate', op: 'ge', v: '2026-01-01' }], 'and')), 'b');
});

test('Văn bản không phân biệt hoa thường / dấu; trống / không trống; Account suy ra từ dự án', () => {
  assert.equal(ids(run([{ f: 'customer', op: 'contains', v: 'ĐÔNG á' }])), 'c');
  assert.equal(ids(run([{ f: 'customer', op: 'ncontains', v: 'viet' }])), 'bcd');
  assert.equal(ids(run([{ f: 'account', op: 'empty', v: '' }])), 'bc');
  assert.equal(ids(run([{ f: 'account', op: 'nempty', v: '' }])), 'ad');
  assert.equal(ids(run([{ f: 'account', op: 'eq', v: 'thao' }])), 'd');
});

test('Ngày: trước / sau / là; HĐ chưa có ngày ký không khớp phép so sánh ngày', () => {
  assert.equal(ids(run([{ f: 'signDate', op: 'lt', v: '2025-12-31' }])), 'ac');
  assert.equal(ids(run([{ f: 'signDate', op: 'gt', v: '2025-12-31' }])), 'b');
  assert.equal(ids(run([{ f: 'signDate', op: 'empty', v: '' }])), 'd');
  assert.equal(ids(run([{ f: 'signDate', op: 'eq', v: '2026-02-01' }])), 'b');
});

test('Điều kiện chưa nhập đủ bị bỏ qua (không làm trống danh sách); điều kiện sai trường bị loại', () => {
  assert.equal(ids(run([{ f: 'left', op: 'gt', v: '' }])), 'abcd');
  assert.equal(ids(run([{ f: 'left', op: 'gt', v: 'abc' }])), 'abcd');
  assert.equal(ids(run([{ f: 'zzz', op: 'eq', v: '1' }])), 'abcd');
  assert.equal(F.parseNum('1.234.567'), 1234567);
  assert.equal(F.parseNum('1.234,5'), 1234.5);
  assert.ok(isNaN(F.parseNum('')));
});

test('Sắp xếp theo ngày: xa → gần (asc), gần → xa (desc); ô trống luôn xuống cuối', () => {
  assert.equal(ids(run([], 'and', [{ f: 'signDate', dir: 'asc' }])), 'cabd');
  assert.equal(ids(run([], 'and', [{ f: 'signDate', dir: 'desc' }])), 'bacd');
});

test('Sắp xếp nhiều tiêu chí, theo số tiền, theo chữ; ổn định khi bằng nhau; lọc + sắp xếp cùng lúc', () => {
  assert.equal(ids(run([], 'and', [{ f: 'sales', dir: 'asc' }, { f: 'total', dir: 'desc' }])), 'bdac');
  assert.equal(ids(run([], 'and', [{ f: 'left', dir: 'desc' }])), 'bdac');
  assert.equal(ids(run([{ f: 'left', op: 'gt', v: '0' }], 'and', [{ f: 'signDate', dir: 'desc' }])), 'bd');
  assert.equal(ids(run([], 'and', [{ f: 'code', dir: 'desc' }])), 'dcba');
});

test('Chuẩn hoá trạng thái đã lưu: bỏ trường lạ, đưa phép so sánh về mặc định, giới hạn số điều kiện', () => {
  const s = F.normState({ logic: 'xx', conds: [{ f: 'left', op: 'bad', v: 5 }, { f: 'nope', op: 'eq' }], sorts: [{ f: 'projType', dir: 'desc' }, { f: 'signDate', dir: 'zz' }] });
  assert.equal(s.logic, 'and');
  assert.deepEqual(s.conds, [{ f: 'left', op: 'gt', v: '5' }]);
  assert.deepEqual(s.sorts, [{ f: 'signDate', dir: 'asc' }]);
  assert.equal(F.normState({ conds: Array.from({ length: 30 }, () => ({ f: 'code', op: 'eq', v: 'x' })) }).conds.length, 10);
});

test('Giao diện trang Hợp đồng: có cột Account, Loại dự án, nút Bộ lọc / Sắp xếp và ô Account trong ngăn kéo', () => {
  const rev = fs.readFileSync(path.join(root, 'public/assets/js/v32/revenue.js'), 'utf8');
  assert.match(rev, /<th>Loại dự án<\/th><th>Sales<\/th><th>Account<\/th>/);
  assert.match(rev, /G\.contractFilter/);
  assert.match(rev, /id="g32c_account"/);
  assert.match(rev, /Có hoá đơn \(có bước hoá đơn nháp\)/);
});
