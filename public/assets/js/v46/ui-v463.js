/* Goku CRM V4.6.3 · Giao diện đồng bộ
   - Biểu tượng đơn sắc (SVG nét, theo màu chữ) cho menu trái và AI Tìm khách hàng thay cho emoji màu.
   - Menu: Hợp đồng = bắt tay, Phiếu thu = tiền, Dự án = cặp, Thông báo = chuông.
   - Bỏ nhãn phiên bản cũ (V2.x / V3.x) còn sót trên các tiêu đề. */
(function () {
  'use strict';
  var G = window.GOKU;
  var S = function (body) { return '<svg class="g463-ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>'; };
  var IC = {
    handshake: S('<path d="M11 17l2 2a1.4 1.4 0 0 0 2-2"/><path d="M14 14l2.5 2.5a1.4 1.4 0 0 0 2-2l-3.9-3.9a2.1 2.1 0 0 0-3 0l-.9.9a1.4 1.4 0 0 1-2-2l2.8-2.8a3 3 0 0 1 3.6-.5l.5.3a3 3 0 0 0 2.1.3L21 6"/><path d="M21 5l1 9-2 2"/><path d="M3 5l-1 9 6.5 6.5a1.4 1.4 0 0 0 2-2"/><path d="M3 6h7"/>'),
    money: S('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>'),
    briefcase: S('<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><path d="M2 13h20"/>'),
    bell: S('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>'),
    pin: S('<path d="M12 17v5"/><path d="M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.8l-1.8-.9A2 2 0 0 1 15 10.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>'),
    building: S('<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/>'),
    user: S('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
    users: S('<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>'),
    zap: S('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
    search: S('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
    news: S('<path d="M4 4h13a1 1 0 0 1 1 1v14a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2z"/><path d="M18 8h2a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2M8 8h6M8 12h6M8 16h4"/>'),
    target: S('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
    calendar: S('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'),
    home: S('<path d="M3 10l9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>'),
    landmark: S('<path d="M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7M12 2l8 5H4z"/>'),
    factory: S('<path d="M2 20V9l6 4V9l6 4V5h6a2 2 0 0 1 2 2v13z"/><path d="M6 17h.01M11 17h.01M16 17h.01"/>'),
    mappin: S('<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>'),
    phone: S('<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>'),
    crane: S('<path d="M4 22V4l14 0M4 4l6 6M18 4v6M16 10h4v3h-4zM2 22h8M7 22v-4"/>'),
    trash: S('<path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>'),
    book: S('<path d="M4 19.5V5a2 2 0 0 1 2-2h14v16H6.5a2.5 2.5 0 0 0 0 5H20"/>'),
    helmet: S('<path d="M2 18h20v-2a10 10 0 0 0-20 0z"/><path d="M10 6V4h4v2M7 9v4M17 9v4"/>'),
    coins: S('<circle cx="8" cy="8" r="6"/><path d="M18.1 10.4A6 6 0 1 1 10.3 18M7 6h1v4M16.7 13.9l.7.7-2.8 2.8"/>'),
    music: S('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
    chat: S('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
    globe: S('<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>'),
    bulb: S('<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>'),
    hand: S('<path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.4l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15"/>'),
    camera: S('<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>'),
    file: S('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/>'),
    plug: S('<path d="M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z"/>'),
    heart: '<svg class="g463-ic" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.5-9.3C1.2 8.4 3.3 5 6.7 5c2 0 3.4 1 4.3 2.3h2C13.9 6 15.3 5 17.3 5c3.4 0 5.5 3.4 4.2 6.7C19.5 16.4 12 21 12 21z"/></svg>',
    heartO: S('<path d="M12 21s-7.5-4.6-9.5-9.3C1.2 8.4 3.3 5 6.7 5c2 0 3.4 1 4.3 2.3h2C13.9 6 15.3 5 17.3 5c3.4 0 5.5 3.4 4.2 6.7C19.5 16.4 12 21 12 21z"/>'),
    download: S('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>'),
    pencil: S('<path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>'),
    gear: S('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    mail: S('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 7l-10 6L2 7"/>'),
    refresh: S('<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5"/>'),
    play: S('<path d="M6 4l14 8-14 8z"/>'),
    checklist: S('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12l3 3 5-6"/>'),
    trend: S('<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>'),
    grid: S('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
    megaphone: S('<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 9a3 3 0 0 1 0 6M18 6a7 7 0 0 1 0 12"/>'),
    star: S('<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>')
  };
  G.icon = function (k) { return IC[k] || ''; };

  // ---------- Menu trái ----------
  var NAV = { 'Hợp đồng': 'handshake', 'Phiếu thu': 'money', 'Dự án': 'briefcase', 'Thông báo': 'bell' };
  // V4.6.4: cửa sổ chat trợ lý không tự mở lại khi vào ứng dụng (trước đây mở trên máy tính → điện thoại cũng mở, che hết màn hình)
  try { if (typeof state !== 'undefined' && state.v30) state.v30.chatOpen = false; } catch (e) {}
  function navIcons() {
    document.querySelectorAll('.side .nav').forEach(function (b) {
      var lab = b.querySelector('.navicon + span') || b.querySelectorAll('span')[1];
      var t = lab ? lab.textContent.trim() : '';
      var k = NAV[t]; var ic = b.querySelector('.navicon');
      if (k && ic && !ic.querySelector('.g463-ic')) ic.innerHTML = IC[k];
      if (t && !b.title) b.title = t; // hiện tên khi menu thu gọn (iPad)
    });
    // V4.7: thanh menu dưới trên điện thoại – biểu tượng nét đơn sắc đồng bộ (trước đây ☑ hiện thành emoji to, khác kiểu)
    var BOT = { 'Tổng quan': 'home', 'Lead': 'target', 'Cơ hội': 'trend', 'Công việc': 'checklist', 'Việc cần làm': 'checklist', 'Khách hàng': 'building', 'Zalo OA': 'chat', 'Quản trị': 'gear', 'Marketing': 'megaphone', 'Dự án': 'briefcase', 'Lịch': 'calendar', 'Email': 'mail' };
    document.querySelectorAll('.mobileBottomNav button').forEach(function (b) {
      if (b.querySelector('.g463-ic')) return;
      var t = b.textContent.replace(/[^A-Za-zÀ-ỹ ]/g, '').trim(), k = BOT[t] || Object.keys(BOT).filter(function (n) { return t.indexOf(n) >= 0; }).map(function (n) { return BOT[n]; })[0];
      if (!k) return;
      var sp = b.querySelector('span') || b.querySelector('small');
      if (sp && sp.tagName === 'SPAN') sp.innerHTML = IC[k]; else { var x = document.createElement('span'); x.innerHTML = IC[k]; var first = b.firstChild; if (first && first.nodeType === 3) first.nodeValue = first.nodeValue.replace(/^\s*[^A-Za-zÀ-ỹ]+/, ''); b.insertBefore(x, b.firstChild); }
      b.classList.add('g47-botnav');
    });
    // chuông thông báo trên thanh trên cùng & ô trợ lý cũ
    document.querySelectorAll('button.squareicon[title="Thông báo"], .assistantBell').forEach(function (b) { if (/🔔/.test(b.textContent) && !b.querySelector('.g463-ic')) b.innerHTML = IC.bell; });
  }

  // ---------- AI Tìm khách hàng: emoji màu → biểu tượng đơn sắc ----------
  var EMO = {
    '📌': 'pin', '🏢': 'building', '👤': 'user', '👥': 'users', '⚡': 'zap', '🔎': 'search', '🔍': 'search', '📰': 'news', '🎯': 'target', '🗓': 'calendar', '📅': 'calendar',
    '🏠': 'home', '🏛': 'landmark', '🏭': 'factory', '📍': 'mappin', '☎': 'phone', '📞': 'phone', '🏗': 'crane', '🗑': 'trash', '📘': 'book', '🦺': 'helmet', '💰': 'coins',
    '🎵': 'music', '🗨': 'chat', '💬': 'chat', '🌐': 'globe', '💡': 'bulb', '✋': 'hand', '💼': 'briefcase', '📷': 'camera', '📄': 'file', '🔌': 'plug', '❤': 'heart', '♡': 'heartO',
    '⬇': 'download', '✎': 'pencil', '⚙': 'gear', '✉': 'mail', '↻': 'refresh', '▶': 'play', '☆': 'star', '🔔': 'bell'
  };
  var RE = new RegExp('(' + Object.keys(EMO).map(function (e) { return e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')️?', 'g');
  function monoIn(root) {
    if (!root) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), nodes = [], n;
    while ((n = w.nextNode())) { RE.lastIndex = 0; if (RE.test(n.nodeValue)) nodes.push(n); }
    nodes.forEach(function (t) {
      var p = t.parentNode; if (!p || /^(SCRIPT|STYLE|TEXTAREA)$/.test(p.nodeName)) return;
      if (p.nodeName === 'OPTION' || p.closest('select')) { t.nodeValue = t.nodeValue.replace(RE, '').replace(/^\s+/, ''); return; }
      var span = document.createElement('span'); span.className = 'g463-txt';
      span.innerHTML = G.esc(t.nodeValue).replace(RE, function (m, e) { return '<span class="g463-mi">' + (IC[EMO[e]] || '') + '</span>'; });
      p.replaceChild(span, t);
    });
    root.querySelectorAll('[title]').forEach(function (el) { var v = el.getAttribute('title'); RE.lastIndex = 0; if (RE.test(v)) el.setAttribute('title', v.replace(RE, '').trim()); });
  }

  // ---------- Nhãn phiên bản cũ ----------
  function versionLabels() {
    var c = document.querySelector('main .content'); if (!c) return;
    c.querySelectorAll('.eyebrow, h1, h2, h3, h4, .v24-eyebrow, .v24-new').forEach(function (el) {
      if (el.children.length > 2) return;
      var t = el.textContent;
      if (!/V[23]\.\d/.test(t)) return;
      el.childNodes.forEach(function (nd) {
        if (nd.nodeType !== 3) return;
        nd.nodeValue = nd.nodeValue.replace(/\s*·\s*V[23]\.\d+(\.\d+)?\b/g, '').replace(/^\s*V[23]\.\d+(\.\d+)?\s*·\s*/, '').replace(/\bV[23]\.\d+(\.\d+)?\b/g, 'V' + G.version);
      });
    });
  }

  // V4.7: chạy trên máy chủ → tên hiển thị theo vai trò ("Xem như", nhật ký quản trị…) lấy từ tài khoản thật, không dùng tên demo
  function realRoleNames() {
    if (G.mode !== 'server' || !Array.isArray(G.users) || typeof V2ROLES === 'undefined') return;
    Object.keys(V2ROLES).forEach(function (k) {
      var u = G.users.find(function (x) { return x.active !== false && (G.uiRole ? G.uiRole(x.role) : x.role) === k; });
      V2ROLES[k].name = u ? u.name : (V2ROLES[k].title || k);
    });
  }
  // V4.8: menu nào tài khoản KHÔNG được phân quyền thì ẩn hẳn (trước đây vẫn hiện, bấm vào mới báo "chưa được cấp quyền")
  var LABEL_PAGE = { 'Tổng quan': 'dashboard', 'Khách hàng': 'customers', 'Người liên hệ': 'contacts', 'Lead Marketing': 'leads', 'Lead': 'leads', 'Zalo OA': 'zalo', 'Cơ hội': 'deals', 'AI Báo giá': 'aiQuotes', 'Dự án': 'projects', 'Hợp đồng': 'contracts', 'Phiếu thu': 'receipts', 'Việc cần làm': 'tasks', 'Công việc': 'tasks', 'Lịch công ty': 'calendar', 'Thông báo': 'notifications', 'Phòng Marketing': 'marketing', 'Marketing': 'marketing', 'Email Lark': 'mail', 'Báo cáo': 'reports', 'Trung tâm quản trị': 'adminCenter', 'Quản trị': 'adminCenter' };
  var PAGE_MOD = { leads: 'leads', deals: 'deals', customers: 'customers', contacts: 'contacts', tasks: 'tasks', contracts: 'contracts', receipts: 'receipts', projects: 'projects', zalo: 'zalo' };
  var MAIL_ROLES = ['admin', 'bod', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff', 'account_lead', 'account_staff'];
  G.canOpen = function (p) {
    if (G.mode !== 'server' || (G.user && G.user.role === 'admin')) return true;
    try {
      if (PAGE_MOD[p] && G.scopeLevel && G.scopeLevel(PAGE_MOD[p]) === 'none') return false;
      if (p === 'zalo' && window.v29CanUse && !window.v29CanUse()) return false;
      if (p === 'aiQuotes' && ((window.v25CanUse && !window.v25CanUse()) || (window.v27Allowed && !window.v27Allowed()))) return false;
      if (p === 'marketing' && typeof v2CanMarketing === 'function' && !v2CanMarketing()) return false;
      if (p === 'adminCenter' && window.v24CanAdmin && !window.v24CanAdmin()) return false;
      if (p === 'mail' && G.user && MAIL_ROLES.indexOf(G.user.role) < 0) return false;
    } catch (e) { return true; }
    return true;
  };
  function permissionMenus() {
    if (G.mode !== 'server') return;
    document.querySelectorAll('.side .nav, .mobileBottomNav button').forEach(function (b) {
      var lab = b.classList.contains('nav') ? (b.querySelector('.navicon + span') || b.querySelectorAll('span')[1]) : null;
      var t = (lab ? lab.textContent : b.textContent).replace(/[0-9]+/g, '').replace(/V\d[\d.]*/g, '').trim();
      var p = LABEL_PAGE[t]; if (!p) return;
      if (!G.canOpen(p)) { b.style.display = 'none'; b.setAttribute('data-v48-hidden', '1'); }
    });
  }
  var mo = null, queued = false, observed = null;
  function hunterPass() { var r = document.querySelector('main .content .v43'); if (r) monoIn(r); }
  function observe() {
    var c = document.querySelector('main .content'); if (!c || c === observed) return;
    if (mo) mo.disconnect(); observed = c;
    // AI Tìm khách hàng tự vẽ lại một phần theo nhịp quét → đổi biểu tượng ngay khi nội dung thay đổi
    mo = new MutationObserver(function () {
      if (queued) return; queued = true;
      requestAnimationFrame(function () { queued = false; mo.disconnect(); try { hunterPass(); } finally { mo.observe(observed, { childList: true, subtree: true }); } });
    });
    mo.observe(c, { childList: true, subtree: true });
  }
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    navIcons(); hunterPass(); versionLabels(); observe(); realRoleNames();
    permissionMenus();
    if (window.v463ApplyMenus) try { v463ApplyMenus(); } catch (e) { console.error(e); }
    if (window.v51ApplyMenuOrder) v51ApplyMenuOrder(); // V5.1: thứ tự menu do Admin sắp – chạy SAU khi mọi module đã chèn nút
  });
})();
