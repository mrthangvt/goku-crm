// Goku CRM V3.9 · Thông báo đẩy "Goku Bell" (Web Push chuẩn VAPID – không cần Firebase)
// - Mỗi thiết bị bấm "Cho phép thông báo" → lưu một subscription gắn với tài khoản.
// - Máy chủ gửi thông báo theo SỰ KIỆN, chỉ tới người được phép thấy bản ghi (phạm vi dữ liệu) và
//   thuộc vai trò được Admin bật cho sự kiện đó (Cấu hình → Thông báo đẩy).
// - Nội dung thông báo ngắn gọn, không chứa số tiền, số điện thoại hay báo giá.
import webpush from 'web-push';
import fs from 'node:fs';
import path from 'node:path';
import { db, audit } from './db.js';
import { config } from './config.js';
import { getSecret, setSecret } from './settings.js';
import { makeScope } from './scope.js';

db.exec(`CREATE TABLE IF NOT EXISTS push_subs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
  agent TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_ok TEXT, fails INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event TEXT NOT NULL, title TEXT NOT NULL, body TEXT, url TEXT, tag TEXT, ref TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), read_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, id DESC);
CREATE TABLE IF NOT EXISTS user_prefs (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));`);

// Sự kiện & vai trò nhận mặc định (Admin chỉnh trong dataScopes.push)
export const EVENTS = {
  lead_new: { label: 'Lead mới từ Marketing / hệ thống', roles: ['admin', 'sales_director', 'sales_lead', 'sales', 'mkt_lead'] },
  lead_assigned: { label: 'Lead được giao cho tôi', roles: ['bod', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff'] },
  task_assigned: { label: 'Việc cần làm / task dự án giao cho tôi', roles: ['admin', 'bod', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff', 'account_lead', 'account_staff', 'production_lead', 'production', 'project_admin', 'accountant', 'hr'] },
  approval: { label: 'Yêu cầu chờ tôi duyệt / kết quả duyệt', roles: ['admin', 'bod', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff', 'account_staff'] },
  deal_won: { label: 'Cơ hội chốt (hợp đồng, dự án mới)', roles: ['admin', 'bod', 'sales_director', 'project_admin', 'account_lead'] },
  receipt: { label: 'Phiếu thu chờ xác nhận', roles: ['admin', 'accountant'] },
  payment_due: { label: 'Nhắc hạn thanh toán · CĐT hẹn xác nhận hoá đơn', roles: ['admin', 'bod', 'project_admin', 'accountant', 'sales_director', 'sales_lead', 'sales', 'account_lead', 'account_staff'] },
  contract_flow: { label: 'Hợp đồng chuyển bước (Kế toán · chờ xác nhận · xuất chính thức)', roles: ['admin', 'bod', 'project_admin', 'accountant', 'sales_director', 'sales_lead', 'sales'] }, // V5.1 · V5.4: BOD đứng tên cơ hội
  chat: { label: 'Trò chuyện: được nhắc tên, tin nhắn riêng, trả lời chủ đề', roles: ['admin', 'bod', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff', 'account_lead', 'account_staff', 'production_lead', 'production', 'project_admin', 'accountant', 'hr'] },
  workplace: { label: 'Nơi làm việc: đơn chờ tôi duyệt · kết quả duyệt đơn của tôi', roles: ['admin', 'bod', 'hr', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff', 'account_lead', 'account_staff', 'production_lead', 'production', 'project_admin', 'accountant'] }, // V5.2
  attendance: { label: 'Nhắc chấm công: chưa check-in / chưa check-out theo giờ HCNS cài đặt', roles: ['admin', 'bod', 'hr', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff', 'account_lead', 'account_staff', 'production_lead', 'production', 'project_admin', 'accountant'] }, // V5.4
  project_news: { label: 'Bảng tin dự án mới mỗi sáng · nhu cầu khách mới tìm thấy', roles: ['admin', 'bod', 'mkt_lead', 'mkt_staff', 'sales_director'] },
  meeting: { label: 'Lịch họp: được mời họp · đổi giờ / huỷ họp · nhắc trước giờ họp', roles: ['admin', 'bod', 'hr', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff', 'account_lead', 'account_staff', 'production_lead', 'production', 'project_admin', 'accountant'] }, // V5.4: server/calendar-v54.js
  // V5.4: người nhận chọn theo từng dự án (🔔 Thông báo hoàn thành) – server/pm-v54.js
  pm_done: { label: 'Dự án: Dự án / Epic / User Story / Task hoàn thành (theo mức đã bật trong từng dự án)', roles: ['admin', 'bod', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff', 'account_lead', 'account_staff', 'production_lead', 'production', 'project_admin', 'accountant', 'hr'] }
};

let vapid = null;
function keys() {
  if (vapid) return vapid;
  let pub = getSecret('push.vapidPublic'), priv = getSecret('push.vapidPrivate');
  if (!pub || !priv) { const k = webpush.generateVAPIDKeys(); pub = k.publicKey; priv = k.privateKey; setSecret('push.vapidPublic', pub); setSecret('push.vapidPrivate', priv); }
  const subject = process.env.PUSH_SUBJECT || (config.publicUrl.startsWith('https://') ? config.publicUrl : 'mailto:admin@goku.agency');
  webpush.setVapidDetails(subject, pub, priv);
  return (vapid = { publicKey: pub });
}
export const publicKey = () => keys().publicKey;

export function subscribe(user, sub, agent) {
  const ep = String(sub?.endpoint || '');
  if (!/^https:\/\//.test(ep) || !sub?.keys?.p256dh || !sub?.keys?.auth) throw new Error('Đăng ký thông báo không hợp lệ.');
  db.prepare("INSERT INTO push_subs(user_id,endpoint,p256dh,auth,agent) VALUES(?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth, agent=excluded.agent, fails=0")
    .run(user.id, ep, sub.keys.p256dh, sub.keys.auth, String(agent || '').slice(0, 200));
  return { ok: true, devices: db.prepare('SELECT COUNT(*) n FROM push_subs WHERE user_id=?').get(user.id).n };
}
export function unsubscribe(user, endpoint) {
  if (endpoint) db.prepare('DELETE FROM push_subs WHERE user_id=? AND endpoint=?').run(user.id, String(endpoint));
  return { ok: true };
}
export function removeUserSubs(userId) { db.prepare('DELETE FROM push_subs WHERE user_id=?').run(userId); }
export function deviceCount(userId) { return db.prepare('SELECT COUNT(*) n FROM push_subs WHERE user_id=?').get(userId).n; }

// ---- Tuỳ chọn cá nhân (lưu trên máy chủ, không lưu trong trình duyệt) ----
export function getPrefs(userId) { const r = db.prepare('SELECT data FROM user_prefs WHERE user_id=?').get(userId); try { return r ? JSON.parse(r.data) : {}; } catch { return {}; } }
export function setPrefs(userId, data) {
  const json = JSON.stringify(data || {});
  if (json.length > 2 * 1024 * 1024) throw new Error('Dữ liệu cá nhân quá lớn.');
  db.prepare("INSERT INTO user_prefs(user_id,data,updated_at) VALUES(?,?,datetime('now')) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at").run(userId, json);
  return { ok: true };
}

// ---- Gửi ----
// PUSH_DRY_RUN=1 (kiểm thử): ghi thông báo ra data/push-dryrun.jsonl thay vì gửi thật
const DRY = process.env.PUSH_DRY_RUN === '1';
async function sendTo(userId, payload) {
  keys();
  const subs = db.prepare('SELECT * FROM push_subs WHERE user_id=?').all(userId);
  if (DRY) { if (subs.length) fs.appendFileSync(path.join(config.dataDir, 'push-dryrun.jsonl'), JSON.stringify({ userId, devices: subs.length, ...payload }) + '\n'); return subs.length; }
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600 * 24, urgency: payload.urgency || 'normal' });
      db.prepare("UPDATE push_subs SET last_ok=datetime('now'), fails=0 WHERE id=?").run(s.id); sent++;
    } catch (e) {
      // 404/410: thiết bị đã gỡ quyền / cài lại → xoá
      if (e.statusCode === 404 || e.statusCode === 410 || s.fails >= 5) db.prepare('DELETE FROM push_subs WHERE id=?').run(s.id);
      else db.prepare('UPDATE push_subs SET fails=fails+1 WHERE id=?').run(s.id);
    }
  }
  return sent;
}
export async function sendTest(user) {
  const n = await sendTo(user.id, { title: 'Goku Bell', body: `Xin chào ${user.name}! Thông báo đẩy đã hoạt động trên thiết bị này.`, url: '/#dashboard', tag: 'test' });
  return { ok: true, devices: n };
}

function roleAllowed(event, user, get) {
  const cfg = get('dataScopes')?.push?.[event];
  const roles = Array.isArray(cfg) ? cfg : EVENTS[event].roles;
  return roles.includes(user.role);
}
function optedIn(event, userId) { const p = getPrefs(userId); return p?.notify?.[event] !== false; }
const norm = v => String(v ?? '').trim().toLowerCase();
const isUser = (u, v) => !!v && [norm(u.name), norm(u.username), String(u.id)].includes(norm(v));

/** Tính danh sách thông báo từ thay đổi dữ liệu (gọi SAU khi giao dịch ghi xong). */
export function eventsFromChanges(snapshots, get, actor) {
  const out = [];
  const users = db.prepare('SELECT u.* FROM users u WHERE u.active=1').all(); // V4.0: hộp thông báo trong CRM cho mọi người; đẩy ra điện thoại chỉ khi có thiết bị
  if (!users.length) return out;
  const list = k => Array.isArray(get(k)) ? get(k) : [];
  const prevMap = k => new Map((Array.isArray(snapshots.get(k)) ? snapshots.get(k) : []).map(x => [String(x.id), x]));
  const scopes = new Map();
  const scopeOf = u => scopes.get(u.id) || (scopes.set(u.id, makeScope(u, get)), scopes.get(u.id));
  // khoá chưa từng có trên máy chủ + nhiều bản ghi cùng lúc = nạp dữ liệu ban đầu (không báo); 1–3 bản ghi = tạo mới thật
  const fresh = k => snapshots.get(k) !== undefined || list(k).length <= 3;
  const push = (u, event, payload) => { if (actor && u.id === actor.id) return; if (!roleAllowed(event, u, get)) return; out.push({ userId: u.id, payload: { ...payload, event }, push: optedIn(event, u.id) }); };

  if (snapshots.has('leads')) {
    const old = prevMap('leads');
    for (const l of list('leads')) {
      const was = old.get(String(l.id));
      const name = String(l.name || 'Lead mới').slice(0, 80);
      if (!was && fresh('leads')) {
        for (const u of users) {
          const s = scopeOf(u); if (!s.visibleIds('leads').has(String(l.id))) continue;
          const mine = isUser(u, l.sales);
          if (mine) push(u, 'lead_assigned', { title: '🎯 Lead mới giao cho anh/chị', body: `${name}${l.service ? ' · ' + l.service : ''}${l.source ? ' · nguồn ' + l.source : ''}`, url: '/#leads', tag: 'lead-' + l.id, ref: { type: 'lead', id: l.id } });
          else if (['team', 'all'].includes(s.level('leads'))) push(u, 'lead_new', { title: '🔔 Lead mới từ Marketing', body: `${name}${l.source ? ' · ' + l.source : ''}${l.sales && l.sales !== 'Marketing' ? ' · giao ' + l.sales : ' · chờ phân công'}`, url: '/#leads', tag: 'lead-' + l.id, ref: { type: 'lead', id: l.id } });
        }
      } else if (was && l.sales && norm(l.sales) !== norm(was.sales)) {
        for (const u of users) if (isUser(u, l.sales)) push(u, 'lead_assigned', { title: '🎯 Lead được giao cho anh/chị', body: name, url: '/#leads', tag: 'lead-' + l.id, ref: { type: 'lead', id: l.id } });
      }
    }
  }
  const taskEvents = (key, ownersOf, text, url) => {
    if (!snapshots.has(key) || !fresh(key)) return;
    const old = prevMap(key);
    for (const t of list(key)) {
      if (t.done || ['Done', 'Canceled', 'Hoàn thành', 'Huỷ'].includes(t.status)) continue;
      if (t.source === 'workplace') continue; // V5.2: việc "Duyệt đơn" – server/workplace.js tự gửi thông báo (sự kiện workplace)
      const was = old.get(String(t.id));
      const now = ownersOf(t), before = was ? ownersOf(was) : [];
      for (const u of users) {
        const hit = now.some(o => isUser(u, o)) && !before.some(o => isUser(u, o));
        const pool = key === 'tasks' && !was && t.ownerRole && !(t.owners || []).length && t.ownerRole === u.role;
        if (hit || pool) push(u, 'task_assigned', { title: '☑ Việc mới cho anh/chị', body: text(t), url, tag: key + '-' + t.id, ref: { type: key === 'tasks' ? 'task' : key === 'mktTasks' ? 'mktTask' : 'pmTask', id: t.id } });
      }
    }
  };
  taskEvents('tasks', t => [...(t.owners || []), t.sales, t.assignee].filter(Boolean), t => String(t.text || t.title || 'Việc cần làm').slice(0, 120) + (t.due ? ' · hạn ' + String(t.due).slice(0, 10).split('-').reverse().join('/') : ''), '/#tasks');
  // V5.1: chỉ báo khi được GIAO việc (Task / User Story); chuyển Hoàn thành không phát thông báo (taskEvents bỏ qua bản ghi Done)
  taskEvents('pmTasks', t => [t.assignee].filter(Boolean), t => (t.tag === 'User Story' ? 'User Story: ' : 'Task dự án: ') + String(t.task || '').slice(0, 100) + (t.deadline ? ' · hạn ' + String(t.deadline).slice(0, 10).split('-').reverse().join('/') : ''), '/#projects');
  // V4.1 · Phòng Marketing
  taskEvents('mktTasks', t => [t.owner].filter(Boolean), t => 'Việc Marketing: ' + String(t.title || '').slice(0, 100) + (t.brand ? ' · ' + t.brand : '') + (t.due ? ' · hạn ' + String(t.due).slice(0, 10).split('-').reverse().join('/') : ''), '/#marketing');
  if (snapshots.has('mktPlans') && fresh('mktPlans')) {
    const old = prevMap('mktPlans'), team = get('mktTeam') || {};
    for (const p of list('mktPlans')) {
      const was = old.get(String(p.id)), from = was?.status || '', to = p.status || 'Nháp';
      if (to === from) continue;
      const name = String(p.name || 'Kế hoạch').slice(0, 90);
      if (to === 'Chờ duyệt') for (const u of users) { if (u.role === 'admin' || (u.role === 'mkt_lead' && team.leadCanApprove === true)) push(u, 'approval', { title: '📄 Kế hoạch Marketing chờ duyệt', body: `${name}${p.brand ? ' · ' + p.brand : ''} · ${p.owner || ''}`, url: '/#marketing', tag: 'mktplan-' + p.id, ref: { type: 'mktPlan', id: p.id } }); }
      if (['Đã duyệt', 'Cần sửa', 'Từ chối'].includes(to)) for (const u of users) if (isUser(u, p.ownerId) || isUser(u, p.owner)) push(u, 'approval', { title: to === 'Đã duyệt' ? '✓ Kế hoạch đã được duyệt' : to === 'Cần sửa' ? '↺ Kế hoạch cần chỉnh sửa' : '✕ Kế hoạch bị từ chối', body: name + (p.reviewNote ? ' · ' + String(p.reviewNote).slice(0, 80) : ''), url: '/#marketing', tag: 'mktplan-' + p.id, ref: { type: 'mktPlan', id: p.id } });
    }
  }
  if (snapshots.has('deals')) {
    const old = prevMap('deals');
    for (const d of list('deals')) {
      const was = old.get(String(d.id));
      if (d.status === 'Chốt' && was && was.status !== 'Chốt') for (const u of users) if (scopeOf(u).visibleIds('deals').has(String(d.id))) push(u, 'deal_won', { title: '🏆 Cơ hội đã chốt', body: `${String(d.name || '').slice(0, 90)} · ${d.sales || ''}`, url: '/#deals', tag: 'deal-' + d.id, ref: { type: 'deal', id: d.id } });
    }
  }
  if (snapshots.has('receipts')) {
    const old = prevMap('receipts');
    for (const r of list('receipts')) {
      const was = old.get(String(r.id));
      if (r.status === 'Chờ xác nhận' && (!was || was.status !== 'Chờ xác nhận')) for (const u of users) if (['accountant', 'admin'].includes(u.role)) push(u, 'receipt', { title: '▧ Phiếu thu chờ xác nhận', body: `${r.code || ''} · kiểm tra tiền về`, url: '/#receipts', tag: 'receipt-' + r.id, ref: { type: 'receipt', id: r.id } });
    }
  }
  return out;
}
// ---- Hộp thông báo trong CRM (chuông trên thanh trên cùng + trang Thông báo) ----
function storeInbox(userId, p) {
  const ref = p.ref ? JSON.stringify(p.ref) : null;
  // cùng một sự kiện cho cùng một bản ghi còn chưa đọc → cập nhật thay vì tạo trùng
  const dup = p.tag ? db.prepare('SELECT id FROM notifications WHERE user_id=? AND tag=? AND event=? AND read_at IS NULL').get(userId, p.tag, p.event) : null;
  if (dup) db.prepare("UPDATE notifications SET title=?, body=?, url=?, ref=?, created_at=datetime('now') WHERE id=?").run(p.title, p.body || '', p.url || '', ref, dup.id);
  else db.prepare('INSERT INTO notifications(user_id,event,title,body,url,tag,ref) VALUES(?,?,?,?,?,?,?)').run(userId, p.event, String(p.title || '').slice(0, 200), String(p.body || '').slice(0, 500), p.url || '', p.tag || null, ref);
}
const rowOut = r => ({ id: r.id, event: r.event, title: r.title, body: r.body, url: r.url, ref: r.ref ? JSON.parse(r.ref) : null, createdAt: r.created_at, read: !!r.read_at });
export function inboxList(userId, { unread = false, before = 0, limit = 50, event = '' } = {}) {
  const w = ['user_id=?'], a = [userId];
  if (unread) w.push('read_at IS NULL');
  if (before) { w.push('id<?'); a.push(Number(before)); }
  if (event && EVENTS[event]) { w.push('event=?'); a.push(event); }
  const items = db.prepare(`SELECT * FROM notifications WHERE ${w.join(' AND ')} ORDER BY id DESC LIMIT ?`).all(...a, Math.min(Number(limit) || 50, 200)).map(rowOut);
  return { ok: true, items, unread: inboxUnread(userId) };
}
export function inboxUnread(userId) { return db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read_at IS NULL').get(userId).n; }
export function inboxRead(userId, { ids, all } = {}) {
  if (all) db.prepare("UPDATE notifications SET read_at=datetime('now') WHERE user_id=? AND read_at IS NULL").run(userId);
  else for (const id of (Array.isArray(ids) ? ids : []).slice(0, 500)) db.prepare("UPDATE notifications SET read_at=datetime('now') WHERE user_id=? AND id=? AND read_at IS NULL").run(userId, Number(id));
  return { ok: true, unread: inboxUnread(userId) };
}
export function inboxClearRead(userId) { const n = db.prepare('DELETE FROM notifications WHERE user_id=? AND read_at IS NOT NULL').run(userId).changes; return { ok: true, removed: n }; }
export function inboxCleanup(days = 90) { db.prepare(`DELETE FROM notifications WHERE created_at < datetime('now', '-${Number(days) || 90} days')`).run(); }

export function dispatch(list) {
  if (!list?.length) return;
  for (const n of list) { try { storeInbox(n.userId, n.payload); } catch (e) { console.error('[inbox]', e.message); } }
  const pushes = list.filter(n => n.push !== false);
  if (!pushes.length) return;
  setImmediate(async () => { for (const n of pushes) { try { await sendTo(n.userId, n.payload); } catch (e) { console.error('[push]', e.message); } } });
}
export function notifyUsers(userIds, event, payload, get) {
  const out = [];
  for (const id of userIds) {
    const u = db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(id); if (!u) continue;
    if (!roleAllowed(event, u, get)) continue;
    out.push({ userId: u.id, payload: { ...payload, event }, push: optedIn(event, u.id) });
  }
  dispatch(out);
}
// V4.9: Trò chuyện – chỉ đẩy ra thiết bị (không ghi vào hộp Thông báo để tránh tràn), theo tuỳ chọn cá nhân
export function pushOnly(userId, event, payload) {
  if (!optedIn(event, userId)) return;
  setImmediate(async () => { try { await sendTo(userId, { ...payload, event }); } catch (e) { console.error('[push]', e.message); } });
}
export function auditPush(by, what) { audit(by, 'push', what); }
