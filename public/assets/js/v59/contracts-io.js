/* Goku CRM V5.9 · Nhập / Xuất dữ liệu Hợp đồng (trang Hợp đồng → nút "Nhập dữ liệu" / "Xuất Excel")
   - Nhập: tệp Lark Base (.base) hoặc Excel theo MẪU NHẬP (nút tải mẫu) → XEM TRƯỚC (mới / trùng / lỗi theo từng loại, lọc năm ký,
     cảnh báo, khớp người dùng, chế độ khi trùng, tuỳ chọn ghi phiếu thu đã thu vào Sổ thu chi) → Nhập (chạy ở MÁY CHỦ, 1 giao dịch).
     Bản offline: chuyển đổi + nhập ngay trong trình duyệt (dữ liệu vào bộ nhớ trình duyệt). Kế toán chỉ xem trước.
   - Lịch sử nhập + Hoàn tác lần nhập gần nhất.
   - Xuất Excel: sheet Hợp đồng (đúng cột mẫu nhập → xuất, sửa, nhập lại), Lịch thanh toán (từng đợt: căn cứ, mốc, đến hạn HĐ, dự kiến,
     mức tin cậy, đã thu, còn lại), Phiếu thu. Số tiền dạng số. Không xuất % hoa hồng cho người không được xem.
   V5.9.1: chọn nhầm tệp (vd báo cáo) → 1 thông báo rõ ràng; tuỳ chọn "Cập nhật số liệu từ Lark" (bật sẵn khi có HĐ nhập bằng bản
     trước); bảng "Đối chiếu với Lark" (xem trước, kết quả nhập, nút trên trang, báo cáo Excel "không dùng để nhập"); xuất Excel thêm
     cột HĐ gốc / phát sinh / thu thừa / còn lại ròng / số Lark đối chiếu; xuất theo bộ lọc thời gian của trang. */
