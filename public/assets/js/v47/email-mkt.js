/* Goku CRM V4.7 · Email Marketing (thẻ trong Phòng Marketing)
   - Danh bạ người nhận có trạng thái đồng ý + bằng chứng, nhập từ dán / CSV / Excel / CRM (chặn dữ liệu AI Tìm khách hàng).
   - Mẫu thư theo khối, xem trước máy tính / điện thoại (HTML do máy chủ dựng – đúng y thư thật), AI viết thư.
   - Chiến dịch: NV Marketing soạn → Trưởng phòng / Admin duyệt → máy chủ gửi nền theo hạn mức, khung giờ 7h–22h, tối đa 3 thư QC / 24h.
   - Báo cáo: gửi, lỗi, mở, bấm, huỷ, Lead phát sinh. Lịch sử email hiện trong hồ sơ Khách hàng.
   Mọi quyền được máy chủ kiểm tra (server/email-mkt.js); giao diện chỉ ẩn bớt nút. */
(function () {
  'use strict';
  var G = window.GOKU; if (!G) return;
  var server = G.mode === 'server';
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var Q = function (v) { return E(JSON.stringify(v == null ? '' : v)); };
  var role = function () { return (G.user && G.user.role) || ''; };
  var canView = function () { return server && ['admin', 'bod', 'mkt_lead', 'mkt_staff'].indexOf(role()) >= 0; };
  var full = function () { return ['admin', 'bod', 'mkt_lead'].indexOf(role()) >= 0; };
  var isAdmin = function () { return role() === 'admin'; };
  var toast = function (m) { if (typeof notice === 'function') notice(m); };
  var rr = function () { if (typeof page !== 'undefined' && page === 'marketing') (G.safeRender || render)(); };
  var fmt = function (s) { if (!s) return '—'; var d = new Date(s); if (isNaN(d)) return String(s); var p = function (n) { return String(n).padStart(2, '0'); }; return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };
  var pct = function (a, b) { return b ? (a / b * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%' : '—'; };
  var num = function (n) { return Number(n || 0).toLocaleString('vi-VN'); };
  function S_(d) { return '<svg class="em47-ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; }
  var IC = {
    send: S_('<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>'), eye: S_('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>'),
    desktop: S_('<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>'), mobile: S_('<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>'),
    spark: S_('<path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>'),
    up: S_('<path d="M18 15l-6-6-6 6"/>'), down: S_('<path d="M6 9l6 6 6-6"/>'), x: S_('<path d="M18 6L6 18M6 6l12 12"/>'), copy: S_('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
    check: S_('<path d="M20 6L9 17l-5-5"/>'), shield: S_('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'), users: G.icon ? G.icon('users') : '', mail: G.icon ? G.icon('mail') : '', gear: G.icon ? G.icon('gear') : '',
    pencil: G.icon ? G.icon('pencil') : '', trash: G.icon ? G.icon('trash') : '', refresh: G.icon ? G.icon('refresh') : '', file: G.icon ? G.icon('file') : '', plug: G.icon ? G.icon('plug') : '', clock: S_('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'),
    pause: S_('<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>'), play: S_('<path d="M6 4l14 8-14 8z"/>'), link: S_('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>')
  };
  var BLOCKS = { heading: 'Tiêu đề lớn', text: 'Đoạn chữ', image: 'Ảnh', button: 'Nút bấm', columns: '2 cột ảnh + chữ', divider: 'Đường kẻ', signature: 'Chữ ký' };
  var ST_CLS = { consented: 'ok', pending: 'warn', unsubscribed: 'off', bounced: 'off', complained: 'off' };
  var C_CLS = { draft: '', pending: 'warn', approved: 'blue', sending: 'blue', paused: 'warn', done: 'ok', rejected: 'off', cancelled: 'off' };
  var S = { tab: 'campaigns', meta: null, camps: null, subs: null, tpls: null, cfg: null, f: { status: '', q: '', tag: '' }, view: null, rep: null, recFilter: '', busy: {}, err: '' };

  // ---------------- Dữ liệu
  function api(url, opt) { return G.api(url, opt).then(function (r) { if (r.status === 401) toast('Phiên đăng nhập đã hết hạn'); return r; }); }
  function load(k, force) {
    if (S.busy[k] || (S[k] && !force)) return;
    S.busy[k] = true;
    var url = k === 'meta' ? '/api/email/meta' : k === 'camps' ? '/api/email/campaigns' : k === 'tpls' ? '/api/email/templates' : k === 'cfg' ? '/api/email/config'
      : '/api/email/subscribers?limit=300&status=' + encodeURIComponent(S.f.status) + '&q=' + encodeURIComponent(S.f.q) + '&tag=' + encodeURIComponent(S.f.tag);
    api(url).then(function (r) {
      S.busy[k] = false;
      if (r.ok) S[k] = k === 'camps' || k === 'tpls' ? r.data.items : r.data; else { S.err = (r.data && r.data.error) || 'Không tải được dữ liệu'; S[k] = S[k] || (k === 'camps' || k === 'tpls' ? [] : null); }
      rr();
    });
  }
  function refresh() { ['meta', 'camps', 'subs', 'tpls'].forEach(function (k) { if (S[k]) load(k, true); }); }
  var spin = '<div class="em47-loading">Đang tải…</div>';
  function pill(cls, text) { return '<span class="g32-pill ' + (cls || '') + '">' + E(text) + '</span>'; }

  // ---------------- Khung thẻ
  function view() {
    load('meta');
    if (S.view) return editor();
    if (S.rep) return reportView();
    var m = S.meta;
    var tabs = [['campaigns', 'Chiến dịch'], ['subs', 'Danh bạ'], ['tpls', 'Mẫu thư']].concat(isAdmin() ? [['settings', 'Cài đặt gửi']] : []);
    if (!tabs.some(function (t) { return t[0] === S.tab; })) S.tab = 'campaigns';
    var head = '<div class="em47-head"><div><span class="eyebrow">EMAIL MARKETING · ' + E(m && m.sendingDomain || 'tên miền phụ riêng') + '</span><h2>Chăm sóc khách hàng bằng email</h2><p class="g32-muted">Gửi cho khách cũ / đã làm dịch vụ và giới thiệu công cụ mới của Goku. Chỉ gửi người <b>đã đồng ý</b>, đúng Nghị định 91/2020.</p></div>' +
      (m ? '<div class="em47-quota"><div><small>Hôm nay</small><b>' + num(m.quota.used) + ' / ' + num(m.quota.limit) + '</b><span class="em47-bar"><i style="width:' + Math.min(100, m.quota.used / Math.max(1, m.quota.limit) * 100).toFixed(1) + '%"></i></span></div><div><small>Đã đồng ý</small><b>' + num(m.counts.consented) + '</b><span class="g32-muted">người nhận</span></div><div><small>Khung giờ gửi</small><b>7h–22h</b>' + pill(m.window.open ? 'ok' : 'warn', m.window.open ? 'Đang mở' : 'Đang đóng') + '</div></div>' : '') + '</div>';
    var warn = '';
    if (m && (!m.ready || m.footerMissing.length)) warn = '<div class="em47-alert">' + IC.shield + '<div><b>Chưa sẵn sàng gửi thật.</b> ' + (!m.ready ? 'Chưa cấu hình dịch vụ gửi (Brevo API key / SMTP, email người gửi). ' : '') + (m.footerMissing.length ? 'Chân thư còn thiếu: ' + E(m.footerMissing.join(', ')) + '. ' : '') + (isAdmin() ? '<a href="#" onclick="event.preventDefault();em47Tab(\'settings\')">Mở Cài đặt gửi →</a>' : 'Báo Admin cài trong Email Marketing → Cài đặt gửi.') + '</div></div>';
    var bar = '<div class="em47-tabs">' + tabs.map(function (t) { return '<button class="' + (S.tab === t[0] ? 'on' : '') + '" onclick="em47Tab(\'' + t[0] + '\')">' + E(t[1]) + (t[0] === 'campaigns' && m && m.pending ? '<i>' + m.pending + '</i>' : '') + '</button>'; }).join('') + '</div>';
    var body = S.tab === 'subs' ? subsTab() : S.tab === 'tpls' ? tplsTab() : S.tab === 'settings' ? settingsTab() : campsTab();
    return '<div class="em47">' + head + warn + bar + body + '</div>';
  }
  window.em47Tab = function (t) { S.tab = t; S.view = null; S.rep = null; rr(); };

  // ---------------- Chiến dịch
  function campsTab() {
    load('camps'); if (!S.camps) return spin;
    var list = S.camps;
    var waiting = full() ? list.filter(function (c) { return c.status === 'pending'; }) : [];
    return (waiting.length ? '<div class="em47-alert gold">' + IC.clock + '<div><b>' + waiting.length + ' chiến dịch chờ anh/chị duyệt.</b> Mở chiến dịch, xem trước thư rồi bấm Duyệt hoặc Yêu cầu sửa.</div></div>' : '') +
      '<div class="v41-card"><div class="between"><div><h3>Chiến dịch email</h3><p class="g32-muted">' + (full() ? 'Nhân viên soạn và gửi duyệt; anh/chị duyệt xong máy chủ tự gửi theo lịch.' : 'Soạn thư, gửi thử tới email của mình rồi gửi Trưởng phòng duyệt.') + '</p></div><div class="g32-actions"><button class="ghost" onclick="em47Refresh()">' + IC.refresh + ' Làm mới</button><button class="btn" onclick="em47NewCampaign()">＋ Chiến dịch mới</button></div></div>' +
      (list.length ? '<div class="g32-tablewrap"><table class="g32-table em47-tbl"><thead><tr><th>Chiến dịch</th><th>Loại</th><th>Trạng thái</th><th class="r">Đã gửi</th><th class="r">Mở*</th><th class="r">Bấm</th><th>Lịch gửi</th><th></th></tr></thead><tbody>' +
        list.map(function (c) {
          var s = c.stats || {};
          return '<tr class="click" onclick="em47OpenCampaign(' + Q(c.id) + ')"><td><b>' + E(c.name) + '</b><div class="g32-muted em47-sub">' + E(c.finalSubject) + '</div><small class="g32-muted">' + E(c.created_by) + '</small></td><td data-l="Loại">' + (c.type === 'promo' ? pill('warn', 'Quảng cáo [QC]') : pill('', c.typeLabel)) + '</td><td data-l="Trạng thái">' + pill(C_CLS[c.status], c.statusLabel) + '</td>' +
            '<td class="r" data-l="Đã gửi">' + num(s.sent) + (s.queued ? '<div class="g32-muted">chờ ' + num(s.queued) + '</div>' : '') + '</td><td class="r" data-l="Mở*">' + pct(s.opened, s.sent) + '</td><td class="r" data-l="Bấm">' + pct(s.clicked, s.sent) + '</td><td data-l="Lịch gửi">' + (c.schedule_at ? fmt(c.schedule_at) : c.started_at ? fmt(c.started_at) : 'Gửi ngay khi duyệt') + '</td>' +
            '<td class="em47-tact"><button class="ghost em47-sm" onclick="event.stopPropagation();em47Report(' + Q(c.id) + ')">Báo cáo</button></td></tr>';
        }).join('') + '</tbody></table></div><p class="g32-muted em47-note">* iPhone (Apple Mail) tự tải ảnh trong thư nên tỷ lệ mở chỉ để tham khảo – đánh giá hiệu quả bằng lượt bấm và Lead phát sinh.</p>'
        : '<div class="em47-empty">' + IC.mail + '<b>Chưa có chiến dịch nào</b><p>Bắt đầu từ một mẫu thư dựng sẵn: chăm sóc khách cũ, giới thiệu công cụ mới, chúc mừng dịp lễ.</p><button class="btn" onclick="em47NewCampaign()">＋ Tạo chiến dịch đầu tiên</button></div>') + '</div>';
  }
  window.em47Refresh = function () { refresh(); load('meta', true); load('camps', true); };
  window.em47NewCampaign = function () {
    load('tpls');
    var go = function () {
      var t = (S.tpls || []);
      G.modal('<div class="between"><h2>Chiến dịch mới</h2><button class="ghost" onclick="g32Close()">✕</button></div><p class="g32-muted">Chọn mẫu để bắt đầu (sửa được toàn bộ nội dung).</p><div class="em47-tplpick">' +
        '<button onclick="em47StartFrom(0)"><b>Thư trống</b><span>Tự soạn từ đầu hoặc nhờ AI viết</span></button>' +
        t.map(function (x) { return '<button onclick="em47StartFrom(' + Q(x.id) + ')"><b>' + E(x.name) + '</b><span>' + E(x.subject) + '</span>' + (x.kind === 'promo' ? pill('warn', 'Quảng cáo') : pill('', x.kind === 'notice' ? 'Thông báo' : 'Chăm sóc')) + '</button>'; }).join('') + '</div>', true);
    };
    if (S.tpls) go(); else api('/api/email/templates').then(function (r) { S.tpls = r.ok ? r.data.items : []; go(); });
  };
  window.g32Close = window.g32Close || function () { G.closeModal(); };
  window.em47StartFrom = function (id) {
    G.closeModal();
    var t = (S.tpls || []).find(function (x) { return String(x.id) === String(id); });
    S.view = { kind: 'campaign', id: null, data: { name: t ? t.name + ' – ' + new Date().toLocaleDateString('vi-VN') : '', type: t ? t.kind : 'care', subject: t ? t.subject : '', preheader: t ? t.preheader : '', blocks: t ? JSON.parse(JSON.stringify(t.blocks)) : [{ type: 'heading', text: 'Chào {{ten}}' }, { type: 'text', text: '' }, { type: 'signature', text: 'Trân trọng,', name: 'Goku Agency' }], audience: { tags: [], all: false }, scheduleAt: '', templateId: t ? t.id : null, status: 'draft' }, canEdit: true, preview: '', warnings: [], device: 'desktop' };
    preview(true); countAudience(); rr();
  };
  window.em47OpenCampaign = function (id) {
    api('/api/email/campaigns/' + encodeURIComponent(id)).then(function (r) {
      if (!r.ok) return toast((r.data && r.data.error) || 'Không mở được');
      var c = r.data.item;
      if (['sending', 'done', 'cancelled', 'paused'].indexOf(c.status) >= 0) return window.em47Report(id);
      S.view = { kind: 'campaign', id: c.id, data: { name: c.name, type: c.type, subject: c.subject, preheader: c.preheader, blocks: c.blocks, audience: c.audience || {}, scheduleAt: c.schedule_at || '', templateId: c.template_id, status: c.status, review_note: c.review_note, created_by: c.created_by, history: c.history, approved_by: c.approved_by }, canEdit: r.data.canEdit, preview: '', warnings: r.data.warnings || [], device: 'desktop' };
      preview(true); countAudience(); rr();
    });
  };

  // ---------------- Trình soạn (chiến dịch & mẫu thư)
  var pvTimer = null;
  function preview(now) {
    clearTimeout(pvTimer);
    pvTimer = setTimeout(function () {
      var v = S.view; if (!v) return;
      var d = v.data;
      api('/api/email/render', { method: 'POST', body: { type: v.kind === 'campaign' ? d.type : d.kind, subject: d.subject, preheader: d.preheader, blocks: d.blocks, name: d.name } }).then(function (r) {
        if (!r.ok || !S.view) return;
        S.view.preview = r.data.html; S.view.finalSubject = r.data.subject; S.view.warnings = r.data.warnings || [];
        var f = document.getElementById('em47-frame'); if (f) f.srcdoc = r.data.html;
        var s = document.getElementById('em47-psub'); if (s) s.textContent = r.data.subject || '(chưa có tiêu đề)';
        var w = document.getElementById('em47-warn'); if (w) w.innerHTML = warnHtml(S.view.warnings);
      });
    }, now ? 0 : 500);
  }
  function countAudience() {
    var v = S.view; if (!v || v.kind !== 'campaign') return;
    api('/api/email/audience/count', { method: 'POST', body: { audience: v.data.audience } }).then(function (r) { if (r.ok && S.view) { S.view.count = r.data.count; var el = document.getElementById('em47-count'); if (el) el.textContent = num(r.data.count); } });
  }
  function warnHtml(w) { return (w || []).length ? w.map(function (x) { return '<div class="em47-w">⚠ ' + E(x) + '</div>'; }).join('') : '<div class="em47-ok">' + IC.check + ' Thư đủ nhãn, chân thư và phần từ chối theo NĐ 91/2020.</div>'; }
  function fld(label, key, val, opt) {
    opt = opt || {};
    var dis = opt.dis ? ' disabled' : '';
    return '<label class="g32-label">' + label + (opt.area ? '<textarea class="field" rows="' + (opt.rows || 3) + '"' + dis + ' oninput="em47F(' + Q(key) + ',this.value)">' + E(val) + '</textarea>' : '<input class="field"' + dis + ' value="' + E(val) + '" placeholder="' + E(opt.ph || '') + '" oninput="em47F(' + Q(key) + ',this.value)">') + '</label>';
  }
  function bfield(i, key, label, val, opt) {
    opt = opt || {};
    var dis = opt.dis ? ' disabled' : '';
    return '<label class="g32-label' + (opt.wide ? ' em47-wide' : '') + '">' + label + (opt.area ? '<textarea class="field" rows="' + (opt.rows || 3) + '"' + dis + ' oninput="em47B(' + i + ',' + Q(key) + ',this.value)">' + E(val || '') + '</textarea>' : '<input class="field"' + dis + ' value="' + E(val || '') + '" placeholder="' + E(opt.ph || '') + '" oninput="em47B(' + i + ',' + Q(key) + ',this.value)">') + '</label>';
  }
  function blockForm(b, i, dis) {
    var o = { dis: dis }, t = b.type, h = '';
    if (t === 'heading') h = bfield(i, 'text', 'Tiêu đề', b.text, { wide: true, dis: dis });
    else if (t === 'text') h = bfield(i, 'text', 'Nội dung · **đậm**, [chữ](https://link)', b.text, { area: true, rows: 4, wide: true, dis: dis });
    else if (t === 'image') h = bfield(i, 'src', 'URL ảnh (https://…, rộng ≥ 1072px)', b.src, { wide: true, dis: dis, ph: 'https://goku.agency/anh.jpg' }) + bfield(i, 'alt', 'Mô tả ảnh', b.alt, o) + bfield(i, 'href', 'Bấm ảnh mở link (tuỳ chọn)', b.href, o);
    else if (t === 'button') h = bfield(i, 'label', 'Chữ trên nút', b.label, o) + bfield(i, 'href', 'Link (https://…)', b.href, o);
    else if (t === 'columns') h = bfield(i, 'src', 'URL ảnh bên trái', b.src, o) + bfield(i, 'title', 'Tiêu đề bên phải', b.title, o) + bfield(i, 'text', 'Đoạn chữ', b.text, { area: true, rows: 3, wide: true, dis: dis }) + bfield(i, 'href', 'Link', b.href, o) + bfield(i, 'linkLabel', 'Chữ link (vd Xem demo)', b.linkLabel, o);
    else if (t === 'signature') h = bfield(i, 'text', 'Lời chào', b.text, o) + bfield(i, 'name', 'Tên', b.name, o) + bfield(i, 'title', 'Chức danh', b.title, o) + bfield(i, 'phone', 'Điện thoại', b.phone, o);
    else h = '<p class="g32-muted em47-wide">Đường kẻ ngang phân cách nội dung.</p>';
    return '<div class="em47-block"><div class="em47-bhead"><b>' + (i + 1) + '. ' + E(BLOCKS[t] || t) + '</b>' + (dis ? '' : '<span><button class="ghost em47-ib" title="Lên" onclick="em47Move(' + i + ',-1)">' + IC.up + '</button><button class="ghost em47-ib" title="Xuống" onclick="em47Move(' + i + ',1)">' + IC.down + '</button><button class="ghost em47-ib" title="Nhân bản" onclick="em47Dup(' + i + ')">' + IC.copy + '</button><button class="ghost em47-ib danger" title="Xoá" onclick="em47Del(' + i + ')">' + IC.x + '</button></span>') + '</div><div class="em47-bgrid">' + h + '</div></div>';
  }
  function editor() {
    var v = S.view, d = v.data, camp = v.kind === 'campaign';
    var st = d.status || 'draft', locked = camp && (!v.canEdit || ['sending', 'done', 'cancelled', 'paused'].indexOf(st) >= 0);
    var dis = locked;
    var tags = (S.meta && S.meta.tags) || [];
    var aud = d.audience || {};
    var left = '<div class="v41-card em47-form"><div class="g32-grid2">' + fld(camp ? 'Tên chiến dịch (nội bộ)' : 'Tên mẫu', 'name', d.name, { dis: dis }) +
      '<label class="g32-label">Loại thư<select class="field"' + (dis ? ' disabled' : '') + ' onchange="em47F(\'' + (camp ? 'type' : 'kind') + '\',this.value,1)">' + [['care', 'Chăm sóc khách hàng'], ['notice', 'Thông báo dịch vụ'], ['promo', 'Quảng cáo (tự gắn [QC])']].map(function (o) { return '<option value="' + o[0] + '"' + ((camp ? d.type : d.kind) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div>' +
      '<label class="g32-label">Tiêu đề thư · dùng {{ten}} {{cong_ty}}<div class="em47-subj">' + ((camp ? d.type : d.kind) === 'promo' ? '<span class="em47-qc" title="Bắt buộc theo NĐ 91/2020 Điều 18 – không tắt được">[QC]</span>' : '') + '<input class="field"' + (dis ? ' disabled' : '') + ' value="' + E(d.subject) + '" placeholder="Vd: {{ten}} ơi, Goku có công cụ mới cho dự án" oninput="em47F(\'subject\',this.value)"></div></label>' +
      fld('Dòng tóm tắt (hiện sau tiêu đề trong hộp thư)', 'preheader', d.preheader, { dis: dis, ph: 'Một câu ngắn gợi tò mò' });
    if (camp) {
      left += '<div class="em47-aud"><div class="between"><b>Người nhận</b><span class="g32-muted"><b id="em47-count">' + (v.count == null ? '…' : num(v.count)) + '</b> người đã đồng ý</span></div>' +
        '<label class="em47-chk"><input type="checkbox"' + (aud.all ? ' checked' : '') + (dis ? ' disabled' : '') + ' onchange="em47Aud(\'all\',this.checked)"> Tất cả người đã đồng ý</label>' +
        (tags.length ? '<div class="em47-tags">' + tags.map(function (t) { var on = (aud.tags || []).indexOf(t.tag) >= 0; return '<label class="em47-tag' + (on ? ' on' : '') + '"><input type="checkbox"' + (on ? ' checked' : '') + (dis || aud.all ? ' disabled' : '') + ' onchange="em47Aud(\'tag\',' + Q(t.tag) + ',this.checked)">' + E(t.tag) + ' <small>' + t.consented + '</small></label>'; }).join('') + '</div>' : '<p class="g32-muted">Chưa có tag. Gắn tag khi nhập danh bạ (vd khach-cu, tour360) để chọn nhóm nhận.</p>') +
        '<p class="g32-muted em47-note">Người chưa xác nhận / đã huỷ / thư lỗi / báo spam tự bị loại. Mỗi địa chỉ tối đa 3 thư quảng cáo / 24 giờ; chỉ gửi 7h–22h.</p></div>' +
        '<label class="g32-label">Lịch gửi (để trống = gửi ngay khi được duyệt, trong khung 7h–22h)<input type="datetime-local" class="field"' + (dis ? ' disabled' : '') + ' value="' + E(localDT(d.scheduleAt)) + '" onchange="em47F(\'scheduleAt\',this.value?new Date(this.value).toISOString():\'\')"></label>';
    }
    left += '</div>';
    left += '<div class="v41-card"><div class="between"><h3>Nội dung thư</h3>' + (dis ? '' : '<button class="btn em47-ai" onclick="em47AI()">' + IC.spark + ' AI viết</button>') + '</div>' +
      (d.blocks.length ? d.blocks.map(function (b, i) { return blockForm(b, i, dis); }).join('') : '<p class="g32-muted">Chưa có khối nội dung.</p>') +
      (dis ? '' : '<div class="em47-add"><span class="g32-muted">Thêm khối:</span>' + Object.keys(BLOCKS).map(function (k) { return '<button class="ghost em47-sm" onclick="em47Add(\'' + k + '\')">＋ ' + BLOCKS[k] + '</button>'; }).join('') + '</div>') +
      '<p class="g32-muted em47-note">Chân thư (thông tin công ty) và phần từ chối nhận thư 3 cách được hệ thống tự thêm ở cuối – không cần soạn.</p></div>';
    var right = '<div class="v41-card em47-pv"><div class="between"><div><h3>Xem trước</h3><div class="em47-psub" id="em47-psub">' + E(v.finalSubject || d.subject || '(chưa có tiêu đề)') + '</div></div><div class="em47-dev"><button class="' + (v.device !== 'mobile' ? 'on' : '') + '" onclick="em47Dev(\'desktop\')">' + IC.desktop + ' Máy tính</button><button class="' + (v.device === 'mobile' ? 'on' : '') + '" onclick="em47Dev(\'mobile\')">' + IC.mobile + ' Điện thoại</button></div></div>' +
      '<div class="em47-frame ' + (v.device === 'mobile' ? 'mobile' : '') + '"><iframe id="em47-frame" title="Xem trước email" sandbox="" srcdoc="' + E(v.preview || '<p style=\'font-family:Arial;color:#888;padding:20px\'>Đang dựng thư…</p>') + '"></iframe></div>' +
      '<div id="em47-warn" class="em47-warns">' + warnHtml(v.warnings) + '</div></div>';
    // thanh hành động
    var acts = '';
    if (camp) {
      if (!locked) acts += '<button class="ghost" onclick="em47Save()">Lưu nháp</button>';
      acts += '<button class="ghost" title="Gửi thư thử tới ' + E((S.meta && S.meta.myEmail) || 'email của tôi') + '" onclick="em47Test()">' + IC.send + ' Gửi thử</button>';
      if (v.canEdit && ['draft', 'rejected'].indexOf(st) >= 0) acts += '<button class="btn" onclick="em47Submit()">Gửi duyệt</button>';
      if (full() && st === 'pending') acts += '<button class="ghost danger" onclick="em47Reject()">Yêu cầu sửa</button><button class="btn" onclick="em47Approve()">' + IC.check + ' Duyệt & lên lịch gửi</button>';
      if (full() && st === 'approved') acts += '<button class="ghost danger" onclick="em47Act(\'cancel\')">Huỷ</button>';
      if (v.id && (full() || (v.canEdit && ['draft', 'rejected'].indexOf(st) >= 0))) acts = '<button class="ghost danger em47-left" onclick="em47DelCampaign()">' + IC.trash + ' Xoá</button>' + acts;
    } else acts += '<button class="btn" onclick="em47SaveTpl()">Lưu mẫu</button>';
    var info = camp ? '<div class="em47-state">' + pill(C_CLS[st], (S.meta && S.meta.campaignStatuses && S.meta.campaignStatuses[st]) || st) + (d.review_note && st === 'rejected' ? '<span class="em47-rnote">Cần sửa: ' + E(d.review_note) + '</span>' : '') + (d.approved_by && st === 'approved' ? '<span class="g32-muted">Duyệt bởi ' + E(d.approved_by) + '</span>' : '') + (d.created_by ? '<span class="g32-muted">Người soạn: ' + E(d.created_by) + '</span>' : '') + '</div>' : '';
    return '<div class="em47 em47-ed"><div class="em47-edhead"><button class="ghost" onclick="em47Close()">← Quay lại</button><div><span class="eyebrow">' + (camp ? (v.id ? 'CHIẾN DỊCH EMAIL' : 'CHIẾN DỊCH MỚI') : 'MẪU THƯ') + '</span><h2>' + E(d.name || (camp ? 'Chiến dịch chưa đặt tên' : 'Mẫu chưa đặt tên')) + '</h2>' + info + '</div></div>' +
      '<div class="em47-split"><div class="em47-col">' + left + '</div><div class="em47-col em47-sticky">' + right + '</div></div>' +
      '<div class="em47-actbar">' + (camp && st === 'pending' && full() ? '' : '<span class="g32-muted em47-hint">' + (camp ? 'Nhân viên soạn → Trưởng phòng Marketing / Admin duyệt → máy chủ tự gửi.' : 'Mẫu dùng lại cho nhiều chiến dịch.') + '</span>') + acts + '</div></div>';
  }
  function localDT(s) { if (!s) return ''; var d = new Date(s); if (isNaN(d)) return ''; var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  window.em47F = function (k, v, re) { if (!S.view) return; S.view.data[k] = v; if (k === 'name') { var h = document.querySelector('.em47-edhead h2'); if (h) h.textContent = v || 'Chưa đặt tên'; } preview(); if (re) rr(); };
  window.em47B = function (i, k, v) { var b = S.view && S.view.data.blocks[i]; if (!b) return; b[k] = v; preview(); };
  window.em47Add = function (t) { var b = { type: t }; if (t === 'button') { b.label = 'Xem chi tiết'; b.href = 'https://goku.agency'; } if (t === 'signature') { b.text = 'Trân trọng,'; b.name = 'Goku Agency'; } S.view.data.blocks.push(b); preview(true); rr(); };
  window.em47Move = function (i, dlt) { var a = S.view.data.blocks, j = i + dlt; if (j < 0 || j >= a.length) return; var x = a[i]; a[i] = a[j]; a[j] = x; preview(true); rr(); };
  window.em47Dup = function (i) { var a = S.view.data.blocks; a.splice(i + 1, 0, JSON.parse(JSON.stringify(a[i]))); preview(true); rr(); };
  window.em47Del = function (i) { S.view.data.blocks.splice(i, 1); preview(true); rr(); };
  window.em47Dev = function (d) { S.view.device = d; var f = document.querySelector('.em47-frame'); if (f) f.classList.toggle('mobile', d === 'mobile'); document.querySelectorAll('.em47-dev button').forEach(function (b, i) { b.classList.toggle('on', (i === 1) === (d === 'mobile')); }); };
  window.em47Aud = function (k, v, on) {
    var a = S.view.data.audience = S.view.data.audience || { tags: [] }; a.tags = a.tags || [];
    if (k === 'all') a.all = v; else { a.tags = a.tags.filter(function (t) { return t !== v; }); if (on) a.tags.push(v); }
    countAudience(); rr();
  };
  window.em47Close = function () { S.view = null; load('camps', true); load('tpls', true); rr(); };
  function body() { var d = S.view.data; return { name: d.name, type: d.type, subject: d.subject, preheader: d.preheader, blocks: d.blocks, audience: d.audience, scheduleAt: d.scheduleAt || null, templateId: d.templateId }; }
  function saveCamp() {
    var v = S.view;
    return api(v.id ? '/api/email/campaigns/' + v.id : '/api/email/campaigns', { method: v.id ? 'PUT' : 'POST', body: body() }).then(function (r) {
      if (!r.ok) { toast((r.data && r.data.error) || 'Không lưu được'); return null; }
      v.id = r.data.item.id; v.data.status = r.data.item.status; v.warnings = r.data.warnings || v.warnings; return r.data.item;
    });
  }
  window.em47Save = function () { saveCamp().then(function (c) { if (c) { toast('Đã lưu nháp'); rr(); } }); };
  window.em47Test = function () {
    if (!(S.meta && S.meta.myEmail)) return toast('Tài khoản chưa có email – vào Cấu hình → Tài khoản để thêm email rồi gửi thử.');
    var go = function () { api('/api/email/campaigns/' + S.view.id + '/test', { method: 'POST', body: {} }).then(function (r) { toast(r.ok ? 'Đã gửi thư thử tới ' + r.data.to : (r.data && r.data.error) || 'Gửi thử thất bại'); if (r.ok) load('meta', true); }); };
    if (S.view.canEdit && ['draft', 'rejected', 'pending', 'approved'].indexOf(S.view.data.status) >= 0 && (S.view.data.status === 'draft' || S.view.data.status === 'rejected' || !S.view.id)) saveCamp().then(function (c) { if (c) go(); }); else go();
  };
  window.em47Submit = function () {
    saveCamp().then(function (c) {
      if (!c) return;
      var warn = (S.view.warnings || []).filter(function (w) { return /NĐ 91/.test(w); });
      var go = function () { api('/api/email/campaigns/' + c.id + '/submit', { method: 'POST' }).then(function (r) { if (!r.ok) return toast((r.data && r.data.error) || 'Không gửi duyệt được'); toast('Đã gửi Trưởng phòng duyệt'); S.view = null; load('camps', true); load('meta', true); rr(); }); };
      if (warn.length && G.ask) G.ask(warn.join('\n') + '\n\nVẫn gửi duyệt với loại thư hiện tại?', { title: 'Lưu ý nội dung quảng cáo', ok: 'Vẫn gửi duyệt' }).then(function (y) { if (y) go(); }); else go();
    });
  };
  window.em47Approve = function () {
    var v = S.view;
    var msg = 'Thư sẽ gửi tới ' + num(v.count) + ' người đã đồng ý' + (v.data.scheduleAt ? ' vào ' + fmt(v.data.scheduleAt) : ' ngay khi trong khung 7h–22h') + '.\nTiêu đề: ' + (v.finalSubject || v.data.subject);
    (G.ask ? G.ask(msg, { title: 'Duyệt chiến dịch', ok: 'Duyệt', input: '', placeholder: 'Ghi chú (tuỳ chọn)' }) : Promise.resolve('')).then(function (note) {
      if (note === false || note === null || note === undefined) return;
      api('/api/email/campaigns/' + v.id + '/approve', { method: 'POST', body: { note: typeof note === 'string' ? note : '' } }).then(function (r) { if (!r.ok) return toast((r.data && r.data.error) || 'Không duyệt được'); toast('Đã duyệt – máy chủ sẽ tự gửi'); S.view = null; load('camps', true); load('meta', true); rr(); });
    });
  };
  window.em47Reject = function () {
    (G.ask ? G.ask('Ghi rõ cần sửa gì để người soạn biết.', { title: 'Yêu cầu sửa', ok: 'Gửi yêu cầu', input: '', placeholder: 'Vd: đổi tiêu đề, thêm ảnh dự án…' }) : Promise.resolve(window.prompt('Lý do'))).then(function (note) {
      if (!note) return;
      api('/api/email/campaigns/' + S.view.id + '/reject', { method: 'POST', body: { note: note } }).then(function (r) { if (!r.ok) return toast((r.data && r.data.error) || 'Lỗi'); toast('Đã gửi yêu cầu sửa'); S.view = null; load('camps', true); load('meta', true); rr(); });
    });
  };
  window.em47DelCampaign = function () {
    (G.ask ? G.ask('Xoá chiến dịch "' + S.view.data.name + '"?', { title: 'Xoá chiến dịch', ok: 'Xoá', danger: true }) : Promise.resolve(true)).then(function (y) {
      if (!y) return;
      api('/api/email/campaigns/' + S.view.id, { method: 'DELETE' }).then(function (r) { if (!r.ok) return toast((r.data && r.data.error) || 'Không xoá được'); S.view = null; load('camps', true); rr(); });
    });
  };
  window.em47Act = function (a, id) {
    id = id || (S.view && S.view.id) || (S.rep && S.rep.campaign.id);
    var label = { pause: 'Tạm dừng gửi', resume: 'Tiếp tục gửi', cancel: 'Huỷ chiến dịch (thư chưa gửi sẽ không gửi)' }[a];
    (G.ask ? G.ask(label + '?', { title: 'Xác nhận', ok: 'Đồng ý', danger: a === 'cancel' }) : Promise.resolve(true)).then(function (y) {
      if (!y) return;
      api('/api/email/campaigns/' + id + '/' + a, { method: 'POST', body: {} }).then(function (r) { if (!r.ok) return toast((r.data && r.data.error) || 'Lỗi'); toast('Đã cập nhật'); S.view = null; if (S.rep) window.em47Report(id); load('camps', true); rr(); });
    });
  };
  window.em47AI = function () {
    var d = S.view.data, type = S.view.kind === 'campaign' ? d.type : d.kind;
    G.modal('<div class="between"><h2>' + IC.spark + ' AI viết thư</h2><button class="ghost" onclick="g32Close()">✕</button></div><p class="g32-muted">Mô tả mục tiêu, đối tượng và điểm chính. AI viết theo giọng Goku, tiếng Việt, 2 phương án tiêu đề.</p>' +
      '<label class="g32-label">Mô tả<textarea class="field" id="em47ai_b" rows="5" placeholder="Vd: Hỏi thăm khách đã làm Tour 360 năm 2025, giới thiệu Maptour 360 mới, mời dùng thử 30 ngày. Link: https://goku.agency/maptour-360"></textarea></label>' +
      '<label class="g32-label">Đối tượng (tuỳ chọn)<input class="field" id="em47ai_a" placeholder="Chủ đầu tư BĐS, đã làm phim dự án"></label><p class="g32-err" id="em47ai_e"></p>' +
      '<div class="g32-actions"><button class="btn" id="em47ai_go" onclick="em47AIGo(' + Q(type) + ')">' + IC.spark + ' Viết thư</button></div><div id="em47ai_out"></div>', true);
  };
  window.em47AIGo = function (type) {
    var b = document.getElementById('em47ai_b').value, a = document.getElementById('em47ai_a').value, btn = document.getElementById('em47ai_go'), e = document.getElementById('em47ai_e');
    btn.disabled = true; btn.textContent = 'AI đang viết…'; e.textContent = '';
    api('/api/email/ai/write', { method: 'POST', body: { brief: b, audience: a, type: type } }).then(function (r) {
      btn.disabled = false; btn.innerHTML = IC.spark + ' Viết lại';
      if (!r.ok) { e.textContent = (r.data && r.data.error) || 'AI chưa trả lời được'; return; }
      S.aiDraft = r.data;
      document.getElementById('em47ai_out').innerHTML = '<h4>Chọn tiêu đề</h4>' + r.data.subjects.map(function (s, i) { return '<label class="em47-chk"><input type="radio" name="em47ai_s" value="' + i + '"' + (i ? '' : ' checked') + '> ' + E(s) + '</label>'; }).join('') +
        '<div class="em47-aiprev">' + r.data.blocks.map(function (x) { return '<p><b>' + E(BLOCKS[x.type] || x.type) + ':</b> ' + E(x.text || x.label || x.name || '') + '</p>'; }).join('') + '</div>' +
        '<div class="g32-actions"><button class="btn" onclick="em47AIUse()">Dùng nội dung này</button></div>';
    });
  };
  window.em47AIUse = function () {
    var d = S.aiDraft; if (!d || !S.view) return;
    var i = Number((document.querySelector('input[name=em47ai_s]:checked') || {}).value || 0);
    S.view.data.subject = d.subjects[i] || d.subjects[0]; if (d.preheader) S.view.data.preheader = d.preheader; S.view.data.blocks = d.blocks;
    G.closeModal(); preview(true); rr(); toast('Đã đưa nội dung AI vào thư – nhớ đọc lại trước khi gửi');
  };

  // ---------------- Báo cáo
  window.em47Report = function (id) {
    S.view = null; S.rep = { loading: true, id: id }; rr();
    Promise.all([api('/api/email/campaigns/' + id + '/report'), api('/api/email/campaigns/' + id + '/recipients' + (S.recFilter ? '?' + S.recFilter : ''))]).then(function (x) {
      if (!x[0].ok) { S.rep = null; toast((x[0].data && x[0].data.error) || 'Không tải được báo cáo'); return rr(); }
      S.rep = x[0].data; S.rep.recipients = x[1].ok ? x[1].data.items : []; rr();
    });
  };
  window.em47RecFilter = function (f) { S.recFilter = f; window.em47Report(S.rep.campaign.id); };
  function kpi(label, val, sub, cls) { return '<div class="em47-kpi ' + (cls || '') + '"><small>' + label + '</small><b>' + val + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div>'; }
  function reportView() {
    var R = S.rep; if (R.loading) return '<div class="em47">' + spin + '</div>';
    var c = R.campaign, x = R.report;
    var acts = full() ? (c.status === 'sending' ? '<button class="ghost" onclick="em47Act(\'pause\')">' + IC.pause + ' Tạm dừng</button>' : '') + (c.status === 'paused' ? '<button class="btn" onclick="em47Act(\'resume\')">' + IC.play + ' Tiếp tục</button>' : '') + (['sending', 'paused', 'approved'].indexOf(c.status) >= 0 ? '<button class="ghost danger" onclick="em47Act(\'cancel\')">Huỷ</button>' : '') : '';
    var h = '<div class="em47"><div class="em47-edhead"><button class="ghost" onclick="em47Tab(\'campaigns\')">← Chiến dịch</button><div><span class="eyebrow">BÁO CÁO CHIẾN DỊCH</span><h2>' + E(c.name) + '</h2><div class="em47-state">' + pill(C_CLS[c.status], c.statusLabel) + '<span class="g32-muted">' + E(c.finalSubject) + '</span>' + (c.started_at ? '<span class="g32-muted">Bắt đầu ' + fmt(c.started_at) + '</span>' : '') + '</div></div><div class="g32-actions em47-right"><button class="ghost" onclick="em47Report(' + Q(c.id) + ')">' + IC.refresh + ' Làm mới</button>' + acts + '</div></div>';
    h += '<div class="em47-kpis">' + kpi('Đã gửi', num(x.sent), x.queued ? 'còn chờ ' + num(x.queued) : 'trên ' + num(x.total) + ' người') + kpi('Lỗi / bị trả lại', num(x.failed + x.bounced), x.skipped ? num(x.skipped) + ' bỏ qua' : '', x.failed ? 'bad' : '') + kpi('Mở*', pct(x.opened, x.sent), num(x.opened) + ' người') + kpi('Bấm', pct(x.clicked, x.sent), num(x.clicked) + ' người', 'good') + kpi('Huỷ nhận thư', num(x.unsubscribed), x.spam ? num(x.spam) + ' báo spam' : '') + kpi('Lead phát sinh', num(x.leads), 'từ email · UTM', 'good') + '</div>' +
      '<p class="g32-muted em47-note">* iPhone tự mở ảnh trong thư nên tỷ lệ mở chỉ để tham khảo. Đánh giá bằng lượt bấm và Lead phát sinh (link tự gắn utm_source=email&amp;utm_medium=email&amp;utm_campaign=' + E(c.utm || '') + ').</p>';
    h += '<div class="em47-split2"><div class="v41-card"><h3>Lượt bấm theo link</h3>' + (R.links.length ? '<div class="em47-links">' + R.links.map(function (l) { return '<div class="em47-lrow"><span title="' + E(l.url) + '">' + IC.link + ' ' + E(l.url.replace(/[?#].*$/, '')) + '</span><b>' + num(l.clicks) + '</b></div>'; }).join('') + '</div>' : '<p class="g32-muted">Thư không có link.</p>') +
      '<h3 class="em47-mt">Lead phát sinh</h3>' + (R.leads.length ? R.leads.map(function (l) { return '<div class="em47-lrow"><span><b>' + E(l.name) + '</b> · ' + E(l.email || '') + '</span><small>' + E(l.created || '') + '</small></div>'; }).join('') : '<p class="g32-muted">Chưa có Lead nào từ chiến dịch này.</p>') + '</div>' +
      '<div class="v41-card"><h3>Lịch sử</h3>' + (c.history || []).slice().reverse().map(function (e) { return '<div class="em47-lrow"><span>' + E(e.text) + ' · <b>' + E(e.by) + '</b></span><small>' + fmt(e.at) + '</small></div>'; }).join('') + '</div></div>';
    var f = [['', 'Tất cả'], ['status=sent', 'Đã gửi'], ['status=queued', 'Đang chờ'], ['status=failed', 'Lỗi'], ['status=skipped', 'Bỏ qua'], ['filter=opened', 'Đã mở'], ['filter=clicked', 'Đã bấm']];
    h += '<div class="v41-card"><div class="between"><h3>Người nhận</h3><div class="em47-chips">' + f.map(function (o) { return '<button class="' + (S.recFilter === o[0] ? 'on' : '') + '" onclick="em47RecFilter(' + Q(o[0]) + ')">' + o[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="g32-tablewrap"><table class="g32-table em47-tbl"><thead><tr><th>Email</th><th>Tên</th><th>Trạng thái gửi</th><th>Gửi lúc</th><th>Mở</th><th>Bấm</th></tr></thead><tbody>' +
      (R.recipients.length ? R.recipients.map(function (r) { return '<tr><td>' + E(r.email) + (r.subStatusLabel && r.sub_status !== 'consented' ? '<div>' + pill(ST_CLS[r.sub_status], r.subStatusLabel) + '</div>' : '') + '</td><td data-l="Tên">' + E(r.name || '') + '<div class="g32-muted">' + E(r.company || '') + '</div></td><td data-l="Trạng thái gửi">' + pill(r.status === 'sent' ? 'ok' : r.status === 'failed' ? 'off' : r.status === 'queued' ? 'warn' : '', { sent: 'Đã gửi', failed: 'Lỗi', queued: 'Đang chờ', skipped: 'Bỏ qua' }[r.status] || r.status) + (r.reason || r.error ? '<div class="g32-muted em47-reason">' + E(r.error || r.reason) + '</div>' : '') + '</td><td data-l="Gửi lúc">' + fmt(r.sent_at) + '</td><td data-l="Mở">' + (r.opened_at ? IC.eye + ' ' + r.open_count : '—') + '</td><td data-l="Bấm">' + (r.clicked_at ? IC.link + ' ' + r.click_count : '—') + '</td></tr>'; }).join('') : '<tr><td colspan="6" class="g32-muted em47-c">Không có người nhận phù hợp.</td></tr>') + '</tbody></table></div></div></div>';
    return h;
  }

  // ---------------- Danh bạ
  function subsTab() {
    load('subs'); var d = S.subs; if (!d) return spin;
    var m = S.meta || {}, counts = d.counts || {}, st = m.statuses || {};
    var chips = '<div class="em47-chips">' + [['', 'Tất cả', Object.keys(counts).reduce(function (s, k) { return s + counts[k]; }, 0)]].concat(Object.keys(st).map(function (k) { return [k, st[k], counts[k] || 0]; })).map(function (c) { return '<button class="' + (S.f.status === c[0] ? 'on' : '') + '" onclick="em47SF(\'status\',' + Q(c[0]) + ')">' + E(c[1]) + ' <small>' + num(c[2]) + '</small></button>'; }).join('') + '</div>';
    var tags = (m.tags || []);
    return '<div class="v41-card"><div class="between"><div><h3>Danh bạ người nhận</h3><p class="g32-muted">Chỉ người <b>Đã đồng ý</b> mới được chọn gửi. Người huỷ / thư lỗi / báo spam được giữ lại để chặn gửi lại.</p></div><div class="g32-actions">' +
      (full() && counts.pending ? '<button class="ghost" onclick="em47Optin()">' + IC.mail + ' Gửi thư xin xác nhận (' + counts.pending + ')</button>' : '') + (full() ? '<button class="btn" onclick="em47Import()">＋ Nhập danh bạ</button>' : '') + '</div></div>' + chips +
      '<div class="em47-filter"><input class="field" placeholder="Tìm email, tên, công ty…" value="' + E(S.f.q) + '" onkeydown="if(event.key===\'Enter\')em47SF(\'q\',this.value)" onchange="em47SF(\'q\',this.value)">' + (tags.length ? '<select class="field" onchange="em47SF(\'tag\',this.value)"><option value="">Tất cả tag</option>' + tags.map(function (t) { return '<option' + (S.f.tag === t.tag ? ' selected' : '') + '>' + E(t.tag) + '</option>'; }).join('') + '</select>' : '') + '<span class="g32-muted">' + num(d.total) + ' địa chỉ</span></div>' +
      '<div class="g32-tablewrap"><table class="g32-table em47-tbl"><thead><tr><th>Email</th><th>Tên · Công ty</th><th>Trạng thái</th><th>Nguồn · Bằng chứng đồng ý</th><th>Tag</th>' + (full() ? '<th></th>' : '') + '</tr></thead><tbody>' +
      (d.items.length ? d.items.map(function (s) {
        return '<tr><td><b>' + E(s.email) + '</b>' + (s.services ? '<div class="g32-muted">' + E(s.services) + '</div>' : '') + '</td><td data-l="Tên · Công ty">' + E(s.name || '—') + '<div class="g32-muted">' + E(s.company || '') + '</div></td><td data-l="Trạng thái">' + pill(ST_CLS[s.status], s.statusLabel) + (s.unsub_at ? '<div class="g32-muted">' + fmt(s.unsub_at) + '</div>' : '') + '</td>' +
          '<td data-l="Nguồn · Bằng chứng"><span>' + E(s.sourceLabel || '') + '</span>' + (s.consent_at ? '<div class="g32-muted em47-ev" title="' + E(s.consent_evidence) + '">' + fmt(s.consent_at) + ' · ' + E(s.consent_evidence) + '</div>' : '') + '</td><td data-l="Tag">' + (s.tags || []).map(function (t) { return '<span class="em47-t">' + E(t) + '</span>'; }).join('') + '</td>' +
          (full() ? '<td class="em47-tact"><button class="ghost em47-sm" onclick="em47EditSub(' + Q(s.id) + ')">' + IC.pencil + ' Sửa</button></td>' : '') + '</tr>';
      }).join('') : '<tr><td colspan="6" class="em47-c g32-muted">Chưa có người nhận. ' + (full() ? 'Bấm "Nhập danh bạ" để thêm khách cũ đã đồng ý nhận email.' : '') + '</td></tr>') + '</tbody></table></div></div>';
  }
  window.em47SF = function (k, v) { S.f[k] = v; load('subs', true); };
  window.em47Optin = function () {
    var n = (S.subs && S.subs.counts.pending) || 0;
    (G.ask ? G.ask('Gửi thư xin xác nhận (không quảng cáo) tới ' + n + ' người "Chưa xác nhận". Ai bấm "Tôi đồng ý" sẽ tự chuyển sang Đã đồng ý kèm bằng chứng. Mỗi người tối đa 1 thư / 30 ngày.', { title: 'Xin xác nhận nhận email', ok: 'Gửi' }) : Promise.resolve(true)).then(function (y) {
      if (!y) return;
      api('/api/email/subscribers/optin', { method: 'POST', body: {} }).then(function (r) { toast(r.ok ? 'Đã xếp ' + r.data.queued + ' thư xin xác nhận' + (r.data.skipped.length ? ' · bỏ qua ' + r.data.skipped.length : '') : (r.data && r.data.error) || 'Lỗi'); load('subs', true); load('meta', true); });
    });
  };
  window.em47EditSub = function (id) {
    api('/api/email/subscribers/' + id).then(function (r) {
      if (!r.ok) return toast((r.data && r.data.error) || 'Lỗi');
      var s = r.data.item, h = r.data.history || {}, evs = r.data.events || [];
      G.modal('<div class="between"><div><span class="eyebrow">NGƯỜI NHẬN</span><h2>' + E(s.email) + '</h2>' + pill(ST_CLS[s.status], s.statusLabel) + '</div><button class="ghost" onclick="g32Close()">✕</button></div>' +
        '<div class="g32-grid2"><label class="g32-label">Tên<input class="field" id="em47s_name" value="' + E(s.name) + '"></label><label class="g32-label">Công ty<input class="field" id="em47s_company" value="' + E(s.company) + '"></label>' +
        '<label class="g32-label">Dịch vụ đã làm<input class="field" id="em47s_services" value="' + E(s.services) + '" placeholder="Tour 360, Phim dự án"></label><label class="g32-label">Tag (phân cách dấu phẩy)<input class="field" id="em47s_tags" value="' + E((s.tags || []).join(', ')) + '"></label></div>' +
        '<label class="g32-label">Ghi chú<textarea class="field" id="em47s_notes" rows="2">' + E(s.notes) + '</textarea></label>' +
        (s.consent_evidence ? '<div class="em47-proof">' + IC.shield + '<div><b>Bằng chứng đồng ý</b><br>' + E(s.consent_evidence) + '</div></div>' : '') +
        (s.status === 'pending' ? '<div class="em47-consent"><label class="em47-chk"><input type="checkbox" id="em47s_ok"> Khách đã đồng ý nhận email (tôi chịu trách nhiệm xác nhận)</label><input class="field" id="em47s_ev" placeholder="Bằng chứng: vd khách đồng ý qua điện thoại ngày …"><button class="ghost em47-sm" onclick="em47SubSave(' + Q(s.id) + ',\'consented\')">Chuyển sang Đã đồng ý</button></div>' : '') +
        (s.status !== 'unsubscribed' ? '<div class="em47-consent"><b>Ghi nhận khách từ chối</b><span class="g32-muted">Khách trả lời email "HUỶ" hoặc gọi hotline → dừng ngay + gửi 1 thư xác nhận.</span><select class="field" id="em47s_m"><option value="email">Khách trả lời email</option><option value="phone">Khách gọi hotline</option><option value="manual">Khác</option></select><button class="ghost danger em47-sm" onclick="em47SubSave(' + Q(s.id) + ',\'unsubscribed\')">Huỷ nhận thư</button></div>' : '') +
        '<h4>Lịch sử email</h4><div class="em47-hist">' + ((h.sends || []).length ? h.sends.slice(0, 12).map(sendLine).join('') : '<p class="g32-muted">Chưa gửi thư nào.</p>') + '</div>' +
        (evs.length ? '<details><summary>Nhật ký sự kiện (' + evs.length + ')</summary>' + evs.map(function (e) { return '<div class="em47-lrow"><span>' + E(e.type) + (e.data ? ' · ' + E(e.data) : '') + '</span><small>' + fmt(e.at) + '</small></div>'; }).join('') + '</details>' : '') +
        '<p class="g32-err" id="em47s_err"></p><div class="g32-actions">' + (['consented', 'pending'].indexOf(s.status) >= 0 ? '<button class="ghost danger" onclick="em47SubDel(' + Q(s.id) + ')">Xoá</button>' : '') + '<button class="btn" onclick="em47SubSave(' + Q(s.id) + ')">Lưu</button></div>', true);
    });
  };
  function sendLine(x) { return '<div class="em47-lrow"><span><b>' + E(x.subject || x.campaign || '') + '</b>' + (x.campaign && x.kind === 'campaign' ? '<small class="g32-muted"> · ' + E(x.campaign) + '</small>' : '') + '</span><small>' + ({ sent: 'Đã gửi', failed: 'Lỗi', queued: 'Đang chờ', skipped: 'Bỏ qua' }[x.status] || x.status) + (x.opened_at ? ' · mở' : '') + (x.clicked_at ? ' · bấm' : '') + ' · ' + fmt(x.sent_at || x.created_at) + '</small></div>'; }
  window.em47SubSave = function (id, status) {
    var g = function (k) { var el = document.getElementById('em47s_' + k); return el ? (el.type === 'checkbox' ? el.checked : el.value) : undefined; };
    var b = { name: g('name'), company: g('company'), services: g('services'), tags: String(g('tags') || '').split(','), notes: g('notes') };
    if (status === 'consented') { b.status = 'consented'; b.consent = { confirmed: !!g('ok'), evidence: g('ev') }; }
    if (status === 'unsubscribed') { b.status = 'unsubscribed'; b.method = g('m'); }
    api('/api/email/subscribers/' + id, { method: 'PATCH', body: b }).then(function (r) { if (!r.ok) { var e = document.getElementById('em47s_err'); if (e) e.textContent = (r.data && r.data.error) || 'Lỗi'; return; } G.closeModal(); toast(status === 'unsubscribed' ? 'Đã huỷ nhận thư & xếp thư xác nhận' : 'Đã lưu'); load('subs', true); load('meta', true); });
  };
  window.em47SubDel = function (id) {
    (G.ask ? G.ask('Xoá địa chỉ này khỏi danh bạ?', { title: 'Xoá người nhận', ok: 'Xoá', danger: true }) : Promise.resolve(true)).then(function (y) { if (!y) return; api('/api/email/subscribers/' + id, { method: 'DELETE' }).then(function (r) { if (!r.ok) return toast((r.data && r.data.error) || 'Lỗi'); load('subs', true); load('meta', true); }); });
  };

  // ---- Nhập danh bạ
  var IMP = { mode: 'paste', rows: [], crm: 'customers', picked: {} };
  window.em47Import = function () { IMP = { mode: 'paste', rows: [], crm: 'customers', picked: {} }; impModal(); };
  function crmList() {
    var src = IMP.crm, list = (typeof state !== 'undefined' && Array.isArray(state[src])) ? state[src] : [];
    return list.filter(function (r) { return r && r.email; }).map(function (r) {
      var hunter = src === 'leads' && (r.hunterRef || /AI Lead Hunter|AI Tìm khách/i.test(String(r.source || '')));
      return { id: r.id, email: r.email, name: src === 'customers' ? (r.contact || r.name) : (r.person || r.contact || r.name), company: src === 'customers' ? r.name : (r.company || ''), hunter: hunter, sub: src === 'leads' ? (r.source || '') : (r.city || r.position || '') };
    });
  }
  function impModal() {
    var tabs = [['paste', 'Dán danh sách'], ['file', 'Tệp CSV / Excel'], ['crm', 'Chọn từ CRM']];
    var body = '';
    if (IMP.mode === 'paste') body = '<label class="g32-label">Mỗi dòng một người: email, tên, công ty, dịch vụ đã làm<textarea class="field" id="em47i_text" rows="7" placeholder="minh@congty.vn, Anh Minh, Công ty ABC, Tour 360&#10;lan@duan.vn, Chị Lan, Dự án XYZ" oninput="em47ImpParse()"></textarea></label>';
    else if (IMP.mode === 'file') body = '<label class="g32-label">Chọn tệp .csv, .xlsx, .xls – dòng đầu là tên cột (Email, Tên, Công ty, Dịch vụ, Tag)<input type="file" class="field" accept=".csv,.xlsx,.xls" onchange="em47ImpFile(this.files[0])"></label><p class="g32-muted" id="em47i_fmsg"></p>';
    else {
      var list = crmList();
      body = '<div class="em47-chips">' + [['customers', 'Khách hàng'], ['contacts', 'Người liên hệ'], ['leads', 'Lead']].map(function (o) { return '<button class="' + (IMP.crm === o[0] ? 'on' : '') + '" onclick="em47ImpCrm(' + Q(o[0]) + ')">' + o[1] + '</button>'; }).join('') + '</div>' +
        '<div class="em47-crm">' + (list.length ? '<label class="em47-chk"><input type="checkbox" onchange="em47ImpAll(this.checked)"> Chọn tất cả có thể dùng</label>' + list.map(function (r) { var k = IMP.crm + ':' + r.id; return '<label class="em47-crow' + (r.hunter ? ' dis' : '') + '"><input type="checkbox"' + (r.hunter ? ' disabled' : '') + (IMP.picked[k] ? ' checked' : '') + ' onchange="em47ImpPick(' + Q(k) + ',this.checked)"><span><b>' + E(r.name || r.company) + '</b> · ' + E(r.email) + '<small>' + E(r.company && r.company !== r.name ? r.company : '') + (r.hunter ? ' · Nguồn AI Tìm khách hàng – không được dùng gửi email marketing' : r.sub ? ' · ' + E(r.sub) : '') + '</small></span></label>'; }).join('') : '<p class="g32-muted">Không có bản ghi nào có email trong phạm vi của anh/chị.</p>') + '</div>';
    }
    G.modal('<div class="between"><div><span class="eyebrow">DANH BẠ EMAIL</span><h2>Nhập người nhận</h2></div><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<div class="em47-tabs sm">' + tabs.map(function (t) { return '<button class="' + (IMP.mode === t[0] ? 'on' : '') + '" onclick="em47ImpMode(\'' + t[0] + '\')">' + t[1] + '</button>'; }).join('') + '</div>' + body +
      '<p class="g32-muted" id="em47i_n">' + impCount() + '</p>' +
      '<label class="g32-label">Gắn tag cho nhóm này (phân cách dấu phẩy)<input class="field" id="em47i_tags" placeholder="khach-cu, tour360"></label>' +
      '<div class="em47-consent"><b>Tình trạng đồng ý</b><label class="em47-chk"><input type="radio" name="em47i_st" value="consented" checked onchange="em47ImpSt()"> Khách đã đồng ý nhận email</label><label class="em47-chk"><input type="radio" name="em47i_st" value="pending" onchange="em47ImpSt()"> Chưa chắc chắn → "Chưa xác nhận" (gửi thư xin xác nhận, không quảng cáo)</label>' +
      '<div id="em47i_cbox"><label class="em47-chk strong"><input type="checkbox" id="em47i_ok"> Tôi xác nhận những khách này <b>đã đồng ý nhận email</b> từ Goku (NĐ 91/2020, Luật BVDLCN). Hệ thống ghi tên tôi và thời điểm làm bằng chứng.</label><input class="field" id="em47i_ev" placeholder="Bằng chứng / cách khách đồng ý: vd đồng ý khi ký hợp đồng, đăng ký tại sự kiện ngày …"></div></div>' +
      '<p class="g32-err" id="em47i_err"></p><div id="em47i_res"></div><div class="g32-actions"><button class="ghost" onclick="g32Close()">Đóng</button><button class="btn" onclick="em47ImpGo()">Nhập danh bạ</button></div>', true);
    if (IMP.mode === 'paste' && IMP.text) { var t = document.getElementById('em47i_text'); if (t) t.value = IMP.text; }
  }
  function impRows() { if (IMP.mode === 'crm') return Object.keys(IMP.picked).filter(function (k) { return IMP.picked[k]; }).map(function (k) { var i = k.indexOf(':'); return { ref: { type: { customers: 'customer', contacts: 'contact', leads: 'lead' }[k.slice(0, i)], id: k.slice(i + 1) } }; }); return IMP.rows; }
  function impCount() { var n = impRows().length; return n ? 'Sẵn sàng nhập <b>' + n + '</b> địa chỉ.' : 'Chưa có địa chỉ nào.'; }
  function setCount() { var el = document.getElementById('em47i_n'); if (el) el.innerHTML = impCount(); }
  window.em47ImpMode = function (m) { var t = document.getElementById('em47i_text'); if (t) IMP.text = t.value; IMP.mode = m; if (m !== 'crm') IMP.rows = m === 'paste' && IMP.text ? parseLines(IMP.text) : []; impModal(); };
  window.em47ImpCrm = function (s) { IMP.crm = s; impModal(); };
  window.em47ImpPick = function (k, on) { IMP.picked[k] = on; setCount(); };
  window.em47ImpAll = function (on) { crmList().forEach(function (r) { if (!r.hunter) IMP.picked[IMP.crm + ':' + r.id] = on; }); impModal(); };
  window.em47ImpSt = function () { var p = (document.querySelector('input[name=em47i_st]:checked') || {}).value === 'pending'; var b = document.getElementById('em47i_cbox'); if (b) b.style.display = p ? 'none' : ''; };
  function parseLines(text) {
    return String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
      var p = l.split(/\t|;|,/).map(function (x) { return x.trim(); });
      var ei = p.findIndex(function (x) { return /@/.test(x); }); if (ei < 0) return null;
      var email = p.splice(ei, 1)[0].replace(/^<|>$/g, '');
      return { email: email, name: p[0] || '', company: p[1] || '', services: p[2] || '' };
    }).filter(Boolean);
  }
  window.em47ImpParse = function () { var t = document.getElementById('em47i_text'); IMP.text = t.value; IMP.rows = parseLines(t.value); setCount(); };
  var COLS = { email: /^(e-?mail|thư|địa chỉ email)/i, name: /^(tên|họ tên|họ và tên|name|người liên hệ|khách)/i, company: /^(công ty|cty|company|doanh nghiệp|tổ chức|chủ đầu tư)/i, services: /^(dịch vụ|service|đã làm)/i, tags: /^(tag|nhãn|nhóm)/i };
  function mapTable(rows) {
    if (!rows.length) return [];
    var head = rows[0].map(function (h) { return String(h || '').trim(); }), idx = {};
    Object.keys(COLS).forEach(function (k) { var i = head.findIndex(function (h) { return COLS[k].test(h); }); if (i >= 0) idx[k] = i; });
    var start = 1;
    if (idx.email === undefined) { start = 0; var guess = rows[0].findIndex(function (x) { return /@/.test(String(x)); }); if (guess < 0) return []; idx = { email: guess, name: guess === 0 ? 1 : 0, company: 2 }; }
    return rows.slice(start).map(function (r) { var g = function (k) { return idx[k] === undefined ? '' : String(r[idx[k]] == null ? '' : r[idx[k]]).trim(); }; return { email: g('email'), name: g('name'), company: g('company'), services: g('services'), tags: g('tags') }; }).filter(function (r) { return /@/.test(r.email); });
  }
  function csvRows(text) {
    var out = [], row = [], cur = '', q = false, sep = /;/.test(text.split('\n')[0]) && !/,/.test(text.split('\n')[0]) ? ';' : ',';
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === sep || ch === '\t') { row.push(cur); cur = ''; } else if (ch === '\n') { row.push(cur); out.push(row); row = []; cur = ''; } else if (ch !== '\r') cur += ch;
    }
    if (cur || row.length) { row.push(cur); out.push(row); }
    return out;
  }
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    if (typeof loadSheetJs17 === 'function') return loadSheetJs17();
    return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = 'assets/vendor/xlsx.full.min.js'; s.onload = res; s.onerror = function () { rej(new Error('Không tải được bộ đọc Excel – dùng CSV.')); }; document.head.appendChild(s); });
  }
  window.em47ImpFile = function (f) {
    var msg = document.getElementById('em47i_fmsg'); if (!f) return;
    if (f.size > 10 * 1024 * 1024) { msg.textContent = 'Tệp quá lớn (tối đa 10 MB).'; return; }
    var done = function (rows) { IMP.rows = mapTable(rows); msg.textContent = IMP.rows.length ? 'Đọc được ' + IMP.rows.length + ' dòng có email từ ' + f.name + '.' : 'Không tìm thấy cột Email trong tệp.'; IMP.origin = /\.csv$/i.test(f.name) ? 'csv' : 'excel'; setCount(); };
    if (/\.csv$/i.test(f.name)) return f.text().then(function (t) { done(csvRows(t.replace(/^﻿/, ''))); });
    msg.textContent = 'Đang đọc Excel…';
    loadXlsx().then(function () { return f.arrayBuffer(); }).then(function (buf) { var wb = window.XLSX.read(buf, { type: 'array' }); var ws = wb.Sheets[wb.SheetNames[0]]; done(window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' })); }).catch(function (e) { msg.textContent = e.message; });
  };
  window.em47ImpGo = function () {
    var rows = impRows(), err = document.getElementById('em47i_err');
    if (!rows.length) { err.textContent = 'Chưa có địa chỉ nào để nhập.'; return; }
    var status = (document.querySelector('input[name=em47i_st]:checked') || {}).value || 'consented';
    var bodyx = { rows: rows, status: status, origin: IMP.mode === 'crm' ? { customers: 'customer', contacts: 'contact', leads: 'lead' }[IMP.crm] : IMP.mode === 'file' ? (IMP.origin || 'csv') : 'paste', tags: String(document.getElementById('em47i_tags').value || '').split(','), consent: { confirmed: !!document.getElementById('em47i_ok').checked, evidence: document.getElementById('em47i_ev').value } };
    if (status === 'consented' && !bodyx.consent.confirmed) { err.textContent = 'Tick xác nhận khách đã đồng ý nhận email – hoặc chọn "Chưa xác nhận".'; return; }
    err.textContent = '';
    api('/api/email/subscribers/import', { method: 'POST', body: bodyx }).then(function (r) {
      if (!r.ok) { err.textContent = (r.data && r.data.error) || 'Không nhập được'; return; }
      var d = r.data;
      document.getElementById('em47i_res').innerHTML = '<div class="em47-ok">' + IC.check + ' Thêm mới ' + d.added + ' · cập nhật ' + d.updated + (d.skipped.length ? ' · bỏ qua ' + d.skipped.length : '') + '</div>' + (d.skipped.length ? '<div class="em47-skip">' + d.skipped.slice(0, 30).map(function (s) { return '<div><b>' + E(s.email || '—') + '</b> – ' + E(s.reason) + '</div>'; }).join('') + '</div>' : '');
      IMP.rows = []; IMP.picked = {}; setCount(); load('subs', true); load('meta', true);
    });
  };

  // ---------------- Mẫu thư
  function tplsTab() {
    load('tpls'); if (!S.tpls) return spin;
    return '<div class="v41-card"><div class="between"><div><h3>Mẫu thư</h3><p class="g32-muted">Mẫu theo khối, HTML tương thích Gmail / Outlook / điện thoại (bảng, CSS nội tuyến, rộng 600px).</p></div><button class="btn" onclick="em47EditTpl(0)">＋ Mẫu mới</button></div><div class="em47-tgrid">' +
      S.tpls.map(function (t) {
        var mine = !t.builtin && G.user && t.created_by === G.user.username;
        return '<div class="em47-tcard"><div class="em47-thumb"><b>' + E((t.blocks.find(function (b) { return b.type === 'heading'; }) || {}).text || t.name) + '</b><span>' + E(((t.blocks.find(function (b) { return b.type === 'text'; }) || {}).text || '').slice(0, 110)) + '…</span><i></i></div>' +
          '<div class="em47-tbody"><b>' + E(t.name) + '</b>' + (t.builtin ? pill('blue', 'Dựng sẵn') : '') + (t.kind === 'promo' ? pill('warn', 'Quảng cáo') : '') + '<div class="g32-muted">' + E(t.subject) + '</div></div>' +
          '<div class="g32-actions left"><button class="btn em47-sm" onclick="em47StartFrom(' + Q(t.id) + ')">Dùng cho chiến dịch</button>' + ((!t.builtin && (mine || full())) || (t.builtin && full()) ? '<button class="ghost em47-sm" onclick="em47EditTpl(' + Q(t.id) + ')">Sửa</button>' : '') + '<button class="ghost em47-sm" onclick="em47EditTpl(' + Q(t.id) + ',1)">Nhân bản</button>' + ((!t.builtin && (mine || full())) ? '<button class="ghost em47-sm danger" onclick="em47DelTpl(' + Q(t.id) + ')">Xoá</button>' : '') + '</div></div>';
      }).join('') + '</div></div>';
  }
  window.em47EditTpl = function (id, copy) {
    var t = (S.tpls || []).find(function (x) { return String(x.id) === String(id); });
    S.view = { kind: 'template', id: t && !copy ? t.id : null, data: t ? { name: t.name + (copy ? ' (bản sao)' : ''), kind: t.kind, subject: t.subject, preheader: t.preheader, blocks: JSON.parse(JSON.stringify(t.blocks)) } : { name: '', kind: 'care', subject: '', preheader: '', blocks: [{ type: 'heading', text: 'Chào {{ten}}' }, { type: 'text', text: '' }] }, canEdit: true, preview: '', warnings: [], device: 'desktop' };
    preview(true); rr();
  };
  window.em47SaveTpl = function () {
    var v = S.view, d = v.data;
    api(v.id ? '/api/email/templates/' + v.id : '/api/email/templates', { method: v.id ? 'PUT' : 'POST', body: d }).then(function (r) { if (!r.ok) return toast((r.data && r.data.error) || 'Không lưu được'); v.id = r.data.item.id; toast('Đã lưu mẫu thư'); load('tpls', true); });
  };
  window.em47DelTpl = function (id) { (G.ask ? G.ask('Xoá mẫu thư này?', { title: 'Xoá mẫu', ok: 'Xoá', danger: true }) : Promise.resolve(true)).then(function (y) { if (y) api('/api/email/templates/' + id, { method: 'DELETE' }).then(function (r) { if (!r.ok) toast((r.data && r.data.error) || 'Lỗi'); load('tpls', true); }); }); };

  // ---------------- Cài đặt gửi (Admin)
  function settingsTab() {
    load('cfg');
    var c = S.cfg, m = S.meta || {};
    var form = G.v37 && G.v37.settingsForm ? G.v37.settingsForm('email', { selects: { provider: ['brevo', 'smtp'] } }) : '<p class="g32-muted">Không tải được biểu mẫu cấu hình.</p>';
    return '<div class="em47-split2 em47-settop"><div class="v41-card"><h3>Trạng thái</h3>' +
      '<div class="em47-lrow"><span>Dịch vụ gửi</span><b>' + E(m.provider === 'smtp' ? 'SMTP' : 'Brevo API') + '</b></div>' +
      '<div class="em47-lrow"><span>Email người gửi</span><b>' + E(m.fromEmail || 'chưa cài') + '</b></div>' +
      '<div class="em47-lrow"><span>Sẵn sàng gửi</span>' + pill(m.ready ? 'ok' : 'off', m.ready ? 'Đã cấu hình' : 'Chưa đủ') + '</div>' +
      '<div class="em47-lrow"><span>Chân thư bắt buộc</span>' + pill(m.footerMissing && !m.footerMissing.length ? 'ok' : 'warn', m.footerMissing && m.footerMissing.length ? 'Thiếu: ' + m.footerMissing.join(', ') : 'Đủ') + '</div>' +
      '<div class="em47-lrow"><span>Hạn mức hôm nay</span><b>' + (m.quota ? num(m.quota.used) + ' / ' + num(m.quota.limit) : '…') + '</b></div>' +
      '<div class="g32-actions left"><button class="ghost" onclick="em47Check()">' + IC.plug + ' Kiểm tra kết nối</button><input class="field em47-testto" id="em47c_to" placeholder="Email nhận thư thử" value="' + E(m.myEmail || '') + '"><button class="btn" onclick="em47CfgTest()">' + IC.send + ' Gửi thử</button></div><p class="g32-muted" id="em47c_msg"></p>' +
      (c ? '<h4>Webhook Brevo (thư lỗi, báo spam, huỷ)</h4><div class="em47-code"><code id="em47c_wh">' + E(c.webhookUrl) + '</code><button class="ghost em47-sm" onclick="em47Copy()">' + IC.copy + ' Chép</button></div><p class="g32-muted em47-note">Brevo → Transactional → Settings → Webhook → dán URL, chọn: Hard bounce, Soft bounce, Spam, Blocked, Unsubscribed. <a href="#" onclick="event.preventDefault();em47Rotate()">Đổi mã bí mật</a></p>' : '') +
      '</div><div class="v41-card"><h3>Cấu hình gửi email</h3><p class="g32-muted">Khoá bí mật được mã hoá trên máy chủ, trình duyệt chỉ thấy 4 ký tự cuối. Thông tin chân thư bắt buộc theo NĐ 91/2020 Điều 19.</p>' + form + '</div></div>' + guide();
  }
  window.em47Check = function () { var el = document.getElementById('em47c_msg'); el.textContent = 'Đang kiểm tra…'; api('/api/email/config/check', { method: 'POST' }).then(function (r) { el.innerHTML = r.ok && r.data.ok ? '<span class="em47-okt">✓ ' + E(r.data.message) + '</span>' : '<span class="g32-red">✕ ' + E((r.data && r.data.error) || 'Lỗi') + '</span>'; load('meta', true); }); };
  window.em47CfgTest = function () { var el = document.getElementById('em47c_msg'), to = document.getElementById('em47c_to').value; el.textContent = 'Đang gửi…'; api('/api/email/config/test', { method: 'POST', body: { to: to } }).then(function (r) { el.innerHTML = r.ok ? '<span class="em47-okt">✓ Đã gửi tới ' + E(r.data.to) + ' – kiểm tra Hộp thư đến (và mục Spam).</span>' : '<span class="g32-red">✕ ' + E((r.data && r.data.error) || 'Lỗi') + '</span>'; load('meta', true); }); };
  window.em47Copy = function () { var t = document.getElementById('em47c_wh').textContent; if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('Đã chép URL webhook'); }); };
  window.em47Rotate = function () { (G.ask ? G.ask('Đổi mã bí mật webhook? Phải dán lại URL mới vào Brevo.', { title: 'Đổi mã webhook', ok: 'Đổi' }) : Promise.resolve(true)).then(function (y) { if (y) api('/api/email/config/webhook/rotate', { method: 'POST' }).then(function () { load('cfg', true); }); }); };
  function guide() {
    var step = function (n, t, d) { return '<li><b><i>' + n + '</i>' + t + '</b><div>' + d + '</div></li>'; };
    var dom = E((S.meta && S.meta.sendingDomain) || 'news.goku.agency');
    return '<div class="v41-card em47-guide"><h3>Hướng dẫn thiết lập (khoảng 30 phút)</h3><p class="g32-muted">Gửi từ tên miền phụ <b>' + dom + '</b> để uy tín tên miền chính goku.agency không bị ảnh hưởng. Brevo gói miễn phí gửi được khoảng 300 thư/ngày qua API – đủ cho chăm sóc khách cũ (kiểm tra lại trên brevo.com/pricing).</p><ol class="em47-steps">' +
      step(1, 'Tạo tài khoản Brevo', 'Đăng ký tại brevo.com bằng email công ty, chọn gói <b>Free</b>. Xác minh email và điền thông tin công ty (Brevo yêu cầu để mở gửi).') +
      step(2, 'Thêm tên miền gửi', 'Brevo → <b>Senders, Domains &amp; Dedicated IPs → Domains → Add a domain</b> → nhập <code>' + dom + '</code>. Brevo hiện các bản ghi DNS cần thêm.') +
      step(3, 'Khai báo DNS cho tên miền phụ', 'Người quản trị DNS của goku.agency thêm đúng các bản ghi Brevo cung cấp, ví dụ:<table class="g32-table em47-dns"><thead><tr><th>Loại</th><th>Tên</th><th>Giá trị</th></tr></thead><tbody><tr><td>TXT</td><td>' + dom + '</td><td>brevo-code:xxxxxxxx (xác minh)</td></tr><tr><td>TXT / CNAME</td><td>brevo1._domainkey.' + dom + '</td><td>DKIM do Brevo cấp</td></tr><tr><td>TXT</td><td>' + dom + '</td><td>v=spf1 include:spf.brevo.com ~all</td></tr><tr><td>TXT</td><td>_dmarc.' + dom + '</td><td>v=DMARC1; p=none; rua=mailto:dmarc@goku.agency</td></tr></tbody></table>Chờ 15 phút – vài giờ rồi bấm <b>Authenticate</b> trên Brevo. Sau 2–4 tuần ổn định có thể nâng DMARC lên <code>p=quarantine</code>.') +
      step(4, 'Tạo người gửi', 'Brevo → <b>Senders → Add a sender</b>: tên "Goku Agency", email <code>hello@' + dom + '</code>. Đặt Reply-To là hộp thư có người đọc (vd care@goku.agency) để nhận cả yêu cầu "HUỶ".') +
      step(5, 'Lấy API key', 'Brevo → <b>SMTP &amp; API → API Keys → Generate</b> (dạng xkeysib-…). Dán vào ô Brevo API key bên trên, điền email người gửi, chân thư rồi bấm Lưu → <b>Kiểm tra kết nối</b> → <b>Gửi thử</b>.') +
      step(6, 'Cài webhook', 'Dán URL webhook ở khung Trạng thái vào Brevo → Transactional → Settings → Webhook để CRM tự đánh dấu thư lỗi, báo spam, huỷ.') +
      step(7, 'Làm nóng tên miền (2–4 tuần đầu)', 'Tuần 1: 20–30 thư/ngày cho khách thân thiết nhất · Tuần 2: 50–80 · Tuần 3: 100–150 · Tuần 4: tới 300. Đặt "Hạn mức gửi / ngày" tương ứng. Theo dõi tỷ lệ báo spam &lt; 0,3% và thư lỗi &lt; 2%; nếu vượt thì dừng, làm sạch danh bạ.') +
      '</ol><p class="g32-muted em47-note">Muốn dùng Amazon SES / Zoho / máy chủ SMTP khác: chọn Dịch vụ gửi = smtp, điền host, port (587 STARTTLS hoặc 465 SSL), user, mật khẩu. Vẫn cần xác thực DKIM/SPF/DMARC theo hướng dẫn của nhà cung cấp đó.</p></div>';
  }

  // ---------------- Gắn vào Phòng Marketing
  G.mktTabs = G.mktTabs || [];
  G.mktTabs.push({ key: 'email', label: 'Email Marketing', before: 'commission', canView: canView, render: function () { try { return view(); } catch (e) { console.error('[email-mkt]', e); return '<div class="v41-card">Lỗi hiển thị Email Marketing: ' + E(e.message) + '</div>'; } } });
  G.emailMkt = { state: S, refresh: refresh };

  // ---------------- Lịch sử email trong hồ sơ Khách hàng
  var HC = {};
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    try {
      if (!server || typeof drawer === 'undefined' || !drawer || drawer.type !== 'customer' || !drawer.id) return;
      var dr = document.querySelector('.drawerbg .drawer'); if (!dr || dr.querySelector('.em47-cust')) return;
      var id = String(drawer.id), box = document.createElement('div'); box.className = 'em47-cust';
      var paint = function (d) {
        if (!d) { box.innerHTML = '<div class="em47-ch">' + IC.mail + ' <b>Email Marketing</b></div><small class="g32-muted">Đang tải…</small>'; return; }
        if (d.error) { box.innerHTML = ''; box.style.display = 'none'; return; }
        var subs = d.subscribers || [], sends = (d.sends || []).filter(function (x) { return x.kind === 'campaign' || x.kind === 'unsub_confirm' || x.kind === 'optin'; });
        box.innerHTML = '<div class="em47-ch">' + IC.mail + ' <b>Email Marketing</b>' + subs.map(function (s) { return '<span class="g32-pill ' + (ST_CLS[s.status] || '') + '" title="' + E(s.email) + '">' + E(s.statusLabel) + '</span>'; }).join('') + '</div>' +
          (sends.length ? sends.slice(0, 5).map(function (x) { return '<div class="em47-cl"><span>' + E(x.subject || x.campaign || '') + '</span><small>' + fmt(x.sent_at || x.created_at) + (x.opened_at ? ' · ' + IC.eye : '') + (x.clicked_at ? ' · ' + IC.link + ' bấm' : '') + '</small></div>'; }).join('') : '<small class="g32-muted">' + (subs.length ? 'Chưa gửi email nào.' : 'Email của khách chưa có trong danh bạ email marketing.') + '</small>');
      };
      paint(HC[id] && Date.now() - HC[id].at < 60000 ? HC[id].d : null);
      var head = dr.querySelector('.between'); if (head && head.parentNode) head.parentNode.insertBefore(box, head.nextSibling); else dr.appendChild(box);
      if (!(HC[id] && Date.now() - HC[id].at < 60000)) api('/api/email/history?customerId=' + encodeURIComponent(id)).then(function (r) { HC[id] = { at: Date.now(), d: r.ok ? r.data : { error: true } }; paint(HC[id].d); });
    } catch (e) { console.error('[email-mkt drawer]', e); }
  });
})();
