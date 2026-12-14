/* Goku CRM V3.9 · Ứng dụng & bảo mật trong CRM
   - Cấu hình → "Ứng dụng & bảo mật": cài đặt, Goku Bell (bật/tắt, chọn loại thông báo, gửi thử), phiên đăng nhập.
   - Admin: ma trận "Thông báo đẩy theo vai trò", thu hồi phiên & thiết bị của nhân viên (nghỉ việc, mất máy).
   - Đăng xuất an toàn: huỷ đăng ký thông báo của thiết bị, xoá bộ nhớ đệm, có tuỳ chọn đăng xuất mọi thiết bị.
   - Logo Goku thay chữ "G" trên thanh bên. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server', P = window.GokuPWA;
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var MARK = (window.GOKU_ICON_MARK || '/icons/mark.svg');

  function brand() {
    document.querySelectorAll('.side .brand .logo, .side .orglogo').forEach(function (el) {
      if (el.querySelector('img')) return;
      el.classList.add('g39-mark'); el.innerHTML = '<img src="' + MARK + '" alt="Goku">';
    });
  }

  // ---------------- Đăng xuất an toàn ----------------
  window.g32Logout = function (everywhere) {
    var go = function () {
      (window.GokuSync ? GokuSync.flush() : Promise.resolve()).catch(function () {}).then(function () {
        return P ? P.cleanup() : null;
      }).then(function (endpoint) {
        return G.api('/api/auth/logout', { method: 'POST', body: { endpoint: endpoint || undefined, everywhere: !!everywhere } });
      }).catch(function () {}).then(function () { G.memoryState = null; location.replace('/'); });
    };
    if (everywhere && G.ask) G.ask('Đăng xuất tài khoản trên MỌI thiết bị (điện thoại, máy tính khác) và tắt Goku Bell trên các thiết bị đó?', { title: 'Đăng xuất mọi thiết bị', ok: 'Đăng xuất tất cả', danger: true }).then(function (y) { if (y) go(); });
    else go();
  };
  if (!server) { if (G.afterRender) G.afterRender.push(brand); return; }

  // ---------------- Dữ liệu panel ----------------
  var S = { cfg: null, sessions: null, sub: null, loading: false, err: '', busy: '' };
  function load() {
    if (S.loading) return; S.loading = true;
    Promise.all([
      G.api('/api/push/config'), G.api('/api/auth/sessions'),
      P ? P.currentSub().catch(function () { return null; }) : Promise.resolve(null)
    ]).then(function (r) {
      S.cfg = r[0].ok ? r[0].data : null; S.sessions = r[1].ok ? r[1].data.sessions : [];
      S.sub = r[2]; S.loading = false; paint();
    }).catch(function () { S.loading = false; });
  }
  function fmt(t) { if (!t) return '—'; var d = typeof t === 'number' ? new Date(t) : new Date(String(t).replace(' ', 'T') + (/Z|\+/.test(t) ? '' : 'Z')); return isNaN(d) ? String(t) : d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }); }

  function appCard() {
    var inst = P && P.standalone();
    return '<div class="g39-sec"><div class="g39-sec-h"><b>📲 Ứng dụng Goku CRM</b><span class="g32-pill ' + (inst ? 'ok' : '') + '">' + (inst ? 'Đang chạy dạng ứng dụng' : 'Đang chạy trên trình duyệt') + '</span></div>' +
      '<p class="g32-muted">Phiên bản V' + E(G.version) + '. Ứng dụng chỉ lưu tệp giao diện trên thiết bị để mở nhanh; khách hàng, báo giá, tài chính luôn tải từ máy chủ và không lưu ngoại tuyến.</p>' +
      '<div class="g32-actions"><button class="ghost" onclick="GokuPWA.showInstall()">Hướng dẫn cài đặt</button><button class="ghost" onclick="g39CheckUpdate()">Kiểm tra cập nhật</button></div></div>';
  }
  function bellCard() {
    var c = S.cfg, sup = P ? P.pushSupport() : { ok: false, why: 'Không hỗ trợ' };
    var perm = window.Notification ? Notification.permission : 'unsupported';
    var on = !!S.sub && perm === 'granted';
    var h = '<div class="g39-sec"><div class="g39-sec-h"><b>🔔 Goku Bell · Thông báo đẩy</b><span class="g32-pill ' + (on ? 'ok' : perm === 'denied' ? 'off' : 'warn') + '">' + (on ? 'Đang bật trên thiết bị này' : perm === 'denied' ? 'Đang bị chặn' : 'Chưa bật') + '</span></div>';
    if (!c) return h + '<p class="g32-muted">' + (S.loading ? 'Đang tải…' : 'Không tải được cấu hình thông báo.') + '</p></div>';
    if (!sup.ok) h += '<p class="g39-warn">' + E(sup.why) + (sup.ios ? ' <a href="#" onclick="event.preventDefault();GokuPWA.showInstall(\'ios\')">Xem hướng dẫn</a>' : '') + '</p>';
    else if (perm === 'denied') h += '<p class="g39-warn">Thiết bị đã chặn thông báo của Goku CRM. Mở cài đặt trình duyệt / điện thoại → Thông báo → cho phép Goku CRM, rồi bấm "Cho phép thông báo".</p>';
    h += '<div class="g32-actions">' + (on
      ? '<button class="ghost" onclick="g39Push(\'test\')"' + (S.busy ? ' disabled' : '') + '>Gửi thử</button><button class="ghost" onclick="g39Push(\'off\')"' + (S.busy ? ' disabled' : '') + '>Tắt trên thiết bị này</button>'
      : '<button class="btn" onclick="g39Push(\'on\')"' + (!sup.ok || S.busy ? ' disabled' : '') + '>Cho phép thông báo</button>') +
      '<span class="g32-muted">' + c.devices + ' thiết bị của anh/chị đang nhận</span></div>';
    if (S.err) h += '<p class="g32-err">' + E(S.err) + '</p>';
    if (c.events && c.events.length) {
      h += '<div class="g39-ev"><div class="g32-muted">Nhận thông báo khi:</div>' + c.events.map(function (e) {
        return '<label class="g39-switch"><input type="checkbox" ' + (e.on ? 'checked' : '') + ' onchange="g39Pref(\'' + e.id + '\',this.checked)"><span>' + E(e.label) + '</span></label>';
      }).join('') + '</div>';
    } else h += '<p class="g32-muted">Vai trò của anh/chị hiện chưa được Admin bật loại thông báo nào.</p>';
    return h + '</div>';
  }
  function sessionsCard() {
    var list = S.sessions || [];
    var h = '<div class="g39-sec"><div class="g39-sec-h"><b>🔐 Phiên đăng nhập trên các thiết bị</b><span class="g32-muted">' + list.length + ' phiên</span></div>';
    h += '<div class="g32-tablewrap"><table class="g32-table"><thead><tr><th>Thiết bị</th><th>IP</th><th>Hoạt động gần nhất</th><th>Hết hạn</th><th></th></tr></thead><tbody>' +
      list.map(function (s) {
        return '<tr><td><b>' + E(s.device) + '</b>' + (s.current ? ' <span class="g32-pill ok">Thiết bị này</span>' : '') + '</td><td>' + E(s.ip || '—') + '</td><td>' + fmt(s.last_seen || s.created_at) + '</td><td>' + fmt(s.expires_at) + '</td><td>' + (s.current ? '' : '<button class="ghost" onclick="g39Revoke(' + Number(s.id) + ')">Đăng xuất</button>') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    h += '<div class="g32-actions"><button class="ghost" onclick="g39RevokeOthers()"' + (list.length < 2 ? ' disabled' : '') + '>Đăng xuất các thiết bị khác</button><button class="ghost g39-danger" onclick="g32Logout(true)">Đăng xuất mọi thiết bị</button></div>' +
      '<p class="g32-muted">Mất điện thoại hoặc dùng máy chung? Đăng xuất thiết bị đó tại đây. Khi đăng xuất, thiết bị ngừng nhận thông báo và bộ nhớ đệm được xoá.</p></div>';
    return h;
  }
  function policyCard() {
    var c = S.cfg; if (!c || !c.allEvents || !c.roles) return '';
    var pol = (state.dataScopes && state.dataScopes.push) || {};
    var roles = Object.keys(c.roles);
    var h = '<div class="g39-sec"><div class="g39-sec-h"><b>🛡 Thông báo đẩy theo vai trò (Admin)</b><span class="g32-muted">Người nhận còn phải được xem bản ghi theo Phân quyền dữ liệu</span></div>' +
      '<div class="g32-tablewrap"><table class="g32-table g39-matrix"><thead><tr><th>Sự kiện</th>' + roles.map(function (r) { return '<th>' + E(c.roles[r]) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      Object.keys(c.allEvents).map(function (ev) {
        var on = Array.isArray(pol[ev]) ? pol[ev] : c.allEvents[ev].roles;
        return '<tr><td><b>' + E(c.allEvents[ev].label) + '</b></td>' + roles.map(function (r) { return '<td><input type="checkbox" data-ev="' + ev + '" data-role="' + r + '" ' + (on.indexOf(r) >= 0 ? 'checked' : '') + '></td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="g32-actions"><button class="btn" onclick="g39SavePolicy()">Lưu phân quyền thông báo</button><button class="ghost" onclick="g39ResetPolicy()">Về mặc định</button></div></div>';
    return h;
  }
  function panelHtml() {
    return '<span class="eyebrow">ỨNG DỤNG & BẢO MẬT</span><h3>Cài đặt ứng dụng, Goku Bell và phiên đăng nhập</h3>' + appCard() + bellCard() + sessionsCard() + (G.user.role === 'admin' ? policyCard() : '');
  }
  function paint() {
    if (typeof page === 'undefined' || page !== 'settings') return;
    var host = document.getElementById('g39-panel');
    if (!host) {
      var anchor = Array.prototype.find.call(document.querySelectorAll('.g32-panel'), function (el) { var e = el.querySelector('.eyebrow'); return e && /^TÀI KHOẢN( CỦA TÔI)?$/.test(e.textContent.trim()); });
      if (!anchor) return;
      host = document.createElement('div'); host.id = 'g39-panel'; host.className = 'card g32-panel g39-panel';
      anchor.parentNode.insertBefore(host, anchor.nextSibling);
    }
    host.innerHTML = panelHtml();
    if (!S.cfg && !S.loading) load();
  }

  // ---------------- Hành động ----------------
  window.g39CheckUpdate = function () {
    var r = P && P.registration();
    fetch('/api/health', { cache: 'no-store', credentials: 'same-origin' }).then(function (x) { return x.json(); }).then(function (h) {
      if (h.version && h.version !== G.version) { P ? P.showUpdate(h.version) : location.reload(); return; }
      if (r) r.update().catch(function () {});
      notice('Anh/chị đang dùng bản mới nhất (V' + G.version + ').');
    }).catch(function () { notice('Không kiểm tra được, vui lòng thử lại.'); });
  };
  window.g39Push = function (act) {
    if (!P) return; S.busy = act; S.err = ''; paint();
    var job = act === 'on' ? P.enablePush() : act === 'off' ? P.disablePush() : G.api('/api/push/test', { method: 'POST' }).then(function (r) { if (!r.ok) throw new Error((r.data && r.data.error) || 'Không gửi được'); return r.data; });
    job.then(function (d) {
      if (act === 'on') notice('Đã bật Goku Bell trên thiết bị này');
      if (act === 'off') notice('Đã tắt thông báo trên thiết bị này');
      if (act === 'test') notice(d && d.devices ? 'Đã gửi thông báo thử tới ' + d.devices + ' thiết bị' : 'Chưa có thiết bị nào nhận thông báo');
    }).catch(function (e) { S.err = e.message; }).then(function () { S.busy = ''; S.cfg = null; load(); });
  };
  window.g39Pref = function (ev, on) {
    var o = {}; o[ev] = !!on;
    G.api('/api/push/prefs', { method: 'PUT', body: { notify: o } }).then(function (r) { if (!r.ok) notice('Không lưu được'); else { var e = (S.cfg.events || []).find(function (x) { return x.id === ev; }); if (e) e.on = !!on; } });
  };
  window.g39Revoke = function (id) {
    G.api('/api/auth/sessions/' + id, { method: 'DELETE' }).then(function () { notice('Đã đăng xuất thiết bị'); S.cfg = null; load(); });
  };
  window.g39RevokeOthers = function () {
    G.ask('Đăng xuất tài khoản trên tất cả thiết bị khác (giữ thiết bị này)?', { title: 'Đăng xuất thiết bị khác', ok: 'Đăng xuất' }).then(function (y) {
      if (!y) return;
      G.api('/api/auth/sessions/revoke-others', { method: 'POST' }).then(function (r) { notice('Đã đăng xuất ' + ((r.data && r.data.revoked) || 0) + ' phiên khác'); S.cfg = null; load(); });
    });
  };
  window.g39SavePolicy = function () {
    var pol = {};
    document.querySelectorAll('.g39-matrix input[data-ev]').forEach(function (i) { var ev = i.getAttribute('data-ev'); pol[ev] = pol[ev] || []; if (i.checked) pol[ev].push(i.getAttribute('data-role')); });
    state.dataScopes = Object.assign({}, state.dataScopes || {}, { push: pol, updatedAt: new Date().toISOString(), by: G.me ? G.me() : G.user.name });
    save(); notice('Đã lưu phân quyền thông báo đẩy'); setTimeout(function () { S.cfg = null; load(); }, 1200);
  };
  window.g39ResetPolicy = function () {
    if (state.dataScopes) { state.dataScopes = Object.assign({}, state.dataScopes); delete state.dataScopes.push; }
    save(); notice('Đã về mặc định'); setTimeout(function () { S.cfg = null; load(); }, 1200);
  };

  // ---------------- Admin: thu hồi phiên & thiết bị của nhân viên ----------------
  var baseEdit = window.g32EditUser;
  if (baseEdit && G.user.role === 'admin') {
    window.g32EditUser = function (id) {
      baseEdit.apply(this, arguments);
      if (!id || id === G.user.id) return;
      var modal = document.querySelector('#g32-modal .g32-modal'); if (!modal) return;
      var box = document.createElement('div'); box.className = 'g39-revoke';
      box.innerHTML = '<b>Phiên đăng nhập & thiết bị</b><span class="g32-muted" id="g39-us">Đang tải…</span><button class="ghost g39-danger" type="button">Thu hồi tất cả phiên & thông báo</button>' +
        '<small class="g32-muted">Dùng khi nhân viên nghỉ việc hoặc mất máy: đăng xuất ngay trên mọi thiết bị và ngừng gửi Goku Bell. Muốn chặn đăng nhập lại, bấm thêm "Tạm khoá".</small>';
      var acts = modal.querySelector('.g32-actions'); modal.insertBefore(box, acts || null);
      var info = function () { G.api('/api/users/' + id + '/sessions').then(function (r) { var el = document.getElementById('g39-us'); if (el && r.ok) el.textContent = r.data.sessions.length + ' phiên đang mở · ' + r.data.devices + ' thiết bị nhận thông báo' + (r.data.sessions[0] ? ' · gần nhất: ' + r.data.sessions[0].device + ' ' + fmt(r.data.sessions[0].last_seen || r.data.sessions[0].created_at) : ''); }); };
      info();
      box.querySelector('button').onclick = function () {
        G.ask('Thu hồi toàn bộ phiên đăng nhập và thông báo đẩy của tài khoản này? Nhân viên bị đăng xuất ngay trên mọi thiết bị.', { title: 'Thu hồi phiên & thiết bị', ok: 'Thu hồi', danger: true }).then(function (y) {
          if (!y) return;
          G.api('/api/users/' + id + '/revoke', { method: 'POST' }).then(function (r) { notice(r.ok ? 'Đã thu hồi ' + r.data.revoked + ' phiên' : ((r.data && r.data.error) || 'Không thu hồi được')); info(); });
        });
      };
    };
  }

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () { brand(); paint(); });
  // Sau khi vào CRM: gắn lại thông báo cho tài khoản đang đăng nhập, gợi ý bật Goku Bell / cài ứng dụng
  if (P) setTimeout(function () { P.resync().then(function () { P.nudge(); }); }, 2500);
})();
