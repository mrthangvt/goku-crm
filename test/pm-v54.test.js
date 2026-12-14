// V5.4 · Dự án: thông báo hoàn thành theo cấp (Dự án / Epic / US / Task) cho người theo dõi từng dự án,
// ngày hoàn thành Epic / Dự án tự động (tự điền, mở lại thì xoá), dữ liệu cũ được điền ngày khi khởi động.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-pm54-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const vnDay = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}
// Hàm thuần nằm trong server/pm-v54.js (module tạo bảng SQL khi nạp) → nạp với DATA_DIR tạm riêng
async function lib() {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-pm54-pure-'));
  return import('../server/pm-v54.js');
}

test('V5.4 ngày hoàn thành tự động (hàm thuần): Epic tự hoàn thành, mở lại thì xoá, dự án chỉ điền ngày', { skip: ok ? false : 'thiếu express' }, async () => {
  const { autoDates, backfillDates } = await lib();
  const T = '2030-05-20';
  const projects = [{ id: 'p', stage: 'In Progress' }];
  const epics = [{ id: 'e1', projectId: 'p', name: 'E1', status: 'In Progress', begin: '2030-05-01', deadline: '2030-06-01' }, { id: 'e2', projectId: 'p', name: 'E2', status: 'On Hold' }, { id: 'e3', projectId: 'p', name: 'Bỏ', status: 'Dropped' }];
  let tasks = [
    { id: 'u', projectId: 'p', epicId: 'e1', tag: 'User Story', status: 'Done', actualFinish: '2030-05-10' },
    { id: 't', projectId: 'p', epicId: 'e1', parentId: 'u', tag: 'Task', status: 'Done', actualFinish: '2030-05-12' },
    { id: 'x', projectId: 'p', epicId: 'e1', tag: 'Task', status: 'Canceled' },
    { id: 'h', projectId: 'p', epicId: 'e2', tag: 'Task', status: 'Done', actualFinish: '2030-05-15' }
  ];
  let r = autoDates({ projects, epics, tasks, today: T });
  const e1 = r.epics.get('e1');
  assert.equal(e1.status, 'Completed', 'Epic đang triển khai → tự Hoàn thành khi mọi việc (trừ Huỷ) xong');
  assert.equal(e1.actualFinish, '2030-05-12', 'ngày = Done muộn nhất của con');
  assert.ok(e1.actualFinishAuto && e1.autoCompleted); assert.match(e1.history.at(-1).text, /tự động/); assert.equal(e1.history.at(-1).by, 'Tự động');
  const e2 = r.epics.get('e2');
  assert.equal(e2.status, 'On Hold', 'Epic Tạm hoãn không tự chuyển (chỉ điền ngày + gợi ý)'); assert.equal(e2.actualFinish, '2030-05-15');
  assert.equal(r.epics.has('e3'), false, 'Epic Bỏ không đụng');
  assert.equal(r.projects.size, 0, 'Dự án còn Epic Tạm hoãn (chưa kết thúc) → chưa có ngày');
  // Epic Không đạt + Hoàn thành → dự án đủ điều kiện → điền ngày, KHÔNG đổi giai đoạn
  const eps2 = [r.epics.get('e1'), { ...e2, status: 'Failed' }, epics[2]];
  r = autoDates({ projects, epics: eps2, tasks, today: T });
  assert.equal(r.projects.get('p').actualFinish, '2030-05-15'); assert.equal(r.projects.get('p').stage, 'In Progress'); assert.ok(r.projects.get('p').actualFinishAuto);
  // Mở lại 1 task → Epic quay về Đang triển khai, xoá ngày tự động; dự án xoá ngày tự động
  const p2 = [r.projects.get('p')];
  tasks = tasks.map(t => t.id === 't' ? { ...t, status: 'In Progress' } : t);
  r = autoDates({ projects: p2, epics: eps2, tasks, today: T });
  assert.equal(r.epics.get('e1').status, 'In Progress'); assert.equal(r.epics.get('e1').actualFinish, ''); assert.equal(r.epics.get('e1').autoCompleted, false);
  assert.equal(r.projects.get('p').actualFinish, '');
  // Ngày tự nhập (không có cờ tự động) không bị xoá / ghi đè
  r = autoDates({ projects: [{ id: 'p', stage: 'In Progress', actualFinish: '2030-01-01' }], epics: [{ id: 'm', projectId: 'p', status: 'Completed', actualFinish: '2030-04-04' }], tasks: [{ id: 'k', epicId: 'm', status: 'In Progress' }], today: T });
  assert.equal(r.epics.size + r.projects.size, 0);
  // Epic chưa đủ điều kiện chuyển (thiếu ngày bắt đầu / deadline) → chỉ điền ngày
  r = autoDates({ projects, epics: [{ id: 'n', projectId: 'p', name: 'N', status: 'Not Started' }], tasks: [{ id: 'k', epicId: 'n', status: 'Done', actualFinish: '2030-05-02' }], today: T });
  assert.equal(r.epics.get('n').status, 'Not Started'); assert.equal(r.epics.get('n').actualFinish, '2030-05-02');
  // Dữ liệu cũ: chỉ Epic / Dự án đã xong mà chưa có ngày
  const b = backfillDates({ projects: [{ id: 'p', stage: 'Done', history: [{ at: '2029-12-30T03:00:00Z', text: 'UAT → Done' }] }, { id: 'q', stage: 'In Progress' }], epics: [{ id: 'a', projectId: 'q', status: 'Completed' }, { id: 'c', projectId: 'q', status: 'In Progress' }], tasks: [{ id: 'z', epicId: 'a', status: 'Done', actualFinish: '2029-11-11' }], today: T });
  assert.deepEqual([...b.epics.keys()], ['a']); assert.equal(b.epics.get('a').actualFinish, '2029-11-11');
  assert.deepEqual([...b.projects.keys()], ['p']); assert.equal(b.projects.get('p').actualFinish, '2029-12-30');
});

