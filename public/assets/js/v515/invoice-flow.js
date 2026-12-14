/* Goku CRM V5.15 · Trạng thái từng ĐỢT THANH TOÁN của hợp đồng theo phiếu thu đối trừ vào đợt (dùng chung trình duyệt + máy chủ):
     Chưa yêu cầu thanh toán → [bấm "Hoá đơn nháp"] Hoá đơn nháp (Kế toán lập & gửi khách) → [khách xác nhận nháp] Chờ thanh toán
     (Kế toán xuất hoá đơn chính thức) → [Kế toán tích "Đã thanh toán" ở phiếu thu] Đã thanh toán.
   Tiền về trước (Kế toán tích Đã thanh toán sớm) → đợt nhảy thẳng sang "Đã thanh toán". Đợt thu một phần → "Đã thanh toán một phần".
   Đầu vào `row` là 1 dòng của GokuPayTerms.stageRows(c, receipts) (số tiền đợt, đã thu, còn lại). */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api; else if (root) root.GokuInvoiceFlow = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  var list = function (v) { return Array.isArray(v) ? v : []; };
  var LABEL = { none: 'Chưa yêu cầu thanh toán', draft: 'Hoá đơn nháp', awaiting: 'Chờ thanh toán', partial: 'Đã thanh toán một phần', paid: 'Đã thanh toán' };
  var fmt = function (d) { return String(d || '').slice(0, 10).split('-').reverse().join('/'); };
  var VND = function (n) { return (Math.round(+n || 0)).toLocaleString('vi-VN') + ' đ'; };
  var AWAIT = ['invoice_confirmed', 'issued', 'paid'];
  function receiptsOf(c, stageId, receipts) {
    return list(receipts).filter(function (r) { return r && String(r.contractId) === String(c.id) && String(r.stageId) === String(stageId) && r.status !== 'Đã huỷ'; });
  }
  /** → { state, label, sub, receipt (phiếu đang xử lý), receipts, confirmed: [phiếu đã thu] } */
  function stageFlow(c, row, receipts) {
    var rs = receiptsOf(c, row.id, receipts), pend = rs.filter(function (r) { return r.status === 'Chờ xác nhận'; }), done = rs.filter(function (r) { return r.status === 'Đã xác nhận'; });
    var waiting = pend.filter(function (r) { return r.noInvoice === true || !r.step || AWAIT.indexOf(r.step) >= 0; });
    var drafts = pend.filter(function (r) { return r.noInvoice !== true && (r.step === 'request' || r.step === 'draft'); });
    var out = { state: 'none', receipt: null, receipts: rs, confirmed: done, sub: '' };
    if (row.left <= 1 && row.amount > 0) {
      out.state = 'paid'; var last = done.slice().sort(function (a, b) { return String(b.receivedDate || b.date || '').localeCompare(String(a.receivedDate || a.date || '')); })[0];
      out.sub = last ? 'Tiền về ' + fmt(last.receivedDate || last.date) + ' · ' + (last.code || '') : 'Đã thu đủ';
    } else if (waiting.length) {
      var w = waiting[0]; out.state = 'awaiting'; out.receipt = w;
      out.sub = w.noInvoice ? 'Không xuất hoá đơn · chờ tiền về' : w.step === 'issued' || w.step === 'paid' || !w.step ? 'Đã xuất hoá đơn' + (w.invoiceNo ? ' số ' + w.invoiceNo : '') + (w.expectedPayDate ? ' · khách hẹn ' + fmt(w.expectedPayDate) : '') : (w.flow515 && w.flow515.official ? 'Đã báo Kế toán xuất hoá đơn chính thức' : 'Khách đã xác nhận HĐ nháp') + (w.invoiceConfirmedAt ? ' ' + fmt(w.invoiceConfirmedAt) : '') + ' · chờ Kế toán xuất hoá đơn';
    } else if (drafts.length) {
      var d = drafts[0]; out.state = 'draft'; out.receipt = d;
      out.sub = d.step === 'request' && !d.invoiceDraftDate && !d.invoiceDraftLink ? 'Chờ Kế toán lập hoá đơn nháp' : 'Đã gửi khách' + (d.invoiceDraftDate ? ' ' + fmt(d.invoiceDraftDate) : '') + ' · chờ khách xác nhận' + (d.invoiceConfirmDue ? ' (hẹn ' + fmt(d.invoiceConfirmDue) + ')' : '');
    } else if (row.paid > 0) { out.state = 'partial'; out.sub = 'Đã thu ' + VND(row.paid) + ' · còn ' + VND(row.left); }
    out.label = LABEL[out.state];
    if (out.state === 'paid') out.label = 'Đã thanh toán ' + (row.label || 'đợt');
    return out;
  }
  /** Số tiền đề xuất cho phiếu thu mới của đợt = số tiền đợt − phần đã có phiếu (đang xử lý hoặc đã thu) */
  function requestAmount(row) { return Math.max(0, Math.round((+row.amount || 0) - (+row.covered || 0))); }
  return { LABEL: LABEL, stageFlow: stageFlow, requestAmount: requestAmount, receiptsOf: receiptsOf };
});
