// V5.7 · Trang Email (CRM làm trung tâm) – kết nối Zoho Mail qua OAuth2 với MÁY CHỦ ZOHO GIẢ LẬP (ZOHO_MAIL_TEST_BASE):
// đổi code → token, làm mới token (hết hạn / 401), lấy danh sách thư, đọc nội dung, gửi thư, không lộ client secret / token,
// người khác không đọc được thư của mình, gắn thư với khách hàng / cơ hội / hợp đồng theo email (chỉ bản ghi trong quyền).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

function loadLink() {
  const src = fs.readFileSync(path.join(root, 'public/assets/js/v57/mail-link.js'), 'utf8');
  const m = { exports: {} }; new Function('module', 'window', src)(m, undefined); return m.exports;
}

test('V5.7 gắn thư với CRM theo email + mẫu thư điền biến', () => {
  const L = loadLink();
  const idx = L.index({
    customers: [{ id: 'c1', name: 'Kusto Home' }], contacts: [{ id: 'ct1', name: 'Anh Minh', email: 'Minh@KustoHome.vn', customerId: 'c1' }],
    leads: [{ id: 4, name: 'Kim Oanh', email: 'quang@kimoanh.vn' }], deals: [{ id: 'd1', name: 'Kusto – Tour 360', customer: 'Kusto Home', price: 320000000 }, { id: 'd4', name: 'Kim Oanh 3D', leadId: 4 }],
    contracts: [{ id: 'hd1', code: 'HĐ-01', dealId: 'd1', total: 345600000 }]
  });
  const l1 = L.linksFor(['minh@kustohome.vn', 'sales@goku.vn'], idx, ['sales@goku.vn']);
  assert.deepEqual(l1.map(x => x.type + ':' + x.id), ['customer:c1', 'contact:ct1', 'deal:d1', 'contract:hd1']);
  const l2 = L.linksFor(['ketoan@kustohome.vn'], idx, []);
  assert.ok(l2.length && l2.every(x => x.weak), 'cùng tên miền công ty → liên kết yếu');
  assert.deepEqual(L.linksFor(['someone@gmail.com'], idx, []), [], 'tên miền công cộng không suy ra');
  assert.deepEqual(L.linksFor(['quang@kimoanh.vn'], idx, []).map(x => x.type + ':' + x.id), ['lead:4', 'deal:d4']);
  // khử trùng: cùng (loại, id) hoặc cùng loại + cùng tên hiển thị → 1 chip, ưu tiên bản ghi khớp email chính xác
  const dup = L.index({
    customers: [{ id: 'c1', name: 'Kusto Home' }, { id: 'c9', name: 'kusto home ', email: 'info@kustohome.vn' }],
    contacts: [{ id: 'ct1', name: 'Anh Minh', email: 'minh@kustohome.vn', customerId: 'c1' }, { id: 'ct2', name: 'Anh Minh', email: 'minh@kustohome.vn', customerId: 'c9' }],
    leads: [], deals: [{ id: 'd1', name: 'Tour 360', customerId: 'c1' }, { id: 'd2', name: 'Tour 360', customerId: 'c9' }], contracts: []
  });
  const dl = L.linksFor(['minh@kustohome.vn', 'minh@kustohome.vn'], dup, [], [{ type: 'customer', id: 'c1' }]);
  assert.deepEqual(dl.map(x => x.type + ':' + x.id), ['customer:c1', 'contact:ct1', 'deal:d1']);
  const v = L.varsFor({ customer: { name: 'Kusto Home' }, contact: { name: 'Anh Minh' }, deal: { id: 'd1', name: 'Tour 360', quote: 'BG-2026-01' }, contract: { code: 'HĐ-01', total: 345600000, schedule: [{ label: 'Tạm ứng', percent: 50, due: '2026-11-20' }] }, me: 'Sales A' });
  assert.equal(v.ma_quote, 'BG-2026-01'); assert.equal(v.han_thanh_toan, '20/11/2026'); assert.match(v.so_tien, /345\.600\.000/);
  const t = L.TEMPLATES.find(x => x.id === 'payment');
  assert.match(L.fill(t.subject, v), /HĐ-01 – hạn 20\/11\/2026/);
  assert.match(L.fill('{{khong_co}}', v), /\[khong_co\]/);
});

