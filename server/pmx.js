// Goku CRM V5.13 · Dự án → Project Manager (modul của CRM, thay ứng dụng chạy thử pm.goku.agency)
// Dự án → Module → Hạng mục bàn giao; node (Milestone / Feedback / Input) với nội dung ≤ 50 ký tự, đường dẫn tới file gốc
// (NAS / Google Drive / YouTube / tour 360) và ảnh xem trước nhỏ lưu trong CRM. Tiến độ, trạng thái, Start, End, deadline
// module / dự án TỰ TÍNH (public/assets/js/v513/pmx-calc.js – dùng chung với trình duyệt). Lịch sử: sửa / xoá node, đổi
// deadline (bắt buộc lý do), nhật ký thao tác, ảnh chụp tiến độ hằng ngày lúc 22:00 → biểu đồ tiến độ, xem "tại ngày".
// Quyền: theo vai trò CRM (mức mặc định) + Admin chỉnh riêng từng người: admin (thấy mọi dự án) · manage (PM: tạo / sửa
// cấu trúc, deadline, milestone, node Feedback / Input) · node (thêm node Milestone) · read (chỉ xem) · none.
// Người không phải admin chỉ thấy dự án mình tham gia (PM dự án / PM module / nhân sự dự án / thành viên hạng mục).
// Bảng riêng pmx_* (không đi qua kv state). Được gắn vào máy chủ từ server/pm-v51.js (modul Dự án).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, audit } from './db.js';
import { config, ROOT } from './config.js';

const C = (() => { const src = fs.readFileSync(path.join(ROOT, 'public/assets/js/v513/pmx-calc.js'), 'utf8'); const m = { exports: {} }; new Function('module', 'window', src)(m, undefined); return m.exports; })();
export { C as PMX_CALC };

db.exec(`
CREATE TABLE IF NOT EXISTS pmx_projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, client_name TEXT, pm_ids TEXT NOT NULL DEFAULT '[]', version INTEGER NOT NULL DEFAULT 0,
  created_by TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, archived_at TEXT);
CREATE TABLE IF NOT EXISTS pmx_milestones (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, name TEXT NOT NULL, percent INTEGER NOT NULL, sort INTEGER NOT NULL, is_final INTEGER NOT NULL DEFAULT 0, color TEXT);
CREATE INDEX IF NOT EXISTS pmx_milestones_p ON pmx_milestones(project_id, sort);
CREATE TABLE IF NOT EXISTS pmx_modules (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, name TEXT NOT NULL, sort INTEGER NOT NULL, pm_ids TEXT NOT NULL DEFAULT '[]',
  is_project_input INTEGER NOT NULL DEFAULT 0, deleted_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS pmx_modules_p ON pmx_modules(project_id, sort);
CREATE TABLE IF NOT EXISTS pmx_deliverables (id TEXT PRIMARY KEY, module_id TEXT NOT NULL, name TEXT NOT NULL, sort INTEGER NOT NULL, deadline TEXT, deleted_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS pmx_deliverables_m ON pmx_deliverables(module_id, sort);
CREATE TABLE IF NOT EXISTS pmx_deliverable_members (deliverable_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (deliverable_id, user_id));
CREATE INDEX IF NOT EXISTS pmx_dm_u ON pmx_deliverable_members(user_id);
CREATE TABLE IF NOT EXISTS pmx_project_members (project_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (project_id, user_id));
CREATE TABLE IF NOT EXISTS pmx_nodes (id TEXT PRIMARY KEY, kind TEXT NOT NULL, deliverable_id TEXT, module_id TEXT, milestone_id TEXT, content TEXT NOT NULL DEFAULT '', link_url TEXT,
  client_person_name TEXT, input_group_id TEXT, image_id TEXT, uploader_id TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT, updated_by TEXT, deleted_at TEXT);
CREATE INDEX IF NOT EXISTS pmx_nodes_d ON pmx_nodes(deliverable_id, created_at);
CREATE INDEX IF NOT EXISTS pmx_nodes_m ON pmx_nodes(module_id, created_at);
CREATE TABLE IF NOT EXISTS pmx_node_history (id INTEGER PRIMARY KEY AUTOINCREMENT, node_id TEXT NOT NULL, action TEXT NOT NULL, snapshot TEXT NOT NULL, actor_id TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS pmx_nh_n ON pmx_node_history(node_id, created_at);
CREATE TABLE IF NOT EXISTS pmx_media (id TEXT PRIMARY KEY, sha256 TEXT NOT NULL UNIQUE, mime TEXT NOT NULL, bytes INTEGER NOT NULL, width INTEGER, height INTEGER,
  thumb_mime TEXT, thumb_bytes INTEGER, name TEXT DEFAULT '', created_by TEXT DEFAULT '', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pmx_deadline_changes (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, module_id TEXT, deliverable_id TEXT, old_deadline TEXT, new_deadline TEXT, reason TEXT, actor_id TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS pmx_dc_p ON pmx_deadline_changes(project_id, created_at);
CREATE TABLE IF NOT EXISTS pmx_daily (deliverable_id TEXT NOT NULL, day TEXT NOT NULL, milestone_id TEXT, percent INTEGER NOT NULL, status TEXT NOT NULL, PRIMARY KEY (deliverable_id, day));
CREATE INDEX IF NOT EXISTS pmx_daily_day ON pmx_daily(day);
CREATE TABLE IF NOT EXISTS pmx_events (id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT, actor_id TEXT, entity TEXT NOT NULL, entity_id TEXT NOT NULL, action TEXT NOT NULL, payload TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS pmx_events_p ON pmx_events(project_id, created_at);
CREATE TABLE IF NOT EXISTS pmx_perms (user_id TEXT PRIMARY KEY, level TEXT NOT NULL, updated_by TEXT DEFAULT '', updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pmx_ext_users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT DEFAULT '', position TEXT DEFAULT '', department TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS pmx_meta (k TEXT PRIMARY KEY, v TEXT);
`);

// V5.16: mức ưu tiên (dự án, hạng mục) + feedback đã xử lý. ALTER an toàn khi chạy lại.
for (const sql of ["ALTER TABLE pmx_projects ADD COLUMN priority TEXT", "ALTER TABLE pmx_deliverables ADD COLUMN priority TEXT", "ALTER TABLE pmx_nodes ADD COLUMN resolved_at TEXT", "ALTER TABLE pmx_nodes ADD COLUMN resolved_by TEXT"]) { try { db.exec(sql); } catch {} }
// V5.17: hạng mục có 2 nhóm người – PM (cột "PM") và nhân sự triển khai (cột "Nhân sự triển khai", người nhận feedback cần sửa).
// role = 'pm' | 'staff'; dòng cũ (role NULL) được xếp một lần theo quyền: quyền PM trở lên → PM, còn lại → nhân sự triển khai.
try { db.exec("ALTER TABLE pmx_deliverable_members ADD COLUMN role TEXT"); } catch {}
export const PRIORITIES = ['urgent', 'high', 'normal', 'low'];
export const PRIORITY_LABEL = { urgent: 'Khẩn', high: 'Cao', normal: 'Bình thường', low: 'Thấp' };
const prio = v => PRIORITIES.includes(v) ? v : 'normal';
const prioIn = v => { if (v === undefined) return undefined; if (!PRIORITIES.includes(v)) throw fail('Mức độ ưu tiên không hợp lệ.'); return v; };
const topPrio = list => PRIORITIES.find(p => list.includes(p)) || 'normal';
/** V5.16: server/pmx-v516.js gắn vào đây (feedback → việc nhắc cho người làm, tự đóng khi đã xử lý) */
export const hooks = { nodeCreated: null, nodeDeleted: null };
const fire = (name, ...args) => { try { hooks[name]?.(...args); } catch (e) { console.error('[pmx hook ' + name + ']', e.message); } };

export const MEDIA_DIR = () => path.join(config.dataDir, 'pmx-media');
const fail = (msg, status = 400, code = '') => Object.assign(new Error(msg), { status, code });
const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
const J = s => { try { return JSON.parse(s || '[]'); } catch { return []; } };
const UUIDISH = /^[A-Za-z0-9_-]{6,64}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const q = (sql) => db.prepare(sql);
const inList = (ids) => ids.map(() => '?').join(',') || "''";
function tx(fn) { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; } }

// ------------------------------------------------------------------ quyền
export const LEVELS = ['none', 'read', 'node', 'manage', 'admin'];
export const LEVEL_LABEL = { none: 'Không truy cập', read: 'Chỉ xem', node: 'Thêm node tiến độ', manage: 'PM – quản lý dự án', admin: 'Toàn quyền (thấy mọi dự án)' };
export const DEFAULT_LEVEL = { admin: 'admin', bod: 'admin', project_admin: 'manage', account_lead: 'manage', account_staff: 'manage', sales_director: 'manage', production_lead: 'manage', production: 'node',
  sales_lead: 'read', sales: 'read', mkt_lead: 'read', mkt_staff: 'read', accountant: 'read', hr: 'read' };
