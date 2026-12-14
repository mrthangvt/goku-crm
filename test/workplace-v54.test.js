// V5.4 · Nơi làm việc: bảng chấm công toàn công ty (phân quyền), ngày nghỉ lễ tự đủ công, nhân sự miễn chấm công,
// công lẻ khi đi muộn / về sớm, nhắc chấm công (đúng người, không trùng, bỏ qua lễ / nghỉ), xuất Excel đúng số cột ngày.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-wp54-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', WORKPLACE_REMINDERS: '0', SKIP_LEGACY_SCAN: '1', WORKPLACE_TEST_CLOCK: '1' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PW = 'Password!123456';
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const buf = Buffer.from(await r.arrayBuffer()), t = buf.toString('utf8');
  return { status: r.status, headers: r.headers, buf, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}
const OFFICE = { lat: 10.776900, lng: 106.700900 };
const NEAR = { lat: 10.777300, lng: 106.701100 };
const at = (day, hm) => new Date(`${day}T${hm}:00+07:00`).toISOString();
const T = (day, hm) => 'testNow=' + encodeURIComponent(at(day, hm));
/** Đọc 1 tệp trong zip (.xlsx) – đủ cho tệp do server tạo (deflate, không mã hoá) */
function unzip(buf, name) {
  let off = 0;
  while (off < buf.length - 30 && buf.readUInt32LE(off) === 0x04034b50) {
    const method = buf.readUInt16LE(off + 8), csize = buf.readUInt32LE(off + 18), nlen = buf.readUInt16LE(off + 26), xlen = buf.readUInt16LE(off + 28);
    const n = buf.subarray(off + 30, off + 30 + nlen).toString('utf8'), data = buf.subarray(off + 30 + nlen + xlen, off + 30 + nlen + xlen + csize);
    if (n === name) return (method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8');
    off += 30 + nlen + xlen + csize;
  }
  return null;
}

test('V5.4 Nơi làm việc: bảng chấm công, ngày lễ, miễn chấm công, nhắc chấm công, xuất Excel', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let errs = ''; child.stderr.on('data', b => errs += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', PW], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: PW } }); assert.equal(r.status, 200, u + ' ' + r.text + errs); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: PW, mustChange: false } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    const id = { hr: await mk('hcns.lan', 'HCNS Lan', 'hr'), bod: await mk('bgd.quan', 'BGĐ Quân', 'bod'), lead: await mk('lead.sales', 'Lead Sales', 'sales_lead'), a: await mk('sales.a', 'Sales A', 'sales'), b: await mk('sales.b', 'Sales B', 'sales'), m: await mk('mkt.c', 'MKT C', 'mkt_staff') };
    const C = { admin }; for (const [k, u] of Object.entries({ hr: 'hcns.lan', bod: 'bgd.quan', lead: 'lead.sales', a: 'sales.a', b: 'sales.b', m: 'mkt.c' })) C[k] = await login(u);
    let r;
    // cấu hình: văn phòng, ca 08:00–17:30, bật nhắc chấm công 07:50 / 17:35
    r = await req('/api/workplace/config', { method: 'PUT', cookie: C.hr, body: { offices: [{ name: 'VP', ...OFFICE, radius: 150 }], shiftStart: '08:00', shiftEnd: '17:30', workDays: [1, 2, 3, 4, 5], remindEnabled: true, remindIn: '07:50', remindOut: '17:35' } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.config.remindEnabled, true); assert.equal(r.data.config.remindIn, '07:50');
    assert.equal((await req('/api/workplace/config', { method: 'PUT', cookie: C.hr, body: { remindIn: '18:00', remindOut: '17:00' } })).status, 400, 'giờ nhắc ra phải sau giờ nhắc vào');

    // ---------- Phân quyền bảng chấm công toàn công ty (máy chủ)
    for (const k of ['lead', 'a']) assert.equal((await req('/api/workplace/timesheet?month=2026-11', { cookie: C[k] })).status, 403, k + ' không xem bảng toàn công ty');
    for (const k of ['hr', 'bod', 'admin']) assert.equal((await req('/api/workplace/timesheet?month=2026-11', { cookie: C[k] })).status, 200, k + ' xem bảng toàn công ty');
    for (const k of ['lead', 'a']) assert.equal((await req('/api/workplace/export?month=2026-11&scope=all&format=xlsx', { cookie: C[k] })).status, 403, k + ' không tải bảng toàn công ty');
    r = await req('/api/workplace/timesheet?month=2026-11&scope=me', { cookie: C.a });
    assert.equal(r.status, 200); assert.equal(r.data.rows.length, 1, 'nhân viên xem bảng của riêng mình'); assert.equal(r.data.rows[0].name, 'Sales A');

    // ---------- Ngày nghỉ lễ: chỉ HCNS / Admin nhập; tự đủ công; lên Lịch công ty
    assert.equal((await req('/api/workplace/holidays', { method: 'POST', cookie: C.lead, body: { name: 'X', start: '2026-11-02' } })).status, 403);
    assert.equal((await req('/api/workplace/holidays', { method: 'POST', cookie: C.bod, body: { name: 'X', start: '2026-11-02' } })).status, 403, 'BOD chỉ xem ngày lễ');
    r = await req('/api/workplace/holidays', { method: 'POST', cookie: C.hr, body: { name: 'Lễ thử nghiệm', start: '2026-11-02', end: '2026-11-02', paid: true } });
    assert.equal(r.status, 200, r.text);
    const hol = r.data.holidays[0];
    assert.equal((await req('/api/workplace/holidays', { method: 'POST', cookie: C.hr, body: { name: 'Trùng', start: '2026-11-02' } })).status, 409, 'không nhập trùng ngày lễ');
    r = await req('/api/workplace/holidays', { method: 'POST', cookie: C.admin, body: { items: [{ name: 'Lễ thử nghiệm', start: '2026-11-02' }, { name: 'Tết Dương lịch', start: '2027-01-01' }] } });
    assert.deepEqual(r.data.skipped, ['Lễ thử nghiệm'], 'nạp hàng loạt bỏ qua ngày đã có'); assert.equal(r.data.holidays.length, 1);
    assert.equal((await req('/api/workplace/holidays?year=2026', { cookie: C.a })).data.holidays.length, 1, 'mọi người xem danh sách ngày lễ');
    const st = (await req('/api/state', { cookie: C.a })).data.data;
    const ev = st.v23Calendar.find(e => e.id === 'wp_hol_' + hol.id);
    assert.ok(ev && ev.start === '2026-11-02' && ev.kind === 'holiday' && ev.category === 'notice', 'ngày lễ lên Lịch công ty: ' + JSON.stringify(ev));
    // ngày vào làm sau ngày lễ → không được tính công lễ
    await req(`/api/workplace/profile/${id.b}`, { method: 'PUT', cookie: C.hr, body: { hireDate: '2026-11-03' } });
    // đơn nghỉ qua ngày lễ: ngày lễ không trừ phép
    r = await req('/api/workplace/requests', { method: 'POST', cookie: C.a, body: { type: 'leave', subtype: 'annual', start: '2026-11-02', end: '2026-11-03', reason: 'Nghỉ nối lễ' } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.request.days, 1, 'ngày lễ không tính vào số ngày phép');
    await req(`/api/workplace/requests/${r.data.request.id}/cancel`, { method: 'POST', cookie: C.a, body: { testNow: at('2026-10-30', '09:00') } });

    // ---------- Miễn chấm công: đủ công; đơn nghỉ không lương đã duyệt vẫn trừ công
    assert.equal((await req(`/api/workplace/profile/${id.m}`, { method: 'PUT', cookie: C.lead, body: { exempt: true } })).status, 403);
    r = await req(`/api/workplace/profile/${id.m}`, { method: 'PUT', cookie: C.hr, body: { exempt: true, exemptNote: 'Cộng tác viên làm từ xa', exemptFrom: '2026-11-01' } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.person.exempt, true); assert.equal(r.data.person.exemptFrom, '2026-11-01');
    r = await req('/api/workplace/requests', { method: 'POST', cookie: C.m, body: { type: 'leave', subtype: 'unpaid', start: '2026-11-04', reason: 'Việc riêng' } });
    assert.equal(r.status, 200, r.text);
    assert.equal((await req(`/api/workplace/requests/${r.data.request.id}/decide`, { method: 'POST', cookie: C.hr, body: { action: 'approve' } })).status, 200);

    // ---------- Chấm công: đi muộn 57 phút → công lẻ (570 − 57) / 570 = 0.9
    await req('/api/workplace/checkin', { method: 'POST', cookie: C.a, body: { kind: 'in', ...NEAR, testNow: at('2026-11-03', '08:57') } });
    await req('/api/workplace/checkin', { method: 'POST', cookie: C.a, body: { kind: 'out', ...NEAR, testNow: at('2026-11-03', '17:30') } });
    await req('/api/workplace/checkin', { method: 'POST', cookie: C.a, body: { kind: 'in', ...NEAR, testNow: at('2026-11-04', '07:58') } });
    await req('/api/workplace/checkin', { method: 'POST', cookie: C.a, body: { kind: 'out', ...NEAR, testNow: at('2026-11-04', '17:31') } });

    r = await req('/api/workplace/timesheet?month=2026-11&' + T('2026-11-05', '09:00'), { cookie: C.hr });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.days.length, 30); assert.equal(r.data.days[1].holiday, 'Lễ thử nghiệm');
    const row = n => r.data.rows.find(x => x.name === n);
    const A = row('Sales A'), B = row('Sales B'), M = row('MKT C'), L = row('Lead Sales');
    assert.equal(A.cells[1].m, 'L', 'ngày lễ → L'); assert.equal(A.cells[1].c, 1, 'ngày lễ tự đủ công');
    assert.equal(L.cells[1].m, 'L', 'lễ áp dụng toàn công ty (kể cả người không check-in)');
    assert.equal(A.cells[2].m, '0.9'); assert.equal(A.cells[2].r, 1, 'công lẻ hiển thị đỏ'); assert.equal(A.cells[2].i, '08:57');
    assert.equal(A.cells[3].m, '1'); assert.equal(A.cells[0].m, 'N', 'Chủ nhật → N');
    assert.equal(A.cells[4].m, 'x', 'hôm nay chưa chấm → x'); assert.equal(A.cells[10].m, '', 'ngày tương lai để trống');
    assert.equal(A.sum.credit, 2.9, 'tổng công = lễ 1 + 0.9 + 1');
    assert.equal(A.sum.lateEarly, 1); assert.equal(A.sum.lateMin, 57);
    assert.equal(B.cells[1].m, '–', 'chưa vào làm → không tính công lễ'); assert.equal(B.cells[2].m, 'x');
    assert.equal(M.cells[2].m, 'MC', 'miễn chấm công → MC'); assert.equal(M.cells[3].m, 'KL', 'nghỉ không lương đã duyệt vẫn trừ công');
    assert.equal(M.sum.credit, 3, 'MKT C: lễ 1 + MC 03 + MC 05 (04 nghỉ không lương)');
    assert.equal(M.exempt, true);
    // lọc phòng ban / tìm tên
    assert.ok(r.data.depts.includes('Kinh doanh'));
    r = await req('/api/workplace/timesheet?month=2026-11&dept=' + encodeURIComponent('Kinh doanh') + '&' + T('2026-11-05', '09:00'), { cookie: C.bod });
    assert.deepEqual(r.data.rows.map(x => x.name).sort(), ['Lead Sales', 'Sales A', 'Sales B']);
    r = await req('/api/workplace/timesheet?month=2026-11&q=' + encodeURIComponent('sales a'), { cookie: C.bod });
    assert.deepEqual(r.data.rows.map(x => x.name), ['Sales A'], 'tìm tên không dấu');
    // tổng hợp / hồ sơ dùng cùng cách tính
    r = await req(`/api/workplace/profile?user=${id.a}&month=2026-11&` + T('2026-11-05', '09:00'), { cookie: C.hr });
    assert.equal(r.data.summary.credit, 2.9, 'hồ sơ & bảng chấm công cùng một nguồn tính');
    r = await req('/api/workplace/overview?month=2026-11&' + T('2026-11-02', '09:00'), { cookie: C.a });
    assert.equal(r.data.todayState.kind, 'holiday', 'thẻ điểm danh ngày lễ'); assert.equal(r.data.remind.enabled, true);
    r = await req('/api/workplace/overview?month=2026-11&' + T('2026-11-05', '09:00'), { cookie: C.m });
    assert.equal(r.data.todayState.kind, 'exempt', 'thẻ điểm danh nhân sự miễn chấm công');
    assert.equal(r.data.canTimesheetAll, false);

    // ---------- Xuất Excel / CSV: đúng bố cục, đúng số cột ngày
    r = await req('/api/workplace/export?month=2026-11&scope=all&format=xlsx&' + T('2026-11-05', '09:00'), { cookie: C.bod });
    assert.equal(r.status, 200); assert.equal(r.buf.subarray(0, 2).toString(), 'PK');
    const sheet = unzip(r.buf, 'xl/worksheets/sheet1.xml');
    assert.ok(sheet && /state="frozen"/.test(sheet), 'cố định cột / dòng tiêu đề');
    const row2 = /<row r="2">(.*?)<\/row>/.exec(sheet)[1];
    const dayHeads = [...row2.matchAll(/<t xml:space="preserve">(\d\d)<\/t>/g)].map(x => x[1]);
    assert.equal(dayHeads.length, 30, 'tháng 11 có 30 cột ngày'); assert.equal(dayHeads[0], '01'); assert.equal(dayHeads[29], '30');
    const row1 = /<row r="1">(.*?)<\/row>/.exec(sheet)[1];
    assert.match(row1, /TT.*Mã NV.*Họ và tên.*Phòng ban.*Vị trí.*CN.*T2/, 'cột cố định + thứ');
    assert.match(sheet, /<c r="H\d+" s="6"><v>0.9<\/v><\/c>/, 'ô công lẻ chữ đỏ (số)');
    assert.ok(unzip(r.buf, 'xl/styles.xml').includes('FFD92D20'));
    r = await req('/api/workplace/export?month=2026-11&scope=all&format=csv&' + T('2026-11-05', '09:00'), { cookie: C.hr });
    const head = r.text.replace(/^﻿/, '').split('\r\n')[0].split(',');
    assert.equal(head.length, 5 + 30 + 8, 'CSV: 5 cột cố định + 30 ngày + 8 cột tổng');

    // ---------- Nhắc chấm công
    assert.equal((await req('/api/workplace/reminders/run', { method: 'POST', cookie: C.lead, body: {} })).status, 403);
    // B nghỉ phép cả ngày 05/11 (đã duyệt) → không nhắc
    r = await req('/api/workplace/requests', { method: 'POST', cookie: C.b, body: { type: 'leave', subtype: 'annual', start: '2026-11-05', reason: 'Việc nhà' } });
    await req(`/api/workplace/requests/${r.data.request.id}/decide`, { method: 'POST', cookie: C.lead, body: { action: 'approve' } });
    const run = async (day, hm) => (await req('/api/workplace/reminders/run', { method: 'POST', cookie: C.hr, body: { testNow: at(day, hm) } })).data;
    let x = await run('2026-11-05', '07:40');
    assert.equal(x.sent.length, 0, 'chưa đến giờ nhắc');
    x = await run('2026-11-05', '07:55');
    let who = x.sent.map(s => s.name);
    assert.ok(who.includes('Sales A') && who.includes('Lead Sales') && who.includes('HCNS Lan'), 'nhắc người chưa check-in: ' + who);
    assert.ok(!who.includes('MKT C'), 'miễn chấm công không bị nhắc');
    assert.ok(!who.includes('Sales B'), 'nghỉ phép đã duyệt không bị nhắc');
    assert.ok(x.sent.every(s => s.kind === 'in'));
    x = await run('2026-11-05', '08:10');
    assert.equal(x.sent.length, 0, 'không gửi trùng');
    await sleep(150);
    assert.ok((await req('/api/notifications?event=attendance', { cookie: C.a })).data.items.some(n => /check-in/i.test(n.title)), 'nhân viên nhận thông báo nhắc check-in');
    // A check-in → cuối ngày chỉ nhắc check-out; Lead chưa chấm gì → nhắc "chưa chấm công"
    await req('/api/workplace/checkin', { method: 'POST', cookie: C.a, body: { kind: 'in', ...NEAR, testNow: at('2026-11-05', '08:01') } });
    x = await run('2026-11-05', '17:40');
    assert.equal(x.sent.find(s => s.name === 'Sales A')?.kind, 'out', 'nhắc check-out người đã check-in');
    assert.equal(x.sent.find(s => s.name === 'Lead Sales')?.kind, 'none');
    assert.ok(!x.sent.some(s => s.name === 'MKT C' || s.name === 'Sales B'));
    assert.equal((await run('2026-11-05', '18:30')).sent.length, 0, 'không gửi trùng check-out');
    // ngày lễ / cuối tuần → bỏ qua
    x = await run('2026-11-02', '08:00'); assert.equal(x.sent.length, 0); assert.match(x.skipped, /lễ/);
    x = await run('2026-11-07', '08:00'); assert.equal(x.sent.length, 0, 'thứ Bảy không nhắc');
    // tuỳ chọn riêng: tắt nhắc / giờ riêng
    r = await req('/api/workplace/my-reminder', { method: 'PUT', cookie: C.lead, body: { on: false } });
    assert.equal(r.data.remind.on, false);
    r = await req('/api/workplace/my-reminder', { method: 'PUT', cookie: C.a, body: { on: true, in: '08:05' } });
    assert.equal(r.data.remind.in, '08:05');
    x = await run('2026-11-06', '07:55'); who = x.sent.map(s => s.name);
    assert.ok(!who.includes('Lead Sales'), 'người tắt nhắc không bị nhắc'); assert.ok(!who.includes('Sales A'), 'giờ nhắc riêng 08:05 chưa tới');
    x = await run('2026-11-06', '08:06'); assert.deepEqual(x.sent.map(s => s.name), ['Sales A']);
    // tắt nhắc toàn công ty
    await req('/api/workplace/config', { method: 'PUT', cookie: C.admin, body: { remindEnabled: false } });
    x = await run('2026-11-09', '07:55'); assert.equal(x.sent.length, 0); assert.match(x.skipped, /tắt/);

    // ---------- Sửa / xoá ngày lễ → cập nhật / gỡ khỏi Lịch công ty, công trở lại bình thường
    r = await req(`/api/workplace/holidays/${hol.id}`, { method: 'PUT', cookie: C.hr, body: { name: 'Lễ đổi tên' } });
    assert.equal(r.data.holiday.name, 'Lễ đổi tên');
    assert.equal((await req('/api/state', { cookie: C.a })).data.data.v23Calendar.find(e => e.id === 'wp_hol_' + hol.id).title, 'Nghỉ lễ: Lễ đổi tên');
    assert.equal((await req(`/api/workplace/holidays/${hol.id}`, { method: 'DELETE', cookie: C.lead })).status, 403);
    assert.equal((await req(`/api/workplace/holidays/${hol.id}`, { method: 'DELETE', cookie: C.hr })).status, 200);
    assert.ok(!(await req('/api/state', { cookie: C.a })).data.data.v23Calendar.some(e => e.id === 'wp_hol_' + hol.id), 'xoá ngày lễ → gỡ khỏi lịch');
    r = await req('/api/workplace/timesheet?month=2026-11&q=sales%20a&' + T('2026-11-05', '09:00'), { cookie: C.hr });
    assert.equal(r.data.rows[0].cells[1].m, 'x', 'bỏ ngày lễ → ngày đó thành chưa chấm công');
  } finally { child.kill(); }
});
