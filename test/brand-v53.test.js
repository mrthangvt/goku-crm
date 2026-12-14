// V5.3 · Thương hiệu menu trái: chỉ Admin đổi logo / tên / mô tả; mọi người thấy giống nhau; không nhận SVG; giới hạn 1 MB.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v53b-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body, raw, type } = {}) {
  const headers = { ...(cookie ? { Cookie: cookie } : {}) };
  if (body) headers['Content-Type'] = 'application/json';
  if (raw) headers['Content-Type'] = type || 'application/octet-stream';
  const r = await fetch(baseUrl + url, { method, headers, body: raw || (body ? JSON.stringify(body) : undefined) });
  const buf = Buffer.from(await r.arrayBuffer()), t = buf.toString('utf8');
  return { status: r.status, headers: r.headers, buf, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}
// PNG 1×1 hợp lệ
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

test('V5.3 thương hiệu: Admin tuỳ biến logo / tên / mô tả, người khác chỉ xem', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env: { ...env, REMINDERS_ENABLED: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const cookieOf = async u => { const r = await fetch(baseUrl + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Password!123456' }) }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await cookieOf('admin');
    for (const [u, role] of [['bgd', 'bod'], ['thanh', 'sales']]) assert.equal((await req('/api/users', { method: 'POST', cookie: admin, body: { username: u, name: u, role, password: 'Password!123456' } })).status, 200);
    const bod = await cookieOf('bgd'), sales = await cookieOf('thanh');

    assert.equal((await req('/api/brand')).status, 401, 'phải đăng nhập');
    let r = await req('/api/brand', { cookie: sales });
    assert.equal(r.status, 200); assert.equal(r.data.brand.name, 'GOKU CRM'); assert.equal(r.data.brand.tagline, 'Không gian kinh doanh'); assert.equal(r.data.brand.logo, '');
    // chỉ Admin (Ban giám đốc cũng không)
    for (const who of [bod, sales]) {
      assert.equal((await req('/api/brand', { method: 'PUT', cookie: who, body: { name: 'Hack' } })).status, 403);
      assert.equal((await req('/api/brand/logo', { method: 'POST', cookie: who, raw: PNG, type: 'image/png' })).status, 403);
      assert.equal((await req('/api/brand/logo', { method: 'DELETE', cookie: who })).status, 403);
    }
    assert.equal((await req('/api/brand', { method: 'PUT', cookie: admin, body: { name: '   ' } })).status, 400, 'tên trống');
    r = await req('/api/brand', { method: 'PUT', cookie: admin, body: { name: 'Kame <b>Studio</b>', tagline: 'Không gian sáng tạo' } });
    assert.equal(r.status, 200); assert.equal(r.data.brand.name, 'Kame b Studio /b', 'bỏ ký tự < >');
    // SVG / tệp lạ / quá 1 MB bị từ chối
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>');
    r = await req('/api/brand/logo', { method: 'POST', cookie: admin, raw: svg, type: 'image/svg+xml' }); assert.equal(r.status, 400); assert.match(r.data.error, /PNG, JPG hoặc WebP/);
    r = await req('/api/brand/logo', { method: 'POST', cookie: admin, raw: Buffer.concat([PNG, Buffer.alloc(1024 * 1024 + 10)]), type: 'image/png' }); assert.ok([400, 413].includes(r.status), String(r.status));
    // PNG hợp lệ → mọi người thấy cùng logo
    r = await req('/api/brand/logo', { method: 'POST', cookie: admin, raw: PNG, type: 'image/png' }); assert.equal(r.status, 200, JSON.stringify(r.data));
    const url = r.data.brand.logoUrl; assert.match(url, /^\/api\/brand\/logo\?v=[a-f0-9]{12}\.png$/);
    r = await req('/api/brand', { cookie: sales }); assert.equal(r.data.brand.name, 'Kame b Studio /b'); assert.equal(r.data.brand.tagline, 'Không gian sáng tạo'); assert.equal(r.data.brand.logoUrl, url);
    r = await req(url, { cookie: sales }); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png'); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.ok(r.buf.equals(PNG));
    assert.ok(fs.readdirSync(path.join(dataDir, 'avatars')).some(f => /^brand-[a-f0-9]{12}\.png$/.test(f)), 'lưu cùng thư mục ảnh đại diện');
    // gỡ logo / khôi phục mặc định
    r = await req('/api/brand/logo', { method: 'DELETE', cookie: admin }); assert.equal(r.status, 200); assert.equal(r.data.brand.logo, '');
    assert.equal((await req(url, { cookie: sales })).status, 404);
    r = await req('/api/brand', { method: 'PUT', cookie: admin, body: { reset: true } }); assert.equal(r.status, 200);
    assert.equal(r.data.brand.name, 'GOKU CRM'); assert.equal(r.data.brand.tagline, 'Không gian kinh doanh'); assert.equal(r.data.brand.custom, false);
  } finally { child.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
