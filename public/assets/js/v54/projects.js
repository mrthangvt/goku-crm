/* Goku CRM V5.4 · Dự án
   - "🔔 Thông báo hoàn thành" trong chi tiết dự án: người theo dõi × 4 mức (Dự án / Epic / User Story / Task), màu theo cấp.
     Mỗi người tự chỉnh mức của mình; PM / Lead sản xuất / quản lý chỉnh cho mọi người và thêm người theo dõi.
     Máy chủ (server/pm-v54.js) phát hiện Done & gửi qua chuông + điện thoại (sự kiện pm_done) – KHÔNG đăng vào nhóm chat.
   - Mặc định toàn hệ thống theo vai trò: thêm vào hộp "Nhắc việc & Sprint" (Lịch nhắc hệ thống) của Admin.
   - Ngày hoàn thành thực tế tự động: hiển thị "Hoàn thành: dd/mm/yyyy (tự động)" ở dự án, cây Epic, hộp chi tiết Epic.
     Máy chủ tự tính; bản xem thử offline tính tại trình duyệt (cùng quy tắc) và lưu vào localStorage. */
(function () {
  'use strict';
  var G = window.GOKU;
  var x = G.pm47x, P = G.v38pm;
  if (!x || !P) return;
  var server = G.mode === 'server';
  var E = G.esc, Q = x.Q, d10 = x.d10;
  var LEVELS = [['project', 'Dự án'], ['epic', 'Epic'], ['us', 'User Story'], ['task', 'Task']];
  var CATS = [['pm', 'PM / Account dự án'], ['account', 'Account'], ['sales', 'Kinh doanh'], ['lead', 'Lead sản xuất'], ['member', 'Thành viên / khác']];
  var Lv = function (a, b, c, d) { return { project: a, epic: b, us: c, task: d }; };
  var DEF = { pm: Lv(true, true, true, true), account: Lv(true, true, true, true), sales: Lv(true, true, false, false), lead: Lv(false, true, true, false), member: Lv(false, false, false, false) };
  var SALES = ['sales', 'sales_lead', 'sales_director', 'bod'], ACC = ['account_lead', 'account_staff'];
  var ROLE_VN = { admin: 'Quản trị hệ thống', bod: 'Ban giám đốc', sales_director: 'Sales Director', sales_lead: 'Trưởng phòng Kinh doanh', sales: 'Nhân viên Sales', mkt_lead: 'Trưởng nhóm Marketing', mkt_staff: 'Nhân viên Marketing', account_lead: 'Trưởng phòng Account', account_staff: 'Nhân viên Account', production_lead: 'Trưởng phòng Sản xuất', production: 'Nhân viên Sản xuất', project_admin: 'Admin hồ sơ dự án', accountant: 'Kế toán', hr: 'Hành chính nhân sự' };
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  var fmt = function (d) { d = d10(d); return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; };
  var LS = function (k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  var LSset = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  var pById = function (id) { return (state.projects || []).find(function (p) { return String(p.id) === String(id); }); };
  var eById = function (id) { return (state.pmEpics || []).find(function (e) { return String(e.id) === String(id); }); };

  // ================= Ngày hoàn thành =================
  G.pm54Fin = function (rec, compact) {
    var d = d10(rec && rec.actualFinish); if (!d) return '';
    var auto = !!rec.actualFinishAuto, tip = auto ? 'Tự điền khi mọi việc con đã hoàn thành (ngày Done muộn nhất). Mở lại một việc → ngày tự xoá.' : 'Ngày hoàn thành thực tế (nhập tay)';
    if (compact === 'date') return '<span class="v54-fin' + (auto ? ' auto' : '') + '" title="' + E(tip) + '">' + E(fmt(d)) + (auto ? ' <em>(tự động)</em>' : '') + '</span>';
    if (compact) return '<span class="v54-fin sm' + (auto ? ' auto' : '') + '" title="' + E(tip) + '">✓ ' + E(d.slice(8, 10) + '/' + d.slice(5, 7)) + '</span>';
    return '<span class="v54-fin' + (auto ? ' auto' : '') + '" title="' + E(tip) + '">Hoàn thành: ' + E(fmt(d)) + (auto ? ' <em>(tự động)</em>' : '') + '</span>';
  };
  /** Cùng quy tắc với máy chủ (server/pm-v54.js autoDates) – dùng cho bản xem thử offline */
  function autoDates(projects, epics, tasks, today) {
    var outE = {}, outP = {}, done = [], now = new Date().toISOString(), END = ['Completed', 'Failed'];
    var live = function (t) { return t && t.status !== 'Canceled'; };
    var maxDay = function (a) { return a.map(d10).filter(Boolean).sort().pop() || ''; };
    var eSet = {}; epics.forEach(function (e) { eSet[String(e.id)] = 1; });
    var byE = {}, loose = {};
    tasks.forEach(function (t) { if (t._new) return; var k = String(t.epicId || ''); if (k && eSet[k]) (byE[k] = byE[k] || []).push(t); else if (t.projectId) (loose[String(t.projectId)] = loose[String(t.projectId)] || []).push(t); });
    var epNow = epics.map(function (e) {
      var r = e, set = function (k, v) { if (r === e) r = clone(e); r[k] = v; }, st = e.status || 'Not Started';
      if (st === 'Dropped' || e._new) return e;
      var items = (byE[String(e.id)] || []).filter(live), all = items.length > 0 && items.every(function (t) { return t.status === 'Done'; });
      if (all) {
        var date = maxDay(items.map(function (t) { return t.actualFinish; })) || today;
        if ((st === 'Not Started' || st === 'In Progress') && !P.transMissing('epic', st, 'Completed', r, { openItems: 0 }).length) {
          set('status', 'Completed'); set('autoCompleted', true); set('history', (r.history || []).concat([{ at: now, by: 'Tự động', text: st + ' → Completed (tự động: mọi User Story / Task đã hoàn thành)' }]).slice(-30)); done.push(r);
        }
        if (!d10(r.actualFinish) || (r.actualFinishAuto && d10(r.actualFinish) !== date)) { set('actualFinish', date); set('actualFinishAuto', true); }
      } else if (r.autoCompleted && st === 'Completed' && items.length) {
        set('status', 'In Progress'); set('autoCompleted', false); set('history', (r.history || []).concat([{ at: now, by: 'Tự động', text: 'Completed → In Progress (tự động: có User Story / Task mở lại)' }]).slice(-30));
        if (r.actualFinishAuto) { set('actualFinish', ''); set('actualFinishAuto', false); }
      } else if (END.indexOf(st) < 0 && r.actualFinishAuto && r.actualFinish) { set('actualFinish', ''); set('actualFinishAuto', false); }
      else if (END.indexOf(st) >= 0 && !d10(r.actualFinish)) { set('actualFinish', today); set('actualFinishAuto', true); }
      if (r !== e) outE[String(e.id)] = r;
      return r;
    });
    projects.forEach(function (p) {
      if (p._new || p.stage === 'Canceled') return;
      var r = p, set = function (k, v) { if (r === p) r = clone(p); r[k] = v; };
      var eps = epNow.filter(function (e) { return String(e.projectId) === String(p.id) && e.status !== 'Dropped' && !e._new; });
      var lt = (loose[String(p.id)] || []).filter(live);
      var all = eps.length + lt.length > 0 && eps.every(function (e) { return END.indexOf(e.status) >= 0; }) && lt.every(function (t) { return t.status === 'Done'; });
      if (all) { var date = maxDay(eps.map(function (e) { return e.actualFinish; }).concat(lt.map(function (t) { return t.actualFinish; }))) || today; if (!d10(r.actualFinish) || (r.actualFinishAuto && d10(r.actualFinish) !== date)) { set('actualFinish', date); set('actualFinishAuto', true); } }
      else if (r.stage !== 'Done' && r.actualFinishAuto && r.actualFinish) { set('actualFinish', ''); set('actualFinishAuto', false); }
      else if (r.stage === 'Done' && !d10(r.actualFinish)) { set('actualFinish', today); set('actualFinishAuto', true); }
      if (r !== p) outP[String(p.id)] = r;
    });
    return { epics: outE, projects: outP, done: done };
  }
  G.pm54AutoDates = autoDates;
  var offTimer = null;
  function offlineReconcile() {
    if (server || typeof state === 'undefined' || !state.pmEpics || !state.projects) return;
    var r = autoDates(state.projects, state.pmEpics, state.pmTasks || [], x.vnToday());
    var ne = Object.keys(r.epics).length, np = Object.keys(r.projects).length;
    if (!ne && !np) return;
    state.pmEpics = state.pmEpics.map(function (e) { return r.epics[String(e.id)] || e; });
    state.projects = state.projects.map(function (p) { return r.projects[String(p.id)] || p; });
    if (typeof save === 'function') save();
    if (r.done.length) notice('Epic «' + (r.done[0].name || 'Epic') + '» tự chuyển Hoàn thành – mọi User Story / Task đã xong');
    clearTimeout(offTimer); offTimer = setTimeout(function () { if (typeof render === 'function') render(); }, 0);
  }

  // ================= Hộp chi tiết Epic: ngày hoàn thành tự động + gợi ý =================
  var baseEpic = window.v38EditEpic;
  if (baseEpic) window.v38EditEpic = function (id) {
    var res = baseEpic.apply(this, arguments);
    try { decorateEpic(id); } catch (e) { console.error('[pm54]', e); }
    return res;
  };
  function decorateEpic(id) {
    var e = eById(id), inp = document.getElementById('v38e_actualFinish');
    if (!e || !inp) return;
    var items = (state.pmTasks || []).filter(function (t) { return String(t.epicId) === String(e.id) && t.status !== 'Canceled' && !t._new; });
    var nd = items.filter(function (t) { return t.status === 'Done'; }).length, all = items.length > 0 && nd === items.length;
    var st = e.status || 'Not Started', end = st === 'Completed' || st === 'Failed';
    var head = d10(e.actualFinish) ? G.pm54Fin(e) : '<span class="v54-fin none">Chưa hoàn thành</span>';
    var sub = items.length ? nd + '/' + items.length + ' User Story / Task đã xong' : 'Epic chưa có User Story / Task';
    var tip = e.actualFinishAuto ? 'Ngày Done muộn nhất của các việc trong Epic – mở lại một việc thì ngày tự xoá.' : d10(e.actualFinish) ? 'Ngày nhập tay – hệ thống không ghi đè.' : 'Tự điền khi mọi User Story / Task (trừ Huỷ) hoàn thành.';
    var hint = all && !end ? '<p class="v54-sugg">Mọi việc đã xong – ' + (st === 'On Hold' ? 'Epic đang Tạm hoãn nên không tự chuyển. ' : 'Epic chưa đủ thông tin để tự chuyển. ') + 'Bấm “Chuyển sang Hoàn thành” bên dưới khi đã nghiệm thu.</p>' : '';
    var autoH = (e.history || []).filter(function (h) { return h.by === 'Tự động'; }).slice(-1)[0];
    var box = '<div class="v54-epfin' + (d10(e.actualFinish) ? ' ok' : '') + '"><div class="v54-epfin-h">' + head + '<small>' + E(sub) + '</small></div><p>' + E(tip) + '</p>' + hint +
      (autoH ? '<p class="v54-autoh">⟳ ' + E(new Date(autoH.at).toLocaleString('vi-VN')) + ' · ' + E(autoH.text) + '</p>' : '') + '</div>';
    var grid = inp.closest('.g32-grid2');
    if (grid) grid.insertAdjacentHTML('afterend', box);
  }

  // ================= 🔔 Thông báo hoàn thành (theo dự án) =================
  G.pm54NotifyBtn = function (p) { return '<button class="v51-btn ghost wide v54-nbtn" onclick="v54Notify(' + Q(p.id) + ')"><span aria-hidden="true">🔔</span>Thông báo hoàn thành</button>'; };
  var S = { pid: '', data: null, busy: false, err: '' };
  // ---- bản xem thử offline: tính tại chỗ, lưu localStorage theo tên người
  function demoDefaults() { var d = LS('pm54-demo-defaults') || {}; var o = {}; CATS.forEach(function (c) { o[c[0]] = Object.assign({}, DEF[c[0]], d[c[0]] || {}); }); return o; }
  function demoUsers() {
    var list = (x.X.people && x.X.people.length ? x.X.people : (G.users || [])).map(function (u) { return { id: u.id || u.name, name: u.name, role: u.role || '' }; });
    var me = P.me(); if (me && !list.some(function (u) { return low(u.name) === low(me); })) list.unshift({ id: me, name: me, role: 'admin' });
    return list;
  }
  function catOf(u, p) {
    var is = function (v) { return !!v && low(typeof v === 'object' ? v.name : v) === low(u.name); };
    if (is(p.pm) || is(p.account)) return 'pm';
    if (!(is(p.sales) || is(p.productionLead) || (p.members || []).some(is))) return '';
    if (ACC.indexOf(u.role) >= 0) return 'account';
    if (is(p.sales) || SALES.indexOf(u.role) >= 0) return 'sales';
    if (is(p.productionLead) || u.role === 'production_lead') return 'lead';
    return 'member';
  }
  function demoView(p) {
    var rows = (LS('pm54-demo-notify') || {})[p.id] || {}, defs = demoDefaults(), out = [], seen = {};
    var users = demoUsers();
    [p.pm, p.account, p.sales, p.productionLead].concat(p.members || []).forEach(function (n) { if (n && !users.some(function (u) { return low(u.name) === low(n); })) users.push({ id: n, name: n, role: '' }); });
    users.forEach(function (u) {
      if (seen[low(u.name)]) return; seen[low(u.name)] = 1;
      var row = rows[u.name], cat = catOf(u, p), added = false;
      if (!cat && !row) return;
      if (!cat) { added = true; cat = ACC.indexOf(u.role) >= 0 ? 'account' : SALES.indexOf(u.role) >= 0 ? 'sales' : u.role === 'production_lead' ? 'lead' : 'member'; }
      out.push({ userId: u.name, name: u.name, role: u.role, roleLabel: ROLE_VN[u.role] || '', category: cat, catLabel: (CATS.find(function (c) { return c[0] === cat; }) || [])[1], levels: Object.assign({}, defs[cat], row || {}), custom: !!row, added: added });
    });
    out.sort(function (a, b) { return CATS.map(function (c) { return c[0]; }).indexOf(a.category) - CATS.map(function (c) { return c[0]; }).indexOf(b.category) || String(a.name).localeCompare(String(b.name), 'vi'); });
    return { ok: true, followers: out, me: P.me(), can: { manage: true, self: true }, demo: true };
  }
  function demoSave(pid, uid, levels) { var all = LS('pm54-demo-notify') || {}; all[pid] = all[pid] || {}; if (levels) all[pid][uid] = levels; else delete all[pid][uid]; LSset('pm54-demo-notify', all); }

  function load(pid) {
    var p = pById(pid); if (!p) return;
    S.pid = String(pid); S.err = '';
    if (!server) { S.data = demoView(p); paint(); return; }
    S.data = null; paint();
    G.api('/api/pm54/done-notify/' + encodeURIComponent(pid)).then(function (r) {
      if (S.pid !== String(pid)) return;
      if (r.ok) S.data = r.data; else S.err = (r.data && r.data.error) || 'Không tải được cấu hình thông báo';
      paint();
    }).catch(function () { S.err = 'Không kết nối được máy chủ'; paint(); });
  }
  window.v54Notify = function (pid) {
    var p = pById(pid); if (!p) return;
    G.modal('<div class="v54-nm" id="v54nm"></div>', true);
    load(pid);
  };
  var isMine = function (f) { return S.data && String(f.userId) === String(S.data.me); };
  var canEdit = function (f) { return !!S.data && (S.data.can.manage || isMine(f)); };
  function sw(f, k, label) {
    var on = !!f.levels[k], ed = canEdit(f) && !S.busy;
    return '<button type="button" class="v54-sw lv-' + k + (on ? ' on' : '') + '" role="switch" aria-checked="' + on + '" aria-label="' + E(label + ' – ' + f.name) + '"' + (ed ? ' onclick="v54Tog(' + Q(f.userId) + ',' + Q(k) + ')"' : ' disabled') + '><i></i><span>' + E(label) + '</span></button>';
  }
  function paint() {
    var box = document.getElementById('v54nm'); if (!box) return;
    var p = pById(S.pid) || {}, d = S.data;
    var head = '<div class="v54-nm-h"><div><div class="v54-eyebrow">' + E(p.code || 'DỰ ÁN') + '</div><h2><span aria-hidden="true">🔔</span> Thông báo hoàn thành</h2><p>' + E(p.name || '') + '</p></div><button class="ghost" onclick="g32Close()" aria-label="Đóng">✕</button></div>';
    var intro = '<p class="v54-intro">Khi <b class="c-project">Dự án</b>, <b class="c-epic">Epic</b>, <b class="c-us">User Story</b> hoặc <b class="c-task">Task</b> chuyển “Hoàn thành”, người được bật mức tương ứng nhận thông báo qua <b>chuông</b> và <b>điện thoại</b> – không đăng vào nhóm chat dự án. Người tự đánh dấu hoàn thành không nhận thông báo của chính mình.</p>';
    if (S.err) { box.innerHTML = head + '<div class="v54-err">' + E(S.err) + '</div>'; return; }
    if (!d) { box.innerHTML = head + intro + '<div class="v54-loading">Đang tải người theo dõi…</div>'; return; }
    var rows = d.followers.map(function (f) {
      var tag = f.added ? '<em class="v54-tag add">Được thêm</em>' : f.custom ? '<em class="v54-tag cus">Tuỳ chỉnh</em>' : '<em class="v54-tag">Mặc định</em>';
      var act = canEdit(f) && (f.custom || f.added) ? '<button class="v54-reset" onclick="v54Reset(' + Q(f.userId) + ')" title="' + (f.added ? 'Bỏ theo dõi' : 'Về mặc định theo vai trò') + '">' + (f.added ? 'Bỏ' : '↺') + '</button>' : '<span class="v54-reset-sp"></span>';
      return '<div class="v54-row' + (isMine(f) ? ' me' : '') + '" role="row"><div class="v54-who" role="cell">' + x.av(f.name, true) + '<div><b>' + E(f.name) + (isMine(f) ? ' <small class="v54-me">(tôi)</small>' : '') + '</b><small>' + E(f.catLabel || '') + (f.roleLabel ? ' · ' + E(f.roleLabel) : '') + '</small>' + tag + '</div></div>' +
        '<div class="v54-sws" role="cell">' + LEVELS.map(function (l) { return sw(f, l[0], l[0] === 'us' ? 'US' : l[1]); }).join('') + '</div>' + act + '</div>';
    }).join('');
    var add = '';
    if (d.can.manage) {
      var have = {}; d.followers.forEach(function (f) { have[low(f.name)] = 1; });
      var cand = (server ? (x.X.people || []) : demoUsers()).filter(function (u) { return !have[low(u.name)]; });
      add = '<div class="v54-add"><label class="g32-label">Thêm người theo dõi (vd Sales Director, BOD)<select class="field" id="v54add"><option value="">— Chọn tài khoản —</option>' + cand.map(function (u) { return '<option value="' + E(server ? u.id : u.name) + '">' + E(u.name + (ROLE_VN[u.role] ? ' · ' + ROLE_VN[u.role] : '')) + '</option>'; }).join('') + '</select></label><button class="v51-btn" onclick="v54Add()"' + (cand.length ? '' : ' disabled') + '>＋ Theo dõi</button></div>';
    }
    var legend = '<div class="v54-legend">' + LEVELS.map(function (l) { return '<span class="lv-' + l[0] + '"><i></i>' + E(l[1]) + '</span>'; }).join('') + '</div>';
    var foot = '<p class="v54-foot">' + (d.can.manage ? 'Anh/chị là PM / quản lý: chỉnh được cho mọi người trong dự án. ' : 'Anh/chị chỉnh được mức của chính mình. ') + 'Tắt hẳn loại thông báo này: Cài đặt → Thông báo → “Dự án: … hoàn thành”.' + (d.demo ? ' <b>Bản xem thử:</b> cài đặt lưu trên trình duyệt này.' : '') + '</p>';
    box.innerHTML = head + intro + legend + '<div class="v54-table" role="table">' + (rows || '<div class="v54-loading">Chưa có người theo dõi.</div>') + '</div>' + add + foot;
  }
  function put(uid, levels) {
    if (!server) { demoSave(S.pid, uid, levels); S.data = demoView(pById(S.pid)); paint(); return; }
    S.busy = true; paint();
    G.api('/api/pm54/done-notify/' + encodeURIComponent(S.pid), { method: 'PUT', body: { userId: uid, levels: levels } }).then(function (r) {
      S.busy = false;
      if (r.ok) S.data = r.data; else notice((r.data && r.data.error) || 'Không lưu được');
      paint();
    }).catch(function () { S.busy = false; notice('Không kết nối được máy chủ'); paint(); });
  }
  window.v54Tog = function (uid, k) {
    var f = S.data && S.data.followers.find(function (y) { return String(y.userId) === String(uid); }); if (!f) return;
    var lv = Object.assign({}, f.levels); lv[k] = !lv[k]; put(f.userId, lv);
  };
  window.v54Add = function () {
    var el = document.getElementById('v54add'), v = el ? el.value : ''; if (!v) { notice('Chọn tài khoản cần theo dõi'); return; }
    var u = (server ? (x.X.people || []) : demoUsers()).find(function (y) { return String(server ? y.id : y.name) === String(v); }) || {};
    var cat = ACC.indexOf(u.role) >= 0 ? 'account' : SALES.indexOf(u.role) >= 0 ? 'sales' : u.role === 'production_lead' ? 'lead' : 'member';
    var defs = server ? (S.data.defaults || DEF) : demoDefaults(), lv = Object.assign({}, defs[cat]);
    if (!LEVELS.some(function (l) { return lv[l[0]]; })) lv.project = lv.epic = true; // người được thêm mà mặc định tắt hết → bật Dự án + Epic
    put(server ? Number(v) : v, lv);
  };
  window.v54Reset = function (uid) {
    if (!server) { demoSave(S.pid, uid, null); S.data = demoView(pById(S.pid)); paint(); return; }
    G.api('/api/pm54/done-notify/' + encodeURIComponent(S.pid) + '/' + encodeURIComponent(uid), { method: 'DELETE' }).then(function (r) { if (r.ok) S.data = r.data; else notice((r.data && r.data.error) || 'Không lưu được'); paint(); });
  };

  // ================= Mặc định toàn hệ thống (Admin) – trong hộp "Nhắc việc & Sprint" =================
  var D = { defaults: null };
  function defaultsBox() {
    var d = D.defaults || (server ? null : demoDefaults());
    var body = !d ? '<p class="g32-muted">Đang tải…</p>' : '<div class="v54-dtable" role="table"><div class="v54-drow v54-dhead" role="row"><span>Vai trò trong dự án</span>' + LEVELS.map(function (l) { return '<span class="c-' + l[0] + '">' + E(l[1]) + '</span>'; }).join('') + '</div>' +
      CATS.map(function (c) { return '<div class="v54-drow" role="row"><span>' + E(c[1]) + '</span>' + LEVELS.map(function (l) { return '<label class="v54-dchk lv-' + l[0] + '" data-l="' + E(l[1]) + '"><input type="checkbox" id="v54d_' + c[0] + '_' + l[0] + '"' + (d[c[0]] && d[c[0]][l[0]] ? ' checked' : '') + '><i></i></label>'; }).join('') + '</div>'; }).join('') + '</div>';
    return '<div id="v54defs"><h3 class="pm47-mh"><span aria-hidden="true">🔔</span> Thông báo hoàn thành – mặc định theo vai trò</h3><p class="g32-muted">Áp dụng cho mọi dự án với người chưa tự chỉnh. PM / người theo dõi chỉnh riêng trong từng dự án (🔔 Thông báo hoàn thành). Không đăng vào nhóm chat.</p>' + body + '</div>';
  }
  var baseSettings = window.pm47Settings;
  if (baseSettings) window.pm47Settings = function () {
    var res = baseSettings.apply(this, arguments);
    try {
      var acts = document.querySelector('#g32-modal .g32-actions');
      if (acts) acts.insertAdjacentHTML('beforebegin', defaultsBox());
      if (server) G.api('/api/pm54/config').then(function (r) { if (r.ok) { D.defaults = r.data.defaults; var el = document.getElementById('v54defs'); if (el) el.outerHTML = defaultsBox(); } });
    } catch (e) { console.error('[pm54]', e); }
    return res;
  };
  var baseSave = window.pm47SaveSettings;
  if (baseSave) window.pm47SaveSettings = function () {
    var box = document.getElementById('v54defs');
    if (box && box.querySelector('input')) {
      var o = {}; CATS.forEach(function (c) { o[c[0]] = {}; LEVELS.forEach(function (l) { var el = document.getElementById('v54d_' + c[0] + '_' + l[0]); o[c[0]][l[0]] = !!(el && el.checked); }); });
      if (!server) LSset('pm54-demo-defaults', o);
      else G.api('/api/pm54/config', { method: 'PUT', body: { defaults: o } }).then(function (r) { if (r.ok) D.defaults = r.data.defaults; else notice((r.data && r.data.error) || 'Không lưu được mặc định thông báo'); });
    }
    if (!server) { G.closeModal(); notice('Đã lưu cài đặt (bản xem thử)'); return; }
    return baseSave.apply(this, arguments);
  };

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () { try { if (typeof page !== 'undefined' && page === 'projects') offlineReconcile(); } catch (e) { console.error('[pm54]', e); } });
})();

