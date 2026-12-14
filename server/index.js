// Goku CRM V3.6 – máy chủ ứng dụng
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { config, ROOT } from './config.js';
import { db, DB_FILE, audit } from './db.js';
import {
  ROLES, publicUser, createSession, destroySession, requireAuth, requireRole, sessionUser,
  verifyPassword, hashPassword, validPassword, loginThrottled, loginFailed, loginOk, cleanupSessions, createUser, SCOPE_OVERRIDES,
  listSessions, revokeSession, revokeAllSessions
} from './auth.js';
import { publicKey as pushKey, subscribe as pushSubscribe, unsubscribe as pushUnsubscribe, removeUserSubs, sendTest as pushTest, EVENTS as PUSH_EVENTS, getPrefs, setPrefs, deviceCount, notifyUsers, inboxList, inboxUnread, inboxRead, inboxClearRead, inboxCleanup } from './push.js';
import { getAll, changesSince, applyOps, currentRev, isEmpty, getKey, renameOwner, resetSampleData, cleanOrphans, serverUpdate } from './state.js';
import { readAll, changesFor, peek, idsHash } from './state.js'; // V4.7: đọc từ bộ đệm + đồng bộ chênh lệch
import zlib from 'node:zlib';
import { filterForUser, scopeSummary, ALL_MODULES, MODULE_LABELS, LEVELS, LEVEL_LABELS, DEFAULT_SCOPES, DEPT } from './scope.js';
import { aiStatus, aiQuote, aiAsk, aiBrief, aiRefine, aiCheck, saveFeedback, listMemory, reviewMemory, aiChat, assistantProfile } from './ai.js';
import { larkEnabled, larkState, syncCalendar, listMail, sendMail, createCalendarEvent, startLarkScheduler } from './lark.js';
import { getSettings, saveSettings, secretHealth } from './settings.js';
import { stripData, stripRecord, hasGuards } from './field-guard.js'; // V5.1
import { meta as pmMeta, LEVEL_BASELINE } from './pm.js';
import { createRequest, listRequests, decideRequest } from './requests.js';
import { saveUpload, fileRow, canOpenFile, openFile, viewedMap, mktCommission, canApprovePlan, MAX_FILE } from './mkt.js';
import { makeScope } from './scope.js';
import * as H from './hunter.js';
import { salesCommission, salesKpi, filterSalesPlan, salesCalc } from './commission.js';
import { startReminderScheduler, runReminders } from './reminders.js';
import { mount as mountEmail } from './email-mkt.js';
import { cleanDemoNames, cleanDemoNamesOnce } from './demo-clean.js';
import { mount as mountPm47 } from './pm-v47.js';
import { mount as mountMkt47 } from './mkt-v47.js';
import { mount as mountChat, canOpenChatFile, syncAuto as chatSync } from './chat.js'; // V4.9: Trò chuyện nội bộ
import { mount as mountProfile } from './profile.js';
import { mount as mountPm51 } from './pm-v51.js'; // V5.1
import { mount as mountContracts51 } from './contracts-v51.js'; // V5.1
import { mount as mountAdmin51, bodUserPatch } from './admin-v51.js'; // V5.1 // V4.9: Hồ sơ cá nhân & ảnh đại diện
import { mount as mountWorkplace } from './workplace.js'; // V5.2: Nơi làm việc – chấm công GPS, đơn từ, lịch nghỉ, hồ sơ nhân sự
import { mount as mountAssistant53 } from './assistant-v53.js'; // V5.3: Trợ lý AI (robot) – hỏi đáp dữ liệu của chính người hỏi
import { mount as mountBrand53 } from './brand-v53.js'; // V5.3: thương hiệu menu trái (logo, tên, mô tả) do Admin tuỳ biến
import { mount as mountCalendar54 } from './calendar-v54.js';
import { mount as mountFinance56 } from './finance-v56.js'; // V5.6: Tài chính & Tài sản nội bộ (chỉ BOD + Kế toán)
import { createRuntime as createModulesRuntime, mount as mountModules } from './modules.js'; // V5.4: sổ đăng ký modul theo menu // V5.4: Lịch công ty – đặt phòng họp, nhắc họp
import { zaloEnabled, zaloStatus, verifySignature, handleWebhook, mount as mountZalo } from './zalo.js';

const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
// V4.8 · Mã bản dựng = phiên bản + băm nội dung toàn bộ giao diện. Chỉ cần sửa 1 file JS/CSS là mã đổi →
// mọi URL tài nguyên (?v=BUILD) đổi theo, trình duyệt & service worker bắt buộc tải bản mới (không cần nhớ tăng số phiên bản).
import crypto from 'node:crypto';
// V5.4 · Modul theo menu: mã bản dựng + danh sách JS/CSS lấy từ modules/registry.json, tự đọc lại khi cài / cập nhật 1 modul
// (modul chỉ giao diện → không cần khởi động lại). Mỗi tệp gắn ?v=<phiên bản modul>-<băm> → chỉ tải lại phần đã đổi.
const MODS = createModulesRuntime(ROOT, VERSION);
const currentBuild = () => MODS.build();
const BUILD = currentBuild(); // mã lúc khởi động (chỉ để ghi log)
const app = express();
if (config.trustProxy) app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Webhook Zalo cần body gốc để kiểm chữ ký → đăng ký trước express.json
app.post('/api/zalo/webhook', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
  const raw = req.body?.toString('utf8') || '';
  let body; try { body = JSON.parse(raw || '{}'); } catch { return res.status(400).json({ ok: false }); }
  if (!verifySignature(raw, req.headers, body)) { audit('zalo', 'webhook', 'reject', '', 'Sai chữ ký'); return res.status(401).json({ ok: false, error: 'invalid signature' }); }
  res.json({ ok: true }); // trả lời ngay để Zalo không gửi lại
  try { await handleWebhook(body); } catch (e) { console.error('[zalo webhook]', e.message); }
});

