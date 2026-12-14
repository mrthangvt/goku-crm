/* Goku CRM V5.1 · Khách hàng (gộp Người liên hệ)
   - Một trang "Khách hàng" duy nhất: mỗi khách hàng có nhiều người liên hệ (họ tên, chức vụ, phòng ban, điện thoại, email,
     ghi chú, liên hệ chính). Menu / trang "Người liên hệ" riêng được bỏ: route `contacts` chuyển về Khách hàng.
   - Dữ liệu giữ nguyên 2 khoá `customers` và `contacts` (máy chủ đã phân quyền theo phạm vi); liên hệ ↔ khách hàng qua
     `contacts[].customerId` (dữ liệu cũ tự ghép theo tên công ty `contacts[].company` ↔ `customers[].name`).
   - Form Cơ hội (tạo / sửa / chuyển từ Lead): Khách hàng và Liên hệ chọn trong hệ thống (ô chọn có tìm kiếm, liên hệ lọc
     theo khách hàng), có nút "+ Tạo khách hàng mới" / "+ Thêm liên hệ" tạo bản ghi thật. Cơ hội lưu thêm
     `customerId`, `contactId` – vẫn giữ `customer` / `contact` là TÊN để các phân hệ khác dùng như cũ.
   - Phân quyền: giao diện chỉ hiện nút thêm / sửa khi tài khoản có quyền ghi; máy chủ vẫn lọc và từ chối ghi ngoài phạm vi. */
