/* Goku CRM V5.7 · Nơi làm việc – Danh sách nhân sự: LÕI DÙNG CHUNG (máy chủ server/workplace-v57.js + bản xem thử offline)
   - Danh mục trường, trạng thái làm việc, trường "danh bạ cơ bản" (người không phải HCNS / BOD / Admin chỉ thấy các trường này).
   - Nhận diện tiêu đề cột linh hoạt khi nhập Excel (có dấu / không dấu, tên cột giống tệp xuất từ 1Office), tự dò dòng tiêu đề.
   - Đọc ngày dd/mm/yyyy, d/m/yy, yyyy-mm-dd hoặc số serial của Excel; trạng thái, giới tính, chữ ký số viết nhiều kiểu.
   - Lập kế hoạch nhập (xem trước): dòng mới / cập nhật theo Mã NV (không có mã → khớp email, rồi họ tên với hồ sơ chưa có mã) /
     không đổi / lỗi (thiếu họ tên, ngày sai, trạng thái lạ, trùng Mã NV trong tệp). Ô trống khi cập nhật = giữ giá trị cũ.
   - Lọc / sắp xếp / bảng xuất dùng chung để kết quả xuất trên máy chủ và bản offline giống nhau.
   Không phụ thuộc DOM; máy chủ nạp bằng new Function('module', …) như finance-calc.js. */
