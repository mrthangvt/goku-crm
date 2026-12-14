// V5.10 · Cơ hội → Google Drive báo giá, với MÁY CHỦ GOOGLE GIẢ LẬP (GDRIVE_TEST_BASE):
// Admin cấu hình (bí mật mã hoá, không trả về trình duyệt) → OAuth đúng tài khoản dùng chung → tạo "Goku - Báo giá/<Năm>/QUOTE - Khách - Tên.xlsx",
// tự điền Link báo giá, bấm lại = cập nhật cùng tệp (giữ link), không tạo trùng khi bấm đồng thời, tệp bị xoá → tạo lại,
// thư mục riêng từng Quote (tuỳ chọn), quyền theo cơ hội được xem, token hết hạn tự làm mới, ngắt kết nối.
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
const FOLDER = 'application/vnd.google-apps.folder';

function googleMock() {
  const S = { files: {}, n: 0, tokens: {}, exchanges: [], refreshes: 0, revoked: [], uploads: 0, replaces: 0, codes: { 'CODE-OK': 'goku.kinhdoanh@gmail.com', 'CODE-OTHER': 'nhanvien@gmail.com', 'CODE-NOSCOPE': 'goku.kinhdoanh@gmail.com' } };
  const json = (res, code, d) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
  const meta = f => ({ id: f.id, name: f.name, mimeType: f.mimeType, parents: f.parents, trashed: !!f.trashed, webViewLink: f.mimeType === FOLDER ? 'https://drive.google.com/drive/folders/' + f.id : 'https://docs.google.com/spreadsheets/d/' + f.id + '/edit', modifiedTime: new Date().toISOString() });
  function parseMultipart(buf, ct) {
    const b = /boundary=(.+)$/.exec(ct)[1], s = buf.toString('latin1');
    const parts = s.split('--' + b).slice(1, -1).map(p => p.replace(/^\r\n/, '').replace(/\r\n$/, ''));
    const head = i => parts[i].indexOf('\r\n\r\n');
    const m = JSON.parse(Buffer.from(parts[0].slice(head(0) + 4), 'latin1').toString('utf8'));
    return { meta: m, bytes: Buffer.from(parts[1].slice(head(1) + 4), 'latin1'), mime: /Content-Type: ([^\r\n]+)/.exec(parts[1])[1] };
  }
  const srv = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks), u = new URL(req.url, 'http://x');
    if (u.pathname === '/token' && req.method === 'POST') {
      const p = new URLSearchParams(body.toString());
      if (p.get('client_id') !== '123-abc.apps.googleusercontent.com' || p.get('client_secret') !== 'GOCSPX-SECRET-XYZ') return json(res, 401, { error: 'invalid_client' });
      if (p.get('grant_type') === 'authorization_code') {
        S.exchanges.push(Object.fromEntries(p));
        const email = S.codes[p.get('code')]; if (!email) return json(res, 400, { error: 'invalid_grant' });
        const at = 'ya29.ACCESS-' + (++S.n); S.tokens[at] = email;
        return json(res, 200, { access_token: at, refresh_token: p.get('code') === 'CODE-NOSCOPE' ? '1//NOSCOPE' : '1//REFRESH-' + email, expires_in: 1, token_type: 'Bearer', scope: p.get('code') === 'CODE-NOSCOPE' ? 'openid https://www.googleapis.com/auth/userinfo.email' : 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/drive.file' });
      }
      if (p.get('grant_type') === 'refresh_token') {
        S.refreshes++; const email = /^1\/\/REFRESH-(.+)$/.exec(p.get('refresh_token') || '')?.[1];
        if (!email || S.revoked.includes(p.get('refresh_token'))) return json(res, 400, { error: 'invalid_grant' });
        const at = 'ya29.ACCESS-' + (++S.n); S.tokens[at] = email;
        return json(res, 200, { access_token: at, expires_in: 3600, token_type: 'Bearer' });
      }
      return json(res, 400, { error: 'unsupported_grant_type' });
    }
    if (u.pathname === '/revoke') { S.revoked.push(u.searchParams.get('token')); return json(res, 200, {}); }
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || ''), who = m && S.tokens[m[1]];
    if (!who) return json(res, 401, { error: { code: 401, message: 'Invalid Credentials', status: 'UNAUTHENTICATED' } });
    if (u.pathname === '/drive/v3/about') return json(res, 200, { user: { emailAddress: who, displayName: who.split('@')[0] } });
    if (u.pathname === '/drive/v3/files' && req.method === 'GET') {
      const q = u.searchParams.get('q'), name = /name='((?:\\'|[^'])*)'/.exec(q)[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\'), parent = /'([^']+)' in parents/.exec(q)[1];
      return json(res, 200, { files: Object.values(S.files).filter(f => f.owner === who && !f.trashed && f.mimeType === FOLDER && f.name === name && f.parents.includes(parent)).map(meta) });
    }
    if (u.pathname === '/drive/v3/files' && req.method === 'POST') {
      const b = JSON.parse(body.toString()); const id = 'F' + (++S.n);
      S.files[id] = { id, name: b.name, mimeType: b.mimeType, parents: b.parents, owner: who }; return json(res, 200, meta(S.files[id]));
    }
    const fm = /^\/drive\/v3\/files\/([\w-]+)$/.exec(u.pathname);
    if (fm && req.method === 'GET') { const f = S.files[fm[1]]; if (!f || f.owner !== who || f.deleted) return json(res, 404, { error: { code: 404, message: 'File not found' } }); return json(res, 200, meta(f)); }
    if (u.pathname === '/upload/drive/v3/files' && req.method === 'POST') {
      assert.equal(u.searchParams.get('uploadType'), 'multipart');
      const p = parseMultipart(body, req.headers['content-type']); const id = 'X' + (++S.n); S.uploads++;
      S.files[id] = { id, name: p.meta.name, mimeType: p.meta.mimeType, parents: p.meta.parents, owner: who, bytes: p.bytes, versions: 1 };
      return json(res, 200, meta(S.files[id]));
    }
    const um = /^\/upload\/drive\/v3\/files\/([\w-]+)$/.exec(u.pathname);
    if (um && req.method === 'PATCH') {
      const f = S.files[um[1]]; if (!f || f.owner !== who || f.deleted) return json(res, 404, { error: { code: 404, message: 'File not found' } });
      const p = parseMultipart(body, req.headers['content-type']); S.replaces++;
      if (p.meta.name) f.name = p.meta.name; f.bytes = p.bytes; f.versions++; return json(res, 200, meta(f));
    }
    json(res, 404, { error: { code: 404, message: 'not found ' + u.pathname } });
  });
  return { S, srv };
}
const xlsx = tag => Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), Buffer.from(('Báo giá ' + tag + ' ').repeat(20), 'utf8')]).toString('base64');

