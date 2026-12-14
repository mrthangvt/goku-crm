// Goku CRM V5.13 · Chuyển dữ liệu từ ứng dụng chạy thử Goku PM (pm.goku.agency) vào Project Manager của CRM.
// Gói xuất (.tar.gz) tạo trên NAS bằng scripts/export-for-crm.sh (bản vá PM): tables/<bảng>.json (json_agg của Postgres)
// + media/<id>/{thumb,preview}.webp (ảnh xem trước đã dựng sẵn; ảnh gốc vẫn ở kho NAS).
// - Tải lên (chỉ Admin, ≤ 1 GB, ghi thẳng ra đĩa) → xem trước: số dự án / module / hạng mục / node / ảnh, khớp tài khoản theo EMAIL
//   (rồi theo họ tên), đề xuất vai trò CRM cho người chưa có tài khoản.
// - Áp dụng: tạo tài khoản CRM còn thiếu (mật khẩu tạm, đổi khi đăng nhập lần đầu) hoặc giữ làm "người dùng cũ" (chỉ hiện tên),
//   chuyển toàn bộ dữ liệu, GIỮ NGUYÊN mã bản ghi → nhập lại gói mới hơn chỉ cập nhật, không nhân đôi. Vị trí PM → mức quyền CRM.
// Lệnh dòng: node --disable-warning=ExperimentalWarning server/pmx-import-cli.js <gói.tar.gz> [--apply] (xem server/pmx-import-cli.js).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import express from 'express';
import { pipeline } from 'node:stream/promises';
import { db, audit } from './db.js';
import { config } from './config.js';
import { createUser, ROLES } from './auth.js';
import { MEDIA_DIR, DEFAULT_LEVEL, LEVELS } from './pmx.js';

const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
const TMP = () => path.join(config.dataDir, 'tmp', 'pmx-import');
const TABLES = ['users', 'projects', 'project_milestones', 'modules', 'deliverables', 'deliverable_members', 'project_members', 'nodes', 'node_history', 'deadline_changes', 'deliverable_daily', 'media', 'events'];
export const POSITION_ROLE = { admin: 'project_admin', account: 'account_staff', lead: 'production_lead', artist: 'production', client: 'sales' };
export const POSITION_LEVEL = { admin: 'admin', account: 'manage', lead: 'manage', artist: 'node', client: 'read' };
const iso = v => { if (v == null || v === '') return null; const t = Date.parse(v); return isNaN(t) ? null : new Date(t).toISOString(); };
const day = v => v == null || v === '' ? null : String(v).slice(0, 10);
const arr = v => Array.isArray(v) ? v.map(String) : typeof v === 'string' && v.startsWith('{') ? v.slice(1, -1).split(',').filter(Boolean).map(s => s.replace(/^"|"$/g, '')) : [];
const SAFE = /^[A-Za-z0-9_-]{6,64}$/;

