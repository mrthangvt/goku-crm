/* Goku CRM V4.0 · Trung tâm thông báo
   - Chuông trên thanh trên cùng: số chưa đọc + bảng xem nhanh 8 thông báo mới nhất.
   - Trang "Thông báo": "Cần xử lý ngay" (việc quá hạn / hôm nay, Lead mới chưa liên hệ, yêu cầu chờ duyệt, phiếu thu chờ xác nhận)
     và lịch sử thông báo (Lead mới, việc được giao, kết quả duyệt…) lưu trên máy chủ theo từng tài khoản.
   - Cùng nguồn với Goku Bell: thông báo đẩy ra điện thoại chỉ là một bản sao của hộp thư này. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server', U = G.user || {};
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var S = { items: [], unread: 0, loaded: false, loading: false, filter: 'all', more: false, open: false };
  var EV = {
    lead_new: { icon: '◎', label: 'Lead mới', cls: 'lead' }, lead_assigned: { icon: '🎯', label: 'Lead giao cho tôi', cls: 'lead' },
    task_assigned: { icon: '☑', label: 'Việc được giao', cls: 'task' }, approval: { icon: '✎', label: 'Duyệt', cls: 'appr' },
    deal_won: { icon: '🏆', label: 'Cơ hội chốt', cls: 'deal' }, receipt: { icon: '▧', label: 'Phiếu thu', cls: 'rcpt' },
    pm_done: { icon: '✓', label: 'Dự án hoàn thành', cls: 'task' } // V5.4
  };
  var FILTERS = [['all', 'Tất cả'], ['unread', 'Chưa đọc'], ['lead', 'Lead'], ['task', 'Công việc'], ['appr', 'Duyệt'], ['deal', 'Cơ hội'], ['rcpt', 'Phiếu thu']];
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var me = function () { return G.me ? G.me() : U.name; };
  var today = function () { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  function when(t) {
    var d = new Date(String(t).replace(' ', 'T') + (/Z|\+/.test(t) ? '' : 'Z')); if (isNaN(d)) return '';
    var s = (Date.now() - d) / 1000;
    if (s < 60) return 'Vừa xong'; if (s < 3600) return Math.floor(s / 60) + ' phút trước'; if (s < 86400) return Math.floor(s / 3600) + ' giờ trước';
    if (s < 7 * 86400) return Math.floor(s / 86400) + ' ngày trước';
    return d.toLocaleDateString('vi-VN') + ' ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  }
  function dayGroup(t) {
    var d = new Date(String(t).replace(' ', 'T') + 'Z'), n = new Date();
    var k = function (x) { return x.getFullYear() * 400 + x.getMonth() * 32 + x.getDate(); };
    var diff = k(n) - k(d);
    return diff <= 0 ? 'Hôm nay' : diff === 1 ? 'Hôm qua' : 'Trước đó';
  }

  // ---------------- Dữ liệu ----------------
  function load(reset) {
    if (!server || S.loading) return Promise.resolve();
    S.loading = true;
    var before = !reset && S.items.length ? S.items[S.items.length - 1].id : 0;
    return G.api('/api/notifications?limit=40' + (before ? '&before=' + before : '')).then(function (r) {
      S.loading = false; if (!r.ok) return;
      S.items = reset || !before ? r.data.items : S.items.concat(r.data.items);
      S.more = r.data.items.length >= 40; S.loaded = true; setUnread(r.data.unread, true);
      paint();
    }).catch(function () { S.loading = false; });
  }
  function setUnread(n, quiet) {
    var grew = n > S.unread; S.unread = n; badges();
    if (grew && !quiet) load(true);
  }
  G.setUnread = setUnread;
  G.notifications = S;
  function markRead(ids, all) {
    S.items.forEach(function (x) { if (all || ids.indexOf(x.id) >= 0) x.read = true; });
    return G.api('/api/notifications/read', { method: 'POST', body: all ? { all: true } : { ids: ids } }).then(function (r) { if (r.ok) setUnread(r.data.unread, true); paint(); });
  }

  // ---------------- Việc cần xử lý (tính tại chỗ từ dữ liệu đã được phân quyền) ----------------
  function myTask(t) {
    var n = low(me()), owners = (t.owners && t.owners.length ? t.owners : [t.sales, t.assignee]).filter(Boolean).map(function (x) { return low(typeof x === 'object' ? x.name : x); });
    return owners.indexOf(n) >= 0 || (!owners.length && t.ownerRole && t.ownerRole === U.role);
  }
  function todo() {
    var d = today(), out = { overdue: 0, today: 0, leads: 0, approve: 0, receipts: 0, pm: 0 };
    (state.tasks || []).forEach(function (t) {
      if (t.done || !myTask(t)) return;
      var due = String(t.due || '').slice(0, 10);
      if (due && due < d) out.overdue++; else if (due === d) out.today++;
    });
    (state.pmTasks || []).forEach(function (t) { if (['Done', 'Canceled'].indexOf(t.status) < 0 && low(t.assignee) === low(me())) out.pm++; });
    (state.leads || []).forEach(function (l) { if (low(l.sales) === low(me()) && (!l.status || l.status === 'Mới')) out.leads++; });
    out.approve = (G.requests && G.requests.toApprove || []).length;
    if (['admin', 'accountant'].indexOf(U.role) >= 0) out.receipts = (state.receipts || []).filter(function (r) { return r.status === 'Chờ xác nhận'; }).length;
    return out;
  }
  G.todoSummary = todo;

  // ---------------- Mở bản ghi liên quan ----------------
  function has(list, id) { return (list || []).some(function (x) { return String(x.id) === String(id); }); }
  function openTarget(n) {
    var ref = n.ref || {}, id = ref.id;
    S.open = false; closeDrop();
    if (ref.type === 'lead' && has(state.leads, id)) { page = 'leads'; drawer = { type: 'lead', id: (state.leads.find(function (x) { return String(x.id) === String(id); }) || {}).id }; render(); return; }
    if (ref.type === 'deal' && has(state.deals, id)) { page = 'deals'; drawer = { type: 'deal', id: (state.deals.find(function (x) { return String(x.id) === String(id); }) || {}).id }; render(); return; }
    // V5.4: thông báo hoàn thành Dự án / Epic → mở trang chi tiết dự án (Epic: mở thêm hộp chi tiết Epic)
    if (ref.type === 'project' && has(state.projects, id) && window.v51Open) { window.v51Open((state.projects.find(function (x) { return String(x.id) === String(id); }) || {}).id); return; }
    if (ref.type === 'pmEpic' && has(state.pmEpics, id)) { var ep = state.pmEpics.find(function (x) { return String(x.id) === String(id); }); if (window.v51Open && ep.projectId) window.v51Open(ep.projectId); else goto('projects'); if (window.v38EditEpic) setTimeout(function () { window.v38EditEpic(ep.id); }, 60); return; }
    if (ref.type === 'pmTask' && has(state.pmTasks, id)) { page = 'projects'; drawer = { type: 'v38task', id: (state.pmTasks.find(function (x) { return String(x.id) === String(id); }) || {}).id }; render(); return; }
    if (ref.type === 'receipt' && has(state.receipts, id)) { page = 'receipts'; if (window.g32OpenReceipt) g32OpenReceipt((state.receipts.find(function (x) { return String(x.id) === String(id); }) || {}).id); else render(); return; }
    if ((ref.type === 'mktPlan' || ref.type === 'mktTask') && window.v41Tab) { goto('marketing'); v41Tab(ref.type === 'mktPlan' ? 'plans' : 'tasks'); setTimeout(function () { (ref.type === 'mktPlan' ? v41OpenPlan : v41OpenTask)(id); }, 50); return; }
    var h = String(n.url || '').split('#')[1];
    if (h) goto(h);
    else if (ref.type) notice('Bản ghi không còn hoặc nằm ngoài phạm vi dữ liệu của anh/chị.');
  }
  window.v40OpenNotif = function (id) {
    var n = S.items.find(function (x) { return x.id === id; }); if (!n) return;
    if (!n.read) markRead([id]);
    openTarget(n);
  };
  window.v40ReadAll = function () { markRead([], true); notice('Đã đánh dấu tất cả là đã đọc'); };
  window.v40ClearRead = function () {
    G.ask('Xoá các thông báo đã đọc khỏi danh sách?', { ok: 'Xoá', danger: true }).then(function (y) {
      if (!y) return;
      G.api('/api/notifications/clear', { method: 'POST' }).then(function (r) { if (r.ok) { notice('Đã xoá ' + r.data.removed + ' thông báo đã đọc'); load(true); } });
    });
  };
  window.v40NotifFilter = function (f) { S.filter = f; paint(); };
  window.v40NotifMore = function () { load(false); };
  window.v40BellSettings = function () { G.settingsTab = 'app'; goto('settings'); };

  // ---------------- Giao diện ----------------
  function item(n, compact) {
    var e = EV[n.event] || { icon: '•', label: '', cls: '' };
    return '<button class="v40-ni ' + (n.read ? '' : 'unread ') + 'ev-' + e.cls + (compact ? ' compact' : '') + '" onclick="v40OpenNotif(' + n.id + ')"><span class="v40-ni-ic">' + e.icon + '</span><span class="v40-ni-tx"><b>' + E(n.title) + '</b>' + (n.body ? '<span>' + E(n.body) + '</span>' : '') + '<small>' + E(e.label) + ' · ' + when(n.createdAt) + '</small></span>' + (n.read ? '' : '<i class="v40-dot" title="Chưa đọc"></i>') + '</button>';
  }
  function filtered() {
    return S.items.filter(function (n) {
      if (S.filter === 'all') return true; if (S.filter === 'unread') return !n.read;
      return (EV[n.event] || {}).cls === S.filter;
    });
  }
  function todoCards() {
    var t = todo(), c = [];
    var card = function (n, label, sub, go, cls) { c.push('<button class="v40-todo ' + cls + (n ? '' : ' zero') + '" onclick="' + go + '"><b>' + n + '</b><span>' + label + '</span><small>' + sub + '</small></button>'); };
    card(t.overdue, 'Việc quá hạn', 'Cần xử lý ngay', "goto('tasks')", 'red');
    card(t.today, 'Việc hôm nay', 'Hạn trong ngày ' + today().split('-').reverse().join('/'), "goto('tasks')", 'gold');
    if (t.leads || /sales|mkt/.test(U.role)) card(t.leads, 'Lead mới chưa liên hệ', 'Được giao cho anh/chị', "leadQuickFilter='Tất cả';goto('leads')", 'blue');
    if (t.approve || ['admin', 'bod', 'sales_director', 'sales_lead', 'mkt_lead', 'account_lead'].indexOf(U.role) >= 0) card(t.approve, 'Yêu cầu chờ duyệt', 'Sửa / xoá Lead', "goto('leads')", 'purple');
    if (['admin', 'accountant'].indexOf(U.role) >= 0) card(t.receipts, 'Phiếu thu chờ xác nhận', 'Kiểm tra tiền về', "goto('receipts')", 'green');
    if (t.pm) card(t.pm, 'Task dự án đang mở', 'Giao cho anh/chị', "goto('projects')", 'blue');
    return '<div class="v40-todos">' + c.join('') + '</div>';
  }
  function notifPage() {
    if (!S.loaded && !S.loading) setTimeout(function () { load(true); }, 0);
    var list = filtered(), groups = {}, order = [];
    list.forEach(function (n) { var g = dayGroup(n.createdAt); if (!groups[g]) { groups[g] = []; order.push(g); } groups[g].push(n); });
    var bell = window.GokuPWA && window.Notification ? (Notification.permission === 'granted' ? '<span class="g32-pill ok">Goku Bell đang bật trên thiết bị này</span>' : '<button class="ghost" onclick="v40BellSettings()">🔔 Bật thông báo trên điện thoại</button>') : '';
    return '<div class="hrow"><div><div class="eyebrow">TRUNG TÂM THÔNG BÁO</div><h1 class="title">Thông báo</h1><p class="sub">Lead mới, việc được giao, yêu cầu duyệt và các mốc quan trọng dành cho ' + E(me()) + '.</p></div>' +
      '<div class="g32-actions">' + bell + '<button class="ghost" onclick="v40ReadAll()"' + (S.unread ? '' : ' disabled') + '>✓ Đã đọc tất cả</button><button class="ghost" onclick="v40ClearRead()">Xoá đã đọc</button></div></div>' +
      '<div class="v40-sec-h">CẦN XỬ LÝ NGAY</div>' + todoCards() +
      '<div class="card v40-feed"><div class="v40-chips">' + FILTERS.map(function (f) { var n = f[0] === 'unread' ? S.unread : 0; return '<button class="' + (S.filter === f[0] ? 'on' : '') + '" onclick="v40NotifFilter(\'' + f[0] + '\')">' + f[1] + (n ? ' <i>' + n + '</i>' : '') + '</button>'; }).join('') + '</div>' +
      (!S.loaded ? '<p class="g32-muted v40-empty">Đang tải thông báo…</p>' :
        list.length ? order.map(function (g) { return '<div class="v40-day">' + g + '</div>' + groups[g].map(function (n) { return item(n); }).join(''); }).join('') + (S.more ? '<button class="ghost v40-more" onclick="v40NotifMore()">Xem thêm thông báo cũ</button>' : '')
          : '<div class="v40-empty"><span>🔔</span><b>' + (S.filter === 'all' ? 'Chưa có thông báo nào' : 'Không có thông báo phù hợp') + '</b><p class="g32-muted">Khi có Lead mới từ Marketing, việc được giao, yêu cầu duyệt hoặc cơ hội chốt, thông báo sẽ hiện ở đây và trên chuông góc trên.</p></div>') +
      '</div>';
  }
  function paint() {
    badges();
    if (typeof page !== 'undefined' && page === 'notifications') {
      var c = document.querySelector('main .content');
      if (c && !document.querySelector('.drawerbg')) {
        var keep = c.querySelector('#v38-approve');
        c.innerHTML = notifPage();
        if (keep) { var t = c.querySelector('.v40-todos'); if (t) t.parentNode.insertBefore(keep, t.nextSibling); }
      }
    }
    if (S.open) drop();
  }
  function badges() {
    var n = S.unread, txt = n > 99 ? '99+' : String(n);
    document.querySelectorAll('.topRight .squareicon').forEach(function (b) {
      if (!/Thông báo/.test(b.title || '')) return;
      var s = b.querySelector('.v40-badge');
      if (!n) { if (s) s.remove(); return; }
      if (!s) { s = document.createElement('i'); s.className = 'v40-badge'; b.appendChild(s); }
      s.textContent = txt;
    });
    document.querySelectorAll('.side .nav').forEach(function (b) {
      if (!/goto\('notifications'\)/.test(b.getAttribute('onclick') || '')) return;
      var s = b.querySelector('.v40-navbadge');
      if (!n) { if (s) s.remove(); return; }
      if (!s) { s = document.createElement('span'); s.className = 'navBadge v40-navbadge'; b.appendChild(s); }
      s.textContent = txt;
    });
    try { if (navigator.setAppBadge) n ? navigator.setAppBadge(n) : navigator.clearAppBadge(); } catch (e) {}
  }
  // Bảng xem nhanh khi bấm chuông
  function closeDrop() { var d = document.getElementById('v40-drop'); if (d) d.remove(); }
  function drop() {
    closeDrop();
    var bell = Array.prototype.find.call(document.querySelectorAll('.topRight .squareicon'), function (b) { return /Thông báo/.test(b.title || ''); });
    if (!bell) return;
    var r = bell.getBoundingClientRect(), d = document.createElement('div'); d.id = 'v40-drop'; d.className = 'v40-drop';
    var list = S.items.slice(0, 8), t = todo(), urgent = t.overdue + t.approve + t.receipts;
    d.innerHTML = '<div class="v40-drop-h"><b>Thông báo</b>' + (S.unread ? '<button class="ghost" onclick="v40ReadAll()">Đã đọc tất cả</button>' : '') + '</div>' +
      (urgent ? '<button class="v40-drop-urgent" onclick="goto(\'notifications\')">⚠ ' + [t.overdue ? t.overdue + ' việc quá hạn' : '', t.approve ? t.approve + ' yêu cầu chờ duyệt' : '', t.receipts ? t.receipts + ' phiếu thu chờ xác nhận' : ''].filter(Boolean).join(' · ') + '</button>' : '') +
      '<div class="v40-drop-list">' + (!S.loaded ? '<p class="g32-muted">Đang tải…</p>' : list.length ? list.map(function (n) { return item(n, true); }).join('') : '<p class="g32-muted v40-empty-s">Chưa có thông báo mới.</p>') + '</div>' +
      '<button class="v40-drop-all" onclick="goto(\'notifications\')">Xem tất cả thông báo →</button>';
    d.style.top = (r.bottom + 8) + 'px';
    d.style.right = Math.max(8, window.innerWidth - r.right - 4) + 'px';
    document.body.appendChild(d);
  }
  window.v40ToggleBell = function (ev) {
    if (ev) ev.stopPropagation();
    S.open = !S.open;
    if (S.open) { if (!S.loaded) load(true); drop(); } else closeDrop();
  };
  document.addEventListener('click', function (e) { if (S.open && !e.target.closest('#v40-drop') && !e.target.closest('.v40-bellbtn')) { S.open = false; closeDrop(); } });
  window.addEventListener('resize', function () { if (S.open) drop(); });

  // Gắn vào trang: placeholderPage('Thông báo') → trung tâm thông báo
  var basePlaceholder = placeholderPage;
  placeholderPage = function (title) { return title === 'Thông báo' ? notifPage() : basePlaceholder(title); };
  var baseGoto = goto;
  goto = function (p) { S.open = false; closeDrop(); return baseGoto.apply(this, arguments); };

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    document.querySelectorAll('.topRight .squareicon').forEach(function (b) {
      if (!/Thông báo/.test(b.title || '') || b.dataset.v40) return;
      b.dataset.v40 = '1'; b.classList.add('v40-bellbtn'); b.removeAttribute('onclick');
      b.onclick = window.v40ToggleBell;
    });
    if (page === 'notifications') {
      var c = document.querySelector('main .content'), keep = c && c.querySelector('#v38-approve'), t = c && c.querySelector('.v40-todos');
      if (keep && t && keep.previousElementSibling !== t) t.parentNode.insertBefore(keep, t.nextSibling);
    }
    badges();
  });
  if (server) {
    setTimeout(function () { load(true); }, 600);
    if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.type === 'NAVIGATE') load(true); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') G.api('/api/notifications/count').then(function (r) { if (r.ok) setUnread(r.data.unread); }); });
  } else S.loaded = true;
})();
