// V4.5 · Nguồn quét theo danh sách (nhóm Facebook, diễn đàn, website)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v45-'));
const port = 35000 + Math.floor(Math.random() * 15000), mport = port + 1;
const baseUrl = `http://127.0.0.1:${port}`, mock = `http://127.0.0.1:${mport}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', HUNTER_ALLOW_PRIVATE_URLS: '1',
  ANTHROPIC_API_KEY: 'sk-ant-test-key-0000000000000000', ANTHROPIC_BASE_URL: mock, OPENAI_API_KEY: 'sk-test-openai-000000000000000000', OPENAI_BASE_URL: mock, AI_MONTHLY_BUDGET_USD: '50' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

test('V4.5 quét theo danh sách nguồn', { skip: ok ? false : 'thiếu express' }, async () => {
  const m = spawn(process.execPath, ['test/fixtures/ai-mock.mjs', String(mport)], { cwd: root, stdio: 'ignore' });
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    await mk('mkt.lead', 'MKT Lead', 'mkt_lead'); await mk('mkt.a', 'MKT A', 'mkt_staff'); await mk('mkt.b', 'MKT B', 'mkt_staff'); await mk('sales.a', 'Sales A', 'sales');
    const lead = await login('mkt.lead'), a = await login('mkt.a'), b = await login('mkt.b'), sa = await login('sales.a');
    const run = async (c, body) => { const r = await req('/api/hunter/run', { method: 'POST', cookie: c, body }); assert.equal(r.status, 200, r.text); for (let i = 0; i < 150; i++) { const x = await req('/api/hunter/runs/' + r.data.runId, { cookie: c }); if (x.data.run.status !== 'running') return x.data.run; await sleep(100); } throw new Error('timeout'); };

    // ---- nhập danh sách
    assert.equal((await req('/api/hunter/sources', { method: 'POST', cookie: sa, body: { text: 'https://facebook.com/groups/x' } })).status, 403, 'Sales không thêm nguồn');
    const text = ['# danh sách nguồn', 'https://m.facebook.com/groups/bdsmiennam/?ref=share | BĐS Miền Nam | nhu cầu | TP.HCM',
      'www.facebook.com/groups/BDSmiennam/posts/123 | trùng nhóm', `${mock}/forum/can-thue | Diễn đàn mẫu | cả hai | Long An`,
      `${mock}/login | Trang cần đăng nhập | dự án`, 'https://www.facebook.com/GokuVietnam/ | Fanpage Goku', 'không phải link'].join('\n');
    let r = await req('/api/hunter/sources', { method: 'POST', cookie: a, body: { text, purpose: 'demand' } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.added, 4); assert.equal(r.data.updated, 0); assert.equal(r.data.skipped.length, 2, 'link sai + trùng nhóm'); assert.ok(r.data.skipped.some(x => /Trùng/.test(x.reason)));
    let src = (await req('/api/hunter/sources', { cookie: b })).data.items;
    const grp = src.find(s => s.platform === 'fb_group'), forum = src.find(s => /forum/.test(s.url)), login2 = src.find(s => /login/.test(s.url)), page = src.find(s => s.platform === 'fb_page');
    assert.equal(grp.url, 'https://www.facebook.com/groups/bdsmiennam'); assert.equal(grp.name, 'BĐS Miền Nam', 'không bị dòng trùng đổi tên'); assert.equal(grp.purpose, 'demand'); assert.equal(grp.region, 'TP.HCM');
    assert.equal(forum.platform, 'forum'); assert.equal(forum.purpose, 'both'); assert.equal(login2.purpose, 'projects'); assert.equal(page.url, 'https://www.facebook.com/GokuVietnam');
    assert.equal((await req('/api/hunter/sources', { cookie: sa })).status, 403);
    // ---- sửa / xoá theo quyền
    assert.equal((await req('/api/hunter/sources/' + page.id, { method: 'PATCH', cookie: b, body: { daily: true, name: 'Fanpage Goku VN' } })).status, 200);
    assert.equal((await req('/api/hunter/sources/' + page.id, { method: 'DELETE', cookie: b })).status, 400, 'B không xoá nguồn của A');
    assert.equal((await req('/api/hunter/sources/' + page.id, { method: 'DELETE', cookie: lead })).status, 200);
    assert.equal((await req('/api/hunter/run', { method: 'POST', cookie: a, body: { kind: 'sources', sourceIds: [] } })).status, 400);

    // ---- quét: diễn đàn tải trực tiếp, nhóm Facebook AI tìm giới hạn nguồn, trang đăng nhập → chuyển sang tìm kiếm
    let x = await run(a, { kind: 'sources', sourceIds: [grp.id, forum.id, login2.id], provider: 'claude', days: 7 });
    assert.equal(x.status, 'done', x.error); assert.match(x.query, /3 nguồn/);
    const tools = await (await fetch(mock + '/last-tools')).json();
    assert.ok(tools[0].allowed_domains.includes('facebook.com'), 'Claude chỉ được tìm trong tên miền nguồn');
    let sig = (await req('/api/hunter/signals', { cookie: a })).data.items;
    const fsig = sig.find(s => /flycam dự án nhà phố/.test(s.title)), gsig = sig.find(s => /Quận 7/.test(s.title));
    assert.ok(fsig, 'tín hiệu từ diễn đàn'); assert.match(fsig.post_url, /threads\/can-quay/); assert.equal(fsig.phone, '0908111222'); assert.equal(fsig.source_name, 'Diễn đàn mẫu');
    assert.ok(gsig, 'tín hiệu trong nhóm'); assert.equal(gsig.source_id, grp.id); assert.equal(gsig.location, 'TP.HCM');
    assert.ok(!sig.some(s => /nhóm khác|ngoài Facebook/.test(s.title)), 'bài ngoài nguồn bị loại');
    const proj = (await req('/api/hunter/projects', { cookie: a })).data.items.find(p => /Garden/.test(p.name));
    assert.ok(proj && proj.sources.some(s => /threads\/chu-dau-tu/.test(s.url)), 'dự án từ diễn đàn kèm link bài'); assert.equal(proj.province, 'Long An');
    src = (await req('/api/hunter/sources', { cookie: a })).data.items;
    assert.equal(src.find(s => s.id === forum.id).last_mode, 'fetch'); assert.ok(src.find(s => s.id === forum.id).last_added >= 1);
    assert.equal(src.find(s => s.id === grp.id).last_mode, 'search');
    assert.match(src.find(s => s.id === login2.id).last_error || '', /đăng nhập/);
    // quét lại không tạo trùng
    x = await run(a, { kind: 'sources', sourceIds: [forum.id], provider: 'openai', goal: 'demand' }); assert.equal(x.status, 'done', x.error); assert.equal(x.added, 0);
    // OpenAI: lọc tên miền
    x = await run(a, { kind: 'sources', sourceIds: [grp.id], provider: 'openai' });
    assert.ok((await (await fetch(mock + '/last-tools')).json())[0].filters.allowed_domains.includes('facebook.com'));
    // ---- xuất CSV → nhập lại được
    r = await req('/api/hunter/export/sources', { cookie: b }); assert.equal(r.status, 200); assert.match(r.text, /bdsmiennam/);
    r = await req('/api/hunter/sources', { method: 'POST', cookie: b, body: { text: r.text } }); assert.equal(r.data.added, 0); assert.equal(r.data.updated, 3);
    r = await req('/api/hunter/sources', { method: 'POST', cookie: a, body: { text: 'https://facebook.com/groups/bdsmiennam | Tên khác' } }); assert.equal(r.data.updated, 1);
    assert.equal((await req('/api/hunter/sources', { cookie: a })).data.items.find(s => s.id === grp.id).name, 'BĐS Miền Nam', 'nhập lại không đổi tên nguồn đang dùng');
    // ---- quét mỗi sáng gồm nguồn được bật
    await req('/api/hunter/sources/' + forum.id, { method: 'PATCH', cookie: a, body: { daily: true } });
    x = await run(admin, { kind: 'daily' }); assert.equal(x.status, 'done', x.error);
    assert.ok(JSON.parse(JSON.stringify((await req('/api/hunter/runs/' + x.id, { cookie: admin })).data.run.detail)).steps.some(s => s.step === 'sources'));
    // ---- xoá hàng loạt (Trưởng phòng)
    r = await req('/api/hunter/sources/delete', { method: 'POST', cookie: lead, body: { ids: [grp.id, forum.id] } }); assert.equal(r.data.removed, 2);
    assert.equal((await req('/api/hunter/signals', { cookie: a })).data.items.find(s => s.id === gsig.id).source_id, null);
  } finally { child.kill(); m.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
