/* Goku CRM V5.8 · Lịch thanh toán & công nợ trong hợp đồng (modul Hợp đồng)
   - Hai loại ngày độc lập cho mỗi đợt: "Ngày đến hạn theo HĐ" (Sales Admin nhập căn cứ tính hạn + số ngày, hệ thống tự tính khi có
     ngày mốc, giữ nguyên khi khách chậm trả) và "Ngày dự kiến tiền về" (Sales / Account cập nhật ngày khách hẹn + mức tin cậy, có lịch sử).
   - Mốc chứng từ cấp hợp đồng (một nơi nhập): ngày ghi trên HĐ, khách nhận đủ hồ sơ / ĐNTT, lập ĐNTT, BBBG & BBNT (dự kiến / thực tế);
     ngày xuất hoá đơn theo đợt (Kế toán / phiếu thu). Mỗi vai trò chỉ thấy nút sửa phần của mình – máy chủ kiểm tra lại quyền.
   - Danh sách "Công nợ & lịch thu" trên trang Hợp đồng: Sales / Account cập nhật ngày hẹn nhanh.
   - Gắn vào ngăn kéo hợp đồng / phiếu thu của v32/revenue.js qua G.pay58. Chạy được bản offline (tính tại trình duyệt). */
(function () {
  'use strict';
  var G = window.GOKU; if (!G) return;
  var PT = window.GokuPayTerms; if (!PT) return;
  var E = G.esc, server = G.mode === 'server';
  var VND = function (n) { return (Math.round(+n || 0)).toLocaleString('vi-VN') + ' đ'; };
  var VNDs = function (n) { n = Math.round(+n || 0); var a = Math.abs(n); return a >= 1e9 ? (Math.round(n / 1e7) / 100).toLocaleString('vi-VN') + ' tỷ' : a >= 1e6 ? (Math.round(n / 1e5) / 10).toLocaleString('vi-VN') + ' tr' : n.toLocaleString('vi-VN') + ' đ'; };
  var num = function (x) { var n = Number(String(x == null ? '' : x).replace(/[^\d-]/g, '')); return isFinite(n) ? n : 0; };
  var list = function (v) { return Array.isArray(v) ? v : []; };
  var fmt = PT.fmt, fmtS = PT.fmtS, today = PT.today;
  var fmtTime = function (s) { try { return new Date(s).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }); } catch (e) { return ''; } };
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };

  // ---------- Vai trò (khớp server/contracts-v58.js; máy chủ kiểm tra lại) ----------
  var PREP = ['admin', 'project_admin'], SALES = ['sales', 'sales_lead', 'sales_director'], ACCT = ['account_lead', 'account_staff'];
  var SA_LABEL = 'Sales Admin (Admin hồ sơ)';
  var role = function () { return server ? ((G.user || {}).role || '') : ((typeof state !== 'undefined' && state.v2Role) || 'admin'); };
  var me = function () { return G.me ? G.me() : ((G.user || G.demoUser || {}).name || ''); };
  var isMe = function (n) { return !!n && (low(n) === low(me()) || (G.user && low(n) === low(G.user.username))); };
  function projectsOf(c) { return list(typeof state !== 'undefined' && state.projects).filter(function (p) { return (p.contractId != null && String(p.contractId) === String(c.id)) || (c.dealId != null && c.dealId !== '' && String(p.dealId) === String(c.dealId)); }); }
  function isAccountOf(c) { if (projectsOf(c).some(function (p) { return isMe(p.pm) || isMe(p.account); })) return true; return ACCT.indexOf(role()) >= 0; }
  function rights(c) {
    var r = role(), bod = r === 'bod', prep = PREP.indexOf(r) >= 0, acc = isAccountOf(c);
    var ms = {}; PT.MILESTONES.forEach(function (m) { ms[m.id] = bod || prep || (m.who !== 'prep' && acc); });
    return { terms: bod || prep, ms: ms, expected: bod || r === 'admin' || (SALES.indexOf(r) >= 0 && (r !== 'sales' || isMe(c.sales))) || acc, invoice: bod || r === 'admin' || r === 'accountant', allocate: bod || prep || r === 'accountant', receipt: bod || prep || r === 'accountant' };
  }
  function byId(id) { return list(state.contracts).find(function (x) { return String(x.id) === String(id); }); }
  var dataId = function (c) { return ' data-id="' + E(c.id) + '"'; };
  function confChip(conf, auto) { return '<span class="p58-conf c-' + E(conf) + (auto ? ' auto' : '') + '" title="' + E((PT.CONF.find(function (x) { return x.id === conf; }) || {}).use || '') + '">' + E(PT.CONFL[conf] || conf) + '</span>'; }
  function statusChip(x) {
    var t = x.status === 'overdue' ? 'Quá hạn ' + x.overdueDays + ' ngày' : x.status === 'soon' ? 'Sắp đến hạn · còn ' + x.toDue + ' ngày' : x.status === 'waiting' ? 'Chờ mốc' : x.statusLabel;
    return '<span class="p58-st s-' + E(x.status) + '">' + E(t) + '</span>';
  }

  // ---------- Gọi máy chủ / cập nhật tại chỗ (offline) ----------
  function applyReturned(ret) {
    var done = function () { if (ret && ret.id != null) { var c = byId(ret.id); if (c && c.updatedAt !== ret.updatedAt) { Object.keys(c).forEach(function (k) { delete c[k]; }); Object.assign(c, ret); } } render(); };
    if (window.GokuSync && GokuSync.pull) GokuSync.pull().then(done, done); else done();
  }
  function call(url, method, body) {
    return G.api(url, { method: method, body: body }).then(function (r) {
      if (!r.ok) { notice((r.data && r.data.error) || 'Không thực hiện được (mã ' + r.status + ')'); return null; }
      applyReturned(r.data.contract); return r.data;
    });
  }
  function localLog(c, text, extra) { c.payLog = list(c.payLog).concat([Object.assign({ at: new Date().toISOString(), by: me(), role: role(), text: text }, extra || {})]).slice(-300); c.updatedBy = me(); c.updatedAt = new Date().toISOString(); }
  function localRecompute(c) {
    PT.recompute(c, state.receipts || []).forEach(function (x) {
      var s = list(c.schedule).find(function (y) { return String(y.id) === String(x.stageId); });
      if (s) s.dueLog = list(s.dueLog).concat([{ at: new Date().toISOString(), by: 'Hệ thống', from: x.from, to: x.to }]).slice(-30);
      localLog(c, 'Ngày đến hạn HĐ ' + (x.label || 'đợt') + ': ' + (x.from ? fmt(x.from) : 'chờ mốc') + ' → ' + (x.to ? fmt(x.to) : 'chờ mốc'), { by: 'Hệ thống' });
    });
  }
  /** Bản offline: tự tính lại mọi hợp đồng (máy chủ làm việc này trong onCommit) */
  function recomputeAll() { if (server || typeof state === 'undefined') return false; var ch = false; list(state.contracts).forEach(function (c) { var n = JSON.stringify(c.schedule); localRecompute(c); if (JSON.stringify(c.schedule) !== n) ch = true; }); return ch; }

  // ---------- Khối "Lịch thanh toán & công nợ" trong ngăn kéo hợp đồng ----------
  function milestonesBox(c, R) {
    var m = c.payMilestones || {};
    var signed = PT.SIGNED.indexOf(c.status) >= 0;
    var cell = function (label, val, sub, btn, cls) { return '<div class="p58-ms' + (cls ? ' ' + cls : '') + '"><span>' + E(label) + '</span><b>' + (val ? fmt(val) : '<i>—</i>') + '</b><small>' + sub + '</small>' + (btn || '') + '</div>'; };
    var h = cell('Ngày ký hợp đồng', signed ? c.signDate : '', signed ? 'Theo hợp đồng' : 'Tính khi HĐ chuyển “Đã ký”', '');
    PT.MILESTONES.forEach(function (x) {
      var who = x.who === 'prep' ? SA_LABEL : x.who === 'account' ? 'Account / PM' : SA_LABEL + ' · Account / PM';
      var btn = R.ms[x.id] && c.status !== 'Đã huỷ' ? '<button type="button" class="p58-edit" title="Cập nhật" onclick="p58Ms(this)"' + dataId(c) + ' data-k="' + E(x.id) + '">✎</button>' : '';
      h += cell(x.label, m[x.id], E(who), btn, x.plan ? 'plan' : '');
    });
    return '<div class="p58-msgrid">' + h + '</div>';
  }
  // ---------- V5.15: trạng thái đợt Hoá đơn nháp → Chờ thanh toán → Đã thanh toán (v515/invoice-flow.js; máy chủ server/contracts-v515.js) ----------
  var FL = window.GokuInvoiceFlow;
  function canFlow(c) { var r = role(); return ['admin', 'bod', 'accountant'].indexOf(r) >= 0 || PREP.indexOf(r) >= 0 || (SALES.indexOf(r) >= 0 && (r !== 'sales' || isMe(c.sales))) || isAccountOf(c); }
  function flowCell(c, x) {
    if (!FL) return '';
    var f = FL.stageFlow(c, x, state.receipts || []), signed = c.status !== 'Nháp' && c.status !== 'Đã huỷ', acts = '', isAcc = ['accountant', 'admin'].indexOf(role()) >= 0, d = ' data-id="' + E(c.id) + '" data-s="' + E(x.id) + '"';
    // V5.18: mỗi đợt có 2 nút rõ ràng – "Báo Kế toán xuất hoá đơn nháp" và "Xuất hoá đơn chính thức"
    // (thay 2 nút của V5.15: "→ Hoá đơn nháp" và "✓ Khách đã xác nhận HĐ nháp")
    var noInv = c.invoiceRequired === false || c.contractType === 'nocontract', rc = f.receipt, why = c.status === 'Nháp' ? 'Hợp đồng còn ở trạng thái Nháp – ký hợp đồng trước khi yêu cầu hoá đơn' : c.status === 'Đã huỷ' ? 'Hợp đồng đã huỷ' : '';
    if (canFlow(c) && !noInv && f.state !== 'paid') {
      var lock = why ? ' disabled title="' + E(why) + '"' : '';
      if (f.state === 'none' || f.state === 'partial') acts += '<button type="button" class="p58-btn p515-go"' + (lock || ' title="Tạo phiếu thu của đợt và báo Kế toán lập hoá đơn nháp gửi khách xác nhận"') + ' onclick="p515Draft(this)"' + d + '>Báo Kế toán xuất hoá đơn nháp</button>';
      else if (f.state === 'draft') acts += '<span class="p518-done" title="' + E(f.sub || '') + '">✓ Đã báo Kế toán xuất hoá đơn nháp</span>';
      var issued = f.state === 'awaiting' && rc && rc.step !== 'invoice_confirmed';
      if (issued) acts += '<span class="p518-done">✓ Đã xuất hoá đơn chính thức' + (rc.invoiceNo ? ' số ' + E(rc.invoiceNo) : '') + '</span>';
      else if (f.state === 'awaiting' && isAcc && rc && typeof window.g32OpenReceipt === 'function') acts += '<button type="button" class="p58-btn p518-off" title="Mở phiếu thu để nhập số hoá đơn, ngày xuất" onclick="g32OpenReceipt(\'' + E(rc.id) + '\')">Xuất hoá đơn chính thức</button>';
      else acts += '<button type="button" class="p58-btn p518-off"' + (lock || ' title="' + (f.state === 'awaiting' ? 'Đã báo Kế toán – bấm để nhắc lại' : f.state === 'draft' ? 'Khách đã đồng ý hoá đơn nháp → báo Kế toán xuất hoá đơn chính thức' : 'Báo Kế toán xuất hoá đơn chính thức ngay (không qua hoá đơn nháp)') + '"') + ' onclick="p518Official(this)"' + d + ' data-st="' + E(f.state) + '">' + (f.state === 'awaiting' ? 'Nhắc Kế toán xuất hoá đơn chính thức' : 'Xuất hoá đơn chính thức') + '</button>';
    } else if (canFlow(c) && noInv && signed && (f.state === 'none' || f.state === 'partial')) acts += '<button type="button" class="p58-btn p515-go" title="Hợp đồng không xuất hoá đơn: tạo phiếu thu của đợt để Kế toán theo dõi tiền về" onclick="p515Draft(this)"' + d + '>Yêu cầu thanh toán (không hoá đơn)</button>';
    if (signed && isAcc && f.state !== 'paid') acts += '<label class="p515-paid"><input type="checkbox" onchange="p515Paid(this)"' + d + (f.receipt ? ' data-r="' + E(f.receipt.id) + '"' : '') + '> Đã thanh toán</label>';
    if (f.receipt && typeof window.g32OpenReceipt === 'function') acts += '<button type="button" class="p58-btn ghost" onclick="g32OpenReceipt(\'' + E(f.receipt.id) + '\')">' + E(f.receipt.code || 'Phiếu thu') + '</button>';
    return '<div class="p515 s-' + E(f.state) + '"><span class="p515-st">' + E(f.label) + '</span>' + (f.sub ? '<small>' + E(f.sub) + '</small>' : '') + (acts ? '<div class="p58-acts">' + acts + '</div>' : '') + '</div>';
  }
  function flowRow(el) { var c = byId(el.getAttribute('data-id')); if (!c) return null; var x = PT.stageRows(c, state.receipts || []).find(function (y) { return String(y.id) === String(el.getAttribute('data-s')); }); return x ? { c: c, x: x } : null; }
  function localReceipt(c, x, step) {
    var y = today().slice(0, 4), max = 0; (state.receipts || []).forEach(function (r) { var m = String(r.code || '').match(new RegExp('^PT-' + y + '-(\\d+)$')); if (m) max = Math.max(max, +m[1]); });
    var noInv = c.invoiceRequired === false || c.contractType === 'nocontract';
    var r = { id: 'pt_' + Date.now().toString(36), code: 'PT-' + y + '-' + String(max + 1).padStart(3, '0'), contractId: c.id, date: today(), amount: FL.requestAmount(x), method: noInv ? 'Chuyển khoản cá nhân' : 'Chuyển khoản', payer: c.customer || '', ref: '', note: '', stageId: x.id, documentType: 'Thanh toán', noInvoice: noInv, step: noInv ? 'paid' : step, status: 'Chờ xác nhận', createdBy: me(), createdAt: new Date().toISOString(), confirmedBy: '', confirmedAt: '', stepLog: [{ at: new Date().toISOString(), by: me(), text: x.label + ': chuyển Hoá đơn nháp' }] };
    state.receipts = [r].concat(state.receipts || []); return r;
  }
  window.p515Draft = function (el) {
    var z = flowRow(el); if (!z) return;
    G.ask('Báo Kế toán xuất hoá đơn nháp ' + z.x.label + ' (' + VND(FL.requestAmount(z.x)) + ')?\nKế toán nhận thông báo để lập hoá đơn nháp gửi khách xác nhận.', { title: 'Báo Kế toán xuất hoá đơn nháp', ok: 'Báo Kế toán' }).then(function (y) {
      if (!y) return;
      if (server) return call('/api/contracts515/' + encodeURIComponent(z.c.id) + '/stages/' + encodeURIComponent(z.x.id) + '/draft-invoice', 'POST', {}).then(function (r) { if (r) notice(r.already ? z.x.label + ' đã ở bước Hoá đơn nháp' : 'Đã chuyển ' + z.x.label + ' sang Hoá đơn nháp – đã báo Kế toán (' + r.receipt.code + ')'); });
      localReceipt(z.c, z.x, 'request'); localLog(z.c, z.x.label + ': chuyển Hoá đơn nháp'); save(); render(); notice('Đã chuyển ' + z.x.label + ' sang Hoá đơn nháp');
    });
  };
  window.p518Official = function (el) {
    var z = flowRow(el), st = el.getAttribute('data-st'); if (!z) return;
    var msg = st === 'awaiting' ? 'Nhắc Kế toán xuất hoá đơn chính thức ' + z.x.label + '?' : st === 'draft' ? 'Khách đã đồng ý hoá đơn nháp ' + z.x.label + '?\nKế toán nhận thông báo + việc “Xuất hoá đơn chính thức”, đợt chuyển sang “Chờ thanh toán”.' : 'Báo Kế toán xuất hoá đơn chính thức ' + z.x.label + ' (' + VND(FL.requestAmount(z.x)) + ')?\nKhông qua bước hoá đơn nháp. Kế toán nhận thông báo + việc “Xuất hoá đơn chính thức”, đợt chuyển sang “Chờ thanh toán”.';
    G.ask(msg, { title: 'Xuất hoá đơn chính thức', ok: st === 'awaiting' ? 'Nhắc Kế toán' : 'Báo Kế toán' }).then(function (y) {
      if (!y) return;
      if (server) return call('/api/contracts515/' + encodeURIComponent(z.c.id) + '/stages/' + encodeURIComponent(z.x.id) + '/official-invoice', 'POST', {}).then(function (r) { if (r) notice(r.reminded ? 'Đã nhắc Kế toán xuất hoá đơn chính thức ' + z.x.label : r.already === 'issued' ? z.x.label + ': Kế toán đã xuất hoá đơn' : z.x.label + ': đã báo Kế toán xuất hoá đơn chính thức – chờ thanh toán'); });
      var f = FL.stageFlow(z.c, z.x, state.receipts || []), r0 = f.receipt || localReceipt(z.c, z.x, 'invoice_confirmed');
      if (r0.step === 'request' || r0.step === 'draft') r0.step = 'invoice_confirmed'; r0.invoiceConfirmedAt = r0.invoiceConfirmedAt || today();
      localLog(z.c, z.x.label + ': báo Kế toán xuất hoá đơn chính thức'); save(); render(); notice(z.x.label + ': đã báo Kế toán xuất hoá đơn chính thức');
    });
  };
  window.p515Ok = function (el) {
    var z = flowRow(el), rid = el.getAttribute('data-r'); if (!z) return;
    G.ask('Khách đã xác nhận hoá đơn nháp ' + z.x.label + '?\nKế toán nhận thông báo xuất hoá đơn chính thức, đợt chuyển sang “Chờ thanh toán”.', { title: 'Khách xác nhận hoá đơn nháp', ok: 'Đã xác nhận' }).then(function (y) {
      if (!y) return;
      if (server) return call('/api/contracts515/receipts/' + encodeURIComponent(rid) + '/customer-confirmed', 'POST', {}).then(function (r) { if (r) notice(r.already ? 'Phiếu đã qua bước này' : z.x.label + ': chờ thanh toán – đã báo Kế toán xuất hoá đơn'); });
      var r = (state.receipts || []).find(function (q) { return String(q.id) === String(rid); }); if (!r) return;
      r.step = 'invoice_confirmed'; r.invoiceConfirmedAt = today(); localLog(z.c, z.x.label + ': khách đã xác nhận hoá đơn nháp'); save(); render();
    });
  };
  window.p515Paid = function (el) {
    el.checked = false;
    var z = flowRow(el), rid = el.getAttribute('data-r'); if (!z || typeof window.g32ConfirmReceipt !== 'function') return;
    if (rid) return window.g32ConfirmReceipt(rid);
    // chưa có phiếu cho đợt: tạo phiếu (đúng số tiền đợt còn lại) rồi mở xác nhận tiền về
    if (!server) { var r0 = localReceipt(z.c, z.x, 'request'); save(); return window.g32ConfirmReceipt(r0.id); }
    G.api('/api/contracts515/' + encodeURIComponent(z.c.id) + '/stages/' + encodeURIComponent(z.x.id) + '/draft-invoice', { method: 'POST', body: { note: 'Kế toán ghi nhận tiền về' } }).then(function (res) {
      if (!res.ok) { notice((res.data && res.data.error) || 'Không tạo được phiếu thu'); return; }
      var r = res.data.receipt; if (!(state.receipts || []).some(function (q) { return q.id === r.id; })) state.receipts = [r].concat(state.receipts || []);
      window.g32ConfirmReceipt(r.id);
    });
  };

  function stageTable(c, rows, R) {
    if (!rows.length) return '<p class="p58-muted">Chưa có đợt thanh toán. ' + (R.terms ? 'Bấm “Điều khoản thanh toán” để nhập các đợt.' : '') + '</p>';
    return '<div class="p58-tblwrap"><table class="p58-tbl"><thead><tr><th>Đợt</th><th class="r">Số tiền</th>' + (FL ? '<th class="p515-th">Hoá đơn & thanh toán</th>' : '') + '<th>Căn cứ tính hạn · ngày mốc · số ngày</th><th>Đến hạn theo HĐ</th><th>Dự kiến tiền về</th><th>Trạng thái</th></tr></thead><tbody>' +
      rows.map(function (x) {
        var src = x.legacy ? 'nhập tay' : x.basisSource === 'auto' ? 'tự lấy' : x.basisSource === 'manual' ? 'nhập thực tế' : '';
        var ms = x.basisDate ? 'Mốc ' + fmt(x.basisDate) + ' <i class="p58-src">(' + E(src) + ')</i>' : '<span class="p58-wait">Chờ mốc' + (x.plan ? ' · dự kiến ' + fmt(x.plan) : '') + '</span>';
        var due = x.due ? '<b class="p58-due">' + fmt(x.due) + '</b>' : x.projected ? '<span class="p58-proj" title="Ngày đến hạn dự kiến theo mốc dự kiến – chưa phải nghĩa vụ">dự kiến ' + fmt(x.projected) + '</span>' : '<span class="p58-muted">—</span>';
        var ex = x.expected ? '<b>' + fmt(x.expected) + '</b>' : '<span class="p58-muted">—</span>';
        var actions = '';
        if (x.left > 1 && R.expected && c.status !== 'Đã huỷ') actions += '<button type="button" class="p58-btn" onclick="p58Exp(this)"' + dataId(c) + ' data-s="' + E(x.id) + '">Cập nhật hẹn</button>';
        if (R.invoice && c.status !== 'Đã huỷ' && x.basis === 'invoice') actions += '<button type="button" class="p58-btn ghost" onclick="p58Inv(this)"' + dataId(c) + ' data-s="' + E(x.id) + '">Ngày hoá đơn</button>';
        var hist = list(x.s.expectedHistory).length;
        return '<tr class="s-' + E(x.status) + '"><td data-l="Đợt"><b>' + E(x.label) + '</b>' + (x.s.condition ? '<small class="p58-cond">' + E(x.s.condition) + '</small>' : '') + '</td>' +
          '<td class="r" data-l="Số tiền · còn lại"><b>' + VND(x.amount) + '</b><small>' + (Math.round(x.percent * 100) / 100) + '% · đã thu ' + VND(x.paid) + '</small><b class="' + (x.left > 1 ? 'p58-left' : 'p58-ok') + '">' + (x.left > 1 ? 'Còn ' + VND(x.left) : '✓ Thu đủ') + '</b>' + (x.pending ? '<small>+' + VND(x.pending) + ' chờ xác nhận</small>' : '') + '</td>' +
          (FL ? '<td data-l="Hoá đơn & thanh toán" class="p515-td">' + flowCell(c, x) + '</td>' : '') + '<td data-l="Căn cứ tính hạn"><b class="p58-basis">' + E(x.basisLabel) + '</b>' + (x.legacy ? '<small class="p58-src">dữ liệu trước V5.8</small>' : '<span class="p58-msline">' + ms + ' <em>+ ' + x.termDays + (x.dayMode === 'work' ? ' ngày làm việc' : ' ngày') + '</em></span>') + '</td>' +
          '<td data-l="Đến hạn HĐ">' + due + '</td>' +
          '<td data-l="Dự kiến tiền về">' + ex + ' ' + confChip(x.confidence, x.expectedAuto) + (x.expectedAuto && x.expected ? '<small class="p58-src">tự khởi tạo theo hạn</small>' : '') + (x.expectedNote ? '<small class="p58-note">' + E(x.expectedNote) + '</small>' : '') + (hist ? '<small class="p58-src">' + hist + ' lần cập nhật</small>' : '') + '</td>' +
          '<td data-l="Trạng thái">' + statusChip(x) + '<small class="p58-desc">' + E(PT.describe(x)) + '</small>' + (actions ? '<div class="p58-acts">' + actions + '</div>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function historyBox(c) {
    var rows = list(c.payLog).slice();
    list(c.schedule).forEach(function (s) { list(s.expectedHistory).forEach(function (h) { if (!rows.some(function (x) { return x.kind === 'expected' && x.at === h.at; })) rows.push({ at: h.at, by: h.by, kind: 'expected', text: (s.label || 'Đợt') + ': hẹn ' + (h.fromDate ? fmt(h.fromDate) : '—') + ' → ' + (h.toDate ? fmt(h.toDate) : '—') + ' · ' + (PT.CONFL[h.toConf] || '') + (h.note ? ' · ' + h.note : '') }); }); });
    if (!rows.length) return '';
    rows.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    return '<details class="p58-hist"><summary>Lịch sử thay đổi lịch thanh toán (' + rows.length + ')</summary><ul>' + rows.slice(0, 120).map(function (x) { return '<li class="k-' + E(x.kind || 'sys') + '"><small>' + fmtTime(x.at) + ' · ' + E(x.by || '') + '</small><span>' + E(x.text) + '</span></li>'; }).join('') + '</ul></details>';
  }
  function block(c) {
    if (!c) return '';
    var R = rights(c), rows = PT.stageRows(c, state.receipts || []), legacy = rows.some(function (x) { return x.legacy; });
    var left = 0, od = 0, wait = 0; rows.forEach(function (x) { left += x.left; if (x.status === 'overdue') od += x.left; if (x.status === 'waiting') wait++; });
    var needs = PT.invoiceNeeds(c, state.receipts || []);
    var pct = rows.reduce(function (s, x) { return s + x.percent; }, 0);
    return '<section class="p58" id="p58-' + E(c.id) + '"><div class="p58-head"><div><span class="p58-eyebrow">V5.8 · LỊCH THANH TOÁN & CÔNG NỢ</span><h3>Lịch thanh toán theo điều khoản</h3>' +
      '<p class="p58-muted">Ngày đến hạn theo HĐ do hệ thống tính từ căn cứ + ngày mốc + số ngày (giữ nguyên khi khách chậm trả để tính quá hạn). Ngày dự kiến tiền về do Sales / Account cập nhật theo xác nhận của khách.</p></div>' +
      '<div class="p58-kp"><div><span>Còn phải thu</span><b>' + VND(left) + '</b></div><div class="' + (od ? 'bad' : '') + '"><span>Quá hạn (theo HĐ)</span><b>' + VND(od) + '</b></div><div><span>Đợt chờ mốc</span><b>' + wait + '</b></div></div>' +
      (R.terms && c.status !== 'Đã huỷ' ? '<button type="button" class="btn p58-terms" onclick="p58Terms(this)"' + dataId(c) + '>✎ Điều khoản thanh toán</button>' : '') + '</div>' +
      (rows.length && Math.abs(pct - 100) > 0.01 ? '<p class="p58-warn">Tổng tỷ lệ các đợt đang là <b>' + Math.round(pct * 100) / 100 + '%</b> (cần đúng 100%).</p>' : '') +
      (legacy && R.terms ? '<p class="p58-info">Có đợt nhập hạn tay từ trước V5.8 (giữ nguyên, coi như căn cứ “Ngày khác”). Mở “Điều khoản thanh toán” để chọn căn cứ tính hạn & số ngày theo HĐ.</p>' : '') +
      (needs.length ? '<div class="p58-alert">🧾 <b>Cần phát hành hoá đơn:</b> ' + needs.map(function (n) { return E(n.label) + ' (' + VND(n.amount) + ' · ' + E(n.reason) + ')'; }).join('; ') + '. Kế toán phát hành & nhập ngày hoá đơn.</div>' : '') +
      stageTable(c, rows, R) +
      '<h4 class="p58-h4">Mốc chứng từ <small>(một nơi nhập, dùng chung cho các đợt)</small></h4>' + milestonesBox(c, R) +
      '<p class="p58-legend">Trách nhiệm: <b>' + SA_LABEL + '</b> nhập điều khoản, ngày khách nhận hồ sơ / ĐNTT, ngày ký BBBG / NTTL · <b>Account / PM</b> ngày bàn giao, nghiệm thu dự kiến & thực tế · <b>Sales / Account</b> ngày khách hẹn chuyển & mức tin cậy · <b>Kế toán</b> phiếu thu, đối trừ đợt, ngày hoá đơn · <b>BOD</b> xem dashboard công nợ. Tính theo ngày lịch (tuỳ chọn ngày làm việc: bỏ T7, CN).</p>' +
      historyBox(c) + '</section>';
  }

  // ---------- Điều khoản thanh toán (Sales Admin) ----------
  var TPL = { '100': [100], '50,50': [50, 50], '30,70': [30, 70], '30,40,30': [30, 40, 30], '40,30,30': [40, 30, 30], '50,30,20': [50, 30, 20] };
  var basisOpts = function (v) { return '<option value="">— Hạn nhập tay (cũ) —</option>' + PT.BASES.map(function (b) { return '<option value="' + b.id + '"' + (v === b.id ? ' selected' : '') + '>' + E(b.label) + '</option>'; }).join(''); };
  function termRow(s, i, total) {
    var amt = Math.round(total * (Number(s.percent) || 0) / 100);
    return '<div class="p58-trow" data-i="' + i + '" data-sid="' + E(s.id == null ? '' : s.id) + '"><div class="p58-tr1"><span class="p58-no">' + (i + 1) + '</span><label class="l">Tên đợt<input class="field" data-k="label" value="' + E(s.label || '') + '"></label>' +
      '<label class="p">%<input class="field" data-k="percent" type="number" min="0" max="100" step="0.01" value="' + E(Math.round((Number(s.percent) || 0) * 100) / 100) + '" oninput="p58TLive(this)"></label>' +
      '<label class="a">Số tiền<input class="field" data-k="amount" inputmode="numeric" value="' + (amt ? amt.toLocaleString('vi-VN') : '') + '" oninput="g32Money&&g32Money(this);p58TLive(this)"></label>' +
      '<button type="button" class="ghost g32-x" title="Xoá đợt" onclick="p58TDel(this)">🗑</button></div>' +
      '<div class="p58-tr2"><label class="b">Căn cứ tính hạn<select class="field" data-k="basis" onchange="p58TLive(this)">' + basisOpts(PT.isLegacy(s) ? '' : s.basis) + '</select></label>' +
      '<label class="n">Số ngày thanh toán<input class="field" data-k="termDays" type="number" min="0" max="365" value="' + E(PT.isLegacy(s) ? '' : (s.termDays == null ? '' : s.termDays)) + '" placeholder="vd: 7"></label>' +
      '<label class="m">Cách tính<select class="field" data-k="dayMode"><option value="calendar">Ngày lịch</option><option value="work"' + (s.dayMode === 'work' ? ' selected' : '') + '>Ngày làm việc (bỏ T7, CN)</option></select></label>' +
      '<label class="d">Ngày mốc thực tế của đợt <small>(để trống = tự lấy theo mốc)</small><input class="field" data-k="basisDate" type="date" value="' + E(s.basisSource === 'manual' ? (s.basisDate || '') : '') + '"></label>' +
      '<label class="du"' + (PT.isLegacy(s) ? '' : ' hidden') + '>Hạn nhập tay<input class="field" data-k="due" type="date" value="' + E(PT.isLegacy(s) ? (s.due || '') : '') + '"></label></div>' +
      '<label class="p58-tc">Điều kiện / điều khoản (ghi theo HĐ)<input class="field" data-k="condition" value="' + E(s.condition || '') + '" placeholder="vd: Trong 7 ngày kể từ ngày khách nhận đủ hồ sơ"></label></div>';
  }
  var TDRAFT = null;
  function readTerms() {
    return Array.prototype.map.call(document.querySelectorAll('#p58-terms .p58-trow'), function (r) {
      var g = function (k) { var e = r.querySelector('[data-k="' + k + '"]'); return e ? e.value : ''; };
      var o = { id: r.getAttribute('data-sid') || null, label: g('label').trim(), percent: Number(g('percent')) || 0, basis: g('basis'), termDays: g('termDays') === '' ? '' : Number(g('termDays')), dayMode: g('dayMode'), basisDate: g('basisDate'), condition: g('condition').trim() };
      if (!o.basis) o.due = g('due');
      if (o.id && /^\d+$/.test(o.id)) o.id = Number(o.id);
      return o;
    });
  }
  function termsHtml(c, stages) {
    var t = Number(c.total) || 0;
    return '<div class="between"><div><span class="p58-eyebrow">' + SA_LABEL.toUpperCase() + '</span><h2 style="margin:4px 0">Điều khoản thanh toán · ' + E(c.code || '') + '</h2><div class="sub">Tổng sau VAT ' + VND(t) + ' · nhập % hoặc số tiền (số tiền được ưu tiên)</div></div><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<div class="p58-tpl"><span>Mẫu chia đợt:</span>' + Object.keys(TPL).map(function (k) { return '<button type="button" class="ghost" onclick="p58TTpl(this)" data-t="' + k + '">' + k.split(',').join('/') + '</button>'; }).join('') + '<button type="button" class="ghost" onclick="p58TAdd()">＋ Thêm đợt</button></div>' +
      '<div id="p58-terms" data-id="' + E(c.id) + '">' + stages.map(function (s, i) { return termRow(s, i, t); }).join('') + '</div>' +
      '<p class="p58-warn" id="p58-tsum"></p>' +
      '<p class="p58-legend">Ví dụ: “Thanh toán trong 7 ngày kể từ ngày khách nhận đủ hồ sơ” → căn cứ <b>Ngày khách nhận đủ hồ sơ</b>, 7 ngày. Hệ thống chỉ tính hạn khi đã có ngày mốc (Sales Admin xác nhận ngày khách nhận đủ hồ sơ); đợt 2, 3 thường chọn <b>Ngày xuất hoá đơn</b> – Kế toán nhập ngày hoá đơn là có hạn. Không suy đoán mốc.</p>' +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" onclick="p58TSave(this)"' + dataId(c) + '>Lưu điều khoản</button></div>';
  }
  function tSum() {
    var box = document.getElementById('p58-terms'); if (!box) return;
    var s = 0; box.querySelectorAll('[data-k="percent"]').forEach(function (e) { s += Number(e.value) || 0; });
    var w = document.getElementById('p58-tsum'); if (w) { w.hidden = Math.abs(s - 100) <= 0.01; w.innerHTML = 'Tổng tỷ lệ: <b>' + Math.round(s * 100) / 100 + '%</b> (cần đúng 100%).'; }
  }
  window.p58Terms = function (el) {
    var c = byId(el.getAttribute('data-id')); if (!c) return;
    TDRAFT = { id: c.id };
    G.modal(termsHtml(c, list(c.schedule).length ? c.schedule : [{ id: null, label: 'Tạm ứng khi ký', percent: 50, basis: 'docs_received', termDays: 7 }, { id: null, label: 'Nghiệm thu & bàn giao', percent: 50, basis: 'invoice', termDays: 14 }]), true);
    tSum();
  };
  window.p58TLive = function (el) {
    var row = el.closest('.p58-trow'), c = byId(document.getElementById('p58-terms').getAttribute('data-id')); if (!row || !c) return;
    var t = Number(c.total) || 0, k = el.getAttribute('data-k'), p = row.querySelector('[data-k="percent"]'), a = row.querySelector('[data-k="amount"]');
    if (k === 'percent') { var v = Math.round(t * (Number(p.value) || 0) / 100); a.value = v ? v.toLocaleString('vi-VN') : ''; }
    if (k === 'amount' && t > 0) p.value = Math.round(num(a.value) / t * 10000) / 100;
    if (k === 'basis') { row.querySelector('label.du').hidden = !!el.value; }
    tSum();
  };
  window.p58TAdd = function () { var box = document.getElementById('p58-terms'), c = box && byId(box.getAttribute('data-id')); if (!c) return; var cur = readTerms(), used = cur.reduce(function (s, x) { return s + x.percent; }, 0); cur.push({ id: null, label: 'Đợt ' + (cur.length + 1), percent: Math.max(0, Math.round((100 - used) * 100) / 100), basis: 'invoice', termDays: 14 }); box.innerHTML = cur.map(function (s, i) { return termRow(s, i, Number(c.total) || 0); }).join(''); tSum(); };
  window.p58TDel = function (el) { var box = document.getElementById('p58-terms'), c = box && byId(box.getAttribute('data-id')); if (!c) return; var cur = readTerms(); cur.splice(+el.closest('.p58-trow').getAttribute('data-i'), 1); box.innerHTML = cur.map(function (s, i) { return termRow(s, i, Number(c.total) || 0); }).join(''); tSum(); };
  window.p58TTpl = function (el) {
    var box = document.getElementById('p58-terms'), c = box && byId(box.getAttribute('data-id')); if (!c) return;
    var parts = TPL[el.getAttribute('data-t')], cur = readTerms();
    var labels = parts.length === 1 ? ['Thanh toán 100%'] : parts.length === 2 ? ['Tạm ứng khi ký', 'Nghiệm thu & bàn giao'] : ['Tạm ứng khi ký', 'Bàn giao bản dựng / giữa kỳ', 'Nghiệm thu & quyết toán'];
    var next = parts.map(function (p, i) { var o = cur[i] || {}; return { id: o.id || null, label: o.label || labels[i], percent: p, basis: o.basis || (i === 0 ? 'docs_received' : 'invoice'), termDays: o.termDays === '' || o.termDays == null ? (i === 0 ? 7 : 14) : o.termDays, dayMode: o.dayMode, condition: o.condition || '' }; });
    box.innerHTML = next.map(function (s, i) { return termRow(s, i, Number(c.total) || 0); }).join(''); tSum();
  };
  window.p58TSave = function (el) {
    var c = byId(el.getAttribute('data-id')); if (!c) return;
    var st = readTerms();
    // số tiền được ưu tiên hơn % khi người nhập gõ số tiền (giữ đúng số tiền, % tự quy đổi)
    document.querySelectorAll('#p58-terms .p58-trow').forEach(function (r, i) { var a = num(r.querySelector('[data-k="amount"]').value), t = Number(c.total) || 0; if (t > 0 && Math.abs(Math.round(t * st[i].percent / 100) - a) > 1) st[i].amount = a; });
    for (var i = 0; i < st.length; i++) { if (st[i].basis && (st[i].termDays === '' || !(st[i].termDays >= 0))) { notice('Đợt ' + (i + 1) + ': nhập số ngày thanh toán theo HĐ (0 nếu thanh toán ngay khi có mốc).'); return; } if (st[i].basis === 'other' && !st[i].basisDate) { notice('Đợt ' + (i + 1) + ': căn cứ “Ngày khác” cần nhập ngày mốc.'); return; } }
    if (server) return call('/api/contracts58/' + encodeURIComponent(c.id) + '/terms', 'PUT', { stages: st }).then(function (r) { if (r) { G.closeModal(); notice('Đã lưu điều khoản thanh toán · hệ thống tự tính ngày đến hạn khi đủ mốc'); } });
    try { c.schedule = PT.cleanTerms(c, st, { newId: function (k) { return Date.now() * 100 + k; } }); } catch (e) { notice(e.message); return; }
    localLog(c, 'Cập nhật điều khoản thanh toán (' + c.schedule.length + ' đợt)', { kind: 'terms' }); localRecompute(c);
    G.closeModal(); save(); render(); notice('Đã lưu điều khoản thanh toán');
  };

  // ---------- Mốc chứng từ ----------
  window.p58Ms = function (el) {
    var c = byId(el.getAttribute('data-id')), k = el.getAttribute('data-k'), m = PT.MS[k]; if (!c || !m) return;
    var v = (c.payMilestones || {})[k] || '';
    G.modal('<div class="between"><h2>' + E(m.label) + '</h2><button class="ghost" onclick="g32Close()">✕</button></div><p class="p58-muted">' + E(c.code || '') + ' · ' + E(c.customer || '') + (m.hint ? '<br>' + E(m.hint) : '') + '</p>' +
      '<div class="g32-grid2"><label class="g32-label">' + (m.plan ? 'Ngày dự kiến' : 'Ngày thực tế') + '<input class="field" type="date" id="p58m-v" value="' + E(v) + '"' + (m.plan ? '' : ' max="' + PT.addDays(today(), 1) + '"') + '></label><label class="g32-label">Ghi chú<input class="field" id="p58m-n" placeholder="vd: khách ký nhận bộ hồ sơ lần 2"></label></div>' +
      '<p class="p58-legend">Các đợt chọn căn cứ này sẽ tự tính lại ngày đến hạn' + (m.plan ? ' dự kiến (hiển thị “dự kiến”, chưa phải nghĩa vụ)' : '') + '. Có ghi lịch sử.</p>' +
      '<div class="g32-actions">' + (v ? '<button class="ghost danger" onclick="p58MsSave(this,true)"' + dataId(c) + ' data-k="' + E(k) + '">Xoá ngày</button>' : '') + '<button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" onclick="p58MsSave(this,false)"' + dataId(c) + ' data-k="' + E(k) + '">Lưu</button></div>');
  };
  window.p58MsSave = function (el, clear) {
    var c = byId(el.getAttribute('data-id')), k = el.getAttribute('data-k'), m = PT.MS[k]; if (!c || !m) return;
    var v = clear ? '' : document.getElementById('p58m-v').value, note = (document.getElementById('p58m-n') || {}).value || '';
    if (!clear && !v) { notice('Chọn ngày'); return; }
    if (server) return call('/api/contracts58/' + encodeURIComponent(c.id) + '/milestone', 'POST', { key: k, value: v, note: note }).then(function (r) { if (r) { G.closeModal(); notice('Đã cập nhật ' + m.label.toLowerCase()); } });
    var ms = Object.assign({}, c.payMilestones || {}), was = ms[k] || ''; if (v) ms[k] = v; else delete ms[k]; c.payMilestones = ms;
    localLog(c, m.label + ': ' + (was ? fmt(was) : '—') + ' → ' + (v ? fmt(v) : '(xoá)') + (note ? ' · ' + note : ''), { kind: 'milestone', key: k }); localRecompute(c);
    G.closeModal(); save(); render(); notice('Đã cập nhật ' + m.label.toLowerCase());
  };

  // ---------- Ngày dự kiến tiền về + mức tin cậy (Sales / Account) ----------
  window.p58Exp = function (el) {
    var c = byId(el.getAttribute('data-id')), sid = el.getAttribute('data-s'); if (!c) return;
    var x = PT.stageRows(c, state.receipts || []).find(function (r) { return String(r.id) === String(sid); }); if (!x) return;
    var cur = x.expectedAuto ? '' : x.expected, conf = x.expectedAuto ? 'medium' : x.confidence, base = x.expected || today();
    var hist = list(x.s.expectedHistory).slice().reverse();
    G.modal('<div class="between"><div><span class="p58-eyebrow">NGÀY DỰ KIẾN TIỀN VỀ · ' + E(c.code || '') + '</span><h2 style="margin:4px 0">' + E(x.label) + ' · còn ' + VND(x.left) + '</h2><div class="sub">' + E(c.customer || '') + '</div></div><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<div class="p58-twodates"><div><span>Ngày đến hạn theo HĐ</span><b>' + (x.due ? fmt(x.due) : x.projected ? 'dự kiến ' + fmt(x.projected) : 'chờ mốc') + '</b><small>Không đổi khi khách hẹn muộn – dùng tính quá hạn</small></div><div><span>Ngày khách hẹn chuyển</span><input class="field" type="date" id="p58e-d" value="' + E(cur) + '"><span class="g46-quick">' + [3, 7, 14, 30].map(function (n) { return '<button type="button" class="ghost" onclick="document.getElementById(\'p58e-d\').value=\'' + PT.addDays(base < today() ? today() : base, n) + '\'">+' + n + ' ngày</button>'; }).join('') + '</span></div></div>' +
      '<div class="p58-confpick">' + PT.CONF.map(function (o) { return '<label class="c-' + o.id + '"><input type="radio" name="p58e-c" value="' + o.id + '"' + (o.id === conf ? ' checked' : '') + '><b>' + E(o.label) + '</b><small>' + E(o.hint) + ' → ' + E(o.use) + '</small></label>'; }).join('') + '</div>' +
      '<label class="g32-label full">Ghi chú (khách xác nhận qua đâu, lý do chậm…)<input class="field" id="p58e-n" value="' + E(x.expectedNote) + '"></label>' +
      (hist.length ? '<details class="p58-hist" open><summary>Lịch sử ngày hẹn (' + hist.length + ')</summary><ul>' + hist.map(function (h) { return '<li><small>' + fmtTime(h.at) + ' · ' + E(h.by || '') + '</small><span>' + (h.fromDate ? fmt(h.fromDate) : '—') + ' → <b>' + (h.toDate ? fmt(h.toDate) : '—') + '</b> · ' + E(PT.CONFL[h.toConf] || '') + (h.note ? ' · ' + E(h.note) : '') + '</span></li>'; }).join('') + '</ul></details>' : '') +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" onclick="p58ExpSave(this)"' + dataId(c) + ' data-s="' + E(sid) + '">Lưu ngày hẹn</button></div>', true);
  };
  window.p58ExpSave = function (el) {
    var c = byId(el.getAttribute('data-id')), sid = el.getAttribute('data-s'); if (!c) return;
    var d = document.getElementById('p58e-d').value, ck = document.querySelector('input[name="p58e-c"]:checked'), conf = ck ? ck.value : 'unknown', note = document.getElementById('p58e-n').value.trim();
    if (conf !== 'unknown' && !d) { notice('Nhập ngày khách hẹn chuyển tiền (hoặc chọn “Chưa xác định”)'); return; }
    if (server) return call('/api/contracts58/' + encodeURIComponent(c.id) + '/expected', 'POST', { stageId: sid, expectedDate: d, confidence: conf, note: note }).then(function (r) { if (r) { G.closeModal(); notice('Đã cập nhật ngày khách hẹn · có lưu lịch sử'); } });
    var s = list(c.schedule).find(function (y) { return String(y.id) === String(sid); }); if (!s) return;
    var from = { d: s.expectedDate || '', c: s.confidence || '' };
    if (d) s.expectedDate = d; else delete s.expectedDate; s.confidence = conf; if (note) s.expectedNote = note; else delete s.expectedNote;
    s.expectedHistory = list(s.expectedHistory).concat([{ at: new Date().toISOString(), by: me(), role: role(), fromDate: from.d, fromConf: from.c, toDate: d, toConf: conf, note: note }]).slice(-50);
    localLog(c, (s.label || 'Đợt') + ': ngày dự kiến tiền về ' + (from.d ? fmt(from.d) : '—') + ' → ' + (d ? fmt(d) : '—') + ' · tin cậy ' + PT.CONFL[conf] + (note ? ' · ' + note : ''), { kind: 'expected', stageId: s.id });
    G.closeModal(); save(); render(); notice('Đã cập nhật ngày khách hẹn');
  };
  // ---------- Ngày xuất hoá đơn của đợt (Kế toán) ----------
  window.p58Inv = function (el) {
    var c = byId(el.getAttribute('data-id')), sid = el.getAttribute('data-s'); if (!c) return;
    var s = list(c.schedule).find(function (y) { return String(y.id) === String(sid); }); if (!s) return;
    var fromR = PT.stageInvoiceDate(c, Object.assign({}, s, { invoiceDate: '' }), state.receipts || []);
    G.modal('<div class="between"><h2>Ngày xuất hoá đơn · ' + E(s.label || '') + '</h2><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<p class="p58-muted">Đợt chọn căn cứ “Ngày xuất hoá đơn”: nhập ngày hoá đơn → hệ thống cộng số ngày thanh toán theo HĐ ra ngày đến hạn.' + (fromR ? ' Phiếu thu của đợt đã có hoá đơn ngày ' + fmt(fromR) + '.' : ' Có thể nhập ở phiếu thu của đợt (bước Xuất hoá đơn).') + '</p>' +
      '<label class="g32-label">Ngày hoá đơn<input class="field" type="date" id="p58i-d" value="' + E(s.invoiceDate || '') + '"></label>' +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" onclick="p58InvSave(this)"' + dataId(c) + ' data-s="' + E(sid) + '">Lưu</button></div>');
  };
  window.p58InvSave = function (el) {
    var c = byId(el.getAttribute('data-id')), sid = el.getAttribute('data-s'), v = document.getElementById('p58i-d').value; if (!c) return;
    if (server) return call('/api/contracts58/' + encodeURIComponent(c.id) + '/invoice-date', 'POST', { stageId: sid, invoiceDate: v }).then(function (r) { if (r) { G.closeModal(); notice('Đã cập nhật ngày hoá đơn · ngày đến hạn tự tính lại'); } });
    var s = list(c.schedule).find(function (y) { return String(y.id) === String(sid); }); if (!s) return;
    var was = s.invoiceDate || ''; if (v) s.invoiceDate = v; else delete s.invoiceDate;
    localLog(c, (s.label || 'Đợt') + ': ngày xuất hoá đơn ' + (was ? fmt(was) : '—') + ' → ' + (v ? fmt(v) : '(xoá)'), { kind: 'invoice' }); localRecompute(c);
    G.closeModal(); save(); render(); notice('Đã cập nhật ngày hoá đơn');
  };

  // ---------- Phiếu thu: chọn đợt đối trừ (dùng trong v32/revenue.js) ----------
  function stageOptions(c, selected) {
    var rows = PT.stageRows(c, state.receipts || []), sug = PT.suggestStage(c, state.receipts || []), sel = selected != null && selected !== '' ? String(selected) : (sug ? String(sug.id) : '');
    return rows.map(function (x) { var open = Math.max(0, x.amount - x.covered); return '<option value="' + E(x.id) + '" data-left="' + open + '"' + (String(x.id) === sel ? ' selected' : '') + '>' + E(x.label + ' · ' + (Math.round(x.percent * 100) / 100) + '% · còn ' + VNDs(open) + (x.due ? ' · hạn ' + fmtS(x.due) : x.projected ? ' · hạn dự kiến ' + fmtS(x.projected) : ' · chờ mốc') + (sug && String(sug.id) === String(x.id) ? ' (gợi ý)' : '')) + '</option>'; }).join('');
  }
  function allocate(rid, sid) {
    var r = list(state.receipts).find(function (x) { return String(x.id) === String(rid); }); if (!r) return;
    var c = byId(r.contractId); if (!c) return;
    if (server) return G.api('/api/contracts58/receipts/' + encodeURIComponent(rid) + '/stage', { method: 'POST', body: { stageId: sid } }).then(function (x) { if (!x.ok) { notice((x.data && x.data.error) || 'Không đối trừ được'); return; } notice('Đã đối trừ ' + (r.code || '') + ' vào đợt đã chọn'); applyReturned(x.data.contract); });
    var s = list(c.schedule).find(function (y) { return String(y.id) === String(sid); }); if (!s) return;
    r.stageId = s.id; r.stepLog = list(r.stepLog).concat([{ at: new Date().toISOString(), by: me(), text: 'Đối trừ vào ' + (s.label || 'đợt') }]).slice(-30);
    localLog(c, 'Phiếu thu ' + (r.code || '') + ' đối trừ vào ' + (s.label || 'đợt'), { kind: 'allocate' }); localRecompute(c);
    save(); render(); notice('Đã đối trừ vào ' + (s.label || 'đợt'));
  }
  /** Kế toán lập phiếu thu trên máy chủ (lõi chỉ cho Admin hồ sơ lập qua đồng bộ) */
  function createReceipt(contractId, body) {
    return G.api('/api/contracts58/' + encodeURIComponent(contractId) + '/receipts', { method: 'POST', body: body }).then(function (x) {
      if (!x.ok) { notice((x.data && x.data.error) || 'Không lập được phiếu thu'); return null; }
      var r = x.data.receipt; var go = function () { G.closeModal(); drawer = { type: 'receipt', id: r.id }; render(); notice('Đã lập ' + r.code); };
      if (window.GokuSync && GokuSync.pull) GokuSync.pull().then(go, go); else go(); return r;
    });
  }

  // ---------- Trang Hợp đồng: Công nợ & lịch thu (Sales / Account cập nhật ngày hẹn nhanh) ----------
  // V5.9.1: khối công nợ theo BỘ LỌC THỜI GIAN của trang Hợp đồng (mặc định), công tắc "Mọi năm" xem toàn bộ công nợ
  var V = { mine: null, open: true, q: 'need', more: false, all: false };
  try { var sv = localStorage.getItem('goku-p58-list'); if (sv) { sv = JSON.parse(sv); V.mine = sv.mine; V.open = sv.open !== false; V.q = sv.q || 'need'; V.all = sv.all === true; } } catch (e) {}
  var keep = function () { try { localStorage.setItem('goku-p58-list', JSON.stringify({ mine: V.mine, open: V.open, q: V.q, all: V.all })); } catch (e) {} };
  function myContract(c) { return isMe(c.sales) || projectsOf(c).some(function (p) { return isMe(p.pm) || isMe(p.account); }); }
  function debtPanel() {
    var r = role(), salesLike = SALES.indexOf(r) >= 0 || ACCT.indexOf(r) >= 0;
    var mine = V.mine == null ? salesLike : V.mine;
    var CP = G.contractPeriod, byPeriod = !!CP && !V.all, plab = CP ? CP.label() : '';
    var rep = PT.debtReport(state.contracts || [], state.receipts || [], today(), { filter: function (c) { return (!mine || myContract(c)) && (!byPeriod || CP.match(c)); } });
    var outside = 0;
    if (byPeriod) { var repAll = PT.debtReport(state.contracts || [], state.receipts || [], today(), { filter: mine ? myContract : null }); outside = Math.max(0, repAll.totals.receivable - rep.totals.receivable); }
    var rows = rep.rows, need = rows.filter(function (x) { return x.status === 'overdue' || x.status === 'today' || x.status === 'soon' || (x.expected && !x.expectedAuto && x.expected < today()); });
    var sets = { need: need, overdue: rows.filter(function (x) { return x.status === 'overdue'; }), waiting: rep.waiting, unknown: rows.filter(function (x) { return x.confidence === 'unknown'; }), all: rows };
    var cur = sets[V.q] || need, T = rep.totals;
    var chip = function (k, label, n) { return '<button type="button" class="p58-fchip' + (V.q === k ? ' on' : '') + '" onclick="p58LQ(this)" data-q="' + k + '">' + E(label) + ' <b>' + n + '</b></button>'; };
    var shown = V.more ? cur : cur.slice(0, 8);
    return '<details class="card p58-panel" id="p58-panel"' + (V.open ? ' open' : '') + ' ontoggle="p58LOpen(this)"><summary><span class="p58-eyebrow">V5.8 · CÔNG NỢ & LỊCH THU</span><b>' + (mine ? 'Công nợ của tôi' : 'Công nợ trong phạm vi') + '</b>' +
      '<span class="p58-sum">' + (byPeriod && plab ? E(plab) + ' · ' : 'Mọi năm · ') + 'Phải thu <b>' + VNDs(T.receivable) + '</b> · quá hạn <b class="' + (T.overdue ? 'bad' : '') + '">' + VNDs(T.overdue) + '</b> · chờ mốc ' + T.waitingCount + ' đợt' + (outside ? ' · <span class="p58-out">ngoài kỳ còn ' + VNDs(outside) + '</span>' : '') + '</span></summary>' +
      '<div class="p58-ltools"><div class="p58-fchips">' + chip('need', 'Cần theo dõi', need.length) + chip('overdue', 'Quá hạn', sets.overdue.length) + chip('waiting', 'Chờ mốc', sets.waiting.length) + chip('unknown', 'Chưa xác định ngày về', sets.unknown.length) + chip('all', 'Tất cả', rows.length) + '</div>' +
      '<label class="p58-mine"><input type="checkbox"' + (mine ? ' checked' : '') + ' onchange="p58LMine(this.checked)"> Chỉ hợp đồng tôi phụ trách</label>' + (CP ? '<label class="p58-mine p58-allyears" title="Bỏ bộ lọc thời gian của trang – xem mọi công nợ còn lại"><input type="checkbox"' + (V.all ? ' checked' : '') + ' onchange="p58LAll(this.checked)"> Mọi năm</label>' : '') + '</div>' +
      (shown.length ? '<div class="p58-list">' + shown.map(function (x) {
        var c = byId(x.contractId) || {}, R = rights(c);
        return '<div class="p58-li s-' + E(x.status) + '"><div class="p58-li1"><a href="#" onclick="event.preventDefault();g32OpenContract&&g32OpenContract(this.getAttribute(\'data-id\'))" data-id="' + E(x.contractId) + '"><b>' + E(x.code) + '</b> · ' + E(x.customer) + '</a><small>' + E(x.label) + (x.sales ? ' · Sales ' + E(x.sales) : '') + '</small></div>' +
          '<div class="p58-li2"><span>Đến hạn HĐ <b>' + (x.due ? fmtS(x.due) : x.projected ? '<i>dự kiến ' + fmtS(x.projected) + '</i>' : '—') + '</b></span><span>Dự kiến về <b>' + (x.expected ? fmtS(x.expected) : '—') + '</b> ' + confChip(x.confidence, x.expectedAuto) + '</span></div>' +
          '<div class="p58-li3"><b>' + VNDs(x.left) + '</b>' + statusChip({ status: x.status, overdueDays: x.overdueDays, toDue: x.due ? PT.diffDays(x.due, today()) : null, statusLabel: x.statusLabel }) + '</div>' +
          (R.expected ? '<button type="button" class="p58-btn" onclick="p58Exp(this)" data-id="' + E(x.contractId) + '" data-s="' + E(x.stageId) + '">Cập nhật hẹn</button>' : '<span></span>') + '<small class="p58-desc">' + E(x.text) + '</small></div>';
      }).join('') + '</div>' + (cur.length > 8 ? '<button type="button" class="ghost p58-more" onclick="p58LMore()">' + (V.more ? 'Thu gọn' : 'Xem tất cả ' + cur.length + ' đợt') + '</button>' : '') : '<p class="p58-muted">Không có đợt nào trong nhóm này.</p>') +
      '<p class="p58-legend">' + (byPeriod ? 'Đang theo bộ lọc thời gian của trang (' + E(plab) + ', theo ngày ký) – bật “Mọi năm” để xem toàn bộ công nợ. ' : '') + 'Quá hạn tính theo ngày đến hạn HĐ (kể cả khi khách đã hẹn ngày khác). “Chưa xác định” không được tính vào dự báo tháng. BOD / Kế toán xem dashboard đầy đủ ở Tài chính → Công nợ.</p></details>';
  }
  window.p58LQ = function (el) { V.q = el.getAttribute('data-q'); V.more = false; keep(); repaintPanel(); };
  window.p58LMine = function (v) { V.mine = !!v; keep(); repaintPanel(); };
  window.p58LMore = function () { V.more = !V.more; repaintPanel(); };
  window.p58LAll = function (v) { V.all = !!v; V.more = false; keep(); repaintPanel(); };
  window.p58LOpen = function (el) { V.open = el.open; keep(); };
  function repaintPanel() { var el = document.getElementById('p58-panel'); if (el) el.outerHTML = debtPanel(); }

  // ---------- Bản offline: dữ liệu mẫu Job A / Job B ----------
  function seedDemo() {
    if (server || typeof state === 'undefined' || !Array.isArray(state.contracts) || state.pay58Demo || state.g32RealData) return false;
    if (!state.contracts.length) return false;
    state.pay58Demo = true;
    var sales = (state.contracts[0] || {}).sales || me(), now = new Date().toISOString();
    var mk = function (o) { return Object.assign({ contractType: 'contract', invoiceRequired: true, dealType: 'auto', discount: 0, refund: 0, vatRate: '8', status: 'Đang thực hiện', dealId: null, quote: '', sales: sales, link: '', note: 'Dữ liệu mẫu V5.8', createdBy: 'Dữ liệu mẫu', createdAt: now, docsComplete: true, accStep: 'official' }, o); };
    var A = mk({ id: 'hd_demo58_a', code: 'HĐ-2026-011', customer: 'Công ty CP Địa ốc Sao Việt', name: 'Job A – Tour 360 & phim dự án', grossValue: 740740741, value: 740740741, vatAmount: 59259259, total: 800000000, signDate: '2026-11-03', start: '2026-11-03',
      payMilestones: { contractDate: '2026-11-03', dnttDate: '2026-11-05', docsReceived: '2026-11-09', acceptancePlan: '2026-11-20' },
      schedule: [{ id: 1, label: 'Đợt 1 – Tạm ứng', percent: 50, amount: 400000000, basis: 'docs_received', termDays: 7, dayMode: 'calendar', condition: 'Thanh toán trong 7 ngày kể từ ngày khách nhận đủ hồ sơ', due: '' },
        { id: 2, label: 'Đợt 2 – Nghiệm thu', percent: 50, amount: 400000000, basis: 'invoice', termDays: 14, dayMode: 'calendar', condition: '14 ngày kể từ ngày xuất hoá đơn', due: '' }],
      payLog: [{ at: now, by: 'Admin hồ sơ (mẫu)', kind: 'terms', text: 'Cập nhật điều khoản thanh toán: Đợt 1 50% · ngày khách nhận đủ hồ sơ + 7 ngày | Đợt 2 50% · ngày xuất hoá đơn + 14 ngày' }] });
    var B = mk({ id: 'hd_demo58_b', code: 'HĐ-2026-012', customer: 'Tập đoàn Phúc Khang', name: 'Job B – Phim 3D & ảnh dự án', grossValue: 555555556, value: 555555556, vatAmount: 44444444, total: 600000000, signDate: '2026-10-10', start: '2026-10-10',
      payMilestones: { contractDate: '2026-10-10', docsReceived: '2026-10-12', handoverDate: '2026-10-30', acceptanceDate: '2026-11-01' },
      schedule: [{ id: 1, label: 'Đợt 1 – Tạm ứng', percent: 40, basis: 'docs_received', termDays: 7, dayMode: 'calendar', condition: '7 ngày kể từ ngày nhận đủ hồ sơ', due: '' },
        { id: 2, label: 'Đợt 2 – Nghiệm thu', percent: 60, basis: 'acceptance', termDays: 14, dayMode: 'calendar', condition: '14 ngày kể từ ngày ký biên bản nghiệm thu', due: '', expectedDate: '2026-11-25', confidence: 'medium', expectedNote: 'Khách báo chờ giải ngân, hẹn chuyển 25/11',
          expectedHistory: [{ at: now, by: sales, role: 'sales', fromDate: '', fromConf: '', toDate: '2026-11-25', toConf: 'medium', note: 'Khách báo chờ giải ngân, hẹn chuyển 25/11' }] }] });
    var C = mk({ id: 'hd_demo58_c', code: 'HĐ-2026-013', customer: 'Công ty TNHH Nam Long Land', name: 'Chụp ảnh & flycam khu mẫu', grossValue: 185185185, value: 185185185, vatAmount: 14814815, total: 200000000, signDate: '2026-09-20', start: '2026-09-20',
      payMilestones: { contractDate: '2026-09-20', dnttDate: '2026-09-22', handoverDate: '2026-10-05' },
      schedule: [{ id: 1, label: 'Thanh toán 100%', percent: 100, basis: 'handover', termDays: 7, dayMode: 'calendar', condition: '7 ngày kể từ ngày ký biên bản bàn giao', due: '', expectedDate: '2026-11-12', confidence: 'high', expectedNote: 'Kế toán khách xác nhận lịch chuyển 12/11' }] });
    [A, B, C].forEach(function (c) { if (!byId(c.id)) state.contracts.unshift(c); });
    state.receipts = Array.isArray(state.receipts) ? state.receipts : [];
    if (!state.receipts.some(function (r) { return r.id === 'pt_demo58_b1'; })) state.receipts.unshift({ id: 'pt_demo58_b1', code: 'PT-2026-011', contractId: B.id, stageId: 1, date: '2026-10-19', receivedDate: '2026-10-19', amount: 240000000, method: 'Chuyển khoản', payer: B.customer, ref: 'FT2610190001', note: 'Tạm ứng đợt 1 (mẫu)', documentType: 'Tạm ứng', step: 'issued', invoiceNo: '0000123', invoiceDate: '2026-10-16', status: 'Đã xác nhận', createdBy: 'Admin hồ sơ (mẫu)', confirmedBy: 'Kế toán Goku', createdAt: now });
    recomputeAll();
    return true;
  }

  G.pay58 = { block: block, stageOptions: stageOptions, allocate: allocate, createReceipt: createReceipt, rights: rights, rows: function (c) { return PT.stageRows(c, state.receipts || []); }, debtPanel: debtPanel, recomputeAll: recomputeAll, salesAdminLabel: SA_LABEL };

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    try {
      if (typeof state === 'undefined') return;
      if (!server && (seedDemo() | recomputeAll())) { save(); }
      if (typeof page === 'undefined' || page !== 'contracts') return;
      var main = document.querySelector('main .content'); if (!main || document.getElementById('p58-panel')) return;
      var anchor = document.getElementById('v51c-bar') || main.querySelector('.cards'); if (!anchor) return;
      var wrap = document.createElement('div'); wrap.innerHTML = debtPanel();
      anchor.parentNode.insertBefore(wrap.firstChild, anchor.nextSibling);
    } catch (e) { console.error('[p58]', e); }
  });
})();
