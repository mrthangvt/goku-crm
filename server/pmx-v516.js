// Goku CRM V5.16 · Project Manager: feedback → việc nhắc cho người đang làm (Trợ lý AI nhắc tới khi xử lý xong), phân tích tiến độ
// từng job cho Trợ lý AI, xuất dữ liệu Excel (.xlsx) / XML để lưu trữ. Gắn vào server/pmx.js qua `hooks`; mount từ server/pm-v51.js.
//  - Feedback (node "Feedback") ở hạng mục → tạo 1 VIỆC CẦN LÀM cho thành viên hạng mục (không có thành viên → PM module / PM dự án).
//    Việc nằm trong "Việc cần làm" nên robot Trợ lý AI nhắc mỗi ngày và gửi thông báo "Việc mới". Feedback được coi là ĐÃ XỬ LÝ khi:
//    (a) có node tiến độ mới của hạng mục đó sau feedback, hoặc (b) người làm / PM bấm "Đã xử lý feedback" → việc tự đóng, AI thôi nhắc.
//  - digest(user): tổng hợp tiến độ từng dự án / module / hạng mục người hỏi ĐƯỢC XEM (cùng quy tắc phạm vi của Project Manager):
//    %, trễ / nguy cơ, số ngày, hạng mục đứng yên, feedback chưa xử lý → Trợ lý AI dùng làm công cụ `project_manager_tien_do`.
//  - Xuất: 3 trang tính (Dự án · Hạng mục · Node) hoặc 1 tệp XML đầy đủ. Chỉ dữ liệu người xuất được xem.
import zlib from 'node:zlib';
import { db, audit } from './db.js';
import { peek, serverUpdate } from './state.js';
import { hooks, board, listProjects, fixDeliverableRoles, PMX_CALC as C, PRIORITY_LABEL, pmxActor, pmxAssertProject, pmxCan, pmxUserMap, pmxLog, pmxDeliverableRow, pmxModuleRow } from './pmx.js';

const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
const nowIso = () => new Date().toISOString();
const vnDay = (n = 0) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const q = sql => db.prepare(sql);
const J = s => { try { return JSON.parse(s || '[]'); } catch { return []; } };
const list = v => Array.isArray(v) ? v : [];
export const STALE_DAYS = Number(process.env.PMX_STALE_DAYS) || 5; // hạng mục không có node tiến độ mới ≥ N ngày → "đứng yên"
const daysBetween = (fromIso, day = vnDay()) => fromIso ? Math.max(0, C.dayIdxOfKey(day) - C.dayIdx(fromIso)) : null;

