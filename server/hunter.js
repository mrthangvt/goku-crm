// Goku CRM V4.3–V4.5 · AI Tìm khách hàng & Bảng tin dự án (V4.5: quét theo danh sách nguồn do người dùng nhập)
// Nguồn dữ liệu (đều hợp lệ, không cào trang đăng nhập / nhóm kín):
//   1. RSS chuyên mục bất động sản của báo điện tử (tải trực tiếp, miễn phí).
//   2. Claude – công cụ web_search phía máy chủ Anthropic (trả về trích dẫn URL).
//   3. OpenAI – Responses API với công cụ web_search (trả về url_citation).
// Kết quả: Dự án mới · Chủ đầu tư · Nhu cầu khách hàng (bài đăng công khai, có link bài & link trang cá nhân người đăng).
// Mọi quyền được kiểm tra tại máy chủ; dữ liệu cá nhân chỉ lấy từ bài đăng công khai và có thể xoá.
import { db, audit } from './db.js';
import { config } from './config.js';
import { claudeRaw, extractJson, logUsage, aiBudgetLeft, openaiFetch, openaiFriendlyError, openaiPrice } from './ai.js';
import { getKey, serverUpdate } from './state.js';
import { notifyUsers } from './push.js';

db.exec(`
CREATE TABLE IF NOT EXISTS hunt_projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE NOT NULL, name TEXT NOT NULL, developer TEXT, developer_key TEXT,
  province TEXT, district TEXT, address TEXT, type TEXT, scale TEXT, stage TEXT, event_date TEXT, summary TEXT, fit TEXT,
  sources TEXT NOT NULL DEFAULT '[]', first_seen TEXT NOT NULL, last_seen TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new',
  owner TEXT, lead_id INTEGER, note TEXT, provider TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS hunt_projects_seen ON hunt_projects(first_seen);
CREATE INDEX IF NOT EXISTS hunt_projects_dev ON hunt_projects(developer_key, last_seen);
CREATE TABLE IF NOT EXISTS hunt_developers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE NOT NULL, name TEXT NOT NULL, website TEXT, fanpage TEXT, phone TEXT, email TEXT,
  address TEXT, summary TEXT, sources TEXT NOT NULL DEFAULT '[]', first_seen TEXT NOT NULL, last_seen TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new', owner TEXT, lead_id INTEGER, note TEXT
);
CREATE TABLE IF NOT EXISTS hunt_signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE NOT NULL, kind TEXT NOT NULL DEFAULT 'direct', title TEXT NOT NULL, need TEXT,
  service TEXT, brand TEXT, company TEXT, poster_name TEXT, poster_url TEXT, post_url TEXT, platform TEXT, phone TEXT, email TEXT,
  location TEXT, posted_at TEXT, quote TEXT, score INTEGER NOT NULL DEFAULT 0, factors TEXT, status TEXT NOT NULL DEFAULT 'new',
  owner TEXT, owner_id INTEGER, contact_channel TEXT, note TEXT, lead_id INTEGER, provider TEXT,
  found_at TEXT NOT NULL DEFAULT (datetime('now')), reviewed_by TEXT, reviewed_at TEXT
);
CREATE TABLE IF NOT EXISTS hunt_news (
  id INTEGER PRIMARY KEY AUTOINCREMENT, url TEXT UNIQUE NOT NULL, title TEXT NOT NULL, site TEXT, published TEXT, summary TEXT,
  matched TEXT, project_key TEXT, extracted INTEGER NOT NULL DEFAULT 0, found_day TEXT NOT NULL, found_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS hunt_news_day ON hunt_news(found_day);
CREATE TABLE IF NOT EXISTS hunt_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, provider TEXT, query TEXT, by_user TEXT, started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT, status TEXT NOT NULL DEFAULT 'running', found INTEGER DEFAULT 0, added INTEGER DEFAULT 0, cost REAL DEFAULT 0, detail TEXT, error TEXT
);
CREATE TABLE IF NOT EXISTS hunt_digest (day TEXT PRIMARY KEY, summary TEXT, stats TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
`);
// V4.5: nguồn quét do người dùng nhập (nhóm Facebook, fanpage, diễn đàn, website…)
db.exec(`CREATE TABLE IF NOT EXISTS hunt_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT, url_key TEXT UNIQUE NOT NULL, url TEXT NOT NULL, name TEXT, platform TEXT NOT NULL DEFAULT 'web',
  purpose TEXT NOT NULL DEFAULT 'both', category TEXT, region TEXT, note TEXT, enabled INTEGER NOT NULL DEFAULT 1, daily INTEGER NOT NULL DEFAULT 0,
  last_scan_at TEXT, last_found INTEGER DEFAULT 0, last_added INTEGER DEFAULT 0, last_error TEXT, last_mode TEXT, scans INTEGER NOT NULL DEFAULT 0, total_added INTEGER NOT NULL DEFAULT 0,
  added_by TEXT, added_by_id INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);`);
try { db.exec('ALTER TABLE hunt_signals ADD COLUMN source_id INTEGER'); } catch {}
// V4.4: nhóm dự án (BĐS / công trình trọng điểm / khu công nghiệp), "Tiềm năng" (tim) và giao tìm hiểu sâu
for (const [t, cols] of [['hunt_projects', ["category TEXT NOT NULL DEFAULT 'bds'", 'capital TEXT', 'contractor TEXT', 'potential INTEGER NOT NULL DEFAULT 0', 'potential_by TEXT', 'potential_at TEXT', 'research TEXT']], ['hunt_developers', ['potential INTEGER NOT NULL DEFAULT 0', 'potential_by TEXT', 'potential_at TEXT', 'research TEXT']]])
  for (const c of cols) { try { db.exec(`ALTER TABLE ${t} ADD COLUMN ${c}`); } catch {} }
export const CATS = { bds: 'Bất động sản', trongdiem: 'Công trình trọng điểm', kcn: 'Khu công nghiệp / nhà máy' };
export function catOf(v, fallback = 'bds') {
  const t = String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
  if (!t) return fallback;
  if (CATS[t]) return t;
  if (/trong ?diem|dau tu cong|ha tang|giao thong|cao toc|san bay|cang|cau |metro|benh vien|cong trinh cong/.test(t)) return 'trongdiem';
  if (/kcn|cong nghiep|nha may|nha xuong|logistics|data ?center|kho bai|ccn/.test(t)) return 'kcn';
  if (/bds|bat dong san|can ho|do thi|nha o|nghi duong|resort/.test(t)) return 'bds';
  return fallback;
}