test('V5.4 người theo dõi & mức mặc định theo vai trò (hàm thuần)', { skip: ok ? false : 'thiếu express' }, async () => {
  const { followersOf, categoryOf } = await lib();
  const p = { id: 'p', pm: 'PM A', sales: 'Sales B', productionLead: 'Lead SX', members: ['Acc C', 'NV Một', 'Giám đốc KD'] };
  const users = [{ id: 1, name: 'PM A', role: 'production' }, { id: 2, name: 'Sales B', role: 'sales' }, { id: 3, name: 'Acc C', role: 'account_staff' }, { id: 4, name: 'Lead SX', role: 'production_lead' }, { id: 5, name: 'NV Một', role: 'production' }, { id: 6, name: 'Người ngoài', role: 'sales_director' }, { id: 7, name: 'Giám đốc KD', role: 'bod' }];
  const f = Object.fromEntries(followersOf(p, users).map(x => [x.userId, Object.entries(x.levels).filter(([, v]) => v).map(([k]) => k).join(',')]));
  assert.deepEqual(f, { 1: 'project,epic,us,task', 2: 'project,epic', 3: 'project,epic,us,task', 4: 'epic,us', 5: '', 7: 'project,epic' });
  assert.equal(categoryOf(users[5], p), '', 'người ngoài dự án không tự theo dõi');
  const added = followersOf(p, users, new Map([[6, { levels: { epic: true, project: false }, added: true }]])).find(x => x.userId === 6);
  assert.deepEqual(added.levels, { project: false, epic: true, us: false, task: false }); assert.equal(added.added, true);
});

