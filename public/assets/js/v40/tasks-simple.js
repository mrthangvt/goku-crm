/* Goku CRM V4.0 · "Việc cần làm" dạng nhắc việc cho Nhân viên Sales
   Sales chỉ cần biết hôm nay phải làm gì: tổng hợp việc đang chờ (quá hạn → hôm nay → sắp tới), Lead mới chưa liên hệ,
   đánh dấu xong một chạm. Không có tạo / chỉ định / danh sách tác vụ (quản lý vẫn dùng bảng đầy đủ).
   Admin chọn vai trò dùng dạng này tại Cấu hình → Phân quyền (mặc định: Nhân viên Sales). */
(function () {
  'use strict';
  var G = window.GOKU, E = G.esc || function (s) { return String(s == null ? '' : s); };
  var full = window.tasksPage;
  var DEFAULT_ROLES = ['sales'];
  var V = { showDone: false, open: {} };
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var role = function () { return G.mode === 'server' ? (G.user && G.user.role) : (state.v2Role || 'admin'); };
  var me = function () { return G.me ? G.me() : (G.user && G.user.name); };
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var day = function (off) { var d = new Date(); d.setDate(d.getDate() + (off || 0)); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var fmt = function (s) { if (!s) return ''; var t = String(s), d = t.slice(0, 10).split('-'); return d.length === 3 ? d[2] + '/' + d[1] + (t.length > 11 ? ' ' + t.slice(11, 16) : '') : t; };

  G.simpleTaskRoles = function () { var r = state.dataScopes && state.dataScopes.simpleTasks; return Array.isArray(r) ? r : DEFAULT_ROLES; };
  G.useSimpleTasks = function () { return G.simpleTaskRoles().indexOf(role()) >= 0; };

  function mine(t) {
    var n = low(me()), owners = (t.owners && t.owners.length ? t.owners : [t.sales]).filter(Boolean).map(low);
    if (owners.indexOf(n) >= 0) return true;
    return !owners.length && t.ownerRole && t.ownerRole === role();
  }
  var LINK = { lead: ['leads', 'Lead'], deal: ['deals', 'Cơ hội'], contract: ['contracts', 'Hợp đồng'], receipt: ['receipts', 'Phiếu thu'], project: ['projects', 'Dự án'] };
  function refLabel(t) {
    if (!t.refType || !LINK[t.refType]) return '';
    var r = (state[LINK[t.refType][0]] || []).find(function (x) { return String(x.id) === String(t.refId); });
    if (!r) return '';
    return '<button class="v40-ref" onclick="event.stopPropagation();v35Link(\'' + t.refType + '\',\'' + E(String(t.refId)) + '\')">' + LINK[t.refType][1] + ': ' + E(r.code ? r.code + ' · ' + (r.name || r.customer || '') : (r.name || r.title || r.customer || r.id)) + ' ↗</button>';
  }
  function row(t, kind) {
    var id = E(String(t.id)), open = V.open[t.id];
    var subs = (t.subtasks || []), sd = subs.filter(function (s) { return s.done; }).length;
    return '<div class="v40-trow ' + kind + (t.done ? ' done' : '') + '"><label class="v40-tcheck" title="' + (t.done ? 'Mở lại' : 'Đánh dấu đã xong') + '"><input type="checkbox" ' + (t.done ? 'checked' : '') + ' onchange="v35Done(\'' + id + '\')"><span></span></label>' +
      '<div class="v40-tmain" onclick="v40TaskToggle(\'' + id + '\')"><b>' + E(t.text || 'Việc cần làm') + '</b><div class="v40-tmeta">' +
      (t.due ? '<span class="v40-due">' + (kind === 'over' ? '⚠ Quá hạn · ' : '◷ ') + fmt(t.due) + '</span>' : '<span class="v40-due none">Chưa có hạn</span>') +
      (t.priority === 'Cao' || t.priority === 'Khẩn' ? '<span class="v40-prio">' + E(t.priority) + '</span>' : '') +
      (subs.length ? '<span class="g32-muted">▤ ' + sd + '/' + subs.length + '</span>' : '') + refLabel(t) +
      (t.createdBy && low(t.createdBy) !== low(me()) ? '<span class="g32-muted">' + (/goku crm|luồng|hệ thống|workflow/i.test(t.createdBy) ? 'tạo tự động' : 'giao bởi ' + E(t.createdBy)) + '</span>' : '') + '</div>' +
      (open && (t.notes || subs.length) ? '<div class="v40-tnote">' + (t.notes ? E(t.notes) : '') + (subs.length ? '<ul>' + subs.map(function (s) { return '<li class="' + (s.done ? 'ok' : '') + '">' + (s.done ? '✓ ' : '○ ') + E(s.text) + '</li>'; }).join('') + '</ul>' : '') + '</div>' : '') +
      '</div></div>';
  }
  function section(title, list, kind, empty) {
    if (!list.length) return empty ? '<div class="v40-tsec"><div class="v40-tsec-h">' + title + '</div><p class="g32-muted v40-tempty">' + empty + '</p></div>' : '';
    return '<div class="v40-tsec"><div class="v40-tsec-h">' + title + ' <small>' + list.length + '</small></div>' + list.map(function (t) { return row(t, kind); }).join('') + '</div>';
  }
  function simplePage() {
    var all = (state.tasks || []).filter(mine), d0 = day(0), d7 = day(7);
    var open = all.filter(function (t) { return !t.done; }).sort(function (a, b) { return String(a.due || '9999').localeCompare(String(b.due || '9999')); });
    var due = function (t) { return String(t.due || '').slice(0, 10); };
    var over = open.filter(function (t) { return due(t) && due(t) < d0; });
    var today = open.filter(function (t) { return due(t) === d0; });
    var soon = open.filter(function (t) { return due(t) > d0; });
    var nodate = open.filter(function (t) { return !due(t); });
    var doneRecent = all.filter(function (t) { return t.done && String(t.completedAt || t.updatedAt || '').slice(0, 10) >= day(-7); });
    var leads = (state.leads || []).filter(function (l) { return low(l.sales) === low(me()) && (!l.status || l.status === 'Mới'); });
    var pm = (state.pmTasks || []).filter(function (t) { return low(t.assignee) === low(me()) && ['Done', 'Canceled'].indexOf(t.status) < 0; });
    var chip = function (n, label, cls) { return '<div class="v40-tchip ' + cls + (n ? '' : ' zero') + '"><b>' + n + '</b><span>' + label + '</span></div>'; };
    var soon7 = soon.filter(function (t) { return due(t) <= d7; }).length;
    return '<div class="hrow"><div><div class="eyebrow">NHẮC VIỆC</div><h1 class="title">Việc cần làm của tôi</h1><p class="sub">Những việc đang chờ ' + E(me()) + ' xử lý. Việc được tạo tự động từ Lead, cơ hội, hợp đồng hoặc do quản lý giao. Xong việc nào, tích vào ô bên trái.</p></div></div>' +
      '<div class="v40-tchips">' + chip(over.length, 'Quá hạn', 'red') + chip(today.length, 'Hôm nay', 'gold') + chip(soon7, '7 ngày tới', 'blue') + chip(leads.length, 'Lead mới cần liên hệ', 'green') + '</div>' +
      '<div class="card v40-tcard">' +
      (open.length ? section('⚠ Quá hạn', over, 'over') + section('● Hôm nay', today, 'today') + section('◷ Sắp tới', soon, 'soon') + section('○ Chưa đặt hạn', nodate, 'nodate')
        : '<div class="v40-tdone-all"><span>✓</span><b>Không còn việc nào đang chờ</b><p class="g32-muted">Việc mới (gọi lại Lead, gửi báo giá, nhắc hợp đồng…) sẽ tự hiện ở đây.</p></div>') +
      (leads.length ? '<div class="v40-tsec"><div class="v40-tsec-h">◎ Lead mới cần liên hệ <small>' + leads.length + '</small></div>' + leads.slice(0, 15).map(function (l) {
        return '<div class="v40-trow lead"><span class="v40-lead-ic">◎</span><div class="v40-tmain" onclick="page=\'leads\';drawer={type:\'lead\',id:' + JSON.stringify(l.id).replace(/"/g, '&quot;') + '};render()"><b>' + E(l.name) + '</b><div class="v40-tmeta">' + (l.source ? '<span class="g32-muted">Nguồn ' + E(l.source) + '</span>' : '') + (l.service ? '<span class="g32-muted">' + E(l.service) + '</span>' : '') + (l.created ? '<span class="g32-muted">nhận ' + fmt(l.created) + '</span>' : '') + '<span class="v40-ref">Mở Lead ↗</span></div></div></div>';
      }).join('') + (leads.length > 15 ? '<button class="ghost v40-more" onclick="goto(\'leads\')">Xem tất cả ' + leads.length + ' Lead</button>' : '') + '</div>' : '') +
      (pm.length ? '<div class="v40-tsec"><div class="v40-tsec-h">▣ Task dự án <small>' + pm.length + '</small></div>' + pm.map(function (t) {
        return '<div class="v40-trow"><span class="v40-lead-ic">▣</span><div class="v40-tmain" onclick="page=\'projects\';drawer={type:\'v38task\',id:' + JSON.stringify(t.id).replace(/"/g, '&quot;') + '};render()"><b>' + E(t.task || 'Task') + '</b><div class="v40-tmeta"><span class="g32-muted">' + E(t.status || '') + '</span>' + (t.deadline ? '<span class="v40-due">◷ ' + fmt(t.deadline) + '</span>' : '') + '</div></div></div>';
      }).join('') + '</div>' : '') +
      (doneRecent.length ? '<div class="v40-tsec"><button class="v40-tsec-h v40-toggle" onclick="v40ShowDone()">' + (V.showDone ? '▾' : '▸') + ' Đã xong 7 ngày qua <small>' + doneRecent.length + '</small></button>' + (V.showDone ? doneRecent.map(function (t) { return row(t, 'done'); }).join('') : '') + '</div>' : '') +
      '</div><p class="legend v40-tfoot">Cần giao việc cho người khác hoặc đổi hạn? Nhắn trưởng phòng – quản lý tạo và phân công việc trong bảng công việc đầy đủ.</p>';
  }
  window.v40TaskToggle = function (id) { V.open[id] = !V.open[id]; render(); };
  window.v40ShowDone = function () { V.showDone = !V.showDone; render(); };
  window.tasksPage = function () { return G.useSimpleTasks() ? simplePage() : full.apply(this, arguments); };
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    if (page !== 'tasks' || !G.useSimpleTasks()) return;
    var c = document.querySelector('main .content'); if (c) { c.classList.remove('v35-task-content'); c.classList.add('v40-simple-tasks'); }
  });
})();
