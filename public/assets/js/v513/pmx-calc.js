/* Goku CRM V5.13 · Project Manager – LÕI TÍNH TOÁN DÙNG CHUNG (máy chủ server/pmx.js + trình duyệt)
   Chuyển nguyên quy tắc từ ứng dụng Goku PM (pm.goku.agency) sang CRM:
   - Dự án → Module → Hạng mục bàn giao; tiến độ / trạng thái / Start / End TỰ TÍNH từ node "Milestone" (progress).
   - Hạng mục %: % milestone CAO NHẤT đã đạt (được nhảy cóc); Final → Hoàn thành, không thêm node tiến độ.
   - Module % = trung bình hạng mục; dự án % = trung bình module (bỏ module "Input thông tin toàn dự án").
   - Deadline chỉ nhập ở hạng mục; module = deadline muộn nhất của hạng mục; dự án = muộn nhất của module.
   - Trễ hạn: done_late / late / at_risk (≤ 2 ngày làm việc và < 70%), lịch T2–T6, giờ Việt Nam (UTC+7).
   - Ảnh chụp tiến độ hằng ngày lúc 22:00; trục thời gian (zoom Tháng / Tuần / Ngày / Chi tiết). */
(function (root) {
  'use strict';
  var DAY_MS = 86400000, VN_MS = 7 * 3600000, SNAPSHOT_HOUR = 22;
  var DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  var t = function (v) { return v == null ? NaN : typeof v === 'number' ? v : Date.parse(v); };

  // ------------------------------------------------------------------ lịch Việt Nam
  function dayOf(instant) { return new Date(t(instant) + VN_MS).toISOString().slice(0, 10); }
  function dayMs(day) { if (!DAY_RE.test(String(day))) throw new Error('Ngày không hợp lệ "' + day + '"'); var ms = Date.parse(day + 'T00:00:00Z'); if (isNaN(ms)) throw new Error('Ngày không hợp lệ "' + day + '"'); return ms; }
  function addDays(day, n) { return new Date(dayMs(day) + n * DAY_MS).toISOString().slice(0, 10); }
  function cutoffOf(day) { return new Date(dayMs(day) + SNAPSHOT_HOUR * 3600000 - VN_MS).toISOString(); }
  function lastDueSnapshotDay(now) { var n = now == null ? Date.now() : t(now), today = dayOf(n); return n >= Date.parse(cutoffOf(today)) ? today : addDays(today, -1); }
  function daysInRange(from, to) { var out = []; for (var d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; }
  function isWorkingDay(day) { var w = new Date(dayMs(day)).getUTCDay(); return w !== 0 && w !== 6; }
  /** Số ngày làm việc trong (from, to]; 0 khi to ≤ from. T6 → T2 = 1. */
  function workingDaysBetween(from, to) { var c = 0; for (var d = addDays(from, 1); d <= to; d = addDays(d, 1)) if (isWorkingDay(d)) c++; return c; }
  /** Thời điểm node: hôm nay → bây giờ; ngày trước → ngày đó vào cùng giờ hiện tại (giờ VN). */
  function nodeCreatedAt(date, now) {
    var n = now == null ? Date.now() : t(now), today = dayOf(n);
    if (!date || date >= today) return new Date(n).toISOString();
    var tod = (n + VN_MS) % DAY_MS;
    return new Date(dayMs(date) + tod - VN_MS).toISOString();
  }

  // ------------------------------------------------------------------ milestone mẫu
  var DEFAULT_TEMPLATE = [{ name: 'Cam Angle & mood tone', percent: 20 }, { name: 'Draft 0', percent: 30 }, { name: 'Draft 1', percent: 50 }, { name: 'Draft 2', percent: 70 }, { name: 'Final', percent: 100 }];
  var PALETTE = ['#7F77DD', '#1D9E75', '#378ADD', '#BA7517', '#639922', '#D85A30', '#0F6E56', '#534AB7'];
  var FEEDBACK_COLOR = '#D4537E', INPUT_COLOR = '#5F5E5A', MAX_MILESTONES = 12;
  var INPUT_MODULE_NAME = 'Input thông tin toàn dự án';
  function milestoneColor(m) { return m.color || PALETTE[(m.sort || 0) % PALETTE.length]; }
  function validateTemplate(items) {
    var p = [];
    if (!items || !items.length || items.length > MAX_MILESTONES) return ['Cần từ 1 đến ' + MAX_MILESTONES + ' milestone'];
    var names = {};
    items.forEach(function (it, i) {
      var k = String(it.name || '').trim().toLowerCase();
      if (!k) p.push('Milestone ' + (i + 1) + ': thiếu tên'); else if (names[k]) p.push('Milestone ' + (i + 1) + ': tên "' + it.name + '" bị trùng');
      names[k] = 1;
      var pc = it.percent;
      if (!(typeof pc === 'number' && Math.floor(pc) === pc) || pc < 1 || pc > 100) p.push('Milestone ' + (i + 1) + ': % phải là số nguyên 1–100');
      else if (i > 0 && pc <= items[i - 1].percent) p.push('Milestone ' + (i + 1) + ': % phải lớn hơn milestone trước');
    });
    if (items[items.length - 1].percent !== 100) p.push('Milestone cuối (Final) phải là 100%');
    return p;
  }

  // ------------------------------------------------------------------ rollup
  var EMPTY = { status: 'not_started', percent: 0, startAt: null, endAt: null, currentMilestoneId: null, currentMilestoneReachedAt: null };
  /** nodes: node tiến độ { milestoneId, createdAt } ; msById: { id: {id, percent, sort, isFinal} } */
  function rollupDeliverable(nodes, msById) {
    var top = null, topAt = null, start = null, end = null;
    (nodes || []).forEach(function (n) {
      var m = msById[n.milestoneId]; if (!m) return;
      var at = t(n.createdAt);
      if (start === null || at < start) start = at;
      if (m.isFinal && (end === null || at < end)) end = at;
      if (!top || m.sort > top.sort) { top = m; topAt = at; }
      else if (m.id === top.id && topAt !== null && at < topAt) topAt = at;
    });
    if (!top) return Object.assign({}, EMPTY);
    var iso = function (x) { return x === null ? null : new Date(x).toISOString(); };
    return { status: end !== null ? 'complete' : 'in_progress', percent: top.percent, startAt: iso(start), endAt: iso(end), currentMilestoneId: top.id, currentMilestoneReachedAt: iso(topAt) };
  }
  function statusFromPercent(p) { return p <= 0 ? 'not_started' : p >= 100 ? 'complete' : 'in_progress'; }
  /** Module = TB hạng mục; dự án = TB module. Start sớm nhất; End muộn nhất khi TẤT CẢ hoàn thành. Nhóm rỗng = 0%. */
  function rollupAggregate(children) {
    if (!children || !children.length) return { status: 'not_started', percent: 0, startAt: null, endAt: null };
    var sum = 0, s = null, allDone = true, e = null;
    children.forEach(function (c) {
      sum += c.percent;
      if (c.startAt) { var x = t(c.startAt); if (s === null || x < s) s = x; }
      if (c.status !== 'complete' || !c.endAt) allDone = false; else { var y = t(c.endAt); if (e === null || y > e) e = y; }
    });
    var pct = sum / children.length;
    return { status: statusFromPercent(pct), percent: pct, startAt: s === null ? null : new Date(s).toISOString(), endAt: allDone && e !== null ? new Date(e).toISOString() : null };
  }
  /** input: { milestones, modules[{id,isProjectInput}], deliverables[{id,moduleId}], progressNodes[{deliverableId,milestoneId,createdAt}] } */
  function buildRollups(input) {
    var ms = {}; (input.milestones || []).forEach(function (m) { ms[m.id] = m; });
    var byD = {}; (input.progressNodes || []).forEach(function (n) { (byD[n.deliverableId] = byD[n.deliverableId] || []).push(n); });
    var dR = {}, byM = {};
    (input.deliverables || []).forEach(function (d) { var r = rollupDeliverable(byD[d.id] || [], ms); dR[d.id] = r; (byM[d.moduleId] = byM[d.moduleId] || []).push(r); });
    var mR = {}, list = [];
    (input.modules || []).forEach(function (m) { if (m.isProjectInput) return; mR[m.id] = rollupAggregate(byM[m.id] || []); list.push(mR[m.id]); });
    return { deliverables: dR, modules: mR, project: rollupAggregate(list) };
  }
  function rollupDeadlines(modules, deliverables) {
    var byM = {}; (modules || []).forEach(function (m) { byM[m.id] = null; });
    (deliverables || []).forEach(function (d) { if (!(d.moduleId in byM) || !d.deadline) return; if (byM[d.moduleId] === null || d.deadline > byM[d.moduleId]) byM[d.moduleId] = d.deadline; });
    var p = null; (modules || []).forEach(function (m) { if (m.isProjectInput) return; var x = byM[m.id]; if (x && (p === null || x > p)) p = x; });
    return { modules: byM, project: p };
  }
  function milestoneCells(nodes, msIds) {
    var cells = {}; msIds.forEach(function (id) { cells[id] = { milestoneId: id, count: 0, latestNodeId: null, latestAt: null }; });
    (nodes || []).forEach(function (n) { var c = cells[n.milestoneId]; if (!c) return; c.count++; if (!c.latestAt || t(n.createdAt) >= t(c.latestAt)) { c.latestAt = n.createdAt; c.latestNodeId = n.id; } });
    return msIds.map(function (id) { return cells[id]; });
  }
  var AT_RISK_DAYS = 2, AT_RISK_BELOW = 70;
  /** { deadline, status, percent, endAt } , today "YYYY-MM-DD" → { flag: null|late|at_risk|done_late, daysLate } */
  function computeSlip(x, today) {
    if (!x || !x.deadline) return { flag: null, daysLate: null };
    if (x.status === 'complete') {
      if (!x.endAt) return { flag: null, daysLate: null };
      var ed = dayOf(x.endAt);
      return ed <= x.deadline ? { flag: null, daysLate: null } : { flag: 'done_late', daysLate: Math.max(1, workingDaysBetween(x.deadline, ed)) };
    }
    if (today > x.deadline) return { flag: 'late', daysLate: Math.max(1, workingDaysBetween(x.deadline, today)) };
    if (workingDaysBetween(today, x.deadline) <= AT_RISK_DAYS && x.percent < AT_RISK_BELOW) return { flag: 'at_risk', daysLate: null };
    return { flag: null, daysLate: null };
  }
  var STATUS_LABEL = { not_started: 'Chưa bắt đầu', in_progress: 'Đang làm', complete: 'Hoàn thành' };
  var KIND_LABEL = { progress: 'Milestone', feedback: 'Feedback', input: 'Input' };

  // ------------------------------------------------------------------ lọc / dòng bảng
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').trim(); }
  function filterMine(modules, me) {
    if (!me) return modules.slice();
    var out = [];
    modules.forEach(function (m) {
      if (m.isProjectInput || (m.pmIds || []).indexOf(me) >= 0) return out.push(m);
      var ds = m.deliverables.filter(function (d) { return (d.members || []).concat(d.staff || []).some(function (u) { return String(u.id) === String(me); }); });
      if (ds.length) out.push(Object.assign({}, m, { deliverables: ds }));
    });
    return out;
  }
  /** filters: { statuses: [], query, mine } – rollup tính trước khi lọc nên module cha giữ số thật. */
  function filterModules(all, f) {
    var q = norm(f.query), st = f.statuses || [], out = [];
    filterMine(all, f.mine).forEach(function (m) {
      if (m.isProjectInput) { if (!st.length && (!q || norm(m.name).indexOf(q) >= 0)) out.push(m); return; }
      var hit = q !== '' && norm(m.name).indexOf(q) >= 0;
      var ds = m.deliverables.filter(function (d) { return (!st.length || st.indexOf(d.rollup.status) >= 0) && (!q || hit || norm(d.name).indexOf(q) >= 0); });
      if (!ds.length && (st.length || (q && !hit))) return;
      out.push(Object.assign({}, m, { deliverables: ds }));
    });
    return out;
  }
  function rowNumbers(modules) { var o = {}, n = 0; modules.forEach(function (m) { if (m.isProjectInput) return; n++; o[m.id] = String(n); m.deliverables.forEach(function (d, i) { o[d.id] = n + '.' + (i + 1); }); }); return o; }

  // ------------------------------------------------------------------ trục thời gian
  var dayIdx = function (instant) { return Math.floor((t(instant) + VN_MS) / DAY_MS); };
  var dayIdxOfKey = function (k) { return Math.round(dayMs(k) / DAY_MS); };
  var keyOfIdx = function (i) { return new Date(i * DAY_MS).toISOString().slice(0, 10); };
  var dow = function (i) { return (((i + 4) % 7) + 7) % 7; };
  var MIN_PX = 4, MAX_PX = 240;
  var ZOOM = ['month', 'week', 'day', 'detail'], ZOOM_PX = { month: 8, week: 22, day: 44, detail: 110 }, ZOOM_LABEL = { month: 'Tháng', week: 'Tuần', day: 'Ngày', detail: 'Chi tiết' };
  var lod = function (px) { return px < 14 ? 'month' : px < 31 ? 'week' : px < 70 ? 'day' : 'detail'; };
  var clampPx = function (p) { return Math.min(MAX_PX, Math.max(MIN_PX, p)); };
  function stepPx(px, dir) {
    var pr = ZOOM.map(function (l) { return ZOOM_PX[l]; });
    if (dir > 0) { var nx = pr.find(function (p) { return p > px * 1.02; }); return clampPx(nx || px * 1.25); }
    var pv = pr.slice().reverse().find(function (p) { return p < px / 1.02; }); return clampPx(pv || Math.max(MIN_PX, px / 1.25));
  }
  var ROW_H = { module: 40, month: 30, week: 34, day: 48, detail: 88 };
  function timelineRange(startDay, deadlineDay, todayDay, extra) {
    var f = Math.min(startDay == null ? todayDay : startDay, todayDay), l = Math.max(deadlineDay == null ? todayDay : deadlineDay, todayDay);
    (extra || []).forEach(function (d) { if (d < f) f = d; if (d > l) l = d; });
    return { firstDay: f - 7, dayCount: l + 14 - (f - 7) + 1 };
  }
  function segments(nodes, milestones, todayDay) {
    var info = {}; milestones.forEach(function (m) { info[m.id] = m; });
    var pr = (nodes || []).filter(function (n) { return n.kind === 'progress' && n.milestoneId && info[n.milestoneId]; })
      .map(function (n) { return { id: n.milestoneId, at: t(n.createdAt) }; }).sort(function (a, b) { return a.at - b.at || info[a.id].sort - info[b.id].sort; });
    var starts = [], reached = -1;
    pr.forEach(function (n) { var s = info[n.id].sort; if (s <= reached) return; reached = s; starts.push({ milestoneId: n.id, startDay: dayIdx(n.at) }); });
    var out = [];
    starts.forEach(function (s, i) {
      var nx = starts[i + 1], end = nx ? nx.startDay : info[s.milestoneId].isFinal ? s.startDay + 1 : Math.max(todayDay + 1, s.startDay + 1);
      if (end > s.startDay || !nx) out.push({ milestoneId: s.milestoneId, startDay: s.startDay, endDay: Math.max(end, s.startDay + 1) });
    });
    return out;
  }
  function groupByDay(nodes) {
    var by = {};
    (nodes || []).forEach(function (n) { var d = dayIdx(n.createdAt); (by[d] = by[d] || []).push(n); });
    return Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).map(function (d) { return { day: d, items: by[d].sort(function (x, y) { return t(y.createdAt) - t(x.createdAt); }) }; });
  }
  function periodBands(startDay, firstNodeDay, deadlineDay, todayDay, complete) {
    if (deadlineDay == null) return null;
    var s = startDay != null ? startDay : firstNodeDay != null ? firstNodeDay : todayDay;
    return { planned: s <= deadlineDay ? { from: s, to: deadlineDay } : null, overdue: !complete && todayDay > deadlineDay ? { from: deadlineDay + 1, to: todayDay } : null };
  }
  var WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'], pad = function (n) { return (n < 10 ? '0' : '') + n; };
  function ymd(i) { var d = new Date(i * DAY_MS); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; }
  function monthTicks(firstDay, dayCount, px, from, to) {
    var out = [], last = firstDay + dayCount - 1, c = ymd(from), y = c.y, m = c.m;
    for (var g = 0; g < 600; g++) {
      var s = Math.round(Date.UTC(y, m - 1, 1) / DAY_MS); if (s > to) break;
      var ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1, e = Math.round(Date.UTC(ny, nm - 1, 1) / DAY_MS) - 1;
      var a = Math.max(s, firstDay), w = (Math.min(e, last) - a + 1) * px;
      out.push({ x: (a - firstDay) * px, width: w, label: w >= 96 ? 'Tháng ' + m + '/' + y : 'T' + m });
      y = ny; m = nm;
    }
    return out;
  }
  function dayTicks(firstDay, px, level, from, to, todayDay) {
    var out = [], weekly = level === 'month' || level === 'week';
    for (var d = from; d <= to; d++) {
      var w = dow(d); if (weekly && w !== 1) continue;
      var c = ymd(d);
      out.push({ day: d, x: (d - firstDay) * px, width: (weekly ? 7 : 1) * px,
        label: level === 'month' ? pad(c.d) : level === 'week' ? pad(c.d) + '/' + pad(c.m) : level === 'day' ? pad(c.d) : WD[w] + ' ' + pad(c.d) + '/' + pad(c.m),
        sub: level === 'day' ? WD[w] : '', weekend: !weekly && (w === 0 || w === 6), today: d === todayDay || (weekly && todayDay >= d && todayDay < d + 7) });
    }
    return out;
  }
  function classifyLink(url) {
    var h; try { h = new URL(url).hostname.toLowerCase(); } catch (e) { return 'other'; }
    var m = function (d) { return h === d || h.slice(-(d.length + 1)) === '.' + d; };
    if (['youtube.com', 'youtu.be'].some(m)) return 'youtube';
    if (['panomax.com', 'kuula.co', 'momento360.com', 'roundme.com'].some(m)) return 'tour360';
    return 'other';
  }

  var API = {
    DAY_MS: DAY_MS, dayOf: dayOf, addDays: addDays, cutoffOf: cutoffOf, lastDueSnapshotDay: lastDueSnapshotDay, daysInRange: daysInRange, isWorkingDay: isWorkingDay, workingDaysBetween: workingDaysBetween, nodeCreatedAt: nodeCreatedAt,
    DEFAULT_TEMPLATE: DEFAULT_TEMPLATE, PALETTE: PALETTE, FEEDBACK_COLOR: FEEDBACK_COLOR, INPUT_COLOR: INPUT_COLOR, MAX_MILESTONES: MAX_MILESTONES, INPUT_MODULE_NAME: INPUT_MODULE_NAME, milestoneColor: milestoneColor, validateTemplate: validateTemplate,
    rollupDeliverable: rollupDeliverable, rollupAggregate: rollupAggregate, statusFromPercent: statusFromPercent, buildRollups: buildRollups, rollupDeadlines: rollupDeadlines, milestoneCells: milestoneCells, computeSlip: computeSlip,
    STATUS_LABEL: STATUS_LABEL, KIND_LABEL: KIND_LABEL, norm: norm, filterMine: filterMine, filterModules: filterModules, rowNumbers: rowNumbers,
    dayIdx: dayIdx, dayIdxOfKey: dayIdxOfKey, keyOfIdx: keyOfIdx, dow: dow, MIN_PX: MIN_PX, MAX_PX: MAX_PX, ZOOM: ZOOM, ZOOM_PX: ZOOM_PX, ZOOM_LABEL: ZOOM_LABEL, lod: lod, clampPx: clampPx, stepPx: stepPx, ROW_H: ROW_H,
    timelineRange: timelineRange, segments: segments, groupByDay: groupByDay, periodBands: periodBands, monthTicks: monthTicks, dayTicks: dayTicks, classifyLink: classifyLink
  };
  if (typeof module === 'object' && module && module.exports) module.exports = API; else root.GokuPmx = API;
})(typeof window !== 'undefined' ? window : this);
