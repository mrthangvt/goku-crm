/* Goku CRM V3.7 · Lõi giao diện
   - Hiển thị phạm vi dữ liệu của tài khoản (Của mình / Cả phòng / Toàn bộ) – dữ liệu đã được máy chủ lọc sẵn
   - Bảng nhập liệu chỉ đóng khi bấm nút Đóng (không còn mất dữ liệu khi lỡ bấm ra ngoài)
   - Nhân viên không thấy thông tin hệ thống AI (nhà cung cấp, model, kết nối máy chủ) */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server', U = G.user || {};
  var E = G.esc || function (s) { return String(s == null ? '' : s); };
  var admin = function () { return !server || U.role === 'admin'; };
  G.v37 = G.v37 || {};

  // ---------- Phạm vi dữ liệu ----------
  var LV = { none: 'Không có quyền', own: 'Dữ liệu của tôi', team: 'Cả phòng', all: 'Toàn bộ công ty' };
  var PAGE_MODULE = { leads: 'leads', deals: 'deals', customers: 'customers', contacts: 'contacts', tasks: 'tasks', contracts: 'contracts', receipts: 'receipts', projects: 'projects', reports: 'deals', zalo: 'zalo', dashboard: 'deals' };
  G.scope = G.scopeInit || { levels: {}, team: U.team || '' };
  G.scopeLevel = function (m) { return !server || U.role === 'admin' ? 'all' : (G.scope.levels[m] || 'own'); };
  G.scopeText = function (m) {
    var lv = G.scopeLevel(m);
    return lv === 'team' ? 'Cả phòng' + (U.team ? ' ' + U.team : '') : LV[lv];
  };
  if (server) {
    G.api('/api/scopes').then(function (r) {
      if (!r.ok) return;
      G.scopeMeta = r.data; G.scope = r.data.mine || G.scope;
      try { render(); } catch (e) {}
    });
  }
  function scopeBadge() {
    var m = PAGE_MODULE[page]; if (!m || !server) return;
    var c = document.querySelector('main .content'); if (!c || c.querySelector('.v37-scope')) return;
    var h = c.querySelector('h1'); if (!h) return;
    var lv = G.scopeLevel(m);
    var b = document.createElement('span');
    b.className = 'v37-scope lv-' + lv;
    b.title = lv === 'own' ? 'Chỉ hiển thị dữ liệu được giao cho anh/chị hoặc do anh/chị tạo.' : lv === 'team' ? 'Hiển thị dữ liệu của các nhân sự trong phòng.' : 'Hiển thị toàn bộ dữ liệu.';
    b.textContent = '🔒 ' + G.scopeText(m);
    h.appendChild(b);
  }

  // Danh sách Sales để giao việc: tài khoản Sales thật đang hoạt động (bản demo dùng danh sách mẫu)
  // Nhân viên Sales "Của mình": bộ lọc/ô chọn Sales chỉ còn chính mình; trưởng phòng: nhân sự trong phòng/nhóm
  if (server) G.salesNames = function () {
    var isSalesDept = /^sales/.test(U.role || ''), lv = G.scopeLevel('deals');
    if (isSalesDept && lv === 'own') return [U.name];
    var us = (G.users || []).filter(function (u) { return u.active !== false && /^sales/.test(u.role) && (!(isSalesDept && lv === 'team') || !U.team || u.team === U.team || u.id === U.id); }).map(function (u) { return u.name; });
    // V4.6.3: chỉ dùng tài khoản thật (không lẫn tên Sales mẫu của bản demo)
    return us;
  };

  // ---------- Bảng nhập liệu: chỉ đóng bằng nút Đóng ----------
  var BACKDROPS = '.drawerbg, .g32-modalbg, .v31-modalwrap, .v24-modalshade, .v23-modalbg';
  ['mousedown', 'click', 'pointerdown'].forEach(function (type) {
    document.addEventListener(type, function (e) {
      var el = e.target;
      if (el && el.nodeType === 1 && el.matches(BACKDROPS)) {
        e.stopPropagation(); e.stopImmediatePropagation();
        if (type === 'click') {
          var box = el.firstElementChild; if (!box) return;
          box.classList.remove('v37-nudge'); void box.offsetWidth; box.classList.add('v37-nudge');
        }
      }
    }, true);
  });
  var PANELS = '.drawer, .g32-modal, .v31-modal, .v24-modal, .v23-modal';
  function labelClose(root) {
    (root || document).querySelectorAll(PANELS).forEach(function (p) {
      p.querySelectorAll('button').forEach(function (b) {
        var t = b.textContent.trim();
        if ((t === '✕' || t === '×' || t === 'x') && !b.classList.contains('v37-close') && !b.classList.contains('v22-remove') && !/x[oó]a/i.test(b.title || '') && !b.closest('.v22-serviceRow, tr, li')) { /* V4.8: nút XOÁ dòng không phải nút Đóng */ b.classList.add('v37-close'); b.innerHTML = '✕ Đóng'; b.title = 'Đóng (không lưu thay đổi chưa bấm Lưu)'; }
      });
    });
  }
  G.v37.labelClose = labelClose;
  new MutationObserver(function (list) {
    for (var i = 0; i < list.length; i++) if (list[i].addedNodes.length) { labelClose(document.body); break; }
  }).observe(document.body, { childList: true });

  // ---------- Thông tin hệ thống AI chỉ dành cho Quản trị ----------
  var REPL = [
    [/Chỉnh báo giá bằng lời với Claude/g, 'Chỉnh báo giá bằng AI'],
    [/Claude\s*·\s*Điều khiển bởi máy chủ/gi, ''],
    [/qua API máy chủ/g, ''], [/AI máy chủ/g, 'AI'], [/máy chủ AI/g, 'AI'], [/Máy chủ AI/g, 'AI'],
    [/Claude AI/g, 'AI'], [/Claude \(Anthropic\)/g, 'AI'], [/Anthropic/g, 'AI'], [/Claude/g, 'AI'], [/CLAUDE/g, 'AI'],
    [/ANTHROPIC_API_KEY/g, 'cấu hình AI']
  ];
  G.v37.clean = function (text) { var s = String(text == null ? '' : text); REPL.forEach(function (r) { s = s.replace(r[0], r[1]); }); return s; };
  // Ẩn chi tiết kỹ thuật & đổi tên trong một vùng giao diện (nhân viên)
  G.v37.sanitize = function (root) {
    if (admin() || !root) return;
    var drop = function (sel, test) { root.querySelectorAll(sel).forEach(function (el) { if (!test || test(el)) el.remove(); }); };
    drop('.v26-pill', function (el) { return /CLAUDE|MÁY CHỦ|API|PHÂN TÍCH NỘI BỘ|CHƯA CÀI/i.test(el.textContent); });
    drop('.v26-tag, .tag, .g32-pill', function (el) { return /kết nối|claude|máy chủ|api key|model/i.test(el.textContent); });
    drop('#g34-ai-status');
    drop('button', function (el) { return /Kiểm tra Claude|Kiểm tra kết nối|Kết nối AI/i.test(el.textContent) || /g36CheckClaude|g34Check|v28Tab\('providers'\)/.test(el.getAttribute('onclick') || ''); });
    drop('.v30-mode select', function (el) { return /v30SetMode/.test(el.getAttribute('onchange') || ''); });
    drop('.v30-missing div', function (el) { return /chỉ hoạt động khi máy chủ/i.test(el.textContent); });
    drop('label.g36-check', function (el) { return el.querySelector('#g36-learn, #g36-approve'); });
    drop('#g36-learn-note');
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n, list = [];
    while ((n = w.nextNode())) if (/Claude|CLAUDE|Anthropic|máy chủ AI|AI máy chủ|API máy chủ|ANTHROPIC/.test(n.nodeValue)) list.push(n);
    list.forEach(function (t) { t.nodeValue = G.v37.clean(t.nodeValue); });
    root.querySelectorAll('[title],[placeholder]').forEach(function (el) {
      ['title', 'placeholder'].forEach(function (a) { var v = el.getAttribute(a); if (v && /Claude|máy chủ|API/.test(v)) el.setAttribute(a, G.v37.clean(v).replace(/máy chủ/g, 'hệ thống')); });
    });
  };
  if (server && !admin() && typeof window.notice === 'function') {
    var baseNotice = window.notice;
    window.notice = function (t) { arguments[0] = G.v37.clean(t); return baseNotice.apply(this, arguments); };
    try { notice = window.notice; } catch (e) {}
  }

  // ---------- Chuyển Lead → Cơ hội: không gán cứng tên Sales ----------
  if (typeof window.convert === 'function') {
    var baseConvert = window.convert;
    window.convert = function (id) {
      var lead = state.leads.find(function (x) { return x.id === id; });
      var had = lead && lead.convertedDealId;
      baseConvert.apply(this, arguments);
      if (!lead || had || !lead.convertedDealId) return;
      var d = state.deals.find(function (x) { return x.id === lead.convertedDealId; }); if (!d) return;
      var salesRole = /^sales/.test(U.role || state.v2Role);
      if (!lead.sales || lead.sales === 'Marketing') d.sales = salesRole ? G.me() : '';
      if (/^mkt_/.test(U.role || '')) d.mktOwner = d.mktOwner || G.me();
      if (lead.mktOwner && !d.mktOwner) d.mktOwner = lead.mktOwner;
      save(); render();
    };
    try { convert = window.convert; } catch (e) {}
  }

  // ---------- Tạo Lead / Cơ hội mới: người tạo là người phụ trách mặc định ----------
  if (typeof window.openNew === 'function') {
    var baseOpenNew = window.openNew;
    window.openNew = function (type) {
      baseOpenNew.apply(this, arguments);
      if (!drawer || (type !== 'lead' && type !== 'deal')) return;
      var list = type === 'lead' ? state.leads : state.deals;
      var r = list.find(function (x) { return x.id === drawer.id; }); if (!r) return;
      var role = U.role || state.v2Role || '';
      if (type === 'deal') { r.sales = /^sales/.test(role) ? G.me() : ''; r.year = String(new Date().getFullYear()); if (/^mkt_/.test(role)) r.mktOwner = G.me(); }
      else { if (/^sales/.test(role)) r.sales = G.me(); if (/^mkt_/.test(role)) r.mktOwner = G.me(); }
      r.createdBy = G.me(); r.createdAt = new Date().toISOString();
      fresh = { type: type, id: r.id };
      save(); render();
    };
    try { openNew = window.openNew; } catch (e) {}
  }
  // Bấm "Thêm" rồi Đóng ngay mà chưa nhập gì → không để lại bản ghi "Lead mới"/"Cơ hội mới" trống
  var fresh = null;
  if (typeof window.closeDrawer === 'function') {
    var baseCloseDrawer = window.closeDrawer;
    window.closeDrawer = function () {
      if (fresh && drawer && drawer.type === fresh.type && drawer.id === fresh.id) {
        var list = fresh.type === 'lead' ? 'leads' : 'deals';
        var r = state[list].find(function (x) { return x.id === fresh.id; });
        var nameEl = document.getElementById('f_name');
        var untouched = r && /^(Lead mới|Cơ hội mới)$/.test(r.name) && (!nameEl || /^(Lead mới|Cơ hội mới)$/.test(nameEl.value)) && !r.phone && !r.person && !r.customer && !(r.note || r.notes || []).length;
        fresh = null;
        if (untouched) { state[list] = state[list].filter(function (x) { return x !== r; }); drawer = null; save(); render(); return; }
      }
      return baseCloseDrawer.apply(this, arguments);
    };
    try { closeDrawer = window.closeDrawer; } catch (e) {}
  }

  // ---------- Sau mỗi lần vẽ giao diện ----------
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    // Chân menu: đúng người đang đăng nhập
    var foot = document.querySelector('.side .sidefoot');
    if (foot && server) foot.innerHTML = '<div style="font-weight:700;color:white">◉　' + E(U.name) + '</div><div class="legend" style="padding-left:26px">' + E(U.title || U.roleTitle || '') + (U.team ? ' · ' + E(U.team) : '') + ' · V' + E(G.version) + '</div>';
    // Khôi phục dữ liệu mẫu chỉ dành cho Admin
    if (server && !admin()) document.querySelectorAll('main .content button').forEach(function (b) { if (/Khôi phục demo|Khôi phục dữ liệu mẫu/.test(b.textContent)) b.remove(); });
    scopeBadge();
    // Sales "Của mình": bỏ bộ lọc "Tất cả Sales" (chỉ có dữ liệu của chính mình)
    if (server && /^sales/.test(U.role || '') && G.scopeLevel('deals') === 'own') document.querySelectorAll('main .content select').forEach(function (s) { if (s.options[0] && /^Tất cả Sales$|^Người phụ trách$/.test(s.options[0].textContent.trim())) s.style.display = 'none'; });
    labelClose(document);
    if (server && !admin()) {
      if (page === 'aiQuotes') G.v37.sanitize(document.querySelector('main .content'));
      G.v37.sanitize(document.querySelector('#v30-chat'));
      G.v37.sanitize(document.querySelector('.drawer'));
    }
  });
})();
