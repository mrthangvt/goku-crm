// Goku CRM V3.8 · Quản lý dự án (chuyển từ Lark Base "Dự án": Project → Epic → Task, Sprint, năng lực nhân sự)
// Một nguồn quy tắc duy nhất cho máy chủ và giao diện (trình duyệt lấy qua /api/pm/meta).

export const PROJECT_STAGES = [
  { id: 'Not Started', label: 'Chưa bắt đầu', color: 'gray' },
  { id: 'In Progress', label: 'Đang thực hiện', color: 'blue' },
  { id: 'UAT', label: 'Nghiệm thu (UAT)', color: 'purple' },
  { id: 'Pending', label: 'Tạm dừng', color: 'gold' },
  { id: 'Done', label: 'Hoàn thành', color: 'green', end: true },
  { id: 'Canceled', label: 'Huỷ', color: 'red', end: true }
];
export const TASK_STAGES = [
  { id: 'Backlog', label: 'Backlog', color: 'gray' },
  { id: 'Not Started', label: 'Chưa làm', color: 'teal' }, // V5.1: mỗi trạng thái một màu riêng (trước đây trùng màu "Tạm dừng")
  { id: 'In Progress', label: 'Đang làm', color: 'blue' },
  { id: 'Done', label: 'Hoàn thành', color: 'green', end: true },
  { id: 'Canceled', label: 'Huỷ', color: 'red', end: true }
];
// V5.1: trạng thái Epic có nhãn + màu (giá trị lưu vẫn là EPIC_STATUS cũ)
export const EPIC_STAGES = [
  { id: 'Not Started', label: 'Chưa bắt đầu', color: 'gray' },
  { id: 'In Progress', label: 'Đang triển khai', color: 'blue' },
  { id: 'On Hold', label: 'Tạm hoãn', color: 'gold' },
  { id: 'Completed', label: 'Hoàn thành', color: 'green', end: true },
  { id: 'Dropped', label: 'Bỏ', color: 'red', end: true },
  { id: 'Failed', label: 'Không đạt', color: 'pink', end: true }
];
export const EPIC_STATUS = ['Not Started', 'In Progress', 'On Hold', 'Completed', 'Dropped', 'Failed'];
export const SPRINT_STATUS = ['Upcoming', 'Active', 'Closed', 'Future'];
export const CATEGORIES = ['Client', 'Product R&D', 'Marketing', 'Internal Op', 'Training'];
export const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
export const TASK_PRIORITIES = ['Gấp', 'Cao', 'Trung bình', 'Thấp'];
export const TAGS = ['User Story', 'Task', 'Bug', 'Spike', 'CR'];
export const TEAMS = ['3D', 'Modeling', 'Phim', 'Photo Editor', 'Web', 'UE', 'Photographer', 'Stylist', 'Marketing', 'Account'];
export const SERVICES = ['Ảnh', 'Phim', 'Web', 'UE', '3D', 'Retouch', 'Immersive Room', 'PC', 'App', 'Stylist'];
// Điểm năng lực chuẩn mỗi Sprint theo cấp bậc (Employee Masterdata → Level Baseline)
export const LEVEL_BASELINE = { Intern: 15, Junior: 25, Middle: 40, Senior: 55, Lead: 55, Expert: 70, Manager: 55, Director: 55 };

