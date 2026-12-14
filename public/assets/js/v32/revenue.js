/* Goku CRM V3.2 · Khép vòng doanh thu: Quote → Hợp đồng → Phiếu thu → Hoa hồng thực thu
   V4.6: chiết khấu / refund trên hợp đồng; dự án không ký HĐ (thanh toán cá nhân, không xuất hoá đơn);
         lịch thanh toán nhập % hoặc số tiền, mẫu chia đợt, hạn dự kiến → AI nhắc;
         phiếu thu theo bước hồ sơ: hoá đơn nháp → CĐT xác nhận (ngày hẹn) → xuất hoá đơn → Kế toán xác nhận tiền về (ngày thực tế);
         hoa hồng tính tại máy chủ theo chính sách KPI, chỉ người được hưởng nhìn thấy.
   Dữ liệu: state.contracts, state.receipts, state.commissionPayouts (đồng bộ theo từng bản ghi).
   V5.9.1: bộ lọc thời gian (v59/period.js) cho trang Hợp đồng (theo ngày ký, mặc định năm hiện tại, mục "Chưa có ngày ký",
           kèm HĐ trước kỳ còn công nợ) và Phiếu thu (theo ngày thu, chip 12 tháng, xuất Excel theo bộ lọc); số tổng tách
           HĐ gốc / phát sinh, thu thừa (không làm tròn về 0) và còn lại ròng. */
