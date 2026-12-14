// Goku CRM V5.4 · Quản lý dự án
//  1. Thông báo HOÀN THÀNH theo cấp (Dự án / Epic / User Story / Task) cho người theo dõi dự án:
//     - mỗi dự án, mỗi người theo dõi có 4 công tắc mức; mặc định theo vai trò (Admin chỉnh mặc định toàn hệ thống);
//     - gửi qua hộp thông báo + đẩy (sự kiện "pm_done" – mỗi người tắt / bật trong cài đặt thông báo cá nhân);
//     - KHÔNG đăng vào nhóm chat dự án (giữ quyết định V5.1), người tự đánh dấu Done không nhận thông báo của chính mình;
//     - phát hiện ở MÁY CHỦ (onCommit: so trạng thái trước / sau), sổ ghi theo ngày chống gửi trùng khi lưu lại.
//  2. Ngày hoàn thành thực tế (trường có sẵn `actualFinish`) tự động:
//     - Epic: mọi US / Task con (trừ Huỷ) Done → actualFinish = ngày Done muộn nhất của con (đánh dấu actualFinishAuto);
//       nếu quy tắc chuyển trạng thái V5.1 cho phép (Chưa bắt đầu / Đang triển khai → Hoàn thành) thì Epic tự chuyển
//       "Hoàn thành" (autoCompleted, lịch sử ghi "Tự động"). Mở lại một việc → Epic tự quay về "Đang triển khai", xoá ngày tự động.
//     - Dự án: mọi Epic (trừ "Bỏ") kết thúc và việc không thuộc Epic đều Done → tự điền actualFinish (KHÔNG tự chuyển
//       giai đoạn: dự án "Hoàn thành" cần nghiệm thu với khách – giao diện gợi ý nút chuyển).
//     - Ngày người dùng tự nhập không bị ghi đè (sửa tay → bỏ cờ tự động).
//     - Khởi động: điền ngày cho Epic / Dự án đã xong mà chưa có ngày (không đổi bản ghi khác).
import { db, audit } from './db.js';
import { getKey, onCommit, serverUpdate } from './state.js';
import { notifyUsers } from './push.js';
import { makeScope } from './scope.js';
import { ROLES } from './auth.js';
import { PM_MANAGER_ROLES, canManageProject, isUS, transitionMissing } from './pm.js';

db.exec(`
CREATE TABLE IF NOT EXISTS pm54_notify (project_id TEXT NOT NULL, user_id INTEGER NOT NULL, levels TEXT, added INTEGER NOT NULL DEFAULT 0, updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (project_id, user_id));
CREATE TABLE IF NOT EXISTS pm54_config (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS pm54_done_log (k TEXT PRIMARY KEY, sent_at TEXT NOT NULL DEFAULT (datetime('now')));
`);

// ---------------- hằng số dùng chung (giao diện lấy qua /api/pm54/done-notify) ----------------
export const DONE_LEVELS = ['project', 'epic', 'us', 'task'];
export const LEVEL_LABEL = { project: 'Dự án', epic: 'Epic', us: 'User Story', task: 'Task' };
export const CATS = ['pm', 'account', 'sales', 'lead', 'member'];
export const CAT_LABEL = { pm: 'PM / Account dự án', account: 'Account', sales: 'Kinh doanh', lead: 'Lead sản xuất', member: 'Thành viên / khác' };
const L = (project, epic, us, task) => ({ project, epic, us, task });
export const NOTIFY_DEFAULTS = { pm: L(true, true, true, true), account: L(true, true, true, true), sales: L(true, true, false, false), lead: L(false, true, true, false), member: L(false, false, false, false) };
const SALES_ROLES = ['sales', 'sales_lead', 'sales_director', 'bod'];
const ACCOUNT_ROLES = ['account_lead', 'account_staff'];