test('V5.4 máy chủ: thông báo hoàn thành đúng người theo mức, không gửi người tự Done, không trùng, không đăng nhóm chat; ngày tự động', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    const ids = { pm: await mk('pm.a', 'PM A', 'account_staff'), sales: await mk('sales.b', 'Sales B', 'sales'), acc: await mk('acc.c', 'Acc C', 'account_staff'), lead: await mk('lead.sx', 'Lead SX', 'production_lead'), nv: await mk('nv.mot', 'NV Một', 'production'), sd: await mk('sales.dir', 'Giám đốc Sales', 'sales_director') };
    const C = {}; for (const [k, u] of Object.entries({ pm: 'pm.a', sales: 'sales.b', acc: 'acc.c', lead: 'lead.sx', nv: 'nv.mot', sd: 'sales.dir' })) C[k] = await login(u);
    const ops = (cookie, list) => req('/api/state/ops', { method: 'POST', cookie, body: { ops: list } });
    const st = async () => (await req('/api/state', { cookie: admin })).data.data;
    const done = async c => (await req('/api/notifications', { cookie: c })).data.items.filter(n => n.event === 'pm_done');
    const snap = async () => { const o = {}; for (const k of Object.keys(C)) o[k] = (await done(C[k])).map(n => n.title); return o; };
    const T0 = vnDay();

    // ---- Dữ liệu: dự án, 2 Epic, US + Task
    let r = await ops(admin, [{ key: 'projects', type: 'items', upserts: [{ id: 'p1', code: 'DA-54', name: 'Tour Genesis', pm: 'PM A', sales: 'Sales B', productionLead: 'Lead SX', members: ['Acc C', 'NV Một'], stage: 'Not Started', category: 'Client', priority: 'High', drive: 'https://drive', actualStart: T0, deadline: '2031-01-01', deliverables: 'Tour 360' }] }]);
    assert.equal(r.status, 200, r.text);
    r = await ops(admin, [{ key: 'pmEpics', type: 'items', upserts: [
      { id: 'e1', projectId: 'p1', name: 'Chụp & dựng', status: 'In Progress', begin: T0, deadline: '2031-01-01' },
      { id: 'e2', projectId: 'p1', name: 'Lập trình tour', status: 'In Progress', begin: T0, deadline: '2031-01-01' }] }]);
    assert.equal(r.status, 200, r.text);
    r = await ops(admin, [{ key: 'projects', type: 'items', upserts: [{ ...(await st()).projects.find(p => p.id === 'p1'), stage: 'In Progress' }] }]);
    assert.equal(r.status, 200, r.text);
    const base = { projectId: 'p1', priority: 'Cao', point: 3, sprintId: 'W2030-01', team: ['3D'], actualStart: T0, deadline: '2031-01-01', status: 'In Progress' };
    r = await ops(admin, [{ key: 'pmTasks', type: 'items', upserts: [
      { ...base, id: 'us1', epicId: 'e1', task: 'Gói chụp ảnh', tag: 'User Story', assignee: 'NV Một', point: '' },
      { ...base, id: 't1', epicId: 'e1', parentId: 'us1', task: 'Model nhà A', tag: 'Task', assignee: 'NV Một' },
      { ...base, id: 't2', epicId: 'e2', task: 'Hotspot', tag: 'Task', assignee: 'NV Một' }] }]);
    assert.equal(r.status, 200, r.text);
    await sleep(300);
    // nhóm chat dự án (nếu phân hệ Trò chuyện tạo) – không được có tin mới khi Task / US / Epic hoàn thành
    const chatMsgs = async () => { const ch = ((await req('/api/chat/channels', { cookie: C.pm })).data.channels || []).find(c => String(c.projectId || c.refId || '') === 'p1'); if (!ch) return null; const m = await req(`/api/chat/channels/${ch.id}/messages`, { cookie: C.pm }); return JSON.stringify((m.data.items || m.data.messages || []).map(x => x.id)); };
    const chat0 = await chatMsgs();
    const s0 = await snap();
    assert.deepEqual(Object.values(s0).flat(), [], 'chưa có thông báo hoàn thành');

    // ---- Bảng cấu hình: mặc định theo vai trò
    r = await req('/api/pm54/done-notify/p1', { cookie: C.pm });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.can.manage, true);
    const lv = id => Object.entries(r.data.followers.find(f => f.userId === id)?.levels || {}).filter(([, v]) => v).map(([k]) => k).join(',');
    assert.equal(lv(ids.pm), 'project,epic,us,task'); assert.equal(lv(ids.sales), 'project,epic'); assert.equal(lv(ids.acc), 'project,epic,us,task'); assert.equal(lv(ids.lead), 'epic,us'); assert.equal(lv(ids.nv), '');
    assert.ok(!r.data.followers.some(f => f.userId === ids.sd), 'Sales Director chưa theo dõi');

    // ---- Task Done (NV Một tự đánh dấu) → PM + Account nhận, Sales / Lead không (mức tắt), NV Một không nhận của chính mình
    let s = await st();
    r = await ops(C.nv, [{ key: 'pmTasks', type: 'items', upserts: [{ ...s.pmTasks.find(t => t.id === 't1'), status: 'Done', result: 'https://drive/ket-qua' }] }]);
    assert.equal(r.status, 200, r.text);
    await sleep(400);
    let s1 = await snap();
    assert.equal(s1.pm.length, 1); assert.match(s1.pm[0], /Task «Model nhà A» – NV Một hoàn thành/);
    assert.equal(s1.acc.length, 1); assert.equal(s1.sales.length, 0); assert.equal(s1.lead.length, 0); assert.equal(s1.nv.length, 0);
    const n1 = (await done(C.pm))[0];
    assert.deepEqual(n1.ref, { type: 'pmTask', id: 't1' }); assert.match(n1.body, /US «Gói chụp ảnh».*DA-54/);
    s = await st();
    assert.equal(s.pmTasks.find(t => t.id === 't1').actualFinish, T0, 'Task Done tự có ngày hoàn thành');

    // ---- Lưu lại task đã Done (sửa kết quả) → không gửi trùng
    r = await ops(C.nv, [{ key: 'pmTasks', type: 'items', upserts: [{ ...s.pmTasks.find(t => t.id === 't1'), result: 'https://drive/ket-qua-v2' }] }]);
    assert.equal(r.status, 200, r.text); await sleep(300);
    assert.deepEqual(await snap(), s1, 'lưu lại không gửi trùng');

    // ---- PM đánh dấu US Done → Epic e1 tự Hoàn thành (ngày tự động). PM không nhận thông báo của chính mình (US lẫn Epic tự động)
    r = await ops(C.pm, [{ key: 'pmTasks', type: 'items', upserts: [{ ...s.pmTasks.find(t => t.id === 'us1'), status: 'Done' }] }]);
    assert.equal(r.status, 200, r.text); await sleep(600);
    s = await st();
    let e1 = s.pmEpics.find(e => e.id === 'e1');
    assert.equal(e1.status, 'Completed', 'Epic tự chuyển Hoàn thành khi mọi US / Task xong'); assert.equal(e1.actualFinish, T0); assert.equal(e1.actualFinishAuto, true); assert.equal(e1.autoCompleted, true);
    assert.ok(e1.history.some(h => h.by === 'Tự động'));
    let s2 = await snap();
    assert.equal(s2.pm.length, 1, 'PM tự Done → không nhận US / Epic: ' + JSON.stringify(s2.pm));
    assert.ok(s2.acc.some(t => /User Story «Gói chụp ảnh» – PM A hoàn thành/.test(t)) && s2.acc.some(t => /Epic «Chụp & dựng» đã hoàn thành/.test(t)));
    assert.deepEqual(s2.sales.length, 1); assert.match(s2.sales[0], /Epic «Chụp & dựng»/, 'Kinh doanh chỉ nhận Epic / Dự án');
    assert.equal(s2.lead.length, 2, 'Lead SX: US + Epic'); assert.equal(s2.nv.length, 0);
    const ne = (await done(C.sales))[0];
    assert.equal(ne.ref.type, 'pmEpic'); assert.equal(ne.ref.id, 'e1'); assert.match(ne.body, /DA-54.*\(1\/2 Epic xong\)/);

    // ---- Đổi mức: Sales tự bật Task; NV Một không sửa được của người khác; PM thêm Sales Director theo dõi Epic
    r = await req('/api/pm54/done-notify/p1', { method: 'PUT', cookie: C.sales, body: { levels: { task: true } } });
    assert.equal(r.status, 200, r.text);
    r = await req('/api/pm54/done-notify/p1', { method: 'PUT', cookie: C.nv, body: { userId: ids.sales, levels: { task: false } } });
    assert.equal(r.status, 403);
    r = await req('/api/pm54/done-notify/p1', { method: 'PUT', cookie: C.pm, body: { userId: ids.sd, levels: { project: false, epic: true, us: false, task: false } } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.followers.find(f => f.userId === ids.sd).added, true);
    // ---- Mở lại t1 → Epic e1 quay về Đang triển khai, xoá ngày tự động
    s = await st();
    r = await ops(C.pm, [{ key: 'pmTasks', type: 'items', upserts: [{ ...s.pmTasks.find(t => t.id === 't1'), status: 'In Progress' }] }]);
    assert.equal(r.status, 200, r.text); await sleep(500);
    e1 = (await st()).pmEpics.find(e => e.id === 'e1');
    assert.equal(e1.status, 'In Progress'); assert.equal(e1.actualFinish, ''); assert.equal(e1.actualFinishAuto, false);

    // ---- t2 Done → Sales nhận Task (mức mới), Epic e2 tự xong → Sales Director (được thêm) nhận Epic
    s = await st();
    r = await ops(C.nv, [{ key: 'pmTasks', type: 'items', upserts: [{ ...s.pmTasks.find(t => t.id === 't2'), status: 'Done', result: 'ok' }] }]);
    assert.equal(r.status, 200, r.text); await sleep(600);
    let s3 = await snap();
    assert.ok(s3.sales.some(t => /Task «Hotspot»/.test(t)), 'đổi mức có hiệu lực');
    assert.deepEqual(s3.sd, ['✓ Epic «Lập trình tour» đã hoàn thành'], 'người được thêm nhận đúng mức Epic');
    // ---- t1 Done lại → e1 tự xong lại nhưng không báo lặp trong ngày; cả 2 Epic xong → dự án tự có ngày, KHÔNG tự chuyển giai đoạn
    s = await st();
    r = await ops(C.nv, [{ key: 'pmTasks', type: 'items', upserts: [{ ...s.pmTasks.find(t => t.id === 't1'), status: 'Done' }] }]);
    assert.equal(r.status, 200, r.text); await sleep(700);
    s = await st();
    assert.equal(s.pmEpics.find(e => e.id === 'e1').status, 'Completed');
    let p1 = s.projects.find(p => p.id === 'p1');
    assert.equal(p1.actualFinish, T0); assert.equal(p1.actualFinishAuto, true); assert.equal(p1.stage, 'In Progress', 'dự án không tự chuyển Hoàn thành');
    const s4 = await snap();
    assert.equal(s4.sales.filter(t => /Epic «Chụp & dựng»/.test(t)).length, 1, 'Epic xong lại trong ngày không báo lặp');
    assert.equal(s4.sales.filter(t => /Task «Model nhà A»/.test(t)).length, 0, 'Task t1 đã báo hôm nay – không lặp');
    if (chat0 !== null) assert.equal(await chatMsgs(), chat0, 'không đăng tin vào nhóm chat dự án');

    // ---- Dự án Hoàn thành → Sales, Account, SD? (SD chỉ bật Epic) ; Lead tắt mức Dự án; PM tự làm không nhận
    r = await ops(C.pm, [{ key: 'projects', type: 'items', upserts: [{ ...p1, stage: 'UAT' }] }]);
    assert.equal(r.status, 200, r.text);
    p1 = (await st()).projects.find(p => p.id === 'p1');
    r = await ops(C.pm, [{ key: 'projects', type: 'items', upserts: [{ ...p1, stage: 'Done' }] }]);
    assert.equal(r.status, 200, 'UAT → Done nhờ ngày hoàn thành tự động: ' + r.text); await sleep(400);
    const s5 = await snap();
    const proj = k => s5[k].filter(t => /Dự án «Tour Genesis» đã hoàn thành/.test(t)).length;
    assert.deepEqual({ pm: proj('pm'), sales: proj('sales'), acc: proj('acc'), lead: proj('lead'), nv: proj('nv'), sd: proj('sd') }, { pm: 0, sales: 1, acc: 1, lead: 0, nv: 0, sd: 0 });
    assert.deepEqual((await done(C.sales)).find(n => /Dự án «Tour/.test(n.title)).ref, { type: 'project', id: 'p1' });

    // ---- Sửa tay ngày hoàn thành Epic → bỏ cờ tự động, không bị ghi đè
    s = await st();
    r = await ops(C.pm, [{ key: 'pmEpics', type: 'items', upserts: [{ ...s.pmEpics.find(e => e.id === 'e2'), actualFinish: '2030-12-24' }] }]);
    assert.equal(r.status, 200, r.text); await sleep(400);
    const e2 = (await st()).pmEpics.find(e => e.id === 'e2');
    assert.equal(e2.actualFinish, '2030-12-24'); assert.equal(e2.actualFinishAuto, false);

    // ---- Cấu hình mặc định toàn hệ thống: chỉ Admin / quản lý
    r = await req('/api/pm54/config', { method: 'PUT', cookie: C.nv, body: { defaults: { member: { task: true } } } });
    assert.equal(r.status, 403);
    r = await req('/api/pm54/config', { method: 'PUT', cookie: admin, body: { defaults: { member: { task: true } } } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.defaults.member.task, true); assert.equal(r.data.defaults.pm.project, true);
    r = await req('/api/pm54/done-notify/p1', { cookie: C.nv });
    assert.equal(r.data.followers.find(f => f.userId === ids.nv).levels.task, true, 'mặc định mới áp dụng cho người chưa chỉnh riêng');
    // ---- Tắt sự kiện trong cài đặt cá nhân → vẫn có trong hộp thông báo nhưng không đẩy (theo optedIn của push.js); sự kiện có nhãn
    r = await req('/api/push/config', { cookie: C.sales });
    if (r.status === 200 && r.data.events) assert.ok(r.data.events.some(e => e.id === 'pm_done' && /hoàn thành/.test(e.label)), 'pm_done có trong cài đặt thông báo cá nhân');
  } finally { child.kill(); }
});
