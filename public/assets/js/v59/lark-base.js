/* Goku CRM V5.9 · Nhập / xuất dữ liệu Hợp đồng – BỘ CHUYỂN ĐỔI DÙNG CHUNG (máy chủ server/contracts-v59.js và trình duyệt,
   kể cả bản xem thử offline). Không phụ thuộc thư viện ngoài.
   1) readBase(): đọc tệp xuất Lark Base (.base = JSON { gzipSnapshot: base64(gzip(JSON [bảng…])) … }) – giải nén bằng
      DecompressionStream('gzip') (trình duyệt) hoặc hàm gunzip truyền vào (Node: zlib). Giới hạn 30 MB tệp, 300 MB sau giải nén.
   2) convert(): bảng Lark (Dự án, Khách hàng, Contact, Cơ hội, Hợp đồng, Phiếu thu) → "gói chuẩn hoá" (bundle) gồm
      customers / contacts / deals / contracts / receipts (khoá theo record id Lark = larkId) + cảnh báo + thống kê theo năm.
      Giải mã ô: số / chuỗi; {"bus_type":[…],"data":[…]} của công thức / tra cứu (bus 3 = mã lựa chọn → tra bảng lựa chọn
      toàn base); ngày (ms, giờ VN +7); lựa chọn đơn / nhiều; người dùng; liên kết bản ghi; URL; văn bản rich. Trường lạ bỏ qua.
   3) fromSheets(): Excel theo MẪU NHẬP HỢP ĐỒNG (sheet Hợp đồng [+ Lịch thanh toán, Phiếu thu]) → cùng định dạng bundle.
   4) sanitize(): làm sạch bundle (máy chủ KHÔNG tin dữ liệu trình duyệt gửi lên): chỉ giữ trường biết trước, cắt độ dài, ép kiểu.
   5) plan(): so khớp với dữ liệu CRM đang có (larkId → mã → …), chế độ khi trùng (skip | fill | overwrite), lọc năm ký,
      dựng bản ghi CRM đúng tên trường (contracts.schedule[] theo V5.8, receipts.stageId…) + thống kê mới / trùng / lỗi + dữ liệu hoàn tác. */
