// Goku CRM V3.7 · Phân quyền DỮ LIỆU (không chỉ ẩn menu).
// Mỗi vai trò có phạm vi xem/sửa cho từng phân hệ:
//   none  – không thấy bản ghi nào
//   own   – chỉ bản ghi được giao cho mình / do mình tạo
//   team  – bản ghi của mọi người cùng phòng (và cùng nhóm nếu trưởng phòng được gán nhóm)
//   all   – toàn bộ
// Máy chủ lọc dữ liệu trước khi gửi xuống trình duyệt và từ chối ghi vào bản ghi ngoài phạm vi,
// nên nhân viên không thể xem dữ liệu của người khác kể cả khi mở công cụ lập trình của trình duyệt.
import { db } from './db.js';

// Phân hệ là danh sách bản ghi (lưu theo từng bản ghi)
const BASE_MODULES = ['leads', 'deals', 'customers', 'contacts', 'tasks', 'contracts', 'receipts', 'projects'];
// V3.8: Epic/Milestone và Task của Quản lý dự án – phạm vi theo phân hệ Dự án (trừ khi Admin cấu hình riêng)
export const PM_MODULES = ['pmEpics', 'pmTasks'];
// V4.1: Phòng Marketing – việc, kế hoạch, mục tiêu của từng nhân viên MKT (phạm vi theo cột "Phòng Marketing")
export const MKT_MODULES = ['mktTasks', 'mktPlans', 'mktGoals'];
const GROUP = { pmEpics: 'projects', pmTasks: 'projects', mktTasks: 'marketing', mktPlans: 'marketing', mktGoals: 'marketing' };
export const groupOf = m => GROUP[m] || m;
export const MODULES = [...BASE_MODULES, ...PM_MODULES, ...MKT_MODULES];
// Phân hệ hiển thị trong bảng Phân quyền dữ liệu (thêm hội thoại Zalo OA – lưu chung một khoá v29Zalo)
export const ALL_MODULES = [...BASE_MODULES, 'zalo', 'marketing'];
const LEVEL_MODULES = [...ALL_MODULES, ...PM_MODULES, ...MKT_MODULES];
export const MODULE_LABELS = {
  leads: 'Lead Marketing', deals: 'Cơ hội', customers: 'Khách hàng', contacts: 'Người liên hệ',
  tasks: 'Việc cần làm', contracts: 'Hợp đồng', receipts: 'Phiếu thu', projects: 'Dự án', zalo: 'Hội thoại Zalo OA', marketing: 'Phòng Marketing', mktTasks: 'Việc Marketing', mktPlans: 'Kế hoạch Marketing', mktGoals: 'Mục tiêu Marketing', pmEpics: 'Epic dự án', pmTasks: 'Task dự án'
};
export const LEVELS = ['none', 'own', 'team', 'all'];
export const LEVEL_LABELS = { none: 'Không xem', own: 'Của mình', team: 'Cả phòng', all: 'Toàn bộ' };

const row = (lv, over = {}) => Object.fromEntries(ALL_MODULES.map(m => [m, over[m] || (m === 'marketing' ? 'none' : lv)]));
const N = 'none', O = 'own', T = 'team', A = 'all';
export const DEFAULT_SCOPES = {
  admin: row(A, { marketing: A }),
  bod: row(A, { marketing: A }), // V5.1: Ban giám đốc – mặc định Toàn bộ mọi phân hệ
  sales_director: row(A),
  sales_lead: row(T), // Trưởng phòng Kinh doanh: toàn bộ dữ liệu của nhân sự cùng Phòng/nhóm
  sales: row(O),
  mkt_lead: row(T, { contracts: N, receipts: N, projects: N, marketing: T }),
  mkt_staff: row(O, { contracts: N, receipts: N, projects: N, marketing: O }),
  account_lead: row(T, { leads: N, zalo: N }),
  account_staff: row(O, { leads: N, zalo: N }),
  production_lead: row(N, { tasks: T, projects: T }),
  production: row(N, { tasks: O, projects: O }),
  project_admin: row(A, { leads: N, tasks: O, zalo: N }),
  accountant: row(A, { leads: N, tasks: O, zalo: N }),
  hr: row(N, { tasks: O }) // V5.2: Hành chính nhân sự – chỉ việc của mình; dữ liệu chấm công / đơn từ ở server/workplace.js
};

