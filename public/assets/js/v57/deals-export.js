/* Goku CRM V5.7 · Cơ hội – Xuất Excel để lưu trữ
   - Nút "Xuất Excel" trên trang Cơ hội: xuất danh sách THEO BỘ LỌC ĐANG ÁP DỤNG (thương hiệu, dịch vụ, người phụ trách, năm,
     trạng thái, Sales) hoặc "Tất cả cơ hội tôi được xem". Chỉ dùng dữ liệu đã có trong trình duyệt – máy chủ đã lọc theo phạm vi
     quyền (scope) và đã ẩn trường hoa hồng với Admin / Admin hồ sơ (field-guard V5.1) → không lộ thêm dữ liệu.
   - Cột % hoa hồng chỉ xuất cho vai trò được xem hoa hồng (Sales, Trưởng phòng KD, Sales Director, Kế toán, BOD) – Admin không.
   - Số tiền là số (định dạng #,##0). Tên tệp Goku_CoHoi_<ngày>.xlsx. SheetJS (assets/vendor/xlsx.full.min.js) nếu nạp được,
     nếu không (bản offline 1 tệp, không mạng) dùng bộ ghi .xlsx tối giản bên dưới.
   - Phần dựng dòng (dealSheet) là hàm thuần – kiểm thử ở test/deals-v57.test.js. */