// ------------------------------------------------------------------ feedback → việc nhắc
const taskKey = nodeId => 'pmx-fb-' + nodeId;
function feedbackTargets(n, authorId) {
  const um = pmxUserMap(), ids = new Set();
  const add = arr => arr.forEach(id => { const u = um.get(String(id)); if (u && u.active && !u.ext && String(id) !== String(authorId)) ids.add(String(id)); });
  // V5.17: người nhận = NHÂN SỰ TRIỂN KHAI của hạng mục; chưa giao ai → PM hạng mục → PM module → PM dự án
  fixDeliverableRoles();
  for (const role of ['staff', 'pm']) {
    if (ids.size) break;
    if (n.deliverableId) add(q('SELECT user_id FROM pmx_deliverable_members WHERE deliverable_id=? AND role=?').all(n.deliverableId, role).map(r => r.user_id));
    else add(q('SELECT dm.user_id FROM pmx_deliverable_members dm JOIN pmx_deliverables d ON d.id = dm.deliverable_id WHERE d.module_id=? AND d.deleted_at IS NULL AND dm.role=?').all(n.moduleId, role).map(r => r.user_id));
  }
  if (!ids.size) { const m = pmxModuleRow(n.moduleId); add(J(m?.pm_ids)); }
  if (!ids.size) { const p = q('SELECT pm_ids FROM pmx_projects WHERE id=?').get(n.projectId); add(J(p?.pm_ids)); }
  return [...ids].slice(0, 12).map(id => um.get(id));
}
function whereOf(n) {
  const p = q('SELECT name FROM pmx_projects WHERE id=?').get(n.projectId), m = pmxModuleRow(n.moduleId), d = n.deliverableId ? pmxDeliverableRow(n.deliverableId) : null;
  return [p?.name, m?.name, d?.name].filter(Boolean).join(' › ');
}
function openTask(n, author) {
  const owners = feedbackTargets(n, author?.id); if (!owners.length) return 0;
  const key = taskKey(n.id), text = `Xử lý feedback${n.content ? ' “' + String(n.content).slice(0, 60) + '”' : ''} – ${whereOf(n)}`.slice(0, 300);
  serverUpdate('tasks', arr => {
    arr = Array.isArray(arr) ? arr : [];
    const ex = arr.find(t => t.autoKey === key);
    if (ex) { if (!ex.done) return undefined; ex.done = false; delete ex.completedAt; delete ex.completedBy; ex.due = vnDay(1) + 'T17:00'; return arr; }
    arr.unshift({ id: 'auto_' + key, autoKey: key, text, sales: owners[0].name, owners: owners.map(u => u.name), start: '', done: false, due: vnDay(1) + 'T17:00', priority: 'Cao', listId: 'general', ownerRole: '',
      refType: 'pmx', refId: n.projectId, pmx: { projectId: n.projectId, moduleId: n.moduleId, deliverableId: n.deliverableId || '', nodeId: n.id },
      createdBy: 'Trợ lý AI · Project Manager', createdAt: nowIso(), subtasks: [], comments: [] });
    return arr;
  }, 'pmx516');
  return owners.length;
}
function closeTasks(nodeIds, by) {
  const keys = new Set(nodeIds.map(taskKey)); if (!keys.size) return;
  if (!list(peek('tasks')).some(t => keys.has(t.autoKey) && !t.done)) return;
  serverUpdate('tasks', arr => {
    let ch = false;
    for (const t of arr || []) if (keys.has(t.autoKey) && !t.done) { t.done = true; t.completedAt = nowIso(); t.completedBy = by || 'Hệ thống (đã xử lý feedback)'; ch = true; }
    return ch ? arr : undefined;
  }, 'pmx516');
}
hooks.nodeCreated = (a, n) => {
  if (n.kind === 'feedback') { openTask(n, a); return; }
  if (n.kind === 'progress' && n.deliverableId) { // có tiến độ mới sau feedback → feedback của hạng mục coi như đã xử lý
    const open = q("SELECT id FROM pmx_nodes WHERE deliverable_id=? AND kind='feedback' AND resolved_at IS NULL AND deleted_at IS NULL").all(n.deliverableId).map(r => r.id);
    if (!open.length) return;
    q(`UPDATE pmx_nodes SET resolved_at=?, resolved_by=? WHERE id IN (${open.map(() => '?').join(',')})`).run(nowIso(), a.id, ...open);
    closeTasks(open, a.name + ' (đã cập nhật tiến độ)');
  }
};
hooks.nodeDeleted = (a, n) => { if (n.kind === 'feedback') closeTasks([n.id], a.name + ' (xoá feedback)'); };

