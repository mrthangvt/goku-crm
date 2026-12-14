/* Goku CRM V5.3 · Giao diện
   1) Biểu tượng menu đồng nhất: mọi mục ở menu trái, menu trượt điện thoại và thanh menu dưới dùng chung bộ SVG nét mảnh
      (trước đây ☑ Việc cần làm, ✉ Email Lark, ✦ Báo giá AI… là ký tự / emoji – trên iPhone hiện thành emoji màu, lệch kiểu).
   2) Mở ứng dụng (không có #trang trong địa chỉ) → vào thẳng Trò chuyện, cả máy tính & điện thoại, bản máy chủ & offline.
      Có #trang (link từ thông báo) → vào đúng trang đó. Không dùng được Trò chuyện → về Tổng quan như cũ.
   3) Một khối thương hiệu duy nhất trên menu trái (bỏ khối "Goku Việt Nam / Không gian làm việc" trùng logo).
      Quản trị hệ thống (admin) đổi logo, tên, dòng mô tả: Trung tâm quản trị → Thương hiệu, hoặc nút bút chì trên khối thương hiệu.
      Bản máy chủ lưu ở máy chủ (/api/brand) → mọi người thấy giống nhau; bản offline lưu localStorage. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server';
  var E = G.esc;
  var role = function () { return server ? ((G.user || {}).role || '') : ((typeof state !== 'undefined' && state.v2Role) || 'admin'); };
  var isAdmin = function () { return role() === 'admin'; };

  // ------------------------------------------------------------------ 2) trang mặc định
  var autoChat = false;
  try {
    var h0 = String(location.hash || '').replace('#', '');
    if (!h0 && window.GokuChat && typeof page !== 'undefined' && page === 'dashboard') { page = 'chat'; autoChat = true; }
  } catch (e) {}
  if (autoChat) setTimeout(function () {
    // máy chủ từ chối Trò chuyện (vd. tài khoản không được dùng) → về trang mặc định cũ
    var S = window.GokuChat && window.GokuChat.state;
    if (typeof page !== 'undefined' && page === 'chat' && S && !S.ready && !S.loading && typeof goto === 'function') goto('dashboard');
  }, 9000);

  // ------------------------------------------------------------------ 1) biểu tượng
  var SV = function (d) { return '<svg class="g463-ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var X = {
    zalo: SV('<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/>'),
    sparkles: SV('<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 3v4M17 5h4M5 17v4M3 19h4"/>'),
    chart: SV('<path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="5" rx="1"/><rect x="12" y="8" width="3" height="9" rx="1"/><rect x="17" y="5" width="3" height="12" rx="1"/>'),
    shield: SV('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>'),
    sliders: SV('<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>'),
    contact: SV('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="11" r="2.5"/><path d="M5.5 17a3.5 3.5 0 0 1 7 0M15 9h3M15 13h3"/>'),
    menu: SV('<path d="M4 6h16M4 12h16M4 18h16"/>'),
    news: SV('<path d="M4 4h13a1 1 0 0 1 1 1v14a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2z"/><path d="M18 8h2a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2M8 8h6M8 12h6M8 16h4"/>'),
    mailsend: SV('<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>'),
    pencil: SV('<path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>')
  };
  var ic = function (k) { return X[k] || (G.icon && G.icon(k)) || ''; };
  // nhãn menu → biểu tượng (ưu tiên khớp nguyên văn, sau đó khớp tiền tố)
  var MAP = {
    'Tổng quan': 'home', 'Trò chuyện': 'chat', 'Chat': 'chat', 'Khách hàng': 'building', 'Người liên hệ': 'contact', 'Lead Marketing': 'target', 'Lead': 'target',
    'Zalo OA': 'zalo', 'Cơ hội': 'trend', 'AI Báo giá': 'sparkles', 'Báo giá AI': 'sparkles', 'Dự án': 'briefcase', 'Hợp đồng': 'handshake', 'Phiếu thu': 'money',
    'Việc cần làm': 'checklist', 'Công việc': 'checklist', 'Lịch công ty': 'calendar', 'Lịch': 'calendar', 'Thông báo': 'bell', 'Phòng Marketing': 'megaphone', 'Marketing': 'megaphone',
    'Email Lark': 'mail', 'Email Marketing': 'mailsend', 'Email': 'mail', 'Báo cáo': 'chart', 'Trung tâm quản trị': 'shield', 'Quản trị': 'shield', 'Cấu hình': 'sliders',
    'Bảng tin dự án': 'news', 'AI Tìm khách hàng': 'search'
  };
  // các mục đã có SVG nhưng trùng hình với mục khác → thay (Zalo OA trùng Trò chuyện)
  var FORCE = { zalo: 1 };
  function keyFor(label) {
    label = String(label || '').replace(/[0-9+]+$/, '').replace(/V\d+(\.\d+)*$/, '').trim();
    if (MAP[label]) return MAP[label];
    var best = ''; Object.keys(MAP).forEach(function (n) { if (label.indexOf(n) === 0 && n.length > best.length) best = n; });
    return best ? MAP[best] : '';
  }
  function iconize() {
    document.querySelectorAll('.side .nav').forEach(function (b) {
      var holder = b.querySelector('.navicon'); if (!holder) return;
      var lab = b.querySelector('.navicon + span') || b.querySelectorAll('span')[1];
      var k = keyFor(lab ? lab.textContent : ''); if (!k || !ic(k)) return;
      if (holder.getAttribute('data-ic53') === k) return;
      if (holder.querySelector('svg') && !FORCE[k]) { holder.setAttribute('data-ic53', k); return; }
      holder.innerHTML = ic(k); holder.setAttribute('data-ic53', k);
    });
    document.querySelectorAll('.mobileBottomNav > button').forEach(function (b) {
      if (b.getAttribute('data-ic53')) return;
      var label = b.textContent.replace(/[^A-Za-zÀ-ỹ ]/g, '').trim(), k = keyFor(label); if (!k || !ic(k)) return;
      var sp = b.querySelector(':scope > span');
      if (sp && sp.querySelector('svg') && !FORCE[k]) { b.setAttribute('data-ic53', k); return; }
      if (sp) { var badge = sp.querySelector('em'); sp.innerHTML = ic(k); if (badge) sp.appendChild(badge); }
      else {
        // dạng cũ: "✦<small>Báo giá AI</small>" → bỏ ký tự đầu, chèn khung biểu tượng chuẩn
        [].slice.call(b.childNodes).forEach(function (n) { if (n.nodeType === 3 && !/[A-Za-zÀ-ỹ]/.test(n.nodeValue)) n.remove(); });
        var x = document.createElement('span'); x.innerHTML = ic(k); b.insertBefore(x, b.firstChild);
      }
      b.classList.add('g47-botnav'); b.setAttribute('data-ic53', k);
    });
    var tg = document.querySelector('.top .mobileToggle'); if (tg && !tg.querySelector('svg')) tg.innerHTML = X.menu;
    var si = document.querySelector('.top .searchIcon'); if (si && !si.querySelector('svg') && G.icon) si.innerHTML = G.icon('search');
  }

  // ------------------------------------------------------------------ 3) thương hiệu
  var DEF = { name: 'GOKU CRM', tagline: 'Không gian kinh doanh', logoUrl: '' };
  var MARK = window.GOKU_ICON_MARK || '/icons/mark.svg';
  var LS = server ? 'g53-brand-cache' : 'g53-brand-offline';
  var BR = (function () { try { var v = JSON.parse(localStorage.getItem(LS) || 'null'); if (v && typeof v === 'object') return Object.assign({}, DEF, v); } catch (e) {} return Object.assign({}, DEF); })();
  function safeLogo(u) { u = String(u || ''); return /^\/api\/brand\/logo\?v=[a-f0-9]{12}\.(png|jpeg|webp)$/.test(u) || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(u) ? u : ''; }
  function remember() { try { localStorage.setItem(LS, JSON.stringify({ name: BR.name, tagline: BR.tagline, logoUrl: BR.logoUrl, updatedBy: BR.updatedBy || '', updatedAt: BR.updatedAt || '' })); } catch (e) { if (!server) notice('Không lưu được thương hiệu (bộ nhớ trình duyệt đầy).'); } }
  function setBrand(b) { BR = { name: b.name || DEF.name, tagline: b.tagline == null ? DEF.tagline : b.tagline, logoUrl: safeLogo(b.logoUrl), updatedBy: b.updatedBy || '', updatedAt: b.updatedAt || '' }; remember(); paintBrand(); paintFavicon(); }
  G.brand53 = function () { return Object.assign({}, BR); };
  function logoSrc() { return safeLogo(BR.logoUrl) || MARK; }
  function paintBrand() {
    var side = document.querySelector('.side'); if (!side) return;
    side.querySelectorAll(':scope > .org, .g34-side-scroll > .org').forEach(function (o) { o.remove(); });
    var b = side.querySelector(':scope > .brand'); if (!b) return;
    var sig = [BR.name, BR.tagline, logoSrc(), isAdmin()].join('|');
    if (b.getAttribute('data-b53') === sig) return;
    b.setAttribute('data-b53', sig); b.classList.add('b53-brand'); b.classList.toggle('b53-admin', isAdmin());
    var logo = b.querySelector('.logo'); if (logo) { logo.classList.add('g39-mark'); logo.innerHTML = '<img src="' + E(logoSrc()) + '" alt="' + E(BR.name) + '">'; }
    var t = b.querySelector('.brandtext'); if (t) t.innerHTML = '<span class="b53-name">' + E(BR.name) + '</span>' + (BR.tagline ? '<small>' + E(BR.tagline) + '</small>' : '');
    var old = b.querySelector('.b53-edit'); if (old) old.remove();
    if (isAdmin()) { var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'b53-edit'; btn.title = 'Đổi logo, tên, mô tả (Admin)'; btn.setAttribute('aria-label', 'Sửa thương hiệu'); btn.innerHTML = X.pencil; btn.onclick = function (e) { e.stopPropagation(); openEditor(); }; b.appendChild(btn); }
  }
  function paintFavicon() {
    var u = safeLogo(BR.logoUrl); if (!u) return;
    var l = document.querySelector('link[rel="icon"][data-b53]');
    if (!l) { l = document.createElement('link'); l.rel = 'icon'; l.setAttribute('data-b53', '1'); document.head.appendChild(l); }
    if (l.getAttribute('href') !== u) l.setAttribute('href', u);
  }
  function load() {
    if (!server) { paintBrand(); paintFavicon(); return; }
    G.api('/api/brand').then(function (r) { if (r.ok && r.data && r.data.brand) setBrand(r.data.brand); });
  }

  // ---- trình chỉnh (dùng chung cho Trung tâm quản trị & hộp thoại)
  var ED = null; // bản nháp { name, tagline, logoUrl, file(Blob)|null, removeLogo }
  function draft() { if (!ED) ED = { name: BR.name, tagline: BR.tagline, logoUrl: BR.logoUrl, file: null, preview: '', removeLogo: false }; return ED; }
  function previewSrc() { var d = draft(); return d.preview || (d.removeLogo ? MARK : (safeLogo(d.logoUrl) || MARK)); }
  function editorHtml(inModal) {
    var d = draft();
    return '<div class="b53-ed" id="b53-ed">' +
      '<div class="b53-ed-form">' +
      '<div class="b53-ed-logo"><span class="b53-ed-img"><img src="' + E(previewSrc()) + '" alt="Logo"></span><div><b>Logo</b><small>PNG, JPG hoặc WebP · tối đa 1 MB · nên dùng ảnh vuông. Không nhận SVG (lý do bảo mật).</small>' +
      '<div class="b53-ed-btns"><label class="ghost b53-up">Tải ảnh lên<input type="file" accept="image/png,image/jpeg,image/webp" data-b53="file" hidden></label>' +
      ((d.preview || safeLogo(d.logoUrl)) && !d.removeLogo ? '<button type="button" class="ghost" data-b53="nologo">Dùng logo mặc định</button>' : '') + '</div></div></div>' +
      '<label class="g32-label">Tên hiển thị<input class="field" maxlength="40" data-b53="name" value="' + E(d.name) + '" placeholder="vd: GOKU CRM"></label>' +
      '<label class="g32-label">Dòng mô tả bên dưới<input class="field" maxlength="60" data-b53="tagline" value="' + E(d.tagline) + '" placeholder="vd: Không gian kinh doanh"></label>' +
      '</div>' +
      '<div class="b53-ed-pv"><small>XEM TRƯỚC MENU TRÁI</small><div class="b53-pv-side"><div class="brand b53-brand"><span class="logo g39-mark"><img src="' + E(previewSrc()) + '" alt=""></span><span class="brandtext"><span class="b53-name">' + E(d.name || DEF.name) + '</span>' + (d.tagline ? '<small>' + E(d.tagline) + '</small>' : '') + '</span></div>' +
      '<div class="b53-pv-nav"><span></span><span></span><span></span></div></div>' +
      (BR.updatedBy ? '<small class="b53-ed-who">Sửa lần cuối: ' + E(BR.updatedBy) + (BR.updatedAt ? ' · ' + E(when(BR.updatedAt)) : '') + '</small>' : '') + '</div>' +
      '<div class="b53-ed-act"><button type="button" class="ghost" data-b53="reset">↺ Khôi phục mặc định</button>' + (inModal ? '<button type="button" class="ghost" data-b53="cancel">Huỷ</button>' : '') + '<button type="button" class="btn" data-b53="save">Lưu thương hiệu</button></div>' +
      '<p class="v24-note">Áp dụng cho mọi tài khoản' + (server ? '' : ' (bản xem thử offline: lưu trong trình duyệt này)') + ': khối thương hiệu menu trái, menu trượt trên điện thoại và biểu tượng tab trình duyệt.</p></div>';
  }
  function when(v) { var s = String(v || ''), d = new Date(/^\d{4}-\d{2}-\d{2} \d/.test(s) ? s.replace(' ', 'T') + 'Z' : s); return isNaN(d) ? s.slice(0, 16) : d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }); }
  function repaintEditor() { var el = document.getElementById('b53-ed'); if (el) { var inModal = !!el.closest('.modal, .g32-modal, [class*=modal]'); el.outerHTML = editorHtml(inModal); } }
  function openEditor() { ED = null; G.modal('<div class="b53-modal"><h2 style="margin:0 0 4px">Thương hiệu</h2><p class="sub" style="margin:0 0 14px">Logo, tên và dòng mô tả trên menu trái – mọi người dùng thấy giống nhau.</p>' + editorHtml(true) + '</div>', true); }
  G.openBrand53 = openEditor;
  window.v53BrandPage = function () {
    if (!isAdmin()) return '<div class="v24-help">Chỉ Quản trị hệ thống được đổi thương hiệu.</div>';
    if (!document.getElementById('b53-ed')) ED = null;
    return '<div class="v24-tooltitle"><div><h3>Thương hiệu</h3><p>Logo, tên hiển thị và dòng mô tả của khối thương hiệu trên menu trái.</p></div></div>' + editorHtml(false);
  };
  // thu nhỏ ảnh (tối đa 512px) trước khi tải lên / lưu offline – giữ PNG nếu ảnh có thể trong suốt
  function shrink(file) {
    return new Promise(function (ok, bad) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var max = 512, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
        var cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
        var type = file.type === 'image/jpeg' ? 'image/jpeg' : file.type === 'image/webp' ? 'image/webp' : 'image/png';
        cv.toBlob(function (b) { if (b) ok(b); else bad(new Error('x')); }, type, 0.9);
      };
      img.onerror = function () { URL.revokeObjectURL(url); bad(new Error('x')); };
      img.src = url;
    });
  }
  var blobToData = function (b) { return new Promise(function (ok) { var r = new FileReader(); r.onload = function () { ok(String(r.result || '')); }; r.readAsDataURL(b); }); };
  document.addEventListener('change', function (e) {
    var t = e.target; if (!t || t.getAttribute('data-b53') !== 'file' || !t.files || !t.files[0]) return;
    var f = t.files[0]; t.value = '';
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { notice('Logo phải là ảnh PNG, JPG hoặc WebP (không nhận SVG).'); return; }
    if (f.size > 1024 * 1024) { notice('Logo tối đa 1 MB.'); return; }
    shrink(f).then(function (b) { return blobToData(b).then(function (d) { var x = draft(); x.file = b; x.preview = d; x.removeLogo = false; repaintEditor(); }); }).catch(function () { notice('Không đọc được ảnh.'); });
  });
  document.addEventListener('input', function (e) { var k = e.target && e.target.getAttribute && e.target.getAttribute('data-b53'); if (k === 'name' || k === 'tagline') { draft()[k] = e.target.value; var pv = document.querySelector('#b53-ed .b53-pv-side .brandtext'); if (pv) pv.innerHTML = '<span class="b53-name">' + E(draft().name || DEF.name) + '</span>' + (draft().tagline ? '<small>' + E(draft().tagline) + '</small>' : ''); } });
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('#b53-ed [data-b53]'); if (!b || b.tagName === 'INPUT') return;
    var act = b.getAttribute('data-b53'), d = draft();
    if (act === 'nologo') { d.file = null; d.preview = ''; d.removeLogo = true; repaintEditor(); }
    else if (act === 'cancel') { ED = null; G.closeModal(); }
    else if (act === 'reset') G.ask('Khôi phục logo, tên và mô tả mặc định (GOKU CRM · Không gian kinh doanh)?', { ok: 'Khôi phục' }).then(function (y) { if (y) save(true); });
    else if (act === 'save') save(false);
  });
  function done(msg) { var inModal = document.querySelector('.b53-modal'); ED = null; if (inModal) G.closeModal(); render(); notice(msg); }
  function save(reset) {
    var d = draft(), name = String(d.name || '').trim(), tagline = String(d.tagline || '').trim();
    if (!reset && !name) { notice('Nhập tên thương hiệu.'); return; }
    if (!server) {
      if (reset) setBrand(DEF); else setBrand({ name: name, tagline: tagline, logoUrl: d.preview || (d.removeLogo ? '' : BR.logoUrl), updatedBy: G.me ? G.me() : '', updatedAt: new Date().toISOString() });
      return done(reset ? 'Đã khôi phục thương hiệu mặc định' : 'Đã lưu thương hiệu');
    }
    if (reset) return G.api('/api/brand', { method: 'PUT', body: { reset: true } }).then(function (r) { if (!r.ok) return notice((r.data && r.data.error) || 'Không lưu được'); setBrand(r.data.brand); done('Đã khôi phục thương hiệu mặc định'); });
    var p = G.api('/api/brand', { method: 'PUT', body: { name: name, tagline: tagline } });
    p = p.then(function (r) {
      if (!r.ok) throw new Error((r.data && r.data.error) || 'Không lưu được');
      if (d.file) return fetch('/api/brand/logo', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': d.file.type || 'application/octet-stream', 'X-Requested-With': 'fetch' }, body: d.file }).then(function (x) { return x.json().catch(function () { return { ok: false, error: 'Logo tối đa 1 MB.' }; }); }).then(function (j) { if (!j.ok) throw new Error(j.error || 'Không tải được logo'); return j.brand; });
      if (d.removeLogo) return G.api('/api/brand/logo', { method: 'DELETE' }).then(function (x) { if (!x.ok) throw new Error((x.data && x.data.error) || 'Không gỡ được logo'); return x.data.brand; });
      return r.data.brand;
    });
    p.then(function (brand) { setBrand(brand); done('Đã lưu thương hiệu · mọi người dùng sẽ thấy khi mở lại CRM'); }).catch(function (er) { notice(er.message); });
  }

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () { try { iconize(); } catch (e) { console.error('[V5.3 icon]', e); } try { paintBrand(); } catch (e) { console.error('[V5.3 brand]', e); } });
  // menu dưới / nút trò chuyện có thể được chèn sau khi vẽ (chat, Nơi làm việc…) → quét lại một nhịp sau
  G.afterRender.push(function () { setTimeout(function () { try { iconize(); paintBrand(); } catch (e) {} }, 0); });
  load(); paintFavicon();
})();
