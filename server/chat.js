// Goku CRM V4.9 · Trò chuyện nội bộ (theo cách Goku dùng Lark)
//  - Nhóm Toàn công ty (tự đồng bộ mọi tài khoản), nhóm phòng ban / team sản xuất, nhóm dự án (tự tạo khi Chốt
//    cơ hội hoặc khi Hợp đồng ký – PM làm trưởng nhóm), nhóm tự tạo theo nhu cầu, chat riêng 1–1.
//  - Tin nhắn, ảnh / tệp, chủ đề (trả lời chuỗi), @nhắc tên, #tag Dự án / Task, thả cảm xúc, ghim, sửa / thu hồi.
//  - Thời gian thực bằng SSE (/api/chat/stream) – không cần thư viện mới; Nginx tự tắt đệm nhờ header X-Accel-Buffering.
//  - Tin hệ thống: chúc mừng deal Chốt theo mẫu (biến {sales}, {ten_deal}…), task hoàn thành, hợp đồng ký…
// Dữ liệu nằm trong bảng SQL riêng (chat_*) – không đụng khối dữ liệu CRM dùng chung.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, audit, tx } from './db.js';
import { config } from './config.js';
import { getKey, peek, applyOps, onCommit, serverUpdate } from './state.js';
import { makeScope, DEPT } from './scope.js';
import { pushOnly } from './push.js';
import { fileRow } from './mkt.js';
import { aiGenerate, aiStatus } from './ai.js';
import { imageType } from './profile.js';

db.exec(`
CREATE TABLE IF NOT EXISTS chat_channels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,                 -- company | dept | project | group | dm
  category TEXT NOT NULL DEFAULT '',  -- nhóm tự tạo: work | expert | project
  name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '',
  avatar TEXT NOT NULL DEFAULT '',
  ref_type TEXT NOT NULL DEFAULT '',  -- company | dept | team | project (nhóm tự động)
  ref_id TEXT NOT NULL DEFAULT '',
  project_id TEXT NOT NULL DEFAULT '',
  owner_id INTEGER,
  post_mode TEXT NOT NULL DEFAULT 'all',
  history TEXT NOT NULL DEFAULT 'all', -- all | join (thành viên mới chỉ thấy tin từ lúc vào)
  tabs TEXT NOT NULL DEFAULT '[]',
  dm_key TEXT UNIQUE,
  archived INTEGER NOT NULL DEFAULT 0,
  deleted INTEGER NOT NULL DEFAULT 0,
  last_msg_id INTEGER NOT NULL DEFAULT 0,
  last_at TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS chat_channels_ref ON chat_channels(ref_type, ref_id) WHERE ref_type <> '';
CREATE TABLE IF NOT EXISTS chat_members (
  channel_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',   -- owner | admin | member
  source TEXT NOT NULL DEFAULT 'manual', -- auto (đồng bộ từ CRM) | manual
  role_manual INTEGER NOT NULL DEFAULT 0,
  muted INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0,
  notify TEXT NOT NULL DEFAULT '',
  last_read_id INTEGER NOT NULL DEFAULT 0,
  joined_msg_id INTEGER NOT NULL DEFAULT 0,
  joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (channel_id, user_id)
);
CREATE INDEX IF NOT EXISTS chat_members_user ON chat_members(user_id);
CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id INTEGER NOT NULL,
  thread_id INTEGER,
  user_id INTEGER,
  kind TEXT NOT NULL DEFAULT 'text',     -- text | system | celebrate
  text TEXT NOT NULL DEFAULT '',
  files TEXT NOT NULL DEFAULT '[]',
  mentions TEXT NOT NULL DEFAULT '[]',
  refs TEXT NOT NULL DEFAULT '[]',
  meta TEXT NOT NULL DEFAULT '{}',
  also_channel INTEGER NOT NULL DEFAULT 0,
  reply_count INTEGER NOT NULL DEFAULT 0,
  last_reply_at TEXT,
  edited_at TEXT,
  deleted_at TEXT,
  pinned_by INTEGER,
  pinned_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS chat_messages_ch ON chat_messages(channel_id, id);
CREATE INDEX IF NOT EXISTS chat_messages_thread ON chat_messages(thread_id, id);
CREATE TABLE IF NOT EXISTS chat_reactions (message_id INTEGER NOT NULL, user_id INTEGER NOT NULL, emoji TEXT NOT NULL, PRIMARY KEY (message_id, user_id, emoji));
CREATE TABLE IF NOT EXISTS chat_mentions (message_id INTEGER NOT NULL, user_id INTEGER NOT NULL, channel_id INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (message_id, user_id));
CREATE INDEX IF NOT EXISTS chat_mentions_user ON chat_mentions(user_id, read);
CREATE TABLE IF NOT EXISTS chat_follows (root_id INTEGER NOT NULL, user_id INTEGER NOT NULL, last_read_id INTEGER NOT NULL DEFAULT 0, muted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (root_id, user_id));
CREATE INDEX IF NOT EXISTS chat_follows_user ON chat_follows(user_id);
CREATE TABLE IF NOT EXISTS chat_files (file_id TEXT NOT NULL, message_id INTEGER NOT NULL, channel_id INTEGER NOT NULL, PRIMARY KEY (file_id, message_id));
CREATE INDEX IF NOT EXISTS chat_files_ch ON chat_files(channel_id);
CREATE TABLE IF NOT EXISTS chat_edits (message_id INTEGER NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS chat_config (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS chat_log (k TEXT PRIMARY KEY, at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS chat_queue (id INTEGER PRIMARY KEY AUTOINCREMENT, send_at TEXT NOT NULL, channel_id INTEGER NOT NULL, payload TEXT NOT NULL);
`);
// V5.0: thẻ phân loại hội thoại (kiểu Zalo) – mỗi người tự đặt thẻ & gắn thẻ cho hội thoại của mình
{ const cols = new Set(db.prepare('PRAGMA table_info(chat_members)').all().map(c => c.name)); if (!cols.has('labels')) db.exec("ALTER TABLE chat_members ADD COLUMN labels TEXT NOT NULL DEFAULT '[]'"); }
db.exec("CREATE TABLE IF NOT EXISTS chat_labels (user_id INTEGER PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')))");
// V5.4: gắn cờ tin nhắn (cờ cá nhân – chỉ người gắn thấy), bản dịch AI lưu đệm (tránh gọi AI lại khi nhiều người bấm Dịch)
db.exec(`CREATE TABLE IF NOT EXISTS chat_flags (user_id INTEGER NOT NULL, message_id INTEGER NOT NULL, channel_id INTEGER NOT NULL, at TEXT NOT NULL, PRIMARY KEY (user_id, message_id));
CREATE INDEX IF NOT EXISTS chat_flags_user ON chat_flags(user_id, at);
CREATE TABLE IF NOT EXISTS chat_translations (message_id INTEGER NOT NULL, lang TEXT NOT NULL, src TEXT NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (message_id, lang));`);
// Tìm kiếm: FTS5 nếu bản SQLite của Node có (nhanh), không có thì tìm theo cột "fold" (đã bỏ dấu) bằng LIKE
{ const cols = new Set(db.prepare('PRAGMA table_info(chat_messages)').all().map(c => c.name)); if (!cols.has('fold')) db.exec("ALTER TABLE chat_messages ADD COLUMN fold TEXT NOT NULL DEFAULT ''"); }
let HAS_FTS = process.env.CHAT_NO_FTS !== '1';
if (HAS_FTS) try { db.exec("CREATE VIRTUAL TABLE IF NOT EXISTS chat_fts USING fts5(body, tokenize='unicode61 remove_diacritics 2')"); } catch (e) { HAS_FTS = false; console.warn('[chat] SQLite không có FTS5 – tìm kiếm dùng LIKE'); }
const ftsSet = (id, body) => { db.prepare('UPDATE chat_messages SET fold=? WHERE id=?').run(body, id); if (HAS_FTS) { db.prepare('DELETE FROM chat_fts WHERE rowid=?').run(id); if (body) db.prepare('INSERT INTO chat_fts(rowid, body) VALUES(?,?)').run(id, body); } };

// ---------------------------------------------------------------- tiện ích
const nowIso = () => new Date().toISOString();
const vnNow = () => new Date(Date.now() + 7 * 3600e3);
const list = v => Array.isArray(v) ? v : [];
const norm = v => String(v ?? '').trim().toLowerCase();
const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const err = (m, s = 400) => Object.assign(new Error(m), { status: s });
const str = (v, n) => String(v ?? '').trim().slice(0, n);
/** Bỏ dấu tiếng Việt (kể cả đ) để tìm kiếm "mat dung" ra "mặt đứng" */
export const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const MENTION_RE = /@\[([^\]\n]{1,80})\]\((u:\d+|all)\)/g;
const REF_RE = /#\[([^\]\n]{1,160})\]\((task|project):([^)\s]{1,100})\)/g;
// V5.4 · bỏ ký hiệu định dạng (**đậm**, __gạch chân__, _nghiêng_, ==highlight==) cho bản xem trước / thông báo đẩy / tìm kiếm.
// Cùng quy tắc ranh giới với bộ hiển thị public/assets/js/v54/chat-format.js (không đụng snake_case, link có dấu _)
export const stripFormat = t => String(t || '')
  .replace(/\*\*([^*\s](?:[^*\n]{0,1998}[^*\s])?)\*\*/g, '$1')
  .replace(/(^|[^\p{L}\p{N}_])__([^_\s](?:[^_\n]{0,1998}[^_\s])?)__(?![\p{L}\p{N}_])/gu, '$1$2')
  .replace(/(^|[^\p{L}\p{N}_])_([^_\s](?:[^_\n]{0,1998}[^_\s])?)_(?![\p{L}\p{N}_])/gu, '$1$2')
  .replace(/==([^=\s](?:[^=\n]{0,1998}[^=\s])?)==/g, '$1')
  .replace(/^[-*] (?=\S)/gm, '• ');
export const plain = t => stripFormat(String(t || '').replace(MENTION_RE, '@$1').replace(REF_RE, '#$1'));
/** V5.1 · Bộ sticker Goku (hình SVG vẽ ở giao diện v49/chat.js – máy chủ chỉ chấp nhận mã thuộc danh sách này) */
export const STICKERS = { ok: 'OK', 'cam-on': 'Cảm ơn', 'tuyet-voi': 'Tuyệt vời', 'dang-lam': 'Đang làm', 'chot-deal': 'Chốt deal!', gap: 'Gấp!', 'da-gui': 'Đã gửi', 'hop-nhe': 'Họp nhé', 'chuc-mung': 'Chúc mừng', 'xin-loi': 'Xin lỗi', 'co-len': 'Cố lên!', 'da-xong': 'Đã xong', 'cho-chut': 'Chờ chút', 'ca-phe': 'Cà phê nhé', 'nhan-roi': 'Nhận rồi', 'deadline': 'Deadline!', 'y-tuong': 'Ý tưởng hay', 'duyet': 'Duyệt', 'chao-buoi-sang': 'Chào buổi sáng', 've-thoi': 'Về thôi!' };
/** Chữ xem trước của tin (danh sách hội thoại, thông báo, trích dẫn) – tin sticker hiện "[Sticker]" */
const preview = r => r && r.kind === 'sticker' ? '[Sticker]' : plain(r?.text);
const COLORS = { company: '#f59e0b', dept: '#f97316', project: '#2563eb', group: '#7c3aed', dm: '#0ea5e9' };
const MANAGER_ROLES = ['admin', 'bod', 'sales_director', 'sales_lead', 'mkt_lead', 'account_lead', 'production_lead', 'project_admin'];
const DEPT_NAMES = { bod: 'Ban giám đốc', sales: 'Phòng Kinh doanh', marketing: 'Phòng Marketing', account: 'Phòng Account', production: 'Phòng Sản xuất', docs: 'Phòng Hồ sơ dự án', finance: 'Phòng Kế toán', hr: 'Phòng Hành chính nhân sự' };
const LEAD_ROLES = ['bod', 'sales_director', 'sales_lead', 'mkt_lead', 'account_lead', 'production_lead'];

