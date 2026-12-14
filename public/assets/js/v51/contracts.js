/* Goku CRM V5.1 · Hợp đồng
   - Link báo giá của Sales (Cơ hội: link báo giá / báo giá AI) ngay trong hợp đồng để Admin hồ sơ bấm mở khi soạn.
   - "Hồ sơ đã hoàn thiện" (Admin xác nhận theo danh mục) → bật nhắc Sales theo dõi thu công nợ (máy chủ nhắc hằng ngày + Trợ lý AI).
   - Phát sinh nghiệm thu thực tế (tăng / giảm nhiều dòng) → máy chủ tính lại giá trị HĐ, VAT, lịch thanh toán còn lại
     và cộng / trừ vào giá trị Cơ hội của Sales (doanh số, KPI, hoa hồng tính theo giá trị sau phát sinh).
   - Chuyển bước Kế toán: Admin soạn → Kế toán lập nháp (đính kèm) → Chờ xác nhận (Sales / Admin với khách) → Khách xác nhận → Xuất chính thức.
   - % hoa hồng: ẩn với Admin (máy chủ không gửi xuống); Sales Director điền, mặc định theo Chính sách hoa hồng.
   Gắn vào ngăn kéo / danh sách hợp đồng của v32/revenue.js qua G.contractV51. Chạy được bản offline (dữ liệu trong trình duyệt). */
