/* Goku CRM V5.5 · Mẫu báo giá do công ty tải lên (.xlsx có ô giữ chỗ {{...}})
   Dùng chung cho trình duyệt và Node (kiểm thử) – không phụ thuộc thư viện ngoài:
   - đọc / ghi ZIP (giải nén bằng DecompressionStream có sẵn trong trình duyệt và Node ≥ 18)
   - kiểm tra tệp (đúng .xlsx, ≤ 2 MB, không macro, không mã hoá), liệt kê ô giữ chỗ, báo ô giữ chỗ lạ
   - điền dữ liệu bằng cách sửa trực tiếp XML của mẫu → giữ nguyên định dạng, logo, ô gộp, độ rộng cột…
     Dòng có {{#items}} được nhân bản theo số hạng mục; các hàng phía dưới, ô gộp, công thức, vùng in,
     định dạng có điều kiện, kiểm tra dữ liệu và hình ảnh phía dưới được dời xuống tương ứng.
   - tạo "mẫu trắng có sẵn ô giữ chỗ" để người dùng làm theo. */
(function (root, factory) {
  var api = factory();
  if (root) root.GokuQuoteTemplate = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  var MAX_BYTES = 2 * 1024 * 1024;            // mẫu tải lên tối đa 2 MB
  var MAX_UNZIPPED = 40 * 1024 * 1024;        // chống "bom ZIP"
  var MAX_ITEMS = 500;
  var enc = new TextEncoder(), dec = new TextDecoder();

  // ---------------------------------------------------------------- danh mục ô giữ chỗ
  var FIELDS = {
    ma_bao_gia: 'Mã báo giá (mã Cơ hội)', ngay: 'Ngày lập (dd/mm/yyyy)', khach_hang: 'Khách hàng / Chủ đầu tư', du_an: 'Tên dự án',
    dia_diem: 'Địa điểm / địa bàn', sales: 'Sales phụ trách', brief: 'Brief / phạm vi công việc', pham_vi: 'Như brief',
    nhom_dich_vu: 'Các nhóm dịch vụ có trong báo giá', so_hang_muc: 'Số hạng mục (số)', so_dong_cho_gia: 'Số dòng chưa có đơn giá (số)',
    tong_truoc_vat: 'Tổng trước VAT (số)', vat: 'Tổng tiền VAT (số)', tong_vat: 'Như vat', tong_sau_vat: 'Tổng sau VAT (số)',
    tong_bang_chu: 'Tổng sau VAT bằng chữ',
    // V5.15: lấy theo cơ hội & người phụ trách
    dich_vu: 'Dịch vụ của cơ hội (vd: Tour 360, Phim 3D)', sales_sdt: 'Số điện thoại Sales phụ trách', sales_email: 'Email Sales phụ trách',
    sales_chuc_danh: 'Chức danh Sales phụ trách', nguoi_lien_he: 'Người liên hệ phía khách'
  };
  // V5.15: tên ô giữ chỗ viết khác (có dấu, tiếng Anh, tên quen dùng) → tên chuẩn. So khớp không phân biệt hoa thường / dấu / khoảng trắng.
  var ALIAS = {};
  [['khach_hang', 'ten_khach_hang khach customer client chu_dau_tu cdt ten_cdt kinh_gui cong_ty ten_cong_ty don_vi customer_name'],
    ['du_an', 'ten_du_an project project_name ten_co_hoi co_hoi cong_trinh'],
    ['ma_bao_gia', 'quote so_bao_gia quote_no ma_quote so_bg ma_bg quotation_no'],
    ['ngay', 'ngay_bao_gia ngay_lap date'], ['dia_diem', 'dia_chi location vi_tri'],
    ['sales', 'kinh_doanh ten_kinh_doanh nhan_vien_kinh_doanh nv_kinh_doanh nvkd ten_sales sale sales_name nguoi_phu_trach phu_trach nguoi_lap nguoi_bao_gia nguoi_tao'],
    ['dich_vu', 'ten_dich_vu service services loai_dich_vu hang_muc_dich_vu cac_dich_vu'],
    ['sales_sdt', 'sdt_sales sdt_kinh_doanh dien_thoai_sales sales_phone sdt_nguoi_phu_trach'], ['sales_email', 'email_sales email_kinh_doanh'],
    ['sales_chuc_danh', 'chuc_danh chuc_vu_sales sales_title'], ['nguoi_lien_he', 'lien_he contact nguoi_nhan'],
    ['tong_sau_vat', 'tong_cong tong_thanh_toan total'], ['tong_truoc_vat', 'subtotal'], ['tong_bang_chu', 'bang_chu']
  ].forEach(function (x) { x[1].split(' ').forEach(function (k) { ALIAS[k] = x[0]; }); });
  function fold(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase(); }
  function canon(n) {
    n = String(n || ''); var pre = /^[#\/]/.test(n) ? n.charAt(0) : '';
    var k = fold(n.slice(pre.length)).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    return pre + (ALIAS[k] || k);
  }
  var ITEM_FIELDS = {
    stt: 'Số thứ tự (số)', nhom: 'Nhóm dịch vụ', ma: 'Mã hạng mục', hang_muc: 'Tên hạng mục', mo_ta: 'Mô tả / bàn giao', dvt: 'Đơn vị tính',
    so_luong: 'Số lượng (số)', don_gia: 'Đơn giá trước VAT (số, trống nếu chờ giá)', thanh_tien: 'Thành tiền trước VAT (số)',
    vat_pct: 'Thuế suất dạng chữ: 8% / 10% / 0% / KCT', vat_rate: 'Thuế suất dạng số: 0,08 (KCT = 0)', tien_vat: 'Tiền VAT của dòng (số)', sau_vat: 'Thành tiền sau VAT (số)'
  };
  var MARKERS = { '#items': 'Đánh dấu dòng hạng mục (đặt ở 1 ô bất kỳ trong dòng)', '/items': 'Không bắt buộc' };
  var PH = /\{\{\s*([#\/]?[A-Za-z_\u00C0-\u1EF9][A-Za-z0-9_ .\-\u00C0-\u1EF9]*?)\s*\}\}/g;
  var known = function (n) { n = canon(n); return Object.prototype.hasOwnProperty.call(FIELDS, n) || Object.prototype.hasOwnProperty.call(ITEM_FIELDS, n) || Object.prototype.hasOwnProperty.call(MARKERS, n); };
  var fail = function (msg) { var e = new Error(msg); e.userMessage = true; return e; };

  // ---------------------------------------------------------------- tiện ích XML
  function unescXml(s) {
    return String(s).replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, function (m, k) {
      if (k === 'lt') return '<'; if (k === 'gt') return '>'; if (k === 'amp') return '&'; if (k === 'quot') return '"'; if (k === 'apos') return "'";
      var n = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      try { return String.fromCodePoint(n); } catch (e) { return ''; }
    });
  }
  // chuỗi trong ô (ST_Xstring): thêm giải mã _xHHHH_
  function unesc(s) { return unescXml(s).replace(/_x([0-9A-Fa-f]{4})_/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); }); }
  function escXml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]; }); }
  // ký tự không hợp lệ trong XML 1.0 bị bỏ; chuỗi dạng _x0041_ được bảo vệ để Excel không hiểu nhầm
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
      .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '$1')
      .replace(/_(x[0-9A-Fa-f]{4}_)/g, '_x005F_$1')
      .replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]; });
  }
  function getAttr(tag, name) { var m = new RegExp('\\s' + name + '="([^"]*)"').exec(tag); return m ? m[1] : null; }
  function setAttr(tag, name, value) {
    var re = new RegExp('\\s' + name + '="[^"]*"');
    if (value === null || value === undefined) return tag.replace(re, '');
    if (re.test(tag)) return tag.replace(re, ' ' + name + '="' + value + '"');
    return tag.replace(/^(<[^\s>\/]+)/, '$1 ' + name + '="' + value + '"');
  }
  var colNum = function (c) { var n = 0; for (var i = 0; i < c.length; i++) n = n * 26 + (c.charCodeAt(i) - 64); return n; };
  var colName = function (n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  function splitRef(ref) { var m = /^(\$?)([A-Z]{1,3})(\$?)(\d+)$/.exec(ref); return m ? { cAbs: m[1], col: m[2], rAbs: m[3], row: +m[4] } : null; }

  // ---------------------------------------------------------------- ZIP
  var u16 = function (v, o) { return v.getUint16(o, true); }, u32 = function (v, o) { return v.getUint32(o, true); };
  async function inflate(raw) {
    if (typeof DecompressionStream === 'undefined') throw fail('Trình duyệt chưa hỗ trợ giải nén tệp Excel – hãy dùng Chrome / Edge / Safari bản mới.');
    var stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function deflate(data) {
    if (typeof CompressionStream === 'undefined') return null;
    try { var s = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw')); return new Uint8Array(await new Response(s).arrayBuffer()); } catch (e) { return null; }
  }
  function toBytes(x) {
    if (x instanceof Uint8Array) return x;
    if (x && x.buffer instanceof ArrayBuffer && typeof x.byteLength === 'number') return new Uint8Array(x.buffer, x.byteOffset || 0, x.byteLength);
    if (x instanceof ArrayBuffer) return new Uint8Array(x);
    if (typeof x === 'string') { var bin = atob(x), b = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b; }
    throw fail('Dữ liệu tệp mẫu không hợp lệ.');
  }
  async function unzip(input) {
    var bytes = toBytes(input);
    if (bytes.length >= 4 && bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0) throw fail('Tệp là định dạng Excel cũ (.xls) hoặc đã đặt mật khẩu. Hãy mở bằng Excel và "Lưu thành" .xlsx (không đặt mật khẩu).');
    if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4B || bytes[2] !== 0x03 || bytes[3] !== 0x04) throw fail('Tệp không phải Excel .xlsx (sai chữ ký ZIP).');
    var v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), e = -1;
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) if (u32(v, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw fail('Tệp .xlsx bị hỏng (không đọc được danh mục ZIP).');
    var n = u16(v, e + 10), off = u32(v, e + 16), files = [], total = 0;
    for (var k = 0; k < n; k++) {
      if (off + 46 > bytes.length || u32(v, off) !== 0x02014b50) throw fail('Tệp .xlsx bị hỏng (danh mục ZIP sai).');
      var flags = u16(v, off + 8), method = u16(v, off + 10), comp = u32(v, off + 20), size = u32(v, off + 24), nameLen = u16(v, off + 28), extra = u16(v, off + 30), comment = u16(v, off + 32), loc = u32(v, off + 42);
      var name = dec.decode(bytes.subarray(off + 46, off + 46 + nameLen));
      if (flags & 1) throw fail('Tệp Excel đã bị mã hoá / đặt mật khẩu – hãy bỏ mật khẩu rồi tải lại.');
      total += size; if (total > MAX_UNZIPPED) throw fail('Tệp mẫu giải nén quá lớn (> 40 MB).');
      if (loc + 30 > bytes.length || u32(v, loc) !== 0x04034b50) throw fail('Tệp .xlsx bị hỏng (thiếu dữ liệu ' + name + ').');
      var pos = loc + 30 + u16(v, loc + 26) + u16(v, loc + 28), raw = bytes.subarray(pos, pos + comp), data;
      if (method === 0) data = raw.slice();
      else if (method === 8) data = await inflate(raw);
      else throw fail('Kiểu nén ZIP không hỗ trợ (' + method + ').');
      files.push({ name: name, data: data });
      off += 46 + nameLen + extra + comment;
    }
    return files;
  }
  var crcTable = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var j = 0; j < 8; j++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  async function zip(files) {
    var chunks = [], dirs = [], offset = 0, dirLen = 0;
    var wr = function (a, x, o, len) { for (var i = 0; i < len; i++) a[o + i] = (x >>> (8 * i)) & 255; };
    for (var f of files) {
      var name = enc.encode(f.name), data = toBytes(f.data), crc = crc32(data), packed = data.length > 256 ? await deflate(data) : null;
      var method = packed && packed.length < data.length ? 8 : 0, body = method === 8 ? packed : data;
      var head = new Uint8Array(30 + name.length);
      wr(head, 0x04034b50, 0, 4); wr(head, 20, 4, 2); wr(head, 0x0800, 6, 2); wr(head, method, 8, 2); wr(head, 0, 10, 4); wr(head, crc, 14, 4); wr(head, body.length, 18, 4); wr(head, data.length, 22, 4); wr(head, name.length, 26, 2); head.set(name, 30);
      chunks.push(head, body);
      var dir = new Uint8Array(46 + name.length);
      wr(dir, 0x02014b50, 0, 4); wr(dir, 20, 4, 2); wr(dir, 20, 6, 2); wr(dir, 0x0800, 8, 2); wr(dir, method, 10, 2); wr(dir, 0, 12, 4); wr(dir, crc, 16, 4); wr(dir, body.length, 20, 4); wr(dir, data.length, 24, 4); wr(dir, name.length, 28, 2); wr(dir, offset, 42, 4); dir.set(name, 46);
      dirs.push(dir); offset += head.length + body.length; dirLen += dir.length;
    }
    var end = new Uint8Array(22); wr(end, 0x06054b50, 0, 4); wr(end, files.length, 8, 2); wr(end, files.length, 10, 2); wr(end, dirLen, 12, 4); wr(end, offset, 16, 4);
    var all = chunks.concat(dirs, [end]), size = all.reduce(function (s, c) { return s + c.length; }, 0), out = new Uint8Array(size), p = 0;
    for (var c of all) { out.set(c, p); p += c.length; }
    return out;
  }

  // ---------------------------------------------------------------- cấu trúc workbook
  function fileMap(files) { var m = new Map(); files.forEach(function (f) { m.set(f.name.replace(/^\//, ''), f); }); return m; }
  var text = function (m, n) { var f = m.get(n); return f ? dec.decode(f.data) : null; };
  function relsOf(m, part) {
    var dir = part.replace(/[^\/]*$/, ''), base = part.slice(dir.length), xml = text(m, dir + '_rels/' + base + '.rels'), out = [];
    if (!xml) return out;
    var re = /<(?:\w+:)?Relationship\b[^>]*>/g, t;
    while ((t = re.exec(xml))) {
      var target = getAttr(t[0], 'Target') || '', mode = getAttr(t[0], 'TargetMode');
      if (mode === 'External') continue;
      var full = target.charAt(0) === '/' ? target.slice(1) : normPath(dir + target);
      out.push({ id: getAttr(t[0], 'Id'), type: getAttr(t[0], 'Type') || '', target: full });
    }
    return out;
  }
  function normPath(p) { var parts = [], segs = p.split('/'); for (var s of segs) { if (s === '..') parts.pop(); else if (s !== '.' && s !== '') parts.push(s); } return parts.join('/'); }
  function workbookInfo(m) {
    if (!m.has('[Content_Types].xml')) throw fail('Tệp không phải .xlsx hợp lệ (thiếu [Content_Types].xml).');
    var ct = text(m, '[Content_Types].xml');
    if (/macroEnabled|vbaProject/i.test(ct) || m.has('xl/vbaProject.bin')) throw fail('Mẫu có chứa macro (.xlsm) – vì an toàn chỉ nhận .xlsx không macro.');
    var rootRel = relsOf(m, '');
    var wbPath = (rootRel.find(function (r) { return /officeDocument$/.test(r.type); }) || {}).target || 'xl/workbook.xml';
    var wb = text(m, wbPath);
    if (!wb || !/<(\w+:)?workbook\b/.test(wb)) throw fail('Tệp .xlsx không có workbook (có thể là tệp Word / PowerPoint đổi đuôi).');
    var rels = relsOf(m, wbPath), sheets = [], re = /<(?:\w+:)?sheet\b[^>]*>/g, t;
    while ((t = re.exec(wb))) {
      var rid = (/\sr:id="([^"]*)"/.exec(t[0]) || /\s\w+:id="([^"]*)"/.exec(t[0]) || [])[1], rel = rels.find(function (r) { return r.id === rid; });
      if (rel && /worksheet$/.test(rel.type) && m.has(rel.target)) sheets.push({ name: unesc(getAttr(t[0], 'name') || ''), path: rel.target });
    }
    if (!sheets.length) throw fail('Mẫu không có trang tính (worksheet) nào.');
    var ssRel = rels.find(function (r) { return /sharedStrings$/.test(r.type); });
    return { wbPath: wbPath, wb: wb, rels: rels, sheets: sheets, ssPath: ssRel ? ssRel.target : null };
  }
  function sharedStrings(xml) {
    if (!xml) return [];
    var out = [], re = /<(\w+:)?si\b[^>]*>([\s\S]*?)<\/\1?si>|<(\w+:)?si\s*\/>/g, m;
    while ((m = re.exec(xml))) {
      var inner = (m[2] || '').replace(/<(\w+:)?rPh\b[\s\S]*?<\/\1?rPh>/g, ''), s = '', tr = /<(\w+:)?t\b[^>]*>([\s\S]*?)<\/\1?t>/g, t;
      while ((t = tr.exec(inner))) s += unesc(t[2]);
      out.push(s);
    }
    return out;
  }

  // ---------------------------------------------------------------- đọc trang tính
  function prefixOf(xml) { var m = /<(\w+:)?worksheet[\s>]/.exec(xml); return m && m[1] ? m[1] : ''; }
  function rowsOf(xml, P) {
    var open = new RegExp('<' + P + 'sheetData\\b[^>]*?(\\/>|>)'), o = open.exec(xml);
    if (!o) return null;
    var start = o.index + o[0].length, endTag = '</' + P + 'sheetData>', end = o[1] === '/>' ? start : xml.indexOf(endTag, start);
    if (end < 0) throw fail('Trang tính bị hỏng (thiếu </sheetData>).');
    var body = xml.slice(start, end), rows = [], re = new RegExp('<' + P + 'row\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/' + P + 'row>)', 'g'), m;
    while ((m = re.exec(body))) {
      var r = +getAttr(m[0], 'r') || (rows.length ? rows[rows.length - 1].r + 1 : 1);
      var cells = [], cre = new RegExp('<' + P + 'c\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/' + P + 'c>)', 'g'), c, colIdx = 0;
      var inner = m[2] || '';
      while ((c = cre.exec(inner))) {
        var tag = '<' + P + 'c' + c[1] + '>', ref = getAttr(tag, 'r');
        colIdx = ref ? colNum(splitRef(ref).col) : colIdx + 1;
        cells.push({ tag: tag, inner: c[2] || '', col: colIdx });
      }
      rows.push({ r: r, tag: '<' + P + 'row' + m[1].replace(/\/$/, '') + '>', cells: cells });
    }
    return { rows: rows, start: o.index, end: o[1] === '/>' ? start : end + endTag.length, P: P };
  }
  function cellText(cell, P, shared) {
    var t = getAttr(cell.tag, 't');
    if (t === 's') { var v = new RegExp('<' + P + 'v>([^<]*)<\\/' + P + 'v>').exec(cell.inner); return v ? (shared[+v[1]] == null ? null : shared[+v[1]]) : null; }
    if (t === 'inlineStr') { var s = '', tr = /<(\w+:)?t\b[^>]*>([\s\S]*?)<\/\1?t>/g, x; while ((x = tr.exec(cell.inner))) s += unesc(x[2]); return s; }
    return null;
  }
  function names(str) { var out = [], m; PH.lastIndex = 0; while ((m = PH.exec(str))) out.push(canon(m[1])); return out; }

  // ---------------------------------------------------------------- dời tham chiếu
  // fn(row, absRow, role) → hàng mới; role: 'one' | 'start' | 'end'
  var REF = /(?<![A-Za-z0-9_.$'!\]])((?:'(?:[^']|'')+'|[A-Za-z_À-￿][A-Za-z0-9_.À-￿]*)!)?(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?::(\$?)([A-Z]{1,3})(\$?)(\d{1,7}))?(?![A-Za-z0-9_(])/g;
  function shiftFormula(f, sheetName, fn) {
    return String(f).split(/("(?:[^"]|"")*")/).map(function (part, i) {
      if (i % 2) return part; // chuỗi trong công thức
      return part.replace(REF, function (all, q, c1a, c1, r1a, r1, c2a, c2, r2a, r2) {
        if (q) { var nm = q.slice(0, -1); if (nm.charAt(0) === "'") nm = nm.slice(1, -1).replace(/''/g, "'"); if (nm !== sheetName) return all; }
        if (colNum(c1) > 16384 || (c2 && colNum(c2) > 16384)) return all;
        if (!c2) return (q || '') + c1a + c1 + r1a + fn(+r1, !!r1a, 'one');
        return (q || '') + c1a + c1 + r1a + fn(+r1, !!r1a, 'start') + ':' + c2a + c2 + r2a + fn(+r2, !!r2a, 'end');
      });
    }).join('');
  }
  function shiftRange(ref, T, d, expandSingle) {
    var p = ref.split(':'), a = splitRef(p[0].replace(/\$/g, '')), b = p[1] ? splitRef(p[1].replace(/\$/g, '')) : null;
    if (!a) return ref;
    if (!b) { if (a.row === T && expandSingle && d > 0) return a.col + T + ':' + a.col + (T + d); return a.col + (a.row > T ? a.row + d : a.row); }
    return a.col + (a.row > T ? a.row + d : a.row) + ':' + b.col + (b.row >= T ? b.row + d : b.row);
  }
  function shiftSqref(list, T, d) { return String(list).split(/\s+/).filter(Boolean).map(function (r) { return shiftRange(r, T, d, true); }).join(' '); }

  // ---------------------------------------------------------------- giá trị ô
  function fmtNum(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '';
    if (Number.isInteger(n)) return (n < 0 ? '-' : '') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return String(n).replace('.', ',');
  }
  function writeCell(cell, P, value) {
    var tag = setAttr(cell.tag, 't', null);
    if (value === null || value === undefined || value === '') return { tag: tag, inner: '' };
    if (typeof value === 'number') return isFinite(value) ? { tag: tag, inner: '<' + P + 'v>' + value + '</' + P + 'v>' } : { tag: tag, inner: '' };
    var s = String(value); if (s.length > 32000) s = s.slice(0, 32000) + '…';
    return { tag: setAttr(tag, 't', 'inlineStr'), inner: '<' + P + 'is><' + P + 't xml:space="preserve">' + esc(s) + '</' + P + 't></' + P + 'is>' };
  }
  function fillCell(cell, P, shared, lookup, report) {
    var txt = cellText(cell, P, shared);
    if (txt === null || txt.indexOf('{{') < 0) return cell;
    var stripped = txt.replace(/\{\{\s*[#\/]items\s*\}\}/g, '');
    PH.lastIndex = 0; var one = PH.exec(stripped), only = one && one[0].length === stripped.trim().length && stripped.trim() === one[0] ? one : null; PH.lastIndex = 0;
    if (only) { var w = writeCell(cell, P, lookup(canon(only[1]), report)); return { tag: w.tag, inner: w.inner, col: cell.col }; }
    if (!stripped.trim()) { var e = writeCell(cell, P, null); return { tag: e.tag, inner: '', col: cell.col }; }
    var out = stripped.replace(PH, function (m, n) { var v = lookup(canon(n), report); return typeof v === 'number' ? fmtNum(v) : (v == null ? '' : String(v)); });
    var w2 = writeCell(cell, P, out); return { tag: w2.tag, inner: w2.inner, col: cell.col };
  }
  function formulaOf(cell, P) { var m = new RegExp('<' + P + 'f\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/' + P + 'f>)').exec(cell.inner); return m ? { all: m[0], attrs: m[1], text: m[2] == null ? null : unescXml(m[2]) } : null; }
  // công thức: dời tham chiếu, bỏ giá trị lưu sẵn (Excel tính lại khi mở – fullCalcOnLoad)
  function fixFormula(cell, P, sheetName, fn, inClone) {
    var f = formulaOf(cell, P); if (!f) return cell;
    var tag = '<' + P + 'f' + f.attrs + '>', t = getAttr(tag, 't'), ref = getAttr(tag, 'ref'), node;
    if (inClone && t === 'shared') {
      if (f.text === null || f.text === '') node = '';
      else node = '<' + P + 'f>' + escXml(shiftFormula(f.text, sheetName, fn)) + '</' + P + 'f>';
    } else {
      if (ref) tag = setAttr(tag, 'ref', ref.split(':').map(function (x, i, arr) { var s = splitRef(x); return s ? s.cAbs + s.col + s.rAbs + fn(s.row, false, arr.length > 1 ? (i ? 'end' : 'start') : 'one') : x; }).join(':'));
      node = f.text === null ? tag.replace(/>$/, '/>') : tag + escXml(shiftFormula(f.text, sheetName, fn)) + '</' + P + 'f>';
    }
    return { tag: setAttr(cell.tag, 't', null), inner: node, col: cell.col };
  }

  // ---------------------------------------------------------------- V5.15: điền theo NHÃN (mẫu không có ô giữ chỗ)
  // Ô dạng "Khách hàng:" / "Kính gửi: ....." / "Dịch vụ: (mẫu)" / "Người phụ trách:" ở phần đầu báo giá (trên bảng hạng mục) được điền
  // tự động: có chữ sau dấu ":" → thay phần sau dấu ":"; không có → ghi vào ô kế bên phải (sau vùng gộp của ô nhãn).
  // Chỉ làm với trường mà mẫu CHƯA đặt ô giữ chỗ {{...}}; mỗi trường 1 lần (lần xuất hiện đầu tiên).
  var LABELS = {};
  [['khach_hang', 'kinh gui|khach hang|ten khach hang|chu dau tu|quy khach|quy khach hang|customer|client|to'],
    ['du_an', 'du an|ten du an|cong trinh|project'], ['dich_vu', 'dich vu|loai dich vu|hang muc dich vu|service|services'],
    ['sales', 'nguoi phu trach|phu trach|kinh doanh|nhan vien kinh doanh|nv kinh doanh|nvkd|sales|sale|nguoi lap|nguoi bao gia|sales phu trach|account manager'],
    ['ma_bao_gia', 'so bao gia|ma bao gia|so bg|ma bg|quote no|quotation no|ma quote'], ['ngay', 'ngay|ngay bao gia|ngay lap|date'],
    ['dia_diem', 'dia diem|vi tri|location'], ['nguoi_lien_he', 'nguoi lien he|attn|attention'],
    ['sales_sdt', 'sdt sales|dien thoai sales|sdt nguoi phu trach'], ['sales_email', 'email sales|email nguoi phu trach']
  ].forEach(function (x) { x[1].split('|').forEach(function (k) { LABELS[k] = x[0]; }); });
  var FILLER = /^[\s.…_\-–—]*$/;
  function labelFill(rows, P, shared, data, T, merges, used, report) {
    var done = {}, last = T ? T - 1 : 40;
    var isLabelText = function (t) { var i = t.search(/[:：]/); return i > 0 && !!LABELS[fold(t.slice(0, i)).replace(/\s+/g, ' ').trim()]; };
    var endOf = function (r, col) { var e = col; merges.forEach(function (m) { if (r >= m.r1 && r <= m.r2 && col >= m.c1 && col <= m.c2) e = Math.max(e, m.c2); }); return e; };
    rows.forEach(function (row) {
      if (row.r > last) return;
      for (var i = 0; i < row.cells.length; i++) {
        var c = row.cells[i]; if (formulaOf(c, P)) continue;
        var t = cellText(c, P, shared); if (!t || t.indexOf('{{') >= 0) continue;
        var k = t.search(/[:：]/); if (k <= 0 || k > 40) continue;
        var head = fold(t.slice(0, k)).replace(/\s+/g, ' ').trim(), field = LABELS[head];
        if (!field || used[field] || done[field]) continue;
        var val = data.fields[field]; if (val == null || val === '') continue;
        val = typeof val === 'number' ? fmtNum(val) : String(val);
        var rest = t.slice(k + 1);
        if (!FILLER.test(rest) && rest.trim().length <= 120) { var w = writeCell(c, P, t.slice(0, k + 1) + ' ' + val); row.cells[i] = { tag: w.tag, inner: w.inner, col: c.col }; done[field] = 1; continue; }
        var to = endOf(row.r, c.col) + 1, j = row.cells.findIndex(function (x) { return x.col >= to; }), nx = j >= 0 ? row.cells[j] : null;
        if (nx && nx.col === to) {
          var nt = cellText(nx, P, shared);
          if (formulaOf(nx, P) || (nt && (nt.indexOf('{{') >= 0 || isLabelText(nt) || nt.length > 120))) { var w2 = writeCell(c, P, t.slice(0, k + 1) + ' ' + val); row.cells[i] = { tag: w2.tag, inner: w2.inner, col: c.col }; }
          else { var w3 = writeCell(nx, P, val); row.cells[j] = { tag: w3.tag, inner: w3.inner, col: nx.col }; }
        } else {
          var w4 = writeCell({ tag: '<' + P + 'c>', inner: '' }, P, val), cell = { tag: w4.tag, inner: w4.inner, col: to };
          if (j >= 0) row.cells.splice(j, 0, cell); else row.cells.push(cell);
        }
        done[field] = 1;
      }
    });
    Object.keys(done).forEach(function (f) { report.labels.add(f); });
  }
  function mergesOf(xml, P) {
    var out = [], re = new RegExp('<' + P + 'mergeCell\\b[^>]*>', 'g'), m;
    while ((m = re.exec(xml))) { var p = (getAttr(m[0], 'ref') || '').split(':'), a = splitRef(p[0]), b = splitRef(p[1] || p[0]); if (a && b) out.push({ r1: a.row, r2: b.row, c1: colNum(a.col), c2: colNum(b.col) }); }
    return out;
  }

  // ---------------------------------------------------------------- điền 1 trang tính
  function fillSheet(xml, sheetName, shared, data, report, byLabel) {
    var P = prefixOf(xml), parsed = rowsOf(xml, P);
    if (!parsed) return { xml: xml, T: 0, d: 0 };
    var rows = parsed.rows, T = 0;
    for (var row of rows) { if (row.cells.some(function (c) { var t = cellText(c, P, shared); return t && /\{\{\s*#items\s*\}\}/.test(t); })) { T = row.r; break; } }
    if (byLabel) {
      var used = {}; rows.forEach(function (rw0) { rw0.cells.forEach(function (c) { var t = cellText(c, P, shared); if (t && t.indexOf('{{') >= 0) names(t).forEach(function (n) { used[n] = 1; }); }); });
      labelFill(rows, P, shared, data, T, mergesOf(xml.slice(parsed.end), P), used, report);
    }
    var items = (data.items || []).slice(0, MAX_ITEMS), count = T ? Math.max(1, items.length) : 0, d = T ? count - 1 : 0;
    var scalar = function (n, rep) {
      if (Object.prototype.hasOwnProperty.call(data.fields, n)) return data.fields[n];
      if (!known(n)) rep.unknown.add(n); else if (Object.prototype.hasOwnProperty.call(ITEM_FIELDS, n)) rep.outside.add(n);
      return '';
    };
    var ins = function (r, abs, role) { return role === 'end' ? (r >= T && T ? r + d : r) : (r > T && T ? r + d : r); };
    var out = [];
    var emitRow = function (row, newR, cells) {
      var tag = setAttr(row.tag, 'r', String(newR));
      if (!cells.length) return tag.replace(/>$/, '/>');
      return tag + cells.map(function (c) { var ref = colName(c.col) + newR; return setAttr(c.tag, 'r', ref) + c.inner + '</' + P + 'c>'; }).join('') + '</' + P + 'row>';
    };
    for (var rw of rows) {
      if (T && rw.r === T) {
        for (var k = 0; k < count; k++) {
          var it = items[k] || {}, kk = k;
          var look = function (n, rep) { if (Object.prototype.hasOwnProperty.call(it, n)) return it[n]; if (Object.prototype.hasOwnProperty.call(ITEM_FIELDS, n)) return ''; return scalar(n, rep); };
          var cloneFn = (function (kx) { return function (r, abs) { return (r > T ? r + d : r) + (abs ? 0 : kx); }; })(kk);
          var cells = rw.cells.map(function (c) { return fixFormula(fillCell(c, P, shared, look, report), P, sheetName, cloneFn, true); });
          out.push(emitRow(rw, T + k, cells));
        }
      } else {
        var cells2 = rw.cells.map(function (c) { return fixFormula(fillCell(c, P, shared, scalar, report), P, sheetName, ins, false); });
        out.push(emitRow(rw, rw.r > T && T ? rw.r + d : rw.r, cells2));
      }
    }
    var head = xml.slice(0, parsed.start), tail = xml.slice(parsed.end);
    var body = '<' + P + 'sheetData>' + out.join('') + '</' + P + 'sheetData>';
    if (T && d > 0) {
      head = head.replace(new RegExp('(<' + P + 'dimension\\b[^>]*\\sref=")([^"]*)(")'), function (m, a, ref, b) { return a + shiftRange(ref, T, d, false) + b; });
      // ô gộp: nằm gọn trong dòng mẫu → nhân bản; phía dưới → dời xuống
      tail = tail.replace(new RegExp('<' + P + 'mergeCells\\b[^>]*>([\\s\\S]*?)<\\/' + P + 'mergeCells>'), function (all, inner) {
        var list = [], re = new RegExp('<' + P + 'mergeCell\\b[^>]*>', 'g'), m;
        while ((m = re.exec(inner))) {
          var ref = getAttr(m[0], 'ref') || '', p = ref.split(':'), a = splitRef(p[0]), b = splitRef(p[1] || p[0]);
          if (!a || !b) { list.push(ref); continue; }
          if (a.row === T && b.row === T) { for (var k2 = 0; k2 < count; k2++) list.push(a.col + (T + k2) + ':' + b.col + (T + k2)); continue; }
          list.push(a.col + (a.row > T ? a.row + d : a.row) + ':' + b.col + (b.row > T ? b.row + d : b.row));
        }
        return '<' + P + 'mergeCells count="' + list.length + '">' + list.map(function (r) { return '<' + P + 'mergeCell ref="' + r + '"/>'; }).join('') + '</' + P + 'mergeCells>';
      });
      tail = tail.replace(/(<(?:\w+:)?(?:conditionalFormatting|dataValidation|protectedRange|ignoredError)\b[^>]*\ssqref=")([^"]*)(")/g, function (m, a, ref, b) { return a + shiftSqref(ref, T, d) + b; });
      tail = tail.replace(/(<(?:\w+:)?(?:hyperlink|autoFilter)\b[^>]*\sref=")([^"]*)(")/g, function (m, a, ref, b) { return a + shiftRange(ref, T, d, false) + b; });
      tail = tail.replace(new RegExp('<' + P + 'rowBreaks\\b[\\s\\S]*?<\\/' + P + 'rowBreaks>'), function (blk) { return blk.replace(/(<(?:\w+:)?brk\b[^>]*\sid=")(\d+)(")/g, function (m, a, id, b) { return a + (+id >= T ? +id + d : id) + b; }); });
    }
    return { xml: head + body + tail, T: T, d: d };
  }
  function shiftDrawing(xml, T, d) {
    // <xdr:from>/<xdr:to> … <xdr:row>chỉ số từ 0</xdr:row>
    return xml.replace(/(<(\w+:)?(from|to)>)([\s\S]*?)(<\/\2?\3>)/g, function (all, open, p, kind, inner, close) {
      return open + inner.replace(/(<(?:\w+:)?row>)(\d+)(<\/(?:\w+:)?row>)/, function (m, a, r, b) { return a + (+r + 1 > T ? +r + d : +r) + b; }) + close;
    });
  }

  // ---------------------------------------------------------------- API: kiểm tra mẫu
  async function inspect(input) {
    var bytes = toBytes(input);
    if (bytes.length > MAX_BYTES) throw fail('Tệp mẫu ' + (bytes.length / 1048576).toFixed(1) + ' MB – tối đa 2 MB. Hãy giảm kích thước ảnh / logo trong mẫu.');
    var files = await unzip(bytes), m = fileMap(files), info = workbookInfo(m), shared = sharedStrings(info.ssPath ? text(m, info.ssPath) : '');
    var found = new Set(), unknown = new Set(), itemRows = [], warnings = [], itemOutside = new Set();
    for (var sh of info.sheets) {
      var xml = text(m, sh.path), P = prefixOf(xml), parsed = rowsOf(xml, P); if (!parsed) continue;
      var itemRow = 0;
      for (var row of parsed.rows) {
        var rowNames = [];
        for (var c of row.cells) { var t = cellText(c, P, shared); if (t && t.indexOf('{{') >= 0) rowNames = rowNames.concat(names(t)); }
        if (rowNames.indexOf('#items') >= 0) { if (!itemRow) { itemRow = row.r; itemRows.push({ sheet: sh.name, row: row.r }); } else warnings.push('Trang "' + sh.name + '": có nhiều dòng {{#items}} – chỉ dòng ' + itemRow + ' được dùng.'); }
        for (var n of rowNames) {
          found.add(n); if (!known(n)) unknown.add(n);
          if (Object.prototype.hasOwnProperty.call(ITEM_FIELDS, n) && rowNames.indexOf('#items') < 0) itemOutside.add(n);
        }
      }
    }
    if (!found.size) warnings.push('Mẫu chưa có ô giữ chỗ {{...}} – CRM sẽ tự điền theo nhãn ở phần đầu báo giá ("Khách hàng:", "Dịch vụ:", "Người phụ trách:", "Ngày:", "Số báo giá:"…). Muốn chắc chắn vị trí, đặt ô giữ chỗ như "mẫu trắng".');
    if (!itemRows.length) warnings.push('Không có dòng {{#items}} – báo giá xuất ra sẽ không có bảng hạng mục.');
    if (itemOutside.size) warnings.push('Ô giữ chỗ của hạng mục nằm ngoài dòng {{#items}} sẽ để trống: ' + [...itemOutside].map(function (x) { return '{{' + x + '}}'; }).join(', ') + '.');
    if (unknown.size) warnings.push('Ô giữ chỗ lạ (sẽ để trống khi xuất): ' + [...unknown].map(function (x) { return '{{' + x + '}}'; }).join(', ') + '.');
    if (m.has('xl/calcChain.xml')) { /* sẽ được gỡ khi xuất để Excel dựng lại */ }
    return { ok: true, size: bytes.length, sheets: info.sheets.map(function (s) { return s.name; }), placeholders: [...found].filter(function (n) { return n.charAt(0) !== '#' && n.charAt(0) !== '/'; }).sort(), unknown: [...unknown].sort(), itemRows: itemRows, warnings: warnings };
  }

  // ---------------------------------------------------------------- API: điền mẫu
  async function fill(input, data) {
    var bytes = toBytes(input);
    var files = await unzip(bytes), m = fileMap(files), info = workbookInfo(m), shared = sharedStrings(info.ssPath ? text(m, info.ssPath) : '');
    data = data || {}; data.fields = data.fields || {}; data.items = data.items || [];
    var report = { unknown: new Set(), outside: new Set(), sheets: [], labels: new Set() }, shifts = [];
    for (var sh of info.sheets) {
      var r = fillSheet(text(m, sh.path), sh.name, shared, data, report, sh === info.sheets[0] && data.byLabel !== false);
      m.get(sh.path).data = enc.encode(r.xml);
      if (r.T && r.d) shifts.push({ sheet: sh, T: r.T, d: r.d });
      report.sheets.push({ name: sh.name, itemRow: r.T, rows: r.T ? r.d + 1 : 0 });
    }
    // hình ảnh / biểu đồ đặt bên dưới bảng hạng mục dời theo
    for (var s of shifts) {
      for (var rel of relsOf(m, s.sheet.path)) if (/\/drawing$/.test(rel.type) && m.has(rel.target)) m.get(rel.target).data = enc.encode(shiftDrawing(text(m, rel.target), s.T, s.d));
    }
    // workbook: vùng in / tên định nghĩa dời theo, yêu cầu Excel tính lại toàn bộ công thức khi mở, bỏ calcChain cũ
    var wb = info.wb;
    for (var s2 of shifts) {
      var sname = s2.sheet.name, T = s2.T, d = s2.d;
      wb = wb.replace(/(<(?:\w+:)?definedName\b[^>]*>)([\s\S]*?)(<\/(?:\w+:)?definedName>)/g, function (all, a, body, b) {
        return a + escXml(shiftFormula(unescXml(body), sname, function (r, abs, role) { return role === 'end' ? (r >= T ? r + d : r) : (r > T ? r + d : r); })) + b;
      });
    }
    if (/<(\w+:)?calcPr\b/.test(wb)) wb = wb.replace(/<((?:\w+:)?calcPr)\b([^>]*?)(\/?)>/, function (all, tagName, attrs, slash) { return setAttr('<' + tagName + attrs + '>', 'fullCalcOnLoad', '1').replace(/>$/, slash + '>'); });
    else {
      // thứ tự phần tử theo lược đồ: … sheets, functionGroups, externalReferences, definedNames, calcPr …
      var wp = (/<(\w+:)?workbook\b/.exec(wb) || [])[1] || '', calc = '<' + wp + 'calcPr fullCalcOnLoad="1"/>', done = false;
      ['definedNames', 'externalReferences', 'functionGroups', 'sheets'].forEach(function (t) {
        if (done) return; var close = '</' + wp + t + '>', at = wb.lastIndexOf(close);
        if (at >= 0) { wb = wb.slice(0, at + close.length) + calc + wb.slice(at + close.length); done = true; }
      });
    }
    m.get(info.wbPath).data = enc.encode(wb);
    var out = files.filter(function (f) { return f.name !== 'xl/calcChain.xml'; });
    if (out.length !== files.length) {
      var ct = m.get('[Content_Types].xml'); ct.data = enc.encode(dec.decode(ct.data).replace(/<(?:\w+:)?Override\b[^>]*PartName="\/xl\/calcChain\.xml"[^>]*\/>/g, ''));
      var rp = info.wbPath.replace(/[^\/]*$/, '') + '_rels/' + info.wbPath.replace(/^.*\//, '') + '.rels', rf = m.get(rp);
      if (rf) rf.data = enc.encode(dec.decode(rf.data).replace(/<(?:\w+:)?Relationship\b[^>]*Target="[^"]*calcChain\.xml"[^>]*\/>/g, ''));
    }
    var zipped = await zip(out);
    return { bytes: zipped, unknown: [...report.unknown].sort(), outside: [...report.outside].sort(), sheets: report.sheets, labels: [...report.labels].sort() };
  }

  // ---------------------------------------------------------------- dữ liệu báo giá → ô giữ chỗ (khớp cách tính trên màn hình)
  var D = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
  function three(n, full) {
    var h = Math.floor(n / 100), t = Math.floor(n % 100 / 10), u = n % 10, s = [];
    if (full || h) s.push(D[h] + ' trăm');
    if (t === 0) { if (u && (full || h)) s.push('linh'); }
    else s.push(t === 1 ? 'mười' : D[t] + ' mươi');
    if (u) s.push(u === 1 && t > 1 ? 'mốt' : u === 5 && t > 0 ? 'lăm' : u === 4 && t > 1 ? 'tư' : D[u]);
    return s.join(' ');
  }
  function below1e9(n, full) {
    var g = [Math.floor(n / 1e6), Math.floor(n / 1e3) % 1000, n % 1000], unit = [' triệu', ' nghìn', ''], out = [], started = full;
    for (var i = 0; i < 3; i++) { if (!g[i]) continue; out.push(three(g[i], started) + unit[i]); started = true; }
    return out.join(' ');
  }
  function wordsOf(n) {
    if (n >= 1e9) { var head = wordsOf(Math.floor(n / 1e9)) + ' tỷ', rest = n % 1e9; return rest ? head + ' ' + below1e9(rest, true) : head; }
    return below1e9(n, false);
  }
  function moneyWords(n) {
    n = Math.round(Number(n) || 0);
    var s = n === 0 ? 'không' : wordsOf(Math.abs(n));
    s = (n < 0 ? 'âm ' : '') + s + ' đồng';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  var hasPrice = function (p) { return p !== null && p !== '' && p !== undefined && isFinite(Number(p)); };
  // Giống totals() của 09-ratecard-vat.js / quote-flow.js: thành tiền = làm tròn(SL × đơn giá); VAT = KCT ? 0 : làm tròn(thành tiền × VAT/100)
  function quoteData(details, opts) {
    details = details || {}; opts = opts || {};
    var net = 0, vat = 0, missing = 0, groups = [];
    var items = (details.items || []).map(function (it, i) {
      var priced = hasPrice(it.price), qty = Math.max(0, Number(it.qty) || 0), price = priced ? Math.max(0, Number(it.price)) : null;
      var base = priced ? Math.round(qty * price) : null, vs = it.vat === null || it.vat === undefined ? '' : String(it.vat), kct = vs === 'KCT';
      var pct = kct ? 0 : (Number(vs) || 0), tax = priced ? (kct ? 0 : Math.round(base * pct / 100)) : null;
      if (priced) { net += base; vat += tax; } else missing++;
      if (it.group && groups.indexOf(it.group) < 0) groups.push(it.group);
      return {
        stt: i + 1, nhom: it.group || '', ma: it.sourceCode || it.code || '', hang_muc: it.name || '', mo_ta: it.description || it.details || '', dvt: it.unit || '',
        so_luong: qty, don_gia: price, thanh_tien: base, vat_pct: kct ? 'KCT' : vs === '' ? '' : pct + '%', vat_rate: kct ? 0 : pct / 100, tien_vat: tax, sau_vat: priced ? base + tax : null
      };
    });
    var now = opts.date instanceof Date ? opts.date : new Date(), dd = function (x) { return (x < 10 ? '0' : '') + x; };
    var fields = {
      ma_bao_gia: details.quote || '', ngay: dd(now.getDate()) + '/' + dd(now.getMonth() + 1) + '/' + now.getFullYear(), khach_hang: details.customer || '', du_an: details.project || '',
      dia_diem: details.location || '', sales: details.sales || '', brief: details.brief || '', pham_vi: details.brief || '', nhom_dich_vu: groups.join(', '),
      so_hang_muc: items.length, so_dong_cho_gia: missing, tong_truoc_vat: net, vat: vat, tong_vat: vat, tong_sau_vat: net + vat, tong_bang_chu: moneyWords(net + vat),
      dich_vu: details.services || groups.join(', '), sales_sdt: details.salesPhone || '', sales_email: details.salesEmail || '', sales_chuc_danh: details.salesTitle || '', nguoi_lien_he: details.contact || ''
    };
    return { fields: fields, items: items, totals: { net: net, vat: vat, total: net + vat, missing: missing } };
  }

  // ---------------------------------------------------------------- mẫu trắng có sẵn ô giữ chỗ
  function blankParts(opts) {
    opts = opts || {};
    var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0"/></numFmts>' +
      '<fonts count="6"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="16"/><color rgb="FF315BE8"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><i/><sz val="9"/><color rgb="FF5B6475"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FF315BE8"/><name val="Arial"/></font></fonts>' +
      '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF315BE8"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF3FF"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFC9D3E6"/></left><right style="thin"><color rgb="FFC9D3E6"/></right><top style="thin"><color rgb="FFC9D3E6"/></top><bottom style="thin"><color rgb="FFC9D3E6"/></bottom><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="12">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +                                                           // 0
      '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center"/></xf>' +             // 1 tiêu đề
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="top"/></xf>' +                // 2 nhãn
      '<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' + // 3 tiêu đề bảng
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' + // 4 chữ
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>' + // 5 số
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>' + // 6 giữa
      '<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>' + // 7 nhãn tổng
      '<xf numFmtId="164" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' + // 8 số tổng
      '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>' + // 9 ghi chú
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>' + // 10 chữ dài
      '<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/>' + // 11 tiêu đề phụ
      '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    var c = function (ref, v, s) { var st = s ? ' s="' + s + '"' : ''; if (v === null || v === undefined) return '<c r="' + ref + '"' + st + '/>'; if (typeof v === 'number') return '<c r="' + ref + '"' + st + '><v>' + v + '</v></c>'; return '<c r="' + ref + '"' + st + ' t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>'; };
    var row = function (r, cells, ht) { return '<row r="' + r + '"' + (ht ? ' ht="' + ht + '" customHeight="1"' : '') + '>' + cells.join('') + '</row>'; };
    var L = 'ABCDEFGHIJ'.split('');
    var info = function (r, l1, p1, l2, p2) { return row(r, [c('A' + r, l1, 2), c('B' + r, null, 2), c('C' + r, p1, 10), c('F' + r, l2, 2), c('G' + r, null, 2), c('H' + r, p2, 10)]); };
    var heads = ['STT', 'Hạng mục', 'Mô tả / bàn giao', 'ĐVT', 'SL', 'Đơn giá', 'Thành tiền', 'VAT', 'Tiền VAT', 'Sau VAT'];
    var itemPh = ['{{#items}}{{stt}}', '{{hang_muc}}', '{{mo_ta}}', '{{dvt}}', '{{so_luong}}', '{{don_gia}}', '{{thanh_tien}}', '{{vat_pct}}', '{{tien_vat}}', '{{sau_vat}}'], itemSt = [6, 4, 4, 6, 5, 5, 5, 6, 5, 5];
    var total = function (r, label, ph) { return row(r, L.slice(0, 9).map(function (x, i) { return c(x + r, i === 0 ? label : null, 7); }).concat([c('J' + r, ph, 8)])); };
    var sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<dimension ref="A1:J16"/><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>' +
      '<cols><col min="1" max="1" width="6" customWidth="1"/><col min="2" max="2" width="28" customWidth="1"/><col min="3" max="3" width="40" customWidth="1"/><col min="4" max="4" width="9" customWidth="1"/><col min="5" max="5" width="8" customWidth="1"/><col min="6" max="7" width="15" customWidth="1"/><col min="8" max="8" width="8" customWidth="1"/><col min="9" max="10" width="15" customWidth="1"/></cols><sheetData>' +
      row(1, [c('A1', opts.title || 'BÁO GIÁ DỊCH VỤ', 1)], 30) +
      info(2, 'Mã báo giá', '{{ma_bao_gia}}', 'Ngày lập', '{{ngay}}') +
      info(3, 'Khách hàng', '{{khach_hang}}', 'Dự án', '{{du_an}}') +
      info(4, 'Địa điểm', '{{dia_diem}}', 'Phụ trách', '{{sales}}') +
      row(5, [c('A5', 'Phạm vi', 2), c('B5', null, 2), c('C5', '{{brief}}', 10)], 42) +
      row(6, [c('A6', 'DANH MỤC HẠNG MỤC & GIÁ TRỊ', 11)], 20) +
      row(7, L.map(function (x, i) { return c(x + '7', heads[i], 3); }), 22) +
      row(8, L.map(function (x, i) { return c(x + '8', itemPh[i], itemSt[i]); })) +
      total(10, 'Tổng trước VAT', '{{tong_truoc_vat}}') + total(11, 'Thuế GTGT (VAT)', '{{vat}}') + total(12, 'Tổng giá trị sau VAT', '{{tong_sau_vat}}') +
      row(13, [c('A13', 'Bằng chữ: {{tong_bang_chu}}', 9)], 18) +
      row(15, [c('A15', 'Điều kiện: báo giá có hiệu lực 30 ngày. Đơn giá chưa gồm chi phí phát sinh ngoài phạm vi. Hạng mục chờ giá sẽ được Sales xác nhận trước khi ký hợp đồng.', 9)], 30) +
      row(16, [c('A16', '{{sales}} · Goku', 2)]) +
      '</sheetData><mergeCells count="13"><mergeCell ref="A1:J1"/><mergeCell ref="A2:B2"/><mergeCell ref="C2:E2"/><mergeCell ref="F2:G2"/><mergeCell ref="H2:J2"/><mergeCell ref="A3:B3"/><mergeCell ref="C3:E3"/><mergeCell ref="F3:G3"/><mergeCell ref="H3:J3"/><mergeCell ref="A13:J13"/><mergeCell ref="A15:J15"/><mergeCell ref="A5:B5"/><mergeCell ref="C5:J5"/></mergeCells>' +
      '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>';
    // thêm ô gộp cho dòng 4 & tổng (đếm lại)
    sheet = sheet.replace('<mergeCells count="13">', '<mergeCells count="20"><mergeCell ref="A4:B4"/><mergeCell ref="C4:E4"/><mergeCell ref="F4:G4"/><mergeCell ref="H4:J4"/><mergeCell ref="A10:I10"/><mergeCell ref="A11:I11"/><mergeCell ref="A12:I12"/>');
    var sheets = [{ name: opts.sheetName || 'Báo giá', xml: sheet }];
    if (opts.guide) {
      var gRows = [row(1, [c('A1', 'HƯỚNG DẪN ĐẶT Ô GIỮ CHỖ', 1)], 28),
        row(2, [c('A2', 'Gõ tên ô giữ chỗ vào ô Excel, đặt giữa hai cặp ngoặc nhọn liền nhau (mở bằng 2 dấu "{", đóng bằng 2 dấu "}"), ví dụ ô "Khách hàng" ở trang Báo giá. Có thể ghép chữ: "Kính gửi: " + ô giữ chỗ. Ô chỉ chứa 1 ô giữ chỗ dạng số sẽ được ghi thành SỐ (giữ định dạng tiền của ô).', 9)], 48),
        row(3, [c('A3', 'Bảng hạng mục: thêm "#items" (trong cặp ngoặc) vào 1 ô bất kỳ của DÒNG hạng mục – dòng đó được nhân bản theo số hạng mục, các hàng / ô gộp / công thức / hình ảnh bên dưới tự dời xuống. Có thể xoá trang Hướng dẫn này sau khi làm xong mẫu.', 9)], 42),
        row(5, [c('A5', 'Tên ô giữ chỗ', 3), c('B5', 'Ý nghĩa', 3), c('C5', 'Phạm vi', 3)])];
      var r = 6;
      Object.keys(FIELDS).forEach(function (k) { gRows.push(row(r, [c('A' + r, k, 4), c('B' + r, FIELDS[k], 4), c('C' + r, 'Toàn báo giá', 4)])); r++; });
      Object.keys(ITEM_FIELDS).forEach(function (k) { gRows.push(row(r, [c('A' + r, k, 4), c('B' + r, ITEM_FIELDS[k], 4), c('C' + r, 'Dòng #items', 4)])); r++; });
      sheets.push({ name: 'Hướng dẫn', xml: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><cols><col min="1" max="1" width="22" customWidth="1"/><col min="2" max="2" width="60" customWidth="1"/><col min="3" max="3" width="18" customWidth="1"/></cols><sheetData>' + gRows.join('') + '</sheetData><mergeCells count="3"><mergeCell ref="A1:C1"/><mergeCell ref="A2:C2"/><mergeCell ref="A3:C3"/></mergeCells></worksheet>' });
    }
    var files = [
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>' + sheets.map(function (s, i) { return '<sheet name="' + esc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">\'' + esc(sheets[0].name) + '\'!$A$1:$J$16</definedName></definedNames><calcPr calcId="191029"/></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { name: 'xl/styles.xml', data: styles }
    ].concat(sheets.map(function (s, i) { return { name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: s.xml }; }));
    return files.map(function (f) { return { name: f.name, data: enc.encode(f.data) }; });
  }
  async function blankTemplate(opts) { return zip(blankParts(opts)); }

  return {
    MAX_BYTES: MAX_BYTES, MAX_ITEMS: MAX_ITEMS, FIELDS: FIELDS, ITEM_FIELDS: ITEM_FIELDS, MARKERS: MARKERS,
    inspect: inspect, fill: fill, quoteData: quoteData, moneyWords: moneyWords, blankTemplate: blankTemplate,
    unzip: unzip, zip: zip, shiftFormula: shiftFormula, isKnown: known
  };
});
