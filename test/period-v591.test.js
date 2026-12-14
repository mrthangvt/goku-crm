// V5.9.1 · Bộ lọc thời gian trang Hợp đồng (ngày ký) & Phiếu thu (ngày thu) + tách tiền HĐ (gốc / phát sinh / thu thừa / còn lại ròng).
// Hàm thuần public/assets/js/v59/period.js (modul revenue) – dữ liệu tự dựng.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const load = f => { const m = { exports: {} }; new Function('module', 'window', fs.readFileSync(path.join(root, f), 'utf8'))(m, undefined); return m.exports; };
const P = load('public/assets/js/v59/period.js');
const PT = load('public/assets/js/v58/payment-terms.js');

test('V5.9.1 chuẩn hoá lựa chọn: mặc định năm hiện tại, khoảng năm / quý / tháng / khoảng ngày, chưa có ngày', () => {
  const day = '2026-11-08';
  assert.deepEqual(P.norm({}, day), { year: '2026', mode: 'year', q: 4, m: 11, from: '', to: '', carry: false });
  assert.equal(P.norm({ year: 'abc' }, day).year, '2026', 'giá trị lạ → năm hiện tại');
  assert.deepEqual(P.bounds({ year: '2026' }), { from: '2026-01-01', to: '2026-12-31' });
  assert.deepEqual(P.bounds({ year: '2026', mode: 'quarter', q: 1 }), { from: '2026-01-01', to: '2026-03-31' });
  assert.deepEqual(P.bounds({ year: '2024', mode: 'month', m: 2 }), { from: '2024-02-01', to: '2024-02-29' }, 'năm nhuận');
  assert.deepEqual(P.bounds({ year: '2026', mode: 'range', from: '2026-05-15', to: '2026-03-01' }), { from: '2026-03-01', to: '2026-05-15' }, 'đảo ngày ngược');
  assert.equal(P.bounds({ year: 'all' }), null);
  assert.deepEqual(P.bounds({ year: 'none', mode: 'quarter' }), { none: true });
  assert.equal(P.inPeriod('2026-03-31', { year: '2026', mode: 'quarter', q: 1 }), true);
  assert.equal(P.inPeriod('2026-04-01', { year: '2026', mode: 'quarter', q: 1 }), false);
  assert.equal(P.inPeriod('', { year: '2026' }), false, 'HĐ chưa có ngày ký không thuộc năm nào');
  assert.equal(P.inPeriod('', { year: 'none' }), true);
  assert.equal(P.inPeriod('2019-01-01', { year: 'all' }), true);
  assert.equal(P.label({ year: '2026' }), 'Năm 2026');
  assert.equal(P.label({ year: '2026', mode: 'quarter', q: 3 }), 'Quý 3/2026');
  assert.equal(P.label({ year: '2026', mode: 'month', m: 11 }), 'Tháng 11/2026');
  assert.equal(P.label({ year: '2026', mode: 'range', from: '2026-03-01', to: '2026-05-15' }), '01/03/2026 – 15/05/2026');
  assert.equal(P.label({ year: 'none' }), 'Chưa có ngày ký');
  assert.equal(P.label({ year: 'all' }), 'Tất cả thời gian');
});

test('V5.9.1 lọc hợp đồng theo ngày ký: trong kỳ, chưa có ngày ký, kèm HĐ trước kỳ còn công nợ', () => {
  const cs = [
    { id: 'a', signDate: '2026-02-01', status: 'Đang thực hiện', total: 100 },
    { id: 'b', signDate: '2025-06-01', status: 'Đang thực hiện', total: 200 },  // trước kỳ, còn nợ
    { id: 'c', signDate: '2025-07-01', status: 'Hoàn thành', total: 300 },      // trước kỳ, đã thu đủ
    { id: 'd', signDate: '', status: 'Đang thực hiện', total: 400 },            // chưa ký, còn nợ
    { id: 'e', signDate: '2024-01-01', status: 'Đã huỷ', total: 500 },          // huỷ – không kèm
    { id: 'f', signDate: '', status: 'Nháp', total: 600 },                      // nháp – không kèm
    { id: 'g', signDate: '2027-01-05', status: 'Đã ký', total: 700 }            // sau kỳ – không kèm
  ];
  const paid = { a: 50, b: 20, c: 300, d: 0, e: 0, f: 0, g: 0 };
  const left = c => c.total - paid[c.id];
  const pick = sel => cs.map(c => [c.id, P.matchContract(c, sel, left)]).filter(x => x[1]).map(x => x.join(':'));
  assert.deepEqual(pick({ year: '2026' }), ['a:1'], 'mặc định chỉ năm được chọn');
  assert.deepEqual(pick({ year: '2026', carry: true }), ['a:1', 'b:2', 'd:2'], 'kèm HĐ trước kỳ / chưa có ngày ký còn công nợ');
  assert.deepEqual(pick({ year: 'none' }), ['d:1', 'f:1']);
  assert.deepEqual(pick({ year: 'none', carry: true }), ['d:1', 'f:1'], 'mục "Chưa có ngày ký" không kèm thêm');
  assert.deepEqual(pick({ year: 'all' }).length, 7);
  assert.deepEqual(pick({ year: '2026', mode: 'month', m: 2 }), ['a:1']);
  assert.deepEqual(pick({ year: '2026', mode: 'month', m: 3, carry: true }), ['a:2', 'b:2', 'd:2'], 'tháng 3: HĐ ký tháng 2 còn nợ là "trước kỳ"');
  assert.deepEqual(pick({ mode: 'range', from: '2025-06-01', to: '2025-12-31' }), ['b:1', 'c:1']);
  // danh sách năm có dữ liệu (giảm dần) + năm hiện tại + chưa có ngày
  assert.deepEqual(P.yearsOf(cs, P.contractDay, '2026-11-08'), [{ year: '2027', count: 1 }, { year: '2026', count: 1 }, { year: '2025', count: 2 }, { year: '2024', count: 1 }, { year: 'none', count: 2 }]);
  assert.deepEqual(P.yearsOf([], P.contractDay, '2026-11-08'), [{ year: '2026', count: 0 }]);
});

