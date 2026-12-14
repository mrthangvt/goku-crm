// V5.4 · Trò chuyện kiểu Lark: danh sách người thả cảm xúc, trả lời theo chuỗi (đếm), trả lời trích dẫn, chuyển tiếp (quyền),
// sửa / xoá tin người khác bị chặn, xoá hàng loạt, gắn cờ cá nhân, định dạng văn bản an toàn (XSS), thêm nhiệm vụ từ tin
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-chat54-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, text: t, headers: r.headers, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}
function loadFormat() {
  const sb = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'public/assets/js/v54/chat-format.js'), 'utf8'), sb);
  return sb.window.GokuChatFormat;
}

test('V5.4 định dạng tin nhắn: không lọt HTML, đúng thẻ, danh sách, bỏ ký hiệu', async () => {
  const F = loadFormat();
  const evil = ['<img src=x onerror=alert(1)>', '"><svg/onload=alert(1)>', "'><script>alert(1)</script>", '**<b onclick=x>**', '==<iframe src=javascript:alert(1)>==', '__<a href="javascript:alert(1)">x</a>__',
    '_<details open ontoggle=alert(1)>_', '`<script>`', 'https://x.com/"onmouseover="alert(1)', 'javascript:alert(1)', '1. <img src=x onerror=1>\n- <svg onload=1>\n> <script>', '\u0001 0 \u0002 **x**'];
  for (const s of evil) {
    const html = F.render(s);
    // chỉ được phép các thẻ cố định không thuộc tính (trừ link http(s) do bộ định dạng tạo, span class cố định)
    const tags = html.match(/<[^>]*>/g) || [];
    for (const t of tags) assert.match(t, /^<\/?(b|i|u|mark|code|br)>$|^<span class="c54-(li (ol|ul)|qt)">$|^<\/span>$|^<b class="c54-n">$|^<span>$|^<a href="https?:\/\/[^"<>]*" target="_blank" rel="noopener noreferrer">$|^<\/a>$/, `thẻ không hợp lệ ${t} trong ${html}`);
    assert.ok(!/<(img|svg|script|iframe|details)\b/i.test(html), html);
    assert.ok(!/\son\w+=/i.test(html.replace(/&[a-z#0-9]+;/gi, '')) || !/<[^>]*\son\w+=/i.test(html), html);
  }
  assert.equal(F.render('**đậm** _nghiêng_ __gạch__ ==tô==').replace(/\s+/g, ' '), '<b>đậm</b> <i>nghiêng</i> <u>gạch</u> <mark>tô</mark>');
  assert.equal(F.render('ten_tep_moi.pdf snake_case'), 'ten_tep_moi.pdf snake_case', 'không hiểu nhầm snake_case');
  assert.ok(F.render('https://drive.google.com/a__b__c').includes('href="https://drive.google.com/a__b__c"'), 'link giữ nguyên ký hiệu');
  assert.ok(F.render('1. Một\n2. Hai').includes('<span class="c54-li ol"><b class="c54-n">2.</b><span>Hai</span></span>'));
  assert.ok(F.render('- Táo').includes('c54-li ul'));
  assert.equal(F.strip('**Đậm** __gạch__ _nghiêng_ ==tô==\n- a'), 'Đậm gạch nghiêng tô\n• a');
  // soạn tin: tự thêm số thứ tự / chấm đầu dòng, dòng trống thoát danh sách
  assert.deepEqual(JSON.parse(JSON.stringify(F.continueList('1. Một', 6))), { value: '1. Một\n2. ', caret: 10 });
  assert.equal(F.continueList('• Táo', 5).value, '• Táo\n• ');
  assert.equal(F.continueList('1. Một\n2. ', 10).value, '1. Một\n');
  assert.equal(F.continueList('chữ thường', 4), null);
  assert.equal(F.autoBullet('- ', 2).value, '• ');
  assert.equal(F.wrap('xin chào', 4, 8, 'b').value, 'xin **chào**');
  assert.equal(F.wrap('xin **chào**', 6, 10, 'b').value, 'xin chào', 'bấm lại để bỏ đậm');
  assert.equal(F.toggleList('a\nb', 0, 3, 'ol').value, '1. a\n2. b');
  // máy chủ: bản xem trước / thông báo đẩy bỏ ký hiệu giống giao diện
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-chat54u-'));
  const { plain, validEmoji } = await import('../server/chat.js?v54unit');
  assert.equal(plain('**Đậm** __gạch__ _nghiêng_ ==tô== @[An](u:3) ten_tep.pdf'), 'Đậm gạch nghiêng tô @An ten_tep.pdf');
  for (const e of ['👍', '❤️', '👍🏽', '🇻🇳', '👨‍👩‍👧', '🫶']) assert.ok(validEmoji(e), e);
  for (const e of ['a', '1', '<b>', '👍<img>', '', 'x'.repeat(20), '👍 ']) assert.ok(!validEmoji(e), e);
});

test('V5.4 máy chủ: thao tác tin nhắn kiểu Lark', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let errs = ''; child.stderr.on('data', b => errs += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + errs); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    const ids = { a: await mk('an.a', 'An A', 'sales'), b: await mk('binh.b', 'Bình B', 'production'), c: await mk('cuong.c', 'Cường C', 'production') };
    const A = await login('an.a'), B = await login('binh.b'), C = await login('cuong.c');
    // nhóm A + B (C không phải thành viên), chat riêng A–C
    let r = await req('/api/chat/channels', { method: 'POST', cookie: A, body: { name: 'Nhóm AB', memberIds: [ids.b] } });
    assert.equal(r.status, 200, r.text); const ab = r.data.channel;
    const dmAC = (await req('/api/chat/dm', { method: 'POST', cookie: A, body: { userId: ids.c } })).data.channel;
    const dmBC = (await req('/api/chat/dm', { method: 'POST', cookie: B, body: { userId: ids.c } })).data.channel;
    const post = (cookie, ch, body) => req(`/api/chat/channels/${ch}/messages`, { method: 'POST', cookie, body });
    const m1 = (await post(A, ab.id, { text: '**Chốt** brief __render__ ==gấp==\n1. Mặt đứng\n2. Sảnh' })).data.message;
    const m2 = (await post(B, ab.id, { text: 'Dạ em nhận @[An A](u:' + ids.a + ')' })).data.message;

    // ---- cảm xúc: danh sách người theo emoji; bấm lại để bỏ; emoji ngoài bộ nhanh được nhận
    assert.equal((await req(`/api/chat/messages/${m1.id}/react`, { method: 'POST', cookie: A, body: { emoji: '👍' } })).status, 200);
    assert.equal((await req(`/api/chat/messages/${m1.id}/react`, { method: 'POST', cookie: B, body: { emoji: '👍' } })).status, 200);
    r = await req(`/api/chat/messages/${m1.id}/react`, { method: 'POST', cookie: B, body: { emoji: '🫡' } });
    assert.equal(r.status, 200, r.text); assert.deepEqual(r.data.message.reactions['🫡'], [ids.b]);
    assert.equal((await req(`/api/chat/messages/${m1.id}/react`, { method: 'POST', cookie: B, body: { emoji: '<img src=x>' } })).status, 400);
    r = await req(`/api/chat/messages/${m1.id}/reactions`, { cookie: A });
    assert.equal(r.status, 200, r.text);
    const thumbs = r.data.reactions.find(x => x.emoji === '👍');
    assert.deepEqual(thumbs.users.map(u => u.name), ['An A', 'Bình B']); assert.equal(thumbs.count, 2);
    assert.equal((await req(`/api/chat/messages/${m1.id}/reactions`, { cookie: C })).status, 403, 'người ngoài nhóm không xem được');
    r = await req(`/api/chat/messages/${m1.id}/react`, { method: 'POST', cookie: A, body: { emoji: '👍' } });
    assert.deepEqual(r.data.message.reactions['👍'], [ids.b], 'bấm lại emoji của mình để bỏ');

    // ---- trả lời theo chuỗi: đếm số trả lời dưới tin gốc
    await post(B, ab.id, { text: 'Ý 1', threadId: m1.id });
    r = await post(A, ab.id, { text: 'Ý 2', threadId: m1.id });
    assert.equal(r.data.message.threadId, m1.id);
    r = await req(`/api/chat/messages/${m1.id}/thread`, { cookie: B });
    assert.equal(r.data.root.replyCount, 2); assert.equal(r.data.replies.length, 2);
    const list1 = (await req(`/api/chat/channels/${ab.id}/messages`, { cookie: A })).data.messages;
    assert.equal(list1.find(m => m.id === m1.id).replyCount, 2); assert.ok(!list1.some(m => m.text === 'Ý 1'), 'trả lời chuỗi không lẫn vào khung chính');

    // ---- trả lời (trích dẫn) từng tin: chỉ trong cùng hội thoại; trích dẫn cập nhật khi tin gốc bị xoá
    r = await post(A, ab.id, { text: 'OK', replyTo: m2.id });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.message.meta.reply.id, m2.id); assert.equal(r.data.message.meta.reply.userId, ids.b);
    assert.match(r.data.message.meta.reply.text, /Dạ em nhận @An A/);
    const rep = r.data.message;
    assert.equal((await post(A, dmAC.id, { text: 'lộ?', replyTo: m2.id })).status, 400, 'không trích dẫn tin của hội thoại khác');
    r = await post(A, ab.id, { text: '<b>x</b>', kind: 'system', meta: { reply: { id: 1 }, fwd: { name: 'giả' } } });
    assert.equal(r.data.message.kind, 'text'); assert.deepEqual(r.data.message.meta, {}, 'không tự đặt meta qua API');

    // ---- sửa / xoá tin người khác bị chặn
    assert.equal((await req(`/api/chat/messages/${m2.id}`, { method: 'PATCH', cookie: A, body: { text: 'sửa hộ' } })).status, 403);
    assert.equal((await req(`/api/chat/messages/${m1.id}`, { method: 'DELETE', cookie: B })).status, 403, 'thành viên thường không xoá tin người khác');
    assert.equal((await req(`/api/chat/messages/${m1.id}`, { method: 'DELETE', cookie: C })).status, 403, 'người ngoài không xoá');
    assert.equal((await req(`/api/chat/messages/${m1.id}`, { method: 'PATCH', cookie: A, body: { text: 'x'.repeat(8001) } })).status, 400, 'giới hạn độ dài');
    r = await req(`/api/chat/messages/${m1.id}`, { method: 'PATCH', cookie: A, body: { text: '**Chốt** brief (đã sửa)' } });
    assert.equal(r.status, 200); assert.ok(r.data.message.editedAt, 'nhãn đã sửa');
    assert.equal((await post(A, ab.id, { text: 'x'.repeat(8001) })).status, 400, 'tin quá dài bị từ chối');

    // ---- chuyển tiếp: chỉ tới hội thoại mình là thành viên, chỉ tin mình xem được, kèm ghi chú, hiện nguồn
    assert.equal((await req('/api/chat/forward', { method: 'POST', cookie: A, body: { messageIds: [m1.id], channelIds: [dmBC.id] } })).status, 403, 'không chuyển tới hội thoại không phải thành viên');
    assert.equal((await req('/api/chat/forward', { method: 'POST', cookie: C, body: { messageIds: [m1.id], channelIds: [dmAC.id] } })).status, 403, 'không chuyển tin của nhóm mình không ở');
    assert.equal((await req('/api/chat/forward', { method: 'POST', cookie: A, body: { messageIds: [m1.id], channelIds: [dmAC.id], note: 'x'.repeat(2001) } })).status, 400);
    assert.equal((await req('/api/chat/forward', { method: 'POST', cookie: A, body: { messageIds: Array.from({ length: 21 }, (_, i) => i + 1), channelIds: [dmAC.id] } })).status, 400);
    r = await req('/api/chat/forward', { method: 'POST', cookie: A, body: { messageIds: [m2.id, m1.id], channelIds: [dmAC.id], note: 'Anh xem giúp' } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.count, 3);
    const inDm = (await req(`/api/chat/channels/${dmAC.id}/messages`, { cookie: C })).data.messages;
    const fw = inDm.filter(m => m.meta?.fwd);
    assert.equal(fw.length, 2); assert.equal(inDm[0].text, 'Anh xem giúp');
    assert.equal(fw[0].meta.fwd.id, m1.id, 'giữ thứ tự tin gốc'); assert.equal(fw[0].meta.fwd.name, 'An A'); assert.equal(fw[0].meta.fwd.channelName, 'Nhóm AB');
    assert.equal(fw[1].meta.fwd.name, 'Bình B'); assert.equal(fw[1].text, 'Dạ em nhận @An A', 'tin chuyển tiếp không @nhắc lại'); assert.deepEqual(fw[1].mentions, []);
    assert.equal((await req(`/api/chat/messages/${fw[0].id}`, { method: 'PATCH', cookie: A, body: { text: 'sửa' } })).status, 400, 'không sửa tin chuyển tiếp');
    // chuyển tiếp lại giữ nguồn gốc ban đầu
    const dmCB = dmBC;
    r = await req('/api/chat/forward', { method: 'POST', cookie: C, body: { messageIds: [fw[1].id], channelIds: [dmCB.id] } });
    assert.equal(r.status, 200, r.text);
    const again = (await req(`/api/chat/channels/${dmCB.id}/messages`, { cookie: B })).data.messages.find(m => m.meta?.fwd);
    assert.equal(again.meta.fwd.name, 'Bình B'); assert.equal(again.meta.fwd.id, m2.id);

    // ---- gắn cờ cá nhân: chỉ người gắn thấy
    r = await req(`/api/chat/messages/${m2.id}/flag`, { method: 'POST', cookie: A, body: {} });
    assert.equal(r.status, 200); assert.equal(r.data.flagged, true);
    assert.deepEqual((await req('/api/chat/flags', { cookie: A })).data.messages.map(m => m.id), [m2.id]);
    assert.deepEqual((await req('/api/chat/flags', { cookie: B })).data.messages, [], 'cờ của A không hiện với B');
    assert.ok((await req('/api/chat/bootstrap', { cookie: A })).data.flags.includes(m2.id));
    assert.equal((await req(`/api/chat/messages/${m2.id}/flag`, { method: 'POST', cookie: C, body: {} })).status, 403);
    r = await req(`/api/chat/messages/${m2.id}/flag`, { method: 'POST', cookie: A, body: { flagged: false } });
    assert.equal(r.data.flagged, false); assert.deepEqual((await req('/api/chat/flags', { cookie: A })).data.messages, []);

    // ---- thêm nhiệm vụ (Việc cần làm) từ tin: giao thành viên hội thoại, hạn chót, link về tin
    assert.equal((await req(`/api/chat/messages/${m1.id}/todo`, { method: 'POST', cookie: A, body: { assigneeId: ids.c } })).status, 400, 'người được giao phải trong hội thoại');
    assert.equal((await req(`/api/chat/messages/${m1.id}/todo`, { method: 'POST', cookie: C, body: {} })).status, 403);
    r = await req(`/api/chat/messages/${m1.id}/todo`, { method: 'POST', cookie: A, body: { assigneeId: ids.b, due: '2026-11-05', text: 'Gửi brief render' } });
    assert.equal(r.status, 200, r.text);
    const t = r.data.task;
    assert.equal(t.text, 'Gửi brief render'); assert.deepEqual(t.owners, ['Bình B']); assert.equal(t.due, '2026-11-05T17:00'); assert.equal(t.done, false);
    assert.equal(t.chatRef.url, `#chat?c=${ab.id}&m=${m1.id}`); assert.match(t.notes, /Chốt brief/); assert.ok(!/\*\*/.test(t.notes), 'mô tả bỏ ký hiệu định dạng');
    const st = (await req('/api/state', { cookie: B })).data.data;
    assert.ok((st.tasks || []).some(x => x.id === t.id), 'người được giao thấy việc trong Việc cần làm');

    // ---- xoá hàng loạt: chỉ tin của mình (tin người khác bị bỏ qua), hiện "đã xoá"
    const m3 = (await post(A, ab.id, { text: 'nháp 1' })).data.message, m4 = (await post(A, ab.id, { text: 'nháp 2' })).data.message;
    r = await req('/api/chat/bulk-delete', { method: 'POST', cookie: A, body: { ids: [m3.id, m4.id, m2.id] } });
    assert.equal(r.status, 200, r.text); assert.deepEqual(r.data.deleted.sort(), [m3.id, m4.id].sort()); assert.equal(r.data.skipped[0].id, m2.id);
    const after = (await req(`/api/chat/channels/${ab.id}/messages`, { cookie: B })).data.messages;
    assert.ok(after.find(m => m.id === m3.id).deletedAt); assert.equal(after.find(m => m.id === m3.id).text, '');
    assert.ok(!after.find(m => m.id === m2.id).deletedAt);
    // xoá tin gốc → trích dẫn không còn lộ nội dung
    await req(`/api/chat/messages/${m2.id}`, { method: 'DELETE', cookie: B });
    const rep2 = (await req(`/api/chat/channels/${ab.id}/messages`, { cookie: A })).data.messages.find(m => m.id === rep.id);
    assert.equal(rep2.meta.reply.deleted, true); assert.equal(rep2.meta.reply.text, '');

    // ---- dịch: chưa cấu hình AI → báo lỗi rõ ràng, bootstrap ẩn mục Dịch
    assert.equal((await req('/api/chat/bootstrap', { cookie: A })).data.translate, false);
    r = await req(`/api/chat/messages/${m1.id}/translate`, { method: 'POST', cookie: A, body: { to: 'en' } });
    assert.equal(r.status, 400); assert.match(r.data.error, /AI/);

    // ---- xem trước danh sách hội thoại bỏ ký hiệu định dạng
    await post(A, ab.id, { text: '__Gạch__ và ==tô== **đậm**' });
    const chs = (await req('/api/chat/channels', { cookie: B })).data.channels;
    assert.equal(chs.find(c => c.id === ab.id).last.text, 'Gạch và tô đậm');
    assert.ok(!errs.includes('[chat]'), errs);
  } finally { child.kill(); }
});