// ---------------------------------------------------------------- cấu hình (Trung tâm quản trị → Trò chuyện)
export const DEFAULT_TEMPLATE = '🎉 CHÚC MỪNG {sales} vừa chốt deal **{ten_deal}**!\nKhách hàng: {khach_hang}\nDịch vụ: {dich_vu}\nĐây là deal thứ {so_deal_thang} của Goku trong tháng {thang}. Cả nhà cùng chúc mừng nhé! 👏';
export const DEFAULTS = {
  company: { enabled: true, name: 'Goku – Toàn công ty', postMode: 'all' },
  dept: { byRole: true, byProdTeam: true },
  project: { enabled: true, trigger: 'won', includeSales: true, includeAccount: true, includeAssignees: true, archiveOnEnd: true },
  // V5.1: bỏ tin "Task … đã hoàn thành!" / "Task … giao cho …" (đẩy trôi trao đổi trong nhóm) – chỉ giữ tin hợp đồng ký, chuyển giai đoạn
  system: { contractSigned: true, stageChange: true },
  celebrate: { enabled: true, toCompany: true, toSales: false, hideValue: true, quiet: 'send', image: '', templates: [{ id: 'mac-dinh', text: DEFAULT_TEMPLATE, minValue: 0 }, { id: 'deal-lon', text: '🏆 DEAL LỚN! Chúc mừng {sales} chốt **{ten_deal}** – {khach_hang}!\nDịch vụ: {dich_vu} · {gia_tri_lam_tron}\nCảm ơn cả đội đã đồng hành! 🔥', minValue: 500000000 }] },
  createGroup: 'all',
  editMinutes: 0
};
export const TEMPLATE_VARS = { sales: 'Sales chốt (tự @nhắc tên)', ten_deal: 'Tên deal', khach_hang: 'Khách hàng', dich_vu: 'Dịch vụ', gia_tri: 'Giá trị (ẩn nếu bật "Ẩn giá trị")', gia_tri_lam_tron: 'Giá trị làm tròn, vd ~350 triệu', mkt: 'MKT hỗ trợ', pm: 'PM dự án', ma_du_an: 'Mã dự án', so_deal_thang: 'Deal thứ mấy trong tháng', doanh_so_thang: 'Doanh số tháng (ẩn nếu bật "Ẩn giá trị")', thang: 'Tháng', ngay: 'Ngày chốt' };
export function chatConfig() {
  const r = db.prepare("SELECT v FROM chat_config WHERE k='main'").get(), v = parse(r?.v, {});
  const out = {};
  for (const [k, d] of Object.entries(DEFAULTS)) out[k] = d && typeof d === 'object' && !Array.isArray(d) ? { ...d, ...(v[k] || {}) } : (v[k] ?? d);
  if (!Array.isArray(out.celebrate.templates) || !out.celebrate.templates.length) out.celebrate.templates = DEFAULTS.celebrate.templates;
  delete out.system.taskDone; delete out.system.taskAssigned; // cấu hình lưu từ bản cũ (≤ V5.0) – không còn dùng
  return out;
}
export function setChatConfig(b = {}, by = '') {
  const c = chatConfig();
  const bool = (o, src, keys) => { for (const k of keys) if (src?.[k] !== undefined) o[k] = !!src[k]; };
  if (b.company) { bool(c.company, b.company, ['enabled']); if (b.company.name !== undefined) c.company.name = str(b.company.name, 80) || DEFAULTS.company.name; if (b.company.postMode !== undefined) { if (!['all', 'admins'].includes(b.company.postMode)) throw err('Chế độ đăng tin không hợp lệ.'); c.company.postMode = b.company.postMode; } }
  if (b.dept) bool(c.dept, b.dept, ['byRole', 'byProdTeam']);
  if (b.project) { bool(c.project, b.project, ['enabled', 'includeSales', 'includeAccount', 'includeAssignees', 'archiveOnEnd']); if (b.project.trigger !== undefined) { if (!['won', 'signed'].includes(b.project.trigger)) throw err('Thời điểm tạo nhóm không hợp lệ.'); c.project.trigger = b.project.trigger; } }
  if (b.system) bool(c.system, b.system, ['contractSigned', 'stageChange']);
  if (b.celebrate) {
    bool(c.celebrate, b.celebrate, ['enabled', 'toCompany', 'toSales', 'hideValue']);
    if (b.celebrate.quiet !== undefined) { if (!['send', 'defer'].includes(b.celebrate.quiet)) throw err('Tuỳ chọn giờ gửi không hợp lệ.'); c.celebrate.quiet = b.celebrate.quiet; }
    if (b.celebrate.image !== undefined) c.celebrate.image = /^[a-f0-9]{24}$/.test(String(b.celebrate.image)) ? String(b.celebrate.image) : '';
    if (b.celebrate.templates !== undefined) {
      const t = list(b.celebrate.templates).slice(0, 12).map((x, i) => ({ id: str(x.id, 40) || 'mau-' + (i + 1), text: String(x.text || '').slice(0, 1500), minValue: Math.max(0, Number(x.minValue) || 0) })).filter(x => x.text.trim());
      if (!t.length) throw err('Cần ít nhất 1 mẫu tin chúc mừng.');
      c.celebrate.templates = t;
    }
  }
  if (b.createGroup !== undefined) { if (!['all', 'managers', 'admin'].includes(b.createGroup)) throw err('Quyền tạo nhóm không hợp lệ.'); c.createGroup = b.createGroup; }
  if (b.editMinutes !== undefined) c.editMinutes = Math.max(0, Math.min(10080, Number(b.editMinutes) || 0));
  db.prepare("INSERT INTO chat_config(k,v,updated_by) VALUES('main',?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_by=excluded.updated_by, updated_at=datetime('now')").run(JSON.stringify(c), by);
  audit(by, 'chat', 'config', '', Object.keys(b).join(','));
  syncAuto();
  return c;
}

// ---------------------------------------------------------------- người dùng
const activeUsers = () => db.prepare('SELECT id, username, name, role, team, prod_team, avatar, active FROM users WHERE active=1').all();
const userById = id => db.prepare('SELECT id, username, name, role, team, prod_team, avatar, active FROM users WHERE id=?').get(Number(id));
/** Tìm tài khoản theo họ tên / tên đăng nhập / id (dữ liệu CRM ghi người phụ trách bằng họ tên) */
function idsOf(v, users) {
  const vals = (Array.isArray(v) ? v : String(v || '').split(/[,;]/)).map(norm).filter(Boolean);
  if (!vals.length) return [];
  return users.filter(u => vals.some(x => x === norm(u.name) || x === norm(u.username) || x === String(u.id))).map(u => u.id);
}
const canCreateGroup = u => { const m = chatConfig().createGroup; return u.role === 'admin' || m === 'all' || (m === 'managers' && MANAGER_ROLES.includes(u.role)); };

