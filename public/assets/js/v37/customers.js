/* Goku CRM V3.7 · Khách hàng & Người liên hệ
   - Mỗi Người liên hệ thuộc về một Khách hàng (customerId); một Khách hàng có nhiều Người liên hệ.
   - Sửa đầy đủ thông tin ngay trong hồ sơ; đổi tên khách hàng tự cập nhật Cơ hội và Liên hệ liên quan.
   - Danh sách đã được máy chủ lọc theo phạm vi dữ liệu của tài khoản. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server', U = G.user || {};
  var E = G.esc;
  var low = function (s) { return String(s || '').trim().toLowerCase(); };
  var uid = function () { return Date.now() + Math.floor(Math.random() * 1000); };
  var custFilter = { q: '', owner: '' }, contFilter = { q: '', customer: '' };
  var pendingNew = null; // bản ghi vừa bấm Thêm nhưng chưa Lưu → Đóng thì bỏ

  function ensure() {
    state.customers = Array.isArray(state.customers) ? state.customers : [];
    state.contacts = Array.isArray(state.contacts) ? state.contacts : [];
    var changed = false;
    // Gắn Người liên hệ cũ (chỉ có tên công ty) vào đúng Khách hàng
    state.contacts.forEach(function (c) {
      if (c.customerId) return;
      var k = state.customers.find(function (x) { return low(x.name) === low(c.company); });
      if (k) { c.customerId = k.id; changed = true; }
    });
    state.customers.forEach(function (c) { if (!Array.isArray(c.brands)) { c.brands = ['Goku']; changed = true; } });
    return changed;
  }
  var me = function () { return G.me ? G.me() : (U.name || ''); };
  function people() {
    // Người có thể được giao phụ trách khách hàng: Sales, Sales Director, Account, Marketing
    var lv = G.scopeLevel ? G.scopeLevel('customers') : 'all';
    var list = (G.users || []).filter(function (u) { return /^(sales|sales_director|account_|mkt_)/.test(u.role); });
    if (lv === 'team') list = list.filter(function (u) { return u.id === U.id || (!U.team || u.team === U.team); });
    var names = list.map(function (u) { return u.name; });
    if (!server) names = (state.sales || []).filter(function (s) { return s !== 'Tất cả Sales'; });
    if (names.indexOf(me()) < 0 && me()) names.unshift(me());
    return names;
  }
  var ownerOf = function (c) { return c.owner || c.sales || ''; };
  var contactsOf = function (cust) { return state.contacts.filter(function (x) { return String(x.customerId) === String(cust.id) || (!x.customerId && low(x.company) === low(cust.name)); }); };
  var dealsOf = function (cust) { return (state.deals || []).filter(function (d) { return String(d.customerId) === String(cust.id) || low(d.customer) === low(cust.name); }); };
  var custName = function (contact) { var k = state.customers.find(function (x) { return String(x.id) === String(contact.customerId); }); return k ? k.name : (contact.company || ''); };
  function opt(list, sel, empty) { return (empty !== undefined ? '<option value="">' + E(empty) + '</option>' : '') + list.map(function (v) { var val = Array.isArray(v) ? v[0] : v, lab = Array.isArray(v) ? v[1] : v; return '<option value="' + E(val) + '"' + (String(val) === String(sel) ? ' selected' : '') + '>' + E(lab) + '</option>'; }).join(''); }
  var canChooseOwner = function () { var lv = G.scopeLevel ? G.scopeLevel('customers') : 'all'; return lv !== 'own'; };

  // ---------- Danh sách ----------
  function customersList() {
    var q = low(custFilter.q);
    var arr = state.customers.filter(function (c) {
      if (custFilter.owner && ownerOf(c) !== custFilter.owner) return false;
      return !q || [c.name, c.city, c.region, c.type, ownerOf(c), c.phone, c.email].join(' ').toLowerCase().indexOf(q) >= 0;
    });
    var owners = Array.from(new Set(state.customers.map(ownerOf).filter(Boolean)));
    return '<div class="hrow"><div><h1 class="title">Khách hàng</h1><p class="sub">Chủ đầu tư, đối tác và người liên hệ của từng khách hàng</p></div><button class="btn" onclick="v37NewCustomer()">＋ Thêm khách hàng</button></div>' +
      '<div class="card" style="margin-top:20px"><div class="tools"><input class="field" id="v37-cq" value="' + E(custFilter.q) + '" placeholder="Tìm tên, tỉnh, người phụ trách…" oninput="v37CustSearch(this.value)">' +
      (owners.length > 1 ? '<select class="field" onchange="v37CustOwner(this.value)">' + opt(owners, custFilter.owner, 'Tất cả người phụ trách') + '</select>' : '') + '<span class="legend">' + arr.length + ' khách hàng</span></div>' +
      '<div class="tblwrap" style="margin-top:18px"><table class="tbl"><thead><tr><th>STT</th><th>Khách hàng</th><th>Tỉnh/Thành phố</th><th>Thương hiệu</th><th>Phụ trách</th><th>Người liên hệ</th><th>Cơ hội</th></tr></thead><tbody>' +
      (arr.length ? arr.map(function (c, i) {
        var cs = contactsOf(c), ds = dealsOf(c), main = cs.find(function (x) { return x.primary; }) || cs[0];
        return '<tr class="click" onclick="openRecord(\'customer\',' + JSON.stringify(c.id).replace(/"/g, '&quot;') + ')"><td>' + (i + 1) + '</td><td><strong>' + E(c.name) + '</strong><div class="legend">' + E(c.type || '') + '</div></td><td>' + E(c.city || '—') + '<div class="legend">' + E(c.region || '') + '</div></td><td>' + (c.brands || []).map(function (b) { return '<span class="tag ' + (b === 'Kame' ? 'gold' : 'green') + '">' + E(b) + '</span>'; }).join(' ') + '</td><td>' + E(ownerOf(c) || '—') + '</td><td>' + (main ? '<b>' + E(main.name) + '</b><div class="legend">' + E(main.phone || main.email || '') + (cs.length > 1 ? ' · +' + (cs.length - 1) + ' người' : '') + '</div>' : '<span class="legend">Chưa có</span>') + '</td><td>' + ds.length + '</td></tr>';
      }).join('') : '<tr><td colspan="7" class="legend" style="text-align:center;padding:30px">Chưa có khách hàng nào trong phạm vi của anh/chị.</td></tr>') +
      '</tbody></table></div></div>';
  }
  function contactsList() {
    var q = low(contFilter.q);
    var arr = state.contacts.filter(function (c) {
      if (contFilter.customer && String(c.customerId) !== String(contFilter.customer)) return false;
      return !q || [c.name, custName(c), c.department, c.position, c.phone, c.email].join(' ').toLowerCase().indexOf(q) >= 0;
    });
    var orphan = state.contacts.filter(function (c) { return !c.customerId; }).length;
    return '<div class="hrow"><div><h1 class="title">Người liên hệ</h1><p class="sub">Mỗi người liên hệ thuộc một khách hàng</p></div><button class="btn" onclick="v37NewContact()">＋ Thêm liên hệ</button></div>' +
      (orphan ? '<div class="v37-warn">⚠ ' + orphan + ' người liên hệ chưa gắn khách hàng. Mở từng người để chọn khách hàng.</div>' : '') +
      '<div class="card" style="margin-top:20px"><div class="tools"><input class="field" value="' + E(contFilter.q) + '" placeholder="Tìm họ tên, khách hàng, điện thoại…" oninput="v37ContSearch(this.value)">' +
      '<select class="field" onchange="v37ContCustomer(this.value)">' + opt(state.customers.map(function (c) { return [c.id, c.name]; }), contFilter.customer, 'Tất cả khách hàng') + '</select><span class="legend">' + arr.length + ' người</span></div>' +
      '<div class="tblwrap" style="margin-top:18px"><table class="tbl"><thead><tr><th>STT</th><th>Người liên hệ</th><th>Khách hàng</th><th>Phòng ban</th><th>Chức danh</th><th>Điện thoại</th><th>Email</th></tr></thead><tbody>' +
      (arr.length ? arr.map(function (c, i) {
        return '<tr class="click" onclick="openRecord(\'contact\',' + JSON.stringify(c.id).replace(/"/g, '&quot;') + ')"><td>' + (i + 1) + '</td><td><strong>' + E(c.name) + '</strong>' + (c.primary ? ' <span class="tag green">Chính</span>' : '') + '</td><td>' + (c.customerId ? E(custName(c)) : '<span class="tag gold">Chưa gắn</span> ' + E(c.company || '')) + '</td><td>' + E(c.department || '') + '</td><td>' + E(c.position || '') + '</td><td>' + E(c.phone || '') + '</td><td>' + E(c.email || '') + '</td></tr>';
      }).join('') : '<tr><td colspan="7" class="legend" style="text-align:center;padding:30px">Chưa có người liên hệ nào trong phạm vi của anh/chị.</td></tr>') +
      '</tbody></table></div></div>';
  }
  window.customersPage = function () { if (ensure()) save(); return page === 'contacts' ? contactsList() : customersList(); };
  try { customersPage = window.customersPage; } catch (e) {}
  var keepFocus = function (id) { setTimeout(function () { var el = document.getElementById(id) || document.querySelector('main .tools input'); if (el) { el.focus(); var v = el.value; el.value = ''; el.value = v; } }, 0); };
  window.v37CustSearch = function (v) { custFilter.q = v; render(); keepFocus('v37-cq'); };
  window.v37CustOwner = function (v) { custFilter.owner = v; render(); };
  window.v37ContSearch = function (v) { contFilter.q = v; render(); keepFocus(); };
  window.v37ContCustomer = function (v) { contFilter.customer = v; render(); };

  // ---------- Hồ sơ Khách hàng ----------
  var CUST_FIELDS = [['name', 'Tên khách hàng / Chủ đầu tư', 'full'], ['type', 'Phân loại', ''], ['taxCode', 'Mã số thuế', ''], ['city', 'Tỉnh / Thành phố', ''], ['region', 'Khu vực', ''], ['phone', 'Điện thoại', ''], ['email', 'Email', ''], ['address', 'Địa chỉ', 'full'], ['website', 'Website', 'full'], ['note', 'Ghi chú', 'full']];
  var CONT_FIELDS = [['name', 'Họ tên', ''], ['position', 'Chức danh', ''], ['department', 'Phòng ban', ''], ['phone', 'Số điện thoại', ''], ['email', 'Email', ''], ['zalo', 'Zalo', ''], ['note', 'Ghi chú', 'full']];
  var field = function (pfx, f, val) {
    var id = pfx + f[0];
    if (f[0] === 'type') return '<div><label>' + f[1] + '</label><select class="field" id="' + id + '">' + opt(['Chủ đầu tư', 'Đơn vị phát triển', 'Đơn vị phân phối', 'Tổng thầu / Thiết kế', 'Agency / Đối tác', 'Khác'], val || 'Chủ đầu tư') + '</select></div>';
    if (f[0] === 'region') return '<div><label>' + f[1] + '</label><select class="field" id="' + id + '">' + opt(['Miền Bắc', 'Miền Trung', 'Miền Nam', 'Nước ngoài'], val || 'Miền Nam') + '</select></div>';
    if (f[0] === 'note') return '<div class="full"><label>' + f[1] + '</label><textarea class="field" id="' + id + '" rows="2">' + E(val || '') + '</textarea></div>';
    return '<div class="' + f[2] + '"><label>' + f[1] + '</label><input class="field" id="' + id + '" value="' + E(val || '') + '"></div>';
  };
  function ownerSelect(id, cur) {
    if (!canChooseOwner()) return '<div><label>Phụ trách</label><input class="field" value="' + E(cur || me()) + '" disabled></div>';
    var list = people(); if (cur && list.indexOf(cur) < 0) list.unshift(cur);
    return '<div><label>Phụ trách</label><select class="field" id="' + id + '">' + opt(list, cur || me(), 'Chưa giao') + '</select></div>';
  }
  function customerDrawer(id) {
    var d = state.customers.find(function (x) { return String(x.id) === String(id); }); if (!d) return '';
    var cs = contactsOf(d), ds = dealsOf(d);
    return '<div class="drawerbg"><aside class="drawer v37-drawer"><div class="between"><div><div class="legend">HỒ SƠ KHÁCH HÀNG</div><h2>' + E(d.name) + '</h2></div><button class="ghost" onclick="closeDrawer()">✕</button></div>' +
      '<h3 class="v37-h">Thông tin khách hàng</h3><div class="formgrid">' + CUST_FIELDS.map(function (f) { return field('v37c_', f, d[f[0]]); }).join('') + ownerSelect('v37c_owner', ownerOf(d)) +
      '<div><label>Thương hiệu</label><p style="margin:8px 0"><label><input type="checkbox" id="v37c_goku" ' + ((d.brands || []).indexOf('Goku') >= 0 ? 'checked' : '') + '> Goku</label>　<label><input type="checkbox" id="v37c_kame" ' + ((d.brands || []).indexOf('Kame') >= 0 ? 'checked' : '') + '> Kame</label></p></div></div>' +
      '<div class="btnrow"><button class="btn" onclick="v37SaveCustomer(' + JSON.stringify(d.id).replace(/"/g, '&quot;') + ')">Lưu thông tin</button>' + (ds.length ? '' : '<button class="ghost danger" onclick="v37DeleteCustomer(' + JSON.stringify(d.id).replace(/"/g, '&quot;') + ')">Xoá khách hàng</button>') + '</div>' +
      '<div class="between" style="margin-top:26px"><h3 class="v37-h" style="margin:0">Người liên hệ (' + cs.length + ')</h3><button class="ghost" onclick="v37NewContact(' + JSON.stringify(d.id).replace(/"/g, '&quot;') + ')">＋ Thêm người liên hệ</button></div>' +
      '<div class="v37-list">' + (cs.length ? cs.map(function (c) {
        return '<div class="v37-item" onclick="openRecord(\'contact\',' + JSON.stringify(c.id).replace(/"/g, '&quot;') + ')"><div><b>' + E(c.name) + '</b>' + (c.primary ? ' <span class="tag green">Liên hệ chính</span>' : '') + '<div class="legend">' + E([c.position, c.department].filter(Boolean).join(' · ') || 'Chưa có chức danh') + '</div></div><div class="legend" style="text-align:right">' + E(c.phone || '') + '<br>' + E(c.email || '') + '</div></div>';
      }).join('') : '<p class="legend">Chưa có người liên hệ. Bấm “Thêm người liên hệ”.</p>') + '</div>' +
      '<h3 class="v37-h" style="margin-top:26px">Cơ hội (' + ds.length + ')</h3><div class="v37-list">' + (ds.length ? ds.map(function (x) {
        return '<div class="v37-item" onclick="page=\'deals\';drawer={type:\'deal\',id:' + JSON.stringify(x.id).replace(/"/g, '&quot;') + '};render()"><div><b>' + E(x.quote ? x.quote + ' · ' : '') + E(x.name) + '</b><div class="legend">' + E(x.sales || 'Chưa giao') + '</div></div><div style="text-align:right"><span class="tag">' + E(x.status) + '</span><div class="legend">' + money(x.price) + '</div></div></div>';
      }).join('') : '<p class="legend">Chưa có cơ hội với khách hàng này.</p>') + '</div></aside></div>';
  }
  function contactDrawer(id) {
    var c = state.contacts.find(function (x) { return String(x.id) === String(id); }); if (!c) return '';
    var custs = state.customers.map(function (k) { return [k.id, k.name]; });
    return '<div class="drawerbg"><aside class="drawer v37-drawer"><div class="between"><div><div class="legend">NGƯỜI LIÊN HỆ</div><h2>' + E(c.name) + '</h2></div><button class="ghost" onclick="closeDrawer()">✕</button></div>' +
      '<div class="formgrid"><div class="full"><label>Thuộc khách hàng <b style="color:#c0392b">*</b></label><select class="field" id="v37p_customerId">' + opt(custs, c.customerId, '— Chọn khách hàng —') + '</select>' +
      (!c.customerId && c.company ? '<div class="legend">Tên công ty cũ: ' + E(c.company) + ' · <a href="#" onclick="event.preventDefault();v37CustomerFromContact(' + JSON.stringify(c.id).replace(/"/g, '&quot;') + ')">Tạo khách hàng “' + E(c.company) + '”</a></div>' : '') + '</div>' +
      CONT_FIELDS.map(function (f) { return field('v37p_', f, c[f[0]]); }).join('') +
      '<div class="full"><label><input type="checkbox" id="v37p_primary" ' + (c.primary ? 'checked' : '') + '> Liên hệ chính của khách hàng</label></div></div>' +
      '<div class="btnrow"><button class="btn" onclick="v37SaveContact(' + JSON.stringify(c.id).replace(/"/g, '&quot;') + ')">Lưu thông tin</button>' +
      (c.customerId ? '<button class="ghost" onclick="openRecord(\'customer\',' + JSON.stringify(c.customerId).replace(/"/g, '&quot;') + ')">Mở khách hàng →</button>' : '') +
      '<button class="ghost danger" onclick="v37DeleteContact(' + JSON.stringify(c.id).replace(/"/g, '&quot;') + ')">Xoá</button></div></aside></div>';
  }
  var baseDrawProfile = window.drawProfileDrawer;
  window.drawProfileDrawer = function (type, id) { ensure(); return type === 'customer' ? customerDrawer(id) : type === 'contact' ? contactDrawer(id) : (baseDrawProfile ? baseDrawProfile(type, id) : ''); };
  try { drawProfileDrawer = window.drawProfileDrawer; } catch (e) {}
  var baseOpen = window.openRecord;
  window.openRecord = function (type, id) {
    if ((type === 'customer' || type === 'contact') && !id) { if (type === 'customer') v37NewCustomer(); else v37NewContact(); return; }
    if (type === 'customer' || type === 'contact') { drawer = { type: type, id: id }; render(); return; }
    return baseOpen.apply(this, arguments);
  };
  try { openRecord = window.openRecord; } catch (e) {}

  // ---------- Thêm / Lưu / Xoá ----------
  window.v37NewCustomer = function () {
    var rec = { id: uid(), name: 'Khách hàng mới', type: 'Chủ đầu tư', city: '', region: 'Miền Nam', address: '', website: '', brands: ['Goku'], owner: me(), createdAt: new Date().toISOString() };
    state.customers.unshift(rec); pendingNew = { list: 'customers', id: rec.id }; page = 'customers'; drawer = { type: 'customer', id: rec.id }; render();
    setTimeout(function () { var el = document.getElementById('v37c_name'); if (el) { el.focus(); el.select(); } }, 30);
  };
  window.v37NewContact = function (customerId) {
    var k = customerId ? state.customers.find(function (x) { return String(x.id) === String(customerId); }) : null;
    var rec = { id: uid(), name: 'Người liên hệ mới', customerId: k ? k.id : '', company: k ? k.name : '', department: '', position: '', phone: '', email: '', owner: me(), primary: k ? !contactsOf(k).length : false, createdAt: new Date().toISOString() };
    state.contacts.unshift(rec); pendingNew = { list: 'contacts', id: rec.id, back: k ? k.id : null }; drawer = { type: 'contact', id: rec.id }; render();
    setTimeout(function () { var el = document.getElementById('v37p_name'); if (el) { el.focus(); el.select(); } }, 30);
  };
  var val = function (id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : undefined; };
  window.v37SaveCustomer = function (id) {
    var d = state.customers.find(function (x) { return String(x.id) === String(id); }); if (!d) return;
    var name = val('v37c_name');
    if (!name) { notice('Nhập tên khách hàng'); return; }
    var dup = state.customers.find(function (x) { return x !== d && low(x.name) === low(name); });
    if (dup) { notice('Đã có khách hàng “' + dup.name + '”'); return; }
    var old = d.name;
    CUST_FIELDS.forEach(function (f) { var v = val('v37c_' + f[0]); if (v !== undefined) d[f[0]] = v; });
    var o = val('v37c_owner'); if (o !== undefined) d.owner = o;
    d.brands = ['Goku', 'Kame'].filter(function (b) { var el = document.getElementById('v37c_' + b.toLowerCase()); return el && el.checked; });
    d.updatedAt = new Date().toISOString(); d.updatedBy = me();
    if (old && old !== name) {
      (state.deals || []).forEach(function (x) { if (low(x.customer) === low(old)) { x.customer = name; x.customerId = d.id; } });
      state.contacts.forEach(function (x) { if (String(x.customerId) === String(d.id) || low(x.company) === low(old)) { x.company = name; x.customerId = d.id; } });
      (state.contracts || []).forEach(function (x) { if (low(x.customer) === low(old)) x.customer = name; });
    }
    pendingNew = null; save(); render(); notice('Đã lưu khách hàng ' + name);
  };
  window.v37SaveContact = function (id) {
    var c = state.contacts.find(function (x) { return String(x.id) === String(id); }); if (!c) return;
    var cid = val('v37p_customerId');
    if (!cid) { notice('Chọn khách hàng mà người liên hệ này thuộc về'); var s = document.getElementById('v37p_customerId'); if (s) s.focus(); return; }
    if (!val('v37p_name')) { notice('Nhập họ tên người liên hệ'); return; }
    var k = state.customers.find(function (x) { return String(x.id) === String(cid); });
    CONT_FIELDS.forEach(function (f) { var v = val('v37p_' + f[0]); if (v !== undefined) c[f[0]] = v; });
    c.customerId = k ? k.id : cid; c.company = k ? k.name : c.company;
    var p = document.getElementById('v37p_primary'); c.primary = !!(p && p.checked);
    if (c.primary) state.contacts.forEach(function (x) { if (x !== c && String(x.customerId) === String(c.customerId) && x.primary) x.primary = false; });
    c.updatedAt = new Date().toISOString(); c.updatedBy = me();
    pendingNew = null; save(); render(); notice('Đã lưu người liên hệ ' + c.name);
  };
  window.v37CustomerFromContact = function (id) {
    var c = state.contacts.find(function (x) { return String(x.id) === String(id); }); if (!c || !c.company) return;
    var k = state.customers.find(function (x) { return low(x.name) === low(c.company); });
    if (!k) { k = { id: uid(), name: c.company, type: 'Chủ đầu tư', city: '', region: 'Miền Nam', brands: ['Goku'], owner: me(), createdAt: new Date().toISOString() }; state.customers.unshift(k); }
    c.customerId = k.id; save(); render(); notice('Đã gắn vào khách hàng ' + k.name);
  };
  var ask = function (msg, cb) { if (G.ask) G.ask(msg, { ok: 'Xoá', danger: true }).then(function (y) { if (y) cb(); }); else if (confirm(msg)) cb(); };
  window.v37DeleteCustomer = function (id) {
    var d = state.customers.find(function (x) { return String(x.id) === String(id); }); if (!d) return;
    if (dealsOf(d).length) { notice('Khách hàng đã có cơ hội, không xoá được'); return; }
    var cs = contactsOf(d);
    ask('Xoá khách hàng “' + d.name + '”' + (cs.length ? ' và ' + cs.length + ' người liên hệ' : '') + '?', function () {
      state.customers = state.customers.filter(function (x) { return x !== d; });
      state.contacts = state.contacts.filter(function (x) { return cs.indexOf(x) < 0; });
      drawer = null; save(); render(); notice('Đã xoá khách hàng');
    });
  };
  window.v37DeleteContact = function (id) {
    var c = state.contacts.find(function (x) { return String(x.id) === String(id); }); if (!c) return;
    ask('Xoá người liên hệ “' + c.name + '”?', function () {
      var back = c.customerId;
      state.contacts = state.contacts.filter(function (x) { return x !== c; });
      drawer = back && page === 'customers' ? { type: 'customer', id: back } : null; save(); render(); notice('Đã xoá người liên hệ');
    });
  };
  // Lưu khi đóng ngăn kéo cũ (01-core) không còn dùng cho khách hàng/liên hệ: chỉ lưu khi bấm "Lưu"
  if (typeof window.closeDrawer === 'function') {
    var baseClose = window.closeDrawer;
    window.closeDrawer = function () {
      if (drawer && (drawer.type === 'customer' || drawer.type === 'contact')) {
        var back = null;
        if (pendingNew && String(pendingNew.id) === String(drawer.id)) { state[pendingNew.list] = state[pendingNew.list].filter(function (x) { return String(x.id) !== String(pendingNew.id); }); back = pendingNew.back; pendingNew = null; }
        drawer = back ? { type: 'customer', id: back } : null; render(); return;
      }
      return baseClose.apply(this, arguments);
    };
    try { closeDrawer = window.closeDrawer; } catch (e) {}
  }
})();
