// V5.2 · Nơi làm việc: chấm công GPS, đơn từ & luồng duyệt, Việc cần làm cho người duyệt, Lịch công ty, phân quyền xuất bảng công
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-wp52-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', SKIP_LEGACY_SCAN: '1', WORKPLACE_TEST_CLOCK: '1' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PW = 'Password!123456';
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const buf = Buffer.from(await r.arrayBuffer()), t = buf.toString('utf8');
  return { status: r.status, headers: r.headers, buf, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}
// Văn phòng ở Q.1 TP.HCM; điểm cách ~50 m (trong vùng) và ~2 km (ngoài vùng)
const OFFICE = { lat: 10.776900, lng: 106.700900 };
const NEAR = { lat: 10.777300, lng: 106.701100 };
const FAR = { lat: 10.794900, lng: 106.700900 };
const at = (day, hm) => new Date(`${day}T${hm}:00+07:00`).toISOString();

test('V5.2 Nơi làm việc: GPS, đơn từ, người duyệt, việc cần làm, lịch công ty, xuất bảng công', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let errs = ''; child.stderr.on('data', b => errs += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', PW], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: PW } }); assert.equal(r.status, 200, u + ' ' + r.text + errs); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role, extra = {}) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: PW, mustChange: false, ...extra } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    // vai trò HCNS mới
    assert.equal((await req('/api/users', { cookie: admin })).data.roles.hr, 'Hành chính nhân sự');
    const id = {
      hr: await mk('hcns.lan', 'HCNS Lan', 'hr'), bod: await mk('bgd.quan', 'BGĐ Quân', 'bod'),
      lead: await mk('lead.sales', 'Lead Sales', 'sales_lead'), a: await mk('sales.a', 'Sales A', 'sales'), b: await mk('sales.b', 'Sales B', 'sales'),
      mlead: await mk('lead.mkt', 'Lead MKT', 'mkt_lead'), m: await mk('mkt.c', 'MKT C', 'mkt_staff')
    };
    const C = {}; for (const [k, u] of Object.entries({ hr: 'hcns.lan', bod: 'bgd.quan', lead: 'lead.sales', a: 'sales.a', b: 'sales.b', mlead: 'lead.mkt', m: 'mkt.c' })) C[k] = await login(u);
    const state = async ck => (await req('/api/state', { cookie: ck })).data.data;
    let r;

    // ---------- Cấu hình: chỉ HCNS / Admin sửa
    r = await req('/api/workplace/config', { method: 'PUT', cookie: C.a, body: { offices: [{ name: 'X', ...OFFICE, radius: 999 }] } });
    assert.equal(r.status, 403, 'nhân viên không sửa cấu hình');
    r = await req('/api/workplace/config', { method: 'PUT', cookie: C.bod, body: { annualLeave: 20 } });
    assert.equal(r.status, 403, 'BOD chỉ xem cấu hình');
    r = await req('/api/workplace/config', { method: 'PUT', cookie: C.hr, body: { offices: [{ name: 'Văn phòng Bình Trưng', address: 'Số 12 đường số 3', ...OFFICE, radius: 150 }], shiftStart: '08:00', shiftEnd: '17:30', annualLeave: 12, workDays: [1, 2, 3, 4, 5] } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.config.offices[0].radius, 150);

    // ---------- Chấm công GPS: trong / ngoài bán kính, đi muộn, về sớm, giờ máy chủ
    r = await req('/api/workplace/checkin', { method: 'POST', cookie: C.a, body: { kind: 'in', ...NEAR, accuracy: 12, testNow: at('2026-10-20', '08:20'), clientTime: '07:00' } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.status, 'valid', 'trong bán kính → hợp lệ');
    assert.ok(r.data.distance < 150 && r.data.distance > 20, 'khoảng cách Haversine ~50 m: ' + r.data.distance);
    assert.equal(r.data.record.checkIn, '08:20', 'giờ check-in lấy theo máy chủ (không theo trình duyệt)');
    assert.equal(r.data.record.lateMin, 20, 'đi muộn 20 phút');
    r = await req('/api/workplace/checkin', { method: 'POST', cookie: C.a, body: { kind: 'in', ...NEAR, testNow: at('2026-10-20', '08:30') } });
    assert.equal(r.status, 409, 'không check-in 2 lần');
    r = await req('/api/workplace/checkin', { method: 'POST', cookie: C.a, body: { kind: 'out', ...NEAR, testNow: at('2026-10-20', '17:00') } });
    assert.equal(r.data.record.earlyMin, 30, 'về sớm 30 phút');
    r = await req('/api/workplace/checkin', { method: 'POST', cookie: C.b, body: { kind: 'in', ...FAR, testNow: at('2026-10-20', '07:55') } });
    assert.equal(r.data.status, 'outside', 'ngoài bán kính → ngoài vùng');
    assert.ok(r.data.distance > 1500, 'cách ~2 km');
    r = await req('/api/workplace/checkin', { method: 'POST', cookie: C.b, body: { kind: 'in', testNow: at('2026-10-20', '07:56') } });
    assert.equal(r.status, 400, 'không có GPS → báo lỗi rõ');
    assert.match(r.data.error, /GPS/);
    r = await req('/api/workplace/gps-test', { method: 'POST', cookie: C.m, body: NEAR });
    assert.equal(r.data.valid, true, 'xem thử kiểm tra GPS');

    // ---------- Quyền xem / xuất ngày công
    r = await req(`/api/workplace/attendance?user=${id.b}&month=2026-10`, { cookie: C.a });
    assert.equal(r.status, 403, 'nhân viên không xem công người khác');
    r = await req(`/api/workplace/profile?user=${id.a}&month=2026-10`, { cookie: C.lead });
    assert.equal(r.status, 403, 'trưởng phòng cũng không xem bảng công người khác');
    assert.equal((await req('/api/workplace/export?month=2026-10&scope=all', { cookie: C.a })).status, 403, 'nhân viên không xuất bảng công công ty');
    assert.equal((await req('/api/workplace/export?month=2026-10&scope=all', { cookie: C.lead })).status, 403, 'trưởng phòng không xuất bảng công công ty');
    r = await req('/api/workplace/export?month=2026-10&scope=me&format=csv&testNow=' + encodeURIComponent(at('2026-10-21', '09:00')), { cookie: C.a });
    assert.equal(r.status, 200);
    assert.equal(r.buf.subarray(0, 3).toString('hex'), 'efbbbf', 'CSV có BOM UTF-8');
    assert.match(r.text, /Sales A/); assert.doesNotMatch(r.text, /Sales B/, 'xuất của mình không lẫn người khác');
    assert.match(r.text, /20\/10\/2026,T3,08:20,17:00/);
    r = await req('/api/workplace/export?month=2026-10&scope=all&format=csv', { cookie: C.hr });
    assert.equal(r.status, 200, 'HCNS xuất toàn công ty');
    assert.match(r.text, /Sales A/); assert.match(r.text, /Sales B/); assert.match(r.text, /Lead MKT/);
    r = await req('/api/workplace/export?month=2026-10&scope=all&format=xlsx', { cookie: C.bod });
    assert.equal(r.status, 200, 'BOD xuất toàn công ty (Excel)');
    assert.equal(r.buf.subarray(0, 2).toString(), 'PK', 'tệp .xlsx (zip)');
    assert.equal((await req(`/api/workplace/profile?user=${id.b}&month=2026-10`, { cookie: C.hr })).status, 200, 'HCNS xem hồ sơ mọi người');
    r = await req(`/api/workplace/profile/${id.a}`, { method: 'PUT', cookie: C.hr, body: { code: 'SAL-001', hireDate: '2024-08-01', shift: 'Hành chính' } });
    assert.equal(r.data.person.code, 'SAL-001');
    assert.equal((await req(`/api/workplace/profile/${id.a}`, { method: 'PUT', cookie: C.lead, body: { code: 'X' } })).status, 403);

    // ---------- Đơn xin nghỉ của nhân viên → trưởng phòng được giao duyệt (Việc cần làm), phòng khác không duyệt được
    r = await req('/api/workplace/requests', { method: 'POST', cookie: C.a, body: { type: 'leave', subtype: 'annual', start: '2026-10-26', end: '2026-10-27', reason: 'Việc gia đình' } });
    assert.equal(r.status, 200, r.text);
    const leave = r.data.request;
    assert.equal(leave.status, 'pending'); assert.equal(leave.days, 2); assert.deepEqual(leave.approvers, ['Lead Sales']);
    let st = await state(C.lead);
    let task = st.tasks.find(t => t.id === 'wp_req_' + leave.id);
    assert.ok(task && !task.done, 'việc "Duyệt đơn" xuất hiện cho trưởng phòng');
    assert.deepEqual(task.owners, ['Lead Sales']);
    assert.match(task.text, /Duyệt đơn xin nghỉ – Sales A \(26\/10–27\/10\)/);
    assert.ok(!(await state(C.b)).tasks.some(t => t.id === 'wp_req_' + leave.id), 'nhân viên khác không thấy việc duyệt');
    assert.ok(!(await state(C.mlead)).tasks.some(t => t.id === 'wp_req_' + leave.id), 'trưởng phòng khác không nhận việc');
    r = await req(`/api/workplace/requests/${leave.id}/decide`, { method: 'POST', cookie: C.mlead, body: { action: 'approve' } });
    assert.equal(r.status, 404, 'trưởng phòng MKT không thấy / không duyệt đơn phòng Sales');
    assert.equal((await req(`/api/workplace/requests/${leave.id}`, { cookie: C.m })).status, 404, 'nhân viên khác không xem đơn');
    assert.equal((await req(`/api/workplace/requests/${leave.id}/decide`, { method: 'POST', cookie: C.a, body: { action: 'approve' } })).status, 403, 'không tự duyệt');
    r = await req('/api/workplace/requests?forMe=1', { cookie: C.lead });
    assert.ok(r.data.requests.some(x => x.id === leave.id && x.canDecide), 'đơn nằm trong danh sách chờ trưởng phòng duyệt');
    assert.equal((await req('/api/workplace/summary', { cookie: C.lead })).data.pendingForMe, 1, 'badge menu: 1 đơn chờ duyệt');
    await sleep(150);
    assert.ok((await req('/api/notifications?event=workplace', { cookie: C.lead })).data.items.some(n => /chờ anh\/chị duyệt/.test(n.title)), 'người duyệt nhận thông báo đơn mới');
    r = await req(`/api/workplace/requests/${leave.id}/decide`, { method: 'POST', cookie: C.lead, body: { action: 'approve', note: 'OK' } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.request.status, 'approved');
    st = await state(C.lead);
    task = st.tasks.find(t => t.id === 'wp_req_' + leave.id);
    assert.ok(task.done, 'duyệt xong → việc tự hoàn thành');
    const ev = st.v23Calendar.find(e => e.id === 'wp_' + leave.id);
    assert.ok(ev && ev.source === 'workplace' && ev.category === 'leave' && ev.start === '2026-10-26' && ev.end === '2026-10-27', 'đơn nghỉ đã duyệt lên Lịch công ty: ' + JSON.stringify(ev));
    assert.equal((await state(C.m)).v23Calendar.filter(e => e.id === 'wp_' + leave.id).length, 1, 'mọi người thấy lịch nghỉ (1 sự kiện, không trùng)');
    await sleep(150);
    assert.ok((await req('/api/notifications?event=workplace', { cookie: C.a })).data.items.some(n => /được duyệt/.test(n.title)), 'người gửi nhận kết quả');
    assert.equal((await req(`/api/workplace/requests/${leave.id}/decide`, { method: 'POST', cookie: C.hr, body: { action: 'reject' } })).status, 409, 'đơn đã duyệt không duyệt lại');
    // trùng ngày
    assert.equal((await req('/api/workplace/requests', { method: 'POST', cookie: C.a, body: { type: 'leave', subtype: 'unpaid', start: '2026-10-27', reason: 'x' } })).status, 400, 'không gửi đơn nghỉ trùng ngày');
    // huỷ đơn đã duyệt → gỡ khỏi lịch
    r = await req(`/api/workplace/requests/${leave.id}/cancel`, { method: 'POST', cookie: C.a, body: { testNow: at('2026-10-21', '09:00') } });
    assert.equal(r.status, 200, r.text);
    assert.ok(!(await state(C.a)).v23Calendar.some(e => e.id === 'wp_' + leave.id), 'huỷ đơn → gỡ sự kiện lịch');

    // ---------- Trưởng phòng gửi đơn → HCNS duyệt; yêu cầu bổ sung → gửi lại → mở lại việc
    r = await req('/api/workplace/requests', { method: 'POST', cookie: C.lead, body: { type: 'absence', start: '2026-10-23', half: 'am', reason: 'Khám bệnh' } });
    const abs = r.data.request;
    assert.deepEqual(abs.approvers, ['HCNS Lan'], 'trưởng phòng gửi → HCNS duyệt');
    assert.ok((await state(C.hr)).tasks.some(t => t.id === 'wp_req_' + abs.id && !t.done), 'HCNS nhận việc duyệt');
    r = await req(`/api/workplace/requests/${abs.id}/decide`, { method: 'POST', cookie: C.hr, body: { action: 'need_info' } });
    assert.equal(r.status, 400, 'yêu cầu bổ sung phải có nội dung');
    r = await req(`/api/workplace/requests/${abs.id}/decide`, { method: 'POST', cookie: C.hr, body: { action: 'need_info', note: 'Bổ sung giấy khám' } });
    assert.equal(r.data.request.status, 'need_info');
    assert.ok((await state(C.hr)).tasks.find(t => t.id === 'wp_req_' + abs.id).done, 'chờ bổ sung → việc tạm xong');
    r = await req(`/api/workplace/requests/${abs.id}`, { method: 'PUT', cookie: C.lead, body: { start: '2026-10-23', half: 'am', reason: 'Khám bệnh – có giấy hẹn' } });
    assert.equal(r.data.request.status, 'pending', 'gửi lại → chờ duyệt');
    assert.ok(!(await state(C.hr)).tasks.find(t => t.id === 'wp_req_' + abs.id).done, 'việc duyệt mở lại');
    r = await req(`/api/workplace/requests/${abs.id}/decide`, { method: 'POST', cookie: C.bod, body: { action: 'approve' } });
    assert.equal(r.status, 200, 'Ban giám đốc cũng duyệt được');
    assert.ok((await state(C.hr)).tasks.find(t => t.id === 'wp_req_' + abs.id).done, 'người khác duyệt → việc của HCNS cũng xong');

    // ---------- Từ chối: không lên lịch; công tác đã duyệt → check-in ngoài vùng hợp lệ "Theo điểm công tác"
    r = await req('/api/workplace/requests', { method: 'POST', cookie: C.m, body: { type: 'leave', subtype: 'unpaid', start: '2026-10-28', reason: 'Việc riêng' } });
    const lm = r.data.request;
    assert.deepEqual(lm.approvers, ['Lead MKT']);
    assert.equal((await req(`/api/workplace/requests/${lm.id}/decide`, { method: 'POST', cookie: C.lead, body: { action: 'approve' } })).status, 404, 'trưởng phòng Sales không duyệt đơn MKT');
    r = await req(`/api/workplace/requests/${lm.id}/decide`, { method: 'POST', cookie: C.mlead, body: { action: 'reject', note: 'Dự án đang gấp' } });
    assert.equal(r.data.request.status, 'rejected');
    assert.ok(!(await state(C.m)).v23Calendar.some(e => e.id === 'wp_' + lm.id), 'đơn bị từ chối không lên lịch');
    r = await req('/api/workplace/requests', { method: 'POST', cookie: C.b, body: { type: 'trip', start: '2026-10-21', end: '2026-10-21', place: 'TT Capital · site tour', reason: 'Khảo sát' } });
    const trip = r.data.request;
    await req(`/api/workplace/requests/${trip.id}/decide`, { method: 'POST', cookie: C.lead, body: { action: 'approve' } });
    r = await req('/api/workplace/checkin', { method: 'POST', cookie: C.b, body: { kind: 'in', ...FAR, testNow: at('2026-10-21', '08:03') } });
    assert.equal(r.data.status, 'trip', 'có đơn công tác đã duyệt → hợp lệ theo điểm công tác');
    assert.equal(r.data.record.status, 'trip'); assert.equal(r.data.record.place, 'TT Capital · site tour');
    assert.ok((await state(C.a)).v23Calendar.some(e => e.id === 'wp_' + trip.id && e.category === 'work'), 'công tác lên lịch công ty');

    // ---------- Check-in/out bù: duyệt → ghi nhận vào bảng công
    r = await req('/api/workplace/requests', { method: 'POST', cookie: C.b, body: { type: 'adjust', start: '2026-10-20', startTime: '07:55', endTime: '17:45', reason: 'Quên bật GPS', testNow: at('2026-10-21', '09:00') } });
    assert.equal(r.status, 200, r.text);
    const adj = r.data.request;
    r = await req(`/api/workplace/requests/${adj.id}/decide`, { method: 'POST', cookie: C.hr, body: { action: 'approve' } });
    assert.equal(r.data.request.status, 'recorded', 'đơn check-in/out → Đã ghi nhận');
    r = await req(`/api/workplace/profile?month=2026-10&testNow=${encodeURIComponent(at('2026-10-21', '18:00'))}`, { cookie: C.b });
    const d20 = r.data.days.find(d => d.day === '2026-10-20');
    assert.equal(d20.kind, 'work'); assert.equal(d20.att.status, 'adjusted'); assert.equal(d20.att.checkOut, '17:45');
    assert.equal(r.data.days.find(d => d.day === '2026-10-21').kind, 'trip');
    assert.equal(r.data.summary.credit, 2, 'tổng công: 1 ngày điều chỉnh + 1 ngày công tác');

    // ---------- Tăng ca + đề xuất chi + tổng quan
    r = await req('/api/workplace/requests', { method: 'POST', cookie: C.a, body: { type: 'overtime', start: '2026-10-21', startTime: '18:00', endTime: '21:30', project: 'Tour 360 Genesis', reason: 'Kịp bàn giao' } });
    assert.equal(r.data.request.hours, 3.5);
    await req(`/api/workplace/requests/${r.data.request.id}/decide`, { method: 'POST', cookie: C.lead, body: { action: 'approve' } });
    r = await req('/api/workplace/requests', { method: 'POST', cookie: C.a, body: { type: 'expense', start: '2026-10-21', amount: 350000, title: 'Taxi đi khảo sát' } });
    assert.equal(r.data.request.status, 'waiting', 'đề xuất chi → Chờ tích hợp');
    assert.ok(!(await state(C.lead)).tasks.some(t => t.id === 'wp_req_' + r.data.request.id), 'đề xuất chi không tạo việc duyệt');
    r = await req('/api/workplace/overview?month=2026-10&testNow=' + encodeURIComponent(at('2026-10-21', '18:00')), { cookie: C.a });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.summary.otHours, 3.5);
    assert.equal(r.data.kpi.scope, 'me');
    assert.equal(r.data.deptRates, null, 'nhân viên không xem tỷ lệ theo bộ phận');
    assert.ok(r.data.requests.every(x => x.userId === id.a), 'nhân viên chỉ thấy đơn của mình');
    r = await req('/api/workplace/overview?month=2026-10', { cookie: C.hr });
    assert.equal(r.data.kpi.scope, 'all'); assert.ok(Array.isArray(r.data.deptRates));
    assert.ok(r.data.requests.length >= 6, 'HCNS thấy đơn toàn công ty');
    assert.equal((await req('/api/workplace/attendance?scope=all', { cookie: C.lead })).status, 403);
    assert.equal((await req('/api/workplace/attendance?scope=all&day=2026-10-20', { cookie: C.hr })).data.rows.length, 2);
  } finally { child.kill(); }
});
