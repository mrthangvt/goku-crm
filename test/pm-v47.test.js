// V4.7 · Quản lý dự án dạng base: Sprint tuần tự sinh, hiệu suất (Velocity / Commitment / Level), nhắc hạn, quyền sửa
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { weeklySprints, withStatus, sprintStats, personPerf, teamPerf, dueReminders, LEVEL_BASELINE } from '../server/pm.js';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-pm47-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}
const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

test('V4.7 Sprint tuần tự sinh & trạng thái theo ngày (hàm thuần)', () => {
  const s26 = withStatus(weeklySprints(2026), '2026-10-20');
  assert.equal(s26.length, 29, 'từ 15/06/2026 đến 31/12/2026 có 29 Sprint');
  assert.equal(s26[0].name, 'Sprint_01_2026 (15/06–21/06)');
  assert.equal(s26[0].start, '2026-06-15'); assert.equal(s26[0].end, '2026-06-21');
  assert.equal(new Date(s26[5].start + 'T00:00:00Z').getUTCDay(), 1, 'mọi Sprint bắt đầu Thứ 2');
  assert.equal(s26.at(-1).name, 'Sprint_29_2026 (28/12–31/12)', 'Sprint cuối năm dừng ở 31/12');
  const st = Object.fromEntries(s26.map(s => [s.no, s.status]));
  assert.equal(st[18], 'Closed'); assert.equal(st[19], 'Active'); assert.equal(st[20], 'Upcoming'); assert.equal(st[21], 'Future');
  assert.equal(s26.filter(s => s.status === 'Active').length, 1);
  const s27 = weeklySprints(2027);
  assert.equal(s27[0].start, '2027-01-01'); assert.equal(s27[0].end, '2027-01-03', 'năm chưa cấu hình: bắt đầu 01/01, hết Chủ nhật đầu tiên');
  assert.equal(s27[1].start, '2027-01-04');
  const custom = weeklySprints(2027, { yearStart: { 2027: '2027-03-01' } });
  assert.equal(custom[0].start, '2027-03-01'); assert.equal(custom[0].id, 'W2027-01');
});

test('V4.7 Velocity, Commitment & Level Performance (hàm thuần)', () => {
  const sprints = weeklySprints(2026);
  const S = sprints.find(s => s.no === 19);
  const tasks = [
    { id: 1, tag: 'User Story', status: 'Done', sprintId: S.id, assignee: 'An', point: 0 },
    { id: 2, tag: 'Task', status: 'Done', sprintId: S.id, assignee: 'An', point: 8 },
    { id: 3, tag: 'Task', status: 'In Progress', sprintId: S.id, assignee: 'An', point: 12 },
    { id: 4, tag: 'Bug', status: 'Done', assignee: 'Bình', point: 5, deadline: '2026-10-21' }, // tự xếp vào Sprint theo deadline
    { id: 5, tag: 'Task', status: 'Canceled', sprintId: S.id, assignee: 'An', point: 30 },
    { id: 6, tag: 'Task', status: 'Done', sprintId: 'W2026-18', assignee: 'An', point: 50 },
    { id: 7, tag: 'User Story', status: 'In Progress', sprintId: S.id, assignee: 'An' }
  ];
  const st = sprintStats(S, tasks, sprints);
  assert.equal(st.total, 25, 'Total Point = 8 + 12 + 5 (bỏ User Story, task huỷ, Sprint khác)');
  assert.equal(st.velocity, 13, 'Velocity = điểm task Done');
  assert.equal(Math.round(st.progress * 100), 52);
  assert.equal(st.usPct, 0.5, '% US = 1/2 User Story xong');
  const an = personPerf({ name: 'An', level: 'Junior' }, tasks, S, sprints);
  assert.equal(an.target, 20); assert.equal(an.velocity, 8); assert.equal(an.baseline, LEVEL_BASELINE.Junior);
  assert.equal(an.commitment, 8 / 20); assert.equal(an.levelPerf, 8 / 25); assert.equal(an.min, 18, 'Min Capability = 70% baseline (làm tròn)'); assert.equal(an.belowMin, true);
  const binh = personPerf({ name: 'Bình', level: 'Expert', minCapability: 10 }, tasks, S, sprints);
  assert.equal(binh.velocity, 5); assert.equal(binh.commitment, 1); assert.equal(binh.levelPerf, 5 / 70); assert.equal(binh.min, 10, 'Min Capability nhập tay được ưu tiên');
  const none = personPerf({ name: 'Chưa level' }, tasks, S, sprints);
  assert.equal(none.levelPerf, null); assert.equal(none.commitment, null);
  const team = teamPerf([an, binh]);
  assert.equal(team.baseline, 95); assert.equal(team.min, 66.5); assert.equal(team.target, 25); assert.equal(team.velocity, 13);
  assert.equal(team.commitment, 13 / 25); assert.equal(team.levelPerf, 13 / 95);
});

