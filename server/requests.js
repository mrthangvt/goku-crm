// Goku CRM V3.8 · Yêu cầu duyệt chỉnh sửa dữ liệu
// Sales chỉ tự sửa / xoá Lead do chính mình tạo. Lead do Marketing hoặc hệ thống giao cho Sales:
//   - Sales vẫn chăm sóc được (trạng thái, phân loại, điểm, ghi chú, lịch hẹn)
//   - sửa thông tin chính (tên, liên hệ, nguồn, chiến dịch, người phụ trách…) hoặc xoá → gửi yêu cầu, quản lý duyệt mới áp dụng
// Quy tắc theo vai trò cấu hình được: dataScopes.editPolicy[role] = 'approval' | 'free'
import { db, audit } from './db.js';
import { makeScope, allUsers } from './scope.js';
import { notifyUsers } from './push.js';

db.exec(`CREATE TABLE IF NOT EXISTS change_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  module TEXT NOT NULL, record_id TEXT NOT NULL, record_name TEXT, action TEXT NOT NULL,
  changes TEXT, before TEXT, reason TEXT,
  requested_by TEXT, requested_by_id INTEGER, requested_by_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending', decided_by TEXT, decided_at TEXT, note TEXT
);
CREATE INDEX IF NOT EXISTS change_requests_status ON change_requests(status);`);

export const LEAD_PROTECTED = ['name', 'person', 'phone', 'email', 'service', 'source', 'campaign', 'sales', 'mktOwner', 'customer', 'company', 'created', 'createdBy', 'createdById', 'customAttributes'];
export const LEAD_FIELD_LABELS = { name: 'Tên Lead', person: 'Người liên hệ', phone: 'Số điện thoại', email: 'Email', service: 'Dịch vụ', source: 'Nguồn', campaign: 'Chiến dịch', sales: 'Sales phụ trách', mktOwner: 'Marketing phụ trách', customer: 'Khách hàng', company: 'Công ty', customAttributes: 'Trường tuỳ biến' };
export const DEFAULT_EDIT_POLICY = { sales: 'approval', mkt_staff: 'approval', account_staff: 'approval' };

const norm = v => String(v ?? '').trim().toLowerCase();
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export function editPolicy(user, getKey) {
  if (!user || user.role === 'admin') return 'free';
  const ds = getKey('dataScopes') || {}, p = ds.editPolicy || {};
  const own = ds.users?.[String(user.id)]?.editPolicy; // V4.0: theo từng nhân viên
  if (own === 'approval' || own === 'free') return own;
  return p[user.role] || DEFAULT_EDIT_POLICY[user.role] || 'free';
}
export function isOwnRecord(user, r) {
  if (!r) return true;
  if (r.createdById !== undefined && r.createdById !== null && r.createdById !== '') return String(r.createdById) === String(user.id);
  return [norm(user.name), norm(user.username)].includes(norm(r.createdBy));
}
/** Chặn ở máy chủ: thao tác trên Lead người khác giao cần duyệt */
export function checkLeadEdit(op, user, getKey) {
  if (editPolicy(user, getKey) !== 'approval') return;
  const cur = new Map((getKey('leads') || []).map(l => [String(l.id), l]));
  const ups = op.type === 'set' ? (op.value || []) : (op.upserts || []);
  for (const l of ups) {
    const prev = cur.get(String(l.id));
    if (!prev || isOwnRecord(user, prev)) continue;
    const changed = LEAD_PROTECTED.filter(f => f !== 'createdById' && !same(prev[f], l[f]));
    if (changed.length) throw new Error(`Lead "${prev.name || l.id}" do Marketing/hệ thống giao: sửa ${changed.map(f => LEAD_FIELD_LABELS[f] || f).join(', ')} cần quản lý duyệt. Hãy gửi yêu cầu chỉnh sửa.`);
  }
  const dels = op.type === 'set' ? [] : (op.deletes || []);
  for (const id of dels) { const prev = cur.get(String(id)); if (prev && !isOwnRecord(user, prev)) throw new Error(`Lead "${prev.name || id}" do Marketing/hệ thống giao: xoá cần quản lý duyệt.`); }
}

