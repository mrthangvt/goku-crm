/* Goku CRM V5.7 · Nơi làm việc – tab "Hồ sơ nhân sự": thêm chế độ "Danh sách nhân sự" (bảng toàn công ty kiểu 1Office,
   màu CRM) bên cạnh thẻ "Hồ sơ & bảng công" cũ. Nối vào v52/workplace.js qua G.wp52x (X.profileView, X.H, X.input).
   - Tab trạng thái có đếm (Tất cả · Đang làm việc · Nghỉ thai sản · Nghỉ việc · Chờ nhận việc), tìm kiếm, lọc phòng ban / nhãn,
     sắp xếp cột, phân trang, cố định cột chọn · Mã NV · Họ tên khi cuộn ngang, chọn nhiều → gán nhãn / đổi phòng ban / đổi trạng thái.
   - Thanh công cụ: Nhãn · Phòng ban · Email (mailto: các dòng chọn có email; SMS không làm) · Export · Import · Cài đặt (chọn cột,
     nhớ theo người dùng trong localStorage) · Thêm nhân sự. Bấm 1 dòng → hồ sơ chi tiết (sửa, lịch sử, mở bảng công nếu có tài khoản).
   - Import: tải mẫu nhập (.xlsx) → chọn tệp .xlsx / .xls / .csv → xem trước (mới / cập nhật / không đổi / lỗi) → xác nhận.
     Đọc .xlsx bằng bộ đọc tích hợp (DecompressionStream – chạy cả bản offline); .xls hoặc khi lỗi → thư viện SheetJS của lõi.
   - Quyền do máy chủ quyết định (full = HCNS · BOD · Admin); vai trò khác chỉ có danh bạ cơ bản, không nhập / xuất.
   Mọi chuỗi đưa vào HTML đều qua E (G.esc). */
