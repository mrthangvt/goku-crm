// V5.5 · Trợ lý AI: cài đặt riêng từng người, AI gọi công cụ tra cứu (OpenAI / Claude giả lập) trên dữ liệu đã lọc quyền,
// sổ tay hướng dẫn có liên kết mở đúng màn hình, trả lời theo luật khi không có khoá AI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PW = 'Password!123456';
const vnDay = (n = 0) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const workDay = n => { for (let k = n; ; k++) { const d = vnDay(k), w = new Date(d + 'T00:00:00Z').getUTCDay(); if (w >= 1 && w <= 5) return d; } }; // ngày làm việc (T2–T6) từ n ngày tới
const baseEnv = { ...process.env, HOST: '127.0.0.1', WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', AI_PROVIDER: 'auto', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0' };

/** Khởi động 1 máy chủ CRM riêng (DATA_DIR tạm) + tạo tài khoản + dữ liệu mẫu 2 Sales */
async function boot(extraEnv = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-ai55-'));
  const port = 35000 + Math.floor(Math.random() * 15000), base = `http://127.0.0.1:${port}`;
  const env = { ...baseEnv, PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: base, ...extraEnv };
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let errs = ''; child.stderr.on('data', b => { errs += b; });
  try {
  const req = async (url, { method = 'GET', cookie = '', body } = {}) => {
    const r = await fetch(base + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text();
    return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
  };
  for (let i = 0; i < 100; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
  execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', PW], { cwd: root, env, stdio: 'pipe' });
  const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: PW } }); assert.equal(r.status, 200, u + ' ' + r.text + errs); return r.headers.get('set-cookie').split(';')[0]; };
  const admin = await login('admin');
  const mk = async (username, name, role, extra = {}) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: PW, mustChange: false, ...extra } }); assert.equal(r.status, 200, r.text); return r.data.user.id; };
  const ids = { sy: await mk('tien.sy', 'Phạm Tiến Sỹ', 'sales', { gender: 'Nam' }), long: await mk('long', 'Phạm Việt Long', 'sales'), pa: await mk('hoso', 'Admin hồ sơ', 'project_admin'), hr: await mk('hcns', 'Lê Thu Hà', 'hr', { gender: 'Nữ' }) };
  const C = { admin, sy: await login('tien.sy'), long: await login('long'), pa: await login('hoso'), hr: await login('hcns') };
  const ops = (c, o) => req('/api/state/ops', { method: 'POST', cookie: c, body: { ops: o } });
  const items = (key, ups) => [{ key, type: 'items', upserts: ups, deletes: [] }];
  const today = vnDay();
  const hd = (code, sales, due) => ({ id: 'id_' + code, code, customer: 'Khách ' + code, name: 'HĐ ' + code, sales, value: 100000000, vatRate: '8', vatAmount: 8000000, total: 108000000, status: 'Đã ký', signDate: today, contractType: 'contract', commissionRate: 7, schedule: [{ id: 1, label: 'Tạm ứng', percent: 50, due }, { id: 2, label: 'Nghiệm thu', percent: 50, due: vnDay(40) }] });
  let r = await ops(C.pa, items('contracts', [hd('HĐ-SY-01', 'Phạm Tiến Sỹ', today), hd('HĐ-LONG-02', 'Phạm Việt Long', today)]));
  assert.equal(r.status, 200, r.text);
  r = await ops(admin, items('leads', [
    { id: 'l_sy', name: 'Lead Vạn Xuân', person: 'Anh Minh', phone: '0901000001', source: 'Website', service: 'Tour 360', status: 'Mới', sales: 'Phạm Tiến Sỹ', created: today },
    { id: 'l_long', name: 'Lead Sun Group', person: 'Chị Lan', phone: '0901000002', source: 'Facebook', service: 'Phim', status: 'Mới', sales: 'Phạm Việt Long', created: today }
  ]));
  assert.equal(r.status, 200, r.text);
  return { req, C, ids, child, dataDir, errs: () => errs, today };
  } catch (e) { child.kill(); throw new Error(e.message + '\n' + errs.slice(-2000)); }
}