/** Đánh dấu feedback đã xử lý / mở lại: người làm hạng mục, người tạo feedback hoặc PM */
export function resolveFeedback(user, nodeId, resolved = true) {
  const a = pmxActor(user);
  const n = q('SELECT * FROM pmx_nodes WHERE id=? AND deleted_at IS NULL').get(String(nodeId));
  if (!n || n.kind !== 'feedback') throw fail('Không tìm thấy feedback.', 404);
  const d = n.deliverable_id ? pmxDeliverableRow(n.deliverable_id) : null, m = pmxModuleRow(d ? d.module_id : n.module_id);
  pmxAssertProject(a, m.project_id);
  const member = d ? !!q('SELECT 1 FROM pmx_deliverable_members WHERE deliverable_id=? AND user_id=?').get(d.id, a.id) : !!q('SELECT 1 FROM pmx_deliverable_members dm JOIN pmx_deliverables x ON x.id = dm.deliverable_id WHERE x.module_id=? AND dm.user_id=?').get(m.id, a.id);
  if (!pmxCan(a.level, 'manage') && !member && n.uploader_id !== a.id) throw fail('Chỉ người làm hạng mục, người tạo feedback hoặc PM đánh dấu đã xử lý.', 403);
  if (!!n.resolved_at === !!resolved) return { ok: true, resolved: !!resolved };
  q('UPDATE pmx_nodes SET resolved_at=?, resolved_by=? WHERE id=?').run(resolved ? nowIso() : null, resolved ? a.id : null, n.id);
  pmxLog(m.project_id, a.id, 'node', n.id, resolved ? 'resolve' : 'reopen', { content: n.content });
  const info = { id: n.id, content: n.content, deliverableId: n.deliverable_id, moduleId: m.id, projectId: m.project_id };
  if (resolved) closeTasks([n.id], a.name); else openTask(info, { id: n.uploader_id });
  return { ok: true, resolved: !!resolved };
}

// ------------------------------------------------------------------ phân tích tiến độ (Trợ lý AI)
const pctOf = n => Math.round((Number(n) || 0) * 10) / 10;
const ST = { not_started: 'Chưa bắt đầu', in_progress: 'Đang làm', complete: 'Hoàn thành' };
const slipText = s => !s || !s.flag ? '' : s.flag === 'late' ? `TRỄ ${s.daysLate} ngày làm việc` : s.flag === 'at_risk' ? 'Có nguy cơ trễ' : `Xong trễ ${s.daysLate} ngày`;
const fmtD = d => d ? String(d).slice(0, 10).split('-').reverse().join('/') : '';
/**
 * opts: { projectId, query (tên dự án / khách), mine (chỉ dự án tôi tham gia), limit }
 * → { ngay, tong, du_an: [...] } – chỉ dự án người hỏi được xem.
 */