test('V4.7 tính danh sách nhắc hạn (hàm thuần)', () => {
  const users = [{ id: 1, name: 'PM A', username: 'pm' }, { id: 2, name: 'NV Một', username: 'nv1' }, { id: 3, name: 'NV Hai', username: 'nv2' }, { id: 4, name: 'Lead', username: 'lead' }];
  const today = '2030-03-10';
  const projects = [{ id: 'p1', name: 'P1', pm: 'PM A', productionLead: 'Lead', stage: 'In Progress', deadline: add(today, 20) }, { id: 'p2', name: 'P2', pm: 'pm', stage: 'In Progress', deadline: add(today, -2), reminder: { notifyLead: true } }, { id: 'p3', name: 'P3', pm: 'PM A', stage: 'In Progress', reminder: { enabled: false } }];
  const tasks = [
    { id: 't1', projectId: 'p1', task: 'Sắp hạn', assignee: 'NV Một', status: 'In Progress', deadline: add(today, 1) },
    { id: 't2', projectId: 'p1', task: 'Quá hạn', assignee: 'NV Hai', status: 'Not Started', deadline: add(today, -3) },
    { id: 't3', projectId: 'p1', task: 'Còn xa', assignee: 'NV Một', status: 'In Progress', deadline: add(today, 5) },
    { id: 't4', projectId: 'p1', task: 'Đã xong', assignee: 'NV Một', status: 'Done', deadline: add(today, -1) },
    { id: 't5', projectId: 'p3', task: 'Dự án tắt nhắc', assignee: 'NV Một', status: 'In Progress', deadline: today }
  ];
  const m = dueReminders({ projects, tasks, users, cfg: {}, today, time: '09:00' });
  assert.deepEqual(m.get(2).map(i => i.id), ['t1']);
  assert.deepEqual(m.get(3).map(i => i.id), ['t2']);
  assert.deepEqual(m.get(1).map(i => i.kind + ':' + i.id).sort(), ['project:p2'], 'V5.2: PM chỉ nhận dự án mình phụ trách, không nhận task của người khác (mặc định)');
  const withPm = dueReminders({ projects, tasks, users, cfg: { notifyPM: true }, today, time: '09:00' });
  assert.deepEqual(withPm.get(1).map(i => i.kind + ':' + i.id).sort(), ['project:p2', 'task:t1', 'task:t2'].sort(), 'Admin bật notifyPM → PM nhận thêm task trong dự án');
  assert.deepEqual(m.get(4), undefined, 'Lead p2 không có dự án mình làm lead (p2 không có lead)');
  assert.equal(dueReminders({ projects, tasks, users, cfg: {}, today, time: '08:00' }).size, 0, 'chưa tới giờ nhắc 08:30');
  const every3 = dueReminders({ projects, tasks, users, cfg: { overdueEvery: 3 }, today, time: '23:59' });
  assert.ok(!every3.get(3), 'quá 3 ngày, chu kỳ 3 ngày: chỉ nhắc ngày quá hạn thứ 1, 4, 7…');
  const once = dueReminders({ projects, tasks, users, cfg: { repeatOverdue: false }, today, time: '23:59' });
  assert.ok(!once.get(3), 'tắt nhắc lại khi quá hạn: chỉ nhắc ngày đầu quá hạn');
  const ahead = dueReminders({ projects, tasks, users, cfg: { daysBefore: 5 }, today, time: '23:59' });
  assert.deepEqual(ahead.get(2).map(i => i.id).sort(), ['t1', 't3']);
});

