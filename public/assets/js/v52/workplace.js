/* Goku CRM V5.2 · Nơi làm việc (Văn phòng · Hành chính nhân sự)
   6 tab: Tổng quan · Chấm công GPS · Các mẫu đơn · Lịch nghỉ công ty · Hồ sơ nhân sự · Cấu hình.
   - Dữ liệu THẬT lấy từ máy chủ (/api/workplace/*, server/workplace.js) – phân quyền kiểm tra ở máy chủ;
     bản offline dùng máy chủ giả lập v52/workplace-demo.js (cùng API).
   - Menu trái "Nơi làm việc" (nhóm Vận hành, dưới Lịch công ty) có số đơn chờ mình duyệt; điện thoại có nút ở thanh dưới.
   - Đơn chờ duyệt hiện trong "Việc cần làm" của người duyệt (máy chủ tạo việc wp_req_<id>); bấm việc → mở đơn để duyệt nhanh.
   - Biểu tượng SVG đơn sắc, biểu đồ SVG tự vẽ (không thư viện ngoài). Mọi chuỗi đưa vào HTML đều qua G.esc. */
(function () {
  'use strict';
  var G = window.GOKU;
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var server = G.mode === 'server';
  var PAGE = 'workplace';
  var TABS = [['overview', 'Tổng quan'], ['gps', 'Chấm công GPS'], ['sheet', 'Bảng chấm công'], ['forms', 'Các mẫu đơn'], ['calendar', 'Lịch nghỉ công ty'], ['profile', 'Hồ sơ nhân sự'], ['config', 'Cấu hình']];
  // V5.4: phần mở rộng (v54/workplace.js) đăng ký tab / thẻ / thao tác qua G.wp52x – xem cuối file
  var X = { tabs: {}, H: {} };
  var V = { tab: 'overview', data: null, err: '', loading: null, fetchedAt: 0, busy: '', lastLoc: null, ck: { task: '', note: '' }, reqFilter: 'all', calMonth: '', calView: 'month', calDay: '', calCache: {}, prof: null, profUser: 0, profMonth: '', people: null, cfg: null, logScope: 'me', company: null, pendingOpen: 0, badge: 0 };
  try { var savedTab = localStorage.getItem('goku-wp52-tab'); if (savedTab && TABS.some(function (t) { return t[0] === savedTab; })) V.tab = savedTab; } catch (e) {}

  // ---------------------------------------------------------------- biểu tượng (nét đơn sắc)
  var S = function (b, sz) { return '<svg class="wp-ic" viewBox="0 0 24 24" width="' + (sz || 20) + '" height="' + (sz || 20) + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + b + '</svg>'; };
  var P = {
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    filePen: '<path d="M12.5 22H18a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v9.5"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M13.4 12.6a2 2 0 1 1 2.8 2.8L10 21.5l-3.5 1 1-3.5Z"/>',
    alarm: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    umbrella: '<path d="M22 12a10 10 0 0 0-20 0Z"/><path d="M12 12v8a2 2 0 0 0 4 0"/><path d="M12 2v1"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    alert: '<path d="m21.7 18-8-14a2 2 0 0 0-3.5 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3"/><path d="M12 9v4M12 17h.01"/>',
    dollar: '<path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    building: '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4M10 10h4M10 14h4M10 18h4"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'
  };
  var I = function (k, sz) { return S(P[k] || '', sz); };
  var FORM_TYPES = [
    { k: 'leave', t: 'Đơn xin nghỉ', d: 'Phép năm, nghỉ không lương, nghỉ ốm, kết hôn', ic: 'calendar', c: 'orange' },
    { k: 'overtime', t: 'Đơn tăng ca', d: 'Đăng ký OT theo dự án / phòng ban', ic: 'clock', c: 'purple' },
    { k: 'adjust', t: 'Check-in / Check-out', d: 'Điều chỉnh công khi quên chấm công GPS', ic: 'login', c: 'blue' },
    { k: 'trip', t: 'Đơn công tác', d: 'Đi hiện trường, họp khách, khảo sát', ic: 'route', c: 'sky' },
    { k: 'absence', t: 'Đơn vắng mặt', d: 'Báo nghỉ đột xuất, mất kết nối, tai nạn', ic: 'alert', c: 'red' },
    { k: 'expense', t: 'Đề xuất chi', d: 'Lưu đề xuất, kết nối kế toán ở giai đoạn sau', ic: 'dollar', c: 'green' }
  ];
  var TYPE_OF = {}; FORM_TYPES.forEach(function (f) { TYPE_OF[f.k] = f; });
  var LEAVE_TYPES = [['annual', 'Nghỉ phép năm'], ['unpaid', 'Nghỉ không lương'], ['sick', 'Nghỉ ốm'], ['marriage', 'Nghỉ kết hôn'], ['other', 'Nghỉ khác']];
  var STATUS_CLS = { pending: 'orange', approved: 'green', rejected: 'red', need_info: 'red', recorded: 'blue', waiting: 'purple', cancelled: 'gray' };
  var KIND_CLS = { work: 'green', trip: 'blue', leave: 'orange', unpaid: 'orange', absence: 'red', missing: 'red', outside: 'amber', off: 'off', future: 'plain', today: 'today', holiday: 'hol', exempt: 'green', prehire: 'plain' };
  var WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

  // ---------------------------------------------------------------- tiện ích
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var dm = function (d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) : ''; };
  var dmy = function (d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; };
  var addDays = function (day, n) { var d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  var dow = function (day) { return new Date(day + 'T00:00:00Z').getUTCDay(); };
  var addMonths = function (m, n) { var y = +m.slice(0, 4), mo = +m.slice(5, 7) - 1 + n; y += Math.floor(mo / 12); mo = ((mo % 12) + 12) % 12; return y + '-' + pad(mo + 1); };
  var monthLabel = function (m) { return 'Tháng ' + Number(m.slice(5, 7)) + '/' + m.slice(0, 4); };
  var nf = function (x, dec) { return (Number(x) || 0).toLocaleString('vi-VN', { minimumFractionDigits: dec || 0, maximumFractionDigits: dec == null ? 1 : dec }); };
  var money = function (x) { return (Number(x) || 0).toLocaleString('vi-VN') + ' đ'; };
  var localDay = function () { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var today = function () { return (V.data && V.data.now && V.data.now.day) || localDay(); };
  var chip = function (text, cls) { return '<span class="wp-chip ' + (cls || 'blue') + '">' + E(text) + '</span>'; };
  var range = function (r) { if (!r.start) return dmy((r.createdAt || '').slice(0, 10)); var s = r.end && r.end !== r.start ? dm(r.start) + ' – ' + dmy(r.end) : dmy(r.start); if (r.half) s += r.half === 'am' ? ' (sáng)' : ' (chiều)'; if (r.type === 'overtime' && r.startTime) s += ' · ' + r.startTime + '–' + r.endTime; return s; };
  var nextWork = function (d) { var wd = (V.data && V.data.config && V.data.config.workDays) || [1, 2, 3, 4, 5]; var x = addDays(d, 1), k = 0; while (wd.indexOf(dow(x)) < 0 && k++ < 7) x = addDays(x, 1); return x; };
  var curPage = function () { try { return page; } catch (e) { return ''; } };
  function api(url, opt) {
    return G.api(url, opt).then(function (r) {
      if (!r || !r.ok) { var e = new Error((r && r.data && r.data.error) || ('Không kết nối được máy chủ' + (r && r.status ? ' (' + r.status + ')' : '') + '.')); e.status = r && r.status; throw e; }
      return r.data;
    });
  }
  function toast(t) { try { notice(t); } catch (e) {} }

  // ---------------------------------------------------------------- nạp dữ liệu
  function load() {
    if (V.loading) return V.loading;
    V.loading = api('/api/workplace/overview' + (V.month ? '?month=' + V.month : '')).then(function (d) {
      V.data = d; V.err = ''; V.fetchedAt = Date.now(); V.badge = d.kpi.pendingMode === 'approve' ? d.kpi.pending : 0;
      if (!V.calMonth) V.calMonth = d.now.day.slice(0, 7);
      if (!V.calDay) V.calDay = d.now.day;
      if (!V.cfg || !V.cfgDirty) V.cfg = JSON.parse(JSON.stringify(d.config));
    }).catch(function (e) { V.err = e.message; }).then(function () { V.loading = null; paint(); paintBadge(); });
    return V.loading;
  }
  function loadSummary() {
    if (server && !G.user) return;
    api('/api/workplace/summary').then(function (d) { V.badge = d.pendingForMe || 0; paintBadge(); }).catch(function () {});
  }
  function refresh() { V.fetchedAt = 0; V.calCache = {}; if (X.onRefresh) X.onRefresh(); if (V.tab === 'profile') V.prof = null; return load().then(function () { if (V.tab === 'profile') loadProfile(); }); }

  // ---------------------------------------------------------------- khung trang
  function view() {
    var d = V.data;
    if (!d) return head() + '<div class="wp-card wp-empty">' + (V.err ? '<b>Chưa tải được dữ liệu Nơi làm việc.</b><p>' + E(V.err) + '</p><button class="wp-btn" data-wp="reload">Thử lại</button>' : '<div class="wp-spin"></div>Đang tải dữ liệu chấm công…') + '</div>';
    return head() + kpis() + tabs() + '<div class="wp-body">' + ({ overview: tabOverview, gps: tabGps, forms: tabForms, calendar: tabCalendar, profile: X.profileView ? function () { return X.profileView(tabProfile); } : tabProfile, config: tabConfig }[V.tab] || X.tabs[V.tab] || tabOverview)() + '</div>';
  }
  function head() {
    return '<div class="wp-head"><div class="wp-headtext"><div class="wp-eyebrow">VĂN PHÒNG · HÀNH CHÍNH NHÂN SỰ</div><h1 class="wp-title">Nơi làm việc</h1>' +
      '<p class="wp-sub">Chấm công GPS, các mẫu đơn, lịch nghỉ chung của công ty, hồ sơ nhân sự và cấu hình địa chỉ văn phòng ngay trong CRM Goku.</p></div>' +
      '<div class="wp-headbtns"><button class="wp-btn" data-wp="tab" data-arg="calendar">Xem lịch nghỉ toàn công ty</button><button class="wp-btn primary" data-wp="newreq">＋ Tạo đơn mới</button></div></div>';
  }
  function kpis() {
    var k = V.data.kpi, m = monthLabel(V.data.month).toLowerCase(), types = k.pendingTypes || {};
    var tl = { leave: 'nghỉ', overtime: 'tăng ca', adjust: 'check-in/out', trip: 'công tác', absence: 'vắng mặt' };
    var bd = Object.keys(types).map(function (t) { return types[t] + ' ' + (tl[t] || t); }).join(' · ');
    var card = function (label, val, sub, ic, cls, act) { return '<div class="wp-kpi' + (act ? ' click' : '') + '"' + (act ? ' data-wp="' + act + '" role="button" tabindex="0"' : '') + '><div class="wp-kpi-top"><span>' + E(label) + '</span><i class="wp-kpi-ic ' + cls + '">' + I(ic, 19) + '</i></div><b>' + E(val) + '</b><small>' + E(sub) + '</small></div>'; };
    return '<div class="wp-kpis">' +
      card('Nhân sự đang làm việc', nf(k.working), k.staff + ' nhân sự · ' + k.onLeave + ' đang nghỉ · ' + k.onTrip + ' đi công tác', 'users', 'blue') +
      card('Đơn chờ duyệt', nf(k.pending), k.pendingMode === 'approve' ? (bd || 'Không có đơn nào chờ anh/chị duyệt') : 'Đơn của anh/chị đang chờ duyệt', 'filePen', 'orange', 'pending') +
      card('Đi muộn / về sớm', nf(k.lateEarly), 'Trong kỳ công ' + m + (k.scope === 'all' ? ' · toàn công ty' : ' · của anh/chị'), 'alarm', 'red') +
      card('Giờ làm thêm', nf(k.otHours), 'Giờ tăng ca đã duyệt ' + m + (k.scope === 'all' ? '' : ' · của anh/chị'), 'plus', 'green') +
      card('Nghỉ hôm nay', nf(k.leaveToday), 'Đã đồng bộ vào Lịch công ty', 'umbrella', 'purple', 'leavetoday') + '</div>';
  }
  function tabs() { return '<div class="wp-tabs" role="tablist">' + TABS.map(function (t) { return '<button role="tab" class="wp-tab' + (V.tab === t[0] ? ' on' : '') + '" data-wp="tab" data-arg="' + t[0] + '">' + E(t[1]) + '</button>'; }).join('') + '</div>'; }
  var card = function (title, chipHtml, body, cls) { return '<section class="wp-card ' + (cls || '') + '"><div class="wp-card-h"><h3>' + E(title) + '</h3>' + (chipHtml || '') + '</div><div class="wp-card-b">' + body + '</div></section>'; };

  // ---------------------------------------------------------------- Tổng quan
  function templates() { return '<div class="wp-tpls">' + FORM_TYPES.map(function (f) { return '<button class="wp-tpl" data-wp="newreq" data-arg="' + f.k + '"><i class="wp-tpl-ic ' + f.c + '">' + I(f.ic, 20) + '</i><b>' + E(f.t) + '</b><small>' + E(f.d) + '</small></button>'; }).join('') + '</div>'; }
  function feedLabel(e) {
    var days = e.end && e.end !== e.start ? Math.round((Date.parse(e.end) - Date.parse(e.start)) / 864e5) + 1 : 0;
    if (e.type === 'leave') return [(e.subtypeLabel || 'Nghỉ').replace('Nghỉ phép năm', 'Nghỉ phép') + (e.half ? (e.half === 'am' ? ' sáng' : ' chiều') : '') + ' · ' + (days ? dm(e.start) + '–' + dm(e.end) : dm(e.start)), 'orange'];
    if (e.type === 'trip') return ['Công tác' + (e.place ? ' ' + e.place : '') + ' · ' + (days ? dm(e.start) + '–' + dm(e.end) : dm(e.start)), 'blue'];
    if (e.type === 'absence') return ['Vắng mặt' + (e.half ? (e.half === 'am' ? ' sáng' : ' chiều') : '') + ' · ' + dm(e.start), 'red'];
    return ['OT ' + (e.project ? e.project : e.startTime + '–' + e.endTime) + ' · ' + dm(e.start), 'green'];
  }
  function upcoming() {
    var t = today(), to = addDays(t, 14);
    var list = (V.data.feed || []).filter(function (e) { return e.end >= t && e.start <= to; }).sort(function (a, b) { return a.start.localeCompare(b.start) || a.name.localeCompare(b.name, 'vi'); }).slice(0, 7);
    var rows = list.map(function (e) { var l = feedLabel(e); return '<div class="wp-line">' + G.avatarHtml(e.name, 30) + '<span class="wp-line-name">' + E(e.name) + (e.start <= t ? ' <em>hôm nay</em>' : '') + '</span>' + chip(l[0], l[1]) + '</div>'; }).join('');
    return (rows || '<div class="wp-none">Không có ai nghỉ / công tác trong 2 tuần tới.</div>') + '<div class="wp-legend"><span><i class="dot orange"></i>Nghỉ phép</span><span><i class="dot blue"></i>Công tác</span><span><i class="dot green"></i>Tăng ca</span><span><i class="dot red"></i>Vắng mặt</span><button class="wp-link" data-wp="opencal">Mở Lịch công ty ›</button></div>';
  }
  function tabOverview() {
    var d = V.data, s = d.summary, me = d.me;
    var sheet = '<div class="wp-rows">' + [['Tổng công hưởng lương', nf(s.credit, 1)], ['Tổng giờ làm thêm', nf(s.otHours) + ' giờ'], ['Tổng số lần đi muộn / về sớm', s.lateEarly + ' lần'], ['Tổng số ngày nghỉ', nf(s.leaveDays) + ' ngày'], ['Phép năm còn lại', nf(Math.max(0, d.annual.total - d.annual.used)) + ' / ' + nf(d.annual.total) + ' ngày']].map(function (r) { return '<div class="wp-row"><span>' + E(r[0]) + '</span><b>' + E(r[1]) + '</b></div>'; }).join('') + '</div>' +
      '<div class="wp-btnrow"><button class="wp-btn primary" data-wp="export" data-arg="me">' + I('download', 16) + 'Xuất CSV bảng công</button>' + (me.canExportAll ? '<button class="wp-btn" data-wp="export" data-arg="all">Xuất bảng chấm công HCNS</button>' : '') + '</div>';
    var mid;
    if (d.deptRates) {
      mid = card('Tỷ lệ chấm công theo bộ phận', chip(monthLabel(d.month), 'gray'), '<div class="wp-bars">' + (d.deptRates.map(function (g) { return '<div class="wp-bar"><div class="wp-bar-l"><span>' + E(g.dept) + ' <em>' + g.people + ' người</em></span><b>' + g.rate + '%</b></div><div class="wp-bar-t"><i style="width:' + Math.max(2, g.rate) + '%"></i></div></div>'; }).join('') || '<div class="wp-none">Chưa có dữ liệu chấm công.</div>') + '</div>');
    } else {
      var mine = (d.requests || []).filter(function (r) { return r.mine; }).slice(0, 5);
      mid = card('Đơn gần đây của tôi', chip(mine.length + ' đơn', 'gray'), mine.map(function (r) { return '<button class="wp-line click" data-wp="req" data-arg="' + r.id + '"><span class="wp-line-name">' + E(r.typeLabel) + '<small>' + E(range(r)) + '</small></span>' + chip(r.statusLabel, STATUS_CLS[r.status]) + '</button>'; }).join('') || '<div class="wp-none">Anh/chị chưa gửi đơn nào.</div>');
    }
    var maxL = Math.max.apply(null, d.leaveByType.map(function (x) { return x.days; }).concat([0]));
    var leaveCount = d.leaveByType.reduce(function (a, x) { return a + x.count; }, 0);
    return (X.hero ? X.hero() : '') + '<div class="wp-grid g-main">' + card('Các mẫu đơn', chip('Bấm để tạo đơn', 'blue'), templates()) + card('Liên kết với lịch chung công ty', chip('Đồng bộ Lịch công ty', 'green'), upcoming()) + '</div>' +
      '<div class="wp-grid g-3">' + card('Bảng công kỳ ' + monthLabel(d.month).toLowerCase(), chip(me.manager ? 'Cơ sở làm lương cho HCNS' : 'Của anh/chị', 'blue'), sheet) + mid +
      card('Phân loại đơn nghỉ', chip(leaveCount + ' đơn năm ' + d.leaveYear, 'purple'), '<div class="wp-rows">' + d.leaveByType.map(function (x) { return '<div class="wp-row"><span>' + E(x.label) + '</span><span class="wp-minibar"><i style="width:' + (maxL ? Math.round(x.days / maxL * 100) : 0) + '%"></i></span><b>' + nf(x.days) + '</b></div>'; }).join('') + '</div><p class="wp-note">Số ngày nghỉ đã duyệt theo loại' + (me.manager ? ' · toàn công ty' : ' · của anh/chị') + '.</p>') + '</div>';
  }

  // ---------------------------------------------------------------- Chấm công GPS
  function statusText(t) {
    if (!t) return 'Chưa xác thực – bấm Check-in để lấy vị trí GPS';
    var r = (V.data.config.offices || [])[0] || {};
    if (t.status === 'valid' || (t.status === 'adjusted' && t.inStatus !== 'outside')) return t.status === 'adjusted' ? 'Đã điều chỉnh theo đơn' : 'Trong vùng hợp lệ · bán kính ' + (V.lastLoc && V.lastLoc.office ? V.lastLoc.office.radius : r.radius || 150) + 'm';
    if (t.status === 'trip') return 'Theo điểm công tác · ' + (t.place || '');
    if (t.status === 'unconfigured') return 'Chưa cấu hình toạ độ văn phòng – HCNS cần nhập trong tab Cấu hình';
    return 'Ngoài vùng hợp lệ' + (t.inDist != null ? ' · cách ' + (t.inDist >= 1000 ? nf(t.inDist / 1000) + ' km' : t.inDist + ' m') : '');
  }
  function miniCal(days, opts) {
    opts = opts || {};
    var first = days[0], lead = first ? (dow(first.day) + 6) % 7 : 0, cells = '';
    for (var i = 0; i < lead; i++) cells += '<span class="wp-day blank"></span>';
    cells += days.map(function (d) {
      var cls = KIND_CLS[d.kind] || 'plain', t = d.day === today();
      var tip = dmy(d.day) + (d.label ? ' · ' + d.label : '') + (d.att && d.att.checkIn ? ' · vào ' + d.att.checkIn + (d.att.checkOut ? ' – ra ' + d.att.checkOut : '') : '');
      return '<button class="wp-day ' + cls + (t ? ' is-today' : '') + (opts.drill ? ' click' : '') + '" title="' + E(tip) + '"' + (opts.drill ? ' data-wp="dayinfo" data-arg="' + d.day + '"' : '') + '><span>' + Number(d.day.slice(8)) + '</span>' + (['work', 'trip', 'leave', 'unpaid', 'absence', 'missing', 'outside', 'holiday', 'exempt'].indexOf(d.kind) >= 0 ? '<i></i>' : '') + '</button>';
    }).join('');
    return '<div class="wp-cal"><div class="wp-cal-h">' + ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div><div class="wp-cal-g">' + cells + '</div></div>' +
      '<div class="wp-legend"><span><i class="dot green"></i>Đi làm</span><span><i class="dot blue"></i>Công tác</span><span><i class="dot orange"></i>Nghỉ / phép</span><span><i class="dot red"></i>Vắng mặt</span><span><i class="dot hol"></i>Nghỉ lễ</span>' + (opts.outside !== false ? '<span><i class="dot amber"></i>Ngoài vùng</span>' : '') + '</div>';
  }
  function tabGps() {
    var d = V.data, me = d.me, t = d.today, busy = V.busy;
    var ro = function (label, val) { return '<label class="wp-f"><span>' + E(label) + '</span><input class="wp-in" value="' + E(val) + '" readonly tabindex="-1"></label>'; };
    var ciText = t && t.checkIn ? t.checkIn + ' · ' + (t.status === 'outside' ? 'Ngoài vùng' : t.lateMin ? 'Đi muộn ' + t.lateMin + ' phút' : 'Thành công') + (t.checkOut ? ' · ra ' + t.checkOut : '') : 'Chưa check-in hôm nay';
    var loc = V.lastLoc ? (V.lastLoc.office ? (V.lastLoc.status === 'outside' ? 'Cách ' + V.lastLoc.office.name + ' ' + (V.lastLoc.distance >= 1000 ? nf(V.lastLoc.distance / 1000) + ' km' : V.lastLoc.distance + ' m') : V.lastLoc.office.name + ' · cách ' + V.lastLoc.distance + ' m') : 'Đã lấy vị trí GPS') : t && t.place ? t.place : (d.todayTrip ? 'Công tác: ' + d.todayTrip.place : 'Chưa lấy vị trí');
    var canReIn = t && t.checkIn && t.status === 'outside';
    var form = '<div class="wp-form2">' + ro('Nhân sự', me.name) + ro('Vai trò', me.title || me.roleTitle) + ro('Check-in hôm nay', ciText) + ro('Vị trí hiện tại', loc) + ro('Trạng thái xác thực', statusText(t)) +
      '<label class="wp-f"><span>Công việc</span><input class="wp-in" data-wpk="ck.task" maxlength="200" placeholder="VD: Văn phòng / họp Account" value="' + E(V.ck.task || (t && t.task) || '') + '"></label>' +
      '<label class="wp-f full"><span>Ghi chú</span><textarea class="wp-in" rows="3" data-wpk="ck.note" maxlength="500" placeholder="Cho phép chấm công tại văn phòng hoặc theo điểm GPS đã được gán cho đơn công tác.">' + E(V.ck.note || (t && t.note) || '') + '</textarea></label></div>' +
      '<div class="wp-btnrow end"><button class="wp-btn linkish" data-wp="newreq" data-arg="adjust">Gửi đơn Check-in/Check-out bù</button><span class="wp-grow"></span>' +
      '<button class="wp-btn" data-wp="checkin" data-arg="out"' + (busy ? ' disabled' : '') + '>' + I('logout', 16) + (busy === 'out' ? 'Đang lấy vị trí…' : 'Check-out') + '</button>' +
      '<button class="wp-btn primary" data-wp="checkin" data-arg="in"' + (busy || (t && t.checkIn && !canReIn) ? ' disabled' : '') + '>' + I('login', 16) + (busy === 'in' ? 'Đang lấy vị trí…' : canReIn ? 'Check-in lại' : t && t.checkIn ? 'Đã check-in ' + t.checkIn : 'Check-in') + '</button></div>';
    var allRows = (V.logScope === 'all' && V.company ? V.company.rows : d.log) || [], logRows = V.logAll ? allRows : allRows.slice(0, 10);
    var log = '<div class="wp-tbl-wrap"><table class="wp-tbl"><thead><tr>' + (V.logScope === 'all' ? '<th>Nhân sự</th>' : '<th>Ngày</th>') + '<th>Check-in</th><th>Check-out</th><th>Địa điểm</th><th>Hình thức</th><th>Kết quả</th></tr></thead><tbody>' +
      ((logRows || []).map(function (a) { var cls = a.status === 'outside' ? 'amber' : a.status === 'trip' ? 'blue' : a.lateMin || a.earlyMin ? 'orange' : a.status === 'adjusted' ? 'purple' : 'green'; return '<tr>' + (V.logScope === 'all' ? '<td><b>' + E(a.name) + '</b><small class="wp-sm">' + E(a.dept || '') + '</small></td>' : '<td>' + dmy(a.day) + '</td>') + '<td>' + E(a.checkIn || '—') + '</td><td>' + E(a.checkOut || '—') + '</td><td>' + E(a.place || '—') + '</td><td>' + E(a.method) + '</td><td>' + chip(a.result, cls) + '</td></tr>'; }).join('') || '<tr><td colspan="6" class="wp-none">Chưa có dữ liệu chấm công.</td></tr>') + '</tbody></table></div>' + (allRows.length > 10 ? '<div class="wp-btnrow"><button class="wp-btn sm" data-wp="logmore">' + (V.logAll ? 'Thu gọn' : 'Xem thêm ' + (allRows.length - 10) + ' dòng') + '</button></div>' : '');
    var logChip = me.manager ? '<div class="wp-seg"><button class="' + (V.logScope !== 'all' ? 'on' : '') + '" data-wp="logscope" data-arg="me">Của tôi</button><button class="' + (V.logScope === 'all' ? 'on' : '') + '" data-wp="logscope" data-arg="all">Toàn công ty hôm nay</button></div>' : chip('31 ngày gần nhất', 'gray');
    return '<div class="wp-grid g-main">' + card('Chấm công GPS', chip('Bắt GPS theo địa chỉ cấu hình', 'blue'), form) + card('Bảng công rút gọn', chip('Tự động cập nhật', 'green'), miniCal(d.mini, { outside: true }) + '<p class="wp-note">Tuần này và tuần sau · giờ ca ' + E(me.shiftStart) + '–' + E(me.shiftEnd) + ' (' + E(me.shift) + ').</p>') + '</div>' +
      card('Nhật ký chấm công', logChip, log);
  }

  // ---------------------------------------------------------------- Các mẫu đơn
  function reqRows(list) {
    return '<div class="wp-tbl-wrap"><table class="wp-tbl click"><thead><tr><th>Loại đơn</th><th>Người gửi</th><th>Phòng ban</th><th>Thời gian</th><th>Liên kết</th><th>Trạng thái</th><th>Duyệt bởi</th></tr></thead><tbody>' +
      (list.map(function (r) { return '<tr data-wp="req" data-arg="' + r.id + '" tabindex="0"><td><b>' + E(r.typeLabel) + '</b>' + (r.subtypeLabel && r.type === 'leave' ? '<small class="wp-sm">' + E(r.subtypeLabel) + '</small>' : '') + '</td><td>' + E(r.userName) + '</td><td>' + E(r.dept) + '</td><td>' + E(range(r)) + '</td><td>' + E(r.link) + '</td><td>' + chip(r.statusLabel, STATUS_CLS[r.status]) + (r.canDecide ? ' <em class="wp-mine">chờ anh/chị</em>' : '') + '</td><td>' + E(r.approverLabel) + '</td></tr>'; }).join('') || '<tr><td colspan="7" class="wp-none">Không có đơn nào.</td></tr>') + '</tbody></table></div>';
  }
  function tabForms() {
    var all = V.data.requests || [], f = V.reqFilter;
    var forMe = all.filter(function (r) { return r.canDecide; }), mine = all.filter(function (r) { return r.mine; });
    var filters = [['all', 'Tất cả', all.length]];
    if (V.data.me.isApprover || forMe.length) filters.push(['forme', 'Chờ tôi duyệt', forMe.length]);
    filters.push(['mine', 'Đơn của tôi', mine.length], ['pending', 'Chờ duyệt', all.filter(function (r) { return r.status === 'pending'; }).length], ['done', 'Đã duyệt / ghi nhận', all.filter(function (r) { return ['approved', 'recorded'].indexOf(r.status) >= 0; }).length], ['closed', 'Từ chối / huỷ', all.filter(function (r) { return ['rejected', 'cancelled'].indexOf(r.status) >= 0; }).length]);
    var list = all.filter(function (r) { return f === 'forme' ? r.canDecide : f === 'mine' ? r.mine : f === 'pending' ? r.status === 'pending' || r.status === 'need_info' : f === 'done' ? ['approved', 'recorded'].indexOf(r.status) >= 0 : f === 'closed' ? ['rejected', 'cancelled'].indexOf(r.status) >= 0 : true; });
    return '<div class="wp-tplstrip">' + FORM_TYPES.map(function (x) { return '<button class="wp-tplmini" data-wp="newreq" data-arg="' + x.k + '"><i class="wp-tpl-ic ' + x.c + '">' + I(x.ic, 17) + '</i>' + E(x.t) + '</button>'; }).join('') + '</div>' +
      card('Danh sách mẫu đơn & trạng thái', chip(list.length + ' đơn', 'blue'), '<div class="wp-filters">' + filters.map(function (x) { return '<button class="wp-fchip' + (f === x[0] ? ' on' : '') + '" data-wp="reqfilter" data-arg="' + x[0] + '">' + E(x[1]) + ' <small>' + x[2] + '</small></button>'; }).join('') + '</div>' + reqRows(list));
  }

  // ---------------------------------------------------------------- Lịch nghỉ công ty
  function calEvents() {
    var m = V.calMonth, c = V.calCache[m];
    if (c) return c;
    var first = m + '-01', last = addDays(addMonths(m, 1) + '-01', -1), t = today();
    if (V.data && first >= addDays(t, -31) && last <= addDays(t, 62)) return V.data.feed;
    if (!V.calLoading) { V.calLoading = m; api('/api/workplace/calendar?from=' + first + '&to=' + addDays(last, 7)).then(function (d) { V.calCache[m] = d.events; }).catch(function (e) { toast(e.message); V.calCache[m] = []; }).then(function () { V.calLoading = ''; paint(); }); }
    return V.data.feed || [];
  }
  function dayEvents(list, day) { return list.filter(function (e) { return e.start <= day && e.end >= day && (e.type !== 'leave' && e.type !== 'absence' || [0, 6].indexOf(dow(day)) < 0 || true); }); }
  function tabCalendar() {
    var list = calEvents(), m = V.calMonth, week = V.calView === 'week', t = today();
    var start, n;
    if (week) { var base = V.calDay || t; start = addDays(base, -((dow(base) + 6) % 7)); n = 7; }
    else { var f = m + '-01'; start = addDays(f, -((dow(f) + 6) % 7)); var last = addDays(addMonths(m, 1) + '-01', -1); n = Math.ceil(((Date.parse(last) - Date.parse(start)) / 864e5 + 1) / 7) * 7; }
    var cells = '';
    for (var i = 0; i < n; i++) {
      var day = addDays(start, i), ev = dayEvents(list, day), other = !week && day.slice(0, 7) !== m;
      var kind = ev.some(function (e) { return e.type === 'absence'; }) ? 'red' : ev.some(function (e) { return e.type === 'leave'; }) ? 'orange' : ev.some(function (e) { return e.type === 'trip'; }) ? 'blue' : ev.some(function (e) { return e.type === 'overtime'; }) ? 'green' : '';
      var holn = X.holidayOn ? X.holidayOn(day) : '';
      cells += '<button class="wp-cday ' + kind + (holn ? ' hol' : '') + (other ? ' other' : '') + (day === t ? ' is-today' : '') + (day === V.calDay ? ' sel' : '') + ([0, 6].indexOf(dow(day)) >= 0 ? ' wkend' : '') + '" data-wp="calday" data-arg="' + day + '"' + (holn ? ' title="' + E(holn) + '"' : '') + '><span>' + Number(day.slice(8)) + '</span>' + (holn ? '<b class="wp-holtag">' + E(holn) + '</b>' : '') + (ev.length ? '<em>' + ev.length + ' người</em><i></i>' : '') +
        (week ? '<div class="wp-cday-list">' + ev.map(function (e) { var l = feedLabel(e); return '<small class="' + l[1] + '">' + E(e.name) + '</small>'; }).join('') + '</div>' : '') + '</button>';
    }
    var label = week ? 'Tuần ' + dm(start) + ' – ' + dmy(addDays(start, 6)) : monthLabel(m);
    var tools = '<div class="wp-caltools"><div class="wp-calnav"><button class="wp-btn icon" data-wp="calnav" data-arg="-1" title="Trước">' + I('left', 16) + '</button><b>' + E(label) + '</b><button class="wp-btn icon" data-wp="calnav" data-arg="1" title="Sau">' + I('right', 16) + '</button><button class="wp-btn sm" data-wp="caltoday">Hôm nay</button></div><div class="wp-seg"><button class="' + (!week ? 'on' : '') + '" data-wp="calview" data-arg="month">Tháng</button><button class="' + (week ? 'on' : '') + '" data-wp="calview" data-arg="week">Tuần</button></div></div>';
    var grid = '<div class="wp-cal big' + (week ? ' week' : '') + '"><div class="wp-cal-h">' + ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div><div class="wp-cal-g">' + cells + '</div></div><div class="wp-legend"><span><i class="dot orange"></i>Nghỉ phép</span><span><i class="dot blue"></i>Công tác</span><span><i class="dot red"></i>Vắng mặt</span><span><i class="dot green"></i>Tăng ca</span><span><i class="dot hol"></i>Nghỉ lễ</span></div>';
    var sel = V.calDay || t, evs = dayEvents(list, sel).sort(function (a, b) { return a.type.localeCompare(b.type) || a.name.localeCompare(b.name, 'vi'); });
    var side = evs.map(function (e) {
      var days = e.end !== e.start ? Math.round((Date.parse(e.end) - Date.parse(e.start)) / 864e5) + 1 : 1;
      var lab = e.type === 'leave' ? (e.subtypeLabel || 'Nghỉ').replace('Nghỉ phép năm', 'Nghỉ phép') + (e.half ? (e.half === 'am' ? ' sáng' : ' chiều') : ' · ' + days + ' ngày') : e.type === 'trip' ? (e.place || 'Công tác') + ' · ' + days + ' ngày' : e.type === 'absence' ? 'Vắng mặt' + (e.half ? (e.half === 'am' ? ' sáng' : ' chiều') : '') : 'OT ' + e.startTime + '–' + e.endTime + (e.project ? ' · ' + e.project : '');
      return '<div class="wp-line">' + G.avatarHtml(e.name, 30) + '<span class="wp-line-name">' + E(e.name) + '<small>' + E(e.dept || '') + '</small></span>' + chip(lab, feedLabel(e)[1]) + '</div>';
    }).join('') || '<div class="wp-none">Không có ai nghỉ / công tác ngày ' + dmy(sel) + '.</div>';
    var selHol = X.holidayOn ? X.holidayOn(sel) : '';
    if (selHol) side = '<div class="wp-alert hol"><b>Nghỉ lễ:</b> ' + E(selHol) + ' – toàn công ty tự được tính đủ công.</div>' + side;
    return '<div class="wp-grid g-main">' + card('Lịch nghỉ của nhân sự', chip('Kết nối lịch công ty', 'green'), tools + grid) + card('Danh sách nghỉ / công tác theo ngày', chip(dmy(sel), 'gray'), side + '<div class="wp-btnrow"><button class="wp-btn" data-wp="opencal">' + I('calendar', 16) + 'Mở Lịch công ty</button><button class="wp-btn primary" data-wp="newreq" data-arg="leave">＋ Đơn xin nghỉ</button></div>') + '</div>' + (X.calExtra ? X.calExtra() : '');
  }

  // ---------------------------------------------------------------- Hồ sơ nhân sự
  function loadProfile() {
    var me = V.data && V.data.me; if (!me) return;
    var uid = V.profUser || me.id, m = V.profMonth || V.data.month;
    V.profLoading = true;
    if (me.manager && !V.people) api('/api/workplace/people').then(function (d) { V.people = d.people; paint(); }).catch(function () {});
    return api('/api/workplace/profile?user=' + encodeURIComponent(uid) + '&month=' + m).then(function (d) { V.prof = d; V.profErr = ''; }).catch(function (e) { V.profErr = e.message; }).then(function () { V.profLoading = false; paint(); });
  }
  function chartSvg(points, year) {
    var W = 640, H = 230, L = 34, R = 14, T = 22, B = 32, max = Math.max(4, Math.max.apply(null, points.map(function (p) { return p.count; })));
    max = Math.ceil(max / 4) * 4;
    var x = function (i) { return L + i * (W - L - R) / 11; }, y = function (v) { return T + (H - T - B) * (1 - v / max); };
    var pts = points.map(function (p, i) { return [x(i), y(p.count)]; });
    var path = 'M' + pts[0][0] + ',' + pts[0][1];
    for (var i = 0; i < pts.length - 1; i++) { var p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2; var c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]; c1[1] = Math.min(H - B, Math.max(T, c1[1])); c2[1] = Math.min(H - B, Math.max(T, c2[1])); path += ' C' + c1.join(',') + ' ' + c2.join(',') + ' ' + p2.join(','); }
    var grid = ''; for (var g = 0; g <= 4; g++) { var gy = y(max * g / 4); grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '"/><text x="' + (L - 8) + '" y="' + (gy + 4) + '" text-anchor="end">' + (max * g / 4) + '</text>'; }
    var labels = points.map(function (p, i) { return '<text x="' + x(i) + '" y="' + (H - 10) + '" text-anchor="middle">T' + (i + 1) + '</text>'; }).join('');
    var dots = pts.map(function (p, i) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.5"><title>Tháng ' + (i + 1) + ': ' + points[i].count + ' lần (' + points[i].minutes + ' phút)</title></circle>'; }).join('');
    return '<div class="wp-chart" data-max="' + max + '"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Số lần đi muộn / về sớm theo tháng năm ' + E(year) + '"><g class="grid">' + grid + '</g><g class="lab">' + labels + '</g><path class="area" d="' + path + ' L' + x(11) + ',' + (H - B) + ' L' + x(0) + ',' + (H - B) + ' Z"/><path class="line" d="' + path + '"/><g class="dots">' + dots + '</g><line class="hover" x1="0" x2="0" y1="' + T + '" y2="' + (H - B) + '" style="display:none"/></svg><div class="wp-tip" style="display:none"></div></div>';
  }
  function tabProfile() {
    var d = V.data, me = d.me, p = V.prof;
    if (!p && !V.profLoading && !V.profErr) setTimeout(loadProfile, 0);
    var picker = (me.manager ? '<select class="wp-in sm" data-wp-change="profuser" aria-label="Chọn nhân sự">' + (V.people || [me]).map(function (x) { return '<option value="' + x.id + '"' + (x.id === (V.profUser || me.id) ? ' selected' : '') + '>' + E(x.name) + ' · ' + E(x.deptLabel || '') + '</option>'; }).join('') + '</select>' : '') +
      '<input type="month" class="wp-in sm" data-wp-change="profmonth" value="' + E(V.profMonth || d.month) + '" aria-label="Kỳ công">';
    if (!p) return card('Hồ sơ nhân sự', '<div class="wp-hpick">' + picker + '</div>', V.profErr ? '<div class="wp-none">' + E(V.profErr) + '</div>' : '<div class="wp-empty"><div class="wp-spin"></div>Đang tải hồ sơ…</div>');
    var u = p.person, s = p.summary;
    var info = '<div class="wp-prof"><div class="wp-prof-av">' + G.avatarHtml(u.name, 84) + '</div><div class="wp-prof-main"><h2>' + E(u.name) + '</h2><p>' + E([u.deptLabel, u.title || u.roleTitle, 'Goku Agency'].filter(Boolean).join(' · ')) + '</p>' +
      '<div class="wp-tags"><span>Mã NV: <b>' + E(u.code || '—') + '</b></span><span>Bộ phận: <b>' + E(u.deptLabel || '—') + '</b></span><span>Ca làm: <b>' + E(u.shift) + ' ' + E(u.shiftStart) + '–' + E(u.shiftEnd) + '</b></span><span>Ngày vào làm: <b>' + E(u.hireDate ? dmy(u.hireDate) : '—') + '</b></span>' + (u.exempt ? '<span class="wp-extag">Miễn chấm công' + (u.exemptFrom ? ' từ <b>' + E(dmy(u.exemptFrom)) + '</b>' : '') + (u.exemptNote ? ' · ' + E(u.exemptNote) : '') + '</span>' : '') + '</div></div>' +
      (d.me.canConfig ? '<button class="wp-btn sm" data-wp="editprofile">' + I('edit', 15) + 'Sửa hồ sơ</button>' : '') + '</div>';
    var met = '<div class="wp-metrics">' + [['Tổng công hưởng lương', nf(s.credit, 1)], ['Tổng giờ làm thêm', nf(s.otHours, 1)], ['Đi muộn / về sớm', nf(s.lateEarly) + ' lần · ' + nf(s.lateMin) + ' phút'], ['Tổng số ngày nghỉ', nf(s.leaveDays)]].map(function (x) { return '<div class="wp-metric"><span>' + E(x[0]) + '</span><b>' + E(x[1]) + '</b></div>'; }).join('') + '</div>';
    var total = p.chart.reduce(function (a, c) { return a + c.count; }, 0);
    return card('Hồ sơ nhân sự', '<div class="wp-hpick">' + picker + '</div>', info + met +
      '<div class="wp-grid g-prof">' + card('Tình hình đi muộn / về sớm theo thời gian', chip('Năm ' + p.year + ' · ' + total + ' lần', 'orange'), chartSvg(p.chart, p.year)) +
      card('Bảng công chi tiết · ' + monthLabel(p.month).toLowerCase(), chip('Bấm ngày để xem chi tiết', 'green'), miniCal(p.days, { drill: true })) + '</div>' +
      (me.manager || p.person.id === me.id ? '<div class="wp-btnrow">' + (p.person.id === me.id ? '<button class="wp-btn" data-wp="export" data-arg="me">' + I('download', 16) + 'Xuất bảng công của tôi</button>' : '') + (me.canExportAll ? '<button class="wp-btn" data-wp="export" data-arg="all">' + I('download', 16) + 'Xuất bảng chấm công toàn công ty</button>' : '') + '</div>' : ''), 'wp-profcard');
  }
  function bindChart() {
    var box = document.querySelector('.wp52 .wp-chart'); if (!box || box.dataset.bound) return; box.dataset.bound = '1';
    var svg = box.querySelector('svg'), tip = box.querySelector('.wp-tip'), line = svg.querySelector('.hover');
    var pts = V.prof && V.prof.chart; if (!pts) return;
    svg.addEventListener('mousemove', function (e) {
      var r = svg.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * 640, i = Math.max(0, Math.min(11, Math.round((vx - 34) / ((640 - 48) / 11)))), px = 34 + i * (640 - 48) / 11;
      line.setAttribute('x1', px); line.setAttribute('x2', px); line.style.display = '';
      tip.textContent = 'Tháng ' + (i + 1) + ': ' + pts[i].count + ' lần'; tip.style.display = ''; tip.style.left = (px / 640 * 100) + '%';
    });
    svg.addEventListener('mouseleave', function () { line.style.display = 'none'; tip.style.display = 'none'; });
  }

  // ---------------------------------------------------------------- Cấu hình
  function tabConfig() {
    var d = V.data, c = V.cfg || d.config, edit = d.me.canConfig, dis = edit ? '' : ' disabled';
    var o = c.offices[0] || {};
    var inp = function (label, key, val, extra, full) { return '<label class="wp-f' + (full ? ' full' : '') + '"><span>' + E(label) + '</span><input class="wp-in" data-wpk="' + key + '" value="' + E(val == null ? '' : val) + '"' + (extra || '') + dis + '></label>'; };
    var sel = function (label, key, val, opts) { return '<label class="wp-f"><span>' + E(label) + '</span><select class="wp-in" data-wpk="' + key + '"' + dis + '>' + opts.map(function (x) { return '<option value="' + E(x[0]) + '"' + (String(x[0]) === String(val) ? ' selected' : '') + '>' + E(x[1]) + '</option>'; }).join('') + '</select></label>'; };
    var extra = c.offices.slice(1).map(function (x, i) {
      var k = 'offices.' + (i + 1) + '.';
      return '<div class="wp-office"><div class="wp-office-h"><b>Văn phòng ' + (i + 2) + '</b>' + (edit ? '<button class="wp-btn sm" data-wp="cfgloc" data-arg="' + (i + 1) + '">' + I('target', 15) + 'Lấy vị trí hiện tại</button><button class="wp-btn sm danger" data-wp="cfgdel" data-arg="' + (i + 1) + '">Xoá</button>' : '') + '</div><div class="wp-form2">' + inp('Tên', k + 'name', x.name) + inp('Địa chỉ', k + 'address', x.address) + inp('Vĩ độ (lat)', k + 'lat', x.lat, ' inputmode="decimal"') + inp('Kinh độ (lng)', k + 'lng', x.lng, ' inputmode="decimal"') + inp('Bán kính hợp lệ (mét)', k + 'radius', x.radius, ' type="number" min="20" max="5000"') + '</div></div>';
    }).join('');
    var left = '<div class="wp-form2">' + inp('Địa chỉ văn phòng chính', 'offices.0.address', o.address, ' placeholder="Số nhà, đường, phường, thành phố"') + inp('Bán kính hợp lệ (mét)', 'offices.0.radius', o.radius, ' type="number" min="20" max="5000"') +
      inp('Vĩ độ (lat)', 'offices.0.lat', o.lat, ' inputmode="decimal" placeholder="VD: 10.78727"') + inp('Kinh độ (lng)', 'offices.0.lng', o.lng, ' inputmode="decimal" placeholder="VD: 106.75988"') +
      inp('Tên văn phòng', 'offices.0.name', o.name) + '<div class="wp-f"><span>Toạ độ</span>' + (edit ? '<button class="wp-btn" data-wp="cfgloc" data-arg="0">' + I('target', 16) + 'Lấy vị trí hiện tại</button>' : '<input class="wp-in" disabled value="' + (o.lat != null ? E(o.lat + ', ' + o.lng) : 'Chưa nhập') + '">') + '</div>' +
      sel('Cho phép điểm công tác', 'allowTrip', c.allowTrip ? '1' : '0', [['1', 'Có – đơn công tác đã duyệt được chấm công ngoài văn phòng'], ['0', 'Không']]) + sel('Bắt buộc duyệt đơn check-in/out', 'requireAdjustApproval', c.requireAdjustApproval ? '1' : '0', [['1', 'Có'], ['0', 'Không – ghi nhận ngay']]) +
      sel('Xuất dữ liệu cho HCNS', 'exportFormat', c.exportFormat, [['csv', 'CSV (mở bằng Excel)'], ['xlsx', 'Excel (.xlsx)']]) + '<div class="wp-f"><span>Văn phòng khác</span>' + (edit ? '<button class="wp-btn" data-wp="cfgadd">＋ Thêm văn phòng / chi nhánh</button>' : '<input class="wp-in" disabled value="' + (c.offices.length - 1) + ' văn phòng">') + '</div>' +
      (c.note !== undefined ? '<label class="wp-f full"><span>Ghi chú cấu hình</span><textarea class="wp-in" rows="3" data-wpk="note"' + dis + ' placeholder="VD: quy định chấm công, trường hợp đặc biệt…">' + E(c.note || '') + '</textarea></label>' : '') + '</div>' + extra +
      '<div class="wp-btnrow end"><button class="wp-btn" data-wp="cfgtest">' + I('pin', 16) + 'Xem thử kiểm tra GPS</button>' + (edit ? '<button class="wp-btn primary" data-wp="cfgsave">Lưu cấu hình</button>' : '') + '</div>';
    var days = [1, 2, 3, 4, 5, 6, 0];
    var right = '<div class="wp-form2">' + inp('Tên ca', 'shiftName', c.shiftName) + inp('Cho phép đi muộn (phút)', 'graceMin', c.graceMin, ' type="number" min="0" max="120"') + inp('Giờ vào ca', 'shiftStart', c.shiftStart, ' type="time"') + inp('Giờ tan ca', 'shiftEnd', c.shiftEnd, ' type="time"') +
      '<div class="wp-f full"><span>Ngày làm việc trong tuần</span><div class="wp-daypick">' + days.map(function (n) { return '<button class="' + (c.workDays.indexOf(n) >= 0 ? 'on' : '') + '" data-wp="cfgday" data-arg="' + n + '"' + dis + '>' + WD[n] + '</button>'; }).join('') + '</div></div>' +
      inp('Số ngày phép năm', 'annualLeave', c.annualLeave, ' type="number" min="0" max="60" step="0.5"') + '</div>' +
      '<div class="wp-rows">' + [['Đi muộn', 'Check-in sau ' + c.shiftStart + (Number(c.graceMin) ? ' + ' + c.graceMin + ' phút' : '')], ['Về sớm', 'Check-out trước ' + c.shiftEnd], ['Công hưởng lương', 'Ngày đi làm (đi muộn / về sớm → công lẻ) + công tác + nghỉ có lương + ngày lễ + miễn chấm công'], ['Ca riêng', 'Đặt trong Hồ sơ nhân sự → Sửa hồ sơ']].map(function (r) { return '<div class="wp-row"><span>' + E(r[0]) + '</span><b class="soft">' + E(r[1]) + '</b></div>'; }).join('') + '</div>' +
      (c.updatedBy ? '<p class="wp-note">Cập nhật lần cuối bởi ' + E(c.updatedBy) + (c.updatedAt ? ' · ' + E(String(c.updatedAt).slice(0, 16)) : '') + '</p>' : '') + (edit ? '<div class="wp-btnrow end"><button class="wp-btn primary" data-wp="cfgsave">Lưu cấu hình</button></div>' : '');
    return '<div class="wp-grid g-main">' + card('Cấu hình chấm công', chip(edit ? 'Bắt GPS theo địa chỉ văn phòng' : 'Chỉ xem', edit ? 'blue' : 'gray'), left) + card('Ca làm & ngày phép', chip('Áp dụng toàn công ty', 'green'), right) + '</div>' + (X.cfgExtra ? X.cfgExtra(c, edit) : '');
  }
  function setPath(obj, path, val) { var ks = path.split('.'), o = obj; for (var i = 0; i < ks.length - 1; i++) o = o[ks[i]]; o[ks[ks.length - 1]] = val; }

  // ---------------------------------------------------------------- vẽ
  function paint() {
    if (curPage() !== PAGE) return;
    var main = document.querySelector('main .content'); if (!main) return;
    var ae = document.activeElement, keep = ae && main.contains(ae) && ae.getAttribute && ae.getAttribute('data-wpk'), pos = keep && ae.selectionStart;
    main.classList.add('wp52-content');
    var keepScroll = {}; main.querySelectorAll('[data-keep-scroll]').forEach(function (el) { keepScroll[el.getAttribute('data-keep-scroll')] = [el.scrollLeft, el.scrollTop]; });
    main.innerHTML = '<div class="wp52">' + view() + '</div>';
    main.querySelectorAll('[data-keep-scroll]').forEach(function (el) { var k = keepScroll[el.getAttribute('data-keep-scroll')]; if (k) { el.scrollLeft = k[0]; el.scrollTop = k[1]; } });
    if (X.afterPaint) X.afterPaint(main);
    if (keep) { var el = main.querySelector('[data-wpk="' + keep + '"]'); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) {} } }
    bindChart();
    if (V.pendingOpen && V.data) { var id = V.pendingOpen; V.pendingOpen = 0; setTimeout(function () { openRequest(id); }, 0); }
  }
  function navButton() {
    var b = document.createElement('button');
    b.className = 'nav wp52-nav' + (curPage() === PAGE ? ' active' : '');
    b.setAttribute('onclick', "goto('workplace')"); // khoá trang cho "Thứ tự menu" (v51/admin.js đọc goto('…'))
    b.innerHTML = '<span class="navicon">' + I('building', 18).replace('wp-ic', 'wp-ic g463-ic') + '</span><span>Nơi làm việc</span>' + (V.badge ? '<span class="navBadge wp52-badge" title="Đơn chờ anh/chị duyệt">' + V.badge + '</span>' : '');
    return b;
  }
  function addNav() {
    var side = document.querySelector('.side'); if (!side) return;
    if (!side.querySelector('.wp52-nav')) {
      var navs = Array.prototype.slice.call(side.querySelectorAll('.nav'));
      var after = navs.filter(function (x) { return /Lịch công ty/.test(x.textContent); })[0] || navs.filter(function (x) { return /Việc cần làm|Công việc/.test(x.textContent); })[0];
      var b = navButton();
      if (after && after.parentNode) after.parentNode.insertBefore(b, after.nextSibling); else (side.querySelector('.g34-side-scroll') || side).appendChild(b);
    }
    var bottom = document.querySelector('.mobileBottomNav');
    if (bottom && !bottom.querySelector('.wp52-bot')) {
      var m = document.createElement('button'); m.className = 'wp52-bot g47-botnav' + (curPage() === PAGE ? ' active' : '');
      m.innerHTML = '<span>' + I('building', 20) + '</span><small>Nơi làm việc</small>' + (V.badge ? '<b class="wp52-botbadge">' + V.badge + '</b>' : '');
      m.onclick = function () { goto(PAGE); };
      var cal = Array.prototype.slice.call(bottom.children).filter(function (x) { return /Lịch/.test(x.textContent); })[0];
      if (cal) bottom.insertBefore(m, cal.nextSibling); else bottom.appendChild(m);
    }
  }
  function paintBadge() {
    document.querySelectorAll('.wp52-nav').forEach(function (b) {
      var x = b.querySelector('.wp52-badge');
      if (!V.badge) { if (x) x.remove(); return; }
      if (!x) { x = document.createElement('span'); x.className = 'navBadge wp52-badge'; x.title = 'Đơn chờ anh/chị duyệt'; b.appendChild(x); }
      x.textContent = V.badge;
    });
    document.querySelectorAll('.wp52-bot').forEach(function (b) { var x = b.querySelector('.wp52-botbadge'); if (!V.badge) { if (x) x.remove(); return; } if (!x) { x = document.createElement('b'); x.className = 'wp52-botbadge'; b.appendChild(x); } x.textContent = V.badge; });
  }

  // ---------------------------------------------------------------- hộp thoại: tạo / sửa đơn
  function field(label, html, full) { return '<label class="wp-f' + (full ? ' full' : '') + '"><span>' + E(label) + '</span>' + html + '</label>'; }
  function projectOptions() {
    var names = []; try { (state.projects || []).forEach(function (p) { if (p && p.name && names.indexOf(p.name) < 0) names.push(p.name); }); } catch (e) {}
    return '<datalist id="wp-projects">' + names.slice(0, 200).map(function (n) { return '<option value="' + E(n) + '">'; }).join('') + '</datalist>';
  }
  function openForm(type, req) {
    if (!type) {
      G.modal('<div class="wp-modal"><div class="wp-mh"><div><span class="wp-eyebrow">NƠI LÀM VIỆC · TẠO ĐƠN</span><h2>Chọn mẫu đơn</h2></div><button class="wp-x" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' + templates() + '</div>', true);
      return;
    }
    var f = TYPE_OF[type], r = req || {}, t = today(), d = V.data || {}, an = d.annual;
    var dateIn = function (key, val, label) { return field(label, '<input type="date" class="wp-in" name="' + key + '" value="' + E(val || '') + '">'); };
    var timeIn = function (key, val, label) { return field(label, '<input type="time" class="wp-in" name="' + key + '" value="' + E(val || '') + '">'); };
    var halfSel = '<select class="wp-in" name="half"><option value="">Cả ngày</option><option value="am"' + (r.half === 'am' ? ' selected' : '') + '>Buổi sáng</option><option value="pm"' + (r.half === 'pm' ? ' selected' : '') + '>Buổi chiều</option></select>';
    var reason = function (label, ph) { return field(label || 'Lý do', '<textarea class="wp-in" name="reason" rows="3" maxlength="2000" placeholder="' + E(ph || '') + '">' + E(r.reason || '') + '</textarea>', true); };
    var body = '', info = '';
    if (type === 'leave') {
      body = field('Loại nghỉ', '<select class="wp-in" name="subtype">' + LEAVE_TYPES.map(function (x) { return '<option value="' + x[0] + '"' + (r.subtype === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>') + field('Buổi (khi nghỉ 1 ngày)', halfSel) + dateIn('start', r.start || nextWork(t), 'Từ ngày') + dateIn('end', r.end || r.start || nextWork(t), 'Đến ngày') + reason('Lý do', 'VD: việc gia đình');
      if (an) info = 'Phép năm còn lại: <b>' + nf(Math.max(0, an.total - an.used)) + ' / ' + nf(an.total) + ' ngày</b> (đã tính cả đơn đang chờ duyệt). Đơn được duyệt sẽ tự lên Lịch công ty.';
    } else if (type === 'overtime') {
      body = dateIn('start', r.start || t, 'Ngày tăng ca') + field('Dự án (tuỳ chọn)', '<input class="wp-in" name="project" list="wp-projects" maxlength="160" placeholder="Chọn hoặc nhập tên dự án" value="' + E(r.project || '') + '">' + projectOptions()) + timeIn('startTime', r.startTime || '18:00', 'Từ giờ') + timeIn('endTime', r.endTime || '21:00', 'Đến giờ') + reason('Nội dung công việc', 'VD: hoàn thiện render để bàn giao');
      info = 'Giờ tăng ca được tính vào bảng công sau khi trưởng bộ phận / HCNS duyệt.';
    } else if (type === 'adjust') {
      body = dateIn('start', r.start || t, 'Ngày cần điều chỉnh') + '<span></span>' + timeIn('startTime', r.startTime || '', 'Giờ check-in thực tế') + timeIn('endTime', r.endTime || '', 'Giờ check-out thực tế') + reason('Lý do', 'VD: quên check-in, mất GPS, điện thoại hết pin');
      info = d.config && d.config.requireAdjustApproval === false ? 'Đơn được ghi nhận ngay vào bảng công (không cần duyệt).' : 'Sau khi được duyệt, giờ vào / ra sẽ được ghi nhận vào bảng công (trạng thái "Đã ghi nhận").';
    } else if (type === 'trip') {
      body = dateIn('start', r.start || t, 'Từ ngày') + dateIn('end', r.end || r.start || t, 'Đến ngày') + field('Địa điểm công tác', '<input class="wp-in" name="place" maxlength="200" placeholder="VD: Khảo sát Huế, TT Capital · site tour" value="' + E(r.place || '') + '">', true) +
        field('Vĩ độ (tuỳ chọn)', '<input class="wp-in" name="lat" inputmode="decimal" value="' + E(r.lat == null ? '' : r.lat) + '">') + field('Kinh độ (tuỳ chọn)', '<input class="wp-in" name="lng" inputmode="decimal" value="' + E(r.lng == null ? '' : r.lng) + '">') +
        '<div class="wp-f full"><button class="wp-btn sm" type="button" data-wp="formloc">' + I('target', 15) + 'Lấy vị trí hiện tại làm điểm công tác</button></div>' + reason('Nội dung công tác', 'VD: họp khách, khảo sát hiện trường');
      info = 'Ngày công tác đã duyệt: chấm công GPS ở bất kỳ đâu được tính "Theo điểm công tác" và tự lên Lịch công ty.';
    } else if (type === 'absence') {
      body = dateIn('start', r.start || t, 'Ngày vắng mặt') + field('Buổi', halfSel) + reason('Lý do', 'VD: đột xuất, mất kết nối, tai nạn');
      info = 'Vắng mặt có đơn được duyệt không tính là "không chấm công" và hiện trên Lịch công ty.';
    } else if (type === 'expense') {
      body = dateIn('start', r.start || t, 'Ngày chi') + field('Số tiền (đ)', '<input class="wp-in" name="amount" type="number" min="1000" step="1000" value="' + E(r.amount || '') + '">') + field('Nội dung chi', '<input class="wp-in" name="title" maxlength="160" placeholder="VD: Taxi đi khảo sát" value="' + E(r.title || '') + '">', true) + field('Dự án (tuỳ chọn)', '<input class="wp-in" name="project" list="wp-projects" maxlength="160" value="' + E(r.project || '') + '">' + projectOptions(), true) + reason('Ghi chú', '');
      info = 'Đề xuất chi được lưu với trạng thái "Chờ tích hợp" – sẽ chuyển sang phân hệ Kế toán khi tích hợp.';
    }
    G.modal('<form class="wp-modal" data-wp-form="' + type + '" data-id="' + (r.id || '') + '" novalidate><div class="wp-mh"><div class="wp-mh-l"><i class="wp-tpl-ic ' + f.c + '">' + I(f.ic, 20) + '</i><div><span class="wp-eyebrow">' + (r.id ? 'SỬA / BỔ SUNG ĐƠN #' + r.id : 'TẠO ĐƠN MỚI') + '</span><h2>' + E(f.t) + '</h2></div></div><button class="wp-x" type="button" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' +
      (r.decisionNote && r.status === 'need_info' ? '<div class="wp-alert red"><b>Yêu cầu bổ sung từ ' + E(r.decidedName) + ':</b> ' + E(r.decisionNote) + '</div>' : '') +
      '<div class="wp-form2">' + body + '</div>' + (info ? '<p class="wp-note">' + info + '</p>' : '') + '<p class="wp-err" id="wp-form-err"></p>' +
      '<div class="wp-btnrow end"><button class="wp-btn" type="button" data-wp="close">Huỷ</button><button class="wp-btn primary" type="submit">' + (r.id ? 'Gửi lại' : type === 'expense' ? 'Lưu đề xuất' : 'Gửi đơn') + '</button></div></form>', true);
  }
  function submitForm(form) {
    var type = form.getAttribute('data-wp-form'), id = form.getAttribute('data-id'), body = { type: type };
    Array.prototype.forEach.call(form.elements, function (el) { if (el.name) body[el.name] = el.value.trim(); });
    if (type === 'leave' && body.half && body.end && body.end !== body.start) body.half = '';
    var err = form.querySelector('#wp-form-err'), btn = form.querySelector('button[type=submit]');
    btn.disabled = true; err.textContent = '';
    api(id ? '/api/workplace/requests/' + id : '/api/workplace/requests', { method: id ? 'PUT' : 'POST', body: body }).then(function (d) {
      G.closeModal(); toast(d.request.status === 'waiting' ? 'Đã lưu đề xuất chi (chờ tích hợp kế toán).' : d.request.status === 'recorded' ? 'Đã ghi nhận vào bảng công.' : 'Đã gửi đơn – chờ ' + (d.request.approvers.join(', ') || 'HCNS') + ' duyệt.');
      refresh();
    }).catch(function (e) { err.textContent = e.message; btn.disabled = false; });
  }

  // ---------------------------------------------------------------- hộp thoại: chi tiết đơn & duyệt
  function findReq(id) { return ((V.data && V.data.requests) || []).concat((V.prof && V.prof.requests) || []).filter(function (r) { return String(r.id) === String(id); })[0]; }
  function openRequest(id) {
    var r = findReq(id);
    if (!r) { api('/api/workplace/requests/' + encodeURIComponent(id)).then(function (d) { showRequest(d.request); }).catch(function (e) { toast(e.message); }); return; }
    showRequest(r);
  }
  function showRequest(r) {
    var f = TYPE_OF[r.type] || FORM_TYPES[0];
    var rows = [['Người gửi', r.userName + (r.dept ? ' · ' + r.dept : '')], ['Thời gian', range(r)]];
    if (r.type === 'leave') rows.push(['Loại nghỉ', r.subtypeLabel + ' · ' + nf(r.days) + ' ngày']);
    if (r.type === 'overtime') rows.push(['Số giờ', nf(r.hours) + ' giờ' + (r.project ? ' · ' + r.project : '')]);
    if (r.type === 'adjust') rows.push(['Giờ điều chỉnh', (r.startTime ? 'Vào ' + r.startTime : '') + (r.endTime ? (r.startTime ? ' · ' : '') + 'Ra ' + r.endTime : '')]);
    if (r.type === 'trip') rows.push(['Địa điểm', r.place + (r.lat != null ? ' (' + r.lat + ', ' + r.lng + ')' : '')]);
    if (r.type === 'expense') rows.push(['Số tiền', money(r.amount)], ['Nội dung chi', r.title + (r.project ? ' · ' + r.project : '')]);
    rows.push(['Liên kết', r.link], [r.status === 'pending' ? 'Người duyệt' : 'Duyệt bởi', r.approverLabel + (r.decidedAt ? ' · ' + new Date(r.decidedAt).toLocaleString('vi-VN') : '')]);
    var hist = (r.history || []).map(function (h) { return '<li><b>' + E(h.by) + '</b> · ' + E(h.text) + '<small>' + (h.at ? new Date(h.at.replace(' ', 'T') + (/Z|\+/.test(h.at) ? '' : 'Z')).toLocaleString('vi-VN') : '') + '</small></li>'; }).join('');
    var acts = '';
    if (r.canDecide) acts = '<label class="wp-f full"><span>Ghi chú duyệt (bắt buộc khi yêu cầu bổ sung)</span><textarea class="wp-in" id="wp-decide-note" rows="2" maxlength="1000"></textarea></label><p class="wp-err" id="wp-decide-err"></p><div class="wp-btnrow end"><button class="wp-btn danger" data-wp="decide" data-arg="reject">' + I('x', 15) + 'Từ chối</button><button class="wp-btn" data-wp="decide" data-arg="need_info">Yêu cầu bổ sung</button><button class="wp-btn primary" data-wp="decide" data-arg="approve">' + I('check', 15) + 'Duyệt</button></div>';
    var own = (r.canEdit ? '<button class="wp-btn" data-wp="editreq">' + I('edit', 15) + (r.status === 'need_info' ? 'Bổ sung & gửi lại' : 'Sửa đơn') + '</button>' : '') + (r.canCancel ? '<button class="wp-btn danger" data-wp="cancelreq">Huỷ đơn</button>' : '');
    G.modal('<div class="wp-modal" data-req="' + r.id + '"><div class="wp-mh"><div class="wp-mh-l"><i class="wp-tpl-ic ' + f.c + '">' + I(f.ic, 20) + '</i><div><span class="wp-eyebrow">ĐƠN #' + r.id + '</span><h2>' + E(r.typeLabel) + '</h2></div></div><div class="wp-mh-r">' + chip(r.statusLabel, STATUS_CLS[r.status]) + '<button class="wp-x" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div></div>' +
      '<div class="wp-kv">' + rows.map(function (x) { return '<div><span>' + E(x[0]) + '</span><b>' + E(x[1]) + '</b></div>'; }).join('') + '</div>' +
      (r.reason ? '<div class="wp-quote"><span>' + (r.type === 'expense' ? 'Ghi chú' : 'Lý do') + '</span>' + E(r.reason) + '</div>' : '') +
      (r.decisionNote ? '<div class="wp-alert ' + (r.status === 'approved' || r.status === 'recorded' ? 'green' : 'red') + '"><b>' + E(r.decidedName) + ':</b> ' + E(r.decisionNote) + '</div>' : '') +
      (hist ? '<details class="wp-hist"><summary>Lịch sử đơn (' + (r.history || []).length + ')</summary><ul>' + hist + '</ul></details>' : '') + acts + (own ? '<div class="wp-btnrow end">' + own + '</div>' : '') + '</div>', true);
    V.openReq = r;
  }
  function decide(action, btn) {
    var r = V.openReq; if (!r) return;
    var note = (document.getElementById('wp-decide-note') || {}).value || '', err = document.getElementById('wp-decide-err');
    if (action === 'need_info' && !note.trim()) { if (err) err.textContent = 'Nhập nội dung cần bổ sung.'; return; }
    btn.disabled = true;
    api('/api/workplace/requests/' + r.id + '/decide', { method: 'POST', body: { action: action, note: note.trim() } }).then(function (d) {
      G.closeModal(); toast(action === 'approve' ? 'Đã duyệt ' + r.typeLabel.toLowerCase() + ' của ' + r.userName + '.' : action === 'reject' ? 'Đã từ chối đơn.' : 'Đã yêu cầu bổ sung.');
      try { if (typeof state !== 'undefined' && Array.isArray(state.tasks)) { var t = state.tasks.filter(function (x) { return String(x.id) === 'wp_req_' + r.id; })[0]; if (t && server) t.done = true; } } catch (e) {}
      refresh(); loadSummary();
      if (curPage() === 'tasks') try { render(); } catch (e) {}
    }).catch(function (e) { if (err) err.textContent = e.message; btn.disabled = false; });
  }

  // ---------------------------------------------------------------- GPS / chấm công
  function getPos() {
    return new Promise(function (res, rej) {
      if (!navigator.geolocation) return rej(new Error('Thiết bị / trình duyệt không hỗ trợ định vị GPS. Gửi đơn Check-in/Check-out bù để HCNS ghi nhận.'));
      if (window.isSecureContext === false) return rej(new Error('Trình duyệt chỉ cho lấy vị trí GPS trên kết nối bảo mật (https). Liên hệ Admin, hoặc gửi đơn Check-in/Check-out bù.'));
      navigator.geolocation.getCurrentPosition(function (p) { res({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy || 0) }); }, function (e) {
        rej(new Error(e.code === 1 ? 'Anh/chị đã từ chối quyền truy cập vị trí. Bật lại quyền Vị trí cho trang CRM trong cài đặt trình duyệt, hoặc gửi đơn Check-in/Check-out bù.' : e.code === 3 ? 'Hết thời gian lấy vị trí GPS. Bật định vị chính xác rồi thử lại, hoặc gửi đơn Check-in/Check-out bù.' : 'Không lấy được vị trí GPS. Kiểm tra định vị của thiết bị, hoặc gửi đơn Check-in/Check-out bù.'));
      }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    });
  }
  function gpsFail(e) {
    G.modal('<div class="wp-modal"><div class="wp-mh"><div class="wp-mh-l"><i class="wp-tpl-ic red">' + I('pin', 20) + '</i><div><span class="wp-eyebrow">CHẤM CÔNG GPS</span><h2>Chưa lấy được vị trí</h2></div></div><button class="wp-x" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div><p class="wp-p">' + E(e.message) + '</p><div class="wp-btnrow end"><button class="wp-btn" data-wp="close">Đóng</button><button class="wp-btn primary" data-wp="newreq" data-arg="adjust">Gửi đơn Check-in/Check-out bù</button></div></div>');
  }
  function doCheck(kind) {
    if (V.busy) return;
    V.busy = kind; paint();
    getPos().then(function (pos) {
      return api('/api/workplace/checkin', { method: 'POST', body: { kind: kind, lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy, task: V.ck.task, note: V.ck.note } }).then(function (d) {
        V.lastLoc = { status: d.status, distance: d.distance, office: d.office };
        toast(d.message); V.ck = { task: '', note: '' };
        if (d.status === 'outside') G.ask(d.message + '\n\nGửi đơn công tác hoặc đơn Check-in/Check-out bù ngay?', { title: 'Ngoài vùng hợp lệ', ok: 'Gửi đơn bù', cancel: 'Để sau' }).then(function (y) { if (y) openForm('adjust'); });
      });
    }).catch(function (e) { if (e.status) toast(e.message); else gpsFail(e); }).then(function () { V.busy = ''; return refresh(); });
  }
  function download(scope) {
    var month = (V.tab === 'profile' && V.profMonth) || (V.data && V.data.month) || today().slice(0, 7);
    var fmt = scope === 'all' ? ((V.data && V.data.config.exportFormat) || 'csv') : 'csv';
    var save = function (blob, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800); };
    if (scope === 'all' && X.exportAll) return X.exportAll(fmt, month);
    if (!server) { var x = G.wp52DemoExport && G.wp52DemoExport(scope, month); if (!x) return toast('Không có quyền xuất bảng công toàn công ty.'); save(new Blob([x.text], { type: 'text/csv;charset=utf-8' }), x.name); toast('Đã xuất ' + x.name + (fmt === 'xlsx' ? ' (bản xem thử xuất CSV)' : '')); return; }
    fetch('/api/workplace/export?month=' + month + '&scope=' + scope + '&format=' + fmt, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (d) { throw new Error(d.error || 'Không xuất được bảng công (' + r.status + ').'); });
      var cd = r.headers.get('Content-Disposition') || '', name = (/filename="([^"]+)"/.exec(cd) || [])[1] || ('bang-cong-' + month + '.' + fmt);
      return r.blob().then(function (b) { save(b, name); toast('Đã xuất ' + name); });
    }).catch(function (e) { toast(e.message); });
  }
  function dayInfo(day) {
    var p = V.prof; if (!p) return;
    var d = p.days.filter(function (x) { return x.day === day; })[0]; if (!d) return;
    var a = d.att, reqs = (p.requests || []).filter(function (r) { return d.requestIds.indexOf(r.id) >= 0; });
    var rows = [['Ngày', WD[d.dow] + ', ' + dmy(day)], ['Phân loại', d.label || (d.kind === 'future' ? 'Chưa đến ngày' : d.kind === 'off' ? 'Ngày nghỉ' : '—')], ['Công', nf(d.credit, 1)]];
    if (a) rows.push(['Giờ vào', a.checkIn || '—'], ['Giờ ra', a.checkOut || '—'], ['Địa điểm', a.place || '—'], ['Hình thức', a.method], ['Kết quả', a.result + (a.inDist != null ? ' · cách văn phòng ' + a.inDist + ' m' : '')]);
    if (a && (a.lateMin || a.earlyMin)) rows.push(['Đi muộn / về sớm', (a.lateMin ? 'Muộn ' + a.lateMin + ' phút' : '') + (a.lateMin && a.earlyMin ? ' · ' : '') + (a.earlyMin ? 'Sớm ' + a.earlyMin + ' phút' : '')]);
    if (d.otHours) rows.push(['Tăng ca', nf(d.otHours) + ' giờ']);
    if (a && a.task) rows.push(['Công việc', a.task]);
    if (a && a.note) rows.push(['Ghi chú', a.note]);
    G.modal('<div class="wp-modal"><div class="wp-mh"><div class="wp-mh-l"><i class="wp-tpl-ic ' + ({ green: 'green', blue: 'sky', orange: 'orange', red: 'red', amber: 'orange' }[KIND_CLS[d.kind]] || 'blue') + '">' + I('calendar', 20) + '</i><div><span class="wp-eyebrow">' + E(p.person.name) + '</span><h2>Chi tiết ngày công</h2></div></div><button class="wp-x" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' +
      '<div class="wp-kv">' + rows.map(function (x) { return '<div><span>' + E(x[0]) + '</span><b>' + E(x[1]) + '</b></div>'; }).join('') + '</div>' +
      (reqs.length ? '<h4 class="wp-h4">Đơn liên quan</h4>' + reqs.map(function (r) { return '<button class="wp-line click" data-wp="req" data-arg="' + r.id + '"><span class="wp-line-name">' + E(r.typeLabel) + '<small>' + E(range(r)) + '</small></span>' + chip(r.statusLabel, STATUS_CLS[r.status]) + '</button>'; }).join('') : '') +
      (p.person.id === V.data.me.id && ['missing', 'outside', 'today', 'work'].indexOf(d.kind) >= 0 && day <= today() ? '<div class="wp-btnrow end"><button class="wp-btn primary" data-wp="newreq" data-arg="adjust" data-day="' + day + '">Gửi đơn Check-in/Check-out bù</button></div>' : '') + '</div>');
  }
  function editProfile() {
    var u = V.prof && V.prof.person; if (!u) return;
    G.modal('<form class="wp-modal" data-wp-prof="' + u.id + '"><div class="wp-mh"><div><span class="wp-eyebrow">HỒ SƠ NHÂN SỰ</span><h2>' + E(u.name) + '</h2></div><button class="wp-x" type="button" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div><div class="wp-form2">' +
      field('Mã nhân viên', '<input class="wp-in" name="code" maxlength="30" value="' + E(u.code) + '">') + field('Ngày vào làm', '<input class="wp-in" type="date" name="hireDate" value="' + E(u.hireDate) + '">') +
      field('Bộ phận (hiển thị)', '<input class="wp-in" name="dept" maxlength="60" placeholder="' + E(u.deptLabel) + '" value="' + E(u.hrDept) + '">') + field('Tên ca làm', '<input class="wp-in" name="shift" maxlength="40" placeholder="' + E((V.data.config || {}).shiftName || 'Hành chính') + '" value="' + E(u.shift === (V.data.config || {}).shiftName ? '' : u.shift) + '">') +
      field('Giờ vào ca riêng', '<input class="wp-in" type="time" name="shiftStart" value="' + E(u.shiftOwnStart) + '">') + field('Giờ tan ca riêng', '<input class="wp-in" type="time" name="shiftEnd" value="' + E(u.shiftOwnEnd) + '">') +
      '<label class="wp-f full wp-check"><input type="checkbox" name="exempt" value="1"' + (u.exempt ? ' checked' : '') + '><span><b>Không phải chấm công – luôn đủ công</b><small>Ngày làm việc tự tính 1 công, không bị nhắc chấm công. Đơn nghỉ không lương / nghỉ ốm / vắng mặt đã duyệt vẫn trừ công như mọi người.</small></span></label>' +
      field('Miễn chấm công từ ngày', '<input class="wp-in" type="date" name="exemptFrom" value="' + E(u.exemptFrom || '') + '">') + field('Lý do / ghi chú', '<input class="wp-in" name="exemptNote" maxlength="300" placeholder="VD: cộng tác viên, Ban giám đốc" value="' + E(u.exemptNote || '') + '">') +
      '</div><p class="wp-note">Để trống giờ ca riêng → dùng ca chung của công ty (' + E(V.data.config.shiftStart) + '–' + E(V.data.config.shiftEnd) + ').</p><p class="wp-err" id="wp-prof-err"></p><div class="wp-btnrow end"><button class="wp-btn" type="button" data-wp="close">Huỷ</button><button class="wp-btn primary" type="submit">Lưu hồ sơ</button></div></form>', true);
  }

  // ---------------------------------------------------------------- sự kiện (uỷ quyền – không chèn id vào onclick)
  var H = {
    reload: function () { refresh(); },
    tab: function (t) { if (!TABS.some(function (x) { return x[0] === t; })) return; if (curPage() !== PAGE) { V.tab = t; goto(PAGE); return; } V.tab = t; try { localStorage.setItem('goku-wp52-tab', t); } catch (e) {} if (t === 'profile' && !V.prof) loadProfile(); if (t === 'config' && V.data && !V.cfgDirty) V.cfg = JSON.parse(JSON.stringify(V.data.config)); paint(); var w = document.querySelector('.wp52 .wp-tabs'); if (w && w.getBoundingClientRect().top < 0) w.scrollIntoView({ block: 'start' }); },
    newreq: function (t, el) { var day = el.getAttribute('data-day'); G.closeModal(); openForm(t || '', day ? { start: day } : null); },
    close: function () { G.closeModal(); },
    req: function (id) { openRequest(id); },
    decide: function (a, el) { decide(a, el); },
    editreq: function () { var r = V.openReq; G.closeModal(); if (r) openForm(r.type, r); },
    cancelreq: function () { var r = V.openReq; if (!r) return; G.ask('Huỷ ' + r.typeLabel.toLowerCase() + ' #' + r.id + '?' + (r.status === 'approved' ? ' Sự kiện trên Lịch công ty sẽ được gỡ.' : ''), { title: 'Huỷ đơn', ok: 'Huỷ đơn', cancel: 'Không', danger: true }).then(function (y) { if (!y) return; api('/api/workplace/requests/' + r.id + '/cancel', { method: 'POST', body: {} }).then(function () { toast('Đã huỷ đơn.'); refresh(); loadSummary(); }).catch(function (e) { toast(e.message); }); }); },
    checkin: function (k) { doCheck(k === 'out' ? 'out' : 'in'); },
    export: function (s) { download(s === 'all' ? 'all' : 'me'); },
    pending: function () { V.reqFilter = V.data && V.data.kpi.pendingMode === 'approve' ? 'forme' : 'mine'; H.tab('forms'); },
    leavetoday: function () { V.calDay = today(); V.calMonth = today().slice(0, 7); H.tab('calendar'); },
    opencal: function () { goto('calendar'); },
    logmore: function () { V.logAll = !V.logAll; paint(); },
    reqfilter: function (f) { V.reqFilter = f; paint(); },
    logscope: function (s) { V.logScope = s; if (s === 'all') api('/api/workplace/attendance?scope=all').then(function (d) { V.company = d; paint(); }).catch(function (e) { toast(e.message); V.logScope = 'me'; paint(); }); else paint(); },
    calnav: function (n) { n = Number(n); if (V.calView === 'week') { V.calDay = addDays(V.calDay || today(), 7 * n); V.calMonth = V.calDay.slice(0, 7); } else { V.calMonth = addMonths(V.calMonth, n); V.calDay = V.calMonth === today().slice(0, 7) ? today() : V.calMonth + '-01'; } paint(); },
    caltoday: function () { V.calDay = today(); V.calMonth = today().slice(0, 7); paint(); },
    calview: function (v) { V.calView = v === 'week' ? 'week' : 'month'; paint(); },
    calday: function (d) { V.calDay = d; if (d.slice(0, 7) !== V.calMonth && V.calView === 'month') V.calMonth = d.slice(0, 7); paint(); },
    dayinfo: function (d) { dayInfo(d); },
    editprofile: function () { editProfile(); },
    formloc: function (a, el) { var form = el.closest('form'); el.disabled = true; getPos().then(function (p) { form.elements.lat.value = p.lat.toFixed(6); form.elements.lng.value = p.lng.toFixed(6); }).catch(function (e) { var er = form.querySelector('#wp-form-err'); if (er) er.textContent = e.message; }).then(function () { el.disabled = false; }); },
    cfgloc: function (i, el) { el.disabled = true; getPos().then(function (p) { V.cfgDirty = true; V.cfg.offices[Number(i)].lat = Number(p.lat.toFixed(6)); V.cfg.offices[Number(i)].lng = Number(p.lng.toFixed(6)); toast('Đã lấy toạ độ hiện tại (sai số ~' + p.accuracy + ' m). Bấm Lưu cấu hình để áp dụng.'); paint(); }).catch(function (e) { toast(e.message); el.disabled = false; }); },
    cfgadd: function () { V.cfgDirty = true; V.cfg.offices.push({ id: 'vp' + (V.cfg.offices.length + 1) + Date.now().toString(36).slice(-3), name: 'Văn phòng ' + (V.cfg.offices.length + 1), address: '', lat: null, lng: null, radius: 150 }); paint(); },
    cfgdel: function (i) { V.cfgDirty = true; V.cfg.offices.splice(Number(i), 1); paint(); },
    cfgday: function (n) { if (!V.data.me.canConfig) return; n = Number(n); V.cfgDirty = true; var w = V.cfg.workDays, k = w.indexOf(n); if (k >= 0) w.splice(k, 1); else w.push(n); paint(); },
    cfgtest: function (a, el) {
      el.disabled = true;
      getPos().then(function (p) { return api('/api/workplace/gps-test', { method: 'POST', body: { lat: p.lat, lng: p.lng } }).then(function (d) {
        var msg = d.unconfigured ? 'Chưa có văn phòng nào nhập toạ độ (đã lưu). Nhập vĩ độ / kinh độ rồi Lưu cấu hình.' : (d.valid ? '✓ Vị trí hiện tại HỢP LỆ' : '✕ Vị trí hiện tại NGOÀI VÙNG') + ' – cách ' + d.office.name + ' ' + (d.distance >= 1000 ? nf(d.distance / 1000) + ' km' : d.distance + ' m') + ' (bán kính ' + d.office.radius + ' m). Sai số GPS ~' + p.accuracy + ' m.';
        G.ask(msg + (V.cfgDirty ? '\n\nLưu ý: kiểm tra theo cấu hình ĐÃ LƯU trên máy chủ.' : ''), { title: 'Xem thử kiểm tra GPS', ok: 'Đã hiểu', cancel: 'Đóng' });
      }); }).catch(function (e) { toast(e.message); }).then(function () { el.disabled = false; });
    },
    cfgsave: function (a, el) {
      var c = V.cfg; el.disabled = true;
      var body = { offices: c.offices.map(function (o) { return { id: o.id, name: o.name, address: o.address, lat: o.lat === '' ? null : o.lat, lng: o.lng === '' ? null : o.lng, radius: Number(o.radius) }; }), allowTrip: c.allowTrip === true || c.allowTrip === '1', requireAdjustApproval: c.requireAdjustApproval === true || c.requireAdjustApproval === '1', exportFormat: c.exportFormat, shiftName: c.shiftName, shiftStart: c.shiftStart, shiftEnd: c.shiftEnd, graceMin: Number(c.graceMin) || 0, workDays: c.workDays, annualLeave: Number(c.annualLeave), note: c.note, remindEnabled: c.remindEnabled === true || c.remindEnabled === '1', remindIn: c.remindIn, remindOut: c.remindOut };
      api('/api/workplace/config', { method: 'PUT', body: body }).then(function (d) { V.cfgDirty = false; V.cfg = JSON.parse(JSON.stringify(d.config)); toast('Đã lưu cấu hình chấm công.'); refresh(); }).catch(function (e) { toast(e.message); el.disabled = false; });
    }
  };
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-wp]'); if (!el || el.disabled) return;
    if (!el.closest('.wp52, .wp-modal, .g32-modal')) return;
    var fn = H[el.getAttribute('data-wp')] || X.H[el.getAttribute('data-wp')]; if (!fn) return;
    e.preventDefault(); fn(el.getAttribute('data-arg'), el, e);
  });
  document.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.wp52 tr[data-wp], .wp52 .wp-kpi[data-wp]')) { e.preventDefault(); e.target.click(); } });
  document.addEventListener('input', function (e) {
    var el = e.target, k = el.getAttribute && el.getAttribute('data-wpk'); if (!k || !el.closest('.wp52')) return;
    if (k.indexOf('ck.') === 0) { V.ck[k.slice(3)] = el.value; return; }
    if (X.input && X.input(k, el)) return;
    if (!V.cfg) return; V.cfgDirty = true;
    var v = el.value;
    if (k === 'allowTrip' || k === 'requireAdjustApproval' || k === 'remindEnabled') v = v === '1';
    else if (/\.(lat|lng)$/.test(k)) v = v.trim() === '' ? null : v.trim();
    setPath(V.cfg, k, v);
  });
  document.addEventListener('change', function (e) {
    var el = e.target; if (!el.closest) return;
    var k = el.getAttribute('data-wpk');
    if (k && X.input && el.closest('.wp52') && X.input(k, el, true)) return;
    if (k && el.tagName === 'SELECT' && el.closest('.wp52') && V.cfg) { V.cfgDirty = true; setPath(V.cfg, k, k === 'allowTrip' || k === 'requireAdjustApproval' || k === 'remindEnabled' ? el.value === '1' : el.value); return; }
    var c = el.getAttribute('data-wp-change');
    if (c === 'profuser') { V.profUser = Number(el.value); V.prof = null; loadProfile(); paint(); }
    if (c === 'profmonth' && /^\d{4}-\d{2}$/.test(el.value)) { V.profMonth = el.value; V.prof = null; loadProfile(); paint(); }
  });
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f.getAttribute && f.getAttribute('data-wp-form')) { e.preventDefault(); submitForm(f); }
    if (f.getAttribute && f.getAttribute('data-wp-prof')) {
      e.preventDefault();
      var b = {}; Array.prototype.forEach.call(f.elements, function (el) { if (el.name) b[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim(); });
      api('/api/workplace/profile/' + Number(f.getAttribute('data-wp-prof')), { method: 'PUT', body: b }).then(function () { G.closeModal(); toast('Đã lưu hồ sơ nhân sự.'); V.prof = null; V.people = null; loadProfile(); }).catch(function (er) { var x = f.querySelector('#wp-prof-err'); if (x) x.textContent = er.message; });
    }
  });

  // ---------------------------------------------------------------- nối vào ứng dụng
  // #workplace/req/<id> (thông báo, việc cần làm) → mở trang + đơn
  function openDeep(id) {
    V.tab = 'forms'; V.pendingOpen = Number(id) || 0;
    // V5.22: bỏ "/req/<id>" khỏi địa chỉ sau khi mở – trước đây mỗi lần tải lại / ứng dụng PWA tự cập nhật lại bật lại đúng đơn đó (đơn đã ghi nhận hiện mãi)
    try { if (/^#workplace\/req\//.test(location.hash)) history.replaceState(null, '', location.pathname + location.search + '#workplace'); } catch (e) {}
  }
  var baseGoto = goto;
  goto = function (p) {
    var m = /^workplace\/req\/(\d+)$/.exec(String(p || ''));
    if (m) { openDeep(m[1]); p = PAGE; }
    var r = baseGoto.call(this, p);
    if (p === PAGE) { if (!V.data || Date.now() - V.fetchedAt > 30000) load(); }
    return r;
  };
  G.workplaceOpen = function (id) { openDeep(id); if (curPage() !== PAGE) goto(PAGE); else paint(); };
  try { var h = String(location.hash || '').replace('#', ''), hm = /^workplace(\/req\/(\d+))?$/.exec(h); if (hm) { if (hm[2]) openDeep(hm[2]); page = PAGE; } } catch (e) {}
  // Việc cần làm: việc "Duyệt đơn…" mở thẳng đơn trong Nơi làm việc
  function taskOf(id) { try { return (state.tasks || []).filter(function (t) { return String(t.id) === String(id); })[0]; } catch (e) { return null; } }
  var baseLink = window.v35Link;
  window.v35Link = function (type, id) { if (type === 'workplace') { G.workplaceOpen(id); return; } return baseLink ? baseLink.apply(this, arguments) : undefined; };
  var baseOpenTask = window.v35OpenTask;
  if (baseOpenTask) window.v35OpenTask = function (id) { var t = taskOf(id); if (t && t.source === 'workplace' && t.refId) { G.workplaceOpen(t.refId); return; } return baseOpenTask.apply(this, arguments); };
  var baseDone = window.v35Done;
  if (baseDone) window.v35Done = function (id) {
    var t = taskOf(id), self = this, args = arguments;
    if (!(t && t.source === 'workplace' && !t.done)) return baseDone.apply(self, args);
    // V5.22: đơn đã được người khác duyệt / ghi nhận / huỷ → cho đóng việc luôn (trước đây bấm xong lại mở đơn, không bao giờ đóng được)
    api('/api/workplace/requests/' + encodeURIComponent(t.refId)).then(function (d) {
      if (d && d.request && d.request.status !== 'pending') { baseDone.apply(self, args); toast('Đơn đã ' + (d.request.statusLabel || 'được xử lý').toLowerCase() + ' – đã đóng việc duyệt.'); return; }
      toast('Việc duyệt đơn tự hoàn thành khi anh/chị duyệt hoặc từ chối đơn.'); G.workplaceOpen(t.refId);
    }).catch(function () { baseDone.apply(self, args); }); // đơn không còn / không xem được → đóng việc
  };

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    try {
      addNav();
      if (curPage() !== PAGE) return;
      if (!V.data && !V.loading) load();
      else if (V.data && !V.loading && Date.now() - V.fetchedAt > 60000) load();
      paint();
    } catch (e) { console.error('[V5.2 Nơi làm việc]', e); }
  });
  window.wp52Tab = function (t) { H.tab(t); };
  // V5.4: điểm nối cho v54/workplace.js (bảng chấm công, thẻ điểm danh, ngày lễ, nhắc chấm công)
  G.wp52x = Object.assign(X, { V: V, api: api, paint: paint, refresh: refresh, load: load, card: card, chip: chip, I: I, S: S, E: E, toast: toast, nf: nf, dm: dm, dmy: dmy, pad: pad, addDays: addDays, dow: dow, addMonths: addMonths, monthLabel: monthLabel, today: today, field: field, doCheck: doCheck, openForm: openForm, server: server, WD: WD, KIND_CLS: KIND_CLS, baseH: H, curPage: curPage });
  // số đơn chờ duyệt trên menu: tải khi vào ứng dụng và mỗi 2 phút
  setTimeout(loadSummary, 1500);
  setInterval(function () { if (!document.hidden && curPage() !== PAGE) loadSummary(); }, 120000);
})();
