// V5.8 · Lõi tính hạn thanh toán (dùng chung máy chủ + trình duyệt): hai loại ngày độc lập, mốc tính hạn, chờ mốc,
// ngày hoá đơn + số ngày, dữ liệu cũ tương thích, đối trừ đúng đợt, quá hạn theo hạn HĐ dù khách hẹn ngày khác, dự báo theo mức tin cậy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const m = { exports: {} };
new Function('module', 'window', fs.readFileSync(path.join(root, 'public/assets/js/v58/payment-terms.js'), 'utf8'))(m, undefined);
const PT = m.exports;
const clone = o => JSON.parse(JSON.stringify(o));

const jobA = basis => ({
  id: 'A', code: 'HĐ-A', customer: 'Khách A', sales: 'Thành', status: 'Đã ký', signDate: '2026-11-03', total: 800000000,
  payMilestones: { contractDate: '2026-11-03', dnttDate: '2026-11-05', docsReceived: '2026-11-09' },
  schedule: [{ id: 1, label: 'Đợt 1', percent: 50, basis, termDays: 7 }, { id: 2, label: 'Đợt 2', percent: 50, basis: 'invoice', termDays: 14 }]
});

test('Job A: tính đúng theo mốc được chọn (nhận đủ hồ sơ → 16/11; ĐNTT → 12/11), không suy đoán', () => {
  const a = jobA('docs_received');
  let rows = PT.stageRows(a, [], '2026-11-10');
  assert.equal(rows[0].amount, 400000000);
  assert.equal(rows[0].due, '2026-11-16');
  assert.equal(rows[0].basisDate, '2026-11-09'); assert.equal(rows[0].basisSource, 'auto');
  const b = jobA('dntt_date');
  assert.equal(PT.stageRows(b, [], '2026-11-10')[0].due, '2026-11-12');
  // ngày ghi trên HĐ / ngày ký
  assert.equal(PT.stageRows(jobA('contract_date'), [], '2026-11-10')[0].due, '2026-11-10');
  assert.equal(PT.stageRows(jobA('sign'), [], '2026-11-10')[0].due, '2026-11-10');
  // HĐ còn Nháp → mốc "ngày ký" chưa có (không lấy ngày ký dự kiến)
  assert.equal(PT.stageRows({ ...jobA('sign'), status: 'Nháp' }, [], '2026-11-10')[0].due, '');
  // ngày làm việc (tuỳ chọn): 09/11/2026 (Thứ Hai) + 7 ngày làm việc → 18/11 (bỏ T7, CN)
  const w = jobA('docs_received'); w.schedule[0].dayMode = 'work';
  assert.equal(PT.stageRows(w, [], '2026-11-10')[0].due, '2026-11-18');
});

test('Chờ mốc: chưa có ngày mốc → không có hạn (due rỗng), có hạn dự kiến nếu có mốc dự kiến', () => {
  const a = jobA('docs_received'); delete a.payMilestones.docsReceived;
  let x = PT.stageRows(a, [], '2026-11-10')[0];
  assert.equal(x.due, ''); assert.equal(x.status, 'waiting'); assert.equal(x.confidence, 'unknown');
  const ch = PT.recompute(a, []); assert.equal(a.schedule[0].due || '', ''); assert.equal(ch.length, 0);
  // đợt 2 (ngày hoá đơn) chưa có hoá đơn; Account nhập ngày nghiệm thu dự kiến → hạn dự kiến (không phải nghĩa vụ)
  a.payMilestones.acceptancePlan = '2026-11-20';
  x = PT.stageRows(a, [], '2026-11-10')[1];
  assert.equal(x.due, ''); assert.equal(x.projected, '2026-12-04'); assert.equal(x.expected, '2026-12-04'); assert.equal(x.expectedAuto, true);
});

test('Đợt 2: Kế toán nhập ngày hoá đơn 20/11 + 14 ngày → 04/12 (từ phiếu thu đã xuất hoá đơn hoặc nhập trên đợt)', () => {
  const a = jobA('docs_received');
  const r = { id: 'r1', contractId: 'A', stageId: 2, amount: 400000000, status: 'Chờ xác nhận', step: 'draft', invoiceDate: '2026-11-20' };
  assert.equal(PT.stageRows(a, [r], '2026-11-10')[1].due, '', 'hoá đơn nháp chưa xuất → chưa có mốc');
  r.step = 'issued';
  assert.equal(PT.stageRows(a, [r], '2026-11-10')[1].due, '2026-12-04');
  const changes = PT.recompute(a, [r]);
  assert.deepEqual(changes.map(x => [x.stageId, x.to]), [[1, '2026-11-16'], [2, '2026-12-04']]);
  assert.equal(PT.recompute(a, [r]).length, 0, 'idempotent');
  const b = jobA('docs_received'); b.schedule[1].invoiceDate = '2026-11-20';
  assert.equal(PT.stageRows(b, [], '2026-11-10')[1].due, '2026-12-04');
  // HĐ quy định từ ngày nhận đủ hồ sơ → vẫn theo hồ sơ dù đã có hoá đơn
  const c = jobA('docs_received'); c.schedule[1].basis = 'docs_received';
  assert.equal(PT.stageRows(c, [r], '2026-11-10')[1].due, '2026-11-23');
  // ngày mốc thực tế nhập riêng cho đợt (ghi đè mốc chung)
  c.schedule[1].basisDate = '2026-11-25'; c.schedule[1].basisSource = 'manual';
  assert.equal(PT.stageRows(c, [r], '2026-11-10')[1].due, '2026-12-09');
});

