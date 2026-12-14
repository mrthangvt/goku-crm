// V5.22 · Hợp đồng: Admin hồ sơ (làm hợp đồng) xoá / chờ xoá; HĐ huỷ / xoá → công nợ về 0 (huỷ phiếu chờ xác nhận, đóng việc nhắc thu); bộ lọc chuẩn hoá
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-contracts522-'));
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
const F = (() => { const m = { exports: {} }; new Function('module', fs.readFileSync(path.join(root, 'public/assets/js/v519/contracts-filter.js'), 'utf8'))(m); return m.exports; })();

test('V5.22 bộ lọc hợp đồng: trạng thái không phân biệt dấu, Chờ xoá, công nợ HĐ huỷ = 0', () => {
  const x = { paid: () => 0, statuses: ['Nháp', 'Đã ký', 'Đã huỷ'] };
  const rows = [{ id: 1, status: 'Đã hủy', total: 100 }, { id: 2, status: 'Đã huỷ', total: 100, pendingDelete: true }, { id: 3, status: 'Đã ký', total: 100 }, { id: 4, status: 'Đã huỷ'.normalize('NFD'), total: 100 }];
  const eq = v => F.filterRows(rows, [{ f: 'status', op: 'eq', v }], 'and', x).map(c => c.id);
  assert.deepEqual(eq('Đã huỷ'), [1, 4], '"hủy" / "huỷ" / NFD như nhau, không gồm Chờ xoá');
  assert.deepEqual(eq('Chờ xoá'), [2]);
  assert.equal(F.leftOf(rows[0], x), 0); assert.equal(F.leftOf(rows[1], x), 0); assert.equal(F.leftOf(rows[2], x), 100);
  assert.deepEqual(F.filterRows(rows, [{ f: 'left', op: 'gt', v: '0' }], 'and', x).map(c => c.id), [3], 'còn công nợ chỉ HĐ còn hiệu lực');
});

test('V5.22 máy chủ: Admin hồ sơ huỷ / xoá hợp đồng → phiếu chờ xác nhận bị huỷ, việc nhắc thu đóng', { skip: ok ? false : 'thiếu express' }, async () => {
  const S = await boot();
  try {
    await S.mk('hoso', 'Admin hồ sơ', 'project_admin'); await S.mk('sales.a', 'Sales A', 'sales');
    const pa = await S.login('hoso'), sa = await S.login('sales.a');
    const mkC = (id, extra = {}) => ({ id, code: 'HĐ-' + id, name: 'Dự án ' + id, customer: 'Khách ' + id, sales: 'Sales A', value: 100000000, vatRate: '8', vatAmount: 8000000, total: 108000000, status: 'Đã ký', signDate: '2026-11-01',
      schedule: [{ id: 1, label: 'Đợt 1', percent: 50, due: '2026-11-20' }, { id: 2, label: 'Đợt 2', percent: 50, due: '2026-12-20' }], ...extra });
    let r = await S.ops(pa, S.items('contracts', [mkC('hd_c1'), mkC('hd_c2')])); assert.equal(r.status, 200, r.text);
    const rc = (id, cid, amount) => ({ id, code: 'PT-' + id, contractId: cid, amount, status: 'Chờ xác nhận', date: '2026-11-10', method: 'Chuyển khoản' });
    r = await S.ops(pa, S.items('receipts', [rc('pt1', 'hd_c1', 54000000), rc('pt2', 'hd_c2', 54000000)])); assert.equal(r.status, 200, r.text);
    let st = await S.state(pa);
    assert.ok(st.tasks.some(t => t.autoKey === 'contract-stage-hd_c1-2' && !t.done), 'có việc nhắc thu đợt 2');
    // Sales không được xoá hợp đồng
    r = await S.ops(sa, S.items('contracts', [], ['hd_c2'])); assert.notEqual(r.status, 200, 'Sales không xoá được HĐ');
    // Chờ xoá (= huỷ + cờ) → công nợ về 0
    const c1 = st.contracts.find(c => c.id === 'hd_c1');
    r = await S.ops(pa, S.items('contracts', [{ ...c1, status: 'Đã huỷ', pendingDelete: true, statusBeforeDelete: 'Đã ký' }])); assert.equal(r.status, 200, r.text);
    st = await S.state(pa);
    const p1 = st.receipts.find(x => x.id === 'pt1');
    assert.equal(p1.status, 'Đã huỷ'); assert.equal(p1.autoCancelledByContract, true, 'phiếu chờ xác nhận của HĐ huỷ bị huỷ');
    assert.equal(st.receipts.find(x => x.id === 'pt2').status, 'Chờ xác nhận', 'HĐ khác không đổi');
    assert.ok(!st.tasks.some(t => String(t.autoKey || '').startsWith('contract-stage-hd_c1-') && !t.done), 'việc nhắc thu của HĐ huỷ đã đóng');
    // Admin hồ sơ xoá hẳn HĐ 2 (kèm phiếu chờ xác nhận)
    r = await S.ops(pa, [{ key: 'receipts', type: 'items', upserts: [], deletes: ['pt2'] }, { key: 'contracts', type: 'items', upserts: [], deletes: ['hd_c2'] }]); assert.equal(r.status, 200, r.text);
    st = await S.state(pa);
    assert.ok(!st.contracts.some(c => c.id === 'hd_c2'));
    assert.ok(!st.tasks.some(t => String(t.autoKey || '').startsWith('contract-stage-hd_c2-') && !t.done), 'xoá HĐ → đóng việc nhắc thu');
  } finally { S.child.kill(); }
});
