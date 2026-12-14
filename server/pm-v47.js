// Goku CRM V4.7 · Quản lý dự án dạng "base" (như Lark Base của Goku)
//  - Sprint tuần tự sinh theo năm (cấu hình ngày bắt đầu), trạng thái tự tính theo ngày
//  - Hồ sơ nhân sự (Employee Masterdata) & Team gắn với tài khoản thật, Level Baseline theo LEVEL_BASELINE
//  - Nhắc hạn task / dự án sắp đến hạn & quá hạn cho người thực hiện + PM (hộp thông báo + đẩy)
//  - Nhật ký trao đổi theo dự án (bảng SQL riêng)
// Dữ liệu mới nằm trong bảng SQL riêng – không đụng tới khối kv của dự án / epic / task.
import { db, audit } from './db.js';
import { getKey } from './state.js';
import { notifyUsers } from './push.js';
import { makeScope } from './scope.js';
import { LEVEL_BASELINE, LEVELS, PM_MANAGER_ROLES, REMINDER_DEFAULTS, SPRINT_DEFAULTS, weeklySprints, withStatus, dueReminders } from './pm.js';

db.exec(`
CREATE TABLE IF NOT EXISTS pm47_config (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS pm47_profiles (user_id INTEGER PRIMARY KEY, data TEXT NOT NULL, updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS pm47_teams (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS pm47_reminder_log (k TEXT PRIMARY KEY, user_id INTEGER, sent_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS pm47_activity (id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL, user_id INTEGER, user_name TEXT, kind TEXT NOT NULL DEFAULT 'comment', text TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS pm47_activity_p ON pm47_activity(project_id, id DESC);
`);

const vnNow = () => new Date(Date.now() + 7 * 3600e3);
const vnDay = (d = vnNow()) => d.toISOString().slice(0, 10);
const vnTime = (d = vnNow()) => d.toISOString().slice(11, 16);
const list = v => Array.isArray(v) ? v : [];
const norm = v => String(v ?? '').trim().toLowerCase();
const isMe = (u, v) => !!v && [norm(u.name), norm(u.username), String(u.id)].includes(norm(v));
const str = (v, n = 120) => String(v ?? '').trim().slice(0, n);
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const parse = s => { try { return JSON.parse(s); } catch { return {}; } };

// ---------------- cấu hình ----------------
function cfgGet(k, def) { const r = db.prepare('SELECT v FROM pm47_config WHERE k=?').get(k); return r ? { ...def, ...parse(r.v) } : { ...def }; }
function cfgSet(k, v, by) { db.prepare("INSERT INTO pm47_config(k,v,updated_by,updated_at) VALUES(?,?,?,datetime('now')) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_by=excluded.updated_by, updated_at=excluded.updated_at").run(k, JSON.stringify(v), by || ''); }
// V5.2: nhắc hạn task chỉ gửi người được giao. Cấu hình đã lưu từ bản cũ (mặc định cũ gửi cả PM) được chuyển 1 lần sang notifyPM = false;
// sau đó Admin vẫn bật lại được trong "Lịch nhắc hệ thống" nếu muốn PM nhận bản sao.
try {
  if (!db.prepare("SELECT 1 FROM pm47_config WHERE k='migr.v52.assigneeOnly'").get()) {
    const r = db.prepare("SELECT v FROM pm47_config WHERE k='reminders'").get();
    if (r) { const v = parse(r.v); v.notifyPM = false; cfgSet('reminders', v, 'v5.2'); }
    cfgSet('migr.v52.assigneeOnly', { at: new Date().toISOString() }, 'v5.2');
  }
} catch (e) { console.error('[pm v5.2] chuyển cấu hình nhắc hạn:', e.message); }
export const reminderConfig = () => cfgGet('reminders', REMINDER_DEFAULTS);
export const sprintConfig = () => { const c = cfgGet('sprints', {}); return { yearStart: { ...SPRINT_DEFAULTS.yearStart, ...(c.yearStart || {}) } }; };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export function cleanReminder(b = {}, partial = false) {
  const o = {};
  for (const k of ['enabled', 'dueToday', 'repeatOverdue', 'notifyAssignee', 'notifyPM', 'notifyLead', 'tasks', 'projects']) if (b[k] !== undefined) o[k] = !!b[k];
  if (b.time !== undefined) { if (!HHMM.test(String(b.time))) throw err('Giờ nhắc phải dạng HH:MM.'); o.time = String(b.time); }
  if (b.daysBefore !== undefined) { const n = Number(b.daysBefore); if (!Number.isInteger(n) || n < 0 || n > 30) throw err('Số ngày nhắc trước hạn từ 0 đến 30.'); o.daysBefore = n; }
  if (b.overdueEvery !== undefined) { const n = Number(b.overdueEvery); if (!Number.isInteger(n) || n < 1 || n > 30) throw err('Chu kỳ nhắc quá hạn từ 1 đến 30 ngày.'); o.overdueEvery = n; }
  return partial ? o : { ...REMINDER_DEFAULTS, ...o };
}

