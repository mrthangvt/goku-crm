/* Goku CRM V5.2 · Nơi làm việc – MÁY CHỦ GIẢ LẬP cho bản xem thử offline (1 file HTML, không có máy chủ).
   Chỉ chạy khi G.mode !== 'server'. Trả lời các API /api/workplace/* ngay trong trình duyệt theo đúng quy tắc của
   server/workplace.js (người duyệt theo phòng ban, đi muộn / về sớm theo ca, Haversine, Việc cần làm, Lịch công ty),
   dữ liệu mẫu lưu trong localStorage (ngày công các ngày đã qua sinh tự động theo từng nhân sự, đơn mẫu quanh hôm nay).
   Vai trò đang xem = vai trò mô phỏng ở thanh trên cùng (state.v2Role). */
(function () {
  'use strict';
  var G = window.GOKU; if (G.mode === 'server') return;
  var KEY = 'goku-wp52-demo';
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var norm = function (v) { return String(v == null ? '' : v).trim().toLowerCase(); };
  var HM_RE = /^([01]\d|2[0-3]):[0-5]\d$/, DAY_RE = /^\d{4}-\d{2}-\d{2}$/, MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
  var hmMin = function (s) { return HM_RE.test(s || '') ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : null; };
  var minHm = function (m) { return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
  var dm = function (d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) : ''; };
  var dmy = function (d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; };
  var addDays = function (day, n) { var d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  var dow = function (day) { return new Date(day + 'T00:00:00Z').getUTCDay(); };
  var monthDays = function (month) { var y = +month.slice(0, 4), m = +month.slice(5, 7), n = new Date(Date.UTC(y, m, 0)).getUTCDate(); var out = []; for (var i = 1; i <= n; i++) out.push(month + '-' + pad(i)); return out; };
  var WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  function clock() { var t = Date.now(), v = new Date(t + 7 * 3600e3).toISOString(); return { ms: t, iso: new Date(t).toISOString(), day: v.slice(0, 10), hm: v.slice(11, 16) }; }
  function distanceM(lat1, lng1, lat2, lng2) { var R = 6371000, r = function (x) { return x * Math.PI / 180; }; var h = Math.pow(Math.sin(r(lat2 - lat1) / 2), 2) + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.pow(Math.sin(r(lng2 - lng1) / 2), 2); return 2 * R * Math.asin(Math.min(1, Math.sqrt(h))); }
  function hash(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; }

  var ROLES = { admin: 'Quản trị hệ thống', bod: 'Ban giám đốc', hr: 'Hành chính nhân sự', sales_director: 'Sales Director', sales_lead: 'Trưởng phòng Kinh doanh', sales: 'Nhân viên Sales', mkt_lead: 'Trưởng nhóm Marketing', mkt_staff: 'Nhân viên Marketing', account_lead: 'Trưởng phòng Account', account_staff: 'Nhân viên Account', production_lead: 'Trưởng phòng Sản xuất', production: 'Nhân viên Sản xuất', project_admin: 'Admin hồ sơ dự án', accountant: 'Kế toán' };
  var DEPT = { admin: 'admin', bod: 'bod', sales_director: 'sales', sales_lead: 'sales', sales: 'sales', mkt_lead: 'marketing', mkt_staff: 'marketing', account_lead: 'account', account_staff: 'account', production_lead: 'production', production: 'production', project_admin: 'docs', accountant: 'finance', hr: 'hr' };
  var DEPT_LABELS = { admin: 'Quản trị', bod: 'Ban giám đốc', sales: 'Kinh doanh', marketing: 'Marketing', account: 'Account', production: 'Sản xuất', docs: 'Hồ sơ dự án', finance: 'Kế toán', hr: 'Hành chính nhân sự' };
  var LEADS = { sales: ['sales_lead', 'sales_director'], marketing: ['mkt_lead'], account: ['account_lead'], production: ['production_lead'] };
  var STAFF = { sales: ['sales'], marketing: ['mkt_staff'], account: ['account_staff'], production: ['production'] };
  var MANAGERS = ['hr', 'bod', 'admin'], CONFIG_EDITORS = ['hr', 'admin'];
  var TYPES = { leave: 'Đơn xin nghỉ', overtime: 'Đơn tăng ca', adjust: 'Check-in / Check-out', trip: 'Đơn công tác', absence: 'Đơn vắng mặt', expense: 'Đề xuất chi' };
  var LEAVE_TYPES = { annual: { label: 'Nghỉ phép năm', paid: true }, unpaid: { label: 'Nghỉ không lương', paid: false }, sick: { label: 'Nghỉ ốm', paid: false }, marriage: { label: 'Nghỉ kết hôn', paid: true }, other: { label: 'Nghỉ khác', paid: false } };
  var STATUS = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối', need_info: 'Cần bổ sung lý do', recorded: 'Đã ghi nhận', waiting: 'Chờ tích hợp', cancelled: 'Đã huỷ' };
  var RESULT = { valid: 'Hợp lệ', trip: 'Theo điểm công tác', outside: 'Ngoài vùng', adjusted: 'Đã điều chỉnh', unconfigured: 'Chưa cấu hình văn phòng' };
  var OFFICE = { id: 'vp1', name: 'Văn phòng Bình Trưng', address: 'Số 12 đường số 3, phường Bình Trưng, TP.HCM', lat: 10.78727, lng: 106.75988, radius: 150 };

  // ---------- nhân sự mẫu (tên theo vai trò mô phỏng + vài nhân sự thêm)
  function v2name(r, d) { try { return (typeof V2ROLES !== 'undefined' && V2ROLES[r] && V2ROLES[r].name) || d; } catch (e) { return d; } }
  function people() {
    var list = [
      ['admin', v2name('admin', 'Trường Thắng'), 'Giám đốc vận hành'], ['bod', v2name('bod', 'Đỗ Minh Quân'), 'Ban giám đốc'], ['hr', v2name('hr', 'Lê Thu Hà'), 'Hành chính nhân sự'],
      ['sales_director', v2name('sales_director', 'Vũ Trường'), 'Sales Director'], ['sales', v2name('sales', 'Phạm Tiến Sỹ'), 'Sales'], ['sales', 'Phạm Việt Long', 'Sales'],
      ['mkt_lead', v2name('mkt_lead', 'Nguyễn Mai'), 'Trưởng nhóm Marketing'], ['mkt_staff', v2name('mkt_staff', 'Lê Hà'), 'Content'], ['mkt_staff', 'Trần Hoàng Vân', 'Performance'],
      ['account_lead', v2name('account_lead', 'Nguyễn Linh'), 'Trưởng phòng Account'], ['account_staff', 'Vũ Thanh Kim Ngân', 'Account / PM'], ['account_staff', 'Nguyễn Thị Thu Phương', 'Account'], ['account_staff', v2name('account_staff', 'Lê Phương'), 'Account'],
      ['production_lead', v2name('production_lead', 'Trần Dũng'), 'Lead sản xuất'], ['production', 'Nguyễn Minh Tú', '3D Artist'], ['production', 'Lê Hữu Đức', 'Kỹ thuật'], ['production', v2name('production', 'Lê Minh'), 'Quay dựng'],
      ['accountant', v2name('accountant', 'Kế toán Goku'), 'Kế toán'], ['project_admin', v2name('project_admin', 'Nhân viên Hồ sơ'), 'Hồ sơ dự án'],
      ['sales_lead', v2name('sales_lead', 'Trưởng phòng Kinh doanh'), 'Trưởng phòng Kinh doanh']
    ];
    var seen = {}, out = [];
    list.forEach(function (x, i) { if (seen[norm(x[1])]) return; seen[norm(x[1])] = 1; var hr = (D.hr || {})[i + 1] || {}; out.push({ id: i + 1, name: x[1], role: x[0], title: x[2], team: '', avatar: '', active: true, hr_code: hr.code || (['QT', 'BGD', 'HC', 'SAL', 'SAL', 'SAL', 'MKT', 'MKT', 'MKT', 'ACC', 'ACC', 'ACC', 'ACC', 'SX', 'SX', 'SX', 'SX', 'KT', 'HS', 'SAL'][i] + '-' + pad(i + 3) + '0'), hr_hire_date: hr.hireDate || ('20' + (19 + (i % 6)) + '-' + pad(1 + (i * 5) % 12) + '-01'), hr_shift: hr.shift || '', hr_shift_start: hr.shiftStart || '', hr_shift_end: hr.shiftEnd || '', hr_dept: hr.dept || (x[0] === 'account_staff' && i === 10 ? 'Dự án' : ''), hr_exempt: (hr.exempt === undefined ? x[0] === 'bod' : hr.exempt === true || hr.exempt === '1') ? '1' : '', hr_exempt_note: hr.exemptNote !== undefined ? hr.exemptNote : (x[0] === 'bod' ? 'Ban giám đốc – không chấm công' : ''), hr_exempt_from: hr.exemptFrom !== undefined ? hr.exemptFrom : (x[0] === 'bod' ? '2025-01-01' : '') }); });
    return out;
  }
  function me() { var r = (typeof state !== 'undefined' && state.v2Role) || 'admin', ps = people(); return ps.filter(function (p) { return p.role === r; })[0] || ps.filter(function (p) { return p.role === 'sales'; })[0] || ps[0]; } // vai trò lạ → coi như nhân viên (không mở quyền quản lý)
  var deptOf = function (u) { return (u && u.hr_dept) || DEPT_LABELS[DEPT[u && u.role]] || ROLES[u && u.role] || ''; };
  var isManager = function (u) { return MANAGERS.indexOf(u && u.role) >= 0; };
  function isLeadOf(lead, staff) { if (!lead || !staff || lead.id === staff.id) return false; var d = DEPT[staff.role]; if (!(STAFF[d] || []).includes(staff.role) || !(LEADS[d] || []).includes(lead.role)) return false; return true; }
  function primaryApprovers(staff) {
    var users = people().filter(function (u) { return u.id !== staff.id; });
    var out = users.filter(function (u) { return isLeadOf(u, staff); });
    if (out.some(function (u) { return u.role !== 'sales_director'; })) out = out.filter(function (u) { return u.role !== 'sales_director'; });
    ['hr', 'bod', 'admin'].forEach(function (r) { if (!out.length) out = users.filter(function (u) { return u.role === r; }); });
    return out;
  }
  var canView = function (u, r, o) { return r.user_id === u.id || isManager(u) || isLeadOf(u, o) || (r.type === 'expense' && u.role === 'accountant'); };
  var canDecide = function (u, r, o) { return r.status === 'pending' && r.type !== 'expense' && r.user_id !== u.id && (isManager(u) || isLeadOf(u, o)); };

  // ---------- kho dữ liệu mẫu
  var D = {};
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) {} }
  function load() {
    try { D = JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { D = {}; }
    var t = clock().day;
    if (D.v !== 1 || !D.seedDay || Math.abs((Date.parse(t) - Date.parse(D.seedDay)) / 864e5) > 20) seed(t);
    if (!Array.isArray(D.holidays)) { D.holidays = seedHolidays(t); persist(); syncHolidays(); }
  }
  // V5.4: ngày nghỉ lễ mẫu (dương lịch cố định + Tết / Giỗ Tổ đã tính sẵn theo âm lịch)
  function seedHolidays(t) {
    var TET = { 2025: '2025-01-29', 2026: '2026-02-17', 2027: '2027-02-06', 2028: '2028-01-26' }, GIO = { 2025: '2025-04-07', 2026: '2026-04-26', 2027: '2027-04-16', 2028: '2028-04-04' };
    var out = [], id = 1, y = +t.slice(0, 4);
    var add = function (name, a, b, note) { out.push({ id: id++, name: name, start: a, end: b || a, paid: true, note: note || '', createdBy: 'HCNS', updatedAt: '' }); };
    [y, y + 1].forEach(function (yy) {
      add('Tết Dương lịch', yy + '-01-01');
      if (TET[yy]) add('Tết Nguyên đán ' + yy, addDays(TET[yy], -1), addDays(TET[yy], 3), '30 Tết – mùng 4');
      if (GIO[yy]) add('Giỗ Tổ Hùng Vương (10/3 âm lịch)', GIO[yy]);
      add('Ngày Chiến thắng 30/4', yy + '-04-30'); add('Quốc tế Lao động 1/5', yy + '-05-01');
      add('Quốc khánh 2/9', yy + '-09-01', yy + '-09-02', '2/9 + 1 ngày liền kề');
    });
    return out;
  }
  function holidaysIn(from, to) { return (D.holidays || []).filter(function (h) { return h.start <= to && h.end >= from; }).sort(function (a, b) { return a.start.localeCompare(b.start); }); }
  function holidayOn(day) { return (D.holidays || []).filter(function (h) { return day >= h.start && day <= h.end; })[0] || null; }
  function syncHolidays() {
    if (typeof state === 'undefined') return;
    state.v23Calendar = (Array.isArray(state.v23Calendar) ? state.v23Calendar : []).filter(function (e) { return !/^wp_hol_/.test(String(e.id)) || (D.holidays || []).some(function (h) { return 'wp_hol_' + h.id === String(e.id); }); });
    (D.holidays || []).forEach(function (h) {
      var ev = { id: 'wp_hol_' + h.id, source: 'workplace', kind: 'holiday', holidayId: h.id, title: 'Nghỉ lễ: ' + h.name, person: 'Toàn công ty', category: 'notice', start: h.start, end: h.end, time: '', room: '', detail: (h.paid ? 'Nghỉ lễ có hưởng lương – tự tính đủ công cho toàn công ty' : 'Ngày nghỉ chung (không hưởng lương)') + (h.note ? ' · ' + h.note : '') + ' · Nơi làm việc' };
      var i = state.v23Calendar.findIndex(function (e) { return String(e.id) === ev.id; }); if (i >= 0) state.v23Calendar[i] = ev; else state.v23Calendar.push(ev);
    });
    try { if (typeof save === 'function') save(); } catch (e) {}
  }
  function seed(t) {
    D = { v: 1, seedDay: t, nextId: 1, att: {}, reqs: [], hr: {}, holidays: seedHolidays(t), prefs: {}, config: { offices: [OFFICE], allowTrip: true, requireAdjustApproval: true, exportFormat: 'xlsx', shiftName: 'Hành chính', shiftStart: '08:00', shiftEnd: '17:30', graceMin: 0, workDays: [1, 2, 3, 4, 5], annualLeave: 12, remindEnabled: true, remindIn: '07:50', remindOut: '17:35', note: 'HCNS thấy đầy đủ bảng công; trưởng phòng duyệt đơn của nhân viên phòng mình; nhân viên chỉ xem ngày công của chính mình.', updatedBy: 'HCNS', updatedAt: '' } };
    var ps = people(), by = function (n) { return ps.filter(function (p) { return p.name === n; })[0] || ps[0]; };
    var wd = function (n) { var d = t, k = 0; while (k < Math.abs(n)) { d = addDays(d, n > 0 ? 1 : -1); if ([1, 2, 3, 4, 5].includes(dow(d))) k++; } return d; };
    var add = function (name, o, status, decider) {
      var u = by(name), r = Object.assign({ id: D.nextId++, user_id: u.id, subtype: '', start_date: '', end_date: '', half: '', start_time: '', end_time: '', days: 0, hours: 0, amount: 0, project: '', place: '', lat: null, lng: null, title: '', reason: '', status: status, decided_name: '', decided_at: '', decision_note: '', created_at: addDays(o.start_date || t, -3) + ' 09:12:00', history: [] }, o);
      if (!r.end_date) r.end_date = r.start_date;
      r.approver_ids = ['pending', 'need_info'].includes(status) || decider ? primaryApprovers(u).map(function (x) { return x.id; }) : [];
      if (decider) { r.decided_name = decider; r.decided_at = r.created_at; }
      r.history = [{ at: r.created_at, by: u.name, text: 'Tạo đơn' }].concat(decider ? [{ at: r.created_at, by: decider, text: status === 'rejected' ? 'Từ chối' : status === 'need_info' ? 'Yêu cầu bổ sung' : 'Duyệt' }] : []);
      D.reqs.push(r); return r;
    };
    var hr = by(v2name('hr', 'Lê Thu Hà')).name;
    add('Nguyễn Thị Thu Phương', { type: 'leave', subtype: 'annual', start_date: wd(2), days: 1, reason: 'Việc gia đình' }, 'approved', hr);
    add('Vũ Thanh Kim Ngân', { type: 'trip', start_date: wd(2), end_date: wd(4), days: 3, place: 'Khảo sát Huế', reason: 'Khảo sát dự án nghỉ dưỡng' }, 'approved', v2name('account_lead', 'Nguyễn Linh'));
    add('Nguyễn Minh Tú', { type: 'absence', start_date: t, half: 'am', days: 0.5, reason: 'Đưa con đi khám' }, 'approved', v2name('production_lead', 'Trần Dũng'));
    add('Vũ Thanh Kim Ngân', { type: 'overtime', start_date: wd(1), start_time: '18:00', end_time: '21:00', hours: 3, project: 'Dự án Tour 360 Genesis', reason: 'Kịp bàn giao tour cho khách' }, 'pending');
    add('Nguyễn Minh Tú', { type: 'adjust', start_date: wd(-2), start_time: '07:58', end_time: '17:40', reason: 'Quên check-in do mất GPS' }, 'recorded', hr);
    add('Trần Hoàng Vân', { type: 'absence', start_date: wd(1), days: 1, reason: 'Việc riêng' }, 'need_info', v2name('mkt_lead', 'Nguyễn Mai')).decision_note = 'Bổ sung lý do cụ thể giúp chị';
    add('Lê Hữu Đức', { type: 'expense', start_date: wd(-1), amount: 1250000, title: 'Mua thẻ nhớ & pin máy quay', reason: 'Phục vụ quay dự án' }, 'waiting');
    add('Phạm Việt Long', { type: 'leave', subtype: 'unpaid', start_date: wd(5), end_date: wd(6), days: 2, reason: 'Về quê' }, 'pending');
    add(v2name('sales', 'Phạm Tiến Sỹ'), { type: 'leave', subtype: 'annual', start_date: wd(3), days: 1, reason: 'Khám sức khoẻ định kỳ' }, 'pending');
    add(v2name('account_staff', 'Lê Phương'), { type: 'leave', subtype: 'marriage', start_date: wd(8), end_date: wd(10), days: 3, reason: 'Đám cưới' }, 'pending');
    add(v2name('mkt_staff', 'Lê Hà'), { type: 'leave', subtype: 'sick', start_date: wd(-6), days: 1, reason: 'Sốt' }, 'approved', v2name('mkt_lead', 'Nguyễn Mai'));
    add('Lê Hữu Đức', { type: 'overtime', start_date: wd(-3), start_time: '18:30', end_time: '22:00', hours: 3.5, project: 'Render 3D KCN', reason: 'Render gấp' }, 'approved', v2name('production_lead', 'Trần Dũng'));
    add(v2name('production', 'Lê Minh'), { type: 'overtime', start_date: wd(-1), start_time: '18:00', end_time: '20:30', hours: 2.5, project: 'Phim tiến độ Bách Lộc', reason: 'Dựng bản nháp' }, 'approved', v2name('production_lead', 'Trần Dũng'));
    add(v2name('admin', 'Trường Thắng'), { type: 'leave', subtype: 'annual', start_date: wd(-12), days: 1, reason: 'Nghỉ phép' }, 'approved', v2name('bod', 'Đỗ Minh Quân'));
    add('Phạm Việt Long', { type: 'overtime', start_date: wd(-4), start_time: '18:00', end_time: '20:00', hours: 2, project: '', reason: 'Gặp khách tối' }, 'rejected', v2name('sales_director', 'Vũ Trường'));
    // đơn nghỉ đã duyệt các tháng trước (thống kê phân loại đơn nghỉ trong năm)
    var subs = ['annual', 'annual', 'sick', 'unpaid', 'annual', 'other', 'marriage', 'annual', 'sick', 'annual', 'unpaid', 'other'];
    ps.forEach(function (p, i) { if (i % 2) return; var m = 1 + (i * 7) % Math.max(1, +t.slice(5, 7) - 1); var d = t.slice(0, 4) + '-' + pad(m) + '-' + pad(8 + i % 14); while (![1, 2, 3, 4, 5].includes(dow(d))) d = addDays(d, 1); if (d >= addDays(t, -14)) return; add(p.name, { type: 'leave', subtype: subs[i % subs.length], start_date: d, days: 1, reason: 'Nghỉ' }, 'approved', hr); });
    persist(); syncAll(); syncHolidays();
  }
  // ngày công mẫu của những ngày đã qua: sinh theo từng người + ngày (cố định, không lưu); thao tác thật lưu trong D.att
  function genAtt(u, day, cfg) {
    var t = clock(), w = cfg.workDays.includes(dow(day));
    if (!w || day > t.day || (u.hr_hire_date && day < u.hr_hire_date)) return null;
    if (day === t.day && u.id === me().id) return null;
    var x = hash(u.name + day), y = hash(day + u.id);
    if (x < 0.035) return null; // không chấm công
    var inM = 7 * 60 + 30 + Math.floor(y * 28); if (x > 0.95) inM = 8 * 60 + 3 + Math.floor(y * 24);
    var outM = 17 * 60 + 32 + Math.floor(hash(u.id + day) * 60); if (x > 0.035 && x < 0.06) outM = 17 * 60 + Math.floor(y * 25);
    if (day === t.day) { if (hmMin(t.hm) < inM) return null; if (hmMin(t.hm) < outM) outM = null; }
    var sh = shiftOf(u, cfg), outside = x > 0.06 && x < 0.075;
    return { id: 'g' + u.id + day, user_id: u.id, day: day, check_in: minHm(inM), check_out: outM ? minHm(outM) : '', in_status: outside ? 'outside' : 'valid', out_status: outM ? 'valid' : '', in_dist: outside ? 1840 : Math.round(15 + y * 90), out_dist: null, place: outside ? 'Cách Văn phòng Bình Trưng 1,8 km' : (cfg.offices[0] || OFFICE).name, method: 'GPS', task: '', note: '', late_min: Math.max(0, inM - hmMin(sh.start) - (cfg.graceMin || 0)), early_min: outM ? Math.max(0, hmMin(sh.end) - outM) : 0 };
  }
  function attOf(u, day, cfg) { var k = u.id + '|' + day; return D.att[k] !== undefined ? D.att[k] : genAtt(u, day, cfg); }
  function shiftOf(u, cfg) { var s = HM_RE.test(u.hr_shift_start || '') ? u.hr_shift_start : cfg.shiftStart, e = HM_RE.test(u.hr_shift_end || '') ? u.hr_shift_end : cfg.shiftEnd; return { name: u.hr_shift || cfg.shiftName, start: s, end: hmMin(e) > hmMin(s) ? e : cfg.shiftEnd }; }
  function personOut(u, cfg, full) {
    var sh = shiftOf(u, cfg), o = { id: u.id, name: u.name, role: u.role, roleTitle: ROLES[u.role] || u.role, title: u.title || '', team: '', avatar: '', dept: DEPT[u.role] || '', deptLabel: deptOf(u), active: true };
    if (full) Object.assign(o, { code: u.hr_code, hireDate: u.hr_hire_date, shift: sh.name, shiftStart: sh.start, shiftEnd: sh.end, hrDept: u.hr_dept || '', shiftOwnStart: u.hr_shift_start || '', shiftOwnEnd: u.hr_shift_end || '', exempt: u.hr_exempt === '1', exemptNote: u.hr_exempt_note || '', exemptFrom: u.hr_exempt_from || '' });
    return o;
  }
  function attStatus(a) { var st = [a.in_status, a.out_status].filter(Boolean); if (st.includes('adjusted')) return 'adjusted'; if (st.includes('outside') && !st.includes('trip')) return 'outside'; if (st.includes('trip')) return 'trip'; if (st.includes('unconfigured')) return 'unconfigured'; return 'valid'; }
  function attOut(a) {
    if (!a) return null;
    var st = attStatus(a), result = RESULT[st];
    if (st !== 'outside') { if (a.late_min > 0) result = 'Đi muộn ' + a.late_min + ' phút'; else if (a.early_min > 0) result = 'Về sớm ' + a.early_min + ' phút'; }
    return { id: a.id, userId: a.user_id, day: a.day, checkIn: a.check_in || '', checkOut: a.check_out || '', place: a.place || '', method: a.method || 'GPS', task: a.task || '', note: a.note || '', lateMin: a.late_min || 0, earlyMin: a.early_min || 0, inDist: a.in_dist == null ? null : Math.round(a.in_dist), outDist: a.out_dist == null ? null : Math.round(a.out_dist), inStatus: a.in_status || '', outStatus: a.out_status || '', status: st, result: result, requestId: a.request_id || null };
  }
  var live = function (r) { return ['approved', 'recorded'].includes(r.status); };
  var covers = function (r, day) { return r.start_date <= day && (r.end_date || r.start_date) >= day; };
  var exemptOn = function (u, day) { return u.hr_exempt === '1' && (!u.hr_exempt_from || day >= u.hr_exempt_from); };
  var hiredBy = function (u, day) { return !DAY_RE.test(u.hr_hire_date || '') || day >= u.hr_hire_date; };
  function workCredit(att, sh) { if (!att || att.status === 'outside') return 0; var len = hmMin(sh.end) - hmMin(sh.start), miss = (att.lateMin || 0) + (att.earlyMin || 0); if (!miss || !(len > 0)) return 1; return Math.max(0, Math.round((len - miss) / len * 10000) / 10000); }
  function dayMap(u, month, today, cfg) {
    var reqs = D.reqs.filter(function (r) { return r.user_id === u.id && live(r) && ['leave', 'trip', 'absence', 'overtime'].includes(r.type); }), sh = shiftOf(u, cfg);
    return monthDays(month).map(function (day) {
      var a = attOf(u, day, cfg), work = cfg.workDays.includes(dow(day)), hol = holidayOn(day);
      var hit = function (t) { return reqs.filter(function (r) { return r.type === t && covers(r, day); })[0]; };
      var leave = work && !hol ? hit('leave') : null, trip = hit('trip'), absence = work && !hol ? hit('absence') : null;
      var ot = reqs.filter(function (r) { return r.type === 'overtime' && r.start_date === day; });
      var ex = exemptOn(u, day) && work && day <= today;
      var half = (leave || absence) && (leave || absence).half ? 0.5 : 0, att = attOut(a), counted = ex ? 1 : att && att.status !== 'outside' ? 1 : 0, kind, credit = 0, label = '';
      if (!hiredBy(u, day)) { kind = 'prehire'; label = 'Chưa vào làm'; }
      else if (hol) { kind = 'holiday'; label = (hol.paid ? 'Nghỉ lễ' : 'Nghỉ (không lương)') + ' · ' + hol.name; credit = work && hol.paid ? 1 : 0; }
      else if (leave) { var paid = LEAVE_TYPES[leave.subtype] && LEAVE_TYPES[leave.subtype].paid; kind = paid ? 'leave' : 'unpaid'; label = (LEAVE_TYPES[leave.subtype] || {}).label || 'Nghỉ'; credit = half ? (paid ? 0.5 : 0) + (counted ? 0.5 : 0) : (paid ? 1 : 0); }
      else if (absence) { kind = 'absence'; label = 'Vắng mặt'; credit = half && counted ? 0.5 : 0; }
      else if (trip && (work || att)) { kind = 'trip'; label = 'Công tác' + (trip.place ? ' · ' + trip.place : ''); credit = 1; }
      else if (ex) { kind = 'exempt'; label = 'Miễn chấm công – đủ công'; credit = 1; }
      else if (att) { kind = att.status === 'outside' ? 'outside' : 'work'; label = att.result; credit = workCredit(att, sh); }
      else if (!work) { kind = 'off'; label = 'Ngày nghỉ'; }
      else if (day > today) kind = 'future';
      else if (day === today) { kind = 'today'; label = 'Chưa chấm công'; }
      else { kind = 'missing'; label = 'Vắng mặt (không chấm công)'; }
      return { day: day, dow: dow(day), work: work, kind: kind, label: label, credit: credit, att: att, part: (leave || absence) ? (half ? 0.5 : 1) : 0, otHours: ot.reduce(function (s, r) { return s + (r.hours || 0); }, 0), requestIds: [leave, trip, absence].concat(ot).filter(Boolean).map(function (r) { return r.id; }), holiday: hol ? { id: hol.id, name: hol.name, paid: !!hol.paid } : null };
    });
  }
  function summarize(map) {
    var s = { credit: 0, workDays: 0, otHours: 0, lateEarly: 0, lateMin: 0, leaveDays: 0, paidLeave: 0, unpaidLeave: 0, absence: 0, missing: 0, outside: 0, trip: 0, holiday: 0, exempt: 0 };
    map.forEach(function (d) {
      s.credit += d.credit; s.otHours += d.otHours;
      if (d.att && d.kind !== 'exempt' && d.kind !== 'holiday') { if (d.att.lateMin > 0) { s.lateEarly++; s.lateMin += d.att.lateMin; } if (d.att.earlyMin > 0) { s.lateEarly++; s.lateMin += d.att.earlyMin; } }
      var w = d.part || 1;
      if (d.kind === 'holiday' && d.credit) s.holiday++;
      if (d.kind === 'exempt') s.exempt++;
      if (d.kind === 'work') s.workDays++;
      if (d.kind === 'leave') { s.paidLeave += w; s.leaveDays += w; }
      if (d.kind === 'unpaid') { s.unpaidLeave += w; s.leaveDays += w; }
      if (d.kind === 'absence') { s.absence += w; s.leaveDays += w; }
      if (d.kind === 'missing') s.missing++;
      if (d.kind === 'outside') s.outside++;
      if (d.kind === 'trip') s.trip++;
    });
    s.credit = Math.round(s.credit * 100) / 100; s.otHours = Math.round(s.otHours * 10) / 10;
    return s;
  }
  // V5.4: ký hiệu ô bảng chấm công – giống server/workplace.js (cellOf, MARK_LEGEND)
  var MARK_LEGEND = [['1', 'Đủ công'], ['0.8746', 'Công lẻ do đi muộn / về sớm (chữ đỏ)'], ['x', 'Chưa có dữ liệu / không chấm công'], ['N', 'Ngày nghỉ cuối tuần'], ['L', 'Nghỉ lễ (có lương = đủ công)'], ['P', 'Nghỉ phép có lương'], ['KL', 'Nghỉ không lương / nghỉ ốm'], ['V', 'Vắng mặt (có đơn)'], ['CT', 'Công tác'], ['NV', 'Chấm công ngoài vùng (chưa tính công)'], ['MC', 'Miễn chấm công – luôn đủ công'], ['/2', 'Nửa ngày (vd P/2)'], ['–', 'Chưa vào làm']];
  function cellOf(d) {
    var h = d.part === 0.5 ? '/2' : '';
    switch (d.kind) {
      case 'work': return { m: String(d.credit), v: d.credit, red: d.credit < 1 };
      case 'exempt': return { m: 'MC', v: 1, ex: true };
      case 'holiday': return { m: 'L', v: d.credit || null };
      case 'leave': return { m: 'P' + h, v: d.credit };
      case 'unpaid': return { m: 'KL' + h, v: d.credit, red: !h };
      case 'absence': return { m: 'V' + h, v: d.credit, red: !h };
      case 'trip': return { m: 'CT', v: d.credit };
      case 'outside': return { m: 'NV', v: 0, red: true };
      case 'off': return { m: 'N', v: null };
      case 'missing': case 'today': return { m: 'x', v: 0 };
      case 'prehire': return { m: '–', v: null };
      default: return { m: '', v: null };
    }
  }
  function timesheet(u, month, scope) {
    var cfg = getConfig(), today = clock().day, days = monthDays(month), hols = holidaysIn(days[0], days[days.length - 1]);
    var ps = scope === 'all' ? people() : [u];
    ps.sort(function (a, b) { return deptOf(a).localeCompare(deptOf(b), 'vi') || a.name.localeCompare(b.name, 'vi'); });
    return {
      month: month, today: today, scope: scope, depts: ps.map(deptOf).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).sort(function (a, b) { return a.localeCompare(b, 'vi'); }),
      days: days.map(function (d) { var h = holidayOn(d); return { day: d, dow: dow(d), wd: WD[dow(d)], work: cfg.workDays.includes(dow(d)), holiday: h ? h.name : '' }; }),
      holidays: hols, legend: MARK_LEGEND, shift: { start: cfg.shiftStart, end: cfg.shiftEnd },
      rows: ps.map(function (p, i) {
        var map = dayMap(p, month, today, cfg), s = summarize(map);
        return { tt: i + 1, id: p.id, code: p.hr_code || '', name: p.name, dept: deptOf(p), title: p.title || ROLES[p.role] || '', exempt: p.hr_exempt === '1', exemptFrom: p.hr_exempt_from || '', exemptNote: p.hr_exempt_note || '',
          cells: map.map(function (d) { var c = cellOf(d), o = { m: c.m, k: d.kind }; if (c.red) o.r = 1; if (c.ex) o.x = 1; if (d.label) o.l = d.label; if (d.att) { o.i = d.att.checkIn || ''; o.o = d.att.checkOut || ''; if (d.att.lateMin) o.lm = d.att.lateMin; if (d.att.earlyMin) o.em = d.att.earlyMin; if (d.att.place) o.p = d.att.place; } if (d.otHours) o.ot = d.otHours; if (d.credit) o.c = d.credit; return o; }),
          sum: { credit: s.credit, holiday: s.holiday, paidLeave: s.paidLeave, unpaid: Math.round((s.unpaidLeave + s.absence) * 10) / 10, missing: s.missing, lateEarly: s.lateEarly, lateMin: s.lateMin, otHours: s.otHours, exempt: s.exempt } };
      })
    };
  }
  function prefsOf(id) { D.prefs = D.prefs || {}; return D.prefs[id] || { remind: 1, remind_in: '', remind_out: '' }; }
  function remindInfo(id, cfg) { var p = prefsOf(id); return { enabled: !!cfg.remindEnabled, companyIn: cfg.remindIn, companyOut: cfg.remindOut, workDays: cfg.workDays, on: !!p.remind, ownIn: p.remind_in || '', ownOut: p.remind_out || '', in: p.remind_in || cfg.remindIn, out: p.remind_out || cfg.remindOut }; }
  function todayStateOf(d, u, cfg) {
    var sh = shiftOf(u, cfg), base = { shift: sh.name, shiftStart: sh.start, shiftEnd: sh.end, work: !!(d && d.work), exempt: exemptOn(u, (d && d.day) || '') };
    if (!d) return Object.assign(base, { kind: 'work', label: '' });
    if (d.kind === 'holiday') return Object.assign(base, { kind: 'holiday', label: d.label, holiday: d.holiday });
    if (['leave', 'unpaid', 'absence'].includes(d.kind) && d.part === 1) return Object.assign(base, { kind: 'leave', label: d.label });
    if (d.kind === 'exempt') return Object.assign(base, { kind: 'exempt', label: 'Anh/chị được miễn chấm công – hệ thống tự tính đủ công' });
    if (d.kind === 'off') return Object.assign(base, { kind: 'off', label: 'Hôm nay là ngày nghỉ theo lịch làm việc' });
    if (d.kind === 'prehire') return Object.assign(base, { kind: 'off', label: 'Chưa đến ngày vào làm' });
    return Object.assign(base, { kind: 'work', label: d.part === 0.5 ? d.label + ' nửa ngày' : '', trip: d.kind === 'trip' });
  }
  function getConfig() { return Object.assign({ remindEnabled: true, remindIn: '07:50', remindOut: '17:35' }, D.config); }
  function byId(id) { return people().filter(function (p) { return p.id === Number(id); })[0]; }
  function reqOut(r, u) {
    var o = byId(r.user_id), names = (r.approver_ids || []).map(function (id) { var x = byId(id); return x && x.name; }).filter(Boolean), mine = r.user_id === u.id, month = (r.start_date || '').slice(0, 7);
    var link = ['leave', 'trip', 'absence'].includes(r.type) ? 'Lịch công ty' : r.type === 'overtime' ? (r.project || 'Bảng công tháng ' + Number(month.slice(5, 7))) : r.type === 'adjust' ? 'Bảng công tháng ' + Number(month.slice(5, 7)) : 'Kế toán (sau)';
    return { id: r.id, type: r.type, typeLabel: TYPES[r.type], subtype: r.subtype || '', subtypeLabel: r.type === 'leave' ? (LEAVE_TYPES[r.subtype] || {}).label : r.type === 'absence' ? 'Vắng mặt' : '', userId: r.user_id, userName: o ? o.name : '', avatar: '', dept: deptOf(o),
      start: r.start_date || '', end: r.end_date || r.start_date || '', half: r.half || '', startTime: r.start_time || '', endTime: r.end_time || '', days: r.days || 0, hours: r.hours || 0, amount: r.amount || 0, project: r.project || '', place: r.place || '', lat: r.lat, lng: r.lng, title: r.title || '', reason: r.reason || '',
      status: r.status, statusLabel: STATUS[r.status], approvers: names, approverLabel: r.decided_name || (r.type === 'expense' ? 'Kế toán' : names.join(', ') || 'HCNS'), decidedName: r.decided_name || '', decidedAt: r.decided_at || '', decisionNote: r.decision_note || '', history: r.history || [], createdAt: r.created_at, updatedAt: r.updated_at || '', link: link,
      mine: mine, canDecide: canDecide(u, r, o), canEdit: mine && ['pending', 'need_info'].includes(r.status),
      canCancel: (mine && (['pending', 'need_info', 'waiting'].includes(r.status) || (live(r) && r.type !== 'adjust' && (r.start_date || '') >= clock().day))) || (isManager(u) && ['approved', 'waiting'].includes(r.status) && !mine) };
  }
  function listRequests(u, q) {
    q = q || {};
    return D.reqs.slice().sort(function (a, b) { return b.id - a.id; }).filter(function (r) {
      var o = byId(r.user_id); if (!canView(u, r, o)) return false;
      if (q.forMe && !canDecide(u, r, o)) return false; if (q.mine && r.user_id !== u.id) return false; if (q.status && r.status !== q.status) return false; return true;
    }).map(function (r) { return reqOut(r, u); });
  }
  // ---------- đồng bộ Việc cần làm + Lịch công ty (giống máy chủ, trên dữ liệu trình duyệt)
  function syncAll() { D.reqs.forEach(function (r) { syncTask(r, true); syncCal(r, true); }); try { if (typeof save === 'function') save(); } catch (e) {} }
  function syncTask(r, quiet) {
    if (typeof state === 'undefined') return;
    state.tasks = Array.isArray(state.tasks) ? state.tasks : [];
    var id = 'wp_req_' + r.id, i = state.tasks.findIndex(function (t) { return String(t.id) === id; }), t = i >= 0 ? state.tasks[i] : null, o = byId(r.user_id);
    var names = (r.approver_ids || []).map(function (x) { var p = byId(x); return p && p.name; }).filter(Boolean);
    if (r.status === 'pending' && names.length) {
      var range = r.end_date && r.end_date !== r.start_date ? dm(r.start_date) + '–' + dm(r.end_date) : dm(r.start_date);
      var text = 'Duyệt ' + TYPES[r.type].replace(/^Đơn /, 'đơn ').replace(/^Check-in/, 'đơn Check-in') + ' – ' + (o ? o.name : '') + (range ? ' (' + range + ')' : '');
      var next = Object.assign(t || { id: id, autoKey: 'workplace-req-' + r.id, source: 'workplace', listId: 'general', priority: 'Cao', start: '', refType: 'workplace', refId: String(r.id), link: '#workplace/req/' + r.id, subtasks: [], comments: [], createdAt: new Date().toISOString(), createdBy: 'Nơi làm việc', due: addDays(clock().day, 1) + 'T17:00' }, { text: text, owners: names, sales: names[0], ownerRole: '', done: false, completedAt: '', completedBy: '' });
      if (i >= 0) state.tasks[i] = next; else state.tasks.unshift(next);
    } else if (t && !t.done) { t.done = true; t.completedAt = new Date().toISOString(); t.completedBy = r.decided_name || 'Nơi làm việc'; }
    if (!quiet) try { save(); } catch (e) {}
  }
  function syncCal(r, quiet) {
    if (typeof state === 'undefined' || !['leave', 'trip', 'absence'].includes(r.type)) return;
    state.v23Calendar = Array.isArray(state.v23Calendar) ? state.v23Calendar : [];
    var id = 'wp_' + r.id, i = state.v23Calendar.findIndex(function (e) { return String(e.id) === id; }), o = byId(r.user_id);
    if (r.status !== 'approved' || !o) { if (i >= 0) state.v23Calendar.splice(i, 1); }
    else {
      var half = r.half === 'am' ? ' (buổi sáng)' : r.half === 'pm' ? ' (buổi chiều)' : '';
      var ev = { id: id, source: 'workplace', requestId: r.id, title: r.type === 'leave' ? ((LEAVE_TYPES[r.subtype] || {}).label || 'Nghỉ phép') + half + ' – ' + o.name : r.type === 'trip' ? 'Công tác ' + (r.place || '') + ' – ' + o.name : 'Vắng mặt' + half + ' – ' + o.name, person: o.name, category: r.type === 'trip' ? 'work' : 'leave', start: r.start_date, end: r.end_date || r.start_date, time: '', room: r.type === 'trip' ? r.place : '', detail: TYPES[r.type] + ' đã duyệt' + (r.decided_name ? ' bởi ' + r.decided_name : '') + ' · Nơi làm việc' };
      if (i >= 0) state.v23Calendar[i] = ev; else state.v23Calendar.push(ev);
    }
    if (!quiet) try { save(); } catch (e) {}
  }
  function after(r) { persist(); syncTask(r); syncCal(r); }
  // ---------- API giả lập
  var fail = function (m, s) { return { ok: false, status: s || 400, data: { ok: false, error: m } }; };
  var ok = function (d) { return { ok: true, status: 200, data: Object.assign({ ok: true }, d) }; };
  function feed(from, to) { return D.reqs.filter(function (r) { return live(r) && ['leave', 'trip', 'absence', 'overtime'].includes(r.type) && r.start_date <= to && (r.end_date || r.start_date) >= from; }).map(function (r) { var u = byId(r.user_id) || {}; return { id: r.id, type: r.type, userId: r.user_id, name: u.name, avatar: '', dept: deptOf(u), start: r.start_date, end: r.end_date || r.start_date, half: r.half || '', subtype: r.subtype, subtypeLabel: r.type === 'leave' ? (LEAVE_TYPES[r.subtype] || {}).label : '', place: r.type === 'trip' ? r.place : '', project: r.type === 'overtime' ? r.project : '', startTime: r.type === 'overtime' ? r.start_time : '', endTime: r.type === 'overtime' ? r.end_time : '', days: r.days, hours: r.hours }; }); }
  function overview(u, q) {
    var now = clock(), cfg = getConfig(), month = MONTH_RE.test(q.month || '') ? q.month : now.day.slice(0, 7), ps = people(), manager = isManager(u), days = monthDays(month), year = month.slice(0, 4);
    var todayAtt = ps.map(function (p) { return attOf(p, now.day, cfg); }).filter(Boolean);
    var todayReqs = D.reqs.filter(function (r) { return live(r) && covers(r, now.day); });
    var onLeave = {}, onTrip = {}; todayReqs.forEach(function (r) { if (['leave', 'absence'].includes(r.type)) onLeave[r.user_id] = 1; if (r.type === 'trip') onTrip[r.user_id] = 1; });
    var lateEarly = 0, ot = 0, agg = {}, mine = summarize(dayMap(u, month, now.day, cfg));
    (manager ? ps : [u]).forEach(function (p) {
      var s = p.id === u.id ? mine : summarize(dayMap(p, month, now.day, cfg)); lateEarly += s.lateEarly; ot += s.otHours;
      if (manager) { var el = days.filter(function (d) { return d <= now.day && cfg.workDays.includes(dow(d)); }).length, k = deptOf(p) || 'Khác', g = agg[k] || (agg[k] = { dept: k, people: 0, expected: 0, present: 0 }); g.people++; g.expected += el; g.present += s.workDays + s.trip + s.paidLeave + s.holiday + s.exempt; }
    });
    var forMe = listRequests(u, { forMe: true }), approver = manager || ps.some(function (p) { return isLeadOf(u, p); });
    var myPending = D.reqs.filter(function (r) { return r.user_id === u.id && ['pending', 'need_info'].includes(r.status); }).length;
    var types = {}; forMe.forEach(function (r) { types[r.type] = (types[r.type] || 0) + 1; });
    var lv = {}; D.reqs.forEach(function (r) { if (r.type === 'leave' && r.status === 'approved' && r.start_date.slice(0, 4) === year && (manager || r.user_id === u.id)) { lv[r.subtype] = lv[r.subtype] || { d: 0, n: 0 }; lv[r.subtype].d += r.days; lv[r.subtype].n++; } });
    var used = D.reqs.filter(function (r) { return r.user_id === u.id && r.type === 'leave' && r.subtype === 'annual' && ['approved', 'pending', 'need_info'].includes(r.status) && r.start_date.slice(0, 4) === year; }).reduce(function (s, r) { return s + r.days; }, 0);
    var monday = addDays(now.day, -((dow(now.day) + 6) % 7)), span = []; for (var i = 0; i < 14; i++) span.push(addDays(monday, i));
    var mini = []; span.map(function (d) { return d.slice(0, 7); }).filter(function (m, i, a) { return a.indexOf(m) === i; }).forEach(function (m) { mini = mini.concat(dayMap(u, m, now.day, cfg)); }); mini = mini.filter(function (d) { return span.includes(d.day); });
    var log = []; for (var k = 0; k < 45 && log.length < 31; k++) { var a = attOf(u, addDays(now.day, -k), cfg); if (a) log.push(attOut(a)); }
    var tr = todayReqs.filter(function (r) { return r.type === 'trip' && r.user_id === u.id; })[0];
    return ok({
      now: { day: now.day, time: now.hm, iso: now.iso }, month: month,
      me: Object.assign(personOut(u, cfg, true), { manager: manager, canConfig: CONFIG_EDITORS.includes(u.role), canExportAll: manager, isApprover: approver }),
      config: cfg, today: attOut(attOf(u, now.day, cfg)), todayTrip: tr ? { place: tr.place } : null,
      kpi: { working: todayAtt.filter(function (a) { return a.check_in; }).length, staff: ps.length, onLeave: Object.keys(onLeave).length, onTrip: Object.keys(onTrip).length, pending: approver ? forMe.length : myPending, pendingMode: approver ? 'approve' : 'mine', pendingTypes: types, myPending: myPending, lateEarly: lateEarly, otHours: Math.round(ot * 10) / 10, scope: manager ? 'all' : 'me', leaveToday: Object.keys(onLeave).length },
      summary: mine, annual: { total: cfg.annualLeave, used: used }, mini: mini, log: log,
      deptRates: manager ? Object.keys(agg).map(function (k) { var g = agg[k]; return Object.assign(g, { rate: g.expected ? Math.min(100, Math.round(g.present / g.expected * 100)) : 0 }); }).sort(function (a, b) { return b.rate - a.rate; }) : null,
      leaveByType: Object.keys(LEAVE_TYPES).map(function (k) { return { key: k, label: LEAVE_TYPES[k].label, days: lv[k] ? lv[k].d : 0, count: lv[k] ? lv[k].n : 0 }; }), leaveYear: year,
      feed: feed(addDays(now.day, -31), addDays(now.day, 62)), requests: listRequests(u),
      todayState: todayStateOf(dayMap(u, now.day.slice(0, 7), now.day, cfg).filter(function (d) { return d.day === now.day; })[0], u, cfg),
      holidays: holidaysIn(addDays(now.day, -31), addDays(now.day, 400)), remind: remindInfo(u.id, cfg), canTimesheetAll: manager
    });
  }
  function validate(b, u, cfg, exceptId) {
    var type = b.type; if (!TYPES[type]) return 'Loại đơn không hợp lệ.';
    var o = { type: type, subtype: '', start_date: b.start || '', end_date: '', half: '', start_time: '', end_time: '', days: 0, hours: 0, amount: 0, project: String(b.project || '').slice(0, 160), place: String(b.place || '').trim().slice(0, 200), lat: null, lng: null, title: String(b.title || '').trim().slice(0, 160), reason: String(b.reason || '').trim().slice(0, 2000) };
    if (!DAY_RE.test(o.start_date)) return 'Chọn ngày.';
    o.end_date = ['leave', 'trip'].includes(type) && b.end ? b.end : o.start_date;
    if (!DAY_RE.test(o.end_date) || o.end_date < o.start_date) return 'Ngày kết thúc không được trước ngày bắt đầu.';
    if (['leave', 'absence'].includes(type) && ['am', 'pm'].includes(b.half)) { if (o.end_date !== o.start_date) return 'Nghỉ nửa ngày chỉ áp dụng cho đơn 1 ngày.'; o.half = b.half; }
    var wdays = 0; for (var d = o.start_date; d <= o.end_date; d = addDays(d, 1)) if (cfg.workDays.includes(dow(d)) && !holidayOn(d)) wdays++;
    if (type === 'leave') { if (!LEAVE_TYPES[b.subtype]) return 'Chọn loại nghỉ.'; o.subtype = b.subtype; o.days = o.half ? 0.5 : wdays; if (!o.days) return 'Khoảng ngày đã chọn không có ngày làm việc nào.'; }
    if (type === 'absence') o.days = o.half ? 0.5 : 1;
    if (type === 'trip') { o.days = wdays; if (!o.place) return 'Nhập địa điểm công tác.'; var la = b.lat === '' || b.lat == null ? null : Number(b.lat), ln = b.lng === '' || b.lng == null ? null : Number(b.lng); if ((la === null) !== (ln === null) || (la !== null && (isNaN(la) || isNaN(ln)))) return 'Toạ độ điểm công tác không hợp lệ.'; o.lat = la; o.lng = ln; }
    if (type === 'overtime') { if (!HM_RE.test(b.startTime || '') || !HM_RE.test(b.endTime || '')) return 'Nhập giờ bắt đầu và kết thúc tăng ca (HH:MM).'; o.start_time = b.startTime; o.end_time = b.endTime; var m = hmMin(o.end_time) - hmMin(o.start_time); if (m <= 0) m += 1440; o.hours = Math.round(m / 6) / 10; }
    if (type === 'adjust') { if (o.start_date > clock().day) return 'Chỉ điều chỉnh công cho ngày đã qua hoặc hôm nay.'; if (!b.startTime && !b.endTime) return 'Nhập giờ check-in và/hoặc check-out cần điều chỉnh.'; o.start_time = b.startTime || ''; o.end_time = b.endTime || ''; if (o.start_time && o.end_time && hmMin(o.end_time) <= hmMin(o.start_time)) return 'Giờ check-out phải sau giờ check-in.'; }
    if (type === 'expense') { o.amount = Math.round(Number(b.amount) || 0); if (!(o.amount > 0)) return 'Nhập số tiền đề xuất chi.'; if (!o.title) return 'Nhập nội dung chi.'; }
    if (type !== 'expense' && !o.reason) return 'Nhập lý do.';
    if (type === 'leave' && o.subtype === 'annual') { var used = D.reqs.filter(function (r) { return r.id !== exceptId && r.user_id === u.id && r.type === 'leave' && r.subtype === 'annual' && ['pending', 'approved', 'need_info'].includes(r.status) && r.start_date.slice(0, 4) === o.start_date.slice(0, 4); }).reduce(function (s, r) { return s + r.days; }, 0); if (used + o.days > cfg.annualLeave) return 'Vượt số ngày phép năm còn lại (' + Math.max(0, cfg.annualLeave - used) + ' / ' + cfg.annualLeave + ' ngày).'; }
    if (['leave', 'trip', 'absence', 'adjust'].includes(type)) { var dup = D.reqs.filter(function (r) { return r.id !== exceptId && r.user_id === u.id && r.type === type && ['pending', 'approved', 'need_info', 'recorded'].includes(r.status) && r.start_date <= o.end_date && (r.end_date || r.start_date) >= o.start_date; })[0]; if (dup) return 'Đã có ' + TYPES[type].toLowerCase() + ' trùng ngày (đơn #' + dup.id + ').'; }
    return o;
  }
  function applyAdjust(r, u, cfg) {
    var k = u.id + '|' + r.start_date, cur = attOf(u, r.start_date, cfg) || {}, sh = shiftOf(u, cfg), ci = r.start_time || cur.check_in || '', co = r.end_time || cur.check_out || '';
    D.att[k] = Object.assign({}, cur, { id: cur.id || 'a' + Date.now(), user_id: u.id, day: r.start_date, check_in: ci, check_out: co, in_status: ci ? 'adjusted' : cur.in_status, out_status: co ? 'adjusted' : cur.out_status, method: 'Đơn điều chỉnh', late_min: ci ? Math.max(0, hmMin(ci) - hmMin(sh.start) - (cfg.graceMin || 0)) : 0, early_min: co ? Math.max(0, hmMin(sh.end) - hmMin(co)) : 0, request_id: r.id, note: 'Điều chỉnh theo đơn #' + r.id, place: cur.place || '' });
  }
  function locate(lat, lng, cfg) {
    var best = null; cfg.offices.forEach(function (o) { if (o.lat == null || o.lng == null) return; var d = distanceM(lat, lng, o.lat, o.lng); if (!best || d - o.radius < best.dist - best.office.radius) best = { office: o, dist: d }; });
    return best ? { office: best.office, dist: best.dist, valid: best.dist <= best.office.radius, unconfigured: false } : { office: null, dist: null, valid: false, unconfigured: true };
  }
  function route(url, o) {
    var m = (o && o.method) || 'GET', b = (o && o.body) || {}, u = me(), cfg = getConfig(), path = url.split('?')[0], q = {};
    (url.split('?')[1] || '').split('&').forEach(function (kv) { if (kv) { var p = kv.split('='); q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); } });
    var mm;
    if (path === '/api/workplace/summary') return ok({ pendingForMe: listRequests(u, { forMe: true }).length, myPending: D.reqs.filter(function (r) { return r.user_id === u.id && ['pending', 'need_info'].includes(r.status); }).length, today: attOut(attOf(u, clock().day, cfg)) });
    if (path === '/api/workplace/overview') return overview(u, q);
    if (path === '/api/workplace/config' && m === 'GET') return ok({ config: cfg, canEdit: CONFIG_EDITORS.includes(u.role) });
    if (path === '/api/workplace/config' && m === 'PUT') {
      if (!CONFIG_EDITORS.includes(u.role)) return fail('Chỉ Admin hoặc Hành chính nhân sự được sửa cấu hình chấm công.', 403);
      var offs = (b.offices || cfg.offices).map(function (x, i) { return { id: x.id || 'vp' + (i + 1), name: String(x.name || '').trim() || 'Văn phòng ' + (i + 1), address: String(x.address || ''), lat: x.lat === '' || x.lat == null ? null : Number(x.lat), lng: x.lng === '' || x.lng == null ? null : Number(x.lng), radius: Math.round(Number(x.radius) || 150) }; });
      if (offs.some(function (x) { return x.radius < 20 || x.radius > 5000; })) return fail('Bán kính hợp lệ từ 20 đến 5.000 mét.');
      if (offs.some(function (x) { return (x.lat === null) !== (x.lng === null) || (x.lat !== null && (isNaN(x.lat) || isNaN(x.lng) || Math.abs(x.lat) > 90 || Math.abs(x.lng) > 180)); })) return fail('Toạ độ văn phòng không hợp lệ (nhập đủ vĩ độ và kinh độ).');
      if (!HM_RE.test(b.shiftStart || cfg.shiftStart) || !HM_RE.test(b.shiftEnd || cfg.shiftEnd) || hmMin(b.shiftEnd || cfg.shiftEnd) <= hmMin(b.shiftStart || cfg.shiftStart)) return fail('Giờ ca không hợp lệ (giờ kết thúc phải sau giờ bắt đầu).');
      if (b.workDays && !b.workDays.length) return fail('Chọn ít nhất một ngày làm việc trong tuần.');
      D.config = Object.assign({}, cfg, b, { offices: offs, annualLeave: Number(b.annualLeave != null ? b.annualLeave : cfg.annualLeave), graceMin: Number(b.graceMin != null ? b.graceMin : cfg.graceMin), updatedBy: u.name, updatedAt: new Date().toISOString().slice(0, 19).replace('T', ' ') });
      persist(); return ok({ config: getConfig() });
    }
    if (path === '/api/workplace/gps-test') { var l = locate(Number(b.lat), Number(b.lng), cfg); return ok({ valid: l.valid, unconfigured: l.unconfigured, distance: l.dist == null ? null : Math.round(l.dist), office: l.office ? { name: l.office.name, radius: l.office.radius, address: l.office.address } : null }); }
    if (path === '/api/workplace/checkin') {
      if (b.lat == null || b.lng == null || isNaN(Number(b.lat))) return fail('Không lấy được vị trí GPS. Bật định vị rồi thử lại, hoặc gửi đơn Check-in/Check-out bù.');
      var now = clock(), loc = locate(Number(b.lat), Number(b.lng), cfg), status = loc.unconfigured ? 'unconfigured' : loc.valid ? 'valid' : 'outside', place = loc.office ? loc.office.name : '', method = 'GPS', sh = shiftOf(u, cfg);
      if (status !== 'valid' && cfg.allowTrip) { var tr = D.reqs.filter(function (r) { return r.user_id === u.id && r.type === 'trip' && r.status === 'approved' && covers(r, now.day); })[0]; if (tr) { status = 'trip'; place = tr.place; method = 'Đơn công tác'; } }
      if (status === 'outside' && loc.office) place = 'Cách ' + loc.office.name + ' ' + (loc.dist >= 1000 ? (loc.dist / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(loc.dist) + ' m');
      var key = u.id + '|' + now.day, cur = attOf(u, now.day, cfg), msg;
      if (b.kind !== 'out') {
        if (cur && cur.check_in && cur.in_status !== 'outside') return fail('Hôm nay anh/chị đã check-in lúc ' + cur.check_in + '.', 409);
        var late = Math.max(0, hmMin(now.hm) - hmMin(sh.start) - (cfg.graceMin || 0));
        D.att[key] = Object.assign({}, cur || { id: 'a' + Date.now(), user_id: u.id, day: now.day, check_out: '', out_status: '', early_min: 0 }, { check_in: cur && cur.check_in ? cur.check_in : now.hm, in_status: status, in_dist: loc.dist, place: place, method: method, task: b.task || '', note: b.note || '', late_min: cur && cur.check_in ? cur.late_min : late });
        msg = status === 'outside' ? 'Đã ghi nhận check-in ' + now.hm + ' nhưng NGOÀI vùng hợp lệ – chấm công chưa được tính.' : 'Check-in ' + now.hm + ' · ' + RESULT[status] + (late ? ' · đi muộn ' + late + ' phút' : '') + '.';
      } else {
        var early = Math.max(0, hmMin(sh.end) - hmMin(now.hm));
        D.att[key] = Object.assign({}, cur || { id: 'a' + Date.now(), user_id: u.id, day: now.day, check_in: '', in_status: '', late_min: 0, place: place, method: method }, { check_out: now.hm, out_status: status, out_dist: loc.dist, early_min: early });
        msg = status === 'outside' ? 'Đã ghi nhận check-out ' + now.hm + ' nhưng NGOÀI vùng hợp lệ.' : 'Check-out ' + now.hm + ' · ' + RESULT[status] + (early ? ' · về sớm ' + early + ' phút' : '') + '.';
      }
      persist();
      return ok({ message: msg + ' (Bản xem thử – dữ liệu lưu trên trình duyệt này.)', status: status, distance: loc.dist == null ? null : Math.round(loc.dist), office: loc.office ? { name: loc.office.name, radius: loc.office.radius } : null, record: attOut(D.att[key]) });
    }
    if (path === '/api/workplace/requests' && m === 'GET') return ok({ requests: listRequests(u, { forMe: q.forMe === '1', mine: q.mine === '1', status: q.status }) });
    if (path === '/api/workplace/requests' && m === 'POST') {
      var v = validate(b, u, cfg, 0); if (typeof v === 'string') return fail(v);
      var st = v.type === 'expense' ? 'waiting' : v.type === 'adjust' && !cfg.requireAdjustApproval ? 'recorded' : 'pending';
      var r = Object.assign(v, { id: D.nextId++, user_id: u.id, status: st, approver_ids: st === 'pending' ? primaryApprovers(u).map(function (x) { return x.id; }) : [], decided_name: st === 'recorded' ? 'Tự động' : '', decided_at: '', decision_note: '', created_at: new Date().toISOString().slice(0, 19).replace('T', ' '), history: [{ at: new Date().toISOString(), by: u.name, text: 'Tạo đơn' }] });
      D.reqs.push(r); if (st === 'recorded') applyAdjust(r, u, cfg); after(r);
      return ok({ request: reqOut(r, u) });
    }
    if ((mm = /^\/api\/workplace\/requests\/(\d+)(\/(decide|cancel))?$/.exec(path))) {
      var rq = D.reqs.filter(function (x) { return x.id === Number(mm[1]); })[0], ow = rq && byId(rq.user_id);
      if (!rq || !canView(u, rq, ow)) return fail('Không tìm thấy đơn.', 404);
      if (!mm[3] && m === 'GET') return ok({ request: reqOut(rq, u) });
      if (!mm[3] && m === 'PUT') {
        if (rq.user_id !== u.id || !['pending', 'need_info'].includes(rq.status)) return fail('Chỉ sửa được đơn của mình đang chờ duyệt hoặc cần bổ sung.', 409);
        var nv = validate(Object.assign({}, b, { type: rq.type }), u, cfg, rq.id); if (typeof nv === 'string') return fail(nv);
        rq.history.push({ at: new Date().toISOString(), by: u.name, text: rq.status === 'need_info' ? 'Bổ sung & gửi lại' : 'Sửa đơn' });
        Object.assign(rq, nv, { status: 'pending', approver_ids: primaryApprovers(u).map(function (x) { return x.id; }) }); after(rq);
        return ok({ request: reqOut(rq, u) });
      }
      if (mm[3] === 'decide') {
        if (rq.user_id === u.id) return fail('Không tự duyệt đơn của mình.', 403);
        if (rq.status !== 'pending') return fail('Đơn đang ở trạng thái "' + STATUS[rq.status] + '" – không duyệt được nữa.', 409);
        if (!canDecide(u, rq, ow)) return fail('Anh/chị không có quyền duyệt đơn này.', 403);
        if (b.action === 'need_info' && !String(b.note || '').trim()) return fail('Nhập nội dung cần bổ sung.');
        rq.status = b.action === 'approve' ? (rq.type === 'adjust' ? 'recorded' : 'approved') : b.action === 'reject' ? 'rejected' : 'need_info';
        rq.decided_name = u.name; rq.decided_at = new Date().toISOString(); rq.decision_note = String(b.note || '');
        rq.history.push({ at: rq.decided_at, by: u.name, text: ({ approve: 'Duyệt', reject: 'Từ chối', need_info: 'Yêu cầu bổ sung' })[b.action] + (b.note ? ': ' + b.note : '') });
        if (rq.status === 'recorded') applyAdjust(rq, ow, cfg); after(rq);
        return ok({ request: reqOut(rq, u) });
      }
      if (mm[3] === 'cancel') { if (!reqOut(rq, u).canCancel) return fail('Không huỷ được đơn này.', 403); rq.status = 'cancelled'; rq.history.push({ at: new Date().toISOString(), by: u.name, text: 'Huỷ đơn' }); after(rq); return ok({}); }
    }
    if (path === '/api/workplace/calendar') { var f = q.from || clock().day.slice(0, 8) + '01', t2 = q.to || addDays(f, 41); return ok({ from: f, to: t2, events: feed(f, t2), holidays: holidaysIn(f, t2) }); }
    // ---------- V5.4: bảng chấm công · ngày lễ · nhắc chấm công
    if (path === '/api/workplace/timesheet') {
      var tsScope = q.scope === 'me' ? 'me' : 'all';
      if (tsScope === 'all' && !isManager(u)) return fail('Bảng chấm công toàn công ty chỉ dành cho HCNS và Ban giám đốc.', 403);
      return ok(timesheet(u, MONTH_RE.test(q.month || '') ? q.month : clock().day.slice(0, 7), tsScope));
    }
    if (path === '/api/workplace/holidays' && m === 'GET') { var hy = /^\d{4}$/.test(q.year || '') ? q.year : clock().day.slice(0, 4); return ok({ year: hy, holidays: holidaysIn(hy + '-01-01', hy + '-12-31'), canEdit: CONFIG_EDITORS.includes(u.role) }); }
    if ((mm = /^\/api\/workplace\/holidays(\/(\d+))?$/.exec(path))) {
      if (!CONFIG_EDITORS.includes(u.role)) return fail('Chỉ Hành chính nhân sự hoặc Admin được nhập / sửa ngày nghỉ lễ.', 403);
      var clean = function (x) { var name = String(x.name || '').trim().slice(0, 120), a = String(x.start || ''), z = String(x.end || x.start || ''); if (!name) return 'Nhập tên ngày lễ.'; if (!DAY_RE.test(a) || !DAY_RE.test(z)) return 'Chọn ngày bắt đầu / kết thúc của kỳ nghỉ lễ.'; if (z < a) return 'Ngày kết thúc không được trước ngày bắt đầu.'; if (z > addDays(a, 15)) return 'Mỗi kỳ nghỉ lễ tối đa 16 ngày.'; return { name: name, start: a, end: z, paid: !(x.paid === false || x.paid === '0' || x.paid === 0), note: String(x.note || '').trim().slice(0, 300) }; };
      var clash = function (o, except) { return (D.holidays || []).filter(function (h) { return h.id !== except && h.start <= o.end && h.end >= o.start; })[0]; };
      var nid = function () { return (D.holidays || []).reduce(function (a, h) { return Math.max(a, h.id); }, 0) + 1; };
      if (!mm[2] && m === 'POST') {
        var items = Array.isArray(b.items) ? b.items : [b], added = [], skipped = [];
        for (var hi = 0; hi < items.length; hi++) { var o2 = clean(items[hi]); if (typeof o2 === 'string') return fail(o2); var c2 = clash(o2, 0); if (c2) { if (Array.isArray(b.items)) { skipped.push(o2.name); continue; } return fail('Khoảng ngày này đã có ngày lễ khác (#' + c2.id + ').', 409); } var nh = Object.assign({ id: nid(), createdBy: u.name, updatedAt: new Date().toISOString().slice(0, 19).replace('T', ' ') }, o2); D.holidays.push(nh); added.push(nh); }
        persist(); syncHolidays(); return ok({ holidays: added, skipped: skipped });
      }
      var hh = (D.holidays || []).filter(function (h) { return h.id === Number(mm[2]); })[0]; if (!hh) return fail('Không tìm thấy ngày lễ.', 404);
      if (m === 'PUT') { var o3 = clean(Object.assign({}, hh, b)); if (typeof o3 === 'string') return fail(o3); if (clash(o3, hh.id)) return fail('Khoảng ngày này trùng ngày lễ khác.', 409); Object.assign(hh, o3, { updatedAt: new Date().toISOString().slice(0, 19).replace('T', ' ') }); persist(); syncHolidays(); return ok({ holiday: hh }); }
      if (m === 'DELETE') { D.holidays = D.holidays.filter(function (h) { return h !== hh; }); persist(); syncHolidays(); return ok({}); }
    }
    if (path === '/api/workplace/my-reminder') {
      if (m === 'PUT') { var cp = prefsOf(u.id), ri = b.in === undefined ? cp.remind_in : String(b.in || ''), ro = b.out === undefined ? cp.remind_out : String(b.out || ''); if ((ri && !HM_RE.test(ri)) || (ro && !HM_RE.test(ro))) return fail('Giờ nhắc không hợp lệ (HH:MM).'); D.prefs[u.id] = { remind: b.on === undefined ? cp.remind : (b.on ? 1 : 0), remind_in: ri, remind_out: ro }; persist(); }
      return ok({ remind: remindInfo(u.id, cfg) });
    }
    if (path === '/api/workplace/reminders/run') {
      if (!CONFIG_EDITORS.includes(u.role)) return fail('Chỉ Hành chính nhân sự hoặc Admin.', 403);
      var rn = clock(), sent = [];
      if (!cfg.remindEnabled) return ok({ day: rn.day, hm: rn.hm, sent: sent, skipped: 'Nhắc chấm công đang tắt' });
      if (!cfg.workDays.includes(dow(rn.day))) return ok({ day: rn.day, hm: rn.hm, sent: sent, skipped: 'Không phải ngày làm việc' });
      if (holidayOn(rn.day)) return ok({ day: rn.day, hm: rn.hm, sent: sent, skipped: 'Ngày lễ: ' + holidayOn(rn.day).name });
      D.remindLog = D.remindLog || {};
      people().forEach(function (p) {
        if (exemptOn(p, rn.day) || !hiredBy(p, rn.day)) return;
        var pr = prefsOf(p.id); if (!pr.remind) return;
        var offR = D.reqs.filter(function (r) { return r.user_id === p.id && r.status === 'approved' && ['leave', 'absence'].includes(r.type) && covers(r, rn.day); })[0];
        if (offR && !offR.half) return;
        var a = attOf(p, rn.day, cfg), tin = pr.remind_in || cfg.remindIn, tout = pr.remind_out || cfg.remindOut, kind = '';
        if (rn.hm >= tout && !(a && a.check_out) && !(offR && offR.half === 'pm')) kind = a && a.check_in ? 'out' : 'none';
        else if (rn.hm >= tin && rn.hm < tout && !(a && a.check_in) && !(offR && offR.half === 'am')) kind = 'in';
        if (!kind) return;
        var key = rn.day + '|' + (kind === 'none' ? 'out' : kind) + '|' + p.id; if (D.remindLog[key]) return;
        D.remindLog[key] = 1; sent.push({ userId: p.id, name: p.name, kind: kind });
      });
      persist();
      return ok({ day: rn.day, hm: rn.hm, sent: sent, note: 'Bản xem thử: không gửi thông báo thật.' });
    }
    if (path === '/api/workplace/attendance') {
      if (q.scope === 'all') { if (!isManager(u)) return fail('Chỉ HCNS, Ban giám đốc hoặc Admin xem chấm công toàn công ty.', 403); var day = q.day || clock().day; return ok({ day: day, rows: people().map(function (p) { var a = attOf(p, day, cfg); return a ? Object.assign(attOut(a), { name: p.name, dept: deptOf(p) }) : null; }).filter(Boolean).sort(function (a, c) { return (a.checkIn || '99').localeCompare(c.checkIn || '99'); }) }); }
      var who = Number(q.user || u.id); if (who !== u.id && !isManager(u)) return fail('Anh/chị chỉ xem được ngày công của chính mình.', 403);
      var mo = MONTH_RE.test(q.month || '') ? q.month : clock().day.slice(0, 7), pu = byId(who);
      return ok({ month: mo, rows: monthDays(mo).map(function (d) { return attOut(attOf(pu, d, cfg)); }).filter(Boolean).reverse() });
    }
    if (path === '/api/workplace/people') return ok({ people: isManager(u) ? people().map(function (p) { return personOut(p, cfg, true); }) : [personOut(u, cfg, true)] });
    if (path === '/api/workplace/profile' && m === 'GET') {
      var pid = Number(q.user || u.id); if (pid !== u.id && !isManager(u)) return fail('Anh/chị chỉ xem được hồ sơ và ngày công của chính mình.', 403);
      var p = byId(pid); if (!p) return fail('Không tìm thấy nhân sự.', 404);
      var mon = MONTH_RE.test(q.month || '') ? q.month : clock().day.slice(0, 7), td = clock().day, map = dayMap(p, mon, td, cfg), yr = mon.slice(0, 4);
      var chart = []; for (var mi = 1; mi <= 12; mi++) { var ym = yr + '-' + pad(mi), cnt = 0, mins = 0; if (ym <= td.slice(0, 7)) monthDays(ym).forEach(function (d) { var a = attOf(p, d, cfg); if (a) { if (a.late_min > 0) { cnt++; mins += a.late_min; } if (a.early_min > 0) { cnt++; mins += a.early_min; } } }); chart.push({ month: mi, count: cnt, minutes: mins }); }
      var ids = []; map.forEach(function (d) { ids = ids.concat(d.requestIds); });
      return ok({ month: mon, today: td, person: personOut(p, cfg, true), summary: summarize(map), days: map, chart: chart, year: yr, requests: D.reqs.filter(function (r) { return ids.includes(r.id); }).map(function (r) { return reqOut(r, u); }) });
    }
    if ((mm = /^\/api\/workplace\/profile\/(\d+)$/.exec(path)) && m === 'PUT') {
      if (!CONFIG_EDITORS.includes(u.role)) return fail('Chỉ Admin hoặc Hành chính nhân sự được sửa hồ sơ nhân sự.', 403);
      D.hr = D.hr || {}; D.hr[mm[1]] = Object.assign(D.hr[mm[1]] || {}, b); persist();
      return ok({ person: personOut(byId(mm[1]), cfg, true) });
    }
    return null;
  }
  // Xuất bảng công trong bản xem thử: tạo CSV ngay trên trình duyệt (cùng cấu trúc với máy chủ)
  G.wp52DemoExport = function (scope, month) {
    var u = me(), cfg = getConfig(), today = clock().day, rows;
    if (scope === 'all') {
      if (!isManager(u)) return null;
      var ts = timesheet(u, month, 'all');
      rows = G.wp52x && G.wp52x.exportRows ? G.wp52x.exportRows(ts, ts.rows) : [];
    } else {
      var map2 = dayMap(u, month, today, cfg), s2 = summarize(map2);
      rows = [['Bảng công tháng ' + month.slice(5) + '/' + month.slice(0, 4)], ['Nhân sự', u.name, 'Mã NV', u.hr_code, 'Bộ phận', deptOf(u)], [], ['Ngày', 'Thứ', 'Check-in', 'Check-out', 'Địa điểm', 'Hình thức', 'Kết quả', 'Đi muộn (phút)', 'Về sớm (phút)', 'Công', 'Giờ làm thêm', 'Ghi chú']];
      map2.forEach(function (d) { rows.push([dmy(d.day), WD[d.dow], d.att ? d.att.checkIn : '', d.att ? d.att.checkOut : '', d.att ? d.att.place : '', d.att ? d.att.method : '', d.label || '', d.att ? d.att.lateMin : 0, d.att ? d.att.earlyMin : 0, d.credit, d.otHours || 0, d.att ? d.att.note : '']); });
      rows.push([]); rows.push(['Tổng công hưởng lương', s2.credit, 'Giờ làm thêm', s2.otHours, 'Đi muộn / về sớm (lần)', s2.lateEarly, 'Số ngày nghỉ', s2.leaveDays]);
    }
    var cell = function (v) { if (v && typeof v === 'object') v = v.v; var s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return { name: (scope === 'all' ? 'bang-cham-cong-cong-ty-' : 'bang-cong-') + month + '.csv', text: '﻿' + rows.map(function (r) { return r.map(cell).join(','); }).join('\r\n') + '\r\n' };
  };
  load();
  var baseApi = G.api;
  G.api = function (url) {
    if (/^\/api\/workplace\//.test(url)) { var r; try { r = route.apply(null, arguments); } catch (e) { console.error('[workplace demo]', e); r = fail('Lỗi bản xem thử: ' + e.message, 500); } if (r) return Promise.resolve(JSON.parse(JSON.stringify(r))); }
    return baseApi.apply(this, arguments);
  };
  G.wp52DemoReset = function () { seed(clock().day); };
  G.wp52DemoPeople = function () { return people(); }; // V5.7: danh sách nhân sự (v57/workplace-hr-demo.js) liên kết tài khoản mẫu
  G.wp52DemoMe = function () { return me(); };
})();