// ---------------------------------------------------------------- SSE: thời gian thực
const clients = new Map(); // userId -> Set<{res, visible, at}>
let eventSeq = 0;
function sendTo(userIds, event, data) {
  const payload = `id: ${++eventSeq}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const uid of new Set(userIds)) for (const c of clients.get(uid) || []) { try { c.res.write(payload); } catch {} }
}
const memberIds = chId => db.prepare('SELECT user_id FROM chat_members WHERE channel_id=?').all(chId).map(r => r.user_id);
const online = () => [...clients.entries()].filter(([, s]) => s.size).map(([id]) => id);
const isWatching = uid => [...(clients.get(uid) || [])].some(c => c.visible && Date.now() - c.at < 90e3);
export const _clients = clients; // kiểm thử

// ---------------------------------------------------------------- kênh
const chRow = id => db.prepare('SELECT * FROM chat_channels WHERE id=?').get(Number(id));
const memRow = (chId, uid) => db.prepare('SELECT * FROM chat_members WHERE channel_id=? AND user_id=?').get(Number(chId), Number(uid));
function needMember(user, chId) {
  const ch = chRow(chId); if (!ch || ch.deleted) throw err('Không tìm thấy nhóm.', 404);
  const m = memRow(ch.id, user.id); if (!m) throw err('Anh/chị không phải thành viên nhóm này.', 403);
  return { ch, m };
}
const canManage = (user, m) => user.role === 'admin' || (user.role === 'bod' && !!m) || ['owner', 'admin'].includes(m?.role); // V5.1: Ban giám đốc quản trị mọi nhóm mình tham gia (@Tất cả, ghim, thu hồi…)
function channelOut(ch, uid) {
  const m = memRow(ch.id, uid) || {};
  const last = ch.last_msg_id ? db.prepare('SELECT id, user_id, kind, text, files, deleted_at, created_at FROM chat_messages WHERE id=?').get(ch.last_msg_id) : null;
  const base = { id: ch.id, kind: ch.kind, category: ch.category, name: ch.name, description: ch.description, color: ch.color || COLORS[ch.kind] || '#2563eb', avatar: ch.avatar, refType: ch.ref_type, refId: ch.ref_id, projectId: ch.project_id, ownerId: ch.owner_id, postMode: ch.post_mode, history: ch.history, tabs: parse(ch.tabs, []), archived: !!ch.archived, lastAt: ch.last_at || ch.created_at, createdAt: ch.created_at,
    role: m.role || '', source: m.source || '', labels: parse(m.labels, []), muted: !!m.muted, pinned: !!m.pinned, notify: m.notify || '', lastReadId: m.last_read_id || 0,
    memberCount: db.prepare('SELECT COUNT(*) n FROM chat_members WHERE channel_id=?').get(ch.id).n,
    last: last ? { id: last.id, userId: last.user_id, kind: last.kind, text: last.deleted_at ? '' : preview(last).slice(0, 140), files: parse(last.files, []).length, deleted: !!last.deleted_at, at: last.created_at } : null };
  if (ch.kind === 'dm') { const o = db.prepare('SELECT user_id FROM chat_members WHERE channel_id=? AND user_id<>?').get(ch.id, uid); base.dmUserId = o ? o.user_id : uid; const om = o && memRow(ch.id, o.user_id); base.seenId = om ? om.last_read_id : 0; }
  return base;
}
export function myChannels(user) {
  const rows = db.prepare('SELECT c.* FROM chat_channels c JOIN chat_members m ON m.channel_id=c.id AND m.user_id=? WHERE c.deleted=0 ORDER BY c.last_at DESC').all(user.id);
  const unread = new Map(db.prepare(`SELECT m.channel_id cid, COUNT(*) n FROM chat_messages x JOIN chat_members m ON m.channel_id=x.channel_id AND m.user_id=?
    WHERE x.id>m.last_read_id AND (x.thread_id IS NULL OR x.also_channel=1) AND x.deleted_at IS NULL AND (x.user_id IS NULL OR x.user_id<>?) GROUP BY m.channel_id`).all(user.id, user.id).map(r => [r.cid, r.n]));
  const ment = new Map(db.prepare('SELECT channel_id cid, COUNT(*) n FROM chat_mentions WHERE user_id=? AND read=0 GROUP BY channel_id').all(user.id).map(r => [r.cid, r.n]));
  return rows.map(ch => ({ ...channelOut(ch, user.id), unread: unread.get(ch.id) || 0, mentions: ment.get(ch.id) || 0 }));
}

function addMember(chId, uid, { role = 'member', source = 'manual' } = {}) {
  const ch = chRow(chId);
  const joined = ch.history === 'join' ? ch.last_msg_id : 0;
  db.prepare('INSERT INTO chat_members(channel_id,user_id,role,source,last_read_id,joined_msg_id) VALUES(?,?,?,?,?,?) ON CONFLICT(channel_id,user_id) DO NOTHING').run(chId, uid, role, source, ch.last_msg_id, joined);
}
/** Đồng bộ thành viên tự động. desired: Map<userId, role>. Thành viên tự thêm tay (manual) luôn được giữ. */
function syncMembers(ch, desired, ownerId) {
  const cur = new Map(db.prepare('SELECT * FROM chat_members WHERE channel_id=?').all(ch.id).map(r => [r.user_id, r]));
  const added = [], removed = [];
  for (const [uid, role] of desired) {
    const m = cur.get(uid);
    if (!m) { addMember(ch.id, uid, { role, source: 'auto' }); added.push(uid); }
    else if (!m.role_manual && m.role !== role) db.prepare("UPDATE chat_members SET role=?, source='auto' WHERE channel_id=? AND user_id=?").run(role, ch.id, uid);
    else if (m.source !== 'auto') db.prepare("UPDATE chat_members SET source='auto' WHERE channel_id=? AND user_id=?").run(ch.id, uid);
  }
  for (const [uid, m] of cur) if (m.source === 'auto' && !desired.has(uid)) { db.prepare('DELETE FROM chat_members WHERE channel_id=? AND user_id=?').run(ch.id, uid); removed.push(uid); }
  if (ownerId !== undefined && ownerId !== ch.owner_id) db.prepare('UPDATE chat_channels SET owner_id=? WHERE id=?').run(ownerId, ch.id);
  if (added.length || removed.length) sendTo([...memberIds(ch.id), ...removed], 'channel', { id: ch.id });
  return { added, removed };
}
function createChannel(o, by = 'system') {
  const r = db.prepare('INSERT INTO chat_channels(kind,category,name,description,color,ref_type,ref_id,project_id,owner_id,post_mode,history,tabs,dm_key,created_by,last_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(o.kind, o.category || '', str(o.name, 120), str(o.description, 500), o.color || '', o.refType || '', String(o.refId || ''), String(o.projectId || ''), o.ownerId || null, o.postMode || 'all', o.history || 'all', JSON.stringify(o.tabs || []), o.dmKey || null, by, nowIso());
  return chRow(r.lastInsertRowid);
}

// ---------------------------------------------------------------- nhóm tự động
function ensureRef(refType, refId, make) {
  let ch = db.prepare('SELECT * FROM chat_channels WHERE ref_type=? AND ref_id=?').get(refType, String(refId));
  if (!ch) ch = createChannel(make());
  return ch;
}
export function syncCompany() {
  const c = chatConfig().company; if (!c.enabled) return null;
  const users = activeUsers();
  const owner = users.find(u => u.role === 'admin');
  let ch = ensureRef('company', 'all', () => ({ kind: 'company', name: c.name, description: 'Thông báo chung, hoạt động công ty, chúc mừng deal chốt.', refType: 'company', refId: 'all', ownerId: owner?.id }));
  if (ch.name !== c.name || ch.post_mode !== c.postMode || ch.deleted) { db.prepare('UPDATE chat_channels SET name=?, post_mode=?, deleted=0 WHERE id=?').run(c.name, c.postMode, ch.id); ch = chRow(ch.id); }
  const { added } = syncMembers(ch, new Map(users.map(u => [u.id, ['admin', 'bod'].includes(u.role) ? 'admin' : 'member'])), owner?.id ?? ch.owner_id);
  for (const id of added) db.prepare('UPDATE chat_members SET pinned=1 WHERE channel_id=? AND user_id=?').run(ch.id, id); // nhóm Toàn công ty ghim sẵn đầu danh sách
  return ch;
}
export function syncDepts() {
  const c = chatConfig().dept, users = activeUsers();
  if (c.byRole) for (const [dept, name] of Object.entries(DEPT_NAMES)) {
    const mem = users.filter(u => DEPT[u.role] === dept); if (!mem.length) continue;
    const lead = mem.find(u => LEAD_ROLES.includes(u.role));
    const ch = ensureRef('dept', dept, () => ({ kind: 'dept', name, description: 'Nhóm chuyên môn – thành viên tự đồng bộ theo vai trò trong CRM.', refType: 'dept', refId: dept, ownerId: lead?.id }));
    if (ch.deleted) continue;
    syncMembers(ch, new Map(mem.map(u => [u.id, LEAD_ROLES.includes(u.role) ? (u.id === (lead?.id) ? 'owner' : 'admin') : 'member'])), lead?.id ?? ch.owner_id);
  }
  if (c.byProdTeam) {
    const teams = [...new Set(users.map(u => String(u.prod_team || '').trim()).filter(Boolean))];
    for (const t of teams) {
      const mem = users.filter(u => String(u.prod_team || '').trim() === t);
      const lead = mem.find(u => LEAD_ROLES.includes(u.role));
      const ch = ensureRef('team', fold(t), () => ({ kind: 'dept', name: /^(phòng|team|nhóm)\b/i.test(t) ? t : 'Team ' + t, description: 'Team sản xuất – tự đồng bộ theo "Team sản xuất" của tài khoản.', refType: 'team', refId: fold(t), ownerId: lead?.id }));
      if (ch.deleted) continue;
      syncMembers(ch, new Map(mem.map(u => [u.id, LEAD_ROLES.includes(u.role) ? 'admin' : 'member'])), lead?.id ?? ch.owner_id);
    }
  }
}
// ---- nhóm dự án
const projectsAll = () => list(peek('projects'));
const projectOfTask = (t, epics) => String(t.projectId || list(epics).find(e => String(e.id) === String(t.epicId))?.projectId || '');
function projectDesired(p, users, cfg) {
  const want = new Map();
  const put = (ids, role) => { for (const id of ids) { const r = want.get(id); if (!r || (role === 'owner') || (role === 'admin' && r === 'member')) want.set(id, role); } };
  const pm = idsOf(p.pm, users), acc = idsOf(p.account, users);
  const owner = pm[0] || acc[0] || null;
  put(idsOf(p.members, users), 'member');
  if (cfg.includeSales) put(idsOf(p.sales, users), 'member');
  if (cfg.includeAccount) put(acc, 'member');
  if (cfg.includeAssignees) { const epics = peek('pmEpics'); put(idsOf(list(peek('pmTasks')).filter(t => projectOfTask(t, epics) === String(p.id) && t.status !== 'Canceled').map(t => t.assignee), users), 'member'); }
  put(idsOf(p.productionLead, users), 'admin');
  put(pm.slice(1), 'admin');
  if (owner) put([owner], 'owner');
  return { want, owner };
}
export function projectChannel(p, { create = true, by = 'system' } = {}) {
  const cfg = chatConfig().project;
  let ch = db.prepare("SELECT * FROM chat_channels WHERE ref_type='project' AND ref_id=?").get(String(p.id));
  if (!ch && !create) return null;
  const users = activeUsers(), { want, owner } = projectDesired(p, users, cfg);
  if (!ch) {
    ch = createChannel({ kind: 'project', name: p.name || p.code || 'Dự án', description: [p.code, p.customer ? 'Khách hàng: ' + p.customer : ''].filter(Boolean).join(' · '), refType: 'project', refId: p.id, projectId: p.id, ownerId: owner }, by);
    syncMembers(ch, want, owner);
    const ownerName = owner ? users.find(u => u.id === owner)?.name : '';
    systemPost(ch.id, `Nhóm dự án được tạo tự động${p.code ? ' cho ' + p.code : ''}. ${ownerName ? `Trưởng nhóm (PM): @[${ownerName}](u:${owner}).` : 'Dự án chưa có PM – Admin / Account gán PM trong Dự án để chọn trưởng nhóm.'}`, { icon: 'briefcase' });
  } else {
    if (ch.name !== (p.name || ch.name)) db.prepare('UPDATE chat_channels SET name=? WHERE id=?').run(p.name, ch.id);
    syncMembers(ch, want, owner ?? ch.owner_id);
  }
  return chRow(ch.id);
}

// ---------------------------------------------------------------- tin nhắn
function parseText(text, ch) {
  const mentions = new Set(), refs = [], seen = new Set();
  let all = false;
  for (const m of text.matchAll(MENTION_RE)) { if (m[2] === 'all') all = true; else mentions.add(Number(m[2].slice(2))); }
  for (const m of text.matchAll(REF_RE)) { const k = m[2] + ':' + m[3]; if (!seen.has(k) && refs.length < 20) { seen.add(k); refs.push({ type: m[2], id: m[3] }); } }
  const members = new Set(memberIds(ch.id));
  return { mentions: [...mentions].filter(id => members.has(id)), all, refs };
}
function msgOut(r, extra = {}) {
  const deleted = !!r.deleted_at;
  return { id: r.id, channelId: r.channel_id, threadId: r.thread_id, userId: r.user_id, kind: r.kind, text: deleted ? '' : r.text, files: deleted ? [] : parse(r.files, []), mentions: parse(r.mentions, []), refs: deleted ? [] : parse(r.refs, []), meta: parse(r.meta, {}),
    alsoChannel: !!r.also_channel, replyCount: r.reply_count, lastReplyAt: r.last_reply_at, editedAt: r.edited_at, deletedAt: r.deleted_at, pinnedAt: r.pinned_at, pinnedBy: r.pinned_by, createdAt: r.created_at, reactions: {}, replyUsers: [], ...extra };
}
function hydrate(rows) {
  if (!rows.length) return [];
  const ids = rows.map(r => r.id), ph = ids.map(() => '?').join(',');
  const re = new Map(); for (const x of db.prepare(`SELECT message_id, user_id, emoji FROM chat_reactions WHERE message_id IN (${ph})`).all(...ids)) { const o = re.get(x.message_id) || {}; (o[x.emoji] ||= []).push(x.user_id); re.set(x.message_id, o); }
  const ru = new Map(); for (const x of db.prepare(`SELECT thread_id, user_id, MAX(id) mx FROM chat_messages WHERE thread_id IN (${ph}) AND user_id IS NOT NULL AND deleted_at IS NULL GROUP BY thread_id, user_id ORDER BY mx DESC`).all(...ids)) { const a = ru.get(x.thread_id) || []; if (a.length < 4) a.push(x.user_id); ru.set(x.thread_id, a); }
  const roots = new Map(); const tids = [...new Set(rows.filter(r => r.thread_id).map(r => r.thread_id))];
  if (tids.length) for (const x of db.prepare(`SELECT id, user_id, kind, text, deleted_at FROM chat_messages WHERE id IN (${tids.map(() => '?').join(',')})`).all(...tids)) roots.set(x.id, { id: x.id, userId: x.user_id, text: x.deleted_at ? '' : preview(x).slice(0, 160) });
  // V5.4 · trích dẫn "trả lời": luôn hiện nội dung mới nhất của tin gốc (đã sửa → chữ mới, đã xoá → không lộ nội dung cũ)
  const qids = [...new Set(rows.map(r => r.meta && r.meta.includes('"reply"') ? parse(r.meta, {}).reply?.id : null).filter(Boolean).map(Number))];
  const quotes = new Map(); if (qids.length) for (const x of db.prepare(`SELECT id, user_id, kind, text, files, deleted_at FROM chat_messages WHERE id IN (${qids.map(() => '?').join(',')})`).all(...qids)) quotes.set(x.id, x);
  return rows.map(r => {
    const o = msgOut(r, { reactions: re.get(r.id) || {}, replyUsers: ru.get(r.id) || [], root: r.thread_id ? roots.get(r.thread_id) || null : undefined });
    const q = o.meta?.reply && quotes.get(Number(o.meta.reply.id));
    if (o.meta?.reply) o.meta.reply = q ? { id: q.id, userId: q.user_id, kind: q.kind, text: q.deleted_at ? '' : preview(q).slice(0, 200), files: q.deleted_at ? 0 : parse(q.files, []).length, deleted: !!q.deleted_at } : { ...o.meta.reply, text: '', deleted: true };
    if (r.deleted_at) o.meta = {}; // tin đã xoá: không lộ trích dẫn / nguồn chuyển tiếp
    return o;
  });
}
const msgById = id => db.prepare('SELECT * FROM chat_messages WHERE id=?').get(Number(id));
const outOne = id => hydrate([msgById(id)])[0];

const rate = new Map();
function rateLimit(uid) {
  const now = Date.now(), a = (rate.get(uid) || []).filter(t => now - t < 10e3);
  if (a.length >= 30) throw err('Gửi quá nhanh – chờ vài giây rồi gửi tiếp.', 429);
  a.push(now); rate.set(uid, a);
}
function cleanFiles(user, ids, chId) {
  const out = [];
  for (const id of list(ids).slice(0, 10)) {
    const f = fileRow(String(id)); if (!f) continue;
    const own = f.user_id === user?.id && f.ref_key === 'chat';
    const inCh = db.prepare('SELECT 1 FROM chat_files WHERE file_id=? AND channel_id=?').get(f.id, chId);
    const cfgImg = !user && f.id === chatConfig().celebrate.image;
    if (!own && !inCh && !cfgImg) continue;
    out.push({ id: f.id, name: f.name, mime: f.mime, size: f.size });
  }
  return out;
}

/** Ghi 1 tin nhắn (người dùng hoặc hệ thống) rồi phát tới thành viên + thông báo đẩy */
export function postMessage(user, chId, b = {}, { kind = 'text', meta = {}, skipChecks = false, forwarded = false, trustedFiles = null } = {}) {
  const ch = chRow(chId); if (!ch || ch.deleted) throw err('Không tìm thấy nhóm.', 404);
  let m = null;
  if (user) {
    m = memRow(ch.id, user.id); if (!m) throw err('Anh/chị không phải thành viên nhóm này.', 403);
    if (!skipChecks) {
      if (ch.archived) throw err('Nhóm đã lưu trữ – chỉ xem lại tin cũ.');
      if (ch.post_mode === 'admins' && !b.threadId && !canManage(user, m)) throw err('Nhóm này chỉ quản trị nhóm được đăng tin. Anh/chị có thể thả cảm xúc hoặc trả lời trong chủ đề.', 403);
      rateLimit(user.id);
    }
  }
  // V5.1 · sticker: chỉ nhận mã thuộc bộ sticker, không kèm chữ / tệp (người dùng không tự đặt kind / meta)
  if (forwarded) { /* V5.4 · tin chuyển tiếp: nội dung / meta do máy chủ dựng (forward), không qua kiểm tra sticker */ }
  else if (b.sticker !== undefined && b.sticker !== null && b.sticker !== '') {
    const code = String(b.sticker);
    if (!user || !Object.hasOwn(STICKERS, code)) throw err('Sticker không hợp lệ.');
    kind = 'sticker'; meta = { sticker: code }; b = { threadId: b.threadId, alsoChannel: b.alsoChannel, replyTo: b.replyTo };
  } else if (user && kind === 'sticker') throw err('Sticker không hợp lệ.');
  // V5.4 · trả lời (trích dẫn) một tin cụ thể trong cùng hội thoại – lưu ảnh chụp ngắn vào meta.reply (hydrate làm mới khi tin gốc sửa / xoá)
  if (user && !forwarded && b.replyTo) {
    const q = msgById(b.replyTo);
    if (!q || q.channel_id !== ch.id || q.deleted_at || (m && q.id <= (m.joined_msg_id || 0))) throw err('Không tìm thấy tin nhắn được trả lời.');
    meta = { ...meta, reply: { id: q.id, userId: q.user_id, kind: q.kind, text: preview(q).slice(0, 200), files: parse(q.files, []).length } };
  }
  if (user && !forwarded && String(b.text || '').length > 8000) throw err('Tin nhắn quá dài (tối đa 8.000 ký tự) – hãy chia nhỏ hoặc gửi dạng tệp.');
  const text = kind === 'sticker' ? '' : String(b.text || '').replace(/\r\n/g, '\n').slice(0, 8000);
  const files = kind === 'sticker' ? [] : (trustedFiles ? list(trustedFiles).slice(0, 10) : cleanFiles(user, b.files, ch.id));
  if (!text.trim() && !files.length && kind !== 'sticker') throw err('Tin nhắn trống.');
  let root = null;
  if (b.threadId) { root = msgById(b.threadId); if (!root || root.channel_id !== ch.id) throw err('Không tìm thấy chủ đề.'); if (root.thread_id) root = msgById(root.thread_id); }
  const { mentions, all, refs } = parseText(text, ch);
  const allowAll = all && user && (canManage(user, m) || ['dm', 'group', 'dept', 'project'].includes(ch.kind));
  const at = nowIso();
  const id = tx(() => {
    const r = db.prepare('INSERT INTO chat_messages(channel_id,thread_id,user_id,kind,text,files,mentions,refs,meta,also_channel,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(ch.id, root ? root.id : null, user ? user.id : null, kind, text, JSON.stringify(files), JSON.stringify(mentions), JSON.stringify(refs), JSON.stringify(meta || {}), root && b.alsoChannel ? 1 : 0, at);
    const id = Number(r.lastInsertRowid);
    if (!root || b.alsoChannel) db.prepare('UPDATE chat_channels SET last_msg_id=?, last_at=? WHERE id=?').run(id, at, ch.id);
    if (root) {
      db.prepare('UPDATE chat_messages SET reply_count=reply_count+1, last_reply_at=? WHERE id=?').run(at, root.id);
      for (const uid of [root.user_id, user?.id].filter(Boolean)) db.prepare('INSERT INTO chat_follows(root_id,user_id) VALUES(?,?) ON CONFLICT DO NOTHING').run(root.id, uid);
      if (user) db.prepare('UPDATE chat_follows SET last_read_id=? WHERE root_id=? AND user_id=?').run(id, root.id, user.id);
    }
    for (const f of files) db.prepare('INSERT INTO chat_files(file_id,message_id,channel_id) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(f.id, id, ch.id);
    const mentioned = allowAll ? memberIds(ch.id) : mentions;
    for (const uid of mentioned) if (uid !== user?.id) {
      db.prepare('INSERT INTO chat_mentions(message_id,user_id,channel_id) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(id, uid, ch.id);
      if (root) db.prepare('INSERT INTO chat_follows(root_id,user_id) VALUES(?,?) ON CONFLICT DO NOTHING').run(root.id, uid);
    }
    if (user) db.prepare('UPDATE chat_members SET last_read_id=MAX(last_read_id, ?) WHERE channel_id=? AND user_id=?').run(!root || b.alsoChannel ? id : 0, ch.id, user.id);
    ftsSet(id, kind === 'sticker' ? fold('sticker ' + STICKERS[meta.sticker]) : fold(plain(text) + ' ' + files.map(f => f.name).join(' ')));
    return id;
  });
  const msg = outOne(id);
  const members = memberIds(ch.id);
  sendTo(members, 'msg', msg);
  if (root) sendTo(members, 'msg_update', outOne(root.id));
  // ---- thông báo đẩy: @nhắc tên, chat riêng, trả lời chủ đề đang theo dõi (không đẩy khi người nhận đang mở CRM)
  const author = user ? user.name : 'Goku CRM';
  const title = ch.kind === 'dm' ? author : (ch.name || 'Trò chuyện');
  const body = (ch.kind === 'dm' ? '' : author + ': ') + ((kind === 'sticker' ? '[Sticker]' : plain(text)).slice(0, 140) || (files.length ? '📎 ' + files.map(f => f.name).join(', ') : ''));
  const mentionSet = new Set(allowAll ? members : mentions);
  const followers = root ? db.prepare('SELECT user_id FROM chat_follows WHERE root_id=? AND muted=0').all(root.id).map(r => r.user_id) : [];
  const mrows = new Map(db.prepare('SELECT user_id, muted, notify FROM chat_members WHERE channel_id=?').all(ch.id).map(r => [r.user_id, r]));
  for (const uid of members) {
    if (uid === user?.id || isWatching(uid)) continue;
    const mr = mrows.get(uid) || {};
    const want = mentionSet.has(uid) || (!mr.muted && (ch.kind === 'dm' || mr.notify === 'all' || followers.includes(uid) || kind === 'celebrate'));
    if (want) pushOnly(uid, 'chat', { title: (mentionSet.has(uid) ? '@ ' : '') + title, body, url: `/#chat/${ch.id}${root ? '/' + root.id : ''}`, tag: 'chat-' + ch.id + (root ? '-' + root.id : '') });
  }
  return msg;
}
export function systemPost(chId, text, meta = {}, kind = 'system', files = []) {
  try { return postMessage(null, chId, { text, files }, { kind, meta, skipChecks: true }); } catch (e) { console.error('[chat] system', e.message); return null; }
}