(function (root) {
  'use strict';
  var COMMISSION_ROLES = ['sales', 'sales_lead', 'sales_director', 'accountant', 'bod'];
  var list = function (v) { return Array.isArray(v) ? v : []; };
  var num = function (v) { if (typeof v === 'number') return isFinite(v) ? Math.round(v) : 0; var n = Number(String(v == null ? 0 : v).replace(/[^\d-]/g, '')); return isFinite(n) ? n : 0; };
  var pad = function (n) { return String(n).padStart(2, '0'); };
  /** Ngày dạng YYYY-MM-DD từ ISO / "dd/mm/yyyy, hh:mm:ss" / "hh:mm:ss dd/mm/yyyy" (toLocaleString vi-VN) */
  function day(v) {
    var s = String(v == null ? '' : v).trim(); if (!s) return '';
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s); if (m) return m[3] + '-' + pad(m[2]) + '-' + pad(m[1]);
    return '';
  }
  var itemVat = function (s) { return s && s.vat === 'KCT' ? 0 : (Number(s && s.vat) || 0) * (Number(s && s.amount) || 0) / 100; };
  function services(d) { var a = []; list(d.serviceItems).forEach(function (s) { if (s && s.service && a.indexOf(s.service) < 0) a.push(s.service); }); return a.join(', ') || d.service || ''; }
  function noteText(n) { if (n == null) return ''; if (typeof n === 'string') return n; var t = n.text || n.note || n.content || ''; var dt = n.date || n.at || ''; return (dt ? '[' + String(dt).slice(0, 20) + '] ' : '') + t; }
  function updated(d) {
    var best = day(d.updatedAt) || '';
    list(d.history).forEach(function (h) { var x = day(h && (h.at || h.date)); if (x > best) best = x; });
    list(d.notes).forEach(function (n) { var x = n && typeof n === 'object' ? day(n.date || n.at) : ''; if (x > best) best = x; });
    return best || day(d.createdAt) || day(d.created);
  }
  function origin(d) { var o = d.origin || (d.leadId ? 'Marketing' : 'Sales / Quan hệ'); var src = [d.leadSource, d.leadCampaign].filter(Boolean).join(' · '); return o + (src ? ' · ' + src : ''); }
  /** Sheet "Cơ hội". opt: { contactOf(d) → {name, phone, email}, commission: true/false } */
  function dealSheet(deals, opt) {
    opt = opt || {};
    var com = !!opt.commission && list(deals).some(function (d) { return d && ('commissionRate' in d || 'marketingShare' in d); });
    var head = ['STT', 'Mã Quote', 'Tên cơ hội', 'Khách hàng', 'Người liên hệ', 'SĐT liên hệ', 'Email liên hệ', 'Sales phụ trách', 'Thương hiệu', 'Dịch vụ',
      'Giá trị dự kiến (trước VAT)', 'Tiền VAT', 'Giá trị sau VAT', 'Phát sinh nghiệm thu', 'Giảm giá', 'Refund', 'Giá trị sau nghiệm thu',
      'Trạng thái', 'Nguồn', 'Năm', 'Ngày tạo', 'Người tạo', 'Ngày cập nhật', 'Ngày chốt', 'Ghi chú'];
    if (com) head.push('% Hoa hồng', '% chia Marketing');
    var money = [10, 11, 12, 13, 14, 15, 16], tot = [0, 0, 0, 0, 0, 0, 0];
    var rows = list(deals).filter(Boolean).map(function (d, i) {
      var ct = (opt.contactOf && opt.contactOf(d)) || {};
      var price = num(d.price), vat = Math.round(list(d.serviceItems).reduce(function (s, x) { return s + itemVat(x); }, 0)), adj = num(d.acceptanceAdjust), disc = num(d.discount), ref = num(d.refund);
      var net = Math.max(0, price + adj - disc - ref), vals = [price, vat, price + vat, adj, disc, ref, net];
      vals.forEach(function (v, k) { tot[k] += v; });
      var r = [i + 1, d.quote || '', d.name || '', d.customer || '', ct.name || d.contact || '', ct.phone || '', ct.email || '', d.sales || '', d.brand || '', services(d)]
        .concat(vals, [d.status || '', origin(d), String(d.year || ''), day(d.created) || day(d.createdAt), d.createdBy || '', updated(d), ['Chốt', 'Hoàn thành'].indexOf(d.status) >= 0 ? day(d.closedAt) : '', list(d.notes).map(noteText).filter(Boolean).join(' | ').slice(0, 32000)]);
      if (com) r.push('commissionRate' in d ? Number(d.commissionRate) || 0 : '', 'marketingShare' in d ? Number(d.marketingShare) || 0 : '');
      return r;
    });
    var total = ['', 'Cộng', rows.length + ' cơ hội', '', '', '', '', '', '', ''].concat(tot);
    var widths = [6, 13, 34, 30, 22, 14, 24, 20, 11, 24, 18, 14, 18, 16, 14, 12, 18, 12, 24, 7, 11, 18, 13, 11, 60].concat(com ? [11, 14] : []);
    return { name: 'Cơ hội', rows: [head].concat(rows, [total]), money: money, head: [0, rows.length + 1], widths: widths };
  }
  function infoSheet(meta) {
    var rows = [['GOKU CRM – DANH SÁCH CƠ HỘI'], ['Phạm vi', meta.scope || ''], ['Bộ lọc', meta.filters || 'Không lọc'], ['Số cơ hội', String(meta.count || 0)], ['Người xuất', meta.by || ''], ['Thời điểm xuất', meta.at || ''], [],
      ['Ghi chú', 'Chỉ gồm cơ hội tài khoản được xem theo phân quyền CRM. Giá trị sau nghiệm thu = giá trị trước VAT + phát sinh nghiệm thu − giảm giá − refund.' + (meta.commission ? '' : ' Không gồm thông tin hoa hồng.')]];
    return { name: 'Thông tin xuất', rows: rows, money: [], head: [0], widths: [18, 90] };
  }
  function fileName(d) { return 'Goku_CoHoi_' + d + '.xlsx'; }

  // ---------- bộ ghi .xlsx tối giản (ZIP không nén) – dự phòng khi không nạp được SheetJS
  var CRC_T = null;
  function crc32(u8) { if (!CRC_T) { CRC_T = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } } var crc = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) crc = CRC_T[(crc ^ u8[i]) & 0xFF] ^ (crc >>> 8); return (crc ^ 0xFFFFFFFF) >>> 0; }
  function utf8(s) { return new TextEncoder().encode(s); }
  function zip(files) {
    var parts = [], cen = [], off = 0, le = function (n, w) { var a = []; for (var i = 0; i < w; i++) { a.push(n & 0xFF); n = n >>> 8; } return a; };
    files.forEach(function (f) {
      var nm = utf8(f.name), crc = crc32(f.data), sz = f.data.length;
      var h = [0x50, 0x4b, 0x03, 0x04].concat(le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(sz, 4), le(sz, 4), le(nm.length, 2), le(0, 2));
      parts.push(new Uint8Array(h), nm, f.data);
      cen.push(new Uint8Array([0x50, 0x4b, 0x01, 0x02].concat(le(20, 2), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(sz, 4), le(sz, 4), le(nm.length, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(off, 4))), nm);
      off += h.length + nm.length + sz;
    });
    var csz = cen.reduce(function (s, x) { return s + x.length; }, 0), all = parts.concat(cen, [new Uint8Array([0x50, 0x4b, 0x05, 0x06].concat(le(0, 2), le(0, 2), le(files.length, 2), le(files.length, 2), le(csz, 4), le(off, 4), le(0, 2)))]);
    var out = new Uint8Array(all.reduce(function (s, x) { return s + x.length; }, 0)), p = 0; all.forEach(function (x) { out.set(x, p); p += x.length; }); return out;
  }
  var xe = function (s) { return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  function col(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function xlsxLite(sheets) {
    var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', NS = 'http://schemas.openxmlformats.org/', f = [];
    f.push({ name: '[Content_Types].xml', data: utf8(X + '<Types xmlns="' + NS + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map(function (_, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>') });
    f.push({ name: '_rels/.rels', data: utf8(X + '<Relationships xmlns="' + NS + 'package/2006/relationships"><Relationship Id="rId1" Type="' + NS + 'officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') });
    f.push({ name: 'xl/workbook.xml', data: utf8(X + '<workbook xmlns="' + NS + 'spreadsheetml/2006/main" xmlns:r="' + NS + 'officeDocument/2006/relationships"><sheets>' + sheets.map(function (s, i) { return '<sheet name="' + xe(String(s.name).slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>') });
    f.push({ name: 'xl/_rels/workbook.xml.rels', data: utf8(X + '<Relationships xmlns="' + NS + 'package/2006/relationships">' + sheets.map(function (_, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + NS + 'officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="' + NS + 'officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>') });
    f.push({ name: 'xl/styles.xml', data: utf8(X + '<styleSheet xmlns="' + NS + 'spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="3" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>') });
    sheets.forEach(function (sh, si) {
      var hd = {}; list(sh.head).forEach(function (r) { hd[r] = 1; });
      var body = sh.rows.map(function (r, ri) { return '<row r="' + (ri + 1) + '">' + list(r).map(function (v, ci) { if (v === '' || v == null) return ''; var ref = col(ci) + (ri + 1), b = hd[ri] ? 2 : 0; if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '" s="' + (b + (list(sh.money).indexOf(ci) >= 0 ? 1 : 0)) + '"><v>' + v + '</v></c>'; return '<c r="' + ref + '" t="inlineStr"' + (b ? ' s="2"' : '') + '><is><t xml:space="preserve">' + xe(v) + '</t></is></c>'; }).join('') + '</row>'; }).join('');
      f.push({ name: 'xl/worksheets/sheet' + (si + 1) + '.xml', data: utf8(X + '<worksheet xmlns="' + NS + 'spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' + list(sh.widths).map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>' + body + '</sheetData></worksheet>') });
    });
    return zip(f);
  }

  var API = { dealSheet: dealSheet, infoSheet: infoSheet, fileName: fileName, xlsxLite: xlsxLite, day: day, COMMISSION_ROLES: COMMISSION_ROLES };
  if (typeof module === 'object' && module && module.exports) { module.exports = API; return; }
  root.GokuDealsExport = API;

  // =====================================================================  giao diện (trình duyệt)
  var G = root.GOKU; if (!G) return;
  var server = G.mode === 'server';
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var role = function () { return server ? ((G.user && G.user.role) || '') : ((typeof state !== 'undefined' && state.v2Role) || 'admin'); };
  var toast = function (m) { if (typeof notice === 'function') notice(m); };
  var curPage = function () { try { return page; } catch (e) { return ''; } };
  var vnDay = function () { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); };
  var ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>';
  var gv = function (n, d) { try { var v = root[n]; return v === undefined ? d : v; } catch (e) { return d; } };

  function filtered() { try { return typeof filteredList === 'function' ? filteredList('deal') : (state.deals || []); } catch (e) { return (state.deals || []).slice(); } }
  function filterText() {
    var a = [];
    [['dealBrandFilter', 'Tất cả thương hiệu', 'Thương hiệu'], ['dealServiceFilter', 'Tất cả dịch vụ', 'Dịch vụ'], ['dealOwnerFilter', 'Người phụ trách', 'Người phụ trách'], ['dealYearFilter', 'Tất cả năm', 'Năm'], ['dealStatusFilter', 'Tất cả trạng thái', 'Trạng thái']].forEach(function (f) { var v = gv(f[0], f[1]); if (v && v !== f[1]) a.push(f[2] + ': ' + v); });
    try { if (typeof saleFilter !== 'undefined' && saleFilter && saleFilter !== 'Tất cả Sales') a.push('Sales: ' + saleFilter); } catch (e) {}
    return a.join(' · ');
  }
  function contactOf(d) {
    var C = G.v51Customers, ct = null;
    try { if (C && d.contactId !== undefined && d.contactId !== '' && d.contactId != null) ct = C.contById(d.contactId); } catch (e) {}
    if (!ct && d.contact) { var nm = String(d.contact).trim().toLowerCase(); ct = (state.contacts || []).filter(function (c) { return c && String(c.name || '').trim().toLowerCase() === nm; })[0] || null; }
    return ct ? { name: ct.name || d.contact || '', phone: ct.phone || ct.mobile || '', email: ct.email || '' } : { name: d.contact || '' };
  }
  function lib() {
    if (root.XLSX) return Promise.resolve(root.XLSX);
    var p = typeof loadSheetJs17 === 'function' ? loadSheetJs17() : new Promise(function (res, rej) { var s = document.createElement('script'); s.src = 'assets/vendor/xlsx.full.min.js'; s.onload = res; s.onerror = function () { rej(new Error('Không tải được SheetJS')); }; document.head.appendChild(s); });
    return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('Hết thời gian nạp SheetJS')); }, 9000); })]).then(function () { if (!root.XLSX) throw new Error('Không nạp được SheetJS'); return root.XLSX; });
  }
  function build(X, sheets) {
    var wb = X.utils.book_new();
    sheets.forEach(function (sp) {
      var ws = X.utils.aoa_to_sheet(sp.rows);
      sp.rows.forEach(function (r, ri) { r.forEach(function (v, ci) { if (typeof v === 'number' && sp.money.indexOf(ci) >= 0) { var c = ws[X.utils.encode_cell({ r: ri, c: ci })]; if (c) c.z = '#,##0'; } }); });
      ws['!cols'] = sp.widths.map(function (w) { return { wch: w }; });
      X.utils.book_append_sheet(wb, ws, sp.name);
    });
    return X.write(wb, { bookType: 'xlsx', type: 'array' });
  }
  function save(name, bytes) {
    var blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 3000);
  }
  /** scope: 'filter' (bộ lọc đang áp dụng) | 'all' (tất cả cơ hội tôi được xem) */
  function exportDeals(scope) {
    var deals = scope === 'all' ? (state.deals || []).slice() : filtered();
    var com = COMMISSION_ROLES.indexOf(role()) >= 0;
    var ft = filterText();
    var me = (G.me && G.me()) || (G.user && G.user.name) || '';
    var sh = [dealSheet(deals, { contactOf: contactOf, commission: com }), infoSheet({ scope: scope === 'all' ? 'Tất cả cơ hội tài khoản được xem' : 'Theo bộ lọc đang áp dụng trên trang Cơ hội', filters: scope === 'all' ? 'Không lọc' : (ft || 'Không lọc'), count: deals.length, by: me, at: new Date().toLocaleString('vi-VN', { hour12: false }), commission: com && sh0HasCom(deals) })];
    var name = fileName(vnDay());
    return lib().then(function (X) { return build(X, sh); }, function (e) { console.warn('[V5.7 cơ hội] dùng bộ ghi Excel dự phòng:', e.message); return xlsxLite(sh); })
      .then(function (bytes) { save(name, bytes); toast('Đã xuất ' + deals.length + ' cơ hội ra ' + name); return name; })
      .catch(function (e) { toast('Không xuất được Excel: ' + (e && e.message || e)); });
  }
  function sh0HasCom(deals) { return deals.some(function (d) { return d && ('commissionRate' in d || 'marketingShare' in d); }); }
  function dialog() {
    var nf = filtered().length, na = (state.deals || []).length, ft = filterText();
    G.modal('<div class="v57dx" role="dialog" aria-labelledby="v57dx_t"><div class="between"><h2 id="v57dx_t">' + ICON + ' Xuất Excel danh sách cơ hội</h2><button class="ghost" data-v57dx="close" aria-label="Đóng">✕</button></div>' +
      '<p class="g32-muted">Tệp gồm mã Quote, tên cơ hội, khách hàng, người liên hệ (SĐT / email), Sales, dịch vụ, giá trị dự kiến &amp; sau nghiệm thu, trạng thái, nguồn, ngày tạo / cập nhật / chốt, ghi chú. Số tiền là số để cộng, lọc trong Excel.</p>' +
      '<label class="v57dx-opt"><input type="radio" name="v57dx_scope" value="filter" checked><span><b>Theo bộ lọc đang áp dụng</b> – ' + nf + ' cơ hội<small>' + E(ft || 'Không có bộ lọc nào (toàn bộ danh sách đang hiển thị)') + '</small></span></label>' +
      '<label class="v57dx-opt"><input type="radio" name="v57dx_scope" value="all"><span><b>Tất cả cơ hội tôi được xem</b> – ' + na + ' cơ hội<small>Theo phân quyền dữ liệu của tài khoản</small></span></label>' +
      (COMMISSION_ROLES.indexOf(role()) < 0 ? '<p class="g32-muted v57dx-note">Tệp không gồm thông tin hoa hồng.</p>' : '') +
      '<div class="g32-actions"><button class="ghost" data-v57dx="close">Huỷ</button><button class="btn" data-v57dx="go">' + ICON + ' Xuất Excel</button></div></div>');
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-v57dx]'); if (!b) return;
    var k = b.getAttribute('data-v57dx');
    if (k === 'open') { e.preventDefault(); dialog(); return; }
    if (k === 'close') { G.closeModal(); return; }
    if (k === 'go') {
      var r = document.querySelector('input[name="v57dx_scope"]:checked'), scope = r ? r.value : 'filter';
      b.disabled = true; b.textContent = 'Đang tạo tệp…';
      exportDeals(scope).then(function () { G.closeModal(); });
    }
  });
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    if (curPage() !== 'deals') return;
    var tools = document.querySelector('main .content .hrow .tools'); if (!tools || tools.querySelector('.v57dx-btn')) return;
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'ghost v57dx-btn'; btn.setAttribute('data-v57dx', 'open'); btn.title = 'Xuất danh sách cơ hội ra Excel để lưu trữ';
    btn.innerHTML = ICON + '<span>Xuất Excel</span>';
    tools.insertBefore(btn, tools.firstChild);
  });
  G.v57Deals = { exportDeals: exportDeals, open: dialog };
})(typeof window !== 'undefined' ? window : this);
