/* Goku CRM V5.22 · Gõ tiếng Việt ổn định & ứng dụng nhẹ hơn khi không dùng (lõi)
   1) Bộ gõ có khung soạn (Telex / VNI của macOS, iOS, Windows IME…): trong lúc đang soạn một từ (compositionstart → compositionend)
      KHÔNG chạy các xử lý oninput của CRM (vẽ lại trang, định dạng số tiền…) – chạy một lần khi soạn xong. Trước đây trang vẽ lại
      giữa chừng làm mất khung soạn → chữ nhảy, lặp, loạn ("nhảy chữ, loạn chữ").
   2) Lệnh render() gọi NGAY TRONG sự kiện gõ phím (ô tìm kiếm lọc danh sách…) được gộp lại, chạy sau khi ngừng gõ ~250 ms và giữ nguyên
      ô đang gõ + vị trí con trỏ (bộ gõ kiểu EVKey / OpenKey gửi xoá + gõ lại rất nhanh, vẽ lại giữa chừng làm loạn chữ).
   3) Khi cửa sổ CRM không được dùng (chuyển sang trình duyệt / ứng dụng khác, thu nhỏ): tạm dừng hoạt ảnh trang trí lặp vô hạn
      (robot trợ lý…) và cho các bộ hẹn giờ nền biết để giãn nhịp (GOKU.appIdle) → máy Mac không bị đơ khi chuyển cửa sổ.
   Phần thuần (shouldDefer, caretAfterFormat) kiểm thử ở test/input-guard-v522.test.js. */
