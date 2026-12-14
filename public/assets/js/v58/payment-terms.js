/* Goku CRM V5.8 · Điều khoản thanh toán & công nợ – LÕI TÍNH DÙNG CHUNG (máy chủ server/contracts-v58.js, server/finance-v56.js
   và trình duyệt: hợp đồng, phiếu thu, Tài chính – kể cả bản xem thử offline).
   Mỗi đợt thanh toán có HAI loại ngày độc lập:
   - `due` = Ngày đến hạn theo HĐ: căn cứ tính hạn (`basis`) + ngày mốc + số ngày thanh toán (`termDays`). Chỉ tính khi ĐÃ CÓ ngày mốc
     (chưa có → `due` rỗng = "chờ mốc"; lõi reminders.js / workflow.js bỏ qua đợt không có `due`). Giữ nguyên khi khách chậm trả.
   - `expectedDate` = Ngày dự kiến tiền về (Sales / Account cập nhật theo xác nhận của khách) + `confidence` (high|medium|low|unknown).
     Chưa nhập → tự khởi tạo = ngày đến hạn (hoặc ngày đến hạn dự kiến) với mức "Chưa xác định".
   Đợt cũ (trước V5.8, không có `basis`) giữ nguyên `due` nhập tay = căn cứ "Ngày khác", ngày mốc = due, 0 ngày.
   Phiếu thu đối trừ ĐÚNG ĐỢT theo `stageId`; phiếu không gắn đợt (hoặc phần vượt số tiền đợt) phân bổ tuần tự cho các đợt còn nợ. */
