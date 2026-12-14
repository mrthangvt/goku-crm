/* Goku CRM V4.6 · Lớp cuối: gắn các phần V3.x sau mỗi lần vẽ giao diện, rồi vẽ lần đầu. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server';
  var baseRender = render;
  var busy = false;
  render = function () {
    if (server && G.user.role !== 'admin' && state.v2Role !== G.uiRole(G.user.role)) state.v2Role = G.uiRole(G.user.role);
    baseRender.apply(this, arguments);
    if (busy) return; busy = true;
    try {
      (G.afterRender || []).forEach(function (fn) { try { fn(); } catch (e) { console.error('[V4.6]', e); } });
      document.title = 'Goku CRM V' + G.version;
      document.querySelectorAll('.side .nav span').forEach(function(el){ if (/^V\d\.\d/.test(el.textContent.trim())) el.textContent='V' + G.version; });
      document.querySelectorAll('.v25-badge').forEach(function (e) { if (/^V[23]\.[0-9]+$/.test(e.textContent.trim())) e.textContent = 'V' + G.version; });
      var org = document.querySelector('.side .org span:nth-child(2) span');
      if (org) org.textContent = 'Không gian làm việc';
      if (window.GokuSync) GokuSync.paint();

    } finally { busy = false; }
  };
  // điều hướng bằng #trang (vd: /#contracts)
  var pages = ['dashboard', 'customers', 'contacts', 'leads', 'zalo', 'deals', 'aiQuotes', 'contracts', 'receipts', 'tasks', 'calendar', 'notifications', 'marketing', 'mail', 'reports', 'adminCenter', 'settings','projects','projectNews','chat','workplace'];
  var h = location.hash.replace('#', '').split(/[/?]/)[0]; // V4.9: #chat/<nhóm>/<chủ đề> · V5.4: #chat?c=…&m=… (liên kết tin nhắn)
  if (pages.indexOf(h) >= 0) { try { goto(h); } catch (e) { render(); } }
  else render();
  if (server) save(); // gửi các chuẩn hoá dữ liệu của V3.5 lên máy chủ
})();
