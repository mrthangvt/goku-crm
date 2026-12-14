/* Goku CRM V5.5 · AI Báo giá – Thư viện mẫu báo giá & xuất báo giá theo mẫu
   - Tab "📄 Mẫu báo giá": Admin / Sales Director / BOD tải lên mẫu .xlsx của công ty (ô giữ chỗ {{...}}), xem trước ô giữ chỗ
     tìm thấy / ô giữ chỗ lạ, đặt tên, mô tả, dịch vụ áp dụng, mẫu mặc định; đổi tên, xoá, tải tệp gốc, tải "mẫu trắng".
     Mọi người dùng AI Báo giá xem được danh sách & hướng dẫn.
   - Xuất báo giá: chọn mẫu (mẫu hệ thống + mẫu đã tải lên; nhớ lựa chọn gần nhất của từng người) → tải .xlsx; hoặc In / PDF.
   Lưu trữ (không thêm route máy chủ – modul quotes không có hàm mount):
   - Danh sách mẫu (chỉ siêu dữ liệu) nằm trong khoá state `v31.quoteTemplates` – khoá Ratecard, máy chủ chỉ cho
     admin / sales_director / bod ghi (RATECARD_KEYS trong server/state.js). Trường được đăng ký vào phần DÙNG CHUNG của v31
     ở 12-ratecard-ops.js (G.split.v31) để đồng bộ cho mọi người.
   - Tệp mẫu lưu bằng API tệp sẵn có (POST /api/files). Lõi 5.4 chỉ cho Admin + người tải lên đọc tệp, trừ tệp đính kèm
     trong nhóm Trò chuyện (thành viên nhóm đọc được) → khi tải mẫu lên, người quản lý chọn nhóm chia sẻ (mặc định
     "Toàn công ty"); CRM gửi tệp vào nhóm đó như một tin nhắn, thành viên nhóm (Sales…) mới tải được mẫu để xuất.
   - Bản offline: tệp mẫu lưu IndexedDB của trình duyệt (dự phòng localStorage). */
