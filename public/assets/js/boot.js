/* Goku CRM V3.2 · Khởi động
   - Có máy chủ (/api/health trả lời): bắt đăng nhập, tải dữ liệu dùng chung rồi mới nạp giao diện.
   - Không có máy chủ (mở file HTML / link demo): chạy chế độ ngoại tuyến, dữ liệu lưu trong trình duyệt. */
(function () {
  'use strict';
  var VERSION = '5.21.0';
  var KEY = 'goku-crm-v15';
  // Các khoá chỉ thuộc về từng người dùng (không đồng bộ lên máy chủ)
  var PER_USER = ['v2Role', 'demoRole', 'demoUser', 'v2Positions', 'v2FilterOrders', 'v23CalendarPrefs', 'v22ReportView', 'v23Mail', 'v29Assistant', 'v28', 'v34BriefReview', 'v34KnowledgeEdit', 'v22Dashboard']; // V3.7.1: bộ lọc bảng chỉ số là của từng người
  // V3.6: khoá dùng chung một phần. Chỉ các trường liệt kê được đồng bộ cho cả team; phần còn lại (bản nháp báo giá,
  // trang đang xem, phiên chat…) là của từng người. Trước đây 2 Sales soạn báo giá cùng lúc sẽ ghi đè bản nháp của nhau.
  var SPLIT = { v26: ['ratesExtra', 'provider', 'valid', 'mode'], v31: ['groups', 'overrides', 'deletedCodes', 'updatedAt', 'log', 'version'], v30: ['settings', 'oaPlan'] };
  // V3.7.1: vai trò dùng cho giao diện cũ (Trưởng phòng Kinh doanh dùng giao diện Sales; phạm vi dữ liệu do máy chủ quyết định)
  var UI_ROLE = { sales_lead: 'sales' };
  window.GOKU = { uiRole: function (r) { return UI_ROLE[r] || r; }, version: VERSION, build: window.GOKU_BUILD || VERSION, mode: 'demo', user: null, rev: 0, serverEmpty: false, serverData: null, perUser: PER_USER, split: SPLIT, key: KEY, roles: {} };

  var app = document.getElementById('app');
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  function api(url, opt) {
    opt = opt || {};
    return fetch(url, {
      method: opt.method || 'GET', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: opt.body ? JSON.stringify(opt.body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (d) { return { status: r.status, ok: r.ok, data: d }; });
    });
  }
  window.GOKU.api = api;

  function prefsKey(u) { return 'goku-v32-prefs-' + (u ? u.id : 'demo'); }
  window.GOKU.prefsKey = prefsKey;

  function loadModules() {
    // Bản HTML offline: mã nguồn nhúng sẵn trong file, chạy tuần tự không cần tải
    if (window.GOKU_INLINE_SOURCES) {
      return new Promise(function (resolve, reject) {
        try {
          (window.GOKU_MODULES || []).forEach(function (src) {
            var code = window.GOKU_INLINE_SOURCES[src]; if (code == null) throw new Error('Thiếu ' + src);
            var s = document.createElement('script'); s.textContent = code + '\n//# sourceURL=' + src; document.body.appendChild(s);
          });
          resolve();
        } catch (e) { reject(e); }
      });
    }
    return new Promise(function (resolve, reject) {
      var list = window.GOKU_MODULES || [];
      var left = list.length;
      if (!left) return resolve();
      list.forEach(function (src) {
        var s = document.createElement('script');
        // V5.4: mã phiên bản theo từng modul (máy chủ gắn từ modules/registry.json) → cập nhật 1 modul chỉ tải lại tệp của modul đó;
        // không có (mở file tĩnh / máy chủ cũ) → mã bản dựng chung như V4.8
        var mv = window.GOKU_ASSET_V && window.GOKU_ASSET_V[src];
        s.src = src + '?v=' + encodeURIComponent(mv || window.GOKU_BUILD || VERSION);
        s.async = false; // tải song song, chạy đúng thứ tự
        s.onload = function () { if (--left === 0) resolve(); };
        s.onerror = function () { reject(new Error('Không tải được ' + src)); };
        document.body.appendChild(s);
      });
    });
  }

  function fatal(msg) {
    app.innerHTML = '<div class="g32-auth"><div class="g32-card"><div class="g32-brand"><span class=\"logo g39-mark\"><img src=\"/icons/mark.svg\" alt=\"Goku\"></span><div><b>GOKU CRM</b><small>V' + VERSION + '</small></div></div><h2>Không khởi động được</h2><p class="g32-err">' + esc(msg) + '</p><button class="btn" onclick="location.reload()">Tải lại</button></div></div>';
  }

  function start() {
    // Bản ngoại tuyến nhúng trong khung (link demo): hộp thoại confirm() của trình duyệt bị chặn → tự đồng ý để thao tác demo chạy được
    if (window.GOKU.mode === 'demo') { try { if (window.self !== window.top) { window.confirm = function () { return true; }; } } catch (e) { window.confirm = function () { return true; }; } }
    loadModules().catch(function (e) { fatal(e.message); });
  }

  function authScreen(kind, info) {
    var setup = kind === 'setup';
    app.innerHTML =
      '<div class="g32-auth"><form class="g32-card" id="g32-auth-form" autocomplete="on">' +
      '<div class="g32-brand g39-brand"><img class="g39-logo-full" src="/icons/logo-full.svg" alt="GOKU"><div><b>GOKU CRM</b><small>Không gian kinh doanh · V' + VERSION + '</small></div></div>' +
      (setup
        ? '<h2>Tạo tài khoản quản trị đầu tiên</h2><p class="g32-muted">Máy chủ chưa có tài khoản nào. Tài khoản này có toàn quyền hệ thống.</p>' +
          '<label>Họ và tên<input class="field" name="name" required placeholder="Trường Thắng"></label>'
        : '<h2>Đăng nhập</h2><p class="g32-muted">Dùng tài khoản do quản trị viên Goku cấp.</p>') +
      '<label>Tên đăng nhập<input class="field" name="username" required autocomplete="username" autocapitalize="none" placeholder="vd: thang"></label>' +
      '<label>Mật khẩu<input class="field" name="password" type="password" required minlength="' + (setup ? 8 : 1) + '" autocomplete="' + (setup ? 'new-password' : 'current-password') + '"></label>' +
      '<p class="g32-err" id="g32-auth-err"></p>' +
      '<button class="btn g32-wide" type="submit">' + (setup ? 'Tạo tài khoản & đăng nhập' : 'Đăng nhập') + '</button>' +
      '<p class="g32-foot">Quên mật khẩu? Liên hệ Admin để đặt lại.</p>' +
      '<p class="g32-foot"><a href="#" class="g39-install-link" onclick="event.preventDefault();window.GokuPWA&&GokuPWA.showInstall()">📲 Cài Goku CRM lên điện thoại / máy tính</a></p>' +
      '</form></div>';
    var f = document.getElementById('g32-auth-form');
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var fd = new FormData(f), body = { username: fd.get('username'), password: fd.get('password'), name: fd.get('name') };
      var err = document.getElementById('g32-auth-err'), btn = f.querySelector('button');
      btn.disabled = true; err.textContent = '';
      var p = setup ? api('/api/setup', { method: 'POST', body: body }).then(function (r) {
        if (!r.ok) throw new Error((r.data && r.data.error) || 'Không tạo được tài khoản');
        return api('/api/auth/login', { method: 'POST', body: body });
      }) : api('/api/auth/login', { method: 'POST', body: body });
      p.then(function (r) {
        if (!r.ok) throw new Error((r.data && r.data.error) || 'Đăng nhập thất bại');
        enterServer();
      }).catch(function (e) { err.textContent = e.message; btn.disabled = false; });
    };
    setTimeout(function () { var i = f.querySelector('input'); if (i) i.focus(); }, 30);
  }

  function enterServer() {
    app.innerHTML = '<div class="g32-loading"><span class=\"logo g39-mark\"><img src=\"/icons/mark.svg\" alt=\"Goku\"></span><b>Goku CRM</b><small>Đang tải dữ liệu…</small></div>';
    api('/api/state').then(function (r) {
      if (r.status === 401) return authScreen('login');
      if (!r.ok || !r.data) throw new Error((r.data && r.data.error) || 'Không tải được dữ liệu');
      var d = r.data, user = d.user;
      window.GOKU.mode = 'server';
      window.GOKU.user = user;
      window.GOKU.scopeInit = d.scope || null;
      window.GOKU.rev = d.rev;
      window.GOKU.serverEmpty = !!d.empty;
      window.GOKU.serverData = d.data || {};
      // V3.9: tuỳ chọn cá nhân lưu trên máy chủ (không còn lưu trong bộ nhớ trình duyệt)
      var prefs = (d.prefs && typeof d.prefs === 'object') ? d.prefs : {};
      var legacy = null;
      try { legacy = JSON.parse(localStorage.getItem(prefsKey(user)) || 'null'); } catch (e) { legacy = null; }
      if (legacy && typeof legacy === 'object') {
        // chuyển tuỳ chọn cũ (V3.2–3.8) lên máy chủ một lần rồi xoá khỏi thiết bị
        var hasServer = Object.keys(prefs).some(function (k) { return k !== 'notify'; });
        if (!hasServer) { prefs = Object.assign({}, legacy, { notify: prefs.notify }); api('/api/prefs', { method: 'PUT', body: { prefs: prefs } }); }
      }
      window.GOKU.serverPrefs = prefs;
      // xoá mọi dữ liệu nghiệp vụ còn sót trong bộ nhớ trình duyệt từ các bản trước
      try { Object.keys(localStorage).forEach(function (k) { if (/^goku-(crm-|v32-prefs-)/.test(k)) localStorage.removeItem(k); }); } catch (e) {}
      var merged = {};
      Object.keys(d.data || {}).forEach(function (k) { if (PER_USER.indexOf(k) < 0) merged[k] = d.data[k]; });
      PER_USER.forEach(function (k) { if (prefs[k] !== undefined) merged[k] = prefs[k]; });
      Object.keys(SPLIT).forEach(function (k) {
        var mine = prefs['split:' + k];
        if (mine && typeof mine === 'object') { var sharedPart = {}; SPLIT[k].forEach(function (f) { if (merged[k] && merged[k][f] !== undefined) sharedPart[f] = merged[k][f]; }); merged[k] = Object.assign({}, merged[k] || {}, mine, sharedPart); }
      });
      // vai trò luôn lấy từ tài khoản đăng nhập (Admin vẫn có thể "xem như" vai trò khác trong phiên)
      merged.v2Role = user.role === 'admin' && prefs.v2Role ? prefs.v2Role : window.GOKU.uiRole(user.role);
      merged.demoUser = user.name;
      // V3.9: dữ liệu khách hàng, báo giá, tài chính chỉ nằm trong bộ nhớ của phiên (RAM), không ghi xuống thiết bị.
      // Máy chủ mới (chưa có dữ liệu) → giao diện khởi tạo từ dữ liệu mẫu.
      window.GOKU.memoryState = d.empty ? null : merged;
      start();
    }).catch(function (e) { fatal(e.message); });
  }

  if (window.GOKU_FORCE_OFFLINE) { window.GOKU.mode = 'demo'; setTimeout(start, 0); return; }
  // Phát hiện chế độ
  // V4.8.0: chạy trên tên miền thật (http/https) thì KHÔNG tự chuyển sang DEMO khi máy chủ chậm – trước đây mạng 3G chậm >4 giây
  // làm người dùng đã đăng nhập rơi vào dữ liệu mẫu, sửa xong bị mất. Chỉ mở file HTML trực tiếp mới dùng DEMO khi hết giờ chờ.
  var isWeb = /^https?:$/.test(location.protocol) && !window.GOKU_INLINE_SOURCES, settled = false;
  var timer = setTimeout(function () {
    if (settled) return;
    if (isWeb) { app.innerHTML = '<div class="g32-auth"><div class="g32-card"><h2>Đang kết nối máy chủ…</h2><p class="g32-muted">Mạng đang chậm, vui lòng chờ thêm giây lát.</p></div></div>'; return; }
    settled = true; window.GOKU.mode = 'demo'; start();
  }, 4000);
  fetch('/api/health', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (h) {
    if (settled) return; settled = true; clearTimeout(timer);
    if (!h || h.app !== 'goku-crm') { window.GOKU.mode = 'demo'; return start(); }
    if (h.needsSetup && h.legacyFound) return fatal('Bản Goku CRM mới chưa có dữ liệu, nhưng trên máy chủ còn bản cài cũ có dữ liệu. Để giữ nguyên tài khoản, dữ liệu và cấu hình AI / Zalo OA đã cài, trên VPS hãy chạy trong thư mục bản mới: npm run migrate rồi khởi động lại (pm2 restart goku-crm). Hoặc giải nén bản mới ĐÈ lên thư mục cũ.');
    if (h.needsSetup && !h.webSetupEnabled) return fatal('Máy chủ chưa có tài khoản quản trị. Trên VPS, hãy chạy: npm run create-admin -- admin \"Quản trị Goku\" <mật-khẩu-mạnh>, sau đó tải lại trang.');
    if (h.needsSetup) return authScreen('setup');
    if (h.version && h.version !== VERSION) console.warn('[Goku CRM] Máy chủ V' + h.version + ' khác giao diện V' + VERSION + ' – xoá cache trình duyệt / khởi động lại máy chủ.');
    window.GOKU.serverVersion = h.version;
    api('/api/auth/me').then(function (r) { if (r.ok) enterServer(); else authScreen('login'); });
  }).catch(function () {
    if (settled) return; settled = true; clearTimeout(timer);
    if (isWeb) return fatal('Không kết nối được máy chủ CRM. Kiểm tra mạng rồi bấm Tải lại.');
    window.GOKU.mode = 'demo'; start();
  });
})();
