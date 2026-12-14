/* Goku CRM V4.0 · Cấu hình theo thẻ & Phân quyền dữ liệu chi tiết
   - Trang Cấu hình của Admin chia thẻ: Tài khoản & nhân sự · Phân quyền dữ liệu · Ứng dụng & thông báo · Tích hợp & AI · Hệ thống.
   - Phân quyền dữ liệu (máy chủ thực thi):
       Theo vai trò    – mỗi phân hệ: Không xem / Của mình / Cả phòng / Toàn bộ, kèm tuỳ chọn "chỉ xem" (không thêm/sửa/xoá);
                         sửa / xoá Lead người khác giao; dạng "Việc cần làm" nhắc việc.
       Theo nhân viên  – ghi đè riêng từng người cho từng phân hệ (ưu tiên cao nhất), để trống = theo vai trò. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server', U = G.user || {};
  var E = G.esc || function (s) { return String(s == null ? '' : s); };
  var ROLE_ORDER = ['bod', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff', 'account_lead', 'account_staff', 'production_lead', 'production', 'project_admin', 'accountant'];
  var DEFAULT_POLICY = { sales: 'approval', mkt_staff: 'approval', account_staff: 'approval' };
  var OPTS = [['none', 'Không xem'], ['own-ro', 'Của mình · chỉ xem'], ['own', 'Của mình'], ['team-ro', 'Cả phòng · chỉ xem'], ['team', 'Cả phòng'], ['all-ro', 'Toàn bộ · chỉ xem'], ['all', 'Toàn bộ']];
  var LBL = {}; OPTS.forEach(function (o) { LBL[o[0]] = o[1]; });
  var clone = function (o) { return JSON.parse(JSON.stringify(o || {})); };
  var V = { view: 'role', q: '', role: '', draft: null, dirty: false };
  var isAdmin = function () { return server ? U.role === 'admin' : (state.v2Role || 'admin') === 'admin'; };

  // ---- Bản demo ngoại tuyến: dựng sẵn danh mục phân quyền (giống máy chủ) để xem thử & cấu hình thử ----
  if (!server) {
    var MODS = ['leads', 'deals', 'customers', 'contacts', 'tasks', 'contracts', 'receipts', 'projects', 'zalo', 'marketing'];
    var row = function (lv, over) { var o = {}; MODS.forEach(function (m) { o[m] = (over && over[m]) || (m === 'marketing' ? 'none' : lv); }); return o; };
    G.scopeMeta = G.scopeMeta || {
      modules: MODS,
      labels: { leads: 'Lead Marketing', deals: 'Cơ hội', customers: 'Khách hàng', contacts: 'Người liên hệ', tasks: 'Việc cần làm', contracts: 'Hợp đồng', receipts: 'Phiếu thu', projects: 'Dự án', zalo: 'Hội thoại Zalo OA', marketing: 'Phòng Marketing' },
      levels: ['none', 'own', 'team', 'all'], levelLabels: { none: 'Không xem', own: 'Của mình', team: 'Cả phòng', all: 'Toàn bộ' },
      defaults: { bod: row('all', { marketing: 'all' }), sales_director: row('all'), sales_lead: row('team'), sales: row('own'), mkt_lead: row('team', { contracts: 'none', receipts: 'none', projects: 'none', marketing: 'team' }), mkt_staff: row('own', { contracts: 'none', receipts: 'none', projects: 'none', marketing: 'own' }), account_lead: row('team', { leads: 'none', zalo: 'none' }), account_staff: row('own', { leads: 'none', zalo: 'none' }), production_lead: row('none', { tasks: 'team', projects: 'team' }), production: row('none', { tasks: 'own', projects: 'own' }), project_admin: row('all', { leads: 'none', tasks: 'own', zalo: 'none' }), accountant: row('all', { leads: 'none', tasks: 'own', zalo: 'none' }), hr: row('none', { tasks: 'own' }) }
    };
    if (!G.roles || !Object.keys(G.roles).length) G.roles = { bod: 'Ban giám đốc', sales_director: 'Sales Director', sales_lead: 'Trưởng phòng Kinh doanh', sales: 'Nhân viên Sales', mkt_lead: 'Trưởng nhóm Marketing', mkt_staff: 'Nhân viên Marketing', account_lead: 'Trưởng phòng Account', account_staff: 'Nhân viên Account', production_lead: 'Trưởng phòng Sản xuất', production: 'Nhân viên Sản xuất', project_admin: 'Admin hồ sơ dự án', accountant: 'Kế toán', hr: 'Hành chính nhân sự' };
    if (!G.users) {
      var demo = [], id = 100, R2 = (typeof V2ROLES !== 'undefined' && V2ROLES) || {};
      Object.keys(G.roles).forEach(function (r) { if (R2[r] && R2[r].name) demo.push({ id: ++id, name: R2[r].name, username: 'demo' + id, role: r, roleTitle: G.roles[r], team: '', active: true }); });
      ((state && state.sales) || []).forEach(function (n) { if (!n || /^Tất cả/.test(n)) return; if (!demo.some(function (u) { return u.name === n; })) demo.push({ id: ++id, name: n, username: 'demo' + id, role: 'sales', roleTitle: 'Nhân viên Sales', team: '', active: true }); });
      G.users = demo;
    }
  }

  // ================= Bảng phân quyền =================
  function fresh() {
    var ds = state.dataScopes || {};
    V.draft = { matrix: clone(ds.matrix), readonly: clone(ds.readonly), editPolicy: clone(ds.editPolicy), users: clone(ds.users), simpleTasks: Array.isArray(ds.simpleTasks) ? ds.simpleTasks.slice() : (G.simpleTaskRoles ? G.simpleTaskRoles().slice() : ['sales']) };
    V.dirty = false; V.stamp = JSON.stringify(ds);
  }
  function roleVal(r, k) {
    var m = G.scopeMeta, D = V.draft;
    var lv = (D.matrix[r] && D.matrix[r][k]) || (m.defaults[r] && m.defaults[r][k]) || 'none';
    return lv !== 'none' && D.readonly[r] && D.readonly[r][k] ? lv + '-ro' : lv;
  }
  // phạm vi "theo vai trò" của một nhân viên (gồm cả "Phạm vi dữ liệu" đặt trong tài khoản)
  function inherited(u, k) {
    var v = roleVal(u.role, k), lv = v.replace('-ro', ''), ro = /-ro$/.test(v);
    if (lv !== 'none' && ['own', 'team', 'all'].indexOf(u.scope) >= 0) lv = u.scope;
    return lv === 'none' ? 'none' : lv + (ro ? '-ro' : '');
  }
  function userVal(u, k) {
    var p = V.draft.users[String(u.id)]; if (!p || !p[k]) return '';
    return p[k] !== 'none' && p.readonly && p.readonly[k] ? p[k] + '-ro' : p[k];
  }
  function sel(v, attrs, inheritLabel) {
    var lv = (v || '').replace('-ro', '');
    return '<select class="field v40-lv lv-' + (lv || 'inherit') + (/-ro$/.test(v) ? ' ro' : '') + '" ' + attrs + '>' +
      (inheritLabel ? '<option value="">' + E(inheritLabel) + '</option>' : '') +
      OPTS.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
  }
  function roleTable() {
    var m = G.scopeMeta, D = V.draft, roles = G.roles || {};
    return '<div class="g32-tablewrap v40-permwrap"><table class="g32-table v40-perm"><thead><tr><th class="sticky">Vai trò</th>' + m.modules.map(function (k) { return '<th>' + E(m.labels[k]) + '</th>'; }).join('') +
      '<th title="Lead do Marketing / hệ thống giao cho nhân viên">Sửa / xoá Lead<br>người khác giao</th><th title="Trang Việc cần làm chỉ hiển thị tóm tắt việc đang chờ, không có tạo / chỉ định">Việc cần làm<br>dạng nhắc việc</th></tr></thead><tbody>' +
      ROLE_ORDER.filter(function (r) { return m.defaults[r]; }).map(function (r) {
        var ep = D.editPolicy[r] || DEFAULT_POLICY[r] || 'free';
        return '<tr><td class="sticky"><b>' + E(roles[r] || r) + '</b></td>' + m.modules.map(function (k) {
          return '<td>' + sel(roleVal(r, k), 'data-r="' + r + '" data-k="' + k + '" onchange="v40PermRole(this)"') + '</td>';
        }).join('') +
          '<td><select class="field v40-ep" onchange="v40PermEp(\'' + r + '\',this.value)"><option value="approval"' + (ep === 'approval' ? ' selected' : '') + '>Cần quản lý duyệt</option><option value="free"' + (ep === 'free' ? ' selected' : '') + '>Tự sửa</option></select></td>' +
          '<td class="c"><input type="checkbox" ' + (D.simpleTasks.indexOf(r) >= 0 ? 'checked' : '') + ' onchange="v40PermSimple(\'' + r + '\',this.checked)"></td></tr>';
      }).join('') +
      '<tr><td class="sticky"><b>Quản trị hệ thống</b></td><td colspan="' + (m.modules.length + 2) + '" class="g32-muted">Luôn xem và sửa toàn bộ, duyệt mọi yêu cầu</td></tr></tbody></table></div>';
  }
  function userTable() {
    var m = G.scopeMeta, D = V.draft, roles = G.roles || {}, q = V.q.trim().toLowerCase();
    var users = (G.users || []).filter(function (u) { return u.role !== 'admin'; });
    if (!G.users) { G.api('/api/users').then(function (r) { if (r.ok) { G.users = r.data.users; G.roles = G.roles || r.data.roles; paint(); } }); return '<p class="g32-muted">Đang tải danh sách nhân viên…</p>'; }
    var list = users.filter(function (u) {
      if (V.role && u.role !== V.role) return false;
      return !q || [u.name, u.username, u.team, u.roleTitle, u.title].join(' ').toLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) { return (b.active - a.active) || (ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role)) || String(a.name).localeCompare(String(b.name), 'vi'); });
    var custom = function (u) { var p = D.users[String(u.id)]; return p && Object.keys(p).some(function (k) { return k === 'editPolicy' ? !!p[k] : (k !== 'readonly' && !!p[k]); }); };
    return '<div class="v40-ufilter"><input class="field" placeholder="Tìm nhân viên, phòng/nhóm…" value="' + E(V.q) + '" oninput="v40PermQ(this.value)"><select class="field" onchange="v40PermRoleFilter(this.value)"><option value="">Mọi vai trò</option>' +
      ROLE_ORDER.map(function (r) { return '<option value="' + r + '"' + (V.role === r ? ' selected' : '') + '>' + E(roles[r] || r) + '</option>'; }).join('') + '</select>' +
      '<span class="g32-muted">' + users.filter(custom).length + ' nhân viên có phân quyền riêng</span></div>' +
      '<div class="g32-tablewrap v40-permwrap"><table class="g32-table v40-perm v40-uperm"><thead><tr><th class="sticky">Nhân viên</th>' + m.modules.map(function (k) { return '<th>' + E(m.labels[k]) + '</th>'; }).join('') + '<th>Sửa / xoá Lead<br>người khác giao</th><th></th></tr></thead><tbody>' +
      (list.length ? list.map(function (u) {
        var p = D.users[String(u.id)] || {}, roleEp = D.editPolicy[u.role] || DEFAULT_POLICY[u.role] || 'free';
        return '<tr class="' + (custom(u) ? 'custom' : '') + (u.active ? '' : ' off') + '"><td class="sticky"><b>' + E(u.name) + '</b>' + (custom(u) ? ' <span class="g32-pill warn">Riêng</span>' : '') + (u.active ? '' : ' <span class="g32-pill off">Tạm khoá</span>') + '<div class="g32-muted">' + E(u.roleTitle || roles[u.role] || u.role) + (u.team ? ' · ' + E(u.team) : '') + '</div></td>' +
          m.modules.map(function (k) { return '<td>' + sel(userVal(u, k), 'data-u="' + u.id + '" data-k="' + k + '" onchange="v40PermUser(this)"', 'Theo vai trò · ' + LBL[inherited(u, k)]) + '</td>'; }).join('') +
          '<td><select class="field v40-ep" onchange="v40PermUserEp(' + u.id + ',this.value)"><option value="">Theo vai trò · ' + (roleEp === 'approval' ? 'cần duyệt' : 'tự sửa') + '</option><option value="approval"' + (p.editPolicy === 'approval' ? ' selected' : '') + '>Cần quản lý duyệt</option><option value="free"' + (p.editPolicy === 'free' ? ' selected' : '') + '>Tự sửa</option></select></td>' +
          '<td>' + (custom(u) ? '<button class="ghost" title="Bỏ phân quyền riêng, dùng theo vai trò" onclick="v40PermUserReset(' + u.id + ')">↺</button>' : '') + '</td></tr>';
      }).join('') : '<tr><td colspan="' + (m.modules.length + 3) + '" class="g32-muted">Không có nhân viên phù hợp.</td></tr>') + '</tbody></table></div>';
  }
  function panel() {
    var m = G.scopeMeta;
    if (!m) return '<div class="card g32-panel" id="v40-perm">Đang tải phân quyền dữ liệu…</div>';
    var ds = state.dataScopes || {};
    if (!V.draft || (!V.dirty && V.stamp !== JSON.stringify(ds))) fresh();
    return '<div class="card g32-panel" id="v40-perm">' + (server ? '' : '<div class="v40-demo-note">Bản demo ngoại tuyến: bảng chỉ để xem thử và cấu hình thử trên trình duyệt này. Phân quyền chỉ có hiệu lực thật khi CRM chạy trên máy chủ.</div>') + '<div class="between"><div><span class="eyebrow">QUẢN TRỊ · PHÂN QUYỀN DỮ LIỆU</span><h3 style="margin:4px 0">Ai được xem, sửa dữ liệu nào</h3>' +
      '<p class="g32-muted">Máy chủ lọc dữ liệu trước khi gửi xuống trình duyệt và chặn mọi thao tác vượt quyền. <b>Của mình</b> = được giao cho / do mình tạo · <b>Cả phòng</b> = mọi người cùng phòng ban (và cùng Phòng/nhóm nếu có) · <b>Toàn bộ</b> = cả công ty · <b>“chỉ xem”</b> = thấy dữ liệu nhưng không được thêm, sửa, xoá.</p></div>' +
      '<div class="g32-actions"><span class="v40-dirty" id="v40-dirty">' + (V.dirty ? '● Có thay đổi chưa lưu' : '') + '</span><button class="ghost" onclick="v40PermReset()">Về mặc định</button><button class="btn" onclick="v40PermSave()">Lưu phân quyền</button></div></div>' +
      '<div class="v40-seg"><button class="' + (V.view === 'role' ? 'on' : '') + '" onclick="v40PermView(\'role\')">Theo vai trò</button><button class="' + (V.view === 'user' ? 'on' : '') + '" onclick="v40PermView(\'user\')">Theo từng nhân viên</button></div>' +
      (V.view === 'role' ? roleTable() + '<p class="legend">Áp dụng cho mọi tài khoản cùng vai trò. Trưởng phòng: chọn vai trò của phòng + "Phạm vi dữ liệu = Cả phòng" ở tài khoản, hoặc đặt riêng ở thẻ "Theo từng nhân viên".</p>'
        : userTable() + '<p class="legend">Phân quyền riêng <b>ưu tiên hơn</b> vai trò và "Phạm vi dữ liệu" của tài khoản. Để "Theo vai trò" nếu không cần ngoại lệ. Ví dụ: một Nhân viên Sales được xem <i>Cả phòng</i> Lead nhưng <i>chỉ xem</i> Hợp đồng.</p>') +
      (ds.updatedAt ? '<p class="legend">Cập nhật lần cuối ' + E(new Date(ds.updatedAt).toLocaleString('vi-VN')) + ' · ' + E(ds.by || '') + '</p>' : '') + '</div>';
  }
  function paint() {
    var el = document.getElementById('v40-perm'); if (!el) return;
    var wrap = el.querySelector('.v40-permwrap'), sx = wrap ? wrap.scrollLeft : 0;
    var focus = document.activeElement && document.activeElement.closest && document.activeElement.closest('.v40-ufilter input') ? document.activeElement.selectionStart : null;
    el.outerHTML = panel();
    var w2 = document.querySelector('#v40-perm .v40-permwrap'); if (w2) w2.scrollLeft = sx;
    if (focus !== null) { var i = document.querySelector('#v40-perm .v40-ufilter input'); if (i) { i.focus(); try { i.setSelectionRange(focus, focus); } catch (e) {} } }
  }
  function dirty() { V.dirty = true; var d = document.getElementById('v40-dirty'); if (d) d.textContent = '● Có thay đổi chưa lưu'; }
  function split(v) { return { lv: String(v || '').replace('-ro', ''), ro: /-ro$/.test(v) }; }
  function styleSel(s) { var x = split(s.value); s.className = 'field v40-lv lv-' + (x.lv || 'inherit') + (x.ro ? ' ro' : ''); }
  window.v40PermRole = function (s) {
    var r = s.dataset.r, k = s.dataset.k, x = split(s.value), D = V.draft, def = G.scopeMeta.defaults[r][k];
    D.matrix[r] = D.matrix[r] || {}; D.readonly[r] = D.readonly[r] || {};
    if (x.lv === def) delete D.matrix[r][k]; else D.matrix[r][k] = x.lv;
    if (x.ro) D.readonly[r][k] = true; else delete D.readonly[r][k];
    styleSel(s); dirty();
  };
  window.v40PermEp = function (r, v) { V.draft.editPolicy[r] = v; dirty(); };
  window.v40PermSimple = function (r, on) { var a = V.draft.simpleTasks.filter(function (x) { return x !== r; }); if (on) a.push(r); V.draft.simpleTasks = a; dirty(); };
  window.v40PermUser = function (s) {
    var id = String(s.dataset.u), k = s.dataset.k, x = split(s.value), D = V.draft;
    var p = D.users[id] = D.users[id] || {}; p.readonly = p.readonly || {};
    if (!x.lv) { delete p[k]; delete p.readonly[k]; }
    else { p[k] = x.lv; if (x.lv !== 'none') p.readonly[k] = x.ro; else delete p.readonly[k]; }
    styleSel(s); dirty();
    var tr = s.closest('tr'); if (tr) tr.classList.add('custom');
  };
  window.v40PermUserEp = function (id, v) { var D = V.draft, p = D.users[String(id)] = D.users[String(id)] || {}; if (v) p.editPolicy = v; else delete p.editPolicy; dirty(); };
  window.v40PermUserReset = function (id) { delete V.draft.users[String(id)]; dirty(); paint(); };
  window.v40PermView = function (v) { V.view = v; paint(); };
  window.v40PermQ = function (q) { V.q = q; paint(); };
  window.v40PermRoleFilter = function (r) { V.role = r; paint(); };
  function cleanUsers(u) {
    var out = {};
    Object.keys(u || {}).forEach(function (id) {
      var p = u[id], q = {}, ro = {};
      Object.keys(p).forEach(function (k) { if (k === 'readonly' || !p[k]) return; q[k] = p[k]; });
      Object.keys(p.readonly || {}).forEach(function (k) { if (q[k] && q[k] !== 'none') ro[k] = !!p.readonly[k]; });
      if (Object.keys(ro).length) q.readonly = ro;
      if (Object.keys(q).length) out[id] = q;
    });
    return out;
  }
  window.v40PermSave = function () {
    var D = V.draft, ro = {};
    Object.keys(D.readonly).forEach(function (r) { var o = {}; Object.keys(D.readonly[r] || {}).forEach(function (k) { if (D.readonly[r][k]) o[k] = true; }); if (Object.keys(o).length) ro[r] = o; });
    state.dataScopes = Object.assign({}, state.dataScopes || {}, { matrix: D.matrix, readonly: ro, editPolicy: D.editPolicy, users: cleanUsers(D.users), simpleTasks: D.simpleTasks, updatedAt: new Date().toISOString(), by: G.me ? G.me() : U.name });
    V.dirty = false; V.draft = null;
    save(); render(); notice('Đã lưu phân quyền dữ liệu. Nhân viên thấy thay đổi trong vòng 10 giây.');
  };
  window.v40PermReset = function () {
    G.ask(V.view === 'user' ? 'Xoá toàn bộ phân quyền riêng của nhân viên (giữ phân quyền theo vai trò)?' : 'Đưa phân quyền theo vai trò về mặc định (giữ phân quyền riêng của nhân viên)?', { ok: 'Đồng ý', danger: true }).then(function (y) {
      if (!y) return;
      if (V.view === 'user') V.draft.users = {}; else { V.draft.matrix = {}; V.draft.readonly = {}; V.draft.editPolicy = {}; V.draft.simpleTasks = ['sales']; }
      dirty(); paint(); notice('Đã đặt lại – bấm "Lưu phân quyền" để áp dụng.');
    });
  };
  // giữ tương thích nút cũ
  window.v37SaveScopes = window.v40PermSave;

  // ================= Thẻ trong trang Cấu hình =================
  var TABS = [['account', '👤 Tài khoản & nhân sự'], ['perm', '🛡 Phân quyền dữ liệu'], ['app', '🔔 Ứng dụng & thông báo'], ['integr', '🔗 Tích hợp & AI'], ['system', '⚙ Hệ thống']];
  var RULES = [
    ['perm', /PHÂN QUYỀN DỮ LIỆU|Thiết lập quyền|Hiển thị menu|Hiển thị phân hệ/i],
    ['account', /TÀI KHOẢN CỦA TÔI|TÀI KHOẢN ĐĂNG NHẬP|Thông tin tài khoản & cách xưng hô/i],
    ['app', /ỨNG DỤNG & BẢO MẬT|Thông báo công việc|trợ lý ảo/i],
    ['integr', /ZALO|LARK|AI BÁO GIÁ|CLAUDE AI/i]
  ];
  function classify(card) {
    var h = card.querySelector('.eyebrow, h1, h2, h3, b, strong'), t = (h ? h.textContent : card.textContent.slice(0, 80)).trim();
    for (var i = 0; i < RULES.length; i++) if (RULES[i][1].test(t)) return RULES[i][0];
    return 'system';
  }
  window.v40SetTab = function (t) { G.settingsTab = t; try { history.replaceState(null, '', '#settings'); } catch (e) {} applyTabs(); window.scrollTo(0, 0); };
  function applyTabs() {
    var c = document.querySelector('main .content'); if (!c) return;
    var cur = G.settingsTab || 'account';
    var cards = [];
    Array.prototype.forEach.call(c.children, function (el) {
      if (el.id === 'g32-settings' || el.id === 'v37-admin') Array.prototype.forEach.call(el.children, function (x) { cards.push(x); });
      else if (el.classList.contains('card') || el.tagName === 'SECTION') cards.push(el);
    });
    var count = {};
    cards.forEach(function (el) { var t = el.dataset.v40tab || (el.dataset.v40tab = classify(el)); count[t] = (count[t] || 0) + 1; el.classList.toggle('v40-hide', t !== cur); });
    var bar = c.querySelector('.v40-tabs');
    if (!bar) {
      bar = document.createElement('div'); bar.className = 'v40-tabs';
      var kids = Array.prototype.slice.call(c.children);
      var sub = kids.find(function (x) { return x.matches('p.sub'); }), h1 = kids.find(function (x) { return x.matches('h1'); });
      var at = sub || h1; if (at) at.parentNode.insertBefore(bar, at.nextSibling); else c.insertBefore(bar, c.firstChild);
    }
    bar.innerHTML = TABS.filter(function (t) { return count[t[0]] || t[0] === cur; }).map(function (t) { return '<button class="' + (t[0] === cur ? 'on' : '') + '" onclick="v40SetTab(\'' + t[0] + '\')">' + t[1] + '</button>'; }).join('');
  }

  // ================= Nhân viên: nhãn "Chỉ xem" trên trang =================
  var PAGE_MOD = { leads: 'leads', deals: 'deals', customers: 'customers', contacts: 'contacts', contracts: 'contracts', receipts: 'receipts', projects: 'projects', zalo: 'zalo' };
  function roBadge() {
    var m = PAGE_MOD[page], ro = G.scope && G.scope.readonly;
    if (!server || !m || !ro || !ro[m]) return;
    var c = document.querySelector('main .content'); if (!c || c.querySelector('.v40-robadge')) return;
    var h = c.querySelector('h1'); if (!h) return;
    var b = document.createElement('span'); b.className = 'v40-robadge'; b.textContent = '👁 Chỉ xem'; b.title = 'Anh/chị được xem dữ liệu này nhưng không được thêm, sửa, xoá. Liên hệ Quản trị hệ thống nếu cần quyền sửa.';
    h.appendChild(b);
  }

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    roBadge();
    if (page !== 'settings' || !isAdmin()) return;
    var old = document.getElementById('v37-scopes');
    if (!server && !old && !document.getElementById('v40-perm')) {
      // bản demo không có khối quản trị của máy chủ → chèn bảng phân quyền ngay dưới tiêu đề
      var c0 = document.querySelector('main .content'), kids = c0 ? Array.prototype.slice.call(c0.children) : [];
      var at = kids.find(function (x) { return x.matches('p.sub'); }) || kids.find(function (x) { return x.matches('h1'); });
      if (c0) { var holder = document.createElement('div'); holder.innerHTML = panel(); var el = holder.firstChild; if (at) at.parentNode.insertBefore(el, at.nextSibling); else c0.appendChild(el); }
    }
    if (old) { var d = document.createElement('div'); d.innerHTML = panel(); old.parentNode.replaceChild(d.firstChild, old); }
    applyTabs();
  });
  // tải danh sách nhân viên cho bảng "Theo từng nhân viên"
  if (server && U.role === 'admin' && !G.users) G.api('/api/users').then(function (r) { if (r.ok) { G.users = r.data.users; G.roles = G.roles || r.data.roles; } });
})();
