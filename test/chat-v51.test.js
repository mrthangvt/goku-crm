// V5.1 · Trò chuyện: sticker (máy chủ chỉ nhận mã thuộc bộ sticker, xem trước "[Sticker]", tìm kiếm), bỏ tin hệ thống
// "Task … đã hoàn thành!" / "Task … giao cho …" trong nhóm dự án (giữ tin chuyển giai đoạn), cấu hình cũ tương thích
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-chat51-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}
const until = async (fn, ms = 3000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await fn(); if (v) return v; await sleep(80); } return v; };

test('V5.1 bộ sticker giao diện khớp danh sách máy chủ', async () => {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-chat51u-'));
  const { STICKERS, DEFAULTS } = await import('../server/chat.js?v51unit');
  const ui = fs.readFileSync(path.join(root, 'public/assets/js/v49/chat.js'), 'utf8');
  const block = ui.slice(ui.indexOf('var STK_DEF = ['), ui.indexOf('var STK = {};'));
  const codes = [...block.matchAll(/\['([a-z0-9-]+)', '([^']+)'/g)].map(m => m[1]);
  assert.ok(codes.length >= 16 && codes.length <= 24, 'khoảng 16–24 sticker: ' + codes.length);
  assert.deepEqual(codes.slice().sort(), Object.keys(STICKERS).sort(), 'mã sticker giao diện = máy chủ');
  for (const k of ['ok', 'cam-on', 'tuyet-voi', 'dang-lam', 'chot-deal', 'gap', 'da-gui', 'hop-nhe', 'chuc-mung']) assert.ok(STICKERS[k], k);
  assert.deepEqual(Object.keys(DEFAULTS.system).sort(), ['contractSigned', 'stageChange'], 'bỏ cấu hình taskDone / taskAssigned');
  assert.ok(!/taskDone|taskAssigned/.test(ui), 'giao diện Cài đặt không còn ô Task hoàn thành / được giao');
});

test('V5.1 máy chủ: sticker an toàn, không tin hệ thống Task hoàn thành / giao việc', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let errs = ''; child.stderr.on('data', b => errs += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + errs); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role, extra = {}) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456', ...extra } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    const ids = { pm: await mk('pm.a', 'PM A', 'account_staff'), sales: await mk('sales.b', 'Sales B', 'sales'), nv: await mk('nv.mot', 'NV Một', 'production', { prodTeam: '3D' }) };
    await req('/api/chat/admin/sync', { method: 'POST', cookie: admin });
    const pm = await login('pm.a'), sales = await login('sales.b'), nv = await login('nv.mot');

    // ---- bootstrap trả danh sách mã sticker
    let r = await req('/api/chat/bootstrap', { cookie: nv });
    assert.ok(r.data.stickers.includes('ok') && r.data.stickers.includes('chot-deal'));
    const company = r.data.channels.find(c => c.refType === 'company');

    // ---- gửi sticker trong chat riêng
    const dm = (await req('/api/chat/dm', { method: 'POST', cookie: nv, body: { userId: ids.pm } })).data.channel;
    r = await req(`/api/chat/channels/${dm.id}/messages`, { method: 'POST', cookie: nv, body: { sticker: 'cam-on', text: '<b>chèn chữ</b>', files: ['x'] } });
    assert.equal(r.status, 200, r.text);
    const st = r.data.message;
    assert.equal(st.kind, 'sticker'); assert.deepEqual(st.meta, { sticker: 'cam-on' }); assert.equal(st.text, '', 'sticker không kèm chữ'); assert.deepEqual(st.files, []);
    for (const bad of ['khong-co', '__proto__', 'constructor', 'toString', '<svg onload=alert(1)>', 123]) {
      assert.equal((await req(`/api/chat/channels/${dm.id}/messages`, { method: 'POST', cookie: nv, body: { sticker: bad } })).status, 400, 'từ chối mã sticker ' + bad);
    }
    // không tự đặt kind / meta qua API
    r = await req(`/api/chat/channels/${dm.id}/messages`, { method: 'POST', cookie: nv, body: { text: 'giả', kind: 'sticker', meta: { sticker: 'ok' } } });
    assert.equal(r.data.message.kind, 'text'); assert.deepEqual(r.data.message.meta, {});
    r = await req(`/api/chat/channels/${dm.id}/messages`, { method: 'POST', cookie: nv, body: { text: 'chúc mừng giả', kind: 'celebrate' } });
    assert.equal(r.data.message.kind, 'text');
    // người ngoài không gửi sticker vào chat riêng của người khác
    assert.equal((await req(`/api/chat/channels/${dm.id}/messages`, { method: 'POST', cookie: sales, body: { sticker: 'ok' } })).status, 403);
    // xem trước danh sách: "[Sticker]"
    await req(`/api/chat/channels/${dm.id}/messages`, { method: 'POST', cookie: pm, body: { sticker: 'ok' } });
    r = await req('/api/chat/channels', { cookie: nv });
    const d2 = r.data.channels.find(c => c.id === dm.id);
    assert.equal(d2.last.text, '[Sticker]'); assert.equal(d2.last.kind, 'sticker'); assert.equal(d2.unread, 1);
    // tìm kiếm theo tên sticker (không dấu)
    r = await req('/api/chat/search?q=cam%20on', { cookie: pm });
    assert.ok(r.data.results.some(m => m.id === st.id), 'tìm "cam on" ra sticker Cảm ơn');
    // không sửa được sticker; thu hồi được
    assert.equal((await req(`/api/chat/messages/${st.id}`, { method: 'PATCH', cookie: nv, body: { text: 'sửa' } })).status, 400);
    // sticker trong chủ đề: tin gốc là sticker → trích dẫn hiện "[Sticker]"
    r = await req(`/api/chat/channels/${company.id}/messages`, { method: 'POST', cookie: nv, body: { sticker: 'chuc-mung' } });
    const root2 = r.data.message;
    r = await req(`/api/chat/channels/${company.id}/messages`, { method: 'POST', cookie: pm, body: { sticker: 'tuyet-voi', threadId: root2.id, alsoChannel: true } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.message.threadId, root2.id); assert.equal(r.data.message.root.text, '[Sticker]');
    r = await req(`/api/chat/messages/${root2.id}/react`, { method: 'POST', cookie: pm, body: { emoji: '❤️' } });
    assert.deepEqual(r.data.message.reactions['❤️'], [ids.pm], 'thả cảm xúc lên sticker');
    r = await req(`/api/chat/messages/${st.id}`, { method: 'DELETE', cookie: nv });
    assert.ok(r.data.message.deletedAt);

    // ---- cấu hình: khoá cũ taskDone / taskAssigned bị bỏ qua, các khoá khác giữ nguyên
    r = await req('/api/chat/config', { method: 'PUT', cookie: admin, body: { system: { taskDone: true, taskAssigned: true, stageChange: true, contractSigned: true } } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(Object.keys(r.data.config.system).sort(), ['contractSigned', 'stageChange']);
    assert.ok(!('taskDone' in (await req('/api/chat/config', { cookie: admin })).data.config.system));

    // ---- deal Chốt → nhóm dự án; giao task + hoàn thành → KHÔNG có tin hệ thống; chuyển giai đoạn → vẫn có
    const ops = (cookie, list) => req('/api/state/ops', { method: 'POST', cookie, body: { ops: list } });
    const deal = { id: 701, name: 'Tour 360 Sunshine', customer: 'Sunshine', sales: 'Sales B', account: 'PM A', status: 'Báo giá', price: 120000000, service: 'Tour 360' };
    assert.equal((await ops(admin, [{ key: 'deals', type: 'items', upserts: [deal] }])).status, 200);
    assert.equal((await ops(admin, [{ key: 'deals', type: 'items', upserts: [{ ...deal, status: 'Chốt' }] }])).status, 200);
    const proj = await until(async () => (await req('/api/chat/channels', { cookie: pm })).data.channels.find(c => c.kind === 'project'));
    assert.ok(proj, 'tạo nhóm dự án khi Chốt');
    const pid = proj.projectId;
    await ops(pm, [{ key: 'pmEpics', type: 'items', upserts: [{ id: 'ep51', projectId: pid, name: 'Dựng hình', status: 'In Progress' }] }]);
    const task = { id: 'tsk_51a', code: 'TSK-51', projectId: pid, epicId: 'ep51', task: 'Dựng tour sảnh', tag: 'Task', priority: 'Cao', status: 'Not Started', assignee: 'NV Một', point: 3, sprintId: 'W2026-43', team: ['3D'], deadline: '2026-10-30' };
    const us = { id: 'us_51a', code: 'US-51', projectId: pid, epicId: 'ep51', task: 'Khách xem tour sảnh', tag: 'User Story', priority: 'Cao', status: 'Not Started', assignee: 'NV Một', point: 5, sprintId: 'W2026-43', team: ['3D'], deadline: '2026-10-30' };
    r = await ops(pm, [{ key: 'pmTasks', type: 'items', upserts: [task, us] }]);
    assert.equal(r.status, 200, r.text);
    assert.ok(await until(async () => (await req('/api/chat/channels', { cookie: nv })).data.channels.some(c => c.id === proj.id)), 'người được giao vẫn tự vào nhóm');
    const done = { status: 'Done', result: 'ok', resultLink: 'https://drive.google.com/x', actualStart: '2026-10-21', actualFinish: '2026-10-22' };
    r = await ops(nv, [{ key: 'pmTasks', type: 'items', upserts: [{ ...task, ...done }, { ...us, ...done }] }]);
    assert.equal(r.status, 200, r.text);
    // đổi người làm → trước đây có tin "giao cho"
    await ops(pm, [{ key: 'pmTasks', type: 'items', upserts: [{ ...task, id: 'tsk_51b', code: 'TSK-52', status: 'Backlog', assignee: 'Sales B' }] }]);
    const pr = (await req('/api/state', { cookie: admin })).data.data.projects.find(p => String(p.id) === String(pid));
    r = await ops(admin, [{ key: 'projects', type: 'items', upserts: [{ ...pr, stage: 'In Progress', productionLead: 'NV Một', members: ['NV Một'], drive: 'https://drive.google.com/drive/folders/x', deadline: '2026-12-01' }] }]);
    assert.equal(r.status, 200, r.text);
    const stageMsg = await until(async () => (await req(`/api/chat/channels/${proj.id}/messages`, { cookie: pm })).data.messages.find(m => m.kind === 'system' && /chuyển giai đoạn/.test(m.text)));
    assert.ok(stageMsg, 'vẫn giữ tin "Dự án chuyển giai đoạn"');
    const msgs = (await req(`/api/chat/channels/${proj.id}/messages?limit=100`, { cookie: pm })).data.messages;
    assert.ok(!msgs.some(m => /đã hoàn thành!|giao cho/.test(m.text)), 'không có tin Task / US hoàn thành hay giao việc: ' + msgs.map(m => m.text).join(' | '));
    assert.ok(!errs.includes('[chat]'), errs);
  } finally { child.kill(); }
});
