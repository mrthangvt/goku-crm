// V5.1 · Quản lý dự án: Epic → User Story → Task, điều kiện chuyển trạng thái US / Epic, ẩn Brief với sản xuất,
// không thông báo khi Task / US hoàn thành, nhắc hạn User Story đúng người
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { transitionMissing, dueReminders, meta } from '../server/pm.js';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-pm51-'));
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

test('V5.1 quy tắc chuyển trạng thái US / Epic (hàm thuần, dùng chung với giao diện qua /api/pm/meta)', () => {
  const m = meta();
  for (const k of ['US_RULES', 'EPIC_RULES', 'EPIC_STAGES', 'STAGE_FLOW', 'STAGE_NEXT', 'BRIEF_HIDDEN_ROLES']) assert.ok(m[k], 'meta có ' + k);
  for (const list of [m.PROJECT_STAGES, m.TASK_STAGES, m.EPIC_STAGES]) assert.equal(new Set(list.map(s => s.color)).size >= list.length - 1, true, 'mỗi trạng thái một màu');
  assert.equal(new Set(m.TASK_STAGES.map(s => s.color)).size, m.TASK_STAGES.length);
  const us = { task: 'Gói việc', epicId: 'e1', assignee: 'An' };
  assert.deepEqual(transitionMissing('us', 'Backlog', 'Not Started', us), ['Deadline']);
  assert.deepEqual(transitionMissing('us', 'Backlog', 'Not Started', { ...us, deadline: '2030-01-01' }), []);
  assert.deepEqual(transitionMissing('us', 'In Progress', 'Done', { ...us, deadline: '2030-01-01' }, { openKids: 2 }), ['Tất cả Task con đã hoàn thành']);
  assert.deepEqual(transitionMissing('us', 'In Progress', 'Canceled', {}), [], 'huỷ không cần điều kiện');
  assert.deepEqual(transitionMissing('epic', 'Not Started', 'In Progress', { name: 'E' }), ['Ngày bắt đầu', 'Deadline']);
  assert.deepEqual(transitionMissing('epic', 'In Progress', 'Completed', {}, { openItems: 1 }).length, 1);
  assert.deepEqual(transitionMissing('epic', 'On Hold', 'Completed', {}, { openItems: 0 }), []);
  assert.ok(transitionMissing('task', 'Backlog', 'Done', {}).includes('Task Point'), 'Task giữ quy tắc cũ');
});

test('V5.1 nhắc hạn User Story (hàm thuần): đúng người được giao, PM chỉ khi bật', () => {
  const users = [{ id: 1, name: 'PM A' }, { id: 2, name: 'NV Một' }, { id: 3, name: 'NV Hai' }];
  const today = '2030-03-10';
  const projects = [{ id: 'p1', name: 'P1', pm: 'PM A', members: ['NV Một', 'NV Hai'], stage: 'In Progress' }];
  const tasks = [{ id: 'us1', projectId: 'p1', tag: 'User Story', task: 'Gói dựng hình', assignee: 'NV Một', status: 'In Progress', deadline: add(today, 1) }];
  let m = dueReminders({ projects, tasks, users, cfg: {}, today });
  assert.deepEqual(m.get(2).map(i => i.kind + ':' + i.id), ['us:us1']);
  assert.deepEqual([...m.keys()], [2], 'V5.2 mặc định: chỉ người được giao, PM và thành viên khác không nhận');
  m = dueReminders({ projects, tasks, users, cfg: { notifyPM: true }, today });
  assert.ok(m.get(1), 'Admin bật notifyPM → PM nhận bản sao');
});

