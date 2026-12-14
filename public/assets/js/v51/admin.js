/* Goku CRM V5.1 · Quản trị
   - Sắp xếp THỨ TỰ MENU TRÁI theo tuỳ chọn của Admin (Trung tâm quản trị → Thứ tự menu):
       kéo-thả (chuột) hoặc nút ↑ / ↓ (cảm ứng); kéo / đẩy được cả giữa 2 nhóm "VẬN HÀNH" và "PHÂN TÍCH & HỆ THỐNG";
       áp dụng cho mọi tài khoản (menu bị ẩn theo quyền vẫn ẩn); nút "Khôi phục mặc định".
   - Cấu hình lưu ở khoá quản trị state.v24.menuOrder = { ops: [khoá trang…], sys: [...], updatedAt, by }
     (v24 thuộc ADMIN_KEYS → chỉ Admin ghi, máy chủ chặn vai trò khác; đồng bộ mọi máy; chạy cả bản offline).
   - Mục menu nhận diện bằng KHOÁ TRANG (goto('…') hoặc nhãn → khoá như LABEL_PAGE / moduleLabels); mục chưa có trong
     cấu hình (phân hệ mới thêm sau) giữ vị trí mặc định ở cuối nhóm của nó. */
(function () {
  'use strict';
  var G = window.GOKU;
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var GROUPS = [['ops', 'Vận hành'], ['sys', 'Phân tích & hệ thống']];
  var HEAD = { 'VẬN HÀNH': 'ops', 'PHÂN TÍCH & HỆ THỐNG': 'sys' };
  // nhãn menu → khoá trang (các nút do module chèn bằng JS không có thuộc tính onclick)
  var LABEL_KEY = { 'Tổng quan': 'dashboard', 'Trò chuyện': 'chat', 'Khách hàng': 'customers', 'Người liên hệ': 'contacts', 'Lead Marketing': 'leads', 'Lead': 'leads', 'Zalo OA': 'zalo', 'Cơ hội': 'deals', 'AI Báo giá': 'aiQuotes', 'Dự án': 'projects', 'Hợp đồng': 'contracts', 'Phiếu thu': 'receipts', 'Việc cần làm': 'tasks', 'Công việc': 'tasks', 'Lịch công ty': 'calendar', 'Thông báo': 'notifications', 'Phòng Marketing': 'marketing', 'Marketing': 'marketing', 'Email Lark': 'mail', 'Báo cáo': 'reports', 'Trung tâm quản trị': 'adminCenter', 'Quản trị': 'adminCenter', 'Cấu hình': 'settings', 'Bảng tin dự án': 'projectNews', 'AI Tìm khách hàng': 'projectNews', 'Email Marketing': 'emailMkt' };
  var KEY_OK = /^[A-Za-z0-9_:#\- À-ỹ&]{1,80}$/;

  function navLabel(b) {
    var spans = b.querySelectorAll('span');
    for (var i = 0; i < spans.length; i++) {
      var s = spans[i];
      if (/navicon|navBadge|v24-new|c49-navbadge/.test(s.className || '') || s.closest('.navicon')) continue;
      var t = s.textContent.replace(/V\d[\d.]*/g, '').replace(/\d+\+?/g, '').trim();
      if (t) return t;
    }
    return (b.title || b.textContent).replace(/V\d[\d.]*/g, '').replace(/\d+\+?/g, '').replace(/^[^A-Za-zÀ-ỹ]+/, '').trim();
  }
  function navKey(b) {
    var m = /goto\(\s*['"]([A-Za-z0-9_]+)['"]\s*\)/.exec(b.getAttribute('onclick') || '');
    if (m) return m[1];
    var t = navLabel(b);
    return LABEL_KEY[t] || (t ? 'lbl:' + t.slice(0, 60) : '');
  }
  G.menuKeyOf = navKey;

  function cfg() {
    var o = typeof state !== 'undefined' && state.v24 && state.v24.menuOrder;
    if (!o || typeof o !== 'object' || !Array.isArray(o.ops) || !Array.isArray(o.sys)) return null;
    return o;
  }
  // Đọc menu trái hiện tại (thứ tự mặc định do các module vẽ) → [{key, label, group, el, hidden}]
  function readSide() {
    var side = document.querySelector('.side'); if (!side) return null;
    var box = side.querySelector('.g34-side-scroll') || side;
    var heads = {}, items = [], group = 'ops', seen = {};
    Array.prototype.forEach.call(box.children, function (el) {
      if (el.tagName === 'SMALL' && HEAD[el.textContent.trim().toUpperCase()]) { group = HEAD[el.textContent.trim().toUpperCase()]; heads[group] = el; return; }
      if (!el.classList || !el.classList.contains('nav')) return;
      var k = navKey(el); if (!k) return;
      if (seen[k]) { seen[k]++; k = k + '#' + seen[k]; } else seen[k] = 1;
      items.push({ key: k, label: navLabel(el), group: group, el: el, hidden: el.style.display === 'none' });
    });
    return { box: box, heads: heads, items: items };
  }
  var defGroup = function (k) { var d = (G.menuDefault || []).find(function (x) { return x.key === k; }); return d ? d.group : null; };
  // Ghép cấu hình với menu thực tế: mục có trong cấu hình theo thứ tự cấu hình; mục mới giữ vị trí mặc định (cuối nhóm)
  function merged(conf, items) {
    var byKey = {}, placed = {}, out = { ops: [], sys: [] };
    items.forEach(function (it) { byKey[it.key] = it; });
    GROUPS.forEach(function (g) {
      ((conf && conf[g[0]]) || []).forEach(function (k) { if (byKey[k] && !placed[k]) { placed[k] = 1; out[g[0]].push(byKey[k]); } });
    });
    items.forEach(function (it) { if (!placed[it.key]) { placed[it.key] = 1; out[(defGroup(it.key) || it.group) === 'sys' ? 'sys' : 'ops'].push(it); } });
    return out;
  }

  var applying = false, mo = null, observed = null, queued = false;
  function apply() {
    if (applying) return;
    var s = readSide(); if (!s) return;
    // Menu vừa vẽ lại (chưa sắp) = thứ tự mặc định → ghi lại cho màn cấu hình; mục chèn muộn được bổ sung vào danh sách
    if (!s.box.dataset.v51Ordered) G.menuDefault = s.items.map(function (it) { return { key: it.key, label: it.label, group: it.group }; });
    else s.items.forEach(function (it) { if (!defGroup(it.key)) (G.menuDefault = G.menuDefault || []).push({ key: it.key, label: it.label, group: it.group }); });
    observe(s.box);
    var conf = cfg();
    if (!conf || !s.heads.ops) return;
    var m = merged(conf, s.items);
    var want = s.heads.sys ? [s.heads.ops].concat(m.ops.map(function (x) { return x.el; }), [s.heads.sys], m.sys.map(function (x) { return x.el; }))
      : [s.heads.ops].concat(m.ops.concat(m.sys).map(function (x) { return x.el; }));
    s.box.dataset.v51Ordered = '1';
    var cur = Array.prototype.filter.call(s.box.children, function (el) { return want.indexOf(el) >= 0; });
    if (cur.length === want.length && cur.every(function (el, i) { return el === want[i]; })) return; // đã đúng thứ tự
    applying = true;
    try {
      var kids = Array.prototype.slice.call(s.box.children), last = -1;
      kids.forEach(function (el, i) { if (want.indexOf(el) >= 0) last = i; });
      var ref = kids[last + 1] || null, frag = document.createDocumentFragment();
      want.forEach(function (el) { frag.appendChild(el); });
      s.box.insertBefore(frag, ref);
    } finally { applying = false; }
  }
  // Một số module chèn nút menu sau khi vẽ (vd Trò chuyện tải xong) → sắp lại khi menu thay đổi
  function observe(box) {
    if (!window.MutationObserver || box === observed) return;
    if (mo) mo.disconnect(); observed = box;
    mo = new MutationObserver(function () {
      if (applying || queued || !cfg()) return; queued = true;
      (window.requestAnimationFrame || setTimeout)(function () { queued = false; try { apply(); } catch (e) {} });
    });
    mo.observe(box, { childList: true });
  }
  window.v51ApplyMenuOrder = function () { try { apply(); } catch (e) { console.error('[V5.1 menu]', e); } };
  G.menuDefaultFor = function () { return G.menuDefault || []; };

  // ================= Màn cấu hình (Trung tâm quản trị → Thứ tự menu) =================
  var V = { draft: null, dirty: false, drag: null };
  var isAdmin = function () { return G.mode === 'server' ? !!(G.user && G.user.role === 'admin') : (state.v2Role || 'admin') === 'admin'; };
  function freshDraft() {
    var defs = G.menuDefaultFor(), conf = cfg(), byKey = {}, out = { ops: [], sys: [] }, placed = {};
    defs.forEach(function (d) { byKey[d.key] = d; });
    GROUPS.forEach(function (g) { ((conf && conf[g[0]]) || []).forEach(function (k) { if (byKey[k] && !placed[k]) { placed[k] = 1; out[g[0]].push(k); } }); });
    defs.forEach(function (d) { if (!placed[d.key]) { placed[d.key] = 1; out[d.group === 'sys' ? 'sys' : 'ops'].push(d.key); } });
    V.draft = out; V.dirty = false; V.labels = byKey; V.stamp = JSON.stringify(conf || null);
  }
  function label(k) { var d = V.labels[k]; return d ? d.label : k.replace(/^lbl:/, ''); }
  function defaultGroup(k) { var d = V.labels[k]; return d ? d.group : 'ops'; }
  function row(g, k, i, n, total) {
    var moved = defaultGroup(k) !== g;
    return '<li class="v51-mo-item" draggable="true" data-k="' + E(k) + '" data-g="' + g + '">' +
      '<span class="v51-mo-grip" aria-hidden="true">⠿</span><span class="v51-mo-num">' + (n + 1) + '</span>' +
      '<span class="v51-mo-name">' + E(label(k)) + (moved ? ' <small class="v51-mo-tag">đã chuyển nhóm</small>' : '') + '</span>' +
      '<span class="v51-mo-btns"><button type="button" class="ghost" data-act="up" title="Đưa lên" aria-label="Đưa ' + E(label(k)) + ' lên"' + (g === 'ops' && i === 0 ? ' disabled' : '') + '>↑</button>' +
      '<button type="button" class="ghost" data-act="down" title="Đưa xuống" aria-label="Đưa ' + E(label(k)) + ' xuống"' + (g === 'sys' && i === total - 1 ? ' disabled' : '') + '>↓</button></span></li>';
  }
  function editorInner() {
    var d = V.draft, n = 0;
    var lists = GROUPS.map(function (g) {
      var arr = d[g[0]];
      return '<div class="v51-mo-group"><div class="v51-mo-gh">' + E(g[1]) + ' <span>' + arr.length + ' mục</span></div><ol class="v51-mo-list" data-g="' + g[0] + '">' +
        (arr.length ? arr.map(function (k, i) { return row(g[0], k, i, n++, arr.length); }).join('') : '<li class="v51-mo-empty" data-g="' + g[0] + '">Kéo mục vào đây</li>') + '</ol></div>';
    }).join('');
    var prev = GROUPS.map(function (g) { return '<small>' + E(g[1].toUpperCase()) + '</small>' + d[g[0]].map(function (k) { return '<div class="v51-mo-pv">' + E(label(k)) + '</div>'; }).join(''); }).join('');
    var conf = cfg();
    return '<div class="v51-mo-bar"><span class="v51-mo-state">' + (V.dirty ? '● Có thay đổi chưa lưu' : conf ? 'Đang dùng thứ tự tuỳ chỉnh' + (conf.by ? ' · ' + E(conf.by) : '') + (conf.updatedAt ? ' · ' + E(new Date(conf.updatedAt).toLocaleString('vi-VN')) : '') : 'Đang dùng thứ tự mặc định') + '</span>' +
      '<span class="v51-mo-actions"><button type="button" class="ghost" data-act="reset"' + (conf || V.dirty ? '' : ' disabled') + '>↺ Khôi phục mặc định</button>' +
      '<button type="button" class="ghost" data-act="cancel"' + (V.dirty ? '' : ' disabled') + '>Huỷ thay đổi</button>' +
      '<button type="button" class="btn" data-act="save"' + (V.dirty ? '' : ' disabled') + '>Lưu thứ tự</button></span></div>' +
      '<div class="v51-mo-wrap"><div class="v51-mo-lists">' + lists + '</div><aside class="v51-mo-preview" aria-label="Xem trước menu"><div class="v51-mo-pvh">Xem trước</div>' + prev + '</aside></div>';
  }
  window.v51MenuOrderPage = function () {
    if (!isAdmin()) return '<div class="v24-help">Chỉ Admin được sắp xếp thứ tự menu.</div>';
    if (!G.menuDefault || !G.menuDefault.length) { setTimeout(function () { if (page === 'adminCenter') render(); }, 60); return '<p class="v24-note">Đang đọc menu…</p>'; }
    if (!V.draft || (!V.dirty && V.stamp !== JSON.stringify(cfg() || null))) freshDraft();
    return '<div class="v24-tooltitle"><div><h3>Thứ tự menu trái</h3><p>Kéo-thả (máy tính) hoặc dùng nút ↑ / ↓ (điện thoại, iPad) để sắp xếp. Có thể đưa mục sang nhóm khác bằng cách kéo vào nhóm đó, hoặc bấm ↑ ở đầu nhóm "Phân tích & hệ thống" / ↓ ở cuối nhóm "Vận hành". Thứ tự áp dụng cho <b>mọi tài khoản</b>; menu nào bị ẩn theo quyền vẫn ẩn.</p></div></div>' +
      '<div class="v51-mo" id="v51-mo">' + editorInner() + '</div>' +
      '<p class="v24-note">Mục chỉ xuất hiện với một số vai trò (hoặc phân hệ thêm sau này) giữ vị trí mặc định ở cuối nhóm của nó. Thanh menu dưới cùng trên điện thoại giữ nguyên.</p>';
  };
  function paint() { var el = document.getElementById('v51-mo'); if (el) el.innerHTML = editorInner(); }
  function where(k) { var g = V.draft.ops.indexOf(k) >= 0 ? 'ops' : 'sys'; return { g: g, i: V.draft[g].indexOf(k) }; }
  function moveTo(k, g, idx) {
    var w = where(k); if (w.i < 0) return;
    V.draft[w.g].splice(w.i, 1);
    if (w.g === g && idx > w.i) idx--;
    V.draft[g].splice(Math.max(0, Math.min(idx, V.draft[g].length)), 0, k);
    V.dirty = true; paint();
    var el = document.querySelector('#v51-mo .v51-mo-item[data-k="' + (window.CSS && CSS.escape ? CSS.escape(k) : k) + '"]');
    if (el) { el.classList.add('v51-mo-flash'); var b = el.querySelector('[data-act="' + V.lastAct + '"]'); if (b && !b.disabled) b.focus(); }
  }
  function step(k, dir) {
    var w = where(k), arr = V.draft[w.g];
    V.lastAct = dir < 0 ? 'up' : 'down';
    if (dir < 0) { if (w.i > 0) moveTo(k, w.g, w.i - 1); else if (w.g === 'sys') moveTo(k, 'ops', V.draft.ops.length); }
    else { if (w.i < arr.length - 1) moveTo(k, w.g, w.i + 2); else if (w.g === 'ops') moveTo(k, 'sys', 0); }
  }
  function saveOrder() {
    if (!isAdmin()) { notice('Chỉ Admin được sắp xếp thứ tự menu'); return; }
    state.v24 = state.v24 || {};
    state.v24.menuOrder = { ops: V.draft.ops.slice(0, 80), sys: V.draft.sys.slice(0, 80), updatedAt: new Date().toISOString(), by: G.me ? G.me() : '' };
    logV24('Sắp xếp lại thứ tự menu trái');
    V.dirty = false; V.draft = null; save(); render(); notice('Đã lưu thứ tự menu – áp dụng cho mọi tài khoản');
  }
  function resetOrder() {
    var go = function () {
      if (state.v24) delete state.v24.menuOrder;
      logV24('Khôi phục thứ tự menu mặc định');
      V.dirty = false; V.draft = null; save(); render(); notice('Đã khôi phục thứ tự menu mặc định');
    };
    if (!cfg()) { V.draft = null; paint(); return; }
    (G.ask ? G.ask('Đưa menu trái của mọi tài khoản về thứ tự mặc định?', { title: 'Khôi phục mặc định', ok: 'Khôi phục' }) : Promise.resolve(confirm('Khôi phục thứ tự menu mặc định?'))).then(function (y) { if (y) go(); });
  }
  function logV24(text) {
    var a = state.v24; if (!a) return; a.logs = Array.isArray(a.logs) ? a.logs : [];
    a.logs.unshift({ id: Date.now() + Math.random(), at: new Date().toLocaleString('vi-VN'), actor: (G.me ? G.me() : '') + ' · Quản trị hệ thống', dept: 'Toàn hệ thống', text: text });
    a.logs = a.logs.slice(0, 150);
  }
  // Sự kiện (uỷ quyền trên khung #v51-mo – không chèn khoá menu vào onclick)
  function bind() {
    var root = document.getElementById('v51-mo'); if (!root || root.dataset.bound) return; root.dataset.bound = '1';
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-act]'); if (!b || b.disabled) return;
      var act = b.getAttribute('data-act'), it = b.closest('.v51-mo-item'), k = it && it.getAttribute('data-k');
      if (act === 'up' || act === 'down') step(k, act === 'up' ? -1 : 1);
      else if (act === 'save') saveOrder();
      else if (act === 'cancel') { V.draft = null; freshDraft(); paint(); }
      else if (act === 'reset') resetOrder();
    });
    root.addEventListener('dragstart', function (e) {
      var it = e.target.closest && e.target.closest('.v51-mo-item'); if (!it) return;
      V.drag = it.getAttribute('data-k'); it.classList.add('v51-mo-dragging');
      try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', V.drag); } catch (x) {}
    });
    root.addEventListener('dragend', function () { V.drag = null; root.querySelectorAll('.v51-mo-dragging,.v51-mo-over,.v51-mo-over-after').forEach(function (x) { x.classList.remove('v51-mo-dragging', 'v51-mo-over', 'v51-mo-over-after'); }); });
    root.addEventListener('dragover', function (e) {
      if (!V.drag) return; var t = e.target.closest && e.target.closest('.v51-mo-item, .v51-mo-empty, .v51-mo-list'); if (!t) return;
      e.preventDefault();
      root.querySelectorAll('.v51-mo-over,.v51-mo-over-after').forEach(function (x) { x.classList.remove('v51-mo-over', 'v51-mo-over-after'); });
      if (t.classList.contains('v51-mo-item')) { var r = t.getBoundingClientRect(); t.classList.add(e.clientY > r.top + r.height / 2 ? 'v51-mo-over-after' : 'v51-mo-over'); }
      else t.classList.add('v51-mo-over');
    });
    root.addEventListener('drop', function (e) {
      if (!V.drag) return; var t = e.target.closest && e.target.closest('.v51-mo-item, .v51-mo-empty, .v51-mo-list'); if (!t) return;
      e.preventDefault(); var k = V.drag; V.drag = null; V.lastAct = '';
      var g = t.getAttribute('data-g') || 'ops';
      if (t.classList.contains('v51-mo-item')) {
        var tk = t.getAttribute('data-k'); if (tk === k) { paint(); return; }
        var r = t.getBoundingClientRect(), idx = V.draft[g].indexOf(tk) + (e.clientY > r.top + r.height / 2 ? 1 : 0);
        moveTo(k, g, idx);
      } else moveTo(k, g, V.draft[g].length);
    });
  }

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    if (page === 'adminCenter') bind();
    // Ban giám đốc: trang "Tài khoản của tôi" có thêm bảng tài khoản đăng nhập (xem & điều phối phòng / vai trò)
    if (page === 'settings' && G.mode === 'server' && G.user && G.user.role === 'bod' && G.usersPanelHtml) {
      var c = document.querySelector('main .content');
      if (c && !document.getElementById('g51-bod-accounts')) { var d = document.createElement('div'); d.id = 'g51-bod-accounts'; d.innerHTML = G.usersPanelHtml(); c.appendChild(d); }
    }
  });
})();