test('V4.7 máy chủ: Sprint, hồ sơ nhân sự, nhắc hạn đúng người, quyền sửa', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    const ids = { pm: await mk('pm.a', 'PM A', 'account_staff'), nv1: await mk('nv.mot', 'NV Một', 'production'), nv2: await mk('nv.hai', 'NV Hai', 'production'), out: await mk('nv.ngoai', 'NV Ngoài', 'production') };
    const pm = await login('pm.a'), nv1 = await login('nv.mot'), nv2 = await login('nv.hai'), out = await login('nv.ngoai');

    // ---- Sprint tuần từ máy chủ
    let r = await req('/api/pm47/sprints?year=2026&today=2026-10-20', { cookie: nv1 });
    assert.equal(r.status, 200); assert.equal(r.data.sprints.length, 29);
    assert.equal(r.data.sprints.find(s => s.status === 'Active').id, 'W2026-19');
    r = await req('/api/pm47/meta', { cookie: nv1 });
    assert.equal(r.status, 200); assert.equal(r.data.can.admin, false); assert.equal(r.data.can.people, false);
    assert.ok(r.data.people.some(p => p.name === 'NV Một'), 'nhân sự lấy từ tài khoản thật');
    assert.ok(!r.data.people.some(p => /Phạm Tiến Sỹ/.test(p.name)), 'không có tên demo');
    assert.equal(r.data.sprints.filter(s => s.status === 'Active').length, 1);

    // ---- cấu hình: chỉ Admin / quản lý dự án
    assert.equal((await req('/api/pm47/config', { method: 'PUT', cookie: nv1, body: { reminders: { time: '07:00' } } })).status, 403);
    assert.equal((await req('/api/pm47/config', { method: 'PUT', cookie: admin, body: { reminders: { time: '25:00' } } })).status, 400);
    r = await req('/api/pm47/config', { method: 'PUT', cookie: admin, body: { reminders: { time: '08:30', daysBefore: 1, repeatOverdue: true }, sprints: { yearStart: { 2027: '2027-01-04' } } } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.config.reminders.time, '08:30'); assert.equal(r.data.config.sprints.yearStart['2027'], '2027-01-04');
    assert.equal(r.data.config.sprints.yearStart['2026'], '2026-06-15', 'giữ mốc 2026 mặc định');

    // ---- dữ liệu dự án (giữ nguyên khoá projects / pmEpics / pmTasks)
    const D = '2030-03-10';
    const ops = async (cookie, list) => req('/api/state/ops', { method: 'POST', cookie, body: { ops: list } });
    r = await ops(admin, [{ key: 'projects', type: 'items', upserts: [
      { id: 'p1', code: 'P1', name: 'Dự án Một', pm: 'PM A', productionLead: '', members: ['NV Một', 'NV Hai'], stage: 'Not Started', category: 'Client', deadline: add(D, 30) },
      { id: 'p2', code: 'P2', name: 'Dự án Hai', pm: 'PM A', members: [], stage: 'Not Started', category: 'Internal Op', deadline: add(D, -1) },
      { id: 'p3', code: 'P3', name: 'Dự án tắt nhắc', pm: 'PM A', members: ['NV Một'], stage: 'Not Started', deadline: add(D, 1), reminder: { enabled: false } }
    ], deletes: [] }]);
    assert.equal(r.status, 200, r.text);
    r = await ops(admin, [{ key: 'pmTasks', type: 'items', upserts: [
      { id: 'a1', code: 'TSK-1', projectId: 'p1', task: 'Dựng model', assignee: 'NV Một', status: 'Backlog', point: 5, deadline: add(D, 1) },
      { id: 'a2', code: 'TSK-2', projectId: 'p1', task: 'Render', assignee: 'NV Hai', status: 'Backlog', point: 8, deadline: add(D, -2) },
      { id: 'a3', code: 'TSK-3', projectId: 'p1', task: 'Còn lâu', assignee: 'NV Một', status: 'Backlog', deadline: add(D, 9) },
      { id: 'a4', code: 'TSK-4', projectId: 'p3', task: 'Không nhắc', assignee: 'NV Một', status: 'Backlog', deadline: D }
    ], deletes: [] }]);
    assert.equal(r.status, 200, r.text);

    // ---- nhắc hạn: chỉ Admin / quản lý chạy tay
    assert.equal((await req('/api/pm47/reminders/run', { method: 'POST', cookie: nv1, body: { day: D } })).status, 403);
    r = await req('/api/pm47/reminders/run', { method: 'POST', cookie: admin, body: { day: D, time: '08:00' } });
    assert.equal(r.data.sent, 0, 'chưa tới giờ nhắc 08:30');
    r = await req('/api/pm47/reminders/run', { method: 'POST', cookie: admin, body: { day: D, time: '08:31' } });
    assert.equal(r.status, 200, r.text);
    const got = Object.fromEntries(r.data.result.map(x => [x.userId, x.items.map(i => i.kind + ':' + i.id).sort()]));
    assert.deepEqual(got[ids.nv1], ['task:a1'], 'người thực hiện nhận task sắp đến hạn của mình (không nhận dự án tắt nhắc)');
    assert.deepEqual(got[ids.nv2], ['task:a2'], 'task quá hạn → người thực hiện');
    assert.deepEqual(got[ids.pm], ['project:p2'], 'V5.2: PM chỉ nhận dự án quá deadline, task do người được giao nhận');
    assert.equal(got[ids.out], undefined, 'người ngoài dự án không nhận');
    const inbox = async c => (await req('/api/notifications', { cookie: c })).data.items.filter(n => n.event === 'task_assigned' && /dự án/.test(n.title));
    let n1 = await inbox(nv1), n2 = await inbox(nv2), np = await inbox(pm);
    assert.equal(n1.length, 1); assert.match(n1[0].title, /sắp đến hạn/); assert.match(n1[0].body, /Dựng model/); assert.ok(!/Render/.test(n1[0].body));
    assert.equal(n2.length, 1); assert.match(n2[0].title, /quá hạn/);
    assert.equal(np.length, 1); assert.match(np[0].body, /Dự án Hai/); assert.ok(!/Render/.test(np[0].body), 'V5.2: PM không bị nhắc task của người khác');
    assert.equal((await inbox(out)).length, 0);
    r = await req('/api/pm47/reminders/run', { method: 'POST', cookie: admin, body: { day: D, time: '12:00' } });
    assert.equal(r.data.sent, 0, 'không nhắc lặp trong cùng ngày');
    r = await req('/api/pm47/reminders/run', { method: 'POST', cookie: admin, body: { day: add(D, 1), time: '09:00' } });
    assert.ok(r.data.result.some(x => x.userId === ids.nv2 && x.items.some(i => i.id === 'a2')), 'ngày hôm sau quá hạn tiếp → nhắc lại');
    assert.ok(r.data.result.some(x => x.userId === ids.nv1 && x.items.some(i => i.id === 'a1' && i.diff === 0)), 'đúng ngày đến hạn');
    // PM tắt nhắc cho dự án qua trường reminder (quyền sửa dự án của PM)
    r = await ops(pm, [{ key: 'projects', type: 'items', upserts: [{ id: 'p1', code: 'P1', name: 'Dự án Một', pm: 'PM A', productionLead: '', members: ['NV Một', 'NV Hai'], stage: 'Not Started', category: 'Client', deadline: add(D, 30), reminder: { enabled: false } }], deletes: [] }]);
    assert.equal(r.status, 200, r.text);
    r = await req('/api/pm47/reminders/run', { method: 'POST', cookie: admin, body: { day: add(D, 2), time: '09:00', dry: true } });
    assert.ok(!r.data.result.some(x => x.items.some(i => i.projectId === 'p1' || ['a1', 'a2'].includes(i.id))), 'dự án tắt nhắc thì không nhắc');
    r = await req('/api/pm47/reminders/mine', { cookie: nv2 });
    assert.equal(r.status, 200); assert.ok(Array.isArray(r.data.items));

    // ---- quyền sửa dự án / task (server/pm.js checkPmWrite + phạm vi phân hệ projects)
    const cur = (await req('/api/state', { cookie: nv1 })).data.data;
    const mine = cur.pmTasks.find(t => t.id === 'a1');
    r = await ops(nv1, [{ key: 'pmTasks', type: 'items', upserts: [{ ...mine, result: 'Đã dựng xong', resultImages: ['https://example.com/a.png'] }], deletes: [] }]);
    assert.equal(r.status, 200, 'nhân viên cập nhật kết quả, ảnh kết quả task của mình: ' + r.text);
    r = await ops(nv1, [{ key: 'pmTasks', type: 'items', upserts: [{ ...mine, point: 50 }], deletes: [] }]);
    assert.notEqual(r.status, 200, 'nhân viên không sửa Task Point');
    const other = cur.pmTasks.find(t => t.id === 'a2');
    r = await ops(nv1, [{ key: 'pmTasks', type: 'items', upserts: [{ ...other, result: 'chen ngang' }], deletes: [] }]);
    assert.notEqual(r.status, 200, 'không sửa task của người khác');
    const p1 = cur.projects.find(p => p.id === 'p1');
    r = await ops(nv1, [{ key: 'projects', type: 'items', upserts: [{ ...p1, name: 'Đổi tên trái phép' }], deletes: [] }]);
    assert.notEqual(r.status, 200, 'thành viên không sửa thông tin dự án');
    r = await ops(out, [{ key: 'projects', type: 'items', upserts: [{ ...p1, deadline: '2031-01-01' }], deletes: [] }]);
    assert.notEqual(r.status, 200, 'người ngoài dự án không sửa được');
    const outState = (await req('/api/state', { cookie: out })).data.data;
    assert.ok(!(outState.projects || []).some(p => p.id === 'p1'), 'người ngoài không thấy dự án (phạm vi own)');
    r = await ops(pm, [{ key: 'pmTasks', type: 'items', upserts: [{ ...other, point: 13 }], deletes: [] }]);
    assert.equal(r.status, 200, 'PM sửa điểm task trong dự án: ' + r.text);

    // ---- hồ sơ nhân sự (Employee Masterdata) – Admin / PM
    assert.equal((await req('/api/pm47/people/' + ids.nv1, { method: 'PUT', cookie: nv2, body: { level: 'Expert' } })).status, 403);
    assert.equal((await req('/api/pm47/people/' + ids.nv1, { method: 'PUT', cookie: pm, body: { level: 'Siêu cấp' } })).status, 400);
    r = await req('/api/pm47/people/' + ids.nv1, { method: 'PUT', cookie: pm, body: { code: 'GK89', level: 'Junior', department: '3D', position: '3D Artist', directManager: 'PM A' } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.person.baseline, 25); assert.equal(r.data.person.code, 'GK89');
    assert.equal((await req('/api/pm47/people/' + ids.nv2, { method: 'PUT', cookie: admin, body: { code: 'gk89' } })).status, 400, 'Mã NV không trùng');
    const u1 = (await req('/api/users', { cookie: admin })).data.users.find(u => u.id === ids.nv1);
    assert.equal(u1.level, 'Junior'); assert.equal(u1.prodTeam, '3D');
    r = await req('/api/pm47/teams/team_3d', { method: 'PUT', cookie: pm, body: { name: '3D', department: 'Diễn hoạ 3D', manager: 'PM A' } });
    assert.equal(r.status, 200, r.text); assert.ok(r.data.teams.some(t => t.id === 'team_3d'));
    assert.equal((await req('/api/pm47/teams/team_3d', { method: 'DELETE', cookie: pm })).status, 403, 'chỉ Admin / quản lý xoá team');

    // ---- trao đổi dự án theo phạm vi
    assert.equal((await req('/api/pm47/activity/p1', { cookie: out })).status, 403);
    r = await req('/api/pm47/activity/p1', { method: 'POST', cookie: nv1, body: { text: 'Đã gửi bản dựng V1' } });
    assert.equal(r.status, 200, r.text);
    r = await req('/api/pm47/activity/p1', { cookie: pm });
    assert.equal(r.data.items[0].text, 'Đã gửi bản dựng V1');
    assert.ok((await req('/api/notifications', { cookie: pm })).data.items.some(n => /Dự án Một/.test(n.title)), 'PM nhận thông báo trao đổi');
  } finally { child.kill(); }
});