// ---------------- quyền ----------------
const levelOf = u => u.role === 'admin' ? 'all' : makeScope(u, getKey).level('projects');
/** Admin hoặc vai trò quản lý dự án (phạm vi phòng / toàn bộ): sửa cấu hình hệ thống */
export const canAdminPm = u => !!u && (u.role === 'admin' || (PM_MANAGER_ROLES.includes(u.role) && ['team', 'all'].includes(levelOf(u))));
/** Admin / quản lý / PM (hoặc Lead sản xuất) của ít nhất một dự án: bổ sung hồ sơ nhân sự, team */
export const canEditPeople = u => canAdminPm(u) || list(getKey('projects')).some(p => isMe(u, p.pm) || isMe(u, p.productionLead));

// ---------------- nhân sự & team ----------------
const PROFILE_FIELDS = ['code', 'department', 'position', 'directManager', 'level', 'minCapability', 'targetPoint', 'note'];
function profiles() { return new Map(db.prepare('SELECT user_id, data FROM pm47_profiles').all().map(r => [r.user_id, parse(r.data)])); }
export function people() {
  const pf = profiles();
  return db.prepare('SELECT id, username, name, role, gender, team, title, level, prod_team, active FROM users WHERE active=1 ORDER BY name').all().map(u => {
    const p = pf.get(u.id) || {};
    const level = p.level || u.level || '';
    return { id: u.id, username: u.username, name: u.name, role: u.role, gender: u.gender || '', code: p.code || '', department: p.department || u.prod_team || '', position: p.position || u.title || '',
      directManager: p.directManager || '', level, baseline: LEVEL_BASELINE[level] || 0, minCapability: p.minCapability ?? '', targetPoint: p.targetPoint ?? '', note: p.note || '', salesTeam: u.team || '' };
  });
}
export function teams() {
  const rows = db.prepare('SELECT id, data FROM pm47_teams').all().map(r => ({ id: r.id, ...parse(r.data) }));
  return rows.sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || String(a.name).localeCompare(String(b.name)));
}
function savePerson(id, b, by) {
  const u = db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(Number(id));
  if (!u) throw err('Không tìm thấy nhân sự.', 404);
  const cur = profiles().get(u.id) || {};
  const next = { ...cur };
  for (const k of PROFILE_FIELDS) if (b[k] !== undefined) next[k] = k === 'note' ? str(b[k], 500) : str(b[k]);
  if (next.level && !LEVEL_BASELINE[next.level]) throw err('Cấp bậc không hợp lệ.');
  for (const k of ['minCapability', 'targetPoint']) if (next[k] !== '' && next[k] !== undefined && !(Number(next[k]) >= 0)) throw err('Điểm phải là số ≥ 0.');
  for (const k of ['minCapability', 'targetPoint']) if (next[k] !== '' && next[k] !== undefined) next[k] = Number(next[k]);
  if (next.code && db.prepare('SELECT user_id, data FROM pm47_profiles WHERE user_id<>?').all(u.id).some(r => norm(parse(r.data).code) === norm(next.code))) throw err('Mã NV đã dùng cho nhân sự khác.');
  db.prepare("INSERT INTO pm47_profiles(user_id,data,updated_by,updated_at) VALUES(?,?,?,datetime('now')) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data, updated_by=excluded.updated_by, updated_at=excluded.updated_at").run(u.id, JSON.stringify(next), by);
  // giữ đồng bộ với Cấu hình → Nhân sự (cấp bậc, team sản xuất dùng ở báo cáo năng lực cũ)
  if (b.level !== undefined) db.prepare('UPDATE users SET level=? WHERE id=?').run(next.level || '', u.id);
  if (b.department !== undefined) db.prepare('UPDATE users SET prod_team=? WHERE id=?').run(str(next.department, 40), u.id);
  audit(by, 'pm47', 'person', u.id, Object.keys(b).join(','));
  return people().find(p => p.id === u.id);
}
function saveTeam(id, b, by) {
  if (!/^[A-Za-z0-9_-]{1,60}$/.test(id)) throw err('Mã team không hợp lệ.');
  const name = str(b.name, 60); if (!name) throw err('Nhập tên team.');
  const cur = db.prepare('SELECT data FROM pm47_teams WHERE id=?').get(id);
  const t = { ...(cur ? parse(cur.data) : {}), name, department: str(b.department, 60), manager: str(b.manager, 80), group: str(b.group, 120), color: /^[a-z]{3,10}$/.test(b.color || '') ? b.color : 'blue', order: Number.isFinite(Number(b.order)) ? Number(b.order) : 99 };
  if (teams().some(x => x.id !== id && norm(x.name) === norm(name))) throw err('Đã có team trùng tên.');
  db.prepare("INSERT INTO pm47_teams(id,data,updated_by,updated_at) VALUES(?,?,?,datetime('now')) ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_by=excluded.updated_by, updated_at=excluded.updated_at").run(id, JSON.stringify(t), by);
  audit(by, 'pm47', 'team', id, name);
  return { id, ...t };
}

