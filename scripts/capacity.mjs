// Goku CRM · Báo cáo dung lượng & dự báo khi nào đầy (chạy trên VPS):  npm run capacity
// Chỉ ĐỌC dữ liệu, không sửa gì. Nên chạy hằng tháng hoặc đặt cron gửi kết quả.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../server/config.js';

const DB = path.join(config.dataDir, 'goku-crm.sqlite');
const db = new DatabaseSync(DB, { readOnly: true });
const LIMIT = 8 * 1024 * 1024; // giới hạn khoá lưu dạng khối (server/state.js MAX_VALUE_BYTES)
const ITEM_LIMIT = Number(process.env.MAX_ITEM_BYTES) || 1024 * 1024; // V4.7: mỗi bản ghi (MAX_ITEM_BYTES)
const MAX_ITEMS = Number(process.env.MAX_ITEMS_PER_KEY) || 200000; // V4.7: số bản ghi mỗi danh sách
const MB = b => (b / 1048576).toFixed(1) + ' MB';
const dirSize = d => { let s = 0, recent = 0; if (!fs.existsSync(d)) return { s, recent }; for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { const x = dirSize(p); s += x.s; recent += x.recent; } else { const st = fs.statSync(p); s += st.size; if (Date.now() - st.mtimeMs < 30 * 864e5) recent += st.size; } } return { s, recent }; };
const fileSize = f => fs.existsSync(f) ? fs.statSync(f).size : 0;
const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
const hasItems = (() => { try { db.prepare('SELECT 1 FROM kv_items LIMIT 1').all(); return true; } catch { return false; } })();
const itemCol = (() => { try { return db.prepare('PRAGMA table_info(kv)').all().some(c => c.name === 'items'); } catch { return false; } })();

console.log('GOKU CRM · DUNG LƯỢNG ' + new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + '\n');
const out = [];
if (hasItems) {
  // V4.7: danh sách lưu theo bản ghi – không còn giới hạn 8 MB/phân hệ; giới hạn là số bản ghi và kích thước 1 bản ghi
  console.log(`1) Danh sách lưu theo bản ghi (V4.7 · tối đa ${MAX_ITEMS.toLocaleString('vi-VN')} bản ghi/danh sách, ${MB(ITEM_LIMIT)}/bản ghi)`);
  const rows = db.prepare(`SELECT key, COUNT(*) n, SUM(length(value)) len, MAX(length(value)) maxLen,
      SUM(CASE WHEN substr(COALESCE(json_extract(value,'$.created'), json_extract(value,'$.createdAt'), json_extract(value,'$.date'), ''),1,10) >= ? THEN 1 ELSE 0 END) recentN
    FROM kv_items WHERE deleted=0 GROUP BY key ORDER BY len DESC`).all(since);
  const tomb = Object.fromEntries(db.prepare('SELECT key, COUNT(*) n FROM kv_items WHERE deleted=1 GROUP BY key').all().map(r => [r.key, r.n]));
  for (const r of rows) {
    const monthsLeft = r.recentN > 0 ? (MAX_ITEMS - r.n) / r.recentN : Infinity;
    out.push({ key: r.key, n: r.n, len: r.len, pct: r.n / MAX_ITEMS * 100, recentN: r.recentN, monthsLeft });
    if (r.len < 50000 && r.n < 500) continue;
    console.log(`   ${r.key.padEnd(16)} ${String(r.n).padStart(7)} bản ghi  ${MB(r.len).padStart(9)}  lớn nhất ${(r.maxLen / 1024).toFixed(0).padStart(5)} KB${r.maxLen > ITEM_LIMIT * 0.7 ? ' ⚠' : ''}  +${r.recentN}/30 ngày  → ${isFinite(monthsLeft) ? (monthsLeft <= 0 ? 'ĐÃ ĐẦY' : (monthsLeft > 120 ? '> 10 năm' : '≈ ' + monthsLeft.toFixed(0) + ' tháng') + ' nữa chạm giới hạn số bản ghi') : 'chưa đủ dữ liệu ngày tạo'}${tomb[r.key] ? `  (${tomb[r.key]} bản ghi đã xoá giữ để đồng bộ)` : ''}`);
  }
  if (!rows.length) console.log('   (chưa có danh sách nào)');
}
console.log((hasItems ? '\n1b' : '1') + ') Khoá lưu dạng khối (mỗi khoá tối đa 8 MB – chạm mức này là KHÔNG LƯU THÊM ĐƯỢC)');
const blobs = db.prepare(`SELECT key, value FROM kv${itemCol ? ' WHERE items=0' : ''}`).all();
const outBlob = [];
for (const r of blobs) {
  const len = r.value.length; if (len < 50000) continue;
  let v; try { v = JSON.parse(r.value); } catch { continue; }
  const arr = Array.isArray(v) ? v : null;
  const dates = arr ? arr.map(x => String(x?.created || x?.createdAt || x?.date || '').slice(0, 10)).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)) : [];
  const recentN = dates.filter(d => d >= since).length, avg = arr && arr.length ? len / arr.length : 0;
  const perMonth = recentN * avg, monthsLeft = perMonth > 0 ? (LIMIT - len) / perMonth : Infinity;
  const x = { key: r.key, n: arr ? arr.length : 1, len, pct: len / LIMIT * 100, recentN, monthsLeft, blob: true };
  out.push(x); outBlob.push(x);
}
outBlob.sort((a, b) => b.pct - a.pct).forEach(x => console.log(`   ${x.key.padEnd(16)} ${String(x.n).padStart(6)} bản ghi  ${MB(x.len).padStart(9)}  ${x.pct.toFixed(0).padStart(3)}% giới hạn  +${x.recentN}/30 ngày  → ${isFinite(x.monthsLeft) ? (x.monthsLeft <= 0 ? 'ĐÃ ĐẦY' : '≈ ' + x.monthsLeft.toFixed(1) + ' tháng nữa đầy') : 'chưa đủ dữ liệu ngày tạo'}${x.pct > 70 ? '  ⚠' : ''}`));
if (!outBlob.length) console.log('   (không có khoá dạng khối nào lớn hơn 50 KB)');
out.sort((a, b) => a.monthsLeft - b.monthsLeft);