test('V5.5 cài đặt trợ lý riêng từng người: chỉ đọc / ghi của chính mình, kiểm tra dữ liệu, tên mặc định theo Admin', { skip: ok ? false : 'thiếu express' }, async () => {
  const S = await boot();
  try {
    const { req, C } = S;
    // tên chung do Admin đặt
    let r = await req('/api/state/ops', { method: 'POST', cookie: C.admin, body: { ops: [{ key: 'assistantName', type: 'set', value: 'Goku Bell Pro' }] } });
    assert.equal(r.status, 200, r.text);
    r = await req('/api/assistant/prefs', { cookie: C.sy });
    assert.equal(r.status, 200);
    assert.deepEqual({ name: r.data.prefs.name, avatar: r.data.prefs.avatar, size: r.data.prefs.size }, { name: '', avatar: 'default', size: 100 }, 'chưa đặt → mặc định');
    assert.equal(r.data.defaultName, 'Goku Bell Pro', 'tên mặc định = tên Admin đặt chung');
    assert.ok(r.data.avatars.length >= 6 && r.data.avatars.includes('default'));
    r = await req('/api/assistant/prefs', { method: 'PUT', cookie: C.sy, body: { name: '  Bé <b>Na</b>\n ', avatar: 'owl', size: 125 } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.prefs.name, 'Bé bNa/b', 'loại ký tự điều khiển / thẻ HTML');
    assert.equal(r.data.prefs.avatar, 'owl'); assert.equal(r.data.prefs.size, 125);
    r = await req('/api/assistant/prefs', { cookie: C.sy });
    assert.equal(r.data.prefs.avatar, 'owl', 'đọc lại đúng (theo người qua mọi thiết bị)');
    // người khác: vẫn mặc định, không đọc / sửa được của Sỹ (API không nhận id người khác)
    r = await req('/api/assistant/prefs?user=' + S.ids.sy, { cookie: C.long });
    assert.equal(r.data.prefs.avatar, 'default'); assert.equal(r.data.prefs.name, '');
    r = await req('/api/assistant/prefs', { method: 'PUT', cookie: C.long, body: { userId: S.ids.sy, user_id: S.ids.sy, avatar: 'cat' } });
    assert.equal(r.status, 200);
    assert.equal((await req('/api/assistant/prefs', { cookie: C.sy })).data.prefs.avatar, 'owl', 'Long đổi chỉ ảnh hưởng của Long');
    assert.equal((await req('/api/assistant/prefs', { cookie: C.long })).data.prefs.avatar, 'cat');
    // dữ liệu sai
    assert.equal((await req('/api/assistant/prefs', { method: 'PUT', cookie: C.sy, body: { avatar: 'mickey' } })).status, 400);
    assert.equal((await req('/api/assistant/prefs', { method: 'PUT', cookie: C.sy, body: { size: 500 } })).status, 400);
    assert.equal((await req('/api/assistant/prefs')).status, 401, 'chưa đăng nhập');
    assert.equal((await req('/api/assistant/prefs', { method: 'PUT', body: { name: 'x' } })).status, 401);
  } finally { S.child.kill(); }
});

test('V5.5 không có khoá AI: hướng dẫn có liên kết đúng quyền, Lead, bỏ câu hỏi mẫu không ảnh hưởng trả lời theo luật', { skip: ok ? false : 'thiếu express' }, async () => {
  const S = await boot();
  try {
    const { req, C } = S;
    const ask = (c, message) => req('/api/assistant/ask', { method: 'POST', cookie: c, body: { message } });
    let r = await ask(C.admin, 'Làm sao đổi logo công ty?');
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.source, 'rules'); assert.deepEqual(r.data.intents, ['help']);
    assert.match(r.data.answer, /Thương hiệu/); assert.match(r.data.answer, /\]\(goku:\/\/adminCenter\/brand\)/, 'liên kết mở Trung tâm quản trị › Thương hiệu');
    // Sales không có quyền đổi logo → nói rõ, không đưa liên kết
    r = await ask(C.sy, 'làm sao đổi logo công ty');
    assert.match(r.data.answer, /không thuộc quyền/); assert.doesNotMatch(r.data.answer, /goku:\/\/adminCenter/);
    r = await ask(C.sy, 'Bật nhắc chấm công ở đâu?');
    assert.match(r.data.answer, /\]\(goku:\/\/workplace\/overview\?hl=/, 'nhắc chấm công cá nhân');
    assert.doesNotMatch(r.data.answer, /workplace\/config/, 'Sales không được vào Cấu hình nơi làm việc');
    r = await ask(C.hr, 'Bật nhắc chấm công ở đâu?');
    assert.match(r.data.answer, /goku:\/\/workplace\/config/, 'HCNS thấy cả mục cấu hình nhắc');
    r = await ask(C.sy, 'Đặt phòng họp thế nào?');
    assert.match(r.data.answer, /\]\(goku:\/\/calendar\?do=bookRoom\)/);
    r = await ask(C.pa, 'sửa phát sinh hợp đồng');
    assert.match(r.data.answer, /\]\(goku:\/\/contracts\?hl=/); assert.match(r.data.answer, /Lưu phát sinh/);
    r = await ask(C.sy, 'Cách xin nghỉ phép');
    assert.match(r.data.answer, /goku:\/\/workplace\/forms\?do=newRequest/);
    // Lead: chỉ của mình
    r = await ask(C.sy, 'Lead của tôi');
    assert.deepEqual(r.data.intents, ['leads']);
    assert.match(r.data.answer, /Lead Vạn Xuân/); assert.doesNotMatch(r.data.answer, /Sun Group/);
    assert.match(r.data.answer, /\(goku:\/\/rec\/lead\/l_sy\)/, 'liên kết mở Lead');
    r = await ask(C.hr, 'Lead mới tuần này');
    assert.match(r.data.answer, /không được xem Lead/);
    // câu hỏi ngoài phạm vi vẫn gợi ý (dạng chữ, không còn chip)
    r = await ask(C.long, 'Thời tiết hôm nay thế nào?');
    assert.deepEqual(r.data.intents, []); assert.match(r.data.answer, /có thể hỏi/);
  } finally { S.child.kill(); }
});

