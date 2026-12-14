// Kho dữ liệu dùng chung: mỗi khoá cấp 1 của `state` phía trình duyệt được lưu thành một dòng.
// Mảng bản ghi có `id` (leads, deals, contracts, receipts…) được gộp theo từng bản ghi
// để hai người sửa hai bản ghi khác nhau cùng lúc không ghi đè lên nhau.
import fs from 'node:fs';
import path from 'node:path';
import { db, meta, tx, audit, onRollback } from './db.js';
import { config } from './config.js';
import { reconcileServerWorkflow, protectServerFields } from './workflow.js';
import { preserveHidden } from './field-guard.js';
import { makeScope, MODULES, MODULE_LABELS } from './scope.js';
import { checkPmWrite } from './pm.js';
import { checkMktWrite } from './mkt.js';
import { checkLeadEdit } from './requests.js';
import { guardNewDeals } from './deals-v54.js'; // V5.4: chống tạo trùng / cơ hội không tên
import { eventsFromChanges, dispatch } from './push.js';
const FINANCE = ['admin', 'accountant'];
const FINANCIAL_KEYS = new Set(['receipts', 'commissionPayouts']);
const RATECARD_KEYS = new Set(['v31']);

// Các khoá chỉ Admin được ghi (cấu hình hệ thống)
// V3.7: thêm phạm vi dữ liệu, trường thông tin động, kho huấn luyện AI (chỉ Quản trị hệ thống)
export const ADMIN_KEYS = new Set(['v24', 'menuVisibility', 'v23Menu', 'userProfiles', 'target', 'v2Positions_global', 'dataScopes', 'customFields', 'v34QuoteKnowledge', 'v25AI', 'assistantConfig', 'assistantName', 'mktCommission', 'commissionPolicy']);
// Giới hạn cho khoá lưu dạng khối (cấu hình, đối tượng…). Từ V4.7 danh sách có id không còn bị giới hạn này.
export const MAX_VALUE_BYTES = 8 * 1024 * 1024;
// V4.7: danh sách có id lưu từng bản ghi → giới hạn mỗi bản ghi và số bản ghi mỗi khoá
export const MAX_ITEM_BYTES = Number(process.env.MAX_ITEM_BYTES) || 1024 * 1024;
export const MAX_ITEMS = Number(process.env.MAX_ITEMS_PER_KEY) || 200000;
const ITEMS_MARKER = JSON.stringify({ __storage: 'kv_items', note: 'V4.7: dữ liệu khoá này lưu theo từng bản ghi trong bảng kv_items' });

export function currentRev() { return Number(meta('rev') || 0); }
function nextRev() { const r = currentRev() + 1; meta('rev', r); return r; }

// ---------- V4.7 · Lưu trữ theo bản ghi ----------
const ST = {};
const st = (name, sql) => ST[name] || (ST[name] = db.prepare(sql));
const keyRow = key => st('keyRow', 'SELECT rev, items FROM kv WHERE key=?').get(key);
const itemsJson = key => '[' + st('itemVals', 'SELECT value FROM kv_items WHERE key=? AND deleted=0 ORDER BY ord').all(key).map(r => r.value).join(',') + ']';
/** Danh sách lưu được theo bản ghi: mọi phần tử là đối tượng có id (khác null) và id không trùng. */
export function isItemArray(v) {
  if (!Array.isArray(v)) return false;
  const seen = new Set();
  for (const x of v) {
    if (!x || typeof x !== 'object' || Array.isArray(x) || x.id === undefined || x.id === null) return false;
    const id = String(x.id); if (seen.has(id)) return false; seen.add(id);
  }
  return true;
}
// Chỉ ghi theo bản ghi sau khi đã chuyển đổi dữ liệu cũ (có bản sao lưu). STORAGE_V47=0 → giữ cách lưu khối như V4.6.
const itemsOn = () => process.env.STORAGE_V47 !== '0' && !!meta('storage_v47');

// Bộ nhớ đệm ĐỌC: giá trị đã parse, kiểm tra theo rev của từng khoá (an toàn cả khi tiến trình khác ghi).
// Giá trị trong bộ đệm KHÔNG được sửa trực tiếp (dùng chung) – nơi cần sửa phải dùng getKey() (bản sao mới).
const CACHE_LIMIT = (Number(process.env.STATE_CACHE_MB) || 160) * 1048576;
const FREEZE = process.env.GOKU_FREEZE_CACHE === '1'; // kiểm thử: phát hiện chỗ lỡ sửa vào bộ đệm
const cache = new Map(); // key -> { rev, value, chars, byId? }
let cacheChars = 0;
onRollback(() => { cache.clear(); cacheChars = 0; });
function deepFreeze(o) { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const k of Object.keys(o)) deepFreeze(o[k]); } return o; }
function cachePut(key, rev, value, chars, ords) {
  const old = cache.get(key); if (old) { cacheChars -= old.chars; cache.delete(key); }
  if (chars > CACHE_LIMIT / 2) return;
  if (FREEZE) deepFreeze(value);
  cache.set(key, { rev, value, chars, ords }); cacheChars += chars;
  for (const [k, e] of cache) { if (cacheChars <= CACHE_LIMIT) break; cache.delete(k); cacheChars -= e.chars; }
}
function cacheDrop(key) { const e = cache.get(key); if (e) { cacheChars -= e.chars; cache.delete(key); } }
function cacheEntry(key, row = keyRow(key)) {
  if (!row) { cacheDrop(key); return null; }
  const e = cache.get(key);
  if (e && e.rev === row.rev) { cache.delete(key); cache.set(key, e); return e; } // LRU
  let json, ords;
  if (row.items) {
    const rows = st('itemValOrd', 'SELECT value, ord FROM kv_items WHERE key=? AND deleted=0 ORDER BY ord').all(key);
    json = '[' + rows.map(r => r.value).join(',') + ']'; ords = rows.map(r => r.ord);
  } else json = st('kvVal', 'SELECT value FROM kv WHERE key=?').get(key).value;
  const value = JSON.parse(json);
  cachePut(key, row.rev, value, json.length, ords);
  return cache.get(key) || { rev: row.rev, value, chars: json.length, ords };
}
/** Đọc CHỈ ĐỌC (dùng chung, không sao chép) – cho lọc phân quyền, thông báo, tải state. Không được sửa kết quả. */
export function peek(key) { const e = cacheEntry(key); return e ? e.value : undefined; }
const byIdOf = e => e.byId || (e.byId = new Map(Array.isArray(e.value) ? e.value.map(x => [String(x?.id), x]) : []));

