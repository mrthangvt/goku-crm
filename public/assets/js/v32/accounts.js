/* Goku CRM V3.2 · Tài khoản đăng nhập, đổi mật khẩu, quản trị người dùng, sao lưu, nhật ký */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server', U = G.user;
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var users = [], roles = {}, auditRows = null, loadingUsers = false;

  // Danh tính thật thay cho nhân vật mô phỏng
  if (server && U) {
    if (!V2ROLES[U.role]) V2ROLES[U.role] = { title: U.roleTitle || U.role, name: U.name, gender: U.gender || 'Không xác định' };
    V2ROLES[U.role].name = U.name;
    var ui = G.uiRole ? G.uiRole(U.role) : U.role; // vd Trưởng phòng Kinh doanh dùng giao diện Sales
    if (V2ROLES[ui]) { V2ROLES[ui].name = U.name; V2ROLES[ui].title = U.roleTitle || V2ROLES[ui].title; if (U.gender && U.gender !== 'Không xác định') V2ROLES[ui].gender = U.gender; }
    if (U.gender && U.gender !== 'Không xác định') V2ROLES[U.role].gender = U.gender;
    if (U.role === 'admin' && state.assistantConfig) state.assistantConfig.salesName = U.name;
  }
  G.isAdmin = function () { return !server || (U && U.role === 'admin'); };
  G.isFinance = function () { var r = server ? U.role : state.v2Role; return ['admin', 'accountant'].indexOf(r) >= 0; };
  G.me = function () { return server ? U.name : (typeof v2Role === 'function' ? v2Role().name : 'Nhân viên'); };

  function modal32(html, wide) {
    close32();
    var bg = document.createElement('div');
    bg.className = 'g32-modalbg'; bg.id = 'g32-modal';
    bg.innerHTML = '<div class="g32-modal' + (wide ? ' wide' : '') + '">' + html + '</div>';
    bg.addEventListener('mousedown', function (e) { if (e.target === bg) close32(); });
    document.body.appendChild(bg);
    var f = bg.querySelector('input,select,textarea'); if (f) setTimeout(function () { f.focus(); }, 30);
    return bg;
  }
  function close32() { var m = document.getElementById('g32-modal'); if (m) m.remove(); }
  G.modal = modal32; G.closeModal = close32; G.esc = E;
  // Hộp xác nhận trong trang (thay confirm/prompt của trình duyệt)
  G.ask = function (msg, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var bg = modal32('<h2>' + E(opts.title || 'Xác nhận') + '</h2><p class="g32-muted" style="white-space:pre-line;font-size:14px">' + E(msg) + '</p>' +
        (opts.input !== undefined ? '<input class="field" id="g32ask_in" style="width:100%;box-sizing:border-box" value="' + E(opts.input) + '" placeholder="' + E(opts.placeholder || '') + '">' : '') +
        '<div class="g32-actions"><button class="ghost" id="g32ask_no">' + E(opts.cancel || 'Huỷ') + '</button><button class="btn' + (opts.danger ? ' g32-danger' : '') + '" id="g32ask_ok">' + E(opts.ok || 'Đồng ý') + '</button></div>');
      var done = function (v) { close32(); resolve(v); };
      bg.querySelector('#g32ask_no').onclick = function () { done(opts.input !== undefined ? null : false); };
      bg.querySelector('#g32ask_ok').onclick = function () { var i = bg.querySelector('#g32ask_in'); done(i ? i.value : true); };
      var i = bg.querySelector('#g32ask_in'); if (i) i.onkeydown = function (e) { if (e.key === 'Enter') bg.querySelector('#g32ask_ok').click(); };
      bg.addEventListener('mousedown', function (e) { if (e.target === bg) resolve(opts.input !== undefined ? null : false); });
    });
  };
  window.g32Close = close32;

  // ---------- Header: người dùng + đăng xuất ----------
  window.g32UserMenu = function () {
    if (!server) { notice('Đăng nhập bằng tài khoản nhân viên khi sử dụng CRM trực tuyến.'); return; }
    modal32('<div class="between"><h2>' + E(U.name) + '</h2><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<p class="g32-muted">' + E(U.roleTitle) + ' · @' + E(U.username) + '</p>' +
      '<div class="g32-actions"><button class="btn" onclick="g32ChangePassword()">Đổi mật khẩu</button><button class="ghost" onclick="g32Logout()">Đăng xuất</button></div>');
  };
  window.g32Logout = function () {
    (window.GokuSync ? GokuSync.flush() : Promise.resolve()).then(function () {
      return G.api('/api/auth/logout', { method: 'POST' });
    }).then(function () { location.href = '/'; });
  };
  window.g32ChangePassword = function (forced) {
    modal32('<h2>' + (forced ? 'Đặt mật khẩu mới' : 'Đổi mật khẩu') + '</h2>' + (forced ? '<p class="g32-muted">Tài khoản của anh/chị đang dùng mật khẩu tạm. Vui lòng đặt mật khẩu riêng.</p>' : '') +
      '<label class="g32-label">Mật khẩu hiện tại<input class="field" type="password" id="g32pw0" autocomplete="current-password"></label>' +
      '<label class="g32-label">Mật khẩu mới (tối thiểu 8 ký tự)<input class="field" type="password" id="g32pw1" autocomplete="new-password"></label>' +
      '<label class="g32-label">Nhập lại mật khẩu mới<input class="field" type="password" id="g32pw2" autocomplete="new-password"></label>' +
      '<p class="g32-err" id="g32pwerr"></p><div class="g32-actions">' + (forced ? '' : '<button class="ghost" onclick="g32Close()">Huỷ</button>') + '<button class="btn" onclick="g32SavePassword()">Lưu mật khẩu</button></div>');
  };
  window.g32SavePassword = function () {
    var a = document.getElementById('g32pw0').value, b = document.getElementById('g32pw1').value, c = document.getElementById('g32pw2').value, err = document.getElementById('g32pwerr');
    if (b.length < 8) { err.textContent = 'Mật khẩu mới tối thiểu 8 ký tự.'; return; }
    if (b !== c) { err.textContent = 'Hai lần nhập mật khẩu mới chưa khớp.'; return; }
    G.api('/api/auth/password', { method: 'POST', body: { current: a, next: b } }).then(function (r) {
      if (!r.ok) { err.textContent = (r.data && r.data.error) || 'Không đổi được mật khẩu'; return; }
      U.mustChange = false; close32(); notice('Đã đổi mật khẩu');
    });
  };

  // ---------- Quản trị tài khoản ----------
  function loadUsers() {
    if (!server || loadingUsers) return;
    loadingUsers = true;
    G.api('/api/users').then(function (r) {
      loadingUsers = false;
      if (r.ok) { users = r.data.users || []; roles = r.data.roles || {}; G.users = users; if (page === 'settings') render(); }
    });
  }
  G.loadUsers = loadUsers;
  // V5.1: chọn vai trò theo nhóm phòng ban (có Ban giám đốc); BOD không thấy / không gán được Admin, BOD
  var ROLE_GROUPS = [['Hệ thống', ['admin']], ['Ban giám đốc (BOD)', ['bod']], ['Phòng Kinh doanh', ['sales_director', 'sales_lead', 'sales']], ['Phòng Marketing', ['mkt_lead', 'mkt_staff']], ['Phòng Account', ['account_lead', 'account_staff']], ['Phòng Sản xuất', ['production_lead', 'production']], ['Hồ sơ & Kế toán', ['project_admin', 'accountant']], ['Hành chính nhân sự', ['hr']]];
  var isBod = function () { return server && U && U.role === 'bod'; };
  function roleOptions(sel) {
    var keys = Object.keys(roles).filter(function (k) { return !isBod() || (k !== 'admin' && k !== 'bod') || k === sel; }), used = {};
    var opt = function (k) { used[k] = 1; return '<option value="' + E(k) + '"' + (k === sel ? ' selected' : '') + '>' + E(roles[k]) + '</option>'; };
    var h = ROLE_GROUPS.map(function (g) { var ks = g[1].filter(function (k) { return keys.indexOf(k) >= 0; }); return ks.length ? '<optgroup label="' + E(g[0]) + '">' + ks.map(opt).join('') + '</optgroup>' : ''; }).join('');
    var rest = keys.filter(function (k) { return !used[k]; });
    return h + (rest.length ? '<optgroup label="Khác">' + rest.map(opt).join('') + '</optgroup>' : '');
  }
  window.g51RoleHint = function (r) { var el = document.getElementById('g51-rolehint'); if (el) el.innerHTML = r === 'bod' ? '<b>Ban giám đốc</b>: xem <b>Toàn bộ</b> dữ liệu mọi phòng ban, duyệt yêu cầu sửa / xoá Lead, duyệt kế hoạch Marketing, quản lý dự án & Sprint, kế hoạch doanh số, xem doanh thu, phiếu thu, hoa hồng, báo cáo; trong Trò chuyện được @Tất cả và quản trị nhóm. <b>Không</b> sửa cấu hình hệ thống (AI, Zalo, Lark, phân quyền, menu) và không tạo / xoá tài khoản.' : ''; };

  window.g32EditUser = function (id, presetRole) {
    if (isBod()) return bodEditUser(id);
    var u = users.find(function (x) { return x.id === id; }) || { username: '', name: '', role: presetRole || 'sales', email: '', gender: 'Nam', active: true, team: presetRole === 'bod' ? 'BOD' : '', title: presetRole === 'bod' ? 'Ban giám đốc' : '' };
    var isNew = !u.id;
    modal32('<div class="between"><h2>' + (isNew ? 'Thêm tài khoản' : 'Sửa tài khoản') + '</h2><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<div class="g32-grid2">' +
      '<label class="g32-label">Họ và tên<input class="field" id="g32u_name" value="' + E(u.name) + '" placeholder="Phạm Tiến Sỹ"></label>' +
      '<label class="g32-label"><span>Tên đăng nhập' + (isNew ? '' : ' <a href="#" class="g51-link" onclick="event.preventDefault();g51RenameUser(' + u.id + ')">Đổi tên đăng nhập</a>') + '</span><input class="field" id="g32u_username" value="' + E(u.username) + '" ' + (isNew ? '' : 'disabled') + ' placeholder="sy.pham" autocapitalize="none"></label>' +
      '<label class="g32-label">Vai trò<select class="field" id="g32u_role" onchange="g51RoleHint(this.value)">' + roleOptions(u.role) + '</select></label>' +
      '<label class="g32-label">Giới tính (cách trợ lý xưng hô)<select class="field" id="g32u_gender">' + ['Nam', 'Nữ', 'Không xác định'].map(function (g) { return '<option' + (g === u.gender ? ' selected' : '') + '>' + g + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Email<input class="field" id="g32u_email" value="' + E(u.email) + '" placeholder="ten@goku.agency"></label>' +
      '<label class="g32-label">Điện thoại<input class="field" id="g32u_phone" value="' + E(u.phone || '') + '"></label>' +
      '<label class="g32-label">Phòng / nhóm (vd: KD1, KD2, Account HN)<input class="field" id="g32u_team" value="' + E(u.team || '') + '" list="g37-teams" placeholder="Để trống = cả phòng ban"></label>' +
      '<datalist id="g37-teams">' + Array.from(new Set(users.map(function (x) { return x.team; }).filter(Boolean))).map(function (t) { return '<option value="' + E(t) + '">'; }).join('') + '</datalist>' +
      '<label class="g32-label">Chức danh hiển thị<input class="field" id="g32u_title" value="' + E(u.title || '') + '" placeholder="vd: Trưởng phòng Kinh doanh 1"></label>' +
      '<label class="g32-label">Cấp bậc (tính năng lực dự án)<select class="field" id="g32u_level"><option value="">—</option>' + ['Intern', 'Junior', 'Middle', 'Senior', 'Lead', 'Expert', 'Manager', 'Director'].map(function (l) { return '<option' + (u.level === l ? ' selected' : '') + '>' + l + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Team sản xuất<select class="field" id="g32u_prodTeam"><option value="">—</option>' + ['3D', 'Modeling', 'Phim', 'Photo Editor', 'Web', 'UE', 'Photographer', 'Stylist', 'Marketing', 'Account'].map(function (l) { return '<option' + (u.prodTeam === l ? ' selected' : '') + '>' + l + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Phạm vi dữ liệu<select class="field" id="g32u_scope">' + [['', 'Theo vai trò (mặc định)'], ['own', 'Chỉ dữ liệu của mình'], ['team', 'Cả phòng / nhóm (Trưởng phòng)'], ['all', 'Toàn bộ công ty (Giám đốc)']].map(function (o) { return '<option value="' + o[0] + '"' + ((u.scope || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">' + (isNew ? 'Mật khẩu tạm (tối thiểu 8 ký tự)' : 'Đặt lại mật khẩu (để trống nếu giữ nguyên)') + '<input class="field" id="g32u_pw" type="text" autocomplete="off" value="' + (isNew ? genPw() : '') + '"></label>' +
      '</div>' +
      '<p class="g32-muted">CRM gắn Khách hàng, Lead, Cơ hội, hoa hồng theo <b>họ tên</b> người phụ trách – đổi họ tên tại đây sẽ tự cập nhật toàn bộ bản ghi. Trưởng phòng: chọn vai trò của phòng (vd Nhân viên Sales) + Phạm vi "Cả phòng" + cùng mã Phòng/nhóm với nhân viên. Người dùng được yêu cầu đổi mật khẩu tạm ở lần đăng nhập đầu.</p>' +
      '<p class="g51-rolehint" id="g51-rolehint"></p>' +
      '<p class="g32-err" id="g32u_err"></p>' +
      '<div class="g32-actions">' + (!isNew && u.id !== U.id ? '<button class="ghost g51-danger" onclick="g51DeleteUser(' + u.id + ')">Xoá tài khoản</button>' : '') + (!isNew ? '<button class="ghost" onclick="g32ToggleUser(' + u.id + ')">' + (u.active ? 'Tạm khoá' : 'Mở khoá') + '</button>' : '') +
      '<button class="btn" onclick="g32SaveUser(' + (u.id || 0) + ')">Lưu</button></div>');
    window.g51RoleHint(u.role);
  };
  // V5.1 · Ban giám đốc: chỉ đổi vai trò, phòng / nhóm, chức danh, cấp bậc, team sản xuất của tài khoản không phải Admin / BOD
  function bodEditUser(id) {
    var u = users.find(function (x) { return x.id === id; }); if (!u) return;
    if (u.role === 'admin' || u.role === 'bod' || u.id === U.id) { notice('Ban giám đốc không sửa tài khoản Admin / Ban giám đốc – liên hệ Admin.'); return; }
    modal32('<div class="between"><h2>Điều phối nhân sự</h2><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<p class="g32-muted"><b>' + E(u.name) + '</b> · @' + E(u.username) + '</p><div class="g32-grid2">' +
      '<label class="g32-label">Vai trò<select class="field" id="g32u_role">' + roleOptions(u.role) + '</select></label>' +
      '<label class="g32-label">Phòng / nhóm<input class="field" id="g32u_team" value="' + E(u.team || '') + '" placeholder="Để trống = cả phòng ban"></label>' +
      '<label class="g32-label">Chức danh hiển thị<input class="field" id="g32u_title" value="' + E(u.title || '') + '"></label>' +
      '<label class="g32-label">Cấp bậc<select class="field" id="g32u_level"><option value="">—</option>' + ['Intern', 'Junior', 'Middle', 'Senior', 'Lead', 'Expert', 'Manager', 'Director'].map(function (l) { return '<option' + (u.level === l ? ' selected' : '') + '>' + l + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Team sản xuất<select class="field" id="g32u_prodTeam"><option value="">—</option>' + ['3D', 'Modeling', 'Phim', 'Photo Editor', 'Web', 'UE', 'Photographer', 'Stylist', 'Marketing', 'Account'].map(function (l) { return '<option' + (u.prodTeam === l ? ' selected' : '') + '>' + l + '</option>'; }).join('') + '</select></label>' +
      '</div><p class="g32-muted">Ban giám đốc điều phối nhân sự giữa các phòng. Tạo / xoá / khoá tài khoản, mật khẩu, phạm vi dữ liệu và cấu hình hệ thống do Admin thực hiện.</p><p class="g32-err" id="g32u_err"></p>' +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" onclick="g51BodSave(' + u.id + ')">Lưu</button></div>');
  }
  window.g51BodSave = function (id) {
    var v = function (k) { return document.getElementById('g32u_' + k).value.trim(); };
    var body = { role: v('role'), team: v('team'), title: v('title'), level: v('level'), prodTeam: v('prodTeam') };
    G.api('/api/users/' + id, { method: 'PATCH', body: body }).then(function (r) {
      if (!r.ok) { document.getElementById('g32u_err').textContent = (r.data && r.data.error) || 'Không lưu được'; return; }
      close32(); notice('Đã cập nhật phòng / vai trò'); loadUsers();
    });
  };
  // V5.1 · Admin đổi tên đăng nhập
  window.g51RenameUser = function (id) {
    var u = users.find(function (x) { return x.id === id; }); if (!u) return;
    modal32('<div class="between"><h2>Đổi tên đăng nhập</h2><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<p class="g32-muted"><b>' + E(u.name) + '</b> đang đăng nhập bằng <b>@' + E(u.username) + '</b>. Sau khi đổi, nhân viên đăng nhập bằng tên mới (mật khẩu giữ nguyên); phiên đang mở vẫn dùng tiếp.</p>' +
      '<label class="g32-label">Tên đăng nhập mới<input class="field" id="g51_un" value="' + E(u.username) + '" autocapitalize="none" autocomplete="off" spellcheck="false"></label>' +
      '<p class="g32-muted" style="font-size:12px">3–40 ký tự: chữ thường không dấu, số, dấu chấm, gạch ngang, gạch dưới.</p><p class="g32-err" id="g51_unerr"></p>' +
      '<div class="g32-actions"><button class="ghost" onclick="g32EditUser(' + u.id + ')">Quay lại</button><button class="btn" id="g51_unok">Đổi tên đăng nhập</button></div>');
    var inp = document.getElementById('g51_un'), err = document.getElementById('g51_unerr');
    var check = function () { var x = inp.value.trim().toLowerCase(); err.textContent = !/^[a-z0-9._-]{3,40}$/.test(x) ? 'Tên đăng nhập chưa đúng định dạng.' : users.some(function (o) { return o.id !== u.id && o.username === x; }) ? 'Tên đăng nhập này đã có người dùng.' : ''; return !err.textContent && x; };
    inp.oninput = check; inp.onkeydown = function (e) { if (e.key === 'Enter') document.getElementById('g51_unok').click(); };
    document.getElementById('g51_unok').onclick = function () {
      var x = check(); if (!x) return;
      if (x === u.username) { close32(); return; }
      G.api('/api/users/' + id + '/username', { method: 'PATCH', body: { username: x } }).then(function (r) {
        if (!r.ok) { err.textContent = (r.data && r.data.error) || 'Không đổi được tên đăng nhập'; return; }
        if (u.id === U.id) U.username = x;
        close32(); notice('Đã đổi tên đăng nhập: @' + u.username + ' → @' + x); loadUsers();
      });
    };
  };
  // V5.1 · Admin xoá hẳn tài khoản (gõ lại tên đăng nhập để xác nhận)
  window.g51DeleteUser = function (id) {
    var u = users.find(function (x) { return x.id === id; }); if (!u) return;
    if (u.id === U.id) { notice('Không thể tự xoá tài khoản đang dùng.'); return; }
    modal32('<div class="between"><h2 class="g51-dangertitle">Xoá tài khoản @' + E(u.username) + '</h2><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<div class="g51-delbox"><p><b>' + E(u.name) + '</b> · ' + E(u.roleTitle || u.role) + '</p>' +
      '<p><b>Sẽ xoá:</b> tài khoản đăng nhập, mọi phiên đang mở, thiết bị nhận thông báo, hộp thông báo, tuỳ chọn cá nhân, ảnh đại diện, thành viên các nhóm Trò chuyện và phân quyền riêng.</p>' +
      '<p><b>Được giữ nguyên:</b> dữ liệu CRM ghi theo họ tên “' + E(u.name) + '” (Lead, Cơ hội, Khách hàng, Hợp đồng, Phiếu thu, Dự án, hoa hồng, tin nhắn đã gửi). Có thể giao lại cho người khác sau.</p>' +
      '<p class="g51-tip">Gợi ý: nhân viên nghỉ việc nên dùng <b>Tạm khoá</b> – an toàn hơn, mở lại được bất cứ lúc nào. Xoá tài khoản không hoàn tác được.</p></div>' +
      '<label class="g32-label"><span>Gõ lại tên đăng nhập <b>' + E(u.username) + '</b> để xác nhận</span><input class="field" id="g51_delc" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="' + E(u.username) + '"></label>' +
      '<p class="g32-err" id="g51_delerr"></p>' +
      '<div class="g32-actions">' + (u.active ? '<button class="ghost" onclick="g32ToggleUser(' + u.id + ')">Tạm khoá thay vì xoá</button>' : '') + '<button class="btn g32-danger" id="g51_delok" disabled>Xoá vĩnh viễn</button></div>');
    var inp = document.getElementById('g51_delc'), ok = document.getElementById('g51_delok');
    inp.oninput = function () { ok.disabled = inp.value.trim().toLowerCase() !== u.username; };
    ok.onclick = function () {
      ok.disabled = true;
      G.api('/api/users/' + id, { method: 'DELETE', body: { confirm: inp.value.trim() } }).then(function (r) {
        if (!r.ok) { document.getElementById('g51_delerr').textContent = (r.data && r.data.error) || 'Không xoá được tài khoản'; ok.disabled = false; return; }
        close32(); notice('Đã xoá tài khoản @' + u.username + ' (' + (r.data.removed ? r.data.removed.sessions : 0) + ' phiên đăng nhập đã đóng)'); loadUsers();
      });
    };
  };
  function genPw() { var c = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = ''; var a = new Uint32Array(10); crypto.getRandomValues(a); for (var i = 0; i < 10; i++) s += c[a[i] % c.length]; return 'Gk' + s; }
  window.g32SaveUser = function (id) {
    var v = function (k) { return document.getElementById('g32u_' + k).value.trim(); };
    var body = { name: v('name'), role: v('role'), gender: v('gender'), email: v('email'), phone: v('phone'), team: v('team'), title: v('title'), scope: v('scope'), level: v('level'), prodTeam: v('prodTeam') };
    var pw = v('pw'); if (pw) body.password = pw;
    if (!id) body.username = v('username');
    var err = document.getElementById('g32u_err');
    G.api(id ? '/api/users/' + id : '/api/users', { method: id ? 'PATCH' : 'POST', body: body }).then(function (r) {
      if (!r.ok) { err.textContent = (r.data && r.data.error) || 'Không lưu được'; return; }
      close32();
      notice(id ? 'Đã cập nhật tài khoản' : 'Đã tạo tài khoản ' + body.username + (pw ? ' · mật khẩu tạm: ' + pw : ''));
      // thêm tên vào danh sách Sales nếu là Sales
      if (/^sales/.test(body.role) && state.sales.indexOf(body.name) < 0) { state.sales.push(body.name); save(); }
      loadUsers();
    });
  };
  window.g32ToggleUser = function (id) {
    var u = users.find(function (x) { return x.id === id; }); if (!u) return;
    if (!confirm((u.active ? 'Tạm khoá' : 'Mở khoá') + ' tài khoản ' + u.name + '?')) return;
    G.api('/api/users/' + id, { method: 'PATCH', body: { active: !u.active } }).then(function (r) {
      if (!r.ok) { notice((r.data && r.data.error) || 'Không cập nhật được'); return; }
      close32(); loadUsers();
    });
  };
  window.g32LoadAudit = function () {
    G.api('/api/audit?limit=200').then(function (r) { auditRows = r.ok ? r.data.rows : []; render(); });
  };
  window.g32Backup = function () { location.href = '/api/backup'; };

  var RECORD_KEYS = ['leads', 'deals', 'tasks', 'contacts', 'customers', 'contracts', 'receipts', 'commissionPayouts', 'v23Calendar'];
  window.g32StartReal = function () {
    if (!G.isAdmin()) return;
    var w = prompt('Xoá toàn bộ dữ liệu MẪU: Lead, Cơ hội, Khách hàng, Liên hệ, Việc, Dự án, Hợp đồng, Phiếu thu (kể cả đã xác nhận), chi hoa hồng, Lịch, chỉ tiêu, hội thoại Zalo mẫu, kế hoạch Marketing mẫu.\nTài khoản, cấu hình, Ratecard, kho AI được giữ nguyên. Máy chủ tự sao lưu CSDL trước khi xoá.\n\nGõ XOA DU LIEU MAU để xác nhận:');
    if (w !== 'XOA DU LIEU MAU') { if (w !== null) notice('Chưa xác nhận đúng, không xoá gì'); return; }
    if (!server) {
      RECORD_KEYS.concat(['projects']).forEach(function (k) { state[k] = []; }); state.target = {};
      if (state.v29Zalo) { state.v29Zalo.conversations = []; state.v29Zalo.contacts = []; state.v29Zalo.logs = []; }
      if (state.v2Mkt) ['tasks', 'plans', 'goals', 'forms'].forEach(function (k) { if (Array.isArray(state.v2Mkt[k])) state.v2Mkt[k] = []; });
      state.g32RealData = { since: new Date().toISOString(), by: G.me() }; save(); render(); notice('Đã xoá dữ liệu mẫu.'); return;
    }
    (window.GokuSync ? GokuSync.flush() : Promise.resolve()).then(function () {
      return G.api('/api/admin/reset-sample', { method: 'POST', body: { confirm: w } });
    }).then(function (r) {
      if (!r.ok) { notice((r.data && r.data.error) || 'Không xoá được dữ liệu mẫu'); return; }
      try { localStorage.removeItem(G.key); } catch (e) {}
      notice('Đã xoá dữ liệu mẫu. Bản sao lưu trước khi xoá: ' + r.data.backup + '. Đang tải lại…');
      setTimeout(function () { location.reload(); }, 1500);
    });
  };

  // V4.7: bỏ tên nhân sự demo – chỉ giữ tài khoản thật
  window.g47CleanDemo = function () {
    G.ask('Bỏ tên nhân sự DEMO (Phạm Tiến Sỹ, Vũ Trường, Hoàng Anh, Lương Minh, Nguyễn Mai, Lê Hà…) khỏi danh sách Sales, mục tiêu, Trung tâm quản trị. Tên trùng với tài khoản thật được giữ nguyên. Máy chủ tự sao lưu trước khi chạy.', { ok: 'Bỏ tên demo' }).then(function (y) {
      if (!y) return;
      G.ask('Có chuyển luôn các Lead / Cơ hội / Việc… đang giao cho tên demo sang "Chưa giao" không? (Chọn Không nếu tên demo trùng nhân sự thật chưa có tài khoản.)', { ok: 'Có, chuyển Chưa giao', cancel: 'Không' }).then(function (rec) {
        (window.GokuSync ? GokuSync.flush() : Promise.resolve()).then(function () { return G.api('/api/admin/clean-demo-names', { method: 'POST', body: { records: !!rec } }); }).then(function (r) {
          if (!r.ok) { notice((r.data && r.data.error) || 'Không chạy được'); return; }
          var c = r.data.changed || {}, n = Object.keys(c).reduce(function (s, k) { return s + (c[k] || 0); }, 0);
          notice(n ? 'Đã bỏ tên demo (' + n + ' mục). Đang tải lại…' : 'Không còn tên demo nào.');
          if (n) { try { localStorage.removeItem(G.key); } catch (e) {} setTimeout(function () { location.reload(); }, 1500); }
        });
      });
    });
  };
  window.g32CleanOrphans = function () {
    G.ask('Xoá dự án và việc cần làm đang trỏ tới hợp đồng / cơ hội / Lead KHÔNG còn tồn tại (thường là dữ liệu mẫu còn sót). Phiếu thu và chi hoa hồng (chứng từ tài chính) KHÔNG bị xoá – phiếu mất liên kết được liệt kê ở trang Phiếu thu để Admin hồ sơ xử lý. Máy chủ tự sao lưu trước khi dọn.', { title: 'Dọn chứng từ còn sót', ok: 'Dọn ngay', danger: true }).then(function (y) {
      if (!y) return;
      (window.GokuSync ? GokuSync.flush() : Promise.resolve()).then(function () { return G.api('/api/admin/reset-sample', { method: 'POST', body: { mode: 'orphans' } }); }).then(function (r) {
        if (!r.ok) { notice((r.data && r.data.error) || 'Không dọn được'); return; }
        var m = r.data.removed || {}, n = Object.keys(m).reduce(function (s, k) { return s + (m[k] || 0); }, 0);
        var kp = r.data.kept || {}; notice((n ? 'Đã dọn ' + (m.projects || 0) + ' dự án, ' + (m.tasks || 0) + ' việc. ' : 'Không có dự án / việc nào cần dọn. ') + (kp.receipts || kp.commissionPayouts ? 'Giữ nguyên ' + (kp.receipts || 0) + ' phiếu thu, ' + (kp.commissionPayouts || 0) + ' chi hoa hồng mất liên kết (xem trang Phiếu thu).' : '') + (n ? ' Đang tải lại…' : ''));
        if (n) { try { localStorage.removeItem(G.key); } catch (e) {} setTimeout(function () { location.reload(); }, 1500); }
      });
    });
  };
  // V5.1: bảng tài khoản đăng nhập (Admin: đủ thao tác · Ban giám đốc: xem & điều phối) – dùng lại ở trang "Tài khoản của tôi" của BOD
  function usersPanel() {
    if (!(server && (U.role === 'admin' || U.role === 'bod'))) return '';
    if (!users.length && !loadingUsers) loadUsers();
    var adm = U.role === 'admin';
    var h = '<div class="card g32-panel"><div class="between"><div><span class="eyebrow">QUẢN TRỊ · TÀI KHOẢN ĐĂNG NHẬP</span><h3>Nhân sự dùng CRM (' + users.filter(function (u) { return u.active; }).length + ' đang hoạt động)</h3>' + (adm ? '' : '<p class="g32-muted" style="margin:2px 0 0">Ban giám đốc: xem danh sách, điều phối phòng / vai trò của nhân viên. Tạo, xoá, khoá tài khoản do Admin thực hiện.</p>') + '</div>' + (adm ? '<div class="g32-actions"><button class="ghost" onclick="g32EditUser(0,\'bod\')">＋ Tài khoản Ban giám đốc</button><button class="btn" onclick="g32EditUser(0)">＋ Thêm tài khoản</button></div>' : '') + '</div>' +
      '<div class="g32-tablewrap"><table class="g32-table"><thead><tr><th>Họ tên</th><th>Tên đăng nhập</th><th>Vai trò</th><th>Phòng / nhóm</th><th>Phạm vi dữ liệu</th><th>Đăng nhập gần nhất</th><th>Trạng thái</th><th></th></tr></thead><tbody>' +
      (users.length ? users.map(function (u) {
        var sc = { own: 'Của mình', team: 'Cả phòng', all: 'Toàn bộ' }[u.scope] || 'Theo vai trò';
        return '<tr><td><b>' + E(u.name) + '</b>' + (u.title ? '<div class="g32-muted">' + E(u.title) + '</div>' : '') + '</td><td>@' + E(u.username) + '</td><td>' + E(u.roleTitle) + '</td><td>' + E(u.team || '—') + '</td><td>' + (u.scope ? '<span class="g32-pill warn">' + sc + '</span>' : '<span class="g32-muted">' + sc + '</span>') + (state.dataScopes && state.dataScopes.users && state.dataScopes.users[String(u.id)] ? ' <a href="#" class="g32-pill warn" title="Có phân quyền riêng theo nhân viên" onclick="event.preventDefault();GOKU.settingsTab=\'perm\';v40PermView&&v40PermView(\'user\');render()">+ Riêng</a>' : '') + '</td><td>' + E(u.lastLogin ? new Date(u.lastLogin.replace(' ', 'T') + 'Z').toLocaleString('vi-VN') : 'Chưa đăng nhập') + '</td><td>' + (u.active ? '<span class="g32-pill ok">Hoạt động</span>' : '<span class="g32-pill off">Tạm khoá</span>') + (u.mustChange ? ' <span class="g32-pill warn">Mật khẩu tạm</span>' : '') + '</td><td class="g51-acts">' + userActions(u) + '</td></tr>';
      }).join('') : '<tr><td colspan="8" class="g32-muted">Đang tải…</td></tr>') +
      '</tbody></table></div></div>';
    return h;
  }
  G.usersPanelHtml = usersPanel;
  // V5.1: nút thao tác trên từng dòng tài khoản
  function userActions(u) {
    if (U.role === 'bod') return (u.role === 'admin' || u.role === 'bod' || u.id === U.id) ? '<span class="g32-muted">—</span>' : '<button class="ghost" onclick="g32EditUser(' + u.id + ')">Điều phối</button>';
    return '<button class="ghost" onclick="g32EditUser(' + u.id + ')">Sửa</button>' +
      '<button class="ghost g51-ib" title="Đổi tên đăng nhập" aria-label="Đổi tên đăng nhập @' + E(u.username) + '" onclick="g51RenameUser(' + u.id + ')">@</button>' +
      (u.id === U.id ? '' : '<button class="ghost g51-ib g51-danger" title="Xoá tài khoản" aria-label="Xoá tài khoản @' + E(u.username) + '" onclick="g51DeleteUser(' + u.id + ')">' + (G.icon && G.icon('trash') || '✕') + '</button>');
  }
  function settingsHtml() {
    var h = '';
    if (server) {
      h += '<div class="card g32-panel"><div class="between"><div><span class="eyebrow">TÀI KHOẢN CỦA TÔI</span><h3>' + E(U.name) + ' <small class="g32-muted">@' + E(U.username) + ' · ' + E(U.roleTitle) + '</small></h3></div>' +
        '<div class="g32-actions"><button class="ghost" onclick="g32ChangePassword()">Đổi mật khẩu</button><button class="ghost" title="Dùng khi giao diện không cập nhật bản mới" onclick="(window.GokuSync?GokuSync.flush():Promise.resolve()).then(function(){location.href=\'/reset\'})">↻ Làm mới ứng dụng</button><button class="ghost" onclick="g32Logout()">Đăng xuất</button></div><p class="g32-muted" style="margin:6px 0 0">Phiên bản V' + E(G.version) + ' · bản dựng ' + E(String(G.build || '').split('-')[1] || '—') + '</p></div></div>';
    } else {
      // Không hiển thị nhãn phát triển trong giao diện người dùng.
    }
    h += usersPanel();
    if (server && U.role === 'admin') {
      h += '<div class="card g32-panel"><span class="eyebrow">DỮ LIỆU & AN TOÀN</span><h3>Sao lưu, nhật ký thay đổi</h3>' +
        '<div class="g32-actions left"><button class="btn" onclick="g32Backup()">⬇ Tải bản sao lưu CSDL</button><button class="ghost" onclick="g32LoadAudit()">Xem nhật ký thay đổi</button>' +
        (state.g32RealData ? '<span class="g32-muted">Đang dùng dữ liệu thật từ ' + E(new Date(state.g32RealData.since).toLocaleDateString('vi-VN')) + '</span> ' : '') + (server ? '<button class="ghost" onclick="g32CleanOrphans()">Dọn phiếu thu / việc không còn hợp đồng</button><button class="ghost" onclick="g47CleanDemo()">Bỏ tên nhân sự demo</button>' : '') + '<button class="ghost danger" onclick="g32StartReal()">' + (state.g32RealData ? 'Xoá toàn bộ dữ liệu kinh doanh' : 'Xoá dữ liệu mẫu, bắt đầu dữ liệu thật') + '</button>' + '</div>' +
        (auditRows ? '<div class="g32-tablewrap" style="max-height:360px"><table class="g32-table"><thead><tr><th>Thời gian</th><th>Người</th><th>Dữ liệu</th><th>Thao tác</th><th>Bản ghi</th></tr></thead><tbody>' + auditRows.map(function (a) {
          return '<tr><td>' + E(new Date(a.at.replace(' ', 'T') + 'Z').toLocaleString('vi-VN')) + '</td><td>' + E(a.user) + '</td><td>' + E(a.key) + '</td><td>' + E(a.action) + '</td><td>' + E((a.item_id ? '#' + a.item_id + ' ' : '') + (a.summary || '')) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '') + '</div>';
    }
    return h;
  }

  // ---------- Gắn vào giao diện sau mỗi lần render ----------
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    // vai trò mô phỏng: chỉ Admin được "xem như" vai trò khác
    var sel = document.querySelector('select.v2-role');
    if (sel && server) {
      if (U.role !== 'admin') sel.style.display = 'none';
      else { sel.title = 'Admin: xem giao diện như vai trò khác (dữ liệu & quyền thật vẫn theo tài khoản)'; if (sel.options[0] && !/Xem như/.test(sel.options[0].textContent)) Array.prototype.forEach.call(sel.options, function (o) { if (o.value !== 'admin') o.textContent = 'Xem như: ' + o.textContent.replace(/^Xem như: /, ''); }); }
    }
    var av = document.querySelector('.topRight .avatar');
    if (av) {
      var nm = G.me();
      av.textContent = nm.split(/\s+/).filter(Boolean).slice(-2).map(function (w) { return w[0]; }).join('').toUpperCase() || 'G';
      av.title = server ? nm + ' · bấm để đổi mật khẩu / đăng xuất' : 'Bản demo';
      av.style.cursor = 'pointer'; av.onclick = window.g32UserMenu;
    }
    if (page === 'settings') {
      var c = document.querySelector('main .content');
      if (c && !document.getElementById('g32-settings')) {
        var box = document.createElement('div'); box.id = 'g32-settings'; box.innerHTML = settingsHtml();
        var h1 = c.querySelector('h1'); var anchor = h1 && h1.parentElement === c ? h1.nextElementSibling : null;
        if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(box, anchor.nextSibling); else c.insertBefore(box, c.firstChild);
      }
    }
  });

  // Khôi phục dữ liệu mẫu trên máy chủ sẽ ghi đè dữ liệu của cả team → chỉ Admin, xác nhận 2 lớp
  if (server && typeof window.reset === 'function') {
    var baseReset = window.reset;
    window.reset = function () {
      if (U.role !== 'admin') { notice('Chỉ Admin được khôi phục dữ liệu mẫu trên máy chủ'); return; }
      var w = prompt('CẢNH BÁO: thao tác này thay TOÀN BỘ dữ liệu dùng chung của cả team bằng dữ liệu mẫu.\nNên tải bản sao lưu trước (Cấu hình → Sao lưu).\n\nGõ KHOI PHUC MAU để tiếp tục:');
      if (w !== 'KHOI PHUC MAU') { if (w !== null) notice('Chưa xác nhận đúng, không thay đổi gì'); return; }
      var c = window.confirm; window.confirm = function () { return true; };
      try { baseReset.apply(this, arguments); } finally { window.confirm = c; }
    };
  }
  if (server && U.mustChange) setTimeout(function () { window.g32ChangePassword(true); }, 800);
  if (server && (U.role === 'admin' || U.role === 'bod')) loadUsers(); // V5.1: Ban giám đốc xem đủ danh sách tài khoản
  else if (server) G.api('/api/users').then(function (r) { if (r.ok) { G.users = r.data.users; try { (G.safeRender || render)(); } catch (e) {} } }); // V4.6.3: vẽ lại để danh sách Sales lấy tài khoản thật
})();
