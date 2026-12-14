// Goku CRM V5.7 · Nơi làm việc – Danh sách nhân sự toàn công ty (hồ sơ nhân sự KHÔNG phụ thuộc tài khoản CRM)
// - Bảng mới workplace_employees: mỗi nhân sự 1 dòng (có hoặc không có tài khoản CRM); user_id liên kết tài khoản (tuỳ chọn, duy nhất).
//   Nhãn có màu: workplace_emp_labels. Lịch sử thay đổi (ai, khi nào, đổi gì): workplace_emp_history (+ audit chung).
// - Khi khởi động (và mỗi lần mở danh sách): tài khoản CRM đang hoạt động chưa có hồ sơ → tự tạo hồ sơ liên kết, lấy mã NV /
//   ngày vào / bộ phận từ users.hr_* (V5.2), vị trí = chức danh tài khoản. KHÔNG xoá / đổi cột cũ của users.
// - NGUỒN CHÍNH = workplace_employees. Đồng bộ 2 chiều cho 3 trường Mã NV · Ngày vào · Phòng ban của hồ sơ có liên kết:
//   sửa hồ sơ (tay / nhập Excel / thao tác hàng loạt) → ghi lại users.hr_code / hr_hire_date / hr_dept (bảng công, chấm công đọc
//   các cột này như cũ); sửa "Hồ sơ" kiểu cũ (PUT /api/workplace/profile/:id) → cập nhật lại hồ sơ liên kết (syncFromUser).
//   Chấm công / bảng công vẫn chạy theo tài khoản; mã chấm công chỉ lưu để đối chiếu máy chấm công sau.
// - Quyền (kiểm tra ở máy chủ): HCNS · BOD · Admin xem đủ cột, thêm / sửa / xoá, nhập / xuất, gán nhãn, xem lịch sử.
//   Vai trò khác: chỉ danh bạ cơ bản (Mã NV, Họ tên, Phòng ban, Vị trí, Chức vụ, Trạng thái) – không ngày sinh, giới tính,
//   chữ ký số, SĐT, email, ghi chú, nhãn; mọi API ghi / nhập / xuất / lịch sử trả 403.
// - Logic nhập (nhận diện tiêu đề, đọc ngày, xem trước) dùng chung với bản offline: public/assets/js/v57/workplace-hr-core.js.
//   Máy chủ luôn lập lại kế hoạch nhập từ dữ liệu gửi lên (không tin bản xem trước của trình duyệt) và ghi trong 1 giao dịch.
import fs from 'node:fs';
import path from 'node:path';
import { db, tx, audit } from './db.js';
import { ROOT } from './config.js';
import { DEPT } from './scope.js';
import { ROLES } from './auth.js';

let CORE = null;
export function hrCore() {
  if (CORE) return CORE;
  const src = fs.readFileSync(path.join(ROOT, 'public/assets/js/v57/workplace-hr-core.js'), 'utf8');
  const m = { exports: {} };
  new Function('module', 'window', src)(m, undefined);
  return (CORE = m.exports);
}

db.exec(`
CREATE TABLE IF NOT EXISTS workplace_employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL DEFAULT '', att_code TEXT NOT NULL DEFAULT '', name TEXT NOT NULL,
  dept TEXT NOT NULL DEFAULT '', position TEXT NOT NULL DEFAULT '', rank TEXT NOT NULL DEFAULT '',
  hire_date TEXT NOT NULL DEFAULT '', birth_date TEXT NOT NULL DEFAULT '', gender TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
  signature INTEGER NOT NULL DEFAULT 0, signature_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'working', quit_date TEXT NOT NULL DEFAULT '',
  labels TEXT NOT NULL DEFAULT '[]', note TEXT NOT NULL DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), created_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT, updated_by TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS wp_emp_user ON workplace_employees(user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS wp_emp_code ON workplace_employees(lower(code)) WHERE code <> '';
CREATE INDEX IF NOT EXISTS wp_emp_status ON workplace_employees(status);
CREATE TABLE IF NOT EXISTS workplace_emp_labels (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, color TEXT NOT NULL DEFAULT '#315be8', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE UNIQUE INDEX IF NOT EXISTS wp_emp_label_name ON workplace_emp_labels(lower(name));
CREATE TABLE IF NOT EXISTS workplace_emp_history (id INTEGER PRIMARY KEY AUTOINCREMENT, emp_id INTEGER NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now')), by_name TEXT NOT NULL DEFAULT '', action TEXT NOT NULL, changes TEXT NOT NULL DEFAULT '[]');
CREATE INDEX IF NOT EXISTS wp_emp_hist ON workplace_emp_history(emp_id, id);
`);