export function getAll() {
  const data = {};
  for (const r of st('kvAll', 'SELECT key, value, items FROM kv').all()) data[r.key] = JSON.parse(r.items ? itemsJson(r.key) : r.value);
  return { rev: currentRev(), data };
}
/** Như getAll nhưng trả giá trị dùng chung từ bộ đệm (CHỈ ĐỌC) – nhanh cho GET /api/state. */
export function readAll() {
  const data = {};
  for (const r of st('kvKeys', 'SELECT key, rev, items FROM kv').all()) { const e = cacheEntry(r.key, r); if (e) data[r.key] = e.value; }
  return { rev: currentRev(), data };
}
/** Bản sao MỚI (được phép sửa) của một khoá. */
export function getKey(key) {
  const row = keyRow(key);
  if (!row) return undefined;
  return JSON.parse(row.items ? itemsJson(key) : st('kvVal', 'SELECT value FROM kv WHERE key=?').get(key).value);
}
export function changesSince(rev) {
  const keys = {};
  for (const r of st('kvSince', 'SELECT key, value, items FROM kv WHERE rev>?').all(Number(rev) || 0)) keys[r.key] = JSON.parse(r.items ? itemsJson(r.key) : r.value);
  return { rev: currentRev(), keys };
}
// Khoá có lọc / biến đổi riêng khi gửi xuống trình duyệt → luôn gửi nguyên giá trị, không gửi chênh lệch
const NO_DELTA = new Set(['salesPlan', 'dataScopes', 'v25AI', 'target', 'v29Zalo', 'v34QuoteKnowledge']);
/**
 * V4.7 · Thay đổi kể từ `since` cho GET /api/state/changes (giá trị dùng chung – CHỈ ĐỌC).
 * delta=true: khoá lưu theo bản ghi chỉ trả các bản ghi đổi (upserts, theo thứ tự trong danh sách) và id đã xoá.
 * full: tập khoá trình duyệt xin gửi lại đầy đủ (phát hiện lệch).
 */
export function changesFor(since, { delta = false, full = new Set() } = {}) {
  since = Number(since) || 0;
  const keys = {}, deltas = {};
  for (const r of st('kvSinceMeta', 'SELECT key, rev, items FROM kv WHERE rev>?').all(since)) {
    if (delta && r.items && !full.has(r.key) && !NO_DELTA.has(r.key)) {
      const e = cacheEntry(r.key, r); const by = e ? byIdOf(e) : new Map();
      const upserts = [], deletes = [];
      for (const x of st('itemsSince', 'SELECT id, value, deleted FROM kv_items WHERE key=? AND rev>? ORDER BY deleted, ord').all(r.key, since)) {
        if (x.deleted) { deletes.push(x.id); continue; }
        upserts.push(by.get(x.id) || JSON.parse(x.value));
      }
      deltas[r.key] = { upserts, deletes, all: e ? e.value : [] };
    } else { const e = cacheEntry(r.key, r); if (e) keys[r.key] = e.value; }
  }
  for (const k of full) if (keys[k] === undefined && /^[A-Za-z0-9_]{1,64}$/.test(k)) { const v = peek(k); if (v !== undefined) keys[k] = v; delete deltas[k]; }
  return { rev: currentRev(), keys, deltas };
}
/** Mã kiểm tra thứ tự id (FNV-1a 32 bit) – trình duyệt so với bản của mình để phát hiện lệch (sync.js dùng cùng công thức). */
export function idsHash(ids) {
  let h = 0x811c9dc5;
  for (const id of ids) { const s = String(id); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= 31; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + '.' + ids.length;
}

function shallowSame(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i] || a[ka[i]] !== b[ka[i]]) return false;
  return true;
}

function writeKey(key, value, user) {
  const row = keyRow(key);
  if (isItemArray(value) && (row?.items || (itemsOn() && (value.length || MODULES.includes(key))))) return writeItems(key, value, user || '', row);
  const json = JSON.stringify(value);
  if (json.length > MAX_VALUE_BYTES) throw new Error(`Dữ liệu "${key}" vượt quá giới hạn.`);
  const rev = nextRev();
  // khoá từng lưu theo bản ghi nay đổi sang dạng khác (vd đối tượng) → đánh dấu xoá các dòng cũ
  if (row?.items) st('tombAll', "UPDATE kv_items SET deleted=1, rev=?, updated_by=?, updated_at=datetime('now') WHERE key=? AND deleted=0").run(rev, user || '', key);
  st('kvPut', "INSERT INTO kv(key,value,rev,updated_by,updated_at,items) VALUES(?,?,?,?,datetime('now'),0) ON CONFLICT(key) DO UPDATE SET value=excluded.value, rev=excluded.rev, updated_by=excluded.updated_by, updated_at=excluded.updated_at, items=0")
    .run(key, json, rev, user || '');
  cacheDrop(key);
  return rev;
}

/**
 * Ghi một danh sách có id theo từng bản ghi: chỉ dòng có nội dung đổi mới được ghi (rev mới),
 * bản ghi không còn trong danh sách → đánh dấu xoá; thứ tự giữ bằng cột ord.
 */
function writeItems(key, arr, by, row) {
  if (arr.length > MAX_ITEMS) throw new Error(`Dữ liệu "${key}" vượt quá ${MAX_ITEMS.toLocaleString('vi-VN')} bản ghi – cần lưu trữ bớt dữ liệu cũ.`);
  const wasItems = !!row?.items;
  const e = wasItems ? cacheEntry(key, row) : null;
  const cached = e ? byIdOf(e) : null;
  const stored = new Map(); // id -> ord (bản ghi đang có)
  if (e?.ords && e.ords.length === e.value.length) e.value.forEach((x, i) => stored.set(String(x.id), e.ords[i]));
  else if (wasItems) for (const x of st('itemOrds', 'SELECT id, ord FROM kv_items WHERE key=? AND deleted=0 ORDER BY ord').all(key)) stored.set(x.id, x.ord);
  let storedJson = null;
  const jsonOf = id => (storedJson || (storedJson = new Map(st('itemJson', 'SELECT id, value FROM kv_items WHERE key=? AND deleted=0').all(key).map(x => [x.id, x.value])))).get(id);
  const ids = arr.map(x => String(x.id));
  // 1) bản ghi đổi nội dung
  const changed = new Map(); // id -> json
  const keepCached = new Set(); // id có nội dung trùng bản trong bộ đệm
  const unsure = [];
  for (let i = 0; i < arr.length; i++) {
    const id = ids[i], x = arr[i];
    if (!stored.has(id)) { changed.set(id, JSON.stringify(x)); continue; }
    const c = cached?.get(id);
    if (c !== undefined && shallowSame(c, x)) { keepCached.add(id); continue; }
    unsure.push(i);
  }
  if (unsure.length > 64 || !cached) jsonOf(''); // nhiều dòng cần so → đọc chuỗi JSON đã lưu một lần
  for (const i of unsure) {
    const id = ids[i], j = JSON.stringify(arr[i]);
    const old = storedJson ? jsonOf(id) : JSON.stringify(cached.get(id));
    if (j !== old) changed.set(id, j); else if (cached?.has(id)) keepCached.add(id);
  }
  for (const [id, j] of changed) if (j.length > MAX_ITEM_BYTES) throw new Error(`Bản ghi ${id} của "${key}" vượt quá giới hạn ${Math.round(MAX_ITEM_BYTES / 1048576 * 10) / 10} MB.`);
  const keep = new Set(ids);
  const deletes = [...stored.keys()].filter(id => !keep.has(id));
  // 2) thứ tự: giữ ord cũ nếu thứ tự tương đối không đổi; bản ghi mới chèn vào khoảng trống; không được thì đánh số lại
  const ord = new Array(arr.length);
  let renumber = false, last = -Infinity;
  for (let i = 0; i < arr.length; i++) { const o = stored.get(ids[i]); if (o === undefined) continue; if (o <= last) { renumber = true; break; } last = o; }
  if (!renumber) {
    let i = 0;
    while (i < arr.length) {
      const o = stored.get(ids[i]);
      if (o !== undefined) { ord[i] = o; i++; continue; }
      let j = i; while (j < arr.length && stored.get(ids[j]) === undefined) j++;
      const a = i > 0 ? ord[i - 1] : undefined, b = j < arr.length ? stored.get(ids[j]) : undefined, k = j - i;
      for (let t = 0; t < k; t++) ord[i + t] = a === undefined && b === undefined ? t : a === undefined ? b - (k - t) : b === undefined ? a + t + 1 : a + (b - a) * (t + 1) / (k + 1);
      if (a !== undefined && b !== undefined && (b - a) / (k + 1) < 1e-7) { renumber = true; break; }
      i = j;
    }
  }
  if (renumber) for (let i = 0; i < arr.length; i++) ord[i] = i;
  // 3) ghi
  const rev = nextRev();
  const up = st('itemPut', "INSERT INTO kv_items(key,id,ord,value,rev,deleted,updated_by,updated_at) VALUES(?,?,?,?,?,0,?,datetime('now')) ON CONFLICT(key,id) DO UPDATE SET ord=excluded.ord, value=excluded.value, rev=excluded.rev, deleted=0, updated_by=excluded.updated_by, updated_at=excluded.updated_at");
  const mv = st('itemOrd', 'UPDATE kv_items SET ord=? WHERE key=? AND id=?');
  const del = st('itemDel', "UPDATE kv_items SET deleted=1, rev=?, updated_by=?, updated_at=datetime('now') WHERE key=? AND id=?");
  if (!wasItems) st('tombAll', "UPDATE kv_items SET deleted=1, rev=?, updated_by=?, updated_at=datetime('now') WHERE key=? AND deleted=0").run(rev, by, key);
  for (let i = 0; i < arr.length; i++) {
    const id = ids[i], j = changed.get(id);
    if (j !== undefined) up.run(key, id, ord[i], j, rev, by);
    else if (stored.get(id) !== ord[i]) mv.run(ord[i], key, id);
  }
  for (const id of deletes) del.run(rev, by, key, id);
  st('kvItems', "INSERT INTO kv(key,value,rev,updated_by,updated_at,items) VALUES(?,?,?,?,datetime('now'),1) ON CONFLICT(key) DO UPDATE SET value=excluded.value, rev=excluded.rev, updated_by=excluded.updated_by, updated_at=excluded.updated_at, items=1")
    .run(key, ITEMS_MARKER, rev, by);
  // 4) cập nhật bộ đệm mà không parse lại cả danh sách
  if (e && cached) {
    const value = arr.map((x, i) => { const id = ids[i], j = changed.get(id); return j !== undefined ? JSON.parse(j) : keepCached.has(id) ? cached.get(id) : JSON.parse(jsonOf(id)); });
    let added = 0; for (const j of changed.values()) added += j.length;
    cachePut(key, rev, value, e.chars + added, ord); // ước lượng (dư) – vượt ngưỡng thì tự đọc lại
  } else cacheDrop(key);
  return rev;
}