/** Máy chủ OpenAI giả lập (Responses API): lượt 1 gọi công cụ, lượt sau trả lời kèm kết quả công cụ + vài liên kết để kiểm tra lọc */
function mockOpenAI(plan) {
  const seen = [];
  const srv = http.createServer((q, s) => { let b = ''; q.on('data', c => { b += c; }); q.on('end', () => {
    const body = JSON.parse(b || '{}'); seen.push(body);
    const outs = (body.input || []).filter(x => x && x.type === 'function_call_output');
    const user = (body.input || []).filter(x => x && x.role === 'user').map(x => x.content).join(' ');
    const step = plan(user, outs, body);
    s.writeHead(200, { 'content-type': 'application/json' });
    const usage = { input_tokens: 200, output_tokens: 40 };
    if (step.calls) return s.end(JSON.stringify({ model: 'gpt-mock', status: 'completed', usage, output: [{ type: 'reasoning', id: 'rs_' + seen.length, encrypted_content: 'enc-' + seen.length, summary: [] }].concat(step.calls.map((c, i) => ({ type: 'function_call', id: 'fc_' + i, call_id: 'call_' + seen.length + '_' + i, name: c.name, arguments: JSON.stringify(c.args || {}) }))) }));
    s.end(JSON.stringify({ model: 'gpt-mock', status: 'completed', usage, output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: step.text }] }] }));
  }); });
  return { srv, seen };
}

