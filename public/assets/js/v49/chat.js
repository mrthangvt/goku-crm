/* Goku CRM V4.9 · Trò chuyện nội bộ (kiểu Lark)
   Bố cục 3 cột: danh sách hội thoại | khung chat (thanh tab: Trò chuyện / Đã ghim / Tệp tin / Dự án / Task / link) | chủ đề – thông tin nhóm.
   Thời gian thực qua EventSource (/api/chat/stream). Vẽ lại từng phần, không gọi render() của CRM khi có tin mới. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server';
  if (!server && !G.chatDemo) return; // bản xem thử offline: dùng máy chủ giả lập v49/chat-demo.js
  var ME = function () { return G.user || G.demoUser || { id: 0, role: '' }; };
  var E = G.esc, J = function (v) { return E(JSON.stringify(v)); };
  var SV = function (d) { return '<svg class="g463-ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var IC2 = { back: SV('<path d="M15 18l-6-6 6-6"/>'), check: SV('<path d="M20 6L9 17l-5-5"/>'), archive: SV('<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/>'), trophy: SV('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M17 6h3a3 3 0 0 1-3 4M7 6H4a3 3 0 0 0 3 4"/>'), send: SV('<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/>'), smile: SV('<circle cx="12" cy="12" r="9"/><path d="M8 14a4 4 0 0 0 8 0M9 9.5h.01M15 9.5h.01"/>'), at: SV('<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>'), hash: SV('<path d="M4 9h16M4 15h16M10 3L8 21M16 3l-2 18"/>'), clip: SV('<path d="M21 11l-9 9a6 6 0 0 1-8.5-8.5l9-9a4 4 0 0 1 5.7 5.7l-9.1 9a2 2 0 0 1-2.8-2.8l8.4-8.4"/>'), reply: SV('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 5 5v6"/>'), dots: SV('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'), sparkle: SV('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>'), plus: SV('<path d="M12 5v14M5 12h14"/>'), x: SV('<path d="M6 6l12 12M18 6L6 18"/>'), edit: SV('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'), link: SV('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'), star: SV('<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>'),
    userplus: SV('<circle cx="10" cy="8" r="4"/><path d="M3 21v-1a6 6 0 0 1 10.5-4M18 13v6M15 16h6"/>'), usersplus: SV('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-.5A5.5 5.5 0 0 1 12 15.7M16 5.2a3.5 3.5 0 0 1 0 6.6M19 14v6M16 17h6"/>'),
    tag: SV('<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>'), panel: SV('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>'), down: SV('<path d="M6 9l6 6 6-6"/>'),
    image: SV('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>'), clock: SV('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), msg: SV('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8 11h8M8 14h5"/>'),
    sticker: SV('<path d="M21 12.5V7a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v10a4 4 0 0 0 4 4h5.5z"/><path d="M12.5 21v-3.5a5 5 0 0 1 5-5H21"/><path d="M8 13.5a3.5 3.5 0 0 0 4.5 1M8.5 9h.01M14 9h.01"/>'),
    vol: SV('<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>'), volx: SV('<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M16 9l5 6M21 9l-5 6"/>') };
  var ic = function (k) { return IC2[k] || (G.icon && G.icon(k)) || ''; };
  var low = function (s) { return String(s == null ? '' : s).toLowerCase(); };
  var fold = function (s) { return low(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd'); };
  var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  var CID = Math.random().toString(36).slice(2, 10);
  var KIND = { company: 'Toàn công ty', dept: 'Chuyên môn', project: 'Dự án', group: 'Nhóm', dm: 'Riêng' };
  var CAT = { work: 'Nhóm làm việc', expert: 'Nhóm chuyên môn', project: 'Nhóm dự án' };
  var SWATCH = ['#2563eb', '#7c3aed', '#db2777', '#f97316', '#f59e0b', '#16a34a', '#0891b2', '#475569'];
  var S = window.__c49 = {
    ready: false, loading: false, me: ME().id, channels: [], people: {}, online: {}, emoji: ['👍', '❤️', '😂', '😮', '😢', '🎉', '👏', '🔥', '✅', '👀', '🙏', '💯'],
    cur: null, tab: 'chat', panel: null, filter: 'all', q: '', m: {}, th: null, threads: null, refs: {}, drafts: {}, tokens: {}, att: {}, typing: {}, scroll: {},
    canCreate: false, ai: false, labels: [], lf: [], info: {}, pinsOf: {}, sec: { members: false, board: true, media: true, files: true, links: true }, members: {}, search: null, ai_res: null, mentionsUnread: 0, editing: null, es: null, lastHello: 0
  };
  window.GokuChat = { state: S };
  // V5.4 · phần mở rộng thao tác tin nhắn kiểu Lark (v54/chat.js) gắn vào GokuChat.ext – nạp sau file này, gọi lúc vẽ
  var X = function () { return window.GokuChat.ext || {}; };

  // ------------------------------------------------------------------ dữ liệu
  var api = function (u, o) { return G.api(u, o).then(function (r) { if (!r.ok && r.status !== 401) { var m = r.data && r.data.error; if (m && !(o && o.quiet)) notice(m); } return r; }); };
  function person(id) { return S.people[id] || G.personOf(id) || { id: id, name: 'Người dùng #' + id }; }
  function chById(id) { id = Number(id); return S.channels.find(function (c) { return c.id === id; }); }
  function chName(c) { if (!c) return ''; if (c.kind === 'dm') return c.dmUserId === S.me ? person(S.me).name + ' (Ghi chú của tôi)' : person(c.dmUserId).name; return c.name || 'Nhóm'; }
  function bootstrap() {
    if (S.loading) return S.loading;
    S.loading = api('/api/chat/bootstrap', { quiet: true }).then(function (r) {
      S.loading = false; if (!r.ok) return;
      var d = r.data; S.me = d.me; S.channels = d.channels; S.labels = d.labels || []; S.canCreate = d.canCreate; S.ai = d.ai; S.emoji = d.emoji || S.emoji; S.mentionsUnread = d.mentionsUnread; S.stickers = Array.isArray(d.stickers) ? d.stickers : null; S.translate = !!d.translate; S.flags = {}; (d.flags || []).forEach(function (id) { S.flags[id] = 1; });
      S.people = {}; d.people.forEach(function (p) { S.people[p.id] = p; }); if (G.setPeople) G.setPeople(d.people);
      S.online = {}; (d.online || []).forEach(function (id) { S.online[id] = 1; });
      S.ready = true; connect(); badge();
      if (page === 'chat') { var want = INIT.c ? INIT : routeTarget(); INIT = {}; if (want.c && want.m) { paint(); jump(want.c, want.m, want.t); } else if (want.c) open(want.c, want.t); else paint(); }
    });
    return S.loading;
  }
  function refreshChannels() { return api('/api/chat/channels', { quiet: true }).then(function (r) { if (!r.ok) return; S.channels = r.data.channels; (r.data.online || []).forEach(function (id) { S.online[id] = 1; }); badge(); if (page === 'chat') { if (S.cur && !chById(S.cur)) { S.cur = null; S.panel = null; paint(); } else { paintList(); paintHead(); } } }); }
  window.GokuChat.refreshPeople = function () { api('/api/chat/bootstrap', { quiet: true }).then(function (r) { if (r.ok) { r.data.people.forEach(function (p) { S.people[p.id] = p; }); if (page === 'chat') paint(); } }); };
  function routeTarget() {
    var raw = location.hash.replace('#', ''), q = /^chat\?(.*)$/.exec(raw);
    // V5.4 · liên kết tin nhắn: #chat?c=<hội thoại>&m=<tin>[&t=<chủ đề>]
    if (q) { var u = {}; q[1].split('&').forEach(function (kv) { var p = kv.split('='); u[p[0]] = Number(p[1]) || null; }); return { c: u.c || null, m: u.m || null, t: u.t || null }; }
    var h = raw.split('/'); return h[0] === 'chat' ? { c: Number(h[1]) || null, t: Number(h[2]) || null } : {};
  }
  var INIT = routeTarget(); // giữ lại đích đến lúc mở trang (#chat/<nhóm>/<chủ đề>) trước khi CRM đổi lại địa chỉ

  // ------------------------------------------------------------------ thời gian thực
  function connect() {
    if (S.es || (typeof EventSource === 'undefined' && !G.chatEventSource)) return;
    var es = S.es = G.chatEventSource ? G.chatEventSource() : new EventSource('/api/chat/stream?cid=' + CID);
    es.addEventListener('hello', function () { var re = S.lastHello; S.lastHello = Date.now(); if (re) resync(); presence(); });
    es.addEventListener('msg', function (e) { onMsg(JSON.parse(e.data)); });
    es.addEventListener('msg_update', function (e) { onUpdate(JSON.parse(e.data)); });
    es.addEventListener('channel', function () { clearTimeout(S._rc); S._rc = setTimeout(refreshChannels, 250); });
    es.addEventListener('read', function (e) { var d = JSON.parse(e.data), c = chById(d.channelId); if (c && !d.threadId) { c.unread = 0; c.mentions = 0; c.lastReadId = Math.max(c.lastReadId, d.lastId || 0); paintList(); badge(); } if (d.threadId && S.threads) { S.threads.forEach(function (t) { if (t.id === d.threadId) t.unread = 0; }); } });
    es.addEventListener('seen', function (e) { var d = JSON.parse(e.data), c = chById(d.channelId); if (c) { c.seenId = d.lastId; if (S.cur === c.id) paintMsgs(true); } });
    es.addEventListener('typing', function (e) { var d = JSON.parse(e.data); var k = d.threadId ? 't' + d.threadId : d.channelId; (S.typing[k] = S.typing[k] || {})[d.userId] = Date.now(); paintTyping(); setTimeout(paintTyping, 5200); });
    es.addEventListener('flag', function (e) { var d = JSON.parse(e.data); S.flags = S.flags || {}; if (d.flagged) S.flags[d.id] = 1; else delete S.flags[d.id]; if (X().onFlag) X().onFlag(d); });
    es.addEventListener('presence', function (e) { var d = JSON.parse(e.data); if (d.online) S.online[d.userId] = 1; else delete S.online[d.userId]; if (page === 'chat') { paintList(); paintHead(); } });
  }
  function presence() { G.api('/api/chat/presence', { method: 'POST', body: { cid: CID, visible: document.visibilityState === 'visible' && page === 'chat' } }); }
  document.addEventListener('visibilitychange', function () { if (!S.ready) return; presence(); if (document.visibilityState === 'visible' && page === 'chat' && S.cur) markRead(); });
  function resync() {
    refreshChannels();
    var c = S.cur && S.m[S.cur]; if (c && c.list.length) api('/api/chat/channels/' + S.cur + '/messages?after=' + c.list[c.list.length - 1].id + '&limit=100', { quiet: true }).then(function (r) { if (r.ok) { r.data.messages.forEach(function (m) { addMsg(m); }); paintMsgs(true); } });
    if (S.th) loadThread(S.th.root.id, true);
  }
  function addMsg(m) {
    var c = S.m[m.channelId]; if (!c) return false;
    if (m.threadId && !m.alsoChannel) return false;
    if (c.list.some(function (x) { return x.id === m.id; })) return false;
    c.list.push(m); c.list.sort(function (a, b) { return a.id - b.id; }); return true;
  }
  function onMsg(m) {
    var ch = chById(m.channelId);
    if (!ch) { refreshChannels(); return; }
    var top = !m.threadId || m.alsoChannel, mine = m.userId === S.me, mention = (m.mentions || []).indexOf(S.me) >= 0 || /@\[[^\]]+\]\(all\)/.test(m.text);
    if (top) { ch.last = { id: m.id, userId: m.userId, kind: m.kind, text: preview(m).slice(0, 140), files: (m.files || []).length, at: m.createdAt }; ch.lastAt = m.createdAt; }
    var viewing = page === 'chat' && S.cur === ch.id && document.visibilityState === 'visible';
    if (top && addMsg(m)) {
      if (!mine) { if (viewing && atBottom()) markRead(); else { ch.unread = (ch.unread || 0) + 1; if (mention) ch.mentions = (ch.mentions || 0) + 1; } }
      if (S.cur === ch.id && page === 'chat') paintMsgs(mine || atBottom() ? 'bottom' : true, !mine && !atBottom());
    } else if (top && !mine && !S.m[ch.id]) { ch.unread = (ch.unread || 0) + 1; if (mention) ch.mentions = (ch.mentions || 0) + 1; }
    if (m.threadId && S.th && S.th.root.id === m.threadId) { if (!S.th.replies.some(function (x) { return x.id === m.id; })) S.th.replies.push(m); paintThread('bottom'); if (!mine) G.api('/api/chat/messages/' + m.threadId + '/thread-read', { method: 'POST', body: {} }); }
    if (m.threadId && !mine && S.threads) S.threads = null;
    delete (S.typing[m.threadId ? 't' + m.threadId : ch.id] || {})[m.userId]; paintTyping();
    badge(); if (page === 'chat') paintList();
    if (!mine && !viewing && (mention || ch.kind === 'dm' || m.kind === 'celebrate') && (!ch.muted || mention)) toast(ch, m);
    // V5.1 · âm báo: @nhắc tên mình / tin nhắn riêng / nhóm "báo mọi tin" – tôn trọng tắt thông báo nhóm; không kêu khi đang đọc đúng hội thoại đó
    var dmMsg = ch.kind === 'dm' && !!m.userId, allMsg = ch.notify === 'all' && top && !!m.userId;
    var reading = viewing && document.hasFocus && document.hasFocus() && (m.threadId && !m.alsoChannel ? !!(S.th && S.th.root.id === m.threadId) : atBottom());
    if (!mine && !reading && (mention || ((dmMsg || allMsg) && !ch.muted))) ding(mention ? 'mention' : 'dm');
  }
  function onUpdate(m) {
    var c = S.m[m.channelId];
    if (c) { var i = c.list.findIndex(function (x) { return x.id === m.id; }); if (i >= 0) { c.list[i] = m; if (S.cur === m.channelId && page === 'chat') paintMsgs(true); } }
    if (S.th) { if (S.th.root.id === m.id) { S.th.root = m; paintThread(true); } else { var j = S.th.replies.findIndex(function (x) { return x.id === m.id; }); if (j >= 0) { S.th.replies[j] = m; paintThread(true); } } }
    if (S.panel === 'pins' || S.tab === 'pins') loadPins();
    if (m.channelId === S.cur) { var pl = S.pinsOf[S.cur] || []; if (!!m.pinnedAt !== pl.some(function (x) { return x.id === m.id; }) || pl.some(function (x) { return x.id === m.id; })) loadPinBar(chById(S.cur)); }
  }
  function toast(ch, m) {
    var old = document.querySelector('.c49-toast'); if (old) old.remove();
    var t = document.createElement('button'); t.className = 'c49-toast';
    t.innerHTML = (m.userId ? G.avatarHtml(person(m.userId), 36) : chAvatar(ch, 36)) + '<span><b>' + E(chName(ch)) + '</b><small>' + E((m.userId && ch.kind !== 'dm' ? person(m.userId).name + ': ' : '') + (preview(m).slice(0, 90) || '📎 Tệp đính kèm')) + '</small></span>';
    t.onclick = function () { t.remove(); goChat(ch.id, m.threadId); };
    document.body.appendChild(t); setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 400); }, 6000);
  }
  function goChat(id, thread) { if (page !== 'chat') { S.cur = null; goto('chat'); } open(id, thread); }
  window.GokuChat.open = goChat;

  // ------------------------------------------------------------------ V5.1 · bảng biểu tượng (emoji) theo nhóm
  var EMO_CATS = [
    ['Mặt cười', '😀', '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 😎 🤓 🧐 🤔 🤨 😐 😑 😶 🙄 😏 😴 😪 😮 😯 😲 😳 🥺 😢 😭 😤 😠 😡 🤯 😱 😓 🤗 🤭 🤫 🥳 😬 🤐 😷 🤒 🤧 😵 🥴 🤠 😈 👻 🤖 🙈 🙉 🙊'],
    ['Cử chỉ', '👍', '👍 👎 👌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 👋 🤝 🙏 👏 🙌 👐 🤲 💪 ✍️ 💅 👀 👂 🧠 🙋 🙆 🙅 🤷 🤦 🙇 💁 🏃 💃 🕺'],
    ['Công việc', '💼', '💼 📁 📂 🗂️ 📊 📈 📉 📋 📌 📍 📎 🖇️ 📝 ✏️ 🖊️ 📅 🗓️ ⏰ ⏳ ⌛ 💻 🖥️ ⌨️ 🖱️ 📱 ☎️ 📞 📧 📨 📤 📥 🔍 🔒 🔑 💡 🎯 🏆 🥇 🚀 📷 🎥 🎬 🎨 🏠 🏢 🏗️ 🏘️ 🗺️ 💰 💵 💳 🧾 🛠️ ⚙️ 🧩'],
    ['Biểu tượng', '❤️', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 💕 💯 ✅ ☑️ ✔️ ❌ ❎ ⚠️ 🚫 ⛔ ⭐ 🌟 ✨ ⚡ 🔥 💥 🎉 🎊 🎁 🎈 🔔 🔕 💬 💭 ❓ ❗ ‼️ ⁉️ ➕ ➖ 🆗 🆕 🆙 🔴 🟠 🟡 🟢 🔵 🟣 ⬆️ ⬇️ ➡️ ⬅️ 🔁'],
    ['Thiên nhiên & ăn uống', '☕', '☀️ 🌤️ ⛅ 🌧️ ⛈️ 🌈 🌙 ❄️ 🌸 🌻 🌹 🍀 🌴 🌵 🌊 🐶 🐱 🐼 🐯 🦁 🐸 🐝 ☕ 🍵 🧋 🍜 🍲 🍕 🍔 🍟 🍰 🎂 🍦 🍉 🍊 🍎 🍌 🍺 🥂 🍾']
  ].map(function (c) { return { name: c[0], ic: c[1], list: c[2].split(' ') }; });
  var LS = { get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  function recent(k) { try { var a = JSON.parse(LS.get('goku.chat.' + k, '[]')); return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string'; }).slice(0, 24) : []; } catch (e) { return []; } }
  function pushRecent(k, v) { var a = recent(k).filter(function (x) { return x !== v; }); a.unshift(v); LS.set('goku.chat.' + k, JSON.stringify(a.slice(0, 24))); }

  // ------------------------------------------------------------------ V5.1 · bộ sticker Goku (tự thiết kế, SVG nhúng – không dùng nhân vật có bản quyền)
  // Nhân vật chung: "bong bóng chat" tròn mềm có mặt cười, mỗi sticker một màu + biểu cảm + đạo cụ + dải chữ.
  var FACE = {
    happy: '<path d="M43 51q4.5-5 9 0M68 51q4.5-5 9 0" fill="none" stroke="#2b2d42" stroke-width="3.6" stroke-linecap="round"/><path d="M50 60q10 11 20 0z" fill="#2b2d42"/><path d="M54 64q6 4 12 0" fill="#ff7a8a"/>',
    wink: '<path d="M43 51q4.5-5 9 0" fill="none" stroke="#2b2d42" stroke-width="3.6" stroke-linecap="round"/><ellipse cx="72.5" cy="50" rx="3.6" ry="4.4" fill="#2b2d42"/><path d="M51 61q9 8 18 0" fill="none" stroke="#2b2d42" stroke-width="3.6" stroke-linecap="round"/>',
    star: '<path d="M47.5 43l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7zM72.5 43l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z" fill="#ffb703" stroke="#e85d04" stroke-width="1.2" stroke-linejoin="round"/><path d="M50 61q10 11 20 0z" fill="#2b2d42"/>',
    love: '<path d="M47.5 56l-6-6a3.6 3.6 0 0 1 6-4 3.6 3.6 0 0 1 6 4zM72.5 56l-6-6a3.6 3.6 0 0 1 6-4 3.6 3.6 0 0 1 6 4z" fill="#ef233c"/><path d="M52 62q8 8 16 0" fill="none" stroke="#2b2d42" stroke-width="3.6" stroke-linecap="round"/>',
    calm: '<ellipse cx="47.5" cy="50" rx="3.6" ry="4.4" fill="#2b2d42"/><ellipse cx="72.5" cy="50" rx="3.6" ry="4.4" fill="#2b2d42"/><circle cx="48.8" cy="48.4" r="1.2" fill="#fff"/><circle cx="73.8" cy="48.4" r="1.2" fill="#fff"/><path d="M53 61q7 6 14 0" fill="none" stroke="#2b2d42" stroke-width="3.4" stroke-linecap="round"/>',
    sweat: '<ellipse cx="47.5" cy="50" rx="3.6" ry="4.4" fill="#2b2d42"/><ellipse cx="72.5" cy="50" rx="3.6" ry="4.4" fill="#2b2d42"/><path d="M51 63q3-4 6 0t6 0 6 0" fill="none" stroke="#2b2d42" stroke-width="3.2" stroke-linecap="round"/><path d="M86 34q5 7 0 10q-5-3 0-10z" fill="#4cc9f0" stroke="#219ebc" stroke-width="1"/>',
    shock: '<circle cx="47.5" cy="49" r="5" fill="#fff" stroke="#2b2d42" stroke-width="3"/><circle cx="72.5" cy="49" r="5" fill="#fff" stroke="#2b2d42" stroke-width="3"/><circle cx="47.5" cy="49" r="2" fill="#2b2d42"/><circle cx="72.5" cy="49" r="2" fill="#2b2d42"/><ellipse cx="60" cy="64" rx="5" ry="6" fill="#2b2d42"/>',
    fight: '<path d="M43 46l9 4-9 4M77 46l-9 4 9 4" fill="none" stroke="#2b2d42" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M50 60q10 11 20 0z" fill="#2b2d42"/>',
    sorry: '<path d="M43 52q4.5 4 9 0M68 52q4.5 4 9 0" fill="none" stroke="#2b2d42" stroke-width="3.6" stroke-linecap="round"/><path d="M53 64q7-5 14 0" fill="none" stroke="#2b2d42" stroke-width="3.4" stroke-linecap="round"/><path d="M42 43l8-3M78 43l-8-3" stroke="#2b2d42" stroke-width="2.6" stroke-linecap="round"/>',
    sleepy: '<path d="M43 51h9M68 51h9" stroke="#2b2d42" stroke-width="3.6" stroke-linecap="round"/><ellipse cx="60" cy="63" rx="4" ry="3" fill="#2b2d42"/><text x="22" y="34" font-size="14" font-weight="800" fill="#5a6acf" font-family="Arial,sans-serif">z</text><text x="12" y="24" font-size="10" font-weight="800" fill="#5a6acf" font-family="Arial,sans-serif">z</text>'
  };
  var PROP = {
    thumb: '<g transform="translate(84 46) rotate(-12)"><rect x="0" y="12" width="8" height="18" rx="3" fill="#ffd6a5" stroke="#9c6644" stroke-width="2"/><path d="M8 13l6-11c3-2 6 0 5 3l-2 7h9a3.5 3.5 0 0 1 3.4 4.2l-2.4 10A4 4 0 0 1 23 30H8z" fill="#ffd6a5" stroke="#9c6644" stroke-width="2" stroke-linejoin="round"/></g>',
    heart: '<path d="M96 40l-9-9a5.5 5.5 0 0 1 9-6 5.5 5.5 0 0 1 9 6z" fill="#ef233c" stroke="#9d0208" stroke-width="1.6"/><path d="M20 30l-5-5a3 3 0 0 1 5-3.4 3 3 0 0 1 5 3.4z" fill="#ff8fa3"/>',
    spark: '<path d="M98 18l2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5zM20 24l1.6 4.4 4.4 1.6-4.4 1.6L20 36l-1.6-4.4-4.4-1.6 4.4-1.6z" fill="#ffd60a" stroke="#f48c06" stroke-width="1.2" stroke-linejoin="round"/>',
    laptop: '<g transform="translate(78 54)"><rect x="2" y="0" width="26" height="17" rx="2.5" fill="#e9ecef" stroke="#343a40" stroke-width="2"/><rect x="5" y="3" width="20" height="11" rx="1" fill="#4cc9f0"/><path d="M-2 19h34l-3 4H1z" fill="#adb5bd" stroke="#343a40" stroke-width="2" stroke-linejoin="round"/></g>',
    money: '<g transform="translate(82 38)"><path d="M6 8h18l5 26H1z" fill="#ffd166" stroke="#a5691b" stroke-width="2" stroke-linejoin="round"/><path d="M9 8l-2-6h16l-2 6" fill="#ffd166" stroke="#a5691b" stroke-width="2"/><text x="15" y="29" font-size="14" font-weight="900" text-anchor="middle" fill="#a5691b" font-family="Arial,sans-serif">$</text></g>',
    alarm: '<g transform="translate(84 32)"><circle cx="12" cy="14" r="11" fill="#fff" stroke="#d00000" stroke-width="2.6"/><path d="M12 8v6l4 3" stroke="#2b2d42" stroke-width="2.2" stroke-linecap="round" fill="none"/><path d="M2 5l5-4M22 5l-5-4" stroke="#d00000" stroke-width="2.6" stroke-linecap="round"/></g><path d="M18 30l4 2M16 38h5" stroke="#d00000" stroke-width="2.6" stroke-linecap="round"/>',
    plane: '<g transform="translate(80 26)"><path d="M0 14L30 0 22 30l-8-9z" fill="#fff" stroke="#3a86ff" stroke-width="2.2" stroke-linejoin="round"/><path d="M14 21L30 0" stroke="#3a86ff" stroke-width="2"/></g><path d="M100 60q8 2 12-4" fill="none" stroke="#3a86ff" stroke-width="2" stroke-dasharray="3 3"/>',
    cal: '<g transform="translate(82 34)"><rect x="0" y="3" width="26" height="24" rx="4" fill="#fff" stroke="#3a0ca3" stroke-width="2.2"/><path d="M0 11h26" stroke="#3a0ca3" stroke-width="2.2"/><rect x="0" y="3" width="26" height="8" rx="3" fill="#7209b7"/><path d="M7 0v6M19 0v6" stroke="#3a0ca3" stroke-width="2.4" stroke-linecap="round"/><path d="M6 18l4 4 9-8" fill="none" stroke="#2a9d8f" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></g>',
    confetti: '<g><path d="M86 44l12-22 6 18z" fill="#ffbe0b" stroke="#fb5607" stroke-width="2" stroke-linejoin="round"/><circle cx="100" cy="18" r="2.6" fill="#ff006e"/><circle cx="108" cy="30" r="2.2" fill="#3a86ff"/><path d="M90 16l3 3M106 44l3-2M16 26l4 2M22 18l2 4" stroke="#8338ec" stroke-width="2.4" stroke-linecap="round"/><circle cx="14" cy="38" r="2.4" fill="#06d6a0"/></g>',
    sorry: '<path d="M18 40q-4 8 2 10q6-2 2-10z" fill="#4cc9f0" stroke="#219ebc" stroke-width="1"/>',
    flame: '<path d="M96 52c-9 0-13-7-11-14 1.5-5 6-7 5-13 6 3 9 8 8 13 2-1 3-3 3-5 4 4 5 8 4 12-1 4-4 7-9 7z" fill="#ff7b00" stroke="#d00000" stroke-width="1.8" stroke-linejoin="round"/><path d="M96 50c-3 0-5-3-4-6 .8-2 3-3 3-5 3 2 4 4 4 6 0 3-1 5-3 5z" fill="#ffd000"/>',
    check: '<circle cx="96" cy="36" r="13" fill="#2dc653" stroke="#1a7431" stroke-width="2"/><path d="M89.5 36.5l4.5 4.5 8.5-9" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>',
    hourglass: '<g transform="translate(86 26)"><path d="M0 0h20M0 30h20" stroke="#6d4c41" stroke-width="3" stroke-linecap="round"/><path d="M3 1c0 9 7 10 7 14S3 20 3 29h14c0-9-7-10-7-14s7-5 7-14z" fill="#fff8e1" stroke="#6d4c41" stroke-width="2"/><path d="M5.5 26h9l-4.5-6z" fill="#f4a261"/></g>',
    coffee: '<g transform="translate(80 40)"><path d="M2 8h22l-2 18a4 4 0 0 1-4 3.5H8A4 4 0 0 1 4 26z" fill="#fff" stroke="#6f4518" stroke-width="2.2" stroke-linejoin="round"/><path d="M24 12h3a4 4 0 0 1 0 8h-4" fill="none" stroke="#6f4518" stroke-width="2.2"/><path d="M4 11h20" stroke="#bc8a5f" stroke-width="4"/><path d="M9 4q-2-3 0-5M15 4q-2-3 0-5" fill="none" stroke="#adb5bd" stroke-width="2" stroke-linecap="round"/></g>',
    inbox: '<g transform="translate(80 40)"><path d="M0 14l5-12h20l5 12v12a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3z" fill="#e0fbfc" stroke="#0077b6" stroke-width="2.2" stroke-linejoin="round"/><path d="M0 14h8l2 5h10l2-5h8" fill="none" stroke="#0077b6" stroke-width="2.2" stroke-linejoin="round"/><path d="M15 0v10M11 6l4 4 4-4" fill="none" stroke="#2dc653" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></g>',
    bulb: '<g transform="translate(84 20)"><path d="M12 0a11 11 0 0 1 6.5 19.8V24h-13v-4.2A11 11 0 0 1 12 0z" fill="#ffe066" stroke="#e09f3e" stroke-width="2.2" stroke-linejoin="round"/><path d="M6 27h12M8 31h8" stroke="#6c757d" stroke-width="2.6" stroke-linecap="round"/><path d="M-4 4l-4-3M28 4l4-3M-5 14h-5M29 14h5" stroke="#ffbe0b" stroke-width="2.4" stroke-linecap="round"/></g>',
    stamp: '<g transform="translate(78 30) rotate(-14)"><rect x="0" y="0" width="32" height="18" rx="4" fill="none" stroke="#d62828" stroke-width="2.8"/><text x="16" y="13.5" font-size="10.5" font-weight="900" text-anchor="middle" fill="#d62828" font-family="Arial,sans-serif">OK</text></g>',
    sun: '<g transform="translate(96 26)"><circle r="8" fill="#ffd60a" stroke="#f48c06" stroke-width="2"/><path d="M0-14v-4M0 14v4M-14 0h-4M14 0h4M-10-10l-3-3M10 10l3 3M10-10l3-3M-10 10l-3 3" stroke="#f48c06" stroke-width="2.4" stroke-linecap="round"/></g>',
    bag: '<g transform="translate(82 42)"><rect x="0" y="6" width="26" height="20" rx="4" fill="#9d4edd" stroke="#3c096c" stroke-width="2.2"/><path d="M8 6V3a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v3" fill="none" stroke="#3c096c" stroke-width="2.2"/><path d="M0 14h26" stroke="#3c096c" stroke-width="2"/></g><path d="M104 24l6-6M108 30h7" stroke="#9d4edd" stroke-width="2.6" stroke-linecap="round"/>',
    trophy: '<g transform="translate(82 30)"><path d="M5 2h18v8a9 9 0 0 1-18 0z" fill="#ffd60a" stroke="#b08900" stroke-width="2.2" stroke-linejoin="round"/><path d="M5 5H1a5 5 0 0 0 5 6M23 5h4a5 5 0 0 1-5 6" fill="none" stroke="#b08900" stroke-width="2.2"/><path d="M14 19v6M8 28h12" stroke="#b08900" stroke-width="2.6" stroke-linecap="round"/></g>'
  };
  // [mã, chữ, màu thân, màu viền/đậm, biểu cảm, đạo cụ, màu dải chữ]
  var STK_DEF = [
    ['ok', 'OK', '#ffd166', '#e09f3e', 'happy', 'thumb', '#2a9d8f'], ['cam-on', 'Cảm ơn', '#ffc8dd', '#e5739b', 'love', 'heart', '#e5386d'], ['tuyet-voi', 'Tuyệt vời', '#a0e7e5', '#2a9d8f', 'star', 'spark', '#7b2cbf'],
    ['dang-lam', 'Đang làm', '#bde0fe', '#4895ef', 'fight', 'laptop', '#3a86ff'], ['chot-deal', 'Chốt deal!', '#b9fbc0', '#38b000', 'star', 'money', '#e85d04'], ['gap', 'Gấp!', '#ffadad', '#e63946', 'shock', 'alarm', '#d00000'],
    ['da-gui', 'Đã gửi', '#cddafd', '#5a6acf', 'wink', 'plane', '#3a86ff'], ['hop-nhe', 'Họp nhé', '#e2c2ff', '#9d4edd', 'calm', 'cal', '#7209b7'], ['chuc-mung', 'Chúc mừng', '#fff3b0', '#e09f3e', 'happy', 'confetti', '#ff006e'],
    ['xin-loi', 'Xin lỗi', '#d8e2dc', '#8d99ae', 'sorry', 'sorry', '#6c757d'], ['co-len', 'Cố lên!', '#ffd6a5', '#f3722c', 'fight', 'flame', '#f3722c'], ['da-xong', 'Đã xong', '#caffbf', '#52b788', 'happy', 'check', '#2d6a4f'],
    ['cho-chut', 'Chờ chút', '#fdffb6', '#d4a373', 'sweat', 'hourglass', '#bc6c25'], ['ca-phe', 'Cà phê nhé', '#e6ccb2', '#9c6644', 'wink', 'coffee', '#7f5539'], ['nhan-roi', 'Nhận rồi', '#a2d2ff', '#0077b6', 'calm', 'inbox', '#0077b6'],
    ['deadline', 'Deadline!', '#ffc6ff', '#c9184a', 'sweat', 'alarm', '#c9184a'], ['y-tuong', 'Ý tưởng hay', '#fff1a8', '#e09f3e', 'star', 'bulb', '#f48c06'], ['duyet', 'Duyệt', '#c7f9cc', '#38b000', 'wink', 'stamp', '#d62828'],
    ['chao-buoi-sang', 'Chào buổi sáng', '#ffe5b4', '#f4a261', 'happy', 'sun', '#f48c06'], ['ve-thoi', 'Về thôi!', '#e0c3fc', '#8e7dbe', 'sleepy', 'bag', '#5a189a']
  ];
  var STK = {};
  STK_DEF.forEach(function (d) {
    var w = Math.min(116, 20 + d[1].length * 8.6);
    STK[d[0]] = { label: d[1], svg: '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + d[1] + '">' +
      '<ellipse cx="60" cy="108" rx="34" ry="5" fill="rgba(30,40,90,.10)"/>' +
      '<path d="M60 14c25 0 41 15 41 38 0 22-16 36-41 36-6 0-11-1-15-2l-13 9 3-14C24 75 19 64 19 52c0-23 16-38 41-38z" fill="' + d[2] + '" stroke="' + d[3] + '" stroke-width="3" stroke-linejoin="round"/>' +
      '<ellipse cx="44" cy="28" rx="9" ry="5" fill="#fff" opacity=".55" transform="rotate(-24 44 28)"/>' +
      '<ellipse cx="38" cy="60" rx="6" ry="3.6" fill="#ff8fab" opacity=".7"/><ellipse cx="82" cy="60" rx="6" ry="3.6" fill="#ff8fab" opacity=".7"/>' +
      FACE[d[4]] + PROP[d[5]] +
      '<rect x="' + (60 - w / 2) + '" y="91" width="' + w + '" height="22" rx="11" fill="' + d[6] + '" stroke="#fff" stroke-width="2.5"/>' +
      '<text x="60" y="106.5" text-anchor="middle" font-size="' + (d[1].length > 11 ? 11.5 : 13.5) + '" font-weight="800" fill="#fff" font-family="Open Sans,Arial,sans-serif">' + d[1] + '</text></svg>' };
  });
  G.chatStickers = STK; // bản offline (chat-demo.js) kiểm tra mã sticker theo danh sách này
  function stickerHtml(code) { var k = STK[code]; return k ? '<div class="c51-stk" title="Sticker: ' + E(k.label) + '">' + k.svg + '</div>' : '<div class="c49-bub del"><i>[Sticker]</i></div>'; }
  function stickerCodes() { var allow = S.stickers; return Object.keys(STK).filter(function (k) { return !allow || allow.indexOf(k) >= 0; }); }
  function emoPanel(where, tab) {
    var tabs = /^r\d+$/.test(where) ? '<div class="c51-emo-tabs"><button class="on">' + ic('smile') + ' Thả cảm xúc</button></div>' : '<div class="c51-emo-tabs"><button class="' + (tab === 'emoji' ? 'on' : '') + '" data-act="emotab" data-w="' + where + '" data-id="emoji">' + ic('smile') + ' Biểu tượng</button><button class="' + (tab === 'sticker' ? 'on' : '') + '" data-act="emotab" data-w="' + where + '" data-id="sticker">' + ic('sticker') + ' Sticker</button></div>';
    if (tab === 'sticker') {
      var rs = recent('stk').filter(function (k) { return STK[k]; }).slice(0, 8), codes = stickerCodes();
      var grid = function (arr) { return '<div class="c51-stkgrid">' + arr.map(function (k) { return '<button data-act="stk" data-w="' + where + '" data-id="' + E(k) + '" title="' + E(STK[k].label) + '">' + STK[k].svg + '</button>'; }).join('') + '</div>'; };
      return tabs + '<div class="c51-emo-body">' + (rs.length ? '<h6>Gần đây</h6>' + grid(rs) : '') + '<h6>Goku Sticker · ' + codes.length + '</h6>' + grid(codes) + '</div>';
    }
    var cats = EMO_CATS.slice(), r = recent('emo'); if (r.length) cats.unshift({ name: 'Dùng gần đây', ic: '🕘', list: r.slice(0, 16) });
    return tabs + '<div class="c51-emo-cats">' + cats.map(function (c, i) { return '<button data-act="emocat" data-id="' + i + '" title="' + E(c.name) + '">' + c.ic + '</button>'; }).join('') + '</div>' +
      '<div class="c51-emo-body" id="c51-emo-body">' + cats.map(function (c, i) { return '<h6 id="c51-emo-' + i + '">' + E(c.name) + '</h6><div class="c49-emogrid">' + c.list.map(function (x) { return '<button data-act="emo" data-w="' + where + '" data-e="' + E(x) + '">' + x + '</button>'; }).join('') + '</div>'; }).join('') + '</div>';
  }
  function openEmo(anchor, where, tab) {
    var p = popover(anchor, emoPanel(where, tab), 'emo emo51'), r = anchor.getBoundingClientRect();
    var comp = anchor.closest('.c49-comp'), top = comp ? comp.getBoundingClientRect().top : r.top;
    if (window.innerWidth <= 730) { p.style.bottom = Math.max(8, window.innerHeight - top + 6) + 'px'; } // điện thoại: bảng nằm ngay trên khung soạn tin
    else { p.style.left = Math.max(8, Math.min(window.innerWidth - p.offsetWidth - 8, r.left - 10)) + 'px'; p.style.top = Math.max(8, top - p.offsetHeight - 6) + 'px'; }
    return p;
  }

  // ------------------------------------------------------------------ V5.1 · âm thanh báo tin nhắn (Web Audio, không cần tệp ngoài)
  // Chỉ kêu khi: được @nhắc tên (kể cả @Tất cả), có tin nhắn riêng, hoặc nhóm đặt "Báo mọi tin nhắn" (và không tắt thông báo).
  // Gom trong 2,5 giây (nhiều tin dồn dập chỉ kêu 1 lần), trình duyệt chặn âm thanh tới lần bấm / gõ phím đầu tiên → mở khoá lúc đó.
  var SND = { ctx: null, last: 0, count: 0 };
  function sndKey() { return 'goku.chatSound.' + (S.me || ME().id || 0); }
  function soundOn() { return LS.get(sndKey(), '1') !== '0'; }
  function audioCtx() {
    if (SND.ctx) return SND.ctx;
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    try { SND.ctx = new AC(); } catch (e) { SND.ctx = null; }
    return SND.ctx;
  }
  function unlockAudio() {
    var c = audioCtx(); if (!c) return off();
    if (c.state === 'suspended') c.resume().then(function () { if (c.state === 'running') off(); }, function () {}); else off();
    function off() { ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) { document.removeEventListener(ev, unlockAudio, true); }); }
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) { document.addEventListener(ev, unlockAudio, true); });
  function chime(kind) {
    var c = SND.ctx; if (!c || c.state !== 'running') return false;
    var t = c.currentTime + 0.02, out = c.createGain(); out.gain.value = 0.18; out.connect(c.destination);
    // @nhắc tên: 3 nốt đi lên (Si–Mi–Sol), tin riêng: 2 nốt "ting ting" (La–Rê) – sóng sin, tắt dần mềm
    var notes = kind === 'mention' ? [[987.77, 0], [1318.51, 0.1], [1567.98, 0.2]] : [[880, 0], [1174.66, 0.13]];
    notes.forEach(function (n) {
      [[n[0], 'sine', 1], [n[0] * 2, 'triangle', 0.12]].forEach(function (h) {
        var o = c.createOscillator(), g = c.createGain(), at = t + n[1];
        o.type = h[1]; o.frequency.value = h[0];
        g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(h[2], at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
        o.connect(g); g.connect(out); o.start(at); o.stop(at + 0.55);
      });
    });
    return true;
  }
  function ding(kind, force) {
    if (!force && !soundOn()) return false;
    var now = Date.now(); if (!force && now - SND.last < 2500) return false;
    if (!force) { var other = Number(LS.get('goku.chatSoundAt', 0)) || 0; if (now - other < 2500 && now - other >= 0 && other !== SND.last) return false; LS.set('goku.chatSoundAt', String(now)); } // nhiều tab CRM: chỉ 1 tab kêu
    SND.last = now; SND.count++; SND.lastKind = kind;
    return chime(kind);
  }
  function toggleSound() {
    var on = !soundOn(); LS.set(sndKey(), on ? '1' : '0');
    if (on) { unlockAudio(); setTimeout(function () { ding('dm', true); }, 60); }
    notice(on ? 'Đã bật âm thanh tin nhắn (khi được @nhắc tên hoặc có tin nhắn riêng)' : 'Đã tắt âm thanh tin nhắn');
    paintList();
  }
  window.GokuChat.sound = { ding: ding, on: soundOn, toggle: toggleSound, state: SND };
  function preview(m) { return m && m.kind === 'sticker' ? '[Sticker]' : plain(m && m.text); }

  // ------------------------------------------------------------------ đếm chưa đọc → menu
  function totals() { var u = 0, m = 0; S.channels.forEach(function (c) { m += c.mentions || 0; u += c.muted ? (c.mentions || 0) : (c.unread || 0); }); return { u: u, m: m }; }
  function badge() {
    var t = totals();
    document.querySelectorAll('.c49-navbadge').forEach(function (b) { b.textContent = t.u > 99 ? '99+' : t.u; b.style.display = t.u ? '' : 'none'; b.classList.toggle('at', t.m > 0); });
    var base = 'Goku CRM V' + G.version; document.title = (t.u ? '(' + t.u + ') ' : '') + (page === 'chat' ? 'Trò chuyện · ' : '') + base;
  }
  function navButton() {
    var side = document.querySelector('.side'); if (!side) return;
    if (!side.querySelector('.c49-nav')) {
      var b = document.createElement('button'); b.className = 'nav c49-nav' + (page === 'chat' ? ' active' : ''); b.title = 'Trò chuyện';
      b.innerHTML = '<span class="navicon">' + ic('chat') + '</span><span>Trò chuyện</span><span class="navBadge c49-navbadge" style="display:none">0</span>';
      b.onclick = function () { goto('chat'); };
      var first = [].slice.call(side.querySelectorAll('.nav')).find(function (x) { return /Tổng quan/.test(x.textContent); });
      if (first) first.after(b); else side.prepend(b);
    }
    var bottom = document.querySelector('.mobileBottomNav');
    if (bottom && !bottom.querySelector('.c49-bot')) {
      var m = document.createElement('button'); m.className = 'c49-bot g47-botnav' + (page === 'chat' ? ' selected' : '');
      m.innerHTML = '<span>' + ic('chat') + '<em class="c49-navbadge" style="display:none">0</em></span>Chat'; m.onclick = function () { goto('chat'); };
      var f = bottom.children[0]; if (f && f.nextSibling) bottom.insertBefore(m, f.nextSibling); else bottom.appendChild(m);
    }
    badge();
  }

  // ------------------------------------------------------------------ định dạng tin nhắn
  var TOKEN = /(@\[[^\]\n]{1,80}\]\((?:u:\d+|all)\)|#\[[^\]\n]{1,160}\]\((?:task|project):[^)\s]{1,100}\))/g;
  function plain(t) { var F = window.GokuChatFormat; return (F ? F.strip : function (x) { return x; })(plainTok(t)); }
  function plainTok(t) { return String(t || '').replace(/@\[([^\]\n]{1,80})\]\((u:\d+|all)\)/g, '@$1').replace(/#\[([^\]\n]{1,160})\]\((task|project):([^)\s]{1,100})\)/g, '#$1').replace(/\*\*([^*]+)\*\*/g, '$1'); }
  var LINKS = [[/drive\.google\.com|docs\.google\.com\/(?:document|spreadsheets|presentation|forms)/, 'Google Drive', '#1a73e8', 'G'], [/miro\.com/, 'Miro', '#f5b800', 'M'], [/figma\.com/, 'Figma', '#a259ff', 'F'], [/youtube\.com|youtu\.be/, 'YouTube', '#ff0033', '▶'], [/larksuite\.com|feishu\.cn|larkoffice/, 'Lark', '#3370ff', 'L'], [/maptour360|kuula\.co|matterport|3dvista/, 'Tour 360', '#16a34a', '◎'], [/dropbox\.com/, 'Dropbox', '#0061ff', 'D'], [/canva\.com/, 'Canva', '#00c4cc', 'C'], [/onedrive|sharepoint\.com/, 'OneDrive', '#0078d4', 'O']];
  function seg(t) {
    if (window.GokuChatFormat) return window.GokuChatFormat.inline(t); // V5.4: đậm / nghiêng / gạch chân / highlight / danh sách – escape trước rồi mới định dạng
    var s = E(t);
    s = s.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, function (u) { return '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + (u.length > 70 ? u.slice(0, 60) + '…' : u) + '</a>'; });
    s = s.replace(/\*\*([^*\n<]{1,300})\*\*/g, '<b>$1</b>').replace(/(^|\s)_\(([^)\n<]{1,200})\)_/g, '$1<i>($2)</i>').replace(/`([^`\n<]{1,200})`/g, '<code>$1</code>');
    return s.replace(/\n/g, '<br>');
  }
  function fmt(t) {
    var F = window.GokuChatFormat;
    var html = String(t || '').split(TOKEN).map(function (p, i) {
      if (i % 2 === 0) return seg(p);
      var m = /^@\[([^\]]+)\]\((u:(\d+)|all)\)$/.exec(p);
      if (m) return '<span class="c49-at' + (m[2] === 'all' || Number(m[3]) === S.me ? ' me' : '') + '"' + (m[3] ? ' data-act="person" data-id="' + m[3] + '"' : '') + '>@' + E(m[1]) + '</span>';
      var r = /^#\[([^\]]+)\]\((task|project):(.+)\)$/.exec(p);
      return r ? refChip(r[2], r[3], r[1]) : E(p);
    }).join('');
    return F ? F.blocks(html) : html;
  }
  function refChip(type, id, title) {
    var k = type + ':' + id, x = S.refs[k];
    var t = x && x.title ? x.title : title, cls = x ? (x.hidden ? ' hidden' : x.missing ? ' missing' : ' st-' + low(String(x.status || '').replace(/\s+/g, ''))) : ' pending';
    return '<button class="c49-ref' + cls + '" data-act="ref" data-ref="' + E(k) + '"><span class="c49-ref-ic">' + ic(type === 'task' ? 'checklist' : 'briefcase') + '</span><span class="c49-ref-t">' + E(x && x.hidden ? (type === 'task' ? 'Task riêng tư' : 'Dự án riêng tư') : t) + '</span>' + (x && x.statusLabel ? '<span class="c49-ref-st">' + E(x.statusLabel) + '</span>' : '') + (x && x.assignee ? '<span class="c49-ref-who">' + E(x.assignee) + '</span>' : '') + '</button>';
  }
  function linkCards(t) {
    var out = [], seen = {};
    (String(t || '').match(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g) || []).forEach(function (u) {
      if (out.length >= 3 || seen[u]) return; seen[u] = 1;
      var L = LINKS.find(function (l) { return l[0].test(u); }); if (!L) return;
      var host = ''; try { host = new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return; }
      out.push('<a class="c49-card" href="' + E(u) + '" target="_blank" rel="noopener noreferrer"><span class="c49-card-ic" style="background:' + L[2] + '">' + L[3] + '</span><span><b>' + E(L[1]) + '</b><small>' + E(host) + ' · ' + E(u.replace(/^https?:\/\/[^/]+/, '').slice(0, 60) || '/') + '</small></span><em>' + ic('globe') + '</em></a>');
    });
    return out.join('');
  }
  var fileUrl = function (id, dl) { return G.fileUrl ? G.fileUrl(id, dl) : '/api/files/' + id + (dl ? '?download=1' : ''); };
  var isImg = function (f) { return /^image\/(png|jpe?g|webp|gif)/.test(f.mime || ''); };
  var size = function (b) { return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; };
  function filesHtml(files) {
    if (!files || !files.length) return '';
    var imgs = files.filter(isImg), docs = files.filter(function (f) { return !isImg(f); });
    return (imgs.length ? '<div class="c49-imgs n' + Math.min(imgs.length, 4) + '">' + imgs.map(function (f) { return '<button data-act="img" data-id="' + E(f.id) + '" data-name="' + E(f.name) + '"><img src="' + E(fileUrl(f.id)) + '" alt="' + E(f.name) + '" loading="lazy"></button>'; }).join('') + '</div>' : '') +
      docs.map(function (f) { var ext = (f.name.split('.').pop() || '').toUpperCase().slice(0, 4); return '<a class="c49-file" href="' + E(fileUrl(f.id, 1)) + '" target="_blank" rel="noopener"><span class="c49-file-ic e-' + E(low(ext)) + '">' + E(ext) + '</span><span><b>' + E(f.name) + '</b><small>' + size(f.size) + '</small></span><em>' + ic('download') + '</em></a>'; }).join('');
  }
  function hhmm(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }); }
  function dayKey(iso) { var d = new Date(iso); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
  function dayLabel(iso) {
    var d = new Date(iso), n = new Date(), y = new Date(Date.now() - 864e5);
    if (dayKey(iso) === dayKey(n.toISOString())) return 'Hôm nay'; if (dayKey(iso) === dayKey(y.toISOString())) return 'Hôm qua';
    return ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][d.getDay()] + ', ' + d.toLocaleDateString('vi-VN');
  }
  function ago(iso) {
    var d = new Date(iso), s = (Date.now() - d) / 1000; if (isNaN(s)) return '';
    if (dayKey(iso) === dayKey(new Date().toISOString())) return hhmm(iso);
    if (s < 6 * 864e2) return ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][d.getDay()];
    return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  }
  function chAvatar(c, sz) {
    sz = sz || 44;
    if (c.kind === 'dm') return G.avatarHtml(person(c.dmUserId), sz, { dot: true, online: !!S.online[c.dmUserId] });
    var col = c.color || '#2563eb', name = c.name || '?';
    var bare = name.replace(/^(Phòng|Team|Nhóm)\s+/i, '').trim(), short = /^\S{1,4}$/.test(bare) ? bare.toUpperCase() : G.initials(bare);
    return '<span class="c49-cav k-' + c.kind + '" style="width:' + sz + 'px;height:' + sz + 'px;--c:' + col + ';font-size:' + Math.round(sz * (short.length > 2 ? .27 : .36)) + 'px">' +
      (c.avatar ? '<img src="' + E((G.chatAvatarUrl && G.chatAvatarUrl(c)) || '/api/chat/channel-avatar/' + c.id + '?v=' + encodeURIComponent(c.avatar)) + '" alt="" onerror="this.remove()">' : '') + '<b>' + (c.kind === 'company' ? ic('star') : c.kind === 'project' ? ic('briefcase') : E(short)) + '</b></span>';
  }

  // ------------------------------------------------------------------ bố cục
  function view() {
    if (!S.ready) return '<div class="c49 c49-load"><div class="c49-spin"></div><p>Đang mở Trò chuyện…</p></div>';
    return '<div class="c49' + (S.cur ? ' has-cur' : '') + (S.panel ? ' has-panel' : '') + '" id="c49">' +
      '<aside class="c49-list" id="c49-list"></aside><section class="c49-main" id="c49-main"></section><aside class="c49-side" id="c49-side"></aside></div>';
  }
  function root() { return document.getElementById('c49'); }
  function paint() {
    var c = document.querySelector('main .content'); if (!c || page !== 'chat') return;
    if (!root() || !S.ready) { c.innerHTML = view(); if (!S.ready) return; bind(); }
    var r = root(); r.classList.toggle('has-cur', !!S.cur); r.classList.toggle('has-panel', !!S.panel); document.body.classList.toggle('c49-cur', !!S.cur);
    paintList(); paintMain(); paintSide(); badge();
  }
  // ---- cột 1: danh sách
  function filtered() {
    var q = fold(S.q).trim(), list = S.channels.filter(function (c) { return c.kind !== 'dm' || c.last || c.id === S.cur; }); // chat riêng chưa có tin: ẩn cho gọn
    if (S.filter === 'unread') list = list.filter(function (c) { return c.unread || c.mentions; });
    if (S.filter === 'mention') list = list.filter(function (c) { return c.mentions; });
    if (S.filter === 'project') list = list.filter(function (c) { return c.kind === 'project' || c.projectId; });
    if (S.filter === 'group') list = list.filter(function (c) { return ['group', 'dept', 'company'].indexOf(c.kind) >= 0; });
    if (S.filter === 'dm') list = list.filter(function (c) { return c.kind === 'dm'; });
    if (S.lf.length) list = list.filter(function (c) { return (c.labels || []).some(function (id) { return S.lf.indexOf(id) >= 0; }); });
    if (q) list = list.filter(function (c) { return fold(chName(c) + ' ' + (c.description || '')).indexOf(q) >= 0; });
    return list.sort(function (a, b) { return (a.archived - b.archived) || String(b.lastAt).localeCompare(String(a.lastAt)); });
  }
  function labelOf(id) { return S.labels.find(function (l) { return l.id === id; }); }
  function labelMarks(c) { return (c.labels || []).map(labelOf).filter(Boolean).slice(0, 3).map(function (l) { return '<i class="c49-lbl" style="--c:' + E(l.color) + '" title="' + E(l.name) + '"></i>'; }).join(''); }
  function rowHtml(c) {
    var last = c.last, who = last && last.userId && c.kind !== 'dm' ? (last.userId === S.me ? 'Bạn' : person(last.userId).name.split(' ').slice(-1)[0]) + ': ' : '';
    var prev = !last ? E(c.description || 'Chưa có tin nhắn') : last.deleted ? '<i>Tin nhắn đã thu hồi</i>' : last.kind !== 'text' && !last.userId ? '<span class="c49-sysprev">' + E(last.text) + '</span>' : E(who + (last.text || (last.files ? '📎 ' + last.files + ' tệp' : '')));
    return '<button class="c49-row' + (S.cur === c.id ? ' on' : '') + (c.unread ? ' unread' : '') + (c.archived ? ' arch' : '') + '" data-act="open" data-id="' + c.id + '">' + chAvatar(c, 46) +
      '<span class="c49-row-b"><span class="c49-row-t">' + labelMarks(c) + '<b>' + E(chName(c)) + '</b>' + (c.kind !== 'dm' && c.kind !== 'group' ? '<em class="c49-kind k-' + c.kind + '">' + KIND[c.kind] + '</em>' : '') + (c.muted ? '<i class="c49-mute" title="Đã tắt thông báo">' + ic('bell') + '</i>' : '') + '<time>' + ago(c.lastAt) + '</time></span>' +
      '<span class="c49-row-p">' + prev + '</span></span>' + (c.mentions ? '<span class="c49-at-badge">@</span>' : '') + (c.unread ? '<span class="c49-badge' + (c.muted ? ' muted' : '') + '">' + (c.unread > 99 ? '99+' : c.unread) + '</span>' : '') + '</button>';
  }
  function paintList() {
    var el = document.getElementById('c49-list'); if (!el) return;
    var keep = document.activeElement && document.activeElement.id === 'c49-q';
    var pinned = S.channels.filter(function (c) { return c.pinned && !c.archived; }).sort(function (a, b) { return (a.kind === 'company' ? -1 : 0) - (b.kind === 'company' ? -1 : 0) || a.id - b.id; });
    var F = [['all', 'Tất cả'], ['unread', 'Chưa đọc'], ['mention', '@Nhắc tôi'], ['threads', 'Chủ đề'], ['project', 'Dự án'], ['group', 'Nhóm'], ['dm', 'Riêng']];
    var t = totals();
    var list = S.filter === 'threads' ? threadsHtml() : S.filter === 'flags' && X().flagsHtml ? X().flagsHtml() : (filtered().map(rowHtml).join('') || '<p class="c49-empty">' + (S.q ? 'Không tìm thấy nhóm phù hợp.' : 'Chưa có hội thoại.') + '</p>');
    var ppl = '';
    if (S.q && S.filter !== 'threads' && S.filter !== 'flags') {
      var q = fold(S.q).trim(), dms = {}; S.channels.forEach(function (c) { if (c.kind === 'dm' && c.last) dms[c.dmUserId] = 1; });
      var hits = Object.keys(S.people).map(function (k) { return S.people[k]; }).filter(function (p) { return !dms[p.id] && fold(p.name + ' ' + p.username + ' ' + (p.title || '')).indexOf(q) >= 0; }).slice(0, 8);
      if (hits.length) ppl = '<div class="c49-sec">Nhắn tin riêng</div>' + hits.map(function (p) { return '<button class="c49-row" data-act="dm" data-id="' + p.id + '">' + G.avatarHtml(p, 40, { dot: true, online: !!S.online[p.id] }) + '<span class="c49-row-b"><span class="c49-row-t"><b>' + E(p.name) + '</b></span><span class="c49-row-p">' + E(p.title || (G.roles && G.roles[p.role]) || p.role) + '</span></span></button>'; }).join('');
    }
    var MORE = { mention: '@Nhắc tôi', threads: 'Chủ đề', flags: 'Đã gắn cờ', project: 'Dự án', group: 'Nhóm', dm: 'Chat riêng' };
    var chips = (MORE[S.filter] ? '<button class="c49-chip" data-act="filter" data-id="all">' + E(MORE[S.filter]) + ' ✕</button>' : '') + S.lf.map(function (id) { var l = labelOf(id); return l ? '<button class="c49-chip" data-act="lfoff" data-id="' + E(id) + '"><i class="c49-lbl" style="--c:' + E(l.color) + '"></i>' + E(l.name) + ' ✕</button>' : ''; }).join('');
    var nUnread = S.channels.filter(function (c) { return c.unread; }).length;
    el.innerHTML = '<div class="c49-list-head"><div class="c49-lh-top"><h2>' + ic('chat') + ' Trò chuyện</h2>' +
      '<span><button class="c49-ib c51-snd' + (soundOn() ? '' : ' off') + '" data-act="sound" title="Âm thanh tin nhắn: ' + (soundOn() ? 'đang bật – bấm để tắt' : 'đang tắt – bấm để bật') + '" aria-pressed="' + soundOn() + '">' + ic(soundOn() ? 'vol' : 'volx') + '</button>' +
      (ME().role === 'admin' ? '<button class="c49-ib" data-act="settings" title="Cài đặt Trò chuyện (Admin)">' + ic('gear') + '</button>' : '') + '</span></div>' +
      '<div class="c49-lh-row"><label class="c49-search">' + ic('search') + '<input id="c49-q" placeholder="Tìm kiếm" value="' + E(S.q) + '" autocomplete="off"></label>' +
      '<button class="c49-ib2" data-act="newdm" title="Nhắn tin riêng / Ghi chú của tôi">' + ic('userplus') + '</button>' + (S.canCreate ? '<button class="c49-ib2" data-act="newgroup" title="Tạo nhóm">' + ic('usersplus') + '</button>' : '') + '</div>' +
      (pinned.length ? '<div class="c49-pins">' + pinned.map(function (c) { return '<button data-act="open" data-id="' + c.id + '" class="' + (S.cur === c.id ? 'on' : '') + '" title="' + E(chName(c)) + '">' + chAvatar(c, 46) + (c.unread ? '<i>' + (c.unread > 99 ? '99+' : c.unread) + '</i>' : '') + '<span>' + E(chName(c)) + '</span></button>'; }).join('') + '</div>' : '') +
      '</div><div class="c49-tabsbar"><button class="' + (S.filter === 'all' ? 'on' : '') + '" data-act="filter" data-id="all">Tất cả</button><button class="' + (S.filter === 'unread' ? 'on' : '') + '" data-act="filter" data-id="unread">Chưa đọc' + (nUnread ? ' <b>' + nUnread + '</b>' : '') + '</button>' +
      '<span class="c49-sp"></span><button class="c49-cls' + (S.lf.length ? ' on' : '') + '" data-act="labelmenu">Phân loại ' + ic('down') + '</button><button class="c49-ib" data-act="filtermore" title="Lọc thêm">' + ic('dots') + (t.m ? '<i class="c49-dotred"></i>' : '') + '</button></div>' +
      (chips ? '<div class="c49-chips">' + chips + '</div>' : '') +
      '<div class="c49-rows">' + list + ppl + '</div>';
    if (keep) { var i = document.getElementById('c49-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  }
  function threadsHtml() {
    if (!S.threads) { api('/api/chat/threads', { quiet: true }).then(function (r) { if (r.ok) { S.threads = r.data.threads; paintList(); } }); return '<p class="c49-empty">Đang tải chủ đề…</p>'; }
    if (!S.threads.length) return '<p class="c49-empty">Chưa theo dõi chủ đề nào. Trả lời một tin nhắn để bắt đầu chủ đề.</p>';
    return S.threads.map(function (t) { var c = chById(t.channelId) || {}; return '<button class="c49-row c49-trow' + (t.unread ? ' unread' : '') + '" data-act="thread" data-id="' + t.id + '" data-ch="' + t.channelId + '">' + G.avatarHtml(person(t.userId), 40) + '<span class="c49-row-b"><span class="c49-row-t"><b>' + E(chName(c)) + '</b><time>' + ago(t.lastReplyAt) + '</time></span><span class="c49-row-p">' + E(preview(t).slice(0, 90)) + '</span><span class="c49-row-p small">↩ ' + t.replyCount + ' trả lời</span></span>' + (t.unread ? '<span class="c49-badge">' + t.unread + '</span>' : '') + '</button>'; }).join('');
  }
  // ---- cột 2: khung chat
  function paintMain() {
    var el = document.getElementById('c49-main'); if (!el) return;
    var c = chById(S.cur);
    if (!c) { el.innerHTML = '<div class="c49-welcome"><div class="c49-wel-art">' + ic('chat') + '</div><h2>Chào ' + E(person(S.me).name.split(' ').slice(-1)[0]) + '!</h2><p>Chọn một nhóm bên trái để trao đổi công việc.<br>Gõ <b>@</b> để nhắc tên đồng nghiệp, <b>#</b> để gắn Dự án / Task.</p>' + (S.canCreate ? '<button class="btn" data-act="newgroup">＋ Tạo nhóm mới</button>' : '') + '</div>'; return; }
    el.innerHTML = '<header class="c49-head" id="c49-head"></header><div class="c49-tabwrap" id="c49-tabwrap"></div>';
    paintHead(); paintTab();
  }
  function tabs(c) {
    var t = [['chat', ic('chat') + ' Trò chuyện'], ['pins', ic('pin') + ' Đã ghim'], ['files', ic('file') + ' Ảnh, file, link']];
    if (c.projectId) { t.push(['project', ic('briefcase') + ' Dự án']); t.push(['tasks', ic('checklist') + ' Task']); }
    (c.tabs || []).forEach(function (x) { t.push(['link:' + x.id, '🔗 ' + E(x.label) + ' ↗', x.url]); });
    return t;
  }
  function paintHead() {
    var el = document.getElementById('c49-head'), c = chById(S.cur); if (!el || !c) return;
    var sub = c.kind === 'dm' ? (S.online[c.dmUserId] ? '<span class="c49-on">● Đang hoạt động</span>' : '') + (person(c.dmUserId).statusText ? ' · ' + E(person(c.dmUserId).statusText) : (person(c.dmUserId).title ? E(person(c.dmUserId).title) : ''))
      : '<span title="Thành viên">' + ic('users') + ' ' + c.memberCount + ' thành viên</span>' + (c.kind !== 'group' ? ' · <span class="c49-kind k-' + c.kind + '">' + KIND[c.kind] + '</span>' : c.category ? ' · ' + E(CAT[c.category] || '') : '') + (c.postMode === 'admins' ? ' · <span title="Chỉ quản trị nhóm đăng tin">📣 Chỉ quản trị đăng</span>' : '') + (c.archived ? ' · <b class="c49-arch">Đã lưu trữ</b>' : '');
    el.innerHTML = '<button class="c49-ib c49-back" data-act="back" aria-label="Danh sách">' + ic('back') + '</button>' + chAvatar(c, 44) +
      '<div class="c49-head-t"><h3>' + E(chName(c)) + '</h3><p>' + sub + '<button class="c49-tagbtn" data-act="chlabels" title="Gắn thẻ phân loại">' + ((c.labels || []).length ? (c.labels || []).map(labelOf).filter(Boolean).map(function (l) { return '<i class="c49-lbl" style="--c:' + E(l.color) + '"></i>' + E(l.name); }).join(' ') : ic('tag')) + '</button><span class="c49-typing" id="c49-typing"></span></p></div><div class="c49-head-a">' +
      '<button class="c49-ib" data-act="panel" data-id="search" title="Tìm trong nhóm">' + ic('search') + '</button>' +
      (S.ai ? '<button class="c49-ib c49-aib" data-act="ai" title="AI tóm tắt trao đổi">' + ic('sparkle') + '</button>' : '') +
      (c.kind !== 'dm' && (['owner', 'admin'].indexOf(c.role) >= 0 || c.kind === 'group' || /^(admin|bod)$/.test(ME().role)) ? '<button class="c49-ib" data-act="addmem" title="Thêm thành viên">' + ic('usersplus') + '</button>' : '') +
      '<button class="c49-ib' + (S.panel === 'info' ? ' on' : '') + '" data-act="panel" data-id="info" title="Thông tin ' + (c.kind === 'dm' ? 'hội thoại' : 'nhóm') + ' – ảnh, file, link đã gửi">' + ic('panel') + '</button>' +
      '<button class="c49-ib" data-act="more" title="Thêm">' + ic('dots') + '</button></div>' +
      '<nav class="c49-tabs">' + tabs(c).map(function (t) { return t[2] ? '<a href="' + E(t[2]) + '" target="_blank" rel="noopener noreferrer">' + t[1] + '</a>' : '<button class="' + (S.tab === t[0] ? 'on' : '') + '" data-act="tab" data-id="' + t[0] + '">' + t[1] + '</button>'; }).join('') +
      (c.kind !== 'dm' && ['owner', 'admin'].indexOf(c.role) >= 0 || (c.kind !== 'dm' && /^(admin|bod)$/.test(ME().role)) ? '<button class="c49-tabadd" data-act="addtab" title="Thêm tab link (Drive, Miro, Base…)">＋</button>' : '') + '</nav>';
    paintTyping();
  }
  function paintTab() {
    var w = document.getElementById('c49-tabwrap'), c = chById(S.cur); if (!w || !c) return;
    if (S.tab === 'chat') {
      w.innerHTML = '<div class="c49-pinbar" id="c49-pinbar"></div><div class="c49-msgs" id="c49-msgs"></div><button class="c49-jump" id="c49-jump" data-act="bottom" style="display:none"></button>' + composerHtml('main', c);
      loadPinBar(c);
      bindComposer('main'); loadIfNeeded(c);
    } else if (S.tab === 'pins') { w.innerHTML = '<div class="c49-pane" id="c49-pane"><p class="c49-empty">Đang tải…</p></div>'; loadPins(); }
    else if (S.tab === 'files') { w.innerHTML = '<div class="c49-pane" id="c49-pane"><p class="c49-empty">Đang tải…</p></div>'; loadFiles(); }
    else if (S.tab === 'project') { w.innerHTML = '<div class="c49-pane">' + projectPane(c) + '</div>'; }
    else if (S.tab === 'tasks') { w.innerHTML = '<div class="c49-pane">' + tasksPane(c) + '</div>'; }
  }
  function loadIfNeeded(c) {
    var M = S.m[c.id];
    if (M && M.loaded) { paintMsgs(S.scroll[c.id] && !S.scroll[c.id].bottom ? 'restore' : 'bottom'); return; }
    var box = document.getElementById('c49-msgs'); if (box) box.innerHTML = '<div class="c49-spin"></div>';
    api('/api/chat/channels/' + c.id + '/messages?limit=40').then(function (r) {
      if (!r.ok) return;
      S.m[c.id] = { list: r.data.messages, more: r.data.more, loaded: true, firstUnread: c.unread ? (c.lastReadId || 0) : null };
      if (S.cur !== c.id) return;
      paintMsgs(S.m[c.id].firstUnread != null ? 'unread' : 'bottom'); markRead();
    });
  }
  function loadOlder() {
    var c = chById(S.cur), M = c && S.m[c.id]; if (!M || !M.more || M.busy || !M.list.length) return;
    M.busy = true; var box = document.getElementById('c49-msgs'), h0 = box ? box.scrollHeight : 0, t0 = box ? box.scrollTop : 0;
    api('/api/chat/channels/' + c.id + '/messages?limit=40&before=' + M.list[0].id).then(function (r) {
      M.busy = false; if (!r.ok) return;
      M.list = r.data.messages.concat(M.list); M.more = r.data.more;
      paintMsgs(false); var b = document.getElementById('c49-msgs'); if (b) b.scrollTop = b.scrollHeight - h0 + t0;
    });
  }
  function atBottom() { var b = document.getElementById('c49-msgs'); return !b || b.scrollHeight - b.scrollTop - b.clientHeight < 80; }
  function msgHtml(m, prev, c, ctx) {
    ctx = ctx || {};
    if (m.kind === 'system' && !m.userId) return '<div class="c49-sys" data-id="' + m.id + '"><span>' + (m.meta && m.meta.icon && !/^\p{Extended_Pictographic}/u.test(m.text) ? ic(m.meta.icon) : '') + fmt(m.text) + '</span><time>' + hhmm(m.createdAt) + '</time></div>';
    if (m.kind === 'celebrate') return '<div class="c49-cele" data-id="' + m.id + '"><div class="c49-cele-in"><span class="c49-cele-ic">🏆</span><div class="c49-cele-t">' + fmt(m.text) + '</div>' + filesHtml(m.files) + reactsHtml(m) + '<div class="c49-cele-f"><time>' + hhmm(m.createdAt) + '</time>' + toolsMini(m) + '</div></div></div>';
    // V5.1 · bố cục kiểu Zalo: tin của mình nằm bên phải (không ảnh đại diện / tên), tin người khác bên trái. ctx.flat (danh sách ghim) giữ 1 phía.
    var own = m.userId === S.me, mine = own && !ctx.flat, p = person(m.userId), stk = m.kind === 'sticker' && !m.deletedAt;
    var compact = !ctx.thread && prev && prev.userId === m.userId && (prev.kind === 'text' || prev.kind === 'sticker') && !prev.threadId === !m.threadId && (new Date(m.createdAt) - new Date(prev.createdAt) < 5 * 60e3) && dayKey(prev.createdAt) === dayKey(m.createdAt);
    var x = X(), head = !m.deletedAt && x.head ? x.head(m, ctx) : '', tail = !m.deletedAt && x.after ? x.after(m, ctx) : '', chk = x.check && !ctx.flat ? x.check(m, ctx) : '';
    var body = m.deletedAt ? '<div class="c49-bub del"><i>Tin nhắn đã bị xoá</i></div>' : head + (stk ? stickerHtml(m.meta && m.meta.sticker) :
      (m.root && m.alsoChannel && !ctx.thread ? '<button class="c49-quote" data-act="thread" data-id="' + m.root.id + '" data-ch="' + m.channelId + '">↪ Trả lời chủ đề của ' + E(person(m.root.userId).name) + ': ' + E(m.root.text.slice(0, 80)) + '</button>' : '') +
      (S.editing === m.id ? '<div class="c49-edit"><textarea id="c49-edit">' + E(plainEdit(m.text)) + '</textarea><div><button class="ghost" data-act="canceledit">Huỷ</button><button class="btn" data-act="saveedit" data-id="' + m.id + '">Lưu</button></div></div>' :
        (m.text ? '<div class="c49-bub' + (own ? ' mine' : '') + (/^\p{Extended_Pictographic}{1,3}$/u.test(m.text.trim()) ? ' big' : '') + '">' + fmt(m.text) + (m.editedAt ? ' <small class="c49-edited">(đã sửa)</small>' : '') + '</div>' : '')) +
      filesHtml(m.files) + linkCards(m.text)) + tail;
    var thread = !ctx.thread && m.replyCount ? '<button class="c49-thr" data-act="thread" data-id="' + m.id + '" data-ch="' + m.channelId + '">' + (m.replyUsers || []).slice(0, 3).map(function (u) { return G.avatarHtml(person(u), 20); }).join('') + '<b>↩ ' + m.replyCount + ' câu trả lời</b><span>' + ago(m.lastReplyAt) + '</span></button>' : '';
    var seen = !ctx.thread && c && c.kind === 'dm' && mine && ctx.lastMine && c.seenId >= m.id && c.dmUserId !== S.me ? '<div class="c49-seen">✓✓ Đã xem</div>' : '';
    var cls = (compact ? ' compact' : '') + (m.pinnedAt ? ' pinned' : '') + (stk ? ' stk' : '') + (S.flags && S.flags[m.id] ? ' c54-flagged' : '') + (S.sel && S.sel[m.id] ? ' c54-picked' : '') + (S.selMsg === m.id ? ' c54-on' : '');
    var flagMark = S.flags && S.flags[m.id] && !m.deletedAt ? '<span class="c54-flagmark" title="Đã gắn cờ">' + (x.icon ? x.icon('flag') : '⚑') + '</span>' : '';
    if (mine) return '<div class="c49-msg mine' + cls + '" data-id="' + m.id + '">' + chk + '<div class="c49-mb" title="' + E(new Date(m.createdAt).toLocaleString('vi-VN')) + '">' +
      (compact && !flagMark ? '' : '<div class="c49-meta">' + flagMark + (m.pinnedAt ? '<span class="c49-pinmark">' + ic('pin') + ' Đã ghim</span>' : '') + '<time>' + hhmm(m.createdAt) + '</time></div>') +
      body + reactsHtml(m) + thread + seen + '</div>' + (m.deletedAt ? '' : toolsHtml(m, ctx)) + '</div>';
    return '<div class="c49-msg' + cls + ((m.mentions || []).indexOf(S.me) >= 0 ? ' tome' : '') + '" data-id="' + m.id + '">' + chk +
      '<div class="c49-gut">' + (compact ? '<time>' + hhmm(m.createdAt) + '</time>' : '<button data-act="person" data-id="' + m.userId + '" class="c49-avbtn">' + G.avatarHtml(p, 38, { dot: true, online: !!S.online[m.userId] }) + '</button>') + '</div>' +
      '<div class="c49-mb">' + (compact ? '' : '<div class="c49-meta"><b data-act="person" data-id="' + m.userId + '">' + E(p.name) + '</b>' + (p.statusText ? '<span class="c49-st">' + E(p.statusText) + '</span>' : p.title ? '<span class="c49-st">' + E(p.title) + '</span>' : '') + '<time>' + hhmm(m.createdAt) + '</time>' + (m.pinnedAt ? '<span class="c49-pinmark">' + ic('pin') + ' Đã ghim</span>' : '') + flagMark + '</div>') + (compact && flagMark ? '<div class="c49-meta">' + flagMark + '</div>' : '') +
      body + reactsHtml(m) + thread + seen + '</div>' + (m.deletedAt ? '' : toolsHtml(m, ctx)) + '</div>';
  }
  function plainEdit(t) { return String(t || ''); }
  function reactsHtml(m) {
    var r = m.reactions || {}, k = Object.keys(r); if (m.deletedAt || m.kind === 'system' || m.kind === 'sys') return '';
    return '<div class="c49-reacts' + (k.length ? '' : ' c521-empty') + '">' + k.map(function (e) { var u = r[e], mine = u.indexOf(S.me) >= 0; return '<button class="' + (mine ? 'mine' : '') + '" data-act="' + (X().act ? 'x_reactors' : 'react') + '" data-id="' + m.id + '" data-e="' + E(e) + '" title="' + E(u.map(function (id) { return person(id).name; }).join(', ')) + '">' + e + ' <b>' + u.length + '</b></button>'; }).join('') + '<button class="add" data-act="emojis" data-id="' + m.id + '" title="Thả cảm xúc">' + ic('heartO') + '</button></div>';
  }
  function toolsMini(m) { return '<span class="c49-tools mini"><button data-act="emojis" data-id="' + m.id + '" title="Thả cảm xúc">😊</button><button data-act="thread" data-id="' + m.id + '" data-ch="' + m.channelId + '" title="Trả lời chủ đề">↩</button></span>'; }
  function toolsHtml(m, ctx) {
    if (X().tools) return X().tools(m, ctx);
    return '<div class="c49-tools"><button data-act="emojis" data-id="' + m.id + '" title="Thả cảm xúc">' + ic('smile') + '</button>' + (!ctx.thread ? '<button data-act="thread" data-id="' + m.id + '" data-ch="' + m.channelId + '" title="Trả lời theo chủ đề">' + ic('reply') + '</button>' : '') +
      '<button data-act="msgmenu" data-id="' + m.id + '" data-thread="' + (ctx.thread ? 1 : 0) + '" title="Thêm">' + ic('dots') + '</button></div>';
  }
  function paintMsgs(mode, keepNew) {
    var box = document.getElementById('c49-msgs'), c = chById(S.cur); if (!box || !c) return;
    var M = S.m[c.id]; if (!M) return;
    var prevTop = box.scrollTop, prevH = box.scrollHeight, wasBottom = atBottom();
    var out = [], prev = null, fu = M.firstUnread, unreadMark = false;
    var lastMine = 0; M.list.forEach(function (m) { if (m.userId === S.me) lastMine = m.id; });
    if (M.more) out.push('<div class="c49-more"><button data-act="older">Xem tin cũ hơn</button></div>');
    else out.push('<div class="c49-start">' + chAvatar(c, 64) + '<h3>' + E(chName(c)) + '</h3><p>' + E(c.description || (c.kind === 'dm' ? 'Bắt đầu cuộc trò chuyện riêng.' : 'Đây là khởi đầu của nhóm.')) + '</p></div>');
    M.list.forEach(function (m) {
      if (!prev || dayKey(prev.createdAt) !== dayKey(m.createdAt)) { out.push('<div class="c49-day"><span>' + dayLabel(m.createdAt) + '</span></div>'); prev = null; }
      if (fu != null && !unreadMark && m.id > fu && m.userId !== S.me) { out.push('<div class="c49-new" id="c49-newmark"><span>Mới</span></div>'); unreadMark = true; }
      out.push(msgHtml(m, prev, c, { lastMine: m.id === lastMine })); prev = m;
    });
    box.innerHTML = out.join('');
    resolveRefs(box);
    if (mode === 'bottom' || (mode === true && wasBottom)) box.scrollTop = box.scrollHeight;
    else if (mode === 'unread') { var nm = document.getElementById('c49-newmark'); if (nm) box.scrollTop = nm.offsetTop - 60; else box.scrollTop = box.scrollHeight; }
    else if (mode === 'restore' && S.scroll[c.id]) box.scrollTop = S.scroll[c.id].top;
    else if (mode === true || mode === false) box.scrollTop = prevTop + (mode === false ? 0 : 0) + (box.scrollHeight - prevH) * 0;
    if (S.hl) { var h = box.querySelector('.c49-msg[data-id="' + S.hl + '"], .c49-sys[data-id="' + S.hl + '"]'); if (h) { h.classList.add('hl'); h.scrollIntoView({ block: 'center' }); } S.hl = null; }
    jumpBtn(keepNew);
    box.querySelectorAll('img').forEach(function (im) { if (!im.complete) im.addEventListener('load', function () { if (S._stick) box.scrollTop = box.scrollHeight; }, { once: true }); });
    S._stick = mode === 'bottom' || mode === 'unread' && !document.getElementById('c49-newmark');
  }
  function jumpBtn(hasNew) {
    var j = document.getElementById('c49-jump'), c = chById(S.cur); if (!j || !c) return;
    if (atBottom()) { j.style.display = 'none'; S._newCount = 0; return; }
    if (hasNew) S._newCount = (S._newCount || 0) + 1;
    j.style.display = ''; j.innerHTML = '⌄ ' + (S._newCount ? S._newCount + ' tin nhắn mới' : 'Tin mới nhất');
  }
  var readT = null;
  function markRead() {
    clearTimeout(readT);
    readT = setTimeout(function () {
      var c = chById(S.cur), M = c && S.m[c.id]; if (!c || !M || document.visibilityState !== 'visible' || page !== 'chat') return;
      var last = M.list.length ? M.list[M.list.length - 1].id : 0;
      if (c.unread || c.mentions || last > (c.lastReadId || 0)) { c.unread = 0; c.mentions = 0; c.lastReadId = last; G.api('/api/chat/channels/' + c.id + '/read', { method: 'POST', body: { lastId: last } }); paintList(); badge(); }
    }, 500);
  }
  function paintTyping() {
    var el = document.getElementById('c49-typing'); if (!el) return;
    var k = S.cur, now = Date.now(), who = Object.keys(S.typing[k] || {}).filter(function (u) { return now - S.typing[k][u] < 5000 && Number(u) !== S.me; });
    el.textContent = who.length ? ' · ' + who.map(function (u) { return person(u).name.split(' ').slice(-1)[0]; }).join(', ') + ' đang soạn tin…' : '';
    var t = document.getElementById('c49-ttyping'); if (t && S.th) { var tk = 't' + S.th.root.id, tw = Object.keys(S.typing[tk] || {}).filter(function (u) { return now - S.typing[tk][u] < 5000 && Number(u) !== S.me; }); t.textContent = tw.length ? tw.map(function (u) { return person(u).name.split(' ').slice(-1)[0]; }).join(', ') + ' đang soạn…' : ''; }
  }

  // ---- khung soạn tin
  function canPost(c, thread) { return !c.archived && (thread || c.postMode !== 'admins' || ['owner', 'admin'].indexOf(c.role) >= 0 || /^(admin|bod)$/.test(ME().role)); }
  function composerHtml(where, c) {
    var key = where === 'main' ? c.id : 't' + S.th.root.id;
    if (!canPost(c, where !== 'main')) return '<div class="c49-locked">' + (c.archived ? 'Nhóm đã lưu trữ – chỉ xem lại tin cũ.' : '📣 Nhóm này chỉ quản trị nhóm được đăng tin. Anh/chị có thể thả cảm xúc hoặc trả lời theo chủ đề.') + '</div>';
    var att = S.att[key] || [];
    return '<div class="c49-comp" data-where="' + where + '">' + (att.length ? '<div class="c49-atts">' + att.map(function (a, i) { return '<span class="c49-att' + (a.busy ? ' busy' : '') + '">' + (a.preview ? '<img src="' + a.preview + '" alt="">' : '📎') + '<b>' + E(a.name) + '</b>' + (a.busy ? '<i>đang tải…</i>' : '<button data-act="rmatt" data-w="' + where + '" data-id="' + i + '">✕</button>') + '</span>'; }).join('') + '</div>' : '') +
      '<div class="c49-suggest" id="c49-sug-' + where + '"></div>' + (X().bar ? X().bar(where, key) : '') +
      '<textarea id="c49-in-' + where + '" rows="1" placeholder="' + E(where === 'main' ? 'Nhắn tới ' + chName(c) : 'Trả lời chủ đề…') + '">' + E(S.drafts[key] || '') + '</textarea>' +
      '<div class="c49-cbar"><button data-act="attach" data-w="' + where + '" title="Đính kèm ảnh / tệp (tối đa 25 MB)">' + ic('clip') + '</button><button data-act="cemoji" data-w="' + where + '" title="Biểu tượng cảm xúc (emoji)">' + ic('smile') + '</button><button data-act="csticker" data-w="' + where + '" title="Gửi sticker">' + ic('sticker') + '</button><button data-act="ins" data-w="' + where + '" data-v="@" title="Nhắc tên">' + ic('at') + '</button><button data-act="ins" data-w="' + where + '" data-v="#" title="Gắn Dự án / Task">' + ic('hash') + '</button>' +
      (where === 'thread' ? '<label class="c49-also"><input type="checkbox" id="c49-also"' + (S.alsoCh ? ' checked' : '') + '> Gửi kèm vào nhóm</label>' : '<span class="c49-hint">' + (coarse ? '' : 'Enter gửi · Shift+Enter xuống dòng') + '</span>') +
      '<button class="c49-send" data-act="send" data-w="' + where + '" title="Gửi">' + ic('send') + '</button></div></div>';
  }
  function keyOf(where) { return where === 'main' ? S.cur : 't' + (S.th && S.th.root.id); }
  function bindComposer(where) {
    var ta = document.getElementById('c49-in-' + where); if (!ta) return;
    var grow = function () { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 200) + 'px'; };
    grow();
    ta.addEventListener('input', function (e) { if (X().input) X().input(e, ta, where); S.drafts[keyOf(where)] = ta.value; grow(); suggest(where); typingPing(where); });
    ta.addEventListener('keydown', function (e) {
      var sg = document.getElementById('c49-sug-' + where);
      if (X().keydown && !(sg && sg.classList.contains('on')) && X().keydown(e, ta, where)) { S.drafts[keyOf(where)] = ta.value; grow(); return; }
      if (sg && sg.classList.contains('on')) {
        var items = sg.querySelectorAll('button'), i = [].indexOf.call(items, sg.querySelector('.on'));
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (items[i]) items[i].classList.remove('on'); i = (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items[i].classList.add('on'); items[i].scrollIntoView({ block: 'nearest' }); return; }
        if ((e.key === 'Enter' || e.key === 'Tab') && items[i]) { e.preventDefault(); items[i].click(); return; }
        if (e.key === 'Escape') { sg.classList.remove('on'); return; }
      }
      if (e.key === 'Enter' && !e.shiftKey && !coarse && !e.isComposing) { e.preventDefault(); send(where); }
      if (e.key === 'ArrowUp' && !ta.value && where === 'main') { var M = S.m[S.cur], mine = M && M.list.slice().reverse().find(function (m) { return m.userId === S.me && !m.deletedAt && m.kind === 'text'; }); if (mine) { e.preventDefault(); S.editing = mine.id; paintMsgs(true); } }
    });
    ta.addEventListener('paste', function (e) { var f = [].slice.call((e.clipboardData || {}).files || []); if (f.length) { e.preventDefault(); attach(where, f); } });
    if (!coarse && where === 'main' && !S.editing && (!document.activeElement || document.activeElement === document.body || document.activeElement.id === 'c49-in-main' || document.activeElement.closest('.c49-list'))) setTimeout(function () { if (document.activeElement && document.activeElement.id === 'c49-q') return; ta.focus(); }, 0);
  }
  var lastTyping = 0;
  function typingPing(where) { if (Date.now() - lastTyping < 3000) return; lastTyping = Date.now(); G.api('/api/chat/channels/' + S.cur + '/typing', { method: 'POST', body: { threadId: where === 'thread' && S.th ? S.th.root.id : null } }); }
  function suggest(where) {
    var ta = document.getElementById('c49-in-' + where), sg = document.getElementById('c49-sug-' + where); if (!ta || !sg) return;
    var before = ta.value.slice(0, ta.selectionStart), m = /(^|[\s(])([@#])([^\s@#]{0,30})$/.exec(before);
    if (!m) { sg.classList.remove('on'); sg.innerHTML = ''; return; }
    var q = fold(m[3]), at = m[2] === '@', c = chById(S.cur);
    var pick = function (items) {
      sg.innerHTML = items.length ? items.join('') : '<p>' + (at ? 'Không có thành viên phù hợp' : 'Không tìm thấy Dự án / Task (theo quyền của anh/chị)') + '</p>';
      sg.classList.add('on'); var f = sg.querySelector('button'); if (f) f.classList.add('on');
    };
    if (at) {
      var ids = (S.members[c.id] || null);
      var list = Object.keys(S.people).map(function (k) { return S.people[k]; }).filter(function (p) { return p.id !== S.me && (!ids || ids.indexOf(p.id) >= 0) && (!q || fold(p.name + ' ' + p.username).indexOf(q) >= 0); }).slice(0, 8);
      if (!ids && c.kind !== 'dm') loadMembers(c.id, function () { suggest(where); });
      var items = list.map(function (p) { return '<button data-act="pick" data-w="' + where + '" data-t="' + E('@[' + p.name + '](u:' + p.id + ')') + '" data-d="' + E('@' + p.name) + '">' + G.avatarHtml(p, 26) + '<b>' + E(p.name) + '</b><small>' + E(p.title || '') + '</small></button>'; });
      if (c.kind !== 'dm' && (!q || 'tat ca all'.indexOf(q) >= 0) && (c.kind !== 'company' || ['owner', 'admin'].indexOf(c.role) >= 0 || /^(admin|bod)$/.test(ME().role))) items.unshift('<button data-act="pick" data-w="' + where + '" data-t="@[Tất cả](all)" data-d="@Tất cả"><span class="g49-av" style="width:26px;height:26px;background:#fde68a;color:#92400e;font-size:11px"><b>ALL</b></span><b>Tất cả</b><small>Nhắc mọi thành viên nhóm</small></button>');
      pick(items);
    } else {
      clearTimeout(S._rs); S._rs = setTimeout(function () {
        api('/api/chat/ref-search?q=' + encodeURIComponent(m[3]) + '&channel=' + c.id, { quiet: true }).then(function (r) {
          if (!r.ok) return;
          pick(r.data.items.map(function (x) { S.refs[x.type + ':' + x.id] = S.refs[x.type + ':' + x.id] || x; return '<button data-act="pick" data-w="' + where + '" data-t="' + E('#[' + x.title + '](' + x.type + ':' + x.id + ')') + '" data-d="' + E('#' + x.title) + '"><span class="c49-ref-ic">' + ic(x.type === 'task' ? 'checklist' : 'briefcase') + '</span><b>' + E(x.title) + '</b><small>' + E([x.code, x.statusLabel, x.assignee].filter(Boolean).join(' · ')) + '</small></button>'; }));
        });
      }, 160);
    }
  }
  function pickToken(where, token, display) {
    var ta = document.getElementById('c49-in-' + where); if (!ta) return;
    var k = keyOf(where), pos = ta.selectionStart, before = ta.value.slice(0, pos), after = ta.value.slice(pos);
    before = before.replace(/([@#])([^\s@#]{0,30})$/, '') + display + ' ';
    ta.value = before + after; ta.selectionStart = ta.selectionEnd = before.length; ta.focus();
    (S.tokens[k] = S.tokens[k] || []).push({ d: display, t: token });
    S.drafts[k] = ta.value; var sg = document.getElementById('c49-sug-' + where); sg.classList.remove('on'); sg.innerHTML = '';
  }
  function encode(where, text) {
    var toks = (S.tokens[keyOf(where)] || []).slice().sort(function (a, b) { return b.d.length - a.d.length; });
    var out = text, used = [];
    toks.forEach(function (t) { var i = out.indexOf(t.d); while (i >= 0) { var ph = '\u0000' + used.length + '\u0000'; used.push(t.t); out = out.slice(0, i) + ph + out.slice(i + t.d.length); i = out.indexOf(t.d); } });
    return out.replace(/\u0000(\d+)\u0000/g, function (m, n) { return used[Number(n)]; });
  }
  function send(where) {
    var ta = document.getElementById('c49-in-' + where), c = chById(S.cur); if (!ta || !c) return;
    var k = keyOf(where), att = (S.att[k] || []);
    if (att.some(function (a) { return a.busy; })) { notice('Đang tải tệp lên – chờ chút rồi gửi'); return; }
    var text = encode(where, ta.value.replace(/\s+$/, '')), files = att.map(function (a) { return a.id; });
    if (!text.trim() && !files.length) return;
    var body = { text: text, files: files }, rp = S.replyTo && S.replyTo[k];
    if (rp) body.replyTo = rp.id; // V5.4 · trả lời (trích dẫn) một tin
    if (where === 'thread') { body.threadId = S.th.root.id; var al = document.getElementById('c49-also'); body.alsoChannel = !!(al && al.checked); }
    ta.value = ''; S.drafts[k] = ''; S.tokens[k] = []; S.att[k] = []; ta.style.height = 'auto';
    if (rp) delete S.replyTo[k];
    var btn = document.querySelector('.c49-comp[data-where="' + where + '"] .c49-send'); if (btn) btn.disabled = true;
    api('/api/chat/channels/' + c.id + '/messages', { method: 'POST', body: body }).then(function (r) {
      if (btn) btn.disabled = false;
      if (!r.ok) { ta.value = plainTok(text); S.drafts[k] = ta.value; if (rp) { S.replyTo[k] = rp; refreshComposer(where); } return; }
      delivered(where, body, r.data.message, c);
      if (att.length || rp) refreshComposer(where);
    });
  }
  function delivered(where, body, m, c) {
    if (where === 'main' || body.alsoChannel) { if (addMsg(m)) paintMsgs('bottom'); }
    if (where === 'thread' && S.th && !S.th.replies.some(function (x) { return x.id === m.id; })) { S.th.replies.push(m); paintThread('bottom'); }
    if (where === 'main' || body.alsoChannel) { c.last = { id: m.id, userId: S.me, kind: m.kind, text: preview(m).slice(0, 140), files: (m.files || []).length, at: m.createdAt }; c.lastAt = m.createdAt; c.lastReadId = Math.max(c.lastReadId || 0, m.id); }
    paintList();
  }
  // V5.1 · gửi sticker (máy chủ chỉ nhận mã thuộc bộ sticker)
  function sendSticker(where, code) {
    var c = chById(S.cur); if (!c || !STK[code]) return;
    if (!canPost(c, where !== 'main')) { notice('Anh/chị không đăng được tin trong nhóm này'); return; }
    var body = { sticker: code }, sk = keyOf(where);
    if (S.replyTo && S.replyTo[sk]) { body.replyTo = S.replyTo[sk].id; delete S.replyTo[sk]; refreshComposer(where); }
    if (where === 'thread') { if (!S.th) return; body.threadId = S.th.root.id; var al = document.getElementById('c49-also'); body.alsoChannel = !!(al && al.checked); }
    pushRecent('stk', code);
    api('/api/chat/channels/' + c.id + '/messages', { method: 'POST', body: body }).then(function (r) { if (r.ok) delivered(where, body, r.data.message, c); });
  }
  function refreshComposer(where) {
    var old = document.querySelector('.c49-comp[data-where="' + where + '"]'), c = chById(S.cur); if (!old || !c) return;
    var tmp = document.createElement('div'); tmp.innerHTML = composerHtml(where, c); old.replaceWith(tmp.firstChild); bindComposer(where);
    var ta = document.getElementById('c49-in-' + where); if (ta && !coarse) ta.focus();
  }
  // ---- tệp đính kèm: ảnh lớn được thu nhỏ còn cạnh dài 2560px trước khi tải lên
  function shrink(f) {
    return new Promise(function (res) {
      if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 1.2 * 1048576) return res(f);
      var u = URL.createObjectURL(f), im = new Image();
      im.onload = function () { var k = Math.min(1, 2560 / Math.max(im.width, im.height)); var cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u);
        cv.toBlob(function (b) { if (!b || b.size >= f.size) return res(f); res(new File([b], f.name.replace(/\.(png|webp)$/i, '.jpg'), { type: 'image/jpeg' })); }, 'image/jpeg', 0.86); };
      im.onerror = function () { URL.revokeObjectURL(u); res(f); }; im.src = u;
    });
  }
  function attach(where, files) {
    var k = keyOf(where); S.att[k] = S.att[k] || [];
    files.slice(0, 10 - S.att[k].length).forEach(function (f0) {
      if (f0.size > 25 * 1048576) { notice('"' + f0.name + '" quá 25 MB'); return; }
      var a = { name: f0.name || 'anh-dan.png', busy: true, preview: /^image\//.test(f0.type) ? URL.createObjectURL(f0) : '' }; S.att[k].push(a); refreshComposer(where);
      shrink(f0).then(function (f) {
        var name = f.name || ('anh-' + Date.now() + '.png');
        return fetch('/api/files?ref=chat&name=' + encodeURIComponent(name), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: f }).then(function (r) { return r.json(); });
      }).then(function (d) {
        a.busy = false; if (!d || !d.ok) { S.att[k] = S.att[k].filter(function (x) { return x !== a; }); notice((d && d.error) || 'Không tải được tệp'); } else { a.id = d.file.id; a.name = d.file.name; }
        refreshComposer(where);
      }).catch(function () { S.att[k] = S.att[k].filter(function (x) { return x !== a; }); notice('Mất kết nối khi tải tệp'); refreshComposer(where); });
    });
  }

  // ---- cột 3: chủ đề / thông tin / tìm kiếm / AI
  function openPanel(p) { S.panel = p; var r = root(); if (r) r.classList.toggle('has-panel', !!p); paintSide(); }
  function paintSide() {
    var el = document.getElementById('c49-side'); if (!el) return;
    var c = chById(S.cur);
    if (!S.panel || !c) { el.innerHTML = ''; return; }
    if (S.panel === 'thread') { el.innerHTML = '<div class="c49-sh"><h3>Chủ đề</h3><span><button class="c49-ib" data-act="followthread" title="Theo dõi / bỏ theo dõi">' + ic('bell') + '</button>' + (S.ai ? '<button class="c49-ib c49-aib" data-act="aithread" title="AI tóm tắt chủ đề">✦</button>' : '') + '<button class="c49-ib" data-act="closepanel">✕</button></span></div><div class="c49-thbox" id="c49-th"></div><div id="c49-thcomp"></div>'; paintThread('bottom'); return; }
    if (S.panel === 'info') { el.innerHTML = '<div class="c49-sh center"><h3>Thông tin ' + (c.kind === 'dm' ? 'hội thoại' : 'nhóm') + '</h3><button class="c49-ib" data-act="closepanel">✕</button></div><div class="c49-pane c49-infopane" id="c49-info">' + infoHtml(c) + '</div>'; loadInfo(c); return; }
    if (S.panel === 'search') { el.innerHTML = '<div class="c49-sh"><h3>Tìm trong nhóm</h3><button class="c49-ib" data-act="closepanel">✕</button></div><div class="c49-pane"><label class="c49-search light">' + ic('search') + '<input id="c49-sq" placeholder="Gõ có dấu hoặc không dấu…" value="' + E(S.sq || '') + '"></label><label class="c49-all"><input type="checkbox" id="c49-sall"' + (S.sall ? ' checked' : '') + '> Tìm trong mọi nhóm</label><div id="c49-sres">' + searchRes() + '</div></div>'; var si = document.getElementById('c49-sq'); si.focus(); si.oninput = function () { S.sq = si.value; clearTimeout(S._sq); S._sq = setTimeout(doSearch, 250); }; document.getElementById('c49-sall').onchange = function (e) { S.sall = e.target.checked; doSearch(); }; return; }
    if (S.panel === 'ai') { el.innerHTML = '<div class="c49-sh"><h3>✦ AI tóm tắt</h3><button class="c49-ib" data-act="closepanel">✕</button></div><div class="c49-pane" id="c49-ai">' + aiHtml() + '</div>'; return; }
  }
  function loadThread(id, quiet) {
    return api('/api/chat/messages/' + id + '/thread', { quiet: quiet }).then(function (r) {
      if (!r.ok) return; S.th = { root: r.data.root, replies: r.data.replies, following: r.data.following };
      if (S.panel === 'thread') paintThread('bottom');
      G.api('/api/chat/messages/' + id + '/thread-read', { method: 'POST', body: {} });
      if (S.threads) S.threads.forEach(function (t) { if (t.id === id) t.unread = 0; });
    });
  }
  function paintThread(mode) {
    var box = document.getElementById('c49-th'), c = chById(S.cur); if (!box || !c) return;
    if (!S.th) { box.innerHTML = '<div class="c49-spin"></div>'; return; }
    var t = S.th, prev = null, wasB = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.innerHTML = '<div class="c49-throot">' + msgHtml(t.root, null, c, { thread: true }) + '</div><div class="c49-thsep">' + (t.replies.length ? t.replies.length + ' phản hồi trong chủ đề' : 'Chưa có phản hồi') + '</div>' +
      t.replies.map(function (m) { var h = msgHtml(m, prev, c, { thread: true }); prev = m; return h; }).join('') + '<div class="c49-ttyping" id="c49-ttyping"></div>';
    resolveRefs(box);
    if (mode === 'bottom' || wasB) box.scrollTop = box.scrollHeight;
    if (S.thHl) { var th = box.querySelector('.c49-msg[data-id="' + S.thHl + '"]'); if (th) { th.classList.add('hl'); th.scrollIntoView({ block: 'center' }); S.thHl = null; } }
    var cp = document.getElementById('c49-thcomp');
    if (cp && !cp.querySelector('.c49-comp')) { cp.innerHTML = composerHtml('thread', c); bindComposer('thread'); var ta = document.getElementById('c49-in-thread'); if (ta && !coarse) ta.focus(); }
  }
  function loadMembers(id, cb) {
    api('/api/chat/channels/' + id + '/members', { quiet: true }).then(function (r) { if (!r.ok) return; S.members[id] = r.data.members.map(function (m) { return m.id; }); S.memberRows = S.memberRows || {}; S.memberRows[id] = r.data.members; if (cb) cb(); });
  }
  function doSearch() {
    var q = (S.sq || '').trim(); if (q.length < 2) { S.search = null; var b = document.getElementById('c49-sres'); if (b) b.innerHTML = searchRes(); return; }
    api('/api/chat/search?q=' + encodeURIComponent(q) + (S.sall ? '' : '&channel=' + S.cur), { quiet: true }).then(function (r) { if (!r.ok) return; S.search = r.data.results; var b = document.getElementById('c49-sres'); if (b) b.innerHTML = searchRes(); });
  }
  function searchRes() {
    if (!S.search) return '<p class="c49-empty">Tìm theo nội dung, tên tệp. VD: "mat dung" ra "mặt đứng".</p>';
    if (!S.search.length) return '<p class="c49-empty">Không có kết quả.</p>';
    return S.search.map(function (m) { var c = chById(m.channelId) || {}; return '<button class="c49-sr" data-act="jump" data-id="' + m.id + '" data-ch="' + m.channelId + '" data-t="' + (m.threadId || '') + '">' + G.avatarHtml(person(m.userId), 28) + '<span><b>' + E(m.userId ? person(m.userId).name : 'Hệ thống') + '</b>' + (S.sall ? ' · ' + E(chName(c)) : '') + ' <time>' + ago(m.createdAt) + '</time><small>' + E(preview(m).slice(0, 160)) + '</small></span></button>'; }).join('');
  }
  function aiHtml() {
    var a = S.ai_res; if (!a) return '<div class="c49-spin"></div><p class="c49-empty">AI đang đọc trao đổi…</p>';
    if (a.error) return '<p class="c49-empty">' + E(a.error) + '</p>';
    return '<div class="c49-ai"><p class="c49-muted">Tóm tắt ' + a.count + ' tin nhắn</p><p>' + E(a.summary) + '</p>' +
      (a.decisions.length ? '<h4>Đã thống nhất</h4><ul>' + a.decisions.map(function (d) { return '<li>' + E(d) + '</li>'; }).join('') + '</ul>' : '') +
      (a.todos.length ? '<h4>Việc cần làm</h4><ul class="c49-todo">' + a.todos.map(function (t, i) { return '<li><span>' + E(t.text) + (t.assignee ? ' <em>· ' + E(t.assignee) + '</em>' : '') + (t.deadline ? ' <em>· ' + E(t.deadline) + '</em>' : '') + '</span>' + (chById(S.cur) && chById(S.cur).projectId ? '<button class="c49-link" data-act="aitask" data-id="' + i + '">＋ Task</button>' : '') + '</li>'; }).join('') + '</ul>' : '') +
      (a.openQuestions.length ? '<h4>Còn bỏ ngỏ</h4><ul>' + a.openQuestions.map(function (d) { return '<li>' + E(d) + '</li>'; }).join('') + '</ul>' : '') +
      '<button class="ghost" data-act="aipost">Đăng tóm tắt vào nhóm</button></div>';
  }
  function runAi(body) { S.ai_res = null; openPanel('ai'); api('/api/chat/ai/summary', { method: 'POST', body: body }).then(function (r) { S.ai_res = r.ok ? r.data : { error: (r.data && r.data.error) || 'AI chưa trả lời được' }; var b = document.getElementById('c49-ai'); if (b) b.innerHTML = aiHtml(); }); }

  // ---- tab Đã ghim / Tệp tin / Dự án / Task
  function loadPins() { var c = chById(S.cur); if (!c) return; api('/api/chat/channels/' + c.id + '/pins', { quiet: true }).then(function (r) { var b = document.getElementById('c49-pane'); if (!b || !r.ok || S.tab !== 'pins') return; b.innerHTML = r.data.messages.length ? '<div class="c49-pinlist">' + r.data.messages.map(function (m) { return '<div class="c49-pinitem" data-act="jump" data-id="' + m.id + '" data-ch="' + m.channelId + '">' + msgHtml(m, null, c, { thread: true, flat: true }) + '</div>'; }).join('') + '</div>' : '<p class="c49-empty">' + ic('pin') + '<br>Chưa có tin ghim. Di chuột vào tin nhắn → ⋯ → Ghim để lưu thông tin quan trọng (brief, link, quyết định…).</p>'; resolveRefs(b); }); }
  // ---- thông tin hội thoại (kiểu Zalo): bảng tin, thành viên, ảnh/video, file, link đã gửi
  function loadInfo(c) {
    var id = c.id; S.info[id] = S.info[id] || {};
    var done = function () { var i = document.getElementById('c49-info'); if (i && S.cur === id && S.panel === 'info') i.innerHTML = infoHtml(chById(id)); };
    if (c.kind !== 'dm') loadMembers(id, done);
    api('/api/chat/channels/' + id + '/files', { quiet: true }).then(function (r) { if (r.ok) { S.info[id].files = r.data.files; done(); } });
    api('/api/chat/channels/' + id + '/links', { quiet: true }).then(function (r) { if (r.ok) { S.info[id].links = r.data.links; done(); } });
    api('/api/chat/channels/' + id + '/pins', { quiet: true }).then(function (r) { if (r.ok) { S.pinsOf[id] = r.data.messages; done(); } });
  }
  function secHtml(key, title, count, body, more) {
    var open = S.sec[key] !== false;
    return '<section class="c49-isec' + (open ? ' open' : '') + '"><button class="c49-isec-h" data-act="sec" data-id="' + key + '"><b>' + title + (count != null ? ' <span>' + count + '</span>' : '') + '</b>' + ic('down') + '</button>' + (open ? '<div class="c49-isec-b">' + body + (more ? '<button class="c49-seeall" data-act="seeall" data-id="' + more + '">Xem tất cả</button>' : '') + '</div>' : '') + '</section>';
  }
  function linkRow(l) { var L = LINKS.find(function (x) { return x[0].test(l.url); }) || [0, l.host, '#64748b', ic('link')]; return '<a class="c49-lrow" href="' + E(l.url) + '" target="_blank" rel="noopener noreferrer"><span class="c49-card-ic" style="background:' + L[2] + '">' + L[3] + '</span><span><b>' + E(L[1] === l.host || !L[0] ? l.host : L[1]) + '</b><small>' + E(l.url.replace(/^https?:\/\//, '').slice(0, 70)) + '</small></span><time>' + ago(l.at) + '</time></a>'; }
  function fileRow(f) { var ext = (f.name.split('.').pop() || '').toUpperCase().slice(0, 4); return '<a class="c49-frow2" href="' + E(fileUrl(f.id, 1)) + '" target="_blank" rel="noopener"><span class="c49-file-ic e-' + E(low(ext)) + '">' + E(ext) + '</span><span><b>' + E(f.name) + '</b><small>' + size(f.size) + ' · ' + E(person(f.userId).name.split(' ').slice(-1)[0]) + '</small></span><time>' + new Date(f.at).toLocaleDateString('vi-VN') + '</time></a>'; }
  function infoHtml(c) {
    var I = S.info[c.id] || {}, rows = (S.memberRows || {})[c.id], mgr = ['owner', 'admin'].indexOf(c.role) >= 0 || /^(admin|bod)$/.test(ME().role), auto = c.refType !== '', dm = c.kind === 'dm';
    var ROLE = { owner: 'Trưởng nhóm', admin: 'Phó nhóm', member: '' };
    var files = I.files || null, imgs = files ? files.filter(isImg) : [], docs = files ? files.filter(function (f) { return !isImg(f); }) : [], links = I.links || null, pins = S.pinsOf[c.id] || [];
    var who = dm ? person(c.dmUserId) : null;
    var head = '<div class="c49-info-h">' + chAvatar(c, 76) + (mgr && !dm ? '<button class="c49-avedit" data-act="chavatar" title="Đổi ảnh nhóm">' + ic('camera') + '</button>' : '') + '<h3>' + E(chName(c)) + (mgr && !dm && !auto ? ' <button class="c49-ib" data-act="editch" title="Sửa nhóm">' + ic('edit') + '</button>' : '') + '</h3>' +
      (dm ? '<p>' + E([who.title, who.statusText].filter(Boolean).join(' · ')) + '</p>' : c.description ? '<p>' + E(c.description) + '</p>' : '') + '</div>' +
      '<div class="c49-qa"><button data-act="mute"><span>' + ic('bell') + '</span>' + (c.muted ? 'Bật thông báo' : 'Tắt thông báo') + '</button><button data-act="pinch"><span>' + ic('pin') + '</span>' + (c.pinned ? 'Bỏ ghim' : 'Ghim hội thoại') + '</button>' +
      (!dm && (mgr || c.kind === 'group') ? '<button data-act="addmem"><span>' + ic('usersplus') + '</span>Thêm thành viên</button>' : '') + (!dm && mgr ? '<button data-act="editch"><span>' + ic('gear') + '</span>Quản lý nhóm</button>' : '') +
      '<button data-act="chlabels"><span>' + ic('tag') + '</span>Phân loại</button></div>' +
      (auto ? '<p class="c49-autonote">' + ic('refresh') + ' Thành viên đồng bộ tự động từ ' + (c.refType === 'project' ? 'Dự án (PM, Lead sản xuất, nhân sự, người được giao task, Sales / Account)' : c.refType === 'company' ? 'danh sách tài khoản' : 'phòng ban / team trong Trung tâm quản trị') + '.</p>' : '');
    var board = '<button class="c49-brow" data-act="seeall" data-id="pins"><span>' + ic('pin') + '</span><b>Tin nhắn đã ghim</b><em>' + pins.length + '</em></button>' +
      (c.projectId ? '<button class="c49-brow" data-act="tab" data-id="tasks"><span>' + ic('checklist') + '</span><b>Task của dự án</b><em>' + ic('down') + '</em></button><button class="c49-brow" data-act="tab" data-id="project"><span>' + ic('briefcase') + '</span><b>Thông tin dự án</b><em>' + ic('down') + '</em></button>' : '') +
      ((c.tabs || []).map(function (t) { return '<a class="c49-brow" href="' + E(t.url) + '" target="_blank" rel="noopener noreferrer"><span>' + ic('link') + '</span><b>' + E(t.label) + '</b><em>↗</em></a>'; }).join(''));
    var mem = rows ? rows.map(function (m) { var p = person(m.id); return '<div class="c49-mem">' + G.avatarHtml(p, 34, { dot: true, online: !!S.online[m.id] }) + '<span><b>' + E(p.name) + '</b><small>' + E([ROLE[m.role], p.title].filter(Boolean).join(' · ')) + (m.source === 'auto' ? ' <em title="Đồng bộ từ CRM">tự động</em>' : '') + '</small></span>' +
      (m.id !== S.me ? '<button class="c49-ib" data-act="dm" data-id="' + m.id + '" title="Nhắn riêng">' + ic('chat') + '</button>' : '') +
      ((c.role === 'owner' || ME().role === 'admin') && m.id !== S.me && m.role !== 'owner' ? '<button class="c49-ib" data-act="memmenu" data-id="' + m.id + '" data-role="' + m.role + '" data-src="' + m.source + '">⋯</button>' : '') + '</div>'; }).join('') : '<div class="c49-spin"></div>';
    var media = files == null ? '<div class="c49-spin"></div>' : imgs.length ? '<div class="c49-igrid">' + imgs.slice(0, 8).map(function (f) { return '<button data-act="img" data-id="' + E(f.id) + '" data-name="' + E(f.name) + '"><img src="' + E(fileUrl(f.id)) + '" loading="lazy" alt=""></button>'; }).join('') + '</div>' : '<p class="c49-none">Chưa có ảnh / video được chia sẻ</p>';
    var fl = files == null ? '<div class="c49-spin"></div>' : docs.length ? docs.slice(0, 3).map(fileRow).join('') : '<p class="c49-none">Chưa có file được chia sẻ</p>';
    var lk = links == null ? '<div class="c49-spin"></div>' : links.length ? links.slice(0, 3).map(linkRow).join('') : '<p class="c49-none">Chưa có link được chia sẻ</p>';
    return head +
      secHtml('board', dm ? 'Bảng tin' : 'Bảng tin nhóm', null, board) +
      (dm ? '' : secHtml('members', 'Thành viên', c.memberCount, mem)) +
      secHtml('media', 'Ảnh / Video', files ? imgs.length : null, media, imgs.length > 8 ? 'files' : '') +
      secHtml('files', 'File', files ? docs.length : null, fl, docs.length > 3 ? 'files' : '') +
      secHtml('links', 'Link', links ? links.length : null, lk, links && links.length > 3 ? 'links' : '') +
      '<div class="c49-info-b">' + (c.source !== 'auto' && !dm ? '<button class="ghost" data-act="leave">Rời nhóm</button>' : '') + ((c.role === 'owner' || ME().role === 'admin') && c.refType !== 'company' && !dm ? '<button class="ghost c49-danger" data-act="disband">Giải tán nhóm</button>' : '') + '</div>';
  }
  // ---- thanh tin ghim trên đầu khung chat
  function loadPinBar(c) { api('/api/chat/channels/' + c.id + '/pins', { quiet: true }).then(function (r) { if (r.ok) { S.pinsOf[c.id] = r.data.messages; paintPinBar(); } }); }
  function paintPinBar() {
    var el = document.getElementById('c49-pinbar'), c = chById(S.cur); if (!el || !c) return;
    var pins = S.pinsOf[c.id] || []; if (!pins.length) { el.innerHTML = ''; el.style.display = 'none'; return; }
    var p = pins[0], n = p.userId ? person(p.userId).name : 'Hệ thống';
    el.style.display = ''; el.innerHTML = '<button class="c49-pinmain" data-act="jump" data-id="' + p.id + '" data-ch="' + c.id + '"><span class="c49-pinic">' + ic('msg') + '</span><span><b>Tin nhắn đã ghim</b><small>' + E(n) + ': ' + E(preview(p).slice(0, 120) || (p.files.length ? '📎 ' + p.files[0].name : '')) + '</small></span></button>' + (pins.length > 1 ? '<button class="c49-pinmore" data-act="pinlist">+' + (pins.length - 1) + ' ghim ' + ic('down') + '</button>' : '');
  }
  function loadFiles() {
    var c = chById(S.cur); if (!c) return;
    Promise.all([api('/api/chat/channels/' + c.id + '/files', { quiet: true }), api('/api/chat/channels/' + c.id + '/links', { quiet: true })]).then(function (rs) {
      var b = document.getElementById('c49-pane'); if (!b || !rs[0].ok || S.tab !== 'files') return;
      var all = rs[0].data.files, imgs = all.filter(isImg), docs = all.filter(function (f) { return !isImg(f); }), links = rs[1].ok ? rs[1].data.links : [];
      b.innerHTML = '<div class="c49-fwrap"><div class="c49-ftabs">' + [['all', 'Tất cả'], ['img', 'Ảnh / Video (' + imgs.length + ')'], ['doc', 'File (' + docs.length + ')'], ['link', 'Link (' + links.length + ')']].map(function (t) { return '<button class="' + ((S.ftab || 'all') === t[0] ? 'on' : '') + '" data-act="ftab" data-id="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
        ((S.ftab || 'all') !== 'doc' && (S.ftab || 'all') !== 'link' && imgs.length ? '<h4 class="c49-h4">Ảnh / Video</h4><div class="c49-gallery">' + imgs.map(function (f) { return '<button data-act="img" data-id="' + E(f.id) + '" data-name="' + E(f.name) + '"><img src="' + E(fileUrl(f.id)) + '" loading="lazy" alt=""></button>'; }).join('') + '</div>' : '') +
        (['all', 'doc'].indexOf(S.ftab || 'all') >= 0 && docs.length ? '<h4 class="c49-h4">File</h4>' + docs.map(function (f) { return '<div class="c49-fline">' + fileRow(f) + '<button class="c49-link" data-act="jump" data-id="' + f.messageId + '" data-ch="' + c.id + '">Xem tin</button></div>'; }).join('') : '') +
        (['all', 'link'].indexOf(S.ftab || 'all') >= 0 && links.length ? '<h4 class="c49-h4">Link</h4>' + links.map(function (l) { return '<div class="c49-fline">' + linkRow(l) + '<button class="c49-link" data-act="jump" data-id="' + l.messageId + '" data-ch="' + c.id + '">Xem tin</button></div>'; }).join('') : '') +
        (!all.length && !links.length ? '<p class="c49-empty">' + ic('file') + '<br>Chưa có ảnh, file hay link nào được gửi trong nhóm.</p>' : '') + '</div>';
    });
  }
  // ---- thẻ phân loại
  function labelMenu(btn) {
    popover(btn, '<div class="c49-lmenu"><h5>Theo thẻ phân loại</h5>' + S.labels.map(function (l) { return '<label><input type="checkbox" data-lf="' + E(l.id) + '"' + (S.lf.indexOf(l.id) >= 0 ? ' checked' : '') + '><i class="c49-tagshape" style="--c:' + E(l.color) + '"></i><span>' + E(l.name) + '</span><em>' + S.channels.filter(function (c) { return (c.labels || []).indexOf(l.id) >= 0; }).length + '</em></label>'; }).join('') +
      '<hr><button data-act="labelmanage">Quản lý thẻ phân loại</button></div>', 'menu lmenu');
    document.querySelectorAll('.c49-pop [data-lf]').forEach(function (i) { i.onchange = function () { var id = i.getAttribute('data-lf'); S.lf = i.checked ? S.lf.concat([id]) : S.lf.filter(function (x) { return x !== id; }); paintList(); }; });
  }
  function chLabelMenu(btn) {
    var c = chById(S.cur); if (!c) return;
    popover(btn, '<div class="c49-lmenu"><h5>Gắn thẻ cho "' + E(chName(c)) + '"</h5>' + S.labels.map(function (l) { return '<label><input type="checkbox" data-cl="' + E(l.id) + '"' + ((c.labels || []).indexOf(l.id) >= 0 ? ' checked' : '') + '><i class="c49-tagshape" style="--c:' + E(l.color) + '"></i><span>' + E(l.name) + '</span></label>'; }).join('') + '<hr><button data-act="labelmanage">Quản lý thẻ phân loại</button><small>Thẻ chỉ mình anh/chị thấy.</small></div>', 'menu lmenu');
    document.querySelectorAll('.c49-pop [data-cl]').forEach(function (i) { i.onchange = function () { var ids = [].slice.call(document.querySelectorAll('.c49-pop [data-cl]:checked')).map(function (x) { return x.getAttribute('data-cl'); }); api('/api/chat/channels/' + c.id + '/labels', { method: 'POST', body: { labels: ids } }).then(function (r) { if (r.ok) { c.labels = r.data.labels; paintList(); paintHead(); if (S.panel === 'info') paintSide(); } }); }; });
  }
  var LCOLORS = ['#dc2626', '#16a34a', '#ea580c', '#7c3aed', '#eab308', '#2563eb', '#db2777', '#0891b2', '#475569'];
  function labelManage() {
    closePop();
    var row = function (l) { return '<div class="c49-lrowedit" data-id="' + E(l.id || '') + '"><select class="field">' + LCOLORS.map(function (c0) { return '<option value="' + c0 + '"' + (c0 === l.color ? ' selected' : '') + ' style="color:' + c0 + '">■ ' + c0 + '</option>'; }).join('') + '</select><i class="c49-tagshape" style="--c:' + E(l.color || LCOLORS[0]) + '"></i><input class="field" maxlength="30" value="' + E(l.name || '') + '" placeholder="Tên thẻ"><button type="button" class="ghost c49-ldel">✕</button></div>'; };
    var bg = G.modal('<div class="between"><h2>Quản lý thẻ phân loại</h2><button class="ghost" onclick="g32Close()">✕</button></div><p class="g32-muted">Dùng thẻ để phân loại hội thoại (VD Khách hàng, Gấp, Trả lời sau). Thẻ là của riêng anh/chị, người khác không thấy.</p><div id="c49-lrows">' + S.labels.map(row).join('') + '</div><button type="button" class="ghost c49-small" id="c49-ladd">＋ Thêm thẻ</button><div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" id="c49-lsave">Lưu</button></div>');
    var box = bg.querySelector('#c49-lrows');
    bg.querySelector('#c49-ladd').onclick = function () { box.insertAdjacentHTML('beforeend', row({ color: LCOLORS[box.children.length % LCOLORS.length] })); };
    bg.addEventListener('click', function (e) { if (e.target.classList.contains('c49-ldel')) e.target.parentNode.remove(); });
    bg.addEventListener('change', function (e) { if (e.target.tagName === 'SELECT') e.target.nextElementSibling.style.setProperty('--c', e.target.value); });
    bg.querySelector('#c49-lsave').onclick = function () {
      var list = [].slice.call(box.children).map(function (r) { return { id: r.getAttribute('data-id'), color: r.querySelector('select').value, name: r.querySelector('input').value.trim() }; }).filter(function (x) { return x.name; });
      api('/api/chat/labels', { method: 'PUT', body: { labels: list } }).then(function (r) { if (!r.ok) return; S.labels = r.data.labels; var ids = S.labels.map(function (l) { return l.id; }); S.lf = S.lf.filter(function (x) { return ids.indexOf(x) >= 0; }); S.channels.forEach(function (c) { c.labels = (c.labels || []).filter(function (x) { return ids.indexOf(x) >= 0; }); }); closeModal(); paintList(); paintHead(); notice('Đã lưu thẻ phân loại'); });
    };
  }
  var STG = { 'Backlog': 'Backlog', 'Not Started': 'Chưa làm', 'In Progress': 'Đang làm', 'UAT': 'Nghiệm thu', 'Pending': 'Tạm dừng', 'Done': 'Hoàn thành', 'Canceled': 'Huỷ' };
  function projOf(c) { return (state.projects || []).find(function (p) { return String(p.id) === String(c.projectId); }); }
  function tasksOf(c) { var ep = state.pmEpics || []; return (state.pmTasks || []).filter(function (t) { return String(t.projectId || (ep.find(function (e) { return String(e.id) === String(t.epicId); }) || {}).projectId) === String(c.projectId); }); }
  function projectPane(c) {
    var p = projOf(c); if (!p) return '<p class="c49-empty">Anh/chị chưa có quyền xem chi tiết dự án này trong phân hệ Dự án.</p>';
    var ts = tasksOf(c).filter(function (t) { return t.status !== 'Canceled' && t.tag !== 'User Story'; }), done = ts.filter(function (t) { return t.status === 'Done'; }).length, pct = ts.length ? Math.round(done * 100 / ts.length) : 0;
    var late = ts.filter(function (t) { return t.status !== 'Done' && t.deadline && String(t.deadline).slice(0, 10) < new Date().toISOString().slice(0, 10); }).length;
    var row = function (k, v) { return v ? '<div><span>' + k + '</span><b>' + E(v) + '</b></div>' : ''; };
    return '<div class="c49-proj"><div class="c49-proj-h" style="--c:' + (c.color || '#2563eb') + '"><small>' + E(p.code || 'DỰ ÁN') + '</small><h3>' + E(p.name) + '</h3><span class="c49-stage">' + E(STG[p.stage] || p.stage || '') + '</span></div>' +
      '<div class="c49-prog"><div><b>' + pct + '%</b> hoàn thành · ' + done + '/' + ts.length + ' task' + (late ? ' · <em>' + late + ' quá hạn</em>' : '') + '</div><i><s style="width:' + pct + '%"></s></i></div>' +
      '<div class="c49-kv">' + row('Khách hàng', p.customer) + row('PM', p.pm) + row('Lead sản xuất', p.productionLead) + row('Sales', p.sales) + row('Account', p.account) + row('Deadline', p.deadline && String(p.deadline).slice(0, 10).split('-').reverse().join('/')) + row('Dịch vụ', (p.services || []).join(', ')) + '</div>' +
      (/^https?:\/\//i.test(p.drive || '') ? '<a class="c49-card" href="' + E(p.drive) + '" target="_blank" rel="noopener noreferrer"><span class="c49-card-ic" style="background:#1a73e8">G</span><span><b>Link Drive dự án</b><small>' + E(p.drive.slice(0, 60)) + '</small></span></a>' : '') +
      '<div class="g32-actions"><button class="btn" data-act="openproject" data-id="' + E(p.id) + '">Mở trong Dự án →</button></div></div>';
  }
  function tasksPane(c) {
    var ts = tasksOf(c).filter(function (t) { return t.status !== 'Canceled'; }); var p = projOf(c);
    if (!p) return '<p class="c49-empty">Anh/chị chưa có quyền xem task của dự án này.</p>';
    var order = ['In Progress', 'Not Started', 'Backlog', 'UAT', 'Done'], groups = {};
    ts.forEach(function (t) { (groups[t.status] = groups[t.status] || []).push(t); });
    return '<div class="c49-tasks-h"><b>' + ts.length + ' task</b><button class="btn" data-act="newtask">＋ Task</button></div>' + order.filter(function (s) { return groups[s]; }).map(function (s) {
      return '<h4 class="c49-h4 st-' + low(s.replace(/\s+/g, '')) + '">' + E(STG[s] || s) + ' <span>' + groups[s].length + '</span></h4>' + groups[s].map(function (t) { var late = t.status !== 'Done' && t.deadline && String(t.deadline).slice(0, 10) < new Date().toISOString().slice(0, 10);
        return '<button class="c49-task" data-act="opentask" data-id="' + E(t.id) + '"><span class="c49-tdot st-' + low(String(t.status).replace(/\s+/g, '')) + '"></span><span><b>' + E(t.task || t.code) + '</b><small>' + E([t.code, t.tag, t.point ? t.point + ' điểm' : ''].filter(Boolean).join(' · ')) + '</small></span>' + (t.assignee ? G.avatarHtml(t.assignee, 24) : '') + (t.deadline ? '<time class="' + (late ? 'late' : '') + '">' + String(t.deadline).slice(5, 10).split('-').reverse().join('/') + '</time>' : '') + '</button>'; }).join('');
    }).join('') || '<p class="c49-empty">Dự án chưa có task.</p>';
  }
  function resolveRefs(box) {
    var need = [];
    box.querySelectorAll('.c49-ref.pending').forEach(function (b) { var k = b.getAttribute('data-ref'); if (need.indexOf(k) < 0 && !S.refs[k]) need.push(k); });
    if (!need.length) { box.querySelectorAll('.c49-ref.pending').forEach(function (b) { var k = b.getAttribute('data-ref'), x = S.refs[k]; if (x) b.outerHTML = refChip(k.split(':')[0], k.slice(k.indexOf(':') + 1), x.title || ''); }); return; }
    api('/api/chat/refs?r=' + encodeURIComponent(need.slice(0, 60).join(',')), { quiet: true }).then(function (r) {
      if (!r.ok) return; r.data.refs.forEach(function (x) { S.refs[x.type + ':' + x.id] = x; });
      box.querySelectorAll('.c49-ref.pending').forEach(function (b) { var k = b.getAttribute('data-ref'), x = S.refs[k]; if (x) b.outerHTML = refChip(k.split(':')[0], k.slice(k.indexOf(':') + 1), x.title || b.textContent); });
    });
  }

  // ------------------------------------------------------------------ hành động
  function open(id, threadId) {
    id = Number(id); var c = chById(id);
    if (!c) { refreshChannels().then(function () { if (chById(id)) open(id, threadId); }); return; }
    if (S.cur !== id) { S.tab = 'chat'; if (S.panel !== 'search' || !S.sall) S.panel = null; S.th = null; S.editing = null; S._newCount = 0; }
    S.cur = id; try { history.replaceState(null, '', '#chat/' + id); } catch (e) {}
    if (!root()) { paint(); } else { root().classList.add('has-cur'); document.body.classList.add('c49-cur'); paintList(); paintMain(); paintSide(); }
    if (threadId) openThread(threadId);
    presence();
  }
  function openThread(id) { S.th = null; S.alsoCh = false; openPanel('thread'); loadThread(id); }
  function msgFind(id) { id = Number(id); var c = S.m[S.cur]; var m = c && c.list.find(function (x) { return x.id === id; }); if (!m && S.th) m = S.th.root.id === id ? S.th.root : S.th.replies.find(function (x) { return x.id === id; }); return m; }
  function popover(anchor, html, cls) {
    closePop(); var p = document.createElement('div'); p.className = 'c49-pop ' + (cls || ''); p.innerHTML = html; document.body.appendChild(p);
    var r = anchor.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
    var left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)), top = r.top - h - 6 < 8 ? r.bottom + 6 : r.top - h - 6;
    p.style.left = left + 'px'; p.style.top = top + 'px';
    p.addEventListener('click', onClick);
    setTimeout(function () { document.addEventListener('mousedown', outside); }, 0);
    function outside(e) { if (!p.contains(e.target)) { closePop(); document.removeEventListener('mousedown', outside); } }
    return p;
  }
  function closePop() { document.querySelectorAll('.c49-pop').forEach(function (p) { p.remove(); }); }
  function msgMenu(btn, m, inThread) {
    if (X().menu) return X().menu(btn, m, inThread);
    var c = chById(S.cur), mine = m.userId === S.me, mgr = ['owner', 'admin'].indexOf(c.role) >= 0 || /^(admin|bod)$/.test(ME().role);
    var items = [];
    if (!inThread) items.push(['thread', '↩ Trả lời theo chủ đề']);
    items.push(['quote', '❝ Trích dẫn']);
    items.push(['pin', m.pinnedAt ? '📌 Bỏ ghim' : '📌 Ghim tin nhắn']);
    if (m.text) items.push(['copy', '⧉ Sao chép nội dung']);
    if (m.kind !== 'sticker') items.push(['mktask', '☑ Tạo Task dự án từ tin này']);
    if (mine && m.kind === 'text' && m.text) items.push(['edit', '✎ Sửa']);
    if (mine || mgr) items.push(['del', '🗑 Thu hồi']);
    popover(btn, items.map(function (x) { return '<button data-act="m_' + x[0] + '" data-id="' + m.id + '"' + (x[0] === 'del' ? ' class="danger"' : '') + '>' + x[1] + '</button>'; }).join(''), 'menu');
  }
  function onClick(e) {
    var b = e.target.closest('[data-act]'); if (!b) { if (X().bare) X().bare(e); return; }
    var act = b.getAttribute('data-act'), id = b.getAttribute('data-id'), c = chById(S.cur);
    if (b.closest('.c49-pop') && act.indexOf('m_') !== 0 && act.indexOf('x_') !== 0 && ['react', 'emo', 'pickrole', 'emotab', 'emocat'].indexOf(act) < 0 && act !== 'cm') closePop();
    switch (act) {
      case 'open': S.q = S.q && S.filter !== 'threads' ? S.q : S.q; open(id); break;
      case 'filter': S.filter = id; if (id === 'threads') S.threads = null; paintList(); break;
      case 'thread': if (Number(b.getAttribute('data-ch')) !== S.cur) open(b.getAttribute('data-ch'), id); else openThread(Number(id)); break;
      case 'dm': api('/api/chat/dm', { method: 'POST', body: { userId: Number(id) } }).then(function (r) { if (!r.ok) return; closeModal(); if (!chById(r.data.channel.id)) S.channels.unshift(Object.assign({ unread: 0, mentions: 0 }, r.data.channel)); S.q = ''; if (page !== 'chat') goto('chat'); open(r.data.channel.id); }); break;
      case 'newgroup': groupForm(); break;
      case 'newdm': dmPicker(); break;
      case 'settings': settings(); break;
      case 'back': S.cur = null; S.panel = null; try { history.replaceState(null, '', '#chat'); } catch (x) {} paint(); break;
      case 'tab': S.tab = id; if (b.closest('.c49-side') && window.innerWidth <= 1280) { S.panel = null; openPanel(null); } paintHead(); paintTab(); break;
      case 'panel': openPanel(S.panel === id ? null : id); break;
      case 'closepanel': S.panel = null; S.th = null; openPanel(null); break;
      case 'older': loadOlder(); break;
      case 'bottom': { var bx = document.getElementById('c49-msgs'); if (bx) bx.scrollTop = bx.scrollHeight; S._newCount = 0; jumpBtn(); markRead(); break; }
      case 'send': send(b.getAttribute('data-w')); break;
      case 'attach': { var w = b.getAttribute('data-w'), inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.onchange = function () { attach(w, [].slice.call(inp.files)); }; inp.click(); break; }
      case 'rmatt': { var k = keyOf(b.getAttribute('data-w')); (S.att[k] || []).splice(Number(id), 1); refreshComposer(b.getAttribute('data-w')); break; }
      case 'ins': { var ta = document.getElementById('c49-in-' + b.getAttribute('data-w')); if (ta) { var p0 = ta.selectionStart, v = b.getAttribute('data-v'), pre = ta.value.slice(0, p0); var sp = pre && !/\s$/.test(pre) ? ' ' : ''; ta.value = pre + sp + v + ta.value.slice(p0); ta.selectionStart = ta.selectionEnd = p0 + sp.length + 1; ta.focus(); suggest(b.getAttribute('data-w')); } break; }
      case 'pick': pickToken(b.getAttribute('data-w'), b.getAttribute('data-t'), b.getAttribute('data-d')); break;
      case 'cemoji': openEmo(b, b.getAttribute('data-w'), 'emoji'); break;
      case 'csticker': openEmo(b, b.getAttribute('data-w'), 'sticker'); break;
      case 'emotab': { var pp = b.closest('.c49-pop'); if (pp) pp.innerHTML = emoPanel(b.getAttribute('data-w'), id); break; }
      case 'emocat': { var sec = document.getElementById('c51-emo-' + id), eb = document.getElementById('c51-emo-body'); if (sec && eb) eb.scrollTop = sec.offsetTop - eb.offsetTop; break; }
      case 'stk': sendSticker(b.getAttribute('data-w'), id); break;
      case 'sound': toggleSound(); break;
      case 'emo': if (/^r\d+$/.test(b.getAttribute('data-w') || '')) { closePop(); pushRecent('emo', b.getAttribute('data-e')); api('/api/chat/messages/' + b.getAttribute('data-w').slice(1) + '/react', { method: 'POST', body: { emoji: b.getAttribute('data-e') } }).then(function (r) { if (r.ok) onUpdate(r.data.message); }); break; } // V5.4: thả emoji bất kỳ từ bảng đầy đủ
      { var t2 = document.getElementById('c49-in-' + b.getAttribute('data-w')); if (t2) { var q = t2.selectionStart; t2.value = t2.value.slice(0, q) + b.getAttribute('data-e') + t2.value.slice(q); t2.selectionStart = t2.selectionEnd = q + b.getAttribute('data-e').length; S.drafts[keyOf(b.getAttribute('data-w'))] = t2.value; t2.focus(); } pushRecent('emo', b.getAttribute('data-e')); break; }
      case 'emojis': if (X().reactPicker) { X().reactPicker(b, id); break; } popover(b, S.emoji.map(function (x) { return '<button data-act="react" data-id="' + id + '" data-e="' + x + '">' + x + '</button>'; }).join(''), 'react'); break;
      case 'react': closePop(); api('/api/chat/messages/' + id + '/react', { method: 'POST', body: { emoji: b.getAttribute('data-e') } }).then(function (r) { if (r.ok) onUpdate(r.data.message); }); break;
      case 'msgmenu': { var m = msgFind(id); if (m) msgMenu(b, m, b.getAttribute('data-thread') === '1'); break; }
      case 'm_thread': closePop(); openThread(Number(id)); break;
      case 'm_quote': { closePop(); var mq = msgFind(id); var ta3 = document.getElementById('c49-in-main'); if (mq && ta3) { var p = person(mq.userId); var token = '@[' + p.name + '](u:' + p.id + ')'; var disp = '@' + p.name; (S.tokens[S.cur] = S.tokens[S.cur] || []).push({ d: disp, t: token }); ta3.value = '> ' + disp + ': ' + preview(mq).split('\n')[0].slice(0, 120) + '\n' + ta3.value; S.drafts[S.cur] = ta3.value; ta3.focus(); } break; }
      case 'm_pin': closePop(); api('/api/chat/messages/' + id + '/pin', { method: 'POST', body: {} }).then(function (r) { if (r.ok) { onUpdate(r.data.message); notice(r.data.message.pinnedAt ? 'Đã ghim tin nhắn' : 'Đã bỏ ghim'); } }); break;
      case 'm_copy': { closePop(); var mc = msgFind(id); if (mc && navigator.clipboard) navigator.clipboard.writeText(plain(mc.text)).then(function () { notice('Đã sao chép'); }); break; }
      case 'm_edit': closePop(); S.editing = Number(id); if (S.th && msgFind(id) && !S.m[S.cur].list.some(function (x) { return x.id === Number(id); })) paintThread(); else paintMsgs(true); setTimeout(function () { var t = document.getElementById('c49-edit'); if (t) { t.focus(); t.selectionStart = t.value.length; t.onkeydown = function (ev) { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); document.querySelector('[data-act="saveedit"]').click(); } if (ev.key === 'Escape') { S.editing = null; paintMsgs(true); paintThread(); } }; } }, 30); break;
      case 'canceledit': S.editing = null; paintMsgs(true); paintThread(); break;
      case 'saveedit': { var te = document.getElementById('c49-edit'); api('/api/chat/messages/' + id, { method: 'PATCH', body: { text: te.value } }).then(function (r) { if (!r.ok) return; S.editing = null; onUpdate(r.data.message); paintMsgs(true); paintThread(); }); break; }
      case 'm_del': closePop(); G.ask('Xoá tin nhắn này? Mọi người trong hội thoại sẽ thấy "Tin nhắn đã bị xoá".', { ok: 'Xoá', danger: true }).then(function (y) { if (y) api('/api/chat/messages/' + id, { method: 'DELETE' }).then(function (r) { if (r.ok) onUpdate(r.data.message); }); }); break;
      case 'm_mktask': closePop(); taskForm(msgFind(id)); break;
      case 'aitask': { var td = S.ai_res && S.ai_res.todos[Number(id)]; if (td) taskForm({ id: 0, text: td.text }, td); break; }
      case 'aipost': { var a = S.ai_res; if (!a || !c) break; var txt = '✦ **Tóm tắt trao đổi (AI)**\n' + a.summary + (a.decisions.length ? '\n\n**Đã thống nhất:**\n' + a.decisions.map(function (d) { return '• ' + d; }).join('\n') : '') + (a.todos.length ? '\n\n**Việc cần làm:**\n' + a.todos.map(function (t) { return '• ' + t.text + (t.assignee ? ' – ' + t.assignee : '') + (t.deadline ? ' (' + t.deadline + ')' : ''); }).join('\n') : ''); api('/api/chat/channels/' + c.id + '/messages', { method: 'POST', body: { text: txt } }).then(function (r) { if (r.ok) { addMsg(r.data.message); S.tab = 'chat'; paintHead(); paintTab(); } }); break; }
      case 'ai': runAi({ channelId: S.cur, since: c && c.unread > 5 ? 'unread' : '' }); break;
      case 'aithread': if (S.th) runAi({ threadId: S.th.root.id }); break;
      case 'followthread': if (S.th) { var f = !S.th.following; G.api('/api/chat/channels/' + S.cur + '/prefs', { method: 'POST', body: { followThread: S.th.root.id, follow: f } }).then(function () { S.th.following = f; notice(f ? 'Đã theo dõi chủ đề – có trả lời mới sẽ báo' : 'Đã bỏ theo dõi chủ đề'); }); } break;
      case 'jump': jump(Number(b.getAttribute('data-ch')), Number(id), Number(b.getAttribute('data-t')) || null); break;
      case 'img': lightbox(id, b.getAttribute('data-name')); break;
      case 'ref': refOpen(b.getAttribute('data-ref')); break;
      case 'person': if (Number(id) && Number(id) !== S.me) personCard(b, Number(id)); break;
      case 'more': moreMenu(b); break;
      case 'cm': closePop(); chMenuAct(id); break;
      case 'mute': chMenuAct('mute'); break;
      case 'pinch': chMenuAct('pin'); break;
      case 'leave': chMenuAct('leave'); break;
      case 'disband': chMenuAct('disband'); break;
      case 'editch': editChannel(); break;
      case 'addmem': memberPicker(); break;
      case 'chavatar': G.pickImage(function (f) { G.cropImage(f, function (blob) { G.uploadRaw('/api/chat/channels/' + S.cur + '/avatar', blob).then(function (r) { if (!r.ok) notice(r.data.error); else refreshChannels(); }); }, { title: 'Ảnh nhóm', square: true }); }); break;
      case 'memmenu': { var role = b.getAttribute('data-role'), src = b.getAttribute('data-src'); popover(b, (role !== 'admin' ? '<button data-act="pickrole" data-id="' + id + '" data-r="admin">Đặt làm phó nhóm</button>' : '<button data-act="pickrole" data-id="' + id + '" data-r="member">Bỏ phó nhóm</button>') + '<button data-act="pickrole" data-id="' + id + '" data-r="owner">Chuyển quyền trưởng nhóm</button>' + (src !== 'auto' ? '<button class="danger" data-act="pickrole" data-id="' + id + '" data-r="remove">Mời ra khỏi nhóm</button>' : ''), 'menu'); break; }
      case 'pickrole': { closePop(); var r2 = b.getAttribute('data-r'), body = r2 === 'remove' ? { remove: [Number(id)] } : { roles: {} }; if (r2 !== 'remove') body.roles[id] = r2; api('/api/chat/channels/' + S.cur + '/members', { method: 'POST', body: body }).then(function (r) { if (r.ok) { S.memberRows[S.cur] = r.data.members; S.members[S.cur] = r.data.members.map(function (m) { return m.id; }); refreshChannels().then(function () { paintSide(); }); } }); break; }
      case 'addtab': tabForm(); break;
      case 'labelmenu': labelMenu(b); break;
      case 'chlabels': chLabelMenu(b); break;
      case 'labelmanage': labelManage(); break;
      case 'lfoff': S.lf = S.lf.filter(function (x) { return x !== id; }); paintList(); break;
      case 'filtermore': popover(b, [['mention', '@ Nhắc tôi'], ['threads', '↩ Chủ đề đang theo dõi'], ['flags', '⚑ Đã gắn cờ'], ['project', '▣ Nhóm dự án'], ['group', '👥 Nhóm'], ['dm', '💬 Chat riêng']].map(function (x) { return '<button data-act="filter" data-id="' + x[0] + '"' + (S.filter === x[0] ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '<hr><button data-act="readall">✓ Đánh dấu tất cả đã đọc</button>', 'menu'); break;
      case 'readall': S.channels.forEach(function (c) { if (c.unread || c.mentions) { G.api('/api/chat/channels/' + c.id + '/read', { method: 'POST', body: {} }); c.unread = 0; c.mentions = 0; } }); paintList(); badge(); break;
      case 'sec': S.sec[id] = S.sec[id] === false; var ib = document.getElementById('c49-info'); if (ib && c) ib.innerHTML = infoHtml(c); break;
      case 'seeall': S.tab = id === 'pins' ? 'pins' : 'files'; S.ftab = id === 'links' ? 'link' : id === 'files' ? 'all' : S.ftab; if (window.innerWidth <= 1280) { S.panel = null; openPanel(null); } paintHead(); paintTab(); break;
      case 'ftab': S.ftab = id; loadFiles(); break;
      case 'pinlist': { var pl = S.pinsOf[S.cur] || []; popover(b, '<div class="c49-pinpop"><h5>' + pl.length + ' tin đã ghim</h5>' + pl.map(function (p) { return '<button data-act="jump" data-id="' + p.id + '" data-ch="' + p.channelId + '"><b>' + E(p.userId ? person(p.userId).name : 'Hệ thống') + '</b><span>' + E(preview(p).slice(0, 110) || '📎 Tệp') + '</span></button>'; }).join('') + '</div>', 'menu'); break; }
      case 'openproject': page = 'projects'; drawer = { type: 'v38project', id: id }; render(); break;
      case 'opentask': openTask(id); break;
      case 'newtask': taskForm({ id: 0, text: '' }); break;
      default: if (X().act) X().act(act, b, id, e);
    }
  }
  function chMenuAct(k) {
    var c = chById(S.cur); if (!c) return;
    if (k === 'mute' || k === 'pin') { var body = k === 'mute' ? { muted: !c.muted } : { pinned: !c.pinned }; api('/api/chat/channels/' + c.id + '/prefs', { method: 'POST', body: body }).then(function (r) { if (r.ok) { Object.assign(c, k === 'mute' ? { muted: !c.muted } : { pinned: !c.pinned }); paintList(); paintSide(); badge(); notice(k === 'mute' ? (c.muted ? 'Đã tắt thông báo nhóm (vẫn báo khi được @nhắc tên)' : 'Đã bật thông báo') : (c.pinned ? 'Đã ghim nhóm lên đầu' : 'Đã bỏ ghim')); } }); }
    if (k === 'notifyall') api('/api/chat/channels/' + c.id + '/prefs', { method: 'POST', body: { notify: c.notify === 'all' ? '' : 'all' } }).then(function (r) { if (r.ok) { c.notify = c.notify === 'all' ? '' : 'all'; notice(c.notify === 'all' ? 'Sẽ báo mọi tin nhắn của nhóm' : 'Chỉ báo khi được @nhắc tên / trả lời chủ đề'); } });
    if (k === 'leave') G.ask('Rời nhóm "' + chName(c) + '"?', { ok: 'Rời nhóm', danger: true }).then(function (y) { if (y) api('/api/chat/channels/' + c.id + '/leave', { method: 'POST', body: {} }).then(function (r) { if (r.ok) { S.channels = S.channels.filter(function (x) { return x.id !== c.id; }); S.cur = null; S.panel = null; paint(); } }); });
    if (k === 'disband') G.ask('Giải tán nhóm "' + chName(c) + '"? Nhóm sẽ ẩn với mọi thành viên. Admin vẫn khôi phục được.', { ok: 'Giải tán', danger: true }).then(function (y) { if (y) api('/api/chat/channels/' + c.id, { method: 'DELETE' }).then(function (r) { if (r.ok) { S.channels = S.channels.filter(function (x) { return x.id !== c.id; }); S.cur = null; S.panel = null; paint(); } }); });
    if (k === 'archive') api('/api/chat/channels/' + c.id, { method: 'PATCH', body: { archived: !c.archived } }).then(function (r) { if (r.ok) refreshChannels(); });
    if (k === 'info') openPanel('info');
    if (k === 'files') { S.tab = 'files'; paintHead(); paintTab(); }
  }
  function moreMenu(btn) {
    var c = chById(S.cur), mgr = ['owner', 'admin'].indexOf(c.role) >= 0 || /^(admin|bod)$/.test(ME().role);
    var it = [['pin', c.pinned ? 'Bỏ ghim nhóm' : '📌 Ghim nhóm lên đầu'], ['mute', c.muted ? '🔔 Bật thông báo' : '🔕 Tắt thông báo'], ['notifyall', c.notify === 'all' ? 'Chỉ báo khi được nhắc tên' : 'Báo mọi tin nhắn']];
    if (c.kind !== 'dm') it.push(['info', '👥 Thành viên & cài đặt']);
    it.push(['files', '📎 Tệp tin']);
    if (mgr && c.refType !== 'company' && c.kind !== 'dm') it.push(['archive', c.archived ? 'Mở lại nhóm' : '🗄 Lưu trữ nhóm']);
    if (c.source !== 'auto' && c.kind !== 'dm') it.push(['leave', 'Rời nhóm']);
    popover(btn, it.map(function (x) { return '<button data-act="cm" data-id="' + x[0] + '">' + x[1] + '</button>'; }).join(''), 'menu');
  }
  function jump(chId, msgId, threadId) {
    if (threadId) { if (msgId && msgId !== threadId) S.thHl = msgId; open(chId, threadId); return; }
    if (S.cur !== chId) open(chId);
    S.tab = 'chat'; paintHead(); paintTab();
    var M = S.m[chId];
    if (M && M.list.some(function (m) { return m.id === msgId; })) { S.hl = msgId; paintMsgs(false); return; }
    api('/api/chat/channels/' + chId + '/messages?around=' + msgId + '&limit=50').then(function (r) { if (!r.ok) return; S.m[chId] = { list: r.data.messages, more: r.data.more, loaded: true, firstUnread: null, partial: true }; S.hl = msgId; paintMsgs(false); });
  }
  function lightbox(id, name) {
    var bg = document.createElement('div'); bg.className = 'c49-lb'; bg.innerHTML = '<img src="' + E(fileUrl(id)) + '" alt=""><div class="c49-lb-bar"><span>' + E(name || '') + '</span><a class="ghost" href="' + E(fileUrl(id, 1)) + '" target="_blank" rel="noopener">⬇ Tải về</a><button class="ghost">✕ Đóng</button></div>';
    bg.onclick = function (e) { if (e.target === bg || e.target.tagName === 'BUTTON') bg.remove(); };
    document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { bg.remove(); document.removeEventListener('keydown', esc); } });
    document.body.appendChild(bg);
  }
  function openTask(id) {
    var t = (state.pmTasks || []).find(function (x) { return String(x.id) === String(id); });
    if (!t) { notice('Anh/chị chưa có quyền xem task này'); return; }
    page = 'projects'; drawer = { type: 'v38task', id: t.id }; render();
  }
  function refOpen(k) {
    var i = k.indexOf(':'), type = k.slice(0, i), id = k.slice(i + 1), x = S.refs[k];
    if (x && x.hidden) { notice('Anh/chị không có quyền xem ' + (type === 'task' ? 'task' : 'dự án') + ' này'); return; }
    if (x && x.missing) { notice('Mục này đã bị xoá'); return; }
    if (type === 'task') openTask(id); else { page = 'projects'; drawer = { type: 'v38project', id: id }; render(); }
  }
  function personCard(anchor, id) {
    var p = person(id);
    popover(anchor, '<div class="c49-pcard">' + G.avatarHtml(p, 64, { dot: true, online: !!S.online[id] }) + '<b>' + E(p.name) + '</b><small>' + E([p.title, G.roles && G.roles[p.role]].filter(Boolean).join(' · ')) + '</small>' + (p.statusText ? '<em>' + E(p.statusText) + '</em>' : '') + (p.presence ? '<span class="c49-pres">' + E(G.presenceLabels[p.presence] || '') + '</span>' : '') + '<button class="btn" data-act="dm" data-id="' + id + '">Nhắn tin riêng</button></div>', 'card');
  }
  function closeModal() { if (G.closeModal) G.closeModal(); }

  // ------------------------------------------------------------------ hộp thoại: tạo nhóm, chat riêng, thêm người, sửa nhóm, task, tab link
  function peopleList() { return Object.keys(S.people).map(function (k) { return S.people[k]; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'vi'); }); }
  var DEPTS = { sales: 'Kinh doanh', marketing: 'Marketing', account: 'Account', production: 'Sản xuất', docs: 'Hồ sơ', finance: 'Kế toán' };
  function pickerHtml(sel, exclude) {
    exclude = exclude || [];
    return '<label class="c49-search light">' + ic('search') + '<input id="c49-pq" placeholder="Tìm đồng nghiệp…"></label><div class="c49-depts">' + Object.keys(DEPTS).map(function (d) { return '<button type="button" class="ghost" data-dept="' + d + '">＋ ' + DEPTS[d] + '</button>'; }).join('') + '</div>' +
      '<div class="c49-plist" id="c49-plist">' + peopleList().filter(function (p) { return p.id !== S.me && exclude.indexOf(p.id) < 0; }).map(function (p) { return '<label data-n="' + E(fold(p.name + ' ' + p.username + ' ' + (p.title || ''))) + '" data-d="' + E(p.dept || '') + '"><input type="checkbox" value="' + p.id + '"' + (sel.indexOf(p.id) >= 0 ? ' checked' : '') + '>' + G.avatarHtml(p, 30) + '<span><b>' + E(p.name) + '</b><small>' + E(p.title || (G.roles && G.roles[p.role]) || '') + '</small></span></label>'; }).join('') + '</div><p class="c49-picked" id="c49-picked"></p>';
  }
  function bindPicker(bg) {
    var q = bg.querySelector('#c49-pq'), list = bg.querySelector('#c49-plist'), cnt = bg.querySelector('#c49-picked');
    var upd = function () { var n = list.querySelectorAll('input:checked').length; cnt.textContent = n ? 'Đã chọn ' + n + ' người' : ''; };
    q.oninput = function () { var v = fold(q.value); list.querySelectorAll('label').forEach(function (l) { l.style.display = !v || l.getAttribute('data-n').indexOf(v) >= 0 ? '' : 'none'; }); };
    bg.querySelectorAll('[data-dept]').forEach(function (b) { b.onclick = function () { list.querySelectorAll('label[data-d="' + b.getAttribute('data-dept') + '"] input').forEach(function (i) { i.checked = true; }); upd(); }; });
    list.addEventListener('change', upd); upd();
    return function () { return [].slice.call(list.querySelectorAll('input:checked')).map(function (i) { return Number(i.value); }); };
  }
  function groupForm() {
    var projects = (state.projects || []).filter(function (p) { return !['Done', 'Canceled'].includes(p.stage); });
    var bg = G.modal('<div class="between"><h2>Tạo nhóm trò chuyện</h2><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<div class="c49-form"><label>Tên nhóm<input class="field" id="c49g_name" maxlength="120" placeholder="VD: Leaders & Accounts, Phòng 3D, Dự án Tam Bình…"></label>' +
      '<label>Loại nhóm<select class="field" id="c49g_cat"><option value="work">Nhóm làm việc</option><option value="expert">Nhóm chuyên môn</option><option value="project">Nhóm dự án</option></select></label>' +
      '<label id="c49g_projw" style="display:none">Liên kết dự án (hiện tab Dự án / Task)<select class="field" id="c49g_proj"><option value="">— Không liên kết —</option>' + projects.map(function (p) { return '<option value="' + E(p.id) + '">' + E((p.code ? p.code + ' · ' : '') + p.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="full">Mô tả<input class="field" id="c49g_desc" maxlength="500" placeholder="Mục đích của nhóm (không bắt buộc)"></label>' +
      '<div class="full"><span class="c49-lab">Màu nhóm</span><div class="c49-sw">' + SWATCH.map(function (s, i) { return '<label style="--c:' + s + '"><input type="radio" name="c49g_col" value="' + s + '"' + (i === 1 ? ' checked' : '') + '><i></i></label>'; }).join('') + '</div></div>' +
      '<label class="full c49-chk"><input type="checkbox" id="c49g_admins"> Chỉ trưởng / phó nhóm được đăng tin (thành viên vẫn trả lời chủ đề & thả cảm xúc)</label>' +
      '<label class="full c49-chk"><input type="checkbox" id="c49g_hist"> Thành viên mới chỉ thấy tin nhắn từ lúc vào nhóm</label></div>' +
      '<h4 class="c49-h4">Thành viên</h4>' + pickerHtml([]) +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" id="c49g_ok">Tạo nhóm</button></div>', true);
    var get = bindPicker(bg), cat = bg.querySelector('#c49g_cat');
    cat.onchange = function () { bg.querySelector('#c49g_projw').style.display = cat.value === 'project' ? '' : 'none'; };
    bg.querySelector('#c49g_ok').onclick = function () {
      var body = { name: bg.querySelector('#c49g_name').value, category: cat.value, projectId: cat.value === 'project' ? bg.querySelector('#c49g_proj').value : '', description: bg.querySelector('#c49g_desc').value, color: (bg.querySelector('input[name=c49g_col]:checked') || {}).value, postMode: bg.querySelector('#c49g_admins').checked ? 'admins' : 'all', history: bg.querySelector('#c49g_hist').checked ? 'join' : 'all', memberIds: get() };
      api('/api/chat/channels', { method: 'POST', body: body }).then(function (r) { if (!r.ok) return; closeModal(); S.channels.unshift(Object.assign({ unread: 0, mentions: 0 }, r.data.channel)); if (page !== 'chat') goto('chat'); open(r.data.channel.id); notice('Đã tạo nhóm "' + r.data.channel.name + '"'); });
    };
  }
  function dmPicker() {
    var bg = G.modal('<div class="between"><h2>Nhắn tin riêng</h2><button class="ghost" onclick="g32Close()">✕</button></div><label class="c49-search light">' + ic('search') + '<input id="c49-dq" placeholder="Tìm đồng nghiệp…"></label><div class="c49-plist one" id="c49-dl">' +
      '<button data-act="dm" data-id="' + S.me + '">' + G.avatarHtml(person(S.me), 34) + '<span><b>Ghi chú của tôi</b><small>Lưu link, việc cần nhớ cho riêng mình</small></span></button>' +
      peopleList().filter(function (p) { return p.id !== S.me; }).map(function (p) { return '<button data-act="dm" data-id="' + p.id + '" data-n="' + E(fold(p.name + ' ' + p.username + ' ' + (p.title || ''))) + '">' + G.avatarHtml(p, 34, { dot: true, online: !!S.online[p.id] }) + '<span><b>' + E(p.name) + '</b><small>' + E(p.statusText || p.title || (G.roles && G.roles[p.role]) || '') + '</small></span></button>'; }).join('') + '</div>');
    bg.addEventListener('click', onClick);
    var q = bg.querySelector('#c49-dq'); q.oninput = function () { var v = fold(q.value); bg.querySelectorAll('#c49-dl button[data-n]').forEach(function (b) { b.style.display = !v || b.getAttribute('data-n').indexOf(v) >= 0 ? '' : 'none'; }); };
  }
  function memberPicker() {
    var c = chById(S.cur); if (!c) return;
    var bg = G.modal('<div class="between"><h2>Thêm người vào "' + E(chName(c)) + '"</h2><button class="ghost" onclick="g32Close()">✕</button></div>' + pickerHtml([], S.members[c.id] || []) + '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" id="c49m_ok">Thêm</button></div>', true);
    var get = bindPicker(bg);
    bg.querySelector('#c49m_ok').onclick = function () { var ids = get(); if (!ids.length) { notice('Chọn ít nhất 1 người'); return; } api('/api/chat/channels/' + c.id + '/members', { method: 'POST', body: { add: ids } }).then(function (r) { if (!r.ok) return; closeModal(); S.memberRows[c.id] = r.data.members; S.members[c.id] = r.data.members.map(function (m) { return m.id; }); refreshChannels().then(paintSide); }); };
  }
  function editChannel() {
    var c = chById(S.cur); if (!c) return; var auto = c.refType !== '';
    var bg = G.modal('<div class="between"><h2>Cài đặt nhóm</h2><button class="ghost" onclick="g32Close()">✕</button></div><div class="c49-form">' +
      '<label class="full">Tên nhóm<input class="field" id="c49e_name" maxlength="120" value="' + E(c.name) + '"' + (auto ? ' disabled title="Tên lấy theo Dự án / phòng ban"' : '') + '></label>' +
      '<label class="full">Mô tả<input class="field" id="c49e_desc" maxlength="500" value="' + E(c.description) + '"></label>' +
      '<div class="full"><span class="c49-lab">Màu nhóm</span><div class="c49-sw">' + SWATCH.map(function (s) { return '<label style="--c:' + s + '"><input type="radio" name="c49e_col" value="' + s + '"' + (s === c.color ? ' checked' : '') + '><i></i></label>'; }).join('') + '</div></div>' +
      (c.refType !== 'company' ? '<label class="full c49-chk"><input type="checkbox" id="c49e_admins"' + (c.postMode === 'admins' ? ' checked' : '') + '> Chỉ trưởng / phó nhóm được đăng tin</label>' : '<p class="c49-muted full">Chế độ đăng tin của nhóm Toàn công ty chỉnh trong Cài đặt Trò chuyện (Admin).</p>') +
      '<label class="full c49-chk"><input type="checkbox" id="c49e_hist"' + (c.history === 'join' ? ' checked' : '') + '> Thành viên mới chỉ thấy tin từ lúc vào nhóm</label>' +
      '<div class="full"><span class="c49-lab">Tab link trên đầu nhóm</span><div id="c49e_tabs">' + (c.tabs || []).map(tabRow).join('') + '</div><button class="ghost c49-small" type="button" id="c49e_addtab">＋ Thêm link (Drive, Miro, Base…)</button></div>' +
      '</div><div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" id="c49e_ok">Lưu</button></div>', true);
    bg.querySelector('#c49e_addtab').onclick = function () { bg.querySelector('#c49e_tabs').insertAdjacentHTML('beforeend', tabRow({})); };
    bg.addEventListener('click', function (e) { if (e.target.classList.contains('c49-tabdel')) e.target.parentNode.remove(); });
    bg.querySelector('#c49e_ok').onclick = function () {
      var tabsV = [].slice.call(bg.querySelectorAll('.c49-tabrow')).map(function (r) { return { id: r.getAttribute('data-id') || '', label: r.querySelector('.l').value, url: r.querySelector('.u').value }; }).filter(function (t) { return t.label && t.url; });
      var body = { description: bg.querySelector('#c49e_desc').value, color: (bg.querySelector('input[name=c49e_col]:checked') || {}).value || '', history: bg.querySelector('#c49e_hist').checked ? 'join' : 'all', tabs: tabsV };
      if (!auto) body.name = bg.querySelector('#c49e_name').value;
      var ad = bg.querySelector('#c49e_admins'); if (ad) body.postMode = ad.checked ? 'admins' : 'all';
      api('/api/chat/channels/' + c.id, { method: 'PATCH', body: body }).then(function (r) { if (!r.ok) return; closeModal(); refreshChannels().then(function () { paintMain(); paintSide(); }); });
    };
  }
  function tabRow(t) { return '<div class="c49-tabrow" data-id="' + E(t.id || '') + '"><input class="field l" placeholder="Tên tab (VD: Drive)" maxlength="40" value="' + E(t.label || '') + '"><input class="field u" placeholder="https://…" value="' + E(t.url || '') + '"><button type="button" class="ghost c49-tabdel">✕</button></div>'; }
  function tabForm() {
    var c = chById(S.cur); if (!c) return;
    var bg = G.modal('<div class="between"><h2>Thêm tab link</h2><button class="ghost" onclick="g32Close()">✕</button></div><p class="c49-muted">Ghim link hay dùng lên đầu nhóm như Lark: Google Drive, Miro, Sitemap, Lark Base…</p><div class="c49-form"><label>Tên tab<input class="field" id="c49t_l" maxlength="40" placeholder="VD: Drive"></label><label>Đường dẫn<input class="field" id="c49t_u" placeholder="https://drive.google.com/…"></label></div><div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" id="c49t_ok">Thêm</button></div>');
    bg.querySelector('#c49t_ok').onclick = function () { var l = bg.querySelector('#c49t_l').value.trim(), u = bg.querySelector('#c49t_u').value.trim(); if (!l || !/^https?:\/\//i.test(u)) { notice('Nhập tên tab và link bắt đầu bằng https://'); return; } api('/api/chat/channels/' + c.id, { method: 'PATCH', body: { tabs: (c.tabs || []).concat([{ label: l, url: u }]) } }).then(function (r) { if (r.ok) { closeModal(); refreshChannels().then(paintHead); } }); };
  }
  function taskForm(m, pre) {
    var c = chById(S.cur); if (!c) return; pre = pre || {};
    var projects = (state.projects || []).filter(function (p) { return !['Done', 'Canceled'].includes(p.stage); });
    if (!projects.length) { notice('Anh/chị chưa tham gia dự án nào để tạo task'); return; }
    var first = plain(m && m.text || '').split('\n')[0].replace(/^>\s*/, '').slice(0, 200);
    var bg = G.modal('<div class="between"><h2>Tạo Task dự án</h2><button class="ghost" onclick="g32Close()">✕</button></div><div class="c49-form">' +
      '<label class="full">Tên task<input class="field" id="c49k_t" maxlength="300" value="' + E(pre.text || first) + '"></label>' +
      '<label>Dự án<select class="field" id="c49k_p">' + projects.map(function (p) { return '<option value="' + E(p.id) + '"' + (String(p.id) === String(c.projectId) ? ' selected' : '') + '>' + E((p.code ? p.code + ' · ' : '') + p.name) + '</option>'; }).join('') + '</select></label>' +
      '<label>Người làm<select class="field" id="c49k_a"><option value="">— Chưa giao —</option>' + peopleList().map(function (p) { return '<option' + (pre.assignee && fold(pre.assignee) === fold(p.name) ? ' selected' : '') + '>' + E(p.name) + '</option>'; }).join('') + '</select></label>' +
      '<label>Deadline<input class="field" type="date" id="c49k_d"></label><label>Ưu tiên<select class="field" id="c49k_pr"><option>Trung bình</option><option>Cao</option><option>Thấp</option></select></label></div>' +
      (m && m.id ? '<p class="c49-muted">Nội dung tin nhắn được chép vào mô tả task, kèm liên kết quay lại cuộc trò chuyện.</p>' : '') +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" id="c49k_ok">Tạo task</button></div>');
    bg.querySelector('#c49k_ok').onclick = function () {
      var body = { projectId: bg.querySelector('#c49k_p').value, task: bg.querySelector('#c49k_t').value, assignee: bg.querySelector('#c49k_a').value, deadline: bg.querySelector('#c49k_d').value, priority: bg.querySelector('#c49k_pr').value };
      var go = function (mid) { api('/api/chat/messages/' + mid + '/task', { method: 'POST', body: body }).then(function (r) { if (!r.ok) return; closeModal(); notice('Đã tạo task ' + r.data.task.code); if (window.GokuSync && GokuSync.pull) GokuSync.pull(); }); };
      if (m && m.id) go(m.id);
      else api('/api/chat/channels/' + c.id + '/messages', { method: 'POST', body: { text: '☑ ' + body.task } }).then(function (r) { if (r.ok) { addMsg(r.data.message); paintMsgs('bottom'); go(r.data.message.id); } });
    };
  }

  // ------------------------------------------------------------------ cài đặt (Admin)
  function settings() {
    if (ME().role !== 'admin') return;
    Promise.all([G.api('/api/chat/config'), G.api('/api/profile/config'), G.api('/api/chat/admin/channels')]).then(function (rs) {
      if (!rs[0].ok) { notice('Không tải được cài đặt'); return; }
      var C = rs[0].data.config, V = rs[0].data.vars, PC = rs[1].ok ? rs[1].data.config : {}, AC = rs[2].ok ? rs[2].data : { channels: [], stats: {} };
      var chk = function (id, on, label, hint) { return '<label class="c49-chk"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '> <span>' + label + (hint ? '<small>' + hint + '</small>' : '') + '</span></label>'; };
      var tpl = function (t, i) { return '<div class="c49-tpl" data-i="' + i + '"><textarea class="field" rows="4">' + E(t.text) + '</textarea><div><label>Áp dụng khi giá trị deal từ <input class="field" type="number" min="0" step="1000000" value="' + (t.minValue || 0) + '"> đ</label><button type="button" class="ghost c49-small" data-pv>Xem trước</button><button type="button" class="ghost c49-small c49-tpldel">Xoá mẫu</button></div><div class="c49-pv"></div></div>'; };
      var bg = G.modal('<div class="between"><h2>' + ic('chat') + ' Cài đặt Trò chuyện</h2><button class="ghost" onclick="g32Close()">✕</button></div><div class="c49-set">' +
        '<section><h4>Nhóm Toàn công ty</h4>' + chk('s_co_en', C.company.enabled, 'Bật nhóm Toàn công ty', 'Mọi tài khoản tự vào nhóm, ghim đầu danh sách') + '<label>Tên nhóm<input class="field" id="s_co_name" value="' + E(C.company.name) + '"></label>' +
        '<label>Ai được đăng tin<select class="field" id="s_co_mode"><option value="all"' + (C.company.postMode === 'all' ? ' selected' : '') + '>Mọi người cùng trao đổi</option><option value="admins"' + (C.company.postMode === 'admins' ? ' selected' : '') + '>Chỉ Admin / quản trị nhóm (người khác trả lời chủ đề, thả cảm xúc)</option></select></label></section>' +
        '<section><h4>Nhóm phòng ban</h4>' + chk('s_dp_role', C.dept.byRole, 'Tự tạo nhóm theo phòng ban', 'Kinh doanh, Marketing, Account, Sản xuất, Hồ sơ, Kế toán – theo vai trò tài khoản') + chk('s_dp_team', C.dept.byProdTeam, 'Tự tạo nhóm theo Team sản xuất', 'VD Team 3D, Team Web – theo ô "Team sản xuất" của tài khoản') + '</section>' +
        '<section><h4>Nhóm dự án</h4>' + chk('s_pj_en', C.project.enabled, 'Tự tạo nhóm cho dự án mới', 'Tên nhóm = tên dự án, PM làm trưởng nhóm') +
        '<label>Thời điểm tạo nhóm<select class="field" id="s_pj_tr"><option value="won"' + (C.project.trigger === 'won' ? ' selected' : '') + '>Ngay khi Cơ hội chuyển Chốt</option><option value="signed"' + (C.project.trigger === 'signed' ? ' selected' : '') + '>Khi Hợp đồng chuyển "Đã ký"</option></select></label>' +
        chk('s_pj_sales', C.project.includeSales, 'Thêm Sales của dự án') + chk('s_pj_acc', C.project.includeAccount, 'Thêm Account của dự án') + chk('s_pj_asg', C.project.includeAssignees, 'Thêm người được giao task') + chk('s_pj_arch', C.project.archiveOnEnd, 'Tự lưu trữ nhóm khi dự án Hoàn thành / Huỷ') +
        '<div class="c49-row2"><button class="ghost" type="button" id="s_pj_sync">Tạo nhóm cho dự án đang chạy</button><small>Dự án có từ trước bản V4.9 chưa có nhóm – bấm khi sẵn sàng chuyển trao đổi từ Lark sang CRM.</small></div></section>' +
        '<section><h4>Tin hệ thống trong nhóm dự án</h4>' + chk('s_sy_ct', C.system.contractSigned, 'Hợp đồng đã ký') + chk('s_sy_st', C.system.stageChange, 'Dự án chuyển giai đoạn') + '<p class="c49-muted">Đổi PM luôn được báo. Từ V5.1 không còn tin "Task / US hoàn thành" và "Task được giao" để trao đổi trong nhóm không bị trôi – người được giao vẫn tự vào nhóm và nhận thông báo cá nhân.</p></section>' +
        '<section class="wide"><h4>🎉 Tin chúc mừng khi Chốt deal</h4>' + chk('s_ce_en', C.celebrate.enabled, 'Bật tin chúc mừng tự động') + chk('s_ce_co', C.celebrate.toCompany, 'Gửi vào nhóm Toàn công ty') + chk('s_ce_sa', C.celebrate.toSales, 'Gửi thêm vào nhóm Phòng Kinh doanh') +
        chk('s_ce_hide', C.celebrate.hideValue, 'Ẩn giá trị deal', 'Nhóm toàn công ty có cả người không được xem doanh số – biến {gia_tri}, {doanh_so_thang} để trống, dòng chỉ chứa giá trị tự bỏ') +
        '<label>Deal chốt ngoài giờ (21:30–7:30)<select class="field" id="s_ce_q"><option value="send"' + (C.celebrate.quiet === 'send' ? ' selected' : '') + '>Gửi ngay</option><option value="defer"' + (C.celebrate.quiet === 'defer' ? ' selected' : '') + '>Dồn gửi lúc 8:30 sáng</option></select></label>' +
        '<div class="c49-row2"><span>Ảnh / GIF kèm tin: <b id="s_ce_imgname">' + (C.celebrate.image ? 'đã chọn' : 'chưa có') + '</b></span><button type="button" class="ghost c49-small" id="s_ce_img">Chọn ảnh</button>' + (C.celebrate.image ? '<button type="button" class="ghost c49-small" id="s_ce_imgx">Bỏ ảnh</button>' : '') + '</div>' +
        '<div class="c49-vars"><span>Biến (bấm để chèn):</span>' + Object.keys(V).map(function (k) { return '<button type="button" title="' + E(V[k]) + '" data-var="{' + k + '}">{' + k + '}</button>'; }).join('') + '</div>' +
        '<div id="s_tpls">' + C.celebrate.templates.map(tpl).join('') + '</div><button type="button" class="ghost c49-small" id="s_tpladd">＋ Thêm mẫu (hệ thống chọn ngẫu nhiên trong các mẫu cùng mức giá trị)</button>' +
        '<div class="c49-row2"><button type="button" class="ghost" id="s_ce_test">Gửi thử cho tôi</button><small>Tin thử vào "Ghi chú của tôi" – không ai khác thấy.</small></div></section>' +
        '<section><h4>Quyền & hồ sơ</h4><label>Ai được tự tạo nhóm<select class="field" id="s_cg"><option value="all"' + (C.createGroup === 'all' ? ' selected' : '') + '>Mọi nhân viên</option><option value="managers"' + (C.createGroup === 'managers' ? ' selected' : '') + '>Trưởng phòng trở lên</option><option value="admin"' + (C.createGroup === 'admin' ? ' selected' : '') + '>Chỉ Admin</option></select></label>' +
        '<label>Cho sửa tin nhắn trong (phút, 0 = không giới hạn)<input class="field" type="number" min="0" id="s_em" value="' + (C.editMinutes || 0) + '"></label>' +
        chk('s_pf_av', PC.lockAvatar, 'Khoá đổi ảnh đại diện', 'Chỉ Admin tải ảnh cho nhân viên (ảnh đồng phục)') + chk('s_pf_ti', PC.lockTitle, 'Khoá sửa chức danh') + '</section>' +
        '<section class="wide"><h4>Danh sách nhóm (' + AC.channels.length + ') · ' + (AC.stats.messages || 0) + ' tin nhắn · ' + ((AC.stats.files && AC.stats.files.n) || 0) + ' tệp ' + size((AC.stats.files && AC.stats.files.b) || 0) + '</h4><p class="c49-muted">Chat riêng không hiển thị ở đây và Admin không đọc được.</p><div class="c49-adminlist">' +
        AC.channels.map(function (x) { return '<div class="' + (x.deleted ? 'del' : x.archived ? 'arch' : '') + '"><span class="c49-dotc" style="background:' + E(x.color || '#999') + '"></span><b>' + E(x.name) + '</b><em>' + E(KIND[x.kind] || x.kind) + (x.deleted ? ' · đã giải tán' : x.archived ? ' · lưu trữ' : '') + '</em><span>' + x.members + ' người · ' + x.messages + ' tin</span><button type="button" class="ghost c49-small" data-join="' + x.id + '" data-restore="' + (x.deleted ? 1 : 0) + '">' + (x.deleted ? 'Khôi phục' : 'Tham gia') + '</button></div>'; }).join('') + '</div></section>' +
        '</div><div class="g32-actions"><button class="ghost" onclick="g32Close()">Đóng</button><button class="btn" id="s_save">Lưu cài đặt</button></div>', true);
      bg.querySelector('.g32-modal').classList.add('c49-setmodal');
      var lastTa = bg.querySelector('#s_tpls textarea'); var img = C.celebrate.image;
      bg.addEventListener('focusin', function (e) { if (e.target.matches('#s_tpls textarea')) lastTa = e.target; });
      bg.querySelectorAll('[data-var]').forEach(function (b) { b.onclick = function () { if (!lastTa) return; var p = lastTa.selectionStart; lastTa.value = lastTa.value.slice(0, p) + b.getAttribute('data-var') + lastTa.value.slice(p); lastTa.focus(); lastTa.selectionStart = lastTa.selectionEnd = p + b.getAttribute('data-var').length; }; });
      bg.querySelector('#s_tpladd').onclick = function () { var box = bg.querySelector('#s_tpls'); box.insertAdjacentHTML('beforeend', tpl({ text: '', minValue: 0 }, box.children.length)); };
      bg.addEventListener('click', function (e) {
        if (e.target.classList.contains('c49-tpldel')) { if (bg.querySelectorAll('.c49-tpl').length > 1) e.target.closest('.c49-tpl').remove(); else notice('Cần ít nhất 1 mẫu'); }
        if (e.target.hasAttribute('data-pv')) { var t = e.target.closest('.c49-tpl'); G.api('/api/chat/config/preview', { method: 'POST', body: { text: t.querySelector('textarea').value, hideValue: bg.querySelector('#s_ce_hide').checked } }).then(function (r) { if (r.ok) t.querySelector('.c49-pv').innerHTML = '<div class="c49-cele mini"><div class="c49-cele-in"><span class="c49-cele-ic">🏆</span><div class="c49-cele-t">' + fmt(r.data.text) + '</div></div></div><small class="c49-muted">Ví dụ theo deal: ' + E(r.data.deal.name || '') + '</small>'; }); }
        var j = e.target.getAttribute('data-join'); if (j) G.api('/api/chat/admin/channels/' + j + '/join', { method: 'POST', body: { restore: e.target.getAttribute('data-restore') === '1' } }).then(function (r) { if (r.ok) { closeModal(); refreshChannels().then(function () { if (page !== 'chat') goto('chat'); open(r.data.channel.id); }); } });
      });
      bg.querySelector('#s_pj_sync').onclick = function () { G.ask('Tạo nhóm trò chuyện cho tất cả dự án đang chạy (chưa Hoàn thành / Huỷ) mà chưa có nhóm?', { ok: 'Tạo nhóm' }).then(function (y) { if (y) G.api('/api/chat/admin/sync-projects', { method: 'POST', body: { mode: 'active' } }).then(function (r) { if (r.ok) { notice('Đã tạo ' + r.data.created + ' nhóm dự án'); refreshChannels(); settings(); } }); }); };
      bg.querySelector('#s_ce_img').onclick = function () { var i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = function () { var f = i.files[0]; if (!f) return; fetch('/api/files?ref=chat&name=' + encodeURIComponent(f.name), { method: 'POST', credentials: 'same-origin', body: f }).then(function (r) { return r.json(); }).then(function (d) { if (!d.ok) { notice(d.error); return; } img = d.file.id; bg.querySelector('#s_ce_imgname').textContent = d.file.name; }); }; i.click(); };
      var ix = bg.querySelector('#s_ce_imgx'); if (ix) ix.onclick = function () { img = ''; bg.querySelector('#s_ce_imgname').textContent = 'chưa có'; };
      var v = function (id) { return bg.querySelector('#' + id); };
      var collect = function () { return { company: { enabled: v('s_co_en').checked, name: v('s_co_name').value, postMode: v('s_co_mode').value }, dept: { byRole: v('s_dp_role').checked, byProdTeam: v('s_dp_team').checked },
        project: { enabled: v('s_pj_en').checked, trigger: v('s_pj_tr').value, includeSales: v('s_pj_sales').checked, includeAccount: v('s_pj_acc').checked, includeAssignees: v('s_pj_asg').checked, archiveOnEnd: v('s_pj_arch').checked },
        system: { contractSigned: v('s_sy_ct').checked, stageChange: v('s_sy_st').checked },
        celebrate: { enabled: v('s_ce_en').checked, toCompany: v('s_ce_co').checked, toSales: v('s_ce_sa').checked, hideValue: v('s_ce_hide').checked, quiet: v('s_ce_q').value, image: img, templates: [].slice.call(bg.querySelectorAll('.c49-tpl')).map(function (t, i) { return { id: 'mau-' + (i + 1), text: t.querySelector('textarea').value, minValue: Number(t.querySelector('input').value) || 0 }; }) },
        createGroup: v('s_cg').value, editMinutes: Number(v('s_em').value) || 0 }; };
      v('s_ce_test').onclick = function () { G.api('/api/chat/config', { method: 'PUT', body: collect() }).then(function (r) { if (!r.ok) { notice(r.data.error); return; } G.api('/api/chat/config/test', { method: 'POST', body: {} }).then(function (t) { notice(t.ok ? 'Đã gửi tin thử vào "Ghi chú của tôi"' : t.data.error); refreshChannels(); }); }); };
      v('s_save').onclick = function () {
        Promise.all([G.api('/api/chat/config', { method: 'PUT', body: collect() }), G.api('/api/profile/config', { method: 'PUT', body: { lockAvatar: v('s_pf_av').checked, lockTitle: v('s_pf_ti').checked } })]).then(function (rs2) {
          if (!rs2[0].ok) { notice(rs2[0].data.error || 'Không lưu được'); return; } closeModal(); notice('Đã lưu cài đặt Trò chuyện'); refreshChannels(); S.canCreate = true; bootstrap();
        });
      };
    });
  }
  window.GokuChat.settings = settings;

  // ------------------------------------------------------------------ gắn sự kiện
  function bind() {
    var r = root(); if (!r || r._b) return; r._b = true;
    r.addEventListener('click', onClick);
    r.addEventListener('input', function (e) { if (e.target.id === 'c49-q') { S.q = e.target.value; paintList(); } });
    r.addEventListener('scroll', function (e) {
      if (e.target.id !== 'c49-msgs') return;
      var b = e.target; S.scroll[S.cur] = { top: b.scrollTop, bottom: atBottom() }; S._stick = false;
      if (b.scrollTop < 120) loadOlder();
      if (atBottom()) { jumpBtn(); markRead(); }
    }, true);
    // kéo thả tệp vào khung chat
    r.addEventListener('dragover', function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], 'Files') >= 0 && S.cur) { e.preventDefault(); r.classList.add('drop'); } });
    r.addEventListener('dragleave', function (e) { if (e.target === r || !r.contains(e.relatedTarget)) r.classList.remove('drop'); });
    r.addEventListener('drop', function (e) { r.classList.remove('drop'); if (!e.dataTransfer || !e.dataTransfer.files.length || !S.cur) return; e.preventDefault(); attach(e.target.closest('.c49-side') && S.th ? 'thread' : 'main', [].slice.call(e.dataTransfer.files)); });
    // giữ lâu trên điện thoại → menu tin nhắn
    var hold = null;
    r.addEventListener('touchstart', function (e) { var m = e.target.closest('.c49-msg'); if (!m || e.target.closest('a,button,textarea')) return; hold = setTimeout(function () { var id = m.getAttribute('data-id'), msg = msgFind(id); if (msg && !msg.deletedAt) { navigator.vibrate && navigator.vibrate(15); if (X().sheet) X().sheet(m, msg, !!m.closest('.c49-side')); else msgMenu(m.querySelector('.c49-mb'), msg, !!m.closest('.c49-side')); } }, 480); }, { passive: true });
    r.addEventListener('touchend', function () { clearTimeout(hold); }); r.addEventListener('touchmove', function () { clearTimeout(hold); }, { passive: true });
  }

  // ------------------------------------------------------------------ móc vào CRM
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    try {
      navButton();
      document.body.classList.toggle('c49-on', page === 'chat'); document.body.classList.toggle('c49-cur', page === 'chat' && !!S.cur);
      if (page === 'adminCenter' && ME().role === 'admin') { var sn = document.querySelector('.v24-subnav'); if (sn && !sn.querySelector('.c49-adm')) { var ab = document.createElement('button'); ab.className = 'c49-adm'; ab.innerHTML = '<span>' + ic('chat') + '</span> Trò chuyện'; ab.onclick = settings; sn.appendChild(ab); } }
      if (page === 'chat') {
        var c = document.querySelector('main .content');
        if (c && !c.querySelector('#c49')) { c.innerHTML = view(); if (S.ready) { bind(); paintList(); paintMain(); paintSide(); } }
        if (!S.ready) bootstrap();
        document.querySelectorAll('.side .nav').forEach(function (n) { n.classList.toggle('active', n.classList.contains('c49-nav')); });
        badge(); presence();
      } else if (S.ready && S._wasChat) presence();
      S._wasChat = page === 'chat';
    } catch (e) { console.error('[v49 chat]', e); }
  });
  // trợ lý AI nhắc: tin nhắc tên chưa đọc
  if (typeof window.v2TaskListForAssistant === 'function') {
    var baseList = window.v2TaskListForAssistant;
    window.v2TaskListForAssistant = function () { var arr = baseList.apply(this, arguments) || []; try { var t = totals(); if (t.m) arr.unshift({ text: 'Trò chuyện: ' + t.m + ' tin nhắc tên anh/chị chưa đọc', due: '', _chat: true }); } catch (e) {} return arr; };
  }
  // vào thẳng từ thông báo đẩy: /#chat/<nhóm>/<chủ đề>
  window.addEventListener('hashchange', function () { var t = routeTarget(); if (t.c && S.ready) { if (page !== 'chat') { S.cur = null; goto('chat'); } if (t.m) jump(t.c, t.m, t.t); else open(t.c, t.t); } });
  // V5.4 · lõi dùng chung cho v54/chat.js (thanh hành động, chuyển tiếp, chọn nhiều, cờ, dịch, nhiệm vụ)
  window.GokuChat.core = { S: S, api: api, E: E, ic: ic, person: person, chById: chById, chName: chName, msgFind: msgFind, onUpdate: onUpdate, onClick: onClick, paintMsgs: paintMsgs, paintThread: paintThread, paintList: paintList, popover: popover, closePop: closePop, open: open, jump: jump, preview: preview, plain: plain, fmt: fmt, keyOf: keyOf,
    openEmo: openEmo, recent: recent, pushRecent: pushRecent, canPost: canPost, refreshChannels: refreshChannels, refreshComposer: refreshComposer, openThread: openThread, taskForm: taskForm, loadMembers: loadMembers, ago: ago, hhmm: hhmm, chAvatar: chAvatar, peopleList: peopleList, coarse: coarse, closeModal: closeModal, me: ME };
  setTimeout(bootstrap, 1200); // nạp sẵn để có số chưa đọc trên menu
})();
