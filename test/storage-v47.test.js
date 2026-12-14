// V4.7 · Lưu trữ theo bản ghi (kv_items), chuyển đổi dữ liệu cũ, đồng bộ chênh lệch có phân quyền
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v47-storage-'));
const port = 35000 + Math.floor(Math.random() * 15000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: baseUrl, WEB_SETUP_TOKEN: '', LARK_APP_ID: '', ZALO_APP_ID: '', PUSH_DRY_RUN: '1', HUNTER_ENABLED: '0', GOKU_FREEZE_CACHE: '1' };
const ok = fs.existsSync(path.join(root, 'node_modules/express/index.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(url, { method = 'GET', cookie = '', body } = {}) {
  const r = await fetch(baseUrl + url, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, headers: r.headers, text: t, data: (() => { try { return JSON.parse(t); } catch { return t; } })() };
}
// cùng công thức với server/state.js idsHash và sync.js
function idsHash(ids) {
  let h = 0x811c9dc5;
  for (const s of ids) { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= 31; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + '.' + ids.length;
}

// ---- dữ liệu V4.6: mỗi danh sách là một khối JSON trong kv
const lead = (i, sales) => ({ id: 'L' + i, name: 'Công ty ' + i, phone: '09' + String(i).padStart(8, '0'), sales, status: 'Mới', score: i % 100, notes: [{ id: 'n' + i, text: 'Ghi chú ' + i }] });
const LEGACY = {
  leads: Array.from({ length: 40 }, (_, i) => lead(i, i % 2 ? 'Sales A' : 'Sales B')),
  deals: [{ id: 7, name: 'Cơ hội số', sales: 'Sales A', status: 'Brief' }, { id: 'D2', name: 'Cơ hội 2', sales: 'Sales B', status: 'Báo giá' }],
  contacts: [],
  pmSprints: [{ id: 's1', name: 'Sprint 1' }, { id: 's2', name: 'Sprint 2' }],
  dupIds: [{ id: 1, a: 1 }, { id: 1, a: 2 }],
  sales: ['Tất cả Sales', 'Sales A'],
  v24: { permissions: {} }
};
function makeLegacyDb() {
  const d = new DatabaseSync(path.join(dataDir, 'goku-crm.sqlite'));
  d.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT);
    CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, rev INTEGER NOT NULL, updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE INDEX kv_rev ON kv(rev);`);
  let rev = 0;
  for (const [k, v] of Object.entries(LEGACY)) d.prepare("INSERT INTO kv(key,value,rev,updated_by,updated_at) VALUES(?,?,?,?,'2026-01-02 03:04:05')").run(k, JSON.stringify(v), ++rev, 'admin');
  d.prepare("INSERT INTO meta(k,v) VALUES('rev',?)").run(String(rev));
  d.close();
}
const openDb = () => new DatabaseSync(path.join(dataDir, 'goku-crm.sqlite'));

test('V4.7 lưu theo bản ghi: chuyển đổi, ghi chỉ dòng đổi, chênh lệch có phân quyền', { skip: ok ? false : 'thiếu express' }, async () => {
  makeLegacyDb();
  execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/create-admin.js', 'admin', 'Quản trị', 'Password!123456'], { cwd: root, env, stdio: 'pipe' });
  let child, err = '';
  const start = async () => {
    child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr.on('data', b => err += b);
    for (let i = 0; i < 100; i++) { try { if ((await req('/api/health')).status === 200) return; } catch {} await sleep(100); }
    throw new Error('server không chạy: ' + err);
  };
  const stop = async () => { child.kill(); await new Promise(r => child.once('exit', r)); };
  try {
    await start();
    const login = async u => { const r = await req('/api/auth/login', { method: 'POST', body: { username: u, password: 'Password!123456' } }); assert.equal(r.status, 200, u + r.text); return r.headers.get('set-cookie').split(';')[0]; };
    const admin = await login('admin');

    // ---- 1) chuyển đổi một lần, có sao lưu, không mất dữ liệu
    const backups = fs.readdirSync(path.join(dataDir, 'backups')).filter(f => /^truoc-v47-.*\.sqlite$/.test(f));
    assert.equal(backups.length, 1, 'có đúng 1 bản sao lưu trước chuyển đổi');
    const bk = new DatabaseSync(path.join(dataDir, 'backups', backups[0]), { readOnly: true });
    assert.deepEqual(JSON.parse(bk.prepare("SELECT value FROM kv WHERE key='leads'").get().value), LEGACY.leads, 'bản sao lưu còn khối cũ');
    bk.close();
    let st = await req('/api/state', { cookie: admin });
    assert.equal(st.status, 200);
    for (const [k, v] of Object.entries(LEGACY)) assert.deepEqual(st.data.data[k], v, 'giữ nguyên ' + k);
    let db = openDb();
    const kvRow = k => db.prepare('SELECT items, rev FROM kv WHERE key=?').get(k);
    for (const k of ['leads', 'deals', 'contacts', 'pmSprints']) assert.equal(kvRow(k).items, 1, k + ' lưu theo bản ghi');
    for (const k of ['dupIds', 'sales', 'v24']) assert.equal(kvRow(k).items, 0, k + ' giữ dạng khối');
    assert.equal(db.prepare("SELECT COUNT(*) n FROM kv_items WHERE key='leads' AND deleted=0").get().n, 40);
    assert.equal(db.prepare("SELECT id FROM kv_items WHERE key='deals' ORDER BY ord").all().map(r => r.id).join(','), '7,D2', 'giữ thứ tự');
    const mark = db.prepare("SELECT v FROM meta WHERE k='storage_v47'").get().v;
    assert.ok(JSON.parse(mark).moved.leads === 40);
    const rev0 = st.data.rev;

    // ---- 2) items: chỉ ghi dòng đổi
    const L5 = { ...LEGACY.leads[5], status: 'Đang liên hệ' };
    let r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'leads', type: 'items', upserts: [L5], deletes: [] }] } });
    assert.equal(r.status, 200, r.text);
    const rev1 = r.data.rev;
    const written = since => db.prepare("SELECT id FROM kv_items WHERE key='leads' AND rev>?").all(since).map(x => x.id).sort();
    assert.deepEqual(written(rev0), ['L5'], 'chỉ 1 dòng được ghi');
    st = await req('/api/state', { cookie: admin });
    assert.deepEqual(st.data.data.leads.map(l => l.id), LEGACY.leads.map(l => l.id), 'thứ tự không đổi');
    assert.equal(st.data.data.leads[5].status, 'Đang liên hệ');

    // ---- 3) set cả mảng: chỉ ghi dòng đổi, thứ tự đúng theo mảng gửi lên (bản ghi mới chèn giữa)
    const arr = st.data.data.leads.map(x => ({ ...x }));
    arr[10].score = 999; const changedId = arr[10].id;
    arr.splice(3, 0, lead(100, 'Sales A'));
    r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'leads', type: 'set', value: arr }] } });
    assert.equal(r.status, 200, r.text);
    const rev2 = r.data.rev;
    assert.deepEqual(written(rev1), ['L100', changedId].sort(), 'set chỉ ghi 2 dòng đổi');
    st = await req('/api/state', { cookie: admin });
    assert.deepEqual(st.data.data.leads.map(l => l.id), arr.map(l => l.id), 'thứ tự giữ đúng mảng set');
    // bản ghi mới từ items → lên đầu (như trước)
    r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'leads', type: 'items', upserts: [lead(101, 'Sales B')], deletes: ['L7'] }] } });
    assert.equal(r.status, 200, r.text);
    const rev3 = r.data.rev;
    st = await req('/api/state', { cookie: admin });
    assert.equal(st.data.data.leads[0].id, 'L101');
    assert.ok(!st.data.data.leads.some(l => l.id === 'L7'), 'đã xoá');
    assert.equal(db.prepare("SELECT deleted FROM kv_items WHERE key='leads' AND id='L7'").get().deleted, 1, 'giữ bia mộ để đồng bộ xoá');

    // ---- 4) changes: máy khách cũ nhận khối đầy đủ; delta=1 nhận chênh lệch
    let ch = await req('/api/state/changes?since=' + rev2, { cookie: admin });
    assert.deepEqual(ch.data.keys.leads, st.data.data.leads, 'máy khách cũ: nguyên danh sách');
    ch = await req('/api/state/changes?since=' + rev2 + '&delta=1', { cookie: admin });
    let d = ch.data.keys.leads;
    assert.equal(d.__delta, true);
    assert.deepEqual(d.upserts.map(x => x.id), ['L101']);
    assert.deepEqual(d.deletes, ['L7']);
    assert.equal(d.h, idsHash(st.data.data.leads.map(l => String(l.id))));
    ch = await req('/api/state/changes?since=' + rev0 + '&delta=1', { cookie: admin });
    assert.deepEqual(ch.data.keys.leads.upserts.map(x => x.id), ['L101', 'L100', 'L5', changedId].filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => st.data.data.leads.findIndex(l => l.id === a) - st.data.data.leads.findIndex(l => l.id === b)), 'upserts theo thứ tự danh sách');
    // xin lại đầy đủ (full=) khi trình duyệt phát hiện lệch
    ch = await req('/api/state/changes?since=' + rev3 + '&delta=1&full=leads', { cookie: admin });
    assert.deepEqual(ch.data.keys.leads, st.data.data.leads);

    // ---- 5) phân quyền: Sales chỉ nhận bản ghi của mình; bị chuyển đi → biến mất (deletes)
    for (const [u, n] of [['sales.a', 'Sales A'], ['sales.b', 'Sales B']]) { const x = await req('/api/users', { method: 'POST', cookie: admin, body: { username: u, name: n, role: 'sales', password: 'Password!123456' } }); assert.equal(x.status, 200, x.text); }
    const sa = await login('sales.a'), sb = await login('sales.b');
    const stA = await req('/api/state', { cookie: sa });
    assert.ok(stA.data.data.leads.length > 0 && stA.data.data.leads.every(l => l.sales === 'Sales A'), 'Sales A chỉ thấy Lead của mình');
    const revA = stA.data.rev;
    const moved = stA.data.data.leads.find(l => l.id === 'L5');
    assert.ok(moved);
    r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'leads', type: 'items', upserts: [{ ...moved, sales: 'Sales B' }, { ...stA.data.data.leads.find(l => l.id === 'L9'), status: 'Đã gọi' }, { ...LEGACY.leads[2], status: 'Của B' }], deletes: [] }] } });
    assert.equal(r.status, 200, r.text);
    const fullA = (await req('/api/state', { cookie: sa })).data.data.leads;
    ch = await req('/api/state/changes?since=' + revA + '&delta=1', { cookie: sa });
    d = ch.data.keys.leads;
    assert.deepEqual(d.upserts.map(x => x.id), ['L9'], 'A chỉ nhận Lead còn trong phạm vi');
    assert.ok(d.deletes.includes('L5'), 'Lead chuyển cho B biến mất ở máy A');
    assert.ok(!JSON.stringify(d.upserts).includes('Của B'), 'không lộ nội dung Lead của B');
    assert.equal(d.h, idsHash(fullA.map(l => String(l.id))), 'mã thứ tự khớp danh sách A được thấy');
    // áp chênh lệch lên bản cũ = bản đầy đủ mới
    const applied = stA.data.data.leads.filter(l => !d.deletes.includes(String(l.id))).map(l => d.upserts.find(u => u.id === l.id) || l);
    assert.deepEqual(applied, fullA);
    const chB = await req('/api/state/changes?since=' + revA + '&delta=1', { cookie: sb });
    assert.ok(chB.data.keys.leads.upserts.some(x => x.id === 'L5'), 'B nhận Lead mới được giao');
    // máy khách cũ của Sales vẫn nhận danh sách đã lọc
    ch = await req('/api/state/changes?since=' + revA, { cookie: sa });
    assert.deepEqual(ch.data.keys.leads, fullA);

    // ---- 6) vượt 8 MB tổng vẫn lưu được; 1 bản ghi > 1 MB bị chặn
    const big = 'x'.repeat(90 * 1024);
    for (let b = 0; b < 4; b++) {
      r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'leads', type: 'items', upserts: Array.from({ length: 30 }, (_, i) => ({ ...lead(1000 + b * 30 + i, 'Sales A'), note: big })), deletes: [] }] } });
      assert.equal(r.status, 200, r.text);
    }
    assert.ok(db.prepare("SELECT SUM(length(value)) n FROM kv_items WHERE key='leads' AND deleted=0").get().n > 9 * 1024 * 1024, 'tổng > 9 MB');
    r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'leads', type: 'items', upserts: [{ ...lead(5000, 'Sales A'), note: 'y'.repeat(1100 * 1024) }], deletes: [] }] } });
    assert.equal(r.status, 400); assert.match(r.data.error, /vượt quá giới hạn/);
    st = await req('/api/state', { cookie: admin });
    assert.equal(st.data.data.leads.length, 41 + 120);
    // khoá mới do phân hệ khác thêm (mảng có id) cũng lưu theo bản ghi
    r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'v47CustomList', type: 'set', value: [{ id: 'p1', t: 1 }, { id: 'p2', t: 2 }] }] } });
    assert.equal(r.status, 200, r.text);
    assert.equal(kvRow('v47CustomList').items, 1);
    // đổi sang dạng khác (đối tượng) → khối, dòng cũ thành bia mộ
    r = await req('/api/state/ops', { method: 'POST', cookie: admin, body: { ops: [{ key: 'pmSprints', type: 'set', value: { off: true } }] } });
    assert.equal(r.status, 200, r.text);
    assert.equal(kvRow('pmSprints').items, 0);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM kv_items WHERE key='pmSprints' AND deleted=0").get().n, 0);
    const before = (await req('/api/state', { cookie: admin })).data.data;
    db.close();

    // ---- 7) khởi động lại: không chuyển đổi lần 2, dữ liệu nguyên vẹn
    await stop();
    await start();
    const admin2 = await login('admin');
    assert.equal(fs.readdirSync(path.join(dataDir, 'backups')).filter(f => f.startsWith('truoc-v47-')).length, 1, 'không sao lưu / chuyển đổi lại');
    db = openDb();
    assert.equal(db.prepare("SELECT v FROM meta WHERE k='storage_v47'").get().v, mark);
    db.close();
    assert.deepEqual((await req('/api/state', { cookie: admin2 })).data.data, before);
    assert.ok(!/TypeError|read only|frozen/i.test(err), 'không sửa nhầm bộ đệm dùng chung: ' + err.slice(0, 500));
  } finally {
    if (child && child.exitCode === null) await stop();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
