/* Goku CRM V3.9 · Ứng dụng cài đặt (PWA)
   - Đăng ký service worker (chỉ lưu đệm tệp giao diện), báo & áp dụng phiên bản mới.
   - Hướng dẫn cài đặt theo hệ điều hành (iPhone/iPad, Android, máy tính).
   - Goku Bell: xin quyền & đăng ký thông báo đẩy cho thiết bị.
   - Dọn sạch thiết bị khi đăng xuất.
   Tệp này chạy cả ở màn hình đăng nhập (trước khi tải dữ liệu CRM). */
(function () {
  'use strict';
  var ua = navigator.userAgent || '';
  var isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/.test(ua);
  var isSamsung = /SamsungBrowser/.test(ua);
  var isEdge = /Edg\//.test(ua);
  var isFirefox = /Firefox|FxiOS/.test(ua);
  var isSafari = /Safari\//.test(ua) && !/Chrome|CriOS|Edg|FxiOS|EdgiOS|OPR|SamsungBrowser/.test(ua);
  var iosVer = (function () { var m = ua.match(/OS (\d+)[_.](\d+)/); return m ? parseFloat(m[1] + '.' + m[2]) : 0; })();
  var hosted = /^https?:$/.test(location.protocol) && !window.GOKU_INLINE_SOURCES;
  var secure = window.isSecureContext;
  var swOK = hosted && secure && 'serviceWorker' in navigator;
  var standalone = function () { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; };
  var reg = null, waiting = null, deferredPrompt = null, refreshing = false, bannerShown = false;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  function osKey() { return isIOS ? 'ios' : isAndroid ? 'android' : 'desktop'; }

  // ---------- Thanh thông báo nhỏ (cập nhật / bật thông báo) ----------
  function bar(id, html, actions) {
    var old = document.getElementById(id); if (old) old.remove();
    var b = document.createElement('div'); b.id = id; b.className = 'g39-bar'; b.setAttribute('role', 'status');
    b.innerHTML = '<img src="/icons/mark.svg" alt="" class="g39-bar-ic"><div class="g39-bar-txt">' + html + '</div><div class="g39-bar-act"></div>';
    var act = b.querySelector('.g39-bar-act');
    (actions || []).forEach(function (a) { var x = document.createElement('button'); x.className = a.primary ? 'g39-btn' : 'g39-btn ghost'; x.textContent = a.label; x.onclick = function () { a.run(b); }; act.appendChild(x); });
    document.body.appendChild(b);
    return b;
  }

  // ---------- Cập nhật phiên bản (V4.8: tự động, chắc chắn) ----------
  // Máy chủ gắn mã bản dựng (phiên bản + băm nội dung). Khi mã trên máy chủ khác mã trang đang chạy:
  //  1) lưu dữ liệu đang soạn (GokuSync.flush) → 2) cập nhật service worker → 3) tải lại trang.
  //  Đang gõ dở / đang mở bảng nhập: hiện thanh "Cập nhật ngay" và tự áp dụng khi rảnh tay.
  //  Tải lại 2 lần vẫn còn bản cũ (bộ đệm trình duyệt/proxy cứng đầu) → tự xoá bộ đệm qua /reset.
  function flushThen(fn) {
    var p = window.GokuSync && GokuSync.flush ? GokuSync.flush() : Promise.resolve();
    Promise.resolve(p).catch(function () {}).then(fn);
  }
  var pendingVer = '', pendingBuild = '', applying = false, idleTimer = null;
  var myBuild = function () { return (window.GOKU && (window.GOKU.build || window.GOKU.version)) || window.GOKU_BUILD || ''; };
  function busy() {
    var a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.id !== 'globalSearch' && String(a.value || '').length) return true;
    return !!document.querySelector('.drawerbg, .g32-modalbg, .v31-modalwrap, .v24-modalshade, .v23-modalbg, #v30-chat');
  }
  function tries(build, inc) {
    var k = 'goku-upd-' + build, n = 0;
    try { n = Number(sessionStorage.getItem(k)) || 0; if (inc) sessionStorage.setItem(k, String(n + 1)); } catch (e) {}
    return n;
  }
  function showUpdate(ver, build) {
    if (ver) pendingVer = ver; if (build) pendingBuild = build;
    if (!busy()) return applyUpdate();
    if (!bannerShown) {
      bannerShown = true;
      bar('g39-update', '<b>Đã có Goku CRM mới' + (pendingVer ? ' V' + esc(pendingVer) : '') + '</b><small>Tự cập nhật khi anh/chị lưu xong thao tác đang làm. Dữ liệu đang soạn được lưu trước khi làm mới.</small>', [
        { label: 'Cập nhật ngay', primary: true, run: function (b) { b.querySelectorAll('button').forEach(function (x) { x.disabled = true; }); applyUpdate(true); } }
      ]);
    }
    clearInterval(idleTimer);
    idleTimer = setInterval(function () { if (!busy()) { clearInterval(idleTimer); applyUpdate(); } }, 15000);
  }
  function hardReset() { location.replace('/reset?b=' + encodeURIComponent(pendingBuild || Date.now())); }
  function applyUpdate(manual) {
    if (applying) return; applying = true;
    var n = pendingBuild ? tries(pendingBuild, true) : 0;
    if (n >= 2) return flushThen(hardReset); // đã tải lại 2 lần vẫn cũ → xoá bộ đệm
    var t = document.getElementById('g39-update');
    if (!t) bar('g39-update', '<b>Đang cập nhật Goku CRM' + (pendingVer ? ' V' + esc(pendingVer) : '') + '…</b><small>Đang lưu dữ liệu và tải phiên bản mới.</small>', []);
    flushThen(function () {
      var reload = function () { if (refreshing) return; refreshing = true; location.reload(); };
      if (!reg) return reload();
      reg.update().catch(function () {}).then(function () {
        var w = reg.waiting || reg.installing;
        if (w) { w.postMessage({ type: 'SKIP_WAITING' }); setTimeout(reload, 3000); } else reload();
      });
    });
  }
  function track(r) {
    reg = r;
    r.addEventListener('updatefound', function () {
      var w = r.installing; if (!w) return;
      w.addEventListener('statechange', function () { if (w.state === 'installed' && navigator.serviceWorker.controller) checkVersion(); });
    });
  }
  function checkVersion() {
    if (!hosted || refreshing) return;
    fetch('/api/health?t=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (h) {
      if (!h || !window.GOKU) return;
      var srv = h.build || h.version;
      if (srv && srv !== myBuild()) showUpdate(h.version, h.build || h.version);
      else if (srv) { try { Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf('goku-upd-') === 0) sessionStorage.removeItem(k); }); } catch (e) {} }
    }).catch(function () {});
  }
  if (swOK) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then(function (r) { track(r); r.update().catch(function () {}); }).catch(function (e) { console.warn('[Goku PWA] SW', e); });
    });
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      // chỉ tải lại khi đang áp dụng bản mới; lần cài SW đầu tiên không làm gián đoạn
      if (!applying || refreshing) return;
      refreshing = true; location.reload();
    });
    navigator.serviceWorker.addEventListener('message', function (e) {
      var d = e.data || {};
      if (d.type === 'NAVIGATE' && d.url) {
        var u = new URL(d.url, location.href), h = (u.hash || '').replace('#', '');
        if (h && typeof window.goto === 'function') { try { window.goto(h); } catch (_) { location.hash = h; } }
        else if (u.href !== location.href) location.href = u.href;
      }
    });
  }
  if (hosted) {
    setTimeout(checkVersion, 8000);
    setInterval(checkVersion, 2 * 60 * 1000);
    window.addEventListener('online', checkVersion);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') checkVersion(); });
  }

  // ---------- Cài đặt ----------
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredPrompt = e; document.documentElement.classList.add('g39-can-install'); });
  window.addEventListener('appinstalled', function () { deferredPrompt = null; document.documentElement.classList.remove('g39-can-install'); var m = document.getElementById('g39-install'); if (m) m.remove(); });

  var GUIDES = {
    ios: {
      title: 'iPhone / iPad (iOS, iPadOS)',
      steps: [
        'Mở Goku CRM bằng <b>Safari</b> (khuyến nghị; từ iOS 16.4 có thể dùng Chrome/Edge).',
        'Bấm nút <b>Chia sẻ</b> <span class="g39-key">⬆︎</span> ở thanh dưới (iPad: góc trên bên phải).',
        'Kéo xuống, chọn <b>Thêm vào MH chính</b> (Add to Home Screen).',
        'Giữ tên <b>Goku CRM</b>, bấm <b>Thêm</b>. Biểu tượng Goku xuất hiện trên màn hình chính.',
        'Mở ứng dụng <b>từ biểu tượng vừa thêm</b>, đăng nhập, vào <b>Cấu hình → Ứng dụng & bảo mật</b>, bấm <b>Cho phép thông báo</b>.'
      ],
      note: 'Thông báo đẩy trên iPhone/iPad chỉ hoạt động với <b>iOS/iPadOS 16.4 trở lên</b> và khi mở từ biểu tượng trên màn hình chính (không hoạt động trong tab Safari thường).'
    },
    android: {
      title: 'Android (Chrome, Samsung Internet, Edge)',
      steps: [
        'Mở Goku CRM bằng <b>Chrome</b> (hoặc Samsung Internet / Edge).',
        'Bấm <b>Cài đặt ngay</b> bên dưới nếu có; hoặc bấm menu <span class="g39-key">⋮</span> → <b>Cài đặt ứng dụng</b> / <b>Thêm vào màn hình chính</b>.',
        'Xác nhận <b>Cài đặt</b>. Goku CRM xuất hiện trong ngăn ứng dụng như một ứng dụng thường.',
        'Mở ứng dụng, đăng nhập, bấm <b>Cho phép thông báo</b> để nhận Goku Bell.'
      ],
      note: 'Nếu đã chặn thông báo trước đó: Cài đặt điện thoại → Ứng dụng → Goku CRM (hoặc Chrome) → Thông báo → Bật.'
    },
    desktop: {
      title: 'Máy tính (Chrome, Edge trên Windows / macOS)',
      steps: [
        'Mở Goku CRM bằng <b>Chrome</b> hoặc <b>Edge</b>.',
        'Bấm biểu tượng <b>Cài đặt</b> <span class="g39-key">⊕</span> ở cuối thanh địa chỉ, hoặc menu <span class="g39-key">⋮</span> → <b>Cài đặt Goku CRM</b> (Edge: <b>Ứng dụng → Cài đặt trang này dưới dạng ứng dụng</b>).',
        'Goku CRM mở trong cửa sổ riêng, có biểu tượng trên thanh tác vụ / Dock.',
        'Bấm <b>Cho phép thông báo</b> để nhận Goku Bell ngay cả khi không mở tab CRM.'
      ],
      note: 'Safari trên macOS Sonoma trở lên: menu <b>Tệp → Thêm vào Dock</b>. Firefox không hỗ trợ cài ứng dụng; vẫn dùng được trên trình duyệt và nhận thông báo.'
    }
  };
  function showInstall(tab) {
    tab = tab || osKey();
    var old = document.getElementById('g39-install'); if (old) old.remove();
    var m = document.createElement('div'); m.id = 'g39-install'; m.className = 'g39-modalbg';
    var installed = standalone();
    var html = '<div class="g39-modal" role="dialog" aria-modal="true" aria-label="Cài đặt Goku CRM"><div class="g39-mhead"><img src="/icons/icon-192.png" alt="" class="g39-appic"><div><b>Cài Goku CRM lên thiết bị</b><small>Mở nhanh như ứng dụng, nhận thông báo Goku Bell</small></div><button class="g39-x" aria-label="Đóng">✕</button></div>';
    if (installed) html += '<p class="g39-ok">✓ Anh/chị đang dùng Goku CRM dạng ứng dụng đã cài trên thiết bị này.</p>';
    if (!secure && hosted) html += '<p class="g39-warn">Trang đang chạy qua <b>http</b>. Cần truy cập qua <b>https://</b> (tên miền có chứng chỉ SSL) để cài ứng dụng và nhận thông báo. Liên hệ Admin.</p>';
    html += '<div class="g39-tabs">' + Object.keys(GUIDES).map(function (k) { return '<button data-t="' + k + '" class="' + (k === tab ? 'on' : '') + '">' + (k === 'ios' ? ' iPhone / iPad' : k === 'android' ? 'Android' : 'Máy tính') + (k === osKey() ? ' <i>· máy này</i>' : '') + '</button>'; }).join('') + '</div>';
    var g = GUIDES[tab];
    html += '<h4>' + g.title + '</h4><ol class="g39-steps">' + g.steps.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ol>';
    if (tab === osKey() && deferredPrompt && !installed) html += '<button class="g39-btn g39-wide" id="g39-do-install">Cài đặt ngay</button>';
    if (tab === 'ios' && isIOS && iosVer && iosVer < 16.4) html += '<p class="g39-warn">Máy đang chạy iOS ' + iosVer + '. Cần cập nhật lên iOS 16.4+ để nhận thông báo.</p>';
    html += '<p class="g39-note">' + g.note + '</p></div>';
    m.innerHTML = html;
    m.addEventListener('click', function (e) {
      if (e.target === m || e.target.closest('.g39-x')) m.remove();
      var t = e.target.closest('[data-t]'); if (t) showInstall(t.getAttribute('data-t'));
      if (e.target.id === 'g39-do-install' && deferredPrompt) { deferredPrompt.prompt(); deferredPrompt.userChoice.then(function () { deferredPrompt = null; m.remove(); }); }
    });
    document.body.appendChild(m);
  }

  // ---------- Goku Bell (thông báo đẩy) ----------
  function b64ToU8(s) { var pad = '='.repeat((4 - s.length % 4) % 4), b = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function post(url, body, method) { return fetch(url, { method: method || 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || 'Lỗi máy chủ'); return d; }); }); }
  function ready() { return reg ? Promise.resolve(reg) : (swOK ? navigator.serviceWorker.ready : Promise.reject(new Error('Thiết bị chưa hỗ trợ'))); }
  function pushSupport() {
    if (!hosted) return { ok: false, why: 'Bản demo ngoại tuyến không có thông báo đẩy.' };
    if (!secure) return { ok: false, why: 'Cần truy cập CRM qua https:// để bật thông báo.' };
    if (isIOS && !standalone()) return { ok: false, ios: true, why: 'Trên iPhone/iPad: cài Goku CRM ra màn hình chính rồi mở từ biểu tượng để bật thông báo (iOS 16.4+).' };
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return { ok: false, why: 'Trình duyệt này không hỗ trợ thông báo đẩy. Dùng Chrome, Edge, Safari (macOS 13+/iOS 16.4+) hoặc Firefox.' };
    return { ok: true };
  }
  function currentSub() { return swOK && 'PushManager' in window ? ready().then(function (r) { return r.pushManager.getSubscription(); }).catch(function () { return null; }) : Promise.resolve(null); }
  function enablePush() {
    var s = pushSupport(); if (!s.ok) return Promise.reject(new Error(s.why));
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') throw new Error(p === 'denied' ? 'Thông báo đang bị chặn. Mở cài đặt trình duyệt/điện thoại để cho phép Goku CRM gửi thông báo.' : 'Chưa cấp quyền thông báo.');
      return subscribeNow();
    });
  }
  function subscribeNow() {
    return fetch('/api/push/config', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (cfg) {
      if (!cfg || !cfg.publicKey) throw new Error('Máy chủ chưa sẵn sàng gửi thông báo.');
      var key = b64ToU8(cfg.publicKey);
      return ready().then(function (r) {
        return r.pushManager.getSubscription().then(function (old) {
          var same = false;
          try { var k = old && old.options && old.options.applicationServerKey && new Uint8Array(old.options.applicationServerKey); same = !!k && k.length === key.length && k.every(function (v, i) { return v === key[i]; }); } catch (e) { same = !!old; }
          if (old && same) return old;
          return (old ? old.unsubscribe() : Promise.resolve()).then(function () { return r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }); });
        });
      });
    }).then(function (sub) { return post('/api/push/subscribe', { subscription: sub.toJSON() }); });
  }
  function disablePush() {
    return currentSub().then(function (sub) {
      if (!sub) return { ok: true };
      var ep = sub.endpoint;
      return sub.unsubscribe().catch(function () {}).then(function () { return post('/api/push/unsubscribe', { endpoint: ep }); });
    });
  }
  // Sau khi đăng nhập: nếu thiết bị đã cho phép trước đó thì gắn lại đăng ký với tài khoản hiện tại (máy dùng chung, đổi người)
  function resync() {
    if (!pushSupport().ok || Notification.permission !== 'granted') return Promise.resolve(false);
    return subscribeNow().then(function () { return true; }).catch(function () { return false; });
  }
  function nudge() {
    if (!window.GOKU || window.GOKU.mode !== 'server') return;
    var dismissed = false; try { dismissed = !!localStorage.getItem('goku-ui-bell-later'); } catch (e) {}
    if (dismissed || document.getElementById('g39-bell')) return;
    var s = pushSupport();
    if (s.ok && Notification.permission === 'default') {
      bar('g39-bell', '<b>Bật Goku Bell?</b><small>Nhận thông báo ngay khi có lead mới, việc được giao hoặc yêu cầu chờ duyệt.</small>', [
        { label: 'Để sau', run: function (b) { b.remove(); try { localStorage.setItem('goku-ui-bell-later', '1'); } catch (e) {} } },
        { label: 'Cho phép thông báo', primary: true, run: function (b) { enablePush().then(function () { b.remove(); if (window.notice) notice('Đã bật Goku Bell trên thiết bị này'); }).catch(function (e) { b.querySelector('small').textContent = e.message; }); } }
      ]);
    } else if (s.ios && !standalone()) {
      bar('g39-bell', '<b>Cài Goku CRM lên màn hình chính</b><small>Để mở nhanh và nhận thông báo lead mới trên iPhone/iPad.</small>', [
        { label: 'Để sau', run: function (b) { b.remove(); try { localStorage.setItem('goku-ui-bell-later', '1'); } catch (e) {} } },
        { label: 'Xem hướng dẫn', primary: true, run: function (b) { b.remove(); showInstall('ios'); } }
      ]);
    }
  }

  // ---------- Đăng xuất an toàn: dọn sạch thiết bị ----------
  function cleanup() {
    var endpoint = null;
    return currentSub().then(function (sub) {
      if (!sub) return;
      endpoint = sub.endpoint;
      return sub.unsubscribe().catch(function () {});
    }).catch(function () {}).then(function () {
      try { Object.keys(localStorage).forEach(function (k) { if (/^goku-/.test(k)) localStorage.removeItem(k); }); } catch (e) {}
      try { sessionStorage.clear(); } catch (e) {}
      var jobs = [];
      if (window.caches) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }).catch(function () {}));
      if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: 'CLEAR' });
      return Promise.all(jobs);
    }).then(function () { return endpoint; });
  }

  window.GokuPWA = {
    os: osKey(), isIOS: isIOS, iosVersion: iosVer, isAndroid: isAndroid, isSafari: isSafari, isEdge: isEdge, isFirefox: isFirefox, isSamsung: isSamsung,
    standalone: standalone, canPrompt: function () { return !!deferredPrompt; }, swSupported: swOK,
    showInstall: showInstall, showUpdate: showUpdate, applyUpdate: applyUpdate, checkVersion: checkVersion,
    registration: function () { return reg; },
    pushSupport: pushSupport, enablePush: enablePush, disablePush: disablePush, currentSub: currentSub, resync: resync, nudge: nudge,
    cleanup: cleanup
  };
})();