test('V5.10 Google Drive báo giá – cấu hình, OAuth, tạo / cập nhật file, chống trùng, quyền (máy chủ Google giả lập)', { skip: ok ? false : 'thiếu express' }, async () => {
  const { S, srv } = googleMock();
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const gbase = 'http://127.0.0.1:' + srv.address().port;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v510-'));
  const port = 35000 + Math.floor(Math.random() * 20000), baseUrl = `http://127.0.0.1:${port}`;
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', GDRIVE_TEST_BASE: gbase };
  async function req(url, { method = 'GET', cookie = '', body, redirect } = {}) {
    const headers = { ...(cookie ? { Cookie: cookie } : {}) }; if (body) headers['Content-Type'] = 'application/json';
    const r = await fetch(baseUrl + url, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: redirect || 'follow' });
    const t = await r.text();
    return { status: r.status, text: t, headers: r.headers, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
  }
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  const noSecret = (t, msg) => { for (const s of ['GOCSPX-SECRET-XYZ', '1//REFRESH', 'ya29.']) assert.ok(!String(t).includes(s), msg + ': lộ ' + s); };
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const loginC = async u => { const r = await fetch(baseUrl + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Password!123456' }) }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await loginC('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); };
    await mk('sales.a', 'Sales A', 'sales'); await mk('sales.b', 'Sales B', 'sales'); await mk('prod', 'Sản xuất', 'production');
    const a = await loginC('sales.a'), b = await loginC('sales.b'), prod = await loginC('prod');
    let r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'deals', type: 'items', upserts: [
      { id: 501, quote: 'QUOTE3801', name: 'Kusto – Tour 360 / Phim', customer: 'Kusto Home', sales: 'Sales A', status: 'Báo giá', price: 320000000, notes: [] },
      { id: 502, quote: 'QUOTE3802', name: 'Phim 3D', customer: 'Nam Long', sales: 'Sales A', status: 'Báo giá', price: 100000000, notes: [] },
      { id: 503, quote: 'QUOTE3803', name: 'Ảnh dự án', customer: 'Sao Việt', sales: 'Sales A', status: 'Báo giá', price: 50000000, quotationDoc: 'https://onedrive.example/bg-cu', notes: [] }
    ] }] } });
    assert.equal(r.status, 200, r.text);
    const deal = async id => (await req('/api/state', { cookie: a })).data.data.deals.find(d => d.id === id);

    // ---- chưa cấu hình
    r = await req('/api/gdrive/config', { cookie: a }); assert.equal(r.status, 200); assert.equal(r.data.configured, false); assert.equal(r.data.clientId, undefined); assert.equal(r.data.canCreate, true);
    r = await req('/api/gdrive/config', { cookie: prod }); assert.equal(r.data.canCreate, false);
    assert.equal((await req('/api/gdrive/deals/501/quote', { method: 'POST', cookie: a, body: { file: xlsx('a') } })).status, 409, 'chưa cấu hình → 409');

    // ---- chỉ Admin cấu hình; bí mật không trả về, lưu mã hoá
    assert.equal((await req('/api/gdrive/config', { method: 'PUT', cookie: a, body: { clientId: 'x' } })).status, 403);
    assert.equal((await req('/api/gdrive/connect', { cookie: a })).status, 403);
    r = await req('/api/gdrive/config', { method: 'PUT', cookie: admin, body: { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-SECRET-XYZ' } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.hasSecret, true); assert.equal(r.data.configured, true); assert.equal(r.data.connected, false); noSecret(r.text, 'PUT');
    assert.equal(r.data.redirectUri, baseUrl + '/api/gdrive/callback'); assert.equal(r.data.email, 'goku.kinhdoanh@gmail.com', 'mặc định tài khoản Drive dùng chung'); assert.equal(r.data.rootName, 'Goku - Báo giá');
    r = await req('/api/gdrive/config', { cookie: a }); assert.equal(r.data.clientId, undefined); assert.equal(r.data.redirectUri, undefined); noSecret(r.text, 'GET sales');
    const { DatabaseSync } = await import('node:sqlite');
    let sdb = new DatabaseSync(path.join(dataDir, 'goku-crm.sqlite'), { readOnly: true });
    let dump = JSON.stringify(sdb.prepare("SELECT v FROM settings WHERE k LIKE 'gdrive%'").all()); sdb.close();
    assert.ok(!dump.includes('GOCSPX-SECRET-XYZ') && dump.includes('enc:v1:'), 'client secret lưu mã hoá');

    // ---- OAuth: sai tài khoản bị từ chối; đúng tài khoản dùng chung → kết nối
    r = await req('/api/gdrive/connect', { cookie: admin }); assert.equal(r.status, 200, r.text);
    let au = new URL(r.data.url);
    assert.equal(au.origin + au.pathname, gbase + '/o/oauth2/v2/auth');
    assert.equal(au.searchParams.get('client_id'), '123-abc.apps.googleusercontent.com'); assert.equal(au.searchParams.get('access_type'), 'offline'); assert.equal(au.searchParams.get('prompt'), 'consent');
    assert.match(au.searchParams.get('scope'), /auth\/drive\.file/); assert.doesNotMatch(au.searchParams.get('scope'), /auth\/drive( |$)/, 'chỉ quyền drive.file');
    assert.equal(au.searchParams.get('login_hint'), 'goku.kinhdoanh@gmail.com'); assert.equal(au.searchParams.get('redirect_uri'), baseUrl + '/api/gdrive/callback');
    r = await req('/api/gdrive/callback?code=CODE-OTHER&state=' + au.searchParams.get('state'), { cookie: admin, redirect: 'manual' });
    assert.equal(r.status, 302); assert.match(decodeURIComponent(r.headers.get('location')), /gdrive=error.*nhanvien@gmail\.com.*goku\.kinhdoanh@gmail\.com/);
    assert.ok(S.revoked.includes('1//REFRESH-nhanvien@gmail.com'), 'thu hồi token tài khoản sai');
    r = await req('/api/gdrive/connect', { cookie: admin }); au = new URL(r.data.url);
    r = await req('/api/gdrive/callback?code=CODE-NOSCOPE&state=' + au.searchParams.get('state'), { cookie: admin, redirect: 'manual' });
    assert.match(decodeURIComponent(r.headers.get('location')), /gdrive=error.*Chưa cấp quyền Google Drive/, 'bỏ tick quyền Drive → từ chối, báo rõ'); assert.ok(S.revoked.includes('1//NOSCOPE'));
    r = await req('/api/gdrive/config', { cookie: admin }); assert.equal(r.data.connected, false);
    r = await req('/api/gdrive/connect', { cookie: admin }); au = new URL(r.data.url);
    r = await req('/api/gdrive/callback?code=CODE-OK&state=' + au.searchParams.get('state'), { cookie: a, redirect: 'manual' });
    assert.match(r.headers.get('location'), /gdrive=error/, 'state của Admin không dùng được ở tài khoản khác');
    r = await req('/api/gdrive/connect', { cookie: admin }); au = new URL(r.data.url);
    r = await req('/api/gdrive/callback?code=CODE-OK&state=' + au.searchParams.get('state'), { cookie: admin, redirect: 'manual' });
    assert.match(r.headers.get('location'), /gdrive=connected/, decodeURIComponent(r.headers.get('location')));
    assert.equal(S.exchanges.at(-1).redirect_uri, baseUrl + '/api/gdrive/callback');
    r = await req('/api/gdrive/config', { cookie: a }); assert.equal(r.data.connected, true); assert.equal(r.data.account, 'goku.kinhdoanh@gmail.com'); noSecret(r.text, 'sau kết nối');

    // ---- quyền: Sales B không xem được cơ hội của A, Sản xuất không làm báo giá
    assert.equal((await req('/api/gdrive/deals/501/quote', { method: 'POST', cookie: b, body: { file: xlsx('b') } })).status, 403);
    assert.equal((await req('/api/gdrive/deals/501/quote', { method: 'POST', cookie: prod, body: { file: xlsx('p') } })).status, 403);
    assert.equal((await req('/api/gdrive/deals/999/quote', { method: 'POST', cookie: a, body: { file: xlsx('x') } })).status, 404);
    assert.equal((await req('/api/gdrive/deals/501/quote', { method: 'POST', cookie: a, body: { file: Buffer.from('<html>không phải excel</html>'.repeat(10)).toString('base64') } })).status, 400, 'chỉ nhận .xlsx');

    // ---- tạo: Goku - Báo giá / <Năm> / QUOTE - Khách - Tên.xlsx, token hết hạn → tự làm mới
    const year = String(new Date(Date.now() + 7 * 3600e3).getUTCFullYear());
    const before = S.refreshes;
    r = await req('/api/gdrive/deals/501/quote', { method: 'POST', cookie: a, body: { file: xlsx('v1'), template: 'Mẫu Goku chuẩn' } });
    assert.equal(r.status, 200, r.text); noSecret(r.text, 'tạo file');
    assert.ok(S.refreshes > before, 'access token hết hạn → làm mới');
    assert.equal(r.data.updated, false); assert.equal(r.data.linkSet, true); assert.equal(r.data.year, year);
    assert.equal(r.data.name, 'QUOTE3801 - Kusto Home - Kusto – Tour 360 - Phim.xlsx', 'bỏ ký tự cấm "/" trong tên');
    const fid = r.data.file.fileId, f1 = S.files[fid];
    assert.equal(f1.mimeType, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    assert.match(f1.bytes.toString('utf8'), /Báo giá v1/);
    const yearF = S.files[f1.parents[0]], rootF = S.files[yearF.parents[0]];
    assert.equal(yearF.name, year); assert.equal(yearF.mimeType, FOLDER); assert.equal(rootF.name, 'Goku - Báo giá'); assert.deepEqual(rootF.parents, ['root']);
    let d = await deal(501);
    assert.equal(d.quotationDoc, 'https://docs.google.com/spreadsheets/d/' + fid + '/edit'); assert.equal(d.driveQuote.fileId, fid); assert.equal(d.driveQuote.folderLink, 'https://drive.google.com/drive/folders/' + yearF.id);
    assert.equal(d.quoteIssued, true); assert.match(d.notes[0].text, /Tạo file báo giá trên Google Drive/);

    // ---- bấm lại → cập nhật CÙNG tệp, giữ link, không tạo thư mục mới
    const nFiles = Object.keys(S.files).length;
    r = await req('/api/gdrive/deals/501/quote', { method: 'POST', cookie: a, body: { file: xlsx('v2') } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.updated, true); assert.equal(r.data.file.fileId, fid); assert.equal(r.data.file.versions, 2);
    assert.equal(Object.keys(S.files).length, nFiles, 'không tạo thêm tệp / thư mục'); assert.match(S.files[fid].bytes.toString('utf8'), /Báo giá v2/); assert.equal(S.files[fid].versions, 2);
    d = await deal(501); assert.equal(d.quotationDoc, 'https://docs.google.com/spreadsheets/d/' + fid + '/edit');

    // ---- bấm đồng thời nhiều lần → chỉ 1 tệp
    const up0 = S.uploads;
    const rs = await Promise.all([1, 2, 3].map(i => req('/api/gdrive/deals/502/quote', { method: 'POST', cookie: a, body: { file: xlsx('c' + i) } })));
    rs.forEach(x => assert.equal(x.status, 200, x.text));
    assert.equal(S.uploads - up0, 1, 'chỉ tạo 1 tệp'); assert.equal(new Set(rs.map(x => x.data.file.fileId)).size, 1);
    assert.equal(Object.values(S.files).filter(f => f.mimeType === FOLDER && f.name === year).length, 1, 'chỉ 1 thư mục năm');

    // ---- tệp bị xoá trên Drive → tạo lại
    S.files[fid].deleted = true;
    r = await req('/api/gdrive/deals/501/quote', { method: 'POST', cookie: a, body: { file: xlsx('v3') } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.recreated, true); assert.notEqual(r.data.file.fileId, fid);
    d = await deal(501); assert.equal(d.quotationDoc, r.data.link, 'link mới thay link tệp đã xoá');

    // ---- đang có link báo giá khác: giữ nguyên trừ khi người dùng chọn thay
    r = await req('/api/gdrive/deals/503/quote', { method: 'POST', cookie: a, body: { file: xlsx('k') } });
    assert.equal(r.data.linkSet, false); d = await deal(503); assert.equal(d.quotationDoc, 'https://onedrive.example/bg-cu'); assert.ok(d.driveQuote.link);
    r = await req('/api/gdrive/deals/503/quote', { method: 'POST', cookie: a, body: { file: xlsx('k2'), setLink: true } });
    assert.equal(r.data.linkSet, true); d = await deal(503); assert.equal(d.quotationDoc, r.data.link);

    // ---- tuỳ chọn thư mục riêng từng Quote + kiểm tra thư mục
    r = await req('/api/gdrive/config', { method: 'PUT', cookie: admin, body: { perQuote: true, auto: false } }); assert.equal(r.data.perQuote, true); assert.equal(r.data.auto, false);
    await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'deals', type: 'items', upserts: [{ id: 504, quote: 'QUOTE3804', name: 'Tour VR', customer: "Công ty O'Neil", sales: 'Sales A', status: 'Báo giá', price: 1, notes: [] }] }] } });
    r = await req('/api/gdrive/deals/504/quote', { method: 'POST', cookie: a, body: { file: xlsx('q') } }); assert.equal(r.status, 200, r.text);
    const qf = S.files[S.files[r.data.file.fileId].parents[0]];
    assert.equal(qf.name, "QUOTE3804 - Công ty O'Neil"); assert.equal(S.files[qf.parents[0]].name, year);
    r = await req('/api/gdrive/test', { method: 'POST', cookie: admin }); assert.equal(r.status, 200, r.text); assert.equal(r.data.year.name, year); assert.equal(r.data.root.link, 'https://drive.google.com/drive/folders/' + rootF.id);
    assert.equal((await req('/api/gdrive/test', { method: 'POST', cookie: a })).status, 403);
    r = await req('/api/gdrive/deals/501', { cookie: a }); assert.equal(r.status, 200); assert.equal(r.data.file.versions, 1); assert.equal((await req('/api/gdrive/deals/501', { cookie: b })).status, 403);
    r = await req('/api/gdrive/config', { cookie: admin }); assert.ok(r.data.log.some(x => x.action === 'create' && x.ok)); assert.ok(r.data.files >= 4); noSecret(r.text, 'nhật ký');

    // ---- ngắt kết nối → thu hồi token, không tạo được nữa
    r = await req('/api/gdrive/disconnect', { method: 'POST', cookie: admin }); assert.equal(r.status, 200); assert.equal(r.data.connected, false);
    assert.ok(S.revoked.includes('1//REFRESH-goku.kinhdoanh@gmail.com'));
    assert.equal((await req('/api/gdrive/deals/501/quote', { method: 'POST', cookie: a, body: { file: xlsx('z') } })).status, 409);
  } finally { child.kill(); srv.close(); }
});