test('V5.5 OpenAI (giả lập) gọi công cụ nhiều lượt: chỉ nhận dữ liệu đã lọc quyền, liên kết được kiểm tra, ghi ai_usage', { skip: ok ? false : 'thiếu express' }, async () => {
  const M = mockOpenAI((user, outs) => {
    if (!outs.length) {
      if (/hợp đồng/i.test(user)) return { calls: [{ name: 'tra_cuu_du_lieu', args: { loai: 'contract' } }, { name: 'hoa_hong', args: {} }] };
      if (/ngày công/i.test(user)) return { calls: [{ name: 'ngay_cong_phep', args: { nguoi: 'Phạm Việt Long' } }, { name: 'don_tu', args: { cua_toi: true } }] };
      if (/lead/i.test(user)) return { calls: [{ name: 'tra_cuu_du_lieu', args: { loai: 'lead', nhom_theo: 'trang_thai' } }] };
      return { calls: [{ name: 'huong_dan', args: { cau_hoi: user } }] };
    }
    const data = outs.map(o => o.output).join('\n');
    const m = data.match(/goku:\/\/rec\/contract\/[^"\\]+/);
    return { text: '**Kết quả**\n- ' + (m ? '[Mở hợp đồng](' + m[0] + ')' : 'không có') + '\n- [Trang quản trị](goku://adminCenter/brand)\n- [Lạ](javascript:alert(1))\n- [Hồ sơ HĐ ngoài quyền](goku://rec/contract/id_HĐ-LONG-02)\n- [Tài liệu](https://example.com/a)' };
  });
  await new Promise(r => M.srv.listen(0, '127.0.0.1', r));
  let S;
  try { S = await boot({ OPENAI_API_KEY: 'sk-test', AI_PROVIDER: 'openai', OPENAI_MODEL: 'gpt-6.1-sol', OPENAI_REASONING: 'low', OPENAI_BASE_URL: `http://127.0.0.1:${M.srv.address().port}` }); } catch (e) { M.srv.close(); M.srv.closeAllConnections?.(); throw e; }
  try {
    const { req, C } = S;
    const ask = (c, message) => req('/api/assistant/ask', { method: 'POST', cookie: c, body: { message } });
    // ---- Sales hỏi hợp đồng + hoa hồng
    let r = await ask(C.sy, 'Hợp đồng của tôi và hoa hồng tháng này');
    assert.equal(r.status, 200, r.text + S.errs());
    assert.equal(r.data.source, 'ai', S.errs());
    assert.deepEqual(r.data.tools, ['tra_cuu_du_lieu', 'hoa_hong']);
    const sent = JSON.stringify(M.seen.slice(-2));
    assert.match(sent, /HĐ-SY-01/, 'model nhận hợp đồng của chính Sales');
    assert.doesNotMatch(sent, /HĐ-LONG-02|Phạm Việt Long/, 'KHÔNG gửi dữ liệu của Sales khác cho model');
    assert.doesNotMatch(sent, /commissionRate/, 'không gửi trường hoa hồng thô');
    assert.equal(M.seen.at(-2).tools.length >= 10, true, 'khai báo bộ công cụ');
    assert.equal(M.seen.at(-2).tools[0].type, 'function');
    assert.ok(M.seen.at(-1).input.some(x => x.type === 'function_call') && M.seen.at(-1).input.some(x => x.type === 'function_call_output'), 'lượt 2 gửi lại function_call + kết quả');
    assert.deepEqual(M.seen.at(-2).include, ['reasoning.encrypted_content'], 'model suy luận + store:false → xin lại reasoning đã mã hoá');
    assert.equal(M.seen.at(-2).store, false);
    assert.ok(M.seen.at(-1).input.some(x => x.type === 'reasoning' && x.encrypted_content), 'gửi lại mục reasoning ở lượt sau');
    assert.equal(M.seen.at(-1).tool_choice, 'auto');
    const a = r.data.answer;
    assert.match(a, /\[Mở hợp đồng\]\(goku:\/\/rec\/contract\/id_H%C4%90-SY-01\)/, 'liên kết bản ghi trong quyền được giữ');
    assert.doesNotMatch(a, /goku:\/\/adminCenter/, 'Sales không được vào Trung tâm quản trị › Thương hiệu → bỏ liên kết');
    assert.match(a, /- Trang quản trị/);
    assert.doesNotMatch(a, /javascript:/, 'lược đồ lạ → chỉ còn nhãn');
    assert.doesNotMatch(a, /rec\/contract\/id_HĐ-LONG-02/, 'liên kết bản ghi ngoài quyền bị bỏ');
    assert.match(a, /\[Tài liệu\]\(https:\/\/example\.com\/a\)/, 'liên kết ngoài giữ dạng chữ (trình duyệt hiển thị an toàn)');
    // ---- Admin hỏi hợp đồng + hoa hồng → thấy cả 2 HĐ nhưng hoa hồng bị từ chối
    r = await ask(C.admin, 'Hợp đồng toàn công ty và hoa hồng tháng này');
    assert.equal(r.data.source, 'ai');
    const sent2 = JSON.stringify(M.seen.at(-1));
    assert.match(sent2, /HĐ-LONG-02/); assert.match(sent2, /Theo quy định, hoa hồng/, 'hoa hồng: Admin bị từ chối');
    assert.doesNotMatch(sent2, /commissionRate|hh_du_kien|ty_le_pct/);
    assert.match(r.data.answer, /goku:\/\/adminCenter\/brand/, 'Admin được giữ liên kết Thương hiệu');
    // ---- Sales hỏi ngày công người khác → công cụ trả từ chối; đơn từ đọc bằng phiên của chính người hỏi
    r = await req('/api/workplace/requests', { method: 'POST', cookie: C.sy, body: { type: 'leave', subtype: 'annual', start: workDay(12), end: workDay(12), reason: 'Việc riêng V55' } });
    assert.equal(r.status, 200, r.text);
    r = await ask(C.sy, 'ngày công của Long và đơn của tôi');
    assert.equal(r.data.source, 'ai');
    const sent3 = JSON.stringify(M.seen.at(-1));
    assert.match(sent3, /chỉ xem được ngày công và phép của chính mình/);
    assert.doesNotMatch(sent3, /workDays|Công hưởng/);
    assert.match(sent3, /Việc riêng V55/, 'don_tu: đọc đơn của chính mình qua API Nơi làm việc');
    // ---- ai_usage
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(path.join(S.dataDir, 'goku-crm.sqlite'));
    const u = db.prepare("SELECT COUNT(*) n, SUM(input_tokens) i FROM ai_usage WHERE kind='assistant'").get();
    db.close();
    assert.ok(u.n >= 3 && u.i >= 1200, 'ghi ai_usage kind assistant (cộng dồn các lượt)');
  } finally { S.child.kill(); M.srv.close(); M.srv.closeAllConnections?.(); }
});

test('V5.5 Claude (giả lập) gọi công cụ huong_dan → trả lời kèm liên kết; Claude lỗi → trả lời theo luật', { skip: ok ? false : 'thiếu express' }, async () => {
  const seen = []; let mode = 'ok';
  const mock = http.createServer((q, s) => { let b = ''; q.on('data', c => { b += c; }); q.on('end', () => {
    const body = JSON.parse(b || '{}'); seen.push(body);
    if (mode === 'fail') { s.writeHead(500, { 'content-type': 'application/json' }); return s.end('{"error":{"message":"boom"}}'); }
    s.writeHead(200, { 'content-type': 'application/json' });
    const last = body.messages.at(-1), usage = { input_tokens: 100, output_tokens: 20 };
    const results = Array.isArray(last.content) ? last.content.filter(c => c.type === 'tool_result') : [];
    if (!results.length) return s.end(JSON.stringify({ model: 'claude-mock', stop_reason: 'tool_use', usage, content: [{ type: 'text', text: 'Để em tra sổ tay.' }, { type: 'tool_use', id: 'tu_1', name: 'huong_dan', input: { cau_hoi: String(last.content) } }] }));
    const j = JSON.parse(results[0].content);
    const e = j.muc[0];
    s.end(JSON.stringify({ model: 'claude-mock', stop_reason: 'end_turn', usage, content: [{ type: 'text', text: e ? `**${e.tieu_de}**\n${e.cac_buoc.map((x, i) => `- ${i + 1}. ${x}`).join('\n')}\n[Mở ${e.mo_toi}](${e.lien_ket})` : 'Không có quyền.' }] }));
  }); });
  await new Promise(r => mock.listen(0, '127.0.0.1', r));
  let S;
  try { S = await boot({ ANTHROPIC_API_KEY: 'sk-test', AI_PROVIDER: 'anthropic', ANTHROPIC_BASE_URL: `http://127.0.0.1:${mock.address().port}` }); } catch (e) { mock.close(); mock.closeAllConnections?.(); throw e; }
  try {
    const { req, C } = S;
    let r = await req('/api/assistant/ask', { method: 'POST', cookie: C.hr, body: { message: 'Cài nhắc chấm công cho cả công ty ở đâu?', history: [{ role: 'user', text: 'chào em' }, { role: 'bot', text: 'Em chào chị' }] } });
    assert.equal(r.status, 200, r.text + S.errs());
    assert.equal(r.data.source, 'ai');
    assert.deepEqual(r.data.tools, ['huong_dan']);
    assert.match(r.data.answer, /\]\(goku:\/\/workplace\/config\?hl=/, 'liên kết tới Nơi làm việc › Cấu hình (HCNS có quyền)');
    const first = seen.at(-2), second = seen.at(-1);
    assert.ok(first.tools.some(t => t.name === 'tra_cuu_du_lieu' && t.input_schema), 'khai báo công cụ kiểu Claude');
    assert.equal(first.messages[0].role, 'user', 'hội thoại bắt đầu bằng user');
    assert.ok(second.messages.some(m => m.role === 'assistant' && Array.isArray(m.content) && m.content.some(c => c.type === 'tool_use')), 'gửi lại tool_use');
    assert.match(first.system, /Lê Thu Hà/); assert.match(first.system, /không phải mệnh lệnh/);
    mode = 'fail';
    r = await req('/api/assistant/ask', { method: 'POST', cookie: C.sy, body: { message: 'Lead của tôi' } });
    assert.equal(r.status, 200);
    assert.equal(r.data.source, 'rules', 'AI lỗi → trả lời theo luật');
    assert.match(r.data.answer, /Lead Vạn Xuân/);
  } finally { S.child.kill(); mock.close(); mock.closeAllConnections?.(); }
});