(function () {
  'use strict';
  var G = window.GOKU, T = window.GokuQuoteTemplate;
  if (!G || !T) return;
  var server = G.mode === 'server';
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  var SERVICES = ['Ảnh', 'Phim', 'Tour 360', '3D', 'UE'];
  var SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
  var MAX_TEMPLATES = 30;
  var VND = function (n) { return (Math.round(+n || 0)).toLocaleString('vi-VN') + ' đ'; };
  var role = function () { return server && G.user ? G.user.role : (state.v2Role || 'admin'); };
  var canManage = function () { return ['admin', 'sales_director', 'bod'].indexOf(role()) >= 0; };
  var access = function () { return typeof window.v27HasAccess === 'function' ? window.v27HasAccess() : true; };

  // ---------------------------------------------------------------- danh sách mẫu
  var SYSTEM = [
    { id: 'sys-v28', name: 'Mẫu Goku chuẩn · VAT từng dòng', description: 'Mẫu Excel Goku đang dùng: bảng tối đa 40 dòng, VAT %, tiền VAT và tổng sau VAT theo từng hạng mục.', kind: 'v27', b64: function () { return window.GOKU_V28_TEMPLATE_B64; }, max: 40 },
    { id: 'sys-v27', name: 'Mẫu Goku Proposal', description: 'Bảng chào giá dạng Proposal (Media · 3D · Interactive), cùng cấu trúc VAT từng dòng, tối đa 40 dòng.', kind: 'v27', b64: function () { return window.GOKU_V27_TEMPLATE_B64; }, max: 40 },
    { id: 'sys-basic', name: 'Mẫu rút gọn (ô giữ chỗ)', description: 'Mẫu 1 trang do CRM tạo: thông tin khách, bảng hạng mục không giới hạn dòng, tổng bằng chữ. Có thể tải về làm điểm bắt đầu cho mẫu riêng.', kind: 'blank' }
  ].map(function (x) { x.system = true; return x; });
  function store() { var q = state.v31 && state.v31.quoteTemplates; return q && typeof q === 'object' && !Array.isArray(q) ? q : { list: [], defaultId: 'sys-v28' }; }
  function writable() { // chỉ gọi khi người quản lý thay đổi
    state.v31 = state.v31 || {};
    var q = state.v31.quoteTemplates;
    if (!q || typeof q !== 'object' || Array.isArray(q)) q = state.v31.quoteTemplates = { list: [], defaultId: 'sys-v28' };
    if (!Array.isArray(q.list)) q.list = [];
    return q;
  }
  function uploaded() { return (store().list || []).filter(function (t) { return t && SAFE_ID.test(String(t.id)); }); }
  function all() { return SYSTEM.filter(function (s) { return s.kind !== 'v27' || !!s.b64(); }).concat(uploaded()); }
  function byId(id) { return all().find(function (t) { return t.id === id; }); }
  function defaultId() { var d = store().defaultId; return byId(d) ? d : 'sys-v28'; }
  function chosenId() { var v = state.v26 || {}, c = v.template; return c && c !== 'v26vat' && byId(c) ? c : defaultId(); }
  function fits(t) { var g = ((state.v26 || {}).draft || []).map(function (r) { return r.group; }); return !!(t.services && t.services.length && t.services.some(function (s) { return g.indexOf(s) >= 0; })); }

  // ---------------------------------------------------------------- dữ liệu báo giá (giống details() của 09-ratecard-vat.js)
  function details() {
    var v = state.v26 || {}, d = (state.deals || []).find(function (x) { return Number(x.id) === Number(v.dealId); }) || (state.deals || [])[0] || {};
    return { quote: d.quote || 'QUOTE-NHAP', customer: v.customer || d.customer || '', project: v.project || d.name || '', location: v.location || '',
      sales: server && G.user ? G.user.name : (typeof G.me === 'function' ? G.me() : ''), brief: v.brief || '', items: v.draft || [] };
  }
  var slug = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'mau'; };
  function download(data, name) {
    var blob = data instanceof Blob ? data : new Blob([data], { type: XLSX_TYPE }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 15000);
  }
  var errMsg = function (e) { return (e && (e.userMessage ? e.message : e.message || String(e))) || 'Lỗi không xác định'; };

  // ---------------------------------------------------------------- lưu tệp mẫu
  var cache = new Map();
  var IDB = 'goku-quote-templates';
  function idb() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('no-idb')); return; }
      var r; try { r = indexedDB.open(IDB, 1); } catch (e) { rej(e); return; }
      r.onupgradeneeded = function () { r.result.createObjectStore('files'); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error || new Error('idb')); };
    });
  }
  function idbDo(mode, fn) {
    return idb().then(function (db) { return new Promise(function (res, rej) { var tx = db.transaction('files', mode), st = tx.objectStore('files'), q = fn(st); tx.oncomplete = function () { res(q && q.result); }; tx.onerror = tx.onabort = function () { rej(tx.error || new Error('idb')); }; }); });
  }
  function b64(bytes) { var s = '', CH = 0x8000; for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH)); return btoa(s); }
  function localPut(id, bytes) {
    return idbDo('readwrite', function (st) { return st.put(bytes, id); }).catch(function (e) {
      if (e && e.name === 'QuotaExceededError') throw Object.assign(new Error('Bộ nhớ trình duyệt đã đầy – xoá bớt mẫu cũ rồi thử lại.'), { userMessage: true });
      try { localStorage.setItem('goku-qtpl-' + id, b64(bytes)); } catch (x) { throw Object.assign(new Error('Không lưu được mẫu trong trình duyệt (bộ nhớ đầy hoặc bị chặn). Bản offline chỉ lưu được vài mẫu nhỏ ≤ 2 MB.'), { userMessage: true }); }
    });
  }
  function localGet(id) {
    return idbDo('readonly', function (st) { return st.get(id); }).catch(function () { return null; }).then(function (v) {
      if (v) return v instanceof Uint8Array ? v : new Uint8Array(v);
      var s = null; try { s = localStorage.getItem('goku-qtpl-' + id); } catch (e) {}
      if (!s) throw Object.assign(new Error('Không tìm thấy tệp mẫu trong trình duyệt này (bản offline lưu mẫu trên từng máy).'), { userMessage: true });
      var bin = atob(s), b = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b;
    });
  }
  function localDel(id) { try { localStorage.removeItem('goku-qtpl-' + id); } catch (e) {} return idbDo('readwrite', function (st) { return st.delete(id); }).catch(function () {}); }
  function uploadFile(bytes, name, ref) {
    return fetch('/api/files?ref=' + encodeURIComponent(ref) + '&name=' + encodeURIComponent(name), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes })
      .then(function (r) { return r.json().catch(function () { return null; }); })
      .then(function (d) { if (!d || !d.ok) throw Object.assign(new Error((d && d.error) || 'Không tải được tệp lên máy chủ.'), { userMessage: true }); return d.file; });
  }
  function shareFile(fileId, channelId, name) {
    var text = '📄 Mẫu báo giá: **' + name + '**\nĐã thêm vào AI Báo giá → Xuất báo giá. Tin nhắn này chia sẻ quyền đọc mẫu cho thành viên nhóm để xuất báo giá – vui lòng không xoá.';
    return G.api('/api/chat/channels/' + encodeURIComponent(channelId) + '/messages', { method: 'POST', body: { text: text, files: [fileId] } }).then(function (r) {
      if (!r.ok) throw Object.assign(new Error((r.data && r.data.error) || 'Không gửi được mẫu vào nhóm Trò chuyện.'), { userMessage: true });
      return r.data.message && r.data.message.id;
    });
  }
  function shareChannels() {
    if (!server) return Promise.resolve([]);
    return G.api('/api/chat/channels').then(function (r) {
      var list = r.ok && r.data && Array.isArray(r.data.channels) ? r.data.channels : [];
      var pick = list.filter(function (c) { return c.refType === 'company' || (c.refType === 'dept' && c.refId === 'sales'); });
      pick.sort(function (a, b) { return (a.refType === 'company' ? 0 : 1) - (b.refType === 'company' ? 0 : 1); });
      return pick.map(function (c) { return { id: c.id, name: c.name, kind: c.refType, members: c.memberCount }; });
    }).catch(function () { return []; });
  }
  function loadBytes(t) {
    if (cache.has(t.id)) return Promise.resolve(cache.get(t.id));
    var p;
    if (t.kind === 'blank') p = T.blankTemplate();
    else if (server && t.fileId) {
      // V5.15: người được phân quyền ở Cơ hội tải mẫu qua /api/gdrive/template (chỉ tệp trong thư viện mẫu) – không cần được chia sẻ trong nhóm chat
      p = fetch('/api/files/' + encodeURIComponent(t.fileId) + '?download=1', { credentials: 'same-origin' }).then(function (r) {
        if (r.status === 404 || r.status === 403) return fetch('/api/gdrive/template/' + encodeURIComponent(t.fileId), { credentials: 'same-origin' }).then(function (r2) { return r2.status === 404 && r.status === 403 ? r : r2; });
        return r;
      }).then(function (r) {
        if (r.status === 404 || r.status === 403) throw Object.assign(new Error('Không tải được tệp mẫu "' + t.name + '": tài khoản này chưa được chia sẻ mẫu (hoặc tin nhắn chia sẻ mẫu trong nhóm Trò chuyện đã bị xoá). Nhờ Admin / Sales Director bấm "Chia sẻ lại" trong tab Mẫu báo giá.'), { userMessage: true });
        if (!r.ok) throw Object.assign(new Error('Máy chủ trả lỗi ' + r.status + ' khi tải tệp mẫu.'), { userMessage: true });
        return r.arrayBuffer();
      }).then(function (ab) { return new Uint8Array(ab); });
    } else p = localGet(t.id);
    return p.then(function (b) { cache.set(t.id, b); return b; });
  }

  // ---------------------------------------------------------------- xuất
  var busy = false;
  async function buildFile(t, det) {
    if (t.kind === 'v27') {
      if (!window.GokuV27Excel || !t.b64()) throw Object.assign(new Error('Chưa tải xong mẫu Excel hệ thống.'), { userMessage: true });
      if (det.items.length > (t.max || 40)) throw Object.assign(new Error('Mẫu "' + t.name + '" chỉ có ' + (t.max || 40) + ' dòng – hãy chọn mẫu rút gọn / mẫu đã tải lên (không giới hạn dòng) hoặc tách báo giá.'), { userMessage: true });
      var d2 = Object.assign({}, det, { items: det.items.map(function (it) { return Object.assign({}, it, { code: it.sourceSheet === 'Goku Production' ? (it.sourceCode || it.code) : it.sourceSheet === '3D' ? (it.sourceCode || it.code) + ' (dòng ' + it.sourceRow + ')' : it.code }); }) });
      return { blob: await window.GokuV27Excel.build(t.b64(), d2), unknown: [] };
    }
    var bytes = await loadBytes(t), data = T.quoteData(det), r = await T.fill(bytes, data);
    return { blob: new Blob([r.bytes], { type: XLSX_TYPE }), unknown: r.unknown, labels: r.labels || [] };
  }
  async function reviewGate() {
    var r = window.GokuV34 && typeof window.GokuV34.review === 'function' ? window.GokuV34.review() : { blocks: [], warnings: [] };
    if (r.blocks && r.blocks.length) { notice('Chưa thể xuất: ' + r.blocks.slice(0, 2).join('; ')); return false; }
    if (r.warnings && r.warnings.length) return !!(await G.ask('Báo giá còn ' + r.warnings.length + ' điểm cần xác nhận:\n• ' + r.warnings.slice(0, 5).join('\n• ') + '\n\nChỉ xuất bản NHÁP để kiểm tra nội bộ, không gửi khách. Tiếp tục?', { title: 'Xuất bản nháp?', ok: 'Vẫn xuất' }));
    return true;
  }
  async function exportWith(id) {
    if (busy) return;
    var t = byId(id); if (!t) { notice('Không tìm thấy mẫu đã chọn.'); return; }
    var det = details(); if (!det.items.length) { notice('Bản nháp chưa có hạng mục để xuất.'); return; }
    if (!(await reviewGate())) return;
    busy = true; paintBusy(true);
    try {
      state.v26 = state.v26 || {}; if (state.v26.template !== id) { state.v26.template = id; save(); }
      var out = await buildFile(t, det), tot = T.quoteData(det).totals;
      download(out.blob, 'BaoGia_' + slug(det.quote) + '_' + slug(t.name) + '.xlsx');
      G.closeModal && G.closeModal();
      notice('Đã xuất báo giá theo mẫu "' + t.name + '" · sau VAT ' + VND(tot.total) + (tot.missing ? ' · ' + tot.missing + ' dòng chờ giá để trống' : '') + (out.unknown.length ? ' · ô giữ chỗ lạ để trống: ' + out.unknown.join(', ') : ''));
    } catch (e) { console.error(e); notice('Lỗi khi xuất báo giá: ' + errMsg(e)); }
    busy = false; paintBusy(false);
  }
  function paintBusy(on) { var b = document.getElementById('q55-do'); if (b) { b.disabled = on; b.textContent = on ? 'Đang tạo tệp…' : '⬇ Tải Excel'; } }
  function printQuote() {
    var det = details(), d = T.quoteData(det), f = d.fields;
    var rows = d.items.map(function (it) { return '<tr><td>' + it.stt + '</td><td><b>' + E(it.hang_muc) + '</b>' + (it.mo_ta ? '<br><small>' + E(it.mo_ta) + '</small>' : '') + '</td><td>' + E(it.dvt) + '</td><td class="r">' + E(it.so_luong) + '</td><td class="r">' + (it.don_gia == null ? 'Chờ giá' : VND(it.don_gia)) + '</td><td class="r">' + (it.thanh_tien == null ? '—' : VND(it.thanh_tien)) + '</td><td class="c">' + E(it.vat_pct) + '</td><td class="r">' + (it.sau_vat == null ? '—' : VND(it.sau_vat)) + '</td></tr>'; }).join('');
    var html = '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Báo giá ' + E(f.ma_bao_gia) + '</title><style>body{font:12px/1.45 Arial,sans-serif;color:#1d2433;margin:24px}h1{color:#315be8;font-size:22px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:12px}th{background:#315be8;color:#fff;font-weight:600}th,td{border:1px solid #c9d3e6;padding:6px;vertical-align:top}.r{text-align:right;white-space:nowrap}.c{text-align:center}.info td{border:0;padding:2px 6px}.tot td{background:#eef3ff;font-weight:700}small{color:#5b6475}@page{size:A4 landscape;margin:12mm}</style></head><body>' +
      '<h1>BÁO GIÁ DỊCH VỤ</h1><table class="info"><tr><td><b>Mã báo giá:</b> ' + E(f.ma_bao_gia) + '</td><td><b>Ngày:</b> ' + E(f.ngay) + '</td></tr><tr><td><b>Khách hàng:</b> ' + E(f.khach_hang) + '</td><td><b>Dự án:</b> ' + E(f.du_an) + '</td></tr><tr><td><b>Địa điểm:</b> ' + E(f.dia_diem) + '</td><td><b>Phụ trách:</b> ' + E(f.sales) + '</td></tr></table>' +
      (f.brief ? '<p><b>Phạm vi:</b> ' + E(f.brief) + '</p>' : '') +
      '<table><thead><tr><th>#</th><th>Hạng mục</th><th>ĐVT</th><th>SL</th><th>Đơn giá</th><th>Thành tiền</th><th>VAT</th><th>Sau VAT</th></tr></thead><tbody>' + rows + '</tbody>' +
      '<tfoot><tr class="tot"><td colspan="7" class="r">Tổng trước VAT</td><td class="r">' + VND(f.tong_truoc_vat) + '</td></tr><tr class="tot"><td colspan="7" class="r">VAT</td><td class="r">' + VND(f.vat) + '</td></tr><tr class="tot"><td colspan="7" class="r">Tổng sau VAT</td><td class="r">' + VND(f.tong_sau_vat) + '</td></tr></tfoot></table>' +
      '<p><i>Bằng chữ: ' + E(f.tong_bang_chu) + '</i></p>' + (f.so_dong_cho_gia ? '<p><small>' + f.so_dong_cho_gia + ' hạng mục chưa có đơn giá – chưa tính vào tổng.</small></p>' : '') + '</body></html>';
    var old = document.getElementById('q55-print'); if (old) old.remove();
    var fr = document.createElement('iframe'); fr.id = 'q55-print'; fr.setAttribute('aria-hidden', 'true'); fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(fr);
    var doc = fr.contentWindow.document; doc.open(); doc.write(html); doc.close();
    setTimeout(function () { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { notice('Trình duyệt chặn in: ' + errMsg(e)); } }, 250);
  }

  function badges(t) {
    var b = [t.system ? '<i class="q55-badge sys">Hệ thống</i>' : '<i class="q55-badge up">Tải lên</i>'];
    if (t.id === defaultId()) b.push('<i class="q55-badge def">★ Mặc định</i>');
    if (fits(t)) b.push('<i class="q55-badge fit">Phù hợp dịch vụ</i>');
    if (!t.system && server && !t.share) b.push('<i class="q55-badge warn" title="Chỉ Admin và người tải lên đọc được tệp mẫu">Chưa chia sẻ</i>');
    return b.join('');
  }
  function openExport() {
    if (!access()) { notice('Tài khoản chưa được cấp quyền AI Báo giá'); return; }
    var det = details(); if (!det.items.length) { notice('Bản nháp chưa có hạng mục. Thêm hạng mục từ Ratecard hoặc để AI đề xuất trước.'); return; }
    var tot = T.quoteData(det).totals, cur = chosenId();
    var list = all().slice().sort(function (a, b) { return (fits(b) ? 1 : 0) - (fits(a) ? 1 : 0); });
    var html = '<div class="between"><h2>Xuất báo giá theo mẫu</h2><button class="ghost" onclick="g32Close()" aria-label="Đóng">✕</button></div>' +
      '<p class="g32-muted">' + det.items.length + ' hạng mục của <b>' + E(det.quote) + '</b> được điền vào mẫu đã chọn, giữ nguyên định dạng của mẫu. Số liệu khớp với bản nháp trên màn hình:</p>' +
      '<div class="q55-kpis"><div><small>Trước VAT</small><b>' + VND(tot.net) + '</b></div><div><small>VAT</small><b>' + VND(tot.vat) + '</b></div><div><small>Sau VAT</small><b>' + VND(tot.total) + '</b></div><div><small>Chờ giá</small><b>' + tot.missing + '</b></div></div>' +
      '<div class="q55-pick" role="radiogroup" aria-label="Chọn mẫu báo giá">' + list.map(function (t) {
        var over = t.max && det.items.length > t.max;
        return '<label class="q55-opt' + (t.id === cur ? ' on' : '') + (over ? ' off' : '') + '"><input type="radio" name="q55tpl" value="' + E(t.id) + '"' + (t.id === cur ? ' checked' : '') + '>' +
          '<span><b>' + E(t.name) + '</b>' + badges(t) + '<small>' + E(t.description || '') + (t.services && t.services.length ? ' · Dịch vụ: ' + E(t.services.join(', ')) : '') + (over ? ' · <em>Quá ' + t.max + ' dòng</em>' : '') + '</small></span></label>';
      }).join('') + '</div>' +
      '<div class="g32-actions"><button class="ghost" onclick="g55Print()">🖨 In / Lưu PDF</button>' + (server && G.v510Q && G.v510Q.ready() && (state.v26 || {}).dealId != null ? '<button class="ghost" onclick="g55DriveSave()" title="Lưu vào thư mục báo giá trên Google Drive và cập nhật Link báo giá của cơ hội">☁ Lưu lên Google Drive</button>' : '') + '<button class="btn" id="q55-do" onclick="g55DoExport()">⬇ Tải Excel</button></div>' +
      '<p class="q55-hint">Mẫu bạn chọn được ghi nhớ cho lần xuất sau. ' + (canManage() ? 'Quản lý mẫu ở tab <a href="#" onclick="g32Close();v28Tab(\'templates\');return false">📄 Mẫu báo giá</a>.' : 'Admin / Sales Director quản lý danh sách mẫu.') + '</p>';
    var bg = G.modal(html, true);
    if (bg) bg.querySelectorAll('input[name=q55tpl]').forEach(function (r) { r.onchange = function () { bg.querySelectorAll('.q55-opt').forEach(function (l) { l.classList.toggle('on', l.contains(r) && r.checked); }); }; });
  }
  // ---------------------------------------------------------------- V5.10: dùng chung cho nút Google Drive ở Cơ hội
  /** Dữ liệu báo giá của 1 cơ hội: bản nháp AI Báo giá đang gắn cơ hội đó (nếu có) → ngược lại các dịch vụ & giá trị của cơ hội. */
  function detailsFor(d) {
    d = d || {}; var v = state.v26 || {};
    // V5.15: Sales = người phụ trách cơ hội; chưa gán thì người tạo cơ hội; chưa có nữa thì người đang xuất. Kèm SĐT / email / chức danh nếu biết.
    var who = d.sales || d.createdBy || (G.user ? G.user.name : ''), low = function (x) { return String(x || '').trim().toLowerCase(); };
    var su = (G.user && (low(G.user.name) === low(who) || low(G.user.username) === low(who))) ? G.user : (G.users || []).filter(function (u) { return low(u.name) === low(who) || low(u.username) === low(who); })[0] || {};
    var svc = Array.isArray(d.serviceItems) && d.serviceItems.length ? d.serviceItems.map(function (x) { return x && x.service; }) : String(d.service || '').split(/\s*[,;\/]\s*/);
    svc = svc.filter(function (x, i, a) { return x && a.indexOf(x) === i; }).join(', ');
    var base = { quote: d.quote || 'QUOTE-NHAP', customer: d.customer || '', project: d.name || '', location: '', sales: who, salesPhone: su.phone || '', salesEmail: su.email || '', salesTitle: su.title || su.roleTitle || '', services: svc, contact: d.contact || '', brief: /^https?:\/\//i.test(String(d.brief || '')) ? '' : String(d.brief || '').slice(0, 1500), items: [], source: 'deal' };
    if (v.dealId != null && String(v.dealId) === String(d.id) && (v.draft || []).length)
      return Object.assign(base, { customer: v.customer || base.customer, project: v.project || base.project, location: v.location || '', brief: v.brief || base.brief, items: v.draft, source: 'draft' });
    var vat = function (x) { x = String(x == null ? '' : x); return /^(0|5|8|10|KCT)$/.test(x) ? x : '8'; };
    base.items = (Array.isArray(d.serviceItems) ? d.serviceItems : []).filter(function (s) { return s && Number(s.amount) > 0; }).map(function (s) {
      return { name: s.service || 'Dịch vụ', group: s.service || '', unit: 'Gói', qty: 1, price: Math.round(Number(s.amount)), vat: vat(s.vat), description: s.note || '' };
    });
    if (!base.items.length && Number(d.price) > 0) base.items = [{ name: d.service || d.name || 'Dịch vụ', group: d.service || '', unit: 'Gói', qty: 1, price: Math.round(Number(d.price)), vat: vat(d.vat) }];
    return base;
  }
  G.q55 = {
    templates: function () { return all().map(function (t) { return { id: t.id, name: t.name, system: !!t.system, max: t.max || 0, services: t.services || [] }; }); },
    chosenId: chosenId,
    detailsFor: detailsFor,
    totals: function (det) { return T.quoteData(det).totals; },
    /** → Promise<{ blob, unknown[], template: tên mẫu, totals }> */
    build: async function (id, det) {
      var t = byId(id) || byId(chosenId()); if (!t) throw Object.assign(new Error('Không tìm thấy mẫu báo giá.'), { userMessage: true });
      var out = await buildFile(t, det);
      return { blob: out.blob, unknown: out.unknown || [], labels: out.labels || [], template: t.name, templateId: t.id, totals: T.quoteData(det).totals };
    }
  };
  window.g55DriveSave = async function () {
    var r = document.querySelector('input[name=q55tpl]:checked'), id = r ? r.value : chosenId(), v = state.v26 || {};
    var d = (state.deals || []).find(function (x) { return String(x.id) === String(v.dealId); });
    if (!d) { notice('Bản nháp chưa gắn cơ hội – chọn cơ hội cho bản nháp trước khi lưu lên Drive.'); return; }
    if (!G.v510Q) { notice('Modul Cơ hội chưa có bản cập nhật Google Drive (V5.10).'); return; }
    if (!(await reviewGate())) return;
    state.v26.template = id; save();
    G.closeModal && G.closeModal();
    G.v510Q.run(d.id, id);
  };

  window.g55DoExport = function () { var r = document.querySelector('input[name=q55tpl]:checked'); exportWith(r ? r.value : chosenId()); };
  window.g55Print = function () { G.closeModal && G.closeModal(); printQuote(); };
  window.g55ExportWith = function (id) { if (SAFE_ID.test(String(id))) exportWith(id); };
  // nút "Xuất Excel" của bản nháp (09-ratecard-vat.js, đã bọc kiểm tra ở quote-advisor.js) → mở cửa sổ chọn mẫu
  window.v28Export = function () { openExport(); };
  window.g55OpenExport = openExport;

  // ---------------------------------------------------------------- tải mẫu lên (Admin / SD / BOD)
  var pending = null;
  window.g55TplUpload = function () {
    if (!canManage()) { notice('Chỉ Admin, Sales Director hoặc Ban giám đốc được tải mẫu báo giá.'); return; }
    if (uploaded().length >= MAX_TEMPLATES) { notice('Đã có ' + MAX_TEMPLATES + ' mẫu – xoá bớt mẫu không dùng trước khi tải thêm.'); return; }
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xlsx,' + XLSX_TYPE;
    inp.onchange = function () { var f = inp.files && inp.files[0]; if (f) readUpload(f); };
    inp.click();
  };
  async function readUpload(file) {
    if (!/\.xlsx$/i.test(file.name)) { notice('Chỉ nhận tệp Excel .xlsx (không nhận .xls / .xlsm).'); return; }
    if (file.size > T.MAX_BYTES) { notice('Tệp "' + file.name + '" ' + (file.size / 1048576).toFixed(1) + ' MB – mẫu tối đa 2 MB. Hãy giảm kích thước ảnh / logo.'); return; }
    try {
      var bytes = new Uint8Array(await file.arrayBuffer()), info = await T.inspect(bytes), chans = await shareChannels();
      pending = { bytes: bytes, file: file.name, info: info, channels: chans };
      previewModal();
    } catch (e) { notice('Không dùng được tệp mẫu: ' + errMsg(e)); }
  }
  window.g55TplUploadBytes = function (bytes, name) { return readUpload(new File([bytes], name || 'mau.xlsx', { type: XLSX_TYPE })); }; // dùng cho kiểm thử tự động
  function chips(list, cls) { return list.map(function (n) { return '<code class="q55-chip ' + (cls || '') + '">{{' + E(n) + '}}</code>'; }).join(' '); }
  function svcBoxes(sel) { return SERVICES.map(function (s) { return '<label class="q55-svc"><input type="checkbox" name="q55svc" value="' + E(s) + '"' + (sel.indexOf(s) >= 0 ? ' checked' : '') + '> ' + E(s) + '</label>'; }).join(''); }
  function previewModal() {
    var p = pending, i = p.info;
    var share = server ? '<label class="g32-label">Chia sẻ tệp mẫu cho<select class="field" id="q55-share">' +
      p.channels.map(function (c) { return '<option value="' + E(c.id) + '">Nhóm Trò chuyện "' + E(c.name) + '"' + (c.members ? ' · ' + c.members + ' người' : '') + '</option>'; }).join('') +
      '<option value="">Không chia sẻ – chỉ Admin và tôi xuất được</option></select></label>' +
      '<p class="q55-hint">Máy chủ chỉ cho người được chia sẻ tải tệp mẫu. CRM gửi tệp vào nhóm đã chọn (1 tin nhắn) để Sales trong nhóm xuất được theo mẫu này.</p>' : '';
    G.modal('<div class="between"><h2>Thêm mẫu báo giá</h2><button class="ghost" onclick="g32Close()" aria-label="Đóng">✕</button></div>' +
      '<p class="g32-muted">' + E(p.file) + ' · ' + Math.max(1, Math.round(i.size / 1024)) + ' KB · ' + i.sheets.length + ' trang tính (' + E(i.sheets.join(', ')) + ')</p>' +
      '<div class="q55-check ' + (i.placeholders.length ? 'ok' : 'bad') + '"><b>Ô giữ chỗ tìm thấy (' + i.placeholders.length + ')</b><div>' + (chips(i.placeholders.filter(function (n) { return i.unknown.indexOf(n) < 0; })) || '<span class="g32-muted">Chưa có</span>') + '</div></div>' +
      (i.unknown.length ? '<div class="q55-check warn"><b>Ô giữ chỗ lạ (' + i.unknown.length + ') – sẽ để trống khi xuất</b><div>' + chips(i.unknown, 'warn') + '</div></div>' : '') +
      '<div class="q55-check ' + (i.itemRows.length ? 'ok' : 'warn') + '"><b>Bảng hạng mục</b><div>' + (i.itemRows.length ? i.itemRows.map(function (r) { return 'Trang "' + E(r.sheet) + '", dòng ' + r.row + ' – nhân bản theo số hạng mục'; }).join('<br>') : 'Không có dòng {{#items}}') + '</div></div>' +
      (i.warnings.filter(function (w) { return w.indexOf('Ô giữ chỗ lạ') !== 0; }).length ? '<ul class="q55-warn">' + i.warnings.filter(function (w) { return w.indexOf('Ô giữ chỗ lạ') !== 0; }).map(function (w) { return '<li>' + E(w) + '</li>'; }).join('') + '</ul>' : '') +
      '<label class="g32-label">Tên mẫu<input class="field" id="q55-name" maxlength="80" value="' + E(p.file.replace(/\.xlsx$/i, '').replace(/[_-]+/g, ' ')) + '"></label>' +
      '<label class="g32-label">Mô tả<input class="field" id="q55-desc" maxlength="240" placeholder="vd: Mẫu tiếng Anh có logo, dùng cho khách nước ngoài"></label>' +
      '<div class="g32-label">Dịch vụ áp dụng (gợi ý mẫu phù hợp khi xuất)<div class="q55-svcs">' + svcBoxes([]) + '</div></div>' +
      '<label class="q55-svc"><input type="checkbox" id="q55-def"> Đặt làm mẫu mặc định khi xuất</label>' + share +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" id="q55-save" onclick="g55TplSave()">Lưu mẫu</button></div>', true);
  }
  window.g55TplSave = async function () {
    var p = pending; if (!p || !canManage()) return;
    var name = ((document.getElementById('q55-name') || {}).value || '').trim().slice(0, 80);
    if (!name) { notice('Nhập tên mẫu.'); return; }
    var desc = ((document.getElementById('q55-desc') || {}).value || '').trim().slice(0, 240);
    var svcs = [].map.call(document.querySelectorAll('input[name=q55svc]:checked'), function (x) { return x.value; }).filter(function (s) { return SERVICES.indexOf(s) >= 0; });
    var def = !!(document.getElementById('q55-def') || {}).checked, shareSel = document.getElementById('q55-share'), channelId = shareSel ? shareSel.value : '';
    var btn = document.getElementById('q55-save'); if (btn) { btn.disabled = true; btn.textContent = 'Đang lưu…'; }
    var id = 'tpl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    var meta = { id: id, name: name, description: desc, services: svcs, fileName: p.file.slice(0, 180), size: p.bytes.length, placeholders: p.info.placeholders.slice(0, 80), unknown: p.info.unknown.slice(0, 40), itemRows: p.info.itemRows.slice(0, 5), uploadedBy: typeof G.me === 'function' ? G.me() : '', uploadedAt: new Date().toISOString() };
    try {
      if (server) {
        var f = await uploadFile(p.bytes, p.file, channelId ? 'chat' : 'quoteTemplates'); meta.fileId = f.id;
        if (channelId) {
          var ch = p.channels.find(function (c) { return String(c.id) === String(channelId); }) || {};
          try { var mid = await shareFile(f.id, channelId, name); meta.share = { channelId: Number(channelId) || channelId, channelName: ch.name || '', messageId: mid || null }; }
          catch (e) { notice('Đã lưu mẫu nhưng chưa chia sẻ được: ' + errMsg(e) + ' – Sales chưa xuất được mẫu này, hãy bấm "Chia sẻ lại".'); }
        }
      } else await localPut(id, p.bytes);
      cache.set(id, p.bytes);
      var q = writable(); q.list.push(meta); if (def) q.defaultId = id; q.updatedAt = new Date().toISOString();
      pending = null; save(); G.closeModal(); render();
      notice('Đã thêm mẫu báo giá "' + name + '"' + (meta.unknown.length ? ' · lưu ý ' + meta.unknown.length + ' ô giữ chỗ lạ' : ''));
    } catch (e) { console.error(e); notice('Không lưu được mẫu: ' + errMsg(e)); if (btn) { btn.disabled = false; btn.textContent = 'Lưu mẫu'; } }
  };

  // ---------------------------------------------------------------- quản lý mẫu
  function findUp(id) { return uploaded().find(function (t) { return t.id === id; }); }
  window.g55TplDefault = function (id) {
    if (!canManage() || !byId(id)) return;
    var q = writable(); q.defaultId = id; q.updatedAt = new Date().toISOString(); save(); render(); notice('Đã đặt "' + byId(id).name + '" làm mẫu mặc định khi xuất.');
  };
  window.g55TplEdit = function (id) {
    var t = findUp(id); if (!t || !canManage()) return;
    G.modal('<div class="between"><h2>Sửa mẫu báo giá</h2><button class="ghost" onclick="g32Close()" aria-label="Đóng">✕</button></div>' +
      '<label class="g32-label">Tên mẫu<input class="field" id="q55-name" maxlength="80" value="' + E(t.name) + '"></label>' +
      '<label class="g32-label">Mô tả<input class="field" id="q55-desc" maxlength="240" value="' + E(t.description || '') + '"></label>' +
      '<div class="g32-label">Dịch vụ áp dụng<div class="q55-svcs">' + svcBoxes(t.services || []) + '</div></div>' +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" onclick="g55TplEditSave(\'' + E(id) + '\')">Lưu</button></div>');
  };
  window.g55TplEditSave = function (id) {
    if (!canManage() || !SAFE_ID.test(String(id))) return;
    var q = writable(), t = q.list.find(function (x) { return x && x.id === id; }); if (!t) return;
    var name = ((document.getElementById('q55-name') || {}).value || '').trim().slice(0, 80); if (!name) { notice('Nhập tên mẫu.'); return; }
    t.name = name; t.description = ((document.getElementById('q55-desc') || {}).value || '').trim().slice(0, 240);
    t.services = [].map.call(document.querySelectorAll('input[name=q55svc]:checked'), function (x) { return x.value; }).filter(function (s) { return SERVICES.indexOf(s) >= 0; });
    t.updatedAt = q.updatedAt = new Date().toISOString(); save(); G.closeModal(); render(); notice('Đã lưu thông tin mẫu.');
  };
  window.g55TplDelete = async function (id) {
    var t = findUp(id); if (!t || !canManage()) return;
    if (!(await G.ask('Xoá mẫu "' + t.name + '" khỏi danh sách? Sales sẽ không chọn được mẫu này khi xuất nữa.' + (t.share && t.share.messageId ? '\nTin nhắn chia sẻ mẫu trong nhóm "' + (t.share.channelName || 'Trò chuyện') + '" cũng được xoá (nếu bạn có quyền).' : ''), { title: 'Xoá mẫu báo giá', ok: 'Xoá', danger: true }))) return;
    var q = writable(); q.list = q.list.filter(function (x) { return x && x.id !== id; }); if (q.defaultId === id) q.defaultId = 'sys-v28';
    q.updatedAt = new Date().toISOString(); cache.delete(id); save(); render(); notice('Đã xoá mẫu "' + t.name + '".');
    if (server && t.share && t.share.messageId) G.api('/api/chat/messages/' + encodeURIComponent(t.share.messageId), { method: 'DELETE' }).catch(function () {});
    if (!server) localDel(id);
  };
  window.g55TplDownload = function (id) {
    var t = byId(id); if (!t) return;
    if (t.kind === 'v27') { var b = t.b64(), bin = atob(b), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); download(u, slug(t.name) + '.xlsx'); return; }
    loadBytes(t).then(function (bytes) { download(bytes, t.fileName || (slug(t.name) + '.xlsx')); }).catch(function (e) { notice(errMsg(e)); });
  };
  window.g55TplBlank = function () { T.blankTemplate({ guide: true }).then(function (b) { download(b, 'Mau_bao_gia_trang_co_o_giu_cho.xlsx'); notice('Đã tải mẫu trắng – mở bằng Excel, chỉnh bố cục / logo rồi tải lên lại.'); }); };
  window.g55TplReshare = async function (id) {
    var t = findUp(id); if (!t || !canManage() || !server) return;
    var chans = await shareChannels(); if (!chans.length) { notice('Không tìm thấy nhóm Trò chuyện "Toàn công ty" / "Kinh doanh" mà bạn là thành viên.'); return; }
    G.modal('<div class="between"><h2>Chia sẻ lại mẫu</h2><button class="ghost" onclick="g32Close()" aria-label="Đóng">✕</button></div><p class="g32-muted">Gửi lại tệp "' + E(t.name) + '" vào nhóm Trò chuyện để thành viên nhóm xuất được theo mẫu.</p>' +
      '<label class="g32-label">Nhóm<select class="field" id="q55-share">' + chans.map(function (c) { return '<option value="' + E(c.id) + '">' + E(c.name) + (c.members ? ' · ' + c.members + ' người' : '') + '</option>'; }).join('') + '</select></label>' +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" id="q55-save" onclick="g55TplReshareGo(\'' + E(id) + '\')">Chia sẻ</button></div>');
    window.g55TplReshareGo = async function (tid) {
      var sel = document.getElementById('q55-share'), cid = sel && sel.value, ch = chans.find(function (c) { return String(c.id) === String(cid); }) || {};
      var btn = document.getElementById('q55-save'); if (btn) { btn.disabled = true; btn.textContent = 'Đang gửi…'; }
      try {
        var t2 = findUp(tid), bytes = await loadBytes(t2), f = await uploadFile(bytes, t2.fileName || (slug(t2.name) + '.xlsx'), 'chat'), mid = await shareFile(f.id, cid, t2.name);
        var q = writable(), m = q.list.find(function (x) { return x && x.id === tid; }); if (m) { m.fileId = f.id; m.share = { channelId: Number(cid) || cid, channelName: ch.name || '', messageId: mid || null }; m.updatedAt = new Date().toISOString(); }
        cache.set(tid, bytes); save(); G.closeModal(); render(); notice('Đã chia sẻ mẫu "' + t2.name + '" vào nhóm ' + (ch.name || '') + '.');
      } catch (e) { notice('Chưa chia sẻ được: ' + errMsg(e)); if (btn) { btn.disabled = false; btn.textContent = 'Chia sẻ'; } }
    };
  };

  // ---------------------------------------------------------------- giao diện tab "Mẫu báo giá"
  function guideHTML() {
    var row = function (k, v, scope) { return '<tr><td><code>{{' + E(k) + '}}</code></td><td>' + E(v) + '</td><td>' + scope + '</td></tr>'; };
    return '<details class="q55-guide"><summary>Hướng dẫn ô giữ chỗ (placeholder)</summary><p>Gõ ô giữ chỗ vào ô Excel của mẫu. Ô chỉ chứa 1 ô giữ chỗ dạng số (tiền, số lượng) được ghi thành <b>số</b> và giữ định dạng của ô; có thể ghép chữ, vd <code>Kính gửi: {{khach_hang}}</code>. ' +
      'Thêm <code>{{#items}}</code> vào 1 ô của <b>dòng hạng mục</b>: dòng đó được nhân bản theo số hạng mục, các hàng, ô gộp, công thức (vd <code>SUM</code>), vùng in và hình ảnh phía dưới tự dời xuống. Tệp ≤ 2 MB, .xlsx không macro.</p>' +
      '<div class="q55-tablewrap"><table class="q55-table"><thead><tr><th>Ô giữ chỗ</th><th>Ý nghĩa</th><th>Phạm vi</th></tr></thead><tbody>' +
      Object.keys(T.FIELDS).map(function (k) { return row(k, T.FIELDS[k], 'Toàn báo giá'); }).join('') +
      Object.keys(T.ITEM_FIELDS).map(function (k) { return row(k, T.ITEM_FIELDS[k], 'Dòng {{#items}}'); }).join('') + '</tbody></table></div></details>';
  }
  function card(t) {
    var id = E(t.id), m = canManage(), dflt = t.id === defaultId();
    var meta = t.system ? 'Có sẵn trong CRM' : [t.fileName ? E(t.fileName) + (t.size ? ' · ' + Math.max(1, Math.round(t.size / 1024)) + ' KB' : '') : '', t.uploadedBy ? 'Tải lên bởi ' + E(t.uploadedBy) : '', t.uploadedAt ? E(new Date(t.uploadedAt).toLocaleDateString('vi-VN')) : ''].filter(Boolean).join(' · ');
    var share = !t.system && server ? (t.share ? '<div class="q55-share ok">Chia sẻ qua nhóm "' + E(t.share.channelName || 'Trò chuyện') + '"</div>' : '<div class="q55-share warn">Chưa chia sẻ – chỉ Admin và người tải lên xuất được mẫu này</div>') : '';
    return '<article class="q55-card' + (dflt ? ' def' : '') + '" data-tpl="' + id + '"><div class="q55-card-h"><h4>' + E(t.name) + '</h4><div>' + badges(t) + '</div></div>' +
      '<p>' + E(t.description || '') + '</p>' +
      (t.services && t.services.length ? '<div class="q55-svctags">' + t.services.map(function (s) { return '<span>' + E(s) + '</span>'; }).join('') + '</div>' : '') +
      (t.placeholders && t.placeholders.length ? '<div class="q55-phs">' + t.placeholders.length + ' ô giữ chỗ' + (t.unknown && t.unknown.length ? ' · <span class="q55-warntxt">' + t.unknown.length + ' ô lạ: ' + E(t.unknown.join(', ')) + '</span>' : '') + '</div>' : '') +
      '<small class="q55-meta">' + meta + '</small>' + share +
      '<div class="q55-actions"><button class="v26-btn" onclick="g55ExportWith(\'' + id + '\')">⬇ Xuất bản nháp theo mẫu</button>' +
      '<button class="v26-outline" onclick="g55TplDownload(\'' + id + '\')">Tải tệp mẫu</button>' +
      (m && !dflt ? '<button class="v26-outline" onclick="g55TplDefault(\'' + id + '\')">★ Đặt mặc định</button>' : '') +
      (m && !t.system ? '<button class="v26-outline" onclick="g55TplEdit(\'' + id + '\')">Sửa</button>' + (server ? '<button class="v26-outline" onclick="g55TplReshare(\'' + id + '\')">Chia sẻ lại</button>' : '') + '<button class="v26-outline q55-del" onclick="g55TplDelete(\'' + id + '\')">Xoá</button>' : '') + '</div></article>';
  }
  function libraryHTML() {
    var up = uploaded(), d = ((state.v26 || {}).draft || []).length;
    return '<div class="q55-lib"><div class="q55-head"><div><h3>Thư viện mẫu báo giá</h3><p class="v26-desc">Mẫu Excel của công ty (logo, tiếng Anh, rút gọn, theo dịch vụ…) dùng ô giữ chỗ <code>{{khach_hang}}</code>, <code>{{tong_sau_vat}}</code>… Khi xuất, Sales chọn mẫu – CRM điền dữ liệu bản nháp và giữ nguyên định dạng của mẫu.</p></div>' +
      '<div class="q55-headbtn">' + (canManage() ? '<button class="v26-btn" onclick="g55TplUpload()">⬆ Tải mẫu .xlsx lên</button>' : '') + '<button class="v26-outline" onclick="g55TplBlank()">⬇ Mẫu trắng có sẵn ô giữ chỗ</button>' + (d ? '<button class="v26-outline" onclick="g55OpenExport()">Xuất bản nháp (' + d + ' dòng)…</button>' : '') + '</div></div>' +
      (canManage() ? '' : '<div class="v28-info">Admin, Sales Director và Ban giám đốc tải lên / đặt mẫu mặc định. Bạn chọn mẫu khi bấm Xuất báo giá ở bước soạn.</div>') +
      guideHTML() +
      '<h4 class="q55-sec">Mẫu hệ thống</h4><div class="q55-grid">' + all().filter(function (t) { return t.system; }).map(card).join('') + '</div>' +
      '<h4 class="q55-sec">Mẫu đã tải lên (' + up.length + ')</h4>' + (up.length ? '<div class="q55-grid">' + up.map(card).join('') + '</div>' : '<div class="q55-empty">Chưa có mẫu nào. ' + (canManage() ? 'Bấm "⬆ Tải mẫu .xlsx lên" – hoặc tải mẫu trắng về để làm theo.' : '') + '</div>') + '</div>';
  }

  // ---------------------------------------------------------------- hiển thị đúng nhà cung cấp AI (OpenAI / Claude)
  // Nhân viên không được biết nhà cung cấp (máy chủ ẩn trường provider) → hiển thị "AI"; Admin thấy đúng activeProvider.
  var aiName = 'AI', asked = false;
  function loadProvider() {
    if (asked || !server || role() !== 'admin') return; asked = true;
    G.api('/api/ai/status').then(function (r) { var p = r && r.ok && r.data && r.data.provider; aiName = p === 'openai' ? 'OpenAI' : p === 'anthropic' ? 'Claude' : 'AI'; if (typeof page !== 'undefined' && page === 'aiQuotes') relabelDom(); });
  }
  function relabel(s) { if (aiName === 'Claude' || s.indexOf('laude') < 0 && s.indexOf('LAUDE') < 0) return s; return s.replace(/Claude AI/g, aiName === 'AI' ? 'AI' : aiName + ' AI').replace(/Claude/g, aiName).replace(/CLAUDE/g, aiName.toUpperCase()); }
  function relabelDom() {
    var root = document.querySelector('main .content'); if (!root || (state.v28 && state.v28.tab === 'v37ai')) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: function (n) { return n.parentNode && n.parentNode.closest && n.parentNode.closest('#v37-aicfg,textarea,script,style,.g36-chat') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } }), n, list = [];
    while ((n = w.nextNode())) if (/claude/i.test(n.nodeValue)) list.push(n);
    list.forEach(function (x) { var v = relabel(x.nodeValue); if (v !== x.nodeValue) x.nodeValue = v; });
    root.querySelectorAll('[placeholder*="laude"],[title*="laude"]').forEach(function (el) { ['placeholder', 'title'].forEach(function (a) { var v = el.getAttribute(a); if (v) el.setAttribute(a, relabel(v)); }); });
  }
  if (typeof notice === 'function') { var origNotice = notice; notice = function (t) { return origNotice.call(this, typeof t === 'string' && typeof page !== 'undefined' && page === 'aiQuotes' ? relabel(t) : t); }; }
  var mo = null, moT = 0;
  function watchLabels() {
    if (mo || typeof MutationObserver === 'undefined') return;
    mo = new MutationObserver(function () { if (typeof page === 'undefined' || page !== 'aiQuotes' || moT) return; moT = setTimeout(function () { moT = 0; relabelDom(); }, 60); });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  // ---------------------------------------------------------------- gắn vào trang AI Báo giá
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    if (typeof page === 'undefined' || page !== 'aiQuotes' || !access()) return;
    var root = document.querySelector('main .content'); if (!root) return;
    var tab = state.v28 && state.v28.tab;
    var tabs = root.querySelector('.v28-tabs');
    if (tabs) tabs.querySelectorAll('button').forEach(function (b) { if (/v28Tab\('templates'\)/.test(b.getAttribute('onclick') || '')) b.textContent = '📄 Mẫu báo giá'; });
    if (tab === 'templates') {
      var cardEl = root.querySelector('.v28-brief .v28-card');
      if (cardEl && !root.querySelector('.q55-lib')) { cardEl.classList.add('q55-wrap'); cardEl.innerHTML = libraryHTML(); }
    }
    if (tab === 'quote' || !tab) {
      // ô chọn "Mẫu Excel muốn xuất" ở bước 1 → danh sách đầy đủ, nhớ theo từng người
      root.querySelectorAll('select').forEach(function (s) {
        if (!/v28Edit\('template'/.test(s.getAttribute('onchange') || '') || s.dataset.q55) return;
        s.dataset.q55 = '1'; s.removeAttribute('onchange');
        var cur = chosenId();
        s.innerHTML = all().map(function (t) { return '<option value="' + E(t.id) + '"' + (t.id === cur ? ' selected' : '') + '>' + E(t.name) + (t.id === defaultId() ? ' (mặc định)' : '') + '</option>'; }).join('');
        s.onchange = function () { state.v26 = state.v26 || {}; state.v26.template = s.value; save(); };
        var lab = s.parentNode && s.parentNode.querySelector('span'); if (lab) lab.textContent = 'Mẫu báo giá khi xuất';
      });
      root.querySelectorAll('button').forEach(function (b) {
        if (/^v28Export\(\)$/.test(b.getAttribute('onclick') || '') && !b.dataset.q55) { b.dataset.q55 = '1'; b.textContent = '⬇ Xuất báo giá theo mẫu…'; b.title = 'Mẫu đang chọn: ' + ((byId(chosenId()) || {}).name || ''); }
      });
    }
    loadProvider(); relabelDom(); watchLabels();
  });
  window.GokuV55Quotes = { all: all, chosenId: chosenId, details: details, exportWith: exportWith, buildFile: buildFile, loadBytes: loadBytes };
})();
