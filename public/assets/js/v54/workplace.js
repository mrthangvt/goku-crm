/* Goku CRM V5.4 · Nơi làm việc – phần mở rộng (nối vào v52/workplace.js qua G.wp52x)
   - Thẻ điểm danh nổi bật đầu tab Tổng quan: đồng hồ, ca làm, trạng thái hôm nay, nút Check-in / Check-out lớn (GPS như cũ);
     ngày lễ / nghỉ phép / miễn chấm công → hiện trạng thái thay cho nút; bật/tắt nhắc chấm công của riêng mình.
   - Tab "Bảng chấm công" kiểu 1Office: cột cố định TT · Mã NV · Họ tên · Phòng ban · Vị trí + mỗi ngày 1 cột (thứ / ngày),
     ô 1 · công lẻ đỏ · x · N · L · P · KL · V · CT · NV · MC; cột tổng; đầu bảng & cột tên cố định khi cuộn; bấm ô → giờ vào / ra.
     Toàn công ty: chỉ HCNS · BOD · Admin (máy chủ trả 403 cho người khác) – người khác xem bảng của riêng mình.
     Xuất Excel (.xlsx) / CSV đúng bố cục bảng (máy chủ; bản offline tự tạo tệp trên trình duyệt).
   - Tab "Lịch nghỉ công ty": quản lý ngày nghỉ lễ (HCNS / Admin) + "Nạp ngày lễ Việt Nam năm …" (âm lịch: thuật toán Hồ Ngọc Đức).
   - Tab "Cấu hình": nhắc chấm công (bật/tắt, giờ nhắc check-in / check-out).
   Mọi chuỗi đưa vào HTML đều qua E (G.esc). */