const row = r => r && ({ ...r, changes: JSON.parse(r.changes || '{}'), before: JSON.parse(r.before || '{}') });
function canApprove(user, getKey, module, recordId) {
  if (user.role === 'admin') return true;
  const s = makeScope(user, getKey);
  if (!['team', 'all'].includes(s.level(module))) return false;
  return s.visibleIds(module).has(String(recordId));
}
export function createRequest(body, user, getKey) {
  const module = 'leads';
  const rec = (getKey(module) || []).find(x => String(x.id) === String(body.recordId));
  if (!rec) throw new Error('Không tìm thấy Lead.');
  const s = makeScope(user, getKey);
  if (!s.visibleIds(module).has(String(rec.id))) throw new Error('Lead không thuộc phạm vi của anh/chị.');
  const action = body.action === 'delete' ? 'delete' : 'update';
  const changes = {};
  if (action === 'update') {
    for (const [f, v] of Object.entries(body.changes || {})) if (LEAD_PROTECTED.includes(f) && f !== 'createdById' && f !== 'createdBy' && !same(rec[f], v)) changes[f] = v;
    if (!Object.keys(changes).length) throw new Error('Không có thay đổi cần duyệt.');
  }
  const before = Object.fromEntries(Object.keys(changes).map(f => [f, rec[f] ?? null]));
  const dup = db.prepare("SELECT id FROM change_requests WHERE module=? AND record_id=? AND requested_by=? AND status='pending'").get(module, String(rec.id), user.username);
  if (dup) db.prepare("UPDATE change_requests SET status='superseded', decided_at=datetime('now') WHERE id=?").run(dup.id);
  const r = db.prepare('INSERT INTO change_requests(module,record_id,record_name,action,changes,before,reason,requested_by,requested_by_id,requested_by_name) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(module, String(rec.id), String(rec.name || '').slice(0, 200), action, JSON.stringify(changes), JSON.stringify(before), String(body.reason || '').slice(0, 1000), user.username, user.id, user.name);
  audit(user.username, module, 'request-' + action, rec.id, Object.keys(changes).join(','));
  // Goku Bell: báo cho người duyệt (trưởng phòng / quản lý thấy Lead này)
  try {
    const ids = db.prepare('SELECT * FROM users WHERE active=1').all().filter(u => u.id !== user.id && canApprove(u, getKey, module, rec.id)).map(u => u.id);
    notifyUsers(ids, 'approval', { title: '✎ Yêu cầu chờ duyệt', body: `${user.name} đề nghị ${action === 'delete' ? 'xoá' : 'sửa'} Lead: ${String(rec.name || '').slice(0, 80)}`, url: '/#leads', tag: 'req-' + r.lastInsertRowid, ref: { type: 'lead', id: rec.id } }, getKey);
  } catch (e) { console.error('[push]', e.message); }
  return { ok: true, id: Number(r.lastInsertRowid) };
}
export function listRequests(user, getKey) {
  const rows = db.prepare("SELECT * FROM change_requests WHERE status IN ('pending','approved','rejected') ORDER BY id DESC LIMIT 300").all().map(row);
  const mine = rows.filter(r => r.requested_by === user.username);
  const toApprove = rows.filter(r => r.status === 'pending' && r.requested_by !== user.username && canApprove(user, getKey, r.module, r.record_id));
  return { ok: true, mine: mine.slice(0, 50), toApprove, canApprove: user.role === 'admin' || ['team', 'all'].includes(makeScope(user, getKey).level('leads')) };
}
export function decideRequest(id, body, user, getKey, serverUpdate) {
  const r = row(db.prepare('SELECT * FROM change_requests WHERE id=?').get(Number(id)));
  if (!r) throw new Error('Không tìm thấy yêu cầu.');
  if (r.status !== 'pending') throw new Error('Yêu cầu đã được xử lý.');
  if (r.requested_by === user.username && user.role !== 'admin') throw new Error('Không tự duyệt yêu cầu của mình.');
  if (!canApprove(user, getKey, r.module, r.record_id)) throw new Error('Anh/chị không có quyền duyệt yêu cầu này.');
  const approve = body.approve === true;
  if (approve) {
    serverUpdate(r.module, list => {
      const arr = Array.isArray(list) ? list : [];
      const i = arr.findIndex(x => String(x.id) === String(r.record_id));
      if (i < 0) throw new Error('Lead không còn tồn tại.');
      if (r.action === 'delete') { arr.splice(i, 1); return arr; }
      const stamp = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
      arr[i] = { ...arr[i], ...r.changes };
      const notes = Array.isArray(arr[i].note) ? arr[i].note : [];
      arr[i].note = [...notes, { text: `Đã duyệt chỉnh sửa (${Object.keys(r.changes).map(f => LEAD_FIELD_LABELS[f] || f).join(', ')}) do ${r.requested_by_name} đề xuất · duyệt bởi ${user.name}`, date: stamp }];
      return arr;
    }, user.username);
  }
  db.prepare("UPDATE change_requests SET status=?, decided_by=?, decided_at=datetime('now'), note=? WHERE id=?").run(approve ? 'approved' : 'rejected', user.name, String(body.note || '').slice(0, 500), r.id);
  audit(user.username, r.module, approve ? 'approve' : 'reject', r.record_id, `#${r.id} ${r.action}`);
  if (r.requested_by_id) notifyUsers([r.requested_by_id], 'approval', { title: approve ? '✓ Yêu cầu đã được duyệt' : '✕ Yêu cầu bị từ chối', body: `${r.record_name || 'Lead'} · ${user.name}${body.note ? ' · ' + String(body.note).slice(0, 80) : ''}`, url: '/#leads', tag: 'req-' + r.id, ref: { type: 'lead', id: r.record_id } }, getKey);
  return { ok: true, status: approve ? 'approved' : 'rejected' };
}
