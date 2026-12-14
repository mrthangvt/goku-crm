/* Goku CRM V5.1 · Quản lý dự án: Dự án → Epic → User Story → Task
   - Menu Dự án mở DANH SÁCH dự án (Bảng / Thẻ); bấm một dự án mới mở trang chi tiết: Cây công việc · Tài liệu & duyệt · Trao đổi.
   - Thêm cấp User Story (pmTask có tag "User Story"); Task con gắn US qua parentId (trường cũ). Task cũ gắn thẳng Epic vẫn hiện dưới Epic.
   - Mỗi cấp một màu (Tổng quan · Dự án · Epic · User Story · Task) dùng nhất quán cho tab, nhãn, hàng cây.
   - Ngăn chi tiết Dự án / Epic / US / Task có nút "Chuyển sang <bước kế tiếp>": đủ điều kiện mới bấm được, thiếu thì liệt kê.
     Quy tắc lấy từ máy chủ (/api/pm/meta → G.v38pm.M), máy chủ (server/pm.js checkPmWrite) vẫn chặn lại nếu thiếu.
   - Sprint, Đội & nhân sự, bảng Epic / Task (Kanban, Timeline, sửa tại ô) dùng lại phần V4.7 (G.pm47x). */
(function () {
  'use strict';
  var G = window.GOKU;
  var x = G.pm47x, P = G.v38pm;
  if (!x || !P) return;
  var server = G.mode === 'server', U = G.user || {};
  var E = G.esc, Q = x.Q, IC = x.IC, V = x.V;
  var M = function () { return P.M; };
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var num = function (v) { return Number(v) || 0; };
  var ENDED = ['Done', 'Canceled'];
  var isUS = P.isUS;

  // ---------- Màu theo cấp ----------
  var LV = { dash: 'Tổng quan', projects: 'Dự án', epics: 'Epic', us: 'User Story', tasks: 'Task', sprints: 'Sprint', people: 'Đội & nhân sự' };
  var LVK = { dash: 'dash', projects: 'project', epics: 'epic', us: 'us', tasks: 'task', sprints: 'sprint', people: 'people' };
  var S = function (b) { return '<svg class="pm47-ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + b + '</svg>'; };
  var IC2 = { us: S('<path d="M4 5h16M4 12h10M4 19h7"/><circle cx="19" cy="16" r="3"/>'), back: S('<path d="M15 6l-6 6 6 6"/>'), list: S('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'), cards: S('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'), edit: S('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'), arrow: S('<path d="M5 12h14M13 6l6 6-6 6"/>'), doc: S('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>'), tree: S('<path d="M4 4h6v5H4zM14 15h6v5h-6zM14 4h6v5h-6z"/><path d="M7 9v8h7M10 6.5h4"/>'), lock: S('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>') };
  var NAV_IC = { dash: IC.dash, projects: IC.project, epics: IC.epic, us: IC2.us, tasks: IC.task, sprints: IC.sprint, people: IC.team };
  var badge = function (k) { return '<span class="v51-badge k-' + k + '">' + (k === 'epic' ? 'EPIC' : k === 'us' ? 'US' : k === 'task' ? 'TASK' : 'DỰ ÁN') + '</span>'; };

  // ---------- Trạng thái xem ----------
  var LS = 'pm51-view-' + (U.id || 'demo');
  var W = { pid: '', dtab: 'tree', closed: {}, layout: 'table', q: '', stage: '', usq: '', usStage: '', usProject: '', usMine: false, ch: {}, act: {} };
  try { var sv = JSON.parse(localStorage.getItem(LS) || 'null'); if (sv && typeof sv === 'object') ['pid', 'dtab', 'closed', 'layout', 'stage', 'usStage', 'usProject', 'usMine'].forEach(function (k) { if (sv[k] !== undefined) W[k] = sv[k]; }); } catch (e) {}
  function persist() { try { localStorage.setItem(LS, JSON.stringify({ pid: W.pid, dtab: W.dtab, closed: W.closed, layout: W.layout, stage: W.stage, usStage: W.usStage, usProject: W.usProject, usMine: W.usMine })); } catch (e) {} x.persist(); }
  function go() { persist(); render(); }

  // ---------- Dữ liệu ----------
  var pById = function (id) { return (state.projects || []).find(function (p) { return String(p.id) === String(id); }); };
  var tById = function (id) { return (state.pmTasks || []).find(function (t) { return String(t.id) === String(id); }); };
  var eById = function (id) { return (state.pmEpics || []).find(function (e) { return String(e.id) === String(id); }); };
  var tasksOfP = function (p) { return ((x.ix() || x.index()).tByP.get(String(p.id)) || []).filter(function (t) { return !t._new; }); };
  var epicsOfP = function (p) { return P.epicsOf(p).slice().sort(function (a, b) { return String(a.begin || a.createdAt || '').localeCompare(String(b.begin || b.createdAt || '')); }); };
  /** Tiến độ theo số Task (không tính US, Task huỷ); dự án chỉ có US thì tính theo US */
  function prog(list) {
    var all = list.filter(function (t) { return t.status !== 'Canceled'; }), work = all.filter(function (t) { return !isUS(t); }), src = work.length ? work : all;
    var done = src.filter(function (t) { return t.status === 'Done'; }).length;
    return { n: src.length, done: done, pct: src.length ? done / src.length : 0, late: all.filter(x.lateT).length };
  }
  var stageOf = function (list, id) { return P.stageOf(list, id); };
  var chipStage = function (list, id) { var s = stageOf(list, id); return x.chip(s.label, s.color, 'v51-st'); };
  var listFor = function (kind) { return kind === 'project' ? M().PROJECT_STAGES : kind === 'epic' ? (M().EPIC_STAGES || []) : M().TASK_STAGES; };
  var canAdd = function (p) { return !!p && P.isMember(p) && ENDED.indexOf(p.stage) < 0; };
  var fmtD = x.fmtD, d10 = x.d10;
  var sortTasks = function (a, b) { return String(d10(a.deadline) || '9').localeCompare(String(d10(b.deadline) || '9')) || num(String(a.code || '').replace(/\D/g, '')) - num(String(b.code || '').replace(/\D/g, '')); };
  function bar(r, late) { var p = Math.round(100 * Math.max(0, Math.min(1, r || 0))); return '<span class="v51-bar' + (late ? ' late' : '') + '"><i style="width:' + p + '%"></i></span>'; }
  function dueTxt(d, done) { if (!d10(d)) return '<span class="pm47-muted">—</span>'; var df = x.diffDays(d10(d), x.vnToday()); var cls = done ? '' : df < 0 ? ' late' : df <= 1 ? ' soon' : ''; return '<span class="v51-due' + cls + '" title="' + (done ? '' : df < 0 ? 'Quá hạn ' + (-df) + ' ngày' : df === 0 ? 'Đến hạn hôm nay' : 'Còn ' + df + ' ngày') + '">' + fmtD(d) + '</span>'; }

  // ================= DANH SÁCH DỰ ÁN =================
  function listPage() {
    var q = low(W.q), all = (state.projects || []).filter(function (p) { return !p._new; });
    var list = all.filter(function (p) {
      if (W.stage === '__open' && ENDED.indexOf(p.stage) >= 0) return false;
      if (W.stage === '__mine' && !(P.isMe(p.pm) || P.isMe(p.productionLead) || P.isMe(p.sales) || (p.members || []).some(P.isMe))) return false;
      if (W.stage === '__late' && !x.lateP(p)) return false;
      if (W.stage && W.stage.charAt(0) !== '_' && (p.stage || 'Not Started') !== W.stage) return false;
      return !q || low([p.code, p.name, p.customer, p.pm, p.account, p.sales, p.productionLead, (p.services || []).join(' ')].join(' ')).indexOf(q) >= 0;
    }).sort(function (a, b) { return (ENDED.indexOf(a.stage) >= 0) - (ENDED.indexOf(b.stage) >= 0) || String(d10(a.deadline) || '9').localeCompare(String(d10(b.deadline) || '9')); });
    var opts = [['', 'Mọi trạng thái'], ['__open', 'Đang mở'], ['__mine', 'Dự án của tôi'], ['__late', 'Quá hạn bàn giao']].concat(M().PROJECT_STAGES.map(function (s) { return [s.id, s.label]; }));
    var tools = '<div class="v51-tools"><label class="v51-search">' + IC.search + '<input id="v51q" value="' + E(W.q) + '" placeholder="Tìm mã, tên dự án, khách hàng…" oninput="v51Q(this.value)" aria-label="Tìm dự án"></label>' +
      '<select class="v51-select" onchange="v51Set(\'stage\',this.value)" aria-label="Lọc trạng thái">' + opts.map(function (o) { return '<option value="' + E(o[0]) + '"' + (W.stage === o[0] ? ' selected' : '') + '>' + E(o[1]) + '</option>'; }).join('') + '</select>' +
      '<div class="v51-seg" role="group" aria-label="Kiểu hiển thị"><button class="' + (W.layout !== 'cards' ? 'on' : '') + '" onclick="v51Set(\'layout\',\'table\')">' + IC2.list + '<span>Bảng</span></button><button class="' + (W.layout === 'cards' ? 'on' : '') + '" onclick="v51Set(\'layout\',\'cards\')">' + IC2.cards + '<span>Thẻ</span></button></div></div>';
    var empty = '<div class="v51-empty">' + (all.length ? 'Không có dự án phù hợp bộ lọc.' : 'Chưa có dự án trong phạm vi của anh/chị. Dự án tự tạo khi Cơ hội chuyển "Chốt"' + (P.isManager() ? ', hoặc bấm "＋ Dự án".' : '.')) + '</div>';
    var body;
    if (!list.length) body = empty;
    else if (W.layout === 'cards') body = '<div class="v51-pcards">' + list.map(pCard).join('') + '</div>';
    else body = '<div class="v51-ptable" role="table"><div class="v51-prow v51-phead" role="row"><span>Dự án</span><span>Sản phẩm</span><span>Account / PM</span><span>Sales</span><span>Tiến độ</span><span>Tình trạng</span><span>Hạn bàn giao</span></div>' + list.map(pRow).join('') + '</div>';
    return '<section class="v51-card">' + tools + body + '<div class="v51-foot">' + list.length + ' / ' + all.length + ' dự án</div></section>';
  }
  function services(p) { var s = p.services || []; return s.length ? '<span class="v51-prod">' + E(s.slice(0, 2).join(' + ')) + (s.length > 2 ? ' +' + (s.length - 2) : '') + '</span>' : '<span class="pm47-muted">—</span>'; }
  function pRow(p) {
    var g = prog(tasksOfP(p)), late = x.lateP(p);
    return '<div class="v51-prow" role="row" tabindex="0" onclick="v51Open(' + Q(p.id) + ')" onkeydown="if(event.key===\'Enter\')v51Open(' + Q(p.id) + ')">' +
      '<span class="v51-pname" data-l="Dự án"><b>' + E(p.name || 'Dự án') + '</b><small>' + E([p.code, p.customer].filter(Boolean).join(' · ')) + '</small></span>' +
      '<span data-l="Sản phẩm">' + services(p) + '</span><span data-l="Account / PM">' + E(p.pm || p.account || '—') + '</span><span data-l="Sales">' + E(p.sales || '—') + '</span>' +
      '<span class="v51-pg" data-l="Tiến độ">' + bar(g.pct, late) + '<small>' + Math.round(g.pct * 100) + '% Task' + (g.n ? ' · ' + g.done + '/' + g.n : '') + '</small></span>' +
      '<span data-l="Tình trạng">' + chipStage(M().PROJECT_STAGES, p.stage || 'Not Started') + (p.blocker ? '<small class="v51-blk" title="Trở ngại chính">' + E(String(p.blocker).slice(0, 40)) + '</small>' : '') + '</span>' +
      '<span data-l="Hạn bàn giao">' + dueTxt(p.deadline, ENDED.indexOf(p.stage) >= 0) + '</span></div>';
  }
  function pCard(p) {
    var g = prog(tasksOfP(p)), late = x.lateP(p), eps = P.epicsOf(p).length, us = tasksOfP(p).filter(isUS).length;
    return '<article class="v51-pcard" tabindex="0" onclick="v51Open(' + Q(p.id) + ')" onkeydown="if(event.key===\'Enter\')v51Open(' + Q(p.id) + ')"><div class="v51-pc-h"><div><b>' + E(p.name || 'Dự án') + '</b><small>' + E([p.code, p.customer].filter(Boolean).join(' · ')) + '</small></div>' + chipStage(M().PROJECT_STAGES, p.stage || 'Not Started') + '</div>' +
      '<div class="v51-pc-s">' + services(p) + '</div><div class="v51-pc-pg">' + bar(g.pct, late) + '<b>' + Math.round(g.pct * 100) + '%</b></div>' +
      '<div class="v51-pc-m"><span>' + badge('epic') + ' ' + eps + '</span><span>' + badge('us') + ' ' + us + '</span><span>' + badge('task') + ' ' + g.done + '/' + g.n + '</span></div>' +
      '<dl class="v51-pc-d"><div><dt>Account / PM</dt><dd>' + E(p.pm || p.account || '—') + '</dd></div><div><dt>Sales</dt><dd>' + E(p.sales || '—') + '</dd></div><div><dt>Hạn bàn giao</dt><dd>' + dueTxt(p.deadline, ENDED.indexOf(p.stage) >= 0) + '</dd></div></dl></article>';
  }

  // ================= CHI TIẾT DỰ ÁN =================
  function detailPage(p) {
    var ts = tasksOfP(p), us = ts.filter(isUS), g = prog(ts), eps = P.epicsOf(p), st = stageOf(M().PROJECT_STAGES, p.stage || 'Not Started');
    var usDone = us.filter(function (t) { return t.status === 'Done'; }).length, epDone = eps.filter(function (e) { return e.status === 'Completed'; }).length;
    var acc = p.stage === 'Done' ? ['Đã nghiệm thu', p.actualFinish ? 'Hoàn thành ' + fmtD(p.actualFinish) : 'Dự án đã đóng'] : p.stage === 'UAT' ? ['Đang nghiệm thu', 'Chờ khách xác nhận bàn giao'] : p.stage === 'Canceled' ? ['Đã huỷ', 'Dự án dừng'] : ['Chưa đóng', g.n && g.done === g.n ? 'Task đã xong · sẵn sàng nghiệm thu' : (g.n - g.done) + ' Task chưa xong'];
    var tabs = [['tree', 'Cây công việc', IC2.tree], ['docs', 'Tài liệu & duyệt', IC2.doc], ['chat', 'Trao đổi', IC.chat]];
    if (!tabs.some(function (t) { return t[0] === W.dtab; })) W.dtab = 'tree';
    var crumb = '<nav class="v51-crumb" aria-label="Đường dẫn"><button onclick="v51Back()">' + IC2.back + 'Tất cả dự án</button><span>/</span><b>' + E(p.name || 'Dự án') + '</b><span>/</span><em>' + E(tabs.find(function (t) { return t[0] === W.dtab; })[1]) + '</em></nav>';
    var kpis = '<div class="v51-kpis">' +
      kpi('project', 'Tiến độ Task', Math.round(g.pct * 100) + '%', g.done + '/' + g.n + ' Task · tiến độ sản xuất', bar(g.pct, x.lateP(p))) +
      kpi('epic', 'Epic / Hạng mục', eps.length, epDone + ' hoàn thành · nhóm sản phẩm') +
      kpi('us', 'User Story', us.length, usDone + ' hoàn thành · gói việc / giai đoạn') +
      kpi('accept', 'Nghiệm thu', acc[0], acc[1]) + '</div>';
    var body = W.dtab === 'docs' ? docsPane(p, ts) : W.dtab === 'chat' ? chatPane(p) : treePane(p);
    return crumb + kpis + '<div class="v51-detail"><section class="v51-card v51-main"><div class="v51-dtabs" role="tablist">' + tabs.map(function (t) { return '<button role="tab" aria-selected="' + (W.dtab === t[0]) + '" class="' + (W.dtab === t[0] ? 'on' : '') + '" onclick="v51DTab(' + Q(t[0]) + ')">' + t[2] + t[1] + '</button>'; }).join('') + '</div>' + body + '</section>' + infoPanel(p, st) + '</div>';
  }
  function kpi(k, label, val, sub, extra) { return '<div class="v51-kpi k-' + k + '"><small>' + E(label) + '</small><strong>' + E(String(val)) + '</strong>' + (extra || '') + '<em>' + E(sub || '') + '</em></div>'; }
  function infoPanel(p, st) {
    var row = function (l, v) { return '<div class="v51-irow"><dt>' + E(l) + '</dt><dd>' + v + '</dd></div>'; };
    var can = P.canManage(p);
    return '<aside class="v51-card v51-info" aria-label="Thông tin triển khai"><h3>Thông tin triển khai</h3><dl>' +
      row('Khách hàng', E(p.customer || '—')) + row('Sales phụ trách', E(p.sales || '—')) + row('Account / PM', E(p.pm || p.account || '—')) + row('Lead sản xuất', E(p.productionLead || '—')) +
      row('Hạn bàn giao', dueTxt(p.deadline, ENDED.indexOf(p.stage) >= 0)) + row('Trạng thái dự án', x.chip(st.label, st.color, 'v51-st')) + (d10(p.actualFinish) ? row('Hoàn thành thực tế', G.pm54Fin ? G.pm54Fin(p, 'date') : fmtD(p.actualFinish)) : '') + row('Trở ngại chính', p.blocker ? '<span class="v51-blk2">' + E(p.blocker) + '</span>' : '<span class="pm47-muted">Không có</span>') + '</dl>' +
      (can ? '<button class="v51-btn ghost wide" onclick="v51Assign(' + Q(p.id) + ')">' + IC2.edit + 'Sửa phân công dự án</button>' : '') +
      '<button class="v51-btn ghost wide" onclick="v51Profile(' + Q(p.id) + ')">' + IC.open + (can ? 'Hồ sơ & chuyển giai đoạn' : 'Xem hồ sơ dự án') + '</button>' + (G.pm54NotifyBtn ? G.pm54NotifyBtn(p) : '') +
      (can ? transBox('project', p, true) : '') +
      '<p class="v51-hint">Sales bán hàng ≠ Account / PM triển khai. ' + (can ? 'PM, Lead sản xuất hoặc quản lý sửa phân công.' : 'Anh/chị đang xem – PM hoặc quản lý mới sửa được.') + '</p></aside>';
  }

  // ---------- Cây công việc ----------
  function treeData(p) {
    var ts = tasksOfP(p), eps = epicsOfP(p), eIds = new Set(eps.map(function (e) { return String(e.id); }));
    var usList = ts.filter(isUS), usIds = new Set(usList.map(function (u) { return String(u.id); }));
    var work = ts.filter(function (t) { return !isUS(t); });
    var kidsOf = function (u) { return work.filter(function (t) { return String(t.parentId) === String(u.id); }).sort(sortTasks); };
    var loose = function (t) { return !t.parentId || !usIds.has(String(t.parentId)); };
    var nodes = eps.map(function (e) {
      return { e: e, us: usList.filter(function (u) { return String(u.epicId) === String(e.id); }).sort(sortTasks).map(function (u) { return { u: u, kids: kidsOf(u) }; }), tasks: work.filter(function (t) { return loose(t) && String(t.epicId) === String(e.id); }).sort(sortTasks) };
    });
    var oUs = usList.filter(function (u) { return !u.epicId || !eIds.has(String(u.epicId)); }), oT = work.filter(function (t) { return loose(t) && (!t.epicId || !eIds.has(String(t.epicId))); });
    if (oUs.length || oT.length) nodes.push({ e: null, us: oUs.sort(sortTasks).map(function (u) { return { u: u, kids: kidsOf(u) }; }), tasks: oT.sort(sortTasks) });
    return nodes;
  }
  function teamsTxt(list) { var m = {}; list.forEach(function (t) { (t.team || []).forEach(function (k) { m[k] = 1; }); }); var k = Object.keys(m); return k.length > 1 ? 'Nhiều phòng' : k[0] || '—'; }
  function treePane(p) {
    var nodes = treeData(p), add = canAdd(p), mgr = P.canManage(p) && ENDED.indexOf(p.stage) < 0;
    var tools = '<div class="v51-ttools">' + (add ? '<button class="v51-btn" onclick="v51Add(' + Q(p.id) + ')">' + IC.plus + 'Thêm Epic / US / Task</button>' : '') + '<button class="v51-btn ghost" onclick="v51All(' + Q(p.id) + ',0)">Mở tất cả</button><button class="v51-btn ghost" onclick="v51All(' + Q(p.id) + ',1)">Thu gọn</button>' +
      '<span class="v51-legend">' + badge('epic') + 'Hạng mục' + badge('us') + 'Gói việc' + badge('task') + 'Công việc</span></div>';
    if (!nodes.length) return tools + '<div class="v51-empty">Chưa có Epic / công việc. ' + (mgr ? 'Bấm "Thêm Epic / US / Task" để chia dự án thành các hạng mục bàn giao.' : '') + '</div>';
    var rows = [];
    nodes.forEach(function (n) {
      var all = n.tasks.concat.apply(n.tasks, n.us.map(function (x0) { return [x0.u].concat(x0.kids); }));
      var g = prog(all), ek = n.e ? 'e:' + n.e.id : 'e:_none:' + p.id, closed = !!W.closed[ek];
      var est = n.e ? stageOf(M().EPIC_STAGES || [], n.e.status || 'Not Started') : null;
      rows.push('<div class="v51-tr lv-epic" role="row"><span class="v51-tn"><button class="v51-tw' + (closed ? '' : ' open') + '" onclick="v51Tog(' + Q(ek) + ')" aria-label="' + (closed ? 'Mở' : 'Thu gọn') + '">' + IC.chev + '</button>' + badge('epic') + '<b>' + E(n.e ? n.e.name || 'Epic' : 'Chưa phân Epic') + '</b>' + (n.e && mgr ? '<span class="v51-qadd"><button title="Thêm User Story vào Epic" onclick="v51New(\'us\',' + Q(p.id) + ',' + Q(n.e.id) + ')">＋US</button><button title="Thêm Task thẳng vào Epic" onclick="v51New(\'task\',' + Q(p.id) + ',' + Q(n.e.id) + ')">＋Task</button></span>' : '') + '</span>' +
        '<span class="v51-tc" data-l="Phòng thực hiện">' + E(teamsTxt(all)) + '</span><span class="v51-tc" data-l="Phụ trách · hạn">' + (n.e ? dueTxt(n.e.deadline, est && est.end) : '<span class="pm47-muted">—</span>') + '</span>' +
        '<span class="v51-tc" data-l="Trạng thái">' + (est ? x.chip(est.label, est.color, 'v51-st') : '<span class="pm47-muted">—</span>') + (n.e && d10(n.e.actualFinish) && G.pm54Fin ? G.pm54Fin(n.e, true) : '') + '</span><span class="v51-tc v51-pct" data-l="Tiến độ"><b>' + Math.round(g.pct * 100) + '%</b></span>' +
        '<span class="v51-tc v51-act">' + (n.e ? '<button class="v51-det" onclick="v51Detail(\'epic\',' + Q(n.e.id) + ')">Chi tiết ' + IC.open + '</button>' : '') + '</span></div>');
      if (closed) return;
      n.us.forEach(function (x0) {
        var u = x0.u, uk = 'u:' + u.id, uc = !!W.closed[uk], kd = x0.kids.filter(function (t) { return t.status !== 'Canceled'; }), kdone = kd.filter(function (t) { return t.status === 'Done'; }).length;
        rows.push('<div class="v51-tr lv-us' + (x.lateT(u) ? ' is-late' : '') + '" role="row"><span class="v51-tn d1">' + (x0.kids.length ? '<button class="v51-tw' + (uc ? '' : ' open') + '" onclick="v51Tog(' + Q(uk) + ')" aria-label="' + (uc ? 'Mở' : 'Thu gọn') + '">' + IC.chev + '</button>' : '<span class="v51-tw-sp"></span>') + badge('us') + '<span class="v51-nm">' + E(u.task || 'User Story') + '</span>' + (add ? '<span class="v51-qadd"><button title="Thêm Task vào User Story" onclick="v51New(\'task\',' + Q(p.id) + ',' + Q(u.epicId || '') + ',' + Q(u.id) + ')">＋Task</button></span>' : '') + '</span>' +
          '<span class="v51-tc" data-l="Phòng thực hiện">' + x0.kids.length + ' công việc</span><span class="v51-tc" data-l="Phụ trách · hạn">' + who(u) + '</span>' +
          '<span class="v51-tc" data-l="Trạng thái">' + chipStage(M().TASK_STAGES, u.status || 'Backlog') + '</span><span class="v51-tc v51-pct" data-l="Tiến độ"><b>' + (kd.length ? kdone + '/' + kd.length : u.status === 'Done' ? '100%' : '—') + '</b></span>' +
          '<span class="v51-tc v51-act"><button class="v51-det" onclick="v51Detail(\'us\',' + Q(u.id) + ')">Chi tiết ' + IC.open + '</button></span></div>');
        if (!uc) x0.kids.forEach(function (t) { rows.push(taskRow(t, 2)); });
      });
      n.tasks.forEach(function (t) { rows.push(taskRow(t, 1)); });
    });
    return tools + '<div class="v51-tree" role="table"><div class="v51-tr v51-th" role="row"><span>Hạng mục / Gói việc / Công việc</span><span>Phòng thực hiện</span><span>Phụ trách · hạn</span><span>Trạng thái</span><span>Tiến độ</span><span></span></div>' + rows.join('') + '</div>' +
      '<p class="v51-note"><b>Quy trình:</b> Dự án → Epic → User Story → Task. Task cũ gắn thẳng Epic vẫn hiển thị; một User Story chứa nhiều Task; dự án nhỏ không bắt buộc tạo User Story.</p>';
  }
  function who(t) { return '<span class="v51-who">' + (t.assignee ? '<span>' + E(t.assignee) + '</span>' : '<span class="pm47-muted">Chưa giao</span>') + dueTxt(t.deadline, ENDED.indexOf(t.status) >= 0) + '</span>'; }
  function taskRow(t, d) {
    var done = t.status === 'Done';
    return '<div class="v51-tr lv-task' + (x.lateT(t) ? ' is-late' : '') + '" role="row"><span class="v51-tn d' + d + '"><span class="v51-el">└</span>' + badge('task') + '<span class="v51-nm">' + E(t.task || 'Task') + '</span></span>' +
      '<span class="v51-tc" data-l="Phòng thực hiện">' + E((t.team || []).join(', ') || '—') + '</span><span class="v51-tc" data-l="Phụ trách · hạn">' + who(t) + '</span>' +
      '<span class="v51-tc" data-l="Trạng thái">' + chipStage(M().TASK_STAGES, t.status || 'Backlog') + '</span><span class="v51-tc v51-pct" data-l="Tiến độ"><b>' + (done ? '100%' : t.status === 'Canceled' ? '—' : t.point ? num(t.point) + 'đ' : '0%') + '</b></span>' +
      '<span class="v51-tc v51-act"><button class="v51-det" onclick="v51Detail(\'task\',' + Q(t.id) + ')">Chi tiết ' + IC.open + '</button></span></div>';
  }

  // ---------- Tài liệu & duyệt ----------
  function docsPane(p, ts) {
    var hb = P.hideBrief(), can = P.canManage(p);
    var links = [['drive', 'Thư mục Drive', IC.folder], ['brief', 'Link Brief', IC.link], ['groupChat', 'Nhóm chat (Lark / Zalo)', IC.chat]].filter(function (f) { return !(hb && f[0] === 'brief'); });
    var res = ts.filter(function (t) { return t.resultLink || (t.resultImages || []).length || /^https?:/.test(t.result || ''); });
    var waitUS = ts.filter(function (t) { return isUS(t) && t.status === 'In Progress'; });
    return '<div class="v51-docs"><h4>Link dự án</h4><div class="v51-links">' + links.map(function (f) { return '<div class="v51-lk">' + f[2] + '<div><small>' + f[1] + '</small>' + (p[f[0]] ? x.link(p[f[0]], p[f[0]]) : '<span class="pm47-muted">Chưa có</span>') + '</div></div>'; }).join('') +
      (hb ? '<div class="v51-lk muted">' + IC2.lock + '<div><small>Link Brief</small><span class="pm47-muted">Ẩn với nhân sự sản xuất – hỏi PM khi cần.</span></div></div>' : '') + '</div>' +
      '<h4>Sản phẩm bàn giao</h4><div class="v51-deliv">' + (p.deliverables ? E(p.deliverables).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>').replace(/\n/g, '<br>') : '<span class="pm47-muted">Chưa nhập sản phẩm bàn giao.</span>') + '</div>' +
      '<h4>Duyệt & nghiệm thu</h4>' + (can ? transBox('project', p, true) : '<p class="pm47-muted">Giai đoạn hiện tại: ' + chipStage(M().PROJECT_STAGES, p.stage || 'Not Started') + '</p>') +
      (waitUS.length ? '<div class="v51-wait"><small>User Story đang làm – chờ hoàn tất Task con để duyệt</small>' + waitUS.map(function (u) { return '<button class="v51-wi" onclick="v51Detail(\'us\',' + Q(u.id) + ')">' + badge('us') + E(u.task || '') + '<em>' + who(u) + '</em></button>'; }).join('') + '</div>' : '') +
      '<h4>Kết quả task (' + res.length + ')</h4>' + (res.length ? '<div class="v51-res">' + res.map(function (t) { var im = (t.resultImages || []).filter(function (u) { return /^https?:\/\//i.test(u); }); return '<div class="v51-ri" onclick="v51Detail(\'task\',' + Q(t.id) + ')">' + badge(isUS(t) ? 'us' : 'task') + '<div><b>' + E(t.task) + '</b><small>' + (t.resultLink ? x.link(t.resultLink) : /^https?:/.test(t.result || '') ? x.link(t.result) : '') + '</small>' + (im.length ? '<span class="pm47-thumbs">' + im.slice(0, 5).map(function (u) { return '<img src="' + E(u) + '" alt="" loading="lazy" referrerpolicy="no-referrer">'; }).join('') + '</span>' : '') + '</div></div>'; }).join('') + '</div>' : '<p class="pm47-muted">Chưa có link / ảnh kết quả.</p>') + '</div>';
  }

  // ---------- Trao đổi (nhóm chat của dự án) ----------
  function findChannel(p) {
    var pid = String(p.id);
    if (W.ch[pid] !== undefined || !window.GokuChat || !G.api) return;
    W.ch[pid] = 'loading';
    G.api('/api/chat/channels').then(function (r) {
      var list = r && r.ok && r.data && r.data.channels || [];
      var c = list.find(function (c0) { return String(c0.projectId || '') === pid || (c0.refType === 'project' && String(c0.refId) === pid); });
      W.ch[pid] = c ? { id: c.id, name: c.name, members: c.memberCount, archived: !!c.archived } : null;
      if (page === 'projects' && W.pid === pid && W.dtab === 'chat') render();
    }).catch(function () { W.ch[pid] = null; });
  }
  function loadAct(pid) {
    if (!server || W.act[pid] !== undefined) return;
    W.act[pid] = 'loading';
    G.api('/api/pm47/activity/' + encodeURIComponent(pid)).then(function (r) { W.act[pid] = r.ok ? r.data.items || [] : []; if (page === 'projects' && W.pid === pid && W.dtab === 'chat') render(); }).catch(function () { W.act[pid] = []; });
  }
  function chatPane(p) {
    findChannel(p); loadAct(String(p.id));
    var c = W.ch[String(p.id)], box;
    if (!window.GokuChat) box = '<div class="v51-chat off">' + IC.chat + '<div><b>Trò chuyện nội bộ chưa bật</b><small>Bản này chưa có phân hệ Trò chuyện. Ghi chú nhanh bên dưới vẫn gửi tới PM và thành viên dự án.</small></div></div>';
    else if (c === 'loading' || c === undefined) box = '<div class="v51-chat">' + IC.chat + '<div><b>Đang tìm nhóm chat của dự án…</b></div></div>';
    else if (!c) box = '<div class="v51-chat off">' + IC.chat + '<div><b>Dự án chưa có nhóm chat</b><small>Nhóm chat dự án được tạo tự động khi dự án có PM, hoặc anh/chị chưa là thành viên nhóm. ' + (P.canManage(p) ? 'Admin có thể đồng bộ nhóm dự án trong Trò chuyện → Cài đặt.' : 'Nhờ PM thêm vào nhóm.') + '</small></div></div>';
    else box = '<div class="v51-chat">' + IC.chat + '<div><b>' + E(c.name || 'Nhóm dự án') + '</b><small>' + (c.members ? c.members + ' thành viên · ' : '') + 'Trao đổi, gửi file, nhắc tên đồng đội ngay trong nhóm dự án.' + (c.archived ? ' (Nhóm đã lưu trữ)' : '') + '</small></div><button class="v51-btn" onclick="v51OpenChat(' + Q(c.id) + ')">Mở nhóm chat ' + IC2.arrow + '</button></div>';
    var ev = [];
    (p.history || []).forEach(function (h) { ev.push({ at: h.at, by: h.by, text: 'Dự án: ' + h.text, k: 'project' }); });
    tasksOfP(p).forEach(function (t) { (t.statusHistory || []).forEach(function (h) { ev.push({ at: h.at, by: h.by, text: (t.task || 'Task') + ': ' + h.text, k: isUS(t) ? 'us' : 'task' }); }); });
    P.epicsOf(p).forEach(function (e) { (e.history || []).forEach(function (h) { ev.push({ at: h.at, by: h.by, text: (e.name || 'Epic') + ': ' + h.text, k: 'epic' }); }); });
    var acts = Array.isArray(W.act[String(p.id)]) ? W.act[String(p.id)] : [];
    acts.forEach(function (a) { ev.push({ at: String(a.createdAt).replace(' ', 'T') + 'Z', by: a.userName, text: a.text, k: 'note' }); });
    ev.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    return box + (server ? '<div class="v51-cbox"><textarea class="field" id="v51cm" rows="2" placeholder="Ghi chú nhanh cho PM và thành viên dự án…"></textarea><button class="v51-btn" onclick="v51Comment(' + Q(p.id) + ')">Gửi ghi chú</button></div>' : '') +
      '<h4 class="v51-h4">Lịch sử dự án</h4>' + (ev.length ? '<ol class="v51-feed">' + ev.slice(0, 80).map(function (e) { return '<li class="k-' + e.k + '"><i></i><div><b>' + E(e.by || 'Hệ thống') + '</b> <small>' + E(e.at ? new Date(e.at).toLocaleString('vi-VN') : '') + '</small><p>' + E(e.text) + '</p></div></li>'; }).join('') + '</ol>' : '<p class="pm47-muted">Chưa có hoạt động.</p>');
  }

  // ================= USER STORY (bảng) =================
  function usPage() {
    var q = low(W.usq), all = (state.pmTasks || []).filter(function (t) { return isUS(t) && !t._new; });
    var projs = (state.projects || []).filter(function (p) { return all.some(function (u) { var x0 = P.projectOf(u); return x0 && x0.id === p.id; }); });
    var list = all.filter(function (u) {
      var p = P.projectOf(u);
      if (W.usProject && (!p || String(p.id) !== String(W.usProject))) return false;
      if (W.usStage === '__open' && ENDED.indexOf(u.status) >= 0) return false;
      if (W.usStage === '__late' && !x.lateT(u)) return false;
      if (W.usStage && W.usStage.charAt(0) !== '_' && (u.status || 'Backlog') !== W.usStage) return false;
      if (W.usMine && !P.isMe(u.assignee)) return false;
      return !q || low([u.task, u.code, u.assignee, p && p.name, p && p.code].join(' ')).indexOf(q) >= 0;
    }).sort(sortTasks);
    var opts = [['', 'Mọi trạng thái'], ['__open', 'Chưa xong'], ['__late', 'Quá hạn']].concat(M().TASK_STAGES.map(function (s) { return [s.id, s.label]; }));
    var kids = function (u) { return (state.pmTasks || []).filter(function (t) { return String(t.parentId) === String(u.id) && t.status !== 'Canceled' && !t._new; }); };
    var head = '<div class="v51-tools"><label class="v51-search">' + IC.search + '<input id="v51usq" value="' + E(W.usq) + '" placeholder="Tìm User Story, người phụ trách, dự án…" oninput="v51UQ(this.value)" aria-label="Tìm User Story"></label>' +
      '<select class="v51-select" onchange="v51Set(\'usProject\',this.value)" aria-label="Dự án"><option value="">Mọi dự án</option>' + projs.map(function (p) { return '<option value="' + E(p.id) + '"' + (String(W.usProject) === String(p.id) ? ' selected' : '') + '>' + E((p.code ? p.code + ' · ' : '') + p.name) + '</option>'; }).join('') + '</select>' +
      '<select class="v51-select" onchange="v51Set(\'usStage\',this.value)" aria-label="Trạng thái">' + opts.map(function (o) { return '<option value="' + E(o[0]) + '"' + (W.usStage === o[0] ? ' selected' : '') + '>' + E(o[1]) + '</option>'; }).join('') + '</select>' +
      '<div class="v51-seg"><button class="' + (!W.usMine ? 'on' : '') + '" onclick="v51Set(\'usMine\',false)">Tất cả</button><button class="' + (W.usMine ? 'on' : '') + '" onclick="v51Set(\'usMine\',true)">Của tôi</button></div>' +
      ((state.projects || []).some(canAdd) ? '<button class="v51-btn lv-us" onclick="v51PickProject(\'us\')">' + IC.plus + 'User Story</button>' : '') + '</div>';
    var rows = list.map(function (u) {
      var p = P.projectOf(u), e = eById(u.epicId), k = kids(u), kd = k.filter(function (t) { return t.status === 'Done'; }).length;
      return '<div class="v51-urow' + (x.lateT(u) ? ' is-late' : '') + '" tabindex="0" onclick="v51Detail(\'us\',' + Q(u.id) + ')" onkeydown="if(event.key===\'Enter\')v51Detail(\'us\',' + Q(u.id) + ')">' +
        '<span class="v51-pname" data-l="User Story">' + badge('us') + '<span><b>' + E(u.task || 'User Story') + '</b><small>' + E([u.code, p ? (p.code || p.name) : ''].filter(Boolean).join(' · ')) + '</small></span></span>' +
        '<span data-l="Epic">' + (e ? '<span class="v51-epicref">' + E(e.name) + '</span>' : '<span class="pm47-muted">—</span>') + '</span><span data-l="Người phụ trách">' + E(u.assignee || 'Chưa giao') + '</span>' +
        '<span data-l="Deadline">' + dueTxt(u.deadline, ENDED.indexOf(u.status) >= 0) + '</span><span class="v51-pg" data-l="Task con">' + bar(k.length ? kd / k.length : 0) + '<small>' + kd + '/' + k.length + ' Task</small></span>' +
        '<span data-l="Trạng thái">' + chipStage(M().TASK_STAGES, u.status || 'Backlog') + '</span></div>';
    }).join('');
    return '<section class="v51-card">' + head + (list.length ? '<div class="v51-utable"><div class="v51-urow v51-phead"><span>User Story</span><span>Epic</span><span>Người phụ trách</span><span>Deadline</span><span>Task con</span><span>Trạng thái</span></div>' + rows + '</div>' : '<div class="v51-empty">' + (all.length ? 'Không có User Story phù hợp.' : 'Chưa có User Story. Mở một dự án → "Thêm Epic / US / Task" để chia Epic thành các gói việc; dự án nhỏ có thể gắn Task thẳng vào Epic.') + '</div>') +
      '<div class="v51-foot">' + list.length + ' / ' + all.length + ' User Story · US có Deadline & người phụ trách, trợ lý nhắc khi sắp đến hạn</div></section>';
  }

  // ================= NÚT "CHUYỂN SANG <BƯỚC KẾ TIẾP>" =================
  var NEXT = function (kind) { return (M().STAGE_NEXT || {})[kind] || {}; };
  function simulate(kind, rec, to) {
    var r = JSON.parse(JSON.stringify(rec)), t0 = x.vnToday();
    if (kind === 'project') { if (['In Progress', 'UAT', 'Done'].indexOf(to) >= 0 && !r.actualStart) r.actualStart = t0; if (to === 'Done' && (rec.stage === 'UAT') && !r.actualFinish) r.actualFinish = t0; }
    if (kind === 'us' || kind === 'task') { if (['In Progress', 'Done'].indexOf(to) >= 0 && !r.actualStart) r.actualStart = t0; if (to === 'Done' && !r.actualFinish) r.actualFinish = t0; }
    return r;
  }
  function curOf(kind, rec) { return kind === 'project' ? rec.stage || 'Not Started' : kind === 'epic' ? rec.status || 'Not Started' : rec.status || 'Backlog'; }
  /** Hộp chuyển trạng thái: đủ điều kiện → nút sáng; thiếu → nút mờ + danh sách còn thiếu */
  function transBox(kind, rec, inline) {
    if (!rec || !rec.id || rec._new) return '';
    var cur = curOf(kind, rec), to = NEXT(kind)[cur], list = listFor(kind), cs = stageOf(list, cur);
    var inner;
    if (!to) inner = '<div class="v51-tx-row"><span class="v51-tx-l"><small>Trạng thái</small>' + x.chip(cs.label, cs.color, 'v51-st') + '</span><span class="v51-tx-end">' + (cs.end ? 'Đã ở bước cuối.' : 'Không có bước kế tiếp tự động.') + '</span></div>';
    else {
      var r = simulate(kind, liveRec(kind, rec), to), miss = P.transMissing(kind, cur, to, r, P.ctxOf(kind, r)), ts = stageOf(list, to);
      inner = '<div class="v51-tx-row"><span class="v51-tx-l"><small>Bước hiện tại</small>' + x.chip(cs.label, cs.color, 'v51-st') + '<i>' + IC2.arrow + '</i>' + x.chip(ts.label, ts.color, 'v51-st') + '</span>' +
        '<button class="v51-next c-' + E(ts.color) + '"' + (miss.length ? ' disabled aria-disabled="true"' : '') + ' onclick="v51Next(' + Q(kind) + ',' + Q(rec.id) + ',' + Q(to) + ')">Chuyển sang ' + E(ts.label) + ' ' + IC2.arrow + '</button></div>' +
        (miss.length ? '<div class="v51-miss"><small>Còn thiếu để chuyển bước:</small><ul>' + miss.map(function (m) { return '<li>' + E(m) + '</li>'; }).join('') + '</ul></div>' : '<div class="v51-ok">Đã đủ thông tin bắt buộc của bước "' + E(cs.label) + '".</div>');
    }
    return '<div class="v51-trans k-' + kind + (inline ? ' inline' : '') + '" data-kind="' + kind + '" data-id="' + E(rec.id) + '">' + inner + '</div>';
  }
  G.pmTransBox = function (kind, rec) { return transBox(kind, rec, false); };
  // Đọc giá trị đang nhập trên form (chưa lưu) để nút sáng ngay khi điền đủ
  function liveRec(kind, rec) {
    try {
      if (kind === 'project' && typeof drawer !== 'undefined' && drawer && drawer.type === 'pm47project' && String(drawer.id) === String(rec.id) && document.getElementById('v38p_name')) return P.readProject(rec);
      if ((kind === 'us' || kind === 'task') && typeof drawer !== 'undefined' && drawer && drawer.type === 'v38task' && String(drawer.id) === String(rec.id) && document.getElementById('v38t_task')) return P.readTask(rec);
      if (kind === 'epic' && document.getElementById('v38e_name') && P.readEpic) return P.readEpic(rec);
    } catch (e) {}
    return rec;
  }
  function refreshBoxes() {
    document.querySelectorAll('.v51-trans:not(.inline)').forEach(function (b) {
      var kind = b.getAttribute('data-kind'), id = b.getAttribute('data-id');
      var rec = kind === 'project' ? pById(id) : kind === 'epic' ? eById(id) : tById(id); if (!rec) return;
      var tmp = document.createElement('div'); tmp.innerHTML = transBox(kind, rec, false);
      if (tmp.firstChild) b.innerHTML = tmp.firstChild.innerHTML;
    });
  }
  var boxTimer = null;
  var onEdit = function (ev) { if (ev.target && /^(INPUT|SELECT|TEXTAREA)$/.test(ev.target.tagName) && document.querySelector('.v51-trans:not(.inline)')) { clearTimeout(boxTimer); boxTimer = setTimeout(refreshBoxes, 120); } };
  document.addEventListener('input', onEdit, true); document.addEventListener('change', onEdit, true);
  window.v51Next = function (kind, id, to) {
    x.index();
    if (kind === 'project') {
      if (typeof drawer !== 'undefined' && drawer && drawer.type === 'pm47project' && String(drawer.id) === String(id) && document.getElementById('v38p_name')) { window.v38ProjectStage(to); return; }
      var p = pById(id); if (p) x.moveProject(p, to); return;
    }
    if (kind === 'epic') { window.v38EpicStage(id, to); return; }
    if (typeof drawer !== 'undefined' && drawer && drawer.type === 'v38task' && String(drawer.id) === String(id)) { window.v38TaskStage(to); return; }
    var t = tById(id); if (t) x.moveTask(t, to);
  };

  // ================= TRANG =================
  var TABS = ['dash', 'projects', 'epics', 'us', 'tasks', 'sprints', 'people'];
  function page51() {
    x.load(); x.index(); seedDemo();
    if (TABS.indexOf(V.tab) < 0) V.tab = 'projects';
    var detail = V.tab === 'projects' && W.pid ? pById(W.pid) : null;
    if (V.tab === 'projects' && W.pid && !detail) W.pid = '';
    var cnt = { projects: (state.projects || []).length, epics: (state.pmEpics || []).length, us: (state.pmTasks || []).filter(function (t) { return isUS(t) && !t._new; }).length, tasks: (state.pmTasks || []).filter(function (t) { return !isUS(t) && !t._new; }).length };
    var title = detail ? detail.name || 'Dự án' : V.tab === 'projects' ? 'Danh sách dự án' : LV[V.tab];
    var sub = detail ? 'Dự án / ' + [detail.code, detail.customer].filter(Boolean).join(' · ') : V.tab === 'projects' ? 'Bấm vào một dự án để xem Epic → User Story → Task của dự án đó' : V.tab === 'us' ? 'Gói việc trong Epic – mỗi User Story chứa nhiều Task, có Deadline & người phụ trách' : V.tab === 'dash' ? 'Tổng quan dự án, việc sắp đến hạn và Sprint đang chạy' : 'Dự án → Epic → User Story → Task · Sprint tuần · hiệu suất đội';
    var head = '<header class="v51-head"><div><div class="v51-eyebrow">QUẢN LÝ DỰ ÁN · GOKU CRM V5.1</div><h1 class="title">' + E(title) + '</h1><p class="sub">' + E(sub) + '</p></div><div class="v51-headbtn">' +
      (x.X.can.admin ? '<button class="v51-btn ghost" onclick="pm47Settings()">' + IC.bell + '<span>Nhắc việc & Sprint</span></button>' : '') +
      (P.isManager() ? '<button class="v51-btn lv-project" onclick="v51NewProject()">' + IC.plus + 'Dự án</button>' : '') + '</div></header>';
    var nav = '<nav class="v51-nav" aria-label="Cấp quản lý dự án">' + TABS.map(function (t) { return '<button class="lv-' + LVK[t] + (V.tab === t ? ' on' : '') + '" onclick="v51Tab(' + Q(t) + ')"' + (V.tab === t ? ' aria-current="page"' : '') + '>' + NAV_IC[t] + '<span>' + E(LV[t]) + '</span>' + (cnt[t] !== undefined ? '<em>' + cnt[t] + '</em>' : '') + '</button>'; }).join('') + '</nav>';
    var body = V.tab === 'dash' ? x.dashPage() : V.tab === 'sprints' ? x.sprintsPage() : V.tab === 'people' ? x.peoplePage() : V.tab === 'us' ? usPage() : V.tab === 'projects' ? (detail ? detailPage(detail) : listPage()) : x.tablePage(V.tab);
    return '<div class="pm47 v51pm lvl-' + LVK[V.tab] + '">' + head + nav + '<div class="pm47-body v51-body">' + body + '</div></div>';
  }
  G.pm47Page = page51;
  var baseAfter = G.pm47AfterPaint;
  G.pm47AfterPaint = function (c) { if (baseAfter) baseAfter(c); };

  // ================= THAO TÁC =================
  window.v51Tab = function (t) { if (t === 'projects' && V.tab === 'projects') W.pid = ''; V.tab = t; V.pop = ''; go(); window.scrollTo(0, 0); };
  window.v51Set = function (k, v) { W[k] = v; go(); };
  var qT = null;
  var keepFocus = function (id) { setTimeout(function () { var el = document.getElementById(id); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0); };
  window.v51Q = function (v) { W.q = v; clearTimeout(qT); qT = setTimeout(function () { render(); keepFocus('v51q'); }, 200); };
  window.v51UQ = function (v) { W.usq = v; clearTimeout(qT); qT = setTimeout(function () { render(); keepFocus('v51usq'); }, 200); };
  window.v51Open = function (id) { W.pid = String(id); W.dtab = W.dtab || 'tree'; V.tab = 'projects'; if (typeof drawer !== 'undefined') drawer = null; persist(); if (page !== 'projects') goto('projects'); else render(); window.scrollTo(0, 0); };
  window.v51Back = function () { W.pid = ''; go(); window.scrollTo(0, 0); };
  window.v51DTab = function (t) { W.dtab = t; go(); };
  window.v51Tog = function (k) { W.closed[k] = !W.closed[k]; go(); };
  window.v51All = function (pid, close) {
    var p = pById(pid); if (!p) return;
    if (!close) { Object.keys(W.closed).forEach(function (k) { delete W.closed[k]; }); }
    else { treeData(p).forEach(function (n) { W.closed[n.e ? 'e:' + n.e.id : 'e:_none:' + p.id] = true; }); }
    go();
  };
  window.v51Detail = function (kind, id) { if (kind === 'epic') window.v38EditEpic(id); else window.v38OpenTask(id); };
  window.v51Profile = function (pid) { V.dtab = 'overview'; drawer = { type: 'pm47project', id: pid }; render(); };
  // Các nơi khác (bảng Epic, Tổng quan, Trò chuyện…) mở dự án → trang chi tiết mới
  window.pm47OpenProject = function (id) { window.v51Open(id); };
  window.v51NewProject = function () {
    window.v38NewProject();
    if (typeof drawer !== 'undefined' && drawer && drawer.type === 'v38project') { var id = drawer.id; W.pid = String(id); V.tab = 'projects'; V.dtab = 'overview'; drawer = { type: 'pm47project', id: id }; persist(); render(); }
  };
  window.v51OpenChat = function (id) { if (window.GokuChat && GokuChat.open) GokuChat.open(id); };
  window.v51Comment = function (pid) {
    var el = document.getElementById('v51cm'), t = el ? el.value.trim() : ''; if (!t) return;
    G.api('/api/pm47/activity/' + encodeURIComponent(pid), { method: 'POST', body: { text: t } }).then(function (r) { if (r.ok) { delete W.act[pid]; notice('Đã gửi ghi chú'); render(); } else notice((r.data && r.data.error) || 'Không gửi được'); });
  };

  // ---------- Thêm Epic / US / Task ----------
  window.v51Add = function (pid) {
    var p = pById(pid); if (!p) return;
    var eps = epicsOfP(p), us = tasksOfP(p).filter(isUS), mgr = P.canManage(p);
    var opt = function (l, empty) { return '<option value="">' + E(empty) + '</option>' + l.map(function (o) { return '<option value="' + E(o[0]) + '">' + E(o[1]) + '</option>'; }).join(''); };
    G.modal('<div class="between"><h2>Thêm vào ' + E(p.name || 'dự án') + '</h2><button class="ghost" onclick="g32Close()" aria-label="Đóng">✕</button></div>' +
      '<div class="v51-addgrid">' +
      (mgr ? '<button class="v51-addc k-epic" onclick="g32Close();v38EditEpic(\'\',' + Q(p.id) + ')">' + badge('epic') + '<b>Epic / Hạng mục</b><small>Nhóm sản phẩm bàn giao (vd "Tour 360 khu đô thị"). PM, Lead sản xuất hoặc quản lý tạo.</small></button>' : '') +
      '<button class="v51-addc k-us" onclick="v51AddGo(\'us\',' + Q(p.id) + ')"' + (eps.length ? '' : ' disabled title="Cần có Epic trước"') + '>' + badge('us') + '<b>User Story</b><small>Gói việc / giai đoạn trong Epic, có Deadline & người phụ trách. Chứa nhiều Task.</small></button>' +
      '<button class="v51-addc k-task" onclick="v51AddGo(\'task\',' + Q(p.id) + ')">' + badge('task') + '<b>Task</b><small>Công việc cụ thể giao cho một người. Gắn vào User Story hoặc thẳng vào Epic (dự án nhỏ).</small></button></div>' +
      '<div class="g32-grid2 v51-addsel"><label class="g32-label">Thuộc Epic<select class="field" id="v51a_epic">' + opt(eps.map(function (e) { return [e.id, e.name]; }), eps.length ? '— Chọn Epic —' : 'Chưa có Epic') + '</select></label>' +
      '<label class="g32-label">Thuộc User Story (với Task)<select class="field" id="v51a_us">' + opt(us.map(function (u) { return [u.id, u.task]; }), '— Gắn thẳng Epic —') + '</select></label></div>');
    var es = document.getElementById('v51a_epic'); if (es && eps.length === 1) es.value = eps[0].id;
  };
  window.v51AddGo = function (kind, pid) {
    var ev = (document.getElementById('v51a_epic') || {}).value || '', uv = (document.getElementById('v51a_us') || {}).value || '';
    if (kind === 'us' && !ev) { notice('Chọn Epic cho User Story'); return; }
    G.closeModal(); window.v51New(kind, pid, ev, kind === 'task' ? uv : '');
  };
  window.v51PickProject = function (kind) {
    var ps = (state.projects || []).filter(canAdd);
    G.modal('<div class="between"><h2>' + (kind === 'us' ? 'Thêm User Story' : 'Thêm Task') + '</h2><button class="ghost" onclick="g32Close()">✕</button></div><label class="g32-label">Dự án<select class="field" id="v51pp">' + ps.map(function (p) { return '<option value="' + E(p.id) + '">' + E((p.code ? p.code + ' · ' : '') + p.name) + '</option>'; }).join('') + '</select></label><div class="g32-actions"><button class="btn" onclick="var v=document.getElementById(\'v51pp\').value;GOKU.closeModal();v51Add(v)">Tiếp tục</button></div>');
  };
  /** Tạo bản nháp US / Task (dùng ngăn chi tiết Task V3.8 – máy chủ kiểm tra quyền khi lưu) */
  window.v51New = function (kind, pid, epicId, usId) {
    var p = pById(pid); if (!p) return;
    var u = usId ? tById(usId) : null;
    window.v38NewTask(pid);
    var t = (state.pmTasks || []).find(function (r) { return r._new && typeof drawer !== 'undefined' && drawer && String(r.id) === String(drawer.id); });
    if (!t) return;
    t.epicId = epicId || (u && u.epicId) || t.epicId || '';
    if (kind === 'us') { t.tag = 'User Story'; t.point = ''; t.parentId = ''; t.assignee = P.canManage(p) ? '' : P.me(); }
    else { t.tag = 'Task'; t.parentId = u ? u.id : ''; if (u && !t.deadline && u.deadline) t.deadline = u.deadline; }
    render();
    setTimeout(function () { var el = document.getElementById('v38t_task'); if (el) el.focus(); }, 30);
  };

  // ---------- Sửa phân công dự án ----------
  window.v51Assign = function (pid) {
    var p = pById(pid); if (!p || !P.canManage(p)) return;
    var ns = x.names(); var sel = function (id, v) { var l = ns.slice(); if (v && l.indexOf(v) < 0) l.unshift(v); return '<select class="field" id="' + id + '"><option value="">— Chưa chọn —</option>' + l.map(function (n) { return '<option' + (n === v ? ' selected' : '') + '>' + E(n) + '</option>'; }).join('') + '</select>'; };
    var mem = ns.concat((p.members || []).filter(function (m) { return ns.indexOf(m) < 0; }));
    G.modal('<div class="between"><h2>Sửa phân công dự án</h2><button class="ghost" onclick="g32Close()" aria-label="Đóng">✕</button></div><div class="g32-grid2">' +
      '<label class="g32-label">Khách hàng<input class="field" id="v51s_customer" value="' + E(p.customer || '') + '"></label>' +
      '<label class="g32-label">Sales phụ trách' + sel('v51s_sales', p.sales || '') + '</label>' +
      '<label class="g32-label">Account / PM' + sel('v51s_pm', p.pm || '') + '</label>' +
      '<label class="g32-label">Lead sản xuất' + sel('v51s_productionLead', p.productionLead || '') + '</label>' +
      '<label class="g32-label">Hạn bàn giao<input class="field" type="date" id="v51s_deadline" value="' + E(d10(p.deadline)) + '"></label>' +
      '<label class="g32-label">Trở ngại chính<input class="field" id="v51s_blocker" value="' + E(p.blocker || '') + '" placeholder="vd: Chờ khách nghiệm thu, chờ model 3D…" maxlength="200"></label>' +
      '<div class="g32-label full">Nhân sự tham gia' + P.checks('v51s_members', mem, p.members || [], false) + '</div></div>' +
      '<div class="g32-actions"><button class="btn" onclick="v51SaveAssign(' + Q(p.id) + ')">Lưu phân công</button></div>', true);
  };
  window.v51SaveAssign = function (pid) {
    var p = pById(pid); if (!p) return;
    var v = function (k) { var el = document.getElementById('v51s_' + k); return el ? el.value.trim() : undefined; };
    var r = JSON.parse(JSON.stringify(p));
    ['customer', 'sales', 'pm', 'productionLead', 'deadline', 'blocker'].forEach(function (k) { var val = v(k); if (val !== undefined) r[k] = val; });
    r.members = Array.prototype.map.call(document.querySelectorAll('#v51s_members input:checked'), function (i) { return i.value; });
    r.account = r.account || r.pm; r.updatedAt = new Date().toISOString(); r.updatedBy = P.me();
    P.commit('projects', r); G.closeModal(); save(); render(); notice('Đã lưu phân công dự án');
  };

  // ================= DỮ LIỆU MẪU (bản xem thử offline) =================
  var seeded = false;
  function seedDemo() {
    if (seeded || server || typeof state === 'undefined') return; seeded = true;
    try { if (localStorage.getItem('v51pm-seed')) return; } catch (e) {}
    if ((state.projects || []).some(function (p) { return p.id === 'v51demo_p1'; })) return;
    var t0 = x.vnToday(), add = function (n) { return new Date(Date.parse(t0 + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }, me = P.me() || 'Quản trị';
    state.projects.unshift({ id: 'v51demo_p1', code: 'DA-2026-179265', name: 'Tour 360 Genesis', customer: 'TT Capital', category: 'Client', priority: 'High', stage: 'In Progress', status: 'Đang triển khai', services: ['Tour 360'], pm: 'Vũ Thanh Kim Ngân', account: 'Vũ Thanh Kim Ngân', sales: 'Sales Trần Anh', productionLead: 'Trưởng nhóm DEV', members: [me, 'Nguyễn Minh'], drive: 'https://drive.google.com/', brief: 'https://docs.google.com/brief-demo', actualStart: add(-20), deadline: add(8), blocker: 'Chờ khách nghiệm thu', createdAt: new Date().toISOString() });
    state.projects.unshift({ id: 'v51demo_p2', code: 'DA-2026-020', name: 'Norton Park', customer: 'Minh hoạ', category: 'Client', priority: 'Medium', stage: 'Not Started', status: 'Chờ triển khai', services: ['UE5', 'Tour 360'], pm: 'Nguyễn Minh', sales: 'Sales Trần Anh', members: [], deadline: add(19), blocker: 'Chờ model 3D', createdAt: new Date().toISOString() });
    state.pmEpics.unshift({ id: 'v51demo_e1', projectId: 'v51demo_p1', name: 'Tour 360 khu đô thị', status: 'In Progress', begin: add(-20), deadline: add(8) });
    var T = function (id, task, tag, status, assignee, dl, extra) { return Object.assign({ id: id, code: 'TSK-' + (900 + state.pmTasks.length), projectId: 'v51demo_p1', epicId: 'v51demo_e1', task: task, tag: tag, status: status, assignee: assignee, deadline: dl, priority: 'Trung bình', point: tag === 'User Story' ? '' : 3, team: [], actualStart: status === 'Backlog' ? '' : add(-10) }, extra || {}); };
    state.pmTasks.unshift(
      T('v51demo_u1', 'Chụp ảnh & xử lý panorama', 'User Story', 'Done', 'Nguyễn Minh', add(-3)),
      T('v51demo_t1', 'Khảo sát và chụp ảnh 360', 'Task', 'Done', 'Nguyễn Minh', add(-6), { parentId: 'v51demo_u1', team: ['Photographer'], result: 'Đã chụp 42 điểm' }),
      T('v51demo_t2', 'Xử lý panorama và xuất ảnh', 'Task', 'Done', 'Nguyễn Minh', add(-4), { parentId: 'v51demo_u1', team: ['Photo Editor'], result: 'Bộ ảnh 8K' }),
      T('v51demo_u2', 'Lập trình tour tương tác', 'User Story', 'In Progress', me, add(1)),
      T('v51demo_t3', 'Thiết kế giao diện điều hướng', 'Task', 'Done', me, add(-1), { parentId: 'v51demo_u2', team: ['Web'], result: 'UI v2' }),
      T('v51demo_t4', 'Đặt hotspot và liên kết điểm nhìn', 'Task', 'In Progress', me, add(0), { parentId: 'v51demo_u2', team: ['Web'] }),
      T('v51demo_t5', 'Kiểm thử và gửi khách duyệt', 'Task', 'Not Started', 'Vũ Thanh Kim Ngân', add(2), { parentId: 'v51demo_u2', team: ['Account'] }),
      T('v51demo_t6', 'Xuất file bàn giao (task cũ gắn thẳng Epic)', 'Task', 'Backlog', '', add(7), { team: ['Web'] }));
    try { localStorage.setItem('v51pm-seed', '1'); } catch (e) {}
    if (typeof save === 'function') save();
  }
})();
