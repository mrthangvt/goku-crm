// Goku CRM V4.6 · Hoa hồng Sales theo chính sách KPI + Kế hoạch doanh số (tính tại máy chủ, lọc theo người xem)
// Quy tắc hiển thị: Sales chỉ thấy hoa hồng của chính mình; Marketing chỉ thấy hoa hồng Marketing (server/mkt.js);
// không nhìn chéo. Quản trị không xem số hoa hồng của từng người (chỉ cài chính sách); Kế toán xem để chi trả (tuỳ chọn).
import fs from 'node:fs';
import path from 'node:path';
import { db } from './db.js';
import { ROOT } from './config.js';

let CALC = null;
export function salesCalc() {
  if (CALC) return CALC;
  const src = fs.readFileSync(path.join(ROOT, 'public/assets/js/v46/sales-calc.js'), 'utf8');
  const m = { exports: {} };
  new Function('module', 'window', src)(m, undefined);
  return (CALC = m.exports);
}
const norm = v => salesCalc().norm(v);
const err = (msg, status = 403) => Object.assign(new Error(msg), { status });
const users = () => db.prepare('SELECT id, name, username, role, team, active FROM users').all();
const isMe = (u, name) => !!name && [norm(u.name), norm(u.username)].includes(norm(name));
export const SALES_SIDE = r => /^(sales|account_)/.test(r || '');
export const MKT_SIDE = r => /^mkt_/.test(r || '');

/** Ai được xem bảng hoa hồng Sales và xem tới đâu */
export function salesCommissionAccess(user, getKey) {
  const pol = salesCalc().policy(getKey('commissionPolicy'));
  if (user.role === 'accountant') return pol.accountantSees ? 'all' : 'none';
  if (user.role === 'admin') return pol.adminSees ? 'all' : 'none';
  if (user.role === 'bod') return 'all'; // V5.1: Ban giám đốc xem hoa hồng (cấp giám đốc)
  if (MKT_SIDE(user.role)) return 'none';
  if (SALES_SIDE(user.role)) return 'own';
  return 'none';
}

export function salesCommission(user, getKey, q = {}) {
  const lv = salesCommissionAccess(user, getKey);
  if (lv === 'none') throw err(user.role === 'admin' ? 'Theo quy định, hoa hồng của Sales chỉ Sales đó xem được (Quản trị chỉ cài chính sách).' : 'Không có quyền xem hoa hồng Sales.');
  const res = salesCalc().compute({ contracts: getKey('contracts') || [], receipts: getKey('receipts') || [], plan: getKey('salesPlan') || {}, policy: getKey('commissionPolicy') || {}, users: users(), payouts: getKey('commissionPayouts') || [], from: q.from || '', to: q.to || '' });
  let { rows, people } = res;
  if (lv === 'own') {
    const mine = r => (r.personId != null && String(r.personId) === String(user.id)) || isMe(user, r.person);
    rows = rows.filter(mine); people = people.filter(mine);
    // người khác trong cùng tháng KPI: không trả về; dòng GĐ không lộ tên Sales khác
    rows = rows.map(r => r.kind === 'Giám đốc' ? { ...r, sales: undefined } : r);
  }
  if (q.contractId) rows = rows.filter(r => String(r.contractId) === String(q.contractId));
  const totals = people.reduce((t, p) => { for (const k of ['base', 'planned', 'earned', 'earnedPeriod', 'paid', 'due']) t[k] += p[k] || 0; return t; }, { base: 0, planned: 0, earned: 0, earnedPeriod: 0, paid: 0, due: 0 });
  return { ok: true, level: lv, policy: res.policy, rows, people, totals };
}

/** KPI doanh số: Admin / Sales Director / Kế toán xem toàn công ty và từng nhân sự; Sales xem mục tiêu & kết quả của mình */
export function salesKpi(user, getKey, q = {}) {
  const year = /^\d{4}$/.test(q.year || '') ? q.year : String(new Date(Date.now() + 7 * 3600e3).getUTCFullYear());
  const k = salesCalc().kpi({ contracts: getKey('contracts') || [], receipts: getKey('receipts') || [], plan: getKey('salesPlan') || {}, policy: getKey('commissionPolicy') || {}, users: users(), year });
  const full = ['admin', 'bod', 'sales_director', 'accountant'].includes(user.role);
  if (full) return { ok: true, scope: 'all', ...k, breakdown: salesCalc().breakdown(getKey('salesPlan') || {}, year), mkt: salesCalc().mktTargets(getKey('salesPlan') || {}, year) };
  if (MKT_SIDE(user.role)) return { ok: true, scope: 'mkt', year, company: k.company, plan: { months: k.plan.months, kpi: k.plan.kpi, challengePct: k.plan.challengePct, mkt: k.plan.mkt }, mkt: salesCalc().mktTargets(getKey('salesPlan') || {}, year) };
  if (!SALES_SIDE(user.role)) throw err('Không có quyền xem KPI doanh số.');
  const me = k.people.filter(p => (p.userId != null && String(p.userId) === String(user.id)) || isMe(user, p.name));
  return { ok: true, scope: 'own', year, people: me, breakdown: salesCalc().breakdown(getKey('salesPlan') || {}, year, { id: user.id, name: me[0]?.name || user.name }), policy: k.policy, plan: { months: me[0]?.targets || [], kpi: me[0]?.target || 0 } };
}

/** Lọc kế hoạch doanh số gửi xuống trình duyệt: chỉ Admin / Sales Director / Kế toán thấy phân bổ của mọi người */
export function filterSalesPlan(plan, user) {
  if (!plan || typeof plan !== 'object' || ['admin', 'bod', 'sales_director', 'accountant'].includes(user.role)) return plan;
  const out = structuredClone(plan);
  for (const y of Object.values(out.years || {})) {
    if (!y || typeof y !== 'object') continue;
    y.people = (y.people || []).filter(p => (p.userId != null && String(p.userId) === String(user.id)) || isMe(user, p.name));
    if (!SALES_SIDE(user.role) && !MKT_SIDE(user.role)) { y.people = []; }
  }
  return out;
}