// ---------------------------------------------------------------- máy chủ Zoho giả lập
function zohoMock() {
  const S = { exchanges: [], refreshes: 0, sent: [], revoked: new Set(), n: 0, codes: { 'CODE-A': 'A', 'CODE-B': 'B' }, tokens: {} };
  const ACC = { A: { accountId: '111', primaryEmailAddress: 'sales.a@goku.vn', displayName: 'Sales A' }, B: { accountId: '222', primaryEmailAddress: 'sales.b@goku.vn', displayName: 'Sales B' } };
  const MSGS = {
    A: { 1: [{ messageId: 'a-1', folderId: '1', threadId: 't1', fromAddress: 'minh@kustohome.vn', sender: 'Anh Minh', toAddress: '&lt;sales.a@goku.vn&gt;', subject: 'Hỏi lại báo giá Tour 360', summary: 'Anh gửi lại báo giá giúp em', receivedTime: String(Date.now() - 3600e3), status: '0', hasAttachment: '0' },
      { messageId: 'a-2', folderId: '1', fromAddress: 'la@unknown.vn', sender: 'Người lạ', toAddress: 'sales.a@goku.vn', subject: 'Chào hàng', summary: '...', receivedTime: String(Date.now() - 7200e3), status: '1' }],
      2: [{ messageId: 'a-3', folderId: '2', fromAddress: 'sales.a@goku.vn', sender: 'Sales A', toAddress: 'minh@kustohome.vn', subject: 'Gửi hợp đồng', summary: 'HĐ', receivedTime: String(Date.now() - 86400e3), status: '1' }], 3: [] },
    B: { 1: [{ messageId: 'b-1', folderId: '1', fromAddress: 'minh@kustohome.vn', sender: 'Anh Minh', toAddress: 'sales.b@goku.vn', subject: 'Thư cho B', summary: 'b', receivedTime: String(Date.now()), status: '0' }], 2: [], 3: [] }
  };
  const who = req => { const m = /^Zoho-oauthtoken (.+)$/.exec(req.headers.authorization || ''); const t = m && S.tokens[m[1]]; return t && !S.revoked.has(m[1]) ? t : null; };
  const json = (res, code, d) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
  const srv = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/oauth/v2/token' && req.method === 'POST') {
      const p = new URLSearchParams(body);
      if (p.get('client_id') !== '1000.TESTCLIENT' || p.get('client_secret') !== 'SECRET-XYZ') return json(res, 200, { error: 'invalid_client' });
      if (p.get('grant_type') === 'authorization_code') {
        S.exchanges.push(Object.fromEntries(p));
        const user = S.codes[p.get('code')]; if (!user) return json(res, 200, { error: 'invalid_code' });
        const at = 'ACCESS-' + user + '-' + (++S.n); S.tokens[at] = user;
        return json(res, 200, { access_token: at, refresh_token: 'REFRESH-' + user, expires_in: 1, api_domain: 'https://www.zohoapis.com', token_type: 'Bearer' });
      }
      if (p.get('grant_type') === 'refresh_token') {
        S.refreshes++; const user = { 'REFRESH-A': 'A', 'REFRESH-B': 'B' }[p.get('refresh_token')]; if (!user) return json(res, 200, { error: 'invalid_code' });
        const at = 'ACCESS-' + user + '-' + (++S.n); S.tokens[at] = user;
        return json(res, 200, { access_token: at, expires_in: 3600, api_domain: 'https://www.zohoapis.com', token_type: 'Bearer' });
      }
      return json(res, 400, { error: 'unsupported_grant_type' });
    }
    const user = who(req);
    if (!user) return json(res, 401, { status: { code: 401, description: 'Invalid OAuthtoken' }, data: { errorCode: 'INVALID_OAUTHTOKEN' } });
    const acc = ACC[user];
    if (u.pathname === '/api/accounts') return json(res, 200, { status: { code: 200 }, data: [acc] });
    const base = '/api/accounts/' + acc.accountId;
    if (!u.pathname.startsWith(base)) return json(res, 404, { status: { code: 404, description: 'Không phải tài khoản của token này' } });
    if (u.pathname === base + '/folders') return json(res, 200, { status: { code: 200 }, data: [{ folderId: '1', folderName: 'Inbox', folderType: 'Inbox' }, { folderId: '2', folderName: 'Sent', folderType: 'Sent' }, { folderId: '3', folderName: 'Drafts', folderType: 'Drafts' }] });
    if (u.pathname === base + '/messages/view') return json(res, 200, { status: { code: 200 }, data: MSGS[user][u.searchParams.get('folderId')] || [] });
    const mc = /\/folders\/(\d+)\/messages\/([\w-]+)\/content$/.exec(u.pathname);
    if (mc) return json(res, 200, { status: { code: 200 }, data: { messageId: mc[2], content: '<p>Nội dung thư ' + mc[2] + '</p><script>alert(1)</script>' } });
    if (u.pathname === base + '/messages' && req.method === 'POST') { const b = JSON.parse(body); S.sent.push({ user, ...b }); return json(res, 200, { status: { code: 200 }, data: { messageId: 'sent-' + S.sent.length, mailId: 'x' } }); }
    json(res, 404, { status: { code: 404, description: 'not found ' + u.pathname } });
  });
  return { S, srv };
}