(function () {
  'use strict';
  var G = window.GOKU;
  if (!G) return;
  var server = G.mode === 'server', U = G.user || {};
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var low = function (s) { return String(s || '').trim().toLowerCase(); };
  var fold = function (s) { return low(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd'); };
  var digits = function (s) { return String(s || '').replace(/\D/g, ''); };
  var uid = function () { return Date.now() * 1000 + Math.floor(Math.random() * 1000); };
  var sid = function (v) { return String(v == null ? '' : v); };
  var me = function () { return G.me ? G.me() : (U.name || ''); };
  var nowIso = function () { return new Date().toISOString(); };
  // Giá trị đưa vào thuộc tính onclick: chỉ cho phép số / chữ-số an toàn, còn lại bỏ qua
  var Q = function (v) { var s = sid(v); return /^[\w.:-]{1,80}$/.test(s) ? "'" + s + "'" : "''"; };
  var SVGP = {
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    building: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h.01M15 7h.01M9 11h.01M15 11h.01M9 15h.01M15 15h.01M10 21v-3h4v3"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>'
  };
  function icon(n, s) { s = s || 15; return SVGP[n] ? '<svg class="c51-ic" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + SVGP[n] + '</svg>' : ''; }

  // ---------- Quyền ----------
  var level = function (m) { return G.scopeLevel ? G.scopeLevel(m) : 'all'; };
  var readOnly = function (m) { return !!(server && U.role !== 'admin' && G.scope && G.scope.readonly && G.scope.readonly[m]); };
  var canSee = function (m) { return level(m) !== 'none'; };
  var canWrite = function (m) { return canSee(m) && !readOnly(m); };

  // ---------- Dữ liệu ----------
  function lists() {
    if (!Array.isArray(state.customers)) state.customers = [];
    if (!Array.isArray(state.contacts)) state.contacts = [];
  }
  var custById = function (id) { lists(); return id === '' || id == null ? null : state.customers.find(function (x) { return sid(x.id) === sid(id); }) || null; };
  var custByName = function (n) { lists(); var k = low(n); return k ? state.customers.find(function (x) { return low(x.name) === k; }) || null : null; };
  var contById = function (id) { lists(); return id === '' || id == null ? null : state.contacts.find(function (x) { return sid(x.id) === sid(id); }) || null; };
  // Khách hàng của một liên hệ (không sửa dữ liệu – dùng cả cho tài khoản chỉ xem)
  function custOf(c) { if (!c) return null; return (c.customerId !== undefined && c.customerId !== '' && custById(c.customerId)) || (!c.customerId ? custByName(c.company) : null); }
  function contactsOf(k) {
    lists(); if (!k) return [];
    return state.contacts.filter(function (x) { return x.customerId ? sid(x.customerId) === sid(k.id) : (low(x.company) && low(x.company) === low(k.name)); })
      .sort(function (a, b) { return (b.primary ? 1 : 0) - (a.primary ? 1 : 0); });
  }
  function dealsOf(k) { return (state.deals || []).filter(function (d) { return (d.customerId !== undefined && d.customerId !== '' && sid(d.customerId) === sid(k.id)) || (!d.customerId && low(d.customer) && low(d.customer) === low(k.name)); }); }
  var ownerOf = function (c) { return c.owner || c.sales || ''; };
  var mainContact = function (k) { var cs = contactsOf(k); return cs.find(function (x) { return x.primary; }) || cs[0] || null; };
  // Ghép một lần các liên hệ cũ (chỉ có tên công ty) vào khách hàng – chỉ khi được quyền sửa Người liên hệ
  function linkOrphans() {
    lists(); if (!canWrite('contacts')) return false;
    var changed = false;
    state.contacts.forEach(function (c) {
      if (c.customerId) return;
      var k = custByName(c.company);
      if (k) { c.customerId = k.id; changed = true; }
    });
    state.customers.forEach(function (c) { if (!Array.isArray(c.brands)) c.brands = ['Goku']; });
    return changed;
  }
  function people() {
    var lv = level('customers');
    var list = (G.users || []).filter(function (u) { return u.active !== false && /^(sales|sales_director|account_|mkt_)/.test(u.role); });
    if (lv === 'team') list = list.filter(function (u) { return u.id === U.id || (!U.team || u.team === U.team); });
    var names = list.map(function (u) { return u.name; });
    if (!server) names = (state.sales || []).filter(function (s) { return s !== 'Tất cả Sales'; });
    if (me() && names.indexOf(me()) < 0) names.unshift(me());
    return names;
  }
  var canChooseOwner = function () { return level('customers') !== 'own'; };
  function opt(list, sel, empty) {
    return (empty !== undefined ? '<option value="">' + E(empty) + '</option>' : '') + list.map(function (v) {
      var val = Array.isArray(v) ? v[0] : v, lab = Array.isArray(v) ? v[1] : v;
      return '<option value="' + E(val) + '"' + (sid(val) === sid(sel) ? ' selected' : '') + '>' + E(lab) + '</option>';
    }).join('');
  }
  var TYPES = ['Chủ đầu tư', 'Đơn vị phát triển', 'Đơn vị phân phối', 'Tổng thầu / Thiết kế', 'Agency / Đối tác', 'Khác'];
  var REGIONS = ['Miền Bắc', 'Miền Trung', 'Miền Nam', 'Nước ngoài'];
  var initials = function (n) { var p = String(n || '?').trim().split(/\s+/); return ((p.length > 1 ? p[p.length - 2][0] : '') + (p[p.length - 1][0] || '?')).toUpperCase(); };
  var HUES = ['#315be8', '#13a87e', '#d9822b', '#8e44ad', '#2d7ee9', '#c0392b', '#16a085'];
  var hue = function (s) { var h = 0; String(s || '').split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return HUES[h % HUES.length]; };
  var avatar = function (n, cls) { return '<span class="c51-av ' + (cls || '') + '" style="background:' + hue(n) + '">' + E(initials(n)) + '</span>'; };
  var val = function (id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : undefined; };
  var okEmail = function (s) { return !s || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s); };
  var ask = function (msg, cb) { if (G.ask) G.ask(msg, { ok: 'Xoá', danger: true }).then(function (y) { if (y) cb(); }); else if (window.confirm(msg)) cb(); };

  // =====================================================================
  // Ô chọn có tìm kiếm (dùng cho Khách hàng / Liên hệ trong form Cơ hội và form Liên hệ)
  // =====================================================================
  var PICKS = {}, pickSeq = 0, pop = null;
  function regPick(cfg) { var t = 'p' + (++pickSeq); PICKS[t] = cfg; return t; }
  function closePop() { if (pop) { pop.el.remove(); document.removeEventListener('mousedown', pop.outside, true); window.removeEventListener('resize', pop.place); pop = null; } }
  G.v51CloseCustPicker = closePop;
  window.c51Pick = function (tok, btn) {
    var cfg = PICKS[tok]; if (!cfg) return;
    if (pop && pop.tok === tok) { closePop(); return; }
    closePop();
    if (cfg.disabled && cfg.disabled()) { if (cfg.disabledMsg) notice(cfg.disabledMsg); return; }
    var el = document.createElement('div');
    el.className = 'c51-pop'; el.setAttribute('role', 'dialog');
    el.innerHTML = '<div class="c51-pop-head"><span class="c51-pop-title">' + E(cfg.title) + '</span><button type="button" class="c51-pop-x" aria-label="Đóng">✕</button></div>' +
      '<div class="c51-pop-search">' + icon('search', 15) + '<input type="search" autocomplete="off" placeholder="' + E(cfg.placeholder || 'Tìm…') + '"></div>' +
      '<div class="c51-pop-list" role="listbox"></div>' +
      (cfg.create ? '<div class="c51-pop-foot"><button type="button" class="c51-pop-create">＋ ' + E(cfg.createLabel) + '</button></div>' : '');
    document.body.appendChild(el);
    var input = el.querySelector('input'), listEl = el.querySelector('.c51-pop-list'), active = 0, items = [];
    function paint() {
      items = cfg.items(input.value) || [];
      var cur = sid(cfg.value ? cfg.value() : '');
      listEl.innerHTML = items.length ? items.map(function (it, i) {
        return '<button type="button" class="c51-pop-item' + (i === active ? ' on' : '') + (sid(it.id) === cur && it.id !== '' ? ' sel' : '') + (it.muted ? ' muted' : '') + '" data-i="' + i + '">' +
          (it.av === false ? '' : avatar(it.name || it.label, 'sm')) + '<span class="c51-pop-txt"><b>' + E(it.label) + '</b>' + (it.sub ? '<small>' + E(it.sub) + '</small>' : '') + '</span>' +
          (sid(it.id) === cur && it.id !== '' ? '<span class="c51-pop-check">✓</span>' : '') + '</button>';
      }).join('') : '<div class="c51-pop-empty">' + E(input.value ? 'Không tìm thấy “' + input.value + '”.' : (cfg.empty || 'Chưa có dữ liệu.')) + (cfg.create ? '<br>Bấm “' + E(cfg.createLabel) + '” bên dưới.' : '') + '</div>';
    }
    function choose(i) { var it = items[i]; if (!it) return; closePop(); cfg.pick(it); }
    listEl.addEventListener('mousedown', function (e) { e.preventDefault(); });
    listEl.addEventListener('click', function (e) { var b = e.target.closest('.c51-pop-item'); if (b) choose(+b.getAttribute('data-i')); });
    input.addEventListener('input', function () { active = 0; paint(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(items.length - 1, active + 1); paint(); scrollOn(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); paint(); scrollOn(); }
      else if (e.key === 'Enter') { e.preventDefault(); choose(active); }
      else if (e.key === 'Escape') { e.preventDefault(); closePop(); }
    });
    function scrollOn() { var on = listEl.querySelector('.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' }); }
    el.querySelector('.c51-pop-x').onclick = closePop;
    var cb = el.querySelector('.c51-pop-create');
    if (cb) cb.onclick = function () { var q = input.value.trim(); closePop(); cfg.create(q); };
    var anchor = btn || document.querySelector('[data-pick="' + tok + '"] .c51-pick-btn');
    function place() {
      if (!anchor || !document.body.contains(anchor)) { closePop(); return; }
      if (window.innerWidth <= 640) { el.classList.add('sheet'); el.style.cssText = ''; return; }
      el.classList.remove('sheet');
      var r = anchor.getBoundingClientRect(), w = Math.max(r.width, 320), h = Math.min(420, el.offsetHeight || 380);
      var left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
      var below = window.innerHeight - r.bottom - 8, top = below >= h || below >= r.top ? r.bottom + 4 : Math.max(8, r.top - h - 4);
      el.style.left = left + 'px'; el.style.top = top + 'px'; el.style.width = w + 'px';
    }
    var outside = function (e) { if (!el.contains(e.target) && !(anchor && anchor.contains(e.target))) closePop(); };
    pop = { tok: tok, el: el, outside: outside, place: place };
    document.addEventListener('mousedown', outside, true);
    window.addEventListener('resize', place);
    paint(); place();
    setTimeout(function () { try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); } }, 20);
  };
  function pickBtn(tok, label, sub, cls, placeholder) {
    return '<div class="c51-pick ' + (cls || '') + '" data-pick="' + tok + '"><button type="button" class="field c51-pick-btn" onclick="c51Pick(\'' + tok + '\',this)" aria-haspopup="listbox">' +
      (label ? avatar(label, 'xs') + '<span class="c51-pick-txt"><b>' + E(label) + '</b>' + (sub ? '<small>' + E(sub) + '</small>' : '') + '</span>' : '<span class="c51-pick-ph">' + E(placeholder || 'Chọn…') + '</span>') +
      '<span class="c51-pick-caret">▾</span></button></div>';
  }
  function matchQ(q, parts) { if (!q) return true; var hay = fold(parts.join(' ')); return fold(q).split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0 || (digits(w).length >= 3 && digits(parts.join(' ')).indexOf(digits(w)) >= 0); }); }
  function customerItems(q) {
    lists();
    return state.customers.filter(function (k) { var cs = contactsOf(k); return matchQ(q, [k.name, k.city, k.taxCode, k.phone, k.email].concat(cs.map(function (c) { return c.name + ' ' + (c.phone || ''); }))); })
      .slice(0, 80).map(function (k) { var n = contactsOf(k).length; return { id: k.id, label: k.name, sub: [k.type, k.city, n ? n + ' liên hệ' : 'chưa có liên hệ'].filter(Boolean).join(' · ') }; });
  }
  function contactItems(k, q) {
    return contactsOf(k).filter(function (c) { return matchQ(q, [c.name, c.position, c.department, c.phone, c.email]); })
      .map(function (c) { return { id: c.id, label: c.name + (c.primary ? ' ★' : ''), name: c.name, sub: [c.position, c.department, c.phone || c.email].filter(Boolean).join(' · ') }; });
  }

  // =====================================================================
  // Hộp thoại: tạo khách hàng nhanh / thêm – sửa người liên hệ
  // =====================================================================
  var CF = [['name', 'Họ tên', true], ['position', 'Chức vụ'], ['department', 'Phòng ban'], ['phone', 'Điện thoại'], ['email', 'Email']];
  function contactFields(pfx, c) {
    return CF.map(function (f) { return '<label class="c51-f' + (f[0] === 'name' ? ' full' : '') + '"><span>' + f[1] + (f[2] ? ' <b class="c51-req">*</b>' : '') + '</span><input class="field" id="' + pfx + f[0] + '" value="' + E(c[f[0]] || '') + '"' + (f[0] === 'phone' ? ' inputmode="tel"' : f[0] === 'email' ? ' inputmode="email"' : '') + '></label>'; }).join('');
  }
  /** Tạo khách hàng mới (có thể kèm người liên hệ đầu tiên). opts: { name, contact:{name,phone,email,position}, onDone(cust, contact) } */
  function customerModal(opts) {
    opts = opts || {};
    if (!canWrite('customers')) { notice('Tài khoản chưa được cấp quyền thêm khách hàng'); return; }
    closePop();
    var pc = opts.contact || {}, withContact = canWrite('contacts');
    var owners = people();
    G.modal('<div class="c51-modal"><div class="between"><h2>' + icon('building', 18) + ' Tạo khách hàng mới</h2><button class="ghost" onclick="g32Close()" aria-label="Đóng">✕</button></div>' +
      '<p class="g32-muted">Khách hàng được lưu vào danh sách Khách hàng và chọn ngay cho cơ hội.</p>' +
      '<div class="c51-grid">' +
      '<label class="c51-f full"><span>Tên khách hàng / Chủ đầu tư <b class="c51-req">*</b></span><input class="field" id="c51k_name" value="' + E(opts.name || '') + '" placeholder="VD: Công ty CP Địa ốc Vạn Xuân"></label>' +
      '<label class="c51-f"><span>Phân loại</span><select class="field" id="c51k_type">' + opt(TYPES, 'Chủ đầu tư') + '</select></label>' +
      '<label class="c51-f"><span>Tỉnh / Thành phố</span><input class="field" id="c51k_city" placeholder="TP.HCM"></label>' +
      '<label class="c51-f"><span>Điện thoại</span><input class="field" id="c51k_phone" inputmode="tel"></label>' +
      '<label class="c51-f"><span>Email</span><input class="field" id="c51k_email" inputmode="email"></label>' +
      (canChooseOwner() ? '<label class="c51-f"><span>Phụ trách</span><select class="field" id="c51k_owner">' + opt(owners, me(), 'Chưa giao') + '</select></label>' : '') +
      '<label class="c51-f"><span>Khu vực</span><select class="field" id="c51k_region">' + opt(REGIONS, 'Miền Nam') + '</select></label>' +
      '</div>' +
      (withContact ? '<div class="c51-sub"><b>' + icon('user', 15) + ' Người liên hệ đầu tiên</b> <span class="g32-muted">(không bắt buộc – thêm sau cũng được)</span></div><div class="c51-grid">' + contactFields('c51kc_', pc) + '</div>' : '') +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" id="c51k_ok">Tạo khách hàng</button></div></div>');
    var ok = document.getElementById('c51k_ok');
    ok.onclick = function () {
      var name = val('c51k_name');
      if (!name) { notice('Nhập tên khách hàng'); document.getElementById('c51k_name').focus(); return; }
      var dup = custByName(name);
      if (dup) {
        G.closeModal(); notice('Đã có khách hàng “' + dup.name + '” – đã chọn khách hàng này');
        if (opts.onDone) opts.onDone(dup, null); return;
      }
      if (!okEmail(val('c51k_email'))) { notice('Email khách hàng chưa đúng định dạng'); return; }
      var k = { id: uid(), name: name, type: val('c51k_type') || 'Chủ đầu tư', city: val('c51k_city') || '', region: val('c51k_region') || 'Miền Nam', phone: val('c51k_phone') || '', email: val('c51k_email') || '', address: '', website: '', brands: ['Goku'], owner: val('c51k_owner') !== undefined ? val('c51k_owner') : me(), createdBy: me(), createdAt: nowIso() };
      var c = null, cn = withContact ? val('c51kc_name') : '';
      if (cn) {
        if (!okEmail(val('c51kc_email'))) { notice('Email người liên hệ chưa đúng định dạng'); return; }
        c = { id: uid() + 1, name: cn, customerId: k.id, company: k.name, position: val('c51kc_position') || '', department: val('c51kc_department') || '', phone: val('c51kc_phone') || '', email: val('c51kc_email') || '', note: '', primary: true, owner: me(), createdBy: me(), createdAt: nowIso() };
      }
      lists(); state.customers.unshift(k); if (c) state.contacts.unshift(c);
      save(); G.closeModal(); notice('Đã tạo khách hàng ' + k.name + (c ? ' và liên hệ ' + c.name : ''));
      if (opts.onDone) opts.onDone(k, c); else render();
    };
    ['c51k_name', 'c51kc_name'].forEach(function (id) { var el = document.getElementById(id); if (el) el.addEventListener('keydown', function (e) { if (e.key === 'Enter') ok.click(); }); });
  }
  /** Thêm / sửa người liên hệ. opts: { id (sửa), customerId, prefill, lockCustomer, onDone(contact) } */
  function contactModal(opts) {
    opts = opts || {};
    closePop();
    var c = opts.id ? contById(opts.id) : null;
    if (opts.id && !c) { notice('Không tìm thấy người liên hệ (có thể ngoài phạm vi dữ liệu của anh/chị)'); return; }
    var editable = canWrite('contacts');
    if (!c && !editable) { notice('Tài khoản chưa được cấp quyền thêm người liên hệ'); return; }
    var d = c || Object.assign({ name: '', position: '', department: '', phone: '', email: '', note: '' }, opts.prefill || {});
    var curK = c ? custOf(c) : custById(opts.customerId);
    var sel = { id: curK ? curK.id : '' };
    var tok = regPick({
      title: 'Chọn khách hàng', placeholder: 'Tìm tên khách hàng, tỉnh, SĐT…', createLabel: 'Tạo khách hàng mới',
      value: function () { return sel.id; }, items: customerItems,
      pick: function (it) { sel.id = it.id; paintK(); },
      create: canWrite('customers') ? function (q) { var keep = snapshot(); customerModal({ name: q, onDone: function (k) { reopen(keep, k.id); } }); } : null
    });
    function paintK() { var k = custById(sel.id), box = document.querySelector('[data-pick="' + tok + '"]'); if (box) box.outerHTML = pickBtn(tok, k ? k.name : '', k ? [k.type, k.city].filter(Boolean).join(' · ') : '', 'c51-pick-k', '— Chọn khách hàng —'); }
    function snapshot() { var o = {}; CF.concat([['note']]).forEach(function (f) { o[f[0]] = val('c51p_' + f[0]) || ''; }); var p = document.getElementById('c51p_primary'); o.primary = !!(p && p.checked); return o; }
    function reopen(keep, kid) { contactModal(Object.assign({}, opts, { customerId: kid, prefill: keep, lockCustomer: opts.lockCustomer })); }
    var k0 = custById(sel.id);
    var dis = editable ? '' : ' disabled';
    G.modal('<div class="c51-modal"><div class="between"><h2>' + icon('user', 18) + ' ' + (c ? (editable ? 'Sửa người liên hệ' : 'Người liên hệ') : 'Thêm người liên hệ') + '</h2><button class="ghost" onclick="g32Close()" aria-label="Đóng">✕</button></div>' +
      '<div class="c51-grid">' +
      '<div class="c51-f full"><span>Thuộc khách hàng <b class="c51-req">*</b></span>' + (opts.lockCustomer && k0 ? '<div class="c51-locked">' + avatar(k0.name, 'xs') + '<b>' + E(k0.name) + '</b></div>' : pickBtn(tok, k0 ? k0.name : '', k0 ? [k0.type, k0.city].filter(Boolean).join(' · ') : '', 'c51-pick-k', '— Chọn khách hàng —')) +
      (!k0 && c && c.company ? '<small class="c51-hint">Tên công ty cũ: ' + E(c.company) + '</small>' : '') + '</div>' +
      contactFields('c51p_', d) +
      '<label class="c51-f full"><span>Ghi chú</span><textarea class="field" id="c51p_note" rows="2" placeholder="Sở thích, thời gian thuận tiện liên hệ, vai trò trong dự án…">' + E(d.note || '') + '</textarea></label>' +
      '<label class="c51-check full"><input type="checkbox" id="c51p_primary"' + ((c ? c.primary : (d.primary !== undefined ? d.primary : (k0 && !contactsOf(k0).length))) ? ' checked' : '') + dis + '> <span>Liên hệ chính của khách hàng</span></label>' +
      '</div>' +
      '<div class="g32-actions">' + (c && editable ? '<button class="ghost danger c51-left" id="c51p_del">Xoá liên hệ</button>' : '') + '<button class="ghost" onclick="g32Close()">' + (editable ? 'Huỷ' : 'Đóng') + '</button>' + (editable ? '<button class="btn" id="c51p_ok">' + (c ? 'Lưu thay đổi' : 'Thêm liên hệ') + '</button>' : '') + '</div></div>');
    if (!editable) document.querySelectorAll('#g32-modal input, #g32-modal textarea').forEach(function (x) { x.disabled = true; });
    var ok = document.getElementById('c51p_ok');
    if (ok) ok.onclick = function () {
      var k = custById(sel.id);
      if (!k) { notice('Chọn khách hàng mà người liên hệ này thuộc về'); return; }
      var name = val('c51p_name');
      if (!name) { notice('Nhập họ tên người liên hệ'); document.getElementById('c51p_name').focus(); return; }
      if (!okEmail(val('c51p_email'))) { notice('Email chưa đúng định dạng'); return; }
      var ph = digits(val('c51p_phone'));
      var dup = ph.length >= 8 && contactsOf(k).find(function (x) { return x !== c && digits(x.phone) === ph; });
      if (dup) { notice('Số điện thoại này đã có ở liên hệ “' + dup.name + '” của ' + k.name); return; }
      lists();
      var rec = c || { id: uid(), owner: me(), createdBy: me(), createdAt: nowIso() };
      CF.forEach(function (f) { rec[f[0]] = val('c51p_' + f[0]) || ''; });
      rec.note = val('c51p_note') || '';
      rec.customerId = k.id; rec.company = k.name;
      var p = document.getElementById('c51p_primary'); rec.primary = !!(p && p.checked);
      if (!contactsOf(k).filter(function (x) { return x !== rec; }).length) rec.primary = true;
      if (rec.primary) state.contacts.forEach(function (x) { if (x !== rec && x.primary && sid(x.customerId) === sid(k.id)) { x.primary = false; x.updatedAt = nowIso(); } });
      rec.updatedAt = nowIso(); rec.updatedBy = me();
      if (!c) state.contacts.unshift(rec);
      save(); G.closeModal(); notice((c ? 'Đã lưu liên hệ ' : 'Đã thêm liên hệ ') + rec.name);
      if (opts.onDone) opts.onDone(rec); else render();
    };
    var del = document.getElementById('c51p_del');
    if (del) del.onclick = function () {
      G.closeModal();
      ask('Xoá người liên hệ “' + c.name + '”?', function () {
        state.contacts = state.contacts.filter(function (x) { return x !== c; });
        // còn liên hệ khác → giữ một người làm liên hệ chính
        var k = custOf(c) || custById(c.customerId);
        if (c.primary && k) { var rest = contactsOf(k); if (rest.length && !rest.some(function (x) { return x.primary; })) rest[0].primary = true; }
        save(); render(); notice('Đã xoá người liên hệ');
      });
    };
    if (ok) ['c51p_name', 'c51p_phone', 'c51p_email'].forEach(function (id) { var el = document.getElementById(id); if (el) el.addEventListener('keydown', function (e) { if (e.key === 'Enter') ok.click(); }); });
  }
  G.v51Customers = { customerModal: customerModal, contactModal: contactModal, contactsOf: contactsOf, custById: custById, custByName: custByName,
    // V5.4: dùng lại ô chọn có tìm kiếm cho modal "+ Tạo cơ hội" (v54/deals.js)
    regPick: regPick, pickBtn: pickBtn, closePop: closePop, customerItems: customerItems, contactItems: contactItems, contById: contById, canWrite: canWrite, canSee: canSee };
  window.v51NewCustomer = function () { customerModal({ onDone: function (k) { page = 'customers'; drawer = { type: 'customer', id: k.id }; custTab = 'contacts'; render(); } }); };
  window.v51NewContact = function (customerId) { contactModal({ customerId: customerId, lockCustomer: !!customerId }); };
  window.v51EditContact = function (id) { contactModal({ id: id }); };
  window.v51SetPrimary = function (id) {
    var c = contById(id); if (!c || !canWrite('contacts')) return;
    var k = custOf(c); if (!k) return;
    contactsOf(k).forEach(function (x) { var p = x === c; if (!!x.primary !== p) { x.primary = p; x.updatedAt = nowIso(); } });
    if (!c.customerId) c.customerId = k.id;
    save(); render(); notice(c.name + ' là liên hệ chính của ' + k.name);
  };
  // giữ tên hàm cũ của V3.7 (các phân hệ khác / nút cũ vẫn gọi)
  window.v37NewCustomer = window.v51NewCustomer;
  window.v37NewContact = window.v51NewContact;

  // =====================================================================
  // Trang Khách hàng (gộp Người liên hệ)
  // =====================================================================
  var F = { q: '', owner: '', view: 'customers' }, custTab = 'contacts';
  function hit(c, q) { return matchQ(q, [c.name, c.city, c.region, c.type, ownerOf(c), c.phone, c.email, c.taxCode]); }
  function contactHit(c, q) { return q && matchQ(q, [c.name, c.position, c.department, c.phone, c.email]); }
  function customersList() {
    lists();
    var q = F.q.trim();
    var arr = state.customers.filter(function (c) {
      if (F.owner && ownerOf(c) !== F.owner) return false;
      return !q || hit(c, q) || contactsOf(c).some(function (x) { return contactHit(x, q); });
    });
    var owners = Array.from(new Set(state.customers.map(ownerOf).filter(Boolean)));
    var orphans = state.contacts.filter(function (c) { return !custOf(c); });
    var totalContacts = state.contacts.length;
    var showContacts = canSee('contacts');
    var head = '<div class="hrow"><div><h1 class="title">Khách hàng</h1><p class="sub">Chủ đầu tư, đối tác và người liên hệ của từng khách hàng</p></div>' +
      '<div class="c51-headbtns">' + (canWrite('customers') ? '<button class="btn" onclick="v51NewCustomer()">＋ Thêm khách hàng</button>' : '') + '</div></div>';
    var stats = '<div class="c51-stats"><div><b>' + state.customers.length + '</b><span>Khách hàng</span></div>' + (showContacts ? '<div><b>' + totalContacts + '</b><span>Người liên hệ</span></div>' : '') +
      '<div><b>' + state.customers.filter(function (k) { return dealsOf(k).length; }).length + '</b><span>Có cơ hội</span></div></div>';
    var tools = '<div class="tools c51-tools"><div class="c51-searchbox">' + icon('search', 15) + '<input class="field" id="c51-q" value="' + E(F.q) + '" placeholder="Tìm khách hàng, người liên hệ, SĐT, email…" oninput="c51Search(this.value)"></div>' +
      (owners.length > 1 && F.view === 'customers' ? '<select class="field" onchange="c51Owner(this.value)">' + opt(owners, F.owner, 'Tất cả người phụ trách') + '</select>' : '') +
      (showContacts ? '<div class="c51-seg" role="tablist"><button class="' + (F.view === 'customers' ? 'on' : '') + '" onclick="c51View(\'customers\')">Theo khách hàng</button><button class="' + (F.view === 'people' ? 'on' : '') + '" onclick="c51View(\'people\')">Theo người liên hệ</button></div>' : '') + '</div>';
    var warn = orphans.length && showContacts ? '<div class="v37-warn c51-warn">⚠ ' + orphans.length + ' người liên hệ chưa gắn khách hàng. <a href="#" onclick="event.preventDefault();c51View(\'people\',\'orphan\')">Xem và gắn khách hàng →</a></div>' : '';
    var body = F.view === 'people' && showContacts ? peopleView(q) : customerTable(arr, q);
    return head + stats + warn + '<div class="card c51-card">' + tools + body + '</div>';
  }
  function customerTable(arr, q) {
    var rows = arr.map(function (c, i) {
      var cs = contactsOf(c), ds = dealsOf(c), main = cs.find(function (x) { return x.primary; }) || cs[0];
      var matched = q ? cs.filter(function (x) { return contactHit(x, q); }) : [];
      var who = main ? '<div class="c51-who">' + avatar(main.name, 'xs') + '<div><b>' + E(main.name) + '</b><small>' + E([main.position, main.phone || main.email].filter(Boolean).join(' · ')) + '</small></div>' + (cs.length > 1 ? '<span class="c51-more">+' + (cs.length - 1) + '</span>' : '') + '</div>' : '<span class="legend">Chưa có liên hệ</span>';
      return { c: c, i: i, cs: cs, ds: ds, who: who, matched: matched };
    });
    var open = function (c) { return 'onclick="c51Open(' + Q(c.id) + ')"'; };
    var table = '<div class="tblwrap c51-tbl"><table class="tbl"><thead><tr><th>STT</th><th>Khách hàng</th><th>Tỉnh/Thành phố</th><th>Thương hiệu</th><th>Phụ trách</th><th>Người liên hệ</th><th>Cơ hội</th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (r) {
        var c = r.c;
        return '<tr class="click" ' + open(c) + '><td>' + (r.i + 1) + '</td><td><div class="c51-name">' + avatar(c.name, 'sm') + '<div><strong>' + E(c.name) + '</strong><div class="legend">' + E(c.type || '') + '</div></div></div>' +
          (r.matched.length ? '<div class="c51-match">' + icon('user', 12) + ' ' + r.matched.map(function (x) { return E(x.name); }).join(', ') + '</div>' : '') + '</td><td>' + E(c.city || '—') + '<div class="legend">' + E(c.region || '') + '</div></td><td>' +
          (c.brands || []).map(function (b) { return '<span class="tag ' + (b === 'Kame' ? 'gold' : 'green') + '">' + E(b) + '</span>'; }).join(' ') + '</td><td>' + E(ownerOf(c) || '—') + '</td><td>' + r.who + '</td><td><span class="c51-count' + (r.ds.length ? ' on' : '') + '">' + r.ds.length + '</span></td></tr>';
      }).join('') : '<tr><td colspan="7" class="legend" style="text-align:center;padding:30px">' + (F.q ? 'Không tìm thấy khách hàng phù hợp.' : 'Chưa có khách hàng nào trong phạm vi của anh/chị.') + '</td></tr>') + '</tbody></table></div>';
    var cards = '<div class="c51-cards">' + (rows.length ? rows.map(function (r) {
      var c = r.c;
      return '<div class="c51-ccard" ' + open(c) + '><div class="c51-name">' + avatar(c.name, 'sm') + '<div><strong>' + E(c.name) + '</strong><div class="legend">' + E([c.type, c.city].filter(Boolean).join(' · ')) + '</div></div><span class="c51-count' + (r.ds.length ? ' on' : '') + '" title="Cơ hội">' + r.ds.length + '</span></div>' +
        '<div class="c51-ccard-foot">' + r.who + '</div>' + (r.matched.length ? '<div class="c51-match">' + icon('user', 12) + ' ' + r.matched.map(function (x) { return E(x.name); }).join(', ') + '</div>' : '') + '</div>';
    }).join('') : '<p class="legend" style="text-align:center;padding:24px">' + (F.q ? 'Không tìm thấy khách hàng phù hợp.' : 'Chưa có khách hàng nào trong phạm vi của anh/chị.') + '</p>') + '</div>';
    return '<div class="c51-count-line legend">' + arr.length + ' khách hàng</div>' + table + cards;
  }
  function peopleView(q) {
    var arr = state.contacts.filter(function (c) {
      if (F.orphan && custOf(c)) return false;
      var k = custOf(c);
      return !q || matchQ(q, [c.name, c.position, c.department, c.phone, c.email, k ? k.name : c.company]);
    });
    var rows = arr.map(function (c, i) {
      var k = custOf(c);
      return '<tr class="click" onclick="c51OpenContact(' + Q(c.id) + ')"><td>' + (i + 1) + '</td><td><div class="c51-name">' + avatar(c.name, 'sm') + '<div><strong>' + E(c.name) + '</strong>' + (c.primary ? ' <span class="tag green">Chính</span>' : '') + '<div class="legend">' + E([c.position, c.department].filter(Boolean).join(' · ')) + '</div></div></div></td><td>' +
        (k ? E(k.name) : '<span class="tag gold">Chưa gắn</span> ' + E(c.company || '')) + '</td><td>' + E(c.phone || '') + '</td><td>' + E(c.email || '') + '</td></tr>';
    });
    var cards = arr.map(function (c) {
      var k = custOf(c);
      return '<div class="c51-ccard" onclick="c51OpenContact(' + Q(c.id) + ')"><div class="c51-name">' + avatar(c.name, 'sm') + '<div><strong>' + E(c.name) + '</strong>' + (c.primary ? ' <span class="tag green">Chính</span>' : '') + '<div class="legend">' + E([c.position, k ? k.name : (c.company || 'Chưa gắn khách hàng')].filter(Boolean).join(' · ')) + '</div></div></div>' +
        '<div class="c51-ccard-foot legend">' + E([c.phone, c.email].filter(Boolean).join(' · ') || 'Chưa có SĐT / email') + '</div></div>';
    });
    return '<div class="c51-count-line legend">' + arr.length + ' người liên hệ' + (F.orphan ? ' chưa gắn khách hàng · <a href="#" onclick="event.preventDefault();c51View(\'people\')">Xem tất cả</a>' : '') + '</div>' +
      '<div class="tblwrap c51-tbl"><table class="tbl"><thead><tr><th>STT</th><th>Người liên hệ</th><th>Khách hàng</th><th>Điện thoại</th><th>Email</th></tr></thead><tbody>' +
      (rows.length ? rows.join('') : '<tr><td colspan="5" class="legend" style="text-align:center;padding:30px">Không có người liên hệ phù hợp.</td></tr>') + '</tbody></table></div>' +
      '<div class="c51-cards">' + (cards.join('') || '<p class="legend" style="text-align:center;padding:24px">Không có người liên hệ phù hợp.</p>') + '</div>';
  }
  window.customersPage = function () { if (linkOrphans()) save(); return customersList(); };
  try { customersPage = window.customersPage; } catch (e) {}
  var keepFocus = function () { setTimeout(function () { var el = document.getElementById('c51-q'); if (el) { el.focus(); var v = el.value; el.value = ''; el.value = v; } }, 0); };
  window.c51Search = function (v) { F.q = v; render(); keepFocus(); };
  window.c51Owner = function (v) { F.owner = v; render(); };
  window.c51View = function (v, sub) { F.view = v; F.orphan = sub === 'orphan'; page = 'customers'; render(); };
  window.c51Open = function (id) { drawer = { type: 'customer', id: id }; custTab = 'contacts'; render(); };
  window.c51OpenContact = function (id) {
    var c = contById(id); if (!c) return;
    var k = custOf(c);
    if (k) { drawer = { type: 'customer', id: k.id }; custTab = 'contacts'; render(); }
    contactModal({ id: c.id });
  };
  window.c51OpenDeal = function (id) {
    var d = (state.deals || []).find(function (x) { return sid(x.id) === sid(id); }); if (!d) return;
    page = 'deals'; drawer = { type: 'deal', id: d.id }; render();
  };
  window.c51Tab = function (t) {
    custTab = t;
    document.querySelectorAll('.c51-drawer [data-tab]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === t); });
    document.querySelectorAll('.c51-drawer [data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== t; });
  };

  // ---------- Hồ sơ khách hàng ----------
  var KF = [['name', 'Tên khách hàng / Chủ đầu tư', 'full'], ['type', 'Phân loại', ''], ['taxCode', 'Mã số thuế', ''], ['city', 'Tỉnh / Thành phố', ''], ['region', 'Khu vực', ''], ['phone', 'Điện thoại', ''], ['email', 'Email', ''], ['address', 'Địa chỉ', 'full'], ['website', 'Website', 'full'], ['note', 'Ghi chú', 'full']];
  function kField(f, v, dis) {
    var id = 'c51c_' + f[0], d = dis ? ' disabled' : '';
    if (f[0] === 'type') return '<label class="c51-f"><span>' + f[1] + '</span><select class="field" id="' + id + '"' + d + '>' + opt(TYPES.indexOf(v) < 0 && v ? TYPES.concat([v]) : TYPES, v || 'Chủ đầu tư') + '</select></label>';
    if (f[0] === 'region') return '<label class="c51-f"><span>' + f[1] + '</span><select class="field" id="' + id + '"' + d + '>' + opt(REGIONS, v || 'Miền Nam') + '</select></label>';
    if (f[0] === 'note') return '<label class="c51-f full"><span>' + f[1] + '</span><textarea class="field" id="' + id + '" rows="2"' + d + '>' + E(v || '') + '</textarea></label>';
    return '<label class="c51-f ' + f[2] + '"><span>' + f[1] + '</span><input class="field" id="' + id + '" value="' + E(v || '') + '"' + d + '></label>';
  }
  function customerDrawer(id) {
    var d = custById(id);
    if (!d) return '<div class="drawerbg"><aside class="drawer c51-drawer"><div class="between"><h2>Không tìm thấy khách hàng</h2><button class="ghost" onclick="closeDrawer()">✕</button></div><p class="legend">Khách hàng đã bị xoá hoặc nằm ngoài phạm vi dữ liệu của anh/chị.</p></aside></div>';
    var cs = contactsOf(d), ds = dealsOf(d), edit = canWrite('customers'), cEdit = canWrite('contacts'), seeC = canSee('contacts');
    var tab = custTab === 'deals' || custTab === 'info' || (custTab === 'contacts' && seeC) ? custTab : 'info';
    var chips = [d.type, d.city, ownerOf(d) ? 'Phụ trách: ' + ownerOf(d) : ''].filter(Boolean).map(function (x) { return '<span class="c51-chip">' + E(x) + '</span>'; }).join('') + (d.brands || []).map(function (b) { return '<span class="tag ' + (b === 'Kame' ? 'gold' : 'green') + '">' + E(b) + '</span>'; }).join(' ');
    var quick = [d.phone ? '<a href="tel:' + E(digits(d.phone)) + '">' + icon('phone', 13) + ' ' + E(d.phone) + '</a>' : '', d.email ? '<a href="mailto:' + E(d.email) + '">' + icon('mail', 13) + ' ' + E(d.email) + '</a>' : ''].filter(Boolean).join('');
    var contactCards = cs.map(function (c) {
      return '<div class="c51-pcard' + (c.primary ? ' primary' : '') + '"><div class="c51-pcard-top">' + avatar(c.name) + '<div class="c51-pcard-id"><b>' + E(c.name) + '</b>' + (c.primary ? '<span class="tag green">Liên hệ chính</span>' : '') +
        '<small>' + E([c.position, c.department].filter(Boolean).join(' · ') || 'Chưa có chức vụ') + '</small></div></div>' +
        '<div class="c51-pcard-info">' + (c.phone ? '<a href="tel:' + E(digits(c.phone)) + '">' + icon('phone', 13) + ' ' + E(c.phone) + '</a>' : '<span class="legend">' + icon('phone', 13) + ' —</span>') +
        (c.email ? '<a href="mailto:' + E(c.email) + '">' + icon('mail', 13) + ' ' + E(c.email) + '</a>' : '<span class="legend">' + icon('mail', 13) + ' —</span>') + '</div>' +
        (c.note ? '<div class="c51-pcard-note">' + E(c.note) + '</div>' : '') +
        '<div class="c51-pcard-act">' + (cEdit ? (c.primary ? '' : '<button class="ghost sm" onclick="v51SetPrimary(' + Q(c.id) + ')" title="Đặt làm liên hệ chính">☆ Đặt làm chính</button>') + '<button class="ghost sm" onclick="v51EditContact(' + Q(c.id) + ')">Sửa</button>' : '<button class="ghost sm" onclick="v51EditContact(' + Q(c.id) + ')">Xem</button>') + '</div></div>';
    }).join('');
    var dealRows = ds.map(function (x) {
      var ct = x.contactId ? contById(x.contactId) : null;
      return '<div class="v37-item" onclick="c51OpenDeal(' + Q(x.id) + ')"><div><b>' + E(x.quote ? x.quote + ' · ' : '') + E(x.name) + '</b><div class="legend">' + E([x.sales || 'Chưa giao', ct ? 'Liên hệ: ' + ct.name : (x.contact ? 'Liên hệ: ' + x.contact : '')].filter(Boolean).join(' · ')) + '</div></div><div style="text-align:right"><span class="tag">' + E(x.status || '') + '</span><div class="legend">' + (typeof money === 'function' ? money(x.price) : E(x.price)) + '</div></div></div>';
    }).join('');
    var canNewDeal = canWrite('deals') && typeof openNew === 'function';
    return '<div class="drawerbg"><aside class="drawer v37-drawer c51-drawer">' +
      '<div class="c51-dhead"><div class="c51-dhead-id">' + avatar(d.name, 'lg') + '<div><div class="legend">HỒ SƠ KHÁCH HÀNG</div><h2>' + E(d.name) + '</h2><div class="c51-chips">' + chips + '</div>' + (quick ? '<div class="c51-quick">' + quick + '</div>' : '') + '</div></div><button class="ghost" onclick="closeDrawer()" aria-label="Đóng">✕</button></div>' +
      '<div class="c51-tabs" role="tablist">' + (seeC ? '<button data-tab="contacts" class="' + (tab === 'contacts' ? 'on' : '') + '" onclick="c51Tab(\'contacts\')">Người liên hệ <span>' + cs.length + '</span></button>' : '') +
      '<button data-tab="deals" class="' + (tab === 'deals' ? 'on' : '') + '" onclick="c51Tab(\'deals\')">Cơ hội <span>' + ds.length + '</span></button>' +
      '<button data-tab="info" class="' + (tab === 'info' ? 'on' : '') + '" onclick="c51Tab(\'info\')">Thông tin</button></div>' +
      (seeC ? '<section data-panel="contacts"' + (tab === 'contacts' ? '' : ' hidden') + '><div class="between c51-sechead"><span class="legend">' + (cs.length ? cs.length + ' người liên hệ · liên hệ chính hiển thị đầu tiên' : 'Chưa có người liên hệ') + '</span>' + (cEdit ? '<button class="btn sm" onclick="v51NewContact(' + Q(d.id) + ')">＋ Thêm người liên hệ</button>' : '') + '</div>' +
        '<div class="c51-pgrid">' + (contactCards || '<div class="c51-empty">' + icon('user', 22) + '<p>Chưa có người liên hệ.' + (cEdit ? ' Bấm “Thêm người liên hệ” để lưu chủ đầu tư, kế toán, người duyệt…' : '') + '</p></div>') + '</div></section>' : '') +
      '<section data-panel="deals"' + (tab === 'deals' ? '' : ' hidden') + '><div class="between c51-sechead"><span class="legend">' + (ds.length ? ds.length + ' cơ hội' : 'Chưa có cơ hội') + '</span>' + (canNewDeal ? '<button class="btn sm" onclick="v51NewDealFor(' + Q(d.id) + ')">＋ Tạo cơ hội</button>' : '') + '</div><div class="v37-list">' + (dealRows || '<p class="legend">Chưa có cơ hội với khách hàng này.</p>') + '</div></section>' +
      '<section data-panel="info"' + (tab === 'info' ? '' : ' hidden') + '><div class="c51-grid">' + KF.map(function (f) { return kField(f, d[f[0]], !edit); }).join('') +
      (edit && canChooseOwner() ? '<label class="c51-f"><span>Phụ trách</span><select class="field" id="c51c_owner">' + (function () { var l = people(); if (ownerOf(d) && l.indexOf(ownerOf(d)) < 0) l.unshift(ownerOf(d)); return opt(l, ownerOf(d), 'Chưa giao'); })() + '</select></label>' : '<label class="c51-f"><span>Phụ trách</span><input class="field" value="' + E(ownerOf(d) || 'Chưa giao') + '" disabled></label>') +
      '<div class="c51-f"><span>Thương hiệu</span><div class="c51-brands"><label><input type="checkbox" id="c51c_goku"' + ((d.brands || []).indexOf('Goku') >= 0 ? ' checked' : '') + (edit ? '' : ' disabled') + '> Goku</label><label><input type="checkbox" id="c51c_kame"' + ((d.brands || []).indexOf('Kame') >= 0 ? ' checked' : '') + (edit ? '' : ' disabled') + '> Kame</label></div></div></div>' +
      (edit ? '<div class="btnrow"><button class="btn" onclick="v51SaveCustomer(' + Q(d.id) + ')">Lưu thông tin</button>' + (ds.length ? '' : '<button class="ghost danger" onclick="v51DeleteCustomer(' + Q(d.id) + ')">Xoá khách hàng</button>') + '</div>' : '<p class="legend">Anh/chị chỉ được xem thông tin khách hàng này.</p>') + '</section>' +
      '</aside></div>';
  }
  window.v51SaveCustomer = function (id) {
    var d = custById(id); if (!d) return;
    var name = val('c51c_name');
    if (!name) { notice('Nhập tên khách hàng'); return; }
    var dup = state.customers.find(function (x) { return x !== d && low(x.name) === low(name); });
    if (dup) { notice('Đã có khách hàng “' + dup.name + '”'); return; }
    if (!okEmail(val('c51c_email'))) { notice('Email chưa đúng định dạng'); return; }
    var old = d.name;
    KF.forEach(function (f) { var v = val('c51c_' + f[0]); if (v !== undefined) d[f[0]] = v; });
    var o = val('c51c_owner'); if (o !== undefined) d.owner = o;
    d.brands = ['Goku', 'Kame'].filter(function (b) { var el = document.getElementById('c51c_' + b.toLowerCase()); return el && el.checked; });
    d.updatedAt = nowIso(); d.updatedBy = me();
    var moved = 0;
    if (old && old !== name) {
      // Đổi tên → cập nhật tên trên cơ hội / liên hệ liên kết (chỉ khi có quyền sửa – máy chủ vẫn kiểm tra)
      if (canWrite('deals')) (state.deals || []).forEach(function (x) { if (sid(x.customerId) === sid(d.id) || (!x.customerId && low(x.customer) === low(old))) { if (x.customer !== name) moved++; x.customer = name; x.customerId = d.id; } });
      if (canWrite('contacts')) state.contacts.forEach(function (x) { if (sid(x.customerId) === sid(d.id) || (!x.customerId && low(x.company) === low(old))) { x.company = name; x.customerId = d.id; } });
      if (canWrite('contracts') && (!server || ['admin', 'accountant', 'project_admin'].indexOf(U.role) >= 0)) (state.contracts || []).forEach(function (x) { if (low(x.customer) === low(old)) x.customer = name; });
    }
    save(); render(); notice('Đã lưu khách hàng ' + name + (moved ? ' · cập nhật tên trên ' + moved + ' cơ hội' : ''));
  };
  window.v51DeleteCustomer = function (id) {
    var d = custById(id); if (!d) return;
    if (dealsOf(d).length) { notice('Khách hàng đã có cơ hội, không xoá được'); return; }
    var cs = contactsOf(d);
    ask('Xoá khách hàng “' + d.name + '”' + (cs.length ? ' và ' + cs.length + ' người liên hệ' : '') + '?', function () {
      state.customers = state.customers.filter(function (x) { return x !== d; });
      if (canWrite('contacts')) state.contacts = state.contacts.filter(function (x) { return cs.indexOf(x) < 0; });
      drawer = null; save(); render(); notice('Đã xoá khách hàng');
    });
  };
  window.v37SaveCustomer = window.v51SaveCustomer;
  window.v37DeleteCustomer = window.v51DeleteCustomer;

  // ---------- Mở hồ sơ / route ----------
  var baseDrawProfile = window.drawProfileDrawer;
  window.drawProfileDrawer = function (type, id) {
    if (type === 'customer') return customerDrawer(id);
    if (type === 'contact') {
      // hồ sơ liên hệ nay nằm trong khách hàng
      var c = contById(id), k = c && custOf(c);
      if (k) { drawer = { type: 'customer', id: k.id }; return customerDrawer(k.id); }
      setTimeout(function () { drawer = null; render(); if (c) contactModal({ id: c.id }); }, 0);
      return '';
    }
    return baseDrawProfile ? baseDrawProfile(type, id) : '';
  };
  try { drawProfileDrawer = window.drawProfileDrawer; } catch (e) {}
  var baseOpen = window.openRecord;
  window.openRecord = function (type, id) {
    if (type === 'customer') { if (!id) return window.v51NewCustomer(); drawer = { type: 'customer', id: id }; render(); return; }
    if (type === 'contact') { if (!id) return contactModal({}); return window.c51OpenContact(id); }
    return baseOpen.apply(this, arguments);
  };
  try { openRecord = window.openRecord; } catch (e) {}
  // Hồ sơ khách hàng chỉ lưu khi bấm "Lưu" (không tự lưu nháp như ngăn kéo cũ)
  if (typeof saveDraft17 === 'function') {
    var baseDraft = saveDraft17;
    saveDraft17 = function () { if (drawer && (drawer.type === 'customer' || drawer.type === 'contact')) return; return baseDraft.apply(this, arguments); };
  }
  // Menu "Người liên hệ" đã gộp vào Khách hàng
  if (typeof goto === 'function') {
    var baseGoto = goto;
    goto = function (p) { if (p === 'contacts') { F.view = canSee('contacts') ? 'people' : 'customers'; F.orphan = false; p = 'customers'; } return baseGoto.call(this, p); };
    try { window.goto = goto; } catch (e) {}
  }

  // =====================================================================
  // Form Cơ hội: chọn Khách hàng / Liên hệ trong hệ thống
  // =====================================================================
  function dealOf(id) { return (state.deals || []).find(function (x) { return sid(x.id) === sid(id); }) || null; }
  function hidden(id, v) { var el = document.getElementById(id); if (el) el.value = v == null ? '' : v; return el; }
  function fire(el) { if (!el) return; try { el.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {} }
  // Giá trị đang chọn trên form (đọc từ ô ẩn – vẫn đúng sau khi vẽ lại)
  function formSel() {
    return { customerId: val('dv_customerId') || '', customer: val('dv_customer') || '', contactId: val('dv_contactId') || '', contact: val('dv_contact') || '' };
  }
  function leadOf(d) { return d && d.leadId !== undefined && d.leadId !== '' ? (state.leads || []).find(function (l) { return sid(l.id) === sid(d.leadId); }) : null; }
  function bestContact(k, d) {
    var cs = contactsOf(k); if (!cs.length) return null;
    var L = leadOf(d), ph = digits(L && L.phone);
    if (d && d.contactId) { var c0 = cs.find(function (x) { return sid(x.id) === sid(d.contactId); }); if (c0) return c0; }
    if (d && d.contact) { var c1 = cs.find(function (x) { return low(x.name) === low(d.contact); }); if (c1) return c1; }
    if (ph.length >= 8) { var c2 = cs.find(function (x) { return digits(x.phone) === ph; }); if (c2) return c2; }
    if (L && L.person) { var c3 = cs.find(function (x) { return low(x.name) === low(L.person); }); if (c3) return c3; }
    return null;
  }
  function applyPick(dealId, k, c, opts) {
    opts = opts || {};
    var cur = formSel();
    if (k !== undefined) { hidden('dv_customerId', k ? k.id : ''); hidden('dv_customer', k ? k.name : (opts.keepName ? cur.customer : '')); }
    if (c !== undefined) { hidden('dv_contactId', c ? c.id : ''); hidden('dv_contact', c ? c.name : ''); }
    paintDealPickers(dealId);
    fire(document.getElementById('dv_customer'));
  }
  function paintDealPickers(dealId) {
    var S = formSel(), k = custById(S.customerId) || (!S.customerId ? custByName(S.customer) : null);
    var kb = document.querySelector('.c51-deal-k'), cb = document.querySelector('.c51-deal-c');
    if (kb) {
      var tok = kb.getAttribute('data-tok');
      kb.innerHTML = (k ? pickBtn(tok, k.name, [k.type, k.city].filter(Boolean).join(' · '), 'c51-pick-k') :
        S.customer ? pickBtn(tok, S.customer, 'Chưa có trong hệ thống – bấm để chọn hoặc tạo', 'c51-pick-k warn') : pickBtn(tok, '', '', 'c51-pick-k', '— Chọn khách hàng —')) +
        (!k && S.customer && canWrite('customers') ? '<button type="button" class="c51-linkbtn" onclick="c51DealCreateK(' + Q(dealId) + ')">＋ Tạo khách hàng “' + E(S.customer) + '”</button>' : '');
    }
    if (cb) {
      var tok2 = cb.getAttribute('data-tok'), c = S.contactId ? contById(S.contactId) : null;
      var cHtml;
      if (c) cHtml = pickBtn(tok2, c.name, [c.position, c.phone || c.email].filter(Boolean).join(' · '), 'c51-pick-c');
      else if (S.contact) cHtml = pickBtn(tok2, S.contact, k ? 'Chưa có trong danh bạ khách hàng' : 'Chọn khách hàng trước', 'c51-pick-c warn');
      else cHtml = pickBtn(tok2, '', '', 'c51-pick-c' + (k ? '' : ' off'), k ? (contactsOf(k).length ? '— Chọn người liên hệ —' : 'Chưa có liên hệ – bấm để thêm') : 'Chọn khách hàng trước');
      cb.innerHTML = cHtml + (!c && S.contact && k && canWrite('contacts') ? '<button type="button" class="c51-linkbtn" onclick="c51DealCreateC(' + Q(dealId) + ',1)">＋ Lưu “' + E(S.contact) + '” vào danh bạ</button>' : '');
    }
  }
  window.c51DealCreateK = function (dealId) {
    var d = dealOf(dealId), S = formSel(), L = leadOf(d);
    customerModal({ name: S.customer, contact: L ? { name: L.person || S.contact || '', phone: L.phone || '', email: L.email || '' } : { name: S.contact || '' }, onDone: function (k, c) {
      if (!document.getElementById('dv_customer')) return;
      applyPick(dealId, k, c || bestContact(k, d) || (contactsOf(k).find(function (x) { return x.primary; }) || null));
    } });
  };
  window.c51DealCreateC = function (dealId, fromText) {
    var S = formSel(), k = custById(S.customerId) || custByName(S.customer), d = dealOf(dealId), L = leadOf(d);
    if (!k) { notice('Chọn khách hàng trước khi thêm liên hệ'); return; }
    var pre = fromText ? { name: S.contact, phone: L && low(L.person) === low(S.contact) ? L.phone || '' : '', email: L && low(L.person) === low(S.contact) ? L.email || '' : '' } : (L && !contactsOf(k).length ? { name: L.person || '', phone: L.phone || '', email: L.email || '' } : {});
    contactModal({ customerId: k.id, lockCustomer: true, prefill: pre, onDone: function (c) { if (document.getElementById('dv_contact')) applyPick(dealId, k.name !== S.customer || !S.customerId ? k : undefined, c); } });
  };
  function enhanceDealForm() {
    if (!drawer || drawer.type !== 'deal') return;
    var inK = document.getElementById('dv_customer'), inC = document.getElementById('dv_contact');
    if (!inK || inK.getAttribute('data-c51')) return;
    var d = dealOf(drawer.id); if (!d) return;
    var dealId = d.id, useK = canSee('customers'), useC = useK && canSee('contacts');
    if (!useK) return; // không có quyền Khách hàng: giữ ô nhập tên như cũ
    lists();
    // Khớp dữ liệu cũ theo tên (chưa lưu cho tới khi người dùng lưu / sửa cơ hội)
    var k = custById(d.customerId) || custByName(d.customer);
    var c = useC && k ? bestContact(k, d) : null;
    inK.type = 'hidden'; inK.setAttribute('data-c51', '1'); inK.value = k ? k.name : (d.customer || '');
    inK.insertAdjacentHTML('afterend', '<input type="hidden" id="dv_customerId" value="' + E(k ? k.id : '') + '"><div class="c51-deal-k" data-tok="' + regPick({
      title: 'Chọn khách hàng', placeholder: 'Tìm tên khách hàng, tỉnh, người liên hệ, SĐT…', createLabel: 'Tạo khách hàng mới',
      value: function () { return val('dv_customerId'); }, items: customerItems, empty: 'Chưa có khách hàng nào trong phạm vi của anh/chị.',
      pick: function (it) {
        var nk = custById(it.id), S = formSel();
        if (!nk) return;
        var keepC = S.contactId && contById(S.contactId) && sid(custOf(contById(S.contactId)) && custOf(contById(S.contactId)).id) === sid(nk.id);
        applyPick(dealId, nk, keepC ? undefined : (useC ? (bestContact(nk, d) || contactsOf(nk).find(function (x) { return x.primary; }) || null) : undefined));
      },
      create: canWrite('customers') ? function (q) { var S = formSel(), L = leadOf(d); customerModal({ name: q || (!S.customerId ? S.customer : ''), contact: L ? { name: L.person || '', phone: L.phone || '', email: L.email || '' } : null, onDone: function (nk, nc) { if (document.getElementById('dv_customer')) applyPick(dealId, nk, useC ? (nc || contactsOf(nk).find(function (x) { return x.primary; }) || null) : undefined); } }); } : null
    }) + '"></div>');
    var row = inK.closest('.v22-formRow, div'); if (row) row.classList.add('c51-dealrow');
    if (inC && useC) {
      inC.type = 'hidden'; inC.setAttribute('data-c51', '1'); if (c) inC.value = c.name;
      inC.insertAdjacentHTML('afterend', '<input type="hidden" id="dv_contactId" value="' + E(c ? c.id : '') + '"><div class="c51-deal-c" data-tok="' + regPick({
        title: 'Chọn người liên hệ', placeholder: 'Tìm họ tên, chức vụ, SĐT…', createLabel: 'Thêm liên hệ',
        disabled: function () { var S = formSel(); return !(custById(S.customerId) || custByName(S.customer)); }, disabledMsg: 'Chọn khách hàng trước, sau đó chọn người liên hệ của khách hàng đó',
        value: function () { return val('dv_contactId'); },
        items: function (q) { var S = formSel(), kk = custById(S.customerId) || custByName(S.customer); var arr = contactItems(kk, q); if (arr.length && (val('dv_contactId') || val('dv_contact'))) arr.push({ id: '', label: 'Bỏ chọn người liên hệ', sub: '', av: false, muted: true }); return arr; },
        empty: 'Khách hàng này chưa có người liên hệ.',
        pick: function (it) { applyPick(dealId, undefined, it.id === '' ? null : contById(it.id)); },
        create: canWrite('contacts') ? function (q) { var S = formSel(), kk = custById(S.customerId) || custByName(S.customer); if (!kk) return; contactModal({ customerId: kk.id, lockCustomer: true, prefill: q ? { name: q } : (function () { var L = leadOf(d); return L && !contactsOf(kk).length ? { name: L.person || '', phone: L.phone || '', email: L.email || '' } : {}; })(), onDone: function (nc) { if (document.getElementById('dv_contact')) applyPick(dealId, S.customerId ? undefined : kk, nc); } }); } : null
      }) + '"></div>');
      var rowC = inC.closest('.v22-formRow, div'); if (rowC) rowC.classList.add('c51-dealrow');
    }
    paintDealPickers(dealId);
  }
  // Lưu cơ hội: ghi thêm customerId / contactId; bắt buộc chọn khách hàng khi bấm Lưu
  if (typeof window.v22SaveDeal === 'function') {
    var baseSaveDeal = window.v22SaveDeal;
    window.v22SaveDeal = function (id, announce) {
      var d = dealOf(id), inK = document.getElementById('dv_customer');
      if (d && inK && inK.getAttribute('data-c51')) {
        var S = formSel();
        if (announce !== false && !S.customer) {
          notice('Chọn khách hàng cho cơ hội (hoặc bấm “+ Tạo khách hàng mới” trong ô chọn)');
          var b = document.querySelector('.c51-deal-k .c51-pick-btn'); if (b) { b.classList.add('c51-shake'); b.click(); }
          return false;
        }
        d.customerId = S.customerId ? (custById(S.customerId) || {}).id : '';
        if (document.getElementById('dv_contactId')) {
          d.contactId = S.contactId ? (contById(S.contactId) || {}).id || '' : '';
          if (d.person !== undefined) d.person = S.contact;
        }
        if (d.customerId === undefined) d.customerId = '';
      }
      return baseSaveDeal.apply(this, arguments);
    };
  }
  // Tạo cơ hội từ hồ sơ khách hàng
  window.v51NewDealFor = function (custId) {
    var k = custById(custId); if (!k || typeof openNew !== 'function') return;
    openNew('deal');
    if (!drawer || drawer.type !== 'deal') return;
    var d = dealOf(drawer.id); if (!d) return;
    var c = contactsOf(k).find(function (x) { return x.primary; }) || contactsOf(k)[0] || null;
    // Gán ngay (tương tự khi người dùng chọn trên form) – Đóng mà không sửa gì thì cơ hội nháp vẫn được giữ
    d.customer = k.name; d.customerId = k.id; if (c) { d.contact = c.name; d.contactId = c.id; }
    save(); render();
  };
  // Chuyển Lead → Cơ hội: tự ghép khách hàng / người liên hệ đã có trong hệ thống
  if (typeof window.convert === 'function') {
    var baseConvert = window.convert;
    window.convert = function (id) {
      var lead = (state.leads || []).find(function (x) { return sid(x.id) === sid(id); });
      var had = lead && lead.convertedDealId;
      var r = baseConvert.apply(this, arguments);
      if (!lead || had || !lead.convertedDealId) return r;
      var d = dealOf(lead.convertedDealId); if (!d) return r;
      var k = custByName(d.customer) || custByName(lead.company) || null;
      var changed = false;
      if (k) { d.customerId = k.id; d.customer = k.name; changed = true; var c = bestContact(k, d); if (c) { d.contactId = c.id; d.contact = c.name; } }
      if (!d.contact && lead.person) { d.contact = lead.person; changed = true; }
      if (changed) { save(); render(); }
      return r;
    };
    try { convert = window.convert; } catch (e) {}
  }

  // ---------- Sau mỗi lần vẽ ----------
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    if (page === 'contacts') { page = 'customers'; setTimeout(function () { render(); }, 0); return; }
    // bỏ mục menu "Người liên hệ" (cả menu tuỳ biến / phân quyền vẫn hoạt động vì chỉ ẩn nút)
    document.querySelectorAll('.side .nav, .mobileBottomNav button').forEach(function (b) {
      var oc = b.getAttribute('onclick') || '';
      var lab = (b.textContent || '').replace(/\d+/g, '').trim();
      if (/goto\(['"]contacts['"]\)/.test(oc) || lab === 'Người liên hệ') b.remove();
    });
    // Khối "Email Marketing" (V4.7) chèn vào ngăn kéo khách hàng → đặt trong thẻ Thông tin
    var em = document.querySelector('.c51-drawer .em47-cust'), info = document.querySelector('.c51-drawer [data-panel="info"]');
    if (em && info && em.parentNode !== info) info.insertBefore(em, info.firstChild);
    if (pop && !document.body.contains(document.querySelector('[data-pick="' + pop.tok + '"]'))) closePop();
    try { enhanceDealForm(); } catch (e) { console.error('[v51 customers]', e); }
  });
})();
