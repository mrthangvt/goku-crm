// Goku CRM V4.7 · Bỏ tên nhân sự DEMO, chỉ giữ tài khoản thật.
// - Chỉ đụng tới các tên nằm trong danh sách demo có sẵn của bản mẫu VÀ không trùng tên một tài khoản thật đang có.
// - Danh sách Sales / mục tiêu / hồ sơ xưng hô / nhân sự mẫu trong Trung tâm quản trị: bỏ tên demo (tự động).
// - Bản ghi (Lead, Cơ hội, Việc…) đang giao cho tên demo → "chưa giao": chỉ khi Admin bấm chạy (records: true).
// - Tự chạy 1 lần khi khởi động V4.7 (có sao lưu CSDL trước), Admin có thể chạy lại.
import fs from 'node:fs';
import path from 'node:path';
import { db, audit } from './db.js';
import { config } from './config.js';
import { getKey, serverUpdate } from './state.js';
import { MODULES } from './scope.js';

export const DEMO_NAMES = ['Phạm Tiến Sỹ', 'Vũ Trường', 'Hoàng Anh', 'Lương Minh', 'Nguyễn Mai', 'Lê Hà', 'Nguyễn Linh', 'Lê Phương', 'Trần Dũng', 'Lê Minh', 'Kế toán Goku'];
const OWNER_FIELDS = ['sales', 'account', 'owner', 'pm', 'assignee', 'manager', 'by'];
const realNames = () => new Set(db.prepare('SELECT name FROM users').all().map(r => String(r.name || '').trim()));

export function cleanDemoNames(by = 'system', { backup = true, records = false } = {}) {
  const real = realNames();
  const demo = new Set(DEMO_NAMES.filter(n => !real.has(n)));
  const out = { names: [...demo], changed: {} };
  if (!demo.size) return out;
  if (backup) {
    const dir = path.join(config.dataDir, 'backups'); fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `truoc-bo-ten-demo-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
    try { db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`); out.backup = path.basename(file); } catch (e) { out.backupError = e.message; }
  }
  const count = (k, n) => { if (n) out.changed[k] = (out.changed[k] || 0) + n; };
  // danh sách Sales cũ: chỉ còn tài khoản Sales thật
  const salesReal = db.prepare("SELECT name FROM users WHERE active=1 AND role IN ('sales','sales_lead','sales_director','bod') ORDER BY name").all().map(r => r.name); // V5.4: BOD bán hàng
  const sl = getKey('sales');
  if (Array.isArray(sl) && sl.some(n => demo.has(n))) serverUpdate('sales', cur => { const keep = (cur || []).filter(n => !demo.has(n) && n !== 'Tất cả Sales'); count('sales', (cur || []).filter(n => demo.has(n)).length); return ['Tất cả Sales', ...new Set([...keep, ...salesReal])]; }, by);
  for (const k of ['target', 'userProfiles']) {
    const v = getKey(k);
    if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).some(n => demo.has(n))) serverUpdate(k, cur => { const o = { ...cur }; for (const n of Object.keys(o)) if (demo.has(n)) { delete o[n]; count(k, 1); } return o; }, by);
  }
  if (demo.has(getKey('demoUser'))) serverUpdate('demoUser', () => '', by);
  // Trung tâm quản trị (bản V2.4): nhân sự mẫu @goku.demo, trưởng phòng mẫu
  const v24 = getKey('v24');
  if (v24 && typeof v24 === 'object') serverUpdate('v24', cur => {
    const o = { ...cur };
    if (Array.isArray(o.users)) { const before = o.users.length; o.users = o.users.filter(u => !/@goku\.demo$/i.test(String(u?.email || '')) && !demo.has(u?.name)); count('v24.users', before - o.users.length); }
    if (Array.isArray(o.departments)) o.departments = o.departments.map(d => demo.has(d?.manager) ? (count('v24.departments', 1), { ...d, manager: '' }) : d);
    return o;
  }, by);
  // hội thoại Zalo mẫu: người phụ trách là tên demo → chưa phân công
  const z = getKey('v29Zalo');
  if (z && typeof z === 'object' && ((z.conversations || []).some(c => demo.has(c?.assigned)) || (z.contacts || []).some(c => demo.has(c?.manager)))) serverUpdate('v29Zalo', cur => {
    const o = { ...cur };
    o.conversations = (o.conversations || []).map(c => demo.has(c?.assigned) ? (count('v29Zalo', 1), { ...c, assigned: 'Chưa phân công' }) : c);
    o.contacts = (o.contacts || []).map(c => demo.has(c?.manager) ? { ...c, manager: 'Chưa phân công' } : c);
    return o;
  }, by);
  // bản ghi đang giao cho tên demo → chưa giao (giữ nguyên bản ghi). CHỈ khi Admin chủ động chọn (tên demo có thể trùng nhân sự thật chưa có tài khoản)
  if (records) for (const key of [...MODULES, 'commissionPayouts']) {
    const rows = getKey(key);
    if (!Array.isArray(rows) || !rows.some(r => r && (OWNER_FIELDS.some(f => demo.has(r[f])) || (Array.isArray(r.owners) && r.owners.some(n => demo.has(n))) || (Array.isArray(r.members) && r.members.some(n => demo.has(n)))))) continue;
    serverUpdate(key, cur => (cur || []).map(r => {
      if (!r || typeof r !== 'object') return r;
      let hit = false; const o = { ...r };
      for (const f of OWNER_FIELDS) if (demo.has(o[f])) { o[f] = ''; hit = true; }
      for (const f of ['owners', 'members']) if (Array.isArray(o[f]) && o[f].some(n => demo.has(n))) { o[f] = o[f].filter(n => !demo.has(n)); hit = true; }
      if (hit) count(key, 1);
      return hit ? o : r;
    }), by);
  }
  audit(by, 'system', 'clean-demo-names', '', JSON.stringify(out.changed));
  return out;
}

/** Chạy 1 lần khi khởi động V4.7 (đánh dấu trong bảng meta). Bỏ qua khi CSDL chưa có tài khoản nào ngoài Admin mới. */
export function cleanDemoNamesOnce() {
  try {
    const done = db.prepare("SELECT v FROM meta WHERE k='v47_demo_names'").get();
    if (done) return null;
    const users = db.prepare('SELECT COUNT(*) n FROM users').get().n;
    if (users < 2) return null; // chưa tạo tài khoản thật → chờ lần khởi động sau
    // CSDL vẫn là dữ liệu MẪU (chưa từng bấm 'Xoá dữ liệu mẫu') → dọn luôn tên demo trong bản ghi mẫu
    const r = cleanDemoNames('system', { records: !getKey('g32RealData') });
    db.prepare("INSERT INTO meta(k,v) VALUES('v47_demo_names',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify({ at: new Date().toISOString(), ...r }));
    if (Object.keys(r.changed).length) console.log('[v4.7] Đã bỏ tên nhân sự demo:', JSON.stringify(r.changed));
    return r;
  } catch (e) { console.error('[v4.7] bỏ tên demo lỗi:', e.message); return null; }
}