export function digest(user, opts = {}) {
  const today = vnDay(), all = listProjects(user).projects;
  const norm = C.norm, qn = norm(opts.query || '');
  let ps = all.filter(p => (!opts.projectId || p.id === opts.projectId) && (!qn || norm(p.name + ' ' + (p.clientName || '')).includes(qn)) && (!opts.mine || p.mine));
  const rank = { urgent: 0, high: 1, normal: 2, low: 3 };
  ps.sort((x, y) => (x.rollup.status === 'complete') - (y.rollup.status === 'complete') || rank[x.priority] - rank[y.priority] || String(x.deadline || '9999').localeCompare(String(y.deadline || '9999')));
  const total = ps.length; ps = ps.slice(0, Math.min(40, Number(opts.limit) || 25));
  const out = [], tong = { du_an: total, dang_lam: 0, hoan_thanh: 0, tre: 0, co_nguy_co: 0, feedback_chua_xu_ly: 0, hang_muc_dung_yen: 0 };
  for (const p of all.filter(x => (!opts.projectId || x.id === opts.projectId) && (!qn || norm(x.name + ' ' + (x.clientName || '')).includes(qn)) && (!opts.mine || x.mine))) {
    if (p.rollup.status === 'in_progress') tong.dang_lam++; if (p.rollup.status === 'complete') tong.hoan_thanh++;
    if (p.slip.flag === 'late') tong.tre++; if (p.slip.flag === 'at_risk') tong.co_nguy_co++; tong.feedback_chua_xu_ly += p.openFeedback || 0;
  }
  for (const p of ps) {
    const b = board(user, p.id), mods = [], notes = [];
    let stale = 0, fbOpen = 0;
    for (const m of b.modules) {
      if (m.isProjectInput) continue;
      const cnt = { tong: m.deliverables.length, xong: 0, dang_lam: 0, chua_bat_dau: 0 }, dung = [], fbs = [], tre = [];
      const fbOf = (n, where) => { if (n.kind === 'feedback' && !n.resolvedAt) fbs.push({ noi_dung: n.content || '(ảnh)', hang_muc: where, tu: fmtD(C.dayOf(n.createdAt)), so_ngay: daysBetween(n.createdAt, today), nguoi_gui: n.uploader.name }); };
      m.nodes.forEach(n => fbOf(n, '(cả module)'));
      for (const d of m.deliverables) {
        const r = d.rollup; cnt[r.status === 'complete' ? 'xong' : r.status === 'in_progress' ? 'dang_lam' : 'chua_bat_dau']++;
        d.nodes.forEach(n => fbOf(n, d.name));
        if (r.status !== 'complete') {
          const lastProg = d.nodes.filter(n => n.kind === 'progress').map(n => n.createdAt).sort().pop() || null;
          const idle = daysBetween(lastProg || d.createdAt, today), ms = r.currentMilestoneId ? b.milestones.find(x => x.id === r.currentMilestoneId) : null;
          if (idle >= STALE_DAYS && (lastProg || d.deadline)) dung.push({ hang_muc: d.name, milestone: ms ? ms.name : 'chưa bắt đầu', so_ngay_khong_cap_nhat: idle, nguoi_lam: (d.staff.length ? d.staff : d.members).map(u => u.name).join(', ') || '(chưa giao)' });
          if (d.slip.flag === 'late' || d.slip.flag === 'at_risk') tre.push({ hang_muc: d.name, deadline: fmtD(d.deadline), canh_bao: slipText(d.slip), tien_do: pctOf(r.percent) + '%', nguoi_lam: (d.staff.length ? d.staff : d.members).map(u => u.name).join(', ') || '(chưa giao)' });
        }
      }
      stale += dung.length; fbOpen += fbs.length;
      mods.push({ ten: m.name, tien_do: pctOf(m.rollup.percent) + '%', trang_thai: ST[m.rollup.status], deadline: fmtD(m.deadline), canh_bao: slipText(m.slip), hang_muc: cnt,
        ...(tre.length ? { hang_muc_tre_hoac_nguy_co: tre.slice(0, 8) } : {}), ...(dung.length ? { hang_muc_dung_yen: dung.slice(0, 8) } : {}), ...(fbs.length ? { feedback_chua_xu_ly: fbs.slice(0, 8) } : {}) });
    }
    tong.hang_muc_dung_yen += stale;
    if (p.slip.flag === 'late') notes.push(`Dự án đang ${slipText(p.slip)} (deadline ${fmtD(p.deadline)}).`);
    if (p.slip.flag === 'at_risk') notes.push(`Có nguy cơ trễ deadline ${fmtD(p.deadline)} (mới ${pctOf(p.rollup.percent)}%).`);
    if (fbOpen) notes.push(`${fbOpen} feedback chưa xử lý – người làm cần hoàn thiện và cập nhật node tiến độ.`);
    if (stale) notes.push(`${stale} hạng mục không có cập nhật ≥ ${STALE_DAYS} ngày.`);
    if (!p.deadline && p.rollup.status !== 'complete') notes.push('Chưa đặt deadline cho hạng mục nào.');
    if (!mods.length) notes.push('Dự án chưa có module / hạng mục.');
    out.push({ id: p.id, ten: p.name, khach_hang: p.clientName || '', uu_tien: PRIORITY_LABEL[p.priority], pm: p.pms.map(u => u.name).join(', '), tien_do: pctOf(p.rollup.percent) + '%', trang_thai: ST[p.rollup.status],
      bat_dau: fmtD(p.rollup.startAt && C.dayOf(p.rollup.startAt)), deadline: fmtD(p.deadline), canh_bao: slipText(p.slip), so_ngay_tu_khi_tao: daysBetween(p.createdAt, today),
      cap_nhat_tien_do_gan_nhat: p.lastProgressAt ? fmtD(C.dayOf(p.lastProgressAt)) + ` (${daysBetween(p.lastProgressAt, today)} ngày trước)` : 'chưa có', module: mods, nhan_xet: notes });
  }
  return { ok: true, ngay: fmtD(today), nguong_dung_yen_ngay: STALE_DAYS, tong, ...(total > out.length ? { ghi_chu: `Chỉ nêu ${out.length}/${total} dự án (ưu tiên cao, deadline gần trước) – hỏi tên dự án để xem chi tiết.` } : {}), du_an: out };
}
/** Bản tóm tắt bằng chữ (dùng khi chưa cấu hình AI và cho nút "Phân tích tiến độ" trong Project Manager) */
export function digestText(d) {
  if (!d.du_an.length) return 'Không có dự án Project Manager nào phù hợp (hoặc anh/chị chưa tham gia dự án nào).';
  const t = d.tong, L = [`Tiến độ Project Manager ngày ${d.ngay}: ${t.du_an} dự án – ${t.dang_lam} đang làm, ${t.hoan_thanh} hoàn thành, ${t.tre} trễ, ${t.co_nguy_co} có nguy cơ; ${t.feedback_chua_xu_ly} feedback chưa xử lý, ${t.hang_muc_dung_yen} hạng mục đứng yên ≥ ${d.nguong_dung_yen_ngay} ngày.`];
  for (const p of d.du_an) {
    L.push('', `■ ${p.ten}${p.khach_hang ? ' (' + p.khach_hang + ')' : ''} – ${p.tien_do} · ${p.trang_thai}${p.uu_tien !== 'Bình thường' ? ' · Ưu tiên ' + p.uu_tien : ''}${p.deadline ? ' · deadline ' + p.deadline : ''}${p.canh_bao ? ' · ' + p.canh_bao : ''} · ${p.so_ngay_tu_khi_tao} ngày từ khi tạo${p.pm ? ' · PM ' + p.pm : ''}`);
    for (const m of p.module) {
      L.push(`  • ${m.ten}: ${m.tien_do} (${m.hang_muc.xong}/${m.hang_muc.tong} hạng mục xong, ${m.hang_muc.dang_lam} đang làm, ${m.hang_muc.chua_bat_dau} chưa bắt đầu)${m.deadline ? ' · deadline ' + m.deadline : ''}${m.canh_bao ? ' · ' + m.canh_bao : ''}`);
      for (const x of m.hang_muc_tre_hoac_nguy_co || []) L.push(`      ⚠ ${x.hang_muc}: ${x.canh_bao} (deadline ${x.deadline}, ${x.tien_do}) – ${x.nguoi_lam}`);
      for (const x of m.feedback_chua_xu_ly || []) L.push(`      💬 Feedback chưa xử lý – ${x.hang_muc}: “${x.noi_dung}” (${x.so_ngay} ngày, ${x.nguoi_gui} gửi)`);
      for (const x of m.hang_muc_dung_yen || []) L.push(`      ⏳ ${x.hang_muc}: ${x.so_ngay_khong_cap_nhat} ngày chưa cập nhật (${x.milestone}) – ${x.nguoi_lam}`);
    }
    for (const n of p.nhan_xet) L.push('  → ' + n);
  }
  if (d.ghi_chu) L.push('', d.ghi_chu);
  return L.join('\n');
}

