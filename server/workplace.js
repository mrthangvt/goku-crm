// Goku CRM V5.2 · Nơi làm việc (Văn phòng · Hành chính nhân sự)
// - Chấm công GPS: máy chủ lấy GIỜ MÁY CHỦ (giờ Việt Nam), tính khoảng cách Haversine tới văn phòng trong cấu hình,
//   so bán kính hợp lệ → Hợp lệ / Ngoài vùng; có đơn công tác đã duyệt ngày đó → "Theo điểm công tác".
//   Đi muộn / về sớm theo giờ ca (mặc định 08:00–17:30, có thể đặt riêng từng nhân sự).
// - Các mẫu đơn: xin nghỉ, tăng ca, check-in/out bù (điều chỉnh công), công tác, vắng mặt, đề xuất chi (chỉ lưu – chờ tích hợp kế toán).
//   Người duyệt = trưởng bộ phận của người gửi (theo DEPT trong scope.js) HOẶC HCNS / Ban giám đốc / Admin.
//   Trưởng phòng gửi đơn → HCNS (không có HCNS → BOD → Admin) duyệt. Không ai tự duyệt đơn của mình.
// - Đơn chờ duyệt tạo "Việc cần làm" (khoá `tasks`, id wp_req_<id>, source 'workplace') giao đích danh người duyệt;
//   duyệt / từ chối / huỷ → việc tự hoàn thành. Đơn nghỉ / công tác / vắng mặt đã duyệt → sự kiện trong Lịch công ty
//   (khoá `v23Calendar`, id wp_<id>, source 'workplace'); đơn bị huỷ / từ chối → gỡ sự kiện.
// - Dữ liệu chấm công là riêng tư → lưu bảng SQL riêng (KHÔNG nằm trong kv `state` gửi cho mọi người).
//   Nhân sự thường (kể cả trưởng phòng) chỉ xem / xuất ngày công của CHÍNH MÌNH; HCNS · BOD · Admin xem & xuất toàn công ty.
// - Chỉ THÊM bảng / cột mới (cài đè lên bản cũ không cần cấu hình lại).
// V5.4:
// - Ngày nghỉ lễ (bảng workplace_holidays, HCNS / Admin nhập): ngày lễ có hưởng lương rơi vào ngày làm việc → mọi nhân sự
//   (đã vào làm trước ngày đó) tự được 1 công, không cần check-in; hiện trên Lịch công ty (sự kiện wp_hol_<id>).
// - Nhân sự miễn chấm công (users.hr_exempt = '1', từ ngày hr_exempt_from): ngày làm việc tự tính 1 công.
//   Quy tắc: đơn nghỉ KHÔNG lương / nghỉ ốm / nghỉ khác / vắng mặt đã duyệt vẫn trừ công như mọi người (nửa ngày → 0,5 công);
//   nghỉ có lương, công tác, ngày lễ giữ nguyên quy tắc chung; không bị nhắc chấm công.
// - Công theo ngày (một nguồn tính duy nhất dayMap → tổng hợp, hồ sơ, bảng chấm công, xuất CSV / Excel):
//   đi làm đủ giờ = 1; đi muộn / về sớm = (phút ca − phút muộn − phút sớm) / phút ca (làm tròn 4 số lẻ, hiển thị đỏ).
// - Bảng chấm công toàn công ty kiểu 1Office (/api/workplace/timesheet): chỉ HCNS · BOD · Admin; còn lại 403.
// - Nhắc chấm công: cấu hình công ty (bật/tắt, giờ nhắc check-in / check-out) + tuỳ chọn riêng từng nhân sự; bộ lập lịch
//   mỗi phút (giờ VN) gửi thông báo event `attendance` cho người chưa check-in / chưa check-out, ghi sổ để không gửi trùng.
import zlib from 'node:zlib';
import { db, audit } from './db.js';
import { DEPT } from './scope.js';
import { ROLES } from './auth.js';
import { serverUpdate, peek } from './state.js';
import { notifyUsers } from './push.js';
import { mountEmployees, syncFromUser } from './workplace-v57.js'; // V5.7: Danh sách nhân sự toàn công ty (hồ sơ không phụ thuộc tài khoản)

db.exec(`
CREATE TABLE IF NOT EXISTS workplace_config (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS workplace_attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  check_in TEXT, check_out TEXT,
  in_at TEXT, out_at TEXT,
  in_lat REAL, in_lng REAL, in_acc REAL, in_dist REAL, in_status TEXT,
  out_lat REAL, out_lng REAL, out_acc REAL, out_dist REAL, out_status TEXT,
  place TEXT DEFAULT '', method TEXT DEFAULT 'GPS', task TEXT DEFAULT '', note TEXT DEFAULT '',
  late_min INTEGER NOT NULL DEFAULT 0, early_min INTEGER NOT NULL DEFAULT 0,
  request_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT,
  UNIQUE(user_id, day)
);
CREATE INDEX IF NOT EXISTS workplace_att_day ON workplace_attendance(day);
CREATE TABLE IF NOT EXISTS workplace_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  subtype TEXT DEFAULT '',
  start_date TEXT, end_date TEXT, half TEXT DEFAULT '',
  start_time TEXT DEFAULT '', end_time TEXT DEFAULT '',
  days REAL NOT NULL DEFAULT 0, hours REAL NOT NULL DEFAULT 0, amount REAL NOT NULL DEFAULT 0,
  project TEXT DEFAULT '', place TEXT DEFAULT '', lat REAL, lng REAL,
  title TEXT DEFAULT '', reason TEXT DEFAULT '',
  status TEXT NOT NULL,
  approver_ids TEXT DEFAULT '[]',
  decided_by INTEGER, decided_name TEXT DEFAULT '', decided_at TEXT, decision_note TEXT DEFAULT '',
  history TEXT DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);
CREATE INDEX IF NOT EXISTS workplace_req_user ON workplace_requests(user_id, status);
CREATE INDEX IF NOT EXISTS workplace_req_status ON workplace_requests(status, start_date);
`);
// Hồ sơ nhân sự: mã NV, ngày vào làm, ca làm (tên + giờ riêng nếu khác ca chung), bộ phận hiển thị
{
  const cols = new Set(db.prepare('PRAGMA table_info(users)').all().map(c => c.name));
  for (const c of ['hr_code', 'hr_hire_date', 'hr_shift', 'hr_shift_start', 'hr_shift_end', 'hr_dept', 'hr_exempt', 'hr_exempt_note', 'hr_exempt_from']) if (!cols.has(c)) db.exec(`ALTER TABLE users ADD COLUMN ${c} TEXT DEFAULT ''`);
}
// V5.4: ngày nghỉ lễ · tuỳ chọn nhắc chấm công của từng nhân sự · sổ nhắc đã gửi (không gửi trùng)
db.exec(`
CREATE TABLE IF NOT EXISTS workplace_holidays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
  paid INTEGER NOT NULL DEFAULT 1, note TEXT DEFAULT '',
  created_by TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);
CREATE INDEX IF NOT EXISTS workplace_hol_range ON workplace_holidays(start_date, end_date);
CREATE TABLE IF NOT EXISTS workplace_prefs (user_id INTEGER PRIMARY KEY, remind INTEGER NOT NULL DEFAULT 1, remind_in TEXT DEFAULT '', remind_out TEXT DEFAULT '', updated_at TEXT);
CREATE TABLE IF NOT EXISTS workplace_remind_log (k TEXT PRIMARY KEY, user_id INTEGER, sent_at TEXT NOT NULL DEFAULT (datetime('now')));
`);

// ---------------------------------------------------------------- hằng số
export const MANAGERS = ['hr', 'bod', 'admin']; // xem / duyệt / xuất toàn công ty
const CONFIG_EDITORS = ['hr', 'admin'];
const LEADS = { sales: ['sales_lead', 'sales_director'], marketing: ['mkt_lead'], account: ['account_lead'], production: ['production_lead'] };
const STAFF = { sales: ['sales'], marketing: ['mkt_staff'], account: ['account_staff'], production: ['production'] };
export const DEPT_LABELS = { admin: 'Quản trị', bod: 'Ban giám đốc', sales: 'Kinh doanh', marketing: 'Marketing', account: 'Account', production: 'Sản xuất', docs: 'Hồ sơ dự án', finance: 'Kế toán', hr: 'Hành chính nhân sự' };
export const TYPES = { leave: 'Đơn xin nghỉ', overtime: 'Đơn tăng ca', adjust: 'Check-in / Check-out', trip: 'Đơn công tác', absence: 'Đơn vắng mặt', expense: 'Đề xuất chi' };
export const LEAVE_TYPES = { annual: { label: 'Nghỉ phép năm', paid: true }, unpaid: { label: 'Nghỉ không lương', paid: false }, sick: { label: 'Nghỉ ốm', paid: false }, marriage: { label: 'Nghỉ kết hôn', paid: true }, other: { label: 'Nghỉ khác', paid: false } };
export const STATUS = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối', need_info: 'Cần bổ sung lý do', recorded: 'Đã ghi nhận', waiting: 'Chờ tích hợp', cancelled: 'Đã huỷ' };
const CAL_TYPES = ['leave', 'trip', 'absence']; // đơn đã duyệt hiện trên Lịch công ty
const DEFAULT_CONFIG = {
  offices: [{ id: 'vp1', name: 'Văn phòng chính', address: '', lat: null, lng: null, radius: 150 }],
  allowTrip: true, requireAdjustApproval: true, exportFormat: 'csv',
  shiftName: 'Hành chính', shiftStart: '08:00', shiftEnd: '17:30', graceMin: 0, workDays: [1, 2, 3, 4, 5],
  annualLeave: 12, note: '',
  remindEnabled: false, remindIn: '07:50', remindOut: '17:35' // V5.4: nhắc chấm công (áp dụng các ngày làm việc trong tuần)
};

const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
const norm = v => String(v ?? '').trim().toLowerCase();
const pad = n => String(n).padStart(2, '0');
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/, HM_RE = /^([01]\d|2[0-3]):[0-5]\d$/, MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const str = (v, n = 500) => String(v ?? '').trim().slice(0, n);
const num = v => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v))) ? null : Number(v);
const json = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const dm = d => d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '';
const dmy = d => d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '';
const hmMin = s => HM_RE.test(s || '') ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : null;

