// Goku CRM V5.1 · Quản trị V5.1 (Ban giám đốc BOD, tài khoản, thứ tự menu)
// - Admin đổi tên đăng nhập (username) của tài khoản: đúng định dạng, không trùng; đăng nhập bằng tên mới ngay.
// - Admin xoá hẳn tài khoản: không tự xoá, không xoá Admin cuối cùng, phải gõ lại tên đăng nhập để xác nhận.
//   Gỡ phiên đăng nhập, thiết bị nhận thông báo, hộp thông báo, tuỳ chọn cá nhân, thành viên nhóm chat, ảnh đại diện,
//   phân quyền riêng. Dữ liệu CRM ghi theo HỌ TÊN (Lead, Cơ hội, Khách hàng, hợp đồng, hoa hồng…) được giữ nguyên.
// - Ban giám đốc (bod): xem danh sách tài khoản, đổi phòng / vai trò / chức danh của tài khoản KHÔNG phải Admin / BOD.
//   Tạo / xoá / khoá tài khoản, đặt mật khẩu, cấu hình hệ thống (AI, Zalo, Lark, phân quyền, menu) vẫn chỉ Admin.
// - Thứ tự menu trái lưu ở khoá quản trị `v24.menuOrder` (v24 thuộc ADMIN_KEYS → chỉ Admin ghi được, đồng bộ mọi máy).
import fs from 'node:fs';
import path from 'node:path';
import { db, audit } from './db.js';
import { ROLES } from './auth.js';
import { removeUserSubs } from './push.js';
import { syncAuto as chatSync } from './chat.js';
import { serverUpdate } from './state.js';
import { AVATAR_DIR } from './profile.js';
import { mount as mountQuoteDrive } from './quote-drive.js'; // V5.10

const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
export const USERNAME_RE = /^[a-z0-9._-]{3,40}$/;
// Vai trò Ban giám đốc không được gán / sửa (chỉ Admin)
const PROTECTED_ROLES = ['admin', 'bod'];
// Trường Ban giám đốc được đổi ở tài khoản nhân viên
const BOD_FIELDS = ['role', 'team', 'title', 'level', 'prodTeam'];

/** Kiểm tra quyền khi Ban giám đốc sửa tài khoản (gọi từ PATCH /api/users/:id trong index.js). Ném lỗi nếu vượt quyền. */
export function bodUserPatch(actor, target, body) {
  if (!actor || actor.role !== 'bod') return;
  if (target.id === actor.id) throw fail('Ban giám đốc không tự sửa vai trò / phòng ban của mình – liên hệ Admin.', 403);
  if (PROTECTED_ROLES.includes(target.role)) throw fail('Ban giám đốc không sửa tài khoản Admin hoặc Ban giám đốc khác.', 403);
  const extra = Object.keys(body || {}).filter(k => !BOD_FIELDS.includes(k));
  if (extra.length) throw fail('Ban giám đốc chỉ được đổi vai trò, phòng / nhóm, chức danh, cấp bậc và team sản xuất. Tạo, xoá, khoá tài khoản, mật khẩu, phạm vi dữ liệu do Admin thực hiện.', 403);
  if (body.role !== undefined && PROTECTED_ROLES.includes(body.role)) throw fail('Chỉ Admin được cấp vai trò Quản trị hệ thống hoặc Ban giám đốc.', 403);
}

export function renameUsername(actor, id, raw) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(Number(id));
  if (!u) throw fail('Không tìm thấy tài khoản.', 404);
  const username = String(raw || '').trim().toLowerCase();
  if (!USERNAME_RE.test(username)) throw fail('Tên đăng nhập 3–40 ký tự, chỉ gồm chữ thường không dấu, số, dấu chấm, gạch.');
  if (username === u.username) return u;
  if (db.prepare('SELECT 1 FROM users WHERE username=? AND id<>?').get(username, u.id)) throw fail('Tên đăng nhập này đã có người dùng.', 409);
  db.prepare('UPDATE users SET username=? WHERE id=?').run(username, u.id);
  audit(actor.username, 'users', 'rename-username', u.id, `${u.username} → ${username}`);
  return db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
}

