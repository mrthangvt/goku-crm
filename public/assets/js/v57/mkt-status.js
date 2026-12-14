/* Goku CRM V5.7 · Phòng Marketing – chip trạng thái kế hoạch bấm được
   - Ô "Trạng thái" trong bảng Kế hoạch tổng thể (hạng mục) và Kế hoạch chi tiết (có file) là chip → menu chọn trạng thái:
     Chờ duyệt → Đã duyệt → Đang chạy → Hoàn thành (luồng chính) + Nháp / Cần sửa / Từ chối. Chuyển xuôi hoặc NGƯỢC.
   - Lùi trạng thái: hỏi xác nhận nhẹ, ghi chú lý do tuỳ chọn (bắt buộc khi trả về Cần sửa / Từ chối).
   - Sau khi chuyển: thông báo nhỏ "Đã chuyển … – Hoàn tác" trong vài giây.
   - Quy tắc dùng chung với máy chủ: GokuMktPlan.moveRule (v47/mkt-plan.js). Máy chủ kiểm tra lại quyền (checkMktWrite):
     duyệt / huỷ duyệt chỉ người có quyền duyệt; nhân viên phụ trách chuyển xuôi – ngược trong Đã duyệt ⇄ Đang chạy ⇄ Hoàn thành.
   - Bản offline: áp dụng ngay trên dữ liệu trình duyệt với cùng quy tắc. */
