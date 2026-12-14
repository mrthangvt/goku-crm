/* Goku CRM V5.7 · Trang "Email" – làm việc email lấy CRM làm trung tâm, độc lập nhà cung cấp, sẵn sàng Zoho Mail.
   - Bố cục hộp thư: thư mục (Hộp thư đến, Đã gửi, Nháp, Theo khách hàng, Theo cơ hội, Theo hợp đồng, Chưa gắn CRM, Nhật ký email CRM)
     · danh sách thư · khung đọc thư. Mỗi thư tự gắn với bản ghi CRM khớp địa chỉ email (chip bấm mở khách hàng / cơ hội / hợp đồng).
   - Soạn thư: người nhận từ danh bạ CRM, mẫu thư CRM (báo giá, hợp đồng, nhắc thanh toán, cảm ơn) điền biến từ bản ghi đang gắn,
     đính kèm liên kết tài liệu CRM. Gửi thật qua Zoho Mail khi đã kết nối; chưa kết nối → "Mở trong ứng dụng mail" (mailto) + nhật ký.
   - Cài đặt kết nối (Admin): Client ID / Secret / trung tâm dữ liệu Zoho, chế độ hộp thư theo người dùng hoặc hộp thư chung.
   - Bản offline: thư mẫu gắn với khách hàng / cơ hội demo, soạn thư theo mẫu chạy được (mailto + nhật ký trong trình duyệt). */
