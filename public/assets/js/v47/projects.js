/* Goku CRM V4.7 · Quản lý dự án dạng "base" (thay giao diện trang 'projects', dữ liệu giữ nguyên khoá projects / pmEpics / pmTasks)
   Thanh điều hướng con: Tổng quan · Dự án · Epic · Task · Sprint · Đội & nhân sự
   - Mỗi bảng: view lưu sẵn + view riêng, tìm, lọc, nhóm, sắp xếp, ẩn/hiện cột, sửa nhanh tại ô (đúng quyền), Kanban, Timeline tuần.
   - Sprint tuần tự sinh (Thứ 2–CN), trạng thái tự tính; Velocity / Commitment / Level Performance theo Sprint.
   - Quy tắc & quyền dùng chung với v38/projects.js (G.v38pm); máy chủ (server/pm.js checkPmWrite) kiểm tra lại mọi thay đổi. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server', U = G.user || {};
  var E = G.esc;
  var P = function () { return G.v38pm; };
  if (!P()) return;
  var Q = function (v) { return "'" + E(String(v == null ? '' : v).replace(/[\\']/g, '\\$&')) + "'"; };
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var num = function (v) { return Number(v) || 0; };
  var vnToday = function () { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); };
  var DAY = 864e5;
  var addDays = function (d, n) { return new Date(Date.parse(String(d).slice(0, 10) + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10); };
  var diffDays = function (a, b) { return Math.round((Date.parse(String(a).slice(0, 10) + 'T00:00:00Z') - Date.parse(String(b).slice(0, 10) + 'T00:00:00Z')) / DAY); };
  var isDay = function (v) { return /^\d{4}-\d{2}-\d{2}/.test(String(v || '')); };
  var d10 = function (v) { return isDay(v) ? String(v).slice(0, 10) : ''; };
  var fmtD = function (d) { return d10(d) ? d10(d).split('-').reverse().join('/') : ''; };
  var dm = function (d) { return String(d).slice(8, 10) + '/' + String(d).slice(5, 7); };
  var pc = function (v) { return v == null ? '—' : Math.round(v * 100) + '%'; };
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  var ENDED = ['Done', 'Canceled'];

  // ---------- Biểu tượng (nét đơn sắc, theo màu chữ) ----------
  var S = function (b, w) { return '<svg class="pm47-ic" viewBox="0 0 24 24" width="' + (w || 16) + '" height="' + (w || 16) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + b + '</svg>'; };
  var IC = {
    dash: S('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>'),
    project: S('<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>'),
    epic: S('<path d="M12 2l9 5-9 5-9-5z"/><path d="M3 12l9 5 9-5M3 17l9 5 9-5"/>'),
    task: S('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12l3 3 5-6"/>'),
    sprint: S('<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5"/>'),
    team: S('<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>'),
    search: S('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
    filter: S('<path d="M3 5h18l-7 8v6l-4 2v-8z"/>'),
    group: S('<path d="M3 6h18M3 12h12M3 18h6"/>'),
    sort: S('<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>'),
    cols: S('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>'),
    grid: S('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>'),
    kanban: S('<rect x="3" y="3" width="5" height="18" rx="1.5"/><rect x="10" y="3" width="5" height="12" rx="1.5"/><rect x="17" y="3" width="4" height="8" rx="1.5"/>'),
    gantt: S('<path d="M3 5h8M7 10h10M5 15h7M12 20h9"/>'),
    plus: S('<path d="M12 5v14M5 12h14"/>'),
    gear: S('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'),
    bell: S('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>'),
    link: S('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
    folder: S('<path d="M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    chev: S('<path d="M9 6l6 6-6 6"/>', 14),
    down: S('<path d="M6 9l6 6 6-6"/>', 14),
    close: S('<path d="M6 6l12 12M18 6L6 18"/>'),
    star: S('<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>'),
    clock: S('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    warn: S('<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
    img: S('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>'),
    chat: S('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
    open: S('<path d="M15 3h6v6M10 14L21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>', 14),
    save: S('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>')
  };

  // ---------- Dữ liệu từ máy chủ (sprint, nhân sự, team, cấu hình) ----------
  var X = { loaded: false, loading: false, sprints: [], people: [], teams: [], config: { reminders: { daysBefore: 1, time: '08:30', enabled: true }, sprints: { yearStart: { 2026: '2026-06-15' } } }, can: { admin: !server, people: !server }, levels: ['Intern', 'Junior', 'Middle', 'Senior', 'Lead', 'Expert', 'Manager', 'Director'], baseline: { Intern: 15, Junior: 25, Middle: 40, Senior: 55, Lead: 55, Expert: 70, Manager: 55, Director: 55 }, act: {}, today: vnToday() };
  function rerender() { if (typeof page !== 'undefined' && page === 'projects') (G.safeRender || render)(); }
  function load(force) {
    if (!server) { X.loaded = true; return; }
    if ((X.loaded && !force) || X.loading) return;
    X.loading = true;
    G.api('/api/pm47/meta').then(function (r) {
      X.loading = false;
      if (!r.ok || !r.data) return;
      ['sprints', 'people', 'teams', 'config', 'can', 'levels', 'baseline', 'today'].forEach(function (k) { if (r.data[k] !== undefined) X[k] = r.data[k]; });
      X.loaded = true; rerender();
    }).catch(function () { X.loading = false; });
  }
  // Sprint tuần (bản dự phòng khi chưa tải được máy chủ – cùng thuật toán server/pm.js weeklySprints)
  function weekly(year) {
    var ys = (X.config.sprints && X.config.sprints.yearStart || {})[year];
    var start = isDay(ys) && String(ys).slice(0, 4) === String(year) ? ys : year + '-01-01', last = year + '-12-31', out = [];
    for (var n = 1; start <= last && n <= 60; n++) {
      var dow = new Date(start + 'T00:00:00Z').getUTCDay(), end = addDays(start, dow === 0 ? 0 : 7 - dow); if (end > last) end = last;
      var no = String(n).padStart(2, '0');
      out.push({ id: 'W' + year + '-' + no, no: n, year: year, name: 'Sprint_' + no + '_' + year + ' (' + dm(start) + '–' + dm(end) + ')', start: start, end: end, weekly: true });
      start = addDays(end, 1);
    }
    return out;
  }
  function withStatus(list) {
    var t = vnToday(), next = false;
    list.slice().sort(function (a, b) { return String(a.start).localeCompare(String(b.start)); }).forEach(function (s) {
      if (s.end < t) s.status = 'Closed'; else if (s.start <= t) s.status = 'Active'; else if (!next) { s.status = 'Upcoming'; next = true; } else s.status = 'Future';
    });
    return list;
  }
  var _spr = null, _sprKey = '';
  function weeklyAll() {
    var key = vnToday() + JSON.stringify(X.config.sprints || {}) + (X.sprints || []).length;
    if (_spr && _sprKey === key) return _spr;
    var y = Number(vnToday().slice(0, 4));
    var list = X.sprints && X.sprints.length ? X.sprints.map(function (s) { return Object.assign({}, s); }) : weekly(y - 1).concat(weekly(y), weekly(y + 1));
    _sprKey = key; _spr = withStatus(list); return _spr;
  }
  // Sprint tạo tay từ bản V3.8 vẫn giữ nguyên (task cũ còn gắn)
  function legacySprints() { return (state.pmSprints || []).map(function (s) { return Object.assign({ legacy: true }, s); }); }
  function sprintsAll() { return weeklyAll().concat(legacySprints()); }
  var sprintById = function (id) { return id ? sprintsAll().find(function (s) { return String(s.id) === String(id); }) : null; };
  function sprintOfTask(t) {
    if (t.sprintId) return sprintById(t.sprintId);
    var d = d10(t.actualFinish || t.deadline);
    return d ? weeklyAll().find(function (s) { return s.start <= d && d <= s.end; }) || null : null;
  }
  var activeSprint = function () { return weeklyAll().find(function (s) { return s.status === 'Active'; }); };

  // ---------- Nhân sự (tài khoản thật) ----------
  function peopleList() {
    if (X.people && X.people.length) return X.people;
    return (G.users || []).filter(function (u) { return u.active !== false; }).map(function (u) { return { id: u.id, name: u.name, username: u.username, role: u.role, level: u.level || '', department: u.prodTeam || '', position: u.title || '', baseline: X.baseline[u.level] || 0 }; });
  }
  var names = function () { return peopleList().map(function (u) { return u.name; }); };
  var personByName = function (n) { return peopleList().find(function (u) { return low(u.name) === low(n) || low(u.username) === low(n) || String(u.id) === String(n); }); };
  function hue(s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; }
  function initials(n) { var p = String(n || '?').trim().split(/\s+/); return (p.length > 1 ? p[p.length - 2][0] + p[p.length - 1][0] : p[0].slice(0, 2)).toUpperCase(); }
  function av(n, only) {
    if (!n) return '<span class="pm47-muted">—</span>';
    var h = hue(n);
    return '<span class="pm47-person"><span class="pm47-av" style="background:hsl(' + h + ',62%,90%);color:hsl(' + h + ',48%,30%)" title="' + E(n) + '">' + E(initials(n)) + '</span>' + (only ? '' : '<span class="pm47-pname">' + E(n) + '</span>') + '</span>';
  }
  function avs(list) { list = (list || []).filter(Boolean); if (!list.length) return '<span class="pm47-muted">—</span>'; return '<span class="pm47-avs">' + list.slice(0, 4).map(function (n) { return av(n, true); }).join('') + (list.length > 4 ? '<span class="pm47-more">+' + (list.length - 4) + '</span>' : '') + '</span>' + (list.length === 1 ? ' <span class="pm47-pname">' + E(list[0]) + '</span>' : ''); }

  // ---------- Hiển thị chung ----------
  var COLORS = { gray: 'gray', blue: 'blue', purple: 'purple', gold: 'gold', green: 'green', red: 'red', orange: 'orange', teal: 'teal', pink: 'pink' };
  function chip(text, color, cls) { return text ? '<span class="pm47-chip c-' + (COLORS[color] || 'gray') + (cls ? ' ' + cls : '') + '">' + E(text) + '</span>' : '<span class="pm47-muted">—</span>'; }
  var stageChip = function (list, id) { var s = P().stageOf(list, id); return chip(s.label, s.color); };
  var PRI_C = { Low: 'gray', Medium: 'blue', High: 'orange', Urgent: 'red', 'Thấp': 'gray', 'Trung bình': 'blue', 'Cao': 'orange', 'Gấp': 'red' };
  var EPIC_C = { 'Not Started': 'gray', 'In Progress': 'blue', 'On Hold': 'gold', 'Completed': 'green', 'Dropped': 'red', 'Failed': 'pink' };
  var SPR_C = { Closed: 'gray', Active: 'blue', Upcoming: 'purple', Future: 'gold' };
  var LV_C = { Intern: 'gray', Junior: 'pink', Middle: 'teal', Senior: 'orange', Lead: 'gold', Expert: 'blue', Manager: 'purple', Director: 'red' };
  var TEAM_COLORS = ['blue', 'teal', 'orange', 'pink', 'purple', 'gold', 'green', 'red'];
  var teamColor = function (n) { var t = (X.teams || []).find(function (x) { return low(x.name) === low(n); }); return t && t.color ? t.color : TEAM_COLORS[hue(n) % TEAM_COLORS.length]; };
  function bar(r, cls, noVal) { var v = Math.max(0, Math.min(1, r || 0)), p = Math.round(v * 100); return '<span class="pm47-bar ' + (cls || '') + '" title="' + p + '%"><i style="width:' + p + '%"></i></span>' + (noVal ? '' : '<b class="pm47-barv">' + p + '%</b>'); }
  function link(u, label) { if (!u) return '<span class="pm47-muted">—</span>'; return /^https?:\/\//i.test(u) ? '<a class="pm47-link" href="' + E(u) + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">' + IC.link + E(label || shortUrl(u)) + '</a>' : '<span class="pm47-trunc" title="' + E(u) + '">' + E(u) + '</span>'; }
  function shortUrl(u) { try { var x = new URL(u); return x.hostname.replace(/^www\./, '') + (x.pathname.length > 1 ? x.pathname.slice(0, 14) + '…' : ''); } catch (e) { return String(u).slice(0, 24); } }
  function dateCell(d, due, done) {
    if (!d10(d)) return '<span class="pm47-muted">—</span>';
    var late = due && !done && d10(d) < vnToday(), soon = due && !done && !late && diffDays(d10(d), vnToday()) <= num(X.config.reminders && X.config.reminders.daysBefore || 1);
    return '<span class="' + (late ? 'pm47-late' : soon ? 'pm47-soon' : '') + '">' + fmtD(d) + '</span>';
  }

  // ---------- Chỉ mục & chỉ số (tính một lần mỗi lần vẽ) ----------
  var IX = null;
  function index() {
    P().ensure();
    var pById = new Map(), eById = new Map(), tByP = new Map(), tByE = new Map(), kids = new Map();
    state.projects.forEach(function (p) { pById.set(String(p.id), p); tByP.set(String(p.id), []); });
    state.pmEpics.forEach(function (e) { eById.set(String(e.id), e); tByE.set(String(e.id), []); });
    state.pmTasks.forEach(function (t) {
      var pid = String(t.projectId || (eById.get(String(t.epicId)) || {}).projectId || '');
      if (tByP.has(pid)) tByP.get(pid).push(t);
      if (t.epicId && tByE.has(String(t.epicId))) tByE.get(String(t.epicId)).push(t);
      if (t.parentId) { var k = String(t.parentId); if (!kids.has(k)) kids.set(k, []); kids.get(k).push(t); }
    });
    IX = { pById: pById, eById: eById, tByP: tByP, tByE: tByE, kids: kids, st: new Map() };
    return IX;
  }
  var projectOfTask = function (t) { return IX.pById.get(String(t.projectId || (IX.eById.get(String(t.epicId)) || {}).projectId || '')); };
  function stats(tasks) {
    var all = tasks.filter(function (t) { return t.status !== 'Canceled'; }), work = all.filter(function (t) { return t.tag !== 'User Story'; });
    var src = work.length ? work : all;
    var done = src.filter(function (t) { return t.status === 'Done'; });
    var total = src.reduce(function (s, t) { return s + num(t.point); }, 0), vel = done.reduce(function (s, t) { return s + num(t.point); }, 0);
    return { count: src.length, done: done.length, total: total, velocity: vel, progress: total ? vel / total : (src.length ? done.length / src.length : 0), overdue: all.filter(function (t) { return t.status !== 'Done' && d10(t.deadline) && d10(t.deadline) < vnToday(); }).length };
  }
  function pStats(p) { var k = 'p' + p.id; if (!IX.st.has(k)) IX.st.set(k, stats(IX.tByP.get(String(p.id)) || [])); return IX.st.get(k); }
  function eStats(e) { var k = 'e' + e.id; if (!IX.st.has(k)) IX.st.set(k, stats(IX.tByE.get(String(e.id)) || [])); return IX.st.get(k); }
  var isMe = function (v) { return P().isMe(v); };
  var mineP = function (p) { return isMe(p.pm) || isMe(p.productionLead) || (p.members || []).some(isMe); };
  var lateP = function (p) { return ENDED.indexOf(p.stage) < 0 && d10(p.deadline) && d10(p.deadline) < vnToday(); };
  var lateT = function (t) { return ENDED.indexOf(t.status) < 0 && d10(t.deadline) && d10(t.deadline) < vnToday(); };
  var CAT_VN = function (c) { return P().CAT_VN[c] || c; };
  var isClient = function (p) { return p && p.category === 'Client'; };

  // ---------- Quyền sửa tại ô (giao diện; máy chủ kiểm tra lại) ----------
  function canEditCell(kind, r, k) {
    if (kind === 'projects') return P().canManage(r);
    if (kind === 'epics') return P().canManage(IX.pById.get(String(r.projectId)));
    if (kind === 'tasks') { var p = projectOfTask(r); if (P().canManage(p)) return true; return isMe(r.assignee) && P().M.STAFF_TASK_FIELDS.indexOf(k) >= 0; }
    if (kind === 'people' || kind === 'teams') return !!X.can.people;
    return false;
  }

  // ---------- Trạng thái xem (lưu theo từng người trên trình duyệt này) ----------
  var LS = 'pm47-view-' + (U.id || 'demo');
  var V = { tab: 'dash', t: {}, custom: {}, pop: '', dtab: 'overview', sprintSel: '', peopleTab: 'emp', sprintYear: Number(vnToday().slice(0, 4)), ganttFrom: '', limit: {} };
  try { var saved = JSON.parse(localStorage.getItem(LS) || 'null'); if (saved && typeof saved === 'object') { Object.assign(V, saved); V.pop = ''; } } catch (e) {}
  function persist() { try { localStorage.setItem(LS, JSON.stringify({ tab: V.tab, t: V.t, custom: V.custom, peopleTab: V.peopleTab, sprintYear: V.sprintYear })); } catch (e) {} }
  function TV(tab) { tab = tab || V.tab; if (!V.t[tab]) V.t[tab] = { view: 'all', q: '', filters: {}, group: DEFAULT_GROUP[tab] || '', sort: { k: '', d: 1 }, hidden: {}, layout: 'grid', collapsed: {} }; var t = V.t[tab]; t.filters = t.filters || {}; t.hidden = t.hidden || {}; t.collapsed = t.collapsed || {}; t.sort = t.sort || { k: '', d: 1 }; return t; }
  var DEFAULT_GROUP = { projects: '', epics: 'project', tasks: 'project', people: 'department', teams: '' };

  // ================= ĐỊNH NGHĨA BẢNG =================
  var M = function () { return P().M; };
  var projOpts = function () { return state.projects.filter(function (p) { return P().canManage(p) || P().isMember(p); }).map(function (p) { return [p.id, (p.code ? p.code + ' · ' : '') + p.name]; }); };
  var sprintOpts = function (cur) { var t = vnToday(); return sprintsAll().filter(function (s) { return String(s.id) === String(cur) || (s.status !== 'Closed' && diffDays(s.start, t) < 120) || (s.legacy && s.status !== 'Closed'); }).map(function (s) { return [s.id, s.name + (s.status === 'Active' ? ' · đang chạy' : '')]; }); };
  var COLS = {
    projects: [
      { k: 'name', m: 1, l: 'Dự án', w: 280, fix: true, v: function (p) { return p.name || ''; }, h: function (p) { return '<div class="pm47-namecell"><b>' + E(p.name || 'Dự án') + '</b><small>' + E([p.code, p.customer].filter(Boolean).join(' · ')) + '</small></div>'; }, e: 'text' },
      { k: 'progress', m: 1, l: 'Progress', w: 140, v: function (p) { return pStats(p).progress; }, h: function (p) { var s = pStats(p); return bar(s.progress, lateP(p) ? 'late' : '') + '<small class="pm47-sub">' + s.done + '/' + s.count + ' task</small>'; }, num: true },
      { k: 'stage', m: 1, l: 'Tình trạng', w: 140, v: function (p) { return p.stage; }, label: function (v) { return P().stageOf(M().PROJECT_STAGES, v).label; }, h: function (p) { return stageChip(M().PROJECT_STAGES, p.stage); }, e: 'select', opts: function () { return M().PROJECT_STAGES.map(function (s) { return [s.id, s.label]; }); }, f: true, g: true },
      { k: 'services', l: 'Dịch vụ', w: 160, v: function (p) { return (p.services || []).join(', '); }, h: function (p) { return (p.services || []).length ? (p.services || []).slice(0, 3).map(function (x) { return chip(x, TEAM_COLORS[hue(x) % 8], 'sm'); }).join('') + ((p.services || []).length > 3 ? '<span class="pm47-more">+' + (p.services.length - 3) + '</span>' : '') : '<span class="pm47-muted">—</span>'; }, f: 'multi', g: true, multi: function (p) { return p.services || []; } },
      { k: 'category', m: 1, l: 'Phân loại', w: 120, v: function (p) { return p.category || ''; }, label: CAT_VN, h: function (p) { return chip(CAT_VN(p.category || ''), isClient(p) ? 'blue' : 'teal', 'sm'); }, e: 'select', opts: function () { return M().CATEGORIES.map(function (c) { return [c, CAT_VN(c)]; }); }, f: true, g: true },
      { k: 'priority', m: 1, l: 'Priority', w: 100, v: function (p) { return p.priority || ''; }, label: function (v) { return P().PRI_VN[v] || v; }, h: function (p) { return chip(p.priority ? (P().PRI_VN[p.priority] || p.priority) : '', PRI_C[p.priority]); }, e: 'select', opts: function () { return M().PRIORITIES.map(function (c) { return [c, P().PRI_VN[c] || c]; }); }, f: true, g: true },
      { k: 'pm', m: 1, l: 'PM', w: 170, v: function (p) { return p.pm || ''; }, h: function (p) { return av(p.pm); }, e: 'user', f: true, g: true },
      { k: 'productionLead', l: 'Lead sản xuất', w: 170, v: function (p) { return p.productionLead || ''; }, h: function (p) { return av(p.productionLead); }, e: 'user', f: true, g: true },
      { k: 'members', l: 'Nhân sự tham gia', w: 150, v: function (p) { return (p.members || []).join(', '); }, h: function (p) { return avs(p.members); }, f: 'multi', multi: function (p) { return p.members || []; } },
      { k: 'groupChat', l: 'Group', w: 130, v: function (p) { return p.groupChat || ''; }, h: function (p) { return link(p.groupChat, 'Nhóm chat'); }, e: 'text', hide: true },
      { k: 'drive', l: 'Drive', w: 150, v: function (p) { return p.drive || ''; }, h: function (p) { return link(p.drive); }, e: 'text' },
      { k: 'brief', l: 'Link Brief', w: 150, v: function (p) { return p.brief || ''; }, h: function (p) { return link(p.brief); }, e: 'text', noBrief: true },
      { k: 'closedDate', l: 'Ngày chốt', w: 110, v: function (p) { return d10(p.closedDate); }, h: function (p) { return dateCell(p.closedDate); }, e: 'date' },
      { k: 'actualStart', l: 'Actual Start', w: 110, v: function (p) { return d10(p.actualStart); }, h: function (p) { return dateCell(p.actualStart); }, e: 'date' },
      { k: 'deadline', m: 1, l: 'Deadline', w: 110, v: function (p) { return d10(p.deadline); }, h: function (p) { return dateCell(p.deadline, true, ENDED.indexOf(p.stage) >= 0); }, e: 'date' },
      { k: 'actualFinish', l: 'Actual Finish', w: 115, v: function (p) { return d10(p.actualFinish); }, h: function (p) { return dateCell(p.actualFinish); }, e: 'date' },
      { k: 'deliverables', l: 'Sản phẩm bàn giao', w: 200, v: function (p) { return p.deliverables || ''; }, h: function (p) { return p.deliverables ? (/^https?:/.test(p.deliverables) ? link(p.deliverables) : '<span class="pm47-trunc" title="' + E(p.deliverables) + '">' + E(p.deliverables) + '</span>') : '<span class="pm47-muted">—</span>'; }, e: 'text' },
      { k: 'points', l: 'Velocity / Point', w: 120, v: function (p) { return pStats(p).velocity; }, h: function (p) { var s = pStats(p); return '<b>' + s.velocity + '</b><span class="pm47-muted"> / ' + s.total + '</span>'; }, num: true, hide: true },
      { k: 'customer', l: 'Khách hàng', w: 160, v: function (p) { return p.customer || ''; }, h: function (p) { return E(p.customer || '—'); }, e: 'text', f: true, g: true, hide: true }
    ],
    epics: [
      { k: 'name', m: 1, l: 'Epic', w: 280, fix: true, v: function (e) { return e.name || ''; }, h: function (e) { return '<div class="pm47-namecell"><b>' + E(e.name || 'Epic') + '</b></div>'; }, e: 'text' },
      { k: 'milestone', l: 'Milestone', w: 200, v: function (e) { return e.milestone || ''; }, h: function (e) { return e.milestone ? '<span class="pm47-trunc" title="' + E(e.milestone) + '">' + E(e.milestone) + '</span>' : '<span class="pm47-muted">—</span>'; }, e: 'text' },
      { k: 'progress', m: 1, l: 'Progress', w: 130, v: function (e) { return eStats(e).progress; }, h: function (e) { return bar(eStats(e).progress); }, num: true },
      { k: 'project', m: 1, l: 'Project', w: 200, v: function (e) { var p = IX.pById.get(String(e.projectId)); return p ? p.name : ''; }, h: function (e) { var p = IX.pById.get(String(e.projectId)); return p ? '<span class="pm47-ref" onclick="event.stopPropagation();pm47OpenProject(' + Q(p.id) + ')">' + E(p.name) + '</span>' : '—'; }, f: true, g: true },
      { k: 'status', m: 1, l: 'Status', w: 120, v: function (e) { return e.status || 'Not Started'; }, label: function (v) { return P().EPIC_VN[v] || v; }, h: function (e) { return chip(P().EPIC_VN[e.status || 'Not Started'] || e.status, EPIC_C[e.status || 'Not Started']); }, e: 'select', opts: function () { return M().EPIC_STATUS.map(function (s) { return [s, P().EPIC_VN[s] || s]; }); }, f: true, g: true },
      { k: 'begin', l: 'Begin Date', w: 110, v: function (e) { return d10(e.begin); }, h: function (e) { return dateCell(e.begin); }, e: 'date' },
      { k: 'deadline', m: 1, l: 'Deadline', w: 110, v: function (e) { return d10(e.deadline); }, h: function (e) { return dateCell(e.deadline, true, ['Completed', 'Dropped', 'Failed'].indexOf(e.status) >= 0); }, e: 'date' },
      { k: 'actualFinish', l: 'Actual Finish', w: 115, v: function (e) { return d10(e.actualFinish); }, h: function (e) { return dateCell(e.actualFinish); }, e: 'date' },
      { k: 'total', m: 1, l: 'Total Point', w: 100, v: function (e) { return eStats(e).total; }, h: function (e) { return '<b>' + eStats(e).total + '</b>'; }, num: true },
      { k: 'velocity', m: 1, l: 'Velocity', w: 90, v: function (e) { return eStats(e).velocity; }, h: function (e) { return String(eStats(e).velocity); }, num: true },
      { k: 'pm', l: 'PM', w: 170, v: function (e) { return (IX.pById.get(String(e.projectId)) || {}).pm || ''; }, h: function (e) { return av((IX.pById.get(String(e.projectId)) || {}).pm); }, f: true, g: true },
      { k: 'tasks', l: 'All_Task', w: 200, v: function (e) { return (IX.tByE.get(String(e.id)) || []).length; }, h: function (e) { var l = IX.tByE.get(String(e.id)) || [], us = l.filter(function (t) { return t.tag === 'User Story'; }); var show = (us.length ? us : l).slice(0, 2); return show.length ? show.map(function (t) { return '<span class="pm47-tok" onclick="event.stopPropagation();v38OpenTask(' + Q(t.id) + ')">' + (t.tag === 'User Story' ? '[US] ' : '') + E(String(t.task || '').slice(0, 22)) + '</span>'; }).join('') + (l.length > 2 ? '<span class="pm47-more">+' + (l.length - 2) + '</span>' : '') : '<span class="pm47-muted">—</span>'; }, num: true },
      { k: 'code', l: 'Mã dự án', w: 110, v: function (e) { return (IX.pById.get(String(e.projectId)) || {}).code || ''; }, h: function (e) { return E((IX.pById.get(String(e.projectId)) || {}).code || '—'); } },
      { k: 'sprint', l: 'Sprint', w: 200, v: function (e) { return epicSprints(e).map(function (s) { return s.name; }).join(', '); }, h: function (e) { var l = epicSprints(e); return l.length ? l.slice(0, 2).map(function (s) { return '<span class="pm47-tok">' + E(s.name.replace(/ \(.*/, '')) + '</span>'; }).join('') + (l.length > 2 ? '<span class="pm47-more">+' + (l.length - 2) + '</span>' : '') : '<span class="pm47-muted">—</span>'; } },
      { k: 'estPoints', l: 'Điểm dự kiến', w: 110, v: function (e) { return num(e.estPoints); }, h: function (e) { return e.estPoints ? String(e.estPoints) : '<span class="pm47-muted">—</span>'; }, e: 'num', num: true, hide: true }
    ],
    tasks: [
      { k: 'task', m: 1, l: 'Task', w: 300, fix: true, v: function (t) { return t.task || ''; }, h: function (t, row) { var kids = IX.kids.get(String(t.id)) || []; return '<div class="pm47-namecell pm47-tree" style="--d:' + (row && row.depth || 0) + '">' + (t.tag === 'User Story' ? '<button class="pm47-twist' + (row && row.closed ? '' : ' open') + '" onclick="event.stopPropagation();pm47Toggle(' + Q('us:' + t.id) + ')">' + IC.chev + '</button>' : '<span class="pm47-twist-sp"></span>') + '<span class="pm47-tname">' + (t.tag === 'User Story' ? '<span class="pm47-us">US</span>' : '') + E(t.task || 'Task') + '</span>' + (kids.length ? '<small class="pm47-kids">↳ ' + kids.length + '</small>' : '') + '</div>'; }, e: 'text' },
      { k: 'number', l: 'Number', w: 90, v: function (t) { return num(String(t.code || '').replace(/\D/g, '')); }, h: function (t) { return E(String(t.code || '').replace(/\D/g, '') || '—'); }, num: true },
      { k: 'description', l: 'Description', w: 200, v: function (t) { return t.description || ''; }, h: function (t) { return t.description ? '<span class="pm47-trunc" title="' + E(t.description) + '">' + E(t.description) + '</span>' : '<span class="pm47-muted">—</span>'; }, e: 'text', hide: true },
      { k: 'project', m: 1, l: 'Project', w: 190, v: function (t) { var p = projectOfTask(t); return p ? p.name : ''; }, h: function (t) { var p = projectOfTask(t); return p ? '<span class="pm47-ref" onclick="event.stopPropagation();pm47OpenProject(' + Q(p.id) + ')">' + E(p.name) + '</span>' : '—'; }, f: true, g: true },
      { k: 'epic', l: 'Epic', w: 170, v: function (t) { return (IX.eById.get(String(t.epicId)) || {}).name || ''; }, h: function (t) { var e = IX.eById.get(String(t.epicId)); return e ? '<span class="pm47-trunc">' + E(e.name) + '</span>' : '<span class="pm47-muted">—</span>'; }, f: true, g: true, hide: true },
      { k: 'status', m: 1, l: 'Status', w: 120, v: function (t) { return t.status || 'Backlog'; }, label: function (v) { return P().stageOf(M().TASK_STAGES, v).label; }, h: function (t) { return stageChip(M().TASK_STAGES, t.status || 'Backlog'); }, e: 'select', opts: function () { return M().TASK_STAGES.map(function (s) { return [s.id, s.label]; }); }, f: true, g: true },
      { k: 'assignee', m: 1, l: 'Người thực hiện', w: 170, v: function (t) { return t.assignee || ''; }, h: function (t) { return av(t.assignee); }, e: 'user', f: true, g: true },
      { k: 'point', m: 1, l: 'Point', w: 70, v: function (t) { return num(t.point); }, h: function (t) { return t.point !== '' && t.point != null ? '<b>' + num(t.point) + '</b>' : '<span class="pm47-muted">—</span>'; }, e: 'num', num: true },
      { k: 'sprint', m: 1, l: 'Sprint', w: 190, v: function (t) { var s = sprintOfTask(t); return s ? s.name : ''; }, h: function (t) { var s = sprintOfTask(t); return s ? '<span class="pm47-tok' + (t.sprintId ? '' : ' auto') + '" title="' + (t.sprintId ? '' : 'Tự xếp theo deadline') + '">' + E(s.name.replace(/ \(.*/, '')) + '</span>' : '<span class="pm47-muted">—</span>'; }, e: 'sprint', ek: 'sprintId', f: true, g: true },
      { k: 'priority', l: 'Ưu tiên', w: 100, v: function (t) { return t.priority || ''; }, h: function (t) { return chip(t.priority, PRI_C[t.priority], 'sm'); }, e: 'select', opts: function () { return M().TASK_PRIORITIES.map(function (x) { return [x, x]; }); }, f: true, g: true, hide: true },
      { k: 'tag', l: 'Loại', w: 100, v: function (t) { return t.tag || ''; }, h: function (t) { return chip(t.tag, t.tag === 'User Story' ? 'purple' : t.tag === 'Bug' ? 'red' : 'gray', 'sm'); }, e: 'select', opts: function () { return M().TAGS.map(function (x) { return [x, x]; }); }, f: true, g: true, hide: true },
      { k: 'actualStart', l: 'Actual Start', w: 110, v: function (t) { return d10(t.actualStart); }, h: function (t) { return dateCell(t.actualStart); }, e: 'date' },
      { k: 'deadline', m: 1, l: 'Deadline', w: 110, v: function (t) { return d10(t.deadline); }, h: function (t) { return dateCell(t.deadline, true, ENDED.indexOf(t.status) >= 0); }, e: 'date' },
      { k: 'actualFinish', l: 'Actual Finish', w: 115, v: function (t) { return d10(t.actualFinish); }, h: function (t) { return dateCell(t.actualFinish); }, e: 'date' },
      { k: 'result', l: 'Result', w: 180, v: function (t) { return t.resultLink || t.result || ''; }, h: function (t) { return t.resultLink ? link(t.resultLink) : t.result ? (/^https?:/.test(t.result) ? link(t.result) : '<span class="pm47-trunc" title="' + E(t.result) + '">' + E(t.result) + '</span>') : '<span class="pm47-muted">—</span>'; }, e: 'text', ek: 'resultLink' },
      { k: 'code', l: 'Task ID', w: 100, v: function (t) { return t.code || ''; }, h: function (t) { return E(t.code || '—'); } },
      { k: 'parent', l: 'US (cha)', w: 170, v: function (t) { var x = state.pmTasks.find(function (y) { return String(y.id) === String(t.parentId); }); return x ? x.task : ''; }, h: function (t) { if (!t.parentId) return '<span class="pm47-muted">—</span>'; var x = state.pmTasks.find(function (y) { return String(y.id) === String(t.parentId); }); return x ? '<span class="pm47-tok">[US] ' + E(String(x.task).slice(0, 22)) + '</span>' : '—'; }, e: 'parent', ek: 'parentId' },
      { k: 'pstage', l: 'Tình trạng dự án', w: 130, v: function (t) { return (projectOfTask(t) || {}).stage || ''; }, label: function (v) { return P().stageOf(M().PROJECT_STAGES, v).label; }, h: function (t) { var p = projectOfTask(t); return p ? stageChip(M().PROJECT_STAGES, p.stage) : '—'; }, f: true, g: true, hide: true },
      { k: 'pcat', l: 'Phân loại', w: 110, v: function (t) { var p = projectOfTask(t); return p ? (isClient(p) ? 'Client' : 'Internal') : ''; }, h: function (t) { var p = projectOfTask(t); return p ? chip(isClient(p) ? 'Client' : 'Internal', isClient(p) ? 'blue' : 'teal', 'sm') : '—'; }, f: true, g: true },
      { k: 'images', l: 'Result Attachment', w: 150, v: function (t) { return (t.resultImages || []).length; }, h: function (t) { var l = (t.resultImages || []).filter(function (u) { return /^https?:\/\//i.test(u); }); return l.length ? '<span class="pm47-thumbs">' + l.slice(0, 3).map(function (u) { return '<img src="' + E(u) + '" alt="" loading="lazy" referrerpolicy="no-referrer">'; }).join('') + (l.length > 3 ? '<span class="pm47-more">+' + (l.length - 3) + '</span>' : '') + '</span>' : '<span class="pm47-muted">—</span>'; }, num: true, hide: true },
      { k: 'team', l: 'Phòng ban', w: 130, v: function (t) { return (t.team || []).join(', '); }, h: function (t) { return (t.team || []).length ? t.team.slice(0, 2).map(function (x) { return chip(x, teamColor(x), 'sm'); }).join('') : '<span class="pm47-muted">—</span>'; }, f: 'multi', g: true, multi: function (t) { return t.team || []; } }
    ]
  };
  function epicSprints(e) { var m = {}; (IX.tByE.get(String(e.id)) || []).forEach(function (t) { var s = sprintOfTask(t); if (s) m[s.id] = s; }); return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return String(b.start).localeCompare(String(a.start)); }); }

  // view lưu sẵn
  var VIEWS = {
    projects: [['all', 'Tất cả'], ['client', 'Client'], ['internal', 'Internal'], ['running', 'Đang chạy'], ['pending', 'Pending'], ['mine', 'Của tôi'], ['late', 'Quá hạn'], ['done', 'Đã xong']],
    epics: [['all', 'Tất cả'], ['internal', 'Internal'], ['running', 'In Progress'], ['upcoming', 'Upcoming'], ['mine', 'PM là tôi']],
    tasks: [['all', 'Tất cả'], ['active', 'Active Sprint'], ['backlog', 'Backlog'], ['us', 'Sprint US'], ['mine', 'Của tôi'], ['late', 'Quá hạn'], ['client', 'Client'], ['internal', 'Internal']]
  };
  function viewFilter(tab, view) {
    var A = activeSprint();
    if (tab === 'projects') return function (p) {
      if (view === 'client') return isClient(p); if (view === 'internal') return !isClient(p);
      if (view === 'running') return p.stage === 'In Progress'; if (view === 'pending') return p.stage === 'Pending' || p.stage === 'UAT';
      if (view === 'mine') return mineP(p); if (view === 'late') return lateP(p); if (view === 'done') return ENDED.indexOf(p.stage) >= 0; return true;
    };
    if (tab === 'epics') return function (e) {
      var p = IX.pById.get(String(e.projectId));
      if (view === 'internal') return !isClient(p); if (view === 'running') return e.status === 'In Progress'; if (view === 'upcoming') return !e.status || e.status === 'Not Started';
      if (view === 'mine') return p && (isMe(p.pm) || isMe(p.productionLead)); return true;
    };
    if (tab === 'tasks') return function (t) {
      var p = projectOfTask(t);
      if (view === 'active') { var s = sprintOfTask(t); return !!A && !!s && s.id === A.id; }
      if (view === 'backlog') return (t.status || 'Backlog') === 'Backlog' || (!t.sprintId && ENDED.indexOf(t.status) < 0);
      if (view === 'us') return t.tag === 'User Story' || !!t.parentId;
      if (view === 'mine') return isMe(t.assignee); if (view === 'late') return lateT(t);
      if (view === 'client') return isClient(p); if (view === 'internal') return p && !isClient(p); return true;
    };
    return function () { return true; };
  }
  function rowsOf(tab) { return tab === 'projects' ? state.projects : tab === 'epics' ? state.pmEpics : state.pmTasks; }
  function colsOf(tab) { var hb = P().hideBrief && P().hideBrief(); return (COLS[tab] || []).filter(function (c) { return !(hb && c.noBrief); }); } // V5.1: sản xuất không thấy cột Brief
  function colVal(c, r) { try { return c.v(r); } catch (e) { return ''; } }
  function filtered(tab) {
    var tv = TV(tab), cols = colsOf(tab), q = low(tv.q), vf = viewFilter(tab, tv.view);
    var custom = (V.custom[tab] || []).find(function (c) { return c.id === tv.view; });
    if (custom) vf = viewFilter(tab, custom.base || 'all');
    var list = rowsOf(tab).filter(function (r) {
      if (r._new) return false;
      if (!vf(r)) return false;
      for (var k in tv.filters) {
        var want = tv.filters[k]; if (want === '' || want == null) continue;
        var c = cols.find(function (x) { return x.k === k; }); if (!c) continue;
        if (c.multi) { if (want === '__me') { if (!c.multi(r).some(isMe)) return false; } else if (c.multi(r).indexOf(want) < 0) return false; continue; }
        var v = String(colVal(c, r) || '');
        if (want === '__me') { if (!isMe(v)) return false; } else if (want === '__empty') { if (v) return false; } else if (v !== want) return false;
      }
      if (q) { var hay = cols.map(function (c) { return colVal(c, r); }).join(' ') + ' ' + (r.code || ''); if (low(hay).indexOf(q) < 0) return false; }
      return true;
    });
    if (tv.sort.k) { var c = cols.find(function (x) { return x.k === tv.sort.k; }); if (c) list.sort(function (a, b) { var x = colVal(c, a), y = colVal(c, b); if (x === y) return 0; if (x === '' || x == null) return 1; if (y === '' || y == null) return -1; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'vi')) * tv.sort.d; }); }
    else if (tab === 'tasks') list.sort(function (a, b) { return num(String(a.code || '').replace(/\D/g, '')) - num(String(b.code || '').replace(/\D/g, '')); });
    else if (tab === 'projects') list.sort(function (a, b) { return (ENDED.indexOf(a.stage) >= 0) - (ENDED.indexOf(b.stage) >= 0) || String(d10(a.deadline) || '9').localeCompare(String(d10(b.deadline) || '9')); });
    return list;
  }

  // ================= LƯỚI DỮ LIỆU (bảng base) =================
  function treeRows(list, tab, tv) {
    if (tab !== 'tasks') return list.map(function (r) { return { r: r, depth: 0 }; });
    var inSet = new Set(list.map(function (t) { return String(t.id); })), out = [];
    var kidsIn = function (id) { return (IX.kids.get(String(id)) || []).filter(function (k) { return inSet.has(String(k.id)); }); };
    list.forEach(function (t) {
      if (t.parentId && inSet.has(String(t.parentId))) return;
      var closed = !!tv.collapsed['us:' + t.id];
      out.push({ r: t, depth: 0, closed: closed });
      if (!closed) kidsIn(t.id).forEach(function (k) { out.push({ r: k, depth: 1 }); });
    });
    return out;
  }
  function groupsOf(list, tab, tv) {
    var c = colsOf(tab).find(function (x) { return x.k === tv.group; });
    if (!c) return [{ key: '', label: '', rows: list }];
    var m = new Map();
    list.forEach(function (r) {
      var keys = c.multi ? (c.multi(r).length ? c.multi(r) : ['']) : [String(colVal(c, r) || '')];
      keys.forEach(function (k) { if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    });
    var order = c.opts ? c.opts().map(function (o) { return o[0]; }) : null;
    return Array.from(m.keys()).sort(function (a, b) { if (order) return order.indexOf(a) - order.indexOf(b); if (!a) return 1; if (!b) return -1; return a.localeCompare(b, 'vi'); })
      .map(function (k) { return { key: k, label: k ? (c.label ? c.label(k) : k) : '(Trống)', rows: m.get(k), col: c }; });
  }
  var OPEN = { projects: 'pm47OpenProject', epics: 'pm47OpenEpic', tasks: 'v38OpenTask' };
  function gridHtml(tab, list) {
    var tv = TV(tab), cols = colsOf(tab).filter(function (c) { return !(c.k in tv.hidden ? tv.hidden[c.k] : c.hide); });
    var groups = groupsOf(list, tab, tv), lim = V.limit[tab] || 200, shown = 0;
    var head = '<thead><tr><th class="pm47-rn">#</th>' + cols.map(function (c) { var on = tv.sort.k === c.k; return '<th style="min-width:' + c.w + 'px" class="' + (c.fix ? 'pm47-fix ' : '') + (c.num ? 'r ' : '') + '" onclick="pm47Sort(' + Q(c.k) + ')" data-l="' + E(c.l) + '">' + E(c.l) + (on ? ' <span class="pm47-sdir">' + (tv.sort.d > 0 ? '▲' : '▼') + '</span>' : '') + '</th>'; }).join('') + '</tr></thead>';
    var body = '';
    groups.forEach(function (g) {
      var closed = g.key !== '' || g.col ? !!tv.collapsed['g:' + g.key] : false;
      if (g.col) {
        var st = tab === 'tasks' ? stats(g.rows) : null;
        body += '<tr class="pm47-grow" onclick="pm47Toggle(' + Q('g:' + g.key) + ')"><td colspan="' + (cols.length + 1) + '"><span class="pm47-gtw' + (closed ? '' : ' open') + '">' + IC.chev + '</span><b>' + E(g.label) + '</b> <span class="pm47-gcount">' + g.rows.length + ' bản ghi</span>' + (st ? '<span class="pm47-gstat">' + st.velocity + '/' + st.total + ' điểm · ' + bar(st.progress) + '</span>' : '') + '</td></tr>';
      }
      if (closed) return;
      treeRows(g.rows, tab, tv).forEach(function (row) {
        if (shown >= lim) return; shown++;
        var r = row.r, late = tab === 'tasks' ? lateT(r) : tab === 'projects' ? lateP(r) : false;
        body += '<tr class="pm47-row' + (row.depth ? ' child' : '') + (late ? ' is-late' : '') + '" onclick="pm47RowClick(event,' + Q(tab) + ',' + Q(r.id) + ')"><td class="pm47-rn">' + shown + '</td>' +
          cols.map(function (c) { var cls = [], ed = c.e && canEditCell(tab, r, c.ek || c.k); if (c.fix) cls.push('pm47-fix'); if (c.num) cls.push('r'); if (ed) cls.push('pm47-ed'); if (!c.m) cls.push('mx'); return '<td data-l="' + E(c.l) + '"' + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + (ed ? ' data-ed="' + E(tab + '|' + r.id + '|' + c.k) + '"' : '') + '>' + c.h(r, row) + '</td>'; }).join('') + '</tr>';
      });
    });
    var total = list.length;
    if (!total) body = '<tr><td colspan="' + (cols.length + 1) + '" class="pm47-empty">' + emptyText(tab) + '</td></tr>';
    return '<div class="pm47-gridwrap" data-tab="' + E(tab) + '"><table class="pm47-grid">' + head + '<tbody>' + body + '</tbody></table></div>' +
      '<div class="pm47-foot"><span>' + total + ' bản ghi' + (shown < countVisible(groups, tab, tv) ? ' · đang hiện ' + shown : '') + '</span>' + (shown >= lim && total > lim ? '<button class="ghost sm" onclick="pm47More(' + Q(tab) + ')">Xem thêm 200</button>' : '') + '</div>';
  }
  function countVisible(groups, tab, tv) { var n = 0; groups.forEach(function (g) { if (g.col && tv.collapsed['g:' + g.key]) return; n += treeRows(g.rows, tab, tv).length; }); return n; }
  function emptyText(tab) { return tab === 'projects' ? 'Chưa có dự án phù hợp. Dự án tự tạo khi Cơ hội chuyển "Chốt", hoặc quản lý bấm "＋ Dự án".' : tab === 'epics' ? 'Chưa có Epic phù hợp. Mở một dự án để chia Epic / Milestone.' : 'Chưa có task phù hợp với bộ lọc.'; }

  // ---------- Kanban ----------
  function kanbanHtml(tab, list) {
    var cols = tab === 'projects' ? M().PROJECT_STAGES.map(function (s) { return { id: s.id, label: s.label, color: s.color }; }) : tab === 'epics' ? M().EPIC_STATUS.map(function (s) { return { id: s, label: P().EPIC_VN[s] || s, color: EPIC_C[s] }; }) : M().TASK_STAGES.map(function (s) { return { id: s.id, label: s.label, color: s.color }; });
    var key = tab === 'projects' ? 'stage' : 'status', def = tab === 'tasks' ? 'Backlog' : 'Not Started';
    return '<div class="pm47-kanban">' + cols.map(function (c) {
      var items = list.filter(function (r) { return (r[key] || def) === c.id; });
      var pts = tab === 'tasks' ? items.reduce(function (s, t) { return s + (t.tag === 'User Story' ? 0 : num(t.point)); }, 0) : null;
      return '<section class="pm47-kcol" data-st="' + E(c.id) + '" ondragover="event.preventDefault();this.classList.add(\'over\')" ondragleave="this.classList.remove(\'over\')" ondrop="pm47Drop(event,' + Q(tab) + ',' + Q(c.id) + ')"><header class="c-' + c.color + '"><span class="pm47-dot"></span>' + E(c.label) + '<b>' + items.length + '</b>' + (pts !== null ? '<small>' + pts + ' điểm</small>' : '') + '</header><div class="pm47-kbody">' +
        items.slice(0, 120).map(function (r) { return kcard(tab, r); }).join('') + (items.length > 120 ? '<p class="pm47-muted">… còn ' + (items.length - 120) + ' thẻ</p>' : '') + '</div></section>';
    }).join('') + '</div>';
  }
  function kcard(tab, r) {
    var drag = (tab === 'tasks' ? canEditCell('tasks', r, 'status') : canEditCell(tab, r, 'x')) ? ' draggable="true" ondragstart="event.dataTransfer.setData(\'text\',' + Q(r.id) + ')"' : '';
    if (tab === 'projects') { var s = pStats(r); return '<article class="pm47-kcard' + (lateP(r) ? ' is-late' : '') + '"' + drag + ' onclick="pm47OpenProject(' + Q(r.id) + ')"><div class="pm47-ktitle">' + E(r.name) + '</div><div class="pm47-kmeta">' + E(r.code || '') + ' · ' + chip(CAT_VN(r.category || ''), isClient(r) ? 'blue' : 'teal', 'sm') + chip(r.priority ? P().PRI_VN[r.priority] || r.priority : '', PRI_C[r.priority], 'sm') + '</div>' + bar(s.progress) + '<div class="pm47-kfoot">' + av(r.pm) + dateCell(r.deadline, true, ENDED.indexOf(r.stage) >= 0) + '</div></article>'; }
    if (tab === 'epics') { var p = IX.pById.get(String(r.projectId)) || {}; return '<article class="pm47-kcard"' + drag + ' onclick="pm47OpenEpic(' + Q(r.id) + ')"><div class="pm47-ktitle">' + E(r.name) + '</div><div class="pm47-kmeta">' + E(p.name || '') + '</div>' + bar(eStats(r).progress) + '<div class="pm47-kfoot"><span>' + eStats(r).velocity + '/' + eStats(r).total + ' điểm</span>' + dateCell(r.deadline, true, r.status === 'Completed') + '</div></article>'; }
    var pp = projectOfTask(r), spr = sprintOfTask(r);
    return '<article class="pm47-kcard' + (lateT(r) ? ' is-late' : '') + '"' + drag + ' onclick="v38OpenTask(' + Q(r.id) + ')"><div class="pm47-ktitle">' + (r.tag === 'User Story' ? '<span class="pm47-us">US</span>' : '') + E(r.task || 'Task') + '</div><div class="pm47-kmeta">' + E(pp ? (pp.code || pp.name) : '—') + (spr ? ' · ' + E(spr.name.replace(/ \(.*/, '')) : '') + '</div><div class="pm47-kfoot">' + av(r.assignee) + (r.point ? '<b class="pm47-pt">' + num(r.point) + 'đ</b>' : '') + dateCell(r.deadline, true, ENDED.indexOf(r.status) >= 0) + '</div></article>';
  }

  // ---------- Timeline / Gantt theo tuần ----------
  function ganttHtml(tab, list) {
    var t0 = vnToday(), startOf = function (r) { return d10(tab === 'epics' ? r.begin : r.actualStart) || d10(r.closedDate) || d10(r.createdAt) || d10(r.deadline); };
    var endOf = function (r) { return d10(r.deadline) || d10(r.actualFinish) || startOf(r); };
    var mon = function (d) { var w = new Date(d + 'T00:00:00Z').getUTCDay(); return addDays(d, w === 0 ? -6 : 1 - w); };
    var from = V.ganttFrom && isDay(V.ganttFrom) ? V.ganttFrom : mon(addDays(t0, -21)), weeks = window.innerWidth < 760 ? 8 : 16, to = addDays(from, weeks * 7 - 1), span = weeks * 7;
    var rows = list.filter(function (r) { var a = startOf(r), b = endOf(r); return a && b && a <= to && b >= from; });
    var hdr = ''; for (var i = 0; i < weeks; i++) { var ws = addDays(from, i * 7); hdr += '<div class="pm47-gw' + (ws <= t0 && t0 <= addDays(ws, 6) ? ' now' : '') + '"><b>T' + weekNo(ws) + '</b><small>' + dm(ws) + '</small></div>'; }
    var todayX = (diffDays(t0, from) + 0.5) / span * 100;
    var lineFor = function (r) {
      var a = startOf(r), b = endOf(r); if (b < a) b = a;
      var x = Math.max(0, diffDays(a, from)) / span * 100, w = Math.max(0.6, (diffDays(b < to ? b : to, a > from ? a : from) + 1) / span * 100);
      var done = tab === 'tasks' ? r.status === 'Done' : tab === 'epics' ? r.status === 'Completed' : r.stage === 'Done';
      var late = tab === 'tasks' ? lateT(r) : tab === 'projects' ? lateP(r) : (!done && d10(r.deadline) && d10(r.deadline) < t0);
      var prog = tab === 'projects' ? pStats(r).progress : tab === 'epics' ? eStats(r).progress : (done ? 1 : 0);
      var name = tab === 'tasks' ? r.task : r.name, open = tab === 'projects' ? 'pm47OpenProject' : tab === 'epics' ? 'pm47OpenEpic' : 'v38OpenTask';
      return '<div class="pm47-grow2"><div class="pm47-glabel" onclick="' + open + '(' + Q(r.id) + ')" title="' + E(name) + '">' + (tab === 'tasks' && r.tag === 'User Story' ? '<span class="pm47-us">US</span>' : '') + E(name || '—') + '</div><div class="pm47-gtrack"><span class="pm47-gbar' + (done ? ' done' : late ? ' late' : '') + '" style="left:' + x.toFixed(2) + '%;width:' + w.toFixed(2) + '%" onclick="' + open + '(' + Q(r.id) + ')" title="' + E(name + ' · ' + fmtD(a) + ' → ' + fmtD(b) + (late ? ' · QUÁ HẠN' : '')) + '"><i style="width:' + Math.round(prog * 100) + '%"></i><em>' + E(name || '') + '</em></span></div></div>';
    };
    var body = '';
    if (tab === 'tasks' || tab === 'epics') {
      var by = new Map(); rows.forEach(function (r) { var p = tab === 'tasks' ? projectOfTask(r) : IX.pById.get(String(r.projectId)); var k = p ? String(p.id) : ''; if (!by.has(k)) by.set(k, []); by.get(k).push(r); });
      by.forEach(function (l, k) { var p = IX.pById.get(k); body += '<div class="pm47-ggroup">' + E(p ? (p.code ? p.code + ' · ' : '') + p.name : 'Chưa gắn dự án') + ' <span>' + l.length + '</span></div>' + l.slice(0, 150).map(lineFor).join(''); });
    } else body = rows.map(lineFor).join('');
    return '<div class="pm47-gtools"><button class="ghost sm" onclick="pm47Gantt(-28)">‹ 4 tuần</button><button class="ghost sm" onclick="pm47Gantt(0)">Hôm nay</button><button class="ghost sm" onclick="pm47Gantt(28)">4 tuần ›</button><span class="pm47-muted">' + fmtD(from) + ' → ' + fmtD(to) + ' · ' + rows.length + ' mục trong khoảng · thanh đỏ = quá hạn, xanh lá = đã xong</span></div>' +
      '<div class="pm47-gantt" style="--weeks:' + weeks + '"><div class="pm47-ghead"><div class="pm47-glabel h">' + (tab === 'tasks' ? 'Task' : tab === 'epics' ? 'Epic' : 'Dự án') + '</div><div class="pm47-gweeks">' + hdr + '</div></div><div class="pm47-gbody"><span class="pm47-today" style="left:calc(var(--gl) + (100% - var(--gl)) * ' + (todayX / 100).toFixed(4) + ')"><b>Hôm nay</b></span>' + (body || '<p class="pm47-empty">Không có mục nào có ngày trong khoảng thời gian này.</p>') + '</div></div>';
  }
  function weekNo(d) { var x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7)); var y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1)); return Math.ceil(((x - y0) / DAY + 1) / 7); }

  // ---------- Thanh công cụ ----------
  function toolbar(tab, list, all) {
    var tv = TV(tab), cols = colsOf(tab), nf = Object.keys(tv.filters).filter(function (k) { return tv.filters[k] !== '' && tv.filters[k] != null; }).length;
    var views = (VIEWS[tab] || []).concat((V.custom[tab] || []).map(function (c) { return [c.id, c.name, true]; }));
    var canAdd = tab === 'projects' ? P().isManager() : tab === 'epics' ? state.projects.some(function (p) { return P().canManage(p); }) : state.projects.some(P().isMember);
    var addFn = tab === 'projects' ? 'v38NewProject()' : tab === 'epics' ? 'pm47NewEpic()' : 'pm47NewTask()';
    var layouts = [['grid', IC.grid, 'Bảng'], ['kanban', IC.kanban, 'Kanban'], ['gantt', IC.gantt, 'Timeline']];
    return '<div class="pm47-views">' + views.map(function (v) { return '<button class="' + (tv.view === v[0] ? 'on' : '') + '" onclick="pm47View(' + Q(v[0]) + ')">' + E(v[1]) + (v[2] ? '<span class="pm47-x" title="Xoá view" onclick="event.stopPropagation();pm47DelView(' + Q(v[0]) + ')">×</span>' : '') + '</button>'; }).join('') + '<button class="pm47-addview" onclick="pm47SaveView()" title="Lưu bộ lọc, nhóm, sắp xếp và cột hiện tại thành view riêng">' + IC.plus + ' Lưu view</button></div>' +
      '<div class="pm47-bar2">' + (canAdd ? '<button class="btn sm" onclick="' + addFn + '">' + IC.plus + (tab === 'projects' ? 'Dự án' : tab === 'epics' ? 'Epic' : 'Task') + '</button>' : '') +
      '<label class="pm47-search">' + IC.search + '<input id="pm47q" value="' + E(tv.q) + '" placeholder="Tìm trong ' + (tab === 'projects' ? 'dự án' : tab === 'epics' ? 'epic' : 'task') + '…" oninput="pm47Q(this.value)"></label>' +
      '<div class="pm47-popwrap"><button class="ghost sm' + (nf ? ' on' : '') + '" onclick="pm47Pop(\'filter\')">' + IC.filter + 'Lọc' + (nf ? ' · ' + nf : '') + '</button>' + (V.pop === 'filter' ? filterPop(tab, all) : '') + '</div>' +
      '<label class="pm47-sel">' + IC.group + '<select onchange="pm47Group(this.value)"><option value="">Không nhóm</option>' + cols.filter(function (c) { return c.g; }).map(function (c) { return '<option value="' + E(c.k) + '"' + (tv.group === c.k ? ' selected' : '') + '>Nhóm: ' + E(c.l) + '</option>'; }).join('') + '</select></label>' +
      '<label class="pm47-sel">' + IC.sort + '<select onchange="pm47SortSel(this.value)"><option value="">Sắp xếp mặc định</option>' + cols.map(function (c) { return '<option value="' + E(c.k) + '"' + (tv.sort.k === c.k ? ' selected' : '') + '>' + E(c.l) + '</option>'; }).join('') + '</select>' + (tv.sort.k ? '<button class="pm47-dir" onclick="pm47Sort(' + Q(tv.sort.k) + ')" title="Đảo chiều">' + (tv.sort.d > 0 ? '▲' : '▼') + '</button>' : '') + '</label>' +
      '<div class="pm47-popwrap"><button class="ghost sm" onclick="pm47Pop(\'cols\')">' + IC.cols + 'Cột</button>' + (V.pop === 'cols' ? colsPop(tab) : '') + '</div>' +
      '<div class="pm47-seg">' + layouts.map(function (l) { return '<button class="' + (tv.layout === l[0] ? 'on' : '') + '" onclick="pm47Layout(' + Q(l[0]) + ')" title="' + l[2] + '">' + l[1] + '<span>' + l[2] + '</span></button>'; }).join('') + '</div>' +
      '<span class="pm47-count">' + list.length + ' / ' + all.length + '</span></div>';
  }
  function filterPop(tab, all) {
    var tv = TV(tab);
    return '<div class="pm47-pop" onclick="event.stopPropagation()"><div class="pm47-poph"><b>Lọc bản ghi</b><button class="ghost sm" onclick="pm47ClearFilters()">Xoá lọc</button></div>' + colsOf(tab).filter(function (c) { return c.f; }).map(function (c) {
      var vals = {}; all.forEach(function (r) { (c.multi ? c.multi(r) : [String(colVal(c, r) || '')]).forEach(function (v) { if (v) vals[v] = 1; }); });
      var opts = c.opts ? c.opts().filter(function (o) { return vals[o[0]]; }) : Object.keys(vals).sort(function (a, b) { return a.localeCompare(b, 'vi'); }).map(function (v) { return [v, c.label ? c.label(v) : v]; });
      var person = c.e === 'user' || c.k === 'pm' || c.k === 'members' || c.k === 'assignee';
      return '<label><span>' + E(c.l) + '</span><select onchange="pm47Filter(' + Q(c.k) + ',this.value)"><option value="">Tất cả</option>' + (person ? '<option value="__me"' + (tv.filters[c.k] === '__me' ? ' selected' : '') + '>Tôi</option>' : '') + (c.multi ? '' : '<option value="__empty"' + (tv.filters[c.k] === '__empty' ? ' selected' : '') + '>(Trống)</option>') + opts.map(function (o) { return '<option value="' + E(o[0]) + '"' + (tv.filters[c.k] === String(o[0]) ? ' selected' : '') + '>' + E(o[1]) + '</option>'; }).join('') + '</select></label>';
    }).join('') + '</div>';
  }
  function colsPop(tab) {
    var tv = TV(tab);
    return '<div class="pm47-pop" onclick="event.stopPropagation()"><div class="pm47-poph"><b>Ẩn / hiện cột</b><button class="ghost sm" onclick="pm47ResetCols()">Mặc định</button></div><div class="pm47-colchk">' + colsOf(tab).map(function (c) { var hid = c.k in tv.hidden ? tv.hidden[c.k] : c.hide; return '<label><input type="checkbox"' + (hid ? '' : ' checked') + (c.fix ? ' disabled' : '') + ' onchange="pm47Col(' + Q(c.k) + ',!this.checked)"> ' + E(c.l) + '</label>'; }).join('') + '</div></div>';
  }
  function tablePage(tab) {
    var tv = TV(tab), all = rowsOf(tab).filter(function (r) { return !r._new; }), list = filtered(tab);
    var body = tv.layout === 'kanban' ? kanbanHtml(tab, list) : tv.layout === 'gantt' ? ganttHtml(tab, list) : gridHtml(tab, list);
    return '<div class="pm47-card">' + toolbar(tab, list, all) + body + '</div>';
  }

  // ================= TỔNG QUAN =================
  function kpi(label, value, sub, icon, tone) { return '<div class="pm47-kpi' + (tone ? ' t-' + tone : '') + '"><span class="pm47-kic">' + icon + '</span><div><small>' + E(label) + '</small><strong>' + E(String(value)) + '</strong><em>' + E(sub || '') + '</em></div></div>'; }
  function dashPage() {
    var t0 = vnToday(), A = activeSprint(), days = Math.max(1, num(X.config.reminders && X.config.reminders.daysBefore) || 1);
    var openP = state.projects.filter(function (p) { return ENDED.indexOf(p.stage) < 0; });
    var lateProjects = state.projects.filter(lateP), openT = state.pmTasks.filter(function (t) { return ENDED.indexOf(t.status) < 0 && t.tag !== 'User Story'; });
    var lateTasks = state.pmTasks.filter(lateT);
    var sS = A ? sprintStats(A) : null;
    var soon = [];
    state.projects.forEach(function (p) { if (ENDED.indexOf(p.stage) < 0 && d10(p.deadline)) { var d = diffDays(d10(p.deadline), t0); if (d <= 7) soon.push({ kind: 'Dự án', name: p.name, sub: p.code || '', due: d10(p.deadline), d: d, who: p.pm, open: 'pm47OpenProject(' + Q(p.id) + ')' }); } });
    state.pmTasks.forEach(function (t) { if (ENDED.indexOf(t.status) < 0 && d10(t.deadline)) { var d = diffDays(d10(t.deadline), t0); if (d <= 3) { var p = projectOfTask(t); soon.push({ kind: 'Task', name: t.task, sub: p ? (p.code || p.name) : '', due: d10(t.deadline), d: d, who: t.assignee, open: 'v38OpenTask(' + Q(t.id) + ')', mine: isMe(t.assignee) }); } } });
    soon.sort(function (a, b) { return (b.mine ? 1 : 0) - (a.mine ? 1 : 0) || a.d - b.d; });
    var stageCounts = M().PROJECT_STAGES.map(function (s) { return { s: s, n: state.projects.filter(function (p) { return (p.stage || 'Not Started') === s.id; }).length }; });
    var maxN = Math.max.apply(null, stageCounts.map(function (x) { return x.n; }).concat([1]));
    var past = weeklyAll().filter(function (s) { return s.start <= t0; }).slice(-10).map(function (s) { return { s: s, st: sprintStats(s) }; });
    var maxV = Math.max.apply(null, past.map(function (x) { return x.st.total; }).concat([1]));
    var load = A ? peopleList().map(function (u) { return { u: u, pf: personPerf(u, A) }; }).filter(function (x) { return x.pf.target > 0; }).sort(function (a, b) { return b.pf.target - a.pf.target; }).slice(0, 10) : [];
    var maxL = Math.max.apply(null, load.map(function (x) { return x.pf.target; }).concat([1]));
    var mine = state.pmTasks.filter(function (t) { return isMe(t.assignee) && ENDED.indexOf(t.status) < 0; });
    return '<div class="pm47-kpis">' +
      kpi('Dự án đang mở', openP.length, state.projects.filter(function (p) { return p.stage === 'In Progress'; }).length + ' đang thực hiện', IC.project) +
      kpi('Dự án quá deadline', lateProjects.length, lateProjects.length ? 'cần PM xử lý' : 'không có', IC.warn, lateProjects.length ? 'red' : '') +
      kpi('Task đang mở', openT.length, lateTasks.length + ' task quá hạn', IC.task, lateTasks.length ? 'gold' : '') +
      kpi(A ? A.name.replace(/ \(.*/, '') : 'Sprint', sS ? sS.velocity + ' / ' + sS.total : '—', sS ? 'Velocity / Total Point · ' + pc(sS.progress) : 'chưa có Sprint đang chạy', IC.sprint, 'blue') + '</div>' +
      '<div class="pm47-dgrid">' +
      '<section class="pm47-card"><h3>' + IC.clock + ' Sắp đến hạn & quá hạn</h3>' + (soon.length ? '<div class="pm47-due">' + soon.slice(0, 12).map(function (x) { return '<div class="pm47-dueitem' + (x.d < 0 ? ' late' : x.d <= days ? ' soon' : '') + '" onclick="' + x.open + '"><span class="pm47-duek">' + E(x.kind) + '</span><div><b>' + E(x.name || '') + '</b><small>' + E(x.sub) + (x.who ? ' · ' + E(x.who) : '') + '</small></div><span class="pm47-dued">' + (x.d < 0 ? 'Quá ' + (-x.d) + ' ngày' : x.d === 0 ? 'Hôm nay' : x.d === 1 ? 'Ngày mai' : 'Còn ' + x.d + ' ngày') + '<small>' + fmtD(x.due) + '</small></span></div>'; }).join('') + '</div>' : '<p class="pm47-muted">Không có việc nào sắp đến hạn trong 7 ngày tới.</p>') + '</section>' +
      '<section class="pm47-card"><h3>' + IC.project + ' Dự án theo tình trạng</h3><div class="pm47-hbars">' + stageCounts.map(function (x) { return '<div class="pm47-hbar" onclick="pm47GoFilter(\'projects\',\'stage\',' + Q(x.s.id) + ')" title="' + E(x.s.label) + ': ' + x.n + ' dự án"><span>' + E(x.s.label) + '</span><i><b style="width:' + Math.round(x.n / maxN * 100) + '%"></b></i><em>' + x.n + '</em></div>'; }).join('') + '</div></section>' +
      '<section class="pm47-card"><h3>' + IC.sprint + ' Velocity 10 Sprint gần nhất</h3>' + (past.length ? '<div class="pm47-vbars">' + past.map(function (x) { return '<div class="pm47-vbar' + (x.s.status === 'Active' ? ' now' : '') + '" title="' + E(x.s.name) + ': Velocity ' + x.st.velocity + ' / Total ' + x.st.total + '" onclick="pm47OpenSprint(' + Q(x.s.id) + ')"><i style="height:' + Math.round(x.st.total / maxV * 100) + '%"><b style="height:' + (x.st.total ? Math.round(x.st.velocity / x.st.total * 100) : 0) + '%"></b></i><small>' + String(x.s.no).padStart(2, '0') + '</small></div>'; }).join('') + '</div><p class="pm47-legend"><span class="sw track"></span>Total Point <span class="sw fill"></span>Velocity (điểm task đã xong) · bấm cột để xem Sprint</p>' : '<p class="pm47-muted">Chưa có Sprint.</p>') + '</section>' +
      '<section class="pm47-card"><h3>' + IC.team + ' Khối lượng Sprint đang chạy</h3>' + (load.length ? '<div class="pm47-hbars">' + load.map(function (x) { return '<div class="pm47-hbar track" title="' + E(x.u.name) + ': ' + x.pf.velocity + ' / ' + x.pf.target + ' điểm"><span>' + av(x.u.name) + '</span><i><b class="t" style="width:' + Math.round(x.pf.target / maxL * 100) + '%"></b><b style="width:' + Math.round(x.pf.velocity / maxL * 100) + '%"></b></i><em>' + x.pf.velocity + '/' + x.pf.target + '</em></div>'; }).join('') + '</div>' : '<p class="pm47-muted">Chưa có task gán vào Sprint đang chạy.</p>') + '</section>' +
      '<section class="pm47-card wide"><h3>' + IC.task + ' Task của tôi (' + mine.length + ')</h3>' + (mine.length ? '<div class="pm47-mytasks">' + mine.sort(function (a, b) { return String(d10(a.deadline) || '9').localeCompare(String(d10(b.deadline) || '9')); }).slice(0, 10).map(function (t) { var p = projectOfTask(t); return '<div class="pm47-myt' + (lateT(t) ? ' late' : '') + '" onclick="v38OpenTask(' + Q(t.id) + ')">' + stageChip(M().TASK_STAGES, t.status || 'Backlog') + '<b>' + E(t.task) + '</b><small>' + E(p ? (p.code || p.name) : '') + '</small>' + dateCell(t.deadline, true, false) + '</div>'; }).join('') + '</div>' : '<p class="pm47-muted">Anh/chị không có task dự án đang mở.</p>') + '</section></div>';
  }

  // ================= SPRINT =================
  function sprintStats(s) {
    var inS = state.pmTasks.filter(function (t) { if (t.status === 'Canceled') return false; var x = sprintOfTask(t); return x && x.id === s.id; });
    var us = inS.filter(function (t) { return t.tag === 'User Story'; }), work = inS.filter(function (t) { return t.tag !== 'User Story'; });
    var total = work.reduce(function (n, t) { return n + num(t.point); }, 0), vel = work.filter(function (t) { return t.status === 'Done'; }).reduce(function (n, t) { return n + num(t.point); }, 0);
    var ep = {}; inS.forEach(function (t) { if (t.epicId && IX.eById.get(String(t.epicId))) ep[t.epicId] = IX.eById.get(String(t.epicId)); });
    return { tasks: work, us: us, total: total, velocity: vel, progress: total ? vel / total : 0, usPct: us.length ? us.filter(function (t) { return t.status === 'Done'; }).length / us.length : null, epics: Object.keys(ep).map(function (k) { return ep[k]; }) };
  }
  function sprintsPage() {
    var y = V.sprintYear, list = weeklyAll().filter(function (s) { return s.year === y; }), legacy = legacySprints();
    var A = activeSprint(), sel = sprintById(V.sprintSel) || A || list[0];
    var years = Array.from(new Set(weeklyAll().map(function (s) { return s.year; })));
    var rows = list.map(function (s) {
      var st = sprintStats(s);
      return '<tr class="pm47-row' + (sel && sel.id === s.id ? ' sel' : '') + '" onclick="pm47OpenSprint(' + Q(s.id) + ')"><td class="pm47-rn">' + s.no + '</td><td class="pm47-fix" data-l="Sprint"><b>' + E(s.name) + '</b></td><td data-l="Start">' + fmtD(s.start) + '</td><td data-l="End">' + fmtD(s.end) + '</td><td data-l="Status">' + chip(s.status, SPR_C[s.status]) + '</td><td class="r" data-l="Total Point">' + st.total + '</td><td class="r" data-l="Velocity">' + st.velocity + '</td><td data-l="Sprint Progress">' + (st.total ? bar(st.progress) : '<span class="pm47-bar"><i style="width:0"></i></span>') + '</td><td class="r" data-l="% US">' + (st.usPct == null ? '—' : Math.round(st.usPct * 100)) + '</td><td class="r" data-l="Task">' + st.tasks.length + '</td><td data-l="Epic">' + (st.epics.length ? st.epics.slice(0, 2).map(function (e) { return '<span class="pm47-tok">' + E(String(e.name).slice(0, 18)) + '</span>'; }).join('') + (st.epics.length > 2 ? '<span class="pm47-more">+' + (st.epics.length - 2) + '</span>' : '') : '<span class="pm47-muted">—</span>') + '</td></tr>';
    }).join('');
    var cfgYs = (X.config.sprints && X.config.sprints.yearStart || {})[y];
    return '<div class="pm47-card"><div class="pm47-bar2"><label class="pm47-sel">' + IC.sprint + '<select onchange="pm47SprintYear(this.value)">' + years.map(function (x) { return '<option' + (x === y ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label><span class="pm47-muted">Sprint tuần Thứ 2 – Chủ nhật, tự sinh từ ' + fmtD(cfgYs || y + '-01-01') + ' đến 31/12. Trạng thái tự chuyển Closed / Active / Upcoming / Future theo ngày.</span>' + (X.can.admin ? '<button class="ghost sm" onclick="pm47Settings()">' + IC.gear + 'Cài đặt Sprint & nhắc việc</button>' : '') + '<span class="pm47-count">' + list.length + ' Sprint</span></div>' +
      '<div class="pm47-gridwrap"><table class="pm47-grid"><thead><tr><th class="pm47-rn">#</th><th class="pm47-fix" style="min-width:230px">Sprint</th><th>Start Date</th><th>End Date</th><th>Status</th><th class="r">Total Point</th><th class="r">Velocity</th><th style="min-width:140px">Sprint Progress</th><th class="r">% US</th><th class="r">Task</th><th style="min-width:200px">Epic</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      (legacy.length ? '<details class="pm47-legacy"><summary>Sprint tạo tay từ bản trước (' + legacy.length + ') – vẫn giữ để task cũ không mất Sprint</summary>' + legacy.map(function (s) { var st = sprintStats(s); return '<div class="pm47-lrow" onclick="pm47OpenSprint(' + Q(s.id) + ')"><b>' + E(s.name) + '</b> ' + chip(s.status, SPR_C[s.status]) + ' <span class="pm47-muted">' + fmtD(s.start) + ' – ' + fmtD(s.end) + ' · ' + st.velocity + '/' + st.total + ' điểm</span></div>'; }).join('') + '</details>' : '') + '</div>' +
      (sel ? sprintDetail(sel) : '');
  }
  function sprintDetail(s) {
    var st = sprintStats(s);
    var ppl = peopleList().map(function (u) { return { u: u, pf: personPerf(u, s) }; }).filter(function (x) { return x.pf.target > 0 || x.pf.tasks > 0; }).sort(function (a, b) { return b.pf.velocity - a.pf.velocity; });
    var unassigned = st.tasks.filter(function (t) { return !t.assignee; }).length;
    return '<div class="pm47-card"><div class="pm47-sphead"><div><small class="pm47-eyebrow">SPRINT ' + E(s.status || '') + '</small><h3>' + E(s.name) + '</h3></div><div class="pm47-sphbtn"><button class="ghost sm" onclick="pm47SprintTasks(' + Q(s.id) + ')">' + IC.task + 'Xem ' + (st.tasks.length + st.us.length) + ' task trong Sprint</button><button class="ghost sm" onclick="pm47Tab(\'people\')">' + IC.team + 'Hiệu suất đội</button></div></div>' +
      '<div class="pm47-kpis sm">' + kpi('Total Point', st.total, st.tasks.length + ' task (không tính US)', IC.task) + kpi('Velocity', st.velocity, 'điểm task đã Done', IC.star, 'green') + kpi('Sprint Progress', pc(st.progress), 'Velocity / Total Point', IC.sprint, 'blue') + kpi('% US', st.usPct == null ? '—' : pc(st.usPct), st.us.length + ' User Story', IC.epic) + '</div>' +
      (unassigned ? '<p class="pm47-warn">' + unassigned + ' task trong Sprint chưa có người thực hiện.</p>' : '') +
      '<div class="pm47-gridwrap"><table class="pm47-grid"><thead><tr><th class="pm47-rn">#</th><th class="pm47-fix" style="min-width:200px">Nhân sự</th><th>Phòng ban</th><th>Level</th><th class="r">Level Baseline</th><th class="r">Min Capability</th><th class="r">Target Point</th><th class="r">Velocity</th><th style="min-width:150px">Commitment Perf.</th><th style="min-width:150px">Level Perf.</th></tr></thead><tbody>' +
      (ppl.length ? ppl.map(function (x, i) { var f = x.pf; return '<tr class="pm47-row"><td class="pm47-rn">' + (i + 1) + '</td><td class="pm47-fix" data-l="Nhân sự">' + av(x.u.name) + '<small class="pm47-sub">' + f.done + '/' + f.tasks + ' task</small></td><td data-l="Phòng ban">' + (x.u.department ? chip(x.u.department, teamColor(x.u.department), 'sm') : '—') + '</td><td data-l="Level">' + chip(x.u.level, LV_C[x.u.level], 'sm') + '</td><td class="r" data-l="Baseline">' + (f.baseline || '—') + '</td><td class="r" data-l="Min">' + (f.baseline ? f.min : '—') + '</td><td class="r" data-l="Target">' + f.target + '</td><td class="r' + (f.belowMin ? ' pm47-late' : '') + '" data-l="Velocity"><b>' + f.velocity + '</b></td><td data-l="Commitment">' + (f.commitment == null ? '—' : bar(f.commitment)) + '</td><td data-l="Level Perf.">' + (f.levelPerf == null ? '<span class="pm47-muted">chưa có Level</span>' : bar(f.levelPerf, f.belowMin ? 'late' : '')) + '</td></tr>'; }).join('') : '<tr><td colspan="10" class="pm47-empty">Chưa có task có người thực hiện trong Sprint này.</td></tr>') +
      '</tbody></table></div><p class="pm47-legend">Commitment Performance = Velocity / Target Point (điểm được giao trong Sprint) · Level Performance = Velocity / Level Baseline · Velocity dưới Min Capability (70% baseline) tô đỏ.</p></div>';
  }
  // ================= ĐỘI & NHÂN SỰ =================
  function personPerf(u, s) {
    var mine = state.pmTasks.filter(function (t) { if (t.status === 'Canceled' || t.tag === 'User Story') return false; if (!(low(t.assignee) === low(u.name) || low(t.assignee) === low(u.username))) return false; var x = sprintOfTask(t); return !!s && !!x && x.id === s.id; });
    var target = mine.reduce(function (n, t) { return n + num(t.point); }, 0), done = mine.filter(function (t) { return t.status === 'Done'; }), vel = done.reduce(function (n, t) { return n + num(t.point); }, 0);
    var base = X.baseline[u.level] || 0, min = u.minCapability !== '' && u.minCapability != null ? num(u.minCapability) : Math.round(base * 0.7);
    return { target: target, velocity: vel, baseline: base, min: min, tasks: mine.length, done: done.length, commitment: target ? vel / target : null, levelPerf: base ? vel / base : null, belowMin: !!base && vel < min };
  }
  var prodRole = function (u) { return /^(production|account|project_admin)/.test(u.role || '') || !!u.department || !!u.level; };
  function peoplePage() {
    var A = activeSprint(), s = sprintById(V.sprintSel) || A, tvp = TV('people');
    var pickS = '<label class="pm47-sel">' + IC.sprint + '<select onchange="pm47SetSprint(this.value)">' + weeklyAll().filter(function (x) { return x.start <= vnToday() || x.status === 'Upcoming'; }).slice(-20).reverse().map(function (x) { return '<option value="' + E(x.id) + '"' + (s && s.id === x.id ? ' selected' : '') + '>' + E(x.name) + (x.status === 'Active' ? ' · đang chạy' : '') + '</option>'; }).join('') + '</select></label>';
    var sub = '<div class="pm47-views"><button class="' + (V.peopleTab === 'emp' ? 'on' : '') + '" onclick="pm47People(\'emp\')">Employee Masterdata</button><button class="' + (V.peopleTab === 'team' ? 'on' : '') + '" onclick="pm47People(\'team\')">Team</button></div>';
    var all = peopleList(), q = low(tvp.q);
    if (V.peopleTab === 'team') {
      var tlist = teamRows(s);
      return '<div class="pm47-card">' + sub + '<div class="pm47-bar2">' + (X.can.people ? '<button class="btn sm" onclick="pm47EditTeam()">' + IC.plus + 'Team</button>' : '') + pickS + '<span class="pm47-muted">Target = tổng điểm được giao cho thành viên trong Sprint · Velocity = điểm task Done · Min Capability = 70% Level Baseline</span><span class="pm47-count">' + tlist.length + ' team</span></div>' +
        '<div class="pm47-gridwrap"><table class="pm47-grid"><thead><tr><th class="pm47-rn">#</th><th class="pm47-fix" style="min-width:150px">Team</th><th>Phòng ban</th><th style="min-width:170px">Manager / Lead</th><th class="r">Nhân sự</th><th class="r">Min Capability</th><th class="r">Level Baseline</th><th class="r">Target Point</th><th class="r">Velocity</th><th style="min-width:150px">Commitment Perf.</th><th style="min-width:150px">Level Performance</th><th>Group Report</th></tr></thead><tbody>' +
        tlist.map(function (t, i) { var ed = X.can.people ? ' onclick="pm47EditTeam(' + Q(t.id || '') + ',' + Q(t.name) + ')"' : ''; return '<tr class="pm47-row"' + ed + '><td class="pm47-rn">' + (i + 1) + '</td><td class="pm47-fix" data-l="Team">' + chip(t.name, t.color || teamColor(t.name)) + '</td><td data-l="Phòng ban">' + (t.department ? chip(t.department, t.color || teamColor(t.name), 'sm') : '—') + '</td><td data-l="Manager">' + av(t.manager) + '</td><td class="r" data-l="Nhân sự">' + t.members + '</td><td class="r" data-l="Min">' + t.perf.min + '</td><td class="r" data-l="Baseline">' + t.perf.baseline + '</td><td class="r" data-l="Target">' + t.perf.target + '</td><td class="r" data-l="Velocity"><b>' + t.perf.velocity + '</b></td><td data-l="Commitment">' + (t.perf.commitment == null ? '—' : bar(t.perf.commitment)) + '</td><td data-l="Level Perf.">' + (t.perf.levelPerf == null ? '—' : bar(t.perf.levelPerf)) + '</td><td data-l="Group">' + (t.group ? (/^https?:/.test(t.group) ? link(t.group) : E(t.group)) : '<span class="pm47-muted">—</span>') + '</td></tr>'; }).join('') +
        '</tbody></table></div>' + (!(X.teams || []).length ? '<p class="pm47-legend">Đang hiển thị team theo "Phòng ban" của nhân sự. ' + (X.can.people ? 'Bấm "＋ Team" để khai báo Manager / Lead, nhóm báo cáo.' : '') + '</p>' : '') + '</div>';
    }
    var view = tvp.view === 'everyone' ? 'all' : 'prod';
    var list = all.filter(function (u) { return (view === 'all' || prodRole(u)) && (!q || low([u.code, u.name, u.department, u.position, u.directManager, u.level].join(' ')).indexOf(q) >= 0) && (!tvp.filters.department || (u.department || '') === tvp.filters.department); });
    var depts = Array.from(new Set(all.map(function (u) { return u.department; }).filter(Boolean))).sort();
    var ed = function (u, k, html) { return X.can.people ? '<td class="pm47-ed" onclick="pm47Cell(this)" data-ed="' + E('people|' + u.id + '|' + k) + '" data-l="' + E(PEOPLE_L[k]) + '">' + html + '</td>' : '<td data-l="' + E(PEOPLE_L[k]) + '">' + html + '</td>'; };
    return '<div class="pm47-card">' + sub + '<div class="pm47-bar2"><div class="pm47-seg txt"><button class="' + (view === 'prod' ? 'on' : '') + '" onclick="pm47PView(\'prod\')">Sản xuất & dự án</button><button class="' + (view === 'all' ? 'on' : '') + '" onclick="pm47PView(\'everyone\')">Tất cả tài khoản</button></div><label class="pm47-search">' + IC.search + '<input id="pm47pq" value="' + E(tvp.q) + '" placeholder="Tìm Mã NV, tên, vị trí…" oninput="pm47PQ(this.value)"></label><label class="pm47-sel">' + IC.filter + '<select onchange="pm47PDept(this.value)"><option value="">Mọi phòng ban</option>' + depts.map(function (d) { return '<option' + (tvp.filters.department === d ? ' selected' : '') + '>' + E(d) + '</option>'; }).join('') + '</select></label>' + pickS + '<span class="pm47-count">' + list.length + ' nhân sự</span></div>' +
      (X.can.people ? '<p class="pm47-legend">Bấm vào ô để bổ sung Mã NV, Phòng ban, Vị trí, Direct Manager, Level, Min Capability. Nhân sự lấy từ tài khoản đăng nhập thật (Cấu hình → Tài khoản).</p>' : '') +
      '<div class="pm47-gridwrap"><table class="pm47-grid"><thead><tr><th class="pm47-rn">#</th><th class="pm47-fix" style="min-width:190px">Nhân viên</th><th>Mã NV</th><th>Phòng ban</th><th>Vị trí</th><th style="min-width:160px">Direct Manager</th><th>Level</th><th class="r">Min Capability</th><th class="r">Level Baseline</th><th class="r">Target Point</th><th class="r">Velocity</th><th style="min-width:150px">Commitment Perf.</th><th style="min-width:150px">Level Perf.</th><th>Giới tính</th></tr></thead><tbody>' +
      (list.length ? list.map(function (u, i) { var f = personPerf(u, s); return '<tr class="pm47-row' + (f.belowMin && f.target ? ' is-late' : '') + '"><td class="pm47-rn">' + (i + 1) + '</td><td class="pm47-fix" data-l="Nhân viên">' + av(u.name) + '</td>' + ed(u, 'code', E(u.code || '—')) + ed(u, 'department', u.department ? chip(u.department, teamColor(u.department), 'sm') : '<span class="pm47-muted">—</span>') + ed(u, 'position', u.position ? chip(u.position, 'gray', 'sm') : '<span class="pm47-muted">—</span>') + ed(u, 'directManager', av(u.directManager)) + ed(u, 'level', chip(u.level, LV_C[u.level], 'sm')) + ed(u, 'minCapability', f.baseline || u.minCapability !== '' ? String(f.min) : '<span class="pm47-muted">—</span>') + '<td class="r" data-l="Level Baseline">' + (f.baseline || '—') + '</td><td class="r" data-l="Target Point">' + f.target + '</td><td class="r' + (f.belowMin && f.target ? ' pm47-late' : '') + '" data-l="Velocity"><b>' + f.velocity + '</b></td><td data-l="Commitment">' + (f.commitment == null ? '<span class="pm47-muted">—</span>' : bar(f.commitment)) + '</td><td data-l="Level Perf.">' + (f.levelPerf == null ? '<span class="pm47-muted">—</span>' : bar(f.levelPerf)) + '</td><td data-l="Giới tính">' + (u.gender && u.gender !== 'Không xác định' ? chip(u.gender, u.gender === 'Nữ' ? 'pink' : 'teal', 'sm') : '<span class="pm47-muted">—</span>') + '</td></tr>'; }).join('') : '<tr><td colspan="14" class="pm47-empty">Không có nhân sự phù hợp.</td></tr>') + '</tbody></table></div></div>';
  }
  var PEOPLE_L = { code: 'Mã NV', department: 'Phòng ban', position: 'Vị trí', directManager: 'Direct Manager', level: 'Level', minCapability: 'Min Capability' };
  function teamRows(s) {
    var ppl = peopleList(), defs = (X.teams || []).slice();
    var known = defs.map(function (t) { return low(t.name); }).concat(defs.map(function (t) { return low(t.department); }));
    Array.from(new Set(ppl.map(function (u) { return u.department; }).filter(Boolean))).forEach(function (d) { if (known.indexOf(low(d)) < 0) defs.push({ id: '', name: d, department: d, manager: '' }); });
    return defs.map(function (t) {
      var mem = ppl.filter(function (u) { return u.department && (low(u.department) === low(t.name) || low(u.department) === low(t.department)); });
      var parts = mem.map(function (u) { return personPerf(u, s); });
      var sum = parts.reduce(function (a, m) { return { baseline: a.baseline + m.baseline, target: a.target + m.target, velocity: a.velocity + m.velocity }; }, { baseline: 0, target: 0, velocity: 0 });
      sum.min = Math.round(sum.baseline * 0.7 * 10) / 10; sum.commitment = sum.target ? sum.velocity / sum.target : null; sum.levelPerf = sum.baseline ? sum.velocity / sum.baseline : null;
      return Object.assign({}, t, { members: mem.length, perf: sum });
    });
  }

  // ================= TRANG =================
  var TABS = [['dash', 'Tổng quan', IC.dash], ['projects', 'Dự án', IC.project], ['epics', 'Epic', IC.epic], ['tasks', 'Task', IC.task], ['sprints', 'Sprint', IC.sprint], ['people', 'Đội & nhân sự', IC.team]];
  function pageHtml() {
    load(); index();
    if (!TABS.some(function (t) { return t[0] === V.tab; })) V.tab = 'dash';
    var cnt = { projects: state.projects.length, epics: state.pmEpics.length, tasks: state.pmTasks.filter(function (t) { return !t._new; }).length };
    var A = activeSprint();
    var head = '<div class="pm47-head"><div><div class="eyebrow">QUẢN LÝ DỰ ÁN</div><h1 class="title">Dự án</h1><p class="sub">Dự án → Epic → User Story → Task · Sprint tuần · Velocity & hiệu suất đội' + (A ? ' · <b>' + E(A.name) + '</b> đang chạy' : '') + '</p></div><div class="pm47-headbtn">' + (X.can.admin ? '<button class="ghost sm" onclick="pm47Settings()">' + IC.bell + 'Nhắc việc & Sprint</button>' : '') + '</div></div>';
    var nav = '<nav class="pm47-nav" aria-label="Quản lý dự án">' + TABS.map(function (t) { return '<button class="' + (V.tab === t[0] ? 'on' : '') + '" onclick="pm47Tab(' + Q(t[0]) + ')">' + t[2] + '<span>' + t[1] + '</span>' + (cnt[t[0]] !== undefined ? '<em>' + cnt[t[0]] + '</em>' : '') + '</button>'; }).join('') + '</nav>';
    var body = V.tab === 'dash' ? dashPage() : V.tab === 'sprints' ? sprintsPage() : V.tab === 'people' ? peoplePage() : tablePage(V.tab);
    return '<div class="pm47">' + head + nav + '<div class="pm47-body">' + body + '</div></div>';
  }
  G.pm47Page = pageHtml;
  var scrollMem = {};
  G.pm47AfterPaint = function (c) {
    var h = c.querySelector('h1'); if (h && G.scopeText) { var b = document.createElement('span'); b.className = 'v37-scope lv-' + G.scopeLevel('projects'); b.textContent = G.scopeText('projects'); h.appendChild(b); }
    c.querySelectorAll('.pm47-gridwrap').forEach(function (w) { var k = V.tab + (w.getAttribute('data-tab') || ''); if (scrollMem[k]) w.scrollLeft = scrollMem[k]; w.addEventListener('scroll', function () { scrollMem[k] = w.scrollLeft; }, { passive: true }); });
  };

  // ================= THAO TÁC =================
  function go() { persist(); render(); }
  window.pm47Tab = function (t) { V.tab = t; V.pop = ''; go(); window.scrollTo(0, 0); };
  window.pm47View = function (v) { var tv = TV(); tv.view = v; var c = (V.custom[V.tab] || []).find(function (x) { return x.id === v; }); if (c) { tv.filters = clone(c.cfg.filters || {}); tv.group = c.cfg.group || ''; tv.sort = clone(c.cfg.sort || { k: '', d: 1 }); tv.hidden = clone(c.cfg.hidden || {}); tv.layout = c.cfg.layout || 'grid'; } go(); };
  window.pm47SaveView = function () {
    G.ask('Đặt tên cho view (lưu bộ lọc, nhóm, sắp xếp, cột, kiểu hiển thị hiện tại – chỉ trên trình duyệt này)', { input: '', ok: 'Lưu view', title: 'Lưu view riêng' }).then(function (n) {
      n = String(n || '').trim().slice(0, 30); if (!n) return; var tv = TV(), id = 'c' + Date.now().toString(36);
      var base = (VIEWS[V.tab] || []).some(function (v) { return v[0] === tv.view; }) ? tv.view : 'all';
      (V.custom[V.tab] = V.custom[V.tab] || []).push({ id: id, name: n, base: base, cfg: { filters: clone(tv.filters), group: tv.group, sort: clone(tv.sort), hidden: clone(tv.hidden), layout: tv.layout } });
      tv.view = id; go(); notice('Đã lưu view "' + n + '"');
    });
  };
  window.pm47DelView = function (id) { V.custom[V.tab] = (V.custom[V.tab] || []).filter(function (c) { return c.id !== id; }); if (TV().view === id) TV().view = 'all'; go(); };
  var qTimer = null;
  window.pm47Q = function (v) { TV().q = v; clearTimeout(qTimer); qTimer = setTimeout(function () { go(); setTimeout(function () { var el = document.getElementById('pm47q'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0); }, 250); };
  window.pm47PQ = function (v) { TV('people').q = v; clearTimeout(qTimer); qTimer = setTimeout(function () { go(); setTimeout(function () { var el = document.getElementById('pm47pq'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0); }, 250); };
  window.pm47PView = function (v) { TV('people').view = v; go(); };
  window.pm47PDept = function (v) { TV('people').filters.department = v; go(); };
  window.pm47People = function (v) { V.peopleTab = v; go(); };
  window.pm47Pop = function (p) { V.pop = V.pop === p ? '' : p; render(); };
  document.addEventListener('click', function (e) { if (V.pop && !e.target.closest('.pm47-popwrap')) { V.pop = ''; if (typeof page !== 'undefined' && page === 'projects') render(); } });
  window.pm47Filter = function (k, v) { TV().filters[k] = v; go(); };
  window.pm47ClearFilters = function () { TV().filters = {}; go(); };
  window.pm47GoFilter = function (tab, k, v) { V.tab = tab; var tv = TV(tab); tv.view = 'all'; tv.filters = {}; tv.filters[k] = v; tv.layout = 'grid'; go(); };
  window.pm47Group = function (k) { TV().group = k; go(); };
  window.pm47Sort = function (k) { var tv = TV(); if (tv.sort.k === k) tv.sort.d = -tv.sort.d; else tv.sort = { k: k, d: 1 }; go(); };
  window.pm47SortSel = function (k) { TV().sort = { k: k, d: 1 }; go(); };
  window.pm47Col = function (k, hide) { TV().hidden[k] = hide; V.pop = 'cols'; go(); };
  window.pm47ResetCols = function () { TV().hidden = {}; persist(); render(); };
  window.pm47Layout = function (l) { TV().layout = l; go(); };
  window.pm47Toggle = function (k) { var tv = TV(); tv.collapsed[k] = !tv.collapsed[k]; go(); };
  window.pm47More = function (tab) { V.limit[tab] = (V.limit[tab] || 200) + 200; render(); };
  window.pm47Gantt = function (d) { if (!d) V.ganttFrom = ''; else { index(); var cur = V.ganttFrom || (function () { var t = addDays(vnToday(), -21), w = new Date(t + 'T00:00:00Z').getUTCDay(); return addDays(t, w === 0 ? -6 : 1 - w); })(); V.ganttFrom = addDays(cur, d); } render(); };
  window.pm47SprintYear = function (y) { V.sprintYear = Number(y); go(); };
  window.pm47OpenSprint = function (id) { V.sprintSel = id; var s = sprintById(id); if (s && s.year) V.sprintYear = s.year; V.tab = 'sprints'; go(); setTimeout(function () { var el = document.querySelector('.pm47-sphead'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60); };
  window.pm47SetSprint = function (id) { V.sprintSel = id; go(); };
  window.pm47SprintTasks = function (id) { V.tab = 'tasks'; var tv = TV('tasks'); tv.view = 'all'; tv.filters = { sprint: (sprintById(id) || {}).name || '' }; tv.layout = 'grid'; go(); };
  window.pm47RowClick = function (ev, tab, id) {
    var td = ev.target.closest('td.pm47-ed');
    if (td && td.classList.contains('editing')) return;
    if (td && !ev.target.closest('a,button,.pm47-ref,.pm47-tok')) { startEdit(td); return; }
    if (ev.target.closest('a,button,input,select')) return;
    if (OPEN[tab]) window[OPEN[tab]](id);
  };
  window.pm47NewEpic = function () {
    var ps = state.projects.filter(function (p) { return P().canManage(p) && ENDED.indexOf(p.stage) < 0; });
    if (!ps.length) { notice('Anh/chị chưa quản lý dự án nào đang mở để thêm Epic'); return; }
    G.modal('<div class="between"><h2>Thêm Epic</h2><button class="ghost" onclick="g32Close()">✕</button></div><label class="g32-label">Thuộc dự án<select class="field" id="pm47ne">' + ps.map(function (p) { return '<option value="' + E(p.id) + '">' + E((p.code ? p.code + ' · ' : '') + p.name) + '</option>'; }).join('') + '</select></label><div class="g32-actions"><button class="btn" onclick="var v=document.getElementById(\'pm47ne\').value;GOKU.closeModal();v38EditEpic(\'\',v)">Tiếp tục</button></div>');
  };
  window.pm47NewTask = function () { var f = TV('tasks').filters.project, p = f && state.projects.find(function (x) { return x.name === f; }); window.v38NewTask(p ? p.id : undefined); };
  window.pm47OpenEpic = function (id) { window.v38EditEpic(id); };

  // ---------- Sửa nhanh tại ô ----------
  function findRec(tab, id) { return tab === 'people' ? peopleList().find(function (u) { return String(u.id) === String(id); }) : rowsOf(tab).find(function (r) { return String(r.id) === String(id); }); }
  window.pm47Cell = function (td) { if (!td.classList.contains('editing')) startEdit(td); };
  function startEdit(td) {
    if (td.classList.contains('editing')) return;
    var parts = String(td.getAttribute('data-ed') || '').split('|'), tab = parts[0], id = parts[1], k = parts.slice(2).join('|');
    var r = findRec(tab, id); if (!r) return;
    var c = tab === 'people' ? { k: k, e: k === 'level' ? 'select' : k === 'directManager' ? 'user' : k === 'minCapability' ? 'num' : k === 'department' ? 'dept' : 'text', opts: function () { return X.levels.map(function (l) { return [l, l + ' · ' + (X.baseline[l] || 0) + ' điểm']; }); } } : colsOf(tab).find(function (x) { return x.k === k; });
    if (!c) return;
    var ek = c.ek || c.k, cur = r[ek]; if (cur == null) cur = '';
    var opt = function (list, sel, emptyLabel) { return '<option value="">' + E(emptyLabel || '—') + '</option>' + list.map(function (o) { return '<option value="' + E(o[0]) + '"' + (String(o[0]) === String(sel) ? ' selected' : '') + '>' + E(o[1]) + '</option>'; }).join(''); };
    var html;
    if (c.e === 'select') html = '<select>' + opt(c.opts(), cur) + '</select>';
    else if (c.e === 'user') { var ns = names(); if (cur && ns.indexOf(cur) < 0) ns.unshift(cur); html = '<select>' + opt(ns.map(function (n) { return [n, n]; }), cur, '— Chưa chọn —') + '</select>'; }
    else if (c.e === 'sprint') html = '<select>' + opt(sprintOpts(cur), cur, '— Không gán (tự theo deadline) —') + '</select>';
    else if (c.e === 'parent') { var p = projectOfTask(r); html = '<select>' + opt(state.pmTasks.filter(function (x) { return x.tag === 'User Story' && x.id !== r.id && projectOfTask(x) === p; }).map(function (x) { return [x.id, x.task]; }), cur) + '</select>'; }
    else if (c.e === 'dept') { var ds = Array.from(new Set((X.teams || []).map(function (t) { return t.name; }).concat(M().TEAMS, peopleList().map(function (u) { return u.department; })).filter(Boolean))); html = '<select>' + opt(ds.map(function (d) { return [d, d]; }), cur) + '</select>'; }
    else if (c.e === 'date') html = '<input type="date" value="' + E(d10(cur)) + '">';
    else if (c.e === 'num') html = '<input type="number" min="0" step="0.5" value="' + E(cur) + '">';
    else html = '<input type="text" value="' + E(cur) + '">';
    td.classList.add('editing'); td.innerHTML = '<div class="pm47-editor">' + html + '</div>';
    var el = td.querySelector('input,select'); if (!el) return;
    var done = false;
    var finish = function (commitIt) { if (done) return; done = true; if (commitIt && String(el.value) !== String(c.e === 'date' ? d10(cur) : cur)) commitCell(tab, id, ek, el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value.trim()); else render(); };
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); finish(true); } if (e.key === 'Escape') finish(false); });
    el.addEventListener('blur', function () { setTimeout(function () { finish(true); }, 0); });
    if (el.tagName === 'SELECT') el.addEventListener('change', function () { finish(true); });
    el.focus(); if (el.select && el.type === 'text') el.select();
  }
  function commitCell(tab, id, k, v) {
    if (tab === 'people') { savePerson(id, k, v); return; }
    var list = tab === 'projects' ? 'projects' : tab === 'epics' ? 'pmEpics' : 'pmTasks';
    var r = rowsOf(tab).find(function (x) { return String(x.id) === String(id); }); if (!r) return;
    if (!canEditCell(tab, r, k)) { notice('Anh/chị không có quyền sửa trường này'); render(); return; }
    if (tab === 'projects' && k === 'stage') { moveProject(r, v); return; }
    if (tab === 'tasks' && k === 'status') { moveTask(r, v); return; }
    var x = clone(r); x[k] = v; x.updatedAt = new Date().toISOString(); x.updatedBy = P().me();
    if (tab === 'projects' && k === 'pm') x.account = x.account || v;
    if (tab === 'epics' && k === 'status' && v === 'Completed' && !x.actualFinish) x.actualFinish = vnToday();
    if (tab === 'tasks' && k === 'parentId' && v) { var par = state.pmTasks.find(function (t) { return String(t.id) === String(v); }); if (par && !x.epicId) x.epicId = par.epicId || ''; }
    P().commit(list, x); save(); render();
  }
  function moveProject(p, to) {
    var x = clone(p), from = p.stage || 'Not Started', S0 = M().PROJECT_STAGES; if (!to || from === to) { render(); return false; }
    if (['In Progress', 'UAT', 'Done'].indexOf(to) >= 0 && !x.actualStart) x.actualStart = vnToday();
    if (['UAT', 'Done'].indexOf(to) >= 0 && from === 'UAT' && !x.actualFinish) x.actualFinish = vnToday();
    if (to !== 'Canceled') { var miss = P().missing(M().PROJECT_RULES, from, x, { epicCount: P().epicsOf(p).length }); if (miss.length) { notice('Chưa chuyển sang "' + P().stageOf(S0, to).label + '": còn thiếu ' + miss.join(', ')); render(); return false; } }
    if (to === 'Done' && !x.actualFinish) x.actualFinish = vnToday();
    x.stage = to; if (to === 'In Progress') x.status = 'Đang triển khai'; if (to === 'Done') x.status = 'Hoàn thành'; if (to === 'Canceled') x.status = 'Đã huỷ';
    x.history = (x.history || []).concat([{ at: new Date().toISOString(), by: P().me(), text: from + ' → ' + to }]).slice(-50);
    x.updatedAt = new Date().toISOString(); x.updatedBy = P().me();
    P().commit('projects', x); save(); render(); notice('Dự án chuyển sang "' + P().stageOf(S0, to).label + '"'); return true;
  }
  function moveTask(t, to) {
    var x = clone(t), from = t.status || 'Backlog', order = M().TASK_STAGES.map(function (s) { return s.id; }); if (!to || from === to) { render(); return false; }
    var a = order.indexOf(from), b = order.indexOf(to);
    if (b >= order.indexOf('In Progress') && to !== 'Canceled' && !x.actualStart) x.actualStart = vnToday();
    if (to === 'Done' && !x.actualFinish) x.actualFinish = vnToday();
    if (to !== 'Canceled' && b > a) {
      var kind = P().isUS(x) ? 'us' : 'task', miss = P().transMissing(kind, from, to, x, P().ctxOf(kind, x));
      if (miss.length) { notice('Chưa chuyển sang "' + P().stageOf(M().TASK_STAGES, to).label + '": còn thiếu ' + miss.join(', ') + '. Mở task để bổ sung.'); render(); return false; }
    }
    x.status = to; x.statusHistory = (x.statusHistory || []).concat([{ at: new Date().toISOString(), by: P().me(), text: from + ' → ' + to }]).slice(-30);
    x.updatedAt = new Date().toISOString(); x.updatedBy = P().me();
    P().commit('pmTasks', x); save(); render(); notice('Task chuyển sang "' + P().stageOf(M().TASK_STAGES, to).label + '"'); return true;
  }
  window.pm47Drop = function (ev, tab, st) {
    ev.preventDefault(); var id = ev.dataTransfer.getData('text'); index();
    var r = rowsOf(tab).find(function (x) { return String(x.id) === String(id); }); if (!r) return;
    if (tab === 'projects') { if (!P().canManage(r)) { notice('Chỉ PM / Lead sản xuất / quản lý được chuyển dự án'); render(); return; } moveProject(r, st); }
    else if (tab === 'tasks') { if (!canEditCell('tasks', r, 'status')) { notice('Chỉ người được giao hoặc PM được chuyển task'); render(); return; } moveTask(r, st); }
    else { if (!canEditCell('epics', r, 'status')) { render(); return; } commitCell('epics', id, 'status', st); }
  };
  function savePerson(id, k, v) {
    if (!server) { notice('Cần chạy trên máy chủ để lưu hồ sơ nhân sự'); render(); return; }
    var body = {}; body[k] = v;
    G.api('/api/pm47/people/' + encodeURIComponent(id), { method: 'PUT', body: body }).then(function (r) {
      if (!r.ok) { notice((r.data && r.data.error) || 'Không lưu được'); render(); return; }
      X.people = X.people.map(function (u) { return String(u.id) === String(id) ? r.data.person : u; });
      if (G.users) G.users.forEach(function (u) { if (String(u.id) === String(id)) { u.level = r.data.person.level; u.prodTeam = r.data.person.department; } });
      render(); notice('Đã cập nhật hồ sơ ' + r.data.person.name);
    });
  }
  window.pm47EditTeam = function (id, hint) {
    var t = (X.teams || []).find(function (x) { return x.id === id; }) || { id: '', name: hint || '', department: hint || '', manager: '', group: '', color: hint ? teamColor(hint) : 'blue' };
    var ns = names();
    G.modal('<div class="between"><h2>' + (t.id ? 'Sửa team' : 'Thêm team') + '</h2><button class="ghost" onclick="g32Close()">✕</button></div><div class="g32-grid2">' +
      '<label class="g32-label">Tên team<input class="field" id="pm47t_name" value="' + E(t.name) + '" placeholder="vd: Web, 3D, Modeling"></label>' +
      '<label class="g32-label">Phòng ban<input class="field" id="pm47t_department" value="' + E(t.department) + '" placeholder="vd: Lập trình Web"></label>' +
      '<label class="g32-label">Manager / Lead<select class="field" id="pm47t_manager"><option value="">—</option>' + ns.map(function (n) { return '<option' + (n === t.manager ? ' selected' : '') + '>' + E(n) + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Màu<select class="field" id="pm47t_color">' + TEAM_COLORS.map(function (c) { return '<option' + (c === t.color ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label full">Group Report (tên nhóm / link)<input class="field" id="pm47t_group" value="' + E(t.group || '') + '"></label></div>' +
      '<p class="g32-muted">Thành viên team = nhân sự có "Phòng ban" trùng tên team hoặc phòng ban ở bảng Employee Masterdata.</p>' +
      '<div class="g32-actions">' + (t.id && X.can.admin ? '<button class="ghost danger" onclick="pm47DelTeam(' + Q(t.id) + ')">Xoá</button>' : '') + '<button class="btn" onclick="pm47SaveTeam(' + Q(t.id) + ')">Lưu team</button></div>');
  };
  window.pm47SaveTeam = function (id) {
    var v = function (k) { var el = document.getElementById('pm47t_' + k); return el ? el.value.trim() : ''; };
    var name = v('name'); if (!name) { notice('Nhập tên team'); return; }
    id = id || ('team_' + name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || Date.now().toString(36));
    G.api('/api/pm47/teams/' + encodeURIComponent(id), { method: 'PUT', body: { name: name, department: v('department'), manager: v('manager'), color: v('color'), group: v('group') } }).then(function (r) {
      if (!r.ok) { notice((r.data && r.data.error) || 'Không lưu được'); return; }
      X.teams = r.data.teams; G.closeModal(); render(); notice('Đã lưu team ' + name);
    });
  };
  window.pm47DelTeam = function (id) { G.api('/api/pm47/teams/' + encodeURIComponent(id), { method: 'DELETE' }).then(function (r) { if (r.ok) { X.teams = r.data.teams; G.closeModal(); render(); } else notice((r.data && r.data.error) || 'Không xoá được'); }); };

  // ---------- Cài đặt nhắc việc & Sprint (Admin / quản lý dự án) ----------
  function reminderForm(pfx, c, allowInherit) {
    var chk = function (k, label) { return '<label class="pm47-chk"><input type="checkbox" id="' + pfx + k + '"' + (c[k] !== false ? ' checked' : '') + '> ' + label + '</label>'; };
    return '<div class="pm47-remgrid">' + chk('enabled', '<b>Bật nhắc hạn</b>') +
      '<label class="g32-label">Giờ nhắc mỗi ngày<input class="field" type="time" id="' + pfx + 'time" value="' + E(c.time || '08:30') + '"></label>' +
      '<label class="g32-label">Nhắc trước hạn (ngày)<input class="field" type="number" min="0" max="30" id="' + pfx + 'daysBefore" value="' + E(c.daysBefore == null ? 1 : c.daysBefore) + '"></label>' +
      '<label class="g32-label">Khi quá hạn nhắc lại mỗi (ngày)<input class="field" type="number" min="1" max="30" id="' + pfx + 'overdueEvery" value="' + E(c.overdueEvery || 1) + '"></label>' +
      chk('dueToday', 'Nhắc đúng ngày đến hạn') + chk('repeatOverdue', 'Nhắc lại khi quá hạn (tắt = chỉ nhắc 1 lần)') + chk('notifyAssignee', 'Gửi người thực hiện task') + chk('notifyPM', 'Gửi PM dự án') + '<label class="pm47-chk"><input type="checkbox" id="' + pfx + 'notifyLead"' + (c.notifyLead ? ' checked' : '') + '> Gửi Lead sản xuất</label>' + (allowInherit ? '' : chk('tasks', 'Nhắc hạn task') + chk('projects', 'Nhắc deadline dự án')) + '</div>';
  }
  function readReminder(pfx, keys) {
    var o = {}; keys.forEach(function (k) { var el = document.getElementById(pfx + k); if (!el) return; o[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value; }); return o;
  }
  var REM_KEYS = ['enabled', 'time', 'daysBefore', 'overdueEvery', 'dueToday', 'repeatOverdue', 'notifyAssignee', 'notifyPM', 'notifyLead', 'tasks', 'projects'];
  window.pm47Settings = function () {
    var c = X.config.reminders || {}, y = Number(vnToday().slice(0, 4)), ys = X.config.sprints && X.config.sprints.yearStart || {};
    G.modal('<div class="between"><h2>Nhắc việc & Sprint</h2><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<h3 class="pm47-mh">' + IC.bell + ' Lịch nhắc hệ thống (mặc định cho mọi dự án)</h3><p class="g32-muted">Nhắc task / dự án sắp đến hạn và quá hạn qua hộp thông báo, thông báo đẩy điện thoại và trợ lý AI trên màn hình. PM có thể đặt lịch riêng trong từng dự án (tab Tổng quan).</p>' + reminderForm('pm47r_', c) +
      '<h3 class="pm47-mh">' + IC.sprint + ' Sprint tuần</h3><div class="g32-grid2">' + [y, y + 1].map(function (yy) { return '<label class="g32-label">Sprint_01_' + yy + ' bắt đầu<input class="field" type="date" id="pm47s_' + yy + '" value="' + E(ys[yy] || '') + '" placeholder="' + yy + '-01-01"></label>'; }).join('') + '</div><p class="g32-muted">Để trống = bắt đầu từ 01/01. Sprint chạy Thứ 2 → Chủ nhật, Sprint cuối năm dừng ở 31/12.</p>' +
      '<div class="g32-actions"><button class="ghost" onclick="pm47RunReminders()">' + IC.bell + ' Gửi nhắc ngay</button><button class="btn" onclick="pm47SaveSettings()">Lưu cài đặt</button></div>', true);
  };
  window.pm47SaveSettings = function () {
    var y = Number(vnToday().slice(0, 4)), ys = Object.assign({}, X.config.sprints && X.config.sprints.yearStart || {});
    [y, y + 1].forEach(function (yy) { var el = document.getElementById('pm47s_' + yy); if (el) { if (el.value) ys[yy] = el.value; else delete ys[yy]; } });
    G.api('/api/pm47/config', { method: 'PUT', body: { reminders: readReminder('pm47r_', REM_KEYS), sprints: { yearStart: ys } } }).then(function (r) {
      if (!r.ok) { notice((r.data && r.data.error) || 'Không lưu được'); return; }
      X.config = r.data.config; X.sprints = r.data.sprints; _spr = null; G.closeModal(); render(); notice('Đã lưu cài đặt nhắc việc & Sprint');
    });
  };
  window.pm47RunReminders = function () {
    G.api('/api/pm47/reminders/run', { method: 'POST', body: { time: '23:59' } }).then(function (r) {
      notice(r.ok ? (r.data.sent ? 'Đã gửi ' + r.data.sent + ' lời nhắc tới ' + r.data.users + ' người' : 'Không có việc mới cần nhắc hôm nay (đã nhắc rồi hoặc chưa đến hạn)') : ((r.data && r.data.error) || 'Không gửi được'));
    });
  };

  // ================= NGĂN KÉO CHI TIẾT DỰ ÁN =================
  window.pm47OpenProject = function (id) { drawer = { type: 'pm47project', id: id }; V.dtab = V.dtab || 'overview'; if (typeof page !== 'undefined' && page !== 'projects') { page = 'projects'; } render(); };
  window.pm47DTab = function (t) { V.dtab = t; render(); if (t === 'activity') loadAct(drawer.id); };
  function loadAct(pid) { if (!server) return; G.api('/api/pm47/activity/' + encodeURIComponent(pid)).then(function (r) { if (r.ok) { X.act[pid] = r.data.items; if (drawer && drawer.id === pid && V.dtab === 'activity') render(); } }); }
  window.pm47Comment = function (pid) {
    var el = document.getElementById('pm47cm'), t = el ? el.value.trim() : ''; if (!t) return;
    G.api('/api/pm47/activity/' + encodeURIComponent(pid), { method: 'POST', body: { text: t } }).then(function (r) { if (r.ok) { el.value = ''; loadAct(pid); notice('Đã gửi trao đổi'); } else notice((r.data && r.data.error) || 'Không gửi được'); });
  };
  window.pm47Stage = function (to) {
    var p = state.projects.find(function (x) { return String(x.id) === String(drawer.id); }); if (!p) return;
    if (V.dtab === 'overview' && document.getElementById('v38p_name')) window.v38ProjectStage(to); else { index(); moveProject(p, to); }
  };
  window.pm47SaveProject = function (id) {
    var p = state.projects.find(function (x) { return String(x.id) === String(id); }); if (!p) return;
    var own = document.getElementById('pm47rp_own');
    if (own) { if (own.checked) { var r = readReminder('pm47rp_', ['enabled', 'time', 'daysBefore', 'overdueEvery', 'dueToday', 'repeatOverdue', 'notifyAssignee', 'notifyPM', 'notifyLead']); r.daysBefore = Math.max(0, Math.min(30, Math.round(r.daysBefore) || 0)); r.overdueEvery = Math.max(1, Math.min(30, Math.round(r.overdueEvery) || 1)); if (!/^\d{2}:\d{2}$/.test(r.time)) r.time = '08:30'; p.reminder = r; } else delete p.reminder; }
    window.v38SaveProject(id);
  };
  function projectDrawer(id) {
    index();
    var p = IX.pById.get(String(id)); if (!p) return '';
    var ro = !P().canManage(p), s = pStats(p), eps = P().epicsOf(p), ts = IX.tByP.get(String(p.id)) || [], stage = P().stageOf(M().PROJECT_STAGES, p.stage);
    var miss = P().missing(M().PROJECT_RULES, p.stage || 'Not Started', p, { epicCount: eps.length });
    var tabs = [['overview', 'Tổng quan'], ['epics', 'Epic (' + eps.length + ')'], ['tasks', 'Task (' + ts.length + ')'], ['files', 'File & link'], ['activity', 'Hoạt động']];
    var deal = (state.deals || []).find(function (d) { return String(d.id) === String(p.dealId); });
    var body;
    if (V.dtab === 'epics') body = '<div class="pm47-dsec"><div class="between"><h3>Epic / Milestone</h3>' + (ro ? '' : '<button class="btn sm" onclick="v38EditEpic(\'\',' + Q(p.id) + ')">' + IC.plus + 'Epic</button>') + '</div>' + (eps.length ? '<div class="pm47-dlist">' + eps.map(function (e) { var es = eStats(e); return '<div class="pm47-ditem" onclick="v38EditEpic(' + Q(e.id) + ')"><div><b>' + E(e.name) + '</b><small>' + E(e.milestone || '') + (e.milestone ? ' · ' : '') + fmtD(e.begin) + ' → ' + fmtD(e.deadline) + ' · ' + es.done + '/' + es.count + ' task · ' + es.velocity + '/' + es.total + ' điểm</small></div>' + chip(P().EPIC_VN[e.status || 'Not Started'], EPIC_C[e.status || 'Not Started'], 'sm') + '<div class="pm47-dprog">' + bar(es.progress) + '</div></div>'; }).join('') + '</div>' : '<p class="pm47-muted">Chia dự án thành các Epic (giai đoạn / hạng mục bàn giao) trước khi giao task.</p>') + '</div>';
    else if (V.dtab === 'tasks') {
      var roots = ts.filter(function (t) { return !t.parentId || !ts.some(function (x) { return String(x.id) === String(t.parentId); }); });
      var line = function (t, d) { var sp = sprintOfTask(t); return '<div class="pm47-ditem' + (d ? ' child' : '') + (lateT(t) ? ' late' : '') + '" onclick="v38OpenTask(' + Q(t.id) + ')"><div><b>' + (t.tag === 'User Story' ? '<span class="pm47-us">US</span>' : '') + E(t.task || 'Task') + '</b><small>' + E(t.assignee || 'Chưa giao') + (t.point ? ' · ' + num(t.point) + ' điểm' : '') + (sp ? ' · ' + E(sp.name.replace(/ \(.*/, '')) : '') + (d10(t.deadline) ? ' · hạn ' + fmtD(t.deadline) : '') + '</small></div>' + stageChip(M().TASK_STAGES, t.status || 'Backlog') + '</div>'; };
      body = '<div class="pm47-dsec"><div class="between"><h3>Task theo User Story</h3>' + (P().isMember(p) ? '<button class="btn sm" onclick="v38NewTask(' + Q(p.id) + ')">' + IC.plus + 'Task</button>' : '') + '</div>' + (ts.length ? '<div class="pm47-dlist">' + roots.map(function (t) { return line(t, 0) + (IX.kids.get(String(t.id)) || []).map(function (k) { return line(k, 1); }).join(''); }).join('') + '</div><button class="ghost sm" onclick="closeDrawer();pm47GoFilter(\'tasks\',\'project\',' + Q(p.name) + ')">Mở ở bảng Task →</button>' : '<p class="pm47-muted">Chưa có task.</p>') + '</div>';
    } else if (V.dtab === 'files') {
      var res = ts.filter(function (t) { return t.resultLink || (t.resultImages || []).length || /^https?:/.test(t.result || ''); });
      body = '<div class="pm47-dsec"><h3>Link dự án</h3><div class="pm47-links">' + [['drive', 'Thư mục Drive', IC.folder], ['brief', 'Link Brief', IC.link], ['groupChat', 'Nhóm chat (Lark / Zalo)', IC.chat]].filter(function (f) { return !(f[0] === 'brief' && P().hideBrief && P().hideBrief()); }).map(function (f) { return '<div class="pm47-lk">' + f[2] + '<div><small>' + f[1] + '</small>' + (p[f[0]] ? link(p[f[0]], p[f[0]]) : '<span class="pm47-muted">Chưa có</span>') + '</div></div>'; }).join('') + '</div><h3>Sản phẩm bàn giao</h3><div class="pm47-deliv">' + (p.deliverables ? E(p.deliverables).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>').replace(/\n/g, '<br>') : '<span class="pm47-muted">Chưa nhập sản phẩm bàn giao.</span>') + '</div>' +
        '<h3>Kết quả task (' + res.length + ')</h3>' + (res.length ? '<div class="pm47-dlist">' + res.map(function (t) { var im = (t.resultImages || []).filter(function (u) { return /^https?:\/\//i.test(u); }); return '<div class="pm47-ditem" onclick="v38OpenTask(' + Q(t.id) + ')"><div><b>' + E(t.task) + '</b><small>' + (t.resultLink ? link(t.resultLink) : /^https?:/.test(t.result || '') ? link(t.result) : '') + '</small>' + (im.length ? '<span class="pm47-thumbs">' + im.slice(0, 5).map(function (u) { return '<img src="' + E(u) + '" alt="" loading="lazy" referrerpolicy="no-referrer">'; }).join('') + '</span>' : '') + '</div></div>'; }).join('') + '</div>' : '<p class="pm47-muted">Chưa có link / ảnh kết quả.</p>') + (ro ? '' : '<p class="pm47-legend">Sửa link Drive, Brief, Nhóm chat, Sản phẩm bàn giao ở tab Tổng quan.</p>') + '</div>';
    } else if (V.dtab === 'activity') {
      var ev = [];
      (p.history || []).forEach(function (h) { ev.push({ at: h.at, by: h.by, text: 'Dự án: ' + h.text, k: 'stage' }); });
      ts.forEach(function (t) { (t.statusHistory || []).forEach(function (h) { ev.push({ at: h.at, by: h.by, text: (t.task || 'Task') + ': ' + h.text, k: 'task' }); }); });
      (X.act[p.id] || []).forEach(function (a) { ev.push({ at: String(a.createdAt).replace(' ', 'T') + 'Z', by: a.userName, text: a.text, k: 'comment' }); });
      if (p.createdAt) ev.push({ at: p.createdAt, by: p.createdBy, text: 'Tạo dự án' + (p.createdByWorkflow ? ' tự động khi Cơ hội chốt' : ''), k: 'stage' });
      ev.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
      body = '<div class="pm47-dsec"><h3>Trao đổi & lịch sử</h3>' + (server ? '<div class="pm47-cbox"><textarea class="field" id="pm47cm" rows="2" placeholder="Ghi chú, cập nhật cho PM và thành viên dự án…"></textarea><button class="btn sm" onclick="pm47Comment(' + Q(p.id) + ')">Gửi</button></div>' : '') +
        (ev.length ? '<ol class="pm47-feed">' + ev.slice(0, 120).map(function (x) { return '<li class="k-' + x.k + '">' + av(x.by, true) + '<div><b>' + E(x.by || 'Hệ thống') + '</b> <small>' + E(x.at ? new Date(x.at).toLocaleString('vi-VN') : '') + '</small><p>' + E(x.text) + '</p></div></li>'; }).join('') + '</ol>' : '<p class="pm47-muted">Chưa có hoạt động.</p>') + '</div>';
    } else {
      var rem = p.reminder || null, sys = X.config.reminders || {};
      body = (miss.length && !stage.end ? '<div class="pm47-need">' + IC.warn + ' Để chuyển giai đoạn sau cần: <b>' + miss.map(E).join(', ') + '</b></div>' : '') +
        (ro ? '<p class="pm47-ro">Anh/chị đang xem. PM, Lead sản xuất hoặc quản lý mới sửa được thông tin dự án.</p>' : '') +
        '<div class="formgrid pm47-form">' + P().PF.map(function (f) { return P().field('v38p_', f, p[f[0]], ro); }).join('') +
        '<div class="full"><label>Dịch vụ</label>' + P().checks('v38p_services', M().SERVICES.concat((p.services || []).filter(function (x) { return M().SERVICES.indexOf(x) < 0; })), p.services, ro) + '</div>' +
        '<div class="full"><label>Nhân sự tham gia</label>' + P().checks('v38p_members', names().concat((p.members || []).filter(function (m) { return names().indexOf(m) < 0; })), p.members, ro) + '</div></div>' +
        '<details class="pm47-remproj"' + (rem ? ' open' : '') + '><summary>' + IC.bell + ' Nhắc hạn cho dự án này ' + (rem ? chip('Lịch riêng', 'blue', 'sm') : chip('Theo hệ thống · ' + (sys.enabled === false ? 'tắt' : (sys.time || '08:30') + ', trước ' + (sys.daysBefore == null ? 1 : sys.daysBefore) + ' ngày'), 'gray', 'sm')) + '</summary>' +
        (ro ? '<p class="pm47-muted">' + (rem ? 'Lịch riêng: ' + (rem.enabled === false ? 'đã tắt' : E(rem.time) + ', trước hạn ' + rem.daysBefore + ' ngày' + (rem.repeatOverdue !== false ? ', nhắc lại khi quá hạn' : '')) : 'Dùng lịch nhắc mặc định của hệ thống.') + '</p>' : '<label class="pm47-chk"><input type="checkbox" id="pm47rp_own"' + (rem ? ' checked' : '') + ' onchange="this.closest(\'details\').querySelector(\'.pm47-remgrid\').classList.toggle(\'off\',!this.checked)"> Đặt lịch riêng (bỏ chọn = theo mặc định hệ thống)</label>' + reminderForm('pm47rp_', Object.assign({}, sys, rem || {}), true).replace('pm47-remgrid', 'pm47-remgrid' + (rem ? '' : ' off'))) + '</details>' +
        (ro ? '' : '<div class="btnrow pm47-actions"><button class="btn" onclick="pm47SaveProject(' + Q(p.id) + ')">' + IC.save + 'Lưu dự án</button>' + (P().isManager() && !ts.length ? '<button class="ghost danger" onclick="v38DeleteProject(' + Q(p.id) + ')">Xoá dự án</button>' : '') + '</div>');
    }
    return '<div class="drawerbg" onclick="if(event.target===this)closeDrawer()"><aside class="drawer pm47-drawer"><div class="pm47-dhead"><div><small class="pm47-eyebrow">DỰ ÁN ' + E(p.code || '') + (p.customer ? ' · ' + E(p.customer) : '') + '</small><h2>' + E(p.name) + '</h2><div class="pm47-dchips">' + chip(stage.label, stage.color) + chip(CAT_VN(p.category || ''), isClient(p) ? 'blue' : 'teal', 'sm') + (p.priority ? chip(P().PRI_VN[p.priority] || p.priority, PRI_C[p.priority], 'sm') : '') + (lateP(p) ? chip('Quá deadline', 'red', 'sm') : '') + (deal ? '<span class="pm47-muted">Cơ hội: ' + E((deal.quote ? deal.quote + ' · ' : '') + deal.name) + '</span>' : '') + '</div></div><button class="ghost" onclick="closeDrawer()" aria-label="Đóng">' + IC.close + '</button></div>' +
      '<div class="pm47-steps">' + M().PROJECT_STAGES.map(function (st) { return '<button class="' + (st.id === stage.id ? 'on c-' + st.color : '') + '"' + (ro ? ' disabled' : ' onclick="pm47Stage(' + Q(st.id) + ')"') + '>' + E(st.label) + '</button>'; }).join('') + '</div>' +
      '<div class="pm47-dkpi"><div><small>Tiến độ</small><b>' + pc(s.progress) + '</b>' + bar(s.progress, '', true) + '</div><div><small>Task</small><b>' + s.done + '/' + s.count + '</b><em>' + s.overdue + ' quá hạn</em></div><div><small>Điểm</small><b>' + s.velocity + '/' + s.total + '</b><em>Velocity / Total</em></div><div><small>Deadline</small><b>' + (fmtD(p.deadline) || '—') + '</b><em>' + (d10(p.deadline) && ENDED.indexOf(p.stage) < 0 ? (diffDays(d10(p.deadline), vnToday()) < 0 ? 'quá ' + (-diffDays(d10(p.deadline), vnToday())) + ' ngày' : 'còn ' + diffDays(d10(p.deadline), vnToday()) + ' ngày') : '') + '</em></div><div><small>PM</small>' + av(p.pm) + '</div></div>' +
      '<div class="pm47-dtabs">' + tabs.map(function (t) { return '<button class="' + (V.dtab === t[0] ? 'on' : '') + '" onclick="pm47DTab(' + Q(t[0]) + ')">' + t[1] + '</button>'; }).join('') + '</div>' + body + (G.pmTransBox && !ro ? G.pmTransBox('project', p) : '') + '</aside></div>';
  }
  var baseDrawer = window.drawDrawer;
  window.drawDrawer = function () { if (drawer && drawer.type === 'pm47project') return projectDrawer(drawer.id); return baseDrawer.apply(this, arguments); };
  try { drawDrawer = window.drawDrawer; } catch (e) {}
  // Các nơi khác mở dự án theo kiểu cũ (v38project) → ngăn kéo mới
  var baseOpen = window.v38OpenProject;
  window.v38OpenProject = function (id) { V.dtab = 'overview'; return window.pm47OpenProject(id); };
  if (typeof window.closeDrawer === 'function') {
    var baseClose = window.closeDrawer;
    window.closeDrawer = function () { if (drawer && drawer.type === 'pm47project') { drawer = null; render(); return; } return baseClose.apply(this, arguments); };
    try { closeDrawer = window.closeDrawer; } catch (e) {}
  }
  // Ngăn kéo task (v38): ảnh kết quả, task con của User Story
  function enhanceTaskDrawer() {
    if (typeof drawer === 'undefined' || !drawer || drawer.type !== 'v38task') return;
    var dr = document.querySelector('.v38-drawer'); if (!dr || dr.querySelector('.pm47-timg')) return;
    var t = state.pmTasks.find(function (x) { return String(x.id) === String(drawer.id); }); if (!t) return;
    index();
    var can = canEditCell('tasks', t, 'resultImages'), imgs = (t.resultImages || []).filter(function (u) { return /^https?:\/\//i.test(u); });
    var box = document.createElement('div'); box.className = 'pm47-timg';
    var kids = IX.kids.get(String(t.id)) || [];
    box.innerHTML = '<h3 class="v37-h">' + IC.img + ' Ảnh kết quả (Result Attachment)</h3>' + (imgs.length ? '<div class="pm47-thumbs big">' + imgs.map(function (u, i) { return '<span><a href="' + E(u) + '" target="_blank" rel="noopener"><img src="' + E(u) + '" alt="" referrerpolicy="no-referrer"></a>' + (can ? '<button title="Bỏ ảnh" onclick="pm47ImgDel(' + Q(t.id) + ',' + i + ')">×</button>' : '') + '</span>'; }).join('') + '</div>' : '<p class="pm47-muted">Chưa có ảnh.</p>') +
      (can && !t._new ? '<div class="pm47-imgadd"><input class="field" id="pm47img" placeholder="Dán link ảnh (https://…) – Drive, Lark, ảnh chụp màn hình đã tải lên"><button class="ghost" onclick="pm47ImgAdd(' + Q(t.id) + ')">Thêm ảnh</button></div>' : '') +
      (kids.length ? '<h3 class="v37-h">Task con của User Story (' + kids.length + ')</h3><div class="pm47-dlist">' + kids.map(function (k) { return '<div class="pm47-ditem" onclick="v38OpenTask(' + Q(k.id) + ')"><div><b>' + E(k.task) + '</b><small>' + E(k.assignee || 'Chưa giao') + (k.point ? ' · ' + num(k.point) + ' điểm' : '') + '</small></div>' + stageChip(M().TASK_STAGES, k.status || 'Backlog') + '</div>'; }).join('') + '</div>' : '');
    var anchor = dr.querySelector('.btnrow'); if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(box, anchor.nextSibling); else dr.appendChild(box);
  }
  window.pm47ImgAdd = function (id) {
    var el = document.getElementById('pm47img'), u = el ? el.value.trim() : ''; if (!/^https?:\/\/\S+$/i.test(u)) { notice('Nhập link ảnh bắt đầu bằng https://'); return; }
    var t = state.pmTasks.find(function (x) { return String(x.id) === String(id); }); if (!t) return;
    var x = clone(t); x.resultImages = (x.resultImages || []).concat([u]).slice(0, 30); x.updatedAt = new Date().toISOString(); x.updatedBy = P().me();
    P().commit('pmTasks', x); save(); render(); notice('Đã thêm ảnh kết quả');
  };
  window.pm47ImgDel = function (id, i) { var t = state.pmTasks.find(function (x) { return String(x.id) === String(id); }); if (!t) return; var x = clone(t); x.resultImages = (x.resultImages || []).filter(function (u, j) { return j !== i; }); P().commit('pmTasks', x); save(); render(); };

  // ================= NHẮC VIỆC CHO TRỢ LÝ AI TRÊN MÀN HÌNH =================
  function assistantJobs() {
    if (!Array.isArray(state.pmTasks) || !Array.isArray(state.projects)) return [];
    index();
    var t0 = vnToday(), days = Math.max(1, num(X.config.reminders && X.config.reminders.daysBefore) || 1), out = [];
    var when = function (d) { return d < 0 ? '⚠ Quá hạn ' + (-d) + ' ngày · ' : d === 0 ? '⏰ Hạn hôm nay · ' : d === 1 ? '⏰ Hạn ngày mai · ' : d <= days ? '⏰ Còn ' + d + ' ngày · ' : ''; };
    state.pmTasks.forEach(function (t) {
      if (t._new || !isMe(t.assignee) || ENDED.indexOf(t.status) >= 0) return;
      var dl = d10(t.deadline), d = dl ? diffDays(dl, t0) : null, p = projectOfTask(t);
      out.push({ text: (d == null ? '' : when(d)) + (t.tag === 'User Story' ? 'User Story: ' : 'Task dự án: ') + (t.task || '') + (p ? ' (' + (p.code || p.name) + ')' : ''), due: dl ? dl + 'T17:00' : '', hot: d != null && d <= days, pm47: { kind: 'task', id: t.id, d: d } });
    });
    state.projects.forEach(function (p) {
      if (ENDED.indexOf(p.stage) >= 0 || !(isMe(p.pm) || isMe(p.productionLead))) return;
      var dl = d10(p.deadline), d = dl ? diffDays(dl, t0) : null;
      if (d != null && d <= days) out.push({ text: when(d) + 'Dự án ' + (p.code ? p.code + ' · ' : '') + p.name + ' – deadline ' + fmtD(dl), due: dl + 'T17:00', hot: true, pm47: { kind: 'project', id: p.id, d: d } });
      if (isMe(p.pm) && (X.config.reminders || {}).notifyPM === true) { /* V5.2: mặc định chỉ nhắc người được giao task */ var lt = (IX.tByP.get(String(p.id)) || []).filter(function (t) { return lateT(t) && !isMe(t.assignee); }); if (lt.length) out.push({ text: '⚠ ' + lt.length + ' task quá hạn trong dự án ' + (p.code || p.name) + ' (anh/chị là PM)', due: d10(lt[0].deadline) + 'T17:00', hot: true, pm47: { kind: 'pm', id: p.id, d: -1 } }); }
    });
    return out;
  }
  // Dải nổi bật trên lời nhắc của trợ lý (robot): số việc dự án quá hạn / sắp đến hạn
  function noticeBadge() {
    var n = document.getElementById('v30-notice'); if (!n || n.querySelector('.pm47-bell')) return;
    var jobs = assistantJobs().filter(function (j) { return j.hot; }); if (!jobs.length) return;
    var late = jobs.filter(function (j) { return j.pm47.d < 0; }).length, soon = jobs.length - late;
    var el = document.createElement('button'); el.type = 'button'; el.className = 'pm47-bell' + (late ? ' late' : '');
    el.innerHTML = IC.bell + '<span><b>Dự án:</b> ' + (late ? late + ' việc quá hạn' : '') + (late && soon ? ' · ' : '') + (soon ? soon + ' sắp đến hạn' : '') + '</span><em>Xem →</em>';
    el.onclick = function () { V.tab = 'tasks'; var tv = TV('tasks'); tv.view = 'mine'; tv.filters = {}; tv.sort = { k: 'deadline', d: 1 }; tv.layout = 'grid'; persist(); goto('projects'); };
    var c = n.querySelector('.v30-notice-content'); if (c) c.insertBefore(el, c.firstChild); else n.appendChild(el);
  }
  G.pm47 = { sprints: sprintsAll, activeSprint: activeSprint, assistantJobs: assistantJobs, reload: function () { load(true); } };
  // V5.1: cho giao diện v51/projects.js dùng lại các phần của bản V4.7 (bảng base, Sprint, Đội & nhân sự, ngăn kéo dự án)
  G.pm47x = { V: V, TV: TV, X: X, IC: IC, index: index, ix: function () { return IX; }, load: load, persist: persist, dashPage: dashPage, tablePage: tablePage, sprintsPage: sprintsPage, peoplePage: peoplePage,
    stats: stats, pStats: pStats, eStats: eStats, chip: chip, stageChip: stageChip, bar: bar, av: av, avs: avs, link: link, dateCell: dateCell, sprintOfTask: sprintOfTask, activeSprint: activeSprint,
    teamColor: teamColor, hue: hue, TEAM_COLORS: TEAM_COLORS, EPIC_C: EPIC_C, PRI_C: PRI_C, lateT: lateT, lateP: lateP, d10: d10, fmtD: fmtD, diffDays: diffDays, vnToday: vnToday, names: names, Q: Q,
    projectDrawer: projectDrawer, moveProject: moveProject, moveTask: moveTask, canEditCell: canEditCell, isClient: isClient };

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () { try { enhanceTaskDrawer(); noticeBadge(); } catch (e) { console.error('[pm47]', e); } });
  if (server) setTimeout(function () { load(); }, 1500);
})();
