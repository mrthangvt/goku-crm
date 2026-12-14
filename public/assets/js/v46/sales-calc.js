/* Goku CRM V4.6 · Kế hoạch doanh số, KPI & hoa hồng Sales theo chính sách (dùng chung máy chủ và giao diện)
   - Doanh số tính hoa hồng của 1 job = Giá trị HĐ trước VAT (đã trừ chiết khấu) − Refund.
   - Doanh số được ghi nhận vào THÁNG (1–31) khi có: hợp đồng đã ký (bản cứng / bản scan) hoặc tiền tạm ứng đợt 1.
   - Tỷ lệ hoa hồng = theo mức đạt KPI của tháng ghi nhận (Dưới 80% / Đạt KPI / Trên 100%) × loại job (New deal / Renewal / Cross-selling).
   - Khách chốt lần đầu = New deal; chốt lại trong N tháng (mặc định 9) = Renewal; sau N tháng = New deal.
   - Hoa hồng chi theo tiến độ tiền thực tế về công ty (phiếu thu đã xác nhận). Giám đốc kinh doanh hưởng thêm % trên mọi job. */
(function (root) {
  'use strict';
  var num = function (v) { var n = Number(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isFinite(n) ? n : 0; };
  var list = function (v) { return Array.isArray(v) ? v : []; };
  var norm = function (v) { return String(v == null ? '' : v).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').trim().toLowerCase().replace(/\s+/g, ' '); };
  var TYPES = { new: 'New deal', renewal: 'Renewal', cross: 'Cross-selling' };
  var SIGNED = ['Đã ký', 'Đang thực hiện', 'Hoàn thành'];
  var DEFAULT_POLICY = {
    enabled: true,
    tiers: [
      { from: 0, label: 'Dưới 80% KPI', rates: { new: 9, renewal: 6, cross: 7 } },
      { from: 80, label: 'Đạt KPI (80–100%)', rates: { new: 10, renewal: 7, cross: 8 } },
      { from: 100, above: true, label: 'Trên 100% KPI', rates: { new: 11, renewal: 8, cross: 9 } }
    ],
    directorRate: 1.5, directorIds: [], renewalMonths: 9, tierBasis: 'personal', noTargetTier: 0, accountantSees: true
  };
  function policy(p) {
    p = p && typeof p === 'object' ? p : {};
    var tiers = list(p.tiers).length ? p.tiers : DEFAULT_POLICY.tiers;
    return {
      enabled: p.enabled !== false,
      tiers: tiers.map(function (t) { return { from: num(t.from), above: !!t.above, label: String(t.label || ''), rates: { new: num((t.rates || {}).new), renewal: num((t.rates || {}).renewal), cross: num((t.rates || {}).cross) } }; }).sort(function (a, b) { return a.from - b.from; }),
      directorRate: p.directorRate == null || p.directorRate === '' ? DEFAULT_POLICY.directorRate : num(p.directorRate),
      directorIds: list(p.directorIds).map(String),
      renewalMonths: p.renewalMonths == null || p.renewalMonths === '' ? 9 : Math.max(0, num(p.renewalMonths)),
      tierBasis: p.tierBasis === 'company' ? 'company' : 'personal',
      noTargetTier: Math.max(0, Math.min(tiers.length - 1, num(p.noTargetTier))),
      accountantSees: p.accountantSees !== false, adminSees: p.adminSees === true,
      // V5.4: Ban giám đốc đứng tên cơ hội vẫn tính đủ doanh số; hoa hồng Sales chỉ tính khi Admin bật trong chính sách (mặc định KHÔNG)
      bodCommission: p.bodCommission === true,
      updatedAt: p.updatedAt || '', by: p.by || ''
    };
  }
  function tierFor(pol, pct) {
    var idx = 0;
    pol.tiers.forEach(function (t, i) { if (t.above ? pct > t.from : pct >= t.from) idx = i; });
    return idx;
  }

  // ---------- Kế hoạch doanh số ----------
  var DEFAULT_BRANDS = [
    { id: 'kame', name: 'Kame', pct: 20, services: [{ name: 'Ảnh', pct: 60, avg: 25000000 }, { name: 'Phim', pct: 40, avg: 30000000 }] },
    { id: 'goku', name: 'Goku', pct: 80, services: [{ name: 'Ảnh', pct: 25, avg: 50000000 }, { name: 'Tour 360', pct: 50, avg: 400000000 }, { name: 'Phim', pct: 5, avg: 100000000 }, { name: 'UE', pct: 20, avg: 800000000 }] }
  ];
  function yearPlan(plan, year) {
    var y = plan && plan.years && plan.years[String(year)];
    y = y && typeof y === 'object' ? y : {};
    var kpi = num(y.kpi);
    var months = list(y.months).length === 12 ? y.months.map(num) : null;
    if (!months) months = Array.apply(null, Array(12)).map(function () { return kpi ? Math.round(kpi / 12) : 0; });
    var sum = months.reduce(function (a, b) { return a + b; }, 0);
    return {
      year: String(year), kpi: kpi || sum, monthsSum: sum, months: months,
      challengePct: y.challengePct == null || y.challengePct === '' ? 125 : num(y.challengePct),
      brands: list(y.brands), // không tự điền số mẫu – người dùng tự nhập cơ cấu brand / dịch vụ
      people: list(y.people),
      mkt: Object.assign({ share: 40, closeRate: 20, leadCost: 0 }, y.mkt || {}),
      updatedAt: y.updatedAt || '', by: y.by || ''
    };
  }
  function personOf(yp, who) {
    var n = norm(who && (who.name || who)), id = who && who.id != null ? String(who.id) : '';
    for (var i = 0; i < yp.people.length; i++) { var p = yp.people[i]; if ((id && p.userId != null && String(p.userId) === id) || (n && norm(p.name) === n)) return p; }
    return null;
  }
  function monthTarget(plan, ym, who) {
    var y = ym.slice(0, 4), m = Number(ym.slice(5, 7)) - 1;
    var yp = yearPlan(plan, y), t = yp.months[m] || 0;
    if (!who) return t;
    var p = personOf(yp, who);
    return p ? Math.round(t * num(p.weight) / 100) : 0;
  }
  /** Phân bổ mục tiêu tháng theo brand / dịch vụ (cả công ty hoặc 1 nhân sự) */
  function breakdown(plan, year, who) {
    var yp = yearPlan(plan, year), p = who ? personOf(yp, who) : null, w = who ? (p ? num(p.weight) / 100 : 0) : 1;
    return yp.brands.map(function (b) {
      var bp = p && p.brands && p.brands[b.id || b.name] != null && p.brands[b.id || b.name] !== '' ? num(p.brands[b.id || b.name]) : num(b.pct);
      var months = yp.months.map(function (t) { return Math.round(t * w * bp / 100); });
      return { id: b.id || b.name, name: b.name, pct: bp, months: months, total: months.reduce(function (a, x) { return a + x; }, 0),
        services: list(b.services).map(function (s) {
          var key = (b.id || b.name) + '|' + s.name, sp = p && p.services && p.services[key] != null && p.services[key] !== '' ? num(p.services[key]) : num(s.pct);
          var sm = months.map(function (x) { return Math.round(x * sp / 100); }), tot = sm.reduce(function (a, x) { return a + x; }, 0);
          return { name: s.name, pct: sp, avg: num(s.avg), months: sm, total: tot, count: num(s.avg) ? Math.round(tot / num(s.avg) * 100) / 100 : 0 };
        }) };
    });
  }
  /** Mục tiêu Marketing tương ứng: doanh số từ Lead MKT, số khách cần chốt, số Lead cần có (theo brand) */
  function mktTargets(plan, year) {
    var yp = yearPlan(plan, year), share = num(yp.mkt.share) / 100, cr = num(yp.mkt.closeRate) / 100;
    return breakdown(plan, year).map(function (b) {
      // số khách = Σ (doanh số từng dịch vụ ÷ giá trị HĐ TB của dịch vụ đó)
      var perUnit = 0, tot = 0; b.services.forEach(function (s) { if (s.avg) { perUnit += (s.pct / 100) / s.avg; tot += s.pct; } });
      var avg = perUnit ? (tot / 100) / perUnit : 0;
      var months = b.months.map(function (t) { var rev = Math.round(t * share), cus = perUnit ? Math.ceil(rev * perUnit) : 0; return { revenue: rev, customers: cus, leads: cr ? Math.ceil(cus / cr) : 0, budget: num(yp.mkt.leadCost) && cr ? Math.ceil(cus / cr) * num(yp.mkt.leadCost) : 0 }; });
      return { brand: b.name, id: b.id, avg: Math.round(avg), months: months };
    });
  }

  // ---------- Hợp đồng ----------
  function base(c) { return Math.max(0, num(c.value) - num(c.refund)); }
  function active(c) { return c && c.status !== 'Nháp' && c.status !== 'Đã huỷ'; }
  function confirmed(receipts, c) { return list(receipts).filter(function (r) { return String(r.contractId) === String(c.id) && r.status === 'Đã xác nhận'; }); }
  function rDate(r) { return String(r.receivedDate || r.date || r.confirmedAt || '').slice(0, 10); }
  /** Ngày ghi nhận doanh số: ngày ký HĐ (bản cứng / scan) hoặc ngày tiền tạm ứng đợt 1 về – lấy mốc sớm nhất */
  function recognized(c, receipts) {
    if (!active(c)) return '';
    var ds = [];
    if (c.contractType !== 'nocontract' && SIGNED.indexOf(c.status) >= 0 && c.signDate) ds.push(String(c.signDate).slice(0, 10));
    var rs = confirmed(receipts, c).map(rDate).filter(Boolean).sort();
    if (rs[0]) ds.push(rs[0]);
    if (!ds.length && c.contractType === 'nocontract' && c.signDate) ds.push(String(c.signDate).slice(0, 10));
    return ds.sort()[0] || '';
  }
  function monthsBetween(a, b) { var x = new Date(a + 'T00:00:00Z'), y = new Date(b + 'T00:00:00Z'); return (y.getUTCFullYear() - x.getUTCFullYear()) * 12 + (y.getUTCMonth() - x.getUTCMonth()) + (y.getUTCDate() < x.getUTCDate() ? -1 : 0); }
  function dealType(c, all, receipts, pol) {
    if (TYPES[c.dealType]) return { type: c.dealType, auto: false };
    var me = recognized(c, receipts) || String(c.signDate || c.createdAt || '').slice(0, 10), cus = norm(c.customer);
    if (!cus || !me) return { type: 'new', auto: true };
    var prev = list(all).filter(function (x) { return x.id !== c.id && active(x) && norm(x.customer) === cus; }).map(function (x) { return recognized(x, receipts) || String(x.signDate || '').slice(0, 10); }).filter(function (d) { return d && d < me; }).sort().pop();
    if (prev && monthsBetween(prev, me) < pol.renewalMonths) return { type: 'renewal', auto: true, prev: prev };
    return { type: 'new', auto: true, prev: prev || '' };
  }

  /**
   * o: {contracts, receipts, plan, policy, users, payouts, from, to}
   * Trả về các dòng hoa hồng (Sales + Giám đốc), thống kê KPI theo tháng / nhân sự.
   */
  function compute(o) {
    var pol = policy(o.policy), contracts = list(o.contracts), receipts = list(o.receipts), users = list(o.users), plan = o.plan || {};
    var from = o.from || '', to = o.to || '';
    var inRange = function (d) { return d && (!from || d >= from) && (!to || d <= to); };
    var userBy = function (name) { var n = norm(name); for (var i = 0; i < users.length; i++) if (norm(users[i].name) === n || norm(users[i].username) === n) return users[i]; return null; };
    var directors = users.filter(function (u) { return u.active !== 0 && u.active !== false && (pol.directorIds.length ? pol.directorIds.indexOf(String(u.id)) >= 0 : u.role === 'sales_director'); });
    // 1) doanh số ghi nhận theo tháng × nhân sự
    var jobs = contracts.filter(active).map(function (c) {
      var rec = recognized(c, receipts), t = dealType(c, contracts, receipts, pol), rs = confirmed(receipts, c);
      var total = num(c.total) || num(c.value), b = base(c), factor = total > 0 ? b / total : 0;
      return { c: c, rec: rec, month: rec.slice(0, 7), type: t.type, typeAuto: t.auto, prevDeal: t.prev || '', base: b, total: total, factor: factor, rs: rs,
        collected: rs.reduce(function (s, r) { return s + num(r.amount); }, 0) };
    });
    var monthRev = {}, companyRev = {};
    jobs.forEach(function (j) { if (!j.month) return; var k = j.month + '|' + norm(j.c.sales); monthRev[k] = (monthRev[k] || 0) + j.base; companyRev[j.month] = (companyRev[j.month] || 0) + j.base; });
    var tierCache = {};
    function tierOf(month, sales) {
      var k = month + '|' + norm(sales); if (tierCache[k]) return tierCache[k];
      var u = userBy(sales), rev, tgt;
      if (pol.tierBasis === 'company') { rev = companyRev[month] || 0; tgt = monthTarget(plan, month); }
      else { rev = monthRev[k] || 0; tgt = monthTarget(plan, month, u ? { id: u.id, name: u.name } : sales); }
      var pct = tgt > 0 ? rev / tgt * 100 : null, idx = pct == null ? pol.noTargetTier : tierFor(pol, pct);
      return (tierCache[k] = { revenue: rev, target: tgt, pct: pct, tier: idx, label: (pol.tiers[idx] || {}).label || '' });
    }
    var rows = [];
    jobs.forEach(function (j) {
      var c = j.c, sU = userBy(c.sales);
      var period = j.rs.filter(function (r) { return inRange(rDate(r)); }).reduce(function (s, r) { return s + num(r.amount); }, 0);
      var ratio = j.total > 0 ? Math.min(1, j.collected / j.total) : 0;
      var kpi = j.month ? tierOf(j.month, c.sales) : { revenue: 0, target: 0, pct: null, tier: pol.noTargetTier, label: 'Chưa ghi nhận doanh số' };
      var rate = j.month ? ((pol.tiers[kpi.tier] || { rates: {} }).rates[j.type] || 0) : 0;
      // V5.1: Sales Director chốt % riêng cho hợp đồng → dùng % đó thay cho bậc KPI
      var fixed = c.commissionRateSource === 'director' && c.commissionRate !== '' && c.commissionRate != null && isFinite(Number(c.commissionRate));
      if (fixed) rate = Math.max(0, Math.min(100, Number(c.commissionRate)));
      var common = { contractId: c.id, code: c.code || '', customer: c.customer || '', name: c.name || '', contractType: c.contractType || 'contract', recognized: j.rec, month: j.month, type: j.type, typeLabel: TYPES[j.type], typeAuto: j.typeAuto, prevDeal: j.prevDeal,
        value: num(c.value), discount: num(c.discount), refund: num(c.refund), base: j.base, total: j.total, ratio: ratio, collected: j.collected, lastPaid: j.rs.map(rDate).sort().pop() || '' };
      if (c.sales && pol.enabled && !(sU && sU.role === 'bod' && !pol.bodCommission)) rows.push(Object.assign({ kind: 'Sales', person: c.sales, personId: sU ? sU.id : null, kpiRevenue: kpi.revenue, kpiTarget: kpi.target, kpiPct: kpi.pct == null ? null : Math.round(kpi.pct * 10) / 10, tier: kpi.tier, tierLabel: fixed ? 'Sales Director chốt ' + rate + '%' : kpi.label, rateFixed: fixed, rate: rate,
        planned: Math.round(j.base * rate / 100), earned: Math.round(j.collected * j.factor * rate / 100), earnedPeriod: Math.round(period * j.factor * rate / 100) }, common));
      if (pol.enabled && pol.directorRate > 0 && j.month) directors.forEach(function (d) {
        rows.push(Object.assign({ kind: 'Giám đốc', person: d.name, personId: d.id, rate: pol.directorRate, tierLabel: 'Hoa hồng GĐ trên mọi job', planned: Math.round(j.base * pol.directorRate / 100), earned: Math.round(j.collected * j.factor * pol.directorRate / 100), earnedPeriod: Math.round(period * j.factor * pol.directorRate / 100), sales: c.sales }, common));
      });
    });
    // 2) tổng theo người
    var people = {};
    rows.forEach(function (r) {
      var k = r.kind + '|' + norm(r.person), p = people[k] || (people[k] = { kind: r.kind, person: r.person, personId: r.personId, jobs: 0, base: 0, planned: 0, earned: 0, earnedPeriod: 0, paid: 0 });
      p.jobs++; p.base += r.base; p.planned += r.planned; p.earned += r.earned; p.earnedPeriod += r.earnedPeriod;
    });
    list(o.payouts).forEach(function (x) {
      var kind = x.kind === 'Marketing' ? null : (x.kind === 'Giám đốc' ? 'Giám đốc' : 'Sales'); if (!kind) return;
      var k = kind + '|' + norm(x.person); var p = people[k] || (people[k] = { kind: kind, person: x.person, personId: null, jobs: 0, base: 0, planned: 0, earned: 0, earnedPeriod: 0, paid: 0 });
      p.paid += num(x.amount);
    });
    var out = Object.keys(people).map(function (k) { var p = people[k]; p.due = Math.max(0, p.earned - p.paid); return p; }).sort(function (a, b) { return b.earned - a.earned; });
    return { policy: pol, rows: rows.sort(function (a, b) { return String(b.month).localeCompare(String(a.month)) || String(a.code).localeCompare(String(b.code)); }), people: out };
  }
  /** KPI theo nhân sự cho 1 năm: doanh số ghi nhận từng tháng so với mục tiêu */
  function kpi(o) {
    var plan = o.plan || {}, year = String(o.year || new Date().getFullYear()), receipts = list(o.receipts), yp = yearPlan(plan, year), pol = policy(o.policy);
    var byPerson = {}, company = Array.apply(null, Array(12)).map(function () { return 0; }), counts = Array.apply(null, Array(12)).map(function () { return 0; });
    var users = list(o.users);
    var who = function (sales) { // gắn Sales trên hợp đồng với nhân sự trong kế hoạch (theo tài khoản CRM hoặc tên)
      var n = norm(sales), u = null; for (var i = 0; i < users.length; i++) if (norm(users[i].name) === n || norm(users[i].username) === n) { u = users[i]; break; }
      var pp = personOf(yp, u ? { id: u.id, name: u.name } : sales) || personOf(yp, sales);
      return pp ? { key: 'p:' + (pp.id || norm(pp.name)), name: pp.name, pp: pp } : { key: n || '(chưa gán)', name: sales || '(chưa gán Sales)' };
    };
    list(o.contracts).filter(active).forEach(function (c) {
      var rec = recognized(c, receipts); if (rec.slice(0, 4) !== year) return;
      var w = who(c.sales), m = Number(rec.slice(5, 7)) - 1, b = base(c), k = w.key;
      company[m] += b; counts[m]++;
      var p = byPerson[k] || (byPerson[k] = { name: w.name, pp: w.pp, months: Array.apply(null, Array(12)).map(function () { return 0; }), jobs: 0 });
      p.months[m] += b; p.jobs++;
    });
    yp.people.forEach(function (pp) { var k = 'p:' + (pp.id || norm(pp.name)); if (!byPerson[k]) byPerson[k] = { name: pp.name, pp: pp, months: Array.apply(null, Array(12)).map(function () { return 0; }), jobs: 0 }; });
    var people = Object.keys(byPerson).map(function (k) {
      var p = byPerson[k], pp = p.pp || null, w = pp ? num(pp.weight) / 100 : 0; delete p.pp;
      p.targets = yp.months.map(function (t) { return Math.round(t * w); });
      p.weight = pp ? num(pp.weight) : 0; p.userId = pp ? pp.userId : null;
      p.total = p.months.reduce(function (a, b) { return a + b; }, 0); p.target = p.targets.reduce(function (a, b) { return a + b; }, 0);
      p.tiers = p.months.map(function (v, i) { var t = p.targets[i]; return t ? tierFor(pol, v / t * 100) : null; });
      return p;
    }).sort(function (a, b) { return b.weight - a.weight || b.total - a.total; });
    return { year: year, plan: yp, company: company, counts: counts, challenge: yp.months.map(function (t) { return Math.round(t * yp.challengePct / 100); }), people: people, policy: pol };
  }
  var api = { compute: compute, kpi: kpi, policy: policy, yearPlan: yearPlan, monthTarget: monthTarget, breakdown: breakdown, mktTargets: mktTargets, base: base, recognized: recognized, dealType: dealType, tierFor: tierFor, TYPES: TYPES, DEFAULT_POLICY: DEFAULT_POLICY, DEFAULT_BRANDS: DEFAULT_BRANDS, norm: norm };
  if (typeof module !== 'undefined' && module && module.exports) module.exports = api;
  if (root) root.GokuSalesCalc = api;
})(typeof window !== 'undefined' ? window : null);