// ------------------------------------------------------------------ xuất Excel / XML
const xe = s => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const dayOf = iso => iso ? C.dayOf(iso) : '';
export function exportData(user, opts = {}) {
  const today = vnDay(), ps = listProjects(user).projects.filter(p => !opts.projectId || p.id === opts.projectId);
  if (opts.projectId && !ps.length) throw fail('Không tìm thấy dự án.', 404);
  const projects = [], items = [], nodes = [];
  for (const p of ps) {
    const b = board(user, p.id), ms = Object.fromEntries(b.milestones.map(m => [m.id, m]));
    projects.push({ id: p.id, name: p.name, client: p.clientName || '', priority: PRIORITY_LABEL[p.priority], status: ST[p.rollup.status], percent: pctOf(p.rollup.percent), pms: p.pms.map(u => u.name).join(', '), members: p.members.map(u => u.name).join(', '),
      modules: p.modules.length, deliverables: p.deliverables, start: dayOf(p.rollup.startAt), end: dayOf(p.rollup.endAt), deadline: p.deadline || '', warning: slipText(p.slip), created: dayOf(p.createdAt), days: daysBetween(p.createdAt, today), openFeedback: p.openFeedback || 0 });
    const push = (n, mod, del) => nodes.push({ project: p.name, module: mod.name, deliverable: del ? del.name : '', kind: C.KIND_LABEL[n.kind], milestone: n.milestoneId && ms[n.milestoneId] ? ms[n.milestoneId].name : '', content: n.content || '', link: n.linkUrl || '',
      client: n.clientPersonName || '', by: n.uploader.name, at: n.createdAt, day: dayOf(n.createdAt), resolved: n.kind === 'feedback' ? (n.resolvedAt ? 'Đã xử lý ' + fmtD(dayOf(n.resolvedAt)) : 'Chưa xử lý') : '' });
    for (const m of b.modules) {
      m.nodes.forEach(n => push(n, m, null));
      for (const d of m.deliverables) {
        const r = d.rollup, cur = r.currentMilestoneId ? ms[r.currentMilestoneId] : null;
        items.push({ project: p.name, module: m.name, deliverable: d.name, priority: PRIORITY_LABEL[d.priority], status: ST[r.status], percent: pctOf(r.percent), milestone: cur ? cur.name : '', milestoneAt: dayOf(r.currentMilestoneReachedAt),
          milestoneDays: r.status === 'complete' ? '' : daysBetween(r.currentMilestoneReachedAt || d.createdAt, today), pms: d.members.map(u => u.name).join(', '), members: d.staff.map(u => u.name).join(', '), start: dayOf(r.startAt), end: dayOf(r.endAt), deadline: d.deadline || '', warning: slipText(d.slip),
          created: dayOf(d.createdAt), nodes: d.nodes.length, openFeedback: d.openFeedback || 0 });
        d.nodes.forEach(n => push(n, m, d));
      }
    }
  }
  return { exportedAt: nowIso(), by: user.name, projects, items, nodes };
}
const SHEETS = [
  ['Dự án', 'projects', [['Dự án', 'name', 34], ['Khách hàng', 'client', 24], ['Ưu tiên', 'priority', 12], ['Trạng thái', 'status', 14], ['Tiến độ %', 'percent', 10], ['PM', 'pms', 22], ['Nhân sự', 'members', 30], ['Số module', 'modules', 10], ['Số hạng mục', 'deliverables', 11],
    ['Start', 'start', 12], ['End', 'end', 12], ['Deadline', 'deadline', 12], ['Cảnh báo', 'warning', 20], ['Ngày tạo', 'created', 12], ['Số ngày từ khi tạo', 'days', 12], ['Feedback chưa xử lý', 'openFeedback', 12]]],
  ['Hạng mục', 'items', [['Dự án', 'project', 30], ['Module', 'module', 24], ['Hạng mục bàn giao', 'deliverable', 28], ['Ưu tiên', 'priority', 12], ['Trạng thái', 'status', 14], ['Tiến độ %', 'percent', 10], ['Milestone hiện tại', 'milestone', 22], ['Đạt ngày', 'milestoneAt', 12],
    ['Số ngày ở milestone', 'milestoneDays', 12], ['PM', 'pms', 22], ['Nhân sự triển khai', 'members', 26], ['Start', 'start', 12], ['End', 'end', 12], ['Deadline', 'deadline', 12], ['Cảnh báo', 'warning', 20], ['Ngày tạo', 'created', 12], ['Số node', 'nodes', 9], ['Feedback chưa xử lý', 'openFeedback', 12]]],
  ['Node', 'nodes', [['Dự án', 'project', 30], ['Module', 'module', 24], ['Hạng mục', 'deliverable', 26], ['Loại', 'kind', 11], ['Milestone', 'milestone', 20], ['Nội dung', 'content', 44], ['Link file gốc', 'link', 40], ['Người bên khách', 'client', 20], ['Người tạo', 'by', 20], ['Ngày', 'day', 12], ['Feedback', 'resolved', 18]]]
];
// ZIP (deflate) tối giản cho .xlsx
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
export function zip(files) {
  const parts = [], central = []; let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8'), raw = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, 'utf8'), comp = zlib.deflateRawSync(raw), crc = crc32(raw);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(0, 12); c.writeUInt16LE(0x21, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, name, comp); central.push(c, name); off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}
const colName = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
export function toXlsx(data) {
  const sheetXml = (cols, rows) => {
    const cell = (v, r, c, st) => typeof v === 'number' && Number.isFinite(v) ? `<c r="${colName(c)}${r}"${st ? ' s="' + st + '"' : ''}><v>${v}</v></c>` : v === '' || v == null ? '' : `<c r="${colName(c)}${r}" t="inlineStr"${st ? ' s="' + st + '"' : ''}><is><t xml:space="preserve">${xe(String(v).slice(0, 32000))}</t></is></c>`;
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<cols>' + cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c[2]}" customWidth="1"/>`).join('') + '</cols><sheetData>' +
      '<row r="1">' + cols.map((c, i) => cell(c[0], 1, i + 1, 1)).join('') + '</row>' +
      rows.map((row, ri) => `<row r="${ri + 2}">` + cols.map((c, i) => cell(row[c[1]], ri + 2, i + 1)).join('') + '</row>').join('') +
      '</sheetData>' + (rows.length ? `<autoFilter ref="A1:${colName(cols.length)}${rows.length + 1}"/>` : '') + '</worksheet>';
  };
  const files = [
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + SHEETS.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + SHEETS.map((s, i) => `<sheet name="${xe(s[0])}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + SHEETS.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + `<Relationship Id="rId${SHEETS.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF2F8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>' },
    ...SHEETS.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s[2], data[s[1]]) }))
  ];
  return zip(files);
}
export function toXml(data) {
  const tag = (name, row, cols) => `    <${name}>` + cols.map(c => `<${c[1]}>${xe(row[c[1]])}</${c[1]}>`).join('') + `</${name}>`;
  return '<?xml version="1.0" encoding="UTF-8"?>\n<gokuProjectManager exportedAt="' + xe(data.exportedAt) + '" exportedBy="' + xe(data.by) + '" projects="' + data.projects.length + '" deliverables="' + data.items.length + '" nodes="' + data.nodes.length + '">\n' +
    '  <projects>\n' + data.projects.map(r => tag('project', r, SHEETS[0][2].concat([['', 'id']]))).join('\n') + '\n  </projects>\n' +
    '  <deliverables>\n' + data.items.map(r => tag('deliverable', r, SHEETS[1][2])).join('\n') + '\n  </deliverables>\n' +
    '  <nodes>\n' + data.nodes.map(r => tag('node', r, SHEETS[2][2].concat([['', 'at']]))).join('\n') + '\n  </nodes>\n</gokuProjectManager>\n';
}

