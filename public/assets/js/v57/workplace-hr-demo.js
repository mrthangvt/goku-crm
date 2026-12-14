/* Goku CRM V5.7 · Nơi làm việc – Danh sách nhân sự: MÁY CHỦ GIẢ LẬP cho bản xem thử offline (G.mode !== 'server').
   Trả lời /api/workplace/employees* và /api/workplace/employee-labels* ngay trên trình duyệt, cùng quy tắc với
   server/workplace-v57.js (lõi dùng chung GokuHR): quyền theo vai trò mô phỏng (HCNS · BOD · Admin đủ cột; vai trò khác chỉ
   danh bạ cơ bản), nhập Excel xem trước / ghi, thao tác hàng loạt, nhãn, lịch sử. Dữ liệu mẫu ~32 nhân sự (20 người có tài
   khoản CRM mẫu + nhân sự không đăng nhập CRM, đủ 4 trạng thái) lưu localStorage 'goku-wp57-hr-demo'. */
(function () {
  'use strict';
  var G = window.GOKU; if (!G || G.mode === 'server') return;
  var C = window.GokuHR; if (!C) return;
  var KEY = 'goku-wp57-hr-demo', D = null;
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var nowIso = function () { return new Date().toISOString().replace('T', ' ').slice(0, 19); };
  function role() { try { return (typeof state !== 'undefined' && state.v2Role) || 'admin'; } catch (e) { return 'admin'; } }
  function meUser() { try { return G.wp52DemoMe ? G.wp52DemoMe() : null; } catch (e) { return null; } }
  var full = function () { return C.FULL_ROLES.indexOf(role()) >= 0; };
  function save() { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) {} }
  var RANK = { bod: 'Ban giám đốc', sales_director: 'Giám đốc kinh doanh', sales_lead: 'Trưởng phòng', mkt_lead: 'Trưởng phòng', account_lead: 'Trưởng phòng', production_lead: 'Trưởng phòng' };
  var DEPTL = { admin: 'Quản trị', bod: 'Ban giám đốc', hr: 'Hành chính nhân sự', sales_director: 'Kinh doanh', sales_lead: 'Kinh doanh', sales: 'Kinh doanh', mkt_lead: 'Marketing', mkt_staff: 'Marketing', account_lead: 'Account', account_staff: 'Account', production_lead: 'Sản xuất', production: 'Sản xuất', accountant: 'Kế toán', project_admin: 'Hồ sơ dự án' };
  function seed() {
    var ppl = (G.wp52DemoPeople && G.wp52DemoPeople()) || [];
    var labels = [{ id: 1, name: 'Thử việc', color: '#e8590c' }, { id: 2, name: 'Nhân sự chủ chốt', color: '#315be8' }, { id: 3, name: 'Hà Nội', color: '#0e9f6e' }, { id: 4, name: 'Cộng tác viên', color: '#7048e8' }];
    var emps = [], id = 1, h = function (i, a) { return ((i * 2654435761) >>> 0) % a; };
    ppl.forEach(function (u, i) {
      emps.push({ id: id++, code: u.hr_code || '', attCode: 'HCM.' + (100 + i * 7), name: u.name, dept: u.hr_dept || DEPTL[u.role] || '', position: u.title || '', rank: RANK[u.role] || 'Nhân viên', hireDate: u.hr_hire_date || '', birthDate: (1985 + h(i, 14)) + '-' + pad(1 + h(i + 3, 12)) + '-' + pad(1 + h(i + 7, 28)), gender: h(i, 2) ? 'Nữ' : 'Nam', email: '', phone: '09' + String(10000000 + h(i + 11, 89999999)).slice(0, 8), signature: ['admin', 'bod', 'accountant', 'hr'].indexOf(u.role) >= 0, signatureNote: u.role === 'bod' ? 'VNPT-CA, hết hạn 12/2027' : '', status: 'working', quitDate: '', labels: u.role === 'bod' || u.role === 'admin' ? [2] : u.role === 'sales' && i % 2 ? [1] : [], note: '', userId: u.id });
    });
    var extra = [
      ['NV101', 'Lê Đình Hùng', 'Phòng Triển khai Hà Nội', 'Chuyên viên Triển khai', 'Chuyên viên', '2019-10-08', '1990-09-28', 'Nam', 'working', [3]],
      ['NV102', 'Nguyễn Phương Thảo', 'Phòng Triển khai Hà Nội', 'Chuyên viên Triển khai', 'Nhân viên', '2019-10-09', '1999-06-26', 'Nữ', 'maternity', [3]],
      ['NV103', 'Nguyễn Quyên', 'Phòng Triển khai Hà Nội', 'Chuyên viên Triển khai', 'Nhân viên', '2021-06-01', '1999-12-07', 'Nữ', 'maternity', [3]],
      ['NV104', 'Mai Thu Hà', 'Sản xuất', 'Dựng phim', 'Nhân viên', '2021-05-01', '1999-09-21', 'Nữ', 'working', []],
      ['NV105', 'Hoàng Thị Hồng Hoa', 'Sản xuất', '3D Artist', 'Nhân viên', '2021-06-01', '1998-09-29', 'Nữ', 'maternity', []],
      ['NV106', 'Lê Thị Châu', 'Kinh doanh', 'Trưởng nhóm kinh doanh', 'Trưởng nhóm', '2021-06-22', '', 'Nữ', 'working', [2]],
      ['NV107', 'Nguyễn Văn Tiến', 'Kinh doanh', 'Chuyên viên kinh doanh bậc 1', 'Chuyên viên', '2021-06-29', '', 'Nam', 'quit', []],
      ['NV108', 'Phan Thị Thanh Hà', 'Kinh doanh', 'Chuyên viên kinh doanh bậc 1', 'Chuyên viên', '2021-07-07', '1991-08-08', 'Nữ', 'working', []],
      ['NV109', 'Lê Thanh Thủy Tiên', 'Kiểm thử Tour 360', 'Kiểm thử', 'Chuyên viên', '2021-07-07', '', 'Nữ', 'quit', []],
      ['NV110', 'Lưu Quỳnh Trang', 'Hành chính nhân sự', 'Hành chính nhân sự', 'Nhân viên', '2021-08-13', '', 'Nữ', 'maternity', []],
      ['NV111', 'Đỗ Trường Xuân', 'Marketing', 'Thiết kế', 'Nhân viên', '2021-08-17', '1996-01-01', 'Nam', 'working', [4]],
      ['NV112', 'Trần Minh Khang', 'Sản xuất', 'Flycam', 'Nhân viên', '', '2001-03-15', 'Nam', 'pending', [1]],
      ['NV113', 'Võ Ngọc Ánh', 'Account', 'Account', 'Nhân viên', '', '2000-11-02', 'Nữ', 'pending', [1]],
      ['NV114', 'Phạm Quốc Bảo', 'Sản xuất', 'Kỹ thuật 3D', 'Nhân viên', '2020-02-10', '1994-05-19', 'Nam', 'quit', []]
    ];
    extra.forEach(function (x, i) { emps.push({ id: id++, code: x[0], attCode: 'HN.' + (500 + i * 3), name: x[1], dept: x[2], position: x[3], rank: x[4], hireDate: x[5], birthDate: x[6], gender: x[7], email: '', phone: '', signature: i % 4 === 0, signatureNote: '', status: x[8], quitDate: x[8] === 'quit' ? '2026-0' + (3 + i % 6) + '-15' : '', labels: x[9], note: x[8] === 'pending' ? 'Đã ký thư mời nhận việc' : '', userId: null }); });
    emps.forEach(function (e) { e.createdAt = nowIso(); e.createdBy = 'Dữ liệu mẫu'; e.updatedAt = ''; e.updatedBy = ''; });
    D = { v: 1, seq: id, labelSeq: 5, emps: emps, labels: labels, hist: [] };
    save();
  }
  function load() { try { D = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { D = null; } if (!D || D.v !== 1 || !Array.isArray(D.emps)) seed(); }
  var lbMap = function () { var m = {}; D.labels.forEach(function (l) { m[l.id] = l; }); return m; };
  function out(e) { var m = lbMap(), o = JSON.parse(JSON.stringify(e)); o.labels = (o.labels || []).filter(function (x) { return m[x]; }); o.labelNames = o.labels.map(function (x) { return m[x].name; }); return o; }
  var ok = function (d) { return { ok: true, status: 200, data: Object.assign({ ok: true }, d) }; };
  var fail = function (msg, st) { return { ok: false, status: st || 400, data: { ok: false, error: msg } }; };
  var byId = function (id) { return D.emps.filter(function (e) { return e.id === Number(id); })[0]; };
  var codeTaken = function (code, except) { var k = C.fold(code); return !!k && D.emps.some(function (e) { return e.id !== except && C.fold(e.code) === k; }); };
  function hist(id, action, changes) { D.hist.push({ empId: id, at: nowIso(), by: (meUser() || {}).name || 'Bạn', action: action, changes: changes }); if (D.hist.length > 2000) D.hist = D.hist.slice(-2000); }
  function labelIds(names) {
    var outIds = [];
    (names || []).forEach(function (n) { var nm = C.str(n, 40); if (!nm) return; var l = D.labels.filter(function (x) { return C.fold(x.name) === C.fold(nm); })[0]; if (!l) { l = { id: D.labelSeq++, name: nm, color: C.COLORS[D.labels.length % C.COLORS.length] }; D.labels.push(l); } if (outIds.indexOf(l.id) < 0) outIds.push(l.id); });
    return outIds;
  }
  /** Bản sao quy tắc writeEmp của máy chủ */
  function write(id, data, action, merge) {
    var cur = id ? byId(id) : null;
    if (id && !cur) throw { m: 'Không tìm thấy hồ sơ nhân sự.', s: 404 };
    if (data.code !== undefined && codeTaken(data.code, id || 0)) throw { m: 'Mã NV "' + data.code + '" đã có ở hồ sơ khác.', s: 409 };
    var before = cur ? out(cur) : null, e = cur || { id: D.seq++, code: '', attCode: '', name: '', dept: '', position: '', rank: '', hireDate: '', birthDate: '', gender: '', email: '', phone: '', signature: false, signatureNote: '', status: 'working', quitDate: '', labels: [], note: '', userId: null, createdAt: nowIso(), createdBy: (meUser() || {}).name || '' };
    Object.keys(data).forEach(function (k) { if (k !== 'labelNames' && k !== 'labels' && C.FIELD[k] || k === 'signatureNote') e[k] = data[k]; });
    if (data.status && data.status !== 'quit' && data.quitDate === undefined) e.quitDate = '';
    if (data.labels !== undefined || data.labelNames !== undefined) { var ids = data.labels !== undefined ? data.labels.map(Number) : labelIds(data.labelNames); if (merge && cur) ids = cur.labels.concat(ids.filter(function (x) { return cur.labels.indexOf(x) < 0; })); e.labels = ids; }
    if (!e.name) throw { m: 'Thiếu họ và tên.', s: 400 };
    e.updatedAt = nowIso(); e.updatedBy = (meUser() || {}).name || '';
    if (!cur) { D.emps.push(e); hist(e.id, action, [{ k: 'name', l: 'Tạo hồ sơ', from: '', to: e.name }]); }
    else { var after = out(e), ch = C.diff(before, (function () { var o = {}; Object.keys(data).forEach(function (k) { if (k !== 'labelNames' && k !== 'labels') o[k] = after[k]; }); return o; })()); if (JSON.stringify(before.labels) !== JSON.stringify(after.labels)) ch.push({ k: 'labels', l: 'Nhãn', from: before.labelNames.join(', '), to: after.labelNames.join(', ') }); if (ch.length) hist(e.id, action, ch); }
    // đồng bộ Mã NV / Ngày vào / Phòng ban sang hồ sơ chấm công mẫu của tài khoản liên kết
    if (e.userId && (data.code !== undefined || data.hireDate !== undefined || data.dept !== undefined)) try { G.api('/api/workplace/profile/' + e.userId, { method: 'PUT', body: { code: e.code, hireDate: e.hireDate, dept: e.dept } }); } catch (x) {}
    return out(e);
  }
  function list() {
    var me = meUser(), f = full();
    var all = D.emps.map(function (e) { var o = out(e); if (me && e.userId === me.id) o.self = true; return o; });
    var depts = []; all.forEach(function (e) { if (e.dept && depts.indexOf(e.dept) < 0) depts.push(e.dept); }); depts.sort(function (a, b) { return a.localeCompare(b, 'vi'); });
    var users = f ? ((G.wp52DemoPeople && G.wp52DemoPeople()) || []).map(function (u) { return { id: u.id, name: u.name, username: 'demo' + u.id, role: u.role, active: true }; }) : [];
    return ok({ full: f, canEdit: f, canImport: f, labels: f ? D.labels.slice() : [], depts: depts, statuses: C.STATUSES, counts: C.counts(all), users: users, employees: all.map(function (e) { return C.project(e, f); }) });
  }
  function route(url, o) {
    var m = (o && o.method) || 'GET', b = (o && o.body) || {}, path = url.split('?')[0], mm;
    var need = function (what) { if (!full()) throw { m: 'Chỉ Hành chính nhân sự, Ban giám đốc hoặc Admin được ' + what + '.', s: 403 }; };
    if (path === '/api/workplace/employees' && m === 'GET') return list();
    if (path === '/api/workplace/employees' && m === 'POST') { need('thêm hồ sơ nhân sự'); var c = C.clean(b, {}); if (c.errors.length) return fail(c.errors.join('; ')); var e = write(0, c.data, 'create'); if (b.userId) byId(e.id).userId = Number(b.userId); save(); return ok({ employee: out(byId(e.id)) }); }
    if (path === '/api/workplace/employees/import' && m === 'POST') {
      need('nhập danh sách nhân sự');
      if (!Array.isArray(b.matrix) || !b.matrix.length) return fail('Tệp không có dữ liệu.');
      var plan = C.planImport(b.matrix, D.emps.map(out)); if (!plan.ok) return fail(plan.error);
      if (b.dryRun !== false) return ok({ dryRun: true, plan: plan });
      var res = { created: 0, updated: 0, same: 0, errors: 0 }, snap = JSON.stringify(D);
      try { plan.rows.forEach(function (r) { if (r.action === 'error') { res.errors++; return; } if (r.action === 'same') { res.same++; return; } write(r.action === 'update' ? r.id : 0, r.data, 'import', true); res[r.action === 'new' ? 'created' : 'updated']++; }); } catch (x) { D = JSON.parse(snap); throw x; }
      save(); return ok({ dryRun: false, plan: plan, result: res });
    }
    if (path === '/api/workplace/employees/bulk' && m === 'POST') {
      need('thao tác hàng loạt trên hồ sơ nhân sự');
      var ids = (b.ids || []).map(Number), n = 0, data;
      if (!ids.length) return fail('Chưa chọn nhân sự nào.');
      if (b.action === 'dept') { data = { dept: C.str(b.dept, 80) }; if (!data.dept) return fail('Nhập phòng ban.'); }
      else if (b.action === 'status') { var st = C.parseStatus(b.status); if (st.err || !st.v) return fail('Trạng thái không hợp lệ.'); data = { status: st.v }; if (st.v === 'quit') { var qd = C.parseDate(b.quitDate); if (qd.err) return fail('Ngày nghỉ việc không hợp lệ.'); if (qd.v) data.quitDate = qd.v; } }
      else if (b.action !== 'labels') return fail('Thao tác không hợp lệ.');
      ids.forEach(function (id) {
        var cur = byId(id); if (!cur) return;
        if (b.action === 'labels') { var add = (b.add || []).map(Number), rm = (b.remove || []).map(Number), next = cur.labels.filter(function (x) { return rm.indexOf(x) < 0; }); add.forEach(function (x) { if (next.indexOf(x) < 0) next.push(x); }); if (JSON.stringify(next) === JSON.stringify(cur.labels)) return; write(id, { labels: next }, 'bulk'); }
        else write(id, data, 'bulk');
        n++;
      });
      save(); return ok({ updated: n });
    }
    if ((mm = /^\/api\/workplace\/employees\/(\d+)\/history$/.exec(path))) { need('xem lịch sử hồ sơ nhân sự'); var hid = Number(mm[1]); return ok({ history: D.hist.filter(function (x) { return x.empId === hid; }).reverse() }); }
    if ((mm = /^\/api\/workplace\/employees\/(\d+)$/.exec(path))) {
      if (m === 'PUT') { need('sửa hồ sơ nhân sự'); var c2 = C.clean(b, { partial: true }); if (c2.errors.length) return fail(c2.errors.join('; ')); if (Array.isArray(b.labels)) { c2.data.labels = b.labels; delete c2.data.labelNames; } var cur2 = byId(mm[1]); if (cur2 && b.userId !== undefined) { var uid = Number(b.userId) || null; if (!uid && cur2.userId) return fail('Tài khoản CRM đang hoạt động phải có hồ sơ – muốn đổi, hãy liên kết tài khoản này ở hồ sơ khác (hồ sơ này tự bỏ liên kết).', 409); D.emps.forEach(function (x) { if (uid && x.userId === uid && x.id !== cur2.id) x.userId = null; }); cur2.userId = uid; } var e2 = write(Number(mm[1]), c2.data, 'edit'); save(); return ok({ employee: e2 }); }
      if (m === 'DELETE') { need('xoá hồ sơ nhân sự'); var d = byId(mm[1]); if (!d) return fail('Không tìm thấy hồ sơ nhân sự.', 404); if (d.userId) return fail('Hồ sơ đang liên kết tài khoản CRM đang hoạt động – chuyển trạng thái "Nghỉ việc" (hoặc khoá tài khoản) thay vì xoá.', 409); D.emps = D.emps.filter(function (x) { return x !== d; }); hist(d.id, 'delete', [{ k: 'name', l: 'Xoá hồ sơ', from: d.name, to: '' }]); save(); return ok({}); }
    }
    if (path === '/api/workplace/employee-labels' && m === 'POST') { need('quản lý nhãn'); var nm = C.str(b.name, 40); if (!nm) return fail('Nhập tên nhãn.'); if (D.labels.some(function (l) { return C.fold(l.name) === C.fold(nm); })) return fail('Đã có nhãn cùng tên.', 409); var l = { id: D.labelSeq++, name: nm, color: /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '#315be8' }; D.labels.push(l); save(); return ok({ label: l, labels: D.labels }); }
    if ((mm = /^\/api\/workplace\/employee-labels\/(\d+)$/.exec(path))) {
      need('quản lý nhãn');
      var lid = Number(mm[1]), lb = D.labels.filter(function (x) { return x.id === lid; })[0]; if (!lb) return fail('Không tìm thấy nhãn.', 404);
      if (m === 'PUT') { var nn = b.name === undefined ? lb.name : C.str(b.name, 40); if (!nn) return fail('Nhập tên nhãn.'); if (D.labels.some(function (x) { return x.id !== lid && C.fold(x.name) === C.fold(nn); })) return fail('Đã có nhãn cùng tên.', 409); lb.name = nn; if (/^#[0-9a-f]{6}$/i.test(b.color || '')) lb.color = b.color; save(); return ok({ labels: D.labels }); }
      if (m === 'DELETE') { D.labels = D.labels.filter(function (x) { return x.id !== lid; }); D.emps.forEach(function (e) { e.labels = e.labels.filter(function (x) { return x !== lid; }); }); save(); return ok({ labels: D.labels }); }
    }
    return null;
  }
  /** Xuất trong bản xem thử: trả bảng (dòng tiêu đề + dữ liệu) – giao diện tự tạo tệp .xlsx / .csv */
  G.wp57DemoExport = function (q) {
    if (!full()) return null;
    var lst = D.emps.map(out), ids = (q.ids || []).map(Number);
    lst = ids.length ? lst.filter(function (e) { return ids.indexOf(e.id) >= 0; }) : C.filter(lst, q);
    lst = C.sort(lst, C.FIELD[q.sort] ? q.sort : 'code', q.dir);
    var m = {}; D.labels.forEach(function (l) { m[l.id] = l; });
    return C.exportMatrix(lst, q.cols, m);
  };
  G.wp57DemoReset = function () { seed(); };
  load();
  var base = G.api;
  G.api = function (url) {
    if (/^\/api\/workplace\/(employees|employee-labels)(\/|\?|$)/.test(url)) {
      var r;
      try { r = route.apply(null, arguments); } catch (e) { r = e && e.m ? fail(e.m, e.s) : (console.error('[wp57 demo]', e), fail('Lỗi bản xem thử: ' + (e && e.message), 500)); }
      if (r) return Promise.resolve(JSON.parse(JSON.stringify(r)));
    }
    return base.apply(this, arguments);
  };
})();
