// V5.0 · Chuyển dữ liệu & cấu hình từ bản cài cũ sang thư mục bản mới (npm run migrate):
// khoá OpenAI, Zalo OA (App Secret + token đã kết nối), VAPID, tài khoản, tệp đính kèm đều được giữ – không phải nhập lại.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-mig50-'));
const ENV0 = { ...process.env }; delete ENV0.DATA_DIR; delete ENV0.PORT; delete ENV0.PUBLIC_URL;
// "cài" 1 bản CRM vào thư mục: chép mã nguồn (không có data/, .env), dùng chung node_modules
function install(dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of ['server', 'public', 'scripts', 'package.json', 'ecosystem.config.cjs', '.env.example']) fs.cpSync(path.join(root, f), path.join(dir, f), { recursive: true });
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'));
}
async function run(dir, port, fn) {
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: dir, env: { ...ENV0, HOST: '127.0.0.1', PORT: String(port), OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', SKIP_LEGACY_SCAN: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  const req = async (u, { method = 'GET', cookie = '', body, raw } = {}) => { const r = await fetch(base + u, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: raw || (body ? JSON.stringify(body) : undefined) }); const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; } return { status: r.status, data: d, headers: r.headers }; };
  try {
    for (let i = 0; i < 100; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    return await fn(req, () => err);
  } finally { child.kill(); await sleep(300); }
}
const login = async (req, u) => (await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } })).headers.get('set-cookie').split(';')[0];
const OPENAI = 'sk-proj-' + 'A1b2C3d4E5f6G7h8I9j0'.repeat(2);

