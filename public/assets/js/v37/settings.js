/* Goku CRM V3.7 · Cấu hình
   - Nhân viên: chỉ thấy và sửa tài khoản của chính mình (không thấy trường động, trợ lý, kiểm tra hệ thống…)
   - Quản trị hệ thống: thêm Phân quyền dữ liệu theo vai trò, cấu hình Zalo OA / Lark ngay trong CRM */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server', U = G.user || {};
  var E = G.esc;
  var admin = function () { return !server || U.role === 'admin'; };
  G.v37 = G.v37 || {};
  var adm = { data: null, loading: false, msg: {} };

  // ---------- Dữ liệu cấu hình tích hợp (Admin) ----------
  function loadAdmin(force) {
    if (!server || U.role !== 'admin' || adm.loading || (adm.data && !force)) return Promise.resolve(adm.data);
    adm.loading = true;
    return G.api('/api/admin/settings').then(function (r) {
      adm.loading = false;
      if (r.ok) { adm.data = r.data; if (G.integrations) { G.integrations.zalo = r.data.zalo; } try { render(); } catch (e) {} }
      return adm.data;
    });
  }
  G.v37.loadAdmin = loadAdmin;
  G.v37.adminSettings = function () { return adm.data; };
  var SRC = { crm: '<span class="g32-pill ok">Đã lưu trong CRM</span>', env: '<span class="g32-pill">Từ file .env</span>', '': '' };
  // Biểu mẫu cấu hình chung cho một nhóm (ai | zalo | lark)
  G.v37.settingsForm = function (sec, opts) {
    opts = opts || {};
    if (!adm.data) { loadAdmin(); return '<p class="g32-muted">Đang tải cấu hình…</p>'; }
    var s = adm.data.settings[sec]; if (!s) return '';
    var only = opts.fields, f = s.fields;
    var keys = Object.keys(f).filter(function (k) { return !only || only.indexOf(k) >= 0; });
    return '<div class="v37-form" data-sec="' + sec + '"><div class="g32-grid2">' + keys.map(function (k) {
      var x = f[k], id = 'v37s_' + sec + '_' + k, lab = (opts.labels && opts.labels[k]) || x.label;
      if (x.type === 'bool') return '<label class="g32-label"><span><input type="checkbox" id="' + id + '" ' + (x.value === true || x.value === 'true' ? 'checked' : '') + '> ' + E(lab) + '</span></label>';
      if (x.secret) return '<label class="g32-label">' + E(lab) + ' ' + (x.set ? '<small class="g32-muted">đang dùng ' + E(x.hint) + '</small>' : '<small class="g32-red">chưa có</small>') +
        '<input class="field" id="' + id + '" type="password" autocomplete="new-password" placeholder="' + (x.set ? 'Để trống nếu giữ nguyên' : 'Dán khoá vào đây') + '">' +
        (x.source === 'crm' ? '<a href="#" class="g32-link" onclick="event.preventDefault();v37ClearSetting(\'' + sec + '\',\'' + k + '\')">Xoá khoá đã lưu</a>' : '') + '</label>';
      if (opts.selects && opts.selects[k]) {
        var list = opts.selects[k].slice(); if (x.value && list.indexOf(x.value) < 0) list.unshift(x.value);
        return '<label class="g32-label">' + E(lab) + '<select class="field" id="' + id + '">' + list.map(function (m) { return '<option value="' + E(m) + '"' + (m === (x.value || '') ? ' selected' : '') + '>' + (m === '' ? '(dùng chung model ở trên)' : E(m)) + '</option>'; }).join('') + '</select></label>';
      }
      return '<label class="g32-label">' + E(lab) + '<input class="field" id="' + id + '" ' + (x.type === 'number' ? 'type="number" step="any"' : '') + ' value="' + E(x.value == null ? '' : x.value) + '"></label>';
    }).join('') + '</div><div class="g32-actions left"><button class="btn" onclick="v37SaveSetting(\'' + sec + '\')">Lưu cấu hình ' + E(s.label) + '</button><span class="g32-muted" id="v37s_msg_' + sec + '">' + E(adm.msg[sec] || '') + '</span></div></div>';
  };
  window.v37SaveSetting = function (sec) {
    var s = adm.data && adm.data.settings[sec]; if (!s) return;
    var values = {};
    document.querySelectorAll('.v37-form[data-sec="' + sec + '"] [id^="v37s_' + sec + '_"]').forEach(function (el) {
      var k = el.id.slice(('v37s_' + sec + '_').length);
      values[k] = el.type === 'checkbox' ? el.checked : el.value;
    });
    var msg = document.getElementById('v37s_msg_' + sec); if (msg) msg.textContent = 'Đang lưu…';
    G.api('/api/admin/settings/' + sec, { method: 'PUT', body: { values: values } }).then(function (r) {
      if (!r.ok) { adm.msg[sec] = ''; if (msg) msg.textContent = ''; notice((r.data && r.data.error) || 'Không lưu được'); return; }
      adm.data.settings = r.data.settings; if (r.data.zalo) adm.data.zalo = r.data.zalo; if (r.data.ai) adm.data.ai = r.data.ai;
      if (G.integrations) { G.integrations.zalo = adm.data.zalo; G.integrations.ai = adm.data.ai; }
      adm.msg[sec] = '✓ Đã lưu lúc ' + new Date().toLocaleTimeString('vi-VN');
      notice('Đã lưu cấu hình ' + s.label + '. Có hiệu lực ngay, không cần khởi động lại.'); render();
    });
  };
  window.v37ClearSetting = function (sec, k) {
    G.ask('Xoá giá trị đã lưu trong CRM? Hệ thống sẽ dùng lại giá trị trong file .env (nếu có).', { ok: 'Xoá', danger: true }).then(function (y) {
      if (!y) return;
      G.api('/api/admin/settings/' + sec, { method: 'PUT', body: { clear: [k] } }).then(function (r) { if (r.ok) { adm.data.settings = r.data.settings; render(); } else notice(r.data && r.data.error); });
    });
  };

  // ---------- Zalo OA (Admin) ----------
  G.v37.zaloAdmin = function () {
    if (!adm.data) { loadAdmin(); return '<div class="card g32-panel">Đang tải cấu hình Zalo OA…</div>'; }
    var z = adm.data.zalo || {};
    var st = !z.configured ? '<span class="g32-pill off">Chưa nhập App ID / Secret</span>' : z.connected ? '<span class="g32-pill ok">Đã kết nối OA' + (z.oaId ? ' · ' + E(z.oaId) : '') + '</span>' : '<span class="g32-pill warn">Chưa cấp quyền OA</span>';
    return '<div class="card g32-panel v37-zalo" id="v37-zalo"><div class="between"><div><span class="eyebrow">QUẢN TRỊ · KẾT NỐI ZALO OFFICIAL ACCOUNT</span><h3 style="margin:4px 0">Cấu hình Zalo OA ' + st + '</h3></div>' +
      '<div class="g32-actions">' + (z.configured ? '<a class="btn" href="/api/zalo/oauth/start">' + (z.connected ? '↻ Cấp quyền lại' : '🔗 Kết nối Zalo OA') + '</a>' : '') + (z.connected ? '<button class="ghost danger" onclick="v37ZaloDisconnect()">Ngắt kết nối</button>' : '') + '</div></div>' +
      '<ol class="v37-steps"><li>Vào <b>developers.zalo.me</b> → tạo/chọn ứng dụng → <b>Liên kết với OA</b> của Goku.</li>' +
      '<li>Trong ứng dụng → <b>Official Account → Thiết lập chung</b>: dán <b>Callback URL</b> bên dưới; bật quyền gửi/nhận tin nhắn.</li>' +
      '<li>Mục <b>Webhook</b>: dán <b>Webhook URL</b>, bật các sự kiện <i>user_send_text, user_send_image, user_send_sticker, user_send_file, user_send_link, user_send_location, user_send_audio, user_send_video, follow, unfollow, oa_send_text, user_seen_message</i>.</li>' +
      '<li>Nhập App ID, App Secret, OA Secret Key bên dưới → <b>Lưu</b> → bấm <b>Kết nối Zalo OA</b> và đăng nhập bằng tài khoản quản trị OA.</li></ol>' +
      '<div class="g32-kv"><span>Callback URL (OAuth)</span><code>' + E(z.callbackUrl || '') + '</code><span>Webhook URL</span><code>' + E(z.webhookUrl || '') + '</code>' +
      (z.accessExpires ? '<span>Access token hết hạn</span><code>' + new Date(z.accessExpires).toLocaleString('vi-VN') + ' (tự làm mới)</code>' : '') + (z.lastError ? '<span>Lỗi gần nhất</span><code class="g32-red">' + E(z.lastError) + '</code>' : '') + '</div>' +
      G.v37.settingsForm('zalo') + '</div>';
  };
  window.v37ZaloDisconnect = function () {
    G.ask('Ngắt kết nối Zalo OA? CRM sẽ dừng nhận/gửi tin cho tới khi kết nối lại.', { ok: 'Ngắt kết nối', danger: true }).then(function (y) {
      if (!y) return;
      G.api('/api/zalo/disconnect', { method: 'POST' }).then(function (r) { if (r.ok) { adm.data.zalo = r.data.zalo; if (G.integrations) G.integrations.zalo = r.data.zalo; render(); notice('Đã ngắt kết nối Zalo OA'); } });
    });
  };

  // ---------- Phân quyền dữ liệu (Admin) ----------
  var ROLE_ORDER = ['bod', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff', 'account_lead', 'account_staff', 'production_lead', 'production', 'project_admin', 'accountant'];
  function scopeMatrix() {
    var m = G.scopeMeta; if (!m) return '<div class="card g32-panel">Đang tải phân quyền dữ liệu…</div>';
    var saved = (state.dataScopes && state.dataScopes.matrix) || {};
    var roles = (G.roles || {});
    var lv = function (role, mod) { return (saved[role] && saved[role][mod]) || m.defaults[role][mod]; };
    return '<div class="card g32-panel" id="v37-scopes"><div class="between"><div><span class="eyebrow">QUẢN TRỊ · PHÂN QUYỀN DỮ LIỆU</span><h3 style="margin:4px 0">Mỗi vai trò được xem dữ liệu đến đâu</h3>' +
      '<p class="g32-muted">Máy chủ lọc dữ liệu theo bảng này trước khi gửi xuống trình duyệt: <b>Của mình</b> = được giao cho / do mình tạo · <b>Cả phòng</b> = mọi người cùng phòng ban (và cùng Phòng/nhóm nếu có) · <b>Toàn bộ</b> = cả công ty. ' +
      'Ẩn/hiện menu vẫn cấu hình ở Trung tâm quản trị. Trưởng phòng: đặt "Phạm vi dữ liệu = Cả phòng" ở từng tài khoản.</p></div>' +
      '<div class="g32-actions"><button class="ghost" onclick="v37ResetScopes()">Về mặc định</button><button class="btn" onclick="v37SaveScopes()">Lưu phân quyền</button></div></div>' +
      '<div class="g32-tablewrap"><table class="g32-table v37-matrix"><thead><tr><th>Vai trò</th>' + m.modules.map(function (k) { return '<th>' + E(m.labels[k]) + '</th>'; }).join('') + '<th title="Lead do Marketing / hệ thống giao cho nhân viên">Sửa / xoá Lead<br>người khác giao</th></tr></thead><tbody>' +
      ROLE_ORDER.filter(function (r) { return m.defaults[r]; }).map(function (r) {
        return '<tr><td><b>' + E(roles[r] || r) + '</b></td>' + m.modules.map(function (k) {
          var cur = lv(r, k);
          return '<td><select class="field v37-lv lv-' + cur + '" data-role="' + r + '" data-mod="' + k + '" onchange="this.className=\'field v37-lv lv-\'+this.value">' + m.levels.map(function (l) { return '<option value="' + l + '"' + (l === cur ? ' selected' : '') + '>' + E(m.levelLabels[l]) + '</option>'; }).join('') + '</select></td>';
        }).join('') + '<td>' + (function () { var ep = (state.dataScopes && state.dataScopes.editPolicy) || {}, def = { sales: 'approval', mkt_staff: 'approval', account_staff: 'approval' }; var cur = ep[r] || def[r] || 'free'; return '<select class="field v37-ep" data-role="' + r + '"><option value="approval"' + (cur === 'approval' ? ' selected' : '') + '>Cần quản lý duyệt</option><option value="free"' + (cur === 'free' ? ' selected' : '') + '>Tự sửa</option></select>'; })() + '</td></tr>';
      }).join('') + '<tr><td><b>Quản trị hệ thống</b></td><td colspan="' + (m.modules.length + 1) + '" class="g32-muted">Luôn xem toàn bộ, tự sửa / duyệt mọi yêu cầu</td></tr></tbody></table></div>' +
      (state.dataScopes && state.dataScopes.updatedAt ? '<p class="legend">Cập nhật lần cuối ' + E(new Date(state.dataScopes.updatedAt).toLocaleString('vi-VN')) + ' · ' + E(state.dataScopes.by || '') + '</p>' : '') + '</div>';
  }
  window.v37SaveScopes = function () {
    var m = G.scopeMeta, matrix = {};
    document.querySelectorAll('#v37-scopes select.v37-lv').forEach(function (s) {
      var r = s.dataset.role, k = s.dataset.mod;
      if (s.value !== m.defaults[r][k]) { matrix[r] = matrix[r] || {}; matrix[r][k] = s.value; }
    });
    var editPolicy = {};
    document.querySelectorAll('#v37-scopes select.v37-ep').forEach(function (s) { editPolicy[s.dataset.role] = s.value; });
    state.dataScopes = { matrix: matrix, editPolicy: editPolicy, push: (state.dataScopes && state.dataScopes.push) || undefined, updatedAt: new Date().toISOString(), by: G.me() };
    save(); render(); notice('Đã lưu phân quyền dữ liệu. Nhân viên thấy thay đổi trong vòng 10 giây.');
  };
  window.v37ResetScopes = function () { state.dataScopes = { matrix: {}, editPolicy: {}, push: (state.dataScopes && state.dataScopes.push) || undefined, updatedAt: new Date().toISOString(), by: G.me() }; save(); render(); notice('Đã về phân quyền mặc định'); };

  // ---------- Trang Cấu hình của nhân viên: chỉ tài khoản của mình ----------
  var ROLE_SCOPE = { none: 'Không có quyền', own: 'Của tôi', team: 'Cả phòng', all: 'Toàn bộ' };
  function mySettings() {
    var m = G.scopeMeta, lv = (G.scope && G.scope.levels) || {};
    return '<div class="hrow"><div><h1 class="title">Tài khoản của tôi</h1><p class="sub">Thông tin đăng nhập, liên hệ và phạm vi dữ liệu của anh/chị.</p></div></div>' +
      '<div class="card g32-panel"><div class="between"><div><span class="eyebrow">TÀI KHOẢN</span><h3 style="margin:4px 0">' + E(U.name) + ' <small class="g32-muted">@' + E(U.username) + '</small></h3>' +
      '<p class="g32-muted">' + E(U.title || U.roleTitle) + (U.team ? ' · Phòng/nhóm ' + E(U.team) : '') + '</p></div><div class="g32-actions"><button class="ghost" onclick="g32ChangePassword()">Đổi mật khẩu</button><button class="ghost" onclick="g32Logout()">Đăng xuất</button></div></div>' +
      '<div class="g32-grid2" style="margin-top:12px"><label class="g32-label">Họ và tên<input class="field" value="' + E(U.name) + '" disabled title="Liên hệ Quản trị hệ thống để đổi họ tên"></label>' +
      '<label class="g32-label">Vai trò<input class="field" value="' + E(U.roleTitle) + '" disabled></label>' +
      '<label class="g32-label">Email<input class="field" id="v37me_email" value="' + E(U.email || '') + '"></label>' +
      '<label class="g32-label">Điện thoại<input class="field" id="v37me_phone" value="' + E(U.phone || '') + '"></label>' +
      '<label class="g32-label">Cách trợ lý xưng hô<select class="field" id="v37me_gender">' + ['Nam', 'Nữ', 'Không xác định'].map(function (g) { return '<option' + (g === U.gender ? ' selected' : '') + '>' + g + '</option>'; }).join('') + '</select></label></div>' +
      '<div class="g32-actions left"><button class="btn" onclick="v37SaveMe()">Lưu thông tin</button><span class="g32-muted">Họ tên, vai trò và phòng do Quản trị hệ thống cập nhật.</span></div></div>' +
      (m ? '<div class="card g32-panel"><span class="eyebrow">PHẠM VI DỮ LIỆU CỦA TÔI</span><div class="v37-mychips">' + m.modules.map(function (k) { return '<span class="v37-chip lv-' + (lv[k] || 'none') + '"><b>' + E(m.labels[k]) + '</b>' + ROLE_SCOPE[lv[k] || 'none'] + (G.scope && G.scope.readonly && G.scope.readonly[k] ? ' · chỉ xem' : '') + '</span>'; }).join('') + '</div>' +
        '<p class="legend">“Của tôi”: chỉ khách hàng, Lead, cơ hội… được giao cho anh/chị hoặc do anh/chị tạo. Cần mở rộng, liên hệ trưởng phòng hoặc Quản trị hệ thống.</p></div>' : '');
  }
  window.v37SaveMe = function () {
    var v = function (k) { return document.getElementById('v37me_' + k).value; };
    G.api('/api/auth/profile', { method: 'PATCH', body: { email: v('email'), phone: v('phone'), gender: v('gender') } }).then(function (r) {
      if (!r.ok) { notice((r.data && r.data.error) || 'Không lưu được'); return; }
      Object.assign(U, r.data.user); notice('Đã lưu thông tin tài khoản'); render();
    });
  };

  // ---------- Gắn vào trang ----------
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    if (!server) return;
    // Trang Zalo OA: Admin cấu hình ngay tại chỗ; nhân viên chỉ thấy trạng thái
    if (page === 'zalo') {
      var zp = document.getElementById('g32-zalo');
      if (zp && !zp.dataset.v37) {
        zp.dataset.v37 = '1';
        if (admin()) zp.outerHTML = G.v37.zaloAdmin().replace('id="v37-zalo"', 'id="g32-zalo" data-v37="1"');
        else { var root = document.querySelector('main .content');
          if (root) { root.querySelectorAll('.v30-oa-card').forEach(function (e) { e.remove(); });
            root.querySelectorAll('button, span, a').forEach(function (e) { if (e.children.length < 2 && /^(⚙\s*)?(Thiết lập OA|Kết nối OA)$|DỮ LIỆU DEMO/.test(e.textContent.trim())) e.remove(); }); }
          var z = (G.integrations && G.integrations.zalo) || {}; zp.innerHTML = '<b>Zalo OA:</b> ' + (z.connected ? '<span class="g32-pill ok">Đang kết nối – tin nhắn khách tự vào hộp thư</span>' : '<span class="g32-pill warn">Chưa kết nối – tin nhắn chỉ lưu nội bộ</span>'); }
      }
    }
    if (!admin()) {
      // Đổi tên menu Cấu hình thành Tài khoản của tôi
      document.querySelectorAll('.side .nav').forEach(function (b) { if (/goto\('settings'\)/.test(b.getAttribute('onclick') || '')) { var s = b.querySelectorAll('span')[1]; if (s) s.textContent = 'Tài khoản của tôi'; } });
      if (page === 'settings') {
        var c = document.querySelector('main .content'); if (c && !c.querySelector('#v37-me')) { c.innerHTML = '<div id="v37-me">' + mySettings() + '</div>'; }
        // các thẻ cũ gắn thẳng vào body (V1.7) không hiển thị cho nhân viên
        Array.prototype.forEach.call(document.body.children, function (el) { if (el.classList && el.classList.contains('card')) el.remove(); });
      }
      return;
    }
    if (page === 'settings') {
      var root = document.querySelector('main .content'); if (!root) return;
      if (!G.roles && G.api) G.api('/api/users').then(function (r) { if (r.ok) { G.roles = r.data.roles; render(); } });
      var anchor = document.getElementById('g32-settings');
      if (!document.getElementById('v37-admin')) {
        var box = document.createElement('div'); box.id = 'v37-admin';
        box.innerHTML = scopeMatrix() + G.v37.zaloAdmin() +
          '<div class="card g32-panel"><span class="eyebrow">QUẢN TRỊ · LARK (LỊCH, EMAIL, NGHỈ PHÉP)</span><h3 style="margin:4px 0">Cấu hình Lark ' + (adm.data && adm.data.lark && adm.data.lark.enabled ? '<span class="g32-pill ok">Đang bật</span>' : '<span class="g32-pill off">Chưa bật</span>') + '</h3>' + G.v37.settingsForm('lark') + '</div>' +
          '<div id="g510-gdrive" data-v40tab="integr">' + G.v510Drive.card() + '</div>' +
          '<div id="g512-pmcfg" data-v40tab="integr">' + G.v512PM.card() + '</div>' +
          '<div class="card g32-panel"><span class="eyebrow">QUẢN TRỊ · AI BÁO GIÁ & TRỢ LÝ</span><h3 style="margin:4px 0">Cấu hình AI nằm trong AI Báo giá</h3><p class="g32-muted">Khoá API, model, hạn mức, hướng dẫn huấn luyện trợ lý và duyệt báo giá cho AI học.</p><button class="btn" onclick="v37OpenAIConfig()">Mở Cấu hình AI →</button></div>';
        if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(box, anchor.nextSibling); else root.appendChild(box);
      }
    }
  });
  // ---------- V5.10 · Google Drive báo giá (Admin cấu hình một lần, cả công ty dùng chung) ----------
  var GD = { data: null, loading: false, busy: false, link: null };
  function gdLoad() {
    if (!server || GD.loading) return;
    GD.loading = true;
    G.api('/api/gdrive/config').then(function (r) { GD.loading = false; GD.data = r.ok ? r.data : { error: (r.data && r.data.error) || ('Lỗi ' + r.status) }; gdPaint(); });
  }
  function gdPaint() { var el = document.getElementById('g510-gdrive'); if (el) el.innerHTML = G.v510Drive.card(); }
  G.v510Drive = {
    card: function () {
      if (!server) return '<div class="card g32-panel"><span class="eyebrow">QUẢN TRỊ · GOOGLE DRIVE BÁO GIÁ</span><h3 style="margin:4px 0">Google Drive báo giá</h3><p class="g32-muted">Bản offline không kết nối Google Drive. Trên máy chủ, Admin nhập Client ID / Client Secret ở đây rồi bấm Kết nối.</p></div>';
      if (!GD.data) { gdLoad(); return '<div class="card g32-panel">Đang tải cấu hình Google Drive…</div>'; }
      var d = GD.data;
      if (d.error) return '<div class="card g32-panel"><span class="eyebrow">QUẢN TRỊ · GOOGLE DRIVE BÁO GIÁ</span><p class="g32-red">Không đọc được cấu hình: ' + E(d.error) + '</p><p class="g32-muted">Máy chủ chưa có bản cập nhật V5.10 (modul Quản trị).</p></div>';
      var st = !d.configured ? '<span class="g32-pill off">Chưa nhập Client ID / Secret</span>' : d.connected ? '<span class="g32-pill ok">Đã kết nối · ' + E(d.account) + '</span>' : '<span class="g32-pill warn">Chưa kết nối tài khoản Drive</span>';
      var cp = function (v) { return '<code>' + E(v) + '</code> <button class="ghost g32-sm" type="button" onclick="g510Copy(\'' + E(String(v).replace(/'/g, '')) + '\')">Chép</button>'; };
      var ln = GD.link ? '<p class="legend">✓ Thư mục: <a href="' + E(GD.link.root) + '" target="_blank" rel="noopener">' + E(d.rootName) + '</a> / <a href="' + E(GD.link.year) + '" target="_blank" rel="noopener">' + E(GD.link.yearName) + '</a></p>' : d.rootLink ? '<p class="legend">Thư mục gốc: <a href="' + E(d.rootLink) + '" target="_blank" rel="noopener">' + E(d.rootName) + ' ↗</a> · ' + (d.files || 0) + ' file báo giá</p>' : '';
      return '<div class="card g32-panel g510-gd"><div class="between"><div><span class="eyebrow">QUẢN TRỊ · GOOGLE DRIVE BÁO GIÁ (CƠ HỘI)</span><h3 style="margin:4px 0">Google Drive báo giá ' + st + '</h3>' +
        '<p class="g32-muted" style="margin:0">Cơ hội → nút <b>Tạo folder & báo giá</b> sẽ lưu file Excel theo mẫu vào Drive dùng chung: <b>' + E(d.rootName) + ' / ' + new Date().getFullYear() + (d.perQuote ? ' / QUOTE#### - Khách hàng' : '') + ' / QUOTE#### - Khách hàng - Tên cơ hội.xlsx</b>.</p></div>' +
        '<div class="g32-actions">' + (d.configured ? '<button class="btn" onclick="g510Connect()">' + (d.connected ? '↻ Kết nối lại' : '🔗 Kết nối Google Drive') + '</button>' : '') +
        (d.connected ? '<button class="ghost" onclick="g510Test()"' + (GD.busy ? ' disabled' : '') + '>📁 Kiểm tra / tạo thư mục</button><button class="ghost danger" onclick="g510Disconnect()">Ngắt kết nối</button>' : '') + '</div></div>' +
        '<details class="g510-help"><summary class="g32-link">Hướng dẫn lấy Client ID / Client Secret (làm 1 lần)</summary><ol class="v37-steps">' +
        '<li>Đăng nhập <b>console.cloud.google.com</b> bằng <b>' + E(d.email || 'goku.kinhdoanh@gmail.com') + '</b> → tạo / chọn project → <b>APIs & Services → Library</b> → bật <b>Google Drive API</b>.</li>' +
        '<li><b>OAuth consent screen</b>: User type <b>External</b>, thêm scope <code>.../auth/drive.file</code>. Bấm <b>Publish app</b> (In production) – nếu để Testing, Google tự ngắt kết nối sau 7 ngày.</li>' +
        '<li><b>Credentials → Create credentials → OAuth client ID → Web application</b>. Dán 2 địa chỉ bên dưới vào <i>Authorized JavaScript origins</i> và <i>Authorized redirect URIs</i>.</li>' +
        '<li>Chép <b>Client ID</b> và <b>Client Secret</b> vào ô bên dưới → <b>Lưu</b> → <b>Kết nối Google Drive</b>, đăng nhập đúng tài khoản Drive dùng chung, bấm Cho phép (nếu Google cảnh báo "chưa xác minh" → Nâng cao → Tiếp tục).</li></ol></details>' +
        '<div class="g32-kv"><span>Authorized JavaScript origin</span><span>' + cp(d.origin || location.origin) + '</span><span>Authorized redirect URI</span><span>' + cp(d.redirectUri || '') + '</span>' +
        (d.connectedAt ? '<span>Kết nối lúc</span><code>' + new Date(d.connectedAt).toLocaleString('vi-VN') + ' · ' + E(d.connectedBy || '') + '</code>' : '') + (d.lastError ? '<span>Lỗi gần nhất</span><code class="g32-red">' + E(d.lastError) + '</code>' : '') + '</div>' +
        (/^http:\/\//.test(d.redirectUri || '') && !/localhost|127\.0\.0\.1/.test(d.redirectUri || '') ? '<p class="g32-warn">Địa chỉ CRM đang là http – Google chỉ chấp nhận https. Sửa <code>PUBLIC_URL</code> trong .env thành địa chỉ https thật rồi khởi động lại CRM.</p>' : '') +
        '<div class="g32-grid2">' +
        '<label class="g32-label">Client ID<input class="field" id="g510_cid" value="' + E(d.clientId || '') + '" placeholder="xxxx.apps.googleusercontent.com" autocomplete="off"></label>' +
        '<label class="g32-label">Client Secret ' + (d.hasSecret ? '<span class="g32-pill ok">Đã lưu (mã hoá)</span>' : '') + '<input class="field" id="g510_sec" type="password" value="" placeholder="' + (d.hasSecret ? 'Để trống nếu không đổi' : 'GOCSPX-…') + '" autocomplete="new-password"></label>' +
        '<label class="g32-label">Tài khoản Drive dùng chung<input class="field" id="g510_email" type="email" value="' + E(d.email || '') + '" placeholder="goku.kinhdoanh@gmail.com"><small class="g32-muted">Kết nối bằng tài khoản khác sẽ bị từ chối.</small></label>' +
        '<label class="g32-label">Tên thư mục gốc<input class="field" id="g510_root" value="' + E(d.rootName || 'Goku - Báo giá') + '"></label>' +
        '<label class="g32-check"><input type="checkbox" id="g510_perq"' + (d.perQuote ? ' checked' : '') + '> Tạo thêm thư mục riêng cho từng Quote (để lưu kèm brief, hình ảnh…)</label>' +
        '<label class="g32-check"><input type="checkbox" id="g510_auto"' + (d.auto ? ' checked' : '') + '> Tự tạo file báo giá khi Cơ hội chuyển sang bước <b>Báo giá</b></label>' +
        '</div><div class="g32-actions" style="margin-top:10px"><button class="btn" onclick="g510Save()"' + (GD.busy ? ' disabled' : '') + '>Lưu cấu hình</button></div>' + ln +
        (d.log && d.log.length ? '<details><summary class="g32-link">Nhật ký Google Drive (' + d.log.length + ' gần nhất)</summary><div class="tblwrap"><table class="tbl g32-tbl"><thead><tr><th>Lúc</th><th>Người</th><th>Việc</th><th>Kết quả</th></tr></thead><tbody>' +
          d.log.map(function (x) { return '<tr><td>' + E(x.at) + '</td><td>' + E(x.user_name) + '</td><td>' + E(x.action) + (x.deal_id ? ' · CH ' + E(x.deal_id) : '') + '</td><td class="' + (x.ok ? '' : 'g32-red') + '">' + (x.ok ? '✓ ' : '✕ ') + E(x.msg) + '</td></tr>'; }).join('') + '</tbody></table></div></details>' : '') +
        '</div>';
    },
    reload: function () { GD.data = null; gdLoad(); }
  };
  window.g510Copy = function (t) {
    var done = function () { notice('Đã chép'); };
    if (navigator.clipboard && window.isSecureContext !== false) navigator.clipboard.writeText(t).then(done, function () { prompt('Chép địa chỉ này:', t); });
    else prompt('Chép địa chỉ này:', t);
  };
  window.g510Save = function () {
    var v = function (id) { var e = document.getElementById(id); return e ? e.value : undefined; }, c = function (id) { var e = document.getElementById(id); return !!(e && e.checked); };
    var body = { clientId: v('g510_cid'), email: v('g510_email'), rootName: v('g510_root'), perQuote: c('g510_perq'), auto: c('g510_auto') };
    var sec = v('g510_sec'); if (sec) body.clientSecret = sec;
    GD.busy = true; gdPaint();
    G.api('/api/gdrive/config', { method: 'PUT', body: body }).then(function (r) { GD.busy = false; if (r.ok) { GD.data = r.data; notice('Đã lưu cấu hình Google Drive'); } else notice((r.data && r.data.error) || 'Không lưu được'); gdPaint(); });
  };
  window.g510Connect = function () {
    G.api('/api/gdrive/connect').then(function (r) { if (r.ok && r.data.url) location.href = r.data.url; else notice((r.data && r.data.error) || 'Không mở được trang đăng nhập Google'); });
  };
  window.g510Disconnect = function () {
    G.ask('Ngắt kết nối Google Drive? Nhân viên sẽ không tạo được file báo giá trên Drive cho tới khi kết nối lại. Thư mục và file đã tạo vẫn còn nguyên trong Drive.', { ok: 'Ngắt kết nối', danger: true }).then(function (y) {
      if (!y) return; G.api('/api/gdrive/disconnect', { method: 'POST' }).then(function (r) { if (r.ok) { GD.data = r.data; notice('Đã ngắt kết nối Google Drive'); } else notice((r.data && r.data.error) || 'Không ngắt được'); gdPaint(); });
    });
  };
  window.g510Test = function () {
    GD.busy = true; gdPaint();
    G.api('/api/gdrive/test', { method: 'POST' }).then(function (r) {
      GD.busy = false;
      if (r.ok) { GD.link = { root: r.data.root.link, year: r.data.year.link, yearName: r.data.year.name }; notice('Google Drive hoạt động – đã có thư mục ' + GD.data.rootName + ' / ' + r.data.year.name); G.v510Drive.reload(); }
      else { notice((r.data && r.data.error) || 'Không tạo được thư mục'); G.v510Drive.reload(); }
    });
  };
  (function gdHash() {
    var h = location.hash || ''; if (h.indexOf('gdrive=') < 0) return;
    var p = new URLSearchParams(h.split('?')[1] || '');
    setTimeout(function () { try { if (typeof page !== 'undefined' && page === 'settings' && window.v40SetTab) window.v40SetTab('integr'); } catch (e) {} if (p.get('gdrive') === 'connected') notice('Đã kết nối Google Drive: ' + (p.get('email') || '')); else notice('Kết nối Google Drive chưa thành công: ' + (p.get('msg') || '')); }, 800);
    try { history.replaceState(null, '', location.pathname + '#settings'); } catch (e) {}
  })();

  // ---------- V5.13 · Project Manager là modul gốc của CRM (không còn kết nối pm.goku.agency) ----------
  G.v512PM = {
    card: function () {
      return '<div class="card g32-panel"><span class="eyebrow">QUẢN TRỊ · PROJECT MANAGER (DỰ ÁN)</span><h3 style="margin:4px 0">Project Manager <span class="g32-pill ok">Trong CRM</span></h3>' +
        '<p class="g32-muted" style="margin:0">Từ V5.13, Project Manager chạy ngay trong CRM (dữ liệu, tài khoản, quyền đều ở CRM) – không cần kết nối hay khoá SSO với pm.goku.agency nữa.</p>' +
        '<ul class="v37-steps"><li><b>Phân quyền</b>: Dự án → Project Manager → 🔐 Phân quyền (mặc định theo vai trò CRM, chỉnh riêng từng người).</li>' +
        '<li><b>Chuyển dữ liệu cũ</b>: Dự án → Project Manager → ⇪ Chuyển dữ liệu từ Goku PM (tải gói xuất từ NAS, ghép tài khoản theo email).</li>' +
        '<li>Ảnh: CRM chỉ lưu ảnh xem trước thu nhỏ; file gốc để trên NAS / Google Drive và dán đường dẫn vào node.</li></ul>' +
        (server ? '<div class="g32-actions"><button class="btn" onclick="goto(\'projects\');setTimeout(function(){g512Tab(\'pm\')},30)">Mở Project Manager →</button></div>' : '') + '</div>';
    }
  };

  window.v37OpenAIConfig = function () { state.v28 = state.v28 || {}; state.v28.tab = 'v37ai'; goto('aiQuotes'); };
  if (server && U.role === 'admin') loadAdmin();
  if (server && U.role === 'admin') G.api('/api/users').then(function (r) { if (r.ok) G.roles = r.data.roles; });
})();