// ---------------- sprint ----------------
export function sprints(today = vnDay()) {
  const y = Number(today.slice(0, 4)), cfg = sprintConfig();
  return withStatus([...weeklySprints(y - 1, cfg), ...weeklySprints(y, cfg), ...weeklySprints(y + 1, cfg)], today);
}

// ---------------- nhắc hạn ----------------
const fmt = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
const whenText = d => d < 0 ? `quá hạn ${-d} ngày` : d === 0 ? 'đến hạn hôm nay' : d === 1 ? 'đến hạn ngày mai' : `còn ${d} ngày`;
/** Gửi nhắc hạn: mỗi người một thông báo gộp (hộp thông báo + đẩy), không gửi lặp trong cùng ngày. */
export function runPmReminders({ day = vnDay(), time = vnTime(), dry = false } = {}) {
  const users = db.prepare('SELECT id, name, username, role FROM users WHERE active=1').all();
  const map = dueReminders({ projects: list(getKey('projects')), epics: list(getKey('pmEpics')), tasks: list(getKey('pmTasks')), users, cfg: reminderConfig(), today: day, time });
  const seen = db.prepare('SELECT 1 FROM pm47_reminder_log WHERE k=?'), log = db.prepare('INSERT OR IGNORE INTO pm47_reminder_log(k,user_id) VALUES(?,?)');
  const result = [];
  for (const [uid, items0] of map) {
    const items = items0.filter(it => !seen.get(`${day}|${uid}|${it.kind}:${it.id}`));
    if (!items.length) continue;
    const late = items.filter(i => i.diff < 0).length, soon = items.length - late;
    const title = late ? `⚠ ${late} việc dự án quá hạn${soon ? ` · ${soon} sắp đến hạn` : ''}` : `⏰ ${soon} việc dự án sắp đến hạn`;
    // V5.1: ghi rõ cấp (Dự án / User Story / Task) – User Story cũng có hạn và được nhắc như Task
    const lines = items.slice(0, 4).map(i => `• ${i.kind === 'project' ? 'Dự án ' : i.kind === 'us' ? 'User Story ' : 'Task '}${str(i.title, 60)}${i.code ? ` (${i.code})` : ''} – ${whenText(i.diff)} (${fmt(i.due)})${i.role === 'pm' && i.kind !== 'project' ? ' · anh/chị là PM' : ''}`);
    const body = lines.join('\n') + (items.length > 4 ? `\n… và ${items.length - 4} việc khác` : '');
    const first = items[0];
    result.push({ userId: uid, items: items.map(({ kind, id, title, diff, due, role }) => ({ kind, id, title, diff, due, role })) });
    if (dry) continue;
    notifyUsers([uid], 'task_assigned', { title, body, url: '/#projects', tag: `pm47-due-${day}-${time.slice(0, 2)}`, ref: first.kind !== 'project' ? { type: 'pmTask', id: first.id } : { type: 'project', id: first.id }, urgency: late ? 'high' : 'normal' }, getKey);
    for (const it of items) log.run(`${day}|${uid}|${it.kind}:${it.id}`, uid);
  }
  if (!dry) db.prepare("DELETE FROM pm47_reminder_log WHERE sent_at < datetime('now','-45 days')").run();
  return { ok: true, day, time, users: result.length, sent: result.reduce((n, r) => n + r.items.length, 0), result };
}
let timer = null;
export function startPmReminderScheduler() {
  if (timer || process.env.REMINDERS_ENABLED === '0' || process.env.PM47_REMINDERS === '0') return;
  const tick = () => { try { runPmReminders(); } catch (e) { console.error('[pm47 reminders]', e.message); } };
  timer = setInterval(tick, 5 * 60000); timer.unref(); // 5 phút/lần: mục đã nhắc trong ngày được ghi sổ nên không gửi lặp
  setTimeout(tick, 25000).unref();
}

