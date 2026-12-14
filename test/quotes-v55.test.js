// V5.5 · Thư viện mẫu báo giá trên máy chủ (không thêm route mới – dùng khoá v31 + API tệp + nhóm Trò chuyện sẵn có):
// - danh sách mẫu nằm trong v31.quoteTemplates: Sales KHÔNG ghi được, Admin / Sales Director / BOD ghi được, mọi người đọc được
// - tệp mẫu tải lên qua /api/files; Sales chỉ đọc được khi mẫu đã được chia sẻ vào nhóm Trò chuyện Sales là thành viên
// - đăng ký trường dùng chung & thứ tự nạp tệp giao diện
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-quotes55-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', NODE_ENV: 'test', SKIP_LEGACY_SCAN: '1' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body, raw } = {}) {
  const headers = { ...(cookie ? { Cookie: cookie } : {}) };
  if (raw) headers['Content-Type'] = 'application/octet-stream'; else if (body) headers['Content-Type'] = 'application/json';
  const r = await fetch(baseUrl + url, { method, headers, body: raw || (body ? JSON.stringify(body) : undefined) });
  const buf = new Uint8Array(await r.arrayBuffer()), t = new TextDecoder().decode(buf);
  return { status: r.status, text: t, buf, headers: r.headers, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}
vm.runInThisContext(fs.readFileSync(path.join(root, 'public/assets/js/v55/quote-template.js'), 'utf8'));
const T = globalThis.GokuQuoteTemplate;

test('V5.5 giao diện: trường quoteTemplates thuộc phần dùng chung của v31, nạp trước v32/sync.js; quotes.js nạp sau v37/ai.js', () => {
  const src = fs.readFileSync(path.join(root, 'public/assets/js/modules/12-ratecard-ops.js'), 'utf8');
  assert.match(src, /sp\.v31\.push\('quoteTemplates'\)/);
  // thứ tự nạp toàn cục theo sổ đăng ký (máy chủ dùng sổ này; manifest.json chỉ là danh sách dự phòng / bản offline)
  const reg0 = JSON.parse(fs.readFileSync(path.join(root, 'modules/registry.json'), 'utf8'));
  const list = reg0.modules.flatMap(m => (m.client?.js || [])).sort((a, b) => a.order - b.order).map(x => x.path);
  const at = s => list.findIndex(x => x.endsWith(s));
  assert.ok(at('v55/quote-template.js') >= 0 && at('v55/quote-template.js') < at('modules/12-ratecard-ops.js'));
  assert.ok(at('modules/12-ratecard-ops.js') < at('v32/sync.js'), 'đăng ký G.split trước khi sync.js khởi tạo');
  assert.ok(at('v37/ai.js') < at('v55/quotes.js') && at('v55/quotes.js') < at('v32/finalize.js'));
  const reg = JSON.parse(fs.readFileSync(path.join(root, 'modules/registry.json'), 'utf8'));
  const q = reg.modules.find(m => m.id === 'quotes');
  for (const f of ['public/assets/js/v55/quote-template.js', 'public/assets/js/v55/quotes.js']) assert.ok(q.client.js.some(x => x.path === f), f);
  assert.ok(q.tests.includes('test/quotes-v55.test.js') && q.tests.includes('test/quote-template-v55.test.js'));
});

