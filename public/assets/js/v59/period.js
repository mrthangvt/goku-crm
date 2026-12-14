/* Goku CRM V5.9.1 · Bộ lọc thời gian dùng chung cho trang Hợp đồng & Phiếu thu (modul revenue) – HÀM THUẦN, chạy được
   ở trình duyệt (window.GokuPeriod), bản offline và Node (kiểm thử).
   - Hợp đồng: căn cứ = NGÀY KÝ (signDate); HĐ chưa có ngày ký là một mục riêng "Chưa có ngày ký".
   - Phiếu thu: căn cứ = NGÀY THU (receivedDate – ngày tiền về); phiếu chưa có ngày thu → ngày trên phiếu (date) → ngày lập (createdAt).
   - Chế độ: cả năm · quý · tháng · khoảng ngày; "Tất cả" = mọi thời gian.
   - Tuỳ chọn "Kèm HĐ trước kỳ còn công nợ": HĐ ký trước kỳ (hoặc chưa có ngày ký) còn phải thu > 0 vẫn hiện (đánh dấu "trước kỳ").
   - Tách tiền HĐ: gốc / phát sinh / tổng sau phát sinh; thu thừa (không làm tròn về 0) và còn lại ròng. */
(function (root) {
  'use strict';
  var list = function (v) { return Array.isArray(v) ? v : []; };
  var isDate = function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s + 'T00:00:00Z')); };
  var d10 = function (s) { var v = String(s || '').slice(0, 10); return isDate(v) ? v : ''; };
  var today = function () { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var fmt = function (s) { var v = d10(s); return v ? v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(0, 4) : ''; };
  var MODES = ['year', 'quarter', 'month', 'range'];

  /** Ngày căn cứ của hợp đồng (ngày ký) – '' nếu chưa có */
  function contractDay(c) { return d10(c && c.signDate); }
  /** Ngày căn cứ của phiếu thu: { day, by: 'paid' (ngày tiền về) | 'date' (ngày trên phiếu) | 'created' (ngày lập) | '' } */
  function receiptDay(r) {
    if (!r) return { day: '', by: '' };
    var a = d10(r.receivedDate); if (a) return { day: a, by: 'paid' };
    var b = d10(r.date); if (b) return { day: b, by: 'date' };
    var c = d10(r.createdAt); if (c) return { day: c, by: 'created' };
    return { day: '', by: '' };
  }
  /** Chuẩn hoá lựa chọn: { year: 'YYYY' | 'all' | 'none', mode, q (1-4), m (1-12), from, to, carry } – mặc định năm hiện tại */
  function norm(sel, day) {
    sel = sel || {}; day = d10(day) || today();
    var y = String(sel.year == null ? '' : sel.year);
    if (!/^(\d{4}|all|none)$/.test(y)) y = day.slice(0, 4);
    var mode = MODES.indexOf(sel.mode) >= 0 ? sel.mode : 'year';
    if (y === 'all' && mode !== 'range') mode = 'year';
    if (y === 'none') mode = 'year';
    var q = Math.min(4, Math.max(1, Math.round(Number(sel.q) || Math.ceil(Number(day.slice(5, 7)) / 3)))), m = Math.min(12, Math.max(1, Math.round(Number(sel.m) || Number(day.slice(5, 7)))));
    var from = d10(sel.from), to = d10(sel.to);
    if (mode === 'range') { if (!from && !to) { from = (y === 'all' ? day.slice(0, 4) : y) + '-01-01'; to = day; } if (from && to && from > to) { var t = from; from = to; to = t; } }
    return { year: y, mode: mode, q: q, m: m, from: mode === 'range' ? from : '', to: mode === 'range' ? to : '', carry: sel.carry === true };
  }
  /** Khoảng ngày [from, to] của lựa chọn; null = mọi thời gian; { none: true } = chưa có ngày */
  function bounds(sel) {
    sel = norm(sel);
    if (sel.year === 'none') return { none: true };
    if (sel.mode === 'range') return { from: sel.from || '0000-01-01', to: sel.to || '9999-12-31' };
    if (sel.year === 'all') return null;
    var y = sel.year;
    if (sel.mode === 'quarter') { var s = (sel.q - 1) * 3 + 1; return { from: y + '-' + pad(s) + '-01', to: y + '-' + pad(s + 2) + '-' + pad(new Date(Date.UTC(+y, s + 2, 0)).getUTCDate()) }; }
    if (sel.mode === 'month') return { from: y + '-' + pad(sel.m) + '-01', to: y + '-' + pad(sel.m) + '-' + pad(new Date(Date.UTC(+y, sel.m, 0)).getUTCDate()) };
    return { from: y + '-01-01', to: y + '-12-31' };
  }
  /** Ngày (YYYY-MM-DD hoặc '') có nằm trong lựa chọn? */
  function inPeriod(day, sel) {
    var b = bounds(sel), d = d10(day);
    if (!b) return true;
    if (b.none) return !d;
    return !!d && d >= b.from && d <= b.to;
  }
  /** Hợp đồng khớp bộ lọc: 0 = không, 1 = trong kỳ, 2 = trước kỳ / chưa có ngày ký nhưng còn công nợ (khi bật carry).
      leftOf(c) → số còn phải thu (> 0 mới kèm). */
  function matchContract(c, sel, leftOf) {
    sel = norm(sel);
    var d = contractDay(c);
    if (inPeriod(d, sel)) return 1;
    if (!sel.carry) return 0;
    return carryable(c, sel, leftOf) ? 2 : 0;
  }
  /** HĐ ký trước kỳ (hoặc chưa có ngày ký) còn phải thu – ứng viên "Kèm HĐ trước kỳ còn công nợ" */
  function carryable(c, sel, leftOf) {
    sel = norm(sel);
    var b = bounds(sel); if (!b || b.none) return false;
    if (!c || c.status === 'Đã huỷ' || c.status === 'Nháp') return false;
    var d = contractDay(c);
    if (d && d >= b.from) return false;
    return (typeof leftOf === 'function' ? Number(leftOf(c)) || 0 : 0) > 1;
  }
  /** Danh sách năm có dữ liệu (giảm dần) + số lượng; năm hiện tại luôn có; 'none' = chưa có ngày */
  function yearsOf(items, dayFn, day) {
    var s = {}, none = 0;
    list(items).forEach(function (x) { var d = dayFn(x); d = d && typeof d === 'object' ? d.day : d; d = d10(d); if (d) s[d.slice(0, 4)] = (s[d.slice(0, 4)] || 0) + 1; else none++; });
    var cy = (d10(day) || today()).slice(0, 4); if (!s[cy]) s[cy] = 0;
    var out = Object.keys(s).sort().reverse().map(function (y) { return { year: y, count: s[y] }; });
    if (none) out.push({ year: 'none', count: none });
    return out;
  }
  /** 12 tháng của 1 năm: [{ m, count, amount }] – amountFn(x) tiền tính vào tháng */
  function monthBuckets(items, dayFn, amountFn, year) {
    var out = []; for (var i = 1; i <= 12; i++) out.push({ m: i, count: 0, amount: 0 });
    list(items).forEach(function (x) { var d = dayFn(x); d = d && typeof d === 'object' ? d.day : d; d = d10(d); if (!d || d.slice(0, 4) !== String(year)) return; var b = out[+d.slice(5, 7) - 1]; b.count++; b.amount += Number(amountFn ? amountFn(x) : 0) || 0; });
    return out;
  }
  /** Nhãn lựa chọn: "Năm 2026", "Quý 3/2026", "Tháng 11/2026", "01/03/2026 – 15/05/2026", "Tất cả thời gian", "Chưa có ngày ký" */
  function label(sel, noneLabel) {
    sel = norm(sel);
    if (sel.year === 'none') return noneLabel || 'Chưa có ngày ký';
    if (sel.mode === 'range') return (sel.from ? fmt(sel.from) : '…') + ' – ' + (sel.to ? fmt(sel.to) : '…');
    if (sel.year === 'all') return 'Tất cả thời gian';
    if (sel.mode === 'quarter') return 'Quý ' + sel.q + '/' + sel.year;
    if (sel.mode === 'month') return 'Tháng ' + sel.m + '/' + sel.year;
    return 'Năm ' + sel.year;
  }

  // ------------------------------------------------------------------ tiền hợp đồng
  var vatNum = function (v) { return v === 'KCT' || v === '' || v == null ? 0 : (Number(v) || 0); };
  var hasVat = function (x) { return x && x.vatRate !== undefined && x.vatRate !== null && x.vatRate !== ''; };
  /** Tách giá trị HĐ (sau VAT): gốc (HĐ ban đầu) / phát sinh (nghiệm thu tăng giảm, gồm VAT) / tổng sau phát sinh (= c.total) */
  function split(c) {
    c = c || {};
    var total = Math.round(Number(c.total) || 0), adjPre = 0, adj = 0, lines = Array.isArray(c.acceptance) ? c.acceptance : null;
    if (lines) lines.forEach(function (x) { var sg = x && x.kind === 'dec' ? -1 : 1, a = Math.max(0, Math.round(Number(x && x.amount) || 0)), r = hasVat(x) ? vatNum(x.vatRate) : vatNum(c.vatRate); adjPre += sg * a; adj += sg * (a + Math.round(a * r / 100)); });
    else if (Number(c.acceptanceTotal)) { adjPre = Math.round(Number(c.acceptanceTotal)); adj = adjPre + Math.round(adjPre * vatNum(c.vatRate) / 100); }
    return { orig: total - adj, adjPre: adjPre, adj: adj, total: total };
  }
  /** Tiền của 1 HĐ với số đã thu: còn phải thu (≥ 0), thu thừa (≥ 0), còn lại ròng (có thể âm) */
  function money(c, paid) {
    var s = split(c), p = Math.round(Number(paid) || 0), net = s.total - p;
    return { orig: s.orig, adj: s.adj, adjPre: s.adjPre, total: s.total, paid: p, left: Math.max(0, net), over: Math.max(0, -net), net: net };
  }
  /** Cộng dồn: { n, orig, adj, total, paid, left, over, overN, net } */
  function sum(cs, paidOf) {
    var t = { n: 0, orig: 0, adj: 0, adjN: 0, total: 0, paid: 0, left: 0, over: 0, overN: 0, net: 0 };
    list(cs).forEach(function (c) { var m = money(c, paidOf ? paidOf(c) : 0); t.n++; t.orig += m.orig; t.adj += m.adj; if (m.adj) t.adjN++; t.total += m.total; t.paid += m.paid; t.left += m.left; t.over += m.over; if (m.over > 0) t.overN++; t.net += m.net; });
    return t;
  }
  /** Đọc / ghi lựa chọn đã nhớ (localStorage – bọc try/catch, trình duyệt chặn lưu vẫn chạy) */
  function load(key) { try { var s = root.localStorage && root.localStorage.getItem(key); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function keep(key, sel) { try { if (root.localStorage) root.localStorage.setItem(key, JSON.stringify(sel)); } catch (e) {} }

  var API = { MODES: MODES, d10: d10, today: today, contractDay: contractDay, receiptDay: receiptDay, norm: norm, bounds: bounds, inPeriod: inPeriod, matchContract: matchContract, carryable: carryable,
    yearsOf: yearsOf, monthBuckets: monthBuckets, label: label, split: split, money: money, sum: sum, load: load, keep: keep };
  if (typeof module === 'object' && module && module.exports) module.exports = API; else root.GokuPeriod = API;
})(typeof window !== 'undefined' ? window : this);