app.use(express.json({ limit: '12mb' }));
// V3.3: Chặn yêu cầu ghi dữ liệu từ một website khác dùng cookie phiên CRM.
app.use('/api', (req, res, next) => {
  if (['GET','HEAD','OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next(); // cho phép tác vụ CLI nội bộ không dùng trình duyệt
  try {
    const o = new URL(origin);
    if (o.origin === new URL(config.publicUrl).origin) return next();
    // Cùng tên miền mà trình duyệt đang mở (vd truy cập bằng tên miền phụ / IP nội bộ) vẫn là cùng nguồn
    const host = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    if (host && o.host === host) return next();
    if (config.allowedOrigins.includes(o.origin)) return next();
  } catch {}
  return res.status(403).json({ ok:false, error:'Nguồn yêu cầu không hợp lệ.' });
});


const wrap = fn => async (req, res) => {
  try { const r = await fn(req, res); if (r !== undefined && !res.headersSent) res.json(r); }
  catch (e) { console.error(`[${req.method} ${req.path}]`, e.message); if (!res.headersSent) res.status(e.status || 400).json({ ok: false, error: e.message }); }
};
const userCount = () => db.prepare('SELECT COUNT(*) n FROM users').get().n;
// V5.0: máy chủ mới tinh (chưa có tài khoản) mà trên VPS còn bản cài cũ có dữ liệu → nhắc chạy "npm run migrate"
let legacyFound = false;
if (userCount() === 0 && process.env.NODE_ENV !== 'test' && !process.env.SKIP_LEGACY_SCAN) {
  import('../scripts/migrate-from.js').then(m => { const c = m.candidates(); legacyFound = c.length > 0; if (legacyFound) console.warn(`\n⚠ Bản mới chưa có dữ liệu, nhưng tìm thấy bản cài cũ có dữ liệu tại: ${c[0].dir} (V${c[0].version}, ${c[0].users} tài khoản).\n  Chuyển toàn bộ dữ liệu + cấu hình AI / Zalo OA sang bản này: npm run migrate\n`); }).catch(() => {});
}
const deptFor = role => role.startsWith('mkt_') ? 'marketing' : role.startsWith('account_') ? 'account' : role.startsWith('production') ? 'production' : ['sales','sales_lead','sales_director'].includes(role) ? 'sales' : null;
function canUseAI(user) {
  if (user.role === 'admin' || user.role === 'bod' || user.role === 'project_admin') return true; // V5.1: Ban giám đốc dùng được AI Báo giá (không cấu hình) · V5.22: + Admin hồ sơ (làm hợp đồng)
  const dept = deptFor(user.role);
  if (!dept) return false;
  const admin = getKey('v24');
  const setting = admin?.permissions?.[dept]?.aiQuotes;
  return setting === undefined ? ['sales','marketing'].includes(dept) : setting === true;
}
const aiGate = (req,res,next) => requireAuth(req,res,() => canUseAI(req.user) ? next() : res.status(403).json({ok:false,error:'Phòng ban chưa được cấp quyền AI Báo giá.'}));
// V5.1: sau khi lọc theo phạm vi / vai trò, ẩn thêm các TRƯỜNG bị chặn với người này (server/field-guard.js)
function visibleData(raw, user) { return stripData(visibleData0(raw, user), user); }
function visibleData0(raw, user) {
  // V4.6: lịch sử chi hoa hồng chỉ Kế toán (Quản trị không xem hoa hồng từng người)
  if (user.role === 'admin') return raw; // V5.20: Admin làm được việc của Kế toán nên thấy cả lịch sử chi hoa hồng
  // V4.7: `raw` là dữ liệu dùng chung trong bộ đệm (chỉ đọc) → không structuredClone cả state nữa;
  // mọi bước dưới đây chỉ thay giá trị cấp 1 của bản sao nông `data`, không sửa đối tượng gốc.
  const data = { ...raw };
  if (data.salesPlan) data.salesPlan = filterSalesPlan(data.salesPlan, user);
  // V3.7: lọc bản ghi theo phạm vi dữ liệu (của mình / cả phòng / toàn bộ)
  filterForUser(data, user, peek);
  // Kho huấn luyện AI chỉ Quản trị hệ thống xem; nhân viên chỉ hưởng câu trả lời đã duyệt
  delete data.v34QuoteKnowledge;
  if (data.v25AI && typeof data.v25AI === 'object') data.v25AI = { ...data.v25AI, knowledge: (data.v25AI.knowledge || []).filter(k => k.status === 'approved').map(({ question, answer, category, status, id }) => ({ id, question, answer, category, status })) };
  if (user.role === 'accountant' || user.role === 'bod') return data; // V5.1: BOD xem đủ phiếu thu & lịch sử chi hoa hồng
  if (user.role === 'project_admin') { delete data.commissionPayouts; return data; }
  // Admin hồ sơ lập phiếu thu nên cần thấy số chứng từ; nhân viên khác không thấy số tài khoản / chứng từ ngân hàng.
  if (Array.isArray(data.receipts)) data.receipts = data.receipts.map(hideReceipt);
  delete data.commissionPayouts; // Chỉ Kế toán/BOD xem lịch sử chi hoa hồng.
  return data;
}
const hideReceipt = r => { if (!r || typeof r !== 'object') return r; const { ref, bankAccount, confirmedBy, ...rest } = r; return rest; };
// V4.7 · Lọc chênh lệch (chỉ khoá lưu theo bản ghi) theo ĐÚNG quy tắc của visibleData ở trên:
// bản ghi ngoài phạm vi (kể cả vừa bị chuyển cho người khác) → gửi vào deletes để biến mất ở trình duyệt.
// `h` = mã thứ tự id mà người này được thấy – trình duyệt so để tự xin lại bản đầy đủ khi lệch.
function visibleDelta(deltas, user) {
  const out = {};
  const role = user.role;
  let s = null; const sc = () => s || (s = makeScope(user, peek));
  for (const [k, d] of Object.entries(deltas)) {
    if (k === 'v34QuoteKnowledge') continue;
    if (k === 'commissionPayouts' && role !== 'accountant' && role !== 'bod' && role !== 'admin') continue;
    let upserts = d.upserts, deletes = d.deletes, all = d.all;
    if (role !== 'admin' && sc().isScoped(k) && sc().level(k) !== 'all') {
      const vis = sc().visibleIds(k);
      deletes = deletes.concat(upserts.filter(r => !vis.has(String(r.id))).map(r => String(r.id)));
      upserts = upserts.filter(r => vis.has(String(r.id)));
      all = all.filter(r => vis.has(String(r.id)));
    }
    if (k === 'receipts' && !['admin', 'accountant', 'project_admin', 'bod'].includes(role)) upserts = upserts.map(hideReceipt);
    if (hasGuards(k)) upserts = upserts.map(r => stripRecord(k, r, user));
    out[k] = { __delta: true, upserts, deletes, h: idsHash(all.map(r => String(r.id))) };
  }
  return out;
}
// V4.7: gửi JSON lớn (đăng nhập tải state) có nén gzip khi trình duyệt hỗ trợ; không tính ETag cho khối nhiều MB
function sendJson(req, res, obj) {
  const body = Buffer.from(JSON.stringify(obj));
  const end = (buf, gz) => {
    res.status(200).set({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': String(buf.length), Vary: 'Accept-Encoding' });
    if (gz) res.set('Content-Encoding', 'gzip');
    res.end(buf);
  };
  if (body.length < 32768 || !/\bgzip\b/.test(req.get('accept-encoding') || '')) return end(body, false);
  zlib.gzip(body, { level: 4 }, (err, buf) => err ? end(body, false) : end(buf, true));
}

// ---------- Hệ thống ----------
app.get('/api/health', (req, res) => res.set('Cache-Control', 'no-store').json({ ok: true, app: 'goku-crm', version: VERSION, build: currentBuild(), mode: 'server', needsSetup: userCount() === 0, webSetupEnabled: !!process.env.WEB_SETUP_TOKEN, ...(legacyFound && userCount() === 0 ? { legacyFound: true } : {}) }));
// V5.0: Admin kiểm tra cấu hình sau khi nâng cấp (khoá bí mật có giải mã được không)
app.get('/api/admin/config-health', requireRole('admin'), (req, res) => res.json({ ok: true, version: VERSION, secrets: secretHealth(), ai: aiStatus(), zalo: zaloStatus(), lark: larkEnabled() }));

app.post('/api/setup', wrap(req => {
  if (!process.env.WEB_SETUP_TOKEN || req.get('x-setup-token') !== process.env.WEB_SETUP_TOKEN) throw Object.assign(new Error('Tạo Admin lần đầu bằng npm run create-admin trên máy chủ.'), {status:403});
  if (userCount() > 0) throw Object.assign(new Error('Hệ thống đã có tài khoản quản trị.'), { status: 403 });
  const u = createUser({ ...req.body, role: 'admin', mustChange: false }, 'setup');
  return { ok: true, user: publicUser(u) };
}));

// ---------- Đăng nhập ----------
const DUMMY_HASH = hashPassword('goku-dummy-' + Math.random());
app.post('/api/auth/login', wrap((req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const key = req.ip + '|' + username;
  if (loginThrottled(key)) throw Object.assign(new Error('Sai mật khẩu quá nhiều lần. Thử lại sau 15 phút.'), { status: 429 });
  const u = db.prepare('SELECT * FROM users WHERE username=?').get(username);
  // V4.6.2: tên đăng nhập không tồn tại vẫn băm thử → thời gian phản hồi như nhau, không dò được tài khoản
  if (!u) verifyPassword(req.body?.password || '', DUMMY_HASH);
  if (!u || !verifyPassword(req.body?.password || '', u.password_hash)) { loginFailed(key); throw Object.assign(new Error('Tên đăng nhập hoặc mật khẩu không đúng.'), { status: 401 }); }
  if (!u.active) throw Object.assign(new Error('Tài khoản đang tạm khoá. Liên hệ Admin.'), { status: 403 });
  loginOk(key);
  createSession(res, req, u);
  audit(u.username, 'auth', 'login', u.id, req.ip);
  return { ok: true, user: publicUser(u) };
}));
// V3.9: đăng xuất an toàn – huỷ phiên trên máy chủ và gỡ thông báo đẩy của thiết bị này
app.post('/api/auth/logout', (req, res) => {
  const u = sessionUser(req);
  if (u && req.body?.endpoint) pushUnsubscribe(u, req.body.endpoint);
  if (u && req.body?.everywhere) { revokeAllSessions(u.id); removeUserSubs(u.id); audit(u.username, 'auth', 'logout-all', u.id); }
  destroySession(req, res); res.setHeader('Clear-Site-Data', '"cache", "storage"'); res.json({ ok: true });
});
app.get('/api/auth/sessions', requireAuth, (req, res) => res.json({ ok: true, sessions: listSessions(req.user.id, req.user.session_id), devices: deviceCount(req.user.id) }));
app.delete('/api/auth/sessions/:id', requireAuth, wrap(req => { revokeSession(req.user.id, req.params.id); audit(req.user.username, 'auth', 'revoke-session', req.params.id); return { ok: true }; }));
app.post('/api/auth/sessions/revoke-others', requireAuth, wrap(req => { const n = revokeAllSessions(req.user.id, req.user.session_id); audit(req.user.username, 'auth', 'revoke-others', n); return { ok: true, revoked: n }; }));
// Admin thu hồi toàn bộ phiên + thông báo của một nhân viên (nghỉ việc, mất máy)
app.get('/api/users/:id/sessions', requireRole('admin'), (req, res) => res.json({ ok: true, sessions: listSessions(Number(req.params.id)), devices: deviceCount(Number(req.params.id)) }));
app.post('/api/users/:id/revoke', requireRole('admin'), wrap(req => {
  const id = Number(req.params.id);
  if (id === req.user.id) throw new Error('Dùng "Đăng xuất mọi thiết bị" cho tài khoản của chính mình.');
  const n = revokeAllSessions(id); removeUserSubs(id);
  audit(req.user.username, 'users', 'revoke', id, `${n} phiên`);
  return { ok: true, revoked: n };
}));
// Tuỳ chọn cá nhân (bản nháp báo giá, bộ lọc…) lưu trên máy chủ thay vì bộ nhớ trình duyệt
app.get('/api/prefs', requireAuth, (req, res) => res.json({ ok: true, prefs: getPrefs(req.user.id) }));
app.put('/api/prefs', requireAuth, wrap(req => {
  const next = { ...(req.body?.prefs || {}) }; delete next.notify; // cài đặt thông báo chỉ đổi qua /api/push/prefs
  const cur = getPrefs(req.user.id); if (cur.notify) next.notify = cur.notify;
  return setPrefs(req.user.id, next);
}));
// V4.1 · Tệp đính kèm (kế hoạch Marketing) & hoa hồng Marketing
app.post('/api/files', requireAuth, express.raw({ type: () => true, limit: MAX_FILE + 1024 }), wrap(req => {
  const name = decodeURIComponent(String(req.query.name || req.get('x-file-name') || ''));
  return { ok: true, file: saveUpload(req.user, name, req.body, String(req.query.ref || 'mktPlans')) };
}));
app.get('/api/files/:id', requireAuth, (req, res) => {
  const f = fileRow(req.params.id);
  if (!f || !(canOpenFile(req.user, f, makeScope(req.user, getKey), getKey) || (f.ref_key === 'chat' && canOpenChatFile(req.user, f.id)))) return res.status(404).json({ ok: false, error: 'Không tìm thấy tệp hoặc không có quyền xem.' });
  const o = openFile(req.user, f.id);
  if (!fs.existsSync(o.path)) return res.status(404).json({ ok: false, error: 'Tệp đã bị xoá khỏi máy chủ.' });
  const inline = /^(application\/pdf|image\/|text\/)/.test(o.mime || '') && req.query.download !== '1';
  res.setHeader('Content-Type', o.mime || 'application/octet-stream');
  res.setHeader('Content-Disposition', (inline ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(o.name));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const stream = fs.createReadStream(o.path); stream.on('error', () => res.destroy()); stream.pipe(res); // V4.6.2: lỗi đọc tệp không làm sập máy chủ
});
app.get('/api/files-viewed', requireAuth, (req, res) => res.json({ ok: true, viewed: viewedMap(req.user, String(req.query.ids || '').split(',').filter(Boolean)) }));
app.get('/api/mkt/meta', requireAuth, (req, res) => {
  const mgr = ['admin', 'mkt_lead', 'bod'].includes(req.user.role) || ['team', 'all'].includes(makeScope(req.user, getKey).level('mktTasks'));
  const staff = db.prepare("SELECT id, name, role, team, title FROM users WHERE active=1 AND role IN ('mkt_lead','mkt_staff') ORDER BY role, name").all().filter(u => mgr || u.id === req.user.id);
  res.json({ ok: true, canApprove: canApprovePlan(req.user, getKey), manager: mgr, staff });
});
app.get('/api/mkt/commission', requireAuth, (req, res) => {
  const sc = makeScope(req.user, getKey);
  // V4.6: chỉ Marketing xem hoa hồng Marketing (Kế toán xem để chi trả nếu chính sách cho phép); Quản trị chỉ cài tỷ lệ
  const pol = salesCalc().policy(getKey('commissionPolicy'));
  if (req.user.role === 'admin' && !pol.adminSees) return res.status(403).json({ ok: false, code: 'admin-hidden', error: 'Theo quy định, hoa hồng Marketing chỉ nhân viên Marketing xem được. Quản trị chỉ cài đặt tỷ lệ.' });
  if (req.user.role === 'accountant' && !pol.accountantSees) return res.status(403).json({ ok: false, error: 'Không có quyền xem hoa hồng Marketing.' });
  if (!['admin', 'accountant', 'bod'].includes(req.user.role) && (!/^mkt_/.test(req.user.role) || sc.level('mktTasks') === 'none')) return res.status(403).json({ ok: false, error: 'Không có quyền xem hoa hồng Marketing.' });
  res.json(mktCommission(['accountant', 'bod'].includes(req.user.role) ? { ...req.user, role: 'admin' } : req.user, getKey, sc, { from: req.query.from, to: req.query.to, person: req.query.person }));
});
// V4.6 · KPI doanh số & hoa hồng Sales (tính tại máy chủ, lọc theo người xem)
app.post('/api/reminders/run', requireAuth, wrap(req => { if (req.user.role !== 'admin') throw Object.assign(new Error('Chỉ Admin.'), { status: 403 }); return runReminders(/^\d{4}-\d{2}-\d{2}$/.test(req.body?.day || '') ? req.body.day : undefined); }));
app.get('/api/sales/kpi', requireAuth, wrap(req => salesKpi(req.user, getKey, req.query)));
app.get('/api/sales/commission', requireAuth, wrap(req => salesCommission(req.user, getKey, req.query)));
// V4.3 · AI Tìm khách hàng & Bảng tin dự án (quyền kiểm tra tại máy chủ trong hunter.js)
const hq = (right, fn) => wrap(req => { H.need(req.user, right); return fn(req); });
app.get('/api/hunter/meta', requireAuth, (req, res) => res.json(H.hunterMeta(req.user)));
app.get('/api/hunter/board', requireAuth, hq('board', req => H.board(req.query.day, Number(req.query.days) || 1)));
app.get('/api/hunter/projects', requireAuth, hq('board', req => ({ ok: true, items: H.listProjects(req.query) })));
app.get('/api/hunter/developers', requireAuth, hq('board', req => ({ ok: true, items: H.listDevelopers(req.query) })));
app.get('/api/hunter/signals', requireAuth, hq('view', req => ({ ok: true, items: H.listSignals(req.user, req.query) })));
app.post('/api/hunter/signals', requireAuth, hq('run', req => H.addManualSignal(req.user, req.body || {})));
app.patch('/api/hunter/signals/:id', requireAuth, hq('view', req => H.updateSignal(req.user, req.params.id, req.body || {})));
app.delete('/api/hunter/signals/:id', requireAuth, hq('approve', req => H.deleteSignal(req.user, req.params.id)));
app.post('/api/hunter/signals/:id/lead', requireAuth, hq('approve', req => H.signalToLead(req.user, req.params.id)));
// ghi kết quả tìm hiểu: người được giao (kể cả không có quyền bảng tin) – hunter.js tự kiểm tra
app.patch('/api/hunter/:table(projects|developers)/:id', requireAuth, wrap(req => { const b = req.body || {}; if (b.finding === undefined) H.need(req.user, 'board'); return H.updateEntity(req.user, req.params.table, req.params.id, b); }));
app.get('/api/hunter/research/mine', requireAuth, wrap(req => H.myResearch(req.user)));
app.post('/api/hunter/:table(projects|developers)/:id/assign', requireAuth, hq('approve', req => H.assignResearch(req.user, req.params.table, req.params.id, req.body || {})));
app.get('/api/hunter/assignees', requireAuth, hq('approve', () => ({ ok: true, users: H.assignees() })));
app.post('/api/hunter/:table(projects|developers)/:id/lead', requireAuth, hq('run', req => H.entityToLead(req.user, req.params.table, req.params.id)));
// V4.5 · Nguồn quét theo danh sách
app.get('/api/hunter/sources', requireAuth, hq('view', () => ({ ok: true, items: H.listSources(), platforms: H.PLATFORMS, purposes: H.PURPOSES })));
app.post('/api/hunter/sources', requireAuth, hq('run', req => H.importSources(req.user, req.body || {})));
app.patch('/api/hunter/sources/:id', requireAuth, hq('run', req => H.updateSource(req.user, req.params.id, req.body || {})));
app.post('/api/hunter/sources/delete', requireAuth, hq('run', req => H.deleteSources(req.user, (req.body || {}).ids)));
app.delete('/api/hunter/sources/:id', requireAuth, hq('run', req => H.deleteSources(req.user, [req.params.id])));
app.post('/api/hunter/run', requireAuth, hq('run', req => { const b = req.body || {}; if (!['projects', 'keyworks', 'industrial', 'developers', 'demand', 'rss', 'daily', 'sources'].includes(b.kind)) throw new Error('Loại quét không hợp lệ.'); if (b.kind === 'daily') H.need(req.user, 'admin'); return H.startScan(b.kind, b, req.user); }));
app.get('/api/hunter/runs', requireAuth, hq('view', () => ({ ok: true, items: H.listRuns(40) })));
app.get('/api/hunter/runs/:id', requireAuth, hq('view', req => ({ ok: true, run: H.getRun(req.params.id) })));
app.get('/api/hunter/config', requireAuth, hq('admin', () => ({ ok: true, conf: H.getConf() })));
app.put('/api/hunter/config', requireAuth, hq('admin', req => ({ ok: true, conf: H.setConf(req.body || {}, req.user.username) })));
app.post('/api/hunter/test-source', requireAuth, hq('admin', req => H.testSource(req.body?.url)));
app.post('/api/hunter/digest', requireAuth, hq('approve', async req => ({ ok: true, ...(await H.buildDigest(req.body?.day || H.vnDay(), req.user)) })));
app.get('/api/hunter/export/:what(projects|developers|signals|sources)', requireAuth, (req, res) => {
  try {
    const w = req.params.what; H.need(req.user, w === 'signals' || w === 'sources' ? 'view' : 'board');
    const csv = w === 'projects' ? H.toCsv(H.listProjects({ limit: 500, category: req.query.category, potential: req.query.potential }), [['name', 'Dự án / công trình'], [r => H.CATS[r.category] || '', 'Nhóm'], [r => r.potential ? 'Tiềm năng' : '', 'Đánh dấu'], ['contractor', 'Nhà thầu'], ['capital', 'Vốn đầu tư'], ['developer', 'Chủ đầu tư'], ['province', 'Tỉnh/TP'], ['district', 'Quận/huyện'], ['type', 'Loại hình'], ['scale', 'Quy mô'], ['stage', 'Giai đoạn'], ['event_date', 'Ngày sự kiện'], ['first_seen', 'Ngày phát hiện'], ['summary', 'Tóm tắt'], [r => (r.sources || []).map(x => x.url).join(' '), 'Nguồn']])
      : w === 'developers' ? H.toCsv(H.listDevelopers({ limit: 500 }), [['name', 'Chủ đầu tư'], ['website', 'Website'], ['fanpage', 'Fanpage'], ['phone', 'Hotline công khai'], ['email', 'Email'], ['address', 'Địa chỉ'], ['projects', 'Số dự án'], ['project_names', 'Dự án'], ['last_seen', 'Cập nhật']])
      : w === 'sources' ? H.toCsv(H.listSources(), [['url', 'Link'], ['name', 'Tên nguồn'], [r => H.PURPOSES[r.purpose] || r.purpose, 'Mục đích'], ['region', 'Khu vực'], ['note', 'Ghi chú'], [r => H.PLATFORMS[r.platform] || r.platform, 'Nền tảng'], [r => r.daily ? 'Có' : '', 'Quét mỗi sáng'], [r => r.enabled ? '' : 'Tắt', 'Trạng thái'], ['last_scan_at', 'Quét gần nhất'], ['total_added', 'Tổng kết quả mới']])
      : H.toCsv(H.listSignals(req.user, {}), [['title', 'Nhu cầu'], ['service', 'Dịch vụ'], ['poster_name', 'Người đăng'], ['poster_url', 'Trang cá nhân'], ['post_url', 'Bài đăng'], ['platform', 'Nền tảng'], ['phone', 'Điện thoại công khai'], ['email', 'Email'], ['location', 'Khu vực'], ['posted_at', 'Ngày đăng'], ['score', 'Điểm'], ['status', 'Trạng thái']]);
    audit(req.user.username, 'hunter', 'export', w, '');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', `attachment; filename="goku-${w}-${H.vnDay()}.csv"`); res.send(csv);
  } catch (e) { res.status(e.status || 400).json({ ok: false, error: e.message }); }
});
// V4.0 · Hộp thông báo trong CRM
app.get('/api/notifications', requireAuth, (req, res) => res.json(inboxList(req.user.id, { unread: req.query.unread === '1', before: req.query.before, limit: req.query.limit, event: req.query.event })));
app.get('/api/notifications/count', requireAuth, (req, res) => res.json({ ok: true, unread: inboxUnread(req.user.id) }));
app.post('/api/notifications/read', requireAuth, wrap(req => inboxRead(req.user.id, req.body || {})));
app.post('/api/notifications/clear', requireAuth, wrap(req => inboxClearRead(req.user.id)));
// Thông báo đẩy
app.get('/api/push/config', requireAuth, (req, res) => {
  const p = getPrefs(req.user.id), pol = getKey('dataScopes')?.push || {};
  const events = Object.entries(PUSH_EVENTS).filter(([k, e]) => (Array.isArray(pol[k]) ? pol[k] : e.roles).includes(req.user.role)).map(([k, e]) => ({ id: k, label: e.label, on: p?.notify?.[k] !== false }));
  res.json({ ok: true, publicKey: pushKey(), events, devices: deviceCount(req.user.id), allEvents: req.user.role === 'admin' ? PUSH_EVENTS : undefined, roles: req.user.role === 'admin' ? ROLES : undefined, policy: req.user.role === 'admin' ? pol : undefined });
});
app.post('/api/push/subscribe', requireAuth, wrap(req => pushSubscribe(req.user, req.body?.subscription, req.get('user-agent'))));
app.post('/api/push/unsubscribe', requireAuth, wrap(req => pushUnsubscribe(req.user, req.body?.endpoint)));
app.post('/api/push/test', requireAuth, wrap(req => pushTest(req.user)));
app.put('/api/push/prefs', requireAuth, wrap(req => {
  const p = getPrefs(req.user.id); p.notify = { ...(p.notify || {}) };
  for (const [k, v] of Object.entries(req.body?.notify || {})) if (PUSH_EVENTS[k]) p.notify[k] = !!v;
  return setPrefs(req.user.id, p);
}));
app.get('/api/auth/me', requireAuth, (req, res) => res.json({ ok: true, user: publicUser(req.user), roles: ROLES, scope: scopeSummary(req.user, getKey) }));
// Nhân viên tự cập nhật thông tin liên hệ của chính mình (họ tên do Admin đổi vì CRM gắn dữ liệu theo họ tên)
app.patch('/api/auth/profile', requireAuth, wrap(req => {
  const b = req.body || {}, id = req.user.id;
  const set = (col, val) => db.prepare(`UPDATE users SET ${col}=? WHERE id=?`).run(val, id);
  if (b.email !== undefined) { const e = String(b.email).trim(); if (e && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('Email không hợp lệ.'); set('email', e.slice(0, 120)); }
  if (b.phone !== undefined) set('phone', String(b.phone).trim().slice(0, 30));
  if (b.gender !== undefined) { if (!['Nam', 'Nữ', 'Không xác định'].includes(b.gender)) throw new Error('Giới tính không hợp lệ.'); set('gender', b.gender); }
  audit(req.user.username, 'auth', 'profile', id, Object.keys(b).join(','));
  return { ok: true, user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(id)) };
}));
// Phạm vi dữ liệu: danh mục phân hệ, mức và mặc định theo vai trò (để Admin cấu hình)
app.get('/api/scopes', requireAuth, (req, res) => res.json({ ok: true, modules: ALL_MODULES, labels: MODULE_LABELS, levels: LEVELS, levelLabels: LEVEL_LABELS, defaults: DEFAULT_SCOPES, dept: DEPT, mine: scopeSummary(req.user, getKey) }));
app.post('/api/auth/password', requireAuth, wrap(req => {
  const { current, next } = req.body || {};
  if (!verifyPassword(current || '', req.user.password_hash)) throw new Error('Mật khẩu hiện tại không đúng.');
  if (!validPassword(next)) throw new Error('Mật khẩu mới tối thiểu 8 ký tự.');
  db.prepare('UPDATE users SET password_hash=?, must_change=0 WHERE id=?').run(hashPassword(next), req.user.id);
  revokeAllSessions(req.user.id, req.user.session_id); // V4.6.2: đổi mật khẩu → đăng xuất các thiết bị khác
  audit(req.user.username, 'auth', 'password', req.user.id);
  return { ok: true };
}));

// ---------- Tài khoản (Admin) ----------
app.get('/api/users', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM users ORDER BY active DESC, role, name').all().map(publicUser);
  // nhân viên thường chỉ thấy danh bạ (tên, vai trò) để phân công
  res.json({ ok: true, roles: ROLES, users: ['admin', 'bod'].includes(req.user.role) ? rows : rows.filter(u => u.active).map(({ id, name, role, roleTitle, team, title, level, prodTeam, avatar, statusText, presence }) => ({ id, name, role, roleTitle, team, title, level, prodTeam, avatar, statusText, presence })) });
});
app.post('/api/users', requireRole('admin'), wrap(req => { const u = publicUser(createUser(req.body || {}, req.user.username)); setImmediate(chatSync); return { ok: true, user: u }; })); // V4.9: tài khoản mới vào ngay nhóm Toàn công ty / phòng ban
app.patch('/api/users/:id', requireRole('admin', 'bod'), wrap(req => {
  const id = Number(req.params.id);
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!u) throw new Error('Không tìm thấy tài khoản.');
  const b = req.body || {};
  if (req.user.role === 'bod') bodUserPatch(req.user, u, b); // V5.1: Ban giám đốc chỉ đổi phòng / vai trò tài khoản không phải Admin / BOD
  if (b.role !== undefined && !ROLES[b.role]) throw new Error('Vai trò không hợp lệ.');
  if (u.id === req.user.id && (b.active === false || (b.role && b.role !== 'admin'))) throw new Error('Không thể tự khoá hoặc tự hạ quyền tài khoản đang dùng.');
  const set = (col, val) => db.prepare(`UPDATE users SET ${col}=? WHERE id=?`).run(val, id);
  if (b.name !== undefined) {
    const nm = String(b.name).trim() || u.name;
    if (nm !== u.name && db.prepare('SELECT 1 FROM users WHERE lower(name)=lower(?) AND id<>?').get(nm, id)) throw new Error('Đã có tài khoản trùng họ tên.');
    set('name', nm);
    if (nm !== u.name) renameOwner(u.name, nm, req.user.username);
  }
  if (b.team !== undefined) set('team', String(b.team).trim().slice(0, 60));
  if (b.title !== undefined) set('title', String(b.title).trim().slice(0, 80));
  if (b.level !== undefined) { if (b.level && !LEVEL_BASELINE[b.level]) throw new Error('Cấp bậc không hợp lệ.'); set('level', b.level); }
  if (b.prodTeam !== undefined) set('prod_team', String(b.prodTeam).trim().slice(0, 40));
  if (b.phone !== undefined) set('phone', String(b.phone).trim().slice(0, 30));
  if (b.scope !== undefined) { if (!SCOPE_OVERRIDES.includes(b.scope)) throw new Error('Phạm vi dữ liệu không hợp lệ.'); set('scope', b.scope); }
  if (b.role !== undefined) set('role', b.role);
  if (b.email !== undefined) set('email', String(b.email).trim());
  if (b.gender !== undefined) set('gender', String(b.gender));
  if (b.active !== undefined) { set('active', b.active ? 1 : 0); if (!b.active) { db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); removeUserSubs(id); } }
  if (b.password) { if (!validPassword(b.password)) throw new Error('Mật khẩu tối thiểu 8 ký tự.'); set('password_hash', hashPassword(b.password)); set('must_change', 1); db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); }
  audit(req.user.username, 'users', 'update', id, Object.keys(b).filter(k => k !== 'password').join(',') + (b.password ? ',password' : ''));
  if (['active', 'role', 'prodTeam', 'name', 'team'].some(k => b[k] !== undefined)) setImmediate(chatSync); // V4.9: đồng bộ thành viên nhóm chat
  return { ok: true, user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(id)) };
}));

