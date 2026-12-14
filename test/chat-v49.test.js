// V4.9 · Trò chuyện nội bộ: nhóm tự động (Toàn công ty, phòng ban, dự án khi Chốt), tin nhắn, chủ đề, @nhắc tên,
// #tag Task theo quyền, chúc mừng deal theo mẫu, thời gian thực (SSE), hồ sơ & ảnh đại diện
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-chat49-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', ...(process.env.CHAT_NO_FTS ? { CHAT_NO_FTS: '1' } : {}) };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body, raw, type } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(raw ? { 'Content-Type': type || 'application/octet-stream' } : {}) }, body: raw || (body ? JSON.stringify(body) : undefined) });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}
const until = async (fn, ms = 3000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await fn(); if (v) return v; await sleep(80); } return v; };

test('V4.9 hàm thuần: bỏ dấu tìm kiếm, mẫu tin chúc mừng ẩn giá trị', async () => {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-chat49u-'));
  const { fold, renderTemplate, plain } = await import('../server/chat.js?unit');
  assert.equal(fold('Mặt đứng ĐỦ'), 'mat dung du');
  assert.equal(plain('Chào @[An Nguyễn](u:3) xem #[Dựng hình](task:t1)'), 'Chào @An Nguyễn xem #Dựng hình');
  const d = { id: 9, name: 'Tour 360 Vạn Xuân', customer: 'Vạn Xuân Group', sales: 'Sales B', service: 'Tour 360', price: 350000000, closedAt: '2026-10-21T03:00:00Z', status: 'Chốt' };
  const users = [{ id: 7, name: 'Sales B', username: 'sales.b' }];
  const hidden = renderTemplate('🎉 {sales} chốt {ten_deal}\nGiá trị: {gia_tri}\nKhách: {khach_hang} · tháng {thang}', d, { users, cfg: { hideValue: true }, deals: [d], projects: [] });
  assert.equal(hidden, '🎉 @[Sales B](u:7) chốt Tour 360 Vạn Xuân\nKhách: Vạn Xuân Group · tháng 10/2026', 'dòng "Giá trị:" bị bỏ khi ẩn giá trị');
  const shown = renderTemplate('{gia_tri} / {gia_tri_lam_tron} · deal thứ {so_deal_thang}', d, { users, cfg: { hideValue: false }, deals: [d], projects: [] });
  assert.equal(shown, '350.000.000 đ / ~350 triệu · deal thứ 1');
});