// ---------------------------------------------------------------- thời gian (giờ Việt Nam, UTC+7, theo đồng hồ máy chủ)
// Kiểm thử: WORKPLACE_TEST_CLOCK=1 cho phép truyền testNow (KHÔNG bật trên máy chủ thật).
function clock(req) {
  let t = Date.now();
  if (process.env.WORKPLACE_TEST_CLOCK === '1') { const x = Date.parse(req?.body?.testNow || req?.query?.testNow || ''); if (Number.isFinite(x)) t = x; }
  const v = new Date(t + 7 * 3600e3).toISOString();
  return { ms: t, iso: new Date(t).toISOString(), day: v.slice(0, 10), hm: v.slice(11, 16) };
}
const addDays = (day, n) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dow = day => new Date(day + 'T00:00:00Z').getUTCDay(); // 0 = CN
const monthDays = month => { const [y, m] = month.split('-').map(Number); const n = new Date(Date.UTC(y, m, 0)).getUTCDate(); return Array.from({ length: n }, (_, i) => `${month}-${pad(i + 1)}`); };
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** Khoảng cách 2 toạ độ (mét) – công thức Haversine */
export function distanceM(lat1, lng1, lat2, lng2) {
  const R = 6371000, r = x => x * Math.PI / 180;
  const h = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// ---------------------------------------------------------------- cấu hình
export function getConfig() {
  const r = db.prepare("SELECT v, updated_by, updated_at FROM workplace_config WHERE k='main'").get();
  const v = r ? json(r.v, {}) : {};
  const out = { ...DEFAULT_CONFIG, ...v };
  if (!Array.isArray(out.offices) || !out.offices.length) out.offices = DEFAULT_CONFIG.offices;
  return { ...out, updatedBy: r?.updated_by || '', updatedAt: r?.updated_at || '' };
}
function saveConfig(b, user) {
  const cur = getConfig();
  const offices = (Array.isArray(b.offices) ? b.offices : cur.offices).slice(0, 10).map((o, i) => {
    const lat = num(o.lat), lng = num(o.lng);
    if (lat !== null && (lat < -90 || lat > 90)) throw fail('Vĩ độ (lat) phải trong khoảng -90 … 90.');
    if (lng !== null && (lng < -180 || lng > 180)) throw fail('Kinh độ (lng) phải trong khoảng -180 … 180.');
    if ((lat === null) !== (lng === null)) throw fail('Nhập đủ cả vĩ độ và kinh độ của văn phòng (hoặc để trống cả hai).');
    const radius = Math.round(num(o.radius) ?? 150);
    if (radius < 20 || radius > 5000) throw fail('Bán kính hợp lệ từ 20 đến 5.000 mét.');
    return { id: /^[a-z0-9_-]{1,20}$/i.test(o.id || '') ? o.id : 'vp' + (i + 1), name: str(o.name, 80) || (i ? 'Văn phòng ' + (i + 1) : 'Văn phòng chính'), address: str(o.address, 200), lat, lng, radius };
  });
  if (!offices.length) throw fail('Cần ít nhất một văn phòng.');
  const shiftStart = b.shiftStart ?? cur.shiftStart, shiftEnd = b.shiftEnd ?? cur.shiftEnd;
  if (!HM_RE.test(shiftStart) || !HM_RE.test(shiftEnd) || hmMin(shiftEnd) <= hmMin(shiftStart)) throw fail('Giờ ca không hợp lệ (giờ kết thúc phải sau giờ bắt đầu).');
  const workDays = Array.isArray(b.workDays) ? [...new Set(b.workDays.map(Number).filter(d => d >= 0 && d <= 6))].sort() : cur.workDays;
  if (!workDays.length) throw fail('Chọn ít nhất một ngày làm việc trong tuần.');
  const annualLeave = num(b.annualLeave ?? cur.annualLeave);
  if (annualLeave === null || annualLeave < 0 || annualLeave > 60) throw fail('Số ngày phép năm từ 0 đến 60.');
  const graceMin = Math.round(num(b.graceMin ?? cur.graceMin) ?? 0);
  if (graceMin < 0 || graceMin > 120) throw fail('Số phút cho phép đi muộn từ 0 đến 120.');
  const remindIn = b.remindIn ?? cur.remindIn, remindOut = b.remindOut ?? cur.remindOut;
  if (!HM_RE.test(remindIn) || !HM_RE.test(remindOut)) throw fail('Giờ nhắc chấm công không hợp lệ (HH:MM).');
  if (hmMin(remindOut) <= hmMin(remindIn)) throw fail('Giờ nhắc check-out phải sau giờ nhắc check-in.');
  const v = {
    offices, workDays, annualLeave, graceMin, shiftStart, shiftEnd, remindIn, remindOut,
    remindEnabled: b.remindEnabled === undefined ? !!cur.remindEnabled : !!b.remindEnabled,
    allowTrip: b.allowTrip === undefined ? cur.allowTrip : !!b.allowTrip,
    requireAdjustApproval: b.requireAdjustApproval === undefined ? cur.requireAdjustApproval : !!b.requireAdjustApproval,
    exportFormat: ['csv', 'xlsx'].includes(b.exportFormat) ? b.exportFormat : cur.exportFormat,
    shiftName: str(b.shiftName ?? cur.shiftName, 40) || 'Hành chính',
    note: str(b.note ?? cur.note, 2000)
  };
  db.prepare("INSERT INTO workplace_config(k,v,updated_by) VALUES('main',?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_by=excluded.updated_by, updated_at=datetime('now')").run(JSON.stringify(v), user.name);
  audit(user.username, 'workplace', 'config', '', `${offices.length} văn phòng · ca ${shiftStart}–${shiftEnd}`);
  return getConfig();
}

// ---------------------------------------------------------------- nhân sự
const userRow = id => db.prepare('SELECT * FROM users WHERE id=?').get(Number(id));
const activeUsers = () => db.prepare('SELECT * FROM users WHERE active=1 ORDER BY name').all();
const deptOf = u => (u?.hr_dept || '').trim() || DEPT_LABELS[DEPT[u?.role]] || ROLES[u?.role] || '';
const isManager = u => MANAGERS.includes(u?.role);
function shiftOf(u, cfg) {
  const s = HM_RE.test(u?.hr_shift_start || '') ? u.hr_shift_start : cfg.shiftStart, e = HM_RE.test(u?.hr_shift_end || '') ? u.hr_shift_end : cfg.shiftEnd;
  return { name: (u?.hr_shift || '').trim() || cfg.shiftName, start: s, end: hmMin(e) > hmMin(s) ? e : cfg.shiftEnd };
}
export function personOut(u, cfg = getConfig(), full = false) {
  if (!u) return null;
  const sh = shiftOf(u, cfg);
  const out = { id: u.id, name: u.name, role: u.role, roleTitle: ROLES[u.role] || u.role, title: u.title || '', team: u.team || '', avatar: u.avatar || '', dept: DEPT[u.role] || '', deptLabel: deptOf(u), active: !!u.active };
  if (full) Object.assign(out, { code: u.hr_code || '', hireDate: u.hr_hire_date || '', shift: sh.name, shiftStart: sh.start, shiftEnd: sh.end, hrDept: u.hr_dept || '', shiftOwnStart: u.hr_shift_start || '', shiftOwnEnd: u.hr_shift_end || '', exempt: u.hr_exempt === '1', exemptNote: u.hr_exempt_note || '', exemptFrom: u.hr_exempt_from || '' });
  return out;
}
/** V5.4: nhân sự được miễn chấm công vào ngày `day` (đã bật + từ ngày áp dụng) */
export const exemptOn = (u, day) => u?.hr_exempt === '1' && (!u.hr_exempt_from || day >= u.hr_exempt_from);
const hiredBy = (u, day) => !DAY_RE.test(u?.hr_hire_date || '') || day >= u.hr_hire_date;

/** `lead` là trưởng bộ phận trực tiếp của nhân viên `staff` (cùng phòng; trưởng phòng có gán nhóm thì cùng nhóm) */
export function isLeadOf(lead, staff) {
  if (!lead || !staff || lead.id === staff.id) return false;
  const dept = DEPT[staff.role];
  if (!STAFF[dept]?.includes(staff.role) || !LEADS[dept]?.includes(lead.role)) return false;
  if (lead.role === 'sales_director') return true;
  const lt = norm(lead.team);
  return !lt || lt === norm(staff.team);
}
/** Người được giao việc duyệt đơn (nhận Việc cần làm + thông báo). Ai trong MANAGERS cũng duyệt được dù không được giao. */
export function primaryApprovers(staff) {
  const users = activeUsers().filter(u => u.id !== staff.id);
  let out = users.filter(u => isLeadOf(u, staff));
  if (out.some(u => u.role !== 'sales_director')) out = out.filter(u => u.role !== 'sales_director'); // trưởng phòng trực tiếp trước Sales Director
  for (const role of ['hr', 'bod', 'admin']) if (!out.length) out = users.filter(u => u.role === role);
  return out;
}
const canView = (user, r, owner) => r.user_id === user.id || isManager(user) || isLeadOf(user, owner) || (r.type === 'expense' && user.role === 'accountant');
const canDecide = (user, r, owner) => r.status === 'pending' && r.type !== 'expense' && r.user_id !== user.id && (isManager(user) || isLeadOf(user, owner));

// ---------------------------------------------------------------- ngày công
// ---------------------------------------------------------------- V5.4 · ngày nghỉ lễ
const holOut = h => ({ id: h.id, name: h.name, start: h.start_date, end: h.end_date, paid: !!h.paid, note: h.note || '', createdBy: h.created_by || '', updatedAt: h.updated_at || h.created_at || '' });
export function holidaysInRange(from, to) {
  return db.prepare('SELECT * FROM workplace_holidays WHERE start_date<=? AND end_date>=? ORDER BY start_date, id').all(to, from);
}
const holidayOn = (hols, day) => hols.find(h => day >= h.start_date && day <= h.end_date) || null;
function workDaysBetween(start, end, cfg) {
  const hols = holidaysInRange(start, end);
  let n = 0;
  for (let d = start, k = 0; d <= end && k < 400; d = addDays(d, 1), k++) if (cfg.workDays.includes(dow(d)) && !holidayOn(hols, d)) n++;
  return n;
}
function attStatus(a) {
  const st = [a.in_status, a.out_status].filter(Boolean);
  if (st.includes('adjusted')) return 'adjusted';
  if (st.includes('outside') && !st.includes('trip')) return 'outside';
  if (st.includes('trip')) return 'trip';
  if (st.includes('unconfigured')) return 'unconfigured';
  return 'valid';
}
const RESULT = { valid: 'Hợp lệ', trip: 'Theo điểm công tác', outside: 'Ngoài vùng', adjusted: 'Đã điều chỉnh', unconfigured: 'Chưa cấu hình văn phòng' };
function attOut(a) {
  if (!a) return null;
  const st = attStatus(a);
  let result = RESULT[st];
  if (st !== 'outside') { if (a.late_min > 0) result = `Đi muộn ${a.late_min} phút`; else if (a.early_min > 0) result = `Về sớm ${a.early_min} phút`; }
  return { id: a.id, userId: a.user_id, day: a.day, checkIn: a.check_in || '', checkOut: a.check_out || '', place: a.place || '', method: a.method || 'GPS', task: a.task || '', note: a.note || '', lateMin: a.late_min || 0, earlyMin: a.early_min || 0, inDist: a.in_dist === null ? null : Math.round(a.in_dist), outDist: a.out_dist === null ? null : Math.round(a.out_dist), inStatus: a.in_status || '', outStatus: a.out_status || '', status: st, result, requestId: a.request_id || null };
}
const reqDays = r => r.start_date ? { from: r.start_date, to: r.end_date || r.start_date } : null;
/** Phân loại từng ngày trong tháng của một nhân sự → lịch công, tổng công, xuất bảng công */
/** Công của một ngày đi làm: đủ giờ = 1; đi muộn / về sớm → phần thời gian thực làm / thời lượng ca (4 số lẻ) */
export function workCredit(att, shift) {
  if (!att || att.status === 'outside') return 0;
  const len = hmMin(shift.end) - hmMin(shift.start);
  const miss = (att.lateMin || 0) + (att.earlyMin || 0);
  if (!miss || !(len > 0)) return 1;
  return Math.max(0, Math.round((len - miss) / len * 10000) / 10000);
}
export function dayMap(u, month, today, cfg = getConfig(), atts = null, reqs = null, hols = null) {
  const days = monthDays(month);
  atts = atts || db.prepare('SELECT * FROM workplace_attendance WHERE user_id=? AND day BETWEEN ? AND ?').all(u.id, days[0], days.at(-1));
  reqs = reqs || db.prepare("SELECT * FROM workplace_requests WHERE user_id=? AND status IN ('approved','recorded') AND type IN ('leave','trip','absence','overtime') AND start_date<=? AND COALESCE(NULLIF(end_date,''),start_date)>=?").all(u.id, days.at(-1), days[0]);
  hols = hols || holidaysInRange(days[0], days.at(-1));
  const byDay = new Map(atts.map(a => [a.day, a]));
  const sh = shiftOf(u, cfg);
  return days.map(day => {
    const a = byDay.get(day), work = cfg.workDays.includes(dow(day));
    const hit = t => reqs.find(r => r.type === t && reqDays(r) && day >= reqDays(r).from && day <= reqDays(r).to);
    const hol = holidayOn(hols, day);
    const leave = work && !hol ? hit('leave') : null, trip = hit('trip'), absence = work && !hol ? hit('absence') : null;
    const ot = reqs.filter(r => r.type === 'overtime' && r.start_date === day);
    const half = (leave || absence)?.half ? 0.5 : 0;
    const att = attOut(a);
    const ex = exemptOn(u, day) && work && day <= today;
    const counted = ex ? 1 : att && att.status !== 'outside' ? 1 : 0;
    let kind, credit = 0, label = '';
    if (!hiredBy(u, day)) { kind = 'prehire'; label = 'Chưa vào làm'; }
    else if (hol) { kind = 'holiday'; label = (hol.paid ? 'Nghỉ lễ' : 'Nghỉ (không lương)') + ' · ' + hol.name; credit = work && hol.paid ? 1 : 0; }
    else if (leave) { const paid = LEAVE_TYPES[leave.subtype]?.paid; kind = paid ? 'leave' : 'unpaid'; label = LEAVE_TYPES[leave.subtype]?.label || 'Nghỉ'; credit = half ? (paid ? 0.5 : 0) + (counted ? 0.5 : 0) : (paid ? 1 : 0); }
    else if (absence) { kind = 'absence'; label = 'Vắng mặt'; credit = half && counted ? 0.5 : 0; }
    else if (trip && (work || att)) { kind = 'trip'; label = 'Công tác' + (trip.place ? ' · ' + trip.place : ''); credit = 1; }
    else if (ex) { kind = 'exempt'; label = 'Miễn chấm công – đủ công'; credit = 1; }
    else if (att) { kind = att.status === 'outside' ? 'outside' : 'work'; label = att.result; credit = workCredit(att, sh); }
    else if (!work) { kind = 'off'; label = 'Ngày nghỉ'; }
    else if (day > today) kind = 'future';
    else if (day === today) { kind = 'today'; label = 'Chưa chấm công'; }
    else { kind = 'missing'; label = 'Vắng mặt (không chấm công)'; }
    return { day, dow: dow(day), work, kind, label, credit, att, part: (leave || absence) ? (half ? 0.5 : 1) : 0, otHours: ot.reduce((s, r) => s + (r.hours || 0), 0), requestIds: [leave, trip, absence, ...ot].filter(Boolean).map(r => r.id), holiday: hol ? { id: hol.id, name: hol.name, paid: !!hol.paid } : null };
  });
}
/** Ký hiệu ô bảng chấm công (giống 1Office) – dùng chung cho giao diện và xuất CSV / Excel */
export const MARK_LEGEND = [['1', 'Đủ công'], ['0.8746', 'Công lẻ do đi muộn / về sớm (chữ đỏ)'], ['x', 'Chưa có dữ liệu / không chấm công'], ['N', 'Ngày nghỉ cuối tuần'], ['L', 'Nghỉ lễ (có lương = đủ công)'], ['P', 'Nghỉ phép có lương'], ['KL', 'Nghỉ không lương / nghỉ ốm'], ['V', 'Vắng mặt (có đơn)'], ['CT', 'Công tác'], ['NV', 'Chấm công ngoài vùng (chưa tính công)'], ['MC', 'Miễn chấm công – luôn đủ công'], ['/2', 'Nửa ngày (vd P/2)'], ['–', 'Chưa vào làm']];
export function cellOf(d) {
  const h = d.part === 0.5 ? '/2' : '';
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
function summarize(map) {
  const s = { credit: 0, workDays: 0, otHours: 0, lateEarly: 0, lateMin: 0, leaveDays: 0, paidLeave: 0, unpaidLeave: 0, absence: 0, missing: 0, outside: 0, trip: 0, holiday: 0, exempt: 0 };
  for (const d of map) {
    s.credit += d.credit; s.otHours += d.otHours;
    if (d.att && d.kind !== 'exempt' && d.kind !== 'holiday') { if (d.att.lateMin > 0) { s.lateEarly++; s.lateMin += d.att.lateMin; } if (d.att.earlyMin > 0) { s.lateEarly++; s.lateMin += d.att.earlyMin; } }
    if (d.kind === 'holiday' && d.credit) s.holiday++;
    if (d.kind === 'exempt') s.exempt++;
    if (d.kind === 'work') s.workDays++;
    const w = d.part || 1;
    if (d.kind === 'leave') { s.paidLeave += w; s.leaveDays += w; }
    if (d.kind === 'unpaid') { s.unpaidLeave += w; s.leaveDays += w; }
    if (d.kind === 'absence') { s.absence += w; s.leaveDays += w; }
    if (d.kind === 'missing') s.missing++;
    if (d.kind === 'outside') s.outside++;
    if (d.kind === 'trip') s.trip++;
  }
  s.credit = Math.round(s.credit * 100) / 100; s.otHours = Math.round(s.otHours * 10) / 10;
  return s;
}

// ---------------------------------------------------------------- đơn từ
function reqOut(r, user, owner, users, today = clock().day) {
  const ids = json(r.approver_ids, []);
  const appr = ids.map(id => users.get(id)?.name).filter(Boolean);
  const leave = r.type === 'leave' ? LEAVE_TYPES[r.subtype] : null;
  const month = (r.start_date || r.created_at || '').slice(0, 7);
  const link = CAL_TYPES.includes(r.type) ? 'Lịch công ty' : r.type === 'overtime' ? (r.project || 'Bảng công tháng ' + Number(month.slice(5, 7))) : r.type === 'adjust' ? 'Bảng công tháng ' + Number(month.slice(5, 7)) : 'Kế toán (sau)';
  const mine = r.user_id === user.id;
  return {
    id: r.id, type: r.type, typeLabel: TYPES[r.type] || r.type, subtype: r.subtype || '', subtypeLabel: leave?.label || (r.type === 'absence' ? 'Vắng mặt' : ''),
    userId: r.user_id, userName: owner?.name || '(tài khoản đã xoá)', avatar: owner?.avatar || '', dept: deptOf(owner),
    start: r.start_date || '', end: r.end_date || r.start_date || '', half: r.half || '', startTime: r.start_time || '', endTime: r.end_time || '',
    days: r.days || 0, hours: r.hours || 0, amount: r.amount || 0, project: r.project || '', place: r.place || '', lat: r.lat, lng: r.lng,
    title: r.title || '', reason: r.reason || '', status: r.status, statusLabel: STATUS[r.status] || r.status,
    approvers: appr, approverLabel: r.decided_name || (r.type === 'expense' ? 'Kế toán' : appr.join(', ') || 'HCNS'),
    decidedName: r.decided_name || '', decidedAt: r.decided_at || '', decisionNote: r.decision_note || '', history: json(r.history, []),
    createdAt: r.created_at, updatedAt: r.updated_at || '', link,
    mine, canDecide: canDecide(user, r, owner),
    canEdit: mine && ['pending', 'need_info'].includes(r.status),
    canCancel: (mine && (['pending', 'need_info', 'waiting'].includes(r.status) || (['approved', 'recorded'].includes(r.status) && r.type !== 'adjust' && (r.start_date || '') >= today))) || (isManager(user) && ['approved', 'waiting'].includes(r.status) && !mine)
  };
}
function listRequests(user, { status = '', type = '', mine = false, forMe = false, limit = 300 } = {}) {
  const users = new Map(db.prepare('SELECT * FROM users').all().map(u => [u.id, u]));
  const w = [], a = [];
  if (status && STATUS[status]) { w.push('status=?'); a.push(status); }
  if (type && TYPES[type]) { w.push('type=?'); a.push(type); }
  if (mine) { w.push('user_id=?'); a.push(user.id); }
  const rows = db.prepare(`SELECT * FROM workplace_requests ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY id DESC LIMIT 3000`).all(...a);
  const out = [];
  for (const r of rows) {
    const owner = users.get(r.user_id);
    if (!canView(user, r, owner)) continue;
    if (forMe && !canDecide(user, r, owner)) continue;
    out.push(reqOut(r, user, owner, users));
    if (out.length >= Math.min(1000, Number(limit) || 300)) break;
  }
  return out;
}
const pendingForMe = user => { let n = 0; const users = new Map(db.prepare('SELECT * FROM users').all().map(u => [u.id, u])); for (const r of db.prepare("SELECT * FROM workplace_requests WHERE status='pending'").all()) if (canDecide(user, r, users.get(r.user_id))) n++; return n; };

function validateRequest(b, owner, cfg, now, existingId = 0) {
  const type = String(b.type || '');
  if (!TYPES[type]) throw fail('Loại đơn không hợp lệ.');
  const o = { type, subtype: '', start_date: '', end_date: '', half: '', start_time: '', end_time: '', days: 0, hours: 0, amount: 0, project: str(b.project, 160), place: str(b.place, 200), lat: null, lng: null, title: str(b.title, 160), reason: str(b.reason, 2000) };
  const day = (v, label) => { if (!DAY_RE.test(v || '')) throw fail(`Chọn ${label}.`); return v; };
  if (['leave', 'trip', 'absence', 'overtime', 'adjust', 'expense'].includes(type)) o.start_date = day(b.start || b.date, type === 'expense' ? 'ngày chi' : 'ngày');
  o.end_date = o.start_date;
  if (['leave', 'trip'].includes(type)) {
    o.end_date = b.end ? day(b.end, 'ngày kết thúc') : o.start_date;
    if (o.end_date < o.start_date) throw fail('Ngày kết thúc không được trước ngày bắt đầu.');
    if (o.end_date > addDays(o.start_date, 90)) throw fail('Mỗi đơn tối đa 90 ngày.');
  }
  if (['leave', 'absence'].includes(type) && ['am', 'pm'].includes(b.half)) {
    if (o.end_date !== o.start_date) throw fail('Nghỉ nửa ngày chỉ áp dụng cho đơn 1 ngày.');
    o.half = b.half;
  }
  if (type === 'leave') {
    if (!LEAVE_TYPES[b.subtype]) throw fail('Chọn loại nghỉ.');
    o.subtype = b.subtype;
    o.days = o.half ? 0.5 : workDaysBetween(o.start_date, o.end_date, cfg);
    if (!o.days) throw fail('Khoảng ngày đã chọn không có ngày làm việc nào.');
    if (o.subtype === 'annual') {
      const yr = o.start_date.slice(0, 4);
      const used = db.prepare("SELECT COALESCE(SUM(days),0) n FROM workplace_requests WHERE user_id=? AND type='leave' AND subtype='annual' AND status IN ('pending','approved','need_info') AND substr(start_date,1,4)=? AND id<>?").get(owner.id, yr, existingId).n;
      if (used + o.days > cfg.annualLeave) throw fail(`Vượt số ngày phép năm còn lại (${Math.max(0, cfg.annualLeave - used)} / ${cfg.annualLeave} ngày). Chọn "Nghỉ không lương" hoặc liên hệ HCNS.`);
    }
  }
  if (type === 'absence') o.days = o.half ? 0.5 : 1;
  if (type === 'trip') { o.days = workDaysBetween(o.start_date, o.end_date, cfg); if (!o.place) throw fail('Nhập địa điểm công tác.'); }
  if (['trip'].includes(type)) {
    const lat = num(b.lat), lng = num(b.lng);
    if ((lat === null) !== (lng === null) || (lat !== null && (Math.abs(lat) > 90 || Math.abs(lng) > 180))) throw fail('Toạ độ điểm công tác không hợp lệ.');
    o.lat = lat; o.lng = lng;
  }
  if (type === 'overtime') {
    if (!HM_RE.test(b.startTime || '') || !HM_RE.test(b.endTime || '')) throw fail('Nhập giờ bắt đầu và kết thúc tăng ca (HH:MM).');
    o.start_time = b.startTime; o.end_time = b.endTime;
    let m = hmMin(o.end_time) - hmMin(o.start_time); if (m <= 0) m += 1440;
    if (m > 16 * 60) throw fail('Một đơn tăng ca tối đa 16 giờ.');
    o.hours = Math.round(m / 6) / 10;
  }
  if (type === 'adjust') {
    if (o.start_date > now.day) throw fail('Chỉ điều chỉnh công cho ngày đã qua hoặc hôm nay.');
    const i = b.startTime || '', x = b.endTime || '';
    if (i && !HM_RE.test(i)) throw fail('Giờ check-in không hợp lệ (HH:MM).');
    if (x && !HM_RE.test(x)) throw fail('Giờ check-out không hợp lệ (HH:MM).');
    if (!i && !x) throw fail('Nhập giờ check-in và/hoặc check-out cần điều chỉnh.');
    if (i && x && hmMin(x) <= hmMin(i)) throw fail('Giờ check-out phải sau giờ check-in.');
    o.start_time = i; o.end_time = x;
  }
  if (type === 'expense') {
    o.amount = Math.round(num(b.amount) ?? 0);
    if (!(o.amount > 0) || o.amount > 1e12) throw fail('Nhập số tiền đề xuất chi.');
    if (!o.title) throw fail('Nhập nội dung chi.');
  }
  if (type !== 'expense' && !o.reason) throw fail('Nhập lý do.');
  // Không gửi trùng: cùng loại, cùng người, trùng ngày, còn hiệu lực
  if (['leave', 'trip', 'absence', 'adjust'].includes(type)) {
    const dup = db.prepare("SELECT id FROM workplace_requests WHERE user_id=? AND type=? AND id<>? AND status IN ('pending','approved','need_info','recorded') AND start_date<=? AND COALESCE(NULLIF(end_date,''),start_date)>=? LIMIT 1").get(owner.id, type, existingId, o.end_date, o.start_date);
    if (dup) throw fail(`Đã có ${TYPES[type].toLowerCase()} trùng ngày (đơn #${dup.id}). Sửa hoặc huỷ đơn cũ trước.`);
  }
  return o;
}
function pushHistory(r, by, text) { const h = json(r?.history, []); h.push({ at: new Date().toISOString(), by, text }); return JSON.stringify(h.slice(-30)); }

/** Ghi công từ đơn Check-in / Check-out bù đã được ghi nhận */
function applyAdjust(r, owner, cfg) {
  const sh = shiftOf(owner, cfg);
  const cur = db.prepare('SELECT * FROM workplace_attendance WHERE user_id=? AND day=?').get(r.user_id, r.start_date);
  const ci = r.start_time || cur?.check_in || '', co = r.end_time || cur?.check_out || '';
  const late = ci ? Math.max(0, hmMin(ci) - hmMin(sh.start) - (cfg.graceMin || 0)) : 0, early = co ? Math.max(0, hmMin(sh.end) - hmMin(co)) : 0;
  if (cur) db.prepare("UPDATE workplace_attendance SET check_in=?, check_out=?, in_status=?, out_status=?, method='Đơn điều chỉnh', late_min=?, early_min=?, request_id=?, note=?, updated_at=datetime('now') WHERE id=?")
    .run(ci || null, co || null, ci ? 'adjusted' : cur.in_status, co ? 'adjusted' : cur.out_status, late, early, r.id, str((cur.note ? cur.note + ' · ' : '') + 'Điều chỉnh theo đơn #' + r.id, 500), cur.id);
  else db.prepare("INSERT INTO workplace_attendance(user_id,day,check_in,check_out,in_status,out_status,place,method,late_min,early_min,request_id,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(r.user_id, r.start_date, ci || null, co || null, ci ? 'adjusted' : null, co ? 'adjusted' : null, '', 'Đơn điều chỉnh', late, early, r.id, 'Điều chỉnh theo đơn #' + r.id);
}

// ---------------------------------------------------------------- Việc cần làm · Lịch công ty · thông báo
const taskId = id => 'wp_req_' + id;
function taskText(r, owner) {
  const range = r.start_date ? (r.end_date && r.end_date !== r.start_date ? `${dm(r.start_date)}–${dm(r.end_date)}` : dm(r.start_date)) : '';
  return `Duyệt ${(TYPES[r.type] || 'đơn').replace(/^Đơn /, 'đơn ').replace(/^Check-in/, 'đơn Check-in')} – ${owner?.name || ''}${range ? ' (' + range + ')' : ''}`;
}
/** Đồng bộ việc "Duyệt đơn…" của đơn r (tạo / cập nhật người duyệt / tự hoàn thành) – không tạo trùng (id cố định) */
export function syncTask(r, by = 'Nơi làm việc') {
  const owner = userRow(r.user_id);
  const ids = json(r.approver_ids, []);
  const names = ids.map(id => userRow(id)).filter(u => u && u.active).map(u => u.name);
  const open = r.status === 'pending' && names.length > 0;
  const id = taskId(r.id);
  try {
    serverUpdate('tasks', cur => {
      const list = Array.isArray(cur) ? cur : [];
      const i = list.findIndex(t => t && String(t.id) === id);
      const t = i >= 0 ? list[i] : null;
      const stamp = new Date().toISOString();
      if (open) {
        const due = (() => { const d = clock().day, soon = addDays(d, 1); return (r.start_date && r.start_date > d && r.start_date < soon ? r.start_date : soon) + 'T17:00'; })();
        const want = { text: taskText(r, owner), owners: names, sales: names[0], ownerRole: '', done: false, completedAt: '', completedBy: '' };
        if (t && !t.done && JSON.stringify(t.owners) === JSON.stringify(names) && t.text === want.text) return undefined;
        const base = t || { id, autoKey: 'workplace-req-' + r.id, source: 'workplace', listId: 'general', priority: 'Cao', start: '', refType: 'workplace', refId: String(r.id), link: '#workplace/req/' + r.id, subtasks: [], comments: [], createdAt: stamp, createdBy: 'Nơi làm việc', due };
        const next = { ...base, ...want, due: t ? t.due : due, notes: `${TYPES[r.type]} của ${owner?.name || ''}. Mở để duyệt / từ chối / yêu cầu bổ sung trong Nơi làm việc.` };
        if (i >= 0) list[i] = next; else list.unshift(next);
        return list;
      }
      if (!t || t.done) return undefined;
      list[i] = { ...t, done: true, completedAt: stamp, completedBy: by, text: t.text };
      return list;
    }, 'workplace');
  } catch (e) { console.error('[workplace task]', e.message); }
}
/** Đẩy / gỡ sự kiện Lịch công ty cho đơn nghỉ / công tác / vắng mặt (id wp_<id> – không trùng) */
export function syncCalendar(r) {
  if (!CAL_TYPES.includes(r.type)) return;
  const owner = userRow(r.user_id);
  const want = r.status === 'approved' && owner;
  const id = 'wp_' + r.id;
  try {
    serverUpdate('v23Calendar', cur => {
      const list = Array.isArray(cur) ? cur : [];
      const i = list.findIndex(e => e && String(e.id) === id);
      if (!want) { if (i < 0) return undefined; list.splice(i, 1); return list; }
      const half = r.half === 'am' ? ' (buổi sáng)' : r.half === 'pm' ? ' (buổi chiều)' : '';
      const title = r.type === 'leave' ? `${LEAVE_TYPES[r.subtype]?.label || 'Nghỉ phép'}${half} – ${owner.name}` : r.type === 'trip' ? `Công tác${r.place ? ' ' + r.place : ''} – ${owner.name}` : `Vắng mặt${half} – ${owner.name}`;
      const ev = { id, source: 'workplace', requestId: r.id, title, person: owner.name, category: r.type === 'trip' ? 'work' : 'leave', start: r.start_date, end: r.end_date || r.start_date, time: '', room: r.type === 'trip' ? r.place || '' : '', detail: `${TYPES[r.type]} đã duyệt${r.decided_name ? ' bởi ' + r.decided_name : ''} · Nơi làm việc` };
      if (i >= 0) { if (JSON.stringify(list[i]) === JSON.stringify(ev)) return undefined; list[i] = ev; } else list.push(ev);
      return list;
    }, 'workplace');
  } catch (e) { console.error('[workplace calendar]', e.message); }
}
/** V5.4: đẩy / gỡ ngày nghỉ lễ trên Lịch công ty (id wp_hol_<id>, loại "Thông báo nội bộ", kind 'holiday') – không trùng */
export function syncHolidayCalendar(h, id) {
  const eid = 'wp_hol_' + (h ? h.id : id);
  try {
    serverUpdate('v23Calendar', cur => {
      const list = Array.isArray(cur) ? cur : [];
      const i = list.findIndex(e => e && String(e.id) === eid);
      if (!h) { if (i < 0) return undefined; list.splice(i, 1); return list; }
      const ev = { id: eid, source: 'workplace', kind: 'holiday', holidayId: h.id, title: 'Nghỉ lễ: ' + h.name, person: 'Toàn công ty', category: 'notice', start: h.start_date, end: h.end_date, time: '', room: '', detail: (h.paid ? 'Nghỉ lễ có hưởng lương – tự tính đủ công cho toàn công ty' : 'Ngày nghỉ chung (không hưởng lương)') + (h.note ? ' · ' + h.note : '') + ' · Nơi làm việc' };
      if (i >= 0) { if (JSON.stringify(list[i]) === JSON.stringify(ev)) return undefined; list[i] = ev; } else list.push(ev);
      return list;
    }, 'workplace');
  } catch (e) { console.error('[workplace holiday calendar]', e.message); }
}
function cleanHoliday(b) {
  const name = str(b.name, 120);
  if (!name) throw fail('Nhập tên ngày lễ.');
  const start = String(b.start || ''), end = String(b.end || b.start || '');
  if (!DAY_RE.test(start) || !DAY_RE.test(end)) throw fail('Chọn ngày bắt đầu / kết thúc của kỳ nghỉ lễ.');
  if (end < start) throw fail('Ngày kết thúc không được trước ngày bắt đầu.');
  if (end > addDays(start, 15)) throw fail('Mỗi kỳ nghỉ lễ tối đa 16 ngày – tách thành nhiều kỳ nếu cần.');
  return { name, start, end, paid: b.paid === false || b.paid === 0 || b.paid === '0' ? 0 : 1, note: str(b.note, 300) };
}
function addHoliday(o, user) {
  const r = db.prepare('INSERT INTO workplace_holidays(name,start_date,end_date,paid,note,created_by) VALUES(?,?,?,?,?,?)').run(o.name, o.start, o.end, o.paid, o.note, user.name);
  const h = db.prepare('SELECT * FROM workplace_holidays WHERE id=?').get(Number(r.lastInsertRowid));
  syncHolidayCalendar(h);
  return h;
}
function notify(ids, payload) { try { notifyUsers(ids, 'workplace', payload, peek); } catch (e) { console.error('[workplace notify]', e.message); } }
const afterChange = (r, by) => { syncTask(r, by); syncCalendar(r); if (r.status !== 'pending') clearApproverNotices(r); };
/** V5.22: đơn đã duyệt / từ chối / huỷ → thông báo "Đơn chờ anh/chị duyệt" của MỌI người duyệt (kể cả Admin, BOD không được giao)
 *  tự đánh dấu đã đọc; chủ đơn giữ thông báo kết quả. Trước đây thông báo cũ còn "chưa đọc" và mở ra đơn đã ghi nhận mãi. */
export function clearApproverNotices(r) {
  try { db.prepare("UPDATE notifications SET read_at=datetime('now') WHERE tag=? AND read_at IS NULL AND user_id<>?").run('wpreq-' + r.id, r.user_id); } catch (e) { console.error('[workplace notices]', e.message); }
}
/** V5.22: dọn việc "Duyệt đơn…" còn mở của đơn không còn chờ duyệt (đơn đã xử lý ở nơi khác / dữ liệu cũ bị mở lại) – chạy khi khởi động & định kỳ */
export function reconcileRequestTasks() {
  let fixed = 0;
  try {
    const tasks = peek('tasks'); if (!Array.isArray(tasks)) return 0;
    for (const t of tasks) {
      if (!t || t.done || t.source !== 'workplace' || !/^wp_req_\d+$/.test(String(t.id))) continue;
      const r = db.prepare('SELECT * FROM workplace_requests WHERE id=?').get(Number(String(t.id).slice(7)));
      if (r && r.status === 'pending') continue;
      if (r) { syncTask(r, 'Hệ thống (đơn đã xử lý)'); clearApproverNotices(r); fixed++; continue; }
      serverUpdate('tasks', cur => { const list = Array.isArray(cur) ? cur : []; const i = list.findIndex(x => x && String(x.id) === String(t.id)); if (i < 0 || list[i].done) return undefined; list[i] = { ...list[i], done: true, completedAt: new Date().toISOString(), completedBy: 'Hệ thống (đơn không còn)' }; return list; }, 'workplace');
      fixed++;
    }
  } catch (e) { console.error('[workplace reconcile]', e.message); }
  return fixed;
}

// ---------------------------------------------------------------- tổng hợp cho trang
function reqsInRange(from, to, statuses = ['approved', 'recorded']) {
  return db.prepare(`SELECT * FROM workplace_requests WHERE status IN (${statuses.map(() => '?').join(',')}) AND start_date<=? AND COALESCE(NULLIF(end_date,''),start_date)>=?`).all(...statuses, to, from);
}
/** Lịch nghỉ / công tác / vắng mặt / tăng ca đã duyệt (thông tin công khai như Lịch công ty – không kèm lý do) */
function calendarFeed(from, to, users) {
  return reqsInRange(from, to).filter(r => ['leave', 'trip', 'absence', 'overtime'].includes(r.type)).map(r => {
    const u = users.get(r.user_id);
    return { id: r.id, type: r.type, userId: r.user_id, name: u?.name || '', avatar: u?.avatar || '', dept: deptOf(u), start: r.start_date, end: r.end_date || r.start_date, half: r.half || '', subtype: r.subtype || '', subtypeLabel: r.type === 'leave' ? LEAVE_TYPES[r.subtype]?.label || 'Nghỉ' : '', place: r.type === 'trip' ? r.place || '' : '', project: r.type === 'overtime' ? r.project || '' : '', startTime: r.type === 'overtime' ? r.start_time : '', endTime: r.type === 'overtime' ? r.end_time : '', days: r.days, hours: r.hours };
  }).filter(e => e.name);
}
function overview(user, q) {
  const now = clock(q), cfg = getConfig();
  const month = MONTH_RE.test(q.query?.month || '') ? q.query.month : now.day.slice(0, 7);
  const users = new Map(db.prepare('SELECT * FROM users').all().map(u => [u.id, u]));
  const active = [...users.values()].filter(u => u.active);
  const me = users.get(user.id) || user, manager = isManager(user);
  const days = monthDays(month), from = days[0], to = days.at(-1);
  const year = month.slice(0, 4);
  // KPI công khai
  const todayAtt = db.prepare('SELECT * FROM workplace_attendance WHERE day=?').all(now.day).filter(a => users.get(a.user_id)?.active);
  const todayReqs = reqsInRange(now.day, now.day).filter(r => users.get(r.user_id)?.active);
  const onLeave = new Set(todayReqs.filter(r => ['leave', 'absence'].includes(r.type)).map(r => r.user_id));
  const onTrip = new Set(todayReqs.filter(r => r.type === 'trip').map(r => r.user_id));
  // KPI theo phạm vi người xem: HCNS / BOD / Admin = toàn công ty; còn lại = của chính mình
  const scopeUsers = manager ? active : [me];
  let lateEarly = 0, otHours = 0;
  const deptAgg = {};
  const attMonth = db.prepare('SELECT * FROM workplace_attendance WHERE day BETWEEN ? AND ?').all(from, to);
  const reqMonth = reqsInRange(from, to);
  const mySummary = summarize(dayMap(me, month, now.day, cfg, attMonth.filter(a => a.user_id === me.id), reqMonth.filter(r => r.user_id === me.id)));
  for (const u of scopeUsers) {
    const s = u.id === me.id ? mySummary : summarize(dayMap(u, month, now.day, cfg, attMonth.filter(a => a.user_id === u.id), reqMonth.filter(r => r.user_id === u.id)));
    lateEarly += s.lateEarly; otHours += s.otHours;
    if (manager) {
      const elapsed = days.filter(d => d <= now.day && cfg.workDays.includes(dow(d))).length;
      const k = deptOf(u) || 'Khác';
      const g = deptAgg[k] || (deptAgg[k] = { dept: k, people: 0, expected: 0, present: 0 });
      g.people++; g.expected += elapsed; g.present += s.workDays + s.trip + s.paidLeave + s.holiday + s.exempt;
    }
  }
  const forMe = listRequests(user, { forMe: true, limit: 500 });
  const approver = manager || active.some(u => isLeadOf(me, u));
  const myPending = db.prepare("SELECT COUNT(*) n FROM workplace_requests WHERE user_id=? AND status IN ('pending','need_info')").get(user.id).n;
  const typeCount = forMe.reduce((a, r) => (a[r.type] = (a[r.type] || 0) + 1, a), {});
  // Phân loại đơn nghỉ trong năm (số ngày theo loại) – toàn công ty với HCNS/BOD/Admin, của mình với người khác
  const leaveRows = db.prepare(`SELECT subtype, SUM(days) d, COUNT(*) n FROM workplace_requests WHERE type='leave' AND status='approved' AND substr(start_date,1,4)=? ${manager ? '' : 'AND user_id=?'} GROUP BY subtype`).all(...(manager ? [year] : [year, user.id]));
  const leaveByType = Object.entries(LEAVE_TYPES).map(([k, t]) => { const r = leaveRows.find(x => x.subtype === k); return { key: k, label: t.label, days: r ? Math.round(r.d * 10) / 10 : 0, count: r ? r.n : 0 }; });
  const annualUsed = db.prepare("SELECT COALESCE(SUM(days),0) n FROM workplace_requests WHERE user_id=? AND type='leave' AND subtype='annual' AND status IN ('approved','pending','need_info') AND substr(start_date,1,4)=?").get(user.id, year).n;
  // lịch rút gọn 2 tuần (tuần này + tuần sau) của chính mình
  const monday = addDays(now.day, -((dow(now.day) + 6) % 7));
  const span = Array.from({ length: 14 }, (_, i) => addDays(monday, i));
  const months = [...new Set(span.map(d => d.slice(0, 7)))];
  const mini = months.flatMap(m => dayMap(me, m, now.day, cfg)).filter(d => span.includes(d.day));
  const feedFrom = addDays(now.day, -31), feedTo = addDays(now.day, 62);
  const todayMap = (now.day.slice(0, 7) === month ? dayMap(me, month, now.day, cfg, attMonth.filter(a => a.user_id === me.id), reqMonth.filter(r => r.user_id === me.id)) : dayMap(me, now.day.slice(0, 7), now.day, cfg)).find(d => d.day === now.day);
  return {
    ok: true, now: { day: now.day, time: now.hm, iso: now.iso }, month,
    me: { ...personOut(me, cfg, true), manager, canConfig: CONFIG_EDITORS.includes(user.role), canExportAll: manager, isApprover: approver },
    config: publicConfig(cfg, user),
    today: attOut(db.prepare('SELECT * FROM workplace_attendance WHERE user_id=? AND day=?').get(user.id, now.day)),
    todayTrip: todayReqs.find(r => r.type === 'trip' && r.user_id === user.id) ? { place: todayReqs.find(r => r.type === 'trip' && r.user_id === user.id).place } : null,
    kpi: {
      working: new Set(todayAtt.filter(a => a.check_in).map(a => a.user_id)).size, staff: active.length, onLeave: onLeave.size, onTrip: onTrip.size,
      pending: approver ? forMe.length : myPending, pendingMode: approver ? 'approve' : 'mine', pendingTypes: typeCount, myPending,
      lateEarly, otHours: Math.round(otHours * 10) / 10, scope: manager ? 'all' : 'me', leaveToday: onLeave.size
    },
    summary: mySummary,
    annual: { total: cfg.annualLeave, used: Math.round(annualUsed * 10) / 10 },
    mini,
    log: db.prepare('SELECT * FROM workplace_attendance WHERE user_id=? ORDER BY day DESC LIMIT 31').all(user.id).map(attOut),
    deptRates: manager ? Object.values(deptAgg).map(g => ({ ...g, rate: g.expected ? Math.min(100, Math.round(g.present / g.expected * 100)) : 0 })).sort((a, b) => b.rate - a.rate) : null,
    leaveByType, leaveYear: year,
    feed: calendarFeed(feedFrom, feedTo, users),
    requests: listRequests(user, { limit: 300 }),
    // V5.4: trạng thái điểm danh hôm nay (thẻ check-in ở Tổng quan), ngày lễ, nhắc chấm công
    todayState: todayStateOf(todayMap, me, cfg),
    holidays: holidaysInRange(feedFrom, addDays(now.day, 400)).map(holOut),
    remind: remindInfo(user.id, cfg),
    canTimesheetAll: manager
  };
}
function todayStateOf(d, u, cfg) {
  const sh = shiftOf(u, cfg);
  const base = { shift: sh.name, shiftStart: sh.start, shiftEnd: sh.end, work: !!d?.work, exempt: exemptOn(u, d?.day || '') };
  if (!d) return { ...base, kind: 'work', label: '' };
  if (d.kind === 'holiday') return { ...base, kind: 'holiday', label: d.label, holiday: d.holiday };
  if (['leave', 'unpaid', 'absence'].includes(d.kind) && d.part === 1) return { ...base, kind: 'leave', label: d.label };
  if (d.kind === 'exempt') return { ...base, kind: 'exempt', label: 'Anh/chị được miễn chấm công – hệ thống tự tính đủ công' };
  if (d.kind === 'off') return { ...base, kind: 'off', label: 'Hôm nay là ngày nghỉ theo lịch làm việc' };
  if (d.kind === 'prehire') return { ...base, kind: 'off', label: 'Chưa đến ngày vào làm' };
  return { ...base, kind: 'work', label: d.part === 0.5 ? d.label + ' nửa ngày' : '', trip: d.kind === 'trip' };
}
function prefsOf(userId) { return db.prepare('SELECT * FROM workplace_prefs WHERE user_id=?').get(userId) || { remind: 1, remind_in: '', remind_out: '' }; }
function remindInfo(userId, cfg) {
  const p = prefsOf(userId);
  return { enabled: !!cfg.remindEnabled, companyIn: cfg.remindIn, companyOut: cfg.remindOut, workDays: cfg.workDays, on: !!p.remind, ownIn: p.remind_in || '', ownOut: p.remind_out || '', in: p.remind_in || cfg.remindIn, out: p.remind_out || cfg.remindOut };
}

// ---------------------------------------------------------------- V5.4 · bảng chấm công toàn công ty (kiểu 1Office)
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
/** Một nguồn tính duy nhất (dayMap + cellOf + summarize) cho cả bảng trên giao diện và tệp xuất */
export function timesheet(user, { month, dept = '', q = '', scope = 'all' } = {}, now = clock(), cfg = getConfig()) {
  const days = monthDays(month), from = days[0], to = days.at(-1);
  const hols = holidaysInRange(from, to);
  let people = scope === 'all' ? activeUsers() : [userRow(user.id)].filter(Boolean);
  const depts = [...new Set(people.map(deptOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
  if (dept) people = people.filter(u => deptOf(u) === dept);
  if (q) { const k = fold(q); people = people.filter(u => fold(u.name).includes(k) || fold(u.hr_code).includes(k) || fold(u.title).includes(k)); }
  people.sort((a, b) => deptOf(a).localeCompare(deptOf(b), 'vi') || String(a.name).localeCompare(String(b.name), 'vi'));
  const ids = people.map(u => u.id);
  const atts = ids.length ? db.prepare(`SELECT * FROM workplace_attendance WHERE day BETWEEN ? AND ? AND user_id IN (${ids.map(() => '?').join(',')})`).all(from, to, ...ids) : [];
  const reqs = reqsInRange(from, to).filter(r => ['leave', 'trip', 'absence', 'overtime'].includes(r.type));
  const rows = people.map((u, i) => {
    const map = dayMap(u, month, now.day, cfg, atts.filter(a => a.user_id === u.id), reqs.filter(r => r.user_id === u.id), hols);
    const s = summarize(map);
    return {
      tt: i + 1, id: u.id, code: u.hr_code || '', name: u.name, dept: deptOf(u), title: u.title || ROLES[u.role] || '',
      exempt: u.hr_exempt === '1', exemptFrom: u.hr_exempt_from || '', exemptNote: u.hr_exempt_note || '',
      cells: map.map(d => {
        const c = cellOf(d);
        const o = { m: c.m, k: d.kind };
        if (c.red) o.r = 1; if (c.ex) o.x = 1;
        if (d.label) o.l = d.label;
        if (d.att) { o.i = d.att.checkIn || ''; o.o = d.att.checkOut || ''; if (d.att.lateMin) o.lm = d.att.lateMin; if (d.att.earlyMin) o.em = d.att.earlyMin; if (d.att.place) o.p = d.att.place; }
        if (d.otHours) o.ot = d.otHours;
        if (d.credit) o.c = d.credit;
        return o;
      }),
      sum: { credit: s.credit, holiday: s.holiday, paidLeave: s.paidLeave, unpaid: Math.round((s.unpaidLeave + s.absence) * 10) / 10, missing: s.missing, lateEarly: s.lateEarly, lateMin: s.lateMin, otHours: s.otHours, exempt: s.exempt }
    };
  });
  return {
    ok: true, month, today: now.day, scope, dept, q, depts,
    days: days.map(d => ({ day: d, dow: dow(d), wd: WD[dow(d)], work: cfg.workDays.includes(dow(d)), holiday: holidayOn(hols, d)?.name || '' })),
    holidays: hols.map(holOut), rows, legend: MARK_LEGEND,
    shift: { start: cfg.shiftStart, end: cfg.shiftEnd }
  };
}
/** Bố cục tệp xuất = bố cục bảng: 2 dòng tiêu đề (thứ / ngày), cột cố định, cột tổng; ô cuối tuần nền xám, công lẻ chữ đỏ */
function timesheetExport(ts) {
  const fixed = ['TT', 'Mã NV', 'Họ và tên', 'Phòng ban', 'Vị trí'];
  const tail = ['Tổng công', 'Ngày lễ', 'Nghỉ phép', 'Nghỉ KL / vắng', 'Đi muộn / về sớm (lần)', 'Đi muộn / về sớm (phút)', 'Tăng ca (giờ)', 'Ghi chú'];
  const off = d => !d.work || d.holiday;
  const h1 = [...fixed.map(v => ({ v, s: 2 })), ...ts.days.map(d => ({ v: d.wd, s: off(d) ? 3 : 2 })), ...tail.map(v => ({ v, s: 2 }))];
  const h2 = [...fixed.map(() => ({ v: '', s: 2 })), ...ts.days.map(d => ({ v: d.day.slice(8), s: off(d) ? 3 : 2 })), ...tail.map(() => ({ v: '', s: 2 }))];
  const rows = [h1, h2];
  for (const r of ts.rows) {
    rows.push([{ v: r.tt, s: 4 }, { v: r.code, s: 8 }, { v: r.name, s: 8 }, { v: r.dept, s: 8 }, { v: r.title, s: 8 },
      ...r.cells.map((c, i) => { const w = off(ts.days[i]); const numeric = c.k === 'work'; return { v: numeric ? c.c || 0 : c.m, s: c.r ? (w ? 7 : 6) : (w ? 5 : 4) }; }),
      ...[r.sum.credit, r.sum.holiday, r.sum.paidLeave, r.sum.unpaid, r.sum.lateEarly, r.sum.lateMin, r.sum.otHours].map(v => ({ v, s: 4 })),
      { v: r.exempt ? 'Miễn chấm công' + (r.exemptFrom ? ' từ ' + dmy(r.exemptFrom) : '') + (r.exemptNote ? ' · ' + r.exemptNote : '') : '', s: 8 }]);
  }
  rows.push([]);
  rows.push(['Ký hiệu: ' + ts.legend.map(([k, t]) => `${k} = ${t}`).join(' · ')]);
  if (ts.holidays.length) rows.push(['Ngày lễ trong tháng: ' + ts.holidays.map(h => `${h.name} (${dm(h.start)}${h.end !== h.start ? '–' + dm(h.end) : ''})`).join(' · ')]);
  rows.push([`Công lẻ = (thời lượng ca ${ts.shift.start}–${ts.shift.end} − phút đi muộn − phút về sớm) / thời lượng ca.`]);
  return { rows, freeze: { x: 5, y: 2 }, cols: [5, 10, 24, 20, 20, ...ts.days.map(() => 6.5), 10, 8, 9, 11, 12, 12, 10, 30] };
}
function publicConfig(cfg, user) {
  // Toạ độ văn phòng chỉ dùng để kiểm tra GPS – ai cũng xem được (địa chỉ công ty); ghi chú cấu hình chỉ HCNS/BOD/Admin
  const out = { ...cfg };
  if (!isManager(user)) { delete out.note; delete out.updatedBy; }
  return out;
}
function profileOf(user, q) {
  const now = clock(q), cfg = getConfig();
  const id = Number(q.query?.user || user.id);
  if (id !== user.id && !isManager(user)) throw fail('Anh/chị chỉ xem được hồ sơ và ngày công của chính mình.', 403);
  const u = userRow(id); if (!u) throw fail('Không tìm thấy nhân sự.', 404);
  const month = MONTH_RE.test(q.query?.month || '') ? q.query.month : now.day.slice(0, 7);
  const map = dayMap(u, month, now.day, cfg);
  const year = month.slice(0, 4);
  const yAtt = db.prepare("SELECT substr(day,6,2) m, SUM(CASE WHEN late_min>0 THEN 1 ELSE 0 END) + SUM(CASE WHEN early_min>0 THEN 1 ELSE 0 END) n, SUM(late_min) lm, SUM(early_min) em FROM workplace_attendance WHERE user_id=? AND substr(day,1,4)=? GROUP BY m").all(id, year);
  const chart = Array.from({ length: 12 }, (_, i) => { const r = yAtt.find(x => Number(x.m) === i + 1); return { month: i + 1, count: r ? r.n : 0, minutes: r ? (r.lm || 0) + (r.em || 0) : 0 }; });
  const reqIds = [...new Set(map.flatMap(d => d.requestIds))];
  const reqs = reqIds.length ? db.prepare(`SELECT * FROM workplace_requests WHERE id IN (${reqIds.map(() => '?').join(',')})`).all(...reqIds) : [];
  const users = new Map([[u.id, u]]);
  return { ok: true, month, today: now.day, person: personOut(u, cfg, true), summary: summarize(map), days: map, chart, year, requests: reqs.map(r => reqOut(r, user, u, users)) };
}

// ---------------------------------------------------------------- xuất bảng công
function exportRows(user, month, scope, now, cfg, filter = {}) {
  if (scope === 'all') {
    // V5.4: cùng bố cục với bảng chấm công trên giao diện (TT · Mã NV · Họ tên · Phòng ban · Vị trí · từng ngày · tổng)
    const ts = timesheet(user, { month, dept: filter.dept || '', q: filter.q || '', scope: 'all' }, now, cfg);
    const x = timesheetExport(ts);
    return { ...x, name: `bang-cham-cong-cong-ty-${month}${filter.dept ? '-' + fold(filter.dept).replace(/[^a-z0-9]+/g, '-') : ''}` };
  }
  const u = userRow(user.id), map = dayMap(u, month, now.day, cfg), s = summarize(map);
  const rows = [['Bảng công tháng ' + month.slice(5) + '/' + month.slice(0, 4)], ['Nhân sự', u.name, 'Mã NV', u.hr_code || '', 'Bộ phận', deptOf(u)], [],
    ['Ngày', 'Thứ', 'Check-in', 'Check-out', 'Địa điểm', 'Hình thức', 'Kết quả', 'Đi muộn (phút)', 'Về sớm (phút)', 'Công', 'Giờ làm thêm', 'Ghi chú']];
  for (const d of map) rows.push([dmy(d.day), WD[d.dow], d.att?.checkIn || '', d.att?.checkOut || '', d.att?.place || '', d.att?.method || '', d.label || '', d.att?.lateMin || 0, d.att?.earlyMin || 0, d.credit, d.otHours || 0, d.att?.note || '']);
  rows.push([]);
  rows.push(['Tổng công hưởng lương', s.credit, 'Giờ làm thêm', s.otHours, 'Đi muộn / về sớm (lần)', s.lateEarly, 'Số ngày nghỉ', s.leaveDays]);
  return { rows, name: `bang-cong-${(u.username || 'nhan-su')}-${month}` };
}
// CSV có BOM UTF-8 để Excel đọc đúng tiếng Việt; chặn công thức (=, +, -, @ ở đầu ô)
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const cellVal = v => v && typeof v === 'object' ? v.v : v;
export const toCsv = rows => '﻿' + rows.map(r => r.map(v => csvCell(cellVal(v))).join(',')).join('\r\n') + '\r\n';
/** Tệp .xlsx tối giản (1 trang tính, chuỗi nội tuyến) – không cần thư viện ngoài.
 *  V5.4: ô có thể là { v, s } (s = kiểu: 2 tiêu đề, 3 tiêu đề cuối tuần, 4 giữa + viền, 5 cuối tuần, 6 chữ đỏ, 7 đỏ + cuối tuần, 8 chữ trái + viền);
 *  opts.freeze = { x, y } cố định cột / dòng; opts.cols = độ rộng cột. */
export function toXlsx(rows, sheet = 'Bang cong', opts = {}) {
  const x = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const col = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const styled = rows.some(r => r.some(v => v && typeof v === 'object'));
  const body = rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((c0, ci) => {
    const ref = col(ci) + (ri + 1), v = cellVal(c0), st = c0 && typeof c0 === 'object' ? c0.s || 0 : (ri === 0 && !styled ? 1 : 0);
    const sa = st ? ` s="${st}"` : '';
    if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${sa}><v>${v}</v></c>`;
    if (v === '' || v === null || v === undefined) return st ? `<c r="${ref}"${sa}/>` : '';
    return `<c r="${ref}" t="inlineStr"${sa}><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  }).join('') + '</row>').join('');
  const fz = opts.freeze && (opts.freeze.x || opts.freeze.y) ? `<sheetViews><sheetView workbookViewId="0"><pane${opts.freeze.x ? ` xSplit="${opts.freeze.x}"` : ''}${opts.freeze.y ? ` ySplit="${opts.freeze.y}"` : ''} topLeftCell="${col(opts.freeze.x || 0)}${(opts.freeze.y || 0) + 1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>` : '';
  const cols = Array.isArray(opts.cols) && opts.cols.length ? '<cols>' + opts.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Number(w) || 8}" customWidth="1"/>`).join('') + '</cols>' : '';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FFD92D20"/><name val="Calibri"/></font></fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF0F4"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EFFF"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="2"><border/><border><left style="thin"><color rgb="FFD5DCE6"/></left><right style="thin"><color rgb="FFD5DCE6"/></right><top style="thin"><color rgb="FFD5DCE6"/></top><bottom style="thin"><color rgb="FFD5DCE6"/></bottom></border></borders>' +
    '<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="9"><xf/><xf fontId="1" applyFont="1"/>' +
    '<xf fontId="1" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf borderId="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf fillId="2" borderId="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf fontId="2" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf fontId="2" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf></cellXfs></styleSheet>';
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${x(sheet).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml': styles,
    'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${fz}${cols}<sheetData>${body}</sheetData></worksheet>`
  };
  // ZIP (nén deflate) – CRC32 dùng zlib.crc32 (Node ≥ 22.2)
  const local = [], central = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text, 'utf8'), comp = zlib.deflateRawSync(raw), crc = zlib.crc32(raw), nb = Buffer.from(name, 'utf8');
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(0, 10); h.writeUInt32LE(crc >>> 0, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nb.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt32LE(0, 12); c.writeUInt32LE(crc >>> 0, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    local.push(h, nb, comp); central.push(c, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...local, cd, end]);
}

// ---------------------------------------------------------------- chấm công GPS
function locate(lat, lng, cfg) {
  const offs = cfg.offices.filter(o => o.lat !== null && o.lng !== null && Number.isFinite(o.lat) && Number.isFinite(o.lng));
  if (!offs.length) return { office: null, dist: null, valid: false, unconfigured: true };
  let best = null;
  for (const o of offs) { const d = distanceM(lat, lng, o.lat, o.lng); if (!best || d - o.radius < best.dist - best.office.radius) best = { office: o, dist: d }; }
  return { ...best, valid: best.dist <= best.office.radius, unconfigured: false };
}
function checkin(user, b, req) {
  const now = clock(req), cfg = getConfig();
  const kind = b.kind === 'out' ? 'out' : 'in';
  const lat = num(b.lat), lng = num(b.lng), acc = num(b.accuracy);
  if (lat === null || lng === null) throw fail('Không lấy được vị trí GPS. Bật định vị (cho phép trình duyệt truy cập vị trí) rồi thử lại, hoặc gửi đơn Check-in/Check-out bù.');
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) throw fail('Toạ độ GPS không hợp lệ.');
  const u = userRow(user.id), sh = shiftOf(u, cfg);
  const loc = locate(lat, lng, cfg);
  let status = loc.unconfigured ? 'unconfigured' : loc.valid ? 'valid' : 'outside', place = loc.office ? loc.office.name : '', method = 'GPS';
  if (status !== 'valid' && cfg.allowTrip) {
    const trip = db.prepare("SELECT * FROM workplace_requests WHERE user_id=? AND type='trip' AND status='approved' AND start_date<=? AND COALESCE(NULLIF(end_date,''),start_date)>=? ORDER BY id DESC LIMIT 1").get(user.id, now.day, now.day);
    if (trip) { status = 'trip'; place = trip.place || 'Điểm công tác'; method = 'Đơn công tác'; }
  }
  if (status === 'outside') place = loc.office ? `Cách ${loc.office.name} ${loc.dist >= 1000 ? (loc.dist / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(loc.dist) + ' m'}` : '';
  const cur = db.prepare('SELECT * FROM workplace_attendance WHERE user_id=? AND day=?').get(user.id, now.day);
  const task = str(b.task, 200), note = str(b.note, 500);
  let message;
  if (kind === 'in') {
    if (cur?.check_in) {
      // Check-in lại: chỉ khi lần trước ngoài vùng (cập nhật vị trí, GIỮ giờ check-in đầu tiên)
      if (cur.in_status !== 'outside') throw fail(`Hôm nay anh/chị đã check-in lúc ${cur.check_in}.`, 409);
      db.prepare("UPDATE workplace_attendance SET in_lat=?, in_lng=?, in_acc=?, in_dist=?, in_status=?, place=?, method=?, task=COALESCE(NULLIF(?,''),task), note=COALESCE(NULLIF(?,''),note), updated_at=datetime('now') WHERE id=?")
        .run(lat, lng, acc, loc.dist, status, place, method, task, note, cur.id);
      message = status === 'outside' ? 'Vẫn ngoài vùng hợp lệ – chấm công chưa được tính.' : `Đã cập nhật vị trí check-in (${RESULT[status]}).`;
    } else {
      const late = Math.max(0, hmMin(now.hm) - hmMin(sh.start) - (cfg.graceMin || 0));
      if (cur) db.prepare("UPDATE workplace_attendance SET check_in=?, in_at=?, in_lat=?, in_lng=?, in_acc=?, in_dist=?, in_status=?, place=?, method=?, task=?, note=?, late_min=?, updated_at=datetime('now') WHERE id=?").run(now.hm, now.iso, lat, lng, acc, loc.dist, status, place, method, task, note, late, cur.id);
      else db.prepare('INSERT INTO workplace_attendance(user_id,day,check_in,in_at,in_lat,in_lng,in_acc,in_dist,in_status,place,method,task,note,late_min) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(user.id, now.day, now.hm, now.iso, lat, lng, acc, loc.dist, status, place, method, task, note, late);
      message = status === 'outside' ? `Đã ghi nhận check-in ${now.hm} nhưng NGOÀI vùng hợp lệ – chấm công chưa được tính. Nếu đang làm việc ở nơi khác, gửi đơn công tác hoặc đơn Check-in/Check-out bù.` : `Check-in ${now.hm} · ${RESULT[status]}${late ? ` · đi muộn ${late} phút` : ''}.`;
    }
  } else {
    const early = Math.max(0, hmMin(sh.end) - hmMin(now.hm));
    if (cur) db.prepare("UPDATE workplace_attendance SET check_out=?, out_at=?, out_lat=?, out_lng=?, out_acc=?, out_dist=?, out_status=?, early_min=?, task=COALESCE(NULLIF(?,''),task), note=COALESCE(NULLIF(?,''),note), place=CASE WHEN COALESCE(place,'')='' THEN ? ELSE place END, updated_at=datetime('now') WHERE id=?").run(now.hm, now.iso, lat, lng, acc, loc.dist, status, early, task, note, place, cur.id);
    else db.prepare('INSERT INTO workplace_attendance(user_id,day,check_out,out_at,out_lat,out_lng,out_acc,out_dist,out_status,place,method,task,note,early_min) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(user.id, now.day, now.hm, now.iso, lat, lng, acc, loc.dist, status, place, method, task, note, early);
    message = status === 'outside' ? `Đã ghi nhận check-out ${now.hm} nhưng NGOÀI vùng hợp lệ.` : `Check-out ${now.hm} · ${RESULT[status]}${early ? ` · về sớm ${early} phút` : ''}.${cur?.check_in ? '' : ' Chưa có giờ check-in hôm nay – gửi đơn Check-in/Check-out bù nếu quên.'}`;
  }
  audit(user.username, 'workplace', 'check-' + kind, '', `${now.day} ${now.hm} · ${status}${loc.dist !== null && loc.dist !== undefined ? ' · ' + Math.round(loc.dist) + 'm' : ''}`);
  const rec = db.prepare('SELECT * FROM workplace_attendance WHERE user_id=? AND day=?').get(user.id, now.day);
  return { ok: true, message, status, distance: loc.dist === null || loc.dist === undefined ? null : Math.round(loc.dist), office: loc.office ? { name: loc.office.name, radius: loc.office.radius } : null, record: attOut(rec) };
}

// ---------------------------------------------------------------- tạo / sửa / duyệt đơn
function createRequest(user, b, req) {
  const now = clock(req), cfg = getConfig();
  const owner = userRow(user.id);
  const o = validateRequest(b, owner, cfg, now);
  let status = 'pending';
  if (o.type === 'expense') status = 'waiting';
  if (o.type === 'adjust' && !cfg.requireAdjustApproval) status = 'recorded';
  const approvers = status === 'pending' ? primaryApprovers(owner).map(u => u.id) : [];
  const r0 = db.prepare(`INSERT INTO workplace_requests(user_id,type,subtype,start_date,end_date,half,start_time,end_time,days,hours,amount,project,place,lat,lng,title,reason,status,approver_ids,decided_name,decided_at,history)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(user.id, o.type, o.subtype, o.start_date, o.end_date, o.half, o.start_time, o.end_time, o.days, o.hours, o.amount, o.project, o.place, o.lat, o.lng, o.title, o.reason, status, JSON.stringify(approvers), status === 'recorded' ? 'Tự động' : '', status === 'recorded' ? new Date().toISOString() : null, pushHistory(null, user.name, 'Tạo đơn'));
  const r = db.prepare('SELECT * FROM workplace_requests WHERE id=?').get(Number(r0.lastInsertRowid));
  if (status === 'recorded') applyAdjust(r, owner, cfg);
  audit(user.username, 'workplace', 'request-create', r.id, `${TYPES[r.type]} · ${r.start_date || ''}`);
  afterChange(r, user.name);
  if (approvers.length) notify(approvers, { title: '📝 Đơn chờ anh/chị duyệt', body: `${TYPES[r.type]} · ${owner.name}${r.start_date ? ' · ' + dm(r.start_date) : ''}`, url: '/#workplace/req/' + r.id, tag: 'wpreq-' + r.id, ref: { type: 'workplaceRequest', id: r.id } });
  return { ok: true, request: reqOut(r, user, owner, new Map(activeUsers().map(u => [u.id, u]))) };
}
function updateRequest(user, id, b, req) {
  const r = db.prepare('SELECT * FROM workplace_requests WHERE id=?').get(Number(id));
  if (!r || r.user_id !== user.id) throw fail('Không tìm thấy đơn của anh/chị.', 404);
  if (!['pending', 'need_info'].includes(r.status)) throw fail('Chỉ sửa được đơn đang chờ duyệt hoặc cần bổ sung.', 409);
  const cfg = getConfig(), owner = userRow(user.id);
  const o = validateRequest({ ...b, type: r.type }, owner, cfg, clock(req), r.id);
  const approvers = primaryApprovers(owner).map(u => u.id);
  db.prepare(`UPDATE workplace_requests SET subtype=?,start_date=?,end_date=?,half=?,start_time=?,end_time=?,days=?,hours=?,amount=?,project=?,place=?,lat=?,lng=?,title=?,reason=?,status='pending',approver_ids=?,history=?,updated_at=datetime('now') WHERE id=?`)
    .run(o.subtype, o.start_date, o.end_date, o.half, o.start_time, o.end_time, o.days, o.hours, o.amount, o.project, o.place, o.lat, o.lng, o.title, o.reason, JSON.stringify(approvers), pushHistory(r, user.name, r.status === 'need_info' ? 'Bổ sung & gửi lại' : 'Sửa đơn'), r.id);
  const n = db.prepare('SELECT * FROM workplace_requests WHERE id=?').get(r.id);
  audit(user.username, 'workplace', 'request-update', r.id, TYPES[r.type]);
  afterChange(n, user.name);
  if (r.status === 'need_info') notify(approvers, { title: '📝 Đơn đã bổ sung – chờ duyệt', body: `${TYPES[n.type]} · ${owner.name}${n.start_date ? ' · ' + dm(n.start_date) : ''}`, url: '/#workplace/req/' + n.id, tag: 'wpreq-' + n.id, ref: { type: 'workplaceRequest', id: n.id } });
  return { ok: true, request: reqOut(n, user, owner, new Map(activeUsers().map(u => [u.id, u]))) };
}
function decideRequest(user, id, b) {
  const r = db.prepare('SELECT * FROM workplace_requests WHERE id=?').get(Number(id));
  if (!r) throw fail('Không tìm thấy đơn.', 404);
  const owner = userRow(r.user_id);
  if (!canView(user, r, owner)) throw fail('Không tìm thấy đơn.', 404);
  if (r.user_id === user.id) throw fail('Không tự duyệt đơn của mình.', 403);
  if (r.status !== 'pending') throw fail(`Đơn đang ở trạng thái "${STATUS[r.status] || r.status}" – không duyệt được nữa.`, 409);
  if (!canDecide(user, r, owner)) throw fail('Anh/chị không có quyền duyệt đơn này (chỉ trưởng bộ phận của người gửi, HCNS, Ban giám đốc hoặc Admin).', 403);
  const action = b.action;
  if (!['approve', 'reject', 'need_info'].includes(action)) throw fail('Thao tác duyệt không hợp lệ.');
  const note = str(b.note, 1000);
  if (action === 'need_info' && !note) throw fail('Nhập nội dung cần bổ sung.');
  const status = action === 'approve' ? (r.type === 'adjust' ? 'recorded' : 'approved') : action === 'reject' ? 'rejected' : 'need_info';
  const label = { approve: 'Duyệt', reject: 'Từ chối', need_info: 'Yêu cầu bổ sung' }[action];
  db.prepare("UPDATE workplace_requests SET status=?, decided_by=?, decided_name=?, decided_at=?, decision_note=?, history=?, updated_at=datetime('now') WHERE id=?")
    .run(status, user.id, user.name, new Date().toISOString(), note, pushHistory(r, user.name, label + (note ? ': ' + note : '')), r.id);
  const n = db.prepare('SELECT * FROM workplace_requests WHERE id=?').get(r.id);
  if (status === 'recorded') applyAdjust(n, owner, getConfig());
  audit(user.username, 'workplace', 'request-' + action, r.id, `${TYPES[r.type]} của ${owner?.name || ''}`);
  afterChange(n, user.name);
  if (owner) notify([owner.id], { title: action === 'approve' ? '✓ Đơn đã được duyệt' : action === 'reject' ? '✕ Đơn bị từ chối' : '↺ Đơn cần bổ sung lý do', body: `${TYPES[n.type]}${n.start_date ? ' · ' + dm(n.start_date) : ''} · ${user.name}${note ? ': ' + note.slice(0, 80) : ''}`, url: '/#workplace/req/' + n.id, tag: 'wpreq-' + n.id, ref: { type: 'workplaceRequest', id: n.id } });
  return { ok: true, request: reqOut(n, user, owner, new Map(activeUsers().map(u => [u.id, u]))) };
}
function cancelRequest(user, id, b, req) {
  const r = db.prepare('SELECT * FROM workplace_requests WHERE id=?').get(Number(id));
  if (!r) throw fail('Không tìm thấy đơn.', 404);
  const owner = userRow(r.user_id);
  if (!canView(user, r, owner)) throw fail('Không tìm thấy đơn.', 404);
  const view = reqOut(r, user, owner, new Map(), clock(req).day);
  if (!view.canCancel) throw fail('Không huỷ được đơn này.', 403);
  db.prepare("UPDATE workplace_requests SET status='cancelled', history=?, updated_at=datetime('now') WHERE id=?").run(pushHistory(r, user.name, 'Huỷ đơn' + (b?.note ? ': ' + str(b.note, 200) : '')), r.id);
  const n = db.prepare('SELECT * FROM workplace_requests WHERE id=?').get(r.id);
  audit(user.username, 'workplace', 'request-cancel', r.id, TYPES[r.type]);
  afterChange(n, user.name);
  if (owner && owner.id !== user.id) notify([owner.id], { title: '✕ Đơn đã bị huỷ', body: `${TYPES[n.type]}${n.start_date ? ' · ' + dm(n.start_date) : ''} · ${user.name}`, url: '/#workplace/req/' + n.id, tag: 'wpreq-' + n.id, ref: { type: 'workplaceRequest', id: n.id } });
  return { ok: true };
}

// ---------------------------------------------------------------- API
export function mount(app, { wrap, requireAuth }) {
  app.get('/api/workplace/summary', requireAuth, wrap(req => {
    const now = clock(req);
    const t = db.prepare('SELECT * FROM workplace_attendance WHERE user_id=? AND day=?').get(req.user.id, now.day);
    return { ok: true, pendingForMe: pendingForMe(req.user), myPending: db.prepare("SELECT COUNT(*) n FROM workplace_requests WHERE user_id=? AND status IN ('pending','need_info')").get(req.user.id).n, today: attOut(t) };
  }));
  app.get('/api/workplace/overview', requireAuth, wrap(req => overview(req.user, req)));
  app.get('/api/workplace/config', requireAuth, wrap(req => ({ ok: true, config: publicConfig(getConfig(), req.user), canEdit: CONFIG_EDITORS.includes(req.user.role) })));
  app.put('/api/workplace/config', requireAuth, wrap(req => {
    if (!CONFIG_EDITORS.includes(req.user.role)) throw fail('Chỉ Admin hoặc Hành chính nhân sự được sửa cấu hình chấm công.', 403);
    return { ok: true, config: saveConfig(req.body || {}, req.user) };
  }));
  app.post('/api/workplace/gps-test', requireAuth, wrap(req => {
    const lat = num(req.body?.lat), lng = num(req.body?.lng);
    if (lat === null || lng === null) throw fail('Không lấy được vị trí GPS.');
    const loc = locate(lat, lng, getConfig());
    return { ok: true, valid: loc.valid, unconfigured: loc.unconfigured, distance: loc.dist === null || loc.dist === undefined ? null : Math.round(loc.dist), office: loc.office ? { name: loc.office.name, radius: loc.office.radius, address: loc.office.address } : null };
  }));
  app.post('/api/workplace/checkin', requireAuth, wrap(req => checkin(req.user, req.body || {}, req)));
  app.get('/api/workplace/requests', requireAuth, wrap(req => ({ ok: true, requests: listRequests(req.user, { status: req.query.status, type: req.query.type, mine: req.query.mine === '1', forMe: req.query.forMe === '1', limit: req.query.limit }) })));
  app.get('/api/workplace/requests/:id', requireAuth, wrap(req => {
    const r = db.prepare('SELECT * FROM workplace_requests WHERE id=?').get(Number(req.params.id));
    const owner = r && userRow(r.user_id);
    if (!r || !canView(req.user, r, owner)) throw fail('Không tìm thấy đơn hoặc anh/chị không có quyền xem.', 404);
    return { ok: true, request: reqOut(r, req.user, owner, new Map(db.prepare('SELECT * FROM users').all().map(u => [u.id, u]))) };
  }));
  app.post('/api/workplace/requests', requireAuth, wrap(req => createRequest(req.user, req.body || {}, req)));
  app.put('/api/workplace/requests/:id', requireAuth, wrap(req => updateRequest(req.user, req.params.id, req.body || {}, req)));
  app.post('/api/workplace/requests/:id/decide', requireAuth, wrap(req => decideRequest(req.user, req.params.id, req.body || {})));
  app.post('/api/workplace/requests/:id/cancel', requireAuth, wrap(req => cancelRequest(req.user, req.params.id, req.body || {}, req)));
  app.get('/api/workplace/calendar', requireAuth, wrap(req => {
    const from = DAY_RE.test(req.query.from || '') ? req.query.from : clock(req).day.slice(0, 7) + '-01';
    const to = DAY_RE.test(req.query.to || '') && req.query.to >= from && req.query.to <= addDays(from, 120) ? req.query.to : addDays(from, 41);
    return { ok: true, from, to, events: calendarFeed(from, to, new Map(db.prepare('SELECT * FROM users').all().map(u => [u.id, u]))), holidays: holidaysInRange(from, to).map(holOut) };
  }));
  // Nhật ký chấm công: của mình; HCNS/BOD/Admin xem được của người khác hoặc toàn công ty theo ngày
  app.get('/api/workplace/attendance', requireAuth, wrap(req => {
    const now = clock(req), manager = isManager(req.user);
    if (req.query.scope === 'all') {
      if (!manager) throw fail('Chỉ HCNS, Ban giám đốc hoặc Admin xem chấm công toàn công ty.', 403);
      const day = DAY_RE.test(req.query.day || '') ? req.query.day : now.day;
      const users = new Map(db.prepare('SELECT * FROM users').all().map(u => [u.id, u]));
      return { ok: true, day, rows: db.prepare('SELECT * FROM workplace_attendance WHERE day=? ORDER BY check_in').all(day).map(a => ({ ...attOut(a), name: users.get(a.user_id)?.name || '', dept: deptOf(users.get(a.user_id)) })) };
    }
    const id = Number(req.query.user || req.user.id);
    if (id !== req.user.id && !manager) throw fail('Anh/chị chỉ xem được ngày công của chính mình.', 403);
    const month = MONTH_RE.test(req.query.month || '') ? req.query.month : now.day.slice(0, 7);
    const days = monthDays(month);
    return { ok: true, month, rows: db.prepare('SELECT * FROM workplace_attendance WHERE user_id=? AND day BETWEEN ? AND ? ORDER BY day DESC').all(id, days[0], days.at(-1)).map(attOut) };
  }));
  app.get('/api/workplace/people', requireAuth, wrap(req => {
    const cfg = getConfig();
    if (!isManager(req.user)) return { ok: true, people: [personOut(userRow(req.user.id), cfg, true)] };
    return { ok: true, people: activeUsers().map(u => personOut(u, cfg, true)) };
  }));
  app.get('/api/workplace/profile', requireAuth, wrap(req => profileOf(req.user, req)));
  app.put('/api/workplace/profile/:id', requireAuth, wrap(req => {
    if (!CONFIG_EDITORS.includes(req.user.role)) throw fail('Chỉ Admin hoặc Hành chính nhân sự được sửa hồ sơ nhân sự.', 403);
    const u = userRow(req.params.id); if (!u) throw fail('Không tìm thấy nhân sự.', 404);
    const b = req.body || {};
    const set = (c, v) => db.prepare(`UPDATE users SET ${c}=? WHERE id=?`).run(v, u.id);
    if (b.code !== undefined) set('hr_code', str(b.code, 30));
    if (b.hireDate !== undefined) { if (b.hireDate && !DAY_RE.test(b.hireDate)) throw fail('Ngày vào làm không hợp lệ.'); set('hr_hire_date', b.hireDate || ''); }
    if (b.shift !== undefined) set('hr_shift', str(b.shift, 40));
    if (b.dept !== undefined) set('hr_dept', str(b.dept, 60));
    for (const [k, c] of [['shiftStart', 'hr_shift_start'], ['shiftEnd', 'hr_shift_end']]) if (b[k] !== undefined) { if (b[k] && !HM_RE.test(b[k])) throw fail('Giờ ca không hợp lệ (HH:MM).'); set(c, b[k] || ''); }
    // V5.4: miễn chấm công – luôn đủ công (ghi chú lý do, từ ngày)
    if (b.exempt !== undefined) set('hr_exempt', b.exempt === true || b.exempt === '1' || b.exempt === 1 ? '1' : '');
    if (b.exemptNote !== undefined) set('hr_exempt_note', str(b.exemptNote, 300));
    if (b.exemptFrom !== undefined) { if (b.exemptFrom && !DAY_RE.test(b.exemptFrom)) throw fail('Ngày bắt đầu miễn chấm công không hợp lệ.'); set('hr_exempt_from', b.exemptFrom || ''); }
    const n = userRow(u.id);
    if (n.hr_shift_start && n.hr_shift_end && hmMin(n.hr_shift_end) <= hmMin(n.hr_shift_start)) throw fail('Giờ kết thúc ca phải sau giờ bắt đầu.');
    audit(req.user.username, 'workplace', 'profile', u.id, Object.keys(b).join(','));
    syncFromUser(u.id, req.user.name); // V5.7: Mã NV / Ngày vào / Phòng ban → hồ sơ nhân sự liên kết
    return { ok: true, person: personOut(n, getConfig(), true) };
  }));
  // Xuất bảng công: scope=me (mọi người – chỉ của mình) | scope=all (HCNS / BOD / Admin – toàn công ty)
  app.get('/api/workplace/export', requireAuth, (req, res) => {
    try {
      const scope = req.query.scope === 'all' ? 'all' : 'me';
      if (scope === 'all' && !isManager(req.user)) return res.status(403).json({ ok: false, error: 'Chỉ HCNS, Ban giám đốc hoặc Admin được xuất bảng công toàn công ty.' });
      const now = clock(req), cfg = getConfig();
      const month = MONTH_RE.test(req.query.month || '') ? req.query.month : now.day.slice(0, 7);
      const fmt = req.query.format === 'xlsx' || (req.query.format !== 'csv' && cfg.exportFormat === 'xlsx') ? 'xlsx' : 'csv';
      const { rows, name, freeze, cols } = exportRows(req.user, month, scope, now, cfg, { dept: str(req.query.dept, 60), q: str(req.query.q, 60) });
      audit(req.user.username, 'workplace', 'export', '', `${scope} · ${month} · ${fmt}`);
      res.set('Cache-Control', 'no-store');
      res.set('Content-Disposition', `attachment; filename="${name}.${fmt}"`);
      if (fmt === 'xlsx') return res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(toXlsx(rows, 'Bang cham cong ' + month, { freeze, cols }));
      res.type('text/csv; charset=utf-8').send(toCsv(rows));
    } catch (e) { res.status(e.status || 400).json({ ok: false, error: e.message }); }
  });

  // ---------- V5.4 · bảng chấm công toàn công ty: chỉ HCNS · BOD · Admin; scope=me = bảng của chính mình (mọi người)
  app.get('/api/workplace/timesheet', requireAuth, wrap(req => {
    const scope = req.query.scope === 'me' ? 'me' : 'all';
    if (scope === 'all' && !isManager(req.user)) throw fail('Bảng chấm công toàn công ty chỉ dành cho HCNS và Ban giám đốc.', 403);
    const now = clock(req);
    const month = MONTH_RE.test(req.query.month || '') ? req.query.month : now.day.slice(0, 7);
    return timesheet(req.user, { month, dept: str(req.query.dept, 60), q: str(req.query.q, 60), scope }, now);
  }));
  // ---------- V5.4 · ngày nghỉ lễ: mọi người xem; HCNS / Admin thêm · sửa · xoá
  const canHoliday = u => CONFIG_EDITORS.includes(u.role);
  app.get('/api/workplace/holidays', requireAuth, wrap(req => {
    const y = /^\d{4}$/.test(req.query.year || '') ? req.query.year : clock(req).day.slice(0, 4);
    return { ok: true, year: y, holidays: holidaysInRange(y + '-01-01', y + '-12-31').map(holOut), canEdit: canHoliday(req.user) };
  }));
  app.post('/api/workplace/holidays', requireAuth, wrap(req => {
    if (!canHoliday(req.user)) throw fail('Chỉ Hành chính nhân sự hoặc Admin được nhập ngày nghỉ lễ.', 403);
    const b = req.body || {};
    const items = Array.isArray(b.items) ? b.items.slice(0, 40) : [b];
    const out = [], skipped = [];
    for (const it of items) {
      const o = cleanHoliday(it);
      const dup = db.prepare('SELECT id FROM workplace_holidays WHERE start_date<=? AND end_date>=? LIMIT 1').get(o.end, o.start);
      if (dup) { if (Array.isArray(b.items)) { skipped.push(o.name); continue; } throw fail(`Khoảng ngày này đã có ngày lễ khác (#${dup.id}). Sửa ngày lễ cũ thay vì thêm mới.`, 409); }
      out.push(holOut(addHoliday(o, req.user)));
    }
    audit(req.user.username, 'workplace', 'holiday-add', '', out.map(h => `${h.name} ${h.start}`).join(', ').slice(0, 300));
    return { ok: true, holidays: out, skipped };
  }));
  app.put('/api/workplace/holidays/:id', requireAuth, wrap(req => {
    if (!canHoliday(req.user)) throw fail('Chỉ Hành chính nhân sự hoặc Admin được sửa ngày nghỉ lễ.', 403);
    const h = db.prepare('SELECT * FROM workplace_holidays WHERE id=?').get(Number(req.params.id));
    if (!h) throw fail('Không tìm thấy ngày lễ.', 404);
    const o = cleanHoliday({ ...holOut(h), ...(req.body || {}) });
    const dup = db.prepare('SELECT id FROM workplace_holidays WHERE id<>? AND start_date<=? AND end_date>=? LIMIT 1').get(h.id, o.end, o.start);
    if (dup) throw fail(`Khoảng ngày này trùng ngày lễ #${dup.id}.`, 409);
    db.prepare("UPDATE workplace_holidays SET name=?, start_date=?, end_date=?, paid=?, note=?, updated_at=datetime('now') WHERE id=?").run(o.name, o.start, o.end, o.paid, o.note, h.id);
    const n = db.prepare('SELECT * FROM workplace_holidays WHERE id=?').get(h.id);
    syncHolidayCalendar(n);
    audit(req.user.username, 'workplace', 'holiday-edit', h.id, `${o.name} ${o.start}–${o.end}`);
    return { ok: true, holiday: holOut(n) };
  }));
  app.delete('/api/workplace/holidays/:id', requireAuth, wrap(req => {
    if (!canHoliday(req.user)) throw fail('Chỉ Hành chính nhân sự hoặc Admin được xoá ngày nghỉ lễ.', 403);
    const h = db.prepare('SELECT * FROM workplace_holidays WHERE id=?').get(Number(req.params.id));
    if (!h) throw fail('Không tìm thấy ngày lễ.', 404);
    db.prepare('DELETE FROM workplace_holidays WHERE id=?').run(h.id);
    syncHolidayCalendar(null, h.id);
    audit(req.user.username, 'workplace', 'holiday-delete', h.id, h.name);
    return { ok: true };
  }));
  // ---------- V5.4 · nhắc chấm công: tuỳ chọn riêng của từng nhân sự
  app.get('/api/workplace/my-reminder', requireAuth, wrap(req => ({ ok: true, remind: remindInfo(req.user.id, getConfig()) })));
  app.put('/api/workplace/my-reminder', requireAuth, wrap(req => {
    const b = req.body || {}, cur = prefsOf(req.user.id);
    const on = b.on === undefined ? cur.remind : (b.on ? 1 : 0);
    const ri = b.in === undefined ? cur.remind_in || '' : String(b.in || ''), ro = b.out === undefined ? cur.remind_out || '' : String(b.out || '');
    if ((ri && !HM_RE.test(ri)) || (ro && !HM_RE.test(ro))) throw fail('Giờ nhắc không hợp lệ (HH:MM).');
    db.prepare("INSERT INTO workplace_prefs(user_id,remind,remind_in,remind_out,updated_at) VALUES(?,?,?,?,datetime('now')) ON CONFLICT(user_id) DO UPDATE SET remind=excluded.remind, remind_in=excluded.remind_in, remind_out=excluded.remind_out, updated_at=excluded.updated_at").run(req.user.id, on, ri, ro);
    return { ok: true, remind: remindInfo(req.user.id, getConfig()) };
  }));
  // Chạy nhắc ngay (HCNS / Admin) – dùng để kiểm tra; bộ lập lịch tự chạy mỗi phút
  app.post('/api/workplace/reminders/run', requireAuth, wrap(req => {
    if (!CONFIG_EDITORS.includes(req.user.role)) throw fail('Chỉ Hành chính nhân sự hoặc Admin.', 403);
    const now = clock(req);
    return runAttendanceReminders({ day: now.day, hm: now.hm });
  }));
  startAttendanceReminders();
  // V5.22: dọn việc duyệt đơn / thông báo chờ duyệt còn treo của đơn đã xử lý (khi khởi động và mỗi 30 phút)
  if (process.env.NODE_ENV !== 'test') { setTimeout(reconcileRequestTasks, 5000).unref(); setInterval(reconcileRequestTasks, 30 * 60000).unref(); }
  mountEmployees(app, { wrap, requireAuth }, { toXlsx, toCsv }); // V5.7: /api/workplace/employees*, /api/workplace/employee-labels*
}

// ---------------------------------------------------------------- V5.4 · nhắc chấm công
/** Gửi nhắc check-in (từ giờ nhắc vào đến trước giờ nhắc ra) cho người chưa check-in và nhắc check-out (từ giờ nhắc ra) cho
 *  người chưa check-out. Bỏ qua: tắt nhắc (công ty / cá nhân), ngày không làm việc, ngày lễ, nghỉ / vắng mặt cả ngày đã duyệt
 *  (nửa ngày sáng → không nhắc vào; chiều → không nhắc ra), miễn chấm công, chưa đến ngày vào làm, tài khoản ngừng hoạt động.
 *  Mỗi người / ngày / loại chỉ gửi 1 lần (sổ workplace_remind_log). */
export function runAttendanceReminders({ day, hm, dry = false } = {}) {
  const now = clock();
  day = DAY_RE.test(day || '') ? day : now.day; hm = HM_RE.test(hm || '') ? hm : now.hm;
  const cfg = getConfig(), sent = [];
  if (!cfg.remindEnabled) return { ok: true, day, hm, sent, skipped: 'Nhắc chấm công đang tắt' };
  if (!cfg.workDays.includes(dow(day))) return { ok: true, day, hm, sent, skipped: 'Không phải ngày làm việc' };
  const hol = holidaysInRange(day, day)[0];
  if (hol) return { ok: true, day, hm, sent, skipped: 'Ngày lễ: ' + hol.name };
  const atts = new Map(db.prepare('SELECT * FROM workplace_attendance WHERE day=?').all(day).map(a => [a.user_id, a]));
  const offs = reqsInRange(day, day).filter(r => ['leave', 'absence'].includes(r.type) && r.status === 'approved');
  const prefs = new Map(db.prepare('SELECT * FROM workplace_prefs').all().map(p => [p.user_id, p]));
  const logged = db.prepare('SELECT 1 FROM workplace_remind_log WHERE k=?'), log = db.prepare('INSERT OR IGNORE INTO workplace_remind_log(k,user_id) VALUES(?,?)');
  const groups = new Map();
  for (const u of activeUsers()) {
    if (exemptOn(u, day) || !hiredBy(u, day)) continue;
    const p = prefs.get(u.id); if (p && !p.remind) continue;
    const off = offs.find(r => r.user_id === u.id);
    if (off && !off.half) continue;
    const tin = (p && HM_RE.test(p.remind_in || '') ? p.remind_in : cfg.remindIn), tout = (p && HM_RE.test(p.remind_out || '') ? p.remind_out : cfg.remindOut);
    const a = atts.get(u.id);
    let kind = '';
    if (hm >= tout && !a?.check_out && off?.half !== 'pm') kind = a?.check_in ? 'out' : 'none';
    else if (hm >= tin && hm < tout && !a?.check_in && off?.half !== 'am') kind = 'in';
    if (!kind) continue;
    const k = `${day}|${kind === 'none' ? 'out' : kind}|${u.id}`;
    if (logged.get(k)) continue;
    if (!dry) log.run(k, u.id);
    sent.push({ userId: u.id, name: u.name, kind });
    const g = groups.get(kind) || []; g.push(u.id); groups.set(kind, g);
  }
  if (!dry) {
    const sh = shiftOf({}, cfg);
    const text = { in: ['⏰ Nhắc check-in', `Anh/chị chưa check-in hôm nay (${dm(day)}). Giờ vào ca ${sh.start} – mở Nơi làm việc để điểm danh.`], out: ['⏰ Nhắc check-out', `Đừng quên check-out trước khi về (${dm(day)}, tan ca ${sh.end}).`], none: ['⏰ Chưa chấm công hôm nay', `Hôm nay (${dm(day)}) anh/chị chưa check-in / check-out. Chấm công ngay hoặc gửi đơn Check-in/Check-out bù.`] };
    for (const [kind, ids] of groups) {
      try { notifyUsers(ids, 'attendance', { title: text[kind][0], body: text[kind][1], url: '/#workplace', tag: `att-${kind}-${day}`, ref: { type: 'workplace', id: 'attendance' } }, peek); } catch (e) { console.error('[workplace remind]', e.message); }
    }
    db.prepare("DELETE FROM workplace_remind_log WHERE sent_at < datetime('now','-45 days')").run();
  }
  return { ok: true, day, hm, sent };
}
let remindTimer = null;
function startAttendanceReminders() {
  if (remindTimer || process.env.WORKPLACE_REMINDERS === '0' || process.env.REMINDERS_ENABLED === '0') return;
  const tick = () => { try { runAttendanceReminders(); } catch (e) { console.error('[workplace remind]', e.message); } };
  remindTimer = setInterval(tick, 60000); remindTimer.unref();
  setTimeout(tick, 30000).unref();
}

// ---------------------------------------------------------------- V5.3 · Trợ lý AI (server/assistant-v53.js)
/** Tóm tắt ngày công / nghỉ / phép năm còn lại của MỘT nhân sự cho trợ lý.
 *  Quyền giống trang Nơi làm việc: chỉ xem của chính mình; HCNS · BOD · Admin xem được người khác.
 *  Trả { denied } khi không đủ quyền (không ném lỗi để trợ lý trả lời lịch sự). */
export function assistantAttendance(viewer, targetId, month, testNow) {
  const now = clock(testNow ? { body: { testNow } } : undefined), cfg = getConfig();
  const id = Number(targetId || viewer.id);
  if (id !== viewer.id && !isManager(viewer)) return { denied: 'Theo quy định, anh/chị chỉ xem được ngày công và phép của chính mình (HCNS, Ban giám đốc, Admin mới xem được của người khác).' };
  const u = userRow(id);
  if (!u) return { denied: 'Không tìm thấy nhân sự.' };
  const m = MONTH_RE.test(month || '') ? month : now.day.slice(0, 7);
  const s = summarize(dayMap(u, m, now.day, cfg));
  const year = m.slice(0, 4);
  const used = db.prepare("SELECT COALESCE(SUM(days),0) n FROM workplace_requests WHERE user_id=? AND type='leave' AND subtype='annual' AND status IN ('approved','pending','need_info') AND substr(start_date,1,4)=?").get(id, year).n;
  const pending = db.prepare("SELECT type, subtype, start_date, end_date, days FROM workplace_requests WHERE user_id=? AND status IN ('pending','need_info') ORDER BY start_date LIMIT 10").all(id)
    .map(r => ({ loai: r.type === 'leave' ? (LEAVE_TYPES[r.subtype]?.label || 'Nghỉ') : (TYPES[r.type] || r.type), tu: r.start_date || '', den: r.end_date || r.start_date || '', so_ngay: r.days || 0 }));
  const total = Number(cfg.annualLeave) || 0, u2 = Math.round(used * 10) / 10;
  return { person: { id: u.id, name: u.name }, month: m, today: now.day, summary: s, annual: { year, total, used: u2, left: Math.max(0, Math.round((total - u2) * 10) / 10) }, pending };
}
