// Sao lưu CSDL: npm run backup  → data/backups/goku-crm-YYYY-MM-DD-HHmm.sqlite (giữ 30 bản gần nhất)
// V4.7: npm run backup -- --v46 → tạo thêm bản tương thích V4.6 (gộp dữ liệu lưu theo bản ghi về dạng khối)
//       để quay lại bản cũ mà KHÔNG mất dữ liệu nhập sau khi nâng cấp. Xem hướng dẫn in ra khi chạy.
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { config } from '../server/config.js';
import { db } from '../server/db.js';
const dir = path.join(config.dataDir, 'backups');
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 16).replace('T', '-').replace(':', '');
const file = path.join(dir, `goku-crm-${stamp}.sqlite`);
db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
const all = fs.readdirSync(dir).filter(f => f.startsWith('goku-crm-') && f.endsWith('.sqlite')).sort();
for (const f of all.slice(0, Math.max(0, all.length - 30))) fs.rmSync(path.join(dir, f));
console.log('Đã sao lưu:', file);

if (process.argv.includes('--v46')) {
  const out = path.join(dir, `v46-tuong-thich-${stamp}.sqlite`);
  db.exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`);
  const c = new DatabaseSync(out);
  const hasCol = c.prepare('PRAGMA table_info(kv)').all().some(x => x.name === 'items');
  let n = 0;
  if (hasCol) {
    c.exec('BEGIN');
    try {
      const vals = c.prepare('SELECT value FROM kv_items WHERE key=? AND deleted=0 ORDER BY ord');
      for (const { key } of c.prepare('SELECT key FROM kv WHERE items=1').all()) {
        const json = '[' + vals.all(key).map(r => r.value).join(',') + ']';
        JSON.parse(json); // kiểm tra hợp lệ
        c.prepare('UPDATE kv SET value=?, items=0 WHERE key=?').run(json, key); n++;
      }
      c.exec('DELETE FROM kv_items');
      c.prepare("DELETE FROM meta WHERE k='storage_v47'").run();
      c.exec('COMMIT');
    } catch (e) { c.exec('ROLLBACK'); c.close(); fs.rmSync(out, { force: true }); console.error('Lỗi tạo bản V4.6:', e.message); process.exit(1); }
  }
  c.close();
  console.log(`Bản tương thích V4.6 (${n} danh sách gộp về dạng khối): ${out}`);
  console.log('Quay lại V4.6: dừng máy chủ → thay data/goku-crm.sqlite bằng file trên (xoá goku-crm.sqlite-wal / -shm) → chạy mã V4.6.');
  console.log('Lưu ý: V4.6 chỉ GHI được danh sách ≤ 8 MB. Chạy lại V4.7 trên file này sẽ tự chuyển đổi lại.');
}
