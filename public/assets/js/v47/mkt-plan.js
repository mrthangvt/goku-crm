/* Goku CRM V4.7 · mkt-plan – Kế hoạch Marketing tổng thể (timeline năm, duyệt từng hạng mục) + danh mục nguồn Lead / kênh
   - Phần TÍNH TOÁN (tổng chi theo tháng / quý / năm, ngân sách, chuyển trạng thái) dùng chung máy chủ (server/mkt.js nạp file này) và giao diện.
   - Dữ liệu: state.mktMasterPlan (mảng hạng mục có id), state.mktMasterCfg (ngân sách theo năm), state.leadSources, state.mktChannels.
   - Quyền ghi kiểm tra ở máy chủ (server/mkt.js · checkMktWrite). */
(function (root) {
  'use strict';
  // ======================= TÍNH TOÁN DÙNG CHUNG =======================
  var STATUS = ['Nháp', 'Chờ duyệt', 'Cần sửa', 'Đã duyệt', 'Từ chối', 'Đang chạy', 'Hoàn thành'];
  var LIVE = ['Đã duyệt', 'Đang chạy', 'Hoàn thành'];
  var EDITABLE = ['Nháp', 'Cần sửa'];
  // sau khi duyệt: khoá ngân sách – chỉ cập nhật thực chi, tiến độ, kết quả, liên kết
  var RUN_FIELDS = ['status', 'monthActual', 'progress', 'result', 'current', 'note', 'planId', 'taskIds', 'comments', 'updatedAt', 'updatedBy', 'history', 'order'];
  // trường do máy chủ ghi (người dùng không tự đặt)
  var SERVER_FIELDS = ['history', 'createdBy', 'createdAt', 'submittedAt', 'submittedBy', 'reviewedBy', 'reviewedAt', 'approvedCost', 'approvedMonths', 'statusLog', 'unapprovedBy', 'unapprovedAt'];
  var DEFAULT_SOURCES = [['Google Ads', '#1f8fff'], ['Facebook Ads', '#3b5bdb'], ['SEO', '#16a34a'], ['Website', '#0ea5e9'], ['Quan hệ trực tiếp', '#7c5cff'], ['Sự kiện', '#f97316'], ['Giới thiệu', '#e11d48'], ['Khác', '#94a3b8']];
  var DEFAULT_CHANNELS = [['Website', '#0ea5e9'], ['SEO / Website', '#16a34a'], ['Facebook Ads', '#3b5bdb'], ['Google Ads', '#1f8fff'], ['Youtube', '#e5383b'], ['TikTok', '#111827'], ['Zalo OA', '#0068ff'], ['Email', '#a020f0'], ['Content / Social', '#2fd3c0'], ['Chụp ảnh KPI', '#f59e0b'], ['Sự kiện', '#f97316'], ['Kết nối sàn / CĐT', '#7c5cff'], ['PR / Báo chí', '#64748b'], ['In ấn / Quà tặng', '#db2777'], ['LinkedIn', '#0a66c2'], ['Khác', '#94a3b8']];

  var num = function (v) { if (typeof v === 'number') return isFinite(v) ? v : 0; var n = Number(String(v == null ? '' : v).replace(/[^\d-]/g, '')); return isFinite(n) ? n : 0; };
  var has = function (v) { return v !== undefined && v !== null && v !== ''; };
  function monthsOf(it) { var out = []; (Array.isArray(it && it.months) ? it.months : []).forEach(function (m) { m = Number(m); if (m >= 1 && m <= 12 && Math.floor(m) === m && out.indexOf(m) < 0) out.push(m); }); return out.sort(function (a, b) { return a - b; }); }
  function costOf(it) { return has(it && it.cost) ? num(it.cost) : num(it && it.qty) * num(it && it.unitPrice); }
  /** Chi phí kế hoạch từng tháng (mảng 12): ô đã sửa tay → giữ; tháng chạy còn lại → tự tính (chi phí/tháng hoặc chia đều tổng). */
  function monthPlan(it) {
    var ms = monthsOf(it), c = costOf(it), ov = (it && it.monthCost && typeof it.monthCost === 'object') ? it.monthCost : {}, out = [];
    var auto = ms.filter(function (m) { return !has(ov[m]); });
    var fixedTotal = 0; for (var k = 1; k <= 12; k++) if (has(ov[k])) fixedTotal += num(ov[k]);
    var share = it && it.costMode === 'total' && auto.length ? Math.floor(Math.max(0, c - fixedTotal) / auto.length) : 0;
    var rest = it && it.costMode === 'total' && auto.length ? Math.max(0, c - fixedTotal) - share * auto.length : 0;
    for (var m = 1; m <= 12; m++) {
      if (has(ov[m])) out.push(num(ov[m]));
      else if (ms.indexOf(m) >= 0) out.push(it && it.costMode === 'total' ? share + (m === auto[auto.length - 1] ? rest : 0) : c);
      else out.push(0);
    }
    return out;
  }
  function monthActual(it) { var a = (it && it.monthActual && typeof it.monthActual === 'object') ? it.monthActual : {}, out = []; for (var m = 1; m <= 12; m++) out.push(has(a[m]) ? num(a[m]) : 0); return out; }
  var sum = function (a) { return a.reduce(function (s, x) { return s + x; }, 0); };
  function planTotal(it) { return sum(monthPlan(it)); }
  /** Ngân sách năm / quý / tháng. Chế độ "pct": % × mục tiêu doanh thu năm (Kế hoạch doanh số). */
  function budgetOf(cfg, year, revenueTarget) {
    var y = (cfg && cfg.years && cfg.years[String(year)]) || {};
    var mode = y.mode === 'pct' ? 'pct' : 'fixed', pct = has(y.pct) ? Number(y.pct) || 0 : 10, rev = num(revenueTarget);
    var annual = mode === 'pct' ? Math.round(rev * pct / 100) : num(y.budget);
    var qs = Array.isArray(y.quarters) ? y.quarters : [], set = [0, 1, 2, 3].filter(function (i) { return num(qs[i]) > 0; });
    var setSum = set.reduce(function (s, i) { return s + num(qs[i]); }, 0);
    if (!annual && set.length) annual = setSum;
    var free = 4 - set.length, each = free ? Math.max(0, annual - setSum) / free : 0;
    var quarters = [0, 1, 2, 3].map(function (i) { return Math.round(num(qs[i]) > 0 ? num(qs[i]) : each); });
    var months = []; quarters.forEach(function (q) { var a = Math.floor(q / 3); months.push(a, a, q - 2 * a); });
    return { mode: mode, pct: pct, revenueTarget: rev, annual: annual, quarters: quarters, months: months, title: y.title || '' };
  }
  function summary(items, cfg, year, revenueTarget) {
    year = String(year);
    var list = (Array.isArray(items) ? items : []).filter(function (it) { return it && String(it.year || '') === year && it.status !== 'Từ chối'; });
    var b = budgetOf(cfg, year, revenueTarget), z = function () { return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; };
    var plan = z(), approved = z(), actual = z(), ch = {}, counts = {};
    (Array.isArray(items) ? items : []).forEach(function (it) { if (it && String(it.year || '') === year) counts[it.status || 'Nháp'] = (counts[it.status || 'Nháp'] || 0) + 1; });
    list.forEach(function (it) {
      var p = monthPlan(it), a = monthActual(it), live = LIVE.indexOf(it.status) >= 0, k = it.channel || 'Khác';
      var c = ch[k] = ch[k] || { channel: k, plan: 0, approved: 0, actual: 0, count: 0 };
      c.count++;
      for (var i = 0; i < 12; i++) { plan[i] += p[i]; actual[i] += a[i]; if (live) approved[i] += p[i]; c.plan += p[i]; c.actual += a[i]; if (live) c.approved += p[i]; }
    });
    var over = function (v, bud) { return bud > 0 && v > bud; };
    var months = plan.map(function (v, i) { return { m: i + 1, plan: v, approved: approved[i], actual: actual[i], budget: b.months[i], over: over(v, b.months[i]), overActual: over(actual[i], b.months[i]) }; });
    var quarters = [0, 1, 2, 3].map(function (q) { var s = function (arr) { return arr[q * 3] + arr[q * 3 + 1] + arr[q * 3 + 2]; }; var P = s(plan); return { q: q + 1, plan: P, approved: s(approved), actual: s(actual), budget: b.quarters[q], over: over(P, b.quarters[q]) }; });
    var T = sum(plan);
    return { year: year, budget: b, months: months, quarters: quarters, counts: counts, byChannel: Object.keys(ch).map(function (k) { return ch[k]; }).sort(function (x, y) { return y.plan - x.plan; }),
      total: { plan: T, approved: sum(approved), actual: sum(actual), budget: b.annual, over: over(T, b.annual), remaining: b.annual - T, items: list.length } };
  }
  /** Chuyển trạng thái 1 hạng mục theo thao tác; trả về bản sao mới (máy chủ kiểm tra lại quyền). */
  var ACTIONS = {
    submit: { from: ['Nháp', 'Cần sửa'], to: 'Chờ duyệt', label: 'Gửi duyệt' },
    withdraw: { from: ['Chờ duyệt'], to: 'Nháp', label: 'Rút lại' },
    approve: { from: ['Chờ duyệt'], to: 'Đã duyệt', label: 'Duyệt', review: true },
    'return': { from: ['Chờ duyệt'], to: 'Cần sửa', label: 'Trả lại cần sửa', review: true, note: true },
    reject: { from: ['Chờ duyệt'], to: 'Từ chối', label: 'Từ chối', review: true, note: true },
    reopen: { from: ['Đã duyệt', 'Đang chạy'], to: 'Cần sửa', label: 'Mở lại để điều chỉnh', review: true, note: true },
    start: { from: ['Đã duyệt'], to: 'Đang chạy', label: 'Bắt đầu chạy' },
    done: { from: ['Đã duyệt', 'Đang chạy'], to: 'Hoàn thành', label: 'Hoàn thành' }
  };
  function transition(it, action, note) {
    var a = ACTIONS[action]; if (!a) throw new Error('Thao tác không hợp lệ.');
    var from = (it && it.status) || 'Nháp';
    if (a.from.indexOf(from) < 0) throw new Error('Hạng mục "' + String((it && (it.channel || it.action)) || '').slice(0, 60) + '" đang "' + from + '" – không thể ' + a.label.toLowerCase() + '.');
    note = String(note || '').trim();
    if (a.note && !note) throw new Error('Cần ghi lý do khi ' + a.label.toLowerCase() + '.');
    if (action === 'submit' && (!String(it.channel || '').trim() || !String(it.action || '').trim())) throw new Error('Hạng mục cần có Kênh và nội dung Thực hiện trước khi gửi duyệt.');
    var out = JSON.parse(JSON.stringify(it)); out.status = a.to;
    if (a.review) out.reviewNote = note;
    return out;
  }
  /** V5.7: đổi trạng thái tự do (xuôi / NGƯỢC) từ chip trạng thái – dùng chung cho Kế hoạch chi tiết (mktPlans) và hạng mục
      Kế hoạch tổng thể (mktMasterPlan). Trả { kind, need: 'owner' | 'approver', back, note } hoặc { error }.
      Quy tắc: trong nhóm đã duyệt (Đã duyệt ↔ Đang chạy ↔ Hoàn thành) người phụ trách / quản lý chuyển xuôi – ngược tự do;
      RỜI nhóm đã duyệt (huỷ duyệt → Chờ duyệt / Cần sửa / Từ chối) chỉ người có quyền duyệt; vào "Đã duyệt" chỉ từ "Chờ duyệt". */
  var MAIN = ['Chờ duyệt', 'Đã duyệt', 'Đang chạy', 'Hoàn thành'];
  function moveRule(from, to) {
    from = from || 'Nháp'; to = to || 'Nháp';
    if (from === to) return { kind: 'same' };
    if (STATUS.indexOf(to) < 0) return { error: 'Trạng thái không hợp lệ.' };
    var fl = LIVE.indexOf(from), tl = LIVE.indexOf(to);
    if (fl >= 0 && tl >= 0) return { kind: 'run', need: 'owner', back: tl < fl };
    if (fl >= 0) {
      if (to === 'Nháp') return { error: 'Kế hoạch đã duyệt không về thẳng "Nháp" – chuyển về "Chờ duyệt" (huỷ duyệt) trước.' };
      return { kind: 'unapprove', need: 'approver', back: true, note: to !== 'Chờ duyệt' };
    }
    if (tl >= 0) {
      if (from !== 'Chờ duyệt') return { error: 'Chỉ duyệt được kế hoạch đang "Chờ duyệt" – hãy gửi duyệt trước.' };
      if (to !== 'Đã duyệt') return { error: 'Kế hoạch cần được duyệt ("Đã duyệt") trước khi chạy.' };
      return { kind: 'review', need: 'approver' };
    }
    if (from === 'Chờ duyệt') return to === 'Nháp' ? { kind: 'withdraw', need: 'owner', back: true } : { kind: 'review', need: 'approver', note: true };
    if (to === 'Chờ duyệt') return from === 'Từ chối' ? { kind: 'reconsider', need: 'approver', back: true } : { kind: 'submit', need: 'owner' };
    if (from === 'Cần sửa' && to === 'Nháp') return { kind: 'edit', need: 'owner', back: true };
    return { error: 'Không chuyển được từ "' + from + '" sang "' + to + '".' };
  }
  function canAct(action, it) { var a = ACTIONS[action]; return !!a && a.from.indexOf((it && it.status) || 'Nháp') >= 0; }
  function catalog(list, defs) {
    if (Array.isArray(list) && list.length) return list.filter(function (x) { return x && String(x.name || '').trim(); });
    return defs.map(function (d, i) { return { id: 'd' + (i + 1), name: d[0], color: d[1], hidden: false }; });
  }
  var api = { STATUS: STATUS, LIVE: LIVE, EDITABLE: EDITABLE, RUN_FIELDS: RUN_FIELDS, SERVER_FIELDS: SERVER_FIELDS, ACTIONS: ACTIONS, MAIN: MAIN, moveRule: moveRule, DEFAULT_SOURCES: DEFAULT_SOURCES, DEFAULT_CHANNELS: DEFAULT_CHANNELS,
    num: num, monthsOf: monthsOf, costOf: costOf, monthPlan: monthPlan, monthActual: monthActual, planTotal: planTotal, budgetOf: budgetOf, summary: summary, transition: transition, canAct: canAct,
    sources: function (l) { return catalog(l, DEFAULT_SOURCES); }, channels: function (l) { return catalog(l, DEFAULT_CHANNELS); } };
  if (typeof module !== 'undefined' && module && module.exports) module.exports = api;
  if (!root || !root.GOKU) return;
  root.GokuMktPlan = api;
  // ======================= GIAO DIỆN =======================
  var G = root.GOKU, server = G.mode === 'server', C = api;
  var E = function (s) { return G.esc ? G.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var Q = function (v) { return E(JSON.stringify(v == null ? '' : v)); };
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var money = function (v) { return Number(String(v == null ? '' : v).replace(/[^\d]/g, '')) || 0; };
  var VND = function (v) { return Math.round(num(v)).toLocaleString('vi-VN') + ' đ'; };
  var fmt = function (v) { return v ? Math.round(num(v)).toLocaleString('vi-VN') : ''; };
  var short = function (v) { v = num(v); var a = Math.abs(v); return a >= 1e9 ? (v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' tỷ' : a >= 1e6 ? (v / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' tr' : a >= 1e3 ? Math.round(v / 1e3).toLocaleString('vi-VN') + 'k' : Math.round(v).toLocaleString('vi-VN'); };
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var iso = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var fmtD = function (s) { if (!s) return '—'; var p = String(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s; };
  var uid = function (p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
  var ST_CLS = { 'Nháp': 'gray', 'Chờ duyệt': 'gold', 'Cần sửa': 'orange', 'Đã duyệt': 'green', 'Đang chạy': 'blue', 'Hoàn thành': 'teal', 'Từ chối': 'red' };
  var PALETTE = ['#1f8fff', '#7c5cff', '#ff5a36', '#2fd3c0', '#a020f0', '#f59e0b', '#16a34a', '#f97316', '#e11d48', '#0ea5e9'];
  var SVG = function (p) { return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; };
  var IC = { plus: SVG('<path d="M12 5v14M5 12h14"/>'), up: SVG('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>'), down: SVG('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>'), check: SVG('<path d="M20 6L9 17l-5-5"/>'), warn: SVG('<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>'), lock: SVG('<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'), table: SVG('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>'), gantt: SVG('<path d="M3 4v16h18"/><path d="M7 8h6M9 12h8M7 16h5"/>'), coins: SVG('<circle cx="8" cy="8" r="6"/><path d="M18.1 10.4A6 6 0 1 1 10.3 18"/>'), x: SVG('<path d="M18 6L6 18M6 6l12 12"/>'), link: SVG('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>') };
  var VM = { year: String(new Date().getFullYear()), view: 'table', scale: 'month', mode: 'select', status: 'all', q: '', sel: {}, group: true, dirty: false };
  try { var saved = JSON.parse(localStorage.getItem('goku-mkt-plan-v47') || '{}'); ['view', 'scale', 'group'].forEach(function (k) { if (saved[k] !== undefined) VM[k] = saved[k]; }); } catch (e) {}
  function remember() { try { localStorage.setItem('goku-mkt-plan-v47', JSON.stringify({ view: VM.view, scale: VM.scale, group: VM.group })); } catch (e) {} }

  // ---------- quyền (giao diện; máy chủ kiểm tra lại) ----------
  var V41 = function () { return G.v41 || {}; };
  var role = function () { return V41().role ? V41().role() : (G.user && G.user.role) || 'admin'; };
  var me = function () { return V41().me ? V41().me() : (G.user && G.user.name); };
  var isAdmin = function () { return role() === 'admin'; };
  var isMgr = function () { return V41().isMgr ? V41().isMgr() : isAdmin(); };
  var isMine = function (n) { return !!n && low(n) === low(me()); };
  var isMkt = function () { return isAdmin() || /^mkt/.test(role()); };
  var approver = function () { return isAdmin() || role() === 'mkt_lead' || role() === 'bod'; };
  var canEdit = function (it) { return isMkt() && C.EDITABLE.indexOf(it.status || 'Nháp') >= 0 && (isMgr() || isMine(it.owner)); };
  var canRun = function (it) { return isMkt() && C.LIVE.indexOf(it.status) >= 0 && (isMgr() || isMine(it.owner)); };
  var canDo = function (action, it) {
    if (!C.canAct(action, it) || !isMkt()) return false;
    if (C.ACTIONS[action].review) return approver();
    return isMgr() || isMine(it.owner);
  };
  var canDelete = function (it) { if (isAdmin()) return true; if (!isMkt() || C.LIVE.indexOf(it.status) >= 0) return false; if (it.status === 'Chờ duyệt') return isMgr(); return isMgr() || isMine(it.owner); };

  // ---------- dữ liệu ----------
  function items() { return Array.isArray(state.mktMasterPlan) ? state.mktMasterPlan : []; }
  function cfg() { return state.mktMasterCfg && typeof state.mktMasterCfg === 'object' ? state.mktMasterCfg : { years: {} }; }
  function yearCfg(y) { var c = cfg(); return (c.years && c.years[y]) || {}; }
  function byId(id) { return items().find(function (x) { return String(x.id) === String(id); }); }
  function staff() { return V41().staffList ? V41().staffList() : []; }
  function chans() { return C.channels(state.mktChannels); }
  function chanColor(name) { var c = chans().find(function (x) { return low(x.name) === low(name); }); if (c && c.color) return c.color; var h = 0; String(name || '').split('').forEach(function (ch) { h = (h * 31 + ch.charCodeAt(0)) >>> 0; }); return PALETTE[h % PALETTE.length]; }
  function revenueTarget(y) { try { return root.GokuSalesCalc && state.salesPlan ? root.GokuSalesCalc.yearPlan(state.salesPlan, y).kpi : 0; } catch (e) { return 0; } }
  function sum12(y) { return C.summary(items(), cfg(), y, revenueTarget(y)); }
  function stamp(it, text) { if (server) return; it.history = Array.isArray(it.history) ? it.history : []; it.history.push({ at: new Date().toISOString(), by: me(), text: text }); }
  function upsert(it) {
    if (!Array.isArray(state.mktMasterPlan)) state.mktMasterPlan = [];
    it.updatedAt = new Date().toISOString(); it.updatedBy = me();
    var i = state.mktMasterPlan.findIndex(function (x) { return String(x.id) === String(it.id); });
    if (i >= 0) state.mktMasterPlan[i] = it; else state.mktMasterPlan.push(it);
  }
  function newItem(channel) {
    var y = VM.year, mx = items().filter(function (x) { return String(x.year) === y; }).reduce(function (m, x) { return Math.max(m, num(x.order)); }, 0);
    var it = { id: uid('mm_'), year: y, order: mx + 1, channel: channel || (chans().filter(function (c) { return !c.hidden; })[0] || {}).name || 'Khác', action: '', current: '', target: '', qty: '', qtyUnit: '', unitPrice: '', costMode: 'month', months: [], monthCost: {}, monthNote: {}, monthActual: {}, owner: me(), helpers: '', note: '', status: 'Nháp', taskIds: [], planId: '' };
    if (!server) { it.createdBy = me(); it.createdAt = new Date().toISOString(); stamp(it, 'Tạo hạng mục'); }
    return it;
  }
  // vẽ lại sau khi sửa 1 ô: nếu con trỏ đã sang ô khác trong bảng thì đợi rời bảng mới vẽ (không mất chữ đang gõ)
  var editingMp = function () { var a = document.activeElement; return !!(a && a.closest && a.closest('.mp') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
  function soft() { VM.dirty = true; setTimeout(function () { if (!VM.dirty || editingMp() || document.getElementById('g32-modal')) return; VM.dirty = false; render(); }, 0); }
  document.addEventListener('focusout', function () { if (!VM.dirty) return; setTimeout(function () { if (VM.dirty && !editingMp()) { VM.dirty = false; if (!document.getElementById('g32-modal')) render(); } }, 180); });

  // ---------- danh sách hiển thị ----------
  var SF = [['all', 'Tất cả'], ['Nháp', 'Nháp'], ['Chờ duyệt', 'Chờ duyệt'], ['Cần sửa', 'Cần sửa'], ['live', 'Đã duyệt / đang chạy'], ['Hoàn thành', 'Hoàn thành'], ['Từ chối', 'Từ chối']];
  var stMatch = function (it, k) { return k === 'all' || (k === 'live' ? ['Đã duyệt', 'Đang chạy'].indexOf(it.status) >= 0 : (it.status || 'Nháp') === k); };
  function visible() {
    var person = isMgr() && V41().V ? V41().V.person : '', q = low(VM.q);
    var order = chans().map(function (c) { return low(c.name); });
    return items().filter(function (it) {
      if (String(it.year) !== VM.year) return false;
      if (person && low(it.owner) !== low(person)) return false;
      if (!stMatch(it, VM.status)) return false;
      if (q && [it.channel, it.action, it.owner, it.helpers, it.note].join(' ').toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).sort(function (a, b) {
      if (VM.group) { var ca = order.indexOf(low(a.channel)), cb = order.indexOf(low(b.channel)); ca = ca < 0 ? 999 : ca; cb = cb < 0 ? 999 : cb; if (ca !== cb) return ca - cb; if (low(a.channel) !== low(b.channel)) return low(a.channel) < low(b.channel) ? -1 : 1; }
      return num(a.order) - num(b.order) || String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    });
  }
  function groups(list) { var out = [], cur = null; list.forEach(function (it) { var k = VM.group ? (it.channel || 'Khác') : ''; if (!cur || cur.key !== k) { cur = { key: k, items: [] }; out.push(cur); } cur.items.push(it); }); return out; }
  function stTag(s) { return '<span class="v41-st st-' + (ST_CLS[s] || 'gray') + '">' + E(s || 'Nháp') + '</span>'; }
  function years() { var s = {}; var y = new Date().getFullYear(); [y - 1, y, y + 1].forEach(function (x) { s[x] = 1; }); items().forEach(function (it) { if (/^\d{4}$/.test(String(it.year))) s[it.year] = 1; }); Object.keys(cfg().years || {}).forEach(function (k) { s[k] = 1; }); s[VM.year] = 1; return Object.keys(s).sort(); }

  // ---------- Trang ----------
  function page() {
    ensureSeed();
    var S = sum12(VM.year), yc = yearCfg(VM.year), b = S.budget, list = visible();
    var title = yc.title || ('KẾ HOẠCH TRIỂN KHAI TRUYỀN THÔNG GOKU ' + VM.year);
    var h = '<div class="mp">';
    h += '<div class="v41-card mp-head"><div class="mp-titlebar"><div><span class="eyebrow">KẾ HOẠCH TỔNG THỂ · ' + E(VM.year) + '</span><h3 class="mp-title">' + E(title) + '</h3><p class="g32-muted">Mỗi dòng là một hạng mục: chọn tháng chạy, chi phí tự tính theo tháng, gửi duyệt từng mục. Mục đã duyệt khoá ngân sách – chỉ cập nhật thực chi, tiến độ, kết quả.</p></div>' +
      '<div class="mp-tools"><label class="mp-lab">Năm<select class="field" onchange="mpSet(\'year\',this.value)">' + years().map(function (y) { return '<option' + (y === VM.year ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select></label>' +
      (isMkt() ? '<button class="btn" onclick="mpAdd(\'\')">' + IC.plus + ' Thêm hạng mục</button>' : '') +
      '<button class="ghost" onclick="mpExport()">' + IC.down + ' Xuất Excel</button>' + (isMkt() ? '<label class="ghost mp-file">' + IC.up + ' Nhập Excel<input type="file" accept=".xlsx,.xls,.csv" onchange="mpImport(this)" hidden></label>' : '') + '</div></div>';
    h += budgetBox(yc, b) + '</div>';
    h += kpis(S) + quarterStrip(S);
    var pend = items().filter(function (x) { return String(x.year) === VM.year && x.status === 'Chờ duyệt'; });
    if (approver() && pend.length) h += '<div class="mp-wait"><b>' + pend.length + ' hạng mục chờ anh/chị duyệt · ' + VND(pend.reduce(function (s, x) { return s + C.planTotal(x); }, 0)) + '</b><button onclick="mpSet(\'status\',\'Chờ duyệt\')">Lọc hạng mục chờ duyệt</button><button onclick="mpSelectPending()">Chọn tất cả để duyệt</button></div>';
    var fix = items().filter(function (x) { return String(x.year) === VM.year && x.status === 'Cần sửa' && isMine(x.owner); });
    if (fix.length) h += '<div class="v41-reviewnote">↺ ' + fix.length + ' hạng mục của anh/chị cần chỉnh sửa: ' + fix.slice(0, 4).map(function (x) { return '<a href="javascript:void 0" onclick="mpOpen(' + Q(x.id) + ')">' + E(x.channel) + '</a>' + (x.reviewNote ? ' (' + E(x.reviewNote) + ')' : ''); }).join(', ') + '</div>';
    h += '<div class="v41-card mp-main">' + toolbar(list) + bulkBar(list);
    if (!list.length) h += '<div class="mp-empty">Chưa có hạng mục nào cho năm ' + E(VM.year) + (VM.status !== 'all' || VM.q ? ' theo bộ lọc này' : '') + '.' + (isMkt() ? ' Bấm <b>Thêm hạng mục</b> hoặc <b>Nhập Excel</b> theo mẫu kế hoạch truyền thông.' : '') + '</div>';
    else h += VM.view === 'gantt' ? gantt(list, S) : VM.view === 'actual' ? actualView(list, S) : (narrow() ? cards(list) : table(list, S));
    h += '</div></div>';
    return h;
  }
  function narrow() { return (root.innerWidth || 1440) < 760; }
  var lastNarrow = narrow();
  root.addEventListener('resize', function () { var n = narrow(); if (n !== lastNarrow) { lastNarrow = n; if (typeof page !== 'undefined' && document.querySelector('.mp')) soft(); } });

  function budgetBox(yc, b) {
    var ed = approver(), dis = ed ? '' : ' disabled';
    var rev = revenueTarget(VM.year);
    var q = Array.isArray(yc.quarters) ? yc.quarters : [];
    return '<div class="mp-budget"><div class="mp-bgrid">' +
      '<label class="g32-label">Tiêu đề kế hoạch<input class="field" id="mpb_title" value="' + E(yc.title || '') + '" placeholder="KẾ HOẠCH TRIỂN KHAI TRUYỀN THÔNG GOKU ' + E(VM.year) + '"' + dis + '></label>' +
      '<label class="g32-label">Cách đặt ngân sách<select class="field" id="mpb_mode" onchange="mpBudgetMode(this.value)"' + dis + '><option value="fixed"' + (b.mode === 'fixed' ? ' selected' : '') + '>Số tiền cố định</option><option value="pct"' + (b.mode === 'pct' ? ' selected' : '') + '>% mục tiêu doanh thu</option></select></label>' +
      '<label class="g32-label mp-b-fixed' + (b.mode === 'pct' ? ' mp-hide' : '') + '">Ngân sách năm (đ)<input class="field" id="mpb_budget" inputmode="numeric" value="' + fmt(yc.budget) + '" oninput="g32Money&&g32Money(this)"' + dis + '></label>' +
      '<label class="g32-label mp-b-pct' + (b.mode === 'pct' ? '' : ' mp-hide') + '">% mục tiêu doanh thu<span class="mp-pct"><input class="field" id="mpb_pct" type="number" min="0" max="100" step="0.5" value="' + E(b.pct) + '"' + dis + '><small>× ' + (rev ? short(rev) : '<i>chưa có Kế hoạch doanh số ' + E(VM.year) + '</i>') + '</small></span></label>' +
      [0, 1, 2, 3].map(function (i) { return '<label class="g32-label mp-q">Quý ' + (i + 1) + '<input class="field mpb_q" data-q="' + i + '" inputmode="numeric" value="' + fmt(q[i]) + '" placeholder="' + (b.quarters[i] ? fmt(b.quarters[i]) : 'tự chia') + '" oninput="g32Money&&g32Money(this)"' + dis + '></label>'; }).join('') +
      '</div><div class="mp-bfoot"><span class="g32-muted">Ngân sách năm: <b>' + VND(b.annual) + '</b>' + (b.mode === 'pct' ? ' (' + E(b.pct) + '% × mục tiêu doanh thu ' + VND(b.revenueTarget) + ')' : '') + ' · quý để trống = chia đều phần còn lại</span>' + (ed ? '<button class="btn" onclick="mpSaveBudget()">Lưu ngân sách</button>' : '<span class="legend">Ngân sách do Trưởng phòng Marketing / Admin đặt.</span>') + '</div></div>';
  }
  function kpis(S) {
    var t = S.total, b = t.budget, pct = b ? Math.round(t.plan / b * 100) : null;
    var card = function (cls, val, label, sub, warn) { return '<div class="mp-kpi ' + cls + (warn ? ' warn' : '') + '"><small>' + label + '</small><b>' + val + '</b><span>' + sub + '</span></div>'; };
    return '<div class="mp-kpis">' +
      card('k1', short(b), 'Ngân sách năm', S.budget.mode === 'pct' ? E(S.budget.pct) + '% mục tiêu doanh thu' : 'Số tiền cố định') +
      card('k2', short(t.plan), 'Tổng kế hoạch', (pct == null ? 'chưa đặt ngân sách' : pct + '% ngân sách') + ' · ' + t.items + ' hạng mục', t.over) +
      card('k3', short(t.approved), 'Đã duyệt (khoá)', (S.counts['Chờ duyệt'] || 0) + ' mục chờ duyệt') +
      card('k4', short(t.actual), 'Thực chi', t.approved ? Math.round(t.actual / t.approved * 100) + '% so với đã duyệt' : '—', t.approved && t.actual > t.approved) +
      card('k5', (t.remaining < 0 ? '−' : '') + short(Math.abs(t.remaining)), t.remaining < 0 ? 'Vượt ngân sách' : 'Còn lại', 'Ngân sách − kế hoạch', t.remaining < 0) + '</div>';
  }
  function quarterStrip(S) {
    return '<div class="mp-quarters">' + S.quarters.map(function (q) {
      var p = q.budget ? Math.min(100, q.plan / q.budget * 100) : 0, a = q.budget ? Math.min(100, q.actual / q.budget * 100) : 0;
      return '<div class="mp-qc' + (q.over ? ' over' : '') + '"><div class="between"><b>Quý ' + q.q + '</b>' + (q.over ? '<span class="mp-warn">' + IC.warn + ' Vượt ' + short(q.plan - q.budget) + '</span>' : '<small>' + (q.budget ? Math.round(q.plan / q.budget * 100) + '%' : '—') + '</small>') + '</div>' +
        '<div class="mp-qbar"><span class="p" style="width:' + p.toFixed(1) + '%"></span><span class="a" style="width:' + a.toFixed(1) + '%"></span></div>' +
        '<div class="mp-qnum"><span>KH <b>' + short(q.plan) + '</b></span><span>NS ' + short(q.budget) + '</span><span>TC ' + short(q.actual) + '</span></div></div>';
    }).join('') + '</div>';
  }
  function toolbar(list) {
    var all = items().filter(function (x) { return String(x.year) === VM.year; });
    var seg = function (key, opts) { return '<div class="mp-seg">' + opts.map(function (o) { return '<button class="' + (VM[key] === o[0] ? 'on' : '') + '" onclick="mpSet(\'' + key + '\',\'' + o[0] + '\')">' + o[1] + '</button>'; }).join('') + '</div>'; };
    return '<div class="mp-bar">' + seg('view', [['table', IC.table + ' Bảng kế hoạch'], ['gantt', IC.gantt + ' Timeline'], ['actual', IC.coins + ' Thực chi']]) +
      (VM.view === 'table' && !narrow() && isMkt() ? seg('mode', [['select', 'Chọn tháng chạy'], ['cost', 'Sửa chi phí tháng']]) : '') +
      (VM.view === 'gantt' ? seg('scale', [['month', 'Theo tháng'], ['week', 'Theo tuần']]) : '') +
      '<label class="mp-chk"><input type="checkbox"' + (VM.group ? ' checked' : '') + ' onchange="mpSet(\'group\',this.checked)"> Nhóm theo kênh</label>' +
      '<input class="field mp-search" placeholder="Tìm kênh, nội dung, người…" value="' + E(VM.q) + '" onchange="mpSet(\'q\',this.value)"></div>' +
      '<div class="v40-chips v41-chips mp-chips">' + SF.map(function (x) { var c = all.filter(function (it) { return stMatch(it, x[0]); }).length; return '<button class="' + (VM.status === x[0] ? 'on' : '') + '" onclick="mpSet(\'status\',\'' + x[0] + '\')">' + x[1] + (c ? ' <i>' + c + '</i>' : '') + '</button>'; }).join('') + '</div>';
  }
  var BULK = ['submit', 'withdraw', 'approve', 'return', 'reject', 'start', 'done'];
  function bulkBar(list) {
    var ids = Object.keys(VM.sel).filter(function (k) { return VM.sel[k] && byId(k); });
    if (!ids.length) return '';
    var sel = ids.map(byId), btns = BULK.map(function (a) { var n = sel.filter(function (it) { return canDo(a, it); }).length; return n ? '<button class="' + (a === 'approve' || a === 'submit' ? 'btn' : 'ghost') + (a === 'reject' ? ' g39-danger' : '') + '" onclick="mpBulk(\'' + a + '\')">' + C.ACTIONS[a].label + ' (' + n + ')</button>' : ''; }).join('');
    return '<div class="mp-bulk"><b>Đã chọn ' + ids.length + ' hạng mục · ' + VND(sel.reduce(function (s, x) { return s + C.planTotal(x); }, 0)) + '</b>' + (btns || '<span class="g32-muted">Không có thao tác phù hợp với quyền của anh/chị.</span>') + '<button class="ghost" onclick="mpClearSel()">Bỏ chọn</button></div>';
  }

  // ---------- Bảng kế hoạch (như bảng Excel của Goku) ----------
  function ownerSelect(it, ed) {
    var list = staff(), has0 = list.some(function (u) { return low(u.name) === low(it.owner); });
    return '<select class="mp-in" data-f="owner"' + (ed && isMgr() ? '' : ' disabled') + '>' + (has0 || !it.owner ? '' : '<option selected>' + E(it.owner) + '</option>') + (it.owner ? '' : '<option value="" selected>—</option>') + list.map(function (u) { return '<option' + (low(u.name) === low(it.owner) ? ' selected' : '') + '>' + E(u.name) + '</option>'; }).join('') + '</select>';
  }
  function chanSelect(it, cls, attrs) {
    var list = chans().filter(function (c) { return !c.hidden || low(c.name) === low(it.channel); }), has0 = list.some(function (c) { return low(c.name) === low(it.channel); });
    return '<select class="' + cls + '" data-f="channel"' + (attrs || '') + '>' + (has0 ? '' : '<option selected>' + E(it.channel || '') + '</option>') + list.map(function (c) { return '<option' + (low(c.name) === low(it.channel) ? ' selected' : '') + '>' + E(c.name) + '</option>'; }).join('') + '</select>';
  }
  var qtyText = function (it) { return [it.qty === '' || it.qty == null ? '' : it.qty, it.qtyUnit || ''].join(' ').trim(); };
  function table(list, S) {
    var ed0 = VM.mode, months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], stt = 0;
    var allSel = list.length && list.every(function (it) { return VM.sel[it.id]; });
    var h = '<div class="mp-tablewrap"><table class="mp-tbl"><thead><tr><th rowspan="2" class="mp-c0"><input type="checkbox"' + (allSel ? ' checked' : '') + ' onchange="mpSelAll(this.checked)" title="Chọn tất cả"></th><th rowspan="2" class="mp-c1">STT</th><th rowspan="2" class="mp-c2">Kênh</th><th rowspan="2" class="mp-c3">Thực hiện</th><th rowspan="2">Hiện tại</th><th rowspan="2">Mục tiêu</th><th rowspan="2">Số lượng</th><th rowspan="2">Đơn giá</th><th rowspan="2">Chi phí</th><th rowspan="2">Người thực hiện</th><th rowspan="2">Ghi chú</th><th rowspan="2">Trạng thái</th><th colspan="12" class="mp-time">Thời gian</th><th rowspan="2" class="r">Tổng năm</th></tr><tr>' + months.map(function (m) { return '<th class="mp-mh">Tháng ' + m + '</th>'; }).join('') + '</tr></thead><tbody>';
    groups(list).forEach(function (g) {
      if (VM.group) {
        var gp = C.summary(g.items, cfg(), VM.year, 0).months;
        h += '<tr class="mp-grp"><td class="mp-c0"></td><td colspan="11" class="mp-gname"><i style="background:' + E(chanColor(g.key)) + '"></i><b>' + E(g.key) + '</b> <small>' + g.items.length + ' hạng mục</small>' + (isMkt() ? ' <button class="mp-gadd" onclick="mpAdd(' + Q(g.key) + ')" title="Thêm hạng mục vào kênh này">' + IC.plus + '</button>' : '') + '</td>' + gp.map(function (x) { return '<td class="mp-m sub">' + (x.plan ? short(x.plan) : '') + '</td>'; }).join('') + '<td class="r sub"><b>' + short(gp.reduce(function (s, x) { return s + x.plan; }, 0)) + '</b></td></tr>';
      }
      g.items.forEach(function (it) {
        stt++;
        var ed = canEdit(it), p = C.monthPlan(it), ms = C.monthsOf(it), live = C.LIVE.indexOf(it.status) >= 0, auto = num(it.qty) * num(it.unitPrice);
        var cell = function (f, html, txt) { return ed ? html : '<span class="mp-ro">' + (txt == null ? '' : txt) + '</span>'; };
        h += '<tr class="mp-row mp-st-' + (ST_CLS[it.status] || 'gray') + (VM.sel[it.id] ? ' sel' : '') + '" data-id="' + E(it.id) + '">' +
          '<td class="mp-c0"><input type="checkbox"' + (VM.sel[it.id] ? ' checked' : '') + ' onchange="mpSel(' + Q(it.id) + ',this.checked)"></td>' +
          '<td class="mp-c1"><button class="mp-stt" onclick="mpOpen(' + Q(it.id) + ')" title="Mở chi tiết">' + stt + '</button></td>' +
          '<td class="mp-c2"><span class="mp-dot" style="background:' + E(chanColor(it.channel)) + '"></span>' + cell('channel', chanSelect(it, 'mp-in'), E(it.channel)) + '</td>' +
          '<td class="mp-c3">' + cell('action', '<textarea class="mp-in mp-ta" data-f="action" rows="2" placeholder="Nội dung thực hiện…">' + E(it.action || '') + '</textarea>', '<span class="mp-act">' + E(it.action || '') + '</span>') + '</td>' +
          '<td>' + cell('current', '<input class="mp-in mp-sm" data-f="current" value="' + E(it.current == null ? '' : it.current) + '">', E(it.current)) + '</td>' +
          '<td>' + cell('target', '<input class="mp-in mp-sm" data-f="target" value="' + E(it.target == null ? '' : it.target) + '">', E(it.target)) + '</td>' +
          '<td>' + cell('qty', '<input class="mp-in mp-md" data-f="qtyText" value="' + E(qtyText(it)) + '" placeholder="vd 4 bài/tháng">', E(qtyText(it))) + '</td>' +
          '<td class="r">' + cell('unitPrice', '<input class="mp-in mp-money" data-f="unitPrice" inputmode="numeric" value="' + fmt(it.unitPrice) + '">', fmt(it.unitPrice)) + '</td>' +
          '<td class="r">' + cell('cost', '<input class="mp-in mp-money" data-f="cost" inputmode="numeric" value="' + (it.cost === '' || it.cost == null ? '' : fmt(it.cost)) + '" placeholder="' + (auto ? fmt(auto) : 'tự tính') + '" title="' + (it.costMode === 'total' ? 'Tổng chi phí – chia đều cho các tháng chạy' : 'Chi phí mỗi tháng chạy') + '">', '<b>' + fmt(C.costOf(it)) + '</b>') + '<small class="mp-cm">' + (it.costMode === 'total' ? 'tổng' : '/tháng') + '</small></td>' +
          '<td>' + ownerSelect(it, ed) + (it.helpers ? '<small class="mp-help">' + E(it.helpers) + '</small>' : '') + '</td>' +
          '<td>' + cell('note', '<textarea class="mp-in mp-ta sm" data-f="note" rows="2">' + E(it.note || '') + '</textarea>', '<span class="mp-act">' + E(it.note || '') + '</span>') + '</td>' +
          '<td class="mp-stc">' + (G.mktStatus ? G.mktStatus.chip('master', it) : stTag(it.status)) + (live ? ' <span class="mp-lock" title="Ngân sách đã khoá">' + IC.lock + '</span>' : '') + quickAct(it) + (it.reviewNote && ['Cần sửa', 'Từ chối'].indexOf(it.status) >= 0 ? '<small class="mp-rn">' + E(it.reviewNote) + '</small>' : '') + '</td>' +
          months.map(function (m) {
            var on = ms.indexOf(m) >= 0, v = p[m - 1], note = (it.monthNote || {})[m], ov = it.monthCost && it.monthCost[m] != null && it.monthCost[m] !== '';
            if (ed && ed0 === 'cost') return '<td class="mp-m' + (on ? ' on' : '') + '"><input class="mp-mc" data-m="' + m + '" inputmode="numeric" value="' + (ov ? fmt(it.monthCost[m]) : '') + '" placeholder="' + (v ? fmt(v) : '') + '"></td>';
            return '<td class="mp-m' + (on ? ' on' : '') + (ov ? ' ov' : '') + (ed ? ' ed' : '') + '" data-mp="' + E(it.id) + '" data-m="' + m + '" title="Tháng ' + m + (v ? ': ' + VND(v) : '') + (note ? ' · ' + E(note) : '') + (ed ? ' · bấm / kéo để chọn tháng chạy' : '') + '">' + (note && !v ? '<em>' + E(note) + '</em>' : v ? short(v) : '') + '</td>';
          }).join('') + '<td class="r mp-tot"><b>' + short(p.reduce(function (s, x) { return s + x; }, 0)) + '</b>' + (live && it.approvedCost != null ? '<small>duyệt ' + short(it.approvedCost) + '</small>' : '') + '</td></tr>';
      });
    });
    h += '</tbody><tfoot>' + footRows(S, 12) + '</tfoot></table></div>';
    h += '<p class="legend">Ô vàng = tháng chạy. ' + (isMkt() ? 'Chế độ <b>Chọn tháng chạy</b>: bấm hoặc kéo ngang trên các ô tháng. Chế độ <b>Sửa chi phí tháng</b>: nhập số cho từng tháng (để trống = tự tính). ' : '') + 'Chi phí "/tháng" áp cho mỗi tháng chạy; "tổng" được chia đều. Dòng đã duyệt có biểu tượng khoá.</p>';
    return h;
  }
  function footRows(S, span) {
    var head = function (label, cls) { return '<tr class="mp-foot ' + (cls || '') + '"><td class="mp-c0"></td><td colspan="11" class="mp-fl">' + label + '</td>'; };
    var t = S.total;
    return head('<b>Tổng chi phí kế hoạch</b>') + S.months.map(function (x) { return '<td class="mp-m' + (x.over ? ' over' : '') + '" title="' + (x.over ? 'Vượt ngân sách tháng ' + VND(x.budget) : '') + '"><b>' + (x.plan ? short(x.plan) : '–') + '</b></td>'; }).join('') + '<td class="r' + (t.over ? ' over' : '') + '"><b>' + short(t.plan) + '</b></td></tr>' +
      head('Đã duyệt') + S.months.map(function (x) { return '<td class="mp-m">' + (x.approved ? short(x.approved) : '–') + '</td>'; }).join('') + '<td class="r">' + short(t.approved) + '</td></tr>' +
      head('Ngân sách tháng') + S.months.map(function (x) { return '<td class="mp-m mut">' + (x.budget ? short(x.budget) : '–') + '</td>'; }).join('') + '<td class="r mut">' + short(t.budget) + '</td></tr>' +
      head('Thực chi', 'act') + S.months.map(function (x) { return '<td class="mp-m' + (x.overActual ? ' over' : '') + '">' + (x.actual ? short(x.actual) : '–') + '</td>'; }).join('') + '<td class="r">' + short(t.actual) + '</td></tr>';
  }
  function quickAct(it) {
    var a = ['submit', 'approve', 'start', 'done'].find(function (x) { return canDo(x, it); });
    return a ? '<button class="mp-qa ' + a + '" onclick="mpAct(\'' + a + '\',' + Q(it.id) + ')">' + C.ACTIONS[a].label + '</button>' : '';
  }
  // ---------- thẻ cho điện thoại ----------
  function cards(list) {
    var stt = 0;
    return '<div class="mp-cards">' + groups(list).map(function (g) {
      return (VM.group ? '<div class="mp-cgrp"><i style="background:' + E(chanColor(g.key)) + '"></i><b>' + E(g.key) + '</b><small>' + g.items.length + '</small>' + (isMkt() ? '<button class="mp-gadd" onclick="mpAdd(' + Q(g.key) + ')">' + IC.plus + '</button>' : '') + '</div>' : '') + g.items.map(function (it) {
        stt++; var p = C.monthPlan(it), ms = C.monthsOf(it), ed = canEdit(it);
        return '<div class="mp-card' + (VM.sel[it.id] ? ' sel' : '') + '"><div class="between"><label class="mp-chk"><input type="checkbox"' + (VM.sel[it.id] ? ' checked' : '') + ' onchange="mpSel(' + Q(it.id) + ',this.checked)"> <b>' + stt + '. ' + E(it.channel) + '</b></label>' + (G.mktStatus ? G.mktStatus.chip('master', it) : stTag(it.status)) + '</div>' +
          '<div class="mp-cact" onclick="mpOpen(' + Q(it.id) + ')">' + (E(it.action) || '<i class="g32-muted">Chưa có nội dung – bấm để nhập</i>') + '</div>' +
          '<div class="mp-cmeta"><span>' + E(it.owner || '—') + '</span><span>' + (C.costOf(it) ? short(C.costOf(it)) + (it.costMode === 'total' ? ' tổng' : '/tháng') : '') + '</span><b>' + short(p.reduce(function (s, x) { return s + x; }, 0)) + '</b></div>' +
          '<div class="mp-cmonths">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (m) { return '<button class="' + (ms.indexOf(m) >= 0 ? 'on' : '') + '"' + (ed ? ' onclick="mpToggleMonth(' + Q(it.id) + ',' + m + ')"' : ' disabled') + '><small>T' + m + '</small>' + (p[m - 1] ? short(p[m - 1]) : '') + '</button>'; }).join('') + '</div>' +
          '<div class="mp-cfoot">' + quickAct(it) + '<button class="ghost" onclick="mpOpen(' + Q(it.id) + ')">Chi tiết</button></div></div>';
      }).join('');
    }).join('') + '</div>' + mobileTotals();
  }
  function mobileTotals() { var S = sum12(VM.year); return '<div class="mp-mtot">' + S.months.map(function (x) { return '<div class="' + (x.over ? 'over' : '') + '"><small>T' + x.m + '</small><b>' + (x.plan ? short(x.plan) : '–') + '</b><span>NS ' + short(x.budget) + '</span></div>'; }).join('') + '</div>'; }

  // ---------- Timeline (Gantt) ----------
  function weeksOf(y) {
    var out = [], d = new Date(Number(y), 0, 1), end = new Date(Number(y), 11, 31);
    while (d <= end) { var s = new Date(d), e = new Date(d); e.setDate(e.getDate() + 6); if (e > end) e = new Date(end); var mid = new Date(s); mid.setDate(mid.getDate() + 3); if (mid > end) mid = end; out.push({ s: iso(s), e: iso(e), m: mid.getMonth() + 1, n: out.length + 1 }); d.setDate(d.getDate() + 7); }
    return out;
  }
  function runs(flags) { var out = [], st = -1; flags.forEach(function (f, i) { if (f && st < 0) st = i; if ((!f || i === flags.length - 1) && st >= 0) { out.push([st, f && i === flags.length - 1 ? i : i - 1]); st = -1; } }); return out; }
  function gantt(list, S) {
    var wk = VM.scale === 'week', W = wk ? weeksOf(VM.year) : null, n = wk ? W.length : 12;
    var cols = 'repeat(' + n + ',minmax(' + (wk ? 16 : 54) + 'px,1fr))';
    var now = new Date(), todayPos = String(now.getFullYear()) === VM.year ? (wk ? (Math.floor((now - new Date(now.getFullYear(), 0, 1)) / 864e5) / 7) / n * 100 : ((now.getMonth() + (now.getDate() - 1) / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()) / 12 * 100)) : null;
    var head = '<div class="mp-gh" style="grid-template-columns:' + cols + '">' + (wk ? (function () { var hh = '', i = 0; while (i < n) { var m = W[i].m, j = i; while (j < n && W[j].m === m) j++; hh += '<div class="mp-ghm" style="grid-column:' + (i + 1) + '/' + (j + 1) + '">Tháng ' + m + '</div>'; i = j; } return hh + W.map(function (w, k) { return '<div class="mp-ghw" style="grid-column:' + (k + 1) + '" title="' + fmtD(w.s) + ' – ' + fmtD(w.e) + '">' + w.n + '</div>'; }).join(''); })() : S.months.map(function (x) { return '<div class="mp-ghm' + (x.over ? ' over' : '') + '"><b>Tháng ' + x.m + '</b><small>' + (x.plan ? short(x.plan) : '–') + '</small></div>'; }).join('')) + '</div>';
    var rows = '';
    groups(list).forEach(function (g) {
      if (VM.group) rows += '<div class="mp-grow grp"><div class="mp-gl"><i style="background:' + E(chanColor(g.key)) + '"></i><b>' + E(g.key) + '</b><small>' + g.items.length + '</small></div><div class="mp-gt"></div></div>';
      g.items.forEach(function (it) {
        var p = C.monthPlan(it), ms = C.monthsOf(it), col = chanColor(it.channel), flags;
        if (wk) flags = W.map(function (w) { return it.start || it.end ? !((it.end || it.start) < w.s || (it.start || it.end) > w.e) : ms.indexOf(w.m) >= 0; });
        else flags = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (m) { return ms.indexOf(m) >= 0; });
        var bars = runs(flags).map(function (r) {
          var cost = wk ? 0 : p.slice(r[0], r[1] + 1).reduce(function (s, x) { return s + x; }, 0);
          return '<button class="mp-barg mp-g-' + (ST_CLS[it.status] || 'gray') + '" style="grid-column:' + (r[0] + 1) + '/' + (r[1] + 2) + ';--c:' + E(col) + '" onclick="mpOpen(' + Q(it.id) + ')" title="' + E(it.channel + ' · ' + (it.action || '').slice(0, 120)) + ' · ' + (wk ? 'tuần ' + (r[0] + 1) + '–' + (r[1] + 1) : 'tháng ' + (r[0] + 1) + '–' + (r[1] + 1) + ' · ' + VND(cost)) + ' · ' + E(it.status) + '"><span>' + (wk ? '' : cost ? short(cost) : E((it.monthNote || {})[r[0] + 1] || '')) + '</span></button>';
        }).join('');
        // chi phí nằm ngoài tháng chạy (vd sự kiện đã đặt cọc) → chấm nhỏ
        if (!wk) bars += p.map(function (v, i) { return v && !flags[i] ? '<span class="mp-gdot" style="grid-column:' + (i + 1) + ';--c:' + E(col) + '" title="Tháng ' + (i + 1) + ': ' + VND(v) + '">' + short(v) + '</span>' : ''; }).join('');
        rows += '<div class="mp-grow"><div class="mp-gl" onclick="mpOpen(' + Q(it.id) + ')"><span class="mp-dot" style="background:' + E(col) + '"></span><div><b>' + E((it.action || it.channel || '').split('\n')[0].slice(0, 70)) + '</b><small>' + E(it.owner || '—') + ' · ' + E(it.status || 'Nháp') + (it.progress ? ' · ' + num(it.progress) + '%' : '') + '</small></div></div><div class="mp-gt" style="grid-template-columns:' + cols + '">' + bars + '</div></div>';
      });
    });
    return '<div class="mp-gwrap"><div class="mp-gantt' + (wk ? ' wk' : '') + '"><div class="mp-grow head"><div class="mp-gl"><b>Hạng mục</b></div>' + head + '</div>' + rows + (todayPos != null ? '<div class="mp-today" style="--x:' + (todayPos / 100).toFixed(4) + '" title="Hôm nay"></div>' : '') + '</div></div>' +
      '<p class="legend">Thanh màu theo kênh · viền nét đứt = Nháp, sọc = Chờ duyệt, mờ = Từ chối. ' + (wk ? 'Theo tuần dùng ngày bắt đầu / kết thúc của hạng mục (nếu có), nếu không thì theo tháng chạy.' : 'Chấm nhỏ = chi phí ở tháng không tô chạy.') + ' Bấm vào thanh để mở chi tiết.</p>';
  }

  // ---------- Thực chi theo tháng ----------
  function actualView(list, S) {
    var h = '<div class="mp-tablewrap"><table class="mp-tbl mp-atbl"><thead><tr><th class="mp-c1">STT</th><th class="mp-c2">Kênh</th><th class="mp-c3">Hạng mục</th><th>Trạng thái</th><th class="r">Kế hoạch</th><th class="r">Thực chi</th><th class="r">%</th>' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (m) { return '<th class="mp-mh">T' + m + '</th>'; }).join('') + '</tr></thead><tbody>';
    list.forEach(function (it, i) {
      var p = C.monthPlan(it), a = C.monthActual(it), P = p.reduce(function (s, x) { return s + x; }, 0), A = a.reduce(function (s, x) { return s + x; }, 0), ed = canRun(it);
      h += '<tr class="mp-row" data-id="' + E(it.id) + '"><td class="mp-c1"><button class="mp-stt" onclick="mpOpen(' + Q(it.id) + ')">' + (i + 1) + '</button></td><td class="mp-c2"><span class="mp-dot" style="background:' + E(chanColor(it.channel)) + '"></span>' + E(it.channel) + '</td><td class="mp-c3"><span class="mp-act">' + E((it.action || '').split('\n')[0]) + '</span></td><td>' + stTag(it.status) + '</td><td class="r">' + short(P) + '</td><td class="r"><b class="' + (P && A > P ? 'mp-red' : '') + '">' + short(A) + '</b></td><td class="r">' + (P ? Math.round(A / P * 100) + '%' : '—') + '</td>' +
        p.map(function (v, k) { var m = k + 1, x = a[k]; return '<td class="mp-m pa' + (v && x > v ? ' over' : '') + '"><small>' + (v ? short(v) : '–') + '</small>' + (ed ? '<input class="mp-ma" data-m="' + m + '" inputmode="numeric" value="' + (x ? fmt(x) : '') + '" placeholder="thực chi">' : '<b>' + (x ? short(x) : '') + '</b>') + '</td>'; }).join('') + '</tr>';
    });
    h += '</tbody><tfoot><tr class="mp-foot"><td colspan="4" class="mp-fl"><b>Tổng</b></td><td class="r"><b>' + short(S.total.plan) + '</b></td><td class="r"><b>' + short(S.total.actual) + '</b></td><td class="r">' + (S.total.plan ? Math.round(S.total.actual / S.total.plan * 100) + '%' : '—') + '</td>' + S.months.map(function (x) { return '<td class="mp-m pa' + (x.actual > x.plan && x.plan ? ' over' : '') + '"><small>' + short(x.plan) + '</small><b>' + short(x.actual) + '</b></td>'; }).join('') + '</tr></tfoot></table></div>' +
      '<p class="legend">Mỗi ô: số nhỏ = kế hoạch tháng, ô nhập = thực chi. Chỉ hạng mục đã duyệt / đang chạy mới nhập thực chi (người phụ trách hoặc Trưởng phòng). Ô đỏ = thực chi vượt kế hoạch tháng.</p>';
    return h;
  }

  // ---------- Sửa trực tiếp trên bảng ----------
  function setField(it, f, v) {
    if (f === 'qtyText') { var m = String(v || '').trim().match(/^([\d.,]+)\s*(.*)$/); if (m) { it.qty = Number(m[1].replace(/\./g, '').replace(',', '.')) || 0; it.qtyUnit = m[2]; } else { it.qty = ''; it.qtyUnit = String(v || '').trim(); } return; }
    if (f === 'unitPrice') { it.unitPrice = v === '' ? '' : money(v); return; }
    if (f === 'cost') { if (String(v).trim() === '') delete it.cost; else it.cost = money(v); return; }
    it[f] = v;
  }
  document.addEventListener('change', function (e) {
    var el = e.target; if (!el || !el.closest) return;
    var row = el.closest('.mp tr[data-id]'); if (!row) return;
    var it = byId(row.getAttribute('data-id')); if (!it) return;
    it = JSON.parse(JSON.stringify(it));
    if (el.classList.contains('mp-in')) { if (!canEdit(it)) return; setField(it, el.getAttribute('data-f'), el.value); }
    else if (el.classList.contains('mp-mc')) { if (!canEdit(it)) return; var m = el.getAttribute('data-m'); it.monthCost = it.monthCost || {}; if (String(el.value).trim() === '') delete it.monthCost[m]; else it.monthCost[m] = money(el.value); }
    else if (el.classList.contains('mp-ma')) { if (!canRun(it)) return; var k = el.getAttribute('data-m'); it.monthActual = it.monthActual || {}; if (String(el.value).trim() === '') delete it.monthActual[k]; else it.monthActual[k] = money(el.value); }
    else return;
    upsert(it); save(); soft();
  });
  document.addEventListener('input', function (e) { var el = e.target; if (el && el.classList && (el.classList.contains('mp-money') || el.classList.contains('mp-mc') || el.classList.contains('mp-ma'))) { var v = money(el.value); el.value = v ? v.toLocaleString('vi-VN') : ''; } });
  // bấm / kéo chọn tháng chạy
  var drag = null;
  function paint(td) { if (!drag || !td || td.getAttribute('data-mp') !== drag.id) return; var m = Number(td.getAttribute('data-m')); drag.touched[m] = drag.val; td.classList.toggle('on', drag.val); }
  document.addEventListener('pointerdown', function (e) {
    var td = e.target && e.target.closest && e.target.closest('td.mp-m.ed[data-mp]'); if (!td || e.button > 0) return;
    var it = byId(td.getAttribute('data-mp')); if (!it || !canEdit(it)) return;
    drag = { id: String(it.id), val: !td.classList.contains('on'), touched: {} }; paint(td); e.preventDefault();
  });
  document.addEventListener('pointermove', function (e) { if (!drag) return; var el = document.elementFromPoint(e.clientX, e.clientY); paint(el && el.closest && el.closest('td.mp-m[data-mp]')); });
  document.addEventListener('pointerup', function () {
    if (!drag) return; var d = drag; drag = null; var it = byId(d.id); if (!it) return;
    it = JSON.parse(JSON.stringify(it)); var ms = C.monthsOf(it);
    Object.keys(d.touched).forEach(function (k) { var m = Number(k), i = ms.indexOf(m); if (d.touched[k] && i < 0) ms.push(m); if (!d.touched[k] && i >= 0) ms.splice(i, 1); });
    it.months = ms.sort(function (a, b) { return a - b; }); upsert(it); save(); render();
  });
  root.mpToggleMonth = function (id, m) { var it = byId(id); if (!it || !canEdit(it)) return; it = JSON.parse(JSON.stringify(it)); var ms = C.monthsOf(it), i = ms.indexOf(m); if (i >= 0) ms.splice(i, 1); else ms.push(m); it.months = ms.sort(function (a, b) { return a - b; }); upsert(it); save(); render(); };

  // ---------- thao tác ----------
  root.mpSet = function (k, v) { VM[k] = v; if (k === 'year') VM.sel = {}; remember(); render(); };
  root.mpSel = function (id, on) { VM.sel[id] = on; render(); };
  root.mpSelAll = function (on) { visible().forEach(function (it) { VM.sel[it.id] = on; }); render(); };
  root.mpClearSel = function () { VM.sel = {}; render(); };
  root.mpSelectPending = function () { VM.status = 'Chờ duyệt'; VM.sel = {}; items().forEach(function (it) { if (String(it.year) === VM.year && it.status === 'Chờ duyệt') VM.sel[it.id] = true; }); render(); };
  root.mpAdd = function (channel) { if (!isMkt()) return; var it = newItem(channel); upsert(it); save(); if (VM.status !== 'all' && VM.status !== 'Nháp') VM.status = 'all'; render(); if (narrow()) mpOpen(it.id); else setTimeout(function () { var ta = document.querySelector('.mp tr[data-id="' + String(it.id).replace(/"/g, '') + '"] textarea[data-f="action"]'); if (ta) { ta.focus(); ta.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }, 30); };
  root.mpBudgetMode = function (v) { document.querySelectorAll('.mp-b-fixed').forEach(function (x) { x.classList.toggle('mp-hide', v === 'pct'); }); document.querySelectorAll('.mp-b-pct').forEach(function (x) { x.classList.toggle('mp-hide', v !== 'pct'); }); };
  root.mpSaveBudget = function () {
    if (!approver()) return;
    var c = JSON.parse(JSON.stringify(cfg())); c.years = c.years || {};
    var y = c.years[VM.year] = c.years[VM.year] || {}, v = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
    y.title = v('mpb_title').trim(); y.mode = v('mpb_mode') === 'pct' ? 'pct' : 'fixed'; y.budget = money(v('mpb_budget')); y.pct = Number(v('mpb_pct')) || 0;
    y.quarters = Array.prototype.map.call(document.querySelectorAll('.mpb_q'), function (i) { return money(i.value); });
    y.updatedAt = new Date().toISOString(); y.by = me();
    state.mktMasterCfg = c; save(); render(); notice('Đã lưu ngân sách kế hoạch ' + VM.year);
  };
  function localAct(it, action, note) {
    var n = C.transition(it, action, note), now = new Date().toISOString();
    if (action === 'submit') { n.submittedAt = now; n.submittedBy = me(); }
    if (C.ACTIONS[action].review) { n.reviewedBy = me(); n.reviewedAt = now; if (action === 'approve') { n.approvedMonths = C.monthPlan(n); n.approvedCost = n.approvedMonths.reduce(function (s, x) { return s + x; }, 0); } }
    stamp(n, C.ACTIONS[action].label + (note ? ': ' + note : ''));
    return n;
  }
  function run(action, ids, note) {
    var list = ids.map(byId).filter(function (it) { return it && canDo(action, it); });
    if (!list.length) { notice('Không có hạng mục phù hợp để ' + C.ACTIONS[action].label.toLowerCase()); return; }
    if (action === 'submit') { var bad = list.find(function (it) { return !String(it.channel || '').trim() || !String(it.action || '').trim(); }); if (bad) { notice('Hạng mục cần có Kênh và nội dung Thực hiện trước khi gửi duyệt.'); return; } }
    var msg = C.ACTIONS[action].label + ' ' + list.length + ' hạng mục';
    if (!server) { try { list.forEach(function (it) { upsert(localAct(it, action, note)); }); } catch (e) { notice(e.message); return; } VM.sel = {}; G.closeModal(); save(); render(); notice('Đã ' + msg.toLowerCase()); return; }
    var sync = root.GokuSync;
    (sync && sync.flush ? sync.flush() : Promise.resolve()).then(function () {
      return G.api('/api/mkt-plan/action', { method: 'POST', body: { action: action, ids: list.map(function (x) { return x.id; }), note: note || '' } });
    }).then(function (r) {
      if (!r.ok) { var el = document.getElementById('mp_err'); if (el) el.textContent = (r.data && r.data.error) || 'Không thực hiện được'; else notice((r.data && r.data.error) || 'Không thực hiện được'); return; }
      VM.sel = {}; G.closeModal(); notice('Đã ' + msg.toLowerCase());
      return (sync && sync.pull ? sync.pull() : Promise.resolve()).then(function () { render(); });
    });
  }
  root.mpAct = function (action, id) { ask(action, [id]); };
  root.mpBulk = function (action) { ask(action, Object.keys(VM.sel).filter(function (k) { return VM.sel[k]; })); };
  function ask(action, ids) {
    var a = C.ACTIONS[action];
    if (!a.note && action !== 'approve') return run(action, ids, '');
    VM.askIds = ids;
    G.modal('<div class="v41-modal"><div class="between"><h2>' + E(a.label) + ' ' + ids.length + ' hạng mục</h2><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<ul class="mp-asklist">' + ids.map(byId).filter(Boolean).slice(0, 12).map(function (it) { return '<li><b>' + E(it.channel) + '</b> · ' + E(String(it.action || '').split('\n')[0].slice(0, 80)) + ' · ' + VND(C.planTotal(it)) + '</li>'; }).join('') + '</ul>' +
      '<label class="g32-label">' + (a.note ? 'Lý do (bắt buộc)' : 'Nhận xét (không bắt buộc)') + '<textarea class="field" id="mp_note" rows="3"></textarea></label><p class="g32-err" id="mp_err"></p>' +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn' + (action === 'reject' ? ' g39-danger' : '') + '" onclick="mpAskOk(\'' + action + '\')">' + E(a.label) + '</button></div></div>');
  }
  root.mpAskOk = function (action) { var note = (document.getElementById('mp_note') || {}).value || ''; if (C.ACTIONS[action].note && !note.trim()) { document.getElementById('mp_err').textContent = 'Cần ghi lý do.'; return; } run(action, VM.askIds || [], note.trim()); };

  // ---------- Chi tiết hạng mục ----------
  function modal(id) {
    var it = byId(id); if (!it) return;
    VM.edit = JSON.parse(JSON.stringify(it));
    var ed = canEdit(it), live = C.LIVE.indexOf(it.status) >= 0, rn = canRun(it), dis = ed ? '' : ' disabled', p = C.monthPlan(it), a = C.monthActual(it), ms = C.monthsOf(it);
    var plans = (state.mktPlans || []).filter(function (x) { return x.status !== 'Từ chối'; });
    var tasks = (state.mktTasks || []), linked = (it.taskIds || []).map(function (t) { return tasks.find(function (x) { return String(x.id) === String(t); }); }).filter(Boolean);
    var h = '<div class="between"><div><span class="eyebrow">HẠNG MỤC KẾ HOẠCH ' + E(it.year) + '</span><h2>' + E(it.channel || 'Hạng mục mới') + '</h2>' + stTag(it.status) + (it.reviewedBy ? ' <small class="g32-muted">' + (it.status === 'Đã duyệt' || live ? 'duyệt' : 'xử lý') + ' bởi ' + E(it.reviewedBy) + ' · ' + fmtD(it.reviewedAt) + '</small>' : '') + '</div><button class="ghost" onclick="g32Close()">✕</button></div>';
    if (it.reviewNote && ['Cần sửa', 'Từ chối'].indexOf(it.status) >= 0) h += '<div class="v41-reviewnote">' + (it.status === 'Cần sửa' ? '↺ Cần sửa: ' : '✕ Từ chối: ') + E(it.reviewNote) + '</div>';
    if (live) h += '<div class="mp-locked">' + IC.lock + ' Ngân sách đã khoá' + (it.approvedCost != null ? ' · đã duyệt <b>' + VND(it.approvedCost) + '</b>' : '') + '. Chỉ cập nhật thực chi, tiến độ, kết quả và liên kết.' + (approver() && it.status !== 'Hoàn thành' ? ' Cần điều chỉnh? Bấm <b>Mở lại</b>.' : '') + '</div>';
    h += '<div class="g32-grid2">' +
      '<label class="g32-label">Kênh' + chanSelect(it, 'field', ' id="mpe_channel"' + dis) + '</label>' +
      '<label class="g32-label">Người phụ trách<select class="field" id="mpe_owner"' + (ed && isMgr() ? '' : ' disabled') + '>' + (staff().some(function (u) { return low(u.name) === low(it.owner); }) ? '' : '<option selected>' + E(it.owner || '') + '</option>') + staff().map(function (u) { return '<option' + (low(u.name) === low(it.owner) ? ' selected' : '') + '>' + E(u.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label full">Thực hiện<textarea class="field" id="mpe_action" rows="4"' + dis + '>' + E(it.action || '') + '</textarea></label>' +
      '<label class="g32-label">Hiện tại<input class="field" id="mpe_current" value="' + E(it.current == null ? '' : it.current) + '"' + (ed || rn ? '' : ' disabled') + '></label>' +
      '<label class="g32-label">Mục tiêu<input class="field" id="mpe_target" value="' + E(it.target == null ? '' : it.target) + '"' + dis + '></label>' +
      '<label class="g32-label">Số lượng<span class="v41-two"><input class="field" id="mpe_qty" type="number" min="0" value="' + E(it.qty == null ? '' : it.qty) + '"' + dis + '><input class="field" id="mpe_qtyUnit" placeholder="đơn vị (bài/tháng…)" value="' + E(it.qtyUnit || '') + '"' + dis + '></span></label>' +
      '<label class="g32-label">Đơn giá (đ)<input class="field" id="mpe_unitPrice" inputmode="numeric" value="' + fmt(it.unitPrice) + '" oninput="g32Money&&g32Money(this)"' + dis + '></label>' +
      '<label class="g32-label">Chi phí (đ)<input class="field" id="mpe_cost" inputmode="numeric" value="' + (it.cost === '' || it.cost == null ? '' : fmt(it.cost)) + '" placeholder="tự tính = số lượng × đơn giá" oninput="g32Money&&g32Money(this)"' + dis + '></label>' +
      '<label class="g32-label">Cách tính<select class="field" id="mpe_costMode"' + dis + '><option value="month"' + (it.costMode !== 'total' ? ' selected' : '') + '>Chi phí mỗi tháng chạy</option><option value="total"' + (it.costMode === 'total' ? ' selected' : '') + '>Tổng – chia đều các tháng chạy</option></select></label>' +
      '<label class="g32-label">Người phối hợp<input class="field" id="mpe_helpers" value="' + E(it.helpers || '') + '" placeholder="vd Minh, Account"' + dis + '></label>' +
      '<label class="g32-label">Bắt đầu / kết thúc (tuỳ chọn)<span class="v41-two"><input class="field" type="date" id="mpe_start" value="' + E(it.start || '') + '"' + dis + '><input class="field" type="date" id="mpe_end" value="' + E(it.end || '') + '"' + dis + '></span></label>' +
      '<label class="g32-label full">Ghi chú<textarea class="field" id="mpe_note" rows="2"' + (ed || rn ? '' : ' disabled') + '>' + E(it.note || '') + '</textarea></label></div>';
    h += '<div class="mp-mgrid-h"><b>Lịch chạy & chi phí theo tháng</b><small>Tick tháng chạy · ô chi phí để trống = tự tính' + (live ? ' · nhập thực chi từng tháng' : '') + '</small></div><div class="mp-mgrid">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (m) {
      var ov = it.monthCost && it.monthCost[m] != null && it.monthCost[m] !== '';
      return '<div class="mp-mbox' + (ms.indexOf(m) >= 0 ? ' on' : '') + '"><label><input type="checkbox" class="mpe_m" value="' + m + '"' + (ms.indexOf(m) >= 0 ? ' checked' : '') + dis + ' onchange="this.closest(\'.mp-mbox\').classList.toggle(\'on\',this.checked)"> Tháng ' + m + '</label>' +
        '<input class="field mpe_mc" data-m="' + m + '" inputmode="numeric" value="' + (ov ? fmt(it.monthCost[m]) : '') + '" placeholder="' + (p[m - 1] ? fmt(p[m - 1]) : 'chi phí') + '" oninput="g32Money&&g32Money(this)"' + dis + '>' +
        '<input class="field mpe_mn" data-m="' + m + '" value="' + E((it.monthNote || {})[m] || '') + '" placeholder="ghi chú"' + dis + '>' +
        (live ? '<input class="field mpe_ma" data-m="' + m + '" inputmode="numeric" value="' + (a[m - 1] ? fmt(a[m - 1]) : '') + '" placeholder="thực chi" oninput="g32Money&&g32Money(this)"' + (rn ? '' : ' disabled') + '>' : '') + '</div>';
    }).join('') + '</div><p class="legend">Tổng kế hoạch: <b>' + VND(p.reduce(function (s, x) { return s + x; }, 0)) + '</b>' + (live ? ' · thực chi <b>' + VND(a.reduce(function (s, x) { return s + x; }, 0)) + '</b>' : '') + '</p>';
    // liên kết
    h += '<div class="mp-links"><b>' + IC.link + ' Liên kết</b><div class="g32-grid2"><label class="g32-label">Kế hoạch chi tiết (có file)<select class="field" id="mpe_planId"' + (ed || rn ? '' : ' disabled') + '><option value="">— Không —</option>' + plans.map(function (x) { return '<option value="' + E(x.id) + '"' + (String(x.id) === String(it.planId) ? ' selected' : '') + '>' + E(x.name) + ' · ' + E(x.status) + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Gắn việc đã có<select class="field" id="mpe_addTask"' + (ed || rn ? '' : ' disabled') + '><option value="">— chọn việc —</option>' + tasks.filter(function (t) { return (it.taskIds || []).indexOf(t.id) < 0; }).slice(0, 200).map(function (t) { return '<option value="' + E(t.id) + '">' + E(t.title) + ' · ' + E(t.owner || '') + '</option>'; }).join('') + '</select></label></div>' +
      (linked.length ? '<ul class="mp-tasks">' + linked.map(function (t) { return '<li><span>' + E(t.title) + '</span><small>' + E(t.owner || '') + ' · ' + E(t.status || '') + (t.progress ? ' · ' + num(t.progress) + '%' : '') + '</small>' + (ed || rn ? '<button class="ghost g32-x" title="Gỡ liên kết" onclick="mpUnlinkTask(' + Q(t.id) + ')">✕</button>' : '') + '</li>'; }).join('') + '</ul>' : '') +
      ((ed || rn) ? '<button class="ghost" onclick="mpNewTask()">' + IC.plus + ' Tạo việc từ hạng mục này</button>' : '') + '</div>';
    if (live) h += '<div class="v41-run"><b>Tiến độ & kết quả</b><div class="g32-grid2"><label class="g32-label">Tiến độ (%)<input class="field" type="number" min="0" max="100" id="mpe_progress" value="' + num(it.progress) + '"' + (rn ? '' : ' disabled') + '></label><label class="g32-label full">Kết quả<textarea class="field" id="mpe_result" rows="2"' + (rn ? '' : ' disabled') + '>' + E(it.result || '') + '</textarea></label></div></div>';
    if (it.status === 'Chờ duyệt' && approver()) h += '<div class="v41-approve"><b>Duyệt hạng mục</b><label class="g32-label">Nhận xét / lý do (bắt buộc khi trả lại hoặc từ chối)<textarea class="field" id="mp_note" rows="2"></textarea></label><div class="g32-actions"><button class="ghost g39-danger" onclick="mpDecide(\'reject\')">Từ chối</button><button class="ghost" onclick="mpDecide(\'return\')">Trả lại cần sửa</button><button class="btn" onclick="mpDecide(\'approve\')">' + IC.check + ' Duyệt · khoá ' + short(C.planTotal(it)) + '</button></div></div>';
    if (approver() && ['Đã duyệt', 'Đang chạy'].indexOf(it.status) >= 0) h += '<details class="mp-reopen"><summary>Mở lại để điều chỉnh ngân sách</summary><label class="g32-label">Lý do mở lại (bắt buộc)<textarea class="field" id="mp_note" rows="2"></textarea></label><button class="ghost" onclick="mpDecide(\'reopen\')">Mở lại – chuyển về Cần sửa</button></details>';
    if (G.mktStatus && items().some(function (x) { return String(x.id) === String(it.id); })) h += '<div class="ms57-inmodal"><span class="g32-muted">Trạng thái:</span> ' + G.mktStatus.chip('master', it) + '</div>' + G.mktStatus.logHtml(it, false); // V5.7
    if ((it.history || []).length) h += '<details class="v41-hist"><summary>Lịch sử (' + it.history.length + ')</summary>' + it.history.slice().reverse().map(function (x) { return '<div><b>' + E(x.by) + '</b> · ' + new Date(x.at).toLocaleString('vi-VN') + '<br>' + E(x.text) + '</div>'; }).join('') + '</details>';
    var b = [];
    if (canDelete(it)) b.push('<button class="ghost g39-danger" onclick="mpDelete()">Xoá</button>');
    if (ed || rn) b.push('<button class="ghost" onclick="mpSaveModal()">Lưu</button>');
    if (canDo('submit', it)) b.push('<button class="btn" onclick="mpSaveModal(\'submit\')">Lưu & gửi duyệt</button>');
    if (canDo('withdraw', it)) b.push('<button class="ghost" onclick="mpAct(\'withdraw\',' + Q(it.id) + ')">Rút lại để sửa</button>');
    if (canDo('start', it)) b.push('<button class="btn" onclick="mpSaveModal(\'start\')">▶ Bắt đầu chạy</button>');
    if (canDo('done', it)) b.push('<button class="btn" onclick="mpSaveModal(\'done\')">' + IC.check + ' Hoàn thành</button>');
    h += '<p class="g32-err" id="mp_err"></p><div class="g32-actions">' + b.join('') + '</div>';
    G.modal('<div class="v41-modal mp-modal">' + h + '</div>', true);
  }
  root.mpOpen = function (id) { modal(id); };
  function readModal(it) {
    var v = function (k) { var el = document.getElementById('mpe_' + k); return el && !el.disabled ? el.value : undefined; };
    if (canEdit(it)) {
      it.channel = v('channel') || it.channel; if (v('owner') !== undefined) it.owner = v('owner'); it.action = v('action'); it.target = v('target');
      it.qty = v('qty') === '' ? '' : Number(v('qty')); it.qtyUnit = v('qtyUnit'); it.unitPrice = v('unitPrice') === '' ? '' : money(v('unitPrice'));
      if (String(v('cost') || '').trim() === '') delete it.cost; else it.cost = money(v('cost'));
      it.costMode = v('costMode') === 'total' ? 'total' : 'month'; it.helpers = v('helpers'); it.start = v('start'); it.end = v('end');
      it.months = Array.prototype.map.call(document.querySelectorAll('.mpe_m:checked'), function (x) { return Number(x.value); });
      it.monthCost = {}; document.querySelectorAll('.mpe_mc').forEach(function (x) { if (String(x.value).trim() !== '') it.monthCost[x.getAttribute('data-m')] = money(x.value); });
      it.monthNote = {}; document.querySelectorAll('.mpe_mn').forEach(function (x) { if (String(x.value).trim() !== '') it.monthNote[x.getAttribute('data-m')] = x.value.trim().slice(0, 60); });
    }
    if (canEdit(it) || canRun(it)) {
      if (v('current') !== undefined) it.current = v('current'); if (v('note') !== undefined) it.note = v('note'); if (v('planId') !== undefined) it.planId = v('planId');
      var add = v('addTask'); if (add) { it.taskIds = (it.taskIds || []).concat([add]); }
    }
    if (canRun(it)) {
      it.monthActual = {}; document.querySelectorAll('.mpe_ma').forEach(function (x) { if (String(x.value).trim() !== '') it.monthActual[x.getAttribute('data-m')] = money(x.value); });
      if (v('progress') !== undefined) it.progress = Math.max(0, Math.min(100, num(v('progress')))); if (v('result') !== undefined) it.result = v('result');
    }
    return it;
  }
  root.mpSaveModal = function (then) {
    var it = readModal(JSON.parse(JSON.stringify(VM.edit))), err = document.getElementById('mp_err');
    if (it.start && it.end && it.end < it.start) { err.textContent = 'Ngày kết thúc phải sau ngày bắt đầu.'; return; }
    if (then === 'submit' && (!String(it.channel || '').trim() || !String(it.action || '').trim())) { err.textContent = 'Cần nhập Kênh và nội dung Thực hiện trước khi gửi duyệt.'; return; }
    if (JSON.stringify(it) !== JSON.stringify(byId(it.id))) { upsert(it); save(); }
    if (then) return run(then, [it.id], '');
    G.closeModal(); render(); notice('Đã lưu hạng mục');
  };
  root.mpDecide = function (action) { var note = ((document.getElementById('mp_note') || {}).value || '').trim(); if (C.ACTIONS[action].note && !note) { document.getElementById('mp_err').textContent = 'Cần ghi lý do.'; return; } run(action, [VM.edit.id], note); };
  root.mpDelete = function () { var it = VM.edit; G.ask('Xoá hạng mục "' + (it.channel || '') + '"?', { ok: 'Xoá', danger: true }).then(function (y) { if (!y) return; state.mktMasterPlan = items().filter(function (x) { return String(x.id) !== String(it.id); }); G.closeModal(); save(); render(); notice('Đã xoá hạng mục'); }); };
  root.mpUnlinkTask = function (tid) { var it = readModal(JSON.parse(JSON.stringify(VM.edit))); it.taskIds = (it.taskIds || []).filter(function (x) { return String(x) !== String(tid); }); upsert(it); save(); modal(it.id); };
  root.mpNewTask = function () {
    var it = readModal(JSON.parse(JSON.stringify(VM.edit))), ms = C.monthsOf(it), m = ms[0] || (new Date().getMonth() + 1);
    var owner = isMgr() ? (it.owner || me()) : me();
    var t = { id: uid('mt_'), title: (it.channel ? it.channel + ': ' : '') + String(it.action || 'Hạng mục kế hoạch').split('\n')[0].slice(0, 120), owner: owner, brand: '', channel: it.channel, masterId: it.id, due: iso(new Date(Number(it.year), m, 0)), priority: 'Trung bình', status: 'Chưa bắt đầu', notes: it.action || '', progress: 0, createdBy: me(), createdAt: new Date().toISOString() };
    state.mktTasks = Array.isArray(state.mktTasks) ? state.mktTasks : []; state.mktTasks.unshift(t);
    it.taskIds = (it.taskIds || []).concat([t.id]); upsert(it); save(); modal(it.id); notice('Đã tạo việc “' + t.title.slice(0, 50) + '” cho ' + owner);
  };

  // ---------- Excel ----------
  function xlsx() {
    return new Promise(function (ok, no) {
      if (root.XLSX) return ok(root.XLSX);
      var s = document.createElement('script'); s.src = 'assets/vendor/xlsx.full.min.js'; s.onload = function () { root.XLSX ? ok(root.XLSX) : no(new Error('Không nạp được thư viện Excel')); }; s.onerror = function () { no(new Error('Không nạp được thư viện Excel')); }; document.head.appendChild(s);
    });
  }
  var HEAD = ['STT', 'KÊNH', 'THỰC HIỆN', 'HIỆN TẠI', 'MỤC TIÊU', 'SỐ LƯỢNG', 'ĐƠN GIÁ', 'CHI PHÍ', 'NGƯỜI THỰC HIỆN', 'GHI CHÚ', 'TRẠNG THÁI'];
  root.mpExport = function () {
    xlsx().then(function (X) {
      var S = sum12(VM.year), yc = yearCfg(VM.year), list = items().filter(function (it) { return String(it.year) === VM.year; }).sort(function (a, b) { return num(a.order) - num(b.order); });
      var title = yc.title || ('KẾ HOẠCH TRIỂN KHAI TRUYỀN THÔNG GOKU ' + VM.year), M = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
      var aoa = [[title], ['', '', 'Ngân sách: ' + (S.budget.mode === 'pct' ? S.budget.pct + '% mục tiêu doanh thu' : 'cố định'), '', '', '', 'Budget', S.budget.annual, S.budget.quarters.map(function (q, i) { return 'Q' + (i + 1) + ': ' + q.toLocaleString('vi-VN'); }).join(' · ')], HEAD.concat(['THỜI GIAN']).concat(M.slice(1).map(function () { return ''; })).concat(['TỔNG NĂM']), HEAD.map(function () { return ''; }).concat(M.map(function (m) { return 'Tháng ' + m; })).concat([''])];
      list.forEach(function (it, i) {
        var p = C.monthPlan(it), ms = C.monthsOf(it), note = it.monthNote || {};
        aoa.push([i + 1, it.channel || '', it.action || '', it.current == null ? '' : it.current, it.target == null ? '' : it.target, qtyText(it), num(it.unitPrice) || '', C.costOf(it) || '', [it.owner, it.helpers].filter(Boolean).join(', '), it.note || '', it.status || 'Nháp']
          .concat(M.map(function (m) { return p[m - 1] || (note[m] ? note[m] : ms.indexOf(m) >= 0 ? 'x' : ''); })).concat([p.reduce(function (s, x) { return s + x; }, 0)]));
      });
      var cost = list.reduce(function (s, it) { return s + C.costOf(it); }, 0);
      aoa.push(['', 'TỔNG CHI PHÍ', '', '', '', '', '', cost, '', '', ''].concat(S.months.map(function (x) { return x.plan; })).concat([S.total.plan]));
      aoa.push(['', 'NGÂN SÁCH THÁNG', '', '', '', '', '', '', '', '', ''].concat(S.months.map(function (x) { return x.budget; })).concat([S.total.budget]));
      aoa.push(['', 'THỰC CHI', '', '', '', '', '', '', '', '', ''].concat(S.months.map(function (x) { return x.actual; })).concat([S.total.actual]));
      var ws = X.utils.aoa_to_sheet(aoa);
      ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 23 } }, { s: { r: 2, c: 11 }, e: { r: 2, c: 22 } }].concat(HEAD.map(function (_, c) { return { s: { r: 2, c: c }, e: { r: 3, c: c } }; })).concat([{ s: { r: 2, c: 23 }, e: { r: 3, c: 23 } }]);
      ws['!cols'] = [4, 18, 60, 9, 9, 14, 12, 13, 20, 36, 11].map(function (w) { return { wch: w }; }).concat(M.map(function () { return { wch: 11 }; })).concat([{ wch: 13 }]);
      for (var r = 4; r < aoa.length; r++) for (var c = 6; c < 24; c++) { var ref = X.utils.encode_cell({ r: r, c: c }), cell = ws[ref]; if (cell && cell.t === 'n' && c !== 10) cell.z = '#,##0'; }
      var wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Kế hoạch ' + VM.year);
      X.writeFile(wb, 'Ke-hoach-truyen-thong-' + VM.year + '.xlsx');
      notice('Đã xuất ' + list.length + ' hạng mục ra Excel');
    }).catch(function (e) { notice(e.message); });
  };
  var nrm = function (s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').trim().toLowerCase(); };
  /** Đọc bảng theo mẫu "KẾ HOẠCH TRIỂN KHAI TRUYỀN THÔNG": dòng tiêu đề có KÊNH + THỰC HIỆN, cột Tháng 1–12. */
  function parseSheet(X, ws) {
    var rows = X.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
    var hr = rows.findIndex(function (r) { var t = r.map(nrm); return t.some(function (x) { return x === 'kenh'; }) && t.some(function (x) { return /^thuc hien/.test(x); }); });
    if (hr < 0) throw new Error('Không thấy dòng tiêu đề có cột "KÊNH" và "THỰC HIỆN".');
    var H = rows[hr].map(nrm), H2 = (rows[hr + 1] || []).map(nrm), col = {}, mcol = {};
    var find = function (re) { var i = H.findIndex(function (x) { return re.test(x); }); return i; };
    col.channel = find(/^kenh$/); col.action = find(/^thuc hien/); col.current = find(/^hien tai/); col.target = find(/^muc tieu/); col.qty = find(/^so luong/); col.unitPrice = find(/^don gia/); col.cost = find(/^chi phi/); col.owner = find(/^nguoi (thuc hien|phu trach)/); col.note = find(/^ghi chu/);
    [H, H2].forEach(function (row) { row.forEach(function (x, i) { var m = x.match(/^(thang|t)\s*(\d{1,2})$/); if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && mcol[m[2]] === undefined) mcol[m[2]] = i; }); });
    var start = hr + 1 + (H2.some(function (x) { return /^thang\s*\d/.test(x); }) ? 1 : 0), out = [];
    var g = function (r, c) { return c >= 0 && rows[r] ? rows[r][c] : ''; };
    for (var r = start; r < rows.length; r++) {
      var ch = String(g(r, col.channel)).trim(), ac = String(g(r, col.action)).trim();
      if (!ch && !ac) continue;
      if (/^(tong|ngan sach|thuc chi|budget)/.test(nrm(ch)) || /^(tong|ngan sach|thuc chi)/.test(nrm(ac))) continue;
      var it = { channel: ch || 'Khác', action: ac, current: String(g(r, col.current)).trim(), target: String(g(r, col.target)).trim(), unitPrice: money(g(r, col.unitPrice)) || '', note: String(g(r, col.note)).trim(), helpers: String(g(r, col.owner)).trim(), months: [], monthCost: {}, monthNote: {} };
      var q = String(g(r, col.qty)).trim(), qm = q.match(/^([\d.,]+)\s*(.*)$/); if (qm) { it.qty = Number(qm[1].replace(/\./g, '').replace(',', '.')) || 0; it.qtyUnit = qm[2]; } else { it.qty = ''; it.qtyUnit = q; }
      var cost = money(g(r, col.cost)); if (cost) it.cost = cost;
      Object.keys(mcol).forEach(function (m) {
        var c = mcol[m], v = g(r, c), ref = X.utils.encode_cell({ r: r, c: c }), cell = ws[ref], fill = cell && cell.s && cell.s.fgColor && cell.s.fgColor.rgb, colored = fill && !/^(FFFFFF|FFFFFFFF|000000)$/i.test(fill);
        var n = typeof v === 'number' ? v : (/^[\d.\s]+(đ|d|vnd)?$/i.test(String(v).trim()) && String(v).trim() ? money(v) : 0);
        if (n > 0) { it.months.push(Number(m)); if (!it.cost) it.cost = n; if (n !== it.cost) it.monthCost[m] = n; }
        else if (String(v).trim()) { it.months.push(Number(m)); if (!/^x$/i.test(String(v).trim())) it.monthNote[m] = String(v).trim().slice(0, 60); }
        else if (colored) it.months.push(Number(m));
      });
      // tháng tô màu nhưng không có chi phí → không tự tính chi phí cho tháng đó (giữ đúng như bảng gốc)
      if (it.cost) it.months.forEach(function (m) { var c = mcol[m], v = g(r, c); if (!(typeof v === 'number' && v > 0) && !(money(v) > 0)) it.monthCost[m] = 0; });
      var match = staff().find(function (u) { return it.helpers && nrm(it.helpers).indexOf(nrm(u.name)) >= 0; });
      it.owner = isMgr() ? (match ? match.name : me()) : me();
      out.push(it);
    }
    return out;
  }
  root.mpImport = function (input) {
    var f = input.files && input.files[0]; input.value = ''; if (!f) return;
    xlsx().then(function (X) { return f.arrayBuffer().then(function (buf) { var wb = X.read(buf, { type: 'array', cellStyles: true }); var list = []; wb.SheetNames.some(function (n) { try { list = parseSheet(X, wb.Sheets[n]); return true; } catch (e) { VM.importErr = e.message; return false; } }); if (!list.length) throw new Error(VM.importErr || 'Không đọc được hạng mục nào.'); VM.importList = list; importPreview(f.name); }); })
      .catch(function (e) { notice('Không nhập được: ' + e.message); });
  };
  function importPreview(name) {
    var list = VM.importList, total = list.reduce(function (s, it) { return s + C.planTotal(it); }, 0);
    G.modal('<div class="v41-modal"><div class="between"><div><span class="eyebrow">NHẬP TỪ EXCEL</span><h2>' + list.length + ' hạng mục · ' + VND(total) + '</h2><small class="g32-muted">' + E(name) + '</small></div><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<div class="mp-tablewrap mp-prev"><table class="mp-tbl"><thead><tr><th>Kênh</th><th>Thực hiện</th><th>SL</th><th class="r">Chi phí</th><th>Tháng chạy</th><th class="r">Tổng năm</th></tr></thead><tbody>' + list.slice(0, 40).map(function (it) { return '<tr><td>' + E(it.channel) + '</td><td><span class="mp-act">' + E(it.action) + '</span></td><td>' + E(qtyText(it)) + '</td><td class="r">' + fmt(C.costOf(it)) + '</td><td>' + E(C.monthsOf(it).join(', ')) + '</td><td class="r">' + short(C.planTotal(it)) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      '<label class="g32-label">Thêm vào kế hoạch năm<select class="field" id="mpi_year">' + years().map(function (y) { return '<option' + (y === VM.year ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select></label>' +
      '<p class="legend">Tất cả hạng mục được thêm ở trạng thái <b>Nháp</b>' + (isMgr() ? ', người phụ trách khớp theo cột "Người thực hiện" (nếu không khớp: anh/chị)' : ', do anh/chị phụ trách') + '. Kênh chưa có trong danh mục vẫn được giữ nguyên tên.</p>' +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" onclick="mpImportOk()">Thêm ' + list.length + ' hạng mục</button></div></div>', true);
  }
  root.mpImportOk = function () {
    var y = (document.getElementById('mpi_year') || {}).value || VM.year, base = items().filter(function (x) { return String(x.year) === y; }).reduce(function (m, x) { return Math.max(m, num(x.order)); }, 0);
    (VM.importList || []).forEach(function (src, i) { var it = Object.assign(newItem(src.channel), src, { year: y, order: base + i + 1, status: 'Nháp' }); upsert(it); });
    var n = (VM.importList || []).length; VM.importList = null; VM.year = y; G.closeModal(); save(); render(); notice('Đã nhập ' + n + ' hạng mục vào kế hoạch ' + y);
  };

  // ---------- Danh mục nguồn Lead & kênh ----------
  function catRows(key) { return JSON.parse(JSON.stringify(key === 'leadSources' ? C.sources(state.leadSources) : C.channels(state.mktChannels))); }
  function catCard(key, title, desc, usage, legacy) {
    var rows = catRows(key), ed = approver();
    return '<div class="v41-card mp-cat" data-key="' + key + '"><h3>' + title + '</h3><p class="g32-muted">' + desc + '</p>' +
      '<div class="mp-catlist">' + rows.map(function (r) {
        var n = usage[low(r.name)] || 0;
        return '<div class="mp-catrow' + (r.hidden ? ' off' : '') + '" data-id="' + E(r.id) + '"><input type="color" class="mpc_color" value="' + E(r.color || '#94a3b8') + '"' + (ed ? '' : ' disabled') + '><input class="field mpc_name" value="' + E(r.name) + '" maxlength="60"' + (ed ? '' : ' disabled') + '><small>' + n + ' ' + (key === 'leadSources' ? 'Lead' : 'mục') + '</small><label class="mp-chk"><input type="checkbox" class="mpc_hidden"' + (r.hidden ? ' checked' : '') + (ed ? '' : ' disabled') + '> Ẩn</label>' + (ed && isAdmin() && !n ? '<button class="ghost g32-x" title="Xoá hẳn (chưa dùng)" onclick="this.closest(\'.mp-catrow\').remove()">✕</button>' : '') + '</div>';
      }).join('') + '</div>' +
      (legacy.length ? '<p class="legend">Đang có trong dữ liệu nhưng chưa thuộc danh mục: ' + legacy.map(function (x) { return '<b>' + E(x) + '</b>'; }).join(', ') + (ed ? ' <button class="ghost" onclick="mpCatLegacy(\'' + key + '\')">Thêm vào danh mục</button>' : '') + '</p>' : '') +
      (ed ? '<div class="mp-catadd"><input class="field mpc_new" placeholder="Thêm ' + (key === 'leadSources' ? 'nguồn mới (vd TikTok, Zalo OA, Hội chợ…)' : 'kênh mới') + '" maxlength="60" onkeydown="if(event.key===\'Enter\')mpCatAdd(\'' + key + '\')"><button class="ghost" onclick="mpCatAdd(\'' + key + '\')">' + IC.plus + ' Thêm</button><button class="btn" onclick="mpCatSave(\'' + key + '\')">Lưu danh mục</button></div>' : '<p class="legend">Chỉ Admin / Trưởng phòng Marketing sửa danh mục.</p>') + '<p class="g32-err" id="mpc_err_' + key + '"></p></div>';
  }
  function catalogTab() {
    var lu = {}, cu = {};
    (state.leads || []).forEach(function (l) { var k = low(l.source || 'Khác'); lu[k] = (lu[k] || 0) + 1; });
    items().forEach(function (it) { var k = low(it.channel); cu[k] = (cu[k] || 0) + 1; });
    (state.mktPlans || []).forEach(function (p) { (p.channels || []).forEach(function (c) { cu[low(c)] = (cu[low(c)] || 0) + 1; }); });
    var srcNames = C.sources(state.leadSources).map(function (x) { return low(x.name); }), chNames = C.channels(state.mktChannels).map(function (x) { return low(x.name); });
    var legacyS = []; (state.leads || []).forEach(function (l) { if (l.source && srcNames.indexOf(low(l.source)) < 0 && legacyS.indexOf(l.source) < 0) legacyS.push(l.source); });
    var legacyC = []; items().forEach(function (it) { if (it.channel && chNames.indexOf(low(it.channel)) < 0 && legacyC.indexOf(it.channel) < 0) legacyC.push(it.channel); });
    return '<div class="mp mp-cats">' + catCard('leadSources', 'Nguồn Lead', 'Dùng cho ô chọn nguồn khi tạo / sửa Lead, bộ lọc nguồn và biểu đồ "Lead theo nguồn". Ẩn nguồn không dùng nữa – Lead cũ vẫn giữ nguyên nguồn.', lu, legacyS.slice(0, 20)) +
      catCard('mktChannels', 'Kênh Marketing', 'Dùng cho kế hoạch tổng thể, kế hoạch chi tiết và giao việc. Màu kênh hiển thị trên timeline.', cu, legacyC.slice(0, 20)) + '</div>';
  }
  function readCat(key) {
    var box = document.querySelector('.mp-cat[data-key="' + key + '"]'), out = [];
    box.querySelectorAll('.mp-catrow').forEach(function (r) { out.push({ id: r.getAttribute('data-id'), name: r.querySelector('.mpc_name').value.trim(), color: r.querySelector('.mpc_color').value, hidden: r.querySelector('.mpc_hidden').checked }); });
    return out;
  }
  function writeCat(key, list) {
    var err = document.getElementById('mpc_err_' + key), seen = {};
    for (var i = 0; i < list.length; i++) { var n = list[i].name; if (!n) { err.textContent = 'Tên không được để trống.'; return false; } if (/[<>"`]/.test(n)) { err.textContent = 'Tên có ký tự không hợp lệ: ' + n; return false; } if (seen[low(n)]) { err.textContent = 'Trùng tên: ' + n; return false; } seen[low(n)] = 1; }
    state[key] = list; save(); render(); notice('Đã lưu danh mục ' + (key === 'leadSources' ? 'nguồn Lead' : 'kênh Marketing')); return true;
  }
  root.mpCatAdd = function (key) { var box = document.querySelector('.mp-cat[data-key="' + key + '"]'), inp = box.querySelector('.mpc_new'), n = inp.value.trim(); if (!n) return; var list = readCat(key); list.push({ id: uid(key === 'leadSources' ? 'src_' : 'ch_'), name: n, color: PALETTE[list.length % PALETTE.length], hidden: false }); writeCat(key, list); };
  root.mpCatSave = function (key) { writeCat(key, readCat(key)); };
  root.mpCatLegacy = function (key) {
    var list = readCat(key), have = list.map(function (x) { return low(x.name); }), src = key === 'leadSources' ? (state.leads || []).map(function (l) { return l.source; }) : items().map(function (it) { return it.channel; });
    src.forEach(function (n) { if (n && have.indexOf(low(n)) < 0 && !/[<>"`]/.test(n)) { have.push(low(n)); list.push({ id: uid(key === 'leadSources' ? 'src_' : 'ch_'), name: String(n).slice(0, 60), color: PALETTE[list.length % PALETTE.length], hidden: false }); } });
    writeCat(key, list);
  };

  // ---------- hàm toàn cục cho Lead / kênh ----------
  root.gokuLeadSources = function (cur) { var l = C.sources(state.leadSources).filter(function (x) { return !x.hidden; }).map(function (x) { return x.name; }); if (cur && l.indexOf(cur) < 0) l.push(cur); return l; };
  root.gokuLeadSourceColor = function (name) { var c = C.sources(state.leadSources).find(function (x) { return low(x.name) === low(name); }); if (c && c.color) return c.color; var h = 0; String(name || '').split('').forEach(function (ch) { h = (h * 31 + ch.charCodeAt(0)) >>> 0; }); return PALETTE[h % PALETTE.length]; };
  root.gokuLeadSourceBars = function (bySrc, total) {
    var order = C.sources(state.leadSources).map(function (x) { return low(x.name); });
    var arr = Object.keys(bySrc || {}).map(function (k) { return [k, bySrc[k]]; }).sort(function (a, b) { return b[1] - a[1] || order.indexOf(low(a[0])) - order.indexOf(low(b[0])); });
    if (!arr.length) return '<p class="legend">Chưa có Lead.</p>';
    return arr.map(function (x) { var c = root.gokuLeadSourceColor(x[0]); return '<div class="barrow mp-srcbar"><label><i style="background:' + E(c) + '"></i>' + E(x[0] || 'Khác') + '</label><div class="bar"><span style="width:' + Math.min(100, 100 * x[1] / Math.max(1, total)) + '%;background:' + E(c) + '"></span></div><div class="number">' + x[1] + '</div></div>'; }).join('');
  };
  G.mktChannelList = function (cur) { var l = C.channels(state.mktChannels).filter(function (x) { return !x.hidden; }).map(function (x) { return x.name; }); (Array.isArray(cur) ? cur : cur ? [cur] : []).forEach(function (c) { if (c && l.indexOf(c) < 0) l.push(c); }); return l; };
  G.mktChannelColor = chanColor;

  // ---------- dữ liệu mẫu (chỉ bản demo hoặc máy chủ mới khởi tạo) ----------
  function ensureSeed() {
    if (state.mktMasterCfg || !(!server || G.serverEmpty) || !isAdmin()) return;
    var y = String(new Date().getFullYear()), A = 'Nguyễn Mai', B = 'Lê Hà', all = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], demo = !server;
    var rows = [
      ['Website', 'Kame: thiết kế lại website Kame, Landing Page cho từng dịch vụ\n- Thiết kế giao diện trang chủ\n- Dịch vụ chụp ảnh kiến trúc nội thất\n- Dịch vụ tour 360\n- Dịch vụ sản xuất phim dự án', '1', '10', 1, 'page/tuần', '', '', [1, 2, 3], {}, { 1: '3 page', 2: '1 page', 3: '1 page' }, A, '', 'Lên tuyến bài viết và đi link cho Account viết bài trỏ về từng landing page', 'Đã duyệt'],
      ['Website', 'Kame: viết bài website Kame theo kế hoạch nội dung định hướng SEO (1 ngày 2–3 bài viết)', '30', '60', '', '', '', '', all, {}, {}, A, 'Account', 'Account viết bài về nội dung đúng, những job đã shot', 'Đã duyệt'],
      ['Website', 'Goku: thiết kế lại website Goku cho chuẩn SEO', '0', '', '', '', '', '', [1, 2, 3], {}, {}, B, '', 'Hoàn thiện trong quý 1', 'Đã duyệt'],
      ['Website', 'Goku: viết nội dung cho website Goku (viết về các dự án đã triển khai, mỗi dự án 3–5 bài) 1 ngày 1 bài', '5', '30', '', '', '', '', [4, 5, 6, 7, 8, 9, 10, 11, 12], {}, {}, B, 'Minh, Account', '', 'Nháp'],
      ['Chụp ảnh KPI', 'Yêu cầu 1 tháng phải có 4 bộ ảnh KPI, chụp kiến trúc kết hợp với người để tăng tương tác', '0', '8', 8, 'bộ ảnh/tháng', '', 800000, [7, 8, 9, 10, 11, 12], { 7: 0 }, {}, B, '', 'Buộc giao cho Photo chụp bộ ảnh chất lượng', 'Cần sửa'],
      ['Facebook Ads', 'Chạy bài quảng cáo, lập hệ thống báo cáo MKT theo tháng', '0', '30', 4, 'bài/tháng', 800000, 24000000, all, {}, {}, B, '', 'Chạy quảng cáo 1,5tr/ngày', 'Đang chạy'],
      ['Google Ads', 'Chạy từ khoá key dịch vụ', '0', '30', '', '', '', '', [], {}, {}, B, '', '', 'Nháp'],
      ['Youtube', 'Họp team account + quay phim lên ý tưởng cho 1 video ngắn giới thiệu về dịch vụ Goku để chạy quảng cáo', '0', '30', 4, 'video/tháng', 750000, 3000000, all, {}, {}, A, 'Thành, Tuấn', 'Tập trung sản xuất nội dung, chạy view trên kênh', 'Đang chạy'],
      ['Kết nối sàn / CĐT', 'Tham dự các event, lên danh sách dự án, chủ đầu tư hàng tuần, họp phương án tiếp cận', '0', '2', 2, 'chương trình', 30000000, 60000000, [7], { 3: 40000000, 7: 0, 10: 30000000 }, {}, A, 'Minh, Thành', 'Triển khai chương trình đầu chân review cùng Review BĐS', 'Chờ duyệt'],
      ['In ấn / Quà tặng', 'In ấn tranh công ty', '', '100', 100, 'tranh', 150000, 15000000, [2], {}, {}, B, '', '', 'Nháp'],
      ['In ấn / Quà tặng', 'Túi quà tặng', '', '100', '', '', '', '', [], {}, {}, B, '', '', 'Nháp'],
      ['PR / Báo chí', 'Kết nối các nhà báo, cung cấp hình ảnh cho báo chí', '10', '30', '', '', '', 3000000, [7, 8, 9, 10, 11, 12], { 7: 2000000 }, {}, A, '', 'Quan hệ báo chí', 'Chờ duyệt'],
      ['LinkedIn', 'Đang triển khai, kết nối khá tốt với MKT các công ty, chủ đầu tư', '2', '30', '', '', '', 1600000, [7], {}, {}, A, 'Minh', 'Nâng cấp lên tài khoản Premium', 'Nháp']
    ];
    state.mktMasterCfg = { years: {}, seeded: true }; state.mktMasterCfg.years[y] = { mode: 'fixed', budget: 600000000, pct: 10, quarters: [], title: 'KẾ HOẠCH TRIỂN KHAI TRUYỀN THÔNG GOKU ' + y };
    state.mktMasterPlan = rows.map(function (r, i) {
      var st = demo ? r[14] : (r[14] === 'Chờ duyệt' ? 'Chờ duyệt' : 'Nháp');
      var it = { id: 'mm_s' + (i + 1), year: y, order: i + 1, channel: r[0], action: r[1], current: r[2], target: r[3], qty: r[4], qtyUnit: r[5], unitPrice: r[6], costMode: r[0] === 'Kết nối sàn / CĐT' || r[0] === 'In ấn / Quà tặng' || r[0] === 'LinkedIn' ? 'total' : 'month', months: r[8], monthCost: r[9], monthNote: r[10], monthActual: {}, owner: r[11], helpers: r[12], note: r[13], status: st, taskIds: [], planId: '', createdBy: A, createdAt: new Date().toISOString(), history: [] };
      if (r[7] !== '') it.cost = r[7];
      if (demo && C.LIVE.indexOf(st) >= 0) { it.reviewedBy = 'Trường Thắng'; it.reviewedAt = new Date().toISOString(); it.approvedMonths = C.monthPlan(it); it.approvedCost = it.approvedMonths.reduce(function (s, x) { return s + x; }, 0); var cm = new Date().getMonth(); if (st === 'Đang chạy') { for (var m = 1; m <= cm; m++) if (it.approvedMonths[m - 1]) it.monthActual[m] = Math.round(it.approvedMonths[m - 1] * (0.85 + ((m * 7 + i) % 5) * 0.06)); it.progress = Math.round(cm / 12 * 100); } }
      if (demo && st === 'Cần sửa') it.reviewNote = 'Bổ sung lịch chụp cụ thể từng tháng';
      return it;
    });
    setTimeout(save, 0);
  }

  // ---------- gắn vào Phòng Marketing ----------
  G.mktMaster = {
    canView: function () { return isMkt(); },
    render: function () { try { return page(); } catch (e) { console.error('[mkt-plan]', e); return '<div class="v41-card">Không dựng được kế hoạch tổng thể: ' + E(e.message) + '</div>'; } },
    pending: function () { return approver() ? items().filter(function (x) { return x.status === 'Chờ duyệt'; }).length : 0; },
    calc: C
  };
  G.mktTabs = G.mktTabs || [];
  G.mktTabs.push({ key: 'catalog', label: 'Nguồn Lead & kênh', canView: function () { return approver(); }, render: catalogTab });
})(typeof window !== 'undefined' ? window : null);