// Điều kiện để RỜI một giai đoạn (giống "transition rule" trong Lark Base)
export const PROJECT_RULES = {
  'Not Started': [['category', 'Phân loại'], ['priority', 'Ưu tiên'], ['pm', 'PM'], ['productionLead', 'Lead sản xuất'], ['members', 'Nhân sự tham gia'], ['drive', 'Link Drive'], ['actualStart', 'Ngày bắt đầu thực tế'], ['deadline', 'Deadline'], ['_epics', 'ít nhất 1 Epic']],
  'In Progress': [['deliverables', 'Sản phẩm bàn giao']],
  'Pending': [['deliverables', 'Sản phẩm bàn giao']],
  'UAT': [['actualFinish', 'Ngày hoàn thành thực tế']]
};
export const TASK_RULES = {
  'Backlog': [['point', 'Task Point'], ['priority', 'Ưu tiên'], ['sprintId', 'Sprint'], ['tag', 'Loại (Tag)'], ['epicId', 'Epic'], ['team', 'Team']],
  'Not Started': [['actualStart', 'Ngày bắt đầu'], ['deadline', 'Deadline'], ['assignee', 'Người thực hiện']],
  'In Progress': [['result', 'Kết quả']]
};
// V5.1 · User Story (pmTask có tag "User Story") – điều kiện riêng, nhẹ hơn Task: không cần điểm / Sprint / kết quả
export const US_RULES = {
  'Backlog': [['task', 'Tên User Story'], ['epicId', 'Epic'], ['assignee', 'Người phụ trách'], ['deadline', 'Deadline']],
  'Not Started': [['actualStart', 'Ngày bắt đầu']],
  'In Progress': [['_kidsDone', 'Tất cả Task con đã hoàn thành']]
};
// V5.1 · Epic / Hạng mục
export const EPIC_RULES = {
  'Not Started': [['name', 'Tên Epic'], ['begin', 'Ngày bắt đầu'], ['deadline', 'Deadline']],
  'In Progress': [['_itemsDone', 'Tất cả User Story / Task trong Epic đã hoàn thành']],
  'On Hold': [['_itemsDone', 'Tất cả User Story / Task trong Epic đã hoàn thành']]
};
// V5.1 · Luồng chính của từng cấp (nút "Chuyển sang <bước kế tiếp>")
export const STAGE_FLOW = {
  project: ['Not Started', 'In Progress', 'UAT', 'Done'],
  epic: ['Not Started', 'In Progress', 'Completed'],
  us: ['Backlog', 'Not Started', 'In Progress', 'Done'],
  task: ['Backlog', 'Not Started', 'In Progress', 'Done']
};
export const STAGE_NEXT = {
  project: { 'Not Started': 'In Progress', 'In Progress': 'UAT', 'UAT': 'Done', 'Pending': 'In Progress' },
  epic: { 'Not Started': 'In Progress', 'In Progress': 'Completed', 'On Hold': 'In Progress' },
  us: { 'Backlog': 'Not Started', 'Not Started': 'In Progress', 'In Progress': 'Done' },
  task: { 'Backlog': 'Not Started', 'Not Started': 'In Progress', 'In Progress': 'Done' }
};
// V5.1 · Vai trò không được thấy link Brief (máy chủ ẩn trường qua server/field-guard.js – đăng ký ở pm-v51.js)
export const BRIEF_HIDDEN_ROLES = ['production', 'production_lead'];
export const BRIEF_FIELDS = ['brief', 'briefLink', 'briefUrl', 'quotationDoc'];
const empty = v => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
// Điều kiện theo ngữ cảnh (không phải trường của bản ghi)
const CTX_RULES = { _epics: ctx => ctx.epicCount > 0, _kidsDone: ctx => !(ctx.openKids > 0), _itemsDone: ctx => !(ctx.openItems > 0) };

export function missingFor(rules, stage, rec, ctx = {}) {
  return (rules[stage] || []).filter(([f]) => CTX_RULES[f] ? !CTX_RULES[f](ctx || {}) : empty(rec[f])).map(([, label]) => label);
}
export const isUS = t => !!t && t.tag === 'User Story';
/** V5.1 · Danh sách điều kiện còn thiếu để chuyển `kind` (project | epic | us | task) từ `from` sang `to`.
 *  Dự án: điều kiện để RỜI giai đoạn hiện tại (như cũ). Epic / US / Task: mọi bước bị "nhảy qua" trên luồng chính. */