// ---------------- hoạt động dự án ----------------
function projectFor(user, pid) {
  const p = list(getKey('projects')).find(x => String(x.id) === String(pid));
  if (!p) throw err('Không tìm thấy dự án.', 404);
  if (user.role !== 'admin' && !makeScope(user, getKey).canSee('projects', p)) throw err('Dự án ngoài phạm vi của anh/chị.', 403);
  return p;
}

export function mount(app, h) {
  const { wrap, requireAuth } = h;
  app.get('/api/pm47/meta', requireAuth, wrap(req => ({ ok: true, today: vnDay(), config: { reminders: reminderConfig(), sprints: sprintConfig() }, sprints: sprints(), people: people(), teams: teams(),
    levels: LEVELS, baseline: LEVEL_BASELINE, can: { admin: canAdminPm(req.user), people: canEditPeople(req.user) } })));
  app.get('/api/pm47/sprints', requireAuth, wrap(req => { const y = Number(req.query.year) || Number(vnDay().slice(0, 4)); return { ok: true, sprints: withStatus(weeklySprints(y, sprintConfig()), /^\d{4}-\d{2}-\d{2}$/.test(req.query.today || '') ? req.query.today : vnDay()) }; }));
  app.put('/api/pm47/config', requireAuth, wrap(req => {
    if (!canAdminPm(req.user)) throw err('Chỉ Admin hoặc quản lý dự án được đổi cài đặt hệ thống.', 403);
    const b = req.body || {};
    if (b.reminders) cfgSet('reminders', cleanReminder(b.reminders), req.user.username);
    if (b.sprints) {
      const ys = {};
      for (const [y, d] of Object.entries(b.sprints.yearStart || {})) { if (!/^\d{4}$/.test(y) || !/^\d{4}-\d{2}-\d{2}$/.test(d) || d.slice(0, 4) !== y) throw err('Ngày bắt đầu Sprint phải nằm trong năm tương ứng.'); ys[y] = d; }
      cfgSet('sprints', { yearStart: ys }, req.user.username);
    }
    audit(req.user.username, 'pm47', 'config', '', Object.keys(b).join(','));
    return { ok: true, config: { reminders: reminderConfig(), sprints: sprintConfig() }, sprints: sprints() };
  }));
  app.put('/api/pm47/people/:id', requireAuth, wrap(req => {
    if (!canEditPeople(req.user)) throw err('Chỉ Admin hoặc PM được cập nhật hồ sơ nhân sự.', 403);
    return { ok: true, person: savePerson(req.params.id, req.body || {}, req.user.username) };
  }));
  app.put('/api/pm47/teams/:id', requireAuth, wrap(req => {
    if (!canEditPeople(req.user)) throw err('Chỉ Admin hoặc PM được cập nhật team.', 403);
    return { ok: true, team: saveTeam(String(req.params.id), req.body || {}, req.user.username), teams: teams() };
  }));
  app.delete('/api/pm47/teams/:id', requireAuth, wrap(req => {
    if (!canAdminPm(req.user)) throw err('Chỉ Admin hoặc quản lý dự án được xoá team.', 403);
    db.prepare('DELETE FROM pm47_teams WHERE id=?').run(String(req.params.id)); audit(req.user.username, 'pm47', 'team-del', req.params.id);
    return { ok: true, teams: teams() };
  }));
  app.get('/api/pm47/activity/:pid', requireAuth, wrap(req => {
    projectFor(req.user, req.params.pid);
    return { ok: true, items: db.prepare('SELECT id, user_id userId, user_name userName, kind, text, created_at createdAt FROM pm47_activity WHERE project_id=? ORDER BY id DESC LIMIT 200').all(String(req.params.pid)) };
  }));
  app.post('/api/pm47/activity/:pid', requireAuth, wrap(req => {
    const p = projectFor(req.user, req.params.pid);
    const text = str(req.body?.text, 2000); if (!text) throw err('Nhập nội dung.');
    const r = db.prepare('INSERT INTO pm47_activity(project_id,user_id,user_name,kind,text) VALUES(?,?,?,?,?)').run(String(p.id), req.user.id, req.user.name, 'comment', text);
    // báo PM / Lead / thành viên có trong dự án (trừ người viết)
    const users = db.prepare('SELECT id, name, username FROM users WHERE active=1').all();
    const ids = users.filter(u => u.id !== req.user.id && (isMe(u, p.pm) || isMe(u, p.productionLead) || list(p.members).some(m => isMe(u, m)))).map(u => u.id);
    if (ids.length) notifyUsers(ids, 'task_assigned', { title: `💬 ${req.user.name} · ${str(p.name, 60)}`, body: text.slice(0, 200), url: '/#projects', tag: 'pm47-act-' + p.id, ref: { type: 'project', id: p.id } }, getKey);
    return { ok: true, id: Number(r.lastInsertRowid) };
  }));
  app.post('/api/pm47/reminders/run', requireAuth, wrap(req => {
    if (!canAdminPm(req.user)) throw err('Chỉ Admin hoặc quản lý dự án.', 403);
    const b = req.body || {};
    return runPmReminders({ day: /^\d{4}-\d{2}-\d{2}$/.test(b.day || '') ? b.day : vnDay(), time: HHMM.test(b.time || '') ? b.time : vnTime(), dry: !!b.dry });
  }));
  app.get('/api/pm47/reminders/mine', requireAuth, wrap(req => {
    const users = db.prepare('SELECT id, name, username, role FROM users WHERE id=?').all(req.user.id);
    const m = dueReminders({ projects: list(getKey('projects')), epics: list(getKey('pmEpics')), tasks: list(getKey('pmTasks')), users, cfg: reminderConfig(), today: vnDay(), time: '23:59' });
    return { ok: true, items: m.get(req.user.id) || [] };
  }));
  startPmReminderScheduler();
}
