// V5.3 · Trợ lý AI (robot): hỏi đáp dữ liệu của CHÍNH người hỏi, đúng phân quyền, trả lời theo luật khi không có AI
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-ai53-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', AI_PROVIDER: 'auto', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PW = 'Password!123456';
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}
const vnDay = (n = 0) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);

test('V5.3 Trợ lý AI: dự án / hoa hồng / hợp đồng sắp đến hạn / ngày công – đúng quyền, nguồn "rules" khi không có AI', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let errs = ''; child.stderr.on('data', b => errs += b);
  try {
    for (let i = 0; i < 80; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', PW], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: PW } }); assert.equal(r.status, 200, u + ' ' + r.text + errs); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role, extra = {}) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: PW, mustChange: false, ...extra } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
    const id = { sy: await mk('tien.sy', 'Phạm Tiến Sỹ', 'sales', { gender: 'Nam' }), long: await mk('long', 'Phạm Việt Long', 'sales'), hr: await mk('hcns', 'Lê Thu Hà', 'hr', { gender: 'Nữ' }), pa: await mk('hoso', 'Admin hồ sơ', 'project_admin'), mkt: await mk('mkt', 'MKT Vân', 'mkt_staff') };
    const C = { sy: await login('tien.sy'), long: await login('long'), hr: await login('hcns'), pa: await login('hoso'), mkt: await login('mkt') };
    const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
    const items = (key, ups) => [{ key, type: 'items', upserts: ups, deletes: [] }];
    const ask = (c, message) => req('/api/assistant/ask', { method: 'POST', cookie: c, body: { message } });

    const today = vnDay(), month = today.slice(0, 7);
    // ---------- dữ liệu mẫu: 3 hợp đồng (2 đến hạn hôm nay, 1 đến hạn sau 10 ngày), 2 dự án
    const hd = (code, sales, due, extra = {}) => ({ id: 'id_' + code, code, customer: 'Khách ' + code, name: 'HĐ ' + code, sales, value: 100000000, vatRate: '8', vatAmount: 8000000, total: 108000000, status: 'Đã ký', signDate: today, contractType: 'contract', commissionRate: 7, commissionRateSource: 'director', schedule: [{ id: 1, label: 'Tạm ứng', percent: 50, due, condition: 'sau ký' }, { id: 2, label: 'Nghiệm thu', percent: 50, due: vnDay(40) }], ...extra });
    let r = await ops(C.pa, items('contracts', [hd('HĐ-SY-01', 'Phạm Tiến Sỹ', today), hd('HĐ-LONG-02', 'Phạm Việt Long', today), hd('HĐ-SY-03', 'Phạm Tiến Sỹ', vnDay(10))]));
    assert.equal(r.status, 200, r.text);
    r = await ops(admin, items('projects', [
      { id: 'p_sy', code: 'DA-SY-1', name: 'Tour 360 Vạn Xuân', pm: 'Phạm Tiến Sỹ', sales: 'Phạm Tiến Sỹ', stage: 'Not Started', status: 'Chờ triển khai', deadline: vnDay(20) },
      { id: 'p_long', code: 'DA-LONG-2', name: 'Phim Sun Group', pm: 'Phạm Việt Long', sales: 'Phạm Việt Long', stage: 'Not Started', status: 'Chờ triển khai', deadline: vnDay(5) }
    ]));
    assert.equal(r.status, 200, r.text);
    r = await ops(admin, items('pmEpics', [{ id: 'e_sy', projectId: 'p_sy', name: 'Tour', status: 'Not Started', begin: vnDay(-10), deadline: vnDay(20) }, { id: 'e_long', projectId: 'p_long', name: 'Phim', status: 'Not Started', begin: vnDay(-10), deadline: vnDay(5) }]));
    assert.equal(r.status, 200, r.text);
    const T = (o, ep) => ({ point: 3, priority: 'Cao', sprintId: 'S1', epicId: ep, team: '3D', actualStart: vnDay(-5), result: 'ok', ...o });
    r = await ops(admin, items('pmTasks', [
      T({ id: 't1', projectId: 'p_sy', task: 'Chụp 360 block A', assignee: 'Phạm Tiến Sỹ', status: 'Done', deadline: vnDay(-3), tag: 'Task' }, 'e_sy'),
      T({ id: 't2', projectId: 'p_sy', task: 'Dựng tour', assignee: 'Phạm Tiến Sỹ', status: 'In Progress', deadline: vnDay(-1), tag: 'Task' }, 'e_sy'),
      T({ id: 't3', projectId: 'p_sy', task: 'Khách xem tour trên điện thoại', assignee: 'Phạm Tiến Sỹ', status: 'Not Started', deadline: vnDay(10), tag: 'User Story' }, 'e_sy'),
      T({ id: 't4', projectId: 'p_long', task: 'Quay flycam', assignee: 'Phạm Việt Long', status: 'In Progress', deadline: vnDay(2), tag: 'Task' }, 'e_long')
    ]));
    assert.equal(r.status, 200, r.text);

    // ---------- Sales hỏi dự án + hoa hồng → chỉ dữ liệu của mình, nguồn 'rules' (không có khoá AI)
    r = await ask(C.sy, 'Tổng hợp cho Tiến Sỹ những dự án Sỹ đang quản lý, phân tích tiến độ các dự án, hoa hồng Sỹ nhận được trong tháng ' + Number(month.slice(5)));
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.source, 'rules', 'không có khoá AI → trả lời theo luật');
    assert.deepEqual(r.data.intents, ['projects', 'commission']);
    const a1 = r.data.answer;
    assert.match(a1, /Anh Tiến Sỹ/, 'xưng hô theo giới tính hồ sơ');
    assert.match(a1, /DA-SY-1/); assert.match(a1, /PM/);
    assert.match(a1, /tiến độ 50%/, '1/2 task Done (User Story không tính vào task)');
    assert.match(a1, /1 task quá hạn/);
    assert.doesNotMatch(a1, /DA-LONG-2|Phim Sun Group/, 'không lộ dự án của Sales khác');
    assert.match(a1, /Hoa hồng Sales tháng/);
    assert.match(a1, /HĐ-SY-01/); assert.match(a1, /9% × 100\.000\.000 đ = 9\.000\.000 đ/, 'hoa hồng HĐ ghi nhận trong tháng (% theo chính sách – Admin hồ sơ không ghi được % hoa hồng)');
    assert.doesNotMatch(a1, /HĐ-LONG-02|Phạm Việt Long/, 'không lộ hoa hồng / HĐ của Sales khác');
    // Sales hỏi hoa hồng người khác → từ chối
    r = await ask(C.sy, 'Hoa hồng tháng này của Phạm Việt Long');
    assert.match(r.data.answer, /chỉ xem được hoa hồng của chính mình/);
    assert.doesNotMatch(r.data.answer, /HĐ-LONG-02|đ\*\*/);

    // ---------- Admin hỏi hoa hồng → không lộ số hoa hồng
    r = await ask(admin, 'Hoa hồng tháng này của Phạm Tiến Sỹ là bao nhiêu?');
    assert.equal(r.status, 200);
    assert.match(r.data.answer, /Theo quy định, hoa hồng/);
    assert.doesNotMatch(r.data.answer, /9\.000\.000|9%/, 'Admin không thấy số / % hoa hồng');
    assert.ok(!r.data.cards.some(c => /Hoa hồng/.test(c.label)));

    // ---------- Admin hỏi HĐ sắp đến kỳ thanh toán tuần này → đúng HĐ
    r = await ask(admin, 'Tổng hợp những hợp đồng sắp đến kỳ thanh toán trong tuần này');
    assert.deepEqual(r.data.intents, ['payments']);
    const a2 = r.data.answer;
    assert.match(a2, /HĐ-SY-01/); assert.match(a2, /HĐ-LONG-02/);
    assert.doesNotMatch(a2, /HĐ-SY-03/, 'HĐ đến hạn sau 10 ngày không thuộc tuần này');
    assert.match(a2, /2 đợt, cần thu \*\*108\.000\.000 đ\*\*/, '2 đợt × 54 triệu');
    assert.doesNotMatch(a2, /commission|hoa hồng/i);
    // Sales chỉ thấy HĐ của mình
    r = await ask(C.sy, 'HĐ sắp đến kỳ thanh toán tuần này');
    assert.match(r.data.answer, /HĐ-SY-01/); assert.doesNotMatch(r.data.answer, /HĐ-LONG-02/);
    r = await ask(C.sy, 'Hợp đồng sắp đến hạn thanh toán trong 15 ngày tới');
    assert.match(r.data.answer, /HĐ-SY-03/, 'khoảng "N ngày tới"');

    // ---------- Ngày công: của mình được, của người khác bị từ chối; HCNS xem được người khác
    r = await ask(C.sy, 'Tổng hợp ngày công, ngày nghỉ, số ngày phép còn lại của tôi');
    assert.deepEqual(r.data.intents, ['attendance']);
    assert.match(r.data.answer, /Ngày công tháng .* – Phạm Tiến Sỹ/);
    assert.match(r.data.answer, /còn 12 ngày/);
    r = await ask(C.sy, 'Ngày công và phép còn lại của Phạm Việt Long');
    assert.match(r.data.answer, /chỉ xem được ngày công và phép của chính mình/);
    assert.doesNotMatch(r.data.answer, /Công hưởng lương/);
    r = await ask(C.hr, 'Ngày công tháng này của Phạm Việt Long');
    assert.match(r.data.answer, /Chị Thu Hà/);
    assert.match(r.data.answer, /Phạm Việt Long/); assert.match(r.data.answer, /Công hưởng lương/);
    // HCNS không có quyền hợp đồng
    r = await ask(C.hr, 'Hợp đồng sắp đến kỳ thanh toán tuần này');
    assert.match(r.data.answer, /không được xem hợp đồng/);

    // ---------- Câu hỏi ngoài phạm vi → gợi ý; câu hỏi rỗng → lỗi; chưa đăng nhập → 401
    r = await ask(C.long, 'Thời tiết hôm nay thế nào?');
    assert.deepEqual(r.data.intents, []); assert.match(r.data.answer, /có thể hỏi/);
    assert.equal((await ask(C.long, '   ')).status, 400);
    assert.equal((await req('/api/assistant/ask', { method: 'POST', body: { message: 'x' } })).status, 401);
    // ---------- giới hạn 20 câu / phút / người
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await ask(C.mkt, 'việc cần làm của tôi')).status;
    assert.equal(last, 429, 'quá 20 câu / phút → 429');
    assert.equal((await ask(C.long, 'việc cần làm của tôi')).status, 200, 'giới hạn theo từng người');
  } finally { child.kill(); }
});