(function (root) {
  'use strict';

  var STATUSES = [['working', 'Đang làm việc'], ['maternity', 'Nghỉ thai sản'], ['quit', 'Nghỉ việc'], ['pending', 'Chờ nhận việc']];
  var STATUS_LABEL = {}; STATUSES.forEach(function (s) { STATUS_LABEL[s[0]] = s[1]; });
  var GENDERS = ['Nam', 'Nữ', 'Khác'];
  /** Danh mục cột: k = khoá dữ liệu, l = tên cột (giống 1Office), basic = thuộc danh bạ cơ bản, t = kiểu */
  var FIELDS = [
    { k: 'code', l: 'Mã NV', basic: true, t: 'text', max: 30 },
    { k: 'attCode', l: 'Mã chấm công', t: 'text', max: 30 },
    { k: 'name', l: 'Họ và tên', basic: true, t: 'text', max: 120 },
    { k: 'dept', l: 'Phòng ban', basic: true, t: 'text', max: 80 },
    { k: 'position', l: 'Vị trí', basic: true, t: 'text', max: 120 },
    { k: 'rank', l: 'Chức vụ', basic: true, t: 'text', max: 80 },
    { k: 'hireDate', l: 'Ngày vào', t: 'date' },
    { k: 'signature', l: 'Chữ ký số', t: 'sig' },
    { k: 'birthDate', l: 'Ngày sinh', t: 'date' },
    { k: 'gender', l: 'Giới tính', t: 'gender' },
    { k: 'email', l: 'Email', t: 'text', max: 160 },
    { k: 'phone', l: 'Số điện thoại', t: 'text', max: 30 },
    { k: 'status', l: 'Trạng thái', basic: true, t: 'status' },
    { k: 'quitDate', l: 'Ngày nghỉ việc', t: 'date' },
    { k: 'labels', l: 'Nhãn', t: 'labels' },
    { k: 'note', l: 'Ghi chú', t: 'text', max: 2000 }
  ];
  var FIELD = {}; FIELDS.forEach(function (f) { FIELD[f.k] = f; });
  var BASIC_KEYS = FIELDS.filter(function (f) { return f.basic; }).map(function (f) { return f.k; });
  var FULL_ROLES = ['hr', 'bod', 'admin'];
  /** Cột của tệp mẫu nhập (đúng thứ tự cột 1Office + các cột bổ sung) */
  var TEMPLATE_KEYS = ['code', 'attCode', 'name', 'dept', 'position', 'rank', 'hireDate', 'signature', 'birthDate', 'gender', 'email', 'phone', 'status', 'quitDate', 'labels', 'note'];
  var DEFAULT_COLS = ['code', 'attCode', 'name', 'dept', 'position', 'rank', 'hireDate', 'signature', 'birthDate', 'gender'];

  // ------------------------------------------------------------------ tiện ích
  function fold(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim(); }
  function key(s) { return fold(s).replace(/[^a-z0-9]+/g, ''); }
  function str(v, n) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n || 500); }
  var pad = function (n) { return String(n).padStart(2, '0'); };
  function isoOk(y, m, d) { if (!(y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return ''; var dt = new Date(Date.UTC(y, m - 1, d)); if (dt.getUTCMonth() !== m - 1) return ''; return y + '-' + pad(m) + '-' + pad(d); }
  function dmy(iso) { return iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : ''; }
  /** Ngày → 'yyyy-mm-dd'. Trả { v } hoặc { err }. Rỗng → { v: '' } */
  function parseDate(v) {
    if (v === null || v === undefined) return { v: '' };
    if (v instanceof Date && !isNaN(v)) return { v: isoOk(v.getFullYear(), v.getMonth() + 1, v.getDate()) || '' };
    if (typeof v === 'number') {
      if (!(v >= 1 && v < 80000)) return { err: 'số ngày Excel không hợp lệ' };
      var d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5); // serial Excel (hệ 1900, đã tính lỗi năm nhuận 1900)
      return { v: isoOk(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()) };
    }
    var s = String(v).trim().replace(/\s+/g, '');
    if (!s) return { v: '' };
    var m;
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:T.*)?$/.exec(s))) { var a = isoOk(+m[1], +m[2], +m[3]); return a ? { v: a } : { err: 'ngày không tồn tại' }; }
    if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(s))) {
      var y = +m[3]; if (m[3].length === 2) y += y > 50 ? 1900 : 2000;
      var b = isoOk(y, +m[2], +m[1]); return b ? { v: b } : { err: 'ngày không tồn tại' };
    }
    if (/^\d{4,5}(\.\d+)?$/.test(s)) return parseDate(Number(s));
    return { err: 'không đọc được ngày (dùng dd/mm/yyyy)' };
  }
  function parseStatus(v) {
    var k = key(v); if (!k) return { v: '' };
    var map = { working: 'working', danglamviec: 'working', danglam: 'working', lamviec: 'working', chinhthuc: 'working', thuviec: 'working', active: 'working',
      maternity: 'maternity', nghithaisan: 'maternity', thaisan: 'maternity',
      quit: 'quit', nghiviec: 'quit', danghiviec: 'quit', thoiviec: 'quit', nghi: 'quit', inactive: 'quit',
      pending: 'pending', chonhanviec: 'pending', chonhan: 'pending', chuanhanviec: 'pending' };
    return map[k] ? { v: map[k] } : { err: 'trạng thái lạ "' + str(v, 40) + '"' };
  }
  function parseGender(v) {
    var k = key(v); if (!k) return { v: '' };
    if (['nam', 'male', 'm', 'trai'].indexOf(k) >= 0) return { v: 'Nam' };
    if (['nu', 'female', 'f', 'gai'].indexOf(k) >= 0) return { v: 'Nữ' };
    if (['khac', 'other'].indexOf(k) >= 0) return { v: 'Khác' };
    return { warn: 'giới tính "' + str(v, 20) + '" không rõ – bỏ qua' };
  }
  /** Chữ ký số: có / không + ghi chú (vd "Có – VNPT CA hết hạn 2027") */
  function parseSig(v) {
    if (v === true || v === 1) return { has: true, note: '' };
    if (v === false || v === 0) return { has: false, note: '' };
    var s = str(v, 200), k = key(s);
    if (!k) return { has: null, note: '' };
    if (['co', 'x', 'yes', 'y', '1', 'true', 'dadangky', 'daco'].indexOf(k) >= 0 || /^[✓✔v]$/i.test(s)) return { has: true, note: '' };
    if (['khong', 'no', 'n', '0', 'false', 'chuaco'].indexOf(k) >= 0) return { has: false, note: '' };
    var neg = /^(khong|chua)/.test(k);
    return { has: !neg, note: s.replace(/^(có|co|không|khong|chưa có|chua co)\s*[-–:·,]?\s*/i, '') };
  }
  function splitLabels(v) { if (Array.isArray(v)) return v.map(function (x) { return str(x, 40); }).filter(Boolean); return String(v == null ? '' : v).split(/[,;|\n]/).map(function (x) { return str(x, 40); }).filter(Boolean); }
  function emailOk(s) { return !s || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s); }

  // ------------------------------------------------------------------ tiêu đề cột
  var ALIASES = {
    code: ['manv', 'manhanvien', 'mansu', 'manhansu', 'employeecode', 'employeeid', 'staffid', 'msnv', 'ma'],
    attCode: ['machamcong', 'mamaychamcong', 'idchamcong', 'attendancecode', 'macc'],
    name: ['hovaten', 'hoten', 'hotennhanvien', 'tennhanvien', 'ten', 'fullname', 'name', 'nhanvien', 'nhansu'],
    dept: ['phongban', 'bophan', 'phong', 'department', 'donvi', 'phongbanbophan'],
    position: ['vitri', 'vitricongviec', 'chucdanh', 'position', 'jobtitle', 'congviec'],
    rank: ['chucvu', 'capbac', 'rank', 'level'],
    hireDate: ['ngayvao', 'ngayvaolam', 'ngaybatdau', 'ngaybatdaulam', 'ngaynhanviec', 'ngayvaocongty', 'hiredate', 'startdate'],
    signature: ['chukyso', 'chuky', 'kyso', 'digitalsignature', 'signature'],
    birthDate: ['ngaysinh', 'sinhngay', 'birthday', 'dob', 'dateofbirth'],
    gender: ['gioitinh', 'gender', 'sex'],
    email: ['email', 'thudientu', 'emailcongty', 'emailcanhan', 'mail'],
    phone: ['sodienthoai', 'dienthoai', 'sdt', 'didong', 'phone', 'mobile', 'dienthoaididong'],
    status: ['trangthai', 'trangthailamviec', 'tinhtrang', 'tinhtranglamviec', 'status'],
    quitDate: ['ngaynghiviec', 'ngaythoiviec', 'ngaynghi', 'quitdate', 'enddate'],
    labels: ['nhan', 'the', 'tag', 'tags', 'labels', 'label'],
    note: ['ghichu', 'note', 'notes', 'mota']
  };
  var ALIAS = {}; Object.keys(ALIASES).forEach(function (k) { ALIASES[k].forEach(function (a) { ALIAS[a] = k; }); });
  var IGNORE = ['tt', 'stt', 'chon', 'select', '#'];
  function mapHeaders(row) {
    var out = { cols: [], unknown: [], dup: [] }, used = {};
    (row || []).forEach(function (h, i) {
      var raw = str(h, 80), k = key(raw); if (!k || IGNORE.indexOf(k) >= 0) return;
      var f = ALIAS[k];
      if (!f) { out.unknown.push(raw); return; }
      if (used[f]) { out.dup.push(raw); return; }
      used[f] = 1; out.cols.push({ i: i, k: f, h: raw });
    });
    out.has = used;
    return out;
  }
  /** Dò dòng tiêu đề trong 15 dòng đầu (tệp 1Office có thể có dòng tiêu đề / logo phía trên) */
  function detectHeader(matrix) {
    var best = null;
    for (var r = 0; r < Math.min(15, (matrix || []).length); r++) {
      var m = mapHeaders(matrix[r]);
      if (m.has.name && (!best || m.cols.length > best.map.cols.length)) best = { row: r, map: m };
    }
    return best;
  }

  // ------------------------------------------------------------------ kiểm tra 1 bản ghi (thêm / sửa tay / nhập)
  /** input: { code, name, … } (giá trị thô). partial = chỉ các khoá có mặt (sửa), bỏ qua ô rỗng nếu skipEmpty (nhập cập nhật).
   *  Trả { data, errors[], warnings[], labelNames[] } – data chỉ chứa khoá hợp lệ đã chuẩn hoá. */
  function clean(input, opts) {
    opts = opts || {};
    var data = {}, errors = [], warnings = [];
    var has = function (k) { return Object.prototype.hasOwnProperty.call(input, k) && input[k] !== undefined; };
    var empty = function (v) { return v === null || v === undefined || (typeof v === 'string' && !v.trim()); };
    FIELDS.forEach(function (f) {
      if (!has(f.k)) return;
      var v = input[f.k];
      if (opts.skipEmpty && empty(v) && f.k !== 'signature') return;
      if (f.t === 'text') {
        var s = str(v, f.max);
        if (f.k === 'email') { s = s.toLowerCase(); if (!emailOk(s)) { errors.push('Email "' + s + '" không hợp lệ'); return; } }
        if (f.k === 'phone') s = s.replace(/[^\d+().\s-]/g, '').trim();
        data[f.k] = s;
      } else if (f.t === 'date') {
        var d = parseDate(v); if (d.err) { errors.push(f.l + ': ' + d.err + ' ("' + str(v, 30) + '")'); return; } data[f.k] = d.v;
      } else if (f.t === 'status') {
        var st = STATUS_LABEL[v] ? { v: v } : parseStatus(v); if (st.err) { errors.push(f.l + ': ' + st.err); return; } if (st.v || !opts.skipEmpty) data[f.k] = st.v;
      } else if (f.t === 'gender') {
        var g = parseGender(v); if (g.warn) { warnings.push(g.warn); return; } data[f.k] = g.v;
      } else if (f.t === 'sig') {
        if (typeof v === 'object' && v && !Array.isArray(v)) { data.signature = !!v.has; data.signatureNote = str(v.note, 200); return; }
        var sg = parseSig(v); if (sg.has === null) { if (!opts.skipEmpty) { data.signature = false; data.signatureNote = ''; } return; }
        data.signature = sg.has; data.signatureNote = sg.note;
      } else if (f.t === 'labels') {
        data.labelNames = splitLabels(v);
      }
    });
    if (has('signatureNote') && typeof input.signatureNote === 'string') data.signatureNote = str(input.signatureNote, 200);
    if (has('signatureHas')) data.signature = !!input.signatureHas;
    if (!opts.partial && !opts.skipEmpty && !data.name) errors.push('Thiếu họ và tên');
    if (opts.partial && has('name') && !str(input.name)) errors.push('Thiếu họ và tên');
    if (data.status === '' && !opts.skipEmpty) data.status = 'working';
    if (data.quitDate && data.hireDate && data.quitDate < data.hireDate) errors.push('Ngày nghỉ việc trước ngày vào');
    if (data.birthDate && data.hireDate && data.birthDate >= data.hireDate) warnings.push('ngày sinh sau ngày vào – kiểm tra lại');
    return { data: data, errors: errors, warnings: warnings };
  }

  // ------------------------------------------------------------------ lập kế hoạch nhập (xem trước)
  /** matrix: mảng dòng (mảng ô) đọc từ tệp. existing: danh sách hồ sơ hiện có ({ id, code, name, email, … }).
   *  Trả { ok, error?, headerRow, columns, unknown, rows: [{ line, action, id?, name, code, data, errors, warnings, changes }], summary } */
  function planImport(matrix, existing, opts) {
    opts = opts || {};
    var hd = detectHeader(matrix);
    if (!hd) return { ok: false, error: 'Không tìm thấy dòng tiêu đề có cột "Họ và tên". Tải mẫu nhập để xem đúng các cột.' };
    var byCode = {}, byEmail = {}, byName = {};
    (existing || []).forEach(function (e) {
      if (e.code) byCode[fold(e.code)] = e;
      if (e.email) byEmail[fold(e.email)] = e;
      var nk = fold(e.name); (byName[nk] = byName[nk] || []).push(e);
    });
    var seen = {}, claimed = {}, rows = [], max = opts.max || 3000;
    for (var r = hd.row + 1; r < matrix.length; r++) {
      var line = matrix[r] || [];
      if (!line.some(function (c) { return c !== null && c !== undefined && String(c).trim() !== ''; })) continue;
      if (rows.length >= max) { rows.push({ line: r + 1, action: 'error', name: '', code: '', data: {}, errors: ['Vượt quá ' + max + ' dòng mỗi lần nhập – chia nhỏ tệp'], warnings: [], changes: [] }); break; }
      var inp = {}; hd.map.cols.forEach(function (c) { inp[c.k] = line[c.i]; });
      var c0 = clean(inp, { skipEmpty: true });
      var errs = c0.errors.slice(), name = str(inp.name, 120), code = str(inp.code, 30);
      if (!name) errs.unshift('Thiếu họ và tên');
      var ck = fold(code);
      if (ck) { if (seen[ck]) errs.push('Trùng Mã NV "' + code + '" với dòng ' + seen[ck] + ' trong tệp'); else seen[ck] = r + 1; }
      var row = { line: r + 1, name: name, code: code, data: c0.data, errors: errs, warnings: c0.warnings, changes: [] };
      if (errs.length) { row.action = 'error'; rows.push(row); continue; }
      var match = ck ? byCode[ck] : null, how = 'Mã NV';
      if (!match && !ck && c0.data.email) { match = byEmail[fold(c0.data.email)]; how = 'email'; }
      if (!match) { var cands = (byName[fold(name)] || []).filter(function (e) { return !e.code; }); if (cands.length === 1) { match = cands[0]; how = 'họ tên (hồ sơ chưa có Mã NV)'; } }
      if (match && claimed[match.id]) { row.action = 'error'; row.errors.push('Cùng khớp hồ sơ "' + match.name + '" với dòng ' + claimed[match.id]); rows.push(row); continue; }
      if (match) {
        claimed[match.id] = r + 1;
        row.id = match.id; row.matchBy = how;
        row.changes = diff(match, c0.data);
        row.action = row.changes.length ? 'update' : 'same';
      } else {
        row.action = 'new';
        if (!c0.data.status) c0.data.status = 'working';
      }
      rows.push(row);
    }
    var sum = { total: rows.length, new: 0, update: 0, same: 0, error: 0 };
    rows.forEach(function (x) { sum[x.action]++; });
    return { ok: true, headerRow: hd.row + 1, columns: hd.map.cols.map(function (c) { return { k: c.k, h: c.h, l: FIELD[c.k].l }; }), unknown: hd.map.unknown, rows: rows, summary: sum };
  }
  /** Các trường thay đổi khi áp dữ liệu nhập lên hồ sơ cũ (nhãn: chỉ thêm nhãn mới) */
  function diff(cur, data) {
    var out = [];
    Object.keys(data).forEach(function (k) {
      if (k === 'labelNames') {
        var have = (cur.labelNames || []).map(fold), add = data.labelNames.filter(function (n) { return have.indexOf(fold(n)) < 0; });
        if (add.length) out.push({ k: 'labels', l: 'Nhãn', from: (cur.labelNames || []).join(', '), to: (cur.labelNames || []).concat(add).join(', ') });
        return;
      }
      var a = cur[k], b = data[k];
      if (k === 'signature') { if (!!a !== !!b) out.push({ k: k, l: 'Chữ ký số', from: a ? 'Có' : 'Không', to: b ? 'Có' : 'Không' }); return; }
      if (String(a == null ? '' : a) !== String(b == null ? '' : b)) out.push({ k: k, l: (FIELD[k] || { l: k === 'signatureNote' ? 'Ghi chú chữ ký số' : k }).l, from: show(k, a), to: show(k, b) });
    });
    return out;
  }
  function show(k, v) { if (FIELD[k] && FIELD[k].t === 'date') return dmy(v); if (k === 'status') return STATUS_LABEL[v] || v || ''; return v == null ? '' : String(v); }

  // ------------------------------------------------------------------ lọc · sắp xếp · xuất
  function filter(list, o) {
    o = o || {};
    var q = fold(o.q), dept = o.dept || '', label = o.label || '', status = o.status || '';
    return list.filter(function (e) {
      if (status && status !== 'all' && e.status !== status) return false;
      if (dept && e.dept !== dept) return false;
      if (label && (e.labels || []).map(String).indexOf(String(label)) < 0) return false;
      if (q) { var hay = fold([e.code, e.attCode, e.name, e.dept, e.position, e.rank, e.email, e.phone].join(' ')); if (hay.indexOf(q) < 0) return false; }
      return true;
    });
  }
  function counts(list) { var c = { all: list.length }; STATUSES.forEach(function (s) { c[s[0]] = 0; }); list.forEach(function (e) { c[e.status] = (c[e.status] || 0) + 1; }); return c; }
  function sort(list, k, dir) {
    var d = dir === 'desc' ? -1 : 1;
    var val = function (e) { var v = k === 'signature' ? (e.signature ? 1 : 0) : k === 'status' ? STATUSES.map(function (s) { return s[0]; }).indexOf(e.status) : e[k]; return v == null ? '' : v; };
    var nat = function (a, b) { return String(a).localeCompare(String(b), 'vi', { numeric: true, sensitivity: 'base' }); };
    return list.slice().sort(function (a, b) {
      var x = val(a), y = val(b);
      if (k === 'name') { var la = String(x).trim().split(' ').pop(), lb = String(y).trim().split(' ').pop(); var r0 = nat(la, lb); if (r0) return r0 * d; }
      if (x === '' && y !== '') return 1; if (y === '' && x !== '') return -1; // ô trống luôn ở cuối
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * d || nat(a.name, b.name);
      return (nat(x, y) || nat(a.name, b.name)) * d;
    });
  }
  function cellText(e, k, labelsById) {
    if (k === 'signature') return e.signature ? 'Có' + (e.signatureNote ? ' – ' + e.signatureNote : '') : (e.signatureNote ? 'Không – ' + e.signatureNote : '');
    if (k === 'status') return STATUS_LABEL[e.status] || '';
    if (k === 'labels') return (e.labels || []).map(function (id) { var l = labelsById && labelsById[id]; return l ? l.name : ''; }).filter(Boolean).join(', ');
    if (FIELD[k] && FIELD[k].t === 'date') return dmy(e[k]);
    return e[k] == null ? '' : String(e[k]);
  }
  /** Bảng xuất (dòng tiêu đề + dữ liệu) – cột theo keys (mặc định đủ cột mẫu nhập → xuất xong nhập lại được) */
  function exportMatrix(list, keys, labelsById) {
    keys = (keys && keys.length ? keys : TEMPLATE_KEYS).filter(function (k) { return FIELD[k]; });
    var out = [['TT'].concat(keys.map(function (k) { return FIELD[k].l; }))];
    list.forEach(function (e, i) { out.push([i + 1].concat(keys.map(function (k) { return cellText(e, k, labelsById); }))); });
    return out;
  }
  function templateMatrix() {
    return [TEMPLATE_KEYS.map(function (k) { return FIELD[k].l; }),
      ['NV001', 'HN.001', 'Nguyễn Văn An', 'Kinh doanh', 'Chuyên viên kinh doanh', 'Nhân viên', '01/06/2024', 'Có', '15/08/1995', 'Nam', 'an.nguyen@goku.vn', '0901234567', 'Đang làm việc', '', 'Sales, Thử việc', 'Dòng ví dụ – xoá trước khi nhập'],
      ['NV002', 'HN.002', 'Trần Thị Bình', 'Hành chính nhân sự', 'Hành chính nhân sự', 'Trưởng phòng', '12/03/2021', 'Không', '02/11/1992', 'Nữ', '', '', 'Nghỉ thai sản', '', '', '']];
  }
  /** Giới hạn trường theo quyền: người xem không phải HCNS / BOD / Admin chỉ nhận danh bạ cơ bản */
  function project(e, full) {
    if (full) return e;
    var o = { id: e.id }; BASIC_KEYS.forEach(function (k) { o[k] = e[k]; }); if (e.self) o.self = true; return o;
  }
  var COLORS = ['#315be8', '#0e9f6e', '#e8590c', '#d6336c', '#7048e8', '#0c8599', '#f59f00', '#495057'];

  var API = {
    STATUSES: STATUSES, STATUS_LABEL: STATUS_LABEL, GENDERS: GENDERS, FIELDS: FIELDS, FIELD: FIELD, BASIC_KEYS: BASIC_KEYS, FULL_ROLES: FULL_ROLES,
    TEMPLATE_KEYS: TEMPLATE_KEYS, DEFAULT_COLS: DEFAULT_COLS, COLORS: COLORS,
    fold: fold, key: key, str: str, dmy: dmy, parseDate: parseDate, parseStatus: parseStatus, parseGender: parseGender, parseSig: parseSig, splitLabels: splitLabels,
    mapHeaders: mapHeaders, detectHeader: detectHeader, clean: clean, planImport: planImport, diff: diff,
    filter: filter, counts: counts, sort: sort, cellText: cellText, exportMatrix: exportMatrix, templateMatrix: templateMatrix, project: project
  };
  if (typeof module === 'object' && module && module.exports) module.exports = API; else root.GokuHR = API;
})(typeof window !== 'undefined' ? window : this);
