// V5.16 · Project Manager: mức độ ưu tiên, feedback → việc nhắc cho người đang làm (tự đóng khi có tiến độ mới / bấm Đã xử lý),
// phân tích tiến độ cho Trợ lý AI (đúng phạm vi người hỏi), xuất Excel / XML. Dữ liệu thử là dữ liệu giả.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-pmx516-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', REMINDERS_ENABLED: '0', PMX_SCHEDULER: '0' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const vnDay = (o = 0) => new Date(Date.now() + 7 * 3600e3 + o * 86400e3).toISOString().slice(0, 10);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}

test('V5.16 Project Manager: ưu tiên, feedback → việc nhắc & tự đóng, phân tích tiến độ cho Trợ lý AI, xuất Excel / XML, bộ đếm ngày', { skip: ok ? false : 'thiếu express' }, async () => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', b => err += b);
  try {
    for (let i = 0; i < 250; i++) { try { if ((await req('/api/health')).status === 200) break; } catch {} await sleep(100); }
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + err); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');
    const mk = async (username, name, role) => { const r = await req('/api/users', { method: 'POST', cookie: admin, body: { username, name, role, password: 'Password!123456' } }); assert.equal(r.status, 200, r.text); return String(r.data.user.id); };
    const id = { acc: await mk('acc.pm', 'Acc PM', 'account_staff'), art: await mk('art.mot', 'Artist Một', 'production'), art2: await mk('art.hai', 'Artist Hai', 'production') };
    const C = { acc: await login('acc.pm'), art: await login('art.mot'), art2: await login('art.hai') };
    const B = async (pid, c = admin) => { const r = await req('/api/pmx/projects/' + pid + '/board', { cookie: c }); assert.equal(r.status, 200, r.text); return r.data; };
    const tasks = async () => ((await req('/api/state', { cookie: admin })).data.data.tasks || []);
    const delOf = (b, did) => b.modules.flatMap(m => m.deliverables).find(d => d.id === did);

    // ---- dự án + ưu tiên
    let r = await req('/api/pmx/projects', { method: 'POST', cookie: C.acc, body: { name: 'Dự án thử Beta', clientName: 'Khách Giả', priority: 'high' } }); assert.equal(r.status, 200, r.text);
    const pid = r.data.id;
    r = await req('/api/pmx/modules', { method: 'POST', cookie: C.acc, body: { projectId: pid, name: 'Nội thất' } }); const mid = r.data.id;
    r = await req('/api/pmx/deliverables', { method: 'POST', cookie: C.acc, body: { moduleId: mid, name: 'View A', deadline: vnDay(10), priority: 'urgent' } }); assert.equal(r.status, 200, r.text); const d1 = r.data.id;
    r = await req('/api/pmx/deliverables', { method: 'POST', cookie: C.acc, body: { moduleId: mid, name: 'View B' } }); const d2 = r.data.id;
    await req('/api/pmx/deliverables/' + d1 + '/members', { method: 'PUT', cookie: C.acc, body: { userIds: [id.art] } });
    let b = await B(pid, C.acc);
    assert.equal(b.project.priority, 'high'); assert.equal(delOf(b, d1).priority, 'urgent'); assert.equal(delOf(b, d2).priority, 'normal');
    assert.ok(b.project.createdAt && delOf(b, d1).createdAt && b.modules.find(m => m.id === mid).createdAt, 'có ngày tạo để đếm số ngày');
    assert.equal((await req('/api/pmx/deliverables/' + d2, { method: 'PATCH', cookie: C.acc, body: { priority: 'sai' } })).status, 400, 'ưu tiên không hợp lệ');
    assert.equal((await req('/api/pmx/deliverables/' + d2, { method: 'PATCH', cookie: C.art, body: { priority: 'low' } })).status, 403, 'artist không đổi ưu tiên');
    assert.equal((await req('/api/pmx/deliverables/' + d2, { method: 'PATCH', cookie: C.acc, body: { priority: 'low' } })).status, 200);
    assert.equal((await req('/api/pmx/projects/' + pid, { method: 'PATCH', cookie: C.acc, body: { priority: 'urgent' } })).status, 200);
    let L = (await req('/api/pmx/projects', { cookie: C.acc })).data; let p = L.projects.find(x => x.id === pid);
    assert.equal(p.priority, 'urgent'); assert.equal(p.deliverables, 2); assert.ok(L.today); assert.equal(p.openFeedback, 0);
    assert.equal(p.modules.find(m => m.id === mid).priority, 'urgent', 'module lấy ưu tiên cao nhất của hạng mục chưa xong');

    // ---- feedback → việc cho người đang làm; không giao cho chính người gửi feedback
    r = await req('/api/pmx/deliverables/' + d1 + '/nodes', { method: 'POST', cookie: C.acc, body: { kind: 'feedback', content: 'Sửa ánh sáng sảnh' } }); assert.equal(r.status, 200, r.text); const fb1 = r.data.id;
    await sleep(300);
    let t = (await tasks()).find(x => x.autoKey === 'pmx-fb-' + fb1);
    assert.ok(t && !t.done, 'có việc nhắc'); assert.deepEqual(t.owners, ['Artist Một']); assert.match(t.text, /Sửa ánh sáng sảnh/); assert.match(t.text, /Dự án thử Beta › Nội thất › View A/); assert.equal(t.refType, 'pmx');
    b = await B(pid, C.art); assert.equal(delOf(b, d1).openFeedback, 1);
    assert.equal(delOf(b, d1).nodes.find(n => n.id === fb1).resolvedAt, null);
    p = (await req('/api/pmx/projects', { cookie: C.acc })).data.projects.find(x => x.id === pid); assert.equal(p.openFeedback, 1);
    // hạng mục không có thành viên → giao PM; PM là người gửi → không tạo việc cho chính mình
    r = await req('/api/pmx/deliverables/' + d2 + '/nodes', { method: 'POST', cookie: C.acc, body: { kind: 'feedback', content: 'Đổi vật liệu' } }); const fb2 = r.data.id;
    await sleep(200); assert.equal((await tasks()).some(x => x.autoKey === 'pmx-fb-' + fb2), false);
    r = await req('/api/pmx/deliverables/' + d2 + '/nodes', { method: 'POST', cookie: admin, body: { kind: 'feedback', content: 'Thêm cây xanh' } }); const fb3 = r.data.id;
    await sleep(200); assert.deepEqual((await tasks()).find(x => x.autoKey === 'pmx-fb-' + fb3).owners, ['Acc PM'], 'không có thành viên → PM dự án');

    // ---- phân tích tiến độ: thấy feedback chưa xử lý, người làm, ưu tiên; đúng phạm vi người hỏi
    r = await req('/api/pmx/digest', { cookie: C.acc }); assert.equal(r.status, 200, r.text);
    assert.equal(r.data.tong.du_an, 1); assert.equal(r.data.tong.feedback_chua_xu_ly, 3);
    const dg = r.data.du_an[0]; assert.equal(dg.ten, 'Dự án thử Beta'); assert.equal(dg.uu_tien, 'Khẩn'); assert.equal(typeof dg.so_ngay_tu_khi_tao, 'number');
    assert.equal(dg.module[0].feedback_chua_xu_ly.length, 3); assert.equal(dg.module[0].hang_muc.tong, 2);
    assert.match(r.data.text, /Feedback chưa xử lý – View A: “Sửa ánh sáng sảnh”/); assert.match(r.data.text, /Dự án thử Beta/);
    assert.equal((await req('/api/pmx/digest', { cookie: C.art2 })).data.du_an.length, 0, 'người ngoài dự án không thấy');
    assert.equal((await req('/api/pmx/digest?q=khong-co', { cookie: C.acc })).data.du_an.length, 0);
    assert.equal((await req('/api/pmx/digest?project=' + pid, { cookie: C.art })).data.du_an.length, 1);
    assert.equal((await req('/api/pmx/digest')).status, 401);

    // ---- Trợ lý AI (chưa cấu hình AI): hỏi tiến độ job → bản phân tích; có công cụ project_manager_tien_do
    r = await req('/api/assistant/ask', { method: 'POST', cookie: C.acc, body: { message: 'Phân tích tiến độ từng job bên Project Manager giúp anh' } }); assert.equal(r.status, 200, r.text);
    assert.match(r.data.answer, /Dự án thử Beta/); assert.match(r.data.answer, /feedback chưa xử lý/i);
    r = await req('/api/assistant/ask', { method: 'POST', cookie: C.art2, body: { message: 'tiến độ job project manager' } });
    assert.doesNotMatch(r.data.answer || '', /Dự án thử Beta/, 'Trợ lý không lộ dự án người hỏi không được xem');
    assert.match(fs.readFileSync(path.join(root, 'server/assistant-v55.js'), 'utf8'), /name: 'project_manager_tien_do'/);

    // ---- đánh dấu đã xử lý: người ngoài không được; người làm được → việc đóng; mở lại → việc mở lại
    assert.equal((await req('/api/pmx/nodes/' + fb1 + '/resolve', { method: 'POST', cookie: C.art2, body: {} })).status, 404);
    await req('/api/pmx/projects/' + pid + '/members', { method: 'PUT', cookie: C.acc, body: { userIds: [id.art2] } });
    assert.equal((await req('/api/pmx/nodes/' + fb1 + '/resolve', { method: 'POST', cookie: C.art2, body: {} })).status, 403, 'trong dự án nhưng không làm hạng mục');
    r = await req('/api/pmx/nodes/' + fb1 + '/resolve', { method: 'POST', cookie: C.art, body: {} }); assert.equal(r.status, 200, r.text);
    await sleep(200); assert.equal((await tasks()).find(x => x.autoKey === 'pmx-fb-' + fb1).done, true);
    b = await B(pid, C.art); assert.ok(delOf(b, d1).nodes.find(n => n.id === fb1).resolvedAt); assert.equal(delOf(b, d1).openFeedback, 0);
    r = await req('/api/pmx/nodes/' + fb1 + '/resolve', { method: 'POST', cookie: C.acc, body: { resolved: false } }); assert.equal(r.status, 200);
    await sleep(200); assert.equal((await tasks()).find(x => x.autoKey === 'pmx-fb-' + fb1).done, false, 'mở lại → nhắc tiếp');
    // ---- có node tiến độ mới → feedback của hạng mục tự "đã xử lý", việc tự đóng
    r = await req('/api/pmx/deliverables/' + d1 + '/nodes', { method: 'POST', cookie: C.art, body: { kind: 'progress', milestoneId: b.milestones[0].id, content: 'Đã sửa ánh sáng' } }); assert.equal(r.status, 200, r.text);
    await sleep(200); t = (await tasks()).find(x => x.autoKey === 'pmx-fb-' + fb1); assert.equal(t.done, true); assert.match(t.completedBy, /Artist Một/);
    b = await B(pid, C.acc); assert.equal(delOf(b, d1).openFeedback, 0); assert.equal(delOf(b, d2).openFeedback, 2, 'hạng mục khác không bị ảnh hưởng');
    assert.equal(delOf(b, d1).rollup.currentMilestoneId, b.milestones[0].id); assert.ok(delOf(b, d1).rollup.currentMilestoneReachedAt, 'mốc để đếm số ngày ở milestone');
    // ---- xoá feedback → việc đóng
    assert.equal((await req('/api/pmx/nodes/' + fb3, { method: 'DELETE', cookie: admin })).status, 200);
    await sleep(200); assert.equal((await tasks()).find(x => x.autoKey === 'pmx-fb-' + fb3).done, true);
    assert.equal((await req('/api/pmx/nodes/' + fb3 + '/resolve', { method: 'POST', cookie: admin, body: {} })).status, 404);

    // ---- xuất Excel / XML: đúng phạm vi, tệp hợp lệ
    const raw = async (url, c) => { const x = await fetch(baseUrl + url, { headers: c ? { Cookie: c } : {} }); return { status: x.status, headers: x.headers, buf: Buffer.from(await x.arrayBuffer()) }; };
    let x = await raw('/api/pmx/export?format=xlsx', C.acc); assert.equal(x.status, 200);
    assert.match(x.headers.get('content-type'), /spreadsheetml/); assert.match(x.headers.get('content-disposition'), /Goku_ProjectManager_tat-ca-du-an_\d{4}-\d{2}-\d{2}\.xlsx/);
    assert.equal(x.buf.readUInt32LE(0), 0x04034b50, 'là tệp zip');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-x516-')); fs.writeFileSync(path.join(dir, 'a.xlsx'), x.buf);
    try {
      const names = execFileSync('unzip', ['-Z1', path.join(dir, 'a.xlsx')], { encoding: 'utf8' });
      assert.match(names, /xl\/workbook\.xml/); assert.match(names, /xl\/worksheets\/sheet3\.xml/);
      const s2 = execFileSync('unzip', ['-p', path.join(dir, 'a.xlsx'), 'xl/worksheets/sheet2.xml'], { encoding: 'utf8' });
      assert.match(s2, /View A/); assert.match(s2, /Khẩn/); assert.match(s2, /Hạng mục bàn giao/);
      assert.match(execFileSync('unzip', ['-p', path.join(dir, 'a.xlsx'), 'xl/workbook.xml'], { encoding: 'utf8' }), /name="Dự án".*name="Hạng mục".*name="Node"/);
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
    x = await raw('/api/pmx/export?format=xml&project=' + pid, C.art); assert.equal(x.status, 200); assert.match(x.headers.get('content-disposition'), /Du-an-thu-Beta.*\.xml/);
    const xml = x.buf.toString('utf8'); assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<gokuProjectManager /); assert.match(xml, /<name>Dự án thử Beta<\/name>/); assert.match(xml, /<content>Đã sửa ánh sáng<\/content>/); assert.match(xml, /Đã xử lý/);
    assert.doesNotMatch(xml, /Thêm cây xanh/, 'node đã xoá không xuất');
    x = await raw('/api/pmx/export?format=xml', C.art2.replace(/./, m => m)); // art2 chỉ là nhân sự dự án → vẫn xem được dự án
    assert.equal(x.status, 200);
    const id3 = await mk('art.ba', 'Artist Ba', 'production'), c3 = await login('art.ba');
    x = await raw('/api/pmx/export?format=xml', c3); assert.match(x.buf.toString('utf8'), /projects="0"/, 'người ngoài: tệp rỗng');
    assert.equal((await raw('/api/pmx/export?format=xlsx&project=' + pid, c3)).status, 404);
    assert.equal((await raw('/api/pmx/export')).status, 401);
    assert.ok(id3);
  } finally { child.kill('SIGTERM'); await sleep(150); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
