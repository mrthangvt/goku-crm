// Goku CRM V4.1 · Phòng Marketing
// - Mỗi nhân viên MKT chỉ thấy việc / kế hoạch / mục tiêu của mình; Trưởng phòng MKT & Admin thấy cả phòng (scope.js).
// - Kế hoạch phải có file đính kèm, người duyệt phải mở xem hết file mới được duyệt.
// - Hoa hồng MKT tính tự động từ Lead do MKT tạo → Sales chốt → phiếu thu đã xác nhận; tỷ lệ do Admin cài đặt.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, audit } from './db.js';
import { config, ROOT } from './config.js';

db.exec(`CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT, size INTEGER NOT NULL DEFAULT 0, sha256 TEXT,
  user_id INTEGER, user_name TEXT, ref_key TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS file_views (
  file_id TEXT NOT NULL, user_id INTEGER NOT NULL, viewed_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (file_id, user_id)
);`);

export const PLAN_STATUS = ['Nháp', 'Chờ duyệt', 'Cần sửa', 'Đã duyệt', 'Từ chối', 'Đang chạy', 'Hoàn thành'];
const OWNER_EDITABLE = new Set(['Nháp', 'Cần sửa']);
// sau khi đã duyệt, người lập chỉ cập nhật tiến độ / kết quả / chi phí thực tế
const RUN_FIELDS = new Set(['status', 'actualCost', 'resultLeads', 'result', 'resultNote', 'updatedAt', 'updatedBy', 'history', 'comments']);
const TASK_STAFF_FIELDS = new Set(['status', 'progress', 'result', 'resultLink', 'notes', 'comments', 'doneAt', 'updatedAt', 'updatedBy', 'history', 'checklist']);
const MKT_ROLES = ['mkt_lead', 'mkt_staff'];

const norm = v => String(v ?? '').trim().toLowerCase();
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const isMe = (user, v) => !!v && [norm(user.name), norm(user.username), String(user.id)].includes(norm(v));
const ownerOf = r => r?.ownerId ?? r?.owner;
export const isMktManager = (user, scope) => user?.role === 'admin' || user?.role === 'bod' || (user?.role === 'mkt_lead') || (!!scope && ['team', 'all'].includes(scope.level('mktTasks')) && MKT_ROLES.includes(user?.role));
export function canApprovePlan(user, getKey) {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'bod') return true; // V5.1: Ban giám đốc duyệt kế hoạch MKT
  const t = getKey('mktTeam') || {};
  return user.role === 'mkt_lead' && t.leadCanApprove === true;
}

// ---------- Tệp đính kèm ----------
const UP_DIR = () => path.join(config.dataDir, 'uploads');
const EXT = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', txt: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8', zip: 'application/zip', xml: 'application/xml' };
export const MAX_FILE = 25 * 1024 * 1024;
export function saveUpload(user, name, buf, refKey = 'mktPlans') {
  name = String(name || '').replace(/[\\/\0\r\n]/g, '_').trim().slice(0, 180);
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (!name || !EXT[ext]) throw new Error('Chỉ nhận PDF, Word, Excel, PowerPoint, ảnh, TXT/CSV, XML hoặc ZIP.');
  if (!buf || !buf.length) throw new Error('Tệp rỗng.');
  if (buf.length > MAX_FILE) throw new Error('Tệp tối đa 25 MB.');
  const id = crypto.randomBytes(12).toString('hex');
  const dir = UP_DIR(); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, id), buf);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  db.prepare('INSERT INTO files(id,name,mime,size,sha256,user_id,user_name,ref_key) VALUES(?,?,?,?,?,?,?,?)').run(id, name, EXT[ext], buf.length, sha, user.id, user.name, refKey);
  audit(user.username, 'files', 'upload', id, name);
  return { id, name, size: buf.length, type: EXT[ext], at: new Date().toISOString(), by: user.name };
}
export function fileRow(id) { return db.prepare('SELECT * FROM files WHERE id=?').get(String(id)); }
/** Người dùng được mở tệp khi: Admin, người tải lên, hoặc tệp nằm trong kế hoạch mà người đó được xem. */
export function canOpenFile(user, f, scope, getKey) {
  if (!f || !user) return false;
  if (user.role === 'admin' || f.user_id === user.id) return true;
  // V4.6: hoá đơn đính kèm phiếu thu → ai xem được phiếu thu thì mở được tệp
  if (f.ref_key === 'receipts') { const vis = scope.visibleIds('receipts'); return (Array.isArray(getKey('receipts')) ? getKey('receipts') : []).some(r => vis.has(String(r.id)) && (r.invoiceFiles || []).some(x => String(x.id) === f.id)); }
  const plans = Array.isArray(getKey('mktPlans')) ? getKey('mktPlans') : [];
  const vis = scope.visibleIds('mktPlans');
  return plans.some(p => vis.has(String(p.id)) && (p.files || []).some(x => String(x.id) === f.id));
}
export function openFile(user, id) {
  const f = fileRow(id); if (!f) return null;
  db.prepare("INSERT INTO file_views(file_id,user_id) VALUES(?,?) ON CONFLICT(file_id,user_id) DO UPDATE SET viewed_at=datetime('now')").run(f.id, user.id);
  return { ...f, path: path.join(UP_DIR(), f.id) };
}
export function viewedMap(user, ids) {
  const out = {};
  for (const id of (ids || []).slice(0, 200)) { const r = db.prepare('SELECT viewed_at FROM file_views WHERE file_id=? AND user_id=?').get(String(id), user.id); out[id] = r ? r.viewed_at : null; }
  return out;
}