/* Goku CRM V5.12 → V5.13 · Dự án chia 2 phần:
   - "Workstation": phần Dự án hiện có của CRM (Dự án → Epic → User Story → Task, sprint, chat dự án…), giữ nguyên.
   - "Project Manager": V5.13 là modul gốc của CRM (v513/pmx.js + server/pmx.js, dữ liệu trong CSDL CRM, tài khoản CRM) –
     không còn nhúng pm.goku.agency. Khung hiển thị đặt cố định dưới thanh tab nên CRM vẽ lại trang không làm mất chỗ đang xem. */
(function () {
  'use strict';
  var G = window.GOKU; if (!G) return;
  var U = G.user || {};
  var KEY = 'goku-pm512-tab-' + (U.id || 'demo');
  var T = { tab: 'ws', host: null, mounted: false };
  try { T.tab = localStorage.getItem(KEY) === 'pm' ? 'pm' : 'ws'; } catch (e) {}
  try { if (/^#projects\/pm\b/.test(location.hash)) T.tab = 'pm'; else if (/^#projects\/ws\b/.test(location.hash)) T.tab = 'ws'; } catch (e) {}
  (function () {
    try {
      var st = document.createElement('style'); st.id = 'g512-css';
      st.textContent = '.g512-tabs{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0 0 14px;padding:5px;background:#eef2f8;border:1px solid #e1e8f1;border-radius:12px}' +
        '.g512-tabs .g512-t{border:0;background:transparent;border-radius:9px;padding:8px 14px;font-weight:700;color:#4a5670;cursor:pointer;display:flex;flex-direction:column;align-items:flex-start;line-height:1.25;text-align:left}' +
        '.g512-tabs .g512-t small{font-weight:500;color:#7b879c;font-size:11.5px}.g512-tabs .g512-t.on{background:#fff;color:#1b2740;box-shadow:0 1px 4px rgba(20,40,80,.12)}.g512-tabs .g512-t.on small{color:#5b6b86}' +
        '.g512-tabs .g512-sp{flex:1}.g512-tabs .g512-act{display:flex;gap:6px}.g512-tabs .g512-act button{padding:6px 10px}' +
        'body.g512-pm-on main .content>*:not(.g512-tabs){display:none!important}' +
        '#g512-host{position:fixed;z-index:6;display:none;background:#fff;border:1px solid #e1e8f1;border-radius:12px;overflow:hidden;box-shadow:0 6px 22px rgba(20,40,80,.08)}' +
        '#g512-host .g512-msg{padding:28px;max-width:620px;margin:6vh auto;color:#4a5670;line-height:1.6}#g512-host .g512-msg h3{margin:0 0 8px;color:#1b2740}' +
        '@media(max-width:700px){.g512-tabs .g512-t small{display:none}.g512-tabs .g512-t{padding:7px 10px}}';
      document.head.appendChild(st);
    } catch (e) {}
  })();
  function tabsHtml() {
    var b = function (id, label, sub) { return '<button class="g512-t' + (T.tab === id ? ' on' : '') + '" onclick="g512Tab(\'' + id + '\')"><span>' + label + '</span><small>' + sub + '</small></button>'; };
    return '<div class="g512-tabs" id="g512-tabs" role="tablist">' + b('ws', '<svg class="g517-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17v3h3l5.2-5.2a4 4 0 0 0 5.3-5.3L15 12l-3-3z"/></svg> Workstation', 'Dự án → Epic → Task trong CRM') + b('pm', '<svg class="g517-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h10M4 12h16M4 18h7"/><circle cx="17" cy="6" r="2"/><circle cx="14" cy="18" r="2"/></svg> Project Manager', 'Timeline · milestone · hạng mục bàn giao') +
      '<span class="g512-sp"></span>' + (T.tab === 'pm' && window.GokuPmxApp ? '<span class="g512-act"><button class="ghost g32-sm" onclick="g512Reload()" title="Tải lại dữ liệu Project Manager">↻ Tải lại</button></span>' : '') + '</div>';
  }
  function ensureHost() {
    if (T.host && document.body.contains(T.host)) return T.host;
    T.host = document.createElement('div'); T.host.id = 'g512-host'; document.body.appendChild(T.host); T.mounted = false;
    return T.host;
  }
  function paintHost() {
    if (typeof page === 'undefined' || page !== 'projects' || T.tab !== 'pm') return;
    var h = ensureHost();
    place();
    if (!window.GokuPmxApp) { h.innerHTML = '<div class="g512-msg"><h3>Project Manager</h3><p>Trình duyệt chưa tải modul Project Manager (V5.13). Tải lại trang (Ctrl+F5).</p></div>'; return; }
    if (!T.mounted) { T.mounted = true; window.GokuPmxApp.mount(h); }
  }
  function place() {
    var h = T.host; if (!h) return;
    var on = typeof page !== 'undefined' && page === 'projects' && T.tab === 'pm', bar = document.getElementById('g512-tabs');
    document.body.classList.toggle('g512-pm-on', on);
    if (!on || !bar) { h.style.display = 'none'; return; }
    var r = bar.getBoundingClientRect(), nav = document.querySelector('.mobileBottomNav'), nb = 0;
    if (nav) { var nr = nav.getBoundingClientRect(); if (nr.height && getComputedStyle(nav).display !== 'none' && nr.top < innerHeight) nb = innerHeight - nr.top; }
    h.style.display = 'block'; h.style.top = Math.max(0, Math.round(r.bottom + 8)) + 'px'; h.style.left = Math.round(r.left) + 'px';
    h.style.width = Math.round(r.width) + 'px'; h.style.height = Math.max(240, Math.round(innerHeight - r.bottom - 8 - 12 - nb)) + 'px';
  }
  window.g512Tab = function (t) {
    T.tab = t === 'pm' ? 'pm' : 'ws'; try { localStorage.setItem(KEY, T.tab); } catch (e) {}
    try { history.replaceState(null, '', '#projects' + (T.tab === 'pm' ? '/pm' : '')); } catch (e) {}
    try { render(); } catch (e) {} window.scrollTo(0, 0);
  };
  window.g512Reload = function () { if (window.GokuPmxApp && T.mounted) window.GokuPmxApp.refresh(); };
  G.pm512 = { reload: function () { window.g512Reload(); }, tab: function () { return T.tab; } };
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, { passive: true });
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    var on = typeof page !== 'undefined' && page === 'projects';
    if (!on) { document.body.classList.remove('g512-pm-on'); if (T.host) T.host.style.display = 'none'; return; }
    var c = document.querySelector('main .content'); if (!c) return;
    if (!document.getElementById('g512-tabs')) c.insertAdjacentHTML('afterbegin', tabsHtml());
    c.querySelectorAll('.eyebrow').forEach(function (e) { var t = e.textContent.trim(); if (/^QUẢN LÝ DỰ ÁN/.test(t)) e.textContent = t.replace(/^QUẢN LÝ DỰ ÁN/, 'WORKSTATION'); });
    if (T.tab === 'pm') paintHost(); else place();
  });
})();