// ------------------------------------------------------------------ giải nén .tar.gz (ustar + pax, chỉ tệp thường)
export async function extractTarGz(file, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const raw = await new Promise((res, rej) => { const parts = []; fs.createReadStream(file).pipe(zlib.createGunzip()).on('data', c => parts.push(c)).on('end', () => res(Buffer.concat(parts))).on('error', rej); });
  let off = 0, pax = null, n = 0;
  const str = (b, a, l) => b.slice(a, a + l).toString('utf8').replace(/\0.*$/s, '');
  while (off + 512 <= raw.length) {
    const h = raw.slice(off, off + 512); if (h.every(x => x === 0)) break;
    let name = str(h, 0, 100); const prefix = str(h, 345, 155); if (prefix) name = prefix + '/' + name;
    const size = parseInt(str(h, 124, 12).trim() || '0', 8), type = String.fromCharCode(h[156] || 48);
    const body = raw.slice(off + 512, off + 512 + size); off += 512 + Math.ceil(size / 512) * 512;
    if (type === 'x') { pax = {}; body.toString('utf8').split('\n').forEach(l => { const m = /^\d+ ([^=]+)=(.*)$/.exec(l); if (m) pax[m[1]] = m[2]; }); continue; }
    if (type === 'L') { pax = { path: body.toString('utf8').replace(/\0.*$/s, '') }; continue; }
    if (pax && pax.path) name = pax.path; pax = null;
    if (type !== '0' && type !== '\0' && type !== '7') continue;
    const rel = path.normalize(name.replace(/^\.\/+/, '')); if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue;
    const out = path.join(dest, rel); if (!out.startsWith(dest + path.sep)) continue;
    fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, body); n++;
  }
  return n;
}
function readBundle(dir) {
  const t = {};
  for (const k of TABLES) { const f = path.join(dir, 'tables', k + '.json'); t[k] = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8') || '[]') || [] : []; }
  if (!t.projects.length && !t.users.length) throw fail('Gói không đúng định dạng xuất từ Goku PM (thiếu tables/projects.json, tables/users.json).');
  return t;
}

// ------------------------------------------------------------------ khớp tài khoản
const crmUsers = () => db.prepare('SELECT id, username, name, email, role, active FROM users').all();
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
function suggestUsername(email, name, taken) {
  let base = String(email || '').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '');
  if (base.length < 3) base = fold(name).replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
  base = (base || 'nhanvien').slice(0, 34); let u = base, i = 2;
  while (taken.has(u)) u = base + (i++);
  taken.add(u); return u;
}
export function matchUsers(pmUsers) {
  const cu = crmUsers(), byEmail = new Map(cu.filter(u => u.email).map(u => [u.email.trim().toLowerCase(), u])), byName = new Map(cu.map(u => [fold(u.name), u])), taken = new Set(cu.map(u => u.username));
  return pmUsers.map(p => {
    const e = String(p.email || '').trim().toLowerCase(), m = byEmail.get(e) || null, n = !m ? byName.get(fold(p.name)) || null : null;
    return { pmId: String(p.id), name: p.name, email: e, position: p.position || 'artist', department: p.department || '', approved: p.approved !== false,
      match: m ? { id: m.id, name: m.name, username: m.username, role: m.role, by: 'email' } : n ? { id: n.id, name: n.name, username: n.username, role: n.role, by: 'name' } : null,
      suggest: { action: m || n ? 'map' : p.approved === false || p.position === 'client' ? 'keep' : 'create', role: POSITION_ROLE[p.position] || 'production', username: suggestUsername(e, p.name, taken) } };
  });
}

// ------------------------------------------------------------------ xem trước
const sessions = new Map(); // token → { dir, file, at, bundle }
function cleanup() { const cut = Date.now() - 6 * 3600e3; for (const [k, s] of sessions) if (s.at < cut) { try { fs.rmSync(s.dir, { recursive: true, force: true }); fs.rmSync(s.file, { force: true }); } catch {} sessions.delete(k); } }
export function previewOf(t) {
  const notDeleted = r => !r.deleted_at;
  const ready = t.media.filter(m => m.status === 'ready').length;
  return {
    counts: { projects: t.projects.length, modules: t.modules.filter(m => notDeleted(m) && !m.is_project_input).length, deliverables: t.deliverables.filter(notDeleted).length, nodes: t.nodes.filter(notDeleted).length,
      images: t.media.length, imagesReady: ready, deadlineChanges: t.deadline_changes.length, snapshots: t.deliverable_daily.length, users: t.users.length },
    projects: t.projects.map(p => ({ id: p.id, name: p.name, clientName: p.client_name, modules: t.modules.filter(m => m.project_id === p.id && notDeleted(m) && !m.is_project_input).length,
      exists: !!db.prepare('SELECT 1 FROM pmx_projects WHERE id=?').get(String(p.id)) })),
    users: matchUsers(t.users), roles: Object.keys(ROLES).filter(r => r !== 'admin'), roleLabels: ROLES
  };
}
export async function stage(file) {
  cleanup();
  const token = crypto.randomBytes(12).toString('hex'), dir = path.join(TMP(), token);
  await extractTarGz(file, dir);
  const bundle = readBundle(dir);
  sessions.set(token, { dir, file, at: Date.now(), bundle });
  return { ok: true, token, ...previewOf(bundle) };
}

