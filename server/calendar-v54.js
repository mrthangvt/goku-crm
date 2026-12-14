// Goku CRM V5.4 · Lịch công ty – Đặt phòng họp
// - Danh mục địa điểm + phòng họp (bảng SQL riêng). Chỉ Admin, HCNS (hr), Ban giám đốc (bod) thêm / sửa / ngưng.
// - Mọi tài khoản đặt phòng. Máy chủ kiểm tra TRÙNG PHÒNG trong một giao dịch (BEGIN IMMEDIATE) → 409, không bỏ qua được.
//   Phòng loại "online" (link Google Meet / Zoom…) không chặn trùng phòng (là phòng ảo, nhiều cuộc họp có thể dùng chung
//   – nếu cần chặn, tạo mỗi tài khoản Zoom/Meet là một phòng loại khác "online").
// - Người tham gia trùng cuộc họp khác / đang nghỉ (đơn nghỉ · công tác · vắng mặt đã duyệt ở Nơi làm việc, ngày lễ) /
//   bận (sự kiện Lịch công ty của họ trùng giờ, trạng thái "Đang bận / Nghỉ phép" hôm nay) → CẢNH BÁO (409 needConfirm);
//   người đặt gửi lại với confirm=true để lưu bỏ qua cảnh báo.
// - Thông báo (event 'meeting'): được mời / đổi giờ – phòng / huỷ / bị gỡ khỏi cuộc họp.
// - Nhắc trước X phút: bộ lập lịch mỗi phút (giờ VN) gửi cho người đặt + người tham gia (trừ người từ chối), ĐÚNG 1 LẦN
//   (cột reminded_at; đổi giờ → nhắc lại theo giờ mới).
// - Sửa / huỷ: người đặt, Admin, HCNS. Người tham gia có thể "Tham gia / Từ chối".
// - Chỉ THÊM bảng mới (cài đè lên bản cũ không cần cấu hình lại).
import { db, audit } from './db.js';
import { peek } from './state.js';
import { notifyUsers } from './push.js';
import { LEAVE_TYPES } from './workplace.js';
import { mount as mountMail57 } from './mail-v57.js'; // V5.7: trang Email (CRM làm trung tâm, Zoho Mail)

db.exec(`
CREATE TABLE IF NOT EXISTS calendar_locations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, address TEXT DEFAULT '', note TEXT DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);
CREATE TABLE IF NOT EXISTS calendar_rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, location_id INTEGER, kind TEXT NOT NULL DEFAULT 'small',
  capacity INTEGER NOT NULL DEFAULT 0, equipment TEXT DEFAULT '', color TEXT DEFAULT '#315be8',
  link TEXT DEFAULT '', note TEXT DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);
CREATE TABLE IF NOT EXISTS calendar_bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  day TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL,
  content TEXT DEFAULT '', link TEXT DEFAULT '',
  remind_min INTEGER NOT NULL DEFAULT 15,
  series_id TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_by INTEGER NOT NULL, created_name TEXT DEFAULT '',
  reminded_at TEXT,
  cancelled_by TEXT DEFAULT '', cancelled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);
CREATE INDEX IF NOT EXISTS calendar_bk_room_day ON calendar_bookings(room_id, day, status);
CREATE INDEX IF NOT EXISTS calendar_bk_day ON calendar_bookings(day, status);
CREATE TABLE IF NOT EXISTS calendar_booking_attendees (
  booking_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  response TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (booking_id, user_id)
);
CREATE INDEX IF NOT EXISTS calendar_att_user ON calendar_booking_attendees(user_id);
`);