(function (root) {
  'use strict';
  var list = function (v) { return Array.isArray(v) ? v : []; };
  var isDate = function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s + 'T00:00:00Z')); };
  var d10 = function (s) { var v = String(s || '').slice(0, 10); return isDate(v) ? v : ''; };
  var today = function () { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); };
  var addDays = function (day, n) { return new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); };
  var diffDays = function (a, b) { return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5); };
  var fmt = function (s) { var v = d10(s); return v ? v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(0, 4) : '—'; };
  var fmtS = function (s) { var v = d10(s); return v ? v.slice(8, 10) + '/' + v.slice(5, 7) : '—'; };
  var norm = function (v) { return String(v == null ? '' : v).normalize('NFC').trim().toLowerCase(); };

  /** Căn cứ tính hạn (mốc) – nguồn ngày & người phụ trách mốc */
  var BASES = [
    { id: 'sign', label: 'Ngày ký hợp đồng', source: 'Hợp đồng (ngày ký)', owner: 'prep' },
    { id: 'contract_date', label: 'Ngày ghi trên hợp đồng', source: 'Hợp đồng', owner: 'prep', ms: 'contractDate' },
    { id: 'docs_received', label: 'Ngày khách nhận đủ hồ sơ', source: 'Sales Admin xác nhận', owner: 'prep', ms: 'docsReceived' },
    { id: 'dntt_received', label: 'Ngày khách nhận ĐNTT', source: 'Sales Admin xác nhận', owner: 'prep', ms: 'dnttReceived' },
    { id: 'dntt_date', label: 'Ngày lập ĐNTT', source: 'Chứng từ ĐNTT', owner: 'prep', ms: 'dnttDate' },
    { id: 'handover', label: 'Ngày ký biên bản bàn giao', source: 'Biên bản bàn giao (BBBG)', owner: 'prep', ms: 'handoverDate', plan: 'handoverPlan' },
    { id: 'acceptance', label: 'Ngày ký biên bản nghiệm thu', source: 'Biên bản nghiệm thu (BBNT / NTTL)', owner: 'prep', ms: 'acceptanceDate', plan: 'acceptancePlan' },
    { id: 'invoice', label: 'Ngày xuất hoá đơn', source: 'Hoá đơn – Kế toán nhập', owner: 'accountant' },
    { id: 'other', label: 'Ngày khác', source: 'Nhập theo điều khoản riêng', owner: 'prep' }
  ];
  var BASIS = {}; BASES.forEach(function (b) { BASIS[b.id] = b; });
  /** Mốc chứng từ cấp hợp đồng (một nơi nhập, dùng chung cho các đợt) – `who`: ai được nhập (máy chủ kiểm tra) */
  var MILESTONES = [
    { id: 'contractDate', label: 'Ngày ghi trên hợp đồng', who: 'prep' },
    { id: 'docsReceived', label: 'Ngày khách nhận đủ hồ sơ', who: 'prep', hint: 'Ngày khách THỰC SỰ nhận đủ bộ hồ sơ (gửi nhiều lần → lấy lần nhận đủ)' },
    { id: 'dnttDate', label: 'Ngày lập ĐNTT', who: 'prep' },
    { id: 'dnttReceived', label: 'Ngày khách nhận ĐNTT', who: 'prep' },
    { id: 'handoverPlan', label: 'Ngày bàn giao dự kiến', who: 'account', plan: true },
    { id: 'handoverDate', label: 'Ngày ký BBBG (thực tế)', who: 'prep_account' },
    { id: 'acceptancePlan', label: 'Ngày nghiệm thu dự kiến', who: 'account', plan: true },
    { id: 'acceptanceDate', label: 'Ngày ký BBNT / NTTL (thực tế)', who: 'prep_account' }
  ];
  var MS = {}; MILESTONES.forEach(function (m) { MS[m.id] = m; });
  var CONF = [
    { id: 'high', label: 'Cao', hint: 'Khách xác nhận lịch thanh toán rõ ràng', use: 'Đưa vào dự báo khả năng cao' },
    { id: 'medium', label: 'Trung bình', hint: 'Sales / Account dự kiến theo trao đổi', use: 'Đưa vào dự báo có điều kiện' },
    { id: 'low', label: 'Thấp', hint: 'Khách thường thất hẹn, chưa xác nhận', use: 'Theo dõi riêng, không dùng để đảm bảo khoản chi bắt buộc' },
    { id: 'unknown', label: 'Chưa xác định', hint: 'Chưa có lịch thu đáng tin cậy', use: 'Không tự gán vào tháng hiện tại' }
  ];
  var CONFL = {}; CONF.forEach(function (x) { CONFL[x.id] = x.label; });
  var SIGNED = ['Đã ký', 'Đang thực hiện', 'Hoàn thành'];
  var AGING = [{ id: 'a30', label: '1–30 ngày', min: 1, max: 30 }, { id: 'a60', label: '31–60 ngày', min: 31, max: 60 }, { id: 'a90', label: '61–90 ngày', min: 61, max: 90 }, { id: 'a90p', label: 'Trên 90 ngày', min: 91, max: 1e9 }];

  /** Cộng số ngày thanh toán: mặc định NGÀY LỊCH; dayMode 'work' = ngày làm việc (bỏ Thứ 7, Chủ nhật – chưa trừ ngày lễ) */
  function addTerm(day, n, mode) {
    n = Math.max(0, Math.round(Number(n) || 0));
    if (mode !== 'work') return addDays(day, n);
    var d = day, k = 0;
    while (k < n) { d = addDays(d, 1); var w = new Date(d + 'T00:00:00Z').getUTCDay(); if (w !== 0 && w !== 6) k++; }
    return d;
  }
  var isLegacy = function (s) { return !s || !s.basis || !BASIS[s.basis]; };
  var stageAmount = function (c, s) { return Math.round((Number(c.total) || 0) * (Number(s.percent) || 0) / 100); };
  // V5.9: phiếu nhập từ Lark có "Trạng thái Hoá đơn = Có" nhưng thiếu ngày hoá đơn (invoiceIssued) → coi như đã xuất, lấy ngày tiền về
  var invDay = function (r) { return d10(r.invoiceDate) || (r.invoiceIssued === true ? d10(r.receivedDate || r.date) : ''); };
  var invoiceReady = function (r) { return r && r.status !== 'Đã huỷ' && invDay(r) && (['issued', 'paid'].indexOf(r.step) >= 0 || r.status === 'Đã xác nhận' || !!r.invoiceNo); };

  /** Ngày xuất hoá đơn của đợt: Kế toán nhập trực tiếp trên đợt hoặc lấy từ phiếu thu của đợt đã xuất hoá đơn (ngày sớm nhất) */
  function stageInvoiceDate(c, s, receipts) {
    if (d10(s.invoiceDate)) return d10(s.invoiceDate);
    var best = '';
    list(receipts).forEach(function (r) { if (String(r.contractId) === String(c.id) && String(r.stageId) === String(s.id) && invoiceReady(r)) { var d = invDay(r); if (!best || d < best) best = d; } });
    return best;
  }
  /** Ngày mốc của đợt: { date, source:'auto'|'manual'|'', from: mô tả nguồn, plan: ngày mốc dự kiến (nếu có) } */
  function basisInfo(c, s, receipts) {
    var m = c.payMilestones || {}, b = BASIS[s.basis];
    if (!b) return { date: d10(s.due), source: 'legacy', from: 'Hạn nhập tay (trước V5.8)', plan: '' };
    var plan = '';
    if (b.plan) plan = d10(m[b.plan]);
    if (b.id === 'invoice') plan = d10(m.acceptanceDate) || d10(m.acceptancePlan) || d10(m.handoverDate) || d10(m.handoverPlan);
    if (s.basisSource === 'manual' && d10(s.basisDate)) return { date: d10(s.basisDate), source: 'manual', from: 'Nhập ngày thực tế cho đợt', plan: plan };
    var auto = '';
    if (b.id === 'sign') auto = SIGNED.indexOf(c.status) >= 0 ? d10(c.signDate) : '';
    else if (b.ms) auto = d10(m[b.ms]);
    else if (b.id === 'invoice') auto = stageInvoiceDate(c, s, receipts);
    else if (b.id === 'other') return { date: d10(s.basisDate), source: d10(s.basisDate) ? 'manual' : '', from: 'Điều khoản riêng', plan: '' };
    return { date: auto, source: auto ? 'auto' : '', from: b.source, plan: plan };
  }
  /** Ngày đến hạn theo HĐ của đợt (và ngày đến hạn DỰ KIẾN khi mốc chưa xảy ra nhưng có ngày mốc dự kiến) */
  function stageDue(c, s, receipts) {
    if (isLegacy(s)) return { due: d10(s.due), projected: '', info: basisInfo(c, s, receipts), legacy: true };
    var info = basisInfo(c, s, receipts), n = Math.max(0, Math.round(Number(s.termDays) || 0));
    return { due: info.date ? addTerm(info.date, n, s.dayMode) : '', projected: !info.date && info.plan ? addTerm(info.plan, n, s.dayMode) : '', info: info, legacy: false };
  }

  /** Đối trừ phiếu thu vào đợt: phiếu có stageId → đúng đợt (phần vượt số tiền đợt + phiếu không gắn đợt → tuần tự các đợt còn nợ) */
  function allocate(c, receipts, pick) {
    var st = list(c.schedule), amts = st.map(function (s) { return stageAmount(c, s); }), got = st.map(function () { return 0; }), idx = {}, free = 0;
    st.forEach(function (s, i) { idx[String(s.id)] = i; });
    list(receipts).forEach(function (r) {
      if (!r || String(r.contractId) !== String(c.id) || !pick(r)) return;
      var a = Number(r.amount) || 0, i = r.stageId != null && r.stageId !== '' ? idx[String(r.stageId)] : undefined;
      if (i === undefined) { free += a; return; }
      var take = Math.min(a, Math.max(0, amts[i] - got[i])); got[i] += take; free += a - take;
    });
    st.forEach(function (s, i) { var take = Math.min(free, Math.max(0, amts[i] - got[i])); got[i] += take; free -= take; });
    return got;
  }
  var paidOf = function (c, receipts) { return allocate(c, receipts, function (r) { return r.status === 'Đã xác nhận'; }); };
  var coveredOf = function (c, receipts) { return allocate(c, receipts, function (r) { return r.status !== 'Đã huỷ'; }); };

  /** Ngày dự kiến tiền về hiệu lực: Sales / Account đã nhập → dùng; chưa → khởi tạo = ngày đến hạn (hoặc hạn dự kiến), "Chưa xác định" */
  function expectedOf(s, due, projected) {
    if (d10(s.expectedDate)) return { date: d10(s.expectedDate), confidence: CONFL[s.confidence] ? s.confidence : 'medium', auto: false };
    return { date: due || projected || '', confidence: 'unknown', auto: true };
  }
  var STATUS = { paid: 'Đã thu đủ', waiting: 'Chờ mốc', nodate: 'Chưa hẹn ngày', overdue: 'Quá hạn', today: 'Đến hạn hôm nay', soon: 'Sắp đến hạn', upcoming: 'Chưa đến hạn' };
  /** Bảng các đợt của 1 hợp đồng (đã thu / còn lại / trạng thái / hai loại ngày) */
  function stageRows(c, receipts, day, opt) {
    day = day || today(); opt = opt || {};
    var paid = paidOf(c, receipts), cov = coveredOf(c, receipts), soon = opt.soonDays == null ? 7 : opt.soonDays;
    return list(c.schedule).map(function (s, i) {
      var amt = stageAmount(c, s), sd = stageDue(c, s, receipts), left = Math.max(0, amt - paid[i]), ex = expectedOf(s, sd.due, sd.projected);
      var status, od = 0, toDue = null;
      if (left <= 1) status = 'paid';
      else if (!sd.due) status = sd.legacy ? 'nodate' : 'waiting';
      else { toDue = diffDays(sd.due, day); if (toDue < 0) { status = 'overdue'; od = -toDue; } else if (toDue === 0) status = 'today'; else if (toDue <= soon) status = 'soon'; else status = 'upcoming'; }
      // khách hẹn sau hạn HĐ: nếu tới ngày hẹn vẫn chưa thu thì quá hạn bao nhiêu ngày (vd hạn 15/11, hẹn 25/11 → 10 ngày)
      var lateAtExpected = left > 1 && sd.due && ex.date && !ex.auto && ex.date > sd.due ? diffDays(ex.date, sd.due) : 0;
      return {
        s: s, i: i, id: s.id, label: s.label || ('Đợt ' + (i + 1)), percent: Number(s.percent) || 0, amount: amt, paid: paid[i], covered: cov[i], pending: Math.max(0, cov[i] - paid[i]), left: left,
        basis: sd.legacy ? 'other' : s.basis, basisLabel: sd.legacy ? 'Ngày khác (nhập tay)' : BASIS[s.basis].label, basisDate: sd.legacy ? d10(s.due) : sd.info.date, basisSource: sd.info.source, basisFrom: sd.info.from,
        termDays: sd.legacy ? 0 : Math.max(0, Math.round(Number(s.termDays) || 0)), dayMode: s.dayMode === 'work' ? 'work' : 'calendar', legacy: sd.legacy,
        due: sd.due, projected: sd.projected, plan: sd.info.plan || '', expected: ex.date, confidence: ex.confidence, expectedAuto: ex.auto, expectedNote: s.expectedNote || '',
        invoiceDate: stageInvoiceDate(c, s, receipts), status: status, statusLabel: STATUS[status], overdueDays: od, toDue: toDue, lateAtExpected: lateAtExpected
      };
    });
  }
  /** Câu tóm tắt kiểu "Đến hạn HĐ 15/11 · Khách hẹn 25/11 · Quá hạn 10 ngày" */
  function describe(x) {
    if (x.status === 'paid') return 'Đã thu đủ';
    var p = [];
    if (x.due) p.push('Đến hạn HĐ ' + fmtS(x.due)); else p.push(x.projected ? 'Chờ mốc · hạn dự kiến ' + fmtS(x.projected) : (x.legacy ? 'Chưa hẹn ngày' : 'Chờ mốc: ' + x.basisLabel.toLowerCase()));
    if (x.expected && !x.expectedAuto) p.push('Khách hẹn ' + fmtS(x.expected));
    if (x.status === 'overdue') p.push('Quá hạn ' + x.overdueDays + ' ngày');
    else if (x.lateAtExpected) p.push('nếu đến ' + fmtS(x.expected) + ' chưa thu: quá hạn ' + x.lateAtExpected + ' ngày');
    return p.join(' · ');
  }

  /** Tính lại `due` (và số tiền đợt theo %) – idempotent. Trả danh sách thay đổi hạn [{stageId,label,from,to}] (mutate c.schedule) */
  function recompute(c, receipts) {
    var changes = [];
    list(c.schedule).forEach(function (s) {
      if (s.amount !== undefined && s.amount !== null && s.amount !== '') { var a = stageAmount(c, s); if (Number(s.amount) !== a) s.amount = a; }
      if (isLegacy(s)) return;
      var sd = stageDue(c, s, receipts), was = d10(s.due);
      if (was !== sd.due) changes.push({ stageId: s.id, label: s.label || '', from: was, to: sd.due });
      if (s.due !== sd.due) s.due = sd.due;
    });
    return changes;
  }

  /** Đợt cần Kế toán phát hành hoá đơn: đã nhận tiền (tạm ứng) hoặc đã có ngày ký BBBG / BBNT thực tế (mốc hoàn thành dịch vụ) mà chưa có hoá đơn */
  function invoiceNeeds(c, receipts) {
    if (!c || c.status === 'Đã huỷ' || c.status === 'Nháp' || c.invoiceRequired === false || c.contractType === 'nocontract') return [];
    var m = c.payMilestones || {}, rows = stageRows(c, receipts), out = [];
    rows.forEach(function (x) {
      if (x.invoiceDate || x.amount <= 0) return;
      var rs = list(receipts).filter(function (r) { return String(r.contractId) === String(c.id) && String(r.stageId) === String(x.id) && r.status !== 'Đã huỷ'; });
      if (rs.some(function (r) { return r.noInvoice; })) return;
      var reason = '';
      if (x.paid > 0) reason = 'Đã nhận ' + (x.i === 0 ? 'tiền tạm ứng' : 'tiền') + ' của đợt';
      else if (x.basis === 'handover' && d10(m.handoverDate)) reason = 'Đã ký BBBG ' + fmt(m.handoverDate);
      else if ((x.basis === 'acceptance' || x.basis === 'invoice') && d10(m.acceptanceDate)) reason = 'Đã ký BBNT / NTTL ' + fmt(m.acceptanceDate);
      else if (x.basis === 'invoice' && d10(m.handoverDate)) reason = 'Đã ký BBBG ' + fmt(m.handoverDate);
      if (reason) out.push({ stageId: x.id, label: x.label, amount: x.amount, reason: reason });
    });
    return out;
  }

  var addMonths = function (ym, k) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + k; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + (m < 9 ? '0' : '') + (m + 1); };
  /**
   * Báo cáo công nợ & dự báo tiền về theo mức tin cậy.
   * - Quá hạn & tuổi nợ: theo NGÀY ĐẾN HẠN HĐ (giữ nguyên dù khách hẹn ngày khác).
   * - Dự báo theo tháng: theo NGÀY DỰ KIẾN TIỀN VỀ, tách Cao · Trung bình · Thấp. "Chưa xác định" KHÔNG gán vào tháng nào (hiện riêng);
   *   ngày hẹn đã qua mà chưa thu → nhóm "Trễ hẹn – cần cập nhật" (không tính vào tháng). Chắc chắn = Cao; có điều kiện = Trung bình.
   * - Số còn lại của đợt = số tiền đợt − phiếu thu ĐÃ XÁC NHẬN đối trừ vào đợt (phiếu đang chờ xác nhận hiện riêng).
   */
  function debtReport(contracts, receipts, day, opt) {
    day = day || today(); opt = opt || {};
    var month = day.slice(0, 7), months = []; for (var k = 0; k < (opt.months || 6); k++) months.push({ month: addMonths(month, k), high: 0, medium: 0, low: 0, count: 0 });
    var mIdx = {}; months.forEach(function (m, i) { mIdx[m.month] = i; });
    var rows = [], aging = AGING.map(function (a) { return { id: a.id, label: a.label, amount: 0, count: 0 }; });
    var T = { contracts: 0, total: 0, paid: 0, receivable: 0, overdue: 0, overdueCount: 0, notDue: 0, waiting: 0, waitingCount: 0, nodate: 0, pending: 0, conf: { high: 0, medium: 0, low: 0, unknown: 0 }, latePromise: 0, beyond: 0 };
    var unknown = [], late = [], waiting = [], invoice = [], by = { customer: {}, sales: {}, contract: {} };
    var bump = function (map, key, x) { key = key || '—'; var o = map[key] || (map[key] = { name: key, left: 0, overdue: 0, count: 0, maxDays: 0 }); o.left += x.left; o.count++; if (x.status === 'overdue') { o.overdue += x.left; o.maxDays = Math.max(o.maxDays, x.overdueDays); } };
    list(contracts).forEach(function (c) {
      if (!c || c.status === 'Nháp' || c.status === 'Đã huỷ' || !(Number(c.total) > 0)) return;
      if (opt.filter && !opt.filter(c)) return;
      T.contracts++; T.total += Number(c.total) || 0;
      stageRows(c, receipts, day).forEach(function (x) {
        T.paid += x.paid; T.pending += x.pending;
        if (x.left <= 1) return;
        var row = { contractId: c.id, code: c.code || '', customer: c.customer || '', sales: c.sales || '', name: c.name || '', stageId: x.id, label: x.label, amount: x.amount, paid: x.paid, pending: x.pending, left: x.left,
          basis: x.basis, basisLabel: x.basisLabel, basisDate: x.basisDate, termDays: x.termDays, due: x.due, projected: x.projected, expected: x.expected, confidence: x.confidence, expectedAuto: x.expectedAuto, expectedNote: x.expectedNote,
          status: x.status, statusLabel: x.statusLabel, overdueDays: x.overdueDays, lateAtExpected: x.lateAtExpected, text: describe(x) };
        rows.push(row); T.receivable += x.left;
        bump(by.customer, c.customer, x); bump(by.sales, c.sales, x); bump(by.contract, (c.code || c.id) + (c.customer ? ' · ' + c.customer : ''), x);
        if (x.status === 'overdue') { T.overdue += x.left; T.overdueCount++; AGING.forEach(function (a, i) { if (x.overdueDays >= a.min && x.overdueDays <= a.max) { aging[i].amount += x.left; aging[i].count++; } }); }
        else if (x.status === 'waiting') { T.waiting += x.left; T.waitingCount++; waiting.push(row); }
        else if (x.status === 'nodate') T.nodate += x.left;
        else T.notDue += x.left;
        // dự báo theo ngày dự kiến tiền về & mức tin cậy
        T.conf[x.confidence] += x.left;
        if (x.confidence === 'unknown' || !x.expected) { unknown.push(row); return; }
        if (x.expected < day) { T.latePromise += x.left; late.push(row); return; }
        var mi = mIdx[x.expected.slice(0, 7)];
        if (mi === undefined) { T.beyond += x.left; return; }
        months[mi][x.confidence] += x.left; months[mi].count++;
      });
      invoiceNeeds(c, receipts).forEach(function (n) { invoice.push({ contractId: c.id, code: c.code || '', customer: c.customer || '', sales: c.sales || '', stageId: n.stageId, label: n.label, amount: n.amount, reason: n.reason }); });
    });
    var arr = function (o) { return Object.keys(o).map(function (k) { return o[k]; }).sort(function (a, b) { return b.overdue - a.overdue || b.left - a.left; }); };
    rows.sort(function (a, b) { return (b.overdueDays - a.overdueDays) || String(a.due || '9999').localeCompare(String(b.due || '9999')); });
    months.forEach(function (m) { m.sure = m.high; m.conditional = m.high + m.medium; m.total = m.high + m.medium + m.low; });
    return { today: day, month: month, totals: T, aging: aging, months: months, rows: rows, unknown: unknown, late: late, waiting: waiting, invoice: invoice, byCustomer: arr(by.customer), bySales: arr(by.sales), byContract: arr(by.contract) };
  }

  /** Gợi ý đợt để đối trừ khi lập phiếu thu: đợt đến hạn sớm nhất còn nợ (chưa có phiếu đủ) */
  function suggestStage(c, receipts) {
    var rows = stageRows(c, receipts).filter(function (x) { return x.amount - x.covered > 1; });
    if (!rows.length) return null;
    rows.sort(function (a, b) { return String(a.due || a.projected || '9999').localeCompare(String(b.due || b.projected || '9999')) || a.i - b.i; });
    return rows[0];
  }

  /** Chuẩn hoá điều khoản các đợt gửi lên (Sales Admin): giữ trường máy chủ quản lý của đợt cũ, tính % từ số tiền nếu nhập */
  function cleanTerms(c, stages, opt) {
    opt = opt || {};
    if (!Array.isArray(stages) || !stages.length) throw new Error('Cần ít nhất 1 đợt thanh toán.');
    if (stages.length > 20) throw new Error('Tối đa 20 đợt thanh toán.');
    var prev = {}; list(c.schedule).forEach(function (s) { prev[String(s.id)] = s; });
    var total = Number(c.total) || 0, used = {}, out = stages.map(function (x, i) {
      var p = x && x.id != null && prev[String(x.id)] ? prev[String(x.id)] : null;
      var s = p ? JSON.parse(JSON.stringify(p)) : { id: (opt.newId ? opt.newId(i) : Date.now() + i) };
      if (used[String(s.id)]) throw new Error('Đợt ' + (i + 1) + ': trùng mã đợt.'); used[String(s.id)] = 1;
      s.label = String(x.label == null ? (s.label || '') : x.label).trim().slice(0, 120) || ('Đợt ' + (i + 1));
      s.condition = String(x.condition == null ? (s.condition || '') : x.condition).trim().slice(0, 300);
      var amt = x.amount === '' || x.amount == null ? null : Math.round(Number(String(x.amount).replace(/[^\d.-]/g, '')));
      if (amt !== null) { if (!(amt >= 0) || !isFinite(amt)) throw new Error('Đợt ' + (i + 1) + ': số tiền không hợp lệ.'); if (!(total > 0)) throw new Error('Hợp đồng chưa có tổng giá trị để quy đổi số tiền.'); s.amount = amt; s.percent = Math.round(amt / total * 1e10) / 1e8; }
      else { var pc = Number(x.percent); if (!isFinite(pc) || pc < 0 || pc > 100) throw new Error('Đợt ' + (i + 1) + ': tỷ lệ % từ 0 đến 100.'); s.percent = Math.round(pc * 1e8) / 1e8; delete s.amount; }
      var basis = String(x.basis || '');
      if (!basis) { if (!isLegacy(s)) throw new Error('Đợt ' + (i + 1) + ': chọn căn cứ tính hạn.'); }
      else {
        if (!BASIS[basis]) throw new Error('Đợt ' + (i + 1) + ': căn cứ tính hạn không hợp lệ.');
        s.basis = basis;
        var n = Number(x.termDays); if (!isFinite(n) || n < 0 || n > 365 || Math.round(n) !== n) throw new Error('Đợt ' + (i + 1) + ': số ngày thanh toán từ 0 đến 365.');
        s.termDays = n; s.dayMode = x.dayMode === 'work' ? 'work' : 'calendar';
        var bd = d10(x.basisDate);
        if (x.basisDate && !bd) throw new Error('Đợt ' + (i + 1) + ': ngày mốc không hợp lệ.');
        if (basis === 'other' || bd) { if (bd) { s.basisDate = bd; s.basisSource = 'manual'; } else { delete s.basisDate; delete s.basisSource; } }
        else { delete s.basisDate; delete s.basisSource; }
      }
      if (isLegacy(s)) { var dd = x.due === undefined ? d10(s.due) : d10(x.due); if (x.due && !dd) throw new Error('Đợt ' + (i + 1) + ': hạn không hợp lệ.'); s.due = dd; }
      return s;
    });
    // làm tròn: đợt cuối nhận phần lẻ % để tổng đúng 100 nếu người nhập đã gần 100
    var sum = out.reduce(function (a, s) { return a + s.percent; }, 0);
    if (Math.abs(sum - 100) < 0.01 && Math.abs(sum - 100) > 0) out[out.length - 1].percent = Math.round((out[out.length - 1].percent + 100 - sum) * 1e8) / 1e8;
    return out;
  }

  var API = {
    BASES: BASES, BASIS: BASIS, MILESTONES: MILESTONES, MS: MS, CONF: CONF, CONFL: CONFL, AGING: AGING, STATUS: STATUS, SIGNED: SIGNED,
    today: today, addDays: addDays, addTerm: addTerm, diffDays: diffDays, isDate: isDate, d10: d10, fmt: fmt, fmtS: fmtS, norm: norm, addMonths: addMonths,
    isLegacy: isLegacy, stageAmount: stageAmount, stageInvoiceDate: stageInvoiceDate, basisInfo: basisInfo, stageDue: stageDue,
    allocate: allocate, paidOf: paidOf, coveredOf: coveredOf, expectedOf: expectedOf, stageRows: stageRows, describe: describe, recompute: recompute,
    invoiceNeeds: invoiceNeeds, debtReport: debtReport, suggestStage: suggestStage, cleanTerms: cleanTerms
  };
  if (typeof module === 'object' && module && module.exports) module.exports = API; else root.GokuPayTerms = API;
})(typeof window !== 'undefined' ? window : this);
