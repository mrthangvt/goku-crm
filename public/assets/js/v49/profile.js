/* Goku CRM V4.9 · Hồ sơ cá nhân & ảnh đại diện
   - Ảnh được cắt vuông, nén WebP 256px ngay trên trình duyệt rồi mới gửi (mỗi ảnh ~10–30 KB).
   - G.people: danh bạ nhân viên (tên, chức danh, ảnh, trạng thái) dùng chung cho Trò chuyện, Dự án, thanh trên cùng…
   - G.avatarHtml(người, cỡ): ảnh đại diện hoặc chữ viết tắt trên nền màu riêng của từng người. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server' || !!G.chatDemo;
  var ME = function () { return G.user || G.demoUser || {}; };
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  G.people = G.people || [];
  G.presenceLabels = { '': 'Đang làm việc', busy: 'Đang bận', meeting: 'Đang họp', leave: 'Nghỉ phép', remote: 'Làm từ xa' };
  var byKey = {};
  function index() { byKey = {}; G.people.forEach(function (p) { byKey['#' + p.id] = p; byKey[low(p.name)] = p; byKey[low(p.username)] = p; }); }
  G.setPeople = function (list) { if (Array.isArray(list)) { G.people = list; index(); } };
  G.personOf = function (v) {
    if (v == null || v === '') return null;
    if (typeof v === 'object') return v.id != null ? (byKey['#' + v.id] || v) : v;
    return byKey['#' + v] || byKey[low(v)] || null;
  };
  function hue(s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; }
  G.initials = function (n) { var p = String(n || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean); if (!p.length) return '?'; return (p.length > 1 ? p[p.length - 2][0] + p[p.length - 1][0] : p[0].slice(0, 2)).toUpperCase(); };
  G.avatarUrl = function (p) { if (G.avatarUrlDemo) return G.avatarUrlDemo(p); return p && p.avatar && p.id ? '/api/avatar/' + p.id + '?v=' + encodeURIComponent(p.avatar) : ''; };
  /** v: id / họ tên / đối tượng người; size: px; opts.dot: true → chấm xanh "đang online" */
  G.avatarHtml = function (v, size, opts) {
    opts = opts || {}; size = size || 32;
    var p = G.personOf(v) || (typeof v === 'string' ? { name: v } : v || { name: '?' });
    var n = p.name || '?', h = hue(n), url = G.avatarUrl(p);
    return '<span class="g49-av' + (opts.cls ? ' ' + opts.cls : '') + '" title="' + E(n) + '" style="width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size * .38) + 'px;background:hsl(' + h + ',70%,' + (url ? '96%' : '88%') + ');color:hsl(' + h + ',55%,28%)">' +
      (url ? '<img src="' + E(url) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '<b>' + E(G.initials(n)) + '</b>' + (opts.dot ? '<i class="g49-dot' + (opts.online ? ' on' : '') + '"></i>' : '') + '</span>';
  };
  G.loadPeople = function () {
    if (!server) return Promise.resolve(G.people);
    return G.api('/api/people').then(function (r) { if (r.ok) { G.setPeople(r.data.people); if (r.data.presence) G.presenceLabels = r.data.presence; paintChrome(); } return G.people; });
  };

  // ---------- cắt ảnh vuông ----------
  /** Mở hộp cắt ảnh; done(blob, type) khi bấm Lưu */
  G.cropImage = function (file, done, opts) {
    opts = opts || {};
    if (!file || !/^image\//.test(file.type)) { notice('Chọn một file ảnh (JPG, PNG, WebP, HEIC chụp từ điện thoại…)'); return; }
    var url = URL.createObjectURL(file), img = new Image();
    img.onerror = function () { URL.revokeObjectURL(url); notice('Trình duyệt không đọc được ảnh này – thử ảnh JPG / PNG khác.'); };
    img.onload = function () {
      var V = 260, zoom = 1, ox = 0, oy = 0, drag = null;
      var bg = G.modal('<div class="between"><h2>' + E(opts.title || 'Cắt ảnh đại diện') + '</h2><button class="ghost" onclick="g32Close()">✕</button></div>' +
        '<div class="g49-crop"><canvas width="' + V + '" height="' + V + '"></canvas><div class="g49-crop-ring' + (opts.square ? ' sq' : '') + '"></div></div>' +
        '<label class="g49-zoom">Phóng to <input type="range" min="1" max="4" step="0.01" value="1"></label>' +
        '<p class="g32-muted" style="text-align:center;margin:6px 0 0">Kéo ảnh để căn giữa khuôn mặt</p>' +
        '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" id="g49cropok">Lưu ảnh</button></div>');
      var cv = bg.querySelector('canvas'), cx = cv.getContext('2d'), rg = bg.querySelector('input[type=range]');
      var base = Math.max(V / img.width, V / img.height);
      function clamp() { var s = base * zoom, w = img.width * s, h = img.height * s; ox = Math.min(0, Math.max(V - w, ox)); oy = Math.min(0, Math.max(V - h, oy)); }
      function center() { var s = base * zoom; ox = (V - img.width * s) / 2; oy = (V - img.height * s) / 2; }
      function draw(ctx, size) { var k = size / V, s = base * zoom * k; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, ox * k, oy * k, img.width * s, img.height * s); }
      center(); draw(cx, V);
      rg.oninput = function () { var cxp = V / 2, old = base * zoom; zoom = Number(rg.value); var s = base * zoom; ox = cxp - (cxp - ox) * s / old; oy = cxp - (cxp - oy) * s / old; clamp(); draw(cx, V); };
      cv.onpointerdown = function (e) { drag = { x: e.clientX, y: e.clientY, ox: ox, oy: oy }; cv.setPointerCapture(e.pointerId); };
      cv.onpointermove = function (e) { if (!drag) return; ox = drag.ox + e.clientX - drag.x; oy = drag.oy + e.clientY - drag.y; clamp(); draw(cx, V); };
      cv.onpointerup = cv.onpointercancel = function () { drag = null; };
      cv.onwheel = function (e) { e.preventDefault(); rg.value = Math.min(4, Math.max(1, zoom - e.deltaY / 500)); rg.oninput(); };
      bg.querySelector('#g49cropok').onclick = function () {
        var out = document.createElement('canvas'), S = opts.size || 256; out.width = out.height = S; draw(out.getContext('2d'), S);
        out.toBlob(function (b) {
          var fin = function (blob) { URL.revokeObjectURL(url); G.closeModal(); done(blob, blob.type); };
          if (b && b.type === 'image/webp') fin(b); else out.toBlob(fin, 'image/jpeg', 0.88); // Safari cũ chưa xuất được WebP
        }, 'image/webp', 0.86);
      };
    };
    img.src = url;
  };
  G.pickImage = function (cb, capture) {
    var i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; if (capture) i.setAttribute('capture', 'user');
    i.onchange = function () { if (i.files[0]) cb(i.files[0]); }; i.click();
  };
  function upload(url, blob) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': blob.type || 'image/webp' }, body: blob })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; }); });
  }
  G.uploadRaw = upload;

  // ---------- hồ sơ của tôi ----------
  var P = null;
  function setAvatar(userId) {
    G.pickImage(function (f) {
      G.cropImage(f, function (blob) {
        upload('/api/profile/avatar' + (userId ? '?user=' + userId : ''), blob).then(function (r) {
          if (!r.ok) { notice((r.data && r.data.error) || 'Không lưu được ảnh'); return; }
          notice('Đã cập nhật ảnh đại diện'); G.loadPeople().then(function () { if (!userId) window.g49Profile(); });
          if (window.GokuChat) GokuChat.refreshPeople();
        });
      });
    });
  }
  window.g49SetAvatar = setAvatar;
  window.g49RemoveAvatar = function (userId) {
    G.ask('Xoá ảnh đại diện? CRM sẽ hiện chữ viết tắt thay cho ảnh.', { ok: 'Xoá ảnh', danger: true }).then(function (y) {
      if (!y) return; G.api('/api/profile/avatar' + (userId ? '?user=' + userId : ''), { method: 'DELETE' }).then(function (r) { if (!r.ok) { notice(r.data.error); return; } G.loadPeople().then(function () { if (!userId) window.g49Profile(); }); });
    });
  };
  window.g49Profile = function () {
    if (!server) { notice('Hồ sơ cá nhân dùng khi chạy trên máy chủ.'); return; }
    G.api('/api/profile').then(function (r) {
      if (!r.ok) { notice(r.data.error || 'Không tải được hồ sơ'); return; }
      P = r.data.profile; var cfg = P.config || {}, pres = r.data.presence || G.presenceLabels;
      var lockA = cfg.lockAvatar && ME().role !== 'admin', lockT = cfg.lockTitle && ME().role !== 'admin';
      G.modal('<div class="between"><h2>Hồ sơ của tôi</h2><button class="ghost" onclick="g32Close()">✕</button></div>' +
        '<div class="g49-prof-head">' + G.avatarHtml(P, 92) + '<div><b>' + E(P.name) + '</b><span>' + E(ME().roleTitle || '') + ' · @' + E(P.username) + '</span>' +
        (lockA ? '<small class="g32-muted">Admin đang quản lý ảnh đại diện</small>' : '<div class="g49-prof-btns"><button class="btn" onclick="g49SetAvatar()">Tải ảnh lên</button><button class="ghost g49-cam" onclick="G49cam()">Chụp ảnh</button>' + (P.avatar ? '<button class="ghost" onclick="g49RemoveAvatar()">Xoá</button>' : '') + '</div>') + '</div></div>' +
        '<div class="g49-prof-grid">' +
        '<label>Câu trạng thái<input class="field" id="g49p_status" maxlength="80" placeholder="VD: Work Smart Not Hard" value="' + E(P.statusText) + '"></label>' +
        '<label>Trạng thái<select class="field" id="g49p_presence">' + Object.keys(pres).map(function (k) { return '<option value="' + k + '"' + (k === (P.presence || '') ? ' selected' : '') + '>' + E(pres[k]) + '</option>'; }).join('') + '</select></label>' +
        '<label>Chức danh<input class="field" id="g49p_title" maxlength="80" value="' + E(P.title) + '"' + (lockT ? ' disabled title="Do Admin quản lý"' : '') + '></label>' +
        '<label>Điện thoại<input class="field" id="g49p_phone" maxlength="30" value="' + E(P.phone) + '"></label>' +
        '<label>Ngày sinh<input class="field" type="date" id="g49p_bday" value="' + E(P.birthday) + '"></label>' +
        '<label>Email<input class="field" value="' + E(P.email) + '" disabled></label></div>' +
        '<p class="g32-muted" style="font-size:12px">Ảnh và thông tin hiển thị cho đồng nghiệp trong Trò chuyện, Dự án, danh sách phụ trách. Họ tên do Admin quản lý (CRM gắn khách hàng / cơ hội theo họ tên).</p>' +
        '<div class="g32-actions"><button class="ghost" onclick="g32UserMenu()">← Tài khoản</button><button class="btn" id="g49psave">Lưu hồ sơ</button></div>');
      document.getElementById('g49psave').onclick = function () {
        var v = function (id) { var el = document.getElementById(id); return el ? el.value : undefined; };
        var body = { statusText: v('g49p_status'), presence: v('g49p_presence'), phone: v('g49p_phone'), birthday: v('g49p_bday') };
        if (!lockT) body.title = v('g49p_title');
        G.api('/api/profile', { method: 'PUT', body: body }).then(function (r) { if (!r.ok) { notice(r.data.error || 'Không lưu được'); return; } notice('Đã lưu hồ sơ'); G.closeModal(); G.loadPeople(); if (window.GokuChat) GokuChat.refreshPeople(); });
      };
    });
  };
  window.G49cam = function () { G.pickImage(function (f) { G.cropImage(f, function (blob) { upload('/api/profile/avatar', blob).then(function (r) { if (!r.ok) { notice(r.data.error); return; } G.loadPeople().then(window.g49Profile); }); }); }, true); };

  // menu tài khoản (bấm ảnh góc trên) có thêm "Hồ sơ của tôi"
  if (typeof window.g32UserMenu === 'function') {
    var baseMenu = window.g32UserMenu;
    window.g32UserMenu = function () {
      baseMenu.apply(this, arguments);
      var m = document.querySelector('#g32-modal .g32-modal'); if (!m || !server) return;
      var me = G.personOf(ME().id) || ME();
      var h = m.querySelector('h2'); if (h) h.insertAdjacentHTML('beforebegin', '<div class="g49-menu-av">' + G.avatarHtml(me, 56) + '</div>');
      var a = m.querySelector('.g32-actions'); if (a) a.insertAdjacentHTML('afterbegin', '<button class="btn g49-btn-prof" onclick="g49Profile()">Hồ sơ & ảnh đại diện</button>');
    };
  }

  // ---------- gắn ảnh vào giao diện CRM ----------
  function paintChrome() {
    if (!server || !ME().id) return;
    var me = G.personOf(ME().id);
    var av = document.querySelector('.topRight .avatar');
    if (av && me && me.avatar && !av.querySelector('img')) { av.innerHTML = '<img src="' + E(G.avatarUrl(me)) + '" alt="">'; av.classList.add('g49-topav'); }
    var foot = document.querySelector('.sidefoot');
    if (foot && me && !foot.querySelector('.g49-foot')) {
      foot.innerHTML = '<button class="g49-foot" onclick="g49Profile()" title="Hồ sơ của tôi">' + G.avatarHtml(me, 34) + '<span><b>' + E(me.name) + '</b><small>' + E(me.statusText || G.presenceLabels[me.presence || ''] || ME().roleTitle || '') + '</small></span></button>';
    }
    // ảnh trong bảng Dự án / Task (chữ viết tắt → ảnh thật nếu đã có)
    document.querySelectorAll('.pm47-av[title]:not([data-g49])').forEach(function (el) {
      el.setAttribute('data-g49', '1'); var p = G.personOf(el.getAttribute('title'));
      if (p && p.avatar) { el.classList.add('g49-hasimg'); el.insertAdjacentHTML('afterbegin', '<img src="' + E(G.avatarUrl(p)) + '" alt="" loading="lazy" onerror="this.remove()">'); }
    });
  }
  G.paintAvatars = paintChrome;
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () { try { paintChrome(); } catch (e) { console.error('[v49 profile]', e); } });
  if (server) G.loadPeople();
})();