const rank = l => LEVELS.indexOf(l);
export function levelOf(user) {
  if (!user) return 'none';
  if (user.role === 'admin') return 'admin'; // Quản trị hệ thống luôn toàn quyền (tránh tự khoá)
  const o = q('SELECT level FROM pmx_perms WHERE user_id=?').get(String(user.id))?.level;
  return LEVELS.includes(o) ? o : (DEFAULT_LEVEL[user.role] || 'read');
}
const can = (lv, p) => p === 'read' ? rank(lv) >= 1 : p === 'node' ? rank(lv) >= 2 : p === 'manage' ? rank(lv) >= 3 : p === 'admin' ? lv === 'admin' : false;
function actor(user) {
  const lv = levelOf(user);
  if (!can(lv, 'read')) throw fail('Tài khoản không được dùng Project Manager.', 403);
  return { id: String(user.id), name: user.name || user.username, username: user.username, role: user.role, level: lv };
}
const must = (a, p) => { if (!can(a.level, p)) throw fail(p === 'manage' ? 'Chỉ PM (Account / Lead / Admin hồ sơ / BOD / Admin) được thao tác này.' : 'Bạn không có quyền thực hiện thao tác này.', 403); };

// ------------------------------------------------------------------ người dùng
function userMap() {
  const m = new Map();
  for (const u of q('SELECT id, name, email, role, active, avatar FROM users').all()) m.set(String(u.id), { id: String(u.id), name: u.name, avatar: u.avatar || '', role: u.role, active: !!u.active, email: u.email || '' });
  for (const u of q('SELECT * FROM pmx_ext_users').all()) if (!m.has(u.id)) m.set(u.id, { id: u.id, name: u.name, avatar: '', role: '', active: false, ext: true, email: u.email || '' });
  return m;
}
/** Xếp vai trò cho thành viên hạng mục chưa có role (dữ liệu trước V5.17 hoặc vừa chuyển từ Goku PM) */
export function fixDeliverableRoles() {
  const rows = q('SELECT DISTINCT user_id FROM pmx_deliverable_members WHERE role IS NULL').all(); if (!rows.length) return 0;
  for (const r of rows) {
    const u = q('SELECT id, role, active FROM users WHERE id=?').get(Number(r.user_id));
    q('UPDATE pmx_deliverable_members SET role=? WHERE user_id=? AND role IS NULL').run(u && can(levelOf(u), 'manage') ? 'pm' : 'staff', r.user_id);
  }
  return rows.length;
}
const lite = (um, id) => { const u = um.get(String(id)); return u ? { id: u.id, name: u.name, avatar: u.avatar } : { id: String(id), name: '(không rõ)', avatar: '' }; };
const pickUsers = (um, ids) => (ids || []).map(id => lite(um, id));
function assertPmUsers(ids) {
  if (!ids || !ids.length) return;
  if (new Set(ids).size !== ids.length) throw fail('PM bị trùng.');
  for (const id of ids) {
    const u = q('SELECT id, role, active FROM users WHERE id=?').get(Number(id));
    if (!u || !u.active || !can(levelOf(u), 'manage')) throw fail('PM phải là người có quyền quản lý dự án (Account / Lead / Admin hồ sơ / BOD / Admin).', 400, 'invalid_pm');
  }
}
function assertActiveUsers(ids, label) {
  if (!Array.isArray(ids) || ids.length > 50 || new Set(ids).size !== ids.length) throw fail(label + ' không hợp lệ (tối đa 50, không trùng).');
  for (const id of ids) { const u = q('SELECT active FROM users WHERE id=?').get(Number(id)); if (!u || !u.active) throw fail('Có ' + label.toLowerCase() + ' không tồn tại hoặc đã nghỉ.', 400, 'invalid_member'); }
}

// ------------------------------------------------------------------ truy cập dự án
function participantIds(uid) {
  const rows = q(`SELECT p.id FROM pmx_projects p, json_each(p.pm_ids) j WHERE j.value = ?
    UNION SELECT project_id FROM pmx_project_members WHERE user_id = ?
    UNION SELECT m.project_id FROM pmx_modules m, json_each(m.pm_ids) j WHERE j.value = ? AND m.deleted_at IS NULL
    UNION SELECT m.project_id FROM pmx_deliverable_members dm JOIN pmx_deliverables d ON d.id = dm.deliverable_id AND d.deleted_at IS NULL
      JOIN pmx_modules m ON m.id = d.module_id AND m.deleted_at IS NULL WHERE dm.user_id = ?`).all(uid, uid, uid, uid);
  return new Set(rows.map(r => r.id));
}
const visibleIds = a => a.level === 'admin' ? null : participantIds(a.id);
function assertProject(a, projectId) {
  const p = q('SELECT * FROM pmx_projects WHERE id=?').get(String(projectId));
  if (!p) throw fail('Không tìm thấy dự án.', 404);
  if (a.level !== 'admin' && !participantIds(a.id).has(p.id)) throw fail('Không tìm thấy dự án.', 404);
  return p;
}
const moduleRow = id => q('SELECT * FROM pmx_modules WHERE id=?').get(String(id));
const deliverableRow = id => q('SELECT d.*, m.project_id FROM pmx_deliverables d JOIN pmx_modules m ON m.id = d.module_id WHERE d.id=?').get(String(id));
function liveModule(a, id) { const m = moduleRow(id); if (!m || m.deleted_at) throw fail('Không tìm thấy module.', 404); assertProject(a, m.project_id); return m; }
function liveDeliverable(a, id) { const d = deliverableRow(id); if (!d || d.deleted_at) throw fail('Không tìm thấy hạng mục.', 404); const m = moduleRow(d.module_id); if (!m || m.deleted_at) throw fail('Không tìm thấy hạng mục.', 404); assertProject(a, d.project_id); return { d, m }; }

function log(projectId, actorId, entity, entityId, action, payload) {
  q('INSERT INTO pmx_events(project_id, actor_id, entity, entity_id, action, payload, created_at) VALUES(?,?,?,?,?,?,?)').run(projectId, actorId, entity, String(entityId), action, JSON.stringify(payload || {}), now());
  q('UPDATE pmx_projects SET version = version + 1, updated_at = ? WHERE id = ?').run(now(), projectId);
}

// ------------------------------------------------------------------ nạp cấu trúc
const msOut = m => ({ id: m.id, projectId: m.project_id, name: m.name, percent: m.percent, sort: m.sort, isFinal: !!m.is_final, color: C.milestoneColor({ color: m.color, sort: m.sort }), customColor: m.color || null });
const modOut = m => ({ id: m.id, projectId: m.project_id, name: m.name, sort: m.sort, pmIds: J(m.pm_ids), isProjectInput: !!m.is_project_input, createdAt: m.created_at, deletedAt: m.deleted_at });
const delOut = d => ({ id: d.id, moduleId: d.module_id, projectId: d.project_id, name: d.name, sort: d.sort, deadline: d.deadline || null, priority: prio(d.priority), createdAt: d.created_at, deletedAt: d.deleted_at });
/** opts: { details, asOf (ISO), onlyDeliverableId } – bản ghi đã xoá mềm vẫn hiện ở chế độ "xem tại ngày" trước lúc xoá. */
export function loadStructure(projectIds, opts = {}) {
  if (!projectIds.length) return { milestones: [], modules: [], deliverables: [], nodes: [] };
  const L = inList(projectIds), asOf = opts.asOf || null;
  const alive = col => asOf ? `(${col} IS NULL OR ${col} > ?)` : `${col} IS NULL`;
  const ap = asOf ? [asOf] : [];
  const milestones = q(`SELECT * FROM pmx_milestones WHERE project_id IN (${L}) ORDER BY sort`).all(...projectIds).map(msOut);
  const modules = q(`SELECT * FROM pmx_modules WHERE project_id IN (${L}) AND ${alive('deleted_at')} ORDER BY sort, created_at`).all(...projectIds, ...ap).map(modOut);
  const deliverables = q(`SELECT d.*, m.project_id FROM pmx_deliverables d JOIN pmx_modules m ON m.id = d.module_id WHERE m.project_id IN (${L}) AND ${alive('m.deleted_at')} AND ${alive('d.deleted_at')} ORDER BY d.sort, d.created_at`)
    .all(...projectIds, ...ap, ...ap).map(delOut);
  const nodes = q(`SELECT n.*, m.project_id AS project_id FROM pmx_nodes n LEFT JOIN pmx_deliverables d ON d.id = n.deliverable_id JOIN pmx_modules m ON m.id = COALESCE(d.module_id, n.module_id)
    WHERE m.project_id IN (${L}) AND ${alive('m.deleted_at')} AND ${alive('n.deleted_at')} AND (n.deliverable_id IS NULL OR ${alive('d.deleted_at')})
    ${opts.details ? '' : "AND n.kind = 'progress'"} ${opts.onlyDeliverableId ? 'AND n.deliverable_id = ?' : ''} ${asOf ? 'AND n.created_at <= ?' : ''} ORDER BY n.created_at, n.id`)
    .all(...projectIds, ...ap, ...ap, ...ap, ...(opts.onlyDeliverableId ? [opts.onlyDeliverableId] : []), ...ap);
  if (!asOf) return { milestones, modules, deliverables, nodes };
  // chỉ giữ module / hạng mục đã tồn tại ở thời điểm xem (hoặc đã có node) – để trung bình khớp với bảng lúc đó
  const withNode = new Set(nodes.filter(n => n.deliverable_id).map(n => n.deliverable_id));
  const dk = deliverables.filter(d => d.createdAt <= asOf || withNode.has(d.id));
  const hasChild = new Set([...dk.map(d => d.moduleId), ...nodes.filter(n => n.module_id).map(n => n.module_id)]);
  return { milestones, modules: modules.filter(m => m.createdAt <= asOf || hasChild.has(m.id)), deliverables: dk, nodes };
}
const progressOf = L => L.nodes.filter(n => n.kind === 'progress' && n.milestone_id && n.deliverable_id).map(n => ({ id: n.id, milestoneId: n.milestone_id, deliverableId: n.deliverable_id, createdAt: n.created_at }));
function nodeDto(n, um, media) {
  const im = n.image_id ? media.get(n.image_id) : null;
  return { id: n.id, kind: n.kind, deliverableId: n.deliverable_id, moduleId: n.module_id, milestoneId: n.milestone_id, content: n.content, linkUrl: n.link_url, clientPersonName: n.client_person_name,
    inputGroupId: n.input_group_id, createdAt: n.created_at, updatedAt: n.updated_at, uploader: lite(um, n.uploader_id),
    ...(n.kind === 'feedback' ? { resolvedAt: n.resolved_at || null, resolvedBy: n.resolved_by ? lite(um, n.resolved_by).name : null } : {}),
    image: im ? { id: im.id, width: im.width, height: im.height, thumbUrl: '/api/pmx/media/' + im.id + '/thumb', previewUrl: '/api/pmx/media/' + im.id + '/preview' } : null };
}
function mediaMap(nodes) {
  const ids = [...new Set(nodes.map(n => n.image_id).filter(Boolean))], m = new Map();
  for (let i = 0; i < ids.length; i += 400) { const part = ids.slice(i, i + 400); for (const r of q(`SELECT id, width, height FROM pmx_media WHERE id IN (${inList(part)})`).all(...part)) m.set(r.id, r); }
  return m;
}
const group = (arr, key) => { const m = new Map(); for (const x of arr) { const k = key(x); if (k == null) continue; (m.get(k) || m.set(k, []).get(k)).push(x); } return m; };
function membersOf(table, col, ids, um, role) {
  const out = new Map(); if (!ids.length) return out;
  for (let i = 0; i < ids.length; i += 400) { const part = ids.slice(i, i + 400); for (const r of q(`SELECT ${col} AS k, user_id FROM ${table} WHERE ${col} IN (${inList(part)})${role ? ' AND role = ?' : ''}`).all(...part, ...(role ? [role] : []))) (out.get(r.k) || out.set(r.k, []).get(r.k)).push(lite(um, r.user_id)); }
  for (const v of out.values()) v.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  return out;
}