(function () {
  'use strict';
  var G = window.GOKU; if (!G) return;
  var E = G.esc, server = G.mode === 'server';
  var VND = function (n) { return (Math.round(+n || 0)).toLocaleString('vi-VN') + ' đ'; };
  var num = function (x) { var n = Number(String(x == null ? '' : x).replace(/[^\d-]/g, '')); return isFinite(n) ? n : 0; };
  var today = function () { return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10); };
  var fmtDate = function (s) { if (!s) return '—'; var p = String(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s; };
  var fmtTime = function (s) { try { return new Date(s).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }); } catch (e) { return ''; } };
  var list = function (v) { return Array.isArray(v) ? v : []; };
  var uid = function (p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };

  // ---------- Vai trò (khớp server/contracts-v51.js; thêm 'bod' vào COM_VIEW khi có vai trò Ban giám đốc) ----------
  var PREP = ['admin', 'project_admin'], SALES = ['sales', 'sales_lead', 'sales_director', 'bod', 'admin']; // V5.4: BOD bán hàng · V5.12: Admin bán hàng
  var COM_HIDDEN = ['admin', 'project_admin'], COM_EDIT = ['sales_director'];
  var role = function () { return server ? ((G.user || {}).role || '') : ((typeof state !== 'undefined' && state.v2Role) || 'admin'); };
  var me = function () { return G.me ? G.me() : ((G.user || G.demoUser || {}).name || ''); };
  var meId = function () { return (G.user || {}).id; };
  var isPrep = function () { return PREP.indexOf(role()) >= 0; };
  var isAcc = function () { return role() === 'accountant'; };

  var STEPS = [
    { id: 'drafting', label: 'Admin soạn hồ sơ', who: 'Admin hồ sơ', hint: 'Admin hồ sơ soạn hợp đồng theo báo giá của Sales, đánh dấu đủ hồ sơ rồi bấm “Chuyển Kế toán”.' },
    { id: 'accounting', label: 'Kế toán lập nháp', who: 'Kế toán', hint: 'Kế toán xuất hợp đồng nháp / hoá đơn nháp, đính kèm lại vào hợp đồng rồi gửi chờ xác nhận.' },
    { id: 'confirming', label: 'Chờ xác nhận', who: 'Sales / Admin hồ sơ', hint: 'Sales hoặc Admin hồ sơ gửi nháp cho khách và xác nhận (hoặc yêu cầu Kế toán sửa).' },
    { id: 'confirmed', label: 'Khách đã xác nhận', who: 'Kế toán', hint: 'Kế toán xuất hợp đồng / hoá đơn chính thức và đính kèm.' },
    { id: 'official', label: 'Đã xuất chính thức', who: '', hint: 'Hoàn tất. Thu tiền theo từng đợt ở mục Phiếu thu (hoá đơn nháp → CĐT xác nhận → xuất hoá đơn → tiền về).' }
  ];
  var SIDX = {}; STEPS.forEach(function (s, i) { SIDX[s.id] = i; });
  var ACTIONS = [
    { id: 'submit', from: ['drafting'], roles: PREP, label: 'Chuyển Kế toán →', cls: 'go', text: 'Admin hồ sơ chuyển Kế toán' },
    { id: 'send_confirm', from: ['accounting'], roles: ['accountant', 'admin'], label: 'Gửi chờ xác nhận →', cls: 'go', files: 'draft_', text: 'Kế toán gửi nháp – chờ xác nhận với khách' },
    { id: 'customer_ok', from: ['confirming'], roles: PREP.concat(SALES), label: '✓ Khách đã xác nhận', cls: 'go', text: 'Khách đã xác nhận nháp' },
    { id: 'issue', from: ['confirmed'], roles: ['accountant', 'admin'], label: 'Xuất chính thức ✓', cls: 'done', files: 'official_', text: 'Kế toán xuất chính thức' },
    { id: 'need_fix', from: ['confirming', 'confirmed'], roles: PREP.concat(SALES, ['accountant']), label: '↺ Yêu cầu sửa nháp', cls: 'back', note: true, text: 'Yêu cầu Kế toán sửa nháp' },
    { id: 'recall', from: ['accounting'], roles: PREP.concat(['accountant']), label: '↩ Trả lại Admin hồ sơ', cls: 'back', note: true, text: 'Trả lại Admin hồ sơ' }
  ];
  var TO = { submit: 'accounting', send_confirm: 'confirming', customer_ok: 'confirmed', issue: 'official', need_fix: 'accounting', recall: 'drafting' };
  var DOC_ITEMS = [
    { id: 'contract', label: 'Hợp đồng / phụ lục đã soạn đúng báo giá' },
    { id: 'legal', label: 'Thông tin pháp lý bên A (MST, địa chỉ, người đại diện)' },
    { id: 'schedule', label: 'Lịch thanh toán & điều kiện từng đợt' },
    { id: 'acceptance', label: 'Hồ sơ nghiệm thu / bàn giao (nếu có)' }
  ];
  var KINDS = { draft_contract: 'Hợp đồng nháp', draft_invoice: 'Hoá đơn nháp', official_contract: 'Hợp đồng chính thức', official_invoice: 'Hoá đơn chính thức', customer_confirm: 'Khách xác nhận xuất hoá đơn', other: 'Hồ sơ khác' };
  var cfg = { remindDays: 3 }, filter = { step: '' }, DRAFT = {};
  if (server) G.api('/api/contracts51/meta').then(function (r) { if (r.ok && r.data && r.data.reminders) { cfg.remindDays = r.data.reminders.remindDays; if (r.data.docItems) DOC_ITEMS = r.data.docItems; } });

  function stepOf(c) { if (c && SIDX[c.accStep] != null) return c.accStep; return c && ['Đã ký', 'Đang thực hiện', 'Hoàn thành'].indexOf(c.status) >= 0 ? 'official' : 'drafting'; }
  function byId(id) { return (state.contracts || []).find(function (x) { return String(x.id) === String(id); }); }
  function dealOf(c) { return c && c.dealId != null && c.dealId !== '' ? (state.deals || []).find(function (d) { return String(d.id) === String(c.dealId); }) : null; }
  var safeUrl = function (u) { return /^https?:\/\/[^\s"'<>]+$/i.test(String(u || '').trim()) ? String(u).trim() : ''; };
  function quoteLink(c) { var d = dealOf(c); return safeUrl(d && d.quotationDoc) || safeUrl(c.quoteDoc); }
  function quoteItems(c) { var d = dealOf(c); return list(d && d.quoteItems).length ? d.quoteItems : list(c.items); }
  function isMySales(c) { var n = function (v) { return String(v || '').trim().toLowerCase(); }; return n(c.sales) && (n(c.sales) === n(me()) || (G.user && n(c.sales) === n(G.user.username))); }
  function canDo(a, c) {
    var r = role();
    if (a.roles.indexOf(r) < 0) return false;
    if (SALES.indexOf(r) >= 0 && r === 'sales' && !isMySales(c)) return false;
    return a.from.indexOf(stepOf(c)) >= 0 && c.status !== 'Đã huỷ';
  }
  var dataId = function (c) { return ' data-id="' + E(c.id) + '"'; };

  // ---------- Gọi máy chủ / cập nhật tại chỗ (offline) ----------
  function applyReturned(ret) {
    if (!ret || ret.id == null) return;
    var done = function () { var c = byId(ret.id); if (c && c.updatedAt !== ret.updatedAt) { Object.keys(c).forEach(function (k) { delete c[k]; }); Object.assign(c, ret); } render(); };
    if (window.GokuSync && GokuSync.pull) GokuSync.pull().then(done, done); else done();
  }
  function call(url, method, body) {
    return G.api(url, { method: method, body: body }).then(function (r) {
      if (!r.ok) { notice((r.data && r.data.error) || 'Không thực hiện được (mã ' + r.status + ')'); return null; }
      applyReturned(r.data.contract); return r.data.contract;
    });
  }
  function logLocal(c, field, text, extra) { c[field] = list(c[field]).concat([Object.assign({ at: new Date().toISOString(), by: me(), text: text }, extra || {})]).slice(-200); c.updatedBy = me(); c.updatedAt = new Date().toISOString(); }

  // ---------- Thanh bước + hồ sơ + tệp (đầu ngăn kéo hợp đồng) ----------
  function stepper(c) {
    var cur = SIDX[stepOf(c)], legacy = !c.accStep && cur === 4;
    return '<ol class="v51c-steps">' + STEPS.map(function (s, i) {
      var st = i < cur ? 'done' : i === cur ? 'cur' : '';
      return '<li class="v51c-s' + i + ' ' + st + '"><span class="v51c-dot">' + (i < cur || (i === 4 && cur === 4) ? '✓' : i + 1) + '</span><b>' + E(s.label) + '</b><small>' + E(i === cur && legacy ? 'Hợp đồng trước V5.1' : s.who || '') + '</small></li>';
    }).join('') + '</ol>';
  }
  function quoteBox(c) {
    var d = dealOf(c), link = quoteLink(c), items = quoteItems(c);
    var chips = [];
    if (link) chips.push('<a class="v51c-chip pri" href="' + E(link) + '" target="_blank" rel="noopener noreferrer">📄 Mở link báo giá của Sales ↗</a>');
    if (items.length) chips.push('<button type="button" class="v51c-chip" onclick="v51cQuote(this)"' + dataId(c) + '>▤ Xem báo giá AI (' + items.length + ' dòng)</button>');
    if (d) chips.push('<button type="button" class="v51c-chip" onclick="v51cDeal(this)" data-deal="' + E(d.id) + '">↗ Mở Cơ hội ' + E(d.quote || '') + '</button>');
    // V5.22: Admin hồ sơ (làm hợp đồng) sửa / gắn link báo giá khác ngay trong hợp đồng (ghi vào Cơ hội nếu có, để mọi nơi dùng chung 1 link)
    if (isPrep()) chips.push('<button type="button" class="v51c-chip" onclick="v51cQuoteLink(this)"' + dataId(c) + '>✎ ' + (link ? 'Sửa / đổi link báo giá' : 'Gắn link báo giá') + '</button>');
    return '<div class="v51c-quote"><div><span class="v51c-eyebrow">BÁO GIÁ CỦA SALES</span><b>' + E(d ? (d.quote ? d.quote + ' · ' : '') + (d.name || '') : (c.quote || 'Hợp đồng không gắn cơ hội')) + '</b>' +
      (d ? '<small>Sales ' + E(d.sales || c.sales || '') + ' · giá trị báo giá ' + VND(d.price) + (Number(d.acceptanceAdjust) ? ' · sau phát sinh ' + VND(d.priceAfterAcceptance) : '') + '</small>' : '') + '</div>' +
      '<div class="v51c-chips">' + (chips.join('') || '<span class="v51c-muted">Sales chưa gắn link báo giá vào Cơ hội.</span>') + '</div></div>';
  }
  function docsBox(c) {
    var ed = isPrep() && c.status !== 'Đã huỷ', ck = c.docsChecklist || {}, done = c.docsComplete === true;
    var all = DOC_ITEMS.every(function (d) { return ck[d.id]; });
    return '<div class="v51c-card v51c-docs' + (done ? ' ok' : '') + '"><div class="v51c-cardhead"><b>Hồ sơ giấy tờ</b>' + (done ? '<span class="v51c-pill ok">✓ Đã hoàn thiện</span>' : '<span class="v51c-pill wait">Chưa hoàn thiện</span>') + '</div>' +
      '<ul class="v51c-check">' + DOC_ITEMS.map(function (d) { return '<li><label><input type="checkbox" data-doc="' + E(d.id) + '"' + dataId(c) + (ck[d.id] ? ' checked' : '') + (ed && !done ? '' : ' disabled') + ' onchange="v51cDocTick(this)"> ' + E(d.label) + '</label></li>'; }).join('') + '</ul>' +
      (done ? '<p class="v51c-muted">Xác nhận bởi ' + E(c.docsCompleteBy || '') + (c.docsCompleteAt ? ' · ' + fmtTime(c.docsCompleteAt) : '') + '. Hệ thống đang nhắc Sales thu công nợ trước hạn ' + E(cfg.remindDays) + ' ngày, đúng hạn và khi quá hạn.</p>' :
        '<p class="v51c-muted">Khi hồ sơ hoàn thiện, Sales được nhắc theo dõi thu công nợ theo lịch thanh toán.</p>') +
      (ed ? '<div class="v51c-row">' + (done ? '<button type="button" class="ghost" onclick="v51cDocs(this,false)"' + dataId(c) + '>Bỏ xác nhận</button>' : '<button type="button" class="btn" id="v51c-docok"' + (all ? '' : ' disabled') + ' onclick="v51cDocs(this,true)"' + dataId(c) + '>✓ Xác nhận hồ sơ đã hoàn thiện</button>') + '</div>' : '') + '</div>';
  }
  function fileHref(f) { if (f.link && /^https?:\/\//i.test(f.link)) return f.link; return server && !/^demo_/.test(f.id) ? '/api/contracts51/files/' + encodeURIComponent(f.id) : ''; }
  var CONF_ROLES = ['admin', 'project_admin', 'accountant', 'sales', 'sales_lead', 'sales_director', 'bod'];
  function uploadKinds(c) { var k = uploadKinds0(c); if (CONF_ROLES.indexOf(role()) >= 0 && k.indexOf('customer_confirm') < 0) k = k.concat(['customer_confirm']); return k; }
  function uploadKinds0(c) {
    var st = stepOf(c);
    if (role() === 'admin') return ['draft_contract', 'draft_invoice', 'official_contract', 'official_invoice', 'other']; // V5.20: Admin làm được việc của Kế toán
    if (isAcc()) return st === 'drafting' ? ['other'] : st === 'confirmed' || st === 'official' ? ['official_contract', 'official_invoice', 'other'] : ['draft_contract', 'draft_invoice', 'other'];
    if (isPrep()) return ['other'];
    return [];
  }
  function filesBox(c) {
    var fs = list(c.accFiles), kinds = uploadKinds(c), st = stepOf(c);
    var uid0 = meId();
    return '<div class="v51c-card v51c-files"><div class="v51c-cardhead"><b>Hợp đồng / hoá đơn nháp & chính thức</b><span class="v51c-muted">' + fs.length + ' tệp</span></div>' +
      (fs.length ? '<ul class="v51c-flist">' + fs.slice().reverse().map(function (f) {
        var h = fileHref(f), mine = role() === 'admin' || (uid0 != null && f.byId === uid0) || !server;
        var lock = st === 'official' && /^official_/.test(f.kind);
        return '<li class="k-' + E(String(f.kind).split('_')[0]) + '"><span class="v51c-kind">' + E(KINDS[f.kind] || 'Tệp') + '</span>' + (h ? '<a href="' + h + '" target="_blank" rel="noopener">' + E(f.name) + '</a>' : '<span>' + E(f.name) + '</span>') + '<small>' + E(f.by || '') + ' · ' + fmtTime(f.at) + '</small>' +
          (mine && !lock ? '<button type="button" class="ghost g32-x" title="Gỡ tệp" onclick="v51cDelFile(this)"' + dataId(c) + ' data-f="' + E(f.id) + '">🗑</button>' : '') + '</li>';
      }).join('') + '</ul>' : '<p class="v51c-muted">Chưa có tệp. ' + (isAcc() ? 'Kế toán đính kèm hợp đồng / hoá đơn nháp khi nhận hồ sơ.' : 'Kế toán sẽ đính kèm nháp sau khi Admin chuyển hồ sơ.') + '</p>') +
      (kinds.length && c.status !== 'Đã huỷ' ? '<div class="v51c-row v51c-up"><select class="field g32-sm" id="v51c-kind-' + E(c.id) + '">' + kinds.map(function (k) { return '<option value="' + k + '">' + E(KINDS[k]) + '</option>'; }).join('') + '</select><label class="btn v51c-upl">📎 Đính kèm tệp<input type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.zip,.xml" onchange="v51cUpload(this)"' + dataId(c) + '></label><input class="field g32-sm v51c-linkin" id="v51c-link-' + E(c.id) + '" type="url" inputmode="url" placeholder="hoặc dán link (Drive, Lark…)"><button type="button" class="btn" onclick="v51cLink(this)"' + dataId(c) + '>🔗 Gắn link</button></div>' : '') + (list(c.accArchive).length ? '<details class="v51c-arch"><summary>Lưu trữ các đợt đã thu xong (' + list(c.accArchive).length + ')</summary>' + list(c.accArchive).slice().reverse().map(function (a) { return '<div class="v51c-archrow"><b>' + E(a.receiptCode || 'Đợt') + '</b> · ' + E(fmtTime(a.at)) + ' · ' + list(a.files).length + ' tệp' + (list(a.files).length ? '<ul class="v51c-flist">' + list(a.files).map(function (f) { var h = fileHref(f); return '<li><span class="v51c-kind">' + E(KINDS[f.kind] || 'Tệp') + '</span>' + (h ? '<a href="' + h + '" target="_blank" rel="noopener">' + E(f.name) + '</a>' : E(f.name)) + '</li>'; }).join('') + '</ul>' : '') + '</div>'; }).join('') + '</details>' : '') + '</div>';
  }
  function logBox(c) {
    var rows = [];
    list(c.accLog).forEach(function (x) { rows.push({ at: x.at, by: x.by, text: x.text, t: x.from ? 'step' : 'file' }); });
    list(c.docsLog).forEach(function (x) { rows.push({ at: x.at, by: x.by, text: x.text, t: 'docs' }); });
    list(c.acceptanceLog).forEach(function (x) { rows.push({ at: x.at, by: x.by, text: 'Phát sinh nghiệm thu: ' + x.text, t: 'acc' }); });
    list(c.commissionLog).forEach(function (x) { rows.push({ at: x.at, by: x.by, text: 'Hoa hồng: ' + x.text, t: 'com' }); });
    if (!rows.length) return '';
    rows.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    return '<details class="v51c-log"><summary>Nhật ký hợp đồng (' + rows.length + ')</summary><ul>' + rows.slice(0, 80).map(function (x) { return '<li class="t-' + x.t + '"><small>' + fmtTime(x.at) + ' · ' + E(x.by || '') + '</small><span>' + E(x.text) + '</span></li>'; }).join('') + '</ul></details>';
  }
  function flow(c) {
    var st = stepOf(c), i = SIDX[st], s = STEPS[i];
    var acts = ACTIONS.filter(function (a) { return canDo(a, c); });
    var block = '';
    if (st === 'drafting' && isPrep() && c.docsComplete !== true) block = '<span class="v51c-warn">Cần xác nhận “Hồ sơ đã hoàn thiện” trước khi chuyển Kế toán.</span>';
    var last = list(c.accLog).filter(function (x) { return x.from; }).slice(-1)[0];
    return '<section class="v51c-flow" id="v51c-flow-' + E(c.id) + '">' + quoteBox(c) + stepper(c) +
      '<div class="v51c-now v51c-s' + i + '"><div><span class="v51c-eyebrow">BƯỚC HIỆN TẠI · ' + E(s.label.toUpperCase()) + '</span><p>' + E(s.hint) + '</p>' +
      (last ? '<small>' + E(last.text) + ' · ' + E(last.by || '') + ' · ' + fmtTime(last.at) + '</small>' : '') + block + '</div>' +
      (acts.length ? '<div class="v51c-acts">' + acts.map(function (a) { return '<button type="button" class="v51c-btn ' + a.cls + '" onclick="v51cStep(this)"' + dataId(c) + ' data-a="' + a.id + '"' + (a.id === 'submit' && c.docsComplete !== true ? ' disabled' : '') + '>' + E(a.label) + '</button>'; }).join('') + '</div>' : '') + '</div>' +
      '<div class="v51c-grid2">' + docsBox(c) + filesBox(c) + '</div>' + logBox(c) + '</section>';
  }

  window.v51cQuoteLink = function (el) {
    var c = byId(el.getAttribute('data-id')); if (!c || !isPrep()) return;
    var d = dealOf(c), cur = quoteLink(c);
    G.ask('Dán link báo giá (Google Drive / Sheets / PDF…). ' + (d ? 'Link được lưu vào Cơ hội ' + (d.quote || d.name || '') + ' và hợp đồng.' : 'Hợp đồng chưa gắn Cơ hội – link lưu trên hợp đồng.') + ' Để trống để gỡ link.', { title: 'Link báo giá', ok: 'Lưu link', input: cur, placeholder: 'https://…' }).then(function (v) {
      if (v === null) return;
      v = String(v || '').trim();
      if (v && !safeUrl(v)) { notice('Link không hợp lệ – cần bắt đầu bằng http:// hoặc https://'); return; }
      var who = (G.user && G.user.name) || 'Admin', at = new Date().toLocaleString('vi-VN');
      if (d) { d.quotationDoc = v; if (v) d.quoteIssued = true; d.quoteUpdatedBy = who; d.history = d.history || []; d.history.push({ at: at, text: (v ? 'Admin hồ sơ đổi link báo giá: ' + v : 'Admin hồ sơ gỡ link báo giá') + ' (' + who + ')' }); }
      c.quoteDoc = v; c.updatedBy = who; c.updatedAt = new Date().toISOString();
      try { save(); } catch (e) {} try { render(); } catch (e) {}
      notice(v ? 'Đã lưu link báo giá' : 'Đã gỡ link báo giá');
    });
  };
  window.v51cDeal = function (el) { var id = el.getAttribute('data-deal'); var d = (state.deals || []).find(function (x) { return String(x.id) === String(id); }); if (!d) return; page = 'deals'; drawer = { type: 'deal', id: d.id }; render(); };
  window.v51cQuote = function (el) {
    var c = byId(el.getAttribute('data-id')); if (!c) return;
    var items = quoteItems(c), d = dealOf(c), net = 0, vat = 0;
    var rows = items.map(function (x, i) { var amt = Math.round((+x.qty || 0) * (+x.price || 0)); net += amt; vat += Math.round(amt * (x.vat === 'KCT' || x.vat === '' || x.vat == null ? 0 : (+x.vat || 0)) / 100); return '<tr><td>' + (i + 1) + '</td><td><b>' + E(x.name || x.code || '') + '</b>' + (x.group ? '<div class="legend">' + E(x.group) + '</div>' : '') + '</td><td class="r">' + E(x.qty) + ' ' + E(x.unit || '') + '</td><td class="r">' + (x.price == null ? '<i>chờ giá</i>' : VND(x.price)) + '</td><td class="r">' + E(x.vat === 'KCT' ? 'KCT' : (x.vat || 0) + '%') + '</td><td class="r"><b>' + VND(amt) + '</b></td></tr>'; }).join('');
    G.modal('<div class="between"><div><span class="v51c-eyebrow">BÁO GIÁ CỦA SALES' + (d && d.quoteUpdatedBy ? ' · ' + E(d.quoteUpdatedBy) : '') + '</span><h2 style="margin:4px 0">' + E((d && d.quote) || c.quote || c.code) + '</h2><div class="sub">' + E((d && d.name) || c.name || '') + '</div></div><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<div class="tblwrap"><table class="tbl g32-tbl"><thead><tr><th>#</th><th>Hạng mục</th><th class="r">SL</th><th class="r">Đơn giá</th><th class="r">VAT</th><th class="r">Thành tiền</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="g32-kpis"><div><span>Trước VAT</span><b>' + VND(net) + '</b></div><div><span>VAT</span><b>' + VND(vat) + '</b></div><div><span>Sau VAT</span><b>' + VND(net + vat) + '</b></div></div>' +
      (quoteLink(c) ? '<p><a href="' + E(quoteLink(c)) + '" target="_blank" rel="noopener noreferrer">Mở file báo giá ↗</a></p>' : ''), true);
  };

  // ---------- Hồ sơ hoàn thiện ----------
  function checklistOf(c) { var ck = {}; document.querySelectorAll('#v51c-flow-' + CSS.escape(String(c.id)) + ' input[data-doc]').forEach(function (i) { ck[i.getAttribute('data-doc')] = i.checked; }); return ck; }
  window.v51cDocTick = function (el) { var c = byId(el.getAttribute('data-id')); if (!c) return; var ck = checklistOf(c), all = DOC_ITEMS.every(function (d) { return ck[d.id]; }); var b = document.getElementById('v51c-docok'); if (b) b.disabled = !all; };
  window.v51cDocs = function (el, complete) {
    var c = byId(el.getAttribute('data-id')); if (!c) return;
    var ck = complete ? checklistOf(c) : (c.docsChecklist || {});
    var go = function () {
      if (server) return call('/api/contracts51/' + encodeURIComponent(c.id) + '/docs', 'POST', { complete: complete, checklist: ck }).then(function (r) { if (r) notice(complete ? 'Đã xác nhận hồ sơ hoàn thiện · bật nhắc Sales thu công nợ' : 'Đã bỏ xác nhận hồ sơ hoàn thiện'); });
      c.docsChecklist = ck; c.docsComplete = complete; if (complete) { c.docsCompleteBy = me(); c.docsCompleteAt = new Date().toISOString(); } else { delete c.docsCompleteBy; delete c.docsCompleteAt; }
      logLocal(c, 'docsLog', complete ? 'Xác nhận hồ sơ đã hoàn thiện' : 'Bỏ xác nhận hồ sơ hoàn thiện'); save(); render(); notice(complete ? 'Đã xác nhận hồ sơ hoàn thiện' : 'Đã bỏ xác nhận');
    };
    if (complete) go(); else G.ask('Bỏ xác nhận “Hồ sơ đã hoàn thiện”? Sales sẽ không được nhắc thu công nợ cho hợp đồng này.', { ok: 'Bỏ xác nhận' }).then(function (y) { if (y) go(); });
  };

  // ---------- Chuyển bước ----------
  window.v51cStep = function (el) {
    var c = byId(el.getAttribute('data-id')), a = ACTIONS.find(function (x) { return x.id === el.getAttribute('data-a'); });
    if (!c || !a) return;
    if (a.files && !list(c.accFiles).some(function (f) { return String(f.kind).indexOf(a.files) === 0; })) { notice(a.files === 'draft_' ? 'Đính kèm hợp đồng nháp / hoá đơn nháp trước khi gửi xác nhận.' : 'Đính kèm hợp đồng / hoá đơn chính thức trước.'); return; }
    var ask = a.note ? G.ask(a.id === 'recall' ? 'Lý do trả lại hồ sơ:' : 'Nội dung cần Kế toán sửa:', { title: a.label.replace(/^[^\wÀ-ỹ]+/, ''), input: '', ok: 'Gửi' }) : G.ask(a.text + ' cho ' + (c.code || '') + '?', { title: 'Chuyển bước hợp đồng', ok: a.label.replace(/[→✓]/g, '').trim() });
    ask.then(function (v) {
      if (v === null || v === false || v === undefined) return;
      var note = a.note ? String(v).trim() : '';
      if (a.note && !note) { notice('Nhập nội dung'); return; }
      if (server) return call('/api/contracts51/' + encodeURIComponent(c.id) + '/step', 'POST', { action: a.id, note: note }).then(function (r) { if (r) notice('Đã chuyển: ' + STEPS[SIDX[r.accStep]].label); });
      if (a.id === 'submit' && c.docsComplete !== true) { notice('Xác nhận “Hồ sơ đã hoàn thiện” trước'); return; }
      var from = stepOf(c); c.accStep = TO[a.id]; c.accStepAt = new Date().toISOString(); c.accStepBy = me();
      logLocal(c, 'accLog', a.text + (note ? ': ' + note : ''), { action: a.id, from: from, to: c.accStep, role: role() });
      save(); render(); notice('Đã chuyển: ' + STEPS[SIDX[c.accStep]].label);
    });
  };

  // ---------- Tệp ----------
  window.v51cUpload = function (input) {
    var c = byId(input.getAttribute('data-id')), f = input.files && input.files[0]; if (!c || !f) return;
    var kindEl = document.getElementById('v51c-kind-' + c.id), kind = kindEl ? kindEl.value : 'other';
    if (!server) { c.accFiles = list(c.accFiles).concat([{ id: uid('demo_'), name: f.name, size: f.size, at: new Date().toISOString(), by: me(), kind: kind, step: stepOf(c) }]); logLocal(c, 'accLog', 'Đính kèm ' + KINDS[kind] + ': ' + f.name + ' (bản xem thử chỉ lưu tên tệp)', { action: 'file' }); save(); render(); return; }
    if (f.size > 25 * 1024 * 1024) { notice('Tệp tối đa 25 MB'); return; }
    notice('Đang tải ' + f.name + '…');
    fetch('/api/contracts51/' + encodeURIComponent(c.id) + '/files?kind=' + encodeURIComponent(kind) + '&name=' + encodeURIComponent(f.name), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: f })
      .then(function (x) { return x.json(); }).then(function (d) { if (!d.ok) { notice(d.error || 'Không tải được tệp'); return; } applyReturned(d.contract); notice('Đã đính kèm ' + f.name); })
      .catch(function () { notice('Không tải được tệp'); });
  };
  window.v51cLink = function (btn) {
    var c = byId(btn.getAttribute('data-id')); if (!c) return;
    var inp = document.getElementById('v51c-link-' + c.id), url = inp ? inp.value.trim() : '';
    var kindEl = document.getElementById('v51c-kind-' + c.id), kind = kindEl ? kindEl.value : 'other';
    if (!/^https?:\/\/\S{4,}$/i.test(url)) { notice('Dán link bắt đầu bằng http:// hoặc https://'); return; }
    if (!server) { c.accFiles = list(c.accFiles).concat([{ id: uid('demo_'), name: url.replace(/^https?:\/\//i, '').slice(0, 60), link: url, at: new Date().toISOString(), by: me(), kind: kind, step: stepOf(c) }]); save(); render(); return; }
    call('/api/contracts51/' + encodeURIComponent(c.id) + '/links', 'POST', { url: url, kind: kind, name: '' });
  };
  window.v51cDelFile = function (el) {
    var c = byId(el.getAttribute('data-id')), fid = el.getAttribute('data-f'); if (!c) return;
    G.ask('Gỡ tệp này khỏi hợp đồng?', { ok: 'Gỡ', danger: true }).then(function (y) {
      if (!y) return;
      if (server) return call('/api/contracts51/' + encodeURIComponent(c.id) + '/files/' + encodeURIComponent(fid), 'DELETE');
      c.accFiles = list(c.accFiles).filter(function (x) { return x.id !== fid; }); logLocal(c, 'accLog', 'Gỡ tệp', { action: 'file' }); save(); render();
    });
  };

  // ---------- Phát sinh nghiệm thu thực tế (V5.3: số lượng, đơn giá, % VAT từng dòng; tổng hợp giá trị & công nợ) ----------
  // Cách tính khớp máy chủ (server/workflow.js contractMoney): dòng cũ V5.1 không có % VAT → VAT theo % VAT hợp đồng.
  // c.total = Tổng HĐ + phát sinh sau VAT → lịch thanh toán, công nợ, nhắc thu dùng chung con số này.
  var accSum = function (lines) { return list(lines).reduce(function (s, x) { return s + (x.kind === 'dec' ? -1 : 1) * Math.max(0, Math.round(+x.amount || 0)); }, 0); };
  function baseValue(c) { var acc = +c.acceptanceTotal || 0, gross = c.grossValue == null || c.grossValue === '' ? Math.max(0, (+c.value || 0) + (+c.discount || 0) - acc) : (+c.grossValue || 0); return Math.max(0, gross - Math.min(gross, +c.discount || 0)); }
  var vatPct = function (v) { return v === 'KCT' || v === '' || v == null ? 0 : (Number(v) || 0); };
  // V5.15: vatRate 'hd' = theo % VAT của hợp đồng (kể cả HĐ nhập VAT bằng số tiền → tỷ lệ thực) – giống dòng cũ không có % riêng
  var hasVat = function (x) { return x && x.vatRate !== undefined && x.vatRate !== null && x.vatRate !== '' && x.vatRate !== 'hd'; };
  var VATS = [0, 5, 8, 10];
  var qtyOf = function (x) { var q = Number(String(x == null ? '' : x).replace(',', '.')); return isFinite(q) && q > 0 ? Math.round(q * 100) / 100 : 0; };
  function lineCalc(c, x) { var a = Math.max(0, Math.round(+x.amount || 0)), r = hasVat(x) ? vatPct(x.vatRate) : vatPct(c.vatRate), v = Math.round(a * r / 100); return { a: a, r: r, v: v, t: a + v, legacy: !hasVat(x) }; }
  function moneyOf(c, lines) {
    var base = baseValue(c), net = 0, legacy = 0, own = 0;
    list(lines).forEach(function (x) { var s = x.kind === 'dec' ? -1 : 1, a = Math.max(0, Math.round(+x.amount || 0)); net += s * a; if (hasVat(x)) own += s * Math.round(a * vatPct(x.vatRate) / 100); else legacy += s * a; });
    var r = vatPct(c.vatRate), value = Math.max(0, base + net), vat = Math.round(Math.max(0, base + legacy) * r / 100) + own, baseVat = Math.round(base * r / 100);
    return { baseValue: base, baseVat: baseVat, accNet: net, accVat: vat - baseVat, value: value, vat: vat, total: value + vat };
  }
  function receiptSum(c, st) { return (state.receipts || []).filter(function (r) { return String(r.contractId) === String(c.id) && r.status === st; }).reduce(function (s, r) { return s + (+r.amount || 0); }, 0); }
  var signed = function (n) { return (n < 0 ? '−' : n > 0 ? '+' : '') + VND(Math.abs(n)); };
  function rowsFromDom(c) {
    var box = document.getElementById('v51c-acc-' + c.id); if (!box) return list(DRAFT[c.id] || c.acceptance);
    var old = list(DRAFT[c.id] || c.acceptance);
    return Array.prototype.map.call(box.querySelectorAll('.v51c-arow[data-i]'), function (r) {
      var g = function (k) { var e = r.querySelector('[data-k="' + k + '"]'); return e ? e.value : ''; };
      var prev = old[+r.getAttribute('data-i')] || {};
      // V5.18: "Khác…" = nhập VAT bằng SỐ TIỀN → vatFixed + % chính xác (tiền VAT ÷ thành tiền). Dòng cũ có % lẻ (vd nhập từ Lark) không sửa gì thì giữ nguyên %.
      var vs = g('vat'), amt = num(g('amount')), vf = num(g('vatx')), vatFixed, vatRate;
      if (vs === 'x') {
        if (hasVat(prev) && prev.vatFixed == null && Math.round(+prev.amount || 0) === amt && Math.round(amt * Number(prev.vatRate) / 100) === vf) vatRate = Number(prev.vatRate);
        else { vatFixed = vf; vatRate = amt > 0 ? vf * 100 / amt : 0; for (var kk = 0; kk < 6 && amt > 0 && Math.round(amt * vatRate / 100) !== vf; kk++) vatRate += (vf - Math.round(amt * vatRate / 100)) * 50 / amt; }
      } else vatRate = vs === '' || vs === 'hd' ? 'hd' : Number(vs);
      return { vatFixed: vatFixed, id: r.getAttribute('data-lid') || '', content: g('content').trim(), kind: g('kind') === 'dec' ? 'dec' : 'inc', qty: qtyOf(g('qty')) || 1, unit: prev.unit || '', unitPrice: num(g('unitPrice')), amount: num(g('amount')), vatRate: vatRate, vatOther: vs === 'x', date: g('date'), note: g('note').trim(), by: prev.by, at: prev.at, updatedBy: prev.updatedBy, updatedAt: prev.updatedAt };
    });
  }
  // Tổng hợp giá trị: HĐ gốc / phát sinh / tổng (trước VAT · VAT · sau VAT), đã thanh toán, còn lại
  function splitAcc(c, lines) {
    var r = vatPct(c.vatRate), o = { inc: { a: 0, v: 0, n: 0 }, dec: { a: 0, v: 0, n: 0 } };
    list(lines).forEach(function (x) { var k = x.kind === 'dec' ? o.dec : o.inc, a = Math.max(0, Math.round(+x.amount || 0)); k.a += a; k.v += Math.round(a * (hasVat(x) ? vatPct(x.vatRate) : r) / 100); k.n++; });
    return o;
  }
  function valueSummary(c, lines) {
    var m = moneyOf(c, lines), sp = splitAcc(c, lines), paid = receiptSum(c, 'Đã xác nhận'), pend = receiptSum(c, 'Chờ xác nhận'), left = Math.max(0, m.total - paid), pct = m.total > 0 ? Math.min(100, Math.round(paid / m.total * 100)) : 0;
    var tr = function (label, a, v, cls) { return '<tr class="' + (cls || '') + '"><th scope="row">' + label + '</th><td data-l="Trước VAT">' + (cls === 'acc' ? signed(a) : VND(a)) + '</td><td data-l="VAT">' + (cls === 'acc' ? signed(v) : VND(v)) + '</td><td data-l="Sau VAT">' + (cls === 'acc' ? signed(a + v) : VND(a + v)) + '</td></tr>'; };
    return '<div class="v53-sum"><div class="v53-sum-t"><table><thead><tr><th></th><th>Trước VAT</th><th>VAT</th><th>Sau VAT</th></tr></thead><tbody>' +
      tr('Giá trị HĐ gốc' + (c.vatRate != null && c.vatRate !== '' ? ' <small>VAT ' + E(G.contractHasManualVat && G.contractHasManualVat(c) ? 'tự nhập' : c.vatRate === 'KCT' ? 'KCT' : (Math.round(Number(c.vatRate) * 100) / 100).toLocaleString('vi-VN') + '%') + '</small>' : ''), m.baseValue, m.baseVat) +
      (sp.inc.n || !sp.dec.n ? tr('Phát sinh tăng <small>' + sp.inc.n + ' dòng</small>', sp.inc.a, sp.inc.v, 'acc') : '') +
      (sp.dec.n ? tr('Nghiệm thu thiếu (giảm trừ) <small>' + sp.dec.n + ' dòng</small>', -sp.dec.a, -sp.dec.v, 'acc') : '') +
      (sp.inc.n && sp.dec.n ? tr('Chênh lệch nghiệm thu', m.accNet, m.accVat, 'acc') : '') +
      tr('Tổng HĐ sau nghiệm thu', m.value, m.vat, 'tot') + '</tbody></table></div>' +
      '<div class="v53-sum-k"><div class="tot"><span>Tổng giá trị</span><b>' + VND(m.total) + '</b></div>' +
      '<div class="paid"><span>Đã thanh toán</span><b>' + VND(paid) + '</b>' + (pend ? '<small>+ ' + VND(pend) + ' chờ xác nhận</small>' : '<small>Phiếu thu đã xác nhận</small>') + '</div>' +
      '<div class="left"><span>Còn lại</span><b>' + VND(left) + '</b><i class="v53-bar"><em style="width:' + pct + '%"></em></i><small>' + pct + '% đã thu</small></div></div></div>';
  }
  function acceptance(c) {
    var ed = isPrep() && c.status !== 'Đã huỷ', lines = DRAFT[c.id] || list(c.acceptance), d = dealOf(c), dirty = !!DRAFT[c.id], cv = vatPct(c.vatRate);
    var manual = !!(G.contractHasManualVat && G.contractHasManualVat(c)), cvLabel = c.vatRate === 'KCT' ? 'KCT' : (Math.round(cv * 100) / 100).toLocaleString('vi-VN') + '%' + (manual ? ' thực' : ''), items = baseItems(c);
    var row = function (x, i) {
      var dis = ed ? '' : ' disabled', k = lineCalc(c, x), q = x.qty == null || x.qty === '' ? 1 : x.qty, up = x.unitPrice == null || x.unitPrice === '' ? (+x.amount || 0) : x.unitPrice;
      var cur = hasVat(x) ? Number(x.vatRate) : null, other = x.vatOther || x.vatFixed != null || (cur != null && VATS.indexOf(cur) < 0);
      var opts = '<option value="hd"' + (k.legacy ? ' selected' : '') + '>Theo % VAT HĐ (' + E(cvLabel) + ')</option>' + VATS.map(function (v) { return '<option value="' + v + '"' + (!other && cur === v ? ' selected' : '') + '>' + v + '%</option>'; }).join('') + '<option value="x"' + (other ? ' selected' : '') + '>Khác… (số tiền)</option>';
      var m = function (key, v, extra) { return '<input class="field" data-k="' + key + '" inputmode="numeric" value="' + ((+v || 0) ? Math.round(+v).toLocaleString('vi-VN') : '') + '" placeholder="0"' + dis + (extra || '') + '>'; };
      return '<div class="v51c-arow v53-arow' + (x.kind === 'dec' ? ' dec' : ' inc') + '" data-i="' + i + '" data-lid="' + E(x.id || '') + '">' +
        '<div class="v53-r1"><span class="v53-no">' + (i + 1) + '</span>' +
        '<label class="c">' + (x.kind === 'dec' ? 'Hạng mục nghiệm thu thiếu' : 'Nội dung phát sinh') + '<input class="field" data-k="content" value="' + E(x.content || '') + '" placeholder="' + (x.kind === 'dec' ? 'vd: Thiếu 1 phim 60s / 20 ảnh so với báo giá' : 'vd: Thêm 2 phim 60s theo biên bản') + '"' + dis + ' oninput="v51cAccLive(this)">' +
        (x.kind === 'dec' && ed && items.length ? '<select class="field v515-pick" onchange="v515AccPick(this)" data-id="' + E(c.id) + '" data-i="' + i + '"><option value="">↳ Lấy đơn giá & % VAT từ hạng mục báo giá…</option>' + items.map(function (it, j) { return '<option value="' + j + '">' + E(it.name) + ' · ' + VND(it.price) + (it.vat !== '' ? ' · VAT ' + E(it.vat) + (it.vat === 'KCT' ? '' : '%') : '') + '</option>'; }).join('') + '</select>' : '') + '</label>' +
        '<label class="k">Loại<select class="field" data-k="kind"' + dis + ' onchange="v51cAccLive(this);v515AccKind(this)"><option value="inc"' + (x.kind !== 'dec' ? ' selected' : '') + '>＋ Phát sinh tăng</option><option value="dec"' + (x.kind === 'dec' ? ' selected' : '') + '>－ Nghiệm thu thiếu</option></select></label>' +
        '<label class="d">Ngày<input class="field" type="date" data-k="date" value="' + E(x.date || '') + '"' + dis + ' oninput="v51cAccLive(this)"></label>' +
        (ed ? '<button type="button" class="ghost g32-x v53-del" title="Xoá dòng" aria-label="Xoá dòng" onclick="v51cAccDel(this)"' + dataId(c) + ' data-i="' + i + '">' + (G.icon ? G.icon('trash') : '×') + '</button>' : '') + '</div>' +
        '<div class="v53-r2">' +
        '<label class="q">Số lượng<input class="field" data-k="qty" type="number" min="0.01" step="0.01" inputmode="decimal" value="' + E(q) + '"' + dis + ' oninput="v51cAccLive(this)"></label>' +
        '<label class="u">Đơn giá<span class="v53-in">' + m('unitPrice', up, ' oninput="g32Money(this);v51cAccLive(this)"') + '</span></label>' +
        '<label class="a">Thành tiền (trước VAT)<span class="v53-in">' + m('amount', x.amount, ' oninput="g32Money(this);v51cAccLive(this)"') + '</span></label>' +
        '<label class="v">VAT<span class="v53-vat"><select class="field" data-k="vat"' + dis + ' onchange="v51cAccLive(this)">' + opts + '</select>' +
        '<input class="field v53-vatx v518-vatx" data-k="vatx" inputmode="numeric" title="Số tiền VAT của dòng này (đồng)" value="' + (other ? (x.vatFixed != null ? Math.round(+x.vatFixed || 0) : k.v).toLocaleString('vi-VN') : '') + '" placeholder="Tiền VAT (đ)"' + (other ? '' : ' hidden') + dis + ' oninput="g32Money(this);v51cAccLive(this)"></span></label>' +
        '<div class="o"><span>Tiền VAT</span><b data-o="vat">' + (x.kind === 'dec' && k.v ? '−' : '') + VND(k.v) + '</b></div>' +
        '<div class="o t"><span>Sau VAT</span><b data-o="tot">' + (x.kind === 'dec' ? '−' : '+') + VND(k.t) + '</b></div></div>' +
        '<div class="v53-r3"><label class="n">Ghi chú<input class="field" data-k="note" value="' + E(x.note || '') + '" placeholder="Biên bản, lý do…"' + dis + ' oninput="v51cAccLive(this)"></label>' +
        (x.by ? '<small class="m">' + E(x.updatedBy ? 'Sửa: ' + x.updatedBy + ' · ' + fmtTime(x.updatedAt) : 'Ghi: ' + x.by + ' · ' + fmtTime(x.at)) + (k.legacy ? ' · VAT theo % của hợp đồng' : '') + '</small>' : '') + '</div></div>';
    };
    var logs = list(c.acceptanceLog);
    return '<section class="v51c-acc v53-acc" id="v51c-acc-' + E(c.id) + '"><div class="between"><h3 class="g32-h3" style="margin:0">Giá trị hợp đồng & phát sinh nghiệm thu</h3>' +
      (ed ? '<div class="g32-actions"><button type="button" class="ghost" onclick="v51cAccAdd(this)"' + dataId(c) + ' data-kind="inc">＋ Phát sinh tăng</button><button type="button" class="ghost v515-dec" onclick="v51cAccAdd(this)"' + dataId(c) + ' data-kind="dec">－ Nghiệm thu thiếu</button><button type="button" class="btn" onclick="v51cAccSave(this)"' + dataId(c) + '>Lưu</button></div>' : '') + '</div>' +
      '<div id="v51c-accsum-' + E(c.id) + '">' + valueSummary(c, lines) + '</div>' +
      (dirty ? '<p class="v51c-warn">Có thay đổi chưa lưu – bấm “Lưu phát sinh”.</p>' : '') +
      (lines.length ? '<div class="v51c-arows">' + lines.map(row).join('') + '</div>' : '<p class="v51c-muted">Chưa có phát sinh / nghiệm thu thiếu. ' + (ed ? 'Bấm ＋ Phát sinh tăng (làm thêm ngoài báo giá) hoặc － Nghiệm thu thiếu (bàn giao ít hơn hợp đồng) để ghi số lượng, đơn giá, % VAT theo biên bản nghiệm thu.' : '') + '</p>') +
      (list(lines).some(function (x) { return x.kind === 'dec'; }) || ed ? '<details class="v515-how"><summary>Nghiệm thu thiếu – trừ tiền & VAT thế nào?</summary><ol>' +
        '<li><b>Tiền giảm trước VAT</b> = số lượng thiếu × đơn giá của hạng mục trong báo giá / hợp đồng (hoặc nhập thẳng thành tiền).</li>' +
        '<li><b>VAT giảm</b> = tiền giảm × <b>đúng % VAT của hạng mục gốc</b> – mặc định “Theo % VAT HĐ” (' + E(cvLabel) + ')' + (manual ? '; hợp đồng này nhập VAT bằng số tiền nên dùng tỷ lệ thực = tiền VAT ÷ giá trị trước VAT, phần VAT giảm tương ứng đúng tỷ lệ đó' : '') + '. Hạng mục chịu % khác (hoặc KCT) thì chọn đúng % của hạng mục đó – không lấy % VAT chung.</li>' +
        '<li>Chọn <b>“Khác…”</b> để <b>nhập thẳng số tiền VAT</b> của dòng (ví dụ lấy đúng số trên hoá đơn điều chỉnh) – CRM dùng đúng số tiền đó, không tính lại theo %.</li>' +
        '<li>Làm tròn từng dòng đến đồng. Tổng giảm sau VAT = tiền giảm + VAT giảm.</li>' +
        '<li>Tổng giảm trừ vào <b>đợt thanh toán chưa thu cuối cùng</b> (thường là đợt nghiệm thu); đợt đã có phiếu thu giữ nguyên. Không được giảm làm tổng HĐ thấp hơn số tiền đã thu, hoặc vượt giá trị HĐ gốc.</li>' +
        '<li>Doanh số, KPI, hoa hồng của Sales tính theo giá trị trước VAT sau khi trừ.</li>' +
        '<li>Đợt bị giảm <b>chưa xuất hoá đơn</b>: Kế toán xuất hoá đơn theo số tiền mới. <b>Đã xuất hoá đơn</b>: Kế toán lập hoá đơn điều chỉnh giảm (cả tiền hàng và thuế GTGT) theo quy định hoá đơn điện tử, ghi rõ theo biên bản nghiệm thu.</li></ol></details>' : '') +
      '<p class="legend">Phát sinh / nghiệm thu thiếu trước VAT tự cộng / trừ vào giá trị Cơ hội' + (d ? ' <b>' + E(d.quote || d.name || '') + '</b>' : '') + ' (giữ nguyên giá báo giá gốc) → doanh số, KPI và hoa hồng của Sales tính theo giá trị sau phát sinh. Tổng sau VAT dùng cho lịch thanh toán, công nợ và nhắc thu: giữ các đợt đã lập phiếu thu, phần chênh lệch dồn vào đợt chưa thu cuối.</p>' +
      (logs.length ? '<details class="v51c-log"><summary>Lịch sử phát sinh (' + logs.length + ')</summary><ul>' + logs.slice().reverse().map(function (x) { return '<li class="t-acc"><small>' + fmtTime(x.at) + ' · ' + E(x.by || '') + '</small><span>' + E(x.text) + '</span></li>'; }).join('') + '</ul></details>' : '') + '</section>';
  }
  function repaintAcc(c) { var el = document.getElementById('v51c-acc-' + c.id); if (el) el.outerHTML = acceptance(c); }
  window.v51cAccLive = function (el) {
    var sec = el.closest('.v51c-acc'), id = sec && sec.id.replace('v51c-acc-', ''), c = byId(id); if (!c) return;
    var row = el.closest('.v51c-arow'), k = el.getAttribute('data-k');
    if (row) {
      var f = function (n) { return row.querySelector('[data-k="' + n + '"]'); }, q = qtyOf(f('qty').value) || 1;
      if (k === 'qty' || k === 'unitPrice') { var a = Math.round(q * num(f('unitPrice').value)); f('amount').value = a ? a.toLocaleString('vi-VN') : ''; }
      if (k === 'amount') { var u = Math.round(num(f('amount').value) / q); f('unitPrice').value = u ? u.toLocaleString('vi-VN') : ''; }
      if (k === 'vat') { var vx = f('vatx'); vx.hidden = el.value !== 'x'; if (el.value === 'x') { var px = (DRAFT[c.id] || list(c.acceptance))[+row.getAttribute('data-i')]; if (!vx.value && px) { var pv0 = lineCalc(c, Object.assign({}, px, { amount: num(f('amount').value) })).v; vx.value = pv0 ? pv0.toLocaleString('vi-VN') : ''; } vx.focus(); vx.select(); } }
      if (k === 'kind') { row.classList.toggle('dec', el.value === 'dec'); row.classList.toggle('inc', el.value !== 'dec'); }
    }
    DRAFT[c.id] = rowsFromDom(c);
    if (row) { var x = DRAFT[c.id][+row.getAttribute('data-i')], lc = lineCalc(c, x), dec = x.kind === 'dec'; row.querySelector('[data-o="vat"]').textContent = (dec && lc.v ? '−' : '') + VND(lc.v); row.querySelector('[data-o="tot"]').textContent = (dec ? '−' : '+') + VND(lc.t); }
    var s = document.getElementById('v51c-accsum-' + c.id); if (s) s.innerHTML = valueSummary(c, DRAFT[c.id]);
  };
  // V5.15: hạng mục gốc để lấy đơn giá & % VAT khi ghi nghiệm thu thiếu (dịch vụ của Cơ hội / bản nháp báo giá gắn cơ hội)
  function baseItems(c) {
    var d = dealOf(c), out = [];
    if (d && G.q55 && G.q55.detailsFor) { try { (G.q55.detailsFor(d).items || []).forEach(function (it) { if (it && Number(it.price) > 0) out.push({ name: it.name || it.group || 'Hạng mục', price: Math.round(+it.price), qty: +it.qty || 1, vat: it.vat == null ? '' : String(it.vat) }); }); } catch (e) {} }
    if (!out.length && d) list(d.serviceItems).forEach(function (s) { if (s && +s.amount > 0) out.push({ name: s.service || 'Dịch vụ', price: Math.round(+s.amount), qty: 1, vat: s.vat == null ? '' : String(s.vat) }); });
    return out.slice(0, 60);
  }
  window.v515AccKind = function (el) { var sec = el.closest('.v51c-acc'), c = sec && byId(sec.id.replace('v51c-acc-', '')); if (c) repaintAcc(c); };
  window.v515AccPick = function (el) {
    var c = byId(el.getAttribute('data-id')), it = c && baseItems(c)[+el.value]; if (!it) return;
    var rows = rowsFromDom(c), x = rows[+el.getAttribute('data-i')]; if (!x) return;
    x.content = x.content || 'Thiếu: ' + it.name; x.unitPrice = it.price; x.amount = Math.round(it.price * (x.qty || 1));
    x.vatRate = it.vat === 'KCT' ? 0 : it.vat === '' ? 'hd' : Number(it.vat); x.vatOther = false; x.vatFixed = undefined;
    DRAFT[c.id] = rows; repaintAcc(c);
  };
  window.v51cAccAdd = function (el) { var c = byId(el.getAttribute('data-id')); if (!c) return; var kind = el.getAttribute('data-kind') === 'dec' ? 'dec' : 'inc'; DRAFT[c.id] = rowsFromDom(c).concat([{ content: '', kind: kind, qty: 1, unitPrice: 0, amount: 0, vatRate: 'hd', date: today(), note: '' }]); repaintAcc(c); var rows = document.querySelectorAll('#v51c-acc-' + CSS.escape(String(c.id)) + ' .v51c-arow input[data-k="content"]'); if (rows.length) rows[rows.length - 1].focus(); };
  window.v51cAccDel = function (el) { var c = byId(el.getAttribute('data-id')); if (!c) return; var rows = rowsFromDom(c); rows.splice(+el.getAttribute('data-i'), 1); DRAFT[c.id] = rows; repaintAcc(c); };
  function rebalance(sched, oldTotal, newTotal, coveredAmt) {
    var s = list(sched).map(function (x) { return Object.assign({}, x); }); if (!s.length || !(newTotal > 0)) return s;
    var amts = s.map(function (x) { return Math.round(oldTotal * (+x.percent || 0) / 100); }), paid = Math.max(0, coveredAmt);
    var cov = amts.map(function (a) { var v = Math.min(a, paid); paid -= v; return v; }), delta = Math.round(newTotal - amts.reduce(function (a, b) { return a + b; }, 0)), i;
    if (delta > 0) { for (i = s.length - 1; i >= 0; i--) if (cov[i] < amts[i]) { amts[i] += delta; delta = 0; break; } }
    else if (delta < 0) { for (i = s.length - 1; i >= 0 && delta < 0; i--) { var t = Math.min(Math.max(0, amts[i] - cov[i]), -delta); amts[i] -= t; delta += t; } }
    if (delta > 0) { s.push({ id: Date.now(), label: 'Phát sinh nghiệm thu', percent: 0, due: '', condition: 'Theo biên bản nghiệm thu thực tế' }); amts.push(delta); delta = 0; }
    if (delta < 0) return null;
    var acc = 0; s.forEach(function (x, j) { if (j < s.length - 1) { x.percent = Math.round(amts[j] / newTotal * 1e10) / 1e8; acc += x.percent; } else x.percent = Math.round((100 - acc) * 1e8) / 1e8; });
    return s;
  }
  window.v51cAccSave = function (el) {
    var c = byId(el.getAttribute('data-id')); if (!c) return;
    var rows = rowsFromDom(c);
    for (var i = 0; i < rows.length; i++) {
      if (!rows[i].content) { notice('Dòng ' + (i + 1) + ': nhập ' + (rows[i].kind === 'dec' ? 'hạng mục nghiệm thu thiếu' : 'nội dung phát sinh')); return; }
      if (!(rows[i].amount > 0)) { notice('Dòng ' + (i + 1) + ': nhập đơn giá hoặc thành tiền'); return; }
      var pv = list(c.acceptance).filter(function (b) { return b.id && b.id === rows[i].id; })[0];
      if (rows[i].vatFixed != null && !(rows[i].vatFixed >= 0 && rows[i].vatFixed <= rows[i].amount)) { notice('Dòng ' + (i + 1) + ': tiền VAT phải từ 0 đến thành tiền trước VAT'); return; }
      if (rows[i].vatOther && !(rows[i].vatRate >= 0 && rows[i].vatRate <= 100) && !(pv && hasVat(pv) && Number(pv.vatRate) === rows[i].vatRate)) { notice('Dòng ' + (i + 1) + ': % VAT từ 0 đến 100'); return; }
    }
    var out = rows.map(function (x) { return { id: x.id, content: x.content, kind: x.kind, qty: x.qty, unitPrice: x.unitPrice, amount: x.amount, vatRate: x.vatRate, vatFixed: x.vatFixed == null ? undefined : x.vatFixed, date: x.date, note: x.note }; });
    if (server) return call('/api/contracts51/' + encodeURIComponent(c.id) + '/acceptance', 'PUT', { lines: out }).then(function (r) { if (r) { delete DRAFT[c.id]; notice('Đã lưu phát sinh · tổng HĐ + phát sinh ' + VND(r.total) + ' sau VAT'); } });
    // bản offline: tính tại trình duyệt như máy chủ
    var before = list(c.acceptance);
    var lines = out.map(function (x) {
      var p = before.find(function (b) { return b.id && b.id === x.id; }), o = { id: x.id || uid('ps_'), content: x.content, kind: x.kind, qty: x.qty, unit: (p && p.unit) || '', unitPrice: x.unitPrice || Math.round(x.amount / (x.qty || 1)), amount: x.amount, date: x.date, note: x.note, by: p ? p.by : me(), at: p ? p.at : new Date().toISOString() };
      var vr = x.vatRate === 'hd' ? '' : x.vatRate === '' ? (p && hasVat(p) ? p.vatRate : '') : x.vatRate;
      if (x.vatFixed != null) { o.vatFixed = x.vatFixed; o.vatRate = Number(vr); o.vatAmount = x.vatFixed; o.totalAmount = o.amount + o.vatAmount; }
      else if (vr !== '' && vr != null) { o.vatRate = p && hasVat(p) && Math.abs(Number(vr) - Number(p.vatRate)) < 0.005 ? Number(p.vatRate) : Math.round(Number(vr) * 100) / 100; o.vatAmount = Math.round(o.amount * o.vatRate / 100); o.totalAmount = o.amount + o.vatAmount; }
      if (p && JSON.stringify([p.content, p.kind, p.amount, p.qty || 1, hasVat(p) ? p.vatRate : null, p.date, p.note]) !== JSON.stringify([o.content, o.kind, o.amount, o.qty, hasVat(o) ? o.vatRate : null, o.date, o.note])) { o.updatedBy = me(); o.updatedAt = new Date().toISOString(); }
      else if (p && p.updatedBy) { o.updatedBy = p.updatedBy; o.updatedAt = p.updatedAt; }
      return o;
    });
    var oldAcc = +c.acceptanceTotal || 0, newAcc = accSum(lines), oldTotal = +c.total || 0;
    if (c.grossValue == null || c.grossValue === '') c.grossValue = Math.max(0, (+c.value || 0) + (+c.discount || 0) - oldAcc);
    var mo = moneyOf(c, lines);
    if (baseValue(c) + newAcc < 0) { notice('Tổng phần giảm lớn hơn giá trị hợp đồng.'); return; }
    var got = receiptSum(c, 'Đã xác nhận'); if (mo.total + 1 < got) { notice('Tổng sau phát sinh (' + VND(mo.total) + ') nhỏ hơn số tiền đã thu (' + VND(got) + ').'); return; }
    var paid = (state.receipts || []).filter(function (r) { return String(r.contractId) === String(c.id) && r.status !== 'Đã huỷ'; }).reduce(function (s, r) { return s + (+r.amount || 0); }, 0);
    var sched = rebalance(c.schedule, oldTotal, mo.total, paid); if (!sched) { notice('Phần giảm vượt quá số tiền các đợt chưa thu.'); return; }
    c.acceptance = lines; c.acceptanceTotal = newAcc; c.value = mo.value; c.vatAmount = mo.vat; c.total = mo.total; c.schedule = sched;
    logLocal(c, 'acceptanceLog', 'Cập nhật ' + lines.length + ' dòng · phát sinh ' + signed(newAcc) + ' trước VAT, ' + signed(mo.accNet + mo.accVat) + ' sau VAT', { total: newAcc, before: oldAcc });
    var d = dealOf(c); if (d) { var adj = (state.contracts || []).filter(function (x) { return String(x.dealId) === String(d.id) && x.status !== 'Đã huỷ'; }).reduce(function (s, x) { return s + (+x.acceptanceTotal || 0); }, 0); d.acceptanceAdjust = adj; d.priceAfterAcceptance = Math.max(0, (+d.price || 0) + adj); }
    delete DRAFT[c.id]; save(); render(); notice('Đã lưu phát sinh · tổng HĐ + phát sinh ' + VND(mo.total) + ' sau VAT');
  };
  // danh sách hợp đồng (gọn): phát sinh & còn lại
  function listMoney(c) {
    var n = list(c.acceptance).length; if (!n && !(+c.acceptanceTotal)) return '';
    var m = moneyOf(c, c.acceptance);
    return '<small class="v53-lm">gồm PS ' + signed(m.accNet + m.accVat) + '</small>';
  }

  // ---------- % hoa hồng (Sales Director điền; Kế toán / Sales xem) ----------
  var SRC = { director: 'Sales Director chốt', policy: 'Theo chính sách hoa hồng', deal: 'Từ Cơ hội' };
  function commission(c) {
    if (COM_HIDDEN.indexOf(role()) >= 0) return '';
    var ed = COM_EDIT.indexOf(role()) >= 0 && c.status !== 'Đã huỷ', has = c.commissionRate != null && c.commissionRate !== '';
    var logs = list(c.commissionLog);
    return '<div class="v51c-com"><div class="v51c-cardhead"><b>% hoa hồng hợp đồng</b>' + (c.commissionRateSource ? '<span class="v51c-pill src-' + E(c.commissionRateSource) + '">' + E(SRC[c.commissionRateSource] || c.commissionRateSource) + '</span>' : '') + '</div>' +
      (ed ? '<div class="v51c-row v51c-comed"><label>% Sales<input class="field g32-sm" id="v51c-rate-' + E(c.id) + '" type="number" min="0" max="100" step="0.1" value="' + E(has ? c.commissionRate : '') + '" placeholder="theo chính sách"></label>' +
        '<label>% Marketing riêng<input class="field g32-sm" id="v51c-mrate-' + E(c.id) + '" type="number" min="0" max="100" step="0.1" value="' + E(c.mktRate == null ? '' : c.mktRate) + '" placeholder="theo cấu hình MKT"></label>' +
        '<button type="button" class="btn" onclick="v51cCom(this,false)"' + dataId(c) + '>Lưu %</button><button type="button" class="ghost" onclick="v51cCom(this,true)"' + dataId(c) + '>Theo chính sách</button></div>' +
        '<p class="legend">Để trống % Sales rồi bấm “Theo chính sách” để hệ thống tự lấy theo Chính sách hoa hồng (bậc KPI × loại job). % do Sales Director chốt được dùng thay cho bậc KPI khi tính hoa hồng.</p>'
        : '<p class="v51c-muted">% Sales: <b>' + (has ? E(c.commissionRate) + '%' : 'theo chính sách') + '</b>' + (c.mktRate != null && c.mktRate !== '' ? ' · % Marketing riêng: <b>' + E(c.mktRate) + '%</b>' : '') + (c.commissionRateSource !== 'director' ? ' · tỷ lệ thực tế theo bậc KPI tháng ghi nhận doanh số' : '') + '. Chỉ Sales Director chỉnh %.</p>') +
      (logs.length ? '<details class="v51c-log"><summary>Lịch sử chỉnh % (' + logs.length + ')</summary><ul>' + logs.slice().reverse().map(function (x) { return '<li class="t-com"><small>' + fmtTime(x.at) + ' · ' + E(x.by || '') + '</small><span>' + E(x.text) + '</span></li>'; }).join('') + '</ul></details>' : '') + '</div>';
  }
  window.v51cCom = function (el, reset) {
    var c = byId(el.getAttribute('data-id')); if (!c) return;
    var r = document.getElementById('v51c-rate-' + c.id), m = document.getElementById('v51c-mrate-' + c.id);
    var body = { commissionRate: reset ? '' : (r && r.value !== '' ? Number(r.value) : ''), mktRate: m && m.value !== '' ? Number(m.value) : '' };
    if (!reset && body.commissionRate !== '' && (body.commissionRate < 0 || body.commissionRate > 100)) { notice('% hoa hồng từ 0 đến 100'); return; }
    if (server) return call('/api/contracts51/' + encodeURIComponent(c.id) + '/commission', 'POST', body).then(function (x) { if (x) notice('Đã lưu % hoa hồng ' + (x.commissionRate != null ? x.commissionRate + '%' : '')); });
    if (body.commissionRate === '') { c.commissionRateSource = 'policy'; } else { c.commissionRate = body.commissionRate; c.commissionRateSource = 'director'; }
    if (body.mktRate === '') delete c.mktRate; else c.mktRate = body.mktRate;
    logLocal(c, 'commissionLog', '% Sales ' + (c.commissionRateSource === 'director' ? c.commissionRate + '%' : 'theo chính sách') + (c.mktRate != null ? ' · % MKT ' + c.mktRate + '%' : ''));
    save(); render(); notice('Đã lưu % hoa hồng');
  };

  // ---------- Danh sách ----------
  function listBadge(c) {
    var st = stepOf(c), i = SIDX[st];
    if (c.status === 'Đã huỷ') return '<span class="v51c-pill x">—</span>';
    return '<span class="v51c-pill v51c-s' + i + '">' + E(STEPS[i].label) + '</span>' + (c.docsComplete === true ? '<span class="v51c-mini ok" title="Hồ sơ đã hoàn thiện – đang nhắc Sales thu công nợ">✓ Hồ sơ</span>' : '');
  }
  function quoteMini(c) { var l = quoteLink(c); return l ? ' · <a class="v51c-qlink" href="' + E(l) + '" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Báo giá ↗</a>' : ''; }
  function match(c) { return !filter.step || (filter.step === 'docs' ? c.docsComplete !== true && c.status !== 'Đã huỷ' : stepOf(c) === filter.step); }
  window.v51cFilter = function (v) { filter.step = filter.step === v ? '' : v; render(); };
  window.v51cSaveCfg = function () {
    var el = document.getElementById('v51c-days'), n = Math.round(Number(el && el.value));
    if (!(n >= 0 && n <= 30)) { notice('Số ngày từ 0 đến 30'); return; }
    if (!server) { cfg.remindDays = n; notice('Đã lưu (bản xem thử)'); return; }
    G.api('/api/contracts51/config', { method: 'POST', body: { remindDays: n } }).then(function (r) { if (!r.ok) { notice((r.data && r.data.error) || 'Không lưu được'); return; } cfg.remindDays = r.data.reminders.remindDays; notice('Nhắc Sales thu công nợ trước ' + cfg.remindDays + ' ngày'); });
  };
  function listBar() {
    // V5.9.1: chip luồng hồ sơ / kế toán & "x hợp đồng chờ anh/chị xử lý" theo BỘ LỌC THỜI GIAN của trang (G.contractPeriod – modul revenue)
    var CP = G.contractPeriod;
    var cs = (state.contracts || []).filter(function (c) { return c.status !== 'Đã huỷ' && (!CP || CP.match(c)); });
    var cnt = {}; cs.forEach(function (c) { var s = stepOf(c); cnt[s] = (cnt[s] || 0) + 1; });
    var noDocs = cs.filter(function (c) { return c.docsComplete !== true; }).length;
    var mineTurn = cs.filter(function (c) { return ACTIONS.some(function (a) { return canDo(a, c); }); }).length;
    var chip = function (v, label, n, cls) { return '<button type="button" class="v51c-fchip ' + (cls || '') + (filter.step === v ? ' on' : '') + '" onclick="v51cFilter(\'' + v + '\')">' + E(label) + ' <b>' + (n || 0) + '</b></button>'; };
    var canCfg = ['admin', 'sales_director'].indexOf(role()) >= 0;
    return '<div class="v51c-bar" id="v51c-bar"><div class="v51c-fchips">' + STEPS.map(function (s, i) { return chip(s.id, s.label, cnt[s.id], 'v51c-s' + i); }).join('') + chip('docs', 'Chưa hoàn thiện hồ sơ', noDocs, 'warn') + '</div>' +
      '<div class="v51c-barinfo">' + (mineTurn ? '<span class="v51c-turn">● ' + mineTurn + ' hợp đồng chờ anh/chị xử lý</span>' : '') +
      (canCfg ? '<label class="v51c-cfg">Nhắc Sales thu công nợ trước <input class="field g32-sm" id="v51c-days" type="number" min="0" max="30" value="' + E(cfg.remindDays) + '"> ngày <button type="button" class="ghost" onclick="v51cSaveCfg()">Lưu</button></label>' : '<span class="v51c-muted">Nhắc Sales thu công nợ trước ' + E(cfg.remindDays) + ' ngày khi hồ sơ đã hoàn thiện.</span>') + '</div></div>';
  }

  G.contractV51 = {
    flow: flow, acceptance: acceptance, commission: commission, listBadge: listBadge, listMoney: listMoney, valueSummary: function (c) { return valueSummary(c, list(c.acceptance)); }, quoteMini: quoteMini, match: match,
    filterOn: function () { return !!filter.step; }, clearFilter: function () { filter.step = ''; }, // V5.22
    hideCommission: function () { return COM_HIDDEN.indexOf(role()) >= 0; }, stepOf: stepOf,
    steps: STEPS.map(function (s) { return [s.id, s.label]; }) // V5.19: bộ lọc nhiều điều kiện
  };

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    // điện thoại: thanh bước cuộn ngang → đưa bước hiện tại vào giữa
    document.querySelectorAll('.v51c-steps').forEach(function (ol) { var li = ol.querySelector('li.cur'); if (li && ol.scrollWidth > ol.clientWidth) ol.scrollLeft = Math.max(0, li.offsetLeft - ol.offsetLeft - (ol.clientWidth - li.clientWidth) / 2); });
    if (typeof page === 'undefined' || page !== 'contracts') return;
    var main = document.querySelector('main .content'); if (!main || document.getElementById('v51c-bar')) return;
    var cards = main.querySelector('.cards'); if (!cards) return;
    var wrap = document.createElement('div'); wrap.innerHTML = listBar();
    cards.parentNode.insertBefore(wrap.firstChild, cards.nextSibling);
  });

  // ---------- Trợ lý AI: nhắc Sales các đợt sắp / đúng hạn thu (hợp đồng đã hoàn thiện hồ sơ) ----------
  if (typeof window.v2TaskListForAssistant === 'function') {
    var baseList = window.v2TaskListForAssistant;
    window.v2TaskListForAssistant = function () {
      var arr = baseList.apply(this, arguments) || [];
      try {
        var t = today(), lim = new Date(Date.parse(t + 'T00:00:00Z') + (cfg.remindDays || 0) * 864e5).toISOString().slice(0, 10);
        (state.contracts || []).forEach(function (c) {
          if (c.docsComplete !== true || c.status === 'Đã huỷ' || !isMySales(c)) return;
          var paid = (state.receipts || []).filter(function (r) { return String(r.contractId) === String(c.id) && r.status !== 'Đã huỷ'; }).reduce(function (s, r) { return s + (+r.amount || 0); }, 0);
          list(c.schedule).forEach(function (s) {
            var amt = Math.round((+c.total || 0) * (+s.percent || 0) / 100), cov = Math.min(amt, Math.max(0, paid)); paid -= cov;
            var due = String(s.due || '').slice(0, 10);
            if (!due || cov >= amt - 1 || due < t || due > lim) return;
            arr.push({ text: (due === t ? 'Hôm nay đến hạn thu ' : 'Sắp đến hạn thu ') + VND(amt - cov) + ' · ' + (c.code || '') + ' (' + (c.customer || '') + ') – ' + (s.label || 'đợt thanh toán') + ', hạn ' + fmtDate(due), due: due + 'T09:00' });
          });
        });
        // bước hợp đồng đang chờ chính mình (Kế toán / Sales / Admin hồ sơ)
        (state.contracts || []).forEach(function (c) {
          var a = ACTIONS.find(function (x) { return x.cls !== 'back' && canDo(x, c); });
          if (a && !(a.id === 'submit' && c.docsComplete !== true)) arr.push({ text: 'Hợp đồng ' + (c.code || '') + ': ' + STEPS[SIDX[stepOf(c)]].label + ' – ' + a.label.replace(/[→✓]/g, '').trim(), due: t + 'T08:30' });
        });
      } catch (e) {}
      return arr;
    };
  }
})();

/* Goku CRM V5.10.1 · Phiếu thu trỏ tới hợp đồng không còn tồn tại ("mồ côi").
   Chỉ 1 phiếu như vậy cũng làm mọi lần lưu / xác nhận phiếu thu báo "Phiếu thu phải liên kết với hợp đồng tồn tại".
   Trang Phiếu thu / Hợp đồng hiện khung cảnh báo cho Admin, Admin hồ sơ, Kế toán, BOD; Admin / Admin hồ sơ gắn lại đúng HĐ hoặc xoá phiếu chờ xác nhận. */
(function () {
  'use strict';
  var G = window.GOKU; if (!G || G.mode !== 'server') return;
  var U = G.user || {}, E = G.esc;
  if (['admin', 'project_admin', 'accountant', 'bod'].indexOf(U.role) < 0) return;
  var O = { data: null, at: 0, loading: false, busy: false };
  var VND = function (n) { return (Math.round(+n || 0)).toLocaleString('vi-VN') + ' đ'; };
  function load(force) {
    if (O.loading || (!force && O.data && Date.now() - O.at < 60000)) return;
    O.loading = true;
    G.api('/api/receipts510/orphans').then(function (r) { O.loading = false; O.at = Date.now(); if (r.status === 404) { O.data = { count: 0, rows: [] }; return; } if (r.ok) { O.data = r.data; paint(); } }).catch(function () { O.loading = false; });
  }
  function card() {
    var d = O.data; if (!d || !d.count) return '';
    var all = (state.contracts || []).filter(function (c) { return c.status !== 'Đã huỷ'; });
    return '<div class="card g510-orph" id="g510-orph" style="border:1px solid #f5d28a;background:#fffaf0;margin:0 0 14px"><b style="color:#9a5b00">⚠ ' + d.count + ' phiếu thu lịch sử đang mất liên kết hợp đồng</b>' +
      '<p class="g32-muted" style="margin:4px 0 10px">Các phiếu này <b>không chặn</b> việc lưu / xác nhận phiếu thu khác. Khi cần sửa hoặc gửi xác nhận, phiếu phải được gắn với hợp đồng còn tồn tại. ' + (d.canFix ? 'Phiếu chờ xác nhận: gắn lại đúng hợp đồng hoặc xoá nếu lập nhầm. Phiếu đã xác nhận / đã huỷ: chỉ xem, điều chỉnh bằng chứng từ.' : 'Nhờ Admin hồ sơ gắn lại vào đúng hợp đồng.') + '</p>' +
      '<div class="tblwrap"><table class="tbl g32-tbl"><thead><tr><th>Phiếu thu</th><th>Trạng thái</th><th class="r">Số tiền</th><th>Người nộp / ghi chú</th>' + (d.canFix ? '<th>Gắn vào hợp đồng</th><th></th>' : '<th>Gợi ý</th>') + '</tr></thead><tbody>' +
      d.rows.map(function (r) {
        var sg = r.suggestions || [], ids = {}; sg.forEach(function (s) { ids[String(s.id)] = 1; });
        var opts = sg.map(function (s) { return '<option value="' + E(s.id) + '">★ ' + E(s.code) + (s.quote ? ' · ' + E(s.quote) : '') + ' · ' + E(s.customer) + ' (' + E(s.why.join(', ')) + ')</option>'; }).join('') +
          '<option value="" disabled>──────────</option>' + all.filter(function (c) { return !ids[String(c.id)]; }).map(function (c) { return '<option value="' + E(c.id) + '">' + E(c.code) + (c.quote ? ' · ' + E(c.quote) : '') + ' · ' + E(c.customer || '') + '</option>'; }).join('');
        return '<tr><td><b>' + E(r.code || r.id) + '</b><div class="legend">' + E(r.date || '') + '</div></td><td>' + E(r.status) + '</td><td class="r">' + VND(r.amount) + '</td><td>' + E(r.payer || '') + (r.note ? '<div class="legend">' + E(r.note) + '</div>' : '') + '</td>' +
          (d.canFix ? (r.status !== 'Chờ xác nhận' ? '<td colspan="2" class="g32-muted">Chỉ xem – ' + E(r.status) + (sg[0] ? ' · có thể thuộc ' + E(sg[0].code) : '') + '</td>' : '<td><select class="field g32-sm" id="g510o_' + E(r.id) + '" style="max-width:340px">' + (sg.length ? '' : '<option value="">— Chọn hợp đồng —</option>') + opts + '</select></td><td style="white-space:nowrap"><button class="btn g32-sm" ' + (O.busy ? 'disabled ' : '') + 'onclick="g510OrphLink(\'' + E(r.id) + '\')">Gắn</button> <button class="ghost danger g32-sm" ' + (O.busy ? 'disabled ' : '') + 'onclick="g510OrphDel(\'' + E(r.id) + '\',\'' + E(r.code || r.id) + '\')">Xoá</button></td>')
            : '<td>' + (sg[0] ? E(sg[0].code) + ' · ' + E(sg[0].customer) : '—') + '</td>') + '</tr>';
      }).join('') + '</tbody></table></div></div>';
  }
  function paint() {
    if (typeof page === 'undefined' || (page !== 'receipts' && page !== 'contracts')) return;
    var c = document.querySelector('main .content'); if (!c) return;
    var old = document.getElementById('g510-orph'), html = card();
    if (!html) { if (old) old.remove(); return; }
    var tmp = document.createElement('div'); tmp.innerHTML = html;
    if (old) old.replaceWith(tmp.firstChild);
    else { var h = c.querySelector('.hrow'); if (h && h.parentNode === c) c.insertBefore(tmp.firstChild, h.nextSibling); else c.insertBefore(tmp.firstChild, c.firstChild); }
  }
  function act(body, okMsg) {
    O.busy = true; paint();
    G.api('/api/receipts510/orphans/fix', { method: 'POST', body: body }).then(function (r) {
      O.busy = false;
      if (r.ok) { O.data = r.data; O.at = Date.now(); notice(okMsg + ': ' + r.data.summary + (r.data.count ? ' · còn ' + r.data.count + ' phiếu mất liên kết' : ' · không còn phiếu mất liên kết')); }
      else notice((r.data && r.data.error) || 'Không sửa được');
      paint();
    });
  }
  window.g510OrphLink = function (id) { var s = document.getElementById('g510o_' + id); if (!s || !s.value) { notice('Chọn hợp đồng để gắn'); return; } act({ id: id, action: 'link', contractId: s.value }, 'Đã gắn lại'); };
  window.g510OrphDel = function (id, code) { G.ask('Xoá phiếu thu chờ xác nhận ' + code + '? Chỉ xoá khi phiếu này bị trùng / lập nhầm.', { ok: 'Xoá', danger: true }).then(function (y) { if (y) act({ id: id, action: 'delete' }, 'Đã xoá'); }); };
  // lỗi lưu phiếu thu vì phiếu mồ côi → tải lại danh sách và chỉ chỗ sửa
  if (typeof window.notice === 'function') {
    var _n = window.notice;
    window.notice = function (m) {
      if (/liên kết với hợp đồng tồn tại/.test(String(m || ''))) { load(true); m = String(m) + ' – gắn phiếu này với hợp đồng còn tồn tại (xem khung "phiếu thu mất liên kết" ở trang Phiếu thu).'; }
      return _n.apply(this, [m].concat([].slice.call(arguments, 1)));
    };
  }
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () { if (page === 'receipts' || page === 'contracts') { load(); paint(); } });
})();