// ---------------------------------------------------------------- hằng số & tiện ích
export const MANAGERS = ['admin', 'hr', 'bod'];     // sửa danh mục phòng họp / địa điểm
const EDITORS = ['admin', 'hr'];                     // sửa / huỷ cuộc họp của người khác
export const KINDS = { small: 'Phòng họp nhỏ', large: 'Phòng họp lớn', guest: 'Phòng tiếp khách', training: 'Phòng đào tạo', online: 'Họp trực tuyến (Meet / Zoom)' };
export const REMIND_OPTIONS = [0, 5, 10, 15, 30, 60];
const PRESENCE_BUSY = { busy: 'Đang để trạng thái "Đang bận"', leave: 'Đang để trạng thái "Nghỉ phép"', meeting: 'Đang để trạng thái "Đang họp"' };
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/, HM_RE = /^([01]\d|2[0-3]):[0-5]\d$/, COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const fail = (msg, status = 400, extra = {}) => Object.assign(new Error(msg), { status, ...extra });
const str = (v, n = 500) => String(v ?? '').trim().slice(0, n);
const norm = v => String(v ?? '').trim().toLowerCase();
const hm = s => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const dm = d => d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '';
const addDays = (day, n) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const overlap = (a1, a2, b1, b2) => a1 < b2 && b1 < a2;
const roomLabel = n => /^ph[oòóỏõọ]ng\b/i.test(String(n || '').trim()) ? String(n).trim() : 'Phòng ' + n;
const safeLink = v => { const s = str(v, 500); return !s || /^https?:\/\/[^\s<>"']+$/i.test(s) ? s : null; };

// Giờ Việt Nam (UTC+7). Kiểm thử: CALENDAR_TEST_CLOCK=1 cho phép truyền testNow (KHÔNG bật trên máy chủ thật).
function clock(req) {
  let t = Date.now();
  if (process.env.CALENDAR_TEST_CLOCK === '1') { const x = Date.parse(req?.body?.testNow || req?.query?.testNow || ''); if (Number.isFinite(x)) t = x; }
  const v = new Date(t + 7 * 3600e3).toISOString();
  return { ms: t, day: v.slice(0, 10), hm: v.slice(11, 16) };
}
const startMs = b => Date.parse(`${b.day}T${b.start}:00+07:00`);

function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
}
const userRow = id => db.prepare('SELECT * FROM users WHERE id=?').get(Number(id));
const usersMap = () => new Map(db.prepare('SELECT id, name, role, active, presence, avatar FROM users').all().map(u => [u.id, u]));
function notify(ids, payload) {
  const list = [...new Set(ids.map(Number))].filter(Boolean);
  if (!list.length) return;
  try { notifyUsers(list, 'meeting', payload, peek); } catch (e) { console.error('[calendar notify]', e.message); }
}
function assistantName() { try { return String(peek('assistantName') || 'Goku Bell').slice(0, 40); } catch { return 'Goku Bell'; } }

// ---------------------------------------------------------------- danh mục
const locOut = l => ({ id: l.id, name: l.name, address: l.address || '', note: l.note || '', active: !!l.active, sort: l.sort });
const roomOut = (r, locs) => { const l = locs?.get(r.location_id); return { id: r.id, name: r.name, locationId: r.location_id || null, locationName: l?.name || '', locationAddress: l?.address || '', kind: r.kind, kindLabel: KINDS[r.kind] || r.kind, capacity: r.capacity || 0, equipment: r.equipment || '', color: r.color || '#315be8', link: r.link || '', note: r.note || '', active: !!r.active, sort: r.sort }; };
function meta(user) {
  const locRows = db.prepare('SELECT * FROM calendar_locations ORDER BY active DESC, sort, id').all();
  const locs = new Map(locRows.map(l => [l.id, l]));
  return {
    ok: true, canManage: MANAGERS.includes(user.role), canEditAll: EDITORS.includes(user.role), kinds: KINDS, remindOptions: REMIND_OPTIONS,
    locations: locRows.map(locOut),
    rooms: db.prepare('SELECT * FROM calendar_rooms ORDER BY active DESC, sort, id').all().map(r => roomOut(r, locs))
  };
}
function requireManager(user) { if (!MANAGERS.includes(user.role)) throw fail('Chỉ Admin, Hành chính nhân sự hoặc Ban giám đốc được sửa danh mục phòng họp.', 403); }
function saveLocation(user, id, b) {
  requireManager(user);
  const name = str(b.name, 120); if (!name) throw fail('Nhập tên địa điểm.');
  const vals = [name, str(b.address, 300), str(b.note, 500), b.active === false ? 0 : 1, Number(b.sort) || 0];
  if (id) {
    if (!db.prepare('SELECT id FROM calendar_locations WHERE id=?').get(id)) throw fail('Không tìm thấy địa điểm.', 404);
    db.prepare("UPDATE calendar_locations SET name=?, address=?, note=?, active=?, sort=?, updated_at=datetime('now') WHERE id=?").run(...vals, id);
  } else id = Number(db.prepare('INSERT INTO calendar_locations(name,address,note,active,sort) VALUES(?,?,?,?,?)').run(...vals).lastInsertRowid);
  audit(user.username, 'calendar', 'location-save', id, name);
  return { ok: true, id, ...meta(user) };
}
function deleteLocation(user, id) {
  requireManager(user);
  if (db.prepare('SELECT id FROM calendar_rooms WHERE location_id=? LIMIT 1').get(id)) throw fail('Địa điểm đang có phòng họp – chuyển hoặc xoá các phòng trước (hoặc chọn "Ngưng dùng").', 409);
  db.prepare('DELETE FROM calendar_locations WHERE id=?').run(id);
  audit(user.username, 'calendar', 'location-delete', id);
  return { ok: true, ...meta(user) };
}
function saveRoom(user, id, b) {
  requireManager(user);
  const name = str(b.name, 120); if (!name) throw fail('Nhập tên phòng họp.');
  const kind = KINDS[b.kind] ? b.kind : 'small';
  const loc = b.locationId ? Number(b.locationId) : null;
  if (loc && !db.prepare('SELECT id FROM calendar_locations WHERE id=?').get(loc)) throw fail('Địa điểm không tồn tại.');
  const cap = Math.max(0, Math.min(5000, Math.round(Number(b.capacity) || 0)));
  const color = COLOR_RE.test(b.color || '') ? b.color : '#315be8';
  const link = safeLink(b.link); if (link === null) throw fail('Link họp trực tuyến phải bắt đầu bằng http:// hoặc https://');
  const vals = [name, loc, kind, cap, str(b.equipment, 300), color, link, str(b.note, 500), b.active === false ? 0 : 1, Number(b.sort) || 0];
  if (id) {
    if (!db.prepare('SELECT id FROM calendar_rooms WHERE id=?').get(id)) throw fail('Không tìm thấy phòng họp.', 404);
    db.prepare("UPDATE calendar_rooms SET name=?, location_id=?, kind=?, capacity=?, equipment=?, color=?, link=?, note=?, active=?, sort=?, updated_at=datetime('now') WHERE id=?").run(...vals, id);
  } else id = Number(db.prepare('INSERT INTO calendar_rooms(name,location_id,kind,capacity,equipment,color,link,note,active,sort) VALUES(?,?,?,?,?,?,?,?,?,?)').run(...vals).lastInsertRowid);
  audit(user.username, 'calendar', 'room-save', id, name);
  return { ok: true, id, ...meta(user) };
}
function deleteRoom(user, id) {
  requireManager(user);
  const r = db.prepare('SELECT * FROM calendar_rooms WHERE id=?').get(id); if (!r) throw fail('Không tìm thấy phòng họp.', 404);
  // Đã có lịch đặt → chỉ ngưng dùng (giữ lịch sử)
  if (db.prepare('SELECT id FROM calendar_bookings WHERE room_id=? LIMIT 1').get(id)) {
    db.prepare("UPDATE calendar_rooms SET active=0, updated_at=datetime('now') WHERE id=?").run(id);
    audit(user.username, 'calendar', 'room-disable', id, r.name);
    return { ok: true, disabled: true, message: 'Phòng đã có lịch đặt nên được chuyển sang "Ngưng dùng" thay vì xoá.', ...meta(user) };
  }
  db.prepare('DELETE FROM calendar_rooms WHERE id=?').run(id);
  audit(user.username, 'calendar', 'room-delete', id, r.name);
  return { ok: true, ...meta(user) };
}

// ---------------------------------------------------------------- kiểm tra trùng
function roomConflicts(room, slots, excludeIds = []) {
  if (!room || room.kind === 'online') return [];
  const out = [];
  const q = db.prepare(`SELECT b.*, u.name uname FROM calendar_bookings b LEFT JOIN users u ON u.id=b.created_by WHERE b.room_id=? AND b.day=? AND b.status='active' AND b.start<? AND b.end>?`);
  for (const s of slots) for (const b of q.all(room.id, s.day, s.end, s.start)) {
    if (excludeIds.includes(b.id)) continue;
    out.push({ id: b.id, day: b.day, start: b.start, end: b.end, title: b.title, by: b.uname || b.created_name || '', message: `${roomLabel(room.name)} đã được ${b.uname || b.created_name || 'người khác'} đặt từ ${b.start} đến ${b.end} ngày ${dm(b.day)} («${b.title}»).` });
  }
  return out;
}
function leaveWindow(r) { return r.half === 'am' ? ['00:00', '12:00'] : r.half === 'pm' ? ['12:00', '24:00'] : ['00:00', '24:00']; }
function leaveReason(r) {
  const half = r.half === 'am' ? ' buổi sáng' : r.half === 'pm' ? ' buổi chiều' : '';
  if (r.type === 'leave') return `Đang nghỉ (${LEAVE_TYPES[r.subtype]?.label || 'Nghỉ phép'}${half})`;
  if (r.type === 'trip') return `Đi công tác${r.place ? ' tại ' + r.place : ''}`;
  return `Vắng mặt${half}`;
}
/** Danh sách cảnh báo cho từng người: [{ userId, name, reasons: [{ kind, text }] }] */
export function attendeeWarnings(userIds, slots, excludeIds = [], now = clock()) {
  const users = usersMap();
  const ids = [...new Set(userIds.map(Number))].filter(id => users.get(id)?.active);
  if (!ids.length || !slots.length) return [];
  const res = new Map(ids.map(id => [id, []]));
  const add = (id, kind, text) => { const l = res.get(id); if (l && !l.some(x => x.text === text)) l.push({ kind, text }); };
  const ph = ids.map(() => '?').join(',');
  const cal = Array.isArray(peek('v23Calendar')) ? peek('v23Calendar') : [];
  let reqTable = true;
  for (const s of slots) {
    // 1) cuộc họp khác (là người đặt hoặc người tham gia chưa từ chối)
    const rows = db.prepare(`SELECT b.*, r.name rname, r.kind rkind FROM calendar_bookings b LEFT JOIN calendar_rooms r ON r.id=b.room_id WHERE b.day=? AND b.status='active' AND b.start<? AND b.end>?`).all(s.day, s.end, s.start);
    for (const b of rows) {
      if (excludeIds.includes(b.id)) continue;
      const att = db.prepare(`SELECT user_id FROM calendar_booking_attendees WHERE booking_id=? AND response<>'declined' AND user_id IN (${ph})`).all(b.id, ...ids).map(a => a.user_id);
      if (ids.includes(b.created_by)) att.push(b.created_by);
      for (const id of new Set(att)) add(id, 'meeting', `Trùng cuộc họp «${b.title}» ${b.start}–${b.end} ngày ${dm(b.day)}${b.rname ? ' (' + b.rname + ')' : ''}`);
    }
    // 2) đơn nghỉ / công tác / vắng mặt đã duyệt ở Nơi làm việc
    if (reqTable) {
      try {
        const reqs = db.prepare(`SELECT * FROM workplace_requests WHERE status IN ('approved','recorded') AND type IN ('leave','trip','absence') AND start_date<=? AND COALESCE(NULLIF(end_date,''),start_date)>=? AND user_id IN (${ph})`).all(s.day, s.day, ...ids);
        for (const r of reqs) { const [a, b] = leaveWindow(r); if (overlap(s.start, s.end, a, b)) add(r.user_id, r.type === 'trip' ? 'trip' : 'leave', leaveReason(r)); }
      } catch { reqTable = false; }
      // ngày nghỉ lễ do HCNS khai báo (V5.4 – Nơi làm việc)
      try { for (const h of db.prepare('SELECT name FROM workplace_holidays WHERE start_date<=? AND end_date>=?').all(s.day, s.day)) for (const uid of ids) add(uid, 'holiday', `Nghỉ lễ: ${h.name}`); } catch {}
    }
    // 3) Lịch công ty: ngày lễ (áp dụng mọi người) + sự kiện của chính người đó trùng giờ
    for (const e of cal) {
      if (!e || !e.start || s.day < e.start || s.day > (e.end || e.start)) continue;
      const id = String(e.id || '');
      if (id.startsWith('wp_hol_') || e.kind === 'holiday' || e.category === 'holiday') { for (const uid of ids) add(uid, 'holiday', `Ngày nghỉ lễ: ${str(e.title, 80) || 'Ngày lễ'}`.replace('Ngày nghỉ lễ: Nghỉ lễ: ', 'Nghỉ lễ: ')); continue; }
      if (e.source === 'workplace' || id.startsWith('bk_')) continue; // đơn từ đã xét ở trên · cuộc họp đặt phòng đã xét ở (1)
      for (const uid of ids) {
        const u = users.get(uid); if (!u || norm(e.person) !== norm(u.name)) continue;
        if (e.category === 'leave') { add(uid, 'leave', `Đang nghỉ theo Lịch công ty: ${str(e.title, 80)}`); continue; }
        if (!HM_RE.test(e.time || '')) continue;
        const end = HM_RE.test(e.endTime || '') && e.endTime > e.time ? e.endTime : (() => { const m = Math.min(hm(e.time) + 60, 1439); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); })();
        if (overlap(s.start, s.end, e.time, end)) add(uid, 'busy', `Bận: ${str(e.title, 80)} lúc ${e.time} ngày ${dm(s.day)}`);
      }
    }
    // 4) Trạng thái hiện tại (chỉ khi họp trong hôm nay)
    if (s.day === now.day) for (const uid of ids) { const p = users.get(uid)?.presence; if (PRESENCE_BUSY[p]) add(uid, 'presence', PRESENCE_BUSY[p]); }
  }
  return ids.filter(id => res.get(id).length).map(id => ({ userId: id, name: users.get(id).name, reasons: res.get(id) }));
}