export function transitionMissing(kind, from, to, rec, ctx = {}) {
  if (!to || to === from) return [];
  if (kind === 'project') return to === 'Canceled' ? [] : missingFor(PROJECT_RULES, from || 'Not Started', rec, ctx);
  const rules = kind === 'epic' ? EPIC_RULES : kind === 'us' ? US_RULES : TASK_RULES;
  const order = STAGE_FLOW[kind] || STAGE_FLOW.task;
  const pos = s => order.indexOf(kind === 'epic' && s === 'On Hold' ? 'In Progress' : s);
  const a = pos(from || order[0]), b = order.indexOf(to);
  if (b < 0 || b <= a) return []; // huỷ / tạm hoãn / lùi bước: không cần điều kiện
  const passed = order.slice(Math.max(0, a), b);
  if (kind === 'epic' && from === 'On Hold') passed[0] = 'On Hold';
  return [...new Set(passed.flatMap(st => missingFor(rules, st, rec, ctx)))];
}

export const STAFF_TASK_FIELDS = new Set(['status', 'result', 'resultLink', 'resultImages', 'actualStart', 'actualFinish', 'description', 'comments', 'checklist', 'updatedAt', 'updatedBy', 'statusHistory']);

export function meta() {
  return { PROJECT_STAGES, TASK_STAGES, EPIC_STAGES, EPIC_STATUS, US_RULES, EPIC_RULES, STAGE_FLOW, STAGE_NEXT, BRIEF_HIDDEN_ROLES, BRIEF_FIELDS, SPRINT_STATUS, CATEGORIES, PRIORITIES, TASK_PRIORITIES, TAGS, TEAMS, SERVICES, LEVEL_BASELINE, LEVELS, MIN_CAPABILITY_RATE, PROJECT_RULES, TASK_RULES, STAFF_TASK_FIELDS: [...STAFF_TASK_FIELDS], SPRINT_DEFAULTS, REMINDER_DEFAULTS };
}

// ---------------- Kiểm tra quyền ghi (máy chủ) ----------------
const norm = v => String(v ?? '').trim().toLowerCase();
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // V4.6.2: ngày giờ Việt Nam
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const isMe = (user, v) => !!v && [norm(user.name), norm(user.username), String(user.id)].includes(norm(v));
const inList = (user, l) => Array.isArray(l) && l.some(x => isMe(user, typeof x === 'object' ? x?.name : x));
// Ai được quản lý (sửa đầy đủ) một dự án
// Vai trò quản lý dự án (mọi dự án trong phạm vi xem): BOD/Admin, Sales Director, Trưởng phòng Account, Trưởng phòng Sản xuất, Admin hồ sơ
export const PM_MANAGER_ROLES = ['admin', 'bod', 'sales_director', 'account_lead', 'production_lead', 'project_admin'];
export function canManageProject(user, p, level) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (PM_MANAGER_ROLES.includes(user.role) && level !== 'none' && level !== 'own') return true;
  return !!p && (isMe(user, p.pm) || isMe(user, p.productionLead));
}

