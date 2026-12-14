// Kết nối Lark Open Platform: Lịch công ty, đơn nghỉ phép (Approval) và Lark Mail.
// Dùng tenant_access_token của ứng dụng nội bộ (Custom App). Quyền cần bật xem docs/HUONG-DAN-TICH-HOP.md
import { config } from './config.js';
import { serverUpdate } from './state.js';
import { audit } from './db.js';

const L = config.lark;
let tokenCache = { token: '', exp: 0 };
const nameCache = new Map();
export const larkState = { lastSync: null, lastError: '', events: 0, leaves: 0 };

export const larkEnabled = () => !!(L.appId && L.appSecret);

async function tenantToken() {
  if (tokenCache.token && Date.now() < tokenCache.exp - 60000) return tokenCache.token;
  const res = await fetch(`${L.domain}/open-apis/auth/v3/tenant_access_token/internal`, {
    method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ app_id: L.appId, app_secret: L.appSecret })
  });
  const j = await res.json();
  if (j.code !== 0) throw new Error('Lark từ chối App ID/Secret: ' + (j.msg || j.code));
  tokenCache = { token: j.tenant_access_token, exp: Date.now() + (j.expire || 7200) * 1000 };
  return tokenCache.token;
}

async function api(method, path, { query, body } = {}) {
  const t = await tenantToken();
  const url = new URL(L.domain + path);
  for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== '') url.searchParams.set(k, v);
  const res = await fetch(url, { method, headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json; charset=utf-8' }, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => ({ code: res.status, msg: 'Phản hồi không phải JSON' }));
  if (j.code !== 0) throw new Error(`Lark ${path}: ${j.msg || j.code}`);
  return j.data || {};
}

const pad = n => String(n).padStart(2, '0');
// Lịch hiển thị theo giờ Việt Nam
function vnParts(sec) {
  const d = new Date((Number(sec) + 7 * 3600) * 1000);
  return { date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` };
}

async function userName(id) {
  if (!id) return '';
  if (nameCache.has(id)) return nameCache.get(id);
  try {
    const d = await api('GET', `/open-apis/contact/v3/users/${encodeURIComponent(id)}`, { query: { user_id_type: 'user_id' } });
    nameCache.set(id, d.user?.name || id);
  } catch { nameCache.set(id, id); }
  return nameCache.get(id);
}

export async function fetchCalendarEvents(fromSec, toSec) {
  if (!L.calendarId) return [];
  const out = []; let page_token = '';
  for (let i = 0; i < 10; i++) {
    const d = await api('GET', `/open-apis/calendar/v4/calendars/${encodeURIComponent(L.calendarId)}/events`, { query: { start_time: String(fromSec), end_time: String(toSec), page_size: '500', page_token } });
    out.push(...(d.items || []));
    if (!d.has_more || !d.page_token) break; page_token = d.page_token;
  }
  return out.filter(e => e.status !== 'cancelled').map(e => {
    const s = e.start_time?.timestamp ? vnParts(e.start_time.timestamp) : { date: e.start_time?.date, time: '' };
    const en = e.end_time?.timestamp ? vnParts(Number(e.end_time.timestamp) - 1) : { date: e.end_time?.date || s.date, time: '' };
    return {
      id: 'lark_' + e.event_id, source: 'lark', title: e.summary || '(Không tiêu đề)', person: e.event_organizer?.display_name || 'Lark',
      category: /họp|meeting|gặp/i.test(e.summary || '') ? 'meeting' : 'work', start: s.date, end: en.date || s.date,
      time: e.start_time?.timestamp ? s.time : '', room: e.location?.name || '', detail: (e.description || '').slice(0, 1000)
    };
  });
}

export async function fetchLeaves(fromMs, toMs) {
  if (!L.leaveApprovalCode) return [];
  const codes = []; let page_token = '';
  for (let i = 0; i < 10; i++) {
    const d = await api('GET', '/open-apis/approval/v4/instances', { query: { approval_code: L.leaveApprovalCode, start_time: String(fromMs), end_time: String(toMs), page_size: '100', page_token } });
    codes.push(...(d.instance_code_list || []));
    if (!d.has_more || !d.page_token) break; page_token = d.page_token;
  }
  const out = [];
  for (const code of codes.slice(0, 300)) {
    try {
      const d = await api('GET', `/open-apis/approval/v4/instances/${encodeURIComponent(code)}`);
      if (d.status !== 'APPROVED' && d.status !== 'PENDING') continue;
      let start = '', end = '', reason = '';
      try {
        const form = JSON.parse(d.form || '[]');
        const walk = arr => arr.forEach(w => {
          const v = w.value;
          if (v && typeof v === 'object' && !Array.isArray(v) && (v.start || v.startTime)) { start = v.start || v.startTime; end = v.end || v.endTime || start; }
          if (/date/i.test(w.type || '') && typeof v === 'string' && !start) start = v;
          if (/textarea|reason/i.test((w.type || '') + (w.name || '')) && typeof v === 'string') reason = v;
          if (Array.isArray(w.children)) walk(w.children);
        });
        walk(form);
      } catch {}
      const toDate = x => typeof x === 'number' || /^\d+$/.test(String(x)) ? vnParts(Number(x) > 1e11 ? Number(x) / 1000 : Number(x)).date : String(x || '').slice(0, 10);
      const s = toDate(start || d.start_time), e = toDate(end || start || d.start_time);
      const who = d.user_id ? await userName(d.user_id) : '';
      out.push({ id: 'larkleave_' + code, source: 'lark', title: (d.status === 'PENDING' ? '[Chờ duyệt] ' : '') + 'Nghỉ phép' + (who ? ' – ' + who : ''), person: who || 'Nhân sự', category: 'leave', start: s, end: e || s, time: '', detail: reason.slice(0, 500) });
    } catch (e) { larkState.lastError = e.message; }
  }
  return out;
}

// Đồng bộ vào khoá v23Calendar dùng chung; giữ nguyên sự kiện tạo trong CRM
export async function syncCalendar() {
  if (!larkEnabled()) throw new Error('Chưa cấu hình LARK_APP_ID / LARK_APP_SECRET.');
  const now = Date.now();
  const from = now - 31 * 86400000, to = now + 92 * 86400000;
  const events = await fetchCalendarEvents(Math.floor(from / 1000), Math.floor(to / 1000));
  const leaves = await fetchLeaves(from, to);
  serverUpdate('v23Calendar', cur => {
    const local = (Array.isArray(cur) ? cur : []).filter(e => e?.source !== 'lark');
    return [...local, ...events, ...leaves];
  }, 'lark-sync');
  Object.assign(larkState, { lastSync: new Date().toISOString(), lastError: '', events: events.length, leaves: leaves.length });
  audit('lark-sync', 'v23Calendar', 'sync', '', `${events.length} sự kiện, ${leaves.length} đơn nghỉ`);
  return { events: events.length, leaves: leaves.length };
}

export async function createCalendarEvent(ev) {
  if (!L.calendarId) throw new Error('Chưa cấu hình LARK_CALENDAR_ID.');
  const toTs = (date, time) => String(Math.floor(new Date(`${date}T${time || '09:00'}:00+07:00`).getTime() / 1000));
  const allDay = !ev.time;
  const body = {
    summary: String(ev.title || '').slice(0, 200), description: String(ev.detail || '').slice(0, 2000),
    start_time: allDay ? { date: ev.start } : { timestamp: toTs(ev.start, ev.time), timezone: 'Asia/Ho_Chi_Minh' },
    end_time: allDay ? { date: ev.end || ev.start } : { timestamp: String(Number(toTs(ev.end || ev.start, ev.time)) + 3600), timezone: 'Asia/Ho_Chi_Minh' }
  };
  if (ev.room) body.location = { name: String(ev.room).slice(0, 200) };
  const d = await api('POST', `/open-apis/calendar/v4/calendars/${encodeURIComponent(L.calendarId)}/events`, { body });
  return d.event?.event_id;
}

// ===== Lark Mail (hộp thư dùng chung cấu hình ở LARK_MAILBOX) =====
export async function listMail(limit = 30) {
  if (!L.mailbox) throw new Error('Chưa cấu hình LARK_MAILBOX.');
  const mb = encodeURIComponent(L.mailbox);
  const d = await api('GET', `/open-apis/mail/v1/user_mailboxes/${mb}/messages`, { query: { folder_id: 'INBOX', page_size: String(Math.min(50, limit)) } });
  const ids = (d.items || []).slice(0, limit);
  const out = [];
  for (const id of ids) {
    try {
      const m = (await api('GET', `/open-apis/mail/v1/user_mailboxes/${mb}/messages/${encodeURIComponent(id)}`)).message || {};
      const dec = s => { try { return Buffer.from(String(s || ''), 'base64url').toString('utf8'); } catch { return ''; } };
      const html = dec(m.body_html), plain = dec(m.body_plain_text);
      const text = plain || html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
      const ms = Number(m.internal_date) || Date.now();
      const dt = new Date(ms + 7 * 3600000);
      out.push({ id: 'lark_' + id, larkId: id, source: 'lark', from: m.head_from?.name || m.head_from?.mail_address || '', email: m.head_from?.mail_address || '', subject: m.subject || '(Không tiêu đề)', date: `${pad(dt.getUTCDate())}/${pad(dt.getUTCMonth() + 1)}/${dt.getUTCFullYear()}`, body: text.slice(0, 20000), read: !String(m.message_state || '').includes('unread') });
    } catch (e) { larkState.lastError = e.message; }
  }
  return out;
}

export async function sendMail({ to, subject, body }) {
  if (!L.mailbox) throw new Error('Chưa cấu hình LARK_MAILBOX.');
  const list = String(to || '').split(/[,;\s]+/).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
  if (!list.length) throw new Error('Địa chỉ người nhận không hợp lệ.');
  const d = await api('POST', `/open-apis/mail/v1/user_mailboxes/${encodeURIComponent(L.mailbox)}/messages/send`, {
    body: { subject: String(subject || '').slice(0, 300), to: list.map(mail_address => ({ mail_address })), body_plain_text: String(body || '') }
  });
  return d.message_id || true;
}

let larkTimer = null;
// V3.7: có thể bật/tắt khi Admin lưu cấu hình Lark trong CRM (không cần khởi động lại)
export function startLarkScheduler() {
  if (larkTimer) { clearInterval(larkTimer); larkTimer = null; }
  if (!larkEnabled() || !(L.calendarId || L.leaveApprovalCode)) return;
  const run = () => syncCalendar().catch(e => { larkState.lastError = e.message; console.error('[lark]', e.message); });
  setTimeout(run, 5000).unref?.();
  larkTimer = setInterval(run, Math.max(2, L.syncMinutes || 10) * 60000);
  larkTimer.unref?.();
}