// ---------------------------------------------------------------- đặt phòng
function parseInput(b, now, { partial = null } = {}) {
  const base = partial || {};
  const o = {
    roomId: Number(b.roomId ?? base.room_id),
    title: str(b.title ?? base.title, 160),
    day: String(b.day ?? base.day ?? ''),
    start: String(b.start ?? base.start ?? ''),
    end: String(b.end ?? base.end ?? ''),
    content: str(b.content ?? base.content, 3000),
    link: safeLink(b.link ?? base.link),
    remindMin: b.remindMin === undefined ? (base.remind_min ?? 15) : Number(b.remindMin),
    attendees: Array.isArray(b.attendees) ? [...new Set(b.attendees.map(Number).filter(n => Number.isInteger(n) && n > 0))] : null,
    repeat: b.repeat === 'weekly' ? 'weekly' : '',
    repeatCount: Math.max(1, Math.min(12, Math.round(Number(b.repeatCount) || 1)))
  };
  if (!o.title) throw fail('Nhập tiêu đề cuộc họp.');
  if (!DAY_RE.test(o.day)) throw fail('Chọn ngày họp.');
  if (!HM_RE.test(o.start) || !HM_RE.test(o.end)) throw fail('Chọn giờ bắt đầu và kết thúc (HH:MM).');
  if (o.end <= o.start) throw fail('Giờ kết thúc phải sau giờ bắt đầu.');
  if (hm(o.end) - hm(o.start) > 12 * 60) throw fail('Một cuộc họp tối đa 12 giờ.');
  if (o.link === null) throw fail('Link họp phải bắt đầu bằng http:// hoặc https://');
  if (!REMIND_OPTIONS.includes(o.remindMin)) throw fail('Thời gian nhắc trước không hợp lệ.');
  if (`${o.day} ${o.end}` <= `${now.day} ${now.hm}`) throw fail('Không đặt phòng cho khung giờ đã qua.');
  if (o.day > addDays(now.day, 366)) throw fail('Chỉ đặt phòng trong vòng 1 năm tới.');
  if (o.attendees && o.attendees.length > 200) throw fail('Tối đa 200 người tham gia.');
  return o;
}
function roomFor(id, { forBooking = true } = {}) {
  const r = db.prepare('SELECT * FROM calendar_rooms WHERE id=?').get(Number(id));
  if (!r) throw fail('Chọn phòng họp.', 400);
  if (forBooking && !r.active) throw fail(`${roomLabel(r.name)} đang ngưng sử dụng.`, 400);
  return r;
}
const slotsOf = o => Array.from({ length: o.repeat === 'weekly' ? o.repeatCount : 1 }, (_, i) => ({ day: addDays(o.day, i * 7), start: o.start, end: o.end }));

