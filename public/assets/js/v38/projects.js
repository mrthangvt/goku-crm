/* Goku CRM V3.8 · Quản lý dự án
   Mô hình theo Lark Base "Dự án" của Goku, tối ưu lại trong CRM:
     Dự án (Project) → Epic / Milestone → Task (User Story · Task · Bug · Spike · CR) · Sprint
   - Dự án tự tạo khi Cơ hội chốt (PM = Account của cơ hội); Tình trạng có điều kiện chuyển giai đoạn như Lark.
   - Tiến độ = Velocity / Total Point (điểm task đã Done / tổng điểm).
   - Năng lực: Level Baseline theo cấp bậc, Min Capability = 70%, Level Performance = Velocity / Baseline,
     Commitment Performance = Velocity / điểm được giao trong Sprint.
   - Phân quyền (máy chủ kiểm tra): Quản lý (Admin, Sales Director, TP Account, TP Sản xuất, Admin hồ sơ) và
     PM / Lead sản xuất của dự án sửa đầy đủ; thành viên chỉ cập nhật trạng thái, kết quả task được giao;
     Sales của cơ hội xem tiến độ. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server', U = G.user || {};
  var E = G.esc;
  var M = {
    PROJECT_STAGES: [{ id: 'Not Started', label: 'Chưa bắt đầu', color: 'gray' }, { id: 'In Progress', label: 'Đang thực hiện', color: 'blue' }, { id: 'UAT', label: 'Nghiệm thu (UAT)', color: 'purple' }, { id: 'Pending', label: 'Tạm dừng', color: 'gold' }, { id: 'Done', label: 'Hoàn thành', color: 'green', end: true }, { id: 'Canceled', label: 'Huỷ', color: 'red', end: true }],
    TASK_STAGES: [{ id: 'Backlog', label: 'Backlog', color: 'gray' }, { id: 'Not Started', label: 'Chưa làm', color: 'teal' }, { id: 'In Progress', label: 'Đang làm', color: 'blue' }, { id: 'Done', label: 'Hoàn thành', color: 'green', end: true }, { id: 'Canceled', label: 'Huỷ', color: 'red', end: true }],
    EPIC_STATUS: ['Not Started', 'In Progress', 'On Hold', 'Completed', 'Dropped', 'Failed'], SPRINT_STATUS: ['Upcoming', 'Active', 'Closed', 'Future'],
    CATEGORIES: ['Client', 'Product R&D', 'Marketing', 'Internal Op', 'Training'], PRIORITIES: ['Low', 'Medium', 'High', 'Urgent'], TASK_PRIORITIES: ['Gấp', 'Cao', 'Trung bình', 'Thấp'],
    TAGS: ['User Story', 'Task', 'Bug', 'Spike', 'CR'], TEAMS: ['3D', 'Modeling', 'Phim', 'Photo Editor', 'Web', 'UE', 'Photographer', 'Stylist', 'Marketing', 'Account'],
    SERVICES: ['Ảnh', 'Phim', 'Web', 'UE', '3D', 'Retouch', 'Immersive Room', 'PC', 'App', 'Stylist'],
    LEVEL_BASELINE: { Intern: 15, Junior: 25, Middle: 40, Senior: 55, Lead: 55, Expert: 70, Manager: 55, Director: 55 },
    PROJECT_RULES: { 'Not Started': [['category', 'Phân loại'], ['priority', 'Ưu tiên'], ['pm', 'PM'], ['productionLead', 'Lead sản xuất'], ['members', 'Nhân sự tham gia'], ['drive', 'Link Drive'], ['actualStart', 'Ngày bắt đầu thực tế'], ['deadline', 'Deadline'], ['_epics', 'ít nhất 1 Epic']], 'In Progress': [['deliverables', 'Sản phẩm bàn giao']], 'Pending': [['deliverables', 'Sản phẩm bàn giao']], 'UAT': [['actualFinish', 'Ngày hoàn thành thực tế']] },
    TASK_RULES: { 'Backlog': [['point', 'Task Point'], ['priority', 'Ưu tiên'], ['sprintId', 'Sprint'], ['tag', 'Loại (Tag)'], ['epicId', 'Epic'], ['team', 'Team']], 'Not Started': [['actualStart', 'Ngày bắt đầu'], ['deadline', 'Deadline'], ['assignee', 'Người thực hiện']], 'In Progress': [['result', 'Kết quả']] },
    STAFF_TASK_FIELDS: ['status', 'result', 'resultLink', 'actualStart', 'actualFinish', 'description', 'comments', 'checklist', 'updatedAt', 'updatedBy', 'statusHistory'],
    // V5.1 (bản dự phòng khi chưa tải /api/pm/meta – nguồn thật ở server/pm.js)
    EPIC_STAGES: [{ id: 'Not Started', label: 'Chưa bắt đầu', color: 'gray' }, { id: 'In Progress', label: 'Đang triển khai', color: 'blue' }, { id: 'On Hold', label: 'Tạm hoãn', color: 'gold' }, { id: 'Completed', label: 'Hoàn thành', color: 'green', end: true }, { id: 'Dropped', label: 'Bỏ', color: 'red', end: true }, { id: 'Failed', label: 'Không đạt', color: 'pink', end: true }],
    US_RULES: { 'Backlog': [['task', 'Tên User Story'], ['epicId', 'Epic'], ['assignee', 'Người phụ trách'], ['deadline', 'Deadline']], 'Not Started': [['actualStart', 'Ngày bắt đầu']], 'In Progress': [['_kidsDone', 'Tất cả Task con đã hoàn thành']] },
    EPIC_RULES: { 'Not Started': [['name', 'Tên Epic'], ['begin', 'Ngày bắt đầu'], ['deadline', 'Deadline']], 'In Progress': [['_itemsDone', 'Tất cả User Story / Task trong Epic đã hoàn thành']], 'On Hold': [['_itemsDone', 'Tất cả User Story / Task trong Epic đã hoàn thành']] },
    STAGE_FLOW: { project: ['Not Started', 'In Progress', 'UAT', 'Done'], epic: ['Not Started', 'In Progress', 'Completed'], us: ['Backlog', 'Not Started', 'In Progress', 'Done'], task: ['Backlog', 'Not Started', 'In Progress', 'Done'] },
    STAGE_NEXT: { project: { 'Not Started': 'In Progress', 'In Progress': 'UAT', 'UAT': 'Done', 'Pending': 'In Progress' }, epic: { 'Not Started': 'In Progress', 'In Progress': 'Completed', 'On Hold': 'In Progress' }, us: { 'Backlog': 'Not Started', 'Not Started': 'In Progress', 'In Progress': 'Done' }, task: { 'Backlog': 'Not Started', 'Not Started': 'In Progress', 'In Progress': 'Done' } },
    BRIEF_HIDDEN_ROLES: ['production', 'production_lead'], BRIEF_FIELDS: ['brief', 'briefLink', 'briefUrl', 'quotationDoc']
  };
  if (server) G.api('/api/pm/meta').then(function (r) { if (r.ok) { Object.keys(M).forEach(function (k) { if (r.data[k]) M[k] = r.data[k]; }); } });
  var CAT_VN = { 'Client': 'Khách hàng', 'Product R&D': 'R&D sản phẩm', 'Marketing': 'Marketing', 'Internal Op': 'Vận hành nội bộ', 'Training': 'Đào tạo' };
  var PRI_VN = { Low: 'Thấp', Medium: 'Trung bình', High: 'Cao', Urgent: 'Khẩn' };
  var EPIC_VN = { 'Not Started': 'Chưa bắt đầu', 'In Progress': 'Đang triển khai', 'On Hold': 'Tạm hoãn', 'Completed': 'Hoàn thành', 'Dropped': 'Bỏ', 'Failed': 'Không đạt' };
  var SPR_VN = { Upcoming: 'Sắp tới', Active: 'Đang chạy', Closed: 'Đã đóng', Future: 'Tương lai' };
  // Trạng thái cũ (V3.5) → giai đoạn mới
  var LEGACY = { 'Mới': 'Not Started', 'Chờ hợp đồng': 'Not Started', 'Chờ triển khai': 'Not Started', 'Đang triển khai': 'In Progress', 'Nghiệm thu': 'UAT', 'Tạm dừng': 'Pending', 'Hoàn thành': 'Done', 'Đã huỷ': 'Canceled' };
  var V = { tab: 'projects', view: 'all', q: '', projectId: '', sprintId: '', who: '', team: '', reportSprint: '' };
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var uid = function (p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
  var today = function () { return new Date().toISOString().slice(0, 10); };
  var me = function () { return G.me ? G.me() : U.name; };
  var isMe = function (v) { return !!v && [low(me()), low(U.username), String(U.id)].indexOf(low(v)) >= 0; };
  var empty = function (v) { return v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length); };
  var num = function (v) { return Number(v) || 0; };
  var fmtD = function (d) { return d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—'; };

  function ensure() {
    ['projects', 'pmEpics', 'pmTasks', 'pmSprints'].forEach(function (k) { if (!Array.isArray(state[k])) state[k] = []; });
    state.projects.forEach(function (p) {
      if (!p.stage) p.stage = LEGACY[p.status] || 'Not Started';
      if (!Array.isArray(p.members)) p.members = p.members ? [p.members] : [];
      if (!Array.isArray(p.services)) p.services = p.services ? String(p.services).split(/[,+]/).map(function (x) { return x.trim(); }).filter(Boolean) : [];
      if (p.pm === undefined) p.pm = p.account || '';
      if (p.productionLead === undefined) p.productionLead = p.production || '';
    });
  }
  // ---------- Quyền (giao diện; máy chủ kiểm tra lại) ----------
  var MANAGER_ROLES = ['admin', 'bod', 'sales_director', 'account_lead', 'production_lead', 'project_admin'];
  var level = function () { return G.scopeLevel ? G.scopeLevel('projects') : 'all'; };
  var isManager = function () { return !server || U.role === 'admin' || (MANAGER_ROLES.indexOf(U.role) >= 0 && ['team', 'all'].indexOf(level()) >= 0); };
  var canManage = function (p) { return isManager() || (!!p && (isMe(p.pm) || isMe(p.productionLead))); };
  var isMember = function (p) { return !!p && (canManage(p) || (p.members || []).some(isMe)); };
  var canSprint = function () { return isManager() || state.projects.some(function (p) { return isMe(p.pm); }); };
  var projectOf = function (t) { var pid = t.projectId || ((state.pmEpics.find(function (e) { return String(e.id) === String(t.epicId); }) || {}).projectId); return state.projects.find(function (p) { return String(p.id) === String(pid); }); };

  // ---------- Chỉ số ----------
  function stats(tasks) {
    var all = tasks.filter(function (t) { return t.status !== 'Canceled'; });
    var done = all.filter(function (t) { return t.status === 'Done'; });
    var total = all.reduce(function (s, t) { return s + num(t.point); }, 0), vel = done.reduce(function (s, t) { return s + num(t.point); }, 0);
    var od = all.filter(function (t) { return t.status !== 'Done' && t.deadline && t.deadline.slice(0, 10) < today(); }).length;
    return { count: all.length, done: done.length, total: total, velocity: vel, progress: total ? vel / total : (all.length ? done.length / all.length : 0), overdue: od };
  }
  var tasksOf = function (p) { return state.pmTasks.filter(function (t) { var x = projectOf(t); return x && String(x.id) === String(p.id); }); };
  var epicsOf = function (p) { return state.pmEpics.filter(function (e) { return String(e.projectId) === String(p.id); }); };
  // V5.1: điều kiện theo ngữ cảnh (_epics, _kidsDone, _itemsDone) – giống server/pm.js missingFor
  var CTX_RULES = { _epics: function (c) { return c.epicCount > 0; }, _kidsDone: function (c) { return !(c.openKids > 0); }, _itemsDone: function (c) { return !(c.openItems > 0); } };
  function missing(rules, stage, rec, ctx) {
    ctx = ctx || {};
    return ((rules || {})[stage] || []).filter(function (r) { return CTX_RULES[r[0]] ? !CTX_RULES[r[0]](ctx) : empty(rec[r[0]]); }).map(function (r) { return r[1]; });
  }
  var isUS = function (t) { return !!t && t.tag === 'User Story'; };
  /** V5.1 · Điều kiện còn thiếu để chuyển kind (project | epic | us | task) từ from → to (giống server/pm.js transitionMissing) */
  function transMissing(kind, from, to, rec, ctx) {
    if (!to || to === from) return [];
    if (kind === 'project') return to === 'Canceled' ? [] : missing(M.PROJECT_RULES, from || 'Not Started', rec, ctx);
    var rules = kind === 'epic' ? M.EPIC_RULES : kind === 'us' ? M.US_RULES : M.TASK_RULES;
    var order = (M.STAGE_FLOW || {})[kind] || ['Backlog', 'Not Started', 'In Progress', 'Done'];
    var pos = function (s) { return order.indexOf(kind === 'epic' && s === 'On Hold' ? 'In Progress' : s); };
    var a = pos(from || order[0]), b = order.indexOf(to);
    if (b < 0 || b <= a) return [];
    var passed = order.slice(Math.max(0, a), b); if (kind === 'epic' && from === 'On Hold') passed[0] = 'On Hold';
    var out = []; passed.forEach(function (st) { missing(rules, st, rec, ctx).forEach(function (m) { if (out.indexOf(m) < 0) out.push(m); }); });
    return out;
  }
  // Ngữ cảnh kiểm tra: số Epic của dự án, Task con chưa xong của US, việc chưa xong trong Epic
  function ctxOf(kind, rec) {
    if (kind === 'project') return { epicCount: epicsOf(rec).length };
    if (kind === 'us') return { openKids: state.pmTasks.filter(function (t) { return String(t.parentId) === String(rec.id) && ['Done', 'Canceled'].indexOf(t.status) < 0 && !t._new; }).length };
    if (kind === 'epic') return { openItems: state.pmTasks.filter(function (t) { return String(t.epicId) === String(rec.id) && ['Done', 'Canceled'].indexOf(t.status) < 0 && !t._new; }).length };
    return {};
  }
  // V5.1 · Nhân sự sản xuất không thấy link Brief (máy chủ đã bỏ trường; giao diện ẩn ô nhập)
  var hideBrief = function () { var r = server ? U.role : (typeof state !== 'undefined' && state && state.v2Role); return (M.BRIEF_HIDDEN_ROLES || []).indexOf(r) >= 0; };
  // V4.7: Sprint tuần tự sinh (v47) + Sprint tạo tay cũ
  var allSprints = function () { return G.pm47 && G.pm47.sprints ? G.pm47.sprints() : state.pmSprints; };
  var stageOf = function (list, id) { return list.find(function (s) { return s.id === id; }) || list[0]; };
  var pill = function (list, id) { var s = stageOf(list, id); return '<span class="v38-pill c-' + s.color + '">' + E(s.label) + '</span>'; };
  var bar = function (r) { var pc = Math.round(100 * Math.min(1, r || 0)); return '<div class="v38-bar"><i style="width:' + pc + '%"></i></div><small>' + pc + '%</small>'; };
  function people(filter) { return (G.users || []).filter(function (u) { return !filter || filter(u); }).map(function (u) { return u.name; }); }
  var opt = function (list, sel, emptyLabel) { return (emptyLabel !== undefined ? '<option value="">' + E(emptyLabel) + '</option>' : '') + list.map(function (v) { var val = Array.isArray(v) ? v[0] : v, lab = Array.isArray(v) ? v[1] : v; return '<option value="' + E(val) + '"' + (String(val) === String(sel == null ? '' : sel) ? ' selected' : '') + '>' + E(lab) + '</option>'; }).join(''); };

  // ---------- Trang ----------
  function header() {
    var tabs = [['projects', '▣ Dự án'], ['tasks', '☑ Task'], ['sprints', '⟳ Sprint & năng lực']];
    return '<div class="hrow"><div><div class="eyebrow">QUẢN LÝ DỰ ÁN</div><h1 class="title">Dự án</h1><p class="sub">Dự án → Epic → Task · Sprint · tiến độ theo điểm (Velocity / Total Point)</p></div>' +
      '<div class="tools">' + (isManager() ? '<button class="btn" onclick="v38NewProject()">＋ Dự án</button>' : '') + (state.projects.some(isMember) ? '<button class="ghost" onclick="v38NewTask()">＋ Task</button>' : '') + '</div></div>' +
      '<div class="v38-tabs">' + tabs.map(function (t) { return '<button class="' + (V.tab === t[0] ? 'on' : '') + '" onclick="v38Tab(\'' + t[0] + '\')">' + t[1] + '</button>'; }).join('') + '</div>';
  }
  function projectsTab() {
    var q = low(V.q);
    var VIEWS = [['all', 'Tất cả'], ['client', 'Khách hàng'], ['internal', 'Nội bộ'], ['running', 'Đang chạy'], ['pending', 'Tạm dừng / UAT'], ['mine', 'Của tôi'], ['done', 'Đã xong']];
    var list = state.projects.filter(function (p) {
      if (V.view === 'client' && p.category !== 'Client') return false;
      if (V.view === 'internal' && p.category === 'Client') return false;
      if (V.view === 'running' && p.stage !== 'In Progress') return false;
      if (V.view === 'pending' && ['Pending', 'UAT'].indexOf(p.stage) < 0) return false;
      if (V.view === 'mine' && !(isMe(p.pm) || isMe(p.productionLead) || (p.members || []).some(isMe))) return false;
      if (V.view === 'done' && ['Done', 'Canceled'].indexOf(p.stage) < 0) return false;
      if (V.view !== 'done' && V.view !== 'all' && ['Done', 'Canceled'].indexOf(p.stage) >= 0) return false;
      return !q || [p.code, p.name, p.customer, p.pm, p.productionLead].join(' ').toLowerCase().indexOf(q) >= 0;
    });
    var run = state.projects.filter(function (p) { return p.stage === 'In Progress'; }).length;
    var late = state.projects.filter(function (p) { return ['Done', 'Canceled'].indexOf(p.stage) < 0 && p.deadline && p.deadline < today(); }).length;
    var ts = stats(state.pmTasks);
    return '<div class="cards v38-cards">' +
      card('Dự án đang chạy', run, state.projects.length + ' dự án trong phạm vi', '▣') + card('Quá deadline', late, 'Dự án chưa xong', '⏰') +
      card('Task đang mở', ts.count - ts.done, ts.overdue + ' task quá hạn', '☑') + card('Velocity', ts.velocity + ' / ' + ts.total, 'điểm Done / tổng điểm', '↗') + '</div>' +
      '<div class="card" style="margin-top:16px"><div class="tools"><input class="field" id="v38q" value="' + E(V.q) + '" placeholder="Tìm mã, tên dự án, khách hàng, PM…" oninput="v38Set(\'q\',this.value,true)">' +
      '<div class="v38-chips">' + VIEWS.map(function (v) { return '<button class="' + (V.view === v[0] ? 'on' : '') + '" onclick="v38Set(\'view\',\'' + v[0] + '\')">' + v[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="tblwrap" style="margin-top:14px"><table class="tbl v38-tbl"><thead><tr><th>Mã DA</th><th>Dự án</th><th>Phân loại</th><th>Dịch vụ</th><th>PM</th><th>Lead SX</th><th>Deadline</th><th>Tình trạng</th><th>Tiến độ</th><th>Ưu tiên</th></tr></thead><tbody>' +
      (list.length ? list.map(function (p) {
        var s = stats(tasksOf(p)), lateP = ['Done', 'Canceled'].indexOf(p.stage) < 0 && p.deadline && p.deadline < today();
        return '<tr class="click" onclick="v38OpenProject(\'' + E(p.id) + '\')"><td><b>' + E(p.code || '') + '</b></td><td><b>' + E(p.name) + '</b><div class="legend">' + E(p.customer || '') + '</div></td><td>' + E(CAT_VN[p.category] || p.category || '—') + '</td><td>' + (p.services || []).map(function (x) { return '<span class="tag">' + E(x) + '</span>'; }).join(' ') + '</td><td>' + E(p.pm || '—') + '</td><td>' + E(p.productionLead || '—') + '</td><td class="' + (lateP ? 'v38-red' : '') + '">' + fmtD(p.deadline) + '</td><td>' + pill(M.PROJECT_STAGES, p.stage) + '</td><td class="v38-prog">' + bar(s.progress) + '<div class="legend">' + s.done + '/' + s.count + ' task · ' + s.velocity + '/' + s.total + ' điểm</div></td><td>' + E(PRI_VN[p.priority] || p.priority || '—') + '</td></tr>';
      }).join('') : '<tr><td colspan="10" class="legend" style="text-align:center;padding:30px">Chưa có dự án trong phạm vi của anh/chị. Dự án tự tạo khi Cơ hội chuyển "Chốt".</td></tr>') + '</tbody></table></div></div>';
  }
  function card(t, v, sub, ic) { return '<div class="card v37-metric"><span>' + E(t) + ' <b>' + ic + '</b></span><strong>' + E(String(v)) + '</strong><small>' + E(sub) + '</small></div>'; }

  function tasksTab() {
    var list = state.pmTasks.filter(function (t) {
      var p = projectOf(t);
      if (V.projectId && (!p || String(p.id) !== String(V.projectId))) return false;
      if (V.sprintId && String(t.sprintId) !== String(V.sprintId)) return false;
      if (V.who === 'me' && !isMe(t.assignee)) return false;
      if (V.who && V.who !== 'me' && t.assignee !== V.who) return false;
      if (V.team && (t.team || []).indexOf(V.team) < 0) return false;
      return true;
    });
    var assignees = Array.from(new Set(state.pmTasks.map(function (t) { return t.assignee; }).filter(Boolean)));
    return '<div class="card"><div class="tools v38-filters">' +
      '<select class="field" onchange="v38Set(\'projectId\',this.value)">' + opt(state.projects.map(function (p) { return [p.id, (p.code ? p.code + ' · ' : '') + p.name]; }), V.projectId, 'Tất cả dự án') + '</select>' +
      '<select class="field" onchange="v38Set(\'sprintId\',this.value)">' + opt(state.pmSprints.map(function (s) { return [s.id, s.name + (s.status === 'Active' ? ' (đang chạy)' : '')]; }), V.sprintId, 'Mọi Sprint') + '</select>' +
      '<select class="field" onchange="v38Set(\'who\',this.value)">' + opt([['me', 'Task của tôi']].concat(assignees.map(function (a) { return [a, a]; })), V.who, 'Mọi người') + '</select>' +
      '<select class="field" onchange="v38Set(\'team\',this.value)">' + opt(M.TEAMS, V.team, 'Mọi team') + '</select>' +
      '<span class="legend">' + list.length + ' task · ' + stats(list).velocity + '/' + stats(list).total + ' điểm</span></div>' +
      '<div class="v38-board">' + M.TASK_STAGES.map(function (st) {
        var col = list.filter(function (t) { return (t.status || 'Backlog') === st.id; });
        return '<div class="v38-col"><div class="v38-colh c-' + st.color + '">' + E(st.label) + ' <b>' + col.length + '</b></div>' + col.map(function (t) {
          var p = projectOf(t), late = t.status !== 'Done' && t.status !== 'Canceled' && t.deadline && t.deadline.slice(0, 10) < today();
          return '<div class="v38-tcard" onclick="v38OpenTask(\'' + E(t.id) + '\')"><div class="v38-tt">' + E(t.task || 'Task') + '</div><div class="legend">' + E(p ? (p.code || p.name) : '—') + (t.tag ? ' · ' + E(t.tag) : '') + '</div>' +
            '<div class="v38-tmeta"><span>' + E(t.assignee || 'Chưa giao') + '</span>' + (t.point ? '<b>' + num(t.point) + 'đ</b>' : '') + '</div>' + (t.deadline ? '<div class="legend ' + (late ? 'v38-red' : '') + '">⏰ ' + fmtD(t.deadline) + '</div>' : '') + '</div>';
        }).join('') + '</div>';
      }).join('') + '</div></div>';
  }

  // Năng lực theo Sprint (Employee Masterdata / Team / Review trong Lark)
  function sprintsTab() {
    var spr = state.pmSprints.slice().sort(function (a, b) { return String(b.start || '').localeCompare(String(a.start || '')); });
    var cur = spr.find(function (s) { return String(s.id) === String(V.reportSprint); }) || spr.find(function (s) { return s.status === 'Active'; }) || spr[0];
    var html = '<div class="v38-grid"><div class="card"><div class="between"><h3>Sprint</h3>' + (canSprint() ? '<button class="ghost" onclick="v38EditSprint()">＋ Sprint</button>' : '') + '</div>' +
      (spr.length ? spr.map(function (s) {
        var t = state.pmTasks.filter(function (x) { return String(x.sprintId) === String(s.id); }), st = stats(t);
        return '<div class="v38-sprint ' + (cur && cur.id === s.id ? 'on' : '') + '" onclick="v38Set(\'reportSprint\',\'' + E(s.id) + '\')"><div><b>' + E(s.name) + '</b> <span class="v38-pill c-' + (s.status === 'Active' ? 'blue' : s.status === 'Closed' ? 'green' : 'gray') + '">' + E(SPR_VN[s.status] || s.status) + '</span><div class="legend">' + fmtD(s.start) + ' – ' + fmtD(s.end) + ' · ' + st.count + ' task</div></div>' +
          '<div style="min-width:120px">' + bar(st.progress) + '</div>' + (canSprint() ? '<button class="ghost v38-x" onclick="event.stopPropagation();v38EditSprint(\'' + E(s.id) + '\')">Sửa</button>' : '') + '</div>';
      }).join('') : '<p class="legend">Chưa có Sprint. PM / trưởng phòng tạo Sprint (thường 2 tuần) rồi gắn task vào.</p>') + '</div>';
    if (!cur) return html + '</div>';
    var tasks = state.pmTasks.filter(function (x) { return String(x.sprintId) === String(cur.id) && x.status !== 'Canceled'; });
    var us = tasks.filter(function (t) { return t.tag === 'User Story'; }), work = tasks.filter(function (t) { return t.tag !== 'User Story'; });
    var pct = function (a) { return a.length ? Math.round(100 * a.filter(function (t) { return t.status === 'Done'; }).length / a.length) + '%' : '—'; };
    var st = stats(work);
    var users = {};
    (G.users || []).forEach(function (u) { users[u.name] = u; });
    var rows = {};
    work.forEach(function (t) { var n = t.assignee || 'Chưa giao'; var r = rows[n] = rows[n] || { name: n, target: 0, velocity: 0, count: 0, done: 0 }; r.target += num(t.point); r.count++; if (t.status === 'Done') { r.velocity += num(t.point); r.done++; } });
    var list = Object.keys(rows).map(function (k) { var r = rows[k], u = users[k] || {}; r.level = u.level || ''; r.team = u.prodTeam || ''; r.base = M.LEVEL_BASELINE[r.level] || 0; r.min = r.base * 0.7; r.lp = r.base ? r.velocity / r.base : null; r.cp = r.target ? r.velocity / r.target : null; return r; }).sort(function (a, b) { return b.velocity - a.velocity; });
    var teams = {};
    list.forEach(function (r) { var k = r.team || 'Khác'; var x = teams[k] = teams[k] || { team: k, base: 0, target: 0, velocity: 0, n: 0 }; x.base += r.base; x.target += r.target; x.velocity += r.velocity; x.n++; });
    var pc = function (v) { return v == null ? '—' : Math.round(v * 100) + '%'; };
    html += '<div class="card"><h3>' + E(cur.name) + ' · ' + fmtD(cur.start) + ' – ' + fmtD(cur.end) + '</h3><div class="cards v38-cards">' +
      card('Total Point', st.total, work.length + ' task (không tính User Story)', 'Σ') + card('Velocity', st.velocity, 'điểm đã Done', '↗') + card('Sprint Progress', pc(st.total ? st.velocity / st.total : 0), 'Velocity / Total Point', '◔') + card('% US / % Task', pct(us) + ' / ' + pct(work), 'tỉ lệ hoàn thành', '✓') + '</div>' +
      '<h4 style="margin:16px 0 6px">Năng lực nhân sự trong Sprint</h4><div class="tblwrap"><table class="tbl"><thead><tr><th>Nhân sự</th><th>Team</th><th>Cấp bậc</th><th class="r">Baseline</th><th class="r">Min (70%)</th><th class="r">Điểm được giao</th><th class="r">Velocity</th><th class="r">Level Perf.</th><th class="r">Commitment</th></tr></thead><tbody>' +
      (list.length ? list.map(function (r) { var warn = r.base && r.velocity < r.min; return '<tr><td><b>' + E(r.name) + '</b><div class="legend">' + r.done + '/' + r.count + ' task</div></td><td>' + E(r.team || '—') + '</td><td>' + E(r.level || '—') + '</td><td class="r">' + (r.base || '—') + '</td><td class="r">' + (r.base ? r.min.toFixed(1) : '—') + '</td><td class="r">' + r.target + '</td><td class="r ' + (warn ? 'v38-red' : '') + '"><b>' + r.velocity + '</b></td><td class="r">' + pc(r.lp) + '</td><td class="r">' + pc(r.cp) + '</td></tr>'; }).join('') : '<tr><td colspan="9" class="legend">Chưa có task trong Sprint này.</td></tr>') + '</tbody></table></div>' +
      (Object.keys(teams).length ? '<h4 style="margin:16px 0 6px">Theo team</h4><div class="tblwrap"><table class="tbl"><thead><tr><th>Team</th><th class="r">Nhân sự</th><th class="r">Baseline</th><th class="r">Điểm được giao</th><th class="r">Velocity</th><th class="r">Level Perf.</th><th class="r">Commitment</th></tr></thead><tbody>' +
        Object.keys(teams).map(function (k) { var x = teams[k]; return '<tr><td><b>' + E(x.team) + '</b></td><td class="r">' + x.n + '</td><td class="r">' + x.base + '</td><td class="r">' + x.target + '</td><td class="r"><b>' + x.velocity + '</b></td><td class="r">' + pc(x.base ? x.velocity / x.base : null) + '</td><td class="r">' + pc(x.target ? x.velocity / x.target : null) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '') +
      '<p class="legend">Baseline theo cấp bậc: Intern 15 · Junior 25 · Middle 40 · Senior/Lead/Manager/Director 55 · Expert 70 điểm/Sprint. Đặt cấp bậc & team sản xuất tại Cấu hình → Nhân sự. Velocity thấp hơn Min (70% baseline) được tô đỏ.</p></div></div>';
    return html;
  }
  function page38() { ensure(); return header() + (V.tab === 'tasks' ? tasksTab() : V.tab === 'sprints' ? sprintsTab() : projectsTab()); }
  G.v38projectsPage = page38;
  // V4.7: dùng chung quy tắc & quyền cho giao diện base mới (v47/projects.js)
  G.v38pm = { isUS: isUS, transMissing: transMissing, ctxOf: ctxOf, hideBrief: hideBrief, readProject: function (p) { return readProject(p); }, readTask: function (t) { return readTask(t); }, M: M, CAT_VN: CAT_VN, PRI_VN: PRI_VN, EPIC_VN: EPIC_VN, SPR_VN: SPR_VN, ensure: ensure, isManager: isManager, canManage: canManage, isMember: isMember, canSprint: canSprint, projectOf: projectOf, tasksOf: tasksOf, epicsOf: epicsOf, stats: stats, missing: missing, stageOf: stageOf, isMe: isMe, me: me, field: field, get PF() { return hideBrief() ? PF.filter(function (f) { return f[0] !== 'brief'; }) : PF; }, get TF() { return TF; }, checks: checks, people: people, opt: opt, commit: commit, fmtD: fmtD, today: today, uid: uid };
  window.v38Tab = function (t) { V.tab = t; render(); };
  window.v38Set = function (k, v, keep) { V[k] = v; render(); if (keep) setTimeout(function () { var el = document.getElementById('v38q'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0); };

  // ---------- Hồ sơ dự án ----------
  var PF = [['name', 'Tên dự án', 'text', 'full'], ['code', 'Mã dự án', 'text'], ['customer', 'Khách hàng', 'text'], ['category', 'Phân loại', 'cat'], ['priority', 'Ưu tiên', 'pri'],
    ['pm', 'PM', 'user'], ['productionLead', 'Lead sản xuất', 'user'], ['closedDate', 'Ngày chốt', 'date'], ['actualStart', 'Bắt đầu thực tế', 'date'], ['deadline', 'Deadline', 'date'], ['actualFinish', 'Hoàn thành thực tế', 'date'],
    ['drive', 'Link Drive', 'url'], ['brief', 'Link Brief', 'url'], ['groupChat', 'Nhóm chat (Lark/Zalo)', 'url'], ['deliverables', 'Sản phẩm bàn giao', 'area', 'full'], ['notes', 'Ghi chú', 'area', 'full']];
  function field(pfx, f, val, ro) {
    var id = pfx + f[0], dis = ro ? ' disabled' : '', cls = f[3] === 'full' ? 'full' : '';
    var users = people();
    if (f[2] === 'cat') return '<div><label>' + f[1] + '</label><select class="field" id="' + id + '"' + dis + '>' + opt(M.CATEGORIES.map(function (c) { return [c, CAT_VN[c] || c]; }), val, '—') + '</select></div>';
    if (f[2] === 'pri') return '<div><label>' + f[1] + '</label><select class="field" id="' + id + '"' + dis + '>' + opt(M.PRIORITIES.map(function (c) { return [c, PRI_VN[c]]; }), val, '—') + '</select></div>';
    if (f[2] === 'tpri') return '<div><label>' + f[1] + '</label><select class="field" id="' + id + '"' + dis + '>' + opt(M.TASK_PRIORITIES, val, '—') + '</select></div>';
    if (f[2] === 'tag') return '<div><label>' + f[1] + '</label><select class="field" id="' + id + '"' + dis + '>' + opt(M.TAGS, val, '—') + '</select></div>';
    if (f[2] === 'user') { if (val && users.indexOf(val) < 0) users.unshift(val); return '<div><label>' + f[1] + '</label><select class="field" id="' + id + '"' + dis + '>' + opt(users, val, '— Chưa chọn —') + '</select></div>'; }
    if (f[2] === 'area') return '<div class="' + cls + '"><label>' + f[1] + '</label><textarea class="field" rows="2" id="' + id + '"' + dis + '>' + E(val || '') + '</textarea></div>';
    if (f[2] === 'date') return '<div><label>' + f[1] + '</label><input type="date" class="field" id="' + id + '" value="' + E(String(val || '').slice(0, 10)) + '"' + dis + '></div>';
    if (f[2] === 'num') return '<div><label>' + f[1] + '</label><input type="number" min="0" step="0.5" class="field" id="' + id + '" value="' + E(val == null ? '' : val) + '"' + dis + '></div>';
    if (f[2] === 'url') return '<div class="' + cls + '"><label>' + f[1] + (val && /^https?:/.test(val) ? ' <a href="' + E(val) + '" target="_blank" rel="noopener">mở ↗</a>' : '') + '</label><input class="field" id="' + id + '" value="' + E(val || '') + '"' + dis + ' placeholder="https://"></div>';
    return '<div class="' + cls + '"><label>' + f[1] + '</label><input class="field" id="' + id + '" value="' + E(val || '') + '"' + dis + '></div>';
  }
  function checks(id, all, sel, ro) { return '<div class="v38-checks" id="' + id + '">' + all.map(function (x) { return '<label><input type="checkbox" value="' + E(x) + '"' + ((sel || []).indexOf(x) >= 0 ? ' checked' : '') + (ro ? ' disabled' : '') + '> ' + E(x) + '</label>'; }).join('') + '</div>'; }
  var checked = function (id) { return Array.prototype.map.call(document.querySelectorAll('#' + id + ' input:checked'), function (i) { return i.value; }); };
  function stepper(list, cur, onclick, ro) {
    var cur0 = stageOf(list, cur).id;
    return '<div class="v38-steps">' + list.map(function (s) { return '<button class="' + (s.id === cur0 ? 'on c-' + s.color : '') + '"' + (ro ? ' disabled' : ' onclick="' + onclick + '(\'' + s.id + '\')"') + '>' + E(s.label) + '</button>'; }).join('') + '</div>';
  }
  function projectDrawer(id) {
    var p = state.projects.find(function (x) { return String(x.id) === String(id); }); if (!p) return '';
    var ro = !canManage(p), eps = epicsOf(p), ts = tasksOf(p), s = stats(ts);
    var miss = missing(M.PROJECT_RULES, p.stage, p, { epicCount: eps.length });
    var deal = (state.deals || []).find(function (d) { return String(d.id) === String(p.dealId); });
    return '<div class="drawerbg"><aside class="drawer v38-drawer"><div class="between"><div><div class="legend">DỰ ÁN ' + E(p.code || '') + '</div><h2>' + E(p.name) + '</h2>' + (deal ? '<div class="legend">Cơ hội: <a href="#" onclick="event.preventDefault();page=\'deals\';drawer={type:\'deal\',id:' + JSON.stringify(deal.id).replace(/"/g, '&quot;') + '};render()">' + E((deal.quote ? deal.quote + ' · ' : '') + deal.name) + '</a> · Sales ' + E(deal.sales || '') + '</div>' : '') + '</div><button class="ghost" onclick="closeDrawer()">✕</button></div>' +
      stepper(M.PROJECT_STAGES, p.stage, 'v38ProjectStage', ro) +
      (miss.length && !stageOf(M.PROJECT_STAGES, p.stage).end ? '<div class="v38-need">Để chuyển sang giai đoạn sau cần: <b>' + miss.map(E).join(', ') + '</b></div>' : '') +
      '<div class="cards v38-cards mini">' + card('Tiến độ', Math.round(100 * s.progress) + '%', s.velocity + '/' + s.total + ' điểm', '◔') + card('Task', s.done + '/' + s.count, s.overdue + ' quá hạn', '☑') + card('Epic', eps.length, eps.filter(function (e) { return e.status === 'Completed'; }).length + ' hoàn thành', '◆') + '</div>' +
      (ro ? '<p class="v38-ro">Anh/chị đang xem. PM, Lead sản xuất hoặc quản lý mới sửa được thông tin dự án.</p>' : '') +
      '<div class="formgrid">' + G.v38pm.PF.map(function (f) { return field('v38p_', f, p[f[0]], ro); }).join('') +
      '<div class="full"><label>Dịch vụ</label>' + checks('v38p_services', M.SERVICES.concat((p.services || []).filter(function (x) { return M.SERVICES.indexOf(x) < 0; })), p.services, ro) + '</div>' +
      '<div class="full"><label>Nhân sự tham gia</label>' + checks('v38p_members', people(function (u) { return u.role !== 'accountant'; }), p.members, ro) + '</div></div>' +
      (ro ? '' : '<div class="btnrow"><button class="btn" onclick="v38SaveProject(\'' + E(p.id) + '\')">Lưu dự án</button>' + (isManager() && !ts.length ? '<button class="ghost danger" onclick="v38DeleteProject(\'' + E(p.id) + '\')">Xoá dự án</button>' : '') + '</div>') +
      '<div class="between" style="margin-top:22px"><h3 class="v37-h" style="margin:0">Epic / Milestone (' + eps.length + ')</h3>' + (ro ? '' : '<button class="ghost" onclick="v38EditEpic(\'\',\'' + E(p.id) + '\')">＋ Epic</button>') + '</div><div class="v37-list">' +
      (eps.length ? eps.map(function (e) {
        var et = ts.filter(function (t) { return String(t.epicId) === String(e.id); }), es = stats(et);
        return '<div class="v37-item" onclick="v38EditEpic(\'' + E(e.id) + '\')"><div><b>' + E(e.name) + '</b> <span class="tag">' + E(EPIC_VN[e.status] || e.status || '') + '</span><div class="legend">' + fmtD(e.begin) + ' → ' + fmtD(e.deadline) + ' · ' + es.done + '/' + es.count + ' task · ' + es.velocity + '/' + (es.total || num(e.estPoints)) + ' điểm</div></div><div style="min-width:110px">' + bar(es.count ? es.done / es.count : 0) + '</div></div>';
      }).join('') : '<p class="legend">Chia dự án thành các Epic (giai đoạn / hạng mục bàn giao) trước khi giao task.</p>') + '</div>' +
      '<div class="between" style="margin-top:22px"><h3 class="v37-h" style="margin:0">Task (' + ts.length + ')</h3>' + (isMember(p) ? '<button class="ghost" onclick="v38NewTask(\'' + E(p.id) + '\')">＋ Task</button>' : '') + '</div><div class="v37-list">' +
      (ts.length ? ts.slice().sort(function (a, b) { return String(a.deadline || '9').localeCompare(String(b.deadline || '9')); }).map(function (t) {
        return '<div class="v37-item" onclick="v38OpenTask(\'' + E(t.id) + '\')"><div><b>' + E(t.task) + '</b><div class="legend">' + E(t.assignee || 'Chưa giao') + ' · ' + E(t.tag || '') + (t.point ? ' · ' + num(t.point) + ' điểm' : '') + (t.deadline ? ' · ⏰ ' + fmtD(t.deadline) : '') + '</div></div>' + pill(M.TASK_STAGES, t.status || 'Backlog') + '</div>';
      }).join('') : '<p class="legend">Chưa có task.</p>') + '</div></aside></div>';
  }
  var val = function (id) { var el = document.getElementById(id); return el ? (el.value || '').trim() : undefined; };
  function readProject(p) {
    var x = JSON.parse(JSON.stringify(p));
    PF.forEach(function (f) { var v = val('v38p_' + f[0]); if (v !== undefined) x[f[0]] = v; }); // ô không hiển thị (vd Brief bị ẩn) → giữ nguyên
    x.services = checked('v38p_services'); x.members = checked('v38p_members');
    x.account = x.account || x.pm; x.updatedAt = new Date().toISOString(); x.updatedBy = me();
    return x;
  }
  function commit(list, rec) { var i = state[list].findIndex(function (r) { return String(r.id) === String(rec.id); }); if (i >= 0) state[list][i] = rec; else state[list].unshift(rec); }
  window.v38OpenProject = function (id) { drawer = { type: 'v38project', id: id }; render(); };
  window.v38SaveProject = function (id, silent) {
    var p = state.projects.find(function (x) { return String(x.id) === String(id); }); if (!p) return;
    var x = readProject(p);
    if (!x.name) { notice('Nhập tên dự án'); return; }
    commit('projects', x); save(); render(); if (!silent) notice('Đã lưu dự án');
  };
  window.v38ProjectStage = function (to) {
    var p = state.projects.find(function (x) { return String(x.id) === String(drawer.id); }); if (!p || p.stage === to) return;
    var x = readProject(p), from = p.stage || 'Not Started';
    if (['In Progress', 'UAT', 'Done'].indexOf(to) >= 0 && !x.actualStart) x.actualStart = today();
    if (['UAT', 'Done'].indexOf(to) >= 0 && from === 'UAT' && !x.actualFinish) x.actualFinish = today();
    if (to !== 'Canceled') {
      var miss = missing(M.PROJECT_RULES, from, x, { epicCount: epicsOf(p).length });
      if (miss.length) { notice('Chưa chuyển sang "' + stageOf(M.PROJECT_STAGES, to).label + '": còn thiếu ' + miss.join(', ')); return; }
    }
    if (to === 'Done' && !x.actualFinish) x.actualFinish = today();
    if (to === 'In Progress' && !x.actualStart) x.actualStart = today();
    x.stage = to; if (to === 'In Progress') x.status = 'Đang triển khai'; if (to === 'Done') x.status = 'Hoàn thành'; if (to === 'Canceled') x.status = 'Đã huỷ';
    x.history = (x.history || []).concat([{ at: new Date().toISOString(), by: me(), text: from + ' → ' + to }]).slice(-50);
    commit('projects', x); save(); render(); notice('Dự án chuyển sang "' + stageOf(M.PROJECT_STAGES, to).label + '"');
  };
  window.v38NewProject = function () {
    var yr = new Date().getFullYear(), n = state.projects.filter(function (p) { return String(p.code || '').indexOf('DA-' + yr) === 0; }).length + 1;
    var p = { id: uid('prj_'), code: 'DA-' + yr + '-N' + String(n).padStart(3, '0'), name: 'Dự án mới', customer: '', category: 'Internal Op', priority: 'Medium', stage: 'Not Started', status: 'Mới', pm: me(), productionLead: '', members: [], services: [], createdBy: me(), createdAt: new Date().toISOString() };
    state.projects.unshift(p); save(); drawer = { type: 'v38project', id: p.id }; V.tab = 'projects'; goto('projects');
  };
  window.v38DeleteProject = function (id) {
    G.ask('Xoá dự án này cùng các Epic?', { ok: 'Xoá', danger: true }).then(function (y) { if (!y) return; state.projects = state.projects.filter(function (p) { return String(p.id) !== String(id); }); state.pmEpics = state.pmEpics.filter(function (e) { return String(e.projectId) !== String(id); }); drawer = null; save(); render(); });
  };

  // ---------- Epic ----------
  window.v38EditEpic = function (id, projectId) {
    var e = state.pmEpics.find(function (x) { return String(x.id) === String(id); }) || { id: '', projectId: projectId, name: '', status: 'Not Started', begin: today(), deadline: '', estPoints: '', internalTag: '' };
    var p = state.projects.find(function (x) { return String(x.id) === String(e.projectId); }), ro = !canManage(p);
    G.modal('<div class="between"><h2>' + (e.id ? 'Epic' : 'Thêm Epic') + '</h2><button class="ghost" onclick="g32Close()">✕</button></div><div class="g32-grid2">' +
      '<label class="g32-label full">Tên Epic / Milestone<input class="field" id="v38e_name" value="' + E(e.name) + '"' + (ro ? ' disabled' : '') + ' placeholder="vd: Dựng 3D phối cảnh tổng"></label>' +
      '<label class="g32-label full">Milestone / mô tả mốc bàn giao<input class="field" id="v38e_milestone" value="' + E(e.milestone || '') + '"' + (ro ? ' disabled' : '') + '></label>' +
      '<label class="g32-label">Trạng thái<select class="field" id="v38e_status"' + (ro ? ' disabled' : '') + '>' + opt(M.EPIC_STATUS.map(function (s) { return [s, EPIC_VN[s]]; }), e.status) + '</select></label>' +
      '<label class="g32-label">Điểm dự kiến<input class="field" type="number" id="v38e_estPoints" value="' + E(e.estPoints) + '"' + (ro ? ' disabled' : '') + '></label>' +
      '<label class="g32-label">Bắt đầu<input class="field" type="date" id="v38e_begin" value="' + E(e.begin || '') + '"' + (ro ? ' disabled' : '') + '></label>' +
      '<label class="g32-label">Deadline<input class="field" type="date" id="v38e_deadline" value="' + E(e.deadline || '') + '"' + (ro ? ' disabled' : '') + '></label>' +
      '<label class="g32-label">Hoàn thành thực tế<input class="field" type="date" id="v38e_actualFinish" value="' + E(e.actualFinish || '') + '"' + (ro ? ' disabled' : '') + '></label>' +
      '<label class="g32-label">Nhãn nội bộ<select class="field" id="v38e_internalTag"' + (ro ? ' disabled' : '') + '>' + opt(['Training', 'SOP', 'Asset'], e.internalTag, '—') + '</select></label></div>' +
      (ro ? '' : '<div class="g32-actions">' + (e.id ? '<button class="ghost danger" onclick="v38DelEpic(\'' + E(e.id) + '\')">Xoá</button>' : '') + '<button class="btn" onclick="v38SaveEpic(\'' + E(e.id) + '\',\'' + E(e.projectId) + '\')">Lưu Epic</button></div>') +
      (G.pmTransBox && !ro && e.id ? G.pmTransBox('epic', e) : ''));
  };
  // V5.1 · Chuyển trạng thái Epic theo điều kiện (máy chủ kiểm tra lại)
  function readEpic(e) { var x = JSON.parse(JSON.stringify(e)); ['name', 'milestone', 'status', 'estPoints', 'begin', 'deadline', 'actualFinish', 'internalTag'].forEach(function (k) { var v = val('v38e_' + k); if (v !== undefined) x[k] = v; }); x.status = e.status || 'Not Started'; return x; }
  window.v38EpicStage = function (id, to) {
    var e = state.pmEpics.find(function (x) { return String(x.id) === String(id); }); if (!e) return;
    var x = document.getElementById('v38e_name') ? readEpic(e) : JSON.parse(JSON.stringify(e)), from = e.status || 'Not Started';
    var miss = transMissing('epic', from, to, x, ctxOf('epic', x));
    if (miss.length) { notice('Chưa chuyển Epic sang "' + stageOf(M.EPIC_STAGES, to).label + '": còn thiếu ' + miss.join(', ')); return; }
    if (to === 'Completed' && !x.actualFinish) x.actualFinish = today();
    x.status = to; x.history = (x.history || []).concat([{ at: new Date().toISOString(), by: me(), text: from + ' → ' + to }]).slice(-30);
    commit('pmEpics', x); G.closeModal(); save(); render(); notice('Epic chuyển sang "' + stageOf(M.EPIC_STAGES, to).label + '"');
  };
  G.v38pm.readEpic = readEpic;
  window.v38SaveEpic = function (id, projectId) {
    var x = state.pmEpics.find(function (e) { return String(e.id) === String(id); });
    x = x ? JSON.parse(JSON.stringify(x)) : { id: uid('ep_'), projectId: projectId, createdBy: me(), createdAt: new Date().toISOString() };
    ['name', 'milestone', 'status', 'estPoints', 'begin', 'deadline', 'actualFinish', 'internalTag'].forEach(function (k) { var v = val('v38e_' + k); if (v !== undefined) x[k] = v; });
    if (!x.name) { notice('Nhập tên Epic'); return; }
    if (x.status === 'Completed' && !x.actualFinish) x.actualFinish = today();
    commit('pmEpics', x); G.closeModal(); save(); render(); notice('Đã lưu Epic');
  };
  window.v38DelEpic = function (id) {
    if (state.pmTasks.some(function (t) { return String(t.epicId) === String(id); })) { notice('Epic còn task, chuyển task sang Epic khác trước khi xoá'); return; }
    state.pmEpics = state.pmEpics.filter(function (e) { return String(e.id) !== String(id); }); G.closeModal(); save(); render();
  };

  // ---------- Task ----------
  var TF = [['task', 'Tên task', 'text', 'full'], ['tag', 'Loại', 'tag'], ['priority', 'Ưu tiên', 'tpri'], ['point', 'Task Point', 'num'], ['assignee', 'Người thực hiện', 'user'],
    ['deadline', 'Deadline', 'date'], ['actualStart', 'Bắt đầu thực tế', 'date'], ['actualFinish', 'Hoàn thành thực tế', 'date'], ['description', 'Mô tả / yêu cầu', 'area', 'full'], ['result', 'Kết quả bàn giao', 'area', 'full'], ['resultLink', 'Link kết quả', 'url', 'full']];
  function taskDrawer(id) {
    var t = state.pmTasks.find(function (x) { return String(x.id) === String(id); }); if (!t) return '';
    var p = projectOf(t), mgr = canManage(p), mine = isMe(t.assignee), staffOnly = !mgr && mine, ro = !mgr && !mine;
    var lock = function (k) { return ro || (staffOnly && M.STAFF_TASK_FIELDS.indexOf(k) < 0); };
    var projs = state.projects.filter(function (x) { return canManage(x) || String(x.id) === String(t.projectId) || (isMember(x) && !t.projectId); });
    var eps = p ? epicsOf(p) : [];
    var us = isUS(t), kind = us ? 'us' : 'task', st0 = t.status || 'Backlog';
    var miss = transMissing(kind, st0, ((M.STAGE_NEXT || {})[kind] || {})[st0], t, ctxOf(kind, t));
    var stories = state.pmTasks.filter(function (x) { return x.tag === 'User Story' && x.id !== t.id && !x._new && p && String((projectOf(x) || {}).id) === String(p.id) && (!t.epicId || !x.epicId || String(x.epicId) === String(t.epicId)); });
    return '<div class="drawerbg"><aside class="drawer v38-drawer v51-kind-' + kind + '"><div class="between"><div><div class="legend"><span class="v51-badge k-' + kind + '">' + (us ? 'US' : 'TASK') + '</span> ' + E(t.code || '') + (p ? ' · ' + E(p.code || p.name) : '') + '</div><h2>' + E(t.task || (us ? 'User Story mới' : 'Task mới')) + '</h2></div><button class="ghost" onclick="closeDrawer()">✕</button></div>' +
      stepper(M.TASK_STAGES, t.status || 'Backlog', 'v38TaskStage', ro) +
      (miss.length && !stageOf(M.TASK_STAGES, t.status || 'Backlog').end ? '<div class="v38-need">Để chuyển bước tiếp cần: <b>' + miss.map(E).join(', ') + '</b></div>' : '') +
      (ro ? '<p class="v38-ro">Anh/chị đang xem task của người khác.</p>' : staffOnly ? '<p class="v38-ro">Anh/chị cập nhật trạng thái, kết quả và ngày thực tế. Các thông tin khác do PM điều chỉnh.</p>' : '') +
      '<div class="formgrid"><div class="full"><label>Dự án</label><select class="field" id="v38t_projectId" onchange="v38TaskProject(this.value)"' + (lock('projectId') ? ' disabled' : '') + '>' + opt(projs.map(function (x) { return [x.id, (x.code ? x.code + ' · ' : '') + x.name]; }), p ? p.id : '', '— Chọn dự án —') + '</select></div>' +
      '<div><label>Epic</label><select class="field" id="v38t_epicId"' + (lock('epicId') ? ' disabled' : '') + '>' + opt(eps.map(function (e) { return [e.id, e.name]; }), t.epicId, '—') + '</select></div>' +
      '<div><label>Sprint</label><select class="field" id="v38t_sprintId"' + (lock('sprintId') ? ' disabled' : '') + '>' + opt(allSprints().filter(function (s) { return s.status !== 'Closed' || String(s.id) === String(t.sprintId); }).map(function (s) { return [s.id, s.name + (s.status === 'Active' ? ' · đang chạy' : '')]; }), t.sprintId, '—') + '</select></div>' +
      TF.map(function (f) { var f2 = us && f[0] === 'assignee' ? [f[0], 'Người phụ trách', f[2]] : us && f[0] === 'task' ? [f[0], 'Tên User Story', f[2], f[3]] : f; return field('v38t_', f2, t[f[0]], lock(f[0])); }).join('') +
      (us ? '' : '<div><label>Thuộc User Story</label><select class="field" id="v38t_parentId"' + (lock('parentId') ? ' disabled' : '') + '>' + opt(stories.map(function (s) { return [s.id, s.task]; }), t.parentId, '— Gắn thẳng Epic —') + '</select></div>') +
      '<div class="full"><label>Team</label>' + checks('v38t_team', M.TEAMS, t.team, lock('team')) + '</div></div>' +
      (ro ? '' : '<div class="btnrow"><button class="btn" onclick="v38SaveTask(\'' + E(t.id) + '\')">Lưu task</button>' + (mgr ? '<button class="ghost danger" onclick="v38DelTask(\'' + E(t.id) + '\')">Xoá</button>' : '') + '</div>') +
      ((t.statusHistory || []).length ? '<h3 class="v37-h">Lịch sử</h3><div class="legend">' + t.statusHistory.slice(-8).reverse().map(function (h) { return E(new Date(h.at).toLocaleString('vi-VN') + ' · ' + h.by + ' · ' + h.text); }).join('<br>') + '</div>' : '') +
      (G.pmTransBox && !ro ? G.pmTransBox(kind, t) : '') + '</aside></div>';
  }
  function readTask(t) {
    var x = JSON.parse(JSON.stringify(t)), p = projectOf(t), mgr = canManage(p);
    var setF = function (k, v) { if (v === undefined) return; if (!mgr && M.STAFF_TASK_FIELDS.indexOf(k) < 0) return; x[k] = v; };
    setF('projectId', val('v38t_projectId')); setF('epicId', val('v38t_epicId')); setF('sprintId', val('v38t_sprintId')); setF('parentId', val('v38t_parentId'));
    TF.forEach(function (f) { var v = val('v38t_' + f[0]); if (f[2] === 'num' && v !== undefined) v = v === '' ? '' : Number(v); setF(f[0], v); });
    if (document.getElementById('v38t_team')) setF('team', checked('v38t_team'));
    x.updatedAt = new Date().toISOString(); x.updatedBy = me();
    return x;
  }
  window.v38OpenTask = function (id) { drawer = { type: 'v38task', id: id }; render(); };
  window.v38TaskProject = function (pid) { var t = state.pmTasks.find(function (x) { return String(x.id) === String(drawer.id); }); if (!t) return; var x = readTask(t); x.projectId = pid; x.epicId = ''; commit('pmTasks', x); render(); };
  window.v38NewTask = function (projectId) {
    ensure();
    var p = state.projects.find(function (x) { return String(x.id) === String(projectId || V.projectId); }) || state.projects.find(function (x) { return canManage(x); }) || state.projects.find(isMember);
    if (!p) { notice('Anh/chị chưa tham gia dự án nào để tạo task'); return; }
    var active = allSprints().find(function (s) { return s.status === 'Active'; });
    var n = state.pmTasks.reduce(function (m, t) { return Math.max(m, num(String(t.code || '').replace(/\D/g, ''))); }, 0) + 1;
    var t = { id: uid('tsk_'), code: 'TSK-' + n, projectId: p.id, epicId: (epicsOf(p)[0] || {}).id || '', sprintId: active ? active.id : '', task: '', tag: 'Task', priority: 'Trung bình', point: '', assignee: canManage(p) ? '' : me(), team: [], status: 'Backlog', createdBy: me(), createdAt: new Date().toISOString(), _new: true };
    state.pmTasks.unshift(t); drawer = { type: 'v38task', id: t.id }; if (page !== 'projects') goto('projects'); else render();
    setTimeout(function () { var el = document.getElementById('v38t_task'); if (el) el.focus(); }, 30);
  };
  window.v38SaveTask = function (id) {
    var t = state.pmTasks.find(function (x) { return String(x.id) === String(id); }); if (!t) return;
    var x = readTask(t); delete x._new;
    if (!x.task) { notice('Nhập tên task'); return; }
    if (!x.projectId && !x.epicId) { notice('Chọn dự án'); return; }
    commit('pmTasks', x); save(); render(); notice('Đã lưu task');
  };
  window.v38TaskStage = function (to) {
    var t = state.pmTasks.find(function (x) { return String(x.id) === String(drawer.id); }); if (!t) return;
    var x = readTask(t), from = t.status || 'Backlog';
    if (from === to) return;
    var order = M.TASK_STAGES.map(function (s) { return s.id; }), a = order.indexOf(from), b = order.indexOf(to);
    // ngày thực tế tự điền khi chuyển trạng thái
    if (b >= order.indexOf('In Progress') && to !== 'Canceled' && !x.actualStart) x.actualStart = today();
    if (to === 'Done' && !x.actualFinish) x.actualFinish = today();
    if (to !== 'Canceled' && b > a) {
      var kind = isUS(x) ? 'us' : 'task', miss = transMissing(kind, from, to, x, ctxOf(kind, x));
      if (miss.length) { commit('pmTasks', x); render(); notice('Chưa chuyển sang "' + stageOf(M.TASK_STAGES, to).label + '": còn thiếu ' + miss.join(', ')); return; }
    }
    if (to === 'In Progress' && !x.actualStart) x.actualStart = today();
    if (to === 'Done' && !x.actualFinish) x.actualFinish = today();
    x.status = to; delete x._new;
    x.statusHistory = (x.statusHistory || []).concat([{ at: new Date().toISOString(), by: me(), text: from + ' → ' + to }]).slice(-30);
    if (!x.task) { notice('Nhập tên task'); return; }
    commit('pmTasks', x); save(); render(); notice('Task chuyển sang "' + stageOf(M.TASK_STAGES, to).label + '"');
  };
  window.v38DelTask = function (id) { G.ask('Xoá task này?', { ok: 'Xoá', danger: true }).then(function (y) { if (!y) return; state.pmTasks = state.pmTasks.filter(function (t) { return String(t.id) !== String(id); }); drawer = null; save(); render(); }); };

  // ---------- Sprint ----------
  window.v38EditSprint = function (id) {
    var s = state.pmSprints.find(function (x) { return String(x.id) === String(id); }) || { id: '', name: 'Sprint ' + (state.pmSprints.length + 1), start: today(), end: new Date(Date.now() + 13 * 864e5).toISOString().slice(0, 10), status: 'Upcoming' };
    G.modal('<div class="between"><h2>' + (s.id ? 'Sửa Sprint' : 'Thêm Sprint') + '</h2><button class="ghost" onclick="g32Close()">✕</button></div><div class="g32-grid2">' +
      '<label class="g32-label full">Tên Sprint<input class="field" id="v38s_name" value="' + E(s.name) + '"></label>' +
      '<label class="g32-label">Bắt đầu<input class="field" type="date" id="v38s_start" value="' + E(s.start || '') + '"></label><label class="g32-label">Kết thúc<input class="field" type="date" id="v38s_end" value="' + E(s.end || '') + '"></label>' +
      '<label class="g32-label">Trạng thái<select class="field" id="v38s_status">' + opt(M.SPRINT_STATUS.map(function (x) { return [x, SPR_VN[x]]; }), s.status) + '</select></label></div>' +
      '<p class="g32-muted">Chỉ một Sprint "Đang chạy" tại một thời điểm; Sprint đang chạy cũ sẽ chuyển "Đã đóng".</p><div class="g32-actions"><button class="btn" onclick="v38SaveSprint(\'' + E(s.id) + '\')">Lưu Sprint</button></div>');
  };
  window.v38SaveSprint = function (id) {
    var x = state.pmSprints.find(function (s) { return String(s.id) === String(id); });
    x = x ? JSON.parse(JSON.stringify(x)) : { id: uid('spr_'), createdBy: me() };
    ['name', 'start', 'end', 'status'].forEach(function (k) { x[k] = val('v38s_' + k); });
    if (!x.name) { notice('Nhập tên Sprint'); return; }
    if (x.status === 'Active') state.pmSprints.forEach(function (s) { if (s.status === 'Active' && s.id !== x.id) s.status = 'Closed'; });
    commit('pmSprints', x); G.closeModal(); save(); render(); notice('Đã lưu Sprint');
  };

  // ---------- Gắn vào hệ thống ----------
  var baseDrawer = window.drawDrawer;
  window.drawDrawer = function () {
    if (drawer && drawer.type === 'v38project') return projectDrawer(drawer.id);
    if (drawer && drawer.type === 'v38task') return taskDrawer(drawer.id);
    return baseDrawer.apply(this, arguments);
  };
  try { drawDrawer = window.drawDrawer; } catch (e) {}
  if (typeof window.closeDrawer === 'function') {
    var baseClose = window.closeDrawer;
    window.closeDrawer = function () {
      if (drawer && drawer.type === 'v38task') { var t = state.pmTasks.find(function (x) { return String(x.id) === String(drawer.id); }); if (t && t._new) state.pmTasks = state.pmTasks.filter(function (x) { return x !== t; }); drawer = null; render(); return; }
      if (drawer && drawer.type === 'v38project') { drawer = null; render(); return; }
      return baseClose.apply(this, arguments);
    };
    try { closeDrawer = window.closeDrawer; } catch (e) {}
  }
  // Trợ lý nhắc việc: task dự án của tôi
  if (typeof window.v2TaskListForAssistant === 'function') {
    var baseList = window.v2TaskListForAssistant;
    window.v2TaskListForAssistant = function () {
      var arr = baseList.apply(this, arguments) || [];
      try { (state.pmTasks || []).forEach(function (t) { if (isMe(t.assignee) && ['Done', 'Canceled'].indexOf(t.status) < 0) arr.push({ text: 'Task dự án: ' + t.task, due: t.deadline ? String(t.deadline).slice(0, 10) + 'T17:00' : '', _pm: true }); }); } catch (e) {}
      return arr;
    };
  }
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    if (page !== 'projects') return;
    var c = document.querySelector('main .content'); if (!c || c.querySelector('.v38-tabs, .pm47')) return;
    c.innerHTML = G.pm47Page ? G.pm47Page() : page38();
    if (G.pm47Page) { if (G.pm47AfterPaint) G.pm47AfterPaint(c); return; }
    if (G.v37 && G.v37.labelClose) G.v37.labelClose(document);
    var h = c.querySelector('h1'); if (h && G.scopeText) { var b = document.createElement('span'); b.className = 'v37-scope lv-' + G.scopeLevel('projects'); b.textContent = '🔒 ' + G.scopeText('projects'); h.appendChild(b); }
  });
})();