// ------------------------------------------------------------------ danh sách dự án & bảng dự án
export function listProjects(user) {
  const a = actor(user), vis = visibleIds(a);
  const rows = q('SELECT * FROM pmx_projects WHERE archived_at IS NULL ORDER BY created_at').all().filter(p => !vis || vis.has(p.id));
  const ids = rows.map(p => p.id), L = loadStructure(ids, {}), um = userMap(), today = C.dayOf(Date.now());
  const msBy = group(L.milestones, m => m.projectId), modBy = group(L.modules, m => m.projectId), delBy = group(L.deliverables, d => d.projectId), pOfD = new Map(L.deliverables.map(d => [d.id, d.projectId])), prBy = group(progressOf(L), n => pOfD.get(n.deliverableId));
  const pmem = membersOf('pmx_project_members', 'project_id', ids, um), mine = participantIds(a.id);
  // V5.16: feedback chưa xử lý, lần cập nhật tiến độ gần nhất, số hạng mục, mức ưu tiên theo module
  const fb = new Map(), fbM = new Map();
  if (ids.length) for (const r of q(`SELECT m.project_id pid, m.id mid, COUNT(*) n FROM pmx_nodes n LEFT JOIN pmx_deliverables d ON d.id = n.deliverable_id JOIN pmx_modules m ON m.id = COALESCE(d.module_id, n.module_id)
    WHERE n.kind='feedback' AND n.resolved_at IS NULL AND n.deleted_at IS NULL AND m.deleted_at IS NULL AND (n.deliverable_id IS NULL OR d.deleted_at IS NULL) AND m.project_id IN (${inList(ids)}) GROUP BY m.project_id, m.id`).all(...ids)) { fb.set(r.pid, (fb.get(r.pid) || 0) + r.n); fbM.set(r.mid, r.n); }
  const mOfD = new Map(L.deliverables.map(d => [d.id, d.moduleId])), lastP = new Map(), lastM = new Map();
  for (const n of progressOf(L)) { const pid = pOfD.get(n.deliverableId), mid = mOfD.get(n.deliverableId); if ((lastP.get(pid) || '') < n.createdAt) lastP.set(pid, n.createdAt); if ((lastM.get(mid) || '') < n.createdAt) lastM.set(mid, n.createdAt); }
  const delByM = group(L.deliverables, d => d.moduleId);
  return { ok: true, today, projects: rows.map(p => {
    const mods = modBy.get(p.id) || [], dels = delBy.get(p.id) || [];
    const R = C.buildRollups({ milestones: msBy.get(p.id) || [], modules: mods, deliverables: dels, progressNodes: prBy.get(p.id) || [] });
    const D = C.rollupDeadlines(mods, dels);
    return { id: p.id, name: p.name, clientName: p.client_name, pmIds: J(p.pm_ids), pms: pickUsers(um, J(p.pm_ids)), deadline: D.project, members: pmem.get(p.id) || [], version: p.version, mine: mine.has(p.id),
      rollup: R.project, slip: C.computeSlip(Object.assign({ deadline: D.project }, R.project), today), createdAt: p.created_at,
      priority: prio(p.priority), openFeedback: fb.get(p.id) || 0, lastProgressAt: lastP.get(p.id) || null, deliverables: dels.length,
      modules: mods.filter(m => !m.isProjectInput).map(m => ({ id: m.id, name: m.name, pmIds: m.pmIds, pms: pickUsers(um, m.pmIds), deadline: D.modules[m.id] || null, rollup: R.modules[m.id],
        createdAt: m.createdAt, priority: topPrio((delByM.get(m.id) || []).filter(d => R.deliverables[d.id]?.status !== 'complete').map(d => d.priority)), openFeedback: fbM.get(m.id) || 0, lastProgressAt: lastM.get(m.id) || null, deliverables: (delByM.get(m.id) || []).length,
        slip: C.computeSlip(Object.assign({ deadline: D.modules[m.id] || null }, R.modules[m.id]), today) })) };
  }) };
}
export function board(user, projectId, asOfDay) {
  const a = actor(user), p = assertProject(a, projectId);
  if (asOfDay && (!DAY_RE.test(asOfDay) || asOfDay > C.dayOf(Date.now()))) throw fail('Ngày xem không hợp lệ (không được ở tương lai).');
  const L = loadStructure([p.id], { details: true, asOf: asOfDay ? C.cutoffOf(asOfDay) : null });
  const um = userMap(), media = mediaMap(L.nodes), today = asOfDay || C.dayOf(Date.now());
  const prog = progressOf(L), R = C.buildRollups(Object.assign({}, L, { progressNodes: prog })), D = C.rollupDeadlines(L.modules, L.deliverables);
  const msIds = L.milestones.map(m => m.id), nByD = group(L.nodes, n => n.deliverable_id), nByM = group(L.nodes, n => n.module_id), pByD = group(prog, n => n.deliverableId), dByM = group(L.deliverables, d => d.moduleId);
  fixDeliverableRoles();
  const dIds = L.deliverables.map(d => d.id), dm = membersOf('pmx_deliverable_members', 'deliverable_id', dIds, um, 'pm'), ds = membersOf('pmx_deliverable_members', 'deliverable_id', dIds, um, 'staff');
  const modules = L.modules.map(m => {
    const mr = R.modules[m.id] || null, md = D.modules[m.id] || null;
    return { id: m.id, name: m.name, sort: m.sort, pmIds: m.pmIds, pms: pickUsers(um, m.pmIds), deadline: md, isProjectInput: m.isProjectInput, rollup: mr, createdAt: m.createdAt,
      slip: mr ? C.computeSlip(Object.assign({ deadline: md }, mr), today) : null, nodes: (nByM.get(m.id) || []).map(n => nodeDto(n, um, media)),
      deliverables: (dByM.get(m.id) || []).map(d => { const nl = nByD.get(d.id) || [], r = R.deliverables[d.id];
        return { id: d.id, name: d.name, sort: d.sort, deadline: d.deadline, priority: d.priority, createdAt: d.createdAt, openFeedback: nl.filter(n => n.kind === 'feedback' && !n.resolved_at).length, members: dm.get(d.id) || [], staff: ds.get(d.id) || [], rollup: r, slip: C.computeSlip(Object.assign({ deadline: d.deadline }, r), today),
          latest: nl.length ? nodeDto(nl[nl.length - 1], um, media) : null, cells: C.milestoneCells(pByD.get(d.id) || [], msIds), nodes: nl.map(n => nodeDto(n, um, media)) }; }) };
  });
  const pm = J(p.pm_ids);
  return { ok: true, asOf: asOfDay || null, today: C.dayOf(Date.now()), me: { id: a.id, level: a.level, canManage: can(a.level, 'manage'), canNode: can(a.level, 'node') },
    project: { id: p.id, name: p.name, clientName: p.client_name, priority: prio(p.priority), createdAt: p.created_at, pmIds: pm, pms: pickUsers(um, pm), members: membersOf('pmx_project_members', 'project_id', [p.id], um).get(p.id) || [],
      deadline: D.project, version: p.version, rollup: R.project, slip: C.computeSlip(Object.assign({ deadline: D.project }, R.project), today) },
    milestones: L.milestones.map(({ id, name, percent, sort, isFinal, color, customColor }) => ({ id, name, percent, sort, isFinal, color, customColor })), modules };
}
export function version(user, projectId) { const a = actor(user); const p = assertProject(a, projectId); return { ok: true, version: p.version }; }

