/* Goku CRM V5.4 · Cơ hội & BOD bán hàng
   1) "+ Tạo cơ hội" mở MODAL nhỏ: Tên cơ hội (bắt buộc), Khách hàng (bắt buộc – chọn trong hệ thống / tạo mới),
      Người liên hệ, Sales phụ trách, Dịch vụ, Giá trị dự kiến. Bấm "+ Tạo cơ hội" KHÔNG còn tạo bản ghi rỗng.
      Chống bấm nhiều lần: khoá nút + cờ đang tạo (Enter cũng vậy); mỗi lần mở modal sinh sẵn id + clientRequestId
      → gửi lại / bấm lại chỉ là MỘT bản ghi (máy chủ server/deals-v54.js bỏ bản trùng).
      Áp dụng cho: nút trên trang Cơ hội, "Tạo cơ hội" từ hồ sơ Khách hàng, "Chuyển thành cơ hội" từ Lead.
   2) Ban giám đốc (BOD) bán hàng như Sales: có trong danh sách "Sales phụ trách", mặc định đứng tên Lead / Cơ hội
      mình tạo, Lead → Cơ hội giữ BOD làm người phụ trách. Doanh số / KPI tính theo `deal.sales` (máy chủ). */
(function () {
  'use strict';
  var G = window.GOKU; if (!G) return;
  var server = G.mode === 'server', U = G.user || {};
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var sid = function (v) { return String(v == null ? '' : v); };
  var low = function (s) { return String(s || '').trim().toLowerCase(); };
  var digits = function (s) { return String(s || '').replace(/\D/g, ''); };
  var role = function () { return server ? (U.role || '') : (state.v2Role || 'admin'); };
  var me = function () { return G.me ? G.me() : (U.name || ''); };
  var level = function (m) { return G.scopeLevel ? G.scopeLevel(m) : 'all'; };
  // V5.12: Quản trị hệ thống (admin) cũng bán hàng như BOD: có trong "Sales phụ trách", mặc định đứng tên Lead / Cơ hội mình tạo
  var EXEC = ['bod', 'admin'];
  var isSeller = function (r) { r = r == null ? role() : r; return /^sales/.test(r) || EXEC.indexOf(r) >= 0; };
  var C = function () { return G.v51Customers || null; };
  var SERVICES = ['Chụp ảnh', 'Quay phim', 'Tour 360', 'Lập trình Tour 360', 'Dựng 3D', 'UE Interactive', 'VR Tour', 'Website', 'Timelapse', 'Flycam', 'Thiết kế', 'Khác'];
  var vatFor = function (s) { return /UE|Lập trình Tour 360/i.test(s || '') ? 'KCT' : '8'; };
  var rnd = function () { return Math.random().toString(36).slice(2, 10); };
  G.v54 = G.v54 || {};
  var ICON = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/></svg>';

  // =====================================================================
  // BOD trong danh sách Sales phụ trách
  // =====================================================================
  function bodNames() {
    if (server) return (G.users || []).filter(function (u) { return u.active !== false && EXEC.indexOf(u.role) >= 0; }).map(function (u) { return u.name; });
    return EXEC.map(function (r) { return typeof V2ROLES !== 'undefined' && V2ROLES[r] && V2ROLES[r].name; }).filter(Boolean);
  }
  var baseSalesNames = G.salesNames;
  G.salesNames = function () {
    var list = baseSalesNames ? baseSalesNames.apply(this, arguments) : ((typeof state !== 'undefined' && state.sales) || []).filter(function (s) { return s && s !== 'Tất cả Sales'; });
    list = (list || []).slice();
    // Sales "Của mình" / trưởng nhóm "Cả phòng": giữ nguyên phạm vi; người xem toàn bộ (BOD, Sales Director, Admin) thấy cả BOD
    var lv = level('deals');
    if (!server || lv === 'all' || EXEC.indexOf(role()) >= 0) bodNames().forEach(function (n) { if (n && list.indexOf(n) < 0) list.push(n); });
    if (EXEC.indexOf(role()) >= 0 && me() && list.indexOf(me()) < 0) list.push(me());
    return list;
  };

  // =====================================================================
  // Modal tạo cơ hội
  // =====================================================================
  var S = null;          // trạng thái modal đang mở
  var subOpen = false;   // đang mở hộp "Tạo khách hàng" / "Thêm liên hệ" (thay chỗ modal này)
  var baseConvert = null;
  function custOf(id) { var c = C(); return c && id !== '' && id != null ? c.custById(id) : null; }
  function contactOf(id) { var c = C(); return c && id !== '' && id != null ? c.contById(id) : null; }
  function canWrite(m) { var c = C(); return c ? c.canWrite(m) : true; }
  function canSee(m) { var c = C(); return c ? c.canSee(m) : true; }
  function salesChoices() {
    var l = G.salesNames ? G.salesNames() : [];
    if (S && S.sales && l.indexOf(S.sales) < 0) l = l.concat([S.sales]);
    return l;
  }
  // Sales được chọn người phụ trách khác khi xem được dữ liệu của người khác (trưởng nhóm, Director, BOD, Admin)
  var canChooseSales = function () { return !server || level('deals') !== 'own'; };
  function nextQuoteNo() {
    var n = Math.max(3800, Number(state.quoteSeq) || 0);
    (state.deals || []).forEach(function (d) { var m = /^QUOTE(\d+)$/.exec(String(d.quote || '')); if (m) n = Math.max(n, Number(m[1])); });
    state.quoteSeq = n + 1;
    return 'QUOTE' + (n + 1);
  }
  function fresh(opts) {
    opts = opts || {};
    var defSales = isSeller() ? me() : '';
    return {
      id: Date.now(), reqId: 'dr_' + Date.now().toString(36) + '_' + rnd(), busy: false, done: false,
      name: opts.name || '', customerId: opts.customerId != null ? opts.customerId : '', customer: opts.customer || '',
      contactId: opts.contactId != null ? opts.contactId : '', contact: opts.contact || '',
      sales: opts.sales !== undefined ? opts.sales : defSales, service: opts.service || 'Chụp ảnh', price: opts.price || '',
      leadId: opts.leadId != null ? opts.leadId : null, leadPerson: opts.leadPerson || null
    };
  }
  function readForm() {
    if (!S) return;
    var v = function (id) { var el = document.getElementById(id); return el ? el.value : undefined; };
    var x;
    if ((x = v('v54d_name')) !== undefined) S.name = x;
    if ((x = v('v54d_customer')) !== undefined) S.customer = x;
    if ((x = v('v54d_sales')) !== undefined) S.sales = x;
    if ((x = v('v54d_service')) !== undefined) S.service = x;
    if ((x = v('v54d_price')) !== undefined) S.price = x;
  }
  var priceNum = function (s) { return Math.max(0, Number(String(s || '').replace(/[^\d]/g, '')) || 0); };
  function missing() {
    var out = [];
    if (!String(S.name || '').trim()) out.push('tên cơ hội');
    if (pickMode() ? !custOf(S.customerId) : !String(S.customer || '').trim()) out.push('khách hàng');
    return out;
  }
  var pickMode = function () { return !!C() && canSee('customers'); };
  var useContacts = function () { return pickMode() && canSee('contacts'); };

  var tokK = '', tokC = '';
  function pickerK() {
    var c = C(), k = custOf(S.customerId);
    return c.pickBtn(tokK, k ? k.name : '', k ? [k.type, k.city].filter(Boolean).join(' · ') : '', 'c51-pick-k', '— Chọn khách hàng —');
  }
  function pickerC() {
    var c = C(), k = custOf(S.customerId), ct = contactOf(S.contactId);
    if (ct) return c.pickBtn(tokC, ct.name, [ct.position, ct.phone || ct.email].filter(Boolean).join(' · '), 'c51-pick-c');
    if (!k) return c.pickBtn(tokC, '', '', 'c51-pick-c off', 'Chọn khách hàng trước');
    return c.pickBtn(tokC, '', '', 'c51-pick-c', c.contactsOf(k).length ? '— Chọn người liên hệ (không bắt buộc) —' : 'Chưa có liên hệ – bấm để thêm');
  }
  function registerPickers() {
    var c = C(); if (!c) return;
    tokK = c.regPick({
      title: 'Chọn khách hàng', placeholder: 'Tìm tên khách hàng, tỉnh, người liên hệ, SĐT…', createLabel: 'Tạo khách hàng mới',
      value: function () { return S ? S.customerId : ''; }, items: c.customerItems, empty: 'Chưa có khách hàng nào trong phạm vi của anh/chị.',
      pick: function (it) { var k = custOf(it.id); if (!k) return; setCustomer(k); },
      create: canWrite('customers') ? function (q) { openCustomerCreate(q); } : null
    });
    tokC = c.regPick({
      title: 'Chọn người liên hệ', placeholder: 'Tìm họ tên, chức vụ, SĐT…', createLabel: 'Thêm liên hệ',
      disabled: function () { return !custOf(S && S.customerId); }, disabledMsg: 'Chọn khách hàng trước, sau đó chọn người liên hệ của khách hàng đó',
      value: function () { return S ? S.contactId : ''; },
      items: function (q) { var k = custOf(S.customerId), arr = c.contactItems(k, q); if (arr.length && S.contactId) arr.push({ id: '', label: 'Bỏ chọn người liên hệ', sub: '', av: false, muted: true }); return arr; },
      empty: 'Khách hàng này chưa có người liên hệ.',
      pick: function (it) { var ct = it.id === '' ? null : contactOf(it.id); S.contactId = ct ? ct.id : ''; S.contact = ct ? ct.name : ''; paintPickers(); },
      create: canWrite('contacts') ? function (q) { openContactCreate(q); } : null
    });
  }
  function bestContact(k) {
    var c = C(); if (!c || !k) return null;
    var cs = c.contactsOf(k); if (!cs.length) return null;
    var L = S.leadPerson, ph = digits(L && L.phone);
    if (S.contactId) { var c0 = cs.find(function (x) { return sid(x.id) === sid(S.contactId); }); if (c0) return c0; }
    if (ph.length >= 8) { var c1 = cs.find(function (x) { return digits(x.phone) === ph; }); if (c1) return c1; }
    if (L && L.name) { var c2 = cs.find(function (x) { return low(x.name) === low(L.name); }); if (c2) return c2; }
    return cs.find(function (x) { return x.primary; }) || cs[0];
  }
  function setCustomer(k, contact) {
    var changed = sid(S.customerId) !== sid(k.id);
    S.customerId = k.id; S.customer = k.name;
    if (contact !== undefined) { S.contactId = contact ? contact.id : ''; S.contact = contact ? contact.name : ''; }
    else if (changed || !S.contactId) { S.contactId = ''; S.contact = ''; var ct = useContacts() ? bestContact(k) : null; if (ct) { S.contactId = ct.id; S.contact = ct.name; } }
    paintPickers();
  }
  function paintPickers() {
    var kb = document.querySelector('#g32-modal .v54d-k'), cb = document.querySelector('#g32-modal .v54d-c');
    if (kb) kb.innerHTML = pickerK();
    if (cb) cb.innerHTML = pickerC();
    validate();
  }
  // Hộp tạo khách hàng / thêm liên hệ (của V5.1) thay chỗ modal này → xong (hoặc Huỷ) thì mở lại đúng dữ liệu đang nhập
  function openSub(fn) { readForm(); var c = C(); if (c) c.closePop(); subOpen = true; fn(); watchSub(); }
  function watchSub() {
    var mo = new MutationObserver(function () {
      if (!subOpen) { mo.disconnect(); return; }
      if (!document.getElementById('g32-modal')) { mo.disconnect(); subOpen = false; if (S && !S.done) setTimeout(paintModal, 0); }
    });
    mo.observe(document.body, { childList: true });
  }
  function openCustomerCreate(q) {
    openSub(function () {
      var L = S.leadPerson;
      C().customerModal({ name: q || (!custOf(S.customerId) ? S.customer : '') || '', contact: L ? { name: L.name || '', phone: L.phone || '', email: L.email || '' } : null,
        onDone: function (k, ct) { subOpen = false; if (!S) return; S.customerId = k.id; S.customer = k.name; S.contactId = ''; S.contact = ''; var c2 = ct || (useContacts() ? bestContact(k) : null); if (c2) { S.contactId = c2.id; S.contact = c2.name; } paintModal(); } });
    });
  }
  function openContactCreate(q) {
    var k = custOf(S.customerId); if (!k) { notice('Chọn khách hàng trước khi thêm liên hệ'); return; }
    openSub(function () {
      var L = S.leadPerson;
      C().contactModal({ customerId: k.id, lockCustomer: true, prefill: q ? { name: q } : (L && !C().contactsOf(k).length ? { name: L.name || '', phone: L.phone || '', email: L.email || '' } : {}),
        onDone: function (ct) { subOpen = false; if (!S) return; S.contactId = ct.id; S.contact = ct.name; paintModal(); } });
    });
  }
  function opt(list, sel, empty) {
    return (empty !== undefined ? '<option value="">' + E(empty) + '</option>' : '') + list.map(function (v) { return '<option value="' + E(v) + '"' + (v === sel ? ' selected' : '') + '>' + E(v) + '</option>'; }).join('');
  }
  function paintModal() {
    if (!S) return;
    var c = C(), pm = pickMode();
    if (pm && !tokK) registerPickers();
    var lead = S.leadId != null ? (state.leads || []).find(function (l) { return sid(l.id) === sid(S.leadId); }) : null;
    var salesField;
    if (canChooseSales()) salesField = '<select class="field" id="v54d_sales">' + opt(salesChoices(), S.sales, 'Chưa giao') + '</select>';
    else salesField = '<div class="c51-locked v54d-me">' + E(S.sales || 'Chưa giao') + '</div>';
    var services = SERVICES.indexOf(S.service) >= 0 ? SERVICES : [S.service].concat(SERVICES);
    G.modal('<div class="c51-modal v54d" role="dialog" aria-labelledby="v54d_title">' +
      '<div class="between"><h2 id="v54d_title">' + ICON + ' Tạo cơ hội mới</h2><button class="ghost" onclick="v54DealCancel()" aria-label="Đóng">✕</button></div>' +
      '<p class="g32-muted v54d-sub">' + (lead ? 'Chuyển Lead <b>' + E(lead.name || '') + '</b> thành cơ hội. ' : '') + 'Nhập tên cơ hội và chọn khách hàng – sau khi tạo, ngăn chi tiết mở ra để bổ sung báo giá, dịch vụ, ghi chú.</p>' +
      '<div class="c51-grid">' +
      '<label class="c51-f full"><span>Tên cơ hội <b class="c51-req">*</b></span><input class="field" id="v54d_name" maxlength="200" autocomplete="off" value="' + E(S.name) + '" placeholder="VD: Tour 360 dự án Vạn Xuân Riverside"></label>' +
      '<div class="c51-f full"><span>Khách hàng <b class="c51-req">*</b></span>' + (pm ? '<div class="v54d-k">' + pickerK() + '</div>' : '<input class="field" id="v54d_customer" value="' + E(S.customer) + '" placeholder="Tên khách hàng / Chủ đầu tư">') + '</div>' +
      (useContacts() ? '<div class="c51-f full"><span>Người liên hệ</span><div class="v54d-c">' + pickerC() + '</div></div>' : '') +
      '<label class="c51-f"><span>Sales phụ trách</span>' + salesField + '</label>' +
      '<label class="c51-f"><span>Dịch vụ</span><select class="field" id="v54d_service">' + opt(services, S.service) + '</select></label>' +
      '<label class="c51-f full"><span>Giá trị dự kiến (VNĐ, trước VAT)</span><input class="field" id="v54d_price" inputmode="numeric" autocomplete="off" value="' + E(S.price ? priceNum(S.price).toLocaleString('vi-VN') : '') + '" placeholder="Không bắt buộc"></label>' +
      '</div>' +
      '<p class="v54d-miss" id="v54d_miss" aria-live="polite"></p>' +
      '<div class="g32-actions"><button class="ghost" onclick="v54DealCancel()">Huỷ</button><button class="btn" id="v54d_ok" disabled>Tạo mới</button></div></div>');
    var bg = document.getElementById('g32-modal');
    if (!bg) return;
    bg.classList.add('v54d-bg');
    var ok = document.getElementById('v54d_ok');
    ok.addEventListener('click', submit);
    ['v54d_name', 'v54d_customer', 'v54d_price'].forEach(function (id) {
      var el = document.getElementById(id); if (!el) return;
      el.addEventListener('input', function () { if (id === 'v54d_price') { var n = priceNum(el.value); el.value = n ? n.toLocaleString('vi-VN') : ''; } readForm(); validate(); });
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(); } });
    });
    ['v54d_sales', 'v54d_service'].forEach(function (id) { var el = document.getElementById(id); if (el) el.addEventListener('change', readForm); });
    validate();
    setTimeout(function () { var n = document.getElementById('v54d_name'); if (n && !n.value) n.focus(); }, 40);
  }
  function validate() {
    var ok = document.getElementById('v54d_ok'); if (!ok || !S) return;
    var miss = missing();
    ok.disabled = !!miss.length || S.busy || S.done;
    var m = document.getElementById('v54d_miss');
    if (m) m.textContent = miss.length ? 'Cần nhập ' + miss.join(' và ') + ' để tạo cơ hội.' : '';
  }
  window.v54DealCancel = function () { var c = C(); if (c) c.closePop(); S = null; G.closeModal(); };

  function buildDeal(S) {
    var now = new Date(), price = priceNum(S.price), svc = S.service || 'Chụp ảnh', vat = vatFor(svc);
    var d = {
      id: S.id, quote: nextQuoteNo(), name: String(S.name).trim(), customer: String(S.customer || '').trim(), sales: S.sales || '',
      status: 'Brief', service: svc, brand: 'Goku', year: String(now.getFullYear()), price: price, vat: '8', discount: 0, refund: 0,
      serviceItems: [{ id: 1, service: svc, amount: price, vat: vat }], notes: [], history: [{ at: now.toLocaleString('vi-VN'), text: 'Khởi tạo cơ hội' }],
      origin: 'Sales / Quan hệ', created: now.toISOString().slice(0, 10), createdBy: me(), createdAt: now.toISOString(), clientRequestId: S.reqId
    };
    if (pickMode()) { d.customerId = S.customerId; if (useContacts()) { d.contactId = S.contactId || ''; d.contact = S.contact || ''; } }
    if (/^mkt_/.test(role())) d.mktOwner = me();
    return d;
  }
  function submit(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (!S || S.busy || S.done) return;
    readForm();
    var miss = missing();
    if (miss.length) {
      notice('Cần nhập ' + miss.join(' và ') + ' để tạo cơ hội');
      if (!String(S.name || '').trim()) { var n = document.getElementById('v54d_name'); if (n) n.focus(); }
      else { var b = document.querySelector('#g32-modal .v54d-k .c51-pick-btn'); if (b) { b.classList.add('c51-shake'); b.click(); } else { var ci = document.getElementById('v54d_customer'); if (ci) ci.focus(); } }
      return;
    }
    S.busy = true;
    var ok = document.getElementById('v54d_ok'); if (ok) { ok.disabled = true; ok.textContent = 'Đang tạo…'; }
    var cur = S; S = null;
    try {
      // đã tạo với mã yêu cầu này (vd bấm lại sau khi mạng chập chờn) → mở bản đã có
      var existing = (state.deals || []).find(function (x) { return x && x.clientRequestId === cur.reqId; });
      var id;
      if (existing) id = existing.id;
      else if (cur.leadId != null) id = createFromLead(cur);
      else { var d = buildDeal(cur); state.deals.unshift(d); id = d.id; save(); }
      cur.done = true;
      var c = C(); if (c) c.closePop();
      G.closeModal();
      page = 'deals'; drawer = { type: 'deal', id: id };
      render();
      notice('Đã tạo cơ hội “' + String(cur.name).trim() + '” – bổ sung thông tin chi tiết trong ngăn bên phải');
    } catch (err) {
      console.error('[v54 deals]', err);
      cur.busy = false; S = cur; validate(); if (ok) ok.textContent = 'Tạo mới';
      notice('Chưa tạo được cơ hội: ' + (err && err.message || 'lỗi không xác định'));
    }
  }
  // Lead → Cơ hội: dùng luồng chuyển đổi cũ (giữ nguồn Lead, chiến dịch, Marketing phụ trách…) rồi ghi các thông tin đã chọn
  function createFromLead(cur) {
    var lead = (state.leads || []).find(function (l) { return sid(l.id) === sid(cur.leadId); });
    if (!lead || !baseConvert) throw new Error('Không tìm thấy Lead');
    baseConvert(lead.id);
    var d = (state.deals || []).find(function (x) { return sid(x.id) === sid(lead.convertedDealId); });
    if (!d) throw new Error('Luồng chuyển đổi Lead không tạo được cơ hội');
    var price = priceNum(cur.price), svc = cur.service || d.service || 'Chụp ảnh';
    d.name = String(cur.name).trim(); d.customer = String(cur.customer || '').trim(); d.sales = cur.sales || '';
    if (pickMode()) { d.customerId = cur.customerId; if (useContacts()) { d.contactId = cur.contactId || ''; d.contact = cur.contact || ''; } }
    if (price || !Array.isArray(d.serviceItems) || !d.serviceItems.length || d.service !== svc) { d.service = svc; d.price = price || Number(d.price) || 0; d.serviceItems = [{ id: 1, service: svc, amount: d.price, vat: vatFor(svc) }]; }
    d.clientRequestId = cur.reqId; if (!d.createdBy) d.createdBy = me(); if (!d.createdAt) d.createdAt = new Date().toISOString();
    save();
    return d.id;
  }

  /** Mở modal tạo cơ hội. opts: { name, customerId, customer, contactId, contact, sales, service, leadId, leadPerson } */
  function openDealModal(opts) {
    if (!canWrite('deals')) { notice('Tài khoản chưa được cấp quyền tạo cơ hội'); return; }
    // modal đang mở (bấm "+ Tạo cơ hội" lần 2, 3) → giữ nguyên, không tạo gì thêm
    if (S && document.querySelector('#g32-modal .v54d')) { var n = document.getElementById('v54d_name'); if (n) n.focus(); return; }
    S = fresh(opts);
    tokK = tokC = '';
    if (S.customerId !== '' && custOf(S.customerId)) setCustomerQuiet(custOf(S.customerId));
    paintModal();
  }
  function setCustomerQuiet(k) {
    S.customerId = k.id; S.customer = k.name;
    if (!S.contactId && useContacts()) { var ct = bestContact(k); if (ct) { S.contactId = ct.id; S.contact = ct.name; } }
  }
  G.v54.openDealModal = openDealModal;
  window.v54NewDeal = function () { openDealModal({}); };

  // ---------- thay nút "+ Tạo cơ hội" (openNew('deal')) ----------
  if (typeof window.openNew === 'function') {
    var baseOpenNew = window.openNew;
    window.openNew = function (type) {
      if (type === 'deal') { openDealModal({}); return; }
      var r = baseOpenNew.apply(this, arguments);
      // BOD tạo Lead: mặc định đứng tên Sales phụ trách
      if (type === 'lead' && EXEC.indexOf(role()) >= 0 && drawer && drawer.type === 'lead') {
        var l = (state.leads || []).find(function (x) { return x.id === drawer.id; });
        if (l && (!l.sales || l.sales === 'Marketing')) { l.sales = me(); save(); render(); }
      }
      return r;
    };
    try { openNew = window.openNew; } catch (e) {}
  }
  // ---------- "Tạo cơ hội" từ hồ sơ Khách hàng ----------
  window.v51NewDealFor = function (custId) {
    var k = custOf(custId); if (!k) { openDealModal({}); return; }
    openDealModal({ customerId: k.id, customer: k.name });
  };
  // ---------- Lead → Cơ hội ----------
  if (typeof window.convert === 'function') {
    baseConvert = window.convert;
    window.convert = function (id) {
      var lead = (state.leads || []).find(function (x) { return sid(x.id) === sid(id); });
      if (!lead) return;
      // đã chuyển đổi → luồng cũ mở cơ hội đã liên kết
      if (lead.convertedDealId && (state.deals || []).some(function (d) { return sid(d.id) === sid(lead.convertedDealId); })) return baseConvert.apply(this, arguments);
      var c = C(), k = c ? (c.custByName(String(lead.name || '').split(' – ')[0]) || c.custByName(lead.company) || c.custByName(lead.customer)) : null;
      var owner = lead.sales && lead.sales !== 'Marketing' ? lead.sales : (isSeller() ? me() : '');
      var svc = SERVICES.indexOf(lead.service) >= 0 ? lead.service : (lead.service === 'Ảnh' ? 'Chụp ảnh' : lead.service === 'Phim' ? 'Quay phim' : 'Chụp ảnh');
      openDealModal({ name: lead.name || '', customerId: k ? k.id : '', customer: k ? k.name : (lead.company || String(lead.name || '').split(' – ')[0] || ''), sales: owner, service: svc,
        leadId: lead.id, leadPerson: { name: lead.person || '', phone: lead.phone || '', email: lead.email || '' } });
    };
    try { convert = window.convert; } catch (e) {}
  }

  // =====================================================================
  // Sau mỗi lần vẽ: bộ lọc "Người phụ trách" của trang Cơ hội có cả BOD / người đang đứng tên cơ hội
  // =====================================================================
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    if (page !== 'deals') return;
    document.querySelectorAll('main .content select').forEach(function (s) {
      if (!/dealOwnerFilter/.test(s.getAttribute('onchange') || '') || s.getAttribute('data-v54')) return;
      s.setAttribute('data-v54', '1');
      var have = {}; Array.prototype.forEach.call(s.options, function (o) { have[o.value] = 1; });
      var add = (G.salesNames ? G.salesNames() : []).concat((state.deals || []).map(function (d) { return d.sales; }));
      add.forEach(function (n) { if (n && !have[n]) { have[n] = 1; var o = document.createElement('option'); o.value = o.textContent = n; s.appendChild(o); } });
      if (typeof dealOwnerFilter !== 'undefined') s.value = dealOwnerFilter;
    });
  });
})();