console.log('\n2) Ổ đĩa');
const dbSize = fileSize(DB) + fileSize(DB + '-wal');
const up = dirSize(path.join(config.dataDir, 'uploads')), bk = dirSize(path.join(config.dataDir, 'backups'));
for (const d of ['avatars', 'chat-avatars']) { const x = dirSize(path.join(config.dataDir, d)); up.s += x.s; up.recent += x.recent; } // V4.9: ảnh đại diện, ảnh nhóm chat
const total = dbSize + up.s + bk.s;
console.log(`   CSDL ${MB(dbSize)} · Tệp đính kèm ${MB(up.s)} (+${MB(up.recent)} trong 30 ngày) · Bản sao lưu ${MB(bk.s)}`);
let free = null;
try { const s = fs.statfsSync(config.dataDir); free = s.bavail * s.bsize; console.log(`   Ổ đĩa còn trống: ${(free / 1073741824).toFixed(1)} GB / ${(s.blocks * s.bsize / 1073741824).toFixed(1)} GB`); } catch {}
// tăng trưởng ước tính: tệp mới 30 ngày + CSDL (theo phân hệ) × (1 + 30 bản sao lưu giữ lại)
const dbGrowth = out.reduce((s, x) => s + x.recentN * x.len / Math.max(1, x.n), 0) * 1.8; // ×1.8: bảng phụ (thông báo, nhật ký, Zalo, AI)
const monthly = up.recent + dbGrowth + dbGrowth * Math.min(30, Math.max(1, fs.existsSync(path.join(config.dataDir, 'backups')) ? fs.readdirSync(path.join(config.dataDir, 'backups')).length : 1)) / 2;
console.log(`   Tăng ước tính: ~${MB(monthly)}/tháng (gồm tệp mới, CSDL, bản sao lưu)`);
if (free != null && monthly > 0) console.log(`   → Ổ đĩa đầy sau khoảng ${(free / monthly / 12).toFixed(1)} năm (nếu nhịp sử dụng giữ như 30 ngày qua)`);

console.log('\n3) Bảng phụ');
for (const t of ['audit', 'notifications', 'zalo_events', 'zalo_messages', 'chat_messages', 'chat_channels', 'ai_usage', 'hunt_news', 'hunt_projects', 'hunt_signals', 'files']) {
  try { console.log(`   ${t.padEnd(14)} ${String(db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n).padStart(8)} dòng`); } catch {}
}
const worst = out[0];
console.log('\nKẾT LUẬN: ' + (worst && worst.monthsLeft < 6 ? `⚠ "${worst.key}" sẽ chạm giới hạn trong ~${Math.max(0, worst.monthsLeft).toFixed(1)} tháng – ${worst.blob ? (hasItems ? 'khoá này còn lưu dạng khối (id trùng?) – kiểm tra dữ liệu' : 'cần nâng cấp cách lưu (V4.7)') : 'cần lưu trữ bớt dữ liệu cũ'}.` : 'Chưa có phân hệ nào sắp chạm giới hạn trong 6 tháng tới.'));
