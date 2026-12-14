// Goku CRM V4.7 · mkt-v47 – Kế hoạch Marketing tổng thể: tổng hợp ngân sách theo tháng/quý/năm và duyệt từng hạng mục.
// h = { wrap, requireAuth, requireRole, aiGate } – các tiện ích dùng chung của index.js
// Dữ liệu nằm ở khoá kv `mktMasterPlan` (mảng hạng mục có id) + `mktMasterCfg`; quyền ghi kiểm tra trong server/mkt.js (checkMktWrite).
import { db, audit } from './db.js';
import { getKey, applyOps, peek, currentRev } from './state.js';
import { planCalc, canApproveMaster, canApprovePlan } from './mkt.js';
import { makeScope } from './scope.js';
import { salesCalc } from './commission.js';
import { notifyUsers } from './push.js';

const MKT_ROLES = ['admin', 'bod', 'mkt_lead', 'mkt_staff'];
const norm = v => String(v ?? '').trim().toLowerCase();
const fail = (msg, status = 403) => Object.assign(new Error(msg), { status });

export function masterSummary(user, year) {
  if (!MKT_ROLES.includes(user?.role)) throw fail('Chỉ Phòng Marketing và Admin xem kế hoạch tổng thể.');
  year = /^\d{4}$/.test(String(year || '')) ? String(year) : String(new Date().getFullYear());
  const revenue = salesCalc().yearPlan(getKey('salesPlan') || {}, year).kpi;
  return { ok: true, ...planCalc().summary(getKey('mktMasterPlan') || [], getKey('mktMasterCfg') || {}, year, revenue) };
}

/** Thao tác hàng loạt trên hạng mục (gửi duyệt / duyệt / trả lại / từ chối / rút lại / mở lại / bắt đầu / hoàn thành). */
export function masterAction(user, body = {}) {
  const C = planCalc();
  const action = String(body.action || '');
  if (!C.ACTIONS[action]) throw fail('Thao tác không hợp lệ.', 400);
  const ids = [...new Set((Array.isArray(body.ids) ? body.ids : [body.id]).filter(x => x !== undefined && x !== null).map(String))].slice(0, 300);
  if (!ids.length) throw fail('Chưa chọn hạng mục.', 400);
  const items = new Map((getKey('mktMasterPlan') || []).map(x => [String(x.id), x]));
  const now = new Date().toISOString();
  const upserts = ids.map(id => {
    const it = items.get(id); if (!it) throw fail('Không tìm thấy hạng mục ' + id, 404);
    const next = C.transition(it, action, body.note);
    next.updatedAt = now; next.updatedBy = user.name;
    return next;
  });
  const res = applyOps([{ key: 'mktMasterPlan', type: 'items', upserts }], user); // checkMktWrite kiểm tra quyền từng mục
  try { notify(user, action, upserts, body.note); } catch (e) { console.error('[mkt-v47 notify]', e.message); }
  return { ok: true, rev: res.rev, count: upserts.length };
}

function notify(actor, action, list, note) {
  const users = db.prepare('SELECT id, name, username, role FROM users WHERE active=1').all().filter(u => u.id !== actor.id);
  const names = list.slice(0, 3).map(x => String(x.channel || x.action || '').slice(0, 40)).join(', ') + (list.length > 3 ? ` +${list.length - 3}` : '');
  const ref = { type: 'mktMaster', id: list[0]?.id };
  if (action === 'submit') {
    const ids = users.filter(u => canApproveMaster(u)).map(u => u.id);
    notifyUsers(ids, 'approval', { title: `📅 ${list.length} hạng mục kế hoạch MKT chờ duyệt`, body: `${actor.name}: ${names}`, url: '/#marketing', tag: 'mkt-master-submit', ref }, getKey);
    return;
  }
  if (!['approve', 'return', 'reject', 'reopen'].includes(action)) return;
  const title = { approve: '✓ Hạng mục kế hoạch đã được duyệt', return: '↺ Hạng mục kế hoạch cần sửa', reject: '✕ Hạng mục kế hoạch bị từ chối', reopen: '↺ Hạng mục đã duyệt được mở lại để điều chỉnh' }[action];
  const owners = new Set(list.map(x => norm(x.owner)).filter(Boolean));
  const ids = users.filter(u => owners.has(norm(u.name)) || owners.has(norm(u.username))).map(u => u.id);
  notifyUsers(ids, 'approval', { title, body: names + (note ? ' · ' + String(note).slice(0, 120) : ''), url: '/#marketing', tag: 'mkt-master-' + action, ref }, getKey);
}