test('V5.7 Email – Zoho Mail OAuth, đồng bộ, gửi thư, phân quyền hộp thư, gắn CRM (máy chủ Zoho giả lập)', { skip: ok ? false : 'thiếu express' }, async () => {
  const { S, srv } = zohoMock();
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const zbase = 'http://127.0.0.1:' + srv.address().port;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v57mail-'));
  const port = 35000 + Math.floor(Math.random() * 20000);
  const baseUrl = `http://127.0.0.1:${port}`;
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', ZOHO_MAIL_TEST_BASE: zbase };
  async function req(url, { method = 'GET', cookie = '', body, redirect } = {}) {
    const headers = { ...(cookie ? { Cookie: cookie } : {}) };
    if (body) headers['Content-Type'] = 'application/json';
    const r = await fetch(baseUrl + url, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: redirect || 'follow' });
    const t = await r.text();
    return { status: r.status, text: t, headers: r.headers, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
  }
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  const noSecret = (t, msg) => { for (const s of ['SECRET-XYZ', 'REFRESH-A', 'REFRESH-B', 'ACCESS-']) assert.ok(!String(t).includes(s), msg + ': lộ ' + s); };
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const loginC = async u => { const r = await fetch(baseUrl + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Password!123456' }) }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await loginC('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); };
    await mk('sales.a', 'Sales A', 'sales'); await mk('sales.b', 'Sales B', 'sales'); await mk('prod', 'Sản xuất', 'production');
    const a = await loginC('sales.a'), b = await loginC('sales.b'), prod = await loginC('prod');
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    // dữ liệu CRM của Sales A
    let r = await ops(admin, [
      { key: 'customers', type: 'items', upserts: [{ id: 'c1', name: 'Kusto Home', owner: 'Sales A' }] },
      { key: 'contacts', type: 'items', upserts: [{ id: 'ct1', name: 'Anh Minh', email: 'minh@kustohome.vn', customerId: 'c1', owner: 'Sales A' }] },
      { key: 'deals', type: 'items', upserts: [{ id: 'd1', name: 'Kusto – Tour 360', customer: 'Kusto Home', customerId: 'c1', sales: 'Sales A', status: 'Báo giá', price: 320000000, notes: [] }] }
    ]);
    assert.equal(r.status, 200, r.text);

    // ---- quyền vào trang Email
    assert.equal((await req('/api/mail57/config', { cookie: prod })).status, 403);
    r = await req('/api/mail57/config', { cookie: a }); assert.equal(r.status, 200); assert.equal(r.data.configured, false);
    assert.equal((await req('/api/mail57/zoho/connect', { cookie: a })).status, 400, 'chưa cấu hình → không kết nối');
    // chưa kết nối → trang vẫn có dữ liệu Nhật ký email CRM
    r = await req('/api/mail57/messages', { cookie: a }); assert.equal(r.data.connected, false);

    // ---- Admin cấu hình (chỉ Admin), bí mật không bao giờ trả về trình duyệt
    assert.equal((await req('/api/mail57/config', { method: 'PUT', cookie: a, body: { clientId: 'x' } })).status, 403);
    r = await req('/api/mail57/config', { method: 'PUT', cookie: admin, body: { clientId: '1000.TESTCLIENT', clientSecret: 'SECRET-XYZ', dc: 'eu' } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.hasSecret, true); assert.equal(r.data.configured, true); noSecret(r.text, 'PUT config');
    assert.equal(r.data.redirectUri, baseUrl + '/api/mail57/zoho/callback');
    r = await req('/api/mail57/config', { cookie: a }); assert.equal(r.data.configured, true); assert.equal(r.data.clientId, undefined, 'nhân viên không thấy Client ID'); noSecret(r.text, 'GET config');
    const { DatabaseSync } = await import('node:sqlite');
    const sdb = new DatabaseSync(path.join(dataDir, 'goku-crm.sqlite'), { readOnly: true });
    const dump = JSON.stringify(sdb.prepare("SELECT v FROM settings WHERE k LIKE 'mail57%'").all()); sdb.close();
    assert.ok(!dump.includes('SECRET-XYZ') && dump.includes('enc:v1:'), 'client secret lưu mã hoá');

    // ---- OAuth: A bấm Kết nối → Zoho → callback đổi code lấy token
    r = await req('/api/mail57/zoho/connect', { cookie: a }); assert.equal(r.status, 200, r.text);
    const au = new URL(r.data.url);
    assert.equal(au.origin + au.pathname, zbase + '/oauth/v2/auth');
    assert.equal(au.searchParams.get('client_id'), '1000.TESTCLIENT'); assert.equal(au.searchParams.get('response_type'), 'code');
    assert.equal(au.searchParams.get('access_type'), 'offline'); assert.match(au.searchParams.get('scope'), /ZohoMail\.messages\.ALL/);
    assert.equal(au.searchParams.get('redirect_uri'), baseUrl + '/api/mail57/zoho/callback');
    const stateA = au.searchParams.get('state');
    // B không dùng được state của A
    r = await req('/api/mail57/zoho/callback?code=CODE-B&state=' + stateA, { cookie: b, redirect: 'manual' });
    assert.equal(r.status, 302); assert.match(r.headers.get('location'), /mail57=error/);
    r = await req('/api/mail57/zoho/callback?code=CODE-A&state=' + stateA, { cookie: a, redirect: 'manual' });
    assert.equal(r.status, 302); assert.match(r.headers.get('location'), /mail57=connected/, decodeURIComponent(r.headers.get('location')));
    assert.equal(S.exchanges.length, 1); assert.equal(S.exchanges[0].redirect_uri, baseUrl + '/api/mail57/zoho/callback'); assert.equal(S.exchanges[0].code, 'CODE-A');
    // state dùng 1 lần
    r = await req('/api/mail57/zoho/callback?code=CODE-A&state=' + stateA, { cookie: a, redirect: 'manual' }); assert.match(r.headers.get('location'), /mail57=error/);
    r = await req('/api/mail57/config', { cookie: a }); assert.equal(r.data.me.connected, true); assert.equal(r.data.me.email, 'sales.a@goku.vn'); noSecret(r.text, 'config sau kết nối');

    // ---- đồng bộ thư (token hết hạn → tự làm mới), gắn CRM theo email
    r = await req('/api/mail57/messages?sync=1', { cookie: a }); assert.equal(r.status, 200, r.text); noSecret(r.text, 'danh sách thư');
    assert.ok(S.refreshes >= 1, 'đã làm mới access token');
    assert.equal(r.data.connected, true); assert.equal(r.data.messages.length, 3, JSON.stringify(r.data));
    const m1 = r.data.messages.find(m => m.id === 'a-1');
    assert.equal(m1.folder, 'inbox'); assert.equal(m1.unread, true); assert.equal(m1.from, 'minh@kustohome.vn');
    assert.deepEqual(m1.links.map(x => x.type + ':' + x.id), ['customer:c1', 'contact:ct1', 'deal:d1']);
    assert.deepEqual(r.data.messages.find(m => m.id === 'a-2').links, [], 'thư lạ → Chưa gắn CRM');
    assert.equal(r.data.messages.find(m => m.id === 'a-3').folder, 'sent');
    // 401 giữa chừng → làm mới rồi thử lại
    for (const t of Object.keys(S.tokens)) if (S.tokens[t] === 'A') S.revoked.add(t);
    const before = S.refreshes;
    r = await req('/api/mail57/messages?sync=1&folder=inbox', { cookie: a }); assert.equal(r.status, 200, r.text); assert.equal(r.data.syncError, '');
    assert.equal(S.refreshes, before + 1);
    // nội dung thư
    r = await req('/api/mail57/messages/a-1/content', { cookie: a }); assert.equal(r.status, 200, r.text); assert.match(r.data.content, /Nội dung thư a-1/);

    // ---- B: chưa kết nối → không thấy gì; không đọc được thư của A; liên kết CRM chỉ bản ghi B được xem
    r = await req('/api/mail57/messages?sync=1', { cookie: b }); assert.equal(r.data.connected, false);
    assert.equal((await req('/api/mail57/messages/a-1/content', { cookie: b })).status, 404);
    r = await req('/api/mail57/zoho/connect', { cookie: b });
    const stateB = new URL(r.data.url).searchParams.get('state');
    r = await req('/api/mail57/zoho/callback?code=CODE-B&state=' + stateB, { cookie: b, redirect: 'manual' }); assert.match(r.headers.get('location'), /connected/);
    r = await req('/api/mail57/messages?sync=1', { cookie: b });
    assert.deepEqual(r.data.messages.map(m => m.id), ['b-1'], 'B chỉ thấy hộp thư của B');
    assert.deepEqual(r.data.messages[0].links, [], 'B không được xem khách hàng của A → không gắn');
    assert.equal((await req('/api/mail57/messages/a-1/content', { cookie: b })).status, 404, 'B không đọc thư của A');
    assert.equal((await req('/api/mail57/link', { method: 'POST', cookie: b, body: { msgId: 'b-1', type: 'deal', id: 'd1' } })).status, 404, 'không gắn vào bản ghi không được xem');

    // ---- gửi thư qua Zoho (gắn cơ hội) → nhật ký + ghi chú vào Cơ hội
    r = await req('/api/mail57/send', { method: 'POST', cookie: a, body: { to: 'minh@kustohome.vn', subject: 'Goku gửi báo giá BG-01', body: 'Kính gửi anh Minh,\nhttps://drive.example/bg', ref: { type: 'deal', id: 'd1' }, template: 'quote' } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.log.noted, true);
    assert.equal(S.sent.length, 1); assert.equal(S.sent[0].user, 'A'); assert.equal(S.sent[0].fromAddress, 'sales.a@goku.vn'); assert.equal(S.sent[0].toAddress, 'minh@kustohome.vn');
    assert.match(S.sent[0].content, /Kính gửi anh Minh,<br>/); assert.equal(S.sent[0].mailFormat, 'html');
    assert.equal((await req('/api/mail57/send', { method: 'POST', cookie: a, body: { to: 'khong-hop-le', subject: 'x' } })).status, 400);
    const deal = (await req('/api/state', { cookie: a })).data.data.deals.find(d => d.id === 'd1');
    assert.match(deal.notes[0].text, /✉ Email "Goku gửi báo giá BG-01"/);
    // chưa kết nối (B ngắt) → mailto + lưu nhật ký; B không gắn được Cơ hội của A
    assert.equal((await req('/api/mail57/log', { method: 'POST', cookie: b, body: { to: 'x@y.vn', subject: 'Hi', ref: { type: 'deal', id: 'd1' } } })).status, 404);
    r = await req('/api/mail57/log', { method: 'POST', cookie: b, body: { to: 'x@y.vn', subject: 'Chào anh', body: 'nội dung' } }); assert.equal(r.status, 200, r.text);
    r = await req('/api/mail57/log', { cookie: a }); assert.equal(r.status, 200);
    assert.equal(r.data.items.length, 1, 'nhật ký riêng của A'); assert.ok(r.data.items[0].links.some(l => l.type === 'deal' && l.id === 'd1'));
    r = await req('/api/mail57/log', { cookie: b }); assert.equal(r.data.items.length, 1); assert.equal(r.data.items[0].subject, 'Chào anh');

    // ---- gắn tay thư lạ vào cơ hội
    r = await req('/api/mail57/link', { method: 'POST', cookie: a, body: { msgId: 'a-2', type: 'deal', id: 'd1' } }); assert.equal(r.status, 200, r.text);
    r = await req('/api/mail57/messages', { cookie: a });
    assert.ok(r.data.messages.find(m => m.id === 'a-2').links.some(l => l.type === 'deal' && l.id === 'd1'));

    // ---- hộp thư chung công ty: nhân viên chưa kết nối riêng đọc hộp thư chung; chỉ Admin kết nối
    assert.equal((await req('/api/mail57/zoho/connect?target=shared', { cookie: a })).status, 403);
    await req('/api/mail57/disconnect', { method: 'POST', cookie: b, body: {} });
    r = await req('/api/mail57/config', { method: 'PUT', cookie: admin, body: { mode: 'shared' } }); assert.equal(r.data.mode, 'shared');
    S.codes['CODE-S'] = 'B';
    r = await req('/api/mail57/zoho/connect?target=shared', { cookie: admin });
    const stateS = new URL(r.data.url).searchParams.get('state');
    r = await req('/api/mail57/zoho/callback?code=CODE-S&state=' + stateS, { cookie: admin, redirect: 'manual' }); assert.match(r.headers.get('location'), /connected/);
    r = await req('/api/mail57/messages?sync=1', { cookie: b }); assert.equal(r.data.mailbox, 'shared'); assert.equal(r.data.messages.length, 1);
    r = await req('/api/mail57/messages', { cookie: a }); assert.equal(r.data.mailbox, 'me', 'A vẫn đọc hộp thư riêng');
    assert.equal((await req('/api/mail57/disconnect', { method: 'POST', cookie: b, body: { target: 'shared' } })).status, 403);
  } finally { child.kill(); srv.close(); }
});