test('Dữ liệu cũ tương thích: đợt không có basis giữ nguyên due nhập tay (Ngày khác, 0 ngày)', () => {
  const old = { id: 'O', status: 'Đang thực hiện', total: 100, schedule: [{ id: 1, label: 'Tạm ứng', percent: 50, due: '2026-10-05' }, { id: 2, label: 'Nghiệm thu', percent: 50, due: '' }] };
  const before = clone(old);
  assert.equal(PT.recompute(old, []).length, 0); assert.deepEqual(old, before, 'không đổi gì');
  const rows = PT.stageRows(old, [], '2026-11-08');
  assert.equal(rows[0].legacy, true); assert.equal(rows[0].basisLabel, 'Ngày khác (nhập tay)'); assert.equal(rows[0].termDays, 0);
  assert.equal(rows[0].status, 'overdue'); assert.equal(rows[0].overdueDays, 34);
  assert.equal(rows[1].status, 'nodate');
  // cleanTerms: đợt cũ giữ được nguyên trạng khi Sales Admin không chọn căn cứ
  const t = PT.cleanTerms(old, [{ id: 1, label: 'Tạm ứng', percent: 50 }, { id: 2, label: 'Nghiệm thu', percent: 50, basis: 'acceptance', termDays: 14 }]);
  assert.equal(t[0].due, '2026-10-05'); assert.equal(t[1].basis, 'acceptance'); assert.equal(t[1].termDays, 14);
  assert.throws(() => PT.cleanTerms(old, [{ id: 1, percent: 50, basis: 'xyz', termDays: 1 }]), /căn cứ/);
  assert.throws(() => PT.cleanTerms(old, [{ id: 1, percent: 50, basis: 'invoice', termDays: -1 }]), /số ngày/);
  // số tiền ưu tiên hơn %
  const u = PT.cleanTerms({ total: 800000000, schedule: [] }, [{ label: 'Đ1', amount: 400000000, percent: 10, basis: 'invoice', termDays: 7 }, { label: 'Đ2', percent: 50, basis: 'invoice', termDays: 7 }], { newId: i => 'n' + i });
  assert.equal(u[0].percent, 50); assert.equal(PT.stageAmount({ total: 800000000 }, u[0]), 400000000);
});

test('Đối trừ đúng đợt theo stageId; phiếu không gắn đợt phân bổ tuần tự', () => {
  const c = { id: 'C', status: 'Đang thực hiện', total: 1000, schedule: [{ id: 1, percent: 30, due: '2026-10-01' }, { id: 2, percent: 40, due: '2026-10-20' }, { id: 3, percent: 30, due: '2026-12-01' }] };
  const rs = [{ id: 'a', contractId: 'C', stageId: 3, amount: 300, status: 'Đã xác nhận' }];
  let rows = PT.stageRows(c, rs, '2026-11-08');
  assert.deepEqual(rows.map(x => x.paid), [0, 0, 300], 'đợt 3 đã thu, đợt 1-2 vẫn nợ (tuần tự cũ sẽ ghi nhầm cho đợt 1)');
  assert.deepEqual(rows.map(x => x.status), ['overdue', 'overdue', 'paid']);
  rs.push({ id: 'b', contractId: 'C', amount: 350, status: 'Đã xác nhận' }); // không gắn đợt → đợt 1 (300) rồi đợt 2 (50)
  rows = PT.stageRows(c, rs, '2026-11-08');
  assert.deepEqual(rows.map(x => x.paid), [300, 50, 300]);
  rs.push({ id: 'c', contractId: 'C', stageId: 2, amount: 100, status: 'Chờ xác nhận' });
  rows = PT.stageRows(c, rs, '2026-11-08');
  assert.equal(rows[1].pending, 100); assert.equal(rows[1].left, 350);
  assert.equal(PT.suggestStage(c, rs).id, 2, 'gợi ý đợt đến hạn sớm nhất còn nợ');
  rs.push({ id: 'd', contractId: 'C', stageId: 1, amount: 500, status: 'Đã huỷ' });
  assert.equal(PT.stageRows(c, rs, '2026-11-08')[0].paid, 300, 'phiếu huỷ không tính');
});