(function (root) {
  'use strict';
  var TEXT = /^(text|search|email|url|tel|password|number|)$/i;
  /** Ô nhập chữ (input chữ / textarea, không phải ô chọn ngày, checkbox…) */
  function isTextField(el) {
    if (!el || !el.tagName) return false;
    if (el.tagName === 'TEXTAREA') return true;
    return el.tagName === 'INPUT' && TEXT.test(String(el.getAttribute ? (el.getAttribute('type') || '') : (el.type || '')));
  }
  /** Có hoãn render() đang được gọi trong sự kiện gõ của ô `target` không */
  function shouldDefer(target, composing) { return !!target && (composing || isTextField(target)); }
  /** Vị trí con trỏ sau khi định dạng lại số (1.234.567): giữ nguyên số chữ số đứng trước con trỏ */
  function caretAfterFormat(oldValue, oldCaret, newValue) {
    var digitsBefore = String(oldValue || '').slice(0, Math.max(0, oldCaret | 0)).replace(/\D/g, '').length;
    if (!digitsBefore) return 0;
    var seen = 0, s = String(newValue || '');
    for (var i = 0; i < s.length; i++) { if (/\d/.test(s.charAt(i))) { seen++; if (seen === digitsBefore) return i + 1; } }
    return s.length;
  }
  var API = { isTextField: isTextField, shouldDefer: shouldDefer, caretAfterFormat: caretAfterFormat };
  if (typeof module === 'object' && module && module.exports) { module.exports = API; return; }
  if (typeof document === 'undefined') return;
  var G = root.GOKU || (root.GOKU = {});
  G.inputGuard = API;

  // ---------------------------------------------------------------- 1) khung soạn của bộ gõ
  var composing = null, replayTimer = 0, sawInputAfterEnd = false;
  document.addEventListener('compositionstart', function (e) { composing = e.target; clearTimeout(replayTimer); }, true);
  document.addEventListener('compositionend', function (e) {
    var t = e.target; composing = null; sawInputAfterEnd = false;
    clearTimeout(replayTimer);
    // Chrome: sự kiện input cuối cùng đến TRƯỚC compositionend (đã bị chặn) → phát lại 1 lần. Safari: input đến SAU → không cần phát lại.
    replayTimer = setTimeout(function () { if (!sawInputAfterEnd && t && t.isConnected !== false) { try { t.dispatchEvent(new Event('input', { bubbles: true })); } catch (er) {} } }, 0);
  }, true);
  root.addEventListener('input', function (e) {
    if (e.isComposing || (composing && e.target === composing)) { if (isTextField(e.target)) e.stopImmediatePropagation(); return; }
    sawInputAfterEnd = true;
  }, true);

  // ---------------------------------------------------------------- 2) gộp render() khi đang gõ
  var typing = null, typingClear = 0;
  root.addEventListener('input', function (e) { if (!isTextField(e.target)) return; typing = e.target; clearTimeout(typingClear); typingClear = setTimeout(function () { typing = null; }, 0); }, true);
  root.addEventListener('input', function () { typing = null; }, false);
  function snapshot(el) {
    if (!el) return null;
    var s = { id: el.id || '', name: el.getAttribute('name') || '', oninput: el.getAttribute('oninput') || '', ph: el.getAttribute('placeholder') || '', tag: el.tagName, value: el.value, a: null, b: null };
    try { s.a = el.selectionStart; s.b = el.selectionEnd; } catch (er) {}
    return s;
  }
  function findAgain(s) {
    if (!s) return null;
    if (s.id) { var byId = document.getElementById(s.id); if (byId) return byId; }
    var all = document.querySelectorAll(s.tag === 'TEXTAREA' ? 'textarea' : 'input');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if ((el.getAttribute('oninput') || '') === s.oninput && (el.getAttribute('name') || '') === s.name && (el.getAttribute('placeholder') || '') === s.ph && (s.oninput || s.name || s.ph)) return el;
    }
    return null;
  }
  var pending = 0, pendingCtx = null;
  function install() {
    var real = root.render;
    if (typeof real !== 'function' || real.__g522) return false;
    var wrapped = function () {
      var t = typing || composing;
      if (shouldDefer(t, !!composing)) {
        pendingCtx = { self: this, args: arguments };
        clearTimeout(pending);
        pending = setTimeout(flush, 250);
        return;
      }
      return real.apply(this, arguments);
    };
    function flush() {
      pending = 0;
      if (composing) { pending = setTimeout(flush, 250); return; } // đang soạn chữ → chờ soạn xong
      var ctx = pendingCtx; pendingCtx = null;
      var a = document.activeElement, keep = isTextField(a) ? snapshot(a) : null;
      try { real.apply(ctx && ctx.self, ctx ? ctx.args : []); } catch (er) { console.error(er); }
      if (!keep) return;
      var n = findAgain(keep);
      if (!n || n === document.activeElement) return;
      try { if (n.value !== keep.value && typeof keep.value === 'string' && n.value === '') n.value = keep.value; n.focus(); if (keep.a != null) n.setSelectionRange(keep.a, keep.b == null ? keep.a : keep.b); } catch (er) {}
    }
    wrapped.__g522 = true; wrapped.__real = real;
    root.render = wrapped;
    return true;
  }
  // render() được nhiều modul ghi đè lần lượt → bọc sau khi mọi tệp đã nạp (và bọc lại nếu modul nạp muộn thay mới)
  install();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install); else setTimeout(install, 0);
  root.addEventListener('load', install);

  // ---------------------------------------------------------------- 3) nghỉ khi cửa sổ không được dùng
  var css = document.createElement('style');
  css.id = 'g522-idle-css';
  css.textContent = 'body.g522-idle *,body.g522-idle *::before,body.g522-idle *::after{animation-play-state:paused!important}' +
    '@media (prefers-reduced-motion:reduce){.v55-bot,.v55-bot *,.v48-bot,.v48-bot *{animation:none!important}}';
  (document.head || document.documentElement).appendChild(css);
  function idle() { try { return document.hidden || !document.hasFocus(); } catch (er) { return !!document.hidden; } }
  function mark() { if (document.body) document.body.classList.toggle('g522-idle', idle()); }
  root.addEventListener('blur', function () { setTimeout(mark, 0); });
  root.addEventListener('focus', mark);
  document.addEventListener('visibilitychange', mark);
  G.appIdle = idle;
})(typeof window !== 'undefined' ? window : globalThis);
