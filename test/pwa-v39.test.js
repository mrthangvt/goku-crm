// V3.9 · PWA, Goku Bell (thông báo đẩy theo quyền), phiên đăng nhập & thu hồi
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v39-pwa-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1' };
const expressInstalled = fs.existsSync(path.join(root, 'node_modules/express/index.js')) && fs.existsSync(path.join(root, 'node_modules/web-push'));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const LOG = path.join(dataDir, 'push-dryrun.jsonl');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, headers: r.headers, data: await r.text().then(t => { try { return JSON.parse(t); } catch { return t; } }) };
}
const sub = n => ({ endpoint: `https://push.example.test/ep-${n}`, keys: { p256dh: 'BK' + n.padEnd(20, 'x'), auth: 'au' + n } });
function takeLog() { if (!fs.existsSync(LOG)) return []; const rows = fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)); fs.unlinkSync(LOG); return rows; }

test('V3.9 PWA · Goku Bell · phiên đăng nhập', { skip: expressInstalled ? false : 'thiếu express/web-push' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }

    // ---- Tệp PWA công khai
    let r = await req('/sw.js');
    assert.equal(r.status, 200, err);
    assert.match(r.headers.get('cache-control'), /no-cache/);
    assert.ok(r.data.includes(`'${pkg.version}-`) && !r.data.includes('__VERSION__'));
    assert.match(r.data, /\/api\//); // có quy tắc loại trừ API
    r = await req('/manifest.webmanifest');
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /manifest\+json/);
    assert.equal(r.data.short_name, 'Goku CRM'); assert.equal(r.data.display, 'standalone');
    assert.ok(r.data.icons.some(i => i.purpose === 'maskable'));
    for (const u of ['/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png', '/icons/badge-96.png', '/icons/splash/splash-1179x2556.png', '/offline.html', '/favicon.ico', '/assets/js/v39/pwa.js', '/assets/css/v39.css'])
      assert.equal((await req(u)).status, 200, u);
    assert.equal((await req('/assets/js/v39/app.js')).status, 401, 'module CRM vẫn cần đăng nhập');
    const html = (await req('/')).data;
    assert.match(html, /rel="manifest"/); assert.match(html, /apple-touch-startup-image/); assert.match(html, /v39\/app\.js/);

    // ---- Tài khoản
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', headers: {}, body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const ids = {};
    const mk = async (username, name, role, extra = {}) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456', ...extra } }); assert.equal(r.status, 200, JSON.stringify(r.data)); ids[username] = r.data.user.id; };
    await mk('sales.a', 'Sales A', 'sales', { team: 'KD1' });
    await mk('sales.b', 'Sales B', 'sales', { team: 'KD2' });
    await mk('tp.kd1', 'TP KD1', 'sales_lead', { team: 'KD1' });
    await mk('mkt.a', 'Mkt A', 'mkt_staff');
    const sa = await login('sales.a'), sb = await login('sales.b'), tp = await login('tp.kd1'), mkc = await login('mkt.a');

    // ---- Cấu hình thông báo theo vai trò
    r = await req('/api/push/config', { cookie: sa });
    assert.equal(r.status, 200); assert.ok(r.data.publicKey.length > 60);
    assert.ok(r.data.events.some(e => e.id === 'lead_assigned')); assert.ok(!r.data.events.some(e => e.id === 'receipt'));
    assert.equal(r.data.allEvents, undefined, 'chỉ Admin thấy ma trận');
    assert.ok((await req('/api/push/config', { cookie: admin })).data.allEvents.lead_new);
    // đăng ký sai → từ chối
    assert.equal((await req('/api/push/subscribe', { method: 'POST', cookie: sa, body: { subscription: { endpoint: 'http://x' } } })).status, 400);
    for (const [c, n] of [[admin, 'admin'], [sa, 'sa'], [sb, 'sb'], [tp, 'tp']]) {
      r = await req('/api/push/subscribe', { method: 'POST', cookie: c, body: { subscription: sub(n) } });
      assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.devices, 1);
    }

    // ---- Lead mới từ MKT giao Sales A → Sales A (giao cho tôi), TP KD1 + Admin (lead mới); Sales B không nhận
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    takeLog();
    r = await ops(mkc, [{ key: 'leads', type: 'items', upserts: [{ id: 101, name: 'Vinhomes Ocean Park', source: 'Facebook Ads', sales: 'Sales A', status: 'Mới', note: [] }], deletes: [] }]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await sleep(400);
    let log = takeLog();
    const got = (id, all) => log.filter(x => x.userId === id && (all || /^lead_/.test(x.event))).map(x => x.event);
    assert.deepEqual(got(ids['sales.a']), ['lead_assigned']);
    assert.deepEqual(got(ids['tp.kd1']), ['lead_new']);
    assert.ok(got(1).includes('lead_new'), 'Admin nhận lead mới');
    assert.deepEqual(got(ids['sales.b']), [], 'Sales khác phòng không nhận');
    const p = log.find(x => x.userId === ids['sales.a']);
    assert.equal(p.url, '/#leads'); assert.ok(!/\d{9,}/.test(p.body), 'không chứa số điện thoại');

    // ---- Tắt loại thông báo; tuỳ chọn cá nhân không ghi đè cài đặt thông báo
    assert.equal((await req('/api/push/prefs', { method: 'PUT', cookie: tp, body: { notify: { lead_new: false } } })).status, 200);
    assert.equal((await req('/api/prefs', { method: 'PUT', cookie: tp, body: { prefs: { v22Dashboard: { a: 1 }, notify: { lead_new: true } } } })).status, 200);
    r = await req('/api/prefs', { cookie: tp });
    assert.deepEqual(r.data.prefs.v22Dashboard, { a: 1 }); assert.equal(r.data.prefs.notify.lead_new, false);
    assert.deepEqual((await req('/api/state', { cookie: tp })).data.prefs.v22Dashboard, { a: 1 });
    assert.equal((await req('/api/push/config', { cookie: tp })).data.events.find(e => e.id === 'lead_new').on, false);
    await ops(mkc, [{ key: 'leads', type: 'items', upserts: [{ id: 102, name: 'Lead 2', sales: 'Sales A', status: 'Mới', note: [] }], deletes: [] }]);
    await sleep(400); log = takeLog();
    assert.deepEqual(got(ids['tp.kd1']), [], 'đã tắt thì không nhận');

    // ---- Admin tắt "Lead giao cho tôi" với vai trò Sales (ma trận dataScopes.push)
    const ds = (await req('/api/state', { cookie: admin })).data.data.dataScopes || {};
    assert.equal((await ops(admin, [{ key: 'dataScopes', type: 'set', value: { ...ds, push: { lead_assigned: ['sales_lead'] } } }])).status, 200);
    await ops(mkc, [{ key: 'leads', type: 'items', upserts: [{ id: 103, name: 'Lead 3', sales: 'Sales A', status: 'Mới', note: [] }], deletes: [] }]);
    await sleep(400); log = takeLog();
    assert.deepEqual(got(ids['sales.a']), [], 'vai trò bị Admin tắt');
    assert.ok(!(await req('/api/push/config', { cookie: sa })).data.events.some(e => e.id === 'lead_assigned'));
    await ops(admin, [{ key: 'dataScopes', type: 'set', value: { ...ds } }]);

    // ---- Yêu cầu duyệt → người duyệt nhận "approval"
    r = await req('/api/requests', { method: 'POST', cookie: sa, body: { recordId: 101, action: 'update', changes: { phone: '0999' }, reason: 'Khách đổi số' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await sleep(400); log = takeLog();
    assert.ok(got(ids['tp.kd1'], 1).includes('approval') || got(1, 1).includes('approval'), JSON.stringify(log));

    // ---- Phiên đăng nhập: liệt kê, đăng xuất thiết bị khác
    const sa2 = await login('sales.a');
    r = await req('/api/auth/sessions', { cookie: sa2 });
    assert.equal(r.data.sessions.length, 2); assert.equal(r.data.sessions.filter(s => s.current).length, 1);
    assert.ok(r.data.sessions[0].device);
    r = await req('/api/auth/sessions/revoke-others', { method: 'POST', cookie: sa2 });
    assert.equal(r.data.revoked, 1);
    assert.equal((await req('/api/auth/me', { cookie: sa })).status, 401, 'phiên cũ bị thu hồi');
    assert.equal((await req('/api/auth/me', { cookie: sa2 })).status, 200);
    // nhân viên không xem / thu hồi phiên người khác
    assert.equal((await req(`/api/users/${ids['sales.b']}/sessions`, { cookie: sa2 })).status, 403);
    assert.equal((await req(`/api/users/${ids['sales.b']}/revoke`, { method: 'POST', cookie: sa2 })).status, 403);

    // ---- Admin thu hồi (nghỉ việc / mất máy): đăng xuất ngay, xoá đăng ký thông báo
    r = await req(`/api/users/${ids['sales.b']}/sessions`, { cookie: admin });
    assert.equal(r.data.devices, 1); assert.equal(r.data.sessions.length, 1);
    r = await req(`/api/users/${ids['sales.b']}/revoke`, { method: 'POST', cookie: admin });
    assert.equal(r.status, 200); assert.equal(r.data.revoked, 1);
    assert.equal((await req('/api/auth/me', { cookie: sb })).status, 401);
    assert.equal((await req(`/api/users/${ids['sales.b']}/sessions`, { cookie: admin })).data.devices, 0);
    // Tạm khoá tài khoản → cũng xoá phiên + thông báo
    assert.equal((await req(`/api/users/${ids['tp.kd1']}`, { method: 'PATCH', cookie: admin, body: { active: false } })).status, 200);
    assert.equal((await req('/api/auth/me', { cookie: tp })).status, 401);
    assert.equal((await req(`/api/users/${ids['tp.kd1']}/sessions`, { cookie: admin })).data.devices, 0);

    // ---- Đăng xuất an toàn: gỡ đăng ký thiết bị, Clear-Site-Data
    await req('/api/push/subscribe', { method: 'POST', cookie: sa2, body: { subscription: sub('sa2') } });
    r = await req('/api/auth/logout', { method: 'POST', cookie: sa2, body: { endpoint: sub('sa2').endpoint } });
    assert.equal(r.status, 200); assert.match(r.headers.get('clear-site-data') || '', /storage/);
    r = await req(`/api/users/${ids['sales.a']}/sessions`, { cookie: admin });
    assert.equal(r.data.sessions.length, 0); assert.equal(r.data.devices, 1, 'chỉ gỡ thiết bị đang đăng xuất (ep-sa còn)');
    const sa3 = await login('sales.a'), sa4 = await login('sales.a');
    await req('/api/auth/logout', { method: 'POST', cookie: sa3, body: { everywhere: true } });
    assert.equal((await req('/api/auth/me', { cookie: sa4 })).status, 401, 'đăng xuất mọi thiết bị');
    assert.equal((await req(`/api/users/${ids['sales.a']}/sessions`, { cookie: admin })).data.devices, 0);
  } finally {
    child.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