(function () {
  'use strict';
  var G = window.GOKU, X = G && G.wp52x;
  if (!X) return;
  var V = X.V, E = X.E, I = X.I, S = X.S, card = X.card, chip = X.chip, nf = X.nf, dm = X.dm, dmy = X.dmy, pad = X.pad, addDays = X.addDays, dow = X.dow, api = X.api, toast = X.toast;
  var WD = X.WD, WDL = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  var P = {
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    party: '<path d="M5.8 11.3 2 22l10.7-3.8"/><path d="M4 3h.01M22 8h.01M15 2h.01M22 20h.01"/><path d="m22 2-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10"/><path d="m22 13-.82-.33c-.86-.34-1.82.2-1.98 1.11-.11.7-.72 1.22-1.43 1.22H17"/><path d="m11 2 .33.82c.34.86-.2 1.82-1.11 1.98-.7.1-1.22.72-1.22 1.43V7"/><path d="M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1Z"/><path d="m9 12 2 2 4-4"/>',
    coffee: '<path d="M10 2v2M14 2v2M6 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/>',
    sheet: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    sparkle: '<path d="M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2Z"/><path d="M19 17v4M17 19h4"/>'
  };
  var J = function (k, sz) { return P[k] ? S(P[k], sz) : I(k, sz); };
  var isManager = function () { var d = V.data; return !!(d && (d.canTimesheetAll || (d.me && d.me.manager))); };
  var canEditHr = function () { var d = V.data; return !!(d && d.me && d.me.canConfig); };
  var rangeLabel = function (a, b) { return !b || a === b ? dmy(a) : (a.slice(0, 4) === b.slice(0, 4) ? dm(a) + ' – ' + dmy(b) : dmy(a) + ' – ' + dmy(b)); };
  var daysBetween = function (a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1; };

  // ================================================================ âm lịch (Hồ Ngọc Đức) – dùng G.lunar nếu đã có
  var L = (function () {
    var INT = Math.floor, PI = Math.PI;
    function jdFromDate(dd, mm, yy) { var a = INT((14 - mm) / 12), y = yy + 4800 - a, m = mm + 12 * a - 3; var jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - INT(y / 100) + INT(y / 400) - 32045; if (jd < 2299161) jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083; return jd; }
    function jdToDate(jd) { var a, b, c; if (jd > 2299160) { a = jd + 32044; b = INT((4 * a + 3) / 146097); c = a - INT((b * 146097) / 4); } else { b = 0; c = jd + 32082; } var d = INT((4 * c + 3) / 1461), e = c - INT((1461 * d) / 4), m = INT((5 * e + 2) / 153); return [e - INT((153 * m + 2) / 5) + 1, m + 3 - 12 * INT(m / 10), b * 100 + d - 4800 + INT(m / 10)]; }
    function newMoon(k) {
      var T = k / 1236.85, T2 = T * T, T3 = T2 * T, dr = PI / 180;
      var Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3 + 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
      var M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3, Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3, F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
      var C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M) - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr) - 0.0004 * Math.sin(dr * 3 * Mpr) + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr)) - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M)) - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr)) + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
      var deltat = T < -11 ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3 : -0.000278 + 0.000265 * T + 0.000262 * T2;
      return Jd1 + C1 - deltat;
    }
    function nmDay(k, tz) { return INT(newMoon(k) + 0.5 + tz / 24); }
    function sunLong(jdn, tz) {
      var T = (jdn - 0.5 - tz / 24 - 2451545.0) / 36525, T2 = T * T, dr = PI / 180;
      var M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2, L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
      var DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M) + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
      var l = (L0 + DL) * dr; l = l - PI * 2 * INT(l / (PI * 2));
      return INT(l / PI * 6);
    }
    function month11(yy, tz) { var off = jdFromDate(31, 12, yy) - 2415021, k = INT(off / 29.530588853), nm = nmDay(k, tz); if (sunLong(nm, tz) >= 9) nm = nmDay(k - 1, tz); return nm; }
    function leapOffset(a11, tz) { var k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5), last, i = 1, arc = sunLong(nmDay(k + i, tz), tz); do { last = arc; i++; arc = sunLong(nmDay(k + i, tz), tz); } while (arc !== last && i < 14); return i - 1; }
    function toSolar(ld, lm, ly, leap, tz) {
      tz = tz == null ? 7 : tz;
      var a11, b11;
      if (lm < 11) { a11 = month11(ly - 1, tz); b11 = month11(ly, tz); } else { a11 = month11(ly, tz); b11 = month11(ly + 1, tz); }
      var k = INT(0.5 + (a11 - 2415021.076998695) / 29.530588853), off = lm - 11; if (off < 0) off += 12;
      if (b11 - a11 > 365) { var lo = leapOffset(a11, tz), lpm = lo - 2; if (lpm < 0) lpm += 12; if (leap && lm !== lpm) return null; if (leap || off >= lo) off += 1; }
      var r = jdToDate(nmDay(k + off, tz) + ld - 1);
      return { day: r[0], month: r[1], year: r[2] };
    }
    return { toSolar: toSolar };
  })();
  function lunarToIso(d, m, y) {
    var r = (G.lunar && typeof G.lunar.toSolar === 'function' ? G.lunar.toSolar(d, m, y, false) : null) || L.toSolar(d, m, y, false);
    return r ? r.year + '-' + pad(r.month) + '-' + pad(r.day) : '';
  }
  X.lunarToIso = lunarToIso; // để kiểm thử
  /** Gợi ý ngày nghỉ lễ Việt Nam năm y theo Bộ luật Lao động 2019 (Điều 112) – HCNS kiểm tra lại lịch Chính phủ công bố */
  function vnHolidays(y) {
    var tet = lunarToIso(1, 1, y), gio = lunarToIso(10, 3, y), wdays = (V.data && V.data.config && V.data.config.workDays) || [1, 2, 3, 4, 5];
    var qk = y + '-09-02', qd = dow(qk), adj = qd === 2 || qd === 5 || qd === 6 ? addDays(qk, -1) : addDays(qk, 1);
    var list = [
      { name: 'Tết Dương lịch', start: y + '-01-01', end: y + '-01-01', note: '' },
      { name: 'Tết Nguyên đán ' + y, start: addDays(tet, -1), end: addDays(tet, 3), note: '5 ngày: 30 Tết – mùng 4 (Mùng 1 = ' + dmy(tet) + '). Chính phủ có thể chọn 2 ngày trước Tết + 3 ngày sau – đối chiếu thông báo hằng năm.' },
      { name: 'Giỗ Tổ Hùng Vương (10/3 âm lịch)', start: gio, end: gio, note: '' },
      { name: 'Ngày Chiến thắng 30/4', start: y + '-04-30', end: y + '-04-30', note: '' },
      { name: 'Quốc tế Lao động 1/5', start: y + '-05-01', end: y + '-05-01', note: '' },
      { name: 'Quốc khánh 2/9', start: adj < qk ? adj : qk, end: adj < qk ? qk : adj, note: '2/9 + 1 ngày liền kề (' + dm(adj) + ') – theo quy định hiện hành, kiểm tra lại ngày Chính phủ chọn.' }
    ];
    list.forEach(function (h) {
      var off = []; for (var d = h.start; d <= h.end; d = addDays(d, 1)) if (wdays.indexOf(dow(d)) < 0) off.push(dm(d));
      if (off.length) h.note = (h.note ? h.note + ' ' : '') + 'Có ngày rơi vào ngày nghỉ tuần (' + off.join(', ') + ') – nhập thêm ngày nghỉ bù nếu có.';
    });
    return list;
  }

  // ================================================================ ngày lễ (bộ nhớ đệm theo năm)
  X.hol = { year: 0, list: null, canEdit: false, loading: false, err: '' };
  function loadHolidays(y) {
    X.hol.year = y; X.hol.loading = true;
    return api('/api/workplace/holidays?year=' + y).then(function (d) { if (X.hol.year !== y) return; X.hol.list = d.holidays; X.hol.canEdit = d.canEdit; X.hol.err = ''; })
      .catch(function (e) { X.hol.err = e.message; X.hol.list = []; }).then(function () { X.hol.loading = false; X.paint(); });
  }
  X.holidayOn = function (day) {
    var src = ((V.data && V.data.holidays) || []).concat(X.hol.list || []);
    for (var i = 0; i < src.length; i++) if (day >= src[i].start && day <= src[i].end) return src[i].name;
    return '';
  };
  X.onRefresh = function () { X.ts.data = null; X.ts.err = ''; X.hol.list = null; };

  // ================================================================ thẻ điểm danh (Tổng quan)
  var clockOffset = 0;
  function vnNow() { var t = new Date(Date.now() + clockOffset + 7 * 3600e3).toISOString(); return { day: t.slice(0, 10), hms: t.slice(11, 19) }; }
  function hero() {
    var d = V.data, st = d.todayState || { kind: 'work' }, t = d.today, r = d.remind || {}, busy = V.busy, now = vnNow();
    try { clockOffset = Date.parse(d.now.iso) - (V.fetchedAt || Date.now()); } catch (e) { clockOffset = 0; }
    var office = ((d.config && d.config.offices) || [])[0] || {};
    var resChip = function (kind) {
      if (!t) return '';
      if (kind === 'in') { if (!t.checkIn) return ''; return chip(t.status === 'outside' && t.inStatus === 'outside' ? 'Ngoài vùng' : t.lateMin ? 'Đi muộn ' + t.lateMin + ' phút' : t.status === 'trip' ? 'Theo điểm công tác' : 'Hợp lệ', t.inStatus === 'outside' ? 'amber' : t.lateMin ? 'orange' : 'green'); }
      if (!t.checkOut) return '';
      return chip(t.outStatus === 'outside' ? 'Ngoài vùng' : t.earlyMin ? 'Về sớm ' + t.earlyMin + ' phút' : 'Hợp lệ', t.outStatus === 'outside' ? 'amber' : t.earlyMin ? 'orange' : 'green');
    };
    var steps = '<div class="wp-hero-steps"><div class="wp-hero-step' + (t && t.checkIn ? ' done' : '') + '"><span>Giờ vào</span><b>' + E((t && t.checkIn) || '--:--') + '</b>' + resChip('in') + '</div>' +
      '<div class="wp-hero-step' + (t && t.checkOut ? ' done' : '') + '"><span>Giờ ra</span><b>' + E((t && t.checkOut) || '--:--') + '</b>' + resChip('out') + '</div></div>';
    var big = function (kind, label, cls) { return '<button class="wp-hero-btn ' + (cls || '') + '" data-wp="checkin" data-arg="' + kind + '"' + (busy ? ' disabled' : '') + '>' + I(kind === 'out' ? 'logout' : 'login', 26) + '<span>' + E(busy === kind ? 'Đang lấy vị trí GPS…' : label) + '</span></button>'; };
    var state = function (ic, cls, title, sub, extra) { return '<div class="wp-hero-state ' + cls + '"><i>' + J(ic, 26) + '</i><div><b>' + E(title) + '</b><small>' + E(sub) + '</small></div></div>' + (extra || ''); };
    var act;
    if (st.kind === 'holiday') act = state('party', 'hol', 'Hôm nay nghỉ lễ', (st.holiday && st.holiday.name ? st.holiday.name + ' · ' : '') + 'Hệ thống tự tính đủ công, không cần check-in.');
    else if (st.kind === 'leave') act = state('coffee', 'leave', 'Anh/chị đang nghỉ hôm nay', st.label || 'Đơn nghỉ đã duyệt');
    else if (st.kind === 'exempt') act = state('shield', 'ex', 'Miễn chấm công', 'Anh/chị không phải chấm công – hệ thống tự tính đủ công.');
    else if (st.kind === 'off') act = state('coffee', 'off', 'Hôm nay là ngày nghỉ', st.label || 'Ngày nghỉ theo lịch làm việc', t && t.checkIn && !t.checkOut ? big('out', 'Check-out', 'sm') : !t || !t.checkIn ? '<button class="wp-btn sm" data-wp="checkin" data-arg="in"' + (busy ? ' disabled' : '') + '>' + I('login', 15) + 'Vẫn check-in (làm thêm)</button>' : '');
    else if (!t || !t.checkIn) act = big('in', 'Check-in');
    else if (t.inStatus === 'outside' && !t.checkOut) act = big('in', 'Check-in lại', 'warn') + '<button class="wp-btn sm" data-wp="checkin" data-arg="out"' + (busy ? ' disabled' : '') + '>Check-out</button>';
    else if (!t.checkOut) act = big('out', 'Check-out', 'out');
    else act = state('check', 'done', 'Đã hoàn thành ngày công', 'Vào ' + t.checkIn + ' · ra ' + t.checkOut, '<button class="wp-btn sm" data-wp="checkin" data-arg="out"' + (busy ? ' disabled' : '') + '>Check-out lại</button>');
    var rem = r.enabled
      ? '<label class="wp-switch" title="Nhận thông báo nhắc chấm công"><input type="checkbox" data-wpk="x.remind"' + (r.on ? ' checked' : '') + '><i></i></label><span>Nhắc tôi chấm công' + (r.on ? ' · <b>' + E(r.in) + '</b> vào · <b>' + E(r.out) + '</b> ra' : ' · đang tắt') + '</span><button class="wp-link" data-wp="x-remind">Đổi giờ</button>'
      : '<span class="wp-muted">HCNS chưa bật nhắc chấm công.</span>' + (canEditHr() ? '<button class="wp-link" data-wp="tab" data-arg="config">Cài đặt nhắc ›</button>' : '');
    return '<section class="wp-hero k-' + E(st.kind) + '"><div class="wp-hero-l"><span class="wp-eyebrow">ĐIỂM DANH HÔM NAY</span><div class="wp-hero-date">' + E(WDL[dow(now.day)] + ', ' + dmy(now.day)) + '</div><b class="wp-hero-clock" data-wp-clock>' + E(now.hms) + '</b>' +
      '<div class="wp-hero-shift">' + I('clock', 15) + '<span>Ca ' + E(st.shift || (d.me && d.me.shift) || '') + ' · ' + E(st.shiftStart || '') + '–' + E(st.shiftEnd || '') + (st.label && st.kind === 'work' ? ' · ' + E(st.label) : '') + '</span></div>' +
      '<div class="wp-hero-shift">' + I('pin', 15) + '<span>' + E(st.trip ? 'Công tác: ' + ((d.todayTrip && d.todayTrip.place) || '') : (office.name || 'Văn phòng') + (office.radius ? ' · bán kính ' + office.radius + ' m' : '')) + '</span></div></div>' +
      '<div class="wp-hero-m">' + steps + '</div><div class="wp-hero-r">' + act + '</div><div class="wp-hero-foot">' + J('bell', 16) + rem + '</div></section>';
  }
  X.hero = hero;
  var clockTimer = 0;
  X.afterPaint = function (main) {
    if (main.querySelector('[data-wp-clock]') && !clockTimer) clockTimer = setInterval(function () {
      var el = document.querySelector('.wp52 [data-wp-clock]');
      if (!el) { clearInterval(clockTimer); clockTimer = 0; return; }
      el.textContent = vnNow().hms;
    }, 1000);
    if (V.tab === 'sheet' && !X.ts.data && !X.ts.loading && !X.ts.err && V.data) loadSheet();
    if (V.tab === 'calendar' && V.data) { var y = Number((V.calMonth || X.today()).slice(0, 4)); if ((!X.hol.list || X.hol.year !== (X.hol.want || y)) && !X.hol.loading) loadHolidays(X.hol.want || y); }
  };
  function remindModal() {
    var r = (V.data && V.data.remind) || {};
    G.modal('<form class="wp-modal" data-wp-x="remind"><div class="wp-mh"><div class="wp-mh-l"><i class="wp-tpl-ic blue">' + J('bell', 20) + '</i><div><span class="wp-eyebrow">NHẮC CHẤM CÔNG</span><h2>Nhắc tôi check-in / check-out</h2></div></div><button class="wp-x" type="button" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' +
      '<div class="wp-form2"><label class="wp-f full wp-check"><input type="checkbox" name="on"' + (r.on ? ' checked' : '') + '><span><b>Nhận thông báo nhắc chấm công</b><small>Chỉ nhắc khi anh/chị chưa check-in / chưa check-out; không nhắc ngày lễ, ngày nghỉ đã duyệt.</small></span></label>' +
      X.field('Giờ nhắc check-in (để trống = giờ công ty ' + (r.companyIn || '') + ')', '<input class="wp-in" type="time" name="in" value="' + E(r.ownIn || '') + '">') + X.field('Giờ nhắc check-out (để trống = ' + (r.companyOut || '') + ')', '<input class="wp-in" type="time" name="out" value="' + E(r.ownOut || '') + '">') +
      '</div><p class="wp-err" id="wp-x-err"></p><div class="wp-btnrow end"><button class="wp-btn" type="button" data-wp="close">Huỷ</button><button class="wp-btn primary" type="submit">Lưu</button></div></form>');
  }
  function saveRemind(body) {
    return api('/api/workplace/my-reminder', { method: 'PUT', body: body }).then(function (d) { if (V.data) V.data.remind = d.remind; toast(d.remind.on ? 'Đã bật nhắc chấm công (' + d.remind.in + ' / ' + d.remind.out + ').' : 'Đã tắt nhắc chấm công của anh/chị.'); X.paint(); });
  }

  // ================================================================ bảng chấm công
  X.ts = { month: '', data: null, loading: false, err: '', dept: '', q: '' };
  function sheetMonth() { return X.ts.month || (V.data && V.data.month) || X.today().slice(0, 7); }
  function loadSheet() {
    var m = sheetMonth(); X.ts.loading = true; X.ts.err = '';
    return api('/api/workplace/timesheet?month=' + m + '&scope=' + (isManager() ? 'all' : 'me')).then(function (d) { if (sheetMonth() === d.month) X.ts.data = d; })
      .catch(function (e) { X.ts.err = e.message; X.ts.data = null; }).then(function () { X.ts.loading = false; X.paint(); });
  }
  var fold = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim(); };
  function sheetRows() {
    var d = X.ts.data; if (!d) return [];
    var q = fold(X.ts.q);
    return d.rows.filter(function (r) { return (!X.ts.dept || r.dept === X.ts.dept) && (!q || fold(r.name).indexOf(q) >= 0 || fold(r.code).indexOf(q) >= 0 || fold(r.title).indexOf(q) >= 0); });
  }
  var MCLS = { L: 'hol', N: 'off', x: 'miss', MC: 'ex', CT: 'trip', NV: 'nv', '–': 'pre' };
  function cellCls(c) { var m = c.m || '', b = MCLS[m] || (/^P/.test(m) ? 'lv' : /^(KL|V)/.test(m) ? 'kl' : ''); return b + (c.r ? ' red' : ''); }
  function tabSheet() {
    var d = X.ts.data, mgr = isManager(), m = sheetMonth();
    var nav = '<div class="wp-calnav"><button class="wp-btn icon" data-wp="x-tsnav" data-arg="-1" title="Tháng trước">' + I('left', 16) + '</button><b>' + E(X.monthLabel(m)) + '</b><button class="wp-btn icon" data-wp="x-tsnav" data-arg="1" title="Tháng sau">' + I('right', 16) + '</button></div>';
    var tools = '<div class="wp-ts-tools">' + nav + (mgr ? '<select class="wp-in sm" data-wpk="ts.dept" aria-label="Lọc phòng ban"><option value="">Tất cả phòng ban</option>' + ((d && d.depts) || []).map(function (x) { return '<option' + (x === X.ts.dept ? ' selected' : '') + '>' + E(x) + '</option>'; }).join('') + '</select>' +
      '<label class="wp-ts-search">' + J('search', 16) + '<input class="wp-in sm" data-wpk="ts.q" placeholder="Tìm tên, mã NV, vị trí…" value="' + E(X.ts.q) + '"></label>' : '') + '<span class="wp-grow"></span>' +
      (mgr ? '<button class="wp-btn sm" data-wp="x-tsexport" data-arg="csv">' + I('download', 15) + 'CSV</button><button class="wp-btn sm primary" data-wp="x-tsexport" data-arg="xlsx">' + I('download', 15) + 'Xuất Excel</button>' : '<button class="wp-btn sm" data-wp="export" data-arg="me">' + I('download', 15) + 'Xuất bảng công của tôi</button>') + '</div>';
    var title = mgr ? 'Bảng chấm công toàn công ty' : 'Bảng chấm công của tôi';
    var badge = chip(mgr ? 'Chỉ HCNS · Ban giám đốc xem & tải' : 'Của anh/chị', mgr ? 'purple' : 'blue');
    if (!d) return card(title, badge, tools + (X.ts.err ? '<div class="wp-none">' + E(X.ts.err) + '</div>' : '<div class="wp-empty"><div class="wp-spin"></div>Đang tải bảng chấm công…</div>'), 'wp-tscard');
    var rows = sheetRows(), t = d.today;
    var head1 = '<tr><th rowspan="2" class="s s1">TT</th><th rowspan="2" class="s s2">Mã NV</th><th rowspan="2" class="s s3">Họ và tên</th><th rowspan="2" class="c-dept">Phòng ban</th><th rowspan="2" class="c-pos">Vị trí</th>' +
      d.days.map(function (x) { return '<th class="d' + (!x.work || x.holiday ? ' wk' : '') + (x.day === t ? ' td' : '') + '"' + (x.holiday ? ' title="' + E(x.holiday) + '"' : '') + '>' + E(x.wd) + '</th>'; }).join('') +
      '<th rowspan="2" class="sm1">Tổng công</th><th rowspan="2" class="sm">Lễ</th><th rowspan="2" class="sm">Phép</th><th rowspan="2" class="sm">KL / vắng</th><th rowspan="2" class="sm2">Đi muộn / về sớm</th><th rowspan="2" class="sm">Tăng ca (giờ)</th></tr>';
    var head2 = '<tr>' + d.days.map(function (x) { return '<th class="d2' + (!x.work || x.holiday ? ' wk' : '') + (x.day === t ? ' td' : '') + '">' + x.day.slice(8) + '</th>'; }).join('') + '</tr>';
    var body = rows.map(function (r, ri) {
      return '<tr><td class="s s1">' + (ri + 1) + '</td><td class="s s2">' + E(r.code || '—') + '</td><td class="s s3"><b>' + E(r.name) + '</b>' + (r.exempt ? '<em class="wp-ts-ex" title="' + E('Miễn chấm công' + (r.exemptNote ? ': ' + r.exemptNote : '')) + '">MC</em>' : '') + '</td><td class="c-dept">' + E(r.dept) + '</td><td class="c-pos">' + E(r.title) + '</td>' +
        r.cells.map(function (c, i) { var x = d.days[i]; return '<td class="c ' + cellCls(c) + (!x.work || x.holiday ? ' wk' : '') + (x.day === t ? ' td' : '') + '" data-wp="x-tscell" data-arg="' + r.id + ':' + i + '"' + (c.l ? ' title="' + E(dm(x.day) + ' · ' + c.l) + '"' : '') + '>' + E(c.m) + '</td>'; }).join('') +
        '<td class="sm1"><b>' + nf(r.sum.credit, 2) + '</b></td><td class="sm">' + nf(r.sum.holiday) + '</td><td class="sm">' + nf(r.sum.paidLeave) + '</td><td class="sm">' + nf(r.sum.unpaid) + '</td><td class="sm2">' + (r.sum.lateEarly ? r.sum.lateEarly + ' lần · ' + r.sum.lateMin + '′' : '—') + '</td><td class="sm">' + nf(r.sum.otHours) + '</td></tr>';
    }).join('') || '<tr><td colspan="' + (11 + d.days.length) + '" class="wp-none">Không có nhân sự phù hợp bộ lọc.</td></tr>';
    var legend = '<div class="wp-ts-legend">' + d.legend.map(function (x) { var c = { m: x[0], r: x[0] === '0.8746' || x[0] === 'KL' }; return '<span><i class="c ' + cellCls(c) + (x[0] === 'N' ? ' wk' : '') + '">' + E(x[0]) + '</i>' + E(x[1]) + '</span>'; }).join('') + '</div>';
    var tot = rows.reduce(function (a, r) { a.c += r.sum.credit; a.l += r.sum.lateEarly; a.o += r.sum.otHours; return a; }, { c: 0, l: 0, o: 0 });
    var info = '<div class="wp-ts-info"><span><b>' + rows.length + '</b> nhân sự</span><span>Tổng công <b>' + nf(tot.c, 2) + '</b></span><span>Đi muộn / về sớm <b>' + tot.l + '</b> lần</span><span>Tăng ca <b>' + nf(tot.o) + '</b> giờ</span>' + (d.holidays.length ? '<span>Ngày lễ: <b>' + E(d.holidays.map(function (h) { return h.name + ' (' + dm(h.start) + (h.end !== h.start ? '–' + dm(h.end) : '') + ')'; }).join(', ')) + '</b></span>' : '') + '</div>';
    return card(title, badge, tools + info + '<div class="wp-ts-wrap" data-keep-scroll="ts"><table class="wp-ts"><thead>' + head1 + head2 + '</thead><tbody>' + body + '</tbody></table></div>' + legend +
      '<p class="wp-note">Công lẻ = (thời lượng ca ' + E(d.shift.start) + '–' + E(d.shift.end) + ' − phút đi muộn − phút về sớm) / thời lượng ca. Bấm vào ô để xem giờ vào / ra. Cùng cách tính với Hồ sơ nhân sự và tệp xuất.</p>', 'wp-tscard');
  }
  X.tabs.sheet = tabSheet;
  function cellInfo(arg) {
    var d = X.ts.data; if (!d) return;
    var p = String(arg).split(':'), r = d.rows.filter(function (x) { return String(x.id) === p[0]; })[0], i = Number(p[1]); if (!r || !d.days[i]) return;
    var c = r.cells[i], x = d.days[i];
    var rows = [['Ngày', WDL[x.dow] + ', ' + dmy(x.day)], ['Ký hiệu', (c.m || '—') + (c.l ? ' · ' + c.l : '')], ['Công', nf(c.c || 0, 4)]];
    if (c.i || c.o) rows.push(['Giờ vào', c.i || '—'], ['Giờ ra', c.o || '—']);
    if (c.lm || c.em) rows.push(['Đi muộn / về sớm', (c.lm ? 'Muộn ' + c.lm + ' phút' : '') + (c.lm && c.em ? ' · ' : '') + (c.em ? 'Sớm ' + c.em + ' phút' : '')]);
    if (c.p) rows.push(['Địa điểm', c.p]);
    if (c.ot) rows.push(['Tăng ca', nf(c.ot) + ' giờ']);
    if (x.holiday) rows.push(['Ngày lễ', x.holiday]);
    if (r.exempt) rows.push(['Miễn chấm công', (r.exemptFrom ? 'Từ ' + dmy(r.exemptFrom) : 'Có') + (r.exemptNote ? ' · ' + r.exemptNote : '')]);
    G.modal('<div class="wp-modal"><div class="wp-mh"><div class="wp-mh-l"><i class="wp-tpl-ic blue">' + I('calendar', 20) + '</i><div><span class="wp-eyebrow">' + E(r.name + (r.code ? ' · ' + r.code : '')) + '</span><h2>Chi tiết ngày công</h2></div></div><button class="wp-x" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' +
      '<div class="wp-kv">' + rows.map(function (z) { return '<div><span>' + E(z[0]) + '</span><b>' + E(z[1]) + '</b></div>'; }).join('') + '</div>' +
      (isManager() ? '<div class="wp-btnrow end"><button class="wp-btn" data-wp="x-tsprofile" data-arg="' + r.id + '">Mở hồ sơ & đơn liên quan</button></div>' : '') + '</div>');
  }

  // ---------- xuất CSV / Excel (bản offline: tự tạo tệp; máy chủ: tải từ /api/workplace/export)
  function exportRows(d, rows) {
    var fixed = ['TT', 'Mã NV', 'Họ và tên', 'Phòng ban', 'Vị trí'], tail = ['Tổng công', 'Ngày lễ', 'Nghỉ phép', 'Nghỉ KL / vắng', 'Đi muộn / về sớm (lần)', 'Đi muộn / về sớm (phút)', 'Tăng ca (giờ)', 'Ghi chú'];
    var off = function (x) { return !x.work || x.holiday; };
    var out = [fixed.map(function (v) { return { v: v, s: 2 }; }).concat(d.days.map(function (x) { return { v: x.wd, s: off(x) ? 3 : 2 }; }), tail.map(function (v) { return { v: v, s: 2 }; })),
      fixed.map(function () { return { v: '', s: 2 }; }).concat(d.days.map(function (x) { return { v: x.day.slice(8), s: off(x) ? 3 : 2 }; }), tail.map(function () { return { v: '', s: 2 }; }))];
    rows.forEach(function (r, ri) {
      out.push([{ v: ri + 1, s: 4 }, { v: r.code, s: 8 }, { v: r.name, s: 8 }, { v: r.dept, s: 8 }, { v: r.title, s: 8 }].concat(
        r.cells.map(function (c, i) { var w = off(d.days[i]); return { v: c.k === 'work' ? (c.c || 0) : c.m, s: c.r ? (w ? 7 : 6) : (w ? 5 : 4) }; }),
        [r.sum.credit, r.sum.holiday, r.sum.paidLeave, r.sum.unpaid, r.sum.lateEarly, r.sum.lateMin, r.sum.otHours].map(function (v) { return { v: v, s: 4 }; }),
        [{ v: r.exempt ? 'Miễn chấm công' + (r.exemptFrom ? ' từ ' + dmy(r.exemptFrom) : '') + (r.exemptNote ? ' · ' + r.exemptNote : '') : '', s: 8 }]));
    });
    out.push([]); out.push(['Ký hiệu: ' + d.legend.map(function (x) { return x[0] + ' = ' + x[1]; }).join(' · ')]);
    return out;
  }
  var cv = function (c) { return c && typeof c === 'object' ? c.v : c; };
  function toCsv(rows) { return '﻿' + rows.map(function (r) { return r.map(function (c) { var s = String(cv(c) == null ? '' : cv(c)); if (/^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(','); }).join('\r\n') + '\r\n'; }
  var CRC = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xffffffff; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  /** .xlsx tối giản trên trình duyệt (zip không nén) – cùng kiểu ô với máy chủ */
  function toXlsx(rows, sheet, nDays) {
    var x = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var col = function (i) { var s = ''; i++; while (i) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
    var body = rows.map(function (r, ri) { return '<row r="' + (ri + 1) + '">' + r.map(function (c0, ci) { var v = cv(c0), st = c0 && typeof c0 === 'object' ? c0.s || 0 : 0, ref = col(ci) + (ri + 1), sa = st ? ' s="' + st + '"' : ''; if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + sa + '><v>' + v + '</v></c>'; if (v === '' || v == null) return st ? '<c r="' + ref + '"' + sa + '/>' : ''; return '<c r="' + ref + '" t="inlineStr"' + sa + '><is><t xml:space="preserve">' + x(v) + '</t></is></c>'; }).join('') + '</row>'; }).join('');
    var widths = [5, 10, 24, 20, 20]; for (var i = 0; i < nDays; i++) widths.push(6.5); widths.push(10, 8, 9, 11, 12, 12, 10, 30);
    var cols = '<cols>' + widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>';
    var hdr = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    var files = [
      ['[Content_Types].xml', hdr + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
      ['_rels/.rels', hdr + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', hdr + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + x(sheet).slice(0, 31) + '" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', hdr + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', hdr + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FFD92D20"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF0F4"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EFFF"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"><color rgb="FFD5DCE6"/></left><right style="thin"><color rgb="FFD5DCE6"/></right><top style="thin"><color rgb="FFD5DCE6"/></top><bottom style="thin"><color rgb="FFD5DCE6"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="9"><xf/><xf fontId="1" applyFont="1"/><xf fontId="1" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf borderId="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf fillId="2" borderId="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf fontId="2" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf fontId="2" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf></cellXfs></styleSheet>'],
      ['xl/worksheets/sheet1.xml', hdr + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane xSplit="5" ySplit="2" topLeftCell="F3" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>' + cols + '<sheetData>' + body + '</sheetData></worksheet>']
    ];
    var enc = new TextEncoder(), parts = [], central = [], off = 0;
    files.forEach(function (f) {
      var name = enc.encode(f[0]), data = enc.encode(f[1]), crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      var c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      parts.push(new Uint8Array(h.buffer), name, data); central.push(new Uint8Array(c.buffer), name); off += 30 + name.length + data.length;
    });
    var cdLen = central.reduce(function (a, b) { return a + b.length; }, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdLen, true); end.setUint32(16, off, true);
    return new Blob(parts.concat(central, [new Uint8Array(end.buffer)]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  X.buildXlsx = toXlsx; X.exportRows = exportRows;
  function saveBlob(blob, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800); }
  /** Xuất bảng toàn công ty của tháng m (nút ở Tổng quan / Hồ sơ – không lọc) */
  X.exportAll = function (fmt, m) {
    if (X.server) return exportSheet(fmt, m, true);
    api('/api/workplace/timesheet?month=' + m + '&scope=all').then(function (d) { exportSheet(fmt, m, true, d); }).catch(function (e) { toast(e.message); });
  };
  function exportSheet(fmt, month, all, data) {
    var d = data || X.ts.data, m = month || sheetMonth(); if (!d && !X.server) return;
    var slug = !all && X.ts.dept ? '-' + fold(X.ts.dept).replace(/[^a-z0-9]+/g, '-') : '';
    if (!X.server) {
      var rows = exportRows(d, all ? d.rows : sheetRows()), name = 'bang-cham-cong-cong-ty-' + m + slug + '.' + fmt;
      saveBlob(fmt === 'xlsx' ? toXlsx(rows, 'Bang cham cong ' + m, d.days.length) : new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), name);
      toast('Đã xuất ' + name + ' (bản xem thử – tạo trên trình duyệt).'); return;
    }
    var q = '/api/workplace/export?scope=all&month=' + m + '&format=' + fmt + (!all && X.ts.dept ? '&dept=' + encodeURIComponent(X.ts.dept) : '') + (!all && X.ts.q ? '&q=' + encodeURIComponent(X.ts.q) : '');
    fetch(q, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (e) { throw new Error(e.error || 'Không xuất được bảng chấm công (' + r.status + ').'); });
      var cd = r.headers.get('Content-Disposition') || '', name = (/filename="([^"]+)"/.exec(cd) || [])[1] || ('bang-cham-cong-' + m + '.' + fmt);
      return r.blob().then(function (b) { saveBlob(b, name); toast('Đã xuất ' + name); });
    }).catch(function (e) { toast(e.message); });
  }

  // ================================================================ ngày nghỉ lễ (tab Lịch nghỉ công ty)
  function calExtra() {
    var y = X.hol.want || Number((V.calMonth || X.today()).slice(0, 4)), list = X.hol.year === y ? X.hol.list : null, edit = X.hol.canEdit || canEditHr();
    var nav = '<div class="wp-calnav"><button class="wp-btn icon" data-wp="x-holyear" data-arg="-1" title="Năm trước">' + I('left', 16) + '</button><b>Năm ' + y + '</b><button class="wp-btn icon" data-wp="x-holyear" data-arg="1" title="Năm sau">' + I('right', 16) + '</button></div>';
    var rows = !list ? '<div class="wp-empty"><div class="wp-spin"></div>Đang tải ngày lễ…</div>' : list.length ? '<div class="wp-hol-list">' + list.map(function (h) {
      var n = daysBetween(h.start, h.end);
      return '<div class="wp-hol"><i class="wp-tpl-ic purple">' + J('party', 18) + '</i><div class="wp-hol-m"><b>' + E(h.name) + '</b><small>' + E(WD[dow(h.start)] + ' ' + rangeLabel(h.start, h.end)) + ' · ' + n + ' ngày' + (h.note ? ' · ' + E(h.note) : '') + '</small></div>' + chip(h.paid ? 'Có lương · đủ công' : 'Không lương', h.paid ? 'green' : 'gray') +
        (edit ? '<button class="wp-btn icon" data-wp="x-holedit" data-arg="' + h.id + '" title="Sửa">' + I('edit', 15) + '</button><button class="wp-btn icon danger" data-wp="x-holdel" data-arg="' + h.id + '" title="Xoá">' + J('trash', 15) + '</button>' : '') + '</div>';
    }).join('') + '</div>' : '<div class="wp-none">Chưa có ngày nghỉ lễ nào năm ' + y + '.' + (edit ? ' Bấm "Nạp ngày lễ Việt Nam" để điền nhanh.' : '') + '</div>';
    var btns = edit ? '<div class="wp-btnrow"><button class="wp-btn" data-wp="x-holvn" data-arg="' + y + '">' + J('sparkle', 16) + 'Nạp ngày lễ Việt Nam năm ' + y + '</button><button class="wp-btn primary" data-wp="x-holedit" data-arg="">＋ Thêm ngày nghỉ lễ</button></div>' : '';
    return card('Ngày nghỉ lễ theo quy định', chip(edit ? 'HCNS nhập · tự tính đủ công toàn công ty' : 'Toàn công ty được tính đủ công', 'purple'), '<div class="wp-ts-tools">' + nav + '</div>' + rows +
      '<p class="wp-note">Ngày lễ có hưởng lương rơi vào ngày làm việc: mọi nhân sự (đã vào làm trước ngày đó) tự được 1 công, không cần check-in, không bị nhắc chấm công; ngày lễ hiện trên Lịch công ty. Ngày nghỉ bù / hoán đổi do Chính phủ công bố hằng năm – HCNS nhập thêm.</p>' + btns);
  }
  X.calExtra = calExtra;
  function holForm(h) {
    h = h || { name: '', start: X.today(), end: X.today(), paid: true, note: '' };
    G.modal('<form class="wp-modal" data-wp-x="hol" data-id="' + (h.id || '') + '"><div class="wp-mh"><div class="wp-mh-l"><i class="wp-tpl-ic purple">' + J('party', 20) + '</i><div><span class="wp-eyebrow">' + (h.id ? 'SỬA NGÀY NGHỈ LỄ' : 'THÊM NGÀY NGHỈ LỄ') + '</span><h2>' + E(h.name || 'Ngày nghỉ lễ') + '</h2></div></div><button class="wp-x" type="button" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' +
      '<div class="wp-form2">' + X.field('Tên ngày lễ', '<input class="wp-in" name="name" maxlength="120" required value="' + E(h.name) + '" placeholder="VD: Tết Nguyên đán">', true) +
      X.field('Từ ngày', '<input class="wp-in" type="date" name="start" value="' + E(h.start) + '">') + X.field('Đến ngày', '<input class="wp-in" type="date" name="end" value="' + E(h.end) + '">') +
      X.field('Hưởng lương', '<select class="wp-in" name="paid"><option value="1"' + (h.paid ? ' selected' : '') + '>Có – tự tính đủ công</option><option value="0"' + (!h.paid ? ' selected' : '') + '>Không – nghỉ chung không lương</option></select>') +
      X.field('Ghi chú', '<input class="wp-in" name="note" maxlength="300" value="' + E(h.note || '') + '" placeholder="VD: nghỉ bù cho ngày 30/4 rơi vào thứ Bảy">') +
      '</div><p class="wp-err" id="wp-x-err"></p><div class="wp-btnrow end"><button class="wp-btn" type="button" data-wp="close">Huỷ</button><button class="wp-btn primary" type="submit">Lưu ngày lễ</button></div></form>', true);
  }
  function vnPreview(y) {
    var list = vnHolidays(y), have = (X.hol.year === y && X.hol.list) || [];
    var overlap = function (h) { return have.some(function (o) { return o.start <= h.end && o.end >= h.start; }); };
    G.modal('<form class="wp-modal" data-wp-x="holvn"><div class="wp-mh"><div class="wp-mh-l"><i class="wp-tpl-ic purple">' + J('sparkle', 20) + '</i><div><span class="wp-eyebrow">NẠP NGÀY LỄ VIỆT NAM</span><h2>Ngày nghỉ lễ năm ' + y + '</h2></div></div><button class="wp-x" type="button" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' +
      '<p class="wp-note">Theo Bộ luật Lao động 2019 (Điều 112). Tết Nguyên đán và Giỗ Tổ tính theo âm lịch Việt Nam (thuật toán Hồ Ngọc Đức). Kiểm tra lại ngày Chính phủ công bố trước khi lưu – có thể sửa ngày ngay tại đây.</p><div class="wp-vnlist">' +
      list.map(function (h, i) { var dup = overlap(h); return '<div class="wp-vn' + (dup ? ' dup' : '') + '"><label class="wp-vn-c"><input type="checkbox" name="pick" value="' + i + '"' + (dup ? ' disabled' : ' checked') + '></label><div class="wp-vn-m"><input class="wp-in sm" name="name' + i + '" value="' + E(h.name) + '"><div class="wp-vn-d"><input class="wp-in sm" type="date" name="start' + i + '" value="' + h.start + '"><span>→</span><input class="wp-in sm" type="date" name="end' + i + '" value="' + h.end + '"></div>' + (h.note || dup ? '<small>' + E(dup ? 'Đã có ngày lễ trùng khoảng ngày này – bỏ qua.' : h.note) + '</small>' : '') + '</div></div>'; }).join('') +
      '</div><p class="wp-err" id="wp-x-err"></p><div class="wp-btnrow end"><button class="wp-btn" type="button" data-wp="close">Huỷ</button><button class="wp-btn primary" type="submit">Lưu các ngày đã chọn</button></div></form>', true);
  }
  function afterHolChange() { X.hol.list = null; X.ts.data = null; X.refresh(); }

  // ================================================================ cấu hình nhắc chấm công
  X.cfgExtra = function (c, edit) {
    var dis = edit ? '' : ' disabled', on = c.remindEnabled === true || c.remindEnabled === '1';
    var wd = (c.workDays || []).slice().sort(function (a, b) { return ((a + 6) % 7) - ((b + 6) % 7); }).map(function (n) { return WD[n]; }).join(', ');
    var body = '<div class="wp-form2"><label class="wp-f"><span>Nhắc chấm công</span><select class="wp-in" data-wpk="remindEnabled"' + dis + '><option value="1"' + (on ? ' selected' : '') + '>Bật – gửi thông báo theo giờ cài đặt</option><option value="0"' + (!on ? ' selected' : '') + '>Tắt</option></select></label>' +
      '<label class="wp-f"><span>Áp dụng</span><input class="wp-in" disabled value="' + E('Các ngày làm việc: ' + wd) + '"></label>' +
      '<label class="wp-f"><span>Giờ nhắc check-in</span><input class="wp-in" type="time" data-wpk="remindIn" value="' + E(c.remindIn || '07:50') + '"' + dis + '></label>' +
      '<label class="wp-f"><span>Giờ nhắc check-out</span><input class="wp-in" type="time" data-wpk="remindOut" value="' + E(c.remindOut || '17:35') + '"' + dis + '></label></div>' +
      '<div class="wp-rows">' + [['Ai được nhắc', 'Người chưa check-in (từ giờ nhắc vào) / chưa check-out (từ giờ nhắc ra)'], ['Bỏ qua', 'Ngày lễ, ngày nghỉ tuần, nghỉ / vắng mặt đã duyệt, nhân sự miễn chấm công, tài khoản ngừng hoạt động'], ['Không gửi trùng', 'Mỗi người 1 lần / loại / ngày'], ['Tuỳ chọn cá nhân', 'Mỗi nhân sự tự tắt hoặc đặt giờ riêng ở thẻ điểm danh (Tổng quan)']].map(function (r) { return '<div class="wp-row"><span>' + E(r[0]) + '</span><b class="soft">' + E(r[1]) + '</b></div>'; }).join('') + '</div>' +
      (edit ? '<div class="wp-btnrow end">' + '<button class="wp-btn" data-wp="x-remindrun">' + J('bell', 16) + 'Gửi nhắc ngay (theo giờ hiện tại)</button><button class="wp-btn primary" data-wp="cfgsave">Lưu cấu hình</button></div>' : '');
    return card('Thông báo nhắc chấm công', chip(on ? 'Đang bật · ' + (c.remindIn || '') + ' / ' + (c.remindOut || '') : 'Đang tắt', on ? 'green' : 'gray'), body, 'wp-remindcard');
  };

  // ================================================================ thao tác
  X.H['x-remind'] = function () { remindModal(); };
  X.H['x-tsnav'] = function (n) { X.ts.month = X.addMonths(sheetMonth(), Number(n) || 0); X.ts.data = null; loadSheet(); X.paint(); };
  X.H['x-tscell'] = function (a) { cellInfo(a); };
  X.H['x-tsexport'] = function (f) { exportSheet(f === 'csv' ? 'csv' : 'xlsx'); };
  X.H['x-tsprofile'] = function (id) { G.closeModal(); V.profUser = Number(id) || 0; V.profMonth = sheetMonth(); V.prof = null; X.baseH.tab('profile'); };
  X.H['x-holyear'] = function (n) { var y = (X.hol.want || Number((V.calMonth || X.today()).slice(0, 4))) + (Number(n) || 0); X.hol.want = y; X.hol.list = null; loadHolidays(y); X.paint(); };
  X.H['x-holedit'] = function (id) { var h = id ? (X.hol.list || []).filter(function (x) { return String(x.id) === String(id); })[0] : null; holForm(h); };
  X.H['x-holdel'] = function (id) {
    var h = (X.hol.list || []).filter(function (x) { return String(x.id) === String(id); })[0]; if (!h) return;
    G.ask('Xoá ngày lễ "' + h.name + '" (' + rangeLabel(h.start, h.end) + ')? Công những ngày này sẽ tính lại theo chấm công thực tế và sự kiện trên Lịch công ty sẽ được gỡ.', { title: 'Xoá ngày nghỉ lễ', ok: 'Xoá', cancel: 'Không', danger: true }).then(function (y) {
      if (!y) return; api('/api/workplace/holidays/' + Number(h.id), { method: 'DELETE' }).then(function () { toast('Đã xoá ngày lễ.'); afterHolChange(); }).catch(function (e) { toast(e.message); });
    });
  };
  X.H['x-holvn'] = function (y) { vnPreview(Number(y) || Number(X.today().slice(0, 4))); };
  X.H['x-remindrun'] = function (a, el) {
    el.disabled = true;
    api('/api/workplace/reminders/run', { method: 'POST', body: {} }).then(function (d) {
      var n = d.sent.length, inN = d.sent.filter(function (s) { return s.kind === 'in'; }).length;
      G.ask(d.skipped ? 'Không gửi nhắc: ' + d.skipped + '.' : n ? 'Đã gửi ' + n + ' thông báo lúc ' + d.hm + ' (' + inN + ' nhắc check-in, ' + (n - inN) + ' nhắc check-out / chưa chấm công):\n' + d.sent.map(function (s) { return '· ' + s.name; }).join('\n') : 'Không có ai cần nhắc lúc ' + d.hm + ' (đã chấm công, đã được nhắc, hoặc chưa đến giờ nhắc).', { title: 'Nhắc chấm công', ok: 'Đã hiểu', cancel: 'Đóng' });
    }).catch(function (e) { toast(e.message); }).then(function () { el.disabled = false; });
  };
  X.input = function (k, el, change) {
    if (k === 'ts.q') { if (!change) { X.ts.q = el.value; X.paint(); } return true; }
    if (k === 'ts.dept') { if (change) { X.ts.dept = el.value; X.paint(); } return true; }
    if (k === 'x.remind') { if (change) saveRemind({ on: el.checked }).catch(function (e) { toast(e.message); el.checked = !el.checked; }); return true; }
    return false;
  };
  document.addEventListener('submit', function (e) {
    var f = e.target, kind = f.getAttribute && f.getAttribute('data-wp-x'); if (!kind) return;
    e.preventDefault();
    var err = f.querySelector('#wp-x-err'), btn = f.querySelector('button[type=submit]'), fail = function (er) { if (err) err.textContent = er.message; if (btn) btn.disabled = false; };
    if (btn) btn.disabled = true;
    if (kind === 'remind') { saveRemind({ on: f.elements.on.checked, in: f.elements.in.value, out: f.elements.out.value }).then(function () { G.closeModal(); }).catch(fail); return; }
    if (kind === 'hol') {
      var id = f.getAttribute('data-id'), b = { name: f.elements.name.value.trim(), start: f.elements.start.value, end: f.elements.end.value || f.elements.start.value, paid: f.elements.paid.value === '1', note: f.elements.note.value.trim() };
      api('/api/workplace/holidays' + (id ? '/' + Number(id) : ''), { method: id ? 'PUT' : 'POST', body: b }).then(function () { G.closeModal(); toast(id ? 'Đã cập nhật ngày lễ.' : 'Đã thêm ngày lễ – toàn công ty tự được tính đủ công.'); afterHolChange(); }).catch(fail);
      return;
    }
    if (kind === 'holvn') {
      var items = Array.prototype.filter.call(f.querySelectorAll('input[name=pick]'), function (x) { return x.checked && !x.disabled; }).map(function (x) { var i = x.value; return { name: f.elements['name' + i].value.trim(), start: f.elements['start' + i].value, end: f.elements['end' + i].value, paid: true }; });
      if (!items.length) return fail(new Error('Chọn ít nhất một ngày lễ.'));
      api('/api/workplace/holidays', { method: 'POST', body: { items: items } }).then(function (d) { G.closeModal(); toast('Đã nạp ' + d.holidays.length + ' ngày lễ' + (d.skipped.length ? ' (bỏ qua ' + d.skipped.length + ' ngày đã có)' : '') + '.'); afterHolChange(); }).catch(fail);
    }
  });
})();