/** Kiểm tra & chuẩn hoá thao tác ghi trên projects / pmEpics / pmTasks / pmSprints. Ném lỗi nếu không hợp lệ. */
export function checkPmWrite(key, op, user, scope, getKey) {
  if (!['projects', 'pmEpics', 'pmTasks', 'pmSprints'].includes(key)) return;
  const admin = user?.role === 'admin';
  const level = scope ? scope.level('projects') : 'all';
  const projects = new Map((getKey('projects') || []).map(p => [String(p.id), p]));
  const epics = getKey('pmEpics') || [];
  const current = new Map((getKey(key) || []).map(r => [String(r.id), r]));
  const ups = op.type === 'set' ? (Array.isArray(op.value) ? op.value : []) : (op.upserts || []);
  const dels = op.type === 'set' ? [...current.keys()].filter(id => !ups.some(x => String(x.id) === id)) : (op.deletes || []);
  const projectOf = r => projects.get(String(r.projectId || epics.find(e => String(e.id) === String(r.epicId))?.projectId || ''));
  // V5.1: danh sách task sau thao tác này (để kiểm tra Task con của US / việc trong Epic)
  let _merged = null;
  const mergedTasks = () => {
    if (_merged) return _merged;
    if (key !== 'pmTasks') return (_merged = getKey('pmTasks') || []);
    const m = new Map(current); for (const r of ups) m.set(String(r.id), r); for (const id of dels) m.delete(String(id));
    return (_merged = [...m.values()]);
  };

  if (key === 'pmSprints') {
    if (!admin && !(PM_MANAGER_ROLES.includes(user?.role) && ['all', 'team'].includes(level)) && ![...projects.values()].some(p => isMe(user, p.pm))) {
      const changed = ups.some(s => !same(current.get(String(s.id)), s)) || dels.length;
      if (changed) throw new Error('Chỉ PM, trưởng phòng hoặc Admin được tạo/sửa Sprint.');
    }
    for (const s of ups) if (!String(s.name || '').trim()) throw new Error('Sprint cần có tên.');
    return;
  }
  for (const id of dels) {
    const prev = current.get(String(id)); if (!prev) continue;
    const p = key === 'projects' ? prev : projectOf(prev);
    if (!admin && !canManageProject(user, p, level)) throw new Error('Chỉ PM / Lead sản xuất của dự án hoặc quản lý được xoá.');
  }
  for (const rec of ups) {
    const prev = current.get(String(rec.id));
    if (prev && same(prev, rec)) continue;
    if (key === 'projects') {
      const can = admin || canManageProject(user, prev || rec, level) || (!prev && rec.createdByWorkflow);
      if (!can) throw new Error('Chỉ PM, Lead sản xuất của dự án hoặc quản lý được sửa thông tin dự án.');
      const from = prev?.stage || 'Not Started', to = rec.stage || from;
      if (to !== from && !['Canceled'].includes(to)) {
        if (['In Progress', 'UAT', 'Done'].includes(to) && empty(rec.actualStart)) rec.actualStart = today();
        if (to === 'Done' && empty(rec.actualFinish)) rec.actualFinish = today();
        const miss = missingFor(PROJECT_RULES, from, rec, { epicCount: epics.filter(e => String(e.projectId) === String(rec.id)).length });
        if (miss.length) throw new Error(`Chưa chuyển được dự án sang "${to}": còn thiếu ${miss.join(', ')}.`);
      }
      if (to === 'In Progress' && empty(rec.actualStart)) rec.actualStart = today();
      continue;
    }
    const p = projectOf(rec) || (prev && projectOf(prev));
    const manager = admin || canManageProject(user, p, level);
    if (key === 'pmEpics') {
      if (!manager) throw new Error('Chỉ PM / Lead sản xuất của dự án được tạo hoặc sửa Epic.');
      if (!p) throw new Error('Epic phải thuộc một dự án.');
      // V5.1: điều kiện chuyển trạng thái Epic đã có (Epic tạo mới / nhập từ Lark giữ nguyên trạng thái khai báo)
      const efrom = prev?.status || 'Not Started', eto = rec.status || efrom;
      if (prev && eto !== efrom) {
        if (eto === 'Completed' && empty(rec.actualFinish)) rec.actualFinish = today();
        const all = mergedTasks();
        const items = all.filter(t => String(t.epicId) === String(rec.id) && t.status !== 'Canceled');
        const miss = transitionMissing('epic', efrom, eto, rec, { openItems: items.filter(t => t.status !== 'Done').length });
        if (miss.length) throw new Error(`Chưa chuyển được Epic sang "${eto}": còn thiếu ${miss.join(', ')}.`);
      }
      continue;
    }
    // pmTasks
    if (!p) throw new Error('Task phải thuộc một dự án (chọn Epic hoặc Dự án).');
    if (!manager) {
      const member = isMe(user, p.pm) || isMe(user, p.productionLead) || inList(user, p.members);
      if (!prev) {
        if (!member) throw new Error('Chỉ thành viên dự án được tạo task.');
        if (!isMe(user, rec.assignee)) throw new Error('Nhân viên chỉ tạo task giao cho chính mình. Nhờ PM giao task cho người khác.');
      } else {
        if (!isMe(user, prev.assignee)) throw new Error('Chỉ người được giao hoặc PM được cập nhật task này.');
        const keys = new Set([...Object.keys(prev), ...Object.keys(rec)]);
        for (const k of keys) if (!STAFF_TASK_FIELDS.has(k) && !same(prev[k], rec[k]) && k !== 'createdById') throw new Error(`Nhân viên chỉ cập nhật trạng thái, kết quả, ngày thực tế. Trường "${k}" do PM điều chỉnh.`);
      }
    }
    // V5.1: Task con gắn vào User Story (parentId) – US phải cùng dự án; Task tự nhận Epic của US
    if (rec.parentId && (!prev || String(prev.parentId || '') !== String(rec.parentId))) {
      const par = mergedTasks().find(t => String(t.id) === String(rec.parentId));
      if (!par || !isUS(par) || String(par.id) === String(rec.id)) throw new Error('User Story cha không hợp lệ.');
      if (projectOf(par) !== p) throw new Error('User Story cha phải cùng dự án với task.');
      if (empty(rec.epicId) && par.epicId) rec.epicId = par.epicId;
    }
    const from = prev?.status || 'Backlog', to = rec.status || from;
    if (to !== from && to !== 'Canceled') {
      const order = TASK_STAGES.map(s => s.id);
      if (order.indexOf(to) >= order.indexOf('In Progress') && empty(rec.actualStart)) rec.actualStart = today();
      if (to === 'Done' && empty(rec.actualFinish)) rec.actualFinish = today();
      // kiểm tra mọi giai đoạn bị "nhảy qua" (vd Backlog → Done phải đủ điều kiện của Backlog, Not Started, In Progress)
      const us = isUS(rec);
      const openKids = us ? mergedTasks().filter(t => String(t.parentId) === String(rec.id) && !['Done', 'Canceled'].includes(t.status)).length : 0;
      const miss = transitionMissing(us ? 'us' : 'task', from, to, rec, { openKids });
      if (miss.length) throw new Error(`Chưa chuyển được ${us ? 'User Story' : 'task'} sang "${to}": còn thiếu ${miss.join(', ')}.`);
    }
  }
}