test('V5.1 máy chủ: Epic → US → Task, chặn chuyển US thiếu điều kiện, ẩn Brief, không báo khi Done, nhắc hạn US', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    const ids = { pm: await mk('pm.a', 'PM A', 'account_staff'), nv1: await mk('nv.mot', 'NV Một', 'production'), nv2: await mk('nv.hai', 'NV Hai', 'production'), lead: await mk('lead.sx', 'Lead SX', 'production_lead') };
    const pm = await login('pm.a'), nv1 = await login('nv.mot'), nv2 = await login('nv.hai'), lead = await login('lead.sx');
    const ops = (cookie, list) => req('/api/state/ops', { method: 'POST', cookie, body: { ops: list } });
    const D = '2030-03-10';
    const BRIEF = 'https://docs.google.com/document/d/brief-bi-mat';
    let r = await ops(admin, [{ key: 'projects', type: 'items', upserts: [
      { id: 'p1', code: 'P1', name: 'Dự án Một', pm: 'PM A', productionLead: 'Lead SX', members: ['NV Một', 'NV Hai'], stage: 'Not Started', category: 'Client', deadline: add(D, 30), brief: BRIEF, quotationDoc: 'https://docs.google.com/bao-gia' },
      { id: 'p2', code: 'P2', name: 'Dự án Hai', pm: 'PM A', members: [], stage: 'Not Started' }
    ] }]);
    assert.equal(r.status, 200, r.text);

    // ---- Epic → User Story → Task (PM tạo)
    r = await ops(pm, [{ key: 'pmEpics', type: 'items', upserts: [{ id: 'e1', projectId: 'p1', name: 'Dựng hình', status: 'Not Started' }, { id: 'e2', projectId: 'p2', name: 'Khác', status: 'Not Started' }] }]);
    assert.equal(r.status, 200, r.text);
    r = await ops(pm, [{ key: 'pmTasks', type: 'items', upserts: [
      { id: 'us1', code: 'TSK-1', projectId: 'p1', epicId: 'e1', task: 'Gói dựng hình', tag: 'User Story', assignee: 'NV Một', status: 'Backlog' },
      { id: 'us2', code: 'TSK-9', projectId: 'p2', epicId: 'e2', task: 'US dự án khác', tag: 'User Story', assignee: 'PM A', status: 'Backlog' }
    ] }]);
    assert.equal(r.status, 200, r.text);
    r = await ops(pm, [{ key: 'pmTasks', type: 'items', upserts: [
      { id: 't1', code: 'TSK-2', projectId: 'p1', parentId: 'us1', task: 'Model nhà A', tag: 'Task', assignee: 'NV Một', status: 'Backlog', point: 3, priority: 'Cao', sprintId: 'W2030-01', team: ['3D'], deadline: add(D, 2) },
      { id: 't2', code: 'TSK-3', projectId: 'p1', epicId: 'e1', task: 'Task cũ gắn thẳng Epic', tag: 'Task', assignee: 'NV Hai', status: 'Backlog' }
    ] }]);
    assert.equal(r.status, 200, r.text);
    let st = (await req('/api/state', { cookie: admin })).data.data;
    assert.equal(st.pmTasks.find(t => t.id === 't1').epicId, 'e1', 'Task con tự nhận Epic của User Story');
    r = await ops(pm, [{ key: 'pmTasks', type: 'items', upserts: [{ id: 't3', projectId: 'p1', parentId: 'us2', task: 'Sai US', tag: 'Task', status: 'Backlog' }] }]);
    assert.equal(r.status, 400, 'User Story cha phải cùng dự án'); assert.match(r.data.error, /User Story cha/);

    // ---- US thiếu Deadline không chuyển trạng thái được
    const us1 = st.pmTasks.find(t => t.id === 'us1');
    r = await ops(nv1, [{ key: 'pmTasks', type: 'items', upserts: [{ ...us1, status: 'Not Started' }] }]);
    assert.equal(r.status, 400); assert.match(r.data.error, /User Story.*Deadline/);
    r = await ops(pm, [{ key: 'pmTasks', type: 'items', upserts: [{ ...us1, deadline: add(D, 1) }] }]);
    assert.equal(r.status, 200, r.text);
    const us1b = { ...us1, deadline: add(D, 1) };
    r = await ops(nv1, [{ key: 'pmTasks', type: 'items', upserts: [{ ...us1b, status: 'In Progress' }] }]);
    assert.equal(r.status, 200, 'người phụ trách chuyển US khi đủ điều kiện: ' + r.text);
    st = (await req('/api/state', { cookie: admin })).data.data;
    const us1c = st.pmTasks.find(t => t.id === 'us1');
    r = await ops(nv1, [{ key: 'pmTasks', type: 'items', upserts: [{ ...us1c, status: 'Done' }] }]);
    assert.equal(r.status, 400, 'US chưa xong Task con'); assert.match(r.data.error, /Task con/);
    // Epic: thiếu ngày bắt đầu / deadline
    const e1 = st.pmEpics.find(e => e.id === 'e1');
    r = await ops(pm, [{ key: 'pmEpics', type: 'items', upserts: [{ ...e1, status: 'In Progress' }] }]);
    assert.equal(r.status, 400); assert.match(r.data.error, /Epic.*Ngày bắt đầu/);
    r = await ops(pm, [{ key: 'pmEpics', type: 'items', upserts: [{ ...e1, status: 'In Progress', begin: D, deadline: add(D, 20) }] }]);
    assert.equal(r.status, 200, r.text);

    // ---- Brief: sản xuất không nhận được, không xoá / sửa được
    for (const c of [nv1, lead]) {
      const s = (await req('/api/state', { cookie: c })).data.data;
      const p = s.projects.find(x => x.id === 'p1');
      assert.ok(p, 'sản xuất thấy dự án mình tham gia');
      assert.equal(p.brief, undefined, 'không có trường brief'); assert.equal(p.quotationDoc, undefined);
      assert.ok(!JSON.stringify(s).includes('brief-bi-mat'), 'không lộ link brief ở đâu trong dữ liệu');
    }
    assert.equal((await req('/api/pm51/me', { cookie: lead })).data.hideBrief, true);
    assert.equal((await req('/api/pm51/me', { cookie: pm })).data.hideBrief, false);
    const leadView = (await req('/api/state', { cookie: lead })).data.data.projects.find(x => x.id === 'p1');
    r = await ops(lead, [{ key: 'projects', type: 'items', upserts: [{ ...leadView, notes: 'Lead SX cập nhật' }] }]);
    assert.equal(r.status, 200, 'Lead sản xuất lưu dự án (không có brief): ' + r.text);
    r = await ops(lead, [{ key: 'projects', type: 'items', upserts: [{ ...leadView, notes: 'Lần 2', brief: 'https://ghi-de.example' }] }]);
    assert.equal(r.status, 200, r.text);
    let p1 = (await req('/api/state', { cookie: admin })).data.data.projects.find(x => x.id === 'p1');
    assert.equal(p1.brief, BRIEF, 'brief giữ nguyên'); assert.equal(p1.notes, 'Lần 2'); assert.ok(p1.quotationDoc);
    r = await ops(lead, [{ key: 'projects', type: 'set', value: (await req('/api/state', { cookie: lead })).data.data.projects }]);
    p1 = (await req('/api/state', { cookie: admin })).data.data.projects.find(x => x.id === 'p1');
    assert.equal(p1.brief, BRIEF, 'ghi đè cả danh sách vẫn giữ brief');
    assert.ok((await req('/api/state', { cookie: pm })).data.data.projects.find(x => x.id === 'p1').brief, 'PM vẫn thấy brief');

    // ---- Không thông báo khi Task / US hoàn thành
    // V5.4: thông báo hoàn thành giờ là sự kiện riêng "pm_done" theo mức từng người theo dõi (test/pm-v54.test.js);
    // ở đây chỉ kiểm tra không phát thông báo / đẩy nào KHÁC (không còn kiểu báo cả nhóm như ≤ V5.0).
    const inboxN = async c => (await req('/api/notifications', { cookie: c })).data.items.filter(n => n.event !== 'pm_done').length;
    const dry = () => { try { return fs.readFileSync(path.join(dataDir, 'push-dryrun.jsonl'), 'utf8').split('\n').filter(Boolean).filter(l => !/"event":"pm_done"/.test(l)).length; } catch { return 0; } };
    const before = { pm: await inboxN(pm), nv1: await inboxN(nv1), nv2: await inboxN(nv2), admin: await inboxN(admin), lead: await inboxN(lead), push: dry() };
    st = (await req('/api/state', { cookie: admin })).data.data;
    const t1 = st.pmTasks.find(t => t.id === 't1');
    r = await ops(nv1, [{ key: 'pmTasks', type: 'items', upserts: [{ ...t1, status: 'Done', result: 'https://drive/ket-qua', actualStart: D }] }]);
    assert.equal(r.status, 200, r.text);
    const us1d = (await req('/api/state', { cookie: admin })).data.data.pmTasks.find(t => t.id === 'us1');
    r = await ops(nv1, [{ key: 'pmTasks', type: 'items', upserts: [{ ...us1d, status: 'Done' }] }]);
    assert.equal(r.status, 200, 'US xong khi Task con đã xong: ' + r.text);
    await sleep(300);
    const after = { pm: await inboxN(pm), nv1: await inboxN(nv1), nv2: await inboxN(nv2), admin: await inboxN(admin), lead: await inboxN(lead), push: dry() };
    assert.deepEqual(after, before, 'không có thông báo / đẩy nào khi Task, US chuyển Hoàn thành');

    // ---- Nhắc hạn User Story qua máy chủ: đúng người phụ trách
    r = await ops(pm, [{ key: 'pmTasks', type: 'items', upserts: [{ id: 'us3', code: 'TSK-5', projectId: 'p1', epicId: 'e1', task: 'Gói hậu kỳ', tag: 'User Story', assignee: 'NV Hai', status: 'Backlog', deadline: add(D, 1) }] }]);
    assert.equal(r.status, 200, r.text);
    await req('/api/pm47/config', { method: 'PUT', cookie: admin, body: { reminders: { notifyPM: false } } });
    r = await req('/api/pm47/reminders/run', { method: 'POST', cookie: admin, body: { day: D, time: '23:00' } });
    assert.equal(r.status, 200, r.text);
    const got = Object.fromEntries(r.data.result.map(x => [x.userId, x.items.map(i => i.kind + ':' + i.id).sort()]));
    assert.deepEqual(got[ids.nv2], ['us:us3'], 'người phụ trách US nhận nhắc');
    assert.equal(got[ids.pm], undefined, 'PM không nhận khi tắt gửi PM');
    assert.equal(got[ids.lead], undefined, 'không gửi cả nhóm');
    assert.ok(!(got[ids.nv1] || []).includes('us:us3'));
    const n2 = (await req('/api/notifications', { cookie: nv2 })).data.items.find(n => /sắp đến hạn/.test(n.title));
    assert.ok(n2 && /User Story Gói hậu kỳ/.test(n2.body), 'nội dung ghi rõ User Story');
  } finally { child.kill(); }
});
