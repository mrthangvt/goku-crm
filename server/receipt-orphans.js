// Goku CRM V5.10.1 · Phiếu thu "mồ côi" – phiếu thu trỏ tới hợp đồng không còn tồn tại (HĐ bị xoá / nhập lại đổi mã…).
// V5.11: lõi chỉ kiểm tra phiếu mới / có thay đổi → phiếu lịch sử mất liên kết KHÔNG chặn phiếu khác. Công cụ này liệt kê để xử lý thủ công:
//   - Phiếu CHỜ XÁC NHẬN: Admin / Admin hồ sơ gắn lại đúng hợp đồng (gợi ý theo mã Lark, mã Quote, khách) hoặc xoá phiếu lập nhầm.
//   - Phiếu ĐÃ XÁC NHẬN / ĐÃ HUỶ: chỉ xem – không sửa trực tiếp (cần chứng từ điều chỉnh).
// Kế toán / BOD xem được danh sách. Mọi thao tác ghi nhật ký. Được gắn vào máy chủ từ server/contracts-v51.js.
import { audit } from './db.js';
import { peek, applyOps, PREPARERS } from './state.js';

const VIEW = ['admin', 'project_admin', 'accountant', 'bod'];
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
const list = v => Array.isArray(v) ? v : [];
const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const quotesIn = s => (String(s ?? '').match(/QUOTE\s*-?\s*\d{3,6}/gi) || []).map(x => x.replace(/[^0-9]/g, ''));

export function orphans() {
  const contracts = list(peek('contracts')), ids = new Set(contracts.map(c => String(c.id)));
  return list(peek('receipts')).filter(r => r && !ids.has(String(r.contractId)));
}
function suggest(r, contracts) {
  const out = [], add = (c, why, score) => { const o = out.find(x => x.c === c); if (o) { o.score += score; o.why.push(why); } else out.push({ c, why: [why], score }); };
  const lk = r.contractLarkId || r.larkContractId;
  const qs = new Set([...quotesIn(r.quote), ...quotesIn(r.note), ...quotesIn(r.code), ...quotesIn(r.contractCode), ...quotesIn(r.description)]);
  const payer = fold(r.payer || r.customer);
  for (const c of contracts) {
    if (c.status === 'Đã huỷ') continue;
    if (lk && c.larkId && String(c.larkId) === String(lk)) add(c, 'cùng mã Lark', 10);
    const cq = new Set([...quotesIn(c.quote), ...quotesIn(c.code)]);
    if ([...qs].some(q => cq.has(q))) add(c, 'cùng mã Quote', 6);
    if (r.contractCode && c.code && fold(r.contractCode) === fold(c.code)) add(c, 'cùng mã HĐ', 6);
    const cu = fold(c.customer);
    if (payer && cu && (payer === cu || (payer.length > 6 && cu.length > 6 && (payer.includes(cu) || cu.includes(payer))))) add(c, 'cùng khách hàng', 2);
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 8).map(x => ({ id: x.c.id, code: x.c.code, quote: x.c.quote || '', customer: x.c.customer || '', name: x.c.name || '', total: Number(x.c.total) || 0, status: x.c.status, why: x.why, score: x.score }));
}
export function listOrphans(user) {
  if (!VIEW.includes(user?.role)) throw fail('Không có quyền xem.', 403);
  const contracts = list(peek('contracts'));
  const rows = orphans().map(r => ({
    id: r.id, code: r.code || '', status: r.status, amount: Number(r.amount) || 0, date: r.receivedDate || r.date || '', payer: r.payer || '', note: String(r.note || '').slice(0, 200),
    contractId: r.contractId ?? '', larkId: r.larkId || '', suggestions: suggest(r, contracts)
  }));
  return { ok: true, count: rows.length, canFix: PREPARERS.includes(user.role), rows };
}
export function fixOrphan(user, b = {}) {
  // V5.11: chỉ thao tác THỦ CÔNG của Admin / Admin hồ sơ, đi qua đúng luồng ghi dữ liệu (applyOps) → giữ mọi kiểm tra của lõi
  // (quyền, trạng thái hợp đồng, số tiền, tổng đã thu). Không bao giờ tự xoá / tự đổi contractId / tạo hợp đồng giả.
  if (!PREPARERS.includes(user?.role)) throw fail('Chỉ Admin / Admin hồ sơ sửa phiếu thu.', 403);
  const id = String(b.id || ''), action = String(b.action || '');
  const r = orphans().find(x => String(x.id) === id);
  if (!r) throw fail('Phiếu thu này không còn lỗi (đã được sửa hoặc không tồn tại).', 404);
  if (r.status !== 'Chờ xác nhận') throw fail(`Phiếu ${r.code || id} đang "${r.status}" – không sửa trực tiếp được; cần chứng từ điều chỉnh. Phiếu này không chặn thao tác của phiếu khác.`);
  let summary = '';
  if (action === 'link') {
    const c = list(peek('contracts')).find(x => String(x.id) === String(b.contractId));
    if (!c) throw fail('Không tìm thấy hợp đồng để gắn.');
    if (c.status === 'Đã huỷ') throw fail('Không gắn phiếu thu vào hợp đồng đã huỷ.');
    applyOps([{ key: 'receipts', type: 'items', upserts: [{ ...r, contractId: c.id, relinkedFrom: String(r.contractId ?? ''), relinkedBy: user.name || user.username, relinkedAt: new Date().toISOString() }] }], user);
    summary = `${r.code || id} → ${c.code}`;
    audit(user.username, 'receipts', 'relink', id, summary);
  } else if (action === 'delete') {
    applyOps([{ key: 'receipts', type: 'items', deletes: [id] }], user);
    summary = `Xoá ${r.code || id} (${r.status}, ${Number(r.amount || 0).toLocaleString('vi-VN')} đ)`;
    audit(user.username, 'receipts', 'delete-orphan', id, summary);
  } else throw fail('Thao tác không hợp lệ.');
  return { ok: true, summary, ...listOrphans(user) };
}
export function mountOrphans(app, { wrap, requireAuth }) {
  app.get('/api/receipts510/orphans', requireAuth, wrap(req => listOrphans(req.user)));
  app.post('/api/receipts510/orphans/fix', requireAuth, wrap(req => fixOrphan(req.user, req.body || {})));
}