test('V5.9.1 phiếu thu: căn cứ ngày thu (ngày tiền về → ngày trên phiếu → ngày lập), chip 12 tháng', () => {
  assert.deepEqual(P.receiptDay({ receivedDate: '2026-03-05', date: '2026-03-01', createdAt: '2026-02-20T10:00:00Z' }), { day: '2026-03-05', by: 'paid' });
  assert.deepEqual(P.receiptDay({ date: '2026-03-01', createdAt: '2026-02-20T10:00:00Z' }), { day: '2026-03-01', by: 'date' });
  assert.deepEqual(P.receiptDay({ createdAt: '2026-02-20T10:00:00Z' }), { day: '2026-02-20', by: 'created' });
  assert.deepEqual(P.receiptDay({}), { day: '', by: '' });
  const rs = [{ receivedDate: '2026-01-10', amount: 100, status: 'Đã xác nhận' }, { receivedDate: '2026-01-20', amount: 50, status: 'Đã xác nhận' }, { date: '2026-03-02', amount: 70, status: 'Chờ xác nhận' }, { receivedDate: '2025-12-31', amount: 999, status: 'Đã xác nhận' }];
  const mb = P.monthBuckets(rs, P.receiptDay, r => r.status === 'Đã xác nhận' ? r.amount : 0, '2026');
  assert.equal(mb.length, 12);
  assert.deepEqual(mb[0], { m: 1, count: 2, amount: 150 }); assert.deepEqual(mb[2], { m: 3, count: 1, amount: 0 }); assert.deepEqual(mb[11], { m: 12, count: 0, amount: 0 });
  assert.equal(rs.filter(r => P.inPeriod(P.receiptDay(r).day, { year: '2026', mode: 'month', m: 1 })).length, 2);
});

test('V5.9.1 tiền HĐ: gốc / phát sinh (gồm VAT dòng) / thu thừa không làm tròn về 0 / còn lại ròng', () => {
  const c1 = { total: 237600000, vatRate: '8', acceptance: [{ kind: 'inc', amount: 20000000, vatRate: 8 }] };
  assert.deepEqual(P.split(c1), { orig: 216000000, adjPre: 20000000, adj: 21600000, total: 237600000 });
  const c2 = { total: 15950000, vatRate: '10', acceptance: [{ kind: 'inc', amount: 3950000, vatRate: Number((-1200000 / 3950000 * 100).toFixed(10)) }] };
  assert.equal(P.split(c2).orig, 13200000, 'VAT phát sinh âm (Lark thiếu thuế phát sinh) vẫn tách đúng gốc');
  assert.deepEqual(P.split({ total: 100, vatRate: '10', acceptanceTotal: -10 }), { orig: 111, adjPre: -10, adj: -11, total: 100 }, 'dòng cũ không % VAT → theo % HĐ');
  const over = P.money({ total: 1000 }, 1300), under = P.money({ total: 1000 }, 400);
  assert.deepEqual([over.left, over.over, over.net], [0, 300, -300]);
  assert.deepEqual([under.left, under.over, under.net], [600, 0, 600]);
  const t = P.sum([{ total: 1000 }, { total: 1000 }, c1], c => c.total === 1000 ? (c === undefined ? 0 : 1300) : 0);
  assert.equal(t.over, 600); assert.equal(t.overN, 2); assert.equal(t.left, 237600000); assert.equal(t.net, 237600000 - 600); assert.equal(t.adj, 21600000); assert.equal(t.orig, 216000000 + 2000);
  // HĐ thu thừa: mọi đợt coi là đã thu đủ – không tạo công nợ / nhắc nợ / dự báo
  const c = { id: 'x', status: 'Đang thực hiện', total: 1000, schedule: [{ id: 1, percent: 50, due: '2026-01-01' }, { id: 2, percent: 50, due: '2026-02-01' }] };
  const rsx = [{ contractId: 'x', amount: 1300, status: 'Đã xác nhận', stageId: 1 }];
  assert.deepEqual(PT.stageRows(c, rsx, '2026-11-08').map(x => [x.left, x.status]), [[0, 'paid'], [0, 'paid']]);
  const rep = PT.debtReport([c], rsx, '2026-11-08');
  assert.equal(rep.rows.length, 0); assert.equal(rep.totals.receivable, 0); assert.equal(rep.totals.overdue, 0);
});