(function () {
  'use strict';
  var G = window.GOKU, X = G && G.wp52x, C = window.GokuHR;
  if (!X || !C) return;
  var V = X.V, E = X.E, I = X.I, S = X.S, chip = X.chip, api = X.api, toast = X.toast;
  var P = {
    tag: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4Z"/><circle cx="7.5" cy="7.5" r=".8" fill="currentColor"/>',
    org: '<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M12 12V8"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    exp: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M12 18v-6M9 15l3 3 3-3"/>',
    imp: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>',
    gear: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    idcard: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h2M15 12h2M7 16h10"/>',
    history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
    trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    sort: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>', up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'
  };
  var J = function (k, sz) { return P[k] ? S(P[k], sz) : I(k, sz); };
  var STATUS_CLS = { working: 'green', maternity: 'purple', quit: 'gray', pending: 'amber' };
  var PER = [20, 50, 100, 200];
  var H = { mode: '', data: null, loading: false, err: '', q: '', dept: '', label: '', status: 'all', sk: 'code', sd: 'asc', page: 1, per: 50, sel: {}, cols: null, imp: null };
  var uidKey = function () { return (G.user && G.user.id) || ((typeof state !== 'undefined' && state.v2Role) || 'demo'); };
  var ls = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  try { var sv = JSON.parse(ls.get('goku-wp57-hr-view') || '{}'); if (sv.mode) H.mode = sv.mode; if (PER.indexOf(sv.per) >= 0) H.per = sv.per; if (sv.sk && C.FIELD[sv.sk]) { H.sk = sv.sk; H.sd = sv.sd === 'desc' ? 'desc' : 'asc'; } } catch (e) {}
  function remember() { ls.set('goku-wp57-hr-view', JSON.stringify({ mode: H.mode, per: H.per, sk: H.sk, sd: H.sd })); }
  var full = function () { return !!(H.data && H.data.full); };
  var manager = function () { return !!(V.data && V.data.me && V.data.me.manager); };

  // ================================================================ dữ liệu
  function load() {
    if (H.loading) return;
    H.loading = true; H.err = '';
    return api('/api/workplace/employees').then(function (d) {
      H.data = d; H.lb = {}; (d.labels || []).forEach(function (l) { H.lb[l.id] = l; });
      var ids = {}; d.employees.forEach(function (e) { ids[e.id] = 1; }); Object.keys(H.sel).forEach(function (k) { if (!ids[k]) delete H.sel[k]; });
      H.cols = null;
    }).catch(function (e) { H.err = e.message; }).then(function () { H.loading = false; X.paint(); });
  }
  function reload() { H.data = H.data || null; H.loading = false; return load(); }
  function availCols() { return full() ? C.FIELDS.map(function (f) { return f.k; }).filter(function (k) { return k !== 'name'; }) : C.BASIC_KEYS.filter(function (k) { return k !== 'name'; }); }
  function cols() {
    if (H.cols) return H.cols;
    var av = availCols(), def = full() ? C.DEFAULT_COLS.filter(function (k) { return k !== 'name'; }) : ['code', 'dept', 'position', 'rank', 'status'], saved = null;
    try { saved = JSON.parse(ls.get('goku-wp57-cols-' + uidKey() + (full() ? '' : '-basic')) || 'null'); } catch (e) {}
    var list = Array.isArray(saved) ? saved.filter(function (k) { return av.indexOf(k) >= 0; }) : def;
    H.cols = list.length ? list : def;
    return H.cols;
  }
  function shown() { var cs = cols(), i = cs.indexOf('code'), out = cs.filter(function (k) { return k !== 'code'; }); return { code: i >= 0, rest: out }; }
  function filtered(ignoreStatus) {
    var d = H.data; if (!d) return [];
    return C.filter(d.employees, { q: H.q, dept: H.dept, label: H.label, status: ignoreStatus ? '' : H.status });
  }
  function rows() { return C.sort(filtered(), H.sk, H.sd); }
  var selIds = function () { return Object.keys(H.sel).map(Number); };

  // ================================================================ vẽ
  X.profileView = function (base) {
    if (!H.mode) H.mode = manager() ? 'list' : 'card';
    var seg = '<div class="wp57-modebar"><div class="wp-seg wp57-seg" role="tablist"><button class="' + (H.mode === 'list' ? 'on' : '') + '" data-wp="hr-mode" data-arg="list">' + J('list', 15) + 'Danh sách nhân sự</button><button class="' + (H.mode === 'card' ? 'on' : '') + '" data-wp="hr-mode" data-arg="card">' + J('idcard', 15) + 'Hồ sơ & bảng công</button></div>' +
      (H.mode === 'list' && H.data ? '<span class="wp57-modenote">' + (full() ? 'Toàn bộ nhân sự công ty – kể cả người không đăng nhập CRM' : 'Danh bạ nhân sự cơ bản') + '</span>' : '') + '</div>';
    return seg + (H.mode === 'list' ? listView() : base());
  };
  function listView() {
    if (!H.data) { if (!H.loading && !H.err) setTimeout(load, 0); return X.card('Danh sách nhân sự', '', H.err ? '<div class="wp-none">' + E(H.err) + ' <button class="wp-btn sm" data-wp="hr-reload">Thử lại</button></div>' : '<div class="wp-empty"><div class="wp-spin"></div>Đang tải danh sách nhân sự…</div>', 'wp57-card'); }
    var d = H.data, f = full(), all = filtered(true), cnt = C.counts(all), list = rows();
    var pages = Math.max(1, Math.ceil(list.length / H.per)); if (H.page > pages) H.page = pages;
    var from = (H.page - 1) * H.per, pageRows = list.slice(from, from + H.per);
    var tabs = '<div class="wp57-stabs" role="tablist">' + [['all', 'Tất cả']].concat(C.STATUSES).map(function (s) { return '<button role="tab" class="wp57-stab' + (H.status === s[0] ? ' on' : '') + '" data-wp="hr-status" data-arg="' + s[0] + '">' + E(s[1]) + ' <b>(' + (cnt[s[0]] || 0) + ')</b></button>'; }).join('') + '</div>';
    var tool = function (act, ic, label, extra) { return '<button class="wp57-tool' + (extra || '') + '" data-wp="' + act + '" title="' + E(label) + '">' + J(ic, 19) + '<span>' + E(label) + '</span></button>'; };
    var tools = '<div class="wp57-tools">' + (f ? tool('hr-labels', 'tag', 'Nhãn') + tool('hr-dept', 'org', 'Phòng ban') + tool('hr-email', 'mail', 'Email') + tool('hr-export', 'exp', 'Export') + tool('hr-import', 'imp', 'Import', ' imp') : '') + tool('hr-cols', 'gear', 'Cài đặt') + '</div>';
    var filters = '<div class="wp57-filters"><label class="wp57-search">' + J('search', 16) + '<input class="wp-in sm" data-wpk="hr.q" placeholder="Tìm tên, mã NV, phòng ban, vị trí…" value="' + E(H.q) + '" aria-label="Tìm nhân sự"></label>' +
      '<select class="wp-in sm" data-wpk="hr.dept" aria-label="Lọc phòng ban"><option value="">Tất cả phòng ban</option>' + d.depts.map(function (x) { return '<option' + (x === H.dept ? ' selected' : '') + '>' + E(x) + '</option>'; }).join('') + '</select>' +
      (f ? '<select class="wp-in sm" data-wpk="hr.label" aria-label="Lọc nhãn"><option value="">Tất cả nhãn</option>' + d.labels.map(function (l) { return '<option value="' + l.id + '"' + (String(l.id) === String(H.label) ? ' selected' : '') + '>' + E(l.name) + '</option>'; }).join('') + '</select>' : '') +
      (H.q || H.dept || H.label ? '<button class="wp-link" data-wp="hr-clear">Xoá lọc</button>' : '') + '<span class="wp-grow"></span>' +
      (f ? '<button class="wp-btn sm primary" data-wp="hr-new">＋ Thêm nhân sự</button>' : '') + '</div>';
    var n = selIds().length;
    var bulk = f && n ? '<div class="wp57-bulk"><b>Đã chọn ' + n + '</b><button class="wp-btn sm" data-wp="hr-labels">' + J('tag', 15) + 'Gán nhãn</button><button class="wp-btn sm" data-wp="hr-dept">' + J('org', 15) + 'Đổi phòng ban</button><button class="wp-btn sm" data-wp="hr-bulkstatus">Đổi trạng thái</button><button class="wp-btn sm" data-wp="hr-email">' + J('mail', 15) + 'Email</button><button class="wp-btn sm" data-wp="hr-export">' + J('exp', 15) + 'Xuất dòng chọn</button><button class="wp-link" data-wp="hr-selnone">Bỏ chọn</button></div>' : '';
    var sh = shown(), allOnPage = pageRows.length && pageRows.every(function (e) { return H.sel[e.id]; });
    var th = function (k, cls) { var on = H.sk === k; return '<th class="' + (cls || '') + (on ? ' sorted' : '') + '" data-wp="hr-sort" data-arg="' + k + '" aria-sort="' + (on ? (H.sd === 'asc' ? 'ascending' : 'descending') : 'none') + '"><span>' + E(C.FIELD[k].l) + '</span>' + J(on ? (H.sd === 'asc' ? 'up' : 'down') : 'sort', 13) + '</th>'; };
    var head = '<tr>' + (f ? '<th class="st s0"><input type="checkbox" class="wp57-ck" data-ck="page"' + (allOnPage ? ' checked' : '') + ' aria-label="Chọn cả trang"></th>' : '') + (sh.code ? th('code', 'st s1') : '') + th('name', 'st s2' + (sh.code ? '' : ' nocode')) + sh.rest.map(function (k) { return th(k, 'c-' + k); }).join('') + '</tr>';
    var body = pageRows.map(function (e) {
      return '<tr data-wp="hr-open" data-arg="' + e.id + '" tabindex="0" class="' + (H.sel[e.id] ? 'sel' : '') + '">' + (f ? '<td class="st s0"><input type="checkbox" class="wp57-ck" data-ck="' + e.id + '"' + (H.sel[e.id] ? ' checked' : '') + ' aria-label="Chọn ' + E(e.name) + '"></td>' : '') +
        (sh.code ? '<td class="st s1">' + E(e.code || '—') + '</td>' : '') + '<td class="st s2' + (sh.code ? '' : ' nocode') + '"><span class="wp57-nm">' + E(e.name) + '</span>' + (e.self ? '<em class="wp57-me">Tôi</em>' : '') + (f && e.userId ? '<em class="wp57-crm" title="Có tài khoản CRM">CRM</em>' : '') + '</td>' +
        sh.rest.map(function (k) { return '<td class="c-' + k + '">' + cellHtml(e, k) + '</td>'; }).join('') + '</tr>';
    }).join('') || '<tr><td colspan="' + (3 + sh.rest.length) + '" class="wp-none">Không có nhân sự phù hợp bộ lọc.</td></tr>';
    var cards = '<div class="wp57-cards">' + (pageRows.map(function (e) {
      return '<div class="wp57-mc' + (H.sel[e.id] ? ' sel' : '') + '" data-wp="hr-open" data-arg="' + e.id + '" role="button" tabindex="0">' + (f ? '<input type="checkbox" class="wp57-ck" data-ck="' + e.id + '"' + (H.sel[e.id] ? ' checked' : '') + ' aria-label="Chọn ' + E(e.name) + '">' : '') + G.avatarHtml(e.name, 38) +
        '<div class="wp57-mc-m"><b>' + E(e.name) + (e.self ? ' <em class="wp57-me">Tôi</em>' : '') + '</b><small>' + E([e.code, e.dept].filter(Boolean).join(' · ')) + '</small><small>' + E([e.position, e.rank].filter(Boolean).join(' · ')) + '</small>' +
        (f && (e.labels || []).length ? '<span class="wp57-lbs">' + labelChips(e.labels) + '</span>' : '') + '</div>' + chip(C.STATUS_LABEL[e.status] || '', STATUS_CLS[e.status]) + '</div>';
    }).join('') || '<div class="wp-none">Không có nhân sự phù hợp bộ lọc.</div>') + '</div>';
    var pager = '<div class="wp57-pager"><span>' + (list.length ? (from + 1) + '–' + Math.min(list.length, from + H.per) + ' / ' : '') + '<b>' + list.length + '</b> nhân sự</span><span class="wp-grow"></span>' +
      '<label>Mỗi trang <select class="wp-in sm" data-wpk="hr.per">' + PER.map(function (p) { return '<option' + (p === H.per ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select></label>' +
      '<button class="wp-btn icon sm" data-wp="hr-page" data-arg="-1"' + (H.page <= 1 ? ' disabled' : '') + ' title="Trang trước">' + I('left', 15) + '</button><b class="wp57-pg">' + H.page + ' / ' + pages + '</b><button class="wp-btn icon sm" data-wp="hr-page" data-arg="1"' + (H.page >= pages ? ' disabled' : '') + ' title="Trang sau">' + I('right', 15) + '</button></div>';
    return '<section class="wp-card wp57-card"><div class="wp57-top">' + tabs + tools + '</div>' + filters + bulk +
      '<div class="wp57-wrap" data-keep-scroll="hr"><table class="wp57-tbl' + (f ? ' hasck' : '') + '"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>' + cards + pager +
      (f ? '' : '<p class="wp-note">Anh/chị đang xem danh bạ cơ bản. Ngày sinh, giới tính, chữ ký số, số điện thoại… chỉ HCNS, Ban giám đốc và Admin xem được.</p>') + '</section>';
  }
  function labelChips(ids) { return (ids || []).map(function (id) { var l = H.lb && H.lb[id]; return l ? '<i class="wp57-lb" style="--c:' + E(l.color) + '">' + E(l.name) + '</i>' : ''; }).join(''); }
  function cellHtml(e, k) {
    if (k === 'status') return chip(C.STATUS_LABEL[e.status] || '—', STATUS_CLS[e.status]);
    if (k === 'labels') return labelChips(e.labels);
    if (k === 'signature') return e.signature ? '<span class="wp57-sig" title="' + E(e.signatureNote || 'Có chữ ký số') + '">' + I('check', 14) + 'Có</span>' : (e.signatureNote ? '<small class="wp-sm">' + E(e.signatureNote) + '</small>' : '');
    var t = C.cellText(e, k, H.lb);
    return t ? E(t) : '<span class="wp57-dash">—</span>';
  }

  // ================================================================ chi tiết / sửa hồ sơ
  var field = X.field;
  function empById(id) { return ((H.data && H.data.employees) || []).filter(function (e) { return String(e.id) === String(id); })[0]; }
  function openEmp(id) {
    var e = id ? empById(id) : null, f = full();
    if (id && !e) return;
    if (!f) {
      var rowsKv = C.BASIC_KEYS.map(function (k) { return [C.FIELD[k].l, k === 'status' ? C.STATUS_LABEL[e.status] : e[k] || '—']; });
      G.modal('<div class="wp-modal wp57-modal"><div class="wp-mh"><div class="wp-mh-l">' + G.avatarHtml(e.name, 44) + '<div><span class="wp-eyebrow">DANH BẠ NHÂN SỰ</span><h2>' + E(e.name) + '</h2></div></div><button class="wp-x" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' +
        '<div class="wp-kv">' + rowsKv.map(function (x) { return '<div><span>' + E(x[0]) + '</span><b>' + E(x[1]) + '</b></div>'; }).join('') + '</div>' +
        (e.self ? '<div class="wp-btnrow end"><button class="wp-btn primary" data-wp="hr-card" data-arg="">' + J('idcard', 16) + 'Xem hồ sơ & bảng công của tôi</button></div>' : '') + '</div>');
      return;
    }
    e = e || { status: 'working', labels: [] };
    var inp = function (k, extra) { var fl = C.FIELD[k]; return field(fl.l, '<input class="wp-in" name="' + k + '" value="' + E(fl.t === 'date' ? C.dmy(e[k]) : e[k] || '') + '"' + (fl.t === 'date' ? ' placeholder="dd/mm/yyyy" inputmode="numeric"' : '') + (fl.max ? ' maxlength="' + fl.max + '"' : '') + (extra || '') + '>'); };
    var dl = '<datalist id="wp57-depts">' + H.data.depts.map(function (x) { return '<option value="' + E(x) + '">'; }).join('') + '</datalist>';
    var users = H.data.users || [], linked = {}; H.data.employees.forEach(function (x) { if (x.userId && x.id !== e.id) linked[x.userId] = x.name; });
    var userSel = '<select class="wp-in" name="userId"><option value="">— Không có tài khoản CRM —</option>' + users.filter(function (u) { return !linked[u.id] || u.id === e.userId; }).map(function (u) { return '<option value="' + u.id + '"' + (u.id === e.userId ? ' selected' : '') + '>' + E(u.name + ' · ' + u.username + (u.active ? '' : ' (đã khoá)')) + '</option>'; }).join('') + '</select>';
    var lbs = '<div class="wp57-lbpick">' + H.data.labels.map(function (l) { return '<label class="wp57-lbopt" style="--c:' + E(l.color) + '"><input type="checkbox" name="lb" value="' + l.id + '"' + ((e.labels || []).indexOf(l.id) >= 0 ? ' checked' : '') + '><span>' + E(l.name) + '</span></label>'; }).join('') + (H.data.labels.length ? '' : '<small class="wp-sm">Chưa có nhãn – tạo ở nút "Nhãn" trên thanh công cụ.</small>') + '</div>';
    var body = '<div class="wp-form2">' + inp('code') + inp('attCode') + field('Họ và tên *', '<input class="wp-in" name="name" maxlength="120" required value="' + E(e.name || '') + '">', true) +
      field('Phòng ban', '<input class="wp-in" name="dept" list="wp57-depts" maxlength="80" value="' + E(e.dept || '') + '">' + dl) + inp('position') + inp('rank', ' list="wp57-ranks"') +
      field('Trạng thái', '<select class="wp-in" name="status">' + C.STATUSES.map(function (s) { return '<option value="' + s[0] + '"' + (e.status === s[0] ? ' selected' : '') + '>' + E(s[1]) + '</option>'; }).join('') + '</select>') +
      inp('hireDate') + inp('quitDate') + inp('birthDate') +
      field('Giới tính', '<select class="wp-in" name="gender"><option value="">—</option>' + C.GENDERS.map(function (g) { return '<option' + (e.gender === g ? ' selected' : '') + '>' + g + '</option>'; }).join('') + '</select>') +
      inp('email', ' type="email"') + inp('phone', ' inputmode="tel"') +
      field('Chữ ký số', '<select class="wp-in" name="signatureHas"><option value="0">Không</option><option value="1"' + (e.signature ? ' selected' : '') + '>Có</option></select>') + field('Ghi chú chữ ký số', '<input class="wp-in" name="signatureNote" maxlength="200" placeholder="VD: VNPT-CA, hết hạn 12/2027" value="' + E(e.signatureNote || '') + '">') +
      field('Tài khoản CRM liên kết', userSel) + '<div class="wp-f"><span>Nhãn</span>' + lbs + '</div>' +
      field('Ghi chú', '<textarea class="wp-in" name="note" rows="2" maxlength="2000">' + E(e.note || '') + '</textarea>', true) + '</div>' +
      '<datalist id="wp57-ranks"><option value="Nhân viên"><option value="Chuyên viên"><option value="Trưởng nhóm"><option value="Trưởng phòng"><option value="Giám đốc"><option value="Ban giám đốc"></datalist>';
    var meta = e.id ? '<p class="wp-note">' + (e.userId ? 'Liên kết tài khoản CRM: Mã NV, Ngày vào, Phòng ban được đồng bộ với chấm công / bảng công. ' : 'Nhân sự không đăng nhập CRM (chỉ có hồ sơ). ') + (e.updatedAt ? 'Sửa lần cuối ' + E(e.updatedBy || '') + ' · ' + E(when(e.updatedAt)) : e.createdBy ? 'Tạo bởi ' + E(e.createdBy) : '') + '</p>' : '';
    var foot = '<div class="wp-btnrow end">' + (e.id && !e.userId ? '<button class="wp-btn danger" type="button" data-wp="hr-del" data-arg="' + e.id + '">' + J('trash', 15) + 'Xoá</button>' : '') + (e.id ? '<button class="wp-btn" type="button" data-wp="hr-hist" data-arg="' + e.id + '">' + J('history', 15) + 'Lịch sử</button>' : '') + (e.userId ? '<button class="wp-btn" type="button" data-wp="hr-card" data-arg="' + e.userId + '">' + J('idcard', 15) + 'Bảng công</button>' : '') + '<span class="wp-grow"></span><button class="wp-btn" type="button" data-wp="close">Huỷ</button><button class="wp-btn primary" type="submit">' + (e.id ? 'Lưu hồ sơ' : 'Thêm nhân sự') + '</button></div>';
    G.modal('<form class="wp-modal wp57-modal" data-wp57="emp" data-id="' + (e.id || '') + '" novalidate><div class="wp-mh"><div class="wp-mh-l">' + (e.name ? G.avatarHtml(e.name, 44) : '<i class="wp-tpl-ic blue">' + I('users', 20) + '</i>') + '<div><span class="wp-eyebrow">' + (e.id ? 'HỒ SƠ NHÂN SỰ' + (e.code ? ' · ' + E(e.code) : '') : 'THÊM NHÂN SỰ') + '</span><h2>' + E(e.name || 'Nhân sự mới') + '</h2></div></div><div class="wp-mh-r">' + (e.id ? chip(C.STATUS_LABEL[e.status], STATUS_CLS[e.status]) : '') + '<button class="wp-x" type="button" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div></div>' +
      body + meta + '<div class="wp57-histbox" id="wp57-hist"></div><p class="wp-err" id="wp57-err"></p>' + foot + '</form>', true);
  }
  function submitEmp(form) {
    var id = form.getAttribute('data-id'), b = {}, err = form.querySelector('#wp57-err'), btn = form.querySelector('button[type=submit]');
    Array.prototype.forEach.call(form.elements, function (el) { if (el.name && el.name !== 'lb') b[el.name] = el.value.trim(); });
    b.labels = Array.prototype.filter.call(form.querySelectorAll('input[name=lb]'), function (x) { return x.checked; }).map(function (x) { return Number(x.value); });
    b.signatureHas = b.signatureHas === '1'; b.userId = b.userId ? Number(b.userId) : null;
    if (!b.name) { err.textContent = 'Nhập họ và tên.'; return; }
    btn.disabled = true; err.textContent = '';
    api(id ? '/api/workplace/employees/' + Number(id) : '/api/workplace/employees', { method: id ? 'PUT' : 'POST', body: b }).then(function () { G.closeModal(); toast(id ? 'Đã lưu hồ sơ nhân sự.' : 'Đã thêm nhân sự.'); afterWrite(); })
      .catch(function (e) { err.textContent = e.message; btn.disabled = false; });
  }
  function afterWrite() { load(); V.people = null; V.prof = null; if (X.ts) X.ts.data = null; }
  function when(at) { var d = new Date(String(at).replace(' ', 'T') + (/Z|\+/.test(at) ? '' : 'Z')); return isNaN(d) ? String(at) : d.toLocaleString('vi-VN'); }
  var ACT = { auto: 'Tạo từ tài khoản CRM', create: 'Thêm', edit: 'Sửa', import: 'Nhập Excel', bulk: 'Thao tác hàng loạt', profile: 'Sửa hồ sơ chấm công', link: 'Liên kết tài khoản', delete: 'Xoá' };
  function showHist(id) {
    var box = document.getElementById('wp57-hist'); if (!box) return;
    box.innerHTML = '<div class="wp-empty"><div class="wp-spin"></div></div>';
    api('/api/workplace/employees/' + Number(id) + '/history').then(function (d) {
      box.innerHTML = '<h4 class="wp-h4">Lịch sử thay đổi</h4>' + (d.history.length ? '<ul class="wp57-hist">' + d.history.map(function (h) {
        var t = h.at ? when(h.at) : '';
        return '<li><b>' + E(h.by || 'Hệ thống') + '</b> · ' + E(ACT[h.action] || h.action) + ' <small>' + E(t) + '</small><div>' + h.changes.map(function (c) { return '<span>' + E(c.l) + (c.from || c.to ? ': ' + (c.from ? '<s>' + E(c.from) + '</s> → ' : '') + E(c.to || '(trống)') : '') + '</span>'; }).join('') + '</div></li>';
      }).join('') + '</ul>' : '<div class="wp-none">Chưa có thay đổi.</div>');
    }).catch(function (e) { box.innerHTML = '<div class="wp-none">' + E(e.message) + '</div>'; });
  }

  // ================================================================ nhãn · phòng ban · trạng thái hàng loạt
  function labelsModal() {
    var n = selIds().length, ls0 = H.data.labels;
    var rowsH = ls0.map(function (l) {
      var on = n ? selIds().filter(function (id) { var e = empById(id); return e && e.labels.indexOf(l.id) >= 0; }).length : 0;
      return '<div class="wp57-lbrow"><input type="color" value="' + E(l.color) + '" data-lbc="' + l.id + '" aria-label="Màu nhãn"><input class="wp-in sm" value="' + E(l.name) + '" data-lbn="' + l.id + '" maxlength="40" aria-label="Tên nhãn"><small>' + H.data.employees.filter(function (e) { return (e.labels || []).indexOf(l.id) >= 0; }).length + ' người</small>' +
        (n ? '<button class="wp-btn sm" data-wp="hr-lbapply" data-arg="add:' + l.id + '">Gán' + (on ? ' (' + on + '/' + n + ')' : '') + '</button><button class="wp-btn sm" data-wp="hr-lbapply" data-arg="remove:' + l.id + '"' + (on ? '' : ' disabled') + '>Gỡ</button>' : '') +
        '<button class="wp-btn icon sm danger" data-wp="hr-lbdel" data-arg="' + l.id + '" title="Xoá nhãn">' + J('trash', 14) + '</button></div>';
    }).join('') || '<div class="wp-none">Chưa có nhãn nào.</div>';
    G.modal('<div class="wp-modal wp57-modal"><div class="wp-mh"><div class="wp-mh-l"><i class="wp-tpl-ic blue">' + J('tag', 20) + '</i><div><span class="wp-eyebrow">NHÃN NHÂN SỰ</span><h2>' + (n ? 'Gán nhãn cho ' + n + ' nhân sự' : 'Quản lý nhãn') + '</h2></div></div><button class="wp-x" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' +
      '<div class="wp57-lblist">' + rowsH + '</div><div class="wp57-lbadd"><input type="color" id="wp57-lbnc" value="' + C.COLORS[ls0.length % C.COLORS.length] + '" aria-label="Màu"><input class="wp-in sm" id="wp57-lbnn" maxlength="40" placeholder="Tên nhãn mới, vd: Thử việc"><button class="wp-btn sm primary" data-wp="hr-lbadd">＋ Thêm nhãn</button></div>' +
      '<p class="wp-note">' + (n ? 'Bấm "Gán" / "Gỡ" để áp dụng cho các dòng đã chọn. ' : 'Chọn nhiều dòng trong bảng để gán nhãn hàng loạt. ') + 'Đổi tên / màu được lưu ngay khi rời ô.</p><p class="wp-err" id="wp57-err"></p></div>', true);
  }
  function deptModal() {
    var n = selIds().length, counts = {};
    H.data.employees.forEach(function (e) { if (e.dept) counts[e.dept] = (counts[e.dept] || 0) + 1; });
    var list = '<div class="wp57-deptlist">' + H.data.depts.map(function (x) { return '<button class="wp57-dept' + (x === H.dept ? ' on' : '') + '" data-wp="' + (n ? 'hr-deptpick' : 'hr-deptfilter') + '" data-arg="' + E(x) + '"><span>' + E(x) + '</span><small>' + (counts[x] || 0) + '</small></button>'; }).join('') + '</div>';
    G.modal('<div class="wp-modal wp57-modal"><div class="wp-mh"><div class="wp-mh-l"><i class="wp-tpl-ic blue">' + J('org', 20) + '</i><div><span class="wp-eyebrow">PHÒNG BAN</span><h2>' + (n ? 'Đổi phòng ban cho ' + n + ' nhân sự' : 'Lọc theo phòng ban') + '</h2></div></div><button class="wp-x" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' +
      (n ? '<form data-wp57="dept" class="wp57-deptform"><input class="wp-in" name="dept" list="wp57-depts2" maxlength="80" required placeholder="Chọn hoặc nhập phòng ban mới"><datalist id="wp57-depts2">' + H.data.depts.map(function (x) { return '<option value="' + E(x) + '">'; }).join('') + '</datalist><button class="wp-btn primary" type="submit">Áp dụng</button></form><p class="wp-note">Hoặc bấm 1 phòng ban có sẵn:</p>' : '<p class="wp-note">Bấm phòng ban để lọc bảng' + (H.dept ? ' · <button class="wp-link" data-wp="hr-deptfilter" data-arg="">Bỏ lọc phòng ban</button>' : '') + '</p>') +
      list + '<p class="wp-err" id="wp57-err"></p></div>', true);
  }
  function bulk(body, msg) {
    body.ids = selIds();
    return api('/api/workplace/employees/bulk', { method: 'POST', body: body }).then(function (d) { toast(msg.replace('{n}', d.updated)); afterWrite(); return d; });
  }
  function statusModal() {
    G.modal('<form class="wp-modal wp57-modal" data-wp57="status"><div class="wp-mh"><div><span class="wp-eyebrow">THAO TÁC HÀNG LOẠT</span><h2>Đổi trạng thái ' + selIds().length + ' nhân sự</h2></div><button class="wp-x" type="button" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div><div class="wp-form2">' +
      field('Trạng thái mới', '<select class="wp-in" name="status">' + C.STATUSES.map(function (s) { return '<option value="' + s[0] + '">' + E(s[1]) + '</option>'; }).join('') + '</select>') + field('Ngày nghỉ việc (khi chọn Nghỉ việc)', '<input class="wp-in" name="quitDate" placeholder="dd/mm/yyyy">') +
      '</div><p class="wp-err" id="wp57-err"></p><div class="wp-btnrow end"><button class="wp-btn" type="button" data-wp="close">Huỷ</button><button class="wp-btn primary" type="submit">Áp dụng</button></div></form>');
  }

  // ================================================================ cột hiển thị
  function colsModal() {
    var av = availCols(), cur = cols();
    G.modal('<form class="wp-modal wp57-modal" data-wp57="cols"><div class="wp-mh"><div class="wp-mh-l"><i class="wp-tpl-ic blue">' + J('gear', 20) + '</i><div><span class="wp-eyebrow">CÀI ĐẶT BẢNG</span><h2>Chọn cột hiển thị</h2></div></div><button class="wp-x" type="button" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' +
      '<div class="wp57-colpick"><label class="dis"><input type="checkbox" checked disabled><span>Họ và tên (luôn hiện)</span></label>' + av.map(function (k) { return '<label><input type="checkbox" name="col" value="' + k + '"' + (cur.indexOf(k) >= 0 ? ' checked' : '') + '><span>' + E(C.FIELD[k].l) + '</span></label>'; }).join('') + '</div>' +
      '<p class="wp-note">Lựa chọn được nhớ cho tài khoản của anh/chị trên trình duyệt này.' + (full() ? '' : ' Danh bạ cơ bản chỉ có các cột trên.') + '</p><div class="wp-btnrow end"><button class="wp-btn" type="button" data-wp="hr-colsreset">Mặc định</button><span class="wp-grow"></span><button class="wp-btn" type="button" data-wp="close">Huỷ</button><button class="wp-btn primary" type="submit">Lưu</button></div></form>');
  }
  function saveCols(list) { ls.set('goku-wp57-cols-' + uidKey() + (full() ? '' : '-basic'), JSON.stringify(list)); H.cols = null; X.paint(); }

  // ================================================================ tệp Excel: ghi .xlsx (zip không nén) · đọc .xlsx / .csv
  var CRC = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xffffffff; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function buildXlsx(rows, sheet, widths) {
    var x = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); };
    var col = function (i) { var s = ''; i++; while (i) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
    var body = rows.map(function (r, ri) { return '<row r="' + (ri + 1) + '">' + r.map(function (v, ci) { var ref = col(ci) + (ri + 1), s = ri === 0 ? ' s="1"' : ''; if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + s + '><v>' + v + '</v></c>'; if (v === '' || v == null) return ''; return '<c r="' + ref + '" t="inlineStr"' + s + '><is><t xml:space="preserve">' + x(v) + '</t></is></c>'; }).join('') + '</row>'; }).join('');
    var hdr = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    var cw = '<cols>' + (widths || []).map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>';
    var files = [
      ['[Content_Types].xml', hdr + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
      ['_rels/.rels', hdr + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', hdr + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + x(sheet).slice(0, 31) + '" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', hdr + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', hdr + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EFFF"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs></styleSheet>'],
      ['xl/worksheets/sheet1.xml', hdr + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' + (widths ? cw : '') + '<sheetData>' + body + '</sheetData></worksheet>']
    ];
    var enc = new TextEncoder(), parts = [], central = [], off = 0;
    files.forEach(function (f) {
      var name = enc.encode(f[0]), data = enc.encode(f[1]), crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      var c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      parts.push(new Uint8Array(h.buffer), name, data); central.push(new Uint8Array(c.buffer), name); off += 30 + name.length + data.length;
    });
    var cdLen = central.reduce(function (a, b) { return a + b.length; }, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdLen, true); end.setUint32(16, off, true);
    return new Blob(parts.concat(central, [new Uint8Array(end.buffer)]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  function toCsv(rows) { return '﻿' + rows.map(function (r) { return r.map(function (v) { var s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\r\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(','); }).join('\r\n') + '\r\n'; }
  function saveBlob(blob, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800); }
  /** CSV: tự nhận dấu phân cách (, ; tab), ô trong ngoặc kép, bỏ BOM */
  function parseCsv(text) {
    text = String(text).replace(/^﻿/, '');
    var first = text.split(/\r?\n/, 1)[0] || '', delim = [',', ';', '\t'].sort(function (a, b) { return first.split(b).length - first.split(a).length; })[0];
    var out = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
      if (ch === '"') q = true; else if (ch === delim) { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; } else cell += ch;
    }
    if (cell || row.length) { row.push(cell); out.push(row); }
    return out.map(function (r) { return r.map(function (c) { return /^'[=+\-@]/.test(c) ? c.slice(1) : c; }); });
  }
  function inflate(bytes) { var ds = new DecompressionStream('deflate-raw'); return new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  /** Đọc trang tính đầu tiên của .xlsx (không cần thư viện): ô số giữ dạng số (ngày = serial Excel) */
  function readXlsxNative(buf) {
    var u8 = new Uint8Array(buf), dv = new DataView(buf), dec = new TextDecoder();
    var eocd = -1; for (var i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return Promise.reject(new Error('Tệp không phải .xlsx hợp lệ.'));
    var n = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), ents = {};
    for (var k = 0; k < n; k++) { var meth = dv.getUint16(p + 10, true), cs = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true); ents[dec.decode(u8.subarray(p + 46, p + 46 + nl))] = { m: meth, cs: cs, lo: lo }; p += 46 + nl + xl + cl; }
    var get = function (name) { var e = ents[name]; if (!e) return Promise.resolve(null); var lo = e.lo, start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), data = u8.subarray(start, start + e.cs); return (e.m === 8 ? inflate(data) : Promise.resolve(data)).then(function (b) { return dec.decode(b); }); };
    var xml = function (s) { return new DOMParser().parseFromString(s, 'application/xml'); };
    var tags = function (doc, t) { return Array.prototype.slice.call(doc.getElementsByTagNameNS('*', t)); };
    return Promise.all([get('xl/workbook.xml'), get('xl/_rels/workbook.xml.rels'), get('xl/sharedStrings.xml')]).then(function (r) {
      if (!r[0]) throw new Error('Tệp không phải .xlsx hợp lệ.');
      var sh = tags(xml(r[0]), 'sheet')[0], rid = sh && (sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
      var target = 'worksheets/sheet1.xml';
      if (r[1] && rid) tags(xml(r[1]), 'Relationship').forEach(function (x) { if (x.getAttribute('Id') === rid) target = x.getAttribute('Target'); });
      target = target.replace(/^\/?xl\//, '').replace(/^\//, '');
      var ss = r[2] ? tags(xml(r[2]), 'si').map(function (si) { return tags(si, 't').map(function (t) { return t.textContent; }).join(''); }) : [];
      return get('xl/' + target).then(function (s) {
        if (!s) throw new Error('Không đọc được trang tính đầu tiên.');
        var out = [];
        tags(xml(s), 'row').forEach(function (row) {
          var ri = Number(row.getAttribute('r')) - 1, arr = [];
          tags(row, 'c').forEach(function (c, ci) {
            var ref = c.getAttribute('r') || '', m = /^([A-Z]+)/.exec(ref), col = ci;
            if (m) { col = 0; for (var j = 0; j < m[1].length; j++) col = col * 26 + m[1].charCodeAt(j) - 64; col--; }
            var t = c.getAttribute('t'), v = tags(c, 'v')[0], val = '';
            if (t === 's') val = ss[Number(v && v.textContent)] || ''; else if (t === 'inlineStr') val = tags(c, 't').map(function (x) { return x.textContent; }).join(''); else if (t === 'b') val = v && v.textContent === '1'; else if (t === 'str' || t === 'e') val = v ? v.textContent : ''; else if (v) { var num = Number(v.textContent); val = isFinite(num) ? num : v.textContent; }
            arr[col] = val;
          });
          for (var z = 0; z < arr.length; z++) if (arr[z] === undefined) arr[z] = '';
          out[ri >= 0 ? ri : out.length] = arr;
        });
        for (var y = 0; y < out.length; y++) if (!out[y]) out[y] = [];
        return out;
      });
    });
  }
  function sheetJs() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (typeof loadSheetJs17 === 'function') return loadSheetJs17().then(function () { return window.XLSX; });
    return Promise.reject(new Error('Không tải được bộ đọc Excel – lưu tệp dạng .xlsx hoặc .csv rồi thử lại.'));
  }
  function readFile(file) {
    var name = (file.name || '').toLowerCase();
    if (file.size > 15 * 1024 * 1024) return Promise.reject(new Error('Tệp quá lớn (tối đa 15 MB).'));
    if (/\.(csv|txt)$/.test(name)) return file.text().then(parseCsv);
    return file.arrayBuffer().then(function (buf) {
      var lib = function () { return sheetJs().then(function (XL) { var wb = XL.read(new Uint8Array(buf), { type: 'array' }); return XL.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }); }); };
      if (/\.xlsx$/.test(name) && typeof DecompressionStream === 'function') return readXlsxNative(buf).catch(function () { return lib(); });
      return lib();
    });
  }

  // ================================================================ nhập Excel (xem trước → xác nhận)
  function importModal() {
    H.imp = null;
    G.modal('<div class="wp-modal wp57-modal wp57-imp"><div class="wp-mh"><div class="wp-mh-l"><i class="wp-tpl-ic blue">' + J('imp', 20) + '</i><div><span class="wp-eyebrow">IMPORT DANH SÁCH NHÂN SỰ</span><h2>Nhập từ Excel</h2></div></div><button class="wp-x" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' +
      '<ol class="wp57-steps"><li><b>Tải mẫu nhập</b> (đúng các cột) hoặc dùng tệp <b>xuất từ 1Office</b> – hệ thống tự nhận tiêu đề có dấu / không dấu.</li><li><b>Chọn tệp</b> .xlsx, .xls hoặc .csv – ngày dạng dd/mm/yyyy hoặc ô ngày của Excel.</li><li><b>Xem trước</b> dòng mới / cập nhật (theo Mã NV) / lỗi rồi bấm xác nhận. Ô trống khi cập nhật = giữ nguyên dữ liệu cũ.</li></ol>' +
      '<div class="wp-btnrow"><button class="wp-btn" data-wp="hr-template">' + J('file', 16) + 'Tải mẫu nhập (.xlsx)</button><label class="wp-btn primary wp57-file">' + J('imp', 16) + 'Chọn tệp Excel / CSV<input type="file" id="wp57-file" accept=".xlsx,.xls,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"></label></div>' +
      '<div id="wp57-prev"></div><p class="wp-err" id="wp57-err"></p></div>', true);
  }
  var ACT_LABEL = { new: ['Thêm mới', 'green'], update: ['Cập nhật', 'blue'], same: ['Không đổi', 'gray'], error: ['Lỗi', 'red'] };
  function renderPreview() {
    var box = document.getElementById('wp57-prev'); if (!box || !H.imp) return;
    var p = H.imp.plan, f = H.imp.filter || 'all', s = p.summary;
    var list = p.rows.filter(function (r) { return f === 'all' || r.action === f; });
    var tabs = '<div class="wp57-ptabs">' + [['all', 'Tất cả', s.total], ['new', 'Thêm mới', s.new], ['update', 'Cập nhật', s.update], ['same', 'Không đổi', s.same], ['error', 'Lỗi', s.error]].map(function (t) { return '<button class="wp-fchip' + (f === t[0] ? ' on' : '') + (t[0] === 'error' && t[2] ? ' bad' : '') + '" data-wp="hr-pfilter" data-arg="' + t[0] + '">' + E(t[1]) + ' <small>' + t[2] + '</small></button>'; }).join('') + '</div>';
    var info = '<div class="wp57-pinfo">' + E(H.imp.file) + ' · tiêu đề ở dòng ' + p.headerRow + ' · nhận ' + p.columns.length + ' cột: ' + E(p.columns.map(function (c) { return c.l; }).join(', ')) + (p.unknown.length ? '<br><span class="wp57-warn">Bỏ qua cột không nhận ra: ' + E(p.unknown.join(', ')) + '</span>' : '') + '</div>';
    var tbl = '<div class="wp57-pwrap"><table class="wp-tbl wp57-ptbl"><thead><tr><th>Dòng</th><th>Kết quả</th><th>Mã NV</th><th>Họ và tên</th><th>Chi tiết</th></tr></thead><tbody>' + (list.slice(0, 400).map(function (r) {
      var a = ACT_LABEL[r.action], det = r.action === 'error' ? '<span class="wp57-errtxt">' + E(r.errors.join(' · ')) + '</span>' : r.action === 'update' ? E('Khớp theo ' + r.matchBy + ': ') + r.changes.map(function (c) { return '<span class="wp57-chg">' + E(c.l) + ': ' + (c.from ? '<s>' + E(c.from) + '</s> → ' : '') + '<b>' + E(c.to || '(trống)') + '</b></span>'; }).join(' ') : r.action === 'new' ? E([r.data.dept, r.data.position, r.data.status ? C.STATUS_LABEL[r.data.status] : ''].filter(Boolean).join(' · ')) : 'Đã có, không thay đổi';
      return '<tr class="a-' + r.action + '"><td>' + r.line + '</td><td>' + chip(a[0], a[1]) + '</td><td>' + E(r.code || '—') + '</td><td><b>' + E(r.name || '—') + '</b></td><td>' + det + (r.warnings && r.warnings.length ? '<br><small class="wp57-warn">' + E(r.warnings.join(' · ')) + '</small>' : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="5" class="wp-none">Không có dòng nào.</td></tr>') + '</tbody></table></div>' + (list.length > 400 ? '<p class="wp-note">Hiển thị 400 / ' + list.length + ' dòng.</p>' : '');
    var go = s.new + s.update;
    box.innerHTML = '<div class="wp57-psum">' + chip(s.new + ' mới', 'green') + chip(s.update + ' cập nhật', 'blue') + chip(s.same + ' không đổi', 'gray') + chip(s.error + ' lỗi', s.error ? 'red' : 'gray') + '</div>' + info + tabs + tbl +
      '<div class="wp-btnrow end">' + (s.error ? '<span class="wp57-warn">Các dòng lỗi sẽ bị bỏ qua – sửa tệp rồi nhập lại (không tạo trùng).</span>' : '') + '<span class="wp-grow"></span><button class="wp-btn" data-wp="close">Huỷ</button><button class="wp-btn primary" data-wp="hr-impgo"' + (go ? '' : ' disabled') + '>Xác nhận nhập ' + go + ' dòng</button></div>';
  }
  function onFile(input) {
    var file = input.files && input.files[0], err = document.getElementById('wp57-err'), box = document.getElementById('wp57-prev'); if (!file) return;
    err.textContent = ''; box.innerHTML = '<div class="wp-empty"><div class="wp-spin"></div>Đang đọc ' + E(file.name) + '…</div>';
    readFile(file).then(function (matrix) {
      matrix = (matrix || []).slice(0, 3020).map(function (r) { return (r || []).slice(0, 60).map(function (c) { return c instanceof Date ? C.dmy(c.getFullYear() + '-' + String(c.getMonth() + 1).padStart(2, '0') + '-' + String(c.getDate()).padStart(2, '0')) : typeof c === 'number' || typeof c === 'boolean' ? c : String(c == null ? '' : c); }); });
      return api('/api/workplace/employees/import', { method: 'POST', body: { matrix: matrix, dryRun: true } }).then(function (d) { H.imp = { file: file.name, matrix: matrix, plan: d.plan, filter: d.plan.summary.error ? 'all' : 'all' }; renderPreview(); });
    }).catch(function (e) { box.innerHTML = ''; err.textContent = e.message; input.value = ''; });
  }
  function doImport(btn) {
    if (!H.imp) return; btn.disabled = true;
    api('/api/workplace/employees/import', { method: 'POST', body: { matrix: H.imp.matrix, dryRun: false } }).then(function (d) {
      var r = d.result; G.closeModal(); H.imp = null;
      toast('Đã nhập: ' + r.created + ' nhân sự mới, cập nhật ' + r.updated + (r.same ? ', ' + r.same + ' không đổi' : '') + (r.errors ? ', bỏ qua ' + r.errors + ' dòng lỗi' : '') + '.');
      afterWrite();
    }).catch(function (e) { var er = document.getElementById('wp57-err'); if (er) er.textContent = e.message; btn.disabled = false; });
  }
  function downloadTemplate() {
    var m = C.templateMatrix();
    saveBlob(buildXlsx(m, 'Mau nhap nhan su', m[0].map(function (h) { return /Họ và tên|Vị trí|Ghi chú|Email|Phòng ban/.test(h) ? 24 : 15; })), 'mau-nhap-danh-sach-nhan-su.xlsx');
    toast('Đã tải mẫu nhập – giữ dòng tiêu đề, xoá 2 dòng ví dụ rồi điền danh sách.');
  }

  // ================================================================ xuất · email
  function exportQuery() { var ids = selIds(); return { ids: ids, status: H.status === 'all' ? '' : H.status, dept: H.dept, label: H.label, q: H.q, sort: H.sk, dir: H.sd, cols: ['code', 'name'].concat(cols().filter(function (k) { return k !== 'code'; })) }; }
  function doExport(fmt) {
    var q = exportQuery(), stamp = X.today(), name = 'danh-sach-nhan-su-' + stamp + '.' + fmt, n = q.ids.length;
    if (!X.server) {
      var m = G.wp57DemoExport && G.wp57DemoExport(q); if (!m) return toast('Chỉ HCNS, Ban giám đốc hoặc Admin được xuất danh sách nhân sự.');
      saveBlob(fmt === 'csv' ? new Blob([toCsv(m)], { type: 'text/csv;charset=utf-8' }) : buildXlsx(m, 'Danh sach nhan su', [5].concat(m[0].slice(1).map(function (h) { return /Họ và tên|Vị trí|Ghi chú|Email/.test(h) ? 26 : 15; }))), name);
      toast('Đã xuất ' + (m.length - 1) + ' nhân sự' + (n ? ' đã chọn' : ' theo bộ lọc') + ' (bản xem thử – tạo trên trình duyệt).'); G.closeModal(); return;
    }
    var qs = 'format=' + fmt + '&sort=' + encodeURIComponent(q.sort) + '&dir=' + q.dir + '&cols=' + encodeURIComponent(q.cols.join(',')) + (n ? '&ids=' + q.ids.join(',') : '&status=' + encodeURIComponent(q.status) + '&dept=' + encodeURIComponent(q.dept) + '&label=' + encodeURIComponent(q.label) + '&q=' + encodeURIComponent(q.q));
    fetch('/api/workplace/employees/export?' + qs, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (d) { throw new Error(d.error || 'Không xuất được (' + r.status + ').'); });
      var cd = r.headers.get('Content-Disposition') || '', nm = (/filename="([^"]+)"/.exec(cd) || [])[1] || name;
      return r.blob().then(function (b) { saveBlob(b, nm); toast('Đã xuất ' + nm); G.closeModal(); });
    }).catch(function (e) { toast(e.message); });
  }
  function exportModal() {
    var n = selIds().length, cnt = n || rows().length, ex = exportQuery().cols.map(function (k) { return C.FIELD[k].l; });
    G.modal('<div class="wp-modal wp57-modal"><div class="wp-mh"><div class="wp-mh-l"><i class="wp-tpl-ic green">' + J('exp', 20) + '</i><div><span class="wp-eyebrow">EXPORT</span><h2>Xuất ' + cnt + ' nhân sự ' + (n ? 'đã chọn' : 'theo bộ lọc') + '</h2></div></div><button class="wp-x" data-wp="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' +
      '<p class="wp-p">Các cột đang hiển thị: ' + E(ex.join(', ')) + '. Tệp xuất có cùng tiêu đề với mẫu nhập – sửa xong có thể nhập lại để cập nhật.</p><div class="wp-btnrow end"><button class="wp-btn" data-wp="hr-exportgo" data-arg="csv">' + I('download', 16) + 'CSV</button><button class="wp-btn primary" data-wp="hr-exportgo" data-arg="xlsx">' + I('download', 16) + 'Excel (.xlsx)</button></div></div>');
  }
  function emailSel() {
    var ids = selIds();
    if (!ids.length) return toast('Chọn (tick) các nhân sự cần gửi email trong bảng.');
    var mails = ids.map(empById).filter(function (e) { return e && e.email; }).map(function (e) { return e.email; });
    if (!mails.length) return toast('Các nhân sự đã chọn chưa có email trong hồ sơ.');
    var miss = ids.length - mails.length;
    location.href = 'mailto:?bcc=' + mails.map(encodeURIComponent).join(',');
    toast('Mở ứng dụng email với ' + mails.length + ' người nhận (Bcc)' + (miss ? ' · ' + miss + ' người chưa có email' : '') + '.');
  }

  // ================================================================ thao tác
  var XH = X.H;
  XH['hr-mode'] = function (m) { H.mode = m === 'card' ? 'card' : 'list'; remember(); X.paint(); };
  XH['hr-reload'] = function () { load(); };
  XH['hr-status'] = function (s) { H.status = s; H.page = 1; X.paint(); };
  XH['hr-sort'] = function (k) { if (!C.FIELD[k]) return; if (H.sk === k) H.sd = H.sd === 'asc' ? 'desc' : 'asc'; else { H.sk = k; H.sd = 'asc'; } remember(); X.paint(); };
  XH['hr-page'] = function (n) { H.page = Math.max(1, H.page + (Number(n) || 0)); X.paint(); var w = document.querySelector('.wp57-card'); if (w && w.getBoundingClientRect().top < 0) w.scrollIntoView({ block: 'start' }); };
  XH['hr-clear'] = function () { H.q = ''; H.dept = ''; H.label = ''; H.page = 1; X.paint(); };
  XH['hr-open'] = function (id) { openEmp(id); };
  XH['hr-new'] = function () { openEmp(0); };
  XH['hr-hist'] = function (id) { showHist(id); };
  XH['hr-del'] = function (id) {
    var e = empById(id); if (!e) return;
    G.ask('Xoá hồ sơ "' + e.name + '"' + (e.code ? ' (' + e.code + ')' : '') + '? Thao tác không hoàn tác (lịch sử vẫn ghi lại).', { title: 'Xoá hồ sơ nhân sự', ok: 'Xoá', cancel: 'Không', danger: true }).then(function (y) {
      if (!y) return; api('/api/workplace/employees/' + Number(id), { method: 'DELETE' }).then(function () { G.closeModal(); toast('Đã xoá hồ sơ.'); delete H.sel[id]; afterWrite(); }).catch(function (er) { toast(er.message); });
    });
  };
  XH['hr-card'] = function (uid) { G.closeModal(); H.mode = 'card'; remember(); var u = Number(uid) || 0; if (u || V.profUser) { V.profUser = u; V.prof = null; V.profErr = ''; } X.paint(); };
  XH['hr-selnone'] = function () { H.sel = {}; X.paint(); };
  XH['hr-labels'] = function () { labelsModal(); };
  XH['hr-lbadd'] = function (a, el) {
    var n = document.getElementById('wp57-lbnn'), c = document.getElementById('wp57-lbnc'); if (!n || !n.value.trim()) return;
    el.disabled = true; api('/api/workplace/employee-labels', { method: 'POST', body: { name: n.value.trim(), color: c.value } }).then(function () { return load(); }).then(labelsModal).catch(function (e) { var er = document.getElementById('wp57-err'); if (er) er.textContent = e.message; el.disabled = false; });
  };
  XH['hr-lbdel'] = function (id) { var l = H.lb[id]; if (!l) return; G.ask('Xoá nhãn "' + l.name + '"? Nhãn sẽ được gỡ khỏi mọi hồ sơ.', { title: 'Xoá nhãn', ok: 'Xoá', cancel: 'Không', danger: true }).then(function (y) { if (!y) return labelsModal(); api('/api/workplace/employee-labels/' + Number(id), { method: 'DELETE' }).then(function () { if (String(H.label) === String(id)) H.label = ''; return load(); }).then(labelsModal).catch(function (e) { toast(e.message); }); }); };
  XH['hr-lbapply'] = function (arg, el) { var p = String(arg).split(':'), body = { action: 'labels' }; body[p[0] === 'remove' ? 'remove' : 'add'] = [Number(p[1])]; el.disabled = true; bulk(body, (p[0] === 'remove' ? 'Đã gỡ nhãn khỏi ' : 'Đã gán nhãn cho ') + '{n} nhân sự.').then(function () { return load(); }).then(labelsModal).catch(function (e) { toast(e.message); el.disabled = false; }); };
  XH['hr-dept'] = function () { deptModal(); };
  XH['hr-deptfilter'] = function (d) { H.dept = d || ''; H.page = 1; G.closeModal(); X.paint(); };
  XH['hr-deptpick'] = function (d) { bulk({ action: 'dept', dept: d }, 'Đã đổi phòng ban cho {n} nhân sự.').then(function () { G.closeModal(); }).catch(function (e) { toast(e.message); }); };
  XH['hr-bulkstatus'] = function () { statusModal(); };
  XH['hr-email'] = function () { emailSel(); };
  XH['hr-export'] = function () { exportModal(); };
  XH['hr-exportgo'] = function (f) { doExport(f === 'csv' ? 'csv' : 'xlsx'); };
  XH['hr-import'] = function () { importModal(); };
  XH['hr-template'] = function () { downloadTemplate(); };
  XH['hr-pfilter'] = function (f) { if (H.imp) { H.imp.filter = f; renderPreview(); } };
  XH['hr-impgo'] = function (a, el) { doImport(el); };
  XH['hr-cols'] = function () { colsModal(); };
  XH['hr-colsreset'] = function () { ls.set('goku-wp57-cols-' + uidKey() + (full() ? '' : '-basic'), 'null'); H.cols = null; G.closeModal(); X.paint(); };

  var prevInput = X.input;
  X.input = function (k, el, change) {
    if (k === 'hr.q') { if (!change) { H.q = el.value; H.page = 1; X.paint(); } return true; }
    if (k === 'hr.dept' || k === 'hr.label' || k === 'hr.per') {
      var v = el.value;
      if (k === 'hr.dept' && H.dept !== v) { H.dept = v; H.page = 1; X.paint(); }
      if (k === 'hr.label' && String(H.label) !== v) { H.label = v; H.page = 1; X.paint(); }
      if (k === 'hr.per' && H.per !== Number(v)) { H.per = Number(v) || 50; H.page = 1; remember(); X.paint(); }
      return true;
    }
    return prevInput ? prevInput(k, el, change) : false;
  };
  // Ô chọn: chặn sự kiện bấm dòng (mở hồ sơ) ở pha capture, cập nhật lựa chọn ở 'change'
  document.addEventListener('click', function (e) { var t = e.target; if (t && t.classList && t.classList.contains('wp57-ck')) e.stopPropagation(); }, true);
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.id === 'wp57-file') return onFile(t);
    if (t && t.getAttribute && (t.getAttribute('data-lbn') || t.getAttribute('data-lbc'))) {
      var id = Number(t.getAttribute('data-lbn') || t.getAttribute('data-lbc')), body = t.getAttribute('data-lbn') ? { name: t.value.trim() } : { color: t.value };
      api('/api/workplace/employee-labels/' + id, { method: 'PUT', body: body }).then(function () { load(); toast('Đã lưu nhãn.'); }).catch(function (er) { toast(er.message); });
      return;
    }
    if (!t || !t.classList || !t.classList.contains('wp57-ck')) return;
    var k = t.getAttribute('data-ck');
    if (k === 'page') { var list = rows(), from = (H.page - 1) * H.per; list.slice(from, from + H.per).forEach(function (x) { if (t.checked) H.sel[x.id] = true; else delete H.sel[x.id]; }); }
    else if (t.checked) H.sel[k] = true; else delete H.sel[k];
    X.paint();
  });
  document.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.wp57-mc[data-wp]')) { e.preventDefault(); e.target.click(); } });
  document.addEventListener('submit', function (e) {
    var f = e.target, kind = f.getAttribute && f.getAttribute('data-wp57'); if (!kind) return;
    e.preventDefault();
    var err = (f.closest('.wp-modal') || f).querySelector('#wp57-err'), fail = function (er) { if (err) err.textContent = er.message; };
    if (kind === 'emp') return submitEmp(f);
    if (kind === 'cols') { var list = Array.prototype.filter.call(f.querySelectorAll('input[name=col]'), function (x) { return x.checked; }).map(function (x) { return x.value; }); saveCols(list); G.closeModal(); return; }
    if (kind === 'dept') { var d = f.elements.dept.value.trim(); if (!d) return fail(new Error('Nhập phòng ban.')); bulk({ action: 'dept', dept: d }, 'Đã đổi phòng ban cho {n} nhân sự.').then(function () { G.closeModal(); }).catch(fail); return; }
    if (kind === 'status') { bulk({ action: 'status', status: f.elements.status.value, quitDate: f.elements.quitDate.value.trim() }, 'Đã đổi trạng thái {n} nhân sự.').then(function () { G.closeModal(); }).catch(fail); }
  });
  // Hồ sơ kiểu cũ (Sửa hồ sơ) đổi Mã NV / Ngày vào / Bộ phận → tải lại danh sách lần tới
  var prevRefresh = X.onRefresh;
  X.onRefresh = function () { if (prevRefresh) prevRefresh(); H.data = null; };
  X.hr = H; // để kiểm thử
})();