function listMessages(user, chId, q = {}) {
  const { ch, m } = needMember(user, chId);
  const lim = Math.min(Math.max(Number(q.limit) || 40, 1), 100);
  const floor = m.joined_msg_id || 0;
  let rows;
  const base = 'channel_id=? AND (thread_id IS NULL OR also_channel=1) AND id>?';
  if (q.around) {
    const a = Number(q.around);
    const before = db.prepare(`SELECT * FROM chat_messages WHERE ${base} AND id<=? ORDER BY id DESC LIMIT ?`).all(ch.id, floor, a, Math.ceil(lim / 2)).reverse();
    const after = db.prepare(`SELECT * FROM chat_messages WHERE ${base} AND id>? ORDER BY id ASC LIMIT ?`).all(ch.id, floor, a, Math.floor(lim / 2));
    rows = [...before, ...after];
  } else if (q.after) rows = db.prepare(`SELECT * FROM chat_messages WHERE ${base} AND id>? ORDER BY id ASC LIMIT ?`).all(ch.id, floor, Number(q.after), lim);
  else rows = db.prepare(`SELECT * FROM chat_messages WHERE ${base} ${q.before ? 'AND id<?' : ''} ORDER BY id DESC LIMIT ?`).all(...[ch.id, floor, ...(q.before ? [Number(q.before)] : []), lim]).reverse();
  const more = rows.length ? !!db.prepare(`SELECT 1 FROM chat_messages WHERE ${base} AND id<? LIMIT 1`).get(ch.id, floor, rows[0].id) : false;
  return { ok: true, channel: channelOut(ch, user.id), messages: hydrate(rows), more };
}
function thread(user, rootId) {
  const root = msgById(rootId); if (!root) throw err('Không tìm thấy chủ đề.', 404);
  needMember(user, root.channel_id);
  const rows = db.prepare('SELECT * FROM chat_messages WHERE thread_id=? ORDER BY id ASC LIMIT 500').all(root.id);
  const f = db.prepare('SELECT * FROM chat_follows WHERE root_id=? AND user_id=?').get(root.id, user.id);
  return { ok: true, root: outOne(root.id), replies: hydrate(rows), following: !!f && !f.muted };
}
function markRead(user, chId, lastId) {
  const { ch } = needMember(user, chId);
  const id = Math.min(Number(lastId) || ch.last_msg_id, ch.last_msg_id || Number(lastId) || 0) || ch.last_msg_id;
  db.prepare('UPDATE chat_members SET last_read_id=MAX(last_read_id, ?) WHERE channel_id=? AND user_id=?').run(id, ch.id, user.id);
  db.prepare('UPDATE chat_mentions SET read=1 WHERE user_id=? AND channel_id=? AND message_id<=? AND message_id IN (SELECT id FROM chat_messages WHERE channel_id=? AND (thread_id IS NULL OR also_channel=1))').run(user.id, ch.id, id, ch.id);
  sendTo([user.id], 'read', { channelId: ch.id, lastId: id });
  if (ch.kind === 'dm') sendTo(memberIds(ch.id).filter(x => x !== user.id), 'seen', { channelId: ch.id, userId: user.id, lastId: id });
  return { ok: true, lastId: id };
}
function threadRead(user, rootId) {
  const root = msgById(rootId); if (!root) throw err('Không tìm thấy chủ đề.', 404);
  needMember(user, root.channel_id);
  const last = db.prepare('SELECT MAX(id) mx FROM chat_messages WHERE thread_id=?').get(root.id).mx || root.id;
  db.prepare('UPDATE chat_follows SET last_read_id=? WHERE root_id=? AND user_id=?').run(last, root.id, user.id);
  db.prepare('UPDATE chat_mentions SET read=1 WHERE user_id=? AND message_id IN (SELECT id FROM chat_messages WHERE thread_id=? OR id=?)').run(user.id, root.id, root.id);
  sendTo([user.id], 'read', { channelId: root.channel_id, threadId: root.id });
  return { ok: true };
}
function myThreads(user) {
  const rows = db.prepare(`SELECT x.*, f.last_read_id fr, (SELECT COUNT(*) FROM chat_messages r WHERE r.thread_id=x.id AND r.id>f.last_read_id AND (r.user_id IS NULL OR r.user_id<>?) AND r.deleted_at IS NULL) unread
    FROM chat_follows f JOIN chat_messages x ON x.id=f.root_id JOIN chat_members m ON m.channel_id=x.channel_id AND m.user_id=f.user_id JOIN chat_channels c ON c.id=x.channel_id AND c.deleted=0
    WHERE f.user_id=? AND f.muted=0 AND x.reply_count>0 ORDER BY x.last_reply_at DESC LIMIT 60`).all(user.id, user.id);
  return { ok: true, threads: hydrate(rows).map((t, i) => ({ ...t, unread: rows[i].unread })) };
}
function editMessage(user, id, text) {
  const r = msgById(id); if (!r || r.deleted_at) throw err('Không tìm thấy tin nhắn.', 404);
  const { ch } = needMember(user, r.channel_id);
  if (r.user_id !== user.id) throw err('Chỉ sửa được tin nhắn của mình.', 403);
  if (r.kind === 'sticker') throw err('Không sửa được sticker – hãy thu hồi rồi gửi lại.');
  if (r.kind !== 'text') throw err('Không sửa được tin này.');
  if (parse(r.meta, {}).fwd) throw err('Không sửa được tin chuyển tiếp – hãy xoá rồi gửi lại.');
  if (String(text || '').length > 8000) throw err('Tin nhắn quá dài (tối đa 8.000 ký tự).');
  const lim = chatConfig().editMinutes; if (lim && Date.now() - Date.parse(r.created_at) > lim * 60e3) throw err(`Chỉ sửa được trong ${lim} phút sau khi gửi.`);
  text = String(text || '').replace(/\r\n/g, '\n').slice(0, 8000);
  if (!text.trim() && !parse(r.files, []).length) throw err('Tin nhắn trống.');
  const { mentions, refs } = parseText(text, ch);
  db.prepare('INSERT INTO chat_edits(message_id,text,at) VALUES(?,?,?)').run(r.id, r.text, nowIso());
  db.prepare('UPDATE chat_messages SET text=?, mentions=?, refs=?, edited_at=? WHERE id=?').run(text, JSON.stringify(mentions), JSON.stringify(refs), nowIso(), r.id);
  for (const uid of mentions) if (uid !== user.id) db.prepare('INSERT INTO chat_mentions(message_id,user_id,channel_id) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(r.id, uid, ch.id);
  ftsSet(r.id, fold(plain(text) + ' ' + parse(r.files, []).map(f => f.name).join(' ')));
  const out = outOne(r.id); sendTo(memberIds(ch.id), 'msg_update', out); return { ok: true, message: out };
}
function deleteMessage(user, id) {
  const r = msgById(id); if (!r || r.deleted_at) throw err('Không tìm thấy tin nhắn.', 404);
  const { ch, m } = needMember(user, r.channel_id);
  if (r.user_id !== user.id && !canManage(user, m)) throw err('Chỉ người gửi hoặc quản trị nhóm được thu hồi tin.', 403);
  db.prepare('INSERT INTO chat_edits(message_id,text,at) VALUES(?,?,?)').run(r.id, '[thu hồi bởi ' + user.username + '] ' + r.text, nowIso());
  db.prepare('UPDATE chat_messages SET deleted_at=?, pinned_at=NULL WHERE id=?').run(nowIso(), r.id);
  ftsSet(r.id, '');
  db.prepare('DELETE FROM chat_mentions WHERE message_id=?').run(r.id);
  audit(user.username, 'chat', 'delete-message', r.id, ch.name);
  const out = outOne(r.id); sendTo(memberIds(ch.id), 'msg_update', out); return { ok: true, message: out };
}
const EMOJI = ['👍', '❤️', '😂', '😮', '😢', '🎉', '👏', '🔥', '✅', '👀', '🙏', '💯'];
/** V5.4 · 1 emoji (kể cả biến thể màu da, ghép ZWJ, cờ) – không nhận chữ / số / HTML */
export const validEmoji = e => typeof e === 'string' && e.length > 0 && e.length <= 16 && (EMOJI.includes(e) ||
  (/^[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}‍️⃣]+$/u.test(e) && /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u.test(e)));
function react(user, id, emoji) {
  const r = msgById(id); if (!r || r.deleted_at) throw err('Không tìm thấy tin nhắn.', 404);
  const { ch } = needMember(user, r.channel_id);
  if (!validEmoji(emoji)) throw err('Biểu tượng cảm xúc không hợp lệ.');
  const has = db.prepare('SELECT 1 FROM chat_reactions WHERE message_id=? AND user_id=? AND emoji=?').get(r.id, user.id, emoji);
  if (has) db.prepare('DELETE FROM chat_reactions WHERE message_id=? AND user_id=? AND emoji=?').run(r.id, user.id, emoji);
  else {
    // V5.4: thả được mọi emoji trong bảng đầy đủ – giới hạn 20 loại / tin, 10 loại / người / tin
    const kinds = db.prepare('SELECT DISTINCT emoji FROM chat_reactions WHERE message_id=?').all(r.id).map(x => x.emoji);
    if (!kinds.includes(emoji) && kinds.length >= 20) throw err('Tin nhắn đã có quá nhiều loại cảm xúc.');
    if (db.prepare('SELECT COUNT(*) n FROM chat_reactions WHERE message_id=? AND user_id=?').get(r.id, user.id).n >= 10) throw err('Mỗi người thả tối đa 10 cảm xúc cho một tin.');
    db.prepare('INSERT INTO chat_reactions(message_id,user_id,emoji) VALUES(?,?,?)').run(r.id, user.id, emoji);
  }
  const out = outOne(r.id); sendTo(memberIds(ch.id), 'msg_update', out); return { ok: true, message: out };
}
function pin(user, id) {
  const r = msgById(id); if (!r || r.deleted_at) throw err('Không tìm thấy tin nhắn.', 404);
  const { ch } = needMember(user, r.channel_id);
  if (r.pinned_at) db.prepare('UPDATE chat_messages SET pinned_at=NULL, pinned_by=NULL WHERE id=?').run(r.id);
  else db.prepare('UPDATE chat_messages SET pinned_at=?, pinned_by=? WHERE id=?').run(nowIso(), user.id, r.id);
  const out = outOne(r.id); sendTo(memberIds(ch.id), 'msg_update', out); return { ok: true, message: out };
}

