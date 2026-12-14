/* Goku CRM V5.13 → V5.17 · Dự án → Project Manager (modul CRM, chuyển từ ứng dụng chạy thử pm.goku.agency)
   Giao diện chạy trong khung cố định của thẻ "Project Manager" (v54/projects.js) – CRM vẽ lại trang không làm mất chỗ đang xem.
   Danh sách dự án → dự án: Milestone view (bảng) / Timeline view (trục thời gian zoom Tháng–Tuần–Ngày–Chi tiết), bảng bên phải
   lịch sử hạng mục, node Milestone / Feedback / Input (nội dung ≤ 50 ký tự + đường dẫn file gốc + ảnh xem trước thu nhỏ trong
   trình duyệt), deadline có lý do, biểu đồ tiến độ, xem tại ngày, phân quyền, chuyển dữ liệu từ Goku PM. Quy tắc: v513/pmx-calc.js. */
(function () {
  'use strict';
  var G = window.GOKU, P = window.GokuPmx; if (!G || !P) return;
  var server = G.mode === 'server', U = G.user || {};
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var LS = 'goku-pmx513-' + (U.id || 'demo');
  var S = { host: null, root: null, view: 'list', pid: null, list: null, board: null, me: null, loading: false, err: '',
    f: { statuses: [], q: '', mine: false, pm: '' }, lf: { q: '', statuses: [], mine: false, pmText: '', prio: '', sort: '' }, mode: 'milestone', collapsed: {}, listOpen: {}, asOf: '', px: 44, chart: null, showChart: false,
    panel: null, dlg: null, menu: null, rename: null, poll: null, busy: false, tlScroll: null };
  try { var sv = JSON.parse(localStorage.getItem(LS) || '{}'); if (sv.mode) S.mode = sv.mode; if (sv.px) S.px = sv.px; if (sv.pid) S.lastPid = sv.pid; } catch (e) {}
  var keep = function () { try { localStorage.setItem(LS, JSON.stringify({ mode: S.mode, px: S.px, pid: S.pid })); } catch (e) {} };


  // ------------------------------------------------------------------ V5.17: biểu tượng nét đơn sắc (theo màu chữ, không dùng emoji màu)
  var IC = { search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.5-4.5"/>', bot: '<rect x="4" y="8" width="16" height="11" rx="2.5"/><path d="M12 8V4.5M9 13v2M15 13v2M2 12.5v3M22 12.5v3"/><circle cx="12" cy="3.6" r="1"/>',
    download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>', upload: '<path d="M12 20V9M7 13l5-5 5 5M5 4h14"/>', sliders: '<path d="M4 6h8M16 6h4M4 12h3M11 12h9M4 18h10M18 18h2"/><circle cx="14" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
    users: '<circle cx="9" cy="8" r="3.4"/><path d="M2.5 20c0-3.5 2.9-5.8 6.5-5.8s6.5 2.3 6.5 5.8M16 4.9a3.2 3.2 0 0 1 0 6.2M18 14.6c2.2.7 3.6 2.6 3.6 5.4"/>', chart: '<path d="M4 20h16M5 15l4.5-5 4 3L19 6"/>',
    history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4.5V9H8M12 8v4.2l3 1.8"/>', pen: '<path d="M4 20h4L19.5 8.5l-4-4L4 16v4zM13.5 6.5l4 4"/>', target: '<circle cx="12" cy="12" r="6.5"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/>', play: '<path d="M7 5l12 7-12 7z"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.2 3.4 3.2 14.6 0 18M12 3c-3.2 3.4-3.2 14.6 0 18"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>', cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
    flag: '<path d="M5 21V4h11l-2 4 2 4H5"/>', warn: '<path d="M12 4l9 16H3zM12 10v4M12 17v.4"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', sheet: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16"/>',
    code: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', check: '<path d="M5 12.5l4.5 4.5L19 7"/>', shield: '<path d="M12 3l8 3v6c0 5-3.4 8-8 9-4.6-1-8-4-8-9V6z"/>',
    chat: '<path d="M4 5h16v11H9.5L4 20z"/>', flame: '<path d="M12 3c.8 4 5 5.2 5 10.2a5 5 0 0 1-10 0c0-2 .9-3.2 2-4.2.1 2 .9 3 2 3.2-.2-3-1-5.2 1-9.2z"/>', undo: '<path d="M4 9h10a5 5 0 0 1 0 10H8M4 9l4-4M4 9l4 4"/>' };
  var I = function (n) { return '<svg class="pmx-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[n] || '') + '</svg>'; };

  // ------------------------------------------------------------------ tiện ích
  function api(url, opt) {
    return G.api(url, opt).then(function (r) { if (!r.ok) throw Object.assign(new Error((r.data && r.data.error) || ('Lỗi ' + r.status)), { status: r.status }); return r.data; });
  }
  var toast = function (m) { if (typeof notice === 'function') notice(m); };
  var fmtDay = function (k) { if (!k) return '—'; var s = String(k).slice(0, 10).split('-'); return s.length === 3 ? s[2] + '/' + s[1] + '/' + s[0] : k; };
  var dayOf = function (iso) { return iso ? P.dayOf(iso) : ''; };
  var fmtAt = function (iso) { if (!iso) return '—'; var d = dayOf(iso).split('-'), tm = new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(11, 16); return tm + ' ' + d[2] + '/' + d[1] + '/' + d[0].slice(2); };
  var short = function (iso) { var d = dayOf(iso).split('-'); return d.length === 3 ? d[2] + '-' + d[1] : ''; };
  var pct = function (n) { return (Math.round((Number(n) || 0) * 10) / 10).toLocaleString('vi-VN') + '%'; };
  var av = function (u, s) { return G.avatarHtml ? G.avatarHtml({ id: /^\d+$/.test(String(u.id)) ? Number(u.id) : null, name: u.name, avatar: u.avatar }, s || 22) : '<b>' + E((u.name || '?').slice(0, 1)) + '</b>'; };
  var avs = function (list, max) { list = list || []; max = max || 3; if (!list.length) return '<span class="pmx-lab">—</span>'; return '<span class="pmx-avs">' + list.slice(0, max).map(function (u) { return av(u, 22); }).join('') + (list.length > max ? '<em>+' + (list.length - max) + '</em>' : list.length === 1 ? '<em style="margin-left:12px;color:#1b2740">' + E(list[0].name.split(' ').slice(-1)[0]) + '</em>' : '') + '</span>'; };
  var pill = function (st) { return '<span class="pmx-pill ' + st + '">' + E(P.STATUS_LABEL[st] || st) + '</span>'; };
  var slipPill = function (s) { if (!s || !s.flag) return ''; var t = s.flag === 'late' ? 'Trễ ' + s.daysLate + ' ngày' : s.flag === 'at_risk' ? 'Có nguy cơ' : 'Xong trễ ' + s.daysLate + ' ngày'; return '<span class="pmx-pill ' + s.flag + '">' + t + '</span>'; };
  var bar = function (p) { return '<span class="pmx-bar"><i><b style="width:' + Math.max(0, Math.min(100, p)) + '%"></b></i>' + pct(p) + '</span>'; };
  var msById = function () { var m = {}; (S.board ? S.board.milestones : []).forEach(function (x) { m[x.id] = x; }); return m; };
  function nodeColor(n) { if (n.kind === 'feedback') return P.FEEDBACK_COLOR; if (n.kind === 'input') return P.INPUT_COLOR; var m = msById()[n.milestoneId]; return m ? m.color : '#888'; }
  function nodeLabel(n) { if (n.kind !== 'progress') return P.KIND_LABEL[n.kind]; var m = msById()[n.milestoneId]; return m ? m.name : 'Milestone'; }
  function thumb(n, size) {
    size = size || 36; var c = nodeColor(n), st = 'width:' + size + 'px;height:' + size + 'px;border-color:' + c;
    if (n.image) return '<img class="pmx-th" style="' + st + '" src="' + E(n.image.thumbUrl) + '" alt="" loading="lazy">';
    return '<span class="pmx-th ph" style="' + st + ';color:' + c + ';background:' + c + '1a">' + E((nodeLabel(n) || '?').slice(0, 1).toUpperCase()) + '</span>';
  }
  var me = function () { return S.me || { canManage: false, canNode: false, id: String(U.id || '') }; };
  var allNodes = function () { var out = []; if (!S.board) return out; S.board.modules.forEach(function (m) { out = out.concat(m.nodes); m.deliverables.forEach(function (d) { out = out.concat(d.nodes); }); }); return out; };
  var findNode = function (id) { return allNodes().find(function (n) { return n.id === id; }); };
  var findDel = function (id) { var r = null; (S.board ? S.board.modules : []).forEach(function (m) { m.deliverables.forEach(function (d) { if (d.id === id) r = { d: d, m: m }; }); }); return r; };
  var findMod = function (id) { return S.board ? S.board.modules.find(function (m) { return m.id === id; }) : null; };
  var people = function () { return (S.me && S.me.people) || []; };
  var pmPeople = function () { return people().filter(function (p) { return p.level === 'manage' || p.level === 'admin'; }); };
  var isFinal = function (d) { return d.rollup.status === 'complete'; };
  var readonly = function () { return !!S.asOf; };

  // ------------------------------------------------------------------ nạp dữ liệu
  function loadMe() { return api('/api/pmx/me').then(function (d) { S.me = d; return d; }); }
  function loadList() { S.loading = true; draw(); return api('/api/pmx/projects').then(function (d) { S.list = d.projects; S.listToday = d.today; S.loading = false; S.err = ''; draw(); }).catch(function (e) { S.loading = false; S.err = e.message; draw(); }); }
  function loadBoard(silent) {
    if (!S.pid) return Promise.resolve();
    if (!silent) { S.loading = true; draw(); }
    return api('/api/pmx/projects/' + encodeURIComponent(S.pid) + '/board' + (S.asOf ? '?asOf=' + S.asOf : '')).then(function (d) {
      S.board = d; S.loading = false; S.err = ''; if (S.showChart) loadChart(); draw();
    }).catch(function (e) { S.loading = false; S.err = e.message; if (e.status === 404) { S.view = 'list'; S.pid = null; keep(); loadList(); } draw(); });
  }
  function loadChart() { if (!S.pid) return; api('/api/pmx/projects/' + encodeURIComponent(S.pid) + '/series').then(function (d) { S.chart = d; draw(); }).catch(function (e) { toast(e.message); }); }
  function startPoll() {
    stopPoll();
    S.poll = setInterval(function () {
      if (S.view !== 'project' || !S.pid || S.asOf || S.dlg || S.rename || document.hidden || !visible()) return;
      api('/api/pmx/projects/' + encodeURIComponent(S.pid) + '/version').then(function (d) { if (S.board && d.version !== S.board.project.version && !S.dlg) loadBoard(true); }).catch(function () {});
    }, 12000);
  }
  function stopPoll() { if (S.poll) clearInterval(S.poll); S.poll = null; }
  var visible = function () { return S.host && S.host.style.display !== 'none'; };
  function mutate(p, okMsg) { S.busy = true; return p.then(function (r) { S.busy = false; if (okMsg) toast(okMsg); return (S.view === 'project' ? loadBoard(true) : loadList()).then(function () { return r; }); }).catch(function (e) { S.busy = false; toast(e.message); throw e; }); }

  // ------------------------------------------------------------------ khung
  function draw() {
    if (!S.root) return;
    var sc = S.root.querySelector('.pmx-body'), keepTop = sc ? sc.scrollTop : 0, keepLeft = sc ? sc.scrollLeft : 0;
    var html = S.view === 'project' ? projectView() : listView();
    S.root.innerHTML = html + (S.panel ? panelHtml() : '') + (S.dlg ? S.dlg.html() : '') + (S.menu ? S.menu.html : '');
    var b = S.root.querySelector('.pmx-body'); if (b) { b.scrollTop = keepTop; b.scrollLeft = S.tlJump != null ? S.tlJump : keepLeft; S.tlJump = null; }
    if (S.dlg && S.dlg.after) S.dlg.after(S.root.querySelector('.pmx-dlg'));
    if (S.view === 'project' && S.mode === 'timeline') bindTimeline();
    syncHs();
    var mn = S.root.querySelector('.pmx-menu,.pmx-fan');
    if (mn) { // V5.17: menu không bị che ở đáy / mép phải (cả điện thoại): lật lên trên hoặc cuộn trong menu
      var hr0 = S.root.getBoundingClientRect(), H = Math.min(S.root.clientHeight, window.innerHeight - hr0.top), W = S.root.clientWidth;
      if (mn.offsetTop + mn.offsetHeight > H - 6) { var up = S.menu && S.menu.anchorTop != null ? S.menu.anchorTop - mn.offsetHeight - 4 : H - mn.offsetHeight - 6; if (up < 6) up = Math.max(6, H - mn.offsetHeight - 6); if (up <= 6) { up = 6; mn.style.maxHeight = (H - 12) + 'px'; mn.style.overflowY = 'auto'; } mn.style.top = up + 'px'; }
      if (mn.offsetLeft + mn.offsetWidth > W - 6) mn.style.left = Math.max(6, W - mn.offsetWidth - 6) + 'px';
    }
    var rn = S.root.querySelector('[data-rn]'); if (rn && S.rename && S.rename.fresh) { S.rename.fresh = 0; rn.focus(); rn.select(); }
  }
  function mount(host) {
    S.host = host; host.classList.add('pmx-on');
    if (!S.root || !host.contains(S.root)) { host.innerHTML = '<div class="pmx"></div>'; S.root = host.firstChild; bindRoot(); }
    if (!server) { S.root.innerHTML = '<div class="pmx-empty"><h3>Project Manager</h3>Bản offline không có dữ liệu Project Manager – mở CRM trên máy chủ để dùng.</div>'; return; }
    if (!S.me) loadMe().then(function () {
      if (S.lastPid) { openProject(S.lastPid); } else loadList();
    }).catch(function (e) { S.root.innerHTML = '<div class="pmx-empty"><h3>Project Manager</h3>' + E(e.status === 404 ? 'Máy chủ CRM chưa có bản cập nhật V5.13 (modul Dự án).' : e.message) + '</div>'; });
    startPoll();
  }
  function openProject(id) { S.view = 'project'; S.pid = id; S.board = null; S.panel = null; S.asOf = ''; S.chart = null; S.f = { statuses: [], q: '', mine: false }; keep(); loadBoard(); }
  function backToList() { S.view = 'list'; S.asOf = ''; S.pid = null; S.board = null; S.panel = null; keep(); loadList(); }

  // ------------------------------------------------------------------ V5.16: ưu tiên, bộ đếm ngày, chấm trạng thái
  var PR = { urgent: 'Khẩn', high: 'Cao', normal: 'Bình thường', low: 'Thấp' }, PR_RANK = { urgent: 0, high: 1, normal: 2, low: 3 }, STALE = 5;
  var todayIdx = function () { return S.asOf ? P.dayIdxOfKey(S.asOf) : P.dayIdx(Date.now()); };
  var daysSince = function (iso) { return iso ? Math.max(0, todayIdx() - P.dayIdx(iso)) : null; };
  var dot = function (st) { return '<i class="pmx-dot s-' + E(st) + '" title="' + E(P.STATUS_LABEL[st] || '') + '"></i>'; };
  /** Chip ưu tiên; edit = { k: 'proj' | 'del', id } → bấm để đổi (PM) */
  function prioChip(p, edit) {
    p = PR[p] ? p : 'normal';
    return '<span class="pmx-pr p-' + p + (edit ? ' clk' : '') + '"' + (edit ? ' data-a="prio" data-k="' + edit.k + '" data-id="' + E(edit.id) + '" title="Đổi mức độ ưu tiên"' : '') + '>' + (p === 'urgent' ? I('flame') + ' ' : p === 'high' ? '▲ ' : p === 'low' ? '▽ ' : '') + PR[p] + '</span>';
  }
  /** Bộ đếm ngày: n ngày (+ nhãn), tô vàng ≥ 5 ngày không cập nhật, đỏ ≥ 10 ngày – chỉ khi chưa hoàn thành */
  function dayChip(n, idle, done, title, pre) {
    if (n == null) return '<span class="pmx-lab">—</span>';
    var lv = done ? '' : idle != null && idle >= STALE * 2 ? ' w2' : idle != null && idle >= STALE ? ' w1' : '';
    return '<span class="pmx-days' + lv + '" title="' + E(title || '') + '">' + (pre ? '<em>' + E(pre) + '</em>' : '') + n + ' ngày</span>';
  }
  function fbBadge(n) { return n ? '<span class="pmx-fbb" title="' + n + ' feedback chưa xử lý">' + I('chat') + ' ' + n + '</span>' : ''; }
  function deadlineCell(deadline, slip, hist) {
    return (deadline ? '<span class="pmx-dl ' + ((slip && slip.flag) || '') + '">' + fmtDay(deadline) + '</span>' : '<span class="pmx-lab">—</span>') + (hist ? '<button class="pmx-ic pmx-hist-ic" data-a="dlHistory" title="Lịch sử đổi deadline">' + I('history') + '</button>' : '') + ' ' + slipPill(slip);
  }
  var statusChecks = function (sel, act) { return '<span class="pmx-grp"><span class="pmx-lab">Status</span>' + ['not_started', 'in_progress', 'complete'].map(function (s) { return '<label class="pmx-ck"><input type="checkbox" data-a="' + act + '" data-v="' + s + '"' + (sel.indexOf(s) >= 0 ? ' checked' : '') + '>' + dot(s) + P.STATUS_LABEL[s] + '</label>'; }).join('') + '</span>'; };
  var hsHtml = '<div class="pmx-hs" hidden><i></i></div>';


  // ------------------------------------------------------------------ V5.17: sửa nhanh tên (nút bút sau tên) · cột hẹp
  var narrow = function () { return S.root && S.root.clientWidth < 720; };
  /** Ô tên: bình thường = tên (cắt …) + nút bút; đang sửa = ô nhập (Enter lưu, Esc bỏ) */
  function nameCell(k, id, name, cls, can, attrs) {
    if (S.rename && S.rename.k === k && S.rename.id === id) return '<input class="pmx-rnin" data-rn maxlength="200" value="' + E(name) + '">';
    return '<span class="pmx-name' + (cls ? ' ' + cls : '') + '"' + (attrs || '') + ' title="' + E(name) + '">' + E(name) + '</span>' + (can ? '<button class="pmx-ic pmx-pen" data-a="rename" data-k="' + k + '" data-id="' + E(id) + '" title="Sửa nhanh tên">' + I('pen') + '</button>' : '');
  }
  function renameCommit(save) {
    var r = S.rename, inp = S.root.querySelector('[data-rn]'); if (!r) return; S.rename = null;
    var v = inp ? inp.value.trim() : '';
    if (!save || !v || v === r.name) return draw();
    mutate(api('/api/pmx/' + { proj: 'projects', mod: 'modules', del: 'deliverables' }[r.k] + '/' + encodeURIComponent(r.id), { method: 'PATCH', body: { name: v } }), 'Đã đổi tên').catch(function () {});
  }
  function renameStart(k, id) {
    var name = '';
    if (k === 'proj') name = (((S.list || []).find(function (p) { return p.id === id; })) || (S.board && S.board.project.id === id ? S.board.project : {})).name;
    else if (k === 'mod') { (S.list || []).forEach(function (p) { p.modules.forEach(function (x) { if (x.id === id) name = x.name; }); }); if (S.board && findMod(id)) name = findMod(id).name; }
    else name = (findDel(id) || { d: {} }).d.name;
    if (name == null || name === '') return;
    S.menu = null; S.rename = { k: k, id: id, name: name, fresh: 1 }; draw();
  }

  // ------------------------------------------------------------------ danh sách dự án
  function listRows() {
    var list = S.list || [], f = S.lf, q = P.norm(f.q), pmq = P.norm(f.pmText);
    var rows = list.filter(function (p) {
      var pmNames = p.pms.concat.apply(p.pms, p.modules.map(function (x) { return x.pms; })).map(function (u) { return P.norm(u.name); });
      return (!q || P.norm(p.name + ' ' + (p.clientName || '') + ' ' + p.modules.map(function (x) { return x.name; }).join(' ')).indexOf(q) >= 0) && (!f.statuses.length || f.statuses.indexOf(p.rollup.status) >= 0) && (!f.mine || p.mine) &&
        (!pmq || pmNames.some(function (n) { return n.indexOf(pmq) >= 0; })) && (!f.prio || (f.prio === 'top' ? PR_RANK[p.priority] <= 1 : p.priority === f.prio));
    });
    var by = f.sort, key = { prio: function (p) { return PR_RANK[p.priority]; }, deadline: function (p) { return p.deadline || '9999'; }, age: function (p) { return -(daysSince(p.createdAt) || 0); }, pct: function (p) { return p.rollup.percent; }, name: function (p) { return P.norm(p.name); } }[by];
    if (key) rows = rows.slice().sort(function (a, b) { var x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : 0; });
    return rows;
  }
  function listView() {
    var m = me(), list = S.list || [], f = S.lf, rows = listRows();
    var pms = {}; list.forEach(function (p) { p.pms.concat.apply(p.pms, p.modules.map(function (x) { return x.pms; })).forEach(function (u) { pms[u.id] = u.name; }); });
    var h = '<div class="pmx-top"><h2>Dự án <span class="sub">' + rows.length + '/' + list.length + ' dự án</span></h2>' +
      '<label class="pmx-search"><span>' + I('search') + '</span><input placeholder="Tìm dự án theo tên, khách hàng, module…" value="' + E(f.q) + '" data-in="lq"></label><span class="pmx-sp"></span>' +
      '<button class="pmx-btn" data-a="digest" title="Trợ lý AI tổng hợp, phân tích tiến độ từng job">' + I('bot') + ' Phân tích tiến độ</button><button class="pmx-btn" data-a="export">' + I('download') + ' Xuất dữ liệu</button>' +
      (S.me && S.me.isAdmin ? '<button class="pmx-btn" data-a="adminMenu" title="Phân quyền · Chuyển dữ liệu từ Goku PM">' + I('sliders') + '</button>' : '') +
      (m.canManage ? '<button class="pmx-btn pri" data-a="newProject">＋ Dự án</button>' : '') + '</div>' +
      '<div class="pmx-tb">' + statusChecks(f.statuses, 'lstatus') +
      '<label class="pmx-ck"><input type="checkbox" data-in="lmine"' + (f.mine ? ' checked' : '') + '> Của tôi</label>' +
      '<span class="pmx-grp"><span class="pmx-lab">PM</span><input class="pmx-in" style="width:190px" list="pmx-pms" placeholder="Tất cả PM – gõ tên để lọc" value="' + E(f.pmText) + '" data-in="lpm"><datalist id="pmx-pms">' + Object.keys(pms).map(function (id) { return '<option value="' + E(pms[id]) + '">'; }).join('') + '</datalist></span>' +
      '<span class="pmx-grp"><span class="pmx-lab">Ưu tiên</span><select class="pmx-in" data-in="lprio">' + [['', 'Tất cả'], ['top', 'Khẩn + Cao'], ['urgent', 'Khẩn'], ['high', 'Cao'], ['normal', 'Bình thường'], ['low', 'Thấp']].map(function (o) { return '<option value="' + o[0] + '"' + (f.prio === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></span>' +
      '<span class="pmx-grp"><span class="pmx-lab">Sắp xếp</span><select class="pmx-in" data-in="lsort">' + [['', 'Mặc định (ngày tạo)'], ['prio', 'Ưu tiên cao trước'], ['deadline', 'Deadline gần nhất'], ['age', 'Lâu ngày nhất'], ['pct', 'Tiến độ thấp trước'], ['name', 'Tên A → Z']].map(function (o) { return '<option value="' + o[0] + '"' + (f.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></span></div>';
    if (S.loading && !S.list) return h + '<div class="pmx-body"><div class="pmx-empty">Đang tải…</div></div>';
    if (S.err && !S.list) return h + '<div class="pmx-body"><div class="pmx-empty">' + E(S.err) + '</div></div>';
    if (!rows.length) return h + '<div class="pmx-body"><div class="pmx-empty">' + (list.length ? 'Không có dự án khớp bộ lọc.' : 'Chưa có dự án nào' + (m.canManage ? ' – bấm ＋ Dự án để tạo.' : (S.me && S.me.seesAll ? '.' : ' bạn tham gia. PM thêm bạn vào dự án / hạng mục thì dự án sẽ hiện ở đây.'))) + '</div></div>';
    var LW = narrow() ? 150 : 280, lw = 'left:0;min-width:' + LW + 'px;max-width:' + LW + 'px;width:' + LW + 'px';
    var body = '<table class="pmx-sheet pmx-list"><thead><tr><th class="stk edge" style="' + lw + '">Dự án</th><th>Module</th><th>Status</th><th>PM</th><th>Nhân sự</th><th>Ưu tiên</th><th style="min-width:150px">Tiến độ</th><th>Số ngày</th><th>Start</th><th>End</th><th style="min-width:230px">Deadline</th></tr></thead><tbody>';
    rows.forEach(function (p) {
      var open = S.listOpen[p.id] !== false, done = p.rollup.status === 'complete', idle = p.lastProgressAt ? daysSince(p.lastProgressAt) : null;
      var age = done && p.rollup.startAt && p.rollup.endAt ? P.dayIdx(p.rollup.endAt) - P.dayIdx(p.rollup.startAt) + 1 : daysSince(p.createdAt);
      body += '<tr class="mod"><td class="stk edge clk" style="' + lw + '" data-a="openProject" data-id="' + E(p.id) + '"><div class="pmx-rn"><button class="pmx-ic" data-a="lfold" data-id="' + E(p.id) + '">' + (open ? '⌄' : '›') + '</button>' + nameCell('proj', p.id, p.name, 'b', m.canManage, p.clientName ? ' data-sub="' + E(p.clientName) + '"' : '') + '</div></td>' +
        '<td class="pmx-lab">' + p.modules.length + ' module · ' + (p.deliverables || 0) + ' hạng mục' + (p.clientName ? ' · ' + E(p.clientName.length > 22 ? p.clientName.slice(0, 21) + '…' : p.clientName) : '') + '</td><td>' + dot(p.rollup.status) + '</td>' +
        '<td' + (m.canManage ? ' class="clk" data-a="lpm" data-id="' + E(p.id) + '" title="Đổi PM dự án"' : '') + '>' + avs(p.pms) + '</td><td' + (m.canManage ? ' class="clk" data-a="lmem" data-id="' + E(p.id) + '" title="Nhân sự dự án"' : '') + '>' + (p.members.length ? avs(p.members, 3) : '<span class="pmx-lab">' + (m.canManage ? '＋ Nhân sự' : '—') + '</span>') + '</td>' +
        '<td>' + prioChip(p.priority, m.canManage ? { k: 'proj', id: p.id } : null) + '</td><td>' + bar(p.rollup.percent) + '</td>' +
        '<td>' + dayChip(age, idle, done, done ? 'Tổng số ngày thực hiện' : 'Từ khi tạo dự án ' + fmtDay(dayOf(p.createdAt)) + (idle != null ? ' · cập nhật tiến độ gần nhất ' + idle + ' ngày trước' : ' · chưa có node tiến độ')) + (!done && idle != null && idle >= STALE ? '<small class="pmx-idle">đứng yên ' + idle + ' ngày</small>' : '') + '</td>' +
        '<td>' + fmtDay(dayOf(p.rollup.startAt)) + '</td><td>' + fmtDay(dayOf(p.rollup.endAt)) + '</td><td>' + deadlineCell(p.deadline, p.slip) + fbBadge(p.openFeedback) + '</td></tr>';
      if (open) p.modules.forEach(function (x) {
        var xd = x.rollup.status === 'complete', xi = x.lastProgressAt ? daysSince(x.lastProgressAt) : null;
        body += '<tr class="clk" data-a="openProject" data-id="' + E(p.id) + '"><td class="stk edge" style="' + lw + '"></td><td><div class="pmx-rn mw">' + nameCell('mod', x.id, x.name, '', m.canManage) + '<span class="pmx-lab">(' + (x.deliverables || 0) + ')</span></div></td><td>' + dot(x.rollup.status) + '</td>' +
          '<td' + (m.canManage ? ' data-a="lmodpm" data-id="' + E(x.id) + '" title="Đổi PM module"' : '') + '>' + (x.pms.length ? avs(x.pms) : '<span class="pmx-lab">' + (m.canManage ? '＋ ' : '') + 'PM (theo dự án)</span>') + '</td><td></td>' +
          '<td>' + (x.priority && x.priority !== 'normal' ? prioChip(x.priority) : '') + '</td><td>' + bar(x.rollup.percent) + '</td><td>' + dayChip(daysSince(x.createdAt), xi, xd, 'Từ khi tạo module' + (xi != null ? ' · cập nhật gần nhất ' + xi + ' ngày trước' : '')) + '</td><td>' + fmtDay(dayOf(x.rollup.startAt)) + '</td><td>' + fmtDay(dayOf(x.rollup.endAt)) + '</td>' +
          '<td>' + deadlineCell(x.deadline, x.slip) + fbBadge(x.openFeedback) + '</td></tr>';
      });
    });
    return h + '<div class="pmx-body">' + body + '</tbody></table></div>' + hsHtml;
  }

  // ------------------------------------------------------------------ dự án
  function projectView() {
    var b = S.board, m = me();
    if (!b) return '<div class="pmx-top"><button class="pmx-ic" data-a="back">←</button><h2>Đang tải dự án…</h2></div><div class="pmx-body">' + (S.err ? '<div class="pmx-empty">' + E(S.err) + '</div>' : '') + '</div>';
    var p = b.project, ro = readonly(), done = p.rollup.status === 'complete', fb = 0;
    b.modules.forEach(function (x) { x.nodes.forEach(function (n) { if (n.kind === 'feedback' && !n.resolvedAt) fb++; }); x.deliverables.forEach(function (d) { fb += d.openFeedback || 0; }); });
    var h = '<div class="pmx-top"><button class="pmx-ic" data-a="back" title="Danh sách dự án" style="font-size:20px">←</button><h2><span class="n" title="' + E(p.name) + '">' + E(p.name) + '</span>' + (p.clientName ? '<span class="sub">· ' + E(p.clientName) + '</span>' : '') + '</h2>' +
      pill(p.rollup.status) + '<b>' + pct(p.rollup.percent) + '</b>' + prioChip(p.priority, m.canManage && !ro ? { k: 'proj', id: p.id } : null) + dayChip(daysSince(p.createdAt), null, done, 'Số ngày từ khi tạo dự án (' + fmtDay(dayOf(p.createdAt)) + ')') +
      (p.deadline ? '<span class="pmx-lab">Deadline</span>' + deadlineCell(p.deadline, p.slip, true) : '') + fbBadge(fb) + '<span class="pmx-sp"></span>' +
      '<span class="pmx-grp"><span class="pmx-lab">PM</span>' + avs(p.pms, 4) + '</span><button class="pmx-btn sm" data-a="projMembers" title="Nhân sự dự án">' + I('users') + ' ' + p.members.length + '</button>' +
      '<button class="pmx-btn sm" data-a="digest" title="Trợ lý AI phân tích tiến độ dự án này">' + I('bot') + ' Phân tích</button><button class="pmx-btn sm" data-a="export">' + I('download') + ' Xuất</button>' +
      '<button class="pmx-btn sm" data-a="chart">' + I('chart') + ' Biểu đồ tiến độ</button><button class="pmx-btn sm" data-a="activity">Hoạt động</button>' + (m.canManage && !ro ? '<button class="pmx-btn sm" data-a="editProject">' + I('pen') + ' Sửa</button>' : '') + '</div>';
    h += (S.showChart ? chartHtml() : '');
    h += '<div class="pmx-tb"><span class="pmx-lab">View</span><span class="pmx-seg"><button class="' + (S.mode === 'milestone' ? 'on' : '') + '" data-a="mode" data-v="milestone">Milestone</button><button class="' + (S.mode === 'timeline' ? 'on' : '') + '" data-a="mode" data-v="timeline">Timeline</button></span>' +
      '<span class="pmx-lab">Hiển thị</span><span class="pmx-seg"><button class="' + (!S.f.mine ? 'on' : '') + '" data-a="fmine" data-v="">Tất cả</button><button class="' + (S.f.mine ? 'on' : '') + '" data-a="fmine" data-v="1">Của tôi</button></span>' +
      statusChecks(S.f.statuses, 'fstatus') +
      '<label class="pmx-search sm"><span>' + I('search') + '</span><input placeholder="Tìm module, hạng mục…" value="' + E(S.f.q) + '" data-in="fq"></label>' +
      '<span class="pmx-grp"><span class="pmx-lab">Xem tại ngày</span><input type="date" class="pmx-in" data-in="asof" value="' + E(S.asOf) + '" max="' + E(b.today) + '"></span>' + (S.asOf ? '<button class="pmx-btn sm" data-a="asofClear">✕ Hôm nay</button>' : '') +
      '<span class="pmx-sp"></span><button class="pmx-btn sm" data-a="collapseAll">' + (Object.keys(S.collapsed).length ? '⤢ Mở tất cả' : '⤡ Thu gọn tất cả') + '</button>' +
      (m.canManage && !ro ? '<button class="pmx-btn sm" data-a="milestones">' + I('sliders') + ' Cài milestone</button>' : '') + '</div>';
    if (ro) h += '<div class="pmx-tb" style="background:#fff7e6;color:#9a5b00">Đang xem trạng thái lúc 22:00 ngày ' + fmtDay(S.asOf) + ' – chỉ xem, không sửa.</div>';
    return h + (S.mode === 'timeline' ? timelineHtml() : sheetHtml()) + hsHtml;
  }
  function filteredModules() { return P.filterModules(S.board.modules, { statuses: S.f.statuses, query: S.f.q, mine: S.f.mine ? me().id : null }); }

  // ------------------------------------------------------------------ Milestone view
  function kindCell(nodes, kind, add, rowKey) {
    var ns = nodes.filter(function (n) { return n.kind === kind; }).slice().reverse(), open = kind === 'feedback' ? ns.filter(function (n) { return !n.resolvedAt; }).length : 0;
    return '<div class="pmx-kc">' + ns.slice(0, 3).map(function (n) { return '<span class="it' + (kind === 'feedback' && !n.resolvedAt ? ' open' : '') + '" data-a="node" data-id="' + E(n.id) + '" data-row="' + E(rowKey) + '" title="' + E((n.content || P.KIND_LABEL[kind]) + ' · ' + n.uploader.name + ' · ' + fmtAt(n.createdAt) + (kind === 'feedback' ? (n.resolvedAt ? ' · đã xử lý' : ' · CHƯA xử lý') : '')) + '">' + thumb(n, 28) + '<small>' + short(n.createdAt).replace('-', '/') + '</small></span>'; }).join('') +
      (ns.length > 3 ? '<span class="pmx-lab">+' + (ns.length - 3) + '</span>' : '') + (open ? '<span class="pmx-fbb" title="Feedback chưa xử lý">' + open + '</span>' : '') + '<span class="pmx-sp"></span>' + (add || '') + '</div>';
  }
  function sheetHtml() {
    var b = S.board, ms = b.milestones, m = me(), ro = readonly(), mods = filteredModules().slice().sort(function (x, y) { return Number(y.isProjectInput) - Number(x.isProjectInput); }), nums = P.rowNumbers(b.modules);
    var nw = narrow(), W0 = nw ? 34 : 42, W1 = nw ? 150 : 280, T = 14 + ms.length, w1 = 'left:' + W0 + 'px;min-width:' + W1 + 'px;max-width:' + W1 + 'px;width:' + W1 + 'px';
    var plus = function (attrs, title, cls) { return '<button class="pmx-plus' + (cls ? ' ' + cls : '') + '" data-a="addNode" ' + attrs + ' title="' + title + '">＋</button>'; };
    var h = '<div class="pmx-body"><table class="pmx-sheet pmx-ms-sheet"><thead><tr><th class="stk" style="left:0;min-width:' + W0 + 'px;max-width:' + W0 + 'px">#</th><th class="stk edge" style="' + w1 + '">Hạng mục bàn giao</th>' +
      '<th>PM</th><th>Nhân sự triển khai</th><th>Input</th><th>Feedback</th><th>Status</th><th>Ưu tiên</th><th style="min-width:140px">Tiến độ</th><th style="min-width:120px">Số ngày</th><th>Start</th><th>End</th><th style="min-width:210px">Deadline</th><th style="min-width:230px">Latest</th>' +
      ms.map(function (x) { return '<th class="pmx-msh" title="' + E(x.name) + '"><span style="color:' + E(x.color) + '">●</span> <span class="nm">' + E(x.name) + '</span> <span class="pmx-lab">' + x.percent + '%</span></th>'; }).join('') + '</tr></thead><tbody>';
    if (!mods.length) h += '<tr><td colspan="' + T + '"><div class="pmx-empty">' + (b.modules.length > 1 ? 'Không có hạng mục khớp bộ lọc.' : 'Dự án chưa có module.') + '</div></td></tr>';
    mods.forEach(function (mod) {
      var col = !!S.collapsed[mod.id], r = mod.rollup, canM = m.canManage && !ro, mk = 'm:' + mod.id;
      var mem = {}, memL = []; mod.deliverables.forEach(function (d) { (d.staff || []).forEach(function (u) { if (!mem[u.id]) { mem[u.id] = 1; memL.push(u); } }); });
      var topP = ['urgent', 'high', 'low'].filter(function (k) { return mod.deliverables.some(function (d) { return d.priority === k && d.rollup.status !== 'complete'; }); })[0];
      h += '<tr class="mod' + (mod.isProjectInput ? ' inp' : '') + '"><td class="stk num" style="left:0">' + (nums[mod.id] || '') + '</td><td class="stk edge" style="' + w1 + '"><div class="pmx-rn"><button class="pmx-ic" data-a="fold" data-id="' + E(mod.id) + '">' + (col ? '›' : '⌄') + '</button>' +
        nameCell('mod', mod.id, mod.name, 'b', canM && !mod.isProjectInput) + '<span class="pmx-lab">(' + (mod.isProjectInput ? mod.nodes.length : mod.deliverables.length) + ')</span><span class="pmx-sp"></span>' + (canM && !mod.isProjectInput ? '<button class="pmx-ic" data-a="modMenu" data-id="' + E(mod.id) + '" title="Thao tác module">⋯</button>' : '') + '</div></td>' +
        (mod.isProjectInput ? '<td></td>' : '<td' + (canM ? ' class="clk" data-a="modPm" data-id="' + E(mod.id) + '" title="PM module"' : '') + '>' + (mod.pms.length ? avs(mod.pms, 3) : '<span class="pmx-lab">theo dự án</span>') + '</td>') + '<td>' + (memL.length ? avs(memL, 3) : '') + '</td><td>' + kindCell(mod.nodes, 'input', canM ? plus('data-mod="' + E(mod.id) + '" data-kind="input"', 'Thêm Input của khách', 'ghost') : '', mk) + '</td>';
      if (mod.isProjectInput) h += '<td></td><td colspan="' + (T - 6) + '"><span class="pmx-lab">chỉ có Input</span></td></tr>';
      else h += '<td>' + kindCell(mod.nodes, 'feedback', canM ? plus('data-mod="' + E(mod.id) + '" data-kind="feedback"', 'Thêm Feedback cho module', 'ghost') : '', mk) + '</td><td>' + dot(r.status) + '</td><td>' + (topP ? prioChip(topP) : '') + '</td><td>' + bar(r.percent) + '</td>' +
        '<td>' + dayChip(daysSince(mod.createdAt), null, r.status === 'complete', 'Số ngày từ khi tạo module (' + fmtDay(dayOf(mod.createdAt)) + ')') + '</td><td>' + fmtDay(dayOf(r.startAt)) + '</td><td>' + fmtDay(dayOf(r.endAt)) + '</td><td>' + deadlineCell(mod.deadline, mod.slip, true) + '</td><td colspan="' + (1 + ms.length) + '"></td></tr>';
      if (col || mod.isProjectInput) return;
      mod.deliverables.forEach(function (d) {
        var r2 = d.rollup, fin = isFinal(d), canAdd = m.canNode && !ro && !fin, cur = r2.currentMilestoneId ? msById()[r2.currentMilestoneId] : null;
        var lastProg = d.nodes.filter(function (n) { return n.kind === 'progress'; }).map(function (n) { return n.createdAt; }).sort().pop(), idle = fin ? null : daysSince(lastProg || d.createdAt);
        var inMs = fin ? null : daysSince(r2.currentMilestoneReachedAt || d.createdAt);
        h += '<tr><td class="stk num" style="left:0">' + (nums[d.id] || '') + '</td><td class="stk edge" style="' + w1 + '"><div class="pmx-rn sub">' + nameCell('del', d.id, d.name, 'clk', canM, ' data-a="panel" data-id="' + E(d.id) + '"') + '<span class="pmx-sp"></span>' +
          (canM ? '<button class="pmx-ic" data-a="delMenu" data-id="' + E(d.id) + '" title="Thao tác hạng mục">⋯</button>' : '') + (canAdd ? plus('data-del="' + E(d.id) + '"', 'Thêm node tiến độ') : '') + '</div></td>' +
          '<td' + (canM ? ' class="clk" data-a="members" data-id="' + E(d.id) + '" title="PM hạng mục"' : '') + '>' + (d.members.length ? avs(d.members, 3) : (canM ? '<span class="pmx-lab">＋</span>' : '')) + '</td>' +
          '<td' + (canM ? ' class="clk" data-a="staff" data-id="' + E(d.id) + '" title="Nhân sự triển khai – người nhận feedback cần sửa"' : '') + '>' + ((d.staff || []).length ? avs(d.staff, 3) : (canM ? '<span class="pmx-lab">＋ Nhân sự</span>' : '')) + '</td>' +
          '<td>' + kindCell(d.nodes, 'input', canM ? plus('data-del="' + E(d.id) + '" data-kind="input"', 'Thêm Input của khách', 'ghost') : '', d.id) + '</td>' +
          '<td>' + kindCell(d.nodes, 'feedback', canM ? plus('data-del="' + E(d.id) + '" data-kind="feedback"', 'Thêm Feedback', 'ghost') : '', d.id) + '</td>' +
          '<td>' + dot(r2.status) + '</td><td>' + prioChip(d.priority, canM ? { k: 'del', id: d.id } : null) + '</td><td>' + bar(r2.percent) + '</td>' +
          '<td>' + (fin ? '<span class="pmx-lab">✓ xong</span>' : dayChip(inMs, idle, false, (cur ? 'Đang ở ' + cur.name + ' từ ' + fmtDay(dayOf(r2.currentMilestoneReachedAt)) : 'Chưa có node – tính từ ngày tạo hạng mục ' + fmtDay(dayOf(d.createdAt))) + ' · ' + idle + ' ngày chưa cập nhật tiến độ', cur ? cur.name.slice(0, 9) + ' · ' : '')) + '</td>' +
          '<td>' + fmtDay(dayOf(r2.startAt)) + '</td><td>' + fmtDay(dayOf(r2.endAt)) + '</td>' +
          '<td' + (canM ? ' class="clk" data-a="deadline" data-id="' + E(d.id) + '" title="Đổi deadline"' : '') + '>' + deadlineCell(d.deadline, d.slip) + '</td>' +
          '<td>' + (d.latest ? '<span class="pmx-latest" data-a="node" data-id="' + E(d.latest.id) + '" data-row="' + E(d.id) + '">' + thumb(d.latest, 34) + '<span>' + E(d.latest.content || '') + '</span><span class="pmx-kind" style="color:' + nodeColor(d.latest) + ';border-color:' + nodeColor(d.latest) + '">' + E(P.KIND_LABEL[d.latest.kind]) + '</span></span>' : '<span class="pmx-lab">—</span>') + '</td>' +
          d.cells.map(function (c) { var mm = msById()[c.milestoneId], n = c.latestNodeId ? d.nodes.find(function (x) { return x.id === c.latestNodeId; }) : null;
            return '<td class="pmx-mc">' + (n ? '<span class="pmx-cell" style="border-left-color:' + E(mm.color) + '" data-a="node" data-id="' + E(n.id) + '" data-row="' + E(d.id) + '">' + thumb(n, 34) + '<small>' + short(c.latestAt).replace('-', '/') + (c.count > 1 ? ' <span class="cnt">×' + c.count + '</span>' : '') + '</small></span>' : '<span class="pmx-lab">·</span>') + '</td>'; }).join('') + '</tr>';
      });
    });
    if (m.canManage && !ro) h += '<tr class="pmx-addrow"><td class="stk" style="left:0"></td><td class="stk edge" style="' + w1 + '"><button class="pmx-btn sm ghost" data-a="addAny">＋ Module / Hạng mục</button></td><td colspan="' + (T - 2) + '"></td></tr>';
    return h + '</tbody></table></div>';
  }

  // ------------------------------------------------------------------ Timeline view
  var C1 = 170, C2 = 220;
  function tlModel() {
    var b = S.board, todayDay = P.dayIdx(Date.now()), asOfDay = S.asOf ? P.dayIdxOfKey(S.asOf) : todayDay;
    var first = null, extra = [];
    var take = function (n) { var d = P.dayIdx(n.createdAt); first = first === null ? d : Math.min(first, d); };
    b.modules.forEach(function (m) { m.nodes.forEach(take); m.deliverables.forEach(function (d) { d.nodes.forEach(take); if (d.deadline) extra.push(P.dayIdxOfKey(d.deadline)); }); if (m.deadline) extra.push(P.dayIdxOfKey(m.deadline)); });
    var st = b.project.rollup.startAt ? P.dayIdx(b.project.rollup.startAt) : null; st = st === null ? first : first === null ? st : Math.min(st, first);
    var rg = P.timelineRange(st, b.project.deadline ? P.dayIdxOfKey(b.project.deadline) : null, asOfDay, extra);
    var mods = filteredModules().slice().sort(function (x, y) { return Number(y.isProjectInput) - Number(x.isProjectInput); });
    var lv = P.lod(S.px), rows = [];
    mods.forEach(function (m) {
      var r = m.rollup, dl = m.deadline ? P.dayIdxOfKey(m.deadline) : null, fn = null;
      m.nodes.concat.apply(m.nodes, m.deliverables.map(function (d) { return d.nodes; })).forEach(function (n) { var x = P.dayIdx(n.createdAt); if (fn === null || x < fn) fn = x; });
      var period = P.periodBands(r && r.startAt ? P.dayIdx(r.startAt) : null, fn, dl, asOfDay, r && r.status === 'complete');
      var start = r && r.startAt ? P.dayIdx(r.startAt) : null, done = r && r.status === 'complete' && r.endAt;
      rows.push({ kind: 'module', m: m, h: P.ROW_H.module, groups: P.groupByDay(m.nodes), period: period, deadline: dl, bar: start === null ? null : { s: start, e: done ? P.dayIdx(r.endAt) : asOfDay, done: !!done } });
      if (S.collapsed[m.id]) return;
      m.deliverables.forEach(function (d) {
        rows.push({ kind: 'del', m: m, d: d, h: P.ROW_H[lv], groups: P.groupByDay(d.nodes), period: period, deadline: d.deadline ? P.dayIdxOfKey(d.deadline) : null, segs: P.segments(d.nodes, b.milestones, asOfDay) });
      });
    });
    var top = 0; rows.forEach(function (r) { r.top = top; top += r.h; });
    return { first: rg.firstDay, count: rg.dayCount, px: S.px, lv: lv, rows: rows, total: top, today: asOfDay };
  }
  function cardHtml(n, x, y, w, hh, lv, more, row) {
    var c = nodeColor(n), st = 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + hh + 'px;border-color:' + c + ';';
    var badge = more > 0 ? '<span class="more">+' + more + '</span>' : '';
    var data = ' data-a="' + (more > 0 ? 'fan' : 'node') + '" data-id="' + E(n.id) + '" data-row="' + E(row) + '" title="' + E(nodeLabel(n) + ' · ' + (n.content || '') + ' · ' + fmtAt(n.createdAt)) + '"';
    if (lv === 'month') return '<span class="pmx-card dot" style="' + st + 'background:' + c + '"' + data + '>' + badge + '</span>';
    if (lv === 'detail') return '<span class="pmx-card det" style="' + st + '"' + data + '>' + (n.image ? '<img src="' + E(n.image.thumbUrl) + '" alt="" loading="lazy">' : '<span style="background:' + c + '22;color:' + c + ';height:56%;display:flex;align-items:center;justify-content:center;font-weight:700">' + E(nodeLabel(n).slice(0, 1)) + '</span>') + '<span>' + E(nodeLabel(n)) + '</span><span style="color:#5b6b86">' + E(n.content || '') + '</span>' + badge + '</span>';
    return '<span class="pmx-card" style="' + st + 'background:' + c + '1f;color:' + c + '"' + data + '>' + (n.image && lv === 'day' ? '<img src="' + E(n.image.thumbUrl) + '" alt="" loading="lazy">' : E(nodeLabel(n).slice(0, 1).toUpperCase())) + badge + '</span>';
  }
  function timelineHtml() {
    var b = S.board, M = tlModel(), px = M.px, W = M.count * px, lv = M.lv, m = me(), ro = readonly();
    var X = function (d) { return (d - M.first) * px; };
    var z = '<div class="pmx-tl-zoom"><button class="pmx-btn sm" data-a="zoom" data-v="-1" title="Thu nhỏ">−</button><span class="pmx-seg">' + P.ZOOM.map(function (l) { return '<button class="' + (lv === l ? 'on' : '') + '" data-a="zoomTo" data-v="' + l + '">' + P.ZOOM_LABEL[l] + '</button>'; }).join('') + '</span><button class="pmx-btn sm" data-a="zoom" data-v="1" title="Phóng to">＋</button>' +
      '<button class="pmx-btn sm" data-a="today">' + I('target') + ' Hôm nay</button><span class="hint">Ctrl/⌘ + lăn chuột để zoom · kéo nền hoặc Shift + lăn để di chuyển</span></div>';
    if (!M.rows.length) return z + '<div class="pmx-body"><div class="pmx-empty">Không có hạng mục khớp bộ lọc.</div></div>';
    var vis = { from: M.first, to: M.first + M.count - 1 };
    var mt = P.monthTicks(M.first, M.count, px, vis.from, vis.to), dt = P.dayTicks(M.first, px, lv, vis.from, vis.to, P.dayIdx(Date.now()));
    var head = '<div class="pmx-tl-head"><div class="pmx-tl-left" style="width:' + (C1 + C2) + 'px"><div style="width:' + C1 + 'px">Module</div><div>Hạng mục bàn giao</div></div><div class="pmx-axis" style="width:' + W + 'px">' +
      mt.map(function (t) { return '<div class="mo" style="left:' + t.x + 'px;width:' + t.width + 'px">' + E(t.label) + '</div>'; }).join('') +
      dt.map(function (t) { return '<div class="dy' + (t.weekend ? ' we' : '') + (t.today ? ' td' : '') + '" style="left:' + t.x + 'px;width:' + t.width + 'px">' + E(t.label) + (t.sub ? '<small>' + t.sub + '</small>' : '') + '</div>'; }).join('') + '</div></div>';
    var we = '';
    if (lv === 'day' || lv === 'detail') for (var d = M.first; d < M.first + M.count; d++) { var w = P.dow(d); if (w === 0 || w === 6) we += '<div class="pmx-we" style="left:' + X(d) + 'px;width:' + px + 'px"></div>'; }
    var rowsHtml = M.rows.map(function (r) {
      var left, lane = we;
      if (r.period) { if (r.period.planned) lane += '<div class="pmx-band planned" style="left:' + X(r.period.planned.from) + 'px;width:' + (r.period.planned.to - r.period.planned.from + 1) * px + 'px"></div>';
        if (r.period.overdue) lane += '<div class="pmx-band overdue" style="left:' + X(r.period.overdue.from) + 'px;width:' + (r.period.overdue.to - r.period.overdue.from + 1) * px + 'px"></div>'; }
      if (r.kind === 'module') {
        left = '<div class="c1" style="width:' + (C1 + C2) + 'px"><button class="pmx-ic" data-a="fold" data-id="' + E(r.m.id) + '">' + (S.collapsed[r.m.id] ? '▸' : '▾') + '</button><span class="pmx-name" title="' + E(r.m.name) + '">' + E(r.m.name) + '</span>' +
          (r.m.isProjectInput ? '' : ' <span class="pmx-lab">(' + r.m.deliverables.length + ')</span>' + (r.m.deadline ? ' <span class="pmx-dl ' + (r.m.slip && r.m.slip.flag || '') + '" style="font-size:11.5px">DL ' + fmtDay(r.m.deadline).slice(0, 5) + '</span>' : '') + ' ' + slipPill(r.m.slip)) +
          (m.canManage && !ro ? '<span class="pmx-sp"></span><button class="pmx-btn sm" data-a="addNode" data-mod="' + E(r.m.id) + '" data-kind="input">＋ Input</button>' : '') + '</div>';
        if (r.bar) lane += '<div class="pmx-mbar' + (r.bar.done ? ' done' : '') + '" style="left:' + X(r.bar.s) + 'px;width:' + Math.max(px, (r.bar.e - r.bar.s + 1) * px) + 'px;opacity:.85"></div>';
      } else {
        left = '<div class="c1" style="width:' + C1 + 'px"></div><div class="c2 clk" style="width:' + C2 + 'px" data-a="panel" data-id="' + E(r.d.id) + '"><span class="nm" title="' + E(r.d.name) + '">' + E(r.d.name) + '</span>' + pill(r.d.rollup.status) + '</div>';
        (r.segs || []).forEach(function (s) { var c = (msById()[s.milestoneId] || {}).color || '#888';
          lane += '<div class="pmx-segbg" style="left:' + X(s.startDay) + 'px;width:' + (s.endDay - s.startDay) * px + 'px;background:' + c + '"></div><div class="pmx-mseg" style="left:' + X(s.startDay) + 'px;width:' + (s.endDay - s.startDay) * px + 'px;background:' + c + '"></div>'; });
        if (r.deadline != null) lane += '<div class="pmx-ddot" style="left:' + (X(r.deadline) + px / 2) + 'px" title="Deadline ' + fmtDay(r.d.deadline) + '"></div>';
      }
      var cw = lv === 'month' ? Math.max(6, px - 1) : lv === 'week' ? Math.max(12, Math.min(px - 2, 18)) : lv === 'day' ? px - 6 : px - 8, ch = lv === 'month' ? cw : lv === 'week' ? cw : lv === 'day' ? Math.min(px - 6, r.h - 12) : r.h - 14;
      if (r.kind === 'module') { cw = Math.min(cw, 26); ch = Math.min(ch, 26); }
      var last = null;
      r.groups.forEach(function (g) { var n = g.items[0], x = X(g.day) + (px - cw) / 2, y = (r.h - ch) / 2 - (r.kind === 'del' ? 2 : 0); lane += cardHtml(n, x, y, cw, ch, lv, g.items.length - 1, r.kind === 'module' ? 'm:' + r.m.id : r.d.id); last = g.day; });
      var canAdd = r.kind === 'del' ? (m.canNode && !ro && !isFinal(r.d)) : false;
      if (canAdd) { var ad = Math.max(last == null ? M.today : last + 1, M.today); lane += '<button class="pmx-add" style="left:' + (X(ad) + px / 2 - 9) + 'px;top:' + (r.h / 2 - 9) + 'px" data-a="addNode" data-del="' + E(r.d.id) + '" title="Thêm node">＋</button>'; }
      return '<div class="pmx-row' + (r.kind === 'module' ? ' mod' : '') + '" style="height:' + r.h + 'px"><div class="pmx-tl-left" style="width:' + (C1 + C2) + 'px">' + left + '</div><div class="pmx-lane" style="width:' + W + 'px;height:' + r.h + 'px">' + lane + '</div></div>';
    }).join('');
    var over = '<div class="pmx-today" style="left:' + (C1 + C2 + X(M.today) + px / 2) + 'px;top:46px;height:' + M.total + 'px" title="' + (S.asOf ? 'Ngày xem' : 'Hôm nay') + '"></div>';
    M.rows.forEach(function (r, i) {
      if (r.kind !== 'module' || r.deadline == null) return;
      var end = i + 1; while (end < M.rows.length && M.rows[end].kind === 'del') end++;
      var bottom = M.rows[end - 1].top + M.rows[end - 1].h;
      over += '<div class="pmx-dline" style="left:' + (C1 + C2 + X(r.deadline) + px) + 'px;top:' + (46 + r.top) + 'px;height:' + (bottom - r.top) + 'px" title="Deadline module ' + fmtDay(r.m.deadline) + '"></div>';
    });
    S._tl = M;
    return z + '<div class="pmx-body" data-tl="1"><div class="pmx-tl-grid" style="width:' + (C1 + C2 + W) + 'px">' + head + rowsHtml + over + '</div></div>';
  }
  function bindTimeline() {
    var sc = S.root.querySelector('.pmx-body[data-tl]'); if (!sc || sc._b) return; sc._b = 1;
    if (S.tlCenter != null) { centerDay(S.tlCenter); S.tlCenter = null; }
    else if (!S.tlInit) { S.tlInit = 1; centerDay(S._tl.today); }
    sc.addEventListener('wheel', function (e) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        var r = sc.getBoundingClientRect(), ax = Math.max(e.clientX - r.left, C1 + C2), M = S._tl, day = M.first + (sc.scrollLeft + ax - C1 - C2) / M.px;
        var np = P.clampPx(M.px * Math.exp(-e.deltaY * 0.0025)); if (Math.abs(np - M.px) < 0.01) return;
        S.px = np; keep(); var nl = C1 + C2 + (day - M.first) * np - ax;
        draw(); var s2 = S.root.querySelector('.pmx-body[data-tl]'); if (s2) s2.scrollLeft = Math.max(0, nl);
      } else if (e.shiftKey && !e.deltaX) { e.preventDefault(); sc.scrollLeft += e.deltaY; }
    }, { passive: false });
    sc.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || e.target.closest('[data-a]') || e.target.closest('.pmx-tl-left') || e.pointerType === 'touch') return;
      S.drag = { sc: sc, x: e.clientX, y: e.clientY, l: sc.scrollLeft, t: sc.scrollTop }; sc.style.cursor = 'grabbing';
    });
  }
  window.addEventListener('pointermove', function (e) { var d = S.drag; if (!d) return; d.sc.scrollLeft = d.l - (e.clientX - d.x); d.sc.scrollTop = d.t - (e.clientY - d.y); });
  window.addEventListener('pointerup', function () { if (S.drag) { S.drag.sc.style.cursor = ''; S.drag = null; } });
  function centerDay(day) { var sc = S.root.querySelector('.pmx-body[data-tl]'), M = S._tl; if (!sc || !M) return; sc.scrollLeft = Math.max(0, (day - M.first) * M.px - (sc.clientWidth - C1 - C2) / 2); }
  function zoomTo(px) {
    var sc = S.root.querySelector('.pmx-body[data-tl]'), M = S._tl, mid = M && sc ? M.first + (sc.scrollLeft + (sc.clientWidth - C1 - C2) / 2) / M.px : null;
    S.px = P.clampPx(px); keep(); S.tlCenter = mid; draw();
  }

  // ------------------------------------------------------------------ bảng bên phải: lịch sử hạng mục
  function panelHtml() {
    var x = findDel(S.panel.id); if (!x) { S.panel = null; return ''; }
    var d = x.d, m = me(), ro = readonly(), cur = d.rollup.currentMilestoneId ? msById()[d.rollup.currentMilestoneId] : null;
    var nodes = d.nodes.slice().reverse();
    return '<aside class="pmx-panel"><header><div><div class="pmx-lab">' + E(x.m.name) + '</div><h3 style="margin:2px 0;font-size:16px">' + E(d.name) + '</h3></div><button class="pmx-ic" data-a="closePanel" style="font-size:18px">✕</button></header>' +
      '<div class="bd"><div class="pmx-cur" style="border-left-color:' + (cur ? E(cur.color) : '#c9d3e6') + '"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b style="font-size:15px">' + (cur ? E(cur.name) + ' · ' + cur.percent + '%' : 'Chưa có tiến độ') + '</b>' + pill(d.rollup.status) + '</div>' +
      (cur ? '<div class="pmx-lab">Đạt ngày ' + fmtDay(dayOf(d.rollup.currentMilestoneReachedAt)) + '</div>' : '') + '<div class="pmx-lab" style="margin-top:4px">Deadline ' + fmtDay(d.deadline) + ' ' + slipPill(d.slip) + ' · PM ' + (d.members.map(function (u) { return E(u.name); }).join(', ') || '—') + ' · Nhân sự triển khai ' + ((d.staff || []).map(function (u) { return E(u.name); }).join(', ') || '—') + '</div></div>' +
      (nodes.length ? nodes.map(function (n) { var c = nodeColor(n);
        return '<div class="pmx-log" style="border-left-color:' + c + '" data-a="node" data-id="' + E(n.id) + '" data-row="' + E(d.id) + '">' + (n.image ? '<img class="pmx-th" style="width:56px;height:56px;border-color:' + c + '" src="' + E(n.image.thumbUrl) + '" alt="" loading="lazy">' : '') +
          '<div class="tx"><b style="color:' + c + '">' + E(nodeLabel(n)) + (n.kind === 'input' && n.clientPersonName ? ' · ' + E(n.clientPersonName) : '') + '</b><p>' + E(n.content || '') + '</p><small>' + E(n.uploader.name) + ' · ' + fmtAt(n.createdAt) + (n.updatedAt ? ' · đã sửa' : '') + (n.linkUrl ? ' · ' + I('link') + '' : '') + (n.kind === 'feedback' ? (n.resolvedAt ? ' · ✓ đã xử lý' : ' · <b style="color:#b54708">chưa xử lý</b>') : '') + '</small></div></div>'; }).join('') : '<div class="pmx-empty">Chưa có node.</div>') + '</div>' +
      (!ro && (m.canNode || m.canManage) ? '<footer>' + (m.canNode && !isFinal(d) ? '<button class="pmx-btn pri" data-a="addNode" data-del="' + E(d.id) + '">＋ Node</button>' : '') + (m.canManage ? '<button class="pmx-btn" data-a="addNode" data-del="' + E(d.id) + '" data-kind="feedback">＋ Feedback</button><button class="pmx-btn" data-a="addNode" data-del="' + E(d.id) + '" data-kind="input">＋ Input</button>' : '') + '</footer>' : '') + '</aside>';
  }

  // ------------------------------------------------------------------ hộp thoại chung
  function dialog(o) { S.dlg = o; draw(); }
  function closeDlg() { S.dlg = null; draw(); }
  function box(title, body, foot, wide) { return '<div class="pmx-dlg" data-a="dlgBg"><div class="box' + (wide ? ' wide' : '') + '"><header><h3>' + title + '</h3><button class="pmx-ic" data-a="closeDlg" style="font-size:18px">✕</button></header><div class="bd">' + body + '</div>' + (foot ? '<footer>' + foot + '</footer>' : '') + '</div></div>'; }
  var val = function (id) { var e = S.root.querySelector('#' + id); return e ? e.value : ''; };
  function dlgErr(msg) { var e = S.root.querySelector('.pmx-dlg .pmx-err'); if (e) e.textContent = msg || ''; }
  function dlgBusy(on) { S.root.querySelectorAll('.pmx-dlg footer .pmx-btn').forEach(function (b) { b.disabled = !!on; }); }
  function submit(p, okMsg) { dlgBusy(true); dlgErr(''); return p.then(function (r) { S.dlg = null; if (okMsg) toast(okMsg); return (S.view === 'project' ? loadBoard(true) : loadList()).then(function () { return r; }); }).catch(function (e) { dlgBusy(false); dlgErr(e.message); }); }

  // ------------------------------------------------------------------ ảnh: thu nhỏ trong trình duyệt (file gốc để ở NAS / Drive)
  function shrink(file) {
    return new Promise(function (res, rej) {
      if (!/^image\/(jpeg|png|webp|gif|bmp)$/.test(file.type)) return rej(new Error('Chỉ nhận ảnh JPG / PNG / WebP. File EXR / TIFF / PSD: xuất ảnh JPG xem trước, còn file gốc dán đường dẫn NAS / Drive vào ô Link.'));
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var out = function (max, q) { var r = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * r)); c.height = Math.max(1, Math.round(img.naturalHeight * r));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); var d = c.toDataURL('image/webp', q); if (d.indexOf('data:image/webp') !== 0) d = c.toDataURL('image/jpeg', q); return d; };
        try { var o = { preview: out(1600, 0.82), thumb: out(360, 0.78), width: img.naturalWidth, height: img.naturalHeight, name: file.name }; URL.revokeObjectURL(url); res(o); } catch (e) { rej(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('Không đọc được ảnh này.')); };
      img.src = url;
    });
  }

  // ------------------------------------------------------------------ node: thêm / sửa / xem / lịch sử
  function nodeDialog(o) {
    // o: { del, mod, kind, node (sửa) }
    var b = S.board, m = me(), x = o.del ? findDel(o.del) : null, mod = o.mod ? findMod(o.mod) : x ? x.m : null, edit = !!o.node;
    var kinds = edit ? [o.node.kind] : o.mod ? ['input', 'feedback'] : ['progress', 'feedback', 'input'];
    kinds = kinds.filter(function (k) { return edit || (k === 'progress' ? m.canNode && !(x && isFinal(x.d)) : m.canManage); });
    if (!kinds.length) { toast('Bạn không có quyền thêm node ở đây.'); return; }
    var st = { kind: edit ? o.node.kind : (o.kind && kinds.indexOf(o.kind) >= 0 ? o.kind : kinds[0]), image: null, removeImage: false };
    var curSort = x && x.d.rollup.currentMilestoneId ? (msById()[x.d.rollup.currentMilestoneId] || {}).sort : -1;
    var defMs = (b.milestones.find(function (z) { return z.sort > curSort; }) || b.milestones[b.milestones.length - 1] || {}).id;
    var others = [];
    if (!edit && x) b.modules.forEach(function (mm) { mm.deliverables.forEach(function (d) { if (d.id !== x.d.id) others.push({ id: d.id, name: mm.name + ' › ' + d.name }); }); });
    var n0 = o.node || {};
    function body() {
      var k = st.kind;
      return (kinds.length > 1 ? '<span class="pmx-seg" style="margin-bottom:6px">' + kinds.map(function (z) { return '<button class="' + (z === k ? 'on' : '') + '" data-a="nkind" data-v="' + z + '">' + P.KIND_LABEL[z] + '</button>'; }).join('') + '</span>' : '<b>' + P.KIND_LABEL[k] + '</b>') +
        '<p class="pmx-lab" style="margin:6px 0 0">' + (x ? E(x.m.name) + ' › <b>' + E(x.d.name) + '</b>' : mod ? 'Module <b>' + E(mod.name) + '</b>' : '') + (k === 'feedback' ? ' · Feedback không đổi tiến độ.' : k === 'input' ? ' · Input của khách: cần ảnh chụp Zalo / email làm bằng chứng.' : '') + '</p>' +
        (k === 'progress' ? '<label class="pmx-f"><span>Milestone</span><select id="pn_ms">' + b.milestones.map(function (z) { return '<option value="' + E(z.id) + '"' + ((edit ? n0.milestoneId : defMs) === z.id ? ' selected' : '') + '>' + E(z.name) + ' · ' + z.percent + '%</option>'; }).join('') + '</select></label>' : '') +
        (k === 'input' ? '<label class="pmx-f"><span>Người bên khách</span><input id="pn_client" maxlength="100" value="' + E(n0.clientPersonName || '') + '" placeholder="Anh Minh – PM chủ đầu tư"></label>' : '') +
        '<label class="pmx-f"><span>Nội dung <small id="pn_cnt">' + [...(n0.content || '')].length + '/50</small></span><input id="pn_content" maxlength="60" value="' + E(n0.content || '') + '" placeholder="Draft 1 – góc máy sảnh"></label>' +
        '<label class="pmx-f"><span>Link file gốc / video / 360 <small>NAS, Google Drive, YouTube…</small></span><input id="pn_link" value="' + E(n0.linkUrl || '') + '" placeholder="https://"></label>' +
        (edit ? '' : '<label class="pmx-f"><span>Ngày <small>mặc định hôm nay; chọn ngày trước nếu ghi bù</small></span><input type="date" id="pn_date" max="' + E(b.today) + '" value="' + E(b.today) + '"></label>') +
        '<div class="pmx-f"><span>Ảnh xem trước' + (k === 'input' ? ' (bắt buộc)' : '') + ' <small>CRM tự thu nhỏ; dán (Ctrl+V) được</small></span><div class="pmx-drop" data-a="pickImg">' +
        (st.image ? '<img src="' + st.image.preview + '"><span>' + E(st.image.name || '') + '</span>' : edit && n0.image && !st.removeImage ? '<img src="' + E(n0.image.previewUrl) + '"><span>Ảnh hiện tại – bấm để thay</span>' : 'Bấm để chọn ảnh, kéo thả hoặc dán ảnh chụp màn hình') + '</div>' +
        ((st.image || (edit && n0.image && !st.removeImage)) && k !== 'input' ? '<button class="pmx-btn sm" data-a="noImg" style="margin-top:4px">Bỏ ảnh</button>' : '') + '<input type="file" id="pn_file" accept="image/*" hidden></div>' +
        (!edit && k === 'input' && others.length ? '<details><summary class="pmx-lab" style="cursor:pointer">Áp dụng cùng Input cho các hạng mục khác…</summary><div class="pmx-chk" style="margin-top:6px">' + others.map(function (z) { return '<label><input type="checkbox" name="pn_also" value="' + E(z.id) + '"> ' + E(z.name) + '</label>'; }).join('') + '</div></details>' : '') +
        '<div class="pmx-err"></div>';
    }
    var save = function () {
      var k = st.kind, body2 = { content: val('pn_content'), linkUrl: val('pn_link') || null };
      if (k === 'progress') body2.milestoneId = val('pn_ms');
      if (k === 'input') body2.clientPersonName = val('pn_client');
      if (st.image) body2.image = st.image;
      if (edit) { if (st.removeImage) body2.removeImage = true; return submit(api('/api/pmx/nodes/' + encodeURIComponent(n0.id), { method: 'PATCH', body: body2 }), 'Đã sửa node'); }
      body2.kind = k; body2.date = val('pn_date');
      if (k === 'input') body2.alsoDeliverableIds = Array.prototype.map.call(S.root.querySelectorAll('input[name=pn_also]:checked'), function (c) { return c.value; });
      var url = x ? '/api/pmx/deliverables/' + encodeURIComponent(x.d.id) + '/nodes' : '/api/pmx/modules/' + encodeURIComponent(mod.id) + '/nodes';
      return submit(api(url, { method: 'POST', body: body2 }), 'Đã thêm node');
    };
    var keepVals = function () { ['pn_content', 'pn_link', 'pn_client', 'pn_ms', 'pn_date'].forEach(function (id) { var e = S.root.querySelector('#' + id); if (e) st['v_' + id] = e.value; }); };
    var restore = function (el) { ['pn_content', 'pn_link', 'pn_client', 'pn_ms', 'pn_date'].forEach(function (id) { var e = el.querySelector('#' + id); if (e && st['v_' + id] != null) e.value = st['v_' + id]; }); var c = el.querySelector('#pn_content'), cn = el.querySelector('#pn_cnt'); if (c && cn) cn.textContent = [...c.value].length + '/50'; };
    var take = function (file) { if (!file) return; keepVals(); shrink(file).then(function (im) { st.image = im; st.removeImage = false; draw(); }).catch(function (e) { dlgErr(e.message); }); };
    dialog({ html: function () { return box(edit ? 'Sửa node' : 'Thêm node', body(), '<button class="pmx-btn" data-a="closeDlg">Huỷ</button><button class="pmx-btn pri" data-a="dlgOk">' + (edit ? 'Lưu' : 'Thêm node') + '</button>'); }, ok: save,
      act: function (a, el) {
        if (a === 'nkind') { keepVals(); st.kind = el.getAttribute('data-v'); draw(); }
        if (a === 'pickImg') S.root.querySelector('#pn_file').click();
        if (a === 'noImg') { keepVals(); st.image = null; st.removeImage = true; draw(); }
      },
      after: function (el) {
        restore(el);
        var f = el.querySelector('#pn_file'); if (f) f.onchange = function () { take(f.files[0]); };
        var c = el.querySelector('#pn_content'), cn = el.querySelector('#pn_cnt'); if (c) { c.oninput = function () { cn.textContent = [...c.value].length + '/50'; cn.style.color = [...c.value].length > 50 ? '#b42318' : ''; }; if (!st.focused) { st.focused = 1; c.focus(); } }
        var dr = el.querySelector('.pmx-drop'); if (dr) { dr.ondragover = function (e) { e.preventDefault(); }; dr.ondrop = function (e) { e.preventDefault(); take(e.dataTransfer.files[0]); }; }
        el.onpaste = function (e) { var it = Array.prototype.find.call((e.clipboardData || {}).items || [], function (i) { return i.kind === 'file' && /^image\//.test(i.type); }); if (it) { e.preventDefault(); take(it.getAsFile()); } };
      } });
  }
  function nodePopup(id, rowKey) {
    var n = findNode(id); if (!n) return;
    var list = []; if (rowKey) { var x = rowKey.indexOf('m:') === 0 ? findMod(rowKey.slice(2)) : findDel(rowKey); list = x ? (x.nodes || x.d.nodes).slice().reverse() : []; }
    if (!list.length) list = [n];
    var i = Math.max(0, list.findIndex(function (z) { return z.id === id; }));
    var m = me(), ro = readonly();
    function body() {
      var z = list[i], c = nodeColor(z), canEdit = !ro && (z.uploader.id === m.id || m.canManage), lk = z.linkUrl ? P.classifyLink(z.linkUrl) : '';
      var where = z.deliverableId ? (findDel(z.deliverableId) || {}) : null, wm = where && where.m ? where.m.name + ' › ' + where.d.name : z.moduleId ? (findMod(z.moduleId) || {}).name : '';
      return '<div class="pmx-pop">' + (z.image ? '<div class="img"><a href="' + E(z.image.previewUrl) + '" target="_blank" rel="noopener"><img src="' + E(z.image.previewUrl) + '" alt=""></a></div>' : '') +
        '<div class="meta"><span class="pmx-dot" style="background:' + c + '"></span><b style="font-size:15px">' + E(nodeLabel(z)) + '</b><span class="pmx-kind">' + E(z.kind === 'progress' ? 'Milestone' : P.KIND_LABEL[z.kind]) + '</span>' + (z.kind === 'feedback' ? (z.resolvedAt ? '<span class="pmx-pill complete">Đã xử lý' + (z.resolvedBy ? ' · ' + E(z.resolvedBy.name || '') : '') + '</span>' : '<span class="pmx-pill at_risk">Chưa xử lý – robot đang nhắc người làm</span>') : '') + (z.kind === 'input' && z.clientPersonName ? '<span>Khách: <b>' + E(z.clientPersonName) + '</b></span>' : '') + '<span class="pmx-lab">' + E(wm || '') + '</span></div>' +
        '<div class="ct">' + (E(z.content) || '<span class="pmx-lab">(không có nội dung)</span>') + '</div>' +
        (z.linkUrl ? '<a class="pmx-link" href="' + E(z.linkUrl) + '" target="_blank" rel="noopener noreferrer">' + (lk === 'youtube' ? I('play') : lk === 'tour360' ? I('globe') : I('link')) + ' ' + E(z.linkUrl) + '</a>' : '') +
        '<div class="meta">' + av(z.uploader, 26) + '<span>' + E(z.uploader.name) + '</span><span class="pmx-lab">' + fmtAt(z.createdAt) + (z.updatedAt ? ' · đã sửa ' + fmtAt(z.updatedAt) : '') + '</span></div>' +
        '<div class="meta" style="justify-content:space-between"><span>' + (list.length > 1 ? '<button class="pmx-btn sm" data-a="np" data-v="-1"' + (i <= 0 ? ' disabled' : '') + '>‹ Mới hơn</button> <span class="pmx-lab">' + (i + 1) + '/' + list.length + '</span> <button class="pmx-btn sm" data-a="np" data-v="1"' + (i >= list.length - 1 ? ' disabled' : '') + '>Cũ hơn ›</button>' : '') + '</span>' +
        '<span>' + (z.kind === 'feedback' && !ro ? '<button class="pmx-btn sm' + (z.resolvedAt ? '' : ' pri') + '" data-a="nres">' + (z.resolvedAt ? I('undo') + ' Mở lại' : '✓ Đã xử lý') + '</button> ' : '') + '<button class="pmx-btn sm" data-a="nhist">Lịch sử sửa</button>' + (canEdit ? ' <button class="pmx-btn sm" data-a="nedit">' + I('pen') + ' Sửa</button> <button class="pmx-btn sm dan" data-a="ndel">Xoá</button>' : '') + '</span></div><div id="pn_hist"></div><div class="pmx-err"></div></div>';
    }
    dialog({ html: function () { return box('Node', body(), '', true); }, act: function (a, el) {
      var z = list[i];
      if (a === 'np') { i = Math.max(0, Math.min(list.length - 1, i + Number(el.getAttribute('data-v')))); draw(); }
      if (a === 'nres') { dlgErr(''); api('/api/pmx/nodes/' + encodeURIComponent(z.id) + '/resolve', { method: 'POST', body: { resolved: !z.resolvedAt } }).then(function () { toast(z.resolvedAt ? 'Đã mở lại feedback' : 'Đã đánh dấu feedback đã xử lý – robot ngừng nhắc'); return loadBoard(true); }).then(function () { var id2 = z.id; list = list.map(function (q) { return findNode(q.id) || q; }); i = Math.max(0, list.findIndex(function (q) { return q.id === id2; })); draw(); }).catch(function (e) { dlgErr(e.message); }); }
      if (a === 'nedit') nodeDialog({ node: z, del: z.deliverableId, mod: z.moduleId });
      if (a === 'ndel') G.ask('Xoá node "' + (z.content || nodeLabel(z)) + '"? Node bị ẩn khỏi bảng, lịch sử vẫn giữ.', { title: 'Xoá node', ok: 'Xoá', danger: true }).then(function (y) { if (y) submit(api('/api/pmx/nodes/' + encodeURIComponent(z.id), { method: 'DELETE' }), 'Đã xoá node'); });
      if (a === 'nhist') api('/api/pmx/nodes/' + encodeURIComponent(z.id) + '/history').then(function (d) {
        var h = S.root.querySelector('#pn_hist'); if (!h) return;
        h.innerHTML = d.history.length ? d.history.map(function (x) { return '<div class="pmx-hist"><b>' + (x.action === 'delete' ? 'Xoá' : 'Sửa') + '</b> · ' + E(x.actor.name) + ' · ' + fmtAt(x.createdAt) + '<br><span class="pmx-lab">Trước đó:</span> ' + E(x.before.content || '—') + (x.before.linkUrl ? ' · ' + E(x.before.linkUrl) : '') + (x.before.milestoneId && msById()[x.before.milestoneId] ? ' · ' + E(msById()[x.before.milestoneId].name) : '') + '</div>'; }).join('') : '<p class="pmx-lab">Node chưa từng được sửa.</p>';
      }).catch(function (e) { dlgErr(e.message); });
    } });
  }
  function fanOut(id, rowKey, el) {
    var x = rowKey.indexOf('m:') === 0 ? findMod(rowKey.slice(2)) : findDel(rowKey), nodes = x ? (x.nodes || x.d.nodes) : [], n = findNode(id); if (!n) return;
    var day = P.dayIdx(n.createdAt), items = nodes.filter(function (z) { return P.dayIdx(z.createdAt) === day; }).slice().reverse();
    var r = el.getBoundingClientRect(), hr = S.root.getBoundingClientRect();
    S.menu = { html: '<div class="pmx-fan" style="left:' + Math.max(4, Math.min(r.left - hr.left, hr.width - 270)) + 'px;top:' + (r.bottom - hr.top + 4) + 'px"><div class="pmx-lab" style="padding:2px 4px 6px">' + fmtDay(dayOf(n.createdAt)) + ' · ' + items.length + ' node</div>' +
      items.map(function (z) { return '<div class="pmx-log" style="border-left-color:' + nodeColor(z) + ';margin-bottom:5px" data-a="node" data-id="' + E(z.id) + '" data-row="' + E(rowKey) + '">' + thumb(z, 34) + '<div class="tx"><b style="color:' + nodeColor(z) + '">' + E(nodeLabel(z)) + '</b><p>' + E(z.content || '') + '</p><small>' + E(z.uploader.name) + ' · ' + fmtAt(z.createdAt) + '</small></div></div>'; }).join('') + '</div>' };
    draw();
  }
  var askYes = function (msg, opt) { return G.ask ? G.ask(msg, opt) : Promise.resolve(window.confirm(msg)); };

  // ------------------------------------------------------------------ biểu đồ tiến độ: thực tế (22:00 mỗi ngày) so với kế hoạch
  function chartHtml() {
    var c = S.chart;
    if (!c) return '<div class="pmx-chart"><span class="pmx-lab">Đang tải biểu đồ…</span></div>';
    var pts = c.series || [], pl = c.planned || [];
    if (!pts.length && !pl.length) return '<div class="pmx-chart"><span class="pmx-lab">Chưa có dữ liệu: ảnh chụp tiến độ được ghi lúc 22:00 mỗi ngày kể từ node đầu tiên.</span></div>';
    var days = pts.map(function (p) { return P.dayIdxOfKey(p.day); }).concat(pl.map(function (p) { return P.dayIdxOfKey(p.day); }), [P.dayIdxOfKey(c.today)]);
    var d0 = Math.min.apply(null, days), d1 = Math.max.apply(null, days); if (d1 <= d0) d1 = d0 + 1;
    var W = 1000, H = 220, L = 40, R = 12, T = 12, B = 26, x = function (k) { return L + (P.dayIdxOfKey(k) - d0) / (d1 - d0) * (W - L - R); }, y = function (v) { return T + (100 - v) / 100 * (H - T - B); };
    var g = '';
    [0, 25, 50, 75, 100].forEach(function (v) { g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#e5eaf2"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="11" fill="#78849a">' + v + '%</text>'; });
    var step = Math.max(1, Math.ceil((d1 - d0) / 8));
    for (var d = d0; d <= d1; d += step) { var k = P.keyOfIdx(d); g += '<text x="' + x(k) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11" fill="#78849a">' + k.slice(8, 10) + '/' + k.slice(5, 7) + '</text>'; }
    if (pl.length === 2) g += '<line x1="' + x(pl[0].day) + '" y1="' + y(0) + '" x2="' + x(pl[1].day) + '" y2="' + y(100) + '" stroke="#9aa6bb" stroke-width="2" stroke-dasharray="6 5"/>';
    if (pts.length) g += '<polyline fill="none" stroke="#315be8" stroke-width="2.5" stroke-linejoin="round" points="' + pts.map(function (p) { return x(p.day) + ',' + y(p.percent); }).join(' ') + '"/>' +
      pts.map(function (p) { return '<circle cx="' + x(p.day) + '" cy="' + y(p.percent) + '" r="3" fill="#315be8"><title>' + fmtDay(p.day) + ': ' + pct(p.percent) + '</title></circle>'; }).join('');
    g += '<line x1="' + x(c.today) + '" x2="' + x(c.today) + '" y1="' + T + '" y2="' + (H - B) + '" stroke="#e5484d" stroke-width="1.5"/>';
    var last = pts[pts.length - 1];
    return '<div class="pmx-chart"><div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap"><b>Tiến độ dự án</b><span class="pmx-lab"><span style="color:#315be8">━</span> Thực tế (22:00)' + (last ? ' · ' + pct(last.percent) + ' ngày ' + fmtDay(last.day) : '') + '</span>' +
      (pl.length ? '<span class="pmx-lab"><span style="color:#9aa6bb">╍</span> Kế hoạch tuyến tính tới deadline ' + fmtDay(pl[1].day) + '</span>' : '<span class="pmx-lab">Chưa có deadline để vẽ kế hoạch</span>') + '<span class="pmx-lab"><span style="color:#e5484d">│</span> Hôm nay</span></div>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Biểu đồ tiến độ">' + g + '</svg></div>';
  }

  // ------------------------------------------------------------------ menu ⋯
  function openMenu(el, items) {
    var r = el.getBoundingClientRect(), hr = S.root.getBoundingClientRect();
    S.menu = { items: items, anchorTop: r.top - hr.top, html: '<div class="pmx-menu" style="left:' + Math.max(4, Math.min(r.right - hr.left - 200, hr.width - 210)) + 'px;top:' + (r.bottom - hr.top + 4) + 'px">' +
      items.map(function (it, i) { return it === '-' ? '<hr style="border:0;border-top:1px solid #e5eaf2;margin:4px 0">' : '<button data-a="mi" data-v="' + i + '"' + (it.danger ? ' class="dan"' : '') + (it.disabled ? ' disabled style="opacity:.45"' : '') + '>' + it.label + '</button>'; }).join('') + '</div>' };
    draw();
  }
  function modMenu(el, mod) {
    var list = S.board.modules.filter(function (x) { return !x.isProjectInput; }), i = list.indexOf(mod);
    openMenu(el, [
      { label: I('pen') + ' Đổi tên / PM module', run: function () { moduleDialog(mod); } },
      { label: '＋ Thêm hạng mục', run: function () { delDialog(null, mod); } },
      { label: '＋ Input của khách cho module', run: function () { nodeDialog({ mod: mod.id, kind: 'input' }); } },
      { label: '＋ Feedback cho module', run: function () { nodeDialog({ mod: mod.id, kind: 'feedback' }); } },
      { label: I('copy') + ' Nhân bản module (không kèm node)', run: function () { mutate(api('/api/pmx/modules/' + encodeURIComponent(mod.id) + '/copy', { method: 'POST' }), 'Đã nhân bản module'); } },
      '-',
      { label: '↑ Chuyển lên', disabled: i <= 0, run: function () { mutate(api('/api/pmx/modules/' + encodeURIComponent(mod.id), { method: 'PATCH', body: { move: 'up' } })); } },
      { label: '↓ Chuyển xuống', disabled: i < 0 || i >= list.length - 1, run: function () { mutate(api('/api/pmx/modules/' + encodeURIComponent(mod.id), { method: 'PATCH', body: { move: 'down' } })); } },
      '-',
      { label: I('trash') + ' Xoá module', danger: true, run: function () { askYes('Xoá module "' + mod.name + '" cùng ' + mod.deliverables.length + ' hạng mục? Dữ liệu được ẩn (xoá mềm), vẫn xem được ở chế độ "Xem tại ngày" trước đó.', { title: 'Xoá module', ok: 'Xoá', danger: true }).then(function (y) { if (y) mutate(api('/api/pmx/modules/' + encodeURIComponent(mod.id), { method: 'DELETE' }), 'Đã xoá module'); }); } }
    ].filter(function (x) { return x === '-' || !(mod.isProjectInput && /Đổi tên|Thêm hạng|Nhân bản|Chuyển|Xoá/.test(x.label)); }));
  }
  function delMenu(el, x) {
    var d = x.d, i = x.m.deliverables.indexOf(d);
    openMenu(el, [
      { label: I('pen') + ' Đổi tên / ưu tiên', run: function () { delDialog(d, x.m); } },
      { label: I('cal') + ' Deadline', run: function () { deadlineDialog(d); } },
      { label: I('flag') + ' Mức độ ưu tiên: ' + PR[d.priority || 'normal'], run: function () { delDialog(d, x.m); } },
      { label: I('users') + ' PM hạng mục', run: function () { membersDialog('del', d); } },
      { label: I('users') + ' Nhân sự triển khai', run: function () { membersDialog('staff', d); } },
      { label: I('history') + ' Lịch sử node', run: function () { S.panel = { id: d.id }; draw(); } },
      { label: I('copy') + ' Nhân bản (không kèm node)', run: function () { mutate(api('/api/pmx/deliverables/' + encodeURIComponent(d.id) + '/copy', { method: 'POST' }), 'Đã nhân bản hạng mục'); } },
      '-',
      { label: '↑ Chuyển lên', disabled: i <= 0, run: function () { mutate(api('/api/pmx/deliverables/' + encodeURIComponent(d.id), { method: 'PATCH', body: { move: 'up' } })); } },
      { label: '↓ Chuyển xuống', disabled: i >= x.m.deliverables.length - 1, run: function () { mutate(api('/api/pmx/deliverables/' + encodeURIComponent(d.id), { method: 'PATCH', body: { move: 'down' } })); } },
      '-',
      { label: I('trash') + ' Xoá hạng mục', danger: true, run: function () { askYes('Xoá hạng mục "' + d.name + '"? (xoá mềm – lịch sử vẫn giữ)', { title: 'Xoá hạng mục', ok: 'Xoá', danger: true }).then(function (y) { if (y) mutate(api('/api/pmx/deliverables/' + encodeURIComponent(d.id), { method: 'DELETE' }), 'Đã xoá hạng mục'); }); } }
    ]);
  }

  // ------------------------------------------------------------------ V5.16: ưu tiên · AI phân tích tiến độ · xuất dữ liệu · thanh cuộn ngang
  function prioMenu(el, k, id) {
    var cur = k === 'proj' ? ((S.list || []).find(function (p) { return p.id === id; }) || (S.board && S.board.project) || {}).priority : (findDel(id) || { d: {} }).d.priority;
    openMenu(el, ['urgent', 'high', 'normal', 'low'].map(function (p) {
      return { label: (p === (cur || 'normal') ? '● ' : '○ ') + 'Ưu tiên: ' + PR[p], run: function () { mutate(api('/api/pmx/' + (k === 'proj' ? 'projects/' : 'deliverables/') + encodeURIComponent(id), { method: 'PATCH', body: { priority: p } }), 'Đã đổi mức độ ưu tiên'); } };
    }));
  }
  var prioSelect = function (id, cur) { return '<label class="pmx-f"><span>Mức độ ưu tiên</span><select id="' + id + '">' + ['urgent', 'high', 'normal', 'low'].map(function (p) { return '<option value="' + p + '"' + ((cur || 'normal') === p ? ' selected' : '') + '>' + PR[p] + '</option>'; }).join('') + '</select></label>'; };
  function digestDialog() {
    var pid = S.view === 'project' ? S.pid : '', st = { mine: false, data: null, err: '', loading: true };
    var load = function () {
      st.loading = true; draw();
      api('/api/pmx/digest?' + (pid ? 'project=' + encodeURIComponent(pid) + '&' : (S.lf.q ? 'q=' + encodeURIComponent(S.lf.q) + '&' : '')) + (st.mine ? 'mine=1' : '')).then(function (d) { st.data = d; st.err = ''; st.loading = false; draw(); }).catch(function (e) { st.err = e.message; st.loading = false; draw(); });
    };
    function body() {
      if (st.loading && !st.data) return '<div class="pmx-empty">' + I('bot') + ' Trợ lý đang đọc tiến độ…</div>';
      if (st.err) return '<div class="pmx-err">' + E(st.err) + '</div>';
      var d = st.data, t = d.tong;
      var stat = function (n, l, c) { return '<div class="pmx-stat' + (n && c ? ' ' + c : '') + '"><b>' + n + '</b><span>' + l + '</span></div>'; };
      var h = '<div class="pmx-stats">' + stat(t.du_an, 'dự án') + stat(t.dang_lam, 'đang làm') + stat(t.hoan_thanh, 'hoàn thành') + stat(t.tre, 'trễ', 'r') + stat(t.co_nguy_co, 'có nguy cơ', 'w') + stat(t.feedback_chua_xu_ly, 'feedback chưa xử lý', 'w') + stat(t.hang_muc_dung_yen, 'hạng mục đứng yên ≥ ' + d.nguong_dung_yen_ngay + ' ngày', 'w') + '</div>';
      if (!d.du_an.length) return h + '<div class="pmx-empty">Không có dự án phù hợp.</div>';
      d.du_an.forEach(function (p) {
        h += '<div class="pmx-dg"><h4>' + (pid ? '' : '<a data-a="dgOpen" data-id="' + E(p.id) + '">') + E(p.ten) + (pid ? '' : '</a>') + (p.khach_hang ? ' <span class="pmx-lab">· ' + E(p.khach_hang) + '</span>' : '') + ' <span class="pmx-lab">' + E(p.tien_do) + ' · ' + E(p.trang_thai) + (p.uu_tien !== 'Bình thường' ? ' · Ưu tiên ' + E(p.uu_tien) : '') + (p.deadline ? ' · deadline ' + E(p.deadline) : '') + ' · ' + p.so_ngay_tu_khi_tao + ' ngày từ khi tạo</span>' + (p.canh_bao ? ' <span class="pmx-pill ' + (/nguy cơ/i.test(p.canh_bao) ? 'at_risk' : 'late') + '">' + E(p.canh_bao) + '</span>' : '') + '</h4>';
        p.module.forEach(function (m) {
          h += '<div class="m"><b>' + E(m.ten) + '</b> <span class="pmx-lab">' + E(m.tien_do) + ' · ' + m.hang_muc.xong + '/' + m.hang_muc.tong + ' hạng mục xong, ' + m.hang_muc.dang_lam + ' đang làm, ' + m.hang_muc.chua_bat_dau + ' chưa bắt đầu' + (m.deadline ? ' · deadline ' + E(m.deadline) : '') + (m.canh_bao ? ' · ' + E(m.canh_bao) : '') + '</span>' +
            (m.hang_muc_tre_hoac_nguy_co || []).map(function (x) { return '<p class="r">' + I('warn') + ' <b>' + E(x.hang_muc) + '</b>: ' + E(x.canh_bao) + ' (deadline ' + E(x.deadline) + ', ' + E(x.tien_do) + ') – ' + E(x.nguoi_lam) + '</p>'; }).join('') +
            (m.feedback_chua_xu_ly || []).map(function (x) { return '<p class="w">' + I('chat') + ' Feedback chưa xử lý – <b>' + E(x.hang_muc) + '</b>: “' + E(x.noi_dung) + '” (' + x.so_ngay + ' ngày, ' + E(x.nguoi_gui) + ' gửi)</p>'; }).join('') +
            (m.hang_muc_dung_yen || []).map(function (x) { return '<p class="w">' + I('clock') + ' <b>' + E(x.hang_muc) + '</b>: ' + x.so_ngay_khong_cap_nhat + ' ngày chưa cập nhật (' + E(x.milestone) + ') – ' + E(x.nguoi_lam) + '</p>'; }).join('') + '</div>';
        });
        h += p.nhan_xet.map(function (n) { return '<p class="n">→ ' + E(n) + '</p>'; }).join('') + '</div>';
      });
      return h + (d.ghi_chu ? '<p class="pmx-lab">' + E(d.ghi_chu) + '</p>' : '') + '<p class="pmx-lab" style="margin-top:10px">Hỏi thêm ở Trợ lý AI, ví dụ: “Phân tích tiến độ dự án ' + E(d.du_an[0].ten) + '”, “Job nào đang trễ?”. Khi có Feedback, robot giao việc cho người làm hạng mục và nhắc đến khi có node tiến độ mới hoặc bấm “Đã xử lý”.</p><div class="pmx-err"></div>';
    }
    dialog({ html: function () { return box(I('bot') + ' Phân tích tiến độ' + (pid && S.board ? ' – ' + E(S.board.project.name) : ''), body(), '<label class="pmx-ck" style="margin-right:auto"><input type="checkbox" data-a="dgMine"' + (st.mine ? ' checked' : '') + '> Chỉ dự án của tôi</label><button class="pmx-btn" data-a="dgCopy">' + I('copy') + ' Sao chép</button><button class="pmx-btn pri" data-a="closeDlg">Đóng</button>', true); },
      act: function (a, el) {
        if (a === 'dgMine') { st.mine = !st.mine; load(); }
        if (a === 'dgCopy' && st.data) { var done = function () { toast('Đã sao chép bản phân tích'); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(st.data.text).then(done, function () { dlgErr('Trình duyệt không cho sao chép.'); }); }
        if (a === 'dgOpen') { S.dlg = null; openProject(el.getAttribute('data-id')); }
      } });
    load();
  }
  function download(format, pid) {
    toast('Đang xuất dữ liệu…');
    fetch('/api/pmx/export?format=' + format + (pid ? '&project=' + encodeURIComponent(pid) : ''), { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.error || 'Lỗi ' + r.status); });
      var nm = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || ''); return r.blob().then(function (b) { return { b: b, name: nm ? nm[1] : 'Goku_ProjectManager.' + format }; });
    }).then(function (o) { var u = URL.createObjectURL(o.b), a = document.createElement('a'); a.href = u; a.download = o.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 15000); toast('Đã xuất ' + o.name); }).catch(function (e) { toast(e.message); });
  }
  function exportMenu(el) {
    var pid = S.view === 'project' ? S.pid : '', items = [];
    if (pid) items.push({ label: I('sheet') + ' Excel (.xlsx) – dự án này', run: function () { download('xlsx', pid); } }, { label: I('code') + ' XML – dự án này', run: function () { download('xml', pid); } }, '-');
    items.push({ label: I('sheet') + ' Excel (.xlsx) – tất cả dự án tôi xem được', run: function () { download('xlsx', ''); } }, { label: I('code') + ' XML – tất cả dự án tôi xem được', run: function () { download('xml', ''); } });
    openMenu(el, items);
  }
  function addAnyMenu(el) {
    var mods = S.board.modules.filter(function (x) { return !x.isProjectInput; });
    openMenu(el, [{ label: '＋ Module mới', run: function () { moduleDialog(null); } }].concat(mods.length ? ['-'] : [], mods.map(function (x) { return { label: '＋ Hạng mục trong “' + E(x.name.length > 26 ? x.name.slice(0, 25) + '…' : x.name) + '”', run: function () { delDialog(null, x); } }; })));
  }
  /** Thanh cuộn ngang cố định ở đáy – luôn hiện, kéo bằng chuột trên máy bàn */
  function syncHs() {
    var b = S.root.querySelector('.pmx-body'), hs = S.root.querySelector('.pmx-hs'); if (!b || !hs) return;
    var on = b.scrollWidth > b.clientWidth + 2; hs.hidden = !on; if (!on) return;
    hs.firstChild.style.width = b.scrollWidth + 'px'; hs.scrollLeft = b.scrollLeft;
    if (hs._b === b) return; hs._b = b; var lock = 0;
    hs.addEventListener('scroll', function () { if (lock) { lock = 0; return; } if (Math.abs(b.scrollLeft - hs.scrollLeft) > 1) { lock = 1; b.scrollLeft = hs.scrollLeft; } });
    b.addEventListener('scroll', function () { if (lock) { lock = 0; return; } if (Math.abs(b.scrollLeft - hs.scrollLeft) > 1) { lock = 1; hs.scrollLeft = b.scrollLeft; } });
  }
  if (typeof window !== 'undefined') window.addEventListener('resize', function () { if (S.root && visible()) syncHs(); });

  // ------------------------------------------------------------------ chọn người
  function pickerHtml(id, list, sel) {
    sel = sel.map(String);
    return '<input class="pmx-in" style="width:100%;margin-bottom:6px" placeholder="Tìm tên…" data-pick="' + id + '"><div class="pmx-chk" id="' + id + '" style="max-height:300px;overflow:auto">' +
      (list.length ? list.map(function (u) { return '<label data-n="' + E(P.norm(u.name)) + '"><input type="checkbox" value="' + E(u.id) + '"' + (sel.indexOf(String(u.id)) >= 0 ? ' checked' : '') + '> ' + av(u, 20) + ' ' + E(u.name) + ' <span class="pmx-lab">' + E((G.uiRole ? G.uiRole(u.role) : u.role) || '') + '</span></label>'; }).join('') : '<span class="pmx-lab">Không có ai phù hợp.</span>') + '</div>';
  }
  var picked = function (id) { return Array.prototype.map.call(S.root.querySelectorAll('#' + id + ' input:checked'), function (c) { return c.value; }); };
  function bindPick(el) { if (!el) return; el.querySelectorAll('[data-pick]').forEach(function (inp) { inp.oninput = function () { var q = P.norm(inp.value); el.querySelectorAll('#' + inp.getAttribute('data-pick') + ' label').forEach(function (l) { l.style.display = !q || l.getAttribute('data-n').indexOf(q) >= 0 ? '' : 'none'; }); }; }); }
  function membersDialog(kind, obj) {
    var list = people().filter(function (u) { return u.level !== 'none'; }), sel = (kind === 'staff' ? obj.staff || [] : obj.members).map(function (u) { return u.id; });
    var title = kind === 'del' ? 'PM hạng mục – ' + E(obj.name) : kind === 'staff' ? 'Nhân sự triển khai – ' + E(obj.name) : 'Nhân sự dự án' + (obj.name ? ' – ' + E(obj.name) : '');
    var note = kind === 'del' ? 'PM theo dõi hạng mục này. Một người chỉ ở một nhóm: chọn làm PM thì rời nhóm nhân sự triển khai của hạng mục.' : kind === 'staff' ? 'Người trực tiếp làm hạng mục. Khi có Feedback, những người này nhận việc “Xử lý feedback…” và được robot nhắc tới khi xong.' : 'Người được thêm vào dự án sẽ thấy dự án ở mục Project Manager (không cần là PM).';
    dialog({ html: function () { return box(title, '<p class="pmx-lab" style="margin:0 0 8px">' + note + '</p>' + pickerHtml('pk_mem', list, sel) + '<div class="pmx-err"></div>', '<button class="pmx-btn" data-a="closeDlg">Huỷ</button><button class="pmx-btn pri" data-a="dlgOk">Lưu</button>'); },
      after: bindPick,
      ok: function () { var url = kind === 'del' ? '/api/pmx/deliverables/' + encodeURIComponent(obj.id) + '/members' : kind === 'staff' ? '/api/pmx/deliverables/' + encodeURIComponent(obj.id) + '/staff' : '/api/pmx/projects/' + encodeURIComponent(obj.id || S.pid) + '/members'; return submit(api(url, { method: 'PUT', body: { userIds: picked('pk_mem') } }), 'Đã lưu'); } });
  }

  // ------------------------------------------------------------------ dự án / module / hạng mục
  function projectDialog(p) {
    var edit = !!p, pmSel = edit ? p.pmIds : [me().id];
    dialog({ html: function () { return box(edit ? 'Sửa dự án' : 'Dự án mới',
      '<label class="pmx-f"><span>Tên dự án</span><input id="pj_name" maxlength="200" value="' + E(edit ? p.name : '') + '" placeholder="VD: Sun Group – Sun Symphony 360"></label>' +
      '<label class="pmx-f"><span>Khách hàng</span><input id="pj_client" maxlength="200" value="' + E(edit ? p.clientName || '' : '') + '"></label>' +
      prioSelect('pj_prio', edit ? p.priority : 'normal') +
      '<div class="pmx-f"><span>PM dự án <small>người có quyền PM trở lên</small></span>' + pickerHtml('pk_pm', pmPeople(), pmSel) + '</div>' +
      (edit ? '' : '<p class="pmx-lab">Dự án mới có sẵn bộ milestone mặc định (Cam Angle & mood tone 20% → Draft 0 30% → Draft 1 50% → Draft 2 70% → Final 100%) và module "' + E(P.INPUT_MODULE_NAME) + '"; sửa ở ' + I('sliders') + ' Cài milestone.</p>') + '<div class="pmx-err"></div>',
      '<button class="pmx-btn" data-a="closeDlg">Huỷ</button><button class="pmx-btn pri" data-a="dlgOk">' + (edit ? 'Lưu' : 'Tạo dự án') + '</button>'); },
      after: function (el) { bindPick(el); var n = el.querySelector('#pj_name'); if (n && !S.dlg.f) { S.dlg.f = 1; n.focus(); } },
      ok: function () {
        var body = { name: val('pj_name'), clientName: val('pj_client'), pmIds: picked('pk_pm'), priority: val('pj_prio') || 'normal' };
        if (edit) return submit(api('/api/pmx/projects/' + encodeURIComponent(p.id), { method: 'PATCH', body: body }), 'Đã lưu dự án');
        dlgBusy(true); return api('/api/pmx/projects', { method: 'POST', body: body }).then(function (r) { S.dlg = null; toast('Đã tạo dự án'); openProject(r.id); }).catch(function (e) { dlgBusy(false); dlgErr(e.message); });
      } });
  }
  function moduleDialog(mod) {
    var edit = !!mod;
    dialog({ html: function () { return box(edit ? 'Sửa module' : 'Module mới',
      '<label class="pmx-f"><span>Tên module</span><input id="md_name" maxlength="200" value="' + E(edit ? mod.name : '') + '" placeholder="VD: Phối cảnh ngoại thất"></label>' +
      '<div class="pmx-f"><span>PM module <small>để trống = theo PM dự án</small></span>' + pickerHtml('pk_mpm', pmPeople(), edit ? mod.pmIds : []) + '</div><div class="pmx-err"></div>',
      '<button class="pmx-btn" data-a="closeDlg">Huỷ</button><button class="pmx-btn pri" data-a="dlgOk">' + (edit ? 'Lưu' : 'Thêm module') + '</button>'); },
      after: function (el) { bindPick(el); var n = el.querySelector('#md_name'); if (n && !S.dlg.f) { S.dlg.f = 1; n.focus(); } },
      ok: function () {
        var body = { name: val('md_name'), pmIds: picked('pk_mpm') };
        if (edit) return submit(api('/api/pmx/modules/' + encodeURIComponent(mod.id), { method: 'PATCH', body: body }), 'Đã lưu module');
        body.projectId = S.pid; return submit(api('/api/pmx/modules', { method: 'POST', body: body }), 'Đã thêm module');
      } });
  }
  function delDialog(d, mod) {
    var edit = !!d;
    dialog({ html: function () { return box(edit ? 'Sửa hạng mục' : 'Hạng mục mới – ' + E(mod.name),
      '<label class="pmx-f"><span>Tên hạng mục bàn giao</span><input id="dl_name" maxlength="200" value="' + E(edit ? d.name : '') + '" placeholder="VD: View 01 – sảnh chính"></label>' +
      prioSelect('dl_prio', edit ? d.priority : 'normal') +
      (edit ? '' : '<label class="pmx-f"><span>Deadline <small>không bắt buộc</small></span><input type="date" id="dl_dead"></label>') + '<div class="pmx-err"></div>',
      '<button class="pmx-btn" data-a="closeDlg">Huỷ</button>' + (edit ? '' : '<button class="pmx-btn" data-a="dlgMore">Thêm & tiếp tục</button>') + '<button class="pmx-btn pri" data-a="dlgOk">' + (edit ? 'Lưu' : 'Thêm') + '</button>'); },
      after: function (el) { var n = el.querySelector('#dl_name'); if (n && !S.dlg.f) { S.dlg.f = 1; n.focus(); } },
      act: function (a) { if (a === 'dlgMore') { dlgBusy(true); api('/api/pmx/deliverables', { method: 'POST', body: { moduleId: mod.id, name: val('dl_name'), deadline: val('dl_dead') || null, priority: val('dl_prio') || 'normal' } }).then(function () { toast('Đã thêm hạng mục'); return loadBoard(true); }).then(function () { S.dlg.f = 0; draw(); }).catch(function (e) { dlgBusy(false); dlgErr(e.message); }); } },
      ok: function () {
        if (edit) return submit(api('/api/pmx/deliverables/' + encodeURIComponent(d.id), { method: 'PATCH', body: { name: val('dl_name'), priority: val('dl_prio') || 'normal' } }), 'Đã lưu');
        return submit(api('/api/pmx/deliverables', { method: 'POST', body: { moduleId: mod.id, name: val('dl_name'), deadline: val('dl_dead') || null, priority: val('dl_prio') || 'normal' } }), 'Đã thêm hạng mục');
      } });
  }
  function deadlineDialog(d) {
    var had = !!d.deadline;
    dialog({ html: function () { return box('Deadline – ' + E(d.name),
      '<label class="pmx-f"><span>Deadline <small>để trống để bỏ deadline</small></span><input type="date" id="dd_day" value="' + E(d.deadline || '') + '"></label>' +
      (had ? '<label class="pmx-f"><span>Lý do đổi (bắt buộc)</span><input id="dd_reason" maxlength="300" placeholder="VD: Khách đổi brief ngày 10/11"></label><p class="pmx-lab">Deadline hiện tại ' + fmtDay(d.deadline) + '. Mọi lần đổi được ghi vào lịch sử deadline của dự án.</p>' : '<p class="pmx-lab">Deadline module và dự án = deadline muộn nhất của các hạng mục bên trong.</p>') + '<div class="pmx-err"></div>',
      '<button class="pmx-btn" data-a="closeDlg">Huỷ</button><button class="pmx-btn pri" data-a="dlgOk">Lưu</button>'); },
      ok: function () { var b = { deadline: val('dd_day') || null }; if (had) b.deadlineReason = val('dd_reason'); return submit(api('/api/pmx/deliverables/' + encodeURIComponent(d.id), { method: 'PATCH', body: b }), 'Đã lưu deadline'); } });
  }

  // ------------------------------------------------------------------ cài milestone
  function milestonesDialog() {
    var used = {}; allNodes().forEach(function (n) { if (n.milestoneId) used[n.milestoneId] = 1; });
    var rows = S.board.milestones.map(function (m) { return { id: m.id, name: m.name, percent: m.percent, color: m.color, used: !!used[m.id] }; });
    var grab = function () { S.root.querySelectorAll('.pmx-ms[data-i]').forEach(function (r) { var i = Number(r.getAttribute('data-i')), x = rows[i]; if (!x) return; x.name = r.querySelector('[data-k=name]').value; x.percent = Number(r.querySelector('[data-k=percent]').value); x.color = r.querySelector('[data-k=color]').value; }); };
    function body() {
      var probs = P.validateTemplate(rows.map(function (r) { return { name: r.name, percent: r.percent }; }));
      return '<p class="pmx-lab" style="margin:0 0 8px">Phần trăm tăng dần, milestone cuối = 100% (Final – hạng mục đạt Final là hoàn thành). Milestone đã có node ' + I('lock') + ': không xoá / đổi thứ tự được, vẫn đổi tên, % và màu.</p>' +
        rows.map(function (r, i) { return '<div class="pmx-ms" data-i="' + i + '"><span class="pmx-lab">' + (r.used ? I('lock') + '' : i + 1) + '</span><input class="pmx-in" data-k="name" maxlength="80" value="' + E(r.name) + '"><input class="pmx-in" data-k="percent" type="number" min="1" max="100" value="' + r.percent + '"><input type="color" data-k="color" value="' + E(r.color || '#888888') + '">' +
          '<span><button class="pmx-ic" data-a="msUp" data-v="' + i + '"' + (i === 0 ? ' disabled' : '') + '>↑</button><button class="pmx-ic" data-a="msDel" data-v="' + i + '"' + (r.used ? ' disabled title="Đã có node"' : '') + '>✕</button></span></div>'; }).join('') +
        '<button class="pmx-btn sm" data-a="msAdd">＋ Milestone</button><div class="pmx-err">' + E(probs.join('; ')) + '</div>';
    }
    dialog({ html: function () { return box('Cài milestone – ' + E(S.board.project.name), body(), '<button class="pmx-btn" data-a="closeDlg">Huỷ</button><button class="pmx-btn pri" data-a="dlgOk">Lưu</button>', true); },
      act: function (a, el) {
        var i = Number(el.getAttribute('data-v')); grab();
        if (a === 'msAdd') rows.push({ id: null, name: 'Milestone ' + (rows.length + 1), percent: Math.min(100, (rows[rows.length - 1] || { percent: 0 }).percent + 10), color: P.PALETTE[rows.length % P.PALETTE.length] });
        if (a === 'msDel') rows.splice(i, 1);
        if (a === 'msUp' && i > 0) { var t = rows[i - 1]; rows[i - 1] = rows[i]; rows[i] = t; }
        if (/^ms/.test(a)) draw();
      },
      ok: function () { grab(); return submit(api('/api/pmx/projects/' + encodeURIComponent(S.pid) + '/milestones', { method: 'PUT', body: { milestones: rows.map(function (r) { return { id: r.id, name: r.name, percent: r.percent, color: r.color }; }) } }), 'Đã lưu milestone'); } });
  }

  // ------------------------------------------------------------------ lịch sử deadline / hoạt động
  var EV = { create: 'tạo', update: 'sửa', delete: 'xoá', copy: 'nhân bản', import: 'chuyển dữ liệu', replace: 'thay bộ', members: 'đổi thành viên', deadline: 'đổi deadline' };
  var ENT = { project: 'dự án', module: 'module', deliverable: 'hạng mục', node: 'node', milestone_template: 'milestone', members: 'thành viên' };
  function listDialog(title, url, render) {
    var st = { rows: null, err: '' };
    dialog({ html: function () { return box(title, st.err ? '<div class="pmx-err">' + E(st.err) + '</div>' : !st.rows ? '<span class="pmx-lab">Đang tải…</span>' : st.rows.length ? st.rows.map(render).join('') : '<p class="pmx-lab">Chưa có dữ liệu.</p>', '', true); } });
    api(url).then(function (d) { st.rows = d.changes || d.events || []; if (S.dlg) draw(); }).catch(function (e) { st.err = e.message; if (S.dlg) draw(); });
  }
  function dlHistory() {
    listDialog('Lịch sử deadline', '/api/pmx/projects/' + encodeURIComponent(S.pid) + '/deadline-history', function (c) {
      return '<div class="pmx-hist"><b>' + E(c.moduleName || '') + (c.deliverableName ? ' › ' + E(c.deliverableName) : '') + '</b>: ' + fmtDay(c.oldDeadline) + ' → <b>' + fmtDay(c.newDeadline) + '</b><br>' + (c.reason ? '“' + E(c.reason) + '” · ' : '') + '<span class="pmx-lab">' + E(c.actor.name) + ' · ' + fmtAt(c.createdAt) + '</span></div>';
    });
  }
  function activityDialog() {
    listDialog('Hoạt động dự án', '/api/pmx/projects/' + encodeURIComponent(S.pid) + '/activity', function (e) {
      var p = e.payload || {}, nm = p.name || p.content || (p.after && p.after.name) || '';
      return '<div class="pmx-hist">' + E(e.actor.name) + ' <b>' + E(EV[e.action] || e.action) + '</b> ' + E(ENT[e.entity] || e.entity) + (nm ? ' “' + E(String(nm).slice(0, 80)) + '”' : '') + (p.deadlineReason ? ' – ' + E(p.deadlineReason) : '') + ' <span class="pmx-lab">· ' + fmtAt(e.createdAt) + '</span></div>';
    });
  }

  // ------------------------------------------------------------------ phân quyền (Quản trị hệ thống)
  function permsDialog() {
    var st = { d: null, q: '', err: '' };
    function body() {
      if (st.err) return '<div class="pmx-err">' + E(st.err) + '</div>';
      if (!st.d) return '<span class="pmx-lab">Đang tải…</span>';
      var q = P.norm(st.q), lab = st.d.labels;
      return '<p class="pmx-lab" style="margin:0 0 8px">Mặc định theo vai trò CRM; chỉnh riêng từng người nếu cần. "Toàn quyền" thấy mọi dự án; các mức khác chỉ thấy dự án mình là PM / thành viên / được giao hạng mục.</p>' +
        '<input class="pmx-in" id="pp_q" style="width:260px;margin-bottom:8px" placeholder="Tìm tên, tài khoản…" value="' + E(st.q) + '">' +
        '<div style="max-height:56vh;overflow:auto"><table class="pmx-perm pmx-sheet"><thead><tr><th>Nhân sự</th><th>Vai trò CRM</th><th>Mặc định</th><th>Quyền Project Manager</th></tr></thead><tbody>' +
        st.d.users.filter(function (u) { return !q || P.norm(u.name + ' ' + u.username + ' ' + u.email).indexOf(q) >= 0; }).map(function (u) {
          return '<tr' + (u.active ? '' : ' style="opacity:.5"') + '><td><b>' + E(u.name) + '</b><br><span class="pmx-lab">' + E(u.username) + (u.email ? ' · ' + E(u.email) : '') + '</span></td><td>' + E(G.uiRole ? G.uiRole(u.role) : u.role) + '</td><td class="pmx-lab">' + E(lab[u.defaultLevel]) + '</td><td>' +
            (u.role === 'admin' ? '<b>' + E(lab.admin) + '</b>' : '<select data-pu="' + E(u.id) + '"><option value="">— theo vai trò —</option>' + st.d.levels.map(function (l) { return '<option value="' + l + '"' + (u.override === l ? ' selected' : '') + '>' + E(lab[l]) + '</option>'; }).join('') + '</select>') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    dialog({ html: function () { return box('Phân quyền Project Manager', body(), '', true); },
      after: function (el) {
        var q = el.querySelector('#pp_q'); if (q) { q.oninput = function () { st.q = q.value; var pos = q.selectionStart; draw(); var q2 = S.root.querySelector('#pp_q'); if (q2) { q2.focus(); q2.setSelectionRange(pos, pos); } }; }
        el.querySelectorAll('select[data-pu]').forEach(function (s) { s.onchange = function () { s.disabled = true; api('/api/pmx/perms', { method: 'PUT', body: { userId: s.getAttribute('data-pu'), level: s.value } }).then(function (d) { st.d = d; toast('Đã lưu quyền'); loadMe().then(draw); }).catch(function (e) { toast(e.message); draw(); }); }; });
      } });
    api('/api/pmx/perms').then(function (d) { st.d = d; if (S.dlg) draw(); }).catch(function (e) { st.err = e.message; if (S.dlg) draw(); });
  }

  // ------------------------------------------------------------------ chuyển dữ liệu từ Goku PM (gói .tar.gz xuất trên NAS)
  function importDialog() {
    var st = { step: 'pick', pct: 0, err: '', pv: null, dec: {}, res: null };
    var ACT = { map: 'Ghép tài khoản CRM', create: 'Tạo tài khoản CRM mới', keep: 'Không tạo tài khoản (giữ tên)' };
    function upload(file) {
      if (!file) return; st.step = 'up'; st.pct = 0; st.err = ''; draw();
      var x = new XMLHttpRequest(); x.open('POST', '/api/pmx/import/upload'); x.withCredentials = true; x.setRequestHeader('Content-Type', 'application/octet-stream');
      x.upload.onprogress = function (e) { if (e.lengthComputable) { st.pct = Math.round(e.loaded / e.total * 100); var b = S.root.querySelector('#im_bar'); if (b) b.style.width = st.pct + '%'; var t = S.root.querySelector('#im_pct'); if (t) t.textContent = st.pct + '%'; } };
      x.onload = function () { var d = null; try { d = JSON.parse(x.responseText); } catch (e) {}
        if (x.status !== 200 || !d || !d.ok) { st.step = 'pick'; st.err = (d && d.error) || 'Tải lên lỗi (' + x.status + ')'; draw(); return; }
        st.pv = d; st.step = 'review'; d.users.forEach(function (u) { st.dec[u.pmId] = { action: u.suggest.action, userId: u.match ? u.match.id : '', role: u.suggest.role, username: u.suggest.username }; }); draw(); };
      x.onerror = function () { st.step = 'pick'; st.err = 'Mất kết nối khi tải lên.'; draw(); };
      x.send(file);
    }
    var grab = function () { S.root.querySelectorAll('[data-iu]').forEach(function (r) { var id = r.getAttribute('data-iu'), d = st.dec[id]; ['action', 'userId', 'role', 'username'].forEach(function (k) { var e = r.querySelector('[data-k=' + k + ']'); if (e) d[k] = e.value; }); }); };
    function body() {
      if (st.step === 'pick') return '<p style="margin-top:0">Chuyển toàn bộ dự án, module, hạng mục, node, ảnh xem trước, lịch sử deadline, ảnh chụp tiến độ 22:00 và nhật ký từ ứng dụng chạy thử <b>pm.goku.agency</b> sang CRM.</p>' +
        '<ol class="pmx-lab" style="padding-left:18px;line-height:1.6"><li>Trên NAS, trong thư mục Goku PM, chạy <code>sudo bash scripts/export-for-crm.sh</code> → được tệp <code>goku-pm-export-….tar.gz</code>.</li><li>Chọn tệp đó ở dưới. CRM cho xem trước, chưa ghi gì.</li><li>Xác nhận cách ghép tài khoản rồi bấm Chuyển dữ liệu. Chạy lại nhiều lần được (ghi đè theo mã gốc, không nhân đôi).</li></ol>' +
        '<label class="pmx-drop" style="display:block;cursor:pointer">Chọn tệp .tar.gz<input type="file" id="im_file" accept=".gz,.tgz,application/gzip" hidden></label><div class="pmx-err">' + E(st.err) + '</div>';
      if (st.step === 'up') return '<p>Đang tải lên… <b id="im_pct">' + st.pct + '%</b></p><div class="pmx-bar" style="display:block"><i style="display:block;width:100%"><b id="im_bar" style="width:' + st.pct + '%"></b></i></div><p class="pmx-lab">Sau khi tải xong máy chủ giải nén và đọc gói – có thể mất vài chục giây.</p>';
      if (st.step === 'apply') return '<p>Đang chuyển dữ liệu… không đóng cửa sổ.</p>';
      if (st.step === 'done') { var r = st.res;
        return '<p>' + I('check') + ' Đã chuyển <b>' + r.projects + '</b> dự án, ' + r.modules + ' module, ' + r.deliverables + ' hạng mục, ' + r.nodes + ' node, ' + r.images + ' ảnh.</p>' +
          (r.created.length ? '<p><b>Tài khoản CRM mới tạo</b> – gửi riêng cho từng người, họ phải đổi mật khẩu khi đăng nhập lần đầu. Mật khẩu chỉ hiện một lần:</p><table class="pmx-sheet pmx-perm"><thead><tr><th>Họ tên</th><th>Tài khoản</th><th>Mật khẩu tạm</th><th>Vai trò</th></tr></thead><tbody>' +
            r.created.map(function (c) { return '<tr><td>' + E(c.name) + '</td><td><code>' + E(c.username) + '</code></td><td><code>' + E(c.password) + '</code></td><td>' + E(G.uiRole ? G.uiRole(c.role) : c.role) + '</td></tr>'; }).join('') + '</tbody></table><button class="pmx-btn sm" data-a="imCopy" style="margin-top:6px">' + I('copy') + ' Sao chép danh sách</button>' : '') +
          (r.kept ? '<p class="pmx-lab">' + r.kept + ' người giữ tên (không có tài khoản CRM) – node của họ vẫn hiện tên người tạo.</p>' : '') + '<p class="pmx-lab">Kiểm tra lại ở ' + I('shield') + ' Phân quyền nếu cần chỉnh quyền từng người.</p>'; }
      var pv = st.pv, c = pv.counts, ex = pv.projects.filter(function (p) { return p.exists; }).length;
      return '<p style="margin-top:0">Gói có <b>' + c.projects + '</b> dự án · ' + c.modules + ' module · ' + c.deliverables + ' hạng mục · ' + c.nodes + ' node · ' + c.imagesReady + '/' + c.images + ' ảnh · ' + c.deadlineChanges + ' lần đổi deadline · ' + c.snapshots + ' ảnh chụp tiến độ.' + (ex ? ' <b style="color:#9a5b00">' + ex + ' dự án đã có trong CRM sẽ được ghi đè bằng bản trong gói.</b>' : '') + '</p>' +
        '<details><summary class="pmx-lab" style="cursor:pointer">Danh sách dự án</summary><ul class="pmx-lab">' + pv.projects.map(function (p) { return '<li>' + E(p.name) + (p.clientName ? ' · ' + E(p.clientName) : '') + ' – ' + p.modules + ' module' + (p.exists ? ' (đã có)' : '') + '</li>'; }).join('') + '</ul></details>' +
        '<h4 style="margin:12px 0 6px">Tài khoản (' + pv.users.length + ')</h4><div style="max-height:46vh;overflow:auto"><table class="pmx-sheet pmx-perm"><thead><tr><th>Người dùng Goku PM</th><th>Cách xử lý</th><th>Tài khoản CRM / vai trò</th></tr></thead><tbody>' +
        pv.users.map(function (u) { var d = st.dec[u.pmId];
          return '<tr data-iu="' + E(u.pmId) + '"><td><b>' + E(u.name) + '</b><br><span class="pmx-lab">' + E(u.email || '—') + ' · ' + E(u.position) + (u.approved ? '' : ' · chưa duyệt') + '</span>' + (u.match ? '<br><span class="pmx-lab" style="color:#127a4a">Khớp ' + (u.match.by === 'email' ? 'email' : 'tên') + ': ' + E(u.match.name) + '</span>' : '') + '</td>' +
            '<td><select data-k="action" data-a="imAct">' + Object.keys(ACT).map(function (k) { return '<option value="' + k + '"' + (d.action === k ? ' selected' : '') + '>' + ACT[k] + '</option>'; }).join('') + '</select></td><td>' +
            (d.action === 'map' ? '<select data-k="userId"><option value="">— chọn tài khoản —</option>' + people().map(function (p) { return '<option value="' + E(p.id) + '"' + (String(d.userId) === String(p.id) ? ' selected' : '') + '>' + E(p.name) + '</option>'; }).join('') + '</select>' :
             d.action === 'create' ? '<input class="pmx-in" data-k="username" style="width:130px" value="' + E(d.username) + '"> <select data-k="role">' + pv.roles.map(function (r) { return '<option value="' + E(r) + '"' + (d.role === r ? ' selected' : '') + '>' + E(pv.roleLabels[r] || r) + '</option>'; }).join('') + '</select>' : '<span class="pmx-lab">Giữ tên trên node, không đăng nhập</span>') + '</td></tr>';
        }).join('') + '</tbody></table></div><div class="pmx-err">' + E(st.err) + '</div>';
    }
    var foot = function () { return st.step === 'review' ? '<button class="pmx-btn" data-a="imBack">Chọn tệp khác</button><button class="pmx-btn pri" data-a="dlgOk">Chuyển dữ liệu</button>' : st.step === 'done' ? '<button class="pmx-btn pri" data-a="closeDlg">Xong</button>' : ''; };
    dialog({ wide: true, html: function () { return box('Chuyển dữ liệu từ Goku PM', body(), foot(), true); },
      after: function (el) { var f = el.querySelector('#im_file'); if (f) f.onchange = function () { upload(f.files[0]); }; el.querySelectorAll('select[data-a=imAct]').forEach(function (s) { s.onchange = function () { grab(); draw(); }; }); },
      act: function (a) {
        if (a === 'imBack') { st.step = 'pick'; st.pv = null; draw(); }
        if (a === 'imCopy') { var t = st.res.created.map(function (c) { return c.name + '\t' + c.username + '\t' + c.password; }).join('\n'); if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('Đã sao chép'); }); }
      },
      ok: function () {
        grab(); var bad = st.pv.users.filter(function (u) { return st.dec[u.pmId].action === 'map' && !st.dec[u.pmId].userId; });
        if (bad.length) { st.err = 'Chọn tài khoản CRM để ghép cho: ' + bad.map(function (u) { return u.name; }).join(', '); draw(); return; }
        st.step = 'apply'; st.err = ''; draw();
        api('/api/pmx/import/apply', { method: 'POST', body: { token: st.pv.token, decisions: st.dec } }).then(function (r) { st.res = r; st.step = 'done'; loadMe().then(function () { draw(); loadList(); }); })
          .catch(function (e) { st.step = 'review'; st.err = e.message; draw(); });
      } });
  }

  // ------------------------------------------------------------------ sự kiện
  function bindRoot() {
    var R = S.root;
    R.addEventListener('click', function (e) {
      if (e.target.closest('[data-rn]')) return; // đang sửa nhanh tên
      var el = e.target.closest('[data-a]');
      if (S.menu && !(el && el.getAttribute('data-a') === 'mi')) { S.menu = null; if (!el || el.getAttribute('data-a') === 'dlgBg') { draw(); return; } }
      if (!el || !R.contains(el) || el.disabled) return;
      var a = el.getAttribute('data-a'), id = el.getAttribute('data-id'), v = el.getAttribute('data-v');
      if (a === 'dlgBg') { if (e.target === el && !(S.dlg && S.dlg.sticky)) closeDlg(); return; }
      if (a === 'closeDlg') return closeDlg();
      if (a === 'dlgOk') { if (S.dlg && S.dlg.ok) S.dlg.ok(); return; }
      if (a === 'mi') { var it = S.menu && S.menu.items[Number(v)]; S.menu = null; draw(); if (it && it.run && !it.disabled) it.run(); return; }
      if (S.dlg && S.dlg.act && el.closest('.pmx-dlg')) { if (a === 'node') { /* node trong hộp thoại */ } else return S.dlg.act(a, el); }
      e.preventDefault();
      switch (a) {
        case 'back': return backToList();
        case 'openProject': return openProject(id);
        case 'lfold': e.stopPropagation(); S.listOpen[id] = S.listOpen[id] === false; return draw();
        case 'lstatus': { var k0 = S.lf.statuses.indexOf(v); if (k0 >= 0) S.lf.statuses.splice(k0, 1); else S.lf.statuses.push(v); return draw(); }
        case 'fmine': S.f.mine = !!v; return draw();
        case 'rename': e.stopPropagation(); return renameStart(el.getAttribute('data-k'), id);
        case 'lpm': return projectDialog((S.list || []).find(function (p) { return p.id === id; }));
        case 'lmem': return membersDialog('proj', (S.list || []).find(function (p) { return p.id === id; }));
        case 'lmodpm': { var lm = null; (S.list || []).forEach(function (p) { p.modules.forEach(function (x) { if (x.id === id) lm = x; }); }); return lm ? moduleDialog(lm) : null; }
        case 'modPm': return moduleDialog(findMod(id));
        case 'staff': return membersDialog('staff', findDel(id).d);
        case 'prio': e.stopPropagation(); return prioMenu(el, el.getAttribute('data-k'), id);
        case 'digest': return digestDialog();
        case 'export': return exportMenu(el);
        case 'addAny': return addAnyMenu(el);
        case 'adminMenu': return openMenu(el, [{ label: I('shield') + ' Phân quyền Project Manager', run: permsDialog }, { label: I('upload') + ' Chuyển dữ liệu từ Goku PM', run: importDialog }]);
        case 'newProject': return projectDialog(null);
        case 'editProject': return projectDialog(S.board.project);
        case 'perms': return permsDialog();
        case 'import': return importDialog();
        case 'mode': S.mode = v; S.tlInit = 0; keep(); return draw();
        case 'fstatus': if (!v) S.f.statuses = []; else { var k = S.f.statuses.indexOf(v); if (k >= 0) S.f.statuses.splice(k, 1); else S.f.statuses.push(v); } return draw();
        case 'fold': if (S.collapsed[id]) delete S.collapsed[id]; else S.collapsed[id] = 1; return draw();
        case 'collapseAll': if (Object.keys(S.collapsed).length) S.collapsed = {}; else S.board.modules.forEach(function (x) { S.collapsed[x.id] = 1; }); return draw();
        case 'asofClear': S.asOf = ''; return loadBoard();
        case 'chart': S.showChart = !S.showChart; if (S.showChart) { S.chart = null; loadChart(); } return draw();
        case 'activity': return activityDialog();
        case 'dlHistory': return dlHistory();
        case 'projMembers': if (!me().canManage || readonly()) { toast(S.board.project.members.map(function (u) { return u.name; }).join(', ') || 'Chưa có nhân sự'); return; } return membersDialog('proj', S.board.project);
        case 'milestones': return milestonesDialog();
        case 'newModule': return moduleDialog(null);
        case 'modMenu': return modMenu(el, findMod(id));
        case 'delMenu': return delMenu(el, findDel(id));
        case 'newDel': return delDialog(null, findMod(el.getAttribute('data-mod')));
        case 'deadline': return deadlineDialog(findDel(id).d);
        case 'members': return membersDialog('del', findDel(id).d);
        case 'panel': S.panel = { id: id }; return draw();
        case 'closePanel': S.panel = null; return draw();
        case 'node': return nodePopup(id, el.getAttribute('data-row') || (findNode(id) || {}).deliverableId || (findNode(id) && findNode(id).moduleId ? 'm:' + findNode(id).moduleId : ''));
        case 'fan': return fanOut(id, el.getAttribute('data-row'), el);
        case 'addNode': if (readonly()) return; return nodeDialog({ del: el.getAttribute('data-del'), mod: el.getAttribute('data-mod'), kind: el.getAttribute('data-kind') });
        case 'zoom': return zoomTo(S.px * (Number(v) > 0 ? 1.6 : 1 / 1.6));
        case 'zoomTo': return zoomTo(P.ZOOM_PX[v]);
        case 'today': return centerDay(S._tl ? S._tl.today : P.dayIdx(Date.now()));
      }
    });
    var tmr = null;
    var refocus = function (key, pos) { var e2 = R.querySelector('[data-in="' + key + '"]'); if (e2 && e2.type === 'text' || e2 && !e2.type) { e2.focus(); try { e2.setSelectionRange(pos, pos); } catch (x) {} } };
    R.addEventListener('input', function (e) {
      var el = e.target, k = el.getAttribute && el.getAttribute('data-in'); if (!k) return;
      if (k === 'lq' || k === 'fq' || k === 'lpm') { clearTimeout(tmr); var pos = el.selectionStart; tmr = setTimeout(function () { if (k === 'lq') S.lf.q = el.value; else if (k === 'lpm') S.lf.pmText = el.value; else S.f.q = el.value; draw(); refocus(k, pos); }, 180); }
    });
    R.addEventListener('change', function (e) {
      var el = e.target, k = el.getAttribute && el.getAttribute('data-in'); if (!k) return;
      if (k === 'lmine') { S.lf.mine = el.checked; draw(); }
      if (k === 'lprio') { S.lf.prio = el.value; draw(); }
      if (k === 'lsort') { S.lf.sort = el.value; draw(); }
      if (k === 'asof') { S.asOf = el.value && el.value < S.board.today ? el.value : ''; S.panel = null; loadBoard(); }
    });
    R.addEventListener('keydown', function (e) {
      if (!e.target.hasAttribute || !e.target.hasAttribute('data-rn')) return;
      if (e.key === 'Enter') { e.preventDefault(); renameCommit(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); renameCommit(false); }
    });
    R.addEventListener('focusout', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-rn') && S.rename && !S.rename.fresh) renameCommit(true); });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !visible()) return;
      if (S.menu) { S.menu = null; draw(); } else if (S.dlg && !S.dlg.sticky) closeDlg(); else if (S.panel) { S.panel = null; draw(); }
    });
  }

  window.GokuPmxApp = { mount: mount, unmount: function () { stopPoll(); }, refresh: function () { return S.view === 'project' ? loadBoard(true) : loadList(); }, _state: S };
})();
