/* Goku CRM V4.7 · Zalo OA – hộp thư chat 3 cột (danh sách · khung chat · thông tin khách)
   - Bản máy chủ: tin nhắn lấy từ bảng SQL qua /api/zalo/* (phân trang), gửi tin tư vấn THẬT qua OA,
     trạng thái đang gửi / đã gửi / đã xem / lỗi + lý do, tên nhân viên gửi.
   - Bản demo (không có máy chủ): mô phỏng trong trình duyệt, ghi rõ "Mô phỏng".
   - Tự cập nhật 5 giây/lần khi đang mở trang, không vẽ lại khung soạn tin (không mất chữ đang gõ). */
(function () {
  'use strict';
  var G = window.GOKU || {}, server = G.mode === 'server';
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  // chuỗi dùng trong onclick="fn('…')": thoát JS trước rồi thoát HTML
  var J = function (v) { return "'" + E(String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, ' ')) + "'"; };
  var SV = function (b, w) { return '<svg class="zx-ic" viewBox="0 0 24 24" width="' + (w || 18) + '" height="' + (w || 18) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + b + '</svg>'; };
  var IC = {
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>',
    back: '<path d="M15 18l-6-6 6-6"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><path d="M7 7h.01"/>',
    star: '<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    check2: '<path d="M18 6L7 17l-5-5"/><path d="M22 10l-7.5 7.5L13 16"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    note: '<path d="M4 4h12l4 4v12H4z"/><path d="M8 10h8M8 14h8M8 18h5"/>',
    x: '<path d="M18 6L6 18M6 6l12 12"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    pencil: '<path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
    smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    book: '<path d="M4 19.5V5a2 2 0 0 1 2-2h14v16H6.5a2.5 2.5 0 0 0 0 5H20"/>',
    mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 19v3"/>',
    video: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="M22 8l-6 4 6 4z"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8" cy="12" r="2.5"/><path d="M14 10h4M14 14h4"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    flame: '<path d="M12 22c4 0 7-3 7-7 0-4-3-6-4-9-1 2-2 3-4 3 0-2 0-4-1-6-3 3-5 7-5 12 0 4 3 7 7 7z"/>'
  };
  var ic = function (k, w) { return SV(IC[k] || '', w); };

  var DEFAULT_TAGS = ['Đang chat', 'Quan tâm', 'Chờ báo giá', 'VIP', 'Đã chốt', 'Ít tương tác', 'Spam'];
  var STATUSES = ['Chưa xử lý', 'Đang xử lý', 'Đã xử lý'];
  var SEGMENTS = ['Lead mới', 'Đang tư vấn', 'Chờ báo giá', 'VIP', 'Đã chốt', 'Chăm sóc sau bán'];
  var SEND_ROLES = ['admin', 'bod', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff'];
  var KB_ROLES = ['admin', 'bod', 'sales_director', 'sales_lead', 'mkt_lead'];
  var DAY = 86400000;

  var ui = {
    tab: 'chat', active: null, scope: 'all', counter: '', tag: '', q: '', side: 'profile', view: 'list', drawer: false,
    threads: null, me: null, connected: null, configured: null, msgs: {}, notes: {}, drafts: {}, searchIds: null,
    tpl: null, tplIdx: 0, over: {}, kover: {}, leadForm: false, sending: {}, pollBusy: false, lastThreadsJson: ''
  };
  try { var saved = JSON.parse(localStorage.getItem('goku-v47-zalo') || '{}'); if (saved.drafts) ui.drafts = saved.drafts; if (saved.active) ui.active = saved.active; } catch (e) {}
  function persist() { try { localStorage.setItem('goku-v47-zalo', JSON.stringify({ drafts: ui.drafts, active: ui.active })); } catch (e) {} }

  // ---------- Dữ liệu ----------
  var Z = function () { return (typeof state !== 'undefined' && state.v29Zalo) || { contacts: [], conversations: [], knowledge: [] }; };
  var me = function () { return server ? G.user : { id: 'demo', name: (G.me ? G.me() : 'Nhân viên'), role: (typeof state !== 'undefined' && state.v2Role) || 'admin' }; };
  var role = function () { return (me() || {}).role || 'admin'; };
  var isAdmin = function () { return role() === 'admin'; };
  // Bản máy chủ: KHÔNG sửa trực tiếp state.v29Zalo (tránh trình duyệt ghi đè cả khối bằng bản cũ).
  // Thay đổi gửi qua API; trong lúc chờ đồng bộ, hiển thị bằng lớp phủ ui.over / ui.kover.
  function convs() { return (Z().conversations || []).filter(function (c) { return c && c.id; }).map(function (c) { return server && ui.over[c.id] ? Object.assign({}, c, ui.over[c.id]) : c; }); }
  function convBy(id) { return convs().find(function (c) { return c.id === id; }); }
  function contactOf(c) { var k = c ? (Z().contacts || []).find(function (x) { return x.id === c.contactId; }) || null : null; return k && server && ui.kover[k.id] ? Object.assign({}, k, ui.kover[k.id]) : k; }
  function isTemp(k) { return !k || !String(k.name || '').trim() || /^(Khách Zalo|Khách hàng Zalo)\b/i.test(k.name) || k.nameTemp === true; }
  function nameOf(k) { return k ? (k.name || 'Khách Zalo') : 'Khách Zalo'; }
  function normDemo(m) {
    var by = m.by || 'customer';
    return { id: m.id, by: by, dir: by === 'customer' || by === 'system' ? 'in' : 'out', kind: m.kind || 'text', text: m.text || '', media: m.media || null,
      sender: m.sender || (by === 'bot' ? 'Trả lời tự động' : ''), status: m.status || (by === 'customer' ? 'received' : 'simulated'), error: m.error || '', note: m.note || '', at: m.at || 0 };
  }
  function demoSummary(c) {
    var ms = (c.messages || []).map(normDemo), last = ms[ms.length - 1];
    var lastIn = 0, lastOut = 0;
    ms.forEach(function (m) { if (m.dir === 'in' && m.kind !== 'event') lastIn = Math.max(lastIn, m.at); if (m.dir === 'out' && m.status !== 'failed') lastOut = Math.max(lastOut, m.at); });
    var read = c.readAt || 0;
    return { msgCount: ms.length, lastAt: last ? last.at : 0, lastInAt: lastIn, lastOutAt: lastOut, unread: ms.filter(function (m) { return m.dir === 'in' && m.kind !== 'event' && m.at > read; }).length,
      lastText: last ? snippet(last) : '', lastBy: last ? last.by : '', lastSender: last ? last.sender : '', lastStatus: last ? last.status : '' };
  }
  function sum(c) {
    if (!server) return demoSummary(c);
    var t = ui.threads && ui.threads[c.id];
    if (t) return t;
    return { msgCount: c.msgCount || 0, lastAt: c.lastAt || 0, lastInAt: c.lastInAt || 0, lastOutAt: c.lastOutAt || 0, unread: 0, lastText: c.lastText || '', lastBy: c.lastBy || '' };
  }
  var SNIP = { image: 'Ảnh', gif: 'GIF', sticker: 'Sticker', file: 'Tệp', link: 'Liên kết', location: 'Vị trí', audio: 'Tin nhắn thoại', video: 'Video', business_card: 'Danh thiếp', list: 'Tin dạng danh sách' };
  function snippet(m) { if (SNIP[m.kind]) return '[' + SNIP[m.kind] + ']' + (m.kind === 'file' && m.media && m.media.name ? ' ' + m.media.name : '') + (m.text ? ' ' + m.text : ''); return m.text || ''; }
  var unreplied = function (s) { return s.lastInAt > 0 && s.lastInAt > (s.lastOutAt || 0); };
  var stale = function (s) { return unreplied(s) && Date.now() - s.lastInAt > DAY; };
  function usersList() {
    var us = (G.users || []).filter(function (u) { return u.active !== false && SEND_ROLES.indexOf(u.role) >= 0; });
    if (!us.length) us = (G.salesNames ? G.salesNames() : ((typeof state !== 'undefined' && state.sales) || []).filter(function (s) { return s !== 'Tất cả Sales'; })).map(function (n) { return { name: n, role: 'sales' }; });
    return us;
  }
  var salesRole = function (name) { var u = (G.users || []).find(function (x) { return x.name === name; }); return u ? /^sales/.test(u.role) : !!name && name !== 'Chưa phân công' && usersList().some(function (x) { return x.name === name && /^sales/.test(x.role); }); };
  var assigned = function (c) { return c.assigned && c.assigned !== 'Chưa phân công' ? c.assigned : ''; };
  var level = function () { return (ui.me && ui.me.level) || (G.scope && G.scope.levels && G.scope.levels.zalo) || (isAdmin() ? 'all' : 'own'); };
  var canSend = function () { return server ? !!(ui.me ? ui.me.canSend : SEND_ROLES.indexOf(role()) >= 0) : true; };
  var canAssignOthers = function () { return !server || isAdmin() || level() === 'team' || level() === 'all'; };
  function tagsOf(c) { return Array.isArray(c.tags) ? c.tags : []; }
  function allTags() { var s = {}; DEFAULT_TAGS.forEach(function (t) { s[t] = 0; }); convs().forEach(function (c) { tagsOf(c).forEach(function (t) { s[t] = (s[t] || 0) + 1; }); }); return Object.keys(s); }
  function templates() { return (Z().knowledge || []).filter(function (k) { return k && k.approved && k.answer; }); }

  // ---------- Định dạng ----------
  function hhmm(t) { return new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }); }
  function shortTime(t) {
    if (!t) return '';
    var d = new Date(t), n = new Date();
    if (d.toDateString() === n.toDateString()) return hhmm(t);
    var y = new Date(n.getTime() - DAY); if (d.toDateString() === y.toDateString()) return 'Hôm qua';
    return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }) + (d.getFullYear() !== n.getFullYear() ? '/' + String(d.getFullYear()).slice(2) : '');
  }
  function dayLabel(t) {
    var d = new Date(t), n = new Date();
    if (d.toDateString() === n.toDateString()) return 'Hôm nay';
    if (d.toDateString() === new Date(n.getTime() - DAY).toDateString()) return 'Hôm qua';
    return d.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function ago(t) { var m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? m + ' phút' : m < 1440 ? Math.floor(m / 60) + ' giờ' : Math.floor(m / 1440) + ' ngày'; }
  var COLORS = ['#2f6fe0', '#0f8a6c', '#b45309', '#7c3aed', '#be185d', '#0e7490', '#4d7c0f', '#c2410c'];
  function initials(n) { var p = String(n || '?').split(/\s[–—-]\s/)[0].replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/); return ((p.length > 1 ? p[p.length - 2][0] : '') + (p[p.length - 1] || '?')[0]).toUpperCase(); }
  function safeUrl(u) { u = String(u || ''); return /^https?:\/\//i.test(u) ? u : ''; }
  function avatar(k, size) {
    var n = nameOf(k), h = 0; for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
    var s = size || 40, url = safeUrl(k && k.avatar);
    return '<span class="zx-av" style="width:' + s + 'px;height:' + s + 'px;font-size:' + Math.round(s * .38) + 'px;background:' + COLORS[h % COLORS.length] + '">' + (url ? '<img src="' + E(url) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '<b>' + E(initials(n)) + '</b></span>';
  }
  function statusTag(c, s) {
    if (stale(s)) return '<span class="zx-chip red">' + ic('clock', 12) + ' Đình trệ ' + ago(s.lastInAt) + '</span>';
    if (unreplied(s)) return '<span class="zx-chip amber">Chờ trả lời</span>';
    var t = tagsOf(c)[0]; if (t) return '<span class="zx-chip">' + E(t) + '</span>';
    return c.status === 'Đã xử lý' ? '<span class="zx-chip green">Đã xử lý</span>' : '';
  }

  // ---------- Bộ lọc ----------
  function filtered() {
    var meName = (me() || {}).name, q = ui.q.trim().toLocaleLowerCase('vi'), qd = q.replace(/\D/g, '');
    var ids = ui.searchIds ? new Set(ui.searchIds) : null;
    return convs().filter(function (c) {
      var k = contactOf(c), s = sum(c);
      if (ui.scope === 'mine' && c.assigned !== meName) return false;
      if (ui.scope === 'unassigned' && assigned(c)) return false;
      if (ui.scope === 'priority' && !c.priority) return false;
      if (ui.counter === 'unread' && !(s.unread > 0)) return false;
      if (ui.counter === 'unreplied' && !unreplied(s)) return false;
      if (ui.counter === 'stale' && !stale(s)) return false;
      if (ui.counter === 'sales' && !salesRole(c.assigned)) return false;
      if (ui.tag && tagsOf(c).indexOf(ui.tag) < 0) return false;
      if (q) {
        var hay = (nameOf(k) + ' ' + (k && k.company || '') + ' ' + (k && k.zaloName || '') + ' ' + (s.lastText || '') + ' ' + (server ? '' : (c.messages || []).map(function (m) { return m.text; }).join(' '))).toLocaleLowerCase('vi');
        var phone = String(k && k.phone || '').replace(/\D/g, '');
        if (hay.indexOf(q) < 0 && !(qd.length >= 3 && phone.indexOf(qd) >= 0) && !(ids && ids.has(c.id))) return false;
      }
      return true;
    }).sort(function (a, b) { return (b.priority ? 1 : 0) - (a.priority ? 1 : 0) || (sum(b).lastAt || b.createdAt || 0) - (sum(a).lastAt || a.createdAt || 0); });
  }
  function counts() {
    var o = { unread: 0, unreplied: 0, stale: 0, sales: 0 };
    convs().forEach(function (c) { var s = sum(c); if (s.unread > 0) o.unread++; if (unreplied(s)) o.unreplied++; if (stale(s)) o.stale++; if (salesRole(c.assigned)) o.sales++; });
    return o;
  }

  // ---------- Giao diện: cột 1 ----------
  function listHtml() {
    var cs = filtered(), active = ui.active;
    return cs.map(function (c) {
      var k = contactOf(c), s = sum(c), un = s.unread > 0;
      var who = s.lastBy === 'agent' || s.lastBy === 'bot' ? (s.lastBy === 'bot' ? 'Tự động: ' : 'Bạn: ') : '';
      return '<button class="zx-row' + (c.id === active ? ' on' : '') + (un ? ' unread' : '') + '" onclick="zx.open(' + J(c.id) + ')">' + avatar(k, 44) +
        '<span class="zx-rowmain"><span class="zx-rowtop"><b>' + E(nameOf(k)) + '</b><small>' + E(shortTime(s.lastAt || c.createdAt)) + '</small></span>' +
        '<span class="zx-rowmsg">' + E(who + (s.lastText || 'Chưa có tin nhắn')) + '</span>' +
        '<span class="zx-rowtags">' + statusTag(c, s) + (c.priority ? '<span class="zx-star on" title="Ưu tiên">' + ic('star', 13) + '</span>' : '') + (assigned(c) ? '<span class="zx-own">' + ic('user', 12) + E(assigned(c)) + '</span>' : '<span class="zx-own muted">Chưa giao</span>') + '</span></span>' +
        (un ? '<span class="zx-unread">' + (s.unread > 99 ? '99+' : s.unread) + '</span>' : '') + '</button>';
    }).join('') || '<div class="zx-empty">' + ic('chat', 28) + '<p>Không có hội thoại phù hợp.</p>' + (ui.q || ui.tag || ui.counter || ui.scope !== 'all' ? '<button class="ghost" onclick="zx.clear()">Xoá bộ lọc</button>' : '') + '</div>';
  }
  function countersHtml() {
    var n = counts();
    return [['unread', 'Chưa đọc'], ['unreplied', 'Chưa trả lời'], ['stale', 'Đình trệ'], ['sales', 'Đã giao Sales']].map(function (x) {
      return '<button class="zx-count' + (ui.counter === x[0] ? ' on' : '') + (x[0] === 'stale' && n.stale ? ' warn' : '') + '" onclick="zx.counter(' + J(x[0]) + ')" title="' + (x[0] === 'stale' ? 'Khách nhắn hơn 24 giờ chưa được trả lời' : x[1]) + '"><small>' + x[1] + '</small><b>' + n[x[0]] + '</b></button>';
    }).join('');
  }
  function col1() {
    var tags = allTags();
    return '<aside class="zx-col1"><div class="zx-search">' + ic('search', 16) + '<input id="zx-q" placeholder="Tìm theo tên, SĐT, nội dung…" value="' + E(ui.q) + '" oninput="zx.search(this.value)" autocomplete="off"></div>' +
      '<div class="zx-tagchips">' + tags.map(function (t) { return '<button class="' + (ui.tag === t ? 'on' : '') + '" onclick="zx.tag(' + J(t) + ')">' + ic('tag', 12) + E(t) + '</button>'; }).join('') + '</div>' +
      '<div class="zx-counts" id="zx-counts">' + countersHtml() + '</div>' +
      '<div class="zx-scope">' + [['all', 'Tất cả'], ['mine', 'Của tôi'], ['unassigned', 'Chưa giao'], ['priority', 'Ưu tiên']].map(function (x) { return '<button class="' + (ui.scope === x[0] ? 'on' : '') + '" onclick="zx.scope(' + J(x[0]) + ')">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="zx-listhead"><span id="zx-listcount">' + filtered().length + ' hội thoại</span><span>Mới nhất trước</span></div>' +
      '<div class="zx-list" id="zx-list">' + listHtml() + '</div></aside>';
  }

  // ---------- Cột 2: khung chat ----------
  function headHtml(c, k) {
    var us = usersList(), meName = (me() || {}).name;
    var opts = ['Chưa phân công'].concat(us.map(function (u) { return u.name; }));
    if (c.assigned && opts.indexOf(c.assigned) < 0) opts.push(c.assigned);
    var lock = !canAssignOthers();
    return '<button class="zx-iconbtn zx-back" onclick="zx.back()" aria-label="Quay lại danh sách">' + ic('back', 20) + '</button>' + avatar(k, 40) +
      '<div class="zx-headmain"><div class="zx-headname"><b>' + E(nameOf(k)) + '</b>' + (k && k.followed === false ? '<span class="zx-chip red">Đã bỏ quan tâm OA</span>' : '') + tagsOf(c).map(function (t) { return '<span class="zx-chip">' + E(t) + '</span>'; }).join('') + '</div>' +
      '<div class="zx-headmeta"><label title="Người phụ trách">' + ic('user', 14) + '<select aria-label="Người phụ trách" onchange="zx.assign(this.value)">' + opts.map(function (n) { var dis = lock && n !== meName && n !== c.assigned && n !== 'Chưa phân công'; return '<option' + (n === (c.assigned || 'Chưa phân công') ? ' selected' : '') + (dis ? ' disabled' : '') + '>' + E(n) + '</option>'; }).join('') + '</select></label>' +
      '<label title="Trạng thái hội thoại"><span class="zx-dot s' + STATUSES.indexOf(c.status || 'Chưa xử lý') + '"></span><select aria-label="Trạng thái hội thoại" onchange="zx.status(this.value)">' + STATUSES.map(function (s) { return '<option' + (s === (c.status || 'Chưa xử lý') ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></label></div></div>' +
      '<div class="zx-headact"><button class="zx-iconbtn' + (c.priority ? ' on' : '') + '" onclick="zx.prio()" title="' + (c.priority ? 'Bỏ ưu tiên' : 'Đánh dấu ưu tiên') + '">' + ic('star', 18) + '</button>' +
      '<button class="zx-iconbtn zx-infobtn" onclick="zx.info(true)" title="Thông tin khách">' + ic('info', 18) + '</button></div>';
  }
  function statusIcon(m) {
    if (m.dir !== 'out') return '';
    var map = { sending: ['clock', 'Đang gửi…', 'sending'], sent: ['check', 'Đã gửi', 'sent'], received: ['check2', 'Đã nhận', 'sent'], seen: ['check2', 'Đã xem', 'seen'], failed: ['alert', 'Lỗi', 'failed'], simulated: ['clock', 'Mô phỏng · chưa gửi Zalo', 'sim'], local: ['clock', 'Lưu nội bộ · chưa gửi Zalo', 'sim'] };
    var x = map[m.status] || map.sent;
    return '<span class="zx-st ' + x[2] + '">' + ic(x[0], 13) + x[1] + '</span>';
  }
  function mediaHtml(m) {
    var md = m.media || {}, url = safeUrl(md.url);
    if (m.kind === 'image' || m.kind === 'gif') return url ? '<a class="zx-img" href="' + E(url) + '" target="_blank" rel="noopener noreferrer"><img src="' + E(safeUrl(md.thumb) || url) + '" alt="Ảnh khách gửi" loading="lazy" referrerpolicy="no-referrer"></a>' : '<span class="zx-att">' + ic('image') + 'Ảnh (không còn đường dẫn)</span>';
    if (m.kind === 'sticker') return url ? '<img class="zx-sticker" src="' + E(url) + '" alt="Sticker" loading="lazy" referrerpolicy="no-referrer">' : '<span class="zx-att">' + ic('smile') + 'Sticker</span>';
    if (m.kind === 'file') return '<a class="zx-att" ' + (url ? 'href="' + E(url) + '" target="_blank" rel="noopener noreferrer"' : '') + '>' + ic('file', 22) + '<span><b>' + E(md.name || 'Tệp đính kèm') + '</b><small>' + (md.size ? Math.max(1, Math.round(md.size / 1024)) + ' KB' : 'Tệp') + (url ? ' · Mở tệp' : '') + '</small></span></a>';
    if (m.kind === 'link') return '<a class="zx-att" ' + (url ? 'href="' + E(url) + '" target="_blank" rel="noopener noreferrer"' : '') + '>' + ic('link', 22) + '<span><b>' + E(md.title || url || 'Liên kết') + '</b><small>' + E(url ? url.replace(/^https?:\/\//, '').slice(0, 60) : 'Liên kết không an toàn đã bị ẩn') + '</small></span></a>';
    if (m.kind === 'location') return md.lat !== undefined ? '<a class="zx-att" href="https://www.google.com/maps?q=' + encodeURIComponent(md.lat + ',' + md.lng) + '" target="_blank" rel="noopener noreferrer">' + ic('pin', 22) + '<span><b>Vị trí khách chia sẻ</b><small>' + E(Number(md.lat).toFixed(5) + ', ' + Number(md.lng).toFixed(5)) + ' · Mở bản đồ</small></span></a>' : '<span class="zx-att">' + ic('pin') + 'Vị trí</span>';
    if (m.kind === 'audio') return '<a class="zx-att" ' + (url ? 'href="' + E(url) + '" target="_blank" rel="noopener noreferrer"' : '') + '>' + ic('mic', 22) + '<span><b>Tin nhắn thoại</b><small>' + (url ? 'Bấm để nghe' : '') + '</small></span></a>';
    if (m.kind === 'video') return '<a class="zx-att" ' + (url ? 'href="' + E(url) + '" target="_blank" rel="noopener noreferrer"' : '') + '>' + ic('video', 22) + '<span><b>' + E(md.title || 'Video') + '</b><small>' + (url ? 'Bấm để xem' : '') + '</small></span></a>';
    if (m.kind === 'business_card') return '<span class="zx-att">' + ic('card', 22) + '<span><b>Danh thiếp</b><small>' + E(md.title || '') + '</small></span></span>';
    if (m.kind === 'list') return '<span class="zx-att">' + ic('note', 22) + '<span><b>' + E(md.title || 'Tin dạng danh sách') + '</b></span></span>';
    return '';
  }
  function linkify(t) { return E(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>').replace(/\n/g, '<br>'); }
  function senderLabel(m, k) {
    if (m.dir === 'in') return nameOf(k);
    if (m.by === 'bot') return 'Tự động';
    return m.sender || 'Nhân viên';
  }
  function msgsHtml(c, k) {
    var st = ui.msgs[c.id], list = server ? (st ? st.list : null) : (c.messages || []).map(normDemo);
    if (!list) return '<div class="zx-loading">Đang tải tin nhắn…</div>';
    var out = [], lastDay = '';
    if (server && st && st.more) out.push('<div class="zx-more"><button class="ghost" onclick="zx.more()">' + (st.loadingMore ? 'Đang tải…' : 'Xem tin cũ hơn') + '</button></div>');
    if (!list.length) out.push('<div class="zx-empty">' + ic('chat', 28) + '<p>Chưa có tin nhắn.</p></div>');
    list.forEach(function (m) {
      var d = new Date(m.at).toDateString();
      if (d !== lastDay) { out.push('<div class="zx-day"><span>' + E(dayLabel(m.at)) + '</span></div>'); lastDay = d; }
      if (m.kind === 'event') { out.push('<div class="zx-event">' + E(m.text) + ' · ' + hhmm(m.at) + '</div>'); return; }
      var out1 = m.dir === 'out', who = senderLabel(m, k), media = mediaHtml(m), sticker = m.kind === 'sticker';
      var tagCls = !out1 ? 'cus' : m.by === 'bot' ? 'bot' : m.sender === 'Zalo OA Manager' ? 'oa' : 'staff';
      out.push('<div class="zx-msg ' + (out1 ? 'out' : 'in') + (m.status === 'failed' ? ' failed' : '') + '" data-id="' + E(m.id) + '">' + (out1 ? '' : avatar(k, 30)) +
        '<div class="zx-bubblewrap"><span class="zx-who ' + tagCls + '">' + (out1 && tagCls === 'staff' ? ic('user', 11) : out1 && tagCls === 'bot' ? ic('bolt', 11) : '') + E(who) + '</span>' +
        '<div class="zx-bubble' + (sticker ? ' bare' : '') + '">' + media + (m.text ? '<div class="zx-text">' + linkify(m.text) + '</div>' : '') +
        '<div class="zx-meta"><span>' + hhmm(m.at) + '</span>' + statusIcon(m) + '</div></div>' +
        (m.status === 'failed' ? '<div class="zx-err">' + ic('alert', 13) + '<span>' + E(m.error || 'Gửi thất bại') + '</span>' + (server && canSend() ? '<button onclick="zx.retry(' + J(m.id) + ')">Gửi lại</button>' : '') + '</div>' : '') +
        '</div></div>');
    });
    return out.join('');
  }
  function composerHtml(c, k) {
    var real = !!(k && k.zaloUserId);
    var blocked = server && (!canSend() || !real);
    var why = !server ? '<div class="zx-banner demo">' + ic('info', 14) + 'Bản demo: tin nhắn chỉ mô phỏng trong trình duyệt, không gửi tới Zalo.</div>' :
      !real ? '<div class="zx-banner">' + ic('info', 14) + 'Hội thoại mẫu – không có khách Zalo thật nên không gửi được.</div>' :
      !canSend() ? '<div class="zx-banner">' + ic('info', 14) + 'Tài khoản chỉ được xem hội thoại, không có quyền gửi tin.</div>' :
      ui.connected === false ? '<div class="zx-banner warn">' + ic('alert', 14) + 'Zalo OA chưa kết nối – tin gửi sẽ báo lỗi. Admin vào tab Kết nối OA để cấp quyền.</div>' : '';
    var tags = allTags();
    return why + '<div class="zx-quicktags">' + ic('tag', 14) + tags.slice(0, 8).map(function (t) { var on = tagsOf(c).indexOf(t) >= 0; return '<button class="' + (on ? 'on' : '') + '" onclick="zx.tagToggle(' + J(t) + ')">' + E(t) + '</button>'; }).join('') + '<button class="add" onclick="zx.tagNew()">' + ic('plus', 12) + 'Thêm tag</button></div>' +
      '<div class="zx-compose"><div class="zx-tpl" id="zx-tpl" hidden></div>' +
      '<button class="zx-iconbtn" onclick="zx.tplOpen()" title="Mẫu trả lời nhanh (gõ /)"' + (blocked ? ' disabled' : '') + '>' + ic('bolt', 18) + '</button>' +
      '<textarea id="zx-input" rows="1" placeholder="' + (blocked ? 'Không gửi được tin trong hội thoại này' : 'Nhập tin nhắn… (gõ / để chọn mẫu)') + '" maxlength="2000"' + (blocked ? ' disabled' : '') + ' oninput="zx.typing(this)" onkeydown="zx.key(event)"></textarea>' +
      '<button class="zx-send" onclick="zx.send()" aria-label="Gửi"' + (blocked ? ' disabled' : '') + '>' + ic('send', 18) + '</button></div>';
  }
  function col2() {
    var c = convBy(ui.active), k = contactOf(c);
    if (!c) return '<section class="zx-col2 zx-none"><div class="zx-empty big">' + ic('chat', 40) + '<p>Chọn một hội thoại để bắt đầu trả lời khách.</p></div></section>';
    return '<section class="zx-col2"><header class="zx-head" id="zx-head">' + headHtml(c, k) + '</header>' +
      '<div class="zx-msgs" id="zx-msgs">' + msgsHtml(c, k) + '</div>' +
      '<footer class="zx-foot" id="zx-foot">' + composerHtml(c, k) + '</footer></section>';
  }

  // ---------- Cột 3: thông tin khách ----------
  var arr = function (k) { return (typeof state !== 'undefined' && Array.isArray(state[k])) ? state[k] : []; };
  var digits = function (s) { return String(s || '').replace(/\D/g, '').replace(/^84/, '0'); };
  function crmLinks(k) {
    var lead = k && k.leadId ? arr('leads').find(function (l) { return String(l.id) === String(k.leadId); }) : null;
    var ph = digits(k && k.phone);
    var leads = arr('leads').filter(function (l) { return l !== lead && (String(l.zaloContactId || '') === String(k && k.id) || (ph.length >= 8 && digits(l.phone) === ph)); });
    var cust = k && k.customerId ? arr('customers').find(function (x) { return String(x.id) === String(k.customerId); }) : null;
    var person = k && k.crmContactId ? arr('contacts').find(function (x) { return String(x.id) === String(k.crmContactId); }) : null;
    var deals = arr('deals').filter(function (d) { return (lead && String(d.leadId) === String(lead.id)) || (cust && (String(d.customerId) === String(cust.id) || (d.customer && d.customer === cust.name))); });
    return { lead: lead, leads: leads, cust: cust, person: person, deals: deals };
  }
  function score(c, k, s) {
    var p = Math.min(40, (s.msgCount || 0) * 3);
    if (s.lastInAt && Date.now() - s.lastInAt < DAY) p += 25; else if (s.lastInAt && Date.now() - s.lastInAt < 7 * DAY) p += 12;
    if (k && k.phone) p += 15; if (k && k.leadId) p += 10; if (k && k.followed !== false) p += 10;
    p = Math.min(100, p);
    return { p: p, label: p >= 70 ? 'Nóng' : p >= 40 ? 'Ấm' : 'Lạnh', cls: p >= 70 ? 'hot' : p >= 40 ? 'warm' : 'cold' };
  }
  function infoHtml() {
    var c = convBy(ui.active), k = contactOf(c);
    if (!c) return '';
    var s = sum(c), sc = score(c, k, s), L = crmLinks(k);
    var head = '<div class="zx-infohead"><b>Thông tin hội thoại</b><button class="zx-iconbtn zx-closeinfo" onclick="zx.info(false)" aria-label="Đóng">' + ic('x', 18) + '</button></div>' +
      '<div class="zx-profile">' + avatar(k, 76) + '<h3>' + E(nameOf(k)) + (isTemp(k) ? ' <span class="zx-chip amber">Tên tạm</span>' : '') + '</h3>' +
      (k && k.zaloUserId ? '<button class="zx-uid" onclick="zx.copy(' + J(k.zaloUserId) + ')" title="Sao chép Zalo UID">UID ' + E(k.zaloUserId) + ' ' + ic('copy', 12) + '</button>' : '<span class="zx-uid">Hội thoại mẫu</span>') +
      '<div class="zx-kpis"><div class="' + sc.cls + '">' + ic('flame', 16) + '<b>' + sc.p + '</b><small>Tương tác · ' + sc.label + '</small></div><div>' + ic('chat', 16) + '<b>' + (s.msgCount || 0) + '</b><small>Tin nhắn</small></div><div>' + ic('briefcase', 16) + '<b>' + (L.lead ? 1 : 0) + '/' + L.deals.length + '</b><small>Lead / Cơ hội</small></div></div>' +
      '<div class="zx-crmbtns">' + (L.lead ? '<button class="ghost" onclick="zx.openLead(' + J(L.lead.id) + ')">' + ic('briefcase', 14) + 'Mở Lead</button>' : '<button class="btn" onclick="zx.leadForm()">' + ic('plus', 14) + 'Tạo Lead</button>') +
      '<button class="ghost" onclick="zx.side(\'crm\')">' + ic('users', 14) + (L.cust ? 'Đã liên kết KH' : 'Liên kết KH / NLH') + '</button></div></div>';
    var tabs = '<div class="zx-sidetabs">' + [['profile', 'Hồ sơ', 'user'], ['crm', 'CRM', 'briefcase'], ['notes', 'Ghi chú', 'note']].map(function (t) { return '<button class="' + (ui.side === t[0] ? 'on' : '') + '" onclick="zx.side(' + J(t[0]) + ')">' + ic(t[2], 15) + t[1] + '</button>'; }).join('') + '</div>';
    var body = '';
    if (ui.leadForm && !L.lead) body = leadFormHtml(c, k);
    else if (ui.side === 'profile') {
      var row = function (lab, val, act) { return '<div class="zx-kv"><span>' + lab + '</span><b>' + val + '</b>' + (act || '') + '</div>'; };
      body = row(ic('user', 14) + 'Tên Zalo', E(k && k.zaloName || (isTemp(k) ? 'Chưa lấy được' : nameOf(k))), '<button class="zx-mini" onclick="zx.editName()" title="Sửa tên hiển thị trong CRM">' + ic('pencil', 13) + '</button>') +
        row(ic('phone', 14) + 'SĐT', k && k.phone ? '<a href="tel:' + E(k.phone) + '">' + E(k.phone) + '</a>' : '<i>Chưa có</i>', '<button class="zx-mini" onclick="zx.editPhone()" title="Sửa SĐT">' + ic('pencil', 13) + '</button>') +
        row(ic('briefcase', 14) + 'Công ty', E(k && k.company || '—'), '<button class="zx-mini" onclick="zx.editCompany()" title="Sửa công ty">' + ic('pencil', 13) + '</button>') +
        row(ic('tag', 14) + 'Quan tâm OA', k && k.followed === false ? 'Đã bỏ quan tâm' : k && k.followed ? 'Đang quan tâm' : 'Không rõ') +
        row(ic('users', 14) + 'Phụ trách', E(assigned(c) || 'Chưa giao')) +
        row(ic('clock', 14) + 'Tin cuối của khách', s.lastInAt ? E(shortTime(s.lastInAt) + ' · ' + ago(s.lastInAt) + ' trước') : '—') +
        (k && k.profileError ? '<div class="zx-warnbox">' + ic('alert', 14) + '<span><b>Chưa lấy được tên từ Zalo:</b> ' + E(k.profileError) + '</span></div>' : '') +
        (server && k && k.zaloUserId ? '<button class="ghost zx-wide" onclick="zx.refreshName()">' + ic('refresh', 14) + 'Lấy lại tên & ảnh từ Zalo</button>' : '');
    } else if (ui.side === 'crm') body = crmHtml(c, k, L);
    else body = notesHtml(c);
    return head + tabs + '<div class="zx-sidebody" id="zx-sidebody">' + body + '</div>';
  }
  function leadFormHtml(c, k) {
    var sv = (typeof state !== 'undefined' && state.services18) || ['Chụp ảnh', 'Quay phim', 'Tour 360', '3D', 'UE', 'Website', 'Timelapse', 'Flycam'];
    var sales = usersList().filter(function (u) { return /^sales/.test(u.role); }).map(function (u) { return u.name; });
    var def = salesRole(c.assigned) ? c.assigned : (/^sales/.test(role()) ? me().name : '');
    if (def && sales.indexOf(def) < 0) sales.unshift(def);
    return '<div class="zx-form"><h4>Tạo Lead từ hội thoại Zalo</h4>' +
      '<label>Tên Lead / Công ty<input class="field" id="zxl_name" value="' + E((k && k.company) || nameOf(k)) + '"></label>' +
      '<label>Người liên hệ<input class="field" id="zxl_person" value="' + E(nameOf(k)) + '"></label>' +
      '<label>SĐT<input class="field" id="zxl_phone" value="' + E(k && k.phone || '') + '"></label>' +
      '<label>Dịch vụ quan tâm<select class="field" id="zxl_service">' + sv.map(function (x) { return '<option>' + E(x) + '</option>'; }).join('') + '</select></label>' +
      '<label>Sales phụ trách<select class="field" id="zxl_sales"><option value="">— Chờ Sales nhận —</option>' + sales.map(function (n) { return '<option' + (n === def ? ' selected' : '') + '>' + E(n) + '</option>'; }).join('') + '</select></label>' +
      '<div class="zx-formact"><button class="ghost" onclick="zx.leadForm(false)">Huỷ</button><button class="btn" onclick="zx.createLead()">Tạo Lead</button></div><p class="legend">Nguồn: Zalo OA · tin nhắn gần nhất của khách được ghi vào ghi chú Lead.</p></div>';
  }
  function crmHtml(c, k, L) {
    var custs = arr('customers'), ph = digits(k && k.phone);
    var suggest = !L.person && ph.length >= 8 ? arr('contacts').filter(function (x) { return digits(x.phone) === ph; }) : [];
    var people = arr('contacts').filter(function (x) { return !L.cust || String(x.customerId) === String(L.cust.id) || x.company === L.cust.name; });
    var o = '<div class="zx-crmsec"><h4>' + ic('briefcase', 14) + 'Lead</h4>' + (L.lead ? '<div class="zx-crmcard" onclick="zx.openLead(' + J(L.lead.id) + ')"><b>' + E(L.lead.name) + '</b><small>' + E(L.lead.status || '') + ' · ' + E(L.lead.sales || 'Chờ Sales nhận') + ' · ' + E(L.lead.source || '') + '</small></div><button class="zx-link" onclick="zx.unlink(\'leadId\')">Bỏ liên kết</button>' : '<p class="legend">Chưa có Lead.</p><button class="btn" onclick="zx.leadForm()">' + ic('plus', 14) + 'Tạo Lead nguồn Zalo OA</button>') +
      (L.leads.length ? '<p class="legend">Lead khác cùng SĐT / khách:</p>' + L.leads.slice(0, 4).map(function (l) { return '<div class="zx-crmcard" onclick="zx.linkLead(' + J(l.id) + ')"><b>' + E(l.name) + '</b><small>' + E(l.status || '') + ' · ' + E(l.sales || '') + ' · bấm để liên kết</small></div>'; }).join('') : '') + '</div>';
    o += '<div class="zx-crmsec"><h4>' + ic('users', 14) + 'Khách hàng</h4><select class="field" onchange="zx.link(\'customerId\',this.value)"><option value="">— Chưa liên kết —</option>' + custs.map(function (x) { return '<option value="' + E(x.id) + '"' + (L.cust && String(L.cust.id) === String(x.id) ? ' selected' : '') + '>' + E(x.name) + '</option>'; }).join('') + '</select>' +
      '<h4 style="margin-top:12px">' + ic('user', 14) + 'Người liên hệ</h4><select class="field" onchange="zx.link(\'crmContactId\',this.value)"><option value="">— Chưa liên kết —</option>' + people.map(function (x) { return '<option value="' + E(x.id) + '"' + (L.person && String(L.person.id) === String(x.id) ? ' selected' : '') + '>' + E(x.name + (x.company ? ' · ' + x.company : '')) + '</option>'; }).join('') + '</select>' +
      (suggest.length ? '<p class="legend">Gợi ý cùng SĐT: ' + suggest.slice(0, 3).map(function (x) { return '<button class="zx-link" onclick="zx.link(\'crmContactId\',' + J(x.id) + ')">' + E(x.name) + '</button>'; }).join(', ') + '</p>' : '') + '</div>';
    o += '<div class="zx-crmsec"><h4>' + ic('flame', 14) + 'Cơ hội liên quan</h4>' + (L.deals.length ? L.deals.slice(0, 6).map(function (d) { return '<div class="zx-crmcard"><b>' + E(d.name) + '</b><small>' + E(d.status || '') + ' · ' + E(d.sales || '') + (d.price ? ' · ' + Number(d.price).toLocaleString('vi-VN') + 'đ' : '') + '</small></div>'; }).join('') : '<p class="legend">Chưa có cơ hội liên quan.</p>') + '</div>';
    return o;
  }
  function notesHtml(c) {
    var list = server ? ui.notes[c.id] : (c.notesLocal || []);
    if (server && !list) { loadNotes(c.id); list = null; }
    var meId = String((me() || {}).id);
    return '<div class="zx-noteform"><textarea id="zx-note" rows="2" placeholder="Ghi chú nội bộ – khách KHÔNG nhìn thấy"></textarea><button class="btn" onclick="zx.addNote()">' + ic('plus', 14) + 'Lưu</button></div>' +
      (list === null ? '<div class="zx-loading">Đang tải ghi chú…</div>' : list.length ? '<ol class="zx-timeline">' + list.map(function (n) { return '<li><div><b>' + E(n.author || '') + '</b><small>' + E(new Date(n.at).toLocaleString('vi-VN')) + '</small>' + (String(n.authorId) === meId || isAdmin() ? '<button class="zx-mini" onclick="zx.delNote(' + J(n.id) + ')" title="Xoá ghi chú">' + ic('x', 12) + '</button>' : '') + '</div><p>' + E(n.text).replace(/\n/g, '<br>') + '</p></li>'; }).join('') + '</ol>' : '<div class="zx-empty">' + ic('note', 26) + '<p>Chưa có ghi chú. Ghi chú chỉ người trong CRM thấy.</p></div>');
  }
  function col3() { return '<aside class="zx-col3" id="zx-info">' + infoHtml() + '</aside>'; }

  // ---------- Tab mẫu trả lời & kết nối ----------
  function tplTab() {
    var all = Z().knowledge || [], can = KB_ROLES.indexOf(role()) >= 0;
    return '<div class="card zx-tplpage"><div class="between"><div><span class="eyebrow">MẪU TRẢ LỜI NHANH</span><h3 style="margin:4px 0">Kho mẫu trả lời Zalo</h3><p class="legend">Gõ “/” trong khung chat để chèn mẫu. Mẫu do trưởng phòng thêm cần Admin duyệt trước khi dùng.</p></div>' + (can ? '<button class="btn" onclick="zx.tplEdit()">' + ic('plus', 14) + 'Thêm mẫu</button>' : '') + '</div>' +
      '<div class="zx-tpllist">' + (all.map(function (x) { return '<div class="zx-tplrow"><div><b>' + E(x.topic) + '</b>' + (x.approved ? '<span class="zx-chip green">Đã duyệt</span>' : '<span class="zx-chip amber">Chờ duyệt</span>') + '<p>' + E(x.answer) + '</p>' + (x.keywords ? '<small>Từ khoá: ' + E(x.keywords) + '</small>' : '') + '</div><div class="zx-tplact">' +
        (can ? '<button class="ghost" onclick="zx.tplEdit(' + J(x.id) + ')">Sửa</button>' : '') + (isAdmin() && !x.approved ? '<button class="btn" onclick="zx.tplApprove(' + J(x.id) + ')">Duyệt</button>' : '') + (isAdmin() ? '<button class="ghost danger" onclick="zx.tplDel(' + J(x.id) + ')">Xoá</button>' : '') + '</div></div>'; }).join('') || '<div class="zx-empty">Chưa có mẫu.</div>') + '</div></div>';
  }
  function connTab() {
    if (!server) return '<div class="card"><h3>Kết nối Zalo OA</h3><p class="legend">Bản demo không kết nối Zalo. Cài bản máy chủ và cấu hình App ID / Secret để nhận và gửi tin thật.</p></div>';
    // Thẻ cấu hình V3.7 (G.v37.zaloAdmin) được gắn vào chỗ này sau khi vẽ (v37/settings.js)
    return '<div id="g32-zalo" class="card g32-panel">Đang tải cấu hình Zalo OA…</div>' +
      (isAdmin() ? '<div class="card g32-panel zx-namecard"><div class="between"><div><span class="eyebrow">DANH BẠ ZALO</span><h3 style="margin:4px 0">Cập nhật tên khách</h3><p class="legend">Lấy lại tên hiển thị & ảnh đại diện từ Zalo cho mọi khách đang hiện tên tạm (“Khách Zalo xxxx”). Khách chưa quan tâm OA hoặc OA chưa đủ gói dịch vụ có thể không lấy được – lý do hiện trong hồ sơ khách.</p></div><div class="g32-actions"><button class="btn" onclick="zx.refreshAll(false)">' + ic('refresh', 14) + 'Cập nhật tên khách</button><button class="ghost" onclick="zx.refreshAll(true)">Làm mới tất cả</button></div></div></div>' : '');
  }

  function pageHtml() {
    var tabs = [['chat', 'Hội thoại', 'chat'], ['templates', 'Mẫu trả lời', 'book'], ['connection', isAdmin() ? 'Cấu hình OA' : 'Trạng thái OA', 'gear']];
    var st = !server ? '<span class="zx-pill demo">Bản demo · mô phỏng</span>' : ui.connected === true ? '<span class="zx-pill ok">' + ic('check', 13) + 'Đã kết nối OA</span>' : ui.connected === false ? '<span class="zx-pill warn">' + ic('alert', 13) + 'Chưa kết nối OA</span>' : '';
    var body = ui.tab === 'templates' ? tplTab() : ui.tab === 'connection' ? connTab() :
      '<div class="zx-shell view-' + ui.view + (ui.drawer ? ' zx-open' : '') + '" id="zx-shell">' + col1() + col2() + col3() + '<div class="zx-shade" onclick="zx.info(false)"></div></div>';
    return '<section class="zx-page" data-tab="' + ui.tab + '"><div class="zx-top"><div class="zx-title"><h1>Zalo OA</h1>' + st + '</div>' +
      '<div class="zx-tabs">' + tabs.map(function (t) { return '<button class="' + (ui.tab === t[0] ? 'on' : '') + '" onclick="zx.tab(' + J(t[0]) + ')">' + ic(t[2], 15) + '<span>' + t[1] + '</span></button>'; }).join('') + '</div>' +
      (server && isAdmin() && ui.tab === 'chat' ? '<button class="ghost zx-namesbtn" onclick="zx.refreshAll(false)" title="Lấy lại tên cho khách đang hiện tên tạm">' + ic('refresh', 14) + '<span>Cập nhật tên khách</span></button>' : '') + '</div>' +
      (ui.tab !== 'connection' ? '<div id="g32-zalo" data-v37="1" hidden></div>' : '') + body + '</section>';
  }

  // ---------- Vẽ & vá từng phần (không đụng khung soạn tin) ----------
  function contentEl() { return document.querySelector('main .content') || document.querySelector('.content'); }
  function mount() {
    var root = contentEl(); if (!root) return;
    var prevInput = document.getElementById('zx-input'), hadFocus = prevInput && document.activeElement === prevInput;
    if (prevInput && ui.active) ui.drafts[ui.active] = prevInput.value;
    var msgsEl = document.getElementById('zx-msgs'), keepScroll = msgsEl ? { top: msgsEl.scrollTop, atBottom: msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 40 } : null;
    var qEl = document.getElementById('zx-q'), qFocus = qEl && document.activeElement === qEl;
    if (ui.active && !convBy(ui.active)) ui.active = null;
    if (!ui.active && window.innerWidth > 760) { var f = filtered()[0]; if (f) ui.active = f.id; }
    root.innerHTML = pageHtml();
    var inp = document.getElementById('zx-input');
    if (inp) { inp.value = ui.drafts[ui.active] || ''; grow(inp); if (hadFocus) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } }
    if (qFocus) { var q = document.getElementById('zx-q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
    var m = document.getElementById('zx-msgs');
    if (m) { if (keepScroll && !keepScroll.atBottom) m.scrollTop = keepScroll.top; else m.scrollTop = m.scrollHeight; }
    if (ui.tab === 'chat' && ui.active) ensureMessages(ui.active);
  }
  function patchList() {
    var l = document.getElementById('zx-list'); if (!l) return;
    var top = l.scrollTop; l.innerHTML = listHtml(); l.scrollTop = top;
    var c = document.getElementById('zx-counts'); if (c) c.innerHTML = countersHtml();
    var n = document.getElementById('zx-listcount'); if (n) n.textContent = filtered().length + ' hội thoại';
  }
  function patchChat(forceBottom) {
    var c = convBy(ui.active), k = contactOf(c); if (!c) return;
    var m = document.getElementById('zx-msgs');
    if (m) { var atBottom = m.scrollHeight - m.scrollTop - m.clientHeight < 60; m.innerHTML = msgsHtml(c, k); if (atBottom || forceBottom) m.scrollTop = m.scrollHeight; }
  }
  function patchHead() { var c = convBy(ui.active), h = document.getElementById('zx-head'); if (c && h) h.innerHTML = headHtml(c, contactOf(c)); }
  function patchInfo() { var i = document.getElementById('zx-info'); if (i) { var b = document.getElementById('zx-sidebody'), st = b ? b.scrollTop : 0; i.innerHTML = infoHtml(); b = document.getElementById('zx-sidebody'); if (b) b.scrollTop = st; } }
  function patchQuickTags() { var c = convBy(ui.active), f = document.getElementById('zx-foot'); if (!c || !f) return; var qt = f.querySelector('.zx-quicktags'); if (qt) { var w = document.createElement('div'); w.innerHTML = composerHtml(c, contactOf(c)); var n = w.querySelector('.zx-quicktags'); if (n) qt.replaceWith(n); } }
  function patchAll() { patchList(); patchHead(); patchChat(); patchInfo(); patchQuickTags(); }
  function grow(t) { t.style.height = 'auto'; t.style.height = Math.min(160, t.scrollHeight) + 'px'; }

  // ---------- Máy chủ ----------
  var api = function (url, opt) { return G.api(url, opt).then(function (r) { if (r.status === 401) location.reload(); return r; }); };
  function loadThreads() {
    if (!server) return Promise.resolve();
    return api('/api/zalo/threads').then(function (r) {
      if (!r.ok) { if (r.status === 403) ui.me = { level: 'none', canSend: false }; return false; }
      var map = {}; (r.data.threads || []).forEach(function (t) { map[t.id] = t; });
      var json = JSON.stringify(r.data.threads);
      var changed = json !== ui.lastThreadsJson || ui.connected !== r.data.connected;
      var first = !ui.threads;
      ui.threads = map; ui.me = r.data.me; ui.lastThreadsJson = json;
      var connChanged = ui.connected !== r.data.connected; ui.connected = r.data.connected; ui.configured = r.data.configured;
      if (page === 'zalo' && ui.tab === 'chat') { if (first || connChanged) mountSafe(); else if (changed) { patchList(); patchInfo(); } }
      updateNavBadge();
      return changed;
    });
  }
  function mountSafe() { var a = document.activeElement; if (a && a.id === 'zx-input') { patchAll(); return; } mount(); }
  function ensureMessages(id) {
    if (!server) return;
    var st = ui.msgs[id];
    if (st && (st.list || st.loading)) return;
    ui.msgs[id] = { list: null, loading: true, more: false, upd: 0 };
    api('/api/zalo/conversations/' + encodeURIComponent(id) + '/messages?limit=50').then(function (r) {
      var s = ui.msgs[id]; s.loading = false;
      if (!r.ok) { s.list = []; notice((r.data && r.data.error) || 'Không tải được tin nhắn'); }
      else { s.list = r.data.messages; s.more = r.data.more; s.upd = r.data.upd; }
      if (ui.active === id) patchChat(true);
      markRead(id);
    });
  }
  function mergeMsgs(id, rows) {
    var s = ui.msgs[id]; if (!s || !s.list) return false;
    var changed = false;
    rows.forEach(function (m) {
      var i = s.list.findIndex(function (x) { return x.id === m.id; });
      if (i >= 0) { if (JSON.stringify(s.list[i]) !== JSON.stringify(m)) { s.list[i] = m; changed = true; } }
      else { s.list.push(m); changed = true; }
      s.upd = Math.max(s.upd || 0, m.upd || 0);
    });
    s.list = s.list.filter(function (m) { return !m.pending || !rows.some(function (x) { return x.id === m.id; }); });
    s.list.sort(function (a, b) { return a.at - b.at; });
    return changed;
  }
  function pollActive() {
    var id = ui.active, s = ui.msgs[id];
    if (!server || !id || !s || !s.list) return Promise.resolve();
    return api('/api/zalo/conversations/' + encodeURIComponent(id) + '/messages?since=' + (s.upd || 0)).then(function (r) {
      if (!r.ok) return;
      if (mergeMsgs(id, r.data.messages || [])) { if (ui.active === id) patchChat(); if (r.data.messages.some(function (m) { return m.dir === 'in'; })) markRead(id); }
    });
  }
  function markRead(id) {
    var t = ui.threads && ui.threads[id];
    if (server) { if (t && !t.unread) return; api('/api/zalo/conversations/' + encodeURIComponent(id) + '/read', { method: 'POST' }); if (t) { t.unread = 0; patchList(); updateNavBadge(); } }
    else { var c = convBy(id); if (c && demoSummary(c).unread) { c.readAt = Date.now(); save(); } }
  }
  function loadNotes(id) {
    if (ui.notes[id] === 'loading') return;
    ui.notes[id] = 'loading';
    api('/api/zalo/conversations/' + encodeURIComponent(id) + '/notes').then(function (r) { ui.notes[id] = r.ok ? r.data.notes : []; if (ui.active === id && ui.side === 'notes') patchInfo(); });
  }
  function patchConv(id, body) {
    var c = convBy(id); if (!c) return;
    if (!server) { Object.assign(c, body); save(); patchAll(); return; }
    ui.over[id] = Object.assign({}, ui.over[id], body); patchAll(); // hiển thị ngay; dữ liệu chuẩn về qua đồng bộ
    api('/api/zalo/conversations/' + encodeURIComponent(id), { method: 'PATCH', body: body }).then(function (r) {
      if (!r.ok) { notice((r.data && r.data.error) || 'Không lưu được'); delete ui.over[id]; patchAll(); return; }
      pullSync(function () { delete ui.over[id]; });
    });
  }
  function patchContact(body, okMsg) {
    var c = convBy(ui.active), k = contactOf(c); if (!c || !k) return Promise.resolve(false);
    if (!server) { Object.assign(k, body); save(); patchAll(); if (okMsg) notice(okMsg); return Promise.resolve(true); }
    return api('/api/zalo/conversations/' + encodeURIComponent(c.id) + '/contact', { method: 'PATCH', body: body }).then(function (r) {
      if (!r.ok) { notice((r.data && r.data.error) || 'Không lưu được'); return false; }
      ui.kover[k.id] = r.data.contact; patchAll(); if (okMsg) notice(okMsg); pullSync(function () { delete ui.kover[k.id]; }); return true;
    });
  }
  // Lấy bản kv mới từ máy chủ mà không ghi đè (trình duyệt không tự sửa v29Zalo ở bản máy chủ)
  function pullSync(done) {
    if (!(window.GokuSync && GokuSync.pull)) { if (done) done(); return; }
    setTimeout(function () { Promise.resolve(GokuSync.pull()).catch(function () {}).then(function () { if (done) { done(); if (page === 'zalo') patchAll(); } }); }, 120);
  }
  function updateNavBadge() {
    var n = convs().filter(function (c) { return unreplied(sum(c)); }).length;
    document.querySelectorAll('.v29-nav .navBadge').forEach(function (b) { b.textContent = n; });
  }

  // ---------- Gửi tin ----------
  function doSend() {
    var c = convBy(ui.active), k = contactOf(c), inp = document.getElementById('zx-input');
    if (!c || !inp) return;
    var text = inp.value.trim();
    if (!text) return notice('Nhập nội dung tin nhắn');
    if (text.length > 2000) return notice('Tin nhắn Zalo tối đa 2.000 ký tự');
    inp.value = ''; ui.drafts[c.id] = ''; persist(); grow(inp); closeTpl();
    if (!server) {
      c.messages = c.messages || [];
      c.messages.push({ id: 'm' + Date.now(), by: 'agent', at: Date.now(), text: text, sender: me().name, status: 'simulated', note: 'Mô phỏng · chưa gửi Zalo (bản demo)' });
      if (c.status === 'Chưa xử lý') c.status = 'Đang xử lý';
      save(); patchAll(); patchChat(true); return;
    }
    var key = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    var st = ui.msgs[c.id] || (ui.msgs[c.id] = { list: [], upd: 0 });
    st.list = st.list || [];
    st.list.push({ id: 'out_' + key, dir: 'out', by: 'agent', kind: 'text', text: text, sender: me().name, status: 'sending', at: Date.now(), pending: true });
    patchChat(true);
    api('/api/zalo/send', { method: 'POST', body: { convId: c.id, text: text, clientKey: key } }).then(function (r) {
      var m = r.data && r.data.message;
      if (m) { mergeMsgs(c.id, [m]); if (m.status === 'failed') notice('Chưa gửi được: ' + m.error); }
      else {
        var p = st.list.find(function (x) { return x.id === 'out_' + key; });
        if (p) { p.status = 'failed'; p.error = (r.data && r.data.error) || 'Lỗi máy chủ (' + r.status + ')'; delete p.pending; }
        notice('Chưa gửi được: ' + ((r.data && r.data.error) || r.status));
      }
      if (ui.active === c.id) patchChat(true);
      loadThreads();
    });
  }

  // ---------- Mẫu trả lời "/" ----------
  function tplQuery(inp) { var v = inp.value.slice(0, inp.selectionStart || inp.value.length); var m = /(^|\s)\/([^\s\/]*)$/.exec(v); return m ? m[2] : null; }
  function showTpl(q) {
    var box = document.getElementById('zx-tpl'); if (!box) return;
    var nq = String(q || '').toLocaleLowerCase('vi');
    var list = templates().filter(function (t) { return !nq || (t.topic + ' ' + (t.keywords || '') + ' ' + t.answer).toLocaleLowerCase('vi').indexOf(nq) >= 0; }).slice(0, 8);
    ui.tpl = list; ui.tplIdx = Math.min(ui.tplIdx, Math.max(0, list.length - 1));
    box.hidden = false;
    box.innerHTML = '<div class="zx-tplhead">' + ic('bolt', 14) + 'Mẫu trả lời nhanh' + (q ? ' · “' + E(q) + '”' : '') + '<button onclick="zx.tab(\'templates\')">Quản lý mẫu</button></div>' +
      (list.map(function (t, i) { return '<button class="' + (i === ui.tplIdx ? 'on' : '') + '" onmousedown="event.preventDefault()" onclick="zx.tplPick(' + i + ')"><b>/' + E(t.topic) + '</b><span>' + E(t.answer.slice(0, 110)) + '</span></button>'; }).join('') || '<p class="legend" style="padding:8px 12px">Không có mẫu phù hợp.</p>');
  }
  function closeTpl() { var box = document.getElementById('zx-tpl'); if (box) { box.hidden = true; box.innerHTML = ''; } ui.tpl = null; ui.tplIdx = 0; }
  function pickTpl(i) {
    var t = ui.tpl && ui.tpl[i], inp = document.getElementById('zx-input'); if (!t || !inp) return;
    var pos = inp.selectionStart || inp.value.length, before = inp.value.slice(0, pos), after = inp.value.slice(pos);
    var k = contactOf(convBy(ui.active));
    var ans = t.answer.replace(/\{ten\}|\{tên\}/gi, k && !isTemp(k) ? nameOf(k) : 'anh/chị');
    var nb = /(^|\s)\/[^\s\/]*$/.test(before) ? before.replace(/\/[^\s\/]*$/, ans) : before + ans;
    inp.value = nb + after; inp.focus(); inp.setSelectionRange(nb.length, nb.length);
    ui.drafts[ui.active] = inp.value; persist(); grow(inp); closeTpl();
  }

  // ---------- Hành động ----------
  var searchTimer = null;
  window.zx = {
    open: function (id) {
      var prev = document.getElementById('zx-input'); if (prev && ui.active) ui.drafts[ui.active] = prev.value;
      ui.active = id; ui.view = 'chat'; ui.drawer = false; ui.leadForm = false; persist();
      if (server) ensureMessages(id); else markRead(id);
      mount();
      if (window.innerWidth > 760) { var i = document.getElementById('zx-input'); if (i && !i.disabled) i.focus(); }
    },
    back: function () { ui.view = 'list'; ui.drawer = false; mount(); },
    info: function (on) { ui.drawer = !!on; var s = document.getElementById('zx-shell'); if (s) s.classList.toggle('zx-open', ui.drawer); },
    tab: function (t) { ui.tab = t; closeTpl(); render(); }, // vẽ lại toàn trang để thẻ cấu hình V3.7 gắn vào tab Kết nối
    scope: function (s) { ui.scope = s; patchList(); document.querySelectorAll('.zx-scope button').forEach(function (b, i) { b.classList.toggle('on', ['all', 'mine', 'unassigned', 'priority'][i] === s); }); },
    counter: function (k) { ui.counter = ui.counter === k ? '' : k; patchList(); },
    tag: function (t) { ui.tag = ui.tag === t ? '' : t; patchList(); document.querySelectorAll('.zx-tagchips button').forEach(function (b) { b.classList.toggle('on', b.textContent === ui.tag); }); },
    clear: function () { ui.q = ''; ui.tag = ''; ui.counter = ''; ui.scope = 'all'; ui.searchIds = null; mount(); },
    search: function (v) {
      ui.q = v; patchList();
      clearTimeout(searchTimer);
      if (!server || v.trim().length < 2) { ui.searchIds = null; return; }
      searchTimer = setTimeout(function () { api('/api/zalo/search?q=' + encodeURIComponent(v.trim())).then(function (r) { if (r.ok && ui.q === v) { ui.searchIds = r.data.ids; patchList(); } }); }, 300);
    },
    typing: function (t) {
      ui.drafts[ui.active] = t.value; grow(t);
      clearTimeout(zx._pt); zx._pt = setTimeout(persist, 400);
      var q = tplQuery(t); if (q !== null) showTpl(q); else if (ui.tpl) closeTpl();
    },
    key: function (e) {
      if (ui.tpl) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); ui.tplIdx = (ui.tplIdx + (e.key === 'ArrowDown' ? 1 : -1) + ui.tpl.length) % Math.max(1, ui.tpl.length); showTpl(tplQuery(e.target) || ''); return; }
        if ((e.key === 'Enter' || e.key === 'Tab') && ui.tpl.length) { e.preventDefault(); pickTpl(ui.tplIdx); return; }
        if (e.key === 'Escape') { closeTpl(); return; }
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); doSend(); }
    },
    tplOpen: function () { var i = document.getElementById('zx-input'); if (ui.tpl) return closeTpl(); showTpl(''); if (i) i.focus(); },
    tplPick: pickTpl,
    send: doSend,
    retry: function (key) {
      var id = ui.active, st = ui.msgs[id], m = st && st.list.find(function (x) { return x.id === key; });
      if (m) { m.status = 'sending'; m.error = ''; patchChat(); }
      api('/api/zalo/conversations/' + encodeURIComponent(id) + '/messages/' + encodeURIComponent(key) + '/retry', { method: 'POST' }).then(function (r) {
        if (r.data && r.data.message) mergeMsgs(id, [r.data.message]); else if (m) { m.status = 'failed'; m.error = (r.data && r.data.error) || 'Lỗi'; }
        if (r.data && r.data.message && r.data.message.status === 'failed') notice('Vẫn chưa gửi được: ' + r.data.message.error);
        patchChat(); loadThreads();
      });
    },
    more: function () {
      var id = ui.active, s = ui.msgs[id]; if (!s || !s.list || s.loadingMore) return;
      s.loadingMore = true; patchChat();
      var m = document.getElementById('zx-msgs'), h0 = m ? m.scrollHeight : 0;
      api('/api/zalo/conversations/' + encodeURIComponent(id) + '/messages?limit=50&before=' + (s.list[0] ? s.list[0].at : Date.now())).then(function (r) {
        s.loadingMore = false;
        if (r.ok) { s.list = r.data.messages.concat(s.list); s.more = r.data.more; }
        var el = document.getElementById('zx-msgs'); if (el) { el.innerHTML = msgsHtml(convBy(id), contactOf(convBy(id))); el.scrollTop = el.scrollHeight - h0; }
      });
    },
    assign: function (v) { patchConv(ui.active, { assigned: v }); },
    status: function (v) { patchConv(ui.active, { status: v }); },
    prio: function () { var c = convBy(ui.active); if (c) patchConv(c.id, { priority: !c.priority }); },
    tagToggle: function (t) { var c = convBy(ui.active); if (!c) return; var tags = tagsOf(c).slice(), i = tags.indexOf(t); if (i >= 0) tags.splice(i, 1); else tags.push(t); patchConv(c.id, { tags: tags }); },
    tagNew: function () {
      G.ask('Tên tag mới cho hội thoại này', { title: 'Thêm tag', input: '', placeholder: 'vd: Khách sỉ', ok: 'Thêm' }).then(function (v) {
        v = String(v || '').trim().slice(0, 30); if (!v) return; var c = convBy(ui.active); if (!c) return; var tags = tagsOf(c).slice(); if (tags.indexOf(v) < 0) tags.push(v); patchConv(c.id, { tags: tags });
      });
    },
    side: function (t) { ui.side = t; ui.leadForm = false; if (window.innerWidth <= 1180) ui.drawer = true; patchInfo(); var s = document.getElementById('zx-shell'); if (s) s.classList.toggle('zx-open', ui.drawer); },
    copy: function (v) { try { navigator.clipboard.writeText(v); notice('Đã sao chép Zalo UID'); } catch (e) { notice(v); } },
    editPhone: function () { var k = contactOf(convBy(ui.active)); G.ask('Số điện thoại của khách', { title: 'Cập nhật SĐT', input: k && k.phone || '', placeholder: '0901234567', ok: 'Lưu' }).then(function (v) { if (v === null || v === undefined) return; patchContact({ phone: v }, 'Đã lưu SĐT'); }); },
    editName: function () { var k = contactOf(convBy(ui.active)); G.ask('Tên hiển thị của khách trong CRM (không đổi tên trên Zalo)', { title: 'Sửa tên khách', input: k ? nameOf(k) : '', ok: 'Lưu' }).then(function (v) { if (!v || !v.trim()) return; patchContact({ name: v.trim() }, 'Đã đổi tên khách'); }); },
    editCompany: function () { var k = contactOf(convBy(ui.active)); G.ask('Công ty / đơn vị của khách', { title: 'Cập nhật công ty', input: k && k.company || '', ok: 'Lưu' }).then(function (v) { if (v === null || v === undefined) return; patchContact({ company: v }, 'Đã lưu'); }); },
    refreshName: function () {
      var c = convBy(ui.active); if (!c) return;
      api('/api/zalo/conversations/' + encodeURIComponent(c.id) + '/profile', { method: 'POST' }).then(function (r) { notice(r.ok ? (r.data.changed ? 'Đã cập nhật tên khách: ' + (r.data.name || '') : 'Thông tin khách không thay đổi') : (r.data && r.data.error) || 'Không lấy được'); pullSync(); });
    },
    refreshAll: function (all) {
      notice('Đang lấy lại tên khách từ Zalo…');
      api('/api/zalo/refresh-names', { method: 'POST', body: { all: !!all } }).then(function (r) {
        if (!r.ok) return notice((r.data && r.data.error) || 'Không cập nhật được');
        var d = r.data;
        notice('Đã kiểm tra ' + d.checked + ' khách · cập nhật ' + d.updated + (d.failed ? ' · ' + d.failed + ' khách chưa lấy được' + (d.errors[0] ? ': ' + d.errors[0] : '') : ''));
        pullSync();
      });
    },
    leadForm: function (on) { ui.leadForm = on !== false; if (window.innerWidth <= 1180) { ui.drawer = true; var s = document.getElementById('zx-shell'); if (s) s.classList.add('zx-open'); } patchInfo(); },
    createLead: function () {
      var c = convBy(ui.active), k = contactOf(c); if (!c || !k) return;
      var v = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
      if (!v('zxl_name')) return notice('Nhập tên Lead');
      var lastIn = server ? (ui.msgs[c.id] && ui.msgs[c.id].list || []) : (c.messages || []).map(normDemo);
      var txt = lastIn.filter(function (m) { return m.dir === 'in' && m.text; }).slice(-4).map(function (m) { return m.text; }).join(' · ').slice(0, 300);
      var id = Date.now(), sales = v('zxl_sales');
      if (typeof state === 'undefined' || !Array.isArray(state.leads)) return notice('Chưa tải được danh sách Lead');
      state.leads.unshift({ id: id, zaloContactId: k.id, zaloUserId: k.zaloUserId || '', name: v('zxl_name').slice(0, 160), person: v('zxl_person').slice(0, 120), phone: v('zxl_phone').replace(/[^\d+]/g, '').slice(0, 20), email: '',
        source: 'Zalo OA', campaign: 'Hội thoại Zalo OA', service: v('zxl_service'), score: Math.max(50, score(c, k, sum(c)).p), bucket: 'Tiếp cận', status: sales ? 'Đang liên hệ' : 'Chờ Sales nhận', sales: sales,
        note: [{ text: 'Lead tạo từ hội thoại Zalo OA bởi ' + me().name + (txt ? '. Khách nhắn: ' + txt : ''), date: new Date().toLocaleDateString('vi-VN') }], created: new Date().toISOString().slice(0, 10) });
      save();
      ui.leadForm = false;
      patchContact({ leadId: String(id), phone: k.phone || v('zxl_phone') }, 'Đã tạo Lead nguồn Zalo OA' + (sales ? ' · giao ' + sales : ''));
      if (sales && !assigned(c)) patchConv(c.id, { assigned: sales });
    },
    linkLead: function (id) { patchContact({ leadId: String(id) }, 'Đã liên kết Lead'); },
    unlink: function (f) { var b = {}; b[f] = null; patchContact(b, 'Đã bỏ liên kết'); },
    link: function (f, v) { var b = {}; b[f] = v || null; patchContact(b, v ? 'Đã liên kết với CRM' : 'Đã bỏ liên kết'); },
    openLead: function (id) { goto('leads'); if (typeof openItem === 'function') openItem('lead', isNaN(+id) ? id : +id); },
    addNote: function () {
      var c = convBy(ui.active), t = document.getElementById('zx-note'); if (!c || !t || !t.value.trim()) return notice('Nhập nội dung ghi chú');
      var text = t.value.trim().slice(0, 2000);
      if (!server) { c.notesLocal = [{ id: 'n' + Date.now(), text: text, author: me().name, authorId: 'demo', at: Date.now() }].concat(c.notesLocal || []); save(); patchInfo(); return; }
      api('/api/zalo/conversations/' + encodeURIComponent(c.id) + '/notes', { method: 'POST', body: { text: text } }).then(function (r) {
        if (!r.ok) return notice((r.data && r.data.error) || 'Không lưu được ghi chú');
        ui.notes[c.id] = [r.data.note].concat(Array.isArray(ui.notes[c.id]) ? ui.notes[c.id] : []); patchInfo();
      });
    },
    delNote: function (nid) {
      var c = convBy(ui.active); if (!c) return;
      G.ask('Xoá ghi chú này?', { ok: 'Xoá', danger: true }).then(function (y) {
        if (!y) return;
        if (!server) { c.notesLocal = (c.notesLocal || []).filter(function (n) { return n.id !== nid; }); save(); patchInfo(); return; }
        api('/api/zalo/conversations/' + encodeURIComponent(c.id) + '/notes/' + encodeURIComponent(nid), { method: 'DELETE' }).then(function (r) { if (!r.ok) return notice((r.data && r.data.error) || 'Không xoá được'); ui.notes[c.id] = (ui.notes[c.id] || []).filter(function (n) { return String(n.id) !== String(nid); }); patchInfo(); });
      });
    },
    tplEdit: function (id) {
      var x = id ? (Z().knowledge || []).find(function (k) { return k.id === id; }) : null;
      var bg = G.modal('<h2>' + (x ? 'Sửa mẫu trả lời' : 'Thêm mẫu trả lời') + '</h2><label class="g32-label">Tên mẫu (gõ /tên để chọn)<input class="field" id="zxt_topic" maxlength="100" value="' + E(x ? x.topic : '') + '"></label>' +
        '<label class="g32-label">Từ khoá (phân cách dấu phẩy)<input class="field" id="zxt_kw" maxlength="200" value="' + E(x ? x.keywords || '' : '') + '"></label>' +
        '<label class="g32-label">Nội dung trả lời ({ten} = tên khách)<textarea class="field" id="zxt_ans" rows="5" maxlength="1800">' + E(x ? x.answer : '') + '</textarea></label>' +
        '<div class="g32-actions"><button class="ghost" onclick="GOKU.closeModal()">Huỷ</button><button class="btn" id="zxt_ok">Lưu mẫu</button></div>');
      bg.querySelector('#zxt_ok').onclick = function () {
        var body = { id: x ? x.id : undefined, topic: bg.querySelector('#zxt_topic').value, keywords: bg.querySelector('#zxt_kw').value, answer: bg.querySelector('#zxt_ans').value };
        if (!body.topic.trim() || !body.answer.trim()) return notice('Nhập tên mẫu và nội dung');
        if (!server) { var z = Z(); z.knowledge = z.knowledge || []; var it = x || { id: 'k' + Date.now() }; Object.assign(it, { topic: body.topic.trim(), keywords: body.keywords.trim(), answer: body.answer.trim(), approved: isAdmin() }); if (!x) z.knowledge.push(it); save(); G.closeModal(); mount(); return; }
        api('/api/zalo/knowledge', { method: 'POST', body: body }).then(function (r) { if (!r.ok) return notice((r.data && r.data.error) || 'Không lưu được'); G.closeModal(); notice(r.data.item.approved ? 'Đã lưu mẫu' : 'Đã lưu mẫu · chờ Admin duyệt'); pullSync(); });
      };
    },
    tplApprove: function (id) { if (!server) { var k = (Z().knowledge || []).find(function (x) { return x.id === id; }); if (k) { k.approved = true; save(); mount(); } return; } api('/api/zalo/knowledge/' + encodeURIComponent(id) + '/approve', { method: 'POST' }).then(function (r) { notice(r.ok ? 'Đã duyệt mẫu' : (r.data && r.data.error)); pullSync(); }); },
    tplDel: function (id) {
      G.ask('Xoá mẫu trả lời này?', { ok: 'Xoá', danger: true }).then(function (y) {
        if (!y) return;
        if (!server) { Z().knowledge = (Z().knowledge || []).filter(function (x) { return x.id !== id; }); save(); mount(); return; }
        api('/api/zalo/knowledge/' + encodeURIComponent(id), { method: 'DELETE' }).then(function (r) { notice(r.ok ? 'Đã xoá mẫu' : (r.data && r.data.error)); pullSync(); });
      });
    }
  };

  // ---------- Gắn vào render ----------
  var baseRender = render;
  render = function () {
    baseRender.apply(this, arguments);
    if (page === 'zalo') {
      var root = contentEl();
      if (root && !root.querySelector('.zx-page') && root.querySelector('.card h2') && !root.querySelector('.v29-zalo')) return; // trang "chưa được cấp quyền" của V2.9
      if (server && ui.threads === null && !ui.loadingThreads) { ui.loadingThreads = true; loadThreads().then(function () { ui.loadingThreads = false; }); }
      mount();
      document.body.classList.add('zx-on');
    } else document.body.classList.remove('zx-on');
    updateNavBadge();
  };
  // tự cập nhật: danh sách + hội thoại đang mở (không vẽ lại khung soạn tin)
  setInterval(function () {
    if (!server || page !== 'zalo' || document.hidden || ui.pollBusy || ui.tab !== 'chat') return;
    ui.pollBusy = true;
    Promise.all([loadThreads(), pollActive()]).catch(function () {}).then(function () { ui.pollBusy = false; });
  }, 5000);
  window.addEventListener('resize', function () { if (page !== 'zalo') return; var s = document.getElementById('zx-shell'); if (s && window.innerWidth > 1180 && ui.drawer) { ui.drawer = false; s.classList.remove('zx-open'); } });
  G.zaloV47 = { ui: ui, reload: function () { ui.threads = null; ui.msgs = {}; return loadThreads(); } };
})();