// ================= V4.7 · Sprint tuần, năng lực, nhắc hạn (hàm thuần – dùng chung máy chủ & kiểm thử) =================
export const LEVELS = ['Intern', 'Junior', 'Middle', 'Senior', 'Lead', 'Expert', 'Manager', 'Director'];
export const MIN_CAPABILITY_RATE = 0.7;
// Sprint tuần Thứ 2 → Chủ nhật. Năm 2026 Goku bắt đầu tính Sprint_01 từ 15/06/2026 (theo Lark Base đang dùng); năm khác mặc định từ 01/01.
export const SPRINT_DEFAULTS = { yearStart: { 2026: '2026-06-15' } };
export const REMINDER_DEFAULTS = { enabled: true, time: '08:30', daysBefore: 1, dueToday: true, repeatOverdue: true, overdueEvery: 1, notifyAssignee: true, notifyPM: false, notifyLead: false, tasks: true, projects: true };
const DAY = 864e5;
const ymd = d => new Date(d).toISOString().slice(0, 10);
export const addDays = (day, n) => ymd(Date.parse(String(day).slice(0, 10) + 'T00:00:00Z') + n * DAY);
export const dayDiff = (a, b) => Math.round((Date.parse(String(a).slice(0, 10) + 'T00:00:00Z') - Date.parse(String(b).slice(0, 10) + 'T00:00:00Z')) / DAY);
const dm = d => String(d).slice(8, 10) + '/' + String(d).slice(5, 7);
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

