// Goku CRM V3.7 · Cấu hình tích hợp do Quản trị hệ thống nhập ngay trong CRM (không cần sửa .env / code).
// - Giá trị trong CRM được ưu tiên hơn .env; xoá giá trị trong CRM → quay về .env.
// - Khoá bí mật (API key, App Secret…) được mã hoá AES-256-GCM bằng khoá riêng data/secret.key,
//   nên bản sao lưu CSDL tải về không chứa khoá dạng đọc được. Trình duyệt không bao giờ nhận lại khoá đầy đủ.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, audit } from './db.js';
import { config } from './config.js';

const KEY_FILE = path.join(config.dataDir, 'secret.key');
function masterKey() {
  if (!fs.existsSync(KEY_FILE)) {
    // V5.0: CSDL đã có khoá bí mật mã hoá mà thiếu secret.key → gần như chắc chắn là chép CSDL sang bản mới nhưng quên file khoá
    let enc = 0; try { enc = db.prepare("SELECT COUNT(*) n FROM settings WHERE v LIKE 'enc:v1:%'").get().n; } catch {}
    if (enc) console.warn(`\n⚠ [cấu hình] CSDL có ${enc} khoá bí mật (API key AI, App Secret Zalo, Lark…) nhưng THIẾU ${KEY_FILE}.\n  Chép file data/secret.key từ bản cũ vào đây rồi khởi động lại, hoặc chạy: npm run migrate -- <thư-mục-bản-cũ>\n`);
    fs.writeFileSync(KEY_FILE, crypto.randomBytes(32).toString('base64'), { mode: 0o600 });
  }
  return Buffer.from(fs.readFileSync(KEY_FILE, 'utf8').trim(), 'base64');
}
const MK = masterKey();
function enc(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', MK, iv);
  const ct = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return 'enc:v1:' + [iv, c.getAuthTag(), ct].map(b => b.toString('base64')).join(':');
}
function dec(v) {
  if (!String(v).startsWith('enc:v1:')) return v;
  try {
    const [iv, tag, ct] = String(v).slice(7).split(':').map(x => Buffer.from(x, 'base64'));
    const d = crypto.createDecipheriv('aes-256-gcm', MK, iv); d.setAuthTag(tag);
    return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
  } catch { return ''; }
}

