// V4.7 · Zalo OA: tin nhắn lưu bảng SQL, lấy tên khách, gửi tin tư vấn thật, dịch lỗi, phân quyền, chuyển dữ liệu cũ
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-zalo47-'));
const port = 35000 + Math.floor(Math.random() * 15000), mport = port + 1;
const baseUrl = `http://127.0.0.1:${port}`, mock = `http://127.0.0.1:${mport}`;
const APP_ID = '1234567890', OA_SECRET = 'oa-secret-test-key';
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', LARK_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0',
  ZALO_APP_ID: APP_ID, ZALO_APP_SECRET: 'app-secret-123456', ZALO_OA_SECRET: OA_SECRET, ZALO_OA_ID: '5550001', ZALO_REFRESH_TOKEN: 'rt-0', ZALO_VERIFY_SIGNATURE: '1',
  ZALO_API_BASE: mock, ZALO_OAUTH_BASE: mock, ZALO_PROFILE_RETRY_MS: '0', ZALO_SWEEP_MS: '400' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body, headers = {}, raw } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body || raw ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: raw ?? (body ? JSON.stringify(body) : undefined) });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

// ---- máy chủ Zalo giả lập
const calls = [];
let sendMode = 'ok', tokenN = 0;
const profiles = { u1001: { display_name: 'Nguyễn Văn Khách', avatar: 'https://s120.avatar.talk.zdn.vn/a.jpg', user_is_follower: true, shared_info: { phone: '0901234567' } } };
const zaloMock = http.createServer((rq, rs) => {
  let b = ''; rq.on('data', c => b += c); rq.on('end', () => {
    const u = new URL(rq.url, mock);
    calls.push({ method: rq.method, path: u.pathname, query: Object.fromEntries(u.searchParams), headers: rq.headers, body: b });
    const send = j => { rs.setHeader('content-type', 'application/json'); rs.end(JSON.stringify(j)); };
    if (u.pathname === '/v4/oa/access_token') { tokenN++; return send({ access_token: 'at-' + tokenN, refresh_token: 'rt-' + tokenN, expires_in: '90000' }); }
    if (rq.headers.access_token !== 'at-' + tokenN) return send({ error: -216, message: 'Access token is invalid' });
    if (u.pathname === '/v3.0/oa/user/detail') {
      const d = JSON.parse(u.searchParams.get('data') || '{}');
      const p = profiles[d.user_id];
      return send(p ? { error: 0, message: 'Success', data: { user_id: d.user_id, ...p } } : { error: -213, message: 'User has not followed OA' });
    }
    if (u.pathname === '/v3.0/oa/message/cs') {
      if (sendMode === 'window') return send({ error: -230, message: 'User has not interacted with the OA in the past 7 days' });
      if (sendMode === 'expired') { sendMode = 'ok'; tokenN += 100; return send({ error: -216, message: 'Access token is invalid' }); }
      return send({ error: 0, message: 'Success', data: { message_id: 'mid-' + calls.length, user_id: JSON.parse(b).recipient.user_id } });
    }
    send({ error: -201, message: 'unknown ' + u.pathname });
  });
});

function signed(payload) {
  const raw = JSON.stringify(payload);
  const mac = crypto.createHash('sha256').update(APP_ID + raw + String(payload.timestamp) + OA_SECRET).digest('hex');
  return { raw, headers: { 'X-ZEvent-Signature': 'mac=' + mac } };
}
const hook = p => { const s = signed({ app_id: APP_ID, oa_id: '5550001', ...p }); return req('/api/zalo/webhook', { method: 'POST', raw: s.raw, headers: s.headers }); };

