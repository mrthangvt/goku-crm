/* Goku CRM V5.14 · Khung giao diện chung:
   - Menu trái kéo được độ rộng (kéo mép phải của menu). Hẹp hơn 150px → tự thu về chỉ còn biểu tượng (rê chuột để xem tên).
     Nháy đúp mép menu: thu gọn ↔ mở lại. Mỗi trình duyệt nhớ độ rộng riêng. Áp dụng trên màn hình ≥ 1181px
     (máy tính bảng vẫn chỉ biểu tượng, điện thoại vẫn menu trượt như cũ).
   - Nút Sáng / Tối / Theo hệ thống trên thanh trên cùng (v514/theme.js). */
(function () {
  'use strict';
  var G = window.GOKU || {}, root = document.documentElement;
  var KW = 'goku-side-w', MIN = 72, MAX = 380, MINI = 150, DEF = 272;
  var desk = window.matchMedia('(min-width:1181px)');
  var getW = function () { try { var v = Number(localStorage.getItem(KW)); return v >= MIN && v <= MAX ? v : null; } catch (e) { return null; } };
  function setW(w, save) {
    if (w == null) { root.style.removeProperty('--g514-side'); root.classList.remove('g514-sz', 'g514-mini'); }
    else {
      w = Math.round(Math.max(MIN, Math.min(MAX, w))); var mini = w < MINI; if (mini) w = MIN;
      root.style.setProperty('--g514-side', w + 'px'); root.classList.add('g514-sz'); root.classList.toggle('g514-mini', mini);
    }
    if (save) try { if (w == null) localStorage.removeItem(KW); else localStorage.setItem(KW, String(w)); } catch (e) {}
    try { window.dispatchEvent(new Event('resize')); } catch (e) {}
  }
  setW(getW(), false);

  function grip() {
    var side = document.querySelector('.app > .side, aside.side'); if (!side || side.querySelector('.g514-grip')) return;
    var g = document.createElement('div'); g.className = 'g514-grip'; g.title = 'Kéo để đổi độ rộng menu · nháy đúp để thu gọn / mở rộng';
    g.setAttribute('role', 'separator'); g.setAttribute('aria-orientation', 'vertical'); g.tabIndex = 0;
    side.appendChild(g);
    var drag = null;
    g.addEventListener('pointerdown', function (e) {
      if (!desk.matches || e.button !== 0) return; e.preventDefault();
      drag = { x: e.clientX, w: side.getBoundingClientRect().width }; g.setPointerCapture(e.pointerId); root.classList.add('g514-dragging');
    });
    g.addEventListener('pointermove', function (e) { if (!drag) return; var w = drag.w + e.clientX - drag.x; root.style.setProperty('--g514-side', Math.max(MIN, Math.min(MAX, w)) + 'px'); root.classList.add('g514-sz'); root.classList.toggle('g514-mini', w < MINI); });
    var end = function (e) { if (!drag) return; var w = drag.w + e.clientX - drag.x; drag = null; root.classList.remove('g514-dragging'); setW(w, true); };
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
    g.addEventListener('dblclick', function () { if (!desk.matches) return; setW(root.classList.contains('g514-mini') ? (getW() > MINI ? getW() : DEF) : MIN, true); if (!root.classList.contains('g514-mini') && getW() === DEF) setW(null, true); });
    g.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault();
      var w = side.getBoundingClientRect().width + (e.key === 'ArrowRight' ? 20 : -20); setW(w, true);
    });
  }

  // ------------------------------------------------------------------ nút giao diện Sáng / Tối
  var ICON = {
    light: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    dark: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    auto: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>'
  };
  var LABEL = { light: 'Sáng', dark: 'Tối', auto: 'Theo hệ thống' };
  var T = window.GokuTheme;
  function btnHtml() { var p = T ? T.pref() : 'light'; return ICON[T && T.mode() === 'dark' && p !== 'auto' ? 'dark' : p]; }
  function closeMenu() { var m = document.getElementById('g514-tm'); if (m) m.remove(); document.removeEventListener('pointerdown', outside, true); }
  function outside(e) { if (!e.target.closest('#g514-tm,.g514-tbtn')) closeMenu(); }
  function openMenu(btn) {
    if (document.getElementById('g514-tm')) return closeMenu();
    var r = btn.getBoundingClientRect(), p = T.pref(), m = document.createElement('div'); m.id = 'g514-tm'; m.className = 'g514-tm'; m.setAttribute('role', 'menu');
    m.innerHTML = '<div class="g514-tm-h">Giao diện</div>' + ['light', 'dark', 'auto'].map(function (k) { return '<button role="menuitemradio" aria-checked="' + (p === k) + '" data-v="' + k + '" class="' + (p === k ? 'on' : '') + '">' + ICON[k] + '<span>' + LABEL[k] + '</span>' + (p === k ? '<b>✓</b>' : '') + '</button>'; }).join('');
    m.style.top = Math.round(r.bottom + 8) + 'px'; m.style.right = Math.max(8, Math.round(innerWidth - r.right)) + 'px';
    m.addEventListener('click', function (e) { var b = e.target.closest('button[data-v]'); if (!b) return; T.set(b.getAttribute('data-v')); closeMenu(); paint(); if (typeof notice === 'function') notice('Giao diện: ' + LABEL[b.getAttribute('data-v')]); });
    document.body.appendChild(m); setTimeout(function () { document.addEventListener('pointerdown', outside, true); }, 0);
  }
  function paint() { document.querySelectorAll('.g514-tbtn').forEach(function (b) { b.innerHTML = btnHtml(); b.title = 'Giao diện: ' + LABEL[T.pref()]; }); }
  function themeBtn() {
    if (!T) return;
    var bar = document.querySelector('.topRight'); if (!bar || bar.querySelector('.g514-tbtn')) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'squareicon g514-tbtn'; b.setAttribute('aria-label', 'Đổi giao diện Sáng / Tối');
    b.addEventListener('click', function () { openMenu(b); });
    var bell = bar.querySelector('.squareicon, [class*="bell"], [onclick*="otif"]');
    if (bell) bar.insertBefore(b, bell); else bar.appendChild(b);
    paint();
  }
  window.addEventListener('goku-theme', paint);

  function tick() { try { grip(); themeBtn(); } catch (e) { console.error('[v514]', e); } }
  G.afterRender = G.afterRender || []; G.afterRender.push(tick);
  if (document.readyState !== 'loading') setTimeout(tick, 0); else document.addEventListener('DOMContentLoaded', tick);
  G.v514Shell = { setWidth: function (w) { setW(w, true); }, reset: function () { setW(null, true); } };
})();