/** Danh sách Sprint tuần của một năm (Sprint_01_2026 (15/06–21/06) …), Sprint cuối dừng ở 31/12. */
export function weeklySprints(year, cfg = {}, today) {
  year = Number(year);
  const ys = { ...SPRINT_DEFAULTS.yearStart, ...(cfg.yearStart || {}) }[year];
  let start = isDay(ys) && ys.slice(0, 4) === String(year) ? ys : `${year}-01-01`;
  const last = `${year}-12-31`, out = [];
  for (let n = 1; start <= last && n <= 60; n++) {
    const dow = new Date(start + 'T00:00:00Z').getUTCDay(); // 0 = CN
    let end = addDays(start, dow === 0 ? 0 : 7 - dow);
    if (end > last) end = last;
    const no = String(n).padStart(2, '0');
    out.push({ id: `W${year}-${no}`, no: n, year, name: `Sprint_${no}_${year} (${dm(start)}–${dm(end)})`, start, end, weekly: true });
    start = addDays(end, 1);
  }
  if (today) withStatus(out, today);
  return out;
}
/** Trạng thái tự tính theo ngày: Closed (đã qua) · Active (đang chạy) · Upcoming (Sprint kế tiếp) · Future */
export function withStatus(list, today) {
  let next = false;
  for (const s of list.slice().sort((a, b) => String(a.start).localeCompare(String(b.start)))) {
    if (s.end < today) s.status = 'Closed';
    else if (s.start <= today) s.status = 'Active';
    else if (!next) { s.status = 'Upcoming'; next = true; }
    else s.status = 'Future';
  }
  return list;
}
/** Sprint của một task: gán trực tiếp, nếu không thì theo ngày hoàn thành / deadline */
export function sprintOfTask(t, sprints) {
  if (t.sprintId) return sprints.find(s => String(s.id) === String(t.sprintId)) || null;
  const d = String(t.actualFinish || t.deadline || '').slice(0, 10);
  return d ? sprints.find(s => s.weekly && s.start <= d && d <= s.end) || null : null;
}
const pt = v => Number(v) || 0;
/** Tổng điểm / Velocity / tiến độ / % US của một Sprint. User Story là thẻ cha – điểm tính trên task con. */
export function sprintStats(sprint, tasks, sprints) {
  const inS = tasks.filter(t => t.status !== 'Canceled' && sprintOfTask(t, sprints)?.id === sprint.id);
  const us = inS.filter(t => t.tag === 'User Story'), work = inS.filter(t => t.tag !== 'User Story');
  const total = work.reduce((n, t) => n + pt(t.point), 0), velocity = work.filter(t => t.status === 'Done').reduce((n, t) => n + pt(t.point), 0);
  return { tasks: work.length, done: work.filter(t => t.status === 'Done').length, us: us.length, usDone: us.filter(t => t.status === 'Done').length,
    total, velocity, progress: total ? velocity / total : 0, usPct: us.length ? us.filter(t => t.status === 'Done').length / us.length : null };
}
export const baselineOf = level => LEVEL_BASELINE[level] || 0;
/** Hiệu suất nhân sự trong một Sprint: Target = điểm được giao, Velocity = điểm task Done,
 *  Commitment Performance = Velocity / Target, Level Performance = Velocity / Level Baseline. */
export function personPerf(person, tasks, sprint, sprints) {
  const same = v => { const x = String(v ?? '').trim().toLowerCase(); return !!x && [String(person.name || '').toLowerCase(), String(person.username || '').toLowerCase(), String(person.id)].includes(x); };
  const mine = tasks.filter(t => t.status !== 'Canceled' && t.tag !== 'User Story' && same(t.assignee) && (!sprint || sprintOfTask(t, sprints)?.id === sprint.id));
  const target = mine.reduce((n, t) => n + pt(t.point), 0), velocity = mine.filter(t => t.status === 'Done').reduce((n, t) => n + pt(t.point), 0);
  const baseline = baselineOf(person.level);
  const min = person.minCapability !== undefined && person.minCapability !== '' && person.minCapability !== null ? pt(person.minCapability) : Math.round(baseline * MIN_CAPABILITY_RATE);
  return { target, velocity, baseline, min, tasks: mine.length, done: mine.filter(t => t.status === 'Done').length,
    commitment: target ? velocity / target : null, levelPerf: baseline ? velocity / baseline : null, belowMin: !!baseline && velocity < min };
}
/** Gộp theo team: cộng Baseline, Min, Target, Velocity của thành viên */
export function teamPerf(members) {
  const s = members.reduce((a, m) => ({ baseline: a.baseline + m.baseline, min: a.min + m.baseline * MIN_CAPABILITY_RATE, target: a.target + m.target, velocity: a.velocity + m.velocity }), { baseline: 0, min: 0, target: 0, velocity: 0 });
  return { ...s, min: Math.round(s.min * 10) / 10, commitment: s.target ? s.velocity / s.target : null, levelPerf: s.baseline ? s.velocity / s.baseline : null };
}

