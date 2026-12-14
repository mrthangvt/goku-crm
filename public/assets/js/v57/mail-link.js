/* Goku CRM V5.7 · Email lấy CRM làm trung tâm – phần dùng chung máy chủ (server/mail-v57.js nạp file này) và giao diện:
   - Gắn thư với bản ghi CRM theo địa chỉ email: Người liên hệ / Khách hàng / Lead (khớp đúng email), dự phòng khớp tên miền
     công ty (bỏ qua gmail, yahoo…). Từ đó suy ra Cơ hội (theo khách hàng / lead) và Hợp đồng (theo cơ hội).
   - Chỉ dùng dữ liệu người xem ĐƯỢC THẤY (máy chủ lọc trước khi gọi; trình duyệt chỉ có dữ liệu trong quyền).
   - Mẫu thư CRM (gửi báo giá, gửi hợp đồng, nhắc thanh toán, cảm ơn) + điền biến {{khach_hang}}, {{ma_quote}}, {{so_tien}}… */
(function (root) {
  'use strict';
  var PUBLIC = ['gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.com.vn', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'zoho.com', 'zohomail.com', 'example.com', 'yandex.com', 'mail.ru', 'qq.com', '163.com'];
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var arr = function (v) { return Array.isArray(v) ? v : []; };
  function emails(s) { var m = String(s == null ? '' : s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').match(/[A-Z0-9._%+'-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []; var out = []; m.forEach(function (x) { x = x.toLowerCase(); if (out.indexOf(x) < 0) out.push(x); }); return out; }
  var domainOf = function (e) { var i = String(e).lastIndexOf('@'); return i >= 0 ? String(e).slice(i + 1).toLowerCase() : ''; };
  var LABEL = { contact: 'Người liên hệ', customer: 'Khách hàng', lead: 'Lead', deal: 'Cơ hội', contract: 'Hợp đồng' };

  /** Chỉ mục email → bản ghi. d = { contacts, customers, leads, deals, contracts } (đã lọc theo quyền người xem). */
  function index(d) {
    d = d || {};
    var idx = { email: {}, domain: {}, d: { contacts: arr(d.contacts), customers: arr(d.customers), leads: arr(d.leads), deals: arr(d.deals), contracts: arr(d.contracts) } };
    var add = function (type, r, e) {
      emails(e).forEach(function (x) {
        (idx.email[x] = idx.email[x] || []).push({ type: type, r: r });
        var dm = domainOf(x); if (dm && PUBLIC.indexOf(dm) < 0) (idx.domain[dm] = idx.domain[dm] || []).push({ type: type, r: r });
      });
    };
    idx.d.contacts.forEach(function (r) { add('contact', r, [r.email, r.email2].join(' ')); });
    idx.d.customers.forEach(function (r) { add('customer', r, [r.email, r.billingEmail].join(' ')); });
    idx.d.leads.forEach(function (r) { add('lead', r, r.email); });
    return idx;
  }
  function nameOf(type, r) { return type === 'contract' ? (r.code ? r.code + ' · ' : '') + (r.name || r.customer || '') : r.name || r.person || r.company || r.code || String(r.id); }
  /** Danh sách liên kết CRM của 1 thư. addrs = các email trong thư (người gửi + người nhận); self = email của chính mình / công ty (bỏ qua). */
  function linksFor(addrs, idx, self, manual) {
    var out = [], seen = {};
    // khử trùng theo (loại, id) và theo (loại, tên hiển thị): 2 bản ghi khác id nhưng cùng loại + cùng tên → 1 chip
    // (giữ bản ghi gặp trước: khớp email chính xác được xét trước khớp tên miền / gắn tay)
    var push = function (type, r, via, weak) { var name = nameOf(type, r), k = type + ':' + r.id, kn = type + '#' + low(name); if (seen[k] || seen[kn]) return; seen[k] = seen[kn] = 1; out.push({ type: type, id: r.id, name: name, via: via || '', weak: !!weak }); };
    var selfDomains = arr(self).map(domainOf);
    var list = arr(addrs).map(low).filter(function (e) { return e && arr(self).map(low).indexOf(e) < 0; });
    var hits = [];
    list.forEach(function (e) { (idx.email[e] || []).forEach(function (h) { hits.push({ h: h, via: e }); }); });
    if (!hits.length) list.forEach(function (e) { var dm = domainOf(e); if (selfDomains.indexOf(dm) >= 0) return; (idx.domain[dm] || []).forEach(function (h) { hits.push({ h: h, via: '@' + dm, weak: true }); }); });
    arr(manual).forEach(function (m) {
      var key = { contact: 'contacts', customer: 'customers', lead: 'leads', deal: 'deals', contract: 'contracts' }[m.type];
      var r = key && idx.d[key].find(function (x) { return String(x.id) === String(m.id); });
      if (r) hits.push({ h: { type: m.type, r: r }, via: 'gắn tay', manual: true });
    });
    var D = idx.d;
    var custById = function (id) { return D.customers.find(function (c) { return String(c.id) === String(id); }); };
    var custByName = function (n) { return n ? D.customers.find(function (c) { return low(c.name) === low(n); }) : null; };
    hits.forEach(function (x) {
      var t = x.h.type, r = x.h.r;
      push(t, r, x.via, x.weak);
      var cust = t === 'customer' ? r : t === 'contact' ? (custById(r.customerId) || custByName(r.company)) : null;
      if (cust) push('customer', cust, x.via, x.weak);
      var deals = [];
      if (cust) deals = D.deals.filter(function (d) { return String(d.customerId) === String(cust.id) || (d.customer && low(d.customer) === low(cust.name)); });
      if (t === 'lead') deals = D.deals.filter(function (d) { return d.leadId != null && String(d.leadId) === String(r.id); });
      if (t === 'deal') deals = [r];
      if (t === 'contract') { push('contract', r, x.via, x.weak); return; }
      deals.forEach(function (d) {
        push('deal', d, x.via, x.weak);
        if (t === 'lead') { var c2 = custById(d.customerId) || custByName(d.customer); if (c2) push('customer', c2, x.via, x.weak); }
        D.contracts.filter(function (c) { return String(c.dealId) === String(d.id) && c.status !== 'Đã huỷ'; }).forEach(function (c) { push('contract', c, x.via, x.weak); });
      });
    });
    var order = { customer: 0, contact: 1, lead: 2, deal: 3, contract: 4 };
    return out.sort(function (a, b) { return order[a.type] - order[b.type]; });
  }

  // ---------- Mẫu thư CRM ----------
  var TEMPLATES = [
    { id: 'quote', name: 'Gửi báo giá', need: 'deal', subject: 'Goku gửi báo giá {{ma_quote}} – {{ten_co_hoi}}',
      body: 'Kính gửi {{nguoi_lien_he}},\n\nCảm ơn {{khach_hang}} đã quan tâm đến dịch vụ của Goku. Goku xin gửi báo giá {{ma_quote}} cho hạng mục "{{ten_co_hoi}}" với tổng giá trị {{so_tien}}.\n\nBáo giá có hiệu lực 30 ngày. Anh/chị cần điều chỉnh phạm vi hoặc lịch triển khai, vui lòng phản hồi email này để Goku hỗ trợ.\n\nTrân trọng,\n{{nguoi_gui}}' },
    { id: 'contract', name: 'Gửi hợp đồng', need: 'contract', subject: 'Goku gửi hợp đồng {{ma_hop_dong}} – {{khach_hang}}',
      body: 'Kính gửi {{nguoi_lien_he}},\n\nGoku gửi anh/chị dự thảo hợp đồng {{ma_hop_dong}} cho "{{ten_co_hoi}}", giá trị {{so_tien}}.\n\nAnh/chị vui lòng xem và phản hồi trước khi ký. Nếu cần chỉnh điều khoản, Goku sẵn sàng trao đổi.\n\nTrân trọng,\n{{nguoi_gui}}' },
    { id: 'payment', name: 'Nhắc thanh toán', need: 'contract', subject: 'Nhắc thanh toán hợp đồng {{ma_hop_dong}} – hạn {{han_thanh_toan}}',
      body: 'Kính gửi {{nguoi_lien_he}},\n\nGoku xin nhắc đợt thanh toán "{{dot_thanh_toan}}" của hợp đồng {{ma_hop_dong}}: số tiền {{so_tien_dot}}, hạn thanh toán {{han_thanh_toan}}.\n\nNếu {{khach_hang}} đã chuyển khoản, anh/chị vui lòng bỏ qua email này và gửi giúp Goku chứng từ để đối soát.\n\nTrân trọng,\n{{nguoi_gui}}' },
    { id: 'thanks', name: 'Cảm ơn khách hàng', need: '', subject: 'Cảm ơn {{khach_hang}} đã đồng hành cùng Goku',
      body: 'Kính gửi {{nguoi_lien_he}},\n\nGoku chân thành cảm ơn {{khach_hang}} đã tin tưởng và hợp tác. Mọi góp ý của anh/chị giúp Goku phục vụ tốt hơn trong các dự án tiếp theo.\n\nTrân trọng,\n{{nguoi_gui}}' }
  ];
  var VARS = ['khach_hang', 'nguoi_lien_he', 'ten_co_hoi', 'ma_quote', 'so_tien', 'ma_hop_dong', 'han_thanh_toan', 'dot_thanh_toan', 'so_tien_dot', 'nguoi_gui', 'ngay'];
  var money = function (n) { n = Number(n) || 0; return n ? Math.round(n).toLocaleString('vi-VN') + ' đ' : ''; };
  var dmy = function (s) { var p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : (s || ''); };
  /** Giá trị biến từ bản ghi đang mở. ctx = { customer, contact, lead, deal, contract, receipts, me } */
  function varsFor(ctx) {
    ctx = ctx || {};
    var d = ctx.deal || {}, c = ctx.contract || {}, k = ctx.customer || {}, p = ctx.contact || {}, l = ctx.lead || {};
    var total = Number(c.total || c.value) || Number(d.price) || Number(d.value) || 0;
    var paid = arr(ctx.receipts).filter(function (r) { return String(r.contractId) === String(c.id) && /xác nhận|đã thu/i.test(r.status || ''); }).reduce(function (s, r) { return s + (Number(r.amount) || 0); }, 0);
    var sch = arr(c.schedule), acc = 0, next = null;
    for (var i = 0; i < sch.length; i++) { var amt = Math.round(total * (Number(sch[i].percent) || 0) / 100); acc += amt; if (acc > paid) { next = { label: sch[i].label, due: sch[i].due, amt: amt }; break; } }
    return {
      khach_hang: k.name || c.customer || d.customer || l.name || p.company || '',
      nguoi_lien_he: p.name || l.person || (k.name ? 'Quý khách' : 'Quý khách'),
      ten_co_hoi: d.name || c.name || '',
      ma_quote: d.quoteCode || d.quote || (d.id ? 'BG-' + d.id : ''),
      so_tien: money(total),
      ma_hop_dong: c.code || '',
      han_thanh_toan: next && next.due ? dmy(next.due) : (c.end ? dmy(c.end) : ''),
      dot_thanh_toan: next ? next.label || '' : '',
      so_tien_dot: next ? money(next.amt) : money(total - paid),
      nguoi_gui: ctx.me || '',
      ngay: dmy(new Date().toISOString())
    };
  }
  /** Thay {{bien}}; biến không có giá trị giữ nguyên dạng [bien] để người gửi tự điền. */
  function fill(text, vars) { return String(text || '').replace(/\{\{\s*([a-z_]+)\s*\}\}/g, function (_, k) { var v = vars && vars[k]; return v ? String(v) : '[' + k + ']'; }); }

  var api = { emails: emails, domainOf: domainOf, index: index, linksFor: linksFor, LABEL: LABEL, TEMPLATES: TEMPLATES, VARS: VARS, varsFor: varsFor, fill: fill, PUBLIC: PUBLIC };
  if (typeof module !== 'undefined' && module && module.exports) module.exports = api;
  if (root) root.GokuMailLink = api;
})(typeof window !== 'undefined' ? window : undefined);
