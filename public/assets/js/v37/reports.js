/* Goku CRM V3.7 · Báo cáo thống nhất (một mẫu duy nhất, thay các phiên bản báo cáo cũ)
   Dữ liệu đã được máy chủ lọc theo phạm vi: nhân viên chỉ thấy doanh số của chính mình,
   trưởng phòng thấy nhân sự trong phòng, Giám đốc kinh doanh / Admin thấy toàn công ty. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server', U = G.user || {};
  var E = G.esc;
  G.v37report = true;
  var f = { period: 'year', month: new Date().toISOString().slice(0, 7), year: String(new Date().getFullYear()), person: '' };
  var WON = ['Chốt', 'Hoàn thành'];
  var STAGES = ['Brief', 'Báo giá', 'Chờ chốt', 'Chốt', 'Hoàn thành'];
  var n = function (v) { return Number(v) || 0; };
  var VND = function (v) { return (Math.round(n(v))).toLocaleString('vi-VN') + ' đ'; };
  var shortM = function (v) { v = n(v); return v >= 1e9 ? (v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' tỷ' : (v / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 0 }) + ' tr'; };
  var net = function (d) { return Math.max(0, n(d.price) + n(d.acceptanceAdjust) - n(d.discount) - n(d.refund)); }; // V5.1: + phát sinh nghiệm thu
  function dateOf(x, kind) {
    var v = kind === 'deal' ? (WON.indexOf(x.status) >= 0 ? (x.closedAt || x.created || x.createdAt) : (x.created || x.createdAt)) : kind === 'receipt' ? (x.date || x.confirmedAt || x.createdAt) : (x.created || x.createdAt);
    if (!v && kind === 'deal' && x.year) v = x.year + '-01-01';
    return String(v || '').slice(0, 10);
  }
  function inPeriod(dt) {
    if (f.period === 'all') return true;
    if (!dt) return f.period === 'year' && false;
    if (f.period === 'month') return dt.slice(0, 7) === f.month;
    if (f.period === 'quarter') { var y = f.month.slice(0, 4), q = Math.floor((+f.month.slice(5, 7) - 1) / 3); return dt.slice(0, 4) === y && Math.floor((+dt.slice(5, 7) - 1) / 3) === q; }
    return dt.slice(0, 4) === f.year;
  }
  var level = function () { return G.scopeLevel ? G.scopeLevel('deals') : 'all'; };
  function scopeTitle() {
    var lv = level();
    return lv === 'own' ? 'Doanh số của ' + (G.me ? G.me() : 'tôi') : lv === 'team' ? 'Doanh số phòng' + (U.team ? ' ' + U.team : '') : 'Doanh số toàn công ty';
  }
  function periodLabel() {
    if (f.period === 'all') return 'Toàn thời gian';
    if (f.period === 'month') return 'Tháng ' + f.month.slice(5, 7) + '/' + f.month.slice(0, 4);
    if (f.period === 'quarter') return 'Quý ' + (Math.floor((+f.month.slice(5, 7) - 1) / 3) + 1) + '/' + f.month.slice(0, 4);
    return 'Năm ' + f.year;
  }
  function metric(t, v, sub, ic) { return '<div class="card v37-metric"><span>' + E(t) + ' <b>' + (ic || '') + '</b></span><strong>' + v + '</strong><small>' + sub + '</small></div>'; }
  function bar(label, val, max, right) { return '<div class="v37-bar"><span>' + E(label) + '</span><div><i style="width:' + (max ? Math.max(2, 100 * val / max) : 0) + '%"></i></div><b>' + right + '</b></div>'; }

  function report() {
    var lv = level();
    var deals = (state.deals || []).filter(function (d) { return !f.person || (d.sales || 'Chưa giao') === f.person; });
    var contracts = (state.contracts || []).filter(function (c) { return !f.person || (c.sales || '') === f.person; });
    var cIds = {}; contracts.forEach(function (c) { cIds[c.id] = c; });
    var receipts = (state.receipts || []).filter(function (r) { return cIds[r.contractId] && r.status === 'Đã xác nhận'; });
    var leads = (state.leads || []).filter(function (l) { return !f.person || l.sales === f.person; });
    var dIn = deals.filter(function (d) { return inPeriod(dateOf(d, 'deal')); });
    var won = dIn.filter(function (d) { return WON.indexOf(d.status) >= 0; });
    var wonValue = won.reduce(function (s, d) { return s + net(d); }, 0);
    var paid = receipts.filter(function (r) { return inPeriod(dateOf(r, 'receipt')); }).reduce(function (s, r) { return s + n(r.amount); }, 0);
    var activeC = contracts.filter(function (c) { return c.status !== 'Đã huỷ' && c.status !== 'Nháp'; });
    var contractTotal = activeC.reduce(function (s, c) { return s + n(c.total); }, 0);
    var collectedAll = activeC.reduce(function (s, c) { return s + (G.revenue ? G.revenue.collected(c) : 0); }, 0);
    var open = deals.filter(function (d) { return WON.indexOf(d.status) < 0; });
    var pipeline = open.reduce(function (s, d) { return s + net(d); }, 0);
    var people = {};
    var me = G.me ? G.me() : '';
    var add = function (name) { name = name || 'Chưa giao'; return people[name] = people[name] || { name: name, deals: 0, won: 0, value: 0, paid: 0, pipe: 0 }; };
    if (lv === 'own' && me) add(me);
    dIn.forEach(function (d) { var p = add(d.sales); p.deals++; if (WON.indexOf(d.status) >= 0) { p.won++; p.value += net(d); } });
    open.forEach(function (d) { add(d.sales).pipe += net(d); });
    receipts.forEach(function (r) { if (inPeriod(dateOf(r, 'receipt'))) add((cIds[r.contractId] || {}).sales).paid += n(r.amount); });
    var target = state.target || {};
    var factor = f.period === 'month' ? 1 / 12 : f.period === 'quarter' ? 1 / 4 : f.period === 'all' ? 0 : 1;
    var rows = Object.keys(people).map(function (k) { var p = people[k]; p.target = n(target[p.name]) * factor; return p; }).sort(function (a, b) { return b.value - a.value; });
    var targetSum = rows.reduce(function (s, p) { return s + p.target; }, 0);
    var allNames = Array.from(new Set((state.deals || []).map(function (d) { return d.sales || 'Chưa giao'; })));
    // theo tháng trong năm
    var yr = f.period === 'year' ? f.year : f.month.slice(0, 4);
    var months = []; for (var i = 1; i <= 12; i++) months.push({ m: yr + '-' + String(i).padStart(2, '0'), v: 0 });
    deals.forEach(function (d) { if (WON.indexOf(d.status) < 0 || !(d.closedAt || d.created || d.createdAt)) return; var dt = dateOf(d, 'deal').slice(0, 7); var x = months.find(function (o) { return o.m === dt; }); if (x) x.v += net(d); });
    var maxM = Math.max.apply(null, months.map(function (o) { return o.v; }).concat([1]));
    var stages = STAGES.map(function (s) { var a = dIn.filter(function (d) { return d.status === s; }); return { s: s, c: a.length, v: a.reduce(function (t, d) { return t + net(d); }, 0) }; });
    var maxS = Math.max.apply(null, stages.map(function (x) { return x.c; }).concat([1]));
    var lIn = leads.filter(function (l) { return inPeriod(dateOf(l, 'lead')); });
    var src = {}; lIn.forEach(function (l) { var k = l.source || 'Khác'; src[k] = src[k] || { t: 0, c: 0 }; src[k].t++; if (l.status === 'Đã chuyển đổi' || l.convertedDealId) src[k].c++; });
    var srcRows = Object.keys(src).map(function (k) { return { k: k, t: src[k].t, c: src[k].c }; }).sort(function (a, b) { return b.t - a.t; });
    var maxL = Math.max.apply(null, srcRows.map(function (x) { return x.t; }).concat([1]));
    var showLeads = (G.scopeLevel ? G.scopeLevel('leads') : 'all') !== 'none';
    var years = Array.from(new Set((state.deals || []).map(function (d) { return dateOf(d, 'deal').slice(0, 4); }).filter(Boolean).concat([String(new Date().getFullYear())]))).sort().reverse();

    return '<div class="hrow"><div><h1 class="title">Báo cáo</h1><p class="sub">' + E(scopeTitle()) + ' · ' + E(periodLabel()) + '</p></div>' +
      '<div class="tools v37-rtools"><select class="field" onchange="v37RP(\'period\',this.value)">' + [['month', 'Theo tháng'], ['quarter', 'Theo quý'], ['year', 'Theo năm'], ['all', 'Toàn thời gian']].map(function (o) { return '<option value="' + o[0] + '"' + (f.period === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      (f.period === 'month' || f.period === 'quarter' ? '<input class="field" type="month" value="' + E(f.month) + '" onchange="v37RP(\'month\',this.value)">' : f.period === 'year' ? '<select class="field" onchange="v37RP(\'year\',this.value)">' + years.map(function (y) { return '<option' + (y === f.year ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select>' : '') +
      (lv !== 'own' && allNames.length > 1 ? '<select class="field" onchange="v37RP(\'person\',this.value)"><option value="">Tất cả nhân sự</option>' + allNames.map(function (x) { return '<option' + (x === f.person ? ' selected' : '') + '>' + E(x) + '</option>'; }).join('') + '</select>' : '') +
      '</div></div>' +
      '<div class="cards v37-cards">' +
      metric('Doanh số chốt', shortM(wonValue), won.length + ' cơ hội chốt · trước VAT', '♛') +
      metric('Đã thu', shortM(paid), 'Phiếu thu đã xác nhận trong kỳ', '▧') +
      metric('Đang theo đuổi', shortM(pipeline), open.length + ' cơ hội chưa chốt', '◎') +
      metric(targetSum ? 'Đạt chỉ tiêu' : 'Tỷ lệ chốt', targetSum ? Math.round(100 * wonValue / targetSum) + '%' : (dIn.length ? Math.round(100 * won.length / dIn.length) + '%' : '—'), targetSum ? 'Chỉ tiêu ' + shortM(targetSum) : won.length + '/' + dIn.length + ' cơ hội trong kỳ', '↗') +
      '</div>' +
      '<div class="v37-grid2"><div class="card"><h3>Doanh số chốt theo tháng · ' + E(yr) + '</h3><div class="v37-months">' + months.map(function (o) { return '<div title="' + E(VND(o.v)) + '"><i style="height:' + Math.max(2, 100 * o.v / maxM) + '%"></i><span>' + o.m.slice(5) + '</span></div>'; }).join('') + '</div></div>' +
      '<div class="card"><h3>Phễu cơ hội trong kỳ</h3>' + stages.map(function (x) { return bar(x.s, x.c, maxS, x.c + ' · ' + shortM(x.v)); }).join('') + '</div></div>' +
      '<div class="card" style="margin-top:18px"><div class="between"><h3>' + (lv === 'own' ? 'Kết quả của tôi' : 'Theo nhân sự') + '</h3><span class="legend">Hợp đồng hiệu lực: ' + VND(contractTotal) + ' · đã thu ' + VND(collectedAll) + '</span></div>' +
      '<div class="tblwrap"><table class="tbl"><thead><tr><th>Nhân sự</th><th class="r">Cơ hội trong kỳ</th><th class="r">Đã chốt</th><th class="r">Doanh số chốt</th><th class="r">Đã thu</th><th class="r">Đang theo đuổi</th><th class="r">Chỉ tiêu</th><th class="r">% đạt</th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (p) { return '<tr><td><b>' + E(p.name) + '</b></td><td class="r">' + p.deals + '</td><td class="r">' + p.won + '</td><td class="r">' + VND(p.value) + '</td><td class="r">' + VND(p.paid) + '</td><td class="r">' + VND(p.pipe) + '</td><td class="r">' + (p.target ? VND(p.target) : '—') + '</td><td class="r">' + (p.target ? Math.round(100 * p.value / p.target) + '%' : '—') + '</td></tr>'; }).join('') : '<tr><td colspan="8" class="legend" style="text-align:center">Chưa có dữ liệu trong kỳ.</td></tr>') +
      '</tbody></table></div></div>' +
      (showLeads && srcRows.length ? '<div class="card" style="margin-top:18px"><h3>Lead theo nguồn · ' + lIn.length + ' Lead trong kỳ</h3>' + srcRows.map(function (x) { return bar(x.k, x.t, maxL, x.t + ' Lead · ' + (x.t ? Math.round(100 * x.c / x.t) : 0) + '% chuyển đổi'); }).join('') + '</div>' : '') +
      (G.commissionReport && (state.contracts || []).length ? '<div style="margin-top:18px">' + G.commissionReport() + '</div>' : '');
  }
  window.reports = function () { try { return report(); } catch (e) { console.error(e); return '<div class="card">Không dựng được báo cáo: ' + E(e.message) + '</div>'; } };
  try { reports = window.reports; } catch (e) {}
  window.v37RP = function (k, v) { f[k] = v; if (k === 'month' && v) f.year = v.slice(0, 4); render(); };
})();
