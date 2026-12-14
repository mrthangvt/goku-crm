// Goku CRM V4.6 · Trợ lý nhắc việc hằng ngày (08:00 giờ Việt Nam):
//  - CĐT hẹn xác nhận hoá đơn nháp: nhắc trước 1 ngày, đúng ngày và khi quá hẹn
//  - Đợt thanh toán trong hợp đồng sắp đến hạn (≤ 3 ngày) hoặc đã quá hạn mà chưa lập phiếu thu
import { db } from './db.js';
import { getKey } from './state.js';
import { notifyUsers } from './push.js';

const vnNow = () => new Date(Date.now() + 7 * 3600e3);
const vnDay = (d = vnNow()) => d.toISOString().slice(0, 10);
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const fmt = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
const VND = n => Math.round(Number(n) || 0).toLocaleString('vi-VN') + ' đ';
const list = v => Array.isArray(v) ? v : [];
const norm = v => String(v ?? '').trim().toLowerCase();

export function runReminders(today = vnDay()) {
  const users = db.prepare('SELECT id, name, username, role FROM users WHERE active=1').all();
  const byRole = (...roles) => users.filter(u => roles.includes(u.role)).map(u => u.id);
  const byName = name => users.filter(u => name && [norm(u.name), norm(u.username)].includes(norm(name))).map(u => u.id);
  const contracts = list(getKey('contracts')), receipts = list(getKey('receipts'));
  let sent = 0;
  const send = (ids, payload) => { const uniq = [...new Set(ids.filter(Boolean))]; if (uniq.length) { notifyUsers(uniq, 'payment_due', payload, getKey); sent += uniq.length; } };
  // 1) hẹn xác nhận hoá đơn nháp
  for (const r of receipts) {
    if (r.status !== 'Chờ xác nhận' || r.step !== 'draft' || !r.invoiceConfirmDue) continue;
    const due = String(r.invoiceConfirmDue).slice(0, 10);
    if (due > addDays(today, 1)) continue;
    const c = contracts.find(x => String(x.id) === String(r.contractId)) || {};
    const when = due < today ? `đã quá hẹn từ ${fmt(due)}` : due === today ? 'hôm nay' : 'ngày mai';
    send([...byRole('project_admin', 'accountant'), r.createdById, ...byName(r.createdBy), ...byName(c.sales)], { title: '🧾 Nhắc xác nhận hoá đơn nháp', body: `${c.customer || r.payer || ''} hẹn xác nhận hoá đơn ${r.code || ''} ${when} (${VND(r.amount)}). Liên hệ CĐT để chốt hoá đơn.`, url: '/#receipts', tag: 'inv-confirm-' + r.id + '-' + today, ref: { type: 'receipt', id: r.id } });
  }
  // 2) đợt thanh toán sắp đến hạn / quá hạn mà chưa có phiếu thu
  for (const c of contracts) {
    if (c.status === 'Nháp' || c.status === 'Đã huỷ') continue;
    let paid = receipts.filter(r => String(r.contractId) === String(c.id) && r.status !== 'Đã huỷ').reduce((n, r) => n + Number(r.amount || 0), 0);
    for (const s of list(c.schedule)) {
      const amt = Math.round(Number(c.total || 0) * Number(s.percent || 0) / 100), cov = Math.min(amt, Math.max(0, paid)); paid -= cov;
      if (!s.due || cov >= amt - 1) continue;
      const due = String(s.due).slice(0, 10);
      if (due > addDays(today, 3)) continue;
      const late = due < today;
      // quá hạn: chỉ nhắc lại mỗi 3 ngày để không làm phiền
      if (late && Math.round((Date.parse(today) - Date.parse(due)) / 864e5) % 3 !== 0) continue;
      // V5.1: Sales được nhắc theo dõi công nợ riêng (server/contracts-v51.js) – chỉ khi Admin đã xác nhận hồ sơ hoàn thiện
      send([...byRole('project_admin')], { title: late ? '⚠ Đợt thanh toán quá hạn' : '📅 Sắp đến hạn thanh toán', body: `${c.code || ''} · ${c.customer || ''}: ${s.label || 'Đợt'} ${VND(amt - cov)} ${late ? 'quá hạn từ' : 'đến hạn'} ${fmt(due)}${s.condition ? ' · ' + s.condition : ''}. Lập hồ sơ / phiếu thu và nhắc khách.`, url: '/#contracts', tag: 'stage-' + c.id + '-' + s.id + '-' + today, ref: { type: 'contract', id: c.id } });
    }
  }
  return { ok: true, day: today, sent };
}

let lastDay = '';
export function startReminderScheduler() {
  if (process.env.REMINDERS_ENABLED === '0') return;
  const tick = () => {
    try {
      const now = vnNow(), day = vnDay(now);
      if (lastDay === day || now.toISOString().slice(11, 16) < (process.env.REMINDER_TIME || '08:00')) return;
      const last = db.prepare("SELECT v FROM settings WHERE k='reminders.lastDay'").get()?.v;
      lastDay = day; if (last === day) return;
      db.prepare("INSERT INTO settings(k,v,updated_by,updated_at) VALUES('reminders.lastDay',?,'scheduler',datetime('now')) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at").run(day);
      runReminders(day);
    } catch (e) { console.error('[reminders]', e.message); }
  };
  setInterval(tick, 5 * 60000).unref();
  setTimeout(tick, 20000).unref();
}