// Danh mục trường cấu hình được phép sửa trong CRM
export const FIELDS = {
  ai: {
    label: 'AI báo giá',
    provider: { label: 'Nhà cung cấp AI (auto / anthropic / openai)', test: v => ['auto', 'anthropic', 'openai'].includes(v) || 'Chọn auto, anthropic hoặc openai' },
    apiKey: { label: 'API key', secret: true, test: v => /^sk-ant-[A-Za-z0-9_\-]{20,}$/.test(v) || 'API key Claude phải bắt đầu bằng sk-ant- (khoá OpenAI sk-proj-… / sk-… hãy nhập vào ô OpenAI)' },
    model: { label: 'Model', test: v => /^[a-z0-9][a-z0-9.\-_:@]{2,80}$/i.test(v) || 'Tên model không hợp lệ' },
    monthlyBudgetUsd: { label: 'Hạn mức USD/tháng', num: [0, 100000] },
    maxTokens: { label: 'Độ dài trả lời tối đa (token)', num: [256, 16000] },
    priceInPerM: { label: 'Giá token vào (USD/1 triệu)', num: [0, 1000] },
    priceOutPerM: { label: 'Giá token ra (USD/1 triệu)', num: [0, 1000] }
  },
  openai: {
    label: 'OpenAI',
    apiKey: { label: 'OpenAI API key', secret: true, test: v => (/^sk-[A-Za-z0-9_\-]{20,}$/.test(v) && !/^sk-ant-/.test(v)) || 'API key OpenAI dạng sk-proj-… hoặc sk-… (khoá sk-ant-… là của Claude)' },
    model: { label: 'Model OpenAI', test: v => /^[a-z0-9][a-z0-9.\-_:]{2,80}$/i.test(v) || 'Tên model không hợp lệ' },
    hunterModel: { label: 'Model cho AI Tìm khách hàng (trống = dùng model trên)', test: v => /^[a-z0-9][a-z0-9.\-_:]{2,80}$/i.test(v) || 'Tên model không hợp lệ' },
    reasoning: { label: 'Mức suy luận (none / low / medium / high)', test: v => ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'].includes(v) || 'Chọn none, low, medium hoặc high' },
    searchTool: { label: 'Tên công cụ tìm kiếm (web_search / web_search_preview)', test: v => /^web_search(_preview)?(_\d{4}_\d{2}_\d{2})?$/.test(v) || 'Dạng web_search' },
    priceInPerM: { label: 'Giá token vào (USD/1 triệu)', num: [0, 1000] },
    priceOutPerM: { label: 'Giá token ra (USD/1 triệu)', num: [0, 1000] }
  },
  hunter: {
    label: 'AI Tìm khách hàng',
    enabled: { label: 'Bật quét tự động hằng ngày', bool: true },
    provider: { label: 'AI dùng để quét (claude / openai / both)', test: v => ['claude', 'openai', 'both'].includes(v) || 'Chọn claude, openai hoặc both' },
    dailyTime: { label: 'Giờ quét hằng ngày (giờ Việt Nam, HH:MM)', test: v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) || 'Dạng 06:30' },
    dailyDemand: { label: 'Quét cả nhu cầu khách hàng trên MXH mỗi ngày', bool: true },
    claudeTool: { label: 'Công cụ tìm kiếm của Claude', test: v => /^web_search_\d{8}$/.test(v) || 'Dạng web_search_20250305' },
    maxSearches: { label: 'Số lượt tìm kiếm tối đa mỗi lần quét', num: [1, 20] },
    days: { label: 'Chỉ lấy tin trong số ngày gần đây', num: [1, 60] }
  },
  zalo: {
    label: 'Zalo OA',
    appId: { label: 'App ID', test: v => /^[0-9]{5,25}$/.test(v) || 'App ID Zalo là dãy số' },
    appSecret: { label: 'App Secret (Khoá bí mật của ứng dụng)', secret: true, test: v => v.length >= 8 || 'App Secret quá ngắn' },
    oaSecret: { label: 'OA Secret Key (xác thực webhook)', secret: true },
    oaId: { label: 'OA ID', test: v => /^[0-9]{5,25}$/.test(v) || 'OA ID là dãy số' },
    verifySignature: { label: 'Kiểm tra chữ ký webhook', bool: true }
  },
  lark: {
    label: 'Lark',
    domain: { label: 'Tên miền API', test: v => /^https:\/\/[a-z0-9.\-]+$/i.test(v) || 'Dạng https://open.larksuite.com' },
    appId: { label: 'App ID', test: v => /^cli_[A-Za-z0-9]{8,40}$/.test(v) || 'App ID Lark dạng cli_…' },
    appSecret: { label: 'App Secret', secret: true },
    calendarId: { label: 'Calendar ID' },
    leaveApprovalCode: { label: 'Mã phê duyệt nghỉ phép' },
    mailbox: { label: 'Hộp thư', test: v => /^[^@\s]+@[^@\s]+$/.test(v) || 'Email không hợp lệ' }
  },
  // V4.7 · Email Marketing (server/email-mkt.js) – gửi từ tên miền phụ riêng qua Brevo (mặc định) hoặc SMTP bất kỳ
  email: {
    label: 'Email Marketing',
    provider: { label: 'Dịch vụ gửi (brevo / smtp)', test: v => ['brevo', 'smtp'].includes(v) || 'Chọn brevo hoặc smtp' },
    brevoApiKey: { label: 'Brevo API key (v3)', secret: true, test: v => v.length >= 20 || 'API key Brevo quá ngắn (dạng xkeysib-…)' },
    smtpHost: { label: 'SMTP host (vd email-smtp.ap-southeast-1.amazonaws.com)', test: v => /^[a-z0-9.\-]{3,200}$/i.test(v) || 'Tên máy chủ SMTP không hợp lệ' },
    smtpPort: { label: 'SMTP port (587 / 465)', num: [1, 65535] },
    smtpSecure: { label: 'SMTP dùng SSL trực tiếp (cổng 465)', bool: true },
    smtpUser: { label: 'SMTP user' },
    smtpPass: { label: 'SMTP mật khẩu', secret: true },
    fromName: { label: 'Tên người gửi', test: v => v.length <= 80 || 'Tối đa 80 ký tự' },
    fromEmail: { label: 'Email người gửi (thuộc tên miền phụ, vd hello@news.goku.agency)', test: v => /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(v) || 'Email không hợp lệ' },
    replyTo: { label: 'Email nhận trả lời (Reply-To)', test: v => /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(v) || 'Email không hợp lệ' },
    sendingDomain: { label: 'Tên miền gửi (tên miền phụ)', test: v => /^[a-z0-9]([a-z0-9\-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9\-]*[a-z0-9])?)+$/i.test(v) || 'Dạng news.goku.agency' },
    companyName: { label: 'Chân thư · Tên công ty' },
    hotline: { label: 'Chân thư · Hotline', test: v => /^[0-9 +().\-]{6,30}$/.test(v) || 'Số điện thoại không hợp lệ' },
    contactEmail: { label: 'Chân thư · Email liên hệ', test: v => /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(v) || 'Email không hợp lệ' },
    address: { label: 'Chân thư · Địa chỉ' },
    website: { label: 'Chân thư · Website', test: v => /^https?:\/\/[^\s<>"]+$/i.test(v) || 'Dạng https://goku.agency' },
    fanpage: { label: 'Chân thư · Fanpage / MXH', test: v => /^https?:\/\/[^\s<>"]+$/i.test(v) || 'Dạng https://facebook.com/…' },
    dailyLimit: { label: 'Hạn mức gửi / ngày (gói Brevo miễn phí ≈ 300)', num: [1, 100000] },
    perMinute: { label: 'Tốc độ gửi tối đa (thư / phút)', num: [1, 600] }
  }
};
// V4.7 · giá trị mặc định cho Email Marketing (config.js không có nhóm này)
if (!config.email) {
  const e = (k, d = '') => String(process.env[k] ?? d).trim();
  const n = (k, d) => { const v = Number(e(k)); return e(k) !== '' && Number.isFinite(v) ? v : d; };
  config.email = {
    provider: e('EMAIL_PROVIDER', 'brevo'), brevoApiKey: e('BREVO_API_KEY'),
    smtpHost: e('SMTP_HOST'), smtpPort: n('SMTP_PORT', 587), smtpSecure: /^(1|true|yes)$/i.test(e('SMTP_SECURE')), smtpUser: e('SMTP_USER'), smtpPass: e('SMTP_PASS'),
    fromName: e('EMAIL_FROM_NAME', 'Goku Agency'), fromEmail: e('EMAIL_FROM'), replyTo: e('EMAIL_REPLY_TO'), sendingDomain: e('EMAIL_DOMAIN'),
    companyName: e('EMAIL_COMPANY', 'Công ty Cổ phần Goku Việt Nam'), hotline: e('EMAIL_HOTLINE'), contactEmail: e('EMAIL_CONTACT'), address: e('EMAIL_ADDRESS'),
    website: e('EMAIL_WEBSITE', 'https://goku.agency'), fanpage: e('EMAIL_FANPAGE'),
    dailyLimit: n('EMAIL_DAILY_LIMIT', 300), perMinute: n('EMAIL_PER_MINUTE', 30)
  };
}

// Giá trị lấy từ .env khi máy chủ khởi động (để hiển thị nguồn và khôi phục khi xoá cấu hình CRM)
const ENV = {};
for (const sec of Object.keys(FIELDS)) ENV[sec] = { ...config[sec] };

const read = () => Object.fromEntries(db.prepare('SELECT k, v FROM settings').all().map(r => [r.k, r.v]));

export function applySettings() {
  const stored = read();
  for (const [sec, fields] of Object.entries(FIELDS)) {
    for (const [f, def] of Object.entries(fields)) {
      if (f === 'label') continue;
      const k = `${sec}.${f}`;
      if (stored[k] === undefined) { config[sec][f] = ENV[sec][f]; continue; }
      const raw = def.secret ? dec(stored[k]) : stored[k];
      config[sec][f] = def.num ? Number(raw) : def.bool ? raw === 'true' : raw;
    }
  }
}

const hint = v => v ? '••••' + String(v).slice(-4) : '';
/** Trạng thái cấu hình gửi cho trình duyệt (khoá bí mật chỉ hiện 4 ký tự cuối). */
export function getSettings() {
  const stored = read();
  const out = {};
  for (const [sec, fields] of Object.entries(FIELDS)) {
    out[sec] = { label: fields.label, fields: {} };
    for (const [f, def] of Object.entries(fields)) {
      if (f === 'label') continue;
      const k = `${sec}.${f}`, val = config[sec][f];
      const source = stored[k] !== undefined ? 'crm' : (ENV[sec][f] !== undefined && ENV[sec][f] !== '' ? 'env' : '');
      out[sec].fields[f] = { label: def.label, secret: !!def.secret, type: def.num ? 'number' : def.bool ? 'bool' : 'text', source,
        ...(def.secret ? { set: !!val, hint: hint(val) } : { value: val ?? '' }) };
    }
  }
  return out;
}

/** values: { field: value }. Khoá bí mật để trống = giữ nguyên; clear: [field] = xoá cấu hình CRM, dùng lại .env */
export function saveSettings(sec, values = {}, clear = [], by = 'admin') {
  const fields = FIELDS[sec];
  if (!fields) throw new Error('Nhóm cấu hình không hợp lệ.');
  const up = db.prepare("INSERT INTO settings(k,v,updated_by,updated_at) VALUES(?,?,?,datetime('now')) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_by=excluded.updated_by, updated_at=excluded.updated_at");
  const changed = [];
  for (const f of Array.isArray(clear) ? clear : []) {
    if (!fields[f] || f === 'label') continue;
    db.prepare('DELETE FROM settings WHERE k=?').run(`${sec}.${f}`); changed.push(f + ' (xoá)');
  }
  for (const [f, v0] of Object.entries(values || {})) {
    const def = fields[f];
    if (!def || f === 'label') continue;
    let v = typeof v0 === 'string' ? v0.trim() : v0;
    if (def.secret && (v === '' || v === undefined || v === null)) continue; // giữ khoá cũ
    // V4.6.2: dọn ký tự hay dính khi dán khoá (ngoặc kép, "Bearer ", "OPENAI_API_KEY=", xuống dòng)
    if (def.secret && typeof v === 'string') { const q = x => x.replace(/^["'`]+|["'`]+$/g, '').trim(); v = q(q(v).replace(/^[A-Z_]+\s*=\s*/, '').replace(/^Bearer\s+/i, '')).replace(/\s+/g, ''); }
    // V4.6.2: dán nhầm khoá OpenAI vào ô Claude (hoặc ngược lại) → tự lưu đúng chỗ thay vì báo lỗi
    if (f === 'apiKey' && (sec === 'ai' || sec === 'openai') && typeof v === 'string') {
      const target = /^sk-ant-/.test(v) ? 'ai' : /^sk-/.test(v) ? 'openai' : sec;
      if (target !== sec) {
        const t = FIELDS[target].apiKey.test(v); if (t !== true) throw new Error(`${FIELDS[target].apiKey.label}: ${t}`);
        up.run(`${target}.apiKey`, enc(v), by); changed.push(`${target}.apiKey (tự chuyển: khoá ${target === 'openai' ? 'OpenAI' : 'Claude'})`);
        continue;
      }
    }
    if (def.bool) v = v === true || v === 'true' ? 'true' : 'false';
    else if (def.num) {
      const n = Number(v);
      if (!Number.isFinite(n) || n < def.num[0] || n > def.num[1]) throw new Error(`${def.label}: nhập số từ ${def.num[0]} đến ${def.num[1]}.`);
      v = String(n);
    } else {
      v = String(v ?? '');
      if (v === '') { db.prepare('DELETE FROM settings WHERE k=?').run(`${sec}.${f}`); changed.push(f + ' (xoá)'); continue; }
      if (v.length > 500) throw new Error(`${def.label} quá dài.`);
      if (def.test) { const t = def.test(v); if (t !== true) throw new Error(`${def.label}: ${t}`); }
    }
    up.run(`${sec}.${f}`, def.secret ? enc(v) : v, by);
    changed.push(f);
  }
  applySettings();
  audit(by, 'settings', 'update', sec, changed.join(', '));
  return getSettings();
}

applySettings();

// V3.9: khoá bí mật nội bộ (VAPID cho thông báo đẩy…) – lưu mã hoá, không hiển thị trong cấu hình
/** V5.0: số khoá bí mật không giải mã được (secret.key không khớp CSDL) – hiện cảnh báo cho Admin */
export function secretHealth() {
  const rows = db.prepare("SELECT k, v FROM settings WHERE v LIKE 'enc:v1:%'").all();
  const bad = rows.filter(r => dec(r.v) === '' ).map(r => r.k);
  return { total: rows.length, unreadable: bad.length, keys: bad.slice(0, 20) };
}
{ const h = secretHealth(); if (h.unreadable) console.warn(`⚠ [cấu hình] ${h.unreadable}/${h.total} khoá bí mật không giải mã được (${h.keys.slice(0, 5).join(', ')}) – data/secret.key không khớp. Chép đúng file từ bản cũ: npm run migrate -- <thư-mục-bản-cũ>`); }
export function getSecret(k) { const r = db.prepare('SELECT v FROM settings WHERE k=?').get(k); return r ? dec(r.v) : ''; }
export function setSecret(k, v, by = 'system') {
  // V5.0: hệ thống tự sinh khoá (VAPID, webhook…) KHÔNG ghi đè giá trị cũ không giải mã được – giữ lại để khi chép đúng
  // data/secret.key của bản cũ vào thì mọi thứ chạy lại như trước (điện thoại không phải bật lại thông báo)
  if (by === 'system') { const r = db.prepare('SELECT v FROM settings WHERE k=?').get(k); if (r && String(r.v).startsWith('enc:v1:') && dec(r.v) === '') { console.warn(`⚠ [cấu hình] Giữ nguyên "${k}" (chưa giải mã được – thiếu secret.key của bản cũ).`); return; } }
  db.prepare("INSERT INTO settings(k,v,updated_by,updated_at) VALUES(?,?,?,datetime('now')) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_by=excluded.updated_by, updated_at=excluded.updated_at").run(k, enc(v), by);
}
