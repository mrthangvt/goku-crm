// Goku CRM V5.4 · Đọc / ghi tệp .zip tối giản bằng zlib có sẵn của Node (không thêm thư viện).
// - Ghi: nén deflate, mở được bằng unzip / Windows / macOS.
// - Đọc: chỉ nhận kiểu lưu thẳng (0) hoặc deflate (8); từ chối mã hoá, ZIP64, tệp quá lớn (chống "zip bomb"),
//   tên tệp tuyệt đối / có ".." / "\" (chống zip-slip). Không bao giờ tự ghi ra đĩa – bên gọi quyết định đường dẫn.
import zlib from 'node:zlib';

const MAX_TOTAL = 300 * 1024 * 1024; // tổng dung lượng giải nén tối đa
const dosTime = d => ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff;
const dosDate = d => (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff;

// entries: [{ name, data: Buffer }]
export function writeZip(entries, when = new Date()) {
  const locals = [], centrals = []; let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8'), raw = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data);
    const crc = zlib.crc32(raw), comp = zlib.deflateRawSync(raw, { level: 9 });
    const useStore = comp.length >= raw.length, body = useStore ? raw : comp, method = useStore ? 0 : 8;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(dosTime(when), 10); lh.writeUInt16LE(dosDate(when), 12); lh.writeUInt32LE(crc >>> 0, 14);
    lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(0x0314, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(method, 10);
    ch.writeUInt16LE(dosTime(when), 12); ch.writeUInt16LE(dosDate(when), 14); ch.writeUInt32LE(crc >>> 0, 16);
    ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(((0o100644) << 16) >>> 0, 38); ch.writeUInt32LE(offset, 42);
    locals.push(lh, name, body); centrals.push(ch, name);
    offset += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const bad = msg => Object.assign(new Error('Gói zip không hợp lệ: ' + msg), { code: 'EZIP' });

// → [{ name, data }] (thư mục bị bỏ qua)
export function readZip(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw bad('tệp quá nhỏ');
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw bad('không tìm thấy mục lục');
  const count = buf.readUInt16LE(eocd + 10), cdSize = buf.readUInt32LE(eocd + 12), cdOff = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdOff === 0xffffffff || cdOff + cdSize > buf.length) throw bad('ZIP64 / mục lục hỏng');
  const out = [], names = new Set(); let p = cdOff, total = 0;
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw bad('mục lục hỏng');
    const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const attr = buf.readUInt32LE(p + 38), loff = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    p += 46 + nlen + xlen + clen;
    if (flags & 0x1) throw bad('tệp bị mã hoá: ' + name);
    if (name.endsWith('/')) continue;
    if (((attr >>> 16) & 0o170000) === 0o120000) throw bad('không nhận liên kết tượng trưng (symlink): ' + name);
    if (!name || name.includes('\\') || name.includes('\0') || name.startsWith('/') || /^[a-zA-Z]:/.test(name) || name.split('/').some(s => s === '..' || s === '.' || s === '')) throw bad('đường dẫn nguy hiểm: ' + name);
    if (names.has(name)) throw bad('trùng tên: ' + name); names.add(name);
    if (method !== 0 && method !== 8) throw bad('kiểu nén không hỗ trợ: ' + name);
    total += usize; if (total > MAX_TOTAL) throw bad('dung lượng giải nén quá lớn');
    if (buf.readUInt32LE(loff) !== 0x04034b50) throw bad('đầu tệp hỏng: ' + name);
    const start = loff + 30 + buf.readUInt16LE(loff + 26) + buf.readUInt16LE(loff + 28);
    const body = buf.slice(start, start + csize);
    const data = method === 0 ? Buffer.from(body) : zlib.inflateRawSync(body, { maxOutputLength: Math.max(usize, 1) });
    if (data.length !== usize || (zlib.crc32(data) >>> 0) !== (crc >>> 0)) throw bad('sai CRC: ' + name);
    out.push({ name, data });
  }
  return out;
}
