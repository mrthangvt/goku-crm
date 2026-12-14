// V4.7 · Kế hoạch Marketing tổng thể: duyệt từng hạng mục, khoá ngân sách sau duyệt, tổng chi theo tháng, danh mục nguồn Lead / kênh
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

test('V4.7 tính chi phí theo tháng / quý / năm & ngân sách', () => {
  const C = loadCalc();
  // chi phí mỗi tháng chạy (như dòng Facebook trong bảng Goku: 24 tr × 12 tháng)
  const fb = { id: 'a', year: '2026', channel: 'Facebook', qty: 30, unitPrice: 800000, months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], status: 'Đã duyệt' };
  assert.equal(C.costOf(fb), 24000000);
  assert.equal(C.planTotal(fb), 288000000);
  // tổng chia đều cho các tháng chạy + ô sửa tay (kể cả tháng không tô màu)
  const san = { id: 'b', year: '2026', channel: 'Kết nối sàn', cost: 60000000, costMode: 'total', months: [7], monthCost: { 3: 40000000, 10: 30000000 }, status: 'Nháp' };
  assert.equal(C.monthPlan(san)[2], 40000000); assert.equal(C.monthPlan(san)[9], 30000000); assert.equal(C.monthPlan(san)[6], 0, 'còn lại sau khi trừ ô sửa tay = 0');
  const split = { id: 'c', year: '2026', cost: 10000000, costMode: 'total', months: [1, 2, 3], status: 'Chờ duyệt' };
  assert.deepEqual(C.monthPlan(split).slice(0, 3), [3333333, 3333333, 3333334]);
  assert.equal(C.planTotal(split), 10000000);
  const rej = { id: 'd', year: '2026', cost: 99000000, months: [1], status: 'Từ chối' };
  const other = { id: 'e', year: '2025', cost: 5000000, months: [1], status: 'Đã duyệt' };
  const s = C.summary([fb, san, split, rej, other], { years: { 2026: { mode: 'pct', pct: 10 } } }, 2026, 4000000000);
  assert.equal(s.budget.annual, 400000000, '10% mục tiêu doanh thu');
  assert.equal(s.months[0].plan, 24000000 + 3333333, 'từ chối & năm khác không tính');
  assert.equal(s.months[0].approved, 24000000);
  assert.equal(s.total.plan, 288000000 + 70000000 + 10000000);
  assert.equal(s.quarters[0].budget, 100000000);
  assert.equal(s.months[2].over, true, 'tháng 3 vượt ngân sách tháng (~33,3 tr)');
  assert.equal(s.total.over, false);
  const q = C.budgetOf({ years: { 2026: { budget: 0, quarters: [0, 0, 300000000, 300000000] } } }, 2026);
  assert.equal(q.annual, 600000000, 'Budget 600 tr quý 3+4'); assert.deepEqual(q.quarters, [0, 0, 300000000, 300000000]);
  assert.throws(() => C.transition({ status: 'Chờ duyệt' }, 'return', ''), /lý do/);
  assert.throws(() => C.transition({ status: 'Nháp' }, 'approve'), /không thể/);
  assert.equal(C.sources().length, 8);
});

