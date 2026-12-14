/* Goku CRM V5.4 · Âm lịch Việt Nam (dùng chung)
   Thuật toán thiên văn của Hồ Ngọc Đức (tính điểm Sóc và trung khí theo Jean Meeus), múi giờ +7 (Việt Nam).
   - G.lunar.fromSolar(ngày, tháng, năm) → { day, month, year, leap }  (leap = true nếu là tháng nhuận)
   - G.lunar.toSolar(ngày, tháng, năm, nhuận) → { day, month, year } (hoặc null nếu không tồn tại)
   - G.lunar.label(dương lịch 'YYYY-MM-DD') → '15/8' · mùng 1 → '1/9 AL' · tháng nhuận → '1/4N AL'
   - G.lunar.canChi(năm âm) → 'Bính Ngọ'
   Không phụ thuộc DOM; chạy được cả trong Node (module.exports) để kiểm thử / máy chủ dùng lại (vd tính Tết). */
(function (root) {
  'use strict';
  var PI = Math.PI, TZ = 7;
  var INT = Math.floor;

  /** Số ngày Julius của ngày dương lịch dd/mm/yyyy */
  function jdFromDate(dd, mm, yy) {
    var a = INT((14 - mm) / 12), y = yy + 4800 - a, m = mm + 12 * a - 3;
    var jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - INT(y / 100) + INT(y / 400) - 32045;
    if (jd < 2299161) jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083;
    return jd;
  }
  /** Ngày dương lịch từ số ngày Julius */
  function jdToDate(jd) {
    var a, b, c;
    if (jd > 2299160) { a = jd + 32044; b = INT((4 * a + 3) / 146097); c = a - INT((b * 146097) / 4); }
    else { b = 0; c = jd + 32082; }
    var d = INT((4 * c + 3) / 1461), e = c - INT((1461 * d) / 4), m = INT((5 * e + 2) / 153);
    return [e - INT((153 * m + 2) / 5) + 1, m + 3 - 12 * INT(m / 10), b * 100 + d - 4800 + INT(m / 10)];
  }
  /** Thời điểm Sóc thứ k (tính từ 1/1/1900) – số ngày Julius (thực) */
  function newMoon(k) {
    var T = k / 1236.85, T2 = T * T, T3 = T2 * T, dr = PI / 180;
    var Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
    Jd1 = Jd1 + 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
    var M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
    var Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
    var F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
    var C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
    C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
    C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
    C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
    C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
    C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
    C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
    var deltat = T < -11 ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
    return Jd1 + C1 - deltat;
  }
  /** Kinh độ mặt trời (radian) tại thời điểm jdn */
  function sunLongitude(jdn) {
    var T = (jdn - 2451545.0) / 36525, T2 = T * T, dr = PI / 180;
    var M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
    var L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
    var DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
    DL = DL + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
    var L = (L0 + DL) * dr;
    L = L - PI * 2 * INT(L / (PI * 2));
    return L;
  }
  function getNewMoonDay(k) { return INT(newMoon(k) + 0.5 + TZ / 24); }
  function getSunLongitude(dayNumber) { return INT(sunLongitude(dayNumber - 0.5 - TZ / 24) / PI * 6); }
  /** Ngày bắt đầu tháng 11 âm lịch của năm yy */
  function getLunarMonth11(yy) {
    var off = jdFromDate(31, 12, yy) - 2415021;
    var k = INT(off / 29.530588853);
    var nm = getNewMoonDay(k);
    if (getSunLongitude(nm) >= 9) nm = getNewMoonDay(k - 1);
    return nm;
  }
  /** Vị trí tháng nhuận (tính từ tháng 11 âm năm trước) */
  function getLeapMonthOffset(a11) {
    var k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5), last, i = 1;
    var arc = getSunLongitude(getNewMoonDay(k + i));
    do { last = arc; i++; arc = getSunLongitude(getNewMoonDay(k + i)); } while (arc !== last && i < 14);
    return i - 1;
  }

  var cache = {};
  function fromSolar(dd, mm, yy) {
    dd = Number(dd); mm = Number(mm); yy = Number(yy);
    var key = yy * 10000 + mm * 100 + dd;
    if (cache[key]) return cache[key];
    var dayNumber = jdFromDate(dd, mm, yy);
    var k = INT((dayNumber - 2415021.076998695) / 29.530588853);
    var monthStart = getNewMoonDay(k + 1);
    if (monthStart > dayNumber) monthStart = getNewMoonDay(k);
    var a11 = getLunarMonth11(yy), b11 = a11, lunarYear;
    if (a11 >= monthStart) { lunarYear = yy; a11 = getLunarMonth11(yy - 1); }
    else { lunarYear = yy + 1; b11 = getLunarMonth11(yy + 1); }
    var lunarDay = dayNumber - monthStart + 1;
    var diff = INT((monthStart - a11) / 29);
    var leap = false, lunarMonth = diff + 11;
    if (b11 - a11 > 365) {
      var leapMonthDiff = getLeapMonthOffset(a11);
      if (diff >= leapMonthDiff) { lunarMonth = diff + 10; if (diff === leapMonthDiff) leap = true; }
    }
    if (lunarMonth > 12) lunarMonth = lunarMonth - 12;
    if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
    var out = { day: lunarDay, month: lunarMonth, year: lunarYear, leap: leap };
    cache[key] = out;
    return out;
  }
  function toSolar(lunarDay, lunarMonth, lunarYear, lunarLeap) {
    var a11, b11;
    if (lunarMonth < 11) { a11 = getLunarMonth11(lunarYear - 1); b11 = getLunarMonth11(lunarYear); }
    else { a11 = getLunarMonth11(lunarYear); b11 = getLunarMonth11(lunarYear + 1); }
    var k = INT(0.5 + (a11 - 2415021.076998695) / 29.530588853);
    var off = lunarMonth - 11;
    if (off < 0) off += 12;
    if (b11 - a11 > 365) {
      var leapOff = getLeapMonthOffset(a11), leapMonth = leapOff - 2;
      if (leapMonth < 0) leapMonth += 12;
      if (lunarLeap && lunarMonth !== leapMonth) return null;
      if (lunarLeap || off >= leapOff) off += 1;
    } else if (lunarLeap) return null;
    var d = jdToDate(getNewMoonDay(k + off) + lunarDay - 1);
    return { day: d[0], month: d[1], year: d[2] };
  }
  function parse(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }
  /** Nhãn ngắn hiển thị dưới ngày dương: '15/8'; mùng 1 → '1/9 AL'; tháng nhuận thêm 'N' */
  function label(iso) {
    var p = parse(iso); if (!p) return '';
    var l = fromSolar(p.d, p.m, p.y);
    return l.day + '/' + l.month + (l.leap ? 'N' : '') + (l.day === 1 ? ' AL' : '');
  }
  var CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'];
  var CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
  function canChi(lunarYear) { return CAN[(lunarYear + 6) % 10] + ' ' + CHI[(lunarYear + 8) % 12]; }
  /** Mô tả đầy đủ: 'Ngày 15 tháng 8 năm Bính Ngọ' (tháng nhuận: 'tháng 4 nhuận') */
  function describe(iso) {
    var p = parse(iso); if (!p) return '';
    var l = fromSolar(p.d, p.m, p.y);
    return 'Ngày ' + l.day + ' tháng ' + l.month + (l.leap ? ' nhuận' : '') + ' năm ' + canChi(l.year);
  }
  /** Một số ngày lễ âm lịch quen thuộc (để tô màu / ghi chú) */
  var FEAST = { '1/1': 'Tết Nguyên Đán', '2/1': 'Mùng 2 Tết', '3/1': 'Mùng 3 Tết', '15/1': 'Rằm tháng Giêng', '10/3': 'Giỗ Tổ Hùng Vương', '15/4': 'Lễ Phật Đản', '5/5': 'Tết Đoan Ngọ', '15/7': 'Lễ Vu Lan', '15/8': 'Tết Trung Thu', '23/12': 'Ông Công Ông Táo' };
  function feast(iso) {
    var p = parse(iso); if (!p) return '';
    var l = fromSolar(p.d, p.m, p.y);
    return l.leap ? '' : (FEAST[l.day + '/' + l.month] || '');
  }

  var api = { fromSolar: fromSolar, toSolar: toSolar, label: label, canChi: canChi, describe: describe, feast: feast, jdFromDate: jdFromDate };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) { root.GOKU = root.GOKU || {}; root.GOKU.lunar = api; }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));
