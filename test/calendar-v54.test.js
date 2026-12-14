// V5.4 · Lịch công ty – đặt phòng họp: danh mục phòng (Admin/HCNS/BOD), trùng phòng 409 (kể cả đồng thời),
// cảnh báo người tham gia bận / nghỉ, thông báo mời, nhắc trước X phút đúng 1 lần, quyền sửa / huỷ, âm lịch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PW = 'Password!123456';

test('V5.4 âm lịch Việt Nam (Hồ Ngọc Đức, +7) đúng các mốc', () => {
  const ctx = { window: {} }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'public/assets/js/v54/lunar.js'), 'utf8'), ctx);
  const L = ctx.window.GOKU.lunar;
  const f = (d, m, y) => { const r = L.fromSolar(d, m, y); return `${r.day}/${r.month}/${r.year}${r.leap ? 'N' : ''}`; };
  assert.equal(f(17, 2, 2026), '1/1/2026', 'Tết Bính Ngọ 2026 = 17/02/2026');
  assert.equal(f(6, 2, 2027), '1/1/2027', 'Tết 2027 = 06/02/2027');
  assert.equal(f(25, 9, 2026), '15/8/2026', 'Trung thu 2026 = 25/09/2026');
  assert.equal(f(29, 1, 2025), '1/1/2025', 'Tết Ất Tỵ 2025');
  assert.equal(f(10, 2, 2024), '1/1/2024', 'Tết Giáp Thìn 2024');
  assert.equal(f(16, 2, 2026), '29/12/2025', 'giao thừa 2026 (tháng Chạp thiếu)');
  assert.equal(f(25, 7, 2025), '1/6/2025N', 'mùng 1 tháng 6 nhuận năm 2025');
  assert.equal(f(24, 7, 2025), '30/6/2025', 'ngày trước đó là tháng 6 thường');
  assert.equal(f(1, 1, 2026), '13/11/2025', 'đầu năm dương vẫn thuộc năm âm trước');
  assert.equal(L.label('2026-09-25'), '15/8');
  assert.equal(L.label('2026-02-17'), '1/1 AL', 'mùng 1 hiện "AL"');
  assert.equal(L.label('2025-07-25'), '1/6N AL', 'tháng nhuận có chữ N');
  assert.deepEqual({ ...L.toSolar(1, 1, 2027, false) }, { day: 6, month: 2, year: 2027 });
  assert.deepEqual({ ...L.toSolar(15, 8, 2026, false) }, { day: 25, month: 9, year: 2026 });
  assert.equal(L.toSolar(1, 5, 2026, true), null, '2026 không nhuận tháng 5');
  assert.equal(L.canChi(2026), 'Bính Ngọ');
  assert.equal(L.feast('2026-09-25'), 'Tết Trung Thu');
  // vòng lặp toàn năm: ngày âm tăng liên tục 1 → 29/30
  let prev = null;
  for (let t = Date.UTC(2025, 0, 1); t < Date.UTC(2028, 0, 1); t += 864e5) {
    const d = new Date(t), r = L.fromSolar(d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCFullYear());
    if (prev) assert.ok(r.day === prev.day + 1 || (r.day === 1 && (prev.day === 29 || prev.day === 30)), d.toISOString());
    prev = r;
  }
});

