// V5.22 · Nơi làm việc: đơn của BOD do Admin duyệt → thông báo chờ duyệt tự đọc, việc duyệt đóng và không bị trình duyệt cũ mở lại
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-wp522-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', SKIP_LEGACY_SCAN: '1', WORKPLACE_TEST_CLOCK: '1' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PW = 'Password!123456';
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}
async function boot() {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const log = { err: '' }; child.stderr.on('data', b => log.err += b);
  for (let i = 0; i < 100; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
  execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị Goku', PW], { cwd: root, env, stdio: 'pipe' });
  const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: PW } }); assert.equal(r.status, 200, u + ' ' + r.text + log.err); return r.headers.get('set-cookie').split(';')[0]; };
  const admin = await login('admin');
  const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: PW, mustChange: false } }); assert.equal(r.status, 200, r.text); return r.data.user?.id; };
  const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
  const items = (key, ups, dels = []) => [{ key, type: 'items', upserts: ups, deletes: dels }];
  const state = async c => (await req('/api/state', { cookie: c })).data.data;
  return { child, log, login, admin, mk, ops, items, state, req };
}
const at = (day, hm) => new Date(`${day}T${hm}:00+07:00`).toISOString();

test('V5.22 đơn BOD: Admin duyệt xong không còn thông báo / việc treo', { skip: ok ? false : 'thiếu express' }, async () => {
  const S = await boot();
  try {
    await S.mk('bgd', 'Vũ BGĐ', 'bod');
    const bod = await S.login('bgd');
    let r = await S.req('/api/workplace/requests', { method: 'POST', cookie: bod, body: { type: 'adjust', start: '2026-10-24', startTime: '10:08', endTime: '12:08', reason: 'Công tác dự án', testNow: at('2026-10-24', '13:00') } });
    assert.equal(r.status, 200, r.text);
    const id = r.data.request.id;
    let notes = (await S.req('/api/notifications?event=workplace', { cookie: S.admin })).data.items;
    assert.ok(notes.some(n => n.url.endsWith('/req/' + id) && !n.read), 'Admin nhận thông báo chờ duyệt');
    let st = await S.state(S.admin);
    const task = st.tasks.find(t => t.id === 'wp_req_' + id); assert.ok(task && !task.done, 'Admin có việc duyệt');
    r = await S.req(`/api/workplace/requests/${id}/decide`, { method: 'POST', cookie: S.admin, body: { action: 'approve' } }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.request.status, 'recorded');
    notes = (await S.req('/api/notifications?event=workplace', { cookie: S.admin })).data.items;
    assert.ok(notes.filter(n => n.url.endsWith('/req/' + id)).every(n => n.read), 'thông báo chờ duyệt đã đọc sau khi duyệt');
    st = await S.state(S.admin);
    assert.equal(st.tasks.find(t => t.id === 'wp_req_' + id).done, true, 'việc duyệt đã đóng');
    // trình duyệt còn giữ bản cũ (chưa xong) gửi lên → máy chủ giữ trạng thái đã xong
    r = await S.ops(S.admin, S.items('tasks', [{ ...task, done: false, note: 'sửa từ bản cũ' }])); assert.equal(r.status, 200, r.text);
    st = await S.state(S.admin);
    assert.equal(st.tasks.find(t => t.id === 'wp_req_' + id).done, true, 'không mở lại việc duyệt đơn đã xử lý');
    assert.ok((await S.req('/api/notifications?event=workplace', { cookie: bod })).data.items.some(n => /được duyệt/.test(n.title) && !n.read), 'người gửi vẫn nhận kết quả');
  } finally { S.child.kill(); }
});
