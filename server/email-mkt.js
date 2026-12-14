// Goku CRM V4.7 · Email Marketing (Phòng Marketing)
// - Gửi từ tên miền phụ riêng (vd news.goku.agency) qua Brevo API (mặc định, gói miễn phí ~300 thư/ngày) hoặc SMTP bất kỳ (nodemailer).
// - Tuân thủ NĐ 91/2020: chỉ gửi người đã đồng ý; nhãn [QC] cho thư quảng cáo (Đ18); chân thư người quảng cáo đặt ngay trước
//   phần từ chối, phần từ chối ở cuối thư với 3 cách (web / trả lời thư / hotline) (Đ19–20); huỷ → dừng ngay + đúng 1 thư xác nhận;
//   tối đa 3 thư QC / địa chỉ / 24 giờ; chỉ gửi 7h–22h giờ Việt Nam.
// - Dữ liệu nằm trong bảng SQL riêng (em_*), không dùng khối kv dùng chung.
// - Đường dẫn công khai /e/* (mở, bấm, huỷ, xác nhận đăng ký) dùng mã ngẫu nhiên khó đoán, không cần đăng nhập.
import crypto from 'node:crypto';
import express from 'express';
import { db, audit } from './db.js';
import { config } from './config.js';
import { getKey } from './state.js';
import { getSecret, setSecret } from './settings.js';
import { makeScope } from './scope.js';
import { aiGenerate } from './ai.js';
import { notifyUsers } from './push.js';

// ---------------------------------------------------------------- Bảng dữ liệu
db.exec(`
CREATE TABLE IF NOT EXISTS em_subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT DEFAULT '', company TEXT DEFAULT '', services TEXT DEFAULT '', tags TEXT DEFAULT '[]', notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  source TEXT DEFAULT '', source_ref TEXT DEFAULT '',
  consent_by TEXT DEFAULT '', consent_at TEXT, consent_evidence TEXT DEFAULT '',
  token TEXT NOT NULL UNIQUE,
  optin_sent_at TEXT, confirmed_at TEXT,
  unsub_at TEXT, unsub_method TEXT DEFAULT '', unsub_confirm_at TEXT,
  bounce_count INTEGER NOT NULL DEFAULT 0, last_event TEXT DEFAULT '',
  created_by TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS em_sub_status ON em_subscribers(status);
CREATE TABLE IF NOT EXISTS em_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, kind TEXT DEFAULT 'care', subject TEXT DEFAULT '', preheader TEXT DEFAULT '', blocks TEXT NOT NULL DEFAULT '[]',
  builtin INTEGER NOT NULL DEFAULT 0, created_by TEXT DEFAULT '', updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS em_campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'care', subject TEXT DEFAULT '', preheader TEXT DEFAULT '', blocks TEXT NOT NULL DEFAULT '[]',
  template_id INTEGER, audience TEXT NOT NULL DEFAULT '{}', schedule_at TEXT,
  status TEXT NOT NULL DEFAULT 'draft', links TEXT DEFAULT '[]', utm TEXT DEFAULT '',
  created_by TEXT DEFAULT '', created_by_id INTEGER, submitted_at TEXT, approved_by TEXT DEFAULT '', approved_at TEXT, review_note TEXT DEFAULT '',
  started_at TEXT, finished_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, history TEXT DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS em_sends (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id INTEGER, subscriber_id INTEGER, email TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'campaign', promo INTEGER NOT NULL DEFAULT 0,
  token TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'queued', reason TEXT DEFAULT '', msg_id TEXT DEFAULT '',
  next_try_at TEXT, sent_at TEXT, opened_at TEXT, open_count INTEGER NOT NULL DEFAULT 0, clicked_at TEXT, click_count INTEGER NOT NULL DEFAULT 0,
  error TEXT DEFAULT '', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS em_sends_q ON em_sends(status, kind);
CREATE INDEX IF NOT EXISTS em_sends_sub ON em_sends(subscriber_id, sent_at);
CREATE INDEX IF NOT EXISTS em_sends_camp ON em_sends(campaign_id, status);
CREATE INDEX IF NOT EXISTS em_sends_msg ON em_sends(msg_id);
CREATE INDEX IF NOT EXISTS em_sends_sent ON em_sends(sent_at);
CREATE UNIQUE INDEX IF NOT EXISTS em_sends_once ON em_sends(campaign_id, subscriber_id) WHERE kind='campaign';
CREATE TABLE IF NOT EXISTS em_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL, type TEXT NOT NULL, send_id INTEGER, subscriber_id INTEGER, campaign_id INTEGER, data TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS em_events_sub ON em_events(subscriber_id, at);
CREATE INDEX IF NOT EXISTS em_events_camp ON em_events(campaign_id, type);
`);

// ---------------------------------------------------------------- Tiện ích chung
let fakeNow = null; // chỉ đặt được trong kiểm thử (EMAIL_TEST_CLOCK=1)
export const now = () => fakeNow ?? Date.now();
const iso = t => new Date(t ?? now()).toISOString();
const VN = 7 * 3600e3;
const vnHour = t => new Date((t ?? now()) + VN).getUTCHours();
const vnDayStart = t => { const d = new Date((t ?? now()) + VN); d.setUTCHours(0, 0, 0, 0); return d.getTime() - VN; };
const vnFmt = t => { const d = new Date(new Date(t).getTime() + VN), p = n => String(n).padStart(2, '0'); return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())} ngày ${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; };
export const inWindow = t => { const h = vnHour(t); return h >= 7 && h < 22; };
const tok = () => crypto.randomBytes(18).toString('base64url');
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
const clip = (s, n) => String(s ?? '').slice(0, n);
const J = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EMAIL_RE = /^[^@\s<>"'(),;:\\[\]]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/i;
export const normEmail = e => { const v = String(e ?? '').trim().replace(/^mailto:/i, '').toLowerCase(); return v.length <= 160 && EMAIL_RE.test(v) ? v : ''; };
const pub = () => (process.env.EMAIL_PUBLIC_URL || config.publicUrl).replace(/\/$/, '');
const BREVO = () => (process.env.BREVO_API_BASE || 'https://api.brevo.com').replace(/\/$/, '');
const TICK_MS = Number(process.env.EMAIL_TICK_MS) || 15000;
const E = () => config.email || {};

export const STATUS = { consented: 'Đã đồng ý', pending: 'Chưa xác nhận', unsubscribed: 'Đã huỷ', bounced: 'Thư lỗi', complained: 'Báo spam' };
export const TYPES = { promo: 'Quảng cáo', care: 'Chăm sóc khách hàng', notice: 'Thông báo dịch vụ' };
const CSTATUS = { draft: 'Nháp', pending: 'Chờ duyệt', approved: 'Đã duyệt · chờ gửi', sending: 'Đang gửi', paused: 'Tạm dừng', done: 'Đã gửi xong', rejected: 'Cần sửa', cancelled: 'Đã huỷ' };
const SOURCES = { paste: 'Dán danh sách', csv: 'Tệp CSV', excel: 'Tệp Excel', customer: 'Khách hàng CRM', contact: 'Người liên hệ CRM', lead: 'Lead CRM', optin: 'Tự xác nhận qua email', web: 'Form website' };
const FULL = ['admin', 'bod', 'mkt_lead'], STAFF = [...FULL, 'mkt_staff'];
const can = (u, lvl) => !!u && (lvl === 'admin' ? u.role === 'admin' : lvl === 'full' ? FULL.includes(u.role) : STAFF.includes(u.role));
function need(u, lvl) {
  if (can(u, lvl)) return;
  throw fail(lvl === 'admin' ? 'Chỉ Quản trị hệ thống cấu hình dịch vụ gửi email.' : lvl === 'full' ? 'Chỉ Trưởng phòng Marketing hoặc Admin được thực hiện thao tác này.' : 'Tài khoản không có quyền dùng Email Marketing.', 403);
}
function event(type, { send_id = null, subscriber_id = null, campaign_id = null, data = '' } = {}) {
  db.prepare('INSERT INTO em_events(at,type,send_id,subscriber_id,campaign_id,data) VALUES(?,?,?,?,?,?)').run(iso(), type, send_id, subscriber_id, campaign_id, clip(typeof data === 'string' ? data : JSON.stringify(data), 1000));
}
const subRow = id => db.prepare('SELECT * FROM em_subscribers WHERE id=?').get(Number(id));
const campRow = id => db.prepare('SELECT * FROM em_campaigns WHERE id=?').get(Number(id));
const subOut = s => s && ({ ...s, tags: J(s.tags, []), token: undefined, statusLabel: STATUS[s.status] || s.status, sourceLabel: SOURCES[s.source] || s.source });
function webhookSecret() { let s = getSecret('emailmkt.webhook'); if (!s) { s = tok(); setSecret('emailmkt.webhook', s); } return s; }

// ---------------------------------------------------------------- Chân thư & kiểm tra cấu hình
export function footerMissing() {
  const c = E(), miss = [];
  if (!c.companyName) miss.push('tên công ty'); if (!c.hotline) miss.push('hotline'); if (!(c.contactEmail || c.replyTo)) miss.push('email liên hệ');
  if (!c.address) miss.push('địa chỉ'); if (!c.fromEmail) miss.push('email người gửi');
  return miss;
}
function senderReady() {
  const c = E();
  if (c.provider === 'smtp') return !!(c.smtpHost && c.fromEmail);
  return !!(c.brevoApiKey && c.fromEmail);
}

// ---------------------------------------------------------------- Dựng HTML thư (bảng, CSS nội tuyến, 600px)
const NAVY = '#0f2a4a', BLUE = '#2269d9', INK = '#33415c', MUTED = '#6b7a93';
const FONT = "Arial,Helvetica,sans-serif";
const safeUrl = u => { const s = String(u ?? '').trim(); return /^https?:\/\/[^\s<>"']+$/i.test(s) ? s : /^(mailto|tel):[^\s<>"']+$/i.test(s) ? s : ''; };
const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'email';
export function withUtm(url, campaign) {
  if (!/^https?:/i.test(url) || !campaign) return url;
  try {
    const u = new URL(url);
    if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', 'email');
    if (!u.searchParams.has('utm_medium')) u.searchParams.set('utm_medium', 'email');
    if (!u.searchParams.has('utm_campaign')) u.searchParams.set('utm_campaign', campaign);
    return u.toString();
  } catch { return url; }
}
// Thay biến cá nhân hoá SAU khi đã escape + xử lý định dạng → tên khách không chèn được link / thẻ HTML
function vars(sub) {
  const ten = String(sub?.name || '').trim();
  return { ten: ten || 'Quý khách', cong_ty: String(sub?.company || '').trim() || 'Quý công ty', email: sub?.email || '', dich_vu: sub?.services || '' };
}
const fill = (html, v, escape = true) => html.replace(/\{\{\s*(ten|cong_ty|email|dich_vu)\s*\}\}/g, (m, k) => escape ? esc(v[k]) : v[k]);
function rich(text, ctx) {
  let t = esc(text);
  t = t.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/\[([^\]]{1,120})\]\((https?:\/\/[^\s)]+)\)/g, (m, lab, u) => { const href = ctx.link(u.replace(/&amp;/g, '&')); return href ? `<a href="${esc(href)}" style="color:${BLUE};text-decoration:underline">${lab}</a>` : lab; });
  return t.replace(/\r?\n/g, '<br>');
}
const td = (inner, pad = '8px 32px', extra = '') => `<tr><td style="padding:${pad};${extra}">${inner}</td></tr>`;
function blockHtml(b, ctx) {
  const t = b.type;
  if (t === 'heading') return td(`<h1 style="margin:0;font:700 ${b.size === 'sm' ? 20 : 26}px/1.3 ${FONT};color:${NAVY}">${rich(clip(b.text, 300), ctx)}</h1>`, '26px 32px 6px');
  if (t === 'text') return td(`<p style="margin:0;font:15px/1.65 ${FONT};color:${INK}">${rich(clip(b.text, 5000), ctx)}</p>`);
  if (t === 'image') {
    const src = safeUrl(b.src); if (!/^https?:/.test(src)) return '';
    const img = `<img src="${esc(src)}" width="536" alt="${esc(clip(b.alt, 200))}" style="display:block;width:100%;max-width:536px;height:auto;border:0;border-radius:10px">`;
    const href = b.href ? ctx.link(b.href) : '';
    return td(href ? `<a href="${esc(href)}" target="_blank">${img}</a>` : img, '12px 32px');
  }
  if (t === 'button') {
    const href = ctx.link(b.href); if (!href) return '';
    const color = /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : BLUE;
    return td(`<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="${b.align === 'left' ? 'left' : 'center'}" style="margin:0 auto"><tr><td bgcolor="${color}" style="border-radius:8px;background:${color}"><a href="${esc(href)}" target="_blank" style="display:inline-block;padding:13px 28px;font:700 15px/1.2 ${FONT};color:#ffffff;text-decoration:none;border-radius:8px">${esc(clip(b.label || 'Xem chi tiết', 80))}</a></td></tr></table>`, '16px 32px');
  }
  if (t === 'columns') {
    const src = safeUrl(b.src), href = b.href ? ctx.link(b.href) : '';
    const img = /^https?:/.test(src) ? `<img src="${esc(src)}" width="256" alt="${esc(clip(b.alt || b.title, 200))}" style="display:block;width:100%;max-width:256px;height:auto;border:0;border-radius:10px">` : '';
    return `<tr><td style="padding:12px 32px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
<td class="em-col" width="50%" valign="top" style="padding-right:12px">${href && img ? `<a href="${esc(href)}" target="_blank">${img}</a>` : img}</td>
<td class="em-col" width="50%" valign="top" style="padding-left:12px"><h3 style="margin:0 0 6px;font:700 17px/1.35 ${FONT};color:${NAVY}">${rich(clip(b.title, 200), ctx)}</h3><p style="margin:0;font:14px/1.6 ${FONT};color:${INK}">${rich(clip(b.text, 1500), ctx)}</p>${href && b.linkLabel ? `<p style="margin:10px 0 0"><a href="${esc(href)}" target="_blank" style="font:700 14px ${FONT};color:${BLUE};text-decoration:none">${esc(clip(b.linkLabel, 60))} →</a></p>` : ''}</td>
</tr></table></td></tr>`;
  }
  if (t === 'divider') return td(`<div style="border-top:1px solid #e3e8f0;height:1px;line-height:1px;font-size:1px">&nbsp;</div>`, '14px 32px');
  if (t === 'signature') return td(`<p style="margin:0;font:15px/1.6 ${FONT};color:${INK}">${rich(clip(b.text || 'Trân trọng,', 200), ctx)}<br><strong style="color:${NAVY}">${esc(clip(b.name, 120))}</strong>${b.title ? `<br><span style="color:${MUTED};font-size:13px">${esc(clip(b.title, 160))}</span>` : ''}${b.phone ? `<br><span style="color:${MUTED};font-size:13px">${esc(clip(b.phone, 60))}</span>` : ''}</p>`, '14px 32px 20px');
  return '';
}
export function cleanBlocks(list) {
  const out = [];
  for (const b of Array.isArray(list) ? list.slice(0, 60) : []) {
    if (!b || !['heading', 'text', 'image', 'button', 'columns', 'divider', 'signature'].includes(b.type)) continue;
    const o = { type: b.type };
    for (const k of ['text', 'src', 'alt', 'href', 'label', 'color', 'align', 'title', 'name', 'phone', 'size', 'linkLabel']) if (b[k] != null && b[k] !== '') o[k] = clip(b[k], k === 'text' ? 5000 : 600);
    out.push(o);
  }
  return out;
}
export function subjectFor(type, subject) {
  const s = String(subject || '').replace(/^\s*(\[(QC|AD)\]\s*)+/i, '').trim();
  return type === 'promo' ? '[QC] ' + s : s;
}
// Cảnh báo: thư Chăm sóc / Thông báo nhưng có nội dung giới thiệu sản phẩm → theo luật vẫn là quảng cáo
const PROMO_RE = /(giảm giá|ưu đãi|khuyến mãi|khuyến mại|voucher|mã giảm|giá chỉ|giá ưu|mua ngay|đặt ngay|đăng ký ngay|dùng thử|ra mắt|sản phẩm mới|công cụ mới|tính năng mới|gói dịch vụ|bảng giá|combo|\d+\s*%)/i;
export function warningsFor(c) {
  const w = [], txt = [c.subject, c.preheader, ...cleanBlocks(c.blocks).map(b => [b.text, b.title, b.label].join(' '))].join(' ');
  if (c.type !== 'promo' && PROMO_RE.test(txt)) w.push('Nội dung có dấu hiệu giới thiệu sản phẩm / dịch vụ (' + (txt.match(PROMO_RE) || [''])[0] + '). Theo NĐ 91/2020, thư như vậy là thư quảng cáo: nên chọn loại "Quảng cáo" (tự gắn nhãn [QC]).');
  if (!String(c.subject || '').trim()) w.push('Chưa có tiêu đề thư.');
  if (!cleanBlocks(c.blocks).length) w.push('Thư chưa có nội dung.');
  const miss = footerMissing(); if (miss.length) w.push('Chân thư còn thiếu: ' + miss.join(', ') + ' (Admin cài trong Email Marketing → Cài đặt gửi).');
  return w;
}

