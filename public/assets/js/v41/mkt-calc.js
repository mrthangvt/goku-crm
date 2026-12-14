/* Goku CRM V4.1–V4.6 · Tính hoa hồng Marketing (V4.6: trừ refund, tỷ lệ riêng theo hợp đồng `mktRate`)
    (dùng chung cho máy chủ và giao diện)
   Lead do MKT tạo → Sales chốt cơ hội → hợp đồng hiệu lực → phiếu thu ĐÃ XÁC NHẬN.
   Hoa hồng = Tiền đã thu (trước VAT, quy đổi theo tỷ lệ giá trị HĐ / tổng thanh toán) × tỷ lệ %.
   Tỷ lệ ưu tiên: riêng từng nhân viên → theo brand → mặc định (Admin cài đặt). */
(function (root) {
  'use strict';
  var MKT_ROLES = ['mkt_lead', 'mkt_staff'];
  var norm = function (v) { return String(v == null ? '' : v).trim().toLowerCase(); };
  var num = function (v) { return Number(String(v == null ? '' : v).replace(/[^\d.-]/g, '')) || 0; };
  var list = function (v) { return Array.isArray(v) ? v : []; };
  function inRange(d, from, to) { d = String(d || '').slice(0, 10); if (!d) return !from && !to; return (!from || d >= from) && (!to || d <= to); }
  function config(cfg) {
    cfg = cfg || {};
    return {
      enabled: cfg.enabled !== false,
      basis: cfg.basis === 'gross' ? 'gross' : 'net',
      defaultRate: num(cfg.defaultRate),
      brandRates: cfg.brandRates && typeof cfg.brandRates === 'object' ? cfg.brandRates : {},
      staffRates: cfg.staffRates && typeof cfg.staffRates === 'object' ? cfg.staffRates : {},
      note: cfg.note || '',
      updatedAt: cfg.updatedAt || '', by: cfg.by || ''
    };
  }
  function rateFor(c, user, name, brand) {
    var s = c.staffRates;
    if (user && s[String(user.id)] !== undefined && s[String(user.id)] !== '') return num(s[String(user.id)]);
    if (name && s[name] !== undefined && s[name] !== '') return num(s[name]);
    if (brand && c.brandRates[brand] !== undefined && c.brandRates[brand] !== '') return num(c.brandRates[brand]);
    return c.defaultRate;
  }
  function compute(o) {
    var c = config(o.cfg), users = list(o.users);
    var mktUser = function (name) { var n = norm(name); if (!n) return null; for (var i = 0; i < users.length; i++) { var u = users[i]; if (MKT_ROLES.indexOf(u.role) >= 0 && (norm(u.name) === n || norm(u.username) === n || String(u.id) === n)) return u; } return null; };
    var byId = function (arr, id) { if (id === undefined || id === null || id === '') return null; for (var i = 0; i < arr.length; i++) if (String(arr[i].id) === String(id)) return arr[i]; return null; };
    var deals = list(o.deals), leads = list(o.leads), receipts = list(o.receipts);
    var rows = [];
    list(o.contracts).forEach(function (k) {
      if (!k || k.status === 'Nháp' || k.status === 'Đã huỷ') return;
      var deal = byId(deals, k.dealId), lead = deal ? byId(leads, deal.leadId) : null;
      // V4.6: MKT được chọn trực tiếp trên hợp đồng được ưu tiên
      var cand = [k.mktOwner, lead && lead.mktOwner, lead && mktUser(lead.createdBy) ? lead.createdBy : '', deal && deal.mktOwner];
      var name = '', user = null;
      for (var i = 0; i < cand.length; i++) { if (cand[i] && mktUser(cand[i])) { user = mktUser(cand[i]); name = user.name; break; } }
      if (!user) return; // không có nhân viên MKT cụ thể (vd "Phòng Marketing") → không tính hoa hồng cá nhân
      var brand = (lead && lead.brand) || (deal && deal.brand) || '';
      // V4.6: tính trên tiền thực nhận trước VAT, đã trừ chiết khấu (trong giá trị HĐ) và refund
      var total = num(k.total) || num(k.value), value = Math.max(0, (num(k.value) || total) - num(k.refund));
      var factor = c.basis === 'gross' ? 1 : (total > 0 ? value / total : 1);
      var rs = receipts.filter(function (r) { return String(r.contractId) === String(k.id) && r.status === 'Đã xác nhận'; });
      var allGross = rs.reduce(function (s, r) { return s + num(r.amount); }, 0);
      var perGross = rs.filter(function (r) { return inRange(r.date || r.confirmedAt, o.from, o.to); }).reduce(function (s, r) { return s + num(r.amount); }, 0);
      var last = rs.map(function (r) { return String(r.date || '').slice(0, 10); }).sort().pop() || '';
      var rate = k.mktRate !== undefined && k.mktRate !== null && k.mktRate !== '' ? num(k.mktRate) : rateFor(c, user, name, brand);
      var base = c.basis === 'gross' ? total - num(k.refund) : value;
      if (c.basis === 'gross') factor = total > 0 ? Math.max(0, total - num(k.refund)) / total : 1;
      rows.push({
        key: String(k.id), mktId: user.id, mkt: name, brand: brand,
        lead: lead ? lead.name : '', source: lead ? (lead.source || '') : '', customer: k.customer || (deal && deal.customer) || '',
        sales: k.sales || (deal && deal.sales) || '', deal: (deal && deal.name) || k.name || '', service: (deal && deal.service) || '',
        base: Math.round(base), ratio: total > 0 ? Math.min(1, allGross / total) : 0, lastPaid: last,
        collected: Math.round(perGross * factor), collectedAll: Math.round(allGross * factor), rate: rate,
        expected: c.enabled ? Math.round(base * rate / 100) : 0,
        commission: c.enabled ? Math.round(perGross * factor * rate / 100) : 0,
        commissionAll: c.enabled ? Math.round(allGross * factor * rate / 100) : 0
      });
    });
    var people = {};
    rows.forEach(function (r) {
      var p = people[r.mktId] || (people[r.mktId] = { mktId: r.mktId, name: r.mkt, brands: {}, deals: 0, base: 0, collected: 0, collectedAll: 0, expected: 0, commission: 0, commissionAll: 0, paid: 0 });
      if (r.brand) p.brands[r.brand] = 1; p.deals++; p.base += r.base; p.collected += r.collected; p.collectedAll += r.collectedAll; p.expected += r.expected; p.commission += r.commission; p.commissionAll += r.commissionAll;
    });
    list(o.payouts).forEach(function (x) {
      if (x.kind !== 'Marketing') return;
      var u = mktUser(x.person); if (!u) return;
      var p = people[u.id] || (people[u.id] = { mktId: u.id, name: u.name, brands: {}, deals: 0, base: 0, collected: 0, collectedAll: 0, expected: 0, commission: 0, commissionAll: 0, paid: 0 });
      p.paid += num(x.amount);
    });
    var out = Object.keys(people).map(function (k) { var p = people[k]; p.brands = Object.keys(p.brands); p.due = Math.max(0, p.commissionAll - p.paid); return p; })
      .sort(function (a, b) { return b.commissionAll - a.commissionAll; });
    return { cfg: c, rows: rows.sort(function (a, b) { return String(b.lastPaid).localeCompare(String(a.lastPaid)); }), people: out };
  }
  function totals(people) {
    return list(people).reduce(function (t, p) { t.base += p.base; t.collected += p.collected; t.collectedAll += p.collectedAll; t.expected += p.expected; t.commission += p.commission; t.commissionAll += p.commissionAll; t.paid += p.paid; t.due += p.due; return t; }, { base: 0, collected: 0, collectedAll: 0, expected: 0, commission: 0, commissionAll: 0, paid: 0, due: 0 });
  }
  var api = { compute: compute, totals: totals, config: config, MKT_ROLES: MKT_ROLES };
  if (typeof module !== 'undefined' && module && module.exports) module.exports = api;
  if (root) root.GokuMktCalc = api;
})(typeof window !== 'undefined' ? window : null);
