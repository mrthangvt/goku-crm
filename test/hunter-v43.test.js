// V4.3 · AI Tìm khách hàng & Bảng tin dự án (Claude / OpenAI giả lập)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v43-'));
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

test('V4.3 AI Tìm khách hàng & Bảng tin dự án', { skip: ok ? false : 'thiếu express' }, async () => {
  const m = spawn(process.execPath, ['test/fixtures/ai-mock.mjs', String(mport)], { cwd: root, stdio: 'ignore' });
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200); return r.data.user.id; };
    await mk('mkt.lead', 'MKT Lead', 'mkt_lead'); await mk('mkt.a', 'MKT A', 'mkt_staff'); await mk('mkt.b', 'MKT B', 'mkt_staff'); const idS = await mk('sales.a', 'Sales A', 'sales'); await mk('ketoan', 'Kế toán', 'accountant');
    const lead = await login('mkt.lead'), a = await login('mkt.a'), b = await login('mkt.b'), sa = await login('sales.a'), kt = await login('ketoan');
    const run = async (c, body) => { const r = await req('/api/hunter/run', { method: 'POST', cookie: c, body }); assert.equal(r.status, 200, r.text); for (let i = 0; i < 400; i++) { const x = await req('/api/hunter/runs/' + r.data.runId, { cookie: c }); if (x.data.run.status !== 'running') return x.data.run; await sleep(100); } throw new Error('timeout'); };

    // ---- Quyền
    assert.equal((await req('/api/hunter/meta', { cookie: sa })).data.rights.board, true);
    assert.equal((await req('/api/hunter/signals', { cookie: sa })).status, 403, 'Sales chỉ xem bảng tin');
    assert.equal((await req('/api/hunter/run', { method: 'POST', cookie: sa, body: { kind: 'projects' } })).status, 403);
    assert.equal((await req('/api/hunter/board', { cookie: kt })).status, 403, 'Kế toán không có quyền');
    assert.equal((await req('/api/hunter/config', { method: 'PUT', cookie: a, body: {} })).status, 403);
    assert.equal((await req('/api/hunter/run', { method: 'POST', cookie: a, body: { kind: 'daily' } })).status, 403, 'quét tổng chỉ Admin');
    let r = await req('/api/hunter/config', { method: 'PUT', cookie: admin, body: { rss: [{ name: 'Mock', url: mock + '/rss.xml', on: true }] } });
    assert.equal(r.status, 200); assert.equal(r.data.conf.rss.length, 1);
    r = await req('/api/hunter/test-source', { method: 'POST', cookie: admin, body: { url: mock + '/rss.xml' } }); assert.equal(r.data.items, 3);

    // ---- RSS + trích xuất dự án bằng Claude
    let x = await run(a, { kind: 'rss' });
    assert.equal(x.status, 'done', x.error); assert.equal(x.found, 1, 'chỉ bài có từ khoá dự án, loại tin giá vàng'); assert.equal(x.added, 1);
    // ---- Claude web search: dự án mới
    x = await run(a, { kind: 'projects', provider: 'claude', region: 'Đồng Nai' });
    assert.equal(x.status, 'done', x.error); assert.equal(x.found, 3); assert.equal(x.added, 2, 'bỏ dự án không có nguồn');
    assert.ok(x.cost > 0);
    let projects = (await req('/api/hunter/projects', { cookie: sa })).data.items;
    const tower = projects.find(p => /Tower/.test(p.name));
    assert.ok(tower && tower.sources[0].url.includes('cafef'), 'gắn trích dẫn của công cụ tìm kiếm');
    assert.equal(projects.length, 3);
    // trùng tên → gộp, không thêm
    x = await run(a, { kind: 'projects', provider: 'openai' }); assert.equal(x.added, 0);
    // ---- chủ đầu tư
    x = await run(a, { kind: 'developers', provider: 'claude' }); assert.equal(x.status, 'done');
    const devs = (await req('/api/hunter/developers', { cookie: sa })).data.items;
    const d = devs.find(v => /Mẫu Thử$/.test(v.name)); assert.ok(d); assert.equal(d.phone, '02839998888'); assert.ok(d.projects >= 1); assert.equal(d.fanpage, 'https://facebook.com/mauthu');
    // ---- nhu cầu khách (OpenAI)
    x = await run(a, { kind: 'demand', provider: 'openai', service: 'Flycam' }); assert.equal(x.status, 'done', x.error); assert.equal(x.added, 2, 'bỏ bài không có link');
    let sig = (await req('/api/hunter/signals', { cookie: a })).data.items;
    const s1 = sig.find(s => /flycam/i.test(s.title)), s2 = sig.find(s => /photographer/.test(s.title));
    assert.equal(s1.poster_url, 'https://www.facebook.com/nguyenvanmau.demo'); assert.equal(s1.phone, '0909123456'); assert.equal(s2.phone, '', 'không ghi số giả'); assert.ok(s1.score >= 80);
    // ---- nhận việc & phân tách nhân viên
    assert.equal((await req('/api/hunter/signals/' + s1.id, { method: 'PATCH', cookie: a, body: { claim: true } })).status, 200);
    assert.ok(!(await req('/api/hunter/signals', { cookie: b })).data.items.some(s => s.id === s1.id), 'B không thấy nhu cầu A đã nhận');
    assert.ok((await req('/api/hunter/signals', { cookie: b })).data.items.some(s => s.id === s2.id), 'B thấy kho chung');
    assert.equal((await req('/api/hunter/signals/' + s1.id, { method: 'PATCH', cookie: b, body: { note: 'chen' } })).status, 400);
    assert.equal((await req('/api/hunter/signals/' + s1.id, { method: 'PATCH', cookie: a, body: { status: 'approved' } })).status, 403, 'nhân viên không tự duyệt');
    assert.equal((await req('/api/hunter/signals/' + s1.id, { method: 'PATCH', cookie: a, body: { status: 'review', contact_channel: 'Nhắn Facebook cá nhân' } })).status, 200);
    assert.equal((await req('/api/hunter/signals/' + s1.id + '/lead', { method: 'POST', cookie: a })).status, 403);
    assert.equal((await req('/api/hunter/signals/' + s1.id, { method: 'PATCH', cookie: lead, body: { status: 'approved' } })).status, 200);
    r = await req('/api/hunter/signals/' + s1.id + '/lead', { method: 'POST', cookie: lead }); assert.equal(r.status, 200, r.text);
    const leadId = r.data.leadId;
    assert.equal((await req('/api/hunter/signals/' + s1.id + '/lead', { method: 'POST', cookie: lead })).data.existed, true, 'không tạo trùng Lead');
    const l = (await req('/api/state', { cookie: a })).data.data.leads.find(x => x.id === leadId);
    assert.ok(l, 'Lead thuộc MKT A (người nhận nhu cầu)'); assert.equal(l.mktOwner, 'MKT A'); assert.equal(l.profileUrl, 'https://www.facebook.com/nguyenvanmau.demo'); assert.equal(l.source, 'AI Lead Hunter'); assert.equal(l.phone, '0909123456');
    // ---- dự án → Lead chủ đầu tư
    r = await req('/api/hunter/projects/' + tower.id + '/lead', { method: 'POST', cookie: b }); assert.equal(r.status, 200);
    assert.ok((await req('/api/state', { cookie: b })).data.data.leads.some(x => x.id === r.data.leadId && /Mẫu Thử Group – Căn hộ/.test(x.name)));
    assert.equal((await req('/api/hunter/projects/' + tower.id, { method: 'PATCH', cookie: sa, body: { status: 'ignored' } })).status, 403);
    // ---- bảng tin hằng ngày
    r = await req('/api/hunter/digest', { method: 'POST', cookie: lead, body: {} }); assert.equal(r.status, 200); assert.ok(r.data.stats.newProjects >= 3);
    const bd = (await req('/api/hunter/board', { cookie: sa })).data;
    assert.ok(bd.projects.length >= 3); assert.equal(bd.news.length, 1); assert.ok(bd.digest.summary); assert.ok(bd.calendar[0].n >= 3);
    x = await run(admin, { kind: 'daily' }); assert.equal(x.status, 'done', x.error);
    r = await req('/api/hunter/export/projects', { cookie: sa }); assert.equal(r.status, 200); assert.match(r.text, /Sông Xanh/); assert.match(r.headers.get('content-type'), /csv/);
    assert.equal((await req('/api/hunter/export/signals', { cookie: sa })).status, 403);
    // ---- thủ công + xoá dữ liệu cá nhân
    r = await req('/api/hunter/signals', { method: 'POST', cookie: b, body: { title: 'Khách hỏi tour 360 qua Zalo', posterName: 'Anh K', phone: '0912345678' } }); assert.equal(r.status, 200);
    assert.equal((await req('/api/hunter/signals/' + r.data.id, { method: 'DELETE', cookie: b })).status, 403);
    assert.equal((await req('/api/hunter/signals/' + r.data.id, { method: 'DELETE', cookie: lead })).status, 200);
    // ---- quyền riêng theo nhân viên
    await req('/api/hunter/config', { method: 'PUT', cookie: admin, body: { access: { [idS]: { board: true, view: true } } } });
    assert.equal((await req('/api/hunter/signals', { cookie: sa })).status, 200);
    assert.ok((await req('/api/hunter/runs', { cookie: lead })).data.items.length >= 5);
  } finally { child.kill(); m.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
