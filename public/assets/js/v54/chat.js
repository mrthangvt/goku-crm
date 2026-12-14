/* Goku CRM V5.4 · Trò chuyện – thao tác tin nhắn kiểu Lark
   - Thanh hành động cạnh tin (rê chuột / bấm vào tin): 👍 nhanh, thả cảm xúc, Trả lời (trích dẫn), Chuyển tiếp, Trả lời theo chuỗi, "…"
   - Menu "…": Chọn nhiều, Gắn cờ, Ghim, Sao chép liên kết / nội dung, Dịch (AI máy chủ), Chỉnh sửa, Xoá, Thêm nhiệm vụ, Tạo Task dự án
   - Điện thoại: chạm giữ tin → bảng dưới đáy (bottom sheet)
   - Bấm chip cảm xúc → danh sách người đã thả (ảnh + tên), bỏ / thả cùng
   - Thanh định dạng trên ô nhập: đậm, nghiêng, gạch chân, highlight, danh sách số / chấm; Ctrl/Cmd+B/I/U; tự thêm số / chấm khi xuống dòng
   Gắn vào lõi v49/chat.js qua window.GokuChat.ext (lõi gọi các hàm này lúc vẽ / bấm). */
(function () {
  'use strict';
  var G = window.GOKU, GC = window.GokuChat;
  if (!GC || !GC.core) return; // Trò chuyện không chạy (bản offline chưa có máy chủ giả lập)
  var C = GC.core, S = C.S, E = C.E, F = window.GokuChatFormat;
  var server = G.mode === 'server';
  var SV = function (d) { return '<svg class="g463-ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var IC = {
    smile: SV('<circle cx="12" cy="12" r="9"/><path d="M8 14a4 4 0 0 0 8 0M9 9.5h.01M15 9.5h.01"/>'),
    reply: SV('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 5 5v6"/>'),
    fwd: SV('<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 0 0-5 5v6"/>'),
    thread: SV('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/>'),
    dots: SV('<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'),
    multi: SV('<path d="M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M11 6h9M11 12h9M11 18h9"/>'),
    flag: SV('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
    pin: SV('<path d="M9 4h6l-1 5 3 3v2H7v-2l3-3zM12 14v7"/>'),
    link: SV('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
    copy: SV('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
    tr: SV('<path d="M4 5h8M8 3v2M10 5c-.7 4-3 7-6 8.5M6 9c1 2 3 3.8 5 4.5"/><path d="M13 21l4-9 4 9M14.5 18h5"/>'),
    trash: SV('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
    todo: SV('<path d="M4 12.5l4 4L20 5"/><path d="M14 19h6"/>'),
    task: SV('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 12l2.5 2.5 4.5-5"/>'),
    edit: SV('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    plus: SV('<path d="M12 5v14M5 12h14"/>'),
    check: SV('<path d="M20 6L9 17l-5-5"/>'),
    x: SV('<path d="M6 6l12 12M18 6L6 18"/>'),
    bold: SV('<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" stroke-width="2.3"/>'),
    italic: SV('<path d="M10 5h8M6 19h8M14.5 5l-5 14"/>'),
    underline: SV('<path d="M7 4v6a5 5 0 0 0 10 0V4M5 20h14"/>'),
    hl: SV('<path d="M14.5 4.5l5 5L11 18H6v-5z"/><path d="M4 21h9" stroke-width="3" stroke="#facc15"/>'),
    ol: SV('<path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 5l1.5-1V9M3.6 13.2a1.3 1.3 0 0 1 2.4.7c0 .9-2.4 2.1-2.4 2.1H6M3.5 18.3h2.2l-1.2 1.4a1.2 1.2 0 1 1-1 1.8" stroke-width="1.4"/>'),
    ul: SV('<path d="M10 6h10M10 12h10M10 18h10"/><circle cx="5" cy="6" r="1.3" fill="currentColor"/><circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="5" cy="18" r="1.3" fill="currentColor"/>')
  };
  var icon = function (k) { return IC[k] || C.ic(k); };
  var QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🎉', '✅'];
  S.tr = S.tr || {}; S.replyTo = S.replyTo || {}; S.flags = S.flags || {}; S.sel = null; S.selMsg = null;
  var person = C.person;
  var me = function () { return S.me; };
  var isMgr = function (c) { return !!c && (['owner', 'admin'].indexOf(c.role) >= 0 || /^(admin|bod)$/.test((C.me() || {}).role || '')); };
  function repaint() { C.paintMsgs(true); if (S.th) C.paintThread(true); }
  function copyText(t, okMsg) {
    var done = function () { notice(okMsg || 'Đã sao chép'); };
    if (navigator.clipboard && window.isSecureContext !== false) return navigator.clipboard.writeText(t).then(done, fallback);
    fallback();
    function fallback() { var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { notice('Không sao chép được – hãy chép thủ công: ' + t); } ta.remove(); }
  }
  function msgLink(m) {
    var base = String(location.href).split('#')[0];
    return base + '#chat?c=' + m.channelId + '&m=' + m.id + (m.threadId && !m.alsoChannel ? '&t=' + m.threadId : '');
  }
  function short(m) { return m.kind === 'sticker' ? '[Sticker]' : (C.plain(m.text).replace(/\s+/g, ' ').trim() || ((m.files || []).length ? '📎 ' + m.files.map(function (f) { return f.name; }).join(', ') : '')); }
  function dayTime(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }) + ' ' + C.hhmm(iso); }

  // ------------------------------------------------------------------ thanh hành động cạnh tin nhắn
  function tbtn(act, m, title, inner, extra) { return '<button data-act="' + act + '" data-id="' + m.id + '" title="' + E(title) + '" aria-label="' + E(title) + '"' + (extra || '') + '>' + inner + '</button>'; }
  function tools(m, ctx) {
    if (!m.userId && m.kind !== 'celebrate') return '';
    var th = ctx.thread ? ' data-thread="1"' : '';
    return '<div class="c49-tools c54-bar" role="toolbar" aria-label="Thao tác tin nhắn">' +
      tbtn('x_q', m, 'Thả 👍', '<span class="c54-emo">👍</span>') +
      tbtn('emojis', m, 'Thả cảm xúc', icon('smile')) +
      tbtn('x_reply', m, 'Trả lời', icon('reply'), th) +
      tbtn('x_fwd', m, 'Chuyển tiếp', icon('fwd')) +
      (!ctx.thread ? '<button data-act="thread" data-id="' + m.id + '" data-ch="' + m.channelId + '" title="Trả lời theo chuỗi" aria-label="Trả lời theo chuỗi">' + icon('thread') + '</button>' : '') +
      tbtn('msgmenu', m, 'Thêm', icon('dots'), th) + '</div>';
  }
  function reactPicker(anchor, id) {
    var m = C.msgFind(id) || { reactions: {} }, r = m.reactions || {};
    C.popover(anchor, QUICK.map(function (x) { return '<button data-act="react" data-id="' + id + '" data-e="' + x + '"' + ((r[x] || []).indexOf(me()) >= 0 ? ' class="on"' : '') + ' aria-label="Thả ' + x + '">' + x + '</button>'; }).join('') +
      '<button class="c54-more" data-act="x_emofull" data-id="' + id + '" title="Tất cả biểu tượng" aria-label="Tất cả biểu tượng">' + icon('plus') + '</button>', 'react c54-quick');
  }
  // ------------------------------------------------------------------ menu "…"
  function items(m, inThread, sheet) {
    var c = C.chById(m.channelId) || C.chById(S.cur), mine = m.userId === me(), del = m.deletedAt;
    var sec = [];
    if (!inThread && !sheet) sec.push([['x_multi', 'multi', 'Chọn nhiều']]);
    sec.push([['x_flag', 'flag', S.flags[m.id] ? 'Bỏ gắn cờ' : 'Gắn cờ']]);
    var s3 = [['m_pin', 'pin', m.pinnedAt ? 'Bỏ ghim' : 'Ghim'], ['x_link', 'link', 'Sao chép liên kết tin nhắn']];
    if (m.text && !sheet) s3.push(['m_copy', 'copy', 'Sao chép nội dung']);
    if (S.translate && m.text && m.kind !== 'sticker') s3.push(['x_tr', 'tr', S.tr[m.id] && S.tr[m.id].text ? 'Ẩn bản dịch' : 'Dịch']);
    if (mine && m.kind === 'text' && m.text && !(m.meta && m.meta.fwd)) s3.push(['m_edit', 'edit', 'Chỉnh sửa']);
    if (mine || isMgr(c)) s3.push(['m_del', 'trash', 'Xoá', 'danger']);
    sec.push(s3);
    var s4 = [['x_todo', 'todo', 'Thêm nhiệm vụ']]; if (m.kind !== 'sticker') s4.push(['m_mktask', 'task', 'Tạo Task dự án']);
    sec.push(s4);
    if (sheet && !inThread) sec[0].unshift(['x_multi', 'multi', 'Chọn nhiều']);
    return del ? [] : sec;
  }
  function itemsHtml(sec, m, inThread) {
    return sec.map(function (g) { return g.map(function (x) { return '<button data-act="' + x[0] + '" data-id="' + m.id + '"' + (inThread ? ' data-thread="1"' : '') + (x[3] ? ' class="' + x[3] + '"' : '') + '><span class="c54-mi">' + icon(x[1]) + '</span>' + E(x[2]) + '</button>'; }).join(''); }).join('<hr>');
  }
  function menu(btn, m, inThread) { C.popover(btn, itemsHtml(items(m, inThread), m, inThread), 'menu c54-menu'); }
  // ------------------------------------------------------------------ điện thoại: chạm giữ → bảng dưới đáy
  function closeSheet() { document.querySelectorAll('.c54-sheet-bg').forEach(function (x) { x.classList.add('out'); setTimeout(function () { x.remove(); }, 160); }); }
  function sheet(el, m, inThread) {
    closeSheet(); C.closePop();
    var r = m.reactions || {}, th = inThread ? ' data-thread="1"' : '';
    var bg = document.createElement('div'); bg.className = 'c54-sheet-bg';
    bg.innerHTML = '<div class="c54-sheet" role="dialog" aria-label="Thao tác tin nhắn"><div class="c54-grip"></div>' +
      '<div class="c54-sh-prev"><b>' + E(m.userId ? person(m.userId).name : 'Goku CRM') + '</b><span>' + E(short(m).slice(0, 120)) + '</span></div>' +
      '<div class="c54-sh-emo">' + QUICK.map(function (x) { return '<button data-act="react" data-id="' + m.id + '" data-e="' + x + '"' + ((r[x] || []).indexOf(me()) >= 0 ? ' class="on"' : '') + '>' + x + '</button>'; }).join('') + '<button class="c54-more" data-act="x_emofull" data-id="' + m.id + '" aria-label="Tất cả biểu tượng">' + icon('plus') + '</button></div>' +
      '<div class="c54-sh-grid"><button data-act="x_reply" data-id="' + m.id + '"' + th + '>' + icon('reply') + '<span>Trả lời</span></button><button data-act="x_fwd" data-id="' + m.id + '">' + icon('fwd') + '<span>Chuyển tiếp</span></button>' +
      (!inThread ? '<button data-act="thread" data-id="' + m.id + '" data-ch="' + m.channelId + '">' + icon('thread') + '<span>Theo chuỗi</span></button>' : '') + (m.text ? '<button data-act="m_copy" data-id="' + m.id + '">' + icon('copy') + '<span>Sao chép</span></button>' : '') + '</div>' +
      '<div class="c54-sh-list">' + itemsHtml(items(m, inThread, true), m, inThread) + '</div></div>';
    document.body.appendChild(bg);
    bg.addEventListener('click', function (e) {
      if (e.target === bg) { closeSheet(); return; }
      var b = e.target.closest('[data-act]'); if (!b) return;
      closeSheet(); S._anchorMsg = m.id; C.onClick(e);
    });
  }

  // ------------------------------------------------------------------ cảm xúc: ai đã thả
  function reactorsHtml(m, emo) {
    var r = m.reactions || {}, keys = Object.keys(r); if (!keys.length) return '<p class="c49-empty">Chưa có cảm xúc.</p>';
    if (keys.indexOf(emo) < 0) emo = keys[0];
    var users = r[emo] || [], mine = users.indexOf(me()) >= 0;
    return '<div class="c54-rx"><div class="c54-rx-tabs" role="tablist">' + keys.map(function (k) { return '<button role="tab" aria-selected="' + (k === emo) + '" class="' + (k === emo ? 'on' : '') + '" data-act="x_rxtab" data-id="' + m.id + '" data-e="' + E(k) + '">' + k + ' <b>' + r[k].length + '</b></button>'; }).join('') + '</div>' +
      '<div class="c54-rx-list">' + users.map(function (u) { var p = person(u); return '<div class="c54-rx-u">' + G.avatarHtml(p, 30) + '<span class="c54-rx-t"><b>' + E(p.name) + (u === me() ? ' (bạn)' : '') + '</b><small>' + E(p.title || '') + '</small></span></div>'; }).join('') + '</div>' +
      '<div class="c54-rx-f"><button class="' + (mine ? 'ghost' : 'btn') + '" data-act="x_rxtoggle" data-id="' + m.id + '" data-e="' + E(emo) + '">' + (mine ? 'Bỏ cảm xúc ' + emo + ' của tôi' : 'Thả ' + emo + ' cùng mọi người') + '</button></div></div>';
  }
  function react(id, e) { return C.api('/api/chat/messages/' + id + '/react', { method: 'POST', body: { emoji: e } }).then(function (r) { if (r.ok) C.onUpdate(r.data.message); return r; }); }

  // ------------------------------------------------------------------ phần đầu / cuối nội dung tin: chuyển tiếp, trích dẫn, bản dịch, ô chọn
  function head(m, ctx) {
    var h = '', meta = m.meta || {};
    if (meta.fwd) { var f = meta.fwd; h += '<div class="c54-fwd">' + icon('fwd') + '<span>Chuyển tiếp từ <b>' + E(f.name || 'Goku CRM') + '</b>' + (f.channelName ? ' · ' + E(f.channelName) : '') + (f.at ? ' · ' + E(dayTime(f.at)) : '') + '</span></div>'; }
    if (meta.reply) {
      var q = meta.reply;
      h += '<button class="c54-quote' + (m.userId === me() ? ' mine' : '') + '" data-act="x_qjump" data-id="' + E(q.id) + '" data-ch="' + m.channelId + '" title="Xem tin được trả lời"><b>' + icon('reply') + ' ' + E(q.userId ? person(q.userId).name : 'Goku CRM') + '</b><span>' + (q.deleted ? '<i>Tin nhắn đã bị xoá</i>' : E(q.text || (q.kind === 'sticker' ? '[Sticker]' : q.files ? '📎 Tệp đính kèm' : ''))) + '</span></button>';
    }
    return h;
  }
  function after(m) {
    var t = S.tr[m.id]; if (!t) return '';
    if (t.loading) return '<div class="c54-tr loading"><small>' + icon('tr') + ' Đang dịch…</small></div>';
    if (t.error) return '<div class="c54-tr err"><small>' + E(t.error) + '</small></div>';
    var other = t.to === 'en' ? 'vi' : 'en';
    return '<div class="c54-tr"><small>' + icon('tr') + ' Bản dịch ' + (t.to === 'en' ? 'tiếng Anh' : 'tiếng Việt') + ' · AI<button data-act="x_tr" data-id="' + m.id + '" data-to="' + other + '">Dịch sang ' + (other === 'en' ? 'tiếng Anh' : 'tiếng Việt') + '</button><button data-act="x_trhide" data-id="' + m.id + '">Ẩn</button></small><div>' + (F ? F.render(t.text) : E(t.text)) + '</div></div>';
  }
  var selSync = false;
  function check(m, ctx) {
    if (S.sel && S.selCh !== S.cur) S.sel = null;
    if (!selSync) { selSync = true; setTimeout(function () { selSync = false; syncSel(); }, 0); }
    if (!S.sel || ctx.thread || m.deletedAt) return '';
    return '<button class="c54-chk' + (S.sel[m.id] ? ' on' : '') + '" data-act="x_selt" data-id="' + m.id + '" aria-pressed="' + !!S.sel[m.id] + '" aria-label="Chọn tin nhắn">' + icon('check') + '</button>';
  }

  // ------------------------------------------------------------------ chọn nhiều
  function syncSel() {
    var root = document.getElementById('c49'); if (!root) return;
    var on = !!S.sel && S.selCh === S.cur;
    root.classList.toggle('c54-selmode', on);
    var w = document.getElementById('c49-tabwrap'), bar = document.getElementById('c54-selbar');
    if (!on || !w || S.tab !== 'chat') { if (bar) bar.remove(); return; }
    var ids = Object.keys(S.sel), mineAll = ids.length && ids.every(function (k) { return S.sel[k].userId === me(); });
    var html = '<span class="c54-seln"><b>' + ids.length + '</b> tin đã chọn</span><span class="c54-sp"></span>' +
      '<button data-act="x_selfwd"' + (ids.length ? '' : ' disabled') + '>' + icon('fwd') + '<span>Chuyển tiếp</span></button>' +
      '<button data-act="x_selcopy"' + (ids.length ? '' : ' disabled') + '>' + icon('copy') + '<span>Sao chép</span></button>' +
      '<button data-act="x_seldel" class="danger"' + (mineAll ? '' : ' disabled title="Chỉ xoá hàng loạt được tin của mình"') + '>' + icon('trash') + '<span>Xoá</span></button>' +
      '<button data-act="x_selexit" class="c54-selx" aria-label="Thoát chọn nhiều">' + icon('x') + '<span>Huỷ</span></button>';
    if (!bar) { bar = document.createElement('div'); bar.id = 'c54-selbar'; bar.className = 'c54-selbar'; bar.setAttribute('role', 'toolbar'); w.appendChild(bar); }
    bar.innerHTML = html;
  }
  function selToggle(id) {
    var m = C.msgFind(id); if (!m || !S.sel || m.deletedAt || (!m.userId && m.kind !== 'celebrate')) return;
    if (S.sel[m.id]) delete S.sel[m.id];
    else { if (Object.keys(S.sel).length >= 20) { notice('Chọn tối đa 20 tin một lần'); return; } S.sel[m.id] = m; }
    var el = document.querySelector('#c49-msgs .c49-msg[data-id="' + m.id + '"]');
    if (el) { el.classList.toggle('c54-picked', !!S.sel[m.id]); var cb = el.querySelector('.c54-chk'); if (cb) { cb.classList.toggle('on', !!S.sel[m.id]); cb.setAttribute('aria-pressed', !!S.sel[m.id]); } }
    syncSel();
  }
  function selExit() { S.sel = null; repaint(); syncSel(); }
  function selected() { return Object.keys(S.sel || {}).map(function (k) { return S.sel[k]; }).sort(function (a, b) { return a.id - b.id; }); }

  // ------------------------------------------------------------------ thanh định dạng + trả lời trên ô nhập
  var FBTN = [['b', 'bold', 'In đậm (Ctrl+B)'], ['i', 'italic', 'In nghiêng (Ctrl+I)'], ['u', 'underline', 'Gạch chân (Ctrl+U)'], ['h', 'hl', 'Tô sáng – highlight (Ctrl+Shift+H)'], ['ol', 'ol', 'Danh sách đánh số'], ['ul', 'ul', 'Danh sách chấm đầu dòng']];
  function bar(where, key) {
    var rp = S.replyTo[key];
    return (rp ? '<div class="c54-replying">' + icon('reply') + '<span><b>Trả lời ' + E(rp.userId ? person(rp.userId).name : 'Goku CRM') + '</b><small>' + E(rp.text.slice(0, 140) || '📎 Tệp / sticker') + '</small></span><button data-act="x_unreply" data-w="' + where + '" title="Bỏ trả lời" aria-label="Bỏ trả lời">' + icon('x') + '</button></div>' : '') +
      '<div class="c54-fmt" role="toolbar" aria-label="Định dạng văn bản">' + FBTN.map(function (f, i) { return (i === 4 ? '<i class="c54-fsep"></i>' : '') + '<button type="button" data-act="x_fmt" data-k="' + f[0] + '" data-w="' + where + '" title="' + E(f[2]) + '" aria-label="' + E(f[2]) + '">' + icon(f[1]) + '</button>'; }).join('') + '</div>';
  }
  function setTa(ta, v, a, z) { ta.value = v; ta.focus(); try { ta.setSelectionRange(a, z); } catch (e) {} ta.dispatchEvent(new Event('input', { bubbles: true })); }
  function applyFmt(ta, k) {
    if (!F || !ta) return;
    var a = ta.selectionStart, z = ta.selectionEnd, r = k === 'ol' || k === 'ul' ? F.toggleList(ta.value, a, z, k) : F.wrap(ta.value, a, z, k);
    setTa(ta, r.value, r.start, r.end);
  }
  function keydown(e, ta) {
    if (!F) return false;
    var mod = e.ctrlKey || e.metaKey, k = String(e.key || '').toLowerCase();
    if (mod && !e.altKey && !e.shiftKey && (k === 'b' || k === 'i' || k === 'u')) { e.preventDefault(); applyFmt(ta, k); return true; }
    if (mod && e.shiftKey && !e.altKey && k === 'h') { e.preventDefault(); applyFmt(ta, 'h'); return true; }
    if (e.key === 'Enter' && !e.isComposing && (e.shiftKey || C.coarse) && ta.selectionStart === ta.selectionEnd) {
      var r = F.continueList(ta.value, ta.selectionStart);
      if (r) { e.preventDefault(); ta.value = r.value; ta.setSelectionRange(r.caret, r.caret); return true; }
    }
    return false;
  }
  function input(e, ta) {
    if (!F || !e || e.inputType !== 'insertText' || e.data !== ' ') return;
    var r = F.autoBullet(ta.value, ta.selectionStart); if (r) { ta.value = r.value; ta.setSelectionRange(r.caret, r.caret); }
  }
  // giữ con trỏ trong ô nhập khi bấm nút định dạng
  document.addEventListener('mousedown', function (e) { if (e.target.closest && e.target.closest('.c54-fmt button')) e.preventDefault(); }, true);

  // ------------------------------------------------------------------ danh sách "Đã gắn cờ"
  function loadFlags() {
    S._flagBusy = true;
    C.api('/api/chat/flags', { quiet: true }).then(function (r) { S._flagBusy = false; if (r.ok) { S.flagList = r.data.messages; if (S.filter === 'flags') C.paintList(); } });
  }
  function flagsHtml() {
    if (!S.flagList) { if (!S._flagBusy) loadFlags(); return '<p class="c49-empty">Đang tải tin đã gắn cờ…</p>'; }
    if (!S.flagList.length) return '<p class="c49-empty">' + icon('flag') + '<br>Chưa gắn cờ tin nào. Rê chuột vào tin → … → Gắn cờ để đánh dấu việc cần xem lại (chỉ mình anh/chị thấy).</p>';
    return S.flagList.map(function (m) {
      var c = C.chById(m.channelId) || {};
      return '<div class="c49-row c54-frow" role="button" tabindex="0" data-act="x_fjump" data-id="' + m.id + '" data-ch="' + m.channelId + '" data-t="' + (m.threadId && !m.alsoChannel ? m.threadId : '') + '">' + G.avatarHtml(person(m.userId), 40) +
        '<span class="c49-row-b"><span class="c49-row-t"><b>' + E(m.userId ? person(m.userId).name : 'Goku CRM') + '</b><em class="c54-fch">' + E(C.chName(c)) + '</em><time>' + C.ago(m.createdAt) + '</time></span><span class="c49-row-p">' + E(short(m).slice(0, 110)) + '</span></span>' +
        '<button class="c54-unflag" data-act="x_unflag" data-id="' + m.id + '" title="Bỏ gắn cờ" aria-label="Bỏ gắn cờ">' + icon('flag') + '</button></div>';
    }).join('');
  }
  function onFlag(d) {
    S.flagList = null; if (S.filter === 'flags') C.paintList();
    if (d && d.channelId === S.cur) repaint();
  }
  function setFlag(id, on) {
    return C.api('/api/chat/messages/' + id + '/flag', { method: 'POST', body: on === undefined ? {} : { flagged: on } }).then(function (r) {
      if (!r.ok) return; if (r.data.flagged) S.flags[r.data.id] = 1; else delete S.flags[r.data.id];
      notice(r.data.flagged ? 'Đã gắn cờ – xem lại trong bộ lọc "Đã gắn cờ"' : 'Đã bỏ gắn cờ'); onFlag({ channelId: S.cur });
    });
  }

  // ------------------------------------------------------------------ chuyển tiếp
  function forwardDialog(msgs) {
    msgs = msgs.filter(Boolean); if (!msgs.length) return;
    var chs = S.channels.filter(function (c) { return !c.archived && C.canPost(c, false); }).sort(function (a, b) { return (b.id === S.cur) - (a.id === S.cur) || String(b.lastAt).localeCompare(String(a.lastAt)); });
    var KIND = { company: 'Toàn công ty', dept: 'Chuyên môn', project: 'Dự án', group: 'Nhóm', dm: 'Riêng' };
    var bg = G.modal('<div class="between"><h2>' + icon('fwd') + ' Chuyển tiếp ' + (msgs.length > 1 ? msgs.length + ' tin nhắn' : 'tin nhắn') + '</h2><button class="ghost" onclick="g32Close()" aria-label="Đóng">✕</button></div>' +
      '<div class="c54-fw-prev">' + msgs.slice(0, 3).map(function (m) { return '<div><b>' + E(m.userId ? person(m.userId).name : 'Goku CRM') + ':</b> ' + E(short(m).slice(0, 140)) + '</div>'; }).join('') + (msgs.length > 3 ? '<div class="c49-muted">… và ' + (msgs.length - 3) + ' tin khác</div>' : '') + '</div>' +
      '<label class="c49-search light">' + C.ic('search') + '<input id="c54-fwq" placeholder="Tìm nhóm, đồng nghiệp…" autocomplete="off"></label>' +
      '<div class="c54-fw-list" id="c54-fwl">' + chs.map(function (c) { return '<label data-n="' + E(fold(C.chName(c) + ' ' + (c.description || ''))) + '"><input type="checkbox" value="' + c.id + '">' + C.chAvatar(c, 34) + '<span><b>' + E(C.chName(c)) + '</b><small>' + E(KIND[c.kind] || '') + (c.memberCount && c.kind !== 'dm' ? ' · ' + c.memberCount + ' thành viên' : '') + '</small></span></label>'; }).join('') + '</div>' +
      '<p class="c54-fw-picked" id="c54-fwp">Chọn tối đa 10 hội thoại</p>' +
      '<textarea class="field c54-fw-note" id="c54-fwnote" maxlength="2000" rows="2" placeholder="Thêm ghi chú gửi kèm (không bắt buộc)"></textarea>' +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" id="c54-fwok" disabled>Gửi</button></div>', true);
    bg.querySelector('.g32-modal') && bg.querySelector('.g32-modal').classList.add('c54-fwmodal');
    var list = bg.querySelector('#c54-fwl'), q = bg.querySelector('#c54-fwq'), okb = bg.querySelector('#c54-fwok'), pk = bg.querySelector('#c54-fwp');
    var picked = function () { return [].slice.call(list.querySelectorAll('input:checked')).map(function (i) { return Number(i.value); }); };
    list.addEventListener('change', function (e) {
      var n = picked(); if (n.length > 10) { e.target.checked = false; notice('Chọn tối đa 10 hội thoại'); n = picked(); }
      pk.textContent = n.length ? 'Gửi tới ' + n.length + ' hội thoại' : 'Chọn tối đa 10 hội thoại'; okb.disabled = !n.length;
    });
    q.oninput = function () { var v = fold(q.value); list.querySelectorAll('label').forEach(function (l) { l.style.display = !v || l.getAttribute('data-n').indexOf(v) >= 0 ? '' : 'none'; }); };
    setTimeout(function () { if (!C.coarse) q.focus(); }, 30);
    okb.onclick = function () {
      var ids = picked(); if (!ids.length) return; okb.disabled = true;
      C.api('/api/chat/forward', { method: 'POST', body: { messageIds: msgs.map(function (m) { return m.id; }), channelIds: ids, note: bg.querySelector('#c54-fwnote').value } }).then(function (r) {
        okb.disabled = false; if (!r.ok) return;
        C.closeModal(); notice('Đã chuyển tiếp tới ' + ids.length + ' hội thoại'); if (S.sel) selExit(); C.refreshChannels();
      });
    };
  }
  var fold = function (s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd'); };

  // ------------------------------------------------------------------ thêm nhiệm vụ (Việc cần làm)
  function todoDialog(m) {
    var c = C.chById(m.channelId); if (!c) return;
    var go = function () {
      var ids = c.kind === 'dm' ? [me(), c.dmUserId].filter(function (x, i, a) { return a.indexOf(x) === i; }) : (S.members[c.id] || [me()]);
      var opts = ids.map(person).sort(function (a, b) { return (b.id === me()) - (a.id === me()) || String(a.name).localeCompare(String(b.name), 'vi'); });
      var full = m.kind === 'sticker' ? '[Sticker]' : C.plain(m.text).trim(), first = (full.split('\n')[0] || short(m)).slice(0, 200);
      var d = new Date(Date.now() + 864e5), tomorrow = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      var bg = G.modal('<div class="between"><h2>' + icon('todo') + ' Thêm nhiệm vụ</h2><button class="ghost" onclick="g32Close()" aria-label="Đóng">✕</button></div>' +
        '<div class="c54-todo-src"><b>' + E(m.userId ? person(m.userId).name : 'Goku CRM') + '</b> · ' + E(C.chName(c)) + '<p>' + E((full || short(m)).slice(0, 400)) + '</p></div>' +
        '<div class="c49-form"><label class="full">Nội dung nhiệm vụ<input class="field" id="c54k_t" maxlength="300" value="' + E(first) + '"></label>' +
        '<label>Giao cho<select class="field" id="c54k_a">' + opts.map(function (p) { return '<option value="' + p.id + '">' + E(p.name + (p.id === me() ? ' (tôi)' : '')) + '</option>'; }).join('') + '</select></label>' +
        '<label>Ưu tiên<select class="field" id="c54k_p"><option>Bình thường</option><option>Cao</option><option>Thấp</option></select></label>' +
        '<label>Hạn chót<input class="field" type="date" id="c54k_d" value="' + tomorrow + '"></label><label>Giờ<input class="field" type="time" id="c54k_h" value="17:00"></label></div>' +
        '<p class="c49-muted">Nhiệm vụ được thêm vào <b>Việc cần làm</b> của người được giao, kèm nội dung và liên kết mở lại đúng tin nhắn này.</p>' +
        '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" id="c54k_ok">Thêm nhiệm vụ</button></div>');
      bg.querySelector('#c54k_ok').onclick = function () {
        var t = bg.querySelector('#c54k_t').value.trim(); if (!t) { notice('Nhập nội dung nhiệm vụ'); return; }
        var aid = Number(bg.querySelector('#c54k_a').value), btn = this; btn.disabled = true;
        C.api('/api/chat/messages/' + m.id + '/todo', { method: 'POST', body: { text: t, assigneeId: aid, due: bg.querySelector('#c54k_d').value, time: bg.querySelector('#c54k_h').value, priority: bg.querySelector('#c54k_p').value } }).then(function (r) {
          btn.disabled = false; if (!r.ok) return;
          C.closeModal(); notice('Đã thêm nhiệm vụ vào Việc cần làm' + (aid !== me() ? ' – giao ' + person(aid).name : ''));
          if (server && window.GokuSync && GokuSync.pull) GokuSync.pull();
        });
      };
    };
    if (c.kind === 'dm' || S.members[c.id]) go(); else C.loadMembers(c.id, go);
  }

  // ------------------------------------------------------------------ dịch
  function translate(id, to) {
    var m = C.msgFind(id); if (!m) return;
    S.tr[id] = { loading: true }; repaint();
    C.api('/api/chat/messages/' + id + '/translate', { method: 'POST', body: to ? { to: to } : {}, quiet: true }).then(function (r) {
      S.tr[id] = r.ok ? { text: r.data.text, to: r.data.to } : { error: (r.data && r.data.error) || 'Chưa dịch được' }; repaint();
    });
  }

  // ------------------------------------------------------------------ bấm trên vùng tin (không phải nút): chọn tin / chọn nhiều
  function bare(e) {
    var t = e.target; if (!t || !t.closest) return;
    var el = t.closest('.c49-msg[data-id]');
    if (S.sel && el && el.closest('#c49-msgs')) { if (!t.closest('a,img,textarea,input')) selToggle(el.getAttribute('data-id')); return; }
    if (C.coarse) return;
    var id = el && !t.closest('a,textarea,input,img') && !(window.getSelection && String(window.getSelection()).length) ? Number(el.getAttribute('data-id')) : null;
    if (S.selMsg === id) return;
    document.querySelectorAll('.c49-msg.c54-on').forEach(function (x) { x.classList.remove('c54-on'); });
    S.selMsg = id; if (el && id) el.classList.add('c54-on');
  }

  // ------------------------------------------------------------------ xử lý hành động
  function act(a, b, id, e) {
    var m = id ? C.msgFind(id) : null;
    switch (a) {
      case 'x_q': react(id, '👍'); break;
      case 'x_emofull': {
        C.closePop();
        var anchor = document.querySelector('.c49-msg[data-id="' + id + '"] .c49-mb') || document.querySelector('.c49-comp') || document.body;
        C.openEmo(anchor, 'r' + id, 'emoji'); break;
      }
      case 'x_reactors': { if (!m) { react(id, b.getAttribute('data-e')); break; } var p = C.popover(b, reactorsHtml(m, b.getAttribute('data-e')), 'menu c54-rxpop'), rb = b.getBoundingClientRect();
        if (window.innerWidth > 730) p.style.left = Math.max(8, Math.min(window.innerWidth - p.offsetWidth - 8, rb.left)) + 'px'; // mở về phía nội dung tin, không che danh sách hội thoại
        break; }
      case 'x_rxtab': { var pp = b.closest('.c49-pop'); if (pp && m) pp.innerHTML = reactorsHtml(m, b.getAttribute('data-e')); break; }
      case 'x_rxtoggle': C.closePop(); react(id, b.getAttribute('data-e')); break;
      case 'x_reply': {
        C.closePop(); if (!m) break;
        var w = b.getAttribute('data-thread') === '1' && S.th ? 'thread' : 'main', k = w === 'main' ? S.cur : 't' + S.th.root.id;
        S.replyTo[k] = { id: m.id, userId: m.userId, kind: m.kind, text: short(m) };
        C.refreshComposer(w); var ta = document.getElementById('c49-in-' + w); if (ta) ta.focus(); break;
      }
      case 'x_unreply': { var w2 = b.getAttribute('data-w'), k2 = w2 === 'main' ? S.cur : 't' + (S.th && S.th.root.id); delete S.replyTo[k2]; C.refreshComposer(w2); break; }
      case 'x_fwd': C.closePop(); if (m) forwardDialog([m]); break;
      case 'x_multi': C.closePop(); if (!m) break; S.sel = {}; S.selCh = S.cur; S.selMsg = null; if (!m.deletedAt) S.sel[m.id] = m; repaint(); syncSel(); break;
      case 'x_selt': selToggle(id); break;
      case 'x_selexit': selExit(); break;
      case 'x_selfwd': forwardDialog(selected()); break;
      case 'x_selcopy': { var txt = selected().map(function (x) { return (x.userId ? person(x.userId).name : 'Goku CRM') + ' (' + dayTime(x.createdAt) + '): ' + (x.kind === 'sticker' ? '[Sticker]' : C.plain(x.text)) + ((x.files || []).length ? ' [' + x.files.map(function (f) { return f.name; }).join(', ') + ']' : ''); }).join('\n'); copyText(txt, 'Đã sao chép ' + selected().length + ' tin'); break; }
      case 'x_seldel': {
        var sl = selected(); if (!sl.length || sl.some(function (x) { return x.userId !== me(); })) { notice('Chỉ xoá hàng loạt được tin của mình'); break; }
        G.ask('Xoá ' + sl.length + ' tin nhắn đã chọn? Mọi người trong hội thoại sẽ thấy "Tin nhắn đã bị xoá".', { ok: 'Xoá', danger: true }).then(function (y) {
          if (!y) return;
          C.api('/api/chat/bulk-delete', { method: 'POST', body: { ids: sl.map(function (x) { return x.id; }) } }).then(function (r) { if (!r.ok) return; (r.data.messages || []).forEach(C.onUpdate); notice('Đã xoá ' + r.data.deleted.length + ' tin'); selExit(); });
        }); break;
      }
      case 'x_flag': C.closePop(); setFlag(id); break;
      case 'x_unflag': setFlag(id, false); break;
      case 'x_fjump': C.jump(Number(b.getAttribute('data-ch')), Number(id), Number(b.getAttribute('data-t')) || null); break;
      case 'x_link': C.closePop(); if (m) copyText(msgLink(m), 'Đã sao chép liên kết tin nhắn'); break;
      case 'x_tr': C.closePop(); if (S.tr[id] && S.tr[id].text && !b.getAttribute('data-to')) { delete S.tr[id]; repaint(); } else translate(id, b.getAttribute('data-to') || ''); break;
      case 'x_trhide': delete S.tr[id]; repaint(); break;
      case 'x_todo': C.closePop(); if (m) todoDialog(m); break;
      case 'x_qjump': {
        var qid = Number(id), here = document.querySelector('#c49-msgs .c49-msg[data-id="' + qid + '"]') || document.querySelector('#c49-th .c49-msg[data-id="' + qid + '"]');
        if (here) { here.classList.remove('hl'); void here.offsetWidth; here.classList.add('hl'); here.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
        else C.jump(Number(b.getAttribute('data-ch')), qid, null);
        break;
      }
      case 'x_fmt': { var t2 = document.getElementById('c49-in-' + b.getAttribute('data-w')); applyFmt(t2, b.getAttribute('data-k')); break; }
    }
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (document.querySelector('.c54-sheet-bg')) closeSheet(); else if (S.sel && typeof page !== 'undefined' && page === 'chat' && !document.querySelector('.g32-modal-bg,.g32-modal')) selExit(); } });

  GC.ext = { tools: tools, menu: menu, sheet: sheet, reactPicker: reactPicker, act: act, bare: bare, head: head, after: after, check: check, bar: bar, keydown: keydown, input: input, flagsHtml: flagsHtml, onFlag: onFlag, icon: icon };
  GC.v54 = { forward: forwardDialog, todo: todoDialog, link: msgLink, quick: QUICK };
})();
