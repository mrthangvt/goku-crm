/* Goku CRM V5.6 · Tài chính & Tài sản nội bộ (menu "Tài chính & Tài sản", nhóm Phân tích & hệ thống)
   Tab: Tổng quan · Sổ thu chi · Tiền về · Báo cáo · Đề xuất chi · Tài sản · License · Kiểm kê · Lịch sử · Cài đặt.
   - Chỉ BOD (toàn quyền) & Kế toán (ghi sổ, tài sản, license, kiểm kê, xuất báo cáo) – hoặc tài khoản được BOD cấp quyền riêng.
     Quyền kiểm tra ở MÁY CHỦ (server/finance-v56.js); giao diện chỉ ẩn / hiện cho gọn.
   - Phiếu thu CRM đã xác nhận tự vào Sổ thu chi (nhãn "Từ phiếu thu PT…", mở được phiếu thu / hợp đồng; số tiền sửa ở Phiếu thu).
   - Bản offline: cùng lõi v56/finance-calc.js, dữ liệu mẫu trong localStorage, nối với state.receipts / state.contracts demo.
   - V5.7: Quản trị hệ thống mặc định xem toàn bộ + quản lý phân quyền (Cài đặt → Phân quyền: mức theo vai trò & cấp riêng);
     nút "Xuất Excel lưu trữ" (1 workbook nhiều sheet theo kỳ tháng / quý / năm / tất cả); mọi lần xuất Excel ghi lịch sử.
     Xuất bằng SheetJS (assets/vendor/xlsx.full.min.js); không nạp được (bản offline 1 tệp, không mạng) → bộ ghi F.xlsxLite.
   - Mọi chuỗi đưa vào HTML qua G.esc; thao tác qua data-fin (không chèn id vào onclick). */