/** Việc dự án cần nhắc hôm nay cho từng người.
 *  cfg = REMINDER_DEFAULTS (Admin chỉnh) · p.reminder = cài đặt riêng của dự án (PM chỉnh).
 *  time = giờ hiện tại 'HH:MM' – chỉ nhắc mục có giờ nhắc ≤ time. */
export function dueReminders({ projects = [], epics = [], tasks = [], users = [], cfg = {}, today, time = '23:59' }) {
  const base = { ...REMINDER_DEFAULTS, ...(cfg || {}) };
  const nn = v => String(v ?? '').trim().toLowerCase();
  const idsOf = v => !v ? [] : users.filter(u => [nn(u.name), nn(u.username), String(u.id)].includes(nn(v))).map(u => u.id);
  const pById = new Map(projects.map(p => [String(p.id), p]));
  const projectOf = t => pById.get(String(t.projectId || epics.find(e => String(e.id) === String(t.epicId))?.projectId || ''));
  const out = new Map();
  const add = (uid, item) => { if (!out.has(uid)) out.set(uid, []); const l = out.get(uid); if (!l.some(x => x.kind === item.kind && x.id === item.id)) l.push(item); };
  const when = (eff, due) => {
    if (!isDay(String(due).slice(0, 10))) return null;
    const diff = dayDiff(String(due).slice(0, 10), today);
    if (diff < 0) {
      if (!eff.repeatOverdue) return diff === -1 ? diff : null;
      const every = Math.max(1, pt(eff.overdueEvery) || 1);
      return (-diff - 1) % every === 0 ? diff : null;
    }
    if (diff === 0) return eff.dueToday ? 0 : null;
    return diff <= Math.max(0, pt(eff.daysBefore)) ? diff : null;
  };
  const effOf = p => ({ ...base, ...(p?.reminder && typeof p.reminder === 'object' ? p.reminder : {}) });
  if (base.projects !== false) for (const p of projects) {
    if (['Done', 'Canceled'].includes(p.stage) || !p.deadline) continue;
    const eff = effOf(p); if (eff.enabled === false || base.enabled === false || String(eff.time || '00:00') > time) continue;
    const diff = when(eff, p.deadline); if (diff === null) continue;
    const item = { kind: 'project', id: String(p.id), title: p.name || p.code || 'Dự án', code: p.code || '', due: String(p.deadline).slice(0, 10), diff, projectId: String(p.id) };
    for (const uid of [...idsOf(p.pm), ...(eff.notifyLead ? idsOf(p.productionLead) : [])]) add(uid, { ...item, role: 'pm' });
  }
  if (base.tasks !== false) for (const t of tasks) {
    if (['Done', 'Canceled'].includes(t.status) || !t.deadline) continue;
    const p = projectOf(t); if (!p || ['Done', 'Canceled'].includes(p.stage)) continue;
    const eff = effOf(p); if (eff.enabled === false || base.enabled === false || String(eff.time || '00:00') > time) continue;
    const diff = when(eff, t.deadline); if (diff === null) continue;
    const item = { kind: isUS(t) ? 'us' : 'task', id: String(t.id), title: t.task || (isUS(t) ? 'User Story' : 'Task'), code: p.code || '', project: p.name || '', due: String(t.deadline).slice(0, 10), diff, projectId: String(p.id) };
    if (eff.notifyAssignee !== false) for (const uid of idsOf(t.assignee)) add(uid, { ...item, role: 'assignee' });
    if (eff.notifyPM === true) for (const uid of idsOf(p.pm)) add(uid, { ...item, role: 'pm' });
    if (eff.notifyLead) for (const uid of idsOf(p.productionLead)) add(uid, { ...item, role: 'lead' });
  }
  for (const l of out.values()) l.sort((a, b) => a.diff - b.diff);
  return out;
}
