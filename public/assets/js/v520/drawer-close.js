/* Goku CRM V5.20 · Nút đóng nổi ngoài mép khung chi tiết (Cơ hội, Hợp đồng, Phiếu thu, …)
   - Nút ✕ cố định ở mép ngoài bên trái khung, luôn thấy dù đang cuộn xuống; trên màn hình hẹp nằm góc trên phải.
   - Nút ghim nhỏ (📌) bật / tắt nút nổi bất cứ lúc nào; lựa chọn nhớ theo trình duyệt (localStorage goku.floatClose, mặc định BẬT). */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  var KEY = 'goku.floatClose';
  function isOn() { try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; } }
  function setOn(v) { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) { } }
  function place(bg) {
    var st = bg.querySelector('.g520-closestack'), as = bg.querySelector('aside.drawer'); if (!st || !as) return;
    var r = as.getBoundingClientRect(), w = 44, narrow = r.left < w + 8;
    st.classList.toggle('g520-in', narrow);
    st.style.left = narrow ? 'auto' : Math.round(r.left - w - 6) + 'px';
    st.style.right = narrow ? '10px' : 'auto';
    st.style.top = narrow ? '10px' : '14px';
    st.classList.toggle('g520-off', !isOn());
  }
  function mount(bg) {
    if (bg.querySelector('.g520-closestack')) return place(bg);
    var st = document.createElement('div'); st.className = 'g520-closestack';
    st.innerHTML = '<button type="button" class="g520-x" aria-label="Đóng" title="Đóng (Esc)">✕</button><button type="button" class="g520-pin" aria-label="Bật/tắt nút đóng nổi" title="Bật / tắt nút đóng nổi">📌</button>';
    st.querySelector('.g520-x').onclick = function (e) { e.stopPropagation(); if (typeof window.closeDrawer === 'function') window.closeDrawer(); else bg.remove(); };
    st.querySelector('.g520-pin').onclick = function (e) { e.stopPropagation(); setOn(!isOn()); document.querySelectorAll('.drawerbg').forEach(place); };
    st.onclick = function (e) { e.stopPropagation(); };
    bg.appendChild(st); place(bg);
    if (window.ResizeObserver) { var as = bg.querySelector('aside.drawer'); if (as) new ResizeObserver(function () { place(bg); }).observe(as); }
  }
  function scan() { document.querySelectorAll('.drawerbg').forEach(mount); }
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('resize', function () { document.querySelectorAll('.drawerbg').forEach(place); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && document.querySelector('.drawerbg') && typeof window.closeDrawer === 'function') { var t = e.target; if (!/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) window.closeDrawer(); } });
  scan();
})();