(function () {
  'use strict';
  var G = window.GOKU;
  var E = G.esc;
  var VND = function (n) { return (Math.round(+n || 0)).toLocaleString('vi-VN') + ' đ'; };
  var num = function (x) { var n = Number(String(x == null ? '' : x).replace(/[^\d-]/g, '')); return isFinite(n) ? n : 0; };
  var today = function () { var d = new Date(Date.now() + 7 * 3600000); return d.toISOString().slice(0, 10); };
  var fmtDate = function (s) { if (!s) return '—'; var p = String(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s; };
  var uid = function (p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
  var CSTATUS = ['Nháp', 'Đã ký', 'Đang thực hiện', 'Hoàn thành', 'Đã huỷ'];
  // V5.22: "Chờ xoá" = Đã huỷ + cờ pendingDelete (công nợ về 0 như HĐ huỷ, Admin hồ sơ xoá hẳn hoặc khôi phục). Chỉ dùng ở bộ lọc / nhãn.
  var PENDING_DEL = 'Chờ xoá', FSTATUS = CSTATUS.concat([PENDING_DEL]);
  var fold = function (s) { return String(s == null ? '' : s).normalize('NFC').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim(); };
  /** HĐ khớp lựa chọn ở ô Trạng thái (so không dấu, "huỷ"/"hủy" như nhau) */
  function statusMatch(c, want) {
    if (!want || want === 'Tất cả trạng thái') return true;
    if (want === PENDING_DEL) return c.pendingDelete === true;
    if (fold(want) === fold('Đã huỷ')) return isCancelled(c) && c.pendingDelete !== true;
    return fold(c.status) === fold(want);
  }
  var isCancelled = function (c) { return !!c && (c.status === 'Đã huỷ' || fold(c.status) === fold('Đã huỷ')); };
  var RSTATUS = ['Chờ xác nhận', 'Đã xác nhận', 'Đã huỷ'];
  var METHODS = ['Chuyển khoản', 'Tiền mặt', 'Chuyển khoản cá nhân', 'Bù trừ công nợ', 'Khác'];
  var CTYPES = { contract: 'Hợp đồng', nocontract: 'Không ký HĐ – thanh toán cá nhân' };
  var STEPS = [['draft', 'Hoá đơn nháp', 'Gửi hoá đơn nháp cho CĐT'], ['invoice_confirmed', 'CĐT xác nhận', 'Khách xác nhận hoá đơn'], ['issued', 'Xuất hoá đơn', 'Đã xuất hoá đơn chính thức'], ['money', 'Tiền về', 'Kế toán xác nhận tiền về']];
  var server = G.mode === 'server';
  var cf = { q: '', status: 'Tất cả trạng thái', sales: 'Tất cả Sales' }, rf = { q: '', status: 'Tất cả trạng thái', month: '' };
  var role = function () { return G.mode === 'server' ? G.user.role : (state.v2Role || 'admin'); };
  var canEdit = function () { return ['admin', 'project_admin'].indexOf(role()) >= 0; };
  var canDelete = function () { return ['admin', 'project_admin'].indexOf(role()) >= 0; }; // V5.22: Admin hồ sơ (làm hợp đồng) được xoá / chuyển chờ xoá – máy chủ đã cho PREPARERS từ trước
  var canConfirm = function () { return role() === 'accountant' || role() === 'admin'; }; // V5.20: Admin làm được việc của Kế toán
  // V5.8: Kế toán lập phiếu thu / hoá đơn nháp trên CRM (máy chủ: API modul Hợp đồng; lõi chỉ cho Admin hồ sơ lập qua đồng bộ)
  var canReceipt = function () { return canEdit() || (canConfirm() && !!G.pay58); };
  // V5.1: điểm gắn của v51/contracts.js (link báo giá, bước Kế toán, phát sinh nghiệm thu, % hoa hồng do Sales Director chốt)
  function hook(name, c) { var H = G.contractV51; try { return H && typeof H[name] === 'function' ? (H[name](c) || '') : ''; } catch (e) { console.error('[contracts v51]', e); return ''; } }
  var hideCom = function () { var H = G.contractV51; return !!(H && H.hideCommission && H.hideCommission()); };

  // ---------- Dữ liệu ----------
  function normContract(c) {
    // V4.6: hợp đồng cũ chưa có lịch thanh toán / chiết khấu → bổ sung mặc định (không đổi giá trị đã có)
    if (!Array.isArray(c.schedule)) c.schedule = [];
    c.schedule.forEach(function (x, i) { if (x.id == null || x.id === '') x.id = i + 1; x.percent = Number(x.percent) || 0; });
    if (c.discount == null) c.discount = 0; if (c.refund == null) c.refund = 0;
    if (c.grossValue == null) c.grossValue = (Number(c.value) || 0) + (Number(c.discount) || 0);
    if (!c.contractType) c.contractType = 'contract';
    if (c.invoiceRequired == null) c.invoiceRequired = c.contractType !== 'nocontract';
    if (!c.dealType) c.dealType = 'auto';
    return c;
  }
  function ensure() {
    var fresh = !Array.isArray(state.contracts);
    state.contracts = Array.isArray(state.contracts) ? state.contracts : [];
    state.contracts.forEach(function (c) {
      if (c && typeof c === 'object' && (!Array.isArray(c.schedule) || c.grossValue == null || !c.contractType)) normContract(c);
      // V5.22: trạng thái gõ khác dấu ("Đã hủy", chữ tổ hợp NFD…) → đưa về đúng giá trị chuẩn để lọc / tính công nợ không bị lệch
      if (c && c.status && CSTATUS.indexOf(c.status) < 0) { var k = fold(c.status), hit = CSTATUS.filter(function (x) { return fold(x) === k; })[0]; if (hit) c.status = hit; }
    });
    state.receipts = Array.isArray(state.receipts) ? state.receipts : [];
    state.commissionPayouts = Array.isArray(state.commissionPayouts) ? state.commissionPayouts : [];
    // Hợp đồng/phiếu thu mẫu chỉ dùng cho bản demo; trên máy chủ chứng từ tài chính phải do người có quyền lập
    if (fresh && G.mode !== 'server' && !state.g32RealData && state.deals.some(function (d) { return d.id === 102; })) seedDemo();
  }
  function seedDemo() {
    var mk = function (dealId, code, sign, status, sched) {
      var d = state.deals.find(function (x) { return x.id === dealId; }); if (!d) return null;
      var c = fromDeal(d); c.code = code; c.signDate = sign; c.start = sign; c.status = status; c.schedule = sched.map(function (s, i) { return { id: i + 1, label: s[0], percent: s[1], due: s[2] }; });
      state.contracts.push(c); return c;
    };
    var c1 = mk(102, 'HĐ-2026-001', '2026-10-11', 'Đang thực hiện', [['Tạm ứng khi ký', 50, '2026-10-13'], ['Nghiệm thu bàn giao', 50, '2026-11-15']]);
    var c2 = mk(104, 'HĐ-2026-002', '2026-09-28', 'Đang thực hiện', [['Tạm ứng', 30, '2026-10-01'], ['Bàn giao bản dựng', 40, '2026-10-12'], ['Quyết toán', 30, '2026-11-05']]);
    var c3 = mk(106, 'HĐ-2026-003', '2026-09-15', 'Hoàn thành', [['Tạm ứng', 50, '2026-09-18'], ['Quyết toán', 50, '2026-10-05']]);
    var rc = function (c, code, date, pct, st, method) { if (!c) return; state.receipts.push({ id: uid('pt_'), code: code, contractId: c.id, date: date, amount: Math.round(c.total * pct / 100), method: method || 'Chuyển khoản', payer: c.customer, ref: '', status: st, note: 'Dữ liệu mẫu', createdBy: 'Kế toán Goku', confirmedBy: st === 'Đã xác nhận' ? 'Kế toán Goku' : '', createdAt: date }); };
    rc(c1, 'PT-2026-001', '2026-10-13', 50, 'Đã xác nhận');
    rc(c2, 'PT-2026-002', '2026-10-02', 30, 'Đã xác nhận');
    rc(c2, 'PT-2026-003', '2026-10-15', 40, 'Chờ xác nhận');
    rc(c3, 'PT-2026-004', '2026-09-18', 50, 'Đã xác nhận');
    rc(c3, 'PT-2026-005', '2026-10-06', 50, 'Đã xác nhận');
    state.commissionPayouts.push({ id: uid('hh_'), contractId: c3 && c3.id, person: c3 && c3.sales, kind: 'Sales', amount: c3 ? Math.round(c3.value * c3.commissionRate / 100 * (1 - c3.marketingShare / 100)) : 0, date: '2026-10-10', note: 'Chi hoa hồng HĐ-2026-003 (dữ liệu mẫu)', by: 'Kế toán Goku' });
  }
  function vatPct(v) { return v === 'KCT' || v === '' || v == null ? 0 : (Number(v) || 0); }
  function accParts(c) {
    if (!Array.isArray(c.acceptance)) { var a = Number(c.acceptanceTotal) || 0; return { net: a, legacy: a, ownVat: 0 }; }
    var o = { net: 0, legacy: 0, ownVat: 0 };
    c.acceptance.forEach(function (x) { var sg = x && x.kind === 'dec' ? -1 : 1, a = Math.max(0, Math.round(Number(x && x.amount) || 0)); o.net += sg * a; if (x && x.vatRate != null && x.vatRate !== '') o.ownVat += sg * Math.round(a * vatPct(x.vatRate) / 100); else o.legacy += sg * a; });
    return o;
  }
  G.contractAccParts = accParts;
  function hasManualVat(c) { return !!c && c.vatManual !== undefined && c.vatManual !== null && c.vatManual !== '' && Number.isFinite(Number(c.vatManual)); }
  G.contractHasManualVat = hasManualVat;
  var vatLabel = function (c) { return hasManualVat(c) ? 'tự nhập' : c.vatRate === 'KCT' ? 'KCT' : (Math.round(Number(c.vatRate) * 100) / 100).toLocaleString('vi-VN') + '%'; };
  function recalc(c) {
    // V4.6: Giá trị HĐ trước VAT = Giá trị trước chiết khấu − Chiết khấu; Refund không đổi giá trị HĐ, chỉ trừ khi tính doanh số / hoa hồng
    c.grossValue = Math.max(0, num(c.grossValue)); c.discount = Math.max(0, Math.min(c.grossValue, num(c.discount))); c.refund = Math.max(0, num(c.refund));
    // V5.1: + phát sinh nghiệm thu thực tế (tăng / giảm) do Admin hồ sơ ghi trong hợp đồng
    // V5.3: dòng phát sinh có % VAT riêng; dòng cũ (không % VAT) tính theo % VAT HĐ – giống máy chủ (workflow.js contractMoney)
    var ap = accParts(c);
    c.value = Math.max(0, c.grossValue - c.discount + ap.net);
    // V5.10: VAT nhập bằng SỐ TIỀN (vatManual) → % VAT quy đổi chính xác theo giá trị chịu thuế để máy chủ / lịch thanh toán / báo cáo
    // tính lại ra đúng số tiền đã nhập (dòng phát sinh có % VAT riêng vẫn cộng thêm như cũ)
    var taxable = Math.max(0, c.grossValue - c.discount + ap.legacy), base = Math.max(0, c.grossValue - c.discount);
    // V5.15: % VAT thực tính trên giá trị HĐ GỐC (không gồm phát sinh) → dòng "Theo % VAT HĐ" (nghiệm thu thiếu / phát sinh) giảm / tăng VAT
    // đúng tỷ lệ; trước đây tiền VAT tự nhập giữ nguyên dù có nghiệm thu thiếu. Công thức trùng máy chủ (workflow.js contractMoney).
    if (hasManualVat(c)) { c.vatManual = Math.max(0, Math.round(Number(c.vatManual))); c.vatRate = base > 0 ? c.vatManual * 100 / base : 0; c.vatAmount = (base > 0 ? Math.round(taxable * c.vatRate / 100) : 0) + ap.ownVat; }
    else { if ('vatManual' in c) delete c.vatManual; c.vatAmount = Math.round(taxable * vatPct(c.vatRate) / 100) + ap.ownVat; }
    c.total = c.value + c.vatAmount;
    return c;
  }
  function nextCode(prefix, list) {
    var y = new Date().getFullYear(), max = 0, re = new RegExp('^' + prefix + '-' + y + '-(\\d+)$');
    list.forEach(function (x) { var m = String(x.code || '').match(re); if (m) max = Math.max(max, +m[1]); });
    return prefix + '-' + y + '-' + String(max + 1).padStart(3, '0');
  }
  // V4.6: VAT theo hạng mục dịch vụ của Quote (nhiều mức → lấy mức chiếm giá trị lớn nhất)
  function dealVat(d) {
    if (/^(0|5|8|10|KCT)$/.test(String(d.vat))) return String(d.vat);
    var w = {}; (d.serviceItems || []).forEach(function (x) { var v = String(x.vat == null || x.vat === '' ? '8' : x.vat); w[v] = (w[v] || 0) + (Number(x.amount) || 0); });
    var best = Object.keys(w).sort(function (a, b) { return w[b] - w[a]; })[0];
    return /^(0|5|8|10|KCT)$/.test(best || '') ? best : '8';
  }
  function fromDeal(d) {
    var gross = Math.max(0, Number(d.price) || 0);
    return recalc({ grossValue: gross, discount: Number(d.discount) || 0, refund: Number(d.refund) || 0, contractType: 'contract', invoiceRequired: true, dealType: 'auto',
      id: uid('hd_'), code: nextCode('HĐ', state.contracts), dealId: d.id, quote: d.quote || '', name: d.name || '', customer: d.customer || '',
      sales: d.sales || '', mktOwner: d.origin === 'Marketing' ? (d.mktOwner || 'Phòng Marketing') : '',
      vatRate: dealVat(d), signDate: today(), start: today(), end: '', status: 'Nháp',
      commissionRate: Number(d.commissionRate) || 0, marketingShare: d.origin === 'Marketing' ? (Number(d.marketingShare) || 0) : 0,
      schedule: [{ id: 1, label: 'Tạm ứng khi ký', percent: 50, due: today() }, { id: 2, label: 'Nghiệm thu bàn giao', percent: 50, due: '' }],
      link: '', note: '', createdBy: G.me(), createdAt: new Date().toISOString()
    });
  }
  function receiptsOf(c) { return state.receipts.filter(function (r) { return r && String(r.contractId) === String(c.id); }); } // V5.22: so khớp mã dạng chuỗi (số / chuỗi từ bản nhập)
  function collected(c) { return receiptsOf(c).filter(function (r) { return r.status === 'Đã xác nhận'; }).reduce(function (s, r) { return s + num(r.amount); }, 0); }
  function pendingAmt(c) { return receiptsOf(c).filter(function (r) { return r.status === 'Chờ xác nhận'; }).reduce(function (s, r) { return s + num(r.amount); }, 0); }
  function active(c) { return c.status !== 'Đã huỷ' && c.status !== 'Nháp'; }
  function schedule(c, rs) {
    // V5.8: phiếu thu đối trừ ĐÚNG ĐỢT (stageId) – quá hạn theo ngày đến hạn HĐ (v58/payment-terms.js, modul Hợp đồng)
    if (window.GokuPayTerms) return GokuPayTerms.stageRows(c, rs || state.receipts).map(function (x) { return { s: x.s, amount: x.amount, covered: x.paid, left: x.left, overdue: x.status === 'overdue' }; });
    var paid = rs ? rs.filter(function (r) { return r.status === 'Đã xác nhận'; }).reduce(function (s, r) { return s + num(r.amount); }, 0) : collected(c), out = [];
    (c.schedule || []).forEach(function (s) {
      var amt = Math.round(c.total * (Number(s.percent) || 0) / 100);
      var covered = Math.min(amt, Math.max(0, paid)); paid -= covered;
      out.push({ s: s, amount: amt, covered: covered, left: amt - covered, overdue: amt - covered > 0 && s.due && s.due < today() });
    });
    return out;
  }
  function overdueAmt(c) { return active(c) ? schedule(c).filter(function (x) { return x.overdue; }).reduce(function (a, x) { return a + x.left; }, 0) : 0; }
  function commission(c) {
    var pool = c.value * (Number(c.commissionRate) || 0) / 100;
    var ratio = c.total > 0 ? Math.min(1, collected(c) / c.total) : 0;
    // V4.1: khi Admin bật hoa hồng Marketing tự động, phần % Marketing trong hợp đồng không dùng nữa (MKT tính theo tỷ lệ riêng)
    var v41 = state.mktCommission && state.mktCommission.v41 && state.mktCommission.enabled !== false;
    var ms = v41 ? 0 : (Number(c.marketingShare) || 0) / 100;
    var earned = active(c) ? pool * ratio : 0;
    return { pool: active(c) ? pool : 0, ratio: ratio, earned: earned, sales: earned * (1 - ms), mkt: earned * ms, salesPlan: (active(c) ? pool : 0) * (1 - ms), mktPlan: (active(c) ? pool : 0) * ms };
  }
  G.revenue = { collected: collected, commission: commission, ensure: ensure };

  // V5.9.1: chỉ mục phiếu thu theo hợp đồng (1 lần / lần vẽ) – ~500 HĐ × ~750 phiếu không phải lọc lặp
  function rIndex() {
    var by = {}, rs = state.receipts || [];
    rs.forEach(function (r) { if (r) (by[String(r.contractId)] = by[String(r.contractId)] || []).push(r); });
    var of = function (c) { return by[String(c.id)] || []; };
    var sumSt = function (c, st) { return of(c).reduce(function (s, r) { return s + (r.status === st ? num(r.amount) : 0); }, 0); };
    return { of: of, paid: function (c) { return sumSt(c, 'Đã xác nhận'); }, pending: function (c) { return sumSt(c, 'Chờ xác nhận'); }, overdue: function (c) { return active(c) ? schedule(c, of(c)).filter(function (x) { return x.overdue; }).reduce(function (a, x) { return a + x.left; }, 0) : 0; } };
  }
  var PER = function () { return window.GokuPeriod || null; };
  function totals(list, ix) {
    // V5.9.1: + gốc / phát sinh (sau VAT), thu thừa (HĐ thu > tổng, không làm tròn về 0), còn lại ròng (= tổng − đã thu, có thể âm)
    var t = { value: 0, total: 0, paid: 0, pending: 0, left: 0, overdue: 0, base: 0, orig: 0, adj: 0, adjN: 0, over: 0, overN: 0, net: 0 }, P = PER();
    list.filter(active).forEach(function (c) {
      var p = ix ? ix.paid(c) : collected(c), tot = Number(c.total) || 0;
      t.value += Number(c.value) || 0; t.total += tot; t.paid += p; t.pending += ix ? ix.pending(c) : pendingAmt(c); t.left += Math.max(0, tot - p); t.overdue += ix ? ix.overdue(c) : overdueAmt(c); t.base += Math.max(0, (Number(c.value) || 0) - (Number(c.refund) || 0));
      t.net += tot - p; if (p > tot) { t.over += p - tot; t.overN++; }
      var s = P ? P.split(c) : { orig: tot, adj: 0 }; t.orig += s.orig; t.adj += s.adj; if (s.adj) t.adjN++;
    });
    return t;
  }

  // Số tiền bằng chữ (tiếng Việt)
  function words(n) {
    n = Math.round(Math.abs(+n || 0)); if (!n) return 'Không đồng';
    var d = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
    function three(x, full) {
      var h = Math.floor(x / 100), t = Math.floor(x % 100 / 10), u = x % 10, s = [];
      if (full || h) s.push(d[h] + ' trăm');
      if (t > 1) { s.push(d[t] + ' mươi'); if (u === 1) s.push('mốt'); else if (u === 5) s.push('lăm'); else if (u === 4) s.push('tư'); else if (u) s.push(d[u]); }
      else if (t === 1) { s.push('mười'); if (u === 5) s.push('lăm'); else if (u) s.push(d[u]); }
      else if (u) { if (full || h) s.push('lẻ'); s.push(d[u]); }
      return s.join(' ');
    }
    var units = ['', ' nghìn', ' triệu', ' tỷ'], parts = [], i = 0;
    while (n > 0) { parts.unshift({ v: n % 1000, u: i }); n = Math.floor(n / 1000); i++; }
    var out = parts.map(function (p, idx) { if (!p.v) return ''; var unit = units[p.u % 4] + (p.u >= 4 ? ' tỷ'.repeat(Math.floor(p.u / 4)) : ''); return three(p.v, idx > 0) + unit; }).filter(Boolean).join(' ');
    out = out.replace(/\s+/g, ' ').trim();
    return out.charAt(0).toUpperCase() + out.slice(1) + ' đồng';
  }
  G.words = words;

  function tag(s) {
    var cls = { 'Đã ký': 'blue', 'Đang thực hiện': 'blue', 'Hoàn thành': 'green', 'Đã huỷ': 'red', 'Chờ xoá': 'red g522-pdel', 'Nháp': 'gold', 'Đã xác nhận': 'green', 'Chờ xác nhận': 'gold' }[s] || '';
    return '<span class="tag g32-tag ' + cls + '">' + E(s) + '</span>';
  }
  function progress(c, paid) {
    var p = c.total ? Math.min(100, Math.round((paid == null ? collected(c) : paid) / c.total * 100)) : 0;
    return '<div class="g32-prog" title="Đã thu ' + p + '%"><span style="width:' + p + '%"></span></div><small>' + p + '%</small>';
  }
  function metric(label, val, sub, icon) { return '<div class="card"><div class="between"><span class="label">' + label + '</span><span style="font-size:20px">' + icon + '</span></div><div class="metric">' + val + '</div><div class="up">' + sub + '</div></div>'; }
  var salesNames = function () { return G.salesNames ? G.salesNames() : state.sales.filter(function (s) { return s !== 'Tất cả Sales'; }); }; // V4.6.3: tài khoản thật
  var mktNames = function () {
    var s = {};
    Object.keys(V2ROLES).forEach(function (k) { if (/^mkt/.test(k)) s[V2ROLES[k].name] = 1; });
    (G.users || []).forEach(function (u) { if (/^mkt/.test(u.role)) s[u.name] = 1; });
    (state.v2Mkt && state.v2Mkt.tasks || []).forEach(function (t) { if (t.owner) s[t.owner] = 1; });
    return ['Phòng Marketing'].concat(Object.keys(s));
  };
  var optList = function (arr, v) { return arr.map(function (x) { return '<option' + (String(x) === String(v) ? ' selected' : '') + '>' + E(x) + '</option>'; }).join(''); };

  // ---------- Trang Hợp đồng ----------
  // ---------- V5.9.1 · Bộ lọc thời gian (trang Hợp đồng: ngày ký · trang Phiếu thu: ngày thu) ----------
  var PKEY = { c: 'goku-p591-contracts', r: 'goku-p591-receipts' };
  var psel = { c: null, r: null };
  function selOf(k) { var P = PER(); if (!P) return null; if (!psel[k]) psel[k] = P.norm(P.load(PKEY[k]) || {}); return psel[k]; }
  var CIX = null; // chỉ mục phiếu thu của lần vẽ trang Hợp đồng gần nhất (dùng lại cho thanh luồng hồ sơ / công nợ V5.8)
  function cIndex() { if (!CIX || CIX.rs !== state.receipts || CIX.n !== (state.receipts || []).length) { CIX = rIndex(); CIX.rs = state.receipts; CIX.n = (state.receipts || []).length; } return CIX; }
  /** HĐ khớp bộ lọc thời gian: 0 / 1 (trong kỳ) / 2 (trước kỳ còn công nợ) */
  function cPeriod(c) { var P = PER(), s = selOf('c'); if (!P || !s) return 1; var ix = cIndex(); return P.matchContract(c, s, function (x) { return Math.max(0, (Number(x.total) || 0) - ix.paid(x)); }); }
  window.g591P = function (k, key, v) {
    var P = PER(); if (!P || !psel[k]) return;
    var s = Object.assign({}, psel[k]);
    if (key === 'year') { s.year = v; if (v === 'all' || v === 'none') s.mode = s.mode === 'range' && v === 'all' ? 'range' : 'year'; }
    else if (key === 'mode') { s.mode = v; if (v !== 'range' && (s.year === 'all' || s.year === 'none')) s.year = P.today().slice(0, 4); }
    else if (key === 'q') { s.q = +v; s.mode = 'quarter'; }
    else if (key === 'm') { if (v === '0') s.mode = 'year'; else { s.m = +v; s.mode = 'month'; } }
    else if (key === 'from' || key === 'to') { s[key] = v; s.mode = 'range'; }
    else if (key === 'carry') s.carry = !!v;
    psel[k] = P.norm(s); P.keep(PKEY[k], psel[k]); render();
  };
  function periodBar(k, items, info, extra) {
    var P = PER(), s = selOf(k); if (!P || !s) return '';
    var ys = k === 'c' ? P.yearsOf(items, P.contractDay) : P.yearsOf(items, P.receiptDay);
    if (s.year !== 'all' && !ys.some(function (y) { return y.year === s.year; })) ys.unshift({ year: s.year, count: 0 });
    var none = k === 'c' ? 'Chưa có ngày ký' : 'Chưa có ngày';
    var seg = [['year', 'Cả năm'], ['quarter', 'Quý'], ['month', 'Tháng'], ['range', 'Khoảng ngày']];
    var sub = '';
    if (s.mode === 'quarter') sub = '<div class="p591-sub">' + [1, 2, 3, 4].map(function (q) { return '<button type="button" class="' + (s.q === q ? 'on' : '') + '" onclick="g591P(\'' + k + '\',\'q\',' + q + ')">Q' + q + '</button>'; }).join('') + '</div>';
    else if (s.mode === 'month' && k === 'c') sub = '<select class="field p591-m" onchange="g591P(\'' + k + '\',\'m\',this.value)">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (m) { return '<option value="' + m + '"' + (s.m === m ? ' selected' : '') + '>Tháng ' + m + '</option>'; }).join('') + '</select>';
    else if (s.mode === 'range') sub = '<div class="p591-range"><input class="field" type="date" value="' + E(s.from) + '" onchange="g591P(\'' + k + '\',\'from\',this.value)" aria-label="Từ ngày"><span>→</span><input class="field" type="date" value="' + E(s.to) + '" onchange="g591P(\'' + k + '\',\'to\',this.value)" aria-label="Đến ngày"></div>';
    return '<div class="p591-bar" id="p591-' + k + 'bar"><div class="p591-row"><label class="p591-year"><span>' + (k === 'c' ? 'Năm ký' : 'Năm thu') + '</span><select class="field" onchange="g591P(\'' + k + '\',\'year\',this.value)"' + (s.mode === 'range' ? ' disabled' : '') + '><option value="all"' + (s.year === 'all' ? ' selected' : '') + '>Tất cả</option>' +
      ys.map(function (y) { return '<option value="' + E(y.year) + '"' + (s.year === y.year ? ' selected' : '') + '>' + E(y.year === 'none' ? none : y.year) + ' (' + y.count + ')</option>'; }).join('') + '</select></label>' +
      '<div class="p591-seg" role="group" aria-label="Chế độ lọc">' + seg.map(function (x) { return '<button type="button" class="' + (s.mode === x[0] ? 'on' : '') + '" onclick="g591P(\'' + k + '\',\'mode\',\'' + x[0] + '\')"' + (s.year === 'none' && x[0] !== 'year' ? ' disabled' : '') + '>' + x[1] + '</button>'; }).join('') + '</div>' + sub + '</div>' +
      '<div class="p591-info">' + info + (extra || '') + '</div></div>';
  }
  G.contractPeriod = {
    sel: function () { return selOf('c'); }, match: function (c) { return cPeriod(c) > 0; }, kind: cPeriod,
    label: function () { var P = PER(), s = selOf('c'); return P && s ? P.label(s) : ''; }, paid: function (c) { return cIndex().paid(c); }
  };

  // V5.19: Account phụ trách hợp đồng = trường Account của HĐ → Account của cơ hội → Account của dự án gắn với HĐ / cơ hội
  function accountIndex() {
    var byC = {}, byD = {}, dl = {};
    (state.deals || []).forEach(function (d) { if (d && d.account) dl[String(d.id)] = d.account; });
    (state.projects || []).forEach(function (p) { if (!p || !p.account) return; if (p.contractId != null && p.contractId !== '' && !byC[String(p.contractId)]) byC[String(p.contractId)] = p.account; if (p.dealId != null && p.dealId !== '' && !byD[String(p.dealId)]) byD[String(p.dealId)] = p.account; });
    return function (c) { return c.account || (c.dealId != null && dl[String(c.dealId)]) || byC[String(c.id)] || (c.dealId != null && byD[String(c.dealId)]) || ''; };
  }
  var noInvoice = function (c) { return c.invoiceRequired === false || c.contractType === 'nocontract'; };
  var accountNames = function () { var s = {}; (G.users || []).forEach(function (u) { if (/^account_/.test(u.role) && u.active !== false) s[u.name] = 1; }); (state.contracts || []).forEach(function (c) { if (c && c.account) s[c.account] = 1; }); return Object.keys(s); };

  function contractsPage() {
    ensure();
    CIX = null;
    var accOf = accountIndex();
    var ix = cIndex(), P = PER(), s = selOf('c');
    var kind = {}, inP = 0, carried = 0, cand = [];
    state.contracts.forEach(function (c) { var k = cPeriod(c); kind[String(c.id)] = k; if (k === 1) inP++; else if (k === 2) carried++; else if (P && s && !s.carry && P.carryable(c, s, function (x) { return Math.max(0, (Number(x.total) || 0) - ix.paid(x)); })) cand.push(c); });
    // V5.22: lọc chuẩn hoá – tìm kiếm & trạng thái & Sales so không dấu; điều kiện NGÀY trong Bộ lọc thay cho bộ lọc năm ký;
    // đếm HĐ khớp bộ lọc nhưng nằm ngoài kỳ đang xem để báo rõ (trước đây danh sách trống mà không biết vì sao)
    var CFx = G.contractFilter, V51 = G.contractV51 || {};
    var fctx = { paid: ix.paid, overdue: ix.overdue, account: accOf, statuses: FSTATUS.filter(function (x) { return x !== PENDING_DEL; }), step: V51.stepOf, steps: V51.steps };
    var q = fold(cf.q), qs = q ? q.split(' ') : [];
    var other = function (c) {
      if (qs.length) { var text = fold([c.code, c.quote, c.name, c.customer, c.sales, accOf(c), c.taxCode].join(' ')); if (!qs.every(function (w) { return text.indexOf(w) >= 0; })) return false; }
      return statusMatch(c, cf.status) && (cf.sales === 'Tất cả Sales' || fold(c.sales) === fold(cf.sales)) && (!V51.match || V51.match(c));
    };
    var dateCond = !!(CFx && CFx.hasDateCond && CFx.hasDateCond());
    var base = state.contracts.filter(other);
    var list = base.filter(function (c) { return dateCond || kind[String(c.id)]; });
    // V5.19: bộ lọc nhiều điều kiện + sắp xếp (modul Hợp đồng – v519/contracts-filter.js)
    if (CFx && CFx.apply) list = CFx.apply(list, fctx);
    var filtered = !!(cf.q || cf.status !== 'Tất cả trạng thái' || cf.sales !== 'Tất cả Sales' || (CFx && CFx.state && CFx.state().conds.length) || (CFx && CFx.tab && CFx.tab() !== 'all') || (V51.filterOn && V51.filterOn()));
    var outside = 0;
    if (filtered && !dateCond && s && s.year !== 'all') { var rest = base.filter(function (c) { return !kind[String(c.id)]; }); outside = CFx && CFx.count ? CFx.count(rest, fctx) : rest.length; }
    var t = totals(list, ix), lab = P && s ? P.label(s) : '';
    var info = P && s ? '<b class="p591-what">' + E(lab) + ' · ' + inP.toLocaleString('vi-VN') + ' hợp đồng' + (carried ? ' + ' + carried + ' HĐ trước kỳ còn nợ' : '') + '</b><small>' + (s.year === 'none' ? 'Hợp đồng chưa nhập ngày ký' : 'theo ngày ký hợp đồng') + '</small>' +
      (s.year !== 'all' && s.year !== 'none' ? '<label class="p591-carry"><input type="checkbox"' + (s.carry ? ' checked' : '') + ' onchange="g591P(\'c\',\'carry\',this.checked)"> Kèm HĐ trước kỳ còn công nợ</label>' : '') : '';
    var hint = '';
    if (dateCond) hint += '<div class="p591-hint g522-hint">Bộ lọc đang có điều kiện <b>ngày</b> → tìm trên <b>mọi thời gian</b> (bỏ qua ' + E(lab) + ').</div>';
    if (outside) hint += '<div class="p591-hint g522-hint">Có thêm <b>' + outside + '</b> hợp đồng khớp bộ lọc nhưng ' + (s.year === 'none' ? 'đã có ngày ký' : 'ngoài ' + E(lab) + ' (theo ngày ký, gồm HĐ chưa có ngày ký)') + '. <button type="button" class="ghost g32-sm" onclick="g591P(\'c\',\'year\',\'all\')">Xem tất cả thời gian</button></div>';
    if (cand.length && !dateCond) { var cl = cand.reduce(function (a, c) { return a + Math.max(0, (Number(c.total) || 0) - ix.paid(c)); }, 0), nd = cand.filter(function (c) { return !c.signDate; }).length; hint += '<div class="p591-hint">Còn <b>' + VND(cl) + '</b> công nợ của ' + cand.length + ' HĐ trước kỳ' + (nd ? ' (gồm ' + nd + ' HĐ chưa có ngày ký)' : '') + ' – không tính trong số liệu dưới đây. <button type="button" class="ghost g32-sm" onclick="g591P(\'c\',\'carry\',true)">Xem kèm</button></div>'; }
    var adjTxt = t.adj ? ' · Phát sinh <b class="' + (t.adj < 0 ? 'g32-red' : '') + '">' + (t.adj > 0 ? '+' : '') + VND(t.adj) + '</b>' : '';
    return '<div class="hrow"><div><span class="eyebrow">DOANH THU · V5.9</span><h1 class="title">Hợp đồng</h1><p class="sub">Quote đã chốt → hợp đồng → lịch thanh toán → phiếu thu. Hoa hồng tính trên tiền đã thu thật.</p></div>' +
      '<div class="tools">' + (canEdit() ? '<button class="btn" onclick="g32NewContract()">＋ Tạo hợp đồng</button>' : '') + '</div></div>' + periodBar('c', state.contracts, info) + hint +
      '<div class="cards">' + metric('Giá trị HĐ (sau VAT, gồm phát sinh)', VND(t.total), (t.adj ? 'HĐ gốc <b>' + VND(t.orig) + '</b>' + adjTxt + '<br>' : '') + list.filter(active).length + ' hợp đồng hiệu lực', '▤') + metric('Đã thu', VND(t.paid), t.pending ? VND(t.pending) + ' đang chờ xác nhận' : 'Theo phiếu thu đã xác nhận', '▧') +
      metric('Còn phải thu', VND(t.left), (t.over ? 'Thu thừa <b>' + VND(t.over) + '</b> (' + t.overN + ' HĐ) · Còn lại ròng <b>' + VND(t.net) + '</b><br>' : '') + (t.total ? Math.round(t.paid / t.total * 100) + '% đã thu' : '—'), '◔') + metric('Quá hạn thanh toán', VND(t.overdue), t.overdue ? 'Cần nhắc khách hàng' : 'Không có đợt quá hạn', '⚠') + '</div>' +
      '<div class="card">' + (CFx && CFx.tabs ? CFx.tabs() : '') + '<div class="tools"><input class="field" id="g32-cq" placeholder="Tìm mã HĐ, Quote, khách hàng…" value="' + E(cf.q) + '" oninput="g32CF(\'q\',this.value)">' +
      '<select class="field" onchange="g32CF(\'status\',this.value)">' + optList(['Tất cả trạng thái'].concat(FSTATUS), cf.status) + '</select>' +
      '<select class="field" onchange="g32CF(\'sales\',this.value)">' + optList(['Tất cả Sales'].concat(contractSales()), cf.sales) + '</select>' + (CFx && CFx.buttons ? CFx.buttons() : '') +
      (filtered ? '<button type="button" class="ghost g522-reset" onclick="g522ResetCF()" title="Bỏ mọi bộ lọc: tìm kiếm, trạng thái, Sales, điều kiện, tab, bước hồ sơ">✕ Xoá bộ lọc</button>' : '') + '</div>' +
      (CFx && CFx.panel ? CFx.panel({ year: s && s.year, label: lab, sales: salesNames(), accounts: accountNames() }) : '') +
      '<div class="tblwrap g510-hs" style="margin-top:16px"><table class="tbl g32-tbl"><thead><tr><th>Mã HĐ / Quote</th><th>Khách hàng / Dự án</th><th>Loại dự án</th><th>Sales</th><th>Account</th><th>Ngày ký</th><th class="r">Trước VAT</th><th class="r">Sau VAT</th><th class="r">Đã thu</th><th>Tiến độ thu</th><th>Trạng thái</th><th>Hồ sơ · Kế toán</th></tr></thead><tbody>' +
      (list.length ? list.map(function (c) {
        var od = ix.overdue(c), pd = ix.paid(c), tot = Number(c.total) || 0, k = kind[String(c.id)];
        var moneyNote = od ? '<div class="g32-red">Quá hạn ' + VND(od) + '</div>' : pd > tot + 1 && c.status !== 'Đã huỷ' ? '<small class="p591-over">Khách trả thừa ' + VND(pd - tot) + '</small>' : (c.status !== 'Đã huỷ' && tot - pd > 0 ? '<small class="v53-lm">Còn ' + VND(tot - pd) + '</small>' : '');
        return '<tr class="clickable' + (k === 2 ? ' p591-carried' : '') + (c.pendingDelete === true ? ' g522-pdelrow' : '') + '" onclick="g32OpenContract(\'' + c.id + '\')"><td><b>' + E(c.code) + '</b><div class="legend">' + E(c.quote || '—') + hook('quoteMini', c) + '</div></td><td><b>' + E(c.customer) + '</b><div class="legend">' + E(c.name) + '</div></td><td data-l="Loại dự án">' + (noInvoice(c) ? '<span class="c519-inv none" title="' + (c.contractType === 'nocontract' ? 'Không ký HĐ – thanh toán cá nhân' : 'Không xuất hoá đơn') + '">Không hoá đơn</span>' : '<span class="c519-inv yes">Có hoá đơn</span>') + '</td><td>' + E(c.sales) + '</td><td data-l="Account">' + (accOf(c) ? E(accOf(c)) : '<span class="g32-muted">—</span>') + '</td><td>' + fmtDate(c.signDate) + (k === 2 ? '<span class="p591-cb" title="Ký trước kỳ đang xem, còn công nợ">trước kỳ</span>' : '') + '</td><td class="r">' + VND(c.value) + '</td><td class="r">' + VND(c.total) + hook('listMoney', c) + '</td><td class="r">' + VND(pd) + moneyNote + '</td><td class="g32-progcell">' + progress(c, pd) + '</td><td>' + tag(statusLabel(c)) + '</td><td>' + hook('listBadge', c) + '</td></tr>';
      }).join('') : '<tr><td colspan="12" class="g32-empty">' + (filtered ? 'Không có hợp đồng nào khớp bộ lọc hiện tại.' : 'Chưa có hợp đồng. Mở một cơ hội đã <b>Chốt</b> và bấm “Tạo hợp đồng”, hoặc dùng nút ＋ Tạo hợp đồng.') + '</td></tr>') +
      '</tbody></table></div><p class="legend" style="margin-top:10px">' + list.length + ' hợp đồng' + (lab ? ' · ' + E(lab) : '') + ' · Nhấp một dòng để xem lịch thanh toán, phiếu thu và hoa hồng</p></div>';
  }
  // V5.22: tên Sales trong ô lọc = tài khoản Sales + tên đang có trên hợp đồng (HĐ nhập từ Lark / nhân sự đã nghỉ vẫn lọc được)
  function contractSales() {
    var seen = {}, out = [];
    salesNames().concat((state.contracts || []).map(function (c) { return c && c.sales; })).forEach(function (n) { n = String(n || '').trim(); var k = fold(n); if (n && !seen[k]) { seen[k] = 1; out.push(n); } });
    return out;
  }
  var cfTimer = 0;
  window.g32CF = function (k, v) {
    cf[k] = v;
    if (k !== 'q') { render(); return; }
    // V5.22: gõ tìm kiếm không vẽ lại cả trang mỗi phím (tránh nhảy / mất chữ khi gõ tiếng Việt) – vẽ sau khi dừng gõ
    clearTimeout(cfTimer);
    cfTimer = setTimeout(function () {
      var i0 = document.getElementById('g32-cq'), a = i0 && document.activeElement === i0, p0 = a ? i0.selectionStart : null, p1 = a ? i0.selectionEnd : null;
      if (i0 && i0.value !== cf.q) return; // vẫn đang gõ
      render();
      var i = document.getElementById('g32-cq'); if (i && a) { i.focus(); try { i.setSelectionRange(p0 == null ? i.value.length : p0, p1 == null ? i.value.length : p1); } catch (e) {} }
    }, 350);
  };
  window.g522ResetCF = function () {
    cf = { q: '', status: 'Tất cả trạng thái', sales: 'Tất cả Sales' };
    var CFx = G.contractFilter, V51 = G.contractV51 || {};
    if (CFx && CFx.reset) CFx.reset(); if (V51.clearFilter) V51.clearFilter();
    render(); notice('Đã xoá bộ lọc hợp đồng');
  };

  window.g32NewContract = function (dealId) {
    ensure();
    if (!canEdit()) { notice('Vai trò hiện tại không được tạo hợp đồng'); return; }
    if (dealId) return createFrom(dealId);
    var closed = state.deals.filter(function (d) { return ['Chốt', 'Hoàn thành'].indexOf(d.status) >= 0; });
    var used = {}; state.contracts.forEach(function (c) { if (c.status !== 'Đã huỷ') used[c.dealId] = 1; });
    G.modal('<div class="between"><h2>Tạo hợp đồng</h2><button class="ghost" onclick="g32Close()">✕</button></div><p class="g32-muted">Chọn cơ hội đã chốt để lấy sẵn khách hàng, giá trị, VAT và tỷ lệ hoa hồng.</p>' +
      '<label class="g32-label">Cơ hội kinh doanh<select class="field" id="g32nc_deal"><option value="">— Hợp đồng không gắn cơ hội —</option>' +
      closed.map(function (d) { return '<option value="' + d.id + '"' + (used[d.id] ? ' disabled' : '') + '>' + E((d.quote ? d.quote + ' · ' : '') + d.name) + (used[d.id] ? ' (đã có HĐ)' : '') + '</option>'; }).join('') +
      '</select></label>' + (closed.length ? '' : '<p class="g32-muted">Chưa có cơ hội ở trạng thái Chốt.</p>') +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" onclick="g32CreateContract()">Tạo hợp đồng</button></div>');
  };
  window.g32CreateContract = function () { var v = document.getElementById('g32nc_deal').value; G.closeModal(); createFrom(v ? Number(v) : 0); };
  function createFrom(dealId) {
    var d = dealId ? state.deals.find(function (x) { return +x.id === +dealId; }) : null;
    var c = d ? fromDeal(d) : recalc({ id: uid('hd_'), code: nextCode('HĐ', state.contracts), dealId: null, quote: '', name: 'Hợp đồng mới', customer: '', sales: G.me(), mktOwner: '', value: 0, vatRate: '8', signDate: today(), start: today(), end: '', status: 'Nháp', commissionRate: 0, marketingShare: 0, schedule: [{ id: 1, label: 'Thanh toán 100%', percent: 100, due: '' }], link: '', note: '', createdBy: G.me(), createdAt: new Date().toISOString() });
    state.contracts.unshift(c);
    if (d) { d.notes = d.notes || []; d.notes.unshift({ text: 'Tạo hợp đồng ' + c.code, date: new Date().toLocaleDateString('vi-VN') }); }
    save(); page = 'contracts'; drawer = { type: 'contract', id: c.id }; render(); notice('Đã tạo ' + c.code + ' (Nháp). Kiểm tra giá trị, lịch thanh toán rồi chuyển “Đã ký”.');
  }
  window.g32OpenContract = function (id) { page = 'contracts'; drawer = { type: 'contract', id: id }; render(); };

  // ---------- V4.6 · Ngăn kéo hợp đồng ----------
  var COM = {}; // hoa hồng theo hợp đồng lấy từ máy chủ (đã lọc theo người xem)
  function comFor(c) {
    if (!server) { if (!window.GokuSalesCalc) return null; var rl = role(), allRl = rl === 'accountant' || rl === 'bod'; /* V5.4: BOD xem toàn bộ như máy chủ */ if (!/^(sales|account_)/.test(rl) && !allRl) return { ok: false }; var r = GokuSalesCalc.compute({ contracts: state.contracts, receipts: state.receipts, plan: state.salesPlan || {}, policy: state.commissionPolicy || {}, users: demoUsers() }); var nm = G.me(); return { ok: true, level: allRl ? 'all' : 'own', rows: r.rows.filter(function (x) { return x.contractId === c.id && (allRl || GokuSalesCalc.norm(x.person) === GokuSalesCalc.norm(nm)); }) }; }
    var k = c.id + '|' + collected(c) + '|' + c.value + '|' + c.refund + '|' + c.status + '|' + c.dealType + '|' + c.signDate;
    if (!COM[c.id] || (COM[c.id].key !== k && !COM[c.id].loading)) {
      COM[c.id] = { key: k, loading: true, data: COM[c.id] && COM[c.id].data };
      G.api('/api/sales/commission?contractId=' + encodeURIComponent(c.id)).then(function (r) { COM[c.id] = { key: k, data: r.ok ? r.data : { ok: false, error: (r.data && r.data.error) || '' } }; if (drawer && drawer.type === 'contract' && drawer.id === c.id && !document.getElementById('g32-modal')) { var box = document.getElementById('g46-com'); if (box) box.innerHTML = comBox(c); } });
    }
    return COM[c.id].data;
  }
  function demoUsers() { return Object.keys(V2ROLES || {}).map(function (k) { return { id: k, name: V2ROLES[k].name, username: V2ROLES[k].name, role: k }; }); }
  function comBox(c) {
    var d = comFor(c), base = Math.max(0, c.value - c.refund);
    var line = function (label, val, cls) { return '<div class="g46-cl"><span>' + label + '</span><b class="' + (cls || '') + '">' + val + '</b></div>'; };
    if (!d) return '<p class="g32-muted">Đang tính hoa hồng…</p>';
    if (d.ok === false) return '<p class="g32-muted g46-lock">🔒 Số tiền hoa hồng chỉ hiển thị với người được hưởng: Sales phụ trách xem hoa hồng Sales, Marketing xem hoa hồng Marketing (trong Phòng Marketing). Doanh số tính hoa hồng của job: <b>' + VND(base) + '</b>.</p>';
    var rows = (d.rows || []).filter(function (x) { return x.contractId === c.id; });
    if (!rows.length) return '<p class="g32-muted">🔒 Hoa hồng của hợp đồng này chỉ hiển thị với Sales phụ trách.</p>';
    return rows.map(function (x) {
      return '<div class="g46-comcard"><div class="g46-comhead"><b>' + E(x.kind === 'Giám đốc' ? 'Giám đốc kinh doanh · ' + x.person : x.person) + '</b><span class="g46-pill t-' + x.type + '">' + E(x.typeLabel) + (x.typeAuto ? ' · tự nhận diện' : '') + '</span>' + (x.kind === 'Sales' ? '<span class="g46-pill tier' + x.tier + '">' + E(x.tierLabel) + (x.kpiPct != null ? ' · ' + x.kpiPct + '% KPI ' + E(String(x.month).slice(5) + '/' + String(x.month).slice(0, 4)) : '') + '</span>' : '') + '</div>' +
        '<div class="g46-cgrid">' + line('Doanh số tính HH', VND(x.base)) + line('Tỷ lệ', x.rate + '%') + line('HH khi thu đủ', VND(x.planned)) + line('Đã thu ' + Math.round(x.ratio * 100) + '% → đủ điều kiện', VND(x.earned), 'g32-green') + '</div>' +
        (!x.month ? '<p class="legend">Chưa ghi nhận doanh số: cần hợp đồng đã ký (bản cứng / scan) hoặc tiền tạm ứng đợt 1.</p>' : '') + '</div>';
    }).join('') + '<p class="legend">Doanh số tính HH = Giá trị HĐ trước VAT (đã trừ chiết khấu) − Refund = ' + VND(base) + '. Hoa hồng chi theo tiến độ tiền thực tế về công ty.</p>';
  }
  function contractDrawer(id) {
    var c = state.contracts.find(function (x) { return String(x.id) === String(id); });
    if (!c) return '';
    normContract(c);
    var ed = canEdit(), dis = ed ? '' : ' disabled', sch = schedule(c), rs = receiptsOf(c), paid = collected(c), noc = c.contractType === 'nocontract';
    var deal = c.dealId ? state.deals.find(function (d) { return +d.id === +c.dealId; }) : null;
    var pctSum = c.schedule.reduce(function (s, x) { return s + (Number(x.percent) || 0); }, 0);
    var f = function (label, html, cls) { return '<label class="g32-label' + (cls ? ' ' + cls : '') + '">' + label + html + '</label>'; };
    var inp = function (k, v, type, extra) { return '<input class="field" id="g32c_' + k + '" type="' + (type || 'text') + '" value="' + E(v == null ? '' : v) + '"' + dis + (extra || '') + '>'; };
    var money = function (k, v) { return inp(k, (Number(v) || 0) ? Number(v).toLocaleString('vi-VN') : '', 'text', ' inputmode="numeric" placeholder="0" oninput="g32Money(this);g46Live(\'' + c.id + '\')"'); };
    var ro = function (k, v) { return '<input class="field g46-ro" id="g46_' + k + '" disabled value="' + E(v) + '">'; };
    var mkts = (G.users || []).filter(function (u) { return /^mkt_/.test(u.role) && u.active !== false; }).map(function (u) { return u.name; });
    if (!mkts.length) mkts = mktNames().filter(function (n) { return n !== 'Phòng Marketing'; });
    return '<div class="drawerbg g32-drawerbg" onclick="if(event.target===this)closeDrawer()"><aside class="drawer g32-drawer g46-drawer">' +
      '<div class="between"><div><span class="eyebrow">' + E(noc ? 'DỰ ÁN KHÔNG KÝ HỢP ĐỒNG' : (c.quote || 'HỢP ĐỒNG')) + '</span><h2 style="margin:4px 0">' + E(c.code) + ' · ' + E(c.customer || 'Chưa có khách hàng') + '</h2><div class="sub">' + E(c.name) + '</div></div><div class="g32-actions">' + tag(statusLabel(c)) + '<button class="ghost" onclick="g32PrintContract(\'' + c.id + '\')">🖨 In</button><button class="ghost" onclick="closeDrawer()">✕</button></div></div>' +
      '<div class="g32-kpis"><div><span>' + (noc ? 'Tổng phải thu' : 'Giá trị sau VAT') + '</span><b id="g46k_total">' + VND(c.total) + '</b></div><div><span>Đã thu</span><b class="g32-green">' + VND(paid) + '</b></div><div><span>Còn phải thu</span><b id="g46k_left">' + VND(isCancelled(c) ? 0 : Math.max(0, c.total - paid)) + '</b>' + (isCancelled(c) ? '<small class="g32-muted">' + (c.pendingDelete ? 'Chờ xoá' : 'Đã huỷ') + ' – không còn công nợ</small>' : '') + '</div><div><span>Doanh số tính HH</span><b id="g46k_base">' + VND(Math.max(0, c.value - c.refund)) + '</b></div></div>' + hook('flow', c) +
      '<h3 class="g32-h3">Thông tin ' + (noc ? 'thoả thuận' : 'hợp đồng') + '</h3><div class="g32-grid3">' +
      f('Hình thức', '<select class="field" id="g32c_ctype"' + dis + ' onchange="g46Type(\'' + c.id + '\',this.value)">' + Object.keys(CTYPES).map(function (k) { return '<option value="' + k + '"' + (c.contractType === k ? ' selected' : '') + '>' + CTYPES[k] + '</option>'; }).join('') + '</select>') +
      f('Mã ' + (noc ? 'thoả thuận' : 'hợp đồng'), inp('code', c.code)) + f('Trạng thái', '<select class="field" id="g32c_status"' + dis + '>' + CSTATUS.map(function (s) { return '<option value="' + E(s) + '"' + (c.status === s ? ' selected' : '') + '>' + E(noc && s === 'Đã ký' ? 'Đã chốt (không HĐ)' : s === 'Đã huỷ' && c.pendingDelete ? 'Chờ xoá (đã huỷ)' : s) + '</option>'; }).join('') + '</select>') +
      f('Cơ hội / Quote', '<select class="field" id="g32c_deal"' + dis + '><option value="">— Không gắn —</option>' + state.deals.map(function (d) { return '<option value="' + d.id + '"' + (+d.id === +c.dealId ? ' selected' : '') + '>' + E((d.quote ? d.quote + ' · ' : '') + d.name) + '</option>'; }).join('') + '</select>') +
      f(noc ? 'Khách hàng / người thanh toán' : 'Khách hàng (bên A)', inp('customer', c.customer)) + f('Tên dự án / nội dung', inp('name', c.name)) +
      f('Sales phụ trách', '<select class="field" id="g32c_sales"' + dis + '>' + optList(salesNames().concat(salesNames().indexOf(c.sales) < 0 && c.sales ? [c.sales] : []), c.sales) + '</select>') +
      f('Account phụ trách', '<select class="field" id="g32c_account"' + dis + '><option value="">— Chưa có —</option>' + accountNames().concat(accountNames().indexOf(c.account) < 0 && c.account ? [c.account] : []).map(function (n) { return '<option' + (n === c.account ? ' selected' : '') + '>' + E(n) + '</option>'; }).join('') + '</select>') +
      f(noc ? 'Ngày chốt' : 'Ngày ký', inp('sign', c.signDate, 'date')) + f('Ngày bắt đầu', inp('start', c.start, 'date')) + f('Ngày kết thúc / bàn giao', inp('end', c.end, 'date')) +
      f(noc ? 'Link xác nhận (tin nhắn / email / biên bản)' : 'Link file hợp đồng (bản cứng / scan)', inp('link', c.link, 'url', ' placeholder="https://…"'), 'span2') + '</div>' +
      '<h3 class="g32-h3">Giá trị & khấu trừ</h3><div class="g32-grid3 g46-money">' +
      f('Giá trị trước chiết khấu (trước VAT)', money('gross', c.grossValue)) + f('Chiết khấu (trừ vào HĐ)', money('discount', c.discount)) + f('Giá trị HĐ trước VAT', ro('value', VND(c.value))) +
      f('Thuế VAT', '<select class="field" id="g32c_vat"' + dis + ' onchange="g510Vat(\'' + c.id + '\',this.value)">' + [['8', '8%'], ['10', '10%'], ['5', '5%'], ['0', '0%'], ['KCT', 'Không chịu thuế']].concat(!hasManualVat(c) && c.vatRate != null && c.vatRate !== '' && ['8', '10', '5', '0', 'KCT'].indexOf(String(c.vatRate)) < 0 ? [[String(c.vatRate), 'Giữ ' + (Math.round(Number(c.vatRate) * 100) / 100).toLocaleString('vi-VN') + '% (VAT hỗn hợp, nhập từ Lark)']] : []).concat([['AMT', '✎ Nhập số tiền VAT…']]).map(function (o) { return '<option value="' + o[0] + '"' + ((hasManualVat(c) ? o[0] === 'AMT' : String(c.vatRate) === o[0]) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>') +
      f('Tiền VAT (tự nhập)', inp('vatamt', hasManualVat(c) ? Number(c.vatManual).toLocaleString('vi-VN') : '', 'text', ' inputmode="numeric" placeholder="Số tiền thuế theo hoá đơn" oninput="g32Money(this);g46Live(\'' + c.id + '\')"'), 'g510-vatamt' + (hasManualVat(c) ? '' : ' g46-hide')) +
      f('Tổng sau VAT', ro('total', VND(c.total) + ' · VAT ' + VND(c.vatAmount))) + f('Refund (hoàn lại cho khách / đối tác)', money('refund', c.refund)) +
      (noc ? '' : f('Loại dự án', '<select class="field" id="g32c_invoice"' + dis + '><option value="1"' + (c.invoiceRequired !== false ? ' selected' : '') + '>Có hoá đơn (có bước hoá đơn nháp)</option><option value="0"' + (c.invoiceRequired === false ? ' selected' : '') + '>Không hoá đơn</option></select>')) +
      f('Ghi chú khấu trừ', inp('dnote', c.discountNote || '', 'text', ' placeholder="Chương trình, lý do refund…"'), noc ? 'span2' : '') + '</div>' + (noc ? '' : '<h3 class="g32-h3">Thông tin nhận hoá đơn <small class="g46-sub">(Admin hồ sơ nhập – Kế toán xem để gửi hoá đơn)</small></h3><div class="g32-grid3">' + f('Email nhận hoá đơn của khách', inp('invmail', c.invoiceEmail || '', 'email', ' placeholder="ketoan@congty.vn (nhiều email cách nhau bằng dấu ,)" autocomplete="off"'), 'span2') + f('Ghi chú xuất hoá đơn', inp('invnote', c.invoiceNote || '', 'text', ' placeholder="Người nhận, MST, địa chỉ, lưu ý khi xuất…"')) + '</div>') + hook('acceptance', c) +
      (G.pay58 ? G.pay58.block(c) : '<div class="between g46-schedhead"><h3 class="g32-h3" style="margin:0">Lịch thanh toán</h3>' + (ed ? '<div class="g32-actions"><select class="field g32-sm" onchange="g46Tpl(\'' + c.id + '\',this.value);this.value=\'\'"><option value="">Mẫu chia đợt…</option><option value="100">1 đợt · 100%</option><option value="50,50">2 đợt · 50/50</option><option value="30,70">2 đợt · 30/70</option><option value="30,40,30">3 đợt · 30/40/30</option><option value="40,30,30">3 đợt · 40/30/30</option><option value="50,30,20">3 đợt · 50/30/20</option></select><button class="ghost" onclick="g32AddStage(\'' + c.id + '\')">＋ Thêm đợt</button></div>' : '') + '</div>' +
      '<div class="g32-warn' + (Math.abs(pctSum - 100) > 0.01 && c.schedule.length ? '' : ' g46-hide') + '" id="g46_pctwarn">Tổng tỷ lệ các đợt đang là <b>' + Math.round(pctSum * 100) / 100 + '%</b> (cần đúng 100%).</div>' +
      '<div class="tblwrap"><table class="tbl g32-tbl g46-sched"><thead><tr><th>Đợt / nội dung</th><th style="width:82px">%</th><th style="width:150px">Số tiền</th><th style="width:150px">Hạn dự kiến</th><th>Điều kiện thanh toán</th><th class="r">Đã thu</th><th>Tình trạng</th>' + (ed ? '<th></th>' : '') + '</tr></thead><tbody>' +
      (sch.length ? sch.map(function (x, i) {
        var st = x.left <= 0 ? '<span class="g32-green">✓ Đã thu đủ</span>' : x.overdue ? '<span class="g32-red">Quá hạn</span>' : x.covered ? 'Thu một phần' : (x.s.due ? 'Chưa thu' : '<span class="g32-muted">Chưa hẹn ngày</span>');
        return '<tr><td><input class="field g32-sm" id="g32s_label_' + i + '" value="' + E(x.s.label) + '"' + dis + '></td><td><input class="field g32-sm" id="g32s_pct_' + i + '" type="number" min="0" max="100" step="0.01" value="' + E(x.s.percent) + '"' + dis + ' oninput="g46Pct(\'' + c.id + '\',' + i + ')"></td><td><input class="field g32-sm" id="g32s_amt_' + i + '" inputmode="numeric" value="' + (x.amount ? x.amount.toLocaleString('vi-VN') : '') + '"' + dis + ' oninput="g32Money(this);g46Amt(\'' + c.id + '\',' + i + ')"></td><td><input class="field g32-sm" id="g32s_due_' + i + '" type="date" value="' + E(x.s.due) + '"' + dis + '></td><td><input class="field g32-sm" id="g32s_cond_' + i + '" value="' + E(x.s.condition || '') + '" placeholder="vd: sau nghiệm thu"' + dis + '></td><td class="r">' + VND(x.covered) + '</td><td>' + st + '</td>' + (ed ? '<td><button class="ghost g32-x" title="Xoá đợt này" onclick="g32DelStage(\'' + c.id + '\',' + i + ')">🗑</button></td>' : '') + '</tr>';
      }).join('') : '<tr><td colspan="8" class="g32-empty">Chưa có đợt thanh toán. ' + (ed ? 'Chọn “Mẫu chia đợt” hoặc bấm ＋ Thêm đợt.' : '') + '</td></tr>') + '</tbody></table></div>' +
      '<p class="legend">Nhập % hoặc số tiền (tự quy đổi theo tổng ' + (noc ? 'phải thu' : 'sau VAT') + '). Đợt có hạn dự kiến sẽ được Trợ lý AI nhắc trước 3 ngày và tạo việc cho Admin hồ sơ lập phiếu thu.</p>') +
      '<h3 class="g32-h3">Hoa hồng <small class="g46-sub">(chỉ tính trên tiền đã thu, trước VAT, đã trừ chiết khấu & refund)</small></h3>' +
      '<div class="g32-grid3 g46-comset">' +
      f('Loại job', '<select class="field" id="g32c_dtype"' + dis + '><option value="auto"' + (c.dealType === 'auto' ? ' selected' : '') + '>Tự nhận diện</option><option value="new"' + (c.dealType === 'new' ? ' selected' : '') + '>New deal</option><option value="renewal"' + (c.dealType === 'renewal' ? ' selected' : '') + '>Renewal (tái ký)</option><option value="cross"' + (c.dealType === 'cross' ? ' selected' : '') + '>Cross-selling</option></select>') +
      f('Marketing phụ trách', '<select class="field" id="g32c_mkt"' + dis + '><option value="">— Không có —</option>' + optList(mkts.concat(c.mktOwner && mkts.indexOf(c.mktOwner) < 0 ? [c.mktOwner] : []), c.mktOwner) + '</select>') +
      (hideCom() ? '' : f('% MKT riêng HĐ này', '<input class="field" id="g32c_mktrate" type="number" min="0" max="100" step="0.1" placeholder="theo cài đặt MKT" value="' + E(c.mktRate == null ? '' : c.mktRate) + '" disabled title="Sales Director chỉnh trong khung % hoa hồng">')) + '</div>' +
      (hideCom() ? '<p class="g32-muted g46-lock">🔒 Tỷ lệ và số tiền hoa hồng Sales / Marketing không hiển thị với Admin. Sales Director điền % (hoặc hệ thống tự lấy theo Chính sách hoa hồng); Kế toán xem để chi.</p>' : '<div id="g46-com">' + comBox(c) + '</div>' + hook('commission', c)) +
      '<div class="between" style="margin-top:18px"><h3 class="g32-h3" style="margin:0">Phiếu thu (' + rs.length + ')</h3>' + (canReceipt() && c.status !== 'Đã huỷ' ? '<button class="btn" onclick="g32NewReceipt(\'' + c.id + '\')">＋ Tạo phiếu thu</button>' : '') + '</div>' +
      '<div class="tblwrap"><table class="tbl g32-tbl"><thead><tr><th>Mã PT</th><th>Ngày tiền về</th><th class="r">Số tiền</th><th>Hồ sơ</th><th>Trạng thái</th></tr></thead><tbody>' +
      (rs.length ? rs.map(function (r) { return '<tr class="clickable" onclick="g32OpenReceipt(\'' + r.id + '\')"><td><b>' + E(r.code) + '</b></td><td>' + fmtDate(r.receivedDate || r.date) + '</td><td class="r">' + VND(r.amount) + '</td><td>' + stepBadge(r) + '</td><td>' + tag(r.status) + '</td></tr>'; }).join('') : '<tr><td colspan="5" class="g32-empty">Chưa có phiếu thu.</td></tr>') +
      '</tbody></table></div>' +
      (deal ? '<p class="legend" style="margin-top:12px">Gắn với cơ hội <a href="#" onclick="event.preventDefault();openItem(\'deal\',' + deal.id + ')">' + E(deal.name) + '</a> · trạng thái ' + E(deal.status) + '</p>' : '') +
      f('Ghi chú', '<textarea class="field" id="g32c_note" rows="2"' + dis + '>' + E(c.note) + '</textarea>', 'g46-note') +
      '<div class="g32-sticky"><span class="legend">Tạo bởi ' + E(c.createdBy || '—') + (c.updatedBy ? ' · sửa lần cuối ' + E(c.updatedBy) : '') + '</span><div class="g32-actions">' +
      (canDelete() && !c.pendingDelete ? '<button class="ghost" onclick="g522PendDel(\'' + c.id + '\')" title="Huỷ hợp đồng và đánh dấu chờ xoá: công nợ về 0, phiếu chờ xác nhận bị huỷ">Chuyển chờ xoá</button>' : '') +
      (canDelete() && c.pendingDelete ? '<button class="ghost" onclick="g522Restore(\'' + c.id + '\')">↺ Khôi phục</button>' : '') +
      (canDelete() ? '<button class="ghost danger" onclick="g32DelContract(\'' + c.id + '\')">Xoá</button>' : '') +
      (ed ? '<button class="btn" onclick="g32SaveContract(\'' + c.id + '\')">Lưu ' + (noc ? 'thoả thuận' : 'hợp đồng') + '</button>' : '') + '</div></div>' +
      '</aside></div>';
  }
  function statusLabel(c) { return c.pendingDelete === true ? PENDING_DEL : c.contractType === 'nocontract' && c.status === 'Đã ký' ? 'Đã chốt' : c.status; }
  window.g32Money = function (el) {
    var raw = el.value, v = num(raw), out = v ? v.toLocaleString('vi-VN') : '';
    if (out === raw) return;
    // V5.22: giữ con trỏ đúng chỗ khi sửa số ở giữa (trước đây nhảy về cuối sau mỗi phím)
    var at = null; try { at = el === document.activeElement ? el.selectionStart : null; } catch (e) {}
    el.value = out;
    var IG = G.inputGuard; if (at != null && IG) { var p = IG.caretAfterFormat(raw, at, out); try { el.setSelectionRange(p, p); } catch (e) {} }
  };
  function byId(id) { return state.contracts.find(function (x) { return String(x.id) === String(id); }); }
  function gv(k) { var e = document.getElementById('g32c_' + k); return e ? e.value : undefined; }
  // tính lại ngay khi đang gõ (không cần lưu)
  window.g46Live = function (id) {
    var c = byId(id); if (!c) return;
    var t = recalc({ grossValue: num(gv('gross')), discount: num(gv('discount')), refund: num(gv('refund')), vatRate: liveVat(c), vatManual: liveManual(c), acceptanceTotal: c.acceptanceTotal, acceptance: c.acceptance });
    var set = function (k, v) { var e = document.getElementById(k); if (e) { if ('value' in e && e.tagName === 'INPUT') e.value = v; else e.textContent = v; } };
    set('g46_value', VND(t.value)); set('g46_total', VND(t.total) + ' · VAT ' + VND(t.vatAmount)); set('g46k_total', VND(t.total)); set('g46k_left', VND(isCancelled(c) ? 0 : Math.max(0, t.total - collected(c)))); set('g46k_base', VND(Math.max(0, t.value - t.refund)));
    c.schedule.forEach(function (s, i) { var p = document.getElementById('g32s_pct_' + i), a = document.getElementById('g32s_amt_' + i); if (p && a) { var amt = Math.round(t.total * (Number(p.value) || 0) / 100); a.value = amt ? amt.toLocaleString('vi-VN') : ''; } });
    c._liveTotal = t.total;
  };
  // V5.10: VAT theo số tiền tự nhập
  function liveVat(c) { var v = gv('vat'); return v === 'AMT' ? c.vatRate : (v || c.vatRate); }
  function liveManual(c) { var v = gv('vat'); if (v === undefined) return hasManualVat(c) ? c.vatManual : null; return v === 'AMT' ? num(gv('vatamt')) : null; }
  window.g510Vat = function (id, v) {
    var c = byId(id); if (!c) return;
    var box = document.getElementById('g32c_vatamt'), lab = box && box.closest('label');
    if (lab) lab.classList.toggle('g46-hide', v !== 'AMT');
    if (v === 'AMT' && box && !num(box.value)) { // gợi ý sẵn số tiền VAT đang tính theo % để sửa
      var own = Array.isArray(c.acceptance) ? c.acceptance.filter(function (x) { return !(x && x.vatRate != null && x.vatRate !== ''); }) : c.acceptance;
      var t = recalc({ grossValue: num(gv('gross')), discount: num(gv('discount')), vatRate: hasManualVat(c) ? '8' : c.vatRate, acceptanceTotal: c.acceptanceTotal, acceptance: own });
      box.value = t.vatAmount ? t.vatAmount.toLocaleString('vi-VN') : ''; try { box.focus(); box.select(); } catch (e) {}
    }
    g46Live(id);
  };
  function liveTotal(c) { var t = recalc({ grossValue: num(gv('gross') == null ? c.grossValue : gv('gross')), discount: num(gv('discount') == null ? c.discount : gv('discount')), refund: 0, vatRate: liveVat(c), vatManual: liveManual(c), acceptanceTotal: c.acceptanceTotal, acceptance: c.acceptance }); return t.total; }
  function pctWarn(c) { var s = 0; c.schedule.forEach(function (x, i) { var p = document.getElementById('g32s_pct_' + i); s += Number(p ? p.value : x.percent) || 0; }); var w = document.getElementById('g46_pctwarn'); if (w) { w.classList.toggle('g46-hide', Math.abs(s - 100) <= 0.01 || !c.schedule.length); w.innerHTML = 'Tổng tỷ lệ các đợt đang là <b>' + Math.round(s * 100) / 100 + '%</b> (cần đúng 100%).'; } }
  window.g46Pct = function (id, i) { var c = byId(id); if (!c) return; var p = document.getElementById('g32s_pct_' + i), a = document.getElementById('g32s_amt_' + i), amt = Math.round(liveTotal(c) * (Number(p.value) || 0) / 100); if (a) a.value = amt ? amt.toLocaleString('vi-VN') : ''; pctWarn(c); };
  window.g46Amt = function (id, i) { var c = byId(id); if (!c) return; var p = document.getElementById('g32s_pct_' + i), a = document.getElementById('g32s_amt_' + i), tot = liveTotal(c); if (p && tot > 0) p.value = Math.round(num(a.value) / tot * 10000) / 100; pctWarn(c); };
  window.g46Type = function (id, v) { var c = byId(id); if (!c) return; readContract(c); c.contractType = v; if (v === 'nocontract') { c.invoiceRequired = false; c.vatRate = 'KCT'; delete c.vatManual; if (/^HĐ-/.test(c.code)) c.code = nextCode('TT', state.contracts); } else { c.invoiceRequired = true; if (/^TT-/.test(c.code)) c.code = nextCode('HĐ', state.contracts); } recalc(c); save(); render(); notice(v === 'nocontract' ? 'Đã chuyển sang dự án không ký HĐ: không xuất hoá đơn, mặc định không chịu VAT.' : 'Đã chuyển về hợp đồng có hoá đơn.'); };
  window.g46Tpl = function (id, v) {
    var c = byId(id); if (!c || !v) return; readContract(c);
    var parts = v.split(',').map(Number), sign = c.signDate || today();
    var labels = parts.length === 1 ? ['Thanh toán 100%'] : parts.length === 2 ? ['Tạm ứng khi ký', 'Nghiệm thu & bàn giao'] : ['Tạm ứng khi ký', 'Bàn giao bản dựng / giữa kỳ', 'Nghiệm thu & quyết toán'];
    var conds = parts.length === 1 ? ['Sau khi ký / xác nhận'] : parts.length === 2 ? ['Trong 3–5 ngày sau ký', 'Sau nghiệm thu'] : ['Trong 3–5 ngày sau ký', 'Khi bàn giao bản dựng', 'Sau nghiệm thu'];
    var add = function (d, n) { var x = new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5); return x.toISOString().slice(0, 10); };
    var gap = c.end && c.end > sign ? Math.round((Date.parse(c.end) - Date.parse(sign)) / 864e5) : 30;
    c.schedule = parts.map(function (p, i) { return { id: Date.now() + i, label: labels[i], percent: p, due: i === 0 ? add(sign, 5) : add(sign, Math.round(gap * i / (parts.length - 1)) + (i === parts.length - 1 ? 7 : 0)), condition: conds[i] }; });
    save(); render(); notice('Đã chia ' + parts.length + ' đợt theo mẫu – chỉnh hạn dự kiến nếu cần rồi bấm Lưu hợp đồng.');
  };
  function readContract(c) {
    var dv = gv('deal');
    if (gv('code') !== undefined) Object.assign(c, { code: (gv('code') || c.code).trim(), status: gv('status') || c.status, dealId: dv ? Number(dv) : null, customer: (gv('customer') || '').trim(), name: (gv('name') || '').trim(), sales: gv('sales') || c.sales, vatRate: gv('vat') === 'AMT' ? c.vatRate : (gv('vat') || c.vatRate), signDate: gv('sign') || '', start: gv('start') || '', end: gv('end') || '', link: (gv('link') || '').trim(), note: gv('note') || '', mktOwner: gv('mkt') || '' });
    if (gv('invmail') !== undefined) { c.invoiceEmail = String(gv('invmail') || '').trim().slice(0, 300); c.invoiceNote = String(gv('invnote') || '').trim().slice(0, 500); }
    if (gv('gross') !== undefined) { c.grossValue = num(gv('gross')); c.discount = num(gv('discount')); c.refund = num(gv('refund')); c.discountNote = (gv('dnote') || '').trim(); }
    if (gv('vat') !== undefined) { if (gv('vat') === 'AMT') c.vatManual = num(gv('vatamt')); else delete c.vatManual; } // V5.10
    if (gv('account') !== undefined) { var ac = (gv('account') || '').trim(); if (ac) c.account = ac; else delete c.account; } // V5.19
    if (gv('ctype') !== undefined) c.contractType = gv('ctype');
    if (gv('invoice') !== undefined) c.invoiceRequired = gv('invoice') !== '0'; else if (c.contractType === 'nocontract') c.invoiceRequired = false;
    if (gv('dtype') !== undefined) c.dealType = gv('dtype');
    var mr = gv('mktrate'); if (mr !== undefined) { if (mr === '') delete c.mktRate; else c.mktRate = Math.max(0, Math.min(100, Number(mr) || 0)); }
    var d = c.dealId ? state.deals.find(function (x) { return +x.id === +c.dealId; }) : null; if (d) c.quote = d.quote || c.quote;
    c.schedule = Array.isArray(c.schedule) ? c.schedule : [];
    c.schedule.forEach(function (s, i) {
      var l = document.getElementById('g32s_label_' + i), p = document.getElementById('g32s_pct_' + i), du = document.getElementById('g32s_due_' + i), co = document.getElementById('g32s_cond_' + i);
      if (l) s.label = l.value.trim(); if (p) s.percent = Math.max(0, Math.min(100, Number(p.value) || 0)); if (du) s.due = du.value; if (co) s.condition = co.value.trim();
    });
    if (c.pendingDelete && !isCancelled(c)) { delete c.pendingDelete; delete c.statusBeforeDelete; delete c.pendingDeleteBy; delete c.pendingDeleteAt; } // V5.22: đổi trạng thái khác = bỏ chờ xoá
    recalc(c); c.updatedBy = G.me(); c.updatedAt = new Date().toISOString();
  }
  window.g32SaveContract = function (id) {
    var c = byId(id); if (!c) return;
    readContract(c);
    if (state.contracts.some(function (x) { return x.id !== c.id && x.code === c.code; })) { notice('Mã ' + c.code + ' đã tồn tại'); return; }
    if (c.discount > c.grossValue) { notice('Chiết khấu không được lớn hơn giá trị'); return; }
    if (c.refund > c.value) { notice('Refund không được lớn hơn giá trị hợp đồng trước VAT'); return; }
    if (hasManualVat(c) && c.vatManual > 0 && !(c.grossValue - c.discount > 0)) { notice('Nhập giá trị hợp đồng trước VAT trước khi nhập số tiền VAT.'); return; }
    if (hasManualVat(c) && c.vatManual > Math.max(0, c.grossValue - c.discount)) { notice('Tiền VAT tự nhập lớn hơn giá trị trước VAT – kiểm tra lại số tiền.'); return; }
    var pct = c.schedule.reduce(function (s, x) { return s + (Number(x.percent) || 0); }, 0);
    if (c.status !== 'Nháp' && Math.abs(pct - 100) > 0.01) { notice('Lịch thanh toán phải đủ 100% trước khi chuyển trạng thái ' + statusLabel(c)); return; }
    if (c.status !== 'Nháp' && !c.value) { notice('Nhập giá trị trước khi chuyển trạng thái'); return; }
    delete c._liveTotal; COM = {};
    save(); render(); notice('Đã lưu ' + c.code);
  };
  window.g32AddStage = function (id) {
    var c = byId(id); if (!c) return;
    readContract(c);
    var used = c.schedule.reduce(function (s, x) { return s + (Number(x.percent) || 0); }, 0);
    c.schedule.push({ id: Date.now(), label: 'Đợt ' + (c.schedule.length + 1), percent: Math.max(0, Math.round((100 - used) * 100) / 100), due: '', condition: '' });
    save(); render();
    setTimeout(function () { var el = document.getElementById('g32s_label_' + (c.schedule.length - 1)); if (el) { el.focus(); el.select(); } }, 30);
  };
  window.g32DelStage = function (id, i) { var c = byId(id); if (!c) return; readContract(c); c.schedule.splice(i, 1); save(); render(); notice('Đã xoá 1 đợt thanh toán'); };
  // V5.22: Chờ xoá = huỷ hợp đồng (công nợ về 0; máy chủ huỷ phiếu chờ xác nhận, đóng việc nhắc thu) + đánh dấu để xoá hẳn / khôi phục
  window.g522PendDel = function (id) {
    var c = byId(id); if (!c || !canDelete()) return;
    G.ask('Chuyển ' + c.code + ' sang "Chờ xoá"?\nHợp đồng được coi như đã huỷ: công nợ về 0, các phiếu thu CHỜ XÁC NHẬN bị huỷ, việc nhắc thu tiền tự đóng. Phiếu đã xác nhận giữ nguyên.', { title: 'Chuyển chờ xoá', ok: 'Chuyển chờ xoá', danger: true, input: '', placeholder: 'Lý do (vd: lập trùng, khách huỷ…)' }).then(function (why) {
      if (why === null) return;
      if (!isCancelled(c)) c.statusBeforeDelete = c.status;
      c.status = 'Đã huỷ'; c.pendingDelete = true; c.pendingDeleteBy = G.me(); c.pendingDeleteAt = new Date().toISOString();
      c.note = (c.note ? c.note + '\n' : '') + 'Chờ xoá (' + G.me() + ')' + (String(why).trim() ? ': ' + String(why).trim().slice(0, 300) : '');
      c.updatedBy = G.me(); c.updatedAt = new Date().toISOString();
      save(); render(); notice('Đã chuyển ' + c.code + ' sang Chờ xoá – công nợ về 0');
    });
  };
  window.g522Restore = function (id) {
    var c = byId(id); if (!c || !canDelete()) return;
    c.status = c.statusBeforeDelete && c.statusBeforeDelete !== 'Đã huỷ' ? c.statusBeforeDelete : 'Nháp';
    delete c.pendingDelete; delete c.statusBeforeDelete; delete c.pendingDeleteBy; delete c.pendingDeleteAt;
    c.updatedBy = G.me(); c.updatedAt = new Date().toISOString();
    save(); render(); notice('Đã khôi phục ' + c.code + ' về "' + c.status + '". Phiếu thu đã huỷ theo hợp đồng cần lập lại nếu còn thu.');
  };
  window.g32DelContract = function (id) {
    var c = state.contracts.find(function (x) { return String(x.id) === String(id); }); if (!c) return;
    // V5.11: HĐ có phiếu thu đã xác nhận / đã huỷ → không xoá (chuyển "Đã huỷ"); phiếu chờ xác nhận chỉ xoá khi người dùng đồng ý rõ ràng
    var rs = receiptsOf(c), locked = rs.filter(function (r) { return r.status !== 'Chờ xác nhận'; });
    if (!canDelete()) { notice('Vai trò hiện tại không được xoá hợp đồng'); return; }
    locked = locked.filter(function (r) { return r.status !== 'Đã huỷ' || !r.autoCancelledByContract; }); // V5.22: phiếu do hệ thống huỷ theo HĐ không chặn xoá
    if (locked.length) { notice('Không xoá được ' + c.code + ': có ' + locked.length + ' phiếu thu ' + locked.map(function (r) { return r.code + ' (' + r.status + ')'; }).slice(0, 3).join(', ') + '. Hãy chuyển hợp đồng sang "Chờ xoá" / "Đã huỷ" (công nợ về 0).'); return; }
    rs = rs.filter(function (r) { return r.status === 'Chờ xác nhận'; });
    var n = rs.length;
    G.ask(n ? c.code + ' có ' + n + ' phiếu thu CHỜ XÁC NHẬN (' + rs.map(function (r) { return r.code; }).slice(0, 5).join(', ') + '). Xoá hợp đồng sẽ xoá cả các phiếu này – chỉ làm khi hợp đồng lập nhầm.' : 'Xoá hợp đồng ' + c.code + '?', { title: 'Xoá hợp đồng', ok: n ? 'Xoá HĐ và ' + n + ' phiếu' : 'Xoá', danger: true }).then(function (yes) { if (!yes) return;
    state.receipts = state.receipts.filter(function (r) { return String(r.contractId) !== String(id) || r.status !== 'Chờ xác nhận'; }); // phiếu đã huỷ theo HĐ giữ lại làm lịch sử
    state.contracts = state.contracts.filter(function (x) { return String(x.id) !== String(id); });
    drawer = null; save(); render(); notice('Đã xoá ' + c.code); });
  };

  // ---------- Phiếu thu ----------
  function receiptsPage() {
    ensure();
    // V5.9.1: lọc theo NGÀY THU (ngày tiền về); phiếu chưa có ngày thu → ngày trên phiếu / ngày lập (ghi rõ). Mặc định năm hiện tại.
    var P = PER(), s = selOf('r'), cmap = {};
    state.contracts.forEach(function (c) { cmap[String(c.id)] = c; });
    var dayOf = function (r) { return P ? P.receiptDay(r) : { day: String(r.receivedDate || r.date || '').slice(0, 10), by: 'paid' }; };
    var inP = function (r) { return !P || !s || P.inPeriod(dayOf(r).day, s); };
    var scope = state.receipts.filter(inP);
    var list = scope.filter(function (r) {
      var c = cmap[String(r.contractId)] || {};
      var text = [r.code, r.payer, r.ref, c.code, c.customer].join(' ').toLowerCase();
      return (!rf.q || text.indexOf(rf.q.toLowerCase()) >= 0) && (rf.status === 'Tất cả trạng thái' || r.status === rf.status);
    }).sort(function (a, b) { return String(dayOf(b).day).localeCompare(String(dayOf(a).day)); });
    RLIST = list;
    var sum = function (arr, st) { return arr.filter(function (r) { return r.status === st; }).reduce(function (x, r) { return x + num(r.amount); }, 0); };
    var cnt = function (arr, st) { return arr.filter(function (r) { return r.status === st; }).length; };
    var lab = P && s ? P.label(s, 'Phiếu chưa có ngày') : 'Tất cả';
    var byCreated = scope.filter(function (r) { return dayOf(r).by !== 'paid'; }).length;
    var info = '<b class="p591-what">' + E(lab) + ' · ' + scope.length.toLocaleString('vi-VN') + ' phiếu thu</b><small>theo ngày thu (ngày tiền về)' + (byCreated ? ' · ' + byCreated + ' phiếu chưa có ngày thu tính theo ngày trên phiếu / ngày lập' : '') + '</small>';
    var chips = '';
    if (P && s && /^\d{4}$/.test(s.year) && (s.mode === 'year' || s.mode === 'month')) {
      var mb = P.monthBuckets(state.receipts.filter(function (r) { return r.status !== 'Đã huỷ'; }), dayOf, function (r) { return r.status === 'Đã xác nhận' ? num(r.amount) : 0; }, s.year), mx = Math.max.apply(null, mb.map(function (b) { return b.amount; }).concat([1]));
      chips = '<div class="p591-months" role="group" aria-label="Lọc nhanh theo tháng"><button type="button" class="p591-mc all' + (s.mode === 'year' ? ' on' : '') + '" onclick="g591P(\'r\',\'m\',\'0\')"><b>Cả năm</b><small>' + VNDs(mb.reduce(function (a, b) { return a + b.amount; }, 0)) + '</small></button>' +
        mb.map(function (b) { return '<button type="button" class="p591-mc' + (s.mode === 'month' && s.m === b.m ? ' on' : '') + (b.count ? '' : ' empty') + '" onclick="g591P(\'r\',\'m\',\'' + b.m + '\')" title="Tháng ' + b.m + '/' + s.year + ': ' + b.count + ' phiếu, đã thu ' + VND(b.amount) + '"><b>T' + b.m + '</b><small>' + (b.amount ? VNDs(b.amount) : b.count ? b.count + ' phiếu' : '—') + '</small><i style="height:' + Math.round(b.amount / mx * 100) + '%"></i></button>'; }).join('') + '</div>';
    }
    return '<div class="hrow"><div><span class="eyebrow">DOANH THU · V5.9</span><h1 class="title">Phiếu thu</h1><p class="sub">Hồ sơ thanh toán theo từng đợt: hoá đơn nháp → CĐT xác nhận → xuất hoá đơn → Kế toán xác nhận tiền về (ngày thực tế) để tính doanh thu và hoa hồng.</p></div>' +
      '<div class="tools"><button class="ghost" type="button" onclick="g591RExport()" title="Xuất các phiếu thu đang hiển thị (theo bộ lọc) ra Excel">⇩ Xuất Excel</button>' + (canReceipt() ? '<button class="btn" onclick="g32NewReceipt()">＋ Tạo phiếu thu</button>' : '') + '</div></div>' + periodBar('r', state.receipts, info, chips) +
      '<div class="cards">' + metric('Đã thu · ' + E(lab), VND(sum(scope, 'Đã xác nhận')), cnt(scope, 'Đã xác nhận') + ' phiếu đã xác nhận', '▧') +
      metric('Chờ xác nhận', VND(sum(scope, 'Chờ xác nhận')), cnt(scope, 'Chờ xác nhận') + ' phiếu' + (canConfirm() ? ' · chờ Kế toán xử lý' : ''), '⏳') +
      metric('Đã huỷ', VND(sum(scope, 'Đã huỷ')), cnt(scope, 'Đã huỷ') + ' phiếu', '⊘') +
      metric('Số phiếu thu', scope.length.toLocaleString('vi-VN'), list.length !== scope.length ? list.length + ' phiếu khớp tìm kiếm / trạng thái' : 'Trong ' + E(lab.toLowerCase()), '♛') + '</div>' +
      '<div class="card"><div class="tools"><input class="field" id="g32-rq" placeholder="Tìm mã phiếu, hợp đồng, người nộp…" value="' + E(rf.q) + '" oninput="g32RF(\'q\',this.value)">' +
      '<select class="field" onchange="g32RF(\'status\',this.value)">' + optList(['Tất cả trạng thái'].concat(RSTATUS), rf.status) + '</select></div>' +
      '<div class="tblwrap g510-hs" style="margin-top:16px"><table class="tbl g32-tbl"><thead><tr><th>Mã PT</th><th>Ngày thu</th><th>Hợp đồng</th><th>Khách hàng</th><th>Người nộp</th><th class="r">Số tiền</th><th>Hồ sơ</th><th>Trạng thái</th><th>Người lập / xác nhận</th>' + (canConfirm() ? '<th></th>' : '') + '</tr></thead><tbody>' +
      (list.length ? list.map(function (r) {
        var c = cmap[String(r.contractId)] || {}, d = dayOf(r);
        return '<tr class="clickable" onclick="g32OpenReceipt(\'' + r.id + '\')"><td><b>' + E(r.code) + '</b></td><td>' + fmtDate(d.day) + (d.by && d.by !== 'paid' ? '<div class="legend">' + (d.by === 'created' ? 'ngày lập' : 'chưa có ngày thu') + '</div>' : '') + '</td><td>' + E(c.code || '—') + '</td><td>' + E(c.customer || '') + '</td><td>' + E(r.payer) + '</td><td class="r"><b>' + VND(r.amount) + '</b></td><td>' + stepBadge(r) + '</td><td>' + tag(r.status) + '</td><td>' + E(r.createdBy || '') + (r.confirmedBy ? '<div class="legend">✓ ' + E(r.confirmedBy) + '</div>' : '') + '</td>' +
          (canConfirm() ? '<td onclick="event.stopPropagation()">' + (r.status === 'Chờ xác nhận' ? '<label class="g515-paid" title="Tích khi tiền đã về – hợp đồng tự hiện Đã thanh toán đợt này"><input type="checkbox" onchange="this.checked=false;g32ConfirmReceipt(\'' + r.id + '\')"> Đã thanh toán</label>' : r.status === 'Đã xác nhận' ? '<span class="g515-paid on">✓ Đã thanh toán</span>' : '') + '</td>' : '') + '</tr>';
      }).join('') : '<tr><td colspan="10" class="g32-empty">Không có phiếu thu trong ' + E(lab.toLowerCase()) + '.</td></tr>') +
      '</tbody></table></div><p class="legend" style="margin-top:10px">' + list.length + ' phiếu · ' + E(lab) + ' · Đã thu ' + VND(sum(list, 'Đã xác nhận')) + '</p></div>';
  }
  var RLIST = [];
  var VNDs = function (n) { n = Math.round(+n || 0); var a = Math.abs(n); return a >= 1e9 ? (Math.round(n / 1e7) / 100).toLocaleString('vi-VN') + ' tỷ' : a >= 1e6 ? (Math.round(n / 1e5) / 10).toLocaleString('vi-VN') + ' tr' : n.toLocaleString('vi-VN') + ' đ'; };
  function sheetLib() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    var p = typeof loadSheetJs17 === 'function' ? loadSheetJs17() : new Promise(function (res, rej) { var sc = document.createElement('script'); sc.src = 'assets/vendor/xlsx.full.min.js'; sc.onload = res; sc.onerror = function () { rej(new Error('Không tải được thư viện Excel')); }; document.head.appendChild(sc); });
    return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('Hết thời gian nạp thư viện Excel')); }, 12000); })]).then(function () { if (!window.XLSX) throw new Error('Không nạp được thư viện Excel'); return window.XLSX; });
  }
  // V5.9.1: Xuất Excel phiếu thu ĐANG HIỂN THỊ (theo bộ lọc thời gian + tìm kiếm + trạng thái)
  window.g591RExport = function () {
    var P = PER(), s = selOf('r'), rs = RLIST.slice(), cmap = {};
    state.contracts.forEach(function (c) { cmap[String(c.id)] = c; });
    sheetLib().then(function (X) {
      var H = ['Mã phiếu', 'Ngày thu', 'Căn cứ ngày', 'Mã HĐ', 'Khách hàng', 'Người nộp', 'Đợt', 'Số tiền', 'Hình thức', 'Ngày hoá đơn', 'Trạng thái', 'Người lập', 'Người xác nhận', 'Ghi chú'];
      var rows = [H].concat(rs.map(function (r) {
        var c = cmap[String(r.contractId)] || {}, d = P ? P.receiptDay(r) : { day: r.receivedDate || r.date, by: 'paid' }, st = (c.schedule || []).filter(function (x) { return String(x.id) === String(r.stageId); })[0];
        return [r.code || '', fmtDate(d.day), { paid: 'Ngày tiền về', date: 'Ngày trên phiếu (chưa có ngày thu)', created: 'Ngày lập phiếu' }[d.by] || '', c.code || '', c.customer || '', r.payer || '', st ? st.label : (r.stageLabelLark || ''), num(r.amount), r.method || '', r.invoiceDate ? fmtDate(r.invoiceDate) : '', r.status || '', r.createdBy || '', r.confirmedBy || '', r.note || ''];
      }));
      var ws = X.utils.aoa_to_sheet(rows);
      rows.forEach(function (r, i) { if (i) { var cell = ws[X.utils.encode_cell({ r: i, c: 7 })]; if (cell) cell.z = '#,##0'; } });
      ws['!cols'] = [14, 12, 20, 18, 30, 30, 18, 16, 14, 12, 14, 20, 24, 40].map(function (w) { return { wch: w }; });
      if (rows.length > 1) ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: H.length - 1 } }) };
      var wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Phiếu thu');
      var lab = P && s ? P.label(s, 'Phiếu chưa có ngày') : 'Tất cả';
      var info = X.utils.aoa_to_sheet([['DANH SÁCH PHIẾU THU – Goku CRM'], ['Bộ lọc: ' + lab + ' (theo ngày thu; phiếu chưa có ngày thu tính theo ngày trên phiếu / ngày lập)' + (rf.status !== 'Tất cả trạng thái' ? ' · ' + rf.status : '') + (rf.q ? ' · tìm "' + rf.q + '"' : '')], ['Số phiếu: ' + rs.length + ' · Đã thu: ' + VND(rs.filter(function (r) { return r.status === 'Đã xác nhận'; }).reduce(function (a, r) { return a + num(r.amount); }, 0))], ['Xuất lúc ' + new Date().toLocaleString('vi-VN') + ' bởi ' + G.me()]]);
      info['!cols'] = [{ wch: 120 }]; X.utils.book_append_sheet(wb, info, 'Thông tin');
      X.writeFile(wb, 'Phieu_thu_' + lab.replace(/[^\wÀ-ỹ]+/g, '_') + '_' + today() + '.xlsx', { compression: true });
      notice('Đã xuất ' + rs.length + ' phiếu thu (' + lab + ')');
    }).catch(function (e) { notice(e.message); });
  };
  window.g32RF = function (k, v) { rf[k] = v; render(); if (k === 'q') { var i = document.getElementById('g32-rq'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } } };

  // ---------- V4.6 · Hồ sơ thanh toán theo bước ----------
  var addDays = function (d, n) { return new Date(Date.parse((d || today()) + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); };
  var SIDX = { request: 0, draft: 0, invoice_confirmed: 1, issued: 2, paid: 3 };
  function stepIdx(r) { if (r.status === 'Đã xác nhận') return 4; if (r.noInvoice) return 3; var i = SIDX[r.step === 'request' ? 'draft' : (r.step || 'paid')]; return i == null ? 3 : i; }
  function stepBadge(r) {
    if (r.status === 'Đã huỷ') return '<span class="g46-step x">Đã huỷ</span>';
    if (r.status === 'Đã xác nhận') return '<span class="g46-step ok">✓ Tiền đã về</span>';
    if (r.noInvoice) return '<span class="g46-step s3">Chờ tiền về · không HĐ đơn</span>';
    var i = stepIdx(r), late = r.step === 'draft' && r.invoiceConfirmDue && r.invoiceConfirmDue < today();
    var txt = [(r.step === 'request' && !r.invoiceDraftDate && !r.invoiceDraftLink ? 'Chờ Kế toán lập HĐ nháp' : 'Chờ CĐT xác nhận HĐ nháp') + (r.invoiceConfirmDue ? ' · hẹn ' + fmtDate(r.invoiceConfirmDue) : ''), 'CĐT đã xác nhận · chờ xuất HĐ', 'Đã xuất HĐ · chờ tiền về', 'Chờ tiền về'][i];
    return '<span class="g46-step s' + i + (late ? ' late' : '') + '">' + E(txt) + (late ? ' ⚠' : '') + '</span>';
  }
  function stepper(r) {
    var labels = r.noInvoice ? [['Chờ tiền về', 'Khách thanh toán cá nhân / không xuất hoá đơn'], ['Tiền về', 'Kế toán xác nhận']] : [['Hoá đơn nháp', r.invoiceDraftDate ? 'Gửi ' + fmtDate(r.invoiceDraftDate) : 'Gửi CĐT xem'], ['CĐT xác nhận', r.invoiceConfirmedAt ? fmtDate(r.invoiceConfirmedAt) : (r.invoiceConfirmDue ? 'Hẹn ' + fmtDate(r.invoiceConfirmDue) : 'Chờ phản hồi')], ['Xuất hoá đơn', r.invoiceNo ? 'Số ' + r.invoiceNo : (r.invoiceDate ? fmtDate(r.invoiceDate) : '')], ['Tiền về', r.status === 'Đã xác nhận' ? fmtDate(r.receivedDate || r.date) : (r.expectedPayDate ? 'Dự kiến ' + fmtDate(r.expectedPayDate) : 'Kế toán xác nhận')]];
    // bước đang chờ: đã gửi nháp → chờ CĐT xác nhận; CĐT xác nhận → chờ xuất HĐ; đã xuất → chờ tiền về
    var cur = r.noInvoice ? (r.status === 'Đã xác nhận' ? 2 : 0) : r.status === 'Đã xác nhận' ? 4 : ({ request: 0, draft: r.invoiceDraftDate || r.invoiceDraftLink ? 1 : 0, invoice_confirmed: 2, issued: 3, paid: 3 }[r.step || 'paid']);
    return '<ol class="g46-stepper">' + labels.map(function (l, i) { var st = i < cur ? 'done' : i === cur ? 'cur' : ''; return '<li class="' + st + '"><span>' + (i < cur ? '✓' : i + 1) + '</span><b>' + E(l[0]) + '</b><small>' + E(l[1]) + '</small></li>'; }).join('') + '</ol>';
  }
  var canInv = function () { return canEdit() || canConfirm(); };

  window.g32NewReceipt = function (contractId) {
    ensure();
    if (!canReceipt()) { notice('Vai trò hiện tại không được lập phiếu thu'); return; }
    var open = state.contracts.filter(function (c) { return c.status !== 'Đã huỷ' && c.status !== 'Nháp' && collected(c) + pendingAmt(c) < c.total; });
    if (contractId) { var cc = byId(contractId); if (cc && cc.status === 'Nháp') { notice((cc.contractType === 'nocontract' ? 'Thoả thuận' : 'Hợp đồng') + ' đang ở trạng thái Nháp. Chuyển “' + (cc.contractType === 'nocontract' ? 'Đã chốt' : 'Đã ký') + '” trước khi lập phiếu thu.'); return; } }
    if (!open.length && !contractId) { notice('Chưa có hợp đồng đã ký còn phải thu'); return; }
    var c0 = contractId ? byId(contractId) : open[0];
    var nextStage = function (c) { return schedule(c).find(function (x) { return x.left > 0; }); };
    var suggest = function (c) { var nxt = nextStage(c); return Math.max(0, nxt ? Math.min(nxt.left, c.total - collected(c) - pendingAmt(c)) : c.total - collected(c) - pendingAmt(c)); };
    var noInv = c0.invoiceRequired === false || c0.contractType === 'nocontract', ns = nextStage(c0);
    var P58 = G.pay58, sug = P58 && window.GokuPayTerms ? GokuPayTerms.suggestStage(c0, state.receipts) : null;
    if (sug) { ns = { s: sug.s, left: Math.max(0, sug.amount - sug.covered) }; suggest = function (c) { var x = GokuPayTerms.suggestStage(c, state.receipts); return Math.max(0, Math.min(x ? x.amount - x.covered : Infinity, c.total - collected(c) - pendingAmt(c))); }; }
    G.modal('<div class="between"><h2>Lập hồ sơ thanh toán / phiếu thu</h2><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<div class="g32-grid2"><label class="g32-label full">Hợp đồng / thoả thuận<select class="field" id="g32r_contract" onchange="g32RSuggest()">' +
      (contractId ? [c0] : open).map(function (c) { return '<option value="' + c.id + '" data-s="' + suggest(c) + '" data-p="' + E(c.customer) + '" data-n="' + (c.invoiceRequired === false || c.contractType === 'nocontract' ? 1 : 0) + '"' + (c === c0 ? ' selected' : '') + '>' + E(c.code + ' · ' + c.customer + ' · còn ' + VND(c.total - collected(c))) + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label full">Đợt thanh toán ' + (P58 ? '<small class="legend">đối trừ đúng đợt · gợi ý đợt đến hạn sớm nhất còn nợ</small>' : '') + '<select class="field" id="g32r_stage"' + (P58 ? ' onchange="g58RStage()"' : '') + '>' + (P58 ? P58.stageOptions(c0) : (c0.schedule || []).map(function (st) { return '<option value="' + E(st.id) + '"' + (ns && ns.s === st ? ' selected' : '') + '>' + E(st.label) + ' · ' + st.percent + '%' + (st.due ? ' · hạn ' + fmtDate(st.due) : '') + '</option>'; }).join('')) + '</select></label>' +
      '<label class="g32-label">Số tiền (đã gồm VAT nếu có)<input class="field" id="g32r_amount" inputmode="numeric" oninput="g32Money(this);g32RWords()" value="' + suggest(c0).toLocaleString('vi-VN') + '"></label>' +
      '<label class="g32-label">Ngày dự kiến tiền về<input class="field" id="g32r_date" type="date" value="' + E((ns && ns.s.due) || today()) + '"></label>' +
      '<p class="legend full" id="g32r_words">' + E(words(suggest(c0))) + '</p>' +
      '<label class="g32-label">Hình thức<select class="field" id="g32r_method">' + optList(METHODS, noInv ? 'Chuyển khoản cá nhân' : 'Chuyển khoản') + '</select></label>' +
      '<label class="g32-label">Người nộp tiền<input class="field" id="g32r_payer" value="' + E(c0.customer) + '"></label>' +
      '<label class="g32-label full g46-chk"><input type="checkbox" id="g32r_noinv"' + (noInv ? ' checked' : '') + ' onchange="g46NoInv(this.checked)"> Không xuất hoá đơn (thanh toán cá nhân / dự án không ký HĐ)</label>' +
      '<fieldset class="full g46-invbox" id="g46_invbox"' + (noInv ? ' style="display:none"' : '') + '><legend>Hoá đơn nháp</legend><div class="g32-grid2">' +
      '<label class="g32-label">Ngày gửi hoá đơn nháp<input class="field" id="g32r_draftDate" type="date" value="' + today() + '"></label>' +
      '<label class="g32-label">CĐT hẹn xác nhận hoá đơn trước ngày<input class="field" id="g32r_confirmDue" type="date" value="' + addDays(today(), 7) + '"><span class="g46-quick">' + [3, 5, 7, 10].map(function (n) { return '<button type="button" class="ghost" onclick="document.getElementById(\'g32r_confirmDue\').value=\'' + addDays(today(), n) + '\'">+' + n + ' ngày</button>'; }).join('') + '</span></label>' +
      '<label class="g32-label full">Link hoá đơn nháp (Drive / email / phần mềm HĐĐT)<input class="field" id="g32r_draftLink" placeholder="https://…"></label></div><p class="legend">Trợ lý AI nhắc Admin hồ sơ / Kế toán 1 ngày trước và đúng ngày hẹn nếu CĐT chưa xác nhận.</p></fieldset>' +
      '<label class="g32-label">Loại hồ sơ<select class="field" id="g32r_docType"><option>Tạm ứng</option><option>Nghiệm thu</option><option>Thanh toán</option></select></label>' +
      '<label class="g32-label">Ngày nghiệm thu<input class="field" id="g32r_acceptDate" type="date"></label>' +
      '<label class="g32-label full">Link hồ sơ nghiệm thu / đề nghị thanh toán<input class="field" id="g32r_acceptLink" placeholder="Liên kết Drive, Lark hoặc kho tài liệu nội bộ"></label>' +
      '<label class="g32-label full">Diễn giải<input class="field" id="g32r_note" placeholder="Thanh toán đợt 1 hợp đồng…"></label></div>' +
      '<p class="g32-muted">Hồ sơ đi qua các bước: hoá đơn nháp → CĐT xác nhận → xuất hoá đơn → Kế toán xác nhận tiền về (chỉnh được ngày tiền về thực tế).</p>' +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" onclick="g32SaveReceipt(false)">Lưu hồ sơ</button></div>');
  };
  window.g46NoInv = function (on) { var b = document.getElementById('g46_invbox'); if (b) b.style.display = on ? 'none' : ''; var m = document.getElementById('g32r_method'); if (m && on) m.value = 'Chuyển khoản cá nhân'; };
  window.g32RSuggest = function () { var s = document.getElementById('g32r_contract'), o = s.options[s.selectedIndex]; document.getElementById('g32r_amount').value = (+o.dataset.s).toLocaleString('vi-VN'); document.getElementById('g32r_payer').value = o.dataset.p; var c = byId(s.value), st = document.getElementById('g32r_stage'); if (st) st.innerHTML = G.pay58 && c ? G.pay58.stageOptions(c) : ((c && c.schedule) || []).map(function (x) { return '<option value="' + E(x.id) + '">' + E(x.label) + ' · ' + x.percent + '%</option>'; }).join(''); var n = document.getElementById('g32r_noinv'); if (n) { n.checked = o.dataset.n === '1'; g46NoInv(n.checked); } window.g32RWords(); };
  // V5.8: đổi đợt → gợi ý số tiền = phần còn lại của đợt
  window.g58RStage = function () { var st = document.getElementById('g32r_stage'), o = st && st.options[st.selectedIndex], a = document.getElementById('g32r_amount'); if (o && a && o.dataset.left) { a.value = (+o.dataset.left).toLocaleString('vi-VN'); window.g32RWords(); } };
  window.g32RWords = function () { var el = document.getElementById('g32r_words'); if (el) el.textContent = words(num(document.getElementById('g32r_amount').value)); };
  window.g32SaveReceipt = function () {
    var g = function (k) { var e = document.getElementById('g32r_' + k); return e ? (e.type === 'checkbox' ? e.checked : e.value) : ''; };
    var v = { contract: g('contract'), amount: num(g('amount')), date: g('date'), method: g('method'), payer: String(g('payer')).trim(), note: String(g('note')).trim(), stageId: g('stage'), documentType: g('docType'), acceptanceDate: g('acceptDate'), acceptanceLink: String(g('acceptLink')).trim(), noInvoice: !!g('noinv'), invoiceDraftDate: g('draftDate'), invoiceConfirmDue: g('confirmDue'), invoiceDraftLink: String(g('draftLink')).trim() };
    var c = byId(v.contract); if (!c) return;
    if (v.amount <= 0) { notice('Nhập số tiền thu'); return; }
    if (!v.stageId && (c.schedule || []).length) { notice('Hãy chọn đợt thanh toán trong hợp đồng'); return; }
    var left = c.total - collected(c) - pendingAmt(c);
    if (server && !canEdit() && canConfirm() && G.pay58) { // V5.8: Kế toán lập phiếu qua API (máy chủ kiểm tra quyền & số tiền)
      return G.pay58.createReceipt(c.id, { stageId: v.stageId, amount: v.amount, date: v.date, method: v.method, payer: v.payer, note: v.note, documentType: v.documentType, acceptanceDate: v.acceptanceDate, acceptanceLink: v.acceptanceLink, noInvoice: v.noInvoice, invoiceDraftDate: v.invoiceDraftDate, invoiceConfirmDue: v.invoiceConfirmDue, invoiceDraftLink: v.invoiceDraftLink });
    }
    var finish = function () {
      var r = { id: uid('pt_'), code: nextCode('PT', state.receipts), contractId: c.id, date: v.date || today(), amount: v.amount, method: v.method, payer: v.payer, ref: '', note: v.note, stageId: v.stageId, documentType: v.documentType, acceptanceDate: v.acceptanceDate, acceptanceLink: v.acceptanceLink,
        noInvoice: v.noInvoice, step: v.noInvoice ? 'paid' : 'draft', status: 'Chờ xác nhận', createdBy: G.me(), createdAt: new Date().toISOString(), confirmedBy: '', confirmedAt: '' };
      if (!v.noInvoice) { r.invoiceDraftDate = v.invoiceDraftDate; r.invoiceConfirmDue = v.invoiceConfirmDue; r.invoiceDraftLink = v.invoiceDraftLink; }
      r.stepLog = [{ at: new Date().toISOString(), by: G.me(), text: v.noInvoice ? 'Lập phiếu thu (không xuất hoá đơn)' : 'Gửi hoá đơn nháp' + (v.invoiceConfirmDue ? ', CĐT hẹn xác nhận ' + fmtDate(v.invoiceConfirmDue) : '') }];
      state.receipts.unshift(r);
      autoStatus(c);
      G.closeModal(); save(); drawer = { type: 'receipt', id: r.id }; render(); notice('Đã lập ' + r.code + (v.noInvoice ? ' · chờ Kế toán xác nhận tiền về' : ' · chờ CĐT xác nhận hoá đơn'));
    };
    if (v.amount > left) G.ask('Số tiền ' + VND(v.amount) + ' lớn hơn phần còn phải thu (' + VND(left) + '). Vẫn lưu?', { ok: 'Vẫn lưu' }).then(function (y) { if (y) finish(); });
    else finish();
  };
  // Trên máy chủ, việc chuyển Đã ký → Đang thực hiện khi có tiền về do server/workflow.js làm.
  function autoStatus(c) { if (G.mode === 'server') return; if (c.status === 'Đã ký' && collected(c) > 0) c.status = 'Đang thực hiện'; }
  function rById(id) { return state.receipts.find(function (x) { return String(x.id) === String(id); }); }
  function logStep(r, text) { r.stepLog = (Array.isArray(r.stepLog) ? r.stepLog : []).concat([{ at: new Date().toISOString(), by: G.me(), text: text }]).slice(-30); r.updatedBy = G.me(); r.updatedAt = new Date().toISOString(); }
  function readInv(r) {
    var g = function (k) { var e = document.getElementById('g46i_' + k); return e ? e.value : undefined; };
    ['invoiceDraftDate', 'invoiceDraftLink', 'invoiceConfirmDue', 'invoiceNo', 'invoiceDate', 'invoiceLink', 'invoiceNote', 'expectedPayDate', 'receivedDate'].forEach(function (k) { var v = g(k); if (v !== undefined) { v = String(v).trim(); if (v) r[k] = v; else delete r[k]; } });
    var refEl = document.getElementById('g46i_ref'); if (refEl && canConfirm()) r.ref = refEl.value.trim();
  }
  window.g46Step = function (id, step) {
    var r = rById(id); if (!r || !canInv()) return; readInv(r);
    var txt = { draft: 'Gửi lại hoá đơn nháp', invoice_confirmed: 'CĐT đã xác nhận hoá đơn', issued: 'Đã xuất hoá đơn chính thức' + (r.invoiceNo ? ' số ' + r.invoiceNo : '') }[step];
    if (step === 'invoice_confirmed') r.invoiceConfirmedAt = today();
    if (step === 'issued' && !r.invoiceNo && !r.invoiceLink && !(r.invoiceFiles || []).length) { notice('Nhập số hoá đơn hoặc đính kèm hoá đơn đã xuất trước.'); return; }
    if (step === 'issued' && !r.invoiceDate) r.invoiceDate = today();
    r.step = step; logStep(r, txt); save(); render(); notice(txt);
  };
  window.g46SaveInv = function (id) { var r = rById(id); if (!r) return; readInv(r); if (r.step === 'request' && (r.invoiceDraftDate || r.invoiceDraftLink)) r.step = 'draft'; logStep(r, 'Cập nhật hồ sơ hoá đơn'); save(); render(); notice('Đã lưu ' + r.code); };
  window.g46Upload = function (id, input) {
    var r = rById(id), f = input.files && input.files[0]; if (!r || !f) return;
    if (!server) { notice('Bản demo không lưu tệp – dùng link lưu trữ hoá đơn.'); return; }
    if (f.size > 25 * 1024 * 1024) { notice('Tệp tối đa 25 MB'); return; }
    notice('Đang tải ' + f.name + '…');
    fetch('/api/files?name=' + encodeURIComponent(f.name) + '&ref=receipts', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: f }).then(function (x) { return x.json(); }).then(function (d) {
      if (!d.ok) { notice(d.error || 'Không tải được tệp'); return; }
      readInv(r); r.invoiceFiles = (r.invoiceFiles || []).concat([{ id: d.file.id, name: d.file.name, size: d.file.size, at: d.file.at, by: d.file.by }]); logStep(r, 'Đính kèm hoá đơn ' + d.file.name); save(); render(); notice('Đã đính kèm ' + d.file.name);
    }).catch(function () { notice('Không tải được tệp'); });
  };
  window.g46DelFile = function (id, fid) { var r = rById(id); if (!r) return; r.invoiceFiles = (r.invoiceFiles || []).filter(function (x) { return x.id !== fid; }); logStep(r, 'Gỡ tệp hoá đơn'); save(); render(); };
  window.g32ConfirmReceipt = function (id) {
    if (!canConfirm()) { notice('Chỉ Kế toán được xác nhận phiếu thu'); return; }
    var r = rById(id); if (!r) return;
    if (document.getElementById('g46i_receivedDate')) readInv(r);
    var invWarn = !r.noInvoice && r.step !== 'issued' ? '<p class="g32-warn">Hồ sơ chưa ở bước “Đã xuất hoá đơn”. Vẫn có thể xác nhận nếu tiền đã về trước.</p>' : '';
    G.modal('<div class="between"><h2>Xác nhận tiền về · ' + E(r.code) + '</h2><button class="ghost" onclick="g32Close()">✕</button></div>' + invWarn +
      '<div class="g32-grid2"><label class="g32-label">Số tiền<input class="field" disabled value="' + VND(r.amount) + '"></label><label class="g32-label">Ngày tiền về thực tế<input class="field" type="date" id="g46c_date" value="' + E(r.receivedDate || (r.date > today() ? today() : r.date) || today()) + '"></label>' +
      '<label class="g32-label full">Số chứng từ / mã giao dịch ngân hàng<input class="field" id="g46c_ref" value="' + E(r.ref || '') + '"></label></div>' +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" onclick="g46DoConfirm(\'' + r.id + '\')">✓ Đã nhận tiền</button></div>');
  };
  window.g46DoConfirm = function (id) {
    var r = rById(id); if (!r) return;
    if (r.documentType === 'Nghiệm thu' && !r.acceptanceLink) { notice('Cần hồ sơ nghiệm thu trước khi xác nhận.'); return; }
    var d = document.getElementById('g46c_date').value; if (!d) { notice('Chọn ngày tiền về'); return; }
    r.receivedDate = d; r.ref = document.getElementById('g46c_ref').value.trim();
    r.status = 'Đã xác nhận'; r.confirmedBy = G.me(); r.confirmedAt = new Date().toISOString(); logStep(r, 'Kế toán xác nhận tiền về ngày ' + fmtDate(d));
    var c = byId(r.contractId); if (c) autoStatus(c);
    G.closeModal(); save(); render(); notice('Đã xác nhận ' + r.code + ' · tiền về ' + fmtDate(d));
  };
  window.g32OpenReceipt = function (id) { drawer = { type: 'receipt', id: id }; render(); };
  function receiptDrawer(id) {
    var r = rById(id); if (!r) return '';
    var c = byId(r.contractId) || {};
    var pending = r.status === 'Chờ xác nhận', dis = (canEdit() && pending) ? '' : ' disabled', idis = (canInv() && pending) ? '' : ' disabled';
    var f = function (label, html, cls) { return '<label class="g32-label' + (cls ? ' ' + cls : '') + '">' + label + html + '</label>'; };
    var iin = function (k, type, ph) { return '<input class="field" id="g46i_' + k + '" type="' + (type || 'text') + '" value="' + E(r[k] || '') + '"' + idis + (ph ? ' placeholder="' + E(ph) + '"' : '') + '>'; };
    var lnk = function (u, t) { return u && /^https?:\/\//i.test(u) ? ' <a href="' + E(u) + '" target="_blank" rel="noopener noreferrer">' + (t || 'Mở ↗') + '</a>' : ''; };
    var step = r.step || 'paid'; if (step === 'request') step = 'draft'; // V5.15: "Chờ Kế toán lập hoá đơn nháp" dùng chung khung ①
    var late = step === 'draft' && r.invoiceConfirmDue && r.invoiceConfirmDue < today();
    var inv = r.noInvoice ? '<div class="g46-sec"><p class="g32-muted">Phiếu thu không xuất hoá đơn (thanh toán cá nhân / dự án không ký HĐ).</p></div>' :
      '<div class="g46-sec' + (step === 'draft' ? ' cur' : ' done') + '"><h4>① Hoá đơn nháp' + (late ? ' <span class="g32-red">· CĐT quá hẹn xác nhận</span>' : '') + '</h4><div class="g32-grid3">' + f('Ngày gửi', iin('invoiceDraftDate', 'date')) + f('CĐT hẹn xác nhận trước ngày', iin('invoiceConfirmDue', 'date')) + f('Link hoá đơn nháp' + lnk(r.invoiceDraftLink), iin('invoiceDraftLink', 'url', 'https://…')) + '</div>' +
        (step === 'draft' && !idis ? '<div class="g32-actions"><span class="g46-quick">Dời hẹn: ' + [2, 3, 5, 7].map(function (n) { return '<button type="button" class="ghost" onclick="document.getElementById(\'g46i_invoiceConfirmDue\').value=\'' + addDays(today(), n) + '\'">+' + n + ' ngày</button>'; }).join('') + '</span><button class="btn" onclick="g46Step(\'' + r.id + '\',\'invoice_confirmed\')">✓ CĐT đã xác nhận hoá đơn</button></div>' : (r.invoiceConfirmedAt ? '<p class="legend">✓ CĐT xác nhận ngày ' + fmtDate(r.invoiceConfirmedAt) + '</p>' : '')) + '</div>' +
      '<div class="g46-sec' + (step === 'invoice_confirmed' ? ' cur' : ['issued', 'paid'].indexOf(step) >= 0 ? ' done' : ' todo') + '"><h4>② Xuất hoá đơn chính thức</h4><div class="g32-grid3">' + f('Số hoá đơn', iin('invoiceNo', 'text', 'vd: 0001234')) + f('Ngày xuất', iin('invoiceDate', 'date')) + f('Link lưu trữ hoá đơn' + lnk(r.invoiceLink), iin('invoiceLink', 'url', 'https://…')) + '</div>' +
        '<div class="g46-files">' + (r.invoiceFiles || []).map(function (x) { return '<span class="g46-file"><a href="/api/files/' + encodeURIComponent(x.id) + '" target="_blank" rel="noopener">📎 ' + E(x.name) + '</a>' + (!idis ? '<button class="ghost g32-x" onclick="g46DelFile(\'' + r.id + '\',\'' + x.id + '\')">🗑</button>' : '') + '</span>'; }).join('') + (!idis ? '<label class="ghost g46-upl">📎 Đính kèm hoá đơn (PDF / ảnh)<input type="file" accept=".pdf,.png,.jpg,.jpeg,.xml,.zip" hidden onchange="g46Upload(\'' + r.id + '\',this)"></label>' : '') + '</div>' +
        (step === 'invoice_confirmed' && !idis ? '<div class="g32-actions"><button class="btn" onclick="g46Step(\'' + r.id + '\',\'issued\')">✓ Đã xuất hoá đơn</button></div>' : '') + '</div>';
    var money = '<div class="g46-sec' + (pending && (r.noInvoice || ['issued', 'paid'].indexOf(step) >= 0) ? ' cur' : r.status === 'Đã xác nhận' ? ' done' : ' todo') + '"><h4>' + (r.noInvoice ? '①' : '③') + ' Tiền về – Kế toán xác nhận</h4><div class="g32-grid3">' + f('Ngày dự kiến tiền về', iin('expectedPayDate', 'date')) + f('Ngày tiền về thực tế', '<input class="field" id="g46i_receivedDate" type="date" value="' + E(r.receivedDate || '') + '"' + ((canConfirm() && pending) ? '' : ' disabled') + '>') +
      (canConfirm() || canEdit() ? f('Số chứng từ ngân hàng', '<input class="field" id="g46i_ref" value="' + E(r.ref || '') + '"' + ((canConfirm() && pending) ? '' : ' disabled') + '>') : '') + '</div>' +
      (r.confirmedBy ? '<p class="legend">✓ ' + E(r.confirmedBy) + ' xác nhận' + (r.confirmedAt ? ' lúc ' + new Date(r.confirmedAt).toLocaleString('vi-VN') : '') + '</p>' : '') + '</div>';
    return '<div class="drawerbg g32-drawerbg" onclick="if(event.target===this)closeDrawer()"><aside class="drawer g32-drawer" style="width:min(760px,100vw)">' +
      '<div class="between"><div><span class="eyebrow">HỒ SƠ THANH TOÁN · PHIẾU THU</span><h2 style="margin:4px 0">' + E(r.code) + '</h2><div class="sub">' + E(c.code || '') + ' · ' + E(c.customer || '') + '</div></div><div class="g32-actions">' + tag(r.status) + '<button class="ghost" onclick="g32PrintReceipt(\'' + r.id + '\')">🖨 In phiếu</button><button class="ghost" onclick="closeDrawer()">✕</button></div></div>' +
      stepper(r) +
      '<div class="g32-kpis"><div><span>Số tiền</span><b>' + VND(r.amount) + '</b></div><div><span>Bằng chữ</span><b style="font-size:13px">' + E(words(r.amount)) + '</b></div></div>' +
      inv + money + stageBox(r, c) +
      '<details class="g46-more"' + (canEdit() && pending ? ' open' : '') + '><summary>Thông tin phiếu thu</summary><div class="g32-grid2">' +
      f('Ngày dự kiến / ngày lập', '<input class="field" id="g32re_date" type="date" value="' + E(r.date) + '"' + dis + '>') +
      f('Số tiền', '<input class="field" id="g32re_amount" inputmode="numeric" oninput="g32Money(this)" value="' + num(r.amount).toLocaleString('vi-VN') + '"' + dis + '>') +
      f('Hình thức', '<select class="field" id="g32re_method"' + dis + '>' + optList(METHODS, r.method) + '</select>') +
      f('Người nộp', '<input class="field" id="g32re_payer" value="' + E(r.payer) + '"' + dis + '>') +
      f('Link nghiệm thu / đề nghị thanh toán' + lnk(r.acceptanceLink), '<input class="field" id="g32re_acceptLink" value="' + E(r.acceptanceLink || '') + '"' + dis + '>', 'full') +
      f('Ngày nghiệm thu', '<input class="field" id="g32re_acceptDate" type="date" value="' + E(r.acceptanceDate || '') + '"' + dis + '>') +
      f('Loại hồ sơ', '<input class="field" disabled value="' + E(r.documentType || '—') + '">') +
      f('Diễn giải', '<input class="field" id="g32re_note" value="' + E(r.note) + '"' + dis + '>', 'full') + '</div></details>' +
      ((r.stepLog || []).length ? '<details class="g46-more"><summary>Nhật ký hồ sơ (' + r.stepLog.length + ')</summary><ul class="g46-log">' + r.stepLog.slice().reverse().map(function (x) { return '<li><small>' + new Date(x.at).toLocaleString('vi-VN') + ' · ' + E(x.by) + '</small> ' + E(x.text) + '</li>'; }).join('') + '</ul></details>' : '') +
      '<div class="g32-sticky"><button class="ghost" onclick="g32OpenContract(\'' + c.id + '\')">← ' + E(c.code || 'Hợp đồng') + '</button><div class="g32-actions">' +
      (canConfirm() && r.status !== 'Đã huỷ' && r.status !== 'Đã xác nhận' ? '<button class="ghost danger" onclick="g32CancelReceipt(\'' + r.id + '\')">Huỷ phiếu</button>' : '') +
      (!idis ? '<button class="ghost" onclick="' + (canEdit() ? 'g32SaveReceiptEdit' : 'g46SaveInv') + '(\'' + r.id + '\')">Lưu</button>' : '') +
      (canConfirm() && pending ? '<button class="btn" onclick="g32ConfirmReceipt(\'' + r.id + '\')">✓ Đã thanh toán – xác nhận tiền về</button>' : '') + '</div></div></aside></div>';
  }
  // V5.8: đợt đối trừ của phiếu thu (Kế toán / Sales Admin đối trừ đúng đợt; phiếu đã xác nhận chỉ Kế toán)
  function stageBox(r, c) {
    if (!G.pay58 || !c || !c.id || !(c.schedule || []).length) return '';
    var R = G.pay58.rights(c), st = (c.schedule || []).find(function (x) { return String(x.id) === String(r.stageId); });
    var can = R.allocate && r.status !== 'Đã huỷ' && (r.status !== 'Đã xác nhận' || canConfirm() || role() === 'bod' || role() === 'admin');
    return '<div class="g46-sec g58-stage"><h4>Đợt đối trừ</h4>' + (can ? '<div class="g58-stagerow"><select class="field" id="g58_stage">' + G.pay58.stageOptions(c, r.stageId) + '</select><button class="btn" onclick="g58Alloc(\'' + r.id + '\')">Đối trừ vào đợt</button></div>' : '<p>' + E(st ? st.label : 'Chưa gắn đợt – phân bổ tuần tự') + '</p>') +
      '<p class="legend">Số đã thu / còn lại của từng đợt tính theo đợt được đối trừ; phiếu chưa gắn đợt phân bổ lần lượt cho các đợt còn nợ.' + (G.pay58.rights(c).invoice && !r.noInvoice ? ' Ngày xuất hoá đơn ở bước ② là ngày mốc của đợt có căn cứ “Ngày xuất hoá đơn”.' : '') + '</p></div>';
  }
  window.g58Alloc = function (id) { var el = document.getElementById('g58_stage'); if (el && G.pay58) G.pay58.allocate(id, el.value); };
  window.g32SaveReceiptEdit = function (id) {
    var r = rById(id); if (!r) return;
    var g = function (k) { var e = document.getElementById('g32re_' + k); return e ? e.value : ''; };
    readInv(r);
    if (document.getElementById('g32re_amount')) Object.assign(r, { date: g('date'), amount: num(g('amount')), method: g('method'), payer: g('payer').trim(), note: g('note').trim(), acceptanceLink: g('acceptLink').trim(), acceptanceDate: g('acceptDate') });
    logStep(r, 'Cập nhật phiếu thu'); save(); render(); notice('Đã lưu ' + r.code);
  };
  window.g32CancelReceipt = function (id) {
    var r = rById(id); if (!r) return;
    G.ask('Lý do huỷ ' + r.code + ':', { title: 'Huỷ phiếu thu', input: '', ok: 'Huỷ phiếu', danger: true }).then(function (why) { if (why === null) return;
    r.status = 'Đã huỷ'; r.note = (r.note ? r.note + ' · ' : '') + 'Huỷ: ' + why; r.cancelledBy = G.me();
    save(); render(); notice('Đã huỷ ' + r.code); });
  };

  // ---------- In ấn ----------
  function printDoc(title, body) {
    var w = window.open('', '_blank');
    if (!w) { notice('Trình duyệt chặn cửa sổ in. Cho phép pop-up rồi thử lại.'); return; }
    w.document.write('<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>' + E(title) + '</title><style>body{font-family:"Times New Roman",serif;font-size:15px;color:#111;max-width:760px;margin:30px auto;padding:0 24px;line-height:1.5}h1{text-align:center;font-size:22px;margin:6px 0}table{width:100%;border-collapse:collapse;margin:12px 0}td,th{border:1px solid #444;padding:6px 8px;text-align:left}th{background:#f2f2f2}.r{text-align:right}.c{text-align:center}.sign{display:grid;grid-template-columns:repeat(4,1fr);text-align:center;margin-top:40px;gap:10px}.sign div{min-height:110px}.head{display:flex;justify-content:space-between;font-size:13px}@media print{button{display:none}}</style></head><body>' + body + '<p class="c"><button onclick="print()">In / Lưu PDF</button></p></body></html>');
    w.document.close();
  }
  window.g32PrintReceipt = function (id) {
    var r = state.receipts.find(function (x) { return x.id === id; }); if (!r) return;
    var c = state.contracts.find(function (x) { return x.id === r.contractId; }) || {};
    printDoc(r.code, '<div class="head"><div><b>CÔNG TY CỔ PHẦN GOKU VIỆT NAM</b><br>goku.agency</div><div>Số: <b>' + E(r.code) + '</b><br>Ngày ' + fmtDate(r.date) + '</div></div><h1>PHIẾU THU</h1>' +
      '<p>Họ tên người nộp tiền: <b>' + E(r.payer) + '</b></p><p>Lý do nộp: ' + E(r.note || ('Thanh toán hợp đồng ' + (c.code || ''))) + '</p><p>Theo hợp đồng: ' + E((c.code || '') + ' – ' + (c.name || '')) + '</p>' +
      '<p>Số tiền: <b>' + VND(r.amount) + '</b></p><p>Viết bằng chữ: <i>' + E(words(r.amount)) + '</i></p><p>Hình thức: ' + E(r.method) + (r.ref ? ' · Chứng từ: ' + E(r.ref) : '') + '</p><p>Trạng thái: ' + E(r.status) + '</p>' +
      '<div class="sign"><div><b>Giám đốc</b><br><i>(Ký, họ tên)</i></div><div><b>Kế toán</b><br><i>(Ký, họ tên)</i><br><br><br>' + E(r.confirmedBy || '') + '</div><div><b>Người nộp tiền</b><br><i>(Ký, họ tên)</i></div><div><b>Người lập phiếu</b><br><i>(Ký, họ tên)</i><br><br><br>' + E(r.createdBy || '') + '</div></div>');
  };
  window.g32PrintContract = function (id) {
    var c = state.contracts.find(function (x) { return x.id === id; }); if (!c) return;
    printDoc(c.code, '<div class="head"><div><b>CÔNG TY CỔ PHẦN GOKU VIỆT NAM</b></div><div>Số: <b>' + E(c.code) + '</b></div></div><h1>TÓM TẮT HỢP ĐỒNG &amp; LỊCH THANH TOÁN</h1>' +
      '<table><tr><th>Khách hàng</th><td>' + E(c.customer) + '</td><th>Quote</th><td>' + E(c.quote || '—') + '</td></tr><tr><th>Nội dung</th><td colspan="3">' + E(c.name) + '</td></tr><tr><th>Ngày ký</th><td>' + fmtDate(c.signDate) + '</td><th>Thời hạn</th><td>' + fmtDate(c.start) + ' – ' + fmtDate(c.end) + '</td></tr>' +
      '<tr><th>Giá trị trước VAT</th><td class="r">' + VND(c.value) + '</td><th>VAT (' + E(vatLabel(c)) + ')</th><td class="r">' + VND(c.vatAmount) + '</td></tr><tr><th>Tổng thanh toán</th><td class="r" colspan="3"><b>' + VND(c.total) + '</b> – <i>' + E(words(c.total)) + '</i></td></tr></table>' +
      '<table><thead><tr><th>Đợt</th><th class="c">%</th><th>Hạn</th><th class="r">Số tiền</th><th class="r">Đã thu</th></tr></thead><tbody>' + schedule(c).map(function (x) { return '<tr><td>' + E(x.s.label) + '</td><td class="c">' + x.s.percent + '%</td><td>' + fmtDate(x.s.due) + '</td><td class="r">' + VND(x.amount) + '</td><td class="r">' + VND(x.covered) + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<p>Sales phụ trách: ' + E(c.sales) + (c.link ? ' · File hợp đồng: ' + E(c.link) : '') + '</p>');
  };

  // ---------- V4.6 · Hoa hồng (trong Báo cáo) – lấy từ máy chủ, chỉ người được hưởng / Kế toán thấy ----------
  var REP = { key: '', data: null, loading: false, period: 'month' };
  function repRange() { var t = today(), y = t.slice(0, 4), m = t.slice(0, 7); var last = function (ym) { var d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)); return d.toISOString().slice(0, 10); };
    if (REP.period === 'month') return { from: m + '-01', to: last(m), label: 'Tháng ' + m.slice(5) + '/' + y };
    if (REP.period === 'prev') { var d = new Date(Date.UTC(+y, +m.slice(5) - 2, 1)).toISOString().slice(0, 7); return { from: d + '-01', to: last(d), label: 'Tháng ' + d.slice(5) + '/' + d.slice(0, 4) }; }
    if (REP.period === 'year') return { from: y + '-01-01', to: y + '-12-31', label: 'Năm ' + y };
    return { from: '', to: '', label: 'Tất cả' }; }
  function repData() {
    var r = repRange(), k = r.from + '|' + r.to + '|' + state.receipts.length + '|' + state.contracts.length;
    if (!server && !/^(sales|account_)/.test(role()) && role() !== 'accountant' && role() !== 'bod') return { ok: false, error: 'Theo quy định, hoa hồng Sales chỉ Sales đó xem được (bản demo: chuyển vai trò Sales để xem).' };
    if (!server) { var res = window.GokuSalesCalc ? GokuSalesCalc.compute({ contracts: state.contracts, receipts: state.receipts, plan: state.salesPlan || {}, policy: state.commissionPolicy || {}, users: demoUsers(), payouts: state.commissionPayouts, from: r.from, to: r.to }) : { rows: [], people: [] }; var own = role() !== 'accountant' && role() !== 'bod', mn = function (x) { return !own || (window.GokuSalesCalc && GokuSalesCalc.norm(x.person) === GokuSalesCalc.norm(G.me())); }; return { ok: true, level: own ? 'own' : 'all', rows: res.rows.filter(mn), people: res.people.filter(mn) }; }
    if (REP.key !== k && !REP.loading) { REP.loading = true; G.api('/api/sales/commission?from=' + r.from + '&to=' + r.to).then(function (x) { REP.loading = false; REP.key = k; REP.data = x.ok ? x.data : { ok: false, error: (x.data && x.data.error) || 'Không tải được' }; if (page === 'reports') { var el = document.getElementById('g32-commission'); if (el) el.outerHTML = commissionReport(); } }); }
    return REP.key === k ? REP.data : null;
  }
  window.g46RepPeriod = function (v) { REP.period = v; REP.key = ''; var el = document.getElementById('g32-commission'); if (el) el.outerHTML = commissionReport(); };
  function commissionReport() {
    ensure();
    var d = repData(), r = repRange(), fin = canConfirm();
    var sel = '<select class="field" onchange="g46RepPeriod(this.value)">' + [['month', 'Tháng này'], ['prev', 'Tháng trước'], ['year', 'Năm nay'], ['all', 'Tất cả']].map(function (o) { return '<option value="' + o[0] + '"' + (REP.period === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
    var head = '<div class="card g32-panel" id="g32-commission"><div class="between"><div><span class="eyebrow">V4.6 · HOA HỒNG SALES THEO KPI · TIỀN THỰC THU</span><h3 style="margin:2px 0">' + (d && d.level === 'own' ? 'Hoa hồng của tôi' : 'Hoa hồng Sales') + '</h3><p class="g32-muted">Doanh số tính HH = giá trị HĐ trước VAT − chiết khấu − refund. Tỷ lệ theo mức đạt KPI tháng ghi nhận × loại job; chi theo tiền khách đã trả.</p></div><div class="g32-actions">' + sel + (fin && d && d.ok !== false ? '<button class="btn" onclick="g32NewPayout()">＋ Ghi nhận chi hoa hồng</button>' : '') + '</div></div>';
    if (!d) return head + '<p class="g32-muted">Đang tính…</p></div>';
    if (d.ok === false) return head + '<p class="g32-muted">🔒 ' + E(d.error) + '</p></div>';
    var people = (d.people || []), rows = d.rows || [];
    var tot = people.reduce(function (t, p) { t.planned += p.planned; t.earned += p.earned; t.period += p.earnedPeriod; t.paid += p.paid; return t; }, { planned: 0, earned: 0, period: 0, paid: 0 });
    var h = head + '<div class="g32-kpis"><div><span>HH trong kỳ (' + E(r.label) + ')</span><b class="g32-green">' + VND(tot.period) + '</b></div><div><span>Luỹ kế đủ điều kiện</span><b>' + VND(tot.earned) + '</b></div><div><span>Đã chi</span><b>' + VND(tot.paid) + '</b></div><div><span>Còn phải chi</span><b>' + VND(Math.max(0, tot.earned - tot.paid)) + '</b></div></div>';
    if (d.level !== 'own') h += '<div class="tblwrap"><table class="tbl g32-tbl"><thead><tr><th>Nhân sự</th><th>Loại</th><th class="r">Số job</th><th class="r">Doanh số tính HH</th><th class="r">HH trong kỳ</th><th class="r">Luỹ kế đủ ĐK</th><th class="r">Đã chi</th><th class="r">Còn phải chi</th></tr></thead><tbody>' +
      (people.length ? people.map(function (p) { return '<tr><td><b>' + E(p.person) + '</b></td><td>' + E(p.kind) + '</td><td class="r">' + p.jobs + '</td><td class="r">' + VND(p.base) + '</td><td class="r"><b>' + VND(p.earnedPeriod) + '</b></td><td class="r">' + VND(p.earned) + '</td><td class="r">' + VND(p.paid) + '</td><td class="r">' + VND(p.due) + '</td></tr>'; }).join('') : '<tr><td colspan="8" class="g32-empty">Chưa có hợp đồng hiệu lực.</td></tr>') + '</tbody></table></div>';
    h += '<details style="margin-top:12px"' + (d.level === 'own' ? ' open' : '') + '><summary class="g32-link">Chi tiết theo job (' + rows.length + ')</summary><div class="tblwrap"><table class="tbl g32-tbl"><thead><tr><th>Mã</th><th>Khách hàng</th>' + (d.level !== 'own' ? '<th>Nhân sự</th>' : '') + '<th>Loại job</th><th>Tháng DS</th><th>Mức KPI</th><th class="r">DS tính HH</th><th class="r">Tỷ lệ</th><th class="r">Đã thu</th><th class="r">Đủ ĐK</th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (x) { return '<tr class="clickable" onclick="g32OpenContract(\'' + x.contractId + '\')"><td>' + E(x.code) + '</td><td>' + E(x.customer) + '</td>' + (d.level !== 'own' ? '<td>' + E(x.person) + (x.kind !== 'Sales' ? ' <small class="legend">(' + E(x.kind) + ')</small>' : '') + '</td>' : '') + '<td>' + E(x.typeLabel) + '</td><td>' + (x.month ? E(x.month.slice(5) + '/' + x.month.slice(0, 4)) : '—') + '</td><td>' + (x.kind === 'Sales' ? E(x.tierLabel) + (x.kpiPct != null ? ' · ' + x.kpiPct + '%' : '') : E(x.tierLabel)) + '</td><td class="r">' + VND(x.base) + '</td><td class="r">' + x.rate + '%</td><td class="r">' + Math.round(x.ratio * 100) + '%</td><td class="r"><b>' + VND(x.earned) + '</b></td></tr>'; }).join('') : '<tr><td colspan="10" class="g32-empty">Chưa có job.</td></tr>') + '</tbody></table></div></details>';
    if (fin && state.commissionPayouts.length) h += '<details style="margin-top:8px"><summary class="g32-link">Lịch sử chi hoa hồng (' + state.commissionPayouts.length + ')</summary><div class="tblwrap"><table class="tbl g32-tbl"><thead><tr><th>Ngày</th><th>Nhân sự</th><th>Bộ phận</th><th class="r">Số tiền</th><th>Ghi chú</th><th>Người ghi</th><th></th></tr></thead><tbody>' +
      state.commissionPayouts.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).map(function (p) { return '<tr><td>' + fmtDate(p.date) + '</td><td>' + E(p.person) + '</td><td>' + E(p.kind) + '</td><td class="r">' + VND(p.amount) + '</td><td>' + E(p.note) + '</td><td>' + E(p.by) + '</td><td><button class="ghost g32-x" onclick="g32DelPayout(\'' + p.id + '\')">🗑</button></td></tr>'; }).join('') + '</tbody></table></div></details>';
    return h + '</div>';
  }
  G.commissionReport = commissionReport; // V3.7: dùng trong mẫu báo cáo thống nhất
  G.revenue = { collected: function (c) { return collected(c); }, active: function (c) { return active(c); }, ensure: ensure };
  window.g32NewPayout = function () {
    var names = {}; state.contracts.forEach(function (c) { if (c.sales) names['Sales|' + c.sales] = 1; if (c.mktOwner) names['Marketing|' + c.mktOwner] = 1; }); ((REP.data && REP.data.people) || []).forEach(function (p) { names[p.kind + '|' + p.person] = 1; });
    G.modal('<div class="between"><h2>Ghi nhận chi hoa hồng</h2><button class="ghost" onclick="g32Close()">✕</button></div><div class="g32-grid2">' +
      '<label class="g32-label full">Nhân sự<select class="field" id="g32p_person">' + Object.keys(names).map(function (k) { var p = k.split('|'); return '<option value="' + E(k) + '">' + E(p[1] + ' · ' + p[0]) + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Số tiền<input class="field" id="g32p_amount" inputmode="numeric" oninput="g32Money(this)"></label><label class="g32-label">Ngày chi<input class="field" id="g32p_date" type="date" value="' + today() + '"></label>' +
      '<label class="g32-label full">Ghi chú (kỳ lương, hợp đồng…)<input class="field" id="g32p_note"></label></div>' +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" onclick="g32SavePayout()">Lưu</button></div>');
  };
  window.g32SavePayout = function () {
    var pv = document.getElementById('g32p_person').value.split('|'), amt = num(document.getElementById('g32p_amount').value);
    if (!pv[1] || amt <= 0) { notice('Chọn nhân sự và nhập số tiền'); return; }
    state.commissionPayouts.unshift({ id: uid('hh_'), person: pv[1], kind: pv[0], amount: amt, date: document.getElementById('g32p_date').value, note: document.getElementById('g32p_note').value.trim(), by: G.me() });
    G.closeModal(); save(); render(); notice('Đã ghi nhận chi ' + VND(amt) + ' cho ' + pv[1]);
  };
  window.g32DelPayout = function (id) { G.ask('Xoá dòng chi hoa hồng này?', { ok: 'Xoá', danger: true }).then(function (y) { if (!y) return; state.commissionPayouts = state.commissionPayouts.filter(function (p) { return p.id !== id; }); save(); render(); }); };

  // ---------- Gắn vào hệ thống ----------
  var basePlaceholder = placeholderPage;
  placeholderPage = function (title) {
    if (title === 'Hợp đồng') return contractsPage();
    if (title === 'Phiếu thu') return receiptsPage();
    return basePlaceholder(title);
  };
  var baseDrawer = drawDrawer;
  drawDrawer = function () {
    if (drawer && drawer.type === 'contract') return contractDrawer(drawer.id);
    if (drawer && drawer.type === 'receipt') return receiptDrawer(drawer.id);
    return baseDrawer();
  };

  // ---------- V5.10 · Thanh cuộn ngang luôn nằm ở đáy màn hình (danh sách Hợp đồng / Phiếu thu, máy tính dùng chuột) ----------
  // Thanh tự vẽ (không phụ thuộc thanh cuộn của hệ điều hành – macOS / Firefox hay ẩn): kéo con trượt, bấm vào rãnh, lăn chuột trên thanh.
  (function () {
    try {
      var st = document.createElement('style'); st.id = 'g510-hs-css';
      st.textContent = '.g510-hbar{display:none}@media (min-width:901px){.g510-hbar{display:block;position:sticky;bottom:0;z-index:6;height:18px;margin:2px 0 -2px;padding:4px 6px;background:rgba(255,255,255,.95);border-top:1px solid #e5eaf2;box-shadow:0 -4px 12px rgba(20,40,80,.07);border-radius:0 0 10px 10px;cursor:pointer;user-select:none;touch-action:none}' +
        '.g510-hbar .g510-track{position:relative;height:10px;border-radius:6px;background:#eef2f8}.g510-hbar .g510-thumb{position:absolute;top:0;height:10px;min-width:36px;border-radius:6px;background:#a9b9d3;cursor:grab;transition:background .15s}' +
        '.g510-hbar:hover .g510-thumb,.g510-hbar.drag .g510-thumb{background:#6f87ad}.g510-hbar.drag .g510-thumb{cursor:grabbing}.g510-hbar.off{display:none}' +
        '.g510-hs.g510-on{scrollbar-width:none}.g510-hs.g510-on::-webkit-scrollbar{display:none;height:0}}';
      document.head.appendChild(st);
    } catch (e) {}
  })();
  function hsFit(w) {
    var bar = w.nextElementSibling; if (!bar || !bar.classList.contains('g510-hbar')) return;
    var max = w.scrollWidth - w.clientWidth, need = max > 2;
    bar.classList.toggle('off', !need); w.classList.toggle('g510-on', need);
    if (!need) return;
    var track = bar.firstChild, thumb = track.firstChild, tw = track.clientWidth || (w.clientWidth - 12);
    var th = Math.max(36, Math.round(tw * w.clientWidth / w.scrollWidth));
    thumb.style.width = th + 'px'; thumb.style.left = Math.round((tw - th) * (w.scrollLeft / max)) + 'px';
  }
  function hsSetup() {
    document.querySelectorAll('.tblwrap.g510-hs').forEach(function (w) {
      var bar = w.nextElementSibling;
      if (!bar || !bar.classList.contains('g510-hbar')) {
        bar = document.createElement('div'); bar.className = 'g510-hbar off'; bar.title = 'Kéo để xem ngang';
        bar.setAttribute('role', 'scrollbar'); bar.setAttribute('aria-orientation', 'horizontal'); bar.setAttribute('aria-label', 'Cuộn ngang bảng');
        bar.innerHTML = '<div class="g510-track"><div class="g510-thumb"></div></div>';
        w.parentNode.insertBefore(bar, w.nextSibling);
        var track = bar.firstChild, thumb = track.firstChild, drag = null;
        var ratio = function () { var tw = track.clientWidth - thumb.offsetWidth; return tw > 0 ? (w.scrollWidth - w.clientWidth) / tw : 0; };
        thumb.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); drag = { x: e.clientX, left: w.scrollLeft, r: ratio() }; bar.classList.add('drag'); try { thumb.setPointerCapture(e.pointerId); } catch (x) {} });
        thumb.addEventListener('pointermove', function (e) { if (drag) w.scrollLeft = drag.left + (e.clientX - drag.x) * drag.r; });
        var end = function () { drag = null; bar.classList.remove('drag'); };
        thumb.addEventListener('pointerup', end); thumb.addEventListener('pointercancel', end);
        bar.addEventListener('pointerdown', function (e) { // bấm vào rãnh → nhảy tới vị trí đó
          if (e.target === thumb) return;
          var rc = track.getBoundingClientRect(), x = e.clientX - rc.left - thumb.offsetWidth / 2;
          w.scrollTo({ left: Math.max(0, x) * ratio(), behavior: 'smooth' });
        });
        bar.addEventListener('wheel', function (e) { var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (!d) return; e.preventDefault(); w.scrollLeft += d; }, { passive: false });
        w.addEventListener('scroll', function () { hsFit(w); }, { passive: true });
      }
      hsFit(w);
    });
  }
  G.hsSetup = hsSetup;
  window.addEventListener('resize', function () { document.querySelectorAll('.tblwrap.g510-hs').forEach(hsFit); });

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    ensure();
    if (page === 'contracts' || page === 'receipts') { hsSetup(); setTimeout(hsSetup, 120); }
    // Ngăn kéo cơ hội: khối hợp đồng & thu tiền
    if (drawer && drawer.type === 'deal') {
      var dr = document.querySelector('.drawerbg .drawer');
      if (dr && !dr.querySelector('.g32-dealbox')) {
        var d = state.deals.find(function (x) { return +x.id === +drawer.id; });
        if (d) {
          var cs = state.contracts.filter(function (c) { return +c.dealId === +d.id; });
          var won = ['Chốt', 'Hoàn thành'].indexOf(d.status) >= 0;
          var box = document.createElement('div'); box.className = 'g32-dealbox card';
          box.innerHTML = '<div class="between"><div><div class="eyebrow">V3.2 · HỢP ĐỒNG & THU TIỀN</div><b>' + (cs.length ? cs.length + ' hợp đồng' : 'Chưa có hợp đồng') + '</b></div>' +
            (canEdit() ? (won ? '<button class="btn" onclick="g32NewContract(' + d.id + ')">＋ Tạo hợp đồng</button>' : '<span class="legend">Chuyển cơ hội sang “Chốt” để tạo hợp đồng</span>') : '') + '</div>' +
            cs.map(function (c) { return '<div class="g32-dealrow" onclick="g32OpenContract(\'' + c.id + '\')"><b>' + E(c.code) + '</b> ' + tag(c.status) + '<span>' + VND(collected(c)) + ' / ' + VND(c.total) + '</span><span class="g32-progcell">' + progress(c) + '</span></div>'; }).join('');
          var head = dr.querySelector('.v22-quote-head') || dr.firstElementChild;
          if (head && head.parentNode) head.parentNode.insertBefore(box, head.nextSibling); else dr.appendChild(box);
        }
      }
    }
    // Tổng quan: thẻ doanh thu thực
    if (page === 'dashboard') {
      var cards = document.querySelector('main .content .cards');
      if (cards && !document.getElementById('g32-dash')) {
        var t = totals(state.contracts);
        var row = document.createElement('div'); row.className = 'cards g32-dashcards'; row.id = 'g32-dash';
        row.innerHTML = metric('Giá trị hợp đồng', VND(t.total), state.contracts.filter(active).length + ' hợp đồng hiệu lực · <a href="#" onclick="event.preventDefault();goto(\'contracts\')">Xem</a>', '▤') +
          metric('Đã thu (thực tế)', VND(t.paid), t.pending ? VND(t.pending) + ' chờ xác nhận' : 'Phiếu thu đã xác nhận', '▧') +
          metric('Còn phải thu', VND(t.left), t.overdue ? '<span class="g32-red">' + VND(t.overdue) + ' quá hạn</span>' : 'Không có đợt quá hạn', '◔') +
          metric('Doanh số tính hoa hồng', VND(t.base), 'Trước VAT, đã trừ chiết khấu & refund', '♛');
        cards.parentNode.insertBefore(row, cards.nextSibling);
      }
    }
    // Báo cáo: hoa hồng thực thu
    if (page === 'reports' && !G.v37report) {
      var c = document.querySelector('main .content');
      if (c && !document.getElementById('g32-commission')) {
        var wrap = document.createElement('div'); wrap.innerHTML = commissionReport();
        var first = c.querySelector('.hrow') || c.firstElementChild;
        var tabs = c.querySelector('.v22-report-tabs, [class*="tabs"]');
        var anchor = tabs || first;
        if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(wrap.firstChild, anchor.nextSibling); else c.appendChild(wrap.firstChild);
      }
    }
  });

  // Nhắc thu tiền quá hạn trong Goku Bell
  if (typeof window.v2TaskListForAssistant === 'function') {
    var baseList = window.v2TaskListForAssistant;
    window.v2TaskListForAssistant = function () {
      var arr = baseList.apply(this, arguments) || [];
      try {
        ensure();
        // V5.2: chỉ nhắc người nhận việc – Sales phụ trách HĐ nhắc thu nợ, Kế toán xác nhận phiếu thu (Quản trị / Sales Director không bị nhắc thay)
        var me = G.me(), myRole = G.mode === 'server' ? (G.user && G.user.role) : state.v2Role, fin = myRole === 'accountant';
        state.contracts.forEach(function (c) {
          if (!active(c) || c.sales !== me) return;
          schedule(c).forEach(function (x) { if (x.overdue) arr.push({ text: 'Nhắc thu ' + VND(x.left) + ' · ' + c.code + ' (' + c.customer + ')', due: x.s.due + 'T09:00' }); });
        });
        if (fin) { var n = state.receipts.filter(function (r) { return r.status === 'Chờ xác nhận'; }).length; if (n) arr.push({ text: 'Xác nhận ' + n + ' phiếu thu đang chờ', due: today() + 'T08:00' }); }
      } catch (e) {}
      return arr;
    };
  }
  ensure();
})();