function bookingOut(b, viewer, users, rooms) {
  const att = db.prepare('SELECT user_id, response FROM calendar_booking_attendees WHERE booking_id=? ORDER BY rowid').all(b.id);
  const r = rooms.get(b.room_id);
  const isIn = b.created_by === viewer.id || att.some(a => a.user_id === viewer.id);
  const full = isIn || MANAGERS.includes(viewer.role);
  return {
    id: b.id, roomId: b.room_id, roomName: r?.name || '', roomColor: r?.color || '#315be8', roomKind: r?.kind || '', locationName: r?.lname || '',
    title: b.title, day: b.day, start: b.start, end: b.end, status: b.status, seriesId: b.series_id || '',
    createdBy: b.created_by, createdName: users.get(b.created_by)?.name || b.created_name || '',
    attendees: att.map(a => ({ id: a.user_id, name: users.get(a.user_id)?.name || '', response: a.response || '' })),
    remindMin: b.remind_min, content: full ? b.content || '' : '', link: full ? (b.link || (r?.kind === 'online' ? r?.link || '' : '')) : '',
    mine: b.created_by === viewer.id, invited: att.some(a => a.user_id === viewer.id),
    myResponse: att.find(a => a.user_id === viewer.id)?.response || '',
    canEdit: b.status === 'active' && (b.created_by === viewer.id || EDITORS.includes(viewer.role))
  };
}
const roomsMap = () => new Map(db.prepare('SELECT r.*, l.name lname FROM calendar_rooms r LEFT JOIN calendar_locations l ON l.id=r.location_id').all().map(r => [r.id, r]));
function listBookings(viewer, from, to) {
  const users = usersMap(), rooms = roomsMap();
  return db.prepare("SELECT * FROM calendar_bookings WHERE status='active' AND day BETWEEN ? AND ? ORDER BY day, start, id").all(from, to).map(b => bookingOut(b, viewer, users, rooms));
}
function getBooking(viewer, id) {
  const b = db.prepare('SELECT * FROM calendar_bookings WHERE id=?').get(Number(id));
  if (!b) throw fail('Không tìm thấy cuộc họp.', 404);
  return bookingOut(b, viewer, usersMap(), roomsMap());
}
const when = b => `${b.start}–${b.end} ${dm(b.day)}`;
const invitePayload = (b, room, by, title = '📅 Mời họp') => ({ title: `${title}: «${b.title}»`, body: `${when(b)} · ${room.name} · do ${by} đặt`, url: '/#calendar/booking/' + b.id, tag: 'meeting-' + b.id, ref: { type: 'meeting', id: b.id } });

