// Goku CRM V5.3 · Trợ lý AI (robot góc phải): bảng nhắc việc + khung hỏi đáp DỮ LIỆU CỦA CHÍNH NGƯỜI HỎI.
// POST /api/assistant/ask { message, history? } → { ok, answer, cards, source: 'ai' | 'rules' }
//  - Ngữ cảnh = dữ liệu người hỏi ĐƯỢC PHÉP XEM: visibleData (phạm vi theo vai trò + field-guard ẩn trường, giống /api/state).
//    Hoa hồng tính qua salesCommission / mktCommission (đã kiểm quyền: Admin không xem hoa hồng Sales / MKT);
//    ngày công qua workplace.assistantAttendance (chỉ của mình; HCNS · BOD · Admin xem người khác).
//  - Công cụ dữ liệu + câu trả lời theo luật nằm ở lõi dùng chung public/assets/js/v53/assistant-core.js (bản offline dùng lại).
//  - Có AI (Claude / OpenAI đã cấu hình, còn hạn mức) → gửi số liệu JSON đã lọc + câu hỏi; lỗi / quá lâu / hết hạn mức → trả lời theo luật.
//  - Không lưu nội dung trò chuyện. Giới hạn 20 câu / phút / người.
// V5.5 (server/assistant-v55.js): AI gọi CÔNG CỤ tra cứu nhiều lượt trên dữ liệu đã lọc quyền (OpenAI Responses / Claude),
//   sổ tay chức năng + liên kết mở đúng màn hình, cài đặt trợ lý riêng từng người (/api/assistant/prefs).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { db } from './db.js';
import { readAll, getKey } from './state.js';
import { activeProvider, aiBudgetLeft, assistantProfile } from './ai.js';
import { salesCommission, salesCommissionAccess } from './commission.js';
import { mktCommission } from './mkt.js';
import { makeScope } from './scope.js';
import { assistantAttendance } from './workplace.js';
import { askWithTools, sanitizeLinks, help, helpCtx, mountPrefs, nameFor, roomBookings, apiAs } from './assistant-v55.js';

let CORE = null;
export function core() {
  if (CORE) return CORE;
  const src = fs.readFileSync(path.join(ROOT, 'public/assets/js/v53/assistant-core.js'), 'utf8');
  const m = { exports: {} };
  new Function('module', 'window', src)(m, undefined);
  return (CORE = m.exports);
}
const clip = (s, n) => String(s ?? '').slice(0, n);
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const RATE = { max: Number(process.env.ASSISTANT_RATE_PER_MIN) || 20, win: 60000 };
const hits = new Map();
function rateLimit(uid) {
  const now = Date.now(), arr = (hits.get(uid) || []).filter(t => now - t < RATE.win);
  if (arr.length >= RATE.max) { hits.set(uid, arr); throw err('Anh/chị hỏi hơi nhanh – vui lòng đợi khoảng 1 phút rồi hỏi tiếp.', 429); }
  arr.push(now); hits.set(uid, arr);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < RATE.win)) hits.delete(k);
}
const users = () => db.prepare('SELECT id, name, username, role, gender, team FROM users WHERE active=1').all();

// ---------------------------------------------------------------- hoa hồng (đúng quyền)
const MKT = r => /^mkt_/.test(r || '');
export function commissionFor(user, target, period) {
  const C = core(), self = !target || String(target.id) === String(user.id);
  const q = period ? { from: period.from, to: period.to } : {};
  if (MKT(user.role)) {
    if (!self) return { denied: 'Anh/chị chỉ xem được hoa hồng của chính mình.' };
    const sc = makeScope(user, getKey);
    if (sc.level('mktTasks') === 'none') return { denied: 'Tài khoản chưa được xem hoa hồng Marketing.' };
    const r = mktCommission(user, getKey, sc, { ...q, person: user.id });
    const t = r.totals || {};
    const rows = (r.rows || []).map(x => ({ code: clip(x.deal, 60), customer: x.customer, typeLabel: x.brand, rate: x.rate, base: x.base, planned: x.expected, earned: x.commissionAll, earnedPeriod: x.commission, month: '' }));
    return { ...C.commissionFacts({ rows, totals: { earnedPeriod: t.commission, earned: t.commissionAll, paid: t.paid, due: t.due, planned: t.expected } }, period, 'Marketing'), nguoi: user.name };
  }
  const lv = salesCommissionAccess(user, getKey);
  if (lv === 'none') return { denied: user.role === 'admin' ? 'Theo quy định, hoa hồng của Sales / Marketing chỉ chính người đó (và Kế toán chi trả, Ban giám đốc) xem được – Quản trị chỉ cài chính sách, nên em không cung cấp số liệu này.' : 'Vai trò của anh/chị không được xem hoa hồng.' };
  if (lv === 'own' && !self) return { denied: 'Anh/chị chỉ xem được hoa hồng của chính mình, không xem được của người khác.' };
  let res;
  try { res = salesCommission(user, getKey, q); } catch (e) { return { denied: e.message }; }
  if (lv === 'all') {
    const who = C.identity(target || user);
    const mine = r => (r.personId != null && who[String(r.personId)]) || who[C.norm(r.person)];
    const people = res.people.filter(mine);
    res = { rows: res.rows.filter(mine), totals: people.reduce((t, p) => { for (const k of ['planned', 'earned', 'earnedPeriod', 'paid', 'due']) t[k] += p[k] || 0; return t; }, { planned: 0, earned: 0, earnedPeriod: 0, paid: 0, due: 0 }) };
  }
  return { ...C.commissionFacts(res, period, 'Sales'), nguoi: (target || user).name };
}