(function (root) {
  'use strict';
  var MAX_BYTES = 30 * 1024 * 1024, MAX_UNZIP = 300 * 1024 * 1024, MAX_ROWS = 20000;
  var SOURCE = 'lark-base';
  var list = function (v) { return Array.isArray(v) ? v : []; };
  var str = function (v, n) { var s = v == null ? '' : String(v); s = s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim(); return n ? s.slice(0, n) : s; };
  var fold = function (s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim(); };
  var isDate = function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s + 'T00:00:00Z')); };
  var d10 = function (s) { var v = String(s || '').slice(0, 10); return isDate(v) ? v : ''; };
  var vnDate = function (ms) { var n = Number(ms); if (!isFinite(n) || n <= 0) return ''; if (n < 1e11) n *= 1000; return new Date(n + 7 * 3600e3).toISOString().slice(0, 10); };
  var money = function (v) { if (v == null || v === '') return null; if (typeof v === 'number') return isFinite(v) ? Math.round(v) : null; var s = String(v).replace(/[^\d,.\-]/g, ''); if (!s) return null; if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, ''); else s = s.replace(/,/g, ''); var n = Number(s); return isFinite(n) ? Math.round(n) : null; };
  var today = function () { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); };
  var uniq = function (a) { var s = {}, o = []; list(a).forEach(function (x) { var k = String(x); if (x != null && x !== '' && !s[k]) { s[k] = 1; o.push(x); } }); return o; };
  var safeUrl = function (u) { u = str(u, 1000); return /^https?:\/\/[^\s<>"']+$/i.test(u) ? u : ''; };
  var safeId = function (s) { return str(s, 60).replace(/[^\w.:-]/g, ''); };

  // ------------------------------------------------------------------ đọc tệp
  function bytesOf(input) {
    if (input == null) return null;
    if (typeof input === 'string') return null;
    if (typeof Uint8Array !== 'undefined' && input instanceof Uint8Array) return input;
    if (typeof ArrayBuffer !== 'undefined' && input instanceof ArrayBuffer) return new Uint8Array(input);
    if (input && input.buffer && typeof input.byteLength === 'number') return new Uint8Array(input.buffer, input.byteOffset || 0, input.byteLength);
    return null;
  }
  function utf8(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
    if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('utf8');
    throw new Error('Không giải mã được văn bản UTF-8.');
  }
  function b64(s) {
    s = String(s || '').replace(/[^A-Za-z0-9+/=_-]/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (typeof Buffer !== 'undefined') { var b = Buffer.from(s, 'base64'); return new Uint8Array(b.buffer, b.byteOffset, b.byteLength); }
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function gunzipBrowser(bytes) {
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('Trình duyệt chưa hỗ trợ giải nén (DecompressionStream). Dùng Chrome / Edge / Safari mới.'));
    var ds = new DecompressionStream('gzip'), reader = new Blob([bytes]).stream().pipeThrough(ds).getReader(), parts = [], size = 0;
    return (function pump() {
      return reader.read().then(function (r) {
        if (r.done) { var out = new Uint8Array(size), o = 0; parts.forEach(function (p) { out.set(p, o); o += p.length; }); return out; }
        size += r.value.length; if (size > MAX_UNZIP) { try { reader.cancel(); } catch (e) {} throw new Error('Dữ liệu sau giải nén quá lớn (> 300 MB).'); }
        parts.push(r.value); return pump();
      });
    })();
  }
  /** Đọc tệp .base (hoặc JSON ảnh chụp đã giải nén) → mảng bảng Lark. opt.gunzip(bytes) → bytes | Promise (Node: zlib). */
  function readBase(input, opt) {
    opt = opt || {};
    return Promise.resolve().then(function () {
      var bytes = bytesOf(input), size = bytes ? bytes.length : String(input || '').length;
      if (!size) throw new Error('Tệp rỗng.');
      if (size > MAX_BYTES) throw new Error('Tệp lớn hơn 30 MB – không nhận.');
      var text = bytes ? utf8(bytes) : String(input);
      var outer;
      try { outer = JSON.parse(text); } catch (e) { throw new Error('Không phải tệp Lark Base (.base) hợp lệ: nội dung không phải JSON.'); }
      if (Array.isArray(outer)) return outer;
      if (outer && Array.isArray(outer.snapshot)) return outer.snapshot;
      if (!outer || typeof outer.gzipSnapshot !== 'string') throw new Error('Không tìm thấy dữ liệu bảng (gzipSnapshot) trong tệp .base.');
      var gz = b64(outer.gzipSnapshot);
      return Promise.resolve(opt.gunzip ? opt.gunzip(gz, MAX_UNZIP) : gunzipBrowser(gz)).then(function (raw) {
        var b = bytesOf(raw) || raw;
        if (b && b.length > MAX_UNZIP) throw new Error('Dữ liệu sau giải nén quá lớn (> 300 MB).');
        var snap; try { snap = JSON.parse(typeof b === 'string' ? b : utf8(b)); } catch (e) { throw new Error('Dữ liệu bảng trong tệp .base bị hỏng.'); }
        if (!Array.isArray(snap)) throw new Error('Định dạng ảnh chụp Lark Base không được hỗ trợ.');
        return snap;
      });
    });
  }

  // ------------------------------------------------------------------ giải mã bảng
  /** Ảnh chụp → { tables:[{id,name,fields,records}], byName, options } */
  function tablesOf(snapshot) {
    var tables = [], options = {}, names = {};
    list(snapshot).slice(0, 60).forEach(function (x) {
      var sc = x && x.schema, d = sc && sc.data, t = d && d.table;
      if (!t || !t.meta || !t.fieldMap) return;
      var tm = sc.tableMap || {};
      Object.keys(tm).forEach(function (k) { if (tm[k] && tm[k].name) names[k] = String(tm[k].name); });
      var id = String(t.meta.id || ''), fields = {};
      Object.keys(t.fieldMap).forEach(function (fid) {
        var f = t.fieldMap[fid]; if (!f) return;
        var p = f.property || {};
        fields[fid] = { id: fid, name: str(f.name, 200), type: Number(f.type) || 0, prop: p };
        list(p.options).forEach(function (o) { if (o && o.id != null) options[String(o.id)] = str(o.name, 200); });
      });
      var rm = d.recordMap || {}, meta = d.recordMeta || {}, recs = [];
      Object.keys(rm).slice(0, MAX_ROWS).forEach(function (rid) { var mm = meta[rid] && meta[rid].recMeta; recs.push({ id: rid, cells: rm[rid] || {}, created: mm && mm.createdTime ? vnDate(mm.createdTime) : '' }); });
      tables.push({ id: id, fields: fields, records: recs });
    });
    var byName = {};
    tables.forEach(function (t) { t.name = names[t.id] || t.id; t.byField = {}; Object.keys(t.fields).forEach(function (fid) { var f = t.fields[fid]; if (!t.byField[fold(f.name)]) t.byField[fold(f.name)] = f; }); if (!byName[fold(t.name)]) byName[fold(t.name)] = t; });
    return { tables: tables, byName: byName, options: options };
  }
  function busItem(type, z, ctx) {
    if (z == null) return null;
    switch (type) {
      case 3: return typeof z === 'string' ? (ctx.options[z] != null ? ctx.options[z] : null) : null;
      case 11: return z && typeof z === 'object' ? str(z.name || z.enName, 120) || null : null;
      case 15: return z && typeof z === 'object' ? { text: str(z.text, 500), link: str(z.link, 1000) } : null;
      case 2: case 202: case 4: return typeof z === 'number' ? z : (money(z));
      case 203: return null;
      case 5: return typeof z === 'number' ? vnDate(z) : str(z, 40);
      default:
        if (z && typeof z === 'object') return z.text != null ? str(z.text, 4000) : (z.name != null ? str(z.name, 200) : null);
        return typeof z === 'number' ? z : str(z, 4000);
    }
  }
  /** Giá trị ô đã giải mã: null | số | chuỗi | mảng (tra cứu nhiều giá trị, nhiều lựa chọn, người, liên kết, url {text,link}) */
  function cellValue(f, cell, ctx) {
    if (!cell || cell.value == null) return null;
    var v = cell.value;
    if (typeof v === 'string' && v.charAt(0) === '{' && v.indexOf('"bus_type"') > 0) {
      var j; try { j = JSON.parse(v); } catch (e) { return null; }
      var types = list(j.bus_type), data = list(j.data), out = [];
      data.forEach(function (z, i) {
        var t = Number(types[i] != null ? types[i] : types[0]);
        if (t === 1 && z && typeof z === 'object') { out.push(str(z.text, 4000)); return; }
        var x = busItem(t, z, ctx); if (x != null && x !== '') out.push(x);
      });
      if (types[0] === 1 || types[0] === 201) { var joined = out.filter(function (x) { return typeof x === 'string'; }); if (types[0] === 1) return joined.join('').trim() || null; }
      return out.length === 0 ? null : out.length === 1 ? out[0] : out;
    }
    switch (f.type) {
      case 1: case 13:
        if (Array.isArray(v)) { var s = v.map(function (z) { return z && typeof z === 'object' ? (z.text != null ? String(z.text) : (z.name || '')) : String(z == null ? '' : z); }).join(''); return str(s, 8000) || null; }
        return str(v, 8000) || null;
      case 2: return typeof v === 'number' ? v : money(v);
      case 3: case 24: return typeof v === 'string' ? (ctx.options[v] != null ? ctx.options[v] : null) : null;
      case 4: return list(v).map(function (z) { return ctx.options[z]; }).filter(function (x) { return x != null; });
      case 5: return typeof v === 'number' ? vnDate(v) : d10(v) || null;
      case 7: return v === true;
      case 11: var us = v && v.users ? v.users : list(v); return list(us).map(function (u) { return u && typeof u === 'object' ? str(u.name || u.enName, 120) : ''; }).filter(Boolean);
      case 15: return list(v).map(function (z) { return z && typeof z === 'object' ? { text: str(z.text, 500), link: str(z.link, 1000) } : null; }).filter(Boolean);
      case 18: case 21: return list(v).map(function (z) { return typeof z === 'string' ? z : (z && z.id) || ''; }).filter(function (x) { return /^rec\w{1,40}$/.test(x); });
      case 1005: return list(v).map(function (z) { return z && (z.number != null ? z.number : z.sequence); }).filter(function (x) { return x != null; })[0] || null;
      case 17: case 3001: case 1001: case 1002: case 1003: case 1004: return null;
      default: return typeof v === 'number' || typeof v === 'string' ? v : null;
    }
  }
  function reader(t, ctx) {
    var fieldOf = function (name) { return t ? t.byField[fold(name)] : null; };
    var raw = function (rec, name) { var f = fieldOf(name); return f ? cellValue(f, rec.cells[f.id], ctx) : null; };
    return {
      has: function (name) { return !!fieldOf(name); },
      raw: raw,
      text: function (rec, name, n) { var v = raw(rec, name); if (v == null) return ''; if (Array.isArray(v)) v = v.map(function (x) { return x && typeof x === 'object' ? (x.text || x.link || '') : x; }).filter(function (x) { return x != null && x !== ''; }).join(', '); else if (typeof v === 'object') v = v.text || v.link || ''; return str(v, n || 2000); },
      num: function (rec, name) { var v = raw(rec, name); if (Array.isArray(v)) v = v.filter(function (x) { return typeof x === 'number'; })[0]; return typeof v === 'number' && isFinite(v) ? v : money(v); },
      date: function (rec, name) { var v = raw(rec, name); if (Array.isArray(v)) v = v[0]; return d10(v); },
      people: function (rec, name) { var v = raw(rec, name); return uniq((Array.isArray(v) ? v : v == null ? [] : [v]).filter(function (x) { return typeof x === 'string'; }).map(function (x) { return str(x, 120); })); },
      links: function (rec, name) { var v = raw(rec, name); return Array.isArray(v) ? v.filter(function (x) { return typeof x === 'string' && /^rec/.test(x); }) : []; },
      urls: function (rec, name) { var v = raw(rec, name); return (Array.isArray(v) ? v : v == null ? [] : [v]).map(function (x) { return x && typeof x === 'object' ? safeUrl(x.link) : safeUrl(x); }).filter(Boolean); },
      opts: function (rec, name) { var v = raw(rec, name); return uniq((Array.isArray(v) ? v : v == null ? [] : [v]).filter(function (x) { return typeof x === 'string'; })); }
    };
  }
  var findTable = function (T, names) { for (var i = 0; i < names.length; i++) { var t = T.byName[fold(names[i])]; if (t) return t; } return null; };

  // ------------------------------------------------------------------ ánh xạ trạng thái
  var DEAL_STATUS = { 'moi': 'Brief', 'brief': 'Brief', 'bao gia': 'Báo giá', 'cho chot': 'Chờ chốt', 'chot': 'Chốt', 'xong': 'Hoàn thành', 'hoan thanh': 'Hoàn thành', 'pending': 'Pending', 'that bai': 'Thất bại', 'huy': 'Thất bại' };
  var METHOD = function (m) { var f = fold(m); if (!f) return 'Chuyển khoản'; if (/tien mat/.test(f)) return 'Tiền mặt'; if (/ca nhan/.test(f)) return 'Chuyển khoản cá nhân'; if (/bu tru/.test(f)) return 'Bù trừ công nợ'; if (/chuyen khoan|ck|ngan hang/.test(f)) return 'Chuyển khoản'; return 'Khác'; };
  /** % VAT chuẩn (0 / 5 / 8 / 10) nếu khớp, ngược lại giữ tỷ lệ chính xác (VAT hỗn hợp nhiều dịch vụ) để tiền thuế khớp Lark */
  var vatOfPct = function (p) { p = Number(p); if (!isFinite(p) || p < 0) return '8'; var n = Math.round(p * 100) / 100; if ([0, 5, 8, 10].indexOf(n) >= 0) return String(n); return String(Math.round(p * 1e8) / 1e8); };
  var vatNum = function (v) { return v === 'KCT' || v === '' || v == null ? 0 : (Number(v) || 0); };
  /** Bản sao công thức server/workflow.js contractMoney (lõi): HĐ gốc − chiết khấu + phát sinh; VAT HĐ gốc + VAT từng dòng phát sinh */
  function crmMoney(c) {
    var lines = Array.isArray(c.acceptance) ? c.acceptance : null, net = 0, legacy = 0, ownVat = 0;
    if (!lines) { net = legacy = Number(c.acceptanceTotal) || 0; }
    else lines.forEach(function (x) { var sg = x && x.kind === 'dec' ? -1 : 1, a = Math.max(0, Math.round(Number(x && x.amount) || 0)); net += sg * a; if (x && x.vatRate != null && x.vatRate !== '') ownVat += sg * Math.round(a * vatNum(x.vatRate) / 100); else legacy += sg * a; });
    var gross = Math.max(0, Number(c.grossValue) || 0), disc = Math.max(0, Math.min(gross, Number(c.discount) || 0));
    var value = Math.max(0, gross - disc + net), vatAmount = Math.round(Math.max(0, gross - disc + legacy) * vatNum(c.vatRate) / 100) + ownVat;
    return { value: value, vatAmount: vatAmount, total: value + vatAmount };
  }
  var CONTRACT_STATUSES = ['Nháp', 'Đã ký', 'Đang thực hiện', 'Hoàn thành', 'Đã huỷ'];
  /** Trạng thái HĐ CRM từ Lark: Cancel → Đã huỷ; luồng Xong → Hoàn thành; chờ thanh toán / giấy tờ → Đang thực hiện; có ngày ký → Đã ký; còn lại Nháp */
  function contractStatus(x) {
    var cs = fold(x.larkContractStatus), fl = fold(x.larkFlow), fn = fold(x.larkFlowNoContract), signed = !!x.signDate;
    if (cs === 'cancel') return 'Đã huỷ';
    if (fl === 'xong' || (x.contractType === 'nocontract' && fn === 'xong')) return 'Hoàn thành';
    if (signed || x.contractType === 'nocontract') {
      if (/cho thanh toan|cho giay to/.test(fl) || /cho thanh toan/.test(fn) || (x.larkPaid > 0)) return 'Đang thực hiện';
      return 'Đã ký';
    }
    if (x.larkPaid > 0) return 'Đang thực hiện';
    return 'Nháp';
  }

  // ------------------------------------------------------------------ chuyển đổi .base → bundle
  function warn(b, w) { if (b.warnings.length < 5000) b.warnings.push(w); }
  function emptyBundle(source, file) {
    return { v: 1, source: source, file: str(file, 200), createdAt: new Date().toISOString(), tables: {}, customers: [], contacts: [], deals: [], contracts: [], receipts: [], projects: [], warnings: [], people: [], stats: {} };
  }
  /**
   * snapshot (mảng bảng Lark) → bundle. opt: { file }
   * Bảng nhận diện theo TÊN (không phân biệt dấu / hoa thường): Dự án, Khách hàng, Contact (Người liên hệ), Cơ hội, Hợp đồng, Phiếu thu.
   */
  function convert(snapshot, opt) {
    opt = opt || {};
    var T = tablesOf(snapshot), b = emptyBundle(SOURCE, opt.file), ctx = { options: T.options };
    T.tables.forEach(function (t) { b.tables[t.name] = t.records.length; });
    var tP = findTable(T, ['Dự án', 'Du an']), tK = findTable(T, ['Khách hàng']), tC = findTable(T, ['Contact', 'Người liên hệ', 'Liên hệ']),
      tD = findTable(T, ['Cơ hội', 'Co hoi', 'Deals']), tH = findTable(T, ['Hợp đồng', 'Hop dong']), tR = findTable(T, ['Phiếu thu', 'Phieu thu']);
    if (!tH) throw new Error('Tệp không có bảng "Hợp đồng" – kiểm tra lại tệp xuất từ Lark Base CRM.');
    var people = {};
    var who = function (arr, role) { list(arr).forEach(function (n) { if (n) { var k = fold(n); (people[k] = people[k] || { name: n, roles: {}, count: 0 }).roles[role] = 1; people[k].count++; } }); return arr; };

    // Dự án BĐS của khách → chỉ lấy tên / miền / khu vực / phân khúc làm thông tin văn bản (không tạo dự án PM)
    var proj = {};
    if (tP) { var P = reader(tP, ctx); tP.records.forEach(function (r) { var name = P.text(r, 'Dự án', 300); if (!name) return; proj[r.id] = { larkId: r.id, name: name, region: P.text(r, 'Miền', 40), area: P.text(r, 'Khu vực', 80), segment: P.text(r, 'Phân khúc', 80), status: P.text(r, 'Tình trạng', 60) }; b.projects.push(proj[r.id]); }); }
    var projNames = function (ids) { return uniq(list(ids).map(function (id) { return proj[id] && proj[id].name; })); };

    // Khách hàng
    var custById = {};
    if (tK) {
      var K = reader(tK, ctx);
      tK.records.forEach(function (r) {
        var name = K.text(r, 'Tên Khách hàng', 300), legal = K.text(r, 'Tên Công ty', 300);
        if (!name && !legal) { warn(b, { level: 'warn', kind: 'customer_noname', table: 'Khách hàng', larkId: r.id, text: 'Khách hàng không có tên – bỏ qua.' }); return; }
        var ps = K.links(r, 'Dự án'), first = proj[ps[0]] || {};
        var c = { larkId: r.id, larkNo: K.text(r, 'mã định danh', 20), name: name || legal, legalName: legal, taxCode: K.text(r, 'MST', 40).replace(/[^\d-]/g, ''), address: K.text(r, 'Địa chỉ trên GPKD', 500),
          invoiceEmail: K.text(r, 'Email nhận hoá đơn', 300), mailTo: K.text(r, 'Tên và SĐT nhận thư từ', 300), brands: K.opts(r, 'Brand'), owner: who(K.people(r, 'Sales'), 'Sales khách hàng')[0] || '',
          larkStatus: K.text(r, 'Tình trạng', 40), created: K.date(r, 'Ngày nhập') || r.created, projects: projNames(ps), region: first.region || '', city: first.area || '' };
        custById[r.id] = c; b.customers.push(c);
      });
    }
    // Người liên hệ
    var contById = {};
    if (tC) {
      var C = reader(tC, ctx);
      tC.records.forEach(function (r) {
        var name = C.text(r, 'Tên liên hệ', 200), phone = C.text(r, 'Số điện thoại', 60), email = C.text(r, 'Email', 200);
        if (!name && !phone && !email) { warn(b, { level: 'info', kind: 'contact_empty', table: 'Contact', larkId: r.id, text: 'Liên hệ trống (không tên, SĐT, email) – bỏ qua.' }); return; }
        var kid = C.links(r, 'Khách hàng')[0] || '';
        var yr = C.num(r, 'Năm sinh');
        var x = { larkId: r.id, name: name || phone || email, phone: phone, email: email, position: C.text(r, 'Chức vụ', 120), department: C.text(r, 'Phòng ban', 120), note: C.text(r, 'Ghi chú', 1000),
          birthday: C.date(r, 'Sinh nhật'), birthYear: yr && yr > 1900 && yr < 2100 ? Math.round(yr) : null, closeness: C.text(r, 'Mức độ thân thiết', 40), customerLarkId: kid, owner: who(C.people(r, 'Sales'), 'Sales liên hệ')[0] || '', created: C.date(r, 'Ngày tạo Contact') || r.created };
        if (kid && !custById[kid]) warn(b, { level: 'warn', kind: 'broken_link', table: 'Contact', larkId: r.id, text: 'Liên hệ "' + x.name + '" trỏ tới khách hàng không có trong tệp.' });
        contById[r.id] = x; b.contacts.push(x);
      });
    }
    // Cơ hội
    var dealById = {};
    if (tD) {
      var D = reader(tD, ctx);
      tD.records.forEach(function (r) {
        var no = D.text(r, 'Mã định danh', 20) || D.text(r, 'Số khởi đầu', 20), kid = D.links(r, 'Khách hàng')[0] || '', k = custById[kid];
        var quote = D.text(r, 'Mã Báo giá', 40) || (no ? 'QUOTE' + no : '');
        var svc = D.opts(r, 'Dịch vụ'), pname = D.text(r, 'Tên Dự án', 300);
        var name = D.text(r, 'Tên cơ hội', 400) || [k ? k.name : '', pname, svc.join(',')].filter(Boolean).join(' - ');
        var price = D.num(r, 'Giá bán'), disc = D.num(r, 'Chiết khấu') || 0, tax = D.num(r, 'Tiền Thuế');
        var pre = price != null ? price - disc : null, vat = pre > 0 && tax != null ? vatOfPct(tax / pre * 100) : '8';
        var ls = D.text(r, 'Tình trạng', 40), st = DEAL_STATUS[fold(ls)] || 'Brief';
        var sales = who(D.people(r, 'Sales'), 'Sales cơ hội'), s2 = who(D.people(r, 'Sales 2'), 'Sales 2'), acc = who(D.people(r, 'Account'), 'Account');
        var d = { larkId: r.id, quote: quote, name: name || quote, project: pname, customerLarkId: kid, contactLarkId: D.links(r, 'Contact')[0] || '', projectLarkId: D.links(r, 'Project')[0] || '',
          services: svc, price: price != null ? Math.max(0, price) : 0, discount: Math.max(0, disc), vatRate: vat, vatAmount: tax != null ? tax : null, status: st, larkStatus: ls,
          origin: /marketing/i.test(D.text(r, 'Nguồn', 40)) ? 'Marketing' : 'Sales / Quan hệ', sales: sales[0] || '', sales2: s2[0] || sales[1] || '', account: acc[0] || '',
          created: D.date(r, 'Ngày tạo') || r.created, closedDate: D.date(r, 'Ngày chốt'), deadline: D.date(r, 'Deadline'), quotationDoc: D.urls(r, 'Link Báo giá')[0] || '', brief: D.urls(r, 'Link Brief')[0] || D.text(r, 'Link Brief', 500),
          dealType: D.text(r, 'Loại cơ hội', 40), lostReason: D.text(r, 'Lý do không chốt', 200), mktDiscount: D.num(r, 'Chiết khấu MKT') || 0, larkContractStatus: D.text(r, 'Trạng thái Hợp đồng', 60), security: D.text(r, 'Mức độ bảo mật', 40),
          brand: (k && k.brands[0]) || '' };
        if (kid && !k) warn(b, { level: 'warn', kind: 'broken_link', table: 'Cơ hội', larkId: r.id, code: quote, text: 'Cơ hội ' + quote + ' trỏ tới khách hàng không có trong tệp.' });
        if (!kid) warn(b, { level: 'info', kind: 'deal_nocustomer', table: 'Cơ hội', larkId: r.id, code: quote, text: 'Cơ hội ' + quote + ' chưa gắn khách hàng.' });
        dealById[r.id] = d; b.deals.push(d);
      });
    }
    // Hợp đồng
    var H = reader(tH, ctx), codes = {}, ctById = {};
    var monthCols = Object.keys(tH.fields).map(function (fid) { return tH.fields[fid]; }).filter(function (f) { return /^\s*(\d{1,2})\s*\/\s*(\d{4})\s*$/.test(f.name); })
      .map(function (f) { var m = /^\s*(\d{1,2})\s*\/\s*(\d{4})\s*$/.exec(f.name); return { name: f.name, ym: m[2] + '-' + ('0' + m[1]).slice(-2) }; }).sort(function (a, c) { return a.ym < c.ym ? -1 : 1; });
    tH.records.forEach(function (r) {
      var dl = H.links(r, 'Cơ hội')[0] || '', d = dealById[dl];
      var code = H.text(r, 'Mã Hợp đồng', 80), quote = H.text(r, 'Mã Báo giá', 40) || (d && d.quote) || '';
      var kid = H.links(r, 'KH')[0] || (d && d.customerLarkId) || '', k = custById[kid];
      var gross = H.num(r, 'Giá bán'), disc = H.num(r, 'Chiết khấu') || 0, pre = H.num(r, 'Giá trước VAT'), tax = H.num(r, 'Tiền Thuế'), taxOv = H.num(r, 'Tiền thuế (thay đổi)');
      var vatPct = H.num(r, 'Thuế GTGT'), total = H.num(r, 'Giá sau VAT'), adj = H.num(r, 'Phát sinh +/-') || 0;
      if (gross == null && pre != null) gross = pre + disc;
      if (pre == null && gross != null) pre = gross - disc;
      if (gross == null && d) { gross = d.price; disc = d.discount; pre = gross - disc; }
      var vat = vatPct != null ? vatOfPct(vatPct * 100) : (pre > 0 && tax != null ? vatOfPct(tax / pre * 100) : (d ? d.vatRate : '8'));
      if (total == null && pre != null) total = pre + (tax != null ? tax : Math.round(pre * Number(vat) / 100));
      var stages = [];
      ['Đợt 1', 'Đợt 2', 'Đợt 3', 'Đợt 4', 'Đợt 5', 'Đợt 6'].forEach(function (n, i) { var a = H.num(r, n); if (a != null && a !== 0) stages.push({ no: i + 1, label: n, amount: a }); });
      var months = monthCols.map(function (m) { return { ym: m.ym, amount: H.num(r, m.name) }; }).filter(function (m) { return m.amount; });
      var salesA = who(H.people(r, 'Sales'), 'Sales hợp đồng');
      var c = { larkId: r.id, code: code === '/' ? '' : code, name: H.text(r, 'Tên Hợp đồng', 400) || (d ? 'Hợp đồng ' + d.name : ''), quote: quote, dealLarkId: dl, customerLarkId: kid, contactLarkId: H.links(r, 'Contact')[0] || (d && d.contactLarkId) || '',
        customer: (k && k.name) || H.text(r, 'Khách hàng', 300), contactName: H.text(r, 'Liên hệ', 300), sales: salesA[0] || (d && d.sales) || '', sales2: who(H.people(r, 'Sales 2'), 'Sales 2')[0] || salesA[1] || '', account: who(H.people(r, 'Account'), 'Account')[0] || (d && d.account) || '',
        preparer: who(H.people(r, 'Người làm'), 'Người làm (Sales Admin)')[0] || '', signDate: H.date(r, 'Ngày ký Hợp đồng'), created: r.created,
        grossValue: gross != null ? gross : 0, discount: disc, preVat: pre != null ? pre : 0, vatRate: vat, taxAmount: tax, taxOverride: taxOv, total: total != null ? total : 0, adjust: adj,
        actualPre: H.num(r, 'Giá trị nghiệm thu thực tế trước Thuế GTGT'), actualTotal: H.num(r, 'Giá trị nghiệm thu thực tế sau Thuế GTGT'), larkPaid: H.num(r, 'Số tiền đã thanh toán') || 0, larkLeft: H.num(r, 'Số tiền còn lại'),
        larkPending: H.num(r, 'Số tiền sắp thanh toán') || 0, stageCount: H.num(r, 'Số đợt thanh toán'), stages: stages, months: months,
        scanLink: H.urls(r, 'Link scan Hợp đồng')[0] || '', folderLink: H.urls(r, 'Link Folder Hợp đồng')[0] || '', acceptanceLink: H.urls(r, 'Link nghiệm thu')[0] || '',
        larkContractStatus: H.text(r, 'Trạng thái Hợp đồng', 60), larkFlow: H.text(r, 'Luồng Hợp đồng', 60), larkFlowNoContract: H.text(r, 'Luồng không Hợp đồng', 60), dealType: H.text(r, 'Loại cơ hội', 40), brand: H.opts(r, 'Brand')[0] || '',
        urgent: H.raw(r, 'Urgent') === true };
      c.contractType = /khong co hop dong/.test(fold(c.larkContractStatus)) ? 'nocontract' : 'contract';
      c.status = contractStatus(c);
      c.year = c.signDate ? c.signDate.slice(0, 4) : '';
      var lab = c.code || quote || c.name || r.id;
      if (!c.code) warn(b, { level: 'warn', kind: 'empty_code', table: 'Hợp đồng', larkId: r.id, code: quote, text: 'Hợp đồng "' + str(c.name, 80) + '" không có mã HĐ (Lark "' + (code || '') + '") – dùng mã Quote / mã tạm.' });
      else if (codes[c.code]) warn(b, { level: 'warn', kind: 'dup_code', table: 'Hợp đồng', larkId: r.id, code: c.code, text: 'Mã HĐ ' + c.code + ' trùng với hợp đồng khác trong tệp – vẫn nhập riêng, khớp theo record id Lark.' });
      if (c.code) codes[c.code] = (codes[c.code] || 0) + 1;
      if (!c.signDate) warn(b, { level: 'info', kind: 'no_sign_date', table: 'Hợp đồng', larkId: r.id, code: lab, text: 'Hợp đồng ' + lab + ' chưa có ngày ký → trạng thái ' + c.status + '.' });
      if (dl && !d) warn(b, { level: 'warn', kind: 'broken_link', table: 'Hợp đồng', larkId: r.id, code: lab, text: 'Hợp đồng ' + lab + ' trỏ tới cơ hội không có trong tệp.' });
      if (!dl) warn(b, { level: 'info', kind: 'contract_nodeal', table: 'Hợp đồng', larkId: r.id, code: lab, text: 'Hợp đồng ' + lab + ' không gắn cơ hội.' });
      if (kid && !k) warn(b, { level: 'warn', kind: 'broken_link', table: 'Hợp đồng', larkId: r.id, code: lab, text: 'Hợp đồng ' + lab + ' trỏ tới khách hàng không có trong tệp.' });
      ctById[r.id] = c; b.contracts.push(c);
    });
    // Phiếu thu
    if (tR) {
      var R = reader(tR, ctx);
      tR.records.forEach(function (r) {
        var hid = R.links(r, 'Hợp đồng')[0] || '', c = ctById[hid];
        var amount = R.num(r, 'Tổng tiền thanh toán'), name = R.text(r, 'Tên Phiếu thu', 400), stage = R.text(r, 'Đợt', 60);
        var date = R.date(r, 'Ngày thanh toán'), inv = R.text(r, 'Trạng thái Hoá đơn', 40), fl1 = R.text(r, 'Luồng phiếu thu thường', 40), fl2 = R.text(r, 'Luồng phiếu thu có hoá đơn', 40);
        var x = { larkId: r.id, name: name, contractLarkId: hid, stageLabel: stage, date: date, created: R.date(r, 'Ngày tạo phiếu thu') || r.created, amount: amount != null ? amount : 0,
          preTax: R.num(r, 'Thành tiền trước Thuế'), taxAmount: R.num(r, 'Tiền Thuế'), vatPct: R.num(r, 'Thuế GTGT'), method: METHOD(R.text(r, 'Hình thức thanh toán', 60)), methodRaw: R.text(r, 'Hình thức thanh toán', 60),
          payer: R.text(r, 'Tên Công ty', 300) || (c && c.customer) || '', invoiceStatus: inv, noInvoice: /khong/.test(fold(inv)), invoiceDate: R.date(r, 'Ngày ký Hoá đơn'), invoiceContent: R.text(r, 'Nội dung Hoá đơn', 1000),
          docsStatus: R.text(r, 'Hồ sơ', 80), preparer: who(R.people(r, 'Người làm'), 'Người làm phiếu thu')[0] || '', larkFlow: fl1, larkInvoiceFlow: fl2, customerLarkId: R.links(r, 'Khách hàng')[0] || '' };
        x.paid = !!date;
        var lab = name || r.id;
        if (!(x.amount > 0)) { warn(b, { level: 'error', kind: 'receipt_amount', table: 'Phiếu thu', larkId: r.id, code: lab, text: 'Phiếu thu "' + str(lab, 90) + '" có số tiền ≤ 0 – bỏ qua.' }); x.invalid = true; }
        if (!hid) { warn(b, { level: 'error', kind: 'receipt_nocontract', table: 'Phiếu thu', larkId: r.id, code: lab, text: 'Phiếu thu "' + str(lab, 90) + '" không gắn hợp đồng – bỏ qua.' }); x.invalid = true; }
        else if (!c) { warn(b, { level: 'error', kind: 'broken_link', table: 'Phiếu thu', larkId: r.id, code: lab, text: 'Phiếu thu "' + str(lab, 90) + '" trỏ tới hợp đồng không có trong tệp – bỏ qua.' }); x.invalid = true; }
        if (!date) warn(b, { level: 'info', kind: 'receipt_unpaid', table: 'Phiếu thu', larkId: r.id, code: lab, text: 'Phiếu thu "' + str(lab, 90) + '" chưa có ngày thanh toán → nhập "Chờ xác nhận".' });
        var xong = fold(fl1) === 'xong' && fold(fl2) === 'xong';
        if (!!date !== xong && !x.invalid) warn(b, { level: 'info', kind: 'receipt_flow', table: 'Phiếu thu', larkId: r.id, code: lab, text: 'Phiếu thu "' + str(lab, 90) + '": ' + (date ? 'có ngày thanh toán nhưng luồng Lark chưa "Xong"' : 'luồng Lark "Xong" nhưng chưa có ngày thanh toán') + ' (' + fl1 + ' / ' + fl2 + ').' });
        b.receipts.push(x);
      });
    }
    b.people = Object.keys(people).map(function (k) { return { name: people[k].name, roles: Object.keys(people[k].roles), count: people[k].count }; }).sort(function (a, c) { return c.count - a.count; });
    finish(b);
    return b;
  }

  /** Kiểm tra chéo + thống kê theo năm (dùng chung cho .base và Excel) */
  function finish(b) {
    var byC = {}; b.contracts.forEach(function (c) { byC[c.larkId] = c; });
    var rsOf = {}; b.receipts.forEach(function (r) { if (!r.invalid) (rsOf[r.contractLarkId] = rsOf[r.contractLarkId] || []).push(r); });
    var years = {};
    b.contracts.forEach(function (c) {
      var rs = rsOf[c.larkId] || [], paid = rs.filter(function (r) { return r.paid; }).reduce(function (s, r) { return s + r.amount; }, 0), all = rs.reduce(function (s, r) { return s + r.amount; }, 0);
      var tot = finalTotal(c), lab = c.code || c.quote || c.larkId;
      c._paid = paid;
      var y = c.year || 'Chưa có ngày ký', Y = years[y] || (years[y] = { year: y, contracts: 0, total: 0, paid: 0, left: 0, receipts: 0, cancelled: 0, larkPaid: 0, larkLeft: 0 });
      if (c.status === 'Đã huỷ') Y.cancelled++;
      Y.contracts++; Y.receipts += rs.length;
      if (c.status !== 'Đã huỷ') { Y.total += tot; Y.paid += paid; Y.left += Math.max(0, tot - paid); Y.larkPaid += c.larkPaid || 0; Y.larkLeft += c.larkLeft != null ? c.larkLeft : 0; }
      var sum = c.stages.reduce(function (s, x) { return s + x.amount; }, 0);
      if (c.stages.length && Math.abs(sum - tot) > 1000) warn(b, { level: 'warn', kind: 'stage_sum', table: 'Hợp đồng', larkId: c.larkId, code: lab, text: 'HĐ ' + lab + ': tổng các đợt ' + fmtN(sum) + ' ≠ tổng HĐ ' + fmtN(tot) + ' (lệch ' + fmtN(sum - tot) + ').' });
      if (all > tot + 1000 && tot > 0) warn(b, { level: 'warn', kind: 'receipt_over', table: 'Hợp đồng', larkId: c.larkId, code: lab, text: 'HĐ ' + lab + ': tổng phiếu thu ' + fmtN(all) + ' vượt tổng HĐ ' + fmtN(tot) + '.' });
      if (c.larkPaid != null && Math.abs((c.larkPaid || 0) - paid) > 1000 && b.source === SOURCE) warn(b, { level: 'info', kind: 'paid_mismatch', table: 'Hợp đồng', larkId: c.larkId, code: lab, text: 'HĐ ' + lab + ': đã thu theo phiếu có ngày thanh toán ' + fmtN(paid) + ' ≠ "Số tiền đã thanh toán" Lark ' + fmtN(c.larkPaid) + '.' });
      if (c.adjust && c.taxOverride == null && b.source === SOURCE) warn(b, { level: 'warn', kind: 'adjust_tax', table: 'Hợp đồng', larkId: c.larkId, code: lab, text: 'HĐ ' + lab + ': có phát sinh ' + fmtN(c.adjust) + ' nhưng Lark chưa nhập "Tiền thuế (thay đổi)" – CRM tính VAT ' + c.vatRate + '% trên phần phát sinh.' });
    });
    b.stats = { tables: b.tables, counts: { customers: b.customers.length, contacts: b.contacts.length, deals: b.deals.length, contracts: b.contracts.length, receipts: b.receipts.length, projects: b.projects.length },
      years: Object.keys(years).sort().map(function (k) { return years[k]; }), warnings: countBy(b.warnings, 'kind'), levels: countBy(b.warnings, 'level') };
    return b;
  }
  var fmtN = function (n) { return Math.round(Number(n) || 0).toLocaleString('vi-VN') + ' đ'; };
  function countBy(a, k) { var o = {}; list(a).forEach(function (x) { o[x[k]] = (o[x[k]] || 0) + 1; }); return o; }
  /** % VAT r (chuỗi) sao cho round(base × r / 100) = vat ĐÚNG TỪNG ĐỒNG: ưu tiên mức gợi ý (0·5·8·10), không khớp → tỷ lệ chính xác */
  function rateFor(base, vat, hint) {
    base = Math.round(base); vat = Math.round(vat);
    var ok = function (r) { return Math.round(base * vatNum(r) / 100) === vat; };
    if (hint != null && hint !== '' && ok(hint)) return String(hint);
    if (!base) return hint != null && hint !== '' ? String(hint) : '0';
    var r = vat / base * 100;
    for (var d = 0; d <= 12; d += 2) { var x = Math.round(r * Math.pow(10, d)) / Math.pow(10, d); if (ok(x)) return String(x); }
    return String(r);
  }
  /**
   * Giá trị HĐ dùng trong CRM.
   *  - Lark (có "Giá trị nghiệm thu thực tế sau Thuế GTGT"): V5.9.1 khớp ĐÚNG TỪNG ĐỒNG từng HĐ –
   *    HĐ gốc sau VAT = "Giá sau VAT" (VAT gốc = Giá sau VAT − Giá trước VAT), giá trị sau phát sinh trước VAT = "Giá trị nghiệm thu
   *    thực tế trước Thuế GTGT", tổng sau phát sinh = "… sau Thuế GTGT"; VAT phát sinh = phần còn lại (kể cả khi Lark thiếu
   *    "Tiền thuế (thay đổi)" – suy ra từ giá trị nghiệm thu thực tế).
   *  - Excel / Lark thiếu giá trị nghiệm thu: như V5.9 (VAT phát sinh = "Tiền thuế (thay đổi)" hoặc theo % HĐ).
   * → { grossValue, discount, value, vatAmount, total, adj (phát sinh trước VAT), adjVat, baseVat, origTotal (HĐ gốc sau VAT), vatRate }
   */
  function money5(c) {
    var gross = Math.max(0, Math.round(c.grossValue || 0)), disc = Math.max(0, Math.min(gross, Math.round(c.discount || 0))), base = gross - disc, pct = vatNum(c.vatRate);
    if (c.actualTotal != null && c.actualTotal !== '' && isFinite(Number(c.actualTotal))) {
      var orig = c.total != null && c.total !== '' ? Math.round(Number(c.total)) : base + (c.taxAmount != null ? Math.round(c.taxAmount) : Math.round(base * pct / 100));
      var bv = orig - base; if (bv < 0) { bv = 0; orig = base; }
      var fin = Math.round(Number(c.actualTotal)), after = c.actualPre != null && c.actualPre !== '' ? Math.round(Number(c.actualPre)) : base + Math.round(c.adjust || 0);
      var aPre = after - base, aVat = (fin - orig) - aPre;
      return { grossValue: gross, discount: disc, value: base + aPre, vatAmount: bv + aVat, total: fin, adj: aPre, adjVat: aVat, baseVat: bv, origTotal: orig, vatRate: rateFor(base, bv, c.vatRate), exact: true };
    }
    var baseVat = c.taxAmount != null && !c.adjust ? Math.round(c.taxAmount) : Math.round(base * pct / 100);
    var adj = Math.round(c.adjust || 0);
    if (!adj) return { grossValue: gross, discount: disc, value: base, vatAmount: baseVat, total: base + baseVat, adj: 0, adjVat: 0, baseVat: baseVat, origTotal: base + baseVat, vatRate: rateFor(base, baseVat, c.vatRate) };
    // Lark: sau phát sinh = (trước VAT + phát sinh) + "Tiền thuế (thay đổi)"; thiếu → VAT theo % HĐ
    var tv = c.taxOverride != null ? Math.round(c.taxOverride) : Math.round(base * pct / 100) + Math.round(Math.abs(adj) * pct / 100) * (adj < 0 ? -1 : 1);
    var baseVat2 = Math.round(base * pct / 100), adjVat = tv - baseVat2;
    return { grossValue: gross, discount: disc, value: base + adj, vatAmount: tv, total: base + adj + tv, adj: adj, adjVat: adjVat, baseVat: baseVat2, origTotal: base + baseVat2, vatRate: String(c.vatRate == null ? '8' : c.vatRate) };
  }
  /** Số liệu gốc Lark lưu trên HĐ (chỉ đọc, để đối chiếu): Giá trước / sau VAT, phát sinh, giá trị nghiệm thu thực tế, đã thanh toán, còn lại */
  function larkRefOf(x) {
    var r = function (v) { return v == null || v === '' || !isFinite(Number(v)) ? null : Math.round(Number(v)); };
    var m = money5(x);
    return { total: m.origTotal, pre: r(x.preVat), tax: r(x.taxAmount), adjust: r(x.adjust) || 0, taxOverride: r(x.taxOverride), actualPre: r(x.actualPre), actualTotal: r(x.actualTotal), paid: r(x.larkPaid) || 0, left: r(x.larkLeft), pending: r(x.larkPending) || 0 };
  }
  function finalTotal(c) { return money5(c).total; }

  // ------------------------------------------------------------------ Excel theo mẫu nhập
  /** Cột sheet "Hợp đồng" của MẪU NHẬP (xuất Excel dùng đúng các cột này để xuất → sửa → nhập lại) */
  var TPL = {
    contracts: [['code', 'Mã HĐ'], ['quote', 'Mã Quote'], ['name', 'Tên hợp đồng'], ['customer', 'Khách hàng'], ['taxCode', 'MST khách hàng'], ['contactName', 'Người liên hệ'], ['contactPhone', 'SĐT liên hệ'],
      ['sales', 'Sales'], ['account', 'Account'], ['preparer', 'Người làm (Sales Admin)'], ['signDate', 'Ngày ký (dd/mm/yyyy)'], ['status', 'Trạng thái'], ['contractType', 'Hình thức (Hợp đồng / Không HĐ)'],
      ['grossValue', 'Giá trị trước chiết khấu'], ['discount', 'Chiết khấu'], ['vatRate', 'VAT %'], ['adjust', 'Phát sinh +/- (trước VAT)'], ['total', 'Tổng sau VAT'],
      ['stage1', 'Đợt 1'], ['stage2', 'Đợt 2'], ['stage3', 'Đợt 3'], ['stage4', 'Đợt 4'], ['scanLink', 'Link scan HĐ'], ['folderLink', 'Link folder HĐ'], ['acceptanceLink', 'Link nghiệm thu'], ['note', 'Ghi chú'], ['ref', 'Mã tham chiếu (không sửa)']],
    receipts: [['contractCode', 'Mã HĐ'], ['stageLabel', 'Đợt'], ['date', 'Ngày thanh toán (dd/mm/yyyy)'], ['amount', 'Số tiền'], ['method', 'Hình thức'], ['invoiceDate', 'Ngày hoá đơn'], ['noInvoice', 'Không xuất hoá đơn (x)'], ['note', 'Ghi chú'], ['ref', 'Mã tham chiếu (không sửa)']]
  };
  var parseDay = function (v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10); // số ngày Excel
    if (v instanceof Date && !isNaN(v)) return new Date(v.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
    var s = String(v).trim(), m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(s);
    if (m) { var x = m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2); return isDate(x) ? x : ''; }
    return d10(s);
  };
  function rowsByHeader(rows, cols) {
    // rows: mảng mảng (dòng 1 = tiêu đề) hoặc mảng đối tượng theo tiêu đề
    var arr = list(rows);
    if (!arr.length) return [];
    var map = {}; cols.forEach(function (c) { map[fold(c[1])] = c[0]; map[fold(c[0])] = c[0]; });
    if (Array.isArray(arr[0])) {
      var hi = 0; while (hi < Math.min(5, arr.length) && !list(arr[hi]).some(function (h) { return map[fold(h)]; })) hi++;
      if (hi >= arr.length) return [];
      var head = list(arr[hi]).map(function (h) { return map[fold(h)] || ''; });
      return arr.slice(hi + 1).map(function (r) { var o = {}; head.forEach(function (k, i) { if (k) o[k] = list(r)[i]; }); return o; }).filter(function (o) { return Object.keys(o).some(function (k) { return o[k] != null && o[k] !== ''; }); });
    }
    return arr.map(function (r) { var o = {}; Object.keys(r || {}).forEach(function (h) { var k = map[fold(h)]; if (k) o[k] = r[h]; }); return o; });
  }
  /** Excel (theo mẫu) → bundle. sheets: { contracts: rows, receipts?: rows } – rows dạng mảng mảng (dòng tiêu đề) */
  function fromSheets(sheets, opt) {
    opt = opt || {};
    // V5.9.1: tệp không đúng mẫu (vd chọn nhầm tệp báo cáo) → 1 thông báo rõ ràng, không liệt kê hàng trăm lỗi "thiếu số tiền"
    var kind = excelKind(opt.sheetNames || ['Hợp đồng'], sheets.contracts);
    if (kind !== 'template') throw wrongFile(kind);
    var b = emptyBundle('excel', opt.file), rows = rowsByHeader(sheets.contracts, TPL.contracts).slice(0, MAX_ROWS), byCode = {};
    if (!rows.length) throw new Error('Không thấy dòng dữ liệu trong sheet "Hợp đồng" của mẫu nhập. Tải mẫu nhập và điền theo mẫu.');
    var custs = {}, n = 0;
    rows.forEach(function (o, i) {
      var line = i + 2, code = str(o.code, 80), ref = safeId(o.ref), name = str(o.name, 400), cust = str(o.customer, 300);
      if (!code && !name && !cust) return;
      var key = ref || 'xl_' + (code ? fold(code).replace(/[^\w]+/g, '_').slice(0, 60) : 'row' + line);
      var crmId = /^crm_/.test(ref) ? ref.slice(4) : '';
      var gross = money(o.grossValue), disc = money(o.discount) || 0, vatS = str(o.vatRate, 40).replace('%', '').replace(',', '.'), vatN = typeof o.vatRate === 'number' ? o.vatRate : Number(vatS),
        // 0,05 / 0,08 / 0,1 (ô định dạng %) = 5 / 8 / 10 %; số khác giữ nguyên là % (VAT hỗn hợp có thể < 1 %)
        vat = /^(0|5|8|10|KCT)$/i.test(vatS) ? vatS.toUpperCase() : (vatS && isFinite(vatN) ? vatOfPct([0.05, 0.08, 0.1].indexOf(vatN) >= 0 ? vatN * 100 : vatN) : '8'), adj = money(o.adjust) || 0, total = money(o.total);
      if (gross == null && total != null) { var pct = vat === 'KCT' ? 0 : Number(vat) || 0; gross = Math.round((total) / (1 + pct / 100)) - adj + disc; }
      if (gross == null) { warn(b, { level: 'error', kind: 'excel_money', table: 'Excel', code: code || 'dòng ' + line, text: 'Dòng ' + line + ': thiếu "Giá trị trước chiết khấu" và "Tổng sau VAT" – bỏ qua.' }); return; }
      var st = CONTRACT_STATUSES.filter(function (s) { return fold(s) === fold(o.status); })[0];
      var sd = parseDay(o.signDate);
      if (o.signDate && !sd) warn(b, { level: 'warn', kind: 'excel_date', table: 'Excel', code: code, text: 'Dòng ' + line + ': ngày ký "' + str(o.signDate, 20) + '" không hợp lệ (dd/mm/yyyy).' });
      var stages = [];
      ['stage1', 'stage2', 'stage3', 'stage4'].forEach(function (k, j) { var a = money(o[k]); if (a) stages.push({ no: j + 1, label: 'Đợt ' + (j + 1), amount: a }); });
      var ck = cust ? fold(cust) : '';
      if (cust && !custs[ck]) { custs[ck] = { larkId: 'xlk_' + ck.replace(/[^\w]+/g, '_').slice(0, 50), name: cust, taxCode: str(o.taxCode, 40).replace(/[^\d-]/g, ''), brands: [], projects: [], owner: str(o.sales, 120) }; b.customers.push(custs[ck]); }
      var ctLark = '';
      if (str(o.contactName, 200) && cust) { ctLark = 'xlc_' + (ck + '_' + fold(o.contactName)).replace(/[^\w]+/g, '_').slice(0, 55); if (!b.contacts.some(function (x) { return x.larkId === ctLark; })) b.contacts.push({ larkId: ctLark, name: str(o.contactName, 200), phone: str(o.contactPhone, 60), customerLarkId: custs[ck].larkId }); }
      var c = { larkId: key, code: code, name: name || ('Hợp đồng ' + cust), quote: str(o.quote, 40), customerLarkId: cust ? custs[ck].larkId : '', contactLarkId: ctLark, customer: cust, contactName: str(o.contactName, 200),
        sales: str(o.sales, 120), account: str(o.account, 120), preparer: str(o.preparer, 120), signDate: sd, grossValue: gross, discount: disc, vatRate: vat === 'KCT' ? 'KCT' : vat, adjust: adj, total: total || 0,
        stages: stages, months: [], scanLink: safeUrl(o.scanLink), folderLink: safeUrl(o.folderLink), acceptanceLink: safeUrl(o.acceptanceLink), note: str(o.note, 1000),
        contractType: /khong/.test(fold(o.contractType)) ? 'nocontract' : 'contract', excelRef: ref, crmId: crmId };
      c.status = st || (sd ? 'Đã ký' : 'Nháp');
      c.year = sd ? sd.slice(0, 4) : '';
      var mm = money5(c);
      if (total != null && total > 0) {
        // "Tổng sau VAT" là số chốt: tiền thuế = tổng − (trước VAT + phát sinh) → xuất ra rồi nhập lại giữ đúng từng đồng (VAT hỗn hợp)
        var base0 = Math.max(0, gross - disc), tax0 = total - base0 - adj;
        if (Math.abs(mm.total - total) > Math.max(1000, total * 0.02)) warn(b, { level: 'warn', kind: 'excel_total', table: 'Excel', code: code, text: 'Dòng ' + line + ': "Tổng sau VAT" ' + fmtN(total) + ' lệch giá trị tính theo VAT % (' + fmtN(mm.total) + ') – CRM giữ "Tổng sau VAT", kiểm tra lại VAT.' });
        if (tax0 >= 0) { if (adj) c.taxOverride = tax0; else c.taxAmount = tax0; }
      }
      if (code && byCode[code]) warn(b, { level: 'warn', kind: 'dup_code', table: 'Excel', code: code, text: 'Mã HĐ ' + code + ' lặp lại trong tệp (dòng ' + line + ').' });
      byCode[code || key] = c; b.contracts.push(c); n++;
    });
    rowsByHeader(sheets.receipts, TPL.receipts).slice(0, MAX_ROWS).forEach(function (o, i) {
      var line = i + 2, code = str(o.contractCode, 80), c = byCode[code], amount = money(o.amount);
      if (!code && !amount) return;
      if (!c) { warn(b, { level: 'error', kind: 'broken_link', table: 'Excel', code: code, text: 'Phiếu thu dòng ' + line + ': mã HĐ "' + code + '" không có trong sheet Hợp đồng – bỏ qua.' }); return; }
      if (!(amount > 0)) { warn(b, { level: 'error', kind: 'receipt_amount', table: 'Excel', code: code, text: 'Phiếu thu dòng ' + line + ': số tiền không hợp lệ – bỏ qua.' }); return; }
      var date = parseDay(o.date), ref = safeId(o.ref);
      b.receipts.push({ larkId: ref || ('xlr_' + c.larkId.slice(0, 30) + '_' + line), excelRef: ref, crmId: /^crm_/.test(ref) ? ref.slice(4) : '', contractLarkId: c.larkId, stageLabel: str(o.stageLabel, 60), date: date, amount: amount, method: METHOD(o.method), payer: c.customer, invoiceDate: parseDay(o.invoiceDate),
        noInvoice: /^(x|1|co|có|true)$/i.test(str(o.noInvoice, 10)), note: str(o.note, 500), paid: !!date, name: str(o.note, 300) });
    });
    finish(b);
    return b;
  }

  // ------------------------------------------------------------------ làm sạch bundle (máy chủ)
  var SPEC = {
    customers: { s: ['larkId:60', 'larkNo:20', 'name:300', 'legalName:300', 'taxCode:40', 'address:500', 'invoiceEmail:300', 'mailTo:300', 'owner:120', 'larkStatus:40', 'created:10', 'region:40', 'city:80'], a: ['brands', 'projects'] },
    contacts: { s: ['larkId:60', 'name:200', 'phone:60', 'email:200', 'position:120', 'department:120', 'note:1000', 'birthday:10', 'closeness:40', 'customerLarkId:60', 'owner:120', 'created:10'], n: ['birthYear'] },
    deals: { s: ['larkId:60', 'quote:40', 'name:400', 'project:300', 'customerLarkId:60', 'contactLarkId:60', 'projectLarkId:60', 'vatRate:20', 'status:20', 'larkStatus:40', 'origin:40', 'sales:120', 'sales2:120', 'account:120', 'created:10', 'closedDate:10', 'deadline:10', 'quotationDoc:1000', 'brief:1000', 'dealType:40', 'lostReason:200', 'larkContractStatus:60', 'security:40', 'brand:40'], n: ['price', 'discount', 'vatAmount', 'mktDiscount'], a: ['services'] },
    contracts: { s: ['larkId:60', 'code:80', 'name:400', 'quote:40', 'dealLarkId:60', 'customerLarkId:60', 'contactLarkId:60', 'customer:300', 'contactName:300', 'sales:120', 'sales2:120', 'account:120', 'preparer:120', 'signDate:10', 'created:10', 'vatRate:20', 'scanLink:1000', 'folderLink:1000', 'acceptanceLink:1000', 'larkContractStatus:60', 'larkFlow:60', 'larkFlowNoContract:60', 'dealType:40', 'brand:40', 'contractType:12', 'status:20', 'year:4', 'note:1000', 'excelRef:60', 'crmId:60'],
      n: ['grossValue', 'discount', 'preVat', 'taxAmount', 'taxOverride', 'total', 'adjust', 'actualPre', 'actualTotal', 'larkPaid', 'larkLeft', 'larkPending', 'stageCount'], b: ['urgent'] },
    receipts: { s: ['larkId:60', 'name:400', 'contractLarkId:60', 'stageLabel:60', 'date:10', 'created:10', 'method:40', 'methodRaw:60', 'payer:300', 'invoiceStatus:40', 'invoiceDate:10', 'invoiceContent:1000', 'docsStatus:80', 'preparer:120', 'larkFlow:40', 'larkInvoiceFlow:40', 'customerLarkId:60', 'note:500', 'excelRef:60', 'crmId:60'],
      n: ['amount', 'preTax', 'taxAmount', 'vatPct'], b: ['noInvoice', 'paid', 'invalid'] }
  };
  var DATE_F = { created: 1, birthday: 1, closedDate: 1, deadline: 1, signDate: 1, date: 1, invoiceDate: 1 };
  function cleanRec(x, sp) {
    var o = {};
    (sp.s || []).forEach(function (k) { var p = k.split(':'), v = str(x && x[p[0]], Number(p[1])); if (DATE_F[p[0]]) v = d10(v); if (/Link$|^quotationDoc$/.test(p[0])) v = safeUrl(v); if (/LarkId$|^larkId$|^crmId$/.test(p[0])) v = safeId(v); if (v) o[p[0]] = v; });
    (sp.n || []).forEach(function (k) { var v = x && x[k]; if (v != null && v !== '') { v = Number(v); if (isFinite(v) && Math.abs(v) < 1e14) o[k] = Math.round(v * 100) / 100; } });
    (sp.b || []).forEach(function (k) { if (x && x[k] === true) o[k] = true; });
    (sp.a || []).forEach(function (k) { o[k] = list(x && x[k]).slice(0, 30).map(function (v) { return str(v, 200); }).filter(Boolean); });
    return o;
  }
  /** Làm sạch bundle nhận từ trình duyệt (Excel) / sinh ra từ .base: chỉ giữ trường biết trước, giới hạn số lượng & độ dài */
  function sanitize(b) {
    if (!b || typeof b !== 'object') throw new Error('Dữ liệu nhập không hợp lệ.');
    var o = emptyBundle(b.source === 'excel' ? 'excel' : SOURCE, b.file);
    ['customers', 'contacts', 'deals', 'contracts', 'receipts'].forEach(function (k) {
      var seen = {};
      o[k] = list(b[k]).slice(0, MAX_ROWS).map(function (x) { return cleanRec(x, SPEC[k]); }).filter(function (x) { if (!x.larkId || seen[x.larkId]) return false; seen[x.larkId] = 1; return true; });
    });
    o.contracts.forEach(function (c, i) {
      var src = list(b.contracts).filter(function (x) { return x && safeId(x.larkId) === c.larkId; })[0] || {};
      c.stages = list(src.stages).slice(0, 12).map(function (s, j) { return { no: Math.max(1, Math.min(12, Math.round(Number(s && s.no) || j + 1))), label: str(s && s.label, 60) || 'Đợt ' + (j + 1), amount: money(s && s.amount) || 0 }; }).filter(function (s) { return s.amount; });
      c.months = list(src.months).slice(0, 36).map(function (m) { return { ym: /^\d{4}-\d{2}$/.test(String(m && m.ym)) ? m.ym : '', amount: money(m && m.amount) || 0 }; }).filter(function (m) { return m.ym && m.amount > 0; });
      if (CONTRACT_STATUSES.indexOf(c.status) < 0) c.status = c.signDate ? 'Đã ký' : 'Nháp';
      if (c.contractType !== 'nocontract') c.contractType = 'contract';
      if (!/^(0|5|8|10|KCT|\d{1,2}(\.\d+)?)$/.test(String(c.vatRate || ''))) c.vatRate = '8';
      c.year = c.signDate ? c.signDate.slice(0, 4) : '';
      c.stages.forEach(function () {}); c.grossValue = Math.max(0, c.grossValue || 0); c.discount = Math.max(0, c.discount || 0);
    });
    o.deals.forEach(function (d) { if (['Brief', 'Báo giá', 'Chờ chốt', 'Chốt', 'Hoàn thành', 'Pending', 'Thất bại'].indexOf(d.status) < 0) d.status = 'Brief'; if (!/^QUOTE\d+$/.test(d.quote || '')) d.quote = ''; });
    o.receipts.forEach(function (r) { r.method = METHOD(r.method); r.paid = !!r.date; });
    o.warnings = list(b.warnings).slice(0, 5000).map(function (w) { return { level: ['error', 'warn', 'info'].indexOf(w && w.level) >= 0 ? w.level : 'info', kind: str(w && w.kind, 30), table: str(w && w.table, 40), larkId: safeId(w && w.larkId), code: str(w && w.code, 120), text: str(w && w.text, 400) }; });
    o.people = list(b.people).slice(0, 500).map(function (p) { return { name: str(p && p.name, 120), roles: list(p && p.roles).slice(0, 10).map(function (r) { return str(r, 60); }), count: Math.round(Number(p && p.count) || 0) }; }).filter(function (p) { return p.name; });
    o.tables = {}; Object.keys(b.tables || {}).slice(0, 60).forEach(function (k) { o.tables[str(k, 80)] = Math.round(Number(b.tables[k]) || 0); });
    o.projects = list(b.projects).slice(0, MAX_ROWS).map(function (p) { return { larkId: safeId(p && p.larkId), name: str(p && p.name, 300), region: str(p && p.region, 40), area: str(p && p.area, 80), segment: str(p && p.segment, 80), status: str(p && p.status, 60) }; });
    if (!o.people.length) { var ps = {}; o.contracts.forEach(function (c) { ['sales', 'sales2', 'account', 'preparer'].forEach(function (k) { if (c[k]) ps[c[k]] = (ps[c[k]] || 0) + 1; }); }); o.people = Object.keys(ps).map(function (n) { return { name: n, roles: [], count: ps[n] }; }); }
    finish(o);
    o.warnings = o.warnings.filter(function (w, i, a) { return a.findIndex(function (y) { return y.kind === w.kind && y.larkId === w.larkId && y.text === w.text; }) === i; });
    o.stats.warnings = countBy(o.warnings, 'kind'); o.stats.levels = countBy(o.warnings, 'level');
    return o;
  }

  // ------------------------------------------------------------------ so khớp & dựng bản ghi CRM
  var MODES = ['skip', 'fill', 'overwrite'];
  var normTax = function (s) { return String(s || '').replace(/\D/g, ''); };
  var normPhone = function (s) { var d = String(s || '').replace(/\D/g, ''); if (d.indexOf('84') === 0 && d.length >= 11) d = '0' + d.slice(2); return d.length >= 8 ? d : ''; };
  var normName = function (s) { return fold(s).replace(/\b(cong ty|cty|tnhh|co phan|cp|jsc|ltd|tap doan)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); };
  /** Khớp người (Sales / Account / Người làm) với tài khoản CRM theo họ tên (không dấu, không phân biệt hoa thường) hoặc tên đăng nhập */
  function peopleMatcher(users) {
    var m = {}; list(users).forEach(function (u) { if (!u) return; [u.name, u.username].forEach(function (n) { var k = fold(n); if (k && !m[k]) m[k] = u; }); });
    return function (name) { var k = fold(name); return k ? (m[k] || null) : null; };
  }
  /**
   * cur: { customers, contacts, deals, contracts, receipts } (dữ liệu CRM hiện có); users: [{id,name,username,role}]
   * opt: { mode, years: ['2026','2025','none'] | null (tất cả), toLedger (bool), importId, by (họ tên), now (ISO), today, idBase (số) }
   * → { counts, upserts:{key:[bản ghi]}, created:{key:[id]}, before:{key:[bản ghi cũ]}, warnings, people, totals }
   */
  function plan(bundle, cur, users, opt) {
    opt = opt || {};
    var mode = MODES.indexOf(opt.mode) >= 0 ? opt.mode : 'skip', nowIso = opt.now || new Date().toISOString(), day = opt.today || today(), by = str(opt.by, 120) || 'Nhập dữ liệu', importId = safeId(opt.importId) || ('imp' + Date.now().toString(36));
    var yearSet = opt.years && list(opt.years).length ? list(opt.years).map(String) : null;
    var toLedger = opt.toLedger !== false;
    var source = bundle.source === 'excel' ? 'excel' : SOURCE;
    cur = cur || {};
    var C = { customers: list(cur.customers), contacts: list(cur.contacts), deals: list(cur.deals), contracts: list(cur.contracts), receipts: list(cur.receipts) };
    var person = peopleMatcher(users);
    var out = { importId: importId, mode: mode, source: source, counts: {}, upserts: { customers: [], contacts: [], deals: [], contracts: [], receipts: [] }, created: { customers: [], contacts: [], deals: [], contracts: [], receipts: [] }, before: { customers: [], contacts: [], deals: [], contracts: [], receipts: [] }, warnings: list(bundle.warnings).slice(), people: [], totals: {}, sample: {} };
    ['customers', 'contacts', 'deals', 'contracts', 'receipts'].forEach(function (k) { out.counts[k] = { total: 0, new: 0, dup: 0, update: 0, skip: 0, error: 0, refresh: 0 }; });
    // V5.9.1: "Cập nhật số liệu từ Lark" – HĐ đã có (cùng larkId) được cập nhật trường TIỀN / phát sinh / larkRef ở MỌI chế độ
    var refresh = opt.refresh === true && source !== 'excel';
    var REFRESH = ['grossValue', 'discount', 'value', 'vatRate', 'vatAmount', 'total', 'acceptance', 'acceptanceTotal', 'larkRef', 'larkPaid', 'larkLeft'];
    out.refresh = refresh;
    // --- người
    var pm = {};
    list(bundle.people).forEach(function (p) { var u = person(p.name); pm[fold(p.name)] = u; out.people.push({ name: p.name, roles: p.roles || [], count: p.count || 0, matched: !!u, user: u ? u.name : '', role: u ? u.role : '' }); });
    var nameOf = function (n) { if (!n) return ''; var u = pm[fold(n)] !== undefined ? pm[fold(n)] : person(n); return u ? u.name : n; };
    // --- lọc năm ký
    var inYear = function (c) { if (!yearSet) return true; return yearSet.indexOf(c.year || 'none') >= 0; };
    var contracts = list(bundle.contracts).filter(inYear);
    var cSet = {}; contracts.forEach(function (c) { cSet[c.larkId] = 1; });
    var receipts = list(bundle.receipts).filter(function (r) { return cSet[r.contractLarkId] || (!yearSet && r.invalid); });
    var dealsAll = list(bundle.deals), dealNeed = {};
    contracts.forEach(function (c) { if (c.dealLarkId) dealNeed[c.dealLarkId] = 1; });
    var deals = dealsAll.filter(function (d) { if (!yearSet) return true; if (dealNeed[d.larkId]) return true; var hasC = list(bundle.contracts).some(function (c) { return c.dealLarkId === d.larkId; }); return !hasC && yearSet.indexOf((d.created || '').slice(0, 4) || 'none') >= 0; });
    var custNeed = {}, contNeed = {};
    deals.forEach(function (d) { if (d.customerLarkId) custNeed[d.customerLarkId] = 1; if (d.contactLarkId) contNeed[d.contactLarkId] = 1; });
    contracts.forEach(function (c) { if (c.customerLarkId) custNeed[c.customerLarkId] = 1; if (c.contactLarkId) contNeed[c.contactLarkId] = 1; });
    var contacts = list(bundle.contacts).filter(function (x) { return !yearSet || contNeed[x.larkId]; });
    contacts.forEach(function (x) { if (x.customerLarkId) custNeed[x.customerLarkId] = 1; });
    var customers = list(bundle.customers).filter(function (x) { return !yearSet || custNeed[x.larkId]; });

    // --- chỉ mục dữ liệu CRM hiện có
    var idx = function (arr, keyFn) { var m = {}; arr.forEach(function (x) { var k = keyFn(x); if (k && !m[k]) m[k] = x; }); return m; };
    // Lark: khớp mã / MST / tên chỉ với bản ghi CRM CHƯA có larkId (2 bản ghi Lark cùng MST vẫn tách riêng);
    // Excel: khớp với mọi bản ghi (dữ liệu xuất ra từ CRM rồi nhập lại, hoặc khách đã nhập từ Lark)
    var noLark = source === 'excel' ? function () { return true; } : function (x) { return !x.larkId; };
    var I = {
      cusLark: idx(C.customers, function (x) { return x.larkId; }), cusTax: idx(C.customers.filter(noLark), function (x) { return normTax(x.taxCode).length >= 8 ? normTax(x.taxCode) : ''; }), cusName: idx(C.customers.filter(noLark), function (x) { return normName(x.name); }),
      conLark: idx(C.contacts, function (x) { return x.larkId; }), conPhone: idx(C.contacts.filter(noLark), function (x) { return normPhone(x.phone); }), conMail: idx(C.contacts.filter(noLark), function (x) { return fold(x.email); }), conName: idx(C.contacts.filter(noLark), function (x) { return x.customerId != null && x.customerId !== '' && x.name ? x.customerId + '|' + normName(x.name) : ''; }),
      dealLark: idx(C.deals, function (x) { return x.larkId; }), dealQuote: idx(C.deals.filter(noLark), function (x) { return /^QUOTE\d+$/.test(x.quote || '') ? x.quote : ''; }),
      ctLark: idx(C.contracts, function (x) { return x.larkId; }), ctCode: idx(C.contracts.filter(noLark), function (x) { return fold(x.code); }), ctQuote: idx(C.contracts.filter(noLark), function (x) { return x.status !== 'Đã huỷ' ? fold(x.quote) : ''; }),
      rcLark: idx(C.receipts, function (x) { return x.larkId; })
    };
    var used = { customers: {}, contacts: {}, deals: {}, contracts: {}, receipts: {} };
    /** Ghi lại cách khớp (để người nhập kiểm tra trong xem trước) – trả về bản ghi khớp hoặc null */
    out.matches = [];
    var hit = function (key, x, list2) { for (var i = 0; i < list2.length; i++) { var m = list2[i]; if (m[1]) { if (out.matches.length < 400 && m[0] !== 'larkId') out.matches.push({ key: key, by: m[0], file: str(x.code || x.quote || x.name || x.larkId, 120), crm: str(m[1].code || m[1].quote || m[1].name || m[1].id, 120), crmId: String(m[1].id) }); return m[1]; } } return null; };
    var sameCust = function (crmName, lid) { var k = list(bundle.customers).filter(function (y) { return y.larkId === lid; })[0]; return !!k && !!crmName && (normName(crmName) === normName(k.name) || (k.legalName && normName(crmName) === normName(k.legalName))); };
    var idSeq = Math.max(Number(opt.idBase) || Date.now() * 1000, 1);
    var numId = function (arr) { var have = {}; arr.forEach(function (x) { have[String(x.id)] = 1; }); return function () { var id; do { id = idSeq++; } while (have[String(id)]); have[String(id)] = 1; return id; }; };
    var newCusId = numId(C.customers), newConId = numId(C.contacts), newDealId = numId(C.deals);
    var stamp = { importSource: source, importId: importId, importedAt: nowIso, importedBy: by };
    // so sánh bỏ qua dấu thời gian / người ghi của chính lần nhập (nhập lại cùng tệp ở chế độ Ghi đè không đổi gì)
    var VOL = { at: 1, by: 1, cancelledAt: 1, importedAt: 1, importedBy: 1, importId: 1, expectedHistory: 1 };
    var strip = function (v) { if (Array.isArray(v)) return v.map(strip); if (v && typeof v === 'object') { var o = {}; Object.keys(v).forEach(function (k) { if (!VOL[k]) o[k] = strip(v[k]); }); return o; } return v; };
    var same = function (a, b) { return JSON.stringify(strip(a)) === JSON.stringify(strip(b)); };
    var empty = function (v) { return v == null || v === '' || (Array.isArray(v) && !v.length); };
    /** Áp chế độ trùng lên bản ghi CRM đang có: fill = chỉ điền trường trống; overwrite = ghi đè trường nhập (giữ id, liên kết, trường máy chủ) */
    function merge(key, prev, rec, protect, force) {
      var nx = JSON.parse(JSON.stringify(prev)), changed = [];
      Object.keys(rec).forEach(function (f) {
        if (f === 'id' || (protect && protect.indexOf(f) >= 0) || (VOL[f] && !empty(nx[f]))) return;
        var v = rec[f], forced = !!force && force.indexOf(f) >= 0;
        if (!forced) { if (mode === 'skip' || empty(v)) return; if (mode === 'fill' && !empty(nx[f])) return; }
        else if (v === undefined) return;
        if (same(nx[f], v)) return;
        nx[f] = v; changed.push(f);
      });
      if (key === 'contracts' && nx.vatManual !== undefined && (changed.indexOf('vatRate') >= 0 || changed.indexOf('vatAmount') >= 0)) { delete nx.vatManual; changed.push('vatManual'); } // V5.10: tiền thuế theo nguồn nhập thay cho VAT tự nhập
      if (source !== 'excel' && !nx.larkId && rec.larkId) { nx.larkId = rec.larkId; if (changed.indexOf('larkId') < 0) changed.push('larkId'); }
      if (source === 'excel') nx.larkId = prev.larkId; // không gắn mã tham chiếu Excel lên bản ghi đã có
      if (nx.larkId === undefined) delete nx.larkId;
      return { rec: nx, changed: changed };
    }
    function put(key, prev, rec, protect, force) {
      var cnt = out.counts[key]; cnt.total++;
      // 2 bản ghi trong tệp cùng khớp 1 bản ghi CRM (vd khách trùng MST theo 2 thương hiệu) → bản sau tạo mới, giữ đúng như nguồn
      if (prev && used[key][String(prev.id)] && rec.larkId && prev.larkId !== rec.larkId) { prev = null; if (typeof rec.id === 'number') rec.id = (key === 'customers' ? newCusId : key === 'contacts' ? newConId : newDealId)(); else if (key === 'contracts' || key === 'receipts') rec.id = (key === 'contracts' ? 'hd_lk_' : 'pt_lk_') + safeId(rec.larkId).slice(0, 40); }
      if (!prev) { out.upserts[key].push(rec); out.created[key].push(rec.id); cnt.new++; used[key][String(rec.id)] = 1; return rec; }
      cnt.dup++;
      used[key][String(prev.id)] = 1;
      if (mode === 'skip' && !force) { cnt.skip++; return prev; }
      var m = merge(key, prev, rec, protect, force);
      if (!m.changed.length) { cnt.skip++; return prev; }
      var onlyForced = !!force && m.changed.every(function (f) { return force.indexOf(f) >= 0; });
      m.rec.importLog = list(prev.importLog).concat([{ at: nowIso, by: by, importId: importId, mode: onlyForced && mode !== 'overwrite' ? 'refresh' : mode, fields: m.changed.slice(0, 40) }]).slice(-20);
      out.upserts[key].push(m.rec); out.before[key].push(prev); cnt.update++; if (onlyForced) cnt.refresh = (cnt.refresh || 0) + 1;
      return m.rec;
    }
    var ctCands = function (x) { var cq = x.quote && (I.ctQuote[fold(x.quote)] || null); return [['mã tham chiếu', x.crmId && C.contracts.filter(function (y) { return String(y.id) === x.crmId; })[0]], ['larkId', I.ctLark[x.larkId]], ['mã HĐ', x.code && I.ctCode[fold(x.code)]], ['mã Quote', cq && (source === 'excel' || sameCust(cq.customer, x.customerLarkId)) ? cq : null]]; };
    if (source === 'excel') {
      // Excel: chỉ tạo khách hàng / liên hệ cho hợp đồng MỚI (HĐ đã có trong CRM giữ khách đang gắn; khách khớp theo MST / tên vẫn được dùng)
      var needC = {}, needT = {};
      contracts.forEach(function (x) { if (!ctCands(x).some(function (m) { return m[1]; })) { if (x.customerLarkId) needC[x.customerLarkId] = 1; if (x.contactLarkId) needT[x.contactLarkId] = 1; } });
      var cusTry = function (x) { return (normTax(x.taxCode).length >= 8 && I.cusTax[normTax(x.taxCode)]) || I.cusName[normName(x.name)]; };
      customers = customers.filter(function (x) { return needC[x.larkId] || cusTry(x); });
      contacts = contacts.filter(function (x) { return needT[x.larkId]; });
    }
    // --- khách hàng
    var cusMap = {};
    customers.forEach(function (x) {
      var prev = hit('customers', x, [['larkId', I.cusLark[x.larkId]], ['MST', normTax(x.taxCode).length >= 8 && I.cusTax[normTax(x.taxCode)]], ['tên', I.cusName[normName(x.name)]], ['tên công ty', x.legalName && I.cusName[normName(x.legalName)]]]);
      var noteBits = [x.legalName && x.legalName !== x.name ? 'Tên công ty: ' + x.legalName : '', x.invoiceEmail ? 'Email nhận hoá đơn: ' + x.invoiceEmail : '', x.mailTo ? 'Nhận thư từ: ' + x.mailTo : '', x.projects && x.projects.length ? 'Dự án BĐS: ' + x.projects.join(', ') : '', x.larkNo ? 'Mã KH Lark: ' + x.larkNo : ''].filter(Boolean);
      var rec = Object.assign({ id: prev ? prev.id : newCusId(), name: x.name, type: 'Chủ đầu tư', taxCode: x.taxCode || '', address: x.address || '', email: x.invoiceEmail || '', region: /bac/.test(fold(x.region)) ? 'Miền Bắc' : /trung/.test(fold(x.region)) ? 'Miền Trung' : x.region ? 'Miền Nam' : '', city: x.city || '',
        owner: nameOf(x.owner), brands: x.brands && x.brands.length ? x.brands : ['Goku'], note: noteBits.join('\n'), legalName: x.legalName || '', invoiceEmail: x.invoiceEmail || '', code: x.larkNo ? 'KH' + x.larkNo : '', projectNames: x.projects || [],
        larkId: x.larkId, larkStatus: x.larkStatus || '', createdAt: x.created ? x.created + 'T00:00:00.000Z' : nowIso, createdBy: by }, stamp);
      if (source === 'excel' && prev) { out.counts.customers.total++; out.counts.customers.dup++; out.counts.customers.skip++; cusMap[x.larkId] = prev; return; } // Excel chỉ dùng để tìm khách, không sửa hồ sơ khách
      cusMap[x.larkId] = put('customers', prev, rec, ['createdAt', 'createdBy', 'importSource', 'importId', 'importedAt', 'importedBy']);
    });
    var cusOf = function (lid) { return lid ? cusMap[lid] || I.cusLark[lid] || null : null; };
    // --- liên hệ
    var conMap = {};
    contacts.forEach(function (x) {
      var k = cusOf(x.customerLarkId);
      var prev = hit('contacts', x, [['larkId', I.conLark[x.larkId]], ['SĐT', normPhone(x.phone) && I.conPhone[normPhone(x.phone)]], ['email', x.email && I.conMail[fold(x.email)]], ['tên + khách hàng', k && x.name && I.conName[k.id + '|' + normName(x.name)]]]);
      var note = [x.note, x.closeness ? 'Mức độ thân thiết: ' + x.closeness : '', x.birthday ? 'Sinh nhật: ' + x.birthday.split('-').reverse().join('/') : (x.birthYear ? 'Năm sinh: ' + x.birthYear : '')].filter(Boolean).join('\n');
      var rec = Object.assign({ id: prev ? prev.id : newConId(), name: x.name, position: x.position || '', department: x.department || '', phone: x.phone || '', email: x.email || '', note: note, customerId: k ? k.id : '', company: k ? k.name : '',
        owner: nameOf(x.owner), birthday: x.birthday || '', birthYear: x.birthYear || '', closeness: x.closeness || '', larkId: x.larkId, createdAt: x.created ? x.created + 'T00:00:00.000Z' : nowIso, createdBy: by }, stamp);
      if (source === 'excel' && prev) { out.counts.contacts.total++; out.counts.contacts.dup++; out.counts.contacts.skip++; conMap[x.larkId] = prev; return; }
      conMap[x.larkId] = put('contacts', prev, rec, ['createdAt', 'createdBy', 'importSource', 'importId', 'importedAt', 'importedBy']);
    });
    var conOf = function (lid) { return lid ? conMap[lid] || I.conLark[lid] || null : null; };
    // --- cơ hội
    var dealMap = {};
    deals.forEach(function (x) {
      // mã Quote CRM có thể trùng số với Lark (đánh số riêng) → chỉ khớp khi cùng khách hàng
      var dq = x.quote && I.dealQuote[x.quote];
      var prev = hit('deals', x, [['larkId', I.dealLark[x.larkId]], ['mã Quote', dq && (source === 'excel' || sameCust(dq.customer, x.customerLarkId)) ? dq : null]]);
      var k = cusOf(x.customerLarkId), ct = conOf(x.contactLarkId), svc = list(x.services).join(', ');
      var closed = ['Chốt', 'Hoàn thành'].indexOf(x.status) >= 0 ? (x.closedDate || x.created || day) : '';
      var hist = [{ at: nowIso, text: 'Nhập từ ' + (source === 'excel' ? 'Excel' : 'Lark Base') + ' (trạng thái Lark: ' + (x.larkStatus || x.status) + ')' + (x.lostReason ? ' · Lý do không chốt: ' + x.lostReason : '') }];
      var rec = Object.assign({ id: prev ? prev.id : newDealId(), quote: x.quote || '', name: x.name, customer: k ? k.name : '', customerId: k ? k.id : '', contact: ct ? ct.name : '', contactId: ct ? ct.id : '',
        sales: nameOf(x.sales), sales2: nameOf(x.sales2), account: nameOf(x.account), status: x.status, service: svc || 'Khác', brand: x.brand || 'Goku', year: (x.created || day).slice(0, 4),
        price: x.price || 0, discount: x.discount || 0, refund: 0, vat: /^(0|5|8|10)$/.test(x.vatRate) ? x.vatRate : '8', serviceItems: [{ id: 1, service: svc || 'Khác', amount: x.price || 0, vat: /^(0|5|8|10)$/.test(x.vatRate) ? x.vatRate : '8' }],
        origin: x.origin || 'Sales / Quan hệ', created: x.created || day, createdAt: (x.created || day) + 'T00:00:00.000Z', createdBy: by, deadline: x.deadline || '', quotationDoc: x.quotationDoc || '', brief: x.brief || '',
        projectId: '', projectName: x.project || '', dealType: x.dealType || '', lostReason: x.lostReason || '', mktDiscount: x.mktDiscount || 0, larkStatus: x.larkStatus || '', larkContractStatus: x.larkContractStatus || '', notes: [], history: hist, larkId: x.larkId }, stamp);
      if (closed) rec.closedAt = closed + 'T00:00:00.000Z';
      dealMap[x.larkId] = put('deals', prev, rec, ['createdAt', 'createdBy', 'history', 'notes', 'importSource', 'importId', 'importedAt', 'importedBy', 'closedAt', 'acceptanceAdjust', 'priceAfterAcceptance']);
    });
    var dealOf = function (lid) { return lid ? dealMap[lid] || I.dealLark[lid] || null : null; };
    // --- hợp đồng
    var ctMap = {}, rcByC = {};
    receipts.forEach(function (r) { if (!r.invalid) (rcByC[r.contractLarkId] = rcByC[r.contractLarkId] || []).push(r); });
    var codesUsed = {}; C.contracts.forEach(function (c) { if (c.code) codesUsed[fold(c.code)] = 1; });
    contracts.forEach(function (x) {
      var prev = hit('contracts', x, ctCands(x));
      var d = dealOf(x.dealLarkId), k = cusOf(x.customerLarkId) || (d && d.customerId ? C.customers.filter(function (y) { return String(y.id) === String(d.customerId); })[0] : null), ct = conOf(x.contactLarkId);
      var m = money5(x), lab = x.code || x.quote || x.larkId;
      var code = x.code || (x.quote ? 'Goku/' + x.quote : 'LARK-' + x.larkId.slice(-8));
      // giai đoạn thanh toán (V5.8): Đợt 1..n theo số tiền Lark; thiếu → 1 đợt 100%; tổng đợt < tổng HĐ → thêm "Phần còn lại"
      var st = list(x.stages).filter(function (s) { return s.amount > 0; }), total = m.total, sched = [];
      var rs = rcByC[x.larkId] || [];
      if (!st.length) {
        // không có số tiền từng đợt → dựng theo "Đợt N" của phiếu thu (nếu có), phần còn lại vào đợt cuối
        var byNo = {}; rs.forEach(function (r) { var n = stageNo(r.stageLabel); if (n) byNo[n] = (byNo[n] || 0) + r.amount; });
        var nos = Object.keys(byNo).map(Number).sort(function (a, b) { return a - b; });
        if (nos.length > 1) st = nos.map(function (n) { return { no: n, label: 'Đợt ' + n, amount: byNo[n] }; });
      }
      var sum = st.reduce(function (a, s) { return a + s.amount; }, 0), fromReceipts = !list(x.stages).some(function (s) { return s.amount > 0; });
      if (!st.length || !(total > 0)) sched = [{ id: 1, label: 'Thanh toán 100%', percent: 100 }];
      else {
        st.forEach(function (s, i) { sched.push({ id: s.no || i + 1, label: s.label || ('Đợt ' + (i + 1)), amount: s.amount }); });
        if (fromReceipts && total - sum > 1000) sched.push({ id: Math.max.apply(null, sched.map(function (s) { return s.id; })) + 1, label: 'Phần còn lại (chưa chia đợt)', amount: total - sum, rest: true });
        else if (Math.abs(sum - total) > 1000) { // số tiền các đợt trên Lark lệch tổng HĐ (thường là số trước VAT / trước phát sinh) → giữ TỶ LỆ các đợt
          sched.forEach(function (s) { s.amount = Math.round(s.amount * total / sum); s.scaled = true; });
        }
        var acc = 0; sched.forEach(function (s, i) { if (i < sched.length - 1) { s.percent = Math.round(s.amount / total * 1e10) / 1e8; acc += s.percent; } else s.percent = Math.round((100 - acc) * 1e8) / 1e8; });
      }
      // kế hoạch thu theo tháng (cột 6/2026…12/2026) → ngày dự kiến tiền về cuối tháng, mức tin cậy Trung bình
      var months = list(x.months).slice().sort(function (a, b) { return a.ym < b.ym ? -1 : 1; });
      sched = sched.map(function (s) {
        var o = { id: s.id, label: s.label, percent: s.percent, due: '', condition: s.rest ? 'Phần chưa có phiếu thu theo đợt trên Lark' : (s.scaled ? 'Tỷ lệ theo số tiền đợt trên Lark (tổng các đợt lệch tổng HĐ) – Sales Admin kiểm tra' : 'Nhập từ ' + (source === 'excel' ? 'Excel' : 'Lark Base') + ' – Sales Admin bổ sung căn cứ tính hạn') };
        if (s.amount != null) o.amount = Math.round(total * o.percent / 100);
        return o;
      });
      if (months.length) {
        // phân các tháng kế hoạch vào các đợt còn phải thu theo thứ tự
        // tháng kế hoạch lần lượt "phủ" phần còn phải thu của các đợt (1 tháng có thể phủ nhiều đợt)
        var paidSoFar = rs.filter(function (r) { return r.paid; }).reduce(function (a, r) { return a + r.amount; }, 0), mi = 0, mLeft = months.length ? months[0].amount : 0;
        sched.forEach(function (s) {
          var amt = Math.round(total * s.percent / 100), cov = Math.min(amt, paidSoFar); paidSoFar -= cov;
          var need = amt - cov;
          if (need <= 1 || mi >= months.length) return;
          var mo = months[mi];
          mLeft -= need;
          if (mLeft <= 1000 && mi < months.length - 1) { mi++; mLeft = months[mi].amount; }
          var y = +mo.ym.slice(0, 4), mth = +mo.ym.slice(5, 7), last = new Date(Date.UTC(y, mth, 0)).toISOString().slice(0, 10);
          s.expectedDate = last; s.confidence = 'medium'; s.expectedNote = 'Kế hoạch thu tháng ' + mth + '/' + y + ' trên Lark (' + fmtN(mo.amount) + ')';
          s.expectedHistory = [{ at: nowIso, by: by, role: 'import', fromDate: '', fromConf: '', toDate: last, toConf: 'medium', note: s.expectedNote }];
        });
      }
      var accLines = [];
      if (m.adj || m.adjVat) {
        // V5.9.1: % VAT dòng phát sinh chọn sao cho VAT phát sinh đúng từng đồng (suy từ giá trị nghiệm thu thực tế khi Lark thiếu "Tiền thuế (thay đổi)")
        var la = Math.abs(m.adj || m.adjVat), sg = (m.adj || m.adjVat) < 0 ? -1 : 1, lr = m.adj ? Number(rateFor(la, sg * m.adjVat, x.vatRate)) : 0;
        var lv = Math.round(la * lr / 100), noTax = x.taxOverride == null && x.adjust;
        accLines.push({ id: 'ps_lk_' + safeId(x.larkId).slice(-12), content: m.adj ? 'Phát sinh nghiệm thu (Lark "Phát sinh +/-")' : 'Chênh lệch giá trị nghiệm thu (Lark)', kind: sg < 0 ? 'dec' : 'inc', qty: 1, unit: '', unitPrice: la, amount: la, date: '',
          note: (x.actualTotal != null ? 'Giá trị nghiệm thu thực tế sau thuế trên Lark: ' + fmtN(x.actualTotal) : '') + (noTax ? ' · Lark chưa nhập "Tiền thuế (thay đổi)" – VAT phát sinh suy từ giá trị nghiệm thu thực tế' : ''), by: by, at: nowIso,
          vatRate: lr, vatAmount: lv, totalAmount: la + lv });
        if (!m.adj) out.warnings.push({ level: 'warn', kind: 'money_diff', table: 'Hợp đồng', larkId: x.larkId, code: lab, text: 'HĐ ' + lab + ': giá trị nghiệm thu thực tế khác "Giá sau VAT" nhưng không có "Phát sinh +/-" – ghi 1 dòng chênh lệch.' });
      }
      var note = source === 'excel' ? (x.note || '') : [x.note, x.larkFlow ? 'Luồng Lark: ' + x.larkFlow : '', x.contractType === 'nocontract' ? 'Lark: Không có hợp đồng' : '', x.larkContractStatus && x.larkContractStatus !== 'Có Hợp đồng' ? 'Trạng thái Lark: ' + x.larkContractStatus : ''].filter(Boolean).join(' · ');
      var rec = Object.assign({ id: prev ? prev.id : 'hd_lk_' + safeId(x.larkId).slice(0, 40), code: code, quote: x.quote || (d && d.quote) || '', name: x.name || (d ? 'Hợp đồng ' + d.name : 'Hợp đồng'), dealId: d ? d.id : null,
        customer: k ? k.name : (x.customer || ''), customerId: k ? k.id : '', contact: ct ? ct.name : (x.contactName || ''), contactId: ct ? ct.id : '', sales: nameOf(x.sales || (d && d.sales)), sales2: nameOf(x.sales2), account: nameOf(x.account || (d && d.account)), preparer: nameOf(x.preparer), mktOwner: '',
        contractType: x.contractType === 'nocontract' ? 'nocontract' : 'contract', invoiceRequired: x.contractType !== 'nocontract', dealType: 'auto', grossValue: m.grossValue, discount: m.discount, refund: 0, value: m.value, vatRate: m.vatRate || x.vatRate || '8', vatAmount: m.vatAmount, total: m.total,
        signDate: x.signDate || '', start: x.signDate || '', end: '', status: x.status, schedule: sched, link: x.scanLink || x.folderLink || '', scanLink: x.scanLink || '', folderLink: x.folderLink || '', acceptanceLink: x.acceptanceLink || '', note: note,
        larkFlow: x.larkFlow || '', larkPaid: x.larkPaid || 0, larkLeft: x.larkLeft != null ? x.larkLeft : null, larkContractStatus: x.larkContractStatus || '', brand: x.brand || (d && d.brand) || '', larkId: x.larkId, createdBy: by, createdAt: (x.created || x.signDate || day) + 'T00:00:00.000Z' }, stamp);
      // HĐ đã "Xong" trên Lark (Hoàn thành) → hồ sơ coi như đã hoàn thiện (không còn nằm trong "Chưa hoàn thiện hồ sơ")
      if (x.status === 'Hoàn thành') { rec.docsComplete = true; rec.docsCompleteBy = 'Nhập từ ' + (source === 'excel' ? 'Excel' : 'Lark') + ' (hợp đồng đã hoàn thành)'; rec.docsCompleteAt = nowIso; }
      if (accLines.length) { rec.acceptance = accLines; rec.acceptanceTotal = m.adj || m.adjVat; var cm = crmMoney(rec); rec.value = cm.value; rec.vatAmount = cm.vatAmount; rec.total = cm.total; }
      if (source !== 'excel') rec.larkRef = larkRefOf(x);
      var want = x.actualTotal != null && source !== 'excel' ? Math.round(x.actualTotal) : m.total;
      if (Math.abs(rec.total - want) > (m.exact ? 0 : 1000)) out.warnings.push({ level: 'warn', kind: 'money_diff', table: 'Hợp đồng', larkId: x.larkId, code: code, text: 'HĐ ' + code + ': tổng sau VAT trong CRM ' + fmtN(rec.total) + ' khác Lark ' + fmtN(want) + ' (công thức VAT phát sinh).' });
      if (['0', '5', '8', '10', 'KCT'].indexOf(String(rec.vatRate)) < 0) out.warnings.push({ level: 'info', kind: 'vat_mixed', table: 'Hợp đồng', larkId: x.larkId, code: code, text: 'HĐ ' + code + ': VAT hỗn hợp ' + (Math.round(Number(rec.vatRate) * 100) / 100) + '% (nhiều dịch vụ) – giữ đúng tiền thuế Lark; khi sửa HĐ cần chọn lại VAT.' });
      if (!prev && codesUsed[fold(code)] && x.code) { out.warnings.push({ level: 'warn', kind: 'dup_code', table: 'Hợp đồng', larkId: x.larkId, code: code, text: 'Mã HĐ ' + code + ' đã có trong CRM (hợp đồng khác) – nhập thành hợp đồng riêng, cần kiểm tra.' }); }
      codesUsed[fold(code)] = 1;
      // bản ghi đã có: không đổi lịch thanh toán / tiền khi đã có phiếu thu ngoài lần nhập (tránh lệch đối trừ)
      var protect = ['createdAt', 'createdBy', 'importSource', 'importId', 'importedAt', 'importedBy', 'payMilestones', 'payLog', 'accStep', 'accLog', 'accFiles', 'docsComplete', 'docsCompleteBy', 'docsCompleteAt', 'docsChecklist', 'commissionRate', 'commissionRateSource', 'commissionLog', 'marketingShare', 'mktRate'];
      if (prev && C.receipts.some(function (r) { return String(r.contractId) === String(prev.id) && !r.larkId && r.status !== 'Đã huỷ'; })) protect = protect.concat(['schedule', 'grossValue', 'discount', 'value', 'vatAmount', 'total', 'acceptance', 'acceptanceTotal']);
      // Excel: HĐ đã gắn khách / liên hệ thì giữ nguyên liên kết (tên khách trong Excel có thể trùng nhiều hồ sơ)
      if (prev && source === 'excel') { if (prev.customerId != null && prev.customerId !== '') protect = protect.concat(['customer', 'customerId']); if (prev.contactId != null && prev.contactId !== '') protect = protect.concat(['contact', 'contactId']); }
      if (prev) {
        // lịch giữ nguyên khi tỷ lệ các đợt không đổi hoặc Sales Admin đã nhập điều khoản V5.8 (căn cứ tính hạn) → không mất mốc / ngày hẹn
        var pcts = function (sc) { return list(sc).map(function (s2) { return Math.round((Number(s2.percent) || 0) * 100) / 100; }).join('|'); };
        if (pcts(prev.schedule) === pcts(rec.schedule) || list(prev.schedule).some(function (s2) { return s2 && s2.basis; })) rec.schedule = prev.schedule;
        // giữ % VAT / dòng phát sinh đang có nếu cho ĐÚNG cùng số tiền (tránh ghi thay đổi thừa khi nhập lại)
        var cm0 = crmMoney(rec), sameMoney = function (o) { var a = crmMoney(o); return a.value === cm0.value && a.vatAmount === cm0.vatAmount && a.total === cm0.total; };
        if (prev.vatRate != null && prev.vatRate !== '' && String(prev.vatRate) !== String(rec.vatRate) && sameMoney(Object.assign({}, rec, { vatRate: prev.vatRate }))) rec.vatRate = prev.vatRate;
        if (rec.acceptance && prev.acceptance && sameMoney(Object.assign({}, rec, { acceptance: prev.acceptance }))) rec.acceptance = prev.acceptance;
      }
      if (source === 'excel') ['larkPaid', 'larkLeft', 'larkFlow', 'larkContractStatus', 'brand'].forEach(function (f) { delete rec[f]; });
      var got = put('contracts', prev, rec, protect, prev && refresh && mode !== 'overwrite' && x.larkId && prev.larkId === x.larkId ? REFRESH : null);
      // tổng HĐ đổi khi cập nhật số liệu → số tiền từng đợt (trường hiển thị) theo tổng mới, giữ tỷ lệ %
      if (prev && got !== prev && Number(got.total) !== Number(prev.total)) got.schedule = list(got.schedule).map(function (s2) { return s2 && s2.amount != null ? Object.assign({}, s2, { amount: Math.round((Number(got.total) || 0) * (Number(s2.percent) || 0) / 100) }) : s2; });
      ctMap[x.larkId] = got;
      out.sample[x.larkId] = { code: code, label: lab };
    });
    // --- phiếu thu
    var codeMax = {};
    C.receipts.forEach(function (r) { var mm = /^PTL-(\d{4})-(\d+)$/.exec(String(r.code || '')); if (mm) codeMax[mm[1]] = Math.max(codeMax[mm[1]] || 0, +mm[2]); });
    var rsSorted = receipts.slice().sort(function (a, b) { return String(a.date || a.created || '9999') < String(b.date || b.created || '9999') ? -1 : 1; });
    rsSorted.forEach(function (x) {
      var cnt = out.counts.receipts;
      if (x.invalid) { cnt.total++; cnt.error++; return; }
      var c = ctMap[x.contractLarkId] || I.ctLark[x.contractLarkId];
      if (!c) { cnt.total++; cnt.error++; return; }
      var n = stageNo(x.stageLabel), sched = list(c.schedule), stage = n ? sched.filter(function (s) { return String(s.id) === String(n) && !/còn lại/i.test(s.label || ''); })[0] : null;
      if (!stage && sched.length === 1) stage = sched[0];
      var prev = (x.crmId && C.receipts.filter(function (y) { return String(y.id) === x.crmId; })[0]) || I.rcLark[x.larkId] || C.receipts.filter(function (r) { return !r.larkId && String(r.contractId) === String(c.id) && Math.abs((Number(r.amount) || 0) - x.amount) <= 1 && d10(r.receivedDate || r.date) === (x.date || x.created) && (!stage || String(r.stageId) === String(stage.id)); })[0] || null;
      var y = (x.date || x.created || day).slice(0, 4), code = prev ? prev.code : 'PTL-' + y + '-' + String((codeMax[y] = (codeMax[y] || 0) + 1)).padStart(4, '0');
      var paid = !!x.date, ended = !paid && /da ket thuc/.test(fold(x.larkInvoiceFlow) + ' ' + fold(x.larkFlow));
      var rec = Object.assign({ id: prev ? prev.id : 'pt_lk_' + safeId(x.larkId).slice(0, 40), code: code, contractId: c.id, stageId: stage ? stage.id : '', date: x.date || x.created || day, receivedDate: x.date || '', amount: Math.round(x.amount),
        preTax: x.preTax != null ? Math.round(x.preTax) : null, taxAmount: x.taxAmount != null ? Math.round(x.taxAmount) : null, method: x.method || 'Chuyển khoản', payer: x.payer || c.customer || '', ref: '', note: x.name || x.note || '',
        documentType: 'Thanh toán', noInvoice: !!x.noInvoice, step: paid ? 'paid' : (x.invoiceDate ? 'issued' : (x.noInvoice ? 'paid' : 'issued')), invoiceDate: x.invoiceDate || '', invoiceNote: x.invoiceContent || '', invoiceStatusLark: x.invoiceStatus || '', invoiceIssued: !x.noInvoice && (!!x.invoiceDate || /^co$/.test(fold(x.invoiceStatus))), docsStatus: x.docsStatus || '',
        status: paid ? 'Đã xác nhận' : ended ? 'Đã huỷ' : 'Chờ xác nhận', confirmedBy: paid ? 'Nhập từ ' + (source === 'excel' ? 'Excel' : 'Lark') + (x.preparer ? ' (' + nameOf(x.preparer) + ')' : '') : '', confirmedAt: paid ? x.date + 'T00:00:00.000Z' : '',
        createdBy: nameOf(x.preparer) || by, createdAt: (x.created || x.date || day) + 'T00:00:00.000Z', larkId: x.larkId, stageLabelLark: x.stageLabel || '',
        stepLog: [{ at: nowIso, by: by, text: 'Nhập từ ' + (source === 'excel' ? 'Excel' : 'Lark Base') + (x.stageLabel ? ' · ' + x.stageLabel : '') + (paid ? ' · đã thanh toán ' + x.date.split('-').reverse().join('/') : ' · chưa có ngày thanh toán') }] }, stamp);
      if (!toLedger) rec.importedHistoric = true;
      if (ended) { rec.cancelledBy = 'Nhập từ Lark (luồng "Đã kết thúc", chưa thu)'; rec.cancelledAt = nowIso; out.warnings.push({ level: 'info', kind: 'receipt_ended', table: 'Phiếu thu', larkId: x.larkId, code: x.name || '', text: 'Phiếu thu "' + str(x.name, 80) + '" (' + fmtN(x.amount) + ') chưa thu, luồng Lark "Đã kết thúc" → nhập "Đã huỷ".' }); }
      if (rec.preTax == null) delete rec.preTax; if (rec.taxAmount == null) delete rec.taxAmount;
      if (n && !stage && sched.length > 1) out.warnings.push({ level: 'info', kind: 'stage_nomatch', table: 'Phiếu thu', larkId: x.larkId, code: x.name || '', text: 'Phiếu thu "' + str(x.name, 80) + '": không thấy "' + x.stageLabel + '" trong lịch HĐ – đối trừ tuần tự.' });
      // phiếu đã xác nhận trong CRM không được sửa trực tiếp → luôn bỏ qua khi trùng; Excel chỉ THÊM phiếu mới (không sửa / không "hồi sinh" phiếu đã có)
      if (prev && (prev.status === 'Đã xác nhận' || source === 'excel') && mode !== 'skip') { cnt.total++; cnt.dup++; cnt.skip++; used.receipts[String(prev.id)] = 1; return; }
      put('receipts', prev, rec, ['createdAt', 'createdBy', 'importSource', 'importId', 'importedAt', 'importedBy', 'code', 'stepLog', 'confirmedAt', 'confirmedBy']);
    });
    // --- hoá đơn của đợt đã thu theo thứ tự (phiếu "xuất HĐ chung" / "Chi phí…" không ghi đúng đợt): đợt đã thu đủ mà phiếu của
    //     hợp đồng đều đã có hoá đơn → ghi ngày hoá đơn cho đợt (để Công nợ không báo "cần phát hành hoá đơn" cho dữ liệu cũ)
    out.upserts.contracts.forEach(function (c) {
      if (out.created.contracts.indexOf(c.id) < 0) return;
      var rs = out.upserts.receipts.filter(function (r) { return String(r.contractId) === String(c.id) && r.status === 'Đã xác nhận'; });
      if (!rs.length || !rs.every(function (r) { return r.invoiceIssued || r.noInvoice; })) return;
      var days = rs.filter(function (r) { return r.invoiceIssued; }).map(function (r) { return d10(r.invoiceDate) || d10(r.receivedDate || r.date); }).filter(Boolean).sort();
      if (!days.length) return;
      var paid = rs.reduce(function (a, r) { return a + (Number(r.amount) || 0); }, 0), cum = 0;
      list(c.schedule).forEach(function (st) {
        cum += Math.round((Number(c.total) || 0) * (Number(st.percent) || 0) / 100);
        if (paid + 1000 >= cum && !st.invoiceDate && !rs.some(function (r) { return String(r.stageId) === String(st.id); })) { st.invoiceDate = days[days.length - 1]; st.invoiceNote = 'Hoá đơn xuất chung (theo phiếu thu Lark)'; }
      });
    });
    // --- tổng hợp theo năm (sau lọc) + cảnh báo người
    var T = {};
    contracts.forEach(function (x) {
      var c = ctMap[x.larkId]; if (!c) return;
      var y = x.year || 'none', o = T[y] || (T[y] = { year: y, contracts: 0, total: 0, paid: 0, pending: 0, left: 0, receipts: 0, cancelled: 0 });
      o.contracts++;
      if (c.status === 'Đã huỷ') { o.cancelled++; return; }
      var rs = (rcByC[x.larkId] || []);
      var paid = rs.filter(function (r) { return r.paid; }).reduce(function (a, r) { return a + r.amount; }, 0), pend = rs.filter(function (r) { return !r.paid; }).reduce(function (a, r) { return a + r.amount; }, 0);
      o.total += Number(c.total) || 0; o.paid += paid; o.pending += pend; o.left += Math.max(0, (Number(c.total) || 0) - paid); o.receipts += rs.length;
    });
    out.totals = Object.keys(T).sort().map(function (k) { return T[k]; });
    out.people.filter(function (p) { return !p.matched; }).forEach(function (p) { out.warnings.push({ level: 'warn', kind: 'user_unmatched', table: 'Người dùng', code: p.name, text: '"' + p.name + '" (' + p.roles.join(', ') + ', ' + p.count + ' lần) chưa khớp tài khoản CRM – giữ tên dạng văn bản.' }); });
    out.filteredLarkIds = contracts.map(function (x) { return x.larkId; });
    out.filtered = { years: yearSet, contracts: contracts.length, receipts: receipts.length, deals: deals.length, customers: customers.length, contacts: contacts.length };
    return out;
  }
  // ------------------------------------------------------------------ V5.9.1 · đối chiếu với Lark
  /** Tách giá trị HĐ CRM (sau VAT): gốc / phát sinh (gồm VAT) / tổng – cùng cách tính với v59/period.js (modul revenue) */
  function split(c) {
    c = c || {};
    var total = Math.round(Number(c.total) || 0), adj = 0, lines = Array.isArray(c.acceptance) ? c.acceptance : null;
    if (lines) lines.forEach(function (x) { var sg = x && x.kind === 'dec' ? -1 : 1, a = Math.max(0, Math.round(Number(x && x.amount) || 0)), r = x && x.vatRate != null && x.vatRate !== '' ? vatNum(x.vatRate) : vatNum(c.vatRate); adj += sg * (a + Math.round(a * r / 100)); });
    else if (Number(c.acceptanceTotal)) { var a0 = Math.round(Number(c.acceptanceTotal)); adj = a0 + Math.round(a0 * vatNum(c.vatRate) / 100); }
    return { orig: total - adj, adj: adj, total: total };
  }
  var RF = ['orig', 'adj', 'total', 'paid', 'net'];
  /**
   * Bảng "Đối chiếu với Lark" theo năm ký + tổng. contracts: HĐ CRM; receipts: phiếu thu CRM; opt.larkOf(c) → số liệu Lark của HĐ
   * (mặc định c.larkRef – lưu khi nhập). Lark: Giá sau VAT gốc, Phát sinh (= nghiệm thu thực tế − giá gốc), Giá trị nghiệm thu thực tế,
   * Đã thanh toán, Còn lại; CRM: gốc, phát sinh, tổng sau phát sinh, đã thu (phiếu "Đã xác nhận"), còn lại ròng (tổng − đã thu, có thể âm).
   * HĐ trùng tên mà Lark đếm phiếu thu chéo (lọc theo tên) → "lệch do Lark đếm chéo – tổng nhóm khớp", không tính lỗi.
   */
  function reconcile(contracts, receipts, opt) {
    opt = opt || {};
    var larkOf = opt.larkOf || function (c) { return c && c.larkRef; };
    var R = function (v) { return Math.round(Number(v) || 0); };
    var paid = {};
    list(receipts).forEach(function (r) { if (r && r.status === 'Đã xác nhận') paid[String(r.contractId)] = (paid[String(r.contractId)] || 0) + R(r.amount); });
    var rows = [], missing = 0;
    list(contracts).forEach(function (c) {
      if (!c) return;
      var L = larkOf(c);
      if (!L) { if (c.larkId && c.importSource === SOURCE) missing++; return; }
      var sp = split(c), p = paid[String(c.id)] || 0, actual = L.actualTotal != null ? R(L.actualTotal) : R(L.total);
      rows.push({ id: String(c.id), larkId: c.larkId || '', code: c.code || c.quote || '', name: c.name || '', customer: c.customer || '', year: d10(c.signDate) ? c.signDate.slice(0, 4) : 'none', cancelled: c.status === 'Đã huỷ', imported: !!c.importSource,
        lark: { orig: R(L.total), adj: actual - R(L.total), total: actual, paid: R(L.paid), net: L.left != null ? R(L.left) : actual - R(L.paid) },
        crm: { orig: sp.orig, adj: sp.adj, total: sp.total, paid: p, net: sp.total - p } });
    });
    // Lark lọc phiếu thu theo TÊN hợp đồng → các HĐ trùng tên đếm chéo: "Số tiền đã thanh toán" của mỗi HĐ = tổng phiếu của cả nhóm
    var grp = {}; rows.forEach(function (x) { var k = fold(x.name); if (k) (grp[k] = grp[k] || []).push(x); });
    Object.keys(grp).forEach(function (k) {
      var g = grp[k]; if (g.length < 2) return;
      var gp = g.reduce(function (a, x) { return a + x.crm.paid; }, 0);
      g.forEach(function (x) { if (Math.abs(x.lark.paid - x.crm.paid) >= 1 && Math.abs(x.lark.paid - gp) < 1) { x.cross = g.length; x.crossPaid = x.lark.paid - x.crm.paid; } });
    });
    var Y = {}, add = function (o, x) { o.n++; if (x.cancelled) o.cancelled++; RF.forEach(function (f) { o.lark[f] += x.lark[f]; o.adjLark[f] += x.adj[f]; o.crm[f] += x.crm[f]; }); if (x.cross) { o.cross++; o.crossPaid += x.crossPaid; } };
    var blank = function (y) { var z = function () { return { orig: 0, adj: 0, total: 0, paid: 0, net: 0 }; }; return { year: y, n: 0, cancelled: 0, cross: 0, crossPaid: 0, lark: z(), adjLark: z(), crm: z() }; };
    var T = blank('total'), diffs = [];
    rows.forEach(function (x) {
      // số Lark sau khử đếm chéo: đã thanh toán = phiếu gắn đúng HĐ, còn lại = nghiệm thu thực tế − số đó
      x.adj = x.cross ? { orig: x.lark.orig, adj: x.lark.adj, total: x.lark.total, paid: x.crm.paid, net: x.lark.total - x.crm.paid } : x.lark;
      x.diff = {}; RF.forEach(function (f) { x.diff[f] = x.crm[f] - x.adj[f]; });
      x.ok = RF.every(function (f) { return Math.abs(x.diff[f]) < 1; });
      add(Y[x.year] || (Y[x.year] = blank(x.year)), x); add(T, x);
      if (!x.ok || x.cross) {
        var why = [];
        if (x.cross) why.push('Lark đếm chéo phiếu thu theo tên (' + x.cross + ' HĐ trùng tên "' + str(x.name, 60) + '") – Lark ghi đã thu ' + fmtN(x.lark.paid) + ', phiếu gắn đúng HĐ này ' + fmtN(x.crm.paid) + '; tổng nhóm khớp');
        if (Math.abs(x.diff.orig) >= 1 || Math.abs(x.diff.total) >= 1 || Math.abs(x.diff.adj) >= 1) why.push(opt.moneyReason || 'Giá trị HĐ trong CRM khác Lark (sửa trong CRM sau khi nhập, hoặc dữ liệu nhập bằng bản trước – nhập lại với "Cập nhật số liệu từ Lark")');
        if (Math.abs(x.diff.paid) >= 1) why.push('Đã thu trong CRM khác "Số tiền đã thanh toán" Lark (phiếu thu lập / xác nhận / huỷ trong CRM sau khi nhập)');
        diffs.push({ id: x.id, code: x.code, name: x.name, customer: x.customer, year: x.year, cross: !!x.cross, ok: x.ok, lark: x.lark, crm: x.crm, diff: x.diff, reason: why.join(' · ') });
      }
    });
    var fin = function (o) { o.diff = {}; RF.forEach(function (f) { o.diff[f] = o.crm[f] - o.adjLark[f]; }); o.ok = RF.every(function (f) { return Math.abs(o.diff[f]) < 1; }); o.rawOk = RF.every(function (f) { return Math.abs(o.crm[f] - o.lark[f]) < 1; }); return o; };
    var years = Object.keys(Y).sort(function (a, b) { return a === 'none' ? 1 : b === 'none' ? -1 : a < b ? -1 : 1; }).map(function (k) { return fin(Y[k]); });
    fin(T);
    return { years: years, total: T, diffs: diffs.sort(function (a, b) { return (a.ok ? 1 : 0) - (b.ok ? 1 : 0) || String(a.year).localeCompare(String(b.year)); }).slice(0, 500), diffCount: diffs.filter(function (d) { return !d.ok; }).length, crossCount: diffs.filter(function (d) { return d.cross; }).length, missing: missing, ok: T.ok && rows.length > 0, count: rows.length };
  }
  /** Đối chiếu cho màn XEM TRƯỚC: dữ liệu CRM sau khi nhập (dự kiến) – số Lark lấy từ tệp đang nhập */
  function reconcilePlan(bundle, cur, p) {
    var ref = {}; list(bundle && bundle.contracts).forEach(function (x) { ref[x.larkId] = larkRefOf(x); });
    var overlay = function (arr, ups) { var m = {}; list(ups).forEach(function (r) { m[String(r.id)] = r; }); var seen = {}; var out = list(arr).map(function (r) { seen[String(r.id)] = 1; return m[String(r.id)] || r; }); list(ups).forEach(function (r) { if (!seen[String(r.id)]) out.push(r); }); return out; };
    var cs = overlay(cur && cur.contracts, p.upserts.contracts), rs = overlay(cur && cur.receipts, p.upserts.receipts);
    var inFile = {}; list(p.filteredLarkIds).forEach(function (id) { inFile[id] = 1; });
    return reconcile(cs.filter(function (c) { return c && c.larkId && inFile[c.larkId]; }), rs, { larkOf: function (c) { return ref[c.larkId]; } });
  }

  // ------------------------------------------------------------------ V5.9.1 · nhận diện tệp Excel không đúng mẫu nhập
  var WRONG_FILE = 'Tệp này không phải tệp nhập theo mẫu (có vẻ là báo cáo). Hãy chọn tệp CRM.base của Lark hoặc tải mẫu nhập.';
  var REPORT_SHEETS = ['tong hop', 'canh bao', 'canh bao - tong hop', 'canh bao – tong hop', 'khop nguoi dung', 'cong no con lai', 'phieu chua thu', 'doi chieu', 'doi chieu voi lark', 'doi chieu theo nam', 'hd lech', 'bao cao'];
  /** 'template' (đúng mẫu nhập) | 'report' (báo cáo / tệp xuất không dùng để nhập) | 'unknown'. sheetNames: tên các sheet; rows: sheet Hợp đồng (mảng mảng) */
  function excelKind(sheetNames, rows) {
    var names = list(sheetNames).map(fold), arr = list(rows), head = null;
    var need = function (r) { var f = list(r).map(fold); return (f.indexOf(fold('Mã HĐ')) >= 0 || f.indexOf(fold('Tên hợp đồng')) >= 0) && (f.indexOf(fold('Giá trị trước chiết khấu')) >= 0 || f.indexOf(fold('Tổng sau VAT')) >= 0); };
    for (var i = 0; i < Math.min(6, arr.length); i++) if (Array.isArray(arr[i]) && need(arr[i])) { head = arr[i]; break; }
    if (!head && arr.length && !Array.isArray(arr[0]) && arr[0] && typeof arr[0] === 'object') head = need(Object.keys(arr[0])) ? Object.keys(arr[0]) : null;
    var marker = arr.slice(0, 6).some(function (r) { return list(r).some(function (v) { var f = fold(v); return /khong dung tep nay de nhap|bao cao (phan tich|doi chieu)/.test(f); }); });
    if (head && !marker) return 'template';
    if (marker || names.some(function (n) { return REPORT_SHEETS.indexOf(n) >= 0; })) return 'report';
    return 'unknown';
  }
  function wrongFile(kind) {
    var e = new Error(kind === 'report' ? WRONG_FILE : 'Tệp Excel không đúng mẫu nhập: sheet "Hợp đồng" thiếu cột bắt buộc (Mã HĐ, Giá trị trước chiết khấu hoặc Tổng sau VAT). Hãy chọn tệp CRM.base của Lark hoặc tải mẫu nhập.');
    e.code = 'wrong_file'; e.kind = kind; return e;
  }

  function stageNo(label) { var m = /(?:đợt|dot)\s*(\d{1,2})/i.exec(fold(label).replace(/đ/g, 'd')) || /^(\d{1,2})$/.exec(String(label || '').trim()); return m ? Number(m[1]) : 0; }
  /** Năm ký có trong bundle (để làm bộ lọc) */
  function yearsOf(b) { var s = {}; list(b && b.contracts).forEach(function (c) { s[c.year || 'none'] = (s[c.year || 'none'] || 0) + 1; }); return Object.keys(s).sort().reverse().map(function (y) { return { year: y, count: s[y] }; }); }

  var API = { MAX_BYTES: MAX_BYTES, SOURCE: SOURCE, TPL: TPL, MODES: MODES, readBase: readBase, tablesOf: tablesOf, cellValue: cellValue, convert: convert, fromSheets: fromSheets, sanitize: sanitize, plan: plan, yearsOf: yearsOf,
    money5: money5, rateFor: rateFor, larkRefOf: larkRefOf, split: split, reconcile: reconcile, reconcilePlan: reconcilePlan, excelKind: excelKind, WRONG_FILE: WRONG_FILE, contractStatus: contractStatus, stageNo: stageNo, fold: fold, parseDay: parseDay, normPhone: normPhone, normTax: normTax, normName: normName, peopleMatcher: peopleMatcher };
  if (typeof module === 'object' && module && module.exports) module.exports = API; else root.GokuLarkBase = API;
})(typeof window !== 'undefined' ? window : this);