/* Goku CRM V5.10 · Cơ hội → Google Drive báo giá
   - Trong hồ sơ Cơ hội (mục Tài liệu): chọn mẫu báo giá → "📁 Tạo folder & báo giá" → CRM dựng file Excel theo MẪU (thư viện mẫu
     AI Báo giá V5.5), máy chủ lưu vào Drive dùng chung: <Goku - Báo giá>/<Năm>/QUOTE#### - Khách hàng - Tên cơ hội.xlsx
     và tự điền "Link báo giá" của cơ hội. Bấm lại = "↻ Cập nhật file báo giá" (cùng file, giữ link, Drive lưu phiên bản cũ).
   - Nội dung file: bản nháp AI Báo giá đang gắn cơ hội (nếu có), nếu không thì các dịch vụ & giá trị đã nhập ở cơ hội.
   - Tuỳ chọn Admin: tự tạo khi cơ hội chuyển sang bước "Báo giá".
   - Bí mật Google không bao giờ xuống trình duyệt; máy chủ kiểm tra quyền xem cơ hội. */
(function () {
  'use strict';
  var G = window.GOKU; if (!G) return;
  var server = G.mode === 'server', U = G.user || {};
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var VND = function (n) { return (Math.round(+n || 0)).toLocaleString('vi-VN') + ' đ'; };
  var safeUrl = function (u) { u = String(u || ''); return /^https:\/\/(drive|docs)\.google\.com\//.test(u) ? u : ''; };
  var CFG = { data: null, at: 0, loading: false, missing: false };
  var busy = {}, pick = {};
  function loadCfg(force) {
    if (!server || CFG.loading || CFG.missing) return;
    if (CFG.data && !force && Date.now() - CFG.at < 5 * 60 * 1000) return;
    CFG.loading = true;
    G.api('/api/gdrive/config').then(function (r) {
      CFG.loading = false; CFG.at = Date.now();
      if (r.status === 404) { CFG.missing = true; return; }
      if (r.ok) { CFG.data = r.data; paint(); }
    }).catch(function () { CFG.loading = false; });
  }
  var cfg = function () { return CFG.data || {}; };
  var dealOf = function (id) { return (state.deals || []).find(function (x) { return String(x.id) === String(id); }); };
  var Q = function () { return G.q55 || null; };
  var css = '.g510-dq{border:1px solid #d7e3fb;background:linear-gradient(180deg,#f7faff,#fff);border-radius:12px;padding:12px 14px;margin:6px 0 12px}' +
    '.g510-dq-h{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px}.g510-dq-h b{font-size:14px}' +
    '.g510-dq-file{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0;font-size:13px}.g510-dq-file a{white-space:nowrap}' +
    '.g510-dq-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}.g510-dq-row select{min-width:200px;flex:1 1 220px;max-width:360px}' +
    '.g510-dq small{color:#6b7790;display:block;margin-top:6px}.g510-dq .btn[disabled]{opacity:.6;cursor:wait}';
  (function () { try { var st = document.createElement('style'); st.id = 'g510-dq-css'; st.textContent = css; document.head.appendChild(st); } catch (e) {} })();

  function panel(d) {
    var q = Q(), c = cfg(), dq = d.driveQuote && safeUrl(d.driveQuote.link) ? d.driveQuote : null, id = String(d.id);
    var tpls = q ? q.templates() : [], cur = pick[id] || (dq && dq.templateId) || (q ? q.chosenId() : '');
    var det = q ? q.detailsFor(d) : { items: [] }, tot = q && det.items.length ? q.totals(det) : null;
    var pill = !server ? '<span class="g32-pill off">Bản offline · không kết nối Drive</span>' : CFG.missing ? '<span class="g32-pill off">Máy chủ chưa có bản V5.10</span>' : !CFG.data ? '<span class="g32-pill">Đang kiểm tra…</span>' : c.connected ? '<span class="g32-pill ok">Drive: ' + E(c.account || '') + '</span>' : '<span class="g32-pill warn">Admin chưa kết nối Google Drive</span>';
    var can = server && c.connected && c.canCreate && q;
    var h = '<div class="g510-dq" id="g510-dq" data-id="' + E(id) + '"><div class="g510-dq-h"><b>☁ Google Drive báo giá</b>' + pill + '</div>';
    if (dq) h += '<div class="g510-dq-file">📄 <b>' + E(dq.name || 'File báo giá') + '</b><a class="ghost g32-sm" href="' + E(dq.link) + '" target="_blank" rel="noopener">Mở file ↗</a>' + (safeUrl(dq.folderLink) ? '<a class="ghost g32-sm" href="' + E(dq.folderLink) + '" target="_blank" rel="noopener">📁 Mở thư mục ↗</a>' : '') + '</div>' +
      '<small style="margin-top:0">Cập nhật ' + (dq.at ? new Date(dq.at).toLocaleString('vi-VN') : '') + (dq.by ? ' · ' + E(dq.by) : '') + (dq.template ? ' · mẫu ' + E(dq.template) : '') + (dq.year ? ' · thư mục năm ' + E(dq.year) : '') + '</small>';
    if (q) h += '<div class="g510-dq-row"><select class="field" id="g510-dq-tpl" aria-label="Mẫu báo giá" onchange="g510DQPick(\'' + E(id) + '\',this.value)">' +
      tpls.map(function (t) { var over = t.max && det.items.length > t.max; return '<option value="' + E(t.id) + '"' + (t.id === cur ? ' selected' : '') + (over ? ' disabled' : '') + '>' + E(t.name) + (t.system ? ' (hệ thống)' : '') + (over ? ' – quá ' + t.max + ' dòng' : '') + '</option>'; }).join('') + '</select>' +
      (can ? '<button class="btn" id="g510-dq-go"' + (busy[id] ? ' disabled' : '') + ' onclick="g510DQ(\'' + E(id) + '\')">' + (busy[id] ? 'Đang lưu lên Drive…' : dq ? '↻ Cập nhật file báo giá' : '📁 Tạo folder & báo giá') + '</button>' : '') +
      '<button class="ghost" onclick="g510DQDown(\'' + E(id) + '\')">⬇ Tải Excel</button></div>';
    h += '<small>' + (det.source === 'draft' ? 'Nội dung: bản nháp AI Báo giá của cơ hội này (' + det.items.length + ' hạng mục)' : det.items.length ? 'Nội dung: ' + det.items.length + ' dịch vụ / giá trị đã nhập ở cơ hội' : 'Cơ hội chưa có hạng mục / giá trị – file chỉ điền thông tin khách hàng, Quote') + (tot ? ' · sau VAT ' + VND(tot.total) : '') + '. ' +
      (server && CFG.data && !c.connected ? (U.role === 'admin' ? '<a href="#" onclick="goto(\'settings\');return false">Kết nối Google Drive trong Cấu hình →</a>' : 'Nhờ Admin kết nối Google Drive trong Cấu hình hệ thống.') : can ? 'Lưu vào: ' + E(c.rootName || 'Goku - Báo giá') + ' / ' + (dq && dq.year ? E(dq.year) : new Date().getFullYear()) + (c.perQuote ? ' / ' + E(d.quote || '') + ' - …' : '') + '.' : '') + '</small></div>';
    var fl = (state.resourceLinks && safeUrl(state.resourceLinks.quoteFolder)) || safeUrl(c.rootLink);
    if (fl) h += '<div class="g510-dq-row"><a class="btn" href="' + E(fl) + '" target="_blank" rel="noopener">📂 Mở thư mục báo giá</a></div><small>Chưa tạo tự động được? Mở thư mục, tự tạo file báo giá rồi dán link vào ô "Link báo giá" bên dưới.</small>';
    return h;
  }
  function paint() {
    if (!drawer || drawer.type !== 'deal') return;
    var d = dealOf(drawer.id); if (!d) return;
    var el = document.getElementById('g510-dq');
    if (el) { if (el.getAttribute('data-id') === String(d.id)) el.outerHTML = panel(d); return; }
    var inp = document.getElementById('dv_quotationDoc'), box = inp && inp.closest('.drawer'); if (!box) return;
    var sec = null; box.querySelectorAll('h3').forEach(function (h) { if (!sec && /^Tài liệu/.test(h.textContent.trim())) sec = h; });
    var tmp = document.createElement('div'); tmp.innerHTML = panel(d);
    if (sec) sec.parentNode.insertBefore(tmp.firstChild, sec.nextSibling);
    else { var fld = inp.closest('label,div'); (fld && fld.parentNode ? fld.parentNode : box).appendChild(tmp.firstChild); }
  }
  window.g510DQPick = function (id, v) { pick[String(id)] = v; };

  function toB64(blob) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(',')[1] || ''); }; r.onerror = function () { rej(r.error || new Error('Không đọc được tệp')); }; r.readAsDataURL(blob); }); }
  var errMsg = function (e) { return (e && e.message) || String(e || 'Lỗi không xác định'); };
  async function build(d, tplId) {
    var q = Q(); if (!q) throw new Error('Chưa tải modul AI Báo giá (mẫu báo giá).');
    var det = q.detailsFor(d);
    return Object.assign(await q.build(tplId || q.chosenId(), det), { det: det });
  }
  /** Tạo / cập nhật file báo giá trên Drive. opts.auto = chạy tự động khi chuyển bước (không hỏi). */
  async function run(id, tplId, opts) {
    opts = opts || {}; id = String(id);
    var d = dealOf(id); if (!d || busy[id]) return;
    var c = cfg(), q = Q();
    if (!server || !c.connected) { if (!opts.auto) notice(server ? 'Google Drive chưa được Admin kết nối (Cấu hình hệ thống → Google Drive báo giá).' : 'Bản offline không kết nối Google Drive – dùng nút Tải Excel.'); return; }
    if (!q) { notice('Chưa tải modul AI Báo giá – không dựng được file theo mẫu.'); return; }
    tplId = tplId || pick[id] || q.chosenId();
    var det = q.detailsFor(d), dq = d.driveQuote && d.driveQuote.fileId ? d.driveQuote : null, setLink = false;
    if (!opts.auto) {
      if (dq && !(await G.ask('Thay nội dung file "' + (dq.name || 'báo giá') + '" trên Drive bằng bản mới theo mẫu đã chọn?\nLink báo giá giữ nguyên; Drive vẫn lưu bản cũ trong "Lịch sử phiên bản".', { title: 'Cập nhật file báo giá', ok: 'Cập nhật' }))) return;
      if (!det.items.length && !(await G.ask('Cơ hội chưa có hạng mục / giá trị. Vẫn tạo file báo giá (chỉ điền khách hàng, Quote, Sales) để Sales hoàn thiện trên Drive?', { title: 'Tạo file báo giá trống', ok: 'Vẫn tạo' }))) return;
      var old = String(d.quotationDoc || '').trim();
      if (old && !dq && !/(drive|docs)\.google\.com/.test(old)) setLink = !!(await G.ask('Cơ hội đang có Link báo giá khác:\n' + old + '\n\nThay bằng link file trên Google Drive?', { title: 'Link báo giá', ok: 'Thay link', cancel: 'Giữ link cũ' }));
    }
    busy[id] = true; paint();
    try {
      var out = await build(d, tplId), b64 = await toB64(out.blob);
      var r = await G.api('/api/gdrive/deals/' + encodeURIComponent(id) + '/quote', { method: 'POST', body: { file: b64, template: out.template, setLink: setLink } });
      if (!r.ok) throw new Error((r.data && r.data.error) || ('Lỗi ' + r.status));
      var x = r.data;
      d.driveQuote = { fileId: x.file && x.file.fileId, name: x.name, link: x.link, folderLink: x.folderLink, year: x.year, template: out.template, templateId: out.templateId, at: new Date().toISOString(), by: U.name || '' };
      if (x.linkSet) d.quotationDoc = x.link;
      d.quoteIssued = true;
      busy[id] = false;
      try { render(); } catch (e) {}
      notice((x.updated ? 'Đã cập nhật' : x.recreated ? 'File cũ đã bị xoá trên Drive – đã tạo lại' : 'Đã tạo') + ' file báo giá trên Google Drive: ' + x.name + (x.linkSet ? ' · đã điền Link báo giá' : '') + (out.labels && out.labels.length ? ' · tự điền theo nhãn: ' + out.labels.map(function (k) { return LBL[k] || k; }).join(', ') : '') + (out.unknown && out.unknown.length ? ' · ô giữ chỗ lạ để trống: ' + out.unknown.join(', ') : ''));
    } catch (e) { busy[id] = false; paint(); notice('Chưa lưu được lên Google Drive: ' + errMsg(e)); }
  }
  var LBL = { khach_hang: 'khách hàng', du_an: 'dự án', dich_vu: 'dịch vụ', sales: 'Sales phụ trách', ma_bao_gia: 'số báo giá', ngay: 'ngày', dia_diem: 'địa điểm', nguoi_lien_he: 'người liên hệ', sales_sdt: 'SĐT Sales', sales_email: 'email Sales' };
  window.g510DQ = function (id) { run(id, pick[String(id)]); };
  window.g510DQDown = async function (id) {
    var d = dealOf(id); if (!d) return;
    try {
      var out = await build(d, pick[String(id)]), a = document.createElement('a'), url = URL.createObjectURL(out.blob);
      a.href = url; a.download = String((d.quote || 'BaoGia') + ' - ' + (d.customer || '') + ' - ' + (d.name || '')).replace(/[\\/:*?"<>|#%]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 170) + '.xlsx';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 15000);
      notice('Đã tải file báo giá theo mẫu "' + out.template + '"');
    } catch (e) { notice('Không tạo được file Excel: ' + errMsg(e)); }
  };
  G.v510Q = { run: run, ready: function () { var c = cfg(); return !!(server && c.connected && c.canCreate); }, reload: function () { loadCfg(true); } };

  // Tuỳ chọn Admin: tự tạo file khi cơ hội chuyển sang bước "Báo giá"
  if (typeof window.v19Transition === 'function') {
    var _tr = window.v19Transition;
    window.v19Transition = function (id, next) {
      var d = dealOf(id), before = d && d.status;
      var res = _tr.apply(this, arguments);
      try {
        d = dealOf(id);
        if (d && before !== 'Báo giá' && d.status === 'Báo giá' && !(d.driveQuote && d.driveQuote.fileId) && cfg().auto && G.v510Q.ready() && Q())
          setTimeout(function () { run(d.id, null, { auto: true }); }, 300);
      } catch (e) {}
      return res;
    };
  }

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    if (!drawer || drawer.type !== 'deal') return;
    loadCfg(); paint();
  });
  // V5.15: ai làm báo giá do máy chủ quyết theo Phân quyền dữ liệu ở Cơ hội (canCreate) – không còn danh sách vai trò cố định
  if (server) loadCfg();
})();