function check(user, b, now) {
  const o = parseInput(b, now);
  const room = roomFor(o.roomId);
  const ex = b.excludeId ? [Number(b.excludeId)] : [];
  const slots = slotsOf(o);
  return { ok: true, roomConflicts: roomConflicts(room, slots, ex), people: attendeeWarnings([...(o.attendees || []), ...(b.includeMe ? [user.id] : [])], slots, ex, now), online: room.kind === 'online' };
}
function createBooking(user, b, now) {
  const o = parseInput(b, now);
  const attendees = (o.attendees || []).filter(id => id !== user.id);
  const slots = slotsOf(o);
  const series = slots.length > 1 ? 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) : '';
  const ids = tx(() => {
    const room = roomFor(o.roomId);
    const rc = roomConflicts(room, slots);
    if (rc.length) throw fail(rc[0].message + (rc.length > 1 ? ` (và ${rc.length - 1} khung giờ khác bị trùng)` : ''), 409, { roomConflicts: rc });
    const warn = attendeeWarnings([...attendees, user.id], slots, [], now);
    if (warn.length && !b.confirm) throw fail('Một số người tham gia đang bận / nghỉ trong khung giờ này. Kiểm tra lại hoặc vẫn lưu.', 409, { needConfirm: true, people: warn });
    const ins = db.prepare('INSERT INTO calendar_bookings(room_id,title,day,start,end,content,link,remind_min,series_id,created_by,created_name) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
    const insA = db.prepare('INSERT OR IGNORE INTO calendar_booking_attendees(booking_id,user_id) VALUES(?,?)');
    const usersOk = new Set(db.prepare('SELECT id FROM users WHERE active=1').all().map(u => u.id));
    return slots.map(s => {
      const id = Number(ins.run(room.id, o.title, s.day, s.start, s.end, o.content, o.link, o.remindMin, series, user.id, user.name).lastInsertRowid);
      for (const a of attendees) if (usersOk.has(a)) insA.run(id, a);
      return id;
    });
  });
  const room = roomFor(o.roomId, { forBooking: false });
  const first = db.prepare('SELECT * FROM calendar_bookings WHERE id=?').get(ids[0]);
  const inv = invitePayload(first, room, user.name);
  if (ids.length > 1) inv.body += ` · lặp lại hằng tuần ${ids.length} buổi`;
  notify(db.prepare('SELECT user_id FROM calendar_booking_attendees WHERE booking_id=?').all(ids[0]).map(a => a.user_id), inv);
  audit(user.username, 'calendar', 'booking-create', ids.join(','), `${o.title} · ${room.name} · ${o.day} ${o.start}-${o.end}`);
  return { ok: true, ids, booking: getBooking(user, ids[0]) };
}
function canEdit(user, b) { return b.created_by === user.id || EDITORS.includes(user.role); }
function updateBooking(user, id, b, now) {
  const cur = db.prepare('SELECT * FROM calendar_bookings WHERE id=?').get(Number(id));
  if (!cur || cur.status !== 'active') throw fail('Không tìm thấy cuộc họp (có thể đã huỷ).', 404);
  if (!canEdit(user, cur)) throw fail('Chỉ người đặt phòng, Admin hoặc HCNS được sửa cuộc họp này.', 403);
  if (`${cur.day} ${cur.end}` <= `${now.day} ${now.hm}`) throw fail('Cuộc họp đã kết thúc, không sửa được.');
  const o = parseInput({ ...b, repeat: '' }, now, { partial: cur });
  const before = db.prepare('SELECT user_id FROM calendar_booking_attendees WHERE booking_id=?').all(cur.id).map(a => a.user_id);
  const attendees = o.attendees ? o.attendees.filter(x => x !== cur.created_by) : before;
  const slots = slotsOf(o);
  tx(() => {
    const room = roomFor(o.roomId, { forBooking: o.roomId !== cur.room_id });
    const rc = roomConflicts(room, slots, [cur.id]);
    if (rc.length) throw fail(rc[0].message, 409, { roomConflicts: rc });
    const warn = attendeeWarnings([...attendees, cur.created_by], slots, [cur.id], now);
    if (warn.length && !b.confirm) throw fail('Một số người tham gia đang bận / nghỉ trong khung giờ này. Kiểm tra lại hoặc vẫn lưu.', 409, { needConfirm: true, people: warn });
    const moved = o.day !== cur.day || o.start !== cur.start || o.end !== cur.end || o.remindMin !== cur.remind_min;
    db.prepare(`UPDATE calendar_bookings SET room_id=?, title=?, day=?, start=?, end=?, content=?, link=?, remind_min=?, reminded_at=${moved ? 'NULL' : 'reminded_at'}, updated_at=datetime('now') WHERE id=?`).run(room.id, o.title, o.day, o.start, o.end, o.content, o.link, o.remindMin, cur.id);
    const keep = new Set(attendees);
    for (const a of before) if (!keep.has(a)) db.prepare('DELETE FROM calendar_booking_attendees WHERE booking_id=? AND user_id=?').run(cur.id, a);
    const insA = db.prepare('INSERT OR IGNORE INTO calendar_booking_attendees(booking_id,user_id) VALUES(?,?)');
    const usersOk = new Set(db.prepare('SELECT id FROM users WHERE active=1').all().map(u => u.id));
    for (const a of attendees) if (usersOk.has(a)) insA.run(cur.id, a);
    // đổi giờ / phòng → mọi người trả lời lại
    if (moved || room.id !== cur.room_id) db.prepare("UPDATE calendar_booking_attendees SET response='' WHERE booking_id=?").run(cur.id);
  });
  const n = db.prepare('SELECT * FROM calendar_bookings WHERE id=?').get(cur.id);
  const room = roomFor(n.room_id, { forBooking: false });
  const after = db.prepare('SELECT user_id FROM calendar_booking_attendees WHERE booking_id=?').all(cur.id).map(a => a.user_id);
  const changed = n.day !== cur.day || n.start !== cur.start || n.end !== cur.end || n.room_id !== cur.room_id;
  const added = after.filter(a => !before.includes(a)), removed = before.filter(a => !after.includes(a));
  const others = x => x !== user.id;
  const ownerNotice = cur.created_by !== user.id ? [cur.created_by] : [];
  notify(added.filter(others), invitePayload(n, room, users1(n.created_by)));
  if (changed) notify([...after.filter(a => !added.includes(a)), ...ownerNotice].filter(others), { title: `🕑 Đổi lịch họp: «${n.title}»`, body: `Giờ mới ${when(n)} · ${room.name}${n.room_id !== cur.room_id ? ' (đổi phòng)' : ''} · trước đây ${when(cur)}`, url: '/#calendar/booking/' + n.id, tag: 'meeting-' + n.id, ref: { type: 'meeting', id: n.id } });
  notify(removed.filter(others), { title: `✕ Bạn không còn trong cuộc họp «${n.title}»`, body: `${when(n)} · ${room.name} · cập nhật bởi ${user.name}`, url: '/#calendar', tag: 'meeting-' + n.id, ref: { type: 'meeting', id: n.id } });
  audit(user.username, 'calendar', 'booking-update', cur.id, `${n.title} · ${room.name} · ${n.day} ${n.start}-${n.end}`);
  return { ok: true, booking: getBooking(user, cur.id) };
}
const users1 = id => userRow(id)?.name || '';
function cancelBooking(user, id, b, now) {
  const cur = db.prepare('SELECT * FROM calendar_bookings WHERE id=?').get(Number(id));
  if (!cur || cur.status !== 'active') throw fail('Không tìm thấy cuộc họp (có thể đã huỷ).', 404);
  if (!canEdit(user, cur)) throw fail('Chỉ người đặt phòng, Admin hoặc HCNS được huỷ cuộc họp này.', 403);
  // Huỷ cả chuỗi lặp lại: các buổi CHƯA diễn ra từ buổi này trở đi
  const list = b.series && cur.series_id
    ? db.prepare("SELECT * FROM calendar_bookings WHERE series_id=? AND status='active' AND day>=?").all(cur.series_id, cur.day).filter(x => `${x.day} ${x.end}` > `${now.day} ${now.hm}` || x.id === cur.id)
    : [cur];
  const reason = str(b.reason, 300);
  tx(() => { for (const x of list) db.prepare("UPDATE calendar_bookings SET status='cancelled', cancelled_by=?, cancelled_at=datetime('now'), updated_at=datetime('now') WHERE id=?").run(user.name, x.id); });
  const room = roomFor(cur.room_id, { forBooking: false });
  const att = db.prepare('SELECT user_id FROM calendar_booking_attendees WHERE booking_id=?').all(cur.id).map(a => a.user_id);
  notify([...att, cur.created_by].filter(x => x !== user.id), { title: `✕ Huỷ họp: «${cur.title}»`, body: `${when(cur)} · ${room.name}${list.length > 1 ? ` · huỷ ${list.length} buổi lặp lại` : ''} · huỷ bởi ${user.name}${reason ? ' – ' + reason : ''}`, url: '/#calendar', tag: 'meeting-' + cur.id, ref: { type: 'meeting', id: cur.id } });
  audit(user.username, 'calendar', 'booking-cancel', list.map(x => x.id).join(','), cur.title);
  return { ok: true, cancelled: list.map(x => x.id) };
}
function respond(user, id, b) {
  const cur = db.prepare('SELECT * FROM calendar_bookings WHERE id=?').get(Number(id));
  if (!cur || cur.status !== 'active') throw fail('Không tìm thấy cuộc họp.', 404);
  const resp = b.response === 'accepted' || b.response === 'declined' ? b.response : null;
  if (!resp) throw fail('Chọn Tham gia hoặc Từ chối.');
  const r = db.prepare('UPDATE calendar_booking_attendees SET response=? WHERE booking_id=? AND user_id=?').run(resp, cur.id, user.id);
  if (!r.changes) throw fail('Anh/chị không có trong danh sách mời của cuộc họp này.', 403);
  if (resp === 'declined' && cur.created_by !== user.id) notify([cur.created_by], { title: `🙅 ${user.name} từ chối họp «${cur.title}»`, body: `${when(cur)}${b.note ? ' · ' + str(b.note, 200) : ''}`, url: '/#calendar/booking/' + cur.id, tag: 'meeting-' + cur.id, ref: { type: 'meeting', id: cur.id } });
  return { ok: true, booking: getBooking(user, cur.id) };
}

