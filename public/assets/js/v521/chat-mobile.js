/* Goku CRM V5.21 · Trò chuyện trên điện thoại (modul Trò chuyện)
   - Khung chat bám sát bàn phím như Zalo: khi bàn phím mở, khung chat cao đúng bằng phần màn hình còn thấy (visualViewport), không còn khoảng trống.
   - Ô nhập một hàng: [😊] [ô nhập] [⋯] [gửi]; Đính kèm / Sticker / @ / # / định dạng chữ nằm trong nút "⋯".
   - Hạn chế thanh mũi tên ▲▼ ✓ của iOS: tạm vô hiệu các ô nhập khác khi đang gõ (thanh ✓ là của hệ điều hành, web không tắt hẳn được). */
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.matchMedia) return;
  var mq = window.matchMedia('(max-width:730px)');
  var vv = window.visualViewport;
  function active() { return mq.matches && document.body.classList.contains('c49-on') && document.body.classList.contains('c49-cur'); }
  function sync() {
    var root = document.documentElement;
    if (!active()) { root.style.removeProperty('--c521-h'); root.style.removeProperty('--c521-top'); document.body.classList.remove('c521-kb'); return; }
    var h = vv ? vv.height : window.innerHeight, top = vv ? vv.offsetTop : 0;
    root.style.setProperty('--c521-h', Math.round(h) + 'px'); root.style.setProperty('--c521-top', Math.round(top) + 'px');
    document.body.classList.toggle('c521-kb', vv ? (window.innerHeight - vv.height) > 120 : false);
    if (top > 0 || window.scrollY > 0) window.scrollTo(0, 0);
  }
  function toBottom() { var m = document.getElementById('c49-msgs'); if (m) m.scrollTop = m.scrollHeight; }
  if (vv) { vv.addEventListener('resize', function () { sync(); if (document.body.classList.contains('c521-kb')) toBottom(); }); vv.addEventListener('scroll', sync); }
  window.addEventListener('orientationchange', function () { setTimeout(sync, 300); });
  setInterval(sync, 700); // theo dõi vào / ra phòng chat

  // thanh ▲▼ của iOS chỉ bật khi còn ô nhập khác trong trang → khoá chúng lúc đang gõ trong chat
  var locked = [];
  function lockOthers(ta) {
    unlockOthers();
    document.querySelectorAll('input,select,textarea,[contenteditable="true"]').forEach(function (el) { if (el === ta || el.tabIndex === -1) return; el.setAttribute('data-c521-ti', '1'); el.tabIndex = -1; locked.push(el); });
  }
  function unlockOthers() { locked.forEach(function (el) { if (el.getAttribute('data-c521-ti')) { el.removeAttribute('data-c521-ti'); el.removeAttribute('tabindex'); } }); locked = []; }
  document.addEventListener('focusin', function (e) {
    var t = e.target; if (!mq.matches || !t || !t.matches || !t.matches('.c49-comp textarea')) return;
    lockOthers(t); setTimeout(function () { sync(); toBottom(); }, 60); setTimeout(function () { sync(); toBottom(); }, 350);
  });
  document.addEventListener('focusout', function (e) { var t = e.target; if (t && t.matches && t.matches('.c49-comp textarea')) setTimeout(function () { if (!document.activeElement || !document.activeElement.matches('.c49-comp textarea')) unlockOthers(); }, 100); });

  // ----- ô nhập một hàng với nút "⋯" -----
  function mobileize(comp) {
    if (!comp || comp.getAttribute('data-c521') || !mq.matches) return;
    var ta = comp.querySelector('textarea'), cbar = comp.querySelector('.c49-cbar'); if (!ta || !cbar) return;
    comp.setAttribute('data-c521', '1');
    var by = function (a, v) { return cbar.querySelector('button[data-act="' + a + '"]' + (v ? '[data-v="' + v + '"]' : '')); };
    var emo = by('cemoji'), send = cbar.querySelector('.c49-send'), fmt = comp.querySelector('.c54-fmt');
    var row = document.createElement('div'); row.className = 'c521-row';
    var dots = document.createElement('button'); dots.type = 'button'; dots.className = 'c521-dots'; dots.setAttribute('aria-label', 'Thêm: đính kèm, sticker, nhắc tên, định dạng'); dots.textContent = '⋯';
    dots.addEventListener('click', function (e) { e.preventDefault(); comp.classList.toggle('c521-open'); });
    var ex = document.createElement('div'); ex.className = 'c521-extras';
    ['attach', 'csticker'].forEach(function (a) { var b = by(a); if (b) ex.appendChild(b); });
    [by('ins', '@'), by('ins', '#')].forEach(function (b) { if (b) ex.appendChild(b); });
    if (fmt) ex.appendChild(fmt);
    var also = cbar.querySelector('.c49-also'); if (also) ex.appendChild(also);
    if (emo) row.appendChild(emo); row.appendChild(ta); row.appendChild(dots); if (send) row.appendChild(send);
    cbar.remove(); comp.appendChild(ex); comp.appendChild(row);
    // không đóng bàn phím khi bấm nút (giữ focus ở ô nhập)
    comp.addEventListener('pointerdown', function (e) { var b = e.target.closest && e.target.closest('button'); if (b && b.closest('.c521-row') && !b.classList.contains('c521-dots')) { if (document.activeElement === ta) e.preventDefault(); } });
  }
  function scan() { document.querySelectorAll('.c49-comp:not([data-c521])').forEach(mobileize); }
  new MutationObserver(function () { if (mq.matches) scan(); }).observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();
