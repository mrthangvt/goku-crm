// V5.13 · Chuyển dữ liệu từ ứng dụng chạy thử Goku PM sang Project Manager của CRM (gói .tar.gz xuất trên NAS).
// Gói thử dựng từ dữ liệu GIẢ: ghép tài khoản theo email, tạo tài khoản mới (mật khẩu tạm), giữ tên người ngoài,
// giữ nguyên mã bản ghi (nhập lại không nhân đôi), ảnh xem trước, lịch sử node / deadline, ảnh chụp 22:00, chỉ Admin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-pmx513i-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', PMX_SCHEDULER: '0' };
let tarOk = true; try { execFileSync('tar', ['--version'], { stdio: 'ignore' }); } catch { tarOk = false; }
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js')) && tarOk;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
async function req(url, { method = 'GET', cookie = '', body, raw } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : raw ? { 'Content-Type': 'application/octet-stream' } : {}) }, body: raw || (body ? JSON.stringify(body) : undefined) });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}
const U = { acc: '11111111-1111-4111-8111-111111111111', art: '22222222-2222-4222-8222-222222222222', cli: '33333333-3333-4333-8333-333333333333' };
const ID = n => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;
function bundle() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-pmx-bundle-')), T = (n, rows) => fs.writeFileSync(path.join(dir, 'tables', n + '.json'), JSON.stringify(rows));
  fs.mkdirSync(path.join(dir, 'tables')); fs.mkdirSync(path.join(dir, 'media', ID(900)), { recursive: true });
  fs.writeFileSync(path.join(dir, 'media', ID(900), 'preview.png'), PNG); fs.writeFileSync(path.join(dir, 'media', ID(900), 'thumb.png'), PNG);
  fs.writeFileSync(path.join(dir, 'manifest.json'), '{"format":1}');
  const P = ID(1), MS = [20, 30, 50, 70, 100].map((p, i) => ({ id: ID(10 + i), project_id: P, name: ['Cam', 'Draft 0', 'Draft 1', 'Draft 2', 'Final'][i], percent: p, sort: i, is_final: i === 4, color: null }));
  T('users', [{ id: U.acc, name: 'Account Giả', email: 'ACC.GIA@example.test', position: 'account', approved: true, department: 'Account' },
    { id: U.art, name: 'Nguyễn Văn Giả', email: 'artist.gia@example.test', position: 'artist', approved: true, department: '3D' },
    { id: U.cli, name: 'Khách Giả', email: 'khach@example.test', position: 'client', approved: true, department: null }]);
  T('projects', [{ id: P, name: 'Dự án nhập thử', client_name: 'Khách Giả', pm_id: U.acc, pm_ids: null, deadline: null, version: 5, created_at: '2026-10-01T02:00:00Z', updated_at: '2026-10-05T02:00:00Z' }]);
  T('project_milestones', MS);
  T('modules', [{ id: ID(20), project_id: P, name: 'Input thông tin toàn dự án', sort: 0, pm_id: null, is_project_input: true, deleted_at: null, created_at: '2026-10-01T02:00:00Z' },
    { id: ID(21), project_id: P, name: 'Ngoại thất', sort: 1, pm_id: U.acc, is_project_input: false, deleted_at: null, created_at: '2026-10-01T02:00:00Z' }]);
  T('deliverables', [{ id: ID(30), module_id: ID(21), name: 'View 01', sort: 0, assignee_id: U.art, deadline: '2026-10-20', deleted_at: null, created_at: '2026-10-01T02:00:00Z' },
    { id: ID(31), module_id: ID(21), name: 'View xoá', sort: 1, assignee_id: null, deadline: null, deleted_at: '2026-10-03T02:00:00Z', created_at: '2026-10-01T02:00:00Z' }]);
  T('deliverable_members', []); T('project_members', [{ project_id: P, user_id: U.cli, created_at: '2026-10-01T02:00:00Z' }]);
  T('nodes', [{ id: ID(40), kind: 'progress', deliverable_id: ID(30), module_id: null, milestone_id: ID(12), content: 'Draft 1 sảnh', image_id: ID(900), link_url: 'https://drive.google.com/x', client_person_name: null, input_group_id: null, uploader_id: U.art, created_at: '2026-10-04T03:00:00Z', updated_at: '2026-10-04T04:00:00Z', updated_by: U.art, deleted_at: null },
    { id: ID(41), kind: 'input', deliverable_id: null, module_id: ID(20), milestone_id: null, content: 'Brief khách', image_id: ID(900), link_url: null, client_person_name: 'Chị B', input_group_id: null, uploader_id: U.acc, created_at: '2026-10-02T03:00:00Z', updated_at: null, updated_by: null, deleted_at: null },
    { id: ID(42), kind: 'feedback', deliverable_id: ID(30), module_id: null, milestone_id: null, content: 'Khách góp ý', image_id: null, link_url: null, client_person_name: null, input_group_id: null, uploader_id: U.cli, created_at: '2026-10-05T03:00:00Z', updated_at: null, updated_by: null, deleted_at: null }]);
  T('node_history', [{ id: 1, node_id: ID(40), action: 'edit', snapshot: { id: ID(40), content: 'Draft 1', image_id: ID(900), uploader_id: U.art }, actor_id: U.art, created_at: '2026-10-04T04:00:00Z' }]);
  T('deadline_changes', [{ id: ID(50), project_id: P, module_id: ID(21), deliverable_id: ID(30), old_deadline: '2026-10-15', new_deadline: '2026-10-20', reason: 'Khách đổi brief', actor_id: U.acc, created_at: '2026-10-03T03:00:00Z' }]);
  T('deliverable_daily', [{ deliverable_id: ID(30), day: '2026-10-04', milestone_id: ID(12), percent: 50, status: 'in_progress' }]);
  T('media', [{ id: ID(900), mime: 'image/png', bytes: PNG.length, width: 1, height: 1, status: 'ready', created_at: '2026-10-02T03:00:00Z' }]);
  T('events', [{ id: 1, project_id: P, actor_id: U.acc, entity: 'project', entity_id: P, action: 'create', payload: { name: 'Dự án nhập thử' }, created_at: '2026-10-01T02:00:00Z' }]);
  const file = path.join(dir, '..', path.basename(dir) + '.tar.gz');
  execFileSync('tar', ['-C', dir, '-czf', file, 'manifest.json', 'tables', 'media']);
  fs.rmSync(dir, { recursive: true, force: true });
  return file;
}

