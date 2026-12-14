/* Goku CRM V5.0 · Máy chủ Trò chuyện GIẢ LẬP cho bản xem thử offline (1 file HTML, không có máy chủ).
   Chỉ chạy khi G.mode !== 'server'. Trả lời các API /api/chat/*, /api/people, /api/profile* ngay trong trình duyệt
   bằng dữ liệu mẫu (giữ trong bộ nhớ – tải lại trang là về dữ liệu mẫu), giả lập "thời gian thực" và đồng nghiệp trả lời,
   tin chúc mừng khi chuyển một Cơ hội sang Chốt. */
(function () {
  'use strict';
  var G = window.GOKU; if (G.mode === 'server') return;
  var now = function () { return new Date().toISOString(); };
  var ago = function (min) { return new Date(Date.now() - min * 60e3).toISOString(); };
  var fold = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd'); };
  var preview = function (m) { return m && m.kind === 'sticker' ? '[Sticker]' : plain(m && m.text); };
  var plain = function (t) { var F = window.GokuChatFormat; return (F ? F.strip : function (x) { return x; })(plainTok(t)); };
  var plainTok = function (t) { return String(t || '').replace(/@\[([^\]\n]{1,80})\]\((u:\d+|all)\)/g, '@$1').replace(/#\[([^\]\n]{1,160})\]\((task|project):([^)\s]{1,100})\)/g, '#$1').replace(/\*\*([^*]+)\*\*/g, '$1'); };
  // ---- ảnh đại diện mẫu (SVG nhúng)
  function face(bg1, bg2, skin, hair) {
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + bg1 + '"/><stop offset="1" stop-color="' + bg2 + '"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><ellipse cx="32" cy="62" rx="20" ry="16" fill="#1e293b"/><circle cx="32" cy="28" r="12" fill="' + skin + '"/><path d="M20 26a12 12 0 0 1 24 0c-4-5-20-5-24 0z" fill="' + hair + '"/></svg>';
    return 'data:image/svg+xml;base64,' + btoa(s);
  }
  var ME_ID = 1;
  var people = [
    { id: 1, name: (G.me && G.me()) || 'Trường Thắng', username: 'admin', role: 'admin', title: 'Giám đốc', avatar: face('#0ea5e9', '#22c55e', '#f1c2a0', '#2a1d18'), statusText: '', presence: '', dept: 'admin' },
    { id: 2, name: 'Hà Thanh Thiện', username: 'thien.ha', role: 'production_lead', title: 'Lead 3D', prodTeam: '3D', avatar: face('#6366f1', '#ec4899', '#e0ac87', '#2a1d18'), statusText: 'Work Smart Not Hard', presence: '', dept: 'production' },
    { id: 3, name: 'Hồ Thị Thảo Phương', username: 'phuong.ho', role: 'production', title: '3D Artist', prodTeam: '3D', avatar: face('#14b8a6', '#22c55e', '#f1c2a0', '#3b2417'), statusText: '', presence: 'meeting', dept: 'production' },
    { id: 4, name: 'Lê Nguyễn Kim Phụng', username: 'phung.le', role: 'production', title: '3D Artist', prodTeam: '3D', avatar: face('#f59e0b', '#ef4444', '#c68c69', '#5a3418'), statusText: '', presence: '', dept: 'production' },
    { id: 5, name: 'Nguyễn Trọng Nhân', username: 'nhan.nguyen', role: 'account_staff', title: 'Account / PM', avatar: '', statusText: '', presence: '', dept: 'account' },
    { id: 6, name: 'Trần Tiến Thành', username: 'thanh.tran', role: 'sales', title: 'Sales', avatar: '', statusText: '', presence: '', dept: 'sales' },
    { id: 7, name: 'Vũ Tuấn Anh', username: 'tuananh.vu', role: 'sales_director', title: 'Giám đốc kinh doanh', avatar: face('#a855f7', '#3b82f6', '#e0ac87', '#111'), statusText: '', presence: '', dept: 'sales' },
    { id: 8, name: 'Nguyễn Quỳnh Hương', username: 'huong.nguyen', role: 'mkt_lead', title: 'Trưởng phòng MKT', avatar: '', statusText: 'Content is king 👑', presence: '', dept: 'marketing' }
  ];
  G.demoUser = { id: 1, name: people[0].name, username: 'admin', role: 'admin', roleTitle: 'Quản trị hệ thống (bản xem thử)' };
  var P = function (id) { return people.find(function (p) { return p.id === Number(id); }); };
  var tok = function (id) { return '@[' + P(id).name + '](u:' + id + ')'; };
  // ---- dữ liệu dự án mẫu (để thử #tag Task, tab Dự án / Task)
  var PID = 'demo_vx';
  function seedProject() {
    if (typeof state === 'undefined') return;
    ['projects', 'pmEpics', 'pmTasks'].forEach(function (k) { if (!Array.isArray(state[k])) state[k] = []; });
    if (state.projects.some(function (p) { return p.id === PID; })) return;
    state.projects.unshift({ id: PID, code: 'DA-2026-701', name: 'UE - Dự án Tam Bình - Vạn Xuân', customer: 'Vạn Xuân Group', stage: 'In Progress', status: 'Đang thực hiện', category: 'Client', priority: 'High', services: ['Unreal Engine', 'Tour 360'], pm: 'Nguyễn Trọng Nhân', account: 'Nguyễn Trọng Nhân', sales: 'Trần Tiến Thành', productionLead: 'Hà Thanh Thiện', members: ['Hồ Thị Thảo Phương', 'Lê Nguyễn Kim Phụng'], deadline: '2026-11-15', drive: 'https://drive.google.com/drive/folders/demo', createdAt: ago(9000) });
    state.pmEpics.unshift({ id: 'demo_ep1', projectId: PID, name: 'Dựng hình & render', status: 'In Progress' });
    [['demo_t1', 'TSK-101', "Shader - Project's Ground", 'In Progress', 'Hồ Thị Thảo Phương', '2026-10-24', 5], ['demo_t2', 'TSK-102', 'Dựng mặt đứng tiện ích', 'Not Started', 'Lê Nguyễn Kim Phụng', '2026-10-20', 8], ['demo_t3', 'TSK-103', 'Sitemap tour 360', 'Done', 'Hà Thanh Thiện', '2026-10-19', 3]].forEach(function (t) {
      state.pmTasks.unshift({ id: t[0], code: t[1], projectId: PID, epicId: 'demo_ep1', task: t[2], tag: 'Task', status: t[3], assignee: t[4], deadline: t[5], point: t[6], priority: 'Cao', team: ['3D'], sprintId: '' });
    });
  }
  // ---- nhóm & tin nhắn mẫu
  var CH = [], MSG = [], seq = 100, chSeq = 20, REACT = {}, FOLLOW = {}, FLAGS = {}; // V5.4: FLAGS = tin mình gắn cờ
  var COLORS = { company: '#f59e0b', dept: '#f97316', project: '#2563eb', group: '#7c3aed', dm: '#0ea5e9' };
  function ch(o) { var c = Object.assign({ id: ++chSeq, kind: 'group', category: '', name: '', description: '', color: '', avatar: '', refType: '', refId: '', projectId: '', ownerId: 1, postMode: 'all', history: 'all', tabs: [], archived: false, createdAt: ago(20000), members: {}, lastAt: ago(20000) }, o); CH.push(c); return c; }
  function mem(c, ids, role) { ids.forEach(function (id) { c.members[id] = c.members[id] || { role: role || 'member', source: c.refType ? 'auto' : 'manual', muted: false, pinned: c.kind === 'company', notify: '', lastReadId: 0 }; }); }
  function msg(c, uid, text, o) {
    o = o || {}; var m = Object.assign({ id: ++seq, channelId: c.id, threadId: null, userId: uid, kind: uid ? 'text' : 'system', text: text, files: [], mentions: [], refs: [], meta: {}, alsoChannel: false, replyCount: 0, lastReplyAt: null, editedAt: null, deletedAt: null, pinnedAt: null, pinnedBy: null, createdAt: o.at || now() }, o);
    delete m.at;
    m.mentions = []; String(m.text).replace(/@\[[^\]]+\]\(u:(\d+)\)/g, function (x, id) { if (c.members[id]) m.mentions.push(Number(id)); });
    m.refs = []; String(m.text).replace(/#\[[^\]]+\]\((task|project):([^)\s]+)\)/g, function (x, t, id) { m.refs.push({ type: t, id: id }); });
    MSG.push(m);
    if (m.threadId) { var r = MSG.find(function (x) { return x.id === m.threadId; }); r.replyCount++; r.lastReplyAt = m.createdAt; (FOLLOW[r.id] = FOLLOW[r.id] || {})[r.userId] = FOLLOW[r.id][r.userId] || 0; if (uid) FOLLOW[r.id][uid] = m.id; }
    if (!m.threadId || m.alsoChannel) { c.lastMsgId = m.id; c.lastAt = m.createdAt; }
    if (uid && c.members[uid]) c.members[uid].lastReadId = Math.max(c.members[uid].lastReadId, (!m.threadId || m.alsoChannel) ? m.id : 0);
    return m;
  }
  function seed() {
    var co = ch({ kind: 'company', name: 'Goku – Toàn công ty', description: 'Thông báo chung, hoạt động công ty, chúc mừng deal chốt.', refType: 'company', refId: 'all' }); mem(co, people.map(function (p) { return p.id; })); co.members[1].role = 'admin';
    var pr = ch({ kind: 'project', name: 'UE - Dự án Tam Bình - Vạn Xuân', description: 'DA-2026-701 · Khách hàng: Vạn Xuân Group', refType: 'project', refId: PID, projectId: PID, ownerId: 5, tabs: [{ id: 'm1', label: 'Miro', url: 'https://miro.com/app/board/demo' }, { id: 'd1', label: 'Drive', url: 'https://drive.google.com/drive/folders/demo' }] });
    mem(pr, [3, 4, 6, 1]); mem(pr, [2], 'admin'); mem(pr, [5], 'owner'); pr.members[1].source = 'manual';
    var sx = ch({ kind: 'dept', name: 'Team 3D', description: 'Team sản xuất – tự đồng bộ theo "Team sản xuất" của tài khoản.', refType: 'team', refId: '3d', ownerId: 2 }); mem(sx, [3, 4]); mem(sx, [2], 'admin');
    var la = ch({ name: 'Leaders & Accounts', category: 'work', color: '#16a34a', ownerId: 7 }); mem(la, [1, 5, 2, 8]); mem(la, [7], 'owner');
    var dm = ch({ kind: 'dm', name: '', ownerId: null }); mem(dm, [1, 2]); dm.dmUserId = 2;
    // tin nhắn
    msg(co, null, '🎉 CHÚC MỪNG ' + tok(6) + ' vừa chốt deal **UE - Dự án Tam Bình - Vạn Xuân**!\nKhách hàng: Vạn Xuân Group\nDịch vụ: Unreal Engine, Tour 360\nĐây là deal thứ 4 của Goku trong tháng 10/2026. Cả nhà cùng chúc mừng nhé! 👏', { kind: 'celebrate', meta: { icon: 'trophy' }, at: ago(300) });
    var c1 = msg(co, 1, 'Chào cả nhà, từ tuần này các nhóm dự án mới sẽ trao đổi trực tiếp trên CRM nhé! 🚀', { at: ago(240) });
    REACT[c1.id] = { '👍': [2, 3, 5, 7], '🔥': [8] };
    msg(co, 8, 'Team MKT đã lên lịch đăng bài dự án Vạn Xuân tuần sau, ' + tok(7) + ' duyệt giúp em ạ', { at: ago(30) });
    msg(pr, null, 'Nhóm dự án được tạo tự động cho DA-2026-701. Trưởng nhóm (PM): ' + tok(5) + '.', { meta: { icon: 'briefcase' }, at: ago(1500) });
    msg(pr, 2, 'Gửi cả team bản render mặt đứng lần 1, mọi người xem góp ý nhé', { at: ago(200), files: [{ id: 'demo_img1', name: 'render-mat-dung.jpg', mime: 'image/jpeg', size: 284000 }] });
    msg(pr, 5, 'File update SU anh để ở đây: https://drive.google.com/drive/folders/1e-RhOBH6Z6M3KgjqDaTNMX?usp=drive_link', { at: ago(190) });
    var root = msg(pr, 2, tok(5) + ' ' + tok(4) + ' ' + tok(3) + ' 3 bạn kiểm tra lại phần của mình nha. Phương làm tiếp #[Shader - Project\'s Ground](task:demo_t1), Phụng ưu tiên #[Dựng mặt đứng tiện ích](task:demo_t2)', { at: ago(150) });
    REACT[root.id] = { '👍': [3, 5], '✅': [4] };
    msg(pr, 3, tok(2) + ' dạ anh', { threadId: root.id, at: ago(140) });
    msg(pr, 4, tok(2) + ' dạ anh, mặt đứng em thấy mới có 2 mặt chưa đủ thông tin để modeling, chắc họ gửi thiếu file mặt đứng', { threadId: root.id, alsoChannel: true, at: ago(120) });
    msg(pr, 6, 'Board ý tưởng bên khách gửi: https://miro.com/app/board/uXjVEd9JCUw=/', { at: ago(90) });
    var pin = msg(pr, 5, '**Thiếu:** concept thiết kế tiện ích, mặt bằng master plan, vật liệu công trình + vật liệu cảnh quan. Em đã nhắn khách bổ sung trước thứ 6.', { at: ago(80) }); pin.pinnedAt = ago(79); pin.pinnedBy = 5;
    msg(pr, 1, 'Cảm ơn cả team, bản render lần 1 anh thấy ổn rồi. Phụng chờ file mặt đứng từ khách rồi làm tiếp nhé 👍', { at: ago(60) });
    msg(pr, 4, '', { kind: 'sticker', meta: { sticker: 'nhan-roi' }, at: ago(58) });
    msg(pr, 2, 'Mọi người xem bản này rồi phản hồi trước 17h nhé 🙏', { at: ago(12) });
    // V5.4 · tin có định dạng + danh sách, trả lời trích dẫn, chuyển tiếp, gắn cờ
    var ck = msg(pr, 2, '**Checklist bàn giao** tuần này:\n1. Render mặt đứng – ==hạn thứ 6==\n2. Sitemap tour 360\n3. __Kiểm tra lại vật liệu__ với khách\n• Ghi chú: _ưu tiên góc sảnh chính_', { at: ago(10) });
    REACT[ck.id] = { '👍': [3, 4, 5], '🔥': [7], '✅': [1] };
    msg(pr, 1, 'Ok, mục 2 anh sẽ hỏi lại khách về số điểm chụp nhé', { at: ago(8), meta: { reply: { id: ck.id, userId: 2, kind: 'text', text: plain(ck.text).slice(0, 200), files: 0 } } });
    FLAGS[ck.id] = 1;
    msg(sx, 2, 'Tuần này team ưu tiên dự án Vạn Xuân và Sunshine Bay nhé', { at: ago(400) });
    msg(la, 7, 'Họp giao ban lúc 9h sáng mai nhé mọi người', { at: ago(70) });
    msg(la, 8, tok(7) + ' dạ A', { at: ago(65) });
    msg(la, 7, '', { kind: 'sticker', meta: { sticker: 'hop-nhe' }, at: ago(64) });
    msg(la, 5, '**Thiếu:** concept thiết kế tiện ích, mặt bằng master plan, vật liệu công trình + vật liệu cảnh quan. Em đã nhắn khách bổ sung trước thứ 6.', { at: ago(62), meta: { fwd: { id: 0, userId: 5, name: P(5).name, at: ago(80), channelName: 'UE - Dự án Tam Bình - Vạn Xuân', kind: 'text' } } });
    msg(dm, 2, 'Anh ơi bên Vạn Xuân muốn thêm 2 góc render, em báo giá bổ sung được không ạ?', { at: ago(26) });
    msg(dm, 1, 'Được em, báo giá theo đơn giá góc render cũ nhé. Gửi anh duyệt trước 16h', { at: ago(24) });
    msg(dm, 1, '', { kind: 'sticker', meta: { sticker: 'ok' }, at: ago(23) });
    msg(dm, 2, 'Dạ em gửi liền ạ 🙏', { at: ago(21) });
    msg(dm, 2, '', { kind: 'sticker', meta: { sticker: 'cam-on' }, at: ago(20) });
    pr.members[1].labels = ['kh', 'gap']; la.members[1].labels = ['goku']; dm.members[1].labels = ['sau'];
    msg(pr, 3, 'Em gửi link Figma layout tiện ích: https://www.figma.com/file/demo-tien-ich và bảng vật liệu https://docs.google.com/spreadsheets/d/demo', { at: ago(5) });
    // mình đã đọc tới tin cũ – để thấy số "chưa đọc"
    co.members[1].lastReadId = c1.id; pr.members[1].lastReadId = root.id; la.members[1].lastReadId = 0; dm.members[1].lastReadId = 0; sx.members[1] && (sx.members[1].lastReadId = 9999);
  }
  var IMG = { demo_img1: (function () { var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fa3c8"/><stop offset="1" stop-color="#d8e4ee"/></linearGradient></defs><rect width="640" height="400" fill="url(#s)"/><polygon points="100,350 320,120 540,350" fill="#eceff3"/>' + [130, 160, 190, 220, 250, 280, 310, 340, 370, 400, 430, 460, 490].map(function (x) { return '<rect x="' + x + '" y="240" width="20" height="105" fill="#3c4658"/>'; }).join('') + '<rect y="350" width="640" height="50" fill="#4f7a50"/><text x="20" y="30" font-family="Arial" font-size="18" fill="#fff">Render mặt đứng – bản xem thử</text></svg>'; return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(s))); })() };
  G.fileUrl = function (id, download) { return IMG[id] || ('/api/files/' + id + (download ? '?download=1' : '')); };
  G.chatAvatarUrl = function (c) { return c.avatar && /^(blob:|data:)/.test(c.avatar) ? c.avatar : ''; };
  // ---- định dạng đầu ra như máy chủ
  function out(m) {
    var r = {}; Object.keys(m).forEach(function (k) { r[k] = m[k]; });
    r.reactions = JSON.parse(JSON.stringify(REACT[m.id] || {}));
    r.replyUsers = []; MSG.filter(function (x) { return x.threadId === m.id && x.userId; }).reverse().forEach(function (x) { if (r.replyUsers.indexOf(x.userId) < 0 && r.replyUsers.length < 4) r.replyUsers.push(x.userId); });
    if (m.threadId) { var root = MSG.find(function (x) { return x.id === m.threadId; }); r.root = root ? { id: root.id, userId: root.userId, text: preview(root).slice(0, 160) } : null; }
    if (m.meta && m.meta.reply) { var q = MSG.find(function (x) { return x.id === m.meta.reply.id; }); r.meta = Object.assign({}, m.meta, { reply: q ? { id: q.id, userId: q.userId, kind: q.kind, text: q.deletedAt ? '' : preview(q).slice(0, 200), files: q.deletedAt ? 0 : q.files.length, deleted: !!q.deletedAt } : Object.assign({}, m.meta.reply, { text: '', deleted: true }) }); }
    if (m.deletedAt) { r.text = ''; r.files = []; r.meta = {}; }
    return r;
  }
  function chOut(c) {
    var m = c.members[ME_ID] || {}, last = MSG.find(function (x) { return x.id === c.lastMsgId; });
    var top = function (x) { return x.channelId === c.id && (!x.threadId || x.alsoChannel) && !x.deletedAt && x.userId !== ME_ID; };
    var o = { id: c.id, kind: c.kind, category: c.category, name: c.name, description: c.description, color: c.color || COLORS[c.kind], avatar: c.avatar, refType: c.refType, refId: c.refId, projectId: c.projectId, ownerId: c.ownerId, postMode: c.postMode, history: c.history, tabs: c.tabs, archived: c.archived, lastAt: c.lastAt, createdAt: c.createdAt,
      role: m.role || '', source: m.source || '', labels: (m.labels || []).slice(), muted: !!m.muted, pinned: !!m.pinned, notify: m.notify || '', lastReadId: m.lastReadId || 0, memberCount: Object.keys(c.members).length,
      last: last ? { id: last.id, userId: last.userId, kind: last.kind, text: last.deletedAt ? '' : preview(last).slice(0, 140), files: last.files.length, deleted: !!last.deletedAt, at: last.createdAt } : null,
      unread: MSG.filter(function (x) { return top(x) && x.id > (m.lastReadId || 0); }).length,
      mentions: MSG.filter(function (x) { return x.channelId === c.id && x.id > (m.lastReadId || 0) && x.userId !== ME_ID && !x.deletedAt && ((x.mentions || []).indexOf(ME_ID) >= 0); }).length };
    if (c.kind === 'dm') { o.dmUserId = Number(Object.keys(c.members).find(function (k) { return Number(k) !== ME_ID; }) || ME_ID); var om = c.members[o.dmUserId]; o.seenId = om ? om.lastReadId : 0; }
    return o;
  }
  function mine() { return CH.filter(function (c) { return !c.deleted && c.members[ME_ID]; }).sort(function (a, b) { return String(b.lastAt).localeCompare(String(a.lastAt)); }).map(chOut); }
  // ---- "thời gian thực": EventSource giả
  var ES = { h: {}, addEventListener: function (n, f) { (this.h[n] = this.h[n] || []).push(f); } };
  function emit(n, d) { setTimeout(function () { (ES.h[n] || []).forEach(function (f) { f({ data: JSON.stringify(d) }); }); }, 0); }
  G.chatEventSource = function () { setTimeout(function () { emit('hello', { at: now() }); }, 50); return ES; };
  // đồng nghiệp trả lời khi được nhắc tên / nhắn riêng
  var REPLIES = ['Dạ anh, em nhận ạ 👍', 'Ok anh, em xử lý trong chiều nay nhé', 'Dạ em xem rồi ạ, lát em gửi bản cập nhật', 'Em check lại rồi báo anh liền ạ 🙏'];
  function autoReply(c, m) {
    var who = (m.mentions || []).filter(function (id) { return id !== ME_ID; })[0] || (c.kind === 'dm' ? Number(Object.keys(c.members).find(function (k) { return Number(k) !== ME_ID; })) : 0);
    if (!who || who === ME_ID) return;
    setTimeout(function () { emit('typing', { channelId: c.id, userId: who, threadId: m.threadId || null }); }, 1200);
    setTimeout(function () { var r = msg(c, who, tok(ME_ID) + ' ' + REPLIES[(m.id + who) % REPLIES.length], { threadId: m.threadId || null }); emit('msg', out(r)); if (r.threadId) emit('msg_update', out(MSG.find(function (x) { return x.id === r.threadId; }))); }, 3600);
    if (m.kind === 'sticker' && !m.threadId) setTimeout(function () { var r2 = msg(c, who, '', { kind: 'sticker', meta: { sticker: ['ok', 'cam-on', 'tuyet-voi', 'da-xong'][m.id % 4] } }); emit('msg', out(r2)); }, 4800);
  }
  // ---- bộ định tuyến API
  var CFG = { company: { enabled: true, name: 'Goku – Toàn công ty', postMode: 'all' }, dept: { byRole: true, byProdTeam: true }, project: { enabled: true, trigger: 'won', includeSales: true, includeAccount: true, includeAssignees: true, archiveOnEnd: true }, system: { contractSigned: true, stageChange: true },
    celebrate: { enabled: true, toCompany: true, toSales: false, hideValue: true, quiet: 'send', image: '', templates: [{ id: 'mac-dinh', text: '🎉 CHÚC MỪNG {sales} vừa chốt deal **{ten_deal}**!\nKhách hàng: {khach_hang}\nDịch vụ: {dich_vu}\nĐây là deal thứ {so_deal_thang} của Goku trong tháng {thang}. Cả nhà cùng chúc mừng nhé! 👏', minValue: 0 }, { id: 'deal-lon', text: '🏆 DEAL LỚN! Chúc mừng {sales} chốt **{ten_deal}** – {khach_hang}!\nDịch vụ: {dich_vu} · {gia_tri_lam_tron}\nCảm ơn cả đội đã đồng hành! 🔥', minValue: 500000000 }] }, createGroup: 'all', editMinutes: 0 };
  var VARS = { sales: 'Sales chốt (tự @nhắc tên)', ten_deal: 'Tên deal', khach_hang: 'Khách hàng', dich_vu: 'Dịch vụ', gia_tri: 'Giá trị', gia_tri_lam_tron: 'Giá trị làm tròn', mkt: 'MKT hỗ trợ', pm: 'PM dự án', ma_du_an: 'Mã dự án', so_deal_thang: 'Deal thứ mấy trong tháng', doanh_so_thang: 'Doanh số tháng', thang: 'Tháng', ngay: 'Ngày chốt' };
  var PROFILE = { phone: '', birthday: '', email: '' }, PCFG = { lockAvatar: false, lockTitle: false };
  var LABELS = [{ id: 'kh', name: 'Khách hàng', color: '#dc2626' }, { id: 'goku', name: 'Goku', color: '#16a34a' }, { id: 'cv', name: 'Công việc', color: '#ea580c' }, { id: 'gap', name: 'Gấp', color: '#7c3aed' }, { id: 'sau', name: 'Trả lời sau', color: '#eab308' }];
  function render(t, d) {
    var v = Number(d.price || d.value || 0), person = people.find(function (p) { return fold(p.name) === fold(d.sales); });
    var vars = { sales: person ? tok(person.id) : (d.sales || '—'), ten_deal: d.name || 'deal mới', khach_hang: d.customer || '—', dich_vu: d.service || '—', gia_tri: CFG.celebrate.hideValue ? '' : v.toLocaleString('vi-VN') + ' đ', gia_tri_lam_tron: CFG.celebrate.hideValue ? '' : '~' + Math.round(v / 1e6) + ' triệu', mkt: d.mktOwner || '—', pm: d.account || '—', ma_du_an: '—', so_deal_thang: '5', doanh_so_thang: CFG.celebrate.hideValue ? '' : '—', thang: (new Date().getMonth() + 1) + '/' + new Date().getFullYear(), ngay: new Date().toLocaleDateString('vi-VN') };
    return String(t).split('\n').map(function (line) { var blank = false; var o = line.replace(/\{([a-z_]+)\}/g, function (m, k) { if (!(k in vars)) return m; if (vars[k] === '') blank = true; return vars[k]; }); return blank && /^[^{}]*:\s*[·,–-]?\s*$/.test(o.trim()) ? null : o.replace(/\s*·\s*$/, ''); }).filter(function (x) { return x !== null; }).join('\n');
  }
  var ok = function (d) { return { ok: true, status: 200, data: Object.assign({ ok: true }, d || {}) }; };
  var fail = function (e, s) { return { ok: false, status: s || 400, data: { ok: false, error: e } }; };
  function C(id) { var c = CH.find(function (x) { return x.id === Number(id) && !x.deleted; }); return c && c.members[ME_ID] ? c : null; }
  function route(url, o) {
    var u = new URL(url, 'http://x'), p = u.pathname, q = Object.fromEntries(u.searchParams), m = (o && o.method) || 'GET', b = (o && o.body) || {}, x;
    if (p === '/api/people') return ok({ people: people, presence: G.presenceLabels });
    if (p === '/api/profile' && m === 'GET') return ok({ profile: Object.assign({}, people[0], PROFILE, { config: PCFG }), presence: G.presenceLabels });
    if (p === '/api/profile' && m === 'PUT') { ['statusText', 'presence', 'title'].forEach(function (k) { if (b[k] !== undefined) people[0][k] = b[k]; }); ['phone', 'birthday'].forEach(function (k) { if (b[k] !== undefined) PROFILE[k] = b[k]; }); return ok({ profile: people[0] }); }
    if (p === '/api/profile/avatar' && m === 'DELETE') { people[0].avatar = ''; return ok({ avatar: '' }); }
    if (p === '/api/profile/config') { if (m === 'PUT') Object.assign(PCFG, b); return ok({ config: PCFG }); }
    if (p === '/api/chat/bootstrap') return ok({ me: ME_ID, flags: Object.keys(FLAGS).map(Number), translate: true, labels: LABELS, channels: mine(), people: people, online: [2, 3, 5, 8], canCreate: true, emoji: ['👍', '❤️', '😂', '😮', '😢', '🎉', '👏', '🔥', '✅', '👀', '🙏', '💯'], stickers: G.chatStickers ? Object.keys(G.chatStickers) : null, ai: true, editMinutes: 0, mentionsUnread: 0 });
    if (p === '/api/chat/channels' && m === 'GET') return ok({ channels: mine(), online: [2, 3, 5, 8] });
    if (p === '/api/chat/channels' && m === 'POST') {
      if (!String(b.name || '').trim()) return fail('Nhập tên nhóm.'); if (!(b.memberIds || []).length) return fail('Chọn ít nhất 1 thành viên.');
      var g = ch({ name: b.name.trim(), category: b.category || 'work', description: b.description || '', color: b.color || '', projectId: b.projectId || '', postMode: b.postMode || 'all', history: b.history || 'all', createdAt: now(), lastAt: now() });
      mem(g, [ME_ID], 'owner'); mem(g, b.memberIds.map(Number)); msg(g, null, tok(ME_ID) + ' đã tạo nhóm "' + g.name + '".', { meta: { icon: 'users' } }); return ok({ channel: chOut(g) });
    }
    if (p === '/api/chat/dm') { var oid = Number(b.userId); var d0 = CH.find(function (c) { return c.kind === 'dm' && c.members[ME_ID] && c.members[oid] && Object.keys(c.members).length === (oid === ME_ID ? 1 : 2); }); if (!d0) { d0 = ch({ kind: 'dm', ownerId: null, createdAt: now(), lastAt: now() }); mem(d0, [ME_ID, oid]); } return ok({ channel: chOut(d0) }); }
    if (p === '/api/chat/threads') return ok({ threads: MSG.filter(function (r) { return r.replyCount && FOLLOW[r.id] && FOLLOW[r.id][ME_ID] !== undefined; }).map(function (r) { var o2 = out(r); o2.unread = MSG.filter(function (y) { return y.threadId === r.id && y.id > FOLLOW[r.id][ME_ID] && y.userId !== ME_ID; }).length; return o2; }) });
    if (p === '/api/chat/search') { var toks = fold(q.q).split(/[^a-z0-9]+/).filter(function (t) { return t.length >= 2; }); return ok({ results: toks.length ? MSG.filter(function (y) { var c = C(y.channelId); return c && !y.deletedAt && (!q.channel || y.channelId === Number(q.channel)) && toks.every(function (t) { return (' ' + fold((y.kind === 'sticker' ? 'sticker ' + ((G.chatStickers || {})[y.meta.sticker] || {}).label : plain(y.text)) + ' ' + y.files.map(function (f) { return f.name; }).join(' '))).indexOf(' ' + t) >= 0; }); }).reverse().map(out) : [] }); }
    if (p === '/api/chat/refs') return ok({ refs: String(q.r || '').split(',').filter(Boolean).map(function (s) { var i = s.indexOf(':'), t = s.slice(0, i), id = s.slice(i + 1), L = { 'Backlog': 'Backlog', 'Not Started': 'Chưa làm', 'In Progress': 'Đang làm', 'UAT': 'Nghiệm thu', 'Done': 'Hoàn thành', 'Canceled': 'Huỷ' };
      if (t === 'project') { var pj = (state.projects || []).find(function (y) { return String(y.id) === id; }); return pj ? { type: t, id: id, title: pj.name, code: pj.code, status: pj.stage, statusLabel: L[pj.stage] || '' } : { type: t, id: id, missing: true }; }
      var tk = (state.pmTasks || []).find(function (y) { return String(y.id) === id; }); return tk ? { type: t, id: id, title: tk.task, code: tk.code, status: tk.status, statusLabel: L[tk.status] || tk.status, assignee: tk.assignee, deadline: tk.deadline, projectId: tk.projectId } : { type: t, id: id, missing: true }; }) });
    if (p === '/api/chat/ref-search') { var f = fold(q.q); return ok({ items: (state.pmTasks || []).filter(function (t) { return !f || fold(t.task + ' ' + t.code).indexOf(f) >= 0; }).slice(0, 8).map(function (t) { return { type: 'task', id: String(t.id), title: t.task, code: t.code, statusLabel: t.status, assignee: t.assignee }; }).concat((state.projects || []).filter(function (y) { return !f || fold(y.name + ' ' + y.code).indexOf(f) >= 0; }).slice(0, 4).map(function (y) { return { type: 'project', id: String(y.id), title: y.name, code: y.code || '' }; })) }); }
    if (p === '/api/chat/ai/summary') return ok({ summary: 'Nhóm đang hoàn thiện render mặt đứng dự án Vạn Xuân. Lead 3D (Thiện) đã gửi bản render lần 1 và giao việc cho Phương (shader nền) và Phụng (mặt đứng tiện ích). Phụng báo thiếu file mặt đứng; Account (Nhân) đã liệt kê hồ sơ còn thiếu và nhắn khách bổ sung trước thứ 6.', decisions: ['Ưu tiên dựng mặt đứng tiện ích trước khi làm cảnh quan', 'Mọi phản hồi về bản render gửi trước 17h hôm nay'], todos: [{ text: 'Bổ sung file mặt đứng & concept tiện ích từ khách', assignee: 'Nguyễn Trọng Nhân', deadline: 'thứ 6' }, { text: 'Hoàn thiện shader nền dự án', assignee: 'Hồ Thị Thảo Phương', deadline: '24/10' }], openQuestions: ['Khách có duyệt thêm 2 góc render không?'], count: MSG.length });
    if (p === '/api/chat/presence' || p === '/api/chat/admin/sync') return ok();
    // ---- V5.4 · chuyển tiếp, xoá hàng loạt, danh sách gắn cờ
    if (p === '/api/chat/forward') {
      var fids = (b.messageIds || []).map(Number), tids = (b.channelIds || []).map(Number);
      if (!fids.length) return fail('Chọn tin nhắn để chuyển tiếp.'); if (fids.length > 20) return fail('Mỗi lần chuyển tiếp tối đa 20 tin nhắn.');
      if (!tids.length) return fail('Chọn hội thoại nhận tin chuyển tiếp.'); if (tids.length > 10) return fail('Mỗi lần chuyển tiếp tới tối đa 10 hội thoại.');
      if (String(b.note || '').length > 2000) return fail('Ghi chú kèm tối đa 2.000 ký tự.');
      var srcs = fids.map(function (id) { return MSG.find(function (y) { return y.id === id && !y.deletedAt && C(y.channelId); }); });
      if (srcs.some(function (y) { return !y; })) return fail('Không tìm thấy tin nhắn.', 404);
      var dests = tids.map(C); if (dests.some(function (y) { return !y; })) return fail('Anh/chị không phải thành viên nhóm này.', 403);
      var n = 0; srcs.sort(function (a, z) { return a.id - z.id; });
      dests.forEach(function (dc) {
        if (String(b.note || '').trim()) { emit('msg', out(msg(dc, ME_ID, b.note))); n++; }
        srcs.forEach(function (y) {
          var sc = CH.find(function (z) { return z.id === y.channelId; }), f0 = y.meta && y.meta.fwd;
          var fwd = f0 ? f0 : { id: y.id, userId: y.userId, name: y.userId ? P(y.userId).name : 'Goku CRM', at: y.createdAt, channelName: sc.kind === 'dm' ? '' : sc.name, kind: y.kind };
          var nm2 = msg(dc, ME_ID, y.kind === 'sticker' ? '' : String(y.text).replace(/@\[([^\]\n]{1,80})\]\((u:\d+|all)\)/g, '@$1'), { kind: y.kind === 'sticker' ? 'sticker' : 'text', meta: y.kind === 'sticker' ? { sticker: y.meta.sticker, fwd: fwd } : { fwd: fwd }, files: y.files.slice() });
          nm2.mentions = []; emit('msg', out(nm2)); n++;
        });
      });
      emit('channel', {}); return ok({ count: n });
    }
    if (p === '/api/chat/bulk-delete') { var dl = [], sk = []; (b.ids || []).map(Number).forEach(function (id) { var y = MSG.find(function (z) { return z.id === id; }); if (y && y.userId === ME_ID && !y.deletedAt && C(y.channelId)) { y.deletedAt = now(); y.pinnedAt = null; dl.push(id); } else sk.push({ id: id, error: 'Chỉ xoá hàng loạt được tin của mình.' }); }); return ok({ deleted: dl, skipped: sk, messages: dl.map(function (id) { return out(MSG.find(function (z) { return z.id === id; })); }) }); }
    if (p === '/api/chat/flags') return ok({ messages: MSG.filter(function (y) { return FLAGS[y.id] && !y.deletedAt && C(y.channelId); }).sort(function (a, z) { return FLAGS[z.id] - FLAGS[a.id]; }).map(out) });
    if (p === '/api/chat/labels') { if (m === 'PUT') { LABELS = (b.labels || []).map(function (l, i) { return { id: l.id || 'l' + Date.now() + i, name: String(l.name).slice(0, 30), color: l.color || '#64748b' }; }); var ids = LABELS.map(function (l) { return l.id; }); CH.forEach(function (c) { var mm = c.members[ME_ID]; if (mm && mm.labels) mm.labels = mm.labels.filter(function (x) { return ids.indexOf(x) >= 0; }); }); } return ok({ labels: LABELS }); }
    if (p === '/api/chat/config') { if (m === 'PUT') ['company', 'dept', 'project', 'system', 'celebrate'].forEach(function (k) { if (b[k]) Object.assign(CFG[k], b[k]); }), b.createGroup && (CFG.createGroup = b.createGroup), b.editMinutes !== undefined && (CFG.editMinutes = b.editMinutes); return ok({ config: CFG, vars: VARS }); }
    if (p === '/api/chat/config/preview') return ok({ text: render(b.text, (state.deals || []).find(function (d) { return d.status === 'Chốt'; }) || { name: 'Tour 360 dự án mẫu', customer: 'Công ty ABC', sales: 'Trần Tiến Thành', service: 'Tour 360', price: 350000000 }), deal: { name: 'deal mẫu' } });
    if (p === '/api/chat/config/test') { var dm1 = route('/api/chat/dm', { method: 'POST', body: { userId: ME_ID } }).data.channel; var t1 = msg(CH.find(function (c) { return c.id === dm1.id; }), null, render(CFG.celebrate.templates[0].text, { name: 'Tour 360 dự án mẫu', customer: 'Công ty ABC', sales: 'Trần Tiến Thành', service: 'Tour 360', price: 350000000 }), { kind: 'celebrate', meta: { icon: 'trophy', test: true } }); emit('channel', {}); emit('msg', out(t1)); return ok({ sent: 1 }); }
    if (p === '/api/chat/admin/channels') return ok({ channels: CH.filter(function (c) { return c.kind !== 'dm'; }).map(function (c) { return { id: c.id, kind: c.kind, name: c.name, archived: c.archived, deleted: !!c.deleted, members: Object.keys(c.members).length, messages: MSG.filter(function (y) { return y.channelId === c.id; }).length, color: c.color || COLORS[c.kind] }; }), stats: { messages: MSG.length, files: { n: 1, b: 284000 } } });
    if (p === '/api/chat/admin/sync-projects') return ok({ created: 0 });
    if ((x = /^\/api\/chat\/admin\/channels\/(\d+)\/join$/.exec(p))) { var cj = CH.find(function (c) { return c.id === Number(x[1]); }); cj.deleted = false; mem(cj, [ME_ID], 'admin'); return ok({ channel: chOut(cj) }); }
    if ((x = /^\/api\/chat\/channels\/(\d+)(\/[a-z]+)?$/.exec(p))) {
      var c = C(x[1]), sub = x[2] || ''; if (!c) return fail('Không tìm thấy nhóm.', 404);
      var M = c.members[ME_ID];
      if (!sub && m === 'GET') return ok({ channel: chOut(c) });
      if (!sub && m === 'PATCH') { ['name', 'description', 'color', 'tabs', 'postMode', 'history', 'archived'].forEach(function (k) { if (b[k] !== undefined) c[k] = k === 'tabs' ? b.tabs.map(function (t, i) { return { id: t.id || 't' + Date.now() + i, label: t.label, url: t.url }; }) : b[k]; }); emit('channel', {}); return ok({ channel: chOut(c) }); }
      if (!sub && m === 'DELETE') { c.deleted = true; return ok(); }
      if (sub === '/messages' && m === 'GET') {
        var all = MSG.filter(function (y) { return y.channelId === c.id && (!y.threadId || y.alsoChannel); }), lim = Number(q.limit) || 40, rows;
        if (q.after) rows = all.filter(function (y) { return y.id > Number(q.after); }).slice(0, lim);
        else if (q.around) { var i0 = all.findIndex(function (y) { return y.id === Number(q.around); }); rows = all.slice(Math.max(0, i0 - 25), i0 + 25); }
        else { var arr = q.before ? all.filter(function (y) { return y.id < Number(q.before); }) : all; rows = arr.slice(-lim); }
        return ok({ channel: chOut(c), messages: rows.map(out), more: rows.length ? all[0].id < rows[0].id : false });
      }
      if (sub === '/messages' && m === 'POST') {
        if (c.archived) return fail('Nhóm đã lưu trữ – chỉ xem lại tin cũ.');
        if (b.sticker) { if (!G.chatStickers || !Object.prototype.hasOwnProperty.call(G.chatStickers, b.sticker)) return fail('Sticker không hợp lệ.'); }
        else if (!String(b.text || '').trim() && !(b.files || []).length) return fail('Tin nhắn trống.');
        if (String(b.text || '').length > 8000) return fail('Tin nhắn quá dài (tối đa 8.000 ký tự) – hãy chia nhỏ hoặc gửi dạng tệp.');
        var rq = null; if (b.replyTo) { var qm = MSG.find(function (y) { return y.id === Number(b.replyTo); }); if (!qm || qm.channelId !== c.id || qm.deletedAt) return fail('Không tìm thấy tin nhắn được trả lời.'); rq = { reply: { id: qm.id, userId: qm.userId, kind: qm.kind, text: preview(qm).slice(0, 200), files: qm.files.length } }; }
        var nm = b.sticker ? msg(c, ME_ID, '', { kind: 'sticker', meta: Object.assign({ sticker: String(b.sticker) }, rq || {}), threadId: b.threadId || null, alsoChannel: !!b.alsoChannel })
          : msg(c, ME_ID, b.text || '', { threadId: b.threadId || null, alsoChannel: !!b.alsoChannel, meta: rq || {}, files: (b.files || []).map(function (id) { return FILES[id]; }).filter(Boolean) });
        if (nm.threadId) emit('msg_update', out(MSG.find(function (y) { return y.id === nm.threadId; })));
        autoReply(c, nm); return ok({ message: out(nm) });
      }
      if (sub === '/read') { M.lastReadId = Math.max(M.lastReadId, Number(b.lastId) || c.lastMsgId || 0); return ok({ lastId: M.lastReadId }); }
      if (sub === '/typing') return ok();
      if (sub === '/members' && m === 'GET') return ok({ members: Object.keys(c.members).map(function (k) { return { id: Number(k), role: c.members[k].role, source: c.members[k].source }; }).sort(function (a, z) { var R = { owner: 0, admin: 1, member: 2 }; return R[a.role] - R[z.role]; }) });
      if (sub === '/members' && m === 'POST') { (b.add || []).forEach(function (id) { mem(c, [Number(id)]); }); (b.remove || []).forEach(function (id) { delete c.members[id]; }); Object.keys(b.roles || {}).forEach(function (k) { if (c.members[k]) c.members[k].role = b.roles[k]; }); if ((b.add || []).length) msg(c, null, tok(ME_ID) + ' đã thêm ' + b.add.map(tok).join(', ') + ' vào nhóm.', { meta: { icon: 'users' } }); return route(url, { method: 'GET' }); }
      if (sub === '/leave') { if (M.source === 'auto') return fail('Nhóm này đồng bộ tự động theo phòng ban / dự án – anh/chị có thể tắt thông báo thay vì rời nhóm.'); delete c.members[ME_ID]; return ok(); }
      if (sub === '/prefs') { ['muted', 'pinned', 'notify'].forEach(function (k) { if (b[k] !== undefined) M[k] = b[k]; }); if (b.followThread) (FOLLOW[b.followThread] = FOLLOW[b.followThread] || {})[ME_ID] = b.follow ? 0 : undefined; return ok({ channel: chOut(c) }); }
      if (sub === '/labels') { M.labels = (b.labels || []).filter(function (id) { return LABELS.some(function (l) { return l.id === id; }); }); return ok({ labels: M.labels }); }
      if (sub === '/links') { var seen = {}, lk = []; MSG.filter(function (y) { return y.channelId === c.id && !y.deletedAt; }).reverse().forEach(function (y) { (String(y.text).match(/\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g) || []).forEach(function (u2) { if (seen[u2]) return; seen[u2] = 1; var h = ''; try { h = new URL(u2).hostname.replace(/^www\./, ''); } catch (e) { return; } lk.push({ url: u2, host: h, messageId: y.id, userId: y.userId, at: y.createdAt }); }); }); return ok({ links: lk }); }
      if (sub === '/pins') return ok({ messages: MSG.filter(function (y) { return y.channelId === c.id && y.pinnedAt && !y.deletedAt; }).map(out) });
      if (sub === '/files') { var fl = []; MSG.filter(function (y) { return y.channelId === c.id && !y.deletedAt; }).forEach(function (y) { y.files.forEach(function (f) { fl.push({ id: f.id, name: f.name, mime: f.mime, size: f.size, messageId: y.id, userId: y.userId, at: y.createdAt }); }); }); return ok({ files: fl.reverse() }); }
    }
    if ((x = /^\/api\/chat\/messages\/(\d+)(\/[a-z-]+)?$/.exec(p))) {
      var mm = MSG.find(function (y) { return y.id === Number(x[1]); }), s2 = x[2] || ''; if (!mm || !C(mm.channelId)) return fail('Không tìm thấy tin nhắn.', 404);
      if (s2 === '/thread') return ok({ root: out(mm), replies: MSG.filter(function (y) { return y.threadId === mm.id; }).map(out), following: !!(FOLLOW[mm.id] && FOLLOW[mm.id][ME_ID] !== undefined) });
      if (s2 === '/thread-read') { (FOLLOW[mm.id] = FOLLOW[mm.id] || {})[ME_ID] = seq; return ok(); }
      if (s2 === '/react') { var R2 = REACT[mm.id] = REACT[mm.id] || {}, a2 = R2[b.emoji] = R2[b.emoji] || [], i2 = a2.indexOf(ME_ID); if (i2 >= 0) a2.splice(i2, 1); else a2.push(ME_ID); if (!a2.length) delete R2[b.emoji]; return ok({ message: out(mm) }); }
      if (s2 === '/pin') { mm.pinnedAt = mm.pinnedAt ? null : now(); mm.pinnedBy = ME_ID; return ok({ message: out(mm) }); }
      // ---- V5.4
      if (s2 === '/reactions') { var RR = REACT[mm.id] || {}; return ok({ reactions: Object.keys(RR).map(function (e) { return { emoji: e, count: RR[e].length, users: RR[e].map(function (id) { var pp = P(id); return { id: id, name: pp.name, avatar: pp.avatar, title: pp.title }; }) }; }) }); }
      if (s2 === '/flag') { var on = b.flagged === undefined || b.flagged === null ? !FLAGS[mm.id] : !!b.flagged; if (on) FLAGS[mm.id] = Date.now(); else delete FLAGS[mm.id]; emit('flag', { id: mm.id, channelId: mm.channelId, flagged: on }); return ok({ id: mm.id, flagged: on }); }
      if (s2 === '/translate') {
        var src = plain(mm.text).trim(); if (!src) return fail('Tin nhắn không có chữ để dịch.');
        var to = b.to === 'vi' || b.to === 'en' ? b.to : (/[\u00C0-\u1EF9]/.test(src) ? 'en' : 'vi');
        var DEMO_TR = { 'Mọi người xem bản này rồi phản hồi trước 17h nhé 🙏': 'Everyone, please review this version and send feedback before 5 PM 🙏', 'Ok, mục 2 anh sẽ hỏi lại khách về số điểm chụp nhé': "OK, for item 2 I'll check with the client about the number of shooting points." };
        return ok({ id: mm.id, to: to, text: to === 'en' ? (DEMO_TR[src] || '[Bản xem thử – bản thật dịch bằng AI máy chủ] ' + src) : '[Bản xem thử] ' + src });
      }
      if (s2 === '/todo') {
        var cc = CH.find(function (y) { return y.id === mm.channelId; }), aid = Number(b.assigneeId) || ME_ID;
        if (!cc.members[aid]) return fail('Người được giao phải là thành viên của hội thoại này.');
        var txt0 = String(b.text || '').trim().slice(0, 300) || plain(mm.text).split('\n')[0].slice(0, 200); if (!txt0) return fail('Nhập nội dung nhiệm vụ.');
        var url0 = '#chat?c=' + cc.id + '&m=' + mm.id + (mm.threadId && !mm.alsoChannel ? '&t=' + mm.threadId : '');
        var tk0 = { id: 'cv_c' + Date.now().toString(36), text: txt0, owners: [P(aid).name], sales: P(aid).name, ownerRole: '', due: /^\d{4}-\d{2}-\d{2}$/.test(b.due || '') ? b.due + 'T' + (/^\d{2}:\d{2}$/.test(b.time || '') ? b.time : '17:00') : '', start: '', priority: b.priority || 'Bình thường', listId: 'general', refType: '', refId: '', notes: plain(mm.text) + '\n\n— Từ Trò chuyện: ' + (cc.kind === 'dm' ? 'chat riêng' : cc.name) + ' (mở: ' + url0 + ')', chatRef: { channelId: cc.id, messageId: mm.id, url: url0 }, subtasks: [], comments: [], done: false, createdAt: now(), createdBy: P(ME_ID).name };
        if (typeof state !== 'undefined') { if (!Array.isArray(state.tasks)) state.tasks = []; state.tasks.unshift(tk0); if (typeof save === 'function') save(); }
        return ok({ task: tk0 });
      }
      if (s2 === '/task') {
        var pj2 = (state.projects || []).find(function (y) { return String(y.id) === String(b.projectId); }); if (!pj2) return fail('Chọn dự án cho task.');
        var t = { id: 'demo_t' + Date.now(), code: 'TSK-' + (200 + (state.pmTasks || []).length), projectId: pj2.id, task: b.task || plain(mm.text).slice(0, 200), tag: 'Task', status: 'Backlog', assignee: b.assignee || '', deadline: b.deadline || '', priority: b.priority || 'Trung bình', description: plain(mm.text), team: [] };
        state.pmTasks.unshift(t); if (typeof save === 'function') save();
        var sm = msg(CH.find(function (y) { return y.id === mm.channelId; }), null, '📌 ' + tok(ME_ID) + ' đã tạo task #[' + t.task + '](task:' + t.id + ') từ tin nhắn' + (t.assignee ? ' – giao ' + t.assignee : '') + '.', { meta: { icon: 'checklist' } }); emit('msg', out(sm)); return ok({ task: t });
      }
      if (m === 'PATCH') { if (mm.kind === 'sticker') return fail('Không sửa được sticker – hãy thu hồi rồi gửi lại.'); if (mm.userId !== ME_ID) return fail('Chỉ sửa được tin nhắn của mình.', 403); if (mm.meta && mm.meta.fwd) return fail('Không sửa được tin chuyển tiếp – hãy xoá rồi gửi lại.'); mm.text = b.text; mm.editedAt = now(); return ok({ message: out(mm) }); }
      if (m === 'DELETE') { mm.deletedAt = now(); mm.pinnedAt = null; return ok({ message: out(mm) }); }
    }
    return null;
  }
  var baseApi = G.api;
  G.api = function (url, o) {
    if (/^\/api\/(chat|people|profile)\b/.test(url)) { var r; try { r = route(url, o); } catch (e) { console.error('[chat demo]', e); r = fail('Lỗi bản xem thử: ' + e.message, 500); } if (r) return Promise.resolve(JSON.parse(JSON.stringify(r))); }
    return baseApi.apply(this, arguments);
  };
  // tải tệp / ảnh: giữ trong bộ nhớ bằng URL tạm của trình duyệt
  var FILES = {}, baseFetch = window.fetch;
  window.fetch = function (url, o) {
    var u = String(url);
    if (o && o.method === 'POST' && /^\/api\/(files\?|profile\/avatar|chat\/channels\/\d+\/avatar)/.test(u)) {
      var blob = o.body, link = URL.createObjectURL(blob), res;
      if (/^\/api\/files/.test(u)) { var id = 'demo_f' + Date.now() + Math.floor(Math.random() * 1e4), name = decodeURIComponent((/name=([^&]*)/.exec(u) || [])[1] || 'tep'); IMG[id] = link; FILES[id] = { id: id, name: name, mime: blob.type || (/\.(png|jpe?g|webp|gif)$/i.test(name) ? 'image/jpeg' : 'application/octet-stream'), size: blob.size }; res = { ok: true, file: FILES[id] }; }
      else if (/profile\/avatar/.test(u)) { people[0].avatar = link; if (G.setPeople) G.setPeople(people); res = { ok: true, avatar: link }; }
      else { var c = CH.find(function (y) { return y.id === Number(/channels\/(\d+)/.exec(u)[1]); }); c.avatar = link; emit('channel', {}); res = { ok: true, avatar: link }; }
      return Promise.resolve(new Response(JSON.stringify(res), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }
    return baseFetch.apply(this, arguments);
  };
  G.avatarUrlDemo = function (p) { return p && p.avatar && /^(blob:|data:)/.test(p.avatar) ? p.avatar : ''; };
  // ---- deal chuyển "Chốt" trong bản xem thử → tin chúc mừng + nhóm dự án (giống máy chủ)
  var dealSeen = null;
  function watchDeals() {
    if (typeof state === 'undefined' || !Array.isArray(state.deals)) return;
    var cur = {}; state.deals.forEach(function (d) { cur[d.id] = d.status; });
    if (dealSeen) state.deals.forEach(function (d) {
      if (d.status !== 'Chốt' || dealSeen[d.id] === 'Chốt' || !CFG.celebrate.enabled) return;
      var co = CH.find(function (c) { return c.kind === 'company'; }), tpl = CFG.celebrate.templates.filter(function (t) { return Number(d.price || 0) >= (t.minValue || 0); }).pop() || CFG.celebrate.templates[0];
      var cm = msg(co, null, render(tpl.text, d), { kind: 'celebrate', meta: { icon: 'trophy', dealId: d.id } }); emit('msg', out(cm));
      if (CFG.project.enabled && !CH.some(function (c) { return c.refType === 'project' && c.refId === 'deal_' + d.id; })) {
        var pm = people.find(function (x) { return fold(x.name) === fold(d.account); }) || people[4], sl = people.find(function (x) { return fold(x.name) === fold(d.sales); });
        var pc = ch({ kind: 'project', name: d.name || 'Dự án mới', description: 'Khách hàng: ' + (d.customer || '—'), refType: 'project', refId: 'deal_' + d.id, ownerId: pm.id, createdAt: now(), lastAt: now() });
        mem(pc, [ME_ID].concat(sl ? [sl.id] : [])); mem(pc, [pm.id], 'owner');
        msg(pc, null, 'Nhóm dự án được tạo tự động khi deal Chốt. Trưởng nhóm (PM): ' + tok(pm.id) + '.', { meta: { icon: 'briefcase' } });
        emit('channel', {}); notice('🎉 Deal Chốt → đã gửi tin chúc mừng & tạo nhóm dự án trong Trò chuyện');
      }
    });
    dealSeen = cur;
  }
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () { try { watchDeals(); } catch (e) { console.error('[chat demo]', e); } });
  seed(); setTimeout(seedProject, 0);
  G.chatDemo = true;
})();
