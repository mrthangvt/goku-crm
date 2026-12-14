/* Goku CRM V3.2 · Kết nối thật: Claude (AI báo giá), Lark (lịch, nghỉ phép, mail), Zalo OA */
(function () {
  'use strict';
  var G = window.GOKU, E = G.esc, server = G.mode === 'server';
  var S = { ai: null, lark: null, zalo: null, mailLoaded: false, mailLoading: false, mailError: '' };
  G.integrations = S;
  if (!server) return; // bản demo giữ nguyên mô phỏng

  function refresh() {
    // Chỉ hỏi trạng thái AI khi phòng ban có quyền (giống quy tắc máy chủ) để tránh lỗi 403 không cần thiết
    var role = G.user.role, dept = /^mkt_/.test(role) ? 'marketing' : /^account_/.test(role) ? 'account' : /^production/.test(role) ? 'production' : (role === 'sales' || role === 'sales_lead' || role === 'sales_director') ? 'sales' : null;
    var setting = state.v24 && state.v24.permissions && state.v24.permissions[dept] && state.v24.permissions[dept].aiQuotes;
    var aiAllowed = role === 'admin' || role === 'bod' || (dept && (typeof setting === 'boolean' ? setting : (dept === 'sales' || dept === 'marketing')));
    if (aiAllowed) G.api('/api/ai/status').then(function (r) { if (r.ok) { S.ai = r.data; applyAI(); } });
    G.api('/api/lark/status').then(function (r) { if (r.ok) S.lark = r.data; });
    G.api('/api/zalo/status').then(function (r) { if (r.ok) S.zalo = r.data; });
  }

  // ---------- AI ----------
  function applyAI() {
    if (!S.ai || !S.ai.enabled) return;
    var changed = false;
    if (state.v25AI && state.v25AI.config && state.v25AI.config.mode !== 'api') { state.v25AI.config.mode = 'api'; changed = true; }
    if (state.v30 && state.v30.settings && state.v30.settings.mode !== 'api') { state.v30.settings.mode = 'api'; state.v30.settings.provider = 'anthropic'; changed = true; }
    if (state.v26 && state.v26.provider !== 'anthropic') { state.v26.provider = 'anthropic'; changed = true; }
    if (changed && G.user.role === 'admin') save();
    if (page === 'aiQuotes') render();
  }
  function patchAIPage() {
    if (page !== 'aiQuotes' || !S.ai || G.user.role !== 'admin') return; // V3.7: nhân viên không thấy thông tin hệ thống AI
    var root = document.querySelector('main .content'); if (!root) return;
    var on = S.ai.enabled;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n, rep = [];
    while ((n = walker.nextNode())) rep.push(n);
    rep.forEach(function (t) {
      var v = t.nodeValue;
      if (/PHÂN TÍCH NỘI BỘ/.test(v)) t.nodeValue = on ? 'CLAUDE · ' + S.ai.model : 'CHƯA CÀI KHOÁ CLAUDE';
      else if (/^\s*Chưa kết nối AI thật\s*$/.test(v)) t.nodeValue = on ? 'Đã kết nối Claude · đã dùng $' + S.ai.spentThisMonth + '/' + S.ai.monthlyBudget + ' tháng này' : 'Máy chủ chưa có ANTHROPIC_API_KEY';
    });
  }

  // ---------- Zalo OA ----------
  var baseSend = window.v29Send;
  if (typeof baseSend === 'function') {
    window.v29Send = function (id) {
      var z = state.v29Zalo, conv = z && z.conversations.find(function (x) { return x.id === id; });
      var contact = conv && z.contacts.find(function (c) { return c.id === conv.contactId; });
      var before = conv ? conv.messages.length : 0;
      baseSend.apply(this, arguments);
      if (!conv || conv.messages.length === before || !contact || !contact.zaloUserId) return;
      var m = conv.messages[conv.messages.length - 1];
      if (!S.zalo || !S.zalo.connected) { m.note = 'Lưu nội bộ · OA chưa kết nối'; save(); render(); return; }
      m.note = 'Đang gửi qua Zalo OA…'; m.by = 'agent'; m.sender = G.me(); save(); render();
      G.api('/api/zalo/send', { method: 'POST', body: { userId: contact.zaloUserId, text: m.text } }).then(function (r) {
        m.note = r.ok ? 'Đã gửi qua Zalo OA · ' + G.me() : 'Gửi thất bại: ' + ((r.data && r.data.error) || r.status);
        if (!r.ok) notice(m.note);
        else notice('Đã gửi tin nhắn tới ' + contact.name + ' qua Zalo OA');
        save(); render();
      });
    };
  }
  function zaloPanel() {
    var z = S.zalo; if (!z) return '';
    var admin = G.user.role === 'admin';
    var st = !z.configured ? '<span class="g32-pill off">Chưa cấu hình</span>' : z.connected ? '<span class="g32-pill ok">Đã kết nối OA' + (z.oaId ? ' · ' + E(z.oaId) : '') + '</span>' : '<span class="g32-pill warn">Chưa cấp quyền OA</span>';
    return '<div class="card g32-panel g32-intg" id="g32-zalo"><div class="between"><div><div class="eyebrow">V3.2 · KẾT NỐI ZALO OA THẬT</div><b>Trạng thái:</b> ' + st + '</div>' +
      (admin && z.configured ? '<a class="btn" href="/api/zalo/oauth/start">' + (z.connected ? 'Kết nối lại OA' : 'Kết nối Zalo OA') + '</a>' : '') + '</div>' +
      (z.configured ? '<div class="g32-kv"><span>Webhook URL (dán vào Zalo Developers)</span><code>' + E(z.webhookUrl) + '</code><span>Callback URL (OAuth)</span><code>' + E(z.callbackUrl) + '</code>' + (z.accessExpires ? '<span>Access token hết hạn</span><code>' + new Date(z.accessExpires).toLocaleString('vi-VN') + ' (tự làm mới)</code>' : '') + '<span>Kiểm chữ ký webhook</span><code>' + (z.verifySignature ? 'Bật' : 'Tắt – nên đặt ZALO_OA_SECRET') + '</code></div>' :
        '<p class="g32-muted">Quản trị viên điền ZALO_APP_ID, ZALO_APP_SECRET, ZALO_OA_SECRET trong file .env trên máy chủ rồi khởi động lại (xem hướng dẫn).</p>') +
      '<p class="legend">Tin nhắn khách gửi tới OA tự vào hộp thư bên dưới (cập nhật mỗi 10 giây). Trả lời từ CRM sẽ gửi thẳng tới khách qua OA; hội thoại mẫu chỉ lưu nội bộ.</p></div>';
  }

  // ---------- Lark Calendar ----------
  var baseSaveEvent = window.v23SaveEvent;
  if (typeof baseSaveEvent === 'function') {
    window.v23SaveEvent = function () {
      var before = (state.v23Calendar || []).length;
      var pushLark = document.getElementById('g32_larkpush'); var want = pushLark && pushLark.checked;
      baseSaveEvent.apply(this, arguments);
      var list = state.v23Calendar || [];
      if (!want || list.length === before) return;
      var ev = list[list.length - 1];
      G.api('/api/lark/calendar/events', { method: 'POST', body: ev }).then(function (r) {
        if (r.ok) { ev.larkId = r.data.id; save(); notice('Đã tạo sự kiện trên Lark Calendar'); }
        else notice('Chưa tạo được trên Lark: ' + ((r.data && r.data.error) || r.status));
      });
    };
  }
  window.g32LarkSync = function () {
    var b = document.getElementById('g32-larksync'); if (b) { b.disabled = true; b.textContent = 'Đang đồng bộ…'; }
    G.api('/api/lark/sync', { method: 'POST' }).then(function (r) {
      if (r.ok) { notice('Đã đồng bộ Lark: ' + r.data.events + ' sự kiện, ' + r.data.leaves + ' đơn nghỉ phép'); G.api('/api/lark/status').then(function (x) { if (x.ok) S.lark = x.data; }); GokuSync.pull(); }
      else notice('Lỗi đồng bộ Lark: ' + ((r.data && r.data.error) || r.status));
      if (b) { b.disabled = false; b.textContent = '↻ Đồng bộ Lark ngay'; }
    });
  };
  function larkCalPanel() {
    var l = S.lark; if (!l) return '';
    var ok = l.enabled && (l.calendar || l.leave);
    return '<div class="card g32-panel g32-intg" id="g32-larkcal"><div class="between"><div><div class="eyebrow">V3.2 · LARK CALENDAR & NGHỈ PHÉP</div>' +
      (ok ? '<span class="g32-pill ok">Đang đồng bộ</span> <span class="legend">' + (l.lastSync ? 'Lần cuối ' + new Date(l.lastSync).toLocaleString('vi-VN') + ' · ' + l.events + ' sự kiện, ' + l.leaves + ' đơn nghỉ' : 'Chưa đồng bộ lần nào') + '</span>' : '<span class="g32-pill off">Chưa cấu hình Lark</span>') +
      (l.lastError ? '<div class="g32-red">' + E(l.lastError) + '</div>' : '') + '</div>' +
      (ok ? '<button class="ghost" id="g32-larksync" onclick="g32LarkSync()">↻ Đồng bộ Lark ngay</button>' : '') + '</div>' +
      (ok ? '' : '<p class="g32-muted">Điền LARK_APP_ID, LARK_APP_SECRET, LARK_CALENDAR_ID (và LARK_LEAVE_APPROVAL_CODE cho đơn nghỉ phép) trong .env rồi khởi động lại.</p>') + '</div>';
  }

  // ---------- Lark Mail ----------
  function loadMail(force) {
    if (!S.lark || !S.lark.mail || S.mailLoading || (S.mailLoaded && !force)) return;
    S.mailLoading = true;
    G.api('/api/lark/mail').then(function (r) {
      S.mailLoading = false; S.mailLoaded = true;
      if (!r.ok) { S.mailError = (r.data && r.data.error) || 'Lỗi ' + r.status; if (page === 'mail') render(); return; }
      S.mailError = '';
      state.v23Mail = state.v23Mail || { messages: [], drafts: [] };
      var readMap = {}; (state.v23Mail.messages || []).forEach(function (m) { if (m.read) readMap[m.id] = 1; });
      state.v23Mail.messages = r.data.messages.map(function (m) { if (readMap[m.id]) m.read = true; return m; });
      save(); if (page === 'mail') render();
    });
  }
  window.g32MailReload = function () { loadMail(true); notice('Đang tải hộp thư Lark…'); };
  window.g32SendMail = function () {
    var to = document.getElementById('v23mail_to'), su = document.getElementById('v23mail_subject'), bo = document.getElementById('v23mail_body');
    if (!to || !to.value.trim() || !su || !su.value.trim()) { notice('Nhập người nhận và tiêu đề'); return; }
    if (!confirm('Gửi email tới ' + to.value.trim() + ' từ hộp thư ' + S.lark.mailbox + '?')) return;
    G.api('/api/lark/mail/send', { method: 'POST', body: { to: to.value, subject: su.value, body: bo ? bo.value : '' } }).then(function (r) {
      if (r.ok) { notice('Đã gửi email qua Lark Mail'); if (typeof v23CloseModal === 'function') v23CloseModal(); }
      else notice('Chưa gửi được: ' + ((r.data && r.data.error) || r.status));
    });
  };
  function larkMailPanel() {
    var l = S.lark; if (!l) return '';
    return '<div class="card g32-panel g32-intg" id="g32-larkmail"><div class="between"><div><div class="eyebrow">V3.2 · LARK MAIL</div>' +
      (l.mail ? '<span class="g32-pill ok">Hộp thư ' + E(l.mailbox) + '</span>' + (S.mailLoading ? ' <span class="legend">Đang tải…</span>' : '') + (S.mailError ? '<div class="g32-red">' + E(S.mailError) + '</div>' : '') : '<span class="g32-pill off">Chưa cấu hình LARK_MAILBOX</span>') + '</div>' +
      (l.mail ? '<button class="ghost" onclick="g32MailReload()">↻ Tải lại hộp thư</button>' : '') + '</div></div>';
  }

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    var c = document.querySelector('main .content'); if (!c) return;
    var insertTop = function (id, html) {
      if (!html || document.getElementById(id)) return;
      var w = document.createElement('div'); w.innerHTML = html; var el = w.firstChild;
      var h = c.querySelector('.hrow, .v29-hero, .v23-head, .v24-hero') || c.firstElementChild;
      if (h && h.parentNode) h.parentNode.insertBefore(el, h.nextSibling); else c.insertBefore(el, c.firstChild);
    };
    if (page === 'aiQuotes') patchAIPage();
    if (page === 'zalo') {
      insertTop('g32-zalo', zaloPanel());
      Array.prototype.forEach.call(c.querySelectorAll('*'), function (el) { if (el.children.length === 0 && /DỮ LIỆU DEMO · CHƯA KẾT NỐI/.test(el.textContent) && S.zalo && S.zalo.connected) el.textContent = 'ĐÃ KẾT NỐI OA'; });
    }
    if (page === 'calendar') insertTop('g32-larkcal', larkCalPanel());
    if (page === 'mail') { insertTop('g32-larkmail', larkMailPanel()); loadMail(false); }
    // Ô "Đồng thời tạo trên Lark" trong form sự kiện
    var evForm = document.getElementById('v23ev_title');
    if (evForm && S.lark && S.lark.calendar && !document.getElementById('g32_larkpush')) {
      var lab = document.createElement('label'); lab.className = 'g32-check';
      lab.innerHTML = '<input type="checkbox" id="g32_larkpush" checked> Đồng thời tạo sự kiện trên Lark Calendar';
      var anchor = document.getElementById('v23ev_detail'); (anchor ? anchor.parentElement : evForm.parentElement).after(lab);
    }
    // Nút "Gửi qua Lark" trong cửa sổ soạn email
    var mailTo = document.getElementById('v23mail_to');
    if (mailTo && S.lark && S.lark.mail && !document.getElementById('g32-sendmail')) {
      var saveBtn = Array.prototype.find.call(document.querySelectorAll('button'), function (b) { return /v23SaveDraft/.test(b.getAttribute('onclick') || ''); });
      if (saveBtn) { var b = document.createElement('button'); b.className = 'btn'; b.id = 'g32-sendmail'; b.textContent = '✉ Gửi qua Lark Mail'; b.onclick = window.g32SendMail; saveBtn.after(b); }
    }
  });

  // Quan sát cửa sổ soạn email (mở bằng modal, không qua render)
  new MutationObserver(function () {
    if (document.getElementById('v23mail_to') && !document.getElementById('g32-sendmail') && S.lark && S.lark.mail) G.afterRender.forEach(function (f) { try { f(); } catch (e) {} });
    if (document.getElementById('v23ev_title') && !document.getElementById('g32_larkpush') && S.lark && S.lark.calendar) G.afterRender.forEach(function (f) { try { f(); } catch (e) {} });
  }).observe(document.body, { childList: true });

  // Kết quả kết nối Zalo (redirect về /?zalo=…)
  var qs = new URLSearchParams(location.search);
  if (qs.get('zalo')) {
    setTimeout(function () { notice(qs.get('zalo') === 'connected' ? 'Đã kết nối Zalo OA thành công' : 'Kết nối Zalo lỗi: ' + (qs.get('msg') || '')); goto('zalo'); }, 600);
    history.replaceState(null, '', '/');
  }
  refresh();
  setInterval(refresh, 300000);
})();