// ---------------------------------------------------------------- V5.4 · thao tác trên từng tin (kiểu Lark)
/** Tin nhắn mà người dùng được xem: còn tồn tại, là thành viên hội thoại, không nằm trước lúc vào nhóm (nhóm "chỉ thấy tin từ lúc vào") */
function needMsg(user, id, { allowDeleted = false } = {}) {
  const r = msgById(id); if (!r || (r.deleted_at && !allowDeleted)) throw err('Không tìm thấy tin nhắn.', 404);
  const { ch, m } = needMember(user, r.channel_id);
  if (r.id <= (m.joined_msg_id || 0)) throw err('Không tìm thấy tin nhắn.', 404);
  return { r, ch, m };
}
/** Danh sách người đã thả từng cảm xúc (ảnh đại diện + tên) – theo thứ tự thả */
function reactors(user, id) {
  const { r } = needMsg(user, id);
  const out = new Map();
  for (const x of db.prepare('SELECT x.emoji, u.id, u.name, u.avatar, u.title FROM chat_reactions x JOIN users u ON u.id=x.user_id WHERE x.message_id=? ORDER BY x.rowid').all(r.id)) {
    if (!out.has(x.emoji)) out.set(x.emoji, []);
    out.get(x.emoji).push({ id: x.id, name: x.name, avatar: x.avatar || '', title: x.title || '' });
  }
  return { ok: true, reactions: [...out].map(([emoji, users]) => ({ emoji, count: users.length, users })) };
}
const unMention = t => String(t || '').replace(MENTION_RE, '@$1'); // tin chuyển tiếp không @nhắc lại người trong hội thoại mới
/** Chuyển tiếp 1 hoặc nhiều tin tới 1 hoặc nhiều hội thoại mình là thành viên (kèm ghi chú). Tin mới hiện "Chuyển tiếp từ …". */
export function forward(user, b = {}) {
  const ids = [...new Set(list(b.messageIds).map(Number).filter(n => Number.isInteger(n) && n > 0))];
  if (!ids.length) throw err('Chọn tin nhắn để chuyển tiếp.');
  if (ids.length > 20) throw err('Mỗi lần chuyển tiếp tối đa 20 tin nhắn.');
  const targets = [...new Set(list(b.channelIds).map(Number).filter(n => Number.isInteger(n) && n > 0))];
  if (!targets.length) throw err('Chọn hội thoại nhận tin chuyển tiếp.');
  if (targets.length > 10) throw err('Mỗi lần chuyển tiếp tới tối đa 10 hội thoại.');
  const note = String(b.note || '').replace(/\r\n/g, '\n');
  if (note.length > 2000) throw err('Ghi chú kèm tối đa 2.000 ký tự.');
  const src = ids.map(id => needMsg(user, id)).map(x => x.r).sort((a, z) => a.id - z.id);
  for (const r of src) if (!r.text.trim() && !parse(r.files, []).length && r.kind !== 'sticker') throw err('Tin nhắn trống – không chuyển tiếp được.');
  const dest = targets.map(id => {
    const { ch, m } = needMember(user, id); // chỉ chuyển tới hội thoại mình là thành viên
    if (ch.archived) throw err(`Nhóm "${ch.name}" đã lưu trữ – không gửi được.`);
    if (ch.post_mode === 'admins' && !canManage(user, m)) throw err(`Nhóm "${ch.name}" chỉ quản trị nhóm được đăng tin.`, 403);
    return ch;
  });
  rateLimit(user.id);
  const names = new Map(db.prepare('SELECT id, name FROM users').all().map(u => [u.id, u.name]));
  const posted = [];
  for (const ch of dest) {
    if (note.trim()) posted.push(postMessage(user, ch.id, { text: note }, { skipChecks: true }).id);
    for (const r of src) {
      const sch = chRow(r.channel_id);
      const fwd = { id: r.id, userId: r.user_id, name: r.user_id ? names.get(r.user_id) || '' : 'Goku CRM', at: r.created_at, channelId: sch.id, channelName: sch.kind === 'dm' ? '' : sch.name, kind: r.kind };
      const prev = parse(r.meta, {}).fwd; if (prev) Object.assign(fwd, { userId: prev.userId, name: prev.name, at: prev.at, channelName: prev.channelName, channelId: prev.channelId, id: prev.id }); // chuyển tiếp lại: giữ nguồn gốc ban đầu
      const sticker = r.kind === 'sticker' ? parse(r.meta, {}).sticker : '';
      const files = sticker ? [] : parse(r.files, []);
      const msg = postMessage(user, ch.id, { text: sticker ? '' : (r.user_id ? unMention(r.text) : plain(r.text)) }, { kind: sticker ? 'sticker' : 'text', meta: sticker ? { sticker, fwd } : { fwd }, skipChecks: true, forwarded: true, trustedFiles: files });
      posted.push(msg.id);
    }
  }
  audit(user.username, 'chat', 'forward', ids.join(','), `→ ${targets.join(',')} · ${posted.length} tin`);
  return { ok: true, count: posted.length, messageIds: posted, channelIds: dest.map(c => c.id) };
}
/** Gắn cờ cá nhân (bật / tắt) – chỉ người gắn thấy, đồng bộ các tab qua SSE "flag" */
function setFlag(user, id, want) {
  const { r, ch } = needMsg(user, id);
  const has = !!db.prepare('SELECT 1 FROM chat_flags WHERE user_id=? AND message_id=?').get(user.id, r.id);
  const on = want === undefined || want === null ? !has : !!want;
  if (on && !has) db.prepare('INSERT INTO chat_flags(user_id,message_id,channel_id,at) VALUES(?,?,?,?)').run(user.id, r.id, ch.id, nowIso());
  if (!on && has) db.prepare('DELETE FROM chat_flags WHERE user_id=? AND message_id=?').run(user.id, r.id);
  sendTo([user.id], 'flag', { id: r.id, channelId: ch.id, flagged: on });
  return { ok: true, id: r.id, flagged: on };
}
function flagIds(user) { return db.prepare('SELECT message_id FROM chat_flags WHERE user_id=? ORDER BY at DESC LIMIT 1000').all(user.id).map(x => x.message_id); }
function flagged(user) {
  const rows = db.prepare(`SELECT x.* FROM chat_flags f JOIN chat_messages x ON x.id=f.message_id JOIN chat_members m ON m.channel_id=x.channel_id AND m.user_id=f.user_id
    JOIN chat_channels c ON c.id=x.channel_id AND c.deleted=0 WHERE f.user_id=? AND x.deleted_at IS NULL AND x.id>m.joined_msg_id ORDER BY f.at DESC LIMIT 200`).all(user.id);
  return { ok: true, messages: hydrate(rows) };
}
/** Xoá (thu hồi) nhiều tin của chính mình một lúc (chế độ Chọn nhiều) – tin người khác bị bỏ qua, quản trị nhóm xoá từng tin qua menu "…" */
function bulkDelete(user, ids0) {
  const ids = [...new Set(list(ids0).map(Number).filter(n => Number.isInteger(n) && n > 0))];
  if (!ids.length) throw err('Chọn tin nhắn cần xoá.');
  if (ids.length > 100) throw err('Mỗi lần xoá tối đa 100 tin nhắn.');
  const deleted = [], skipped = [];
  for (const id of ids) {
    try { if (msgById(id)?.user_id !== user.id) throw err('Chỉ xoá hàng loạt được tin của mình.', 403); deleteMessage(user, id); deleted.push(id); }
    catch (e) { skipped.push({ id, error: e.message }); }
  }
  return { ok: true, deleted, skipped, messages: deleted.map(outOne) };
}
// ---- Dịch bằng AI máy chủ (ẩn khi chưa cấu hình AI); bản dịch lưu đệm theo nội dung hiện tại của tin
const TR_TOOL = { name: 'ban_dich', description: 'Trả bản dịch của tin nhắn.', input_schema: { type: 'object', properties: { translation: { type: 'string', description: 'Bản dịch, giữ nguyên xuống dòng, emoji, tên người, link, mã dự án' } }, required: ['translation'] } };
const LANGS = { vi: 'tiếng Việt', en: 'tiếng Anh (English)' };
async function translateMessage(user, id, b = {}) {
  if (!aiStatus().enabled) throw err('Chưa cấu hình AI trong Cấu hình hệ thống – chưa dịch được.');
  const { r } = needMsg(user, id);
  const src = plain(r.text).trim().slice(0, 4000);
  if (!src) throw err('Tin nhắn không có chữ để dịch.');
  const to = Object.hasOwn(LANGS, b.to) ? b.to : /[À-ỹ]/.test(src) ? 'en' : 'vi';
  const hit = db.prepare('SELECT text FROM chat_translations WHERE message_id=? AND lang=? AND src=?').get(r.id, to, src);
  if (hit) return { ok: true, id: r.id, to, text: hit.text, cached: true };
  const res = await aiGenerate({ system: `Bạn là người dịch của công ty Goku (diễn hoạ 3D, Tour 360, chụp ảnh / quay phim bất động sản). Dịch tin nhắn công việc nội bộ sang ${LANGS[to]}, tự nhiên, ngắn gọn, giữ nguyên tên người, @nhắc tên, #mã, link, emoji và xuống dòng. Không giải thích, không thêm nội dung.`,
    tool: TR_TOOL, kind: 'chat', username: user.username, maxTokens: 1600, messages: [{ role: 'user', content: src }] });
  const text = str(res?.input?.translation ?? res?.text, 8000);
  if (!text) throw err('AI chưa trả về bản dịch – thử lại sau.');
  db.prepare('INSERT INTO chat_translations(message_id,lang,src,text,at) VALUES(?,?,?,?,?) ON CONFLICT(message_id,lang) DO UPDATE SET src=excluded.src, text=excluded.text, at=excluded.at').run(r.id, to, src, text, nowIso());
  return { ok: true, id: r.id, to, text };
}
/** Thêm nhiệm vụ vào "Việc cần làm" (state.tasks) từ một tin: nội dung tin, người được giao (thành viên hội thoại), hạn chót, link quay lại tin */
export function todoFromMessage(user, id, b = {}) {
  const { r, ch } = needMsg(user, id);
  const author = r.user_id ? userById(r.user_id) : null;
  const body = plain(r.text).trim(), fl = parse(r.files, []);
  const text = str(b.text, 300) || body.split('\n')[0].slice(0, 200) || (fl.length ? '📎 ' + fl.map(f => f.name).join(', ').slice(0, 200) : '');
  if (!text) throw err('Nhập nội dung nhiệm vụ.');
  const a = userById(Number(b.assigneeId) || user.id);
  if (!a || !a.active) throw err('Không tìm thấy người được giao.');
  if (!memRow(ch.id, a.id)) throw err('Người được giao phải là thành viên của hội thoại này.');
  const day = String(b.due || '').slice(0, 10);
  if (b.due && !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw err('Hạn chót không hợp lệ.');
  const time = /^\d{2}:\d{2}$/.test(String(b.time || '')) ? b.time : '17:00';
  const threadId = r.thread_id && !r.also_channel ? r.thread_id : null;
  const url = `#chat?c=${ch.id}&m=${r.id}${threadId ? '&t=' + threadId : ''}`;
  const chLabel = ch.kind === 'dm' ? 'chat riêng' : ch.name;
  const t = { id: 'cv_c' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), text, owners: [a.name], sales: a.name, ownerRole: '', due: day ? day + 'T' + time : '', start: '', priority: ['Cao', 'Bình thường', 'Thấp'].includes(b.priority) ? b.priority : 'Bình thường', listId: 'general', refType: '', refId: '',
    notes: [body.slice(0, 3000), `— Từ Trò chuyện: ${chLabel}${author ? ' · tin của ' + author.name : ''} (mở: ${url})`].filter(Boolean).join('\n\n'),
    chatRef: { channelId: ch.id, messageId: r.id, threadId, url }, subtasks: [], comments: [], done: false, createdAt: nowIso(), createdBy: user.name, createdById: user.id };
  serverUpdate('tasks', cur => [t, ...(Array.isArray(cur) ? cur : [])], user.username);
  audit(user.username, 'chat', 'todo-from-message', r.id, `${t.id} → ${a.name}`);
  return { ok: true, task: t };
}

// ---------------------------------------------------------------- tạo / quản lý nhóm
const URL_RE = /^https?:\/\/[^\s<>"']{3,500}$/i;
function cleanTabs(tabs) { return list(tabs).slice(0, 12).map(t => ({ id: str(t.id, 20) || crypto.randomBytes(4).toString('hex'), label: str(t.label, 40), url: str(t.url, 500) })).filter(t => t.label && URL_RE.test(t.url)); }
function createGroup(user, b = {}) {
  if (!canCreateGroup(user)) throw err('Tài khoản chưa được cấp quyền tạo nhóm. Liên hệ Admin.', 403);
  const name = str(b.name, 120); if (!name) throw err('Nhập tên nhóm.');
  const users = new Map(activeUsers().map(u => [u.id, u]));
  const ids = [...new Set(list(b.memberIds).map(Number).filter(id => users.has(id) && id !== user.id))];
  if (b.depts) for (const u of users.values()) if (list(b.depts).includes(DEPT[u.role]) && u.id !== user.id && !ids.includes(u.id)) ids.push(u.id);
  if (!ids.length) throw err('Chọn ít nhất 1 thành viên.');
  if (ids.length > 500) throw err('Tối đa 500 thành viên.');
  let projectId = '';
  if (b.projectId) {
    const p = projectsAll().find(x => String(x.id) === String(b.projectId));
    const vis = user.role === 'admin' || makeScope(user, getKey).visibleIds('projects').has(String(b.projectId));
    if (!p || !vis) throw err('Không tìm thấy dự án hoặc không có quyền xem.'); projectId = String(p.id);
  }
  const color = /^#[0-9a-f]{6}$/i.test(String(b.color || '')) ? b.color : '';
  const ch = createChannel({ kind: 'group', category: ['work', 'expert', 'project'].includes(b.category) ? b.category : 'work', name, description: b.description, color, projectId, ownerId: user.id, postMode: b.postMode === 'admins' ? 'admins' : 'all', history: b.history === 'join' ? 'join' : 'all', tabs: cleanTabs(b.tabs) }, user.username);
  addMember(ch.id, user.id, { role: 'owner' });
  for (const id of ids) addMember(ch.id, id);
  audit(user.username, 'chat', 'create-group', ch.id, `${name} · ${ids.length + 1} người`);
  systemPost(ch.id, `@[${user.name}](u:${user.id}) đã tạo nhóm "${name}".`, { icon: 'users' });
  sendTo(memberIds(ch.id), 'channel', { id: ch.id });
  return { ok: true, channel: channelOut(chRow(ch.id), user.id) };
}
function openDm(user, otherId) {
  const o = userById(otherId); if (!o || !o.active) throw err('Không tìm thấy nhân viên.');
  const key = [user.id, o.id].sort((a, b) => a - b).join('-');
  let ch = db.prepare('SELECT * FROM chat_channels WHERE dm_key=?').get(key);
  if (!ch) { ch = createChannel({ kind: 'dm', name: '', dmKey: key }, user.username); addMember(ch.id, user.id); if (o.id !== user.id) addMember(ch.id, o.id); }
  else if (!memRow(ch.id, user.id)) addMember(ch.id, user.id);
  return { ok: true, channel: channelOut(chRow(ch.id), user.id) };
}
function updateChannel(user, chId, b = {}) {
  const { ch, m } = needMember(user, chId);
  if (!canManage(user, m)) throw err('Chỉ trưởng / phó nhóm được sửa thông tin nhóm.', 403);
  if (ch.kind === 'dm') throw err('Không sửa được cuộc trò chuyện riêng.');
  const auto = ch.ref_type !== '';
  const set = (c, v) => db.prepare(`UPDATE chat_channels SET ${c}=? WHERE id=?`).run(v, ch.id);
  const changes = [];
  if (b.name !== undefined && !auto) { const n = str(b.name, 120); if (!n) throw err('Tên nhóm trống.'); if (n !== ch.name) { set('name', n); changes.push(`đổi tên nhóm thành "${n}"`); } }
  if (b.description !== undefined) set('description', str(b.description, 500));
  if (b.color !== undefined) set('color', /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '');
  if (b.tabs !== undefined) set('tabs', JSON.stringify(cleanTabs(b.tabs)));
  if (b.postMode !== undefined && ch.ref_type !== 'company') { if (!['all', 'admins'].includes(b.postMode)) throw err('Chế độ đăng tin không hợp lệ.'); set('post_mode', b.postMode); changes.push(b.postMode === 'admins' ? 'chuyển nhóm sang chế độ chỉ quản trị nhóm đăng tin' : 'cho phép mọi thành viên đăng tin'); }
  if (b.history !== undefined) set('history', b.history === 'join' ? 'join' : 'all');
  if (b.projectId !== undefined && ch.kind === 'group') set('project_id', String(b.projectId || ''));
  if (b.archived !== undefined && ch.ref_type !== 'company') { set('archived', b.archived ? 1 : 0); changes.push(b.archived ? 'lưu trữ nhóm' : 'mở lại nhóm'); }
  audit(user.username, 'chat', 'update-channel', ch.id, Object.keys(b).join(','));
  for (const c of changes) systemPost(ch.id, `@[${user.name}](u:${user.id}) đã ${c}.`, { icon: 'gear' });
  sendTo(memberIds(ch.id), 'channel', { id: ch.id });
  return { ok: true, channel: channelOut(chRow(ch.id), user.id) };
}
function members(user, chId) {
  const { ch } = needMember(user, chId);
  return { ok: true, members: db.prepare("SELECT m.user_id id, m.role, m.source, m.joined_at joinedAt FROM chat_members m JOIN users u ON u.id=m.user_id WHERE m.channel_id=? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, u.name").all(ch.id) };
}
function changeMembers(user, chId, b = {}) {
  const { ch, m } = needMember(user, chId);
  if (ch.kind === 'dm') throw err('Không thêm người vào chat riêng – hãy tạo nhóm mới.');
  const manager = canManage(user, m);
  const users = new Map(activeUsers().map(u => [u.id, u]));
  const added = [], removed = [];
  for (const id of list(b.add).map(Number)) {
    if (!users.has(id) || memRow(ch.id, id)) continue;
    if (!manager && ch.kind !== 'group') throw err('Chỉ quản trị nhóm được thêm người.', 403);
    addMember(ch.id, id); added.push(id);
  }
  for (const id of list(b.remove).map(Number)) {
    const x = memRow(ch.id, id); if (!x) continue;
    if (!manager) throw err('Chỉ trưởng / phó nhóm được mời thành viên ra khỏi nhóm.', 403);
    if (x.source === 'auto') throw err(`${users.get(id)?.name || 'Thành viên'} được đồng bộ tự động từ CRM (dự án / phòng ban) – sửa ở nguồn để gỡ khỏi nhóm.`);
    if (x.role === 'owner') throw err('Không mời trưởng nhóm ra – chuyển quyền trưởng nhóm trước.');
    db.prepare('DELETE FROM chat_members WHERE channel_id=? AND user_id=?').run(ch.id, id); removed.push(id);
  }
  for (const [k, role] of Object.entries(b.roles || {})) {
    const id = Number(k), x = memRow(ch.id, id); if (!x || !['owner', 'admin', 'member'].includes(role)) continue;
    if (!(user.role === 'admin' || m.role === 'owner')) throw err('Chỉ trưởng nhóm phân quyền phó nhóm / chuyển quyền trưởng nhóm.', 403);
    if (role === 'owner') { db.prepare("UPDATE chat_members SET role='admin', role_manual=1 WHERE channel_id=? AND role='owner'").run(ch.id); db.prepare('UPDATE chat_channels SET owner_id=? WHERE id=?').run(id, ch.id); systemPost(ch.id, `Trưởng nhóm mới: @[${users.get(id)?.name || ''}](u:${id}).`, { icon: 'users' }); }
    db.prepare('UPDATE chat_members SET role=?, role_manual=1 WHERE channel_id=? AND user_id=?').run(role, ch.id, id);
  }
  if (added.length) systemPost(ch.id, `@[${user.name}](u:${user.id}) đã thêm ${added.map(id => `@[${users.get(id).name}](u:${id})`).join(', ')} vào nhóm.`, { icon: 'users' });
  if (removed.length) systemPost(ch.id, `@[${user.name}](u:${user.id}) đã mời ${removed.map(id => users.get(id)?.name || 'thành viên').join(', ')} ra khỏi nhóm.`, { icon: 'users' });
  audit(user.username, 'chat', 'members', ch.id, `+${added.length} -${removed.length}`);
  sendTo([...memberIds(ch.id), ...removed], 'channel', { id: ch.id });
  return { ok: true, ...members(user, ch.id) };
}
function leave(user, chId) {
  const { ch, m } = needMember(user, chId);
  if (m.source === 'auto') throw err('Nhóm này đồng bộ tự động theo phòng ban / dự án – anh/chị có thể tắt thông báo thay vì rời nhóm.');
  if (m.role === 'owner' && db.prepare('SELECT COUNT(*) n FROM chat_members WHERE channel_id=?').get(ch.id).n > 1) throw err('Trưởng nhóm cần chuyển quyền cho người khác trước khi rời nhóm.');
  db.prepare('DELETE FROM chat_members WHERE channel_id=? AND user_id=?').run(ch.id, user.id);
  if (ch.kind !== 'dm') systemPost(ch.id, `${user.name} đã rời nhóm.`, { icon: 'users' });
  sendTo([user.id, ...memberIds(ch.id)], 'channel', { id: ch.id });
  return { ok: true };
}
function disband(user, chId) {
  const ch = chRow(chId); if (!ch || ch.deleted) throw err('Không tìm thấy nhóm.', 404);
  const m = memRow(ch.id, user.id);
  if (!(user.role === 'admin' || m?.role === 'owner')) throw err('Chỉ trưởng nhóm hoặc Admin được giải tán nhóm.', 403);
  if (ch.ref_type === 'company') throw err('Không giải tán nhóm Toàn công ty (tắt trong Trung tâm quản trị nếu cần).');
  const ids = memberIds(ch.id);
  db.prepare('UPDATE chat_channels SET deleted=1 WHERE id=?').run(ch.id);
  audit(user.username, 'chat', 'disband', ch.id, ch.name);
  sendTo(ids, 'channel', { id: ch.id, deleted: true });
  return { ok: true };
}
function setPrefs(user, chId, b = {}) {
  const { ch } = needMember(user, chId);
  if (b.muted !== undefined) db.prepare('UPDATE chat_members SET muted=? WHERE channel_id=? AND user_id=?').run(b.muted ? 1 : 0, ch.id, user.id);
  if (b.pinned !== undefined) db.prepare('UPDATE chat_members SET pinned=? WHERE channel_id=? AND user_id=?').run(b.pinned ? 1 : 0, ch.id, user.id);
  if (b.notify !== undefined) db.prepare('UPDATE chat_members SET notify=? WHERE channel_id=? AND user_id=?').run(b.notify === 'all' ? 'all' : '', ch.id, user.id);
  if (b.followThread !== undefined) { const root = msgById(b.followThread); if (root?.channel_id === ch.id) db.prepare('INSERT INTO chat_follows(root_id,user_id,muted) VALUES(?,?,?) ON CONFLICT(root_id,user_id) DO UPDATE SET muted=excluded.muted').run(root.id, user.id, b.follow ? 0 : 1); }
  sendTo([user.id], 'channel', { id: ch.id });
  return { ok: true, channel: channelOut(chRow(ch.id), user.id) };
}
const CH_AV_DIR = () => path.join(config.dataDir, 'chat-avatars');
function channelAvatar(user, chId, buf) {
  const { ch, m } = needMember(user, chId);
  if (!canManage(user, m) || ch.kind === 'dm') throw err('Chỉ trưởng / phó nhóm đổi ảnh nhóm.', 403);
  const t = imageType(buf); if (!t) throw err('Ảnh nhóm phải là JPG, PNG hoặc WebP.');
  if (buf.length > 600 * 1024) throw err('Ảnh quá lớn.');
  fs.mkdirSync(CH_AV_DIR(), { recursive: true });
  const ver = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 10) + '.' + t;
  fs.writeFileSync(path.join(CH_AV_DIR(), `${ch.id}-${ver}`), buf);
  if (ch.avatar && ch.avatar !== ver) fs.rm(path.join(CH_AV_DIR(), `${ch.id}-${ch.avatar}`), { force: true }, () => {});
  db.prepare('UPDATE chat_channels SET avatar=? WHERE id=?').run(ver, ch.id);
  sendTo(memberIds(ch.id), 'channel', { id: ch.id });
  return { ok: true, avatar: ver };
}
function typing(user, chId, threadId) {
  const { ch } = needMember(user, chId);
  sendTo(memberIds(ch.id).filter(x => x !== user.id), 'typing', { channelId: ch.id, userId: user.id, threadId: threadId ? Number(threadId) : null });
  return { ok: true };
}

