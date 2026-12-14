// Đọc cấu hình từ file .env (không cần thư viện ngoài).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 0) continue;
    const key = line.slice(0, i).trim();
    let val = line.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = val;
  }
}
loadEnv(path.join(ROOT, '.env'));

const env = (k, d = '') => (process.env[k] ?? d).toString().trim();
const num = (k, d) => { const n = Number(env(k, '')); return Number.isFinite(n) && env(k, '') !== '' ? n : d; };
const bool = (k, d = false) => { const v = env(k, ''); return v === '' ? d : /^(1|true|yes|on)$/i.test(v); };

export const config = {
  port: num('PORT', 3000),
  host: env('HOST', '127.0.0.1'),
  publicUrl: env('PUBLIC_URL', 'http://localhost:3000').replace(/\/$/, ''),
  dataDir: path.resolve(ROOT, env('DATA_DIR', './data')),
  sessionDays: num('SESSION_DAYS', 14),
  cookieSecure: bool('COOKIE_SECURE', env('PUBLIC_URL', '').startsWith('https://')),
  trustProxy: bool('TRUST_PROXY', true),
  allowedOrigins: env('ALLOWED_ORIGINS').split(',').map(x => x.trim().replace(/\/$/, '')).filter(Boolean),

  ai: {
    // V4.6.2: nhà cung cấp cho AI Báo giá & Trợ lý: auto (Claude nếu có khoá, không thì OpenAI) | anthropic | openai
    provider: env('AI_PROVIDER', 'openai'), // V4.6.3: Goku chốt dùng OpenAI
    apiKey: env('ANTHROPIC_API_KEY'),
    model: env('ANTHROPIC_MODEL', 'claude-sonnet-5-5'),
    monthlyBudgetUsd: num('AI_MONTHLY_BUDGET_USD', 30),
    priceInPerM: num('AI_PRICE_INPUT_PER_M', 2),
    priceOutPerM: num('AI_PRICE_OUTPUT_PER_M', 10),
    maxTokens: num('AI_MAX_TOKENS', 2000)
  },

  // V4.3 · OpenAI (tuỳ chọn) – dùng cho AI Tìm khách hàng (công cụ web_search của Responses API)
  openai: {
    apiKey: env('OPENAI_API_KEY'),
    model: env('OPENAI_MODEL', 'gpt-6.1-sol'),
    // V4.6.3: model riêng cho AI Tìm khách hàng (để trống = dùng chung model trên)
    hunterModel: env('OPENAI_HUNTER_MODEL', ''),
    // Mức suy luận cho AI Báo giá/Trợ lý (model gpt-5.x / o-series): low = nhanh & rẻ; medium/high = kỹ hơn
    reasoning: env('OPENAI_REASONING', 'low'),
    searchTool: env('OPENAI_SEARCH_TOOL', 'web_search'),
    priceInPerM: num('OPENAI_PRICE_INPUT_PER_M', 2),
    priceOutPerM: num('OPENAI_PRICE_OUTPUT_PER_M', 10)
  },
  // V4.3 · AI Tìm khách hàng & Bảng tin dự án
  hunter: {
    enabled: bool('HUNTER_ENABLED', true),
    provider: env('HUNTER_PROVIDER', 'openai'),
    dailyTime: env('HUNTER_DAILY_TIME', '06:30'),
    dailyDemand: bool('HUNTER_DAILY_DEMAND', false),
    claudeTool: env('HUNTER_CLAUDE_TOOL', 'web_search_20250305'),
    maxSearches: num('HUNTER_MAX_SEARCHES', 6),
    days: num('HUNTER_DAYS', 7)
  },

  lark: {
    domain: env('LARK_DOMAIN', 'https://open.larksuite.com').replace(/\/$/, ''),
    appId: env('LARK_APP_ID'),
    appSecret: env('LARK_APP_SECRET'),
    calendarId: env('LARK_CALENDAR_ID'),
    leaveApprovalCode: env('LARK_LEAVE_APPROVAL_CODE'),
    mailbox: env('LARK_MAILBOX'),
    syncMinutes: num('LARK_SYNC_MINUTES', 10)
  },

  zalo: {
    appId: env('ZALO_APP_ID'),
    appSecret: env('ZALO_APP_SECRET'),
    oaSecret: env('ZALO_OA_SECRET'),
    oaId: env('ZALO_OA_ID'),
    refreshToken: env('ZALO_REFRESH_TOKEN'),
    verifySignature: bool('ZALO_VERIFY_SIGNATURE', true)
  }
};

fs.mkdirSync(config.dataDir, { recursive: true });