// ---------- Kiểm tra ghi ----------
function stamp(rec, user, text) { rec.history = Array.isArray(rec.history) ? rec.history : []; rec.history.push({ at: new Date().toISOString(), by: user.name, text }); }
// V5.7 · Lịch sử trạng thái (statusLog) – trường do máy chủ ghi: lấy lại bản đang lưu rồi thêm 1 dòng khi trạng thái đổi.
// Ghi chú lý do đi kèm qua trường tạm `statusNote`, đánh dấu hoàn tác qua `statusUndo` (không lưu lại trên bản ghi).
function logStatus(p, prev, from, to, user) {
  const note = String(p.statusNote || '').trim().slice(0, 300), undo = p.statusUndo === true;
  delete p.statusNote; delete p.statusUndo;
  p.statusLog = Array.isArray(prev?.statusLog) ? structuredClone(prev.statusLog) : [];
  if (prev && from === to) return;
  if (!prev && to === 'Nháp') return;
  p.statusLog.push({ at: new Date().toISOString(), by: user?.name || 'Hệ thống', byId: user?.id ?? null, from: prev ? from : '', to, ...(note ? { note } : {}), ...(undo ? { undo: true } : {}) });
  if (p.statusLog.length > 200) p.statusLog = p.statusLog.slice(-200);
}
const FREE_KINDS = new Set(['run', 'unapprove', 'reconsider']);
/** V5.7: các bước chuyển mới (xuôi / ngược) – trả true nếu đã xử lý. ctx = { approver, owner, allowed (Set|Array), key }.
 *  - Đã duyệt ↔ Đang chạy ↔ Hoàn thành: người phụ trách / quản lý / người duyệt (sửa kèm chỉ các trường tiến độ, kết quả).
 *  - Rời nhóm đã duyệt (huỷ duyệt → Chờ duyệt / Cần sửa / Từ chối) và Từ chối → Chờ duyệt: CHỈ người có quyền duyệt;
 *    nhân viên không tự huỷ duyệt (dấu duyệt cũ vẫn giữ trong lịch sử trạng thái). */