// ---------------------------------------------------------------- ghim, tệp, tìm kiếm
function pins(user, chId) { const { ch } = needMember(user, chId); return { ok: true, messages: hydrate(db.prepare('SELECT * FROM chat_messages WHERE channel_id=? AND pinned_at IS NOT NULL AND deleted_at IS NULL ORDER BY pinned_at DESC LIMIT 100').all(ch.id)) }; }
// ---- thẻ phân loại
export const DEFAULT_LABELS = [{ id: 'kh', name: 'Khách hàng', color: '#dc2626' }, { id: 'goku', name: 'Goku', color: '#16a34a' }, { id: 'cv', name: 'Công việc', color: '#ea580c' }, { id: 'gap', name: 'Gấp', color: '#7c3aed' }, { id: 'sau', name: 'Trả lời sau', color: '#eab308' }];
function labelsOf(uid) { const r = db.prepare('SELECT data FROM chat_labels WHERE user_id=?').get(uid); return r ? parse(r.data, DEFAULT_LABELS) : DEFAULT_LABELS; }
function saveLabels(user, list0) {
  const seen = new Set();
  const list = (Array.isArray(list0) ? list0 : []).slice(0, 20).map((x, i) => ({ id: /^[a-z0-9_-]{1,20}$/i.test(String(x.id || '')) ? String(x.id) : 'l' + Date.now().toString(36) + i, name: str(x.name, 30), color: /^#[0-9a-f]{6}$/i.test(String(x.color || '')) ? x.color : '#64748b' })).filter(x => x.name && !seen.has(x.id) && seen.add(x.id));
  db.prepare("INSERT INTO chat_labels(user_id,data) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data, updated_at=datetime('now')").run(user.id, JSON.stringify(list));
  // gỡ thẻ đã xoá khỏi các hội thoại
  const ids = new Set(list.map(x => x.id));
  for (const r of db.prepare("SELECT channel_id, labels FROM chat_members WHERE user_id=? AND labels<>'[]'").all(user.id)) { const keep = parse(r.labels, []).filter(x => ids.has(x)); db.prepare('UPDATE chat_members SET labels=? WHERE channel_id=? AND user_id=?').run(JSON.stringify(keep), r.channel_id, user.id); }
  return { ok: true, labels: list };
}
function setChannelLabels(user, chId, labels) {
  const { ch } = needMember(user, chId), ids = new Set(labelsOf(user.id).map(x => x.id));
  const v = [...new Set((Array.isArray(labels) ? labels : []).map(String))].filter(x => ids.has(x)).slice(0, 10);
  db.prepare('UPDATE chat_members SET labels=? WHERE channel_id=? AND user_id=?').run(JSON.stringify(v), ch.id, user.id);
  return { ok: true, labels: v };
}
// ---- link đã gửi trong nhóm (để tìm lại tài liệu: Drive, Miro, Figma…)
const LINK_RE = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g;
function links(user, chId) {
  const { ch, m } = needMember(user, chId);
  const rows = db.prepare("SELECT id, user_id, text, created_at FROM chat_messages WHERE channel_id=? AND deleted_at IS NULL AND id>? AND text LIKE '%http%' ORDER BY id DESC LIMIT 400").all(ch.id, m.joined_msg_id || 0);
  const out = [], seen = new Set();
  for (const r of rows) for (const url of String(r.text).match(LINK_RE) || []) {
    if (seen.has(url) || out.length >= 300) continue; seen.add(url);
    let host = ''; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { continue; }
    out.push({ url, host, messageId: r.id, userId: r.user_id, at: r.created_at });
  }
  return { ok: true, links: out };
}
function files(user, chId) {
  const { ch, m } = needMember(user, chId);
  const rows = db.prepare(`SELECT f.id, f.name, f.mime, f.size, x.id message_id, x.user_id, x.created_at FROM chat_files cf JOIN files f ON f.id=cf.file_id JOIN chat_messages x ON x.id=cf.message_id
    WHERE cf.channel_id=? AND x.deleted_at IS NULL AND x.id>? ORDER BY x.id DESC LIMIT 300`).all(ch.id, m.joined_msg_id || 0);
  return { ok: true, files: rows.map(r => ({ id: r.id, name: r.name, mime: r.mime, size: r.size, messageId: r.message_id, userId: r.user_id, at: r.created_at })) };
}
export function search(user, q, chId) {
  const toks = fold(q).split(/[^a-z0-9]+/).filter(t => t.length >= 2).slice(0, 8);
  if (!toks.length) return { ok: true, results: [] };
  const base = `JOIN chat_members m ON m.channel_id=x.channel_id AND m.user_id=? JOIN chat_channels c ON c.id=x.channel_id AND c.deleted=0
    WHERE x.deleted_at IS NULL AND x.id>m.joined_msg_id ${chId ? 'AND x.channel_id=?' : ''}`;
  const rows = HAS_FTS
    ? db.prepare(`SELECT x.* FROM chat_fts JOIN chat_messages x ON x.id=chat_fts.rowid ${base} AND chat_fts MATCH ? ORDER BY x.id DESC LIMIT 60`).all(...[user.id, ...(chId ? [Number(chId)] : []), toks.map(t => `"${t}"*`).join(' AND ')])
    : db.prepare(`SELECT x.* FROM chat_messages x ${base} ${toks.map(() => "AND (' ' || x.fold) LIKE ?").join(' ')} ORDER BY x.id DESC LIMIT 60`).all(...[user.id, ...(chId ? [Number(chId)] : []), ...toks.map(t => '% ' + t + '%')]);
  return { ok: true, results: hydrate(rows) };
}
export function canOpenChatFile(user, fileId) {
  return !!db.prepare('SELECT 1 FROM chat_files cf JOIN chat_members m ON m.channel_id=cf.channel_id AND m.user_id=? JOIN chat_messages x ON x.id=cf.message_id AND x.deleted_at IS NULL WHERE cf.file_id=?').get(user.id, String(fileId))
    || (fileId === chatConfig().celebrate.image && user.role === 'admin');
}

// ---------------------------------------------------------------- #tag Dự án / Task (lọc theo quyền của từng người xem)
const STAGE_LABEL = { 'Backlog': 'Backlog', 'Not Started': 'Chưa làm', 'In Progress': 'Đang làm', 'UAT': 'Nghiệm thu', 'Pending': 'Tạm dừng', 'Done': 'Hoàn thành', 'Canceled': 'Huỷ' };
function visibility(user) {
  if (user.role === 'admin') return { p: () => true, t: () => true };
  const s = makeScope(user, getKey); const vp = s.visibleIds('projects'), vt = s.visibleIds('pmTasks');
  return { p: id => vp.has(String(id)), t: id => vt.has(String(id)) };
}
export function resolveRefs(user, refs) {
  const v = visibility(user), P = new Map(projectsAll().map(p => [String(p.id), p])), T = new Map(list(peek('pmTasks')).map(t => [String(t.id), t])), epics = peek('pmEpics');
  return list(refs).slice(0, 60).map(r => {
    const type = r.type === 'project' ? 'project' : 'task', id = String(r.id);
    if (type === 'project') { const p = P.get(id); if (!p) return { type, id, missing: true }; if (!v.p(id)) return { type, id, hidden: true };
      return { type, id, title: p.name || p.code, code: p.code || '', status: p.stage || '', statusLabel: STAGE_LABEL[p.stage] || p.stage || '', pm: p.pm || '', deadline: String(p.deadline || '').slice(0, 10), customer: p.customer || '' }; }
    const t = T.get(id); if (!t) return { type, id, missing: true }; if (!v.t(id)) return { type, id, hidden: true };
    const p = P.get(projectOfTask(t, epics));
    return { type, id, title: t.task || t.code || 'Task', code: t.code || '', status: t.status || '', statusLabel: STAGE_LABEL[t.status] || t.status || '', assignee: t.assignee || '', deadline: String(t.deadline || '').slice(0, 10), projectId: p ? String(p.id) : '', projectName: p ? (p.name || p.code) : '', point: t.point || '' };
  });
}
function refSearch(user, q, chId) {
  const v = visibility(user), f = fold(q).trim(), epics = peek('pmEpics');
  let prefer = '';
  if (chId) { const ch = chRow(chId); if (ch && memRow(ch.id, user.id)) prefer = ch.project_id || ''; }
  const hit = (...xs) => !f || xs.some(x => fold(x).includes(f));
  const projects = projectsAll().filter(p => v.p(p.id) && hit(p.name, p.code, p.customer)).sort((a, b) => (String(b.id) === prefer) - (String(a.id) === prefer)).slice(0, 6).map(p => ({ type: 'project', id: String(p.id), title: p.name || p.code, code: p.code || '', statusLabel: STAGE_LABEL[p.stage] || '' }));
  const tasks = list(peek('pmTasks')).filter(t => v.t(t.id) && t.status !== 'Canceled' && hit(t.task, t.code)).sort((a, b) => (projectOfTask(b, epics) === prefer) - (projectOfTask(a, epics) === prefer) || (a.status === 'Done') - (b.status === 'Done')).slice(0, 10)
    .map(t => ({ type: 'task', id: String(t.id), title: t.task || t.code, code: t.code || '', statusLabel: STAGE_LABEL[t.status] || '', assignee: t.assignee || '', projectId: projectOfTask(t, epics) }));
  return { ok: true, items: [...tasks, ...projects] };
}
/** Tạo Task dự án từ một tin nhắn – đi qua applyOps nên vẫn đúng quyền Dự án như khi tạo trong trang Dự án */
function taskFromMessage(user, msgId, b = {}) {
  const r = msgById(msgId); if (!r || r.deleted_at) throw err('Không tìm thấy tin nhắn.', 404);
  const { ch } = needMember(user, r.channel_id);
  const p = projectsAll().find(x => String(x.id) === String(b.projectId || ch.project_id));
  if (!p) throw err('Chọn dự án cho task.');
  const name = str(b.task, 300) || plain(r.text).split('\n')[0].slice(0, 200); if (!name) throw err('Nhập tên task.');
  const tasks = list(peek('pmTasks'));
  const n = tasks.reduce((m, t) => Math.max(m, Number(String(t.code || '').replace(/\D/g, '')) || 0), 0) + 1;
  const epic = list(peek('pmEpics')).find(e => String(e.projectId) === String(p.id));
  const t = { id: 'tsk_' + crypto.randomBytes(5).toString('hex'), code: 'TSK-' + n, projectId: String(p.id), epicId: epic ? epic.id : '', sprintId: '', task: name, tag: 'Task', priority: ['Cao', 'Trung bình', 'Thấp'].includes(b.priority) ? b.priority : 'Trung bình', point: '', assignee: str(b.assignee, 120), team: [], status: 'Backlog', deadline: /^\d{4}-\d{2}-\d{2}$/.test(b.deadline || '') ? b.deadline : '', description: plain(r.text).slice(0, 4000), chatRef: { channelId: ch.id, messageId: r.id }, createdBy: user.name, createdAt: nowIso() };
  applyOps([{ key: 'pmTasks', type: 'items', upserts: [t] }], user);
  systemPost(ch.id, `📌 @[${user.name}](u:${user.id}) đã tạo task #[${name}](task:${t.id}) từ tin nhắn${t.assignee ? ' – giao ' + t.assignee : ''}.`, { icon: 'checklist', task: t.id, from: r.id });
  return { ok: true, task: t };
}

// ---------------------------------------------------------------- AI tóm tắt
const AI_TOOL = { name: 'tom_tat_trao_doi', description: 'Tóm tắt cuộc trao đổi công việc nội bộ bằng tiếng Việt.', input_schema: { type: 'object', properties: {
  summary: { type: 'string', description: 'Tóm tắt 3–6 câu' }, decisions: { type: 'array', items: { type: 'string' } },
  todos: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, assignee: { type: 'string' }, deadline: { type: 'string' } }, required: ['text'] } },
  open_questions: { type: 'array', items: { type: 'string' } } }, required: ['summary'] } };