/** Dựng thư hoàn chỉnh. mode: 'preview' (không theo dõi) | 'send' (gắn mã theo dõi theo token). */
export function buildEmail({ type = 'care', subject = '', preheader = '', blocks = [], links = null, utm = '', sub = null, token = '', mode = 'preview' }) {
  const c = E(), base = pub(), v = vars(sub || { name: 'Anh Minh', company: 'Công ty ABC', email: 'khach@vidu.vn' });
  const collected = [];
  const ctx = {
    link(u) {
      const s = safeUrl(u); if (!s) return '';
      if (!/^https?:/i.test(s)) return s;
      const full = withUtm(s, utm);
      if (mode !== 'send' || !token) { if (!collected.includes(full)) collected.push(full); return full; }
      const i = (links || []).indexOf(full);
      return i >= 0 ? `${base}/e/c/${token}/${i}` : full;
    }
  };
  const body = cleanBlocks(blocks).map(b => blockHtml(b, ctx)).join('\n');
  const unsubUrl = token ? `${base}/e/u/${token}` : `${base}/e/u/xem-truoc`;
  const reply = c.replyTo || c.contactEmail || c.fromEmail || '';
  const company = c.companyName || 'Goku Agency';
  const info = [
    `<strong style="color:${NAVY}">${esc(company)}</strong>`,
    [c.hotline && `Hotline: <a href="tel:${esc(String(c.hotline).replace(/[^\d+]/g, ''))}" style="color:${MUTED}">${esc(c.hotline)}</a>`, (c.contactEmail || reply) && `Email: <a href="mailto:${esc(c.contactEmail || reply)}" style="color:${MUTED}">${esc(c.contactEmail || reply)}</a>`].filter(Boolean).join(' · '),
    c.address && `Địa chỉ: ${esc(c.address)}`,
    [c.website && `Website: <a href="${esc(safeUrl(c.website))}" style="color:${MUTED}">${esc(String(c.website).replace(/^https?:\/\//, ''))}</a>`, c.fanpage && `Fanpage: <a href="${esc(safeUrl(c.fanpage))}" style="color:${MUTED}">${esc(String(c.fanpage).replace(/^https?:\/\/(www\.)?/, ''))}</a>`].filter(Boolean).join(' · ')
  ].filter(Boolean).join('<br>');
  const pixel = mode === 'send' && token ? `<img src="${base}/e/o/${token}.gif" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;opacity:0">` : '';
  const subj = subjectFor(type, fill(subject, v, false));
  const pre = fill(esc(preheader || ''), v);
  const why = type === 'promo' ? 'đã đồng ý nhận thông tin, ưu đãi từ' : 'là khách hàng / đối tác của';
  const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>${esc(subj)}</title>
<style>body{margin:0;padding:0;background:#eef2f8}a{color:${BLUE}}@media only screen and (max-width:620px){.em-wrap{width:100%!important}.em-col{display:block!important;width:100%!important;padding:0 0 12px!important}}</style></head>
<body style="margin:0;padding:0;background:#eef2f8">${pixel}<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${pre}&#8203;</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#eef2f8"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" class="em-wrap" width="600" cellspacing="0" cellpadding="0" border="0" style="width:600px;max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td style="background:${NAVY};padding:18px 32px"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="padding-right:10px"><img src="${base}/icons/icon-192.png" width="34" height="34" alt="Goku" style="display:block;border:0;border-radius:8px"></td><td style="font:800 17px/1 ${FONT};color:#ffffff;letter-spacing:1.5px">GOKU<span style="color:#6fb1ff"> AGENCY</span></td></tr></table></td></tr>
${fill(body, v)}
<tr><td style="padding:10px 32px 0">&nbsp;</td></tr>
<tr><td data-em="advertiser" style="background:#f3f6fb;padding:20px 32px 12px;font:12px/1.7 ${FONT};color:${MUTED}">${info}</td></tr>
<tr><td data-em="unsubscribe" style="background:#f3f6fb;padding:4px 32px 22px;font:12px/1.7 ${FONT};color:${MUTED};border-top:1px solid #e3e8f0">Anh/chị nhận được thư này vì ${why} ${esc(company)}. Nếu không muốn nhận tiếp, anh/chị có thể từ chối bằng một trong 3 cách:
1) bấm <a href="${esc(unsubUrl)}" style="color:${BLUE};font-weight:700">Từ chối nhận thư</a>;
2) trả lời thư này${reply ? ` (tới <a href="mailto:${esc(reply)}?subject=HUY%20NHAN%20THU" style="color:${MUTED}">${esc(reply)}</a>)` : ''} với nội dung "HUỶ";
3) gọi hotline ${esc(c.hotline || '')}. Chúng tôi sẽ dừng gửi ngay khi nhận được yêu cầu.</td></tr>
</table></td></tr></table></body></html>`;
  const textBlocks = cleanBlocks(blocks).map(b => b.type === 'button' ? `${b.label || 'Xem chi tiết'}: ${ctx.link(b.href)}` : b.type === 'divider' ? '----' : b.type === 'columns' ? [b.title, b.text].filter(Boolean).join('\n') : b.type === 'signature' ? [b.text || 'Trân trọng,', b.name, b.title, b.phone].filter(Boolean).join('\n') : b.type === 'image' ? '' : String(b.text || '').replace(/\*\*/g, '').replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, (m, l, u) => `${l} (${ctx.link(u)})`)).filter(Boolean).join('\n\n');
  const text = fill(textBlocks, v, false) + `\n\n--\n${company}\nHotline: ${c.hotline || ''} · Email: ${c.contactEmail || reply}\nĐịa chỉ: ${c.address || ''}\nWebsite: ${c.website || ''}${c.fanpage ? ' · Fanpage: ' + c.fanpage : ''}\n\nTừ chối nhận thư: ${unsubUrl} · hoặc trả lời thư này với nội dung "HUỶ" · hoặc gọi hotline ${c.hotline || ''}.`;
  const headers = {};
  if (token) {
    headers['List-Unsubscribe'] = `<${unsubUrl}>` + (reply ? `, <mailto:${reply}?subject=unsubscribe>` : '');
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }
  return { subject: subj, html, text, headers, links: collected };
}

// Thư hệ thống (không quảng cáo): xin xác nhận đăng ký, xác nhận huỷ
function systemEmail(kind, sub, send) {
  const c = E(), company = c.companyName || 'Goku Agency', base = pub();
  const info = `${esc(company)}${c.hotline ? ' · Hotline ' + esc(c.hotline) : ''}${c.address ? '<br>' + esc(c.address) : ''}`;
  const wrap = (title, inner) => `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head><body style="margin:0;background:#eef2f8"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:600px;max-width:100%;background:#fff;border-radius:14px">
<tr><td style="padding:28px 32px;font:15px/1.65 ${FONT};color:${INK}">${inner}</td></tr><tr><td style="background:#f3f6fb;padding:16px 32px;font:12px/1.6 ${FONT};color:${MUTED};border-radius:0 0 14px 14px">${info}</td></tr></table></td></tr></table></body></html>`;
  const v = vars(sub);
  if (kind === 'optin') {
    const url = `${base}/e/s/${sub.token}`;
    const subject = `Xác nhận nhận email từ ${company}`;
    const html = wrap(subject, `<p style="margin:0 0 12px">Chào ${esc(v.ten)},</p><p style="margin:0 0 12px">${esc(company)} muốn tiếp tục gửi tới anh/chị email chăm sóc khách hàng và thông tin dịch vụ (tối đa vài thư mỗi tháng). Theo quy định, chúng tôi chỉ gửi khi anh/chị đồng ý.</p>