export const DEPT = {
  admin: 'admin', bod: 'bod', sales_director: 'sales', sales_lead: 'sales', sales: 'sales', mkt_lead: 'marketing', mkt_staff: 'marketing',
  account_lead: 'account', account_staff: 'account', production_lead: 'production', production: 'production',
  project_admin: 'docs', accountant: 'finance', hr: 'hr'
};

const norm = v => String(v ?? '').trim().toLowerCase();

/** Phạm vi thực tế của một tài khoản cho một phân hệ. */
export function levelFor(user, module, matrix, personal) {
  if (!user) return N;
  if (user.role === 'admin') return A;
  // V4.0: phân quyền riêng cho từng nhân viên (Cấu hình → Phân quyền → Theo nhân viên) ưu tiên cao nhất
  const pm = GROUP[module] && !personal?.[module] ? GROUP[module] : module;
  if (personal && LEVELS.includes(personal[pm])) return personal[pm];
  if (GROUP[module] && !matrix?.[user.role]?.[module]) module = GROUP[module];
  const base = matrix?.[user.role]?.[module] || DEFAULT_SCOPES[user.role]?.[module] || N;
  if (!LEVELS.includes(base)) return N;
  // Ghi đè theo từng người (vd: Nhân viên Sales được chỉ định làm Trưởng phòng → "team")
  const over = user.scope || user.scope_override || '';
  if (base !== N && LEVELS.includes(over) && over !== N) return over;
  return base;
}

export function allUsers() {
  return db.prepare('SELECT id, username, name, role, team, scope, active FROM users').all();
}

function identity(u) {
  return new Set([String(u.id), norm(u.username), norm(u.name)].filter(Boolean));
}

/** Danh tính (id, tên đăng nhập, họ tên) của những người mà `user` được xem ở mức `level`. */
function viewerTokens(user, level, users) {
  if (level === O) return identity(user);
  if (level === T) {
    const dept = DEPT[user.role];
    const team = norm(user.team);
    const out = new Set();
    for (const u of users) {
      if (u.id === user.id || (DEPT[u.role] === dept && (!team || norm(u.team) === team))) identity(u).forEach(x => out.add(x));
    }
    return out;
  }
  return null;
}

const arr = v => Array.isArray(v) ? v : [];
const list = v => arr(v).map(x => (x && typeof x === 'object') ? (x.name || x.id) : x);

// Những trường cho biết "ai phụ trách" từng loại bản ghi
const OWNER_FIELDS = {
  leads: r => [r.sales, r.mktOwner, r.owner, r.createdBy, r.createdById, r.assignedBy],
  deals: r => [r.sales, r.mktOwner, r.account, r.owner, r.createdBy, r.createdById],
  customers: r => [r.owner, r.sales, r.createdBy, r.createdById],
  contacts: r => [r.owner, r.createdBy, r.createdById],
  tasks: r => [...list(r.owners), r.sales, r.assignee, r.owner, r.createdBy, r.createdById],
  contracts: r => [r.sales, r.mktOwner, r.account, r.owner, r.createdById],
  receipts: r => [r.createdById, r.owner],
  projects: r => [r.sales, r.account, r.production, r.pm, r.productionLead, r.owner, ...list(r.owners), ...list(r.members), r.createdBy, r.createdById],
  pmEpics: r => [r.owner, r.createdBy, r.createdById],
  pmTasks: r => [r.assignee, ...list(r.notify), r.createdBy, r.createdById],
  mktTasks: r => [r.owner, r.ownerId, ...list(r.watchers)],
  mktPlans: r => [r.owner, r.ownerId],
  mktGoals: r => [r.owner, r.ownerId]
};
const SYSTEM_OWNERS = new Set(['', 'marketing', 'chưa giao', 'luồng tự động crm', 'luồng tự động goku crm', 'luồng crm', 'hệ thống', 'luồng tự động', 'workflow']);
function owners(module, r) {
  return OWNER_FIELDS[module](r || {}).map(norm).filter(x => x && !SYSTEM_OWNERS.has(x));
}