// ------------------------------------------------------------------ áp dụng
/** decisions: { [pmUserId]: { action: 'map'|'create'|'keep', userId?, role?, username? } } */
export function applyBundle(bundle, dir, decisions, by) {
  const t = bundle, now = new Date().toISOString(), created = [], idMap = new Map(), positions = new Map();
  const q = s => db.prepare(s);
  // 1) tài khoản
  for (const m of matchUsers(t.users)) {
    const d = decisions[m.pmId] || { action: m.suggest.action, userId: m.match?.id, role: m.suggest.role, username: m.suggest.username };
    positions.set(m.pmId, m.position);
    if (d.action === 'map') {
      const u = q('SELECT id FROM users WHERE id=?').get(Number(d.userId ?? m.match?.id));
      if (!u) throw fail(`Không tìm thấy tài khoản CRM để ghép với ${m.name}.`);
      idMap.set(m.pmId, String(u.id));
    } else if (d.action === 'create') {
      const role = ROLES[d.role] ? d.role : m.suggest.role;
      if (role === 'admin') throw fail('Không tạo tài khoản Quản trị hệ thống từ gói nhập – chọn vai trò khác cho ' + m.name + '.');
      const pw = 'Goku@' + crypto.randomBytes(5).toString('base64url');
      const u = createUser({ username: d.username || m.suggest.username, name: m.name, role, email: m.email, password: pw, mustChange: true, title: m.department || '' }, by);
      idMap.set(m.pmId, String(u.id)); created.push({ name: u.name, username: u.username, role, email: m.email, password: pw });
    } else {
      const ext = 'pm:' + m.pmId;
      q('INSERT INTO pmx_ext_users(id, name, email, position, department) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, email=excluded.email, position=excluded.position, department=excluded.department')
        .run(ext, m.name, m.email, m.position, m.department);
      idMap.set(m.pmId, ext);
    }
  }
  const U = id => id == null ? null : idMap.get(String(id)) || 'pm:' + id;
  // mức quyền PM theo vị trí cũ (chỉ ghi khi khác mặc định của vai trò CRM)
  for (const [pmId, uid] of idMap) {
    if (uid.startsWith('pm:')) continue;
    const u = q('SELECT id, role FROM users WHERE id=?').get(Number(uid)); if (!u || u.role === 'admin') continue;
    const want = POSITION_LEVEL[positions.get(pmId)], def = DEFAULT_LEVEL[u.role] || 'read';
    if (want && LEVELS.includes(want) && want !== def && !q('SELECT 1 FROM pmx_perms WHERE user_id=?').get(uid)) q('INSERT INTO pmx_perms(user_id, level, updated_by, updated_at) VALUES(?,?,?,?)').run(uid, want, by, now);
  }
  // 2) ảnh xem trước
  const mediaOk = new Set(), dirM = MEDIA_DIR(); fs.mkdirSync(dirM, { recursive: true });
  let imgs = 0;
  for (const m of t.media) {
    if (!SAFE.test(String(m.id))) continue;
    const src = path.join(dir, 'media', String(m.id)), pv = ['preview.webp', 'preview.jpg', 'preview.png'].map(f => path.join(src, f)).find(f => fs.existsSync(f)), th = ['thumb.webp', 'thumb.jpg', 'thumb.png'].map(f => path.join(src, f)).find(f => fs.existsSync(f));
    if (!pv) continue;
    const buf = fs.readFileSync(pv), sha = crypto.createHash('sha256').update(buf).digest('hex'), mime = pv.endsWith('.webp') ? 'image/webp' : pv.endsWith('.png') ? 'image/png' : 'image/jpeg';
    const dup = q('SELECT id FROM pmx_media WHERE sha256=? AND id<>?').get(sha, String(m.id));
    if (dup) { mediaOk.add(String(m.id)); idMap.set('media:' + m.id, dup.id); continue; }
    fs.writeFileSync(path.join(dirM, m.id + '-preview'), buf); fs.writeFileSync(path.join(dirM, m.id + '-thumb'), th ? fs.readFileSync(th) : buf);
    q(`INSERT INTO pmx_media(id, sha256, mime, bytes, width, height, thumb_mime, thumb_bytes, name, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET sha256=excluded.sha256, mime=excluded.mime, bytes=excluded.bytes, width=excluded.width, height=excluded.height`)
      .run(String(m.id), sha, mime, buf.length, m.width || null, m.height || null, th && th.endsWith('.webp') ? 'image/webp' : mime, th ? fs.statSync(th).size : buf.length, 'Goku PM', by, iso(m.created_at) || now);
    mediaOk.add(String(m.id)); imgs++;
  }
  const IMG = id => id == null ? null : !mediaOk.has(String(id)) ? null : idMap.get('media:' + id) || String(id);
  // 3) dữ liệu dự án (giữ mã gốc → nhập lại là cập nhật)
  db.exec('BEGIN IMMEDIATE');
  try {
    const up = (table, cols, row) => q(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')}) ON CONFLICT DO UPDATE SET ${cols.slice(1).map(c => c + '=excluded.' + c).join(',')}`).run(...cols.map(c => row[c]));
    for (const p of t.projects) up('pmx_projects', ['id', 'name', 'client_name', 'pm_ids', 'version', 'created_by', 'created_at', 'updated_at'], { id: String(p.id), name: p.name, client_name: p.client_name || null,
      pm_ids: JSON.stringify((arr(p.pm_ids).length ? arr(p.pm_ids) : p.pm_id ? [String(p.pm_id)] : []).map(U)), version: (Number(p.version) || 0) + 1, created_by: 'Goku PM', created_at: iso(p.created_at) || now, updated_at: now });
    for (const m of t.project_milestones) up('pmx_milestones', ['id', 'project_id', 'name', 'percent', 'sort', 'is_final', 'color'], { id: String(m.id), project_id: String(m.project_id), name: m.name, percent: Number(m.percent), sort: Number(m.sort), is_final: m.is_final ? 1 : 0, color: m.color || null });
    for (const m of t.modules) up('pmx_modules', ['id', 'project_id', 'name', 'sort', 'pm_ids', 'is_project_input', 'deleted_at', 'created_at', 'updated_at'], { id: String(m.id), project_id: String(m.project_id), name: m.name, sort: Number(m.sort) || 0,
      pm_ids: JSON.stringify((arr(m.pm_ids).length ? arr(m.pm_ids) : m.pm_id ? [String(m.pm_id)] : []).map(U)), is_project_input: m.is_project_input ? 1 : 0, deleted_at: iso(m.deleted_at), created_at: iso(m.created_at) || now, updated_at: iso(m.updated_at) || now });
    for (const d of t.deliverables) up('pmx_deliverables', ['id', 'module_id', 'name', 'sort', 'deadline', 'deleted_at', 'created_at', 'updated_at'], { id: String(d.id), module_id: String(d.module_id), name: d.name, sort: Number(d.sort) || 0, deadline: day(d.deadline), deleted_at: iso(d.deleted_at), created_at: iso(d.created_at) || now, updated_at: iso(d.updated_at) || now });
    const pids = t.projects.map(p => String(p.id)), dids = t.deliverables.map(d => String(d.id));
    for (const pid of pids) q('DELETE FROM pmx_project_members WHERE project_id=?').run(pid);
    for (const r of t.project_members) q('INSERT OR IGNORE INTO pmx_project_members(project_id, user_id, created_at) VALUES(?,?,?)').run(String(r.project_id), U(r.user_id), iso(r.created_at) || now);
    for (const id of dids) q('DELETE FROM pmx_deliverable_members WHERE deliverable_id=?').run(id);
    for (const r of t.deliverable_members) q('INSERT OR IGNORE INTO pmx_deliverable_members(deliverable_id, user_id, created_at) VALUES(?,?,?)').run(String(r.deliverable_id), U(r.user_id), iso(r.created_at) || now);
    // hạng mục cũ chỉ có 1 người phụ trách (assignee_id) → thành viên
    for (const d of t.deliverables) if (d.assignee_id && !t.deliverable_members.some(r => String(r.deliverable_id) === String(d.id))) q('INSERT OR IGNORE INTO pmx_deliverable_members(deliverable_id, user_id, created_at) VALUES(?,?,?)').run(String(d.id), U(d.assignee_id), now);
    for (const n of t.nodes) up('pmx_nodes', ['id', 'kind', 'deliverable_id', 'module_id', 'milestone_id', 'content', 'link_url', 'client_person_name', 'input_group_id', 'image_id', 'uploader_id', 'created_at', 'updated_at', 'updated_by', 'deleted_at'], {
      id: String(n.id), kind: n.kind, deliverable_id: n.deliverable_id ? String(n.deliverable_id) : null, module_id: n.module_id ? String(n.module_id) : null, milestone_id: n.milestone_id ? String(n.milestone_id) : null,
      content: String(n.content || ''), link_url: n.link_url || null, client_person_name: n.client_person_name || null, input_group_id: n.input_group_id || null, image_id: IMG(n.image_id), uploader_id: U(n.uploader_id),
      created_at: iso(n.created_at) || now, updated_at: iso(n.updated_at), updated_by: U(n.updated_by), deleted_at: iso(n.deleted_at) });
    const nids = new Set(t.nodes.map(n => String(n.id)));
    for (const id of nids) q('DELETE FROM pmx_node_history WHERE node_id=?').run(id);
    for (const h of t.node_history) { const s = typeof h.snapshot === 'string' ? JSON.parse(h.snapshot) : h.snapshot || {};
      if (s.image_id) s.image_id = IMG(s.image_id); if (s.uploader_id) s.uploader_id = U(s.uploader_id);
      q('INSERT INTO pmx_node_history(node_id, action, snapshot, actor_id, created_at) VALUES(?,?,?,?,?)').run(String(h.node_id), h.action, JSON.stringify(s), U(h.actor_id), iso(h.created_at) || now); }
    for (const c of t.deadline_changes) up('pmx_deadline_changes', ['id', 'project_id', 'module_id', 'deliverable_id', 'old_deadline', 'new_deadline', 'reason', 'actor_id', 'created_at'], { id: String(c.id), project_id: String(c.project_id),
      module_id: c.module_id ? String(c.module_id) : null, deliverable_id: c.deliverable_id ? String(c.deliverable_id) : null, old_deadline: day(c.old_deadline), new_deadline: day(c.new_deadline), reason: c.reason || null, actor_id: U(c.actor_id), created_at: iso(c.created_at) || now });
    for (const r of t.deliverable_daily) q('INSERT OR REPLACE INTO pmx_daily(deliverable_id, day, milestone_id, percent, status) VALUES(?,?,?,?,?)').run(String(r.deliverable_id), day(r.day), r.milestone_id || null, Number(r.percent) || 0, r.status);
    for (const pid of pids) q("DELETE FROM pmx_events WHERE project_id=? AND entity_id LIKE 'pm-import%'").run(pid);
    let ev = 0;
    for (const e of t.events) { if (!e.project_id) continue; q('INSERT INTO pmx_events(project_id, actor_id, entity, entity_id, action, payload, created_at) VALUES(?,?,?,?,?,?,?)')
      .run(String(e.project_id), U(e.actor_id), e.entity, 'pm-import:' + e.entity_id, e.action, JSON.stringify(e.payload || {}), iso(e.created_at) || now); ev++; }
    for (const pid of pids) q('INSERT INTO pmx_events(project_id, actor_id, entity, entity_id, action, payload, created_at) VALUES(?,?,?,?,?,?,?)').run(pid, by, 'project', 'pm-import', 'import', JSON.stringify({ from: 'pm.goku.agency' }), now);
    db.exec('COMMIT');
    audit(by, 'pmx', 'import', '', JSON.stringify({ projects: pids.length, nodes: t.nodes.length, images: imgs, accounts: created.length }));
    return { ok: true, projects: pids.length, modules: t.modules.length, deliverables: t.deliverables.length, nodes: t.nodes.length, images: imgs, events: ev, created,
      kept: [...idMap.entries()].filter(([k, v]) => !k.startsWith('media:') && v.startsWith('pm:')).length };
  } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
}

export function applyToken(token, decisions, by, { keepFiles = false } = {}) {
  const s = sessions.get(String(token || ''));
  if (!s) throw fail('Phiên nhập đã hết hạn – tải gói lên lại.');
  const r = applyBundle(s.bundle, s.dir, decisions || {}, by);
  if (!keepFiles) try { fs.rmSync(s.dir, { recursive: true, force: true }); fs.rmSync(s.file, { force: true }); } catch {}
  sessions.delete(String(token));
  return r;
}

// ------------------------------------------------------------------ máy chủ
const mustAdmin = u => { if (u?.role !== 'admin') throw fail('Chỉ Quản trị hệ thống chuyển dữ liệu Project Manager.', 403); };
export function mountPmxImport(app, { wrap, requireAuth }) {
  app.post('/api/pmx/import/upload', requireAuth, async (req, res) => {
    try {
      mustAdmin(req.user);
      fs.mkdirSync(TMP(), { recursive: true });
      const file = path.join(TMP(), crypto.randomBytes(8).toString('hex') + '.tar.gz');
      let size = 0; const LIMIT = 1024 * 1024 * 1024;
      req.on('data', c => { size += c.length; if (size > LIMIT) req.destroy(new Error('Gói quá lớn (tối đa 1 GB).')); });
      await pipeline(req, fs.createWriteStream(file));
      const out = await stage(file);
      audit(req.user.username, 'pmx', 'import-preview', '', `${size} B · ${out.counts.projects} dự án`);
      res.json(out);
    } catch (e) { console.error('[pmx import]', e.message); res.status(e.status || 400).json({ ok: false, error: /incorrect header|unexpected end/i.test(e.message) ? 'Tệp không phải gói .tar.gz hợp lệ.' : e.message }); }
  });
  app.post('/api/pmx/import/apply', requireAuth, express.json({ limit: '2mb' }), wrap(req => {
    mustAdmin(req.user);
    return applyToken(req.body?.token, req.body?.decisions || {}, req.user.username);
  }));
}