<p style="margin:18px 0"><a href="${url}" style="display:inline-block;background:${BLUE};color:#fff;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:8px">Tôi đồng ý nhận email</a></p>
<p style="margin:0;color:${MUTED};font-size:13px">Nếu không muốn nhận, anh/chị chỉ cần bỏ qua thư này – chúng tôi sẽ không gửi thư quảng cáo nào. Có thể từ chối hẳn tại <a href="${base}/e/u/${sub.token}" style="color:${MUTED}">đây</a>.</p>`);
    return { subject, html, text: `Chào ${v.ten},\n${company} xin phép gửi email chăm sóc khách hàng và thông tin dịch vụ. Đồng ý: ${url}\nKhông đồng ý: bỏ qua thư này.\n\n${company}`, headers: {} };
  }
  // unsub_confirm – đúng 1 thư, ghi thời điểm nhận yêu cầu, không quảng cáo
  const when = vnFmt(sub.unsub_at || iso());
  const subject = `Xác nhận từ chối nhận email – ${company}`;
  const html = wrap(subject, `<p style="margin:0 0 12px">Chào ${esc(v.ten)},</p><p style="margin:0 0 12px">${esc(company)} đã nhận yêu cầu từ chối nhận email của địa chỉ <strong>${esc(sub.email)}</strong> lúc <strong>${esc(when)}</strong> (giờ Việt Nam).</p><p style="margin:0">Chúng tôi đã dừng gửi email quảng cáo tới địa chỉ này kể từ thời điểm trên. Đây là thư xác nhận duy nhất, anh/chị không cần làm gì thêm.</p>`);
  return { subject, html, text: `Chào ${v.ten},\n${company} đã nhận yêu cầu từ chối nhận email của ${sub.email} lúc ${when} (giờ Việt Nam). Chúng tôi đã dừng gửi email quảng cáo tới địa chỉ này. Đây là thư xác nhận duy nhất.\n\n${company}`, headers: {} };
}

// ---------------------------------------------------------------- Dịch vụ gửi
let smtpCache = null;
async function smtpTransport() {
  const c = E(), key = [c.smtpHost, c.smtpPort, c.smtpSecure, c.smtpUser, c.smtpPass].join('|');
  if (smtpCache?.key === key) return smtpCache.t;
  let nm; try { nm = (await import('nodemailer')).default; } catch { throw new Error('Máy chủ chưa cài thư viện nodemailer (npm install nodemailer).'); }
  const t = nm.createTransport({ host: c.smtpHost, port: Number(c.smtpPort) || 587, secure: !!c.smtpSecure, auth: c.smtpUser ? { user: c.smtpUser, pass: c.smtpPass } : undefined, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000 });
  smtpCache = { key, t }; return t;
}
function brevoError(status, j) {
  const m = j?.message || j?.code || '';
  if (status === 401) return 'Brevo từ chối API key (401). Kiểm tra lại khoá trong Cài đặt gửi.';
  if (status === 402) return 'Tài khoản Brevo đã hết lượt gửi trong ngày / gói (402).';
  if (status === 400 && /sender/i.test(m)) return 'Email người gửi chưa được xác thực trên Brevo: ' + m;
  if (status === 429) return 'Brevo giới hạn tốc độ (429) – sẽ thử lại sau.';
  return `Brevo lỗi ${status}${m ? ': ' + m : ''}`;
}
async function deliver(to, toName, msg) {
  const c = E();
  if (!c.fromEmail) throw new Error('Chưa cài Email người gửi.');
  const replyTo = c.replyTo || c.contactEmail || '';
  if (c.provider === 'smtp') {
    if (!c.smtpHost) throw new Error('Chưa cài SMTP host.');
    const t = await smtpTransport();
    const r = await t.sendMail({ from: { name: c.fromName || 'Goku Agency', address: c.fromEmail }, to: toName ? { name: toName, address: to } : to, replyTo: replyTo || undefined, subject: msg.subject, html: msg.html, text: msg.text, headers: msg.headers });
    return { messageId: String(r.messageId || '') };
  }
  if (!c.brevoApiKey) throw new Error('Chưa nhập Brevo API key.');
  const body = { sender: { name: c.fromName || 'Goku Agency', email: c.fromEmail }, to: [{ email: to, ...(toName ? { name: clip(toName, 70) } : {}) }], subject: msg.subject, htmlContent: msg.html, textContent: msg.text, ...(replyTo ? { replyTo: { email: replyTo } } : {}), ...(Object.keys(msg.headers || {}).length ? { headers: msg.headers } : {}), ...(msg.tag ? { tags: [msg.tag] } : {}) };
  let r, j;
  try {
    r = await fetch(BREVO() + '/v3/smtp/email', { method: 'POST', headers: { 'api-key': c.brevoApiKey, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    j = await r.json().catch(() => ({}));
  } catch (e) { throw Object.assign(new Error('Không kết nối được Brevo: ' + (e.cause?.code || e.message)), { retry: true }); }
  if (!r.ok) throw Object.assign(new Error(brevoError(r.status, j)), { retry: r.status === 429 || r.status >= 500 });
  return { messageId: String(j.messageId || (j.messageIds || [])[0] || '') };
}
export async function checkConnection() {
  const c = E();
  if (c.provider === 'smtp') {
    if (!c.smtpHost) return { ok: false, error: 'Chưa cài SMTP host.' };
    try { await (await smtpTransport()).verify(); return { ok: true, provider: 'smtp', message: `Kết nối SMTP ${c.smtpHost}:${c.smtpPort || 587} thành công.` }; }
    catch (e) { return { ok: false, provider: 'smtp', error: 'SMTP lỗi: ' + e.message }; }
  }
  if (!c.brevoApiKey) return { ok: false, provider: 'brevo', error: 'Chưa nhập Brevo API key.' };
  try {
    const r = await fetch(BREVO() + '/v3/account', { headers: { 'api-key': c.brevoApiKey, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, provider: 'brevo', error: brevoError(r.status, j) };
    const plans = (j.plan || []).map(p => `${p.type}${p.credits != null ? ' · còn ' + p.credits + ' ' + (p.creditsType || 'lượt') : ''}`).join('; ');
    return { ok: true, provider: 'brevo', account: clip(j.companyName || j.email || '', 120), plan: plans, message: 'Kết nối Brevo thành công' + (j.email ? ' (' + j.email + ')' : '') + (plans ? ' · Gói: ' + plans : '') };
  } catch (e) { return { ok: false, provider: 'brevo', error: 'Không kết nối được Brevo: ' + (e.cause?.code || e.message) }; }
}

// ---------------------------------------------------------------- Hạn mức
export function usedToday() { return db.prepare("SELECT COUNT(*) n FROM em_sends WHERE status='sent' AND sent_at>=?").get(iso(vnDayStart())).n; }
const dailyLimit = () => Math.max(1, Number(E().dailyLimit) || 300);
function promoCount24h(subId) { return db.prepare("SELECT COUNT(*) n, MIN(sent_at) first FROM (SELECT sent_at FROM em_sends WHERE subscriber_id=? AND promo=1 AND status='sent' AND sent_at>? ORDER BY sent_at DESC LIMIT 3)").get(subId, iso(now() - 86400e3)); }

// ---------------------------------------------------------------- Người nhận
function hunterEmails() {
  const set = new Set();
  for (const q of ["SELECT email FROM hunt_signals WHERE email<>''", "SELECT email FROM hunt_developers WHERE email<>''"]) { try { for (const r of db.prepare(q).all()) { const e = normEmail(r.email); if (e) set.add(e); } } catch {} }
  return set;
}
const isHunterLead = l => !!l && (!!l.hunterRef || /AI Lead Hunter|AI Tìm khách/i.test(String(l.source || '')));
const arr = v => Array.isArray(v) ? v : [];
function crmRecord(type, id) {
  const key = { customer: 'customers', contact: 'contacts', lead: 'leads' }[type];
  if (!key) return null;
  return arr(getKey(key)).find(r => String(r.id) === String(id)) || null;
}
const cleanTags = t => [...new Set((Array.isArray(t) ? t : String(t || '').split(/[,;|]/)).map(x => clip(String(x).trim(), 40)).filter(Boolean))].slice(0, 20);

/** Nhập danh bạ. body: { rows:[{email,name,company,services,tags, ref:{type,id}}], status:'consented'|'pending', origin, consent:{confirmed, evidence}, tags } */
export function importSubscribers(user, body = {}) {
  need(user, 'full');
  const status = body.status === 'pending' ? 'pending' : 'consented';
  const consent = body.consent || {};
  if (status === 'consented' && consent.confirmed !== true) throw fail('Phải tick xác nhận "Khách đã đồng ý nhận email" trước khi nhập vào danh sách gửi. Chưa chắc chắn → chọn "Chưa xác nhận" để gửi thư xin xác nhận.');
  const origin = SOURCES[body.origin] ? body.origin : 'paste';
  const evidence = clip(consent.evidence, 500);
  if (status === 'consented' && evidence.trim().length < 5) throw fail('Ghi rõ bằng chứng / cách khách đồng ý (vd "Khách đồng ý khi ký HĐ số 12/2026", "Đăng ký tại sự kiện ngày …").');
  const rows = Array.isArray(body.rows) ? body.rows.slice(0, 5000) : [];
  if (!rows.length) throw fail('Danh sách trống.');
  const extraTags = cleanTags(body.tags);
  const hunter = hunterEmails();
  const out = { added: 0, updated: 0, skipped: [] };
  const t = iso();
  const seen = new Set();
  db.exec('BEGIN');
  try {
    for (const r0 of rows) {
      let r = { ...r0 }, src = origin, ref = '';
      if (r.ref && r.ref.type) {
        const rec = crmRecord(r.ref.type, r.ref.id);
        if (!rec) { out.skipped.push({ email: r.email || '', reason: 'Không tìm thấy bản ghi CRM' }); continue; }
        if (r.ref.type === 'lead' && isHunterLead(rec)) { out.skipped.push({ email: rec.email || '', reason: 'Dữ liệu từ AI Tìm khách hàng – không được dùng gửi email marketing' }); continue; }
        // lấy email / tên từ CRM trên máy chủ (không tin dữ liệu trình duyệt)
        r = { email: rec.email, name: r.name || rec.person || rec.contact || rec.name, company: r.company || rec.company || (r.ref.type === 'customer' ? rec.name : '') || '', services: r.services || rec.service || '', tags: r.tags };
        src = r0.ref.type; ref = r0.ref.type + ':' + r0.ref.id;
      }
      const email = normEmail(r.email);
      if (!email) { out.skipped.push({ email: clip(r.email, 160), reason: 'Email không hợp lệ' }); continue; }
      if (seen.has(email)) { out.skipped.push({ email, reason: 'Trùng trong danh sách nhập' }); continue; }
      seen.add(email);
      if (hunter.has(email)) { out.skipped.push({ email, reason: 'Email lấy từ AI Tìm khách hàng (bài đăng công khai) – không được dùng gửi email marketing' }); continue; }
      const tags = cleanTags([...cleanTags(r.tags), ...extraTags]);
      const cur = db.prepare('SELECT * FROM em_subscribers WHERE email=?').get(email);
      const proof = status === 'consented' ? `${evidence} · xác nhận bởi ${user.name} (${user.username}) lúc ${vnFmt(t)} · nguồn: ${SOURCES[src]}` : '';
      if (cur) {
        if (['unsubscribed', 'bounced', 'complained'].includes(cur.status)) { out.skipped.push({ email, reason: `Đang ở trạng thái "${STATUS[cur.status]}" – giữ nguyên để không gửi lại` }); continue; }
        const merged = cleanTags([...J(cur.tags, []), ...tags]);
        const up = status === 'consented' && cur.status === 'pending';
        db.prepare(`UPDATE em_subscribers SET name=COALESCE(NULLIF(?,''),name), company=COALESCE(NULLIF(?,''),company), services=COALESCE(NULLIF(?,''),services), tags=?, updated_at=?${up ? ", status='consented', consent_by=?, consent_at=?, consent_evidence=?, source=?, source_ref=COALESCE(NULLIF(?,''),source_ref)" : ''} WHERE id=?`)
          .run(clip(r.name, 120), clip(r.company, 160), clip(r.services, 200), JSON.stringify(merged), t, ...(up ? [user.username, t, proof, src, ref] : []), cur.id);
        if (up) event('consent', { subscriber_id: cur.id, data: proof });
        out.updated++; continue;
      }
      const ins = db.prepare('INSERT INTO em_subscribers(email,name,company,services,tags,status,source,source_ref,consent_by,consent_at,consent_evidence,token,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(email, clip(r.name, 120), clip(r.company, 160), clip(r.services, 200), JSON.stringify(tags), status, src, ref, status === 'consented' ? user.username : '', status === 'consented' ? t : null, proof, tok(), user.username, t, t);
      if (status === 'consented') event('consent', { subscriber_id: Number(ins.lastInsertRowid), data: proof });
      out.added++;
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  audit(user.username, 'email', 'import', origin, `+${out.added} ~${out.updated} x${out.skipped.length} (${status})`);
  return { ok: true, ...out };
}
export function listSubscribers(user, q = {}) {
  need(user, 'view');
  const where = [], args = [];
  if (STATUS[q.status]) { where.push('status=?'); args.push(q.status); }
  if (q.q) { where.push('(email LIKE ? OR name LIKE ? OR company LIKE ?)'); const s = '%' + clip(q.q, 80) + '%'; args.push(s, s, s); }
  if (q.tag) { where.push('tags LIKE ?'); args.push('%' + JSON.stringify(clip(q.tag, 40)) + '%'); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const limit = Math.min(500, Number(q.limit) || 100), offset = Math.max(0, Number(q.offset) || 0);
  const items = db.prepare(`SELECT * FROM em_subscribers ${w} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...args, limit, offset).map(subOut);
  const total = db.prepare(`SELECT COUNT(*) n FROM em_subscribers ${w}`).get(...args).n;
  const counts = Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM em_subscribers GROUP BY status').all().map(r => [r.status, r.n]));
  return { ok: true, items, total, counts };
}
export function allTags() {
  const m = {};
  for (const r of db.prepare("SELECT tags, status FROM em_subscribers").all()) for (const t of J(r.tags, [])) { m[t] = m[t] || { tag: t, total: 0, consented: 0 }; m[t].total++; if (r.status === 'consented') m[t].consented++; }
  return Object.values(m).sort((a, b) => b.total - a.total);
}
export function updateSubscriber(user, id, b = {}) {
  need(user, 'full');
  const s = subRow(id); if (!s) throw fail('Không tìm thấy người nhận.', 404);
  const t = iso();
  db.prepare("UPDATE em_subscribers SET name=?, company=?, services=?, tags=?, notes=?, updated_at=? WHERE id=?")
    .run(clip(b.name ?? s.name, 120), clip(b.company ?? s.company, 160), clip(b.services ?? s.services, 200), JSON.stringify(b.tags !== undefined ? cleanTags(b.tags) : J(s.tags, [])), clip(b.notes ?? s.notes, 1000), t, s.id);
  if (b.status && b.status !== s.status) {
    if (b.status === 'unsubscribed') unsubscribe(s, ['email', 'phone', 'manual'].includes(b.method) ? b.method : 'manual', user.username);
    else if (b.status === 'consented') {
      if (s.status !== 'pending') throw fail(`Địa chỉ đang "${STATUS[s.status]}" – không thể chuyển sang Đã đồng ý. Khách cần tự đăng ký lại (bấm link xác nhận).`);
      if (b.consent?.confirmed !== true || clip(b.consent?.evidence, 500).trim().length < 5) throw fail('Cần tick xác nhận khách đã đồng ý và ghi bằng chứng.');
      const proof = `${clip(b.consent.evidence, 500)} · xác nhận bởi ${user.name} (${user.username}) lúc ${vnFmt(t)}`;
      db.prepare("UPDATE em_subscribers SET status='consented', consent_by=?, consent_at=?, consent_evidence=? WHERE id=?").run(user.username, t, proof, s.id);
      event('consent', { subscriber_id: s.id, data: proof });
    } else throw fail('Không đổi trạng thái thủ công được (thư lỗi / báo spam do hệ thống ghi nhận).');
  }
  audit(user.username, 'email', 'subscriber-update', s.id, s.email);
  return { ok: true, item: subOut(subRow(s.id)) };
}
export function deleteSubscriber(user, id) {
  need(user, 'full');
  const s = subRow(id); if (!s) throw fail('Không tìm thấy người nhận.', 404);
  if (['unsubscribed', 'bounced', 'complained'].includes(s.status)) throw fail('Địa chỉ đã huỷ / lỗi / báo spam được giữ lại để chặn gửi lại – không xoá.');
  db.prepare("UPDATE em_sends SET status='skipped', reason='Người nhận đã bị xoá' WHERE subscriber_id=? AND status='queued'").run(s.id);
  db.prepare('DELETE FROM em_subscribers WHERE id=?').run(s.id);
  audit(user.username, 'email', 'subscriber-delete', s.id, s.email);
  return { ok: true };
}