(function () {
  'use strict';
  var G = window.GOKU; if (!G) return;
  var server = G.mode === 'server';
  var L = function () { return window.GokuMailLink; };
  var E = function (s) { return G.esc ? G.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var Q = function (v) { return E(JSON.stringify(v == null ? '' : v)); };
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var arr = function (v) { return Array.isArray(v) ? v : []; };
  var me = function () { return G.me ? G.me() : (G.user && G.user.name) || 'Tôi'; };
  var SV = function (p, w) { return '<svg viewBox="0 0 24 24" width="' + (w || 16) + '" height="' + (w || 16) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; };
  var IC = {
    inbox: SV('<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/>'),
    sent: SV('<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>'), draft: SV('<path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>'),
    customer: SV('<path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h1M14 9h1M9 13h1M14 13h1M9 17h1M14 17h1"/>'), deal: SV('<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>'),
    contract: SV('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 15l2 2 4-4"/>'), contact: SV('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
    lead: SV('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'), unlinked: SV('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/><path d="M3 3l18 18"/>'),
    log: SV('<path d="M12 8v4l3 3"/><circle cx="12" cy="12" r="9"/>'), gear: SV('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    pen: SV('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'), sync: SV('<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>'),
    reply: SV('<path d="M9 17l-5-5 5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>'), link: SV('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
    task: SV('<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>'), back: SV('<path d="M15 18l-6-6 6-6"/>'), lark: SV('<path d="M4 4h16v16H4z"/><path d="M4 9h16"/>'),
    plus: SV('<path d="M12 5v14M5 12h14"/>'), clip: SV('<path d="M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>'), copy: SV('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
    search: SV('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>')
  };
  var TYPE_ICON = { customer: 'customer', contact: 'contact', lead: 'lead', deal: 'deal', contract: 'contract' };
  var M = { folder: 'inbox', sel: '', q: '', cfg: null, msgs: [], log: [], loaded: false, loading: false, err: '', reading: false, content: {}, inited: false };

  // ---------------- dữ liệu ----------------
  var DEMO = function () {
    var h = function (n) { return Date.now() - n * 3600e3; };
    return [
      { id: 'demo-1', provider: 'demo', folder: 'inbox', from: 'minh@kustohome.vn', fromName: 'Anh Minh · Kusto Home', to: ['sales@goku.vn'], subject: 'Gửi lại giúp em báo giá Tour 360 + ảnh căn hộ mẫu', summary: 'Chào anh, bên em cần bản báo giá cập nhật để trình sếp trong tuần này…', body: 'Chào anh,\n\nBên em cần bản báo giá cập nhật (gói ảnh + Tour 360 căn hộ mẫu) để trình ban giám đốc trong tuần này. Anh gửi giúp em kèm tiến độ dự kiến nhé.\n\nCảm ơn anh,\nMinh – Kusto Home', at: h(2), unread: true },
      { id: 'demo-2', provider: 'demo', folder: 'inbox', from: 'quang@kimoanh.vn', fromName: 'Anh Quang · Kim Oanh Group', to: ['sales@goku.vn'], subject: 'Xác nhận lịch thanh toán đợt 1 – dựng hình 3D', summary: 'Kế toán bên anh đã lên lịch chuyển khoản đợt 1 vào thứ Sáu…', body: 'Chào em,\n\nKế toán bên anh đã lên lịch chuyển khoản đợt 1 vào thứ Sáu tuần này. Em gửi giúp anh đề nghị thanh toán có dấu nhé.\n\nQuang', at: h(5), unread: true },
      { id: 'demo-3', provider: 'demo', folder: 'inbox', from: 'ketoan@bachloc.vn', fromName: 'Kế toán Bách Lộc', to: ['sales@goku.vn'], subject: 'Hồ sơ năng lực Goku – quay phim tiến độ', summary: 'Phòng kế toán nhờ Goku bổ sung hồ sơ năng lực để làm thủ tục…', body: 'Kính gửi Goku,\n\nPhòng kế toán CĐT Bách Lộc nhờ Goku bổ sung hồ sơ năng lực và giấy phép kinh doanh để làm thủ tục nhà cung cấp.\n\nTrân trọng.', at: h(26), unread: false },
      { id: 'demo-4', provider: 'demo', folder: 'inbox', from: 'news@vendor-media.io', fromName: 'Vendor Media', to: ['sales@goku.vn'], subject: 'Ưu đãi thiết bị flycam tháng 11', summary: 'Giảm 15% cho đơn hàng flycam chuyên dụng…', body: 'Giảm 15% cho đơn hàng flycam chuyên dụng trong tháng 11.', at: h(30), unread: false },
      { id: 'demo-5', provider: 'demo', folder: 'sent', from: 'sales@goku.vn', fromName: me(), to: ['vicky@img.com'], subject: 'Goku gửi phương án dựng 3D khu công nghiệp', summary: 'Kính gửi chị Vicky, Goku gửi chị phương án dựng 3D…', body: 'Kính gửi chị Vicky,\n\nGoku gửi chị phương án dựng 3D khu công nghiệp kèm báo giá sơ bộ. Chị xem và phản hồi giúp em nhé.\n\nTrân trọng.', at: h(50), unread: false },
      { id: 'demo-6', provider: 'demo', folder: 'drafts', from: 'sales@goku.vn', fromName: me(), to: ['duc@thuthiem.vn'], subject: 'Lịch chụp ảnh căn hộ mẫu Thủ Thiêm', summary: '(nháp) Anh Đức ơi, em đề xuất lịch chụp…', body: 'Anh Đức ơi,\n\nEm đề xuất lịch chụp ảnh căn hộ mẫu vào sáng thứ Bảy, anh xác nhận giúp em nhé.', at: h(3), unread: false }
    ];
  };
  // Dữ liệu riêng từng người (đã đọc, gắn tay, nháp, nhật ký offline) lưu ở trình duyệt của người đó – KHÔNG đưa vào dữ liệu chung CRM
  var LSK = function (n) { return 'goku-mail57-' + n + '-' + ((G.user && G.user.id) || 'demo'); };
  function lsGet(n, d) { try { var v = JSON.parse(localStorage.getItem(LSK(n)) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(n, v) { try { localStorage.setItem(LSK(n), JSON.stringify(v)); } catch (e) {} }
  function crm() { var s = typeof state !== 'undefined' ? state : {}; return { contacts: arr(s.contacts), customers: arr(s.customers), leads: arr(s.leads), deals: arr(s.deals), contracts: arr(s.contracts) }; }
  var LINKS = null; function manualLinks() { if (!LINKS) LINKS = lsGet('links', {}) || {}; return LINKS; }
  function localLinks(list) {
    var idx = L().index(crm()), self = M.cfg && M.cfg.me && M.cfg.me.email ? [M.cfg.me.email] : ['sales@goku.vn'], man = manualLinks();
    return list.map(function (m) { var o = Object.assign({}, m); o.links = L().linksFor([m.from].concat(arr(m.to), arr(m.cc)), idx, self, (man[m.provider + ':' + m.id] || []).concat(m.ref ? [m.ref] : [])); return o; });
  }
  var LOG = null; function localLog() { if (!LOG) LOG = arr(lsGet('log', [])); return LOG; }
  var DRAFTS = null; function draftList() { if (!DRAFTS) DRAFTS = arr(lsGet('drafts', [])); return DRAFTS; }
  function drafts() { return draftList().map(function (x) { return { id: 'draft-' + x.id, draftId: x.id, provider: 'crm', folder: 'drafts', from: '', fromName: 'Nháp CRM', to: L().emails(x.to), subject: x.subject || '(Không tiêu đề)', summary: String(x.body || '').slice(0, 160), body: x.body || '', at: Date.parse(x.at || '') || Number(x.id) || 0, ref: x.ref || null, template: x.template || '' }; }); }
  function larkMsgs() { if (!(M.cfg && M.cfg.larkVisible) || typeof state === 'undefined' || !state.v23Mail) return []; return arr(state.v23Mail.messages).filter(function (m) { return !/dữ liệu mẫu/.test(m.from || ''); }).map(function (m) { return { id: 'lark-' + m.id, provider: 'lark', folder: 'lark', from: low(m.email || ''), fromName: m.from || m.email || '', to: [], subject: m.subject || '', summary: String(m.body || '').slice(0, 160), body: m.body || '', at: Date.parse(m.date) || 0, unread: !m.read }; }); }
  function all() {
    var list;
    if (server) list = M.msgs.concat(localLinks(M.log), localLinks(drafts()), localLinks(larkMsgs()));
    else list = localLinks(DEMO().concat(localLog().map(function (x) { return Object.assign({}, x, { provider: 'log', folder: 'sent' }); }), drafts()));
    var read = lsGet('read', {}) || {};
    return list.map(function (m) { if (read[m.provider + ':' + m.id]) m.unread = false; return m; }).sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
  }
  var FOLDERS = [
    ['inbox', 'Hộp thư đến', 'inbox'], ['sent', 'Đã gửi', 'sent'], ['drafts', 'Nháp', 'draft'],
    ['sep', 'Theo CRM'], ['byCustomer', 'Theo khách hàng', 'customer'], ['byDeal', 'Theo cơ hội', 'deal'], ['byContract', 'Theo hợp đồng', 'contract'], ['unlinked', 'Chưa gắn CRM', 'unlinked'],
    ['sep', 'Khác'], ['log', 'Nhật ký email CRM', 'log']
  ];
  var GROUP = { byCustomer: 'customer', byDeal: 'deal', byContract: 'contract' };
  function inFolder(m, f) {
    if (f === 'inbox' || f === 'sent' || f === 'drafts' || f === 'lark') return m.folder === f;
    if (f === 'log') return m.provider === 'log' || m.provider === 'emkt';
    if (GROUP[f]) return m.folder !== 'drafts' && m.links.some(function (l) { return l.type === GROUP[f]; });
    if (f === 'unlinked') return m.folder !== 'drafts' && m.provider !== 'emkt' && !m.links.length;
    return false;
  }
  function filtered(f) {
    var q = low(M.q);
    return all().filter(function (m) { return inFolder(m, f) && (!q || low([m.subject, m.from, m.fromName, arr(m.to).join(' '), m.summary, m.links.map(function (l) { return l.name; }).join(' ')].join(' ')).indexOf(q) >= 0); });
  }

  function loadCfg() {
    if (!server) { M.cfg = { configured: false, offline: true, me: { connected: false }, shared: { connected: false }, mode: 'user', larkVisible: false, isAdmin: true, dcs: { com: 'Mỹ / Quốc tế (zoho.com)', eu: 'Châu Âu (zoho.eu)', in: 'Ấn Độ (zoho.in)', 'com.au': 'Úc (zoho.com.au)', jp: 'Nhật Bản (zoho.jp)' }, redirectUri: location.origin.replace(/^file:.*/, 'https://crm.congty.vn') + '/api/mail57/zoho/callback' }; return Promise.resolve(); }
    return G.api('/api/mail57/config').then(function (r) { if (r.ok) M.cfg = r.data; else M.err = (r.data && r.data.error) || 'Không tải được cấu hình email'; });
  }
  function load(sync) {
    if (!server) { M.loaded = true; return Promise.resolve(); }
    if (M.loading) return Promise.resolve(); M.loading = true;
    return loadCfg().then(function () {
      if (!M.cfg) return;
      var ps = [G.api('/api/mail57/log').then(function (r) { M.log = r.ok ? r.data.items : []; })];
      ps.push(G.api('/api/mail57/messages' + (sync && (M.cfg.reading) ? '?sync=1' : '')).then(function (r) {
        if (!r.ok) { M.err = (r.data && r.data.error) || 'Không tải được hộp thư'; return; }
        M.msgs = (r.data.messages || []).map(function (m) { m.provider = 'zoho'; return m; }); M.syncError = r.data.syncError || ''; M.mailbox = r.data.mailbox || ''; M.email = r.data.email || '';
      }));
      return Promise.all(ps);
    }).then(function () { M.loading = false; M.loaded = true; if (page === 'mail') render(); }, function () { M.loading = false; M.loaded = true; });
  }

  // ---------------- giao diện ----------------
  function chipFor(l, small) {
    if (small) return '<span class="em57-ref sm t-' + E(l.type) + (l.weak ? ' weak' : '') + '" title="' + E((L().LABEL[l.type] || '') + ': ' + l.name) + '">' + IC[TYPE_ICON[l.type]] + '<span>' + E(l.name) + '</span></span>';
    return '<button type="button" class="em57-ref t-' + E(l.type) + (l.weak ? ' weak' : '') + (small ? ' sm' : '') + '" onclick="event.stopPropagation();em57Open(' + Q(l.type) + ',' + Q(l.id) + ')" title="' + E((L().LABEL[l.type] || '') + ': ' + l.name + (l.weak ? ' · khớp theo tên miền ' + l.via : l.via ? ' · ' + l.via : '')) + '">' + IC[TYPE_ICON[l.type]] + '<span>' + (small ? '' : '<i>' + E(L().LABEL[l.type]) + '</i>') + E(l.name) + '</span></button>';
  }
  function when(t) { if (!t) return ''; var d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }); }
  function item(m) {
    var key = m.provider + ':' + m.id, main = m.links.filter(function (l) { return l.type !== 'contact'; }).slice(0, 2);
    var who = m.folder === 'sent' || m.folder === 'drafts' || m.provider === 'log' || m.provider === 'emkt' ? 'Tới: ' + (arr(m.to).join(', ') || '—') : (m.fromName || m.from);
    return '<div role="button" tabindex="0" class="em57-item' + (M.sel === key ? ' on' : '') + (m.unread ? ' unread' : '') + '" onclick="em57Sel(' + Q(key) + ')" onkeydown="if(event.key===\'Enter\')em57Sel(' + Q(key) + ')">' +
      '<div class="em57-ih"><b>' + E(who) + '</b><time>' + E(when(m.at)) + '</time></div><div class="em57-is">' + (m.provider === 'log' ? '<span class="em57-tag">' + (m.via === 'zoho' ? 'Zoho' : 'Ứng dụng mail') + '</span>' : m.provider === 'emkt' ? '<span class="em57-tag mk">Email Marketing</span>' : m.provider === 'crm' ? '<span class="em57-tag">Nháp CRM</span>' : '') + E(m.subject || '(Không tiêu đề)') + '</div>' +
      '<div class="em57-ip">' + E(m.summary || '') + '</div>' + (main.length ? '<div class="em57-il">' + main.map(function (l) { return chipFor(l, true); }).join('') + (m.links.length > main.length ? '<small>+' + (m.links.length - main.length) + '</small>' : '') + '</div>' : '') + '</div>';
  }
  function listHtml(f) {
    var list = filtered(f);
    if (!list.length) return '<div class="em57-empty">' + (M.loading ? 'Đang tải…' : emptyText(f)) + '</div>';
    if (!GROUP[f]) return list.map(item).join('');
    var groups = {}, order = [];
    list.forEach(function (m) { m.links.filter(function (l) { return l.type === GROUP[f]; }).forEach(function (l) { var k = l.type + ':' + l.id; if (!groups[k]) { groups[k] = { l: l, items: [] }; order.push(k); } if (groups[k].items.indexOf(m) < 0) groups[k].items.push(m); }); });
    return order.map(function (k) { var g = groups[k]; return '<div class="em57-grp"><button type="button" class="em57-gh" onclick="em57Open(' + Q(g.l.type) + ',' + Q(g.l.id) + ')">' + IC[TYPE_ICON[g.l.type]] + '<b>' + E(g.l.name) + '</b><i>' + g.items.length + '</i></button>' + g.items.map(item).join('') + '</div>'; }).join('');
  }
  function emptyText(f) {
    if (server && M.cfg && !M.cfg.reading && ['inbox', 'drafts'].indexOf(f) >= 0) return 'Chưa kết nối hộp thư. Vào <b>Cài đặt kết nối</b> để kết nối Zoho Mail – trong lúc chờ, thư anh/chị gửi từ CRM được lưu ở <b>Nhật ký email CRM</b>.';
    return { unlinked: 'Mọi thư đều đã gắn với bản ghi CRM.', log: 'Chưa có email nào được ghi nhận. Soạn thư từ CRM để lưu nhật ký liên hệ.' }[f] || 'Không có thư.';
  }
  function findSel() { var k = M.sel; return all().find(function (m) { return m.provider + ':' + m.id === k; }); }
  function reader() {
    var m = findSel();
    if (!m) return '<div class="em57-blank">' + SV('<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/>', 40) + '<p>Chọn một thư để đọc.<br><small>Thư được tự gắn với khách hàng / cơ hội / hợp đồng theo địa chỉ email.</small></p></div>';
    var isLead = m.links.some(function (l) { return l.type === 'lead' || l.type === 'contact' || l.type === 'customer'; });
    var other = m.folder === 'sent' || m.folder === 'drafts' || m.provider === 'log' ? arr(m.to)[0] : m.from;
    var body = m.provider === 'zoho' ? (M.content[m.id] === undefined ? '<div class="em57-loading">Đang tải nội dung…</div>' : '<iframe class="em57-frame" sandbox="" referrerpolicy="no-referrer" srcdoc="' + E('<!doctype html><meta charset="utf-8"><base target="_blank"><style>body{font:14px/1.6 Arial,sans-serif;color:#1e293b;margin:0;padding:4px 2px;word-wrap:break-word}img{max-width:100%;height:auto}</style>' + (M.content[m.id] || '')) + '"></iframe>')
      : '<div class="em57-text">' + E(m.body || m.summary || '').replace(/\n/g, '<br>') + '</div>';
    return '<div class="em57-read">' +
      '<button type="button" class="ghost em57-backbtn" onclick="em57Back()">' + IC.back + ' Danh sách</button>' +
      '<h2>' + E(m.subject || '(Không tiêu đề)') + '</h2>' +
      '<div class="em57-meta"><span class="em57-av">' + E((m.fromName || m.from || '?').trim().charAt(0).toUpperCase()) + '</span><div><b>' + E(m.fromName || m.from) + '</b> ' + (m.from ? '<small>&lt;' + E(m.from) + '&gt;</small>' : '') + '<div class="g32-muted">Tới: ' + E(arr(m.to).join(', ') || '—') + (arr(m.cc).length ? ' · CC: ' + E(m.cc.join(', ')) : '') + '</div></div><time>' + E(m.at ? new Date(m.at).toLocaleString('vi-VN') : '') + '</time></div>' +
      '<div class="em57-crm"><span class="em57-crmh">' + IC.link + ' Gắn CRM</span>' + (m.links.length ? m.links.map(function (l) { return chipFor(l); }).join('') : '<span class="em57-none">Chưa khớp bản ghi CRM nào</span>') + '</div>' +
      '<div class="em57-acts">' + (m.provider === 'crm' ? '<button class="btn" onclick="em57EditDraft(' + Q(m.draftId) + ')">' + IC.pen + ' Mở nháp</button>' : '<button class="btn" onclick="em57Reply()">' + IC.reply + ' Trả lời</button>') +
      '<button class="ghost" onclick="em57LinkDeal()">' + IC.deal + ' Gắn vào cơ hội…</button>' +
      (!isLead && other ? '<button class="ghost" onclick="em57MakeLead()">' + IC.lead + ' Tạo lead từ thư</button>' : '') +
      '<button class="ghost" onclick="em57MakeTask()">' + IC.task + ' Tạo việc cần làm</button></div>' +
      body + '</div>';
  }
  function statusBar() {
    var c = M.cfg || {};
    if (!server) return '<div class="em57-bar demo">' + IC.inbox + '<span><b>Bản xem thử offline</b> · thư mẫu gắn với khách hàng / cơ hội demo. Khi chạy trên máy chủ, mỗi nhân viên kết nối hộp thư Zoho Mail của mình.</span><button class="ghost" onclick="em57Folder(\'settings\')">Xem cài đặt kết nối</button></div>';
    if (c.reading) return '<div class="em57-bar ok">' + IC.inbox + '<span>Hộp thư ' + (c.reading === 'shared' ? 'chung công ty' : 'của tôi') + ': <b>' + E(M.email || (c.reading === 'shared' ? c.shared.email : c.me.email) || '') + '</b> · Zoho Mail' + (M.syncError ? ' · <span class="em57-red">' + E(M.syncError) + '</span>' : '') + '</span></div>';
    if (!c.configured) return '<div class="em57-bar warn">' + IC.gear + '<span><b>Chưa kết nối nhà cung cấp email.</b> ' + (c.isAdmin ? 'Cấu hình Zoho Mail để đọc / gửi thư ngay trong CRM.' : 'Admin chưa cấu hình Zoho Mail – vẫn soạn thư theo mẫu và mở bằng ứng dụng mail trên máy được.') + '</span><button class="ghost" onclick="em57Folder(\'settings\')">Hướng dẫn kết nối</button></div>';
    return '<div class="em57-bar warn">' + IC.gear + '<span><b>Hộp thư của anh/chị chưa kết nối.</b> Bấm Kết nối, đăng nhập Zoho Mail và cho phép CRM đọc / gửi thư.</span><button class="btn" onclick="em57Connect(\'me\')">Kết nối Zoho Mail</button></div>';
  }
  function navHtml() {
    var list = all(), cnt = function (f) { return list.filter(function (m) { return inFolder(m, f) && (f !== 'inbox' || m.unread); }).length; };
    var groupCnt = function (f) { var s = {}; list.forEach(function (m) { if (inFolder(m, f)) m.links.forEach(function (l) { if (l.type === GROUP[f]) s[l.id] = 1; }); }); return Object.keys(s).length; };
    var folders = FOLDERS.slice(); if (M.cfg && M.cfg.larkVisible) folders.push(['lark', 'Lark Mail', 'lark']);
    folders.push(['settings', 'Cài đặt kết nối', 'gear']);
    return folders.map(function (f) {
      if (f[0] === 'sep') return '<small class="em57-sep">' + E(f[1]) + '</small>';
      var n = f[0] === 'settings' ? 0 : GROUP[f[0]] ? groupCnt(f[0]) : f[0] === 'inbox' ? cnt('inbox') : list.filter(function (m) { return inFolder(m, f[0]); }).length;
      return '<button type="button" class="em57-f' + (M.folder === f[0] ? ' on' : '') + '" onclick="em57Folder(' + Q(f[0]) + ')">' + IC[f[2]] + '<span>' + E(f[1]) + '</span>' + (n ? '<i class="' + (f[0] === 'inbox' ? 'hot' : '') + '">' + n + '</i>' : '') + '</button>';
    }).join('');
  }
  function pageHtml() {
    if (!M.inited) { M.inited = true; setTimeout(function () { handleHash(); load(true); }, 0); if (!server) loadCfg(); }
    var c = M.cfg || {};
    var h = '<div class="em57' + (M.reading ? ' reading' : '') + '">' +
      '<div class="hrow em57-head"><div><h1 class="title">Email</h1><p class="sub">Làm việc email gắn với khách hàng, cơ hội, hợp đồng trong CRM' + (c.reading || !server ? '' : ' · sẵn sàng kết nối Zoho Mail') + '.</p></div>' +
      '<div class="em57-hacts"><label class="em57-search">' + IC.search + '<input class="field" placeholder="Tìm thư, khách hàng, cơ hội…" value="' + E(M.q) + '" oninput="em57Search(this.value)"></label>' +
      (server && c.reading ? '<button class="ghost" onclick="em57Sync()" title="Đồng bộ thư mới">' + IC.sync + '<span>Đồng bộ</span></button>' : '') +
      '<button class="btn" onclick="em57Compose()">' + IC.pen + '<span>Soạn thư</span></button></div></div>' + statusBar() +
      '<div class="em57-grid"><nav class="em57-nav" aria-label="Thư mục email">' + navHtml() + '</nav>';
    if (M.folder === 'settings') h += '<section class="em57-settings">' + settingsHtml() + '</section>';
    else h += '<section class="em57-list" aria-label="Danh sách thư">' + listHtml(M.folder) + '</section><section class="em57-reader">' + reader() + '</section>';
    return h + '</div></div>';
  }

  // ---------------- cài đặt kết nối ----------------
  function settingsHtml() {
    var c = M.cfg || {}, admin = !!c.isAdmin, off = !server;
    var red = c.redirectUri || '';
    var mine = c.me || {}, sh = c.shared || {};
    var h = '<div class="em57-card"><div class="em57-ch">' + IC.inbox + '<div><h3>Hộp thư của tôi</h3><p class="g32-muted">Mỗi nhân viên kết nối hộp thư Zoho Mail của chính mình – chỉ mình anh/chị đọc được thư trong CRM.</p></div></div>' +
      (mine.connected ? '<div class="em57-acc"><b>' + E(mine.email) + '</b><small>Kết nối lúc ' + E(mine.connectedAt || '') + (mine.lastSync ? ' · đồng bộ ' + E(mine.lastSync) : '') + '</small>' + (mine.lastError ? '<p class="em57-red">' + E(mine.lastError) + '</p>' : '') + '<button class="ghost g39-danger" onclick="em57Disconnect(\'me\')">Ngắt kết nối</button></div>'
        : (c.configured ? '<button class="btn" onclick="em57Connect(\'me\')"' + (off ? ' disabled' : '') + '>Kết nối hộp thư Zoho của tôi</button>' : '<p class="em57-note">' + (admin ? 'Điền Client ID / Client Secret bên dưới trước.' : 'Admin chưa cấu hình Zoho Mail cho công ty.') + '</p>')) +
      (c.mode === 'shared' && !mine.connected ? '<p class="em57-note">Công ty đang dùng <b>hộp thư chung</b>' + (sh.connected ? ' (' + E(sh.email) + ')' : '') + ' – khi chưa kết nối hộp thư riêng, anh/chị đọc hộp thư chung.</p>' : '') + '</div>';
    if (admin) {
      h += '<div class="em57-card"><div class="em57-ch">' + IC.gear + '<div><h3>Cấu hình Zoho Mail <span class="em57-badge">Admin</span></h3><p class="g32-muted">Client Secret được mã hoá trên máy chủ và không bao giờ hiển thị lại.</p></div></div>' +
        '<div class="g32-grid2"><label class="g32-label">Client ID<input class="field" id="em57_cid" value="' + E(c.clientId || '') + '" placeholder="1000.XXXXXXXXXXXX" autocomplete="off"' + (off ? ' disabled' : '') + '></label>' +
        '<label class="g32-label">Client Secret<input class="field" id="em57_sec" type="password" autocomplete="new-password" placeholder="' + (c.hasSecret ? '•••••••• đã lưu – để trống nếu giữ nguyên' : 'Dán Client Secret') + '"' + (off ? ' disabled' : '') + '></label>' +
        '<label class="g32-label">Trung tâm dữ liệu Zoho<select class="field" id="em57_dc"' + (off ? ' disabled' : '') + '>' + Object.keys(c.dcs || {}).map(function (k) { return '<option value="' + E(k) + '"' + (k === (c.dc || 'com') ? ' selected' : '') + '>' + E(c.dcs[k]) + '</option>'; }).join('') + '</select></label>' +
        '<label class="g32-label">Hộp thư dùng trong CRM<select class="field" id="em57_mode"' + (off ? ' disabled' : '') + '><option value="user"' + (c.mode !== 'shared' ? ' selected' : '') + '>Mỗi nhân viên kết nối hộp thư riêng (khuyên dùng)</option><option value="shared"' + (c.mode === 'shared' ? ' selected' : '') + '>Hộp thư chung công ty (vd sales@)</option></select></label>' +
        '<label class="g32-label full">Địa chỉ chuyển hướng (Authorized Redirect URI) – dán vào Zoho API Console<span class="em57-copy"><input class="field" readonly id="em57_red" value="' + E(red) + '"><button type="button" class="ghost" onclick="em57Copy()">' + IC.copy + ' Sao chép</button></span></label>' +
        '<label class="em57-chk full"><input type="checkbox" id="em57_lark"' + (c.larkVisible ? ' checked' : '') + (off ? ' disabled' : '') + '><span>Hiện thêm hộp thư <b>Lark Mail</b> (tích hợp cũ – mặc định ẩn, lịch Lark không bị ảnh hưởng)</span></label></div>' +
        '<p class="g32-err" id="em57_err"></p><div class="g32-actions">' + (c.hasSecret ? '<button class="ghost g39-danger" onclick="em57SaveCfg(true)"' + (off ? ' disabled' : '') + '>Xoá Client Secret</button>' : '') + '<button class="btn" onclick="em57SaveCfg()"' + (off ? ' disabled' : '') + '>Lưu cấu hình</button></div>' +
        (c.mode === 'shared' ? '<div class="em57-acc"><b>Hộp thư chung: ' + (sh.connected ? E(sh.email) : 'chưa kết nối') + '</b>' + (sh.connected ? '<button class="ghost g39-danger" onclick="em57Disconnect(\'shared\')">Ngắt</button>' : '<button class="btn" onclick="em57Connect(\'shared\')"' + (c.configured ? '' : ' disabled') + '>Kết nối hộp thư chung</button>') + '</div>' : '') + '</div>';
    }
    h += '<div class="em57-card"><div class="em57-ch">' + IC.task + '<div><h3>Hướng dẫn kết nối Zoho Mail từng bước</h3><p class="g32-muted">Làm 1 lần cho cả công ty (Admin), sau đó từng nhân viên bấm Kết nối.</p></div></div><ol class="em57-steps">' +
      '<li><b>Mở Zoho API Console</b> đúng trung tâm dữ liệu của tài khoản công ty (vd api-console.zoho.com, api-console.zoho.eu…) bằng tài khoản quản trị Zoho.</li>' +
      '<li>Bấm <b>Add Client → Server-based Applications</b>. Client Name: <i>Goku CRM</i>; Homepage URL: địa chỉ CRM; <b>Authorized Redirect URIs</b>: dán đúng địa chỉ chuyển hướng ở trên.</li>' +
      '<li>Bấm <b>Create</b>, sao chép <b>Client ID</b> và <b>Client Secret</b> vào ô cấu hình, chọn trung tâm dữ liệu, bấm <b>Lưu cấu hình</b>.</li>' +
      '<li>Mỗi nhân viên vào <b>Email → Cài đặt kết nối → Kết nối hộp thư Zoho của tôi</b>, đăng nhập Zoho và bấm <b>Accept</b> (quyền: ZohoMail.messages.ALL, ZohoMail.accounts.READ, ZohoMail.folders.READ).</li>' +
      '<li>Muốn dùng một hộp thư chung (vd sales@congty.vn): chọn chế độ <b>Hộp thư chung</b> rồi Admin bấm <b>Kết nối hộp thư chung</b> và đăng nhập bằng hộp thư đó.</li>' +
      '<li>CRM tự gắn thư với khách hàng / cơ hội / hợp đồng theo địa chỉ email của Người liên hệ, Khách hàng và Lead – nên nhập email đầy đủ trong CRM.</li></ol></div>';
    return h;
  }

  // ---------------- hành động ----------------
  var recOf = function (type, id) { var k = { contact: 'contacts', customer: 'customers', lead: 'leads', deal: 'deals', contract: 'contracts' }[type]; return k && typeof state !== 'undefined' ? arr(state[k]).find(function (x) { return String(x.id) === String(id); }) : null; };
  window.em57Open = function (type, id) {
    var r = recOf(type, id); if (!r) { notice('Không tìm thấy bản ghi (có thể anh/chị không có quyền xem).'); return; }
    if (type === 'customer' || type === 'contact') { page = type === 'customer' ? 'customers' : 'contacts'; if (typeof openRecord === 'function') openRecord(type, r.id); else render(); return; }
    if (type === 'deal' || type === 'lead') { page = type === 'deal' ? 'deals' : 'leads'; drawer = { type: type, id: r.id }; render(); return; }
    if (type === 'contract') { if (window.g32OpenContract) window.g32OpenContract(r.id); else { page = 'contracts'; render(); } }
  };
  window.em57Folder = function (f) { M.folder = f; M.reading = false; if (f !== 'settings') M.sel = ''; render(); };
  window.em57Search = function (q) { M.q = q; render(); var el = document.querySelector('.em57-search input'); if (el) { el.focus(); el.setSelectionRange(q.length, q.length); } };
  window.em57Back = function () { M.reading = false; render(); };
  window.em57Sel = function (key) {
    M.sel = key; M.reading = true;
    var rd = lsGet('read', {}) || {}; if (!rd[key]) { rd[key] = 1; var ks = Object.keys(rd); if (ks.length > 800) delete rd[ks[0]]; lsSet('read', rd); }
    var m = findSel();
    if (m && m.provider === 'zoho' && M.content[m.id] === undefined) G.api('/api/mail57/messages/' + encodeURIComponent(m.id) + '/content').then(function (r) { M.content[m.id] = r.ok ? r.data.content : '<p style="color:#b91c1c">' + E((r.data && r.data.error) || 'Không tải được nội dung') + '</p>'; m.unread = false; if (page === 'mail') render(); });
    render();
    var rd = document.querySelector('.em57-reader'); if (rd) rd.scrollTop = 0;
  };
  window.em57Sync = function () { notice('Đang đồng bộ hộp thư…'); load(true); };
  window.em57Copy = function () { var el = document.getElementById('em57_red'); if (!el) return; try { navigator.clipboard.writeText(el.value).then(function () { notice('Đã sao chép địa chỉ chuyển hướng'); }); } catch (e) { el.select(); document.execCommand('copy'); notice('Đã sao chép'); } };
  window.em57SaveCfg = function (clear) {
    var v = function (id) { var el = document.getElementById(id); return el ? el.value : undefined; };
    var body = clear ? { clearSecret: true } : { clientId: (v('em57_cid') || '').trim(), dc: v('em57_dc'), mode: v('em57_mode'), larkVisible: !!(document.getElementById('em57_lark') || {}).checked };
    if (!clear && (v('em57_sec') || '').trim()) body.clientSecret = v('em57_sec').trim();
    G.api('/api/mail57/config', { method: 'PUT', body: body }).then(function (r) { if (!r.ok) { var e = document.getElementById('em57_err'); if (e) e.textContent = (r.data && r.data.error) || 'Không lưu được'; return; } M.cfg = r.data; notice(clear ? 'Đã xoá Client Secret' : 'Đã lưu cấu hình Zoho Mail'); render(); });
  };
  window.em57Connect = function (target) {
    if (!server) { notice('Bản xem thử offline – cần máy chủ CRM để kết nối Zoho Mail'); return; }
    G.api('/api/mail57/zoho/connect?target=' + (target === 'shared' ? 'shared' : 'me')).then(function (r) { if (!r.ok) { notice((r.data && r.data.error) || 'Không kết nối được'); return; } location.href = r.data.url; });
  };
  window.em57Disconnect = function (target) {
    G.ask('Ngắt kết nối hộp thư ' + (target === 'shared' ? 'chung' : 'của anh/chị') + '? Thư đã đồng bộ tạm sẽ bị xoá khỏi CRM (không ảnh hưởng hộp thư Zoho).', { ok: 'Ngắt kết nối', danger: true }).then(function (y) {
      if (!y) return; G.api('/api/mail57/disconnect', { method: 'POST', body: { target: target } }).then(function (r) { if (!r.ok) { notice((r.data && r.data.error) || 'Không ngắt được'); return; } M.msgs = []; M.sel = ''; notice('Đã ngắt kết nối'); load(false); });
    });
  };
  function handleHash() {
    var h = location.hash || ''; if (h.indexOf('mail57=') < 0) return;
    var p = new URLSearchParams(h.split('?')[1] || '');
    if (p.get('mail57') === 'connected') { notice('Đã kết nối Zoho Mail – đang tải thư…'); M.folder = 'inbox'; }
    else { notice('Kết nối Zoho Mail chưa thành công: ' + (p.get('msg') || '')); M.folder = 'settings'; }
    try { history.replaceState(null, '', location.pathname + '#mail'); } catch (e) {}
  }
  function bestRef(m) { var o = ['deal', 'contract', 'customer', 'lead', 'contact']; for (var i = 0; i < o.length; i++) { var l = (m.links || []).find(function (x) { return x.type === o[i] && !x.weak; }); if (l) return { type: l.type, id: l.id }; } return null; }
  window.em57Reply = function () {
    var m = findSel(); if (!m) return;
    var to = m.folder === 'sent' || m.provider === 'log' ? arr(m.to).join(', ') : m.from;
    compose({ to: to, subject: /^re:/i.test(m.subject) ? m.subject : 'Re: ' + (m.subject || ''), body: '\n\n— Trả lời thư ngày ' + (m.at ? new Date(m.at).toLocaleString('vi-VN') : '') + ' của ' + (m.fromName || m.from) + ':\n> ' + String(m.body || m.summary || '').split('\n').slice(0, 12).join('\n> '), ref: bestRef(m) });
  };
  window.em57LinkDeal = function () {
    var m = findSel(); if (!m) return;
    var deals = arr(state.deals);
    if (!deals.length) { notice('Chưa có cơ hội nào trong phạm vi của anh/chị.'); return; }
    G.modal('<div class="em57-pick"><div class="between"><h3>Gắn thư vào cơ hội</h3><button class="ghost" onclick="g32Close&&g32Close()">✕</button></div><p class="g32-muted">' + E(m.subject) + '</p><input class="field" id="em57_dq" placeholder="Tìm cơ hội, khách hàng…" oninput="em57DealFilter(this.value)"><div class="em57-dl" id="em57_dl">' + dealOpts('') + '</div></div>');
    setTimeout(function () { var q = document.getElementById('em57_dq'); if (q) q.focus(); }, 30);
  };
  function dealOpts(q) { q = low(q); return arr(state.deals).filter(function (d) { return !q || low(d.name + ' ' + d.customer).indexOf(q) >= 0; }).slice(0, 40).map(function (d) { return '<button type="button" onclick="em57DoLink(' + Q(d.id) + ')">' + IC.deal + '<span><b>' + E(d.name) + '</b><small>' + E(d.customer || '') + ' · ' + E(d.status || '') + '</small></span></button>'; }).join('') || '<p class="g32-muted">Không có cơ hội phù hợp.</p>'; }
  window.em57DealFilter = function (q) { var el = document.getElementById('em57_dl'); if (el) el.innerHTML = dealOpts(q); };
  window.em57DoLink = function (dealId) {
    var m = findSel(); if (!m) return;
    var finish = function () { G.closeModal(); notice('Đã gắn thư vào cơ hội'); if (server && m.provider === 'zoho') load(false); else render(); };
    if (server && m.provider === 'zoho') { G.api('/api/mail57/link', { method: 'POST', body: { msgId: m.id, type: 'deal', id: dealId } }).then(function (r) { if (!r.ok) { notice((r.data && r.data.error) || 'Không gắn được'); return; } finish(); }); return; }
    var man = manualLinks(), k = m.provider + ':' + m.id; man[k] = arr(man[k]).filter(function (x) { return !(x.type === 'deal' && String(x.id) === String(dealId)); }).concat([{ type: 'deal', id: dealId }]);
    lsSet('links', man); finish();
  };
  window.em57MakeLead = function () {
    var m = findSel(); if (!m) return;
    var email = m.folder === 'sent' || m.provider === 'log' ? arr(m.to)[0] : m.from; if (!email) return;
    var dm = L().domainOf(email), person = String(m.fromName || '').split('·')[0].trim();
    var lead = { id: Date.now(), name: (L().PUBLIC.indexOf(dm) < 0 ? dm.split('.')[0].replace(/^./, function (c) { return c.toUpperCase(); }) + ' – ' : '') + (m.subject || 'Lead từ email').slice(0, 80), person: person && person !== email ? person : '', phone: '', email: email, source: 'Email', campaign: '', service: 'Chưa xác định', score: 50, bucket: 'Mới', status: 'Mới', sales: me(), createdBy: me(), note: [{ text: '✉ Tạo từ email: ' + (m.subject || '') + '\n' + String(m.summary || '').slice(0, 300), date: new Date().toLocaleDateString('vi-VN') }], created: new Date().toISOString().slice(0, 10) };
    state.leads = arr(state.leads); state.leads.unshift(lead); save();
    notice('Đã tạo Lead "' + lead.name + '" – thư tự gắn với Lead này'); render();
  };
  window.em57MakeTask = function () {
    var m = findSel(); if (!m) return;
    var ref = bestRef(m), d = new Date(); d.setDate(d.getDate() + 1);
    var due = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + 'T09:00';
    var t = { id: Date.now(), text: 'Phản hồi email: ' + (m.subject || '').slice(0, 120) + (m.from ? ' (' + m.from + ')' : ''), sales: me(), createdBy: me(), due: due, done: false };
    if (ref && (ref.type === 'deal' || ref.type === 'lead')) { t.refType = ref.type; t.refId = ref.id; }
    state.tasks = arr(state.tasks); state.tasks.unshift(t); save();
    notice('Đã tạo việc cần làm – hạn 9:00 ngày mai'); render();
  };

  // ---------------- soạn thư ----------------
  var CMP = null;
  function refOptions(sel) {
    var o = '<option value="">— Không gắn bản ghi —</option>';
    var grp = function (label, type, list, name) { if (!list.length) return ''; return '<optgroup label="' + E(label) + '">' + list.slice(0, 200).map(function (r) { var v = type + ':' + r.id; return '<option value="' + E(v) + '"' + (sel === v ? ' selected' : '') + '>' + E(name(r)) + '</option>'; }).join('') + '</optgroup>'; };
    var c = crm();
    return o + grp('Cơ hội', 'deal', c.deals, function (d) { return d.name + (d.customer ? ' · ' + d.customer : ''); }) + grp('Hợp đồng', 'contract', c.contracts, function (x) { return (x.code || '') + ' · ' + (x.name || x.customer || ''); }) +
      grp('Khách hàng', 'customer', c.customers, function (x) { return x.name; }) + grp('Lead', 'lead', c.leads, function (x) { return x.name + (x.email ? ' · ' + x.email : ''); });
  }
  function ctxFor(ref) {
    var c = crm(), ctx = { me: me(), receipts: typeof state !== 'undefined' ? arr(state.receipts) : [] };
    if (!ref) return ctx;
    var r = recOf(ref.type, ref.id); if (!r) return ctx;
    var custOf = function (name, id) { return c.customers.find(function (k) { return (id != null && id !== '' && String(k.id) === String(id)) || (name && low(k.name) === low(name)); }); };
    if (ref.type === 'deal') { ctx.deal = r; ctx.customer = custOf(r.customer, r.customerId); ctx.contract = c.contracts.find(function (x) { return String(x.dealId) === String(r.id) && x.status !== 'Đã huỷ'; }); if (r.leadId != null) ctx.lead = c.leads.find(function (l) { return String(l.id) === String(r.leadId); }); }
    if (ref.type === 'contract') { ctx.contract = r; ctx.deal = c.deals.find(function (d) { return String(d.id) === String(r.dealId); }); ctx.customer = custOf(r.customer || (ctx.deal || {}).customer, (ctx.deal || {}).customerId); if (ctx.deal && ctx.deal.leadId != null) ctx.lead = c.leads.find(function (l) { return String(l.id) === String(ctx.deal.leadId); }); }
    if (ref.type === 'customer') { ctx.customer = r; ctx.deal = c.deals.find(function (d) { return String(d.customerId) === String(r.id) || low(d.customer) === low(r.name); }); if (ctx.deal) ctx.contract = c.contracts.find(function (x) { return String(x.dealId) === String(ctx.deal.id); }); }
    if (ref.type === 'lead') { ctx.lead = r; ctx.deal = c.deals.find(function (d) { return String(d.leadId) === String(r.id); }); }
    if (ref.type === 'contact') { ctx.contact = r; ctx.customer = custOf(r.company, r.customerId); }
    if (ctx.customer && !ctx.contact) ctx.contact = c.contacts.find(function (p) { return String(p.customerId) === String(ctx.customer.id) && p.primary; }) || c.contacts.find(function (p) { return String(p.customerId) === String(ctx.customer.id); });
    return ctx;
  }
  function emailOf(ctx) { return (ctx.contact && ctx.contact.email) || (ctx.customer && ctx.customer.email) || (ctx.lead && ctx.lead.email) || ''; }
  function attachmentsOf(ctx) {
    var out = [], seen = {};
    var scan = function (label, r) { if (!r) return; Object.keys(r).forEach(function (k) { var v = r[k]; if (typeof v === 'string' && /^https?:\/\/\S+$/.test(v.trim()) && !seen[v]) { seen[v] = 1; out.push({ label: label + (k === 'link' ? '' : ' · ' + k), url: v.trim() }); } }); arr(r.files).forEach(function (f) { if (f && f.id && server) { var u = location.origin + '/api/files/' + encodeURIComponent(f.id); if (!seen[u]) { seen[u] = 1; out.push({ label: label + ' · ' + (f.name || 'tệp'), url: u }); } } }); };
    scan('Báo giá / Cơ hội', ctx.deal); scan('Hợp đồng ' + ((ctx.contract || {}).code || ''), ctx.contract);
    return out;
  }
  var contactList = function () { var c = crm(), out = [], seen = {}; var add = function (name, email, who) { L().emails(email).forEach(function (e) { if (seen[e]) return; seen[e] = 1; out.push({ name: name, email: e, who: who }); }); }; c.contacts.forEach(function (x) { add(x.name, x.email, x.company || 'Người liên hệ'); }); c.customers.forEach(function (x) { add(x.name, x.email, 'Khách hàng'); }); c.leads.forEach(function (x) { add(x.person || x.name, x.email, 'Lead · ' + x.name); }); return out; };
  function compose(pre) {
    pre = pre || {};
    var c = M.cfg || {}, connected = server && !!c.reading;
    CMP = { ref: pre.ref || null, draftId: pre.draftId || null, template: pre.template || '' };
    var refVal = CMP.ref ? CMP.ref.type + ':' + CMP.ref.id : '';
    var ctx = ctxFor(CMP.ref), to = pre.to != null ? pre.to : emailOf(ctx);
    var h = '<div class="em57-cmp"><div class="between"><h2>' + IC.pen + ' Soạn thư</h2><button class="ghost" onclick="g32Close&&g32Close()">✕</button></div>' +
      '<p class="em57-from">' + (connected ? 'Gửi từ <b>' + E(M.email || '') + '</b> qua Zoho Mail' : 'Chưa kết nối hộp thư – thư sẽ <b>mở bằng ứng dụng mail trên máy</b>, CRM ghi nhật ký liên hệ vào bản ghi đã gắn.') + '</p>' +
      '<div class="g32-grid2"><label class="g32-label">Gắn với bản ghi CRM<select class="field" id="em57c_ref" onchange="em57CmpRef(this.value)">' + refOptions(refVal) + '</select></label>' +
      '<label class="g32-label">Mẫu thư CRM<select class="field" id="em57c_tpl" onchange="em57CmpTpl(this.value)"><option value="">— Không dùng mẫu —</option>' + L().TEMPLATES.map(function (t) { return '<option value="' + E(t.id) + '"' + (CMP.template === t.id ? ' selected' : '') + '>' + E(t.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label full">Đến<input class="field" id="em57c_to" list="em57c_book" value="' + E(to) + '" placeholder="email@khachhang.vn (nhiều địa chỉ cách nhau bằng dấu phẩy)" autocomplete="off"></label>' +
      '<datalist id="em57c_book">' + contactList().slice(0, 400).map(function (x) { return '<option value="' + E(x.email) + '">' + E(x.name + ' · ' + x.who) + '</option>'; }).join('') + '</datalist>' +
      '<label class="g32-label full">CC<input class="field" id="em57c_cc" list="em57c_book" value="' + E(pre.cc || '') + '" placeholder="(không bắt buộc)"></label>' +
      '<label class="g32-label full">Tiêu đề<input class="field" id="em57c_sub" value="' + E(pre.subject || '') + '"></label>' +
      '<label class="g32-label full">Nội dung<textarea class="field" id="em57c_body" rows="10">' + E(pre.body || '') + '</textarea></label></div>' +
      '<div class="em57-att" id="em57c_att">' + attHtml(ctx) + '</div>' +
      '<p class="em57-vars">Biến mẫu: ' + L().VARS.map(function (v) { return '<code>{{' + v + '}}</code>'; }).join(' ') + '</p>' +
      '<p class="g32-err" id="em57c_err"></p><div class="g32-actions"><button class="ghost" onclick="em57CmpDraft()">Lưu nháp</button><button class="' + (connected ? 'ghost' : 'btn') + '" onclick="em57CmpMailto()">Mở trong ứng dụng mail</button>' + (connected ? '<button class="btn" onclick="em57CmpSend()">' + IC.sent + ' Gửi qua Zoho Mail</button>' : '') + '</div></div>';
    G.modal(h, true);
    if (CMP.template && !pre.subject) window.em57CmpTpl(CMP.template);
  }
  function attHtml(ctx) { var a = attachmentsOf(ctx); return a.length ? '<b>' + IC.clip + ' Đính kèm tài liệu từ CRM</b>' + a.map(function (x, i) { return '<label><input type="checkbox" class="em57c_a" data-i="' + i + '" checked> ' + E(x.label) + ' <small>' + E(x.url.slice(0, 70)) + '</small></label>'; }).join('') + '<small class="g32-muted">Gửi dưới dạng liên kết trong thư.</small>' : '<small class="g32-muted">' + IC.clip + ' Bản ghi đang gắn chưa có liên kết tài liệu (báo giá / hợp đồng) để đính kèm.</small>'; }
  window.em57Compose = function () { compose({}); };
  window.em57CmpRef = function (v) {
    var p = String(v || '').split(':'); CMP.ref = v ? { type: p[0], id: p.slice(1).join(':') } : null;
    var ctx = ctxFor(CMP.ref), to = document.getElementById('em57c_to');
    if (to && !to.value.trim()) to.value = emailOf(ctx);
    var att = document.getElementById('em57c_att'); if (att) att.innerHTML = attHtml(ctx);
    if (CMP.template) window.em57CmpTpl(CMP.template);
  };
  window.em57CmpTpl = function (id) {
    CMP.template = id; var t = L().TEMPLATES.find(function (x) { return x.id === id; }); if (!t) return;
    var vars = L().varsFor(ctxFor(CMP.ref));
    var s = document.getElementById('em57c_sub'), b = document.getElementById('em57c_body'); if (s) s.value = L().fill(t.subject, vars); if (b) b.value = L().fill(t.body, vars);
    var err = document.getElementById('em57c_err');
    if (err) err.textContent = t.need && !(CMP.ref && (CMP.ref.type === t.need || (t.need === 'contract' && ctxFor(CMP.ref).contract) || (t.need === 'deal' && ctxFor(CMP.ref).deal))) ? 'Mẫu "' + t.name + '" nên gắn với một ' + (t.need === 'deal' ? 'Cơ hội' : 'Hợp đồng') + ' để điền đủ biến – các ô [bien] cần tự điền.' : '';
  };
  function readCmp() {
    var v = function (id) { return ((document.getElementById(id) || {}).value || '').trim(); };
    var att = attachmentsOf(ctxFor(CMP.ref)).filter(function (x, i) { var el = document.querySelector('.em57c_a[data-i="' + i + '"]'); return el && el.checked; });
    var body = v('em57c_body') + (att.length ? '\n\nTài liệu đính kèm:\n' + att.map(function (x) { return '- ' + x.label + ': ' + x.url; }).join('\n') : '');
    return { to: v('em57c_to'), cc: v('em57c_cc'), subject: v('em57c_sub'), body: body, ref: CMP.ref, template: CMP.template };
  }
  function valid(d) {
    var err = document.getElementById('em57c_err');
    var bad = L().emails(d.to).length === 0 || String(d.to).split(/[,;]/).some(function (x) { return x.trim() && !L().emails(x).length; });
    if (bad) { err.textContent = 'Nhập địa chỉ người nhận hợp lệ.'; return false; }
    if (!d.subject) { err.textContent = 'Cần nhập tiêu đề.'; return false; }
    if (/\[[a-z_]+\]/.test(d.subject + d.body) && !CMP.warned) { CMP.warned = true; err.textContent = 'Thư còn biến chưa điền (dạng [bien]) – sửa lại hoặc bấm lần nữa để vẫn gửi.'; return false; }
    return true;
  }
  function dropDraft() { if (CMP && CMP.draftId != null) { DRAFTS = draftList().filter(function (x) { return String(x.id) !== String(CMP.draftId); }); lsSet('drafts', DRAFTS); } }
  window.em57CmpDraft = function () {
    var d = readCmp(), list = draftList();
    var x = CMP.draftId != null ? list.find(function (y) { return String(y.id) === String(CMP.draftId); }) : null;
    if (!x) { x = { id: Date.now() }; list.unshift(x); }
    Object.assign(x, { to: d.to, subject: d.subject, body: d.body, at: new Date().toISOString(), ref: d.ref, template: d.template });
    lsSet('drafts', list.slice(0, 100)); G.closeModal(); notice('Đã lưu nháp'); M.folder = 'drafts'; render();
  };
  window.em57EditDraft = function (id) { var x = draftList().find(function (y) { return String(y.id) === String(id); }); if (!x) return; compose({ to: x.to, subject: x.subject, body: x.body, ref: x.ref, draftId: x.id, template: x.template }); };
  window.em57CmpMailto = function () {
    var d = readCmp(); if (!valid(d)) return;
    var url = 'mailto:' + L().emails(d.to).join(',') + '?' + [d.cc ? 'cc=' + encodeURIComponent(L().emails(d.cc).join(',')) : '', 'subject=' + encodeURIComponent(d.subject), 'body=' + encodeURIComponent(d.body)].filter(Boolean).join('&');
    var done = function (noted) { dropDraft(); G.closeModal(); notice('Đã mở ứng dụng mail' + (noted ? ' · đã ghi nhật ký vào bản ghi CRM' : ' · đã lưu nhật ký email CRM')); M.folder = 'log'; render(); };
    try { var a = document.createElement('a'); a.href = url; a.rel = 'noopener'; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {}
    if (server) { G.api('/api/mail57/log', { method: 'POST', body: { to: d.to, cc: d.cc, subject: d.subject, body: d.body, ref: d.ref, template: d.template } }).then(function (r) { if (!r.ok) { notice((r.data && r.data.error) || 'Không lưu được nhật ký'); return; } load(false); done(r.data.log && r.data.log.noted); }); return; }
    localLog().unshift({ id: 'log-' + Date.now(), from: 'sales@goku.vn', fromName: me(), via: 'mailto', to: L().emails(d.to), cc: L().emails(d.cc), subject: d.subject, summary: d.body.slice(0, 300), body: d.body, at: Date.now(), ref: d.ref });
    lsSet('log', localLog().slice(0, 200));
    var noted = false;
    if (d.ref && (d.ref.type === 'deal' || d.ref.type === 'lead')) { var r = recOf(d.ref.type, d.ref.id); if (r) { var f = d.ref.type === 'deal' ? 'notes' : 'note'; r[f] = arr(r[f]); r[f].unshift({ text: '✉ Email "' + d.subject.slice(0, 120) + '" → ' + L().emails(d.to).join(', ') + ' (mở bằng ứng dụng mail)', date: new Date().toLocaleDateString('vi-VN'), by: me(), kind: 'email' }); noted = true; save(); } }
    done(noted);
  };
  window.em57CmpSend = function () {
    var d = readCmp(); if (!valid(d)) return;
    var btn = document.querySelector('.em57-cmp .g32-actions .btn'); if (btn) { btn.disabled = true; btn.textContent = 'Đang gửi…'; }
    G.api('/api/mail57/send', { method: 'POST', body: d }).then(function (r) {
      if (!r.ok) { if (btn) { btn.disabled = false; btn.textContent = 'Gửi qua Zoho Mail'; } document.getElementById('em57c_err').textContent = (r.data && r.data.error) || 'Không gửi được'; return; }
      dropDraft(); G.closeModal(); notice('Đã gửi thư qua Zoho Mail' + (r.data.log && r.data.log.noted ? ' · đã ghi vào bản ghi CRM' : '')); M.folder = 'sent'; load(true);
    });
  };

  // ---------------- gắn vào trang & đổi tên menu ----------------
  G.mail57 = { page: function () { try { return pageHtml(); } catch (e) { console.error('[mail57]', e); return '<div class="card">Không dựng được trang Email: ' + E(e.message) + '</div>'; } }, compose: compose, state: M };
  // gửi thư theo mẫu từ nơi khác (vd nút trong hồ sơ khách hàng): GOKU.mail57.compose({ ref: { type: 'deal', id }, template: 'quote' })
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    var content = document.querySelector('main .content');
    if (content) content.classList.toggle('em57-lark-on', !!(M.cfg && M.cfg.larkVisible));
    // thẻ "LARK MAIL" cũ (v32/integrations.js) chỉ hiện khi Admin bật nhà cung cấp Lark trong Cài đặt kết nối
    var lk = document.getElementById('g32-larkmail'); if (lk) lk.style.display = M.cfg && M.cfg.larkVisible ? '' : 'none';
    // Trung tâm quản trị / Cấu hình: tên cũ "Email Lark" → "Email"
    if (content && (page === 'adminCenter' || page === 'settings')) {
      var w = document.createTreeWalker(content, NodeFilter.SHOW_TEXT, null), n, hits = [];
      while ((n = w.nextNode())) if (n.nodeValue.indexOf('Email Lark') >= 0) hits.push(n);
      hits.forEach(function (t) { t.nodeValue = t.nodeValue.replace(/Lịch công ty & Email Lark/g, 'Lịch công ty & Email').replace(/Email Lark/g, 'Email'); });
    }
  });
})();