async function summarize(user, b = {}) {
  if (!aiStatus().enabled) throw err('Chưa cấu hình AI (OpenAI) trong Cấu hình hệ thống.');
  let rows, ch;
  if (b.threadId) { const root = msgById(b.threadId); if (!root) throw err('Không tìm thấy chủ đề.', 404); ch = needMember(user, root.channel_id).ch; rows = [root, ...db.prepare('SELECT * FROM chat_messages WHERE thread_id=? AND deleted_at IS NULL ORDER BY id').all(root.id)]; }
  else { const x = needMember(user, b.channelId); ch = x.ch; rows = db.prepare('SELECT * FROM chat_messages WHERE channel_id=? AND deleted_at IS NULL AND id>? ORDER BY id DESC LIMIT 200').all(ch.id, x.m.joined_msg_id || 0).reverse();
    if (b.since === 'unread') rows = rows.filter(r => r.id > x.m.last_read_id); }
  if (!rows.length) throw err('Không có tin nhắn để tóm tắt.');
  const names = new Map(db.prepare('SELECT id, name FROM users').all().map(u => [u.id, u.name]));
  const transcript = rows.map(r => `[${r.created_at.slice(5, 16).replace('T', ' ')}] ${r.user_id ? names.get(r.user_id) : 'Hệ thống'}: ${preview(r).slice(0, 800)}${parse(r.files, []).length ? ' (đính kèm ' + parse(r.files, []).map(f => f.name).join(', ') + ')' : ''}`).join('\n').slice(-24000);
  const res = await aiGenerate({ system: 'Bạn là trợ lý của công ty Goku (dịch vụ diễn hoạ 3D, Tour 360, chụp ảnh / quay phim BĐS). Tóm tắt trao đổi nội bộ ngắn gọn, đúng sự thật trong đoạn chat, không bịa. Nêu quyết định đã chốt, việc cần làm (người phụ trách, hạn nếu có) và câu hỏi còn bỏ ngỏ.', tool: AI_TOOL, kind: 'chat', username: user.username, maxTokens: 1200,
    messages: [{ role: 'user', content: `NHÓM: ${ch.name || 'Chat riêng'}\n\n${transcript}` }] });
  const j = res.input || {};
  return { ok: true, summary: str(j.summary, 3000), decisions: list(j.decisions).map(x => str(x, 300)).slice(0, 10), todos: list(j.todos).map(t => ({ text: str(t.text, 300), assignee: str(t.assignee, 80), deadline: str(t.deadline, 30) })).slice(0, 12), openQuestions: list(j.open_questions).map(x => str(x, 300)).slice(0, 8), count: rows.length };
}

// ---------------------------------------------------------------- chúc mừng deal Chốt
const money = v => Math.round(Number(v) || 0).toLocaleString('vi-VN') + ' đ';
const moneyShort = v => { v = Number(v) || 0; return v >= 1e9 ? '~' + (Math.round(v / 1e8) / 10).toLocaleString('vi-VN') + ' tỷ' : v >= 1e6 ? '~' + Math.round(v / 1e6).toLocaleString('vi-VN') + ' triệu' : money(v); };
const dealValue = d => Math.max(0, Number(d.price || d.value || 0) - Number(d.discount || 0));
const vnMonth = iso => { const t = Date.parse(iso || ''); return isNaN(t) ? '' : new Date(t + 7 * 3600e3).toISOString().slice(0, 7); };
export function renderTemplate(text, d, { users = activeUsers(), cfg = chatConfig().celebrate, deals = list(peek('deals')), projects = projectsAll() } = {}) {
  const ms = vnMonth(d.closedAt) || vnNow().toISOString().slice(0, 7);
  const won = deals.filter(x => ['Chốt', 'Hoàn thành'].includes(x.status) && vnMonth(x.closedAt) === ms);
  const order = won.sort((a, b) => String(a.closedAt).localeCompare(String(b.closedAt))).findIndex(x => String(x.id) === String(d.id)) + 1 || won.length;
  const tag = v => { const ids = idsOf(v, users); return ids.length ? ids.map(id => `@[${users.find(u => u.id === id).name}](u:${id})`).join(', ') : String(v || '').trim() || '—'; };
  const p = projects.find(x => String(x.dealId) === String(d.id));
  const svc = [...new Set([...list(d.serviceItems).map(x => x.service), ...String(d.service || '').split(/[,+]/)].map(x => String(x || '').trim()).filter(Boolean))].join(', ');
  const hide = cfg.hideValue;
  const vars = { sales: tag(d.sales), ten_deal: d.name || 'deal mới', khach_hang: d.customer || '—', dich_vu: svc || '—', gia_tri: hide ? '' : money(dealValue(d)), gia_tri_lam_tron: hide ? '' : moneyShort(dealValue(d)), mkt: d.mktOwner ? tag(d.mktOwner) : '—', pm: p?.pm ? tag(p.pm) : '—', ma_du_an: p?.code || '—', so_deal_thang: String(order || 1), doanh_so_thang: hide ? '' : moneyShort(won.reduce((n, x) => n + dealValue(x), 0)), thang: String(Number(ms.slice(5, 7))) + '/' + ms.slice(0, 4), ngay: new Date((Date.parse(d.closedAt) || Date.now()) + 7 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('/') };
  // dòng chỉ còn nhãn trống (vd "Giá trị: " khi đang ẩn giá trị) → bỏ cả dòng
  return String(text).split('\n').map(line => {
    let blank = false;
    const out = line.replace(/\{([a-z_]+)\}/g, (m, k) => { if (!(k in vars)) return m; if (vars[k] === '') blank = true; return vars[k]; });
    return blank && /^[^{}]*:\s*[·,–-]?\s*$/.test(out.replace(/\s+$/, '')) ? null : out.replace(/\s*·\s*$/, '');
  }).filter(x => x !== null).join('\n').trim();
}
function pickTemplate(cfg, d) {
  const v = dealValue(d);
  const ok = cfg.templates.filter(t => v >= (t.minValue || 0));
  const top = Math.max(...ok.map(t => t.minValue || 0));
  const best = ok.filter(t => (t.minValue || 0) === top);
  return (best[Math.floor(Math.random() * best.length)] || cfg.templates[0]).text;
}
function quietNow() { const h = vnNow().getUTCHours() + vnNow().getUTCMinutes() / 60; return h >= 21.5 || h < 7.5; }
function next830() { const n = vnNow(); const d = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 8, 30)); if (n.getTime() >= d.getTime()) d.setUTCDate(d.getUTCDate() + 1); return new Date(d.getTime() - 7 * 3600e3).toISOString(); }
export function celebrate(d, { test = false, user = null } = {}) {
  const cfg = chatConfig();
  if (!test && (!cfg.celebrate.enabled)) return [];
  if (!test && db.prepare('SELECT 1 FROM chat_log WHERE k=?').get('celebrate:' + d.id)) return [];
  if (!test) db.prepare('INSERT INTO chat_log(k) VALUES(?) ON CONFLICT DO NOTHING').run('celebrate:' + d.id);
  const text = renderTemplate(pickTemplate(cfg.celebrate, d), d);
  const targets = [];
  if (test) { const dm = openDm(user, user.id).channel; targets.push(dm.id); } // tin thử: gửi vào "Ghi chú của tôi" – không ai khác thấy
  else if (cfg.celebrate.toCompany) { const c = syncCompany(); if (c) targets.push(c.id); }
  if (cfg.celebrate.toSales && !test) { const s = db.prepare("SELECT id FROM chat_channels WHERE ref_type='dept' AND ref_id='sales' AND deleted=0").get(); if (s) targets.push(s.id); }
  const files = cfg.celebrate.image ? [cfg.celebrate.image] : [];
  const meta = { icon: 'trophy', dealId: d.id, test: !!test };
  if (!test && cfg.celebrate.quiet === 'defer' && quietNow()) {
    for (const id of targets) db.prepare('INSERT INTO chat_queue(send_at,channel_id,payload) VALUES(?,?,?)').run(next830(), id, JSON.stringify({ text, files, meta, kind: 'celebrate' }));
    return [];
  }
  return targets.map(id => systemPost(id, text, meta, 'celebrate', files)).filter(Boolean);
}
function runQueue() {
  const due = db.prepare('SELECT * FROM chat_queue WHERE send_at<=? ORDER BY id LIMIT 20').all(nowIso());
  for (const q of due) { db.prepare('DELETE FROM chat_queue WHERE id=?').run(q.id); const p = parse(q.payload, {}); systemPost(q.channel_id, p.text, p.meta, p.kind || 'system', p.files || []); }
}

// ---------------------------------------------------------------- lắng nghe thay đổi CRM
const byId = arr => new Map(list(arr).map(x => [String(x?.id), x]));
export function onCrmChange(pre, get) {
  const cfg = chatConfig();
  const touched = k => pre.has(k);
  // 1) Deal chuyển Chốt → chúc mừng (bỏ qua nhập hàng loạt > 5 deal một lúc)
  if (touched('deals')) {
    const old = byId(pre.get('deals')), won = list(get('deals')).filter(d => d.status === 'Chốt' && (old.has(String(d.id)) ? old.get(String(d.id)).status !== 'Chốt' : pre.get('deals') !== undefined));
    if (won.length && won.length <= 5) for (const d of won) celebrate(d);
  }
  // 2) Nhóm dự án: tạo theo thời điểm cấu hình, đồng bộ thành viên khi dự án / task đổi (chỉ các dự án bị ảnh hưởng)
  if (cfg.project.enabled && (touched('projects') || touched('pmTasks') || touched('contracts'))) {
    const P = byId(get('projects')), oldP = byId(pre.get('projects')), epics = get('pmEpics');
    const bulk = touched('projects') && pre.get('projects') === undefined && P.size > 3; // nạp dữ liệu ban đầu
    const affected = new Set(), signedNow = new Map();
    if (touched('projects')) for (const [id, p] of P) { const prev = oldP.get(id); if (!prev || JSON.stringify(prev) !== JSON.stringify(p)) affected.add(id); }
    if (touched('pmTasks')) {
      const oldT = byId(pre.get('pmTasks')), T = byId(get('pmTasks'));
      for (const [id, t] of T) { const w = oldT.get(id); if (!w || norm(w.assignee) !== norm(t.assignee) || w.status !== t.status) affected.add(projectOfTask(t, epics)); }
      for (const [id, w] of oldT) if (!T.has(id)) affected.add(projectOfTask(w, epics));
    }
    if (touched('contracts')) {
      const oldC = byId(pre.get('contracts')), signed = c => c && ['Đã ký', 'Đang thực hiện', 'Hoàn thành'].includes(c.status);
      for (const c of list(get('contracts'))) if (signed(c) && !signed(oldC.get(String(c.id)))) {
        const p = [...P.values()].find(x => String(x.contractId) === String(c.id) || (x.dealId && String(x.dealId) === String(c.dealId)));
        if (p) { signedNow.set(String(p.id), c); affected.add(String(p.id)); }
      }
    }
    for (const id of affected) {
      const p = P.get(id); if (!p) continue;
      const prev = oldP.get(id), isNew = touched('projects') && !prev && !bulk, c = signedNow.get(id);
      const ch = db.prepare("SELECT * FROM chat_channels WHERE ref_type='project' AND ref_id=?").get(id);
      if (!ch) {
        const want = !['Done', 'Canceled'].includes(p.stage) && (cfg.project.trigger === 'won' ? isNew : (!!c || (isNew && !p.dealId)));
        if (want) { const nc = projectChannel(p); if (c && nc && cfg.system.contractSigned) systemPost(nc.id, `✍️ Hợp đồng ${c.code || ''} đã ký – dự án chính thức triển khai.`, { icon: 'handshake' }); }
        continue;
      }
      if (ch.deleted) continue;
      projectChannel(p, { create: false });
      if (prev && norm(prev.pm) !== norm(p.pm)) systemPost(ch.id, `👤 PM dự án: ${prev.pm || '(trống)'} → ${p.pm || '(trống)'}. Trưởng nhóm cập nhật theo PM.`, { icon: 'users' });
      if (prev && prev.stage !== p.stage && cfg.system.stageChange) systemPost(ch.id, `Dự án chuyển giai đoạn: ${STAGE_LABEL[prev.stage] || prev.stage || '—'} → **${STAGE_LABEL[p.stage] || p.stage}**.`, { icon: 'trend' });
      if (c && cfg.system.contractSigned) systemPost(ch.id, `✍️ Hợp đồng ${c.code || ''} đã ký – dự án chính thức triển khai.`, { icon: 'handshake' });
      if (prev && cfg.project.archiveOnEnd && ['Done', 'Canceled'].includes(p.stage) && !['Done', 'Canceled'].includes(prev.stage) && !ch.archived) {
        systemPost(ch.id, p.stage === 'Done' ? '🏁 Dự án đã hoàn thành – nhóm được lưu trữ (vẫn xem & tìm lại được tin cũ).' : 'Dự án đã huỷ – nhóm được lưu trữ.', { icon: 'archive' });
        db.prepare('UPDATE chat_channels SET archived=1 WHERE id=?').run(ch.id); sendTo(memberIds(ch.id), 'channel', { id: ch.id });
      }
    }
  }
  // 3) V5.1: KHÔNG còn đăng tin hệ thống khi Task / User Story hoàn thành hoặc được giao người làm (để không đẩy trôi
  //    trao đổi trong nhóm dự án). Người được giao task vẫn tự vào nhóm (bước 2), thông báo cá nhân vẫn qua hộp thông báo của Dự án.
}