/** Huỷ nhận thư: dừng ngay (huỷ mọi thư đang chờ) + xếp đúng 1 thư xác nhận. */
export function unsubscribe(s, method = 'web', by = '') {
  if (!s) return { ok: false };
  if (s.status === 'unsubscribed') return { ok: true, already: true, at: s.unsub_at };
  const t = iso();
  db.prepare("UPDATE em_subscribers SET status='unsubscribed', unsub_at=?, unsub_method=?, updated_at=? WHERE id=?").run(t, method, t, s.id);
  db.prepare("UPDATE em_sends SET status='skipped', reason='Người nhận đã từ chối nhận thư' WHERE subscriber_id=? AND status='queued' AND kind<>'unsub_confirm'").run(s.id);
  event('unsub', { subscriber_id: s.id, data: method + (by ? ' · ' + by : '') });
  if (!s.unsub_confirm_at && !db.prepare("SELECT 1 FROM em_sends WHERE subscriber_id=? AND kind='unsub_confirm'").get(s.id)) {
    db.prepare("INSERT INTO em_sends(campaign_id,subscriber_id,email,kind,token,status,created_at) VALUES(NULL,?,?,'unsub_confirm',?,'queued',?)").run(s.id, s.email, tok(), t);
    setImmediate(() => processSystem().catch(e => console.error('[email] xác nhận huỷ', e.message)));
  }
  audit(by || 'public', 'email', 'unsubscribe', s.id, `${s.email} · ${method}`);
  return { ok: true, at: t };
}
/** Gửi thư xin xác nhận (double opt-in) cho người "chưa xác nhận" – mỗi địa chỉ tối đa 1 lần / 30 ngày. */
export function queueOptin(user, body = {}) {
  need(user, 'full');
  const ids = Array.isArray(body.ids) ? body.ids.map(Number) : null;
  const rows = ids ? ids.map(subRow).filter(Boolean) : db.prepare("SELECT * FROM em_subscribers WHERE status='pending'").all();
  const t = iso(), cut = iso(now() - 30 * 86400e3);
  let queued = 0; const skipped = [];
  for (const s of rows) {
    if (s.status !== 'pending') { skipped.push({ email: s.email, reason: 'Không ở trạng thái Chưa xác nhận' }); continue; }
    if (s.optin_sent_at && s.optin_sent_at > cut) { skipped.push({ email: s.email, reason: 'Đã gửi thư xin xác nhận trong 30 ngày qua' }); continue; }
    db.prepare("INSERT INTO em_sends(campaign_id,subscriber_id,email,kind,token,status,created_at) VALUES(NULL,?,?,'optin',?,'queued',?)").run(s.id, s.email, tok(), t);
    db.prepare('UPDATE em_subscribers SET optin_sent_at=? WHERE id=?').run(t, s.id);
    queued++;
  }
  audit(user.username, 'email', 'optin', '', `${queued} thư`);
  setImmediate(() => processSystem().catch(() => {}));
  return { ok: true, queued, skipped };
}

// ---------------------------------------------------------------- Mẫu thư
const IMG = 'https://goku.agency/wp-content/uploads/';
const BUILTIN = [
  { name: 'Chăm sóc khách hàng cũ', kind: 'care', subject: '{{ten}} ơi, công trình của mình dạo này thế nào?', preheader: 'Goku gửi lời hỏi thăm và vài gợi ý giữ hình ảnh dự án luôn mới', blocks: [
    { type: 'heading', text: 'Cảm ơn {{ten}} đã đồng hành cùng Goku' },
    { type: 'text', text: 'Chào {{ten}},\n\nĐã một thời gian kể từ khi Goku thực hiện dự án cùng **{{cong_ty}}**. Cả đội vẫn nhớ những buổi chụp, quay thật vui và mong mọi thứ ở dự án đang tiến triển tốt.' },
    { type: 'text', text: 'Nếu bộ ảnh, phim hay Tour 360 cần cập nhật theo tiến độ mới, hoặc anh/chị cần bản xuất cho kênh khác (website, mạng xã hội, hồ sơ năng lực), cứ nhắn Goku – đội ngũ hỗ trợ khách cũ luôn ưu tiên xử lý nhanh.' },
    { type: 'button', label: 'Nhắn cho Goku', href: 'https://goku.agency/lien-he' },
    { type: 'divider' },
    { type: 'signature', text: 'Thân mến,', name: 'Đội ngũ chăm sóc khách hàng Goku', title: 'Goku Agency – Ảnh · Phim · Tour 360 · 3D' }] },
  { name: 'Giới thiệu công cụ mới', kind: 'promo', subject: 'Goku ra mắt công cụ mới: xem dự án 360° ngay trên điện thoại', preheader: 'Khách xem dự án mọi lúc, đội Sales có thêm công cụ chốt khách', blocks: [
    { type: 'heading', text: 'Công cụ mới cho dự án của {{cong_ty}}' },
    { type: 'text', text: 'Chào {{ten}},\n\nGoku vừa hoàn thiện **Maptour 360** – nền tảng xem dự án 360° trên bản đồ, chạy mượt trên điện thoại, gắn được bảng hàng, tiện ích và video.' },
    { type: 'columns', src: IMG + 'maptour-360.jpg', alt: 'Maptour 360', title: 'Xem dự án như đang đứng tại chỗ', text: 'Khách tự khám phá căn hộ mẫu, tiện ích, view thực tế. Sales gửi một đường link là đủ.', href: 'https://goku.agency/maptour-360', linkLabel: 'Xem demo' },
    { type: 'text', text: 'Khách hàng cũ của Goku được **dùng thử miễn phí 30 ngày** cho một dự án.' },
    { type: 'button', label: 'Đăng ký dùng thử', href: 'https://goku.agency/maptour-360' },
    { type: 'signature', text: 'Trân trọng,', name: 'Goku Agency', title: 'Phòng Marketing' }] },
  { name: 'Chúc mừng dịp lễ', kind: 'care', subject: 'Goku chúc {{ten}} và gia đình một mùa lễ an vui', preheader: 'Lời chúc từ cả đội ngũ Goku', blocks: [
    { type: 'heading', text: 'Chúc mừng năm mới!' },
    { type: 'text', text: 'Kính gửi {{ten}},\n\nNhân dịp năm mới, toàn thể đội ngũ Goku xin gửi lời cảm ơn chân thành vì {{cong_ty}} đã tin tưởng đồng hành trong năm qua. Kính chúc anh/chị và gia đình thật nhiều sức khoẻ, bình an và một năm mới thành công rực rỡ.' },
    { type: 'divider' },
    { type: 'text', text: 'Lịch nghỉ lễ: Goku nghỉ từ 27 Tết đến hết mùng 5. Các yêu cầu gấp vẫn được hỗ trợ qua hotline.' },
    { type: 'signature', text: 'Thân mến,', name: 'Đội ngũ Goku Agency', title: '' }] }
];
{
  if (!db.prepare('SELECT 1 FROM em_templates WHERE builtin=1').get()) {
    const t = iso();
    for (const b of BUILTIN) db.prepare('INSERT INTO em_templates(name,kind,subject,preheader,blocks,builtin,created_by,updated_at) VALUES(?,?,?,?,?,1,?,?)').run(b.name, b.kind, b.subject, b.preheader, JSON.stringify(b.blocks), 'Goku', t);
  }
}
const tplOut = r => r && ({ ...r, blocks: J(r.blocks, []), builtin: !!r.builtin });
function saveTemplate(user, id, b = {}) {
  need(user, 'view');
  const name = clip(b.name, 120).trim(); if (!name) throw fail('Đặt tên mẫu thư.');
  const kind = TYPES[b.kind] ? b.kind : 'care', blocks = JSON.stringify(cleanBlocks(b.blocks)), t = iso();
  if (id) {
    const cur = db.prepare('SELECT * FROM em_templates WHERE id=?').get(Number(id)); if (!cur) throw fail('Không tìm thấy mẫu.', 404);
    if (cur.builtin && !can(user, 'full')) throw fail('Mẫu dựng sẵn chỉ Trưởng phòng / Admin sửa được. Hãy "Nhân bản" để chỉnh.', 403);
    if (!cur.builtin && cur.created_by !== user.username && !can(user, 'full')) throw fail('Chỉ sửa được mẫu do mình tạo.', 403);
    db.prepare('UPDATE em_templates SET name=?, kind=?, subject=?, preheader=?, blocks=?, updated_at=? WHERE id=?').run(name, kind, clip(b.subject, 200), clip(b.preheader, 200), blocks, t, cur.id);
    return { ok: true, item: tplOut(db.prepare('SELECT * FROM em_templates WHERE id=?').get(cur.id)) };
  }
  const r = db.prepare('INSERT INTO em_templates(name,kind,subject,preheader,blocks,builtin,created_by,updated_at) VALUES(?,?,?,?,?,0,?,?)').run(name, kind, clip(b.subject, 200), clip(b.preheader, 200), blocks, user.username, t);
  return { ok: true, item: tplOut(db.prepare('SELECT * FROM em_templates WHERE id=?').get(Number(r.lastInsertRowid))) };
}

