// V5.13 · Project Manager là modul của CRM (/api/pmx/*): quyền theo vai trò CRM + chỉnh riêng, chỉ thấy dự án mình tham gia,
// cấu trúc Dự án → Module → Hạng mục, node Milestone / Feedback / Input, khoá Final, deadline có lý do, khoá milestone đã dùng,
// ảnh xem trước, lịch sử node, ảnh chụp 22:00 + biểu đồ, xem tại ngày. Dữ liệu thử là dữ liệu giả.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-pmx513-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', PMX_SCHEDULER: '0' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const vnDay = (o = 0) => new Date(Date.now() + 7 * 3600e3 + o * 86400e3).toISOString().slice(0, 10);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

test('V5.13 Project Manager trong CRM: quyền, phạm vi dự án, node, Final, deadline, milestone, ảnh, lịch sử, biểu đồ, xem tại ngày', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, r.text); return String(r.data.user.id); };
    const id = { acc: await mk('acc.pm', 'Acc PM', 'account_staff'), art: await mk('art.mot', 'Artist Một', 'production'), art2: await mk('art.hai', 'Artist Hai', 'production'), sale: await mk('sale.ba', 'Sale Ba', 'sales') };
    const C = { acc: await login('acc.pm'), art: await login('art.mot'), art2: await login('art.hai'), sale: await login('sale.ba') };
    const B = async (pid, c = admin, q = '') => { const r = await req('/api/pmx/projects/' + pid + '/board' + q, { cookie: c }); assert.equal(r.status, 200, r.text); return r.data; };

    // ---- quyền mặc định theo vai trò CRM
    let r = await req('/api/pmx/me', { cookie: admin }); assert.equal(r.data.level, 'admin'); assert.equal(r.data.isAdmin, true);
    r = await req('/api/pmx/me', { cookie: C.acc }); assert.equal(r.data.level, 'manage'); assert.equal(r.data.seesAll, false);
    r = await req('/api/pmx/me', { cookie: C.art }); assert.equal(r.data.level, 'node'); assert.equal(r.data.canManage, false);
    r = await req('/api/pmx/me', { cookie: C.sale }); assert.equal(r.data.level, 'read');
    assert.equal((await req('/api/pmx/me')).status, 401);
    assert.equal((await req('/api/pmx/projects', { method: 'POST', cookie: C.art, body: { name: 'X' } })).status, 403, 'artist không tạo dự án');

    // ---- dự án do Account tạo: có milestone mặc định + module Input; người ngoài không thấy
    r = await req('/api/pmx/projects', { method: 'POST', cookie: C.acc, body: { name: 'Dự án thử Alpha', clientName: 'Khách Giả' } }); assert.equal(r.status, 200, r.text);
    const pid = r.data.id;
    let b = await B(pid, C.acc);
    assert.deepEqual(b.milestones.map(m => m.percent), [20, 30, 50, 70, 100]); assert.equal(b.milestones.at(-1).isFinal, true);
    assert.equal(b.modules.length, 1); assert.equal(b.modules[0].isProjectInput, true); assert.deepEqual(b.project.pmIds, [id.acc]);
    assert.equal((await req('/api/pmx/projects/' + pid + '/board', { cookie: C.art })).status, 404, 'chưa tham gia → không thấy');
    assert.equal((await req('/api/pmx/projects', { cookie: C.art })).data.projects.length, 0);
    assert.equal((await req('/api/pmx/projects', { cookie: admin })).data.projects.length, 1, 'Admin thấy mọi dự án');

    // ---- module + hạng mục, thành viên → artist thấy dự án
    r = await req('/api/pmx/modules', { method: 'POST', cookie: C.acc, body: { projectId: pid, name: 'Ngoại thất' } }); assert.equal(r.status, 200, r.text); const mid = r.data.id;
    r = await req('/api/pmx/deliverables', { method: 'POST', cookie: C.acc, body: { moduleId: mid, name: 'View 01', deadline: vnDay(10) } }); const d1 = r.data.id;
    r = await req('/api/pmx/deliverables', { method: 'POST', cookie: C.acc, body: { moduleId: mid, name: 'View 02' } }); const d2 = r.data.id;
    assert.equal((await req('/api/pmx/deliverables', { method: 'POST', cookie: C.acc, body: { moduleId: b.modules[0].id, name: 'Sai' } })).status, 409, 'module Input không chứa hạng mục');
    assert.equal((await req('/api/pmx/deliverables', { method: 'POST', cookie: C.art, body: { moduleId: mid, name: 'Sai' } })).status, 403, 'artist không có quyền PM');
    r = await req('/api/pmx/deliverables/' + d1 + '/members', { method: 'PUT', cookie: C.acc, body: { userIds: [id.art] } }); assert.equal(r.status, 200, r.text);
    assert.equal((await req('/api/pmx/projects', { cookie: C.art })).data.projects.length, 1, 'thành viên hạng mục thấy dự án');
    assert.equal((await req('/api/pmx/deliverables', { method: 'POST', cookie: C.art, body: { moduleId: mid, name: 'Sai' } })).status, 403, 'artist không tạo hạng mục');

    // ---- node: artist thêm Milestone (ghi bù 3 ngày trước), nội dung ≤ 50, link http(s), Input cần ảnh + người bên khách
    b = await B(pid, C.art); const M = Object.fromEntries(b.milestones.map(m => [m.name, m.id]));
    const node = (c, del, body) => req('/api/pmx/deliverables/' + del + '/nodes', { method: 'POST', cookie: c, body });
    assert.equal((await node(C.art, d1, { kind: 'progress', milestoneId: M['Draft 0'], content: 'x'.repeat(51) })).status, 400);
    assert.equal((await node(C.art, d1, { kind: 'progress', milestoneId: M['Draft 0'], content: 'ok', linkUrl: 'javascript:alert(1)' })).status, 400);
    assert.equal((await node(C.art, d1, { kind: 'progress', milestoneId: M['Draft 0'], content: 'ok', date: vnDay(1) })).status, 400, 'không ghi ngày tương lai');
    r = await node(C.art, d1, { kind: 'progress', milestoneId: M['Cam Angle & mood tone'], content: 'Góc máy sảnh', date: vnDay(-3), image: { preview: PNG, thumb: PNG, width: 1, height: 1, name: 'a.png' } }); assert.equal(r.status, 200, r.text);
    const n1 = r.data.id;
    r = await node(C.art, d1, { kind: 'progress', milestoneId: M['Draft 1'], content: 'Draft 1 sảnh', linkUrl: 'https://drive.google.com/file/d/x', date: vnDay(-1) }); assert.equal(r.status, 200, r.text);
    assert.equal((await node(C.art, d1, { kind: 'feedback', content: 'Khách góp ý' })).status, 403, 'feedback chỉ PM');
    assert.equal((await node(C.acc, d1, { kind: 'input', content: 'Brief', clientPersonName: 'Anh A' })).status, 400, 'Input thiếu ảnh bằng chứng');
    r = await node(C.acc, d1, { kind: 'input', content: 'Brief đổi', clientPersonName: 'Anh A', image: { preview: PNG }, alsoDeliverableIds: [d2] }); assert.equal(r.status, 200, r.text);
    assert.equal((await node(C.art2, d1, { kind: 'progress', milestoneId: M['Draft 2'], content: 'x' })).status, 404, 'artist ngoài dự án');
    b = await B(pid, C.art);
    let D1 = b.modules.find(m => m.id === mid).deliverables.find(d => d.id === d1), D2 = b.modules.find(m => m.id === mid).deliverables.find(d => d.id === d2);
    assert.equal(D1.rollup.percent, 50); assert.equal(D1.rollup.status, 'in_progress'); assert.equal(D1.nodes.length, 3); assert.equal(D2.nodes.length, 1, 'Input áp dụng cho cả hạng mục 2');
    assert.equal(b.modules.find(m => m.id === mid).rollup.percent, 25); assert.equal(b.project.rollup.percent, 25);
    const img = D1.nodes.find(n => n.id === n1).image; assert.ok(img && img.thumbUrl);
    r = await fetch(baseUrl + img.thumbUrl, { headers: { Cookie: C.art } }); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png');
    assert.equal((await fetch(baseUrl + img.thumbUrl, { headers: { Cookie: C.art2 } })).status, 404, 'ảnh của dự án không tham gia');

    // ---- sửa / xoá node: chỉ người tạo hoặc PM; lịch sử giữ bản trước
    assert.equal((await req('/api/pmx/nodes/' + n1, { method: 'PATCH', cookie: C.sale, body: { content: 'x' } })).status, 404);
    r = await req('/api/pmx/nodes/' + n1, { method: 'PATCH', cookie: C.art, body: { content: 'Góc máy sảnh v2' } }); assert.equal(r.status, 200, r.text);
    r = await req('/api/pmx/nodes/' + n1 + '/history', { cookie: C.acc }); assert.equal(r.data.history.length, 1); assert.equal(r.data.history[0].before.content, 'Góc máy sảnh');

    // ---- Final khoá hạng mục
    r = await node(C.art, d1, { kind: 'progress', milestoneId: M.Final, content: 'Final' }); assert.equal(r.status, 200, r.text);
    r = await node(C.art, d1, { kind: 'progress', milestoneId: M['Draft 2'], content: 'sau Final' }); assert.equal(r.status, 409); assert.equal(r.data.code || 'deliverable_complete', 'deliverable_complete');
    b = await B(pid); D1 = b.modules.find(m => m.id === mid).deliverables.find(d => d.id === d1);
    assert.equal(D1.rollup.status, 'complete'); assert.equal(b.project.rollup.percent, 50);

    // ---- deadline: đổi cần lý do, cuộn lên module / dự án, có lịch sử
    assert.equal((await req('/api/pmx/deliverables/' + d1, { method: 'PATCH', cookie: C.acc, body: { deadline: vnDay(12) } })).status, 400, 'thiếu lý do');
    r = await req('/api/pmx/deliverables/' + d1, { method: 'PATCH', cookie: C.acc, body: { deadline: vnDay(12), deadlineReason: 'Khách đổi brief' } }); assert.equal(r.status, 200, r.text);
    r = await req('/api/pmx/deliverables/' + d2, { method: 'PATCH', cookie: C.acc, body: { deadline: vnDay(20) } }); assert.equal(r.status, 200, 'lần đầu đặt deadline không cần lý do');
    b = await B(pid); assert.equal(b.project.deadline, vnDay(20));
    r = await req('/api/pmx/projects/' + pid + '/deadline-history', { cookie: C.acc }); assert.ok(r.data.changes.some(c => c.reason === 'Khách đổi brief' && c.newDeadline === vnDay(12)));

    // ---- milestone mẫu: không xoá / đổi thứ tự milestone đã dùng
    const tpl = b.milestones.map(m => ({ id: m.id, name: m.name, percent: m.percent, color: m.color }));
    r = await req('/api/pmx/projects/' + pid + '/milestones', { method: 'PUT', cookie: C.acc, body: { milestones: tpl.filter(m => m.name !== 'Draft 1') } }); assert.equal(r.status, 409);
    r = await req('/api/pmx/projects/' + pid + '/milestones', { method: 'PUT', cookie: C.acc, body: { milestones: [tpl[2], tpl[0], tpl[1], tpl[3], tpl[4]].map((m, i) => ({ ...m, percent: [10, 20, 30, 70, 100][i] })) } }); assert.equal(r.status, 409);
    r = await req('/api/pmx/projects/' + pid + '/milestones', { method: 'PUT', cookie: C.acc, body: { milestones: tpl.filter(m => m.name !== 'Draft 2').map(m => m.name === 'Draft 0' ? { ...m, name: 'Draft 0 (sửa)' } : m) } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.milestones.length, 4);
    assert.equal((await req('/api/pmx/projects/' + pid + '/milestones', { method: 'PUT', cookie: C.art, body: { milestones: tpl } })).status, 403);

    // ---- module: input node, nhân bản, chuyển chỗ, xoá mềm
    r = await req('/api/pmx/modules/' + mid + '/nodes', { method: 'POST', cookie: C.acc, body: { kind: 'progress', milestoneId: M.Final, content: 'x' } }); assert.equal(r.status, 400);
    r = await req('/api/pmx/modules/' + mid + '/nodes', { method: 'POST', cookie: C.acc, body: { kind: 'feedback', content: 'Khách duyệt màu' } }); assert.equal(r.status, 200, r.text);
    r = await req('/api/pmx/modules/' + mid + '/copy', { method: 'POST', cookie: C.acc }); assert.equal(r.status, 200, r.text); const mid2 = r.data.id;
    b = await B(pid); const cp = b.modules.find(m => m.id === mid2); assert.equal(cp.deliverables.length, 2); assert.equal(cp.deliverables.every(d => d.nodes.length === 0), true);
    r = await req('/api/pmx/modules/' + mid2, { method: 'PATCH', cookie: C.acc, body: { move: 'up' } }); assert.equal(r.status, 200, r.text);
    b = await B(pid); assert.equal(b.modules.filter(m => !m.isProjectInput)[0].id, mid2);
    r = await req('/api/pmx/modules/' + mid2, { method: 'DELETE', cookie: C.acc }); assert.equal(r.status, 200);
    b = await B(pid); assert.equal(b.modules.some(m => m.id === mid2), false);

    // ---- xem tại ngày: hôm kia chỉ có Cam Angle (20%)
    b = await B(pid, C.acc, '?asOf=' + vnDay(-2));
    D1 = b.modules.find(m => m.id === mid).deliverables.find(d => d.id === d1);
    assert.equal(D1.rollup.percent, 20); assert.equal(b.asOf, vnDay(-2));
    assert.equal(b.modules.some(m => m.id === mid2), false, 'module tạo hôm nay chưa tồn tại');

    // ---- ảnh chụp 22:00 + biểu đồ
    r = await req('/api/pmx/projects/' + pid + '/series', { cookie: C.acc }); assert.equal(r.status, 200, r.text);
    assert.ok(r.data.series.length >= 2, JSON.stringify(r.data)); assert.equal(r.data.series[0].day, vnDay(-3)); assert.equal(r.data.series[0].percent, 20, 'hôm đó mới có hạng mục 1 (20%)');
    assert.ok(r.data.planned && r.data.planned[1].percent === 100);

    // ---- nhân sự dự án + phiên bản (poll) + nhật ký
    const v0 = (await req('/api/pmx/projects/' + pid + '/version', { cookie: C.acc })).data.version;
    r = await req('/api/pmx/projects/' + pid + '/members', { method: 'PUT', cookie: C.acc, body: { userIds: [id.sale] } }); assert.equal(r.status, 200, r.text);
    assert.ok((await req('/api/pmx/projects/' + pid + '/version', { cookie: C.acc })).data.version > v0);
    assert.equal((await req('/api/pmx/projects', { cookie: C.sale })).data.projects.length, 1, 'thành viên dự án (Chỉ xem) thấy dự án');
    assert.equal((await node(C.sale, d2, { kind: 'progress', milestoneId: M['Draft 0'], content: 'x' })).status, 403, 'Chỉ xem không thêm node');
    r = await req('/api/pmx/projects/' + pid + '/activity', { cookie: C.acc }); assert.ok(r.data.events.length >= 10);

    // ---- phân quyền riêng: chỉ Admin; nâng Sale lên "node" → thêm được node; hạ Artist về "none" → mất truy cập
    assert.equal((await req('/api/pmx/perms', { cookie: C.acc })).status, 403);
    r = await req('/api/pmx/perms', { method: 'PUT', cookie: admin, body: { userId: id.sale, level: 'node' } }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.users.find(u => u.id === id.sale).level, 'node');
    assert.equal((await node(C.sale, d2, { kind: 'progress', milestoneId: M['Draft 0 (sửa)'] || M['Draft 0'], content: 'Draft 0' })).status, 200);
    await req('/api/pmx/perms', { method: 'PUT', cookie: admin, body: { userId: id.art, level: 'none' } });
    assert.equal((await req('/api/pmx/projects', { cookie: C.art })).status, 403);
    r = await req('/api/pmx/perms', { method: 'PUT', cookie: admin, body: { userId: id.art, level: '' } }); assert.equal(r.data.users.find(u => u.id === id.art).level, 'node', 'bỏ chỉnh riêng → về mặc định');
    assert.equal((await req('/api/pmx/perms', { method: 'PUT', cookie: admin, body: { userId: 1, level: 'read' } })).status, 400, 'Admin luôn toàn quyền');

    // ---- xoá node (mềm) + hạng mục
    r = await req('/api/pmx/nodes/' + n1, { method: 'DELETE', cookie: C.art2 }); assert.equal(r.status, 404);
    r = await req('/api/pmx/nodes/' + n1, { method: 'DELETE', cookie: C.acc }); assert.equal(r.status, 200);
    r = await req('/api/pmx/nodes/' + n1 + '/history', { cookie: C.acc }); assert.equal(r.data.history[0].action, 'delete');
    r = await req('/api/pmx/deliverables/' + d2, { method: 'DELETE', cookie: C.acc }); assert.equal(r.status, 200);
    b = await B(pid); assert.equal(b.modules.find(m => m.id === mid).deliverables.length, 1);
  } finally { child.kill(); await sleep(150); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