export function deleteUser(actor, id, confirm) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(Number(id));
  if (!u) throw fail('Không tìm thấy tài khoản.', 404);
  if (u.id === actor.id) throw fail('Không thể tự xoá tài khoản đang dùng.');
  if (u.role === 'admin' && !db.prepare("SELECT 1 FROM users WHERE role='admin' AND active=1 AND id<>?").get(u.id)) throw fail('Không xoá Admin cuối cùng của hệ thống.');
  if (String(confirm || '').trim().toLowerCase() !== u.username) throw fail('Gõ lại đúng tên đăng nhập của tài khoản để xác nhận xoá.');
  const has = t => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
  const run = (sql, ...a) => db.prepare(sql).run(...a).changes;
  const out = { sessions: 0, devices: 0, chatGroups: 0 };
  db.exec('BEGIN IMMEDIATE');
  try {
    out.sessions = run('DELETE FROM sessions WHERE user_id=?', u.id);
    out.devices = db.prepare('SELECT COUNT(*) n FROM push_subs WHERE user_id=?').get(u.id).n;
    removeUserSubs(u.id);
    for (const t of ['notifications', 'user_prefs']) if (has(t)) run(`DELETE FROM ${t} WHERE user_id=?`, u.id);
    if (has('chat_members')) {
      // nhóm do người này làm trưởng nhóm → chuyển cho phó nhóm / thành viên vào sớm nhất (tin nhắn cũ giữ nguyên)
      const owned = db.prepare("SELECT channel_id FROM chat_members WHERE user_id=? AND role='owner'").all(u.id).map(r => r.channel_id);
      out.chatGroups = run('DELETE FROM chat_members WHERE user_id=?', u.id);
      for (const ch of owned) {
        const next = db.prepare("SELECT user_id FROM chat_members WHERE channel_id=? ORDER BY CASE role WHEN 'admin' THEN 0 ELSE 1 END, joined_at LIMIT 1").get(ch);
        if (next) { run("UPDATE chat_members SET role='owner' WHERE channel_id=? AND user_id=?", ch, next.user_id); run('UPDATE chat_channels SET owner_id=? WHERE id=?', next.user_id, ch); }
        else run('UPDATE chat_channels SET owner_id=NULL WHERE id=?', ch);
      }
      run('UPDATE chat_channels SET owner_id=NULL WHERE owner_id=? AND id NOT IN (SELECT channel_id FROM chat_members WHERE role=\'owner\')', u.id);
      for (const t of ['chat_mentions', 'chat_follows', 'chat_labels']) if (has(t)) run(`DELETE FROM ${t} WHERE user_id=?`, u.id);
    }
    run('DELETE FROM users WHERE id=?', u.id);
    db.exec('COMMIT');
  } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
  // ảnh đại diện & phân quyền riêng của nhân viên (ngoài giao dịch – lỗi không ảnh hưởng việc xoá)
  if (u.avatar) fs.rm(path.join(AVATAR_DIR(), `${u.id}-${u.avatar}`), { force: true }, () => {});
  try {
    serverUpdate('dataScopes', ds => {
      if (!ds || typeof ds !== 'object' || !ds.users || !ds.users[String(u.id)]) return undefined;
      delete ds.users[String(u.id)]; return ds;
    }, actor.username);
  } catch (e) { console.error('[admin-v51] dataScopes', e.message); }
  audit(actor.username, 'users', 'delete', u.id, `${u.username} · ${u.name} (${ROLES[u.role] || u.role}) · ${out.sessions} phiên, ${out.devices} thiết bị, ${out.chatGroups} nhóm chat`);
  setImmediate(() => { try { chatSync(); } catch (e) { console.error('[admin-v51] chat sync', e.message); } });
  return out;
}

export function mount(app, h) {
  const { wrap, requireAuth, requireRole } = h;
  mountQuoteDrive(app, h); // V5.10: Google Drive báo giá (cấu hình trong Cấu hình hệ thống, dùng ở Cơ hội)
  // Đổi tên đăng nhập (chỉ Admin)
  app.patch('/api/users/:id/username', requireRole('admin'), wrap(req => {
    const u = renameUsername(req.user, req.params.id, req.body?.username);
    return { ok: true, user: { id: u.id, username: u.username, name: u.name } };
  }));
  // Xoá hẳn tài khoản (chỉ Admin) – body: { confirm: '<tên đăng nhập>' }
  app.delete('/api/users/:id', requireRole('admin'), wrap(req => ({ ok: true, removed: deleteUser(req.user, req.params.id, req.body?.confirm) })));
}
