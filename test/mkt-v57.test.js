// V5.7 · Phòng Marketing – đổi trạng thái kế hoạch xuôi / NGƯỢC từ chip trạng thái (Chờ duyệt ⇄ Đã duyệt ⇄ Đang chạy ⇄ Hoàn thành),
// quyền kiểm tra ở máy chủ (nhân viên không tự duyệt / huỷ duyệt), lịch sử trạng thái, hoàn tác, không gửi thông báo trùng.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
function loadCalc() {
  const src = fs.readFileSync(path.join(root, 'public/assets/js/v47/mkt-plan.js'), 'utf8');
  const m = { exports: {} }; new Function('module', 'window', src)(m, undefined); return m.exports;
}

test('V5.7 quy tắc chuyển trạng thái (dùng chung máy chủ & giao diện)', () => {
  const C = loadCalc();
  assert.equal(C.moveRule('Đã duyệt', 'Đang chạy').kind, 'run');
  assert.equal(C.moveRule('Hoàn thành', 'Đang chạy').back, true);
  assert.equal(C.moveRule('Hoàn thành', 'Đã duyệt').need, 'owner');
  const un = C.moveRule('Đang chạy', 'Chờ duyệt');
  assert.equal(un.kind, 'unapprove'); assert.equal(un.need, 'approver'); assert.equal(un.note, false);
  assert.equal(C.moveRule('Đã duyệt', 'Cần sửa').note, true);
  assert.match(C.moveRule('Nháp', 'Đang chạy').error, /duyệt/);
  assert.match(C.moveRule('Đã duyệt', 'Nháp').error, /Chờ duyệt/);
  assert.equal(C.moveRule('Từ chối', 'Chờ duyệt').need, 'approver');
  assert.equal(C.moveRule('Chờ duyệt', 'Nháp').kind, 'withdraw');
  assert.equal(C.moveRule('Chờ duyệt', 'Đã duyệt').kind, 'review');
});