test('V4.7 kế hoạch tổng thể – quyền gửi / duyệt từng mục, khoá ngân sách, danh mục nguồn', { skip: ok ? false : 'thiếu express' }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v47mp-'));
  const port = 35000 + Math.floor(Math.random() * 20000);
  const baseUrl = `http://127.0.0.1:${port}`;
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0' };
  async function req(url, { method = 'GET', cookie = '', body } = {}) {
    const headers = { ...(cookie ? { Cookie: cookie } : {}) };
    if (body) headers['Content-Type'] = 'application/json';
    const r = await fetch(baseUrl + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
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
    await mk('mkt.lead', 'MKT Lead', 'mkt_lead'); await mk('mkt.a', 'MKT A', 'mkt_staff'); await mk('mkt.b', 'MKT B', 'mkt_staff'); await mk('sales.a', 'Sales A', 'sales');
    const lead = await loginC('mkt.lead'), a = await loginC('mkt.a'), b = await loginC('mkt.b'), sa = await loginC('sales.a');
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const items = (key, ups, dels = []) => [{ key, type: 'items', upserts: ups, deletes: dels }];
    const st = async c => (await req('/api/state', { cookie: c })).data.data;
    const act = (c, action, ids, note) => req('/api/mkt-plan/action', { method: 'POST', cookie: c, body: { action, ids, note } });
    const get = async (c, id) => (await st(c)).mktMasterPlan.find(x => x.id === id);

    // ---- ngân sách năm: chỉ Trưởng phòng / Admin
    const cfg = { years: { 2026: { mode: 'fixed', budget: 600000000, title: 'KẾ HOẠCH TRIỂN KHAI TRUYỀN THÔNG GOKU 2026' } } };
    let r = await ops(a, [{ key: 'mktMasterCfg', type: 'set', value: cfg }]); assert.equal(r.status, 400); assert.match(r.data.error, /Trưởng phòng/);
    assert.equal((await ops(lead, [{ key: 'mktMasterCfg', type: 'set', value: cfg }])).status, 200);

    // ---- tạo hạng mục
    const fb = { id: 'm1', year: '2026', channel: 'Facebook Ads', action: 'Chạy bài quảng cáo, báo cáo MKT theo tháng', owner: 'MKT A', qty: 30, unitPrice: 800000, cost: 24000000, months: [1, 2, 3], status: 'Nháp' };
    const yt = { id: 'm2', year: '2026', channel: 'Youtube', action: 'Video giới thiệu dịch vụ', owner: 'MKT A', cost: 3000000, months: [1, 2], status: 'Nháp' };
    r = await ops(sa, items('mktMasterPlan', [{ ...fb, id: 'x', owner: 'Sales A' }])); assert.equal(r.status, 400, 'Sales không lập kế hoạch MKT');
    r = await ops(a, items('mktMasterPlan', [{ ...fb, id: 'x', owner: 'MKT B' }])); assert.equal(r.status, 400); assert.match(r.data.error, /chính mình/);
    r = await ops(a, items('mktMasterPlan', [{ ...fb, id: 'x', status: 'Đã duyệt' }])); assert.equal(r.status, 400, 'không tự duyệt khi tạo');
    assert.equal((await ops(a, items('mktMasterPlan', [fb, yt]))).status, 200);
    let m1 = await get(a, 'm1');
    assert.equal(m1.createdBy, 'MKT A'); assert.ok(m1.history.some(h => /Tạo/.test(h.text)));
    r = await ops(b, items('mktMasterPlan', [{ ...m1, cost: 1 }])); assert.equal(r.status, 400, 'B không sửa hạng mục của A');
    r = await ops(a, items('mktMasterPlan', [{ ...m1, reviewedBy: 'giả mạo', cost: 25000000 }])); assert.equal(r.status, 200);
    m1 = await get(a, 'm1'); assert.equal(m1.reviewedBy, undefined, 'trường duyệt do máy chủ ghi'); assert.equal(m1.cost, 25000000);

    // ---- gửi duyệt nhiều mục cùng lúc
    r = await act(b, 'submit', ['m1']); assert.equal(r.status, 400, 'B không gửi duyệt mục của A');
    r = await act(a, 'submit', ['m1', 'm2']); assert.equal(r.status, 200, r.text); assert.equal(r.data.count, 2);
    m1 = await get(a, 'm1'); assert.equal(m1.status, 'Chờ duyệt'); assert.ok(m1.submittedAt);
    await sleep(150);
    assert.ok((await req('/api/notifications', { cookie: lead })).data.items.some(n => n.ref?.type === 'mktMaster'), 'Trưởng phòng nhận thông báo chờ duyệt');
    r = await ops(a, items('mktMasterPlan', [{ ...m1, cost: 1 }])); assert.equal(r.status, 400, 'đang chờ duyệt không sửa'); assert.match(r.data.error, /chờ duyệt/);
    // ---- duyệt: chỉ Trưởng phòng / Admin, trả lại phải có lý do
    r = await act(a, 'approve', ['m1']); assert.equal(r.status, 400); assert.match(r.data.error, /Trưởng phòng/);
    r = await ops(a, items('mktMasterPlan', [{ ...m1, status: 'Đã duyệt' }])); assert.equal(r.status, 400, 'nhân viên không tự duyệt qua đồng bộ');
    r = await act(lead, 'return', ['m2'], ''); assert.equal(r.status, 400); assert.match(r.data.error, /lý do/);
    r = await ops(lead, items('mktMasterPlan', [{ ...m1, status: 'Đã duyệt', cost: 1 }])); assert.equal(r.status, 400, 'người duyệt không sửa nội dung khi duyệt');
    assert.equal((await act(lead, 'approve', ['m1'])).status, 200);
    assert.equal((await act(lead, 'return', ['m2'], 'Bổ sung kịch bản video')).status, 200);
    m1 = await get(a, 'm1');
    assert.equal(m1.status, 'Đã duyệt'); assert.equal(m1.reviewedBy, 'MKT Lead'); assert.equal(m1.approvedCost, 75000000);
    let m2 = await get(a, 'm2'); assert.equal(m2.status, 'Cần sửa'); assert.equal(m2.reviewNote, 'Bổ sung kịch bản video');
    await sleep(150);
    assert.ok((await req('/api/notifications', { cookie: a })).data.items.some(n => n.ref?.type === 'mktMaster' && /duyệt/.test(n.title)), 'người lập nhận kết quả duyệt');

    // ---- khoá ngân sách sau duyệt
    for (const patch of [{ cost: 30000000 }, { months: [1, 2, 3, 4] }, { monthCost: { 1: 1 } }, { unitPrice: 1 }, { channel: 'Google Ads' }]) {
      r = await ops(a, items('mktMasterPlan', [{ ...m1, ...patch }])); assert.equal(r.status, 400, JSON.stringify(patch)); assert.match(r.data.error, /khoá/);
    }
    r = await ops(lead, items('mktMasterPlan', [{ ...m1, cost: 30000000 }])); assert.equal(r.status, 400, 'Trưởng phòng cũng phải mở lại trước');
    r = await ops(admin, items('mktMasterPlan', [{ ...m1, cost: 30000000 }])); assert.equal(r.status, 400, 'Admin cũng không sửa thẳng ngân sách đã duyệt');
    r = await ops(a, items('mktMasterPlan', [{ ...m1, monthActual: { 1: 23000000, 2: 26000000 }, progress: 40, result: '120 Lead' }])); assert.equal(r.status, 200, r.text);
    r = await ops(a, items('mktMasterPlan', [{ ...(await get(a, 'm1')), monthActual: { 1: -5 } }])); assert.equal(r.status, 400, 'thực chi âm');
    assert.equal((await act(a, 'start', ['m1'])).status, 200);
    r = await ops(a, items('mktMasterPlan', [], ['m1'])); assert.equal(r.status, 400, 'mục đã duyệt không xoá');
    // tổng chi theo tháng so với ngân sách
    r = await req('/api/mkt-plan/summary?year=2026', { cookie: lead }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.budget.annual, 600000000);
    assert.equal(r.data.months[0].plan, 25000000 + 3000000); assert.equal(r.data.months[0].approved, 25000000); assert.equal(r.data.months[0].actual, 23000000);
    assert.equal(r.data.months[1].actual, 26000000);
    assert.equal(r.data.total.plan, 81000000); assert.equal(r.data.total.approved, 75000000);
    assert.equal((await req('/api/mkt-plan/summary?year=2026', { cookie: sa })).status, 403, 'Sales không xem tổng hợp ngân sách MKT');
    // mở lại để điều chỉnh: cần lý do, chỉ người duyệt
    r = await act(a, 'reopen', ['m1'], 'tăng ngân sách'); assert.equal(r.status, 400);
    r = await act(lead, 'reopen', ['m1'], ''); assert.equal(r.status, 400);
    assert.equal((await act(lead, 'reopen', ['m1'], 'Tăng ngân sách quý 2')).status, 200);
    m1 = await get(a, 'm1'); assert.equal(m1.status, 'Cần sửa');
    assert.equal((await ops(a, items('mktMasterPlan', [{ ...m1, cost: 30000000 }]))).status, 200, 'mở lại rồi thì sửa được');
    // từ chối
    m2 = await get(a, 'm2');
    assert.equal((await act(a, 'submit', ['m2'])).status, 200);
    assert.equal((await act(admin, 'reject', ['m2'], 'Trùng hạng mục')).status, 200);
    r = await ops(a, items('mktMasterPlan', [{ ...(await get(a, 'm2')), cost: 1 }])); assert.equal(r.status, 400);
    assert.equal((await ops(a, items('mktMasterPlan', [], ['m2']))).status, 200, 'xoá mục bị từ chối của mình');

    // ---- danh mục nguồn Lead
    const src = [{ id: 's1', name: 'Google Ads', color: '#1f8fff' }, { id: 's2', name: 'TikTok', color: '#111827' }, { id: 's3', name: 'Zalo OA', color: '#0068ff' }];
    r = await ops(a, items('leadSources', src)); assert.equal(r.status, 400, 'nhân viên không sửa danh mục'); assert.match(r.data.error, /Trưởng phòng/);
    r = await ops(sa, items('leadSources', src)); assert.equal(r.status, 400);
    r = await ops(lead, items('leadSources', [...src, { id: 's4', name: 'tiktok' }])); assert.equal(r.status, 400); assert.match(r.data.error, /Trùng/);
    r = await ops(lead, items('leadSources', [{ id: 's5', name: '<img onerror=1>' }])); assert.equal(r.status, 400);
    r = await ops(lead, items('leadSources', [{ id: 's6', name: 'Hội chợ', color: 'red' }])); assert.equal(r.status, 400);
    assert.equal((await ops(lead, items('leadSources', src))).status, 200);
    assert.equal((await ops(lead, items('leadSources', [{ ...src[1], hidden: true }]))).status, 200, 'ẩn nguồn');
    r = await ops(lead, items('leadSources', [], ['s3'])); assert.equal(r.status, 400, 'Trưởng phòng chỉ ẩn, không xoá');
    assert.equal((await ops(admin, items('leadSources', [], ['s3']))).status, 200);
    const sl = (await st(sa)).leadSources; assert.deepEqual(sl.map(x => x.name).sort(), ['Google Ads', 'TikTok']); assert.equal(sl.find(x => x.name === 'TikTok').hidden, true);
    // Lead dùng nguồn mới / nguồn cũ không bị ảnh hưởng
    assert.equal((await ops(admin, items('leads', [{ id: 901, name: 'Lead TikTok', source: 'TikTok', status: 'Mới' }, { id: 902, name: 'Lead cũ', source: 'Quan hệ trực tiếp', status: 'Mới' }]))).status, 200);
    assert.deepEqual((await st(admin)).leads.filter(l => l.id >= 901).map(l => l.source).sort(), ['Quan hệ trực tiếp', 'TikTok']);
    // ---- danh mục kênh
    assert.equal((await ops(a, items('mktChannels', [{ id: 'c1', name: 'Hội chợ' }]))).status, 400);
    assert.equal((await ops(lead, items('mktChannels', [{ id: 'c1', name: 'Hội chợ', color: '#f97316' }]))).status, 200);
  } finally { child.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
