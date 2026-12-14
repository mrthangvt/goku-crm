/* Goku CRM V3.6 · Luồng báo giá khép kín
   1) Claude đề xuất → 2) Sales chỉnh bằng lời ("bỏ flycam, thêm 2 phim 60s") → 3) Lưu báo giá vào Cơ hội
   → 4) Báo giá đã chốt được gửi về kho học của AI, Sales Director duyệt → lần sau Claude tham khảo brief giống nhất.
   Hợp đồng nháp tự sinh khi Cơ hội Chốt sẽ mang theo đúng các dòng báo giá này. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server';
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var VND = function (n) { return (Math.round(+n || 0)).toLocaleString('vi-VN') + ' đ'; };
  var role = function () { return server ? G.user.role : (state.v2Role || 'admin'); };
  var manager = function () { return role() === 'admin'; }; // V3.7: dữ liệu huấn luyện AI chỉ Quản trị hệ thống
  var busy = false, memoryRows = null, memoryLoading = false, checkResult = null;
  var GROUP_TO_SERVICE = { 'Ảnh': 'Chụp ảnh', 'Phim': 'Quay phim', 'Tour 360': 'Tour 360', '3D': 'Dựng 3D', 'UE': 'UE Interactive' };

  function q() { state.v26 = state.v26 || {}; state.v26.draft = state.v26.draft || []; return state.v26; }
  function catalogMap() {
    var cat = (window.GOKU_V28_CATALOG || []).concat(q().ratesExtra || []);
    var m = new Map(); cat.forEach(function (x) { if (!(state.v31 && state.v31.deletedCodes && state.v31.deletedCodes[x.code])) m.set(x.code, x); }); return m;
  }
  function vatPct(v) { return v === 'KCT' || v === '' || v == null ? 0 : (Number(v) || 0); }
  function totals(rows) {
    var net = 0, vat = 0, missing = 0;
    rows.forEach(function (r) { if (r.price === null || r.price === '' || r.price === undefined || !isFinite(Number(r.price))) { missing++; return; } var b = Math.round(Math.max(0, +r.qty || 0) * Math.max(0, +r.price || 0)); net += b; vat += Math.round(b * vatPct(r.vat) / 100); });
    return { net: net, vat: vat, total: net + vat, missing: missing };
  }
  function deal() { return (state.deals || []).find(function (d) { return +d.id === +q().dealId; }); }

  // ---------- 2) Chỉnh bằng lời ----------
  window.g36Refine = function () {
    if (busy) return;
    var box = document.getElementById('g36-refine-text'), text = box ? box.value.trim() : '';
    if (!text) { notice('Nhập yêu cầu điều chỉnh, ví dụ: bỏ flycam, thêm 2 phim 60 giây'); return; }
    if (!server) { notice('Chỉnh bằng lời cần Claude trên máy chủ.'); return; }
    var v = q(); if (!v.draft.length) { notice('Chưa có bản nháp để chỉnh. Hãy để Claude đề xuất trước.'); return; }
    busy = true; v.aiChat = (v.aiChat || []).concat([{ role: 'user', text: text, at: Date.now() }]);
    paintRefine(true);
    G.api('/api/ai/refine', { method: 'POST', body: { brief: v.brief || '', groups: v.groups || [], instruction: text, history: v.aiChat.slice(-8), draft: v.draft.map(function (r) { return { code: r.code, name: r.name, qty: r.qty, unit: r.unit }; }) } }).then(function (r) {
      busy = false;
      if (!r.ok) { v.aiChat.push({ role: 'ai', text: 'Chưa chỉnh được: ' + ((r.data && r.data.error) || r.status) }); save(); render(); return; }
      var cat = catalogMap(), old = new Map(v.draft.map(function (x) { return [x.code, x]; }));
      var next = (r.data.items || []).map(function (i) {
        var keep = old.get(i.code), base = keep || cat.get(i.code); if (!base) return null;
        // giữ nguyên đơn giá/VAT Sales đã chỉnh trên dòng cũ, chỉ cập nhật số lượng & lý do
        return Object.assign({}, base, { qty: i.qty == null ? 0 : i.qty, aiReason: i.reason || base.aiReason || '', quantitySource: i.quantitySource || '' });
      }).filter(Boolean);
      if (!next.length) { v.aiChat.push({ role: 'ai', text: 'Claude không trả về hạng mục hợp lệ, bản nháp được giữ nguyên.' }); save(); render(); return; }
      v.draft = next;
      v.aiChat.push({ role: 'ai', text: (r.data.reply || 'Đã chỉnh') + (r.data.changes && r.data.changes.length ? '\n• ' + r.data.changes.join('\n• ') : '') + (r.data.questions && r.data.questions.length ? '\nCần hỏi thêm: ' + r.data.questions.join(' · ') : '') });
      if (box) box.value = '';
      save(); render(); notice('Claude đã chỉnh bản nháp: ' + (r.data.changes || []).length + ' thay đổi');
    });
  };
  function paintRefine(loading) { var b = document.getElementById('g36-refine-btn'); if (b) { b.disabled = !!loading; b.textContent = loading ? 'Claude đang chỉnh…' : '✦ Chỉnh bản nháp'; } }
  function refineHTML() {
    var v = q(), chat = (v.aiChat || []).slice(-6);
    return '<section class="g36-panel" id="g36-refine"><div class="g36-head"><strong>✦ Chỉnh báo giá bằng lời với Claude</strong><span>Claude hiểu bản nháp hiện tại, brief và các báo giá đã chốt tương tự</span></div>' +
      (chat.length ? '<div class="g36-chat">' + chat.map(function (m) { return '<div class="g36-msg ' + (m.role === 'user' ? 'me' : 'ai') + '">' + E(m.text).replace(/\n/g, '<br>') + '</div>'; }).join('') + '</div>' : '') +
      '<div class="g36-row"><textarea id="g36-refine-text" rows="2" placeholder="Ví dụ: bỏ flycam; phim tiến độ 4 đợt mỗi đợt 1 phim 90s; thêm hosting tour 12 tháng"></textarea><button class="v26-btn" id="g36-refine-btn" onclick="g36Refine()"' + (v.draft.length ? '' : ' disabled') + '>✦ Chỉnh bản nháp</button></div></section>';
  }

  // ---------- 3) Lưu vào Cơ hội + 4) dạy AI ----------
  window.g36SaveToDeal = function () {
    var v = q(), d = deal();
    if (!d) { notice('Chọn Cơ hội kinh doanh ở bước 1 trước khi lưu báo giá.'); return; }
    if (!v.draft.length) { notice('Bản nháp chưa có hạng mục.'); return; }
    var rev = window.GokuV34 && window.GokuV34.review ? window.GokuV34.review() : { blocks: [] };
    if (rev.blocks && rev.blocks.length) { notice('Chưa lưu được: ' + rev.blocks.slice(0, 2).join('; ')); return; }
    var t = totals(v.draft);
    var vats = Array.from(new Set(v.draft.map(function (r) { return String(r.vat); })));
    var byGroup = {};
    v.draft.forEach(function (r) { var svc = GROUP_TO_SERVICE[r.group] || r.group || 'Khác'; var b = Math.round((+r.qty || 0) * (+r.price || 0)); byGroup[svc] = (byGroup[svc] || 0) + b; });
    var learn = document.getElementById('g36-learn'), approve = document.getElementById('g36-approve');
    d.price = t.net;
    if (vats.length === 1 && vats[0] !== 'undefined') d.vat = vats[0];
    d.quoteItems = v.draft.map(function (r) { return { code: r.code, name: r.name, group: r.group, unit: r.unit || '', qty: +r.qty || 0, price: r.price == null ? null : +r.price, vat: String(r.vat == null ? '' : r.vat) }; });
    d.quoteTotals = t; d.quoteBrief = String(v.brief || '').slice(0, 6000); d.quoteUpdatedAt = new Date().toISOString(); d.quoteUpdatedBy = G.me ? G.me() : '';
    d.quoteIssued = true;
    d.serviceItems = Object.keys(byGroup).map(function (svc, i) { return { id: i + 1, service: svc, amount: byGroup[svc], vat: vats.length === 1 ? vats[0] : undefined }; });
    d.service = Object.keys(byGroup).join(', ');
    if (['Brief', 'Mới', '', undefined].indexOf(d.status) >= 0) d.status = 'Báo giá';
    d.notes = d.notes || []; d.notes.unshift({ text: 'Lưu báo giá ' + v.draft.length + ' dòng · trước VAT ' + VND(t.net) + (t.missing ? ' · ' + t.missing + ' dòng chờ giá' : ''), date: new Date().toLocaleDateString('vi-VN') });
    save(); render();
    var signed = (state.contracts || []).some(function (c) { return String(c.dealId) === String(d.id) && ['Đã ký', 'Đang thực hiện', 'Hoàn thành'].indexOf(c.status) >= 0; });
    notice('Đã lưu báo giá vào ' + (d.quote || d.name) + ' · trước VAT ' + VND(t.net) + (signed ? ' · Lưu ý: hợp đồng đã ký không tự đổi giá trị, Admin hồ sơ cần lập phụ lục nếu thay đổi.' : ''));
    if (server && (!learn || learn.checked)) {
      G.api('/api/ai/feedback', { method: 'POST', body: { brief: v.brief || '', groups: v.groups || [], dealId: d.id, quote: d.quote || '', aiItems: (v.aiLast && +v.aiLast.dealId === +d.id ? v.aiLast.items : (v.aiLast ? v.aiLast.items : [])), finalItems: d.quoteItems, note: (document.getElementById('g36-learn-note') || {}).value || '', approve: !!(approve && approve.checked) } })
        .then(function (r) { if (r.ok) notice(r.data.status === 'approved' ? 'Claude đã học báo giá này cho các brief tương tự.' : 'Đã gửi báo giá vào kho học AI · chờ Sales Director duyệt.'); });
    }
  };
  function saveHTML() {
    var v = q(), d = deal(), t = totals(v.draft);
    return '<section class="g36-panel g36-save" id="g36-save"><div class="g36-head"><strong>💾 Chốt báo giá vào Cơ hội</strong><span>' + (d ? E((d.quote ? d.quote + ' · ' : '') + d.name) : 'Chưa chọn Cơ hội') + '</span></div>' +
      '<div class="g36-kpis"><div><small>Trước VAT</small><b>' + VND(t.net) + '</b></div><div><small>VAT</small><b>' + VND(t.vat) + '</b></div><div><small>Sau VAT</small><b>' + VND(t.total) + '</b></div><div><small>Dòng chờ giá</small><b>' + t.missing + '</b></div></div>' +
      (server ? '<label class="g36-check"><input type="checkbox" id="g36-learn" checked> Gửi báo giá này cho AI học (ẩn thông tin khách hàng nhạy cảm trong brief trước khi gửi)</label>' +
        '<input class="field" id="g36-learn-note" placeholder="Ghi chú cho AI (vd: khách ở tỉnh → luôn cộng chi phí di chuyển)">' +
        (manager() ? '<label class="g36-check"><input type="checkbox" id="g36-approve" checked> Duyệt luôn (Sales Director / Admin)</label>' : '') : '') +
      '<div class="g36-row end"><button class="v26-btn" onclick="g36SaveToDeal()"' + (d && v.draft.length ? '' : ' disabled') + '>💾 Lưu báo giá vào Cơ hội</button></div>' +
      '<p class="g36-hint">Giá trị trước VAT, dịch vụ và các dòng báo giá được ghi vào Cơ hội. Khi Cơ hội chuyển Chốt, hợp đồng nháp tự sinh sẽ dùng đúng các dòng này.</p></section>';
  }

  // ---------- Kho học AI (Sales Director / Admin) ----------
  function loadMemory() {
    if (!server || !manager() || memoryLoading) return; memoryLoading = true;
    G.api('/api/ai/memory').then(function (r) { memoryLoading = false; memoryRows = r.ok ? r.data.rows : []; if (page === 'aiQuotes') render(); });
  }
  window.g36Review = function (id, status) {
    G.api('/api/ai/memory/' + id, { method: 'PATCH', body: { status: status } }).then(function (r) { if (!r.ok) { notice((r.data && r.data.error) || 'Không cập nhật được'); return; } notice(status === 'approved' ? 'Đã duyệt: Claude sẽ tham khảo báo giá này.' : status === 'rejected' ? 'Đã loại khỏi kho học.' : 'Đã chuyển về chờ duyệt'); memoryRows = null; loadMemory(); });
  };
  function memoryHTML() {
    if (!memoryRows) { loadMemory(); return '<section class="g36-panel" id="g36-memory"><div class="g36-head"><strong>📈 Báo giá đã chốt – AI học từ thực tế</strong><span>Đang tải…</span></div></section>'; }
    var pend = memoryRows.filter(function (r) { return r.status === 'pending'; }), appr = memoryRows.filter(function (r) { return r.status === 'approved'; });
    var row = function (r) {
      return '<div class="g36-mem"><div><strong>' + E(r.quote || ('Cơ hội #' + r.deal_id)) + ' · ' + E((r.groups || []).join(', ') || 'Chung') + '</strong><small>' + E(r.user) + ' · ' + E(r.created_at) + (r.uses ? ' · đã dùng ' + r.uses + ' lần' : '') + '</small>' +
        '<p>' + E(String(r.brief).slice(0, 260)) + (String(r.brief).length > 260 ? '…' : '') + '</p><p class="g36-items">' + r.final_items.map(function (i) { return E(i.code) + ' ×' + E(i.qty); }).join(' · ') + '</p>' + (r.note ? '<p class="g36-note">Ghi chú: ' + E(r.note) + '</p>' : '') + '</div>' +
        '<div class="g36-actions">' + (r.status !== 'approved' ? '<button onclick="g36Review(' + r.id + ',\'approved\')">✓ Duyệt</button>' : '<button onclick="g36Review(' + r.id + ',\'pending\')">Bỏ duyệt</button>') + (r.status !== 'rejected' ? '<button onclick="g36Review(' + r.id + ',\'rejected\')">Loại</button>' : '') + '</div></div>';
    };
    return '<section class="g36-panel" id="g36-memory"><div class="g36-head"><strong>📈 Báo giá đã chốt – AI học từ thực tế</strong><span>' + appr.length + ' đã duyệt · ' + pend.length + ' chờ duyệt</span></div>' +
      '<p class="g36-hint">Mỗi lần Sales lưu báo giá vào Cơ hội, bản cuối (kèm những gì Sales đã sửa so với AI) được gửi về đây. Chỉ bản <b>đã duyệt</b> được Claude dùng làm ví dụ cho brief giống nhất. Đây là học theo ngữ cảnh, không thay đổi mô hình và không gửi dữ liệu đi đâu khác.</p>' +
      (pend.length ? '<h4>Chờ duyệt</h4>' + pend.map(row).join('') : '') + (appr.length ? '<details><summary>Đã duyệt (' + appr.length + ')</summary>' + appr.map(row).join('') + '</details>' : '') +
      (!memoryRows.length ? '<div class="g34-kb-empty">Chưa có báo giá nào. Sau khi Sales lưu báo giá vào Cơ hội, bản ghi sẽ xuất hiện ở đây.</div>' : '') + '</section>';
  }

  // ---------- Kiểm tra tài khoản Claude của công ty (Admin) ----------
  window.g36CheckClaude = function () {
    var el = document.getElementById('g36-check-out'); if (el) el.innerHTML = 'Đang kiểm tra khoá API, danh sách model và gửi một lệnh thử rất nhỏ…';
    G.api('/api/ai/check').then(function (r) { checkResult = r.data || { ok: false, error: 'HTTP ' + r.status }; paintCheck(); });
  };
  function paintCheck() {
    var el = document.getElementById('g36-check-out'); if (!el || !checkResult) return;
    var c = checkResult;
    el.innerHTML = c.error ? '<div class="g36-bad">✗ ' + E(c.error) + '</div>' :
      '<div class="' + (c.ok ? 'g36-good' : 'g36-bad') + '">' + (c.ok ? '✓ Kết nối được ' + (c.provider === 'openai' ? 'OpenAI' : 'Claude') + ' bằng khoá ' + E(c.keyHint) + ' · model ' + E(c.model) + ' hoạt động' : '✗ ' + E(c.hint || (c.ping && c.ping.error) || 'Chưa hoạt động')) + '</div>' +
      '<small>Model khả dụng với tài khoản: ' + (c.models || []).map(function (m) { return (m.id === c.model ? '<b>' + E(m.id) + '</b>' : E(m.id)); }).join(' · ') + '</small>';
  }
  function checkHTML() {
    return '<section class="card g32-panel" id="g36-claude-check"><span class="eyebrow">AI CỦA CÔNG TY</span><h3>Kiểm tra kết nối AI (OpenAI / Claude)</h3>' +
      '<p class="g32-muted">Kiểm tra khoá API của nhà cung cấp đang dùng (mặc định OpenAI), model đang cấu hình có tồn tại, và gửi một lệnh thử (chi phí gần như bằng 0). Cấu hình khoá & model: AI Báo giá → ⚙ Cấu hình AI.</p>' +
      '<div class="g32-actions left"><button class="btn" onclick="g36CheckClaude()">↻ Kiểm tra kết nối AI</button></div><div id="g36-check-out" class="g36-checkout"></div></section>';
  }

  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    if (page === 'aiQuotes') {
      var area = document.querySelector('.content .v28-brief');
      var tab = state.v28 && state.v28.tab;
      if (area && (tab === 'quote' || !tab)) {
        // đặt ngay dưới khu soạn bản nháp: soạn → chỉnh bằng lời → chốt vào Cơ hội
        var anchor = area.querySelector('.v26-cols') || area.querySelector('.g34-review');
        if (anchor && !document.getElementById('g36-save')) {
          var wrap = document.createElement('div'); wrap.className = 'g36-wrap';
          wrap.innerHTML = (server && q().draft.length ? refineHTML() : '') + saveHTML();
          anchor.parentNode.insertBefore(wrap, anchor.nextSibling);
        }
      }
      if (tab === 'knowledge34' && server && manager()) {
        var kb = document.querySelector('.content .g34-knowledge');
        if (kb && !document.getElementById('g36-memory')) kb.insertAdjacentHTML('afterbegin', memoryHTML());
      }
    }
    // Hợp đồng: hiện các dòng báo giá mang sang từ Cơ hội
    if (drawer && drawer.type === 'contract' && !document.getElementById('g36-qitems')) {
      var c0 = (state.contracts || []).find(function (x) { return x.id === drawer.id; });
      var d0 = c0 && (state.deals || []).find(function (d) { return String(d.id) === String(c0.dealId); });
      var items = (c0 && c0.items && c0.items.length) ? c0.items : (d0 && d0.quoteItems) || [];
      var kp = document.querySelector('.g32-drawer .g32-kpis');
      if (items.length && kp) kp.insertAdjacentHTML('afterend', '<details class="g36-quote-items" id="g36-qitems" open><summary><b>Hạng mục theo báo giá (' + items.length + ')</b>' + (c0.items && c0.items.length ? '' : ' · lấy từ Cơ hội') + '</summary><table><thead><tr><th>Mã</th><th>Hạng mục</th><th class="r">SL</th><th class="r">Đơn giá</th><th class="r">VAT</th><th class="r">Thành tiền</th></tr></thead><tbody>' + items.map(function (i) { return '<tr><td>' + E(i.code) + '</td><td>' + E(i.name) + '</td><td class="r">' + E(i.qty) + ' ' + E(i.unit || '') + '</td><td class="r">' + (i.price == null ? 'Chờ giá' : VND(i.price)) + '</td><td class="r">' + E(i.vat === 'KCT' ? 'KCT' : (i.vat || '—') + '%') + '</td><td class="r">' + (i.price == null ? '—' : VND((+i.qty || 0) * (+i.price || 0))) + '</td></tr>'; }).join('') + '</tbody></table></details>');
    }
    if (page === 'settings' && server && role() === 'admin' && !document.getElementById('g36-claude-check')) {
      var c = document.querySelector('main .content'); var diag = document.getElementById('g33-diagnostics');
      if (c) { if (diag) diag.insertAdjacentHTML('afterend', checkHTML()); else c.insertAdjacentHTML('afterbegin', checkHTML()); paintCheck(); }
    }
  });
})();