export function mountPmx516(app, { wrap, requireAuth }) {
  app.get('/api/pmx/digest', requireAuth, wrap(req => { const d = digest(req.user, { projectId: req.query.project ? String(req.query.project) : '', query: String(req.query.q || ''), mine: req.query.mine === '1' }); return { ...d, text: digestText(d) }; }));
  app.post('/api/pmx/nodes/:id/resolve', requireAuth, wrap(req => resolveFeedback(req.user, req.params.id, req.body?.resolved !== false)));
  app.get('/api/pmx/export', requireAuth, (req, res) => {
    try {
      const data = exportData(req.user, { projectId: req.query.project ? String(req.query.project) : '' }), xml = req.query.format === 'xml';
      const one = data.projects.length === 1 && req.query.project ? data.projects[0].name : 'tat-ca-du-an';
      const name = ('Goku_ProjectManager_' + one.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) + '_' + vnDay()) + (xml ? '.xml' : '.xlsx');
      const body = xml ? Buffer.from(toXml(data), 'utf8') : toXlsx(data);
      audit(req.user.username, 'pmx', 'export', req.query.project || 'all', `${xml ? 'xml' : 'xlsx'} · ${data.projects.length} dự án · ${data.nodes.length} node`);
      res.setHeader('Content-Type', xml ? 'application/xml; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${name}"`); res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
      res.end(body);
    } catch (e) { res.status(e.status || 400).json({ ok: false, error: e.message }); }
  });
}
