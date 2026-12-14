// Goku CRM V5.1 · Ẩn TRƯỜNG dữ liệu theo người xem (không chỉ ẩn cả bản ghi như phạm vi dữ liệu)
// Ví dụ: nhân sự sản xuất không thấy link Brief của dự án; Admin không thấy % hoa hồng trong hợp đồng.
//  - Khi đọc (/api/state, /api/state/changes): bỏ các trường bị ẩn khỏi bản ghi gửi xuống trình duyệt.
//  - Khi ghi (/api/state/ops): trình duyệt của người bị ẩn không có các trường đó → máy chủ giữ nguyên giá trị cũ,
//    không để việc lưu bản ghi vô tình xoá mất dữ liệu người khác đã nhập (và cũng không cho người bị ẩn tự sửa).
// Đăng ký: registerFieldGuard('projects', ['brief', 'briefLink'], (user, rec) => user.role === 'production')
const guards = new Map(); // key -> [{ fields, hidden(user, rec) }]

export function registerFieldGuard(key, fields, hidden) {
  if (!guards.has(key)) guards.set(key, []);
  guards.get(key).push({ fields: [...fields], hidden });
}
export const guardedKeys = () => [...guards.keys()];
export const hasGuards = key => guards.has(key);

function hiddenFields(key, user, rec) {
  const out = [];
  for (const g of guards.get(key) || []) { try { if (user && g.hidden(user, rec)) out.push(...g.fields); } catch {} }
  return out;
}
export function stripRecord(key, rec, user) {
  if (!rec || typeof rec !== 'object' || !guards.has(key)) return rec;
  const hide = hiddenFields(key, user, rec).filter(f => f in rec);
  if (!hide.length) return rec;
  const copy = { ...rec };
  for (const f of hide) delete copy[f];
  return copy;
}
export function stripValue(key, value, user) {
  if (!guards.has(key) || !Array.isArray(value)) return value;
  let changed = false;
  const out = value.map(r => { const s = stripRecord(key, r, user); if (s !== r) changed = true; return s; });
  return changed ? out : value;
}
/** Áp lên toàn bộ dữ liệu gửi cho 1 người (bản sao nông – không sửa dữ liệu dùng chung) */
export function stripData(data, user) {
  let d = data;
  for (const key of guards.keys()) {
    if (!d || !Array.isArray(d[key])) continue;
    const v = stripValue(key, d[key], user);
    if (v !== d[key]) { if (d === data) d = { ...data }; d[key] = v; }
  }
  return d;
}
/** Thao tác ghi của người bị ẩn trường: giữ nguyên giá trị đang lưu của các trường đó */
export function preserveHidden(key, op, user, current) {
  if (!guards.has(key) || !user) return op;
  const byId = new Map((Array.isArray(current) ? current : []).map(r => [String(r?.id), r]));
  const fix = rec => {
    if (!rec || typeof rec !== 'object' || rec.id === undefined) return rec;
    const prev = byId.get(String(rec.id));
    const hide = hiddenFields(key, user, prev || rec);
    if (!hide.length) return rec;
    const out = { ...rec };
    for (const f of hide) { if (prev && f in prev) out[f] = prev[f]; else delete out[f]; }
    return out;
  };
  if (op.type === 'set' && Array.isArray(op.value)) return { ...op, value: op.value.map(fix) };
  if (op.type === 'items' && Array.isArray(op.upserts)) return { ...op, upserts: op.upserts.map(fix) };
  return op;
}