(function () {
  'use strict';
  var G = window.GOKU, F = window.GokuFin;
  if (!G || !F) return;
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var server = G.mode === 'server';
  var PAGE = 'finance';
  var TABS = [['dash', 'Tổng quan'], ['ledger', 'Sổ thu chi'], ['inflow', 'Tiền về'], ['debt', 'Công nợ'], ['report', 'Báo cáo'], ['proposals', 'Đề xuất chi'], ['assets', 'Tài sản'], ['licenses', 'License'], ['audit', 'Kiểm kê'], ['log', 'Lịch sử'], ['settings', 'Cài đặt']];
  var V = { tab: 'dash', D: null, loading: false, err: '', access: null, fetchedAt: 0, logs: null, logEnt: '', f: { ledger: {}, report: { tab: 'month' }, assets: {}, licenses: {}, proposals: {}, audit: {}, settings: { tab: 'acc' } }, pitems: [], imp: null };
  try { var st = localStorage.getItem('goku-fin56-tab'); if (st && TABS.some(function (t) { return t[0] === st; })) V.tab = st; } catch (e) {}
  var fmt = F.fmt, fmtS = F.fmtS, fmtD = F.fmtD, num = F.num;
  var curPage = function () { try { return page; } catch (e) { return ''; } };
  var role = function () { return server ? ((G.user && G.user.role) || '') : (typeof state !== 'undefined' && state.v2Role) || 'admin'; };
  var meName = function () { try { return G.me ? G.me() : ''; } catch (e) { return ''; } };
  function toast(m) { if (typeof notice === 'function') notice(m); else console.log(m); }

  // ------------------------------------------------------------------ biểu tượng (nét mảnh, đồng bộ V5.3)
  var SV = function (b, sz, cls) { return '<svg class="' + (cls || 'fin-ic') + '" viewBox="0 0 24 24" width="' + (sz || 18) + '" height="' + (sz || 18) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + b + '</svg>'; };
  var P = {
    wallet: '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/><path d="M21 9h-6a3 3 0 0 0 0 6h6z"/><path d="M15.5 12h.01"/>',
    in: '<path d="M12 3v14"/><path d="m6 11 6 6 6-6"/><path d="M4 21h16"/>', out: '<path d="M12 21V7"/><path d="m6 13 6-6 6 6"/><path d="M4 3h16"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', alert: '<path d="m21.7 18-8-14a2 2 0 0 0-3.5 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3"/><path d="M12 9v4M12 17h.01"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>', file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/>',
    box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>', key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3M17 6l3 3M14 9l2 2"/>',
    qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5"/>', download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>', swap: '<path d="M7 16H3l4 4M3 16h14M17 8h4l-4-4M21 8H7"/>', link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
    print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>', lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/>', camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', bank: '<path d="M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7M12 2l8 5H4z"/>', cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'
  };
  var I = function (k, sz) { return SV(P[k] || '', sz); };

  // ------------------------------------------------------------------ tiện ích giao diện
  var opt = function (arr, sel, blank) { return (blank !== undefined ? '<option value="">' + E(blank) + '</option>' : '') + arr.map(function (x) { var v = Array.isArray(x) ? x[0] : x, t = Array.isArray(x) ? x[1] : x; return '<option value="' + E(v) + '"' + (String(sel == null ? '' : sel) === String(v) ? ' selected' : '') + '>' + E(t) + '</option>'; }).join(''); };
  var fld = function (label, html, cls) { return '<label class="fin-f' + (cls ? ' ' + cls : '') + '"><span>' + E(label) + '</span>' + html + '</label>'; };
  var inp = function (id, val, attrs) { return '<input class="field" id="' + id + '" value="' + E(val == null ? '' : val) + '"' + (attrs || '') + '>'; };
  var moneyInp = function (id, val, attrs) { return '<input class="field fin-money" id="' + id + '" inputmode="numeric" value="' + (val ? fmt(val) : '') + '"' + (attrs || '') + '>'; };
  var fv = function (id) { var e = document.getElementById(id); return e ? (e.type === 'checkbox' ? e.checked : String(e.value).trim()) : ''; };
  var chip = function (t, c) { return '<span class="fin-chip ' + (c || '') + '">' + E(t) + '</span>'; };
  var empty = function (t) { return '<div class="fin-empty">' + E(t) + '</div>'; };
  var card = function (title, body, extra, cls) { return '<section class="fin-card' + (cls ? ' ' + cls : '') + '">' + (title ? '<div class="fin-card-h"><h3>' + E(title) + '</h3>' + (extra || '') + '</div>' : '') + '<div class="fin-card-b">' + body + '</div></section>'; };
  var btn = function (label, act, attrs, cls, ic) { return '<button type="button" class="fin-btn ' + (cls || '') + '" data-fin="' + act + '"' + (attrs || '') + '>' + (ic ? I(ic, 16) : '') + '<span>' + E(label) + '</span></button>'; };
  var dattr = function (k, v) { return ' data-' + k + '="' + E(v) + '"'; };
  var sum = function (a, f) { return a.reduce(function (s, x) { return s + (f ? f(x) : x); }, 0); };
  var stat = function (k, v, s, cls, ic, act) { return '<div class="fin-stat ' + (cls || '') + (act ? ' click' : '') + '"' + (act ? ' data-fin="' + act + '" role="button" tabindex="0"' : '') + '>' + (ic ? '<span class="fin-stat-ic">' + I(ic, 18) + '</span>' : '') + '<div class="fin-stat-k">' + E(k) + '</div><div class="fin-stat-v">' + v + '</div>' + (s ? '<div class="fin-stat-s">' + s + '</div>' : '') + '</div>'; };
  var tagCls = { ok: 'green', warn: 'amber', bad: 'red', blue: 'blue' };
  function levelOf() { return V.D ? V.D.level : null; }
  var canW = function () { return F.can(levelOf(), 'write'); };
  var isBod = function () { return levelOf() === 'full'; };
  var canMg = function () { return !!(V.D && V.D.manage); };
  var isPriv = function () { return !!(V.D && V.D.privileged); };
  function accName(id) { var a = (V.D.accounts || []).filter(function (x) { return x.id === id; })[0]; return a ? a.name : '?'; }
  function daysTo(d) { return d ? F.daysBetween(V.D.today, d) : null; }
  function download(name, data, mime) { var blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' }); var u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 3000); }
  function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('Không tải được ' + src)); }; document.head.appendChild(s); }); }
  var xlsxFailed = false;
  function xlsxLib() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (xlsxFailed) return Promise.reject(new Error('Không nạp được SheetJS'));
    var p = typeof loadSheetJs17 === 'function' ? loadSheetJs17().then(function () { return window.XLSX; }) : loadScript((server ? '/' : '') + 'assets/vendor/xlsx.full.min.js').then(function () { return window.XLSX; });
    return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('Hết thời gian nạp SheetJS')); }, 9000); })])
      .then(function (X) { if (!X) throw new Error('Không nạp được SheetJS'); return X; }).catch(function (e) { xlsxFailed = true; throw e; });
  }
  /** Sheet: [tên, mảng 2 chiều, cột tiền?] (kiểu cũ) hoặc { name, rows, money: [cột] | 'all', head: [dòng], widths } */
  function spec(s) { return Array.isArray(s) ? { name: s[0], rows: s[1], money: s[2] || [], head: [0] } : s; }
  function widthsOf(sp) { return sp.widths || (sp.rows[0] || []).map(function (_, i) { return Math.min(48, Math.max(10, Math.max.apply(null, sp.rows.slice(0, 200).map(function (r) { var v = r[i]; return (typeof v === 'number' ? fmt(v) : String(v == null ? '' : v)).length + 2; })))); }); }
  function wbSheetJs(X, specs) {
    var wb = X.utils.book_new(), used = {};
    specs.forEach(function (sp) {
      var ws = X.utils.aoa_to_sheet(sp.rows);
      sp.rows.forEach(function (r, ri) { (r || []).forEach(function (v, ci) { if (typeof v === 'number' && (sp.money === 'all' ? ci > 0 : (sp.money || []).indexOf(ci) >= 0)) { var c = ws[X.utils.encode_cell({ r: ri, c: ci })]; if (c) c.z = '#,##0'; } }); });
      ws['!cols'] = widthsOf(sp).map(function (w) { return { wch: w }; });
      var nm = String(sp.name || 'Sheet').replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31), b = nm, k = 2; while (used[nm.toLowerCase()]) nm = b.slice(0, 28) + ' ' + k++; used[nm.toLowerCase()] = 1;
      X.utils.book_append_sheet(wb, ws, nm);
    });
    return X.write(wb, { bookType: 'xlsx', type: 'array' });
  }
  /** Xuất workbook → tải về + ghi lịch sử "Xuất Excel". log = { entity, summary } (không truyền → không ghi, vd tệp mẫu) */
  function xlsx(sheets, name, log) {
    var specs = sheets.map(spec);
    specs.forEach(function (sp) { if (!sp.widths) sp.widths = widthsOf(sp); });
    return xlsxLib().then(function (X) { return wbSheetJs(X, specs); }, function (e) { console.warn('[V5.7 tài chính] dùng bộ ghi Excel dự phòng:', e.message); return F.xlsxLite(specs); })
      .then(function (bytes) {
        download(name, new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        if (log) logExport(name, log);
        return name;
      }).catch(function (e) { toast('Không xuất được Excel: ' + e.message); throw e; });
  }
  function logExport(file, log) {
    var b = { file: file, entity: log.entity || 'Báo cáo', summary: (log.summary || file) };
    var p = server ? G.api('/api/finance/op/logExport', { method: 'POST', body: b }) : Promise.resolve().then(function () { F.run(demoStore(), 'logExport', b, demoUser(), F.levelOf(demoUser(), demoLoad().cfg) || 'view'); demoSave(); });
    p.then(function () { V.logs = null; if (V.tab === 'log') { loadLogs(); } }).catch(function () {});
  }
  function qrSvg(text) { if (typeof window.qrcode !== 'function') return '<div class="fin-muted">Chưa tải được thư viện QR</div>'; var q = window.qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }
  var qrText = function (a) { return 'GOKU-TS:' + a.code; };

  // ------------------------------------------------------------------ dữ liệu: máy chủ hoặc kho offline (localStorage)
  var LKEY = 'goku-fin56-demo-v1', L = null;
  function demoUser() { var r = role(); return { id: 'demo-' + r, name: meName() || 'Người dùng thử', role: r }; }
  function demoLoad() {
    if (L) return L;
    try { L = JSON.parse(localStorage.getItem(LKEY) || 'null'); } catch (e) { L = null; }
    if (!L || !L.v) { L = demoSeed(); demoSave(); }
    return L;
  }
  function demoSave() { try { localStorage.setItem(LKEY, JSON.stringify(L)); } catch (e) {} }
  function demoStore() {
    var D = demoLoad(), n = 0;
    var col = function (c) { D.data[c] = D.data[c] || {}; return D.data[c]; };
    var clone = function (x) { return JSON.parse(JSON.stringify(x)); };
    return {
      all: function (c) { var o = col(c); return Object.keys(o).map(function (k) { return clone(o[k]); }); },
      get: function (c, id) { var o = col(c); return o[id] ? clone(o[id]) : null; },
      put: function (c, r) { col(c)[r.id] = clone(r); }, del: function (c, id) { delete col(c)[id]; },
      seq: function (p, init) { D.seq = D.seq || {}; D.seq[p] = (D.seq[p] === undefined ? Number(init()) || 0 : D.seq[p]) + 1; return D.seq[p]; },
      refExists: function (ref, ex) { var o = col('txns'); return Object.keys(o).some(function (k) { var t = o[k]; return t.ref === ref && t.id !== ex && t.status !== 'void'; }); },
      codeExists: function (code, ex) { var o = col('assets'); return Object.keys(o).some(function (k) { return o[k].code === code && o[k].id !== ex; }); },
      uid: function (p) { return p + '_' + Date.now().toString(36) + (++n) + Math.random().toString(36).slice(2, 5); },
      cfg: function () { return D.cfg; }, setCfg: function (c) { D.cfg = clone(c); },
      log: function (u, action, entity, entityId, summary) { D.logs = D.logs || []; D.logs.unshift({ id: Date.now() + Math.random(), at: new Date().toISOString(), by: (u && u.name) || '', action: action, entity: entity, entityId: entityId, summary: String(summary || '').slice(0, 1000) }); if (D.logs.length > 1500) D.logs.length = 1500; },
      legacyLogKeys: function () { return (D.logs || []).filter(function (l) { return l.legacyKey; }).map(function (l) { return l.legacyKey; }); },
      legacyLog: function (k, l) { D.logs = D.logs || []; D.logs.push({ id: Date.now() + Math.random(), at: l.at || new Date().toISOString(), by: 'Bản cũ', action: l.action || '', entity: l.entity || '', entityId: l.entityId || '', summary: l.summary || '', legacy: true, legacyKey: k }); }
    };
  }
  function demoCtx() { var s = typeof state !== 'undefined' ? state : {}; return { receipts: s.receipts || [], contracts: s.contracts || [], payouts: s.commissionPayouts || [], users: (G.people || []).map(function (p) { return { id: p.id, name: p.name, username: p.username || '', role: p.role || '' }; }) }; }
  function demoSeed() {
    var y = F.today().slice(0, 4), yp = String(+y - 1), yn = String(+y + 1), m = F.today().slice(0, 7), pm = F.addMonths(m, -1), ppm = F.addMonths(m, -2);
    var D = { v: 1, data: {}, seq: {}, logs: [], cfg: null };
    L = D; var S = demoStore(), u = { id: 'demo', name: 'Kế toán Goku', role: 'accountant' }, bod = { id: 'demo-bod', name: 'Ban giám đốc', role: 'bod' };
    var cfg = F.cfgOf(null); cfg.methodMap = { 'Chuyển khoản': 'acc_bank', 'Tiền mặt': 'acc_cash', 'Chuyển khoản cá nhân': 'acc_own', 'Bù trừ công nợ': 'skip', 'Khác': 'acc_bank' }; S.setCfg(cfg);
    [['acc_cash', 'Quỹ tiền mặt VP HCM', 'TM', '', 1, 45000000], ['acc_bank', 'TK NH TCB 5555', 'NH', 'Techcombank · 1903 5555 5555', 2, 1250000000], ['acc_own', 'TK cá nhân GĐ (VCB)', 'NH', 'Vietcombank · 0071 0000 1234', 3, 80000000]].forEach(function (a) { S.put('accounts', { id: a[0], name: a[1], type: a[2], bank: a[3], order: a[4], opening: a[5], openingDate: y + '-01-01' }); });
    var tx = function (date, kind, acc, amount, cat, desc, dept, party) { try { F.run(S, 'saveTxn', { date: date, kind: kind, accountId: acc, amount: amount, category: cat, desc: desc, dept: dept || '', party: party || '', office: 'VP HCM' }, u, 'write'); } catch (e) {} };
    [ppm, pm, m].forEach(function (mm, i) {
      tx(mm + '-05', 'chi', 'acc_bank', 412000000 + i * 8000000, 'Lương', 'Lương tháng ' + (+F.addMonths(mm, -1).slice(5)), 'BOD');
      tx(mm + '-05', 'chi', 'acc_bank', 61800000, 'Bảo hiểm', 'BHXH, BHYT, BHTN', 'Kế toán – Tài chính');
      tx(mm + '-07', 'chi', 'acc_bank', 38500000 + i * 2500000, 'CP quảng cáo', 'Google Ads / Facebook Ads', 'Marketing', 'Google Asia Pacific');
      tx(mm + '-10', 'chi', 'acc_cash', 6200000 + i * 900000, 'Công tác phí – ăn uống – đi lại', 'Công tác phí đi dự án', 'Sản xuất');
      tx(mm + '-12', 'chi', 'acc_bank', 26000000, 'CP dịch vụ mua ngoài', 'Thuê văn phòng VP HCM', 'HR / Admin', 'Cty Toà nhà Saigon');
      tx(mm + '-15', 'chi', 'acc_cash', 3400000 + i * 300000, 'CP hành chính – phúc lợi', 'Văn phòng phẩm, nước uống', 'HR / Admin');
      tx(mm + '-18', 'thu', 'acc_bank', 185000000 - i * 25000000, 'Cung cấp dịch vụ', 'Thu khách lẻ (trước khi dùng CRM)', 'Kinh doanh', 'Khách lẻ');
      tx(mm + '-20', 'chi', 'acc_bank', 14500000, 'Thuê máy móc, thiết bị SX, DV', 'Thuê flycam, gimbal', 'Sản xuất');
    });
    try { F.run(S, 'transfer', { from: 'acc_bank', to: 'acc_cash', amount: 30000000, date: m + '-02', desc: 'Rút tiền mặt nhập quỹ' }, u, 'write'); } catch (e) {}
    var asset = function (name, type, group, dept, user, price, pd, war, status, model) { try { F.run(S, 'saveAsset', { name: name, type: type, group: group, dept: dept, user: user, price: price, vat: Math.round(price * 0.1), purchaseDate: pd, warrantyUntil: war, status: status || (user ? 'Đang sử dụng' : 'Trong kho'), office: 'VP HCM', model: model || '', depMonths: type === 'CCDC' ? 24 : 36 }, u, 'write'); } catch (e) {} };
    asset('Laptop Dell Latitude 5440', 'TSHH', 'Máy tính / Laptop', 'Kinh doanh', 'Phạm Tiến Sỹ', 22000000, y + '-02-15', y + '-11-10', '', 'Latitude 5440');
    asset('MacBook Pro 14" M3', 'TSHH', 'Máy tính / Laptop', 'Sản xuất', 'Lê Minh Quân', 48000000, yp + '-08-01', yn + '-08-01', '', 'MBP14 M3');
    asset('Máy ảnh Sony A7 IV', 'TSHH', 'Thiết bị quay chụp', 'Sản xuất', 'Trần Bảo Ngọc', 52000000, yp + '-05-20', y + '-05-20', '', 'ILCE-7M4');
    asset('Flycam DJI Mavic 3 Pro', 'TSHH', 'Thiết bị quay chụp', 'Sản xuất', '', 61000000, y + '-03-10', yn + '-03-10', 'Trong kho', 'Mavic 3 Pro');
    asset('Màn hình LG 27" 4K', 'CCDC', 'Màn hình', 'Marketing', 'Nguyễn Thu Hà', 7900000, y + '-04-02', '', '', '27UP850');
    asset('Gimbal DJI RS3', 'CCDC', 'Thiết bị quay chụp', 'Sản xuất', '', 9800000, y + '-01-12', '', 'Đang sửa chữa', 'RS3');
    asset('Bản quyền Adobe Creative Cloud', 'TSVH', 'Phần mềm', 'Marketing', '', 18500000, y + '-01-05', '', 'Đang sử dụng');
    var lic = function (name, type, vendor, cycle, cost, exp, owner) { try { F.run(S, 'saveLicense', { name: name, type: type, vendor: vendor, cycle: cycle, cost: cost, expiry: exp, owner: owner, dept: 'Công nghệ', seats: 5, status: 'Đang dùng' }, u, 'write'); } catch (e) {} };
    lic('ChatGPT Team', 'AI tool', 'OpenAI', 'thang', 3750000, F.addDays(F.today(), 6), 'Lê Minh Quân');
    lic('Google Workspace', 'Subscription khác', 'Google', 'nam', 42000000, F.addDays(F.today(), 120), 'Phạm Tiến Sỹ');
    lic('VPS Goku CRM', 'Hosting / Server', 'Vultr', 'thang', 1250000, F.addDays(F.today(), -3), 'Lê Minh Quân');
    lic('goku.agency', 'Tên miền', 'PA Việt Nam', 'nam', 890000, F.addDays(F.today(), 210), 'Phạm Tiến Sỹ');
    try { F.run(S, 'saveProposal', { title: 'Mua 2 ổ cứng SSD 2TB cho dựng phim', date: F.today(), requester: 'Lê Minh Quân', dept: 'Sản xuất', office: 'VP HCM', items: [{ name: 'SSD Samsung T7 2TB', kind: 'CCDC', group: 'Máy tính / Laptop', qty: 2, price: 4200000, vat: 10, users: 'Lê Minh Quân, Trần Bảo Ngọc' }] }, u, 'write'); } catch (e) {}
    try { var px = F.run(S, 'saveProposal', { title: 'Thuê studio quay TVC', date: F.addDays(F.today(), -6), requester: 'Trần Bảo Ngọc', dept: 'Sản xuất', items: [{ name: 'Thuê studio 1 ngày', kind: 'CP', qty: 1, price: 15000000, vat: 8 }] }, u, 'write'); F.run(S, 'decideProposal', { id: px.id, decision: 'approve' }, bod, 'full'); } catch (e) {}
    try { var au = F.run(S, 'createAudit', { name: 'Kiểm kê quý ' + Math.ceil((+m.slice(5)) / 3) + '/' + y, office: 'VP HCM' }, u, 'write'); var as = S.all('assets'); as.slice(0, 3).forEach(function (a, i) { F.run(S, 'saveAuditItem', { auditId: au.id, assetId: a.id, status: i === 2 ? 'Sai vị trí' : 'Có mặt', foundAt: i === 2 ? 'Phòng dựng' : '' }, u, 'write'); }); } catch (e) {}
    return D;
  }
  function snapshot() {
    var D = demoLoad(), S = demoStore(), lv = F.levelOf(demoUser(), D.cfg);
    try { F.run(S, 'syncReceipts', {}, { id: 0, name: 'Hệ thống (đồng bộ phiếu thu)' }, 'full', demoCtx()); demoSave(); } catch (e) { console.error('[V5.6 tài chính]', e); }
    var accs = F.accList(S.all('accounts')), txns = S.all('txns'), bal = F.balances(accs, txns), ctx = demoCtx();
    var mg = F.canManage(demoUser(), D.cfg);
    return { ok: true, level: lv, manage: mg, privileged: F.privileged(demoUser(), D.cfg), today: F.today(), config: F.cfgOf(D.cfg), opLevels: F.opLevels(), accounts: accs.map(function (a) { return Object.assign({}, a, { balance: bal[a.id] || 0 }); }), txns: txns.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')); }), assets: S.all('assets'), licenses: S.all('licenses'), proposals: S.all('proposals'), audits: S.all('audits'), auditItems: S.all('auditItems'), inflow: F.inflow(ctx.contracts, ctx.receipts, F.today(), { terms: window.GokuPayTerms }), users: mg ? ctx.users : undefined };
  }
  function load(quiet) {
    if (!V.access) return Promise.resolve();
    V.loading = true; if (!quiet) paint();
    var p = server ? G.api('/api/finance/data').then(function (r) { if (!r.ok) { if (r.status === 403) V.access = false; throw new Error((r.data && r.data.error) || 'Không tải được dữ liệu tài chính.'); } return r.data; }) : Promise.resolve(snapshot());
    return p.then(function (d) { V.D = d; V.err = ''; V.fetchedAt = Date.now(); if (V.tab === 'log') loadLogs(); })
      .catch(function (e) { V.err = e.message; }).then(function () { V.loading = false; paint(); });
  }
  /** Gọi 1 thao tác (máy chủ kiểm quyền; bản offline chạy cùng lõi trên kho cục bộ) → tải lại dữ liệu */
  function act(name, body, okMsg) {
    var p;
    if (server) p = G.api('/api/finance/op/' + name, { method: 'POST', body: body || {} }).then(function (r) { if (!r.ok) throw new Error((r.data && r.data.error) || 'Không thực hiện được.'); return r.data.result; });
    else p = new Promise(function (res) { var S = demoStore(), lv = F.levelOf(demoUser(), demoLoad().cfg); var out = F.run(S, name, body || {}, demoUser(), lv, demoCtx()); demoSave(); res(out); });
    return p.then(function (out) { if (okMsg) toast(typeof okMsg === 'function' ? okMsg(out) : okMsg); V.logs = null; return load(true).then(function () { return out; }); })
      .catch(function (e) { toast(e.message || String(e)); throw e; });
  }
  function loadLogs() {
    if (!server) { V.logs = { logs: (demoLoad().logs || []).slice(0, 1500), entities: [] }; V.logs.entities = Array.from(new Set(V.logs.logs.map(function (l) { return l.entity; }).filter(Boolean))).sort(); return Promise.resolve(); }
    return G.api('/api/finance/logs?limit=1500').then(function (r) { if (r.ok) { V.logs = r.data; paint(); } });
  }
  function checkAccess() {
    var r = role();
    if (r === 'bod') { V.access = true; return Promise.resolve(true); }
    if (!server) { var lv = F.levelOf(demoUser(), demoLoad().cfg); V.access = !!lv; return Promise.resolve(V.access); }
    if (V.access !== null) return Promise.resolve(V.access);
    return G.api('/api/finance/me').then(function (x) { V.access = !!(x.ok && x.data && x.data.access); return V.access; }).catch(function () { V.access = false; return false; });
  }

  // ------------------------------------------------------------------ biểu đồ cột (SVG tự vẽ)
  function bars(series, labels, label) {
    var W = 640, H = 210, P0 = 58, n = labels.length, g = series.length;
    var max = Math.max.apply(null, [1].concat(series.reduce(function (a, s) { return a.concat(s.v.map(Math.abs)); }, [])));
    var bw = (W - P0 - 8) / n, inner = bw * 0.72 / g, s = '<svg viewBox="0 0 ' + W + ' ' + (H + 26) + '" role="img" aria-label="' + E(label || 'Biểu đồ') + '">';
    [0.25, 0.5, 0.75, 1].forEach(function (f) { var yy = H - f * (H - 16); s += '<line x1="' + P0 + '" x2="' + (W - 8) + '" y1="' + yy + '" y2="' + yy + '" stroke="#eef1f6"/><text x="' + (P0 - 6) + '" y="' + (yy + 4) + '" text-anchor="end" font-size="10" fill="#8a94a6">' + E(fmtS(max * f)) + '</text>'; });
    s += '<line x1="' + P0 + '" x2="' + (W - 8) + '" y1="' + H + '" y2="' + H + '" stroke="#d9e0ec"/>';
    labels.forEach(function (l, i) {
      series.forEach(function (se, j) { var v = se.v[i] || 0, h = Math.abs(v) / max * (H - 16), x = P0 + i * bw + bw * 0.14 + j * inner; if (h > 0) s += '<rect x="' + x.toFixed(1) + '" y="' + (H - h).toFixed(1) + '" width="' + Math.max(2, inner - 3).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="3" fill="' + (v < 0 ? '#e5484d' : se.c) + '"' + (se.dash ? ' fill-opacity=".55" stroke="' + se.c + '" stroke-dasharray="3 2"' : '') + '><title>' + E(se.n + ' ' + l + ': ' + fmt(v)) + '</title></rect>'; });
      s += '<text x="' + (P0 + i * bw + bw / 2).toFixed(1) + '" y="' + (H + 17) + '" text-anchor="middle" font-size="11" fill="#6b778c">' + E(l) + '</text>';
    });
    return '<div class="fin-chart">' + s + '</svg><div class="fin-legend">' + series.map(function (se) { return '<span><i style="background:' + se.c + (se.dash ? ';opacity:.55' : '') + '"></i>' + E(se.n) + '</span>'; }).join('') + '</div></div>';
  }
  var mLabel = function (m) { return 'T' + (+m.slice(5)) + '/' + m.slice(2, 4); };

  // ------------------------------------------------------------------ tính chung
  function monthTotals(m) { return F.periodTotals(V.D.txns, m + '-01', F.monthEnd(m)); }
  function assetFlags(a) {
    var y = V.D.today.slice(0, 4), w = a.warrantyUntil ? daysTo(a.warrantyUntil) : null, ad = V.D.config.alertDays;
    return { noAudit: !a.lastAudit || String(a.lastAudit.date || '').slice(0, 4) !== y, noUser: !a.user && a.status === 'Đang sử dụng', missing: !a.name || !a.purchaseDate || !a.dept || !a.office || !(a.model || a.serial), warnSoon: w !== null && w >= 0 && w <= ad, warnOver: w !== null && w < 0 };
  }
  var FLAGS = [['noAudit', 'Chưa kiểm kê năm nay'], ['noUser', 'Đang dùng nhưng chưa gán người'], ['missing', 'Thiếu thông tin'], ['warnSoon', 'Bảo hành sắp hết'], ['warnOver', 'Hết bảo hành']];
  function licState(l) { var d = l.expiry ? daysTo(l.expiry) : null, ad = V.D.config.alertDays; if (l.status === 'Ngừng dùng') return ['Ngừng dùng', '']; if (d === null) return ['Đang dùng', 'green']; if (d < 0) return ['Quá hạn ' + (-d) + ' ngày', 'red']; if (d <= ad) return ['Còn ' + d + ' ngày', 'amber']; return ['Đang dùng', 'green']; }
  var pendingProps = function () { return (V.D.proposals || []).filter(function (p) { return p.status === 'cho_duyet'; }); };
  var licDue = function () { return (V.D.licenses || []).filter(function (l) { return l.status !== 'Ngừng dùng' && l.expiry && daysTo(l.expiry) <= V.D.config.alertDays; }); };
  function srcBadge(t) {
    if (t.source === 'receipt') return '<button type="button" class="fin-src" data-fin="openReceipt"' + dattr('id', t.sourceId) + ' title="Mở phiếu thu trong CRM">' + I('link', 12) + 'Từ phiếu thu ' + E(t.receiptCode || t.ref) + '</button>';
    if (t.source === 'commission') return '<span class="fin-src muted">' + I('lock', 12) + 'Từ chi hoa hồng</span>';
    if (t.source === 'proposal') return '<span class="fin-src muted">Đề xuất chi</span>';
    if (t.source === 'legacy') return '<span class="fin-src muted">Bản cũ</span>';
    if (t.transferId) return '<span class="fin-src muted">' + I('swap', 12) + 'Chuyển nội bộ</span>';
    return '';
  }

  // ================================================================== VIEWS
  function vDash() {
    var D = V.D, t = D.today, m = t.slice(0, 7), accs = D.accounts, I0 = D.inflow;
    var tot = sum(accs, function (a) { return a.balance; }), tm = sum(accs.filter(function (a) { return a.type === 'TM'; }), function (a) { return a.balance; });
    var cur = monthTotals(m), months = []; for (var i = 5; i >= 0; i--) months.push(F.addMonths(m, -i));
    var pts = months.map(monthTotals), h = '';
    if (accs.some(function (a) { return a.seeded; })) h += '<div class="fin-alert">' + I('alert', 16) + '<span>Tài khoản quỹ đang dùng số dư đầu kỳ 0 tạo sẵn. ' + (isBod() ? '<a href="#" data-fin="goSettings">Nhập số dư đầu kỳ thật</a>' : 'BOD vào Cài đặt → Tài khoản quỹ để nhập số dư đầu kỳ thật') + ' để số quỹ chính xác.</span></div>';
    var diff = I0.monthPaid - I0.prevMonthPaid;
    h += '<div class="fin-stats">' +
      stat('Quỹ hiện còn', fmt(tot), 'Tiền mặt ' + E(fmtS(tm)) + ' · Ngân hàng ' + E(fmtS(tot - tm)), 'blue', 'wallet') +
      stat('Tiền về tháng ' + m.slice(5) + ' (phiếu thu)', '<span class="pos">' + fmt(I0.monthPaid) + '</span>', I0.monthCount + ' phiếu · ' + (diff >= 0 ? '▲ ' : '▼ ') + E(fmtS(Math.abs(diff))) + ' so với tháng trước', 'green', 'in', 'goInflow') +
      stat('Chi phí tháng ' + m.slice(5), '<span class="neg">' + fmt(cur.chi) + '</span>', 'Tiền thực chi (không tính nội bộ)', 'red', 'out') +
      stat('Lợi nhuận ròng tháng', '<span class="' + (cur.profit < 0 ? 'neg' : 'pos') + '">' + fmt(cur.profit) + '</span>', 'Thực thu ' + E(fmtS(cur.thu)) + ' − thực chi', '', 'trend') + '</div>';
    h += '<div class="fin-stats">' +
      stat('Phiếu thu chờ xác nhận', fmt(I0.pending.total), I0.pending.count + ' phiếu chờ Kế toán xác nhận tiền về', 'amber', 'clock', 'goInflow') +
      (I0.forecastConf ? stat('Dự kiến tiền về 30 ngày', fmt(I0.forecastConf.d30.total), 'tin cậy Cao + Trung bình · đến hạn HĐ 30 ngày ' + E(fmtS(I0.forecast.d30.total)), 'blue', 'cal', 'goInflow') :
      stat('Dự kiến tiền về 30 ngày', fmt(I0.forecast.d30.total), '60 ngày ' + E(fmtS(I0.forecast.d60.total)) + ' · 90 ngày ' + E(fmtS(I0.forecast.d90.total)), 'blue', 'cal', 'goInflow')) +
      stat('Đợt thanh toán quá hạn', '<span class="' + (I0.overdue.count ? 'neg' : '') + '">' + fmt(I0.overdue.total) + '</span>', I0.overdue.count + ' đợt chưa thu', I0.overdue.count ? 'red' : '', 'alert', 'goInflow') +
      stat('Đề xuất chờ duyệt', String(pendingProps().length), E(fmtS(sum(pendingProps(), F.propTotal))) + (isBod() ? ' · BOD duyệt' : ' · chờ BOD'), pendingProps().length ? 'amber' : '', 'file', 'goProposals') + '</div>';
    var cats = Object.keys(cur.byCat).filter(function (k) { return k.indexOf('chi|') === 0; }).map(function (k) { return [k.slice(4), cur.byCat[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 7);
    h += '<div class="fin-grid2">' + card('Thu – chi 6 tháng gần nhất', bars([{ n: 'Doanh thu', v: pts.map(function (p) { return p.thu; }), c: '#315be8' }, { n: 'Chi phí', v: pts.map(function (p) { return p.chi; }), c: '#f08a4b' }], months.map(mLabel), 'Thu chi 6 tháng')) +
      card('Chi phí lớn nhất tháng này', cats.length ? cats.map(function (c) { return '<div class="fin-barrow"><div><span>' + E(c[0]) + '</span><b>' + fmt(c[1]) + '</b></div><div class="fin-bar"><i style="width:' + (c[1] / cats[0][1] * 100).toFixed(1) + '%"></i></div></div>'; }).join('') : empty('Chưa có khoản chi trong tháng.')) + '</div>';
    var up = I0.overdue.list.slice(0, 4).concat(I0.upcoming.list.slice(0, 6 - Math.min(4, I0.overdue.list.length)));
    var as = (D.assets || []).filter(function (a) { return a.status !== 'Đã thanh lý'; }), fl = as.map(assetFlags);
    h += '<div class="fin-grid2">' + card('Tiền về sắp tới & quá hạn', up.length ? '<div class="fin-list">' + up.map(function (s) { var late = s.due < t; return '<button type="button" class="fin-li" data-fin="openContract"' + dattr('id', s.contractId) + '><div><b>' + E(s.customer || '—') + '</b><small>' + E((s.contractCode || '') + ' · ' + s.label + (s.sales ? ' · ' + s.sales : '')) + '</small></div><div class="r"><b>' + fmt(s.amount) + '</b>' + chip(late ? 'Quá ' + s.days + ' ngày' : fmtD(s.due), late ? 'red' : 'blue') + '</div></button>'; }).join('') + '</div>' : empty('Không có đợt thanh toán nào sắp tới.'), btn('Xem Tiền về', 'goInflow', '', 'ghost sm')) +
      card('Tài sản & license cần xử lý', FLAGS.map(function (f) { var c = fl.filter(function (x) { return x[f[0]]; }).length; return '<button type="button" class="fin-li slim" data-fin="assetFlag"' + dattr('flag', f[0]) + '><span>' + E(f[1]) + '</span>' + chip(String(c), c ? 'amber' : 'green') + '</button>'; }).join('') +
        '<button type="button" class="fin-li slim" data-fin="goLicenses"><span>License sắp hết hạn / quá hạn (' + D.config.alertDays + ' ngày)</span>' + chip(String(licDue().length), licDue().length ? 'red' : 'green') + '</button>' +
        '<div class="fin-tags">' + Object.keys(F.ASSET_TYPES).map(function (k) { return chip(F.ASSET_TYPES[k] + ': ' + as.filter(function (a) { return a.type === k; }).length, ''); }).join('') + '</div>') + '</div>';
    return h;
  }

  // ---- Sổ thu chi
  /** Dòng sổ theo bộ lọc đang chọn (dùng cho bảng và nút Xuất Excel của tab Sổ thu chi) */
  function ledgerRows() {
    var D = V.D, f = V.f.ledger; f.month = f.month || D.today.slice(0, 7);
    var list = D.txns.filter(function (t) { return (f.month === 'all' || String(t.date).slice(0, 7) === f.month) && (f.showVoid || t.status !== 'void'); });
    if (f.acc) list = list.filter(function (t) { return t.accountId === f.acc; });
    if (f.kind) list = list.filter(function (t) { return t.kind === f.kind; });
    if (f.cat) list = list.filter(function (t) { return t.category === f.cat; });
    if (f.src) list = list.filter(function (t) { return f.src === 'receipt' ? t.source === 'receipt' : f.src === 'auto' ? F.LOCKED_SOURCES.indexOf(t.source) >= 0 : F.LOCKED_SOURCES.indexOf(t.source) < 0; });
    if (f.q) { var q = F.strip(f.q); list = list.filter(function (t) { return F.strip([t.desc, t.party, t.ref, t.category, t.contractCode, t.sales].join(' ')).indexOf(q) >= 0; }); }
    return list;
  }
  function vLedger() {
    var D = V.D, f = V.f.ledger; f.month = f.month || D.today.slice(0, 7);
    var accs = D.accounts, cats = D.config.thuCats.concat(D.config.chiCats);
    var list = ledgerRows();
    var act = list.filter(function (t) { return t.status !== 'void'; });
    var tin = sum(act.filter(function (t) { return F.SIGN[t.kind] > 0; }), function (t) { return t.amount; }), tout = sum(act.filter(function (t) { return F.SIGN[t.kind] < 0; }), function (t) { return t.amount; });
    // số dư luỹ kế (khi lọc 1 tài khoản + 1 tháng): một lượt từ dư đầu tháng
    var run = null;
    if (f.acc && f.month !== 'all' && !f.kind && !f.cat && !f.q && !f.src) {
      var stt = F.accountStats(accs, D.txns, f.month + '-01', F.monthEnd(f.month))[f.acc]; run = {};
      if (stt) { var b = stt.open, od = stt.od; act.slice().sort(function (a, c) { return String(a.date).localeCompare(String(c.date)) || String(a.createdAt || '').localeCompare(String(c.createdAt || '')); }).forEach(function (t) { if (t.date >= od) b += F.SIGN[t.kind] * t.amount; run[t.id] = b; }); }
    }
    var months = []; for (var i = 0; i < 18; i++) months.push(F.addMonths(D.today.slice(0, 7), -i));
    var h = '<div class="fin-toolbar"><div class="fin-sumline"><span><b>' + act.length + '</b> dòng</span><span>Tiền vào <b class="pos">' + fmt(tin) + '</b></span><span>Tiền ra <b class="neg">' + fmt(tout) + '</b></span><span>Chênh lệch <b>' + fmt(tin - tout) + '</b></span></div>' +
      '<div class="fin-actions">' + (canW() ? btn('Đồng bộ phiếu thu', 'sync', '', 'ghost', 'refresh') + btn('Chuyển nội bộ', 'transfer', '', 'ghost', 'swap') : '') + btn('Xuất Excel', 'exportLedger', '', 'ghost', 'download') + (canW() ? btn('Thêm phiếu thu / chi', 'newTxn', '', 'primary', 'plus') : '') + '</div></div>';
    h += '<div class="fin-accs">' + accs.map(function (a) { return '<button type="button" class="fin-acc' + (f.acc === a.id ? ' on' : '') + '" data-fin="ledgerAcc"' + dattr('id', a.id) + ' title="Lọc theo tài khoản (số dư hiện tại)">' + I(a.type === 'TM' ? 'cash' : 'bank', 16) + '<span>' + E(a.name) + '</span><b>' + fmt(a.balance) + '</b></button>'; }).join('') + '</div>';
    h += '<div class="fin-filters line">' +
      '<select class="field" data-finv="ledger.month">' + opt([['all', 'Mọi tháng']].concat(months.map(function (m) { return [m, 'Tháng ' + m.slice(5) + '/' + m.slice(0, 4)]; })), f.month) + '</select>' +
      '<select class="field" data-finv="ledger.acc">' + opt(accs.map(function (a) { return [a.id, a.name]; }), f.acc, 'Tất cả tài khoản') + '</select>' +
      '<select class="field" data-finv="ledger.kind">' + opt(Object.keys(F.KINDS).map(function (k) { return [k, F.KINDS[k]]; }), f.kind, 'Mọi loại') + '</select>' +
      '<select class="field" data-finv="ledger.cat">' + opt(cats, f.cat, 'Mọi hạng mục') + '</select>' +
      '<select class="field" data-finv="ledger.src">' + opt([['receipt', 'Từ phiếu thu CRM'], ['auto', 'Tự động (phiếu thu, hoa hồng)'], ['manual', 'Ghi tay / nhập']], f.src, 'Mọi nguồn') + '</select>' +
      '<input class="field fin-q" placeholder="Tìm diễn giải, đối tượng, số phiếu, HĐ" data-finv="ledger.q" data-finq="1" value="' + E(f.q || '') + '">' +
      '<label class="fin-check"><input type="checkbox" data-finv="ledger.showVoid"' + (f.showVoid ? ' checked' : '') + '> Hiện dòng đã gỡ</label></div>';
    if (!list.length) return h + empty('Chưa có giao dịch nào trong bộ lọc này.' + (canW() ? ' Bấm "Thêm phiếu thu / chi" để ghi khoản đầu tiên.' : ''));
    var shown = list.slice(0, 1500);
    h += '<div class="fin-tw" data-keep-scroll="ledger"><table class="fin-t"><thead><tr><th>Ngày</th><th>Số phiếu</th><th>Tài khoản</th><th>Loại</th><th>Hạng mục</th><th class="wide">Diễn giải · Đối tượng</th><th>Phòng ban</th><th class="n">Vào</th><th class="n">Ra</th>' + (run ? '<th class="n">Số dư</th>' : '') + '</tr></thead><tbody>' +
      shown.map(function (t) { var sg = F.SIGN[t.kind], v = t.status === 'void'; return '<tr class="click' + (v ? ' void' : '') + '" data-fin="editTxn"' + dattr('id', t.id) + '><td class="nw">' + fmtD(t.date) + '</td><td class="nw"><b>' + E(t.ref || '') + '</b></td><td>' + E(accName(t.accountId)) + '</td><td>' + chip(F.KIND_SHORT[t.kind] || t.kind, t.kind === 'thu' ? 'blue' : t.kind === 'chi' ? '' : 'amber') + '</td><td>' + E(t.category || '') + '</td><td class="wide">' + E(t.desc || '') + (t.party ? '<small>' + E(t.party) + (t.sales ? ' · Sales ' + E(t.sales) : '') + '</small>' : '') + srcBadge(t) + (v ? '<small class="neg">Đã gỡ: ' + E(t.voidReason || '') + '</small>' : '') + '</td><td>' + E(t.dept || '') + '</td><td class="n pos">' + (sg > 0 ? fmt(t.amount) : '') + '</td><td class="n neg">' + (sg < 0 ? fmt(t.amount) : '') + '</td>' + (run ? '<td class="n">' + (run[t.id] != null ? fmt(run[t.id]) : '') + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div>' + (list.length > shown.length ? '<p class="fin-muted">Hiển thị 1.500 dòng đầu – dùng bộ lọc để thu hẹp.</p>' : '');
    return h;
  }
  function catsFor(kind) { var c = V.D.config; return kind === 'thu' ? c.thuCats : kind === 'chi' ? c.chiCats : []; }
  function editTxn(id, preset) {
    var D = V.D, t = id ? D.txns.filter(function (x) { return x.id === id; })[0] : Object.assign({ date: D.today, kind: 'chi', accountId: (D.accounts[0] || {}).id }, preset || {});
    if (!t) return;
    var locked = id && F.LOCKED_SOURCES.indexOf(t.source) >= 0, tr = id && t.transferId, w = canW() && t.status !== 'void', dis = w ? '' : ' disabled';
    var accs = D.accounts.map(function (a) { return [a.id, a.name]; }), cats = catsFor(t.kind), cats2 = t.category && cats.indexOf(t.category) < 0 ? [t.category].concat(cats) : cats;
    var head = '';
    if (locked) head = '<div class="fin-note blue">' + I('lock', 16) + '<div><b>' + (t.source === 'receipt' ? 'Từ phiếu thu ' + E(t.receiptCode || t.ref) : 'Từ chi hoa hồng') + '</b> · ' + (t.contractCode ? 'HĐ ' + E(t.contractCode) + ' · ' : '') + E(t.party || '') + (t.sales ? ' · Sales ' + E(t.sales) : '') + '<br><small>Số tiền, ngày và số phiếu lấy từ chứng từ gốc – sửa ở ' + (t.source === 'receipt' ? 'Phiếu thu' : 'Phiếu thu & hoa hồng') + '. Ở đây chỉ đổi tài khoản nhận, hạng mục, phòng ban, diễn giải.</small><div class="fin-row">' + (t.source === 'receipt' ? btn('Mở phiếu thu', 'openReceipt', dattr('id', t.sourceId), 'ghost sm', 'link') : '') + (t.contractId ? btn('Mở hợp đồng', 'openContract', dattr('id', t.contractId), 'ghost sm', 'link') : '') + '</div></div></div>';
    if (tr) head = '<div class="fin-note">' + I('swap', 16) + '<div>Một vế của lệnh chuyển nội bộ – xoá sẽ xoá cả hai vế. Muốn đổi số tiền: xoá rồi ghi lại.</div></div>';
    if (t.status === 'void') head += '<div class="fin-note red">' + I('alert', 16) + '<div>Dòng đã gỡ khỏi sổ: ' + E(t.voidReason || '') + '</div></div>';
    var lockA = locked || tr ? ' disabled' : dis;
    var body = '<div class="fin-mh"><h2>' + (id ? 'Giao dịch ' + E(t.ref || '') : 'Thêm phiếu thu / chi') + '</h2><button class="fin-x" data-fin="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' + head +
      '<div class="fin-form">' + fld('Ngày', '<input class="field" type="date" id="fin_t_date" value="' + E(t.date || '') + '"' + lockA + '>') +
      fld('Loại', '<select class="field" id="fin_t_kind" data-fin-kind="1"' + lockA + '>' + opt(Object.keys(F.KINDS).map(function (k) { return [k, F.KINDS[k]]; }), t.kind) + '</select>') +
      fld('Tài khoản quỹ', '<select class="field" id="fin_t_acc"' + (tr ? ' disabled' : dis) + '>' + opt(accs, t.accountId) + '</select>') +
      fld('Hạng mục', '<select class="field" id="fin_t_cat"' + dis + '>' + (cats2.length ? opt(cats2, t.category) : '<option value="">(không áp dụng)</option>') + '</select>') +
      fld('Số tiền (VND)', moneyInp('fin_t_amt', t.amount, lockA)) +
      fld('Số phiếu', inp('fin_t_ref', t.ref, ' placeholder="Tự đánh số khi để trống"' + lockA)) +
      fld('Đối tượng (khách hàng / NCC / người nhận)', inp('fin_t_party', t.party, lockA)) +
      fld('Phòng ban', '<select class="field" id="fin_t_dept"' + dis + '>' + opt(D.config.depts.indexOf(t.dept) < 0 && t.dept ? [t.dept].concat(D.config.depts) : D.config.depts, t.dept, '–') + '</select>') +
      fld('Văn phòng', '<select class="field" id="fin_t_off"' + dis + '>' + opt(D.config.offices, t.office, '–') + '</select>') +
      fld('Diễn giải', '<textarea class="field" id="fin_t_desc" rows="2"' + dis + '>' + E(t.desc || '') + '</textarea>', 'full') + '</div>' +
      (id ? '<p class="fin-muted small">Lập bởi ' + E(t.createdBy || '—') + (t.createdAt ? ' · ' + E(String(t.createdAt).slice(0, 16).replace('T', ' ')) : '') + (t.updatedBy && t.updatedAt !== t.createdAt ? ' · sửa lần cuối ' + E(t.updatedBy) : '') + '</p>' : '') +
      '<div class="fin-mf">' + (id && w && !locked ? btn('Xoá', 'delTxn', dattr('id', id), 'danger') : '') + '<span class="sp"></span>' + btn(w ? 'Huỷ' : 'Đóng', 'close', '', 'ghost') + (w ? btn('Lưu', 'saveTxn', dattr('id', id || ''), 'primary') : '') + '</div>';
    G.modal('<div class="fin56 fin-modal">' + body + '</div>', true);
  }
  function saveTxn(id) {
    var b = { id: id || '', date: fv('fin_t_date'), kind: fv('fin_t_kind'), accountId: fv('fin_t_acc'), category: fv('fin_t_cat'), amount: num(fv('fin_t_amt')), ref: fv('fin_t_ref'), party: fv('fin_t_party'), dept: fv('fin_t_dept'), office: fv('fin_t_off'), desc: fv('fin_t_desc') };
    var t = id && V.D.txns.filter(function (x) { return x.id === id; })[0];
    if (t && F.LOCKED_SOURCES.indexOf(t.source) >= 0) b = { id: id, accountId: b.accountId, category: b.category, dept: b.dept, office: b.office, desc: b.desc };
    if (!t || F.LOCKED_SOURCES.indexOf(t.source) < 0) { if (!(b.amount > 0)) return toast('Nhập số tiền lớn hơn 0.'); if (!b.date) return toast('Chọn ngày.'); }
    act('saveTxn', b, function (o) { return 'Đã lưu ' + (o.ref || 'giao dịch') + '.'; }).then(function () { G.closeModal(); }).catch(function () {});
  }
  function transferDlg() {
    var accs = V.D.accounts.map(function (a) { return [a.id, a.name]; });
    G.modal('<div class="fin56 fin-modal"><div class="fin-mh"><h2>Chuyển tiền nội bộ</h2><button class="fin-x" data-fin="close" aria-label="Đóng">' + I('x', 18) + '</button></div><p class="fin-muted">Ghi một lần, hệ thống tạo 2 vế: tiền ra ở tài khoản nguồn, tiền vào ở tài khoản đích (số phiếu tự đánh). Không tính vào doanh thu / chi phí.</p><div class="fin-form">' +
      fld('Ngày', '<input class="field" type="date" id="fin_tr_date" value="' + E(V.D.today) + '">') + fld('Từ tài khoản', '<select class="field" id="fin_tr_from">' + opt(accs) + '</select>') + fld('Sang tài khoản', '<select class="field" id="fin_tr_to">' + opt(accs, (accs[1] || [])[0]) + '</select>') + fld('Số tiền', moneyInp('fin_tr_amt')) + fld('Diễn giải', inp('fin_tr_desc', '', ' placeholder="VD: Rút tiền mặt nhập quỹ"'), 'full') +
      '</div><div class="fin-mf"><span class="sp"></span>' + btn('Huỷ', 'close', '', 'ghost') + btn('Ghi chuyển khoản', 'saveTransfer', '', 'primary') + '</div></div>');
  }

  // ---- Tiền về
  function vInflow() {
    var I0 = V.D.inflow, t = V.D.today;
    var rec = V.D.txns.filter(function (x) { return x.source === 'receipt' && x.status !== 'void'; }).slice(0, 15);
    var h = '<div class="fin-stats">' +
      stat('Đã về tháng ' + t.slice(5, 7) + '/' + t.slice(0, 4), '<span class="pos">' + fmt(I0.monthPaid) + '</span>', I0.monthCount + ' phiếu thu đã xác nhận · tháng trước ' + E(fmtS(I0.prevMonthPaid)), 'green', 'in') +
      stat('Chờ Kế toán xác nhận', fmt(I0.pending.total), I0.pending.count + ' phiếu thu', 'amber', 'clock') +
      (I0.forecastConf ? stat('Dự kiến 30 / 60 / 90 ngày (Cao + TB)', fmt(I0.forecastConf.d30.total), '60 ngày ' + E(fmtS(I0.forecastConf.d60.total)) + ' · 90 ngày ' + E(fmtS(I0.forecastConf.d90.total)) + ' · đến hạn HĐ 30 ngày ' + E(fmtS(I0.forecast.d30.total)), 'blue', 'cal') :
      stat('Dự kiến 30 / 60 / 90 ngày', fmt(I0.forecast.d30.total), '60 ngày ' + E(fmtS(I0.forecast.d60.total)) + ' · 90 ngày ' + E(fmtS(I0.forecast.d90.total)), 'blue', 'cal')) +
      stat('Quá hạn chưa thu', '<span class="' + (I0.overdue.count ? 'neg' : '') + '">' + fmt(I0.overdue.total) + '</span>', I0.overdue.count + ' đợt' + (I0.noDue.count ? ' · ' + I0.noDue.count + ' đợt chưa hẹn ngày (' + E(fmtS(I0.noDue.total)) + ')' : ''), I0.overdue.count ? 'red' : '', 'alert') + '</div>';
    if (I0.v58) h += v58Forecast(I0); else
    h += '<div class="fin-grid2 wide-left">' + card('Thực thu và dự kiến theo tháng', bars([{ n: 'Thực thu (phiếu thu đã xác nhận)', v: I0.monthly.map(function (x) { return x.actual; }), c: '#16a34a' }, { n: 'Dự kiến (lịch thanh toán HĐ + phiếu chờ)', v: I0.monthly.map(function (x) { return x.expected; }), c: '#315be8', dash: 1 }], I0.monthly.map(function (x) { return mLabel(x.month); }), 'Thực thu và dự kiến'), '<span class="fin-muted small">Dự kiến gồm đợt quá hạn (tính vào tháng này)</span>') +
      card('Dự kiến tiền về', ['d30', 'd60', 'd90'].map(function (k, i) { var x = I0.forecast[k], mx = Math.max(1, I0.forecast.d90.total); return '<div class="fin-barrow"><div><span>Trong ' + [30, 60, 90][i] + ' ngày</span><b>' + fmt(x.total) + '</b></div><div class="fin-bar"><i style="width:' + (x.total / mx * 100).toFixed(1) + '%"></i></div><small class="fin-muted">Đợt HĐ ' + fmt(x.stages) + ' · phiếu chờ xác nhận ' + fmt(x.pending) + '</small></div>'; }).join('') + '<p class="fin-muted small">Cách tính giống nhắc công nợ: tổng phiếu thu chưa huỷ của HĐ lần lượt phủ các đợt theo lịch; phần còn lại của đợt có hạn trong khoảng thời gian được tính là dự kiến. Chưa gồm ' + fmt(I0.overdue.total) + ' quá hạn.</p>') + '</div>';
    var ov = I0.overdue.list;
    h += card('Đợt thanh toán quá hạn chưa thu (' + ov.length + ')', ov.length ? '<div class="fin-tw"><table class="fin-t"><thead><tr><th>Khách hàng</th><th>Hợp đồng</th><th>Sales</th><th>Đợt</th><th>Hạn</th><th class="n">Quá hạn</th><th class="n">Còn phải thu</th></tr></thead><tbody>' + ov.map(function (s) { return '<tr class="click" data-fin="openContract"' + dattr('id', s.contractId) + '><td><b>' + E(s.customer) + '</b></td><td class="nw">' + E(s.contractCode) + '</td><td>' + E(s.sales || '') + '</td><td>' + E(s.label) + '</td><td class="nw">' + fmtD(s.due) + '</td><td class="n">' + chip(s.days + ' ngày', s.days > 30 ? 'red' : 'amber') + '</td><td class="n neg"><b>' + fmt(s.amount) + '</b></td></tr>'; }).join('') + '</tbody></table></div>' : empty('Không có đợt nào quá hạn. Tốt lắm!'), '', 'mt');
    var pd = I0.pending.list;
    h += '<div class="fin-grid2">' + card('Phiếu thu chờ xác nhận (' + pd.length + ')', pd.length ? '<div class="fin-tw"><table class="fin-t"><thead><tr><th>Phiếu thu</th><th>Khách hàng · HĐ</th><th>Dự kiến về</th><th class="n">Số tiền</th></tr></thead><tbody>' + pd.map(function (p) { var late = p.expected && p.expected < t; return '<tr class="click" data-fin="openReceipt"' + dattr('id', p.id) + '><td class="nw"><b>' + E(p.code) + '</b></td><td><b>' + E(p.customer) + '</b><small>' + E(p.contractCode) + (p.sales ? ' · ' + E(p.sales) : '') + '</small></td><td class="nw">' + (p.expected ? chip(fmtD(p.expected), late ? 'red' : 'blue') : '—') + '</td><td class="n"><b>' + fmt(p.amount) + '</b></td></tr>'; }).join('') + '</tbody></table></div>' : empty('Không có phiếu thu chờ xác nhận.')) +
      card('Sắp đến hạn (' + I0.upcoming.count + ')', I0.upcoming.list.length ? '<div class="fin-tw"><table class="fin-t"><thead><tr><th>Hạn</th><th>Khách hàng</th><th>HĐ · Đợt</th><th class="n">Còn thu</th></tr></thead><tbody>' + I0.upcoming.list.slice(0, 40).map(function (s) { return '<tr class="click" data-fin="openContract"' + dattr('id', s.contractId) + '><td class="nw">' + chip(fmtD(s.due), F.daysBetween(t, s.due) <= 7 ? 'amber' : 'blue') + '</td><td><b>' + E(s.customer) + '</b>' + (s.sales ? '<small>' + E(s.sales) + '</small>' : '') + '</td><td>' + E(s.contractCode) + '<small>' + E(s.label) + '</small></td><td class="n"><b>' + fmt(s.amount) + '</b></td></tr>'; }).join('') + '</tbody></table></div>' : empty('Chưa có đợt nào sắp đến hạn.')) + '</div>';
    h += card('Tiền đã về gần đây (đã ghi vào Sổ thu chi)', rec.length ? '<div class="fin-tw"><table class="fin-t"><thead><tr><th>Ngày về</th><th>Phiếu thu</th><th>Khách hàng</th><th>HĐ</th><th>Hình thức → Tài khoản</th><th class="n">Số tiền</th></tr></thead><tbody>' + rec.map(function (x) { return '<tr class="click" data-fin="openReceipt"' + dattr('id', x.sourceId) + '><td class="nw">' + fmtD(x.date) + '</td><td class="nw"><b>' + E(x.receiptCode || x.ref) + '</b></td><td>' + E(x.party) + '</td><td class="nw">' + E(x.contractCode || '') + '</td><td>' + E((x.method || '—') + ' → ' + accName(x.accountId)) + '</td><td class="n pos"><b>' + fmt(x.amount) + '</b></td></tr>'; }).join('') + '</tbody></table></div>' : empty('Chưa có phiếu thu nào được xác nhận.'), canW() ? btn('Đồng bộ phiếu thu', 'sync', '', 'ghost sm', 'refresh') : '', 'mt');
    return h;
  }

  // ---- V5.8 · Dự báo tiền về theo mức tin cậy & Công nợ (lõi v58/payment-terms.js của modul Hợp đồng)
  var CONF = [['high', 'Cao', '#16a34a'], ['medium', 'Trung bình', '#315be8'], ['low', 'Thấp', '#d97706'], ['unknown', 'Chưa xác định', '#64748b']];
  var confChip = function (c, auto) { var x = CONF.filter(function (k) { return k[0] === c; })[0] || CONF[3]; return '<span class="fin-chip fin58-c ' + E(x[0]) + (auto ? ' auto' : '') + '">' + E(x[1]) + '</span>'; };
  function v58Forecast(I0) {
    var B = I0.byConfidence || {}, mo = I0.monthly.filter(function (x) { return x.month >= I0.month; });
    return '<div class="fin-grid2 wide-left">' + card('Thực thu và dự kiến theo tháng (theo ngày khách hẹn)', bars([{ n: 'Thực thu', v: I0.monthly.map(function (x) { return x.actual; }), c: '#16a34a' }, { n: 'Dự kiến – tin cậy Cao', v: I0.monthly.map(function (x) { return x.high || 0; }), c: '#0f766e' }, { n: 'Dự kiến – Trung bình (có điều kiện)', v: I0.monthly.map(function (x) { return x.medium || 0; }), c: '#315be8', dash: 1 }], I0.monthly.map(function (x) { return mLabel(x.month); }), 'Thực thu và dự kiến'), '<span class="fin-muted small">Không gồm mức Thấp & Chưa xác định</span>') +
      card('Dự kiến theo mức tin cậy', CONF.map(function (k) { var v = B[k[0]] || 0, mx = Math.max(1, (B.high || 0) + (B.medium || 0) + (B.low || 0) + (B.unknown || 0) + (B.late || 0)); return '<div class="fin-barrow"><div><span>' + confChip(k[0]) + '</span><b>' + fmt(v) + '</b></div><div class="fin-bar"><i style="width:' + (v / mx * 100).toFixed(1) + '%;background:' + k[2] + '"></i></div></div>'; }).join('') +
        '<div class="fin-barrow"><div><span>Trễ hẹn – cần cập nhật</span><b class="neg">' + fmt(B.late || 0) + '</b></div></div>' +
        '<p class="fin-muted small">Chắc chắn = <b>Cao</b>; có điều kiện = <b>Trung bình</b>. Dự kiến 30/60/90 ngày chỉ tính Cao + Trung bình (+ phiếu chờ xác nhận). Thấp: theo dõi riêng, không dùng để đảm bảo khoản chi bắt buộc. Chưa xác định: không gán vào tháng hiện tại.</p>' +
        '<div class="fin-tw"><table class="fin-t"><thead><tr><th>Tháng</th><th class="n">Cao</th><th class="n">Trung bình</th><th class="n">Thấp</th></tr></thead><tbody>' + mo.map(function (x) { return '<tr><td>' + mLabel(x.month) + '</td><td class="n">' + fmt(x.high || 0) + '</td><td class="n">' + fmt(x.medium || 0) + '</td><td class="n fin-muted">' + fmt(x.low || 0) + '</td></tr>'; }).join('') + '</tbody></table></div>', btn('Xem Công nợ', 'goDebt', '', 'ghost sm')) + '</div>';
  }
  function vDebt() {
    var D = V.D.inflow.debt, t = V.D.today;
    if (!D) return card('Công nợ', empty('Cần modul Hợp đồng 5.8 (lịch thanh toán theo mốc chứng từ) để xem công nợ & dự báo theo mức tin cậy.'));
    var T = D.totals, mxA = Math.max(1, D.aging.reduce(function (m, a) { return Math.max(m, a.amount); }, 0));
    var row = function (x, extra) { return '<tr class="click" data-fin="openContract"' + dattr('id', x.contractId) + '><td><b>' + E(x.customer || '—') + '</b><small>' + E(x.code) + (x.sales ? ' · ' + E(x.sales) : '') + '</small></td><td>' + E(x.label) + '</td><td class="nw">' + (x.due ? fmtD(x.due) : x.projected ? '<i class="fin-muted">dự kiến ' + fmtD(x.projected) + '</i>' : '<span class="fin-muted">chờ mốc</span>') + '</td><td class="nw">' + (x.expected ? fmtD(x.expected) : '—') + ' ' + confChip(x.confidence, x.expectedAuto) + '</td>' + (extra || '') + '<td class="n"><b>' + fmt(x.left) + '</b></td></tr>'; };
    var head = function (extra) { return '<thead><tr><th>Khách hàng · HĐ</th><th>Đợt</th><th>Đến hạn HĐ</th><th>Dự kiến về</th>' + (extra || '') + '<th class="n">Còn phải thu</th></tr></thead>'; };
    var grp = function (title, arr) { return card(title, arr.length ? '<div class="fin-tw"><table class="fin-t"><thead><tr><th>' + (title.indexOf('Sales') >= 0 ? 'Sales' : title.indexOf('khách') >= 0 ? 'Khách hàng' : 'Hợp đồng') + '</th><th class="n">Còn phải thu</th><th class="n">Quá hạn</th><th class="n">Lâu nhất</th></tr></thead><tbody>' + arr.slice(0, 12).map(function (g) { return '<tr><td><b>' + E(g.name) + '</b><small>' + g.count + ' đợt</small></td><td class="n">' + fmt(g.left) + '</td><td class="n ' + (g.overdue ? 'neg' : '') + '">' + fmt(g.overdue) + '</td><td class="n">' + (g.maxDays ? chip(g.maxDays + ' ngày', g.maxDays > 30 ? 'red' : 'amber') : '—') + '</td></tr>'; }).join('') + '</tbody></table></div>' : empty('Không có công nợ.')); };
    var h = '<div class="fin-stats">' +
      stat('Tổng phải thu', fmt(T.receivable), T.contracts + ' hợp đồng hiệu lực · đã thu ' + E(fmtS(T.paid)) + (T.pending ? ' · chờ xác nhận ' + E(fmtS(T.pending)) : ''), 'blue', 'in') +
      stat('Quá hạn (theo ngày đến hạn HĐ)', '<span class="' + (T.overdue ? 'neg' : '') + '">' + fmt(T.overdue) + '</span>', T.overdueCount + ' đợt · kể cả khi khách đã hẹn ngày khác', T.overdue ? 'red' : '', 'alert') +
      stat('Chờ mốc (chưa đủ điều kiện tính hạn)', fmt(T.waiting), T.waitingCount + ' đợt', 'amber', 'clock') +
      stat('Cần phát hành hoá đơn', String(D.invoice.length), 'đợt đã nhận tiền / đã ký BBBG – NTTL', D.invoice.length ? 'red' : 'green', 'file') + '</div>';
    h += '<div class="fin-grid2">' + card('Tuổi nợ quá hạn', D.aging.map(function (a) { return '<div class="fin-barrow"><div><span>' + E(a.label) + ' <small class="fin-muted">(' + a.count + ' đợt)</small></span><b class="' + (a.amount ? 'neg' : '') + '">' + fmt(a.amount) + '</b></div><div class="fin-bar"><i style="width:' + (a.amount / mxA * 100).toFixed(1) + '%;background:#e5484d"></i></div></div>'; }).join('') + '<p class="fin-muted small">Tính theo ngày đến hạn theo HĐ – không đổi khi khách hẹn trả muộn.</p>') +
      card('Dự báo tiền về theo tháng & mức tin cậy', '<div class="fin-tw"><table class="fin-t"><thead><tr><th>Tháng</th><th class="n">Chắc chắn (Cao)</th><th class="n">Có điều kiện (TB)</th><th class="n">Thấp</th></tr></thead><tbody>' + D.months.map(function (m) { return '<tr><td>' + mLabel(m.month) + '</td><td class="n pos"><b>' + fmt(m.high) + '</b></td><td class="n">' + fmt(m.medium) + '</td><td class="n fin-muted">' + fmt(m.low) + '</td></tr>'; }).join('') +
        '<tr><td><b>Chưa xác định</b><small>không gán vào tháng nào</small></td><td class="n" colspan="3">' + fmt(T.conf.unknown) + ' · ' + D.unknown.length + ' đợt</td></tr><tr><td><b>Trễ hẹn</b><small>ngày hẹn đã qua, chưa thu</small></td><td class="n neg" colspan="3">' + fmt(T.latePromise) + ' · ' + D.late.length + ' đợt</td></tr></tbody></table></div><p class="fin-muted small">Tháng ' + E(mLabel(D.month)) + ': chắc chắn ' + E(fmtS(D.months[0].high)) + ', thêm ' + E(fmtS(D.months[0].medium)) + ' có điều kiện – không cộng phần Thấp / Chưa xác định để tránh dự báo theo hy vọng.</p>') + '</div>';
    if (D.invoice.length) h += card('Cảnh báo phát hành hoá đơn chưa làm (' + D.invoice.length + ')', '<div class="fin-tw"><table class="fin-t"><thead><tr><th>Khách hàng · HĐ</th><th>Đợt</th><th>Lý do</th><th class="n">Số tiền đợt</th></tr></thead><tbody>' + D.invoice.map(function (x) { return '<tr class="click" data-fin="openContract"' + dattr('id', x.contractId) + '><td><b>' + E(x.customer) + '</b><small>' + E(x.code) + '</small></td><td>' + E(x.label) + '</td><td>' + E(x.reason) + '</td><td class="n">' + fmt(x.amount) + '</td></tr>'; }).join('') + '</tbody></table></div>', '', 'mt');
    var od = D.rows.filter(function (x) { return x.status === 'overdue'; });
    h += card('Đợt quá hạn (' + od.length + ')', od.length ? '<div class="fin-tw"><table class="fin-t">' + head('<th class="n">Quá hạn</th>') + '<tbody>' + od.map(function (x) { return row(x, '<td class="n">' + chip(x.overdueDays + ' ngày', x.overdueDays > 30 ? 'red' : 'amber') + '</td>'); }).join('') + '</tbody></table></div>' : empty('Không có đợt quá hạn.'), '', 'mt');
    h += '<div class="fin-grid2">' + grp('Theo khách hàng', D.byCustomer) + grp('Theo Sales phụ trách', D.bySales) + '</div>';
    h += '<div class="fin-grid2">' + card('Chờ mốc – chưa đủ điều kiện tính hạn (' + D.waiting.length + ')', D.waiting.length ? '<div class="fin-tw"><table class="fin-t"><thead><tr><th>Khách hàng · HĐ</th><th>Đợt</th><th>Chờ mốc</th><th class="n">Còn phải thu</th></tr></thead><tbody>' + D.waiting.map(function (x) { return '<tr class="click" data-fin="openContract"' + dattr('id', x.contractId) + '><td><b>' + E(x.customer) + '</b><small>' + E(x.code) + '</small></td><td>' + E(x.label) + '</td><td>' + E(x.basisLabel) + (x.projected ? '<small>hạn dự kiến ' + fmtD(x.projected) + '</small>' : '') + '</td><td class="n">' + fmt(x.left) + '</td></tr>'; }).join('') + '</tbody></table></div>' : empty('Không có đợt chờ mốc.')) +
      card('Chưa xác định ngày tiền về (' + D.unknown.length + ')', D.unknown.length ? '<div class="fin-tw"><table class="fin-t">' + head() + '<tbody>' + D.unknown.slice(0, 60).map(function (x) { return row(x); }).join('') + '</tbody></table></div>' : empty('Mọi đợt đã có ngày khách hẹn.')) + '</div>';
    h += card('Tất cả đợt còn phải thu (' + D.rows.length + ')', D.rows.length ? '<div class="fin-tw"><table class="fin-t">' + head('<th>Tình trạng</th>') + '<tbody>' + D.rows.slice(0, 300).map(function (x) { return row(x, '<td><small>' + E(x.text) + '</small></td>'); }).join('') + '</tbody></table></div>' : empty('Không có công nợ.'), '', 'mt');
    return h;
  }

  // ---- Báo cáo
  function vReport() {
    var f = V.f.report, tab = f.tab || 'month';
    var h = '<div class="fin-toolbar"><div class="fin-seg">' + [['month', 'Theo tháng'], ['year', 'Theo quý / năm'], ['dept', 'Chi phí theo phòng ban']].map(function (x) { return '<button type="button" class="' + (tab === x[0] ? 'on' : '') + '" data-fin="repTab"' + dattr('v', x[0]) + '>' + x[1] + '</button>'; }).join('') + '</div><div class="fin-actions">' + btn('Xuất Excel', 'exportReport', '', 'ghost', 'download') + btn('In', 'print', '', 'ghost', 'print') + '</div></div>';
    if (tab === 'month') return h + repMonth();
    if (tab === 'year') return h + repYear();
    return h + repDept();
  }
  function monthOpts(sel) { var a = []; for (var i = -2; i < 24; i++) a.push(F.addMonths(V.D.today.slice(0, 7), -i)); if (sel && a.indexOf(sel) < 0) a.push(sel); return opt(a.map(function (m) { return [m, 'Tháng ' + m.slice(5) + '/' + m.slice(0, 4)]; }), sel); }
  function repMonth() {
    var f = V.f.report, m = f.month = f.month || V.D.today.slice(0, 7), R = F.monthReport(V.D.accounts, V.D.txns, V.D.config, m);
    if (!R.accs.length) return empty('Chưa có tài khoản quỹ. BOD thêm trong Cài đặt.');
    var z = function (v) { return v ? fmt(v) : ''; }, sm = function (a) { return sum(a); };
    var h = '<div class="fin-filters"><select class="field" data-finv="report.month">' + monthOpts(m) + '</select></div>' +
      '<div class="fin-stats">' + stat('Doanh thu', '<span class="pos">' + fmt(R.p.thu) + '</span>', 'Tiền thực thu (không gồm nội bộ)', 'green') + stat('Chi phí', '<span class="neg">' + fmt(R.p.chi) + '</span>', 'Tiền thực chi', 'red') + stat('Lợi nhuận ròng', '<span class="' + (R.p.profit < 0 ? 'neg' : 'pos') + '">' + fmt(R.p.profit) + '</span>', R.p.thu ? 'Biên ' + (R.p.profit / R.p.thu * 100).toFixed(1) + '%' : '', 'blue') + stat('Quỹ cuối tháng', fmt(R.totalClose), 'Đầu tháng ' + E(fmt(R.totalOpen)), '') + '</div>';
    h += '<div class="fin-tw sheet" data-keep-scroll="sheet"><table class="fin-t fin-sheet"><thead><tr><th class="lbl">Tháng ' + m.slice(5) + '/' + m.slice(0, 4) + '</th>' + R.accs.map(function (a) { return '<th class="n">' + E(a.name) + '</th>'; }).join('') + '<th class="n">Cộng</th></tr></thead><tbody>' +
      '<tr class="hl"><td class="lbl">Dư quỹ đầu tháng</td>' + R.open.map(function (v) { return '<td class="n">' + fmt(v) + '</td>'; }).join('') + '<td class="n"><b>' + fmt(R.totalOpen) + '</b></td></tr>' +
      R.rows.map(function (r) { return '<tr class="' + r.cls + '"><td class="lbl">' + E(r.l) + '</td>' + r.v.map(function (v) { return '<td class="n">' + z(v) + '</td>'; }).join('') + '<td class="n"><b>' + z(sm(r.v)) + '</b></td></tr>'; }).join('') +
      '<tr class="hl"><td class="lbl">Dư quỹ cuối tháng</td>' + R.close.map(function (v) { return '<td class="n pos">' + fmt(v) + '</td>'; }).join('') + '<td class="n"><b>' + fmt(R.totalClose) + '</b></td></tr>' +
      '<tr class="big"><td class="lbl">Doanh thu</td><td class="n" colspan="' + (R.accs.length + 1) + '">' + fmt(R.p.thu) + '</td></tr><tr class="big"><td class="lbl">Chi phí</td><td class="n" colspan="' + (R.accs.length + 1) + '">' + fmt(R.p.chi) + '</td></tr>' +
      '<tr class="big"><td class="lbl">Lợi nhuận ròng</td><td class="n ' + (R.p.profit < 0 ? 'neg' : 'pos') + '" colspan="' + (R.accs.length + 1) + '">' + fmt(R.p.profit) + '</td></tr>' +
      '<tr><td class="lbl">Dư quỹ tiền mặt / ngân hàng</td><td class="n" colspan="' + (R.accs.length + 1) + '">Tiền mặt <b>' + fmt(R.cashClose) + '</b> · Ngân hàng <b>' + fmt(R.bankClose) + '</b></td></tr></tbody></table></div>' +
      '<p class="fin-muted small">Dư đầu tháng + Tổng tiền vào − Tổng tiền ra = Dư cuối tháng (từng tài khoản). Chuyển nội bộ chỉ làm đổi quỹ giữa các tài khoản, không tính vào doanh thu / chi phí. Dòng tự ghi từ phiếu thu nằm ở hạng mục "' + E(V.D.config.receiptCategory) + '".</p>';
    var loans = F.loansOutstanding(V.D.txns);
    if (loans.length) h += card('Khoản cho mượn / tạm ứng chưa thu hồi', loans.map(function (x) { return '<div class="fin-kv"><span>' + E(x[0]) + '</span><b>' + fmt(x[1]) + '</b></div>'; }).join(''), '', 'mt');
    return h;
  }
  function repYear() {
    var f = V.f.report, y = f.year = f.year || V.D.today.slice(0, 4), Y = F.yearReport(V.D.txns, y), pct = function (a, b) { return b ? (a / b * 100).toFixed(1) + '%' : '–'; };
    var years = Array.from(new Set([V.D.today.slice(0, 4)].concat(V.D.txns.map(function (t) { return String(t.date).slice(0, 4); })))).sort().reverse();
    var cats = V.D.config.chiCats.filter(function (c) { return Y.yr.byCat['chi|' + c]; }); Object.keys(Y.yr.byCat).forEach(function (k) { if (k.indexOf('chi|') === 0 && cats.indexOf(k.slice(4)) < 0) cats.push(k.slice(4)); });
    return '<div class="fin-filters"><select class="field" data-finv="report.year">' + opt(years, y) + '</select></div>' +
      card('Doanh thu, chi phí, lợi nhuận từng tháng năm ' + y, bars([{ n: 'Doanh thu', v: Y.mp.map(function (p) { return p.thu; }), c: '#315be8' }, { n: 'Chi phí', v: Y.mp.map(function (p) { return p.chi; }), c: '#f08a4b' }, { n: 'Lợi nhuận', v: Y.mp.map(function (p) { return p.profit; }), c: '#16a34a' }], Y.months.map(function (m) { return 'T' + (+m.slice(5)); }), 'Báo cáo năm')) +
      '<div class="fin-tw mt"><table class="fin-t"><thead><tr><th></th><th class="n">Quý 1</th><th class="n">Quý 2</th><th class="n">Quý 3</th><th class="n">Quý 4</th><th class="n">Cả năm</th></tr></thead><tbody>' +
      '<tr><td><b>Doanh thu</b></td>' + Y.qs.map(function (q) { return '<td class="n pos">' + fmt(q.thu) + '</td>'; }).join('') + '<td class="n pos"><b>' + fmt(Y.yr.thu) + '</b></td></tr>' +
      '<tr><td><b>Chi phí</b></td>' + Y.qs.map(function (q) { return '<td class="n neg">' + fmt(q.chi) + '</td>'; }).join('') + '<td class="n neg"><b>' + fmt(Y.yr.chi) + '</b></td></tr>' +
      '<tr><td><b>Lợi nhuận ròng</b></td>' + Y.qs.map(function (q) { return '<td class="n ' + (q.profit < 0 ? 'neg' : '') + '">' + fmt(q.profit) + '</td>'; }).join('') + '<td class="n"><b>' + fmt(Y.yr.profit) + '</b></td></tr>' +
      '<tr><td>Biên lợi nhuận</td>' + Y.qs.map(function (q) { return '<td class="n">' + pct(q.profit, q.thu) + '</td>'; }).join('') + '<td class="n">' + pct(Y.yr.profit, Y.yr.thu) + '</td></tr>' +
      '<tr class="sec"><td colspan="6">Cơ cấu chi phí</td></tr>' + cats.map(function (c) { return '<tr><td>' + E(c) + '</td>' + Y.qs.map(function (q) { return '<td class="n">' + (q.byCat['chi|' + c] ? fmt(q.byCat['chi|' + c]) : '') + '</td>'; }).join('') + '<td class="n"><b>' + fmt(Y.yr.byCat['chi|' + c]) + '</b> <small class="fin-muted">' + pct(Y.yr.byCat['chi|' + c], Y.yr.chi) + '</small></td></tr>'; }).join('') + '</tbody></table></div>' +
      '<div class="fin-tw mt"><table class="fin-t"><thead><tr><th>Tháng</th><th class="n">Doanh thu</th><th class="n">Chi phí</th><th class="n">Lợi nhuận</th><th class="n">Biên</th><th class="n">So với tháng trước</th></tr></thead><tbody>' +
      Y.months.map(function (m, i) { var p = Y.mp[i], pv = i ? Y.mp[i - 1].profit : null, d = p.profit - (pv || 0); return '<tr class="click" data-fin="repMonth"' + dattr('v', m) + '><td>Tháng ' + (+m.slice(5)) + '</td><td class="n">' + fmt(p.thu) + '</td><td class="n">' + fmt(p.chi) + '</td><td class="n ' + (p.profit < 0 ? 'neg' : '') + '">' + fmt(p.profit) + '</td><td class="n">' + pct(p.profit, p.thu) + '</td><td class="n">' + (pv === null || (!p.thu && !p.chi) ? '' : '<span class="' + (d < 0 ? 'neg' : 'pos') + '">' + (d >= 0 ? '+' : '') + E(fmtS(d)) + '</span>') + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  function repDept() {
    var f = V.f.report, mode = f.dmode || 'month', m = f.month || V.D.today.slice(0, 7), y = f.year || V.D.today.slice(0, 4);
    var from = mode === 'month' ? m + '-01' : y + '-01-01', to = mode === 'month' ? F.monthEnd(m) : y + '-12-31', p = F.periodTotals(V.D.txns, from, to);
    var rows = Object.keys(p.byDept).map(function (k) { return [k, p.byDept[k]]; }).sort(function (a, b) { return b[1] - a[1]; }), mx = (rows[0] || [0, 1])[1] || 1;
    var years = Array.from(new Set([V.D.today.slice(0, 4)].concat(V.D.txns.map(function (t) { return String(t.date).slice(0, 4); })))).sort().reverse();
    return '<div class="fin-filters"><select class="field" data-finv="report.dmode">' + opt([['month', 'Theo tháng'], ['year', 'Theo năm']], mode) + '</select>' + (mode === 'month' ? '<select class="field" data-finv="report.month">' + monthOpts(m) + '</select>' : '<select class="field" data-finv="report.year">' + opt(years, y) + '</select>') + '</div>' +
      card('Chi phí theo phòng ban · tổng ' + fmt(p.chi), rows.length ? rows.map(function (r) { return '<div class="fin-barrow"><div><span>' + E(r[0]) + '</span><b>' + fmt(r[1]) + ' <small class="fin-muted">' + (r[1] / p.chi * 100).toFixed(1) + '%</small></b></div><div class="fin-bar"><i style="width:' + (r[1] / mx * 100).toFixed(1) + '%"></i></div></div>'; }).join('') + '<p class="fin-muted small">Khoản chi chưa chọn phòng ban nằm ở "Chưa gán".</p>' : empty('Không có khoản chi nào trong kỳ.'));
  }

  // ---- Đề xuất chi
  function vProposals() {
    var f = V.f.proposals, list = (V.D.proposals || []).filter(function (p) { return !f.st || p.status === f.st; }).sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')) || String(b.no).localeCompare(String(a.no)); });
    var h = '<div class="fin-toolbar"><div class="fin-filters"><select class="field" data-finv="proposals.st">' + opt(Object.keys(F.PST).map(function (k) { return [k, F.PST[k][0]]; }), f.st, 'Mọi trạng thái') + '</select><span class="fin-muted small">Đề xuất → BOD duyệt → Kế toán lập phiếu chi → nhận hàng thành tài sản (mỗi đơn vị một mã + QR)</span></div><div class="fin-actions">' + (canW() ? btn('Tạo đề xuất', 'newProposal', '', 'primary', 'plus') : '') + '</div></div>';
    if (!list.length) return h + empty('Chưa có đề xuất nào.');
    return h + '<div class="fin-tw"><table class="fin-t"><thead><tr><th>Số</th><th>Ngày</th><th class="wide">Nội dung</th><th>Người đề xuất</th><th>Phòng ban</th><th class="n">Dòng</th><th class="n">Tổng tiền</th><th>Trạng thái</th></tr></thead><tbody>' +
      list.map(function (p) { var s = F.PST[p.status] || ['?', '']; return '<tr class="click" data-fin="editProposal"' + dattr('id', p.id) + '><td class="nw"><b>' + E(p.no) + '</b></td><td class="nw">' + fmtD(p.date) + '</td><td class="wide">' + E(p.title) + '</td><td>' + E(p.requester || '') + '</td><td>' + E(p.dept || '') + '</td><td class="n">' + (p.items || []).length + '</td><td class="n"><b>' + fmt(F.propTotal(p)) + '</b></td><td>' + chip(s[0], tagCls[s[1]]) + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  function editProposal(id) {
    var D = V.D, p = id ? D.proposals.filter(function (x) { return x.id === id; })[0] : { date: D.today, status: 'cho_duyet', items: [], requester: meName() };
    if (!p) return;
    V.pitems = JSON.parse(JSON.stringify(p.items && p.items.length ? p.items : [{ name: '', kind: 'CCDC', qty: 1, price: 0, vat: 10 }]));
    var locked = ['da_chi', 'hoan_tat'].indexOf(p.status) >= 0 || !canW(), L = locked ? ' disabled' : '', s = F.PST[p.status] || ['', ''];
    V.plock = locked;
    var tx = p.txnId ? D.txns.filter(function (t) { return t.id === p.txnId; })[0] : null;
    var acts = '';
    if (id && p.status === 'cho_duyet' && isBod()) acts += btn('Từ chối', 'decide', dattr('id', id) + dattr('v', 'reject'), 'danger') + btn('Duyệt', 'decide', dattr('id', id) + dattr('v', 'approve'), 'primary', 'check');
    if (id && p.status === 'da_duyet' && canW()) acts += btn('Lập phiếu chi', 'payProposal', dattr('id', id), 'primary');
    if (id && p.status === 'da_chi' && canW()) acts += btn('Nhận hàng → ghi tài sản', 'receiveProposal', dattr('id', id), 'primary', 'box');
    G.modal('<div class="fin56 fin-modal"><div class="fin-mh"><h2>' + (id ? 'Đề xuất ' + E(p.no) + ' ' + chip(s[0], tagCls[s[1]]) : 'Tạo đề xuất chi') + '</h2><button class="fin-x" data-fin="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' +
      (id && p.status === 'da_duyet' && !isBod() ? '<div class="fin-note">' + I('alert', 16) + '<div>Sửa đề xuất đã duyệt sẽ chuyển về "Chờ duyệt" để BOD duyệt lại.</div></div>' : '') +
      '<div class="fin-form">' + fld('Nội dung đề xuất', inp('fin_p_title', p.title, L), 'full') + fld('Ngày', '<input class="field" type="date" id="fin_p_date" value="' + E(p.date || '') + '"' + L + '>') + fld('Người đề xuất', inp('fin_p_req', p.requester, ' list="fin56-people"' + L)) + fld('Phòng ban', '<select class="field" id="fin_p_dept"' + L + '>' + opt(D.config.depts, p.dept, '–') + '</select>') + fld('Văn phòng', '<select class="field" id="fin_p_off"' + L + '>' + opt(D.config.offices, p.office, '–') + '</select>') + '</div>' +
      '<h4 class="fin-h4">Mặt hàng / khoản chi</h4><div id="fin_pitems"></div>' + (locked ? '' : btn('Thêm dòng', 'pAdd', '', 'ghost sm', 'plus')) + '<div class="fin-ptotal" id="fin_ptotal"></div>' +
      fld('Ghi chú', '<textarea class="field" id="fin_p_note" rows="2"' + L + '>' + E(p.note || '') + '</textarea>', 'full') +
      (tx ? '<p class="fin-muted small">Phiếu chi: <b>' + E(tx.ref) + '</b> ngày ' + fmtD(tx.date) + ' · ' + fmt(tx.amount) + ' từ ' + E(accName(tx.accountId)) + '</p>' : '') +
      ((p.assetIds || []).length ? '<p class="fin-muted small">Đã ghi nhận ' + p.assetIds.length + ' tài sản: ' + E(p.assetIds.map(function (a) { var x = D.assets.filter(function (y) { return y.id === a; })[0]; return x ? x.code : ''; }).filter(Boolean).join(', ')) + '</p>' : '') +
      ((p.log || []).length ? '<div class="fin-hist">' + p.log.slice().reverse().map(function (l) { return '<div><b>' + E(l.text) + '</b><small>' + E(l.by || '') + ' · ' + E(String(l.at || '').slice(0, 16).replace('T', ' ')) + '</small></div>'; }).join('') + '</div>' : '') +
      '<div class="fin-mf">' + (id && isBod() && ['cho_duyet', 'da_duyet', 'tu_choi'].indexOf(p.status) >= 0 ? btn('Xoá', 'delProposal', dattr('id', id), 'danger') : '') + '<span class="sp"></span>' + btn('Đóng', 'close', '', 'ghost') + (!locked && ['cho_duyet', 'da_duyet', 'tu_choi'].indexOf(p.status) >= 0 ? btn(id ? 'Lưu thay đổi' : 'Gửi đề xuất', 'saveProposal', dattr('id', id || ''), id ? 'ghost' : 'primary') : '') + acts + '</div><datalist id="fin56-people">' + peopleOpts() + '</datalist></div>', true);
    drawItems();
  }
  function peopleOpts() { return (G.people || []).slice(0, 400).map(function (x) { return '<option value="' + E(x.name) + '">'; }).join(''); }
  function drawItems() {
    var box = document.getElementById('fin_pitems'); if (!box) return;
    var L = V.plock ? ' disabled' : '', c = V.D.config;
    box.innerHTML = '<div class="fin-tw"><table class="fin-t fin-items"><thead><tr><th>Tên hàng / khoản chi</th><th>Loại</th><th>Nhóm</th><th class="n">SL</th><th class="n">Đơn giá</th><th class="n">VAT%</th><th>Phòng ban</th><th>Người sử dụng (phẩy)</th><th></th></tr></thead><tbody>' +
      V.pitems.map(function (it, i) { var k = function (f) { return ' data-pi="' + i + ':' + f + '"'; }; return '<tr><td><input class="field" value="' + E(it.name) + '"' + k('name') + L + ' style="min-width:170px"></td><td><select class="field"' + k('kind') + L + '>' + opt(Object.keys(F.ASSET_TYPES).map(function (x) { return [x, F.ASSET_TYPES[x]]; }).concat([['CP', 'Chi phí (không phải TS)']]), it.kind) + '</select></td><td><select class="field"' + k('group') + L + '>' + opt(c.assetGroups, it.group, '–') + '</select></td><td><input class="field n" type="number" min="1" value="' + E(it.qty) + '"' + k('qty') + L + ' style="width:64px"></td><td><input class="field n fin-money" inputmode="numeric" value="' + fmt(it.price) + '"' + k('price') + L + ' style="width:120px"></td><td><input class="field n" type="number" min="0" max="100" value="' + E(it.vat == null ? 10 : it.vat) + '"' + k('vat') + L + ' style="width:62px"></td><td><select class="field"' + k('dept') + L + '>' + opt(c.depts, it.dept, '(theo đề xuất)') + '</select></td><td><input class="field" value="' + E(it.users || '') + '"' + k('users') + L + ' style="min-width:150px"></td><td>' + (V.plock ? '' : '<button type="button" class="fin-x" data-fin="pDel" data-v="' + i + '" aria-label="Xoá dòng">' + I('x', 16) + '</button>') + '</td></tr>'; }).join('') + '</tbody></table></div>';
    ptot();
  }
  function ptot() { var e = document.getElementById('fin_ptotal'); if (e) e.innerHTML = 'Tổng cộng (gồm VAT): <b>' + fmt(F.propTotal({ items: V.pitems })) + '</b>'; }
  function payDlg(id) {
    var p = V.D.proposals.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    var hasAsset = (p.items || []).some(function (i) { return i.kind !== 'CP'; });
    G.modal('<div class="fin56 fin-modal"><div class="fin-mh"><h2>Lập phiếu chi cho ' + E(p.no) + '</h2><button class="fin-x" data-fin="close" aria-label="Đóng">' + I('x', 18) + '</button></div><div class="fin-form">' +
      fld('Ngày chi', '<input class="field" type="date" id="fin_pp_date" value="' + E(V.D.today) + '">') + fld('Chi từ tài khoản', '<select class="field" id="fin_pp_acc">' + opt(V.D.accounts.map(function (a) { return [a.id, a.name]; })) + '</select>') + fld('Hạng mục chi', '<select class="field" id="fin_pp_cat">' + opt(V.D.config.chiCats, hasAsset ? 'CP CCDC/TSCĐ vận hành' : 'CP dịch vụ mua ngoài') + '</select>') + fld('Số tiền thực chi', moneyInp('fin_pp_amt', Math.round(F.propTotal(p)))) + fld('Nhà cung cấp', inp('fin_pp_sup', '')) + fld('Số hoá đơn / chứng từ', inp('fin_pp_inv', '')) +
      '</div><div class="fin-mf"><span class="sp"></span>' + btn('Huỷ', 'close', '', 'ghost') + btn('Ghi phiếu chi', 'doPay', dattr('id', id), 'primary') + '</div></div>');
  }

  // ---- Tài sản
  function vAssets() {
    var f = V.f.assets, list = (V.D.assets || []).slice(), users = Array.from(new Set(list.map(function (a) { return a.user; }).filter(Boolean))).sort();
    if (f.q) { var q = F.strip(f.q); list = list.filter(function (a) { return F.strip([a.code, a.name, a.model, a.serial, a.user, a.location].join(' ')).indexOf(q) >= 0; }); }
    ['office', 'dept', 'type', 'status', 'user'].forEach(function (k) { if (f[k]) list = list.filter(function (a) { return (a[k] || '') === f[k]; }); });
    if (!f.status) list = list.filter(function (a) { return a.status !== 'Đã thanh lý'; });
    if (f.flag) list = list.filter(function (a) { return assetFlags(a)[f.flag]; });
    list.sort(function (a, b) { return String(a.code).localeCompare(String(b.code)); });
    var c = V.D.config, active = (V.D.assets || []).filter(function (a) { return a.status !== 'Đã thanh lý'; });
    var h = '<div class="fin-stats sm">' + stat('Đang theo dõi', String(active.length), 'Nguyên giá ' + E(fmtS(sum(active, function (a) { return a.total || 0; }))), 'blue', 'box') + stat('Đang sử dụng', String(active.filter(function (a) { return a.status === 'Đang sử dụng'; }).length), 'Trong kho ' + active.filter(function (a) { return a.status === 'Trong kho'; }).length, 'green') + stat('Hỏng / sửa / mất', String(active.filter(function (a) { return ['Hỏng', 'Đang sửa chữa', 'Mất'].indexOf(a.status) >= 0; }).length), '', 'amber') + stat('Chưa kiểm kê năm nay', String(active.filter(function (a) { return assetFlags(a).noAudit; }).length), '', '') + '</div>';
    h += '<div class="fin-toolbar"><div class="fin-filters"><input class="field fin-q" placeholder="Tìm mã, tên, serial, người dùng" data-finv="assets.q" data-finq="1" value="' + E(f.q || '') + '">' +
      '<select class="field" data-finv="assets.office">' + opt(c.offices, f.office, 'Mọi văn phòng') + '</select><select class="field" data-finv="assets.dept">' + opt(c.depts, f.dept, 'Mọi phòng ban') + '</select><select class="field" data-finv="assets.user">' + opt(users, f.user, 'Mọi người dùng') + '</select>' +
      '<select class="field" data-finv="assets.type">' + opt(Object.keys(F.ASSET_TYPES).map(function (k) { return [k, F.ASSET_TYPES[k]]; }), f.type, 'Mọi loại') + '</select><select class="field" data-finv="assets.status">' + opt(F.ASSET_STATUS, f.status, 'Trạng thái (trừ đã thanh lý)') + '</select><select class="field" data-finv="assets.flag">' + opt(FLAGS, f.flag, 'Cảnh báo') + '</select>' +
      (Object.keys(f).some(function (k) { return f[k]; }) ? btn('Xoá lọc', 'assetClear', '', 'ghost sm') : '') + '</div><div class="fin-actions">' + btn('Tem QR', 'printLabels', '', 'ghost', 'qr') + btn('Xuất Excel', 'exportAssets', '', 'ghost', 'download') + (canW() ? btn('Thêm tài sản', 'newAsset', '', 'primary', 'plus') : '') + '</div></div>';
    if (!list.length) return h + empty((V.D.assets || []).length ? 'Không có tài sản khớp bộ lọc.' : 'Chưa có tài sản. Nhập Excel / JSON bản cũ trong Cài đặt → Nhập / xuất, hoặc bấm "Thêm tài sản".');
    h += '<div class="fin-muted small" style="margin:0 0 8px">' + list.length + ' tài sản</div><div class="fin-tw" data-keep-scroll="assets"><table class="fin-t"><thead><tr><th>Mã</th><th class="wide">Tên tài sản</th><th>Loại</th><th>Phòng ban</th><th>Người sử dụng</th><th>VP / vị trí</th><th>Trạng thái</th><th>Bảo hành</th><th class="n">Nguyên giá</th><th>Kiểm kê</th></tr></thead><tbody>' +
      list.slice(0, 800).map(function (a) { var fl = assetFlags(a), w = a.warrantyUntil ? daysTo(a.warrantyUntil) : null; return '<tr class="click" data-fin="viewAsset"' + dattr('id', a.id) + '><td class="nw"><b>' + E(a.code) + '</b></td><td class="wide">' + E(a.name) + (a.model || a.serial ? '<small>' + E([a.model, a.serial].filter(Boolean).join(' · ')) + '</small>' : '') + (fl.missing ? ' ' + chip('thiếu TT', 'amber') : '') + '</td><td class="nw">' + E(F.ASSET_TYPES[a.type] || a.type || '') + '</td><td>' + E(a.dept || '') + '</td><td>' + (a.user ? E(a.user) : '<span class="fin-muted">–</span>') + '</td><td>' + E(a.office || '') + (a.location ? '<small>' + E(a.location) + '</small>' : '') + '</td><td>' + chip(a.status || '?', a.status === 'Đang sử dụng' ? 'green' : ['Hỏng', 'Mất'].indexOf(a.status) >= 0 ? 'red' : a.status === 'Đang sửa chữa' ? 'amber' : '') + '</td><td class="nw">' + (w === null ? '' : chip(w < 0 ? 'Hết' : fmtD(a.warrantyUntil), w < 0 ? '' : w <= c.alertDays ? 'amber' : 'green')) + '</td><td class="n">' + (a.total ? fmt(a.total) : '') + '</td><td class="nw">' + (a.lastAudit && a.lastAudit.date ? chip(a.lastAudit.status + ' ' + fmtD(a.lastAudit.date), a.lastAudit.status === 'Có mặt' ? 'green' : 'amber') : '<span class="fin-muted">chưa</span>') + '</td></tr>'; }).join('') + '</tbody></table></div>' + (list.length > 800 ? '<p class="fin-muted">Hiển thị 800 dòng đầu.</p>' : '');
    return h;
  }
  function assetOf(id) { return (V.D.assets || []).filter(function (a) { return a.id === id; })[0]; }
  function viewAsset(id) {
    var a = assetOf(id); if (!a) return;
    var remain = (function () { if (!a.total || !a.depMonths || !a.purchaseDate) return null; var m = Math.max(0, F.daysBetween(a.purchaseDate, V.D.today) / 30.44); return Math.max(0, Math.round(a.total * (1 - m / a.depMonths))); })();
    var kv = function (k, v) { return v ? '<div class="fin-kv2"><small>' + E(k) + '</small><div>' + v + '</div></div>' : ''; };
    G.modal('<div class="fin56 fin-modal"><div class="fin-mh"><h2>' + E(a.code) + ' – ' + E(a.name) + '</h2><button class="fin-x" data-fin="close" aria-label="Đóng">' + I('x', 18) + '</button></div><div class="fin-asset">' +
      '<div class="fin-qr"><div class="fin-qr-svg">' + qrSvg(qrText(a)) + '</div><b>' + E(a.code) + '</b><small>' + E(a.name).slice(0, 60) + '</small></div><div class="fin-kvs">' +
      kv('Loại', E(F.ASSET_TYPES[a.type] || a.type)) + kv('Nhóm', E(a.group)) + kv('Trạng thái', chip(a.status, a.status === 'Đang sử dụng' ? 'green' : '')) + kv('Model', E(a.model)) + kv('Serial', E(a.serial)) + kv('Ngày mua', fmtD(a.purchaseDate)) + kv('Văn phòng', E(a.office)) + kv('Phòng ban', E(a.dept)) + kv('Người sử dụng', E(a.user) || '<span class="fin-muted">Chưa gán</span>') + kv('Vị trí', E(a.location)) + kv('Bảo hành đến', fmtD(a.warrantyUntil)) + kv('Tình trạng', E(a.condition)) + kv('Chứng từ', E(a.docs)) + kv('Nguồn đề xuất', E(a.proposalNo)) + kv('Kiểm kê gần nhất', a.lastAudit && a.lastAudit.date ? E(a.lastAudit.status + ' – ' + fmtD(a.lastAudit.date)) : '') +
      kv('Giá mua (chưa VAT)', a.price ? fmt(a.price) : '') + kv('VAT', a.vat ? fmt(a.vat) : '') + kv('Nguyên giá', a.total ? '<b>' + fmt(a.total) + '</b>' : '') + kv('Giá trị còn lại (ước tính)', remain !== null ? fmt(remain) + ' <small class="fin-muted">/ KH ' + a.depMonths + ' tháng</small>' : '') + kv('Nhà cung cấp', E(a.supplier)) + kv('Số hoá đơn', E(a.invoiceNo)) +
      '</div></div>' + (a.note ? '<p>' + E(a.note) + '</p>' : '') + '<h4 class="fin-h4">Vòng đời</h4><div class="fin-hist">' + ((a.history || []).slice().reverse().map(function (e) { return '<div><b>' + E(e.act) + '</b><small>' + fmtD(String(e.date || e.at || '').slice(0, 10)) + ' · ' + E(e.by || '') + '</small>' + (e.note ? '<p>' + E(e.note) + '</p>' : '') + '</div>'; }).join('') || '<div class="fin-muted">Chưa có lịch sử</div>') + '</div>' +
      '<div class="fin-mf">' + (isBod() ? btn('Xoá hẳn', 'delAsset', dattr('id', id), 'danger') : '') + '<span class="sp"></span>' + btn('In tem', 'printOne', dattr('id', id), 'ghost', 'print') + (canW() && a.status !== 'Đã thanh lý' ? '<select class="field" id="fin_lc_act">' + opt(Object.keys(F.LC).map(function (k) { return [k, F.LC[k][0]]; })) + '</select>' + btn('Thực hiện', 'lifecycle', dattr('id', id), 'ghost') + btn('Sửa thông tin', 'editAsset', dattr('id', id), 'primary') : btn('Đóng', 'close', '', 'ghost')) + '</div></div>', true);
  }
  function editAsset(id) {
    var a = id ? assetOf(id) : { type: 'CCDC', status: 'Trong kho' }, c = V.D.config; if (!a) return;
    G.modal('<div class="fin56 fin-modal"><div class="fin-mh"><h2>' + (id ? 'Sửa ' + E(a.code) : 'Thêm tài sản') + '</h2><button class="fin-x" data-fin="close" aria-label="Đóng">' + I('x', 18) + '</button></div><div class="fin-form">' +
      fld('Mã tài sản', inp('fin_a_code', a.code, ' placeholder="Để trống để tự sinh"')) + fld('Tên tài sản', inp('fin_a_name', a.name), 'w2') + fld('Loại', '<select class="field" id="fin_a_type">' + opt(Object.keys(F.ASSET_TYPES).map(function (k) { return [k, F.ASSET_TYPES[k]]; }), a.type) + '</select>') + fld('Nhóm', '<select class="field" id="fin_a_group">' + opt(Array.from(new Set(c.assetGroups.concat(a.group ? [a.group] : []))), a.group, '–') + '</select>') +
      fld('Model', inp('fin_a_model', a.model)) + fld('Serial', inp('fin_a_serial', a.serial)) + fld('Ngày mua', '<input class="field" type="date" id="fin_a_pd" value="' + E(a.purchaseDate || '') + '">') + fld('Bảo hành đến', '<input class="field" type="date" id="fin_a_war" value="' + E(a.warrantyUntil || '') + '">') +
      fld('Văn phòng', '<select class="field" id="fin_a_off">' + opt(c.offices, a.office, '–') + '</select>') + fld('Phòng ban', '<select class="field" id="fin_a_dept">' + opt(Array.from(new Set(c.depts.concat(a.dept ? [a.dept] : []))), a.dept, '–') + '</select>') + fld('Người sử dụng (danh bạ CRM)', inp('fin_a_user', a.user, ' list="fin56-people" autocomplete="off"')) + fld('Vị trí', inp('fin_a_loc', a.location, ' placeholder="Tầng, phòng, kệ…"')) +
      fld('Trạng thái', '<select class="field" id="fin_a_st">' + opt(F.ASSET_STATUS, a.status) + '</select>') + fld('Tình trạng', inp('fin_a_cond', a.condition, ' placeholder="Tốt, trầy xước…"')) + fld('Chứng từ', inp('fin_a_docs', a.docs, ' placeholder="Số HĐ, phiếu chi, link"')) +
      fld('Giá mua (chưa VAT)', moneyInp('fin_a_price', a.price)) + fld('VAT', moneyInp('fin_a_vat', a.vat)) + fld('Khấu hao (tháng)', inp('fin_a_dep', a.depMonths || '', ' type="number" min="0"')) + fld('Nhà cung cấp', inp('fin_a_sup', a.supplier)) + fld('Số hoá đơn', inp('fin_a_inv', a.invoiceNo)) +
      fld('Ghi chú', '<textarea class="field" id="fin_a_note" rows="2">' + E(a.note || '') + '</textarea>', 'full') + '</div><datalist id="fin56-people">' + peopleOpts() + '</datalist>' +
      '<div class="fin-mf"><span class="sp"></span>' + btn('Huỷ', 'close', '', 'ghost') + btn('Lưu', 'saveAsset', dattr('id', id || ''), 'primary') + '</div></div>', true);
  }
  function personId(name) { var p = (G.people || []).filter(function (x) { return F.strip(x.name) === F.strip(name); })[0]; return p ? p.id : ''; }
  function lifecycleDlg(id) {
    var a = assetOf(id), k = fv('fin_lc_act'), L0 = F.LC[k]; if (!a || !L0) return; var c = V.D.config;
    G.modal('<div class="fin56 fin-modal"><div class="fin-mh"><h2>' + E(L0[0]) + ' ' + E(a.code) + '</h2><button class="fin-x" data-fin="close" aria-label="Đóng">' + I('x', 18) + '</button></div><div class="fin-form">' +
      (L0[2] ? fld('Người nhận', inp('fin_lc_user', k === 'dieu' ? '' : a.user, ' list="fin56-people" autocomplete="off"')) + fld('Phòng ban', '<select class="field" id="fin_lc_dept">' + opt(c.depts, a.dept, '–') + '</select>') + fld('Văn phòng', '<select class="field" id="fin_lc_off">' + opt(c.offices, a.office, '–') + '</select>') + fld('Vị trí', inp('fin_lc_loc', a.location)) : '') +
      (k === 'thanhly' ? fld('Giá trị thu về khi thanh lý', moneyInp('fin_lc_val')) : '') + fld('Ngày', '<input class="field" type="date" id="fin_lc_date" value="' + E(V.D.today) + '">') + fld('Ghi chú / lý do', '<textarea class="field" id="fin_lc_note" rows="2"></textarea>', 'full') +
      '</div><datalist id="fin56-people">' + peopleOpts() + '</datalist><div class="fin-mf"><span class="sp"></span>' + btn('Quay lại', 'viewAsset', dattr('id', id), 'ghost') + btn('Xác nhận ' + L0[0].toLowerCase(), 'doLifecycle', dattr('id', id) + dattr('v', k), 'primary') + '</div></div>');
  }
  function labelsHtml(list) {
    return '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Tem QR tài sản Goku</title><style>body{font-family:"Open Sans",Arial,sans-serif;margin:8mm;color:#0b1f3a}.g{display:grid;grid-template-columns:repeat(4,1fr);gap:4mm}.l{border:1px dashed #9aa6b8;border-radius:3mm;padding:3mm;text-align:center;page-break-inside:avoid}.l svg{width:30mm;height:30mm}.c{font-weight:800;font-size:12pt}.n{font-size:8pt}@media print{.np{display:none}}</style></head><body><p class="np"><button onclick="print()">In tem</button> ' + list.length + ' tem</p><div class="g">' +
      list.map(function (a) { return '<div class="l">' + qrSvg(qrText(a)) + '<div class="c">' + E(a.code) + '</div><div class="n">' + E(String(a.name || '').slice(0, 40)) + '</div><div class="n">GOKU · ' + E(a.office || '') + '</div></div>'; }).join('') + '</div></body></html>';
  }
  function printLabels(list) {
    if (!list.length) return toast('Không có tài sản để in tem.');
    var html = labelsHtml(list), w = null;
    try { w = window.open('', '_blank'); } catch (e) {}
    if (w && w.document) { w.document.open(); w.document.write(html); w.document.close(); } else download('tem-qr-tai-san.html', html, 'text/html');
  }

  // ---- License
  function vLicenses() {
    var f = V.f.licenses, list = (V.D.licenses || []).slice();
    if (f.q) { var q = F.strip(f.q); list = list.filter(function (l) { return F.strip([l.name, l.vendor, l.owner, l.account].join(' ')).indexOf(q) >= 0; }); }
    if (f.type) list = list.filter(function (l) { return l.type === f.type; });
    list.sort(function (a, b) { return String(a.expiry || '9999').localeCompare(String(b.expiry || '9999')); });
    var yearly = sum(list.filter(function (l) { return l.status !== 'Ngừng dùng'; }), function (l) { var c = Number(l.cost) || 0; return l.cycle === 'thang' ? c * 12 : l.cycle === 'quy' ? c * 4 : l.cycle === 'nam' ? c : 0; });
    var h = '<div class="fin-stats sm">' + stat('Đang dùng', String(list.filter(function (l) { return l.status !== 'Ngừng dùng'; }).length), '', 'blue', 'key') + stat('Chi phí quy năm', fmt(yearly), '', 'green') + stat('Sắp hết hạn / quá hạn', String(licDue().length), 'Cảnh báo trước ' + V.D.config.alertDays + ' ngày', licDue().length ? 'red' : '', 'alert') + '</div>';
    h += '<div class="fin-toolbar"><div class="fin-filters"><input class="field fin-q" placeholder="Tìm tên, nhà cung cấp, người phụ trách" data-finv="licenses.q" data-finq="1" value="' + E(f.q || '') + '"><select class="field" data-finv="licenses.type">' + opt(F.LIC_TYPES, f.type, 'Mọi loại') + '</select></div><div class="fin-actions">' + btn('Xuất Excel', 'exportLicenses', '', 'ghost', 'download') + (canW() ? btn('Thêm', 'newLicense', '', 'primary', 'plus') : '') + '</div></div>';
    if (!list.length) return h + empty('Chưa có mục nào. Thêm license, AI tool, hosting, tên miền… để nhận cảnh báo gia hạn.');
    return h + '<div class="fin-tw"><table class="fin-t"><thead><tr><th class="wide">Tên</th><th>Loại</th><th>Nhà cung cấp</th><th>Người phụ trách</th><th class="n">User</th><th>Chu kỳ</th><th class="n">Chi phí / kỳ</th><th>Hết hạn</th><th>Trạng thái</th></tr></thead><tbody>' +
      list.map(function (l) { var s = licState(l); return '<tr class="click" data-fin="editLicense"' + dattr('id', l.id) + '><td class="wide"><b>' + E(l.name) + '</b>' + (l.account ? '<small>' + E(l.account) + '</small>' : '') + '</td><td>' + E(l.type) + '</td><td>' + E(l.vendor || '') + '</td><td>' + E(l.owner || '') + (l.dept ? '<small>' + E(l.dept) + '</small>' : '') + '</td><td class="n">' + (l.seats || '') + '</td><td>' + E(F.CYCLES[l.cycle] || '') + '</td><td class="n">' + (l.cost ? fmt(l.cost) : '') + '</td><td class="nw">' + (l.expiry ? fmtD(l.expiry) : '–') + '</td><td>' + chip(s[0], s[1]) + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  function editLicense(id) {
    var l = id ? (V.D.licenses || []).filter(function (x) { return x.id === id; })[0] : { type: F.LIC_TYPES[0], cycle: 'nam', status: 'Đang dùng' }, c = V.D.config, D0 = canW() ? '' : ' disabled'; if (!l) return;
    G.modal('<div class="fin56 fin-modal"><div class="fin-mh"><h2>' + (id ? E(l.name) : 'Thêm phần mềm / license') + '</h2><button class="fin-x" data-fin="close" aria-label="Đóng">' + I('x', 18) + '</button></div><div class="fin-form">' +
      fld('Tên', inp('fin_l_name', l.name, ' placeholder="VD: ChatGPT Team, Google Workspace, VPS"' + D0), 'w2') + fld('Loại', '<select class="field" id="fin_l_type"' + D0 + '>' + opt(F.LIC_TYPES, l.type) + '</select>') + fld('Nhà cung cấp', inp('fin_l_vendor', l.vendor, D0)) + fld('Tài khoản / email đăng ký', inp('fin_l_acc', l.account, D0)) + fld('Người phụ trách', inp('fin_l_owner', l.owner, ' list="fin56-people"' + D0)) + fld('Phòng ban', '<select class="field" id="fin_l_dept"' + D0 + '>' + opt(c.depts, l.dept, '–') + '</select>') + fld('Số user / seat', inp('fin_l_seats', l.seats || '', ' type="number" min="0"' + D0)) +
      fld('Ngày bắt đầu', '<input class="field" type="date" id="fin_l_start" value="' + E(l.start || '') + '"' + D0 + '>') + fld('Ngày hết hạn', '<input class="field" type="date" id="fin_l_exp" value="' + E(l.expiry || '') + '"' + D0 + '>') + fld('Chu kỳ thanh toán', '<select class="field" id="fin_l_cycle"' + D0 + '>' + opt(Object.keys(F.CYCLES).map(function (k) { return [k, F.CYCLES[k]]; }), l.cycle) + '</select>') + fld('Tự động gia hạn', '<select class="field" id="fin_l_auto"' + D0 + '>' + opt([['', 'Không'], ['1', 'Có']], l.auto ? '1' : '') + '</select>') + fld('Trạng thái', '<select class="field" id="fin_l_st"' + D0 + '>' + opt(['Đang dùng', 'Ngừng dùng'], l.status) + '</select>') + fld('Chi phí mỗi kỳ (VND)', moneyInp('fin_l_cost', l.cost, D0)) +
      fld('Ghi chú', '<textarea class="field" id="fin_l_note" rows="2"' + D0 + '>' + E(l.note || '') + '</textarea>', 'full') + '</div><datalist id="fin56-people">' + peopleOpts() + '</datalist>' +
      (id && canW() && l.expiry && l.cycle !== 'vinhvien' ? '<div class="fin-note">' + I('refresh', 16) + '<div><b>Gia hạn 1 kỳ</b> → hết hạn mới được tính theo chu kỳ. <label class="fin-check"><input type="checkbox" id="fin_l_pay"' + (l.cost ? ' checked' : '') + '> Ghi luôn phiếu chi ' + (l.cost ? fmt(l.cost) : '') + ' từ</label> <select class="field" id="fin_l_payacc">' + opt(V.D.accounts.map(function (a) { return [a.id, a.name]; }), (V.D.accounts.filter(function (a) { return a.type !== 'TM'; })[0] || {}).id) + '</select></div></div>' : '') +
      '<div class="fin-mf">' + (id && isBod() ? btn('Xoá', 'delLicense', dattr('id', id), 'danger') : '') + '<span class="sp"></span>' + btn(canW() ? 'Huỷ' : 'Đóng', 'close', '', 'ghost') + (id && canW() && l.expiry && l.cycle !== 'vinhvien' ? btn('Gia hạn 1 kỳ', 'renewLicense', dattr('id', id), 'ghost', 'refresh') : '') + (canW() ? btn('Lưu', 'saveLicense', dattr('id', id || ''), 'primary') : '') + '</div></div>', true);
  }

  // ---- Kiểm kê
  function curAudit() { var f = V.f.audit, au = (V.D.audits || []).slice().sort(function (a, b) { return String(b.start || '').localeCompare(String(a.start || '')); }); return (f.id && au.filter(function (a) { return a.id === f.id; })[0]) || au.filter(function (a) { return a.status === 'Đang kiểm kê'; })[0] || au[0]; }
  function vAudit() {
    var au = (V.D.audits || []).slice().sort(function (a, b) { return String(b.start || '').localeCompare(String(a.start || '')); }), cur = curAudit();
    var h = '<div class="fin-toolbar"><div class="fin-filters">' + (au.length ? '<select class="field" data-finv="audit.id">' + opt(au.map(function (a) { return [a.id, a.name + ' (' + a.status + ')']; }), cur && cur.id) + '</select>' : '') + '<span class="fin-muted small">Quét tem QR trên tài sản (camera hoặc ảnh chụp) hoặc nhập mã, chọn tình trạng thực tế. Kết thúc đợt → tài sản chưa quét ghi "Thiếu".</span></div><div class="fin-actions">' + (canW() ? btn('Mở đợt kiểm kê', 'newAudit', '', 'primary', 'plus') : '') + '</div></div>';
    if (!cur) return h + empty('Chưa có đợt kiểm kê.' + (canW() ? ' Bấm "Mở đợt kiểm kê" để bắt đầu.' : ''));
    var items = (V.D.auditItems || []).filter(function (i) { return i.auditId === cur.id; }), byA = {}; items.forEach(function (i) { byA[i.assetId] = i; });
    var scope = (V.D.assets || []).filter(function (a) { return a.status !== 'Đã thanh lý' && (!cur.office || a.office === cur.office) && (!cur.dept || a.dept === cur.dept); });
    var done = scope.filter(function (a) { return byA[a.id]; }).length, cnt = function (s) { return items.filter(function (i) { return i.status === s; }).length; };
    h += '<div class="fin-stats">' + stat('Phạm vi', String(scope.length), E([cur.office, cur.dept].filter(Boolean).join(' · ') || 'Toàn công ty'), 'blue', 'box') + stat('Đã kiểm', done + ' / ' + scope.length, '<div class="fin-bar"><i style="width:' + (scope.length ? (done / scope.length * 100).toFixed(0) : 0) + '%"></i></div>', 'green', 'check') + stat('Có mặt / Sai vị trí', cnt('Có mặt') + ' / ' + cnt('Sai vị trí'), '', '') + stat('Hỏng / Thiếu / Đang sửa', cnt('Hỏng') + ' / ' + cnt('Thiếu') + ' / ' + cnt('Đang sửa chữa'), '', cnt('Thiếu') ? 'red' : '') + '</div>';
    if (cur.status === 'Đang kiểm kê' && canW()) h += card('Quét tài sản', '<div class="fin-row wrap">' + btn('Mở camera quét QR', 'scanStart', '', 'primary', 'camera') + '<label class="fin-btn ghost">' + I('upload', 16) + '<span>Chụp / chọn ảnh tem QR</span><input type="file" accept="image/*" capture="environment" hidden data-finfile="scanImage"></label><input class="field" id="fin_scode" placeholder="Hoặc nhập mã tài sản (TS-26-0001)" data-finenter="auditOpen">' + btn('Mở', 'auditOpen', '', 'ghost') + '</div><div id="fin_scan"></div>', '', 'mt');
    var rows = scope.map(function (a) { return { a: a, i: byA[a.id] }; }).sort(function (x, y) { return (!!x.i - !!y.i) || String(x.a.code).localeCompare(String(y.a.code)); });
    h += card('Danh sách (' + rows.length + ')', rows.length ? '<div class="fin-tw"><table class="fin-t"><thead><tr><th>Mã</th><th class="wide">Tên</th><th>Người dùng</th><th>Vị trí hệ thống</th><th>Kết quả</th><th>Ghi chú</th></tr></thead><tbody>' + rows.map(function (r) { var i = r.i; return '<tr class="click" data-fin="auditOpen"' + dattr('code', r.a.code) + '><td class="nw"><b>' + E(r.a.code) + '</b></td><td class="wide">' + E(r.a.name) + '</td><td>' + E(r.a.user || '') + '</td><td>' + E([r.a.office, r.a.location].filter(Boolean).join(' · ')) + '</td><td>' + (i ? chip(i.status, i.status === 'Có mặt' ? 'green' : ['Thiếu', 'Hỏng'].indexOf(i.status) >= 0 ? 'red' : 'amber') : '<span class="fin-muted">chưa kiểm</span>') + '</td><td>' + E((i && i.note) || '') + (i && i.foundAt ? ' <small>(thấy tại ' + E(i.foundAt) + ')</small>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div>' : empty('Không có tài sản trong phạm vi.'), '<div class="fin-row">' + (cur.status === 'Đang kiểm kê' && canW() ? btn('Kết thúc đợt', 'closeAudit', dattr('id', cur.id), 'ghost sm') : '') + btn('Xuất Excel', 'exportAudit', dattr('id', cur.id), 'ghost sm', 'download') + '</div>', 'mt');
    return h;
  }
  var scanStream = null, scanRAF = 0;
  function stopScan() { if (scanStream) { scanStream.getTracks().forEach(function (t) { t.stop(); }); scanStream = null; } cancelAnimationFrame(scanRAF); }
  function jsqr() { if (window.jsQR) return Promise.resolve(window.jsQR); return loadScript((server ? '/' : '') + 'assets/vendor/jsqr.min.js').then(function () { return window.jsQR; }); }
  function startScan() {
    var area = document.getElementById('fin_scan'); if (!area) return;
    jsqr().then(function () { return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); }).then(function (stream) {
      scanStream = stream; area.innerHTML = '<video class="fin-scanv" playsinline muted></video>' + btn('Tắt camera', 'scanStop', '', 'ghost sm');
      var v = area.querySelector('video'); v.srcObject = stream; v.play();
      var c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
      var tick = function () { if (!scanStream) return; if (v.readyState >= 2) { c.width = v.videoWidth; c.height = v.videoHeight; ctx.drawImage(v, 0, 0); var d = ctx.getImageData(0, 0, c.width, c.height), r = window.jsQR(d.data, c.width, c.height); if (r && r.data) { stopScan(); area.innerHTML = ''; auditOpen(r.data); return; } } scanRAF = requestAnimationFrame(tick); };
      tick();
    }).catch(function () { area.innerHTML = '<p class="fin-muted">Không mở được camera (cần HTTPS và cho phép camera). Dùng "Chụp / chọn ảnh tem QR" hoặc nhập mã.</p>'; });
  }
  function scanImage(file) {
    if (!file) return;
    jsqr().then(function () {
      var img = new Image(); img.onload = function () { var c = document.createElement('canvas'), s = Math.min(1, 1400 / Math.max(img.width, img.height)); c.width = img.width * s; c.height = img.height * s; var ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, c.width, c.height); var d = ctx.getImageData(0, 0, c.width, c.height), r = window.jsQR(d.data, c.width, c.height); if (r && r.data) auditOpen(r.data); else toast('Không đọc được QR trong ảnh, thử chụp gần hơn.'); };
      img.src = URL.createObjectURL(file);
    }).catch(function (e) { toast(e.message); });
  }
  function auditOpen(code) {
    code = String(code || '').trim().replace(/^GOKU-TS:/i, ''); if (!code) return;
    var a = (V.D.assets || []).filter(function (x) { return F.strip(x.code) === F.strip(code); })[0]; if (!a) return toast('Không tìm thấy tài sản mã ' + code);
    var cur = curAudit(); if (!cur || cur.status !== 'Đang kiểm kê' || !canW()) return viewAsset(a.id);
    var ex = (V.D.auditItems || []).filter(function (i) { return i.id === cur.id + '_' + a.id; })[0];
    G.modal('<div class="fin56 fin-modal"><div class="fin-mh"><h2>Kiểm ' + E(a.code) + '</h2><button class="fin-x" data-fin="close" aria-label="Đóng">' + I('x', 18) + '</button></div><p><b>' + E(a.name) + '</b><br><span class="fin-muted">' + E([a.user, a.dept, a.office, a.location].filter(Boolean).join(' · ')) + '</span></p>' +
      '<div class="fin-radios">' + F.AUDIT_STATUS.map(function (s) { return '<label><input type="radio" name="fin_au_st" value="' + E(s) + '"' + (((ex && ex.status) || 'Có mặt') === s ? ' checked' : '') + '> ' + E(s) + '</label>'; }).join('') + '</div>' +
      '<div class="fin-form">' + fld('Vị trí thực tế (nếu sai)', inp('fin_au_found', ex && ex.foundAt)) + fld('Tình trạng', inp('fin_au_cond', a.condition)) + fld('Ghi chú', inp('fin_au_note', ex && ex.note), 'full') + '</div>' +
      '<div class="fin-mf"><span class="sp"></span>' + btn('Huỷ', 'close', '', 'ghost') + btn('Lưu kết quả', 'saveAuditItem', dattr('id', a.id) + dattr('v', cur.id), 'primary') + '</div></div>');
  }

  // ---- Lịch sử
  function vLog() {
    if (!V.logs) { loadLogs(); return empty('Đang tải lịch sử…'); }
    var list = V.logs.logs || []; if (V.logEnt) list = list.filter(function (l) { return l.entity === V.logEnt; });
    return '<div class="fin-toolbar"><div class="fin-filters"><select class="field" data-finv="logEnt">' + opt(V.logs.entities || [], V.logEnt, 'Mọi đối tượng') + '</select><span class="fin-muted small">Ai tạo, sửa, xoá, phân quyền, đồng bộ phiếu thu – lịch sử từng tài sản xem trong hồ sơ tài sản.</span></div></div>' +
      (list.length ? '<div class="fin-tw"><table class="fin-t"><thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Thao tác</th><th>Đối tượng</th><th class="wide">Chi tiết</th></tr></thead><tbody>' + list.slice(0, 1500).map(function (l) { var t = new Date(l.at), ok = !isNaN(t); return '<tr><td class="nw">' + (ok ? E(t.toLocaleString('vi-VN', { hour12: false })) : E(l.at)) + '</td><td>' + E(l.by || '') + (l.legacy ? ' ' + chip('bản cũ', '') : '') + '</td><td>' + E(l.action) + '</td><td>' + E(l.entity) + '</td><td class="wide">' + E(l.summary) + '</td></tr>'; }).join('') + '</tbody></table></div>' : empty('Chưa có thao tác nào.'));
  }

  // ---- Cài đặt
  function vSettings() {
    var f = V.f.settings, tab = f.tab || 'acc', bod = isBod(), D = V.D, c = D.config;
    var h = '<div class="fin-toolbar"><div class="fin-seg">' + [['acc', 'Tài khoản quỹ'], ['receipt', 'Phiếu thu → Sổ'], ['cat', 'Danh mục'], ['perm', 'Phân quyền'], ['io', 'Nhập / xuất']].map(function (x) { return '<button type="button" class="' + (tab === x[0] ? 'on' : '') + '" data-fin="setTab"' + dattr('v', x[0]) + '>' + x[1] + '</button>'; }).join('') + '</div></div>';
    if (!bod && tab !== 'io' && tab !== 'perm') h += '<div class="fin-note">' + I('lock', 16) + '<div>Chỉ Ban giám đốc (BOD) sửa cài đặt. ' + (canW() ? 'Kế toán xem cấu hình, nhập Excel và xuất dữ liệu.' : 'Tài khoản đang ở mức Chỉ xem.') + (canMg() ? ' Phân quyền chỉnh ở tab "Phân quyền".' : '') + '</div></div>';
    var dis = bod ? '' : ' disabled';
    if (tab === 'acc') {
      h += card('Tài khoản quỹ', '<p class="fin-muted small">Mỗi tài khoản có số dư đầu kỳ tại một ngày. Số dư mọi thời điểm sau đó = số dư đầu kỳ + tiền vào − tiền ra từ ngày đó (giao dịch trước ngày đầu kỳ không tính vào số dư).</p><div class="fin-tw"><table class="fin-t"><thead><tr><th>Tên hiển thị</th><th>Loại</th><th>Ngân hàng / số TK</th><th class="n">Số dư đầu kỳ</th><th>Tại ngày</th><th class="n">Số dư hiện tại</th><th></th></tr></thead><tbody>' +
        D.accounts.map(function (a) { return '<tr><td><b>' + E(a.name) + '</b>' + (a.seeded ? ' ' + chip('tạo sẵn – cần nhập số dư', 'amber') : '') + '</td><td>' + (a.type === 'TM' ? 'Tiền mặt' : 'Ngân hàng') + '</td><td>' + E(a.bank || '') + '</td><td class="n">' + fmt(a.opening) + '</td><td class="nw">' + fmtD(a.openingDate) + '</td><td class="n"><b>' + fmt(a.balance) + '</b></td><td>' + (bod ? btn('Sửa', 'editAcc', dattr('id', a.id), 'ghost sm') : '') + '</td></tr>'; }).join('') + '</tbody></table></div>', bod ? btn('Thêm tài khoản', 'editAcc', '', 'primary sm', 'plus') : '');
    }
    if (tab === 'receipt') {
      var accs = D.accounts.map(function (a) { return [a.id, a.name]; }), mm = c.methodMap || {};
      h += card('Phiếu thu CRM → Sổ thu chi', '<p class="fin-muted small">Phiếu thu được Kế toán <b>xác nhận</b> tự ghi 1 dòng "Thu" (hạng mục bên dưới, đối tượng = khách hàng, số phiếu = mã phiếu thu, liên kết hợp đồng & Sales). Tài khoản nhận tiền chọn theo hình thức thanh toán. Sửa / huỷ phiếu thu → dòng sổ tự cập nhật / gỡ. Không trùng khi đồng bộ lại.</p><div class="fin-form">' +
        F.METHODS.map(function (m) { var v = mm[m] !== undefined ? mm[m] : F.methodAccount(c, D.accounts, m); return fld(m + ' →', '<select class="field" data-mm="' + E(m) + '"' + dis + '>' + opt([['skip', 'Không ghi sổ (không phát sinh tiền)']].concat(accs), v) + '</select>'); }).join('') +
        fld('Hạng mục thu từ phiếu thu', '<select class="field" id="fin_s_rcat"' + dis + '>' + opt(c.thuCats, c.receiptCategory) + '</select>') + fld('Phòng ban ghi nhận', '<select class="field" id="fin_s_rdept"' + dis + '>' + opt(c.depts, c.receiptDept, '–') + '</select>') + '</div>' +
        '<h4 class="fin-h4">Chi hoa hồng (Kế toán ghi nhận ở Phiếu thu & hoa hồng)</h4><div class="fin-form">' + fld('Tự ghi dòng "Chi" vào sổ', '<select class="field" id="fin_s_csync"' + dis + '>' + opt([['1', 'Có'], ['', 'Không']], c.syncCommission ? '1' : '') + '</select>') + fld('Hạng mục chi', '<select class="field" id="fin_s_ccat"' + dis + '>' + opt(c.chiCats, c.commissionCategory) + '</select>') + fld('Chi từ tài khoản', '<select class="field" id="fin_s_cacc"' + dis + '>' + opt(accs, c.commissionAccountId, '(theo hình thức Chuyển khoản)') + '</select>') + '</div>',
        '<div class="fin-row">' + (canW() ? btn('Đồng bộ lại toàn bộ', 'sync', '', 'ghost sm', 'refresh') : '') + (bod ? btn('Lưu', 'saveReceiptCfg', '', 'primary sm') : '') + '</div>');
    }
    if (tab === 'cat') {
      var box = function (k, t, hint, rows) { return card(t, '<p class="fin-muted small">' + E(hint) + '</p><textarea class="field fin-ta" id="fin_cfg_' + k + '" rows="' + rows + '"' + dis + '>' + E(c[k].join('\n')) + '</textarea>'); };
      h += '<div class="fin-grid2">' + box('chiCats', 'Hạng mục chi', 'Mỗi dòng một hạng mục, thứ tự này dùng cho báo cáo tháng.', 16) + '<div>' + box('thuCats', 'Hạng mục thu', 'Mỗi dòng một hạng mục.', 3) + box('depts', 'Phòng ban', 'Dùng cho phiếu chi, tài sản, báo cáo chi phí theo phòng ban.', 6) + box('offices', 'Văn phòng', '', 3) + box('assetGroups', 'Nhóm tài sản', '', 5) + card('Cảnh báo', fld('Cảnh báo bảo hành / license trước (ngày)', '<input class="field" type="number" id="fin_cfg_alert" min="1" max="365" value="' + E(c.alertDays) + '"' + dis + '>')) + '</div></div>' + (bod ? '<div class="fin-row end">' + btn('Lưu danh mục', 'saveCats', '', 'primary') + '</div>' : '');
    }
    if (tab === 'perm') {
      var gr = c.grants || [], mg = canMg(), pv = isPriv(), rl = c.roleLevels || F.ROLE_LEVEL_DEFAULT, meId = server ? String((G.user || {}).id) : '';
      var LV = function (allowFull) { return F.LEVEL_OPTS.filter(function (l) { return allowFull || l !== 'full'; }).map(function (l) { return [l, F.LEVEL_NAME[l]]; }); };
      var lvChip = function (l) { return chip(F.LEVEL_NAME[l] || l, l === 'full' ? 'blue' : l === 'write' ? 'green' : l === 'view' ? 'amber' : 'red'); };
      var roleRow = function (name, desc, cur, key, editable, dflt) {
        return '<tr><td><b>' + E(name) + '</b><small>' + E(desc) + '</small></td><td>' + (editable ? '<select class="field fin-lvsel" data-rolelv="' + key + '" aria-label="Mức quyền ' + E(name) + '">' + opt(LV(pv || cur === 'full'), cur) + '</select>' : lvChip(cur)) + '</td><td class="fin-muted small">' + (dflt ? 'Mặc định: ' + E(F.LEVEL_NAME[dflt]) + (editable && cur !== dflt ? ' · <a href="#" data-fin="roleReset" data-v="' + key + '">đặt lại</a>' : '') : 'Cố định') + '</td></tr>';
      };
      h += card('Mức quyền theo vai trò', '<div class="fin-tw"><table class="fin-t fin-perm-t"><thead><tr><th>Vai trò</th><th>Mức quyền</th><th></th></tr></thead><tbody>' +
          roleRow('Ban giám đốc (BOD)', 'Duyệt đề xuất chi, cài đặt quỹ / danh mục, phân quyền, xoá, nhập bản cũ. Không ai hạ được quyền BOD.', 'full', 'bod', false, '') +
          roleRow('Kế toán', 'Lập phiếu thu / chi, chuyển nội bộ, đồng bộ phiếu thu, tài sản, license, kiểm kê, nhập Excel.', rl.accountant, 'accountant', mg, F.ROLE_LEVEL_DEFAULT.accountant) +
          roleRow('Quản trị hệ thống (Admin)', 'Xem toàn bộ sổ, báo cáo, lịch sử; xuất Excel; quản lý phân quyền. Không ghi sổ / duyệt chi trừ khi BOD nâng mức.', rl.admin, 'admin', mg && pv, F.ROLE_LEVEL_DEFAULT.admin) +
          '<tr><td><b>Vai trò khác</b><small>Sales, Marketing, HCNS, Sản xuất…</small></td><td>' + lvChip('none') + '</td><td class="fin-muted small">Trừ khi được cấp riêng bên dưới</td></tr>' +
        '</tbody></table></div>' +
        '<div class="fin-perm fin-lvhelp"><div>' + chip('Chỉ xem', 'amber') + ' xem mọi tab, báo cáo, lịch sử, xuất Excel.</div><div>' + chip('Ghi', 'green') + ' + lập phiếu, tài sản, license, kiểm kê, nhập Excel (như Kế toán).</div><div>' + chip('Toàn quyền', 'blue') + ' như BOD (duyệt chi, cài đặt, phân quyền).</div></div>' +
        (mg ? (pv ? '' : '<p class="fin-muted small">Quản trị hệ thống đổi được mức của Kế toán và cấp quyền riêng (tối đa mức Ghi) cho tài khoản khác. Mức của Admin, mức Toàn quyền và quyền của tài khoản Admin chỉ BOD đổi.</p>') : '<p class="fin-muted small">Chỉ BOD và Quản trị hệ thống chỉnh phân quyền.</p>'));
      var locked = function (g) { return !pv && (g.role === 'admin' || g.level === 'full'); };
      h += card('Cấp quyền riêng theo tài khoản (' + gr.length + ')', '<p class="fin-muted small">Quyền riêng ưu tiên hơn mức của vai trò (vd cấp "Ghi" cho một Admin, hoặc "Không truy cập" cho một Kế toán).</p>' + (gr.length ? '<div class="fin-tw"><table class="fin-t"><thead><tr><th>Tài khoản</th><th>Vai trò CRM</th><th>Mức quyền</th><th>Cấp bởi</th><th></th></tr></thead><tbody>' + gr.map(function (g, i) { var ed = mg && !locked(g); return '<tr><td><b>' + E(g.name) + '</b><small>@' + E(g.username || '') + '</small></td><td>' + E(roleTitle(g.role)) + '</td><td>' + (ed ? '<select class="field fin-lvsel" data-grant="' + i + '" aria-label="Mức quyền ' + E(g.name) + '">' + opt(LV(pv), g.level) + '</select>' : lvChip(g.level)) + '</td><td>' + E(g.by || '') + (g.at ? '<small>' + fmtD(String(g.at).slice(0, 10)) + '</small>' : '') + '</td><td>' + (ed ? btn('Thu hồi', 'grantDel', dattr('v', i), 'danger sm') : '') + '</td></tr>'; }).join('') + '</tbody></table></div>' : empty('Chưa cấp quyền riêng cho ai.')) +
        (mg ? '<div class="fin-row wrap mt"><select class="field" id="fin_g_user" aria-label="Tài khoản">' + opt((D.users || []).filter(function (u) { return u.role !== 'bod' && (pv || (u.role !== 'admin' && String(u.id) !== meId)) && !gr.some(function (g) { return String(g.userId) === String(u.id); }); }).map(function (u) { return [u.id, u.name + ' · ' + roleTitle(u.role)]; }), '', '– Chọn tài khoản –') + '</select><select class="field" id="fin_g_level" aria-label="Mức quyền">' + opt(LV(pv), 'view') + '</select>' + btn('Cấp quyền', 'grantAdd', '', 'primary sm', 'shield') + '</div><p class="fin-muted small">Mọi thay đổi quyền được ghi vào Lịch sử. Modul luôn còn Ban giám đốc (BOD) toàn quyền.</p>' : ''), '', 'mt');
    }
    if (tab === 'io') {
      var res = V.imp;
      h += '<div class="fin-grid2">' + card('Nhập tài sản từ Excel', '<p class="fin-muted small">Giữ nguyên mã cũ; mã đã có được cập nhật các ô có dữ liệu (không tạo trùng); dòng không có mã được tự sinh mã. Cột: Mã tài sản, Tên tài sản, Loại, Nhóm, Model, Serial, Ngày mua, Văn phòng, Phòng ban, Người sử dụng, Vị trí, Trạng thái, Tình trạng, Bảo hành đến, Chứng từ, Giá mua, VAT, Nguyên giá, Ghi chú.</p>', '<div class="fin-row">' + btn('Tải file mẫu', 'tplAssets', '', 'ghost sm', 'download') + (canW() ? '<label class="fin-btn primary sm">' + I('upload', 16) + '<span>Chọn file Excel</span><input type="file" accept=".xlsx,.xls,.csv" hidden data-finfile="impAssets"></label>' : '') + '</div>') +
        card('Nhập sổ thu chi từ Excel', '<p class="fin-muted small">Cột: Ngày, Tài khoản (tên như tab Tài khoản quỹ), Loại (Thu / Chi / Nội bộ vào / Nội bộ ra / Cho mượn / Thu hồi), Hạng mục, Số tiền, Diễn giải, Đối tượng, Phòng ban, Văn phòng, Số phiếu. Dòng trùng hệt dòng đã có được bỏ qua.</p>', '<div class="fin-row">' + btn('Tải file mẫu', 'tplTxns', '', 'ghost sm', 'download') + (canW() ? '<label class="fin-btn primary sm">' + I('upload', 16) + '<span>Chọn file Excel</span><input type="file" accept=".xlsx,.xls,.csv" hidden data-finfile="impTxns"></label>' : '') + '</div>') + '</div>' +
        '<div class="fin-grid2">' + card('Nhập dữ liệu từ bản cũ (JSON)', '<p class="fin-muted small">Tệp JSON xuất từ trang "Goku – Tài chính & Tài sản nội bộ" bản cũ (khoá <code>goku-fin-local-v1</code>: config, accounts, txns, assets, licenses, proposals, audits, auditItems, logs…). Có xem trước số bản ghi; nhập lại không tạo trùng (bản ghi cùng mã bỏ qua). Phân vai HR / Trưởng phòng / Nhân viên của bản cũ không chuyển sang.</p>' + (bod ? '' : '<p class="fin-muted small">Chỉ BOD nhập dữ liệu bản cũ.</p>'), bod ? '<label class="fin-btn primary sm">' + I('upload', 16) + '<span>Chọn tệp JSON</span><input type="file" accept=".json,application/json" hidden data-finfile="impLegacy"></label>' : '') +
        card('Xuất dữ liệu', '<div class="fin-row wrap">' + btn('Danh sách tài sản', 'exportAssets', '', 'ghost sm', 'download') + btn('Toàn bộ sổ thu chi', 'exportLedgerAll', '', 'ghost sm', 'download') + btn('Phần mềm & license', 'exportLicenses', '', 'ghost sm', 'download') + btn('Sao lưu JSON (modul)', 'exportJson', '', 'ghost sm', 'download') + '</div>') + '</div>' +
        (res ? '<div class="mt" id="fin_impres">' + res + '</div>' : '');
    }
    return h;
  }
  function roleTitle(r) { return (G.roles && G.roles[r]) || ({ admin: 'Quản trị hệ thống', bod: 'Ban giám đốc', accountant: 'Kế toán', hr: 'Hành chính nhân sự', sales: 'Nhân viên Sales', sales_lead: 'Trưởng phòng KD', sales_director: 'Sales Director', project_admin: 'Admin hồ sơ dự án' })[r] || r || ''; }
  function editAcc(id) {
    var a = id ? V.D.accounts.filter(function (x) { return x.id === id; })[0] : { type: 'NH', openingDate: V.D.today.slice(0, 8) + '01', order: V.D.accounts.length + 1 }; if (!a) return;
    G.modal('<div class="fin56 fin-modal"><div class="fin-mh"><h2>' + (id ? 'Sửa tài khoản quỹ' : 'Thêm tài khoản quỹ') + '</h2><button class="fin-x" data-fin="close" aria-label="Đóng">' + I('x', 18) + '</button></div><div class="fin-form">' +
      fld('Tên hiển thị', inp('fin_ac_name', a.name, ' placeholder="VD: TK NH TCB 5555"')) + fld('Loại', '<select class="field" id="fin_ac_type">' + opt([['TM', 'Tiền mặt'], ['NH', 'Ngân hàng']], a.type) + '</select>') + fld('Ngân hàng / số TK', inp('fin_ac_bank', a.bank)) + fld('Thứ tự', inp('fin_ac_ord', a.order || 1, ' type="number"')) + fld('Số dư đầu kỳ', moneyInp('fin_ac_open', a.opening)) + fld('Tại ngày (đầu ngày)', '<input class="field" type="date" id="fin_ac_od" value="' + E(a.openingDate || '') + '">') +
      '</div><div class="fin-mf">' + (id ? btn('Xoá', 'delAcc', dattr('id', id), 'danger') : '') + '<span class="sp"></span>' + btn('Huỷ', 'close', '', 'ghost') + btn('Lưu', 'saveAcc', dattr('id', id || ''), 'primary') + '</div></div>');
  }

  // ---- nhập / xuất Excel
  var AMAP = { code: ['ma tai san', 'ma ts', 'ma', 'code'], name: ['ten tai san', 'ten ts', 'ten', 'ten thiet bi'], type: ['loai', 'loai tai san', 'phan loai'], group: ['nhom', 'nhom tai san', 'danh muc'], model: ['model', 'mau'], serial: ['serial', 'so serial', 's/n', 'sn', 'so seri'], purchaseDate: ['ngay mua', 'ngay mua sam', 'ngay nhap'], office: ['van phong', 'vp', 'chi nhanh'], dept: ['phong ban', 'bo phan', 'phong'], user: ['nguoi su dung', 'nguoi dung', 'nguoi quan ly', 'nhan vien'], location: ['vi tri', 'noi dat'], status: ['trang thai'], condition: ['tinh trang'], warrantyUntil: ['bao hanh den', 'han bao hanh', 'bao hanh'], docs: ['chung tu', 'so chung tu', 'hoa don'], price: ['gia mua', 'don gia', 'gia chua vat'], vat: ['vat', 'thue vat'], total: ['nguyen gia', 'thanh tien', 'gia tri'], note: ['ghi chu'] };
  var TMAP = { date: ['ngay'], account: ['tai khoan', 'tk'], kind: ['loai'], category: ['hang muc', 'khoan muc'], amount: ['so tien', 'gia tri'], desc: ['dien giai', 'noi dung'], party: ['doi tuong', 'khach hang', 'nguoi nhan'], dept: ['phong ban'], office: ['van phong', 'vp'], ref: ['so phieu'] };
  function toDateStr(v) { if (v === '' || v == null) return ''; if (v instanceof Date) return new Date(v - v.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10); var s = String(v).trim(), m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/); if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0'); return ''; }
  function readSheet(file) { return xlsxLib().then(function (X) { return file.arrayBuffer().then(function (buf) { var wb = X.read(buf, { type: 'array', cellDates: true }); return X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true }); }); }); }
  function mapRows(rows, MAP) {
    var hi = -1, idx = {};
    for (var i = 0; i < Math.min(15, rows.length); i++) { var m = {}; rows[i].forEach(function (h, j) { var s = F.strip(h); Object.keys(MAP).forEach(function (k) { if (m[k] === undefined && MAP[k].indexOf(s) >= 0) m[k] = j; }); }); if (Object.keys(m).length >= 2) { hi = i; idx = m; break; } }
    if (hi < 0) return null;
    return rows.slice(hi + 1).filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); }).map(function (r) { var o = {}; Object.keys(idx).forEach(function (k) { o[k] = r[idx[k]]; }); ['purchaseDate', 'warrantyUntil', 'date'].forEach(function (k) { if (o[k] !== undefined) o[k] = toDateStr(o[k]); }); return o; });
  }
  function impFile(file, what) {
    if (!file) return;
    if (what === 'impLegacy') {
      file.text().then(function (txt) {
        var data; try { data = JSON.parse(txt); } catch (e) { return toast('Tệp không phải JSON hợp lệ.'); }
        if (data && data['goku-fin-local-v1'] && typeof data['goku-fin-local-v1'] === 'object') data = data['goku-fin-local-v1'];
        V.legacy = { data: data, name: file.name };
        act('importLegacy', { data: data, dryRun: true, fileName: file.name }).then(function (r) {
          var keys = [['accounts', 'Tài khoản quỹ'], ['txns', 'Giao dịch'], ['assets', 'Tài sản'], ['licenses', 'License'], ['proposals', 'Đề xuất'], ['audits', 'Đợt kiểm kê'], ['auditItems', 'Kết quả kiểm kê'], ['logs', 'Lịch sử']];
          V.imp = card('Xem trước: ' + file.name, '<div class="fin-tw"><table class="fin-t"><thead><tr><th>Dữ liệu</th><th class="n">Trong tệp</th><th class="n">Sẽ thêm</th><th class="n">Đã có (bỏ qua)</th><th class="n">Không hợp lệ</th></tr></thead><tbody>' + keys.map(function (k) { var x = r[k[0]] || {}; return '<tr><td>' + k[1] + '</td><td class="n">' + (x.total || 0) + '</td><td class="n pos"><b>' + (x.created || 0) + '</b></td><td class="n">' + (x.exists || 0) + '</td><td class="n neg">' + (x.invalid || 0) + '</td></tr>'; }).join('') + '</tbody></table></div><p class="fin-muted small">Danh mục mới sẽ thêm: ' + (r.categoriesAdded || 0) + '. Dòng phiếu thu từ CRM không nằm trong tệp cũ (tự đồng bộ).</p>', '<div class="fin-row">' + btn('Bỏ qua', 'impCancel', '', 'ghost sm') + (r.totalCreated ? btn('Nhập ' + r.totalCreated + ' bản ghi', 'impLegacyGo', '', 'primary sm') : '') + '</div>');
          paint();
        }).catch(function () {});
      });
      return;
    }
    readSheet(file).then(function (rows) {
      var parsed = mapRows(rows, what === 'impAssets' ? AMAP : TMAP);
      if (!parsed) { V.imp = '<div class="fin-alert">' + I('alert', 16) + '<span>Không tìm thấy dòng tiêu đề. Đặt tên cột như file mẫu.</span></div>'; paint(); return; }
      V.pending = { what: what, rows: parsed, name: file.name };
      var head = what === 'impAssets' ? ['Mã', 'Tên', 'Loại', 'Phòng ban', 'Người dùng', 'Ngày mua', 'Nguyên giá'] : ['Ngày', 'Tài khoản', 'Loại', 'Hạng mục', 'Số tiền', 'Diễn giải'];
      var cells = function (r) { return what === 'impAssets' ? [r.code || '(tự sinh)', r.name, r.type, r.dept, r.user, fmtD(r.purchaseDate), r.total || r.price ? fmt(num(r.total) || num(r.price) + num(r.vat)) : ''] : [fmtD(r.date), r.account, r.kind, r.category, fmt(num(r.amount)), r.desc]; };
      V.imp = card('Xem trước: ' + parsed.length + ' dòng · ' + file.name, '<div class="fin-tw" style="max-height:320px"><table class="fin-t"><thead><tr>' + head.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + parsed.slice(0, 60).map(function (r) { return '<tr>' + cells(r).map(function (x) { return '<td>' + E(x == null ? '' : x) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' + (parsed.length > 60 ? '<p class="fin-muted small">… và ' + (parsed.length - 60) + ' dòng nữa.</p>' : ''), '<div class="fin-row">' + btn('Bỏ qua', 'impCancel', '', 'ghost sm') + btn('Nhập ' + parsed.length + ' dòng', 'impGo', '', 'primary sm') + '</div>');
      paint();
    }).catch(function (e) { toast('Không đọc được file: ' + e.message); });
  }
  var LEDGER_HEAD = ['Ngày', 'Số phiếu', 'Tài khoản', 'Loại', 'Hạng mục', 'Tiền vào', 'Tiền ra', 'Diễn giải', 'Đối tượng', 'Phòng ban', 'Văn phòng', 'Nguồn', 'Hợp đồng', 'Sales', 'Trạng thái'];
  function ledgerLine(t) { var sg = F.SIGN[t.kind]; return [t.date, t.ref || '', accName(t.accountId), F.KIND_SHORT[t.kind] || t.kind, t.category || '', sg > 0 ? +t.amount : '', sg < 0 ? +t.amount : '', t.desc || '', t.party || '', t.dept || '', t.office || '', t.source === 'receipt' ? 'Phiếu thu ' + (t.receiptCode || '') : t.source === 'commission' ? 'Chi hoa hồng' : t.transferId ? 'Chuyển nội bộ' : '', t.contractCode || '', t.sales || '', t.status === 'void' ? 'Đã gỡ: ' + (t.voidReason || '') : '']; }
  /** all = toàn bộ sổ (tab Nhập / xuất); không thì đúng bộ lọc đang xem ở tab Sổ thu chi */
  function exportLedger(all) {
    var m = V.f.ledger.month || V.D.today.slice(0, 7);
    var list = (all ? V.D.txns.filter(function (t) { return t.status !== 'void'; }) : ledgerRows()).slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)) || String(a.ref || '').localeCompare(String(b.ref || '')); });
    var tin = 0, tout = 0; list.forEach(function (t) { if (t.status === 'void') return; if (F.SIGN[t.kind] > 0) tin += +t.amount || 0; else tout += +t.amount || 0; });
    var rows = [LEDGER_HEAD].concat(list.map(ledgerLine), [['Cộng', list.length + ' dòng', '', '', '', tin, tout]]);
    var tag = all || m === 'all' ? 'TatCa' : 'T' + m.slice(5) + '-' + m.slice(0, 4);
    xlsx([{ name: 'Sổ thu chi', rows: rows, money: [5, 6], head: [0, rows.length - 1] }], 'Goku_SoThuChi_' + tag + '_' + V.D.today + '.xlsx', { entity: 'Sổ thu chi', summary: (all ? 'Toàn bộ sổ' : 'Sổ thu chi theo bộ lọc') + ': ' + list.length + ' dòng' }).catch(function () {});
  }
  function exportReport() {
    var f = V.f.report, tab = f.tab || 'month';
    if (tab === 'month') {
      var m = f.month || V.D.today.slice(0, 7), R = F.monthReport(V.D.accounts, V.D.txns, V.D.config, m);
      var rows = [['Tháng ' + m.slice(5) + '/' + m.slice(0, 4)].concat(R.accs.map(function (a) { return a.name; }), ['Cộng']), ['Dư quỹ đầu tháng'].concat(R.open, [R.totalOpen])].concat(R.rows.map(function (r) { return [(r.cls === 'it' ? '   ' : '') + r.l].concat(r.v, [sum(r.v)]); }), [['Dư quỹ cuối tháng'].concat(R.close, [R.totalClose]), [], ['DOANH THU', R.p.thu], ['CHI PHÍ', R.p.chi], ['LỢI NHUẬN RÒNG', R.p.profit], ['Tiền mặt', R.cashClose], ['Ngân hàng', R.bankClose]]);
      return xlsx([{ name: 'Báo cáo T' + m.slice(5) + '-' + m.slice(0, 4), rows: rows, money: 'all', head: [0] }], 'Goku_BaoCaoThang_T' + m.slice(5) + '-' + m.slice(0, 4) + '_' + V.D.today + '.xlsx', { entity: 'Báo cáo', summary: 'Báo cáo tháng ' + m.slice(5) + '/' + m.slice(0, 4) }).catch(function () {});
    }
    var y = f.year || V.D.today.slice(0, 4);
    if (tab === 'dept') {
      var mode = f.dmode || 'month', mm = f.month || V.D.today.slice(0, 7), P = mode === 'month' ? F.periodOf('month', mm) : F.periodOf('year', y);
      var dsh = F.archiveSheets(V.D, P, [], {}).filter(function (s) { return s.name === 'CP phòng ban'; });
      return xlsx(dsh, 'Goku_ChiPhiPhongBan_' + P.tag + '_' + V.D.today + '.xlsx', { entity: 'Báo cáo', summary: 'Chi phí theo phòng ban ' + P.label }).catch(function () {});
    }
    var ysh = F.archiveSheets(V.D, F.periodOf('year', y), [], {}).filter(function (s) { return s.name === 'BC quý-năm'; });
    xlsx(ysh, 'Goku_BaoCaoNam_' + y + '_' + V.D.today + '.xlsx', { entity: 'Báo cáo', summary: 'Báo cáo quý / năm ' + y }).catch(function () {});
  }
  function oneSheet(name) { return F.archiveSheets(V.D, F.periodOf('all', '', V.D.today, V.D.txns, V.D.accounts), [], {}).filter(function (s) { return s.name === name; }); }
  function exportAssets() { xlsx(oneSheet('Tài sản'), 'Goku_TaiSan_' + V.D.today + '.xlsx', { entity: 'Tài sản', summary: 'Danh sách tài sản: ' + (V.D.assets || []).length + ' dòng' }).catch(function () {}); }
  function exportLicenses() { xlsx(oneSheet('License'), 'Goku_License_' + V.D.today + '.xlsx', { entity: 'License', summary: 'Phần mềm & license: ' + (V.D.licenses || []).length + ' dòng' }).catch(function () {}); }
  function exportAudit(id) { var cur = (V.D.audits || []).filter(function (a) { return a.id === id; })[0] || {}, items = (V.D.auditItems || []).filter(function (i) { return i.auditId === id; }); xlsx([{ name: 'Kiểm kê', rows: [['Mã', 'Tên', 'Người dùng', 'Phòng ban', 'VP', 'Vị trí', 'Kết quả', 'Thấy tại', 'Ghi chú', 'Người kiểm', 'Thời điểm']].concat(items.map(function (i) { var a = assetOf(i.assetId) || {}; return [a.code, a.name, a.user, a.dept, a.office, a.location, i.status, i.foundAt || '', i.note || '', i.by || '', String(i.at || '').slice(0, 16).replace('T', ' ')]; })), money: [], head: [0] }], 'Goku_KiemKe_' + (cur.start || V.D.today) + '.xlsx', { entity: 'Kiểm kê', summary: (cur.name || 'Đợt kiểm kê') + ': ' + items.length + ' dòng' }).catch(function () {}); }

  // ---- V5.7: Xuất Excel lưu trữ (1 workbook nhiều sheet)
  var ARCH_SHEETS = 'Tổng hợp · Sổ thu chi · Báo cáo tháng (sổ theo tài khoản) · Báo cáo quý – năm · Chi phí theo phòng ban · Tiền về & dự kiến · Phiếu thu đã ghi sổ · Đề xuất chi · Tài sản · License · Kiểm kê · Lịch sử';
  function periodValues(kind) {
    var t = V.D.today, y = +t.slice(0, 4), out = [], i;
    var ys = Array.from(new Set([String(y)].concat(V.D.txns.map(function (x) { return String(x.date).slice(0, 4); })))).filter(function (x) { return /^\d{4}$/.test(x); }).sort().reverse();
    if (kind === 'month') { for (i = 0; i < 36; i++) { var m = F.addMonths(t.slice(0, 7), -i); out.push([m, 'Tháng ' + m.slice(5) + '/' + m.slice(0, 4)]); } }
    else if (kind === 'quarter') { ys.forEach(function (yy) { for (var q = 4; q >= 1; q--) { if (yy + '-' + String(q * 3 - 2).padStart(2, '0') <= t.slice(0, 7)) out.push([yy + '-Q' + q, 'Quý ' + q + '/' + yy]); } }); }
    else if (kind === 'year') ys.forEach(function (yy) { out.push([yy, 'Năm ' + yy]); });
    return out;
  }
  function archiveDlg() {
    var a = V.arch = V.arch || { kind: 'month', value: V.D.today.slice(0, 7) };
    var vals = periodValues(a.kind); if (a.kind !== 'all' && !vals.some(function (v) { return v[0] === a.value; })) a.value = (vals[0] || [''])[0];
    G.modal('<div class="fin56 fin-modal fin-arch"><div class="fin-mh"><h2>Xuất Excel lưu trữ</h2><button class="fin-x" data-fin="close" aria-label="Đóng">' + I('x', 18) + '</button></div>' +
      '<p class="fin-muted">Một tệp Excel gồm các sheet: ' + E(ARCH_SHEETS) + '. Số tiền là số (định dạng #,##0) để cộng / lọc trong Excel. Tài sản, license, kiểm kê, tiền về lấy hiện trạng tại ngày xuất.</p>' +
      '<div class="fin-form">' + fld('Kỳ', '<select class="field" id="fin_ar_kind" data-finarch="kind">' + opt([['month', 'Tháng'], ['quarter', 'Quý'], ['year', 'Năm'], ['all', 'Tất cả dữ liệu']], a.kind) + '</select>') +
      (a.kind === 'all' ? fld('Phạm vi', '<input class="field" disabled value="Toàn bộ sổ từ ngày đầu tiên đến nay">') : fld(a.kind === 'month' ? 'Tháng' : a.kind === 'quarter' ? 'Quý' : 'Năm', '<select class="field" id="fin_ar_val" data-finarch="value">' + opt(vals, a.value) + '</select>')) + '</div>' +
      '<p class="fin-muted small" id="fin_ar_name">Tệp: <b>' + E(F.archiveFileName(archPeriod(), V.D.today)) + '</b> · Lần xuất được ghi vào Lịch sử.</p>' +
      '<div class="fin-mf"><span class="sp"></span>' + btn('Huỷ', 'close', '', 'ghost') + btn('Xuất Excel', 'archiveGo', '', 'primary', 'download') + '</div></div>');
  }
  function archPeriod() { var a = V.arch || { kind: 'all' }; return F.periodOf(a.kind, a.value, V.D.today, V.D.txns, V.D.accounts); }
  function archiveGo(el) {
    var P = archPeriod(), name = F.archiveFileName(P, V.D.today);
    if (el) { el.disabled = true; el.querySelector('span').textContent = 'Đang tạo tệp…'; }
    var logsP = server ? G.api('/api/finance/logs?limit=50000&from=' + encodeURIComponent(F.addDays(P.from, -1) + 'T00:00:00') + '&to=' + encodeURIComponent(F.addDays(P.to, 1) + 'T23:59:59')).then(function (r) { return r.ok ? r.data.logs : []; })
      : Promise.resolve((demoLoad().logs || []).slice());
    return logsP.then(function (logs) {
      var sh = F.archiveSheets(V.D, P, logs, { by: meName() || (G.user && G.user.name) || '', at: new Date().toLocaleString('vi-VN', { hour12: false }) });
      return xlsx(sh, name, { entity: 'Lưu trữ', summary: 'Xuất Excel lưu trữ ' + P.label + ' (' + sh.length + ' sheet, ' + (sh[1].rows.length - 2) + ' giao dịch)' });
    }).then(function () { G.closeModal(); toast('Đã xuất ' + name + '.'); }).catch(function (e) { if (el) { el.disabled = false; el.querySelector('span').textContent = 'Xuất Excel'; } console.error(e); });
  }

  // ================================================================== vẽ trang
  function header() {
    var lv = levelOf(), badge = { proposals: pendingProps().length, licenses: licDue().length, inflow: V.D ? V.D.inflow.overdue.count : 0, debt: V.D && V.D.inflow.debt ? V.D.inflow.debt.invoice.length : 0 };
    return '<div class="fin-head"><div class="fin-title"><span class="fin-logo">' + I('wallet', 22) + '</span><div><h1>Tài chính & Tài sản</h1><p>Sổ thu chi · tiền về từ phiếu thu · báo cáo · tài sản nội bộ</p></div></div><div class="fin-head-r">' + (lv ? chip(F.LEVEL_LABEL[lv], lv === 'full' ? 'blue' : lv === 'write' ? 'green' : '') : '') + (server ? '' : chip('Bản xem thử – dữ liệu mẫu trên trình duyệt', 'amber')) + (V.D ? '<button type="button" class="fin-btn primary sm fin-archbtn" data-fin="archive" title="Một tệp Excel nhiều sheet: sổ thu chi, báo cáo, tiền về, đề xuất chi, tài sản, license, kiểm kê, lịch sử">' + I('download', 16) + '<span>Xuất Excel lưu trữ</span></button>' : '') + '<button type="button" class="fin-btn ghost sm" data-fin="reload" title="Tải lại">' + I('refresh', 16) + '</button></div></div>' +
      '<nav class="fin-tabs" data-keep-scroll="tabs">' + TABS.map(function (t) { var b = badge[t[0]]; return '<button type="button" class="' + (V.tab === t[0] ? 'on' : '') + '" data-fin="tab"' + dattr('v', t[0]) + '>' + E(t[1]) + (b ? '<em>' + b + '</em>' : '') + '</button>'; }).join('') + '</nav>';
  }
  function view() {
    if (V.access === false) return '<div class="fin-denied">' + I('lock', 40) + '<h2>Không có quyền truy cập</h2><p>Modul Tài chính & Tài sản chỉ dành cho Ban giám đốc (BOD), Kế toán và Quản trị hệ thống (hoặc tài khoản được cấp quyền). Liên hệ BOD nếu cần được cấp quyền.</p></div>';
    if (!V.D) return '<div class="fin-empty">' + (V.err ? E(V.err) : 'Đang tải dữ liệu tài chính…') + '</div>';
    var f = { dash: vDash, ledger: vLedger, inflow: vInflow, debt: vDebt, report: vReport, proposals: vProposals, assets: vAssets, licenses: vLicenses, audit: vAudit, log: vLog, settings: vSettings }[V.tab] || vDash;
    var body; try { body = f(); } catch (e) { console.error('[V5.6 tài chính]', e); body = '<div class="fin-alert">' + E('Lỗi hiển thị: ' + e.message) + '</div>'; }
    return header() + (V.err ? '<div class="fin-alert">' + I('alert', 16) + '<span>' + E(V.err) + '</span></div>' : '') + '<div class="fin-body">' + body + '</div>';
  }
  function paint() {
    if (curPage() !== PAGE) return;
    var main = document.querySelector('main .content'); if (!main) return;
    var ae = document.activeElement, keep = ae && main.contains(ae) && ae.getAttribute && ae.getAttribute('data-finv'), pos = keep && ae.selectionStart;
    var ks = {}; main.querySelectorAll('[data-keep-scroll]').forEach(function (el) { ks[el.getAttribute('data-keep-scroll')] = [el.scrollLeft, el.scrollTop]; });
    main.classList.add('fin56-content');
    main.innerHTML = '<div class="fin56">' + view() + '</div>';
    main.querySelectorAll('[data-keep-scroll]').forEach(function (el) { var k = ks[el.getAttribute('data-keep-scroll')]; if (k) { el.scrollLeft = k[0]; el.scrollTop = k[1]; } });
    var on = main.querySelector('.fin-tabs button.on'); if (on && !ks.tabs) { try { on.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {} }
    if (keep) { var el = main.querySelector('[data-finv="' + keep + '"]'); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) {} } }
  }
  function setTab(t) { V.tab = t; try { localStorage.setItem('goku-fin56-tab', t); } catch (e) {} if (t === 'log') V.logs = null; paint(); var m = document.querySelector('main .content'); if (m) m.scrollTop = 0; }

  // ------------------------------------------------------------------ thao tác (uỷ quyền sự kiện)
  function openCrm(type, id) { stopScan(); G.closeModal(); if (typeof window.v35Link === 'function') window.v35Link(type, id); else if (type === 'contract' && window.g32OpenContract) window.g32OpenContract(id); else if (type === 'receipt' && window.g32OpenReceipt) { page = 'receipts'; window.g32OpenReceipt(id); } }
  function grantsNow() { return (V.D.config.grants || []).map(function (g) { return { userId: g.userId, level: g.level }; }); }
  var A = {
    tab: function (el) { setTab(el.getAttribute('data-v')); },
    reload: function () { load(); },
    close: function () { stopScan(); G.closeModal(); },
    goInflow: function () { setTab('inflow'); }, goDebt: function () { setTab('debt'); }, goProposals: function () { setTab('proposals'); }, goLicenses: function () { setTab('licenses'); },
    goSettings: function () { V.f.settings.tab = 'acc'; setTab('settings'); },
    assetFlag: function (el) { V.f.assets = { flag: el.getAttribute('data-flag') }; setTab('assets'); },
    assetClear: function () { V.f.assets = {}; paint(); },
    ledgerAcc: function (el) { var id = el.getAttribute('data-id'); V.f.ledger.acc = V.f.ledger.acc === id ? '' : id; paint(); },
    openReceipt: function (el) { openCrm('receipt', el.getAttribute('data-id')); },
    openContract: function (el) { openCrm('contract', el.getAttribute('data-id')); },
    newTxn: function () { editTxn(); }, editTxn: function (el) { editTxn(el.getAttribute('data-id')); }, saveTxn: function (el) { saveTxn(el.getAttribute('data-id')); },
    delTxn: function (el) { var id = el.getAttribute('data-id'); G.ask('Xoá giao dịch này? Thao tác được ghi lịch sử.', { ok: 'Xoá', danger: true }).then(function (y) { if (y) act('delTxn', { id: id }, 'Đã xoá giao dịch.').catch(function () {}); }); },
    transfer: function () { transferDlg(); },
    saveTransfer: function () { var b = { date: fv('fin_tr_date'), from: fv('fin_tr_from'), to: fv('fin_tr_to'), amount: num(fv('fin_tr_amt')), desc: fv('fin_tr_desc') }; if (!(b.amount > 0) || b.from === b.to) return toast('Chọn hai tài khoản khác nhau và nhập số tiền.'); act('transfer', b, 'Đã ghi chuyển nội bộ.').then(function () { G.closeModal(); }).catch(function () {}); },
    sync: function () { var p = server ? G.api('/api/finance/sync', { method: 'POST' }).then(function (r) { if (!r.ok) throw new Error((r.data && r.data.error) || 'Không đồng bộ được.'); return r.data.result; }) : Promise.resolve(F.run(demoStore(), 'syncReceipts', { manual: true }, demoUser(), 'full', demoCtx())).then(function (x) { demoSave(); return x; }); p.then(function (x) { toast('Đồng bộ phiếu thu: thêm ' + x.created + ', cập nhật ' + x.updated + ', gỡ ' + x.voided + (x.restored ? ', ghi lại ' + x.restored : '') + (x.noAccount ? ' · ' + x.noAccount + ' phiếu chưa có tài khoản quỹ' : '') + '.'); load(true); }).catch(function (e) { toast(e.message); }); },
    exportLedger: function () { exportLedger(false); }, exportLedgerAll: function () { exportLedger(true); },
    repTab: function (el) { V.f.report.tab = el.getAttribute('data-v'); paint(); }, repMonth: function (el) { V.f.report.tab = 'month'; V.f.report.month = el.getAttribute('data-v'); paint(); },
    exportReport: exportReport, print: function () { window.print(); },
    archive: function () { archiveDlg(); }, archiveGo: function (el) { archiveGo(el); },
    newProposal: function () { editProposal(); }, editProposal: function (el) { editProposal(el.getAttribute('data-id')); },
    pAdd: function () { V.pitems.push({ name: '', kind: 'CCDC', qty: 1, price: 0, vat: 10 }); drawItems(); }, pDel: function (el) { V.pitems.splice(+el.getAttribute('data-v'), 1); drawItems(); },
    saveProposal: function (el) { var id = el.getAttribute('data-id'), items = V.pitems.filter(function (i) { return String(i.name || '').trim(); }); if (!items.length) return toast('Thêm ít nhất một mặt hàng.'); act('saveProposal', { id: id, title: fv('fin_p_title'), date: fv('fin_p_date'), requester: fv('fin_p_req'), dept: fv('fin_p_dept'), office: fv('fin_p_off'), note: fv('fin_p_note'), items: items }, function (o) { return 'Đã lưu đề xuất ' + (o.no || '') + '.'; }).then(function () { G.closeModal(); }).catch(function () {}); },
    decide: function (el) { var id = el.getAttribute('data-id'), v = el.getAttribute('data-v'); G.ask(v === 'approve' ? 'Duyệt đề xuất này?' : 'Từ chối đề xuất này?', { ok: v === 'approve' ? 'Duyệt' : 'Từ chối', danger: v !== 'approve', input: '', placeholder: 'Ghi chú (không bắt buộc)' }).then(function (note) { if (note === null || note === false) return; act('decideProposal', { id: id, decision: v, note: note || '' }, v === 'approve' ? 'Đã duyệt.' : 'Đã từ chối.').catch(function () {}); }); },
    payProposal: function (el) { payDlg(el.getAttribute('data-id')); },
    doPay: function (el) { act('payProposal', { id: el.getAttribute('data-id'), date: fv('fin_pp_date'), accountId: fv('fin_pp_acc'), category: fv('fin_pp_cat'), amount: num(fv('fin_pp_amt')), supplier: fv('fin_pp_sup'), invoiceNo: fv('fin_pp_inv') }, function (o) { return 'Đã lập phiếu chi ' + o.ref + '.'; }).then(function () { G.closeModal(); }).catch(function () {}); },
    receiveProposal: function (el) { var id = el.getAttribute('data-id'), p = V.D.proposals.filter(function (x) { return x.id === id; })[0], n = sum((p.items || []).filter(function (i) { return i.kind !== 'CP'; }), function (i) { return +i.qty || 1; }); G.ask('Tạo ' + n + ' tài sản / CCDC từ đề xuất ' + p.no + '? Mỗi đơn vị có mã và QR riêng.', { ok: 'Ghi nhận' }).then(function (y) { if (y) act('receiveProposal', { id: id }, function (o) { return 'Đã tạo ' + o.codes.length + ' tài sản.'; }).then(function () { G.closeModal(); }).catch(function () {}); }); },
    delProposal: function (el) { var id = el.getAttribute('data-id'); G.ask('Xoá đề xuất?', { ok: 'Xoá', danger: true }).then(function (y) { if (y) act('delProposal', { id: id }, 'Đã xoá.').then(function () { G.closeModal(); }).catch(function () {}); }); },
    newAsset: function () { editAsset(); }, editAsset: function (el) { editAsset(el.getAttribute('data-id')); }, viewAsset: function (el) { viewAsset(el.getAttribute('data-id')); },
    saveAsset: function (el) { var id = el.getAttribute('data-id'); if (!fv('fin_a_name')) return toast('Nhập tên tài sản.'); var b = { id: id, code: fv('fin_a_code'), name: fv('fin_a_name'), type: fv('fin_a_type'), group: fv('fin_a_group'), model: fv('fin_a_model'), serial: fv('fin_a_serial'), purchaseDate: fv('fin_a_pd'), warrantyUntil: fv('fin_a_war'), office: fv('fin_a_off'), dept: fv('fin_a_dept'), user: fv('fin_a_user'), userId: personId(fv('fin_a_user')), location: fv('fin_a_loc'), status: fv('fin_a_st'), condition: fv('fin_a_cond'), docs: fv('fin_a_docs'), price: num(fv('fin_a_price')), vat: num(fv('fin_a_vat')), depMonths: fv('fin_a_dep') || 0, supplier: fv('fin_a_sup'), invoiceNo: fv('fin_a_inv'), note: fv('fin_a_note') }; act('saveAsset', b, function (o) { return 'Đã lưu ' + o.code + '.'; }).then(function (o) { viewAsset(o.id); }).catch(function () {}); },
    delAsset: function (el) { var id = el.getAttribute('data-id'); G.ask('Xoá hẳn tài sản? Nên dùng "Thanh lý" để giữ lịch sử.', { ok: 'Xoá hẳn', danger: true }).then(function (y) { if (y) act('delAsset', { id: id }, 'Đã xoá.').then(function () { G.closeModal(); }).catch(function () {}); }); },
    lifecycle: function (el) { lifecycleDlg(el.getAttribute('data-id')); },
    doLifecycle: function (el) { var id = el.getAttribute('data-id'), k = el.getAttribute('data-v'), L0 = F.LC[k]; if (L0[2] && !fv('fin_lc_user')) return toast('Nhập người nhận.'); act('lifecycle', { id: id, act: k, user: fv('fin_lc_user'), userId: personId(fv('fin_lc_user')), dept: fv('fin_lc_dept'), office: fv('fin_lc_off'), location: fv('fin_lc_loc'), date: fv('fin_lc_date'), note: fv('fin_lc_note'), value: num(fv('fin_lc_val')) }, L0[0] + ' xong.').then(function () { viewAsset(id); }).catch(function () {}); },
    printLabels: function () { var f = V.f.assets; printLabels((V.D.assets || []).filter(function (a) { return a.status !== 'Đã thanh lý' && (!f.dept || a.dept === f.dept) && (!f.office || a.office === f.office) && (!f.type || a.type === f.type); }).sort(function (a, b) { return String(a.code).localeCompare(String(b.code)); })); },
    printOne: function (el) { var a = assetOf(el.getAttribute('data-id')); if (a) printLabels([a]); },
    exportAssets: exportAssets, exportLicenses: exportLicenses, exportAudit: function (el) { exportAudit(el.getAttribute('data-id')); },
    newLicense: function () { editLicense(); }, editLicense: function (el) { editLicense(el.getAttribute('data-id')); },
    saveLicense: function (el) { if (!fv('fin_l_name')) return toast('Nhập tên.'); act('saveLicense', { id: el.getAttribute('data-id'), name: fv('fin_l_name'), type: fv('fin_l_type'), vendor: fv('fin_l_vendor'), account: fv('fin_l_acc'), owner: fv('fin_l_owner'), dept: fv('fin_l_dept'), seats: fv('fin_l_seats'), start: fv('fin_l_start'), expiry: fv('fin_l_exp'), cycle: fv('fin_l_cycle'), auto: !!fv('fin_l_auto'), status: fv('fin_l_st'), cost: num(fv('fin_l_cost')), note: fv('fin_l_note') }, 'Đã lưu.').then(function () { G.closeModal(); }).catch(function () {}); },
    renewLicense: function (el) { var b = { id: el.getAttribute('data-id') }; if (fv('fin_l_pay')) { b.payAccountId = fv('fin_l_payacc'); b.payAmount = num(fv('fin_l_cost')); } act('renewLicense', b, function (o) { return 'Đã gia hạn đến ' + fmtD(o.expiry) + (o.ref ? ' · phiếu chi ' + o.ref : '') + '.'; }).then(function () { G.closeModal(); }).catch(function () {}); },
    delLicense: function (el) { var id = el.getAttribute('data-id'); G.ask('Xoá mục này?', { ok: 'Xoá', danger: true }).then(function (y) { if (y) act('delLicense', { id: id }, 'Đã xoá.').then(function () { G.closeModal(); }).catch(function () {}); }); },
    newAudit: function () { var c = V.D.config; G.modal('<div class="fin56 fin-modal"><div class="fin-mh"><h2>Mở đợt kiểm kê</h2><button class="fin-x" data-fin="close" aria-label="Đóng">' + I('x', 18) + '</button></div><div class="fin-form">' + fld('Tên đợt', inp('fin_au_name', 'Kiểm kê ' + V.D.today.slice(5, 7) + '/' + V.D.today.slice(0, 4)), 'full') + fld('Văn phòng', '<select class="field" id="fin_au_off">' + opt(c.offices, '', 'Tất cả') + '</select>') + fld('Phòng ban', '<select class="field" id="fin_au_dept">' + opt(c.depts, '', 'Tất cả') + '</select>') + '</div><div class="fin-mf"><span class="sp"></span>' + btn('Huỷ', 'close', '', 'ghost') + btn('Mở đợt', 'createAudit', '', 'primary') + '</div></div>'); },
    createAudit: function () { act('createAudit', { name: fv('fin_au_name'), office: fv('fin_au_off'), dept: fv('fin_au_dept') }, 'Đã mở đợt kiểm kê.').then(function (o) { V.f.audit.id = o.id; G.closeModal(); paint(); }).catch(function () {}); },
    closeAudit: function (el) { var id = el.getAttribute('data-id'); G.ask('Kết thúc đợt? Tài sản chưa quét sẽ được ghi "Thiếu".', { ok: 'Kết thúc' }).then(function (y) { if (y) act('closeAudit', { id: id }, function (o) { return 'Đã kết thúc đợt · ' + o.missing + ' tài sản thiếu.'; }).catch(function () {}); }); },
    auditOpen: function (el) { auditOpen(el.getAttribute('data-code') || fv('fin_scode')); },
    saveAuditItem: function (el) { var st = (document.querySelector('input[name=fin_au_st]:checked') || {}).value || 'Có mặt'; act('saveAuditItem', { auditId: el.getAttribute('data-v'), assetId: el.getAttribute('data-id'), status: st, foundAt: fv('fin_au_found'), note: fv('fin_au_note'), condition: fv('fin_au_cond') }, 'Đã ghi ' + st + '.').then(function () { G.closeModal(); }).catch(function () {}); },
    scanStart: startScan, scanStop: function () { stopScan(); var a = document.getElementById('fin_scan'); if (a) a.innerHTML = ''; },
    setTab: function (el) { V.f.settings.tab = el.getAttribute('data-v'); paint(); },
    editAcc: function (el) { editAcc(el.getAttribute('data-id')); },
    saveAcc: function (el) { act('saveAccount', { id: el.getAttribute('data-id'), name: fv('fin_ac_name'), type: fv('fin_ac_type'), bank: fv('fin_ac_bank'), order: fv('fin_ac_ord'), opening: num(fv('fin_ac_open')), openingDate: fv('fin_ac_od') }, 'Đã lưu tài khoản.').then(function () { G.closeModal(); }).catch(function () {}); },
    delAcc: function (el) { var id = el.getAttribute('data-id'); G.ask('Xoá tài khoản quỹ? (chỉ xoá được khi chưa có giao dịch)', { ok: 'Xoá', danger: true }).then(function (y) { if (y) act('delAccount', { id: id }, 'Đã xoá.').then(function () { G.closeModal(); }).catch(function () {}); }); },
    saveReceiptCfg: function () { var mm = {}; document.querySelectorAll('[data-mm]').forEach(function (s) { mm[s.getAttribute('data-mm')] = s.value; }); act('saveConfig', { methodMap: mm, receiptCategory: fv('fin_s_rcat'), receiptDept: fv('fin_s_rdept'), syncCommission: !!fv('fin_s_csync'), commissionCategory: fv('fin_s_ccat'), commissionAccountId: fv('fin_s_cacc') }, 'Đã lưu & đồng bộ lại phiếu thu.').catch(function () {}); },
    saveCats: function () { act('saveConfig', { chiCats: fv('fin_cfg_chiCats'), thuCats: fv('fin_cfg_thuCats'), depts: fv('fin_cfg_depts'), offices: fv('fin_cfg_offices'), assetGroups: fv('fin_cfg_assetGroups'), alertDays: fv('fin_cfg_alert') }, 'Đã lưu danh mục.').catch(function () {}); },
    grantAdd: function () { var u = fv('fin_g_user'); if (!u) return toast('Chọn tài khoản.'); var g = grantsNow(); g.push({ userId: isNaN(+u) ? u : +u, level: fv('fin_g_level') }); act('setGrants', { grants: g }, 'Đã cấp quyền.').catch(function () {}); },
    roleReset: function (el) { var k = el.getAttribute('data-v'), o = {}; o[k] = F.ROLE_LEVEL_DEFAULT[k]; act('setRoleLevels', { roleLevels: o }, 'Đã đặt lại mức mặc định.').catch(function () {}); },
    grantDel: function (el) { var i = +el.getAttribute('data-v'), g = grantsNow(), nm = (V.D.config.grants[i] || {}).name; G.ask('Thu hồi quyền của ' + nm + '?', { ok: 'Thu hồi', danger: true }).then(function (y) { if (!y) return; g.splice(i, 1); act('setGrants', { grants: g }, 'Đã thu hồi quyền.').catch(function () {}); }); },
    tplAssets: function () { xlsx([['Tai san', [['Mã tài sản', 'Tên tài sản', 'Loại', 'Nhóm', 'Model', 'Serial', 'Ngày mua', 'Văn phòng', 'Phòng ban', 'Người sử dụng', 'Vị trí', 'Trạng thái', 'Tình trạng', 'Bảo hành đến', 'Chứng từ', 'Giá mua', 'VAT', 'Nguyên giá', 'Ghi chú'], ['GK-LT-001', 'Laptop Dell Latitude 5440', 'TSCĐ hữu hình', 'Máy tính / Laptop', 'Latitude 5440', 'ABC123', '2025-03-15', 'VP HCM', 'Kinh doanh', 'Nguyễn Văn A', 'Tầng 3', 'Đang sử dụng', 'Tốt', '2028-03-15', 'HĐ 0001234', 22000000, 2200000, 24200000, '']]]], 'mau-nhap-tai-san.xlsx'); },
    tplTxns: function () { xlsx([['So thu chi', [['Ngày', 'Tài khoản', 'Loại', 'Hạng mục', 'Số tiền', 'Diễn giải', 'Đối tượng', 'Phòng ban', 'Văn phòng', 'Số phiếu'], [V.D.today, (V.D.accounts[0] || {}).name || 'TK NH TCB 5555', 'Chi', 'Lương', 1018958011, 'Lương tháng trước', '', 'BOD', 'VP HCM', '']]]], 'mau-nhap-so-thu-chi.xlsx'); },
    impCancel: function () { V.imp = null; V.pending = null; V.legacy = null; paint(); },
    impGo: function () { var p = V.pending; if (!p) return; act(p.what === 'impAssets' ? 'importAssets' : 'importTxns', { rows: p.rows, fileName: p.name }).then(function (r) { V.pending = null; V.imp = '<div class="fin-alert ok">' + I('check', 16) + '<span>' + (p.what === 'impAssets' ? 'Đã nhập tài sản: thêm ' + r.created + ', cập nhật ' + r.updated + (r.invalid ? ', bỏ ' + r.invalid + ' dòng thiếu tên' : '') : 'Đã nhập giao dịch: thêm ' + r.created + ', trùng bỏ qua ' + r.duplicate + ', lỗi ' + r.invalid + (r.errors && r.errors.length ? ' (' + E(r.errors.join('; ')) + ')' : '')) + '.</span></div>'; paint(); }).catch(function () {}); },
    impLegacyGo: function () { var x = V.legacy; if (!x) return; act('importLegacy', { data: x.data, fileName: x.name }).then(function (r) { V.legacy = null; V.imp = '<div class="fin-alert ok">' + I('check', 16) + '<span>Đã nhập ' + r.totalCreated + ' bản ghi từ ' + E(x.name) + ' (tài khoản ' + r.accounts.created + ', giao dịch ' + r.txns.created + ', tài sản ' + r.assets.created + ', license ' + r.licenses.created + ').</span></div>'; paint(); }).catch(function () {}); },
    exportJson: function () { var D = V.D; download('goku-tai-chinh-' + D.today + '.json', JSON.stringify({ format: 'goku-fin-v56', exportedAt: new Date().toISOString(), config: D.config, accounts: D.accounts, txns: D.txns, assets: D.assets, licenses: D.licenses, proposals: D.proposals, audits: D.audits, auditItems: D.auditItems }, null, 1), 'application/json'); }
  };
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-fin]'); if (!el || !el.closest('.fin56,.g32-modal')) return;
    var fn = A[el.getAttribute('data-fin')]; if (!fn) return;
    if (el.tagName === 'A') e.preventDefault();
    try { fn(el, e); } catch (er) { console.error('[V5.6 tài chính]', er); toast(er.message); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return; var t = e.target;
    if (t && t.getAttribute && t.getAttribute('data-finenter') === 'auditOpen') { e.preventDefault(); auditOpen(t.value); }
    else if (t && t.classList && t.classList.contains('fin-stat') && t.getAttribute('data-fin')) { var fn = A[t.getAttribute('data-fin')]; if (fn) fn(t); }
  });
  var qTimer = 0;
  function onField(e) {
    var t = e.target; if (!t || !t.getAttribute) return;
    var k = t.getAttribute('data-finv');
    if (k) {
      var v = t.type === 'checkbox' ? t.checked : t.value;
      if (k === 'logEnt') V.logEnt = v; else { var p = k.split('.'); V.f[p[0]][p[1]] = v; if (k === 'audit.id') {} }
      if (t.getAttribute('data-finq')) { if (e.type !== 'input') return; clearTimeout(qTimer); qTimer = setTimeout(paint, 220); } else if (e.type === 'change') paint();
      return;
    }
    if (t.classList && t.classList.contains('fin-money') && e.type === 'input') { var raw = t.value, n0 = num(raw), pos = t.selectionStart, len = raw.length; if (raw.trim() === '' || raw === '-') { } else { t.value = fmt(n0); var d = t.value.length - len; try { t.setSelectionRange(pos + d, pos + d); } catch (er) {} } }
    var pi = t.getAttribute('data-pi');
    if (pi) { var q = pi.split(':'), i = +q[0], f = q[1], it = V.pitems[i]; if (!it) return; it[f] = f === 'qty' || f === 'vat' ? Number(t.value) : f === 'price' ? num(t.value) : t.value; ptot(); return; }
    if (t.getAttribute('data-fin-kind') && e.type === 'change') { var cs = document.getElementById('fin_t_cat'), cats = catsFor(t.value); if (cs) cs.innerHTML = cats.length ? opt(cats) : '<option value="">(không áp dụng)</option>'; }
    if (t.getAttribute('data-finarch') && e.type === 'change') { V.arch[t.getAttribute('data-finarch')] = t.value; if (t.getAttribute('data-finarch') === 'kind') { V.arch.value = t.value === 'month' ? V.D.today.slice(0, 7) : t.value === 'quarter' ? V.D.today.slice(0, 4) + '-Q' + Math.ceil((+V.D.today.slice(5, 7)) / 3) : t.value === 'year' ? V.D.today.slice(0, 4) : ''; archiveDlg(); } else { var nm = document.getElementById('fin_ar_name'); if (nm) nm.innerHTML = 'Tệp: <b>' + E(F.archiveFileName(archPeriod(), V.D.today)) + '</b> · Lần xuất được ghi vào Lịch sử.'; } return; }
    if (t.getAttribute('data-rolelv') && e.type === 'change') { var ro = {}; ro[t.getAttribute('data-rolelv')] = t.value; act('setRoleLevels', { roleLevels: ro }, 'Đã đổi mức quyền theo vai trò.').catch(function () { paint(); }); return; }
    if (t.getAttribute('data-grant') && e.type === 'change') { var g = grantsNow(); g[+t.getAttribute('data-grant')].level = t.value; act('setGrants', { grants: g }, 'Đã đổi mức quyền.').catch(function () { paint(); }); }
    if (t.getAttribute('data-finfile') && e.type === 'change') { var w = t.getAttribute('data-finfile'), file = t.files && t.files[0]; t.value = ''; if (w === 'scanImage') scanImage(file); else impFile(file, w); }
  }
  document.addEventListener('input', onField);
  document.addEventListener('change', onField);

  // ------------------------------------------------------------------ menu trái + điều hướng
  function navButton() {
    var b = document.createElement('button');
    b.className = 'nav fin56-nav' + (curPage() === PAGE ? ' active' : '');
    b.setAttribute('onclick', "goto('finance')"); // khoá trang cho "Thứ tự menu" (v51/admin.js đọc goto('…'))
    var badge = V.D ? pendingProps().length + V.D.inflow.overdue.count : 0;
    b.innerHTML = '<span class="navicon">' + SV(P.wallet, 18, 'g463-ic') + '</span><span>Tài chính & Tài sản</span>' + (badge && isBod() ? '<span class="navBadge fin56-badge" title="Đề xuất chờ duyệt + đợt thu quá hạn">' + badge + '</span>' : '');
    return b;
  }
  function addNav() {
    var side = document.querySelector('.side'); if (!side) return;
    var ex = side.querySelector('.fin56-nav');
    if (!V.access) { if (ex) ex.remove(); return; }
    if (ex) return;
    var navs = Array.prototype.slice.call(side.querySelectorAll('.nav'));
    var after = navs.filter(function (x) { return /Báo cáo/.test(x.textContent); })[0] || navs.filter(function (x) { return /Phiếu thu/.test(x.textContent); })[0];
    var b = navButton();
    if (after && after.parentNode) after.parentNode.insertBefore(b, after.nextSibling); else (side.querySelector('.g34-side-scroll') || side).appendChild(b);
  }
  var baseGoto = goto;
  goto = function (p) {
    var m = /^finance(?:\/(\w+))?$/.exec(String(p || ''));
    if (m) { p = PAGE; if (m[1] && TABS.some(function (t) { return t[0] === m[1]; })) V.tab = m[1]; }
    var r = baseGoto.call(this, p);
    if (p === PAGE) checkAccess().then(function (ok) { if (ok && (!V.D || Date.now() - V.fetchedAt > 30000)) load(); else paint(); });
    return r;
  };
  try { window.goto = goto; } catch (e) {}
  try { var hm = /^finance(?:\/(\w+))?$/.exec(String(location.hash || '').replace('#', '')); if (hm) { if (hm[1] && TABS.some(function (t) { return t[0] === hm[1]; })) V.tab = hm[1]; page = PAGE; } } catch (e) {}
  var lastRole = role();
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    try {
      var r = role(); if (r !== lastRole) { lastRole = r; V.access = null; V.D = null; L = null; }
      if (V.access === null) { checkAccess().then(function () { addNav(); if (curPage() === PAGE) { if (V.access && !V.D) load(); else paint(); } }); return; }
      addNav();
      if (curPage() !== PAGE) { stopScan(); return; }
      if (V.access && !V.D && !V.loading) load(); else paint();
    } catch (e) { console.error('[V5.6 tài chính]', e); }
  });
  // trợ lý / thông báo mở thẳng modul: #finance/<tab>
  G.finance56 = { open: function (tab) { if (tab) V.tab = tab; goto(PAGE); }, reload: function () { return load(true); }, state: V };
  setTimeout(function () { if (curPage() !== PAGE && V.access === null) checkAccess().then(addNav); }, 1200);
})();