test('V5.0 npm run migrate: giữ nguyên cấu hình AI, Zalo OA, dữ liệu khi cài bản mới ra thư mục khác', { skip: ok ? false : 'thiếu express' }, async () => {
  const OLD = path.join(tmp, 'goku-crm'), NEW = path.join(tmp, 'goku-crm-v5');
  install(OLD);
  fs.writeFileSync(path.join(OLD, '.env'), 'PORT=3911\nPUBLIC_URL=https://crm.goku.agency\nOPENAI_MODEL=gpt-6.1-sol\n');
  // ---- bản cũ đang chạy: Admin đã cấu hình OpenAI + Zalo OA, có dữ liệu & tệp
  const port1 = 36000 + Math.floor(Math.random() * 9000);
  let fileId, vapid;
  await run(OLD, port1, async req => {
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Trường Thắng', 'Password!123456'], { cwd: OLD, env: ENV0, stdio: 'pipe' });
    const a = await login(req, 'admin');
    assert.equal((await req('/api/admin/settings/openai', { method: 'PUT', cookie: a, body: { values: { apiKey: OPENAI, model: 'gpt-6-luna' } } })).status, 200);
    assert.equal((await req('/api/admin/settings/ai', { method: 'PUT', cookie: a, body: { values: { provider: 'openai' } } })).status, 200);
    assert.equal((await req('/api/admin/settings/zalo', { method: 'PUT', cookie: a, body: { values: { appId: '1234567890123', appSecret: 'zaloSecretABCDEFGH123', oaSecret: 'oaSecretXYZ987654' } } })).status, 200);
    vapid = (await req('/api/push/config', { cookie: a })).data.publicKey;
    await req('/api/state/ops', { method: 'POST', cookie: a, body: { ops: [{ key: 'leads', type: 'items', upserts: [{ id: 1, name: 'Lead từ bản cũ', source: 'Zalo' }] }] } });
    fileId = (await req('/api/files?ref=mktPlans&name=bao-gia.pdf', { method: 'POST', cookie: a, raw: Buffer.from('%PDF-1.4 test') })).data.file.id;
  });
  // token Zalo đã kết nối (như OA đang chạy thật)
  { const d = new DatabaseSync(path.join(OLD, 'data', 'goku-crm.sqlite')); d.prepare("INSERT INTO integration_tokens(name,data,updated_at) VALUES('zalo',?,datetime('now'))").run(JSON.stringify({ access_token: 'acc', refresh_token: 'ref123', oa_id: '999888777', access_exp: Date.now() + 3600e3 })); d.close(); }

  // ---- giải nén bản mới ra thư mục khác (không có .env, không có data/) rồi chạy migrate
  install(NEW);
  const out = execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/migrate-from.js', OLD, '--yes'], { cwd: NEW, encoding: 'utf8', env: ENV0 });
  assert.match(out, /OpenAI: khoá ••••/);
  assert.match(out, /Zalo OA: App ID 1234567890123 · Secret •••• *\w*.*đã kết nối OA/);
  assert.match(out, /khoá bí mật giải mã được/);
  assert.ok(!/KHÔNG giải mã được/.test(out), out);
  const env = fs.readFileSync(path.join(NEW, '.env'), 'utf8');
  assert.match(env, /^PUBLIC_URL=https:\/\/crm\.goku\.agency$/m, 'giữ PUBLIC_URL cũ (webhook Zalo không đổi)');
  assert.match(env, /^PORT=3911$/m, 'giữ cổng cũ');
  assert.ok(fs.existsSync(path.join(NEW, 'data', 'uploads', fileId)), 'chép tệp đính kèm');
  assert.equal(fs.readFileSync(path.join(NEW, 'data', 'secret.key'), 'utf8'), fs.readFileSync(path.join(OLD, 'data', 'secret.key'), 'utf8'));

  // ---- bản mới chạy: đăng nhập bằng tài khoản cũ, cấu hình còn nguyên
  const port2 = port1 + 1;
  await run(NEW, port2, async (req, err) => {
    const a = await login(req, 'admin');
    const s = (await req('/api/admin/settings', { cookie: a })).data;
    assert.equal(s.settings.openai.fields.apiKey.set, true); assert.equal(s.settings.openai.fields.apiKey.hint, '••••' + OPENAI.slice(-4));
    assert.equal(s.settings.openai.fields.model.value, 'gpt-6-luna');
    assert.equal(s.settings.zalo.fields.appSecret.set, true);
    assert.equal(s.zalo.connected, true, 'Zalo OA vẫn kết nối – không phải bấm Kết nối lại');
    assert.equal(s.zalo.webhookUrl, 'https://crm.goku.agency/api/zalo/webhook');
    assert.equal(s.ai.provider, 'openai');
    const h = (await req('/api/admin/config-health', { cookie: a })).data;
    assert.equal(h.secrets.unreadable, 0); assert.ok(h.secrets.total >= 3);
    assert.equal((await req('/api/push/config', { cookie: a })).data.publicKey, vapid, 'khoá VAPID giữ nguyên → điện thoại đã bật Goku Bell không phải bật lại');
    const st = (await req('/api/state', { cookie: a })).data.data;
    assert.ok(st.leads.some(l => l.name === 'Lead từ bản cũ'));
    assert.equal((await req('/api/files/' + fileId, { cookie: a })).status, 200);
    assert.ok(!/không giải mã được/.test(err()), err());
  });

  // ---- chỉ chép CSDL mà quên secret.key → máy chủ cảnh báo rõ, Admin thấy số khoá không đọc được
  const BAD = path.join(tmp, 'goku-crm-bad'); install(BAD); fs.mkdirSync(path.join(BAD, 'data'));
  fs.copyFileSync(path.join(OLD, 'data', 'goku-crm.sqlite'), path.join(BAD, 'data', 'goku-crm.sqlite'));
  await run(BAD, port2 + 1, async (req, err) => {
    const a = await login(req, 'admin');
    const h = (await req('/api/admin/config-health', { cookie: a })).data;
    assert.ok(h.secrets.unreadable >= 3, JSON.stringify(h.secrets));
    assert.match(err(), /THIẾU .*secret\.key/);
  });
  // sau đó chép đúng secret.key vào → khoá VAPID cũ vẫn còn (không bị máy chủ sinh khoá mới ghi đè)
  fs.copyFileSync(path.join(OLD, 'data', 'secret.key'), path.join(BAD, 'data', 'secret.key'));
  await run(BAD, port2 + 2, async req => { const a = await login(req, 'admin'); assert.equal((await req('/api/push/config', { cookie: a })).data.publicKey, vapid); assert.equal((await req('/api/admin/config-health', { cookie: a })).data.secrets.unreadable, 0); });
  fs.rmSync(path.join(BAD, 'data', 'secret.key'));
  const chk = (() => { try { return execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/migrate-from.js', '--check'], { cwd: BAD, encoding: 'utf8', env: ENV0 }); } catch (e) { return e.stdout; } })();
  assert.match(chk, /KHÔNG giải mã được/);
});
