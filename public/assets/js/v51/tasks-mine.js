/* Goku CRM V5.1 · "Việc cần làm" chỉ nhắc việc được giao cho chính mình
   - G.isMyTask(t): việc giao đích danh cho mình (owners / sales / assignee) hoặc giao cho vai trò của mình khi chưa có người cụ thể.
   - Trợ lý AI, chuông và số đếm trên menu chỉ tính việc của mình – kể cả tài khoản Quản trị (trước đây thấy việc của mọi người).
   - Trang Việc cần làm mở mặc định ở "Đã sở hữu"; quản lý vẫn bấm "Tất cả tác vụ" để xem toàn bộ. */
(function () {
  'use strict';
  var G = window.GOKU;
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var myRole = function () { return G.mode === 'server' ? (G.user && G.user.role) : (typeof state !== 'undefined' && state.v2Role) || 'admin'; };
  G.isMyTask = function (t) {
    if (!t) return false;
    var me = low(G.me ? G.me() : ''), owners = (t.owners && t.owners.length ? t.owners : [t.sales, t.assignee]).filter(Boolean).map(function (x) { return low(typeof x === 'object' ? x.name : x); });
    if (owners.length) return owners.indexOf(me) >= 0;
    return !!t.ownerRole && t.ownerRole === myRole();
  };
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    try {
      if (typeof state === 'undefined' || !Array.isArray(state.tasks)) return;
      var n = state.tasks.filter(function (t) { return !t.done && G.isMyTask(t); }).length;
      document.querySelectorAll('.side .nav').forEach(function (b) {
        if (!/Việc cần làm|Công việc/.test(b.textContent)) return;
        var badge = b.querySelector('.navBadge'); if (badge) { badge.textContent = n; badge.title = 'Việc được giao cho anh/chị'; }
      });
    } catch (e) { console.error('[v51 tasks]', e); }
  });
})();