export function freeMove(p, prev, from, to, user, ctx) {
  const rule = planCalc().moveRule(from, to);
  if (!FREE_KINDS.has(rule.kind)) return false;
  const label = ctx.key === 'mktMasterPlan' ? 'hạng mục' : 'kế hoạch';
  if (rule.need === 'approver' && !ctx.approver) throw new Error(rule.kind === 'unapprove' ? `Chỉ người có quyền duyệt mới huỷ duyệt / chuyển ${label} đã duyệt về "${to}". Nhân viên chỉ lùi trong các bước Đã duyệt – Đang chạy – Hoàn thành.` : `Chỉ người có quyền duyệt mới xem lại ${label} đã bị từ chối.`);
  if (rule.need === 'owner' && !(ctx.owner || ctx.approver)) throw new Error(`Chỉ người phụ trách hoặc quản lý được đổi trạng thái ${label} này.`);
  const allowed = rule.kind === 'run' ? new Set(ctx.allowed) : new Set(['status', 'reviewNote', 'updatedAt', 'updatedBy', 'comments']);
  for (const f of ['history', 'statusLog', 'createdById', 'reviewedBy', 'reviewedAt', 'unapprovedBy', 'unapprovedAt', 'submittedAt', 'submittedBy']) allowed.add(f);
  for (const k of new Set([...Object.keys(prev), ...Object.keys(p)])) if (!allowed.has(k) && !same(prev[k], p[k])) throw new Error(`Đổi trạng thái ${label} riêng – không kèm sửa nội dung (trường "${k}").`);
  // trường duyệt do máy chủ ghi
  for (const f of ['reviewedBy', 'reviewedAt', 'unapprovedBy', 'unapprovedAt', 'submittedAt', 'submittedBy']) { if (prev[f] !== undefined) p[f] = prev[f]; else delete p[f]; }
  if (rule.kind !== 'run') {
    const note = String(p.reviewNote || '').trim();
    if (rule.note && (!note || note === String(prev.reviewNote || '').trim())) throw new Error(`Cần ghi lý do khi chuyển ${label} về "${to}".`);
    const now = new Date().toISOString();
    if (rule.kind === 'unapprove') { p.unapprovedBy = user.name; p.unapprovedAt = now; }
    if (to === 'Chờ duyệt') { p.reviewedBy = ''; p.reviewedAt = ''; p.submittedAt = now; if (ctx.key === 'mktMasterPlan') p.submittedBy = user.name; if (!note || note === String(prev.reviewNote || '').trim()) p.reviewNote = ''; }
    else { p.reviewedBy = user.name; p.reviewedAt = now; }
    stamp(p, user, (rule.kind === 'unapprove' ? `Huỷ duyệt: ${from} → ${to}` : `Xem lại: ${from} → ${to}`) + (note ? ' · ' + note.slice(0, 200) : ''));
    audit(user.username, ctx.key || 'mktPlans', rule.kind, p.id, `${from} → ${to}`);
  } else {
    if (ctx.key !== 'mktMasterPlan' && p.reviewNote !== prev.reviewNote) p.reviewNote = prev.reviewNote; // lý do duyệt do người duyệt ghi
    stamp(p, user, (rule.back ? 'Lùi trạng thái: ' : 'Chuyển trạng thái: ') + from + ' → ' + to);
  }
  return true;
}
export function checkMktWrite(key, op, user, scope, getKey) {
  // V4.7: kế hoạch tổng thể (duyệt từng hạng mục), ngân sách năm, danh mục nguồn Lead / kênh
  if (MASTER_KEYS.has(key)) return checkMasterWrite(key, op, user, scope, getKey);
  if (!['mktTasks', 'mktPlans', 'mktGoals', 'mktTeam'].includes(key)) return;
  const admin = user?.role === 'admin';
  if (key === 'mktTeam') { if (!admin && !['mkt_lead', 'bod'].includes(user?.role)) throw new Error('Chỉ Admin hoặc Trưởng phòng Marketing được phân công nhân sự & brand.'); if (!admin && op.type === 'set' && (op.value?.leadCanApprove ?? false) !== ((getKey('mktTeam') || {}).leadCanApprove ?? false)) throw new Error('Chỉ Admin được giao quyền duyệt kế hoạch.'); return; }
  const mgr = admin || isMktManager(user, scope);
  const current = new Map((getKey(key) || []).map(r => [String(r.id), r]));
  const ups = op.type === 'set' ? (Array.isArray(op.value) ? op.value : []) : (op.upserts || []);
  const dels = op.type === 'set' ? [...current.keys()].filter(id => !ups.some(x => String(x.id) === id)) : (op.deletes || []);

  if (key === 'mktGoals') {
    const changed = ups.some(g => !same(current.get(String(g.id)), g)) || dels.some(id => current.has(String(id)));
    if (changed && !mgr) throw new Error('Chỉ Trưởng phòng Marketing hoặc Admin được đặt mục tiêu.');
    return;
  }
  if (key === 'mktTasks') {
    for (const id of dels) { const prev = current.get(String(id)); if (prev && !mgr && !(isMe(user, ownerOf(prev)) && isMe(user, prev.createdBy))) throw new Error('Chỉ Trưởng phòng Marketing được xoá việc đã giao.'); }
    for (const t of ups) {
      const prev = current.get(String(t.id)); if (prev && same(prev, t)) continue;
      if (!String(t.title || '').trim()) throw new Error('Việc cần có tên.');
      if (mgr) { if (!prev) { t.createdBy = t.createdBy || user.name; } continue; }
      if (!prev) { if (!isMe(user, t.owner) && !isMe(user, t.ownerId)) throw new Error('Nhân viên chỉ tạo việc cho chính mình. Trưởng phòng Marketing giao việc cho người khác.'); t.createdBy = user.name; continue; }
      if (!isMe(user, prev.owner) && !isMe(user, prev.ownerId)) throw new Error('Chỉ người được giao hoặc Trưởng phòng được cập nhật việc này.');
      const selfMade = isMe(user, prev.createdBy);
      if (!selfMade) for (const k of new Set([...Object.keys(prev), ...Object.keys(t)])) if (!TASK_STAFF_FIELDS.has(k) && k !== 'createdById' && !same(prev[k], t[k])) throw new Error(`Việc do Trưởng phòng giao: nhân viên chỉ cập nhật trạng thái, tiến độ, kết quả. Trường "${k}" do Trưởng phòng điều chỉnh.`);
    }
    return;
  }
  // ---- Kế hoạch & duyệt
  const approver = canApprovePlan(user, getKey);
  for (const id of dels) {
    const p = current.get(String(id)); if (!p) continue;
    if (admin) continue;
    if (['Đã duyệt', 'Đang chạy', 'Hoàn thành'].includes(p.status)) throw new Error('Kế hoạch đã duyệt không xoá được (chỉ Admin).');
    if (!mgr && !isMe(user, ownerOf(p))) throw new Error('Không có quyền xoá kế hoạch này.');
  }
  for (const p of ups) {
    const prev = current.get(String(p.id));
    if (prev && same(prev, p)) continue;
    if (!String(p.name || '').trim()) throw new Error('Kế hoạch cần có tên.');
    const from = prev?.status || 'Nháp', to = p.status || 'Nháp';
    if (!PLAN_STATUS.includes(to)) throw new Error('Trạng thái kế hoạch không hợp lệ.');
    const mine = isMe(user, ownerOf(prev || p));
    logStatus(p, prev, from, to, user); // V5.7: lịch sử đổi trạng thái do máy chủ ghi (ai, khi nào, từ → đến)
    if (!prev) {
      if (!mgr && !mine) throw new Error('Nhân viên chỉ lập kế hoạch cho chính mình.');
      if (!['Nháp', 'Chờ duyệt'].includes(to)) throw new Error('Kế hoạch mới phải ở trạng thái Nháp hoặc Chờ duyệt.');
    } else if (!mgr && !mine) throw new Error('Không có quyền sửa kế hoạch của nhân viên khác.');
    // tệp đính kèm phải là tệp đã tải lên máy chủ
    for (const f of p.files || []) { const row = fileRow(f.id); if (!row) throw new Error('Tệp đính kèm không hợp lệ: ' + (f.name || f.id)); f.name = row.name; f.size = row.size; f.type = row.mime; }
    // V5.7: chuyển xuôi / NGƯỢC trong nhóm đã duyệt, huỷ duyệt, xem lại kế hoạch bị từ chối
    if (prev && to !== from && freeMove(p, prev, from, to, user, { approver, owner: mgr || mine, allowed: RUN_FIELDS, key })) continue;
    // quyết định duyệt
    const decision = ['Đã duyệt', 'Từ chối', 'Cần sửa'].includes(to) && to !== from;
    if (decision) {
      if (from !== 'Chờ duyệt') throw new Error('Chỉ duyệt kế hoạch đang "Chờ duyệt".');
      if (!approver) throw new Error('Chỉ người được giao quyền duyệt (Admin) mới duyệt kế hoạch.');
      if (to === 'Đã duyệt') {
        const files = p.files || [];
        if (!files.length) throw new Error('Kế hoạch chưa có file đính kèm – không thể duyệt.');
        const seen = viewedMap(user, files.map(f => f.id));
        const notSeen = files.filter(f => !seen[f.id]);
        if (notSeen.length) throw new Error('Anh/chị cần mở xem hết file kế hoạch trước khi duyệt: ' + notSeen.map(f => f.name).join(', ') + '.');
      }
      if (to !== 'Đã duyệt' && !String(p.reviewNote || '').trim()) throw new Error('Cần ghi lý do khi trả lại hoặc từ chối kế hoạch.');
      p.reviewedBy = user.name; p.reviewedAt = new Date().toISOString();
      stamp(p, user, to === 'Đã duyệt' ? 'Duyệt kế hoạch' : (to === 'Cần sửa' ? 'Trả lại cần sửa: ' : 'Từ chối: ') + String(p.reviewNote || '').slice(0, 200));
      audit(user.username, 'mktPlans', 'review', p.id, to);
      continue;
    }
    if (to === 'Chờ duyệt' && from !== 'Chờ duyệt') {
      if (!['Nháp', 'Cần sửa'].includes(from)) throw new Error('Chỉ gửi duyệt kế hoạch Nháp hoặc Cần sửa.');
      if (!(p.files || []).length) throw new Error('Kế hoạch phải có ít nhất 1 file đính kèm (PDF, Word, Excel, PowerPoint…) mới gửi duyệt được.');
      p.submittedAt = new Date().toISOString(); p.reviewedBy = ''; p.reviewedAt = '';
      stamp(p, user, 'Gửi duyệt');
      continue;
    }
    // các thay đổi khác
    if (admin) continue;
    // V4.6.2: Nháp / Cần sửa chỉ được lưu lại hoặc gửi duyệt – không nhảy thẳng sang Đang chạy / Hoàn thành khi chưa được duyệt
    if (OWNER_EDITABLE.has(from) && to !== from && to !== 'Nháp') throw new Error(`Không chuyển được kế hoạch từ "${from}" sang "${to}" – cần gửi duyệt trước.`);
    if (prev && (from === 'Chờ duyệt' || ['Đã duyệt', 'Đang chạy', 'Hoàn thành', 'Từ chối'].includes(from))) {
      const allowed = from === 'Chờ duyệt' ? (to === 'Nháp' ? null : new Set(['comments', 'updatedAt', 'updatedBy'])) : (from === 'Từ chối' ? new Set(['comments', 'updatedAt', 'updatedBy']) : RUN_FIELDS);
      if (allowed) for (const k of new Set([...Object.keys(prev), ...Object.keys(p)])) if (!allowed.has(k) && k !== 'createdById' && !same(prev[k], p[k])) throw new Error(from === 'Chờ duyệt' ? 'Kế hoạch đang chờ duyệt – rút về Nháp trước khi sửa.' : `Kế hoạch ${from.toLowerCase()}: chỉ cập nhật tiến độ, chi phí thực tế và kết quả.`);
      const flow = { 'Đã duyệt': ['Đã duyệt', 'Đang chạy'], 'Đang chạy': ['Đang chạy', 'Hoàn thành'], 'Hoàn thành': ['Hoàn thành'], 'Từ chối': ['Từ chối'], 'Chờ duyệt': ['Chờ duyệt', 'Nháp'] }[from];
      if (flow && !flow.includes(to)) throw new Error(`Không chuyển được kế hoạch từ "${from}" sang "${to}".`);
      if (to !== from) stamp(p, user, from === 'Chờ duyệt' ? 'Rút lại về Nháp' : 'Chuyển sang ' + to);
    } else if (prev && !OWNER_EDITABLE.has(from)) throw new Error('Không sửa được kế hoạch ở trạng thái này.');
    if (!prev && to === 'Nháp') stamp(p, user, 'Tạo kế hoạch');
  }
}