test('V5.3 Trợ lý AI: có AI (giả lập Claude) → gửi số liệu đã lọc quyền, ghi ai_usage kind "assistant"; AI lỗi → luật', { skip: ok ? false : 'thiếu express' }, async () => {
  const http = await import('node:http');
  const seen = []; let mode = 'ok';
  const mock = http.createServer((q, s) => { let b = ''; q.on('data', c => b += c); q.on('end', () => {
    seen.push(JSON.parse(b || '{}'));
    if (mode === 'fail') { s.writeHead(500, { 'content-type': 'application/json' }); return s.end('{"error":{"message":"boom"}}'); }
    s.writeHead(200, { 'content-type': 'application/json' });
    // V5.5: model gọi công cụ tra cứu trước (thanh toán HĐ + hoa hồng), lượt sau mới trả lời
    const last = (JSON.parse(b || '{}').messages || []).at(-1) || {};
    if (!(Array.isArray(last.content) && last.content.some(c => c.type === 'tool_result'))) return s.end(JSON.stringify({ model: 'mock', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'thanh_toan_hop_dong', input: {} }, { type: 'tool_use', id: 't2', name: 'hoa_hong', input: {} }], usage: { input_tokens: 100, output_tokens: 20 } }));
    s.end(JSON.stringify({ model: 'mock', stop_reason: 'end_turn', content: [{ type: 'text', text: '**Trả lời từ AI** – đã phân tích.' }], usage: { input_tokens: 100, output_tokens: 20 } }));
  }); });
  await new Promise(r => mock.listen(0, '127.0.0.1', r));
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-ai53b-')), port2 = 35000 + Math.floor(Math.random() * 15000), url2 = `http://127.0.0.1:${port2}`;
  const env2 = { ...env, PORT: String(port2), DATA_DIR: dir2, PUBLIC_URL: url2, ANTHROPIC_API_KEY: 'sk-test', AI_PROVIDER: 'anthropic', ANTHROPIC_BASE_URL: `http://127.0.0.1:${mock.address().port}` };
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env: env2, stdio: ['ignore', 'pipe', 'pipe'] });
  let errs = ''; child.stderr.on('data', b => errs += b);
  const R = async (u, o = {}) => { const r = await fetch(url2 + u, { method: o.method || 'GET', headers: { ...(o.cookie ? { Cookie: o.cookie } : {}), 'Content-Type': 'application/json' }, body: o.body ? JSON.stringify(o.body) : undefined }); const t = await r.text(); return { status: r.status, headers: r.headers, data: (() => { try { return JSON.parse(t); } catch { return t; } })() }; };
  try {
    for (let i = 0; i < 80; i++) { try { if ((await R('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', PW], { cwd: root, env: env2, stdio: 'pipe' });
    const lg = await R('/api/auth/login', { method: 'POST', body: { username: 'admin', password: PW } });
    const admin = lg.headers.get('set-cookie').split(';')[0];
    await R('/api/users', { method: 'POST', cookie: admin, body: { username: 'hoso', name: 'Admin hồ sơ', role: 'project_admin', password: PW, mustChange: false } });
    const pa = (await R('/api/auth/login', { method: 'POST', body: { username: 'hoso', password: PW } })).headers.get('set-cookie').split(';')[0];
    const today = vnDay();
    let r = await R('/api/state/ops', { method: 'POST', cookie: pa, body: { ops: [{ key: 'contracts', type: 'items', upserts: [{ id: 'c1', code: 'HĐ-AI-01', customer: 'Khách AI', sales: 'Sales X', value: 100000000, total: 108000000, status: 'Đã ký', signDate: today, schedule: [{ id: 1, label: 'Tạm ứng', percent: 50, due: today }] }], deletes: [] }] } });
    assert.equal(r.status, 200);
    r = await R('/api/assistant/ask', { method: 'POST', cookie: admin, body: { message: 'Hợp đồng sắp đến kỳ thanh toán tuần này và hoa hồng tháng này', history: [{ role: 'user', text: 'chào' }] } });
    assert.equal(r.status, 200, JSON.stringify(r.data) + errs);
    assert.equal(r.data.source, 'ai');
    assert.match(r.data.answer, /Trả lời từ AI/);
    const sent = JSON.stringify(seen.slice(-2)); // V5.5: số liệu đi qua kết quả công cụ
    assert.match(sent, /HĐ-AI-01/, 'AI nhận số liệu hợp đồng đã lọc');
    assert.match(sent, /Theo quy định, hoa hồng/, 'mục hoa hồng bị từ chối với Admin');
    assert.doesNotMatch(sent, /commissionRate|ty_le_pct|hh_du_kien/, 'không gửi trường hoa hồng cho AI khi Admin hỏi');
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(path.join(dir2, 'goku-crm.sqlite'));
    assert.ok(db.prepare("SELECT COUNT(*) n FROM ai_usage WHERE kind='assistant'").get().n >= 1, 'ghi ai_usage kind assistant');
    db.close();
    mode = 'fail';
    r = await R('/api/assistant/ask', { method: 'POST', cookie: admin, body: { message: 'Hợp đồng sắp đến kỳ thanh toán tuần này' } });
    assert.equal(r.status, 200);
    assert.equal(r.data.source, 'rules', 'AI lỗi → trả lời theo luật');
    assert.match(r.data.answer, /HĐ-AI-01/);
  } finally { child.kill(); mock.close(); }
});
