/* Goku CRM V5.4 · Lịch công ty – ĐẶT PHÒNG HỌP
   - GOKU.cal54: dữ liệu phòng / địa điểm / lịch đặt; events(day) cho lịch tháng–tuần–ngày (modules/04-calendar-mail.js gọi),
     roomsView(day) = lưới phòng họp (cột = phòng, hàng = giờ 7:00–20:00), openForm(), open(id).
   - Bản máy chủ: /api/calendar54/* (server/calendar-v54.js) – trùng phòng bị chặn ở máy chủ (409), người tham gia bận / nghỉ
     → cảnh báo, người đặt có thể "Vẫn lưu". Bản offline (G.mode !== 'server'): lưu localStorage, kiểm tra trùng cùng quy tắc.
   - Trung tâm quản trị → tab "Phòng họp" (window.v54RoomsAdminPage): Admin / HCNS / Ban giám đốc sửa danh mục; HCNS / BOD
     (không vào được Trung tâm quản trị) mở cùng bảng này từ nút "Quản lý phòng" trên trang Lịch công ty.
   - Trợ lý (robot) nhắc cuộc họp sắp tới của CHÍNH MÌNH (bọc v2TaskListForAssistant).
   - Mọi chuỗi đưa vào HTML đều qua esc(); thao tác dùng data-c54 + uỷ quyền sự kiện (không chèn id vào onclick). */