test('Job B: quá hạn theo ngày đến hạn HĐ (15/11) dù khách hẹn 25/11; ngày hẹn dùng cho dự báo', () => {
  const b = { id: 'B', code: 'HĐ-B', customer: 'Khách B', sales: 'Lan', status: 'Đang thực hiện', total: 600, payMilestones: { acceptanceDate: '2026-11-01' },
    schedule: [{ id: 2, label: 'Đợt 2', percent: 100, basis: 'acceptance', termDays: 14, expectedDate: '2026-11-25', confidence: 'medium' }] };
  let x = PT.stageRows(b, [], '2026-11-10')[0];
  assert.equal(x.due, '2026-11-15'); assert.equal(x.expected, '2026-11-25'); assert.equal(x.status, 'soon'); assert.equal(x.lateAtExpected, 10);
  assert.match(PT.describe(x), /Đến hạn HĐ 15\/11 · Khách hẹn 25\/11 · nếu đến 25\/11 chưa thu: quá hạn 10 ngày/);
  x = PT.stageRows(b, [], '2026-11-25')[0];
  assert.equal(x.status, 'overdue'); assert.equal(x.overdueDays, 10);
  assert.equal(PT.describe(x), 'Đến hạn HĐ 15/11 · Khách hẹn 25/11 · Quá hạn 10 ngày');
  const rep = PT.debtReport([b], [], '2026-11-20');
  assert.equal(rep.totals.overdue, 600); assert.equal(rep.aging[0].amount, 600, 'tuổi nợ 1–30 ngày');
  assert.equal(rep.months[0].month, '2026-11'); assert.equal(rep.months[0].medium, 600, 'dự báo tháng 11 theo ngày hẹn, mức Trung bình');
  assert.equal(rep.months[0].sure, 0, 'không tính vào phần chắc chắn');
});

test('Dự báo theo mức tin cậy: Chưa xác định không gán vào tháng hiện tại; ngày hẹn đã qua → nhóm trễ hẹn', () => {
  const mk = (id, extra) => ({ id, code: id, customer: 'K' + id, sales: 'S', status: 'Đã ký', signDate: '2026-11-01', total: 100, schedule: [{ id: 1, label: 'Đ', percent: 100, basis: 'sign', termDays: 10, ...extra }] });
  const cs = [mk('h', { expectedDate: '2026-11-20', confidence: 'high' }), mk('m', { expectedDate: '2026-12-05', confidence: 'medium' }), mk('l', { expectedDate: '2026-11-28', confidence: 'low' }), mk('u', {}), mk('p', { expectedDate: '2026-11-05', confidence: 'high' }),
    { ...mk('n', {}), status: 'Nháp' }];
  const rep = PT.debtReport(cs, [], '2026-11-08');
  assert.equal(rep.totals.contracts, 5, 'HĐ nháp không tính');
  assert.deepEqual([rep.months[0].high, rep.months[0].medium, rep.months[0].low], [100, 0, 100]);
  assert.equal(rep.months[1].medium, 100);
  assert.equal(rep.unknown.length, 1); assert.equal(rep.unknown[0].contractId, 'u');
  assert.ok(rep.months.every(mm => mm.total <= 200), 'Chưa xác định không nằm trong tháng nào');
  assert.equal(rep.late.length, 1); assert.equal(rep.totals.latePromise, 100);
  assert.deepEqual(rep.totals.conf, { high: 200, medium: 100, low: 100, unknown: 100 });
});

test('Cảnh báo phát hành hoá đơn: nhận tiền tạm ứng hoặc ký BBBG / BBNT mà chưa có hoá đơn', () => {
  const c = { id: 'I', status: 'Đang thực hiện', total: 1000, payMilestones: {}, schedule: [{ id: 1, label: 'Tạm ứng', percent: 50, basis: 'sign', termDays: 0 }, { id: 2, label: 'Nghiệm thu', percent: 50, basis: 'acceptance', termDays: 14 }] };
  assert.equal(PT.invoiceNeeds(c, []).length, 0);
  const r = { id: 'r', contractId: 'I', stageId: 1, amount: 500, status: 'Đã xác nhận', step: 'paid' };
  assert.deepEqual(PT.invoiceNeeds(c, [r]).map(x => x.stageId), [1]);
  c.payMilestones.acceptanceDate = '2026-11-05';
  assert.deepEqual(PT.invoiceNeeds(c, [r]).map(x => x.stageId), [1, 2]);
  r.invoiceDate = '2026-11-06'; r.step = 'issued';
  assert.deepEqual(PT.invoiceNeeds(c, [r]).map(x => x.stageId), [2]);
  assert.equal(PT.invoiceNeeds({ ...c, invoiceRequired: false }, [r]).length, 0, 'HĐ không xuất hoá đơn');
});