test('V4.7 Zalo OA: webhook → bảng SQL, tên khách, gửi thật, lỗi, phân quyền, chuyển dữ liệu cũ', { skip: ok ? false : 'thiếu express' }, async () => {
  await new Promise(r => zaloMock.listen(mport, '127.0.0.1', r));
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role, team = '') => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, team, password: 'Password!123456' } }); assert.equal(r.status, 200, r.text); };
    await mk('sales.a', 'Sales An', 'sales', 'KD1'); await mk('sales.b', 'Sales Bình', 'sales', 'KD1'); await mk('ketoan', 'Kế Toán', 'accountant');
    const sa = await login('sales.a'), sb = await login('sales.b'), kt = await login('ketoan');
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });

    // ---- dữ liệu cũ: tin nhắn nằm trong v29Zalo (trình duyệt bản cũ lưu lên) → chuyển sang bảng SQL, không mất
    const legacy = { connected: true, settings: { delay: 10 }, knowledge: [], logs: [], contacts: [{ id: 'zu_u2002', zaloUserId: 'u2002', name: 'Khách Zalo 2002', segment: 'Lead mới' }, { id: 'z1', name: 'Chị An (mẫu)' }],
      conversations: [
        { id: 'zc_u2002', contactId: 'zu_u2002', assigned: 'Sales An', status: 'Chưa xử lý', messages: [
          { id: 'zm_old1', by: 'customer', at: 1700000000000, text: 'Chào Goku' },
          { id: 'zm_old2', by: 'customer', at: 1700000001000, text: '[image] https://img.zalo.me/x.jpg' },
          { id: 'm3', by: 'agent', at: 1700000002000, text: 'Dạ em chào anh', note: 'Đã gửi qua Zalo OA · Sales An', sender: 'Sales An' },
          { id: 'm4', by: 'agent', at: 1700000003000, text: 'Thử lỗi', note: 'Gửi thất bại: Zalo OA lỗi -230' }] },
        { id: 'c1', contactId: 'z1', assigned: 'Sales Bình', status: 'Đang xử lý', messages: [{ id: 'm101', by: 'customer', at: 1700000000000, text: 'Mẫu' }] }] };
    let r = await ops(admin, [{ key: 'v29Zalo', type: 'set', value: legacy }]);
    assert.equal(r.status, 200, r.text);
    let z;
    for (let i = 0; i < 30; i++) { z = (await req('/api/state', { cookie: admin })).data.data.v29Zalo; if (z.conversations.every(c => !c.messages?.length)) break; await sleep(200); }
    assert.ok(z.conversations.every(c => !c.messages?.length), 'tin cũ đã rời khối kv');
    let conv = z.conversations.find(c => c.id === 'zc_u2002');
    assert.equal(conv.msgCount, 4); assert.equal(conv.lastText, 'Thử lỗi'); assert.equal(conv.assigned, 'Sales An', 'giữ người phụ trách');
    r = await req('/api/zalo/conversations/zc_u2002/messages', { cookie: admin });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.data.messages.map(m => m.id), ['zm_old1', 'zm_old2', 'm3', 'm4']);
    assert.equal(r.data.messages[1].kind, 'image'); assert.equal(r.data.messages[1].media.url, 'https://img.zalo.me/x.jpg');
    assert.equal(r.data.messages[2].status, 'sent'); assert.equal(r.data.messages[2].sender, 'Sales An');
    assert.equal(r.data.messages[3].status, 'failed');
    // trình duyệt cũ lưu lại bản có tin → không nhân đôi
    r = await ops(admin, [{ key: 'v29Zalo', type: 'set', value: legacy }]); await sleep(1000);
    assert.equal((await req('/api/zalo/conversations/zc_u2002/messages', { cookie: admin })).data.messages.length, 4, 'không trùng tin khi chuyển lại');

    // ---- webhook: sai chữ ký bị từ chối
    const bad = signed({ event_name: 'user_send_text', timestamp: '1', sender: { id: 'u1001' }, message: { msg_id: 'x', text: 'giả' } });
    assert.equal((await req('/api/zalo/webhook', { method: 'POST', raw: bad.raw, headers: { 'X-ZEvent-Signature': 'mac=' + 'ab'.repeat(32) } })).status, 401);
    // ---- tin văn bản có chữ ký → lưu bảng + tự lấy tên khách (v3.0 /oa/user/detail, data={"user_id"})
    const t0 = Date.now();
    r = await hook({ event_name: 'user_send_text', timestamp: String(t0), sender: { id: 'u1001' }, recipient: { id: '5550001' }, message: { msg_id: 'msg-a1', text: 'Cho em hỏi báo giá Tour 360' } });
    assert.equal(r.status, 200);
    let contact;
    for (let i = 0; i < 30; i++) { z = (await req('/api/state', { cookie: admin })).data.data.v29Zalo; contact = z.contacts.find(c => c.zaloUserId === 'u1001'); if (contact?.name === 'Nguyễn Văn Khách') break; await sleep(150); }
    assert.equal(contact.name, 'Nguyễn Văn Khách', 'đã lấy display_name');
    assert.equal(contact.avatar, 'https://s120.avatar.talk.zdn.vn/a.jpg'); assert.equal(contact.phone, '0901234567');
    const detail = calls.find(c => c.path === '/v3.0/oa/user/detail');
    assert.deepEqual(JSON.parse(detail.query.data), { user_id: 'u1001' }); assert.ok(detail.headers.access_token, 'header access_token');
    const tokCall = calls.find(c => c.path === '/v4/oa/access_token');
    assert.equal(tokCall.headers.secret_key, 'app-secret-123456'); assert.match(tokCall.body, /grant_type=refresh_token/); assert.match(tokCall.body, /refresh_token=rt-0/);
    // trùng sự kiện → bỏ qua
    await hook({ event_name: 'user_send_text', timestamp: String(t0), sender: { id: 'u1001' }, message: { msg_id: 'msg-a1', text: 'Cho em hỏi báo giá Tour 360' } });
    // ảnh, sticker, file, link, vị trí
    await hook({ event_name: 'user_send_image', timestamp: String(t0 + 1), sender: { id: 'u1001' }, message: { msg_id: 'msg-a2', text: 'mẫu nhà', attachments: [{ type: 'image', payload: { url: 'https://photo.zalo.me/p.jpg', thumbnail: 'https://photo.zalo.me/t.jpg' } }] } });
    await hook({ event_name: 'user_send_sticker', timestamp: String(t0 + 2), sender: { id: 'u1001' }, message: { msg_id: 'msg-a3', attachments: [{ type: 'sticker', payload: { id: 'st1', url: 'https://zalo-api.zadn.vn/st.png' } }] } });
    await hook({ event_name: 'user_send_file', timestamp: String(t0 + 3), sender: { id: 'u1001' }, message: { msg_id: 'msg-a4', attachments: [{ type: 'file', payload: { url: 'https://f.zalo.me/b.pdf', name: 'brief.pdf', size: '2048', type: 'pdf' } }] } });
    await hook({ event_name: 'user_send_link', timestamp: String(t0 + 4), sender: { id: 'u1001' }, message: { msg_id: 'msg-a5', attachments: [{ type: 'link', payload: { url: 'javascript:alert(1)', description: 'Link xấu' } }] } });
    await hook({ event_name: 'user_send_location', timestamp: String(t0 + 5), sender: { id: 'u1001' }, message: { msg_id: 'msg-a6', attachments: [{ type: 'location', payload: { coordinates: { latitude: '10.77', longitude: '106.70' } } }] } });
    await sleep(300);
    r = await req('/api/zalo/conversations/zc_u1001/messages', { cookie: admin });
    const ms = r.data.messages;
    assert.deepEqual(ms.map(m => m.kind), ['text', 'image', 'sticker', 'file', 'link', 'location']);
    assert.equal(ms[1].media.url, 'https://photo.zalo.me/p.jpg'); assert.equal(ms[1].text, 'mẫu nhà');
    assert.equal(ms[3].media.name, 'brief.pdf'); assert.equal(ms[4].media.url, '', 'chặn link javascript:'); assert.equal(ms[5].media.lat, 10.77);
    // follow / unfollow
    await hook({ event_name: 'follow', timestamp: String(t0 + 6), follower: { id: 'u3003' } });
    await sleep(300);
    z = (await req('/api/state', { cookie: admin })).data.data.v29Zalo;
    const c3 = z.contacts.find(c => c.zaloUserId === 'u3003');
    assert.ok(c3 && c3.followed === true); assert.match(c3.name, /^Khách Zalo/); assert.match(c3.profileError, /chưa quan tâm/, 'lỗi hồ sơ được dịch');
    assert.equal((await req('/api/zalo/conversations/zc_u3003/messages', { cookie: admin })).data.messages[0].kind, 'event');

    // ---- tóm tắt / chưa đọc
    r = await req('/api/zalo/threads', { cookie: admin });
    let th = r.data.threads.find(t => t.id === 'zc_u1001');
    assert.equal(th.unread, 6); assert.equal(th.lastText, '[Vị trí]'); assert.ok(th.lastInAt > th.lastOutAt);
    assert.equal(r.data.me.canSend, true);
    await req('/api/zalo/conversations/zc_u1001/read', { method: 'POST', cookie: admin });
    assert.equal((await req('/api/zalo/threads', { cookie: admin })).data.threads.find(t => t.id === 'zc_u1001').unread, 0);
    // tìm theo nội dung
    assert.deepEqual((await req('/api/zalo/search?q=' + encodeURIComponent('Tour 360'), { cookie: admin })).data.ids, ['zc_u1001']);

    // ---- phân quyền: giao cho Sales An; Sales Bình không thấy, không gửi được; Kế toán không có quyền
    r = await req('/api/zalo/conversations/zc_u1001', { method: 'PATCH', cookie: admin, body: { assigned: 'Sales An', tags: ['Quan tâm', 'VIP'], priority: true } });
    assert.equal(r.status, 200, r.text);
    assert.equal((await req('/api/zalo/conversations/zc_u1001', { method: 'PATCH', cookie: admin, body: { assigned: 'Người lạ' } })).status, 400);
    assert.deepEqual((await req('/api/zalo/threads', { cookie: sa })).data.threads.map(t => t.id).sort(), ['zc_u1001', 'zc_u2002']);
    assert.deepEqual((await req('/api/zalo/threads', { cookie: sb })).data.threads.map(t => t.id), ['c1']);
    assert.equal((await req('/api/zalo/conversations/zc_u1001/messages', { cookie: sb })).status, 403);
    assert.equal((await req('/api/zalo/send', { method: 'POST', cookie: sb, body: { convId: 'zc_u1001', text: 'chen ngang' } })).status, 403);
    assert.equal((await req('/api/zalo/send', { method: 'POST', cookie: kt, body: { convId: 'zc_u1001', text: 'x' } })).status, 403);
    assert.equal((await req('/api/zalo/threads', { cookie: kt })).status, 403);
    assert.equal((await req('/api/zalo/conversations/zc_u1001', { method: 'PATCH', cookie: sa, body: { assigned: 'Sales Bình' } })).status, 403, 'nhân viên không giao cho người khác');
    assert.equal((await req('/api/zalo/refresh-names', { method: 'POST', cookie: sa })).status, 403);

    // ---- gửi thật: đúng endpoint v3.0 /oa/message/cs, header access_token, ghi tên nhân viên + audit
    const before = calls.length;
    r = await req('/api/zalo/send', { method: 'POST', cookie: sa, body: { convId: 'zc_u1001', text: 'Dạ em gửi anh báo giá ạ', clientKey: 'abc123def' } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.ok, true);
    assert.equal(r.data.message.status, 'sent'); assert.equal(r.data.message.sender, 'Sales An'); assert.equal(r.data.message.id, 'out_abc123def');
    const sc = calls.slice(before).find(c => c.path === '/v3.0/oa/message/cs');
    assert.equal(sc.method, 'POST'); assert.ok(sc.headers.access_token);
    assert.deepEqual(JSON.parse(sc.body), { recipient: { user_id: 'u1001' }, message: { text: 'Dạ em gửi anh báo giá ạ' } });
    // bấm gửi lại cùng clientKey → không gửi trùng
    const n1 = calls.filter(c => c.path === '/v3.0/oa/message/cs').length;
    await req('/api/zalo/send', { method: 'POST', cookie: sa, body: { convId: 'zc_u1001', text: 'Dạ em gửi anh báo giá ạ', clientKey: 'abc123def' } });
    assert.equal(calls.filter(c => c.path === '/v3.0/oa/message/cs').length, n1);
    // tương thích bản cũ: gửi theo userId
    r = await req('/api/zalo/send', { method: 'POST', cookie: admin, body: { userId: 'u1001', text: 'Tin từ Admin' } });
    assert.equal(r.data.message.status, 'sent'); assert.equal(r.data.message.sender, 'Quản trị');
    // webhook oa_send_text của chính tin vừa gửi → không nhân đôi; tin gửi từ Zalo OA Manager → bổ sung lịch sử
    const count = async () => (await req('/api/zalo/conversations/zc_u1001/messages', { cookie: admin })).data.messages.length;
    const n0 = await count();
    const sentMid = 'mid-' + (calls.findLastIndex(c => c.path === '/v3.0/oa/message/cs') + 1);
    r = await hook({ event_name: 'oa_send_text', timestamp: String(Date.now()), sender: { id: '5550001' }, recipient: { id: 'u1001' }, message: { msg_id: sentMid, text: 'Tin từ Admin' } });
    assert.equal(r.status, 200); await sleep(200);
    assert.equal(await count(), n0, 'không trùng tin OA đã gửi');
    await hook({ event_name: 'oa_send_text', timestamp: String(Date.now()), sender: { id: '5550001' }, recipient: { id: 'u1001' }, message: { msg_id: 'mgr-1', text: 'Trả lời trên app Zalo' } });
    await sleep(200);
    assert.equal(await count(), n0 + 1, 'tin từ Zalo OA Manager');
    await hook({ event_name: 'user_seen_message', timestamp: String(Date.now()), sender: { id: 'u1001' }, message: { msg_ids: [sentMid] } });
    await sleep(150);
    assert.equal((await req('/api/zalo/conversations/zc_u1001/messages', { cookie: admin })).data.messages.find(m => m.text === 'Tin từ Admin').status, 'seen');
    // token hết hạn giữa chừng → tự làm mới và gửi lại
    sendMode = 'expired';
    r = await req('/api/zalo/send', { method: 'POST', cookie: sa, body: { convId: 'zc_u1001', text: 'Sau khi token hết hạn' } });
    assert.equal(r.data.message.status, 'sent', 'tự làm mới token');
    // hết khung tương tác → lỗi dịch tiếng Việt, tin hiện trạng thái lỗi
    sendMode = 'window';
    r = await req('/api/zalo/send', { method: 'POST', cookie: sa, body: { convId: 'zc_u1001', text: 'Tin ngoài khung' } });
    assert.equal(r.status, 200); assert.equal(r.data.ok, false);
    assert.equal(r.data.message.status, 'failed'); assert.equal(r.data.message.errorCode, '-230'); assert.match(r.data.message.error, /hết khung tương tác/);
    sendMode = 'ok';
    r = await req(`/api/zalo/conversations/zc_u1001/messages/${r.data.message.id}/retry`, { method: 'POST', cookie: sa });
    assert.equal(r.data.message.status, 'sent', 'gửi lại tin lỗi');
    // trang thay đổi mới (since)
    const page = await req('/api/zalo/conversations/zc_u1001/messages?limit=3', { cookie: sa });
    assert.equal(page.data.messages.length, 3); assert.equal(page.data.more, true);
    const older = await req('/api/zalo/conversations/zc_u1001/messages?limit=50&before=' + page.data.messages[0].at, { cookie: sa });
    assert.ok(older.data.messages.length >= 6 && older.data.messages.every(m => m.at < page.data.messages[0].at));
    assert.equal((await req('/api/zalo/conversations/zc_u1001/messages?since=' + page.data.upd, { cookie: sa })).data.messages.length, 0);
    // hội thoại mẫu (không có UID Zalo) không gửi thật
    assert.equal((await req('/api/zalo/send', { method: 'POST', cookie: admin, body: { convId: 'c1', text: 'x' } })).status, 400);
    // audit
    const au = (await req('/api/audit?limit=200', { cookie: admin })).data.rows.filter(a => a.key === 'zalo');
    assert.ok(au.some(a => a.action === 'send' && a.user === 'sales.a' && a.item_id === 'zc_u1001'));
    assert.ok(au.some(a => a.action === 'send-failed' && /-230/.test(a.summary)));
    assert.ok(au.some(a => a.action === 'migrate'));

    // ---- ghi chú nội bộ
    r = await req('/api/zalo/conversations/zc_u1001/notes', { method: 'POST', cookie: sa, body: { text: 'Khách cần báo giá trước thứ 6' } });
    assert.equal(r.status, 200);
    assert.equal((await req('/api/zalo/conversations/zc_u1001/notes', { cookie: admin })).data.notes[0].author, 'Sales An');
    assert.equal((await req('/api/zalo/conversations/zc_u1001/notes', { cookie: sb })).status, 403);
    // liên kết CRM
    r = await req('/api/zalo/conversations/zc_u1001/contact', { method: 'PATCH', cookie: sa, body: { leadId: '99', phone: '0909 111 222' } });
    assert.equal(r.status, 200); assert.equal(r.data.contact.leadId, '99'); assert.equal(r.data.contact.phone, '0909111222');

    // ---- Admin "Cập nhật tên khách": khách 2002 đang tên tạm → có hồ sơ thì cập nhật
    profiles.u2002 = { display_name: 'Trần Thị Hai', avatars: { 240: 'https://s240.avatar/b.jpg' } };
    r = await req('/api/zalo/refresh-names', { method: 'POST', cookie: admin, body: {} });
    assert.equal(r.status, 200, r.text); assert.ok(r.data.updated >= 1); assert.ok(r.data.failed >= 1, 'u3003 chưa follow');
    z = (await req('/api/state', { cookie: admin })).data.data.v29Zalo;
    assert.equal(z.contacts.find(c => c.zaloUserId === 'u2002').name, 'Trần Thị Hai');
    assert.equal(z.contacts.find(c => c.zaloUserId === 'u2002').avatar, 'https://s240.avatar/b.jpg');
    // kv không còn chứa tin nhắn
    assert.ok(z.conversations.every(c => !c.messages || c.messages.length === 0));
  } finally { child.kill(); zaloMock.close(); }
});
