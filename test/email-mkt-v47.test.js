// V4.7 · Email Marketing: danh bạ có đồng ý, nhãn [QC], chân thư & 3 cách từ chối, List-Unsubscribe, 3 thư QC/24h,
// khung giờ 7h–22h, huỷ → dừng + đúng 1 thư xác nhận, theo dõi mở/bấm, webhook Brevo, phân quyền, duyệt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v47em-'));
const port = 35000 + Math.floor(Math.random() * 15000), mport = port + 1;
const baseUrl = `http://127.0.0.1:${port}`, mock = `http://127.0.0.1:${mport}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0',
  BREVO_API_BASE: mock, EMAIL_TEST_CLOCK: '1', EMAIL_WORKER: '0', OPENAI_API_KEY: 'sk-test-openai-000000000000000000', OPENAI_BASE_URL: mock, AI_PROVIDER: 'openai', AI_MONTHLY_BUDGET_USD: '50' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body, form, redirect = 'manual' } = {}) {
  const headers = { ...(cookie ? { Cookie: cookie } : {}) };
  if (body) headers['Content-Type'] = 'application/json';
  if (form) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  const r = await fetch(url.startsWith('http') ? url : baseUrl + url, { method, headers, redirect, body: body ? JSON.stringify(body) : form });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

// Máy chủ giả lập Brevo (/v3/smtp/email, /v3/account) + OpenAI (/v1/responses)
const sent = []; let mid = 0;
function startMock() {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      let b = ''; q.on('data', c => b += c); q.on('end', () => {
        const json = (code, o) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
        if (q.url === '/v3/account') return q.headers['api-key'] === 'xkeysib-test-0000000000000000000000' ? json(200, { email: 'mkt@goku.agency', companyName: 'Goku', plan: [{ type: 'free', credits: 300, creditsType: 'sendLimit' }] }) : json(401, { code: 'unauthorized', message: 'Key not found' });
        if (q.url === '/v3/smtp/email') {
          if (q.headers['api-key'] !== 'xkeysib-test-0000000000000000000000') return json(401, { message: 'Key not found' });
          const m = JSON.parse(b); m.messageId = `<m${++mid}@smtp-relay.mailin.fr>`; sent.push(m); return json(201, { messageId: m.messageId });
        }
        if (q.url === '/v1/responses') return json(200, { model: 'gpt-test', usage: { input_tokens: 500, output_tokens: 300 }, output: [{ type: 'function_call', name: 'viet_email', arguments: JSON.stringify({ subjects: ['Goku hỏi thăm {{ten}}', 'Dự án của {{cong_ty}} thế nào rồi?'], preheader: 'Lời hỏi thăm', blocks: [{ type: 'heading', text: 'Chào {{ten}}' }, { type: 'text', text: 'Goku hỏi thăm dự án.' }, { type: 'button', label: 'Nhắn Goku', href: 'https://goku.agency' }, { type: 'signature', name: 'Goku' }] }) }] });
        r.writeHead(404); r.end('{}');
      });
    }).listen(mport, '127.0.0.1', () => res(s));
  });
}

test('V4.7 Email Marketing', { skip: ok ? false : 'thiếu express' }, async () => {
  const mockSrv = await startMock();
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role, email) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, email, password: 'Password!123456' } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    await mk('mkt.lead', 'MKT Lead', 'mkt_lead', 'lead@goku.agency'); await mk('mkt.a', 'MKT A', 'mkt_staff', 'mkta@goku.agency'); await mk('sales.a', 'Sales A', 'sales', 'sa@goku.agency');
    const lead = await login('mkt.lead'), staff = await login('mkt.a'), sales = await login('sales.a');
    const clock = async t => { const r = await req('/api/email/test-clock', { method: 'POST', cookie: admin, body: { now: t } }); assert.equal(r.status, 200, r.text); return r.data; };
    const run = async () => { const r = await req('/api/email/worker/run', { method: 'POST', cookie: lead, body: {} }); assert.equal(r.status, 200, r.text); return r.data; };
    await clock('2026-10-20T03:00:00Z'); // 10:00 giờ VN

    // ---- phân quyền
    assert.equal((await req('/api/email/meta', { cookie: sales })).status, 403, 'Sales không vào Email Marketing');
    assert.equal((await req('/api/email/campaigns', { cookie: sales })).status, 403);
    assert.equal((await req('/api/email/meta', { cookie: staff })).status, 200);
    assert.equal((await req('/api/email/config', { cookie: lead })).status, 403, 'chỉ Admin xem cấu hình gửi');
    assert.equal((await req('/api/admin/settings/email', { method: 'PUT', cookie: lead, body: { values: {} } })).status, 403);

    // ---- cấu hình (Admin) – khoá bí mật mã hoá, không trả về trình duyệt
    let r = await req('/api/admin/settings/email', { method: 'PUT', cookie: admin, body: { values: { provider: 'brevo', brevoApiKey: 'xkeysib-test-0000000000000000000000', fromName: 'Goku Agency', fromEmail: 'hello@news.goku.agency', replyTo: 'care@goku.agency', sendingDomain: 'news.goku.agency', companyName: 'Công ty TNHH Goku Agency', hotline: '0909 000 111', contactEmail: 'care@goku.agency', address: '12 Nguyễn Huệ, Q.1, TP.HCM', website: 'https://goku.agency', fanpage: 'https://facebook.com/gokuagency', dailyLimit: 300 } } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.settings.email.fields.brevoApiKey.set, true); assert.ok(!JSON.stringify(r.data).includes('xkeysib-test-0000'), 'không lộ khoá');
    assert.equal((await req('/api/admin/settings/email', { method: 'PUT', cookie: admin, body: { values: { fromEmail: 'sai' } } })).status, 400);
    r = await req('/api/email/config/check', { method: 'POST', cookie: admin }); assert.equal(r.status, 200); assert.equal(r.data.ok, true, r.text); assert.match(r.data.message, /free/);
    const cfg = (await req('/api/email/config', { cookie: admin })).data; assert.match(cfg.webhookUrl, /\/api\/email\/webhook\/[A-Za-z0-9_-]{20,}$/);

    // ---- dữ liệu CRM: 1 Lead từ AI Tìm khách hàng, 1 khách hàng của Sales A
    r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [
      { type: 'items', key: 'leads', upserts: [{ id: 'L900', name: 'Lead hunter', email: 'hunter@public.vn', source: 'AI Lead Hunter', hunterRef: 'signal:1' }, { id: 'L901', name: 'Lead form', person: 'Chị Hoa', email: 'hoa@khach.vn', source: 'Website' }] },
      { type: 'items', key: 'customers', upserts: [{ id: 'C900', name: 'Công ty Bình An', email: 'binh@khach.vn', owner: 'Sales A' }] }] } });
    assert.equal(r.status, 200, r.text);

    // ---- nhập danh bạ: bắt buộc tick đồng ý + bằng chứng; Sales / NV MKT không nhập được
    const rows = [{ email: 'Minh@Khach.vn', name: 'Anh <b>Minh</b>', company: 'Cty Minh' }, { email: 'binh@khach.vn', name: 'Anh Bình', company: 'Công ty Bình An' }, { email: 'cuong@khach.vn', name: 'Chị Cường' }, { email: 'khong-hop-le' }, { email: 'minh@khach.vn' }];
    assert.equal((await req('/api/email/subscribers/import', { method: 'POST', cookie: staff, body: { rows, status: 'consented', consent: { confirmed: true, evidence: 'Ký HĐ' } } })).status, 403);
    r = await req('/api/email/subscribers/import', { method: 'POST', cookie: lead, body: { rows, status: 'consented', origin: 'paste', tags: ['khach-cu'] } });
    assert.equal(r.status, 400, 'chưa tick đồng ý → chặn'); assert.match(r.data.error, /đồng ý/);
    r = await req('/api/email/subscribers/import', { method: 'POST', cookie: lead, body: { rows, status: 'consented', origin: 'paste', tags: ['khach-cu'], consent: { confirmed: true, evidence: '' } } });
    assert.equal(r.status, 400, 'thiếu bằng chứng');
    r = await req('/api/email/subscribers/import', { method: 'POST', cookie: lead, body: { rows, status: 'consented', origin: 'paste', tags: ['khach-cu'], consent: { confirmed: true, evidence: 'Khách đồng ý khi ký hợp đồng 2025' } } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.added, 3); assert.equal(r.data.skipped.length, 2);
    r = await req('/api/email/subscribers/import', { method: 'POST', cookie: lead, body: { rows: [{ ref: { type: 'lead', id: 'L900' } }, { ref: { type: 'lead', id: 'L901' } }], status: 'pending', origin: 'lead', tags: ['khach-cu'] } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.added, 1, 'Lead thường nhập được'); assert.match(r.data.skipped[0].reason, /AI Tìm khách hàng/, 'chặn Lead từ AI Tìm khách hàng');
    let subs = (await req('/api/email/subscribers', { cookie: staff })).data;
    assert.equal(subs.counts.consented, 3); assert.equal(subs.counts.pending, 1);
    const minh = subs.items.find(s => s.email === 'minh@khach.vn');
    assert.match(minh.consent_evidence, /ký hợp đồng 2025.*MKT Lead/); assert.equal(minh.consent_by, 'mkt.lead'); assert.ok(minh.consent_at); assert.equal(minh.token, undefined, 'không lộ token');
    assert.equal((await req('/api/email/audience/count', { method: 'POST', cookie: staff, body: { audience: { tags: ['khach-cu'] } } })).data.count, 3, 'chỉ người đã đồng ý');

    // ---- double opt-in cho người chưa xác nhận
    r = await req('/api/email/subscribers/optin', { method: 'POST', cookie: lead, body: {} }); assert.equal(r.data.queued, 1);
    await run(); const optin = sent.find(m => m.to[0].email === 'hoa@khach.vn'); assert.ok(optin, 'đã gửi thư xin xác nhận');
    assert.doesNotMatch(optin.subject, /\[QC\]/); const sLink = optin.htmlContent.match(/\/e\/s\/([A-Za-z0-9_-]+)/)[1];
    assert.equal((await req('/e/s/' + sLink)).status, 200);
    r = await req('/e/s/' + sLink, { method: 'POST', form: '' }); assert.equal(r.status, 200);
    subs = (await req('/api/email/subscribers?status=consented', { cookie: staff })).data; assert.equal(subs.total, 4); assert.match(subs.items.find(s => s.email === 'hoa@khach.vn').consent_evidence, /tự bấm xác nhận/);

    // ---- AI viết thư
    r = await req('/api/email/ai/write', { method: 'POST', cookie: staff, body: { brief: 'Hỏi thăm khách cũ đã làm Tour 360', type: 'care' } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.subjects.length, 2); assert.ok(r.data.blocks.length >= 3);

    // ---- chiến dịch quảng cáo: NV soạn → gửi duyệt → Trưởng phòng duyệt
    const blocks = [{ type: 'heading', text: 'Chào {{ten}}' }, { type: 'text', text: 'Ưu đãi Tour 360 cho {{cong_ty}}. [Xem demo](https://goku.agency/demo)' }, { type: 'button', label: 'Đăng ký', href: 'https://goku.agency/maptour?ref=a' }, { type: 'image', src: 'javascript:alert(1)' }];
    const newCamp = async (name, type = 'promo', extra = {}) => { const x = await req('/api/email/campaigns', { method: 'POST', cookie: staff, body: { name, type, subject: '[QC] Ưu đãi cho {{ten}}', blocks, audience: { tags: ['khach-cu'] }, ...extra } }); assert.equal(x.status, 200, x.text); return x.data.item; };
    const approve = async id => { assert.equal((await req(`/api/email/campaigns/${id}/submit`, { method: 'POST', cookie: staff })).status, 200); const x = await req(`/api/email/campaigns/${id}/approve`, { method: 'POST', cookie: lead, body: {} }); assert.equal(x.status, 200, x.text); };
    const c1 = await newCamp('Ưu đãi Tour 360 tháng 10');
    assert.equal(c1.finalSubject, '[QC] Ưu đãi cho {{ten}}', 'nhãn [QC] tự gắn, không nhân đôi');
    assert.equal((await req(`/api/email/campaigns/${c1.id}/approve`, { method: 'POST', cookie: staff, body: {} })).status, 403, 'NV không tự duyệt');
    assert.equal((await req(`/api/email/campaigns/${c1.id}/approve`, { method: 'POST', cookie: lead, body: {} })).status, 400, 'chưa gửi duyệt');
    assert.equal((await req(`/api/email/campaigns/${c1.id}/submit`, { method: 'POST', cookie: staff })).status, 200);
    assert.equal((await req(`/api/email/campaigns/${c1.id}/reject`, { method: 'POST', cookie: lead, body: {} })).status, 400, 'từ chối phải ghi lý do');
    assert.equal((await req(`/api/email/campaigns/${c1.id}/reject`, { method: 'POST', cookie: lead, body: { note: 'Sửa lời chào' } })).status, 200);
    assert.equal((await req(`/api/email/campaigns/${c1.id}`, { method: 'PUT', cookie: staff, body: { name: c1.name, type: 'promo', subject: 'Ưu đãi cho {{ten}}', blocks, audience: { tags: ['khach-cu'] } } })).status, 200);
    await approve(c1.id);
    // gửi thử tới email của chính mình
    r = await req(`/api/email/campaigns/${c1.id}/test`, { method: 'POST', cookie: staff, body: { to: 'ai-do@khac.vn' } }); assert.equal(r.status, 200, r.text);
    assert.equal(sent.at(-1).to[0].email, 'mkta@goku.agency', 'gửi thử chỉ tới email người gửi thử'); assert.match(sent.at(-1).subject, /^\[Thử\] \[QC\] /);

    // ---- khung giờ 7h–22h
    await clock('2026-10-20T15:30:00Z'); // 22:30 VN
    const before = sent.length; let w = await run(); assert.equal(w.window, false); assert.equal(sent.length, before, 'ngoài khung giờ không gửi');
    await clock('2026-10-20T03:00:00Z');
    w = await run(); assert.equal(w.sent, 4, JSON.stringify(w));
    const mMinh = sent.find(m => m.to[0].email === 'minh@khach.vn' && /^\[QC\]/.test(m.subject));
    assert.equal(mMinh.subject, '[QC] Ưu đãi cho Anh <b>Minh</b>'); assert.equal(mMinh.sender.email, 'hello@news.goku.agency'); assert.equal(mMinh.replyTo.email, 'care@goku.agency');
    const html = mMinh.htmlContent;
    assert.match(html, /Chào Anh &lt;b&gt;Minh&lt;\/b&gt;/, 'tên được escape'); assert.doesNotMatch(html, /javascript:/);
    const iAdv = html.indexOf('data-em="advertiser"'), iUns = html.indexOf('data-em="unsubscribe"'), iBody = html.indexOf('Đăng ký</a>');
    assert.ok(iBody > 0 && iAdv > iBody && iUns > iAdv, 'chân thư người quảng cáo ngay trước phần từ chối, cuối thư');
    const tail = html.slice(iAdv);
    for (const x of ['Công ty TNHH Goku Agency', '0909 000 111', 'care@goku.agency', '12 Nguyễn Huệ', 'goku.agency', 'facebook.com/gokuagency']) assert.ok(tail.includes(x), 'chân thư có ' + x);
    const uns = html.slice(iUns);
    assert.match(uns, /\/e\/u\/[A-Za-z0-9_-]+/); assert.match(uns, /HUỶ/); assert.match(uns, /hotline 0909 000 111/); assert.doesNotMatch(html.slice(iUns), /e\/c\//, 'không có nội dung sau phần từ chối');
    assert.match(mMinh.headers['List-Unsubscribe'], /^<http:\/\/127\.0\.0\.1:\d+\/e\/u\/[A-Za-z0-9_-]+>, <mailto:care@goku\.agency\?subject=unsubscribe>$/);
    assert.equal(mMinh.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
    assert.match(mMinh.textContent, /Từ chối nhận thư/);

    // ---- theo dõi mở / bấm
    const pix = html.match(/(http:[^"]+\/e\/o\/[A-Za-z0-9_-]+\.gif)/)[1];
    r = await req(pix); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/gif');
    const clickUrls = [...html.matchAll(/href="(http:[^"]+\/e\/c\/[A-Za-z0-9_-]+\/\d+)"/g)].map(x => x[1]);
    assert.equal(clickUrls.length, 2);
    r = await req(clickUrls[1]); assert.equal(r.status, 302);
    const loc = new URL(r.headers.get('location')); assert.equal(loc.origin + loc.pathname, 'https://goku.agency/maptour'); assert.equal(loc.searchParams.get('ref'), 'a');
    assert.equal(loc.searchParams.get('utm_source'), 'email'); assert.equal(loc.searchParams.get('utm_medium'), 'email'); assert.match(loc.searchParams.get('utm_campaign'), /^uu-dai-tour-360-thang-10-\d+$/);
    assert.equal((await req(clickUrls[1].replace(/\/\d+$/, '/7'))).status, 404, 'chỉ chuyển tới URL đã lưu');
    assert.equal((await req(clickUrls[1].replace(/\/e\/c\/[^/]+/, '/e/c/AAAAAAAAAAAAAAAAAAAAAAAA'))).status, 404);
    assert.equal((await req('/e/c/x/0?u=https://evil.example')).status, 404);
    let rep = (await req(`/api/email/campaigns/${c1.id}/report`, { cookie: staff })).data;
    assert.equal(rep.report.sent, 4); assert.equal(rep.report.opened, 1); assert.equal(rep.report.clicked, 1); assert.equal(rep.campaign.status, 'done');
    assert.equal((await req(`/api/email/campaigns/${c1.id}/recipients`, { cookie: staff })).data.items.length, 4);

    // ---- lịch sử email trong thẻ khách hàng (Sales trong phạm vi được xem)
    r = await req('/api/email/history?customerId=C900', { cookie: sales }); assert.equal(r.status, 200, r.text); assert.ok(r.data.sends.some(s => /^\[QC\]/.test(s.subject)));

    // ---- huỷ một chạm → dừng ngay + đúng 1 thư xác nhận
    const unsUrl = mMinh.headers['List-Unsubscribe'].match(/<(http[^>]+)>/)[1];
    r = await req(unsUrl); assert.equal(r.status, 200); assert.match(r.text, /<form method="post">/);
    r = await req(unsUrl, { method: 'POST', form: 'List-Unsubscribe=One-Click' }); assert.equal(r.status, 200);
    await sleep(300); await run();
    r = await req(unsUrl, { method: 'POST', form: '' }); assert.equal(r.status, 200); await sleep(200); await run();
    const conf = sent.filter(m => m.to[0].email === 'minh@khach.vn' && /Xác nhận từ chối/.test(m.subject));
    assert.equal(conf.length, 1, 'đúng 1 thư xác nhận'); assert.match(conf[0].htmlContent, /lúc <strong>10:00 ngày 20\/10\/2026<\/strong>/, 'ghi thời điểm nhận yêu cầu'); assert.doesNotMatch(conf[0].subject, /\[QC\]/); assert.doesNotMatch(conf[0].htmlContent, /\/e\/c\//, 'không có link quảng cáo');
    subs = (await req('/api/email/subscribers?q=minh', { cookie: staff })).data.items; assert.equal(subs[0].status, 'unsubscribed'); assert.equal(subs[0].unsub_method, 'one-click');
    r = await req('/api/email/subscribers/import', { method: 'POST', cookie: lead, body: { rows: [{ email: 'minh@khach.vn' }], status: 'consented', consent: { confirmed: true, evidence: 'Nhập lại' } } });
    assert.equal(r.data.added + r.data.updated, 0, 'nhập lại không mở khoá người đã huỷ');
    assert.equal((await req('/api/email/subscribers/' + subs[0].id, { method: 'DELETE', cookie: lead })).status, 400, 'giữ người đã huỷ để chặn');

    // ---- tối đa 3 thư quảng cáo / địa chỉ / 24 giờ (binh đã nhận 1)
    const c2 = await newCamp('QC 2'); await approve(c2.id); await run();
    const c3 = await newCamp('QC 3'); await approve(c3.id); await run();
    const binhPromo = () => sent.filter(m => m.to[0].email === 'binh@khach.vn' && /^\[QC\]/.test(m.subject)).length;
    assert.equal(binhPromo(), 3); assert.ok(!sent.some(m => m.to[0].email === 'minh@khach.vn' && /QC 2|Ưu đãi/.test(m.subject) && m !== mMinh && /^\[QC\]/.test(m.subject)), 'người đã huỷ không nhận');
    const c4 = await newCamp('QC 4'); await approve(c4.id); w = await run();
    assert.equal(binhPromo(), 3, 'thư QC thứ 4 trong 24h bị hoãn'); assert.ok(w.deferred >= 1);
    let rc = (await req(`/api/email/campaigns/${c4.id}/recipients`, { cookie: staff })).data.items.find(x => x.email === 'binh@khach.vn');
    assert.equal(rc.status, 'queued'); assert.match(rc.reason, /3 thư quảng cáo/);
    // thư chăm sóc không tính vào giới hạn QC, nhưng có cảnh báo khi nội dung giới thiệu sản phẩm
    r = await req('/api/email/campaigns', { method: 'POST', cookie: staff, body: { name: 'Chăm sóc', type: 'care', subject: '[QC] Hỏi thăm {{ten}}', blocks: [{ type: 'text', text: 'Goku ra mắt công cụ mới, ưu đãi 20%' }], audience: { ids: [] , tags: ['khach-cu'] } } });
    assert.equal(r.data.item.finalSubject, 'Hỏi thăm {{ten}}', 'thư chăm sóc không gắn [QC]'); assert.ok(r.data.warnings.some(x => /NĐ 91\/2020/.test(x)));
    await approve(r.data.item.id); await run();
    assert.ok(sent.some(m => m.to[0].email === 'binh@khach.vn' && m.subject === 'Hỏi thăm Anh Bình'));
    await clock('2026-10-21T03:30:00Z'); await run();
    assert.equal(binhPromo(), 4, 'sau 24h thư hoãn được gửi tiếp');

    // ---- webhook Brevo (không có Origin, không cookie) – sai mã bị chặn
    assert.equal((await req('/api/email/webhook/sai-ma-bi-mat', { method: 'POST', body: { event: 'hard_bounce', email: 'cuong@khach.vn' } })).status, 401);
    const cuongMsg = sent.find(m => m.to[0].email === 'cuong@khach.vn').messageId;
    r = await req(cfg.webhookUrl.replace(/^http:\/\/[^/]+/, ''), { method: 'POST', body: { event: 'hard_bounce', email: 'cuong@khach.vn', 'message-id': cuongMsg, reason: 'mailbox not found' } });
    assert.equal(r.status, 200); assert.equal(r.data.handled, 1);
    r = await req(cfg.webhookUrl.replace(/^http:\/\/[^/]+/, ''), { method: 'POST', body: [{ event: 'spam', email: 'hoa@khach.vn' }] }); assert.equal(r.data.handled, 1);
    subs = (await req('/api/email/subscribers', { cookie: staff })).data;
    assert.equal(subs.items.find(s => s.email === 'cuong@khach.vn').status, 'bounced'); assert.equal(subs.items.find(s => s.email === 'hoa@khach.vn').status, 'complained');
    const c6 = await newCamp('QC 6'); await approve(c6.id); await run();
    rc = (await req(`/api/email/campaigns/${c6.id}/recipients`, { cookie: staff })).data.items.map(x => x.email);
    assert.deepEqual(rc, ['binh@khach.vn'], 'bỏ qua người huỷ / thư lỗi / báo spam');

    // ---- hạn mức ngày
    await req('/api/admin/settings/email', { method: 'PUT', cookie: admin, body: { values: { dailyLimit: 1 } } });
    r = await req(`/api/email/campaigns/${c6.id}/test`, { method: 'POST', cookie: staff }); assert.equal(r.status, 400); assert.match(r.data.error, /hạn mức/);
    assert.equal((await req('/api/email/meta', { cookie: staff })).data.quota.limit, 1);
    assert.equal(err.match(/TypeError|ReferenceError/), null, err);
  } finally { child.kill(); mockSrv.close(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
