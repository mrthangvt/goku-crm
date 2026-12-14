// V5.15 · Cơ hội → Google Drive báo giá: MỌI tài khoản được phân quyền ở Cơ hội (Phân quyền dữ liệu, không "Chỉ xem") tạo được
// folder & file báo giá (trước đây theo danh sách vai trò cố định); tải được tệp MẪU BÁO GIÁ trong thư viện mẫu mà không cần
// được chia sẻ qua nhóm Trò chuyện (chỉ tệp nằm trong v31.quoteTemplates).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v515q-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', PMX_SCHEDULER: '0' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body, raw } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : raw ? { 'Content-Type': 'application/octet-stream' } : {}) }, body: raw || (body ? JSON.stringify(body) : undefined) });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

test('V5.15 quyền làm báo giá theo Phân quyền dữ liệu ở Cơ hội + tải mẫu báo giá của thư viện', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let errs = ''; child.stderr.on('data', b => errs += b);
  try {
    for (let i = 0; i < 200; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + errs); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin'), ids = {};
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, r.text); ids[username] = r.data.user.id; };
    await mk('sale.a', 'Sales A', 'sales'); await mk('mkt.b', 'Marketing B', 'mkt_staff'); await mk('sx.c', 'Sản xuất C', 'production'); await mk('sale.d', 'Sales D', 'sales'); await mk('sx.e', 'Sản xuất E', 'production');
    const [S, MK, PX, SD, PE] = await Promise.all(['sale.a', 'mkt.b', 'sx.c', 'sale.d', 'sx.e'].map(login));
    const ops = (cookie, o) => req('/api/state/ops', { method: 'POST', cookie, body: { ops: o } });
    // Phân quyền dữ liệu: Sales D chỉ xem Cơ hội; Sản xuất E được cấp riêng Cơ hội "Của mình"
    assert.equal((await ops(admin, [{ key: 'dataScopes', type: 'set', value: { matrix: {}, users: { [ids['sale.d']]: { readonly: { deals: true } }, [ids['sx.e']]: { deals: 'own' } } } }])).status, 200);
    const can = async c => (await req('/api/gdrive/config', { cookie: c })).data.canCreate;
    assert.equal(await can(admin), true); assert.equal(await can(S), true);
    assert.equal(await can(MK), true, 'Marketing được phân quyền Cơ hội (trước V5.15 bị chặn theo vai trò)');
    assert.equal(await can(PX), false, 'Sản xuất mặc định không xem Cơ hội');
    assert.equal(await can(SD), false, 'Chỉ xem → không tạo báo giá');
    assert.equal(await can(PE), true, 'được cấp riêng Cơ hội → tạo được');
    // tạo báo giá: kiểm tra quyền trước kết nối Drive
    await ops(admin, [{ key: 'deals', type: 'items', upserts: [{ id: 801, quote: 'QUOTE3901', name: 'Phim giả', customer: 'Khách Giả', sales: 'Sales A', status: 'Báo giá', price: 1 }], deletes: [] }]);
    assert.equal((await req('/api/gdrive/deals/801/quote', { method: 'POST', cookie: SD, body: { file: 'UEsDBA==' } })).status, 403);
    assert.equal((await req('/api/gdrive/deals/801/quote', { method: 'POST', cookie: PX, body: { file: 'UEsDBA==' } })).status, 403);

    // thư viện mẫu: Admin tải tệp mẫu (không chia sẻ nhóm chat) → Sales tải qua /api/gdrive/template
    const bytes = Buffer.from('PK\u0003\u0004 mau bao gia gia lap '.repeat(10));
    const up = await req('/api/files?ref=quoteTemplates&name=' + encodeURIComponent('Mẫu Goku.xlsx'), { method: 'POST', cookie: admin, raw: bytes }); assert.equal(up.status, 200, up.text);
    const other = await req('/api/files?ref=quoteTemplates&name=khac.xlsx', { method: 'POST', cookie: admin, raw: bytes }); assert.equal(other.status, 200);
    const fileId = up.data.file.id;
    assert.equal((await ops(admin, [{ key: 'v31', type: 'set', value: { groups: [], overrides: {}, deletedCodes: {}, quoteTemplates: { list: [{ id: 'tpl_goku', name: 'Mẫu Goku', fileId }], defaultId: 'tpl_goku' } } }])).status, 200);
    assert.equal((await req('/api/files/' + fileId, { cookie: S })).status, 404, 'API tệp chung vẫn chặn');
    let r = await req('/api/gdrive/template/' + fileId, { cookie: S }); assert.equal(r.status, 200); assert.equal(r.text.length, bytes.length);
    assert.match(r.headers.get('content-type'), /spreadsheetml/);
    assert.equal((await req('/api/gdrive/template/' + fileId, { cookie: MK })).status, 200);
    assert.equal((await req('/api/gdrive/template/' + fileId, { cookie: PX })).status, 403);
    assert.equal((await req('/api/gdrive/template/' + other.data.file.id, { cookie: S })).status, 404, 'tệp không nằm trong thư viện mẫu');
  } finally { child.kill(); await sleep(150); fs.rmSync(dataDir, { recursive: true, force: true }); }
});

test('V5.15 giao diện: tải mẫu dự phòng qua /api/gdrive/template, nạp cấu hình Drive cho mọi người, nhãn Sales theo người tạo', () => {
  const q = fs.readFileSync(path.join(root, 'public/assets/js/v55/quotes.js'), 'utf8'), d = fs.readFileSync(path.join(root, 'public/assets/js/v54/deals.js'), 'utf8');
  assert.match(q, /\/api\/gdrive\/template\//); assert.match(q, /d\.sales \|\| d\.createdBy/);
  assert.doesNotMatch(d, /function QUOTE_ROLE/);
});