test('V5.4 đặt phòng họp: danh mục, trùng phòng, cảnh báo, thông báo, nhắc họp, quyền', { skip: ok ? false : 'thiếu express' }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-cal54-'));
  const port = 35000 + Math.floor(Math.random() * 15000);
  const baseUrl = `http://127.0.0.1:${port}`;
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', SKIP_LEGACY_SCAN: '1', WORKPLACE_TEST_CLOCK: '1', CALENDAR_TEST_CLOCK: '1' };
  async function req(url, { method = 'GET', cookie = '', body } = {}) {
    const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text();
    return { status: r.status, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
  }
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let errs = ''; child.stderr.on('data', b => errs += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', PW], { cwd: root, env, stdio: 'pipe' });
    const loginCk = async u => { const r = await fetch(baseUrl + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: PW }) }); assert.equal(r.status, 200, u); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await loginCk('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: PW, mustChange: false } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    const id = { hr: await mk('hcns.lan', 'HCNS Lan', 'hr'), bod: await mk('bgd.quan', 'BGĐ Quân', 'bod'), lead: await mk('lead.sales', 'Lead Sales', 'sales_lead'), a: await mk('sales.a', 'Sales A', 'sales'), b: await mk('sales.b', 'Sales B', 'sales'), m: await mk('mkt.c', 'MKT C', 'mkt_staff') };
    const C = { admin }; for (const [k, u] of Object.entries({ hr: 'hcns.lan', bod: 'bgd.quan', lead: 'lead.sales', a: 'sales.a', b: 'sales.b', m: 'mkt.c' })) C[k] = await loginCk(u);
    const NOW = '2026-10-26T08:00:00+07:00';
    let r;

    // ---------- Danh mục: chỉ Admin / HCNS / BOD
    r = await req('/api/calendar54/locations', { method: 'POST', cookie: C.a, body: { name: 'VP X' } });
    assert.equal(r.status, 403, 'nhân viên không thêm địa điểm');
    r = await req('/api/calendar54/rooms', { method: 'POST', cookie: C.lead, body: { name: 'Phòng X' } });
    assert.equal(r.status, 403, 'trưởng phòng KD không thêm phòng');
    r = await req('/api/calendar54/locations', { method: 'POST', cookie: C.hr, body: { name: 'Văn phòng Bình Trưng', address: 'Số 12 đường số 3, TP.HCM' } });
    assert.equal(r.status, 200, r.text); const loc = r.data.id;
    r = await req('/api/calendar54/rooms', { method: 'POST', cookie: C.bod, body: { name: 'Phòng họp lớn', locationId: loc, kind: 'large', capacity: 12, equipment: 'TV, máy chiếu', color: '#2d7ee9' } });
    assert.equal(r.status, 200, r.text); const big = r.data.id;
    r = await req('/api/calendar54/rooms', { method: 'POST', cookie: C.admin, body: { name: 'Phòng nhỏ', locationId: loc, kind: 'small', capacity: 4 } });
    const small = r.data.id;
    r = await req('/api/calendar54/rooms', { method: 'POST', cookie: C.admin, body: { name: 'Google Meet', kind: 'online', link: 'https://meet.google.com/abc-defg-hij' } });
    const online = r.data.id;
    r = await req('/api/calendar54/rooms', { method: 'POST', cookie: C.admin, body: { name: 'X', link: 'javascript:alert(1)' } });
    assert.equal(r.status, 400, 'link không an toàn bị từ chối');
    r = await req(`/api/calendar54/rooms/${small}`, { method: 'PUT', cookie: C.a, body: { name: 'Đổi tên' } });
    assert.equal(r.status, 403, 'nhân viên không sửa phòng');
    r = await req('/api/calendar54/meta', { cookie: C.a });
    assert.equal(r.data.canManage, false); assert.equal(r.data.rooms.length, 3); assert.equal(r.data.rooms.find(x => x.id === big).locationName, 'Văn phòng Bình Trưng');
    assert.equal((await req('/api/calendar54/meta', { cookie: C.hr })).data.canManage, true);
    r = await req(`/api/calendar54/locations/${loc}`, { method: 'DELETE', cookie: C.hr });
    assert.equal(r.status, 409, 'địa điểm còn phòng → không xoá');

    // ---------- Đặt phòng (mọi tài khoản) + thông báo mời
    const B = { roomId: big, title: 'Họp kinh doanh tuần', day: '2026-10-28', start: '09:00', end: '10:00', attendees: [id.b, id.m], remindMin: 15, testNow: NOW };
    r = await req('/api/calendar54/bookings', { method: 'POST', cookie: C.a, body: B });
    assert.equal(r.status, 200, r.text); const bk1 = r.data.ids[0];
    assert.equal(r.data.booking.createdName, 'Sales A');
    assert.deepEqual(r.data.booking.attendees.map(x => x.name).sort(), ['MKT C', 'Sales B']);
    await sleep(100);
    let inbox = (await req('/api/notifications?event=meeting', { cookie: C.b })).data.items;
    assert.ok(inbox.some(n => /Mời họp/.test(n.title) && /Họp kinh doanh tuần/.test(n.title) && /Phòng họp lớn/.test(n.body)), 'người được mời nhận thông báo');
    assert.equal((await req('/api/notifications?event=meeting', { cookie: C.a })).data.items.length, 0, 'người đặt không tự nhận lời mời');

    // ---------- Trùng phòng → 409 rõ ràng, không bỏ qua được
    r = await req('/api/calendar54/bookings', { method: 'POST', cookie: C.lead, body: { roomId: big, title: 'Họp chen', day: '2026-10-28', start: '09:30', end: '10:30', confirm: true, testNow: NOW } });
    assert.equal(r.status, 409, 'trùng phòng bị từ chối kể cả confirm');
    assert.match(r.data.error, /Phòng họp lớn đã được Sales A đặt từ 09:00 đến 10:00/);
    assert.equal(r.data.roomConflicts[0].id, bk1);
    r = await req('/api/calendar54/bookings', { method: 'POST', cookie: C.lead, body: { roomId: big, title: 'Sát giờ', day: '2026-10-28', start: '10:00', end: '11:00', testNow: NOW } });
    assert.equal(r.status, 200, 'nối tiếp ngay sau (10:00) không tính trùng: ' + r.text);
    // kiểm tra trước (API /check)
    r = await req('/api/calendar54/check', { method: 'POST', cookie: C.m, body: { roomId: big, title: 'x', day: '2026-10-28', start: '08:30', end: '09:15', attendees: [id.b], testNow: NOW } });
    assert.equal(r.data.roomConflicts.length, 1);
    assert.equal(r.data.people[0].name, 'Sales B'); assert.match(r.data.people[0].reasons[0].text, /Trùng cuộc họp «Họp kinh doanh tuần»/);
    // phòng online không chặn trùng
    r = await req('/api/calendar54/bookings', { method: 'POST', cookie: C.m, body: { roomId: online, title: 'Online 1', day: '2026-10-29', start: '09:00', end: '10:00', testNow: NOW } });
    assert.equal(r.status, 200);
    r = await req('/api/calendar54/bookings', { method: 'POST', cookie: C.b, body: { roomId: online, title: 'Online 2', day: '2026-10-29', start: '09:00', end: '10:00', testNow: NOW } });
    assert.equal(r.status, 200, 'phòng trực tuyến cho phép họp song song');

    // ---------- Đồng thời: 2 yêu cầu cùng lúc → đúng 1 thành công
    const same = { roomId: small, title: 'Tranh phòng', day: '2026-10-30', start: '14:00', end: '15:00', testNow: NOW };
    const rs = await Promise.all([req('/api/calendar54/bookings', { method: 'POST', cookie: C.a, body: same }), req('/api/calendar54/bookings', { method: 'POST', cookie: C.b, body: same }), req('/api/calendar54/bookings', { method: 'POST', cookie: C.m, body: same })]);
    assert.deepEqual(rs.map(x => x.status).sort(), [200, 409, 409], 'chỉ 1 yêu cầu đặt được');

    // ---------- Cảnh báo người tham gia: đang nghỉ (đơn đã duyệt), bận (lịch công ty), trùng họp
    r = await req('/api/workplace/requests', { method: 'POST', cookie: C.m, body: { type: 'leave', subtype: 'unpaid', start: '2026-11-02', end: '2026-11-02', reason: 'Việc gia đình', testNow: NOW } });
    assert.equal(r.status, 200, r.text);
    const wid = r.data.request.id;
    r = await req(`/api/workplace/requests/${wid}/decide`, { method: 'POST', cookie: C.hr, body: { action: 'approve', testNow: NOW } });
    assert.equal(r.status, 200, r.text);
    // sự kiện riêng của Sales B trên Lịch công ty
    r = await req('/api/state/ops', { method: 'POST', cookie: C.admin, body: { ops: [{ key: 'v23Calendar', type: 'items', upserts: [{ id: 99001, title: 'Gặp khách Vạn Xuân', person: 'Sales B', category: 'meeting', start: '2026-11-02', end: '2026-11-02', time: '09:30', detail: '', room: '' }] }] } });
    assert.equal(r.status, 200, r.text);
    const W = { roomId: small, title: 'Họp marketing', day: '2026-11-02', start: '09:00', end: '10:00', attendees: [id.m, id.b, id.lead], testNow: NOW };
    r = await req('/api/calendar54/bookings', { method: 'POST', cookie: C.a, body: W });
    assert.equal(r.status, 409, 'có cảnh báo → cần xác nhận');
    assert.equal(r.data.needConfirm, true);
    const byName = Object.fromEntries(r.data.people.map(p => [p.name, p.reasons.map(x => x.text).join(' | ')]));
    assert.match(byName['MKT C'], /Đang nghỉ \(Nghỉ không lương\)/);
    assert.match(byName['Sales B'], /Bận: Gặp khách Vạn Xuân lúc 09:30/);
    assert.equal(byName['Lead Sales'], undefined, 'người rảnh không bị cảnh báo');
    r = await req('/api/calendar54/bookings', { method: 'POST', cookie: C.a, body: { ...W, confirm: true } });
    assert.equal(r.status, 200, 'vẫn lưu khi xác nhận bỏ qua cảnh báo');
    const bk2 = r.data.ids[0];

    // ---------- Lặp lại hằng tuần
    r = await req('/api/calendar54/bookings', { method: 'POST', cookie: C.lead, body: { roomId: big, title: 'Giao ban', day: '2026-11-03', start: '08:00', end: '08:30', repeat: 'weekly', repeatCount: 4, testNow: NOW } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.ids.length, 4);
    r = await req('/api/calendar54/bookings', { method: 'POST', cookie: C.a, body: { roomId: big, title: 'Chen tuần 3', day: '2026-11-17', start: '08:15', end: '09:00', testNow: NOW } });
    assert.equal(r.status, 409, 'trùng buổi lặp tuần 3');
    r = await req('/api/calendar54/bookings?from=2026-10-26&to=2026-11-30', { cookie: C.m });
    assert.equal(r.data.bookings.filter(b => b.title === 'Giao ban').length, 4);
    assert.equal(r.data.bookings.find(b => b.id === bk1).content, '', 'nội dung chỉ người trong cuộc thấy');

    // ---------- Sửa / huỷ: chỉ người đặt, Admin, HCNS
    r = await req(`/api/calendar54/bookings/${bk1}`, { method: 'PUT', cookie: C.b, body: { start: '09:15', testNow: NOW } });
    assert.equal(r.status, 403, 'người tham gia không sửa');
    r = await req(`/api/calendar54/bookings/${bk1}/cancel`, { method: 'POST', cookie: C.bod, body: { testNow: NOW } });
    assert.equal(r.status, 403, 'BOD không huỷ hộ (chỉ người đặt, Admin, HCNS)');
    r = await req(`/api/calendar54/bookings/${bk1}`, { method: 'PUT', cookie: C.a, body: { start: '08:00', end: '09:00', testNow: NOW } });
    assert.equal(r.status, 200, r.text);
    await sleep(100);
    inbox = (await req('/api/notifications?event=meeting', { cookie: C.m })).data.items;
    assert.ok(inbox.some(n => /Đổi lịch họp/.test(n.title) && /08:00–09:00/.test(n.body)), 'người tham gia nhận thông báo đổi giờ');
    r = await req(`/api/calendar54/bookings/${bk1}/respond`, { method: 'POST', cookie: C.b, body: { response: 'declined' } });
    assert.equal(r.status, 200); assert.equal(r.data.booking.myResponse, 'declined');
    r = await req(`/api/calendar54/bookings/${bk1}/respond`, { method: 'POST', cookie: C.lead, body: { response: 'accepted' } });
    assert.equal(r.status, 403, 'không được mời thì không trả lời');

    // ---------- Nhắc trước X phút: đúng 1 lần, gửi người đặt + người tham gia (trừ người từ chối)
    const remind = t => req('/api/calendar54/_run-reminders', { method: 'POST', cookie: C.admin, body: { testNow: t } });
    assert.equal((await remind('2026-10-28T07:40:00+07:00')).data.sent, 0, 'chưa tới giờ nhắc (08:00 − 15 phút = 07:45)');
    assert.equal((await remind('2026-10-28T07:46:00+07:00')).data.sent, 1);
    assert.equal((await remind('2026-10-28T07:50:00+07:00')).data.sent, 0, 'không nhắc lần 2');
    await sleep(100);
    const rem = async ck => (await req('/api/notifications?event=meeting', { cookie: ck })).data.items.filter(n => /nhắc: \d+ phút nữa họp «Họp kinh doanh tuần»/.test(n.title));
    assert.equal((await rem(C.a)).length, 1, 'người đặt được nhắc 1 lần');
    assert.equal((await rem(C.m)).length, 1, 'người tham gia được nhắc');
    assert.match((await rem(C.m))[0].title, /14 phút nữa/);
    assert.match((await rem(C.m))[0].body, /tại Phòng họp lớn/);
    assert.equal((await rem(C.b)).length, 0, 'người đã từ chối không bị nhắc');

    // ---------- Cuộc họp của tôi (trợ lý)
    r = await req('/api/calendar54/mine?testNow=' + encodeURIComponent(NOW), { cookie: C.m });
    assert.ok(r.data.bookings.some(b => b.id === bk1) && r.data.bookings.some(b => b.id === bk2));
    assert.ok(!r.data.bookings.some(b => b.title === 'Giao ban'), 'chỉ cuộc họp của mình');

    // ---------- Huỷ: HCNS huỷ hộ → thông báo
    r = await req(`/api/calendar54/bookings/${bk2}/cancel`, { method: 'POST', cookie: C.hr, body: { reason: 'Đổi kế hoạch', testNow: NOW } });
    assert.equal(r.status, 200, r.text);
    await sleep(100);
    inbox = (await req('/api/notifications?event=meeting', { cookie: C.a })).data.items;
    assert.ok(inbox.some(n => /Huỷ họp: «Họp marketing»/.test(n.title) && /HCNS Lan/.test(n.body)), 'người đặt nhận thông báo huỷ');
    r = await req('/api/calendar54/bookings', { method: 'POST', cookie: C.lead, body: { ...W, attendees: [], testNow: NOW } });
    assert.equal(r.status, 200, 'phòng trống lại sau khi huỷ');
    // khung giờ đã qua
    r = await req('/api/calendar54/bookings', { method: 'POST', cookie: C.b, body: { roomId: big, title: 'Quá khứ', day: '2026-10-25', start: '09:00', end: '10:00', testNow: NOW } });
    assert.equal(r.status, 400);
    // xoá phòng đã có lịch → chuyển "ngưng dùng"
    r = await req(`/api/calendar54/rooms/${small}`, { method: 'DELETE', cookie: C.admin });
    assert.equal(r.data.disabled, true);
    r = await req('/api/calendar54/bookings', { method: 'POST', cookie: C.b, body: { roomId: small, title: 'Phòng ngưng', day: '2026-11-20', start: '09:00', end: '10:00', testNow: NOW } });
    assert.equal(r.status, 400); assert.match(r.data.error, /ngưng sử dụng/);
    assert.doesNotMatch(errs, /TypeError|ReferenceError/, errs);
  } finally { child.kill(); await sleep(150); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
