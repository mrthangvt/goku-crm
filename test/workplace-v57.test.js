// V5.7 · Nơi làm việc – Danh sách nhân sự: quyền đọc / ghi theo vai trò (máy chủ), tự tạo hồ sơ từ tài khoản CRM
// (kể cả sau khởi động lại), đồng bộ Mã NV / Ngày vào / Phòng ban với users.hr_*, nhập Excel (mới / cập nhật / lỗi, tiêu đề
// kiểu 1Office, ngày serial, nhập lại không trùng), thao tác hàng loạt, nhãn, lịch sử, xuất Excel / CSV theo bộ lọc / dòng chọn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-wp57-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', WORKPLACE_REMINDERS: '0', SKIP_LEGACY_SCAN: '1' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PW = 'Password!123456';
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const buf = Buffer.from(await r.arrayBuffer()), t = buf.toString('utf8');
  return { status: r.status, headers: r.headers, buf, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}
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
async function boot() {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.errs = ''; child.stderr.on('data', b => child.errs += b);
  for (let i = 0; i < 100; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
  return child;
}
const stop = c => new Promise(r => { c.once('exit', r); c.kill(); setTimeout(r, 3000); });

test('V5.7 Danh sách nhân sự: quyền, tự tạo hồ sơ, nhập / xuất Excel, hàng loạt, lịch sử', { skip: ok ? false : 'thiếu express' }, async () => {
  let child = await boot();
  try {
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', PW], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: PW } }); assert.equal(r.status, 200, u + ' ' + r.text + child.errs); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: PW, mustChange: false } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    const id = { hr: await mk('hcns.lan', 'HCNS Lan', 'hr'), bod: await mk('bgd.quan', 'BGĐ Quân', 'bod'), lead: await mk('lead.sales', 'Lead Sales', 'sales_lead'), a: await mk('sales.a', 'Sales A', 'sales'), acc: await mk('ke.toan', 'Kế Toán', 'accountant') };
    const C = { admin }; for (const [k, u] of Object.entries({ hr: 'hcns.lan', bod: 'bgd.quan', lead: 'lead.sales', a: 'sales.a', acc: 'ke.toan' })) C[k] = await login(u);
    let r;

    // ---------- HR cũ (V5.2) đặt trên tài khoản trước khi có hồ sơ → hồ sơ tự tạo lấy dữ liệu đó
    r = await req(`/api/workplace/profile/${id.a}`, { method: 'PUT', cookie: C.hr, body: { code: 'SA01', hireDate: '2024-03-01', dept: 'Kinh doanh HN' } });
    assert.equal(r.status, 200, r.text);
    r = await req('/api/workplace/employees', { cookie: C.hr });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.full, true);
    const byUser = uid => r.data.employees.find(e => e.userId === uid);
    for (const k of Object.keys(id)) assert.ok(byUser(id[k]), 'tự tạo hồ sơ cho ' + k);
    assert.equal(r.data.employees.filter(e => e.userId).length, 6, 'admin + 5 tài khoản, không trùng');
    const ea = byUser(id.a);
    assert.equal(ea.code, 'SA01'); assert.equal(ea.hireDate, '2024-03-01'); assert.equal(ea.dept, 'Kinh doanh HN'); assert.equal(ea.status, 'working'); assert.equal(ea.rank, 'Nhân viên');
    assert.equal(byUser(id.lead).rank, 'Trưởng phòng');
    assert.equal(byUser(id.hr).dept, 'Hành chính nhân sự');

    // ---------- quyền: vai trò khác chỉ thấy danh bạ cơ bản; mọi API ghi / nhập / xuất / lịch sử → 403
    for (const k of ['a', 'lead', 'acc']) {
      const x = await req('/api/workplace/employees', { cookie: C[k] });
      assert.equal(x.status, 200); assert.equal(x.data.full, false); assert.deepEqual(x.data.labels, []); assert.deepEqual(x.data.users, []);
      for (const e of x.data.employees) for (const f of ['birthDate', 'gender', 'signature', 'signatureNote', 'phone', 'email', 'note', 'labels', 'attCode', 'hireDate', 'userId']) assert.equal(e[f], undefined, `${k} không thấy ${f}`);
      assert.ok(x.data.employees.find(e => e.self && e.name === { a: 'Sales A', lead: 'Lead Sales', acc: 'Kế Toán' }[k]), 'đánh dấu hồ sơ của mình');
      assert.equal((await req('/api/workplace/employees', { method: 'POST', cookie: C[k], body: { name: 'X' } })).status, 403);
      assert.equal((await req(`/api/workplace/employees/${ea.id}`, { method: 'PUT', cookie: C[k], body: { dept: 'Y' } })).status, 403);
      assert.equal((await req(`/api/workplace/employees/${ea.id}`, { method: 'DELETE', cookie: C[k] })).status, 403);
      assert.equal((await req('/api/workplace/employees/import', { method: 'POST', cookie: C[k], body: { matrix: [['Họ và tên'], ['A']] } })).status, 403);
      assert.equal((await req('/api/workplace/employees/export', { cookie: C[k] })).status, 403);
      assert.equal((await req('/api/workplace/employees/bulk', { method: 'POST', cookie: C[k], body: { ids: [ea.id], action: 'dept', dept: 'Z' } })).status, 403);
      assert.equal((await req(`/api/workplace/employees/${ea.id}/history`, { cookie: C[k] })).status, 403);
      assert.equal((await req('/api/workplace/employee-labels', { method: 'POST', cookie: C[k], body: { name: 'N' } })).status, 403);
    }
    assert.equal((await req('/api/workplace/employees')).status, 401, 'chưa đăng nhập');
    for (const k of ['bod', 'admin']) assert.equal((await req('/api/workplace/employees', { cookie: C[k] })).data.full, true, k + ' xem đủ');

    // ---------- thêm / sửa tay + đồng bộ 2 chiều với users.hr_*
    r = await req('/api/workplace/employees', { method: 'POST', cookie: C.hr, body: { name: 'Nguyễn Thị Không Login', code: 'NV900', dept: 'Sản xuất', birthDate: '12/01/1997', gender: 'Nữ', phone: '0901 234 567', status: 'Chờ nhận việc' } });
    assert.equal(r.status, 200, r.text);
    const nolog = r.data.employee;
    assert.equal(nolog.birthDate, '1997-01-12'); assert.equal(nolog.status, 'pending'); assert.equal(nolog.userId, null);
    assert.equal((await req('/api/workplace/employees', { method: 'POST', cookie: C.hr, body: { name: 'Trùng', code: 'nv900' } })).status, 409, 'Mã NV không phân biệt hoa thường');
    assert.equal((await req('/api/workplace/employees', { method: 'POST', cookie: C.hr, body: { code: 'NV901' } })).status, 400, 'thiếu họ tên');
    assert.equal((await req('/api/workplace/employees', { method: 'POST', cookie: C.hr, body: { name: 'Sai ngày', birthDate: '31/02/2000' } })).status, 400);
    r = await req(`/api/workplace/employees/${ea.id}`, { method: 'PUT', cookie: C.hr, body: { code: 'SA02', hireDate: '2024-04-15', dept: 'Kinh doanh HCM', phone: '0988' } });
    assert.equal(r.status, 200, r.text);
    r = await req(`/api/workplace/people`, { cookie: C.hr });
    const pa = r.data.people.find(p => p.id === id.a);
    assert.equal(pa.code, 'SA02', 'Mã NV ghi lại users.hr_code'); assert.equal(pa.hireDate, '2024-04-15'); assert.equal(pa.deptLabel, 'Kinh doanh HCM');
    r = await req(`/api/workplace/profile/${id.a}`, { method: 'PUT', cookie: C.hr, body: { code: 'SA03' } });
    assert.equal(r.status, 200);
    r = await req('/api/workplace/employees', { cookie: C.hr });
    assert.equal(r.data.employees.find(e => e.id === ea.id).code, 'SA03', 'sửa Hồ sơ kiểu cũ → cập nhật hồ sơ nhân sự');
    // không xoá được hồ sơ gắn tài khoản đang hoạt động; xoá được hồ sơ không tài khoản
    assert.equal((await req(`/api/workplace/employees/${ea.id}`, { method: 'DELETE', cookie: C.hr })).status, 409);

    // ---------- lịch sử thay đổi
    r = await req(`/api/workplace/employees/${ea.id}/history`, { cookie: C.bod });
    assert.equal(r.status, 200);
    const h = r.data.history;
    assert.ok(h.some(x => x.by === 'HCNS Lan' && x.changes.some(c => c.k === 'dept' && c.to === 'Kinh doanh HCM')), JSON.stringify(h));
    assert.ok(h.some(x => x.action === 'profile' && x.changes.some(c => c.to === 'SA03')));
    assert.ok(h.some(x => x.action === 'auto'));

    // ---------- nhập Excel: tiêu đề kiểu 1Office (có dòng tiêu đề phía trên), ngày serial, trạng thái, lỗi
    const matrix = [
      ['DANH SÁCH NHÂN SỰ'], [],
      ['Mã NV', 'Mã chấm công', 'Họ và tên', 'Phòng ban', 'Vị trí', 'Chức vụ', 'Ngày vào', 'Chữ ký số', 'Ngay sinh', 'Gioi tinh', 'Trạng thái', 'Nhãn', 'Cột lạ'],
      ['LVT', '1', 'Lê Việt Thắng', 'Phòng Giám đốc', 'CEO', 'Chủ tịch HĐQT', '04/10/2021', 'Có', 35442, 'Nam', 'Đang làm việc', 'Ban lãnh đạo', 'x'],
      ['LDH', 'HN.512', 'Lê Đình Hùng', 'Phòng Triển khai Hà Nội', 'Chuyên viên Triển khai', 'Chuyên viên', 43746, '', '28/09/1990', 'Nam', 'nghi thai san', 'Triển khai, Hà Nội', ''],
      ['SA03', '77', 'Sales A', 'Kinh doanh HCM', 'Sales', 'Nhân viên', '', 'Không', '01/01/1996', 'Nữ', '', '', ''],
      ['NV900', '', 'Nguyễn Thị Không Login', '', '', '', '', '', '', '', 'Nghỉ việc', '', ''],
      ['ERR1', '', '', 'Thiếu tên', '', '', '', '', '', '', '', '', ''],
      ['ERR2', '', 'Ngày sai', '', '', '', '32/13/2020', '', '', '', '', '', ''],
      ['ERR3', '', 'Trạng thái lạ', '', '', '', '', '', '', '', 'Đi chơi', '', ''],
      ['LVT', '', 'Trùng mã', '', '', '', '', '', '', '', '', '', ''],
      ['', '', '', '', '', '', '', '', '', '', '', '', '']
    ];
    r = await req('/api/workplace/employees/import', { method: 'POST', cookie: C.hr, body: { matrix } });
    assert.equal(r.status, 200, r.text);
    const p = r.data.plan;
    assert.equal(r.data.dryRun, true); assert.equal(p.headerRow, 3); assert.deepEqual(p.unknown, ['Cột lạ']);
    assert.deepEqual(p.summary, { total: 8, new: 2, update: 2, same: 0, error: 4 }, JSON.stringify(p.rows.map(x => [x.line, x.action, x.errors])));
    const at = n => p.rows.find(x => x.line === n);
    assert.equal(at(4).action, 'new'); assert.equal(at(4).data.birthDate, '1997-01-12'); assert.equal(at(5).data.hireDate, '2019-10-08');
    assert.equal(at(6).action, 'update'); assert.equal(at(6).id, ea.id); assert.ok(at(6).changes.some(c => c.k === 'gender'));
    assert.match(at(8).errors.join(), /họ và tên/i); assert.match(at(9).errors.join(), /Ngày vào/); assert.match(at(10).errors.join(), /trạng thái lạ/); assert.match(at(11).errors.join(), /Trùng Mã NV "LVT"/);
    // xem trước không ghi gì
    assert.equal((await req('/api/workplace/employees', { cookie: C.hr })).data.employees.length, 7);
    r = await req('/api/workplace/employees/import', { method: 'POST', cookie: C.hr, body: { matrix, dryRun: false } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.data.result, { created: 2, updated: 2, same: 0, errors: 4 });
    r = await req('/api/workplace/employees', { cookie: C.hr });
    let list = r.data.employees;
    assert.equal(list.length, 9);
    const lvt = list.find(e => e.code === 'LVT'), ldh = list.find(e => e.code === 'LDH');
    assert.equal(lvt.signature, true); assert.equal(lvt.hireDate, '2021-10-04'); assert.equal(ldh.status, 'maternity');
    assert.deepEqual(ldh.labelNames.sort(), ['Hà Nội', 'Triển khai']);
    assert.equal(r.data.labels.length, 3, 'tự tạo nhãn mới khi nhập');
    assert.equal(list.find(e => e.id === ea.id).attCode, '77'); assert.equal(list.find(e => e.id === ea.id).gender, 'Nữ');
    assert.equal(list.find(e => e.id === ea.id).dept, 'Kinh doanh HCM', 'ô trống / giữ nguyên');
    assert.equal(list.find(e => e.id === nolog.id).status, 'quit');
    assert.deepEqual(r.data.counts, { all: 9, working: 7, maternity: 1, quit: 1, pending: 0 });
    // nhập lại cùng tệp → không trùng (mọi dòng hợp lệ = không đổi)
    r = await req('/api/workplace/employees/import', { method: 'POST', cookie: C.hr, body: { matrix, dryRun: false } });
    assert.deepEqual(r.data.result, { created: 0, updated: 0, same: 4, errors: 4 });
    assert.equal((await req('/api/workplace/employees', { cookie: C.hr })).data.employees.length, 9);
    // thiếu cột Họ và tên
    assert.equal((await req('/api/workplace/employees/import', { method: 'POST', cookie: C.hr, body: { matrix: [['Mã', 'Phòng'], ['A', 'B']] } })).status, 400);
    // khớp theo họ tên với hồ sơ chưa có Mã NV (vd tài khoản CRM chưa nhập mã)
    r = await req('/api/workplace/employees/import', { method: 'POST', cookie: C.hr, body: { matrix: [['Mã NV', 'Họ tên', 'Ngày vào'], ['HR01', 'hcns lan', '2/1/2023']], dryRun: false } });
    assert.deepEqual(r.data.result, { created: 0, updated: 1, same: 0, errors: 0 }, JSON.stringify(r.data.plan.rows));
    r = await req('/api/workplace/people', { cookie: C.hr });
    assert.equal(r.data.people.find(x => x.id === id.hr).code, 'HR01', 'nhập Excel → users.hr_code');
    assert.equal(r.data.people.find(x => x.id === id.hr).hireDate, '2023-01-02');

    // ---------- nhãn & thao tác hàng loạt
    r = await req('/api/workplace/employee-labels', { method: 'POST', cookie: C.hr, body: { name: 'Thử việc', color: '#e8590c' } });
    assert.equal(r.status, 200); const lb = r.data.label.id;
    assert.equal((await req('/api/workplace/employee-labels', { method: 'POST', cookie: C.hr, body: { name: 'thử việc' } })).status, 409);
    r = await req('/api/workplace/employees/bulk', { method: 'POST', cookie: C.hr, body: { ids: [lvt.id, ldh.id], action: 'labels', add: [lb] } });
    assert.equal(r.data.updated, 2);
    r = await req('/api/workplace/employees/bulk', { method: 'POST', cookie: C.bod, body: { ids: [lvt.id, ea.id], action: 'dept', dept: 'Phòng Mới' } });
    assert.equal(r.data.updated, 2);
    r = await req('/api/workplace/employees/bulk', { method: 'POST', cookie: C.admin, body: { ids: [ldh.id], action: 'status', status: 'quit', quitDate: '30/10/2026' } });
    assert.equal(r.data.updated, 1);
    assert.equal((await req('/api/workplace/employees/bulk', { method: 'POST', cookie: C.hr, body: { ids: [ldh.id], action: 'status', status: 'abc' } })).status, 400);
    list = (await req('/api/workplace/employees', { cookie: C.hr })).data.employees;
    assert.ok(list.find(e => e.id === lvt.id).labels.includes(lb)); assert.equal(list.find(e => e.id === ldh.id).quitDate, '2026-10-30');
    assert.equal((await req('/api/workplace/people', { cookie: C.hr })).data.people.find(x => x.id === id.a).deptLabel, 'Phòng Mới', 'đổi phòng ban hàng loạt → users.hr_dept');
    r = await req(`/api/workplace/employee-labels/${lb}`, { method: 'DELETE', cookie: C.hr });
    assert.equal(r.status, 200);
    assert.ok(!(await req('/api/workplace/employees', { cookie: C.hr })).data.employees.find(e => e.id === lvt.id).labels.includes(lb), 'xoá nhãn → gỡ khỏi hồ sơ');

    // ---------- xuất Excel / CSV theo bộ lọc & dòng chọn
    r = await req('/api/workplace/employees/export?format=xlsx&status=working', { cookie: C.hr });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /spreadsheetml/);
    const sheet = unzip(r.buf, 'xl/worksheets/sheet1.xml');
    assert.ok(sheet.includes('Họ và tên') && sheet.includes('Lê Việt Thắng') && !sheet.includes('Lê Đình Hùng'), 'lọc theo trạng thái');
    r = await req(`/api/workplace/employees/export?format=csv&ids=${ldh.id},${lvt.id}&cols=code,name,status,birthDate`, { cookie: C.bod });
    assert.equal(r.status, 200);
    const lines = r.text.replace(/^﻿/, '').trim().split(/\r\n/);
    assert.equal(lines[0], 'TT,Mã NV,Họ và tên,Trạng thái,Ngày sinh');
    assert.equal(lines.length, 3);
    assert.ok(lines.some(l => l.includes('LVT,Lê Việt Thắng,Đang làm việc,12/01/1997')), lines.join('|'));
    // tệp xuất nhập lại được ngay (cùng tiêu đề) – không tạo trùng
    r = await req('/api/workplace/employees/export?format=csv', { cookie: C.hr });
    const back = r.text.replace(/^﻿/, '').trim().split(/\r\n/).map(l => l.split(','));
    r = await req('/api/workplace/employees/import', { method: 'POST', cookie: C.hr, body: { matrix: back } });
    assert.equal(r.data.plan.summary.new, 0, JSON.stringify(r.data.plan.rows.filter(x => x.action === 'new')));
    assert.equal(r.data.plan.summary.error, 0, JSON.stringify(r.data.plan.rows.filter(x => x.action === 'error')));

    // ---------- chuyển liên kết tài khoản: hồ sơ nhập từ 1Office (LVT) nhận tài khoản Lead Sales → hồ sơ tự tạo cũ bỏ liên kết, xoá được
    const leadAuto = list.find(e => e.userId === id.lead);
    assert.equal((await req(`/api/workplace/employees/${leadAuto.id}`, { method: 'PUT', cookie: C.hr, body: { userId: null } })).status, 409, 'không bỏ trống liên kết của tài khoản đang hoạt động');
    r = await req(`/api/workplace/employees/${lvt.id}`, { method: 'PUT', cookie: C.hr, body: { userId: id.lead } });
    assert.equal(r.status, 200, r.text); assert.equal(r.data.employee.userId, id.lead);
    assert.equal((await req(`/api/workplace/employees/${leadAuto.id}`, { method: 'DELETE', cookie: C.hr })).status, 200, 'hồ sơ cũ (đã bỏ liên kết) xoá được');
    assert.equal((await req('/api/workplace/people', { cookie: C.hr })).data.people.find(x => x.id === id.lead).code, 'LVT', 'Mã NV hồ sơ mới → users.hr_code');
    assert.equal((await req('/api/workplace/employees', { cookie: C.hr })).data.employees.filter(e => e.userId === id.lead).length, 1);

    // ---------- xoá hồ sơ không tài khoản
    assert.equal((await req(`/api/workplace/employees/${nolog.id}`, { method: 'DELETE', cookie: C.hr })).status, 200);

    // ---------- khởi động lại: tài khoản mới tạo trong lúc máy chủ dừng vẫn được tự tạo hồ sơ khi khởi động
    await stop(child);
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin2', 'Quản trị Hai', PW], { cwd: root, env, stdio: 'pipe' });
    child = await boot();
    const hr2 = await login('hcns.lan');
    list = (await req('/api/workplace/employees', { cookie: hr2 })).data.employees;
    assert.ok(list.find(e => e.name === 'Quản trị Hai' && e.userId), 'tạo hồ sơ cho tài khoản mới');
    assert.equal(list.filter(e => e.userId).length, 7, 'không tạo trùng sau khởi động lại');
  } finally {
    await stop(child);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