// ---------------- Tiện ích ----------------
const clip = (v, n = 300) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const okUrl = u => /^https?:\/\/[^\s"'<>]{4,600}$/i.test(String(u || '').trim()) ? String(u).trim() : '';
const strip = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
const keyOf = (...parts) => parts.map(p => strip(p).replace(/\b(du an|khu do thi|kdt|khu can ho|can ho|chung cu|toa|cong ty|cp|tnhh|tap doan|co phan|jsc|group)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()).filter(Boolean).join('|');
const phoneOk = p => { const d = String(p || '').replace(/[^\d+]/g, ''); return /^(\+84|84|0)(3|5|7|8|9|2)\d{8,9}$/.test(d) ? d : ''; };
const emailOk = e => /^[^@\s]{1,64}@[^@\s]{2,120}\.[a-z]{2,}$/i.test(String(e || '').trim()) ? String(e).trim() : '';
export const vnDay = (d = new Date()) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
const vnTime = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 16);
const siteOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const J = (v, d) => { try { return JSON.parse(v); } catch { return d; } };
const mergeSources = (a, b) => { const m = new Map(); [...(a || []), ...(b || [])].forEach(s => { const u = okUrl(s?.url); if (u && !m.has(u)) m.set(u, { url: u, title: clip(s.title, 200), site: s.site || siteOf(u), date: clip(s.date, 20) }); }); return [...m.values()].slice(0, 15); };

// ---------------- Cấu hình (không bí mật) ----------------
export const DEFAULT_CONF = {
  rss: [
    { name: 'VnExpress – Kinh doanh', url: 'https://vnexpress.net/rss/kinh-doanh.rss', on: true },
    { name: 'VnExpress – Bất động sản', url: 'https://vnexpress.net/rss/bat-dong-san.rss', on: true },
    { name: 'Dân trí – Bất động sản', url: 'https://dantri.com.vn/rss/bat-dong-san.rss', on: true },
    { name: 'Tuổi Trẻ – Nhà đất', url: 'https://tuoitre.vn/rss/nha-dat.rss', on: true },
    { name: 'VietnamNet – Bất động sản', url: 'https://vietnamnet.vn/rss/bat-dong-san.rss', on: true },
    { name: 'CafeF – Bất động sản', url: 'https://cafef.vn/bat-dong-san.rss', on: true }
  ],
  projectKeywords: ['dự án', 'mở bán', 'ra mắt', 'khởi công', 'động thổ', 'chủ đầu tư', 'khu đô thị', 'căn hộ', 'nhà mẫu', 'giới thiệu dự án', 'phê duyệt', 'bàn giao', 'khu công nghiệp', 'resort', 'nghỉ dưỡng', 'công trình trọng điểm', 'đầu tư công', 'cao tốc', 'sân bay', 'thông xe', 'khánh thành', 'nhà máy', 'cụm công nghiệp', 'FDI', 'nhà xưởng', 'logistics', 'gói thầu'],
  excludeKeywords: ['giá vàng', 'chứng khoán', 'tỷ giá', 'xổ số'],
  demandKeywords: ['cần tìm đơn vị chụp ảnh kiến trúc', 'tìm ekip quay phim dự án bất động sản', 'thuê flycam quay dự án', 'báo giá tour 360 nhà mẫu', 'cần đơn vị render 3D phối cảnh', 'tìm photographer chụp khách sạn resort', 'tìm đơn vị làm phim giới thiệu dự án', 'cần chụp ảnh căn hộ mẫu'],
  sites: ['cafef.vn', 'vnexpress.net', 'cafeland.vn', 'batdongsan.com.vn', 'dantri.com.vn', 'vietnamnet.vn', 'reatimes.vn', 'diendandoanhnghiep.vn', 'facebook.com'],
  regions: ['Hà Nội', 'TP.HCM', 'Đà Nẵng', 'Hải Phòng', 'Quảng Ninh', 'Bình Dương', 'Đồng Nai', 'Bà Rịa – Vũng Tàu', 'Khánh Hoà', 'Long An', 'Bắc Ninh', 'Hưng Yên'],
  segments: ['Căn hộ', 'Khu đô thị', 'Đất nền', 'Nhà phố / Shophouse', 'Nghỉ dưỡng / Resort', 'Khách sạn', 'Khu công nghiệp', 'Văn phòng / TTTM'],
  dailyCats: ['bds', 'trongdiem', 'kcn'],
  services: ['Chụp ảnh kiến trúc', 'Quay phim dự án', 'Flycam', 'Tour 360', 'Dựng 3D / Render', 'Phim tiến độ', 'Website dự án', 'Nhà mẫu / Sa bàn số'],
  access: {}
};
const ROLE_RIGHTS = {
  mkt_lead: { board: true, view: true, run: true, approve: true },
  mkt_staff: { board: true, view: true, run: true },
  bod: { board: true, view: true, run: true, approve: true }, // V5.1: Ban giám đốc (không cấu hình nguồn quét)
  sales_director: { board: true, view: true },
  sales_lead: { board: true },
  sales: { board: true },
  account_lead: { board: true }
};
export function getConf() {
  const r = db.prepare("SELECT v FROM settings WHERE k='hunter.config'").get();
  const c = r ? J(r.v, {}) : {};
  return { ...DEFAULT_CONF, ...c, access: c.access || {} };
}
export function setConf(patch, by) {
  const cur = getConf(), next = { ...cur };
  const list = (v, n = 60, len = 120) => (Array.isArray(v) ? v : []).map(x => clip(x, len)).filter(Boolean).slice(0, n);
  if (patch.rss !== undefined) next.rss = (Array.isArray(patch.rss) ? patch.rss : []).map(s => ({ name: clip(s.name, 80) || siteOf(s.url), url: okUrl(s.url), on: s.on !== false })).filter(s => s.url).slice(0, 40);
  if (patch.dailyCats !== undefined) next.dailyCats = (Array.isArray(patch.dailyCats) ? patch.dailyCats : []).filter(c => CATS[c]);
  for (const k of ['projectKeywords', 'excludeKeywords', 'demandKeywords', 'sites', 'regions', 'segments', 'services']) if (patch[k] !== undefined) next[k] = list(patch[k]);
  if (patch.access !== undefined) { next.access = {}; for (const [id, r] of Object.entries(patch.access || {})) if (/^\d+$/.test(id)) next.access[id] = { board: !!r.board, view: !!r.view, run: !!r.run, approve: !!r.approve }; }
  db.prepare("INSERT INTO settings(k,v,updated_by,updated_at) VALUES('hunter.config',?,?,datetime('now')) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_by=excluded.updated_by, updated_at=excluded.updated_at").run(JSON.stringify(next), by);
  audit(by, 'hunter', 'config', '', Object.keys(patch).join(','));
  return next;
}
export function rights(user) {
  if (!user) return {};
  if (user.role === 'admin') return { board: true, view: true, run: true, approve: true, admin: true };
  const base = ROLE_RIGHTS[user.role] || {};
  const own = getConf().access[String(user.id)];
  const r = own ? { ...own } : { ...base };
  if (r.run || r.approve) r.view = true;
  if (r.view) r.board = true;
  return r;
}
export function need(user, right) { if (!rights(user)[right]) { const e = new Error('Tài khoản chưa được cấp quyền AI Tìm khách hàng (' + ({ board: 'xem bảng tin', view: 'xem', run: 'vận hành quét', approve: 'duyệt & chuyển Lead', admin: 'quản trị' }[right] || right) + ').'); e.status = 403; throw e; } }
export function providers() { return { claude: !!config.ai.apiKey, openai: !!config.openai.apiKey, rss: true }; }

// ---------------- Gọi AI có tìm kiếm web ----------------
async function openaiSearch({ system, prompt, web, username, kind, domains }) {
  if (!config.openai.apiKey) throw new Error('Chưa cấu hình OpenAI API key (Cấu hình → Tích hợp & AI → OpenAI).');
  if (aiBudgetLeft() <= 0) throw new Error('Đã chạm hạn mức chi phí AI tháng này.');
  const tool = String(config.openai.searchTool || 'web_search');
  const model = config.openai.hunterModel || config.openai.model;
  const body = { model, instructions: system, input: [{ role: 'user', content: prompt }], max_output_tokens: 16000, store: false };
  if (/^(gpt-5|gpt-6|o\d)/i.test(model)) body.reasoning = { effort: 'low' };
  if (web) {
    body.tools = [{ type: tool, ...(tool.startsWith('web_search') ? { user_location: { type: 'approximate', country: 'VN', timezone: 'Asia/Ho_Chi_Minh' } } : {}) }];
    if (tool === 'web_search') body.include = ['web_search_call.action.sources'];
    if (domains?.length && tool === 'web_search') body.tools[0].filters = { allowed_domains: domains.map(d => String(d).replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(Boolean).slice(0, 20) };
  }
  let { res, json } = await openaiFetch('/v1/responses', { method: 'POST', body, timeoutMs: 240000 });
  if (res.status === 400 && body.reasoning && /reasoning/i.test(json?.error?.message || '')) { delete body.reasoning; ({ res, json } = await openaiFetch('/v1/responses', { method: 'POST', body, timeoutMs: 240000 })); }
  // V4.6.3: model đang chọn (vd gpt-6-luna) không hỗ trợ tìm kiếm web → tự chạy lại bằng gpt-6.1-sol
  if (res.status === 400 && web && /tool|web_search/i.test(json?.error?.message || '') && body.model !== 'gpt-6.1-sol') { body.model = 'gpt-6.1-sol'; ({ res, json } = await openaiFetch('/v1/responses', { method: 'POST', body, timeoutMs: 240000 })); }
  if (!res.ok) {
    const m = json?.error?.message || '';
    if (res.status === 400 && /tool|web_search/i.test(m)) throw new Error('Model OpenAI không hỗ trợ công cụ tìm kiếm "' + tool + '" – đổi model (vd gpt-5.5) hoặc tên công cụ: ' + m);
    throw new Error(openaiFriendlyError(res.status, json));
  }
  let text = '', cites = [], searches = 0;
  for (const it of json.output || []) {
    if (it.type === 'web_search_call') searches++;
    if (it.type === 'message') for (const c of it.content || []) if (c.type === 'output_text') { text += c.text || ''; for (const a of c.annotations || []) if (a.type === 'url_citation' && a.url) cites.push({ url: a.url, title: a.title || '' }); }
  }
  if (!text && typeof json.output_text === 'string') text = json.output_text;
  const u = json.usage || {}, inT = u.input_tokens || 0, outT = u.output_tokens || 0;
  const pr = openaiPrice(json.model || body.model);
  const cost = (inT * pr.in + outT * pr.out) / 1e6 + searches * 0.01;
  logUsage(kind, username, json.model || body.model, inT, outT, cost);
  return { text, citations: cites, model: json.model || body.model, usage: { input_tokens: inT, output_tokens: outT, web_searches: searches, cost_usd: Math.round(cost * 10000) / 10000 } };
}
async function claudeSearch({ system, prompt, web, username, kind, domains }) {
  const body = { system, messages: [{ role: 'user', content: prompt }], max_tokens: 8000 };
  if (web) body.tools = [{ type: config.hunter.claudeTool || 'web_search_20250305', name: 'web_search', max_uses: config.hunter.maxSearches || 6, user_location: { type: 'approximate', country: 'VN', timezone: 'Asia/Ho_Chi_Minh' }, ...(domains?.length ? { allowed_domains: domains.slice(0, 20) } : {}) }];
  return claudeRaw(body, { kind, username });
}
async function ask(provider, args) {
  const list = provider === 'both' ? ['claude', 'openai'].filter(p => providers()[p]) : [provider];
  if (!list.length) throw new Error('Chưa cấu hình khoá Claude hoặc OpenAI.');
  const out = [];
  for (const p of list) {
    try { const r = await (p === 'openai' ? openaiSearch(args) : claudeSearch(args)); out.push({ provider: p, ...r, data: extractJson(r.text) }); }
    catch (e) { if (list.length === 1) throw e; out.push({ provider: p, error: e.message }); }
  }
  if (out.every(x => x.error)) throw new Error(out.map(x => x.provider + ': ' + x.error).join(' · '));
  return out;
}
const SYSTEM = `Bạn là chuyên viên nghiên cứu thị trường bất động sản Việt Nam của Goku Việt Nam – công ty chụp ảnh kiến trúc, quay phim dự án, flycam, Tour 360, dựng 3D cho chủ đầu tư.
Nguyên tắc bắt buộc:
- Chỉ dùng thông tin có trong nguồn tìm được; mỗi bản ghi phải kèm URL nguồn thật. Không bịa tên, số điện thoại, email hay đường link.
- Số điện thoại / email chỉ ghi khi xuất hiện CÔNG KHAI trong nguồn (hotline doanh nghiệp hoặc người đăng tự ghi trong bài). Không suy đoán.
- Không truy cập nhóm kín, trang yêu cầu đăng nhập; chỉ dùng trang công khai đã được công cụ tìm kiếm lập chỉ mục.
- Trả lời DUY NHẤT một đối tượng JSON hợp lệ theo mẫu được yêu cầu, không thêm chữ ngoài JSON.`;

// ---------------- Lưu kết quả ----------------
function upsertDeveloper(d, day, provider) {
  const name = clip(d.name, 160); if (!name || name.length < 3) return null;
  const key = keyOf(name); if (!key) return null;
  const cur = db.prepare('SELECT * FROM hunt_developers WHERE key=?').get(key);
  const src = mergeSources(cur ? J(cur.sources, []) : [], d.sources);
  const v = { website: okUrl(d.website), fanpage: okUrl(d.fanpage), phone: phoneOk(d.phone), email: emailOk(d.email), address: clip(d.address, 200), summary: clip(d.summary, 600) };
  if (cur) { db.prepare('UPDATE hunt_developers SET website=COALESCE(NULLIF(?,\'\'),website), fanpage=COALESCE(NULLIF(?,\'\'),fanpage), phone=COALESCE(NULLIF(?,\'\'),phone), email=COALESCE(NULLIF(?,\'\'),email), address=COALESCE(NULLIF(?,\'\'),address), summary=COALESCE(NULLIF(?,\'\'),summary), sources=?, last_seen=? WHERE id=?').run(v.website, v.fanpage, v.phone, v.email, v.address, v.summary, JSON.stringify(src), day, cur.id); return { id: cur.id, added: false, key }; }
  const r = db.prepare('INSERT INTO hunt_developers(key,name,website,fanpage,phone,email,address,summary,sources,first_seen,last_seen) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(key, name, v.website, v.fanpage, v.phone, v.email, v.address, v.summary, JSON.stringify(src), day, day);
  return { id: Number(r.lastInsertRowid), added: true, key };
}
export function upsertProject(p, day, provider) {
  const name = clip(p.name, 200); if (!name || name.length < 3) return null;
  const sources = mergeSources([], p.sources);
  if (!sources.length) return null; // không có nguồn → không lưu
  const dev = clip(p.developer, 160);
  const key = keyOf(name);
  if (!key) return null;
  const cur = db.prepare('SELECT * FROM hunt_projects WHERE key=?').get(key);
  const devRes = dev ? upsertDeveloper({ name: dev, website: p.developerWebsite, fanpage: p.developerFanpage, phone: p.developerPhone, sources }, day, provider) : null;
  const f = { category: p.category ? catOf(p.category, p._cat || 'bds') : (p._cat || ''), capital: clip(p.capital, 160), contractor: clip(p.contractor, 200), developer: dev, developer_key: devRes?.key || '', province: clip(p.province || p.location?.province, 60), district: clip(p.district || p.location?.district, 80), address: clip(p.address, 200), type: clip(p.type, 60), scale: clip(p.scale, 200), stage: clip(p.stage, 80), event_date: clip(p.eventDate || p.event_date, 20), summary: clip(p.summary, 800), fit: clip(p.gokuFit || p.fit, 400) };
  if (cur) {
    db.prepare(`UPDATE hunt_projects SET category=COALESCE(NULLIF(?,''),category), capital=COALESCE(NULLIF(?,''),capital), contractor=COALESCE(NULLIF(?,''),contractor), developer=COALESCE(NULLIF(?,''),developer), developer_key=COALESCE(NULLIF(?,''),developer_key), province=COALESCE(NULLIF(?,''),province), district=COALESCE(NULLIF(?,''),district), address=COALESCE(NULLIF(?,''),address), type=COALESCE(NULLIF(?,''),type), scale=COALESCE(NULLIF(?,''),scale), stage=COALESCE(NULLIF(?,''),stage), event_date=COALESCE(NULLIF(?,''),event_date), summary=COALESCE(NULLIF(?,''),summary), fit=COALESCE(NULLIF(?,''),fit), sources=?, last_seen=? WHERE id=?`)
      .run(f.category, f.capital, f.contractor, f.developer, f.developer_key, f.province, f.district, f.address, f.type, f.scale, f.stage, f.event_date, f.summary, f.fit, JSON.stringify(mergeSources(J(cur.sources, []), sources)), day, cur.id);
    return { id: cur.id, added: false, key };
  }
  const r = db.prepare('INSERT INTO hunt_projects(category,capital,contractor,key,name,developer,developer_key,province,district,address,type,scale,stage,event_date,summary,fit,sources,first_seen,last_seen,provider) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(f.category || 'bds', f.capital, f.contractor, key, name, f.developer, f.developer_key, f.province, f.district, f.address, f.type, f.scale, f.stage, f.event_date, f.summary, f.fit, JSON.stringify(sources), day, day, provider || '');
  return { id: Number(r.lastInsertRowid), added: true, key };
}
const SERVICE_WORDS = { 'Chụp ảnh kiến trúc': /chụp|ảnh|photo/i, 'Quay phim dự án': /quay|phim|video|tvc/i, 'Flycam': /flycam|drone|bay/i, 'Tour 360': /360|vr|thực tế ảo/i, 'Dựng 3D / Render': /3d|render|phối cảnh|diễn họa/i, 'Website dự án': /website|landing/i };
function scoreSignal(s) {
  const t = [s.title, s.need, s.quote].join(' ');
  const svc = Object.keys(SERVICE_WORDS).find(k => SERVICE_WORDS[k].test(t));
  const days = s.posted_at ? (Date.now() - new Date(s.posted_at).getTime()) / 864e5 : 30;
  const f = [s.kind === 'direct' ? 30 : 12, svc || s.service ? 20 : 8, days <= 7 ? 20 : days <= 14 ? 14 : days <= 30 ? 8 : 4, s.company || s.poster_name ? 15 : 6, s.phone || s.email ? 15 : s.poster_url ? 10 : s.post_url ? 6 : 0];
  return { score: f.reduce((a, b) => a + b, 0), factors: f, service: s.service || svc || '' };
}
export function upsertSignal(s, provider, user) {
  const post = okUrl(s.postUrl || s.post_url), profile = okUrl(s.posterProfileUrl || s.poster_url);
  const title = clip(s.title || s.need, 240); if (!title) return null;
  if (!post && !profile && provider !== 'manual') return null; // AI phải có link nguồn
  const key = s._key || (post ? 'u:' + post.replace(/[?#].*$/, '') : 'k:' + keyOf(title, s.posterName || s.company || ''));
  if (db.prepare('SELECT 1 FROM hunt_signals WHERE key=?').get(key)) return { added: false };
  const rec = { kind: s.kind === 'predict' ? 'predict' : 'direct', title, need: clip(s.need, 800), service: clip(s.service, 80), brand: clip(s.brand, 40), company: clip(s.company, 160), poster_name: clip(s.posterName || s.poster_name, 120), poster_url: profile, post_url: post, platform: clip(s.platform || siteOf(post || profile), 60), phone: phoneOk(s.phone), email: emailOk(s.email), location: clip(s.location, 120), posted_at: clip(s.postedAt || s.posted_at, 20), quote: clip(s.quote, 600) };
  const sc = scoreSignal(rec);
  const r = db.prepare('INSERT INTO hunt_signals(key,kind,title,need,service,brand,company,poster_name,poster_url,post_url,platform,phone,email,location,posted_at,quote,score,factors,provider,owner,owner_id,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(key, rec.kind, rec.title, rec.need, sc.service, rec.brand, rec.company, rec.poster_name, rec.poster_url, rec.post_url, rec.platform, rec.phone, rec.email, rec.location, rec.posted_at, rec.quote, sc.score, JSON.stringify(sc.factors), provider || '', provider === 'manual' ? user?.name || '' : '', provider === 'manual' ? user?.id || null : null, 'new');
  if (s._sourceId) db.prepare('UPDATE hunt_signals SET source_id=? WHERE id=?').run(s._sourceId, Number(r.lastInsertRowid));
  return { id: Number(r.lastInsertRowid), added: true };
}

// ---------------- RSS ----------------
const decode = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();
export function parseRss(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)) {
    const it = m[0], tag = t => { const x = it.match(new RegExp('<' + t + '\\b[^>]*>([\\s\\S]*?)</' + t + '>', 'i')); return x ? x[1] : ''; };
    let link = decode(tag('link')); if (!link) { const h = it.match(/<link[^>]*href="([^"]+)"/i); link = h ? h[1] : ''; }
    out.push({ title: decode(tag('title')), link: okUrl(link.trim()), date: decode(tag('pubDate') || tag('published') || tag('updated')), desc: decode(tag('description') || tag('summary')).slice(0, 600) });
  }
  return out.filter(x => x.title && x.link);
}
async function fetchText(url, ms = 15000) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'user-agent': 'GokuCRM/4.3 (+' + config.publicUrl + ') RSS reader', accept: 'application/rss+xml, application/xml, text/xml, */*' }, redirect: 'follow' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } catch (e) { throw new Error(e.name === 'AbortError' ? 'quá thời gian chờ' : e.message); } finally { clearTimeout(t); }
}
export async function testSource(url) { const items = parseRss(await fetchText(okUrl(url) || 'x')); return { ok: true, items: items.length, sample: items.slice(0, 3).map(i => i.title) }; }
export async function runRss() {
  const c = getConf(), day = vnDay(), since = Date.now() - (config.hunter.days || 7) * 864e5;
  const inc = c.projectKeywords.map(strip), exc = c.excludeKeywords.map(strip);
  const res = [];
  let added = 0;
  for (const s of c.rss.filter(x => x.on)) {
    try {
      const items = parseRss(await fetchText(s.url));
      let n = 0;
      for (const it of items) {
        const t = strip(it.title + ' ' + it.desc);
        const hit = inc.filter(k => k && t.includes(k));
        if (!hit.length || exc.some(k => k && t.includes(k))) continue;
        const ts = Date.parse(it.date); if (ts && ts < since) continue;
        const r = db.prepare('INSERT OR IGNORE INTO hunt_news(url,title,site,published,summary,matched,found_day) VALUES(?,?,?,?,?,?,?)').run(it.link, clip(it.title, 300), siteOf(it.link) || s.name, ts ? new Date(ts).toISOString() : '', clip(it.desc, 600), hit.slice(0, 5).join(', '), day);
        if (r.changes) n++;
      }
      added += n; res.push({ name: s.name, ok: true, items: items.length, added: n });
    } catch (e) { res.push({ name: s.name, ok: false, error: e.message }); }
  }
  return { added, sources: res };
}

// ---------------- Các lệnh quét ----------------
function startRun(kind, provider, query, by) { return Number(db.prepare('INSERT INTO hunt_runs(kind,provider,query,by_user) VALUES(?,?,?,?)').run(kind, provider, clip(query, 400), by || 'hệ thống').lastInsertRowid); }
function endRun(id, o) { db.prepare("UPDATE hunt_runs SET finished_at=datetime('now'), status=?, found=?, added=?, cost=?, detail=?, error=? WHERE id=?").run(o.error ? 'error' : 'done', o.found || 0, o.added || 0, o.cost || 0, JSON.stringify(o.detail || {}).slice(0, 4000), o.error || null, id); }
const costOf = arr => arr.reduce((s, r) => s + (r.usage?.cost_usd || 0), 0);
const citeFix = (rec, cites) => { // gắn URL trích dẫn nếu bản ghi không tự ghi nguồn
  if ((!rec.sources || !rec.sources.length) && cites.length) {
    const n = strip(rec.name || rec.title || '').split(' ').filter(w => w.length > 3).slice(0, 3);
    const m = cites.filter(c => n.some(w => strip(c.title + ' ' + (c.quote || '')).includes(w))).slice(0, 3);
    if (m.length) rec.sources = m;
  }
  return rec;
};
function promptProjects(o, c) {
  return `Tìm các DỰ ÁN BẤT ĐỘNG SẢN MỚI xuất hiện trên thị trường Việt Nam trong ${o.days} ngày gần đây (công bố, ra mắt, mở bán, giới thiệu nhà mẫu, khởi công/động thổ, được duyệt quy hoạch, sắp bàn giao).
${o.region ? 'Khu vực: ' + o.region + '.' : 'Phạm vi: cả nước, ưu tiên ' + c.regions.slice(0, 8).join(', ') + '.'} ${o.segment ? 'Loại hình: ' + o.segment + '.' : ''} ${o.query ? 'Yêu cầu thêm: ' + o.query : ''}
Ưu tiên nguồn: báo điện tử (${c.sites.filter(s => s !== 'facebook.com').join(', ')}), fanpage / website chính thức của chủ đầu tư, mạng xã hội công khai.
Trả về JSON: {"projects":[{"name":"tên dự án","developer":"chủ đầu tư","developerWebsite":"","developerFanpage":"","developerPhone":"hotline công khai nếu có","province":"","district":"","type":"căn hộ/khu đô thị/đất nền/nghỉ dưỡng/KCN…","scale":"quy mô, số căn, diện tích","stage":"giai đoạn: công bố/ra mắt/mở bán/khởi công/bàn giao","eventDate":"YYYY-MM-DD","summary":"tóm tắt 1-2 câu","gokuFit":"vì sao chủ đầu tư có thể cần ảnh/phim/flycam/tour 360/3D","sources":[{"url":"","title":"","site":"","date":""}]}]}
Tối đa 15 dự án, không trùng lặp, mỗi dự án ít nhất 1 nguồn URL thật.`;
}
const JSON_PROJ = (extra) => `Trả về JSON: {"projects":[{"name":"tên dự án / công trình","category":"${extra.cat}","developer":"${extra.dev}","developerWebsite":"","developerFanpage":"","developerPhone":"hotline công khai nếu có","contractor":"${extra.contractor}","capital":"tổng mức / vốn đầu tư","province":"","district":"","type":"${extra.type}","scale":"quy mô","stage":"${extra.stage}","eventDate":"YYYY-MM-DD","summary":"tóm tắt 1-2 câu","gokuFit":"vì sao cần ảnh / phim / flycam tiến độ / tour 360 / 3D / phim khánh thành","sources":[{"url":"","title":"","site":"","date":""}]}]}
Tối đa 15 mục, không trùng lặp, mỗi mục ít nhất 1 nguồn URL thật.`;
function promptKeyworks(o, c) {
  return `Tìm các CÔNG TRÌNH TRỌNG ĐIỂM / dự án đầu tư công và hạ tầng lớn tại Việt Nam có tin mới trong ${o.days} ngày gần đây: cao tốc, vành đai, cầu, hầm, sân bay, cảng biển, đường sắt / metro, thuỷ lợi, năng lượng (điện gió, điện mặt trời, LNG), bệnh viện, trường học, trung tâm hành chính, công trình văn hoá – thể thao.
Sự kiện quan tâm: phê duyệt chủ trương, lựa chọn nhà thầu, khởi công, đạt mốc tiến độ, hợp long, thông xe, khánh thành, bàn giao.
${o.region ? 'Khu vực: ' + o.region + '.' : 'Phạm vi: cả nước.'} ${o.query ? 'Yêu cầu thêm: ' + o.query : ''}
Ưu tiên nguồn: báo điện tử, cổng thông tin Chính phủ / Bộ Xây dựng / Bộ GTVT / UBND tỉnh, website Ban quản lý dự án.
` + JSON_PROJ({ cat: 'trongdiem', dev: 'chủ đầu tư / Ban QLDA', contractor: 'nhà thầu chính / tổng thầu', type: 'cao tốc / cầu / sân bay / cảng / năng lượng / công trình công…', stage: 'phê duyệt / chọn thầu / khởi công / thông xe / khánh thành' });
}
function promptIndustrial(o, c) {
  return `Tìm các KHU CÔNG NGHIỆP, cụm công nghiệp, NHÀ MÁY, nhà xưởng, trung tâm logistics, data center tại Việt Nam có tin mới trong ${o.days} ngày gần đây: thành lập / phê duyệt KCN, khởi công hạ tầng, nhà đầu tư (kể cả FDI) ký thuê đất, khởi công / khánh thành nhà máy, mở rộng giai đoạn mới.
${o.region ? 'Khu vực: ' + o.region + '.' : 'Ưu tiên: Bắc Ninh, Bắc Giang, Hải Phòng, Hưng Yên, Quảng Ninh, Bình Dương, Đồng Nai, Long An, Bà Rịa – Vũng Tàu, Thanh Hoá, Nghệ An.'} ${o.query ? 'Yêu cầu thêm: ' + o.query : ''}
Ghi rõ chủ đầu tư hạ tầng KCN hoặc nhà đầu tư nhà máy, tổng thầu xây dựng (nếu có), vốn đầu tư, diện tích.
` + JSON_PROJ({ cat: 'kcn', dev: 'chủ đầu tư hạ tầng KCN / nhà đầu tư nhà máy', contractor: 'tổng thầu xây dựng', type: 'KCN / cụm CN / nhà máy / logistics / data center', stage: 'phê duyệt / khởi công / khánh thành / ký thuê đất / mở rộng' });
}
function promptDevelopers(o, c) {
  return `Lập danh sách CHỦ ĐẦU TƯ bất động sản tại Việt Nam đang có dự án mới hoặc hoạt động truyền thông mạnh trong ${o.days} ngày gần đây. ${o.region ? 'Khu vực: ' + o.region + '.' : ''} ${o.segment ? 'Loại hình: ' + o.segment + '.' : ''} ${o.query ? 'Yêu cầu thêm: ' + o.query : ''}
Với mỗi chủ đầu tư ghi website, fanpage chính thức, hotline / email công khai (nếu có), địa chỉ trụ sở và các dự án liên quan.
Trả về JSON: {"developers":[{"name":"","website":"","fanpage":"","phone":"","email":"","address":"","summary":"","projects":[{"name":"","province":"","stage":""}],"sources":[{"url":"","title":"","site":"","date":""}]}]}
Tối đa 15 chủ đầu tư, mỗi bản ghi phải có URL nguồn thật.`;
}
function promptDemand(o, c) {
  const kw = (o.query ? [o.query] : []).concat(c.demandKeywords).slice(0, 10);
  return `Tìm các BÀI ĐĂNG CÔNG KHAI trong ${o.days} ngày gần đây của người hoặc doanh nghiệp ĐANG CẦN THUÊ dịch vụ ${o.service || 'chụp ảnh kiến trúc, quay phim dự án, flycam, Tour 360, render 3D, phim tiến độ'} cho bất động sản / khách sạn / nội thất / nhà máy tại Việt Nam${o.region ? ' (khu vực ' + o.region + ')' : ''}.
Tìm trên Facebook (trang, nhóm CÔNG KHAI), diễn đàn, rao vặt, LinkedIn, TikTok, website tuyển đối tác… bằng các cụm: ${kw.map(k => '"' + k + '"').join(', ')}.
Với mỗi bài: tên người/đơn vị đăng, LINK BÀI ĐĂNG, LINK TRANG CÁ NHÂN / TRANG của người đăng (nếu thấy trong kết quả), số điện thoại hoặc email CHỈ khi được ghi công khai trong bài, trích dẫn ngắn nguyên văn thể hiện nhu cầu.
Phân loại kind: "direct" = đang tìm nhà cung cấp; "predict" = tín hiệu sắp cần (sắp khai trương, sắp mở bán, đang hoàn thiện…).
Trả về JSON: {"signals":[{"kind":"direct","title":"","need":"","service":"","company":"","posterName":"","posterProfileUrl":"","postUrl":"","platform":"facebook/forum/…","phone":"","email":"","location":"","postedAt":"YYYY-MM-DD","quote":""}]}
Tối đa 15 bài. Bỏ qua bài không có link. Không bịa thông tin liên hệ.`;
}
async function runKind(kind, o, by) {
  const c = getConf(), day = vnDay(), provider = o.provider || config.hunter.provider || 'claude';
  o.days = Math.max(1, Math.min(60, Number(o.days) || config.hunter.days || 7));
  const prompt = kind === 'projects' ? promptProjects(o, c) : kind === 'keyworks' ? promptKeyworks(o, c) : kind === 'industrial' ? promptIndustrial(o, c) : kind === 'developers' ? promptDevelopers(o, c) : promptDemand(o, c);
  const CAT = { projects: 'bds', keyworks: 'trongdiem', industrial: 'kcn' }[kind];
  const results = await ask(provider, { system: SYSTEM, prompt, web: true, username: by?.username || 'hệ thống', kind: 'hunter-' + kind });
  let found = 0, added = 0, errors = [];
  for (const r of results) {
    if (r.error) { errors.push(r.provider + ': ' + r.error); continue; }
    const d = r.data || {};
    if (CAT) for (const p of (d.projects || []).slice(0, 25)) { found++; const x = upsertProject({ ...citeFix(p, r.citations || []), _cat: CAT, category: p.category || CAT }, day, r.provider); if (x?.added) added++; }
    if (kind === 'developers') for (const v of (d.developers || []).slice(0, 25)) { found++; const x = upsertDeveloper(citeFix(v, r.citations || []), day, r.provider); if (x?.added) added++; for (const p of (v.projects || []).slice(0, 8)) upsertProject({ ...p, developer: v.name, sources: v.sources }, day, r.provider); }
    if (kind === 'demand') for (const s of (d.signals || []).slice(0, 25)) { found++; const x = upsertSignal(s, r.provider, by); if (x?.added) added++; }
    if (!r.data) errors.push(r.provider + ': AI không trả về JSON hợp lệ');
  }
  return { found, added, cost: costOf(results), errors, providers: results.map(r => ({ provider: r.provider, model: r.model, usage: r.usage, error: r.error, citations: (r.citations || []).length })) };
}
async function extractNews(by, provider) {
  const rows = db.prepare('SELECT * FROM hunt_news WHERE extracted=0 ORDER BY id DESC LIMIT 40').all();
  if (!rows.length) return { found: 0, added: 0, cost: 0 };
  const list = rows.map((n, i) => `${i + 1}. ${n.title} — ${n.summary || ''} (${n.url})`).join('\n');
  const prompt = `Dưới đây là các bài báo mới. Trích xuất các DỰ ÁN / CÔNG TRÌNH / KHU CÔNG NGHIỆP / NHÀ MÁY cụ thể được nhắc tới (bỏ qua bài phân tích chung, chính sách, giá cả chung).
${list}
Phân loại category: "bds" (bất động sản thương mại), "trongdiem" (công trình trọng điểm / đầu tư công / hạ tầng), "kcn" (khu công nghiệp / nhà máy / logistics).
Trả về JSON: {"projects":[{"name":"","category":"bds","developer":"chủ đầu tư / Ban QLDA","contractor":"","capital":"","province":"","district":"","type":"","scale":"","stage":"","eventDate":"","summary":"","gokuFit":"","articles":[số thứ tự bài]}]}`;
  const [r] = await ask(provider === 'both' ? 'claude' : provider, { system: SYSTEM, prompt, web: false, username: by?.username || 'hệ thống', kind: 'hunter-extract' });
  const d = r.data || {}; let found = 0, added = 0;
  const day = vnDay();
  for (const p of d.projects || []) {
    const arts = (p.articles || []).map(i => rows[Number(i) - 1]).filter(Boolean);
    if (!arts.length) continue;
    found++;
    const x = upsertProject({ ...p, sources: arts.map(a => ({ url: a.url, title: a.title, site: a.site, date: (a.published || '').slice(0, 10) })) }, day, r.provider + '+rss');
    if (x) { if (x.added) added++; for (const a of arts) db.prepare('UPDATE hunt_news SET project_key=? WHERE id=?').run(x.key, a.id); }
  }
  db.prepare(`UPDATE hunt_news SET extracted=1 WHERE id IN (${rows.map(() => '?').join(',')})`).run(...rows.map(r => r.id));
  return { found, added, cost: r.usage?.cost_usd || 0 };
}
const running = new Set();
/** Chạy nền; trả về id lần quét để giao diện theo dõi */
export function startScan(kind, o, by) {
  // V4.6.2: AI chọn không có khoá → tự dùng AI còn lại (vd chỉ có khoá OpenAI mà cấu hình mặc định là claude)
  const P0 = providers(); let provider = kind === 'rss' ? 'rss' : (o.provider || config.hunter.provider || 'claude');
  if (kind !== 'rss' && provider !== 'both' && !P0[provider]) provider = P0.claude ? 'claude' : P0.openai ? 'openai' : provider;
  if (provider === 'both' && !(P0.claude && P0.openai)) provider = P0.claude ? 'claude' : P0.openai ? 'openai' : provider;
  if (kind !== 'rss' && !(provider === 'both' ? providers().claude || providers().openai : providers()[provider])) throw new Error(provider === 'openai' ? 'Chưa cấu hình OpenAI API key.' : 'Chưa cấu hình khoá Claude.');
  const tag = kind + ':' + provider;
  if (running.has(tag)) throw new Error('Đang có lần quét cùng loại đang chạy, vui lòng đợi.');
  const srcNames = kind === 'sources' && Array.isArray(o.sourceIds) && o.sourceIds.length ? db.prepare(`SELECT name FROM hunt_sources WHERE id IN (${o.sourceIds.slice(0, 40).map(() => '?').join(',')})`).all(...o.sourceIds.slice(0, 40).map(Number)).map(x => x.name) : [];
  if (kind === 'sources' && !srcNames.length) throw new Error('Chọn ít nhất 1 nguồn trong danh sách.');
  const id = startRun(kind, provider, kind === 'sources' ? srcNames.length + ' nguồn: ' + srcNames.slice(0, 4).join(', ') + (srcNames.length > 4 ? '…' : '') + (o.goal && o.goal !== 'auto' ? ' · ' + PURPOSES[o.goal] : '') : [o.region, o.segment, o.service, o.query].filter(Boolean).join(' · '), by?.name);
  running.add(tag);
  (async () => {
    try {
      let r;
      if (kind === 'rss') { const x = await runRss(); let ex = { added: 0, cost: 0 }; if (providers().claude || providers().openai) { try { ex = await extractNews(by, providers().claude ? 'claude' : 'openai'); } catch (e) { x.extractError = e.message; } } r = { found: x.added, added: ex.added, cost: ex.cost, detail: x }; }
      else if (kind === 'daily') r = await daily(by, o);
      else if (kind === 'sources') { const x = await runSources(o, by); r = { found: x.found, added: x.added, cost: x.cost, detail: x, error: x.found === 0 && x.errors.length ? x.errors.join(' · ') : null }; }
      else { const x = await runKind(kind, o, by); r = { found: x.found, added: x.added, cost: x.cost, detail: x, error: x.found === 0 && x.errors.length ? x.errors.join(' · ') : null }; }
      endRun(id, r);
      if (by?.id && kind !== 'daily') notifyUsers([by.id], 'project_news', { title: '◎ Quét xong: ' + ({ keyworks: 'Công trình trọng điểm', industrial: 'Khu công nghiệp', sources: 'Theo danh sách nguồn', projects: 'Dự án BĐS mới', developers: 'Chủ đầu tư', demand: 'Nhu cầu khách hàng', rss: 'Báo điện tử' }[kind] || kind), body: `Tìm thấy ${r.found}, mới ${r.added}`, url: '/#marketing', tag: 'hunt-run-' + id }, getKey);
    } catch (e) { endRun(id, { error: e.message }); }
    finally { running.delete(tag); }
  })();
  return { ok: true, runId: id };
}
export function getRun(id) { const r = db.prepare('SELECT * FROM hunt_runs WHERE id=?').get(Number(id)); return r ? { ...r, detail: J(r.detail, {}) } : null; }
export function listRuns(limit = 30) { return db.prepare('SELECT * FROM hunt_runs ORDER BY id DESC LIMIT ?').all(limit).map(r => ({ ...r, detail: undefined })); }

// ---------------- V4.5 · Nguồn quét theo danh sách (nhóm Facebook, fanpage, diễn đàn, website…) ----------------
// Người dùng nhập danh sách link → AI chỉ quét đúng các nguồn đó, không đi quét cả nền tảng.
//  - Website / diễn đàn / trang tin / RSS công khai: máy chủ tải trực tiếp trang, AI đọc nội dung (không tốn lượt tìm web).
//  - Facebook / TikTok / LinkedIn / Zalo / YouTube… (cần đăng nhập, không được phép tự tải): AI tìm qua chỉ mục công khai của
//    công cụ tìm kiếm, GIỚI HẠN tên miền và đường dẫn của nguồn; kết quả ngoài nguồn bị loại.
export const PLATFORMS = { fb_group: 'Nhóm Facebook', fb_page: 'Fanpage / trang Facebook', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn', zalo: 'Zalo', instagram: 'Instagram', forum: 'Diễn đàn', rss: 'RSS', web: 'Website / trang tin' };
const SEARCH_ONLY = new Set(['fb_group', 'fb_page', 'tiktok', 'linkedin', 'zalo', 'instagram', 'youtube']);
export const PURPOSES = { demand: 'Nhu cầu khách hàng', projects: 'Dự án / chủ đầu tư', both: 'Cả hai' };
export function normSource(raw) {
  let u = String(raw || '').trim().replace(/^<|>$/g, '');
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) { if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u)) u = 'https://' + u; else return null; }
  let x; try { x = new URL(u); } catch { return null; }
  if (!/^https?:$/.test(x.protocol)) return null;
  let host = x.hostname.toLowerCase().replace(/^(www|m|mbasic|web|mobile)\./, '');
  if (host === 'fb.com') host = 'facebook.com';
  let path = x.pathname.replace(/\/+$/, '');
  let platform = 'web';
  if (host === 'facebook.com') {
    if (/^\/groups\//i.test(path)) { platform = 'fb_group'; path = path.match(/^\/groups\/[^/]+/i)[0]; }
    else if (path === '/profile.php' && x.searchParams.get('id')) { platform = 'fb_page'; path = '/profile.php?id=' + x.searchParams.get('id'); }
    else { platform = 'fb_page'; path = (path.match(/^\/[^/]+/) || [''])[0]; }
    if (!path || path === '/') return null;
    return { url: 'https://www.facebook.com' + path, key: 'facebook.com' + path.toLowerCase(), host, platform };
  }
  if (/(^|\.)tiktok\.com$/.test(host)) platform = 'tiktok';
  else if (/(^|\.)youtube\.com$|^youtu\.be$/.test(host)) platform = 'youtube';
  else if (/(^|\.)linkedin\.com$/.test(host)) platform = 'linkedin';
  else if (/(^|\.)zalo\.me$/.test(host)) platform = 'zalo';
  else if (/(^|\.)instagram\.com$/.test(host)) platform = 'instagram';
  else if (/\.(rss|xml)$|\/(rss|feed)(\/|$)/i.test(path)) platform = 'rss';
  else if (/forum|dien-?dan|diendan|webtretho|otofun|voz|tinhte|f\d+\.|\/threads?\//i.test(host + path)) platform = 'forum';
  const keep = platform === 'web' || platform === 'forum' || platform === 'rss' ? x.search : '';
  const url = x.protocol + '//' + x.host + path + keep;
  return { url, key: (host + path + keep).toLowerCase(), host, platform };
}
const purposeOf = v => { const t = strip(v); return PURPOSES[t] ? t : /nhu cau|khach|demand|lead/.test(t) ? 'demand' : /du an|chu dau tu|cdt|project|cong trinh|kcn/.test(t) ? 'projects' : /ca hai|both|tat ca/.test(t) ? 'both' : ''; };
/** Nhập danh sách: mỗi dòng "link | tên | mục đích | khu vực" (hoặc CSV / tab). Trả về số thêm mới, cập nhật, dòng bỏ qua */
export function importSources(user, b) {
  need(user, 'run');
  const rows = Array.isArray(b.items) ? b.items : String(b.text || '').replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(l => l && !/^#/.test(l)).map(l => {
    const parts = l.includes('|') ? l.split('|') : l.includes('\t') ? l.split('\t') : l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
    const urlIdx = parts.findIndex(p => /https?:\/\/|^[\w.-]+\.[a-z]{2,}\//i.test(p.trim()));
    const url = urlIdx >= 0 ? parts[urlIdx] : parts[0];
    const rest = parts.filter((_, i) => i !== (urlIdx >= 0 ? urlIdx : 0)).map(p => p.trim().replace(/^"|"$/g, ''));
    return { url, name: rest[0] || '', purpose: rest[1] || '', region: rest[2] || '', note: rest[3] || '', _line: l };
  });
  if (rows.length > 500) throw new Error('Tối đa 500 nguồn mỗi lần nhập.');
  if (db.prepare('SELECT COUNT(*) n FROM hunt_sources').get().n + rows.length > 3000) throw new Error('Danh sách nguồn đã gần giới hạn 3.000 – xoá bớt nguồn không dùng.');
  let added = 0, updated = 0; const skipped = [], ids = [], seenKeys = new Set();
  const defP = purposeOf(b.purpose) || 'both', defC = CATS[b.category] ? b.category : '', defR = clip(b.region, 80);
  for (const r of rows) {
    if (/^(link|url|đường dẫn)$/i.test(String(r.url || '').trim())) continue; // dòng tiêu đề CSV
    const n = normSource(String(r.url || '').replace(/^"|"$/g, ''));
    if (!n) { skipped.push({ line: clip(r._line || r.url, 120), reason: 'Link không hợp lệ' }); continue; }
    if (seenKeys.has(n.key)) { skipped.push({ line: clip(r._line || r.url, 120), reason: 'Trùng nguồn ở dòng trên' }); continue; }
    seenKeys.add(n.key);
    const purpose = purposeOf(r.purpose) || defP, name = clip(r.name, 160), region = clip(r.region, 80) || defR, note = clip(r.note, 300);
    const cur = db.prepare('SELECT * FROM hunt_sources WHERE url_key=?').get(n.key);
    // nguồn đã có: giữ tên đang dùng (đổi tên bằng nút Sửa), chỉ bổ sung thông tin còn trống
    if (cur) { db.prepare("UPDATE hunt_sources SET name=CASE WHEN COALESCE(name,'')='' THEN ? ELSE name END, purpose=?, category=COALESCE(NULLIF(category,''),NULLIF(?,'')), region=COALESCE(NULLIF(region,''),NULLIF(?,'')), note=COALESCE(NULLIF(note,''),NULLIF(?,'')), enabled=1 WHERE id=?").run(name, r.purpose ? purpose : cur.purpose, defC, region, note, cur.id); updated++; ids.push(cur.id); continue; }
    const x = db.prepare('INSERT INTO hunt_sources(url_key,url,name,platform,purpose,category,region,note,daily,added_by,added_by_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(n.key, n.url, name || n.host + (n.platform === 'fb_group' ? ' · ' + n.url.split('/groups/')[1] : ''), n.platform, purpose, defC, region, note, b.daily ? 1 : 0, user.name, user.id);
    added++; ids.push(Number(x.lastInsertRowid));
  }
  audit(user.username, 'hunter', 'sources-import', '', `+${added} ~${updated} x${skipped.length}`);
  return { ok: true, added, updated, skipped, ids };
}
export function listSources() { return db.prepare('SELECT * FROM hunt_sources ORDER BY enabled DESC, COALESCE(last_scan_at, created_at) DESC, id DESC').all(); }
export function updateSource(user, id, b) {
  need(user, 'run');
  const s = db.prepare('SELECT * FROM hunt_sources WHERE id=?').get(Number(id)); if (!s) throw new Error('Không tìm thấy nguồn.');
  const set = {};
  if (b.name !== undefined) set.name = clip(b.name, 160) || s.name;
  if (b.purpose !== undefined && PURPOSES[b.purpose]) set.purpose = b.purpose;
  if (b.category !== undefined) set.category = CATS[b.category] ? b.category : '';
  if (b.region !== undefined) set.region = clip(b.region, 80);
  if (b.note !== undefined) set.note = clip(b.note, 300);
  if (b.enabled !== undefined) set.enabled = b.enabled ? 1 : 0;
  if (b.daily !== undefined) set.daily = b.daily ? 1 : 0;
  if (b.url !== undefined) { const n = normSource(b.url); if (!n) throw new Error('Link không hợp lệ.'); const dup = db.prepare('SELECT id FROM hunt_sources WHERE url_key=? AND id<>?').get(n.key, s.id); if (dup) throw new Error('Link này đã có trong danh sách.'); Object.assign(set, { url: n.url, url_key: n.key, platform: n.platform }); }
  const k = Object.keys(set); if (k.length) db.prepare(`UPDATE hunt_sources SET ${k.map(x => x + '=?').join(',')} WHERE id=?`).run(...k.map(x => set[x]), s.id);
  return { ok: true };
}
export function deleteSources(user, ids) {
  need(user, 'run');
  const list = (Array.isArray(ids) ? ids : [ids]).map(Number).filter(Boolean).slice(0, 500);
  const r = rights(user); let n = 0;
  for (const id of list) { const s = db.prepare('SELECT * FROM hunt_sources WHERE id=?').get(id); if (!s) continue; if (!r.approve && s.added_by_id !== user.id) throw new Error('Chỉ xoá được nguồn do mình thêm (Trưởng phòng xoá được mọi nguồn).'); db.prepare('UPDATE hunt_signals SET source_id=NULL WHERE source_id=?').run(id); n += db.prepare('DELETE FROM hunt_sources WHERE id=?').run(id).changes; }
  audit(user.username, 'hunter', 'sources-delete', '', String(n));
  return { ok: true, removed: n };
}
function htmlToText(html, base) {
  const links = []; const seen = new Set();
  for (const m of String(html).matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(decode(m[1]), base).href; } catch { continue; }
    const t = decode(m[2]).slice(0, 120); if (!/^https?:/.test(u) || seen.has(u) || t.length < 6) continue;
    seen.add(u); links.push({ u, t }); if (links.length >= 150) break;
  }
  const body = String(html).replace(/<(script|style|noscript|svg|head|nav|footer)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|article|section)>/gi, '\n');
  return { text: decode(body.replace(/\n/g, ' ¶ ')).replace(/( ¶ )+/g, '\n').slice(0, 14000), links };
}
// V4.6.2: chặn quét địa chỉ nội bộ (127.x, 10.x, 192.168.x, 169.254.x – metadata máy chủ…) qua danh sách nguồn (SSRF)
const isPrivateIp = ip => /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip) || /^(::1?$|f[cd]|fe80|::ffff:(127|10|192\.168|169\.254)\.)/i.test(ip);
async function assertPublicUrl(u) {
  if (/^(1|true|yes)$/i.test(process.env.HUNTER_ALLOW_PRIVATE_URLS || '')) return;
  const h = new URL(u).hostname.replace(/^\[|\]$/g, '');
  if (/^localhost$/i.test(h)) throw new Error('không quét địa chỉ nội bộ');
  const { lookup } = await import('node:dns/promises');
  const addrs = await lookup(h, { all: true }).catch(() => []);
  if (addrs.some(a => isPrivateIp(a.address))) throw new Error('không quét địa chỉ nội bộ');
}
async function fetchPage(url) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    await assertPublicUrl(url);
    const r = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (compatible; GokuCRM/4.5; +' + config.publicUrl + ')', accept: 'text/html,application/xhtml+xml,application/rss+xml,application/xml;q=0.9,*/*;q=0.8', 'accept-language': 'vi-VN,vi;q=0.9' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (r.url && r.url !== url) await assertPublicUrl(r.url);
    const len = Number(r.headers.get('content-length') || 0); if (len > 3e6) throw new Error('trang quá lớn');
    const html = (await r.text()).slice(0, 3e6);
    if (/<(rss|feed)\b/i.test(html.slice(0, 2000))) { const items = parseRss(html); return { text: items.map((i, n) => `[${n + 1}] ${i.title} — ${i.desc} (${i.link}) ${i.date}`).join('\n').slice(0, 14000), links: items.map(i => ({ u: i.link, t: i.title })), final: r.url }; }
    const x = htmlToText(html, r.url || url);
    if (/đăng nhập|log ?in|sign ?in/i.test(x.text.slice(0, 600)) && x.text.length < 1500) throw new Error('trang yêu cầu đăng nhập');
    return { ...x, final: r.url || url };
  } catch (e) { throw new Error(e.name === 'AbortError' ? 'quá thời gian chờ' : e.message); } finally { clearTimeout(t); }
}
const sourceJson = goal => (goal !== 'projects' ? `"signals":[{"sourceNo":1,"kind":"direct","title":"","need":"","service":"","company":"","posterName":"","posterProfileUrl":"","postUrl":"","platform":"","phone":"","email":"","location":"","postedAt":"YYYY-MM-DD","quote":""}]` : '') + (goal === 'both' ? ',' : '') +
  (goal !== 'demand' ? `"projects":[{"sourceNo":1,"name":"","category":"bds|trongdiem|kcn","developer":"","contractor":"","capital":"","province":"","district":"","type":"","stage":"","eventDate":"","summary":"","gokuFit":"","sources":[{"url":"","title":"","date":""}]}]` : '');
const goalText = goal => ({ demand: 'NHU CẦU KHÁCH HÀNG: bài đăng của người / doanh nghiệp đang cần thuê chụp ảnh kiến trúc, quay phim, flycam, Tour 360, render 3D, phim tiến độ (kind "direct") hoặc tín hiệu sắp cần như sắp khai trương, sắp mở bán (kind "predict")', projects: 'DỰ ÁN / CÔNG TRÌNH MỚI: dự án bất động sản, công trình trọng điểm, khu công nghiệp / nhà máy kèm chủ đầu tư', both: 'cả NHU CẦU KHÁCH HÀNG (bài đăng đang cần thuê chụp ảnh, quay phim, flycam, Tour 360, 3D) và DỰ ÁN / CÔNG TRÌNH MỚI kèm chủ đầu tư' }[goal]);
function inSource(src, url) {
  const n = normSource(url); if (!n) return false;
  const sk = src.url_key;
  if (src.platform === 'fb_group' || src.platform === 'fb_page') return n.key.startsWith(sk) || (src.platform === 'fb_page' && n.host === 'facebook.com' && /\/(posts|videos|photos|permalink)/.test(url) && url.toLowerCase().includes(sk.split('/').pop()));
  const sh = sk.split('/')[0];
  return n.host === sh || n.host.endsWith('.' + sh) || sh.endsWith('.' + n.host);
}
function saveSourceResults(data, list, provider, by, goal, mode, stat) {
  const day = vnDay();
  const pick = r => { const i = Number(r.sourceNo) - 1; return list[i] || (list.length === 1 ? list[0] : list.find(s => inSource(s, r.postUrl || r.posterProfileUrl || (r.sources || [])[0]?.url || ''))); };
  if (goal !== 'projects') for (const sg of (data.signals || []).slice(0, 40)) {
    const src = pick(sg); stat.found++;
    if (!src) { stat.dropped++; continue; }
    const post = okUrl(sg.postUrl);
    // AI chỉ được trả bài nằm trong nguồn; trang tải trực tiếp: dùng link bài hoặc chính trang nguồn
    if (mode === 'search' && !(post && inSource(src, post))) { stat.dropped++; continue; }
    const x = upsertSignal({ ...sg, _key: post ? '' : 's:' + src.id + ':' + keyOf(sg.title || sg.need, sg.posterName || sg.company || ''), postUrl: post || src.url, platform: sg.platform || PLATFORMS[src.platform], location: sg.location || src.region, _sourceId: src.id }, provider, by);
    const k = stat.per[src.id] || (stat.per[src.id] = { found: 0, added: 0 }); k.found++;
    if (x?.added) { stat.added++; k.added++; }
  }
  if (goal !== 'demand') for (const p of (data.projects || []).slice(0, 40)) {
    const src = pick(p); stat.found++;
    if (!src) { stat.dropped++; continue; }
    const srcs = (p.sources || []).filter(s => okUrl(s?.url) && (mode === 'fetch' || inSource(src, s.url)));
    if (mode === 'search' && !srcs.length) { stat.dropped++; continue; }
    const x = upsertProject({ ...p, _cat: src.category || '', category: p.category || src.category || '', province: p.province || src.region, sources: srcs.concat([{ url: src.url, title: 'Nguồn: ' + (src.name || src.url) }]) }, day, provider + '+nguồn');
    const k = stat.per[src.id] || (stat.per[src.id] = { found: 0, added: 0 }); k.found++;
    if (x?.added) { stat.added++; k.added++; }
  }
}
async function runSources(o, by) {
  const c = getConf(), provider = o.provider || config.hunter.provider || 'claude', days = Math.max(1, Math.min(60, Number(o.days) || 7));
  const ids = (Array.isArray(o.sourceIds) ? o.sourceIds : []).map(Number).filter(Boolean).slice(0, 40);
  const list = ids.length ? db.prepare(`SELECT * FROM hunt_sources WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) : db.prepare('SELECT * FROM hunt_sources WHERE enabled=1 AND daily=1 ORDER BY COALESCE(last_scan_at,\'\') LIMIT 40').all();
  if (!list.length) throw new Error('Chưa chọn nguồn nào để quét.');
  const stat = { found: 0, added: 0, dropped: 0, cost: 0, per: {}, errors: [], modes: {} };
  const goalOf = s => (o.goal && PURPOSES[o.goal] ? o.goal : s.purpose) || 'both';
  const fetchable = list.filter(s => !SEARCH_ONLY.has(s.platform)), searchList = list.filter(s => SEARCH_ONLY.has(s.platform));
  const user = by?.username || 'hệ thống', single = provider === 'both' ? (providers().claude ? 'claude' : 'openai') : provider;
  const extra = [o.service ? 'Dịch vụ quan tâm: ' + o.service + '.' : '', o.query ? 'Yêu cầu thêm: ' + clip(o.query, 300) : ''].filter(Boolean).join(' ');
  // 1) tải trực tiếp trang công khai → AI đọc (rẻ, không tìm web)
  for (const s of fetchable) {
    const goal = goalOf(s);
    try {
      const pg = await fetchPage(s.url);
      if (pg.text.replace(/\s/g, '').length < 200) throw new Error('trang gần như không có nội dung (có thể tải bằng JavaScript)');
      const prompt = `Dưới đây là nội dung trang "${s.name || s.url}" (${PLATFORMS[s.platform]}) – ${pg.final}, tải lúc ${new Date().toISOString().slice(0, 16)}.
Chỉ dựa vào nội dung này, tìm ${goalText(goal)} trong khoảng ${days} ngày gần đây (bỏ qua bài cũ nếu thấy ngày). ${extra}
Link bài (postUrl / sources.url) phải lấy từ DANH SÁCH LIÊN KẾT bên dưới; không có thì để trống. Không bịa tên, số điện thoại, email.
--- NỘI DUNG ---
${pg.text}
--- DANH SÁCH LIÊN KẾT ---
${pg.links.slice(0, 150).map(l => l.u + ' — ' + l.t).join('\n')}
--- HẾT ---
Trả về JSON: {${sourceJson(goal)}} (sourceNo luôn = 1). Không có gì phù hợp thì trả mảng rỗng.`;
      const [r] = await ask(single, { system: SYSTEM, prompt, web: false, username: user, kind: 'hunter-source' });
      stat.cost += r.usage?.cost_usd || 0;
      const before = stat.added;
      saveSourceResults(r.data || {}, [s], r.provider, by, goal, 'fetch', stat);
      stat.modes[s.id] = 'fetch';
      db.prepare("UPDATE hunt_sources SET last_scan_at=datetime('now'), last_found=?, last_added=?, last_error=NULL, last_mode='fetch', scans=scans+1, total_added=total_added+? WHERE id=?").run(stat.per[s.id]?.found || 0, stat.added - before, stat.added - before, s.id);
    } catch (e) { searchList.push({ ...s, _fallback: e.message }); }
  }
  // 2) nền tảng cần đăng nhập (Facebook…) hoặc trang tải lỗi → AI tìm web, giới hạn tên miền + đường dẫn của nguồn
  for (let i = 0; i < searchList.length; i += 5) {
    const batch = searchList.slice(i, i + 5), goal = batch.every(s => goalOf(s) === 'demand') ? 'demand' : batch.every(s => goalOf(s) === 'projects') ? 'projects' : 'both';
    const domains = [...new Set(batch.map(s => s.url_key.split('/')[0]))];
    const kw = goal === 'projects' ? c.projectKeywords.slice(0, 8) : c.demandKeywords.slice(0, 8);
    const prompt = `CHỈ tìm trong ${batch.length} nguồn dưới đây, KHÔNG tìm ở nơi khác (không quét toàn bộ ${domains.join(', ')}):
${batch.map((s, n) => `${n + 1}. ${s.url} — ${s.name || ''} (${PLATFORMS[s.platform]}${s.region ? ', ' + s.region : ''})`).join('\n')}
Mục tiêu: ${goalText(goal)} trong ${days} ngày gần đây. ${extra}
Cách tìm: truy vấn kèm đường dẫn nguồn, ví dụ "site:${batch[0].url.replace(/^https?:\/\/(www\.)?/, '')} ${kw[0] || 'cần tìm'}"; thử các cụm: ${kw.map(k => '"' + k + '"').join(', ')}.
Chỉ ghi bài có link nằm trong đúng nguồn (với nhóm Facebook: link dạng ${batch.find(s => s.platform === 'fb_group')?.url || 'https://www.facebook.com/groups/…'}/posts/…). Chỉ bài CÔNG KHAI đã được lập chỉ mục; nhóm kín sẽ không có kết quả – khi đó trả mảng rỗng, không đoán.
sourceNo = số thứ tự nguồn ở trên.
Trả về JSON: {${sourceJson(goal)}}. Tối đa 15 mục mỗi loại.`;
    try {
      const results = await ask(provider, { system: SYSTEM, prompt, web: true, domains, username: user, kind: 'hunter-source' });
      stat.cost += costOf(results);
      const before = { ...Object.fromEntries(batch.map(s => [s.id, stat.per[s.id]?.added || 0])) };
      for (const r of results) { if (r.error) { stat.errors.push(r.provider + ': ' + r.error); continue; } saveSourceResults(r.data || {}, batch, r.provider, by, goal, 'search', stat); }
      for (const s of batch) { stat.modes[s.id] = s._fallback ? 'search (tải trang lỗi: ' + s._fallback + ')' : 'search'; const add = (stat.per[s.id]?.added || 0) - before[s.id]; db.prepare("UPDATE hunt_sources SET last_scan_at=datetime('now'), last_found=?, last_added=?, last_error=?, last_mode=?, scans=scans+1, total_added=total_added+? WHERE id=?").run(stat.per[s.id]?.found || 0, add, s._fallback ? 'Không tải trực tiếp được (' + s._fallback + ') – đã chuyển sang AI tìm kiếm' : null, 'search', add, s.id); }
    } catch (e) { stat.errors.push(e.message); for (const s of batch) db.prepare("UPDATE hunt_sources SET last_scan_at=datetime('now'), last_error=?, scans=scans+1 WHERE id=?").run(clip(e.message, 300), s.id); }
  }
  return { ...stat, sources: list.length };
}

// ---------------- Quét hằng ngày & bảng tin ----------------
async function daily(by, o = {}) {
  const out = { steps: [] }; let added = 0, found = 0, cost = 0;
  try { const x = await runRss(); out.steps.push({ step: 'rss', ...x }); found += x.added; } catch (e) { out.steps.push({ step: 'rss', error: e.message }); }
  const want = config.hunter.provider || 'claude', P = providers();
  const prov = want === 'both' ? (P.claude && P.openai ? 'both' : P.claude ? 'claude' : 'openai') : (P[want] ? want : (P.claude ? 'claude' : 'openai'));
  const single = prov === 'both' ? 'claude' : prov;
  if (P.claude || P.openai) {
    try { const x = await extractNews(by, single); out.steps.push({ step: 'extract', ...x }); added += x.added; cost += x.cost; } catch (e) { out.steps.push({ step: 'extract', error: e.message }); }
    const cats = getConf().dailyCats || ['bds', 'trongdiem', 'kcn'];
    for (const [cat, kind] of [['bds', 'projects'], ['trongdiem', 'keyworks'], ['kcn', 'industrial']]) {
      if (!cats.includes(cat)) continue;
      try { const x = await runKind(kind, { provider: prov, days: 3 }, by); out.steps.push({ step: kind, found: x.found, added: x.added, cost: x.cost, errors: x.errors }); added += x.added; found += x.found; cost += x.cost; } catch (e) { out.steps.push({ step: kind, error: e.message }); }
    }
    if (db.prepare('SELECT COUNT(*) n FROM hunt_sources WHERE enabled=1 AND daily=1').get().n) { try { const x = await runSources({ provider: prov, days: 2 }, by); out.steps.push({ step: 'sources', sources: x.sources, found: x.found, added: x.added, cost: x.cost, errors: x.errors }); added += x.added; found += x.found; cost += x.cost; } catch (e) { out.steps.push({ step: 'sources', error: e.message }); } }
    if (config.hunter.dailyDemand) { try { const x = await runKind('demand', { provider: prov, days: 7 }, by); out.steps.push({ step: 'demand', found: x.found, added: x.added, cost: x.cost }); cost += x.cost; } catch (e) { out.steps.push({ step: 'demand', error: e.message }); } }
  }
  const dg = await buildDigest(vnDay(), by);
  out.digest = dg.stats;
  const users = db.prepare('SELECT * FROM users WHERE active=1').all().filter(u => rights(u).board).map(u => u.id);
  notifyUsers(users, 'project_news', { title: '📰 Bảng tin dự án ' + vnDay().split('-').reverse().join('/'), body: `${dg.stats.newProjects} dự án mới · ${dg.stats.news} tin báo · ${dg.stats.newSignals} nhu cầu khách`, url: '/#marketing', tag: 'digest-' + vnDay() }, getKey);
  return { found, added, cost, detail: out };
}
export async function buildDigest(day, by) {
  const projects = db.prepare('SELECT * FROM hunt_projects WHERE first_seen=? ORDER BY id DESC').all(day);
  const news = db.prepare('SELECT COUNT(*) n FROM hunt_news WHERE found_day=?').get(day).n;
  const sig = db.prepare("SELECT COUNT(*) n FROM hunt_signals WHERE substr(found_at,1,10)=?").get(day).n;
  const devs = db.prepare('SELECT COUNT(*) n FROM hunt_developers WHERE first_seen=?').get(day).n;
  const stats = { newProjects: projects.length, news, newSignals: sig, newDevelopers: devs };
  let summary = '';
  if (projects.length && (providers().claude || providers().openai)) {
    try {
      const prov = providers().claude ? 'claude' : 'openai';
      const [r] = await ask(prov, { system: 'Bạn là trưởng nhóm nghiên cứu thị trường của Goku. Viết bản tin ngắn bằng tiếng Việt, súc tích, có gạch đầu dòng. Chỉ dùng dữ liệu được cung cấp.', prompt: 'Tóm tắt bảng tin dự án bất động sản mới hôm nay cho đội Sales & Marketing Goku (tối đa 120 từ), nêu 3 dự án đáng tiếp cận nhất và lý do (Goku làm ảnh, phim, flycam, tour 360, 3D):\n' + projects.slice(0, 30).map(p => `- ${p.name} | CĐT: ${p.developer || '?'} | ${p.province || ''} | ${p.type || ''} | ${p.stage || ''} | ${p.summary || ''}`).join('\n') + '\nTrả về JSON {"summary":"..."}', web: false, username: by?.username || 'hệ thống', kind: 'hunter-digest' });
      summary = clip(r.data?.summary || r.text, 1500);
    } catch (e) { summary = ''; }
  }
  if (!summary) summary = projects.length ? `Hôm nay ghi nhận ${projects.length} dự án mới: ` + projects.slice(0, 5).map(p => p.name + (p.developer ? ' (' + p.developer + ')' : '')).join('; ') + (projects.length > 5 ? '…' : '.') : 'Hôm nay chưa ghi nhận dự án mới.';
  db.prepare("INSERT INTO hunt_digest(day,summary,stats) VALUES(?,?,?) ON CONFLICT(day) DO UPDATE SET summary=excluded.summary, stats=excluded.stats, created_at=datetime('now')").run(day, summary, JSON.stringify(stats));
  return { summary, stats };
}
let lastTick = '';
export function startHunterScheduler() {
  const tick = () => {
    try {
      if (!config.hunter.enabled) return;
      const day = vnDay(), last = db.prepare("SELECT v FROM settings WHERE k='hunter.lastDaily'").get()?.v;
      if (last === day || lastTick === day || vnTime() < (config.hunter.dailyTime || '06:30')) return;
      lastTick = day;
      db.prepare("INSERT INTO settings(k,v,updated_by,updated_at) VALUES('hunter.lastDaily',?, 'scheduler', datetime('now')) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at").run(day);
      startScan('daily', {}, null);
    } catch (e) { console.error('[hunter]', e.message); }
  };
  setInterval(tick, 60000).unref();
  setTimeout(tick, 15000).unref();
}

// ---------------- Đọc dữ liệu ----------------
const projOut = p => ({ ...p, sources: J(p.sources, []), research: p.research ? J(p.research, null) : null });
export function board(day, days = 1) {
  day = /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? day : vnDay();
  const from = new Date(Date.parse(day) - (Math.max(1, Math.min(31, days)) - 1) * 864e5).toISOString().slice(0, 10);
  const projects = db.prepare("SELECT * FROM hunt_projects WHERE first_seen BETWEEN ? AND ? AND status<>'ignored' ORDER BY first_seen DESC, id DESC LIMIT 300").all(from, day).map(projOut);
  const updated = db.prepare("SELECT * FROM hunt_projects WHERE last_seen BETWEEN ? AND ? AND first_seen < ? AND status<>'ignored' ORDER BY last_seen DESC LIMIT 60").all(from, day, from).map(projOut);
  const news = db.prepare('SELECT * FROM hunt_news WHERE found_day BETWEEN ? AND ? ORDER BY COALESCE(published,found_at) DESC LIMIT 150').all(from, day);
  const dg = db.prepare('SELECT * FROM hunt_digest WHERE day=?').get(day);
  const calendar = db.prepare("SELECT first_seen d, COUNT(*) n FROM hunt_projects WHERE first_seen >= date(?, '-45 day') GROUP BY first_seen ORDER BY first_seen DESC").all(day);
  const totals = { projects: db.prepare('SELECT COUNT(*) n FROM hunt_projects').get().n, developers: db.prepare('SELECT COUNT(*) n FROM hunt_developers').get().n, signals: db.prepare("SELECT COUNT(*) n FROM hunt_signals WHERE status IN ('new','review','approved')").get().n };
  const last = db.prepare("SELECT * FROM hunt_runs WHERE status='done' ORDER BY id DESC LIMIT 1").get();
  // ❤ Tiềm năng: mọi dự án đã được đánh dấu (không phụ thuộc ngày)
  const potential = db.prepare("SELECT * FROM hunt_projects WHERE potential=1 AND status<>'ignored' ORDER BY potential_at DESC LIMIT 300").all().map(projOut);
  const potentialDevs = db.prepare("SELECT d.*, (SELECT COUNT(*) FROM hunt_projects p WHERE p.developer_key=d.key) projects FROM hunt_developers d WHERE potential=1 ORDER BY potential_at DESC LIMIT 200").all().map(projOut);
  return { ok: true, day, from, projects, updated, potential, potentialDevs, news, digest: dg ? { summary: dg.summary, stats: J(dg.stats, {}), at: dg.created_at } : null, calendar, totals, lastRun: last ? { at: last.finished_at, kind: last.kind } : null };
}
export function listProjects(q = {}) {
  const w = ['1=1'], a = [];
  if (q.q) { w.push('(name LIKE ? OR developer LIKE ? OR province LIKE ? OR summary LIKE ?)'); const k = '%' + q.q + '%'; a.push(k, k, k, k); }
  if (q.status) { w.push('status=?'); a.push(q.status); } else w.push("status<>'ignored'");
  if (q.province) { w.push('province LIKE ?'); a.push('%' + q.province + '%'); }
  if (q.type) { w.push('type LIKE ?'); a.push('%' + q.type + '%'); }
  if (q.developer) { w.push('developer_key=?'); a.push(q.developer); }
  if (q.category && CATS[q.category]) { w.push('category=?'); a.push(q.category); }
  if (q.potential === '1') w.push('potential=1');
  return db.prepare(`SELECT * FROM hunt_projects WHERE ${w.join(' AND ')} ORDER BY last_seen DESC, id DESC LIMIT ? OFFSET ?`).all(...a, Math.min(500, Number(q.limit) || 200), Number(q.offset) || 0).map(projOut);
}
export function listDevelopers(q = {}) {
  const w = ['1=1'], a = [];
  if (q.q) { w.push('(d.name LIKE ? OR d.address LIKE ? OR d.summary LIKE ?)'); const k = '%' + q.q + '%'; a.push(k, k, k); }
  if (q.status) { w.push('d.status=?'); a.push(q.status); } else w.push("d.status<>'ignored'");
  if (q.potential === '1') w.push('d.potential=1');
  return db.prepare(`SELECT d.*, (SELECT COUNT(*) FROM hunt_projects p WHERE p.developer_key=d.key) projects, (SELECT GROUP_CONCAT(name, ' · ') FROM (SELECT name FROM hunt_projects p WHERE p.developer_key=d.key ORDER BY last_seen DESC LIMIT 4)) project_names FROM hunt_developers d WHERE ${w.join(' AND ')} ORDER BY d.last_seen DESC, projects DESC LIMIT ?`).all(...a, Math.min(500, Number(q.limit) || 200)).map(projOut);
}
export function listSignals(user, q = {}) {
  const r = rights(user), w = ['1=1'], a = [];
  if (!r.approve && user.role !== 'admin') { w.push('(owner_id IS NULL OR owner_id=?)'); a.push(user.id); } // nhân viên: kho chung chưa ai nhận + của mình
  if (q.status) { w.push('status=?'); a.push(q.status); }
  if (q.kind) { w.push('kind=?'); a.push(q.kind); }
  if (q.q) { w.push('(title LIKE ? OR need LIKE ? OR poster_name LIKE ? OR company LIKE ?)'); const k = '%' + q.q + '%'; a.push(k, k, k, k); }
  return db.prepare(`SELECT *, (SELECT name FROM hunt_sources src WHERE src.id=hunt_signals.source_id) source_name, (SELECT url FROM hunt_sources src WHERE src.id=hunt_signals.source_id) source_url FROM hunt_signals WHERE ${w.join(' AND ')} ORDER BY CASE status WHEN 'review' THEN 0 WHEN 'new' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END, score DESC, id DESC LIMIT 300`).all(...a).map(s => ({ ...s, factors: J(s.factors, []) }));
}

// ---------------- Cập nhật & chuyển Lead ----------------
const ST = { new: 'Chưa xác minh', review: 'Chờ duyệt', approved: 'Đã duyệt', converted: 'Đã chuyển Lead', rejected: 'Loại bỏ' };
export function updateSignal(user, id, b) {
  const s = db.prepare('SELECT * FROM hunt_signals WHERE id=?').get(Number(id)); if (!s) throw new Error('Không tìm thấy nhu cầu.');
  const r = rights(user);
  if (!r.approve && s.owner_id && s.owner_id !== user.id) throw new Error('Nhu cầu này đã do nhân viên khác phụ trách.');
  const set = {};
  if (b.claim) { need(user, 'run'); if (s.owner_id && s.owner_id !== user.id && !r.approve) throw new Error('Đã có người nhận.'); set.owner = user.name; set.owner_id = user.id; }
  for (const k of ['note', 'contact_channel', 'service', 'brand']) if (b[k] !== undefined) { need(user, 'run'); set[k] = clip(b[k], k === 'note' ? 1500 : 160); }
  if (b.phone !== undefined) set.phone = phoneOk(b.phone);
  if (b.email !== undefined) set.email = emailOk(b.email);
  if (b.status && b.status !== s.status) {
    const to = b.status;
    if (to === 'review') { need(user, 'run'); if (s.status !== 'new') throw new Error('Chỉ gửi duyệt nhu cầu chưa xác minh.'); if (!(b.contact_channel || s.contact_channel || s.phone || s.email || s.poster_url)) throw new Error('Ghi kênh tiếp cận (link trang cá nhân, hotline, email…) trước khi gửi duyệt.'); if (!s.owner_id) { set.owner = user.name; set.owner_id = user.id; } }
    else if (['approved', 'rejected'].includes(to)) { need(user, 'approve'); if (!['review', 'new'].includes(s.status)) throw new Error('Trạng thái không hợp lệ.'); set.reviewed_by = user.name; set.reviewed_at = new Date().toISOString(); }
    else if (to === 'new') { need(user, 'run'); if (!['review', 'rejected'].includes(s.status)) throw new Error('Không mở lại được.'); }
    else throw new Error('Trạng thái không hợp lệ.');
    set.status = to;
  }
  const keys = Object.keys(set); if (!keys.length) return { ok: true };
  db.prepare(`UPDATE hunt_signals SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`).run(...keys.map(k => set[k]), s.id);
  audit(user.username, 'hunter', 'signal', s.id, keys.join(','));
  return { ok: true };
}
export function deleteSignal(user, id) { need(user, 'approve'); const n = db.prepare('DELETE FROM hunt_signals WHERE id=?').run(Number(id)).changes; audit(user.username, 'hunter', 'delete-signal', id, ''); return { ok: true, removed: n }; }
export function updateEntity(user, table, id, b) {
  const t = table === 'projects' ? 'hunt_projects' : 'hunt_developers';
  const row = db.prepare(`SELECT * FROM ${t} WHERE id=?`).get(Number(id)); if (!row) throw new Error('Không tìm thấy.');
  const r = rights(user), rs = row.research ? J(row.research, null) : null;
  const assignee = rs && rs.userId === user.id;
  // người được giao tìm hiểu (Sales / MKT) được ghi kết quả dù không có quyền vận hành
  if (b.finding !== undefined) {
    if (!assignee && !r.run) need(user, 'run');
    const text = clip(b.finding, 2000); if (!text) throw new Error('Nhập nội dung tìm hiểu.');
    const next = rs || { findings: [] }; next.findings = (next.findings || []).concat([{ by: user.name, at: new Date().toISOString(), text }]).slice(-50);
    if (b.done && assignee) next.doneAt = new Date().toISOString();
    db.prepare(`UPDATE ${t} SET research=? WHERE id=?`).run(JSON.stringify(next), row.id);
    audit(user.username, 'hunter', 'finding', table + ':' + row.id, '');
    return { ok: true };
  }
  need(user, 'run');
  const set = {};
  if (b.status && ['new', 'following', 'contacted', 'ignored', 'converted'].includes(b.status)) set.status = b.status;
  if (b.note !== undefined) set.note = clip(b.note, 1500);
  if (b.claim) set.owner = user.name;
  if (b.potential !== undefined) { set.potential = b.potential ? 1 : 0; set.potential_by = b.potential ? user.name : null; set.potential_at = b.potential ? new Date().toISOString() : null; }
  if (b.category !== undefined && table === 'projects' && CATS[b.category]) set.category = b.category;
  const keys = Object.keys(set); if (keys.length) db.prepare(`UPDATE ${t} SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`).run(...keys.map(k => set[k]), row.id);
  if (b.potential !== undefined) audit(user.username, 'hunter', b.potential ? 'potential' : 'unpotential', table + ':' + row.id, row.name);
  return { ok: true };
}
/** Việc tìm hiểu được giao cho chính người dùng (Sales / Account không cần vào Phòng Marketing) */
export function myResearch(user) {
  const q = t => db.prepare(`SELECT * FROM ${t} WHERE research IS NOT NULL AND json_extract(research,'$.userId')=? ORDER BY json_extract(research,'$.at') DESC LIMIT 100`).all(user.id).map(projOut);
  return { ok: true, projects: q('hunt_projects'), developers: q('hunt_developers') };
}
/** Người có thể được giao tìm hiểu sâu: Sales, Marketing, Account */
export function assignees() {
  return db.prepare("SELECT id, name, role, team FROM users WHERE active=1 ORDER BY role, name").all().filter(u => /^(sales|mkt_|account_)/.test(u.role)); // LIKE coi '_' là ký tự đại diện → lọc bằng regex
}
/** Giao nhiệm vụ tìm hiểu sâu chủ đầu tư / dự án: tạo việc trong "Việc cần làm" (Sales, Account) hoặc "Giao việc" Phòng Marketing (MKT) */
export function assignResearch(user, table, id, b) {
  need(user, 'approve');
  const t = table === 'projects' ? 'hunt_projects' : 'hunt_developers';
  const row = db.prepare(`SELECT * FROM ${t} WHERE id=?`).get(Number(id)); if (!row) throw new Error('Không tìm thấy.');
  const u = db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(Number(b.userId)); if (!u) throw new Error('Chọn nhân viên được giao.');
  if (!/^(sales|mkt_|account_)/.test(u.role)) throw new Error('Chỉ giao cho Sales, Marketing hoặc Account.');
  const due = /^\d{4}-\d{2}-\d{2}$/.test(b.due || '') ? b.due : new Date(Date.now() + 3 * 864e5 + 7 * 3600e3).toISOString().slice(0, 10);
  const target = table === 'developers' ? 'developer' : (b.target === 'developer' ? 'developer' : 'project');
  const src = J(row.sources, []);
  const subject = table === 'developers' ? 'chủ đầu tư ' + row.name : target === 'developer' && row.developer ? 'chủ đầu tư ' + row.developer + ' (dự án ' + row.name + ')' : (CATS[row.category] && row.category !== 'bds' ? CATS[row.category].toLowerCase() + ' ' : 'dự án ') + row.name;
  const title = 'Tìm hiểu sâu ' + subject;
  const lines = [clip(b.note, 1500), table === 'projects' ? [row.developer && 'Chủ đầu tư: ' + row.developer, row.contractor && 'Nhà thầu: ' + row.contractor, [row.type, row.district, row.province, row.stage].filter(Boolean).join(' · '), row.capital && 'Vốn: ' + row.capital, row.summary].filter(Boolean).join('\n') : [row.website && 'Website: ' + row.website, row.fanpage && 'Fanpage: ' + row.fanpage, row.phone && 'Hotline: ' + row.phone, row.summary].filter(Boolean).join('\n'),
    'Gợi ý: người quyết định (marketing / truyền thông / Ban QLDA), kế hoạch truyền thông – mở bán – khánh thành, đơn vị đang cung cấp ảnh / phim / 3D, kênh liên hệ chính thức.',
    'Nguồn: ' + src.slice(0, 3).map(x => x.url).join(' · '), 'Ghi kết quả trong CRM: ' + (/^mkt_/.test(u.role) ? 'Phòng Marketing → AI Tìm khách hàng → ❤ Tiềm năng → "Ghi kết quả tìm hiểu".' : 'Việc cần làm → khung "Tìm hiểu khách hàng tiềm năng" → "Ghi kết quả".')].filter(Boolean).join('\n\n');
  const ref = table + ':' + row.id, now = new Date().toISOString();
  let key, taskId;
  if (/^mkt_/.test(u.role)) {
    key = 'mktTasks'; taskId = 'mt_h' + Date.now().toString(36);
    serverUpdate('mktTasks', cur => [{ id: taskId, title, owner: u.name, ownerId: u.id, brand: '', channel: 'Nghiên cứu thị trường', due, priority: 'Cao', status: 'Chưa bắt đầu', notes: lines, hunterRef: ref, createdBy: user.name, createdAt: now }, ...(Array.isArray(cur) ? cur : [])], user.username);
  } else {
    key = 'tasks'; taskId = 'cv_h' + Date.now().toString(36);
    serverUpdate('tasks', cur => [{ id: taskId, text: title, owners: [u.name], sales: u.name, ownerRole: '', due: due + 'T17:00', start: '', priority: 'Cao', listId: 'sales', refType: '', refId: '', notes: lines, hunterRef: ref, subtasks: [], comments: [], done: false, createdAt: now, createdBy: user.name, createdById: user.id }, ...(Array.isArray(cur) ? cur : [])], user.username);
  }
  const prev = row.research ? J(row.research, {}) : {};
  const research = { userId: u.id, name: u.name, role: u.role, key, taskId, due, note: clip(b.note, 1500), target, by: user.name, at: now, findings: prev.findings || [] };
  db.prepare(`UPDATE ${t} SET research=?, potential=1, potential_by=COALESCE(potential_by,?), potential_at=COALESCE(potential_at,?), status=CASE WHEN status='new' THEN 'following' ELSE status END WHERE id=?`).run(JSON.stringify(research), user.name, now, row.id);
  audit(user.username, 'hunter', 'assign', ref, u.name);
  return { ok: true, task: { key, id: taskId }, assignee: u.name };
}
function newLead(fields, user) {
  let id = 0;
  serverUpdate('leads', cur => {
    const list = Array.isArray(cur) ? cur : [];
    id = Math.max(0, ...list.map(l => Number(l.id) || 0)) + 1;
    const mkt = /^mkt_/.test(user.role) ? user.name : '';
    list.unshift({ id, bucket: 'Mới', status: 'Mới', sales: 'Marketing', score: 60, created: vnDay(), createdBy: user.name, createdById: user.id, mktOwner: mkt, note: [], ...fields });
    return list;
  }, user.username);
  audit(user.username, 'hunter', 'lead', id, fields.name);
  return id;
}
export function signalToLead(user, id) {
  need(user, 'approve');
  const s = db.prepare('SELECT * FROM hunt_signals WHERE id=?').get(Number(id)); if (!s) throw new Error('Không tìm thấy nhu cầu.');
  if (s.lead_id && (getKey('leads') || []).some(l => Number(l.id) === s.lead_id)) return { ok: true, leadId: s.lead_id, existed: true };
  if (!['approved', 'review'].includes(s.status)) throw new Error('Cần duyệt nhu cầu trước khi chuyển Lead.');
  const note = [s.need, s.quote ? '“' + s.quote + '”' : '', s.post_url ? 'Bài đăng: ' + s.post_url : '', s.poster_url ? 'Trang người đăng: ' + s.poster_url : '', s.contact_channel ? 'Kênh tiếp cận: ' + s.contact_channel : '', s.note].filter(Boolean).join('\n');
  const owner = db.prepare('SELECT * FROM users WHERE id=?').get(s.owner_id) || user;
  const leadId = newLead({ name: s.company || s.poster_name || s.title, person: s.poster_name, phone: s.phone, email: s.email, service: s.service, source: 'AI Lead Hunter', campaign: s.platform || '', brand: s.brand || '', score: s.score, sourceUrl: s.post_url, profileUrl: s.poster_url, hunterRef: 'signal:' + s.id, note: [{ text: 'AI Tìm khách hàng (' + (s.kind === 'direct' ? 'nhu cầu trực tiếp' : 'dự báo nhu cầu') + '): ' + note, date: vnDay() }] }, /^mkt_/.test(owner.role) ? owner : user);
  db.prepare("UPDATE hunt_signals SET status='converted', lead_id=? WHERE id=?").run(leadId, s.id);
  return { ok: true, leadId };
}
export function entityToLead(user, table, id) {
  need(user, 'run');
  const t = table === 'projects' ? 'hunt_projects' : 'hunt_developers';
  const r = db.prepare(`SELECT * FROM ${t} WHERE id=?`).get(Number(id)); if (!r) throw new Error('Không tìm thấy.');
  if (r.lead_id && (getKey('leads') || []).some(l => Number(l.id) === r.lead_id)) return { ok: true, leadId: r.lead_id, existed: true };
  const src = J(r.sources, []);
  let dev = null;
  if (table === 'projects' && r.developer_key) dev = db.prepare('SELECT * FROM hunt_developers WHERE key=?').get(r.developer_key);
  const name = table === 'projects' ? (r.developer ? r.developer + ' – ' : '') + r.name : r.name;
  const leadId = newLead({ name, person: '', phone: (dev || r).phone || '', email: (dev || r).email || '', service: 'Ảnh + Phim + Tour 360', source: 'AI Lead Hunter', campaign: table === 'projects' ? 'Dự án mới' : 'Chủ đầu tư', sourceUrl: src[0]?.url || '', website: (dev || r).website || '', fanpage: (dev || r).fanpage || '', hunterRef: table + ':' + r.id,
    note: [{ text: (table === 'projects' ? `Dự án mới: ${r.name} · ${[r.type, r.province, r.stage].filter(Boolean).join(' · ')}\n${r.summary || ''}\n${r.fit ? 'Cơ hội cho Goku: ' + r.fit + '\n' : ''}` : `Chủ đầu tư: ${r.name}\n${r.summary || ''}\n`) + 'Nguồn: ' + src.slice(0, 3).map(x => x.url).join(' · '), date: vnDay() }] }, user);
  db.prepare(`UPDATE ${t} SET status='converted', lead_id=?, owner=COALESCE(owner,?) WHERE id=?`).run(leadId, user.name, r.id);
  return { ok: true, leadId };
}
export function addManualSignal(user, b) {
  need(user, 'run');
  const x = upsertSignal({ ...b, kind: b.kind }, 'manual', user);
  if (!x) throw new Error('Nhập tiêu đề nhu cầu.');
  if (!x.added) throw new Error('Nhu cầu / link này đã có trong danh sách.');
  return { ok: true, id: x.id };
}
export function toCsv(rows, cols) {
  const esc = v => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '﻿' + [cols.map(c => c[1]).join(','), ...rows.map(r => cols.map(c => esc(typeof c[0] === 'function' ? c[0](r) : r[c[0]])).join(','))].join('\n');
}
export function hunterMeta(user) {
  const c = getConf(), r = rights(user);
  const last = db.prepare("SELECT v FROM settings WHERE k='hunter.lastDaily'").get()?.v || '';
  return { ok: true, rights: r, providers: providers(), schedule: { enabled: config.hunter.enabled, time: config.hunter.dailyTime, provider: config.hunter.provider, lastDaily: last, dailyDemand: config.hunter.dailyDemand }, regions: c.regions, segments: c.segments, services: c.services, conf: r.admin ? c : undefined, budgetLeft: Math.round(aiBudgetLeft() * 100) / 100 };
}