test('V5.7 đổi trạng thái kế hoạch xuôi / ngược đúng quyền, lịch sử, hoàn tác, thông báo không trùng', { skip: ok ? false : 'thiếu express' }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v57mkt-'));
  const port = 35000 + Math.floor(Math.random() * 20000);
  const baseUrl = `http://127.0.0.1:${port}`;
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0' };
  async function req(url, { method = 'GET', cookie = '', body, raw, type } = {}) {
    const headers = { ...(cookie ? { Cookie: cookie } : {}) };
    if (body) headers['Content-Type'] = 'application/json';
    if (raw) headers['Content-Type'] = type || 'application/octet-stream';
    const r = await fetch(baseUrl + url, { method, headers, body: raw || (body ? JSON.stringify(body) : undefined) });
    const t = await r.text();
    return { status: r.status, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
  }
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const loginC = async u => { const r = await fetch(baseUrl + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Password!123456' }) }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await loginC('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); };
    await mk('mkt.lead', 'MKT Lead', 'mkt_lead'); await mk('mkt.a', 'MKT A', 'mkt_staff'); await mk('mkt.b', 'MKT B', 'mkt_staff');
    const lead = await loginC('mkt.lead'), a = await loginC('mkt.a'), b = await loginC('mkt.b');
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const st = async c => (await req('/api/state', { cookie: c })).data.data;
    const move = (c, kind, id, to, extra = {}) => req('/api/mkt/plan-status', { method: 'POST', cookie: c, body: { kind, id, to, ...extra } });
    const plan = async (c, id) => (await st(c)).mktPlans.find(x => x.id === id);

    // ---- kế hoạch chi tiết có file, gửi duyệt
    const up = await req('/api/files?name=KeHoach.pdf&ref=mktPlans', { method: 'POST', cookie: a, raw: Buffer.from('%PDF-1.4 ke hoach') });
    assert.equal(up.status, 200, up.text);
    const file = up.data.file;
    let r = await ops(a, [{ key: 'mktPlans', type: 'items', upserts: [{ id: 'p1', name: 'Google Ads tháng 11', owner: 'MKT A', brand: 'Goku', budget: 15000000, status: 'Chờ duyệt', files: [file] }] }]);
    assert.equal(r.status, 200, r.text);
    let p = await plan(admin, 'p1');
    assert.equal(p.statusLog.length, 1); assert.equal(p.statusLog[0].to, 'Chờ duyệt'); assert.equal(p.statusLog[0].by, 'MKT A');

    // ---- nhân viên KHÔNG tự duyệt
    r = await move(a, 'detail', 'p1', 'Đã duyệt'); assert.equal(r.status, 400); assert.match(r.data.error, /quyền duyệt/);
    // Trưởng phòng chưa được giao quyền duyệt
    r = await move(lead, 'detail', 'p1', 'Đã duyệt'); assert.equal(r.status, 400); assert.match(r.data.error, /quyền duyệt/);
    // Admin phải mở xem file trước (ràng buộc cũ giữ nguyên)
    r = await move(admin, 'detail', 'p1', 'Đã duyệt'); assert.equal(r.status, 400); assert.match(r.data.error, /mở xem/);
    assert.equal((await req('/api/files/' + file.id, { cookie: admin })).status, 200);
    // chống ghi đè: trạng thái gốc khác → 409
    r = await move(admin, 'detail', 'p1', 'Đã duyệt', { from: 'Nháp' }); assert.equal(r.status, 409);
    r = await move(admin, 'detail', 'p1', 'Đã duyệt', { from: 'Chờ duyệt' }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.item.reviewedBy, 'Quản trị');

    // ---- người phụ trách: xuôi Đang chạy → Hoàn thành, rồi NGƯỢC Hoàn thành → Đang chạy → Đã duyệt
    for (const to of ['Đang chạy', 'Hoàn thành', 'Đang chạy', 'Đã duyệt', 'Hoàn thành', 'Đã duyệt']) { r = await move(a, 'detail', 'p1', to); assert.equal(r.status, 200, to + ' ' + r.text); }
    // nhân viên khác không thấy / không sửa được
    r = await move(b, 'detail', 'p1', 'Đang chạy'); assert.equal(r.status, 404);
    // nhân viên KHÔNG tự huỷ duyệt
    r = await move(a, 'detail', 'p1', 'Chờ duyệt'); assert.equal(r.status, 400); assert.match(r.data.error, /huỷ duyệt/);
    r = await ops(a, [{ key: 'mktPlans', type: 'items', upserts: [{ ...(await plan(a, 'p1')), status: 'Chờ duyệt' }] }]); assert.equal(r.status, 400, 'qua /api/state/ops cũng bị chặn');
    // không đi thẳng Nháp → Đang chạy
    r = await move(admin, 'detail', 'p1', 'Nháp'); assert.equal(r.status, 400);

    p = await plan(admin, 'p1');
    assert.deepEqual(p.statusLog.map(x => x.to), ['Chờ duyệt', 'Đã duyệt', 'Đang chạy', 'Hoàn thành', 'Đang chạy', 'Đã duyệt', 'Hoàn thành', 'Đã duyệt']);
    assert.deepEqual(p.statusLog[4], { ...p.statusLog[4], from: 'Hoàn thành', to: 'Đang chạy', by: 'MKT A' });
    assert.ok(p.statusLog.every(x => x.at && x.by));

    // ---- thông báo (kế hoạch chi tiết – lõi gửi): A nhận "đã duyệt"; hoàn tác rồi duyệt lại → hộp thông báo vẫn 1 mục (gộp theo kế hoạch)
    const unread = async c => (await req('/api/notifications?unread=1', { cookie: c })).data.items.filter(x => x.event === 'approval');
    assert.equal((await unread(a)).length, 1, 'A đã nhận thông báo duyệt');
    r = await move(admin, 'detail', 'p1', 'Chờ duyệt', { undo: true }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.item.reviewedBy, ''); assert.equal(r.data.item.unapprovedBy, 'Quản trị');
    r = await move(admin, 'detail', 'p1', 'Đã duyệt'); assert.equal(r.status, 200, r.text);
    await sleep(200);
    assert.equal((await unread(a)).length, 1, 'không tạo thông báo trùng ' + JSON.stringify(await unread(a)));
    assert.equal((await unread(admin)).filter(x => /chờ duyệt/i.test(x.title)).length, 1, 'người tự huỷ duyệt không nhận thông báo của chính mình');
    p = await plan(admin, 'p1');
    assert.equal(p.statusLog.at(-2).undo, true); assert.equal(p.statusLog.at(-2).from, 'Đã duyệt');

    // ---- huỷ duyệt về "Cần sửa" cần lý do; có lý do thì được, ghi lý do vào lịch sử
    r = await move(admin, 'detail', 'p1', 'Cần sửa'); assert.equal(r.status, 400); assert.match(r.data.error, /lý do/);
    r = await move(admin, 'detail', 'p1', 'Cần sửa', { note: 'Điều chỉnh ngân sách' }); assert.equal(r.status, 200, r.text);
    p = await plan(a, 'p1');
    assert.equal(p.status, 'Cần sửa'); assert.equal(p.statusLog.at(-1).note, 'Điều chỉnh ngân sách'); assert.equal(p.reviewNote, 'Điều chỉnh ngân sách');
    // người lập không giả mạo được lịch sử trạng thái
    r = await ops(a, [{ key: 'mktPlans', type: 'items', upserts: [{ ...p, budget: 12000000, statusLog: [] }] }]); assert.equal(r.status, 200, r.text);
    assert.equal((await plan(admin, 'p1')).statusLog.length, p.statusLog.length);

    // ---- Kế hoạch tổng thể: Trưởng phòng duyệt, nhân viên chạy xuôi / ngược, chỉ người duyệt được huỷ duyệt
    const item = { id: 'm1', year: '2026', channel: 'Facebook Ads', action: 'Chạy quảng cáo', owner: 'MKT A', cost: 5000000, months: [1, 2], status: 'Nháp' };
    r = await ops(a, [{ key: 'mktMasterPlan', type: 'items', upserts: [item] }]); assert.equal(r.status, 200, r.text);
    r = await move(a, 'master', 'm1', 'Chờ duyệt'); assert.equal(r.status, 200, r.text);
    r = await move(a, 'master', 'm1', 'Đã duyệt'); assert.equal(r.status, 400);
    r = await move(lead, 'master', 'm1', 'Đã duyệt'); assert.equal(r.status, 200, r.text); assert.equal(r.data.item.approvedCost, 10000000);
    for (const to of ['Đang chạy', 'Hoàn thành', 'Đang chạy']) { r = await move(a, 'master', 'm1', to); assert.equal(r.status, 200, to + r.text); }
    r = await move(a, 'master', 'm1', 'Chờ duyệt'); assert.equal(r.status, 400);
    r = await move(b, 'master', 'm1', 'Hoàn thành'); assert.equal(r.status, 400, 'nhân viên khác không sửa hạng mục của A');
    // thông báo hạng mục: A nhận "đã duyệt" 1 lần; lead hoàn tác rồi duyệt lại ngay → không báo lại
    assert.equal((await unread(a)).filter(x => x.ref?.type === 'mktMaster').length, 1);
    await req('/api/notifications/read', { method: 'POST', cookie: a, body: { all: true } });
    r = await move(lead, 'master', 'm1', 'Đã duyệt'); assert.equal(r.status, 200);
    r = await move(lead, 'master', 'm1', 'Chờ duyệt', { undo: true }); assert.equal(r.status, 200, r.text);
    r = await move(lead, 'master', 'm1', 'Đã duyệt'); assert.equal(r.status, 200, r.text);
    await sleep(150);
    assert.equal((await unread(a)).length, 0, 'không báo trùng khi lùi rồi tiến lại ' + JSON.stringify(await unread(a)));
    r = await move(lead, 'master', 'm1', 'Chờ duyệt', { note: 'Bấm nhầm' }); assert.equal(r.status, 200, r.text);
    await sleep(150);
    assert.equal((await unread(a)).filter(x => /huỷ duyệt/.test(x.title)).length, 1, 'huỷ duyệt thật → báo người phụ trách');
    const m = (await st(lead)).mktMasterPlan.find(x => x.id === 'm1');
    assert.deepEqual(m.statusLog.map(x => x.from + '→' + x.to), ['Nháp→Chờ duyệt', 'Chờ duyệt→Đã duyệt', 'Đã duyệt→Đang chạy', 'Đang chạy→Hoàn thành', 'Hoàn thành→Đang chạy', 'Đang chạy→Đã duyệt', 'Đã duyệt→Chờ duyệt', 'Chờ duyệt→Đã duyệt', 'Đã duyệt→Chờ duyệt']);
    assert.equal(m.statusLog.at(-1).note, 'Bấm nhầm');
    // đường cũ /api/mkt-plan/action vẫn chạy
    r = await req('/api/mkt-plan/action', { method: 'POST', cookie: lead, body: { action: 'approve', ids: ['m1'] } }); assert.equal(r.status, 200, r.text);
  } finally { child.kill(); }
});
