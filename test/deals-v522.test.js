// V5.22 · Cơ hội: ngày chốt bắt buộc (giao diện) + máy chủ đánh dấu ngày chốt tự ghi (closedAtAuto) để người dùng xác nhận
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-deals522-'));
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
const D = (() => { const m = { exports: {} }; new Function('module', 'window', fs.readFileSync(path.join(root, 'public/assets/js/v522/deals-close.js'), 'utf8'))(m, undefined); return m.exports; })();

test('V5.22 ngày chốt: đọc ngày theo giờ Việt Nam, khoá tháng theo ngày tạo / ngày chốt', () => {
  assert.equal(D.closeDay({ closedAt: '2026-11-05T00:00:00.000Z' }), '2026-11-05', 'ngày người dùng chọn giữ nguyên');
  assert.equal(D.closeDay({ closedAt: '2026-11-30T20:00:00.000Z' }), '2026-12-01', 'dấu thời gian → ngày theo giờ VN');
  assert.equal(D.closeDay({ closedAt: '2026-10-02' }), '2026-10-02');
  assert.equal(D.closeDay({ closedAt: 'abc' }), '');
  assert.equal(D.closeIso('2026-11-05'), '2026-11-05T00:00:00.000Z');
  assert.equal(D.closeIso('05/11/2026'), '');
  const won = { status: 'Chốt', created: '2026-10-20', closedAt: '2026-11-05T00:00:00.000Z' };
  assert.equal(D.monthKeyBy(won, 'created'), '2026-10');
  assert.equal(D.monthKeyBy(won, 'closed'), '2026-11');
  assert.equal(D.monthKeyBy({ status: 'Báo giá', created: '2026-10-20', closedAt: '2026-11-05' }, 'closed'), '', 'chưa chốt → không có tháng chốt');
  assert.equal(D.needsCloseDate({ status: 'Chốt' }), true);
  assert.equal(D.needsCloseDate({ status: 'Hoàn thành', closedAt: '2026-11-05T09:00:00Z', closedAtAuto: true }), true, 'ngày tự ghi cần xác nhận');
  assert.equal(D.needsCloseDate(won), false);
  assert.equal(D.needsCloseDate({ status: 'Brief' }), false);
});

test('V5.22 máy chủ: cơ hội Chốt thiếu ngày chốt → ghi tạm + cờ closedAtAuto; có ngày chốt → giữ nguyên', { skip: ok ? false : 'thiếu express' }, async () => {
  const S = await boot();
  try {
    await S.mk('sales.a', 'Sales A', 'sales');
    const sa = await S.login('sales.a');
    const base = { name: 'Tour 360 B', customer: 'Khách B', sales: 'Sales A', price: 50000000, vat: '8', account: 'Sales A' };
    let r = await S.ops(sa, S.items('deals', [{ id: 701, ...base, status: 'Chờ chốt' }, { id: 702, ...base, status: 'Chờ chốt' }])); assert.equal(r.status, 200, r.text);
    r = await S.ops(sa, S.items('deals', [{ id: 701, ...base, status: 'Chốt' }, { id: 702, ...base, status: 'Chốt', closedAt: '2026-11-05T00:00:00.000Z' }])); assert.equal(r.status, 200, r.text);
    let ds = (await S.state(sa)).deals;
    const a = ds.find(d => d.id === 701), b = ds.find(d => d.id === 702);
    assert.ok(a.closedAt && a.closedAtAuto === true, 'thiếu ngày → hệ thống ghi tạm, đánh dấu cần xác nhận');
    assert.equal(b.closedAt, '2026-11-05T00:00:00.000Z'); assert.equal(b.closedAtAuto, undefined, 'ngày người dùng chọn giữ nguyên');
    // người dùng xác nhận ngày chốt (giao diện xoá cờ) → cờ không quay lại
    const { closedAtAuto, ...rest } = a;
    r = await S.ops(sa, S.items('deals', [{ ...rest, closedAt: '2026-11-02T00:00:00.000Z' }])); assert.equal(r.status, 200, r.text);
    ds = (await S.state(sa)).deals;
    const a2 = ds.find(d => d.id === 701);
    assert.equal(a2.closedAt, '2026-11-02T00:00:00.000Z'); assert.equal(a2.closedAtAuto, undefined);
  } finally { S.child.kill(); }
});