// ---------------------------------------------------------------- Chiến dịch
function audienceRows(aud = {}) {
  const tags = cleanTags(aud.tags);
  let rows = db.prepare("SELECT * FROM em_subscribers WHERE status='consented' ORDER BY id").all();
  if (Array.isArray(aud.ids) && aud.ids.length) { const ids = new Set(aud.ids.map(Number)); rows = rows.filter(r => ids.has(r.id)); }
  else if (!aud.all) rows = tags.length ? rows.filter(r => J(r.tags, []).some(t => tags.includes(t))) : [];
  return rows;
}
const cleanAudience = a => ({ all: !!a?.all, tags: cleanTags(a?.tags), ids: Array.isArray(a?.ids) ? a.ids.map(Number).filter(Number.isFinite).slice(0, 5000) : [] });
function campOut(c, full = false) {
  if (!c) return null;
  const st = db.prepare("SELECT COUNT(*) total, SUM(status='sent') sent, SUM(status='failed') failed, SUM(status='queued') queued, SUM(status='skipped') skipped, SUM(opened_at IS NOT NULL) opened, SUM(clicked_at IS NOT NULL) clicked FROM em_sends WHERE campaign_id=? AND kind='campaign'").get(c.id);
  const o = { ...c, blocks: J(c.blocks, []), audience: J(c.audience, {}), history: J(c.history, []), links: undefined, statusLabel: CSTATUS[c.status], typeLabel: TYPES[c.type], finalSubject: subjectFor(c.type, c.subject), stats: Object.fromEntries(Object.entries(st).map(([k, v]) => [k, v || 0])) };
  if (!full) { delete o.blocks; delete o.history; }
  return o;
}
const utmFor = c => slug(c.name) + '-' + c.id;
const hist = (c, by, text) => JSON.stringify([...J(c?.history, []), { at: iso(), by, text }].slice(-50));
function canEditCamp(user, c) { return can(user, 'full') || (c.created_by_id === user.id); }
function saveCampaign(user, id, b = {}) {
  need(user, 'view');
  const t = iso();
  const vals = {
    name: clip(b.name, 160).trim(), type: TYPES[b.type] ? b.type : 'care', subject: clip(String(b.subject || '').replace(/^\s*(\[(QC|AD)\]\s*)+/i, ''), 200), preheader: clip(b.preheader, 200),
    blocks: JSON.stringify(cleanBlocks(b.blocks)), audience: JSON.stringify(cleanAudience(b.audience)), template_id: Number(b.templateId) || null,
    schedule_at: b.scheduleAt && !isNaN(Date.parse(b.scheduleAt)) ? new Date(b.scheduleAt).toISOString() : null
  };
  if (!vals.name) throw fail('Đặt tên chiến dịch.');
  if (id) {
    const c = campRow(id); if (!c) throw fail('Không tìm thấy chiến dịch.', 404);
    if (!canEditCamp(user, c)) throw fail('Chỉ người soạn hoặc Trưởng phòng được sửa chiến dịch.', 403);
    if (['sending', 'paused', 'done', 'cancelled'].includes(c.status)) throw fail('Chiến dịch đã bắt đầu gửi – không sửa nội dung được.');
    // sửa sau khi gửi duyệt / đã duyệt → quay về Nháp, phải duyệt lại
    const back = ['pending', 'approved'].includes(c.status);
    db.prepare(`UPDATE em_campaigns SET name=?, type=?, subject=?, preheader=?, blocks=?, audience=?, template_id=?, schedule_at=?, updated_at=?, status=?, approved_by=CASE WHEN ? THEN '' ELSE approved_by END, history=? WHERE id=?`)
      .run(vals.name, vals.type, vals.subject, vals.preheader, vals.blocks, vals.audience, vals.template_id, vals.schedule_at, t, back || c.status === 'rejected' ? 'draft' : c.status, back ? 1 : 0, back ? hist(c, user.name, 'Sửa nội dung → cần duyệt lại') : c.history, c.id);
    return { ok: true, item: campOut(campRow(c.id), true), warnings: warningsFor({ ...vals, blocks: J(vals.blocks, []) }) };
  }
  const r = db.prepare('INSERT INTO em_campaigns(name,type,subject,preheader,blocks,audience,template_id,schedule_at,status,created_by,created_by_id,created_at,updated_at,history) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(vals.name, vals.type, vals.subject, vals.preheader, vals.blocks, vals.audience, vals.template_id, vals.schedule_at, 'draft', user.name, user.id, t, t, hist(null, user.name, 'Tạo chiến dịch'));
  audit(user.username, 'email', 'campaign-create', r.lastInsertRowid, vals.name);
  return { ok: true, item: campOut(campRow(Number(r.lastInsertRowid)), true), warnings: warningsFor({ ...vals, blocks: J(vals.blocks, []) }) };
}
function reviewers() { return db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('admin','mkt_lead')").all().map(r => r.id); }
function campaignAction(user, id, action, body = {}) {
  const c = campRow(id); if (!c) throw fail('Không tìm thấy chiến dịch.', 404);
  const t = iso(), set = (status, extra = {}, text = '') => {
    const cols = Object.keys(extra);
    db.prepare(`UPDATE em_campaigns SET status=?, updated_at=?, history=?${cols.map(k => `, ${k}=?`).join('')} WHERE id=?`).run(status, t, hist(c, user.name, text || CSTATUS[status]), ...cols.map(k => extra[k]), c.id);
  };
  if (action === 'submit') {
    need(user, 'view'); if (!canEditCamp(user, c)) throw fail('Chỉ người soạn gửi duyệt được.', 403);
    if (!['draft', 'rejected'].includes(c.status)) throw fail('Chiến dịch không ở trạng thái Nháp.');
    const w = warningsFor({ ...c, blocks: J(c.blocks, []) }).filter(x => /Chưa có|chưa có nội dung|Chân thư/.test(x));
    if (w.length) throw fail(w.join(' '));
    if (!audienceRows(J(c.audience, {})).length) throw fail('Danh sách nhận chưa có ai "Đã đồng ý". Chọn tag / danh sách khác.');
    set('pending', { submitted_at: t }, 'Gửi duyệt');
    try { notifyUsers(reviewers().filter(x => x !== user.id), 'approval', { title: 'Chiến dịch email chờ duyệt', body: `${user.name}: ${c.name}`, url: '/#marketing', tag: 'em-' + c.id }, getKey); } catch {}
  } else if (action === 'approve' || action === 'reject') {
    need(user, 'full');
    if (c.status !== 'pending') throw fail('Chiến dịch không ở trạng thái Chờ duyệt.');
    if (action === 'approve') {
      const miss = footerMissing(); if (miss.length) throw fail('Chưa đủ thông tin chân thư bắt buộc (NĐ 91/2020 Điều 19): ' + miss.join(', ') + '.');
      if (!senderReady()) throw fail('Chưa cấu hình dịch vụ gửi (Brevo API key / SMTP và email người gửi).');
      set('approved', { approved_by: user.name, approved_at: t, review_note: clip(body.note, 500) }, 'Duyệt' + (body.note ? ': ' + clip(body.note, 200) : ''));
    } else {
      if (!String(body.note || '').trim()) throw fail('Ghi lý do cần sửa để người soạn biết.');
      set('rejected', { review_note: clip(body.note, 500) }, 'Yêu cầu sửa: ' + clip(body.note, 200));
    }
    try { if (c.created_by_id && c.created_by_id !== user.id) notifyUsers([c.created_by_id], 'approval', { title: action === 'approve' ? 'Chiến dịch email đã được duyệt' : 'Chiến dịch email cần sửa', body: c.name + (body.note ? ' · ' + clip(body.note, 120) : ''), url: '/#marketing', tag: 'em-' + c.id }, getKey); } catch {}
  } else if (action === 'pause') { need(user, 'full'); if (!['sending', 'approved'].includes(c.status)) throw fail('Chỉ tạm dừng được chiến dịch đang gửi / chờ gửi.'); set('paused', {}, 'Tạm dừng'); }
  else if (action === 'resume') { need(user, 'full'); if (c.status !== 'paused') throw fail('Chiến dịch không tạm dừng.'); set(c.started_at ? 'sending' : 'approved', {}, 'Tiếp tục gửi'); }
  else if (action === 'cancel') {
    need(user, 'full'); if (['done', 'cancelled'].includes(c.status)) throw fail('Chiến dịch đã kết thúc.');
    set('cancelled', { finished_at: t }, 'Huỷ chiến dịch');
    db.prepare("UPDATE em_sends SET status='skipped', reason='Chiến dịch bị huỷ' WHERE campaign_id=? AND status='queued'").run(c.id);
  } else throw fail('Thao tác không hợp lệ.');
  audit(user.username, 'email', 'campaign-' + action, c.id, c.name);
  return { ok: true, item: campOut(campRow(c.id), true) };
}
async function testSend(user, id, body = {}) {
  need(user, 'view');
  const to = normEmail(user.email);
  if (!to) throw fail('Tài khoản của anh/chị chưa có email. Vào Cấu hình → Tài khoản để thêm email rồi gửi thử.');
  const c = id ? campRow(id) : null; if (id && !c) throw fail('Không tìm thấy chiến dịch.', 404);
  const src = c ? { ...c, blocks: J(c.blocks, []) } : { type: TYPES[body.type] ? body.type : 'care', subject: body.subject, preheader: body.preheader, blocks: body.blocks, name: 'thu-nghiem' };
  const utm = c ? utmFor(c) : '';
  const links = buildEmail({ ...src, utm }).links;
  // chiến dịch chưa gửi: lưu danh sách link để link bấm trong thư thử hoạt động (gửi thật sẽ dựng lại y hệt)
  if (c && !c.started_at) db.prepare('UPDATE em_campaigns SET links=?, utm=? WHERE id=?').run(JSON.stringify(links), utm, c.id);
  const sendTok = tok();
  const msg = buildEmail({ ...src, utm, links, token: sendTok, mode: 'send', sub: { name: user.name, company: 'Goku (thư thử)', email: to } });
  msg.subject = '[Thử] ' + msg.subject;
  if (usedToday() >= dailyLimit()) throw fail(`Đã dùng hết hạn mức ${dailyLimit()} thư hôm nay.`);
  const r = db.prepare("INSERT INTO em_sends(campaign_id,subscriber_id,email,kind,token,status,created_at) VALUES(?,NULL,?,'test',?,'queued',?)").run(c?.id ?? null, to, sendTok, iso());
  const sid = Number(r.lastInsertRowid);
  try {
    const d = await deliver(to, user.name, { ...msg, tag: 'test' });
    db.prepare("UPDATE em_sends SET status='sent', sent_at=?, msg_id=? WHERE id=?").run(iso(), d.messageId, sid);
  } catch (e) { db.prepare("UPDATE em_sends SET status='failed', error=? WHERE id=?").run(clip(e.message, 500), sid); throw fail('Gửi thử thất bại: ' + e.message); }
  audit(user.username, 'email', 'test', c?.id || '', to);
  return { ok: true, to, subject: msg.subject };
}

// ---------------------------------------------------------------- Tiến trình gửi nền
function activate() {
  const t = iso();
  for (const c of db.prepare("SELECT * FROM em_campaigns WHERE status='approved' AND (schedule_at IS NULL OR schedule_at<=?)").all(t)) {
    const rows = audienceRows(J(c.audience, {}));
    const utm = utmFor(c);
    const links = buildEmail({ ...c, blocks: J(c.blocks, []), utm }).links;
    db.exec('BEGIN');
    try {
      const ins = db.prepare("INSERT OR IGNORE INTO em_sends(campaign_id,subscriber_id,email,kind,promo,token,status,created_at) VALUES(?,?,?,'campaign',?,?,'queued',?)");
      for (const s of rows) ins.run(c.id, s.id, s.email, c.type === 'promo' ? 1 : 0, tok(), t);
      db.prepare("UPDATE em_campaigns SET status='sending', started_at=?, links=?, utm=?, updated_at=? WHERE id=?").run(t, JSON.stringify(links), utm, t, c.id);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
}
async function sendRow(row, msg, sub) {
  try {
    const d = await deliver(row.email, sub?.name || '', msg);
    db.prepare("UPDATE em_sends SET status='sent', sent_at=?, msg_id=?, error='' WHERE id=?").run(iso(), d.messageId, row.id);
    event('sent', { send_id: row.id, subscriber_id: row.subscriber_id, campaign_id: row.campaign_id });
    return true;
  } catch (e) {
    if (e.retry) { db.prepare("UPDATE em_sends SET next_try_at=?, error=? WHERE id=?").run(iso(now() + 10 * 60e3), clip(e.message, 500), row.id); return false; }
    db.prepare("UPDATE em_sends SET status='failed', error=? WHERE id=?").run(clip(e.message, 500), row.id);
    event('failed', { send_id: row.id, subscriber_id: row.subscriber_id, campaign_id: row.campaign_id, data: e.message });
    return false;
  }
}
let sysRun = null;
/** Thư hệ thống (xác nhận huỷ, xin xác nhận đăng ký): không phải quảng cáo → không giới hạn khung giờ.
 *  V5.22: nếu đang có lượt gửi chạy (vd setImmediate sau khi xếp hàng) thì CHỜ lượt đó xong thay vì trả 0 ngay,
 *  để "Chạy gửi" / worker luôn thấy kết quả nhất quán (trước đây test email-mkt-v47 lỗi ngẫu nhiên vì tranh chấp này). */
export function processSystem() {
  if (sysRun) return sysRun;
  sysRun = processSystemOnce().finally(() => { sysRun = null; });
  return sysRun;
}
async function processSystemOnce() {
  let n = 0;
  {
    const rows = db.prepare("SELECT * FROM em_sends WHERE status='queued' AND kind IN ('unsub_confirm','optin') AND (next_try_at IS NULL OR next_try_at<=?) ORDER BY id LIMIT 50").all(iso());
    for (const row of rows) {
      const sub = subRow(row.subscriber_id);
      if (!sub) { db.prepare("UPDATE em_sends SET status='skipped', reason='Không còn người nhận' WHERE id=?").run(row.id); continue; }
      if (row.kind === 'optin' && sub.status !== 'pending') { db.prepare("UPDATE em_sends SET status='skipped', reason=? WHERE id=?").run('Trạng thái đã đổi: ' + STATUS[sub.status], row.id); continue; }
      // xin xác nhận tính vào hạn mức ngày; thư xác nhận huỷ luôn được gửi (nghĩa vụ pháp lý)
      if (row.kind === 'optin' && usedToday() >= dailyLimit()) break;
      if (!senderReady()) break;
      const ok = await sendRow(row, { ...systemEmail(row.kind, sub, row), tag: row.kind }, sub);
      if (ok && row.kind === 'unsub_confirm') db.prepare('UPDATE em_subscribers SET unsub_confirm_at=? WHERE id=?').run(iso(), sub.id);
      if (ok) n++;
    }
  }
  return n;
}
let busy = false, lastTick = null;
export async function tick(batch) {
  if (busy) return { ok: true, busy: true };
  busy = true;
  const out = { ok: true, sent: 0, deferred: 0, skipped: 0, failed: 0, window: inWindow(), system: 0 };
  try {
    out.system = await processSystem();
    activate();
    if (!out.window) { out.note = 'Ngoài khung giờ gửi 7h–22h (giờ Việt Nam).'; return out; }
    if (!senderReady()) { out.note = 'Chưa cấu hình dịch vụ gửi.'; return out; }
    let left = dailyLimit() - usedToday();
    const size = Math.max(1, Math.min(batch || Math.ceil((Number(E().perMinute) || 30) * TICK_MS / 60000), 600));
    const rows = db.prepare("SELECT s.* FROM em_sends s JOIN em_campaigns c ON c.id=s.campaign_id WHERE s.kind='campaign' AND s.status='queued' AND c.status='sending' AND (s.next_try_at IS NULL OR s.next_try_at<=?) ORDER BY s.id LIMIT ?").all(iso(), size);
    const cache = new Map();
    for (const row of rows) {
      if (left <= 0) { out.note = `Đã chạm hạn mức ${dailyLimit()} thư / ngày – gửi tiếp vào ngày mai.`; break; }
      if (!inWindow()) break;
      const sub = subRow(row.subscriber_id);
      if (!sub || sub.status !== 'consented') { db.prepare("UPDATE em_sends SET status='skipped', reason=? WHERE id=?").run(sub ? 'Trạng thái: ' + STATUS[sub.status] : 'Không còn người nhận', row.id); out.skipped++; continue; }
      if (row.promo) {
        const p = promoCount24h(sub.id);
        if (p.n >= 3) { db.prepare('UPDATE em_sends SET next_try_at=?, reason=? WHERE id=?').run(iso(Date.parse(p.first) + 86400e3 + 60e3), 'Đã nhận 3 thư quảng cáo trong 24 giờ – hoãn', row.id); out.deferred++; continue; }
      }
      let c = cache.get(row.campaign_id); if (!c) { c = campRow(row.campaign_id); c.blocksA = J(c.blocks, []); c.linksA = J(c.links, []); cache.set(c.id, c); }
      const msg = buildEmail({ type: c.type, subject: c.subject, preheader: c.preheader, blocks: c.blocksA, links: c.linksA, utm: c.utm, sub, token: row.token, mode: 'send' });
      if (await sendRow(row, { ...msg, tag: 'c' + c.id }, sub)) { out.sent++; left--; } else out.failed++;
    }
    const t = iso();
    for (const c of db.prepare("SELECT id FROM em_campaigns WHERE status='sending'").all())
      if (!db.prepare("SELECT 1 FROM em_sends WHERE campaign_id=? AND kind='campaign' AND status='queued'").get(c.id)) db.prepare("UPDATE em_campaigns SET status='done', finished_at=?, updated_at=? WHERE id=?").run(t, t, c.id);
  } catch (e) { out.ok = false; out.error = e.message; console.error('[email worker]', e.message); }
  finally { busy = false; lastTick = { at: iso(), ...out }; }
  return out;
}
let timer = null;
export function startWorker() {
  if (timer || process.env.EMAIL_WORKER === '0') return;
  // khởi động lại máy chủ: hàng đợi nằm trong SQLite nên gửi tiếp từ chỗ dở
  timer = setInterval(() => { tick().catch(() => {}); }, TICK_MS); timer.unref();
  setTimeout(() => tick().catch(() => {}), 3000).unref();
}

// ---------------------------------------------------------------- Theo dõi & webhook
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
const sendByToken = t => /^[A-Za-z0-9_-]{16,64}$/.test(String(t || '')) ? db.prepare('SELECT * FROM em_sends WHERE token=?').get(String(t)) : null;
function recordOpen(s) {
  if (!s) return;
  db.prepare('UPDATE em_sends SET open_count=open_count+1, opened_at=COALESCE(opened_at,?) WHERE id=?').run(iso(), s.id);
  if (!s.opened_at) event('open', { send_id: s.id, subscriber_id: s.subscriber_id, campaign_id: s.campaign_id });
}
function handleWebhook(body) {
  const items = Array.isArray(body) ? body : [body];
  let n = 0;
  for (const ev of items.slice(0, 500)) {
    const type = String(ev?.event || '').toLowerCase();
    const email = normEmail(ev?.email);
    const mid = String(ev?.['message-id'] || ev?.messageId || '');
    const send = mid ? db.prepare('SELECT * FROM em_sends WHERE msg_id=?').get(mid) : null;
    const sub = send?.subscriber_id ? subRow(send.subscriber_id) : email ? db.prepare('SELECT * FROM em_subscribers WHERE email=?').get(email) : null;
    const ctx = { send_id: send?.id ?? null, subscriber_id: sub?.id ?? null, campaign_id: send?.campaign_id ?? null, data: clip(ev?.reason || type, 300) };
    const t = iso();
    if (['hard_bounce', 'invalid_email', 'blocked', 'error'].includes(type)) {
      if (send) db.prepare("UPDATE em_sends SET status='failed', error=? WHERE id=?").run(clip(type + (ev?.reason ? ': ' + ev.reason : ''), 500), send.id);
      if (sub && !['unsubscribed', 'complained'].includes(sub.status)) db.prepare("UPDATE em_subscribers SET status='bounced', bounce_count=bounce_count+1, last_event=?, updated_at=? WHERE id=?").run(type, t, sub.id);
      if (sub) db.prepare("UPDATE em_sends SET status='skipped', reason='Thư lỗi (bounce)' WHERE subscriber_id=? AND status='queued' AND kind<>'unsub_confirm'").run(sub.id);
      event('bounce', ctx); n++;
    } else if (type === 'soft_bounce' || type === 'deferred') {
      if (sub) {
        db.prepare('UPDATE em_subscribers SET bounce_count=bounce_count+1, last_event=?, updated_at=? WHERE id=?').run(type, t, sub.id);
        if (sub.bounce_count + 1 >= 3 && sub.status === 'consented') db.prepare("UPDATE em_subscribers SET status='bounced' WHERE id=?").run(sub.id);
      }
      event('soft_bounce', ctx); n++;
    } else if (type === 'spam' || type === 'complaint') {
      if (sub) { db.prepare("UPDATE em_subscribers SET status='complained', last_event=?, updated_at=? WHERE id=?").run(type, t, sub.id); db.prepare("UPDATE em_sends SET status='skipped', reason='Bị báo spam' WHERE subscriber_id=? AND status='queued' AND kind<>'unsub_confirm'").run(sub.id); }
      event('spam', ctx); n++;
    } else if (type === 'unsubscribed' || type === 'unsubscribe') {
      if (sub) unsubscribe(sub, 'brevo', 'brevo');
      n++;
    } else if (type === 'delivered' && send) { event('delivered', ctx); n++; }
  }
  return n;
}

// Lead phát sinh: Lead tạo sau khi gửi, có email trùng người nhận đã bấm / nhận, hoặc gắn chiến dịch / UTM
function leadsFor(c) {
  if (!c.started_at) return [];
  const emails = new Set(db.prepare("SELECT email FROM em_sends WHERE campaign_id=? AND kind='campaign' AND status='sent'").all(c.id).map(r => r.email.toLowerCase()));
  const from = c.started_at.slice(0, 10), utm = c.utm || '';
  return arr(getKey('leads')).filter(l => {
    const d = String(l.created || l.createdAt || '').slice(0, 10);
    if (d && d < from) return false;
    const camp = String(l.campaign || '') + ' ' + String(l.utm_campaign || l.utmCampaign || '') + ' ' + String(l.sourceUrl || '');
    return (utm && camp.includes(utm)) || (l.email && emails.has(String(l.email).trim().toLowerCase()) && /email/i.test(String(l.source || '') + camp));
  }).map(l => ({ id: l.id, name: l.name, email: l.email, source: l.source, campaign: l.campaign, created: l.created || l.createdAt }));
}
function report(user, id) {
  need(user, 'view');
  const c = campRow(id); if (!c) throw fail('Không tìm thấy chiến dịch.', 404);
  const o = campOut(c, true);
  const ev = Object.fromEntries(db.prepare('SELECT type, COUNT(DISTINCT subscriber_id) n FROM em_events WHERE campaign_id=? GROUP BY type').all(c.id).map(r => [r.type, r.n]));
  const unsub = db.prepare("SELECT COUNT(*) n FROM em_events e WHERE e.type='unsub' AND e.subscriber_id IN (SELECT subscriber_id FROM em_sends WHERE campaign_id=? AND kind='campaign' AND status='sent') AND e.at>=?").get(c.id, c.started_at || '9').n;
  const links = J(c.links, []);
  const clicksByLink = links.map((url, i) => ({ url, clicks: db.prepare("SELECT COUNT(*) n FROM em_events WHERE campaign_id=? AND type='click' AND data=?").get(c.id, String(i)).n }));
  const leads = leadsFor(c);
  const s = o.stats;
  return { ok: true, campaign: o, report: { ...s, delivered: s.sent, bounced: ev.bounce || 0, spam: ev.spam || 0, unsubscribed: unsub, leads: leads.length, openRate: s.sent ? s.opened / s.sent : 0, clickRate: s.sent ? s.clicked / s.sent : 0 }, links: clicksByLink, leads, warnings: warningsFor(o) };
}
function recipients(user, id, q = {}) {
  need(user, 'view');
  const where = ['s.campaign_id=?', "s.kind='campaign'"], args = [Number(id)];
  if (['queued', 'sent', 'failed', 'skipped'].includes(q.status)) { where.push('s.status=?'); args.push(q.status); }
  if (q.filter === 'opened') where.push('s.opened_at IS NOT NULL'); if (q.filter === 'clicked') where.push('s.clicked_at IS NOT NULL');
  const rows = db.prepare(`SELECT s.id, s.email, s.status, s.reason, s.error, s.sent_at, s.opened_at, s.open_count, s.clicked_at, s.click_count, s.next_try_at, m.name, m.company, m.status sub_status FROM em_sends s LEFT JOIN em_subscribers m ON m.id=s.subscriber_id WHERE ${where.join(' AND ')} ORDER BY s.id LIMIT 1000`).all(...args);
  return { ok: true, items: rows.map(r => ({ ...r, subStatusLabel: STATUS[r.sub_status] || '' })) };
}
/** Lịch sử email theo địa chỉ (hiển thị trong thẻ khách hàng). */
function historyFor(emails) {
  const list = [...new Set(emails.map(normEmail).filter(Boolean))].slice(0, 20);
  if (!list.length) return [];
  const ph = list.map(() => '?').join(',');
  const subs = db.prepare(`SELECT * FROM em_subscribers WHERE email IN (${ph})`).all(...list);
  const sends = db.prepare(`SELECT s.id, s.email, s.kind, s.status, s.sent_at, s.opened_at, s.clicked_at, s.click_count, s.created_at, c.name campaign, c.type, c.subject FROM em_sends s LEFT JOIN em_campaigns c ON c.id=s.campaign_id WHERE s.email IN (${ph}) AND s.kind<>'test' ORDER BY s.id DESC LIMIT 60`).all(...list);
  return { subscribers: subs.map(s => ({ email: s.email, status: s.status, statusLabel: STATUS[s.status], consentAt: s.consent_at, unsubAt: s.unsub_at, source: SOURCES[s.source] || s.source })), sends: sends.map(s => ({ ...s, subject: s.kind === 'campaign' ? subjectFor(s.type, s.subject) : s.kind === 'optin' ? 'Thư xin xác nhận nhận email' : s.kind === 'unsub_confirm' ? 'Thư xác nhận huỷ nhận email' : s.subject })) };
}
function customerHistory(user, q) {
  let emails = [];
  if (q.customerId != null && q.customerId !== '') {
    const id = String(q.customerId);
    if (!can(user, 'view')) {
      const sc = makeScope(user, getKey);
      if (sc.level('customers') === 'none' || !sc.visibleRows('customers').some(r => String(r.id) === id)) throw fail('Không có quyền xem khách hàng này.', 403);
    }
    const cust = arr(getKey('customers')).find(r => String(r.id) === id);
    if (!cust) throw fail('Không tìm thấy khách hàng.', 404);
    emails = [cust.email, ...arr(getKey('contacts')).filter(x => String(x.customerId) === id || (!x.customerId && String(x.company || '').trim().toLowerCase() === String(cust.name || '').trim().toLowerCase())).map(x => x.email)];
  } else if (q.email) { need(user, 'view'); emails = [q.email]; }
  else throw fail('Thiếu khách hàng / email.');
  return { ok: true, ...historyFor(emails) };
}

// ---------------------------------------------------------------- AI viết thư
const AI_TOOL = {
  name: 'viet_email',
  description: 'Viết email marketing tiếng Việt cho Goku theo khối nội dung.',
  input_schema: {
    type: 'object',
    properties: {
      subjects: { type: 'array', items: { type: 'string' }, description: 'Đúng 2 phương án tiêu đề, mỗi tiêu đề dưới 70 ký tự, KHÔNG thêm [QC].' },
      preheader: { type: 'string', description: 'Dòng tóm tắt hiện sau tiêu đề, dưới 100 ký tự.' },
      blocks: { type: 'array', items: { type: 'object', properties: { type: { type: 'string', enum: ['heading', 'text', 'button', 'divider', 'signature'] }, text: { type: 'string' }, label: { type: 'string' }, href: { type: 'string' }, name: { type: 'string' }, title: { type: 'string' } }, required: ['type'] } }
    },
    required: ['subjects', 'blocks']
  }
};
async function aiWrite(user, b = {}) {
  need(user, 'view');
  const brief = clip(b.brief, 2000).trim(); if (brief.length < 8) throw fail('Mô tả ngắn nội dung muốn viết (mục tiêu, đối tượng, điểm chính).');
  const type = TYPES[b.type] ? b.type : 'care';
  const system = `Bạn là copywriter của Goku Agency (dịch vụ chụp ảnh, quay phim, flycam, Tour 360, dựng 3D, Unreal Engine cho bất động sản & kiến trúc; công cụ Maptour 360).
Giọng Goku: thân thiện, chuyên nghiệp, ngắn gọn, xưng "Goku", gọi khách là "anh/chị" hoặc dùng biến {{ten}}; có thể dùng {{cong_ty}}.
Viết email ${TYPES[type]} bằng tiếng Việt có dấu, gửi cho khách hàng CŨ đã dùng dịch vụ (số lượng ít, không đại trà). Không hứa hẹn sai sự thật, không bịa giá hay số liệu, không viết hoa toàn bộ, không dùng nhiều dấu chấm than, tránh từ dễ vào spam ("miễn phí 100%", "kiếm tiền"...).
${type === 'promo' ? 'Đây là thư quảng cáo – hệ thống tự gắn nhãn [QC], bạn KHÔNG tự thêm.' : 'Đây là thư chăm sóc / thông báo – KHÔNG chào bán sản phẩm, không khuyến mãi.'}
Bố cục: 1 heading, 2–4 đoạn text ngắn (có thể dùng **đậm**), tối đa 1 button (href là link trong mô tả, nếu không có dùng https://goku.agency), 1 signature. Không viết phần chân thư / huỷ đăng ký (hệ thống tự thêm). Luôn trả lời bằng công cụ viet_email.`;
  const r = await aiGenerate({ system, tool: AI_TOOL, kind: 'email', username: user.username, maxTokens: 1500, messages: [{ role: 'user', content: `MÔ TẢ: ${brief}${b.audience ? '\nĐỐI TƯỢNG: ' + clip(b.audience, 300) : ''}` }] });
  const j = r.input || {};
  const subjects = (Array.isArray(j.subjects) ? j.subjects : []).map(s => clip(String(s).replace(/^\s*\[(QC|AD)\]\s*/i, ''), 120)).filter(Boolean).slice(0, 2);
  const blocks = cleanBlocks(j.blocks).filter(x => x.type !== 'image');
  if (!subjects.length || !blocks.length) throw fail('AI chưa trả về nội dung đúng định dạng – thử lại.');
  return { ok: true, subjects, preheader: clip(j.preheader, 200), blocks, warnings: warningsFor({ type, subject: subjects[0], blocks }) };
}

// ---------------------------------------------------------------- Trang công khai
function page(title, inner) {
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{margin:0;background:#eef2f8;font:15px/1.6 Arial,Helvetica,sans-serif;color:#33415c}.box{max-width:520px;margin:48px auto;background:#fff;border-radius:16px;padding:32px;box-shadow:0 10px 30px #0f2a4a14}h1{font-size:22px;color:#0f2a4a;margin:0 0 12px}button{background:#2269d9;color:#fff;border:0;border-radius:9px;padding:13px 22px;font-weight:700;font-size:15px;cursor:pointer}.muted{color:#6b7a93;font-size:13px}.brand{font-weight:800;letter-spacing:1.5px;color:#0f2a4a;margin-bottom:18px}.brand span{color:#2269d9}@media(max-width:560px){.box{margin:16px;padding:22px}}</style></head>
<body><div class="box"><div class="brand">GOKU<span> AGENCY</span></div>${inner}</div></body></html>`;
}
function subByAnyToken(t) {
  const s = sendByToken(t);
  if (s?.subscriber_id) return subRow(s.subscriber_id);
  if (s) return { test: true, email: s.email };
  return /^[A-Za-z0-9_-]{16,64}$/.test(String(t || '')) ? db.prepare('SELECT * FROM em_subscribers WHERE token=?').get(String(t)) : null;
}
const noStore = res => { res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Robots-Tag', 'noindex'); };
const hidden = e => String(e || '').replace(/^(.)(.*)(.@.*)$/, (m, a, b, c) => a + '•'.repeat(Math.min(6, b.length)) + c);

// ---------------------------------------------------------------- Đăng ký đường dẫn
export function mount(app, h) {
  const { wrap, requireAuth } = h;
  const form = express.urlencoded({ extended: false, limit: '10kb' });
  // ---- công khai (không cần đăng nhập)
  app.get('/e/o/:token.gif', (req, res) => {
    try { recordOpen(sendByToken(req.params.token)); } catch {}
    noStore(res); res.setHeader('Content-Type', 'image/gif'); res.end(GIF);
  });
  app.get('/e/c/:token/:i', (req, res) => {
    noStore(res);
    const s = sendByToken(req.params.token), i = Number(req.params.i);
    const c = s?.campaign_id ? campRow(s.campaign_id) : null;
    const links = c ? J(c.links, []) : [];
    const url = Number.isInteger(i) && i >= 0 ? links[i] : undefined;
    if (!s || !url || !/^https?:\/\//i.test(url)) return res.status(404).type('html').send(page('Liên kết không hợp lệ', '<h1>Liên kết không còn hiệu lực</h1><p>Vui lòng mở lại email hoặc truy cập website của chúng tôi.</p>'));
    try {
      db.prepare('UPDATE em_sends SET click_count=click_count+1, clicked_at=COALESCE(clicked_at,?) WHERE id=?').run(iso(), s.id);
      if (!s.opened_at) recordOpen(s);
      event('click', { send_id: s.id, subscriber_id: s.subscriber_id, campaign_id: s.campaign_id, data: String(i) });
    } catch {}
    res.redirect(302, url);
  });
  app.get('/e/u/:token', (req, res) => {
    noStore(res);
    const s = subByAnyToken(req.params.token);
    if (!s) return res.status(404).type('html').send(page('Không tìm thấy', '<h1>Liên kết không hợp lệ</h1><p>Nếu muốn ngừng nhận email, anh/chị vui lòng trả lời email với nội dung "HUỶ" hoặc gọi hotline' + (E().hotline ? ' ' + esc(E().hotline) : '') + '.</p>'));
    if (s.status === 'unsubscribed') return res.type('html').send(page('Đã từ chối nhận thư', `<h1>Anh/chị đã từ chối nhận email</h1><p>Địa chỉ <b>${esc(hidden(s.email))}</b> đã ngừng nhận email từ ${esc(E().companyName || 'Goku')} từ ${esc(vnFmt(s.unsub_at))}.</p>`));
    res.type('html').send(page('Từ chối nhận email', `<h1>Từ chối nhận email</h1><p>Anh/chị muốn ngừng nhận email từ <b>${esc(E().companyName || 'Goku Agency')}</b> tới địa chỉ <b>${esc(hidden(s.email))}</b>?</p><form method="post"><button type="submit">Xác nhận từ chối nhận thư</button></form><p class="muted">Chúng tôi sẽ dừng gửi ngay và gửi đúng 1 thư xác nhận.</p>`));
  });
  app.post('/e/u/:token', form, (req, res) => {
    noStore(res);
    const s = subByAnyToken(req.params.token);
    // một chạm (RFC 8058): máy chủ thư gửi POST "List-Unsubscribe=One-Click" → trả 200, không chuyển hướng
    const oneClick = String(req.body?.['List-Unsubscribe'] || '').toLowerCase() === 'one-click';
    if (!s) return res.status(404).type('html').send(page('Không tìm thấy', '<h1>Liên kết không hợp lệ</h1>'));
    if (s.test) return res.type('html').send(page('Thư thử', '<h1>Đây là thư gửi thử</h1><p>Không có địa chỉ nào bị huỷ.</p>'));
    const r = unsubscribe(s, oneClick ? 'one-click' : 'web');
    if (oneClick) return res.json({ ok: true });
    res.type('html').send(page('Đã từ chối nhận thư', `<h1>Đã ghi nhận yêu cầu</h1><p>Địa chỉ <b>${esc(hidden(s.email))}</b> sẽ không nhận thêm email từ ${esc(E().companyName || 'Goku Agency')}. Thời điểm nhận yêu cầu: <b>${esc(vnFmt(r.at || s.unsub_at))}</b>.</p><p class="muted">Một thư xác nhận duy nhất sẽ được gửi tới anh/chị.</p>`));
  });
  // xác nhận đăng ký (double opt-in)
  app.get('/e/s/:token', (req, res) => {
    noStore(res);
    const s = /^[A-Za-z0-9_-]{16,64}$/.test(req.params.token) ? db.prepare('SELECT * FROM em_subscribers WHERE token=?').get(req.params.token) : null;
    if (!s) return res.status(404).type('html').send(page('Không tìm thấy', '<h1>Liên kết không hợp lệ</h1>'));
    if (s.status === 'consented') return res.type('html').send(page('Đã xác nhận', '<h1>Cảm ơn anh/chị!</h1><p>Địa chỉ này đã đăng ký nhận email.</p>'));
    if (s.status !== 'pending') return res.type('html').send(page('Không thể xác nhận', '<h1>Địa chỉ đã từ chối nhận thư</h1><p>Muốn nhận lại, vui lòng liên hệ hotline' + (E().hotline ? ' ' + esc(E().hotline) : '') + '.</p>'));
    res.type('html').send(page('Xác nhận nhận email', `<h1>Xác nhận nhận email</h1><p>Đồng ý nhận email chăm sóc khách hàng và thông tin dịch vụ từ <b>${esc(E().companyName || 'Goku Agency')}</b> tới <b>${esc(hidden(s.email))}</b>. Có thể từ chối bất cứ lúc nào.</p><form method="post"><button type="submit">Tôi đồng ý</button></form>`));
  });
  app.post('/e/s/:token', form, (req, res) => {
    noStore(res);
    const s = /^[A-Za-z0-9_-]{16,64}$/.test(req.params.token) ? db.prepare('SELECT * FROM em_subscribers WHERE token=?').get(req.params.token) : null;
    if (!s || s.status !== 'pending') return res.status(400).type('html').send(page('Không thể xác nhận', '<h1>Không thể xác nhận</h1>'));
    const t = iso(), proof = `Khách tự bấm xác nhận trong thư xin phép lúc ${vnFmt(t)} · IP ${clip(req.ip, 60)} · ${clip(req.get('user-agent'), 120)}`;
    db.prepare("UPDATE em_subscribers SET status='consented', confirmed_at=?, consent_at=?, consent_by='khách tự xác nhận', consent_evidence=?, updated_at=? WHERE id=?").run(t, t, proof, t, s.id);
    event('confirm', { subscriber_id: s.id, data: proof });
    res.type('html').send(page('Cảm ơn anh/chị', '<h1>Cảm ơn anh/chị đã xác nhận!</h1><p>Goku sẽ chỉ gửi những thông tin thật sự hữu ích. Có thể từ chối bất cứ lúc nào bằng link ở cuối mỗi email.</p>'));
  });
  // webhook Brevo: không có cookie / Origin → middleware kiểm Origin của /api cho qua; xác thực bằng mã bí mật trong URL
  app.post('/api/email/webhook/:secret', (req, res) => {
    const want = Buffer.from(webhookSecret()), got = Buffer.from(String(req.params.secret || ''));
    if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return res.status(401).json({ ok: false });
    try { res.json({ ok: true, handled: handleWebhook(req.body || {}) }); } catch (e) { console.error('[email webhook]', e.message); res.status(200).json({ ok: false }); }
  });

  // ---- nội bộ (đăng nhập)
  const r = (lvl, fn) => [requireAuth, wrap(async req => { if (lvl) need(req.user, lvl); return fn(req); })];
  app.get('/api/email/meta', ...r('view', req => {
    const c = E();
    return { ok: true, role: req.user.role, canManage: can(req.user, 'full'), canApprove: can(req.user, 'full'), isAdmin: req.user.role === 'admin', myEmail: req.user.email || '',
      statuses: STATUS, types: TYPES, campaignStatuses: CSTATUS, sources: SOURCES,
      quota: { limit: dailyLimit(), used: usedToday(), perMinute: Number(c.perMinute) || 30 }, window: { open: inWindow(), from: 7, to: 22 },
      provider: c.provider || 'brevo', ready: senderReady(), footerMissing: footerMissing(), fromEmail: c.fromEmail || '', sendingDomain: c.sendingDomain || '',
      tags: allTags(), counts: Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM em_subscribers GROUP BY status').all().map(x => [x.status, x.n])),
      pending: can(req.user, 'full') ? db.prepare("SELECT COUNT(*) n FROM em_campaigns WHERE status='pending'").get().n : 0, lastTick };
  }));
  app.get('/api/email/subscribers', ...r('view', req => listSubscribers(req.user, req.query)));
  app.post('/api/email/subscribers/import', ...r('full', req => importSubscribers(req.user, req.body || {})));
  app.post('/api/email/subscribers/optin', ...r('full', req => queueOptin(req.user, req.body || {})));
  app.patch('/api/email/subscribers/:id', ...r('full', req => updateSubscriber(req.user, req.params.id, req.body || {})));
  app.delete('/api/email/subscribers/:id', ...r('full', req => deleteSubscriber(req.user, req.params.id)));
  app.get('/api/email/subscribers/:id', ...r('view', req => { const s = subRow(req.params.id); if (!s) throw fail('Không tìm thấy.', 404); return { ok: true, item: subOut(s), history: historyFor([s.email]), events: db.prepare('SELECT at, type, campaign_id, data FROM em_events WHERE subscriber_id=? ORDER BY id DESC LIMIT 50').all(s.id) }; }));
  app.get('/api/email/history', requireAuth, wrap(req => customerHistory(req.user, req.query)));
  app.get('/api/email/tags', ...r('view', () => ({ ok: true, items: allTags() })));
  app.post('/api/email/audience/count', ...r('view', req => { const rows = audienceRows(cleanAudience(req.body?.audience)); return { ok: true, count: rows.length, sample: rows.slice(0, 5).map(x => x.email) }; }));
  // mẫu thư
  app.get('/api/email/templates', ...r('view', () => ({ ok: true, items: db.prepare('SELECT * FROM em_templates ORDER BY builtin DESC, id DESC').all().map(tplOut) })));
  app.post('/api/email/templates', ...r('view', req => saveTemplate(req.user, null, req.body || {})));
  app.put('/api/email/templates/:id', ...r('view', req => saveTemplate(req.user, req.params.id, req.body || {})));
  app.delete('/api/email/templates/:id', ...r('view', req => {
    const t = db.prepare('SELECT * FROM em_templates WHERE id=?').get(Number(req.params.id)); if (!t) throw fail('Không tìm thấy mẫu.', 404);
    if (t.builtin && !can(req.user, 'full')) throw fail('Không xoá được mẫu dựng sẵn.', 403);
    if (!t.builtin && t.created_by !== req.user.username && !can(req.user, 'full')) throw fail('Chỉ xoá được mẫu do mình tạo.', 403);
    db.prepare('DELETE FROM em_templates WHERE id=?').run(t.id); return { ok: true };
  }));
  app.post('/api/email/render', ...r('view', req => {
    const b = req.body || {}; const type = TYPES[b.type] ? b.type : 'care';
    const m = buildEmail({ type, subject: b.subject, preheader: b.preheader, blocks: b.blocks, utm: b.name ? slug(b.name) : '' });
    return { ok: true, subject: m.subject, html: m.html, warnings: warningsFor({ type, subject: b.subject, preheader: b.preheader, blocks: b.blocks }) };
  }));
  app.post('/api/email/ai/write', h.aiGate, wrap(req => aiWrite(req.user, req.body || {})));
  // chiến dịch
  app.get('/api/email/campaigns', ...r('view', () => ({ ok: true, items: db.prepare('SELECT * FROM em_campaigns ORDER BY id DESC LIMIT 300').all().map(c => campOut(c)) })));
  app.get('/api/email/campaigns/:id', ...r('view', req => { const c = campRow(req.params.id); if (!c) throw fail('Không tìm thấy.', 404); const o = campOut(c, true); return { ok: true, item: o, warnings: warningsFor(o), canEdit: canEditCamp(req.user, c) }; }));
  app.post('/api/email/campaigns', ...r('view', req => saveCampaign(req.user, null, req.body || {})));
  app.put('/api/email/campaigns/:id', ...r('view', req => saveCampaign(req.user, req.params.id, req.body || {})));
  app.delete('/api/email/campaigns/:id', ...r('view', req => {
    const c = campRow(req.params.id); if (!c) throw fail('Không tìm thấy.', 404);
    if (!(can(req.user, 'full') || (c.created_by_id === req.user.id && ['draft', 'rejected'].includes(c.status)))) throw fail('Không có quyền xoá chiến dịch này.', 403);
    if (db.prepare("SELECT 1 FROM em_sends WHERE campaign_id=? AND kind='campaign' AND status='sent'").get(c.id)) throw fail('Chiến dịch đã gửi thư – giữ lại để báo cáo. Dùng "Huỷ" nếu muốn dừng.');
    db.prepare('DELETE FROM em_sends WHERE campaign_id=?').run(c.id); db.prepare('DELETE FROM em_campaigns WHERE id=?').run(c.id);
    audit(req.user.username, 'email', 'campaign-delete', c.id, c.name); return { ok: true };
  }));
  app.post('/api/email/campaigns/:id/:action(submit|approve|reject|pause|resume|cancel)', ...r('view', req => campaignAction(req.user, req.params.id, req.params.action, req.body || {})));
  app.post('/api/email/campaigns/:id/test', ...r('view', req => testSend(req.user, req.params.id, req.body || {})));
  app.post('/api/email/test', ...r('view', req => testSend(req.user, null, req.body || {})));
  app.get('/api/email/campaigns/:id/report', ...r('view', req => report(req.user, req.params.id)));
  app.get('/api/email/campaigns/:id/recipients', ...r('view', req => recipients(req.user, req.params.id, req.query)));
  app.post('/api/email/worker/run', ...r('full', async req => ({ ...(await tick(Number(req.body?.batch) || 0)), quota: { limit: dailyLimit(), used: usedToday() } })));
  // cấu hình (chỉ Admin)
  app.get('/api/email/config', ...r('admin', () => ({ ok: true, webhookUrl: `${pub()}/api/email/webhook/${webhookSecret()}`, provider: E().provider || 'brevo', ready: senderReady(), footerMissing: footerMissing(), nodemailer: true, quota: { limit: dailyLimit(), used: usedToday() } })));
  app.post('/api/email/config/check', ...r('admin', () => checkConnection()));
  app.post('/api/email/config/test', ...r('admin', async req => {
    const to = normEmail(req.body?.to || req.user.email); if (!to) throw fail('Nhập email nhận thư thử.');
    const msg = buildEmail({ type: 'care', subject: 'Thư thử cấu hình Email Marketing', blocks: [{ type: 'heading', text: 'Cấu hình gửi email hoạt động!' }, { type: 'text', text: `Thư này được gửi qua ${E().provider === 'smtp' ? 'SMTP ' + (E().smtpHost || '') : 'Brevo API'} từ ${E().fromEmail || '(chưa cài email người gửi)'}.\nKiểm tra: thư vào Hộp thư đến (không phải Spam), tên người gửi đúng, chân thư đủ thông tin.` }], sub: { name: req.user.name, company: 'Goku' } });
    try { const d = await deliver(to, req.user.name, { ...msg, subject: '[Thử] ' + msg.subject, tag: 'config-test' }); audit(req.user.username, 'email', 'config-test', '', to); return { ok: true, to, messageId: d.messageId }; }
    catch (e) { throw fail('Gửi thử thất bại: ' + e.message); }
  }));
  app.post('/api/email/config/webhook/rotate', ...r('admin', req => { setSecret('emailmkt.webhook', tok(), req.user.username); audit(req.user.username, 'email', 'webhook-rotate'); return { ok: true, webhookUrl: `${pub()}/api/email/webhook/${webhookSecret()}` }; }));
  if (process.env.EMAIL_TEST_CLOCK === '1') app.post('/api/email/test-clock', ...r('admin', req => { fakeNow = req.body?.now ? Date.parse(req.body.now) : null; return { ok: true, now: iso(), window: inWindow() }; }));
  startWorker();
}