// ---------------------------------------------------------------- nhắc trước X phút (đúng 1 lần)
export function runMeetingReminders(nowMs = Date.now()) {
  const now = clock({ body: { testNow: new Date(nowMs).toISOString() } });
  const t = process.env.CALENDAR_TEST_CLOCK === '1' ? nowMs : Date.now();
  const rows = db.prepare("SELECT * FROM calendar_bookings WHERE status='active' AND reminded_at IS NULL AND remind_min>0 AND day BETWEEN ? AND ?").all(addDays(now.day, -1), addDays(now.day, 1));
  let sent = 0;
  const name = assistantName();
  for (const b of rows) {
    const st = startMs(b);
    if (!(t >= st - b.remind_min * 60e3 && t < st)) continue;
    // đánh dấu trước khi gửi (chạy lại / nhiều tiến trình cũng không gửi trùng)
    const mark = db.prepare("UPDATE calendar_bookings SET reminded_at=datetime('now') WHERE id=? AND reminded_at IS NULL").run(b.id);
    if (!mark.changes) continue;
    const room = db.prepare('SELECT r.*, l.name lname FROM calendar_rooms r LEFT JOIN calendar_locations l ON l.id=r.location_id WHERE r.id=?').get(b.room_id) || { name: '' };
    const mins = Math.max(1, Math.round((st - t) / 60e3));
    const ids = db.prepare("SELECT user_id FROM calendar_booking_attendees WHERE booking_id=? AND response<>'declined'").all(b.id).map(a => a.user_id);
    notify([b.created_by, ...ids], { title: `🔔 ${name} nhắc: ${mins} phút nữa họp «${b.title}»`, body: `${b.start}–${b.end} tại ${room.kind === 'online' ? 'phòng trực tuyến ' + room.name : roomLabel(room.name)}${room.lname ? ' · ' + room.lname : ''}`, url: '/#calendar/booking/' + b.id, tag: 'meeting-remind-' + b.id, ref: { type: 'meeting', id: b.id } });
    sent++;
  }
  return sent;
}
let timer = null;
function startScheduler() {
  if (timer || process.env.REMINDERS_ENABLED === '0' || process.env.CALENDAR_REMINDERS === '0') return;
  timer = setInterval(() => { try { runMeetingReminders(); } catch (e) { console.error('[calendar reminders]', e.message); } }, 60e3);
  timer.unref?.();
}