const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
const json = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const FULL = ['hr', 'bod', 'admin'];
export const hrFull = u => FULL.includes(u?.role);
const DEPT_LABELS = { admin: 'Quản trị', bod: 'Ban giám đốc', sales: 'Kinh doanh', marketing: 'Marketing', account: 'Account', production: 'Sản xuất', docs: 'Hồ sơ dự án', finance: 'Kế toán', hr: 'Hành chính nhân sự' };
const LEAD_ROLES = ['sales_director', 'sales_lead', 'mkt_lead', 'account_lead', 'production_lead'];
const userDept = u => (u?.hr_dept || '').trim() || DEPT_LABELS[DEPT[u?.role]] || ROLES[u?.role] || '';
const rankOf = u => u.role === 'bod' ? 'Ban giám đốc' : u.role === 'sales_director' ? 'Giám đốc kinh doanh' : LEAD_ROLES.includes(u.role) ? 'Trưởng phòng' : 'Nhân viên';
const COLS = { code: 'code', attCode: 'att_code', name: 'name', dept: 'dept', position: 'position', rank: 'rank', hireDate: 'hire_date', birthDate: 'birth_date', gender: 'gender', email: 'email', phone: 'phone', signature: 'signature', signatureNote: 'signature_note', status: 'status', quitDate: 'quit_date', note: 'note' };

// ---------------------------------------------------------------- đọc
function labelsAll() { return db.prepare('SELECT id, name, color FROM workplace_emp_labels ORDER BY lower(name)').all(); }
function rowOut(r, labelsById) {
  const ids = json(r.labels, []).filter(id => labelsById.has(id));
  return {
    id: r.id, code: r.code, attCode: r.att_code, name: r.name, dept: r.dept, position: r.position, rank: r.rank,
    hireDate: r.hire_date, birthDate: r.birth_date, gender: r.gender, email: r.email, phone: r.phone,
    signature: !!r.signature, signatureNote: r.signature_note, status: r.status, quitDate: r.quit_date,
    labels: ids, labelNames: ids.map(id => labelsById.get(id).name), note: r.note, userId: r.user_id || null,
    createdAt: r.created_at, createdBy: r.created_by, updatedAt: r.updated_at || '', updatedBy: r.updated_by || ''
  };
}
export function employeesAll() {
  const lb = new Map(labelsAll().map(l => [l.id, l]));
  return db.prepare('SELECT * FROM workplace_employees ORDER BY id').all().map(r => rowOut(r, lb));
}
const empRow = id => db.prepare('SELECT * FROM workplace_employees WHERE id=?').get(Number(id));
const empOut = r => r ? rowOut(r, new Map(labelsAll().map(l => [l.id, l]))) : null;