/**
 * V4.7 · Chuyển dữ liệu cũ (mỗi danh sách 1 khối JSON trong kv) sang bảng kv_items – chạy MỘT lần khi khởi động.
 * Sao lưu file CSDL trước (data/backups/truoc-v47-*.sqlite), chuyển trong 1 giao dịch, kiểm tra lại từng khoá,
 * đánh dấu meta.storage_v47. Lỗi → giữ nguyên dữ liệu cũ, chạy tiếp ở chế độ khối như V4.6.
 */
export function migrateV47() {
  if (process.env.STORAGE_V47 === '0' || meta('storage_v47')) return { skipped: true };
  const cands = [];
  for (const r of db.prepare("SELECT key, value FROM kv WHERE items=0 AND substr(value,1,1)='['").all()) {
    let v; try { v = JSON.parse(r.value); } catch { continue; }
    if (isItemArray(v) && (v.length || MODULES.includes(r.key))) cands.push(r.key);
    else if (Array.isArray(v) && v.length && v.every(x => x && typeof x === 'object' && x.id !== undefined && x.id !== null)) console.warn(`[V4.7] Khoá "${r.key}" có id trùng – giữ cách lưu khối (giới hạn 8 MB).`);
  }
  let backup = '';
  if (cands.length) {
    try {
      const dir = path.join(config.dataDir, 'backups'); fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `truoc-v47-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
      db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
      backup = path.basename(file);
    } catch (e) {
      console.error('[V4.7] Không sao lưu được CSDL trước khi chuyển đổi – giữ cách lưu cũ:', e.message);
      return { error: e.message };
    }
  }
  try {
    return tx(() => {
      if (meta('storage_v47')) return { skipped: true };
      const moved = {};
      const ins = db.prepare("INSERT INTO kv_items(key,id,ord,value,rev,deleted,updated_by,updated_at) VALUES(?,?,?,?,?,0,?,?) ON CONFLICT(key,id) DO UPDATE SET ord=excluded.ord, value=excluded.value, rev=excluded.rev, deleted=0, updated_by=excluded.updated_by, updated_at=excluded.updated_at");
      for (const key of cands) {
        const r = db.prepare('SELECT value, rev, updated_by, updated_at FROM kv WHERE key=? AND items=0').get(key);
        if (!r) continue;
        const v = JSON.parse(r.value);
        if (!isItemArray(v)) continue;
        db.prepare("UPDATE kv_items SET deleted=1 WHERE key=? AND deleted=0").run(key);
        v.forEach((x, i) => ins.run(key, String(x.id), i, JSON.stringify(x), r.rev, r.updated_by || '', r.updated_at));
        // kiểm tra: ghép lại từ bảng mới phải trùng khớp dữ liệu cũ
        if (itemsJson(key) !== JSON.stringify(v)) throw new Error('Kiểm tra sau chuyển đổi không khớp: ' + key);
        db.prepare('UPDATE kv SET value=?, items=1 WHERE key=?').run(ITEMS_MARKER, key);
        moved[key] = v.length;
      }
      meta('storage_v47', JSON.stringify({ at: new Date().toISOString(), backup, moved }));
      if (cands.length) { audit('system', 'storage', 'migrate-v47', '', JSON.stringify({ backup, moved })); console.log(`[V4.7] Đã chuyển ${Object.keys(moved).length} danh sách sang lưu theo bản ghi (sao lưu: ${backup}).`); }
      cache.clear(); cacheChars = 0;
      return { moved, backup };
    });
  } catch (e) {
    console.error('[V4.7] Chuyển đổi dữ liệu thất bại – đã hoàn tác, giữ cách lưu cũ:', e.message);
    return { error: e.message, backup };
  }
}
migrateV47();

// Gộp riêng cho Zalo OA: tin nhắn do webhook ghi vào không bị mất khi trình duyệt lưu bản cũ.
function mergeZalo(current, incoming) {
  if (!current || typeof current !== 'object') return incoming;
  const out = { ...current, ...incoming };
  const byId = (a = [], b = []) => {
    const m = new Map(a.map(x => [String(x.id), x]));
    for (const x of b) m.set(String(x.id), { ...(m.get(String(x.id)) || {}), ...x });
    return [...m.values()];
  };
  out.contacts = byId(current.contacts, incoming.contacts);
  const convs = new Map((current.conversations || []).map(c => [String(c.id), c]));
  for (const c of incoming.conversations || []) {
    const old = convs.get(String(c.id));
    if (!old) { convs.set(String(c.id), c); continue; }
    const msgs = byId(old.messages, c.messages).sort((a, b) => (a.at || 0) - (b.at || 0));
    convs.set(String(c.id), { ...old, ...c, messages: msgs });
  }
  out.conversations = [...convs.values()];
  // xoá hội thoại chỉ khi trình duyệt chủ động gửi danh sách xoá
  if (Array.isArray(incoming._deleted)) {
    out.conversations = out.conversations.filter(c => !incoming._deleted.includes(String(c.id)));
    delete out._deleted;
  }
  out.connected = current.connected || incoming.connected;
  if (current.oa) out.oa = current.oa;
  return out;
}

// V3.3: giữ tính toàn vẹn tài chính phía máy chủ, kể cả khi client gửi `type:set`.
// V3.5: phân tách người lập chứng từ và người kiểm tra tiền về.
export const PREPARERS = ['admin', 'project_admin']; // V5.1: dùng chung với server/contracts-v51.js
// V4.6: các bước hồ sơ thanh toán trước khi Kế toán xác nhận tiền về
export const RECEIPT_STEPS = ['request', 'draft', 'invoice_confirmed', 'issued', 'paid'];
const ACCOUNTANT_FIELDS = new Set(['status', 'confirmedBy', 'confirmedAt', 'cancelledBy', 'cancelledAt', 'note', 'receivedDate', 'ref', 'step', 'stepLog', 'invoiceDraftDate', 'invoiceDraftLink', 'invoiceConfirmDue', 'invoiceConfirmedAt', 'invoiceNo', 'invoiceDate', 'invoiceLink', 'invoiceFiles', 'invoiceNote', 'expectedPayDate', 'updatedBy', 'updatedAt']);
// So sánh nội dung bản ghi không phụ thuộc thứ tự khoá (V5.11)
const stable = v => Array.isArray(v) ? '[' + v.map(stable).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}' : JSON.stringify(v ?? null);
export const sameRecord = (a, b) => stable(a) === stable(b);
function sameExcept(a, b, fields) { const x = { ...a }, y = { ...b }; for (const f of fields) { delete x[f]; delete y[f]; } return sameRecord(x, y); }
const ACCOUNTANT = 'accountant';
// V5.20: Quản trị hệ thống làm được mọi việc của Kế toán (xác nhận / huỷ phiếu thu, ghi nhận chi hoa hồng)
const ACC_ROLES = ['accountant', 'admin'];
function checkReceipt(receipt, previous, user, contracts, existingReceipts, pendingUpdates) {
  if (!receipt || typeof receipt !== 'object') throw new Error('Phiếu thu không hợp lệ.');
  const amount = Number(receipt.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Số tiền phiếu thu phải lớn hơn 0.');
  if (!['Chờ xác nhận', 'Đã xác nhận', 'Đã huỷ'].includes(receipt.status)) throw new Error('Trạng thái phiếu thu không hợp lệ.');
  const canPrepare = PREPARERS.includes(user?.role);
  const isAccountant = ACC_ROLES.includes(user?.role);
  if (!previous) {
    if (!canPrepare || receipt.status !== 'Chờ xác nhận') throw new Error('Chỉ Admin hồ sơ được lập phiếu thu chờ xác nhận.');
  } else if (previous.status === 'Đã xác nhận') {
    if (!sameRecord(previous, receipt)) throw new Error('Phiếu thu đã xác nhận không được sửa trực tiếp; cần chứng từ điều chỉnh.');
  } else if (previous.status === 'Đã huỷ') {
    if (!sameRecord(previous, receipt)) throw new Error('Không được sửa phiếu thu đã huỷ.');
  } else if (receipt.status === 'Đã xác nhận' || receipt.status === 'Đã huỷ') {
    if (!isAccountant) throw new Error('Chỉ Kế toán được xác nhận hoặc huỷ phiếu thu.');
    if (!sameExcept(previous, receipt, ACCOUNTANT_FIELDS)) throw new Error('Kế toán chỉ được đổi trạng thái, ngày tiền về, hoá đơn và thông tin xác nhận, không thay đổi nội dung phiếu thu.');
  } else {
    // V4.6: Kế toán cập nhật các bước hoá đơn (nháp → khách xác nhận → xuất hoá đơn), ngày tiền về thực tế, đính kèm hoá đơn
    if (!canPrepare && !(isAccountant && sameExcept(previous, receipt, ACCOUNTANT_FIELDS))) throw new Error(isAccountant ? 'Kế toán chỉ cập nhật hoá đơn, ngày tiền về và xác nhận; số tiền / hợp đồng do Admin hồ sơ sửa.' : 'Chỉ Admin hồ sơ được chỉnh sửa phiếu thu chờ xác nhận.');
  }
  if (receipt.step !== undefined && !RECEIPT_STEPS.includes(receipt.step)) throw new Error('Bước hồ sơ thanh toán không hợp lệ.');
  const contract = contracts.find(c => String(c.id) === String(receipt.contractId));
  if (!contract) throw new Error(`Phiếu thu ${receipt.code || receipt.id} phải liên kết với hợp đồng tồn tại.`);
  if (receipt.status === 'Đã xác nhận') {
    if (contract.status === 'Nháp' || contract.status === 'Đã huỷ') throw new Error('Không thể xác nhận tiền cho hợp đồng chưa ký hoặc đã hủy.');
    if (receipt.documentType === 'Nghiệm thu' && !receipt.acceptanceLink) throw new Error('Thiếu đường dẫn hồ sơ nghiệm thu.');
    const ceiling = Number(contract.total);
    if (!Number.isFinite(ceiling) || ceiling <= 0) throw new Error('Hợp đồng chưa có tổng giá trị hợp lệ.');
    const all = new Map(existingReceipts.map(r => [String(r.id), r]));
    pendingUpdates.forEach((r, id) => all.set(String(id), r));
    all.set(String(receipt.id), receipt);
    const received = [...all.values()].filter(r => String(r.contractId) === String(receipt.contractId) && r.status === 'Đã xác nhận')
      .reduce((n, r) => n + Number(r.amount || 0), 0);
    if (received > ceiling + 1) throw new Error('Tiền đã thu vượt tổng giá trị hợp đồng.');
  }
}

function enforceFinancialWrite(key, value, previous, user) {
  if (key === 'commissionPayouts') {
    if (!ACC_ROLES.includes(user?.role)) throw new Error('Chỉ Kế toán hoặc Admin được ghi nhận chi hoa hồng.');
    if (!Array.isArray(value)) throw new Error('Danh sách chi hoa hồng không hợp lệ.');
    for (const row of value) if (!Number.isFinite(Number(row.amount)) || Number(row.amount) <= 0) throw new Error('Số tiền chi hoa hồng không hợp lệ.');
  }
  if (key === 'receipts') {
    if (!Array.isArray(value)) throw new Error('Danh sách phiếu thu không hợp lệ.');
    const contracts = peek('contracts') || [];
    const existing = Array.isArray(previous) ? previous : [];
    const old = new Map(existing.map(r => [String(r.id), r]));
    const current = new Map(value.map(r => [String(r.id), r]));
    if (current.size !== value.length) throw new Error('Phiếu thu có mã ID trùng.');
    for (const r of existing) if (!current.has(String(r.id))) { if (r.status !== 'Chờ xác nhận' || !PREPARERS.includes(user?.role)) throw new Error('Chỉ Admin hồ sơ được xoá phiếu thu chờ xác nhận.'); }
    const checked = new Map();
    // V5.11: chỉ kiểm tra phiếu MỚI hoặc có THAY ĐỔI. Phiếu lịch sử giữ nguyên hoàn toàn (kể cả phiếu đang trỏ tới hợp đồng không còn)
    // không chặn thao tác hợp lệ của phiếu khác; phiếu đó khi được sửa / gửi xác nhận vẫn phải gắn với hợp đồng tồn tại (checkReceipt).
    for (const r of value) { const prev = old.get(String(r.id)); if (prev && sameRecord(prev, r)) continue; checkReceipt(r, prev, user, contracts, existing, checked); checked.set(String(r.id), r); }
  }
}

/**
 * ops: [{key, type:'set', value} | {key, type:'items', upserts:[...], deletes:[ids]}]
 */
// V4.9: nơi các phân hệ khác (Chat nội bộ…) lắng nghe thay đổi SAU KHI đã lưu xong.
// fn(pre, peek, user): pre = Map<khoá, giá trị CŨ> của các khoá vừa đổi (kể cả khoá do luồng tự động sinh ra).
const commitHooks = [];
let pendingPre = null;
export function onCommit(fn) { commitHooks.push(fn); }
function fireCommit(pre, user) {
  if (!pre || !pre.size || !commitHooks.length) return;
  setImmediate(() => { for (const fn of commitHooks) { try { fn(pre, peek, user || null); } catch (e) { console.error('[commit-hook]', e); } } });
}
export function applyOps(ops, user) {
  let events = [];
  pendingPre = null;
  const res = applyOpsTx(ops, user, ev => { events = ev; });
  dispatch(events); // V3.9: thông báo đẩy gửi sau khi đã lưu xong
  const pre = pendingPre; pendingPre = null; fireCommit(pre, user);
  return res;
}
// V4.6.2: id bản ghi được chèn vào onclick ở giao diện → chặn ký tự có thể chèn mã (XSS)
const SAFE_ID = /^[^'"<>`\\(){};=\r\n\t]{1,100}$/;
function applyOpsTx(ops, user, onEvents) {
  if (!Array.isArray(ops)) throw new Error('Dữ liệu gửi lên không hợp lệ.');
  const name = user?.username || 'system';
  const isAdmin = user?.role === 'admin';
  return tx(() => {
    const touched = [];
    const snapshots = new Map();
    // V3.7: phân quyền dữ liệu theo bản ghi
    let scope = null;
    // V4.7: đọc chỉ-đọc từ bộ đệm (không parse lại toàn bộ danh sách ở mỗi kiểm tra)
    const sc = () => scope || (scope = makeScope(user, peek));
    for (let op of ops) {
      const key = String(op?.key || '');
      // V4.6.2: chỉ chấp nhận 2 kiểu thao tác – kiểu lạ từng lọt qua mọi kiểm tra quyền (op.type khác 'set' bị coi như ghi đè)
      if (op?.type !== 'set' && op?.type !== 'items') throw new Error('Thao tác dữ liệu không hợp lệ.');
      if (op.type === 'items' && op.upserts !== undefined && !Array.isArray(op.upserts)) throw new Error('Danh sách cập nhật không hợp lệ.');
      if (op.type === 'items' && op.deletes !== undefined && !Array.isArray(op.deletes)) throw new Error('Danh sách xoá không hợp lệ.');
      if (op.type === 'set' && Array.isArray(op.value)) for (const it of op.value) if (it && typeof it === 'object' && it.id !== undefined && !SAFE_ID.test(String(it.id))) throw new Error('Mã bản ghi không hợp lệ: ' + String(it.id).slice(0, 40));
      if (op.type === 'items') { const cur0 = peek(key); if (cur0 !== undefined && cur0 !== null && !Array.isArray(cur0)) throw new Error('Khoá ' + key + ' không phải danh sách.'); }
      // V5.1: trường bị ẩn với người này (VD link Brief với nhân sự sản xuất) → giữ nguyên giá trị đang lưu
      op = preserveHidden(key, op, user, peek(key));
      // V5.1: trường do máy chủ quản lý (bước Kế toán, phát sinh nghiệm thu, hồ sơ hoàn thiện, nguồn % hoa hồng) → chỉ đổi qua API riêng
      op = protectServerFields(key, op, peek(key));
      // V5.4: cơ hội MỚI phải có tên; bỏ bản trùng (cùng clientRequestId, hoặc cùng người + tên + khách trong ~1 phút)
      op = guardNewDeals(key, op, user, peek(key));
      if (MODULES.includes(key) && !isAdmin) op = scopeOp(op, key, user, sc());
      // V3.8: quyền sửa trong Quản lý dự án (PM / Lead sản xuất / thành viên) và điều kiện chuyển giai đoạn
      checkPmWrite(key, op, user, isAdmin ? null : sc(), getKey);
      // V4.1: Phòng Marketing – việc / kế hoạch (duyệt có file) / mục tiêu / phân công brand
      checkMktWrite(key, op, user, isAdmin ? null : sc(), getKey);
      // V3.8: Lead do Marketing / hệ thống giao → Sales sửa thông tin chính hoặc xoá phải được quản lý duyệt
      if (key === 'leads' && !isAdmin) checkLeadEdit(op, user, getKey);
      if (!/^[A-Za-z0-9_]{1,64}$/.test(key)) throw new Error('Khoá dữ liệu không hợp lệ: ' + key);
      if (ADMIN_KEYS.has(key) && !isAdmin) throw new Error('Chỉ Admin được thay đổi cấu hình hệ thống.');
      // V4.6: kế hoạch doanh số – Admin hoặc Sales Director lập & phân bổ
      if (key === 'commissionPayouts' && !ACC_ROLES.includes(user?.role)) throw new Error('Chỉ Kế toán hoặc Admin được ghi nhận chi hoa hồng.');
      if (key === 'resourceLinks' && !['admin', 'sales_director', 'bod'].includes(user?.role)) throw new Error('Chỉ Admin, BOD hoặc Sales Director được đổi link Profile / Maptour / thư mục báo giá.'); // V5.20
      if (key === 'salesPlan' && !['admin', 'sales_director', 'bod'].includes(user?.role)) throw new Error('Chỉ Admin hoặc Sales Director được sửa kế hoạch doanh số.');
      if (RATECARD_KEYS.has(key) && !['admin', 'sales_director', 'bod'].includes(user?.role)) throw new Error('Chỉ Admin hoặc Sales Director được sửa Ratecard.');
      // V4.7: `current` là bản dùng chung trong bộ đệm (không bị sửa – mỗi lần ghi tạo mảng mới) nên dùng thẳng làm ảnh chụp
      const current = peek(key);
      if (!snapshots.has(key)) snapshots.set(key, current);
      if (key === 'contracts' && !PREPARERS.includes(user?.role)) {
        const old = Array.isArray(current) ? current : [], ignoredContracts = new Set();
        const proposed = op.type === 'set' ? op.value : (op.upserts || []);
        if (!Array.isArray(proposed)) throw new Error('Danh sách hợp đồng không hợp lệ.');
        if (op.type === 'items' && (op.deletes || []).length) throw new Error('Chỉ Admin hồ sơ được xoá hợp đồng.');
        for (const c of proposed) {
          const before = old.find(x => String(x.id) === String(c.id));
          if (before) {
            if (JSON.stringify(before) === JSON.stringify(c)) continue;
            // V5.3: trình duyệt của Sales / người không lập HĐ đôi khi chỉ bổ sung trường mặc định (discount, refund, grossValue…)
            // cho bản ghi cũ rồi đồng bộ lên → không áp dụng gì (giữ bản đang lưu) thay vì làm hỏng cả lượt lưu (lead, việc… đi kèm).
            const changed = [...new Set([...Object.keys(before), ...Object.keys(c)])].filter(k => JSON.stringify(before[k]) !== JSON.stringify(c[k]));
            if (changed.every(k => before[k] === undefined)) { ignoredContracts.add(String(c.id)); continue; }
            throw new Error('Chỉ Admin hồ sơ được sửa hợp đồng.');
          }
          const d = (peek('deals') || []).find(x => String(x.id) === String(c.dealId));
          if (!(['sales', 'sales_lead', 'sales_director', 'bod'].includes(user?.role) && c.createdByWorkflow === true && c.status === 'Nháp' && d?.status === 'Chốt' && String(c.id) === 'hd_auto_' + String(d.id))) throw new Error('Chỉ Admin hồ sơ được tạo hợp đồng.');
        }
        if (op.type === 'set') { for (const c of old) if (!proposed.some(x => String(x.id) === String(c.id))) throw new Error('Không có quyền xoá hợp đồng.'); }
        if (ignoredContracts.size) {
          const keep = c => ignoredContracts.has(String(c.id)) ? old.find(x => String(x.id) === String(c.id)) : c;
          op = op.type === 'set' ? { ...op, value: op.value.map(keep) } : { ...op, upserts: op.upserts.filter(c => !ignoredContracts.has(String(c.id))) };
        }
      }
      if (key === 'v35Flow' && user?.role === 'production') throw new Error('Không có quyền quản trị quy trình.');
      // V3.6: hạng mục bổ sung vào Ratecard (v26.ratesExtra) cũng là Ratecard → chỉ Admin / Sales Director
      if (key === 'v26' && !['admin', 'sales_director', 'bod'].includes(user?.role)) {
        const proposed = op.type === 'set' ? op.value : null;
        if (proposed && JSON.stringify(proposed.ratesExtra || []) !== JSON.stringify((current || {}).ratesExtra || [])) throw new Error('Chỉ Admin hoặc Sales Director được bổ sung hạng mục Ratecard.');
      }
      // Tác vụ xác nhận tiền được khoá theo trạng thái phiếu thu thực, không thể hoàn thành thủ công qua API.
      if (key === 'tasks') {
        const rows = op.type === 'set' ? op.value : op.upserts;
        // V5.22: việc "Duyệt đơn…" của Nơi làm việc do máy chủ đóng / mở theo trạng thái đơn → trình duyệt giữ bản cũ không mở lại được
        if (Array.isArray(rows) && Array.isArray(current)) {
          let srv = null;
          for (const t of rows) {
            if (!t || t.done || !/^wp_req_\d+$/.test(String(t.id))) continue;
            srv = srv || new Map(current.filter(x => x && /^wp_req_\d+$/.test(String(x.id))).map(x => [String(x.id), x]));
            const was = srv.get(String(t.id));
            if (was && was.done) { t.done = true; t.completedAt = was.completedAt || ''; t.completedBy = was.completedBy || ''; }
          }
        }
        if (Array.isArray(rows)) for (const t of rows) {
          if (String(t?.autoKey||'').startsWith('receipt-confirm-') && t.done) {
            const rid = String(t.autoKey).slice('receipt-confirm-'.length);
            const receipt = (peek('receipts') || []).find(r=>String(r.id)===rid);
            if (receipt?.status !== 'Đã xác nhận' && receipt?.status !== 'Đã huỷ') throw new Error('Tác vụ xác nhận chỉ hoàn thành khi Phiếu thu đã xác nhận hoặc đã huỷ.');
          }
        }
      }

      if (op.type === 'items') {
        const base = Array.isArray(current) ? current : [];
        const map = new Map(base.map(x => [String(x?.id), x]));
        const order = base.map(x => String(x?.id));
        const finance = FINANCE.includes(user?.role);
        for (const it of op.upserts || []) {
          if (!it || it.id === undefined) continue;
          const id = String(it.id);
          // V4.6.2: id được chèn vào onclick ở giao diện → chặn ký tự có thể chèn mã (XSS)
          if (!SAFE_ID.test(id)) throw new Error('Mã bản ghi không hợp lệ: ' + id.slice(0, 40));
          // Quyền tài chính được kiểm tra tại máy chủ

          if (key === 'commissionPayouts' && !ACC_ROLES.includes(user?.role)) throw new Error('Chỉ Kế toán hoặc Admin được ghi nhận chi hoa hồng.');
          if (!map.has(id)) { order.unshift(id); if (MODULES.includes(key) && key !== 'receipts' && user?.id && it.createdById === undefined) it.createdById = user.id; }
          else { const prev = map.get(id); for (const f of ['createdById', 'closedAt']) if (prev?.[f] !== undefined && it[f] === undefined && key !== 'receipts') it[f] = prev[f]; }
          map.set(id, it);
          audit(name, key, current === undefined ? 'init' : 'upsert', id, it.name || it.code || it.title || it.text || '');
        }
        if ((key === 'commissionPayouts' || key === 'receipts') && !finance) {
          for (const id of op.deletes || []) { if (key === 'commissionPayouts' || !PREPARERS.includes(user?.role) || map.get(String(id))?.status !== 'Chờ xác nhận') throw new Error('Không có quyền xoá chứng từ tài chính.'); }
        }
        for (const id of op.deletes || []) {
          if (map.delete(String(id))) audit(name, key, 'delete', id, '');
        }
        // giữ thứ tự: bản ghi phía trình duyệt gửi kèm `order` nếu có
        let finalOrder = order;
        if (Array.isArray(op.order)) {
          // Sắp lại đúng các vị trí của bản ghi trình duyệt đang thấy; bản ghi của người khác giữ nguyên chỗ
          const want = [...new Set(op.order.map(String))].filter(id => map.has(id));
          const wantSet = new Set(want);
          const fresh = want.filter(id => !base.some(x => String(x?.id) === id));
          const slots = order.filter(id => map.has(id));
          let i = 0; const queue = want.filter(id => !fresh.includes(id));
          finalOrder = [...fresh, ...slots.filter(id => !fresh.includes(id)).map(id => wantSet.has(id) ? queue[i++] : id)];
        }
        const value = finalOrder.filter(id => map.has(id)).map(id => map.get(id));
        if (FINANCIAL_KEYS.has(key)) enforceFinancialWrite(key, value, current, user);
        writeKey(key, value, name);
      } else {
        let value = op.value;
        if (FINANCIAL_KEYS.has(key)) enforceFinancialWrite(key, value, current, user);
        if (key === 'v29Zalo' && !isAdmin) value = scopeZalo(value, current, user, sc());
        if (key === 'v29Zalo') value = mergeZalo(current, value);
        writeKey(key, value, name);
        if (current === undefined) audit(name, key, 'init');
        else if (!['v29Assistant', 'v30', 'v25AI', 'v26', 'v28'].includes(key)) audit(name, key, 'set');
      }
      touched.push(key);
      scope = null; // dữ liệu vừa đổi → tính lại phạm vi cho thao tác kế tiếp
    }
    // V5.11: hợp đồng bị xoá trong lần ghi này (items.deletes hoặc set thiếu bản ghi) không được để lại phiếu thu trỏ tới nó.
    // HĐ có phiếu "Đã xác nhận" → cấm xoá (chuyển "Đã huỷ"); phiếu chờ xác nhận / đã huỷ phải được xử lý trước (không tự xoá phiếu).
    if (snapshots.has('contracts')) checkContractDeletes(snapshots.get('contracts'), peek('contracts'), peek('receipts'));
    // ảnh chụp trước luồng tự động để biết việc / dự án nào vừa được sinh ra (phục vụ thông báo đẩy)
    const pre = new Map(snapshots);
    for (const k of ['tasks', 'pmTasks', 'contracts', 'projects', 'deals', 'receipts']) if (!pre.has(k)) { const v = peek(k); pre.set(k, v === undefined ? [] : v); }
    const generated = reconcileServerWorkflow(snapshots, workflowGet, (key, value) => writeKey(key, value, 'workflow'));
    for (const k of [...pre.keys()]) if (!snapshots.has(k) && !generated.includes(k)) pre.delete(k);
    pendingPre = pre;
    try { onEvents(eventsFromChanges(pre, peek, user)); } catch (e) { console.error('[push]', e.message); }
    return { rev: currentRev(), touched: [...new Set([...touched, ...generated])], generated };
  });
}

export function checkContractDeletes(before, after, receipts) {
  const now = new Set((Array.isArray(after) ? after : []).map(c => String(c?.id)));
  const gone = (Array.isArray(before) ? before : []).filter(c => c && !now.has(String(c.id)));
  if (!gone.length) return;
  const ids = new Set(gone.map(c => String(c.id))), code = id => gone.find(c => String(c.id) === id)?.code || id;
  const left = (Array.isArray(receipts) ? receipts : []).filter(r => r && ids.has(String(r.contractId)));
  const confirmed = left.filter(r => r.status === 'Đã xác nhận');
  if (confirmed.length) throw new Error(`Không xoá được hợp đồng ${code(String(confirmed[0].contractId))}: đang có ${confirmed.length} phiếu thu "Đã xác nhận" (${confirmed.slice(0, 3).map(r => r.code || r.id).join(', ')}). Hãy chuyển hợp đồng sang "Đã huỷ".`);
  if (left.length) throw new Error(`Không xoá được hợp đồng ${code(String(left[0].contractId))}: còn ${left.length} phiếu thu (${left.slice(0, 3).map(r => (r.code || r.id) + ' – ' + r.status).join(', ')}). Xoá phiếu chờ xác nhận lập nhầm trước, hoặc chuyển hợp đồng sang "Đã huỷ".`);
}

// Biến thao tác của nhân viên trên một phân hệ có phân quyền thành thao tác theo từng bản ghi:
// - chỉ được sửa/xoá bản ghi trong phạm vi của mình
// - bản ghi ngoài phạm vi (nhân viên không nhìn thấy) luôn được giữ nguyên, kể cả khi trình duyệt gửi cả danh sách
function scopeOp(op, key, user, scope) {
  const label = MODULE_LABELS[key] || key;
  const level = scope.level(key);
  if (level === 'none') throw new Error(`Tài khoản không có quyền với ${label}.`);
  // V4.0: phân hệ "Chỉ xem" – chỉ chấp nhận khi không có thay đổi thực sự
  if (scope.isReadOnly(key)) {
    const cur = new Map((Array.isArray(peek(key)) ? peek(key) : []).map(r => [String(r?.id), JSON.stringify(r)]));
    const ups = op.type === 'set' ? (Array.isArray(op.value) ? op.value : []) : (op.upserts || []);
    const dels = op.type === 'set' ? [...scope.visibleIds(key)].filter(id => !ups.some(x => String(x?.id) === id)) : (op.deletes || []);
    const changed = ups.some(x => cur.get(String(x?.id)) !== JSON.stringify(x)) || dels.some(id => cur.has(String(id)));
    if (changed) { audit(user?.username, key, 'deny', '', 'Chỉ xem'); throw new Error(`Tài khoản chỉ được XEM ${label}, không được thêm / sửa / xoá. Liên hệ Quản trị hệ thống nếu cần.`); }
    return { key, type: 'items', upserts: [], deletes: [] };
  }
  if (level === 'all') return op;
  const current = Array.isArray(peek(key)) ? peek(key) : [];
  const visible = scope.visibleIds(key);
  const exists = new Set(current.map(r => String(r?.id)));
  let upserts, deletes, order;
  if (op.type === 'set') {
    if (!Array.isArray(op.value)) throw new Error(`Dữ liệu ${label} không hợp lệ.`);
    upserts = op.value.filter(x => x && x.id !== undefined);
    const keep = new Set(upserts.map(x => String(x.id)));
    deletes = [...visible].filter(id => !keep.has(id));
    order = upserts.map(x => String(x.id));
  } else {
    upserts = op.upserts || []; deletes = op.deletes || []; order = op.order;
  }
  for (const it of upserts) {
    const id = String(it?.id);
    if (exists.has(id) && !visible.has(id)) {
      audit(user?.username, key, 'deny', id, 'Sửa bản ghi ngoài phạm vi');
      throw new Error(`Không có quyền sửa ${label} của nhân viên khác.`);
    }
  }
  // xoá bản ghi không nhìn thấy: bỏ qua (không làm mất dữ liệu của người khác)
  deletes = deletes.filter(id => visible.has(String(id)));
  return { key, type: 'items', upserts, deletes, order };
}

// Zalo OA: nhân viên chỉ cập nhật/xoá hội thoại được phân công cho mình (hoặc phòng mình)
function scopeZalo(value, current, user, scope) {
  if (scope.level('zalo') === 'all' || !value || typeof value !== 'object') return value;
  if (scope.level('zalo') === 'none') throw new Error('Tài khoản không có quyền với Hội thoại Zalo OA.');
  const old = new Map(((current && current.conversations) || []).map(c => [String(c.id), c]));
  const v = { ...value };
  v.conversations = (v.conversations || []).filter(c => { const prev = old.get(String(c.id)); return !prev || scope.zaloVisible(prev); });
  if (Array.isArray(v._deleted)) v._deleted = v._deleted.filter(id => { const prev = old.get(String(id)); return prev && scope.zaloVisible(prev); });
  // danh bạ Zalo: chỉ thêm/sửa người thuộc hội thoại được phép
  const allowed = new Set(v.conversations.map(c => String(c.contactId)));
  v.contacts = (v.contacts || []).filter(c => allowed.has(String(c.id)));
  return v;
}

// Dùng cho tích hợp phía máy chủ (webhook Zalo, đồng bộ Lark)
export function serverUpdate(key, fn, by = 'server') {
  pendingPre = null;
  const rev = serverUpdateTx(key, fn, by);
  const pre = pendingPre; pendingPre = null; fireCommit(pre, null);
  return rev;
}
function serverUpdateTx(key, fn, by) {
  return tx(() => {
    const current = peek(key); // ảnh chụp chỉ-đọc; hàm fn nhận bản sao mới được phép sửa
    const next = fn(current === undefined ? undefined : getKey(key));
    if (next === undefined) return currentRev();
    writeKey(key, next, by);
    const snaps = new Map([[key, current]]);
    const pre = new Map(snaps);
    for (const k of ['tasks', 'contracts', 'projects', 'deals']) if (!pre.has(k)) { const v = peek(k); pre.set(k, v === undefined ? [] : v); }
    const generated = reconcileServerWorkflow(snaps, workflowGet, (k, v) => writeKey(k, v, 'workflow'));
    for (const k of [...pre.keys()]) if (k !== key && !generated.includes(k)) pre.delete(k);
    pendingPre = pre;
    try { dispatchLater(eventsFromChanges(pre, peek, null)); } catch (e) { console.error('[push]', e.message); }
    return currentRev();
  });
}
const dispatchLater = ev => setImmediate(() => dispatch(ev));
// Luồng tự động (workflow.js) chỉ gán / xoá trường cấp 1 của bản ghi và tự sao chép mảng → đưa mảng mới gồm
// bản sao nông của từng bản ghi trong bộ đệm (nhanh hơn nhiều so với parse lại toàn bộ). Khoá dạng khác: bản sao mới.
function workflowGet(key) {
  const v = peek(key);
  if (!Array.isArray(v)) return v === undefined || v === null || typeof v !== 'object' ? v : getKey(key);
  return v.map(x => (x && typeof x === 'object' && !Array.isArray(x)) ? { ...x } : x);
}

export function isEmpty() {
  return !db.prepare('SELECT 1 FROM kv LIMIT 1').get();
}

// Admin đổi họ tên tài khoản → cập nhật người phụ trách trên toàn bộ bản ghi để không mất phân quyền
const NAME_FIELDS = ['sales', 'mktOwner', 'account', 'production', 'owner', 'assignee', 'createdBy', 'person'];
export function renameOwner(oldName, newName, by) {
  if (!oldName || !newName || oldName === newName) return 0;
  let n = 0;
  tx(() => {
    for (const key of [...MODULES, 'commissionPayouts']) {
      const rows = getKey(key);
      if (!Array.isArray(rows)) continue;
      let changed = false;
      for (const r of rows) {
        for (const f of NAME_FIELDS) if (r && r[f] === oldName) { r[f] = newName; changed = true; n++; }
        if (Array.isArray(r?.owners)) r.owners = r.owners.map(x => x === oldName ? (changed = true, n++, newName) : x);
      }
      if (changed) writeKey(key, rows, by || 'system');
    }
    const sales = getKey('sales');
    if (Array.isArray(sales) && sales.includes(oldName)) writeKey('sales', sales.map(x => x === oldName ? newName : x), by || 'system');
    const target = getKey('target');
    if (target && typeof target === 'object' && target[oldName] !== undefined) { target[newName] = target[oldName]; delete target[oldName]; writeKey('target', target, by || 'system'); }
  });
  audit(by, 'users', 'rename-owner', '', `${oldName} → ${newName} (${n} trường)`);
  return n;
}

// V3.7.2: Xoá toàn bộ dữ liệu MẪU ngay trên máy chủ (một giao dịch).
// Trước đây trình duyệt tự xoá từng khoá → phiếu thu "Đã xác nhận" bị quy tắc tài chính chặn,
// hợp đồng thì bị xoá → còn lại phiếu thu mồ côi làm sai doanh thu khi nhập dữ liệu thật.
export const SAMPLE_KEYS = ['leads', 'deals', 'tasks', 'contacts', 'customers', 'contracts', 'receipts', 'commissionPayouts', 'v23Calendar', 'projects', 'target', 'pmEpics', 'pmTasks', 'mktTasks', 'mktPlans', 'mktGoals'];
export function resetSampleData(user, realSalesNames = []) {
  return tx(() => {
    const by = user?.username || 'admin';
    const cleared = {};
    for (const key of SAMPLE_KEYS) {
      const cur = getKey(key);
      cleared[key] = Array.isArray(cur) ? cur.length : (cur && typeof cur === 'object' ? Object.keys(cur).length : 0);
      writeKey(key, key === 'target' ? {} : [], by);
    }
    // Zalo OA: giữ hội thoại / khách thật nhận qua webhook, bỏ hội thoại mẫu
    const z = getKey('v29Zalo');
    if (z && typeof z === 'object') {
      const convs = (z.conversations || []).filter(c => String(c.id).startsWith('zc_'));
      const keep = new Set(convs.map(c => String(c.contactId)));
      cleared.zaloConversations = (z.conversations || []).length - convs.length;
      writeKey('v29Zalo', { ...z, conversations: convs, contacts: (z.contacts || []).filter(c => c.zaloUserId || keep.has(String(c.id))), logs: [] }, by);
    }
    // Kế hoạch / việc / mục tiêu Marketing mẫu
    const m = getKey('v2Mkt');
    if (m && typeof m === 'object') {
      const out = { ...m };
      for (const k of ['tasks', 'plans', 'goals', 'forms']) if (Array.isArray(out[k])) { cleared['mkt_' + k] = out[k].length; out[k] = []; }
      writeKey('v2Mkt', out, by);
    }
    // Danh sách Sales: chỉ còn tài khoản Sales thật
    writeKey('sales', ['Tất cả Sales', ...realSalesNames], by);
    writeKey('g32RealData', { since: new Date().toISOString(), by: user?.name || by }, by);
    audit(by, 'system', 'reset-sample', '', JSON.stringify(cleared));
    return { rev: currentRev(), cleared };
  });
}

// Dọn chứng từ "mồ côi" còn sót sau lần xoá dữ liệu mẫu ở bản cũ: phiếu thu / chi hoa hồng / dự án / việc
// trỏ tới hợp đồng, cơ hội, Lead không còn tồn tại. Không động tới dữ liệu còn liên kết hợp lệ.
export function cleanOrphans(user) {
  return tx(() => {
    const by = user?.username || 'admin';
    const ids = k => new Set((getKey(k) || []).map(x => String(x.id)));
    const contracts = ids('contracts'), deals = ids('deals'), leads = ids('leads'), projects0 = getKey('projects') || [];
    const removed = {};
    const keep = (key, fn) => { const cur = getKey(key); if (!Array.isArray(cur)) return; const next = cur.filter(fn); removed[key] = cur.length - next.length; if (removed[key]) writeKey(key, next, by); };
    // V5.11: KHÔNG xoá chứng từ tài chính (phiếu thu, chi hoa hồng) – chỉ đếm để Admin hồ sơ xử lý thủ công
    const kept = { receipts: (getKey('receipts') || []).filter(r => !contracts.has(String(r.contractId))).length, commissionPayouts: (getKey('commissionPayouts') || []).filter(p => p.contractId && !contracts.has(String(p.contractId))).length };
    keep('projects', p => (!p.dealId || deals.has(String(p.dealId))) && (!p.contractId || contracts.has(String(p.contractId))));
    keep('pmEpics', e => ids('projects').has(String(e.projectId)));
    keep('pmTasks', t => ids('projects').has(String(t.projectId || '')) || ids('pmEpics').has(String(t.epicId || '')));
    const projects = ids('projects'), receipts = ids('receipts');
    const ref = { lead: leads, deal: deals, contract: contracts, project: projects, receipt: receipts };
    keep('tasks', t => !ref[t.refType] || !t.refId || ref[t.refType].has(String(t.refId)));
    audit(by, 'system', 'clean-orphans', '', JSON.stringify({ removed, kept }));
    return { rev: currentRev(), removed, kept };
  });
}