// ---------------------------------------------------------------- API
export function mount(app, h) {
  const { requireAuth } = h;
  mountMail57(app, h); // V5.7
  const P = '/api/calendar54';
  // Giống wrap() chung nhưng giữ thêm chi tiết trùng phòng / cảnh báo người tham gia trong phản hồi lỗi
  const wrap = fn => async (req, res) => {
    try { const r = await fn(req, res); if (r !== undefined && !res.headersSent) res.json(r); }
    catch (e) {
      if (!e.status || e.status >= 500) console.error(`[${req.method} ${req.path}]`, e.message);
      if (!res.headersSent) res.status(e.status || 400).json({ ok: false, error: e.message, ...(e.roomConflicts ? { roomConflicts: e.roomConflicts } : {}), ...(e.people ? { people: e.people } : {}), ...(e.needConfirm ? { needConfirm: true } : {}) });
    }
  };
  app.get(P + '/meta', requireAuth, wrap(req => meta(req.user)));
  app.post(P + '/locations', requireAuth, wrap(req => saveLocation(req.user, 0, req.body || {})));
  app.put(P + '/locations/:id', requireAuth, wrap(req => saveLocation(req.user, Number(req.params.id), req.body || {})));
  app.delete(P + '/locations/:id', requireAuth, wrap(req => deleteLocation(req.user, Number(req.params.id))));
  app.post(P + '/rooms', requireAuth, wrap(req => saveRoom(req.user, 0, req.body || {})));
  app.put(P + '/rooms/:id', requireAuth, wrap(req => saveRoom(req.user, Number(req.params.id), req.body || {})));
  app.delete(P + '/rooms/:id', requireAuth, wrap(req => deleteRoom(req.user, Number(req.params.id))));
  app.get(P + '/bookings', requireAuth, wrap(req => {
    const now = clock(req);
    const from = DAY_RE.test(req.query.from || '') ? req.query.from : addDays(now.day, -7);
    const to = DAY_RE.test(req.query.to || '') && req.query.to >= from && req.query.to <= addDays(from, 120) ? req.query.to : addDays(from, 49);
    return { ok: true, from, to, today: now.day, bookings: listBookings(req.user, from, to) };
  }));
  app.get(P + '/bookings/:id', requireAuth, wrap(req => ({ ok: true, booking: getBooking(req.user, req.params.id) })));
  app.post(P + '/check', requireAuth, wrap(req => check(req.user, req.body || {}, clock(req))));
  app.post(P + '/bookings', requireAuth, wrap(req => createBooking(req.user, req.body || {}, clock(req))));
  app.put(P + '/bookings/:id', requireAuth, wrap(req => updateBooking(req.user, req.params.id, req.body || {}, clock(req))));
  app.post(P + '/bookings/:id/cancel', requireAuth, wrap(req => cancelBooking(req.user, req.params.id, req.body || {}, clock(req))));
  app.post(P + '/bookings/:id/respond', requireAuth, wrap(req => respond(req.user, req.params.id, req.body || {})));
  // Cuộc họp sắp tới của chính mình (trợ lý nhắc việc)
  app.get(P + '/mine', requireAuth, wrap(req => {
    const now = clock(req), users = usersMap(), rooms = roomsMap();
    const rows = db.prepare(`SELECT DISTINCT b.* FROM calendar_bookings b LEFT JOIN calendar_booking_attendees a ON a.booking_id=b.id AND a.user_id=? AND a.response<>'declined'
      WHERE b.status='active' AND b.day BETWEEN ? AND ? AND (b.created_by=? OR a.user_id IS NOT NULL) ORDER BY b.day, b.start LIMIT 50`).all(req.user.id, now.day, addDays(now.day, 7), req.user.id);
    return { ok: true, today: now.day, now: now.hm, bookings: rows.filter(b => `${b.day} ${b.end}` > `${now.day} ${now.hm}`).map(b => bookingOut(b, req.user, users, rooms)) };
  }));
  if (process.env.CALENDAR_TEST_CLOCK === '1') {
    app.post(P + '/_run-reminders', requireAuth, wrap(req => {
      if (req.user.role !== 'admin') throw fail('Không có quyền.', 403);
      return { ok: true, sent: runMeetingReminders(Date.parse(req.body?.testNow) || Date.now()) };
    }));
  }
  startScheduler();
}