// ---------------------------------------------------------------- đồng bộ với tài khoản CRM
const codeTaken = (code, exceptId = 0) => !!code && !!db.prepare("SELECT 1 FROM workplace_employees WHERE code<>'' AND lower(code)=lower(?) AND id<>?").get(code, exceptId);
/** Tài khoản đang hoạt động chưa có hồ sơ → tạo hồ sơ liên kết (mã NV trùng hồ sơ khác → để trống, ghi lịch sử). Trả số hồ sơ tạo mới. */
export function syncEmployeesFromUsers(by = 'Hệ thống') {
  const users = db.prepare('SELECT u.* FROM users u LEFT JOIN workplace_employees e ON e.user_id=u.id WHERE u.active=1 AND e.id IS NULL ORDER BY u.id').all();
  if (!users.length) return 0;
  let n = 0;
  tx(() => {
    for (const u of users) {
      // Hồ sơ đã nhập (vd từ Excel) trùng Mã NV với tài khoản, chưa liên kết → liên kết thay vì tạo trùng
      const code = String(u.hr_code || '').trim().slice(0, 30);
      const same = code ? db.prepare("SELECT * FROM workplace_employees WHERE user_id IS NULL AND code<>'' AND lower(code)=lower(?)").get(code) : null;
      if (same) { db.prepare("UPDATE workplace_employees SET user_id=?, updated_at=datetime('now'), updated_by=? WHERE id=?").run(u.id, by, same.id); hist(same.id, by, 'link', [{ k: 'userId', l: 'Tài khoản CRM', from: '', to: u.username }]); continue; }
      const dup = codeTaken(code);
      const r = db.prepare(`INSERT INTO workplace_employees(code, name, dept, position, rank, hire_date, email, gender, status, user_id, created_by, note)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(dup ? '' : code, u.name, userDept(u), String(u.title || ROLES[u.role] || '').slice(0, 120), rankOf(u), /^\d{4}-\d{2}-\d{2}$/.test(u.hr_hire_date || '') ? u.hr_hire_date : '', /@/.test(u.email || '') ? String(u.email).toLowerCase().slice(0, 160) : '', ['Nam', 'Nữ'].includes(u.gender) ? u.gender : '', 'working', u.id, by, dup ? `Mã NV "${code}" của tài khoản trùng hồ sơ khác – cần kiểm tra.` : '');
      hist(Number(r.lastInsertRowid), by, 'auto', [{ k: 'userId', l: 'Tạo từ tài khoản CRM', from: '', to: u.username }]);
      n++;
    }
  });
  return n;
}
/** Ghi lại Mã NV / Ngày vào / Phòng ban của hồ sơ có liên kết vào users.hr_* (bảng công, chấm công vẫn đọc cột cũ) */
function pushToUser(e) {
  if (!e?.user_id) return;
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(e.user_id); if (!u) return;
  // phòng ban trùng nhãn mặc định theo vai trò → để trống hr_dept (hiển thị như cũ); khác → ghi đè bộ phận hiển thị
  const want = { hr_code: e.code || '', hr_hire_date: e.hire_date || '', hr_dept: !e.dept || e.dept === userDept({ ...u, hr_dept: '' }) ? '' : e.dept };
  for (const [c, v] of Object.entries(want)) if ((u[c] || '') !== v) db.prepare(`UPDATE users SET ${c}=? WHERE id=?`).run(v, u.id);
}
/** Sửa hồ sơ kiểu cũ (users.hr_*) → cập nhật hồ sơ liên kết (gọi từ PUT /api/workplace/profile/:id) */
export function syncFromUser(userId, by = 'Hệ thống') {
  try {
    syncEmployeesFromUsers(by);
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(Number(userId)); if (!u) return;
    const e = db.prepare('SELECT * FROM workplace_employees WHERE user_id=?').get(u.id); if (!e) return;
    const code = String(u.hr_code || '').trim().slice(0, 30);
    const want = { code: codeTaken(code, e.id) ? e.code : code, hire_date: u.hr_hire_date || '', dept: userDept(u) };
    const ch = [];
    for (const [c, v] of Object.entries(want)) if ((e[c] || '') !== v) { ch.push({ k: c, l: { code: 'Mã NV', hire_date: 'Ngày vào', dept: 'Phòng ban' }[c], from: e[c] || '', to: v }); db.prepare(`UPDATE workplace_employees SET ${c}=? WHERE id=?`).run(v, e.id); }
    if (ch.length) { db.prepare("UPDATE workplace_employees SET updated_at=datetime('now'), updated_by=? WHERE id=?").run(by, e.id); hist(e.id, by, 'profile', ch); }
  } catch (err) { console.error('[workplace hr sync]', err.message); }
}
function hist(empId, by, action, changes) { db.prepare('INSERT INTO workplace_emp_history(emp_id, by_name, action, changes) VALUES(?,?,?,?)').run(empId, by || '', action, JSON.stringify((changes || []).slice(0, 40))); }

// ---------------------------------------------------------------- ghi
/** Nhãn theo tên → id (tạo nhãn mới nếu chưa có, màu xoay vòng) */
function labelIds(names) {
  const C = hrCore(), out = [];
  for (const n of names || []) {
    const name = C.str(n, 40); if (!name) continue;
    let l = db.prepare('SELECT id FROM workplace_emp_labels WHERE lower(name)=lower(?)').get(name);
    if (!l) { const cnt = db.prepare('SELECT COUNT(*) n FROM workplace_emp_labels').get().n; l = { id: Number(db.prepare('INSERT INTO workplace_emp_labels(name, color) VALUES(?,?)').run(name, C.COLORS[cnt % C.COLORS.length]).lastInsertRowid) }; }
    if (!out.includes(l.id)) out.push(l.id);
  }
  return out;
}
/** Áp dữ liệu đã kiểm tra (clean) lên hồ sơ id (0 = tạo mới). mergeLabels: nhập Excel chỉ THÊM nhãn. Trả hồ sơ sau ghi. */
function writeEmp(id, data, user, action, { mergeLabels = false, userId } = {}) {
  const cur = id ? empRow(id) : null;
  if (id && !cur) throw fail('Không tìm thấy hồ sơ nhân sự.', 404);
  if (data.code !== undefined && codeTaken(data.code, id || 0)) throw fail(`Mã NV "${data.code}" đã có ở hồ sơ khác.`, 409);
  const set = {};
  for (const [k, c] of Object.entries(COLS)) if (data[k] !== undefined) set[c] = k === 'signature' ? (data[k] ? 1 : 0) : data[k];
  if (data.status && data.status !== 'quit' && data.quitDate === undefined && cur?.quit_date) set.quit_date = '';
  if (data.labelNames !== undefined || data.labels !== undefined) {
    let ids = data.labels !== undefined ? data.labels.map(Number).filter(x => db.prepare('SELECT 1 FROM workplace_emp_labels WHERE id=?').get(x)) : labelIds(data.labelNames);
    if (mergeLabels && cur) ids = [...new Set([...json(cur.labels, []), ...ids])];
    set.labels = JSON.stringify(ids);
  }
  if (userId !== undefined) {
    const curU = cur?.user_id || null;
    if (userId && userId !== curU) {
      if (!db.prepare('SELECT 1 FROM users WHERE id=?').get(userId)) throw fail('Tài khoản CRM không tồn tại.');
      // Chuyển liên kết: hồ sơ cũ của tài khoản (vd tự tạo) thành hồ sơ không tài khoản – rồi có thể xoá nếu trùng
      const o = db.prepare('SELECT id, name FROM workplace_employees WHERE user_id=? AND id<>?').get(userId, id || 0);
      if (o) { db.prepare("UPDATE workplace_employees SET user_id=NULL, updated_at=datetime('now'), updated_by=? WHERE id=?").run(user.name || '', o.id); hist(o.id, user.name || '', 'link', [{ k: 'userId', l: 'Chuyển tài khoản CRM sang hồ sơ khác', from: '#' + userId, to: '' }]); }
    }
    if (!userId && curU && db.prepare('SELECT active FROM users WHERE id=?').get(curU)?.active) throw fail('Tài khoản CRM đang hoạt động phải có hồ sơ – muốn đổi, hãy liên kết tài khoản này ở hồ sơ khác (hồ sơ này tự bỏ liên kết).', 409);
    set.user_id = userId || null;
  }
  const by = user.name || user.username || '';
  let eid = id, changes = [];
  if (cur) {
    const before = empOut(cur);
    const keys = Object.keys(set);
    if (!keys.length) return before;
    db.prepare(`UPDATE workplace_employees SET ${keys.map(k => `${k}=?`).join(', ')}, updated_at=datetime('now'), updated_by=? WHERE id=?`).run(...keys.map(k => set[k]), by, id);
    const after = empOut(empRow(id));
    changes = hrCore().diff(before, pick(after, before));
    if (set.labels !== undefined && JSON.stringify(json(cur.labels, [])) !== set.labels) changes = changes.filter(c => c.k !== 'labels').concat([{ k: 'labels', l: 'Nhãn', from: before.labelNames.join(', '), to: after.labelNames.join(', ') }]);
    if (set.user_id !== undefined && (cur.user_id || null) !== set.user_id) changes.push({ k: 'userId', l: 'Tài khoản CRM', from: cur.user_id ? '#' + cur.user_id : '', to: set.user_id ? '#' + set.user_id : '' });
  } else {
    if (!set.name) throw fail('Thiếu họ và tên.');
    if (!set.status) set.status = 'working';
    const keys = Object.keys(set);
    eid = Number(db.prepare(`INSERT INTO workplace_employees(${keys.join(', ')}, created_by) VALUES(${keys.map(() => '?').join(', ')}, ?)`).run(...keys.map(k => set[k]), by).lastInsertRowid);
    changes = [{ k: 'name', l: 'Tạo hồ sơ', from: '', to: set.name }];
  }
  if (changes.length) hist(eid, by, action, changes);
  const row = empRow(eid);
  pushToUser(row);
  return empOut(row);
}
const pick = (after, before) => { const o = {}; for (const k of Object.keys(COLS)) if (String(after[k] ?? '') !== String(before[k] ?? '')) o[k] = after[k]; return o; };

function listFor(user) {
  syncEmployeesFromUsers();
  const C = hrCore(), full = hrFull(user);
  const all = employeesAll().map(e => (e.userId === user.id ? { ...e, self: true } : e));
  const labels = labelsAll();
  const depts = [...new Set(all.map(e => e.dept).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
  return {
    ok: true, full, canEdit: full, canImport: full, labels: full ? labels : [], depts,
    statuses: C.STATUSES, counts: C.counts(all),
    users: full ? db.prepare('SELECT id, name, username, role, active FROM users ORDER BY name').all().map(u => ({ id: u.id, name: u.name, username: u.username, role: ROLES[u.role] || u.role, active: !!u.active })) : [],
    employees: all.map(e => C.project(e, full))
  };
}
const need = (user, what = 'thao tác này') => { if (!hrFull(user)) throw fail(`Chỉ Hành chính nhân sự, Ban giám đốc hoặc Admin được ${what}.`, 403); };

// ---------------------------------------------------------------- nhập Excel
/** body: { matrix: [[ô…]…], dryRun } – ô là chuỗi / số (serial Excel). Trả kế hoạch; dryRun=false → ghi trong 1 giao dịch. */
export function importEmployees(user, body) {
  need(user, 'nhập danh sách nhân sự');
  const C = hrCore();
  const matrix = Array.isArray(body?.matrix) ? body.matrix.slice(0, 3020).map(r => (Array.isArray(r) ? r.slice(0, 60).map(c => (typeof c === 'number' || typeof c === 'boolean' ? c : C.str(c, 2000))) : [])) : null;
  if (!matrix || !matrix.length) throw fail('Tệp không có dữ liệu.');
  syncEmployeesFromUsers();
  const plan = C.planImport(matrix, employeesAll());
  if (!plan.ok) throw fail(plan.error);
  if (body.dryRun !== false) return { ok: true, dryRun: true, plan };
  const by = user.name || user.username;
  const res = { created: 0, updated: 0, same: 0, errors: 0 };
  tx(() => {
    for (const r of plan.rows) {
      if (r.action === 'error') { res.errors++; continue; }
      if (r.action === 'same') { res.same++; continue; }
      writeEmp(r.action === 'update' ? r.id : 0, r.data, user, 'import', { mergeLabels: true });
      res[r.action === 'new' ? 'created' : 'updated']++;
    }
  });
  audit(user.username, 'workplace', 'hr-import', '', `${res.created} mới · ${res.updated} cập nhật · ${res.errors} lỗi`);
  return { ok: true, dryRun: false, plan, result: res };
}

// ---------------------------------------------------------------- API
export function mountEmployees(app, { wrap, requireAuth }, { toXlsx, toCsv }) {
  try { const n = syncEmployeesFromUsers('Khởi động'); if (n) console.log(`[workplace] Tạo ${n} hồ sơ nhân sự từ tài khoản CRM.`); } catch (e) { console.error('[workplace hr]', e.message); }
  const C = hrCore();
  app.get('/api/workplace/employees', requireAuth, wrap(req => listFor(req.user)));
  app.post('/api/workplace/employees', requireAuth, wrap(req => {
    need(req.user, 'thêm hồ sơ nhân sự');
    const c = C.clean(req.body || {}, {});
    if (c.errors.length) throw fail(c.errors.join('; '));
    const uid = req.body?.userId ? Number(req.body.userId) : undefined;
    const e = tx(() => writeEmp(0, c.data, req.user, 'create', { userId: uid }));
    audit(req.user.username, 'workplace', 'hr-create', e.id, e.name);
    return { ok: true, employee: e };
  }));
  app.put('/api/workplace/employees/:id', requireAuth, wrap(req => {
    need(req.user, 'sửa hồ sơ nhân sự');
    const b = req.body || {};
    const c = C.clean(b, { partial: true });
    if (c.errors.length) throw fail(c.errors.join('; '));
    if (Array.isArray(b.labels)) { c.data.labels = b.labels; delete c.data.labelNames; }
    const e = tx(() => writeEmp(Number(req.params.id), c.data, req.user, 'edit', { userId: b.userId === undefined ? undefined : (Number(b.userId) || null) }));
    audit(req.user.username, 'workplace', 'hr-edit', e.id, Object.keys(c.data).join(','));
    return { ok: true, employee: e };
  }));
  app.delete('/api/workplace/employees/:id', requireAuth, wrap(req => {
    need(req.user, 'xoá hồ sơ nhân sự');
    const r = empRow(req.params.id); if (!r) throw fail('Không tìm thấy hồ sơ nhân sự.', 404);
    if (r.user_id && db.prepare('SELECT active FROM users WHERE id=?').get(r.user_id)?.active) throw fail('Hồ sơ đang liên kết tài khoản CRM đang hoạt động – chuyển trạng thái "Nghỉ việc" (hoặc khoá tài khoản) thay vì xoá.', 409);
    db.prepare('DELETE FROM workplace_employees WHERE id=?').run(r.id);
    hist(r.id, req.user.name, 'delete', [{ k: 'name', l: 'Xoá hồ sơ', from: r.name + (r.code ? ' (' + r.code + ')' : ''), to: '' }]);
    audit(req.user.username, 'workplace', 'hr-delete', r.id, r.name);
    return { ok: true };
  }));
  // Thao tác hàng loạt: gán / gỡ nhãn · đổi phòng ban · đổi trạng thái
  app.post('/api/workplace/employees/bulk', requireAuth, wrap(req => {
    need(req.user, 'thao tác hàng loạt trên hồ sơ nhân sự');
    const b = req.body || {}, ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(Number).filter(Boolean))].slice(0, 3000);
    if (!ids.length) throw fail('Chưa chọn nhân sự nào.');
    let data;
    if (b.action === 'dept') { data = { dept: C.str(b.dept, 80) }; if (!data.dept) throw fail('Nhập phòng ban.'); }
    else if (b.action === 'status') { const st = C.parseStatus(b.status); if (st.err || !st.v) throw fail('Trạng thái không hợp lệ.'); data = { status: st.v }; if (st.v === 'quit') { const d = C.parseDate(b.quitDate); if (d.err) throw fail('Ngày nghỉ việc không hợp lệ.'); if (d.v) data.quitDate = d.v; } }
    else if (b.action === 'labels') { if (!Array.isArray(b.add) && !Array.isArray(b.remove)) throw fail('Chọn nhãn cần gán / gỡ.'); }
    else throw fail('Thao tác không hợp lệ.');
    let n = 0;
    tx(() => {
      for (const id of ids) {
        const cur = empRow(id); if (!cur) continue;
        if (b.action === 'labels') {
          const have = json(cur.labels, []), add = (b.add || []).map(Number), rm = (b.remove || []).map(Number);
          const next = [...new Set([...have.filter(x => !rm.includes(x)), ...add])];
          if (JSON.stringify(next) === JSON.stringify(have)) continue;
          writeEmp(id, { labels: next }, req.user, 'bulk'); n++;
        } else { writeEmp(id, data, req.user, 'bulk'); n++; }
      }
    });
    audit(req.user.username, 'workplace', 'hr-bulk', '', `${b.action} · ${n} hồ sơ`);
    return { ok: true, updated: n };
  }));
  app.get('/api/workplace/employees/:id/history', requireAuth, wrap(req => {
    need(req.user, 'xem lịch sử hồ sơ nhân sự');
    return { ok: true, history: db.prepare('SELECT * FROM workplace_emp_history WHERE emp_id=? ORDER BY id DESC LIMIT 200').all(Number(req.params.id)).map(h => ({ at: h.at, by: h.by_name, action: h.action, changes: json(h.changes, []) })) };
  }));
  app.post('/api/workplace/employees/import', requireAuth, wrap(req => importEmployees(req.user, req.body || {})));
  // Xuất theo bộ lọc (status, dept, label, q) hoặc theo dòng đã chọn (ids); cột theo cols (mặc định đủ cột mẫu nhập)
  app.get('/api/workplace/employees/export', requireAuth, (req, res) => {
    try {
      need(req.user, 'xuất danh sách nhân sự');
      const q = req.query || {};
      let list = employeesAll();
      const ids = String(q.ids || '').split(',').map(Number).filter(Boolean);
      list = ids.length ? list.filter(e => ids.includes(e.id)) : C.filter(list, { status: q.status, dept: q.dept, label: q.label, q: q.q });
      list = C.sort(list, C.FIELD[q.sort] ? q.sort : 'code', q.dir === 'desc' ? 'desc' : 'asc');
      const cols = String(q.cols || '').split(',').filter(k => C.FIELD[k]);
      const lb = Object.fromEntries(labelsAll().map(l => [l.id, l]));
      const rows = C.exportMatrix(list, cols, lb);
      const fmt = q.format === 'csv' ? 'csv' : 'xlsx', stamp = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
      const name = `danh-sach-nhan-su-${stamp}.${fmt}`;
      audit(req.user.username, 'workplace', 'hr-export', '', `${list.length} nhân sự · ${fmt}`);
      res.set('Cache-Control', 'no-store'); res.set('Content-Disposition', `attachment; filename="${name}"`);
      if (fmt === 'csv') return res.type('text/csv; charset=utf-8').send(toCsv(rows));
      const styled = rows.map((r, i) => (i === 0 ? r.map(v => ({ v, s: 2 })) : r.map((v, j) => ({ v, s: j === 0 ? 4 : 8 }))));
      res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(toXlsx(styled, 'Danh sach nhan su', { freeze: { x: 3, y: 1 }, cols: [5, ...rows[0].slice(1).map(h => (/Họ và tên|Vị trí|Ghi chú|Email/.test(h) ? 26 : /Phòng ban|Chức vụ|Nhãn/.test(h) ? 20 : 14))] }));
    } catch (e) { res.status(e.status || 400).json({ ok: false, error: e.message }); }
  });
  // Nhãn: thêm / sửa (tên, màu) / xoá (gỡ khỏi mọi hồ sơ)
  const color = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#315be8');
  app.post('/api/workplace/employee-labels', requireAuth, wrap(req => {
    need(req.user, 'quản lý nhãn');
    const name = C.str(req.body?.name, 40); if (!name) throw fail('Nhập tên nhãn.');
    if (db.prepare('SELECT 1 FROM workplace_emp_labels WHERE lower(name)=lower(?)').get(name)) throw fail('Đã có nhãn cùng tên.', 409);
    const id = Number(db.prepare('INSERT INTO workplace_emp_labels(name, color) VALUES(?,?)').run(name, color(req.body?.color)).lastInsertRowid);
    audit(req.user.username, 'workplace', 'hr-label-add', id, name);
    return { ok: true, label: db.prepare('SELECT id, name, color FROM workplace_emp_labels WHERE id=?').get(id), labels: labelsAll() };
  }));
  app.put('/api/workplace/employee-labels/:id', requireAuth, wrap(req => {
    need(req.user, 'quản lý nhãn');
    const l = db.prepare('SELECT * FROM workplace_emp_labels WHERE id=?').get(Number(req.params.id)); if (!l) throw fail('Không tìm thấy nhãn.', 404);
    const name = req.body?.name === undefined ? l.name : C.str(req.body.name, 40); if (!name) throw fail('Nhập tên nhãn.');
    if (db.prepare('SELECT 1 FROM workplace_emp_labels WHERE lower(name)=lower(?) AND id<>?').get(name, l.id)) throw fail('Đã có nhãn cùng tên.', 409);
    db.prepare('UPDATE workplace_emp_labels SET name=?, color=? WHERE id=?').run(name, req.body?.color === undefined ? l.color : color(req.body.color), l.id);
    return { ok: true, labels: labelsAll() };
  }));
  app.delete('/api/workplace/employee-labels/:id', requireAuth, wrap(req => {
    need(req.user, 'quản lý nhãn');
    const id = Number(req.params.id);
    tx(() => {
      for (const r of db.prepare("SELECT id, labels FROM workplace_employees WHERE labels LIKE '%' || ? || '%'").all(String(id))) {
        const next = json(r.labels, []).filter(x => x !== id); db.prepare('UPDATE workplace_employees SET labels=? WHERE id=?').run(JSON.stringify(next), r.id);
      }
      db.prepare('DELETE FROM workplace_emp_labels WHERE id=?').run(id);
    });
    audit(req.user.username, 'workplace', 'hr-label-delete', id, '');
    return { ok: true, labels: labelsAll() };
  }));
}