// ---------------------------------------------------------------- trả lời
/** visibleData(raw, user) do index.js truyền vào (cùng hàm lọc của /api/state). req: yêu cầu HTTP (đọc đơn từ / phòng họp bằng phiên người hỏi). */
export async function ask(user, body, { visibleData, today, req } = {}) {
  const C = core(), H = help(), hctx = helpCtx(user);
  const message = clip(body?.message, 1000).trim();
  if (!message) throw err('Nhập câu hỏi cho trợ lý.');
  const history = (Array.isArray(body?.history) ? body.history : []).slice(-6).filter(h => h && typeof h.text === 'string').map(h => ({ role: h.role === 'user' ? 'user' : 'bot', text: clip(h.text, 600) }));
  const me = { id: user.id, name: user.name, username: user.username, role: user.role, gender: user.gender };
  const us = users();
  const helpFind = q => { const r = H.find(q, hctx, 3); r.text = H.composeHelp(r.ok); return r; };
  const pl = C.plan(message, { today: today || C.vnToday(), users: us, helpFind });
  // người được hỏi tới là chính mình → bỏ (để "của tôi" và "của Tiến Sỹ" cùng nghĩa khi Sỹ hỏi)
  if (pl.target && String(pl.target.id) === String(user.id)) pl.target = null;
  const data = visibleData(readAll().data, user);
  const facts = C.collect(pl, data, me);
  if (pl.intents.includes('commission')) facts.commission = commissionFor(user, pl.target, pl.period || (() => { const r = C.monthRange(pl.today.slice(0, 7)); return { kind: 'month', month: pl.today.slice(0, 7), from: r.from, to: r.to, label: 'tháng này (tháng ' + Number(pl.today.slice(5, 7)) + '/' + pl.today.slice(0, 4) + ')' }; })());
  if (pl.intents.includes('attendance')) facts.attendance = assistantAttendance(user, pl.target?.id || user.id, pl.period?.kind === 'month' ? pl.period.month : '');
  if (pl.intents.includes('payments') && makeScope(user, getKey).level('contracts') === 'none') facts.payments = { denied: 'Vai trò của anh/chị không được xem hợp đồng / công nợ.' };
  if (pl.intents.includes('projects') && pl.target && makeScope(user, getKey).level('projects') === 'own') facts.projects = [];
  if (pl.intents.includes('leads') && hctx.lv('leads') === 'none') facts.leads = { denied: 'Vai trò của anh/chị không được xem Lead Marketing.' };
  if (pl.intents.includes('calendar') && req) { try { facts.calendar.phong_hop = await roomBookings(req, user, pl.calFrom, pl.calTo, !!pl.target); } catch {} }
  const draft = C.compose(pl, facts, me);
  const cards = C.cards(pl, facts);
  let answer = draft, source = 'rules', tools;
  // V5.16: hỏi về Project Manager (tiến độ job, milestone, feedback) → bản phân tích tiến độ từng job (đọc bằng phiên người hỏi).
  // Có AI thì model tự gọi công cụ project_manager_tien_do; chưa cấu hình AI vẫn trả lời bằng bản tổng hợp này.
  const fm = message.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  if (req && /project manager|tien do (tung )?(job|cong viec|du an|hang muc|san xuat|module)|phan tich tien do|milestone|feedback/.test(fm)) {
    try { const j = await apiAs(req, '/api/pmx/digest'); if (j && j.text && Array.isArray(j.du_an) && j.du_an.length) answer = j.text; } catch {}
  }
  const aiOk = !!activeProvider() && aiBudgetLeft() > 0 && process.env.ASSISTANT_AI !== '0';
  if (aiOk) {
    try {
      // V5.5: model tự gọi công cụ tra cứu (dữ liệu đã lọc quyền) nhiều lượt rồi trả lời
      const prof = assistantProfile();
      const r = await askWithTools(message, { user, req, data, users: us, C, commissionFor, today: pl.today, history, name: nameFor(user, prof.name), tone: prof.tone });
      if (r?.text) { answer = clip(r.text, 8000); source = 'ai'; tools = r.tools; }
    } catch (e) { console.warn('[assistant] AI lỗi → trả lời theo luật:', e.message); }
  }
  return { ok: true, answer: sanitizeLinks(answer, user, data), cards, source, intents: pl.intents, ...(tools ? { tools } : {}) };
}
export function mount(app, { wrap, requireAuth, visibleData }) {
  if (typeof visibleData !== 'function') throw new Error('assistant-v53: thiếu visibleData');
  app.post('/api/assistant/ask', requireAuth, wrap(async req => {
    rateLimit(req.user.id);
    return ask(req.user, req.body || {}, { visibleData, req });
  }));
  mountPrefs(app, { wrap, requireAuth }, () => assistantProfile().name); // V5.5: cài đặt trợ lý riêng từng người
  app.get('/api/assistant/suggestions', requireAuth, (req, res) => res.json({ ok: true, suggestions: core().suggestions(req.user.role) }));
}