const norm = v => String(v ?? '').trim().toLowerCase();
const isMe = (u, v) => !!u && !!v && [norm(u.name), norm(u.username), String(u.id)].includes(norm(typeof v === 'object' ? v?.name : v));
const list = v => Array.isArray(v) ? v : [];
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const parse = s => { try { return JSON.parse(s); } catch { return null; } };
const vnDay = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const d10 = v => /^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : '';
const maxDay = arr => arr.map(d10).filter(Boolean).sort().pop() || '';
const cut = (s, n = 70) => { s = String(s ?? '').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
export const cleanLevels = (o, base = L(false, false, false, false)) => Object.fromEntries(DONE_LEVELS.map(k => [k, o && o[k] !== undefined ? !!o[k] : !!base[k]]));

// ---------------- cấu hình mặc định toàn hệ thống ----------------
export function notifyDefaults() {
  const r = db.prepare("SELECT v FROM pm54_config WHERE k='doneDefaults'").get();
  const v = r ? parse(r.v) || {} : {};
  return Object.fromEntries(CATS.map(c => [c, cleanLevels(v[c], NOTIFY_DEFAULTS[c])]));
}
function setDefaults(v, by) {
  const clean = Object.fromEntries(CATS.map(c => [c, cleanLevels(v?.[c], NOTIFY_DEFAULTS[c])]));
  db.prepare("INSERT INTO pm54_config(k,v,updated_by,updated_at) VALUES('doneDefaults',?,?,datetime('now')) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_by=excluded.updated_by, updated_at=excluded.updated_at").run(JSON.stringify(clean), by || '');
  return clean;
}

// ---------------- người theo dõi & mức thông báo (hàm thuần) ----------------
/** Nhóm vai trò của một tài khoản trong dự án (quyết định mức mặc định); '' = không liên quan dự án */
export function categoryOf(u, p) {
  if (!u || !p) return '';
  if (isMe(u, p.pm) || isMe(u, p.account)) return 'pm';
  const related = isMe(u, p.sales) || isMe(u, p.productionLead) || list(p.members).some(m => isMe(u, m));
  if (!related) return '';
  if (ACCOUNT_ROLES.includes(u.role)) return 'account';
  if (isMe(u, p.sales) || SALES_ROLES.includes(u.role)) return 'sales';
  if (isMe(u, p.productionLead) || u.role === 'production_lead') return 'lead';
  return 'member';
}
/** Nhóm mặc định cho người được THÊM theo dõi (không có tên trong dự án) – theo vai trò */
const roleCategory = u => ACCOUNT_ROLES.includes(u.role) ? 'account' : SALES_ROLES.includes(u.role) ? 'sales' : u.role === 'production_lead' ? 'lead' : 'member';
/** Danh sách người theo dõi của dự án: người liên quan (PM, Sales, Lead, thành viên) + người được thêm.
 *  rows = Map<userId, {levels, added}> (bảng pm54_notify của dự án) */
export function followersOf(p, users, rows = new Map(), defaults = NOTIFY_DEFAULTS) {
  const out = [];
  for (const u of users) {
    const row = rows.get(Number(u.id));
    let cat = categoryOf(u, p);
    if (!cat && !row) continue;
    const natural = !!cat;
    if (!cat) cat = roleCategory(u);
    const base = defaults[cat] || NOTIFY_DEFAULTS[cat];
    const levels = row?.levels ? cleanLevels(row.levels, base) : cleanLevels(base);
    out.push({ userId: Number(u.id), name: u.name, username: u.username, role: u.role, roleLabel: ROLES[u.role] || u.role, category: cat, catLabel: CAT_LABEL[cat], levels, custom: !!row?.levels, added: !natural });
  }
  const order = c => CATS.indexOf(c);
  return out.sort((a, b) => order(a.category) - order(b.category) || String(a.name).localeCompare(String(b.name), 'vi'));
}
function rowsOf(pid) {
  return new Map(db.prepare('SELECT user_id, levels, added FROM pm54_notify WHERE project_id=?').all(String(pid)).map(r => [Number(r.user_id), { levels: r.levels ? parse(r.levels) : null, added: !!r.added }]));
}
const activeUsers = () => db.prepare('SELECT id, username, name, role, team FROM users WHERE active=1').all();

// ---------------- ngày hoàn thành tự động (hàm thuần) ----------------
const EPIC_END = ['Completed', 'Failed'];
/** Tính bản ghi Epic / Dự án cần sửa. projectIds = Set dự án cần xét (null = mọi dự án).
 *  manualEpics / manualProjects = id bản ghi người dùng vừa sửa tay ngày hoàn thành (bỏ cờ tự động).
 *  Trả { epics: Map<id, bản ghi mới>, projects: Map<id, bản ghi mới>, autoDone: [id Epic tự chuyển Hoàn thành] } */
export function autoDates({ projects = [], epics = [], tasks = [], today = vnDay(), projectIds = null, manualEpics = new Set(), manualProjects = new Set(), now = new Date().toISOString() }) {
  const outE = new Map(), outP = new Map(), autoDone = [];
  const live = t => t && t.status !== 'Canceled';
  const eById = new Map(epics.map(e => [String(e.id), e]));
  const byEpic = new Map(), loose = new Map();
  for (const t of tasks) {
    if (!t) continue;
    const eid = String(t.epicId || '');
    if (eid && eById.has(eid)) { if (!byEpic.has(eid)) byEpic.set(eid, []); byEpic.get(eid).push(t); }
    else if (t.projectId) { const pid = String(t.projectId); if (!loose.has(pid)) loose.set(pid, []); loose.get(pid).push(t); }
  }
  const want = pid => !projectIds || projectIds.has(String(pid));
  const epicNow = new Map();
  for (const e of epics) {
    if (!e || !want(e.projectId)) { if (e) epicNow.set(String(e.id), e); continue; }
    let r = e;
    const set = (k, v) => { if (r === e) r = { ...e }; r[k] = v; };
    if (manualEpics.has(String(e.id)) && e.actualFinishAuto) set('actualFinishAuto', false);
    const st = r.status || 'Not Started';
    if (st !== 'Dropped') {
      const items = (byEpic.get(String(e.id)) || []).filter(live);
      const all = items.length > 0 && items.every(t => t.status === 'Done');
      if (all) {
        const date = maxDay(items.map(t => t.actualFinish)) || today;
        if (['Not Started', 'In Progress'].includes(st) && !transitionMissing('epic', st, 'Completed', r, { openItems: 0 }).length) {
          set('status', 'Completed'); set('autoCompleted', true);
          set('history', list(r.history).concat([{ at: now, by: 'Tự động', text: `${st} → Completed (tự động: mọi User Story / Task đã hoàn thành)` }]).slice(-30));
          autoDone.push(String(e.id));
        }
        if (!d10(r.actualFinish) || (r.actualFinishAuto && d10(r.actualFinish) !== date)) { set('actualFinish', date); set('actualFinishAuto', true); }
      } else {
        if (r.autoCompleted && st === 'Completed' && items.length) {
          set('status', 'In Progress'); set('autoCompleted', false);
          set('history', list(r.history).concat([{ at: now, by: 'Tự động', text: 'Completed → In Progress (tự động: có User Story / Task mở lại)' }]).slice(-30));
          if (r.actualFinishAuto) { set('actualFinish', ''); set('actualFinishAuto', false); }
        } else if (!EPIC_END.includes(st) && r.actualFinishAuto && r.actualFinish) { set('actualFinish', ''); set('actualFinishAuto', false); }
        else if (EPIC_END.includes(st) && !d10(r.actualFinish)) { set('actualFinish', today); set('actualFinishAuto', true); }
      }
    }
    if (r !== e) outE.set(String(e.id), r);
    epicNow.set(String(e.id), r);
  }
  const epicsOfP = new Map();
  for (const e of epicNow.values()) { const pid = String(e.projectId || ''); if (!epicsOfP.has(pid)) epicsOfP.set(pid, []); epicsOfP.get(pid).push(e); }
  for (const p of projects) {
    if (!p || !want(p.id) || p.stage === 'Canceled') continue;
    let r = p;
    const set = (k, v) => { if (r === p) r = { ...p }; r[k] = v; };
    if (manualProjects.has(String(p.id)) && p.actualFinishAuto) set('actualFinishAuto', false);
    const eps = (epicsOfP.get(String(p.id)) || []).filter(e => e.status !== 'Dropped');
    const lt = (loose.get(String(p.id)) || []).filter(live);
    const all = eps.length + lt.length > 0 && eps.every(e => EPIC_END.includes(e.status)) && lt.every(t => t.status === 'Done');
    if (all) {
      const date = maxDay([...eps.map(e => e.actualFinish), ...lt.map(t => t.actualFinish)]) || today;
      if (!d10(r.actualFinish) || (r.actualFinishAuto && d10(r.actualFinish) !== date)) { set('actualFinish', date); set('actualFinishAuto', true); }
    } else if (r.stage !== 'Done' && r.actualFinishAuto && r.actualFinish) { set('actualFinish', ''); set('actualFinishAuto', false); }
    else if (r.stage === 'Done' && !d10(r.actualFinish)) { set('actualFinish', today); set('actualFinishAuto', true); }
    if (r !== p) outP.set(String(p.id), r);
  }
  return { epics: outE, projects: outP, autoDone };
}

/** Dữ liệu cũ: Epic "Hoàn thành" / Dự án "Hoàn thành" chưa có ngày → điền ngày (Done muộn nhất của con, hoặc lần chuyển trạng thái cuối) */
export function backfillDates({ projects = [], epics = [], tasks = [], today = vnDay() }) {
  const outE = new Map(), outP = new Map();
  const lastAt = h => d10(list(h).filter(x => /→\s*(Completed|Done)/.test(x?.text || '')).map(x => x.at).sort().pop());
  const fill = (r, date) => ({ ...r, actualFinish: date, actualFinishAuto: true });
  for (const e of epics) {
    if (!e || e.status !== 'Completed' || d10(e.actualFinish)) continue;
    const kids = tasks.filter(t => t && String(t.epicId) === String(e.id) && t.status === 'Done');
    outE.set(String(e.id), fill(e, maxDay(kids.map(t => t.actualFinish)) || lastAt(e.history) || today));
  }
  for (const p of projects) {
    if (!p || p.stage !== 'Done' || d10(p.actualFinish)) continue;
    const eps = epics.filter(e => e && String(e.projectId) === String(p.id)).map(e => outE.get(String(e.id)) || e);
    const ts = tasks.filter(t => t && String(t.projectId) === String(p.id) && t.status === 'Done');
    outP.set(String(p.id), fill(p, maxDay([...eps.map(e => e.actualFinish), ...ts.map(t => t.actualFinish)]) || lastAt(p.history) || today));
  }
  return { epics: outE, projects: outP };
}

// ---------------- phát hiện Done (hàm thuần) ----------------
/** So ảnh chụp trước (pre: Map<khoá, danh sách cũ>) với dữ liệu hiện tại → các bản ghi vừa chuyển Hoàn thành */
export function doneEvents(pre, get) {
  const out = [];
  const scan = (key, isDone, kindOf) => {
    if (!pre.has(key)) return;
    const old = new Map(list(pre.get(key)).map(r => [String(r?.id), r]));
    for (const r of list(get(key))) {
      const was = old.get(String(r?.id));
      if (was && !isDone(was) && isDone(r)) out.push({ kind: kindOf(r), rec: r });
    }
  };
  scan('projects', r => r.stage === 'Done', () => 'project');
  scan('pmEpics', r => r.status === 'Completed', () => 'epic');
  scan('pmTasks', r => r.status === 'Done', r => isUS(r) ? 'us' : 'task');
  return out;
}

// ---------------- gửi thông báo ----------------
const autoBy = new Map(); // `${kind}:${id}` → người làm Done việc cuối cùng (Epic tự hoàn thành vẫn không báo lại cho chính họ)
function context(get) {
  const projects = list(get('projects')), epics = list(get('pmEpics')), tasks = list(get('pmTasks'));
  const P = new Map(projects.map(p => [String(p.id), p])), E = new Map(epics.map(e => [String(e.id), e])), T = new Map(tasks.map(t => [String(t.id), t]));
  const projectOf = r => P.get(String(r.projectId || E.get(String(r.epicId || ''))?.projectId || ''));
  return { projects, epics, tasks, P, E, T, projectOf };
}
function message(ev, c, actorName) {
  const r = ev.rec, p = ev.kind === 'project' ? r : c.projectOf(r);
  const code = p ? (p.code || cut(p.name, 40)) : '';
  if (ev.kind === 'project') {
    const eps = c.epics.filter(e => String(e.projectId) === String(r.id) && e.status !== 'Dropped');
    return { title: `✓ Dự án «${cut(r.name || r.code || 'Dự án')}» đã hoàn thành`, body: [r.code, r.customer, eps.length ? `${eps.filter(e => EPIC_END.includes(e.status)).length}/${eps.length} Epic xong` : ''].filter(Boolean).join(' · '), ref: { type: 'project', id: r.id } };
  }
  if (ev.kind === 'epic') {
    const eps = c.epics.filter(e => String(e.projectId) === String(r.projectId) && e.status !== 'Dropped');
    const done = eps.filter(e => EPIC_END.includes(e.status)).length;
    return { title: `✓ Epic «${cut(r.name || 'Epic')}» đã hoàn thành`, body: `Dự án ${code}${p && p.code && p.name ? ' – ' + cut(p.name, 50) : ''} (${done}/${eps.length} Epic xong)${r.autoCompleted ? ' · tự động khi mọi việc xong' : ''}`, ref: { type: 'pmEpic', id: r.id, projectId: p ? p.id : r.projectId } };
  }
  const e = c.E.get(String(r.epicId || ''));
  if (ev.kind === 'us') {
    const sib = c.tasks.filter(t => isUS(t) && t.status !== 'Canceled' && String(t.epicId || '') === String(r.epicId || '') && String(c.projectOf(t)?.id) === String(p?.id));
    return { title: `✓ User Story «${cut(r.task || 'User Story')}» – ${cut(actorName || r.assignee || 'đã', 40)} hoàn thành`, body: [e ? `Epic «${cut(e.name, 50)}» (${sib.filter(t => t.status === 'Done').length}/${sib.length} US xong)` : '', code ? 'Dự án ' + code : ''].filter(Boolean).join(' · '), ref: { type: 'pmTask', id: r.id } };
  }
  const us = r.parentId ? c.T.get(String(r.parentId)) : null;
  return { title: `✓ Task «${cut(r.task || 'Task')}» – ${cut(actorName || r.assignee || 'đã', 40)} hoàn thành`, body: [us ? `US «${cut(us.task, 50)}»` : e ? `Epic «${cut(e.name, 50)}»` : '', code ? 'Dự án ' + code : ''].filter(Boolean).join(' · '), ref: { type: 'pmTask', id: r.id } };
}
/** Gửi thông báo cho các bản ghi vừa Done. Trả danh sách {userId, kind, id} (phục vụ kiểm thử). */
export function sendDone(events, actor, get = getKey) {
  if (!events.length) return [];
  const c = context(get), users = activeUsers(), defaults = notifyDefaults(), day = vnDay();
  const rowsCache = new Map(), rows = pid => rowsCache.get(pid) || (rowsCache.set(pid, rowsOf(pid)), rowsCache.get(pid));
  const seen = db.prepare('INSERT OR IGNORE INTO pm54_done_log(k) VALUES(?)');
  const per = new Map(), sent = [];
  for (const ev of events) {
    const p = ev.kind === 'project' ? ev.rec : c.projectOf(ev.rec); if (!p) continue;
    if (!seen.run(`${day}|${ev.kind}:${ev.rec.id}`).changes) continue; // đã báo hôm nay (lưu lại / mở lại rồi Done lại)
    const by = actor || autoBy.get(`${ev.kind}:${ev.rec.id}`) || null;
    autoBy.delete(`${ev.kind}:${ev.rec.id}`);
    const msg = message(ev, c, by?.name);
    for (const f of followersOf(p, users, rows(String(p.id)), defaults)) {
      if (!f.levels[ev.kind] || (by && Number(by.id) === f.userId)) continue;
      if (!per.has(f.userId)) per.set(f.userId, []);
      per.get(f.userId).push({ ev, msg, p });
    }
  }
  for (const [uid, items] of per) {
    // nhiều việc xong cùng lúc (vd đồng bộ hàng loạt) → gộp thành 1 thông báo
    if (items.length > 3) {
      const ps = [...new Set(items.map(i => i.p.code || i.p.name))];
      const n = k => items.filter(i => i.ev.kind === k).length;
      notifyUsers([uid], 'pm_done', { title: `✓ ${items.length} mục dự án đã hoàn thành`, body: DONE_LEVELS.filter(k => n(k)).map(k => `${n(k)} ${LEVEL_LABEL[k]}`).join(' · ') + ' · ' + ps.slice(0, 2).join(', ') + (ps.length > 2 ? '…' : ''), url: '/#projects', tag: `pm54-done-batch-${Date.now()}`, ref: { type: 'project', id: items[0].p.id } }, getKey);
    } else for (const { ev, msg } of items) notifyUsers([uid], 'pm_done', { ...msg, url: '/#projects', tag: `pm54-done-${ev.kind}-${ev.rec.id}` }, getKey);
    for (const { ev } of items) sent.push({ userId: uid, kind: ev.kind, id: String(ev.rec.id) });
  }
  return sent;
}

// ---------------- móc sau khi lưu ----------------
function changedProjects(pre, get) {
  const c = context(get), ids = new Set();
  const oldE = new Map(list(pre.get('pmEpics')).map(e => [String(e?.id), e]));
  const pOfOld = r => String(r.projectId || oldE.get(String(r.epicId || ''))?.projectId || c.E.get(String(r.epicId || ''))?.projectId || '');
  const diff = (key, pidOf) => {
    if (!pre.has(key)) return;
    const old = new Map(list(pre.get(key)).map(r => [String(r?.id), r])), cur = new Set();
    for (const r of list(get(key))) {
      const id = String(r?.id); cur.add(id);
      const was = old.get(id);
      if (was === r) continue;
      if (!was || JSON.stringify(was) !== JSON.stringify(r)) { ids.add(pidOf(r)); if (was) ids.add(pidOf(was)); }
    }
    for (const [id, was] of old) if (!cur.has(id)) ids.add(pidOf(was));
  };
  diff('projects', r => String(r.id));
  diff('pmEpics', r => String(r.projectId || ''));
  diff('pmTasks', r => String(c.projectOf(r)?.id || pOfOld(r)));
  ids.delete('');
  return ids;
}
/** Bản ghi người dùng vừa sửa tay ngày hoàn thành (khác giá trị cũ) → bỏ cờ tự động */
function manualIds(pre, get, key) {
  const out = new Set();
  if (!pre.has(key)) return out;
  const old = new Map(list(pre.get(key)).map(r => [String(r?.id), r]));
  for (const r of list(get(key))) { const was = old.get(String(r?.id)); if (was && was !== r && d10(was.actualFinish) !== d10(r.actualFinish) && r.actualFinishAuto) out.add(String(r.id)); }
  return out;
}
let busy = false;
export function reconcileAfterCommit(pre, get, user) {
  if (busy) return { epics: 0, projects: 0 };
  busy = true;
  try {
    const today = vnDay();
    const projectIds = changedProjects(pre, get);
    // Task / US vừa chuyển Done qua đường ghi của máy chủ (đồng bộ Lark…) mà chưa có ngày → điền hôm nay
    if (pre.has('pmTasks')) {
      const old = new Map(list(pre.get('pmTasks')).map(r => [String(r?.id), r]));
      const need = list(get('pmTasks')).filter(t => t.status === 'Done' && !d10(t.actualFinish) && old.get(String(t.id)) && old.get(String(t.id)).status !== 'Done').map(t => String(t.id));
      if (need.length) serverUpdate('pmTasks', cur => (cur || []).map(t => need.includes(String(t.id)) && !d10(t.actualFinish) ? { ...t, actualFinish: today } : t), 'pm54-auto');
    }
    if (!projectIds.size) return { epics: 0, projects: 0 };
    const human = !!user;
    const res = autoDates({ projects: list(get('projects')), epics: list(get('pmEpics')), tasks: list(get('pmTasks')), today, projectIds,
      manualEpics: human ? manualIds(pre, get, 'pmEpics') : new Set(), manualProjects: human ? manualIds(pre, get, 'projects') : new Set() });
    for (const id of res.autoDone) if (user) autoBy.set(`epic:${id}`, { id: user.id, name: user.name });
    if (res.epics.size) serverUpdate('pmEpics', cur => (cur || []).map(e => res.epics.get(String(e.id)) || e), 'pm54-auto');
    if (res.projects.size) serverUpdate('projects', cur => (cur || []).map(p => res.projects.get(String(p.id)) || p), 'pm54-auto');
    return { epics: res.epics.size, projects: res.projects.size };
  } finally { busy = false; }
}
onCommit((pre, get, user) => {
  if (!pre.has('pmTasks') && !pre.has('pmEpics') && !pre.has('projects')) return;
  try { sendDone(doneEvents(pre, get), user, get); } catch (e) { console.error('[pm54 thông báo hoàn thành]', e.message); }
  try { reconcileAfterCommit(pre, get, user); } catch (e) { console.error('[pm54 ngày hoàn thành]', e.message); }
});
export function runBackfill() {
  const res = backfillDates({ projects: list(getKey('projects')), epics: list(getKey('pmEpics')), tasks: list(getKey('pmTasks')) });
  if (res.epics.size) serverUpdate('pmEpics', cur => (cur || []).map(e => res.epics.get(String(e.id)) || e), 'pm54-backfill');
  if (res.projects.size) serverUpdate('projects', cur => (cur || []).map(p => res.projects.get(String(p.id)) || p), 'pm54-backfill');
  if (res.epics.size || res.projects.size) console.log(`[pm v5.4] điền ngày hoàn thành cho ${res.epics.size} Epic, ${res.projects.size} dự án cũ`);
  return { epics: res.epics.size, projects: res.projects.size };
}

// ---------------- quyền ----------------
const levelOf = u => u.role === 'admin' ? 'all' : makeScope(u, getKey).level('projects');
const canAdmin = u => !!u && (u.role === 'admin' || (PM_MANAGER_ROLES.includes(u.role) && ['team', 'all'].includes(levelOf(u))));
function projectFor(user, pid) {
  const p = list(getKey('projects')).find(x => String(x.id) === String(pid));
  if (!p) throw err('Không tìm thấy dự án.', 404);
  if (user.role !== 'admin' && !makeScope(user, getKey).canSee('projects', p)) throw err('Dự án ngoài phạm vi của anh/chị.', 403);
  return p;
}
const canManage = (u, p) => u.role === 'admin' || canManageProject(u, p, levelOf(u));
function view(user, p) {
  const followers = followersOf(p, activeUsers(), rowsOf(p.id), notifyDefaults());
  const mine = followers.find(f => f.userId === user.id);
  return { ok: true, projectId: p.id, levels: DONE_LEVELS.map(k => ({ id: k, label: LEVEL_LABEL[k] })), cats: CATS.map(c => ({ id: c, label: CAT_LABEL[c] })), defaults: notifyDefaults(),
    followers, me: user.id, can: { manage: canManage(user, p), self: true, admin: canAdmin(user) }, following: !!mine };
}

export function mount(app, { wrap, requireAuth }) {
  app.get('/api/pm54/done-notify/:pid', requireAuth, wrap(req => view(req.user, projectFor(req.user, req.params.pid))));
  // Đổi mức của một người (chính mình, hoặc PM / quản lý đổi cho người khác / thêm người theo dõi)
  app.put('/api/pm54/done-notify/:pid', requireAuth, wrap(req => {
    const p = projectFor(req.user, req.params.pid), b = req.body || {};
    const uid = Number(b.userId ?? req.user.id);
    if (!Number.isInteger(uid) || uid <= 0) throw err('Người theo dõi không hợp lệ.');
    const u = db.prepare('SELECT id, username, name, role, team FROM users WHERE id=? AND active=1').get(uid);
    if (!u) throw err('Không tìm thấy tài khoản.', 404);
    if (uid !== req.user.id && !canManage(req.user, p)) throw err('Chỉ PM, Lead sản xuất của dự án hoặc quản lý được chỉnh thông báo cho người khác.', 403);
    const natural = !!categoryOf(u, p);
    if (!natural && u.role !== 'admin' && !makeScope(u, getKey).canSee('projects', p)) throw err(`${u.name} không xem được dự án này (ngoài phạm vi dữ liệu) – không thể theo dõi.`);
    const cur = rowsOf(p.id).get(uid);
    const base = followersOf(p, [u], new Map(cur ? [[uid, cur]] : []), notifyDefaults())[0]?.levels || cleanLevels(NOTIFY_DEFAULTS[roleCategory(u)]);
    const levels = cleanLevels(b.levels || {}, base);
    db.prepare("INSERT INTO pm54_notify(project_id,user_id,levels,added,updated_by,updated_at) VALUES(?,?,?,?,?,datetime('now')) ON CONFLICT(project_id,user_id) DO UPDATE SET levels=excluded.levels, added=excluded.added, updated_by=excluded.updated_by, updated_at=excluded.updated_at")
      .run(String(p.id), uid, JSON.stringify(levels), natural ? 0 : 1, req.user.username);
    audit(req.user.username, 'pm54', 'done-notify', String(p.id), `${u.username}: ${DONE_LEVELS.filter(k => levels[k]).join(',') || 'tắt'}`);
    return view(req.user, p);
  }));
  // Bỏ cài đặt riêng (về mặc định theo vai trò) / bỏ theo dõi người được thêm
  app.delete('/api/pm54/done-notify/:pid/:uid', requireAuth, wrap(req => {
    const p = projectFor(req.user, req.params.pid), uid = Number(req.params.uid);
    if (uid !== req.user.id && !canManage(req.user, p)) throw err('Chỉ PM, Lead sản xuất của dự án hoặc quản lý được chỉnh thông báo cho người khác.', 403);
    db.prepare('DELETE FROM pm54_notify WHERE project_id=? AND user_id=?').run(String(p.id), uid);
    audit(req.user.username, 'pm54', 'done-notify-reset', String(p.id), String(uid));
    return view(req.user, p);
  }));
  app.get('/api/pm54/config', requireAuth, wrap(req => ({ ok: true, defaults: notifyDefaults(), cats: CATS.map(c => ({ id: c, label: CAT_LABEL[c] })), levels: DONE_LEVELS.map(k => ({ id: k, label: LEVEL_LABEL[k] })), can: { admin: canAdmin(req.user) } })));
  app.put('/api/pm54/config', requireAuth, wrap(req => {
    if (!canAdmin(req.user)) throw err('Chỉ Admin hoặc quản lý dự án được đổi cài đặt hệ thống.', 403);
    const defaults = setDefaults(req.body?.defaults || {}, req.user.username);
    audit(req.user.username, 'pm54', 'config', '', 'doneDefaults');
    return { ok: true, defaults };
  }));
  setTimeout(() => { try { runBackfill(); } catch (e) { console.error('[pm v5.4] điền ngày hoàn thành:', e.message); } }, 1500).unref();
}