test('V5.5 máy chủ: quyền ghi danh sách mẫu (v31) & quyền đọc tệp mẫu', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let errs = ''; child.stderr.on('data', b => errs += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + errs); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    await mk('sd.an', 'Sales Director An', 'sales_director'); await mk('sale.binh', 'Sales Bình', 'sales'); await mk('bod.cuong', 'BOD Cường', 'bod'); await mk('sx.dung', 'Sản xuất Dũng', 'production');
    const SD = await login('sd.an'), S = await login('sale.binh'), BOD = await login('bod.cuong'), PX = await login('sx.dung');
    const ops = (cookie, o) => req('/api/state/ops', { method: 'POST', cookie, body: { ops: o } });
    const v31 = extra => ({ groups: ['Ảnh', 'Phim', 'Tour 360', '3D', 'UE'], overrides: { 'PROD-A004-R7': { price: 5600000 } }, deletedCodes: {}, quoteTemplates: { list: [], defaultId: 'sys-v28' }, ...extra });

    // Admin khởi tạo Ratecard + danh sách mẫu
    let r = await ops(admin, [{ key: 'v31', type: 'set', value: v31() }]); assert.equal(r.status, 200, r.text);
    // Sales không ghi được danh sách mẫu (khoá Ratecard)
    const tplMeta = { id: 'tpl_sales', name: 'Mẫu lén', fileId: 'x' };
    r = await ops(S, [{ key: 'v31', type: 'set', value: v31({ quoteTemplates: { list: [tplMeta], defaultId: 'tpl_sales' } }) }]);
    assert.notEqual(r.status, 200); assert.match(r.data.error, /Ratecard/);
    // Sales Director & BOD ghi được
    const blank = await T.blankTemplate({ guide: true });
    const up = await req('/api/files?ref=chat&name=' + encodeURIComponent('Mẫu tiếng Anh.xlsx'), { method: 'POST', cookie: SD, raw: blank });
    assert.equal(up.status, 200, up.text); const fileId = up.data.file.id;
    const meta = { id: 'tpl_en', name: 'Mẫu tiếng Anh', fileId, placeholders: (await T.inspect(blank)).placeholders, services: ['Ảnh'], uploadedBy: 'Sales Director An', uploadedAt: new Date().toISOString() };
    r = await ops(SD, [{ key: 'v31', type: 'set', value: v31({ quoteTemplates: { list: [meta], defaultId: 'tpl_en' } }) }]); assert.equal(r.status, 200, r.text);
    r = await ops(BOD, [{ key: 'v31', type: 'set', value: v31({ quoteTemplates: { list: [meta, { ...meta, id: 'tpl_bod', name: 'Mẫu BOD' }], defaultId: 'tpl_en' } }) }]); assert.equal(r.status, 200, r.text);
    // mọi người đọc được danh sách (Ratecard vẫn nguyên)
    const st = await req('/api/state', { cookie: S });
    assert.deepEqual(st.data.data.v31.quoteTemplates.list.map(x => x.id), ['tpl_en', 'tpl_bod']);
    assert.equal(st.data.data.v31.overrides['PROD-A004-R7'].price, 5600000);

    // Tệp mẫu: trước khi chia sẻ – chỉ Admin và người tải lên đọc được
    assert.equal((await req('/api/files/' + fileId, { cookie: S })).status, 404);
    assert.equal((await req('/api/files/' + fileId, { cookie: admin })).status, 200);
    assert.equal((await req('/api/files/' + fileId, { cookie: SD })).status, 200);
    // chia sẻ vào nhóm "Kinh doanh" (phòng ban) → Sales đọc được, Sản xuất thì không
    await req('/api/chat/admin/sync', { method: 'POST', cookie: admin, body: {} });
    const chans = (await req('/api/chat/channels', { cookie: SD })).data.channels;
    const sales = chans.find(c => c.refType === 'dept' && c.refId === 'sales'), company = chans.find(c => c.refType === 'company');
    assert.ok(sales && company, JSON.stringify(chans.map(c => [c.refType, c.refId])));
    r = await req(`/api/chat/channels/${sales.id}/messages`, { method: 'POST', cookie: SD, body: { text: '📄 Mẫu báo giá: **Mẫu tiếng Anh**', files: [fileId] } }); assert.equal(r.status, 200, r.text);
    const got = await req('/api/files/' + fileId + '?download=1', { cookie: S });
    assert.equal(got.status, 200);
    assert.equal(crypto.createHash('sha256').update(got.buf).digest('hex'), crypto.createHash('sha256').update(blank).digest('hex'), 'Sales tải đúng tệp mẫu');
    assert.equal((await req('/api/files/' + fileId, { cookie: PX })).status, 404, 'không thuộc nhóm → không đọc được');
    // Sales xuất được theo mẫu vừa tải về
    const filled = await T.fill(got.buf, T.quoteData({ quote: 'GK-1', customer: 'CĐT', items: [{ name: 'Chụp ảnh', qty: 2, price: 1000, vat: '8' }] }));
    assert.ok((await T.unzip(filled.bytes)).some(f => f.name === 'xl/worksheets/sheet1.xml'));
    // Mẫu thứ 2 chia sẻ cho Toàn công ty (Admin tải lên) → mọi nhân viên đọc được
    const up2 = await req('/api/files?ref=chat&name=mau2.xlsx', { method: 'POST', cookie: admin, raw: blank });
    r = await req(`/api/chat/channels/${company.id}/messages`, { method: 'POST', cookie: admin, body: { text: 'Mẫu báo giá: Mẫu 2', files: [up2.data.file.id] } }); assert.equal(r.status, 200, r.text);
    assert.equal((await req('/api/files/' + up2.data.file.id, { cookie: S })).status, 200);
    assert.equal((await req('/api/files/' + up2.data.file.id, { cookie: PX })).status, 200);
    // Sales không tự đính kèm được tệp của người khác vào nhóm để "mở khoá" (kiểm tra của Trò chuyện)
    const up3 = await req('/api/files?ref=quoteTemplates&name=mau3.xlsx', { method: 'POST', cookie: SD, raw: blank });
    r = await req(`/api/chat/channels/${sales.id}/messages`, { method: 'POST', cookie: S, body: { text: 'thử', files: [up3.data.file.id] } });
    assert.equal(r.status, 200, r.text); assert.equal((r.data.message.files || []).length, 0, 'tệp của người khác bị bỏ khỏi tin nhắn');
    assert.equal((await req('/api/files/' + up3.data.file.id, { cookie: S })).status, 404);
    // xoá tin chia sẻ → Sales mất quyền đọc tệp
    const msgs = (await req(`/api/chat/channels/${sales.id}/messages`, { cookie: SD })).data;
    const m = (msgs.messages || msgs.items || []).find(x => (x.files || []).some(f => f.id === fileId));
    assert.ok(m, 'có tin chia sẻ');
    assert.equal((await req('/api/chat/messages/' + m.id, { method: 'DELETE', cookie: SD })).status, 200);
    assert.equal((await req('/api/files/' + fileId, { cookie: S })).status, 404);
  } finally { child.kill(); }
});