(function () {
  'use strict';
  var G = window.GOKU;
  if (!G) return;
  var server = G.mode === 'server';
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var KINDS = { small: 'Phòng họp nhỏ', large: 'Phòng họp lớn', guest: 'Phòng tiếp khách', training: 'Phòng đào tạo', online: 'Họp trực tuyến (Meet / Zoom)' };
  var REMIND = [0, 5, 10, 15, 30, 60];
  var MANAGERS = ['admin', 'hr', 'bod'], EDITORS = ['admin', 'hr'];
  var PALETTE = ['#2d7ee9', '#1ba989', '#7a5af8', '#f08c2e', '#d34d9c', '#0ea5e9', '#e5484d', '#64748b'];
  var GRID_FROM = 7, GRID_TO = 20, ROW = 26; // 30 phút / hàng
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var hmMin = function (s) { return Number(String(s).slice(0, 2)) * 60 + Number(String(s).slice(3, 5)); };
  var minHm = function (m) { m = Math.max(0, Math.min(1439, m)); return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
  var dm = function (d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) : ''; };
  var vnNow = function () { var v = new Date(Date.now() + 7 * 3600e3).toISOString(); return { day: v.slice(0, 10), hm: v.slice(11, 16) }; };
  var addDays = function (day, n) { var d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  var fold = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase(); };
  var roomLabel = function (n) { n = String(n || '').trim(); return /^ph[oòóỏõọ]ng\b/i.test(n) ? n : 'Phòng ' + n; };
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var curPage = function () { try { return page; } catch (e) { return ''; } };
  var rerender = function () { try { if (curPage() === 'calendar' || curPage() === 'adminCenter') render(); } catch (e) {} };
  var toast = function (t) { try { notice(t); } catch (e) {} };

  function role() { return server ? (G.user && G.user.role) || '' : (typeof state !== 'undefined' && state.v2Role) || 'admin'; }
  function me() {
    if (server && G.user) return { id: G.user.id, name: G.user.name };
    var n = (G.me && G.me()) || 'Bạn', p = G.personOf ? G.personOf(n) : null;
    if (p) return { id: p.id, name: p.name };
    return { id: 'u_' + role(), name: n };
  }
  var canManage = function () { return MANAGERS.indexOf(role()) >= 0; };
  var sameId = function (a, b) { return String(a) === String(b); };
  function people() { return (G.people || []).filter(function (p) { return p && p.id != null && p.active !== false; }); }
  function personName(id) { var p = people().find(function (x) { return sameId(x.id, id); }); return p ? p.name : ''; }

  // ================================================================ BỘ NHỚ OFFLINE (localStorage)
  var LS = 'g54-calendar-offline';
  var memStore = null;
  function seed() {
    var t = vnNow().day, ppl = people(), ids = ppl.map(function (p) { return p.id; });
    var pick = function (a) { return a.map(function (i) { return ids[i]; }).filter(function (x) { return x != null; }); };
    var D = {
      seq: 100,
      locations: [{ id: 1, name: 'Văn phòng Goku – Bình Trưng', address: 'Số 12 đường số 3, P. Bình Trưng, TP.HCM', note: '', active: true, sort: 0 }, { id: 2, name: 'Studio Thủ Đức', address: 'Khu công nghệ cao, TP. Thủ Đức', note: '', active: true, sort: 1 }],
      rooms: [
        { id: 11, name: 'Phòng họp lớn', locationId: 1, kind: 'large', capacity: 14, equipment: 'TV 75", máy chiếu, bảng trắng', color: '#2d7ee9', link: '', note: '', active: true, sort: 0 },
        { id: 12, name: 'Phòng họp nhỏ', locationId: 1, kind: 'small', capacity: 6, equipment: 'TV 55"', color: '#1ba989', link: '', note: '', active: true, sort: 1 },
        { id: 13, name: 'Phòng tiếp khách', locationId: 1, kind: 'guest', capacity: 4, equipment: 'Sofa, trà nước', color: '#f08c2e', link: '', note: '', active: true, sort: 2 },
        { id: 14, name: 'Phòng dựng 3D', locationId: 2, kind: 'training', capacity: 10, equipment: 'Màn LED, kính VR', color: '#7a5af8', link: '', note: '', active: true, sort: 3 },
        { id: 15, name: 'Google Meet', locationId: null, kind: 'online', capacity: 0, equipment: '', color: '#0ea5e9', link: 'https://meet.google.com/demo-goku-crm', note: 'Phòng ảo – cho phép họp song song', active: true, sort: 4 }
      ],
      bookings: []
    };
    var by = ids[0] != null ? ids[0] : me().id;
    var add = function (room, title, day, start, end, att, extra) { D.bookings.push(Object.assign({ id: ++D.seq, roomId: room, title: title, day: day, start: start, end: end, content: '', link: '', remindMin: 15, seriesId: '', status: 'active', createdBy: by, createdName: personName(by) || me().name, attendees: att.map(function (x) { return { id: x, response: '' }; }) }, extra || {})); };
    add(11, 'Họp giao ban Sales tuần', t, '09:00', '10:00', pick([5, 6, 7]), { content: 'Cập nhật pipeline, cơ hội chờ chốt, kế hoạch tuần.' });
    add(12, 'Duyệt render Tam Bình – Vạn Xuân', t, '14:00', '15:30', pick([1, 2, 3, 4]), { createdBy: ids[1] != null ? ids[1] : by, createdName: personName(ids[1]) || 'Hà Thanh Thiện' });
    add(13, 'Tiếp khách Vạn Xuân Group', addDays(t, 1), '10:00', '11:00', pick([5, 6]), { createdBy: ids[5] != null ? ids[5] : by, createdName: personName(ids[5]) || 'Trần Tiến Thành' });
    add(11, 'Kế hoạch Marketing tháng tới', addDays(t, 2), '15:00', '16:30', pick([7, 0]), { createdBy: ids[7] != null ? ids[7] : by, createdName: personName(ids[7]) || 'Nguyễn Quỳnh Hương' });
    add(15, 'Demo Tour 360 cho chủ đầu tư (online)', addDays(t, 3), '10:30', '11:30', pick([5, 6]), { link: 'https://meet.google.com/demo-goku-crm' });
    add(14, 'Đào tạo Unreal Engine nội bộ', addDays(t, 6), '13:30', '17:00', pick([1, 2, 3]));
    return D;
  }
  var tempStore = null; // dữ liệu mẫu tạm khi danh bạ (G.people) chưa tải xong – tạo lại khi đã có danh bạ
  function store() {
    if (memStore) return memStore;
    try { var raw = localStorage.getItem(LS); if (raw) memStore = JSON.parse(raw); } catch (e) {}
    if (memStore && Array.isArray(memStore.rooms)) return memStore;
    memStore = null;
    if (!people().length) return tempStore || (tempStore = seed());
    memStore = seed(); persist();
    return memStore;
  }
  function persist() { memStore = memStore || tempStore; try { localStorage.setItem(LS, JSON.stringify(memStore)); } catch (e) {} }
  function fail(status, error, extra) { return { ok: false, status: status, data: Object.assign({ ok: false, error: error }, extra || {}) }; }
  function okRes(data) { return { ok: true, status: 200, data: Object.assign({ ok: true }, data) }; }

  // Quy tắc trùng (giống máy chủ)
  var overlap = function (a1, a2, b1, b2) { return a1 < b2 && b1 < a2; };
  function localMeta() {
    var D = store(), locs = {};
    D.locations.forEach(function (l) { locs[l.id] = l; });
    return { canManage: canManage(), canEditAll: EDITORS.indexOf(role()) >= 0, kinds: KINDS, remindOptions: REMIND, locations: D.locations.slice(), rooms: D.rooms.map(function (r) { var l = locs[r.locationId]; return Object.assign({}, r, { kindLabel: KINDS[r.kind] || r.kind, locationName: l ? l.name : '', locationAddress: l ? l.address : '' }); }) };
  }
  function localRoomConflicts(room, slots, ex) {
    if (!room || room.kind === 'online') return [];
    var out = [];
    store().bookings.forEach(function (b) {
      if (b.status !== 'active' || !sameId(b.roomId, room.id) || ex.indexOf(String(b.id)) >= 0) return;
      slots.forEach(function (s) { if (b.day === s.day && overlap(s.start, s.end, b.start, b.end)) out.push({ id: b.id, day: b.day, start: b.start, end: b.end, title: b.title, by: b.createdName, message: roomLabel(room.name) + ' đã được ' + (b.createdName || 'người khác') + ' đặt từ ' + b.start + ' đến ' + b.end + ' ngày ' + dm(b.day) + ' («' + b.title + '»).' }); });
    });
    return out;
  }
  function localWarnings(ids, slots, ex) {
    var res = {}, order = [], today = vnNow().day;
    ids = ids.filter(function (x, i) { return x != null && ids.map(String).indexOf(String(x)) === i; });
    var add = function (id, kind, text) { var k = String(id); if (!res[k]) { res[k] = []; order.push(id); } if (!res[k].some(function (r) { return r.text === text; })) res[k].push({ kind: kind, text: text }); };
    var nameOf = function (id) { return personName(id) || (sameId(id, me().id) ? me().name : ''); };
    var cal = (typeof state !== 'undefined' && Array.isArray(state.v23Calendar)) ? state.v23Calendar : [];
    slots.forEach(function (s) {
      store().bookings.forEach(function (b) {
        if (b.status !== 'active' || b.day !== s.day || ex.indexOf(String(b.id)) >= 0 || !overlap(s.start, s.end, b.start, b.end)) return;
        var room = store().rooms.find(function (r) { return sameId(r.id, b.roomId); });
        var inIt = function (id) { return sameId(b.createdBy, id) || (b.attendees || []).some(function (a) { return sameId(a.id, id) && a.response !== 'declined'; }); };
        ids.forEach(function (id) { if (inIt(id)) add(id, 'meeting', 'Trùng cuộc họp «' + b.title + '» ' + b.start + '–' + b.end + ' ngày ' + dm(b.day) + (room ? ' (' + room.name + ')' : '')); });
      });
      cal.forEach(function (e) {
        if (!e || !e.start || s.day < e.start || s.day > (e.end || e.start)) return;
        var sid = String(e.id || '');
        if (sid.indexOf('wp_hol_') === 0 || e.kind === 'holiday' || e.category === 'holiday') { ids.forEach(function (id) { add(id, 'holiday', String(e.title || 'Ngày lễ').indexOf('Nghỉ lễ') === 0 ? e.title : 'Ngày nghỉ lễ: ' + e.title); }); return; }
        ids.forEach(function (id) {
          var n = nameOf(id); if (!n || low(e.person) !== low(n)) return;
          if (e.category === 'leave') { add(id, 'leave', 'Đang nghỉ: ' + e.title); return; }
          if (e.category === 'work' && sid.indexOf('wp_') === 0) { add(id, 'trip', e.title); return; }
          if (!/^\d\d:\d\d$/.test(e.time || '')) return;
          var end = /^\d\d:\d\d$/.test(e.endTime || '') && e.endTime > e.time ? e.endTime : minHm(hmMin(e.time) + 60);
          if (overlap(s.start, s.end, e.time, end)) add(id, 'busy', 'Bận: ' + e.title + ' lúc ' + e.time + ' ngày ' + dm(s.day));
        });
      });
      if (s.day === today) ids.forEach(function (id) { var p = people().find(function (x) { return sameId(x.id, id); }); var lab = { busy: 'Đang để trạng thái "Đang bận"', leave: 'Đang để trạng thái "Nghỉ phép"', meeting: 'Đang để trạng thái "Đang họp"' }[p && p.presence]; if (lab) add(id, 'presence', lab); });
    });
    return order.map(function (id) { return { userId: id, name: nameOf(id), reasons: res[String(id)] }; });
  }
  function localParse(b, base) {
    base = base || {};
    var o = { roomId: b.roomId != null ? b.roomId : base.roomId, title: String(b.title != null ? b.title : base.title || '').trim().slice(0, 160), day: b.day || base.day || '', start: b.start || base.start || '', end: b.end || base.end || '', content: String(b.content != null ? b.content : base.content || '').slice(0, 3000), link: String(b.link != null ? b.link : base.link || '').trim(), remindMin: b.remindMin != null ? Number(b.remindMin) : (base.remindMin != null ? base.remindMin : 15), attendees: Array.isArray(b.attendees) ? b.attendees : null, repeat: b.repeat === 'weekly' ? 'weekly' : '', repeatCount: Math.max(1, Math.min(12, Math.round(Number(b.repeatCount) || 1))) };
    var n = vnNow();
    if (!o.title) return 'Nhập tiêu đề cuộc họp.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(o.day)) return 'Chọn ngày họp.';
    if (!/^\d\d:\d\d$/.test(o.start) || !/^\d\d:\d\d$/.test(o.end)) return 'Chọn giờ bắt đầu và kết thúc (HH:MM).';
    if (o.end <= o.start) return 'Giờ kết thúc phải sau giờ bắt đầu.';
    if (hmMin(o.end) - hmMin(o.start) > 720) return 'Một cuộc họp tối đa 12 giờ.';
    if (o.link && !/^https?:\/\/[^\s<>"']+$/i.test(o.link)) return 'Link họp phải bắt đầu bằng http:// hoặc https://';
    if (REMIND.indexOf(o.remindMin) < 0) return 'Thời gian nhắc trước không hợp lệ.';
    if (o.day + ' ' + o.end <= n.day + ' ' + n.hm) return 'Không đặt phòng cho khung giờ đã qua.';
    return o;
  }
  var slotsOf = function (o) { var n = o.repeat === 'weekly' ? o.repeatCount : 1, out = []; for (var i = 0; i < n; i++) out.push({ day: addDays(o.day, i * 7), start: o.start, end: o.end }); return out; };
  function localBookingOut(b) {
    var D = store(), r = D.rooms.find(function (x) { return sameId(x.id, b.roomId); }) || {}, l = D.locations.find(function (x) { return sameId(x.id, r.locationId); }) || {}, m = me();
    var att = (b.attendees || []).map(function (a) { return { id: a.id, name: personName(a.id), response: a.response || '' }; });
    var mine = sameId(b.createdBy, m.id) || (!server && low(b.createdName) === low(m.name));
    return Object.assign({}, b, { roomName: r.name || '', roomColor: r.color || '#315be8', roomKind: r.kind || '', locationName: l.name || '', createdName: personName(b.createdBy) || b.createdName || '', attendees: att, link: b.link || (r.kind === 'online' ? r.link || '' : ''), mine: mine, invited: att.some(function (a) { return sameId(a.id, m.id); }), myResponse: (att.find(function (a) { return sameId(a.id, m.id); }) || {}).response || '', canEdit: b.status === 'active' && (mine || EDITORS.indexOf(role()) >= 0) });
  }
  /** API giả cho bản offline – cùng đường dẫn & dạng dữ liệu với máy chủ */
  function localApi(method, path, b) {
    var D = store(), m;
    var roomOf = function (id) { return D.rooms.find(function (r) { return sameId(r.id, id); }); };
    if (path === '/api/calendar54/meta') return okRes(localMeta());
    if ((m = /^\/api\/calendar54\/(locations|rooms)(?:\/(\d+))?$/.exec(path))) {
      if (!canManage()) return fail(403, 'Chỉ Admin, Hành chính nhân sự hoặc Ban giám đốc được sửa danh mục phòng họp.');
      var list = D[m[1]], id = m[2] ? Number(m[2]) : 0, cur = id ? list.find(function (x) { return x.id === id; }) : null;
      if (id && !cur) return fail(404, 'Không tìm thấy.');
      if (method === 'DELETE') {
        if (m[1] === 'locations' && D.rooms.some(function (r) { return sameId(r.locationId, id); })) return fail(409, 'Địa điểm đang có phòng họp – chuyển hoặc xoá các phòng trước (hoặc chọn "Ngưng dùng").');
        if (m[1] === 'rooms' && D.bookings.some(function (x) { return sameId(x.roomId, id); })) { cur.active = false; persist(); return okRes(Object.assign({ disabled: true, message: 'Phòng đã có lịch đặt nên được chuyển sang "Ngưng dùng" thay vì xoá.' }, localMeta())); }
        list.splice(list.indexOf(cur), 1); persist(); return okRes(localMeta());
      }
      var name = String(b.name || '').trim().slice(0, 120);
      if (!name) return fail(400, m[1] === 'rooms' ? 'Nhập tên phòng họp.' : 'Nhập tên địa điểm.');
      var o;
      if (m[1] === 'locations') o = { name: name, address: String(b.address || '').slice(0, 300), note: String(b.note || '').slice(0, 500), active: b.active !== false, sort: Number(b.sort) || 0 };
      else {
        if (b.link && !/^https?:\/\/[^\s<>"']+$/i.test(b.link)) return fail(400, 'Link họp trực tuyến phải bắt đầu bằng http:// hoặc https://');
        o = { name: name, locationId: b.locationId ? Number(b.locationId) : null, kind: KINDS[b.kind] ? b.kind : 'small', capacity: Math.max(0, Math.round(Number(b.capacity) || 0)), equipment: String(b.equipment || '').slice(0, 300), color: /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '#315be8', link: String(b.link || '').trim(), note: String(b.note || '').slice(0, 500), active: b.active !== false, sort: Number(b.sort) || 0 };
      }
      if (cur) Object.assign(cur, o); else { o.id = ++D.seq; list.push(o); id = o.id; }
      persist(); return okRes(Object.assign({ id: id }, localMeta()));
    }
    if (path === '/api/calendar54/bookings' && method === 'GET') return okRes({ bookings: D.bookings.filter(function (x) { return x.status === 'active'; }).map(localBookingOut) });
    if (path === '/api/calendar54/mine') { var n = vnNow(), u = me(); return okRes({ bookings: D.bookings.filter(function (x) { return x.status === 'active' && x.day >= n.day && x.day <= addDays(n.day, 7) && x.day + ' ' + x.end > n.day + ' ' + n.hm; }).map(localBookingOut).filter(function (x) { return x.mine || (x.invited && x.myResponse !== 'declined'); }).sort(function (a, c) { return (a.day + a.start).localeCompare(c.day + c.start); }) }); }
    if (path === '/api/calendar54/check' || (path === '/api/calendar54/bookings' && method === 'POST')) {
      var o2 = localParse(b); if (typeof o2 === 'string') return fail(400, o2);
      var room = roomOf(o2.roomId); if (!room) return fail(400, 'Chọn phòng họp.');
      if (!room.active) return fail(400, roomLabel(room.name) + ' đang ngưng sử dụng.');
      var slots = slotsOf(o2), ex = b.excludeId ? [String(b.excludeId)] : [];
      var rc = localRoomConflicts(room, slots, ex), u2 = me();
      var att = (o2.attendees || []).filter(function (x) { return !sameId(x, u2.id); });
      if (path === '/api/calendar54/check') return okRes({ roomConflicts: rc, people: localWarnings(att.concat(b.includeMe ? [u2.id] : []), slots, ex), online: room.kind === 'online' });
      if (rc.length) return fail(409, rc[0].message + (rc.length > 1 ? ' (và ' + (rc.length - 1) + ' khung giờ khác bị trùng)' : ''), { roomConflicts: rc });
      var warn = localWarnings(att.concat([u2.id]), slots, []);
      if (warn.length && !b.confirm) return fail(409, 'Một số người tham gia đang bận / nghỉ trong khung giờ này. Kiểm tra lại hoặc vẫn lưu.', { needConfirm: true, people: warn });
      var series = slots.length > 1 ? 's' + Date.now().toString(36) : '', ids = [];
      slots.forEach(function (s) { var bk = { id: ++D.seq, roomId: room.id, title: o2.title, day: s.day, start: s.start, end: s.end, content: o2.content, link: o2.link, remindMin: o2.remindMin, seriesId: series, status: 'active', createdBy: u2.id, createdName: u2.name, attendees: att.map(function (x) { return { id: x, response: '' }; }) }; D.bookings.push(bk); ids.push(bk.id); });
      persist(); return okRes({ ids: ids, booking: localBookingOut(D.bookings.find(function (x) { return x.id === ids[0]; })) });
    }
    if ((m = /^\/api\/calendar54\/bookings\/(\d+)(?:\/(cancel|respond))?$/.exec(path))) {
      var bk2 = D.bookings.find(function (x) { return x.id === Number(m[1]); });
      if (!bk2 || bk2.status !== 'active') return fail(404, 'Không tìm thấy cuộc họp (có thể đã huỷ).');
      var view = localBookingOut(bk2);
      if (method === 'GET') return okRes({ booking: view });
      if (m[2] === 'respond') {
        var a = (bk2.attendees || []).find(function (x) { return sameId(x.id, me().id); });
        if (!a) return fail(403, 'Anh/chị không có trong danh sách mời của cuộc họp này.');
        a.response = b.response === 'declined' ? 'declined' : 'accepted'; persist(); return okRes({ booking: localBookingOut(bk2) });
      }
      if (!view.canEdit) return fail(403, 'Chỉ người đặt phòng, Admin hoặc HCNS được ' + (m[2] ? 'huỷ' : 'sửa') + ' cuộc họp này.');
      if (m[2] === 'cancel') {
        var nn = vnNow(), cl = b.series && bk2.seriesId ? D.bookings.filter(function (x) { return x.seriesId === bk2.seriesId && x.status === 'active' && x.day >= bk2.day && (x.day + ' ' + x.end > nn.day + ' ' + nn.hm || x.id === bk2.id); }) : [bk2];
        cl.forEach(function (x) { x.status = 'cancelled'; }); persist(); return okRes({ cancelled: cl.map(function (x) { return x.id; }) });
      }
      var o3 = localParse(Object.assign({}, b, { repeat: '' }), bk2); if (typeof o3 === 'string') return fail(400, o3);
      var room3 = roomOf(o3.roomId); if (!room3) return fail(400, 'Chọn phòng họp.');
      var sl = slotsOf(o3), rc3 = localRoomConflicts(room3, sl, [String(bk2.id)]);
      if (rc3.length) return fail(409, rc3[0].message, { roomConflicts: rc3 });
      var att3 = o3.attendees ? o3.attendees.filter(function (x) { return !sameId(x, bk2.createdBy); }) : bk2.attendees.map(function (x) { return x.id; });
      var w3 = localWarnings(att3.concat([bk2.createdBy]), sl, [String(bk2.id)]);
      if (w3.length && !b.confirm) return fail(409, 'Một số người tham gia đang bận / nghỉ trong khung giờ này. Kiểm tra lại hoặc vẫn lưu.', { needConfirm: true, people: w3 });
      var moved = o3.day !== bk2.day || o3.start !== bk2.start || o3.end !== bk2.end || !sameId(o3.roomId, bk2.roomId);
      var oldAtt = {}; bk2.attendees.forEach(function (x) { oldAtt[String(x.id)] = x.response; });
      Object.assign(bk2, { roomId: room3.id, title: o3.title, day: o3.day, start: o3.start, end: o3.end, content: o3.content, link: o3.link, remindMin: o3.remindMin, attendees: att3.map(function (x) { return { id: x, response: moved ? '' : (oldAtt[String(x)] || '') }; }) });
      persist(); return okRes({ booking: localBookingOut(bk2) });
    }
    return fail(404, 'Không hỗ trợ trong bản xem thử.');
  }
  function call(method, path, body) {
    if (server) return G.api(path, { method: method, body: body });
    try { return Promise.resolve(localApi(method, path, body || {})); } catch (e) { return Promise.resolve(fail(400, e.message)); }
  }

  // ================================================================ DỮ LIỆU ĐANG HIỂN THỊ
  var S = { meta: null, metaAt: 0, bookings: [], from: '', to: '', at: 0, loading: false, mine: [], mineAt: 0 };
  function rooms(all) { return ((S.meta && S.meta.rooms) || []).filter(function (r) { return all || r.active; }); }
  function loadMeta(force) {
    if (S.metaLoading || (!force && S.meta && Date.now() - S.metaAt < 120000)) return Promise.resolve(S.meta);
    S.metaLoading = true;
    return call('GET', '/api/calendar54/meta').then(function (r) { S.metaLoading = false; if (r.ok) { S.meta = r.data; S.metaAt = Date.now(); } return S.meta; }, function () { S.metaLoading = false; });
  }
  function want(from, to) {
    if (!server) { S.bookings = localApi('GET', '/api/calendar54/bookings', {}).data.bookings; S.from = '0000'; S.to = '9999'; return false; }
    if (S.loading) return false;
    var fresh = Date.now() - S.at < 60000;
    if (S.from && from >= S.from && to <= S.to && fresh) return false;
    S.loading = true;
    var f = addDays(from, -7), t = addDays(to, 7);
    G.api('/api/calendar54/bookings?from=' + f + '&to=' + t).then(function (r) {
      S.loading = false;
      if (r.ok) { S.bookings = r.data.bookings || []; S.from = f; S.to = t; S.at = Date.now(); rerender(); }
    }, function () { S.loading = false; });
    return true;
  }
  function refresh() { S.at = 0; S.from = ''; S.mineAt = 0; if (!server) want('', ''); loadMine(true); rerender(); }
  function visibleRange() {
    try {
      var p = state.v23CalendarPrefs, d = new Date(p.date + 'T12:00:00');
      var f = new Date(d.getFullYear(), d.getMonth(), 1, 12); f.setDate(f.getDate() - 7);
      var t = new Date(d.getFullYear(), d.getMonth() + 1, 7, 12);
      var iso = function (x) { return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
      return [iso(f), iso(t)];
    } catch (e) { var n = vnNow().day; return [addDays(n, -35), addDays(n, 42)]; }
  }
  function ensure() {
    loadMeta().then(function (m) { if (m && !S.metaPainted) { S.metaPainted = true; rerender(); } });
    var r = visibleRange(); want(r[0], r[1]);
    if (!(G.people || []).length && G.loadPeople && !S.peopleAsked) { S.peopleAsked = true; G.loadPeople().then(rerender, function () {}); }
  }
  function forDay(day) { return S.bookings.filter(function (b) { return b.day === day && b.status !== 'cancelled'; }).sort(function (a, b) { return (a.start + a.roomName).localeCompare(b.start + b.roomName); }); }

  // ================================================================ LỊCH THÁNG / TUẦN / NGÀY
  function events(day) {
    return forDay(day).map(function (b) {
      return { id: 'bk_' + b.id, bookingId: b.id, title: b.title, person: b.createdName, category: 'room', start: b.day, end: b.day, time: b.start, endTime: b.end, room: b.roomName, color: b.roomColor, detail: '' };
    });
  }

  // ================================================================ LƯỚI PHÒNG HỌP THEO NGÀY
  function roomsView(day) {
    ensure();
    var list = rooms(), L = G.lunar, n = vnNow();
    var head = '<div class="c54-gridtools"><div><b>Lịch phòng họp</b><span class="c54-muted"> · ' + E(new Date(day + 'T12:00:00').toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric' })) + (L ? ' · Âm lịch ' + E(L.label(day).replace(' AL', '')) : '') + '</span></div><div class="c54-gridacts">' +
      (canManage() ? '<button class="ghost" data-c54="manage">⚙ Quản lý phòng</button>' : '') + '<button class="btn" data-c54="new" data-day="' + E(day) + '">＋ Đặt phòng</button></div></div>';
    if (!S.meta) return head + '<div class="c54-empty">Đang tải danh sách phòng họp…</div>';
    if (!list.length) return head + '<div class="c54-empty"><b>Chưa có phòng họp nào.</b><br>' + (canManage() ? 'Bấm "Quản lý phòng" để thêm địa điểm và phòng họp.' : 'Admin / Hành chính nhân sự sẽ khai báo phòng họp trong Trung tâm quản trị.') + '</div>';
    var hours = [];
    for (var h = GRID_FROM; h < GRID_TO; h++) hours.push(h);
    var H = (GRID_TO - GRID_FROM) * 2 * ROW;
    var nowLine = day === n.day && hmMin(n.hm) >= GRID_FROM * 60 && hmMin(n.hm) <= GRID_TO * 60 ? '<i class="c54-now" style="top:' + ((hmMin(n.hm) - GRID_FROM * 60) / 30 * ROW) + 'px"></i>' : '';
    var bks = forDay(day);
    var cols = list.map(function (r) {
      var mine = bks.filter(function (b) { return sameId(b.roomId, r.id); });
      // phòng online: các cuộc họp song song chia cột
      var lanes = [];
      mine.forEach(function (b) { var i = 0; while (lanes[i] && lanes[i].some(function (x) { return overlap(b.start, b.end, x.start, x.end); })) i++; (lanes[i] = lanes[i] || []).push(b); b._lane = i; });
      var nl = Math.max(1, lanes.length);
      var blocks = mine.map(function (b) {
        var s = Math.max(GRID_FROM * 60, hmMin(b.start)), e = Math.min(GRID_TO * 60, hmMin(b.end));
        if (e <= s) return '';
        var top = (s - GRID_FROM * 60) / 30 * ROW, ht = Math.max(ROW - 2, (e - s) / 30 * ROW - 2);
        var cls = (b.mine ? ' mine' : '') + (b.invited ? ' invited' : '') + (ht < ROW * 1.6 ? ' short' : '');
        return '<button type="button" class="c54-block' + cls + '" data-c54="open" data-id="' + Number(b.id) + '" style="top:' + top + 'px;height:' + ht + 'px;left:calc(' + (100 / nl * b._lane) + '% + 2px);width:calc(' + (100 / nl) + '% - 4px);--rc:' + E(b.roomColor) + '" title="' + E(b.start + '–' + b.end + ' · ' + b.title + ' · ' + b.createdName) + '"><b>' + E(b.title) + '</b><small>' + E(b.start + '–' + b.end) + ' · ' + E(b.createdName) + '</small></button>';
      }).join('');
      return '<div class="c54-col" data-c54="slot" data-room="' + Number(r.id) + '" data-day="' + E(day) + '" style="height:' + H + 'px">' + blocks + nowLine + '</div>';
    }).join('');
    var heads = list.map(function (r) { return '<div class="c54-colhead" style="--rc:' + E(r.color) + '"><b>' + E(r.name) + '</b><small>' + E((r.kind === 'online' ? 'Trực tuyến' : (r.capacity ? r.capacity + ' chỗ' : KINDS[r.kind] || '')) + (r.locationName ? ' · ' + r.locationName : '')) + '</small></div>'; }).join('');
    var times = hours.map(function (h) { return '<div class="c54-hour" style="height:' + (ROW * 2) + 'px"><span>' + pad(h) + ':00</span></div>'; }).join('');
    var tmpl = 'grid-template-columns:56px repeat(' + list.length + ',minmax(150px,1fr))';
    return head + '<div class="c54-gridwrap"><div class="c54-grid" style="' + tmpl + '"><div class="c54-corner"></div>' + heads + '<div class="c54-times">' + times + '</div>' + cols + '</div></div>' +
      '<p class="c54-hint">Bấm vào ô trống để đặt nhanh · Khối màu = phòng đã đặt' + (list.some(function (r) { return r.kind === 'online'; }) ? ' · Phòng trực tuyến cho phép họp song song' : '') + '</p>';
  }

  // ================================================================ FORM ĐẶT / SỬA PHÒNG
  var F = null; // trạng thái form đang mở
  function roomOptions(sel) {
    var list = rooms(), groups = {};
    list.forEach(function (r) { var k = r.locationName || (r.kind === 'online' ? 'Trực tuyến' : 'Khác'); (groups[k] = groups[k] || []).push(r); });
    return Object.keys(groups).map(function (g) { return '<optgroup label="' + E(g) + '">' + groups[g].map(function (r) { return '<option value="' + Number(r.id) + '"' + (sameId(r.id, sel) ? ' selected' : '') + '>' + E(r.name + (r.capacity ? ' · ' + r.capacity + ' chỗ' : '') + (r.kind === 'online' ? ' · trực tuyến' : '')) + '</option>'; }).join('') + '</optgroup>'; }).join('');
  }
  function timeOptions(sel, from, to) {
    var o = '';
    for (var m = from; m <= to; m += 15) { var v = minHm(m); o += '<option' + (v === sel ? ' selected' : '') + '>' + v + '</option>'; }
    if (sel && o.indexOf('>' + sel + '<') < 0) o = '<option selected>' + E(sel) + '</option>' + o;
    return o;
  }
  function openForm(opts) {
    opts = opts || {};
    ensure();
    if (!S.meta) { loadMeta(true).then(function (m) { if (m) openForm(opts); else toast('Chưa tải được danh sách phòng họp'); }); return; }
    if (!rooms().length) { toast(canManage() ? 'Chưa có phòng họp – thêm phòng trong mục Quản lý phòng.' : 'Chưa có phòng họp nào – liên hệ Admin / HCNS để khai báo phòng.'); if (canManage()) openManager(); return; }
    var b = opts.booking || null, n = vnNow();
    var day = b ? b.day : opts.day || (typeof state !== 'undefined' && state.v23CalendarPrefs && state.v23CalendarPrefs.date) || n.day;
    if (!b && day < n.day) day = n.day;
    var start = b ? b.start : opts.start || (day === n.day ? minHm(Math.min(19 * 60, Math.ceil((hmMin(n.hm) + 5) / 30) * 30)) : '09:00');
    var end = b ? b.end : opts.end || minHm(Math.min(hmMin(start) + 60, 23 * 60 + 45));
    var me0 = me();
    F = { id: b ? b.id : 0, seriesId: b ? b.seriesId : '', attendees: b ? b.attendees.map(function (a) { return a.id; }) : (opts.attendees || []), confirm: false, warn: null, rc: [] };
    var room = b ? b.roomId : opts.roomId || rooms()[0].id;
    var html = '<div class="c54-form">' +
      '<div class="between"><h2>' + (b ? 'Sửa cuộc họp' : 'Đặt phòng họp') + '</h2><button class="ghost" data-c54="close">✕</button></div>' +
      '<div class="c54-fgrid">' +
      '<label class="full">Tiêu đề cuộc họp<input class="field" id="c54_title" maxlength="160" placeholder="Ví dụ: Họp triển khai dự án Tam Bình" value="' + E(b ? b.title : opts.title || '') + '"></label>' +
      '<label class="full">Phòng họp<select class="field" id="c54_room">' + roomOptions(room) + '</select><small class="c54-roominfo" id="c54_roominfo"></small></label>' +
      '<label>Ngày<input class="field" type="date" id="c54_day" min="' + E(n.day) + '" value="' + E(day) + '"></label>' +
      '<div class="c54-time2"><label>Bắt đầu<select class="field" id="c54_start">' + timeOptions(start, 6 * 60, 22 * 60) + '</select></label><label>Kết thúc<select class="field" id="c54_end">' + timeOptions(end, 6 * 60 + 15, 23 * 60) + '</select></label></div>' +
      (b ? '' : '<label>Lặp lại<select class="field" id="c54_repeat"><option value="">Không lặp lại</option><option value="weekly">Hằng tuần</option></select></label><label id="c54_countwrap" hidden>Số buổi<select class="field" id="c54_count">' + [2, 3, 4, 5, 6, 8, 10, 12].map(function (k) { return '<option value="' + k + '"' + (k === 4 ? ' selected' : '') + '>' + k + ' buổi</option>'; }).join('') + '</select></label>') +
      '<label>Nhắc trước (trợ lý)<select class="field" id="c54_remind">' + REMIND.map(function (k) { var cur = b ? b.remindMin : 15; return '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + (k ? k + ' phút' : 'Không nhắc') + '</option>'; }).join('') + '</select></label>' +
      '<div class="full c54-people"><span class="c54-lab">Người tham gia <small id="c54_count_att"></small></span><div class="c54-chips" id="c54_chips"></div>' +
      '<div class="c54-search"><input class="field" id="c54_q" autocomplete="off" placeholder="Tìm tên đồng nghiệp để mời…"><div class="c54-drop" id="c54_drop" hidden></div></div></div>' +
      '<label class="full">Nội dung / chương trình<textarea class="field" id="c54_content" rows="3" maxlength="3000" placeholder="Mục tiêu, nội dung cần chuẩn bị…">' + E(b ? b.content : '') + '</textarea></label>' +
      '<label class="full">Link họp / tài liệu (tuỳ chọn)<input class="field" id="c54_link" placeholder="https://meet.google.com/…" value="' + E(b ? b.link : '') + '"></label>' +
      '</div>' +
      '<div id="c54_check" class="c54-check" aria-live="polite"></div>' +
      '<p class="c54-note">' + E((state && state.assistantName) || 'Goku Bell') + ' sẽ nhắc tất cả người tham gia trước giờ họp · Người được mời nhận thông báo ngay khi lưu' + (server ? '' : ' (bản xem thử: lưu trên trình duyệt này)') + '.</p>' +
      '<div class="c54-actions"><button class="ghost" data-c54="close">Huỷ</button><button class="btn" id="c54_save" data-c54="save">' + (b ? 'Lưu thay đổi' : 'Đặt phòng') + '</button></div></div>';
    var bg = G.modal(html, true);
    bg.classList.add('c54-modalbg');
    void me0;
    paintChips(); paintRoomInfo(); scheduleCheck();
  }
  function val(id) { var el = document.getElementById(id); return el ? el.value : ''; }
  function formBody() {
    return { roomId: Number(val('c54_room')), title: val('c54_title').trim(), day: val('c54_day'), start: val('c54_start'), end: val('c54_end'), remindMin: Number(val('c54_remind')), content: val('c54_content'), link: val('c54_link').trim(), attendees: F.attendees.slice(), repeat: val('c54_repeat') || '', repeatCount: Number(val('c54_count') || 1), excludeId: F.id || undefined };
  }
  function paintRoomInfo() {
    var el = document.getElementById('c54_roominfo'); if (!el) return;
    var r = rooms().find(function (x) { return sameId(x.id, val('c54_room')); });
    el.innerHTML = r ? '<i style="background:' + E(r.color) + '"></i>' + E([KINDS[r.kind] || '', r.capacity ? r.capacity + ' chỗ' : '', r.equipment, r.locationAddress || r.locationName].filter(Boolean).join(' · ')) : '';
    var ln = document.getElementById('c54_link'); if (r && r.kind === 'online' && ln && !ln.value && r.link) ln.placeholder = r.link + ' (link mặc định của phòng)';
  }
  function warnOf(id) { var w = F && F.warn && F.warn.find(function (x) { return sameId(x.userId, id); }); return w ? w.reasons.map(function (x) { return x.text; }).join(' · ') : ''; }
  function paintChips() {
    var el = document.getElementById('c54_chips'); if (!el || !F) return;
    el.innerHTML = F.attendees.length ? F.attendees.map(function (id) {
      var w = warnOf(id), nm = personName(id) || ('#' + id);
      return '<span class="c54-chip' + (w ? ' warn' : '') + '" title="' + E(w || nm) + '">' + (G.avatarHtml ? G.avatarHtml(G.personOf ? (G.personOf(id) || nm) : nm, 22) : '') + '<span>' + E(nm) + '</span>' + (w ? '<b>!</b>' : '') + '<button type="button" data-c54="unpick" data-id="' + E(id) + '" aria-label="Bỏ ' + E(nm) + '">✕</button></span>';
    }).join('') : '<span class="c54-muted">Chưa mời ai – tìm và chọn đồng nghiệp bên dưới.</span>';
    var c = document.getElementById('c54_count_att'); if (c) c.textContent = F.attendees.length ? '(' + F.attendees.length + ' người)' : '';
  }
  function paintDrop() {
    var el = document.getElementById('c54_drop'), q = fold(val('c54_q')); if (!el) return;
    var m0 = me(), list = people().filter(function (p) { return !sameId(p.id, m0.id) && F.attendees.map(String).indexOf(String(p.id)) < 0 && (!q || fold(p.name + ' ' + (p.title || '') + ' ' + (p.username || '')).indexOf(q) >= 0); }).slice(0, 12);
    el.hidden = !list.length && !q;
    el.innerHTML = list.length ? list.map(function (p) { return '<button type="button" data-c54="pick" data-id="' + E(p.id) + '">' + (G.avatarHtml ? G.avatarHtml(p, 26) : '') + '<span><b>' + E(p.name) + '</b><small>' + E(p.title || p.roleTitle || '') + '</small></span></button>'; }).join('') : '<div class="c54-muted" style="padding:8px 10px">Không tìm thấy đồng nghiệp phù hợp.</div>';
  }
  var checkTimer = null, checkSeq = 0;
  function scheduleCheck() { clearTimeout(checkTimer); checkTimer = setTimeout(runCheck, 250); if (F) { F.confirm = false; setSaveLabel(); } }
  function setSaveLabel() { var s = document.getElementById('c54_save'); if (s && F) { s.textContent = F.confirm ? 'Vẫn lưu (bỏ qua cảnh báo)' : (F.id ? 'Lưu thay đổi' : 'Đặt phòng'); s.classList.toggle('c54-warnbtn', !!F.confirm); } }
  function runCheck() {
    if (!F || !document.getElementById('c54_room')) return;
    var b = formBody(), box = document.getElementById('c54_check');
    if (!b.title) b.title = '(kiểm tra)';
    b.includeMe = true;
    var seq = ++checkSeq;
    call('POST', '/api/calendar54/check', b).then(function (r) {
      if (seq !== checkSeq || !F || !box) return;
      if (!r.ok) { F.warn = null; F.rc = []; box.innerHTML = '<div class="c54-alert info">' + E(r.data && r.data.error || 'Chưa kiểm tra được lịch trùng') + '</div>'; paintChips(); return; }
      F.rc = r.data.roomConflicts || []; F.warn = r.data.people || [];
      paintCheck();
    });
  }
  function paintCheck(extraMsg) {
    var box = document.getElementById('c54_check'); if (!box || !F) return;
    var h = '';
    if (F.rc.length) h += '<div class="c54-alert bad"><b>✕ Không đặt được – phòng đã có lịch</b><ul>' + F.rc.slice(0, 6).map(function (c) { return '<li>' + E(c.message) + '</li>'; }).join('') + '</ul><small>Chọn phòng khác hoặc đổi giờ.</small></div>';
    if (F.warn && F.warn.length) h += '<div class="c54-alert warn"><b>⚠ ' + F.warn.length + ' người có thể không tham gia được</b><ul>' + F.warn.map(function (w) { return '<li><b>' + E(sameId(w.userId, me().id) ? w.name + ' (bạn)' : w.name) + '</b>: ' + w.reasons.map(function (x) { return E(x.text); }).join(' · ') + '</li>'; }).join('') + '</ul><small>Bạn vẫn có thể lưu – hệ thống sẽ hỏi xác nhận.</small></div>';
    if (!h) h = '<div class="c54-alert ok">✓ Phòng trống' + (F.attendees.length ? ' · mọi người tham gia đều rảnh' : '') + ' trong khung giờ này.</div>';
    if (extraMsg) h = '<div class="c54-alert bad">' + E(extraMsg) + '</div>' + h;
    box.innerHTML = h;
    paintChips();
  }
  function save() {
    if (!F) return;
    var b = formBody(), btn = document.getElementById('c54_save');
    if (!b.title) { paintCheck('Nhập tiêu đề cuộc họp.'); document.getElementById('c54_title').focus(); return; }
    if (F.confirm) b.confirm = true;
    if (btn) btn.disabled = true;
    var p = F.id ? call('PUT', '/api/calendar54/bookings/' + Number(F.id), b) : call('POST', '/api/calendar54/bookings', b);
    p.then(function (r) {
      if (btn) btn.disabled = false;
      if (r.ok) {
        G.closeModal(); F = null;
        toast(b.repeat === 'weekly' && r.data.ids ? 'Đã đặt ' + r.data.ids.length + ' buổi họp lặp lại hằng tuần' : (b.excludeId ? 'Đã cập nhật cuộc họp' : 'Đã đặt phòng · đã gửi lời mời tới ' + b.attendees.length + ' người'));
        try { if (state.v23CalendarPrefs) { state.v23CalendarPrefs.date = b.day; } } catch (e) {}
        refresh(); return;
      }
      var d = r.data || {};
      if (d.roomConflicts) { F.rc = d.roomConflicts; F.confirm = false; setSaveLabel(); paintCheck(); return; }
      if (d.needConfirm) { F.rc = []; F.warn = d.people || []; F.confirm = true; setSaveLabel(); paintCheck(); return; }
      paintCheck(d.error || 'Không lưu được');
    });
  }

  // ================================================================ CHI TIẾT CUỘC HỌP
  var RESP = { '': ['Chưa trả lời', ''], accepted: ['Tham gia', 'ok'], declined: ['Từ chối', 'bad'] };
  function open(id) {
    var local = S.bookings.find(function (x) { return sameId(x.id, id); });
    var show = function (b) {
      var L = G.lunar, n = vnNow(), past = b.day + ' ' + b.end <= n.day + ' ' + n.hm;
      var html = '<div class="c54-detail"><div class="between"><h2><i class="c54-dot" style="background:' + E(b.roomColor) + '"></i>' + E(b.title) + '</h2><button class="ghost" data-c54="close">✕</button></div>' +
        '<div class="c54-dl">' +
        '<div><span>Thời gian</span><b>' + E(b.start + '–' + b.end) + ', ' + E(new Date(b.day + 'T12:00:00').toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric' })) + (L ? '<small> · ' + E(L.describe(b.day)) + '</small>' : '') + '</b></div>' +
        '<div><span>Phòng</span><b>' + E(b.roomName) + (b.locationName ? '<small> · ' + E(b.locationName) + '</small>' : '') + '</b></div>' +
        '<div><span>Người đặt</span><b>' + E(b.createdName) + '</b></div>' +
        '<div><span>Nhắc trước</span><b>' + (b.remindMin ? E(b.remindMin + ' phút (trợ lý gửi thông báo cho mọi người)') : 'Không nhắc') + '</b></div>' +
        (b.seriesId ? '<div><span>Lặp lại</span><b>Hằng tuần</b></div>' : '') +
        (b.link ? '<div><span>Link</span><b><a href="' + E(b.link) + '" target="_blank" rel="noopener noreferrer">' + E(b.link) + '</a></b></div>' : '') +
        '</div>' +
        (b.content ? '<div class="c54-content">' + E(b.content) + '</div>' : '') +
        '<h3 class="c54-h3">Người tham gia (' + (b.attendees.length + 1) + ')</h3><div class="c54-attlist">' +
        '<div class="c54-att">' + (G.avatarHtml ? G.avatarHtml(G.personOf ? (G.personOf(b.createdBy) || b.createdName) : b.createdName, 28) : '') + '<span>' + E(b.createdName) + '<small>Người tổ chức</small></span></div>' +
        b.attendees.map(function (a) { var rs = RESP[a.response] || RESP['']; return '<div class="c54-att">' + (G.avatarHtml ? G.avatarHtml(G.personOf ? (G.personOf(a.id) || a.name) : a.name, 28) : '') + '<span>' + E(a.name || personName(a.id) || '#' + a.id) + '<small class="' + rs[1] + '">' + rs[0] + '</small></span></div>'; }).join('') + '</div>' +
        '<div class="c54-actions">' +
        (b.invited && !past ? '<button class="ghost' + (b.myResponse === 'declined' ? ' on' : '') + '" data-c54="respond" data-v="declined" data-id="' + Number(b.id) + '">Từ chối</button><button class="ghost' + (b.myResponse === 'accepted' ? ' on' : '') + '" data-c54="respond" data-v="accepted" data-id="' + Number(b.id) + '">✓ Tham gia</button>' : '') +
        (b.canEdit && !past ? '<button class="ghost c54-danger" data-c54="cancel" data-id="' + Number(b.id) + '">Huỷ cuộc họp</button><button class="btn" data-c54="edit" data-id="' + Number(b.id) + '">Sửa</button>' : '<button class="ghost" data-c54="close">Đóng</button>') +
        '</div></div>';
      G.modal(html, false).classList.add('c54-modalbg');
    };
    if (local && local.attendees) show(local);
    call('GET', '/api/calendar54/bookings/' + Number(id)).then(function (r) {
      if (r.ok) { var i = S.bookings.findIndex(function (x) { return sameId(x.id, id); }); if (i >= 0) S.bookings[i] = r.data.booking; if (!local || document.querySelector('.c54-detail')) show(r.data.booking); }
      else if (!local) toast((r.data && r.data.error) || 'Không mở được cuộc họp');
    });
  }
  function cancel(id) {
    var b = S.bookings.find(function (x) { return sameId(x.id, id); }) || {};
    var ask = function (series) {
      return G.ask((series ? 'Huỷ cuộc họp «' + b.title + '» và các buổi lặp lại sau đó?' : 'Huỷ cuộc họp «' + (b.title || '') + '»?') + '\nNgười tham gia sẽ nhận thông báo huỷ.', { title: 'Huỷ cuộc họp', ok: 'Huỷ cuộc họp', cancel: 'Không', danger: true, input: '', placeholder: 'Lý do (tuỳ chọn)' }).then(function (reason) {
        if (reason === null || reason === false) return;
        call('POST', '/api/calendar54/bookings/' + Number(id) + '/cancel', { series: !!series, reason: reason || '' }).then(function (r) { if (r.ok) { G.closeModal(); toast('Đã huỷ ' + (r.data.cancelled || []).length + ' cuộc họp'); refresh(); } else toast((r.data && r.data.error) || 'Không huỷ được'); });
      });
    };
    if (b.seriesId) G.ask('Cuộc họp này lặp lại hằng tuần. Anh/chị muốn huỷ?', { title: 'Huỷ cuộc họp lặp lại', ok: 'Buổi này và các buổi sau', cancel: 'Chỉ buổi này' }).then(function (all) { ask(!!all); });
    else ask(false);
  }

  // ================================================================ QUẢN LÝ PHÒNG HỌP (Trung tâm quản trị / HCNS · BOD)
  var A = { edit: null }; // { type: 'room' | 'location', item }
  function adminInner() {
    if (!S.meta) { loadMeta(true).then(function () { paintAdmin(); rerender(); }); return '<p class="c54-muted">Đang tải danh mục phòng họp…</p>'; }
    var m = S.meta, can = canManage(), locs = m.locations || [], rs = m.rooms || [];
    var locName = function (id) { var l = locs.find(function (x) { return sameId(x.id, id); }); return l ? l.name : '—'; };
    var h = '<div class="c54-admin-intro"><div><h3>Phòng họp & địa điểm</h3><p>Danh mục dùng cho chức năng <b>Đặt phòng họp</b> trên Lịch công ty. ' + (can ? 'Admin, Hành chính nhân sự và Ban giám đốc được thêm / sửa / ngưng dùng.' : 'Chỉ Admin, Hành chính nhân sự và Ban giám đốc được chỉnh sửa – anh/chị đang ở chế độ xem.') + '</p></div>' +
      (can ? '<div class="c54-gridacts"><button class="ghost" data-c54="loc-new">＋ Địa điểm</button><button class="btn" data-c54="room-new">＋ Phòng họp</button></div>' : '') + '</div>';
    if (A.edit && can) h += editorHtml();
    h += '<div class="c54-acard"><div class="c54-acard-h"><b>Địa điểm họp</b><span class="c54-muted">' + locs.length + ' địa điểm</span></div>' +
      (locs.length ? '<div class="c54-table">' + locs.map(function (l) { var n = rs.filter(function (r) { return sameId(r.locationId, l.id); }).length; return '<div class="c54-row"><div class="c54-rmain"><b>' + E(l.name) + '</b><small>' + E(l.address || 'Chưa nhập địa chỉ') + '</small></div><span class="c54-pill">' + n + ' phòng</span>' + (l.active ? '' : '<span class="c54-pill off">Ngưng dùng</span>') + (can ? '<button class="ghost sm" data-c54="loc-edit" data-id="' + Number(l.id) + '">Sửa</button>' : '') + '</div>'; }).join('') + '</div>' : '<p class="c54-muted">Chưa có địa điểm.</p>') + '</div>';
    h += '<div class="c54-acard"><div class="c54-acard-h"><b>Phòng họp</b><span class="c54-muted">' + rs.filter(function (r) { return r.active; }).length + ' đang dùng / ' + rs.length + ' phòng</span></div>' +
      (rs.length ? '<div class="c54-table">' + rs.map(function (r) { return '<div class="c54-row' + (r.active ? '' : ' off') + '"><i class="c54-swatch" style="background:' + E(r.color) + '"></i><div class="c54-rmain"><b>' + E(r.name) + '</b><small>' + E([KINDS[r.kind] || r.kind, r.kind === 'online' ? (r.link || 'Không giới hạn trùng giờ') : (r.capacity ? r.capacity + ' chỗ' : ''), r.equipment].filter(Boolean).join(' · ')) + '</small></div><span class="c54-pill">' + E(r.kind === 'online' ? 'Trực tuyến' : locName(r.locationId)) + '</span>' + (r.active ? '<span class="c54-pill ok">Đang dùng</span>' : '<span class="c54-pill off">Ngưng dùng</span>') + (can ? '<button class="ghost sm" data-c54="room-edit" data-id="' + Number(r.id) + '">Sửa</button>' : '') + '</div>'; }).join('') + '</div>' : '<p class="c54-muted">Chưa có phòng họp nào' + (can ? ' – bấm "＋ Phòng họp".' : '.') + '</p>') + '</div>';
    h += '<p class="c54-note">Loại <b>Họp trực tuyến</b> (Google Meet / Zoom) là phòng ảo: không chặn trùng giờ, nhiều cuộc họp có thể dùng chung. Các loại phòng khác bị chặn đặt trùng ở máy chủ. Phòng đã có lịch đặt khi xoá sẽ chuyển sang "Ngưng dùng" để giữ lịch sử.</p>';
    return h;
  }
  function editorHtml() {
    var e = A.edit, it = e.item || {}, locs = (S.meta.locations || []);
    if (e.type === 'location') return '<div class="c54-acard c54-editor"><div class="c54-acard-h"><b>' + (it.id ? 'Sửa địa điểm' : 'Thêm địa điểm') + '</b></div><div class="c54-fgrid">' +
      '<label>Tên địa điểm<input class="field" id="c54a_name" maxlength="120" value="' + E(it.name || '') + '" placeholder="Văn phòng chính"></label>' +
      '<label>Địa chỉ<input class="field" id="c54a_address" maxlength="300" value="' + E(it.address || '') + '" placeholder="Số nhà, đường, quận…"></label>' +
      '<label class="c54-check1"><input type="checkbox" id="c54a_active"' + (it.active === false ? '' : ' checked') + '> Đang dùng</label></div>' +
      '<div class="c54-actions">' + (it.id ? '<button class="ghost c54-danger" data-c54="loc-del" data-id="' + Number(it.id) + '">Xoá</button>' : '') + '<button class="ghost" data-c54="a-cancel">Huỷ</button><button class="btn" data-c54="loc-save">Lưu địa điểm</button></div></div>';
    var color = it.color || PALETTE[(S.meta.rooms || []).length % PALETTE.length];
    return '<div class="c54-acard c54-editor"><div class="c54-acard-h"><b>' + (it.id ? 'Sửa phòng họp' : 'Thêm phòng họp') + '</b></div><div class="c54-fgrid">' +
      '<label>Tên phòng<input class="field" id="c54a_name" maxlength="120" value="' + E(it.name || '') + '" placeholder="Phòng họp lớn"></label>' +
      '<label>Loại phòng<select class="field" id="c54a_kind">' + Object.keys(KINDS).map(function (k) { return '<option value="' + k + '"' + (k === (it.kind || 'small') ? ' selected' : '') + '>' + E(KINDS[k]) + '</option>'; }).join('') + '</select></label>' +
      '<label>Địa điểm<select class="field" id="c54a_loc"><option value="">— Không gắn địa điểm —</option>' + locs.map(function (l) { return '<option value="' + Number(l.id) + '"' + (sameId(l.id, it.locationId) ? ' selected' : '') + '>' + E(l.name) + '</option>'; }).join('') + '</select></label>' +
      '<label>Sức chứa (người)<input class="field" id="c54a_cap" type="number" min="0" max="5000" value="' + E(it.capacity || '') + '"></label>' +
      '<label class="full">Thiết bị<input class="field" id="c54a_eq" maxlength="300" value="' + E(it.equipment || '') + '" placeholder="TV, máy chiếu, bảng trắng, loa hội nghị…"></label>' +
      '<label class="full">Link mặc định (phòng trực tuyến)<input class="field" id="c54a_link" maxlength="500" value="' + E(it.link || '') + '" placeholder="https://meet.google.com/… hoặc https://zoom.us/j/…"></label>' +
      '<div class="full"><span class="c54-lab">Màu hiển thị trên lịch</span><div class="c54-colors">' + PALETTE.map(function (c) { return '<label class="c54-color"><input type="radio" name="c54a_color" value="' + c + '"' + (c === color ? ' checked' : '') + '><i style="background:' + c + '"></i></label>'; }).join('') + '<input type="color" id="c54a_custom" value="' + E(color) + '" title="Màu khác"></div></div>' +
      '<label class="c54-check1"><input type="checkbox" id="c54a_active"' + (it.active === false ? '' : ' checked') + '> Đang dùng (bỏ chọn = ngưng, không nhận đặt mới)</label></div>' +
      '<div class="c54-actions">' + (it.id ? '<button class="ghost c54-danger" data-c54="room-del" data-id="' + Number(it.id) + '">Xoá phòng</button>' : '') + '<button class="ghost" data-c54="a-cancel">Huỷ</button><button class="btn" data-c54="room-save">Lưu phòng họp</button></div></div>';
  }
  window.v54RoomsAdminPage = function () {
    return '<div class="v24-tooltitle"><div><h3>Phòng họp</h3><p>Khai báo loại phòng họp, địa điểm họp cho chức năng đặt phòng trên Lịch công ty.</p></div></div><div id="c54-admin">' + adminInner() + '</div>';
  };
  function paintAdmin() { var el = document.getElementById('c54-admin'); if (el) el.innerHTML = adminInner(); }
  function openManager() {
    var adminOk = typeof window.v24CanAdmin === 'function' && window.v24CanAdmin() && (!server || role() === 'admin');
    if (adminOk && typeof window.v24Tab === 'function') { G.closeModal(); goto('adminCenter'); window.v24Tab('rooms'); return; }
    G.modal('<div class="between"><h2>Quản lý phòng họp</h2><button class="ghost" data-c54="close">✕</button></div><div id="c54-admin">' + adminInner() + '</div>', true).classList.add('c54-modalbg');
  }
  function adminSave(type) {
    var id = A.edit && A.edit.item && A.edit.item.id, body;
    if (type === 'location') body = { name: val('c54a_name'), address: val('c54a_address'), active: document.getElementById('c54a_active').checked };
    else {
      var c = document.querySelector('input[name=c54a_color]:checked'), cu = val('c54a_custom');
      body = { name: val('c54a_name'), kind: val('c54a_kind'), locationId: val('c54a_loc') || null, capacity: val('c54a_cap'), equipment: val('c54a_eq'), link: val('c54a_link'), color: S.customColor ? cu : (c ? c.value : cu), active: document.getElementById('c54a_active').checked };
    }
    var path = '/api/calendar54/' + (type === 'location' ? 'locations' : 'rooms') + (id ? '/' + Number(id) : '');
    call(id ? 'PUT' : 'POST', path, body).then(function (r) {
      if (!r.ok) { toast((r.data && r.data.error) || 'Không lưu được'); return; }
      S.meta = r.data; S.metaAt = Date.now(); A.edit = null; S.customColor = false; paintAdmin(); refresh(); toast('Đã lưu ' + (type === 'location' ? 'địa điểm' : 'phòng họp'));
    });
  }
  function adminDelete(type, id) {
    G.ask(type === 'location' ? 'Xoá địa điểm này?' : 'Xoá phòng họp này? (Phòng đã có lịch đặt sẽ chuyển sang "Ngưng dùng")', { ok: 'Xoá', danger: true }).then(function (y) {
      if (!y) { if (document.querySelector('.c54-modalbg') === null && curPage() !== 'adminCenter') openManager(); return; }
      call('DELETE', '/api/calendar54/' + (type === 'location' ? 'locations' : 'rooms') + '/' + Number(id)).then(function (r) {
        if (!r.ok) { toast((r.data && r.data.error) || 'Không xoá được'); } else { S.meta = r.data; S.metaAt = Date.now(); A.edit = null; toast(r.data.message || 'Đã xoá'); refresh(); }
        if (curPage() !== 'adminCenter') openManager(); else paintAdmin();
      });
    });
  }

  // ================================================================ SỰ KIỆN GIAO DIỆN (uỷ quyền)
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-c54]');
    if (!t) { var d = document.getElementById('c54_drop'); if (d && !ev.target.closest('.c54-search')) d.hidden = true; else if (d && ev.target.id === 'c54_q') paintDrop(); return; }
    var a = t.getAttribute('data-c54'), id = t.getAttribute('data-id');
    if (a === 'slot') {
      if (ev.target.closest('.c54-block')) return;
      var rect = t.getBoundingClientRect(), y = ev.clientY - rect.top;
      var m = GRID_FROM * 60 + Math.floor(Math.max(0, y) / ROW) * 30;
      openForm({ roomId: Number(t.getAttribute('data-room')), day: t.getAttribute('data-day'), start: minHm(m), end: minHm(Math.min(m + 60, GRID_TO * 60 + 120)) });
      return;
    }
    ev.preventDefault();
    switch (a) {
      case 'close': G.closeModal(); F = null; break;
      case 'new': openForm({ day: t.getAttribute('data-day') || undefined }); break;
      case 'manage': openManager(); break;
      case 'open': open(Number(id)); break;
      case 'save': save(); break;
      case 'pick': if (F && F.attendees.map(String).indexOf(String(id)) < 0) { var p = people().find(function (x) { return sameId(x.id, id); }); F.attendees.push(p ? p.id : id); } var q = document.getElementById('c54_q'); if (q) { q.value = ''; q.focus(); } var dd = document.getElementById('c54_drop'); if (dd) dd.hidden = true; paintChips(); scheduleCheck(); break;
      case 'unpick': if (F) F.attendees = F.attendees.filter(function (x) { return !sameId(x, id); }); paintChips(); scheduleCheck(); break;
      case 'edit': var b = S.bookings.find(function (x) { return sameId(x.id, id); }); if (b) { G.closeModal(); openForm({ booking: b }); } break;
      case 'cancel': cancel(Number(id)); break;
      case 'respond': call('POST', '/api/calendar54/bookings/' + Number(id) + '/respond', { response: t.getAttribute('data-v') }).then(function (r) { if (r.ok) { toast(r.data.booking.myResponse === 'declined' ? 'Đã từ chối – người tổ chức sẽ nhận thông báo' : 'Đã xác nhận tham gia'); G.closeModal(); refresh(); } else toast((r.data && r.data.error) || 'Không gửi được'); }); break;
      case 'loc-new': A.edit = { type: 'location', item: {} }; paintAdmin(); break;
      case 'room-new': A.edit = { type: 'room', item: {} }; S.customColor = false; paintAdmin(); break;
      case 'loc-edit': A.edit = { type: 'location', item: (S.meta.locations || []).find(function (x) { return sameId(x.id, id); }) }; paintAdmin(); break;
      case 'room-edit': A.edit = { type: 'room', item: (S.meta.rooms || []).find(function (x) { return sameId(x.id, id); }) }; S.customColor = false; paintAdmin(); break;
      case 'a-cancel': A.edit = null; paintAdmin(); break;
      case 'loc-save': adminSave('location'); break;
      case 'room-save': adminSave('room'); break;
      case 'loc-del': adminDelete('location', Number(id)); break;
      case 'room-del': adminDelete('room', Number(id)); break;
    }
  });
  document.addEventListener('input', function (ev) {
    var id = ev.target && ev.target.id;
    if (id === 'c54_q') paintDrop();
    else if (id === 'c54a_custom') S.customColor = true;
    else if (id === 'c54_title' || id === 'c54_link' || id === 'c54_content') { /* không cần kiểm tra lại */ }
  });
  document.addEventListener('focusin', function (ev) { if (ev.target && ev.target.id === 'c54_q') paintDrop(); });
  document.addEventListener('keydown', function (ev) {
    if (ev.target && ev.target.id === 'c54_q' && ev.key === 'Enter') { ev.preventDefault(); var f = document.querySelector('#c54_drop [data-c54=pick]'); if (f) f.click(); }
  });
  document.addEventListener('change', function (ev) {
    var id = ev.target && ev.target.id;
    if (id === 'c54_start') { var s = val('c54_start'), e = document.getElementById('c54_end'); if (e && e.value <= s) { var nv = minHm(Math.min(hmMin(s) + 60, 23 * 60)); if (!e.querySelector('option[value="' + nv + '"]') && ![].some.call(e.options, function (o) { return o.value === nv; })) e.insertAdjacentHTML('beforeend', '<option>' + nv + '</option>'); e.value = nv; } }
    if (id === 'c54_repeat') { var w = document.getElementById('c54_countwrap'); if (w) w.hidden = ev.target.value !== 'weekly'; }
    if (id === 'c54_room') paintRoomInfo();
    if (id === 'c54a_kind') { var ln = document.getElementById('c54a_link'); if (ln) ln.closest('label').classList.toggle('c54-hl', ev.target.value === 'online'); }
    if (['c54_room', 'c54_day', 'c54_start', 'c54_end', 'c54_repeat', 'c54_count'].indexOf(id) >= 0) scheduleCheck();
    if (ev.target && ev.target.name === 'c54a_color') S.customColor = false;
  });

  // ================================================================ ĐIỀU HƯỚNG (#calendar/booking/<id>), TRỢ LÝ
  var baseGoto = goto;
  goto = function (p) {
    var m = /^calendar\/booking\/(\d+)$/.exec(String(p || ''));
    if (m) { var r = baseGoto.call(this, 'calendar'); setTimeout(function () { open(Number(m[1])); }, 80); return r; }
    return baseGoto.apply(this, arguments);
  };
  try { var hm0 = /^#calendar\/booking\/(\d+)$/.exec(String(location.hash || '')); if (hm0) setTimeout(function () { goto('calendar/booking/' + hm0[1]); }, 600); } catch (e) {}

  function loadMine(force) {
    if (!force && Date.now() - S.mineAt < 300000) return;
    S.mineAt = Date.now();
    call('GET', '/api/calendar54/mine').then(function (r) { if (r.ok) S.mine = r.data.bookings || []; });
  }
  if (typeof window.v2TaskListForAssistant === 'function') {
    var baseList = window.v2TaskListForAssistant;
    window.v2TaskListForAssistant = function () {
      var arr = baseList.apply(this, arguments) || [];
      try {
        loadMine(false);
        var n = vnNow(), lim = addDays(n.day, 1);
        S.mine.filter(function (b) { return b.day <= lim && b.day + ' ' + b.end > n.day + ' ' + n.hm && b.myResponse !== 'declined'; }).slice(0, 5).forEach(function (b) {
          arr.push({ text: 'Họp «' + b.title + '» · ' + b.start + '–' + b.end + ' · ' + b.roomName, due: b.day + 'T' + b.start, hot: b.day === n.day, _meeting: b.id });
        });
      } catch (e) {}
      return arr;
    };
  }

  G.cal54 = { events: events, roomsView: roomsView, openForm: openForm, open: open, refresh: refresh, data: S, _local: localApi };
  if (!server) want('', '');
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () { try { if (curPage() === 'calendar') ensure(); } catch (e) { console.error('[V5.4 lịch]', e); } });
  setTimeout(function () { try { loadMeta(); loadMine(true); } catch (e) {} }, 1500);
  setInterval(function () { try { if (document.visibilityState === 'visible') { if (curPage() === 'calendar') { S.at = 0; ensure(); } loadMine(false); } } catch (e) {} }, 90000);
})();
