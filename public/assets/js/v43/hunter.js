/* Goku CRM V4.5 · AI Tìm khách hàng & Bảng tin dự án (nằm trong Phòng Marketing)
   V4.5: thẻ 📌 Nguồn quét – nhập danh sách link nhóm / fanpage / diễn đàn / website; Quét ngay → "Theo danh sách nguồn".
   V4.4: nhóm Bất động sản / Công trình trọng điểm / Khu công nghiệp; nút ❤ Tiềm năng + bộ lọc;
         giao Sales / MKT tìm hiểu sâu chủ đầu tư / dự án (tạo việc), ghi kết quả tìm hiểu.
   - Bảng tin dự án mới (cập nhật tự động mỗi sáng): dự án mới, chủ đầu tư, tin báo điện tử, tóm tắt AI.
   - Dự án & Chủ đầu tư: danh sách tổng hợp từ báo điện tử, fanpage, MXH công khai; tạo Lead chủ đầu tư.
   - Nhu cầu khách hàng: bài đăng công khai đang tìm đơn vị chụp ảnh / quay phim / flycam / 360 / 3D,
     có link bài đăng + link trang cá nhân người đăng (khi không có số điện thoại), duyệt → chuyển Lead.
   - Quét ngay bằng Claude (web_search) / OpenAI (web_search) / RSS; lịch sử & chi phí từng lần quét.
   - Nguồn, lịch & quyền (Admin). Mọi quyền được máy chủ kiểm tra lại. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server';
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var Q = function (v) { return E(JSON.stringify(v == null ? '' : v)); };
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var vnDay = function (d) { d = d || new Date(); var x = new Date(d.getTime() + 7 * 3600e3); return x.toISOString().slice(0, 10); };
  var fmtD = function (s) { if (!s) return ''; var p = String(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s; };
  var ago = function (t) { if (!t) return ''; var d = new Date(String(t).replace(' ', 'T') + (/Z|\+/.test(t) ? '' : 'Z')); if (isNaN(d)) return ''; var m = (Date.now() - d) / 60000; return m < 1 ? 'vừa xong' : m < 60 ? Math.round(m) + ' phút trước' : m < 1440 ? Math.round(m / 60) + ' giờ trước' : d.toLocaleDateString('vi-VN'); };
  var site = function (u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  var link = function (u, label, cls) { return u ? '<a class="' + (cls || 'v43-link') + '" href="' + E(u) + '" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">' + E(label || site(u) || 'Mở') + ' ↗</a>' : ''; };
  var S = { cat: '', mine: null, sub: 'board', day: vnDay(), days: 1, prov: '', type: '', q: '', list: 'projects', sigStatus: '', sigKind: '', meta: null, board: null, boardKey: '', projects: null, developers: null, signals: null, runs: null, conf: null, loading: {}, active: {}, err: {} };
  var CAT = { bds: ['🏠', 'Bất động sản'], trongdiem: ['🏛', 'Công trình trọng điểm'], kcn: ['🏭', 'Khu công nghiệp'] };
  var KIND = { sources: 'Theo danh sách nguồn', keyworks: 'Công trình trọng điểm', industrial: 'Khu công nghiệp / nhà máy', projects: 'Dự án BĐS mới', developers: 'Chủ đầu tư', demand: 'Nhu cầu khách hàng', rss: 'Báo điện tử (RSS)', daily: 'Quét tổng hằng ngày' };
  var SIG = { new: ['Chưa xác minh', 'gray'], review: ['Chờ duyệt', 'gold'], approved: ['Đã duyệt', 'green'], converted: ['Đã chuyển Lead', 'blue'], rejected: ['Loại bỏ', 'red'] };
  var PST = { new: 'Mới', following: 'Đang theo dõi', contacted: 'Đã liên hệ', converted: 'Đã tạo Lead', ignored: 'Bỏ qua' };

  // ================= Dữ liệu =================
  function rights() { if (!server) return { board: true, view: true, run: true, approve: true, admin: (state.v2Role || 'admin') === 'admin' }; return (S.meta && S.meta.rights) || {}; }
  var failed = {};
  function get(key, url, after) {
    if (!server || S.loading[key] || failed[key] === url) return; // không gọi lại liên tục khi lỗi
    S.loading[key] = true;
    G.api(url).then(function (r) {
      S.loading[key] = false;
      if (r.ok) { S[key] = after ? after(r.data) : r.data; S.err[key] = ''; delete failed[key]; }
      else { failed[key] = url; S.err[key] = (r.data && r.data.error) || 'Lỗi tải dữ liệu'; if (key !== 'meta' && key !== 'board' && key !== 'conf') S[key] = []; }
      if (key === 'meta') { try { render(); } catch (e) {} } else repaint();
    }).catch(function () { S.loading[key] = false; failed[key] = url; });
  }
  function loadMeta() { if (!S.meta) get('meta', '/api/hunter/meta'); }
  function boardKey() { return S.day + '|' + S.days; }
  function loadBoard(force) { if (force || S.boardKey !== boardKey()) { S.boardKey = boardKey(); S.board = null; get('board', '/api/hunter/board?day=' + S.day + '&days=' + S.days); } }
  function repaint() { if (typeof page === 'undefined') return; if (page === 'tasks' || (page === 'marketing' && document.querySelector('.v43'))) { if (!document.querySelector('.drawerbg') && !document.getElementById('g32-modal')) render(); } }
  function invalidate() { S.projects = S.developers = S.signals = S.runs = S.mine = S.srcs = null; S.boardKey = ''; failed = {}; }
  function act(method, url, body, msg) {
    return G.api(url, { method: method, body: body }).then(function (r) { if (!r.ok) { notice((r.data && r.data.error) || 'Không thực hiện được'); throw new Error('x'); } if (msg) notice(msg); invalidate(); render(); return r.data; });
  }

  // ================= Bản minh hoạ (offline) =================
  var DEMO = (function () {
    var d = vnDay(), n = 0, P = function (cat, nm, dev, prov, type, stage, sum, fit, x) { n++; return Object.assign({ id: n, category: cat, name: nm, developer: dev, province: prov, type: type, stage: stage, summary: sum, fit: fit, first_seen: d, sources: [{ url: 'https://example.com/minh-hoa', site: 'nguồn minh hoạ' }], status: 'new' }, x || {}); };
    var projects = [
      P('bds', 'Dự án Minh Hoạ A – Khu đô thị ven sông', 'Công ty Minh Hoạ 1', 'Đồng Nai', 'Khu đô thị', 'Ra mắt', 'Ví dụ: ra mắt phân khu đầu tiên.', 'Cần phim ra mắt + flycam tiến độ', { potential: 1, potential_by: 'Quản trị', research: { name: 'Sales Minh Hoạ', due: d, findings: [{ by: 'Sales Minh Hoạ', at: new Date().toISOString(), text: 'Ví dụ: đã tìm được phòng Marketing của CĐT, dự kiến ra mắt quý tới.' }] } }),
      P('bds', 'Dự án Minh Hoạ B – Căn hộ cao tầng', 'Công ty Minh Hoạ 2', 'TP.HCM', 'Căn hộ', 'Mở bán', 'Ví dụ: mở bán đợt 1.', 'Ảnh căn hộ mẫu, Tour 360'),
      P('trongdiem', 'Công trình Minh Hoạ C – Cầu vượt sông', 'Ban QLDA Minh Hoạ', 'Cần Thơ', 'Giao thông', 'Khởi công', 'Ví dụ: khởi công gói thầu chính.', 'Phim tiến độ định kỳ, flycam, phim khánh thành', { contractor: 'Liên danh nhà thầu Minh Hoạ', capital: 'Đầu tư công' }),
      P('kcn', 'KCN Minh Hoạ D – giai đoạn 2', 'Công ty Hạ tầng Minh Hoạ', 'Bắc Ninh', 'Khu công nghiệp', 'Phê duyệt', 'Ví dụ: mở rộng KCN, thu hút FDI.', 'Phim xúc tiến đầu tư, ảnh flycam hạ tầng, 3D tổng thể', { capital: 'FDI' })
    ];
    return { projects: projects, potential: projects.filter(function (p) { return p.potential; }), potentialDevs: [], news: [{ title: 'Tin minh hoạ: chủ đầu tư công bố dự án mới', url: 'https://example.com/tin', site: 'nguồn minh hoạ', found_day: d }], digest: { summary: 'BẢN DEMO – dữ liệu minh hoạ, không phải kết quả quét thật. Khi chạy trên máy chủ có khoá Claude/OpenAI, bảng tin được tổng hợp tự động mỗi sáng: dự án BĐS, công trình trọng điểm, khu công nghiệp.', stats: { newProjects: 4, news: 1, newDevelopers: 4, newSignals: 1 } }, updated: [], calendar: [{ d: d, n: 4 }], totals: { projects: 4, developers: 4, signals: 1 } };
  })();

  // ================= Khối dùng chung =================
  function chips(arr, cur, fn) { return '<div class="v40-chips v43-chips">' + arr.map(function (x) { return '<button class="' + (cur === x[0] ? 'on' : '') + '" onclick="' + fn + '(' + Q(x[0]) + ')">' + x[1] + (x[2] ? ' <i>' + x[2] + '</i>' : '') + '</button>'; }).join('') + '</div>'; }
  function stageCls(s) { s = String(s || '').toLowerCase(); return /mở bán|ra mắt/.test(s) ? 'hot' : /khởi công|động thổ/.test(s) ? 'build' : /bàn giao|hoàn thành/.test(s) ? 'done' : /phê duyệt|quy hoạch|công bố/.test(s) ? 'plan' : ''; }
  function sourcesHtml(p) { return (p.sources || []).slice(0, 4).map(function (s) { return link(s.url, s.site || site(s.url), 'v43-src'); }).join(''); }
  function catOf(p) { return CAT[p.category] ? p.category : 'bds'; }
  function heart(t, x, r) {
    var on = !!Number(x.potential), can = r.run && (server ? !!x.id : true);
    return '<button class="v44-heart' + (on ? ' on' : '') + '"' + (can ? ' onclick="event.stopPropagation();v44Heart(' + Q(t) + ',' + x.id + ',' + (on ? 0 : 1) + ')"' : ' disabled') + ' title="' + (on ? 'Tiềm năng' + (x.potential_by ? ' – ' + E(x.potential_by) + ' đánh dấu' : '') + (can ? ' · bấm để bỏ' : '') : can ? 'Đánh dấu Tiềm năng' : 'Chưa đánh dấu') + '">' + (on ? '❤' : '♡') + '</button>';
  }
  function researchBox(t, x, r) {
    var rs = x.research; if (!rs || !(rs.name || (rs.findings || []).length)) return '';
    var f = rs.findings || [], last = f[f.length - 1], mine = G.user && rs.userId === G.user.id;
    return '<div class="v44-research' + (rs.doneAt ? ' done' : '') + '"><div>🔎 ' + (rs.name ? 'Giao <b>' + E(rs.name) + '</b> tìm hiểu' + (rs.target === 'developer' ? ' CĐT' : '') + (rs.due ? ' · hạn ' + fmtD(rs.due) : '') : 'Kết quả tìm hiểu') + (rs.doneAt ? ' · <b>✓ Đã xong</b>' : '') + '</div>' +
      (last ? '<p><b>' + E(last.by) + ':</b> ' + E(last.text) + '</p>' : '<p class="g32-muted">Chưa có kết quả.</p>') +
      '<div class="v44-ract">' + (f.length > 1 ? '<button class="ghost" onclick="v44Findings(' + Q(t) + ',' + x.id + ')">Xem ' + f.length + ' kết quả</button>' : '') + ((mine || r.run) && server ? '<button class="ghost" onclick="v44Finding(' + Q(t) + ',' + x.id + ')">✎ Ghi kết quả tìm hiểu</button>' : '') + '</div></div>';
  }
  function projCard(p, r) {
    var c = CAT[catOf(p)];
    return '<div class="v43-pcard st-' + E(p.status) + (Number(p.potential) ? ' pot' : '') + '"><div class="v43-ptop"><span class="v44-cat c-' + catOf(p) + '">' + c[0] + ' ' + c[1] + '</span>' + (p.stage ? '<span class="v43-stage ' + stageCls(p.stage) + '">' + E(p.stage) + '</span>' : '') + (p.type && String(p.type).toLowerCase() !== c[1].toLowerCase() ? '<span class="v43-type">' + E(p.type) + '</span>' : '') + (p.status && p.status !== 'new' ? '<span class="v43-pst">' + E(PST[p.status] || p.status) + '</span>' : '') + heart('projects', p, r) + '</div>' +
      '<b class="v43-pname">' + E(p.name) + '</b><div class="v43-pdev">🏢 ' + E(p.developer || (catOf(p) === 'bds' ? 'Chưa rõ chủ đầu tư' : 'Chưa rõ chủ đầu tư / Ban QLDA')) + '</div>' +
      (p.contractor ? '<div class="v43-pmeta">🦺 Nhà thầu: ' + E(p.contractor) + '</div>' : '') +
      '<div class="v43-pmeta">' + ([p.district, p.province].filter(Boolean).length ? '📍 ' + E([p.district, p.province].filter(Boolean).join(', ')) : '') + (p.scale ? ' · ' + E(p.scale) : '') + (p.capital ? ' · 💰 ' + E(p.capital) : '') + (p.event_date ? ' · 📅 ' + fmtD(p.event_date) : '') + '</div>' +
      (p.summary ? '<p class="v43-psum">' + E(p.summary) + '</p>' : '') + (p.fit ? '<div class="v43-fit">💡 ' + E(p.fit) + '</div>' : '') +
      researchBox('projects', p, r) +
      '<div class="v43-srcs">' + sourcesHtml(p) + '</div>' +
      ((r.run || r.approve) && server && p.id ? '<div class="v43-pact">' + (r.run ? (p.lead_id ? '<button class="ghost" onclick="v43OpenLead(' + p.lead_id + ')">Lead #' + p.lead_id + ' ↗</button>' : '<button class="btn" onclick="v43ToLead(\'projects\',' + p.id + ')">＋ Tạo Lead chủ đầu tư</button>') : '') + (r.approve ? '<button class="ghost" onclick="v44Assign(\'projects\',' + p.id + ')">👤 Giao tìm hiểu</button>' : '') + (r.run && p.status !== 'following' && !p.lead_id && !Number(p.potential) ? '<button class="ghost" onclick="v43SetStatus(\'projects\',' + p.id + ',\'following\')">☆ Theo dõi</button>' : '') + (r.run ? '<button class="ghost" title="Ẩn khỏi bảng tin" onclick="v43SetStatus(\'projects\',' + p.id + ',\'ignored\')">Bỏ qua</button>' : '') + '</div>' : '') + '</div>';
  }
  function devCard(d, r) {
    return '<div class="v43-pcard pot"><div class="v43-ptop"><span class="v44-cat">🏢 Chủ đầu tư</span>' + heart('developers', d, r) + '</div><b class="v43-pname">' + E(d.name) + '</b>' +
      '<div class="v43-pmeta">' + (d.projects ? d.projects + ' dự án đã ghi nhận' : '') + (d.address ? ' · 📍 ' + E(d.address) : '') + '</div>' + (d.summary ? '<p class="v43-psum">' + E(d.summary) + '</p>' : '') +
      '<div class="v43-contact">' + [d.website ? link(d.website, 'Website') : '', d.fanpage ? link(d.fanpage, 'Fanpage') : '', d.phone ? '<span>☎ ' + E(d.phone) + '</span>' : ''].join('') + '</div>' + researchBox('developers', d, r) +
      ((r.run || r.approve) && server ? '<div class="v43-pact">' + (r.run ? (d.lead_id ? '<button class="ghost" onclick="v43OpenLead(' + d.lead_id + ')">Lead #' + d.lead_id + ' ↗</button>' : '<button class="btn" onclick="v43ToLead(\'developers\',' + d.id + ')">＋ Tạo Lead</button>') : '') + (r.approve ? '<button class="ghost" onclick="v44Assign(\'developers\',' + d.id + ')">👤 Giao tìm hiểu</button>' : '') + '</div>' : '') + '</div>';
  }
  function catChips(list, pot, fn) {
    var cnt = function (k) { return list.filter(function (p) { return catOf(p) === k; }).length; };
    return chips([['', 'Tất cả', list.length], ['bds', '🏠 Bất động sản', cnt('bds')], ['trongdiem', '🏛 Công trình trọng điểm', cnt('trongdiem')], ['kcn', '🏭 Khu công nghiệp', cnt('kcn')], ['pot', '<span class="v44-hc">❤</span> Tiềm năng', pot]], S.cat, fn || 'v44Cat');
  }
  window.v44Cat = function (k) { S.cat = k; render(); };
  window.v44Heart = function (t, id, on) {
    if (!server) { DEMO.projects.forEach(function (p) { if (p.id === id) { p.potential = on; p.potential_by = on ? 'Bạn' : ''; } }); DEMO.potential = DEMO.projects.filter(function (p) { return p.potential; }); render(); return; }
    act('PATCH', '/api/hunter/' + t + '/' + id, { potential: !!on }, on ? '❤ Đã đánh dấu Tiềm năng' : 'Đã bỏ đánh dấu Tiềm năng');
  };
  function findRow(t, id) {
    var b = S.board || {}, pools = t === 'projects' ? [b.projects, b.updated, b.potential, S.projects, S.mine && S.mine.projects] : [b.potentialDevs, S.developers, S.mine && S.mine.developers];
    for (var i = 0; i < pools.length; i++) { var x = (pools[i] || []).find(function (y) { return y.id === id; }); if (x) return x; }
    return null;
  }
  window.v44Assign = function (t, id) {
    var x = findRow(t, id) || {}, rs = x.research || {};
    var due = new Date(Date.now() + 3 * 864e5 + 7 * 3600e3).toISOString().slice(0, 10);
    G.modal('<div class="v41-modal"><div class="between"><h2>👤 Giao tìm hiểu sâu</h2><button class="ghost" onclick="g32Close()">✕</button></div><p class="g32-muted"><b>' + E(x.name || '') + '</b>' + (x.developer ? ' · CĐT ' + E(x.developer) : '') + '<br>Hệ thống tạo việc: Sales / Account → "Việc cần làm"; Marketing → Phòng Marketing › Giao việc. Bản ghi được đánh dấu ❤ Tiềm năng.</p><div class="g32-grid2">' +
      '<label class="g32-label">Giao cho<select class="field" id="v44a_user"><option value="">Đang tải…</option></select></label>' +
      '<label class="g32-label">Hạn<input type="date" class="field" id="v44a_due" value="' + E(rs.due || due) + '"></label>' +
      (t === 'projects' ? '<label class="g32-label full">Tìm hiểu về<select class="field" id="v44a_target"><option value="project">Dự án / công trình này</option><option value="developer"' + (rs.target === 'developer' ? ' selected' : '') + (x.developer ? '' : ' disabled') + '>Chủ đầu tư' + (x.developer ? ' – ' + E(x.developer) : ' (chưa rõ)') + '</option></select></label>' : '') +
      '<label class="g32-label full">Yêu cầu cụ thể<textarea class="field" id="v44a_note" rows="4" placeholder="vd: tìm người phụ trách marketing / Ban QLDA, lịch khánh thành, đơn vị đang làm phim – ảnh, đề xuất gói dịch vụ phù hợp">' + E(rs.note || '') + '</textarea></label></div>' +
      '<div class="g32-actions"><button class="btn" onclick="v44DoAssign(' + Q(t) + ',' + id + ')">Giao việc tìm hiểu</button></div></div>');
    G.api('/api/hunter/assignees').then(function (r) {
      var el = document.getElementById('v44a_user'); if (!el) return;
      var users = (r.ok && r.data.users) || [], grp = function (re, label) { var u = users.filter(function (x) { return re.test(x.role); }); return u.length ? '<optgroup label="' + label + '">' + u.map(function (x) { return '<option value="' + x.id + '"' + (rs.userId === x.id ? ' selected' : '') + '>' + E(x.name) + '</option>'; }).join('') + '</optgroup>' : ''; };
      el.innerHTML = '<option value="">— Chọn nhân viên —</option>' + grp(/^sales/, 'Sales') + grp(/^mkt_/, 'Marketing') + grp(/^account_/, 'Account');
    });
  };
  window.v44DoAssign = function (t, id) {
    var v = function (k) { return (document.getElementById('v44a_' + k) || {}).value || ''; };
    if (!v('user')) { notice('Chọn nhân viên được giao.'); return; }
    act('POST', '/api/hunter/' + t + '/' + id + '/assign', { userId: Number(v('user')), due: v('due'), target: v('target') || 'project', note: v('note') }).then(function (d) { G.closeModal(); notice('Đã giao ' + d.assignee + ' – việc mới nằm trong ' + (d.task.key === 'mktTasks' ? 'Phòng Marketing › Giao việc' : 'Việc cần làm')); setTimeout(function () { if (window.GokuSync && GokuSync.pull) GokuSync.pull(); }, 300); });
  };
  window.v44Finding = function (t, id) {
    var x = findRow(t, id) || {}, rs = x.research || {}, mine = G.user && rs.userId === G.user.id;
    G.modal('<div class="v41-modal"><div class="between"><h2>✎ Kết quả tìm hiểu</h2><button class="ghost" onclick="g32Close()">✕</button></div><p class="g32-muted"><b>' + E(x.name || '') + '</b>' + (rs.note ? '<br>Yêu cầu: ' + E(rs.note) : '') + '</p>' + findingsList(rs) +
      '<label class="g32-label">Thông tin mới tìm được<textarea class="field" id="v44f_text" rows="5" placeholder="Người liên hệ, kế hoạch truyền thông, đơn vị đang cung cấp, nhu cầu, bước tiếp theo…"></textarea></label>' +
      (mine ? '<label class="v44-done"><input type="checkbox" id="v44f_done"> Đã tìm hiểu xong (báo cho người giao)</label>' : '') +
      '<div class="g32-actions"><button class="btn" onclick="v44SaveFinding(' + Q(t) + ',' + id + ')">Lưu kết quả</button></div></div>');
  };
  window.v44SaveFinding = function (t, id) {
    var text = (document.getElementById('v44f_text') || {}).value || '', done = !!(document.getElementById('v44f_done') || {}).checked;
    if (!text.trim()) { notice('Nhập nội dung tìm hiểu.'); return; }
    act('PATCH', '/api/hunter/' + t + '/' + id, { finding: text, done: done }, 'Đã lưu kết quả tìm hiểu').then(function () { G.closeModal(); });
  };
  function findingsList(rs) { var f = (rs && rs.findings) || []; return f.length ? '<div class="v44-flist">' + f.slice().reverse().map(function (x) { return '<div><small>' + E(x.by) + ' · ' + ago(x.at) + '</small><p>' + E(x.text) + '</p></div>'; }).join('') + '</div>' : ''; }
  window.v44Findings = function (t, id) { var x = findRow(t, id) || {}; G.modal('<div class="v41-modal"><div class="between"><h2>Kết quả tìm hiểu</h2><button class="ghost" onclick="g32Close()">✕</button></div><p><b>' + E(x.name || '') + '</b></p>' + (findingsList(x.research) || '<p class="g32-muted">Chưa có kết quả.</p>') + '</div>'); };

  // ================= Bảng tin dự án =================
  function boardHtml(full) {
    var r = rights(), b = server ? S.board : DEMO;
    if (server) { loadMeta(); loadBoard(); }
    if (server && !b) return '<div class="v41-card">' + (S.err.board ? '<p class="g32-err">' + E(S.err.board) + '</p>' : 'Đang tải bảng tin…') + '</div>';
    var pot = S.cat === 'pot', base = pot ? (b.potential || []) : b.projects, ql = S.q.toLowerCase();
    var match = function (p) { return (!S.prov || String(p.province || '').indexOf(S.prov) >= 0) && (!S.type || String(p.type || '').indexOf(S.type) >= 0) && (!S.q || [p.name, p.developer, p.contractor, p.summary, p.province].join(' ').toLowerCase().indexOf(ql) >= 0); };
    var projects = base.filter(function (p) { return match(p) && (pot || !S.cat || catOf(p) === S.cat); });
    var potDevs = pot ? (b.potentialDevs || []).filter(function (d) { return !S.q || [d.name, d.summary, d.address].join(' ').toLowerCase().indexOf(ql) >= 0; }) : [];
    var provs = {}, types = {}; base.forEach(function (p) { if (p.province) provs[p.province] = (provs[p.province] || 0) + 1; if (p.type) types[p.type] = (types[p.type] || 0) + 1; });
    var st = (b.digest && b.digest.stats) || {}, today = vnDay();
    var cal = {}; (b.calendar || []).forEach(function (c) { cal[c.d] = c.n; });
    var days = []; for (var i = 13; i >= 0; i--) { var dd = new Date(Date.parse(today) - i * 864e5).toISOString().slice(0, 10); days.push(dd); }
    var sched = S.meta && S.meta.schedule, potN = (b.potential || []).length + (b.potentialDevs || []).length;
    var h = '<div class="v43-board">' +
      '<div class="v43-bhead"><div><span class="eyebrow">BẢNG TIN THỊ TRƯỜNG · BĐS · CÔNG TRÌNH TRỌNG ĐIỂM · KHU CÔNG NGHIỆP</span><h2>' + (pot ? '❤ Tiềm năng – dự án & chủ đầu tư đã đánh dấu' : (S.days > 1 ? 'Dự án mới ' + S.days + ' ngày qua' : 'Dự án mới ngày ' + fmtD(S.day))) + '</h2>' +
      '<p class="g32-muted">' + (server ? (sched ? (sched.enabled ? 'Tự động quét lúc ' + E(sched.time) + ' hằng ngày' : 'Đang tắt quét tự động') + (sched.lastDaily ? ' · lần gần nhất ' + fmtD(sched.lastDaily) : '') : '') + (b.lastRun ? ' · cập nhật ' + ago(b.lastRun.at) : '') : '<b>Bản demo:</b> dữ liệu minh hoạ.') + '</p></div>' +
      (pot ? '<div class="v43-bnav">' + (server ? '<a class="ghost v43-btnlink" href="/api/hunter/export/projects?potential=1">⬇ Xuất CSV tiềm năng</a>' : '') + '</div>' :
      '<div class="v43-bnav"><button class="ghost" onclick="v43Day(-1)">‹</button><input type="date" class="field" value="' + S.day + '" max="' + today + '" onchange="v43SetDay(this.value)"><button class="ghost" onclick="v43Day(1)"' + (S.day >= today ? ' disabled' : '') + '>›</button>' +
      '<select class="field" onchange="v43Set(\'days\',+this.value)">' + [[1, 'Trong ngày'], [7, '7 ngày'], [30, '30 ngày']].map(function (o) { return '<option value="' + o[0] + '"' + (S.days === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      (server ? '<a class="ghost v43-btnlink" href="/api/hunter/export/projects' + (S.cat ? '?category=' + S.cat : '') + '">⬇ Xuất CSV</a>' : '') + '</div>') + '</div>' +
      (pot ? '' : '<div class="v43-strip">' + days.map(function (dd) { var n = cal[dd] || 0; return '<button class="' + (dd === S.day && S.days === 1 ? 'on' : '') + (n ? '' : ' zero') + '" onclick="v43SetDay(' + Q(dd) + ')"><small>' + ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][new Date(dd + 'T00:00:00').getDay()] + '</small><b>' + dd.slice(8) + '</b><i>' + (n || '·') + '</i></button>'; }).join('') + '</div>' +
      '<div class="v43-digest"><div class="v43-dtext"><b>📰 Tóm tắt</b><p>' + E((b.digest && b.digest.summary) || (b.projects.length ? 'Chưa có bản tóm tắt cho ngày này.' : 'Chưa ghi nhận dự án mới trong khoảng thời gian này.')) + '</p>' + (r.approve && server ? '<button class="ghost" onclick="v43Digest()">↻ Tạo lại tóm tắt</button>' : '') + '</div>' +
      '<div class="v43-dstats"><div><b>' + b.projects.length + '</b><span>Dự án / công trình mới</span></div><div><b>' + (st.newDevelopers || 0) + '</b><span>Chủ đầu tư mới</span></div><div><b>' + b.news.length + '</b><span>Tin báo</span></div><div><b>' + potN + '</b><span>❤ Tiềm năng</span></div></div></div>') +
      catChips(b.projects, potN) +
      '<div class="v43-filters"><input class="field" placeholder="Tìm dự án, chủ đầu tư, nhà thầu…" value="' + E(S.q) + '" onchange="v43Set(\'q\',this.value)"><select class="field" onchange="v43Set(\'prov\',this.value)"><option value="">Mọi tỉnh/thành</option>' + Object.keys(provs).sort().map(function (k) { return '<option' + (S.prov === k ? ' selected' : '') + '>' + E(k) + '</option>'; }).join('') + '</select><select class="field" onchange="v43Set(\'type\',this.value)"><option value="">Mọi loại hình</option>' + Object.keys(types).sort().map(function (k) { return '<option' + (S.type === k ? ' selected' : '') + '>' + E(k) + '</option>'; }).join('') + '</select>' + (r.run && server ? '<button class="btn" onclick="v43Sub(\'run\')">⚡ Quét ngay</button>' : '') + '</div>' +
      (pot ? '<p class="g32-muted">Mọi mục đã bấm ❤, không phụ thuộc ngày. ' + (r.approve ? 'Bấm "👤 Giao tìm hiểu" để giao Sales hoặc MKT tìm hiểu sâu chủ đầu tư / dự án.' : '') + '</p>' : '') +
      (potDevs.length ? '<h4 class="v41-h4">🏢 Chủ đầu tư tiềm năng (' + potDevs.length + ')</h4><div class="v43-grid">' + potDevs.map(function (d) { return devCard(d, r); }).join('') + '</div><h4 class="v41-h4">Dự án / công trình tiềm năng (' + projects.length + ')</h4>' : '') +
      (projects.length ? '<div class="v43-grid">' + projects.map(function (p) { return projCard(p, r); }).join('') + '</div>' :
        pot ? (potDevs.length ? '' : '<div class="v41-card v43-empty"><b>Chưa có mục nào được đánh dấu ❤ Tiềm năng</b><p class="g32-muted">Bấm ♡ ở góc thẻ dự án (hoặc ở danh sách chủ đầu tư) để đánh dấu.</p></div>') :
        '<div class="v41-card v43-empty"><b>Chưa có ' + (S.cat ? E(CAT[S.cat][1].toLowerCase()) + ' mới' : 'dự án mới') + '</b><p class="g32-muted">' + (server ? 'Bảng tin được tổng hợp tự động mỗi sáng. ' + (r.run ? 'Bấm "Quét ngay" để quét thủ công.' : '') : '') + '</p></div>') +
      (!pot && (b.updated || []).length ? '<h4 class="v41-h4">Đã có, vừa xuất hiện thêm tin</h4><div class="v43-grid small">' + b.updated.filter(function (p) { return !S.cat || catOf(p) === S.cat; }).slice(0, 12).map(function (p) { return projCard(p, r); }).join('') + '</div>' : '') +
      (!pot && b.news.length ? '<h4 class="v41-h4">Tin báo điện tử liên quan (' + b.news.length + ')</h4><div class="v41-card v43-news">' + b.news.slice(0, 60).map(function (n) { return '<div class="v43-nrow"><span class="v43-site">' + E(n.site || site(n.url)) + '</span><a href="' + E(n.url) + '" target="_blank" rel="noopener noreferrer">' + E(n.title) + '</a><small>' + (n.published ? new Date(n.published).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : fmtD(n.found_day)) + '</small></div>'; }).join('') + '</div>' : '') +
      '</div>';
    return h;
  }
  window.v43Set = function (k, v) { S[k] = v; render(); };
  window.v43SetDay = function (d) { if (!d) return; S.day = d; S.days = 1; render(); };
  window.v43Day = function (n) { var d = new Date(Date.parse(S.day) + n * 864e5).toISOString().slice(0, 10); if (d > vnDay()) return; S.day = d; render(); };
  window.v43Digest = function () { act('POST', '/api/hunter/digest', { day: S.day }, 'Đã tạo lại bản tóm tắt'); };
  window.v43SetStatus = function (t, id, st) { act('PATCH', '/api/hunter/' + t + '/' + id, { status: st }, st === 'ignored' ? 'Đã ẩn khỏi bảng tin' : 'Đã cập nhật'); };
  window.v43ToLead = function (t, id) { G.ask('Tạo Lead Marketing cho ' + (t === 'projects' ? 'chủ đầu tư của dự án này' : 'chủ đầu tư này') + '? Lead sẽ ghi nguồn, website/fanpage và link bài báo.', { ok: 'Tạo Lead' }).then(function (y) { if (!y) return; act('POST', '/api/hunter/' + t + '/' + id + '/lead', {}).then(function (d) { notice(d.existed ? 'Đã có Lead #' + d.leadId : 'Đã tạo Lead #' + d.leadId + ' – đang đồng bộ…'); setTimeout(function () { if (window.GokuSync) GokuSync.pull && GokuSync.pull(); }, 300); }); }); };
  window.v43OpenLead = function (id) { var go = function () { var l = (state.leads || []).find(function (x) { return Number(x.id) === Number(id); }); if (l) { page = 'leads'; drawer = { type: 'lead', id: l.id }; render(); } else notice('Lead #' + id + ' chưa đồng bộ hoặc ngoài phạm vi của anh/chị.'); }; if (window.GokuSync && GokuSync.pull) Promise.resolve(GokuSync.pull()).then(go); else go(); };

  // ================= Dự án & chủ đầu tư =================
  function listHtml() {
    var r = rights();
    if (!server) return '<div class="v41-card">Danh sách tổng hợp chỉ có khi chạy trên máy chủ. ' + DEMO.projects.length + ' dự án minh hoạ ở thẻ Bảng tin.</div>';
    var isP = S.list === 'projects', key = isP ? 'projects' : 'developers';
    if (!S[key]) get(key, '/api/hunter/' + key + '?limit=500', function (d) { return d.items; });
    var all = S[key] || [], potOnly = S.cat === 'pot';
    var rows = all.filter(function (x) { return (!S.q || JSON.stringify(x).toLowerCase().indexOf(S.q.toLowerCase()) >= 0) && (potOnly ? Number(x.potential) : (!isP || !S.cat || catOf(x) === S.cat)); });
    var h = '<div class="v41-card"><div class="between"><div><h3>' + (isP ? 'Dự án BĐS, công trình trọng điểm & khu công nghiệp' : 'Chủ đầu tư đã tổng hợp') + '</h3><p class="g32-muted">Gộp tự động khi trùng tên; mỗi dòng giữ đủ link nguồn (báo điện tử, fanpage, website chủ đầu tư).</p></div><div class="g32-actions"><a class="ghost v43-btnlink" href="/api/hunter/export/' + key + (isP && S.cat ? (S.cat === 'pot' ? '?potential=1' : '?category=' + S.cat) : '') + '">⬇ Xuất CSV</a></div></div>' +
      chips([['projects', '🏗 Dự án / công trình', ''], ['developers', '🏢 Chủ đầu tư', '']], S.list, 'v43List') +
      (isP ? catChips(all, all.filter(function (x) { return Number(x.potential); }).length) : chips([['', 'Tất cả', all.length], ['pot', '<span class="v44-hc">❤</span> Tiềm năng', all.filter(function (x) { return Number(x.potential); }).length]], S.cat === 'pot' ? 'pot' : '', 'v44Cat')) +
      '<div class="v43-filters"><input class="field" placeholder="Tìm…" value="' + E(S.q) + '" onchange="v43Set(\'q\',this.value)"></div>';
    if (!S[key]) return h + '<p class="g32-muted">Đang tải…</p></div>';
    if (isP) h += '<div class="g32-tablewrap"><table class="g32-table v41-tbl"><thead><tr><th></th><th>Dự án / công trình</th><th>Chủ đầu tư · nhà thầu</th><th>Khu vực</th><th>Loại hình · giai đoạn</th><th>Phát hiện</th><th>Nguồn</th><th>Trạng thái</th><th></th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (p) { return '<tr><td>' + heart('projects', p, r) + '</td><td><span class="v44-cat c-' + catOf(p) + '">' + CAT[catOf(p)][0] + ' ' + CAT[catOf(p)][1] + '</span> <b>' + E(p.name) + '</b>' + (p.summary ? '<div class="g32-muted v43-clip">' + E(p.summary) + '</div>' : '') + (p.research && p.research.name ? '<div class="g32-muted">🔎 ' + E(p.research.name) + ((p.research.findings || []).length ? ' · ' + p.research.findings.length + ' kết quả' : '') + '</div>' : '') + '</td><td>' + E(p.developer || '—') + (p.contractor ? '<div class="g32-muted">🦺 ' + E(p.contractor) + '</div>' : '') + (p.capital ? '<div class="g32-muted">💰 ' + E(p.capital) + '</div>' : '') + '</td><td>' + E([p.district, p.province].filter(Boolean).join(', ') || '—') + '</td><td>' + E(p.type || '') + (p.stage ? '<div><span class="v43-stage ' + stageCls(p.stage) + '">' + E(p.stage) + '</span></div>' : '') + '</td><td>' + fmtD(p.first_seen) + (p.last_seen !== p.first_seen ? '<div class="g32-muted">cập nhật ' + fmtD(p.last_seen) + '</div>' : '') + '</td><td class="v43-srccell">' + sourcesHtml(p) + '</td><td>' + E(PST[p.status] || p.status) + (p.owner ? '<div class="g32-muted">' + E(p.owner) + '</div>' : '') + '</td><td class="v44-tact">' + (r.approve ? '<button class="ghost" title="Giao tìm hiểu" onclick="v44Assign(\'projects\',' + p.id + ')">👤</button>' : '') + (r.run ? (p.lead_id ? '<button class="ghost" onclick="v43OpenLead(' + p.lead_id + ')">Lead #' + p.lead_id + '</button>' : '<button class="ghost" onclick="v43ToLead(\'projects\',' + p.id + ')">＋ Lead</button>') : '') + '</td></tr>'; }).join('') : '<tr><td colspan="9" class="g32-muted">Chưa có dữ liệu' + (S.cat ? ' trong nhóm này' : ' – vào "Quét ngay"') + '.</td></tr>') + '</tbody></table></div>';
    else h += '<div class="g32-tablewrap"><table class="g32-table v41-tbl"><thead><tr><th></th><th>Chủ đầu tư</th><th>Dự án</th><th>Liên hệ công khai</th><th>Địa chỉ</th><th>Nguồn</th><th>Cập nhật</th><th></th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (d) { return '<tr><td>' + heart('developers', d, r) + '</td><td><b>' + E(d.name) + '</b>' + (d.summary ? '<div class="g32-muted v43-clip">' + E(d.summary) + '</div>' : '') + '</td><td><b>' + (d.projects || 0) + '</b>' + (d.project_names ? '<div class="g32-muted v43-clip">' + E(d.project_names) + '</div>' : '') + '</td><td>' + [d.website ? link(d.website, 'Website') : '', d.fanpage ? link(d.fanpage, 'Fanpage') : '', d.phone ? '<div>☎ ' + E(d.phone) + '</div>' : '', d.email ? '<div>✉ ' + E(d.email) + '</div>' : ''].join(' ') + '</td><td class="v43-clip">' + E(d.address || '—') + '</td><td class="v43-srccell">' + sourcesHtml(d) + '</td><td>' + fmtD(d.last_seen) + '</td><td class="v44-tact">' + (r.approve ? '<button class="ghost" title="Giao tìm hiểu" onclick="v44Assign(\'developers\',' + d.id + ')">👤</button>' : '') + (d.research && d.research.name ? '<button class="ghost" title="Kết quả tìm hiểu" onclick="v44Finding(\'developers\',' + d.id + ')">🔎 ' + ((d.research.findings || []).length) + '</button>' : '') + (r.run ? (d.lead_id ? '<button class="ghost" onclick="v43OpenLead(' + d.lead_id + ')">Lead #' + d.lead_id + '</button>' : '<button class="ghost" onclick="v43ToLead(\'developers\',' + d.id + ')">＋ Lead</button>') : '') + '</td></tr>'; }).join('') : '<tr><td colspan="8" class="g32-muted">Chưa có dữ liệu – vào "Quét ngay" → Chủ đầu tư.</td></tr>') + '</tbody></table></div>';
    return h + '</div>';
  }
  window.v43List = function (k) { S.list = k; if (k === 'developers' && S.cat !== 'pot') S.cat = ''; render(); };

  // ================= Nhu cầu khách hàng =================
  function sigHtml() {
    var r = rights();
    if (!r.view) return '<div class="v41-card">Tài khoản chưa được cấp quyền xem nhu cầu khách hàng.</div>';
    if (!server) return '<div class="v41-card"><h3>Nhu cầu khách hàng</h3><p class="g32-muted">Bản demo không quét được Internet. Trên máy chủ, Claude / OpenAI tìm bài đăng công khai (Facebook, diễn đàn, MXH…) của người đang cần thuê chụp ảnh, quay phim, flycam, Tour 360, 3D; mỗi kết quả có <b>link bài đăng</b> và <b>link trang cá nhân người đăng</b> khi không có số điện thoại.</p></div>';
    if (!S.signals) get('signals', '/api/hunter/signals', function (d) { return d.items; });
    var all = S.signals || [], cnt = function (k) { return all.filter(function (s) { return s.status === k; }).length; };
    var rows = all.filter(function (s) { return (!S.sigStatus || s.status === S.sigStatus) && (!S.sigKind || s.kind === S.sigKind) && (!S.q || [s.title, s.need, s.poster_name, s.company, s.location].join(' ').toLowerCase().indexOf(S.q.toLowerCase()) >= 0); });
    var h = '<div class="v41-card"><div class="between"><div><h3>Nhu cầu khách hàng từ MXH & báo điện tử</h3><p class="g32-muted">Chỉ từ bài đăng công khai. Không có số điện thoại thì liên hệ qua <b>trang cá nhân / bài đăng</b> của người đăng (nhắn tin thủ công, không gửi hàng loạt). Duyệt xong mới chuyển Lead.</p></div><div class="g32-actions">' + (r.run ? '<button class="ghost" onclick="v43Manual()">＋ Nhập thủ công</button><button class="btn" onclick="v43Sub(\'run\');v43Pre(\'demand\')">⚡ Quét nhu cầu</button>' : '') + '<a class="ghost v43-btnlink" href="/api/hunter/export/signals">⬇ CSV</a></div></div>' +
      chips([['', 'Tất cả', all.length], ['new', 'Chưa xác minh', cnt('new')], ['review', 'Chờ duyệt', cnt('review')], ['approved', 'Đã duyệt', cnt('approved')], ['converted', 'Đã chuyển Lead', cnt('converted')], ['rejected', 'Loại bỏ', cnt('rejected')]], S.sigStatus, 'v43SigStatus') +
      '<div class="v43-filters"><input class="field" placeholder="Tìm nhu cầu, người đăng, khu vực…" value="' + E(S.q) + '" onchange="v43Set(\'q\',this.value)"><select class="field" onchange="v43Set(\'sigKind\',this.value)"><option value="">Mọi loại</option><option value="direct"' + (S.sigKind === 'direct' ? ' selected' : '') + '>🎯 Đang tìm nhà cung cấp</option><option value="predict"' + (S.sigKind === 'predict' ? ' selected' : '') + '>◈ Dự báo sắp cần</option></select></div>';
    if (!S.signals) return h + '<p class="g32-muted">Đang tải…</p></div>';
    h += rows.length ? rows.map(function (s) { return sigRow(s, r); }).join('') : '<p class="g32-muted v43-empty">Chưa có nhu cầu phù hợp. Bấm "Quét nhu cầu" để Claude/OpenAI tìm bài đăng mới.</p>';
    return h + '</div>';
  }
  function sigRow(s, r) {
    var st = SIG[s.status] || [s.status, 'gray'], mine = G.user && s.owner_id === G.user.id;
    var f = s.factors || [], fl = ['Nhu cầu', 'Phù hợp DV', 'Thời điểm', 'Danh tính', 'Liên hệ'];
    return '<div class="v43-sig"><div class="v43-score ' + (s.score >= 80 ? 'hi' : s.score >= 60 ? 'mid' : 'lo') + '" title="' + f.map(function (x, i) { return fl[i] + ': ' + x; }).join(' · ') + '"><b>' + s.score + '</b><small>điểm</small></div>' +
      '<div class="v43-sbody"><div class="v43-stags"><span class="v43-kind ' + E(s.kind) + '">' + (s.kind === 'direct' ? '🎯 Đang tìm nhà cung cấp' : '◈ Dự báo sắp cần') + '</span><span class="v41-st st-' + st[1] + '">' + st[0] + '</span>' + (s.platform ? '<span class="v43-plat">' + E(s.platform) + '</span>' : '') + (s.service ? '<span class="v41-brand">' + E(s.service) + '</span>' : '') + (s.provider ? '<small class="g32-muted">qua ' + E(s.provider) + '</small>' : '') + (s.source_name ? '<span class="v45-from" title="' + E(s.source_url || '') + '">📌 ' + E(s.source_name) + '</span>' : '') + '</div>' +
      '<b>' + E(s.title) + '</b>' + (s.need && s.need !== s.title ? '<p>' + E(s.need) + '</p>' : '') + (s.quote ? '<blockquote>“' + E(s.quote) + '”</blockquote>' : '') +
      '<div class="v43-contact">' + (s.poster_name || s.company ? '<span>👤 <b>' + E(s.poster_name || s.company) + '</b>' + (s.company && s.poster_name ? ' · ' + E(s.company) : '') + '</span>' : '') +
      (s.phone ? '<span>☎ <a href="tel:' + E(s.phone) + '">' + E(s.phone) + '</a></span>' : '') + (s.email ? '<span>✉ ' + E(s.email) + '</span>' : '') +
      (s.poster_url ? link(s.poster_url, s.phone ? 'Trang cá nhân' : 'Trang cá nhân người đăng', 'v43-profile') : '') + (s.post_url ? link(s.post_url, 'Bài đăng gốc', 'v43-link') : '') +
      (s.location ? '<span>📍 ' + E(s.location) + '</span>' : '') + (s.posted_at ? '<span>🗓 ' + fmtD(s.posted_at) + '</span>' : '') + '</div>' +
      (s.contact_channel || s.note ? '<div class="g32-muted">' + (s.contact_channel ? 'Kênh tiếp cận: ' + E(s.contact_channel) + ' · ' : '') + E(s.note || '') + '</div>' : '') +
      '<div class="v43-sact">' + (s.owner ? '<small class="g32-muted">Phụ trách: ' + E(s.owner) + '</small>' : (r.run ? '<button class="ghost" onclick="v43Sig(' + s.id + ',{claim:true},\'Đã nhận nhu cầu\')">✋ Nhận xử lý</button>' : '')) +
      (r.run && s.status === 'new' && (mine || !s.owner || r.approve) ? '<button class="ghost" onclick="v43Review(' + s.id + ')">Gửi duyệt</button>' : '') +
      (r.approve && ['new', 'review'].indexOf(s.status) >= 0 ? '<button class="btn" onclick="v43Sig(' + s.id + ',{status:\'approved\'},\'Đã duyệt\')">✓ Duyệt</button><button class="ghost" onclick="v43Sig(' + s.id + ',{status:\'rejected\'},\'Đã loại\')">Loại</button>' : '') +
      (r.approve && ['approved', 'review'].indexOf(s.status) >= 0 ? '<button class="btn" onclick="v43SigLead(' + s.id + ')">→ Chuyển Lead</button>' : '') +
      (s.lead_id ? '<button class="ghost" onclick="v43OpenLead(' + s.lead_id + ')">Lead #' + s.lead_id + ' ↗</button>' : '') +
      (r.approve ? '<button class="ghost g32-x" title="Xoá (dữ liệu cá nhân)" onclick="v43SigDel(' + s.id + ')">🗑</button>' : '') + '</div></div></div>';
  }
  window.v43SigStatus = function (k) { S.sigStatus = k; render(); };
  window.v43Sig = function (id, body, msg) { act('PATCH', '/api/hunter/signals/' + id, body, msg); };
  window.v43Review = function (id) {
    var s = (S.signals || []).find(function (x) { return x.id === id; }) || {};
    G.ask('Kênh tiếp cận (vd: nhắn Facebook cá nhân, hotline trong bài, email…). Ghi chú thêm nếu cần:', { title: 'Gửi duyệt nhu cầu', input: s.contact_channel || (s.phone ? 'Gọi ' + s.phone : s.poster_url ? 'Nhắn tin trang cá nhân người đăng' : ''), ok: 'Gửi duyệt' }).then(function (v) { if (!v) return; act('PATCH', '/api/hunter/signals/' + id, { status: 'review', contact_channel: v }, 'Đã gửi duyệt'); });
  };
  window.v43SigLead = function (id) { act('POST', '/api/hunter/signals/' + id + '/lead', {}).then(function (d) { notice(d.existed ? 'Đã có Lead #' + d.leadId : 'Đã tạo Lead #' + d.leadId); }); };
  window.v43SigDel = function (id) { G.ask('Xoá nhu cầu này (kể cả tên, link trang cá nhân, số điện thoại đã lưu)?', { ok: 'Xoá', danger: true }).then(function (y) { if (y) act('DELETE', '/api/hunter/signals/' + id, null, 'Đã xoá'); }); };
  window.v43Manual = function () {
    G.modal('<div class="v41-modal"><div class="between"><h2>Nhập nhu cầu thủ công</h2><button class="ghost" onclick="g32Close()">✕</button></div><p class="g32-muted">Dùng khi nhân viên tự thấy bài đăng / khách hỏi qua kênh khác.</p><div class="g32-grid2">' +
      '<label class="g32-label full">Nhu cầu<input class="field" id="v43m_title" placeholder="vd: Cần quay flycam tiến độ dự án nhà phố"></label>' +
      '<label class="g32-label">Người / đơn vị đăng<input class="field" id="v43m_poster"></label><label class="g32-label">Công ty<input class="field" id="v43m_company"></label>' +
      '<label class="g32-label">Link trang cá nhân / trang<input class="field" id="v43m_profile" placeholder="https://facebook.com/…"></label><label class="g32-label">Link bài đăng<input class="field" id="v43m_post" placeholder="https://…"></label>' +
      '<label class="g32-label">Điện thoại (nếu công khai)<input class="field" id="v43m_phone"></label><label class="g32-label">Khu vực<input class="field" id="v43m_loc"></label>' +
      '<label class="g32-label full">Chi tiết<textarea class="field" id="v43m_need" rows="3"></textarea></label></div><div class="g32-actions"><button class="btn" onclick="v43SaveManual()">Lưu</button></div></div>');
  };
  window.v43SaveManual = function () {
    var v = function (k) { return (document.getElementById('v43m_' + k) || {}).value || ''; };
    act('POST', '/api/hunter/signals', { title: v('title'), posterName: v('poster'), company: v('company'), posterProfileUrl: v('profile'), postUrl: v('post'), phone: v('phone'), location: v('loc'), need: v('need'), kind: 'direct' }, 'Đã thêm nhu cầu').then(function () { G.closeModal(); });
  };

  // ================= V4.5 · Nguồn quét (danh sách nhóm / fanpage / diễn đàn / website) =================
  var PLAT = { fb_group: ['👥', 'Nhóm Facebook'], fb_page: ['📘', 'Fanpage Facebook'], tiktok: ['🎵', 'TikTok'], youtube: ['▶', 'YouTube'], linkedin: ['💼', 'LinkedIn'], zalo: ['💬', 'Zalo'], instagram: ['📷', 'Instagram'], forum: ['🗨', 'Diễn đàn'], rss: ['📰', 'RSS'], web: ['🌐', 'Website / trang tin'] };
  var PURP = { demand: '🎯 Nhu cầu khách', projects: '🏗 Dự án / CĐT', both: 'Cả hai' };
  var SRC_SEARCH = { fb_group: 1, fb_page: 1, tiktok: 1, linkedin: 1, zalo: 1, instagram: 1, youtube: 1 };
  var SV = { plat: '', q: '', sel: {}, imp: null, pick: {}, pq: '' };
  function loadSources() { if (!S.srcs) get('srcs', '/api/hunter/sources', function (d) { return d.items; }); }
  function platOf(s) { return PLAT[s.platform] || PLAT.web; }
  function srcMode(s) { return SRC_SEARCH[s.platform] ? '<span class="v45-mode s" title="Nền tảng cần đăng nhập: AI tìm qua chỉ mục công khai, chỉ trong đường dẫn của nguồn">AI tìm trong nguồn</span>' : '<span class="v45-mode f" title="Máy chủ tải trực tiếp trang công khai, AI đọc nội dung – rẻ, không tốn lượt tìm web">Tải trực tiếp</span>'; }
  function srcFilter(list, plat, q) { q = (q || '').toLowerCase(); return list.filter(function (s) { return (!plat || (plat === 'fb' ? /^fb_/.test(s.platform) : plat === 'daily' ? s.daily : s.platform === plat)) && (!q || [s.name, s.url, s.region, s.note].join(' ').toLowerCase().indexOf(q) >= 0); }); }
  function srcHtml() {
    var r = rights();
    if (!r.view) return '<div class="v41-card">Tài khoản chưa được cấp quyền xem nguồn quét.</div>';
    if (!server) return '<div class="v41-card"><h3>📌 Nguồn quét</h3><p class="g32-muted">Trên máy chủ, anh/chị dán danh sách link nhóm Facebook, fanpage, diễn đàn, website… (mỗi dòng 1 link). Khi quét, AI chỉ tìm trong đúng các nguồn này thay vì quét cả nền tảng: trang công khai được tải trực tiếp (rẻ), Facebook / TikTok… được tìm qua chỉ mục công khai giới hạn đúng đường dẫn nhóm / trang.</p></div>';
    loadSources();
    var all = S.srcs || [], rows = srcFilter(all, SV.plat, SV.q), cnt = function (k) { return srcFilter(all, k, '').length; };
    var selN = Object.keys(SV.sel).filter(function (k) { return SV.sel[k]; }).length;
    var h = '';
    if (r.run) h += '<div class="v41-card v45-import"><div class="between"><div><h3>＋ Thêm nguồn</h3><p class="g32-muted">Dán danh sách, mỗi dòng 1 nguồn: <code>link | tên | mục đích | khu vực</code> (chỉ cần link). Hoặc chọn tệp .txt / .csv (cột: Link, Tên, Mục đích, Khu vực – đúng mẫu tệp "Xuất CSV"). Link trùng sẽ được gộp.</p></div></div>' +
      '<textarea class="field" id="v45i_text" rows="5" placeholder="https://www.facebook.com/groups/bdsmiennam | Hội BĐS Miền Nam | nhu cầu | TP.HCM&#10;https://www.facebook.com/groups/123456789 | Nhóm môi giới Hà Nội&#10;https://diendan.example.vn/f/can-thue-dich-vu | Diễn đàn – cần thuê | cả hai&#10;https://chudautu.example.vn/tin-tuc | Tin chủ đầu tư | dự án">' + E(SV.imp || '') + '</textarea>' +
      '<div class="v45-irow"><label class="ghost v45-file">📄 Chọn tệp .txt / .csv<input type="file" accept=".txt,.csv,text/plain,text/csv" onchange="v45File(this)" hidden></label>' +
      '<label class="g32-label">Mục đích mặc định<select class="field" id="v45i_purpose"><option value="both">Cả hai</option><option value="demand">Nhu cầu khách hàng</option><option value="projects">Dự án / chủ đầu tư</option></select></label>' +
      '<label class="g32-label">Nhóm dự án<select class="field" id="v45i_cat"><option value="">Tự nhận diện</option>' + Object.keys(CAT).map(function (k) { return '<option value="' + k + '">' + CAT[k][0] + ' ' + CAT[k][1] + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Khu vực mặc định<input class="field" id="v45i_region" placeholder="vd: TP.HCM"></label>' +
      '<label class="v45-chk"><input type="checkbox" id="v45i_daily"> Quét mỗi sáng</label><button class="btn" onclick="v45Import()">Thêm vào danh sách</button></div>' +
      (SV.res ? '<div class="v45-res">✓ Thêm mới <b>' + SV.res.added + '</b> · cập nhật <b>' + SV.res.updated + '</b>' + (SV.res.skipped.length ? ' · bỏ qua <b>' + SV.res.skipped.length + '</b>: ' + SV.res.skipped.slice(0, 5).map(function (x) { return '<code>' + E(x.line) + '</code> (' + E(x.reason) + ')'; }).join(', ') : '') + '</div>' : '') + '</div>';
    h += '<div class="v41-card"><div class="between"><div><h3>📌 Danh sách nguồn quét (' + all.length + ')</h3><p class="g32-muted"><b>Tải trực tiếp</b>: website, diễn đàn, trang tin công khai – máy chủ đọc trang, AI trích kết quả (≈ $0,01 / nguồn). <b>AI tìm trong nguồn</b>: Facebook, TikTok… cần đăng nhập nên AI tìm qua chỉ mục công khai, chỉ giữ bài nằm đúng trong nhóm / trang đó; nhóm kín sẽ không có kết quả.</p></div><div class="g32-actions"><a class="ghost v43-btnlink" href="/api/hunter/export/sources">⬇ Xuất CSV</a></div></div>' +
      chips([['', 'Tất cả', all.length], ['fb', '📘 Facebook', cnt('fb')], ['forum', '🗨 Diễn đàn', cnt('forum')], ['web', '🌐 Website', cnt('web')], ['tiktok', '🎵 TikTok', cnt('tiktok')], ['daily', '🗓 Quét mỗi sáng', cnt('daily')]].filter(function (x) { return !x[0] || x[2] || SV.plat === x[0]; }), SV.plat, 'v45Plat') +
      '<div class="v43-filters"><input class="field" placeholder="Tìm nguồn…" value="' + E(SV.q) + '" onchange="v45Set(\'q\',this.value)">' + (r.run && selN ? '<button class="btn" onclick="v45ScanSel()">⚡ Quét ' + selN + ' nguồn đã chọn</button><button class="ghost" onclick="v45Bulk({daily:true})">🗓 Bật quét mỗi sáng</button><button class="ghost" onclick="v45Bulk({daily:false})">Tắt quét mỗi sáng</button><button class="ghost" onclick="v45DelSel()">🗑 Xoá</button>' : '') + '</div>';
    if (!S.srcs) return h + '<p class="g32-muted">Đang tải…</p></div>';
    h += '<div class="g32-tablewrap"><table class="g32-table v41-tbl"><thead><tr><th class="c">' + (r.run ? '<input type="checkbox" onchange="v45SelAll(this.checked)"' + (rows.length && rows.every(function (s) { return SV.sel[s.id]; }) ? ' checked' : '') + '>' : '') + '</th><th>Nguồn</th><th>Mục đích</th><th>Cách quét</th><th>Quét gần nhất</th><th class="c">Mỗi sáng</th><th></th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (s) { var p = platOf(s); return '<tr class="' + (s.enabled ? '' : 'v45-off') + '"><td class="c">' + (r.run ? '<input type="checkbox"' + (SV.sel[s.id] ? ' checked' : '') + ' onchange="v45Sel(' + s.id + ',this.checked)">' : '') + '</td>' +
        '<td><span class="v45-plat">' + p[0] + ' ' + p[1] + '</span> <b>' + E(s.name || '') + '</b>' + (s.region ? ' <span class="g32-muted">· ' + E(s.region) + '</span>' : '') + '<div>' + link(s.url, s.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 70), 'v43-src') + '</div>' + (s.note ? '<div class="g32-muted v43-clip">' + E(s.note) + '</div>' : '') + '</td>' +
        '<td>' + E(PURP[s.purpose] || s.purpose) + (s.category && CAT[s.category] ? '<div class="g32-muted">' + CAT[s.category][0] + ' ' + CAT[s.category][1] + '</div>' : '') + '</td><td>' + srcMode(s) + '</td>' +
        '<td>' + (s.last_scan_at ? ago(s.last_scan_at) + ' · ' + (s.last_found || 0) + ' tìm thấy, <b>' + (s.last_added || 0) + '</b> mới' + (s.total_added ? '<div class="g32-muted">Tổng ' + s.total_added + ' kết quả mới · ' + s.scans + ' lần</div>' : '') : '<span class="g32-muted">Chưa quét</span>') + (s.last_error ? '<div class="v45-err">' + E(s.last_error) + '</div>' : '') + '</td>' +
        '<td class="c">' + (r.run ? '<input type="checkbox"' + (s.daily ? ' checked' : '') + ' onchange="v45Patch(' + s.id + ',{daily:this.checked})">' : (s.daily ? '✓' : '')) + '</td>' +
        '<td class="v44-tact">' + (r.run ? '<button class="ghost" title="Quét ngay nguồn này" onclick="v45ScanOne(' + s.id + ')">⚡</button><button class="ghost" title="Sửa" onclick="v45Edit(' + s.id + ')">✎</button><button class="ghost g32-x" title="Xoá" onclick="v45Del(' + s.id + ')">🗑</button>' : '') + '</td></tr>'; }).join('') : '<tr><td colspan="7" class="g32-muted">Chưa có nguồn' + (SV.plat || SV.q ? ' phù hợp bộ lọc' : ' – dán danh sách link ở khung "Thêm nguồn" phía trên') + '.</td></tr>') + '</tbody></table></div></div>';
    return h;
  }
  function srcAct(method, url, body, msg) { return G.api(url, { method: method, body: body }).then(function (r) { if (!r.ok) { notice((r.data && r.data.error) || 'Không thực hiện được'); throw new Error('x'); } if (msg) notice(msg); S.srcs = null; delete failed.srcs; render(); return r.data; }); }
  window.v45Set = function (k, v) { SV[k] = v; render(); };
  window.v45Plat = function (k) { SV.plat = k; render(); };
  window.v45Sel = function (id, on) { SV.sel[id] = on; render(); };
  window.v45SelAll = function (on) { srcFilter(S.srcs || [], SV.plat, SV.q).forEach(function (s) { SV.sel[s.id] = on; }); render(); };
  window.v45File = function (el) { var f = el.files && el.files[0]; if (!f) return; if (f.size > 2e6) { notice('Tệp quá lớn (tối đa 2 MB).'); return; } var rd = new FileReader(); rd.onload = function () { SV.imp = String(rd.result || ''); SV.res = null; render(); notice('Đã đọc ' + SV.imp.split(/\r?\n/).filter(Boolean).length + ' dòng – bấm "Thêm vào danh sách"'); }; rd.readAsText(f, 'utf-8'); };
  window.v45Import = function () {
    var v = function (k) { var el = document.getElementById('v45i_' + k); return el ? (el.type === 'checkbox' ? el.checked : el.value) : ''; };
    var text = v('text'); if (!String(text).trim()) { notice('Dán ít nhất 1 link.'); return; }
    srcAct('POST', '/api/hunter/sources', { text: text, purpose: v('purpose'), category: v('cat'), region: v('region'), daily: v('daily') }).then(function (d) { SV.imp = ''; SV.res = d; (d.ids || []).forEach(function (id) { SV.sel[id] = true; }); notice('Đã thêm ' + d.added + ' nguồn, cập nhật ' + d.updated); render(); });
  };
  window.v45Patch = function (id, b) { srcAct('PATCH', '/api/hunter/sources/' + id, b); };
  window.v45Bulk = function (b) { var ids = Object.keys(SV.sel).filter(function (k) { return SV.sel[k]; }); Promise.all(ids.map(function (id) { return G.api('/api/hunter/sources/' + id, { method: 'PATCH', body: b }); })).then(function () { S.srcs = null; delete failed.srcs; notice('Đã cập nhật ' + ids.length + ' nguồn'); render(); }); };
  window.v45Del = function (id) { G.ask('Xoá nguồn này khỏi danh sách? (Kết quả đã tìm được vẫn giữ.)', { ok: 'Xoá', danger: true }).then(function (y) { if (y) srcAct('DELETE', '/api/hunter/sources/' + id, null, 'Đã xoá nguồn'); }); };
  window.v45DelSel = function () { var ids = Object.keys(SV.sel).filter(function (k) { return SV.sel[k]; }).map(Number); G.ask('Xoá ' + ids.length + ' nguồn đã chọn? (Kết quả đã tìm được vẫn giữ.)', { ok: 'Xoá', danger: true }).then(function (y) { if (y) srcAct('POST', '/api/hunter/sources/delete', { ids: ids }, 'Đã xoá').then(function () { SV.sel = {}; render(); }); }); };
  window.v45Edit = function (id) {
    var s = (S.srcs || []).find(function (x) { return x.id === id; }) || {};
    G.modal('<div class="v41-modal"><div class="between"><h2>✎ Sửa nguồn</h2><button class="ghost" onclick="g32Close()">✕</button></div><div class="g32-grid2">' +
      '<label class="g32-label full">Link<input class="field" id="v45e_url" value="' + E(s.url) + '"></label><label class="g32-label">Tên nguồn<input class="field" id="v45e_name" value="' + E(s.name || '') + '"></label>' +
      '<label class="g32-label">Mục đích<select class="field" id="v45e_purpose">' + Object.keys(PURP).map(function (k) { return '<option value="' + k + '"' + (s.purpose === k ? ' selected' : '') + '>' + PURP[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Nhóm dự án<select class="field" id="v45e_category"><option value="">Tự nhận diện</option>' + Object.keys(CAT).map(function (k) { return '<option value="' + k + '"' + (s.category === k ? ' selected' : '') + '>' + CAT[k][1] + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Khu vực<input class="field" id="v45e_region" value="' + E(s.region || '') + '"></label><label class="g32-label full">Ghi chú<input class="field" id="v45e_note" value="' + E(s.note || '') + '"></label>' +
      '<label class="v45-chk"><input type="checkbox" id="v45e_enabled"' + (s.enabled ? ' checked' : '') + '> Đang dùng</label><label class="v45-chk"><input type="checkbox" id="v45e_daily"' + (s.daily ? ' checked' : '') + '> Quét mỗi sáng</label></div>' +
      '<div class="g32-actions"><button class="btn" onclick="v45SaveEdit(' + id + ')">Lưu</button></div></div>');
  };
  window.v45SaveEdit = function (id) { var v = function (k) { var el = document.getElementById('v45e_' + k); return el.type === 'checkbox' ? el.checked : el.value; }; srcAct('PATCH', '/api/hunter/sources/' + id, { url: v('url'), name: v('name'), purpose: v('purpose'), category: v('category'), region: v('region'), note: v('note'), enabled: v('enabled'), daily: v('daily') }, 'Đã lưu nguồn').then(function () { G.closeModal(); }); };
  window.v45ScanSel = function () { SV.pick = {}; Object.keys(SV.sel).forEach(function (k) { if (SV.sel[k]) SV.pick[k] = true; }); PRE.kind = 'sources'; v43Sub('run'); };
  window.v45ScanOne = function (id) { SV.pick = {}; SV.pick[id] = true; PRE.kind = 'sources'; v43Sub('run'); };
  function srcRunForm(prov) {
    loadSources();
    var all = (S.srcs || []).filter(function (s) { return s.enabled; }), rows = srcFilter(all, '', SV.pq), n = Object.keys(SV.pick).filter(function (k) { return SV.pick[k]; }).length;
    if (!S.srcs) return '<p class="g32-muted">Đang tải danh sách nguồn…</p>';
    if (!all.length) return '<div class="v43-empty"><b>Chưa có nguồn nào</b><p class="g32-muted">Vào thẻ <a href="javascript:v43Sub(\'sources\')">📌 Nguồn quét</a> để dán danh sách link nhóm / fanpage / diễn đàn / website.</p></div>';
    var fetchN = all.filter(function (s) { return SV.pick[s.id] && !SRC_SEARCH[s.platform]; }).length;
    return '<div class="v45-pick"><div class="between"><b>Chọn nguồn để quét (' + n + ' / ' + all.length + ')</b><div class="g32-actions"><input class="field" placeholder="Lọc nguồn…" value="' + E(SV.pq) + '" onchange="v45PickQ(this.value)"><button class="ghost" onclick="v45PickAll(1)">Chọn tất cả</button><button class="ghost" onclick="v45PickAll(0)">Bỏ chọn</button><button class="ghost" onclick="v43Sub(\'sources\')">✎ Quản lý nguồn</button></div></div>' +
      '<div class="v45-plist">' + rows.map(function (s) { var p = platOf(s); return '<label class="' + (SV.pick[s.id] ? 'on' : '') + '"><input type="checkbox"' + (SV.pick[s.id] ? ' checked' : '') + ' onchange="v45Pick(' + s.id + ',this.checked)"><span>' + p[0] + '</span><b>' + E(s.name || s.url) + '</b><small>' + E(p[1]) + ' · ' + E(PURP[s.purpose] || '') + (s.daily ? ' · 🗓' : '') + '</small></label>'; }).join('') + '</div>' +
      (n > 40 ? '<p class="v45-err">Mỗi lần quét tối đa 40 nguồn – em sẽ quét 40 nguồn đầu.</p>' : '') + '</div>' +
      '<div class="g32-grid2 v43-runform"><label class="g32-label">AI quét' + prov + '</label><label class="g32-label">Tìm<select class="field" id="v43r_goal"><option value="auto">Theo mục đích từng nguồn</option><option value="demand">Chỉ nhu cầu khách hàng</option><option value="projects">Chỉ dự án / chủ đầu tư</option><option value="both">Cả hai</option></select></label>' +
      '<label class="g32-label">Trong<select class="field" id="v43r_days">' + [[3, '3 ngày'], [7, '7 ngày'], [14, '14 ngày'], [30, '30 ngày']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === 7 ? ' selected' : '') + '>' + o[1] + ' gần đây</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Dịch vụ quan tâm<select class="field" id="v43r_service"><option value="">Tất cả dịch vụ Goku</option>' + ((S.meta && S.meta.services) || []).map(function (x) { return '<option>' + E(x) + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label full">Yêu cầu thêm (tuỳ chọn)<input class="field" id="v43r_query" placeholder="vd: chỉ lấy bài cần chụp ảnh căn hộ mẫu, bỏ qua bài rao bán"></label></div>' +
      (n ? '<p class="g32-muted">Dự kiến: ' + fetchN + ' nguồn tải trực tiếp + ' + (Math.min(n, 40) - fetchN) + ' nguồn AI tìm trong nguồn (' + Math.ceil((Math.min(n, 40) - fetchN) / 5) + ' lượt AI tìm web, mỗi lượt gom 5 nguồn).</p>' : '');
  }
  window.v45Pick = function (id, on) { SV.pick[id] = on; render(); };
  window.v45PickQ = function (q) { SV.pq = q; render(); };
  window.v45PickAll = function (on) { srcFilter((S.srcs || []).filter(function (s) { return s.enabled; }), '', SV.pq).forEach(function (s) { SV.pick[s.id] = !!on; }); render(); };

  // ================= Quét ngay =================
  var PRE = { kind: 'projects' };
  window.v43Pre = function (k) { PRE.kind = k; render(); };
  function runHtml() {
    var r = rights();
    if (!r.run) return '<div class="v41-card">Tài khoản chưa được cấp quyền vận hành quét.</div>';
    if (!server) return '<div class="v41-card"><h3>Quét ngay</h3><p class="g32-muted">Chỉ chạy được trên máy chủ (cần khoá Claude hoặc OpenAI do Admin cài trong Cấu hình).</p></div>';
    loadMeta(); if (!S.runs) get('runs', '/api/hunter/runs', function (d) { return d.items; });
    var m = S.meta || {}, P = m.providers || {};
    var prov = '<select class="field" id="v43r_provider">' + [['claude', 'Claude (web search)', P.claude], ['openai', 'OpenAI (web search)', P.openai], ['both', 'Cả hai – đối chiếu kết quả', P.claude && P.openai]].map(function (o) { return '<option value="' + o[0] + '"' + (o[2] ? '' : ' disabled') + ((m.schedule && m.schedule.provider === o[0]) ? ' selected' : '') + '>' + o[1] + (o[2] ? '' : ' – chưa cài khoá') + '</option>'; }).join('') + '</select>';
    var opts = function (arr, ph) { return '<option value="">' + ph + '</option>' + (arr || []).map(function (x) { return '<option>' + E(x) + '</option>'; }).join(''); };
    var K = [['sources', '📌', 'Theo danh sách nguồn', 'Chỉ quét các nhóm Facebook, fanpage, diễn đàn, website anh/chị đã nhập – không quét cả nền tảng'], ['projects', '🏠', 'Dự án BĐS mới', 'Dự án công bố / ra mắt / mở bán / khởi công trên báo điện tử, fanpage chủ đầu tư, MXH'], ['keyworks', '🏛', 'Công trình trọng điểm', 'Giao thông, sân bay, cầu, bệnh viện, công trình đầu tư công: khởi công, thông xe, khánh thành; CĐT / Ban QLDA, nhà thầu'], ['industrial', '🏭', 'Khu công nghiệp', 'KCN, cụm CN, nhà máy, kho logistics, dự án FDI mới cấp phép / động thổ / mở rộng'], ['developers', '🏢', 'Chủ đầu tư', 'Chủ đầu tư có dự án mới: website, fanpage, hotline công khai'], ['demand', '🎯', 'Nhu cầu khách hàng', 'Bài đăng công khai đang tìm đơn vị ảnh / phim / flycam / 360 / 3D (kèm link trang cá nhân)'], ['rss', '📰', 'Báo điện tử (RSS)', 'Đọc chuyên mục BĐS các báo, AI trích tên dự án (rẻ, nhanh)']];
    var activeRuns = Object.keys(S.active);
    var h = '<div class="v41-card"><h3>Quét ngay</h3><p class="g32-muted">' + (P.claude || P.openai ? 'AI dùng công cụ tìm kiếm web chính thức, chỉ ghi nhận thông tin có link nguồn thật. Chi phí mỗi lần quét được ghi vào lịch sử. Hạn mức AI còn lại tháng này: <b>$' + (m.budgetLeft != null ? m.budgetLeft : '—') + '</b>.' : '<b class="v41-down">Chưa cài khoá Claude hoặc OpenAI</b> – vẫn quét được báo điện tử (RSS). Admin vào thẻ "Nguồn, lịch & quyền" để xem hướng dẫn tích hợp.') + '</p>' +
      '<div class="v43-kinds">' + K.map(function (k) { return '<button class="' + (PRE.kind === k[0] ? 'on' : '') + '" onclick="v43Pre(\'' + k[0] + '\')"><span>' + k[1] + '</span><b>' + k[2] + '</b><small>' + k[3] + '</small></button>'; }).join('') + '</div>' +
      (PRE.kind === 'sources' ? srcRunForm(prov) : PRE.kind !== 'rss' ? '<div class="g32-grid2 v43-runform"><label class="g32-label">AI quét' + prov + '</label><label class="g32-label">Khu vực<select class="field" id="v43r_region">' + opts(m.regions, 'Cả nước') + '</select></label>' +
        (PRE.kind === 'keyworks' || PRE.kind === 'industrial' ? '' : PRE.kind === 'demand' ? '<label class="g32-label">Dịch vụ<select class="field" id="v43r_service">' + opts(m.services, 'Tất cả dịch vụ Goku') + '</select></label>' : '<label class="g32-label">Loại hình<select class="field" id="v43r_segment">' + opts(m.segments, 'Tất cả loại hình') + '</select></label>') +
        '<label class="g32-label">Trong<select class="field" id="v43r_days">' + [[3, '3 ngày'], [7, '7 ngày'], [14, '14 ngày'], [30, '30 ngày']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === 7 ? ' selected' : '') + '>' + o[1] + ' gần đây</option>'; }).join('') + '</select></label>' +
        '<label class="g32-label full">Yêu cầu thêm (tuỳ chọn)<input class="field" id="v43r_query" placeholder="' + ({ demand: 'vd: khách sạn 4 sao cần chụp ảnh trước khai trương', keyworks: 'vd: cao tốc, sân bay, cầu vượt sông sắp khánh thành', industrial: 'vd: nhà máy FDI điện tử, KCN mở rộng giai đoạn 2', developers: 'vd: chủ đầu tư có dự án ra mắt quý này' }[PRE.kind] || 'vd: dự án của Vinhomes, Masterise; căn hộ hạng sang') + '"></label></div>' : '<p class="g32-muted">Nguồn RSS do Admin cấu hình. Sau khi tải tin, AI (nếu có khoá) tự trích tên dự án & chủ đầu tư từ tiêu đề bài báo.</p>') +
      '<div class="g32-actions"><button class="btn" onclick="v43Run()"' + (activeRuns.length >= 3 ? ' disabled' : '') + '>⚡ Bắt đầu quét</button>' + (r.admin ? '<button class="ghost" onclick="v43RunDaily()">Chạy quét tổng hằng ngày ngay</button>' : '') + '</div>' +
      (activeRuns.length ? '<div class="v43-running">' + activeRuns.map(function (id) { var a = S.active[id]; return '<div><span class="v43-spin"></span> Đang quét <b>' + E(KIND[a.kind]) + '</b> bằng ' + E(a.provider) + '… (' + Math.round((Date.now() - a.t) / 1000) + ' giây, thường 30–120 giây)</div>'; }).join('') + '</div>' : '') + '</div>';
    var runs = S.runs || [];
    h += '<div class="v41-card"><div class="between"><h3>Lịch sử quét</h3><button class="ghost" onclick="v43Reload(\'runs\')">↻</button></div><div class="g32-tablewrap"><table class="g32-table v41-tbl"><thead><tr><th>Thời gian</th><th>Loại</th><th>AI / nguồn</th><th>Điều kiện</th><th>Người chạy</th><th class="r">Tìm thấy</th><th class="r">Mới</th><th class="r">Chi phí</th><th>Kết quả</th></tr></thead><tbody>' +
      (runs.length ? runs.map(function (x) { return '<tr><td>' + new Date(String(x.started_at).replace(' ', 'T') + 'Z').toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) + '</td><td>' + E(KIND[x.kind] || x.kind) + '</td><td>' + E(x.provider) + '</td><td class="v43-clip">' + E(x.query || '—') + '</td><td>' + E(x.by_user) + '</td><td class="r">' + (x.found || 0) + '</td><td class="r"><b>' + (x.added || 0) + '</b></td><td class="r">$' + Number(x.cost || 0).toFixed(3) + '</td><td>' + (x.status === 'running' ? '<span class="v41-st st-gold">Đang chạy</span>' : x.status === 'error' ? '<span class="v41-st st-red" title="' + E(x.error) + '">Lỗi</span><div class="g32-muted v43-clip">' + E(x.error) + '</div>' : '<span class="v41-st st-green">Xong</span>') + '</td></tr>'; }).join('') : '<tr><td colspan="9" class="g32-muted">Chưa có lần quét nào.</td></tr>') + '</tbody></table></div></div>';
    return h;
  }
  window.v43Reload = function (k) { S[k] = null; failed = {}; render(); };
  function poll(id, kind, provider) {
    S.active[id] = { kind: kind, provider: provider, t: Date.now() };
    var tick = function () {
      G.api('/api/hunter/runs/' + id).then(function (r) {
        var x = r.ok && r.data.run;
        if (!x || x.status === 'running') { setTimeout(tick, 2500); if (page === 'marketing' && S.sub === 'run' && !document.getElementById('g32-modal')) (window.GOKU.safeRender||render)(); return; }
        delete S.active[id]; invalidate();
        notice(x.status === 'error' ? 'Quét lỗi: ' + x.error : 'Quét xong ' + KIND[kind] + ': tìm thấy ' + x.found + ', mới ' + x.added + ' (chi phí $' + Number(x.cost || 0).toFixed(3) + ')');
        render();
      });
    };
    setTimeout(tick, 2500);
  }
  window.v43Run = function () {
    var v = function (k) { return (document.getElementById('v43r_' + k) || {}).value || ''; };
    var body = { kind: PRE.kind, provider: v('provider') || 'claude', region: v('region'), segment: v('segment'), service: v('service'), days: Number(v('days')) || 7, query: v('query') };
    if (PRE.kind === 'sources') { body.goal = v('goal') || 'auto'; body.sourceIds = Object.keys(SV.pick).filter(function (k) { return SV.pick[k]; }).map(Number).slice(0, 40); if (!body.sourceIds.length) { notice('Chọn ít nhất 1 nguồn.'); return; } }
    G.api('/api/hunter/run', { method: 'POST', body: body }).then(function (r) { if (!r.ok) { notice((r.data && r.data.error) || 'Không quét được'); return; } S.runs = null; poll(r.data.runId, body.kind, body.kind === 'rss' ? 'rss' : body.provider); render(); });
  };
  window.v43RunDaily = function () { G.api('/api/hunter/run', { method: 'POST', body: { kind: 'daily' } }).then(function (r) { if (!r.ok) { notice(r.data && r.data.error); return; } poll(r.data.runId, 'daily', 'tự động'); render(); }); };

  // ================= Nguồn, lịch & quyền (Admin) =================
  function confHtml() {
    var r = rights();
    if (!r.admin) return '<div class="v41-card">Chỉ Quản trị hệ thống cấu hình nguồn, lịch và quyền.</div>';
    if (!server) return '<div class="v41-card">' + guide() + '</div>';
    if (!S.conf) get('conf', '/api/hunter/config', function (d) { return d.conf; });
    loadMeta();
    var c = S.conf, P = (S.meta && S.meta.providers) || {};
    var h = '<div class="v41-card"><h3>🔌 Kết nối AI</h3><div class="v43-provs"><div class="' + (P.claude ? 'ok' : '') + '"><b>Claude (Anthropic)</b><span>' + (P.claude ? '✓ Đã cài khoá' : 'Chưa cài khoá') + '</span><button class="ghost" onclick="v37OpenAIConfig()">Cấu hình khoá Claude →</button></div><div class="' + (P.openai ? 'ok' : '') + '"><b>OpenAI</b><span>' + (P.openai ? '✓ Đã cài khoá' : 'Chưa cài khoá') + '</span></div><div class="ok"><b>Báo điện tử (RSS)</b><span>Miễn phí, không cần khoá</span></div></div>' +
      (G.v37 && G.v37.settingsForm ? '<h4 class="v41-h4">OpenAI</h4>' + G.v37.settingsForm('openai', { selects: { model: ['gpt-6.1-sol', 'gpt-6-luna', 'gpt-6-sol'], hunterModel: ['', 'gpt-6.1-sol', 'gpt-6-luna'], reasoning: ['low', 'none', 'medium', 'high'], searchTool: ['web_search', 'web_search_preview'] } }) + '<h4 class="v41-h4">Lịch quét & AI mặc định</h4>' + G.v37.settingsForm('hunter', { selects: { provider: ['openai', 'claude', 'both'] } }) : '') + '</div>';
    if (!c) return h + '<div class="v41-card">Đang tải cấu hình…</div>';
    h += '<div class="v41-card"><div class="between"><h3>📰 Nguồn báo điện tử (RSS)</h3><button class="ghost" onclick="v43TestAll()">Kiểm tra tất cả</button></div><p class="g32-muted">Danh sách mặc định cần bấm "Kiểm tra" một lần trên máy chủ thật; nguồn báo lỗi thì sửa link RSS lấy từ trang RSS của báo đó hoặc tắt đi.</p><div class="v43-rss">' +
      c.rss.map(function (s, i) { return '<div class="v43-rssrow"><input type="checkbox" class="v43rss_on" ' + (s.on ? 'checked' : '') + '><input class="field v43rss_name" value="' + E(s.name) + '"><input class="field v43rss_url" value="' + E(s.url) + '"><button class="ghost" onclick="v43Test(' + i + ')">Kiểm tra</button><span class="v43-test" id="v43t_' + i + '"></span><button class="ghost g32-x" onclick="v43RssDel(' + i + ')">✕</button></div>'; }).join('') +
      '</div><button class="ghost" onclick="v43RssAdd()">＋ Thêm nguồn</button></div>';
    var ta = function (k, label, hint) { return '<label class="g32-label">' + label + (hint ? ' <small class="g32-muted">' + hint + '</small>' : '') + '<textarea class="field v43kw" data-k="' + k + '" rows="6">' + E((c[k] || []).join('\n')) + '</textarea></label>'; };
    var dc = c.dailyCats || ['bds', 'trongdiem', 'kcn'];
    h += '<div class="v41-card"><h3>🗓 Bảng tin tự động mỗi sáng gồm</h3><div class="v44-dcats">' + Object.keys(CAT).map(function (k) { return '<label><input type="checkbox" class="v44dc" value="' + k + '"' + (dc.indexOf(k) >= 0 ? ' checked' : '') + '> ' + CAT[k][0] + ' ' + CAT[k][1] + '</label>'; }).join('') + '</div><p class="g32-muted">Mỗi nhóm là một lượt AI tìm kiếm (≈ $0,05–0,2 / lượt). RSS báo điện tử luôn chạy.</p></div>';
    h += '<div class="v41-card"><h3>🔎 Từ khoá & phạm vi</h3><p class="g32-muted">Mỗi dòng một mục.</p><div class="g32-grid2">' + ta('projectKeywords', 'Từ khoá lọc tin dự án', 'tin báo phải chứa ≥ 1 từ') + ta('excludeKeywords', 'Loại bỏ tin chứa') + ta('demandKeywords', 'Cụm tìm nhu cầu khách hàng', 'AI dùng để tìm bài đăng') + ta('sites', 'Trang ưu tiên cho AI', 'tên miền') + ta('regions', 'Khu vực') + ta('segments', 'Loại hình BĐS') + ta('services', 'Dịch vụ Goku') + '</div></div>';
    var users = (G.users || []).filter(function (u) { return u.role !== 'admin' && u.active; });
    var def = { bod: 'board,view,run,approve', mkt_lead: 'board,view,run,approve', mkt_staff: 'board,view,run', sales_director: 'board,view', sales_lead: 'board', sales: 'board', account_lead: 'board' };
    h += '<div class="v41-card"><h3>👥 Quyền theo nhân viên</h3><p class="g32-muted"><b>Bảng tin</b>: xem dự án / chủ đầu tư · <b>Xem</b>: thêm nhu cầu khách hàng & lịch sử · <b>Vận hành</b>: quét, nhận, tạo Lead chủ đầu tư · <b>Duyệt</b>: duyệt nhu cầu, chuyển Lead, xoá dữ liệu. Để trống = theo vai trò (đánh dấu nhạt).</p><div class="g32-tablewrap"><table class="g32-table v41-tbl"><thead><tr><th>Nhân viên</th><th>Vai trò</th><th>Bảng tin</th><th>Xem</th><th>Vận hành</th><th>Duyệt</th><th></th></tr></thead><tbody>' +
      users.map(function (u) { var own = c.access[String(u.id)], d = (def[u.role] || '').split(','), val = function (k) { return own ? !!own[k] : d.indexOf(k) >= 0; }; return '<tr data-u="' + u.id + '" class="' + (own ? 'custom' : '') + '"><td><b>' + E(u.name) + '</b></td><td>' + E(u.roleTitle || u.role) + '</td>' + ['board', 'view', 'run', 'approve'].map(function (k) { return '<td class="c"><input type="checkbox" class="v43acc ' + (own ? '' : 'inherit') + '" data-k="' + k + '"' + (val(k) ? ' checked' : '') + ' onchange="this.closest(\'tr\').dataset.dirty=1"></td>'; }).join('') + '<td>' + (own ? '<button class="ghost" title="Về theo vai trò" onclick="v43AccReset(' + u.id + ')">↺</button>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      '<div class="g32-actions"><button class="btn" onclick="v43SaveConf()">Lưu nguồn, từ khoá & quyền</button></div></div>';
    h += '<div class="v41-card">' + guide() + '</div>';
    return h;
  }
  function guide() {
    return '<h3>📘 Hướng dẫn tích hợp API</h3><ol class="v43-guide">' +
      '<li><b>Claude (khuyến nghị):</b> dùng khoá API đang dùng cho AI Báo giá (platform.claude.com → API Keys). Công cụ <code>web_search</code> bật mặc định cho tổ chức; nếu Admin tổ chức đã tắt, bật lại ở Claude Console → Settings → Capabilities. Chi phí: $10 / 1.000 lượt tìm + token.</li>' +
      '<li><b>OpenAI (tuỳ chọn):</b> tạo khoá tại platform.openai.com → API keys, nạp tín dụng; nhập vào ô OpenAI phía trên. Model mặc định <code>gpt-6.1-sol</code> (tìm web tốt) hoặc <code>gpt-6-luna</code> (rẻ), chọn trong AI Báo giá → Cấu hình AI, công cụ <code>web_search</code> của Responses API. Chọn "Cả hai" để đối chiếu, giảm sót dự án.</li>' +
      '<li><b>Báo điện tử:</b> không cần khoá – CRM tự đọc RSS mỗi sáng. Bấm "Kiểm tra" từng nguồn sau khi đưa lên máy chủ.</li>' +
      '<li><b>Facebook / MXH:</b> Meta không cho phép tự động cào nhóm / trang cá nhân. CRM tìm qua chỉ mục của công cụ tìm kiếm (bài & nhóm CÔNG KHAI) và lưu link bài đăng, link trang cá nhân người đăng. Nhân viên liên hệ thủ công, không nhắn hàng loạt. Dữ liệu cá nhân xoá được bất kỳ lúc nào (Nghị định 13/2023/NĐ-CP).</li>' +
      '<li><b>Lịch tự động:</b> mặc định 06:30 mỗi sáng: RSS → AI trích dự án → AI tìm dự án BĐS, công trình trọng điểm, khu công nghiệp mới 3 ngày → tóm tắt bảng tin → gửi Goku Bell (mở Phòng Marketing › AI Tìm khách hàng). Hạn mức chi phí dùng chung "Hạn mức USD/tháng" của AI.</li></ol>';
  }
  window.v43Test = function (i) { var el = document.getElementById('v43t_' + i), url = document.querySelectorAll('.v43rss_url')[i].value; el.textContent = '…'; G.api('/api/hunter/test-source', { method: 'POST', body: { url: url } }).then(function (r) { el.className = 'v43-test ' + (r.ok ? 'ok' : 'bad'); el.textContent = r.ok ? '✓ ' + r.data.items + ' bài' : '✕ ' + ((r.data && r.data.error) || 'lỗi'); }); };
  window.v43TestAll = function () { document.querySelectorAll('.v43rss_url').forEach(function (_, i) { v43Test(i); }); };
  function readConf() {
    var c = JSON.parse(JSON.stringify(S.conf));
    c.rss = Array.prototype.map.call(document.querySelectorAll('.v43-rssrow'), function (row) { return { on: row.querySelector('.v43rss_on').checked, name: row.querySelector('.v43rss_name').value, url: row.querySelector('.v43rss_url').value }; });
    if (document.querySelector('.v44dc')) c.dailyCats = Array.prototype.filter.call(document.querySelectorAll('.v44dc'), function (i) { return i.checked; }).map(function (i) { return i.value; });
    document.querySelectorAll('.v43kw').forEach(function (t) { c[t.dataset.k] = t.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean); });
    document.querySelectorAll('tr[data-u]').forEach(function (tr) { var id = tr.dataset.u; if (!tr.dataset.dirty && !c.access[id]) return; var o = {}; tr.querySelectorAll('.v43acc').forEach(function (i) { o[i.dataset.k] = i.checked; }); c.access[id] = o; });
    return c;
  }
  window.v43RssAdd = function () { S.conf = readConf(); S.conf.rss.push({ name: '', url: 'https://', on: true }); render(); };
  window.v43RssDel = function (i) { S.conf = readConf(); S.conf.rss.splice(i, 1); render(); };
  window.v43AccReset = function (id) { S.conf = readConf(); delete S.conf.access[String(id)]; render(); };
  window.v43SaveConf = function () { var c = readConf(); G.api('/api/hunter/config', { method: 'PUT', body: c }).then(function (r) { if (!r.ok) { notice(r.data && r.data.error); return; } S.conf = r.data.conf; S.meta = null; notice('Đã lưu cấu hình AI Tìm khách hàng'); render(); }); };

  // ================= Khung =================
  function page43() {
    var r = rights();
    if (server && !S.meta) { loadMeta(); return '<div class="v41-card">Đang tải…</div>'; }
    if (!r.board) return '<div class="v41-card">Tài khoản chưa được cấp quyền AI Tìm khách hàng. Liên hệ Quản trị hệ thống.</div>';
    var tabs = [['board', '📰 Bảng tin dự án'], ['list', '🏗 Dự án & chủ đầu tư']].concat(r.view ? [['signals', '🎯 Nhu cầu khách hàng'], ['sources', '📌 Nguồn quét']] : []).concat(r.run ? [['run', '⚡ Quét ngay']] : []).concat(r.admin ? [['conf', '⚙ Nguồn, lịch & quyền']] : []);
    if (!tabs.some(function (t) { return t[0] === S.sub; })) S.sub = 'board';
    var P = (S.meta && S.meta.providers) || {};
    return '<div class="v43"><div class="v43-banner"><div><span class="eyebrow">AI TÌM KHÁCH HÀNG</span><h2>Dự án BĐS, công trình trọng điểm, khu công nghiệp & nhu cầu khách hàng</h2><p>Tổng hợp từ báo điện tử, fanpage, Facebook & MXH công khai bằng ' + (server ? [P.claude ? 'Claude' : '', P.openai ? 'OpenAI' : '', 'RSS'].filter(Boolean).join(' + ') : 'Claude / OpenAI') + '. Mọi kết quả đều có link nguồn.</p></div><span class="v43-bicon">◎</span></div>' +
      '<div class="v43-subtabs">' + tabs.map(function (t) { return '<button class="' + (S.sub === t[0] ? 'on' : '') + '" onclick="v43Sub(\'' + t[0] + '\')">' + t[1] + '</button>'; }).join('') + '</div>' +
      (S.sub === 'list' ? listHtml() : S.sub === 'sources' ? srcHtml() : S.sub === 'signals' ? sigHtml() : S.sub === 'run' ? runHtml() : S.sub === 'conf' ? confHtml() : boardHtml()) + '</div>';
  }
  window.v43Sub = function (k) { S.sub = k; S.q = ''; if (page !== 'marketing') { goto('marketing'); } if (window.v41Tab) v41Tab('hunter'); else render(); };
  window.GokuHunter = { page: page43, board: boardHtml, canView: function () { return !server || !!(rights().board); } };

  // ---- V4.4: Bảng tin nằm trong Phòng Marketing (bỏ mục riêng ở menu chính).
  //      Liên kết cũ /#projectNews tự chuyển về Marketing › AI Tìm khách hàng.
  //      Sales / Account được giao tìm hiểu: khung "Tìm hiểu khách hàng tiềm năng" ở đầu trang Việc cần làm.
  function mineHtml() {
    var m = S.mine; if (!m) return '';
    var items = m.projects.map(function (p) { return ['projects', p]; }).concat(m.developers.map(function (d) { return ['developers', d]; })).filter(function (x) { return !x[1].research.doneAt; });
    if (!items.length) return '';
    return '<div class="v41-card v44-mine"><div class="between"><h3>🔎 Tìm hiểu khách hàng tiềm năng được giao (' + items.length + ')</h3></div>' + items.map(function (x) {
      var p = x[1], rs = p.research, f = rs.findings || [], late = rs.due && rs.due < vnDay();
      return '<div class="v44-mrow"><div><span class="v44-cat c-' + (x[0] === 'developers' ? 'dev' : catOf(p)) + '">' + (x[0] === 'developers' ? '🏢 Chủ đầu tư' : CAT[catOf(p)][0] + ' ' + CAT[catOf(p)][1]) + '</span> <b>' + E(rs.target === 'developer' && p.developer ? 'CĐT ' + p.developer + ' – ' + p.name : p.name) + '</b>' +
        '<div class="g32-muted">' + (p.developer && x[0] === 'projects' ? '🏢 ' + E(p.developer) + ' · ' : '') + E([p.district, p.province].filter(Boolean).join(', ')) + ' · giao bởi ' + E(rs.by) + (rs.due ? ' · <span class="' + (late ? 'v41-down' : '') + '">hạn ' + fmtD(rs.due) + '</span>' : '') + (f.length ? ' · ' + f.length + ' kết quả' : '') + '</div>' +
        (rs.note ? '<p>' + E(rs.note) + '</p>' : '') + '<div>' + sourcesHtml(p) + '</div></div><div class="v44-ract"><button class="btn" onclick="v44Finding(' + Q(x[0]) + ',' + p.id + ')">✎ Ghi kết quả</button></div></div>';
    }).join('') + '</div>';
  }
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    document.querySelectorAll('.side .v43-nav').forEach(function (x) { x.remove(); });
    if (server && !S.meta && G.user) loadMeta(); // cần quyền để hiện thẻ "AI Tìm khách hàng" trong Phòng Marketing
    if (typeof page === 'undefined') return;
    if (page === 'projectNews') { S.sub = 'board'; if (typeof v2CanMarketing !== 'function' || v2CanMarketing()) { goto('marketing'); if (window.v41Tab) v41Tab('hunter'); } else { page = 'tasks'; render(); } return; }
    if (page === 'tasks' && server && G.user) {
      if (!S.mine && !S.loading.mine && failed.mine !== 'x') { S.loading.mine = true; G.api('/api/hunter/research/mine').then(function (r) { S.loading.mine = false; if (r.ok) { S.mine = r.data; if (r.data.projects.length + r.data.developers.length) repaint(); } else failed.mine = 'x'; }).catch(function () { S.loading.mine = false; failed.mine = 'x'; }); }
      var c = document.querySelector('main .content'), h = mineHtml();
      if (c && h && !c.querySelector('.v44-mine')) c.insertAdjacentHTML('afterbegin', h);
    }
  });
})();