// ---------------------------------------------------------------- đồng bộ định kỳ
export function syncAuto() {
  try { syncCompany(); syncDepts(); } catch (e) { console.error('[chat] sync', e.message); }
  try { if (chatConfig().project.enabled) for (const ch of db.prepare("SELECT ref_id FROM chat_channels WHERE ref_type='project' AND deleted=0 AND archived=0").all()) { const p = projectsAll().find(x => String(x.id) === ch.ref_id); if (p) projectChannel(p, { create: false }); } } catch (e) { console.error('[chat] project sync', e.message); }
}
export function createForRunning(user, mode = 'active') {
  let created = 0;
  for (const p of projectsAll()) {
    if (mode === 'active' && ['Done', 'Canceled'].includes(p.stage)) continue;
    if (db.prepare("SELECT 1 FROM chat_channels WHERE ref_type='project' AND ref_id=?").get(String(p.id))) continue;
    projectChannel(p, { by: user.username }); created++;
  }
  audit(user.username, 'chat', 'create-project-groups', '', `${created} nhóm (${mode})`);
  return { ok: true, created };
}
function adminChannels() {
  return { ok: true, channels: db.prepare("SELECT c.*, (SELECT COUNT(*) FROM chat_members m WHERE m.channel_id=c.id) n, (SELECT COUNT(*) FROM chat_messages x WHERE x.channel_id=c.id) msgs FROM chat_channels c WHERE c.kind<>'dm' ORDER BY c.deleted, c.archived, c.last_at DESC").all()
    .map(c => ({ id: c.id, kind: c.kind, name: c.name, refType: c.ref_type, archived: !!c.archived, deleted: !!c.deleted, members: c.n, messages: c.msgs, lastAt: c.last_at, color: c.color || COLORS[c.kind] })), stats: { messages: db.prepare('SELECT COUNT(*) n FROM chat_messages').get().n, dms: db.prepare("SELECT COUNT(*) n FROM chat_channels WHERE kind='dm'").get().n, files: db.prepare('SELECT COUNT(*) n, COALESCE(SUM(f.size),0) b FROM chat_files cf JOIN files f ON f.id=cf.file_id').get() } };
}
function adminJoin(user, chId, restore) {
  const ch = chRow(chId); if (!ch || ch.kind === 'dm') throw err('Không tìm thấy nhóm.', 404);
  if (restore) db.prepare('UPDATE chat_channels SET deleted=0 WHERE id=?').run(ch.id);
  if (!memRow(ch.id, user.id)) { addMember(ch.id, user.id, { role: 'admin' }); systemPost(ch.id, `Quản trị hệ thống ${user.name} đã tham gia nhóm.`, { icon: 'users' }); }
  sendTo(memberIds(ch.id), 'channel', { id: ch.id });
  return { ok: true, channel: channelOut(chRow(ch.id), user.id) };
}

// ---------------------------------------------------------------- tuyến API
let started = false;
export function mount(app, { wrap, requireAuth, requireRole }) {
  const admin = requireRole('admin');
  const bootstrap = user => {
    const cfg = chatConfig();
    return { ok: true, me: user.id, channels: myChannels(user), people: db.prepare('SELECT id, name, username, role, team, title, prod_team, avatar, status_text, presence FROM users WHERE active=1 ORDER BY name').all().map(u => ({ id: u.id, name: u.name, username: u.username, role: u.role, team: u.team || '', title: u.title || '', prodTeam: u.prod_team || '', avatar: u.avatar || '', statusText: u.status_text || '', presence: u.presence || '', dept: DEPT[u.role] || '' })),
      online: online(), labels: labelsOf(user.id), canCreate: canCreateGroup(user), emoji: EMOJI, stickers: Object.keys(STICKERS), ai: aiStatus().enabled, editMinutes: cfg.editMinutes, flags: flagIds(user), translate: aiStatus().enabled,
      mentionsUnread: db.prepare('SELECT COUNT(*) n FROM chat_mentions WHERE user_id=? AND read=0').get(user.id).n };
  };
  app.get('/api/chat/bootstrap', requireAuth, (req, res) => res.json(bootstrap(req.user)));
  app.get('/api/chat/channels', requireAuth, (req, res) => res.json({ ok: true, channels: myChannels(req.user), online: online() }));
  app.get('/api/chat/unread', requireAuth, (req, res) => { const c = myChannels(req.user); res.json({ ok: true, unread: c.filter(x => !x.muted).reduce((n, x) => n + x.unread, 0) + c.filter(x => x.muted).reduce((n, x) => n + x.mentions, 0), mentions: c.reduce((n, x) => n + x.mentions, 0) }); });
  app.post('/api/chat/channels', requireAuth, wrap(req => createGroup(req.user, req.body || {})));
  app.post('/api/chat/dm', requireAuth, wrap(req => openDm(req.user, Number(req.body?.userId))));
  app.get('/api/chat/channels/:id', requireAuth, wrap(req => ({ ok: true, channel: channelOut(needMember(req.user, req.params.id).ch, req.user.id) })));
  app.patch('/api/chat/channels/:id', requireAuth, wrap(req => updateChannel(req.user, req.params.id, req.body || {})));
  app.delete('/api/chat/channels/:id', requireAuth, wrap(req => disband(req.user, req.params.id)));
  app.get('/api/chat/channels/:id/messages', requireAuth, wrap(req => listMessages(req.user, req.params.id, req.query)));
  app.post('/api/chat/channels/:id/messages', requireAuth, wrap(req => ({ ok: true, message: postMessage(req.user, req.params.id, req.body || {}) })));
  app.post('/api/chat/channels/:id/read', requireAuth, wrap(req => markRead(req.user, req.params.id, req.body?.lastId)));
  app.post('/api/chat/channels/:id/typing', requireAuth, wrap(req => typing(req.user, req.params.id, req.body?.threadId)));
  app.get('/api/chat/channels/:id/members', requireAuth, wrap(req => members(req.user, req.params.id)));
  app.post('/api/chat/channels/:id/members', requireAuth, wrap(req => changeMembers(req.user, req.params.id, req.body || {})));
  app.post('/api/chat/channels/:id/leave', requireAuth, wrap(req => leave(req.user, req.params.id)));
  app.post('/api/chat/channels/:id/prefs', requireAuth, wrap(req => setPrefs(req.user, req.params.id, req.body || {})));
  app.get('/api/chat/channels/:id/pins', requireAuth, wrap(req => pins(req.user, req.params.id)));
  app.get('/api/chat/channels/:id/files', requireAuth, wrap(req => files(req.user, req.params.id)));
  app.get('/api/chat/channels/:id/links', requireAuth, wrap(req => links(req.user, req.params.id)));
  app.post('/api/chat/channels/:id/labels', requireAuth, wrap(req => setChannelLabels(req.user, req.params.id, req.body?.labels)));
  app.get('/api/chat/labels', requireAuth, (req, res) => res.json({ ok: true, labels: labelsOf(req.user.id) }));
  app.put('/api/chat/labels', requireAuth, wrap(req => saveLabels(req.user, req.body?.labels)));
  const raw = (req, res, next) => { const chunks = []; let n = 0; req.on('data', c => { n += c.length; if (n > 700 * 1024) { req.destroy(); return; } chunks.push(c); }); req.on('end', () => { req.rawBody = Buffer.concat(chunks); next(); }); req.on('error', next); };
  app.post('/api/chat/channels/:id/avatar', requireAuth, raw, wrap(req => channelAvatar(req.user, req.params.id, req.rawBody)));
  app.get('/api/chat/channel-avatar/:id', requireAuth, (req, res) => {
    const ch = chRow(req.params.id); if (!ch || !ch.avatar || !memRow(ch.id, req.user.id)) return res.status(404).end();
    const f = path.join(CH_AV_DIR(), `${ch.id}-${ch.avatar}`); if (!fs.existsSync(f)) return res.status(404).end();
    res.setHeader('Content-Type', 'image/' + ch.avatar.split('.').pop()); res.setHeader('Cache-Control', req.query.v === ch.avatar ? 'private, max-age=31536000, immutable' : 'private, no-cache');
    fs.createReadStream(f).on('error', () => res.destroy()).pipe(res);
  });
  app.get('/api/chat/messages/:id/thread', requireAuth, wrap(req => thread(req.user, req.params.id)));
  app.post('/api/chat/messages/:id/thread-read', requireAuth, wrap(req => threadRead(req.user, req.params.id)));
  app.patch('/api/chat/messages/:id', requireAuth, wrap(req => editMessage(req.user, req.params.id, req.body?.text)));
  app.delete('/api/chat/messages/:id', requireAuth, wrap(req => deleteMessage(req.user, req.params.id)));
  app.post('/api/chat/messages/:id/react', requireAuth, wrap(req => react(req.user, req.params.id, String(req.body?.emoji || ''))));
  app.post('/api/chat/messages/:id/pin', requireAuth, wrap(req => pin(req.user, req.params.id)));
  app.post('/api/chat/messages/:id/task', requireAuth, wrap(req => taskFromMessage(req.user, req.params.id, req.body || {})));
  // V5.4 · thao tác tin nhắn kiểu Lark
  app.get('/api/chat/messages/:id/reactions', requireAuth, wrap(req => reactors(req.user, req.params.id)));
  app.post('/api/chat/messages/:id/flag', requireAuth, wrap(req => setFlag(req.user, req.params.id, req.body?.flagged)));
  app.post('/api/chat/messages/:id/translate', requireAuth, wrap(req => translateMessage(req.user, req.params.id, req.body || {})));
  app.post('/api/chat/messages/:id/todo', requireAuth, wrap(req => todoFromMessage(req.user, req.params.id, req.body || {})));
  app.post('/api/chat/forward', requireAuth, wrap(req => forward(req.user, req.body || {})));
  app.post('/api/chat/bulk-delete', requireAuth, wrap(req => bulkDelete(req.user, req.body?.ids)));
  app.get('/api/chat/flags', requireAuth, wrap(req => flagged(req.user)));
  app.get('/api/chat/threads', requireAuth, wrap(req => myThreads(req.user)));
  app.get('/api/chat/search', requireAuth, wrap(req => search(req.user, String(req.query.q || ''), req.query.channel)));
  app.get('/api/chat/refs', requireAuth, wrap(req => ({ ok: true, refs: resolveRefs(req.user, String(req.query.r || '').split(',').filter(Boolean).map(x => { const i = x.indexOf(':'); return { type: x.slice(0, i), id: x.slice(i + 1) }; })) })));
  app.get('/api/chat/ref-search', requireAuth, wrap(req => refSearch(req.user, String(req.query.q || ''), req.query.channel)));
  app.post('/api/chat/ai/summary', requireAuth, wrap(req => summarize(req.user, req.body || {})));
  app.post('/api/chat/presence', requireAuth, wrap(req => { for (const c of clients.get(req.user.id) || []) if (!req.body?.cid || c.cid === req.body.cid) { c.visible = !!req.body?.visible; c.at = Date.now(); } return { ok: true }; }));
  // ---- quản trị
  app.get('/api/chat/config', admin, (req, res) => res.json({ ok: true, config: chatConfig(), vars: TEMPLATE_VARS, defaults: DEFAULTS }));
  app.put('/api/chat/config', admin, wrap(req => ({ ok: true, config: setChatConfig(req.body || {}, req.user.username) })));
  app.post('/api/chat/config/preview', admin, wrap(req => {
    const deals = list(peek('deals')), d = deals.find(x => String(x.id) === String(req.body?.dealId)) || deals.find(x => x.status === 'Chốt') || { id: 'demo', name: 'Tour 360 dự án mẫu', customer: 'Công ty ABC', sales: req.user.name, service: 'Tour 360', price: 350000000, closedAt: nowIso() };
    const cfg = { ...chatConfig().celebrate, ...(req.body?.hideValue !== undefined ? { hideValue: !!req.body.hideValue } : {}) };
    return { ok: true, text: renderTemplate(String(req.body?.text || DEFAULT_TEMPLATE), d, { cfg }), deal: { id: d.id, name: d.name } };
  }));
  app.post('/api/chat/config/test', admin, wrap(req => { const deals = list(peek('deals')); const d = deals.find(x => x.status === 'Chốt') || { id: 'demo', name: 'Tour 360 dự án mẫu', customer: 'Công ty ABC', sales: req.user.name, service: 'Tour 360', price: 350000000, closedAt: nowIso() }; const out = celebrate(d, { test: true, user: req.user }); return { ok: true, sent: out.length }; }));
  app.get('/api/chat/admin/channels', admin, (req, res) => res.json(adminChannels()));
  app.post('/api/chat/admin/channels/:id/join', admin, wrap(req => adminJoin(req.user, req.params.id, !!req.body?.restore)));
  app.post('/api/chat/admin/sync-projects', admin, wrap(req => createForRunning(req.user, req.body?.mode === 'all' ? 'all' : 'active')));
  app.post('/api/chat/admin/sync', admin, wrap(() => { syncAuto(); return { ok: true }; }));
  // ---- thời gian thực
  app.get('/api/chat/stream', requireAuth, (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(`retry: 4000\nevent: hello\ndata: ${JSON.stringify({ at: nowIso() })}\n\n`);
    const set = clients.get(req.user.id) || new Set(); clients.set(req.user.id, set);
    if (set.size >= 8) { const first = [...set][0]; try { first.res.end(); } catch {} set.delete(first); }
    const c = { res, visible: true, at: Date.now(), cid: String(req.query.cid || '').slice(0, 40) }; const wasOnline = set.size > 0; set.add(c);
    if (!wasOnline) sendTo(online().filter(x => x !== req.user.id), 'presence', { userId: req.user.id, online: true });
    const hb = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 25e3);
    req.on('close', () => { clearInterval(hb); set.delete(c); if (!set.size) { clients.delete(req.user.id); setTimeout(() => { if (!clients.get(req.user.id)?.size) sendTo(online(), 'presence', { userId: req.user.id, online: false }); }, 8e3); } });
  });
  if (!started) {
    started = true;
    onCommit((pre, get) => onCrmChange(pre, get));
    setImmediate(syncAuto);
    const t1 = setInterval(syncAuto, 3 * 60e3), t2 = setInterval(() => { try { runQueue(); } catch (e) { console.error('[chat] queue', e.message); } }, 60e3);
    t1.unref?.(); t2.unref?.();
  }
}