/**
 * Tạo bộ lọc cho một người dùng trên toàn bộ dữ liệu hiện có.
 * get(key) đọc dữ liệu đầy đủ (dùng để suy ra quan hệ: Khách hàng → Cơ hội, Phiếu thu → Hợp đồng…).
 */
/** Cấu hình riêng của một nhân viên trong dataScopes.users[id] */
export function personalScope(user, ds) { return (user && ds?.users?.[String(user.id)]) || null; }
/** V4.0: phân hệ "Chỉ xem" (không thêm / sửa / xoá) theo vai trò hoặc theo từng nhân viên */
export function readOnlyFor(user, module, ds) {
  if (!user || user.role === 'admin') return false;
  const mod = groupOf(module);
  const p = personalScope(user, ds);
  if (p?.readonly && typeof p.readonly[mod] === 'boolean') return p.readonly[mod];
  return !!ds?.readonly?.[user.role]?.[mod];
}
export function makeScope(user, get) {
  const ds = get('dataScopes') || {};
  const matrix = ds.matrix || null, personal = personalScope(user, ds);
  const users = allUsers();
  const levels = Object.fromEntries(LEVEL_MODULES.map(m => [m, levelFor(user, m, matrix, personal)]));
  const readonly = Object.fromEntries(ALL_MODULES.map(m => [m, levels[m] !== N && readOnlyFor(user, m, ds)]));
  const tokens = {};
  for (const m of LEVEL_MODULES) tokens[m] = viewerTokens(user, levels[m], users);
  const cache = new Map();
  const ownedBy = (m, ids) => ids.some(x => tokens[m].has(x));

  function visibleIds(m) {
    if (cache.has(m)) return cache.get(m);
    const lv = levels[m];
    const rows = arr(get(m));
    let out;
    if (lv === A) out = new Set(rows.map(r => String(r.id)));
    else if (lv === N) out = new Set();
    else {
      out = new Set();
      const extra = derived(m), linked = derived(m, true);
      for (const r of rows) {
        const o = owners(m, r);
        let ok = ownedBy(m, o) || extra(r);
        // Bản ghi chưa giao cho ai (Lead chờ Sales nhận, khách chưa có Sales…) chỉ trưởng phòng thấy
        if (!ok && !o.length && lv === T && !linked(r)) ok = true;
        if (!ok && m === 'tasks' && r.ownerRole && !arr(r.owners).length) ok = r.ownerRole === user.role || (lv === T && DEPT[r.ownerRole] === DEPT[user.role]);
        // Hồ sơ đang chờ phòng mình nhận (dự án chưa có Account / Sản xuất phụ trách): trưởng phòng thấy để phân công
        if (!ok && lv === T) ok = waitingFor(m, r);
        if (ok) out.add(String(r.id));
      }
    }
    cache.set(m, out);
    return out;
  }
  // Quan hệ giữa các phân hệ: bản ghi liên kết với bản ghi do mình phụ trách cũng thấy được
  const byId = new Map();
  const find = (mod, id) => {
    if (id === undefined || id === null || id === '') return null;
    if (!byId.has(mod)) byId.set(mod, new Map(arr(get(mod)).map(r => [String(r.id), r])));
    return byId.get(mod).get(String(id)) || null;
  };
  // m === ANY: chỉ hỏi bản ghi liên kết có người phụ trách hay không
  const ANY = '*';
  const mine = (mod, rec, m) => !!rec && (m === ANY ? owners(mod, rec).length > 0 : owners(mod, rec).some(x => tokens[m].has(x)));
  // Dự án gắn với cơ hội / hợp đồng (Account, Sản xuất được giao dự án thì thấy hồ sơ liên quan)
  let projIdx = null;
  const projectsOf = (dealId, contractId) => {
    if (!projIdx) { projIdx = { d: new Map(), c: new Map() }; for (const p of arr(get('projects'))) { if (p.dealId !== undefined && p.dealId !== '') (projIdx.d.get(String(p.dealId)) || projIdx.d.set(String(p.dealId), []).get(String(p.dealId))).push(p); if (p.contractId) (projIdx.c.get(String(p.contractId)) || projIdx.c.set(String(p.contractId), []).get(String(p.contractId))).push(p); } }
    return [...(dealId !== undefined && dealId !== null ? projIdx.d.get(String(dealId)) || [] : []), ...(contractId ? projIdx.c.get(String(contractId)) || [] : [])];
  };
  const projMine = (dealId, contractId, m) => projectsOf(dealId, contractId).some(p => mine('projects', p, m));
  // Cơ hội "của mình": mình phụ trách, chuyển từ Lead mình phụ trách (Marketing), hoặc dự án của cơ hội giao cho mình
  const dealMine = (d, m) => !!d && (mine('deals', d, m) || mine('leads', find('leads', d.leadId), m) || (m !== ANY && projMine(d.id, null, m)));
  const projectOk = (p, m) => !!p && (mine('projects', p, m) || (m !== ANY && (dealMine(find('deals', p.dealId), m) || mine('contracts', find('contracts', p.contractId), m))));
  function derived(m0, any) {
    const m = any ? ANY : m0;
    if (m0 === 'deals') return d => mine('leads', find('leads', d.leadId), m) || (m !== ANY && projMine(d.id, null, m));
    if (m0 === 'customers') {
      const deals = arr(get('deals')).filter(d => dealMine(d, m));
      const names = new Set(deals.map(d => norm(d.customer)).filter(Boolean));
      const ids = new Set(deals.map(d => String(d.customerId || '')).filter(Boolean));
      return c => names.has(norm(c.name)) || ids.has(String(c.id));
    }
    if (m0 === 'contacts') {
      const custOk = derivedFor(m);
      const cs = arr(get('customers')).filter(c => mine('customers', c, m) || custOk(c));
      const ids = new Set(cs.map(c => String(c.id)));
      const names = new Set(cs.map(c => norm(c.name)).filter(Boolean));
      return c => (c.customerId ? ids.has(String(c.customerId)) : names.has(norm(c.company)));
    }
    if (m0 === 'contracts') return c => dealMine(find('deals', c.dealId), m) || (m !== ANY && projMine(c.dealId, c.id, m));
    if (m0 === 'receipts') return r => { const c = find('contracts', r.contractId); return mine('contracts', c, m) || dealMine(find('deals', c?.dealId), m) || (m !== ANY && !!c && projMine(c.dealId, c.id, m)); };
    if (m0 === 'projects') return p => dealMine(find('deals', p.dealId), m) || mine('contracts', find('contracts', p.contractId), m);
    // Epic / Task dự án: thấy khi được giao, hoặc dự án đó trong phạm vi của mình (PM, Lead sản xuất, thành viên, Sales của cơ hội…)
    if (m0 === 'pmEpics') return e => projectOk(find('projects', e.projectId), m);
    if (m0 === 'pmTasks') return t => projectOk(find('projects', t.projectId || find('pmEpics', t.epicId)?.projectId), m);
    if (m0 === 'tasks') {
      const ref = { lead: 'leads', deal: 'deals', contract: 'contracts', project: 'projects', receipt: 'receipts' };
      return t => !!ref[t.refType] && mine(ref[t.refType], find(ref[t.refType], t.refId), m);
    }
    return () => false;
  }
  // "Khách hàng có cơ hội do mình phụ trách" tính theo danh tính của phân hệ m (dùng cho Người liên hệ)
  function derivedFor(m) {
    const deals = arr(get('deals')).filter(d => dealMine(d, m));
    const names = new Set(deals.map(d => norm(d.customer)).filter(Boolean));
    const ids = new Set(deals.map(d => String(d.customerId || '')).filter(Boolean));
    return c => names.has(norm(c.name)) || ids.has(String(c.id));
  }
  function waitingFor(m, r) {
    const dept = DEPT[user.role];
    const field = dept === 'account' ? 'account' : dept === 'production' ? 'production' : null;
    if (!field) return false;
    if (m === 'projects') return !String(r[field] || '').trim() && (field === 'account' || ['Đang triển khai', 'Chờ triển khai'].includes(r.status));
    if (m === 'contracts' && field === 'account') return r.status !== 'Nháp' && r.status !== 'Đã huỷ' && projectsOf(r.dealId, r.id).some(p => !String(p.account || '').trim());
    return false;
  }
  function visibleRows(m) { const ids = visibleIds(m); return arr(get(m)).filter(r => ids.has(String(r.id))); }

  // Hội thoại Zalo OA: theo người được phân công; hội thoại chưa phân công chỉ trưởng nhóm/toàn bộ thấy
  function zaloVisible(conv) {
    const lv = levels.zalo;
    if (lv === A) return true;
    if (lv === N) return false;
    const a = norm(conv?.assigned);
    if (!a || a === 'chưa phân công') return lv === T;
    return tokens.zalo.has(a);
  }
  return {
    user, levels, readonly, zaloVisible,
    level: m => levels[m],
    isReadOnly: m => !!readonly[groupOf(m)],
    isScoped: m => MODULES.includes(m),
    visibleIds, visibleRows,
    canSee: (m, r) => levels[m] === A || visibleIds(m).has(String(r?.id))
  };
}