// ---------- Dữ liệu CRM dùng chung ----------
// V4.7: đọc từ bộ đệm dùng chung (không parse lại từ SQLite, không structuredClone), nén gzip
app.get('/api/state', requireAuth, (req, res) => { const all = readAll(); sendJson(req, res, {ok:true,rev:all.rev,data:visibleData(all.data,req.user),empty:isEmpty(),user:publicUser(req.user),scope:scopeSummary(req.user,peek),prefs:getPrefs(req.user.id)}); });
// V4.7: &delta=1 → khoá lưu theo bản ghi chỉ gửi bản ghi đổi/xoá ({__delta,upserts,deletes,h}); &full=k1,k2 → gửi lại đầy đủ các khoá đó.
// Không có delta=1 (trình duyệt bản cũ) → gửi nguyên khối như trước.
app.get('/api/state/changes', requireAuth, (req, res) => {
  const delta = req.query.delta === '1';
  const full = new Set(String(req.query.full || '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 64));
  const u = changesFor(req.query.since, { delta, full });
  const keys = visibleData(u.keys, req.user);
  if (delta) Object.assign(keys, visibleDelta(u.deltas, req.user));
  sendJson(req, res, { ok: true, rev: u.rev, keys, unread: inboxUnread(req.user.id) });
});
app.post('/api/state/ops', requireAuth, wrap(req => {
  const r = applyOps(req.body?.ops, req.user);
  return { ok: true, ...r };
}));
app.get('/api/audit', requireRole('admin'), (req, res) => {
  const limit = Math.min(1000, Number(req.query.limit) || 200);
  res.json({ ok: true, rows: db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT ?').all(limit) });
});
// V4.7: bỏ tên nhân sự demo (giữ tài khoản thật). records=true → các bản ghi đang giao cho tên demo chuyển "chưa giao"
app.post('/api/admin/clean-demo-names', requireRole('admin'), wrap(req => ({ ok: true, ...cleanDemoNames(req.user.username, { records: req.body?.records === true }), rev: currentRev() })));
// V3.7.2: Xoá dữ liệu mẫu trên máy chủ – tự sao lưu CSDL trước khi xoá
app.post('/api/admin/reset-sample', requireRole('admin'), wrap(req => {
  const orphans = req.body?.mode === 'orphans';
  if (!orphans && req.body?.confirm !== 'XOA DU LIEU MAU') throw new Error('Chưa xác nhận đúng cụm từ XOA DU LIEU MAU.');
  const dir = path.join(config.dataDir, 'backups'); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `truoc-${orphans ? 'don-chung-tu' : 'xoa-du-lieu-mau'}-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  if (orphans) return { ok: true, ...cleanOrphans(req.user), backup: path.basename(file) };
  const sales = db.prepare("SELECT name FROM users WHERE active=1 AND role IN ('sales','sales_lead','sales_director','bod') ORDER BY name").all().map(r => r.name); // V5.4: BOD bán hàng
  const r = resetSampleData(req.user, sales);
  return { ok: true, ...r, backup: path.basename(file) };
}));
app.get('/api/backup', requireRole('admin'), (req, res) => {
  const file = path.join(config.dataDir, `backup-${Date.now()}.sqlite`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  audit(req.user.username, 'system', 'backup');
  res.download(file, `goku-crm-${new Date().toISOString().slice(0, 10)}.sqlite`, () => fs.rm(file, { force: true }, () => {}));
});

// ---------- AI báo giá (Claude) ----------
// V3.7: nhân viên chỉ thấy "AI có sẵn sàng không"; nhà cung cấp, model, chi phí, kho học chỉ hiện với Quản trị hệ thống
const staffAI = (user, r) => {
  if (user.role === 'admin' || !r || typeof r !== 'object') return r;
  const { model, usage, provider, anthropicEnabled, openaiEnabled, monthlyBudget, spentThisMonth, callsThisMonth, memoryApproved, memoryPending, examplesUsed, ...rest } = r;
  return rest;
};
const aiRoute = fn => wrap(async req => {
  try { return staffAI(req.user, await fn(req)); }
  catch (e) {
    if (req.user.role === 'admin') throw e;
    console.error('[ai]', req.user.username, e.message);
    const budget = /hạn mức/i.test(e.message);
    const system = /claude|anthropic|api|model|khoá|khóa|tín dụng|quá tải|kết nối|phản hồi quá lâu|máy chủ/i.test(e.message);
    throw new Error(budget ? 'Trợ lý AI đã dùng hết hạn mức tháng này. Vui lòng báo Quản trị hệ thống.' : system ? 'Trợ lý AI tạm thời chưa phản hồi được. Vui lòng thử lại sau ít phút.' : e.message);
  }
});
app.get('/api/ai/status', aiGate, (req, res) => res.json(staffAI(req.user, aiStatus())));
app.post('/api/ai/quote', aiGate, aiRoute(req => aiQuote(req.body || {}, req.user.username)));
app.post('/api/ai/ask', aiGate, aiRoute(req => aiAsk(req.body || {}, req.user.username)));
app.post('/api/ai/brief', aiGate, aiRoute(req => aiBrief(req.body || {}, req.user.username)));
app.post('/api/ai/refine', aiGate, aiRoute(req => aiRefine(req.body || {}, req.user.username)));
// Trợ lý AI trên màn hình (robot): mọi nhân viên đăng nhập; ngữ cảnh CRM được lọc theo quyền của người hỏi
app.post('/api/ai/chat', requireAuth, aiRoute(req => aiChat(req.body || {}, req.user)));
app.get('/api/ai/assistant', requireAuth, (req, res) => { const p = assistantProfile(); res.json({ ok: true, name: p.name, available: aiStatus().enabled }); });
app.post('/api/ai/feedback', aiGate, aiRoute(req => saveFeedback(req.body || {}, req.user)));
app.get('/api/ai/memory', requireRole('admin'), (req, res) => res.json({ ok: true, rows: listMemory(req.query.status) }));
app.patch('/api/ai/memory/:id', requireRole('admin'), wrap(req => reviewMemory(req.params.id, req.body?.status, req.body?.note, req.user)));
app.get('/api/ai/check', requireRole('admin'), wrap(req => aiCheck(req.user.username, ['anthropic', 'openai'].includes(req.query.provider) ? req.query.provider : undefined)));

// ---------- V3.8 · Quản lý dự án & yêu cầu duyệt chỉnh sửa ----------
app.get('/api/pm/meta', requireAuth, (req, res) => res.json({ ok: true, ...pmMeta() }));
app.get('/api/requests', requireAuth, (req, res) => res.json(listRequests(req.user, getKey)));
app.post('/api/requests', requireAuth, wrap(req => createRequest(req.body || {}, req.user, getKey)));
app.post('/api/requests/:id/decide', requireAuth, wrap(req => ({ ...decideRequest(req.params.id, req.body || {}, req.user, getKey, serverUpdate), rev: currentRev() })));

// ---------- Cấu hình tích hợp (chỉ Quản trị hệ thống) ----------
app.get('/api/admin/settings', requireRole('admin'), (req, res) => res.json({ ok: true, settings: getSettings(), zalo: zaloStatus(), lark: { enabled: larkEnabled(), ...larkState }, ai: aiStatus() }));
app.put('/api/admin/settings/:section', requireRole('admin'), wrap(req => {
  const settings = saveSettings(req.params.section, req.body?.values || {}, req.body?.clear || [], req.user.username);
  if (req.params.section === 'lark') startLarkScheduler();
  return { ok: true, settings, zalo: zaloStatus(), ai: aiStatus() };
}));
app.post('/api/zalo/disconnect', requireRole('admin'), wrap(req => {
  db.prepare("DELETE FROM integration_tokens WHERE name='zalo'").run();
  audit(req.user.username, 'zalo', 'disconnect');
  return { ok: true, zalo: zaloStatus() };
}));

// ---------- Lark ----------
app.get('/api/lark/status', requireAuth, (req, res) => res.json({ ok: true, enabled: larkEnabled(), calendar: !!config.lark.calendarId, leave: !!config.lark.leaveApprovalCode, mail: !!config.lark.mailbox, mailbox: config.lark.mailbox, ...larkState }));
app.post('/api/lark/sync', requireAuth, wrap(async () => ({ ok: true, ...(await syncCalendar()), rev: currentRev() })));
app.get('/api/lark/mail', requireRole('admin','bod','sales_director','sales_lead','sales','mkt_lead','mkt_staff','account_lead','account_staff'), wrap(async () => ({ ok: true, messages: await listMail(30) })));
app.post('/api/lark/mail/send', requireRole('admin','bod','sales_director','sales_lead','sales','mkt_lead','mkt_staff','account_lead','account_staff'), wrap(async req => {
  const id = await sendMail(req.body || {});
  audit(req.user.username, 'lark-mail', 'send', id, `${req.body?.to} · ${req.body?.subject}`);
  return { ok: true, id };
}));
app.post('/api/lark/calendar/events', requireAuth, wrap(async req => ({ ok: true, id: await createCalendarEvent(req.body || {}) })));

// ---------- Zalo OA ----------
// V4.7: trạng thái, OAuth, hộp thư (bảng zalo_messages), gửi tin tư vấn thật, ghi chú nội bộ – xem server/zalo.js
mountZalo(app, { wrap, requireAuth, requireRole });

// ---------- Giao diện ----------
const pub = path.join(ROOT, 'public');
// Giao diện đăng nhập cần nạp được boot.js và CSS trước khi có cookie.
// Các module CRM, Ratecard và dữ liệu nội bộ vẫn yêu cầu phiên đăng nhập.
// ---------- V4.7 · Email Marketing, Quản lý dự án, Kế hoạch MKT (mỗi phân hệ một file) ----------
{ const h = { wrap, requireAuth, requireRole, aiGate }; mountEmail(app, h); mountPm47(app, h); mountMkt47(app, h); mountProfile(app, h); mountChat(app, h); mountPm51(app, h); mountContracts51(app, h); mountAdmin51(app, h); mountWorkplace(app, h); mountCalendar54(app, h); mountFinance56(app, h); mountBrand53(app, h); mountAssistant53(app, { ...h, visibleData }); mountModules(app, h, MODS); }

app.use('/assets', (req,res,next) => {
  const publicAssets = new Set(['/js/boot.js', '/css/app.css', '/css/v32.css', '/css/v33.css', '/css/v34.css', '/css/v35.css', '/css/v36.css', '/css/v37.css', '/css/v38.css', '/css/v39.css', '/css/v40.css', '/css/v41.css', '/css/v43.css', '/css/v46.css', '/js/v39/pwa.js']);
  // V4.8: CSS không chứa dữ liệu → luôn cho tải (trước đây CSS mới V4.7 bị chặn ở màn đăng nhập → thiếu giao diện tới khi tải lại trang)
  if (!(publicAssets.has(req.path) || req.path.startsWith('/css/') || sessionUser(req))) return res.status(401).send('Đăng nhập để truy cập dữ liệu ứng dụng.');
  // V4.8: đúng mã bản dựng → lưu đệm 1 năm (immutable); sai/thiếu mã → luôn hỏi lại máy chủ (không bao giờ dùng bản cũ)
  res.setHeader('Cache-Control', MODS.isCurrent(req.path, req.query.v) ? 'public, max-age=31536000, immutable' : 'no-cache');
  next();
}, express.static(path.join(pub, 'assets'), { cacheControl: false, etag: true, lastModified: true }));
// V3.9 · PWA: service worker luôn lấy bản mới nhất (phiên bản gắn từ package.json để kích hoạt cập nhật)
const SW_SRC = fs.readFileSync(path.join(pub, 'sw.js'), 'utf8');
app.get('/sw.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Service-Worker-Allowed', '/');
  res.send(SW_SRC.replace(/__VERSION__/g, currentBuild()));
});
app.get('/manifest.webmanifest', (req, res, next) => { res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8'); res.setHeader('Cache-Control', 'no-cache'); next(); });
app.use('/icons', express.static(path.join(pub, 'icons'), { maxAge: '30d' }));
app.get(['/', '/index.html'], (req, res) => sendIndex(req, res));
app.use(express.static(pub, { index: false, maxAge: 0 }));
// V4.8 · Trang chính tạo động: gắn mã bản dựng vào mọi tài nguyên + không bao giờ lưu đệm trang
function sendIndex(req, res) { res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache', Expires: '0' }); res.send(MODS.html()); }
// /reset: xoá bộ nhớ đệm của trình duyệt cho tên miền này (không xoá dữ liệu đăng nhập / bản nháp) rồi tải lại bản mới nhất
app.get('/reset', (req, res) => {
  res.set({ 'Clear-Site-Data': '"cache"', 'Cache-Control': 'no-store', 'Content-Type': 'text/html; charset=utf-8' });
  res.send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Đang làm mới Goku CRM…</title><body style="font:16px system-ui;padding:40px;text-align:center;color:#0b1f3a">Đang xoá bộ nhớ đệm và tải phiên bản mới nhất…<script>(async()=>{try{const r=await navigator.serviceWorker?.getRegistrations?.()||[];await Promise.all(r.map(x=>x.unregister()));}catch(e){}try{const k=await caches.keys();await Promise.all(k.map(x=>caches.delete(x)));}catch(e){}location.replace("/?b="+Date.now());})();</script></body>');
});
app.get(/^\/(?!api\/).*/, sendIndex);
app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'Không tìm thấy API' }));

setInterval(cleanupSessions, 3600000).unref();
setInterval(() => { try { inboxCleanup(90); } catch {} }, 6 * 3600000).unref();
startLarkScheduler();
H.startHunterScheduler();
startReminderScheduler();

cleanDemoNamesOnce();
app.listen(config.port, config.host, () => {
  console.log(`Goku CRM ${VERSION} (bản dựng ${BUILD}) chạy tại http://${config.host}:${config.port}  (DB: ${DB_FILE})`);
  if (userCount() === 0) console.log('→ Chưa có tài khoản. Tạo Admin từ terminal: npm run create-admin');
  console.log(`AI: ${(st => st.enabled ? (st.provider === 'openai' ? 'OpenAI ' : 'Claude ') + st.model : 'chưa cấu hình')(aiStatus())} · Lark: ${larkEnabled() ? 'bật' : 'tắt'} · Zalo OA: ${zaloEnabled() ? 'bật' : 'tắt'}`);
});