// ------------------------------------------------------------------ dự án / module / hạng mục
const NAME = (v, label = 'Tên') => { const s = String(v ?? '').trim().normalize('NFC'); if (!s || s.length > 200) throw fail(label + ' cần 1–200 ký tự.'); return s; };
const idsArr = v => { if (v === undefined) return undefined; if (!Array.isArray(v) || v.length > 20) throw fail('Danh sách PM không hợp lệ.'); return v.map(String); };
export function createProject(user, b = {}) {
  const a = actor(user); must(a, 'manage');
  const name = NAME(b.name, 'Tên dự án'), client = b.clientName == null ? null : String(b.clientName).trim().slice(0, 200) || null;
  let pm = idsArr(b.pmIds) || []; if (!pm.length && a.level !== 'admin') pm = [a.id];
  assertPmUsers(pm);
  return tx(() => {
    const id = uuid(), t = now();
    q('INSERT INTO pmx_projects(id, name, client_name, pm_ids, created_by, created_at, updated_at, priority) VALUES(?,?,?,?,?,?,?,?)').run(id, name, client, JSON.stringify(pm), a.id, t, t, prioIn(b.priority) || 'normal');
    C.DEFAULT_TEMPLATE.forEach((m, i) => q('INSERT INTO pmx_milestones(id, project_id, name, percent, sort, is_final) VALUES(?,?,?,?,?,?)').run(uuid(), id, m.name, m.percent, i, i === C.DEFAULT_TEMPLATE.length - 1 ? 1 : 0));
    q('INSERT INTO pmx_modules(id, project_id, name, sort, is_project_input, created_at, updated_at) VALUES(?,?,?,?,1,?,?)').run(uuid(), id, C.INPUT_MODULE_NAME, 0, t, t);
    // người tạo (không phải Toàn quyền) không tự chọn mình làm PM vẫn phải thấy dự án vừa tạo
    if (a.level !== 'admin' && !pm.includes(a.id)) q('INSERT OR IGNORE INTO pmx_project_members(project_id, user_id, created_at) VALUES(?,?,?)').run(id, a.id, t);
    log(id, a.id, 'project', id, 'create', { name });
    audit(a.username, 'pmx', 'project-create', id, name);
    return { ok: true, id };
  });
}
export function updateProject(user, id, b = {}) {
  const a = actor(user); must(a, 'manage'); const p = assertProject(a, id);
  const patch = {};
  if (b.name !== undefined) patch.name = NAME(b.name, 'Tên dự án');
  if (b.clientName !== undefined) patch.client_name = b.clientName == null ? null : String(b.clientName).trim().slice(0, 200) || null;
  if (b.pmIds !== undefined) { const pm = idsArr(b.pmIds); assertPmUsers(pm); patch.pm_ids = JSON.stringify(pm); }
  if (b.priority !== undefined) patch.priority = prioIn(b.priority);
  if (!Object.keys(patch).length) throw fail('Không có trường nào để cập nhật.');
  return tx(() => {
    const keys = Object.keys(patch);
    q(`UPDATE pmx_projects SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`).run(...keys.map(k => patch[k]), p.id);
    log(p.id, a.id, 'project', p.id, 'update', { before: Object.fromEntries(keys.map(k => [k, p[k]])), after: patch });
    return { ok: true };
  });
}
export function setProjectMembers(user, id, b = {}) {
  const a = actor(user); must(a, 'manage'); const p = assertProject(a, id);
  const ids = (b.userIds || []).map(String); assertActiveUsers(ids, 'Nhân sự');
  return tx(() => {
    const before = q('SELECT user_id FROM pmx_project_members WHERE project_id=?').all(p.id).map(r => r.user_id);
    q('DELETE FROM pmx_project_members WHERE project_id=?').run(p.id);
    for (const u of ids) q('INSERT INTO pmx_project_members(project_id, user_id, created_at) VALUES(?,?,?)').run(p.id, u, now());
    log(p.id, a.id, 'project', p.id, 'update', { members: { before, after: ids } });
    return { ok: true, userIds: ids };
  });
}
export function createModule(user, b = {}) {
  const a = actor(user); must(a, 'manage'); const p = assertProject(a, b.projectId);
  const name = NAME(b.name, 'Tên module'), pm = idsArr(b.pmIds) || []; assertPmUsers(pm);
  return tx(() => {
    const id = uuid(), t = now(), sort = (q('SELECT MAX(sort) v FROM pmx_modules WHERE project_id=?').get(p.id)?.v ?? 0) + 1;
    q('INSERT INTO pmx_modules(id, project_id, name, sort, pm_ids, created_at, updated_at) VALUES(?,?,?,?,?,?,?)').run(id, p.id, name, sort, JSON.stringify(pm), t, t);
    log(p.id, a.id, 'module', id, 'create', { name });
    return { ok: true, id };
  });
}
export function updateModule(user, id, b = {}) {
  const a = actor(user); must(a, 'manage'); const m = liveModule(a, id);
  const patch = {};
  if (b.name !== undefined) patch.name = NAME(b.name, 'Tên module');
  if (b.pmIds !== undefined) { const pm = idsArr(b.pmIds); assertPmUsers(pm); patch.pm_ids = JSON.stringify(pm); }
  return tx(() => {
    if (b.move === 'up' || b.move === 'down') {
      if (m.is_project_input) throw fail('Không thể đổi thứ tự module Input thông tin toàn dự án.', 409);
      const list = q('SELECT id, sort FROM pmx_modules WHERE project_id=? AND deleted_at IS NULL AND is_project_input=0 ORDER BY sort, created_at').all(m.project_id);
      const i = list.findIndex(x => x.id === m.id), j = b.move === 'up' ? i - 1 : i + 1;
      if (j >= 0 && j < list.length) { [list[i], list[j]] = [list[j], list[i]]; list.forEach((x, k) => q('UPDATE pmx_modules SET sort=? WHERE id=?').run(k + 1, x.id)); }
    }
    const keys = Object.keys(patch);
    if (keys.length) q(`UPDATE pmx_modules SET ${keys.map(k => k + '=?').join(',')}, updated_at=? WHERE id=?`).run(...keys.map(k => patch[k]), now(), m.id);
    if (!keys.length && !b.move) throw fail('Không có trường nào để cập nhật.');
    log(m.project_id, a.id, 'module', m.id, 'update', { fields: keys.concat(b.move ? ['sort'] : []) });
    return { ok: true };
  });
}
export function deleteModule(user, id) {
  const a = actor(user); must(a, 'manage'); const m = liveModule(a, id);
  if (m.is_project_input) throw fail('Không thể xoá module Input thông tin toàn dự án.', 409);
  return tx(() => { q('UPDATE pmx_modules SET deleted_at=?, updated_at=? WHERE id=?').run(now(), now(), m.id); log(m.project_id, a.id, 'module', m.id, 'delete', { name: m.name }); return { ok: true }; });
}
const copyName = n => (n + ' (bản sao)').slice(0, 200);
export function copyModule(user, id) {
  const a = actor(user); must(a, 'manage'); const m = liveModule(a, id);
  if (m.is_project_input) throw fail('Không thể nhân bản module Input thông tin toàn dự án.', 409);
  return tx(() => {
    const nid = uuid(), t = now(), sort = (q('SELECT MAX(sort) v FROM pmx_modules WHERE project_id=?').get(m.project_id)?.v ?? 0) + 1;
    q('INSERT INTO pmx_modules(id, project_id, name, sort, pm_ids, created_at, updated_at) VALUES(?,?,?,?,?,?,?)').run(nid, m.project_id, copyName(m.name), sort, m.pm_ids, t, t);
    const kids = q('SELECT * FROM pmx_deliverables WHERE module_id=? AND deleted_at IS NULL ORDER BY sort, created_at').all(m.id);
    kids.forEach((d, i) => { const did = uuid(); q('INSERT INTO pmx_deliverables(id, module_id, name, sort, deadline, created_at, updated_at) VALUES(?,?,?,?,?,?,?)').run(did, nid, d.name, i, d.deadline, t, t);
      for (const r of q('SELECT user_id, role FROM pmx_deliverable_members WHERE deliverable_id=?').all(d.id)) q('INSERT INTO pmx_deliverable_members(deliverable_id, user_id, created_at, role) VALUES(?,?,?,?)').run(did, r.user_id, t, r.role); });
    log(m.project_id, a.id, 'module', nid, 'copy', { fromModuleId: m.id, deliverables: kids.length });
    return { ok: true, id: nid };
  });
}
function recordDeadline(projectId, moduleId, deliverableId, oldD, newD, reason, actorId) {
  if (newD === undefined || newD === oldD) return false;
  if (oldD && !reason) throw fail('Đổi deadline cần nhập lý do (1–200 ký tự).', 400, 'deadline_reason_required');
  q('INSERT INTO pmx_deadline_changes(id, project_id, module_id, deliverable_id, old_deadline, new_deadline, reason, actor_id, created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(uuid(), projectId, moduleId, deliverableId, oldD || null, newD || null, reason || null, actorId, now());
  return true;
}
const deadlineIn = v => { if (v === undefined) return undefined; if (v === null || v === '') return null; if (!DAY_RE.test(String(v))) throw fail('Deadline không hợp lệ.'); return String(v); };
const reasonIn = v => { if (v == null || v === '') return null; const s = String(v).trim(); if (!s || s.length > 200) throw fail('Lý do đổi deadline 1–200 ký tự.'); return s; };
export function createDeliverable(user, b = {}) {
  const a = actor(user); must(a, 'manage'); const m = liveModule(a, b.moduleId);
  if (m.is_project_input) throw fail('Module Input thông tin toàn dự án không chứa hạng mục.', 409);
  const name = NAME(b.name, 'Tên hạng mục'), deadline = deadlineIn(b.deadline) ?? null;
  return tx(() => {
    const id = uuid(), t = now(), sort = (q('SELECT MAX(sort) v FROM pmx_deliverables WHERE module_id=?').get(m.id)?.v ?? -1) + 1;
    q('INSERT INTO pmx_deliverables(id, module_id, name, sort, deadline, created_at, updated_at, priority) VALUES(?,?,?,?,?,?,?,?)').run(id, m.id, name, sort, deadline, t, t, prioIn(b.priority) || 'normal');
    if (deadline) recordDeadline(m.project_id, m.id, id, null, deadline, null, a.id);
    log(m.project_id, a.id, 'deliverable', id, 'create', { name, moduleId: m.id });
    return { ok: true, id };
  });
}
export function updateDeliverable(user, id, b = {}) {
  const a = actor(user); must(a, 'manage'); const { d, m } = liveDeliverable(a, id);
  const patch = {}; if (b.name !== undefined) patch.name = NAME(b.name, 'Tên hạng mục');
  if (b.priority !== undefined) patch.priority = prioIn(b.priority);
  const dl = deadlineIn(b.deadline), reason = reasonIn(b.deadlineReason);
  if (dl !== undefined) patch.deadline = dl;
  if (!Object.keys(patch).length && !b.move) throw fail('Không có trường nào để cập nhật.');
  return tx(() => {
    const changed = recordDeadline(m.project_id, m.id, d.id, d.deadline || null, dl, reason, a.id);
    const keys = Object.keys(patch);
    if (keys.length) q(`UPDATE pmx_deliverables SET ${keys.map(k => k + '=?').join(',')}, updated_at=? WHERE id=?`).run(...keys.map(k => patch[k]), now(), d.id);
    if (b.move === 'up' || b.move === 'down') {
      const list = q('SELECT id FROM pmx_deliverables WHERE module_id=? AND deleted_at IS NULL ORDER BY sort, created_at').all(m.id);
      const i = list.findIndex(x => x.id === d.id), j = b.move === 'up' ? i - 1 : i + 1;
      if (j >= 0 && j < list.length) { [list[i], list[j]] = [list[j], list[i]]; list.forEach((x, k) => q('UPDATE pmx_deliverables SET sort=? WHERE id=?').run(k, x.id)); }
    }
    log(m.project_id, a.id, 'deliverable', d.id, 'update', { fields: keys.concat(b.move ? ['sort'] : []), ...(changed && reason ? { deadlineReason: reason } : {}) });
    return { ok: true };
  });
}
export function reorderDeliverables(user, moduleId, b = {}) {
  const a = actor(user); must(a, 'manage'); const m = liveModule(a, moduleId);
  const order = (b.order || []).map(String);
  return tx(() => {
    const cur = q('SELECT id FROM pmx_deliverables WHERE module_id=? AND deleted_at IS NULL').all(m.id).map(r => r.id);
    if (new Set(order).size !== order.length || order.length !== cur.length || !cur.every(id => order.includes(id))) throw fail('Danh sách hạng mục đã thay đổi, hãy tải lại rồi sắp xếp lại.', 409);
    order.forEach((id, i) => q('UPDATE pmx_deliverables SET sort=?, updated_at=? WHERE id=?').run(i, now(), id));
    log(m.project_id, a.id, 'module', m.id, 'update', { change: 'deliverable_order' });
    return { ok: true };
  });
}
export function deleteDeliverable(user, id) {
  const a = actor(user); must(a, 'manage'); const { d, m } = liveDeliverable(a, id);
  return tx(() => { q('UPDATE pmx_deliverables SET deleted_at=?, updated_at=? WHERE id=?').run(now(), now(), d.id); log(m.project_id, a.id, 'deliverable', d.id, 'delete', { name: d.name }); return { ok: true }; });
}
export function copyDeliverable(user, id) {
  const a = actor(user); must(a, 'manage'); const { d, m } = liveDeliverable(a, id);
  return tx(() => {
    const nid = uuid(), t = now(), sort = (q('SELECT MAX(sort) v FROM pmx_deliverables WHERE module_id=?').get(m.id)?.v ?? -1) + 1;
    q('INSERT INTO pmx_deliverables(id, module_id, name, sort, deadline, created_at, updated_at) VALUES(?,?,?,?,?,?,?)').run(nid, m.id, copyName(d.name), sort, d.deadline, t, t);
    for (const r of q('SELECT user_id, role FROM pmx_deliverable_members WHERE deliverable_id=?').all(d.id)) q('INSERT INTO pmx_deliverable_members(deliverable_id, user_id, created_at, role) VALUES(?,?,?,?)').run(nid, r.user_id, t, r.role);
    log(m.project_id, a.id, 'deliverable', nid, 'copy', { fromDeliverableId: d.id });
    return { ok: true, id: nid };
  });
}
/** role 'pm' = cột PM của hạng mục; 'staff' = nhân sự triển khai. Một người chỉ ở một nhóm: thêm vào nhóm này thì rời nhóm kia. */
export function setDeliverableMembers(user, id, b = {}, role = 'pm') {
  const a = actor(user); must(a, 'manage'); const { d, m } = liveDeliverable(a, id);
  const ids = [...new Set((b.userIds || []).map(String))]; assertActiveUsers(ids, role === 'staff' ? 'Nhân sự triển khai' : 'PM');
  fixDeliverableRoles();
  return tx(() => {
    q('DELETE FROM pmx_deliverable_members WHERE deliverable_id=? AND role=?').run(d.id, role);
    for (const u of ids) { q('DELETE FROM pmx_deliverable_members WHERE deliverable_id=? AND user_id=?').run(d.id, u); q('INSERT INTO pmx_deliverable_members(deliverable_id, user_id, created_at, role) VALUES(?,?,?,?)').run(d.id, u, now(), role); }
    log(m.project_id, a.id, 'deliverable', d.id, 'update', role === 'staff' ? { staff: ids } : { members: ids });
    return { ok: true, userIds: ids };
  });
}
export function replaceMilestones(user, projectId, b = {}) {
  const a = actor(user); must(a, 'manage'); const p = assertProject(a, projectId);
  const items = (b.milestones || []).map(m => ({ id: m.id ? String(m.id) : null, name: String(m.name || '').trim().slice(0, 80), percent: Number(m.percent), color: /^#[0-9a-fA-F]{6}$/.test(m.color || '') ? m.color : null }));
  const problems = C.validateTemplate(items); if (problems.length) throw fail(problems.join('; '), 400, 'invalid_milestone_template');
  return tx(() => {
    const existing = q('SELECT * FROM pmx_milestones WHERE project_id=? ORDER BY sort').all(p.id), exIds = new Set(existing.map(m => m.id));
    if (items.some(m => m.id && !exIds.has(m.id))) throw fail('Milestone không thuộc dự án này.');
    const used = new Set(q(`SELECT DISTINCT milestone_id FROM pmx_nodes WHERE milestone_id IN (${inList(existing.map(m => m.id))})`).all(...existing.map(m => m.id)).map(r => r.milestone_id));
    const kept = new Set(items.filter(m => m.id).map(m => m.id));
    if ([...used].some(id => !kept.has(id))) throw fail('Không thể xoá milestone đã có node.', 409, 'milestone_in_use');
    const oldOrder = existing.filter(m => used.has(m.id)).map(m => m.id).join(), newOrder = items.filter(m => m.id && used.has(m.id)).map(m => m.id).join();
    if (oldOrder !== newOrder) throw fail('Không thể đổi thứ tự các milestone đã có node.', 409, 'milestone_order_locked');
    const oldFinal = existing.find(m => m.is_final);
    if (oldFinal && used.has(oldFinal.id) && items[items.length - 1].id !== oldFinal.id) throw fail('Milestone Final đã có node phải giữ ở cuối.', 409, 'final_milestone_locked');
    for (const m of existing) if (!kept.has(m.id)) q('DELETE FROM pmx_milestones WHERE id=?').run(m.id);
    items.forEach((m, i) => {
      const fin = i === items.length - 1 ? 1 : 0;
      if (m.id) q('UPDATE pmx_milestones SET name=?, percent=?, sort=?, is_final=?, color=? WHERE id=? AND project_id=?').run(m.name, m.percent, i, fin, m.color, m.id, p.id);
      else q('INSERT INTO pmx_milestones(id, project_id, name, percent, sort, is_final, color) VALUES(?,?,?,?,?,?,?)').run(uuid(), p.id, m.name, m.percent, i, fin, m.color);
    });
    log(p.id, a.id, 'milestone_template', p.id, 'replace', { before: existing.map(m => ({ id: m.id, name: m.name, percent: m.percent })), after: items.map(m => ({ id: m.id, name: m.name, percent: m.percent })) });
    return { ok: true, milestones: q('SELECT * FROM pmx_milestones WHERE project_id=? ORDER BY sort').all(p.id).map(msOut) };
  });
}

// ------------------------------------------------------------------ ảnh xem trước (lưu trong CRM; file gốc ở NAS / Drive qua đường dẫn)
const IMG = [{ mime: 'image/jpeg', ext: 'jpg', sig: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff }, { mime: 'image/png', ext: 'png', sig: b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { mime: 'image/webp', ext: 'webp', sig: b => b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP' }];
export const MAX_PREVIEW = 4 * 1024 * 1024, MAX_THUMB = 600 * 1024;
const sniff = b => IMG.find(x => b.length > 12 && x.sig(b));
function b64buf(s, max, label) {
  const v = String(s || '').replace(/^data:[^,]*,/, '');
  if (!v || !/^[A-Za-z0-9+/=\s]+$/.test(v)) throw fail('Thiếu ' + label + '.');
  const buf = Buffer.from(v, 'base64');
  if (buf.length > max) throw fail(label + ' quá lớn (tối đa ' + Math.round(max / 1024) + ' KB).', 413);
  if (!sniff(buf)) throw fail(label + ' phải là ảnh JPG / PNG / WebP.');
  return buf;
}
/** image: { preview: base64, thumb: base64, width, height, name } → id ảnh (trùng nội dung dùng lại). */
export function storeMedia(image, by) {
  const pv = b64buf(image.preview, MAX_PREVIEW, 'Ảnh xem trước'), th = image.thumb ? b64buf(image.thumb, MAX_THUMB, 'Ảnh thu nhỏ') : pv.length <= MAX_THUMB ? pv : null;
  if (!th) throw fail('Thiếu ảnh thu nhỏ.');
  const sha = crypto.createHash('sha256').update(pv).digest('hex');
  const ex = q('SELECT id FROM pmx_media WHERE sha256=?').get(sha); if (ex) return ex.id;
  const id = uuid(), dir = MEDIA_DIR(); fs.mkdirSync(dir, { recursive: true });
  const pm = sniff(pv), tm = sniff(th);
  fs.writeFileSync(path.join(dir, id + '-preview'), pv); fs.writeFileSync(path.join(dir, id + '-thumb'), th);
  const w = Math.max(0, Math.min(20000, Math.round(Number(image.width) || 0))) || null, h = Math.max(0, Math.min(20000, Math.round(Number(image.height) || 0))) || null;
  q('INSERT INTO pmx_media(id, sha256, mime, bytes, width, height, thumb_mime, thumb_bytes, name, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, sha, pm.mime, pv.length, w, h, tm.mime, th.length, String(image.name || '').slice(0, 200), by, now());
  return id;
}
/** Ảnh chỉ xem được khi thuộc một dự án mình thấy (Toàn quyền: mọi ảnh). Ảnh vừa tải lên chưa gắn node: chỉ người tải lên. */
function canSeeMedia(a, mediaId) {
  if (a.level === 'admin') return true;
  const pids = q(`SELECT DISTINCT m.project_id pid FROM pmx_nodes n LEFT JOIN pmx_deliverables d ON d.id = n.deliverable_id JOIN pmx_modules m ON m.id = COALESCE(d.module_id, n.module_id) WHERE n.image_id = ?
    UNION SELECT DISTINCT m.project_id FROM pmx_node_history h JOIN pmx_nodes n ON n.id = h.node_id LEFT JOIN pmx_deliverables d ON d.id = n.deliverable_id JOIN pmx_modules m ON m.id = COALESCE(d.module_id, n.module_id) WHERE json_extract(h.snapshot, '$.image_id') = ?`).all(mediaId, mediaId).map(r => r.pid);
  if (!pids.length) return q('SELECT created_by FROM pmx_media WHERE id=?').get(mediaId)?.created_by === a.id;
  const mine = participantIds(a.id); return pids.some(p => mine.has(p));
}
export function sendMedia(user, id, size, res) {
  const a = actor(user);
  const m = UUIDISH.test(String(id)) && q('SELECT * FROM pmx_media WHERE id=?').get(String(id));
  if (!m || !['thumb', 'preview'].includes(size) || !canSeeMedia(a, m.id)) return res.status(404).json({ ok: false, error: 'Không tìm thấy ảnh.' });
  const f = path.join(MEDIA_DIR(), m.id + '-' + size);
  if (!fs.existsSync(f)) return res.status(404).json({ ok: false, error: 'Ảnh không còn trên máy chủ.' });
  res.set({ 'Content-Type': size === 'thumb' ? (m.thumb_mime || m.mime) : m.mime, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(f).pipe(res);
}

// ------------------------------------------------------------------ node
const KINDS = ['progress', 'feedback', 'input'];
function contentIn(v) { const s = String(v ?? '').trim().normalize('NFC'); if ([...s].length > 50) throw fail('Nội dung tối đa 50 ký tự.'); return s; }
function linkIn(v) {
  if (v == null || v === '') return null; const s = String(v).trim();
  let u; try { u = new URL(s); } catch { throw fail('Đường dẫn không hợp lệ.'); }
  if (!/^https?:$/.test(u.protocol) || s.length > 2000) throw fail('Đường dẫn phải bắt đầu bằng http:// hoặc https://');
  return s;
}
function nodeInput(b, a) {
  const kind = String(b.kind || ''); if (!KINDS.includes(kind)) throw fail('Loại node không hợp lệ.');
  must(a, kind === 'progress' ? 'node' : 'manage');
  if (b.date != null && b.date !== '' && (!DAY_RE.test(String(b.date)) || String(b.date) > C.dayOf(Date.now()))) throw fail('Ngày không được ở tương lai.');
  const content = contentIn(b.content), linkUrl = linkIn(b.linkUrl);
  const client = kind === 'input' ? String(b.clientPersonName || '').trim().slice(0, 100) : null;
  if (kind === 'input' && !client) throw fail('Node Input cần tên người bên khách.');
  const hasImage = !!(b.image && b.image.preview) || !!b.imageMediaId;
  if (kind === 'input' && !hasImage) throw fail('Node Input cần ảnh chụp màn hình Zalo / email làm bằng chứng.', 400, 'evidence_required');
  if (!hasImage && !content) throw fail('Cần nội dung hoặc ảnh.', 400, 'content_required');
  return { kind, content, linkUrl, client, milestoneId: kind === 'progress' ? String(b.milestoneId || '') : null, createdAt: C.nodeCreatedAt(b.date || null), hasImage };
}
function imageFor(b, a) {
  if (b.image && b.image.preview) return storeMedia(b.image, a.id);
  if (b.imageMediaId) { const m = q('SELECT id FROM pmx_media WHERE id=?').get(String(b.imageMediaId)); if (!m) throw fail('Không tìm thấy ảnh đã chọn.'); return m.id; }
  return null;
}
function insertNode(a, projectId, v) {
  const id = uuid();
  q('INSERT INTO pmx_nodes(id, kind, deliverable_id, module_id, milestone_id, content, link_url, client_person_name, input_group_id, image_id, uploader_id, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, v.kind, v.deliverableId || null, v.moduleId || null, v.milestoneId, v.content, v.linkUrl, v.client, v.inputGroupId || null, v.imageId, a.id, v.createdAt);
  log(projectId, a.id, 'node', id, 'create', { kind: v.kind, deliverableId: v.deliverableId || null, moduleId: v.moduleId || null, milestoneId: v.milestoneId });
  return id;
}
const hasFinal = did => !!q('SELECT 1 FROM pmx_nodes n JOIN pmx_milestones ms ON ms.id = n.milestone_id WHERE n.deliverable_id=? AND ms.is_final=1 AND n.deleted_at IS NULL LIMIT 1').get(did);
export function createDeliverableNode(user, deliverableId, b = {}) {
  const a = actor(user), v = nodeInput(b, a), { d, m } = liveDeliverable(a, deliverableId);
  const also = v.kind === 'input' ? [...new Set((b.alsoDeliverableIds || []).map(String))].filter(x => x !== d.id).slice(0, 200) : [];
  const out = tx(() => {
    for (const x of also) { const o = deliverableRow(x); if (!o || o.deleted_at || o.project_id !== m.project_id) throw fail('Các hạng mục được chọn phải thuộc cùng dự án.', 400, 'deliverables_not_in_project'); }
    if (v.kind === 'progress') {
      if (!q('SELECT 1 FROM pmx_milestones WHERE id=? AND project_id=?').get(v.milestoneId, m.project_id)) throw fail('Milestone không thuộc dự án của hạng mục này.');
      if (hasFinal(d.id)) throw fail('Hạng mục đã Final, không thể thêm node tiến độ.', 409, 'deliverable_complete');
    }
    const imageId = imageFor(b, a), group = also.length ? uuid() : null;
    let nid = null;
    for (const x of [d.id, ...also]) { const id = insertNode(a, m.project_id, Object.assign({}, v, { deliverableId: x, imageId, inputGroupId: group })); if (x === d.id) nid = id; }
    return { ok: true, id: nid };
  });
  fire('nodeCreated', a, { id: out.id, kind: v.kind, deliverableId: d.id, moduleId: m.id, projectId: m.project_id, content: v.content });
  return out;
}
export function createModuleNode(user, moduleId, b = {}) {
  const a = actor(user), v = nodeInput(b, a), m = liveModule(a, moduleId);
  if (v.kind === 'progress') throw fail('Module chỉ nhận node Input hoặc Feedback.');
  const out = tx(() => ({ ok: true, id: insertNode(a, m.project_id, Object.assign({}, v, { moduleId: m.id, imageId: imageFor(b, a) })) }));
  fire('nodeCreated', a, { id: out.id, kind: v.kind, deliverableId: null, moduleId: m.id, projectId: m.project_id, content: v.content });
  return out;
}
function editableNode(a, id) {
  const n = q('SELECT * FROM pmx_nodes WHERE id=? AND deleted_at IS NULL').get(String(id));
  if (!n) throw fail('Không tìm thấy node.', 404);
  const pid = n.deliverable_id ? deliverableRow(n.deliverable_id)?.project_id : moduleRow(n.module_id)?.project_id;
  assertProject(a, pid);
  if (n.uploader_id !== a.id && !can(a.level, 'manage')) throw fail('Chỉ người tạo node hoặc PM được sửa / xoá node này.', 403);
  return { n, pid };
}
const snapshot = (n, action, a) => q('INSERT INTO pmx_node_history(node_id, action, snapshot, actor_id, created_at) VALUES(?,?,?,?,?)').run(n.id, action, JSON.stringify(n), a.id, now());
export function updateNode(user, id, b = {}) {
  const a = actor(user), { n, pid } = editableNode(a, id), patch = {};
  if (b.content !== undefined) patch.content = contentIn(b.content);
  if (b.linkUrl !== undefined) patch.link_url = linkIn(b.linkUrl);
  if (b.milestoneId !== undefined) {
    if (n.kind !== 'progress') throw fail('Chỉ node Milestone mới có milestone.');
    if (!q('SELECT 1 FROM pmx_milestones WHERE id=? AND project_id=?').get(String(b.milestoneId), pid)) throw fail('Milestone không thuộc dự án này.');
    patch.milestone_id = String(b.milestoneId);
  }
  if (b.clientPersonName !== undefined) { if (n.kind !== 'input') throw fail('Chỉ node Input có người bên khách.'); const c = String(b.clientPersonName || '').trim().slice(0, 100); if (!c) throw fail('Cần tên người bên khách.'); patch.client_person_name = c; }
  return tx(() => {
    if ((b.image && b.image.preview) || b.imageMediaId) patch.image_id = imageFor(b, a);
    if (b.removeImage === true && n.kind !== 'input') patch.image_id = null;
    if (!Object.keys(patch).length) throw fail('Không có trường nào để cập nhật.');
    const content = patch.content ?? n.content, img = 'image_id' in patch ? patch.image_id : n.image_id;
    if (!content && !img) throw fail('Cần nội dung hoặc ảnh.');
    snapshot(n, 'update', a);
    const keys = Object.keys(patch);
    q(`UPDATE pmx_nodes SET ${keys.map(k => k + '=?').join(',')}, updated_at=?, updated_by=? WHERE id=?`).run(...keys.map(k => patch[k]), now(), a.id, n.id);
    log(pid, a.id, 'node', n.id, 'update', { fields: keys });
    return { ok: true };
  });
}
export function deleteNode(user, id) {
  const a = actor(user), { n, pid } = editableNode(a, id);
  const out = tx(() => { snapshot(n, 'delete', a); q('UPDATE pmx_nodes SET deleted_at=?, updated_at=?, updated_by=? WHERE id=?').run(now(), now(), a.id, n.id); log(pid, a.id, 'node', n.id, 'delete', {}); return { ok: true }; });
  fire('nodeDeleted', a, n);
  return out;
}
export function nodeHistory(user, id) {
  const a = actor(user), n = q('SELECT * FROM pmx_nodes WHERE id=?').get(String(id)); if (!n) throw fail('Không tìm thấy node.', 404);
  assertProject(a, n.deliverable_id ? deliverableRow(n.deliverable_id)?.project_id : moduleRow(n.module_id)?.project_id);
  const um = userMap();
  return { ok: true, history: q('SELECT * FROM pmx_node_history WHERE node_id=? ORDER BY created_at DESC, id DESC').all(n.id).map(h => { const s = J(h.snapshot);
    return { id: h.id, action: h.action, createdAt: h.created_at, actor: lite(um, h.actor_id), before: { content: s.content, linkUrl: s.link_url || null, milestoneId: s.milestone_id || null, clientPersonName: s.client_person_name || null, imageId: s.image_id || null } }; }) };
}
export function deadlineHistory(user, projectId) {
  const a = actor(user), p = assertProject(a, projectId), um = userMap();
  return { ok: true, changes: q(`SELECT c.*, m.name AS module_name, d.name AS deliverable_name FROM pmx_deadline_changes c LEFT JOIN pmx_modules m ON m.id = c.module_id LEFT JOIN pmx_deliverables d ON d.id = c.deliverable_id
    WHERE c.project_id=? ORDER BY c.created_at DESC`).all(p.id).map(c => ({ id: c.id, moduleId: c.module_id, moduleName: c.module_name, deliverableId: c.deliverable_id, deliverableName: c.deliverable_name,
    oldDeadline: c.old_deadline, newDeadline: c.new_deadline, reason: c.reason, createdAt: c.created_at, actor: lite(um, c.actor_id) })) };
}
export function activity(user, projectId) {
  const a = actor(user), p = assertProject(a, projectId), um = userMap();
  return { ok: true, events: q('SELECT * FROM pmx_events WHERE project_id=? ORDER BY id DESC LIMIT 200').all(p.id).map(e => ({ id: e.id, entity: e.entity, entityId: e.entity_id, action: e.action, payload: J(e.payload), createdAt: e.created_at, actor: lite(um, e.actor_id) })) };
}

// ------------------------------------------------------------------ ảnh chụp tiến độ 22:00 & biểu đồ
export function projectSnapshotRows(projectId, day) {
  const L = loadStructure([projectId], { asOf: C.cutoffOf(day) }), R = C.buildRollups(Object.assign({}, L, { progressNodes: progressOf(L) }));
  return L.deliverables.map(d => { const r = R.deliverables[d.id]; return { deliverableId: d.id, day, milestoneId: r.currentMilestoneId, percent: r.percent, status: r.status }; });
}
function firstNodeDay(projectId) {
  const r = q(`SELECT MIN(n.created_at) f FROM pmx_nodes n LEFT JOIN pmx_deliverables d ON d.id = n.deliverable_id JOIN pmx_modules m ON m.id = COALESCE(d.module_id, n.module_id) WHERE m.project_id=?`).get(projectId);
  return r?.f ? C.dayOf(r.f) : null;
}
/** Ghi mọi ngày còn thiếu (node đầu tiên → ngày đã qua 22:00). Idempotent. */
export function ensureSnapshots(projectId, throughDay) {
  const first = firstNodeDay(projectId); if (!first) return 0;
  const have = new Set(q('SELECT DISTINCT dd.day FROM pmx_daily dd JOIN pmx_deliverables d ON d.id = dd.deliverable_id JOIN pmx_modules m ON m.id = d.module_id WHERE m.project_id=?').all(projectId).map(r => r.day));
  let n = 0;
  for (const day of C.daysInRange(first, throughDay)) {
    if (have.has(day)) continue;
    const rows = projectSnapshotRows(projectId, day); if (!rows.length) continue;
    tx(() => { for (const r of rows) q('INSERT OR IGNORE INTO pmx_daily(deliverable_id, day, milestone_id, percent, status) VALUES(?,?,?,?,?)').run(r.deliverableId, r.day, r.milestoneId, r.percent, r.status); });
    n++;
  }
  return n;
}
let snapRunning = false;
export function runDailySnapshots(at = Date.now()) {
  if (snapRunning) return { ran: false }; snapRunning = true;
  try {
    const through = C.lastDueSnapshotDay(at); let days = 0;
    for (const p of q('SELECT id FROM pmx_projects').all()) { try { days += ensureSnapshots(p.id, through); } catch (e) { console.error('[pmx snapshot]', p.id, e.message); } }
    return { ran: true, days, through };
  } finally { snapRunning = false; }
}
export function progressSeries(user, projectId) {
  const a = actor(user), p = assertProject(a, projectId);
  try { ensureSnapshots(p.id, C.lastDueSnapshotDay(Date.now())); } catch (e) { console.error('[pmx series]', e.message); }
  const mods = q('SELECT * FROM pmx_modules WHERE project_id=? ORDER BY sort').all(p.id);
  const dels = mods.length ? q(`SELECT id, module_id FROM pmx_deliverables WHERE module_id IN (${inList(mods.map(m => m.id))})`).all(...mods.map(m => m.id)) : [];
  const modOf = new Map(dels.map(d => [d.id, d.module_id]));
  const rows = dels.length ? q(`SELECT * FROM pmx_daily WHERE deliverable_id IN (${inList(dels.map(d => d.id))}) ORDER BY day`).all(...dels.map(d => d.id)) : [];
  const byDay = new Map();
  for (const r of rows) { const pm = byDay.get(r.day) || byDay.set(r.day, new Map()).get(r.day), mid = modOf.get(r.deliverable_id); (pm.get(mid) || pm.set(mid, []).get(mid)).push(r.percent); }
  const series = [...byDay.entries()].map(([day, per]) => {
    const cut = C.cutoffOf(day);
    const kids = mods.filter(m => !m.is_project_input && (!m.deleted_at || m.deleted_at > cut) && (m.created_at <= cut || per.has(m.id))).map(m => { const ps = per.get(m.id) || []; return { status: 'in_progress', percent: ps.length ? ps.reduce((x, y) => x + y, 0) / ps.length : 0 }; });
    return { day, percent: Math.round(C.rollupAggregate(kids).percent * 10) / 10 };
  });
  const L = loadStructure([p.id], {}), deadline = C.rollupDeadlines(L.modules, L.deliverables).project;
  let planned = null;
  if (deadline) { const s = C.buildRollups(Object.assign({}, L, { progressNodes: progressOf(L) })).project.startAt, start = s ? C.dayOf(s) : series[0]?.day; if (start) planned = [{ day: start, percent: 0 }, { day: deadline < start ? start : deadline, percent: 100 }]; }
  return { ok: true, series, planned, today: C.dayOf(Date.now()) };
}

// ------------------------------------------------------------------ hồ sơ người dùng PM & phân quyền
export function me(user) {
  const lv = levelOf(user), um = userMap();
  const people = q('SELECT id, name, role, active, avatar FROM users WHERE active=1 ORDER BY name').all().map(u => ({ id: String(u.id), name: u.name, avatar: u.avatar || '', role: u.role, level: levelOf(u) }));
  return { ok: true, level: lv, levelLabel: LEVEL_LABEL[lv], canManage: can(lv, 'manage'), canNode: can(lv, 'node'), seesAll: lv === 'admin', isAdmin: user.role === 'admin', id: String(user.id),
    people: can(lv, 'read') ? people : [], defaultTemplate: C.DEFAULT_TEMPLATE, extUsers: q('SELECT COUNT(*) n FROM pmx_ext_users').get().n, um: um.size };
}
export function getPerms(user) {
  if (user?.role !== 'admin') throw fail('Chỉ Quản trị hệ thống phân quyền Project Manager.', 403);
  const ov = new Map(q('SELECT * FROM pmx_perms').all().map(r => [r.user_id, r]));
  return { ok: true, levels: LEVELS, labels: LEVEL_LABEL, defaults: DEFAULT_LEVEL,
    users: q('SELECT id, name, username, role, active, email FROM users ORDER BY active DESC, name').all().map(u => ({ id: String(u.id), name: u.name, username: u.username, role: u.role, active: !!u.active, email: u.email || '',
      defaultLevel: u.role === 'admin' ? 'admin' : DEFAULT_LEVEL[u.role] || 'read', override: ov.get(String(u.id))?.level || '', level: levelOf(u) })) };
}
export function setPerm(user, b = {}) {
  if (user?.role !== 'admin') throw fail('Chỉ Quản trị hệ thống phân quyền Project Manager.', 403);
  const u = q('SELECT id, role, name FROM users WHERE id=?').get(Number(b.userId)); if (!u) throw fail('Không tìm thấy tài khoản.', 404);
  if (u.role === 'admin') throw fail('Quản trị hệ thống luôn toàn quyền Project Manager.');
  if (b.level === '' || b.level == null) q('DELETE FROM pmx_perms WHERE user_id=?').run(String(u.id));
  else { if (!LEVELS.includes(b.level)) throw fail('Mức quyền không hợp lệ.'); q("INSERT INTO pmx_perms(user_id, level, updated_by, updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET level=excluded.level, updated_by=excluded.updated_by, updated_at=excluded.updated_at").run(String(u.id), b.level, user.username, now()); }
  audit(user.username, 'pmx', 'perm', u.id, `${u.name} → ${b.level || 'mặc định'}`);
  return getPerms(user);
}

// ------------------------------------------------------------------ gắn vào máy chủ
let timer = null;
export function startPmxScheduler() {
  if (timer || process.env.PMX_SCHEDULER === '0') return;
  const tick = () => { try { const last = q("SELECT v FROM pmx_meta WHERE k='snap'").get()?.v, due = C.lastDueSnapshotDay(Date.now()); if (last !== due) { const r = runDailySnapshots(); if (r.ran) q("INSERT INTO pmx_meta(k,v) VALUES('snap',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(due); } } catch (e) { console.error('[pmx scheduler]', e.message); } };
  setTimeout(tick, 20000).unref?.();
  timer = setInterval(tick, 10 * 60 * 1000); timer.unref?.();
}
export function mountPmx(app, h) {
  const { wrap, requireAuth } = h, P = '/api/pmx';
  app.get(P + '/me', requireAuth, wrap(req => me(req.user)));
  app.get(P + '/projects', requireAuth, wrap(req => listProjects(req.user)));
  app.post(P + '/projects', requireAuth, wrap(req => createProject(req.user, req.body || {})));
  app.patch(P + '/projects/:id', requireAuth, wrap(req => updateProject(req.user, req.params.id, req.body || {})));
  app.get(P + '/projects/:id/board', requireAuth, wrap(req => board(req.user, req.params.id, req.query.asOf ? String(req.query.asOf) : '')));
  app.get(P + '/projects/:id/version', requireAuth, wrap(req => version(req.user, req.params.id)));
  app.get(P + '/projects/:id/series', requireAuth, wrap(req => progressSeries(req.user, req.params.id)));
  app.get(P + '/projects/:id/deadline-history', requireAuth, wrap(req => deadlineHistory(req.user, req.params.id)));
  app.get(P + '/projects/:id/activity', requireAuth, wrap(req => activity(req.user, req.params.id)));
  app.put(P + '/projects/:id/milestones', requireAuth, wrap(req => replaceMilestones(req.user, req.params.id, req.body || {})));
  app.put(P + '/projects/:id/members', requireAuth, wrap(req => setProjectMembers(req.user, req.params.id, req.body || {})));
  app.post(P + '/modules', requireAuth, wrap(req => createModule(req.user, req.body || {})));
  app.patch(P + '/modules/:id', requireAuth, wrap(req => updateModule(req.user, req.params.id, req.body || {})));
  app.delete(P + '/modules/:id', requireAuth, wrap(req => deleteModule(req.user, req.params.id)));
  app.post(P + '/modules/:id/copy', requireAuth, wrap(req => copyModule(req.user, req.params.id)));
  app.put(P + '/modules/:id/order', requireAuth, wrap(req => reorderDeliverables(req.user, req.params.id, req.body || {})));
  app.post(P + '/modules/:id/nodes', requireAuth, wrap(req => createModuleNode(req.user, req.params.id, req.body || {})));
  app.post(P + '/deliverables', requireAuth, wrap(req => createDeliverable(req.user, req.body || {})));
  app.patch(P + '/deliverables/:id', requireAuth, wrap(req => updateDeliverable(req.user, req.params.id, req.body || {})));
  app.delete(P + '/deliverables/:id', requireAuth, wrap(req => deleteDeliverable(req.user, req.params.id)));
  app.post(P + '/deliverables/:id/copy', requireAuth, wrap(req => copyDeliverable(req.user, req.params.id)));
  app.put(P + '/deliverables/:id/members', requireAuth, wrap(req => setDeliverableMembers(req.user, req.params.id, req.body || {})));
  app.put(P + '/deliverables/:id/staff', requireAuth, wrap(req => setDeliverableMembers(req.user, req.params.id, req.body || {}, 'staff')));
  app.post(P + '/deliverables/:id/nodes', requireAuth, wrap(req => createDeliverableNode(req.user, req.params.id, req.body || {})));
  app.patch(P + '/nodes/:id', requireAuth, wrap(req => updateNode(req.user, req.params.id, req.body || {})));
  app.delete(P + '/nodes/:id', requireAuth, wrap(req => deleteNode(req.user, req.params.id)));
  app.get(P + '/nodes/:id/history', requireAuth, wrap(req => nodeHistory(req.user, req.params.id)));
  app.get(P + '/media/:id/:size', requireAuth, (req, res) => { try { sendMedia(req.user, req.params.id, req.params.size, res); } catch (e) { res.status(e.status || 400).json({ ok: false, error: e.message }); } });
  app.get(P + '/perms', requireAuth, wrap(req => getPerms(req.user)));
  app.put(P + '/perms', requireAuth, wrap(req => setPerm(req.user, req.body || {})));
  startPmxScheduler();
}

// V5.16: dùng chung cho server/pmx-v516.js (feedback → việc nhắc, phân tích tiến độ cho Trợ lý AI, xuất Excel / XML)
export { actor as pmxActor, assertProject as pmxAssertProject, can as pmxCan, userMap as pmxUserMap, log as pmxLog, deliverableRow as pmxDeliverableRow, moduleRow as pmxModuleRow };
