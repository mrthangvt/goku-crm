/* Goku CRM V5.22 · Cơ hội – NGÀY CHỐT bắt buộc
   - Chuyển cơ hội sang "Chốt" (hoặc "Hoàn thành" khi chưa có ngày chốt) → bắt buộc chọn Ngày chốt trong hộp thoại,
     không còn ghi tự động theo giờ bấm nút. Ngày chốt là căn cứ lọc theo tháng / báo cáo doanh số.
   - Khung chi tiết cơ hội đã Chốt / Hoàn thành có ô "Ngày chốt" sửa được (bổ sung cho cơ hội cũ còn thiếu / ghi tự động).
   - Danh sách: lọc tháng theo Ngày tạo HOẶC Ngày chốt, cột "Ngày chốt", mục "Chốt nhưng thiếu ngày chốt" để rà soát.
   Phần thuần (closeDay, needsCloseDate, monthKeyBy, closeIso) kiểm thử ở test/deals-v522.test.js. */
(function (root) {
  'use strict';
  var WON = ['Chốt', 'Hoàn thành'];
  var isDay = function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s + 'T00:00:00Z')); };
  /** Ngày chốt (YYYY-MM-DD, giờ Việt Nam) của cơ hội; '' nếu chưa có */
  function closeDay(d) {
    var v = String((d && d.closedAt) || '').trim(); if (!v) return '';
    if (isDay(v)) return v;
    if (/^\d{4}-\d{2}-\d{2}T00:00(:00(\.0+)?)?(Z|\+07:00)$/.test(v) && isDay(v.slice(0, 10))) return v.slice(0, 10); // ngày người dùng chọn / nhập từ Lark
    var t = Date.parse(v); if (isNaN(t)) return '';
    return new Date(t + 7 * 3600e3).toISOString().slice(0, 10); // dấu thời gian → ngày theo giờ Việt Nam
  }
  /** Ngày chọn trong hộp thoại → giá trị lưu ở closedAt (giữ đúng ngày ở mọi chỗ đọc: slice(0,10) hoặc +7 giờ) */
  function closeIso(day) { return isDay(day) ? day + 'T00:00:00.000Z' : ''; }
  var isWon = function (d) { return !!d && WON.indexOf(d.status) >= 0; };
  /** Cơ hội đã chốt nhưng chưa có ngày chốt, hoặc ngày chốt do hệ thống tự ghi (cần người dùng xác nhận) */
  function needsCloseDate(d) { return isWon(d) && (!closeDay(d) || d.closedAtAuto === true); }
  /** Khoá tháng YYYY-MM theo căn cứ 'created' (ngày tạo) hoặc 'closed' (ngày chốt – chỉ cơ hội đã chốt) */
  function monthKeyBy(d, basis) {
    if (basis === 'closed') { if (!isWon(d)) return ''; var c = closeDay(d); return c ? c.slice(0, 7) : ''; }
    var s = String((d && (d.created || d.createdAt)) || '').slice(0, 7); return /^\d{4}-\d{2}$/.test(s) ? s : '';
  }
  var api = { WON: WON, closeDay: closeDay, closeIso: closeIso, needsCloseDate: needsCloseDate, monthKeyBy: monthKeyBy, isDay: isDay };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  if (typeof window === 'undefined' || !root.GOKU) return;
  var W = root, G = root.GOKU; G.dealClose = api;
  var esc = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var today = function () { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); };
  var fmt = function (s) { return isDay(s) ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : ''; };
  var dealOf = function (id) { return (state.deals || []).find(function (x) { return String(x.id) === String(id); }); };

  /** Hộp thoại chọn ngày chốt → Promise<'YYYY-MM-DD' | null> */
  function askCloseDate(d, target) {
    return new Promise(function (resolve) {
      if (!G.modal) { var v = W.prompt('Ngày chốt (dd/mm/yyyy) – bắt buộc khi chuyển sang ' + target + ':', fmt(closeDay(d)) || fmt(today())); if (v === null) return resolve(null); var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v.trim()); var day = m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : ''; return resolve(isDay(day) ? day : null); }
      var cur = closeDay(d);
      var bg = G.modal('<h2>Ngày chốt cơ hội</h2><p class="g32-muted">Chuyển <b>' + esc(d.quote ? d.quote + ' · ' : '') + esc(d.name || '') + '</b> sang <b>' + esc(target) + '</b>. Ngày chốt là căn cứ lọc theo tháng và tính doanh số, bắt buộc nhập.</p>' +
        '<label class="g32-label">Ngày chốt<input class="field" id="g522-close" type="date" max="' + today() + '" value="' + esc(d.closedAtAuto ? '' : cur) + '" required></label>' +
        (d.closedAtAuto && cur ? '<p class="g32-muted">Hệ thống đang ghi tạm ' + esc(fmt(cur)) + ' (ngày bấm chuyển trạng thái). Chọn đúng ngày khách chốt.</p>' : '') +
        '<p class="g32-red" id="g522-close-err" style="min-height:18px;margin:6px 0 0"></p>' +
        '<div class="g32-actions"><button class="ghost" id="g522-close-no">Huỷ</button><button class="btn" id="g522-close-ok">Xác nhận ' + esc(target) + '</button></div>');
      var inp = bg.querySelector('#g522-close'), err = bg.querySelector('#g522-close-err');
      var done = function (v) { if (G.closeModal) G.closeModal(); resolve(v); };
      bg.querySelector('#g522-close-no').onclick = function () { done(null); };
      bg.querySelector('#g522-close-ok').onclick = function () {
        var v = inp.value;
        if (!isDay(v)) { err.textContent = 'Chọn ngày chốt để tiếp tục.'; inp.focus(); return; }
        if (v > today()) { err.textContent = 'Ngày chốt không được sau hôm nay.'; inp.focus(); return; }
        done(v);
      };
      inp.onkeydown = function (e) { if (e.key === 'Enter') bg.querySelector('#g522-close-ok').click(); };
      bg.addEventListener('mousedown', function (e) { if (e.target === bg) resolve(null); });
    });
  }
  G.askCloseDate = askCloseDate;
  try {
    var st = document.createElement('style'); st.id = 'g522-deals-css';
    st.textContent = '.g522-close{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap;margin:14px 0 4px;padding:10px 12px;border:1px solid #d9e2f1;border-radius:12px;background:#f8fafd}' +
      '.g522-close label{display:flex;flex-direction:column;gap:4px;font-weight:600;font-size:13px}.g522-close input{min-width:170px}.g522-close small{color:#64748b;font-size:12px;padding-bottom:8px}' +
      '.g522-close.warn{border-color:#f59e0b;background:#fffbeb}.g522-close.warn b{color:#b45309}.g522-miss,.g522-auto{color:#b45309;font-weight:600;white-space:nowrap}';
    (document.head || document.documentElement).appendChild(st);
  } catch (e) {}

  // ---- Chuyển trạng thái: bắt buộc ngày chốt ----
  function wrapTransition() {
    var base = W.v19Transition; if (typeof base !== 'function' || base.__g522) return;
    var wrapped = function (id, next) {
      var d = dealOf(id), self = this, args = arguments;
      if (!d || d.status === next || !(next === 'Chốt' || (next === 'Hoàn thành' && needsCloseDate(d)))) return base.apply(self, args);
      // kiểm tra điều kiện khác trước để không hỏi ngày rồi mới báo thiếu
      var probs = typeof W.dealRequirements === 'function' && ['Brief', 'Báo giá', 'Chờ chốt'].indexOf(d.status) >= 0 ? W.dealRequirements(d, next) : [];
      if (probs && probs.length) return base.apply(self, args);
      askCloseDate(d, next).then(function (day) {
        if (!day) { if (typeof notice === 'function') notice('Chưa chuyển trạng thái: cần nhập Ngày chốt.'); return; }
        var before = { at: d.closedAt, auto: d.closedAtAuto, status: d.status };
        d.closedAt = closeIso(day); delete d.closedAtAuto;
        base.apply(self, args);
        var d2 = dealOf(id) || d;
        if (d2.status === before.status) { // không chuyển được (thiếu điều kiện / huỷ nhập lý do) → trả lại ngày cũ
          if (before.at === undefined) delete d2.closedAt; else d2.closedAt = before.at;
          if (before.auto) d2.closedAtAuto = true;
        } else { d2.history = d2.history || []; d2.history.push({ at: new Date().toLocaleString('vi-VN'), text: 'Ngày chốt: ' + fmt(day) }); try { save(); } catch (e) {} }
      });
    };
    wrapped.__g522 = true;
    W.v19Transition = wrapped;
  }
  wrapTransition();

  // ---- Khung chi tiết: ô Ngày chốt sửa được ----
  function canEditDeal() { var r = (G.user && G.user.role) || state.v2Role || 'admin'; return ['production', 'production_lead', 'hr', 'mkt_staff'].indexOf(r) < 0; }
  function addCloseBox(h, id) {
    var d = dealOf(id);
    if (!d || !isWon(d) || typeof h !== 'string' || h.indexOf('id="g522-dclose"') >= 0) return h;
    var cur = closeDay(d), warn = needsCloseDate(d);
    var box = '<div class="g522-close' + (warn ? ' warn' : '') + '"><label><span>Ngày chốt' + (warn ? ' <b>⚠ cần ' + (cur ? 'xác nhận' : 'bổ sung') + '</b>' : '') + '</span>' +
      '<input type="date" class="field" id="g522-dclose" max="' + today() + '" value="' + esc(cur) + '"' + (canEditDeal() ? '' : ' disabled') + ' onchange="g522SetClose(' + JSON.stringify(String(d.id)).replace(/"/g, '&quot;') + ',this.value)"></label>' +
      '<small>' + (d.closedAtAuto ? 'Hệ thống ghi tạm theo ngày đổi trạng thái – chọn đúng ngày khách chốt.' : 'Căn cứ lọc theo tháng & tính doanh số.') + '</small></div>';
    var at = h.indexOf('<h3 class="detailTitle">Thông tin cơ hội</h3>');
    return at >= 0 ? h.slice(0, at) + box + h.slice(at) : h.replace('</aside>', box + '</aside>');
  }
  // khung chi tiết cơ hội do drawDrawer() vẽ (bản V2.2 gọi thẳng v22QuoteDrawer) → chèn ô Ngày chốt vào kết quả
  if (typeof W.drawDrawer === 'function') {
    var baseDrawer = W.drawDrawer;
    W.drawDrawer = function () { var h = baseDrawer.apply(this, arguments); try { return drawer && drawer.type === 'deal' ? addCloseBox(h, drawer.id) : h; } catch (e) { return h; } };
    try { drawDrawer = W.drawDrawer; } catch (e) {}
  }
  W.g522SetClose = function (id, v) {
    var d = dealOf(id); if (!d) return;
    if (!isDay(v)) { if (typeof notice === 'function') notice('Ngày chốt không được để trống với cơ hội đã chốt.'); try { render(); } catch (e) {} return; }
    if (v > today()) { if (typeof notice === 'function') notice('Ngày chốt không được sau hôm nay.'); try { render(); } catch (e) {} return; }
    d.closedAt = closeIso(v); delete d.closedAtAuto;
    d.history = d.history || []; d.history.push({ at: new Date().toLocaleString('vi-VN'), text: 'Sửa ngày chốt: ' + fmt(v) });
    try { save(); } catch (e) {} try { render(); } catch (e) {}
    if (typeof notice === 'function') notice('Đã lưu ngày chốt ' + fmt(v));
  };
})(typeof window !== 'undefined' ? window : globalThis);
