// Goku CRM V5.4 · Cơ hội: chống tạo trùng & chặn cơ hội không tên (kiểm tra tại MÁY CHỦ)
// - Trình duyệt (modal "+ Tạo cơ hội") gắn `clientRequestId` cho mỗi lần bấm "Tạo mới". Bản ghi MỚI mang
//   clientRequestId đã có trên máy chủ → bỏ qua (không nhân đôi khi mạng chậm, bấm 2–3 lần, gửi lại).
// - Cùng người + cùng tên + cùng khách hàng tạo lại trong ~1 phút (ở một lần gửi KHÁC) → bỏ qua bản sau.
// - Cơ hội MỚI phải có tên. Dữ liệu cũ (bản ghi đã tồn tại) không bị chặn; Admin ghi đè cả khối (`set` –
//   khôi phục / nhập dữ liệu) không bị chặn tên để không làm hỏng việc khôi phục bản sao lưu cũ.
// Module thuần (không import state.js) – state.js gọi `guardNewDeals` trong applyOps.

export const DEDUPE_MS = 60 * 1000;
const norm = v => String(v ?? '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });

// Dấu vân tay các cơ hội vừa tạo: `${người}|${tên}|${khách hàng}` → { at, id }
const recent = new Map();
function prune(now) {
  if (recent.size < 200) return;
  for (const [k, v] of recent) if (now - v.at > DEDUPE_MS) recent.delete(k);
}
const who = user => String(user?.id ?? user?.username ?? 'system');
const customerKey = d => d.customerId !== undefined && d.customerId !== null && d.customerId !== '' ? 'id:' + String(d.customerId) : 'n:' + norm(d.customer);
const fingerprint = (user, d) => `${who(user)}|${norm(d.name)}|${customerKey(d)}`;

/**
 * Lọc các cơ hội MỚI trong một thao tác ghi khoá `deals`.
 * Trả về op (có thể đã bỏ bớt bản trùng). Ném lỗi 400 nếu cơ hội mới không có tên.
 */
export function guardNewDeals(key, op, user, current, now = Date.now()) {
  if (key !== 'deals' || !op || (op.type !== 'items' && op.type !== 'set')) return op;
  const rows = op.type === 'set' ? op.value : op.upserts;
  if (!Array.isArray(rows) || !rows.length) return op;
  const base = Array.isArray(current) ? current : [];
  const ids = new Set(base.map(x => String(x?.id)));
  const reqIds = new Set(base.map(x => x && x.clientRequestId ? String(x.clientRequestId) : '').filter(Boolean));
  const bulkAdmin = op.type === 'set' && user?.role === 'admin';
  const before = new Map(recent); // chỉ so với những lần gửi TRƯỚC (một lần nhập nhiều cơ hội trùng tên vẫn hợp lệ)
  const fresh = [];
  const out = [];
  let dropped = 0;
  prune(now);
  for (const it of rows) {
    if (!it || typeof it !== 'object' || it.id === undefined || ids.has(String(it.id))) { out.push(it); continue; }
    if (!bulkAdmin && !String(it.name ?? '').trim()) throw err('Cơ hội mới phải có tên. Bấm “+ Tạo cơ hội”, nhập tên cơ hội và chọn khách hàng rồi bấm Tạo mới.');
    const cr = it.clientRequestId ? String(it.clientRequestId).slice(0, 80) : '';
    if (cr && reqIds.has(cr)) { dropped++; continue; }
    if (!bulkAdmin && String(it.name ?? '').trim()) {
      const fp = fingerprint(user, it), hit = before.get(fp);
      if (hit && now - hit.at < DEDUPE_MS && hit.id !== String(it.id)) { dropped++; continue; }
      fresh.push([fp, String(it.id)]);
    }
    if (cr) reqIds.add(cr);
    ids.add(String(it.id));
    out.push(it);
  }
  for (const [fp, id] of fresh) recent.set(fp, { at: now, id });
  if (!dropped) return op;
  // `order` của trình duyệt có thể còn id bản bị bỏ – applyOps chỉ xếp các id thực có nên không cần sửa
  return op.type === 'set' ? { ...op, value: out } : { ...op, upserts: out };
}

/** Dùng trong test: xoá bộ nhớ chống trùng */
export function _resetDealGuard() { recent.clear(); }