(function () {
  'use strict';
  var G = window.GOKU, root = window;
  if (!G) return;
  var LB = root.GokuLarkBase, PT = root.GokuPayTerms;
  var server = G.mode === 'server';
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var list = function (v) { return Array.isArray(v) ? v : []; };
  var VND = function (n) { return Math.round(Number(n) || 0).toLocaleString('vi-VN') + ' đ'; };
  var NUM = function (n) { return Math.round(Number(n) || 0).toLocaleString('vi-VN'); };
  var fmtD = function (s) { var v = String(s || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(0, 4) : ''; };
  var today = function () { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); };
  var role = function () { return server ? (G.user && G.user.role) : ((typeof state !== 'undefined' && state.v2Role) || 'admin'); };
  var IMPORT = ['admin', 'bod', 'project_admin'], PREVIEW = IMPORT.concat(['accountant']);
  var canPreview = function () { return PREVIEW.indexOf(role()) >= 0; };
  var canImport = function () { return IMPORT.indexOf(role()) >= 0; };
  var me = function () { return G.me ? G.me() : ((G.user && G.user.name) || 'Quản trị Goku'); };
  var KEYS = ['contracts', 'receipts', 'customers', 'contacts', 'deals'];
  var KLABEL = { contracts: 'Hợp đồng', receipts: 'Phiếu thu', customers: 'Khách hàng', contacts: 'Người liên hệ', deals: 'Cơ hội' };
  var MODE = [['skip', 'Bỏ qua', 'Bản ghi đã có trong CRM giữ nguyên (mặc định, an toàn)'], ['fill', 'Cập nhật trường còn trống', 'Chỉ điền các trường đang trống của bản ghi đã có'], ['overwrite', 'Ghi đè', 'Ghi đè các trường nhập từ tệp (giữ id, liên kết, lịch sử, mốc / hoa hồng)']];
  var WKIND = { no_sign_date: 'Chưa có ngày ký', dup_code: 'Mã HĐ trùng', empty_code: 'Thiếu mã HĐ', broken_link: 'Liên kết gãy', user_unmatched: 'Người chưa khớp tài khoản', stage_sum: 'Tổng đợt ≠ tổng HĐ', receipt_over: 'Phiếu thu vượt tổng HĐ',
    paid_mismatch: 'Đã thu lệch Lark', adjust_tax: 'Phát sinh chưa có thuế', receipt_unpaid: 'Phiếu chưa thanh toán', receipt_nocontract: 'Phiếu không gắn HĐ', receipt_amount: 'Phiếu số tiền sai', receipt_ended: 'Phiếu "Đã kết thúc"', receipt_flow: 'Luồng phiếu lệch',
    vat_mixed: 'VAT hỗn hợp', money_diff: 'Tổng tiền lệch', stage_nomatch: 'Không khớp đợt', contract_nodeal: 'HĐ không gắn cơ hội', deal_nocustomer: 'Cơ hội chưa gắn khách', customer_noname: 'Khách không tên', contact_empty: 'Liên hệ trống', excel_money: 'Thiếu số tiền', excel_date: 'Ngày sai', excel_total: 'Tổng sau VAT lệch' };
  var S = null; // trạng thái hộp thoại nhập

  function sheetLib() {
    if (root.XLSX) return Promise.resolve(root.XLSX);
    var p = typeof loadSheetJs17 === 'function' ? loadSheetJs17() : new Promise(function (res, rej) { var s = document.createElement('script'); s.src = 'assets/vendor/xlsx.full.min.js'; s.onload = res; s.onerror = function () { rej(new Error('Không tải được thư viện Excel')); }; document.head.appendChild(s); });
    return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('Hết thời gian nạp thư viện Excel')); }, 12000); })]).then(function () { if (!root.XLSX) throw new Error('Không nạp được thư viện Excel'); return root.XLSX; });
  }
  function download(X, wb, name) { X.writeFile(wb, name, { compression: true }); }
  function sheet(X, rows, money, widths) {
    var ws = X.utils.aoa_to_sheet(rows);
    rows.forEach(function (r, ri) { if (!ri) return; r.forEach(function (v, ci) { if (typeof v === 'number' && money.indexOf(ci) >= 0) { var c = ws[X.utils.encode_cell({ r: ri, c: ci })]; if (c) c.z = '#,##0'; } }); });
    ws['!cols'] = (widths || rows[0].map(function () { return 16; })).map(function (w) { return { wch: w }; });
    if (rows.length > 1) ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: rows[0].length - 1 } }) };
    return ws;
  }

  // ---------------------------------------------------------------- MẪU NHẬP
  window.c59Template = function () {
    sheetLib().then(function (X) {
      var H = LB.TPL.contracts.map(function (c) { return c[1]; }), R = LB.TPL.receipts.map(function (c) { return c[1]; });
      var ex = { code: 'Goku/QUOTE3901', quote: 'QUOTE3901', name: 'Hợp đồng Công ty ABC - Tour 360 dự án X', customer: 'Công ty ABC', taxCode: '0312345678', contactName: 'Chị Lan', contactPhone: '0901234567', sales: me(), account: '', preparer: '', signDate: '05/11/2026', status: 'Đã ký', contractType: 'Hợp đồng',
        grossValue: 200000000, discount: 0, vatRate: 8, adjust: 0, total: 216000000, stage1: 108000000, stage2: 108000000, stage3: '', stage4: '', scanLink: '', folderLink: '', acceptanceLink: '', note: 'Dòng mẫu – xoá trước khi nhập', ref: '' };
      var wb = X.utils.book_new();
      X.utils.book_append_sheet(wb, sheet(X, [H, LB.TPL.contracts.map(function (c) { return ex[c[0]]; })], [13, 14, 16, 17, 18, 19, 20, 21], H.map(function (h) { return Math.max(12, Math.min(34, h.length + 4)); })), 'Hợp đồng');
      X.utils.book_append_sheet(wb, sheet(X, [R, ['Goku/QUOTE3901', 'Đợt 1', '10/11/2026', 108000000, 'Chuyển khoản', '08/11/2026', '', 'Tạm ứng 50%', '']], [3], R.map(function () { return 18; })), 'Phiếu thu');
      var guide = [['MẪU NHẬP HỢP ĐỒNG – Goku CRM V5.9'], [''], ['Sheet "Hợp đồng": mỗi dòng 1 hợp đồng. Bắt buộc: Mã HĐ (hoặc Tên hợp đồng / Khách hàng) và Giá trị trước chiết khấu hoặc Tổng sau VAT.'],
        ['Ngày dạng dd/mm/yyyy. Số tiền là số (không ghi "đ"). VAT %: 0, 5, 8, 10 hoặc KCT. Trạng thái: Nháp, Đã ký, Đang thực hiện, Hoàn thành, Đã huỷ.'],
        ['Đợt 1…Đợt 4: số tiền từng đợt (sau VAT). Để trống → 1 đợt 100%. Tổng các đợt khác tổng HĐ → CRM giữ tỷ lệ các đợt.'],
        ['Sheet "Phiếu thu" (không bắt buộc): Mã HĐ phải có trong sheet Hợp đồng. Có ngày thanh toán → phiếu "Đã xác nhận" (ghi Sổ thu chi nếu chọn), trống → "Chờ xác nhận".'],
        ['Cột "Mã tham chiếu" do CRM điền khi XUẤT – giữ nguyên để nhập lại cập nhật đúng bản ghi. Khách hàng khớp theo MST rồi tên; người (Sales / Account) khớp tài khoản theo họ tên.'],
        ['Nhập lại cùng tệp không tạo trùng. Chọn chế độ khi trùng: Bỏ qua / Cập nhật trường còn trống / Ghi đè.']];
      var wg = X.utils.aoa_to_sheet(guide); wg['!cols'] = [{ wch: 140 }];
      X.utils.book_append_sheet(wb, wg, 'Hướng dẫn');
      download(X, wb, 'Mau_nhap_hop_dong_Goku_CRM.xlsx');
      notice('Đã tải mẫu nhập hợp đồng');
    }).catch(function (e) { notice(e.message); });
  };

  // ---------------------------------------------------------------- XUẤT EXCEL
  var CONTRACT_TYPES = { contract: 'Hợp đồng', nocontract: 'Không HĐ' };
  function shownIds() {
    var ids = [];
    document.querySelectorAll('main .content tr.clickable[onclick^="g32OpenContract"]').forEach(function (tr) { var m = /g32OpenContract\('([^']*)'\)/.exec(tr.getAttribute('onclick') || ''); if (m) ids.push(m[1]); });
    return ids;
  }
  window.c59Export = function () {
    var all = list(state.contracts), ids = shownIds(), fl = ids.length && ids.length !== all.length, CP = G.contractPeriod, plab = CP && CP.label ? CP.label() : '';
    G.modal('<div class="between"><div><span class="c59-eyebrow">XUẤT EXCEL</span><h2>Xuất danh sách hợp đồng</h2></div><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<p class="c59-muted">3 sheet: <b>Hợp đồng</b> (đúng cột mẫu nhập – sửa rồi nhập lại được), <b>Lịch thanh toán</b> (từng đợt), <b>Phiếu thu</b>. Số tiền dạng số.' + (hideCom() ? ' Không gồm % hoa hồng.' : '') + '</p>' +
      '<div class="c59-radios">' + (fl ? '<label><input type="radio" name="c59x" value="shown" checked> Theo bộ lọc hiện tại' + (plab ? ' – ' + E(plab) : '') + ' <b>(' + ids.length + ')</b></label>' : '') +
      '<label><input type="radio" name="c59x" value="all"' + (fl ? '' : ' checked') + '> Tất cả hợp đồng được xem <b>(' + all.length + ')</b></label></div>' +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" id="c59-xgo" onclick="c59ExportGo()">⇩ Xuất Excel</button></div>');
  };
  function hideCom() { var H = G.contractV51; return !!(H && H.hideCommission && H.hideCommission()); }
  window.c59ExportGo = function () {
    var el = document.querySelector('input[name="c59x"]:checked'), scope = el ? el.value : 'all', ids = shownIds();
    var set = {}; ids.forEach(function (id) { set[id] = 1; });
    var cs = list(state.contracts).filter(function (c) { return scope !== 'shown' || set[String(c.id)]; });
    var b = document.getElementById('c59-xgo'); if (b) { b.disabled = true; b.textContent = 'Đang xuất…'; }
    sheetLib().then(function (X) { exportBook(X, cs); G.closeModal(); notice('Đã xuất ' + cs.length + ' hợp đồng'); }).catch(function (e) { notice(e.message); if (b) { b.disabled = false; b.textContent = '⇩ Xuất Excel'; } });
  };
  /** Mã tham chiếu: record id Lark (nếu nhập từ Lark) hoặc crm_<id> – nhập lại khớp đúng bản ghi */
  var refOf = function (x) { return x.larkId && !/^crm_/.test(x.larkId) ? String(x.larkId) : 'crm_' + x.id; };
  function exportBook(X, cs) {
    var rs = list(state.receipts), byC = {}, cust = {}, cont = {};
    rs.forEach(function (r) { (byC[String(r.contractId)] = byC[String(r.contractId)] || []).push(r); });
    list(state.customers).forEach(function (k) { cust[String(k.id)] = k; });
    list(state.contacts).forEach(function (k) { cont[String(k.id)] = k; });
    var com = !hideCom() && cs.some(function (c) { return c.commissionRate != null; });
    var day = today();
    var lk = cs.some(function (c) { return c.larkRef; });
    // V5.9.1: tách HĐ gốc / phát sinh, thu thừa, còn lại ròng + số Lark để đối chiếu (cột thêm – nhập lại tệp này vẫn chỉ đọc cột mẫu)
    var XH = ['Giá trị HĐ gốc (sau VAT)', 'Phát sinh (sau VAT)', 'Tổng sau phát sinh', 'Thu thừa', 'Còn lại ròng'].concat(lk ? ['Lark: Giá sau VAT', 'Lark: Giá trị nghiệm thu thực tế sau VAT', 'Lark: Đã thanh toán', 'Lark: Còn lại', 'Chênh tổng (CRM − Lark)', 'Chênh còn lại (CRM − Lark)'] : []);
    var H = LB.TPL.contracts.map(function (c) { return c[1]; }).concat(['Đã thu (đã xác nhận)', 'Còn phải thu', 'Quá hạn'], com ? ['% hoa hồng Sales'] : [], XH);
    var rows = [H], sched = [['Mã HĐ', 'Khách hàng', 'Sales', 'Đợt', 'Tỷ lệ %', 'Số tiền', 'Căn cứ tính hạn', 'Ngày mốc', 'Số ngày TT', 'Đến hạn theo HĐ', 'Hạn dự kiến', 'Dự kiến tiền về', 'Mức tin cậy', 'Đã thu', 'Đang chờ xác nhận', 'Còn lại', 'Trạng thái', 'Ghi chú hẹn']];
    var rr = [LB.TPL.receipts.map(function (c) { return c[1]; }).concat(['Mã phiếu', 'Trạng thái', 'Khách hàng', 'Người nộp'])];
    cs.forEach(function (c) {
      var mine = byC[String(c.id)] || [], k = cust[String(c.customerId)] || {}, ct = cont[String(c.contactId)] || {};
      var rows58 = PT ? PT.stageRows(c, rs, day) : [];
      var paid = mine.filter(function (r) { return r.status === 'Đã xác nhận'; }).reduce(function (a, r) { return a + (Number(r.amount) || 0); }, 0);
      var od = rows58.filter(function (x) { return x.status === 'overdue'; }).reduce(function (a, x) { return a + x.left; }, 0);
      var st = list(c.schedule).map(function (s) { return Math.round((Number(c.total) || 0) * (Number(s.percent) || 0) / 100); });
      var adj = Number(c.acceptanceTotal) || 0;
      var v = { code: c.code || '', quote: c.quote || '', name: c.name || '', customer: c.customer || '', taxCode: k.taxCode || '', contactName: c.contact || ct.name || '', contactPhone: ct.phone || '', sales: c.sales || '', account: c.account || '', preparer: c.preparer || '',
        signDate: fmtD(c.signDate), status: c.status || '', contractType: CONTRACT_TYPES[c.contractType] || 'Hợp đồng', grossValue: Number(c.grossValue != null ? c.grossValue : c.value) || 0, discount: Number(c.discount) || 0,
        vatRate: c.vatRate === 'KCT' ? 'KCT' : Number(c.vatRate), adjust: adj, total: Number(c.total) || 0, stage1: st[0] || '', stage2: st[1] || '', stage3: st[2] || '', stage4: st.slice(3).reduce(function (a, x) { return a + x; }, 0) || '',
        scanLink: c.scanLink || (c.link && c.link !== c.folderLink ? c.link : ''), folderLink: c.folderLink || '', acceptanceLink: c.acceptanceLink || '', note: c.note || '', ref: refOf(c) };
      var sp = LB.split(c), net = sp.total - paid, L = c.larkRef, lAct = L ? (L.actualTotal != null ? L.actualTotal : L.total) : 0, lLeft = L ? (L.left != null ? L.left : lAct - (L.paid || 0)) : 0;
      rows.push(LB.TPL.contracts.map(function (x) { return v[x[0]]; }).concat([paid, Math.max(0, (Number(c.total) || 0) - paid), od], com ? [c.commissionRate != null ? Number(c.commissionRate) : ''] : [],
        [sp.orig, sp.adj, sp.total, Math.max(0, -net), net], lk ? (L ? [L.total, lAct, L.paid || 0, lLeft, sp.total - lAct, net - lLeft] : ['', '', '', '', '', '']) : []));
      rows58.forEach(function (x) {
        sched.push([c.code || '', c.customer || '', c.sales || '', x.label, Math.round(x.percent * 100) / 100, x.amount, x.basisLabel, fmtD(x.basisDate), x.termDays || '', fmtD(x.due), fmtD(x.projected), fmtD(x.expected), (PT.CONFL[x.confidence] || '') + (x.expectedAuto ? ' (tự khởi tạo)' : ''), x.paid, x.pending, x.left, x.statusLabel, x.expectedNote || '']);
      });
      mine.forEach(function (r) {
        var s = list(c.schedule).filter(function (y) { return String(y.id) === String(r.stageId); })[0];
        rr.push([c.code || '', s ? s.label : (r.stageLabelLark || ''), fmtD(r.status === 'Đã xác nhận' ? (r.receivedDate || r.date) : r.receivedDate), Number(r.amount) || 0, r.method || '', fmtD(r.invoiceDate), r.noInvoice ? 'x' : '', r.note || '', refOf(r), r.code || '', r.status || '', c.customer || '', r.payer || '']);
      });
    });
    var wb = X.utils.book_new();
    var mcols = [13, 14, 16, 17, 18, 19, 20, 21, 27, 28, 29]; for (var xi = H.length - XH.length; xi < H.length; xi++) mcols.push(xi);
    X.utils.book_append_sheet(wb, sheet(X, rows, mcols, H.map(function (h, i) { return i === 2 ? 40 : Math.max(11, Math.min(26, h.length + 3)); })), 'Hợp đồng');
    X.utils.book_append_sheet(wb, sheet(X, sched, [5, 13, 14, 15], [16, 26, 18, 22, 8, 14, 24, 12, 8, 14, 12, 14, 18, 14, 14, 14, 14, 30]), 'Lịch thanh toán');
    X.utils.book_append_sheet(wb, sheet(X, rr, [3], [16, 18, 14, 14, 16, 12, 10, 40, 22, 14, 14, 26, 26]), 'Phiếu thu');
    download(X, wb, 'Hop_dong_Goku_CRM_' + today() + '.xlsx');
  }

  // ---------------------------------------------------------------- V5.9.1 · ĐỐI CHIẾU VỚI LARK
  var RCOLS = [['orig', 'Giá sau VAT gốc'], ['adj', 'Phát sinh'], ['total', 'Giá trị nghiệm thu thực tế'], ['paid', 'Đã thanh toán'], ['net', 'Còn lại ròng']];
  var yl = function (y) { return y === 'none' ? 'Chưa có ngày ký' : y === 'total' ? 'Tổng cộng' : y; };
  function okChip(o) { return o.ok ? '<span class="c59-okchip">✓ Khớp 100%</span>' + (o.cross ? '<small class="c59-muted">sau khử đếm chéo</small>' : '') : '<span class="c59-badchip">Lệch</span>'; }
  function reconHtml(R, title) {
    if (!R) return '';
    if (!R.count) return '<div class="c59-recon"><div class="c59-lbl">' + E(title || 'Đối chiếu với Lark') + '</div><p class="c59-muted">Chưa có hợp đồng mang số liệu Lark để đối chiếu' + (R.missing ? ' (' + NUM(R.missing) + ' HĐ nhập bằng bản trước – nhập lại tệp .base với "Cập nhật số liệu từ Lark")' : '') + '.</p></div>';
    var cell = function (o, f, lark) { var v = lark ? o.adjLark[f] : o.crm[f], raw = lark && o.lark[f] !== o.adjLark[f] ? '<small class="c59-muted" title="Số Lark gốc (đếm chéo)">Lark ghi ' + NUM(o.lark[f]) + '</small>' : '', d = o.diff[f]; return '<td class="n">' + NUM(v) + raw + (!lark && Math.abs(d) >= 1 ? '<small class="c59-bad">chênh ' + (d > 0 ? '+' : '') + NUM(d) + '</small>' : '') + '</td>'; };
    var rowsOf = function (o, cls) { return '<tr class="c59-rl ' + (cls || '') + '"><td rowspan="2"><b>' + E(yl(o.year)) + '</b><small>' + NUM(o.n) + ' HĐ' + (o.cancelled ? ' · ' + o.cancelled + ' huỷ' : '') + '</small></td><td class="c59-src">Lark</td>' + RCOLS.map(function (c) { return cell(o, c[0], true); }).join('') + '<td rowspan="2">' + okChip(o) + '</td></tr>' +
      '<tr class="c59-rc ' + (cls || '') + '"><td class="c59-src">CRM</td>' + RCOLS.map(function (c) { return cell(o, c[0], false); }).join('') + '</tr>'; };
    var T = R.total;
    var h = '<div class="c59-recon"><div class="c59-lbl between"><span>' + E(title || 'Đối chiếu với Lark') + '</span>' + (R.ok ? '<span class="c59-okchip big">✓ Khớp 100%</span>' : '<span class="c59-badchip big">Lệch ' + NUM(R.diffCount) + ' HĐ</span>') + '</div>' +
      '<div class="c59-tblw"><table class="c59-tbl c59-rtbl"><thead><tr><th>Năm ký</th><th></th>' + RCOLS.map(function (c) { return '<th class="n">' + c[1] + '</th>'; }).join('') + '<th>Kết quả</th></tr></thead><tbody>' +
      R.years.map(function (y) { return rowsOf(y); }).join('') + rowsOf(T, 'sum') + '</tbody></table></div>';
    var notes = [];
    notes.push('Giá sau VAT gốc = "Giá sau VAT" (HĐ ban đầu); Phát sinh = "Giá trị nghiệm thu thực tế sau Thuế GTGT" − "Giá sau VAT"; Còn lại ròng = tổng sau phát sinh − đã thu (HĐ thu thừa ra số âm, như Lark). Tính cả HĐ đã huỷ như Lark.');
    if (T.cross) notes.push('<b>' + NUM(R.crossCount) + ' HĐ trùng tên</b>: Lark lọc phiếu thu theo TÊN hợp đồng nên đếm chéo – "Số tiền đã thanh toán" Lark cao hơn ' + NUM(T.crossPaid) + ' đ. CRM gắn phiếu theo đúng HĐ; từng HĐ lệch nhưng tổng nhóm khớp – không tính lỗi (số Lark đã khử đếm chéo ở dòng "Lark", số Lark ghi nhận hiện mờ bên dưới). Kiểm tra trên Lark nếu đây là 1 HĐ bị nhập 2 lần.');
    if (R.missing) notes.push(NUM(R.missing) + ' HĐ nhập từ Lark bằng bản trước chưa có số liệu đối chiếu – nhập lại tệp .base với "Cập nhật số liệu từ Lark".');
    h += '<ul class="c59-rnotes">' + notes.map(function (n) { return '<li>' + n + '</li>'; }).join('') + '</ul>';
    var ds = list(R.diffs);
    if (ds.length) h += '<details class="c59-rdiff"' + (R.diffCount ? ' open' : '') + '><summary>' + (R.diffCount ? NUM(R.diffCount) + ' HĐ lệch' : 'Không có HĐ lệch') + (R.crossCount ? ' · ' + NUM(R.crossCount) + ' HĐ lệch do Lark đếm chéo (tổng khớp)' : '') + '</summary><div class="c59-tblw"><table class="c59-tbl"><thead><tr><th>Mã HĐ</th><th>Năm</th><th class="n">Tổng CRM / Lark</th><th class="n">Đã thu CRM / Lark</th><th>Lý do</th></tr></thead><tbody>' +
      ds.slice(0, 200).map(function (d) { return '<tr class="' + (d.ok ? 'c59-xok' : '') + '"><td class="nw"><b>' + E(d.code) + '</b><small>' + E(d.customer || '') + '</small></td><td>' + E(yl(d.year)) + '</td><td class="n">' + NUM(d.crm.total) + '<small>' + NUM(d.lark.total) + '</small></td><td class="n">' + NUM(d.crm.paid) + '<small>' + NUM(d.lark.paid) + '</small></td><td><small>' + (d.ok ? '<span class="c59-okchip">lệch do Lark đếm chéo – tổng khớp</span> ' : '') + E(d.reason) + '</small></td></tr>'; }).join('') + '</tbody></table></div></details>';
    return h + '</div>';
  }
  G.contractRecon59 = reconHtml;
  function reconState() {
    var cs = list(state.contracts);
    return LB.reconcile(cs, list(state.receipts));
  }
  window.c59Recon = function () {
    var R = reconState();
    G.modal('<div class="between c59-head"><div><span class="c59-eyebrow">ĐỐI CHIẾU SỐ LIỆU</span><h2>Đối chiếu với Lark</h2></div><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<p class="c59-muted">So số liệu gốc Lark lưu trên từng hợp đồng khi nhập (chỉ đọc) với số CRM hiện tại – mọi năm, trong phạm vi anh/chị được xem.</p>' + reconHtml(R, 'Theo năm ký') +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Đóng</button><button class="btn" onclick="c59ReconExport()">⇩ Xuất báo cáo đối chiếu (Excel)</button></div>', true);
    var m = document.querySelector('#g32-modal .g32-modal'); if (m) m.classList.add('c59-modal');
  };
  /** Báo cáo đối chiếu (Excel) – CHỈ ĐỂ XEM: sheet đầu ghi rõ "KHÔNG DÙNG TỆP NÀY ĐỂ NHẬP" (bộ nhập nhận ra và từ chối) */
  window.c59ReconExport = function (R0) {
    var R = R0 && R0.years ? R0 : (S && S.step === 'done' && S.result && S.result.recon) || reconState();
    sheetLib().then(function (X) {
      var wb = X.utils.book_new();
      var g = X.utils.aoa_to_sheet([['BÁO CÁO ĐỐI CHIẾU LARK ↔ GOKU CRM – KHÔNG DÙNG TỆP NÀY ĐỂ NHẬP'], ['Tệp này chỉ để xem / đối chiếu số liệu. Muốn nhập dữ liệu: chọn tệp CRM.base xuất từ Lark Base, hoặc bấm "Tải mẫu nhập Excel" trên trang Hợp đồng → Nhập dữ liệu.'], [''],
        ['Giá sau VAT gốc = "Giá sau VAT" của Lark (HĐ ban đầu). Phát sinh = "Giá trị nghiệm thu thực tế sau Thuế GTGT" − "Giá sau VAT". Giá trị nghiệm thu thực tế = tổng HĐ sau phát sinh.'],
        ['Đã thanh toán: Lark = "Số tiền đã thanh toán"; CRM = phiếu thu "Đã xác nhận". Còn lại ròng = tổng sau phát sinh − đã thu (HĐ khách trả thừa ra số âm, như "Số tiền còn lại" của Lark).'],
        ['Lark lọc phiếu thu theo TÊN hợp đồng: các HĐ trùng tên bị đếm chéo – cột "Lark (khử đếm chéo)" dùng phiếu gắn đúng HĐ; "lệch do Lark đếm chéo – tổng khớp" không tính lỗi.'],
        ['Lập lúc ' + new Date().toLocaleString('vi-VN') + ' bởi ' + me() + ' · ' + (R.ok ? 'KẾT QUẢ: KHỚP 100%' : 'KẾT QUẢ: LỆCH ' + R.diffCount + ' HĐ')]]);
      g['!cols'] = [{ wch: 150 }]; X.utils.book_append_sheet(wb, g, 'Hướng dẫn');
      var H = ['Năm ký', 'Số HĐ', 'HĐ huỷ'], cols = [];
      RCOLS.forEach(function (c) { H.push('Lark: ' + c[1]); if (c[0] === 'paid' || c[0] === 'net') H.push('Lark (khử đếm chéo): ' + c[1]); H.push('CRM: ' + c[1]); H.push('Chênh: ' + c[1]); });
      H.push('Kết quả');
      var line = function (o) { var r = [yl(o.year), o.n, o.cancelled]; RCOLS.forEach(function (c) { r.push(o.lark[c[0]]); if (c[0] === 'paid' || c[0] === 'net') r.push(o.adjLark[c[0]]); r.push(o.crm[c[0]]); r.push(o.diff[c[0]]); }); r.push(o.ok ? 'Khớp 100%' + (o.cross ? ' (sau khử đếm chéo)' : '') : 'Lệch'); return r; };
      var rows = [H].concat(R.years.map(line), [line(R.total)]);
      for (var i = 3; i < H.length - 1; i++) cols.push(i);
      X.utils.book_append_sheet(wb, sheet(X, rows, cols, H.map(function (h, i) { return i === 0 ? 16 : Math.max(10, Math.min(24, h.length)); })), 'Đối chiếu theo năm');
      var D = [['Mã HĐ', 'Khách hàng', 'Năm ký', 'Lark: Giá sau VAT', 'CRM: Gốc', 'Lark: Nghiệm thu thực tế', 'CRM: Tổng', 'Lark: Đã thanh toán', 'CRM: Đã thu', 'Lark: Còn lại', 'CRM: Còn lại ròng', 'Kết quả', 'Lý do']].concat(list(R.diffs).map(function (d) { return [d.code, d.customer || '', yl(d.year), d.lark.orig, d.crm.orig, d.lark.total, d.crm.total, d.lark.paid, d.crm.paid, d.lark.net, d.crm.net, d.ok ? 'Lệch do Lark đếm chéo – tổng khớp' : 'Lệch', d.reason]; }));
      X.utils.book_append_sheet(wb, sheet(X, D, [3, 4, 5, 6, 7, 8, 9, 10], [18, 28, 12, 16, 16, 16, 16, 16, 16, 16, 16, 28, 90]), 'HĐ lệch');
      download(X, wb, 'Bao_cao_doi_chieu_Lark_CRM_' + today() + '.xlsx');
      notice('Đã xuất báo cáo đối chiếu (không dùng tệp này để nhập)');
    }).catch(function (e) { notice(e.message); });
  };

  // ---------------------------------------------------------------- NHẬP
  window.c59Import = function () {
    if (!canPreview()) { notice('Chỉ Admin, BOD, Sales Admin và Kế toán (xem trước) dùng được chức năng nhập.'); return; }
    S = { step: 'pick', opt: { mode: 'skip', years: null, toLedger: true, refresh: undefined }, wl: '', wk: '', more: false, people: false, history: null };
    open(); loadHistory();
  };
  function open() { var bg = G.modal(view(), true); var m = bg && bg.querySelector('.g32-modal'); if (m) m.classList.add('c59-modal'); }
  function paint() { var m = document.querySelector('#g32-modal .g32-modal.c59-modal'); if (!m) return; var y = m.scrollTop; m.innerHTML = view(); m.scrollTop = y; }
  function loadHistory() {
    if (!server) { S.history = list(state.contractImports59).slice(0, 20); paint(); return; }
    G.api('/api/contracts59/import/history').then(function (r) { if (S && r.ok) { S.history = r.data.items || []; paint(); } });
  }
  function view() {
    var h = '<div class="between c59-head"><div><span class="c59-eyebrow">NHẬP DỮ LIỆU HỢP ĐỒNG</span><h2>' + (S.step === 'done' ? 'Đã nhập xong' : 'Nhập từ Lark Base (.base) hoặc Excel') + '</h2></div><button class="ghost" onclick="c59Close()">✕</button></div>';
    if (S.step === 'pick' || S.step === 'loading') h += pickView();
    else if (S.step === 'preview') h += previewView();
    else if (S.step === 'done') h += doneView();
    if (S.step !== 'loading') h += historyView();
    return h;
  }
  window.c59Close = function () { if (S && S.busy) return; S = null; G.closeModal(); };
  function pickView() {
    return '<div class="c59-drop' + (S.step === 'loading' ? ' busy' : '') + '"><div class="c59-dropic">⇪</div>' +
      (S.step === 'loading' ? '<b>Đang đọc & phân tích ' + E(S.fileName || 'tệp') + '…</b><small>Tệp lớn có thể mất vài giây.</small>' :
        '<b>Chọn tệp</b><small>Tệp xuất Lark Base <code>.base</code> (Bảng CRM: Khách hàng, Contact, Cơ hội, Hợp đồng, Phiếu thu) hoặc Excel <code>.xlsx</code> theo mẫu nhập. Tối đa 30 MB.</small>' +
        '<label class="btn c59-file">Chọn tệp…<input type="file" accept=".base,.json,.xlsx,.xls" onchange="c59File(this)"></label>') + '</div>' +
      (S.error ? '<div class="c59-err">' + E(S.error) + '</div>' : '') + (S.wrong ? wrongView() : '') +
      '<div class="c59-row"><button class="ghost" onclick="c59Template()">⇩ Tải mẫu nhập Excel</button><span class="c59-muted">' + (canImport() ? 'Xem trước số bản ghi mới / trùng / lỗi trước khi nhập. Nhập lại cùng tệp không tạo trùng.' : 'Kế toán xem trước được, việc nhập do Sales Admin / Admin thực hiện.') + '</span></div>';
  }
  function wrongView() {
    var w = S.wrong;
    return '<div class="c59-wrong" role="alert"><div class="c59-wrongic">!</div><div><b>' + E(w.text) + '</b><small>Tệp đã chọn: ' + E(w.file || '') + (w.kind === 'report' ? ' – đây là tệp báo cáo / đối chiếu (chỉ để xem), không có các cột số tiền của mẫu nhập.' : '') + '</small>' +
      '<div class="c59-wrongact"><label class="btn c59-file">Chọn tệp khác…<input type="file" accept=".base,.json,.xlsx,.xls" onchange="c59File(this)"></label><button type="button" class="ghost" onclick="c59Template()">⇩ Tải mẫu nhập Excel</button></div></div></div>';
  }
  window.c59File = function (input) {
    var f = input && input.files && input.files[0]; if (!f) return;
    if (f.size > LB.MAX_BYTES) { S.error = 'Tệp lớn hơn 30 MB – không nhận.'; paint(); return; }
    var ext = (/\.([a-z0-9]+)$/i.exec(f.name) || [])[1] || '';
    S.fileName = f.name; S.error = ''; S.step = 'loading'; paint();
    var job = /^xlsx?$/i.test(ext) ? readExcel(f) : readBaseFile(f);
    S.wrong = null;
    job.then(function (sum) { S.sum = sum; S.step = 'preview'; S.opt.years = null; S.opt.refresh = !!sum.refresh; paint(); })
      .catch(function (e) { S.step = 'pick'; if (e && e.code === 'wrong_file') { S.wrong = { kind: e.kind, text: e.message, file: f.name }; S.error = ''; } else S.error = (e && e.message) || 'Không đọc được tệp.'; paint(); });
  };
  function readExcel(f) {
    return Promise.all([sheetLib(), f.arrayBuffer()]).then(function (a) {
      var X = a[0], wb = X.read(new Uint8Array(a[1]), { type: 'array' }), pick = function (re) { var n = wb.SheetNames.filter(function (s) { return re.test(LB.fold(s)); })[0]; return n ? X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) : []; };
      var cr = pick(/hop dong|contract/); if (!cr.length && wb.SheetNames.length) cr = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
      var b = LB.fromSheets({ contracts: cr, receipts: pick(/phieu thu|receipt/) }, { file: f.name, sheetNames: wb.SheetNames });
      if (!server) { S.bundle = LB.sanitize(b); return localPlan(); }
      return G.api('/api/contracts59/import/preview', { method: 'POST', body: Object.assign({ kind: 'bundle', bundle: b, file: f.name }, S.opt) }).then(res);
    });
  }
  function readBaseFile(f) {
    if (!server) return f.arrayBuffer().then(function (buf) { return LB.readBase(new Uint8Array(buf)); }).then(function (snap) { S.bundle = LB.sanitize(LB.convert(snap, { file: f.name })); return localPlan(); });
    return fetch('/api/contracts59/import/preview?kind=base&name=' + encodeURIComponent(f.name) + '&opt=' + encodeURIComponent(JSON.stringify(S.opt)), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: f })
      .then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); }).then(res);
  }
  function res(r) { if (!r.ok) throw new Error((r.data && r.data.error) || (r.status === 413 ? 'Tệp quá lớn (tối đa 30 MB).' : 'Lỗi máy chủ (' + r.status + ')')); if (r.data.token) S.token = r.data.token; return r.data; }
  // ---- bản offline: kế hoạch nhập trên dữ liệu trong trình duyệt
  function demoUsers() {
    var out = list(G.users).map(function (u) { return { id: u.id, name: u.name, username: u.username || u.name, role: u.role }; });
    if (!out.length && typeof V2ROLES !== 'undefined') Object.keys(V2ROLES).forEach(function (k) { out.push({ id: k, name: V2ROLES[k].name, username: V2ROLES[k].name, role: k }); });
    list(state.sales).forEach(function (n) { if (n && n !== 'Tất cả Sales' && !out.some(function (u) { return u.name === n; })) out.push({ id: n, name: n, username: n, role: 'sales' }); });
    return out;
  }
  function curData() { var o = {}; KEYS.forEach(function (k) { o[k] = list(state[k]); }); return o; }
  var legacyLocal = function () { return list(state.contracts).filter(function (c) { return c && c.larkId && c.importSource === LB.SOURCE && !c.larkRef; }).length; };
  function localPlan(final) {
    var b = S.bundle, opt = Object.assign({}, S.opt);
    if (opt.refresh === undefined) opt.refresh = b.source !== 'excel' && legacyLocal() > 0;
    var cur = curData(), p = LB.plan(b, cur, demoUsers(), Object.assign(opt, { by: me(), importId: final ? 'imp' + Date.now().toString(36) : '' }));
    if (final) return p;
    var recon = null; if (b.source !== 'excel') { try { recon = LB.reconcilePlan(b, cur, p); } catch (e) { console.error('[c59 recon]', e); } }
    return Promise.resolve({ ok: true, file: b.file, source: b.source, tables: b.tables, stats: b.stats, years: LB.yearsOf(b), counts: p.counts, totals: p.totals, filtered: p.filtered, people: p.people, matches: p.matches || [], warnings: p.warnings.slice(0, 1500), warningCount: p.warnings.length, canImport: canImport(), mode: p.mode, refresh: !!p.refresh, legacyLark: b.source === 'excel' ? 0 : legacyLocal(), recon: recon });
  }
  function replan() {
    S.busy = true; paint();
    var job = server ? G.api('/api/contracts59/import/plan', { method: 'POST', body: Object.assign({ token: S.token }, S.opt) }).then(res) : localPlan();
    job.then(function (sum) { S.sum = sum; S.busy = false; paint(); }).catch(function (e) { S.busy = false; S.error = e.message; if (/hết hạn/.test(e.message)) S.step = 'pick'; paint(); });
  }
  window.c59Mode = function (v) { if (LB.MODES.indexOf(v) < 0) return; S.opt.mode = v; replan(); };
  window.c59Ledger = function (v) { S.opt.toLedger = !!v; paint(); };
  window.c59Refresh = function (v) { S.opt.refresh = !!v; replan(); };
  window.c59Year = function (y, on) {
    var all = list(S.sum.years).map(function (x) { return x.year; }), cur = S.opt.years ? S.opt.years.slice() : all.slice();
    if (y === '*') cur = on ? all.slice() : [];
    else { cur = cur.filter(function (x) { return x !== y; }); if (on) cur.push(y); }
    if (!cur.length) { notice('Chọn ít nhất 1 năm'); paint(); return; }
    S.opt.years = cur.length === all.length ? null : cur; replan();
  };
  window.c59WL = function (el) { S.wk = el.getAttribute('data-k') || ''; S.more = false; paint(); };
  window.c59More = function () { S.more = !S.more; paint(); };
  window.c59People = function () { S.people = !S.people; paint(); };
  function yearLabel(y) { return y === 'none' ? 'Chưa có ngày ký' : y; }
  function previewView() {
    var s = S.sum, c = s.counts || {}, yrs = list(s.years), sel = S.opt.years;
    var srcLabel = s.source === 'excel' ? 'Excel theo mẫu' : 'Lark Base';
    var tables = Object.keys(s.tables || {}).map(function (k) { return E(k) + ' ' + NUM(s.tables[k]); }).join(' · ');
    var h = '<div class="c59-file1"><b>' + E(s.file || '') + '</b><span class="c59-chip">' + srcLabel + '</span>' + (tables ? '<small>' + tables + '</small>' : '') + '<button class="ghost c59-sm" onclick="c59Again()">Chọn tệp khác</button></div>';
    if (S.error) h += '<div class="c59-err">' + E(S.error) + '</div>';
    // năm ký
    h += '<div class="c59-sec"><div class="c59-lbl">Năm ký hợp đồng</div><div class="c59-years"><label class="c59-y all"><input type="checkbox"' + (!sel ? ' checked' : '') + ' onchange="c59Year(\'*\',this.checked)"> Tất cả</label>' +
      yrs.map(function (y) { var on = !sel || sel.indexOf(y.year) >= 0; return '<label class="c59-y' + (on ? ' on' : '') + '"><input type="checkbox" data-y="' + E(y.year) + '"' + (on ? ' checked' : '') + ' onchange="c59Year(this.getAttribute(\'data-y\'),this.checked)"> ' + E(yearLabel(y.year)) + ' <b>' + y.count + '</b></label>'; }).join('') + '</div></div>';
    // số lượng
    h += '<div class="c59-sec"><div class="c59-lbl">Kết quả dự kiến' + (S.busy ? ' <span class="c59-spin">đang tính…</span>' : '') + '</div><div class="c59-tblw"><table class="c59-tbl"><thead><tr><th>Loại</th><th>Trong tệp</th><th class="g">Mới</th><th>Trùng</th><th class="b">Cập nhật</th><th>Bỏ qua</th><th class="r">Lỗi</th></tr></thead><tbody>' +
      KEYS.map(function (k) { var x = c[k] || {}; return '<tr><td><b>' + KLABEL[k] + '</b></td><td>' + NUM(x.total) + '</td><td class="g">' + NUM(x.new) + '</td><td>' + NUM(x.dup) + '</td><td class="b">' + NUM(x.update) + (x.refresh ? '<small> (' + NUM(x.refresh) + ' số liệu Lark)</small>' : '') + '</td><td>' + NUM(x.skip) + '</td><td class="r">' + NUM(x.error) + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
    // theo năm
    var tt = list(s.totals);
    if (tt.length) {
      var sum = tt.reduce(function (a, t) { a.contracts += t.contracts; a.total += t.total; a.paid += t.paid; a.pending += t.pending || 0; a.left += t.left; return a; }, { contracts: 0, total: 0, paid: 0, pending: 0, left: 0 });
      h += '<div class="c59-sec"><div class="c59-lbl">Giá trị theo năm ký (sau VAT, gồm phát sinh)</div><div class="c59-tblw"><table class="c59-tbl"><thead><tr><th>Năm</th><th>HĐ</th><th>Tổng HĐ</th><th>Đã thu</th><th>Chờ thu (phiếu)</th><th>Còn lại</th></tr></thead><tbody>' +
        tt.map(function (t) { return '<tr><td><b>' + E(yearLabel(t.year)) + '</b>' + (t.cancelled ? ' <small>(' + t.cancelled + ' huỷ)</small>' : '') + '</td><td>' + t.contracts + '</td><td>' + NUM(t.total) + '</td><td class="g">' + NUM(t.paid) + '</td><td>' + NUM(t.pending) + '</td><td class="r">' + NUM(t.left) + '</td></tr>'; }).join('') +
        '<tr class="sum"><td>Cộng</td><td>' + sum.contracts + '</td><td>' + NUM(sum.total) + '</td><td class="g">' + NUM(sum.paid) + '</td><td>' + NUM(sum.pending) + '</td><td class="r">' + NUM(sum.left) + '</td></tr></tbody></table></div></div>';
    }
    // chế độ + sổ thu chi
    h += '<div class="c59-sec c59-opts"><div><div class="c59-lbl">Khi bản ghi đã có trong CRM</div>' + MODE.map(function (m) { return '<label class="c59-mode' + (S.opt.mode === m[0] ? ' on' : '') + '"><input type="radio" name="c59m" value="' + m[0] + '"' + (S.opt.mode === m[0] ? ' checked' : '') + ' onchange="c59Mode(this.value)"><span><b>' + E(m[1]) + '</b><small>' + E(m[2]) + '</small></span></label>'; }).join('') + '</div>' +
      '<div><div class="c59-lbl">Sổ thu chi (Tài chính)</div><label class="c59-mode' + (S.opt.toLedger ? ' on' : '') + '"><input type="checkbox"' + (S.opt.toLedger ? ' checked' : '') + ' onchange="c59Ledger(this.checked)"><span><b>Ghi phiếu thu đã thu vào Sổ thu chi</b><small>Phiếu có ngày thanh toán → "Đã xác nhận" → dòng Thu theo hình thức thanh toán. Ngày trước ngày số dư đầu kỳ của tài khoản quỹ: có dòng sổ nhưng KHÔNG cộng vào số dư (đã nằm trong số dư đầu kỳ). Tắt → phiếu đánh dấu "lịch sử", Tài chính bỏ qua.</small></span></label>' +
      (s.source !== 'excel' ? '<div class="c59-lbl" style="margin-top:10px">Số liệu Lark</div><label class="c59-mode' + (S.opt.refresh ? ' on' : '') + '"><input type="checkbox" id="c59-refresh"' + (S.opt.refresh ? ' checked' : '') + ' onchange="c59Refresh(this.checked)"><span><b>Cập nhật số liệu từ Lark</b><small>HĐ đã có (cùng mã Lark) được cập nhật giá trị HĐ gốc, phát sinh, tổng sau phát sinh và số liệu đối chiếu Lark – kể cả ở chế độ "Bỏ qua". Không sửa phiếu thu đã xác nhận, không thêm dòng Sổ thu chi trùng, không tạo việc / thông báo.' +
        (s.legacyLark ? ' <b class="c59-warnb">Phát hiện ' + NUM(s.legacyLark) + ' HĐ nhập từ Lark bằng bản trước (chưa có số liệu đối chiếu) – nên bật.</b>' : '') + '</small></span></label>' : '') +
      '<p class="c59-muted">Dữ liệu lịch sử: không gửi thông báo, không tạo việc hàng loạt. Đợt thanh toán chưa có căn cứ tính hạn → Sales Admin bổ sung sau (V5.8).</p></div></div>';
    if (s.recon) h += '<div class="c59-sec">' + reconHtml(s.recon, 'Đối chiếu với Lark (dữ liệu CRM sau khi nhập)') + '</div>';
    // người dùng
    var ppl = list(s.people), unm = ppl.filter(function (p) { return !p.matched; });
    h += '<div class="c59-sec"><div class="c59-lbl between">Khớp người dùng <small>' + (ppl.length - unm.length) + '/' + ppl.length + ' khớp tài khoản CRM' + (unm.length ? ' · ' + unm.length + ' giữ tên dạng văn bản' : '') + '</small><button class="ghost c59-sm" onclick="c59People()">' + (S.people ? 'Thu gọn' : 'Xem') + '</button></div>' +
      (S.people ? '<div class="c59-tblw"><table class="c59-tbl"><thead><tr><th>Họ tên trong tệp</th><th>Vai trò trong tệp</th><th>Số lần</th><th>Tài khoản CRM</th></tr></thead><tbody>' + ppl.map(function (p) { return '<tr><td>' + E(p.name) + '</td><td><small>' + E(list(p.roles).join(', ')) + '</small></td><td>' + p.count + '</td><td>' + (p.matched ? '<span class="c59-ok">✓ ' + E(p.user) + '</span>' : '<span class="c59-no">Chưa khớp</span>') + '</td></tr>'; }).join('') + '</tbody></table></div>' :
        (unm.length ? '<div class="c59-names">' + unm.slice(0, 20).map(function (p) { return '<span>' + E(p.name) + '</span>'; }).join('') + '</div>' : '')) + '</div>';
    // bản ghi khớp với dữ liệu CRM có sẵn (không tính khớp theo mã Lark của lần nhập trước)
    var mt = list(s.matches);
    if (mt.length) h += '<details class="c59-sec c59-match"><summary class="c59-lbl">Trùng với dữ liệu đang có trong CRM <small>' + mt.length + ' bản ghi – kiểm tra trước khi chọn "Ghi đè"</small></summary><div class="c59-tblw"><table class="c59-tbl"><thead><tr><th>Loại</th><th>Trong tệp</th><th>Bản ghi CRM</th><th>Khớp theo</th></tr></thead><tbody>' +
      mt.slice(0, 300).map(function (m) { return '<tr><td>' + E(KLABEL[m.key] || m.key) + '</td><td>' + E(m.file) + '</td><td>' + E(m.crm) + '</td><td>' + E(m.by) + '</td></tr>'; }).join('') + '</tbody></table></div></details>';
    // cảnh báo
    var ws = list(s.warnings), kinds = {}; ws.forEach(function (w) { kinds[w.kind] = (kinds[w.kind] || 0) + 1; });
    var shown = S.wk ? ws.filter(function (w) { return w.kind === S.wk; }) : ws.filter(function (w) { return w.level !== 'info'; }).concat(ws.filter(function (w) { return w.level === 'info'; }));
    h += '<div class="c59-sec"><div class="c59-lbl">Cảnh báo <small>' + NUM(s.warningCount || ws.length) + '</small></div><div class="c59-wk"><button type="button" class="c59-wchip' + (!S.wk ? ' on' : '') + '" data-k="" onclick="c59WL(this)">Tất cả</button>' +
      Object.keys(kinds).sort(function (a, b) { return kinds[b] - kinds[a]; }).map(function (k) { var lv = (ws.filter(function (w) { return w.kind === k; })[0] || {}).level; return '<button type="button" class="c59-wchip l-' + E(lv) + (S.wk === k ? ' on' : '') + '" data-k="' + E(k) + '" onclick="c59WL(this)">' + E(WKIND[k] || k) + ' <b>' + kinds[k] + '</b></button>'; }).join('') + '</div>' +
      '<ul class="c59-wl">' + shown.slice(0, S.more ? 600 : 40).map(function (w) { return '<li class="l-' + E(w.level) + '"><span>' + (w.level === 'error' ? 'Lỗi' : w.level === 'warn' ? 'Cần xem' : 'Thông tin') + '</span>' + E(w.text) + '</li>'; }).join('') + '</ul>' +
      (shown.length > 40 ? '<button class="ghost c59-sm" onclick="c59More()">' + (S.more ? 'Thu gọn' : 'Xem thêm ' + Math.min(600, shown.length) + ' dòng') + '</button>' : '') + '</div>';
    var n = KEYS.reduce(function (a, k) { var x = c[k] || {}; return a + (x.new || 0) + (x.update || 0); }, 0);
    h += '<div class="g32-actions c59-act"><span class="c59-muted">' + (s.canImport ? (n ? 'Sẽ ghi ' + NUM(n) + ' bản ghi (mới + cập nhật) trong 1 lần.' : 'Không có gì mới để nhập.') : 'Kế toán chỉ xem trước – nhờ Sales Admin / Admin bấm Nhập.') + '</span><button class="ghost" onclick="c59Close()">Đóng</button>' +
      (s.canImport ? '<button class="btn" id="c59-go"' + (!n || S.busy ? ' disabled' : '') + ' onclick="c59Commit()">' + (S.busy ? 'Đang xử lý…' : '⇪ Nhập ' + NUM(n) + ' bản ghi') + '</button>' : '') + '</div>';
    return h;
  }
  window.c59Again = function () { S.step = 'pick'; S.sum = null; S.token = ''; S.bundle = null; S.error = ''; paint(); };
  window.c59Commit = function () {
    if (!canImport() || S.busy) return;
    S.busy = true; S.error = ''; paint();
    var job = server ? G.api('/api/contracts59/import/commit', { method: 'POST', body: Object.assign({ token: S.token }, S.opt) }).then(res) : Promise.resolve(applyLocal());
    job.then(function (r) {
      S.busy = false; S.result = r; S.step = 'done'; paint(); loadHistory();
      if (server && window.GokuSync && window.GokuSync.pull) { try { Promise.resolve(window.GokuSync.pull()).then(function () { render(); }); } catch (e) {} } else render();
      var m = document.querySelector('#g32-modal .g32-modal'); if (!m) open();
    }).catch(function (e) { S.busy = false; S.error = e.message; paint(); });
  };
  // ---- bản offline: ghi vào dữ liệu trình duyệt + chặn luồng tự động offline (v35) sinh việc cho bản ghi nhập
  function applyLocal() {
    var p = localPlan(true), n = 0, before = {};
    KEYS.forEach(function (k) {
      var arr = list(state[k]).slice(), idx = {}; arr.forEach(function (x, i) { idx[String(x.id)] = i; });
      var fresh = [];
      p.upserts[k].forEach(function (r) { var i = idx[String(r.id)]; if (i === undefined) fresh.push(r); else arr[i] = r; n++; });
      state[k] = fresh.concat(arr);
    });
    if (PT) p.upserts.contracts.forEach(function (c) { try { PT.recompute(c, state.receipts); } catch (e) {} });
    var f = state.v35Flow;
    if (f && f.v) { p.upserts.deals.forEach(function (d) { (f.deals = f.deals || {})[d.id] = String(d.status || ''); }); p.upserts.contracts.forEach(function (c) { (f.contracts = f.contracts || {})[c.id] = String(c.status || ''); }); p.upserts.receipts.forEach(function (r) { (f.receipts = f.receipts || {})[r.id] = String(r.status || ''); }); }
    state.g32RealData = true;
    var log = { id: p.importId, at: new Date().toISOString(), by: me(), file: S.sum.file, source: S.sum.source, mode: p.mode, years: S.opt.years || [], toLedger: S.opt.toLedger, counts: p.counts, totals: p.totals, warnings: p.warnings.length, status: 'done', created: p.created, before: p.before };
    state.contractImports59 = [log].concat(list(state.contractImports59)).slice(0, 10);
    save();
    var stored = true; try { var k = G.key || 'goku-crm-v15'; localStorage.setItem(k, JSON.stringify(state)); } catch (e) { stored = false; }
    return { ok: true, importId: p.importId, counts: p.counts, totals: p.totals, warnings: p.warnings.length, written: n, offline: true, stored: stored };
  }
  function doneView() {
    var r = S.result || {}, c = r.counts || {}, L = r.ledger, N = r.ledgerNote;
    var h = '<div class="c59-done"><div class="c59-ok big">✓</div><div><b>Đã ghi ' + NUM(r.written) + ' bản ghi</b>' + (r.ms ? '<small> trong ' + (r.ms / 1000).toFixed(1) + ' giây</small>' : '') + '<div class="c59-muted">' + KEYS.map(function (k) { var x = c[k] || {}; return KLABEL[k] + ': +' + NUM(x.new) + (x.update ? ' · cập nhật ' + NUM(x.update) : ''); }).join(' · ') + '</div></div></div>';
    if (L && !L.error) h += '<div class="c59-note">Sổ thu chi: thêm <b>' + NUM(L.created) + '</b> dòng Thu từ phiếu thu đã xác nhận' + (L.updated ? ', cập nhật ' + NUM(L.updated) : '') + (L.skipped ? ', bỏ qua ' + NUM(L.skipped) + ' (không ghi sổ)' : '') + (L.noAccount ? ', ' + NUM(L.noAccount) + ' chưa có tài khoản quỹ' : '') + '.' +
      (N && N.beforeOpening && N.beforeOpening.count ? ' <b>' + NUM(N.beforeOpening.count) + '</b> dòng (' + VND(N.beforeOpening.amount) + ') có ngày TRƯỚC ngày số dư đầu kỳ của tài khoản quỹ (' + list(N.accounts).map(function (a) { return E(a.name) + ' ' + fmtD(a.openingDate); }).join(', ') + ') → hiển thị trong sổ nhưng không cộng vào số dư.' : '') + '</div>';
    if (r.offline) h += '<div class="c59-note">Bản xem thử offline: dữ liệu nằm trong bộ nhớ trình duyệt' + (r.stored ? '.' : ' – <b>vượt dung lượng lưu của trình duyệt</b>, sẽ mất khi tải lại trang.') + '</div>';
    if (r.recon) h += reconHtml(r.recon, 'Đối chiếu với Lark (dữ liệu CRM sau khi nhập)');
    else if (r.offline && S.bundle && S.bundle.source !== 'excel') { try { var ids = {}; list(S.bundle.contracts).forEach(function (x) { ids[x.larkId] = 1; }); h += reconHtml(LB.reconcile(list(state.contracts).filter(function (c) { return c && ids[c.larkId]; }), state.receipts), 'Đối chiếu với Lark (dữ liệu CRM sau khi nhập)'); } catch (e) { console.error('[c59 recon]', e); } }
    h += '<p class="c59-muted">Không gửi thông báo / tạo việc hàng loạt cho dữ liệu lịch sử. Bước tiếp: Sales Admin kiểm tra các HĐ còn công nợ và nhập căn cứ tính hạn từng đợt.</p>';
    h += '<div class="g32-actions"><button class="ghost" onclick="c59Again()">Nhập tệp khác</button>' + (r.recon || (r.offline && S.bundle && S.bundle.source !== 'excel') ? '<button class="ghost" onclick="c59ReconExport()">⇩ Báo cáo đối chiếu</button>' : '') + '<button class="btn" onclick="c59Close()">Xem hợp đồng</button></div>';
    return h;
  }
  function historyView() {
    var hs = list(S.history);
    if (!hs.length) return '';
    return '<details class="c59-hist"' + (S.step === 'pick' ? ' open' : '') + '><summary>Lịch sử nhập (' + hs.length + ')</summary><div class="c59-tblw"><table class="c59-tbl"><thead><tr><th>Thời gian</th><th>Người nhập</th><th>Tệp</th><th>Kết quả</th><th></th></tr></thead><tbody>' +
      hs.map(function (x) {
        var c = x.counts || {}, txt = KEYS.map(function (k) { var y = c[k] || {}; return (y.new || y.update) ? KLABEL[k] + ' +' + NUM(y.new) + (y.update ? '/~' + NUM(y.update) : '') : ''; }).filter(Boolean).join(' · ');
        var undo = x.status === 'done' && canImport() && (server ? x.undoable : hs.filter(function (y) { return y.status === 'done'; })[0] === x);
        return '<tr' + (x.status !== 'done' ? ' class="undone"' : '') + '><td>' + E(fmtD(x.at)) + ' ' + E(String(x.at || '').slice(11, 16)) + '</td><td>' + E(x.by || '') + '</td><td>' + E(x.file || '') + '<small> · ' + E({ skip: 'Bỏ qua', fill: 'Điền trống', overwrite: 'Ghi đè' }[x.mode] || '') + (x.toLedger === false ? ' · không ghi sổ' : '') + '</small></td><td><small>' + E(txt || '—') + '</small></td><td>' +
          (x.status !== 'done' ? '<small>Đã hoàn tác' + (x.undoneBy ? ' (' + E(x.undoneBy) + ')' : '') + '</small>' : undo ? '<button class="ghost c59-sm danger" data-id="' + E(x.id) + '" onclick="c59Undo(this)">Hoàn tác</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="c59-muted">Hoàn tác: xoá bản ghi do lần nhập tạo, khôi phục bản ghi bị ghi đè. Chỉ lần nhập gần nhất; dừng nếu bản ghi đã bị sửa sau khi nhập hoặc có chứng từ mới gắn vào.</p></details>';
  }
  window.c59Undo = function (el) {
    var id = el.getAttribute('data-id');
    if (!S.confirmUndo || S.confirmUndo !== id) { S.confirmUndo = id; el.textContent = 'Bấm lần nữa để hoàn tác'; el.classList.add('warn'); return; }
    S.confirmUndo = ''; el.disabled = true; el.textContent = 'Đang hoàn tác…';
    var job = server ? G.api('/api/contracts59/import/' + encodeURIComponent(id) + '/undo', { method: 'POST' }).then(res) : Promise.resolve(undoLocal(id));
    job.then(function (r) {
      notice('Đã hoàn tác: xoá ' + KEYS.map(function (k) { return (r.removed && r.removed[k]) || 0; }).reduce(function (a, b) { return a + b; }, 0) + ' bản ghi, khôi phục ' + KEYS.map(function (k) { return (r.restored && r.restored[k]) || 0; }).reduce(function (a, b) { return a + b; }, 0));
      if (server && window.GokuSync && window.GokuSync.pull) { try { Promise.resolve(window.GokuSync.pull()).then(function () { render(); if (S) { open(); loadHistory(); } }); } catch (e) {} }
      else { render(); if (S) { open(); loadHistory(); } }
    }).catch(function (e) { S.error = e.message; notice(e.message); loadHistory(); });
  };
  function undoLocal(id) {
    var log = list(state.contractImports59).filter(function (x) { return x.id === id; })[0];
    if (!log || log.status !== 'done') throw new Error('Không tìm thấy lần nhập.');
    var out = { removed: {}, restored: {} };
    KEYS.forEach(function (k) {
      var del = {}; list(log.created && log.created[k]).forEach(function (i) { del[String(i)] = 1; });
      var back = {}; list(log.before && log.before[k]).forEach(function (r) { back[String(r.id)] = r; });
      var n0 = list(state[k]).length;
      state[k] = list(state[k]).filter(function (x) { return !del[String(x.id)]; }).map(function (x) { return back[String(x.id)] || x; });
      out.removed[k] = n0 - state[k].length; out.restored[k] = Object.keys(back).length;
    });
    log.status = 'undone'; log.undoneBy = me(); log.created = null; log.before = null;
    save();
    return out;
  }

  // ---------------------------------------------------------------- nút trên trang Hợp đồng
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    try {
      if (typeof page === 'undefined' || page !== 'contracts' || !LB) return;
      var main = document.querySelector('main .content'); if (!main || document.getElementById('c59-tools')) return;
      var tools = main.querySelector('.hrow .tools'); if (!tools) return;
      var span = document.createElement('span'); span.id = 'c59-tools'; span.className = 'c59-tools';
      var hasLark = list(state.contracts).some(function (c) { return c && (c.larkRef || (c.larkId && c.importSource === LB.SOURCE)); });
      span.innerHTML = (canPreview() ? '<button class="ghost" type="button" onclick="c59Import()" title="Nhập hợp đồng, phiếu thu, khách hàng, cơ hội từ Lark Base (.base) hoặc Excel">⇪ Nhập dữ liệu</button>' : '') + '<button class="ghost" type="button" onclick="c59Export()" title="Xuất danh sách hợp đồng (theo bộ lọc), lịch thanh toán, phiếu thu ra Excel">⇩ Xuất Excel</button>' +
        (hasLark ? '<button class="ghost" type="button" onclick="c59Recon()" title="Đối chiếu số liệu CRM với số liệu gốc Lark theo năm">≡ Đối chiếu Lark</button>' : '');
      tools.insertBefore(span, tools.firstChild);
    } catch (e) { console.error('[c59]', e); }
  });
  G.contractIO59 = { exportBook: exportBook, refOf: refOf, reconHtml: reconHtml };
})();