test('V4.9 máy chủ: nhóm tự động, nhắn tin, quyền, chúc mừng, SSE', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let errs = ''; child.stderr.on('data', b => errs += b);
  const ctrl = new AbortController();
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + errs); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role, extra = {}) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456', ...extra } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    const ids = { pm: await mk('pm.a', 'PM A', 'account_staff'), sales: await mk('sales.b', 'Sales B', 'sales'), nv: await mk('nv.mot', 'NV Một', 'production', { prodTeam: '3D' }), out: await mk('nv.ngoai', 'NV Ngoài', 'production', { prodTeam: '3D' }) };
    await req('/api/chat/admin/sync', { method: 'POST', cookie: admin });
    const pm = await login('pm.a'), sales = await login('sales.b'), nv = await login('nv.mot'), out = await login('nv.ngoai');

    // ---- nhóm Toàn công ty & phòng ban tự đồng bộ
    let r = await req('/api/chat/bootstrap', { cookie: nv });
    assert.equal(r.status, 200, r.text);
    const company = r.data.channels.find(c => c.refType === 'company');
    assert.ok(company, 'có nhóm Toàn công ty');
    assert.equal(company.memberCount, 5, 'mọi tài khoản đang hoạt động');
    assert.ok(company.pinned, 'ghim sẵn');
    assert.ok(r.data.channels.find(c => c.refType === 'dept' && c.refId === 'production'), 'nhóm Phòng Sản xuất');
    assert.ok(r.data.channels.find(c => c.refType === 'team' && c.name === 'Team 3D'), 'nhóm Team 3D theo team sản xuất');
    assert.equal(r.data.people.length, 5);
    assert.equal((await req(`/api/chat/channels/${company.id}/leave`, { method: 'POST', cookie: nv })).status, 400, 'không rời nhóm tự đồng bộ');

    // ---- thời gian thực: NV Ngoài mở SSE
    const events = [];
    const sse = await fetch(baseUrl + '/api/chat/stream', { headers: { Cookie: out }, signal: ctrl.signal });
    assert.equal(sse.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    assert.equal(sse.headers.get('x-accel-buffering'), 'no');
    (async () => { const rd = sse.body.getReader(), dec = new TextDecoder(); let buf = ''; try { for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const blk = buf.slice(0, i); buf = buf.slice(i + 2); const ev = /event: (.+)/.exec(blk)?.[1], data = /data: (.+)/.exec(blk)?.[1]; if (ev) events.push({ ev, data: data ? JSON.parse(data) : null }); } } } catch {} })();
    await until(() => events.some(e => e.ev === 'hello'));

    // ---- gửi tin có @nhắc tên, chủ đề
    r = await req(`/api/chat/channels/${company.id}/messages`, { method: 'POST', cookie: nv, body: { text: `Chào cả nhà, @[NV Ngoài](u:${ids.out}) kiểm tra mặt đứng giúp nhé` } });
    assert.equal(r.status, 200, r.text);
    const m1 = r.data.message;
    assert.deepEqual(m1.mentions, [ids.out]);
    assert.ok(await until(() => events.some(e => e.ev === 'msg' && e.data.id === m1.id)), 'SSE nhận tin mới ngay');
    r = await req('/api/chat/channels', { cookie: out });
    const c2 = r.data.channels.find(c => c.id === company.id);
    assert.equal(c2.unread, 1); assert.equal(c2.mentions, 1);
    r = await req(`/api/chat/channels/${company.id}/messages`, { method: 'POST', cookie: out, body: { text: 'Dạ em xem rồi ạ', threadId: m1.id } });
    assert.equal(r.status, 200);
    r = await req(`/api/chat/messages/${m1.id}/thread`, { cookie: nv });
    assert.equal(r.data.root.replyCount, 1); assert.equal(r.data.replies.length, 1);
    r = await req(`/api/chat/channels/${company.id}/messages`, { cookie: nv });
    assert.equal(r.data.messages.filter(m => !m.kind || m.kind === 'text').length, 1, 'trả lời chủ đề không hiện ở khung chính');
    r = await req('/api/chat/threads', { cookie: nv });
    assert.equal(r.data.threads[0].unread, 1, 'người viết tin gốc theo dõi chủ đề');
    await req(`/api/chat/channels/${company.id}/read`, { method: 'POST', cookie: out, body: {} });
    r = await req('/api/chat/channels', { cookie: out });
    assert.equal(r.data.channels.find(c => c.id === company.id).mentions, 0);

    // ---- tìm kiếm không dấu, cảm xúc, sửa, thu hồi
    r = await req('/api/chat/search?q=mat%20dung', { cookie: out });
    assert.equal(r.data.results.length, 1, 'gõ "mat dung" ra "mặt đứng"');
    r = await req(`/api/chat/messages/${m1.id}/react`, { method: 'POST', cookie: out, body: { emoji: '👍' } });
    assert.deepEqual(r.data.message.reactions['👍'], [ids.out]);
    assert.equal((await req(`/api/chat/messages/${m1.id}`, { method: 'PATCH', cookie: out, body: { text: 'sửa trộm' } })).status, 403);
    r = await req(`/api/chat/messages/${m1.id}`, { method: 'PATCH', cookie: nv, body: { text: 'Chào cả nhà (đã sửa)' } });
    assert.ok(r.data.message.editedAt);
    // XSS: máy chủ lưu nguyên văn, giao diện tự escape – kiểm tra không có HTML nào được "làm sạch nửa vời"
    r = await req(`/api/chat/channels/${company.id}/messages`, { method: 'POST', cookie: nv, body: { text: '<img src=x onerror=alert(1)>' } });
    assert.equal(r.data.message.text, '<img src=x onerror=alert(1)>');
    assert.equal((await req(`/api/chat/messages/${r.data.message.id}`, { method: 'DELETE', cookie: out })).status, 403, 'không thu hồi tin người khác');
    r = await req(`/api/chat/messages/${r.data.message.id}`, { method: 'DELETE', cookie: nv });
    assert.ok(r.data.message.deletedAt); assert.equal(r.data.message.text, '');

    // ---- chế độ chỉ quản trị đăng tin cho nhóm Toàn công ty
    r = await req('/api/chat/config', { method: 'PUT', cookie: admin, body: { company: { postMode: 'admins' } } });
    assert.equal(r.status, 200);
    assert.equal((await req(`/api/chat/channels/${company.id}/messages`, { method: 'POST', cookie: nv, body: { text: 'thử' } })).status, 403);
    assert.equal((await req(`/api/chat/channels/${company.id}/messages`, { method: 'POST', cookie: nv, body: { text: 'trả lời chủ đề vẫn được', threadId: m1.id } })).status, 200);
    assert.equal((await req(`/api/chat/channels/${company.id}/messages`, { method: 'POST', cookie: admin, body: { text: 'Thông báo nghỉ lễ' } })).status, 200);
    await req('/api/chat/config', { method: 'PUT', cookie: admin, body: { company: { postMode: 'all' } } });

    // ---- chat riêng & nhóm tự tạo, người ngoài không đọc được
    r = await req('/api/chat/dm', { method: 'POST', cookie: nv, body: { userId: ids.pm } });
    const dm = r.data.channel;
    assert.equal(dm.kind, 'dm'); assert.equal(dm.dmUserId, ids.pm);
    assert.equal((await req('/api/chat/dm', { method: 'POST', cookie: pm, body: { userId: ids.nv } })).data.channel.id, dm.id, 'cùng 1 cuộc trò chuyện');
    await req(`/api/chat/channels/${dm.id}/messages`, { method: 'POST', cookie: nv, body: { text: 'riêng tư' } });
    assert.equal((await req(`/api/chat/channels/${dm.id}/messages`, { cookie: out })).status, 403);
    assert.equal((await req(`/api/chat/channels/${dm.id}/messages`, { cookie: admin })).status, 403, 'Admin cũng không đọc chat riêng');
    r = await req('/api/chat/channels', { method: 'POST', cookie: sales, body: { name: 'Leaders & Accounts', memberIds: [ids.pm], category: 'work' } });
    assert.equal(r.status, 200, r.text);
    const grp = r.data.channel; assert.equal(grp.role, 'owner'); assert.equal(grp.memberCount, 2);
    assert.equal((await req(`/api/chat/channels/${grp.id}/members`, { method: 'POST', cookie: pm, body: { remove: [ids.sales] } })).status, 403, 'thành viên thường không mời người khác ra');
    await req('/api/chat/config', { method: 'PUT', cookie: admin, body: { createGroup: 'managers' } });
    assert.equal((await req('/api/chat/channels', { method: 'POST', cookie: nv, body: { name: 'x', memberIds: [ids.out] } })).status, 403);
    await req('/api/chat/config', { method: 'PUT', cookie: admin, body: { createGroup: 'all' } });

    // ---- deal Chốt → nhóm dự án (PM làm trưởng nhóm) + tin chúc mừng ẩn giá trị
    const ops = (cookie, list) => req('/api/state/ops', { method: 'POST', cookie, body: { ops: list } });
    r = await ops(admin, [{ key: 'deals', type: 'items', upserts: [{ id: 501, name: 'Tour 360 Vạn Xuân', customer: 'Vạn Xuân Group', sales: 'Sales B', account: 'PM A', status: 'Báo giá', price: 350000000, service: 'Tour 360' }] }]);
    assert.equal(r.status, 200, r.text);
    r = await ops(admin, [{ key: 'deals', type: 'items', upserts: [{ id: 501, name: 'Tour 360 Vạn Xuân', customer: 'Vạn Xuân Group', sales: 'Sales B', account: 'PM A', status: 'Chốt', price: 350000000, service: 'Tour 360' }] }]);
    assert.equal(r.status, 200, r.text);
    const proj = await until(async () => (await req('/api/chat/channels', { cookie: pm })).data.channels.find(c => c.kind === 'project'));
    assert.ok(proj, 'tự tạo nhóm dự án khi Chốt');
    assert.equal(proj.role, 'owner', 'PM là trưởng nhóm');
    assert.equal(proj.name, 'Tour 360 Vạn Xuân');
    assert.ok((await req('/api/chat/channels', { cookie: sales })).data.channels.some(c => c.id === proj.id), 'Sales vào nhóm');
    assert.ok(!(await req('/api/chat/channels', { cookie: out })).data.channels.some(c => c.id === proj.id), 'người ngoài dự án không ở trong nhóm');
    const cel = await until(async () => (await req(`/api/chat/channels/${company.id}/messages`, { cookie: out })).data.messages.find(m => m.kind === 'celebrate'));
    assert.ok(cel, 'tin chúc mừng ở nhóm Toàn công ty');
    assert.match(cel.text, new RegExp(`CHÚC MỪNG @\\[Sales B\\]\\(u:${ids.sales}\\)`));
    assert.ok(!/350/.test(cel.text), 'mặc định ẩn giá trị deal');
    // đổi trạng thái qua lại không chúc mừng lần 2
    await ops(admin, [{ key: 'deals', type: 'items', upserts: [{ id: 501, name: 'Tour 360 Vạn Xuân', customer: 'Vạn Xuân Group', sales: 'Sales B', account: 'PM A', status: 'Báo giá', price: 350000000 }] }]);
    await ops(admin, [{ key: 'deals', type: 'items', upserts: [{ id: 501, name: 'Tour 360 Vạn Xuân', customer: 'Vạn Xuân Group', sales: 'Sales B', account: 'PM A', status: 'Chốt', price: 350000000 }] }]);
    await sleep(300);
    assert.equal((await req(`/api/chat/channels/${company.id}/messages`, { cookie: out })).data.messages.filter(m => m.kind === 'celebrate').length, 1);

    // ---- deal Chốt thứ 2 có hợp đồng nháp + dự án + nhóm riêng (sửa lỗi luồng tự động: trước đây dùng lại của deal đầu tiên)
    await ops(admin, [{ key: 'deals', type: 'items', upserts: [{ id: 502, name: 'Chụp ảnh Pearl 5', customer: 'SSG', sales: 'Sales B', account: 'PM A', status: 'Báo giá', price: 90000000 }] }]);
    await ops(admin, [{ key: 'deals', type: 'items', upserts: [{ id: 502, name: 'Chụp ảnh Pearl 5', customer: 'SSG', sales: 'Sales B', account: 'PM A', status: 'Chốt', price: 90000000 }] }]);
    const st2 = (await req('/api/state', { cookie: admin })).data.data;
    assert.ok(st2.contracts.some(c => String(c.dealId) === '502'), 'deal thứ 2 có hợp đồng nháp riêng');
    assert.ok(st2.projects.some(p => String(p.dealId) === '502'), 'deal thứ 2 có dự án riêng');
    assert.ok(await until(async () => (await req('/api/chat/channels', { cookie: pm })).data.channels.some(c => c.kind === 'project' && c.name === 'Chụp ảnh Pearl 5')), 'nhóm dự án cho deal thứ 2');

    // ---- task dự án: giao NV Một → tự vào nhóm; #tag theo quyền; hoàn thành → KHÔNG đăng tin hệ thống (V5.1)
    const pid = proj.projectId;
    r = await ops(pm, [{ key: 'pmTasks', type: 'items', upserts: [{ id: 'tsk_a1', code: 'TSK-1', projectId: pid, task: 'Dựng hình mặt đứng', tag: 'Task', status: 'Backlog', assignee: 'NV Một', point: 3 }] }]);
    assert.equal(r.status, 200, r.text);
    assert.ok(await until(async () => (await req('/api/chat/channels', { cookie: nv })).data.channels.some(c => c.id === proj.id)), 'người được giao task tự vào nhóm');
    r = await req('/api/chat/refs?r=task:tsk_a1,project:' + pid, { cookie: nv });
    assert.equal(r.data.refs[0].title, 'Dựng hình mặt đứng', JSON.stringify(r.data)); assert.ok(r.data.refs[1].hidden || r.data.refs[1].title, 'dự án theo phạm vi Dự án của CRM');
    assert.equal((await req('/api/chat/refs?r=project:' + pid, { cookie: pm })).data.refs[0].title, 'Tour 360 Vạn Xuân');
    r = await req('/api/chat/refs?r=task:tsk_a1', { cookie: out });
    assert.ok(r.data.refs[0].hidden, 'người không có quyền chỉ thấy "Task riêng tư"');
    assert.ok(!JSON.stringify(r.data).includes('Dựng hình'));
    r = await req('/api/chat/ref-search?q=dung%20hinh&channel=' + proj.id, { cookie: nv });
    assert.equal(r.data.items[0].id, 'tsk_a1');
    r = await req(`/api/chat/channels/${proj.id}/messages`, { method: 'POST', cookie: pm, body: { text: `Em làm #[Dựng hình mặt đứng](task:tsk_a1) trước nhé @[NV Một](u:${ids.nv})` } });
    assert.deepEqual(r.data.message.refs, [{ type: 'task', id: 'tsk_a1' }]);
    // tạo task từ tin nhắn
    r = await req(`/api/chat/messages/${r.data.message.id}/task`, { method: 'POST', cookie: pm, body: { task: 'Gửi khách duyệt mặt đứng', assignee: 'NV Một' } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.task.projectId, pid);
    const T = r.data.task;
    const ep = await ops(pm, [{ key: 'pmEpics', type: 'items', upserts: [{ id: 'ep1', projectId: pid, name: 'Dựng hình', status: 'In Progress' }] }]);
    assert.equal(ep.status, 200, ep.text);
    const full = { ...T, epicId: 'ep1', point: 3, sprintId: 'W2026-19', team: ['3D'], deadline: '2026-10-25' };
    assert.equal((await ops(pm, [{ key: 'pmTasks', type: 'items', upserts: [{ ...full, status: 'Not Started' }] }])).status, 200);
    const st = await ops(nv, [{ key: 'pmTasks', type: 'items', upserts: [{ ...full, status: 'Done', result: 'ok', resultLink: 'https://drive.google.com/x', actualStart: '2026-10-21', actualFinish: '2026-10-21' }] }]);
    assert.equal(st.status, 200, st.text); {
      // V5.1: không còn tin hệ thống "Task … đã hoàn thành!" / "Task … giao cho …" (xem test/chat-v51.test.js)
      await sleep(300);
      assert.ok(!(await req(`/api/chat/channels/${proj.id}/messages`, { cookie: pm })).data.messages.some(m => m.kind === 'system' && /đã hoàn thành!|giao cho/.test(m.text)), 'không đăng tin Task hoàn thành / giao việc');
    }

    // ---- tệp: chỉ thành viên nhóm mở được
    r = await req('/api/files?ref=chat&name=' + encodeURIComponent('mat-dung.png'), { method: 'POST', cookie: pm, raw: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex') });
    assert.equal(r.status, 200, r.text);
    const fid = r.data.file.id;
    r = await req(`/api/chat/channels/${proj.id}/messages`, { method: 'POST', cookie: pm, body: { text: '', files: [fid] } });
    assert.equal(r.data.message.files[0].id, fid);
    assert.equal((await req('/api/files/' + fid, { cookie: nv })).status, 200);
    assert.equal((await req('/api/files/' + fid, { cookie: out })).status, 404);
    r = await req(`/api/chat/channels/${proj.id}/files`, { cookie: sales });
    assert.equal(r.data.files.length, 1);

    // ---- hồ sơ & ảnh đại diện
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([20, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(12)]);
    r = await req('/api/profile/avatar', { method: 'POST', cookie: nv, raw: webp, type: 'image/webp' });
    assert.equal(r.status, 200, r.text); assert.match(r.data.avatar, /^[0-9a-f]{10}\.webp$/);
    assert.equal((await req('/api/profile/avatar', { method: 'POST', cookie: nv, raw: Buffer.from('<svg onload=alert(1)>'), type: 'image/svg+xml' })).status, 400, 'chặn SVG / file giả ảnh');
    const av = await fetch(`${baseUrl}/api/avatar/${ids.nv}?v=${r.data.avatar}`, { headers: { Cookie: out } });
    assert.equal(av.status, 200); assert.match(av.headers.get('cache-control'), /immutable/);
    r = await req('/api/profile', { method: 'PUT', cookie: nv, body: { statusText: 'Work Smart Not Hard', presence: 'meeting' } });
    assert.equal(r.data.profile.statusText, 'Work Smart Not Hard');
    r = await req('/api/chat/bootstrap', { cookie: out });
    const p = r.data.people.find(x => x.id === ids.nv);
    assert.equal(p.statusText, 'Work Smart Not Hard'); assert.ok(p.avatar);
    await req('/api/profile/config', { method: 'PUT', cookie: admin, body: { lockAvatar: true } });
    assert.equal((await req('/api/profile/avatar', { method: 'POST', cookie: nv, raw: webp, type: 'image/webp' })).status, 403, 'Admin khoá đổi ảnh');

    // ---- V5.0: thẻ phân loại riêng từng người & link đã gửi
    r = await req('/api/chat/labels', { cookie: pm });
    assert.ok(r.data.labels.some(l => l.name === 'Khách hàng'));
    r = await req('/api/chat/labels', { method: 'PUT', cookie: pm, body: { labels: [...r.data.labels, { name: 'Vạn Xuân', color: '#2563eb' }] } });
    const vx = r.data.labels.find(l => l.name === 'Vạn Xuân');
    assert.ok(vx && vx.id);
    assert.equal((await req(`/api/chat/channels/${proj.id}/labels`, { method: 'POST', cookie: pm, body: { labels: [vx.id, 'kh', 'khong-co'] } })).data.labels.length, 2);
    assert.deepEqual((await req('/api/chat/channels', { cookie: pm })).data.channels.find(c => c.id === proj.id).labels, [vx.id, 'kh']);
    assert.deepEqual((await req('/api/chat/channels', { cookie: sales })).data.channels.find(c => c.id === proj.id).labels, [], 'thẻ là của riêng từng người');
    await req(`/api/chat/channels/${proj.id}/messages`, { method: 'POST', cookie: pm, body: { text: 'Board: https://miro.com/app/board/abc= và https://drive.google.com/x.' } });
    r = await req(`/api/chat/channels/${proj.id}/links`, { cookie: sales });
    assert.deepEqual(r.data.links.slice(0, 2).map(l => l.host).sort(), ['drive.google.com', 'miro.com']);
    assert.ok(!r.data.links.some(l => l.url.endsWith('.')), 'bỏ dấu chấm cuối câu');
    assert.equal((await req(`/api/chat/channels/${proj.id}/links`, { cookie: out })).status, 403);

    // ---- quản trị: mẫu tin, xem trước, danh sách nhóm
    r = await req('/api/chat/config/preview', { method: 'POST', cookie: admin, body: { text: '{sales} · {gia_tri_lam_tron}', hideValue: false } });
    assert.match(r.data.text, /~\d+ triệu/);
    assert.equal((await req('/api/chat/config', { cookie: nv })).status, 403);
    r = await req('/api/chat/admin/channels', { cookie: admin });
    assert.ok(r.data.channels.length >= 4); assert.ok(!r.data.channels.some(c => c.kind === 'dm'), 'danh sách quản trị không có chat riêng');
    assert.ok(!errs.includes('[chat]'), errs);
  } finally { ctrl.abort(); child.kill(); }
});
