/* Goku CRM V4.6 · Mục tiêu kinh doanh, KPI theo Sales & chính sách hoa hồng (trong Tổng quan)
   - Quản trị / Sales Director: kế hoạch doanh số năm của công ty (tháng, quý, brand, dịch vụ, KPI thử thách),
     phân bổ cho từng nhân viên kinh doanh, KPI thực đạt từng tháng, chính sách hoa hồng, mục tiêu Marketing tương ứng.
   - Sales: chỉ thấy mục tiêu năm / tháng của mình, kết quả đạt được và mức hoa hồng đang áp dụng.
   - Marketing: Phòng Marketing → Mục tiêu nhận mục tiêu theo kế hoạch doanh số (doanh số từ Lead MKT, khách, Lead cần có). */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server', SC = window.GokuSalesCalc;
  if (!SC) return;
  var E = G.esc;
  var Q = function (v) { return E(JSON.stringify(v == null ? '' : v)); };
  var num = function (x) { var n = Number(String(x == null ? '' : x).replace(/[^\d.-]/g, '')); return isFinite(n) ? n : 0; };
  var mnum = function (x) { return Number(String(x == null ? '' : x).replace(/[^\d]/g, '')) || 0; }; // số tiền định dạng 1.000.000
  var pnum = function (x) { var n = Number(String(x == null ? '' : x).replace(',', '.').replace(/[^\d.-]/g, '')); return isFinite(n) ? n : 0; };
  var VND = function (n) { return Math.round(+n || 0).toLocaleString('vi-VN'); };
  var short = function (n) { n = +n || 0; var a = Math.abs(n); return a >= 1e9 ? (Math.round(n / 1e7) / 100).toLocaleString('vi-VN') + ' tỷ' : a >= 1e8 ? Math.round(n / 1e6).toLocaleString('vi-VN') + ' tr' : a >= 1e6 ? (Math.round(n / 1e5) / 10).toLocaleString('vi-VN') + ' tr' : VND(n); };
  var today = function () { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); };
  var role = function () { return server ? (G.user && G.user.role) : (state.v2Role || 'admin'); };
  var me = function () { return server ? G.user : { id: role(), name: (window.V2ROLES && V2ROLES[role()] && V2ROLES[role()].name) || G.me() }; };
  var FULL = function () { return ['admin', 'bod', 'sales_director', 'accountant'].indexOf(role()) >= 0; };
  var canPlan = function () { return ['admin', 'bod', 'sales_director'].indexOf(role()) >= 0; };
  var canPolicy = function () { return role() === 'admin'; };
  var salesSide = function () { return /^(sales|account_)/.test(role() || ''); };
  var T = { year: today().slice(0, 4), tab: 'company', view: (function () { try { return localStorage.getItem('g46.view') || 'chart'; } catch (e) { return 'chart'; } })(), period: 'month', pm: null, draft: null, edit: false, data: null, key: '', loading: false, com: null, comKey: '' };
  var MONTHS = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'];
  var curMonth = function () { return T.year === today().slice(0, 4) ? Number(today().slice(5, 7)) - 1 : (T.year < today().slice(0, 4) ? 11 : -1); };

  // ---------- Dữ liệu ----------
  function plan() { state.salesPlan = state.salesPlan && typeof state.salesPlan === 'object' ? state.salesPlan : { years: {} }; state.salesPlan.years = state.salesPlan.years || {}; return state.salesPlan; }
  function rawYear() { return plan().years[T.year]; }
  function demoUsers() { return Object.keys(window.V2ROLES || {}).map(function (k) { return { id: k, name: V2ROLES[k].name, username: V2ROLES[k].name, role: k }; }); }
  function load() {
    var k = T.year + '|' + JSON.stringify(state.salesPlan || {}).length + '|' + JSON.stringify(state.commissionPolicy || {}).length + '|' + (state.contracts || []).length + '|' + (state.receipts || []).filter(function (r) { return r.status === 'Đã xác nhận'; }).length;
    if (!server) {
      var kp = SC.kpi({ contracts: state.contracts || [], receipts: state.receipts || [], plan: state.salesPlan || {}, policy: state.commissionPolicy || {}, users: demoUsers(), year: T.year });
      var full = FULL() || !salesSide();
      if (full) return Object.assign({ ok: true, scope: 'all', breakdown: SC.breakdown(state.salesPlan || {}, T.year), mkt: SC.mktTargets(state.salesPlan || {}, T.year) }, kp);
      var mine = kp.people.filter(function (p) { return SC.norm(p.name) === SC.norm(me().name); });
      return { ok: true, scope: 'own', year: T.year, people: mine, policy: kp.policy, breakdown: SC.breakdown(state.salesPlan || {}, T.year, me()), plan: { months: (mine[0] || {}).targets || [], kpi: (mine[0] || {}).target || 0 } };
    }
    if (T.key !== k && !T.loading) {
      T.loading = true;
      G.api('/api/sales/kpi?year=' + T.year).then(function (r) { T.loading = false; T.key = k; T.data = r.ok ? r.data : { ok: false, error: (r.data && r.data.error) || 'Không tải được' }; paint(); }).catch(function () { T.loading = false; });
    }
    return T.key === k ? T.data : T.data;
  }
  function loadCom() {
    if (!salesSide()) return null;
    var m = today().slice(0, 7), last = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10), k = m + '|' + (state.receipts || []).length + '|' + (state.contracts || []).length;
    if (!server) { var r = SC.compute({ contracts: state.contracts || [], receipts: state.receipts || [], plan: state.salesPlan || {}, policy: state.commissionPolicy || {}, users: demoUsers(), from: m + '-01', to: last }); return { people: r.people.filter(function (p) { return SC.norm(p.person) === SC.norm(me().name); }) }; }
    if (T.comKey !== k) { T.comKey = k; G.api('/api/sales/commission?from=' + m + '-01&to=' + last).then(function (r) { T.com = r.ok ? r.data : null; paint(); }); }
    return T.com;
  }
  // ---------- Vẽ lại (chỉ khối mục tiêu, không vẽ lại cả trang) ----------
  function paint() {
    if (typeof page !== 'undefined' && page === 'dashboard') {
      var el = document.getElementById('g46-plan'), a = document.activeElement;
      // chỉ hoãn khi đang gõ trong ô nhập của khối này (trước đây nút vừa bấm giữ focus → bị hoãn, chuyển thẻ rất chậm)
      if (el && !(a && el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && T.tab === 'setup')) el.outerHTML = section();
    }
    if (typeof page !== 'undefined' && page === 'marketing') mktPaint();
  }

  // ---------- Khối dùng chung ----------
  var BRAND_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#6250d6'];
  var sum = function (a) { return (a || []).reduce(function (x, y) { return x + (+y || 0); }, 0); };
  var pctOf = function (v, t) { if (!t) return null; var x = v / t * 100; return x > 0 && x < 10 ? Math.round(x * 10) / 10 : Math.round(x); };
  function pctBadge(v, t) { var p = pctOf(v, t); if (p == null) return '<span class="g32-muted">—</span>'; return '<span class="g46-pct ' + (p > 100 ? 'p3' : p >= 80 ? 'p2' : 'p1') + '">' + p.toLocaleString('vi-VN') + '%</span>'; }
  function bar(v, t) { var p = t ? Math.round(v / t * 100) : 0; return '<div class="g46-bar"><span style="width:' + Math.min(100, p) + '%" class="' + (p > 100 ? 'ok' : p >= 80 ? 'mid' : 'low') + '"></span></div>'; }
  function tile(label, val, sub, extra, cls) { return '<div class="g46-tile ' + (cls || '') + '"><span>' + label + '</span><b>' + val + '</b><small>' + sub + '</small>' + (extra || '') + '</div>'; }
  function seg(items, cur, fn) { return '<div class="g46-seg">' + items.map(function (x) { return '<button class="' + (cur === x[0] ? 'on' : '') + '" onclick="' + fn + '(\'' + x[0] + '\')">' + x[1] + '</button>'; }).join('') + '</div>'; }
  function viewToggle() { return seg([['chart', '📊 Biểu đồ'], ['table', '☰ Bảng']], T.view, 'g46View'); }
  function axisMax(v) { if (v <= 0) return 1; var p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
  function tipAttr(html) { return ' data-tip="' + E(html) + '"'; }

  // Biểu đồ cột theo tháng: cột = đạt được, vạch đậm = mục tiêu, vạch nhạt = thử thách
  function monthChart(actual, target, challenge, opts) {
    opts = opts || {};
    var W = 760, H = 230, L = 48, R = 10, Tp = 14, B = 26, iw = W - L - R, ih = H - Tp - B, n = 12, band = iw / n, bw = Math.min(24, band * .5);
    var max = axisMax(Math.max.apply(null, [1].concat(actual, target, challenge || []))), y = function (v) { return Tp + ih - (v / max) * ih; }, cm = curMonth();
    var g = '';
    for (var k = 0; k <= 4; k++) { var v = max * k / 4, yy = y(v); g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" class="g46-grid"/><text x="' + (L - 6) + '" y="' + (yy + 3.5) + '" class="g46-ax" text-anchor="end">' + E(short(v).replace(' tr', 'tr').replace(' tỷ', 'tỷ')) + '</text>'; }
    var marks = '';
    for (var i = 0; i < n; i++) {
      var cx = L + band * i + band / 2, a = actual[i] || 0, t = target[i] || 0, c = challenge ? challenge[i] || 0 : 0, h = Math.max(0, ih - (y(a) - Tp)), top = y(a);
      var tip = '<b>' + MONTHS[i].replace('T', 'Tháng ') + '</b><br>Đạt được: <b>' + short(a) + '</b><br>Mục tiêu: ' + short(t) + (t ? ' · ' + (pctOf(a, t) || 0).toLocaleString('vi-VN') + '%' : '') + (c ? '<br>Thử thách: ' + short(c) : '');
      if (i === cm) marks += '<rect x="' + (L + band * i + 1) + '" y="' + Tp + '" width="' + (band - 2) + '" height="' + ih + '" class="g46-curband"/>';
      if (a > 0) { var r = Math.min(4, h / 2, bw / 2); marks += '<path d="M' + (cx - bw / 2) + ',' + (Tp + ih) + 'V' + (top + r) + 'Q' + (cx - bw / 2) + ',' + top + ' ' + (cx - bw / 2 + r) + ',' + top + 'H' + (cx + bw / 2 - r) + 'Q' + (cx + bw / 2) + ',' + top + ' ' + (cx + bw / 2) + ',' + (top + r) + 'V' + (Tp + ih) + 'Z" class="g46-col' + (t && a >= t ? ' met' : '') + '"/>'; }
      if (c) marks += '<line x1="' + (cx - band * .36) + '" x2="' + (cx + band * .36) + '" y1="' + y(c) + '" y2="' + y(c) + '" class="g46-chl"/>';
      if (t) marks += '<line x1="' + (cx - band * .36) + '" x2="' + (cx + band * .36) + '" y1="' + y(t) + '" y2="' + y(t) + '" class="g46-tgl"/>';
      if (i === cm && a > 0) marks += '<text x="' + cx + '" y="' + Math.max(10, top - 6) + '" text-anchor="middle" class="g46-lbl">' + E(short(a)) + '</text>';
      marks += '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle" class="g46-ax' + (i === cm ? ' cur' : '') + '">' + MONTHS[i] + '</text>';
      marks += '<rect x="' + (L + band * i) + '" y="' + Tp + '" width="' + band + '" height="' + (ih + B) + '" class="g46-hit"' + tipAttr(tip) + '/>';
    }
    var legend = '<div class="g46-legend"><span><i class="sw col"></i>' + E(opts.actualLabel || 'Đạt được') + '</span><span><i class="sw tg"></i>Mục tiêu</span>' + (challenge ? '<span><i class="sw ch"></i>Thử thách</span>' : '') + '</div>';
    return legend + '<div class="g46-chart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + E(opts.aria || 'Doanh số theo tháng so với mục tiêu') + '">' + g + marks + '</svg></div>';
  }
  // Thanh ngang theo nhân sự: nền = mục tiêu, thanh = đạt được, vạch 80% / 100%
  function peopleChart(rows) {
    if (!rows.length) return '<div class="g46-empty">Chưa phân bổ mục tiêu cho nhân viên nào.</div>';
    var max = Math.max.apply(null, [1].concat(rows.map(function (r) { return Math.max(r.target, r.actual); })));
    return '<div class="g46-hbars">' + rows.map(function (r) {
      var p = pctOf(r.actual, r.target), wT = r.target / max * 100, wA = r.actual / max * 100;
      var tip = '<b>' + E(r.name) + '</b><br>Đạt được: <b>' + short(r.actual) + '</b><br>Mục tiêu: ' + short(r.target) + (p != null ? ' · ' + p.toLocaleString('vi-VN') + '%' : '') + (r.tier ? '<br>' + E(r.tier) : '');
      return '<div class="g46-hrow"' + tipAttr(tip) + '><div class="g46-hname"><b>' + E(r.name) + '</b>' + (r.weight ? '<small>' + r.weight + '% KPI công ty</small>' : '') + '</div>' +
        '<div class="g46-htrack"><span class="tg" style="width:' + wT + '%"></span><span class="ac' + (r.target && r.actual >= r.target ? ' met' : '') + '" style="width:' + Math.max(wA, r.actual ? 0.6 : 0) + '%"></span>' + (r.target ? '<i style="left:' + (wT * .8) + '%" title="80%"></i><i class="full" style="left:' + wT + '%" title="100%"></i>' : '') + '</div>' +
        '<div class="g46-hval"><b>' + short(r.actual) + '</b><small>/ ' + short(r.target) + '</small></div><div class="g46-hpct">' + (p == null ? '<span class="g32-muted">—</span>' : pctBadge(r.actual, r.target)) + (r.tier ? '<small>' + E(r.tier) + '</small>' : '') + '</div></div>';
    }).join('') + '</div><div class="g46-legend"><span><i class="sw col"></i>Đạt được</span><span><i class="sw trk"></i>Mục tiêu</span><span><i class="sw mk"></i>Mốc 80% · 100% KPI</span></div>';
  }
  // Cột chồng theo brand (Mục tiêu Marketing)
  function stackChart(series, opts) {
    var W = 760, H = 220, L = 48, R = 10, Tp = 12, B = 26, iw = W - L - R, ih = H - Tp - B, band = iw / 12, bw = Math.min(24, band * .5);
    var tot = MONTHS.map(function (_, i) { return sum(series.map(function (s) { return s.values[i]; })); }), max = axisMax(Math.max.apply(null, [1].concat(tot))), y = function (v) { return Tp + ih - v / max * ih; };
    var g = ''; for (var k = 0; k <= 4; k++) { var v = max * k / 4, yy = y(v); g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" class="g46-grid"/><text x="' + (L - 6) + '" y="' + (yy + 3.5) + '" class="g46-ax" text-anchor="end">' + E(opts.fmt(v)) + '</text>'; }
    var m = '';
    for (var i = 0; i < 12; i++) {
      var cx = L + band * i + band / 2, base = Tp + ih, tip = '<b>' + MONTHS[i].replace('T', 'Tháng ') + '</b>';
      series.forEach(function (s, si) { var val = s.values[i] || 0; if (!val) return; var h = val / max * ih; m += '<rect x="' + (cx - bw / 2) + '" y="' + (base - h + (si ? 2 : 0)) + '" width="' + bw + '" height="' + Math.max(0, h - (si ? 2 : 0)) + '" rx="' + (si === series.length - 1 ? 3 : 0) + '" fill="' + s.color + '"/>'; base -= h; tip += '<br><i class="dot" style="background:' + s.color + '"></i>' + E(s.name) + ': ' + E(opts.fmt(val)); });
      m += '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle" class="g46-ax' + (i === curMonth() ? ' cur' : '') + '">' + MONTHS[i] + '</text><rect x="' + (L + band * i) + '" y="' + Tp + '" width="' + band + '" height="' + (ih + B) + '" class="g46-hit"' + tipAttr(tip + '<br>Tổng: <b>' + E(opts.fmt(tot[i])) + '</b>') + '/>';
    }
    return '<div class="g46-legend">' + series.map(function (s) { return '<span><i class="sw" style="background:' + s.color + '"></i>' + E(s.name) + '</span>'; }).join('') + '</div><div class="g46-chart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + E(opts.aria || '') + '">' + g + m + '</svg></div>';
  }
  // bảng dọc 12 tháng (gọn, không kéo ngang)
  function monthTable(cols, rows) {
    return '<div class="g32-tablewrap"><table class="g32-table g46-mt"><thead><tr>' + cols.map(function (c, i) { return '<th' + (i ? ' class="r"' : '') + '>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr class="' + (r.cls || '') + '">' + r.cells.map(function (c, i) { return '<td' + (i ? ' class="r"' : '') + '>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }

  // ---------- Khung ----------
  function section() {
    var d = load(), full = FULL() || !salesSide();
    var ys = [+today().slice(0, 4) - 1, +today().slice(0, 4), +today().slice(0, 4) + 1];
    var h = '<section class="card g46-plan" id="g46-plan"><div class="g46-head"><div><span class="eyebrow">MỤC TIÊU KINH DOANH & KPI</span><h3>' + (full ? 'Mục tiêu doanh số ' + T.year : 'Mục tiêu doanh số của tôi · ' + T.year) + '</h3></div><div class="g32-actions"><select class="field g46-year" onchange="g46Year(this.value)">' + ys.map(function (y) { return '<option' + (String(y) === T.year ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select></div></div>';
    if (!d) return h + '<p class="g32-muted">Đang tải…</p></section>';
    if (d.ok === false) return h + '<p class="g32-muted">' + E(d.error) + '</p></section>';
    if (d.scope === 'mkt') return '';
    if (d.scope === 'own') return h + ownView(d) + '</section>';
    return h + fullView(d) + '</section>';
  }
  function hasPlan(d) { return !!(d.plan && (d.plan.kpi || sum(d.plan.months))); }
  function fullView(d) {
    var tabs = [['company', 'Tổng quan doanh số'], ['people', 'Doanh số nhân viên'], ['mkt', 'Mục tiêu Marketing'], ['policy', 'Chính sách hoa hồng']].concat(canPlan() ? [['setup', '⚙ Thiết lập mục tiêu']] : []);
    if (!hasPlan(d) && T.tab !== 'setup' && T.tab !== 'policy') return '<div class="g46-empty"><b>Chưa có mục tiêu doanh số năm ' + T.year + '.</b><p>' + (canPlan() ? 'Bấm “Thiết lập mục tiêu” để nhập KPI năm, KPI từng tháng, cơ cấu brand / dịch vụ và phân bổ cho từng nhân viên kinh doanh.' : 'Quản trị / Sales Director sẽ thiết lập mục tiêu.') + '</p>' + (canPlan() ? '<button class="btn" onclick="g46Tab(\'setup\')">⚙ Thiết lập mục tiêu ' + T.year + '</button>' : '') + '</div>' + '<div class="g46-tabs">' + seg(tabs, T.tab, 'g46Tab') + '</div>';
    var h = '<div class="g46-tabs">' + seg(tabs, T.tab, 'g46Tab') + (['company', 'people', 'mkt'].indexOf(T.tab) >= 0 ? '<span class="g46-sp"></span>' + viewToggle() : '') + '</div>';
    if (T.tab === 'company') h += companyTab(d);
    else if (T.tab === 'people') h += peopleTab(d);
    else if (T.tab === 'mkt') h += mktTab(d);
    else if (T.tab === 'policy') h += policyTab(d);
    else h += setupTab(d);
    return h;
  }

  // ---------- Tổng quan doanh số ----------
  function companyTab(d) {
    var yp = d.plan, act = d.company || [], tg = yp.months, ch = d.challenge || [], m = curMonth();
    var ytdT = sum(tg.slice(0, m + 1)), ytd = sum(act.slice(0, m + 1)), yAct = sum(act);
    var h = '<div class="g46-tiles">' +
      tile('KPI mục tiêu năm', short(yp.kpi), 'Thử thách ' + short(yp.kpi * yp.challengePct / 100) + ' · ' + yp.challengePct + '%', bar(yAct, yp.kpi)) +
      tile('Đạt được năm ' + T.year, short(yAct), pctBadge(yAct, yp.kpi) + ' KPI năm · ' + sum(d.counts) + ' hợp đồng', '') +
      tile('Luỹ kế đến ' + (m >= 0 ? MONTHS[m] : '—'), short(ytd), 'Mục tiêu luỹ kế ' + short(ytdT) + ' · ' + pctBadge(ytd, ytdT), bar(ytd, ytdT)) +
      (m >= 0 ? tile('Tháng ' + (m + 1), short(act[m]), 'Mục tiêu ' + short(tg[m]) + ' · ' + pctBadge(act[m], tg[m]), bar(act[m], tg[m]), 'hl') : '') + '</div>';
    h += '<div class="g46-quarters">' + [0, 1, 2, 3].map(function (q) { var t = sum(tg.slice(q * 3, q * 3 + 3)), a = sum(act.slice(q * 3, q * 3 + 3)); return '<div class="g46-q' + (Math.floor(m / 3) === q ? ' cur' : '') + '"><span>Quý ' + ['I', 'II', 'III', 'IV'][q] + '</span><b>' + short(a) + '</b><small>/ ' + short(t) + ' · ' + pctBadge(a, t) + '</small>' + bar(a, t) + '</div>'; }).join('') + '</div>';
    if (T.view === 'chart') h += monthChart(act, tg, ch, { aria: 'Doanh số công ty theo tháng so với mục tiêu và thử thách' });
    else h += monthTable(['Tháng', 'Mục tiêu', 'Đạt được', '% đạt', 'Thử thách', 'Số HĐ'], MONTHS.map(function (x, i) { return { cls: i === m ? 'cur' : '', cells: ['Tháng ' + (i + 1), short(tg[i]), '<b>' + short(act[i]) + '</b>', pctBadge(act[i], tg[i]), short(ch[i]), (d.counts || [])[i] || '·'] }; }).concat([{ cls: 'tot', cells: ['<b>Cả năm</b>', '<b>' + short(sum(tg)) + '</b>', '<b>' + short(yAct) + '</b>', pctBadge(yAct, sum(tg)), short(sum(ch)), sum(d.counts)] }]));
    var b = (d.breakdown || []).filter(function (x) { return x.pct; });
    if (b.length) h += '<h4 class="g46-h4">Cơ cấu mục tiêu theo brand / dịch vụ</h4><div class="g46-brands">' + b.map(function (br, i) {
      return '<div class="g46-brand"><div class="between"><b><i class="dot" style="background:' + BRAND_COLORS[i % BRAND_COLORS.length] + '"></i>' + E(br.name) + '</b><span>' + br.pct + '% · ' + short(br.total) + '</span></div>' + (m >= 0 ? '<small class="g32-muted">Tháng ' + (m + 1) + ': ' + short(br.months[m]) + '</small>' : '') +
        (br.services.length ? '<ul>' + br.services.map(function (s) { return '<li><span>' + E(s.name) + ' <small>' + s.pct + '%</small></span><span>' + short(s.total) + (s.count ? ' <small>≈ ' + (Math.round(s.count * 10) / 10).toLocaleString('vi-VN') + ' HĐ</small>' : '') + '</span></li>'; }).join('') + '</ul>' : '') + '</div>';
    }).join('') + '</div>';
    return h + '<p class="legend">Đạt được = doanh số ghi nhận theo tháng ký HĐ (bản cứng / scan) hoặc tạm ứng đợt 1, trước VAT, đã trừ chiết khấu & refund.</p>';
  }

  // ---------- Doanh số nhân viên ----------
  function periodRange() {
    var m = curMonth(); if (T.pm == null) T.pm = Math.max(0, m);
    if (T.period === 'year') return { from: 0, to: 11, label: 'Năm ' + T.year };
    if (T.period === 'quarter') { var q = Math.floor(T.pm / 3); return { from: q * 3, to: q * 3 + 2, label: 'Quý ' + ['I', 'II', 'III', 'IV'][q] }; }
    return { from: T.pm, to: T.pm, label: 'Tháng ' + (T.pm + 1) + '/' + T.year };
  }
  function peopleTab(d) {
    var pr = periodRange(), pol = d.policy;
    var rows = (d.people || []).filter(function (p) { return p.target || p.total; }).map(function (p) {
      var a = sum(p.months.slice(pr.from, pr.to + 1)), t = sum(p.targets.slice(pr.from, pr.to + 1)), tier = '';
      if (pr.from === pr.to && t) tier = (pol.tiers[SC.tierFor(pol, a / t * 100)] || {}).label || '';
      return { name: p.name, actual: a, target: t, weight: p.weight, tier: tier, jobs: p.jobs };
    });
    var h = '<div class="g46-toolbar">' + seg([['month', 'Tháng'], ['quarter', 'Quý'], ['year', 'Năm']], T.period, 'g46Period') +
      (T.period !== 'year' ? '<select class="field g46-in" onchange="g46PM(+this.value)">' + MONTHS.map(function (x, i) { return T.period === 'quarter' ? (i % 3 ? '' : '<option value="' + i + '"' + (Math.floor(T.pm / 3) === i / 3 ? ' selected' : '') + '>Quý ' + ['I', 'II', 'III', 'IV'][i / 3] + '</option>') : '<option value="' + i + '"' + (T.pm === i ? ' selected' : '') + '>Tháng ' + (i + 1) + '</option>'; }).join('') + '</select>' : '') +
      '<span class="g32-muted">' + E(pr.label) + ' · ' + rows.length + ' nhân viên</span></div>';
    if (T.view === 'chart') h += peopleChart(rows);
    else h += monthTable(['Nhân viên', 'Tỷ trọng', 'Mục tiêu', 'Đạt được', '% đạt', pr.from === pr.to ? 'Mức hoa hồng tháng' : 'Số HĐ'], rows.map(function (r) { return { cells: ['<b>' + E(r.name) + '</b>', r.weight ? r.weight + '%' : '—', short(r.target), '<b>' + short(r.actual) + '</b>', pctBadge(r.actual, r.target), pr.from === pr.to ? E(r.tier || '—') : (r.jobs || 0)] }; }));
    return h + '<p class="legend">Mức hoa hồng nhảy theo % đạt KPI tháng của từng nhân viên (dưới 80% · 80–100% · trên 100%).</p>';
  }

  // ---------- Mục tiêu Marketing ----------
  function mktTab(d) {
    var mk = d.mkt || [], yp = d.plan, m = curMonth();
    if (!mk.length) return '<div class="g46-empty">Chưa có cơ cấu brand trong mục tiêu. Vào “Thiết lập mục tiêu” để nhập tỷ trọng brand và giá trị HĐ trung bình của từng dịch vụ.</div>';
    var col = function (i) { return BRAND_COLORS[i % BRAND_COLORS.length]; };
    var rev = MONTHS.map(function (_, i) { return sum(mk.map(function (b) { return b.months[i].revenue; })); }), cus = MONTHS.map(function (_, i) { return sum(mk.map(function (b) { return b.months[i].customers; })); }), lead = MONTHS.map(function (_, i) { return sum(mk.map(function (b) { return b.months[i].leads; })); });
    var h = '<div class="g46-tiles">' + tile('Doanh số cần từ Lead MKT', short(sum(rev)), yp.mkt.share + '% doanh số mục tiêu năm', '') + tile('Khách cần chốt', VND(sum(cus)), 'Theo giá trị HĐ trung bình từng dịch vụ', '') + tile('Lead cần có', VND(sum(lead)), 'Tỷ lệ chốt dự kiến ' + yp.mkt.closeRate + '%', '') + (m >= 0 ? tile('Tháng ' + (m + 1), short(rev[m]), VND(cus[m]) + ' khách · ' + VND(lead[m]) + ' Lead', '', 'hl') : '') + '</div>';
    h += '<div class="g46-toolbar"><span class="g32-muted">Bám theo kế hoạch doanh số: doanh số từ MKT = mục tiêu brand × ' + yp.mkt.share + '%</span><span class="g46-sp"></span>' + (canPlan() || role() === 'mkt_lead' ? '<button class="btn" onclick="g46ApplyMkt()">→ Áp dụng làm mục tiêu Phòng Marketing</button>' : '') + '</div>';
    if (T.view === 'chart') h += stackChart(mk.map(function (b, i) { return { name: b.brand, color: col(i), values: b.months.map(function (x) { return x.revenue; }) }; }), { fmt: function (v) { return short(v).replace(' tr', 'tr').replace(' tỷ', 'tỷ'); }, aria: 'Doanh số cần từ Lead Marketing theo brand và tháng' });
    else h += monthTable(['Tháng', 'Doanh số từ MKT', 'Khách cần chốt', 'Lead cần có'].concat(yp.mkt.leadCost ? ['Ngân sách'] : []).concat(mk.map(function (b) { return E(b.brand); })), MONTHS.map(function (x, i) { return { cls: i === m ? 'cur' : '', cells: ['Tháng ' + (i + 1), '<b>' + short(rev[i]) + '</b>', VND(cus[i]), VND(lead[i])].concat(yp.mkt.leadCost ? [short(sum(mk.map(function (b) { return b.months[i].budget; })))] : []).concat(mk.map(function (b) { return short(b.months[i].revenue) + ' <small class="g32-muted">' + b.months[i].leads + ' Lead</small>'; })) }; }));
    return h;
  }

  // ---------- Sales: của tôi ----------
  function ownView(d) {
    var p = (d.people || [])[0], pol = d.policy, m = curMonth();
    if (!p || !p.target) return '<div class="g46-empty">Chưa có mục tiêu doanh số ' + T.year + ' cho anh/chị. Quản trị / Sales Director sẽ phân bổ mục tiêu.</div>';
    var ytdT = sum(p.targets.slice(0, m + 1)), ytd = sum(p.months.slice(0, m + 1));
    var mt = m >= 0 ? p.targets[m] : 0, ma = m >= 0 ? p.months[m] : 0, tier = mt ? SC.tierFor(pol, ma / mt * 100) : pol.noTargetTier;
    var next = pol.tiers[tier + 1], need = next && mt ? Math.max(0, Math.ceil(mt * next.from / 100 + (next.above ? 1 : 0) - ma)) : 0;
    var com = loadCom(), cp = com && com.people ? com.people.filter(function (x) { return x.kind === 'Sales'; })[0] : null, tr = pol.tiers[tier] || { rates: {} };
    var h = '<div class="g46-tiles">' +
      tile('Mục tiêu năm', short(p.target), 'Đạt ' + short(p.total) + ' · ' + pctBadge(p.total, p.target), bar(p.total, p.target)) +
      tile('Luỹ kế đến ' + (m >= 0 ? MONTHS[m] : ''), short(ytd), 'Mục tiêu luỹ kế ' + short(ytdT) + ' · ' + pctBadge(ytd, ytdT), bar(ytd, ytdT)) +
      tile('Tháng ' + (m + 1), short(ma), 'Mục tiêu ' + short(mt) + ' · ' + pctBadge(ma, mt), bar(ma, mt), 'hl') +
      tile('Mức hoa hồng tháng này', E(tr.label || ''), next ? 'Còn ' + short(need) + ' để lên “' + E(next.label) + '”' : 'Đang ở mức cao nhất', '<div class="g46-rates"><span>New ' + tr.rates.new + '%</span><span>Renewal ' + tr.rates.renewal + '%</span><span>Cross ' + tr.rates.cross + '%</span></div>') +
      (cp ? tile('Hoa hồng của tôi tháng này', short(cp.earnedPeriod), 'Luỹ kế đủ điều kiện ' + short(cp.earned), '') : '') + '</div>';
    h += '<div class="g46-tabs"><span class="g32-muted">Doanh số của tôi theo tháng</span><span class="g46-sp"></span>' + viewToggle() + '</div>';
    if (T.view === 'chart') h += monthChart(p.months, p.targets, null, { aria: 'Doanh số của tôi theo tháng so với mục tiêu' });
    else h += monthTable(['Tháng', 'Mục tiêu', 'Đạt được', '% đạt'], MONTHS.map(function (x, i) { return { cls: i === m ? 'cur' : '', cells: ['Tháng ' + (i + 1), short(p.targets[i]), '<b>' + short(p.months[i]) + '</b>', pctBadge(p.months[i], p.targets[i])] }; }));
    return h + '<p class="legend">Doanh số ghi nhận theo tháng ký HĐ (bản cứng / scan) hoặc tạm ứng đợt 1; trước VAT, đã trừ chiết khấu & refund.</p>';
  }

  // ---------- Thiết lập mục tiêu (Quản trị / Sales Director tự nhập số) ----------
  function draft() {
    if (!T.draft || T.draft.year !== T.year) {
      var y = rawYear();
      T.draft = y ? JSON.parse(JSON.stringify(y)) : { kpi: 0, challengePct: 125, months: MONTHS.map(function () { return 0; }), brands: [], people: [], mkt: { share: 40, closeRate: 20, leadCost: 0 } };
      T.draft.year = T.year; T.draft.months = (T.draft.months && T.draft.months.length === 12) ? T.draft.months : MONTHS.map(function () { return 0; });
      T.draft.brands = T.draft.brands || []; T.draft.people = T.draft.people || []; T.draft.mkt = Object.assign({ share: 40, closeRate: 20, leadCost: 0 }, T.draft.mkt || {});
    }
    return T.draft;
  }
  function money(id, v, ph) { return '<input class="field" id="' + id + '" inputmode="numeric" placeholder="' + (ph || '0') + '" value="' + (+v ? Number(v).toLocaleString('vi-VN') : '') + '" oninput="g32Money(this)">'; }
  function pctIn(id, v, ph) { return '<span class="g46-pctin"><input class="field" id="' + id + '" inputmode="decimal" placeholder="' + (ph || '0') + '" value="' + (v === '' || v == null ? '' : E(v)) + '"><i>%</i></span>'; }
  function setupTab() {
    var y = draft(), sales = server ? (G.users || []).filter(function (u) { return /^(sales|account_|bod$|admin$)/.test(u.role) && u.active !== false; }) : demoUsers().filter(function (u) { return /^(sales|account_|bod$)/.test(u.role); }); // V5.4: BOD bán hàng có kế hoạch doanh số
    var h = '<div class="g46-setup" oninput="g46SetupSum()" onchange="g46SetupSum()">';
    h += '<div class="g46-card"><div class="g46-ch"><b>① Mục tiêu công ty ' + T.year + '</b><small>Nhập KPI năm rồi “Chia đều”, hoặc nhập trực tiếp từng tháng.</small></div><div class="g46-row">' +
      '<label class="g32-label">KPI mục tiêu năm (VNĐ)' + money('g46s_kpi', y.kpi, 'vd: 20.000.000.000') + '</label><label class="g32-label">KPI thử thách (% so với mục tiêu)' + pctIn('g46s_ch', y.challengePct, '125') + '</label><div class="g46-rowbtn"><button class="ghost" onclick="g46Even()">Chia đều 12 tháng</button></div></div>' +
      '<div class="g46-months">' + [0, 1, 2, 3].map(function (q) { return '<div class="g46-mq"><span>Quý ' + ['I', 'II', 'III', 'IV'][q] + ' · <b id="g46s_q' + q + '">' + short(sum(y.months.slice(q * 3, q * 3 + 3))) + '</b></span>' + [0, 1, 2].map(function (k) { var i = q * 3 + k; return '<label>Tháng ' + (i + 1) + money('g46s_m' + i, y.months[i]) + '</label>'; }).join('') + '</div>'; }).join('') + '</div>' +
      '<p class="g46-sumline">Tổng 12 tháng: <b id="g46s_total">' + short(sum(y.months)) + '</b> <span id="g46s_diff"></span></p></div>';
    h += '<div class="g46-card"><div class="g46-ch"><b>② Cơ cấu brand & dịch vụ</b><small>Tuỳ chọn. Tỷ trọng brand cộng lại 100%; dịch vụ trong brand cộng lại 100%. Giá trị HĐ trung bình dùng để tính số HĐ dự kiến và mục tiêu Marketing.</small></div>' +
      (y.brands.length ? y.brands.map(function (b, bi) {
        return '<div class="g46-bed"><div class="g46-row"><label class="g32-label">Brand<input class="field" id="g46s_bn' + bi + '" value="' + E(b.name) + '" placeholder="vd: Goku"></label><label class="g32-label">Tỷ trọng' + pctIn('g46s_bp' + bi, b.pct) + '</label><div class="g46-rowbtn"><button class="ghost" onclick="g46AddSvc(' + bi + ')">＋ Dịch vụ</button><button class="ghost g32-x" title="Xoá brand" onclick="g46DelBrand(' + bi + ')">🗑</button></div></div>' +
          (b.services || []).map(function (s, si) { return '<div class="g46-row svc"><label class="g32-label">Dịch vụ<input class="field" id="g46s_sn' + bi + '_' + si + '" value="' + E(s.name) + '" placeholder="vd: Ảnh"></label><label class="g32-label">Tỷ trọng trong brand' + pctIn('g46s_sp' + bi + '_' + si, s.pct) + '</label><label class="g32-label">Giá trị HĐ trung bình' + money('g46s_sa' + bi + '_' + si, s.avg) + '</label><div class="g46-rowbtn"><button class="ghost g32-x" onclick="g46DelSvc(' + bi + ',' + si + ')">🗑</button></div></div>'; }).join('') + '</div>';
      }).join('') : '<p class="g32-muted">Chưa có brand.</p>') +
      '<button class="ghost" onclick="g46AddBrand()">＋ Thêm brand</button></div>';
    h += '<div class="g46-card"><div class="g46-ch"><b>③ Phân bổ cho nhân viên kinh doanh</b><small>Mục tiêu tháng của nhân viên = KPI tháng của công ty × tỷ trọng. Tổng tỷ trọng: <b id="g46s_wsum">' + sum(y.people.map(function (p) { return num(p.weight); })) + '%</b></small></div>' +
      (y.people.length ? '<div class="g46-ptbl">' + y.people.map(function (p, i) {
        return '<div class="g46-row"><label class="g32-label">Tài khoản CRM<select class="field" id="g46s_pu' + i + '" onchange="g46PickUser(' + i + ',this)"><option value="">— Chọn nhân viên —</option>' + sales.map(function (u) { return '<option value="' + E(u.id) + '"' + (String(u.id) === String(p.userId) ? ' selected' : '') + '>' + E(u.name) + '</option>'; }).join('') + '</select></label><label class="g32-label">Tên hiển thị<input class="field" id="g46s_pn' + i + '" value="' + E(p.name) + '"></label><label class="g32-label">Tỷ trọng KPI' + pctIn('g46s_pw' + i, p.weight) + '</label>' +
          y.brands.map(function (b) { var k = b.id || b.name; return '<label class="g32-label">' + E(b.name || 'Brand') + ' (riêng)' + pctIn('g46s_pb' + i + '_' + k, p.brands && p.brands[k] != null ? p.brands[k] : '', b.pct || '—') + '</label>'; }).join('') +
          '<div class="g46-rowbtn"><span class="g46-ptgt" id="g46s_pt' + i + '"></span><button class="ghost g32-x" onclick="g46DelPerson(' + i + ')">🗑</button></div></div>';
      }).join('') + '</div>' : '<p class="g32-muted">Chưa phân bổ cho nhân viên nào.</p>') +
      '<button class="ghost" onclick="g46AddPerson()">＋ Thêm nhân viên</button></div>';
    h += '<div class="g46-card"><div class="g46-ch"><b>④ Thông số Marketing</b><small>Dùng để tính mục tiêu Phòng Marketing bám theo doanh số.</small></div><div class="g46-row"><label class="g32-label">Doanh số đến từ Lead MKT' + pctIn('g46s_ms', y.mkt.share) + '</label><label class="g32-label">Tỷ lệ chốt Lead → khách' + pctIn('g46s_mc', y.mkt.closeRate) + '</label><label class="g32-label">Chi phí trung bình / Lead' + money('g46s_ml', y.mkt.leadCost) + '</label></div></div>';
    h += '<div class="g46-savebar"><span class="g32-muted">' + (y.updatedAt ? 'Cập nhật ' + new Date(y.updatedAt).toLocaleString('vi-VN') + ' · ' + E(y.by || '') : 'Chưa lưu') + '</span><div class="g32-actions"><button class="ghost" onclick="g46Discard()">Huỷ thay đổi</button><button class="btn" onclick="g46SavePlan()">💾 Lưu mục tiêu ' + T.year + '</button></div></div></div>';
    setTimeout(window.g46SetupSum, 0);
    return h;
  }
  function readDraft() {
    var y = draft(), g = function (id) { var e = document.getElementById(id); return e ? e.value : undefined; };
    if (g('g46s_kpi') === undefined) return y;
    y.kpi = mnum(g('g46s_kpi')); y.challengePct = pnum(g('g46s_ch')) || 125;
    y.months = MONTHS.map(function (_, i) { return mnum(g('g46s_m' + i)); });
    y.brands.forEach(function (b, bi) { b.name = (g('g46s_bn' + bi) || '').trim(); b.pct = pnum(g('g46s_bp' + bi)); if (!b.id) b.id = 'b' + Math.random().toString(36).slice(2, 7); (b.services || []).forEach(function (s, si) { s.name = (g('g46s_sn' + bi + '_' + si) || '').trim(); s.pct = pnum(g('g46s_sp' + bi + '_' + si)); s.avg = mnum(g('g46s_sa' + bi + '_' + si)); }); });
    y.people.forEach(function (p, i) { var u = g('g46s_pu' + i); p.userId = u ? (isNaN(+u) ? u : +u) : ''; p.name = (g('g46s_pn' + i) || '').trim(); p.weight = pnum(g('g46s_pw' + i)); p.brands = {}; y.brands.forEach(function (b) { var v = g('g46s_pb' + i + '_' + (b.id || b.name)); if (v !== undefined && v !== '') p.brands[b.id || b.name] = pnum(v); }); });
    y.mkt = { share: pnum(g('g46s_ms')), closeRate: pnum(g('g46s_mc')), leadCost: mnum(g('g46s_ml')) };
    return y;
  }
  window.g46SetupSum = function () {
    if (!document.getElementById('g46s_kpi')) return;
    readDraft(); // giữ số đang nhập trong bản nháp – vẽ lại khối (đồng bộ dữ liệu) không làm mất số
    var g = function (id) { var e = document.getElementById(id); return e ? mnum(e.value) : 0; };
    var ms = MONTHS.map(function (_, i) { return g('g46s_m' + i); }), tot = sum(ms), k = g('g46s_kpi');
    [0, 1, 2, 3].forEach(function (q) { var e = document.getElementById('g46s_q' + q); if (e) e.textContent = short(sum(ms.slice(q * 3, q * 3 + 3))); });
    var t = document.getElementById('g46s_total'); if (t) t.textContent = short(tot);
    var df = document.getElementById('g46s_diff'); if (df) df.innerHTML = k && Math.abs(k - tot) > 1 ? '<span class="g32-red">· chênh ' + short(tot - k) + ' so với KPI năm</span>' : (k ? '<span class="g32-green">· khớp KPI năm</span>' : '');
    var w = 0; for (var i = 0; i < 200; i++) { var e = document.getElementById('g46s_pw' + i); if (!e) break; var wv = pnum(e.value); w += wv; var pt = document.getElementById('g46s_pt' + i); if (pt) pt.textContent = wv ? 'Năm: ' + short((k || tot) * wv / 100) : ''; }
    var ws = document.getElementById('g46s_wsum'); if (ws) { ws.textContent = w + '%'; ws.className = Math.abs(w - 100) > 0.01 && w ? 'g32-red' : 'g32-green'; }
  };
  window.g46PickUser = function (i, el) { var n = document.getElementById('g46s_pn' + i); if (n && !n.value.trim() && el.value) n.value = el.options[el.selectedIndex].text; };
  function rerenderSetup() { var el = document.getElementById('g46-plan'); if (el) el.outerHTML = section(); }
  window.g46Even = function () { var y = readDraft(); if (!y.kpi) { notice('Nhập KPI mục tiêu năm trước'); return; } var base = Math.floor(y.kpi / 12 / 1e6) * 1e6; y.months = MONTHS.map(function (_, i) { return i < 11 ? base : y.kpi - base * 11; }); rerenderSetup(); };
  window.g46AddBrand = function () { var y = readDraft(); y.brands.push({ id: 'b' + Date.now().toString(36), name: '', pct: 0, services: [] }); rerenderSetup(); };
  window.g46DelBrand = function (i) { var y = readDraft(); y.brands.splice(i, 1); rerenderSetup(); };
  window.g46AddSvc = function (i) { var y = readDraft(); (y.brands[i].services = y.brands[i].services || []).push({ name: '', pct: 0, avg: 0 }); rerenderSetup(); };
  window.g46DelSvc = function (i, j) { var y = readDraft(); y.brands[i].services.splice(j, 1); rerenderSetup(); };
  window.g46AddPerson = function () { var y = readDraft(); y.people.push({ id: 'pp_' + Date.now().toString(36), name: '', userId: '', weight: 0, brands: {} }); rerenderSetup(); };
  window.g46DelPerson = function (i) { var y = readDraft(); y.people.splice(i, 1); rerenderSetup(); };
  window.g46Discard = function () { T.draft = null; rerenderSetup(); };
  window.g46SavePlan = function () {
    var y = readDraft();
    if (!y.kpi && !sum(y.months)) { notice('Nhập KPI năm hoặc KPI từng tháng'); return; }
    var bp = sum(y.brands.map(function (b) { return b.pct; })); if (y.brands.length && Math.abs(bp - 100) > 0.01) { notice('Tổng tỷ trọng brand đang là ' + bp + '% – cần đúng 100%'); return; }
    var bad = y.brands.find(function (b) { return (b.services || []).length && Math.abs(sum(b.services.map(function (s) { return s.pct; })) - 100) > 0.01; }); if (bad) { notice('Tỷ trọng dịch vụ của brand ' + (bad.name || '') + ' cần cộng lại 100%'); return; }
    var pw = sum(y.people.map(function (p) { return p.weight; })); if (pw > 100.01) { notice('Tổng tỷ trọng nhân viên ' + pw + '% vượt 100%'); return; }
    if (y.people.some(function (p) { return !p.name && !p.userId; })) { notice('Chọn tài khoản hoặc nhập tên cho mọi nhân viên'); return; }
    if (!y.kpi) y.kpi = sum(y.months);
    var v = JSON.parse(JSON.stringify(y)); delete v.year; v.updatedAt = new Date().toISOString(); v.by = G.me();
    plan().years[T.year] = v; T.draft = null; T.tab = 'company';
    save(); paint(); notice('Đã lưu mục tiêu doanh số ' + T.year + (pw && pw < 99.99 ? ' (đang phân bổ ' + pw + '% cho nhân viên)' : ''));
    flushThen(function () { T.key = ''; paint(); });
  };
  window.g46Year = function (y) { T.year = String(y); T.key = ''; T.draft = null; paint(); };
  window.g46Tab = function (t) { if (T.tab === 'setup' && t !== 'setup') readDraft(); T.tab = t; paint(); };
  window.g46View = function (v) { T.view = v; try { localStorage.setItem('g46.view', v); } catch (e) {} paint(); };
  window.g46Period = function (p) { T.period = p; paint(); };
  window.g46PM = function (i) { T.pm = i; paint(); };
  // lưu xong lên máy chủ rồi mới tải lại KPI (máy chủ tính theo dữ liệu đã lưu)
  function flushThen(fn) { var f = server && window.GokuSync && GokuSync.flush ? GokuSync.flush() : null; Promise.resolve(f).then(function () { setTimeout(fn, 300); }, fn); }
  // tooltip dùng chung cho biểu đồ
  (function () {
    var tip = null;
    document.addEventListener('mouseover', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
      if (!t || !t.closest('.g46-plan, .g46-mktpanel')) { if (tip) tip.style.display = 'none'; return; }
      if (!tip) { tip = document.createElement('div'); tip.className = 'g46-tip'; document.body.appendChild(tip); }
      tip.innerHTML = t.getAttribute('data-tip'); tip.style.display = 'block';
    });
    document.addEventListener('mousemove', function (e) { if (tip && tip.style.display === 'block') { var x = Math.min(window.innerWidth - tip.offsetWidth - 8, e.clientX + 14), y = e.clientY - tip.offsetHeight - 12; tip.style.left = x + 'px'; tip.style.top = (y < 8 ? e.clientY + 16 : y) + 'px'; } });
  })();
  function policyTab(d) {
    var p = SC.policy(state.commissionPolicy), ed = canPolicy();
    var r = function (i, k) { return ed ? '<input class="field g46-in" id="g46c_' + i + '_' + k + '" type="number" step="0.1" min="0" max="100" style="width:70px" value="' + E(p.tiers[i].rates[k]) + '">%' : '<b>' + p.tiers[i].rates[k] + '%</b>'; };
    var dirs = (G.users || []).filter(function (u) { return u.role === 'sales_director' && u.active !== false; });
    var h = '<div class="g46-pol"><table class="tbl g46-poltbl"><thead><tr><th>Mức doanh số (% KPI tháng)</th><th class="c t-new">NEW DEAL</th><th class="c t-renewal">RENEWAL</th><th class="c t-cross">CROSS-SELLING</th><th class="c">GĐ</th></tr></thead><tbody>' +
      p.tiers.map(function (t, i) { return '<tr><td>' + (ed ? '<input class="field g46-in" id="g46c_' + i + '_label" value="' + E(t.label) + '" style="width:170px"> từ <input class="field g46-in" id="g46c_' + i + '_from" type="number" style="width:64px" value="' + E(t.from) + '">% ' + (t.above ? '(vượt)' : '') : '<b>' + E(t.label) + '</b>') + '</td><td class="c">' + r(i, 'new') + '</td><td class="c">' + r(i, 'renewal') + '</td><td class="c">' + r(i, 'cross') + '</td>' + (i === 0 ? '<td class="c" rowspan="' + p.tiers.length + '">' + (ed ? '<input class="field g46-in" id="g46c_dir" type="number" step="0.1" style="width:64px" value="' + E(p.directorRate) + '">%' : '<b>' + p.directorRate + '%</b>') + '<div class="legend">mọi job</div></td>' : '') + '</tr>'; }).join('') + '</tbody></table>' +
      '<div class="g46-polnote"><b>Cách tính</b><ul><li>Doanh số hợp đồng ghi nhận theo tháng (1–31) khi có: hợp đồng bản cứng, bản scan hoặc tạm ứng thanh toán đợt 1.</li><li>Doanh số tính HH = giá trị trước VAT − chiết khấu − refund. Hoa hồng chi theo tiến độ tiền thực tế về công ty.</li><li>Khách chốt lần đầu = <b>New deal</b>. Chốt lại trong <b>' + (ed ? '<input class="field g46-in" id="g46c_renew" type="number" style="width:54px" value="' + p.renewalMonths + '">' : p.renewalMonths) + ' tháng</b> = Renewal; sau thời gian đó tính lại New deal. Cross-selling chọn trên hợp đồng.</li><li>Mức KPI xét theo: ' + (ed ? '<select class="field g46-in" id="g46c_basis"><option value="personal"' + (p.tierBasis === 'personal' ? ' selected' : '') + '>KPI cá nhân của Sales</option><option value="company"' + (p.tierBasis === 'company' ? ' selected' : '') + '>KPI tổng công ty</option></select>' : (p.tierBasis === 'company' ? 'KPI tổng công ty' : 'KPI cá nhân của Sales')) + '.</li>' +
      '<li>Giám đốc kinh doanh hưởng ' + p.directorRate + '% trên mọi job' + (dirs.length ? ' (' + dirs.map(function (u) { return E(u.name); }).join(', ') + ')' : ' (tài khoản vai trò Sales Director)') + '.</li>' +
      '<li>Hiển thị: Sales chỉ xem hoa hồng của mình, Marketing chỉ xem hoa hồng Marketing. Quản trị không xem số tiền hoa hồng từng người. ' + (ed ? '<label><input type="checkbox" id="g46c_acc"' + (p.accountantSees ? ' checked' : '') + '> Kế toán xem để chi trả</label>' : (p.accountantSees ? 'Kế toán xem để chi trả.' : '')) + '</li>' +
      '<li>Ban giám đốc (BOD) đứng tên cơ hội: doanh số luôn tính đầy đủ vào KPI và báo cáo theo người; hoa hồng Sales ' + (ed ? '<label><input type="checkbox" id="g46c_bod"' + (p.bodCommission ? ' checked' : '') + '> tính cho BOD như Sales</label> (mặc định không tính)' : (p.bodCommission ? 'tính như Sales.' : 'không tính (Admin bật trong chính sách nếu cần).')) + '</li></ul></div></div>' +
      (ed ? '<div class="g32-actions"><span class="g32-muted">' + (p.updatedAt ? 'Cập nhật ' + new Date(p.updatedAt).toLocaleString('vi-VN') + ' · ' + E(p.by) : 'Đang dùng chính sách mặc định theo file anh gửi') + '</span><button class="btn" onclick="g46SavePolicy()">💾 Lưu chính sách</button></div>' : '');
    return h;
  }
  window.g46SavePolicy = function () {
    var p = SC.policy(state.commissionPolicy), g = function (id) { var e = document.getElementById(id); return e ? (e.type === 'checkbox' ? e.checked : e.value) : undefined; };
    p.tiers.forEach(function (t, i) { t.label = (g('g46c_' + i + '_label') || t.label).trim(); t.from = num(g('g46c_' + i + '_from')); ['new', 'renewal', 'cross'].forEach(function (k) { t.rates[k] = num(g('g46c_' + i + '_' + k)); }); });
    p.directorRate = num(g('g46c_dir')); p.renewalMonths = num(g('g46c_renew')) || 9; p.tierBasis = g('g46c_basis') || 'personal'; p.accountantSees = !!g('g46c_acc'); p.bodCommission = !!g('g46c_bod');
    p.updatedAt = new Date().toISOString(); p.by = G.me();
    state.commissionPolicy = p; save(); paint(); notice('Đã lưu chính sách hoa hồng – áp dụng ngay cho mọi hợp đồng.'); flushThen(function () { T.key = ''; paint(); });
  };
  window.g46ApplyMkt = function () {
    var mk = SC.mktTargets(state.salesPlan || {}, T.year), now = new Date().toISOString(), n = 0;
    state.mktGoals = Array.isArray(state.mktGoals) ? state.mktGoals : [];
    mk.forEach(function (b) { b.months.forEach(function (x, i) {
      var month = T.year + '-' + String(i + 1).padStart(2, '0'), id = 'mg_plan_' + month + '_' + (b.id || b.brand);
      if (month < today().slice(0, 7)) return; // không sửa mục tiêu tháng đã qua
      var g = state.mktGoals.find(function (z) { return z.id === id; });
      var v = { id: id, month: month, owner: '', brand: b.brand, leads: x.leads, customers: x.customers, revenue: x.revenue, budget: x.budget || (g && g.budget) || 0, fromPlan: true, updatedAt: now, by: G.me() };
      if (g) Object.assign(g, v); else state.mktGoals.unshift(v); n++;
    }); });
    save(); notice('Đã cập nhật ' + n + ' mục tiêu tháng cho Phòng Marketing (theo brand, từ tháng hiện tại).');
  };

  // ---------- Phòng Marketing → Mục tiêu: khối "theo kế hoạch doanh số" ----------
  var MK = { data: null, key: '' };
  function mktPanel() {
    var y = today().slice(0, 4), k = y + '|' + JSON.stringify(state.salesPlan || {}).length;
    var d = null;
    if (!server) d = { ok: true, plan: SC.yearPlan(state.salesPlan || {}, y), mkt: SC.mktTargets(state.salesPlan || {}, y) };
    else { if (MK.key !== k) { MK.key = k; G.api('/api/sales/kpi?year=' + y).then(function (r) { MK.data = r.ok ? r.data : null; mktPaint(true); }); } d = MK.data; }
    if (!d || !d.mkt || !d.mkt.length || !(d.plan && (d.plan.kpi || (d.plan.months || []).some(Boolean)))) return '';
    var m = Number(today().slice(5, 7)) - 1;
    var rows = d.mkt.map(function (b) { var x = b.months[m]; return '<tr><td><span class="v41-brand">' + E(b.brand) + '</span></td><td class="r"><b>' + short(x.revenue) + '</b></td><td class="r">' + VND(x.customers) + '</td><td class="r">' + VND(x.leads) + '</td>' + (x.budget ? '<td class="r">' + short(x.budget) + '</td>' : '<td class="r g32-muted">—</td>') + '</tr>'; }).join('');
    var mgr = server ? ['admin', 'bod', 'mkt_lead'].indexOf(role()) >= 0 : true;
    return '<div class="v41-card g46-mktpanel" id="g46-mktpanel"><div class="between"><div><h3>🎯 Mục tiêu theo kế hoạch doanh số ' + y + ' · tháng ' + (m + 1) + '</h3><p class="g32-muted">Kế hoạch kinh doanh giao ' + (d.plan.mkt ? d.plan.mkt.share : 40) + '% doanh số đến từ Lead Marketing, tỷ lệ chốt dự kiến ' + (d.plan.mkt ? d.plan.mkt.closeRate : 20) + '%. Chiến lược MKT bám theo số này.</p></div>' + (mgr ? '<button class="btn" onclick="g46ApplyMktHere()">→ Cập nhật mục tiêu tháng từ kế hoạch</button>' : '') + '</div>' +
      '<div class="g32-tablewrap"><table class="g32-table v41-tbl"><thead><tr><th>Brand</th><th class="r">Doanh số từ Lead MKT</th><th class="r">Khách cần chốt</th><th class="r">Lead cần có</th><th class="r">Ngân sách dự kiến</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }
  window.g46ApplyMktHere = function () { var y0 = T.year; T.year = today().slice(0, 4); window.g46ApplyMkt(); T.year = y0; render(); };
  function mktPaint(force) {
    if (page !== 'marketing') return;
    var on = document.querySelector('.v41-tabs button.on'); if (!on || !/Mục tiêu/.test(on.textContent)) return;
    var c = document.querySelector('main .content'); if (!c) return;
    var old = document.getElementById('g46-mktpanel'), h = mktPanel();
    if (old) { if (force) old.outerHTML = h || ''; return; }
    if (!h) return;
    var first = c.querySelector('.v41-card'); var div = document.createElement('div'); div.innerHTML = h;
    if (first && first.parentNode) first.parentNode.insertBefore(div.firstChild, first); else c.appendChild(div.firstChild);
  }

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    if (typeof page === 'undefined') return;
    if (page === 'dashboard' && !document.getElementById('g46-plan')) {
      if (server && /^mkt_|^production|^project_admin/.test(role() || '')) return;
      var c = document.querySelector('main .content'); if (!c) return;
      var anchor = document.getElementById('g32-dash') || c.querySelector('.cards');
      var div = document.createElement('div'); div.innerHTML = section();
      if (!div.firstChild) return;
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(div.firstChild, anchor.nextSibling); else c.appendChild(div.firstChild);
    }
    if (page === 'marketing') mktPaint();
  });
  G.salesTargets = { section: section, reload: function () { T.key = ''; paint(); } };
})();
