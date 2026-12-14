/* Goku CRM V4.1 · Phòng Marketing
   Tab: Tổng quan → Kế hoạch & duyệt → Giao việc → Mục tiêu → Hoa hồng → Nhân sự & brand (Trưởng phòng / Admin)
   - Mỗi nhân viên MKT phụ trách brand & nhiệm vụ riêng, chỉ thấy việc / kế hoạch / mục tiêu / Lead / hoa hồng của mình.
     Trưởng phòng MKT và Admin thấy cả phòng. Máy chủ lọc dữ liệu (phân hệ "Phòng Marketing" trong Phân quyền dữ liệu).
   - Kế hoạch bắt buộc có file đính kèm; người duyệt phải mở xem hết file mới bấm Duyệt được.
   - Hoa hồng MKT: Lead do MKT tạo → Sales chốt → tiền về (phiếu thu đã xác nhận) → tự tính theo tỷ lệ Admin cài đặt.
     MKT không xem hợp đồng / phiếu thu, chỉ thấy số đã thu và hoa hồng. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server';
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var Q = function (v) { return E(JSON.stringify(v == null ? '' : v)); };
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var money = function (v) { return Number(String(v == null ? '' : v).replace(/[^\d]/g, '')) || 0; };
  var num = function (v) { return Number(String(v == null ? '' : v).replace(/[^\d.-]/g, '')) || 0; };
  var VND = function (v) { return Math.round(num(v)).toLocaleString('vi-VN') + ' đ'; };
  var short = function (v) { v = num(v); var a = Math.abs(v); return a >= 1e9 ? (v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' tỷ' : a >= 1e6 ? (v / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' tr' : Math.round(v).toLocaleString('vi-VN') + ' đ'; };
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var iso = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var today = function () { return iso(new Date()); };
  var fmtD = function (s) { if (!s) return '—'; var p = String(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s; };
  var uid = function (p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
  var role = function () { return server ? (G.user && G.user.role) : (state.v2Role || 'admin'); };
  var me = function () { return G.me ? G.me() : (G.user && G.user.name); };
  var isAdmin = function () { return role() === 'admin'; };
  var lvl = function () { return server && G.scopeLevel ? G.scopeLevel('mktTasks') : (isAdmin() ? 'all' : role() === 'mkt_lead' ? 'team' : /^mkt/.test(role()) ? 'own' : 'none'); };
  var isMgr = function () { return isAdmin() || role() === 'mkt_lead' || role() === 'bod' || (/^mkt/.test(role()) && ['team', 'all'].indexOf(lvl()) >= 0); };
  var isMine = function (name) { return !!name && low(name) === low(me()); };
  var WON = ['Chốt', 'Hoàn thành'];
  var PLAN_ST = { 'Nháp': 'gray', 'Chờ duyệt': 'gold', 'Cần sửa': 'orange', 'Đã duyệt': 'green', 'Đang chạy': 'blue', 'Hoàn thành': 'teal', 'Từ chối': 'red' };
  var TASK_ST = ['Chưa bắt đầu', 'Đang làm', 'Tạm dừng', 'Hoàn thành'];
  var CHANNELS = ['Facebook Ads', 'Google Ads', 'TikTok', 'SEO / Website', 'Zalo OA', 'Email', 'Sự kiện', 'Content / Social', 'PR / Báo chí', 'Khác'];
  // V4.7: danh mục kênh mở rộng được (Nguồn Lead & kênh) – giữ CHANNELS làm mặc định khi chưa nạp mkt-plan
  var chanList = function (cur) { return G.mktChannelList ? G.mktChannelList(cur) : CHANNELS.concat((Array.isArray(cur) ? cur : cur ? [cur] : []).filter(function (c) { return c && CHANNELS.indexOf(c) < 0; })); };
  var COLORS = ['#1f8fff', '#7c5cff', '#ff5a36', '#2fd3c0', '#a020f0', '#ffd400', '#16a34a', '#f97316'];
  var V = { tab: 'overview', period: 'month', brand: '', person: '', planFilter: 'all', taskFilter: 'open', goalMonth: today().slice(0, 7), comPeriod: 'month' };
  var META = { staff: [], canApprove: false, loaded: false, viewed: {}, com: null, comKey: '' };

  // ================= Dữ liệu =================
  function team() {
    // chỉ Trưởng phòng / Admin được ghi phân công; người khác chỉ đọc (không tạo khoá mặc định để tránh đồng bộ bị từ chối)
    var canWrite = !server || isAdmin() || role() === 'mkt_lead' || role() === 'bod';
    var t = (state.mktTeam && typeof state.mktTeam === 'object') ? state.mktTeam : {};
    if (canWrite) state.mktTeam = t; else t = JSON.parse(JSON.stringify(t));
    t.brands = Array.isArray(t.brands) && t.brands.length ? t.brands : ['Goku', 'Kame'];
    t.staff = t.staff && typeof t.staff === 'object' ? t.staff : {};
    return t;
  }
  function ensure() {
    ['mktTasks', 'mktPlans', 'mktGoals'].forEach(function (k) { if (!Array.isArray(state[k])) state[k] = []; });
    team();
    if (!state.mktSeeded && (!server || G.serverEmpty)) seed();
  }
  function seed() {
    state.mktSeeded = true;
    var t = team(), m = today().slice(0, 7), d = function (n) { var x = new Date(); x.setDate(x.getDate() + n); return iso(x); };
    var first = m + '-01', last = iso(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0));
    t.staff['Nguyễn Mai'] = t.staff['Nguyễn Mai'] || { brands: ['Goku', 'Kame'], duties: 'Trưởng nhóm · duyệt nội dung, phân bổ ngân sách' };
    t.staff['Lê Hà'] = t.staff['Lê Hà'] || { brands: ['Goku'], duties: 'Performance Ads (Google, Facebook), Landing page Goku' };
    if (!server) t.staff['Trần Vy'] = t.staff['Trần Vy'] || { brands: ['Kame'], duties: 'Content & Social cho Kame Architecture' };
    var who = { 1: 'Lê Hà', 2: 'Lê Hà', 3: 'Lê Hà', 6: 'Lê Hà', 7: 'Lê Hà', 8: 'Lê Hà', 5: server ? 'Nguyễn Mai' : 'Trần Vy' };
    (state.leads || []).forEach(function (l) { if (!l.mktOwner && who[l.id]) { l.mktOwner = who[l.id]; l.brand = l.brand || (who[l.id] === 'Lê Hà' ? 'Goku' : 'Kame'); } if (!l.created) l.created = d(-((l.id || 1) % 9)); });
    (state.deals || []).forEach(function (x) { if (String(x.id) === '102' && !x.leadId) x.leadId = 2; if (String(x.id) === '104' && !x.leadId) x.leadId = 4; if (String(x.id) === '106' && !x.mktOwner) { x.mktOwner = server ? 'Nguyễn Mai' : 'Trần Vy'; x.brand = 'Kame'; } if (WON.indexOf(x.status) >= 0 && !x.closedAt) x.closedAt = d(-3); });
    var old = state.v2Mkt || {};
    if (!state.mktTasks.length) state.mktTasks = (old.tasks && old.tasks.length ? old.tasks : []).map(function (x, i) { return { id: 'mt_' + x.id, title: x.title, owner: x.owner, brand: /kame/i.test(x.campaign || '') ? 'Kame' : 'Goku', channel: /google/i.test(x.campaign || '') ? 'Google Ads' : /facebook/i.test(x.campaign || '') ? 'Facebook Ads' : 'Content / Social', due: x.due, priority: x.priority || 'Trung bình', status: x.status || 'Chưa bắt đầu', notes: x.details || '', createdBy: 'Nguyễn Mai', createdAt: new Date().toISOString() }; })
      .concat([{ id: 'mt_s4', title: 'Tối ưu landing page Tour 360 (tỷ lệ điền form)', owner: 'Lê Hà', brand: 'Goku', channel: 'SEO / Website', due: d(-1), priority: 'Cao', status: 'Đang làm', notes: 'A/B test tiêu đề và nút gọi', createdBy: 'Nguyễn Mai', createdAt: new Date().toISOString() }]);
    if (!state.mktPlans.length) state.mktPlans = [
      { id: 'mp_s1', name: 'Google Ads – Tour 360 tháng ' + m.slice(5) + '/' + m.slice(0, 4), brand: 'Goku', owner: 'Lê Hà', channels: ['Google Ads'], start: first, end: last, budget: 15000000, actualCost: 0, goalLeads: 30, goalCustomers: 4, description: 'Nhắm mục tiêu chủ đầu tư đang mở bán dự án; từ khoá Tour 360, VR360 dự án.', status: server ? 'Nháp' : 'Chờ duyệt', files: server ? [] : [{ id: 'demo_f1', name: 'KeHoach_GoogleAds_Tour360.txt', size: 180, type: 'text/plain', at: new Date().toISOString(), by: 'Lê Hà', dataUrl: 'data:text/plain;charset=utf-8,' + encodeURIComponent('KẾ HOẠCH GOOGLE ADS – TOUR 360\n\nMục tiêu: 30 Lead, 4 khách chốt\nNgân sách: 15.000.000 đ\nNhóm từ khoá: tour 360 dự án, vr360 bất động sản, chụp 360 căn hộ mẫu\nKPI: CPL ≤ 500.000 đ') }], history: [{ at: new Date().toISOString(), by: 'Lê Hà', text: 'Tạo kế hoạch' }] },
      { id: 'mp_s2', name: 'Chuỗi nội dung Nhiếp ảnh Kiến trúc – Quý ' + (Math.floor(new Date().getMonth() / 3) + 1), brand: 'Kame', owner: server ? 'Nguyễn Mai' : 'Trần Vy', channels: ['Content / Social'], start: first, end: last, budget: 8000000, actualCost: server ? 0 : 3500000, goalLeads: 12, goalCustomers: 2, description: '12 bài viết + bộ ảnh di sản kiến trúc, đẩy Fanpage & Instagram Kame.', status: server ? 'Nháp' : 'Đang chạy', files: [], reviewedBy: server ? '' : 'Trường Thắng', reviewedAt: server ? '' : new Date().toISOString(), history: [] }
    ];
    if (!state.mktGoals.length) state.mktGoals = [
      { id: 'mg_s1', month: m, owner: 'Lê Hà', brand: 'Goku', leads: 40, customers: 5, revenue: 600000000, budget: 20000000 },
      { id: 'mg_s2', month: m, owner: server ? 'Nguyễn Mai' : 'Trần Vy', brand: 'Kame', leads: 15, customers: 2, revenue: 300000000, budget: 8000000 }
    ];
    if (!state.mktCommission) state.mktCommission = { v41: true, enabled: true, basis: 'net', defaultRate: 3, brandRates: { Kame: 4 }, staffRates: {}, updatedAt: new Date().toISOString(), by: 'Mẫu' };
  }
  function loadMeta(force) {
    if (!server || (META.loaded && !force) || META.loading) return;
    META.loading = true;
    G.api('/api/mkt/meta').then(function (r) { META.loading = false; if (r.ok) { META.staff = r.data.staff; META.canApprove = r.data.canApprove; META.loaded = true; if (page === 'marketing') (window.GOKU.safeRender||render)(); } });
  }
  function staffList() {
    if (server && META.loaded) return META.staff.map(function (u) { return { id: u.id, name: u.name, role: u.role, team: u.team }; });
    var s = {}, out = [];
    var add = function (n, r) { if (n && !s[n]) { s[n] = 1; out.push({ name: n, role: r || 'mkt_staff' }); } };
    var R2 = (typeof V2ROLES !== 'undefined' && V2ROLES) || {};
    if (R2.mkt_lead) add(R2.mkt_lead.name, 'mkt_lead'); if (R2.mkt_staff) add(R2.mkt_staff.name, 'mkt_staff');
    Object.keys(team().staff).forEach(function (n) { add(n); });
    if (!isMgr()) return out.filter(function (u) { return isMine(u.name); });
    return out;
  }
  function brandsOf(name) { var s = team().staff[name]; return s && s.brands && s.brands.length ? s.brands : team().brands; }
  function canApprove() { return server ? META.canApprove : (isAdmin() || role() === 'bod' || (role() === 'mkt_lead' && team().leadCanApprove === true)); }

  // ================= Kỳ báo cáo & chỉ số =================
  function range(p, shift) {
    var n = new Date(), y = n.getFullYear(), mo = n.getMonth(); shift = shift || 0;
    if (p === 'all') return { from: '', to: '', label: 'Tất cả' };
    if (p === 'prev') { mo -= 1; p = 'month'; }
    if (p === 'month') { var a = new Date(y, mo - shift, 1), b = new Date(y, mo - shift + 1, 0); return { from: iso(a), to: iso(b), label: 'Tháng ' + (a.getMonth() + 1) + '/' + a.getFullYear() }; }
    if (p === 'quarter') { var q = Math.floor(mo / 3) - shift, qa = new Date(y, q * 3, 1), qb = new Date(y, q * 3 + 3, 0); return { from: iso(qa), to: iso(qb), label: 'Quý ' + (Math.floor(qa.getMonth() / 3) + 1) + '/' + qa.getFullYear() }; }
    var yy = y - shift; return { from: yy + '-01-01', to: yy + '-12-31', label: 'Năm ' + yy };
  }
  var inR = function (d, r) { d = String(d || '').slice(0, 10); if (!r.from && !r.to) return true; return !!d && d >= r.from && d <= r.to; };
  var overlap = function (a, b, r) { if (!r.from && !r.to) return true; a = a || b; b = b || a; if (!a) return false; return !(b < r.from || a > r.to); };
  var dealNet = function (d) { return Math.max(0, num(d.price) - num(d.discount) - num(d.refund)); };
  var dealDate = function (d) { return String(WON.indexOf(d.status) >= 0 ? (d.closedAt || d.created || d.createdAt || '') : (d.created || d.createdAt || '')).slice(0, 10); };
  function mktLeads(f) {
    return (state.leads || []).filter(function (l) {
      var owner = l.mktOwner; if (!owner || owner === 'Phòng Marketing') return false;
      if (f.person && low(owner) !== low(f.person)) return false;
      if (f.brand && (l.brand || '') !== f.brand) return false;
      return true;
    });
  }
  function stats(f, r) {
    var all = mktLeads(f), leads = all.filter(function (l) { return inR(l.created || l.createdAt, r); });
    var ids = {}; all.forEach(function (l) { ids[String(l.id)] = l; });
    var deals = (state.deals || []).filter(function (d) { return (d.leadId != null && ids[String(d.leadId)]) || (!d.leadId && d.mktOwner && (!f.person || low(d.mktOwner) === low(f.person)) && (!f.brand || d.brand === f.brand) && d.mktOwner !== 'Phòng Marketing'); });
    var byLead = {}; deals.forEach(function (d) { if (d.leadId != null) (byLead[String(d.leadId)] = byLead[String(d.leadId)] || []).push(d); });
    var has = function (l, sts) { return (byLead[String(l.id)] || []).some(function (d) { return !sts || sts.indexOf(d.status) >= 0; }); };
    var mql = leads.filter(function (l) { return l.status !== 'Không phù hợp' && ['Sai đối tượng', 'Sai ĐT ko nghe máy'].indexOf(l.bucket) < 0; });
    var sal = mql.filter(function (l) { return ['Đang liên hệ', 'Nuôi dưỡng', 'Đã chuyển đổi'].indexOf(l.status) >= 0 || has(l); });
    var sql = sal.filter(function (l) { return has(l, ['Báo giá', 'Chờ chốt', 'Chốt', 'Hoàn thành']); });
    var cus = sql.filter(function (l) { return has(l, WON); });
    var won = deals.filter(function (d) { return WON.indexOf(d.status) >= 0 && inR(dealDate(d), r); });
    var revenue = won.reduce(function (s, d) { return s + dealNet(d); }, 0);
    var plans = (state.mktPlans || []).filter(function (p) { return (!f.person || low(p.owner) === low(f.person)) && (!f.brand || p.brand === f.brand) && overlap(p.start, p.end, r); });
    var live = plans.filter(function (p) { return ['Đã duyệt', 'Đang chạy', 'Hoàn thành'].indexOf(p.status) >= 0; });
    var cost = live.reduce(function (s, p) { return s + num(p.actualCost); }, 0);
    var budget = live.reduce(function (s, p) { return s + num(p.budget); }, 0);
    var byService = {}; won.forEach(function (d) { var k = d.service || 'Khác'; byService[k] = (byService[k] || 0) + dealNet(d); });
    var bySource = {}; leads.forEach(function (l) { var k = l.source || 'Khác'; bySource[k] = (bySource[k] || 0) + 1; });
    return { leads: leads, mql: mql, sal: sal, sql: sql, cus: cus, won: won, revenue: revenue, cost: cost, budget: budget, plans: plans, roi: cost > 0 ? (revenue - cost) / cost * 100 : null, byService: byService, bySource: bySource };
  }
  function delta(a, b) { if (V.period === 'all' || b == null) return ''; if (!b) return a ? '<span class="v41-up">mới</span>' : ''; var p = (a - b) / Math.abs(b) * 100; return '<span class="' + (p >= 0 ? 'v41-up' : 'v41-down') + '">' + (p >= 0 ? '↑ ' : '↓ ') + Math.abs(p).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%</span>'; }
  function filt() { return { person: isMgr() ? V.person : me(), brand: V.brand }; }

  // ================= Khung trang =================
  var TABS = [['overview', 'Tổng quan'], ['plans', 'Kế hoạch & duyệt'], ['tasks', 'Giao việc'], ['goals', 'Mục tiêu'], ['commission', 'Hoa hồng']];
  function page41() {
    ensure(); loadMeta();
    var tabs = TABS.slice();
    // V4.3: AI Tìm khách hàng đặt sau Mục tiêu (giữ thứ tự Tổng quan → Kế hoạch & duyệt → Giao việc → Mục tiêu)
    if (window.GokuHunter && window.GokuHunter.canView()) tabs.splice(4, 0, ['hunter', '◎ AI Tìm khách hàng']);
    // V4.7: phân hệ khác gắn thêm thẻ vào Phòng Marketing: GOKU.mktTabs.push({ key, label, before?, canView(), render() })
    (G.mktTabs || []).forEach(function (t) { if (t.canView && !t.canView()) return; var i = t.before ? tabs.findIndex(function (x) { return x[0] === t.before; }) : -1; if (i >= 0) tabs.splice(i, 0, [t.key, t.label]); else tabs.push([t.key, t.label]); });
    if (isMgr()) tabs.push(['team', 'Nhân sự & brand']);
    if (!tabs.some(function (t) { return t[0] === V.tab; })) V.tab = 'overview';
    var pendingApprove = (canApprove() ? state.mktPlans.filter(function (p) { return p.status === 'Chờ duyệt'; }).length : 0) + (G.mktMaster ? G.mktMaster.pending() : 0);
    var myOpen = state.mktTasks.filter(function (t) { return isMine(t.owner) && t.status !== 'Hoàn thành'; }).length;
    var staff = staffList();
    var brands = isMgr() ? team().brands : brandsOf(me());
    var head = '<div class="hrow v41-head"><div><div class="eyebrow">PHÒNG MARKETING</div><h1 class="title">Marketing</h1><p class="sub">' +
      (isMgr() ? 'Toàn bộ công việc, kế hoạch, mục tiêu và hiệu quả của ' + staff.length + ' nhân sự Marketing.' : 'Công việc, kế hoạch và hiệu quả của ' + E(me()) + (brands.length ? ' · phụ trách ' + brands.map(E).join(', ') : '') + '.') + '</p></div>' +
      '<div class="v41-filters">' +
      '<label>Thời gian<select class="field" onchange="v41Set(\'period\',this.value)">' + [['month', 'Tháng này'], ['prev', 'Tháng trước'], ['quarter', 'Quý này'], ['year', 'Năm nay'], ['all', 'Tất cả']].map(function (o) { return '<option value="' + o[0] + '"' + (V.period === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      '<label>Brand<select class="field" onchange="v41Set(\'brand\',this.value)"><option value="">Tất cả</option>' + brands.map(function (b) { return '<option' + (V.brand === b ? ' selected' : '') + '>' + E(b) + '</option>'; }).join('') + '</select></label>' +
      (isMgr() ? '<label>Nhân viên<select class="field" onchange="v41Set(\'person\',this.value)"><option value="">Cả phòng</option>' + staff.map(function (u) { return '<option' + (V.person === u.name ? ' selected' : '') + '>' + E(u.name) + '</option>'; }).join('') + '</select></label>' : '') +
      '</div></div>';
    var bar = '<div class="v41-tabs">' + tabs.map(function (t) {
      var badge = t[0] === 'plans' && pendingApprove ? '<i>' + pendingApprove + '</i>' : t[0] === 'tasks' && myOpen ? '<i class="soft">' + myOpen + '</i>' : '';
      return '<button class="' + (V.tab === t[0] ? 'on' : '') + '" onclick="v41Tab(\'' + t[0] + '\')">' + t[1] + badge + '</button>';
    }).join('') + '</div>';
    var ext = (G.mktTabs || []).find(function (t) { return t.key === V.tab; });
    var body = ext ? ext.render() : V.tab === 'hunter' && window.GokuHunter ? window.GokuHunter.page() : V.tab === 'plans' ? plansTab() : V.tab === 'tasks' ? tasksTab() : V.tab === 'goals' ? goalsTab() : V.tab === 'commission' ? comTab() : V.tab === 'team' ? teamTab() : overviewTab();
    return '<div class="v41">' + head + bar + body + '</div>';
  }
  window.v41Tab = function (t) { V.tab = t; render(); };
  // V4.7: tiện ích cho phân hệ gắn thêm
  G.v41 = { V: V, isMgr: isMgr, canApprove: function () { return canApprove(); }, staffList: function () { return staffList(); }, me: me, role: role, isAdmin: isAdmin };
  window.v41Set = function (k, v) { V[k] = v; META.comKey = ''; render(); };

  // ================= Tổng quan =================
  function kpi(icon, cls, value, label, d, sub) { return '<div class="v41-kpi"><span class="v41-kic ' + cls + '">' + icon + '</span><div class="v41-kv"><b>' + value + '</b>' + (d || '') + '</div><div class="v41-kl">' + label + '</div>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>'; }
  function funnel(s) {
    var rows = [['Lead', s.leads.length, '#ff5a36', 'Tất cả Lead MKT tạo'], ['MQL', s.mql.length, '#ffb800', 'Đủ điều kiện (loại sai đối tượng / không phù hợp)'], ['SAL', s.sal.length, '#7c5cff', 'Sales đã nhận & chăm sóc'], ['SQL', s.sql.length, '#1f8fff', 'Đã có báo giá'], ['Khách hàng', s.cus.length, '#16a34a', 'Đã chốt']];
    var max = Math.max(1, rows[0][1]);
    return '<div class="v41-card v41-funnel"><h3>Tỷ lệ chuyển đổi Lead</h3><div class="v41-fhead"><span>Tỷ lệ giữa các bước</span><span>% so với Lead</span></div>' + rows.map(function (x, i) {
      var w = 34 + 66 * (x[1] / max), step = i ? (rows[i - 1][1] ? Math.round(x[1] / rows[i - 1][1] * 100) : 0) : null;
      return (i ? '<div class="v41-step"><span>' + step + '%</span></div>' : '') + '<div class="v41-frow" title="' + E(x[3]) + '"><span class="v41-fl">' + x[0] + '</span><div class="v41-fbar"><div style="width:' + w.toFixed(1) + '%;background:' + x[2] + '"><b>' + x[1].toLocaleString('vi-VN') + '</b></div></div><span class="v41-fp">' + (rows[0][1] ? (x[1] / rows[0][1] * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) : '0') + '%</span></div>';
    }).join('') + '<p class="legend">MQL: Lead đủ điều kiện · SAL: Sales đã nhận · SQL: đã gửi báo giá · Khách hàng: cơ hội đã chốt.</p></div>';
  }
  function donut(map, title, money, colorOf) {
    var arr = Object.keys(map).map(function (k) { return [k, map[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
    if (arr.length > 6) { var rest = arr.slice(5).reduce(function (s, x) { return s + x[1]; }, 0); arr = arr.slice(0, 5).concat([['Khác', rest]]); }
    var total = arr.reduce(function (s, x) { return s + x[1]; }, 0), R = 70, C = 2 * Math.PI * R, off = 0;
    var col = function (x, i) { return colorOf && x[0] !== 'Khác' ? colorOf(x[0]) : COLORS[i % COLORS.length]; };
    var rings = total ? arr.map(function (x, i) { var len = x[1] / total * C; var seg = '<circle r="' + R + '" cx="90" cy="90" fill="none" stroke="' + E(col(x, i)) + '" stroke-width="26" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 90 90)"><title>' + E(x[0]) + ': ' + (money ? VND(x[1]) : x[1]) + '</title></circle>'; off += len; return seg; }).join('') : '<circle r="' + R + '" cx="90" cy="90" fill="none" stroke="#e8edf3" stroke-width="26"/>';
    return '<div class="v41-card v41-donut"><h3>' + title + '</h3><div class="v41-dwrap"><svg viewBox="0 0 180 180" class="v41-dsvg">' + rings + '<text x="90" y="84" text-anchor="middle" class="v41-dt">Tổng</text><text x="90" y="104" text-anchor="middle" class="v41-dv">' + (money ? short(total) : total) + '</text></svg>' +
      '<ul class="v41-legend">' + (arr.length ? arr.map(function (x, i) { return '<li><i style="background:' + E(col(x, i)) + '"></i><span>' + E(x[0]) + '</span><b>' + (total ? Math.round(x[1] / total * 100) : 0) + '%</b></li>'; }).join('') : '<li class="g32-muted">Chưa có dữ liệu trong kỳ</li>') + '</ul></div></div>';
  }
  function overviewTab() {
    var r = range(V.period), pr = V.period === 'all' ? null : range(V.period === 'prev' ? 'month' : V.period, 1 + (V.period === 'prev' ? 1 : 0));
    var f = filt(), s = stats(f, r), p = pr ? stats(f, pr) : null;
    var conv = s.leads.length ? s.cus.length / s.leads.length * 100 : 0;
    var h = '<div class="v41-kpis">' +
      kpi('◎', 'k-red', s.leads.length.toLocaleString('vi-VN'), 'Lead phát sinh', p && delta(s.leads.length, p.leads.length), r.label) +
      kpi('₫', 'k-green', short(s.revenue), 'Doanh số chốt từ Lead MKT', p && delta(s.revenue, p.revenue), s.won.length + ' cơ hội chốt · trước VAT') +
      kpi('$', 'k-orange', short(s.cost), 'Chi phí Marketing', p && delta(s.cost, p.cost), 'Ngân sách đã duyệt ' + short(s.budget)) +
      kpi('%', 'k-purple', s.roi == null ? '—' : s.roi.toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%', 'ROI', p && s.roi != null && p.roi != null ? delta(s.roi, p.roi) : '', '(Doanh số − Chi phí) / Chi phí · chuyển đổi ' + conv.toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%') +
      '</div><div class="v41-grid">' + funnel(s) + donut(s.byService, 'Hiệu quả doanh số theo dịch vụ', true) + '</div>';
    h += '<div class="v41-grid">' + donut(s.bySource, 'Lead theo nguồn', false, window.gokuLeadSourceColor) + todoCard() + '</div>';
    if (isMgr() && !V.person) h += staffTable(r);
    return h;
  }
  function todoCard() {
    var mine = state.mktTasks.filter(function (t) { return (isMgr() && !V.person) ? true : isMine(t.owner) || (V.person && low(t.owner) === low(V.person)); }).filter(function (t) { return t.status !== 'Hoàn thành'; }).sort(function (a, b) { return String(a.due || '9').localeCompare(String(b.due || '9')); });
    var waiting = state.mktPlans.filter(function (p) { return p.status === 'Chờ duyệt' && (canApprove() || isMine(p.owner)); });
    var fix = state.mktPlans.filter(function (p) { return p.status === 'Cần sửa' && isMine(p.owner); });
    return '<div class="v41-card"><h3>Cần xử lý</h3>' +
      (waiting.length ? '<button class="v41-alert gold" onclick="v41Tab(\'plans\')">📄 ' + waiting.length + ' kế hoạch ' + (canApprove() ? 'chờ anh/chị duyệt' : 'đang chờ duyệt') + ' →</button>' : '') +
      (fix.length ? '<button class="v41-alert orange" onclick="v41Tab(\'plans\')">↺ ' + fix.length + ' kế hoạch cần chỉnh sửa →</button>' : '') +
      (mine.length ? mine.slice(0, 6).map(function (t) { var over = t.due && t.due < today(); return '<div class="v41-mini ' + (over ? 'over' : '') + '" onclick="v41OpenTask(' + Q(t.id) + ')"><b>' + E(t.title) + '</b><small>' + E(t.owner) + ' · ' + E(t.brand || '') + ' · ' + (over ? '⚠ quá hạn ' : 'hạn ') + fmtD(t.due) + '</small></div>'; }).join('') : '<p class="g32-muted">Không có việc đang mở.</p>') +
      (mine.length > 6 ? '<button class="ghost" onclick="v41Tab(\'tasks\')">Xem tất cả ' + mine.length + ' việc</button>' : '') + '</div>';
  }
  function goalFor(name, r) {
    return state.mktGoals.filter(function (g) { return low(g.owner) === low(name) && (!V.brand || g.brand === V.brand) && (!r.from || (g.month >= r.from.slice(0, 7) && g.month <= r.to.slice(0, 7))); }).reduce(function (s, g) { s.leads += num(g.leads); s.customers += num(g.customers); s.revenue += num(g.revenue); return s; }, { leads: 0, customers: 0, revenue: 0 });
  }
  function staffTable(r) {
    var rows = staffList().map(function (u) { var s = stats({ person: u.name, brand: V.brand }, r), g = goalFor(u.name, r); return { u: u, s: s, g: g }; });
    return '<div class="v41-card"><h3>Hiệu quả theo nhân viên Marketing</h3><div class="g32-tablewrap"><table class="g32-table v41-tbl"><thead><tr><th>Nhân viên</th><th>Brand</th><th class="r">Lead</th><th class="r">Mục tiêu Lead</th><th class="r">Khách chốt</th><th class="r">Doanh số</th><th class="r">Chi phí</th><th class="r">ROI</th><th class="r">Việc đang mở</th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (x) {
        var pct = x.g.leads ? Math.round(x.s.leads.length / x.g.leads * 100) : null, open = state.mktTasks.filter(function (t) { return low(t.owner) === low(x.u.name) && t.status !== 'Hoàn thành'; }).length;
        return '<tr class="click" onclick="v41Set(\'person\',' + Q(x.u.name) + ')"><td><b>' + E(x.u.name) + '</b>' + (x.u.role === 'mkt_lead' ? ' <span class="g32-pill">Trưởng phòng</span>' : '') + '<div class="g32-muted">' + E((team().staff[x.u.name] || {}).duties || '') + '</div></td><td>' + brandsOf(x.u.name).map(function (b) { return '<span class="v41-brand">' + E(b) + '</span>'; }).join(' ') + '</td><td class="r">' + x.s.leads.length + '</td><td class="r">' + (x.g.leads ? x.g.leads + ' <small class="' + (pct >= 100 ? 'v41-up' : pct >= 60 ? '' : 'v41-down') + '">(' + pct + '%)</small>' : '—') + '</td><td class="r">' + x.s.cus.length + '</td><td class="r">' + short(x.s.revenue) + '</td><td class="r">' + short(x.s.cost) + '</td><td class="r">' + (x.s.roi == null ? '—' : Math.round(x.s.roi) + '%') + '</td><td class="r">' + open + '</td></tr>';
      }).join('') : '<tr><td colspan="9" class="g32-muted">Chưa có nhân sự Marketing. Thêm tài khoản vai trò Nhân viên Marketing ở Cấu hình → Tài khoản.</td></tr>') + '</tbody></table></div><p class="legend">Bấm vào một nhân viên để xem riêng số liệu của người đó.</p></div>';
  }

  // ================= Kế hoạch & duyệt =================
  var PF = [['all', 'Tất cả'], ['Chờ duyệt', 'Chờ duyệt'], ['Cần sửa', 'Cần sửa'], ['run', 'Đã duyệt / đang chạy'], ['Nháp', 'Nháp'], ['closed', 'Hoàn thành / từ chối']];
  function planList() {
    var f = filt();
    return state.mktPlans.filter(function (p) {
      if (f.person && low(p.owner) !== low(f.person)) return false;
      if (f.brand && p.brand !== f.brand) return false;
      return true;
    });
  }
  function stTag(s) { return '<span class="v41-st st-' + (PLAN_ST[s] || 'gray') + '">' + E(s) + '</span>'; }
  // V4.7: "Kế hoạch & duyệt" = Kế hoạch tổng thể (mặc định, v47/mkt-plan.js) + Kế hoạch chi tiết có file
  function plansTab() {
    var master = G.mktMaster && G.mktMaster.canView();
    if (!master) return detailPlansTab();
    var nd = canApprove() ? state.mktPlans.filter(function (p) { return p.status === 'Chờ duyệt'; }).length : 0, nm = G.mktMaster.pending();
    var sw = '<div class="mp-switch"><button class="' + (V.planView !== 'detail' ? 'on' : '') + '" onclick="v41Set(\'planView\',\'master\')">Kế hoạch tổng thể' + (nm ? ' <i>' + nm + '</i>' : '') + '</button><button class="' + (V.planView === 'detail' ? 'on' : '') + '" onclick="v41Set(\'planView\',\'detail\')">Kế hoạch chi tiết (file)' + (nd ? ' <i>' + nd + '</i>' : '') + '</button></div>';
    return sw + (V.planView === 'detail' ? detailPlansTab() : G.mktMaster.render());
  }
  function detailPlansTab() {
    var all = planList(), cnt = function (k) { return all.filter(function (p) { return pf(p, k); }).length; };
    var pf = function (p, k) { return k === 'all' || (k === 'run' ? ['Đã duyệt', 'Đang chạy'].indexOf(p.status) >= 0 : k === 'closed' ? ['Hoàn thành', 'Từ chối'].indexOf(p.status) >= 0 : p.status === k); };
    var rows = all.filter(function (p) { return pf(p, V.planFilter); }).sort(function (a, b) { var o = ['Chờ duyệt', 'Cần sửa', 'Nháp', 'Đang chạy', 'Đã duyệt', 'Hoàn thành', 'Từ chối']; return o.indexOf(a.status) - o.indexOf(b.status) || String(b.start || '').localeCompare(String(a.start || '')); });
    var waiting = canApprove() ? all.filter(function (p) { return p.status === 'Chờ duyệt'; }) : [];
    return '<div class="v41-card">' +
      '<div class="between"><div><h3>Kế hoạch Marketing</h3><p class="g32-muted">Mỗi kế hoạch phải đính kèm file (PDF, Word, Excel, PowerPoint…). ' + (canApprove() ? 'Anh/chị mở xem hết file thì nút <b>Duyệt</b> mới bật.' : 'Gửi duyệt xong, chờ quản lý xem file và phê duyệt trước khi chạy.') + '</p></div><button class="btn" onclick="v41OpenPlan(\'\')">＋ Lập kế hoạch</button></div>' +
      (waiting.length ? '<div class="v41-wait"><b>📄 ' + waiting.length + ' kế hoạch chờ anh/chị duyệt</b>' + waiting.map(function (p) { return '<button onclick="v41OpenPlan(' + Q(p.id) + ')">' + E(p.name) + ' <small>· ' + E(p.owner) + ' · ' + (p.files || []).length + ' file</small></button>'; }).join('') + '</div>' : '') +
      '<div class="v40-chips v41-chips">' + PF.map(function (x) { var c = cnt(x[0]); return '<button class="' + (V.planFilter === x[0] ? 'on' : '') + '" onclick="v41Set(\'planFilter\',\'' + x[0] + '\')">' + x[1] + (c ? ' <i>' + c + '</i>' : '') + '</button>'; }).join('') + '</div>' +
      '<div class="g32-tablewrap"><table class="g32-table v41-tbl"><thead><tr><th>Kế hoạch</th><th>Brand</th><th>Người lập</th><th>Thời gian</th><th class="r">Ngân sách</th><th class="r">Chi thực tế</th><th class="r">Mục tiêu Lead</th><th>File</th><th>Trạng thái</th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (p) {
        return '<tr class="click" onclick="v41OpenPlan(' + Q(p.id) + ')"><td><b>' + E(p.name) + '</b><div class="g32-muted">' + E((p.channels || []).join(', ')) + '</div></td><td><span class="v41-brand">' + E(p.brand || '—') + '</span></td><td>' + E(p.owner) + '</td><td>' + fmtD(p.start) + ' – ' + fmtD(p.end) + '</td><td class="r">' + short(p.budget) + '</td><td class="r">' + (num(p.actualCost) ? short(p.actualCost) : '—') + '</td><td class="r">' + (p.goalLeads || '—') + '</td><td>' + ((p.files || []).length ? '📎 ' + p.files.length : '<span class="v41-down">Chưa có</span>') + '</td><td onclick="event.stopPropagation()">' + (G.mktStatus ? G.mktStatus.chip('detail', p) : stTag(p.status || 'Nháp')) + (p.status === 'Cần sửa' || p.status === 'Từ chối' ? '<div class="g32-muted v41-note">' + E(p.reviewNote || '') + '</div>' : '') + '</td></tr>';
      }).join('') : '<tr><td colspan="9" class="g32-muted">Chưa có kế hoạch.</td></tr>') + '</tbody></table></div></div>';
  }
  function canEditPlan(p) { if (isAdmin()) return true; if (!p) return true; return (isMine(p.owner) || isMgr()) && ['Nháp', 'Cần sửa'].indexOf(p.status || 'Nháp') >= 0; }
  function planModal(id) {
    ensure();
    var p = id ? state.mktPlans.find(function (x) { return String(x.id) === String(id); }) : null;
    var isNew = !p;
    if (!p) { var owner = isMgr() && V.person ? V.person : me(); p = { id: '', name: '', brand: brandsOf(owner)[0] || '', owner: owner, channels: [], start: range('month').from, end: range('month').to, budget: '', goalLeads: '', goalCustomers: '', description: '', status: 'Nháp', files: [] }; }
    META.edit = JSON.parse(JSON.stringify(p));
    var ed = canEditPlan(isNew ? null : p), st = p.status || 'Nháp', owner = isMine(p.owner) || isMgr();
    var dis = ed ? '' : ' disabled';
    var files = p.files || [], seen = META.viewed;
    var allSeen = files.length && files.every(function (f) { return seen[f.id]; });
    var staff = staffList();
    var h = '<div class="between"><div><span class="eyebrow">KẾ HOẠCH MARKETING' + (isNew ? ' · TẠO MỚI' : '') + '</span><h2>' + (isNew ? 'Lập kế hoạch' : E(p.name)) + '</h2>' + (isNew ? '' : stTag(st) + (p.reviewedBy && ['Đã duyệt', 'Đang chạy', 'Hoàn thành', 'Cần sửa', 'Từ chối'].indexOf(st) >= 0 ? ' <small class="g32-muted">bởi ' + E(p.reviewedBy) + ' · ' + fmtD(p.reviewedAt) + '</small>' : '')) + '</div><button class="ghost" onclick="g32Close()">✕</button></div>';
    if (p.reviewNote && ['Cần sửa', 'Từ chối'].indexOf(st) >= 0) h += '<div class="v41-reviewnote">' + (st === 'Cần sửa' ? '↺ Cần sửa: ' : '✕ Từ chối: ') + E(p.reviewNote) + '</div>';
    h += '<div class="g32-grid2">' +
      '<label class="g32-label full">Tên kế hoạch<input class="field" id="v41p_name" value="' + E(p.name) + '" placeholder="vd: Facebook Ads – dự án Sun Urban tháng 11"' + dis + '></label>' +
      '<label class="g32-label">Nhân viên phụ trách<select class="field" id="v41p_owner"' + (ed && isMgr() ? '' : ' disabled') + '>' + staff.map(function (u) { return '<option' + (low(u.name) === low(p.owner) ? ' selected' : '') + '>' + E(u.name) + '</option>'; }).join('') + (staff.some(function (u) { return low(u.name) === low(p.owner); }) ? '' : '<option selected>' + E(p.owner) + '</option>') + '</select></label>' +
      '<label class="g32-label">Brand<select class="field" id="v41p_brand"' + dis + '>' + (isMgr() ? team().brands : brandsOf(p.owner)).map(function (b) { return '<option' + (b === p.brand ? ' selected' : '') + '>' + E(b) + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Bắt đầu<input class="field" type="date" id="v41p_start" value="' + E(p.start || '') + '"' + dis + '></label>' +
      '<label class="g32-label">Kết thúc<input class="field" type="date" id="v41p_end" value="' + E(p.end || '') + '"' + dis + '></label>' +
      '<label class="g32-label">Ngân sách (đ)<input class="field" id="v41p_budget" inputmode="numeric" value="' + (num(p.budget) ? num(p.budget).toLocaleString('vi-VN') : '') + '" oninput="g32Money&&g32Money(this)"' + dis + '></label>' +
      '<label class="g32-label">Mục tiêu Lead / Khách chốt<span class="v41-two"><input class="field" id="v41p_goalLeads" type="number" min="0" value="' + E(p.goalLeads || '') + '" placeholder="Lead"' + dis + '><input class="field" id="v41p_goalCustomers" type="number" min="0" value="' + E(p.goalCustomers || '') + '" placeholder="Khách"' + dis + '></span></label>' +
      '<div class="g32-label full">Kênh<div class="v41-chk">' + chanList(p.channels || []).map(function (c) { return '<label><input type="checkbox" class="v41p_ch" value="' + E(c) + '"' + ((p.channels || []).indexOf(c) >= 0 ? ' checked' : '') + dis + '> ' + E(c) + '</label>'; }).join('') + '</div></div>' +
      '<label class="g32-label full">Mô tả ngắn<textarea class="field" id="v41p_desc" rows="3"' + dis + '>' + E(p.description || '') + '</textarea></label></div>';
    // ---- file đính kèm
    h += '<div class="v41-files"><div class="between"><b>📎 File kế hoạch (' + files.length + ')</b>' + (ed && owner ? '<label class="btn v41-up-btn">＋ Tải file lên<input type="file" id="v41p_file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip" onchange="v41Upload(this)" hidden></label>' : '') + '</div>' +
      (files.length ? files.map(function (f, i) {
        return '<div class="v41-file"><span class="v41-ficon">' + (/pdf/.test(f.type) ? 'PDF' : /sheet|excel|csv/.test(f.type) ? 'XLS' : /presentation|powerpoint/.test(f.type) ? 'PPT' : /word/.test(f.type) ? 'DOC' : /image/.test(f.type) ? 'IMG' : 'FILE') + '</span><div><b>' + E(f.name) + '</b><small>' + Math.max(1, Math.round(num(f.size) / 1024)).toLocaleString('vi-VN') + ' KB · ' + E(f.by || '') + ' · ' + fmtD(f.at) + '</small></div>' +
          '<button class="ghost" onclick="v41OpenFile(' + Q(p.id) + ',' + i + ')">' + (seen[f.id] ? '✓ Đã xem' : 'Mở xem') + '</button>' + (ed && owner ? '<button class="ghost g32-x" title="Gỡ file" onclick="v41RemoveFile(' + i + ')">✕</button>' : '') + '</div>';
      }).join('') : '<p class="v41-down">Chưa có file. Kế hoạch phải có file đính kèm mới gửi duyệt được.</p>') + '</div>';
    // ---- kết quả khi đang chạy
    if (['Đã duyệt', 'Đang chạy', 'Hoàn thành'].indexOf(st) >= 0) {
      var run = (owner || isAdmin()) && st !== 'Hoàn thành';
      h += '<div class="v41-run"><b>Kết quả triển khai</b><div class="g32-grid2"><label class="g32-label">Chi phí thực tế (đ)<input class="field" id="v41p_actual" inputmode="numeric" value="' + (num(p.actualCost) ? num(p.actualCost).toLocaleString('vi-VN') : '') + '" oninput="g32Money&&g32Money(this)"' + (run ? '' : ' disabled') + '></label><label class="g32-label">Lead thu được (tự ghi)<input class="field" id="v41p_resLeads" type="number" min="0" value="' + E(p.resultLeads || '') + '"' + (run ? '' : ' disabled') + '></label><label class="g32-label full">Ghi chú kết quả<textarea class="field" id="v41p_result" rows="2"' + (run ? '' : ' disabled') + '>' + E(p.result || '') + '</textarea></label></div></div>';
    }
    // ---- duyệt
    if (st === 'Chờ duyệt' && canApprove() && !isNew) {
      h += '<div class="v41-approve"><b>Phê duyệt</b>' + (files.length ? '<ul>' + files.map(function (f) { return '<li class="' + (seen[f.id] ? 'ok' : '') + '">' + (seen[f.id] ? '✓' : '○') + ' ' + E(f.name) + (seen[f.id] ? '' : ' — <i>chưa mở xem</i>') + '</li>'; }).join('') + '</ul>' : '<p class="v41-down">Kế hoạch chưa có file – không thể duyệt.</p>') +
        '<label class="g32-label">Nhận xét / lý do (bắt buộc khi trả lại hoặc từ chối)<textarea class="field" id="v41p_note" rows="2"></textarea></label>' +
        '<div class="g32-actions"><button class="ghost g39-danger" onclick="v41Decide(\'Từ chối\')">Từ chối</button><button class="ghost" onclick="v41Decide(\'Cần sửa\')">Trả lại cần sửa</button><button class="btn" onclick="v41Decide(\'Đã duyệt\')"' + (allSeen ? '' : ' disabled title="Mở xem hết file trước khi duyệt"') + '>✓ Duyệt cho chạy</button></div>' + (allSeen ? '' : '<p class="legend">Nút Duyệt bật sau khi anh/chị mở xem đủ ' + files.length + ' file.</p>') + '</div>';
    }
    // ---- V5.7: lịch sử trạng thái (ai, khi nào, từ → đến) + chip đổi trạng thái
    if (!isNew && G.mktStatus) h += '<div class="ms57-inmodal"><span class="g32-muted">Trạng thái:</span> ' + G.mktStatus.chip('detail', p) + '</div>' + G.mktStatus.logHtml(p, true);
    // ---- lịch sử
    if ((p.history || []).length) h += '<details class="v41-hist"><summary>Lịch sử (' + p.history.length + ')</summary>' + p.history.slice().reverse().map(function (x) { return '<div><b>' + E(x.by) + '</b> · ' + new Date(x.at).toLocaleString('vi-VN') + '<br>' + E(x.text) + '</div>'; }).join('') + '</details>';
    // ---- nút
    var btns = [];
    if (!isNew && (isAdmin() || ((owner) && ['Nháp', 'Cần sửa', 'Từ chối'].indexOf(st) >= 0))) btns.push('<button class="ghost g39-danger" onclick="v41DeletePlan()">Xoá</button>');
    if (ed && owner) btns.push('<button class="ghost" onclick="v41SavePlan(\'Nháp\')">Lưu nháp</button>', '<button class="btn" onclick="v41SavePlan(\'Chờ duyệt\')">Gửi duyệt</button>');
    if (st === 'Chờ duyệt' && owner && !isNew) btns.push('<button class="ghost" onclick="v41SavePlan(\'Nháp\', true)">Rút lại để sửa</button>');
    if (st === 'Đã duyệt' && (owner || isAdmin())) btns.push('<button class="ghost" onclick="v41SavePlan(\'Đã duyệt\', true)">Lưu kết quả</button>', '<button class="btn" onclick="v41SavePlan(\'Đang chạy\', true)">▶ Bắt đầu chạy</button>');
    if (st === 'Đang chạy' && (owner || isAdmin())) btns.push('<button class="ghost" onclick="v41SavePlan(\'Đang chạy\', true)">Lưu kết quả</button>', '<button class="btn" onclick="v41SavePlan(\'Hoàn thành\', true)">✓ Kết thúc kế hoạch</button>');
    h += '<p class="g32-err" id="v41p_err"></p><div class="g32-actions">' + btns.join('') + '</div>';
    G.modal('<div class="v41-modal">' + h + '</div>', true);
    if (server && files.length) G.api('/api/files-viewed?ids=' + files.map(function (f) { return f.id; }).join(',')).then(function (r) {
      if (!r.ok) return; var changed = false; Object.keys(r.data.viewed).forEach(function (k) { if (!!r.data.viewed[k] !== !!META.viewed[k]) { META.viewed[k] = r.data.viewed[k]; changed = true; } }); if (changed && document.getElementById('g32-modal')) planModal(id);
    });
  }
  function readPlanForm(p) {
    var v = function (k) { var el = document.getElementById('v41p_' + k); return el ? el.value : undefined; };
    if (v('name') !== undefined && !document.getElementById('v41p_name').disabled) {
      p.name = v('name').trim(); p.owner = v('owner') || p.owner; p.brand = v('brand'); p.start = v('start'); p.end = v('end');
      p.budget = money(v('budget')); p.goalLeads = num(v('goalLeads')); p.goalCustomers = num(v('goalCustomers')); p.description = v('desc');
      p.channels = Array.prototype.map.call(document.querySelectorAll('.v41p_ch:checked'), function (x) { return x.value; });
    }
    if (document.getElementById('v41p_actual') && !document.getElementById('v41p_actual').disabled) { p.actualCost = money(v('actual')); p.resultLeads = num(v('resLeads')); p.result = v('result'); }
    return p;
  }
  window.v41OpenPlan = function (id) { planModal(id); };
  window.v41SavePlan = function (status, keepFields) {
    var p = readPlanForm(JSON.parse(JSON.stringify(META.edit))), err = document.getElementById('v41p_err');
    if (!p.name) { err.textContent = 'Cần nhập tên kế hoạch.'; return; }
    if (status === 'Chờ duyệt' && !(p.files || []).length) { err.textContent = 'Kế hoạch phải có ít nhất 1 file đính kèm mới gửi duyệt được.'; return; }
    if (p.start && p.end && p.end < p.start) { err.textContent = 'Ngày kết thúc phải sau ngày bắt đầu.'; return; }
    var prevSt = p.status || 'Nháp';
    p.status = status; p.updatedAt = new Date().toISOString(); p.updatedBy = me();
    p.history = p.history || [];
    if (!p.id) { p.id = uid('mp_'); p.createdBy = me(); p.createdAt = p.updatedAt; p.history.push({ at: p.updatedAt, by: me(), text: 'Tạo kế hoạch' }); }
    if (!server && status !== prevSt) { if (status === 'Chờ duyệt') { p.submittedAt = p.updatedAt; p.history.push({ at: p.updatedAt, by: me(), text: 'Gửi duyệt' }); } else p.history.push({ at: p.updatedAt, by: me(), text: (prevSt === 'Chờ duyệt' ? 'Rút lại về Nháp' : 'Chuyển sang ' + status) }); }
    commitPlan(p, status === 'Chờ duyệt' ? 'Đã gửi kế hoạch cho quản lý duyệt' : 'Đã lưu kế hoạch');
  };
  function commitPlan(p, msg) {
    var i = state.mktPlans.findIndex(function (x) { return String(x.id) === String(p.id); });
    if (i >= 0) state.mktPlans[i] = p; else state.mktPlans.unshift(p);
    G.closeModal(); save(); render(); notice(msg);
  }
  window.v41Decide = function (to) {
    var p = JSON.parse(JSON.stringify(META.edit)), note = (document.getElementById('v41p_note') || {}).value || '';
    if (to !== 'Đã duyệt' && !note.trim()) { document.getElementById('v41p_err').textContent = 'Cần ghi lý do khi trả lại hoặc từ chối.'; return; }
    if (to === 'Đã duyệt' && !(p.files || []).every(function (f) { return META.viewed[f.id]; })) { document.getElementById('v41p_err').textContent = 'Mở xem hết file trước khi duyệt.'; return; }
    p.status = to; p.reviewNote = note.trim(); p.reviewedBy = me(); p.reviewedAt = new Date().toISOString();
    if (!server) { p.history = p.history || []; p.history.push({ at: p.reviewedAt, by: me(), text: to === 'Đã duyệt' ? 'Duyệt kế hoạch' : (to === 'Cần sửa' ? 'Trả lại cần sửa: ' : 'Từ chối: ') + note.trim() }); }
    commitPlan(p, to === 'Đã duyệt' ? 'Đã duyệt kế hoạch – nhân viên được bắt đầu chạy' : to === 'Cần sửa' ? 'Đã trả lại kế hoạch để chỉnh sửa' : 'Đã từ chối kế hoạch');
  };
  window.v41DeletePlan = function () {
    var p = META.edit;
    G.ask('Xoá kế hoạch "' + p.name + '"?', { ok: 'Xoá', danger: true }).then(function (y) { if (!y) return; state.mktPlans = state.mktPlans.filter(function (x) { return String(x.id) !== String(p.id); }); G.closeModal(); save(); render(); notice('Đã xoá kế hoạch'); });
  };
  window.v41Upload = function (input) {
    var files = Array.prototype.slice.call(input.files || []); if (!files.length) return;
    var p = readPlanForm(META.edit), err = document.getElementById('v41p_err');
    var big = files.find(function (f) { return f.size > (server ? 25 : 2) * 1024 * 1024; });
    if (big) { err.textContent = big.name + ': tối đa ' + (server ? '25' : '2 (bản demo)') + ' MB.'; return; }
    err.textContent = 'Đang tải ' + files.length + ' file…';
    Promise.all(files.map(function (f) {
      if (!server) return new Promise(function (ok) { var rd = new FileReader(); rd.onload = function () { ok({ id: uid('f_'), name: f.name, size: f.size, type: f.type || 'application/octet-stream', at: new Date().toISOString(), by: me(), dataUrl: rd.result }); }; rd.readAsDataURL(f); });
      return fetch('/api/files?name=' + encodeURIComponent(f.name) + '&ref=mktPlans', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: f })
        .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'Không tải được ' + f.name); return d.file; }); });
    })).then(function (list) {
      p.files = (p.files || []).concat(list); META.edit = p;
      // lưu ngay để file không bị mất nếu đóng hộp thoại
      if (p.id) { var i = state.mktPlans.findIndex(function (x) { return String(x.id) === String(p.id); }); if (i >= 0) { state.mktPlans[i] = Object.assign({}, state.mktPlans[i], { files: p.files }); save(); } }
      else { p.id = uid('mp_'); p.status = 'Nháp'; p.createdBy = me(); p.createdAt = new Date().toISOString(); p.history = [{ at: p.createdAt, by: me(), text: 'Tạo kế hoạch' }]; if (!p.name) p.name = 'Kế hoạch mới · ' + fmtD(today()); state.mktPlans.unshift(p); save(); }
      reopen(p.id); notice('Đã đính kèm ' + list.length + ' file');
    }).catch(function (e) { err.textContent = e.message; });
  };
  function reopen(id) { G.closeModal(); setTimeout(function () { planModal(id); }, 30); }
  window.v41RemoveFile = function (i) { var p = readPlanForm(META.edit); p.files.splice(i, 1); META.edit = p; var k = state.mktPlans.findIndex(function (x) { return String(x.id) === String(p.id); }); if (k >= 0) { state.mktPlans[k] = Object.assign({}, state.mktPlans[k], { files: p.files }); save(); } reopen(p.id || ''); };
  window.v41OpenFile = function (pid, i) {
    var p = META.edit, f = p && p.files[i]; if (!f) return;
    if (!server) { var w = window.open(); if (w && f.dataUrl) { if (/^data:(text|image|application\/pdf)/.test(f.dataUrl)) w.location = f.dataUrl; else { var a = document.createElement('a'); a.href = f.dataUrl; a.download = f.name; a.click(); w.close(); } } META.viewed[f.id] = new Date().toISOString(); setTimeout(function () { if (document.getElementById('g32-modal')) reopen(pid); }, 300); return; }
    window.open('/api/files/' + encodeURIComponent(f.id), '_blank', 'noopener');
    META.viewed[f.id] = new Date().toISOString();
    setTimeout(function () { if (document.getElementById('g32-modal')) reopen(pid); }, 600);
  };

  // ================= Giao việc =================
  var TF = [['open', 'Đang mở'], ['over', 'Quá hạn'], ['all', 'Tất cả'], ['done', 'Hoàn thành']];
  function taskRows() {
    var f = filt();
    return state.mktTasks.filter(function (t) {
      if (f.person && low(t.owner) !== low(f.person)) return false;
      if (f.brand && t.brand !== f.brand) return false;
      if (V.taskFilter === 'open') return t.status !== 'Hoàn thành';
      if (V.taskFilter === 'over') return t.status !== 'Hoàn thành' && t.due && t.due < today();
      if (V.taskFilter === 'done') return t.status === 'Hoàn thành';
      return true;
    }).sort(function (a, b) { return (a.status === 'Hoàn thành') - (b.status === 'Hoàn thành') || String(a.due || '9').localeCompare(String(b.due || '9')); });
  }
  function tasksTab() {
    var rows = taskRows(), cols = TASK_ST.map(function (s) { return [s, rows.filter(function (t) { return (t.status || 'Chưa bắt đầu') === s; })]; });
    return '<div class="v41-card"><div class="between"><div><h3>' + (isMgr() ? 'Giao việc cho nhân sự Marketing' : 'Việc của tôi') + '</h3><p class="g32-muted">' + (isMgr() ? 'Giao việc theo nhân viên, brand, kênh và kế hoạch đã duyệt. Nhân viên chỉ thấy việc của chính mình.' : 'Việc Trưởng phòng giao cho anh/chị và việc tự tạo. Cập nhật trạng thái, kết quả để Trưởng phòng theo dõi.') + '</p></div><button class="btn" onclick="v41OpenTask(\'\')">＋ ' + (isMgr() ? 'Giao việc' : 'Thêm việc của tôi') + '</button></div>' +
      '<div class="v40-chips v41-chips">' + TF.map(function (x) { return '<button class="' + (V.taskFilter === x[0] ? 'on' : '') + '" onclick="v41Set(\'taskFilter\',\'' + x[0] + '\')">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="v41-board">' + cols.filter(function (c) { return V.taskFilter !== 'done' || c[0] === 'Hoàn thành'; }).map(function (c) {
        return '<div class="v41-col"><div class="v41-colh">' + c[0] + ' <small>' + c[1].length + '</small></div>' + (c[1].length ? c[1].map(function (t) {
          var over = t.status !== 'Hoàn thành' && t.due && t.due < today();
          return '<div class="v41-task ' + (over ? 'over' : '') + '" onclick="v41OpenTask(' + Q(t.id) + ')"><b>' + E(t.title) + '</b><div class="v41-tm">' + (t.brand ? '<span class="v41-brand">' + E(t.brand) + '</span>' : '') + (t.channel ? '<span>' + E(t.channel) + '</span>' : '') + (t.priority === 'Cao' || t.priority === 'Khẩn' ? '<span class="v40-prio">' + E(t.priority) + '</span>' : '') + '</div><small>' + (isMgr() ? '👤 ' + E(t.owner) + ' · ' : '') + (over ? '⚠ quá hạn ' : '◷ ') + fmtD(t.due) + (t.progress ? ' · ' + num(t.progress) + '%' : '') + '</small></div>';
        }).join('') : '<p class="g32-muted v41-empty">—</p>') + '</div>';
      }).join('') + '</div></div>';
  }
  function taskModal(id) {
    var t = id ? state.mktTasks.find(function (x) { return String(x.id) === String(id); }) : null, isNew = !t;
    if (!t) t = { id: '', title: '', owner: isMgr() ? (V.person || (staffList().find(function (u) { return u.role !== 'mkt_lead'; }) || {}).name || me()) : me(), brand: '', channel: '', planId: '', due: today(), priority: 'Trung bình', status: 'Chưa bắt đầu', notes: '', progress: 0, result: '', resultLink: '' };
    META.task = JSON.parse(JSON.stringify(t));
    var full = isMgr() || isNew || isMine(t.createdBy), d = full ? '' : ' disabled', staff = staffList();
    var plans = state.mktPlans.filter(function (p) { return ['Đã duyệt', 'Đang chạy'].indexOf(p.status) >= 0 && (isMgr() || isMine(p.owner)); });
    G.modal('<div class="v41-modal"><div class="between"><div><span class="eyebrow">VIỆC MARKETING' + (isNew ? ' · ' + (isMgr() ? 'GIAO VIỆC' : 'TẠO MỚI') : '') + '</span><h2>' + (isNew ? (isMgr() ? 'Giao việc' : 'Việc mới của tôi') : E(t.title)) + '</h2>' + (!isNew && t.createdBy ? '<small class="g32-muted">Giao bởi ' + E(t.createdBy) + '</small>' : '') + '</div><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<div class="g32-grid2"><label class="g32-label full">Việc cần làm<input class="field" id="v41t_title" value="' + E(t.title) + '"' + d + '></label>' +
      '<label class="g32-label">Người thực hiện<select class="field" id="v41t_owner"' + (isMgr() && full ? '' : ' disabled') + ' onchange="v41TaskOwner(this.value)">' + staff.map(function (u) { return '<option' + (low(u.name) === low(t.owner) ? ' selected' : '') + '>' + E(u.name) + '</option>'; }).join('') + (staff.some(function (u) { return low(u.name) === low(t.owner); }) ? '' : '<option selected>' + E(t.owner) + '</option>') + '</select></label>' +
      '<label class="g32-label">Brand<select class="field" id="v41t_brand"' + d + '><option value="">—</option>' + brandsOf(t.owner).map(function (b) { return '<option' + (b === t.brand ? ' selected' : '') + '>' + E(b) + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Kênh<select class="field" id="v41t_channel"' + d + '><option value="">—</option>' + chanList(t.channel).map(function (c) { return '<option' + (c === t.channel ? ' selected' : '') + '>' + E(c) + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Thuộc kế hoạch<select class="field" id="v41t_plan"' + d + '><option value="">— Không —</option>' + plans.map(function (p) { return '<option value="' + E(p.id) + '"' + (String(p.id) === String(t.planId) ? ' selected' : '') + '>' + E(p.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Hạn hoàn thành<input class="field" type="date" id="v41t_due" value="' + E(t.due || '') + '"' + d + '></label>' +
      '<label class="g32-label">Ưu tiên<select class="field" id="v41t_priority"' + d + '>' + ['Thấp', 'Trung bình', 'Cao', 'Khẩn'].map(function (x) { return '<option' + (x === t.priority ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label full">Mô tả / KPI<textarea class="field" id="v41t_notes" rows="3"' + d + '>' + E(t.notes || '') + '</textarea></label>' +
      '<label class="g32-label">Trạng thái<select class="field" id="v41t_status">' + TASK_ST.map(function (x) { return '<option' + (x === (t.status || 'Chưa bắt đầu') ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Tiến độ (%)<input class="field" type="number" min="0" max="100" id="v41t_progress" value="' + num(t.progress) + '"></label>' +
      '<label class="g32-label full">Kết quả / link bàn giao<input class="field" id="v41t_resultLink" value="' + E(t.resultLink || '') + '" placeholder="Link bài đăng, báo cáo, thiết kế…"></label>' +
      '<label class="g32-label full">Ghi chú kết quả<textarea class="field" id="v41t_result" rows="2">' + E(t.result || '') + '</textarea></label></div>' +
      '<p class="g32-err" id="v41t_err"></p><div class="g32-actions">' + (!isNew && (isMgr() || isMine(t.createdBy)) ? '<button class="ghost g39-danger" onclick="v41DeleteTask()">Xoá</button>' : '') + '<button class="btn" onclick="v41SaveTask()">' + (isNew ? (isMgr() ? 'Giao việc' : 'Tạo việc') : 'Lưu') + '</button></div></div>', true);
  }
  window.v41TaskOwner = function (name) { var s = document.getElementById('v41t_brand'); if (s) s.innerHTML = '<option value="">—</option>' + brandsOf(name).map(function (b) { return '<option>' + E(b) + '</option>'; }).join(''); };
  window.v41OpenTask = function (id) { taskModal(id); };
  window.v41SaveTask = function () {
    var t = JSON.parse(JSON.stringify(META.task)), v = function (k) { var el = document.getElementById('v41t_' + k); return el ? el.value : ''; };
    var full = !document.getElementById('v41t_title').disabled;
    if (full) { t.title = v('title').trim(); t.owner = v('owner') || t.owner; t.brand = v('brand'); t.channel = v('channel'); t.planId = v('plan'); t.due = v('due'); t.priority = v('priority'); t.notes = v('notes'); }
    if (!t.title) { document.getElementById('v41t_err').textContent = 'Cần nhập tên việc.'; return; }
    var st = v('status'); if (st !== t.status) { t.history = t.history || []; t.history.push({ at: new Date().toISOString(), by: me(), text: (t.status || 'Mới') + ' → ' + st }); }
    t.status = st; t.progress = Math.max(0, Math.min(100, num(v('progress')))); if (st === 'Hoàn thành') { t.progress = 100; t.doneAt = t.doneAt || new Date().toISOString(); }
    t.resultLink = v('resultLink'); t.result = v('result'); t.updatedAt = new Date().toISOString(); t.updatedBy = me();
    if (!t.id) { t.id = uid('mt_'); t.createdBy = me(); t.createdAt = t.updatedAt; state.mktTasks.unshift(t); }
    else { var i = state.mktTasks.findIndex(function (x) { return String(x.id) === String(t.id); }); state.mktTasks[i] = t; }
    G.closeModal(); save(); render(); notice(META.task.id ? 'Đã lưu việc' : (isMgr() && !isMine(t.owner) ? 'Đã giao việc cho ' + t.owner : 'Đã tạo việc'));
  };
  window.v41DeleteTask = function () { var t = META.task; G.ask('Xoá việc "' + t.title + '"?', { ok: 'Xoá', danger: true }).then(function (y) { if (!y) return; state.mktTasks = state.mktTasks.filter(function (x) { return String(x.id) !== String(t.id); }); G.closeModal(); save(); render(); }); };

  // ================= Mục tiêu =================
  function goalsTab() {
    var m = V.goalMonth, r = { from: m + '-01', to: m + '-31' };
    var f = filt();
    var goals = state.mktGoals.filter(function (g) { return g.month === m && (!f.person || low(g.owner) === low(f.person)) && (!f.brand || g.brand === f.brand); });
    var months = {}; state.mktGoals.forEach(function (g) { months[g.month] = 1; }); months[today().slice(0, 7)] = 1; months[m] = 1;
    var bar = function (a, b) { var p = b ? Math.min(100, Math.round(a / b * 100)) : 0; return '<div class="v41-prog"><span style="width:' + p + '%" class="' + (p >= 100 ? 'ok' : p >= 60 ? 'mid' : 'low') + '"></span></div><small>' + p + '%</small>'; };
    return '<div class="v41-card"><div class="between"><div><h3>Mục tiêu tháng</h3><p class="g32-muted">' + (isMgr() ? 'Đặt mục tiêu Lead, khách chốt, doanh số và ngân sách cho từng nhân viên theo brand. Số thực đạt tự tính từ Lead và cơ hội trong CRM.' : 'Mục tiêu Trưởng phòng giao cho anh/chị. Số thực đạt tự tính từ Lead do anh/chị tạo.') + '</p></div>' +
      '<div class="g32-actions"><select class="field" onchange="v41Set(\'goalMonth\',this.value)">' + Object.keys(months).sort().reverse().map(function (x) { return '<option value="' + x + '"' + (x === m ? ' selected' : '') + '>Tháng ' + x.slice(5) + '/' + x.slice(0, 4) + '</option>'; }).join('') + '</select>' + (isMgr() ? '<button class="btn" onclick="v41EditGoal(\'\')">＋ Đặt mục tiêu</button>' : '') + '</div></div>' +
      '<div class="g32-tablewrap"><table class="g32-table v41-tbl"><thead><tr><th>Nhân viên</th><th>Brand</th><th>Lead (đạt / mục tiêu)</th><th>Khách chốt</th><th>Doanh số</th><th class="r">Ngân sách</th><th class="r">Đã chi</th>' + (isMgr() ? '<th></th>' : '') + '</tr></thead><tbody>' +
      (goals.length ? goals.map(function (g) {
        var s = stats({ person: g.owner, brand: g.brand }, r);
        return '<tr><td><b>' + E(g.owner || 'Cả phòng') + '</b></td><td><span class="v41-brand">' + E(g.brand || 'Tất cả') + '</span></td><td><div class="v41-gc"><b>' + s.leads.length + ' / ' + num(g.leads) + '</b>' + bar(s.leads.length, num(g.leads)) + '</div></td><td><div class="v41-gc"><b>' + s.cus.length + ' / ' + num(g.customers) + '</b>' + bar(s.cus.length, num(g.customers)) + '</div></td><td><div class="v41-gc"><b>' + short(s.revenue) + ' / ' + short(g.revenue) + '</b>' + bar(s.revenue, num(g.revenue)) + '</div></td><td class="r">' + short(g.budget) + '</td><td class="r">' + short(s.cost) + '</td>' + (isMgr() ? '<td><button class="ghost" onclick="v41EditGoal(' + Q(g.id) + ')">Sửa</button></td>' : '') + '</tr>';
      }).join('') : '<tr><td colspan="8" class="g32-muted">Chưa có mục tiêu cho tháng này.</td></tr>') + '</tbody></table></div></div>';
  }
  window.v41EditGoal = function (id) {
    var g = id ? state.mktGoals.find(function (x) { return String(x.id) === String(id); }) : { id: '', month: V.goalMonth, owner: V.person || (staffList()[0] || {}).name || '', brand: '', leads: '', customers: '', revenue: '', budget: '' };
    META.goal = g; var staff = staffList();
    G.modal('<div class="v41-modal"><div class="between"><h2>' + (id ? 'Sửa mục tiêu' : 'Đặt mục tiêu') + '</h2><button class="ghost" onclick="g32Close()">✕</button></div><div class="g32-grid2">' +
      '<label class="g32-label">Tháng<input class="field" type="month" id="v41g_month" value="' + E(g.month) + '"></label>' +
      '<label class="g32-label">Nhân viên<select class="field" id="v41g_owner" onchange="v41TaskOwner&&(document.getElementById(\'v41g_brand\').innerHTML=\'<option value=&quot;&quot;>Tất cả brand</option>\'+GOKU.v41BrandOpts(this.value))">' + staff.map(function (u) { return '<option' + (low(u.name) === low(g.owner) ? ' selected' : '') + '>' + E(u.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Brand<select class="field" id="v41g_brand"><option value="">Tất cả brand</option>' + brandsOf(g.owner).map(function (b) { return '<option' + (b === g.brand ? ' selected' : '') + '>' + E(b) + '</option>'; }).join('') + '</select></label>' +
      '<label class="g32-label">Lead<input class="field" type="number" min="0" id="v41g_leads" value="' + E(g.leads) + '"></label>' +
      '<label class="g32-label">Khách chốt<input class="field" type="number" min="0" id="v41g_customers" value="' + E(g.customers) + '"></label>' +
      '<label class="g32-label">Doanh số (đ)<input class="field" inputmode="numeric" id="v41g_revenue" value="' + (num(g.revenue) ? num(g.revenue).toLocaleString('vi-VN') : '') + '" oninput="g32Money&&g32Money(this)"></label>' +
      '<label class="g32-label">Ngân sách (đ)<input class="field" inputmode="numeric" id="v41g_budget" value="' + (num(g.budget) ? num(g.budget).toLocaleString('vi-VN') : '') + '" oninput="g32Money&&g32Money(this)"></label></div>' +
      '<div class="g32-actions">' + (id ? '<button class="ghost g39-danger" onclick="v41DelGoal()">Xoá</button>' : '') + '<button class="btn" onclick="v41SaveGoal()">Lưu mục tiêu</button></div></div>', true);
  };
  G.v41BrandOpts = function (name) { return brandsOf(name).map(function (b) { return '<option>' + E(b) + '</option>'; }).join(''); };
  window.v41SaveGoal = function () {
    var v = function (k) { return document.getElementById('v41g_' + k).value; };
    var g = Object.assign({}, META.goal, { month: v('month'), owner: v('owner'), brand: v('brand'), leads: num(v('leads')), customers: num(v('customers')), revenue: money(v('revenue')), budget: money(v('budget')), updatedAt: new Date().toISOString(), by: me() });
    if (!g.month || !g.owner) { notice('Chọn tháng và nhân viên'); return; }
    if (!g.id) { g.id = uid('mg_'); state.mktGoals.unshift(g); } else state.mktGoals = state.mktGoals.map(function (x) { return String(x.id) === String(g.id) ? g : x; });
    V.goalMonth = g.month; G.closeModal(); save(); render(); notice('Đã lưu mục tiêu cho ' + g.owner);
  };
  window.v41DelGoal = function () { var g = META.goal; state.mktGoals = state.mktGoals.filter(function (x) { return String(x.id) !== String(g.id); }); G.closeModal(); save(); render(); };

  // ================= Hoa hồng =================
  function comRange() { return range(V.comPeriod); }
  function comData() {
    var r = comRange(), key = r.from + '|' + r.to + '|' + (isMgr() ? V.person : '') + '|' + JSON.stringify(state.mktCommission || {});
    if (server) {
      if (META.comKey !== key && !META.comLoading) {
        META.comLoading = true;
        G.api('/api/mkt/commission?from=' + r.from + '&to=' + r.to + (isMgr() && V.person ? '&person=' + encodeURIComponent((staffList().find(function (u) { return u.name === V.person; }) || {}).id || '') : '')).then(function (x) { META.comLoading = false; META.comKey = key; META.com = x.ok ? x.data : { error: (x.data && x.data.error) || 'Không tải được' }; if (page === 'marketing' && V.tab === 'commission') render(); });
      }
      return META.comKey === key ? META.com : null;
    }
    var users = staffList().map(function (u, i) { return { id: u.id || u.name, name: u.name, username: u.name, role: u.role || 'mkt_staff' }; });
    var res = window.GokuMktCalc.compute({ contracts: state.contracts || [], receipts: state.receipts || [], deals: state.deals || [], leads: state.leads || [], payouts: state.commissionPayouts || [], users: users, cfg: state.mktCommission || {}, from: r.from, to: r.to });
    var rows = res.rows, people = res.people;
    if (!isMgr()) { rows = rows.filter(function (x) { return isMine(x.mkt); }); people = people.filter(function (x) { return isMine(x.name); }); }
    else if (V.person) { rows = rows.filter(function (x) { return low(x.mkt) === low(V.person); }); people = people.filter(function (x) { return low(x.name) === low(V.person); }); }
    return { cfg: res.cfg, rows: rows, people: people, totals: window.GokuMktCalc.totals(people) };
  }
  function comTab() {
    var d = comData(), r = comRange();
    var sel = '<select class="field" onchange="v41Set(\'comPeriod\',this.value)">' + [['month', 'Tháng này'], ['prev', 'Tháng trước'], ['quarter', 'Quý này'], ['year', 'Năm nay'], ['all', 'Tất cả']].map(function (o) { return '<option value="' + o[0] + '"' + (V.comPeriod === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
    var h = '<div class="v41-card"><div class="between"><div><h3>Hoa hồng Marketing</h3><p class="g32-muted">Lead do MKT tạo → Sales chốt → khách thanh toán (phiếu thu đã xác nhận) → hoa hồng tự cộng. ' + (d && d.cfg ? 'Cơ sở: tiền đã thu <b>' + (d.cfg.basis === 'gross' ? 'gồm VAT' : 'trước VAT') + '</b> × tỷ lệ (mặc định ' + d.cfg.defaultRate + '%' + (Object.keys(d.cfg.brandRates || {}).length ? ', theo brand: ' + Object.keys(d.cfg.brandRates).map(function (b) { return E(b) + ' ' + d.cfg.brandRates[b] + '%'; }).join(', ') : '') + ').' : '') + '</p></div>' + sel + '</div>';
    if (!d) return h + '<p class="g32-muted">Đang tính hoa hồng…</p></div>';
    if (d.error) return h + '<p class="g32-err">' + E(d.error) + '</p></div>';
    if (d.cfg && !d.cfg.enabled) h += '<div class="v41-reviewnote">Admin đang tạm tắt hoa hồng Marketing.</div>';
    var t = d.totals;
    h += '<div class="v41-kpis small">' + kpi('₫', 'k-green', short(t.commission), 'Hoa hồng ' + r.label.toLowerCase(), '', 'Từ ' + short(t.collected) + ' tiền về trong kỳ') +
      kpi('Σ', 'k-purple', short(t.commissionAll), 'Tổng đủ điều kiện', '', 'Luỹ kế tất cả tiền đã về') +
      kpi('✓', 'k-blue', short(t.paid), 'Đã chi trả', '', 'Kế toán ghi nhận') +
      kpi('⏳', 'k-orange', short(t.due), 'Còn chờ chi', '', 'Dự kiến khi thu đủ: ' + short(t.expected)) + '</div>';
    if (isMgr() && !V.person && d.people.length) h += '<h4 class="v41-h4">Theo nhân viên</h4><div class="g32-tablewrap"><table class="g32-table v41-tbl"><thead><tr><th>Nhân viên</th><th>Brand</th><th class="r">Khách chốt</th><th class="r">Tiền về trong kỳ</th><th class="r">Hoa hồng kỳ</th><th class="r">Tổng đủ điều kiện</th><th class="r">Đã chi</th><th class="r">Còn chờ chi</th></tr></thead><tbody>' +
      d.people.map(function (p) { return '<tr class="click" onclick="v41Set(\'person\',' + Q(p.name) + ')"><td><b>' + E(p.name) + '</b></td><td>' + p.brands.map(function (b) { return '<span class="v41-brand">' + E(b) + '</span>'; }).join(' ') + '</td><td class="r">' + p.deals + '</td><td class="r">' + VND(p.collected) + '</td><td class="r"><b>' + VND(p.commission) + '</b></td><td class="r">' + VND(p.commissionAll) + '</td><td class="r">' + VND(p.paid) + '</td><td class="r">' + VND(p.due) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    h += '<h4 class="v41-h4">Chi tiết theo khách hàng</h4><div class="g32-tablewrap"><table class="g32-table v41-tbl"><thead><tr><th>Khách hàng / Lead</th>' + (isMgr() ? '<th>MKT</th>' : '') + '<th>Brand</th><th>Sales chốt</th><th class="r">Giá trị (' + (d.cfg && d.cfg.basis === 'gross' ? 'gồm VAT' : 'trước VAT') + ')</th><th>Khách đã trả</th><th class="r">Tiền về trong kỳ</th><th class="r">Tỷ lệ</th><th class="r">Hoa hồng kỳ</th><th class="r">Luỹ kế</th></tr></thead><tbody>' +
      (d.rows.length ? d.rows.map(function (x) { var p = Math.round(x.ratio * 100); return '<tr><td><b>' + E(x.customer) + '</b><div class="g32-muted">' + E(x.lead || x.deal) + (x.source ? ' · ' + E(x.source) : '') + '</div></td>' + (isMgr() ? '<td>' + E(x.mkt) + '</td>' : '') + '<td>' + (x.brand ? '<span class="v41-brand">' + E(x.brand) + '</span>' : '—') + '</td><td>' + E(x.sales) + '</td><td class="r">' + VND(x.base) + '</td><td><div class="v41-prog"><span style="width:' + p + '%" class="' + (p >= 100 ? 'ok' : 'mid') + '"></span></div><small>' + p + '%' + (x.lastPaid ? ' · lần cuối ' + fmtD(x.lastPaid) : '') + '</small></td><td class="r">' + VND(x.collected) + '</td><td class="r">' + x.rate + '%</td><td class="r"><b>' + VND(x.commission) + '</b></td><td class="r">' + VND(x.commissionAll) + '</td></tr>'; }).join('')
        : '<tr><td colspan="10" class="g32-muted">Chưa có khách hàng nào từ Lead Marketing được chốt và thanh toán.</td></tr>') + '</tbody></table></div><p class="legend">Số liệu tự cập nhật khi Kế toán / Admin xác nhận phiếu thu. Marketing không cần (và không được) xem hợp đồng, phiếu thu.</p></div>';
    if (isAdmin()) h += comConfig(d.cfg || {});
    return h;
  }
  function comConfig(c) {
    var raw = state.mktCommission || {}, staff = staffList();
    return '<div class="v41-card"><h3>⚙ Cài đặt hoa hồng Marketing (Admin)</h3><p class="g32-muted">Áp dụng tự động cho mọi khách hàng có Lead do nhân viên MKT tạo. Ưu tiên: tỷ lệ riêng của nhân viên → tỷ lệ theo brand → tỷ lệ mặc định. Khi bật, phần "% Marketing" trong từng hợp đồng không còn dùng nữa (Sales nhận đủ quỹ hoa hồng của hợp đồng).</p>' +
      '<div class="g32-grid2"><label class="g32-label"><span><input type="checkbox" id="v41c_on"' + (raw.enabled === false ? '' : ' checked') + '> Bật hoa hồng Marketing tự động</span></label>' +
      '<label class="g32-label">Cơ sở tính<select class="field" id="v41c_basis"><option value="net"' + (c.basis !== 'gross' ? ' selected' : '') + '>Tiền đã thu trước VAT</option><option value="gross"' + (c.basis === 'gross' ? ' selected' : '') + '>Tiền đã thu gồm VAT</option></select></label>' +
      '<label class="g32-label">Tỷ lệ mặc định (%)<input class="field" type="number" step="0.1" min="0" max="100" id="v41c_def" value="' + E(raw.defaultRate == null ? '' : raw.defaultRate) + '"></label></div>' +
      '<div class="v41-rates"><div><b>Theo brand</b>' + team().brands.map(function (b) { return '<label>' + E(b) + '<input class="field v41c_brand" data-k="' + E(b) + '" type="number" step="0.1" min="0" max="100" placeholder="mặc định" value="' + E((raw.brandRates || {})[b] == null ? '' : raw.brandRates[b]) + '"><span>%</span></label>'; }).join('') + '</div>' +
      '<div><b>Riêng từng nhân viên</b>' + staff.map(function (u) { var k = String(u.id || u.name); return '<label>' + E(u.name) + '<input class="field v41c_staff" data-k="' + E(k) + '" type="number" step="0.1" min="0" max="100" placeholder="theo brand" value="' + E((raw.staffRates || {})[k] == null ? '' : raw.staffRates[k]) + '"><span>%</span></label>'; }).join('') + '</div></div>' +
      '<div class="g32-actions"><span class="g32-muted">' + (raw.updatedAt ? 'Cập nhật ' + new Date(raw.updatedAt).toLocaleString('vi-VN') + ' · ' + E(raw.by || '') : '') + '</span><button class="btn" onclick="v41SaveCom()">Lưu cài đặt hoa hồng</button></div></div>';
  }
  window.v41SaveCom = function () {
    var br = {}, sr = {};
    document.querySelectorAll('.v41c_brand').forEach(function (i) { if (i.value !== '') br[i.dataset.k] = Number(i.value); });
    document.querySelectorAll('.v41c_staff').forEach(function (i) { if (i.value !== '') sr[i.dataset.k] = Number(i.value); });
    state.mktCommission = { v41: true, enabled: document.getElementById('v41c_on').checked, basis: document.getElementById('v41c_basis').value, defaultRate: Number(document.getElementById('v41c_def').value) || 0, brandRates: br, staffRates: sr, updatedAt: new Date().toISOString(), by: me() };
    META.comKey = ''; save(); render(); notice('Đã lưu cài đặt hoa hồng Marketing – áp dụng ngay cho mọi khoản tiền đã về.');
  };

  // ================= Nhân sự & brand =================
  function teamTab() {
    var t = team(), staff = staffList();
    return '<div class="v41-card"><div class="between"><div><h3>Nhân sự & brand phụ trách</h3><p class="g32-muted">Mỗi nhân viên MKT phụ trách brand và nhiệm vụ riêng. Brand dùng để lọc kế hoạch, việc, Lead và hoa hồng. Thêm nhân sự mới: tạo tài khoản vai trò <b>Nhân viên Marketing</b> ở Cấu hình → Tài khoản & nhân sự.</p></div></div>' +
      '<div class="v41-brands"><b>Danh sách brand:</b> ' + t.brands.map(function (b) { return '<span class="v41-brand big">' + E(b) + ' <button title="Xoá brand" onclick="v41DelBrand(' + Q(b) + ')">✕</button></span>'; }).join(' ') + '<input class="field" id="v41_newbrand" placeholder="Thêm brand…" onkeydown="if(event.key===\'Enter\')v41AddBrand()"><button class="ghost" onclick="v41AddBrand()">＋ Thêm</button></div>' +
      '<div class="g32-tablewrap"><table class="g32-table v41-tbl"><thead><tr><th>Nhân viên</th><th>Brand phụ trách</th><th>Nhiệm vụ chính</th></tr></thead><tbody>' +
      (staff.length ? staff.map(function (u) { var s = t.staff[u.name] || {}; return '<tr><td><b>' + E(u.name) + '</b><div class="g32-muted">' + (u.role === 'mkt_lead' ? 'Trưởng phòng Marketing' : 'Nhân viên Marketing') + (u.team ? ' · ' + E(u.team) : '') + '</div></td><td><div class="v41-chk">' + t.brands.map(function (b) { return '<label><input type="checkbox" class="v41s_b" data-u="' + E(u.name) + '" value="' + E(b) + '"' + ((s.brands || []).indexOf(b) >= 0 ? ' checked' : '') + '> ' + E(b) + '</label>'; }).join('') + '</div></td><td><input class="field v41s_d" data-u="' + E(u.name) + '" value="' + E(s.duties || '') + '" placeholder="vd: Facebook Ads Goku, Content Kame…"></td></tr>'; }).join('') : '<tr><td colspan="3" class="g32-muted">Chưa có tài khoản Marketing.</td></tr>') + '</tbody></table></div>' +
      (isAdmin() ? '<label class="g32-label v41-perm"><span><input type="checkbox" id="v41_leadapprove"' + (t.leadCanApprove ? ' checked' : '') + '> Cho phép Trưởng phòng Marketing duyệt kế hoạch (mặc định chỉ Admin duyệt)</span></label>' : '<p class="legend">' + (t.leadCanApprove ? 'Trưởng phòng Marketing được duyệt kế hoạch.' : 'Kế hoạch do Admin duyệt.') + '</p>') +
      '<div class="g32-actions"><button class="btn" onclick="v41SaveTeam()">Lưu phân công</button></div></div>';
  }
  window.v41AddBrand = function () { var i = document.getElementById('v41_newbrand'), b = (i.value || '').trim(); if (!b) return; var t = team(); if (t.brands.indexOf(b) < 0) t.brands.push(b); save(); render(); };
  window.v41DelBrand = function (b) { G.ask('Xoá brand "' + b + '" khỏi danh sách? (Dữ liệu cũ vẫn giữ tên brand)', { ok: 'Xoá', danger: true }).then(function (y) { if (!y) return; var t = team(); t.brands = t.brands.filter(function (x) { return x !== b; }); Object.keys(t.staff).forEach(function (n) { t.staff[n].brands = (t.staff[n].brands || []).filter(function (x) { return x !== b; }); }); save(); render(); }); };
  window.v41SaveTeam = function () {
    var t = team(), next = {};
    document.querySelectorAll('.v41s_d').forEach(function (i) { next[i.dataset.u] = { brands: [], duties: i.value.trim() }; });
    document.querySelectorAll('.v41s_b:checked').forEach(function (i) { (next[i.dataset.u] = next[i.dataset.u] || { brands: [], duties: '' }).brands.push(i.value); });
    Object.keys(t.staff).forEach(function (n) { if (!next[n]) next[n] = t.staff[n]; });
    t.staff = next; var la = document.getElementById('v41_leadapprove'); if (la) t.leadCanApprove = la.checked;
    state.mktTeam = JSON.parse(JSON.stringify(t)); save(); META.loaded = false; loadMeta(true); render(); notice('Đã lưu phân công nhân sự & brand');
  };

  // ================= Gắn vào hệ thống =================
  var baseCan = window.v2CanMarketing;
  v2CanMarketing = function () { if (server) return isAdmin() || (G.scopeLevel && G.scopeLevel('mktTasks') !== 'none'); return baseCan ? baseCan() : true; };
  v2MarketingPage = page41;
  G.marketing = { stats: stats, range: range, ensure: ensure };
  // Lead do MKT tạo: gắn brand chính của nhân viên; trong chi tiết Lead có ô chọn brand
  function leadBrandHook() {
    if (!/^mkt/.test(role()) && !isAdmin()) return;
    var mine = brandsOf(me());
    var changed = false;
    (state.leads || []).forEach(function (l) { if (isMine(l.mktOwner) && !l.brand && mine[0]) { l.brand = mine[0]; changed = true; } });
    if (changed) setTimeout(save, 0);
    if (typeof drawer !== 'undefined' && drawer && drawer.type === 'lead') {
      var dr = document.querySelector('.drawerbg .drawer'), lead = (state.leads || []).find(function (x) { return x.id === drawer.id; });
      if (dr && lead && !dr.querySelector('.v41-leadbrand')) {
        var box = document.createElement('div'); box.className = 'v41-leadbrand';
        var can = isAdmin() || isMine(lead.mktOwner) || role() === 'mkt_lead';
        box.innerHTML = '<label>Brand Marketing</label><select class="field"' + (can ? '' : ' disabled') + ' onchange="GOKU.v41LeadBrand(' + Q(lead.id) + ',this.value)"><option value="">—</option>' + team().brands.map(function (b) { return '<option' + (b === lead.brand ? ' selected' : '') + '>' + E(b) + '</option>'; }).join('') + '</select>' + (lead.mktOwner ? '<small>MKT tạo: ' + E(lead.mktOwner) + '</small>' : '');
        var head = dr.querySelector('.between'); if (head && head.parentNode) head.parentNode.insertBefore(box, head.nextSibling);
      }
    }
  }
  G.v41LeadBrand = function (id, b) { var l = (state.leads || []).find(function (x) { return String(x.id) === String(id); }); if (l) { l.brand = b; save(); notice('Đã gắn brand ' + (b || '—')); } };
  G.afterRender = G.afterRender || [];
  function navBadge() {
    var n = state.mktTasks.filter(function (t) { return t.status !== 'Hoàn thành' && (isMgr() ? true : isMine(t.owner)); }).length + (canApprove() ? state.mktPlans.filter(function (p) { return p.status === 'Chờ duyệt'; }).length : 0) + (G.mktMaster ? G.mktMaster.pending() : 0);
    document.querySelectorAll('.side .nav, .mobileBottomNav button').forEach(function (b) { if (!/Marketing/.test(b.textContent)) return; var s = b.querySelector('.navBadge'); if (s) s.textContent = n; });
  }
  G.afterRender.push(function () { try { ensure(); leadBrandHook(); navBadge(); } catch (e) { console.error('[V4.1]', e); } });
  ensure();
})();