// ---------------------------------------------------------------- V5.7 · đổi trạng thái kế hoạch (chip trạng thái)
// Xuôi hoặc NGƯỢC (Chờ duyệt ⇄ Đã duyệt ⇄ Đang chạy ⇄ Hoàn thành, kèm Nháp / Cần sửa / Từ chối). Quyền kiểm tra bằng chính
// checkMktWrite qua applyOps (như mọi lượt lưu). Thông báo hạng mục kế hoạch tổng thể: cùng (hạng mục, trạng thái đích) không gửi
// lại trong 15 phút (bấm nhầm rồi lùi – tiến lại không làm phiền), bước lùi / hoàn tác không gửi thông báo mới,
// trừ "huỷ duyệt" thật (không phải hoàn tác) → báo người phụ trách.
const SENT = new Map(); // `${key}:${id}:${to}` → ms
const DEDUPE_MS = 15 * 60 * 1000;
export function planStatus(user, body = {}) {
  const C = planCalc();
  const master = body.kind === 'master', key = master ? 'mktMasterPlan' : 'mktPlans';
  const id = String(body.id ?? ''), to = String(body.to || ''), note = String(body.note || '').trim().slice(0, 300);
  if (!id || !C.STATUS.includes(to)) throw fail('Trạng thái không hợp lệ.', 400);
  const cur = (peek(key) || []).find(x => String(x?.id) === id);
  const admin = user?.role === 'admin';
  const scope = admin ? null : makeScope(user, peek);
  if (!cur) throw fail('Không tìm thấy kế hoạch.', 404);
  if (!master && !admin && !scope.visibleIds('mktPlans').has(id)) throw fail('Không tìm thấy kế hoạch.', 404);
  if (!master && !admin && scope.isReadOnly && scope.isReadOnly('mktPlans')) throw fail('Tài khoản chỉ được XEM Kế hoạch Marketing, không đổi được trạng thái.');
  if (master && !(admin || MKT_ROLES.includes(user?.role))) throw fail('Chỉ Phòng Marketing được đổi trạng thái kế hoạch tổng thể.');
  const from = cur.status || 'Nháp';
  if (body.from && String(body.from) !== from) throw fail(`Kế hoạch vừa được đổi sang "${from}" – tải lại để xem trạng thái mới.`, 409);
  if (from === to) return { ok: true, unchanged: true, item: cur, rev: currentRev() };
  const rule = C.moveRule(from, to);
  if (rule.error) throw fail(rule.error, 400);
  const next = structuredClone(cur);
  next.status = to; next.updatedAt = new Date().toISOString(); next.updatedBy = user.name;
  next.statusNote = note; if (body.undo === true) next.statusUndo = true;
  if (rule.kind === 'review' || rule.kind === 'unapprove' || rule.kind === 'reconsider') next.reviewNote = note;
  if (master && rule.kind === 'submit') C.transition({ ...cur, status: from }, 'submit'); // cần Kênh + nội dung
  // applyOps: kiểm tra quyền như mọi lượt lưu (scopeOp + checkMktWrite – ghi statusLog, dấu duyệt…)
  let res;
  try { res = applyOps([{ key, type: 'items', upserts: [next] }], user); }
  catch (e) { throw fail(e.message, e.status || 400); }
  const saved = (peek(key) || []).find(x => String(x?.id) === id) || next;
  audit(user.username, key, 'status', id, `${from} → ${to}${body.undo ? ' (hoàn tác)' : ''}`);
  // Kế hoạch chi tiết: thông báo chờ duyệt / kết quả duyệt do lõi (push.js) gửi như trước (hộp thông báo gộp theo kế hoạch).
  // Kế hoạch tổng thể: lõi không báo → modul tự báo, chống trùng 15 phút.
  if (master) try { statusNotify(user, master, saved, from, to, rule, body.undo === true, note); } catch (e) { console.error('[mkt-v57 notify]', e.message); }
  return { ok: true, rev: res.rev, item: saved, rule: { kind: rule.kind, back: !!rule.back } };
}
function statusNotify(actor, master, p, from, to, rule, undo, note) {
  const key = master ? 'mktMasterPlan' : 'mktPlans';
  const forward = !rule.back && !undo;
  const unapprove = rule.kind === 'unapprove' && !undo;
  if (!forward && !unapprove) return;
  const users = db.prepare('SELECT id, name, username, role FROM users WHERE active=1').all().filter(u => u.id !== actor.id);
  const name = String(master ? (p.channel || '') + ': ' + String(p.action || '').split('\n')[0] : p.name || 'Kế hoạch').slice(0, 90);
  const tag = master ? 'mkt-master-' + p.id : 'mktplan-' + p.id, ref = { type: master ? 'mktMaster' : 'mktPlan', id: p.id }, url = '/#marketing';
  const owners = users.filter(u => [norm(p.owner), String(p.ownerId ?? '')].some(v => v && (v === norm(u.name) || v === norm(u.username) || v === String(u.id))));
  let ids = [], payload = null;
  if (to === 'Chờ duyệt' && forward) {
    ids = users.filter(u => master ? canApproveMaster(u) : canApprovePlan(u, getKey)).map(u => u.id);
    payload = { title: master ? '📅 Hạng mục kế hoạch MKT chờ duyệt' : '📄 Kế hoạch Marketing chờ duyệt', body: `${name} · ${p.owner || actor.name}` };
  } else if (['Đã duyệt', 'Cần sửa', 'Từ chối'].includes(to) && from === 'Chờ duyệt' && forward) {
    ids = owners.map(u => u.id);
    payload = { title: to === 'Đã duyệt' ? '✓ Kế hoạch đã được duyệt' : to === 'Cần sửa' ? '↺ Kế hoạch cần chỉnh sửa' : '✕ Kế hoạch bị từ chối', body: name + (note ? ' · ' + note.slice(0, 80) : '') };
  } else if (unapprove) {
    ids = owners.map(u => u.id);
    payload = { title: '↺ Kế hoạch được chuyển lại "' + to + '" (huỷ duyệt)', body: name + (note ? ' · ' + note.slice(0, 80) : '') };
  }
  if (!payload || !ids.length) return;
  const k = `${key}:${p.id}:${to}:${unapprove ? "un" : "fw"}`, now = Date.now();
  if (SENT.has(k) && now - SENT.get(k) < DEDUPE_MS) return; // đã báo gần đây (lùi rồi tiến lại)
  SENT.set(k, now);
  if (SENT.size > 5000) for (const [kk, t] of SENT) if (now - t > DEDUPE_MS) SENT.delete(kk);
  notifyUsers(ids, 'approval', { ...payload, url, tag, ref }, getKey);
}

export function mount(app, h) {
  app.post('/api/mkt/plan-status', h.requireAuth, h.wrap(req => planStatus(req.user, req.body || {})));
  app.get('/api/mkt-plan/summary', h.requireAuth, h.wrap(req => masterSummary(req.user, req.query.year)));
  app.post('/api/mkt-plan/action', h.requireAuth, h.wrap(req => masterAction(req.user, req.body || {})));
}