// ---------- V4.7 · Kế hoạch tổng thể: duyệt từng hạng mục ----------
let PLANCALC = null;
export function planCalc() {
  if (PLANCALC) return PLANCALC;
  const src = fs.readFileSync(path.join(ROOT, 'public/assets/js/v47/mkt-plan.js'), 'utf8');
  const m = { exports: {} };
  new Function('module', 'window', src)(m, undefined);
  return (PLANCALC = m.exports);
}
export const MASTER_KEYS = new Set(['mktMasterPlan', 'mktMasterCfg', 'leadSources', 'mktChannels']);
/** Trưởng phòng Marketing hoặc Admin: duyệt hạng mục, đặt ngân sách, quản lý danh mục nguồn / kênh. */
export const canApproveMaster = user => user?.role === 'admin' || user?.role === 'bod' || user?.role === 'mkt_lead';
const HEX = /^#[0-9a-fA-F]{6}$/;
const finiteNonNeg = (v, label) => { if (v === undefined || v === null || v === '') return; const n = Number(v); if (!Number.isFinite(n) || n < 0) throw new Error(`${label} phải là số không âm.`); };
function checkMonthMap(obj, label) {
  if (obj === undefined || obj === null) return;
  if (typeof obj !== 'object' || Array.isArray(obj)) throw new Error(label + ' không hợp lệ.');
  for (const [k, v] of Object.entries(obj)) { if (!/^(1[0-2]|[1-9])$/.test(k)) throw new Error(label + ': tháng không hợp lệ.'); finiteNonNeg(v, label + ' tháng ' + k); }
}
function validItem(p) {
  if (!/^\d{4}$/.test(String(p.year || ''))) throw new Error('Hạng mục cần có năm kế hoạch.');
  if (String(p.channel || '').length > 80) throw new Error('Tên kênh quá dài.');
  if (String(p.action || '').length > 4000 || String(p.note || '').length > 2000) throw new Error('Nội dung hạng mục quá dài.');
  if (p.months !== undefined && (!Array.isArray(p.months) || p.months.some(m => !Number.isInteger(Number(m)) || Number(m) < 1 || Number(m) > 12))) throw new Error('Tháng chạy không hợp lệ.');
  for (const [k, l] of [['qty', 'Số lượng'], ['unitPrice', 'Đơn giá'], ['cost', 'Chi phí'], ['progress', 'Tiến độ']]) finiteNonNeg(p[k], l);
  if (p.costMode !== undefined && !['month', 'total'].includes(p.costMode)) throw new Error('Cách tính chi phí không hợp lệ.');
  checkMonthMap(p.monthCost, 'Chi phí kế hoạch'); checkMonthMap(p.monthActual, 'Thực chi'); 
  if (p.monthNote !== undefined && (typeof p.monthNote !== 'object' || Array.isArray(p.monthNote) || JSON.stringify(p.monthNote).length > 4000)) throw new Error('Ghi chú tháng không hợp lệ.');
  if (p.taskIds !== undefined && (!Array.isArray(p.taskIds) || p.taskIds.length > 100)) throw new Error('Danh sách việc liên kết không hợp lệ.');
}
function checkCatalog(key, op, user, getKey) {
  const label = key === 'leadSources' ? 'nguồn Lead' : 'kênh Marketing';
  const current = new Map((Array.isArray(getKey(key)) ? getKey(key) : []).map(r => [String(r.id), r]));
  const ups = op.type === 'set' ? (Array.isArray(op.value) ? op.value : null) : (op.upserts || []);
  if (!ups) throw new Error('Danh mục ' + label + ' không hợp lệ.');
  const dels = op.type === 'set' ? [...current.keys()].filter(id => !ups.some(x => String(x?.id) === id)) : (op.deletes || []).filter(id => current.has(String(id)));
  const changed = ups.some(x => !same(current.get(String(x?.id)), x)) || dels.length;
  if (!changed) return;
  if (!canApproveMaster(user)) throw new Error(`Chỉ Admin hoặc Trưởng phòng Marketing được sửa danh mục ${label}.`);
  if (dels.length && user.role !== 'admin') throw new Error(`Không xoá ${label} được – hãy ẩn để giữ dữ liệu cũ (chỉ Admin xoá hẳn).`);
  const names = new Set();
  const final = op.type === 'set' ? ups : [...new Map([...current, ...ups.map(x => [String(x?.id), x])]).values()].filter(x => !dels.includes(String(x?.id)));
  for (const s of final) {
    const n = String(s?.name || '').trim();
    if (!n || n.length > 60) throw new Error(`Tên ${label} cần từ 1–60 ký tự.`);
    if (/[<>"`]/.test(n)) throw new Error(`Tên ${label} có ký tự không hợp lệ.`);
    if (names.has(n.toLowerCase())) throw new Error(`Trùng tên ${label}: ${n}`);
    names.add(n.toLowerCase());
    if (s.color !== undefined && s.color !== '' && !HEX.test(String(s.color))) throw new Error(`Màu ${label} không hợp lệ (dạng #rrggbb).`);
  }
}
function checkMasterWrite(key, op, user, scope, getKey) {
  if (key === 'leadSources' || key === 'mktChannels') return checkCatalog(key, op, user, getKey);
  const admin = user?.role === 'admin';
  if (key === 'mktMasterCfg') {
    if (op.type !== 'set') throw new Error('Cấu hình ngân sách không hợp lệ.');
    if (same(getKey('mktMasterCfg'), op.value)) return;
    if (!canApproveMaster(user)) throw new Error('Chỉ Admin hoặc Trưởng phòng Marketing được đặt ngân sách kế hoạch tổng thể.');
    const v = op.value;
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Cấu hình ngân sách không hợp lệ.');
    for (const [y, c] of Object.entries(v.years || {})) {
      if (!/^\d{4}$/.test(y) || !c || typeof c !== 'object') throw new Error('Năm kế hoạch không hợp lệ.');
      finiteNonNeg(c.budget, 'Ngân sách năm'); finiteNonNeg(c.pct, '% mục tiêu doanh thu');
      if (c.quarters !== undefined && (!Array.isArray(c.quarters) || c.quarters.length > 4)) throw new Error('Ngân sách quý không hợp lệ.');
      (c.quarters || []).forEach((q, i) => finiteNonNeg(q, 'Ngân sách quý ' + (i + 1)));
      if (String(c.title || '').length > 200) throw new Error('Tiêu đề kế hoạch quá dài.');
    }
    return;
  }
  // ---- mktMasterPlan: từng hạng mục
  const C = planCalc();
  const mkt = admin || MKT_ROLES.includes(user?.role);
  const mgr = admin || isMktManager(user, scope);
  const approver = canApproveMaster(user);
  const current = new Map((Array.isArray(getKey(key)) ? getKey(key) : []).map(r => [String(r.id), r]));
  const ups = op.type === 'set' ? (Array.isArray(op.value) ? op.value : []) : (op.upserts || []);
  const dels = op.type === 'set' ? [...current.keys()].filter(id => !ups.some(x => String(x?.id) === id)) : (op.deletes || []);
  const now = new Date().toISOString();
  const label = p => String(p?.channel || p?.action || p?.id || '').slice(0, 60);
  for (const id of dels) {
    const p = current.get(String(id)); if (!p) continue;
    if (!mkt) throw new Error('Chỉ Phòng Marketing được sửa kế hoạch tổng thể.');
    if (admin) continue;
    if (C.LIVE.includes(p.status)) throw new Error(`Hạng mục "${label(p)}" đã duyệt – không xoá được (chỉ Admin).`);
    if (p.status === 'Chờ duyệt' && !mgr) throw new Error(`Hạng mục "${label(p)}" đang chờ duyệt – rút lại trước khi xoá.`);
    if (!mgr && !isMe(user, p.owner)) throw new Error('Không có quyền xoá hạng mục của người khác.');
  }
  for (const p of ups) {
    const prev = current.get(String(p.id));
    if (prev && same(prev, p)) continue;
    if (!mkt) throw new Error('Chỉ Phòng Marketing được sửa kế hoạch tổng thể.');
    validItem(p);
    const from = prev?.status || 'Nháp', to = p.status || 'Nháp';
    if (!C.STATUS.includes(to)) throw new Error('Trạng thái hạng mục không hợp lệ.');
    p.status = to;
    const sNote = p.statusNote, sUndo = p.statusUndo;
    // trường do máy chủ quản lý: lấy lại từ bản đang lưu
    for (const f of C.SERVER_FIELDS) { if (prev && prev[f] !== undefined) p[f] = structuredClone(prev[f]); else delete p[f]; }
    p.statusNote = sNote; p.statusUndo = sUndo; logStatus(p, prev, from, to, user); // V5.7
    p.history = Array.isArray(p.history) ? p.history : [];
    if (p.planId && !(getKey('mktPlans') || []).some(x => String(x.id) === String(p.planId))) throw new Error('Kế hoạch chi tiết liên kết không tồn tại.');
    if (!prev) {
      if (!mgr && !isMe(user, p.owner)) throw new Error('Nhân viên chỉ lập hạng mục do chính mình phụ trách.');
      if (!['Nháp', 'Chờ duyệt'].includes(to)) throw new Error('Hạng mục mới phải ở trạng thái Nháp hoặc Chờ duyệt.');
      delete p.reviewNote; p.createdBy = user.name; p.createdAt = now; stamp(p, user, 'Tạo hạng mục');
      if (to === 'Chờ duyệt') { C.transition({ ...p, status: 'Nháp' }, 'submit'); p.submittedAt = now; p.submittedBy = user.name; stamp(p, user, 'Gửi duyệt'); }
      continue;
    }
    if (!mgr && !isMe(user, prev.owner)) throw new Error('Không có quyền sửa hạng mục của nhân viên khác.');
    if (!mgr && !isMe(user, p.owner)) throw new Error('Nhân viên không chuyển hạng mục cho người khác.');
    const changedKeys = [...new Set([...Object.keys(prev), ...Object.keys(p)])].filter(k => k !== 'history' && !C.SERVER_FIELDS.includes(k) && !same(prev[k], p[k]));
    const only = allowed => { const bad = changedKeys.find(k => !allowed.includes(k)); return bad; };
    // V5.7: xuôi / ngược trong nhóm đã duyệt, huỷ duyệt (người duyệt), xem lại hạng mục bị từ chối
    if (to !== from && freeMove(p, prev, from, to, user, { approver, owner: mgr || isMe(user, prev.owner), allowed: C.RUN_FIELDS, key })) continue;
    // quyết định duyệt
    if (from === 'Chờ duyệt' && ['Đã duyệt', 'Cần sửa', 'Từ chối'].includes(to)) {
      if (!approver) throw new Error('Chỉ Trưởng phòng Marketing hoặc Admin được duyệt hạng mục.');
      if (only(['status', 'reviewNote', 'updatedAt', 'updatedBy'])) throw new Error('Khi duyệt không được sửa nội dung hạng mục – trả lại để người lập điều chỉnh.');
      if (to !== 'Đã duyệt' && !String(p.reviewNote || '').trim()) throw new Error('Cần ghi lý do khi trả lại hoặc từ chối hạng mục.');
      p.reviewedBy = user.name; p.reviewedAt = now;
      if (to === 'Đã duyệt') { p.approvedMonths = C.monthPlan(p); p.approvedCost = p.approvedMonths.reduce((a, b) => a + b, 0); }
      stamp(p, user, to === 'Đã duyệt' ? 'Duyệt hạng mục · ' + p.approvedCost.toLocaleString('vi-VN') + ' đ' : (to === 'Cần sửa' ? 'Trả lại cần sửa: ' : 'Từ chối: ') + String(p.reviewNote || '').slice(0, 200));
      audit(user.username, key, 'review', p.id, to);
      continue;
    }
    // mở lại hạng mục đã duyệt để điều chỉnh ngân sách
    if (C.LIVE.includes(from) && from !== 'Hoàn thành' && to === 'Cần sửa') {
      if (!approver) throw new Error('Chỉ Trưởng phòng Marketing hoặc Admin được mở lại hạng mục đã duyệt.');
      if (only(['status', 'reviewNote', 'updatedAt', 'updatedBy'])) throw new Error('Mở lại hạng mục trước, sau đó mới điều chỉnh ngân sách.');
      if (!String(p.reviewNote || '').trim()) throw new Error('Cần ghi lý do khi mở lại hạng mục đã duyệt.');
      p.reviewedBy = user.name; p.reviewedAt = now; stamp(p, user, 'Mở lại để điều chỉnh: ' + String(p.reviewNote).slice(0, 200));
      audit(user.username, key, 'reopen', p.id, '');
      continue;
    }
    if (C.EDITABLE.includes(from)) {
      if (to === 'Chờ duyệt') { C.transition({ ...p, status: from }, 'submit'); p.submittedAt = now; p.submittedBy = user.name; p.reviewedBy = ''; p.reviewedAt = ''; stamp(p, user, 'Gửi duyệt'); continue; }
      if (to !== from && to !== 'Nháp') throw new Error(`Không chuyển được hạng mục từ "${from}" sang "${to}" – cần gửi duyệt trước.`);
      if (changedKeys.includes('reviewNote')) p.reviewNote = prev.reviewNote; // lý do duyệt do người duyệt ghi
      continue;
    }
    if (from === 'Chờ duyệt') {
      if (to === 'Nháp') { if (only(['status', 'updatedAt', 'updatedBy', 'comments'])) throw new Error('Rút hạng mục về Nháp trước, sau đó mới sửa.'); stamp(p, user, 'Rút lại về Nháp'); continue; }
      if (to !== 'Chờ duyệt' || only(['comments', 'updatedAt', 'updatedBy'])) throw new Error(`Hạng mục "${label(p)}" đang chờ duyệt – rút về Nháp trước khi sửa.`);
      continue;
    }
    if (from === 'Từ chối') { if (to !== 'Từ chối' || only(['comments', 'updatedAt', 'updatedBy'])) throw new Error('Hạng mục đã bị từ chối – không sửa được, hãy tạo hạng mục mới.'); continue; }
    // Đã duyệt / Đang chạy / Hoàn thành: khoá ngân sách
    const bad = only(C.RUN_FIELDS);
    if (bad) throw new Error(`Hạng mục "${label(p)}" đã duyệt – ngân sách đã khoá, chỉ cập nhật thực chi, tiến độ, kết quả (trường "${bad}"). Cần Trưởng phòng mở lại nếu muốn điều chỉnh.`);
    const flow = { 'Đã duyệt': ['Đã duyệt', 'Đang chạy', 'Hoàn thành'], 'Đang chạy': ['Đang chạy', 'Hoàn thành'], 'Hoàn thành': ['Hoàn thành'] }[from];
    if (!flow.includes(to)) throw new Error(`Không chuyển được hạng mục từ "${from}" sang "${to}".`);
    if (to !== from) stamp(p, user, 'Chuyển sang ' + to);
  }
}

// ---------- Hoa hồng Marketing (dùng chung mã tính với giao diện) ----------
let CALC = null;
function calc() {
  if (CALC) return CALC;
  const src = fs.readFileSync(path.join(ROOT, 'public/assets/js/v41/mkt-calc.js'), 'utf8');
  const m = { exports: {} };
  new Function('module', 'window', src)(m, undefined);
  return (CALC = m.exports);
}
export function mktCommission(user, getKey, scope, q = {}) {
  const users = db.prepare('SELECT id, name, username, role, team, active FROM users').all();
  const res = calc().compute({
    contracts: getKey('contracts') || [], receipts: getKey('receipts') || [], deals: getKey('deals') || [], leads: getKey('leads') || [],
    payouts: getKey('commissionPayouts') || [], users, cfg: getKey('mktCommission') || {}, from: q.from || '', to: q.to || ''
  });
  const lv = user.role === 'admin' ? 'all' : scope.level('mktTasks');
  const me = u => u && u.id === user.id;
  let rows = res.rows, people = res.people;
  if (lv !== 'all') {
    const allowed = new Set(users.filter(u => me(u) || (lv === 'team' && MKT_ROLES.includes(u.role) && (!norm(user.team) || norm(u.team) === norm(user.team)))).map(u => u.id));
    rows = rows.filter(r => allowed.has(r.mktId)); people = people.filter(p => allowed.has(p.mktId));
  }
  if (q.person) { rows = rows.filter(r => String(r.mktId) === String(q.person)); people = people.filter(p => String(p.mktId) === String(q.person)); }
  // MKT không xem hợp đồng / phiếu thu: chỉ trả số tổng đã thu và hoa hồng
  return { ok: true, cfg: res.cfg, rows, people, totals: calc().totals(people) };
}
