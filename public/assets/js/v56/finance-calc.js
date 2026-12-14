/* Goku CRM V5.6 · Tài chính & Tài sản nội bộ – LÕI DÙNG CHUNG (máy chủ server/finance-v56.js + bản xem thử offline)
   - Hằng số, kiểm tra dữ liệu, tính số dư / báo cáo (một lượt O(n), không lặp lồng), dự kiến tiền về từ lịch thanh toán HĐ.
   - Ánh xạ Phiếu thu đã xác nhận → dòng "Thu" trong Sổ thu chi (idempotent theo mã phiếu thu), chi hoa hồng → dòng "Chi".
   - Các thao tác ghi (OPS) chạy trên một "kho" trừu tượng S: máy chủ = bảng SQL fin_* trong 1 giao dịch (đánh số phiếu
     không trùng), bản offline = localStorage. Quyền: full (BOD) > write (Kế toán / được cấp ghi) > view (được cấp xem).
   - V5.7: Quản trị hệ thống mặc định "Chỉ xem" + quản lý phân quyền; mức theo vai trò chỉnh được; xuất Excel lưu trữ nhiều sheet
     (archiveSheets) và bộ ghi .xlsx tối giản xlsxLite (dùng khi bản offline không nạp được SheetJS). */
(function (root) {
  'use strict';

  // ------------------------------------------------------------------ hằng số
  var KINDS = { thu: 'Thu (doanh thu)', chi: 'Chi (chi phí)', nb_vao: 'Nội bộ – tiền vào', nb_ra: 'Nội bộ – tiền ra', chovay: 'Cho mượn / tạm ứng', thuhoi: 'Thu hồi cho mượn' };
  var KIND_SHORT = { thu: 'Thu', chi: 'Chi', nb_vao: 'Nội bộ vào', nb_ra: 'Nội bộ ra', chovay: 'Cho mượn', thuhoi: 'Thu hồi' };
  var SIGN = { thu: 1, chi: -1, nb_vao: 1, nb_ra: -1, chovay: -1, thuhoi: 1 };
  var ASSET_TYPES = { TSHH: 'TSCĐ hữu hình', TSVH: 'TSCĐ vô hình', CCDC: 'Công cụ dụng cụ' };
  var CODE_PREFIX = { TSHH: 'TS', TSVH: 'VH', CCDC: 'CC' };
  var ASSET_STATUS = ['Đang sử dụng', 'Trong kho', 'Đang sửa chữa', 'Hỏng', 'Mất', 'Đã thanh lý'];
  var AUDIT_STATUS = ['Có mặt', 'Sai vị trí', 'Hỏng', 'Thiếu', 'Đang sửa chữa'];
  var LIC_TYPES = ['Phần mềm / License', 'AI tool', 'Hosting / Server', 'Tên miền', 'Subscription khác'];
  var CYCLES = { thang: 'Hằng tháng', quy: 'Hằng quý', nam: 'Hằng năm', vinhvien: 'Vĩnh viễn' };
  var PST = { cho_duyet: ['Chờ duyệt', 'warn'], da_duyet: ['Đã duyệt', 'blue'], tu_choi: ['Từ chối', 'bad'], da_chi: ['Đã chi – chờ nhận hàng', 'warn'], hoan_tat: ['Hoàn tất', 'ok'] };
  var LC = { cap: ['Cấp phát', 'Đang sử dụng', 1], dieu: ['Điều chuyển', 'Đang sử dụng', 1], thu: ['Thu hồi về kho', 'Trong kho', 0], sua: ['Gửi sửa chữa', 'Đang sửa chữa', 0], xong: ['Sửa xong', null, 0], hong: ['Báo hỏng', 'Hỏng', 0], mat: ['Báo mất', 'Mất', 0], thanhly: ['Thanh lý', 'Đã thanh lý', 0] };
  var METHODS = ['Chuyển khoản', 'Tiền mặt', 'Chuyển khoản cá nhân', 'Bù trừ công nợ', 'Khác'];
  var LOCKED_SOURCES = ['receipt', 'commission'];
  var LEVEL_RANK = { view: 1, write: 2, full: 3 };
  var LEVEL_LABEL = { full: 'Toàn quyền (BOD)', write: 'Ghi sổ & quản lý (Kế toán)', view: 'Chỉ xem' };
  // V5.7: mức quyền chỉnh được cho vai trò Kế toán / Quản trị hệ thống và cho từng tài khoản ('none' = không truy cập)
  var LEVEL_OPTS = ['none', 'view', 'write', 'full'];
  var LEVEL_NAME = { none: 'Không truy cập', view: 'Chỉ xem', write: 'Ghi', full: 'Toàn quyền' };
  var ROLE_LEVEL_KEYS = ['accountant', 'admin'];
  var ROLE_LEVEL_DEFAULT = { accountant: 'write', admin: 'view' };
  var DEFAULT_CONFIG = {
    offices: ['VP Hà Nội', 'VP HCM'],
    depts: ['BOD', 'Kế toán – Tài chính', 'HR / Admin', 'Kinh doanh', 'Marketing', 'Công nghệ', 'Sản xuất'],
    thuCats: ['Cung cấp dịch vụ', 'Tài chính / Khác'],
    chiCats: ['CP hành chính – phúc lợi', 'CP đào tạo', 'CP CCDC/TSCĐ vận hành', 'CP CCDC/TSCĐ sản xuất', 'CP quảng cáo', 'CP công tác – tiếp khách quan hệ', 'CP dịch vụ mua ngoài', 'Thuế, phí, lệ phí, lãi vay', 'Chiết khấu V', 'Lương NS ngoài', 'Hoa hồng đối tác / Sales', 'Công tác phí – ăn uống – đi lại', 'CP tiếp khách dự án', 'Thuê máy móc, thiết bị SX, DV', 'Lương', 'Bảo hiểm', 'Thuế TNCN'],
    assetGroups: ['Máy tính / Laptop', 'Màn hình', 'Điện thoại / Máy tính bảng', 'Thiết bị mạng', 'Máy in / Văn phòng', 'Bàn ghế / Nội thất', 'Thiết bị quay chụp', 'Xe', 'Phần mềm'],
    alertDays: 30,
    receiptCategory: 'Cung cấp dịch vụ',
    receiptDept: 'Kinh doanh',
    commissionCategory: 'Hoa hồng đối tác / Sales',
    syncCommission: true,
    commissionAccountId: '',
    methodMap: {},
    grants: [],
    roleLevels: { accountant: 'write', admin: 'view' }
  };
  var LIST_KEYS = ['offices', 'depts', 'thuCats', 'chiCats', 'assetGroups'];

  // ------------------------------------------------------------------ tiện ích
  function fail(msg, status) { var e = new Error(msg); e.status = status || 400; return e; }
  var list = function (v) { return Array.isArray(v) ? v : []; };
  var str = function (v, n) { return String(v == null ? '' : v).trim().slice(0, n || 500); };
  var pad = function (n, w) { return String(n).padStart(w || 2, '0'); };
  function num(s) { if (typeof s === 'number') return isFinite(s) ? s : 0; var t = String(s == null ? '' : s); var neg = /^\s*-/.test(t); t = t.replace(/[^\d]/g, ''); return t ? (neg ? -1 : 1) * parseInt(t, 10) : 0; }
  function fmt(n) { n = Math.round(Number(n) || 0); var s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); return (n < 0 ? '-' : '') + s; }
  function fmtS(n) { var a = Math.abs(n); if (a >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ'; if (a >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + ' tr'; return fmt(n); }
  function fmtD(d) { d = String(d || ''); return d.length >= 10 ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; }
  function strip(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function today() { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); } // giờ Việt Nam
  function isDate(s) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false; var d = new Date(s + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === s; }
  function addDays(day, n) { var d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function addMonths(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + pad(m + 1); }
  function monthEnd(m) { var y = +m.slice(0, 4), mm = +m.slice(5, 7); return new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10); }
  function prevDay(d) { return addDays(d, -1); }
  function daysBetween(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); }
  function money(v, label, allowZero) {
    var n = typeof v === 'number' ? v : num(v);
    if (!isFinite(n) || Math.round(n) !== n) throw fail((label || 'Số tiền') + ' không hợp lệ.');
    if (n < 0 || (!allowZero && n === 0)) throw fail((label || 'Số tiền') + ' phải lớn hơn 0.');
    if (n > 1e13) throw fail((label || 'Số tiền') + ' quá lớn.');
    return n;
  }
  function needDate(v, label) { var s = str(v, 10); if (!isDate(s)) throw fail((label || 'Ngày') + ' không hợp lệ (định dạng YYYY-MM-DD).'); return s; }
  function optDate(v, label) { var s = str(v, 10); if (!s) return ''; if (!isDate(s)) throw fail((label || 'Ngày') + ' không hợp lệ.'); return s; }
  function strList(v, max) {
    var a = Array.isArray(v) ? v : String(v == null ? '' : v).split('\n'), seen = {}, out = [];
    a.forEach(function (x) { var s = str(x, 120); if (s && !seen[strip(s)]) { seen[strip(s)] = 1; out.push(s); } });
    return out.slice(0, max || 100);
  }
  function cfgOf(c) {
    c = c && typeof c === 'object' ? c : {};
    var out = {};
    Object.keys(DEFAULT_CONFIG).forEach(function (k) { out[k] = c[k] !== undefined ? c[k] : JSON.parse(JSON.stringify(DEFAULT_CONFIG[k])); });
    LIST_KEYS.forEach(function (k) { if (!Array.isArray(out[k])) out[k] = DEFAULT_CONFIG[k].slice(); });
    if (!out.methodMap || typeof out.methodMap !== 'object') out.methodMap = {};
    if (!Array.isArray(out.grants)) out.grants = [];
    var rl = out.roleLevels && typeof out.roleLevels === 'object' ? out.roleLevels : {};
    out.roleLevels = {};
    ROLE_LEVEL_KEYS.forEach(function (k) { out.roleLevels[k] = LEVEL_OPTS.indexOf(rl[k]) >= 0 ? rl[k] : ROLE_LEVEL_DEFAULT[k]; });
    out.alertDays = Math.max(1, Math.min(365, Number(out.alertDays) || 30));
    return out;
  }
  function accList(accounts) { return list(accounts).slice().sort(function (a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0) || String(a.name).localeCompare(String(b.name)); }); }
  var activeTx = function (t) { return t && t.status !== 'void'; };

  // ------------------------------------------------------------------ quyền trong modul
  /** Mức quyền: 'full' · 'write' · 'view' · null (không vào được).
      V5.7: BOD luôn 'full' (không ai hạ được). Tài khoản có cấp quyền riêng → theo mức cấp riêng (kể cả 'none').
      Còn lại theo mức của vai trò: Kế toán mặc định 'write', Quản trị hệ thống (admin) mặc định 'view' (xem + phân quyền);
      BOD / người phân quyền chỉnh được mức vai trò trong Cài đặt → Phân quyền. Vai trò khác: không truy cập. */
  function levelOf(user, cfg) {
    if (!user) return null;
    if (user.role === 'bod') return 'full';
    var c = cfgOf(cfg);
    var g = list(c.grants).filter(function (x) { return String(x.userId) === String(user.id); })[0];
    if (g) return LEVEL_RANK[g.level] ? g.level : null;
    var rl = ROLE_LEVEL_KEYS.indexOf(user.role) >= 0 ? c.roleLevels[user.role] : null;
    return rl && LEVEL_RANK[rl] ? rl : null;
  }
  function can(level, need) { return !!level && (LEVEL_RANK[level] || 0) >= (LEVEL_RANK[need] || 9); }
  /** Được quản lý phân quyền của modul: BOD / mức Toàn quyền, hoặc Quản trị hệ thống còn quyền truy cập modul */
  function canManage(user, cfg) {
    if (!user) return false;
    var lv = levelOf(user, cfg);
    return user.role === 'bod' || lv === 'full' || (user.role === 'admin' && !!lv);
  }
  /** Người phân quyền "đầy đủ" (BOD / Toàn quyền): được cấp mức Toàn quyền, chỉnh mức của Admin và tài khoản Admin */
  function privileged(user, cfg) { return !!user && (user.role === 'bod' || levelOf(user, cfg) === 'full'); }
  function countFull(users, cfg) { return list(users).filter(function (x) { return levelOf(x, cfg) === 'full'; }).length; }

  // ------------------------------------------------------------------ số dư, báo cáo (một lượt)
  /** Thống kê từng tài khoản trong kỳ [from, to]: open (dư đầu kỳ), in/out theo loại & hạng mục, close (dư cuối kỳ).
      Giao dịch trước ngày số dư đầu kỳ của tài khoản không tính (đã nằm trong số dư đầu kỳ). */
  function accountStats(accounts, txns, from, to) {
    var st = {};
    accList(accounts).forEach(function (a) { st[a.id] = { acc: a, od: a.openingDate || '0000-00-00', pre: 0, open: 0, inn: 0, out: 0, close: 0, kind: {}, cat: {}, live: true }; });
    list(txns).forEach(function (t) {
      if (!activeTx(t)) return; var s = st[t.accountId]; if (!s || t.date < s.od) return;
      var amt = Number(t.amount) || 0, sg = SIGN[t.kind] || 0;
      if (t.date < from) { s.pre += sg * amt; return; }
      if (t.date > to) return;
      if (sg > 0) s.inn += amt; else s.out += amt;
      s.kind[t.kind] = (s.kind[t.kind] || 0) + amt;
      if (t.kind === 'thu' || t.kind === 'chi') { var k = t.kind + '|' + (t.category || ''); s.cat[k] = (s.cat[k] || 0) + amt; }
    });
    Object.keys(st).forEach(function (id) {
      var s = st[id], opening = Number(s.acc.opening) || 0;
      if (s.od > to) { s.live = false; s.open = 0; s.inn = 0; s.out = 0; s.kind = {}; s.cat = {}; s.close = 0; return; }
      s.open = s.od >= from ? opening : opening + s.pre;
      s.close = s.open + s.inn - s.out;
    });
    return st;
  }
  function balances(accounts, txns, at) { var st = accountStats(accounts, txns, '0000-00-00', at || '9999-12-31'), out = {}; Object.keys(st).forEach(function (id) { out[id] = st[id].close; }); return out; }
  function periodTotals(txns, from, to) {
    var r = { thu: 0, chi: 0, nb_vao: 0, nb_ra: 0, chovay: 0, thuhoi: 0, byCat: {}, byDept: {}, count: 0 };
    list(txns).forEach(function (t) {
      if (!activeTx(t) || t.date < from || t.date > to) return; var a = Number(t.amount) || 0; r[t.kind] = (r[t.kind] || 0) + a; r.count++;
      if (t.kind === 'chi' || t.kind === 'thu') { var k = t.kind + '|' + (t.category || 'Khác'); r.byCat[k] = (r.byCat[k] || 0) + a; }
      if (t.kind === 'chi') { var d = t.dept || 'Chưa gán'; r.byDept[d] = (r.byDept[d] || 0) + a; }
    });
    r.profit = r.thu - r.chi; return r;
  }
  function loansOutstanding(txns) {
    var m = {}; list(txns).forEach(function (t) { if (activeTx(t) && (t.kind === 'chovay' || t.kind === 'thuhoi')) { var p = t.party || 'Chưa ghi tên'; m[p] = (m[p] || 0) + (t.kind === 'chovay' ? 1 : -1) * (Number(t.amount) || 0); } });
    return Object.keys(m).filter(function (k) { return m[k] !== 0; }).map(function (k) { return [k, m[k]]; });
  }
  /** Báo cáo tháng dạng "sổ vàng": mỗi cột một tài khoản. Bất biến: dư đầu + tổng tiền vào − tổng tiền ra = dư cuối. */
  function monthReport(accounts, txns, cfg, m) {
    cfg = cfgOf(cfg);
    var from = m + '-01', to = monthEnd(m), accs = accList(accounts), st = accountStats(accs, txns, from, to);
    var col = function (fn) { return accs.map(function (a) { return fn(st[a.id]); }); };
    var kind = function (k) { return col(function (s) { return s.kind[k] || 0; }); };
    var cat = function (k, c) { return col(function (s) { return s.cat[k + '|' + c] || 0; }); };
    var any = function (arr) { return arr.some(function (x) { return x; }); };
    var rows = [];
    rows.push({ l: 'Tổng tiền vào', v: col(function (s) { return s.inn; }), cls: 'sec' });
    cfg.thuCats.forEach(function (c) { rows.push({ l: c, v: cat('thu', c), cls: 'it' }); });
    var otherThu = col(function (s) { var n = 0; Object.keys(s.cat).forEach(function (k) { if (k.indexOf('thu|') === 0 && cfg.thuCats.indexOf(k.slice(4)) < 0) n += s.cat[k]; }); return n; });
    if (any(otherThu)) rows.push({ l: 'Thu khác (ngoài danh mục)', v: otherThu, cls: 'it' });
    rows.push({ l: 'Nhận chuyển nội bộ (tiền mặt / CK)', v: kind('nb_vao'), cls: 'it' });
    if (any(kind('thuhoi'))) rows.push({ l: 'Thu hồi cho mượn', v: kind('thuhoi'), cls: 'it' });
    rows.push({ l: 'Tổng tiền ra', v: col(function (s) { return s.out; }), cls: 'sec' });
    cfg.chiCats.forEach(function (c) { rows.push({ l: c, v: cat('chi', c), cls: 'it' }); });
    var otherChi = col(function (s) { var n = 0; Object.keys(s.cat).forEach(function (k) { if (k.indexOf('chi|') === 0 && cfg.chiCats.indexOf(k.slice(4)) < 0) n += s.cat[k]; }); return n; });
    if (any(otherChi)) rows.push({ l: 'Chi khác (ngoài danh mục)', v: otherChi, cls: 'it' });
    rows.push({ l: 'Nộp / chuyển nội bộ (tiền mặt / CK)', v: kind('nb_ra'), cls: 'it' });
    if (any(kind('chovay'))) rows.push({ l: 'Cho mượn / tạm ứng', v: kind('chovay'), cls: 'it' });
    var open = col(function (s) { return s.open; }), close = col(function (s) { return s.close; });
    var p = periodTotals(txns, from, to), tm = 0;
    accs.forEach(function (a, i) { if (a.type === 'TM') tm += close[i]; });
    var sum = function (arr) { return arr.reduce(function (s, x) { return s + x; }, 0); };
    return { month: m, from: from, to: to, accs: accs, open: open, close: close, rows: rows, p: p, cashClose: tm, bankClose: sum(close) - tm, totalOpen: sum(open), totalClose: sum(close), totalIn: sum(rows[0].v), totalOut: sum(rows.filter(function (r) { return r.l === 'Tổng tiền ra'; })[0].v) };
  }
  function yearReport(txns, y) {
    var months = []; for (var i = 1; i <= 12; i++) months.push(y + '-' + pad(i));
    var mp = months.map(function (m) { return periodTotals(txns, m + '-01', monthEnd(m)); });
    var qs = [0, 1, 2, 3].map(function (q) { return periodTotals(txns, months[q * 3] + '-01', monthEnd(months[q * 3 + 2])); });
    return { year: y, months: months, mp: mp, qs: qs, yr: periodTotals(txns, y + '-01-01', y + '-12-31') };
  }

  // ------------------------------------------------------------------ tiền về (phiếu thu + lịch thanh toán HĐ)
  var rDate = function (r) { var d = String(r.receivedDate || r.date || '').slice(0, 10); return isDate(d) ? d : ''; };
  /** Theo dõi tiền về. Cách tính đợt chưa thu giống server/reminders.js & contracts-v51.js: tổng phiếu thu chưa huỷ của HĐ
      lần lượt "phủ" các đợt theo thứ tự lịch thanh toán; đợt = round(c.total × % / 100) (c.total đã gồm phát sinh).
      V5.8: khi có lõi điều khoản thanh toán (opt.terms = v58/payment-terms.js của modul Hợp đồng): phiếu thu đối trừ ĐÚNG ĐỢT,
      quá hạn theo ngày đến hạn HĐ, còn DỰ KIẾN tiền về theo ngày khách hẹn + mức tin cậy: dự kiến 30/60/90 ngày & theo tháng
      chỉ tính mức Cao + Trung bình (Thấp, Chưa xác định, trễ hẹn tách riêng – không gán vào tháng hiện tại). */
  function inflow(contracts, receipts, day, opt) {
    day = day || today(); opt = opt || {};
    var T = opt.terms && typeof opt.terms.stageRows === 'function' ? opt.terms : null;
    var month = day.slice(0, 7), prevM = addMonths(month, -1), cById = {};
    list(contracts).forEach(function (c) { if (c) cById[String(c.id)] = c; });
    var conf = list(receipts).filter(function (r) { return r && r.status === 'Đã xác nhận'; });
    var monthPaid = 0, monthCount = 0, prevPaid = 0;
    conf.forEach(function (r) { var d = rDate(r), a = Number(r.amount) || 0; if (d.slice(0, 7) === month) { monthPaid += a; monthCount++; } else if (d.slice(0, 7) === prevM) prevPaid += a; });
    var pending = list(receipts).filter(function (r) { return r && r.status === 'Chờ xác nhận'; }).map(function (r) {
      var c = cById[String(r.contractId)] || {}, exp = String(r.expectedPayDate || r.date || '').slice(0, 10);
      return { id: r.id, code: r.code || '', contractId: r.contractId, contractCode: c.code || '', customer: c.customer || r.payer || '', sales: c.sales || '', amount: Number(r.amount) || 0, expected: isDate(exp) ? exp : '', step: r.step || '', method: r.method || '' };
    }).sort(function (a, b) { return String(a.expected || '9999').localeCompare(String(b.expected || '9999')); });
    var stages = [];
    list(contracts).forEach(function (c) {
      if (!c || c.status === 'Nháp' || c.status === 'Đã huỷ') return;
      var total = Number(c.total) || 0; if (!(total > 0)) return;
      if (T) {
        T.stageRows(c, receipts, day).forEach(function (x) {
          var left = x.amount - x.covered; if (left <= 1) return;
          stages.push({ contractId: c.id, contractCode: c.code || '', customer: c.customer || '', sales: c.sales || '', stageId: x.id, label: x.label, percent: x.percent, due: x.due, amount: left, days: x.due ? daysBetween(x.due, day) : null,
            expected: x.expected, confidence: x.confidence, expectedAuto: x.expectedAuto, projected: x.projected, waiting: x.status === 'waiting' });
        });
        return;
      }
      var paid = list(receipts).filter(function (r) { return r && String(r.contractId) === String(c.id) && r.status !== 'Đã huỷ'; }).reduce(function (n, r) { return n + (Number(r.amount) || 0); }, 0);
      list(c.schedule).forEach(function (s, i) {
        var amt = Math.round(total * (Number(s.percent) || 0) / 100), cov = Math.min(amt, Math.max(0, paid)); paid -= cov;
        var left = amt - cov; if (left <= 1) return;
        var due = String(s.due || '').slice(0, 10); if (!isDate(due)) due = '';
        stages.push({ contractId: c.id, contractCode: c.code || '', customer: c.customer || '', sales: c.sales || '', stageId: s.id != null ? s.id : i, label: s.label || ('Đợt ' + (i + 1)), percent: Number(s.percent) || 0, due: due, amount: left, days: due ? daysBetween(due, day) : null });
      });
    });
    var overdue = stages.filter(function (s) { return s.due && s.due < day; }).sort(function (a, b) { return a.due.localeCompare(b.due); });
    var upcoming = stages.filter(function (s) { return s.due && s.due >= day; }).sort(function (a, b) { return a.due.localeCompare(b.due); });
    var noDue = stages.filter(function (s) { return !s.due; });
    var sum = function (arr) { return arr.reduce(function (n, x) { return n + x.amount; }, 0); };
    var sureConf = function (s) { return s.expected && s.expected >= day && (s.confidence === 'high' || s.confidence === 'medium'); };
    // forecast: theo NGÀY ĐẾN HẠN HĐ (nghĩa vụ – như V5.7); forecastConf (V5.8): theo ngày khách hẹn, chỉ mức Cao + Trung bình
    var win = function (n, byConf) {
      var end = addDays(day, n);
      var st = byConf ? sum(stages.filter(function (s) { return sureConf(s) && s.expected <= end; })) : sum(upcoming.filter(function (s) { return s.due <= end; }));
      var pd = sum(pending.filter(function (p) { return !p.expected || p.expected <= end; }));
      return { total: st + pd, stages: st, pending: pd };
    };
    var monthly = [];
    for (var k = -(opt.back == null ? 5 : opt.back); k <= (opt.ahead == null ? 3 : opt.ahead); k++) {
      var m = addMonths(month, k), actual = 0, expected = 0, high = 0, medium = 0, low = 0;
      conf.forEach(function (r) { if (rDate(r).slice(0, 7) === m) actual += Number(r.amount) || 0; });
      if (m >= month && T) {
        stages.forEach(function (s) { if (!s.expected || s.expected < day || s.confidence === 'unknown' || s.expected.slice(0, 7) !== m) return; if (s.confidence === 'high') high += s.amount; else if (s.confidence === 'medium') medium += s.amount; else low += s.amount; });
        expected = high + medium;
        pending.forEach(function (p) { var pm = !p.expected || p.expected < day ? month : p.expected.slice(0, 7); if (pm === m) expected += p.amount; });
      } else if (m >= month) {
        stages.forEach(function (s) { if (!s.due) return; var sm = s.due < day ? month : s.due.slice(0, 7); if (sm === m) expected += s.amount; });
        pending.forEach(function (p) { var pm = !p.expected || p.expected < day ? month : p.expected.slice(0, 7); if (pm === m) expected += p.amount; });
      }
      monthly.push({ month: m, actual: actual, expected: expected, high: high, medium: medium, low: low });
    }
    var cf = { high: 0, medium: 0, low: 0, unknown: 0, late: 0 };
    if (T) stages.forEach(function (s) { if (s.confidence === 'unknown' || !s.expected) cf.unknown += s.amount; else if (s.expected < day) cf.late += s.amount; else cf[s.confidence] += s.amount; });
    return {
      today: day, month: month, monthPaid: monthPaid, monthCount: monthCount, prevMonthPaid: prevPaid,
      pending: { count: pending.length, total: sum(pending), list: pending },
      overdue: { count: overdue.length, total: sum(overdue), list: overdue },
      upcoming: { count: upcoming.length, total: sum(upcoming), list: upcoming.slice(0, 200) },
      noDue: { count: noDue.length, total: sum(noDue), list: noDue.slice(0, 100) },
      forecast: { d30: win(30), d60: win(60), d90: win(90) },
      forecastConf: T ? { d30: win(30, 1), d60: win(60, 1), d90: win(90, 1) } : null,
      monthly: monthly, byConfidence: T ? cf : null, v58: !!T,
      debt: T && typeof T.debtReport === 'function' ? T.debtReport(contracts, receipts, day) : null
    };
  }

  // ------------------------------------------------------------------ phiếu thu / hoa hồng → sổ thu chi
  /** Tài khoản quỹ nhận tiền theo hình thức thanh toán. 'skip' = không ghi sổ (vd Bù trừ công nợ – không phát sinh tiền). */
  function methodAccount(cfg, accounts, method) {
    cfg = cfgOf(cfg); var map = cfg.methodMap || {}, accs = accList(accounts), has = function (id) { return accs.some(function (a) { return a.id === id; }); };
    var v = map[method];
    if (v === 'skip') return 'skip';
    if (v && has(v)) return v;
    if (!v && method === 'Bù trừ công nợ' && map[method] === undefined) return 'skip';
    var d = map['*'];
    if (d === 'skip') return 'skip';
    if (method !== 'Tiền mặt' && d && has(d)) return d;
    var tm = accs.filter(function (a) { return a.type === 'TM'; })[0], nh = accs.filter(function (a) { return a.type !== 'TM'; })[0];
    if (method === 'Tiền mặt') return (tm || nh || {}).id || '';
    return (nh || tm || {}).id || '';
  }
  function receiptTxn(r, c, cfg, accounts) {
    if (!r || r.status !== 'Đã xác nhận') return null;
    // V5.9: phiếu thu lịch sử nhập từ Lark / Excel mà người nhập chọn KHÔNG ghi vào Sổ thu chi
    if (r.importedHistoric === true) return { skip: true, reason: 'Phiếu thu lịch sử (nhập dữ liệu) – chọn không ghi sổ' };
    var amount = Math.round(Number(r.amount) || 0); if (!(amount > 0)) return null;
    var date = rDate(r); if (!date) return null;
    cfg = cfgOf(cfg); c = c || {};
    var acc = methodAccount(cfg, accounts, r.method || 'Chuyển khoản');
    if (acc === 'skip') return { skip: true };
    if (!acc) return { noAccount: true };
    var stage = list(c.schedule).filter(function (s) { return String(s.id) === String(r.stageId); })[0];
    return {
      date: date, kind: 'thu', accountId: acc, category: cfg.receiptCategory || 'Cung cấp dịch vụ', amount: amount, ref: str(r.code, 40),
      party: str(c.customer || r.payer, 200), dept: cfg.receiptDept || '', contractId: c.id != null ? c.id : r.contractId, contractCode: c.code || '', sales: c.sales || '',
      receiptCode: r.code || '', method: r.method || '', desc: 'Thu tiền ' + (c.code || 'hợp đồng') + (stage ? ' – ' + (stage.label || '') : '') + (r.method ? ' (' + r.method + ')' : '')
    };
  }
  function commissionTxn(p, c, cfg, accounts) {
    if (!p) return null;
    var amount = Math.round(Number(p.amount) || 0); if (!(amount > 0)) return null;
    var date = String(p.date || '').slice(0, 10); if (!isDate(date)) return null;
    cfg = cfgOf(cfg); c = c || {};
    var acc = cfg.commissionAccountId && accList(accounts).some(function (a) { return a.id === cfg.commissionAccountId; }) ? cfg.commissionAccountId : methodAccount(cfg, accounts, 'Chuyển khoản');
    if (acc === 'skip' || !acc) return { noAccount: true };
    return { date: date, kind: 'chi', accountId: acc, category: cfg.commissionCategory || 'Hoa hồng đối tác / Sales', amount: amount, party: str(p.person, 200), dept: p.kind === 'MKT' || p.kind === 'Marketing' ? 'Marketing' : 'Kinh doanh', contractId: c.id != null ? c.id : (p.contractId || ''), contractCode: c.code || '', sales: c.sales || '', desc: 'Chi hoa hồng ' + (p.kind || '') + (c.code ? ' – ' + c.code : '') + (p.note ? ' · ' + str(p.note, 200) : '') };
  }

  // ------------------------------------------------------------------ đánh số (gọi trong giao dịch của kho)
  function maxNo(rows, field, p) { var mx = 0; list(rows).forEach(function (x) { var v = String(x[field] || ''); if (v.indexOf(p) === 0) { var n = parseInt(v.slice(p.length), 10); if (n > mx) mx = n; } }); return mx; }
  // Kho phải có: seq(tiền tố, hàm khởi tạo) – tăng nguyên tử; refExists(số phiếu, trừ id); codeExists(mã, trừ id)
  function nextRef(S, kind, date) {
    var p = ((SIGN[kind] || 1) > 0 ? 'PT' : 'PC') + date.slice(2, 4) + date.slice(5, 7) + '-';
    for (var i = 0; i < 1000; i++) {
      var ref = p + pad(S.seq(p, function () { return maxNo(S.all('txns'), 'ref', p); }), 3);
      if (!S.refExists(ref)) return ref;
    }
    throw fail('Không đánh được số phiếu.', 500);
  }
  function nextAssetCode(S, type) {
    var p = (CODE_PREFIX[type] || 'CC') + '-' + today().slice(2, 4) + '-';
    for (var i = 0; i < 1000; i++) {
      var code = p + pad(S.seq(p, function () { return maxNo(S.all('assets'), 'code', p); }), 4);
      if (!S.codeExists(code)) return code;
    }
    throw fail('Không sinh được mã tài sản.', 500);
  }
  function nextPropNo(S, date) { var p = 'DX' + date.slice(2, 4) + date.slice(5, 7) + '-'; return p + pad(S.seq(p, function () { return maxNo(S.all('proposals'), 'no', p); }), 3); }

  // ------------------------------------------------------------------ thao tác ghi (OPS)
  var nowIso = function () { return new Date().toISOString(); };
  var stamp = function (rec, u, isNew) { var t = nowIso(); rec.updatedAt = t; rec.updatedBy = u.name || ''; if (isNew) { rec.createdAt = t; rec.createdBy = u.name || ''; rec.createdById = u.id; } return rec; };
  var pushHist = function (a, u, act, note, date) { a.history = list(a.history).concat([{ at: nowIso(), by: u.name || '', act: act, note: str(note, 600), date: date || '' }]).slice(-200); };
  function getOr404(S, col, id, label) { var r = S.get(col, str(id, 80)); if (!r) throw fail('Không tìm thấy ' + label + '.', 404); return r; }
  function accountOk(S, id) { var a = S.get('accounts', str(id, 80)); if (!a) throw fail('Chọn tài khoản quỹ hợp lệ.'); return a; }
  function refTaken(S, ref, exceptId) { return !!ref && S.refExists(ref, exceptId); }
  function txnLabel(t) { return (t.ref || '') + ' ' + (KIND_SHORT[t.kind] || '') + ' ' + fmt(t.amount) + (t.category ? ' – ' + t.category : '') + (t.desc ? ' · ' + String(t.desc).slice(0, 80) : ''); }

  var OPS = {};
  function op(name, level, fn) { OPS[name] = { level: level, fn: fn }; }

  op('saveTxn', 'write', function (S, b, u) {
    var id = str(b.id, 80), old = id ? getOr404(S, 'txns', id, 'giao dịch') : null, cfg = cfgOf(S.cfg());
    if (old && old.status === 'void') throw fail('Giao dịch đã huỷ, không sửa được.');
    var t;
    if (old && LOCKED_SOURCES.indexOf(old.source) >= 0) {
      if (b.amount !== undefined && b.amount !== '' && num(b.amount) !== Number(old.amount)) throw fail('Số tiền lấy từ ' + (old.source === 'receipt' ? 'Phiếu thu ' + (old.receiptCode || '') + ' – sửa ở Phiếu thu' : 'Chi hoa hồng – sửa ở Phiếu thu & hoa hồng') + ', không sửa trực tiếp trong sổ.', 409);
      if (b.date && b.date !== old.date) throw fail('Ngày lấy từ chứng từ gốc – sửa ở Phiếu thu.', 409);
      t = Object.assign({}, old);
      if (b.accountId && b.accountId !== old.accountId) { accountOk(S, b.accountId); t.accountId = str(b.accountId, 80); t.accountLocked = true; }
      if (b.category !== undefined && str(b.category, 120) && str(b.category, 120) !== old.category) { t.category = str(b.category, 120); t.categoryLocked = true; }
      ['dept', 'office'].forEach(function (k) { if (b[k] !== undefined) t[k] = str(b[k], 120); });
      if (b.desc !== undefined) t.desc = str(b.desc, 1000);
    } else if (old && old.transferId) {
      t = Object.assign({}, old); if (b.desc !== undefined) t.desc = str(b.desc, 1000);
      if (b.amount !== undefined && num(b.amount) !== Number(old.amount)) throw fail('Lệnh chuyển nội bộ: xoá rồi ghi lại nếu cần đổi số tiền.', 409);
    } else {
      var kind = str(b.kind, 10); if (!KINDS[kind]) throw fail('Loại giao dịch không hợp lệ.');
      var date = needDate(b.date), amount = money(b.amount), acc = accountOk(S, b.accountId);
      var ref = str(b.ref, 40);
      if (!ref && old && old.ref && SIGN[old.kind] === SIGN[kind] && String(old.date).slice(0, 7) === date.slice(0, 7)) ref = old.ref;
      if (ref && refTaken(S, ref, id)) throw fail('Số phiếu ' + ref + ' đã tồn tại.', 409);
      if (!ref) ref = nextRef(S, kind, date);
      t = Object.assign({}, old || {}, {
        id: id || S.uid('tx'), date: date, kind: kind, accountId: acc.id, category: kind === 'thu' || kind === 'chi' ? str(b.category, 120) : '', amount: amount, ref: ref,
        party: str(b.party, 200), dept: str(b.dept, 120), office: str(b.office, 120), desc: str(b.desc, 1000), source: (old && old.source) || 'manual', status: 'active'
      });
    }
    stamp(t, u, !old);
    S.put('txns', t);
    S.log(u, old ? 'Sửa' : 'Tạo', 'Giao dịch', t.id, txnLabel(t));
    return { id: t.id, ref: t.ref };
  });
  op('delTxn', 'write', function (S, b, u, lv) {
    var t = getOr404(S, 'txns', b.id, 'giao dịch');
    if (LOCKED_SOURCES.indexOf(t.source) >= 0) throw fail(t.source === 'receipt' ? 'Dòng này tự ghi từ Phiếu thu ' + (t.receiptCode || '') + ' – huỷ phiếu thu để gỡ khỏi sổ.' : 'Dòng này tự ghi từ chi hoa hồng – xoá ở Phiếu thu & hoa hồng để gỡ khỏi sổ.', 409);
    if (!can(lv, 'full') && String(t.createdById) !== String(u.id)) throw fail('Kế toán chỉ xoá được giao dịch do chính mình lập; giao dịch khác cần BOD xoá.', 403);
    var ids = t.transferId ? S.all('txns').filter(function (x) { return x.transferId === t.transferId; }).map(function (x) { return x.id; }) : [t.id];
    if (t.proposalId) {
      var p = S.get('proposals', t.proposalId);
      if (p && p.status === 'hoan_tat') throw fail('Đề xuất ' + p.no + ' đã ghi nhận tài sản – không xoá phiếu chi này.', 409);
      if (p && p.status === 'da_chi') { p.status = 'da_duyet'; delete p.txnId; S.put('proposals', p); }
    }
    ids.forEach(function (i) { S.del('txns', i); });
    S.log(u, 'Xoá', t.transferId ? 'Chuyển nội bộ' : 'Giao dịch', t.id, txnLabel(t));
    return { removed: ids.length };
  });
  op('transfer', 'write', function (S, b, u) {
    var from = accountOk(S, b.from), to = accountOk(S, b.to); if (from.id === to.id) throw fail('Chọn hai tài khoản khác nhau.');
    var date = needDate(b.date), amount = money(b.amount), desc = str(b.desc, 500), tid = S.uid('tf');
    var mk = function (kind, acc, d) { var t = stamp({ id: S.uid('tx'), date: date, kind: kind, accountId: acc.id, amount: amount, desc: desc || d, transferId: tid, ref: nextRef(S, kind, date), source: 'transfer', status: 'active', category: '' }, u, true); S.put('txns', t); return t; };
    var a = mk('nb_ra', from, 'Chuyển sang ' + to.name), c = mk('nb_vao', to, 'Nhận từ ' + from.name);
    S.log(u, 'Tạo', 'Chuyển nội bộ', tid, from.name + ' → ' + to.name + ': ' + fmt(amount) + ' (' + a.ref + ' / ' + c.ref + ')');
    return { transferId: tid };
  });
  op('saveAccount', 'full', function (S, b, u) {
    var id = str(b.id, 80), old = id ? getOr404(S, 'accounts', id, 'tài khoản') : null;
    var name = str(b.name, 80); if (!name) throw fail('Nhập tên tài khoản.');
    if (S.all('accounts').some(function (a) { return a.id !== id && strip(a.name) === strip(name); })) throw fail('Đã có tài khoản tên "' + name + '".', 409);
    var opening = num(b.opening); if (Math.abs(opening) > 1e13) throw fail('Số dư đầu kỳ quá lớn.');
    var a = Object.assign({}, old || {}, { id: id || S.uid('acc'), name: name, type: b.type === 'TM' ? 'TM' : 'NH', bank: str(b.bank, 160), order: Math.round(Number(b.order) || 0), opening: opening, openingDate: optDate(b.openingDate, 'Ngày số dư đầu kỳ') || today().slice(0, 8) + '01', note: str(b.note, 300) });
    delete a.seeded; // BOD đã xem / nhập số dư thật
    stamp(a, u, !old); S.put('accounts', a);
    S.log(u, old ? 'Sửa' : 'Tạo', 'Tài khoản quỹ', a.id, name + ': đầu kỳ ' + fmt(opening) + ' ngày ' + fmtD(a.openingDate));
    return { id: a.id, resync: true };
  });
  op('delAccount', 'full', function (S, b, u) {
    var a = getOr404(S, 'accounts', b.id, 'tài khoản');
    var n = S.all('txns').filter(function (t) { return t.accountId === a.id; }).length;
    if (n) throw fail('Tài khoản "' + a.name + '" đã có ' + n + ' giao dịch – không xoá được (đổi tên hoặc để số dư 0).', 409);
    var cfg = cfgOf(S.cfg()), changed = false;
    Object.keys(cfg.methodMap).forEach(function (k) { if (cfg.methodMap[k] === a.id) { delete cfg.methodMap[k]; changed = true; } });
    if (cfg.commissionAccountId === a.id) { cfg.commissionAccountId = ''; changed = true; }
    if (changed) S.setCfg(cfg, u);
    S.del('accounts', a.id); S.log(u, 'Xoá', 'Tài khoản quỹ', a.id, a.name);
    return { ok: true };
  });
  op('saveConfig', 'full', function (S, b, u) {
    var cfg = cfgOf(S.cfg()), before = JSON.stringify(cfg), accIds = S.all('accounts').map(function (a) { return a.id; });
    LIST_KEYS.forEach(function (k) { if (b[k] !== undefined) { var l = strList(b[k]); if (!l.length && k !== 'offices') throw fail('Danh mục không được để trống.'); cfg[k] = l; } });
    if (b.alertDays !== undefined) { var d = Math.round(Number(b.alertDays)); if (!(d >= 1 && d <= 365)) throw fail('Số ngày cảnh báo từ 1 đến 365.'); cfg.alertDays = d; }
    ['receiptCategory', 'commissionCategory', 'receiptDept'].forEach(function (k) { if (b[k] !== undefined) cfg[k] = str(b[k], 120); });
    if (!cfg.receiptCategory) cfg.receiptCategory = DEFAULT_CONFIG.receiptCategory;
    if (!cfg.commissionCategory) cfg.commissionCategory = DEFAULT_CONFIG.commissionCategory;
    if (cfg.thuCats.indexOf(cfg.receiptCategory) < 0) cfg.thuCats.unshift(cfg.receiptCategory);
    if (cfg.chiCats.indexOf(cfg.commissionCategory) < 0) cfg.chiCats.push(cfg.commissionCategory);
    if (b.syncCommission !== undefined) cfg.syncCommission = !!b.syncCommission;
    if (b.commissionAccountId !== undefined) { var ca = str(b.commissionAccountId, 80); if (ca && accIds.indexOf(ca) < 0) throw fail('Tài khoản chi hoa hồng không hợp lệ.'); cfg.commissionAccountId = ca; }
    if (b.methodMap !== undefined) {
      if (!b.methodMap || typeof b.methodMap !== 'object') throw fail('Ánh xạ hình thức thanh toán không hợp lệ.');
      var mm = {};
      Object.keys(b.methodMap).slice(0, 30).forEach(function (k) { var key = str(k, 60), v = str(b.methodMap[k], 80); if (!key || !v) return; if (v !== 'skip' && accIds.indexOf(v) < 0) throw fail('Tài khoản cho hình thức "' + key + '" không hợp lệ.'); mm[key] = v; });
      cfg.methodMap = mm;
    }
    var after = JSON.stringify(cfg);
    if (after !== before) { S.setCfg(cfg, u); S.log(u, 'Sửa', 'Cài đặt', 'config', 'Cập nhật danh mục / ánh xạ phiếu thu'); }
    return { resync: true };
  });
  // ---- phân quyền (V5.7): BOD + Quản trị hệ thống quản lý; luôn còn BOD toàn quyền
  var lvName = function (l) { return LEVEL_NAME[l] || l; };
  function needManage(S, u) {
    var cfg = cfgOf(S.cfg());
    if (!canManage(u, cfg)) throw fail('Chỉ Ban giám đốc (BOD) hoặc Quản trị hệ thống được phân quyền modul Tài chính & Tài sản.', 403);
    return { cfg: cfg, priv: privileged(u, cfg) };
  }
  function keepFull(users, before, after) {
    // không để modul mất người toàn quyền (BOD luôn toàn quyền nên chỉ chạm tới khi không còn tài khoản BOD nào)
    if (countFull(users, before) > 0 && countFull(users, after) === 0) throw fail('Phải luôn còn ít nhất một tài khoản Toàn quyền (BOD) trong modul.', 409);
  }
  op('setGrants', 'view', function (S, b, u, lv, ctx) {
    var M = needManage(S, u), cfg = M.cfg, users = list(ctx && ctx.users), byId = {};
    users.forEach(function (x) { byId[String(x.id)] = x; });
    var oldBy = {}; cfg.grants.forEach(function (g) { oldBy[String(g.userId)] = g; });
    // Admin (không Toàn quyền) không đụng được mục cấp riêng của tài khoản Admin / mức Toàn quyền do BOD cấp
    var locked = function (g, usr) { return !M.priv && (((usr || byId[String(g.userId)] || {}).role || g.role) === 'admin' || g.level === 'full'); };
    var out = [], seen = {};
    list(b.grants).slice(0, 200).forEach(function (g) {
      var id = String(g && g.userId || ''), usr = byId[id];
      if (!usr) throw fail('Tài khoản không tồn tại hoặc đã khoá.');
      if (usr.role === 'bod') throw fail('Ban giám đốc (BOD) luôn có Toàn quyền – không cấp / hạ quyền riêng được.');
      if (seen[id]) return; seen[id] = 1;
      var level = LEVEL_OPTS.indexOf(g.level) >= 0 ? g.level : 'view';
      var old = oldBy[id];
      if (!M.priv) {
        if (old && locked(old, usr)) { if (old.level !== level) throw fail('Chỉ BOD được đổi quyền của ' + (usr.name || 'tài khoản này') + '.', 403); out.push(old); return; }
        if (usr.role === 'admin') throw fail('Chỉ BOD được cấp quyền riêng cho tài khoản Quản trị hệ thống.', 403);
        if (level === 'full') throw fail('Chỉ BOD được cấp mức Toàn quyền.', 403);
      }
      out.push({ userId: usr.id, name: usr.name || '', username: usr.username || '', role: usr.role || '', level: level, by: old && old.level === level ? old.by : (u.name || ''), at: old && old.level === level ? old.at : nowIso() });
    });
    if (!M.priv) cfg.grants.forEach(function (g) { if (locked(g) && !seen[String(g.userId)]) throw fail('Chỉ BOD được thu hồi quyền của ' + (g.name || 'tài khoản này') + '.', 403); });
    var desc = function (l) { return l.map(function (x) { return x.name + ' (' + lvName(x.level).toLowerCase() + ')'; }).sort().join(', ') || 'không ai'; };
    var was = desc(cfg.grants), now = desc(out);
    var next = Object.assign({}, cfg, { grants: out });
    keepFull(users, cfg, next);
    S.setCfg(next, u);
    if (was !== now) S.log(u, 'Phân quyền', 'Quyền truy cập', 'grants', 'Cấp quyền riêng: ' + was + ' → ' + now);
    return { grants: out };
  });
  op('setRoleLevels', 'view', function (S, b, u, lv, ctx) {
    var M = needManage(S, u), cfg = M.cfg, want = (b && b.roleLevels) || {}, rl = Object.assign({}, cfg.roleLevels), changes = [];
    if (want.bod !== undefined && want.bod !== 'full') throw fail('Ban giám đốc (BOD) luôn Toàn quyền – không hạ được.', 400);
    var RN = { accountant: 'Kế toán', admin: 'Quản trị hệ thống' };
    ROLE_LEVEL_KEYS.forEach(function (k) {
      if (want[k] === undefined || want[k] === rl[k]) return;
      if (LEVEL_OPTS.indexOf(want[k]) < 0) throw fail('Mức quyền không hợp lệ.');
      if (!M.priv && k === 'admin') throw fail('Chỉ BOD được đổi mức quyền mặc định của Quản trị hệ thống.', 403);
      if (!M.priv && want[k] === 'full') throw fail('Chỉ BOD được cấp mức Toàn quyền.', 403);
      changes.push(RN[k] + ': ' + lvName(rl[k]) + ' → ' + lvName(want[k])); rl[k] = want[k];
    });
    if (!changes.length) return { roleLevels: rl };
    var next = Object.assign({}, cfg, { roleLevels: rl });
    keepFull(list(ctx && ctx.users), cfg, next);
    S.setCfg(next, u);
    S.log(u, 'Phân quyền', 'Quyền truy cập', 'roles', 'Mức quyền theo vai trò – ' + changes.join('; '));
    return { roleLevels: rl };
  });
  /** Ghi lịch sử khi xuất Excel (ai có quyền xem đều xuất được) */
  op('logExport', 'view', function (S, b, u) {
    S.log(u, 'Xuất Excel', str(b.entity, 60) || 'Báo cáo', str(b.file, 120), str(b.summary, 600) || str(b.file, 120));
    return { ok: true };
  });

  // ---- đề xuất chi & mua sắm
  var propTotal = function (p) { return list(p.items).reduce(function (s, i) { return s + (Number(i.qty) || 0) * (Number(i.price) || 0) * (1 + (Number(i.vat) || 0) / 100); }, 0); };
  function cleanItems(items) {
    var out = list(items).slice(0, 200).map(function (i, k) {
      var name = str(i && i.name, 200); if (!name) return null;
      var kind = ASSET_TYPES[i.kind] || i.kind === 'CP' ? i.kind : 'CCDC';
      var qty = Math.round(Number(i.qty) || 1); if (!(qty >= 1 && qty <= 1000)) throw fail('Dòng ' + (k + 1) + ': số lượng từ 1 đến 1000.');
      var price = money(i.price || 0, 'Đơn giá dòng ' + (k + 1), true), vat = Number(i.vat == null || i.vat === '' ? 10 : i.vat);
      if (!(vat >= 0 && vat <= 100)) throw fail('Dòng ' + (k + 1) + ': VAT từ 0 đến 100%.');
      return { name: name, kind: kind, group: str(i.group, 120), qty: qty, price: price, vat: vat, dept: str(i.dept, 120), office: str(i.office, 120), users: str(i.users, 500) };
    }).filter(Boolean);
    if (!out.length) throw fail('Thêm ít nhất một mặt hàng.');
    return out;
  }
  op('saveProposal', 'write', function (S, b, u, lv) {
    var id = str(b.id, 80), old = id ? getOr404(S, 'proposals', id, 'đề xuất') : null;
    if (old && ['cho_duyet', 'da_duyet', 'tu_choi'].indexOf(old.status) < 0) throw fail('Đề xuất đã chi – không sửa được.', 409);
    var items = cleanItems(b.items), date = needDate(b.date || today());
    var p = Object.assign({}, old || { status: 'cho_duyet' }, { id: id || S.uid('dx'), title: str(b.title, 300) || items[0].name, date: date, requester: str(b.requester, 120), dept: str(b.dept, 120), office: str(b.office, 120), note: str(b.note, 2000), items: items });
    if (!old) p.no = nextPropNo(S, date);
    if (old && old.status !== 'cho_duyet' && !can(lv, 'full')) { p.status = 'cho_duyet'; p.log = list(p.log).concat([{ at: nowIso(), by: u.name, text: 'Sửa sau khi ' + PST[old.status][0].toLowerCase() + ' → chờ BOD duyệt lại' }]); }
    stamp(p, u, !old); S.put('proposals', p);
    S.log(u, old ? 'Sửa' : 'Tạo', 'Đề xuất chi', p.id, p.no + ' – ' + p.title + ' (' + fmt(propTotal(p)) + ')');
    return { id: p.id, no: p.no };
  });
  op('decideProposal', 'full', function (S, b, u) {
    var p = getOr404(S, 'proposals', b.id, 'đề xuất'); if (p.status !== 'cho_duyet') throw fail('Chỉ duyệt / từ chối đề xuất đang chờ duyệt.', 409);
    var ok = b.decision === 'approve'; p.status = ok ? 'da_duyet' : 'tu_choi'; p.decidedBy = u.name; p.decidedAt = nowIso(); p.decisionNote = str(b.note, 500);
    p.log = list(p.log).concat([{ at: nowIso(), by: u.name, text: (ok ? 'Duyệt' : 'Từ chối') + (p.decisionNote ? ': ' + p.decisionNote : '') }]);
    stamp(p, u, false); S.put('proposals', p); S.log(u, ok ? 'Duyệt' : 'Từ chối', 'Đề xuất chi', p.id, p.no + ' – ' + p.title);
    return { status: p.status };
  });
  op('payProposal', 'write', function (S, b, u) {
    var p = getOr404(S, 'proposals', b.id, 'đề xuất'); if (p.status !== 'da_duyet') throw fail('Chỉ lập phiếu chi cho đề xuất đã được BOD duyệt.', 409);
    var date = needDate(b.date || today()), amount = money(b.amount), acc = accountOk(S, b.accountId);
    var t = stamp({ id: S.uid('tx'), date: date, kind: 'chi', accountId: acc.id, category: str(b.category, 120) || 'CP CCDC/TSCĐ vận hành', amount: amount, party: str(b.supplier, 200), dept: p.dept || '', office: p.office || '', desc: p.no + ' – ' + p.title, ref: nextRef(S, 'chi', date), proposalId: p.id, source: 'proposal', status: 'active' }, u, true);
    S.put('txns', t);
    var hasAsset = list(p.items).some(function (i) { return i.kind !== 'CP'; });
    p.status = hasAsset ? 'da_chi' : 'hoan_tat'; p.txnId = t.id; p.paidAt = nowIso(); p.supplier = str(b.supplier, 200); p.invoiceNo = str(b.invoiceNo, 80);
    stamp(p, u, false); S.put('proposals', p);
    S.log(u, 'Lập phiếu chi', 'Đề xuất chi', p.id, p.no + ': ' + t.ref + ' ' + fmt(amount));
    return { txnId: t.id, ref: t.ref, status: p.status };
  });
  op('receiveProposal', 'write', function (S, b, u) {
    var p = getOr404(S, 'proposals', b.id, 'đề xuất'); if (p.status !== 'da_chi') throw fail('Đề xuất chưa lập phiếu chi hoặc đã ghi nhận.', 409);
    var tx = p.txnId ? S.get('txns', p.txnId) : null, ids = [], codes = [];
    list(p.items).filter(function (i) { return i.kind !== 'CP'; }).forEach(function (it) {
      var users = String(it.users || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean), q = Number(it.qty) || 1;
      for (var k = 0; k < q; k++) {
        var usr = users.length === q ? users[k] : (users.length === 1 ? users[0] : (users[k] || ''));
        var price = Number(it.price) || 0, vat = Math.round(price * (Number(it.vat) || 0) / 100);
        var a = { id: S.uid('ts'), code: nextAssetCode(S, it.kind), name: it.name, type: it.kind, group: it.group || '', dept: it.dept || p.dept || '', office: it.office || p.office || '', user: usr, location: '', status: usr ? 'Đang sử dụng' : 'Trong kho', purchaseDate: (tx && tx.date) || today(), proposalId: p.id, proposalNo: p.no, docs: [p.invoiceNo, tx && tx.ref].filter(Boolean).join(' · '), price: price, vat: vat, total: price + vat, supplier: p.supplier || '', invoiceNo: p.invoiceNo || '', depMonths: it.kind === 'CCDC' ? 24 : 36 };
        pushHist(a, u, 'Ghi nhận', 'Từ đề xuất ' + p.no + (usr ? ', cấp cho ' + usr : ''));
        stamp(a, u, true); S.put('assets', a); ids.push(a.id); codes.push(a.code);
      }
    });
    p.status = 'hoan_tat'; p.assetIds = ids; p.receivedAt = nowIso(); stamp(p, u, false); S.put('proposals', p);
    S.log(u, 'Ghi nhận tài sản', 'Đề xuất chi', p.id, p.no + ': ' + ids.length + ' tài sản' + (codes.length ? ' (' + codes[0] + (codes.length > 1 ? ' … ' + codes[codes.length - 1] : '') + ')' : ''));
    return { assetIds: ids, codes: codes };
  });
  op('delProposal', 'full', function (S, b, u) {
    var p = getOr404(S, 'proposals', b.id, 'đề xuất'); if (['da_chi', 'hoan_tat'].indexOf(p.status) >= 0) throw fail('Đề xuất đã chi – không xoá được.', 409);
    S.del('proposals', p.id); S.log(u, 'Xoá', 'Đề xuất chi', p.id, p.no + ' – ' + p.title); return { ok: true };
  });

  // ---- tài sản
  var ASSET_TEXT = ['name', 'group', 'model', 'serial', 'office', 'dept', 'user', 'location', 'condition', 'docs', 'note', 'supplier', 'invoiceNo'];
  var CHANGE_FIELDS = { name: 'Tên', model: 'Model', serial: 'Serial', office: 'VP', dept: 'Phòng ban', user: 'Người dùng', location: 'Vị trí', status: 'Trạng thái', condition: 'Tình trạng', warrantyUntil: 'Bảo hành', purchaseDate: 'Ngày mua', total: 'Nguyên giá' };
  op('saveAsset', 'write', function (S, b, u) {
    var id = str(b.id, 80), old = id ? getOr404(S, 'assets', id, 'tài sản') : null;
    var name = str(b.name, 200); if (!name) throw fail('Nhập tên tài sản.');
    var type = ASSET_TYPES[b.type] ? b.type : 'CCDC', status = ASSET_STATUS.indexOf(b.status) >= 0 ? b.status : (old ? old.status : 'Trong kho');
    var code = str(b.code, 40) || (old && old.code) || '';
    if (code && S.codeExists(code, id)) throw fail('Mã ' + code + ' đã tồn tại.', 409);
    if (!code) code = nextAssetCode(S, type);
    var a = Object.assign({}, old || {}, { id: id || S.uid('ts'), code: code, type: type, status: status, purchaseDate: optDate(b.purchaseDate, 'Ngày mua'), warrantyUntil: optDate(b.warrantyUntil, 'Ngày hết bảo hành'), userId: b.userId != null && b.userId !== '' ? b.userId : '' });
    ASSET_TEXT.forEach(function (k) { a[k] = str(b[k], k === 'note' ? 2000 : 300); });
    a.name = name;
    if (b.price !== undefined || b.vat !== undefined) { a.price = money(b.price || 0, 'Giá mua', true); a.vat = money(b.vat || 0, 'VAT', true); a.total = a.price + a.vat; }
    if (b.depMonths !== undefined) { var dm = Math.round(Number(b.depMonths) || 0); if (dm < 0 || dm > 600) throw fail('Thời gian khấu hao từ 0 đến 600 tháng.'); a.depMonths = dm; }
    var changes = old ? Object.keys(CHANGE_FIELDS).filter(function (k) { return String(old[k] == null ? '' : old[k]) !== String(a[k] == null ? '' : a[k]); }).map(function (k) { return CHANGE_FIELDS[k] + ': ' + (k === 'total' ? fmt(old[k]) : (old[k] || '∅')) + ' → ' + (k === 'total' ? fmt(a[k]) : (a[k] || '∅')); }) : [];
    if (!old || changes.length) pushHist(a, u, old ? 'Sửa thông tin' : 'Tạo mới', changes.join('; '));
    stamp(a, u, !old); S.put('assets', a);
    S.log(u, old ? 'Sửa' : 'Tạo', 'Tài sản', a.id, a.code + ' ' + a.name + (changes.length ? ' – ' + changes.join('; ') : ''));
    return { id: a.id, code: a.code };
  });
  op('delAsset', 'full', function (S, b, u) { var a = getOr404(S, 'assets', b.id, 'tài sản'); S.del('assets', a.id); S.all('auditItems').forEach(function (i) { if (i.assetId === a.id) S.del('auditItems', i.id); }); S.log(u, 'Xoá', 'Tài sản', a.id, a.code + ' ' + a.name); return { ok: true }; });
  op('lifecycle', 'write', function (S, b, u) {
    var a = Object.assign({}, getOr404(S, 'assets', b.id, 'tài sản')), L = LC[b.act]; if (!L) throw fail('Thao tác không hợp lệ.');
    if (a.status === 'Đã thanh lý') throw fail('Tài sản đã thanh lý.', 409);
    var note = str(b.note, 500), date = optDate(b.date, 'Ngày') || today();
    if (L[2]) {
      var usr = str(b.user, 120); if (!usr) throw fail('Chọn người nhận.');
      var nd = str(b.dept, 120);
      note = (a.user ? a.user + ' → ' : '') + usr + (nd && nd !== a.dept ? '; ' + (a.dept || '∅') + ' → ' + nd : '') + (note ? '. ' + note : '');
      a.user = usr; a.userId = b.userId != null ? b.userId : ''; a.dept = nd || a.dept; a.office = str(b.office, 120) || a.office; a.location = str(b.location, 200);
    }
    if (b.act === 'thu') { note = 'Thu hồi từ ' + (a.user || '?') + (note ? '. ' + note : ''); a.user = ''; a.userId = ''; }
    a.status = b.act === 'xong' ? (a.user ? 'Đang sử dụng' : 'Trong kho') : L[1];
    if (b.act === 'thanhly') { a.disposedAt = date; var v = num(b.value); if (v > 0) { a.disposalValue = v; note += (note ? ' ' : '') + '(thu về ' + fmt(v) + ')'; } }
    pushHist(a, u, L[0], note, date); stamp(a, u, false); S.put('assets', a);
    S.log(u, L[0], 'Tài sản', a.id, a.code + ': ' + note);
    return { status: a.status };
  });

  // ---- phần mềm & license
  op('saveLicense', 'write', function (S, b, u) {
    var id = str(b.id, 80), old = id ? getOr404(S, 'licenses', id, 'license') : null;
    var name = str(b.name, 200); if (!name) throw fail('Nhập tên phần mềm / dịch vụ.');
    var l = Object.assign({}, old || {}, { id: id || S.uid('lc'), name: name, type: LIC_TYPES.indexOf(b.type) >= 0 ? b.type : LIC_TYPES[0], vendor: str(b.vendor, 200), account: str(b.account, 200), owner: str(b.owner, 120), dept: str(b.dept, 120), seats: Math.max(0, Math.round(Number(b.seats) || 0)), start: optDate(b.start, 'Ngày bắt đầu'), expiry: optDate(b.expiry, 'Ngày hết hạn'), cycle: CYCLES[b.cycle] ? b.cycle : 'nam', auto: !!b.auto, status: b.status === 'Ngừng dùng' ? 'Ngừng dùng' : 'Đang dùng', note: str(b.note, 2000), cost: money(b.cost || 0, 'Chi phí', true) });
    stamp(l, u, !old); S.put('licenses', l);
    S.log(u, old ? 'Sửa' : 'Tạo', 'License', l.id, name + (l.expiry ? ' – hết hạn ' + fmtD(l.expiry) : ''));
    return { id: l.id };
  });
  op('renewLicense', 'write', function (S, b, u) {
    var l = Object.assign({}, getOr404(S, 'licenses', b.id, 'license')); if (!l.expiry) throw fail('License chưa có ngày hết hạn.');
    var d = new Date(l.expiry + 'T00:00:00Z');
    if (l.cycle === 'thang') d.setUTCMonth(d.getUTCMonth() + 1); else if (l.cycle === 'quy') d.setUTCMonth(d.getUTCMonth() + 3); else if (l.cycle === 'nam') d.setUTCFullYear(d.getUTCFullYear() + 1); else throw fail('License vĩnh viễn không cần gia hạn.');
    var old = l.expiry; l.expiry = d.toISOString().slice(0, 10); stamp(l, u, false); S.put('licenses', l);
    var out = { expiry: l.expiry };
    if (b.payAccountId) {
      var acc = accountOk(S, b.payAccountId), date = optDate(b.payDate) || today(), amount = money(b.payAmount || l.cost, 'Chi phí gia hạn');
      var t = stamp({ id: S.uid('tx'), date: date, kind: 'chi', accountId: acc.id, category: str(b.payCategory, 120) || 'CP dịch vụ mua ngoài', amount: amount, party: l.vendor || '', dept: l.dept || '', desc: 'Gia hạn ' + l.name + ' đến ' + fmtD(l.expiry), ref: nextRef(S, 'chi', date), source: 'license', sourceRef: l.id, status: 'active' }, u, true);
      S.put('txns', t); out.ref = t.ref;
    }
    S.log(u, 'Gia hạn', 'License', l.id, l.name + ': ' + fmtD(old) + ' → ' + fmtD(l.expiry) + (out.ref ? ' · phiếu chi ' + out.ref : ''));
    return out;
  });
  op('delLicense', 'full', function (S, b, u) { var l = getOr404(S, 'licenses', b.id, 'license'); S.del('licenses', l.id); S.log(u, 'Xoá', 'License', l.id, l.name); return { ok: true }; });

  // ---- kiểm kê
  var inScope = function (cur) { return function (a) { return a.status !== 'Đã thanh lý' && (!cur.office || a.office === cur.office) && (!cur.dept || a.dept === cur.dept); }; };
  op('createAudit', 'write', function (S, b, u) {
    if (S.all('audits').some(function (x) { return x.status === 'Đang kiểm kê'; })) throw fail('Đang có đợt kiểm kê mở – kết thúc đợt đó trước.', 409);
    var a = stamp({ id: S.uid('kk'), name: str(b.name, 200) || 'Kiểm kê ' + today(), office: str(b.office, 120), dept: str(b.dept, 120), start: today(), status: 'Đang kiểm kê' }, u, true);
    S.put('audits', a); S.log(u, 'Mở đợt', 'Kiểm kê', a.id, a.name); return { id: a.id };
  });
  op('saveAuditItem', 'write', function (S, b, u) {
    var cur = getOr404(S, 'audits', b.auditId, 'đợt kiểm kê'); if (cur.status !== 'Đang kiểm kê') throw fail('Đợt kiểm kê đã kết thúc.', 409);
    var a = Object.assign({}, getOr404(S, 'assets', b.assetId, 'tài sản')), st = AUDIT_STATUS.indexOf(b.status) >= 0 ? b.status : 'Có mặt';
    var it = { id: cur.id + '_' + a.id, auditId: cur.id, assetId: a.id, status: st, foundAt: str(b.foundAt, 200), note: str(b.note, 500), at: nowIso(), by: u.name || '' };
    S.put('auditItems', it);
    a.lastAudit = { auditId: cur.id, date: today(), status: st }; if (str(b.condition, 200)) a.condition = str(b.condition, 200);
    if (st === 'Hỏng') a.status = 'Hỏng'; if (st === 'Đang sửa chữa') a.status = 'Đang sửa chữa';
    pushHist(a, u, 'Kiểm kê', st + (it.foundAt ? ' – thấy tại ' + it.foundAt : '') + (it.note ? '. ' + it.note : ''));
    stamp(a, u, false); S.put('assets', a); S.log(u, 'Kiểm kê', 'Tài sản', a.id, a.code + ': ' + st);
    return { ok: true };
  });
  op('closeAudit', 'write', function (S, b, u) {
    var cur = Object.assign({}, getOr404(S, 'audits', b.id, 'đợt kiểm kê')); if (cur.status !== 'Đang kiểm kê') throw fail('Đợt kiểm kê đã kết thúc.', 409);
    var done = {}; S.all('auditItems').forEach(function (i) { if (i.auditId === cur.id) done[i.assetId] = 1; });
    var miss = S.all('assets').filter(inScope(cur)).filter(function (a) { return !done[a.id]; });
    miss.forEach(function (a) { S.put('auditItems', { id: cur.id + '_' + a.id, auditId: cur.id, assetId: a.id, status: 'Thiếu', note: 'Không tìm thấy khi kết thúc đợt', at: nowIso(), by: u.name || '' }); var x = Object.assign({}, a); x.lastAudit = { auditId: cur.id, date: today(), status: 'Thiếu' }; S.put('assets', x); });
    cur.status = 'Đã kết thúc'; cur.end = today(); stamp(cur, u, false); S.put('audits', cur);
    S.log(u, 'Kết thúc', 'Kiểm kê', cur.id, cur.name + ': ' + miss.length + ' tài sản thiếu');
    return { missing: miss.length };
  });

  // ---- đồng bộ phiếu thu & chi hoa hồng → sổ thu chi (idempotent: id cố định rcp_<id phiếu thu> / hh_<id chi hoa hồng>)
  var SYNC_FIELDS = ['date', 'kind', 'amount', 'ref', 'party', 'contractId', 'contractCode', 'sales', 'receiptCode', 'method'];
  op('syncReceipts', 'write', function (S, b, u, lv, ctx) {
    ctx = ctx || {};
    var cfg = cfgOf(S.cfg()), accounts = S.all('accounts'), cById = {}, res = { created: 0, updated: 0, voided: 0, restored: 0, unchanged: 0, skipped: 0, noAccount: 0 };
    list(ctx.contracts).forEach(function (c) { if (c) cById[String(c.id)] = c; });
    var existing = {}; (S.sourced ? S.sourced(LOCKED_SOURCES) : S.all('txns')).forEach(function (t) { if (LOCKED_SOURCES.indexOf(t.source) >= 0) existing[t.id] = t; });
    var seen = {};
    var sys = { id: 0, name: 'Hệ thống (đồng bộ phiếu thu)' };
    function apply(id, source, sourceId, want, label) {
      seen[id] = 1; var ex = existing[id];
      if (!want || want.skip || want.noAccount) {
        if (want && want.skip) res.skipped++; if (want && want.noAccount) res.noAccount++;
        if (ex && ex.status !== 'void') { var v = Object.assign({}, ex, { status: 'void', voidReason: !want ? 'Chứng từ gốc chưa xác nhận / đã huỷ' : want.skip ? (want.reason || 'Hình thức không ghi sổ') : 'Chưa có tài khoản quỹ', voidAt: nowIso() }); S.put('txns', v); S.log(sys, 'Gỡ khỏi sổ', 'Giao dịch', id, label + ' – ' + v.voidReason); res.voided++; }
        return;
      }
      if (!ex) {
        var t = Object.assign({ id: id, source: source, sourceId: String(sourceId), status: 'active', office: '' }, want);
        if (!t.ref) t.ref = nextRef(S, t.kind, t.date); // chi hoa hồng: số phiếu PC tự đánh
        stamp(t, sys, true); S.put('txns', t); S.log(sys, 'Tạo', 'Giao dịch', id, txnLabel(t) + ' (' + label + ')'); res.created++; return;
      }
      var n = Object.assign({}, ex), diff = [];
      SYNC_FIELDS.forEach(function (k) { if (want[k] !== undefined && String(n[k] == null ? '' : n[k]) !== String(want[k] == null ? '' : want[k])) { diff.push(k); n[k] = want[k]; } });
      if (!ex.accountLocked && n.accountId !== want.accountId) { diff.push('accountId'); n.accountId = want.accountId; }
      if (!ex.categoryLocked && n.category !== want.category) { diff.push('category'); n.category = want.category; }
      if (!n.desc) n.desc = want.desc;
      var wasVoid = ex.status === 'void';
      if (wasVoid) { n.status = 'active'; delete n.voidReason; delete n.voidAt; }
      if (!diff.length && !wasVoid) { res.unchanged++; return; }
      stamp(n, sys, false); S.put('txns', n);
      S.log(sys, wasVoid ? 'Ghi lại vào sổ' : 'Cập nhật', 'Giao dịch', id, txnLabel(n) + ' (' + label + (diff.length ? ': ' + diff.join(', ') : '') + ')');
      if (wasVoid) res.restored++; else res.updated++;
    }
    list(ctx.receipts).forEach(function (r) { if (!r || r.id == null) return; apply('rcp_' + r.id, 'receipt', r.id, receiptTxn(r, cById[String(r.contractId)], cfg, accounts), 'phiếu thu ' + (r.code || r.id)); });
    if (cfg.syncCommission && ctx.payouts) list(ctx.payouts).forEach(function (p) { if (!p || p.id == null) return; apply('hh_' + p.id, 'commission', p.id, commissionTxn(p, cById[String(p.contractId)], cfg, accounts), 'chi hoa hồng ' + (p.person || '')); });
    Object.keys(existing).forEach(function (id) {
      if (seen[id]) return; var ex = existing[id];
      if (ex.source === 'commission' && !ctx.payouts) return; // không có dữ liệu chi hoa hồng → giữ nguyên
      if (ex.status !== 'void') { S.put('txns', Object.assign({}, ex, { status: 'void', voidReason: ex.source === 'receipt' ? 'Phiếu thu đã bị xoá' : (cfg.syncCommission ? 'Dòng chi hoa hồng đã bị xoá' : 'Đã tắt đồng bộ chi hoa hồng'), voidAt: nowIso() })); S.log(sys, 'Gỡ khỏi sổ', 'Giao dịch', id, txnLabel(ex)); res.voided++; }
    });
    if (b && b.manual) S.log(u, 'Đồng bộ', 'Phiếu thu', 'sync', 'Đồng bộ lại toàn bộ: thêm ' + res.created + ', cập nhật ' + res.updated + ', gỡ ' + res.voided + ', ghi lại ' + res.restored + (res.noAccount ? ', ' + res.noAccount + ' phiếu chưa có tài khoản quỹ' : ''));
    return res;
  });

  // ---- nhập dữ liệu
  var KIND_ALIAS = { 'thu': 'thu', 'chi': 'chi', 'noi bo vao': 'nb_vao', 'noi bo ra': 'nb_ra', 'cho muon': 'chovay', 'tam ung': 'chovay', 'thu hoi': 'thuhoi', 'nb_vao': 'nb_vao', 'nb_ra': 'nb_ra', 'chovay': 'chovay', 'thuhoi': 'thuhoi' };
  function typeFrom(t) { if (ASSET_TYPES[t]) return t; var s = strip(t); return /vo hinh/.test(s) ? 'TSVH' : /ccdc|cong cu/.test(s) ? 'CCDC' : /huu hinh|tscd/.test(s) ? 'TSHH' : 'CCDC'; }
  op('importAssets', 'write', function (S, b, u) {
    var rows = list(b.rows).slice(0, 5000), file = str(b.fileName, 120), byCode = {}, res = { created: 0, updated: 0, invalid: 0 };
    S.all('assets').forEach(function (a) { if (a.code) byCode[a.code] = a; });
    rows.forEach(function (r) {
      if (!r || (!str(r.name, 200) && !str(r.code, 40))) { res.invalid++; return; }
      var code = str(r.code, 40), ex = code && byCode[code], a = ex ? Object.assign({}, ex) : { id: S.uid('ts'), history: [] };
      ['name', 'group', 'model', 'serial', 'office', 'dept', 'user', 'location', 'condition', 'docs', 'note'].forEach(function (k) { var v = str(r[k], k === 'note' ? 2000 : 300); if (v) a[k] = v; });
      if (!a.name) { res.invalid++; return; }
      ['purchaseDate', 'warrantyUntil'].forEach(function (k) { var v = str(r[k], 10); if (isDate(v)) a[k] = v; });
      if (!ex || r.type) a.type = typeFrom(r.type);
      var st = ASSET_STATUS.filter(function (s) { return strip(s) === strip(r.status); })[0];
      if (st) a.status = st; else if (!ex) a.status = a.user ? 'Đang sử dụng' : 'Trong kho';
      var price = Math.max(0, num(r.price)), vat = Math.max(0, num(r.vat)), total = Math.max(0, num(r.total));
      if (price || vat || total) { a.price = price || Math.max(0, total - vat); a.vat = vat; a.total = total || price + vat; if (!a.depMonths) a.depMonths = a.type === 'CCDC' ? 24 : 36; }
      if (!a.code) { a.code = code || nextAssetCode(S, a.type); }
      pushHist(a, u, ex ? 'Cập nhật từ Excel' : 'Nhập từ Excel', file);
      stamp(a, u, !ex); S.put('assets', a); byCode[a.code] = a; if (ex) res.updated++; else res.created++;
    });
    S.log(u, 'Nhập Excel', 'Tài sản', 'import', (file || 'tệp Excel') + ': thêm ' + res.created + ', cập nhật ' + res.updated);
    return res;
  });
  op('importTxns', 'write', function (S, b, u) {
    var rows = list(b.rows).slice(0, 20000), file = str(b.fileName, 120), accs = accList(S.all('accounts')), res = { created: 0, duplicate: 0, invalid: 0, errors: [] };
    var sig = function (t) { return [t.date, t.accountId, t.kind, t.amount, strip(t.category || ''), strip(t.desc || ''), strip(t.party || '')].join('|'); }; // cùng ngày, tài khoản, loại, số tiền, hạng mục, diễn giải, đối tượng = trùng
    var have = {}; S.all('txns').forEach(function (t) { if (activeTx(t)) have[sig(t)] = 1; });
    var accBy = function (n) { var s = strip(n); if (!s) return null; return accs.filter(function (a) { return strip(a.name) === s; })[0] || accs.filter(function (a) { return strip(a.name).slice(-s.length) === s || (a.bank && strip(a.bank).indexOf(s) >= 0); })[0] || accs.filter(function (a) { return a.id === n; })[0]; };
    rows.forEach(function (r, i) {
      var amt = num(r.amount), kind = KIND_ALIAS[strip(r.kind)] || (amt < 0 ? 'chi' : 'thu'), acc = accBy(r.account), date = str(r.date, 10);
      if (!acc || !isDate(date) || !amt) { res.invalid++; if (res.errors.length < 10) res.errors.push('Dòng ' + (i + 1) + ': ' + (!acc ? 'không khớp tài khoản "' + str(r.account, 60) + '"' : !isDate(date) ? 'ngày không hợp lệ' : 'thiếu số tiền')); return; }
      var t = { date: date, accountId: acc.id, kind: kind, category: kind === 'thu' || kind === 'chi' ? str(r.category, 120) : '', amount: Math.abs(amt), desc: str(r.desc, 1000), party: str(r.party, 200), dept: str(r.dept, 120), office: str(r.office, 120), ref: str(r.ref, 40) };
      if (have[sig(t)]) { res.duplicate++; return; }
      if (t.ref && refTaken(S, t.ref)) t.ref = '';
      if (!t.ref) t.ref = nextRef(S, kind, date);
      t.id = S.uid('tx'); t.source = 'excel'; t.status = 'active'; t.importFile = file; stamp(t, u, true); S.put('txns', t); have[sig(t)] = 1; res.created++;
    });
    S.log(u, 'Nhập Excel', 'Giao dịch', 'import', (file || 'tệp Excel') + ': thêm ' + res.created + ', trùng ' + res.duplicate + ', lỗi ' + res.invalid);
    return res;
  });
  /** Nhập tệp JSON xuất từ bản cũ (Artifact "Goku – Tài chính & Tài sản nội bộ", khoá goku-fin-local-v1). Bản ghi đã có (cùng id) bỏ qua → nhập lại không trùng. */
  function objList(v) { if (Array.isArray(v)) return v.filter(function (x) { return x && typeof x === 'object'; }); if (!v || typeof v !== 'object') return []; return Object.keys(v).map(function (k) { var x = v[k]; return x && typeof x === 'object' ? Object.assign({}, x, { id: x.id || k }) : null; }).filter(Boolean); }
  var cleanId = function (v) { var s = String(v == null ? '' : v).trim(); return /^[A-Za-z0-9_.:-]{1,80}$/.test(s) ? s : ''; };
  op('importLegacy', 'full', function (S, b, u) {
    var data = b && b.data, dry = !!b.dryRun;
    if (!data || typeof data !== 'object') throw fail('Tệp JSON không hợp lệ.');
    var keys = ['accounts', 'txns', 'assets', 'licenses', 'proposals', 'audits', 'auditItems', 'logs'];
    if (!keys.some(function (k) { return data[k]; }) && !data.config) throw fail('Không nhận ra cấu trúc dữ liệu bản cũ (cần các mục config, assets, txns, accounts…).');
    var res = {}; keys.forEach(function (k) { res[k] = { total: 0, created: 0, exists: 0, invalid: 0 }; });
    var put = function (col, rec) { if (!dry) S.put(col, rec); };
    var has = function (col, id) { return !!S.get(col, id); };
    var accIds = {}; S.all('accounts').forEach(function (a) { accIds[a.id] = 1; });
    objList(data.accounts).forEach(function (a) {
      res.accounts.total++; var id = cleanId(a.id); if (!id || !str(a.name, 80)) { res.accounts.invalid++; return; }
      if (has('accounts', id)) { res.accounts.exists++; accIds[id] = 1; return; }
      put('accounts', stamp({ id: id, name: str(a.name, 80), type: a.type === 'TM' ? 'TM' : 'NH', bank: str(a.bank, 160), order: Math.round(Number(a.order) || 0), opening: num(a.opening), openingDate: isDate(a.openingDate) ? a.openingDate : today().slice(0, 8) + '01', legacy: true }, u, true)); accIds[id] = 1; res.accounts.created++;
    });
    var refs = {}; S.all('txns').forEach(function (t) { if (t.ref && activeTx(t)) refs[t.ref] = 1; });
    objList(data.txns).forEach(function (t) {
      res.txns.total++; var id = cleanId(t.id), amt = Math.abs(num(t.amount)), date = String(t.date || '').slice(0, 10);
      if (!id || !KINDS[t.kind] || !(amt > 0) || !isDate(date) || !accIds[t.accountId]) { res.txns.invalid++; return; }
      if (has('txns', id)) { res.txns.exists++; return; }
      var ref = str(t.ref, 40); if (ref && refs[ref]) ref = ref + '-cu'; if (ref) refs[ref] = 1;
      put('txns', { id: id, date: date, kind: t.kind, accountId: t.accountId, category: str(t.category, 120), amount: amt, ref: ref, party: str(t.party, 200), dept: str(t.dept, 120), office: str(t.office, 120), desc: str(t.desc, 1000), transferId: cleanId(t.transferId), proposalId: cleanId(t.proposalId), source: 'legacy', status: 'active', createdAt: t.createdAt || nowIso(), createdBy: 'Bản cũ', updatedAt: nowIso(), updatedBy: u.name });
      res.txns.created++;
    });
    var afin = data.assetfin && typeof data.assetfin === 'object' ? data.assetfin : {}, codes = {};
    S.all('assets').forEach(function (a) { codes[a.code] = a.id; });
    objList(data.assets).forEach(function (a) {
      res.assets.total++; var id = cleanId(a.id); if (!id || !str(a.name, 200)) { res.assets.invalid++; return; }
      if (has('assets', id)) { res.assets.exists++; return; }
      var code = str(a.code, 40); if (code && codes[code]) { res.assets.exists++; return; }
      var f = afin[a.id] || {}, rec = { id: id, code: code, name: str(a.name, 200), type: typeFrom(a.type), status: ASSET_STATUS.indexOf(a.status) >= 0 ? a.status : 'Trong kho', purchaseDate: isDate(a.purchaseDate) ? a.purchaseDate : '', warrantyUntil: isDate(a.warrantyUntil) ? a.warrantyUntil : '', lastAudit: a.lastAudit && typeof a.lastAudit === 'object' ? { date: str(a.lastAudit.date, 10), status: str(a.lastAudit.status, 40), auditId: cleanId(a.lastAudit.auditId) } : undefined, proposalId: cleanId(a.proposalId), proposalNo: str(a.proposalNo, 40), disposedAt: str(a.disposedAt, 10) };
      ['group', 'model', 'serial', 'office', 'dept', 'user', 'location', 'condition', 'docs', 'note'].forEach(function (k) { rec[k] = str(a[k], k === 'note' ? 2000 : 300); });
      if (f.price || f.total) { rec.price = Math.max(0, num(f.price)); rec.vat = Math.max(0, num(f.vat)); rec.total = Math.max(0, num(f.total)) || rec.price + rec.vat; rec.depMonths = Math.max(0, Math.round(Number(f.depMonths) || 0)); rec.supplier = str(f.supplier, 200); rec.invoiceNo = str(f.invoiceNo, 80); }
      rec.history = list(a.history).slice(-200).map(function (h) { return { at: str(h.at, 40), by: 'Bản cũ', act: str(h.act, 80), note: str(h.note, 600), date: str(h.date, 10) }; });
      if (!rec.code) rec.code = dry ? '(tự sinh)' : nextAssetCode(S, rec.type);
      pushHist(rec, u, 'Nhập từ bản cũ', '');
      stamp(rec, u, true); put('assets', rec); codes[rec.code] = id; res.assets.created++;
    });
    var lfin = data.licfin && typeof data.licfin === 'object' ? data.licfin : {};
    objList(data.licenses).forEach(function (l) {
      res.licenses.total++; var id = cleanId(l.id); if (!id || !str(l.name, 200)) { res.licenses.invalid++; return; }
      if (has('licenses', id)) { res.licenses.exists++; return; }
      put('licenses', stamp({ id: id, name: str(l.name, 200), type: LIC_TYPES.indexOf(l.type) >= 0 ? l.type : LIC_TYPES[0], vendor: str(l.vendor, 200), account: str(l.account, 200), owner: str(l.owner, 120), dept: str(l.dept, 120), seats: Math.max(0, Math.round(Number(l.seats) || 0)), start: isDate(l.start) ? l.start : '', expiry: isDate(l.expiry) ? l.expiry : '', cycle: CYCLES[l.cycle] ? l.cycle : 'nam', auto: !!l.auto, status: l.status === 'Ngừng dùng' ? 'Ngừng dùng' : 'Đang dùng', note: str(l.note, 2000), cost: Math.max(0, num((lfin[l.id] || {}).cost)) }, u, true));
      res.licenses.created++;
    });
    objList(data.proposals).forEach(function (p) {
      res.proposals.total++; var id = cleanId(p.id); if (!id || !PST[p.status]) { res.proposals.invalid++; return; }
      if (has('proposals', id)) { res.proposals.exists++; return; }
      var items = list(p.items).map(function (i) { return { name: str(i.name, 200), kind: ASSET_TYPES[i.kind] || i.kind === 'CP' ? i.kind : 'CCDC', group: str(i.group, 120), qty: Math.max(1, Math.round(Number(i.qty) || 1)), price: Math.max(0, num(i.price)), vat: Math.max(0, Math.min(100, Number(i.vat) || 0)), dept: str(i.dept, 120), office: str(i.office, 120), users: str(i.users, 500) }; }).filter(function (i) { return i.name; });
      put('proposals', stamp({ id: id, no: str(p.no, 40), title: str(p.title, 300), date: isDate(p.date) ? p.date : today(), requester: str(p.requester, 120), dept: str(p.dept, 120), office: str(p.office, 120), note: str(p.note, 2000), items: items, status: p.status, txnId: cleanId(p.txnId), assetIds: list(p.assetIds).map(cleanId).filter(Boolean), supplier: str(p.supplier, 200), invoiceNo: str(p.invoiceNo, 80) }, u, true));
      res.proposals.created++;
    });
    objList(data.audits).forEach(function (a) {
      res.audits.total++; var id = cleanId(a.id); if (!id) { res.audits.invalid++; return; }
      if (has('audits', id)) { res.audits.exists++; return; }
      put('audits', stamp({ id: id, name: str(a.name, 200) || 'Kiểm kê', office: str(a.office, 120), dept: str(a.dept, 120), start: str(a.start, 10), end: str(a.end, 10), status: a.status === 'Đang kiểm kê' ? 'Đã kết thúc' : (str(a.status, 40) || 'Đã kết thúc') }, u, true));
      res.audits.created++;
    });
    objList(data.auditItems).forEach(function (i) {
      res.auditItems.total++; var aid = cleanId(i.auditId), sid = cleanId(i.assetId); if (!aid || !sid) { res.auditItems.invalid++; return; }
      var id = aid + '_' + sid; if (has('auditItems', id)) { res.auditItems.exists++; return; }
      put('auditItems', { id: id, auditId: aid, assetId: sid, status: AUDIT_STATUS.indexOf(i.status) >= 0 ? i.status : 'Có mặt', foundAt: str(i.foundAt, 200), note: str(i.note, 500), at: str(i.at, 40), by: 'Bản cũ' });
      res.auditItems.created++;
    });
    var oldLogs = objList(data.logs).sort(function (a, b) { return String(a.at || '').localeCompare(String(b.at || '')); }).slice(-2000);
    var lkey = {}; (S.legacyLogKeys ? S.legacyLogKeys() : []).forEach(function (k) { lkey[k] = 1; });
    oldLogs.forEach(function (l) { res.logs.total++; var k = cleanId(l.id) || (String(l.at) + String(l.summary)).slice(0, 80); if (lkey[k]) { res.logs.exists++; return; } if (!dry && S.legacyLog) S.legacyLog(k, l); res.logs.created++; });
    // danh mục: gộp (không mất danh mục hiện có)
    var addedCats = 0;
    if (data.config && typeof data.config === 'object') {
      var cfg = cfgOf(S.cfg());
      LIST_KEYS.forEach(function (k) { var cur = cfg[k], have2 = {}; cur.forEach(function (x) { have2[strip(x)] = 1; }); strList(data.config[k]).forEach(function (x) { if (!have2[strip(x)]) { cur.push(x); have2[strip(x)] = 1; addedCats++; } }); });
      if (!dry && addedCats) S.setCfg(cfg, u);
    }
    res.categoriesAdded = addedCats;
    var made = keys.reduce(function (n, k) { return n + res[k].created; }, 0);
    if (!dry) S.log(u, 'Nhập bản cũ', 'Dữ liệu', 'legacy', (str(b.fileName, 120) || 'tệp JSON') + ': thêm ' + made + ' bản ghi (' + keys.filter(function (k) { return res[k].created; }).map(function (k) { return k + ' ' + res[k].created; }).join(', ') + ')');
    res.dryRun = dry; res.totalCreated = made;
    return Object.assign({ resync: !dry }, res);
  });

  // ------------------------------------------------------------------ V5.7: xuất Excel lưu trữ (dữ liệu thuần, dùng chung máy chủ / offline / test)
  var MONTHS_MAX = 36;
  /** Kỳ xuất: kind = 'month' (value YYYY-MM) | 'quarter' (YYYY-Qn) | 'year' (YYYY) | 'all'. txns để tính kỳ "Tất cả". */
  function periodOf(kind, value, day, txns, accounts) {
    day = day || today(); value = String(value || '');
    if (kind === 'month' && /^\d{4}-\d{2}$/.test(value)) return { kind: kind, from: value + '-01', to: monthEnd(value), label: 'Tháng ' + value.slice(5) + '/' + value.slice(0, 4), tag: 'T' + value.slice(5) + '-' + value.slice(0, 4) };
    if (kind === 'quarter' && /^\d{4}-Q[1-4]$/.test(value)) { var y = value.slice(0, 4), q = +value.slice(6), m1 = y + '-' + pad(q * 3 - 2), m3 = y + '-' + pad(q * 3); return { kind: kind, from: m1 + '-01', to: monthEnd(m3), label: 'Quý ' + q + '/' + y, tag: 'Q' + q + '-' + y }; }
    if (kind === 'year' && /^\d{4}$/.test(value)) return { kind: kind, from: value + '-01-01', to: value + '-12-31', label: 'Năm ' + value, tag: 'Nam' + value };
    var from = day.slice(0, 7) + '-01', to = day;
    list(txns).forEach(function (t) { if (activeTx(t) && isDate(t.date)) { if (t.date < from) from = t.date; if (t.date > to) to = t.date; } });
    list(accounts).forEach(function (a) { if (isDate(a.openingDate) && a.openingDate < from) from = a.openingDate; });
    return { kind: 'all', from: from.slice(0, 7) + '-01', to: to, label: 'Tất cả dữ liệu', tag: 'TatCa' };
  }
  function monthsIn(from, to) { var out = [], m = from.slice(0, 7), end = to.slice(0, 7); while (m <= end && out.length < 600) { out.push(m); m = addMonths(m, 1); } return out; }
  /** Danh sách sheet của workbook lưu trữ: [{ name, rows (mảng 2 chiều), money: [chỉ số cột] | 'all', head: [dòng tiêu đề] }].
      D = dữ liệu modul (như /api/finance/data), P = periodOf(...), logs = lịch sử (đã lọc quyền), meta = { by, at } */
  function archiveSheets(D, P, logs, meta) {
    D = D || {}; meta = meta || {};
    var cfg = cfgOf(D.config), accs = accList(D.accounts), txns = list(D.txns), day = D.today || today();
    var accById = {}; accs.forEach(function (a) { accById[a.id] = a; });
    var accName = function (id) { return (accById[id] || {}).name || ''; };
    var inP = function (d) { d = String(d || '').slice(0, 10); return d >= P.from && d <= P.to; };
    var act = txns.filter(function (t) { return activeTx(t) && inP(t.date); }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)) || String(a.ref || '').localeCompare(String(b.ref || '')); });
    var months = monthsIn(P.from, P.to), sheets = [];
    var srcName = function (t) { return t.source === 'receipt' ? 'Phiếu thu ' + (t.receiptCode || '') : t.source === 'commission' ? 'Chi hoa hồng' : t.source === 'proposal' ? 'Đề xuất chi' : t.source === 'license' ? 'Gia hạn license' : t.source === 'excel' ? 'Nhập Excel' : t.source === 'legacy' ? 'Bản cũ' : t.transferId ? 'Chuyển nội bộ' : 'Ghi tay'; };
    var n0 = function (v) { return Math.round(Number(v) || 0); };
    // 1) Tổng hợp
    var pt = periodTotals(txns, P.from, P.to), st = accountStats(accs, txns, P.from, P.to);
    var sumO = 0, sumI = 0, sumR = 0, sumC = 0;
    var accRows = accs.map(function (a) { var s = st[a.id]; sumO += s.open; sumI += s.inn; sumR += s.out; sumC += s.close; return [a.name, a.type === 'TM' ? 'Tiền mặt' : 'Ngân hàng', a.bank || '', s.open, s.inn, s.out, s.close]; });
    var r0 = [['GOKU – TÀI CHÍNH & TÀI SẢN · BẢN LƯU TRỮ'], ['Kỳ', P.label], ['Từ ngày', P.from], ['Đến ngày', P.to], ['Người xuất', meta.by || ''], ['Thời điểm xuất', meta.at || ''], [],
      ['Chỉ tiêu', 'Số tiền (VND)'], ['Doanh thu (thực thu)', pt.thu], ['Chi phí (thực chi)', pt.chi], ['Lợi nhuận ròng', pt.profit], ['Nhận chuyển nội bộ', pt.nb_vao], ['Chuyển nội bộ ra', pt.nb_ra], ['Cho mượn / tạm ứng', pt.chovay], ['Thu hồi cho mượn', pt.thuhoi], ['Số giao dịch trong kỳ', String(pt.count)], [],
      ['Tài khoản quỹ', 'Loại', 'Ngân hàng / số TK', 'Dư đầu kỳ', 'Tiền vào', 'Tiền ra', 'Dư cuối kỳ']].concat(accRows, [['Cộng', '', '', sumO, sumI, sumR, sumC]]);
    sheets.push({ name: 'Tổng hợp', rows: r0, money: [1, 3, 4, 5, 6], head: [0, 7, 17], widths: [34, 18, 26, 18, 18, 18, 18] });
    // 2) Sổ thu chi
    var tin = 0, tout = 0;
    var r1 = [['Ngày', 'Số phiếu', 'Tài khoản', 'Loại', 'Hạng mục', 'Tiền vào', 'Tiền ra', 'Diễn giải', 'Đối tượng', 'Phòng ban', 'Văn phòng', 'Nguồn', 'Hợp đồng', 'Sales', 'Người lập', 'Thời điểm lập']].concat(act.map(function (t) {
      var a = n0(t.amount), sg = SIGN[t.kind] || 0; if (sg > 0) tin += a; else tout += a;
      return [t.date, t.ref || '', accName(t.accountId), KIND_SHORT[t.kind] || t.kind, t.category || '', sg > 0 ? a : '', sg < 0 ? a : '', t.desc || '', t.party || '', t.dept || '', t.office || '', srcName(t), t.contractCode || '', t.sales || '', t.createdBy || '', String(t.createdAt || '').slice(0, 16).replace('T', ' ')];
    }));
    r1.push(['Cộng', act.length + ' dòng', '', '', '', tin, tout, 'Chênh lệch: ' + fmt(tin - tout)]);
    sheets.push({ name: 'Sổ thu chi', rows: r1, money: [5, 6], head: [0, r1.length - 1], widths: [11, 12, 22, 11, 26, 15, 15, 40, 26, 18, 12, 18, 16, 18, 16, 16] });
    // 3) Báo cáo tháng dạng sổ theo tài khoản (mỗi tháng một khối)
    var r2 = [], h2 = [], ms = months.slice(-MONTHS_MAX);
    if (months.length > ms.length) r2.push(['(Kỳ dài – chỉ lấy ' + MONTHS_MAX + ' tháng gần nhất; báo cáo năm ở sheet "BC quý-năm")'], []);
    ms.forEach(function (m) {
      var R = monthReport(accs, txns, cfg, m), sm = function (a) { return a.reduce(function (s, x) { return s + x; }, 0); };
      h2.push(r2.length); r2.push(['Tháng ' + m.slice(5) + '/' + m.slice(0, 4)].concat(R.accs.map(function (a) { return a.name; }), ['Cộng']));
      r2.push(['Dư quỹ đầu tháng'].concat(R.open, [R.totalOpen]));
      R.rows.forEach(function (r) { r2.push([(r.cls === 'it' ? '   ' : '') + r.l].concat(r.v, [sm(r.v)])); });
      r2.push(['Dư quỹ cuối tháng'].concat(R.close, [R.totalClose]));
      r2.push(['Doanh thu', R.p.thu], ['Chi phí', R.p.chi], ['Lợi nhuận ròng', R.p.profit], ['Dư quỹ tiền mặt', R.cashClose], ['Dư quỹ ngân hàng', R.bankClose], []);
    });
    sheets.push({ name: 'BC tháng', rows: r2, money: 'all', head: h2, widths: [40].concat(accs.map(function () { return 18; }), [18]) });
    // 4) Báo cáo quý – năm
    var r3 = [], h3 = [], years = []; months.forEach(function (m) { var y = m.slice(0, 4); if (years.indexOf(y) < 0) years.push(y); });
    years.forEach(function (y) {
      var Y = yearReport(txns, y), cats = cfg.chiCats.filter(function (c) { return Y.yr.byCat['chi|' + c]; });
      Object.keys(Y.yr.byCat).forEach(function (k) { if (k.indexOf('chi|') === 0 && cats.indexOf(k.slice(4)) < 0) cats.push(k.slice(4)); });
      var row = function (l, f) { return [l].concat(Y.mp.map(f), Y.qs.map(f), [f(Y.yr)]); };
      h3.push(r3.length); r3.push(['Năm ' + y].concat(Y.months.map(function (m) { return 'T' + (+m.slice(5)); }), ['Quý 1', 'Quý 2', 'Quý 3', 'Quý 4', 'Cả năm']));
      r3.push(row('Doanh thu', function (p) { return p.thu; }), row('Chi phí', function (p) { return p.chi; }), row('Lợi nhuận ròng', function (p) { return p.profit; }));
      r3.push(['Cơ cấu chi phí']);
      cats.forEach(function (c) { r3.push(row('   ' + c, function (p) { return p.byCat['chi|' + c] || 0; })); });
      r3.push([]);
    });
    sheets.push({ name: 'BC quý-năm', rows: r3, money: 'all', head: h3, widths: [34].concat(Array(17).fill(14)) });
    // 5) Chi phí theo phòng ban (theo tháng; kỳ > 24 tháng → theo năm)
    var byYear = months.length > 24, colsP = byYear ? years : months;
    var pts = colsP.map(function (c) { return byYear ? periodTotals(txns, c < P.from.slice(0, 4) ? P.from : c + '-01-01', c + '-12-31' > P.to ? P.to : c + '-12-31') : periodTotals(txns, c + '-01', monthEnd(c) > P.to ? P.to : monthEnd(c)); });
    var depts = Object.keys(pt.byDept).sort(function (a, b) { return pt.byDept[b] - pt.byDept[a]; });
    var r4 = [['Phòng ban'].concat(colsP.map(function (c) { return byYear ? 'Năm ' + c : 'T' + (+c.slice(5)) + '/' + c.slice(0, 4); }), ['Cộng kỳ', 'Tỷ trọng'])].concat(depts.map(function (d) { return [d].concat(pts.map(function (p) { return p.byDept[d] || 0; }), [pt.byDept[d], pt.chi ? (pt.byDept[d] / pt.chi * 100).toFixed(1) + '%' : '']); }));
    r4.push(['Tổng chi phí'].concat(pts.map(function (p) { return p.chi; }), [pt.chi, pt.chi ? '100%' : '']));
    sheets.push({ name: 'CP phòng ban', rows: r4, money: 'all', head: [0, r4.length - 1], widths: [28].concat(colsP.map(function () { return 14; }), [16, 10]) });
    // 6) Tiền về & dự kiến (ảnh chụp tại ngày xuất)
    var I = D.inflow || inflow([], [], day), r5 = [], h5 = [];
    var sec = function (t, head) { r5.push([]); h5.push(r5.length); r5.push([t]); if (head) { h5.push(r5.length); r5.push(head); } };
    r5.push(['Tiền về & dự kiến – số liệu tại ngày ' + fmtD(I.today || day) + ' (theo phiếu thu CRM và lịch thanh toán hợp đồng)']); h5.push(0);
    r5.push(['Đã về tháng ' + String(I.month || '').slice(5) + '/' + String(I.month || '').slice(0, 4), I.monthPaid, (I.monthCount || 0) + ' phiếu'], ['Tháng trước', I.prevMonthPaid], ['Phiếu thu chờ xác nhận', I.pending.total, I.pending.count + ' phiếu'], ['Dự kiến 30 ngày', I.forecast.d30.total], ['Dự kiến 60 ngày', I.forecast.d60.total], ['Dự kiến 90 ngày', I.forecast.d90.total], ['Đợt quá hạn chưa thu', I.overdue.total, I.overdue.count + ' đợt'], ['Đợt chưa hẹn ngày', I.noDue.total, I.noDue.count + ' đợt']);
    sec('Theo tháng', ['Tháng', 'Thực thu (phiếu thu đã xác nhận)', 'Dự kiến (lịch HĐ + phiếu chờ)']); list(I.monthly).forEach(function (x) { r5.push(['T' + (+x.month.slice(5)) + '/' + x.month.slice(0, 4), x.actual, x.expected]); });
    var stg = function (s) { return [s.customer || '', s.contractCode || '', s.sales || '', s.label || '', s.due || '', s.days == null ? '' : String(s.days), s.amount]; };
    sec('Đợt thanh toán quá hạn', ['Khách hàng', 'Hợp đồng', 'Sales', 'Đợt', 'Hạn', 'Số ngày quá hạn', 'Còn phải thu']); I.overdue.list.forEach(function (s) { r5.push(stg(s)); });
    sec('Phiếu thu chờ xác nhận', ['Khách hàng', 'Hợp đồng', 'Sales', 'Mã phiếu thu', 'Dự kiến về', 'Hình thức', 'Số tiền']); I.pending.list.forEach(function (p) { r5.push([p.customer || '', p.contractCode || '', p.sales || '', p.code || '', p.expected || '', p.method || '', p.amount]); });
    sec('Đợt sắp đến hạn', ['Khách hàng', 'Hợp đồng', 'Sales', 'Đợt', 'Hạn', 'Còn (ngày)', 'Còn phải thu']); I.upcoming.list.forEach(function (s) { r5.push(stg(s).map(function (v, i) { return i === 5 && s.days != null ? String(-s.days) : v; })); });
    if (I.noDue.list.length) { sec('Đợt chưa hẹn ngày', ['Khách hàng', 'Hợp đồng', 'Sales', 'Đợt', 'Hạn', '', 'Còn phải thu']); I.noDue.list.forEach(function (s) { r5.push(stg(s)); }); }
    sheets.push({ name: 'Tiền về & dự kiến', rows: r5, money: 'all', head: h5, widths: [30, 22, 22, 18, 12, 14, 18] });
    // 7) Phiếu thu đã ghi sổ
    var rc = act.filter(function (t) { return t.source === 'receipt'; }), rsum = 0;
    var r6 = [['Ngày về', 'Mã phiếu thu', 'Khách hàng', 'Hợp đồng', 'Sales', 'Hình thức', 'Tài khoản nhận', 'Hạng mục', 'Số tiền']].concat(rc.map(function (t) { rsum += n0(t.amount); return [t.date, t.receiptCode || t.ref || '', t.party || '', t.contractCode || '', t.sales || '', t.method || '', accName(t.accountId), t.category || '', n0(t.amount)]; }));
    r6.push(['Cộng', rc.length + ' phiếu', '', '', '', '', '', '', rsum]);
    sheets.push({ name: 'Phiếu thu ghi sổ', rows: r6, money: [8], head: [0, r6.length - 1], widths: [11, 16, 30, 18, 20, 18, 22, 22, 16] });
    // 8) Đề xuất chi (theo ngày đề xuất trong kỳ)
    var props = list(D.proposals).filter(function (p) { return inP(p.date); }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)) || String(a.no).localeCompare(String(b.no)); });
    var r7 = [['Số', 'Ngày', 'Tiêu đề', 'Người đề xuất', 'Phòng ban', 'Văn phòng', 'Trạng thái', 'Mặt hàng', 'Tổng tiền (gồm VAT)', 'Người duyệt', 'Thời điểm duyệt', 'Ghi chú duyệt', 'Nhà cung cấp', 'Số hoá đơn', 'Ghi chú']].concat(props.map(function (p) {
      return [p.no || '', p.date || '', p.title || '', p.requester || '', p.dept || '', p.office || '', (PST[p.status] || [p.status])[0], list(p.items).map(function (i) { return i.name + ' × ' + i.qty; }).join('; '), Math.round(propTotal(p)), p.decidedBy || '', String(p.decidedAt || '').slice(0, 16).replace('T', ' '), p.decisionNote || '', p.supplier || '', p.invoiceNo || '', p.note || ''];
    }));
    sheets.push({ name: 'Đề xuất chi', rows: r7, money: [8], head: [0], widths: [12, 11, 34, 20, 18, 12, 20, 40, 18, 18, 16, 24, 22, 14, 30] });
    // 9) Tài sản (hiện trạng tại ngày xuất)
    var r8 = [['Mã tài sản', 'Tên tài sản', 'Loại', 'Nhóm', 'Model', 'Serial', 'Ngày mua', 'Văn phòng', 'Phòng ban', 'Người sử dụng', 'Vị trí', 'Trạng thái', 'Tình trạng', 'Bảo hành đến', 'Chứng từ', 'Nguồn đề xuất', 'Kiểm kê gần nhất', 'Kết quả kiểm kê', 'Giá mua', 'VAT', 'Nguyên giá', 'KH (tháng)', 'Nhà cung cấp', 'Số hoá đơn', 'Ghi chú']].concat(list(D.assets).slice().sort(function (a, b) { return String(a.code).localeCompare(String(b.code)); }).map(function (a) {
      return [a.code || '', a.name || '', ASSET_TYPES[a.type] || a.type || '', a.group || '', a.model || '', a.serial || '', a.purchaseDate || '', a.office || '', a.dept || '', a.user || '', a.location || '', a.status || '', a.condition || '', a.warrantyUntil || '', a.docs || '', a.proposalNo || '', (a.lastAudit || {}).date || '', (a.lastAudit || {}).status || '', a.price != null && a.price !== '' ? n0(a.price) : '', a.vat != null && a.vat !== '' ? n0(a.vat) : '', a.total != null && a.total !== '' ? n0(a.total) : '', a.depMonths ? String(a.depMonths) : '', a.supplier || '', a.invoiceNo || '', a.note || ''];
    }));
    sheets.push({ name: 'Tài sản', rows: r8, money: [18, 19, 20], head: [0], widths: [13, 30, 16, 20, 16, 14, 11, 12, 16, 20, 14, 14, 14, 12, 18, 12, 12, 12, 14, 12, 14, 8, 20, 12, 30] });
    // 10) License
    var r9 = [['Tên', 'Loại', 'Nhà cung cấp', 'Tài khoản', 'Người phụ trách', 'Phòng ban', 'Số user', 'Bắt đầu', 'Hết hạn', 'Chu kỳ', 'Chi phí / kỳ', 'Tự gia hạn', 'Trạng thái', 'Ghi chú']].concat(list(D.licenses).slice().sort(function (a, b) { return String(a.expiry || '9999').localeCompare(String(b.expiry || '9999')); }).map(function (l) {
      return [l.name || '', l.type || '', l.vendor || '', l.account || '', l.owner || '', l.dept || '', l.seats ? String(l.seats) : '', l.start || '', l.expiry || '', CYCLES[l.cycle] || l.cycle || '', n0(l.cost), l.auto ? 'Có' : 'Không', l.status || '', l.note || ''];
    }));
    sheets.push({ name: 'License', rows: r9, money: [10], head: [0], widths: [28, 18, 18, 24, 18, 16, 8, 11, 11, 12, 14, 10, 12, 30] });
    // 11) Kiểm kê
    var assetById = {}; list(D.assets).forEach(function (a) { assetById[a.id] = a; });
    var audits = list(D.audits).slice().sort(function (a, b) { return String(b.start || '').localeCompare(String(a.start || '')); });
    var r10 = [['Đợt kiểm kê', 'Trạng thái đợt', 'Bắt đầu', 'Kết thúc', 'Phạm vi', 'Mã tài sản', 'Tên tài sản', 'Người dùng', 'Phòng ban', 'Văn phòng', 'Kết quả', 'Thấy tại', 'Ghi chú', 'Người kiểm', 'Thời điểm']];
    audits.forEach(function (au) {
      var its = list(D.auditItems).filter(function (i) { return i.auditId === au.id; });
      var scope = [au.office, au.dept].filter(Boolean).join(' · ') || 'Toàn công ty';
      if (!its.length) r10.push([au.name || '', au.status || '', au.start || '', au.end || '', scope, '', '(chưa quét tài sản nào)']);
      its.forEach(function (i) { var a = assetById[i.assetId] || {}; r10.push([au.name || '', au.status || '', au.start || '', au.end || '', scope, a.code || i.assetId, a.name || '', a.user || '', a.dept || '', a.office || '', i.status || '', i.foundAt || '', i.note || '', i.by || '', String(i.at || '').slice(0, 16).replace('T', ' ')]); });
    });
    sheets.push({ name: 'Kiểm kê', rows: r10, money: [], head: [0], widths: [24, 14, 11, 11, 18, 13, 28, 20, 16, 12, 14, 18, 26, 18, 16] });
    // 12) Lịch sử thao tác trong kỳ
    var lg = list(logs).filter(function (l) { var d = String(l.at || ''); var vn = /^\d{4}-\d{2}-\d{2}T/.test(d) ? new Date(Date.parse(d) + 7 * 3600e3).toISOString().slice(0, 10) : d.slice(0, 10); return vn >= P.from && vn <= P.to; });
    var r11 = [['Thời gian (giờ VN)', 'Người thực hiện', 'Thao tác', 'Đối tượng', 'Mã', 'Chi tiết']].concat(lg.map(function (l) { var d = String(l.at || ''); var t = /^\d{4}-\d{2}-\d{2}T/.test(d) ? new Date(Date.parse(d) + 7 * 3600e3).toISOString().slice(0, 19).replace('T', ' ') : d; return [t, (l.by || '') + (l.legacy ? ' (bản cũ)' : ''), l.action || '', l.entity || '', String(l.entityId == null ? '' : l.entityId), l.summary || '']; }));
    sheets.push({ name: 'Lịch sử', rows: r11, money: [], head: [0], widths: [19, 22, 16, 18, 18, 80] });
    return sheets;
  }
  function archiveFileName(P, day) { return 'Goku_TaiChinh_' + P.tag + '_' + (day || today()) + '.xlsx'; }

  // ------------------------------------------------------------------ V5.7: ghi .xlsx tối giản (không thư viện) – dùng khi không nạp được SheetJS (bản offline 1 tệp)
  var CRC_T = null;
  function crc32(u8) { if (!CRC_T) { CRC_T = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } } var crc = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) crc = CRC_T[(crc ^ u8[i]) & 0xFF] ^ (crc >>> 8); return (crc ^ 0xFFFFFFFF) >>> 0; }
  function utf8(s) { if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s); var b = unescape(encodeURIComponent(s)), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function zipStore(files) { // [{ name, data: Uint8Array }] → Uint8Array (ZIP, không nén)
    var parts = [], central = [], off = 0;
    var le = function (n, w) { var a = []; for (var i = 0; i < w; i++) { a.push(n & 0xFF); n = n >>> 8; } return a; };
    files.forEach(function (f) {
      var nm = utf8(f.name), crc = crc32(f.data), sz = f.data.length;
      var head = [].concat([0x50, 0x4b, 0x03, 0x04], le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(sz, 4), le(sz, 4), le(nm.length, 2), le(0, 2));
      parts.push(new Uint8Array(head), nm, f.data);
      central.push(new Uint8Array([].concat([0x50, 0x4b, 0x01, 0x02], le(20, 2), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(sz, 4), le(sz, 4), le(nm.length, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(off, 4))), nm);
      off += head.length + nm.length + sz;
    });
    var csz = central.reduce(function (s, x) { return s + x.length; }, 0);
    var end = new Uint8Array([].concat([0x50, 0x4b, 0x05, 0x06], le(0, 2), le(0, 2), le(files.length, 2), le(files.length, 2), le(csz, 4), le(off, 4), le(0, 2)));
    var all = parts.concat(central, [end]), total = all.reduce(function (s, x) { return s + x.length; }, 0), out = new Uint8Array(total), p = 0;
    all.forEach(function (x) { out.set(x, p); p += x.length; });
    return out;
  }
  var xesc = function (s) { return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  function colName(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function sheetName(n, used) { var s = String(n || 'Sheet').replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31) || 'Sheet', b = s, k = 2; while (used[s.toLowerCase()]) { s = b.slice(0, 28) + ' ' + k++; } used[s.toLowerCase()] = 1; return s; }
  var isMoneyCol = function (sh, c) { return sh.money === 'all' ? c > 0 : list(sh.money).indexOf(c) >= 0; };
  /** sheets như archiveSheets → Uint8Array .xlsx (tiêu đề in đậm, số tiền dạng số #,##0, cố định dòng tiêu đề) */
  function xlsxLite(sheets) {
    var used = {}, names = sheets.map(function (s) { return sheetName(s.name, used); }), files = [];
    files.push({ name: '[Content_Types].xml', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + names.map(function (_, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>') });
    files.push({ name: '_rels/.rels', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') });
    files.push({ name: 'xl/workbook.xml', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + names.map(function (n, i) { return '<sheet name="' + xesc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>') });
    files.push({ name: 'xl/_rels/workbook.xml.rels', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + names.map(function (_, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (names.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>') });
    // kiểu: 0 thường · 1 số #,##0 (numFmtId 3) · 2 đậm · 3 đậm + #,##0
    files.push({ name: 'xl/styles.xml', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="3" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>') });
    sheets.forEach(function (sh, si) {
      var head = {}; list(sh.head).forEach(function (r) { head[r] = 1; });
      var cols = list(sh.widths).length ? '<cols>' + sh.widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + Math.max(6, Math.min(80, Number(w) || 12)) + '" customWidth="1"/>'; }).join('') + '</cols>' : '';
      var pane = list(sh.head)[0] === 0 && list(sh.rows).length > 1 ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
      var rows = list(sh.rows).map(function (r, ri) {
        return '<row r="' + (ri + 1) + '">' + list(r).map(function (v, ci) {
          if (v === '' || v == null) return '';
          var ref = colName(ci) + (ri + 1), b = head[ri] ? 2 : 0;
          if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '" s="' + (b + (isMoneyCol(sh, ci) ? 1 : 0)) + '"><v>' + v + '</v></c>';
          return '<c r="' + ref + '" t="inlineStr"' + (b ? ' s="2"' : '') + '><is><t xml:space="preserve">' + xesc(v) + '</t></is></c>';
        }).join('') + '</row>';
      }).join('');
      files.push({ name: 'xl/worksheets/sheet' + (si + 1) + '.xml', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + pane + cols + '<sheetData>' + rows + '</sheetData></worksheet>') });
    });
    return zipStore(files);
  }

  /** Chạy 1 thao tác: kiểm quyền theo mức rồi gọi trên kho S (S đã được bọc trong giao dịch ở máy chủ) */
  function run(S, name, body, user, level, ctx) {
    var o = Object.prototype.hasOwnProperty.call(OPS, name) ? OPS[name] : null; if (!o) throw fail('Thao tác không hợp lệ.', 404);
    if (!can(level, o.level)) throw fail(o.level === 'full' ? 'Chỉ Ban giám đốc (BOD) được thực hiện thao tác này.' : 'Tài khoản chỉ có quyền xem modul Tài chính & Tài sản.', 403);
    return o.fn(S, body || {}, user, level, ctx || {});
  }
  function opLevels() { var out = {}; Object.keys(OPS).forEach(function (k) { out[k] = OPS[k].level; }); return out; }

  var API = {
    KINDS: KINDS, KIND_SHORT: KIND_SHORT, SIGN: SIGN, ASSET_TYPES: ASSET_TYPES, CODE_PREFIX: CODE_PREFIX, ASSET_STATUS: ASSET_STATUS, AUDIT_STATUS: AUDIT_STATUS, LIC_TYPES: LIC_TYPES, CYCLES: CYCLES, PST: PST, LC: LC, METHODS: METHODS,
    LOCKED_SOURCES: LOCKED_SOURCES, LEVEL_LABEL: LEVEL_LABEL, LEVEL_RANK: LEVEL_RANK, DEFAULT_CONFIG: DEFAULT_CONFIG,
    fail: fail, num: num, fmt: fmt, fmtS: fmtS, fmtD: fmtD, strip: strip, today: today, isDate: isDate, addDays: addDays, addMonths: addMonths, monthEnd: monthEnd, prevDay: prevDay, daysBetween: daysBetween,
    LEVEL_OPTS: LEVEL_OPTS, LEVEL_NAME: LEVEL_NAME, ROLE_LEVEL_KEYS: ROLE_LEVEL_KEYS, ROLE_LEVEL_DEFAULT: ROLE_LEVEL_DEFAULT, canManage: canManage, privileged: privileged, countFull: countFull,
    periodOf: periodOf, monthsIn: monthsIn, archiveSheets: archiveSheets, archiveFileName: archiveFileName, xlsxLite: xlsxLite, crc32: crc32,
    cfgOf: cfgOf, accList: accList, levelOf: levelOf, can: can, accountStats: accountStats, balances: balances, periodTotals: periodTotals, loansOutstanding: loansOutstanding,
    monthReport: monthReport, yearReport: yearReport, inflow: inflow, methodAccount: methodAccount, receiptTxn: receiptTxn, commissionTxn: commissionTxn, propTotal: propTotal, typeFrom: typeFrom,
    run: run, opLevels: opLevels, OPS: OPS
  };
  if (typeof module === 'object' && module && module.exports) module.exports = API; else root.GokuFin = API;
})(typeof window !== 'undefined' ? window : this);