test('V5.13 chuyển dữ liệu Goku PM: ghép email, tạo tài khoản, giữ tên, giữ mã, ảnh, lịch sử, nhập lại không nhân đôi', { skip: ok ? false : 'thiếu express / tar' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  const file = bundle();
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async (u, pw = 'Password!123456') => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: pw } }); assert.equal(r.status, 200, u + r.text + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    let r = await req('/api/users', { method: 'POST', cookie: admin, body: { username: 'acc.gia', name: 'Acc CRM', role: 'account_staff', email: 'acc.gia@example.test', password: 'Password!123456' } }); assert.equal(r.status, 200, r.text);
    const accId = String(r.data.user.id), acc = await login('acc.gia');
    const raw = fs.readFileSync(file);

    assert.equal((await req('/api/pmx/import/upload', { method: 'POST', cookie: acc, raw })).status, 403, 'chỉ Admin');
    assert.equal((await req('/api/pmx/import/upload', { method: 'POST', cookie: admin, raw: Buffer.from('không phải gzip') })).status, 400);

    r = await req('/api/pmx/import/upload', { method: 'POST', cookie: admin, raw }); assert.equal(r.status, 200, r.text);
    const pv = r.data;
    assert.deepEqual([pv.counts.projects, pv.counts.modules, pv.counts.deliverables, pv.counts.nodes, pv.counts.imagesReady], [1, 1, 1, 3, 1]);
    const by = Object.fromEntries(pv.users.map(u => [u.pmId, u]));
    assert.equal(by[U.acc].match.id, Number(accId)); assert.equal(by[U.acc].match.by, 'email'); assert.equal(by[U.acc].suggest.action, 'map');
    assert.equal(by[U.art].suggest.action, 'create'); assert.equal(by[U.art].suggest.role, 'production'); assert.equal(by[U.art].suggest.username, 'artist.gia');
    assert.equal(by[U.cli].suggest.action, 'keep');
    assert.ok(!pv.roles.includes('admin'));

    assert.equal((await req('/api/pmx/import/apply', { method: 'POST', cookie: admin, body: { token: 'sai', decisions: {} } })).status, 400);
    const decisions = Object.fromEntries(pv.users.map(u => [u.pmId, { action: u.suggest.action, userId: u.match ? u.match.id : '', role: u.suggest.role, username: u.suggest.username }]));
    r = await req('/api/pmx/import/apply', { method: 'POST', cookie: admin, body: { token: pv.token, decisions } }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.projects, 1); assert.equal(r.data.images, 1); assert.equal(r.data.created.length, 1); assert.equal(r.data.kept, 1);
    const cr = r.data.created[0]; assert.equal(cr.username, 'artist.gia'); assert.match(cr.password, /^Goku@/);
    const art = await login('artist.gia', cr.password);
    assert.equal((await req('/api/auth/me', { cookie: art })).data.user?.mustChange ?? true, true, 'phải đổi mật khẩu');

    // Account (PM dự án cũ) thấy dự án; artist (người phụ trách cũ → thành viên hạng mục) thấy dự án
    const P = ID(1);
    r = await req('/api/pmx/projects', { cookie: acc }); assert.deepEqual(r.data.projects.map(p => p.id), [P]);
    r = await req('/api/pmx/projects', { cookie: art }); assert.equal(r.data.projects.length, 1);
    r = await req('/api/pmx/projects/' + P + '/board', { cookie: acc }); assert.equal(r.status, 200, r.text);
    const b = r.data, mod = b.modules.find(m => m.id === ID(21)), d = mod.deliverables[0];
    assert.deepEqual(b.project.pmIds, [accId]); assert.equal(mod.deliverables.length, 1, 'hạng mục đã xoá vẫn ẩn');
    assert.equal(d.rollup.percent, 50); assert.equal(d.deadline, '2026-10-20'); assert.equal(d.staff[0].name, 'Nguyễn Văn Giả', 'V5.17: thành viên không có quyền PM → nhân sự triển khai'); assert.equal(d.members.length, 0);
    const n40 = d.nodes.find(n => n.id === ID(40)), n42 = d.nodes.find(n => n.id === ID(42));
    assert.equal(n40.uploader.name, 'Nguyễn Văn Giả'); assert.equal(n42.uploader.name, 'Khách Giả', 'người giữ tên vẫn hiện tên');
    assert.ok(n40.image); r = await fetch(baseUrl + n40.image.thumbUrl, { headers: { Cookie: acc } }); assert.equal(r.status, 200);
    assert.equal(b.modules.find(m => m.isProjectInput).nodes[0].clientPersonName, 'Chị B');
    r = await req('/api/pmx/nodes/' + ID(40) + '/history', { cookie: acc }); assert.equal(r.data.history[0].before.content, 'Draft 1');
    r = await req('/api/pmx/projects/' + P + '/deadline-history', { cookie: acc }); assert.equal(r.data.changes[0].reason, 'Khách đổi brief');
    r = await req('/api/pmx/projects/' + P + '/series', { cookie: acc }); assert.equal(r.data.series.find(s => s.day === '2026-10-04').percent, 50);
    // vị trí "artist" → mức "node" = mặc định của production: không ghi chỉnh riêng; account → manage = mặc định
    r = await req('/api/pmx/perms', { cookie: admin }); assert.equal(r.data.users.filter(u => u.override).length, 0);

    // nhập lại cùng gói: không nhân đôi, không tạo thêm tài khoản (đã ghép được theo email)
    r = await req('/api/pmx/import/upload', { method: 'POST', cookie: admin, raw }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.projects[0].exists, true); assert.equal(r.data.users.find(u => u.pmId === U.art).suggest.action, 'map');
    r = await req('/api/pmx/import/apply', { method: 'POST', cookie: admin, body: { token: r.data.token, decisions: {} } }); assert.equal(r.status, 200, r.text); assert.equal(r.data.created.length, 0);
    r = await req('/api/pmx/projects/' + P + '/board', { cookie: acc });
    assert.equal(r.data.modules.find(m => m.id === ID(21)).deliverables[0].nodes.length, 2);
    r = await req('/api/pmx/nodes/' + ID(40) + '/history', { cookie: acc }); assert.equal(r.data.history.length, 1);
    assert.equal((await req('/api/pmx/projects', { cookie: admin })).data.projects.length, 1);
  } finally { child.kill(); await sleep(150); fs.rmSync(dataDir, { recursive: true, force: true }); fs.rmSync(file, { force: true }); }
});