/** Lọc các khoá dữ liệu cho một người dùng. `data` có thể chỉ gồm một vài khoá (đồng bộ thay đổi). */
export function filterForUser(data, user, get) {
  if (!user || user.role === 'admin') return data;
  const s = makeScope(user, get);
  // cấu hình phân quyền riêng của người khác không gửi xuống trình duyệt
  if (data.dataScopes && typeof data.dataScopes === 'object' && data.dataScopes.users) {
    const mine = data.dataScopes.users[String(user.id)];
    data.dataScopes = { ...data.dataScopes, users: mine ? { [String(user.id)]: mine } : {} };
  }
  for (const m of MODULES) {
    if (data[m] === undefined) continue;
    if (s.level(m) === A) continue;
    data[m] = Array.isArray(data[m]) ? s.visibleRows(m) : data[m];
  }
  if (data.v29Zalo && typeof data.v29Zalo === 'object' && s.level('zalo') !== A) {
    const z = { ...data.v29Zalo };
    z.conversations = (z.conversations || []).filter(c => s.zaloVisible(c));
    const keep = new Set(z.conversations.map(c => String(c.contactId)));
    z.contacts = (z.contacts || []).filter(c => keep.has(String(c.id)));
    data.v29Zalo = z;
  }
  // Chỉ tiêu doanh số: chỉ thấy của những người trong phạm vi Cơ hội
  if (data.target && typeof data.target === 'object' && s.level('deals') !== A) {
    const users = allUsers();
    const lv = s.level('deals');
    const allowed = new Set(users.filter(u => u.id === user.id || (lv === T && DEPT[u.role] === DEPT[user.role] && (!norm(user.team) || norm(u.team) === norm(user.team)))).map(u => norm(u.name)));
    data.target = Object.fromEntries(Object.entries(data.target).filter(([k]) => allowed.has(norm(k))));
  }
  return data;
}

export function scopeSummary(user, get) {
  const s = makeScope(user, get);
  return { levels: s.levels, readonly: s.readonly, team: user.team || '', override: user.scope || '', personal: !!personalScope(user, get('dataScopes')) };
}