(function () {
  'use strict';
  var G = window.GOKU; if (!G) return;
  var server = G.mode === 'server';
  var C = function () { return window.GokuMktPlan; };
  var E = function (s) { return G.esc ? G.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var CLS = { 'Nháp': 'gray', 'Chờ duyệt': 'gold', 'Cần sửa': 'orange', 'Đã duyệt': 'green', 'Đang chạy': 'blue', 'Hoàn thành': 'teal', 'Từ chối': 'red' };
  var MAIN = ['Chờ duyệt', 'Đã duyệt', 'Đang chạy', 'Hoàn thành'], OTHER = ['Nháp', 'Cần sửa', 'Từ chối'];
  var KEY = { detail: 'mktPlans', master: 'mktMasterPlan' };
  var V41 = function () { return G.v41 || {}; };
  var role = function () { return V41().role ? V41().role() : (G.user && G.user.role) || 'admin'; };
  var me = function () { return V41().me ? V41().me() : (G.me ? G.me() : (G.user && G.user.name) || ''); };
  var isMgr = function () { return V41().isMgr ? V41().isMgr() : role() === 'admin'; };
  var isMkt = function () { return role() === 'admin' || /^mkt/.test(role()); };
  var approverOf = function (kind) { return kind === 'master' ? ['admin', 'mkt_lead', 'bod'].indexOf(role()) >= 0 : !!(V41().canApprove && V41().canApprove()); };
  var list = function (kind) { var k = KEY[kind]; return (typeof state !== 'undefined' && Array.isArray(state[k])) ? state[k] : []; };
  var find = function (kind, id) { return list(kind).find(function (x) { return String(x.id) === String(id); }); };
  var nameOf = function (kind, r) { return kind === 'master' ? (r.channel || '') + (r.action ? ': ' + String(r.action).split('\n')[0].slice(0, 60) : '') : (r.name || 'Kế hoạch'); };
  var fmtT = function (s) { try { return new Date(s).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }); } catch (e) { return s || ''; } };

  /** Người đang đăng nhập được chuyển kế hoạch r sang trạng thái `to` không (ước lượng giao diện – máy chủ kiểm tra lại). */
  function check(kind, r, to) {
    var from = r.status || 'Nháp', rule = C().moveRule(from, to);
    if (rule.kind === 'same') return { rule: rule, ok: false, why: 'Trạng thái hiện tại' };
    if (rule.error) return { rule: rule, ok: false, why: rule.error };
    if (kind === 'master' && !isMkt()) return { rule: rule, ok: false, why: 'Chỉ Phòng Marketing' };
    var approver = approverOf(kind), owner = isMgr() || (!!r.owner && low(r.owner) === low(me()));
    if (rule.need === 'approver' && !approver) return { rule: rule, ok: false, why: rule.kind === 'unapprove' ? 'Chỉ người có quyền duyệt được huỷ duyệt' : 'Chỉ người có quyền duyệt' };
    if (rule.need === 'owner' && !(owner || approver)) return { rule: rule, ok: false, why: 'Chỉ người phụ trách hoặc quản lý' };
    if (kind === 'detail' && rule.kind === 'submit' && !(r.files || []).length) return { rule: rule, ok: false, why: 'Cần đính kèm file trước khi gửi duyệt' };
    if (kind === 'master' && rule.kind === 'submit' && (!String(r.channel || '').trim() || !String(r.action || '').trim())) return { rule: rule, ok: false, why: 'Cần Kênh và nội dung Thực hiện' };
    return { rule: rule, ok: true };
  }
  function movable(kind, r) { return MAIN.concat(OTHER).some(function (s) { return check(kind, r, s).ok; }); }

  function chip(kind, r, extraCls) {
    var s = r.status || 'Nháp', can = movable(kind, r);
    var inner = '<i class="ms57-dot"></i>' + E(s) + (can ? '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>' : '');
    if (!can) return '<span class="ms57-chip st-' + (CLS[s] || 'gray') + ' ro' + (extraCls ? ' ' + extraCls : '') + '" title="' + E(s) + '">' + inner + '</span>';
    return '<button type="button" class="ms57-chip st-' + (CLS[s] || 'gray') + (extraCls ? ' ' + extraCls : '') + '" data-ms57="' + E(kind) + '" data-id="' + E(r.id) + '" title="Bấm để đổi trạng thái (xuôi hoặc lùi)" aria-haspopup="menu">' + inner + '</button>';
  }

  // ---------- menu ----------
  var MENU = null, REOPEN = null;
  function reopen(kind, id) {
    if (!REOPEN || REOPEN.kind !== kind || String(REOPEN.id) !== String(id)) return; REOPEN = null;
    try { G.closeModal(); } catch (e) {}
    setTimeout(function () { if (kind === 'detail' && window.v41OpenPlan) window.v41OpenPlan(id); else if (kind === 'master' && window.mpOpen) window.mpOpen(id); }, 30);
  }
  function closeMenu() { if (MENU) { MENU.remove(); MENU = null; document.removeEventListener('keydown', onKey, true); } }
  function onKey(e) { if (e.key === 'Escape') closeMenu(); }
  function openMenu(btn) {
    var kind = btn.getAttribute('data-ms57'), id = btn.getAttribute('data-id'), r = find(kind, id);
    closeMenu(); if (!r) return;
    REOPEN = btn.closest('.ms57-inmodal') ? { kind: kind, id: id } : null;
    var from = r.status || 'Nháp', fi = MAIN.indexOf(from);
    var item = function (s) {
      var c = check(kind, r, s), cur = s === from, back = c.rule && c.rule.back, mi = MAIN.indexOf(s);
      var hint = cur ? 'Hiện tại' : !c.ok ? c.why : back ? '↩ Lùi về' : (fi >= 0 && mi > fi ? 'Tiếp theo' : '');
      return '<button type="button" role="menuitem" class="ms57-opt st-' + (CLS[s] || 'gray') + (cur ? ' cur' : '') + (c.ok ? '' : ' off') + (back ? ' back' : '') + '"' + (c.ok ? ' data-to="' + E(s) + '"' : ' disabled') + ' title="' + E(c.ok ? '' : c.why) + '"><i class="ms57-dot"></i><b>' + E(s) + '</b><small>' + E(hint) + '</small>' + (cur ? '<span class="ms57-tick">✓</span>' : '') + '</button>';
    };
    var steps = MAIN.map(function (s, i) { return '<span class="ms57-step st-' + CLS[s] + (fi >= i ? ' done' : '') + (s === from ? ' now' : '') + '">' + (i + 1) + '</span>'; }).join('<span class="ms57-line"></span>');
    var m = document.createElement('div');
    m.className = 'ms57-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = '<div class="ms57-mh"><b>Đổi trạng thái</b><small>' + E(nameOf(kind, r)) + '</small><div class="ms57-steps">' + steps + '</div></div>' +
      '<div class="ms57-sec">Luồng chính</div>' + MAIN.map(item).join('') + '<div class="ms57-sec">Khác</div>' + OTHER.map(item).join('') +
      '<div class="ms57-foot">Bấm nhầm? Chọn lại trạng thái trước hoặc bấm <b>Hoàn tác</b> ngay sau khi chuyển.</div>';
    document.body.appendChild(m); MENU = m; m.__at = Date.now();
    var b = btn.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    if (vw <= 600) m.classList.add('sheet');
    else {
      var left = Math.min(Math.max(8, b.left), vw - w - 8), top = b.bottom + 6;
      if (top + h > vh - 8) top = Math.max(8, b.top - h - 6);
      m.style.left = left + 'px'; m.style.top = top + 'px';
    }
    m.addEventListener('click', function (e) {
      var o = e.target.closest('[data-to]'); if (!o) return;
      e.stopPropagation(); closeMenu(); choose(kind, id, o.getAttribute('data-to'));
    });
    document.addEventListener('keydown', onKey, true);
    var f = m.querySelector('[data-to]'); if (f) setTimeout(function () { try { f.focus({ preventScroll: true }); } catch (e) {} }, 0);
  }
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-ms57]');
    if (btn) { e.preventDefault(); e.stopPropagation(); if (MENU && MENU.__for === btn) { closeMenu(); return; } openMenu(btn); if (MENU) MENU.__for = btn; return; }
    if (MENU && !MENU.contains(e.target)) closeMenu();
  }, true);
  window.addEventListener('resize', function () { if (MENU && !MENU.classList.contains('sheet')) closeMenu(); });
  document.addEventListener('scroll', function (e) { if (MENU && !MENU.contains(e.target) && Date.now() - (MENU.__at || 0) > 250) closeMenu(); }, true);

  // ---------- chọn trạng thái → xác nhận (khi lùi / cần lý do) → chuyển ----------
  function choose(kind, id, to) {
    var r = find(kind, id); if (!r) return;
    var c = check(kind, r, to), from = r.status || 'Nháp';
    if (!c.ok) { notice(c.why); return; }
    var needNote = !!c.rule.note, back = !!c.rule.back;
    if (!needNote && !back) return run(kind, id, from, to, '', false);
    var title = back ? 'Lùi trạng thái?' : 'Chuyển sang "' + to + '"';
    var h = '<div class="ms57-ask"><div class="between"><h3>' + E(title) + '</h3><button class="ghost" onclick="g32Close&&g32Close()">✕</button></div>' +
      '<p class="ms57-flow">' + roTag(from) + ' <span>→</span> ' + roTag(to) + '</p>' +
      '<p class="g32-muted">' + E(nameOf(kind, r)) + (c.rule.kind === 'unapprove' ? ' · Dấu duyệt cũ vẫn được giữ trong lịch sử trạng thái.' : '') + '</p>' +
      '<label class="g32-label">Lý do / ghi chú' + (needNote ? ' (bắt buộc)' : ' (không bắt buộc)') + '<textarea class="field" id="ms57_note" rows="2" maxlength="300" placeholder="' + (back ? 'vd: Bấm nhầm, chưa chạy thật' : 'Lý do') + '"></textarea></label>' +
      '<p class="g32-err" id="ms57_err"></p><div class="g32-actions"><button class="ghost" onclick="g32Close&&g32Close()">Huỷ</button><button class="btn" id="ms57_ok">' + (back ? '↩ Lùi về ' : 'Chuyển sang ') + E(to) + '</button></div></div>';
    G.modal(h);
    var ok = document.getElementById('ms57_ok'), ta = document.getElementById('ms57_note');
    if (ta) setTimeout(function () { ta.focus(); }, 30);
    if (ok) ok.onclick = function () {
      var note = (ta && ta.value || '').trim();
      if (needNote && !note) { document.getElementById('ms57_err').textContent = 'Cần ghi lý do.'; return; }
      G.closeModal(); run(kind, id, from, to, note, false);
    };
  }

  function roTag(s, sm) { return '<span class="ms57-chip' + (sm ? ' sm' : '') + ' st-' + (CLS[s] || 'gray') + ' ro"><i class="ms57-dot"></i>' + E(s) + '</span>'; }
  function stampLocal(kind, r, from, to, note, undo, rule) {
    var now = new Date().toISOString(), who = me();
    r.statusLog = Array.isArray(r.statusLog) ? r.statusLog : [];
    var e = { at: now, by: who, from: from, to: to }; if (note) e.note = note; if (undo) e.undo = true;
    r.statusLog.push(e);
    r.history = Array.isArray(r.history) ? r.history : [];
    r.history.push({ at: now, by: who, text: (rule.back ? 'Lùi trạng thái: ' : 'Chuyển trạng thái: ') + from + ' → ' + to + (note ? ' · ' + note : '') });
    r.status = to; r.updatedAt = now; r.updatedBy = who;
    if (rule.kind === 'review' || rule.kind === 'unapprove' || rule.kind === 'reconsider') {
      if (to === 'Chờ duyệt') { r.reviewedBy = ''; r.reviewedAt = ''; r.submittedAt = now; } else { r.reviewedBy = who; r.reviewedAt = now; }
      if (rule.kind === 'unapprove') { r.unapprovedBy = who; r.unapprovedAt = now; }
      if (note || to !== 'Đã duyệt') r.reviewNote = note;
    }
    if (rule.kind === 'submit') r.submittedAt = now;
    if (to === 'Đã duyệt' && rule.kind === 'review' && kind === 'master') { r.approvedMonths = C().monthPlan(r); r.approvedCost = r.approvedMonths.reduce(function (a, b) { return a + b; }, 0); }
  }

  function run(kind, id, from, to, note, undo) {
    var r = find(kind, id); if (!r) return;
    var rule = C().moveRule(from, to);
    if (!server) {
      if (rule.error) { notice(rule.error); return; }
      if (kind === 'detail' && rule.kind === 'review' && to === 'Đã duyệt' && !undo && !(r.files || []).length) { notice('Kế hoạch chưa có file – không thể duyệt.'); return; }
      stampLocal(kind, r, from, to, note, undo, rule); save(); render(); reopen(kind, id);
      done(kind, id, from, to, undo, r);
      return;
    }
    G.api('/api/mkt/plan-status', { method: 'POST', body: { kind: kind, id: id, from: from, to: to, note: note, undo: !!undo } }).then(function (res) {
      if (!res.ok) {
        var msg = (res.data && res.data.error) || 'Không đổi được trạng thái';
        notice(msg);
        if (kind === 'detail' && /mở xem/.test(msg) && window.v41OpenPlan) window.v41OpenPlan(id);
        return;
      }
      var arr = list(kind), i = arr.findIndex(function (x) { return String(x.id) === String(id); });
      if (res.data.item && i >= 0) arr[i] = res.data.item;
      render(); reopen(kind, id);
      done(kind, id, from, to, undo, res.data.item || r);
    });
  }

  // ---------- thông báo nhỏ có nút Hoàn tác ----------
  var TT = null;
  function done(kind, id, from, to, undo, r) {
    var old = document.getElementById('ms57-toast'); if (old) old.remove();
    if (TT) { clearTimeout(TT); TT = null; }
    var t = document.createElement('div'); t.id = 'ms57-toast'; t.setAttribute('role', 'status');
    var name = String(nameOf(kind, r || {})).slice(0, 48);
    if (undo) t.innerHTML = '<span>↩ Đã hoàn tác: <b>' + E(name) + '</b> về <b>' + E(to) + '</b></span>';
    else {
      var canUndo = !C().moveRule(to, from).error && check(kind, Object.assign({}, r, { status: to }), from).ok;
      t.innerHTML = '<span>Đã chuyển <b>' + E(name) + '</b>: ' + E(from) + ' → <b>' + E(to) + '</b></span>' + (canUndo ? '<button type="button" id="ms57-undo">Hoàn tác</button>' : '') + '<i class="ms57-bar"></i>';
    }
    document.body.appendChild(t);
    var u = document.getElementById('ms57-undo');
    if (u) u.onclick = function () { t.remove(); if (TT) clearTimeout(TT); run(kind, id, to, from, '', true); };
    TT = setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 300); }, undo ? 2500 : 6000);
  }

  // ---------- lịch sử trạng thái (trong chi tiết kế hoạch / hạng mục) ----------
  function logHtml(r, open) {
    var L = Array.isArray(r && r.statusLog) ? r.statusLog : [];
    var tag = function (s) { return s ? roTag(s, true) : '<span class="ms57-chip sm st-gray ro">Mới</span>'; };
    var body = L.length ? L.slice().reverse().map(function (x) {
      var back = x.from && C().moveRule(x.from, x.to).back;
      return '<li class="' + (back ? 'back' : '') + '">' + tag(x.from) + '<span class="ms57-arr">→</span>' + tag(x.to) +
        '<div><b>' + E(x.by || '') + '</b> · ' + E(fmtT(x.at)) + (x.undo ? ' · <em>hoàn tác</em>' : back ? ' · <em>lùi trạng thái</em>' : '') + (x.note ? '<p>' + E(x.note) + '</p>' : '') + '</div></li>';
    }).join('') : '<li class="empty">Chưa có lần đổi trạng thái nào (ghi từ V5.7).</li>';
    return '<details class="ms57-log"' + (open ? ' open' : '') + '><summary>Lịch sử trạng thái <i>' + L.length + '</i></summary><ul>' + body + '</ul></details>';
  }

  G.mktStatus = { chip: chip, logHtml: logHtml, check: check, run: run, open: openMenu, CLS: CLS };
})();
