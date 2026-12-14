/* Goku CRM V5.4 · Trung tâm quản trị → "Modul & phiên bản" (chỉ Quản trị hệ thống, CHỈ XEM)
   - Bảng các modul theo menu: tên, menu, phiên bản, số tệp, ngày cập nhật, có phần máy chủ hay không.
   - Hướng dẫn lệnh cập nhật 1 modul trên VPS. Không có nút tải gói lên / cài từ trình duyệt (không chạy mã từ web).
   - Bản máy chủ: GET /api/modules. Bản offline: dữ liệu tĩnh nhúng sẵn (window.GOKU_MODULE_REGISTRY). */
(function () {
  'use strict';
  var G = window.GOKU, E = G.esc || function (s) { return String(s == null ? '' : s); };
  var S = { data: null, loading: false, err: '' };
  var MENU = { chat: 'Trò chuyện', dashboard: 'Tổng quan', customers: 'Khách hàng', contacts: 'Người liên hệ', leads: 'Lead Marketing', zalo: 'Zalo OA', deals: 'Cơ hội', aiQuotes: 'AI Báo giá', projects: 'Dự án', contracts: 'Hợp đồng', receipts: 'Phiếu thu', tasks: 'Việc cần làm', calendar: 'Lịch công ty', mail: 'Email Lark', workplace: 'Nơi làm việc', notifications: 'Thông báo', marketing: 'Phòng Marketing', reports: 'Báo cáo', projectNews: 'Bảng tin dự án', adminCenter: 'Trung tâm quản trị', settings: 'Cấu hình', assistant: 'Robot trợ lý' };

  // Bản offline: tóm tắt từ sổ đăng ký thô (cùng dạng với /api/modules)
  function summarize(reg) {
    var core = (reg.modules.filter(function (m) { return m.id === 'core'; })[0] || {}).version || '';
    return { core: core, build: (G.build || G.version) + ' · offline', modules: reg.modules.map(function (m) {
      var c = m.client || {};
      return { id: m.id, name: m.name, version: m.version, menu: m.menu || [], note: m.note || '', minCore: m.minCore || '', updatedAt: m.updatedAt || '', js: (c.js || []).length, css: (c.css || []).length, other: (c.files || []).length, server: (m.server || []).length, tests: (m.tests || []).length, hasServer: (m.server || []).length > 0 };
    }) };
  }
  function load() {
    if (S.data || S.loading || S.err) return;
    if (G.mode !== 'server') {
      if (window.GOKU_MODULE_REGISTRY) S.data = summarize(window.GOKU_MODULE_REGISTRY);
      else S.err = 'Bản xem thử này không kèm sổ đăng ký modul.';
      return;
    }
    S.loading = true;
    G.api('/api/modules').then(function (r) {
      S.loading = false;
      if (r.ok && r.data && r.data.modules) S.data = r.data; else S.err = (r.data && r.data.error) || 'Không tải được danh sách modul.';
      if (typeof page !== 'undefined' && page === 'adminCenter') render();
    });
  }
  function fmtDate(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : (d || '—'); }
  function menus(list) { return (list || []).map(function (k) { return '<span class="m54-chip">' + E(MENU[k] || k) + '</span>'; }).join('') || '<span class="m54-muted">Dùng chung</span>'; }

  window.v54ModulesPage = function () {
    load();
    var head = '<div class="v24-tooltitle"><div><h3>Modul & phiên bản</h3><p>Mỗi menu là một modul có phiên bản riêng. Cập nhật một menu chỉ cần cài gói của modul đó – không phải chạy lại toàn bộ CRM.</p></div>' +
      (G.mode === 'server' ? '<button class="ghost" onclick="v54ModulesReload()">Tải lại</button>' : '') + '</div>';
    if (S.err) return head + '<div class="v24-help">' + E(S.err) + '</div>';
    if (!S.data) return head + '<p class="v24-note">Đang tải danh sách modul…</p>';
    var d = S.data, mods = d.modules || [];
    var core = mods.filter(function (m) { return m.id === 'core'; })[0];
    var rest = mods.filter(function (m) { return m.id !== 'core'; });
    var nServer = rest.filter(function (m) { return m.hasServer; }).length;
    var stats = '<div class="m54-stats">' +
      '<div><small>Số modul</small><b>' + rest.length + '</b><span>+ lõi dùng chung</span></div>' +
      '<div><small>Phiên bản lõi</small><b>' + E(d.core || '—') + '</b><span>đổi lõi = cập nhật toàn bộ</span></div>' +
      '<div><small>Có phần máy chủ</small><b>' + nServer + '</b><span>cài xong tự khởi động lại</span></div>' +
      '<div><small>Chỉ giao diện</small><b>' + (rest.length - nServer) + '</b><span>không khởi động lại máy chủ</span></div></div>';
    function row(m) {
      var files = m.js + m.css + (m.other || 0);
      return '<tr class="' + (m.id === 'core' ? 'm54-core' : '') + '">' +
        '<td data-l="Modul"><b>' + E(m.name) + '</b><code>' + E(m.id) + '</code>' + (m.note ? '<small>' + E(m.note) + '</small>' : '') + '</td>' +
        '<td data-l="Menu">' + menus(m.menu) + '</td>' +
        '<td data-l="Phiên bản"><span class="m54-ver">' + E(m.version) + '</span>' + (m.id !== 'core' && m.minCore ? '<small>cần lõi ≥ ' + E(m.minCore) + '</small>' : '') + '</td>' +
        '<td data-l="Số tệp"><b>' + files + '</b><small>' + m.js + ' JS · ' + m.css + ' CSS' + (m.other ? ' · ' + m.other + ' khác' : '') + (m.server ? ' · ' + m.server + ' máy chủ' : '') + '</small></td>' +
        '<td data-l="Cập nhật">' + E(fmtDate(m.updatedAt)) + '</td>' +
        '<td data-l="Máy chủ">' + (m.hasServer ? '<span class="m54-tag on">Có</span>' : '<span class="m54-tag">Không</span>') + '</td></tr>';
    }
    var table = '<div class="m54-table"><table><thead><tr><th>Modul</th><th>Menu</th><th>Phiên bản</th><th>Số tệp</th><th>Cập nhật</th><th>Phần máy chủ</th></tr></thead><tbody>' +
      (core ? row(core) : '') + rest.map(row).join('') + '</tbody></table></div>';
    var guide = '<div class="m54-guide"><h4>Cập nhật một modul trên VPS</h4><ol>' +
      '<li>Tải gói <code>goku-module-&lt;modul&gt;-&lt;phiên bản&gt;.zip</code> lên VPS (vd thư mục <code>/root</code>).</li>' +
      '<li>Chạy thử (không ghi gì): <pre>cd /www/wwwroot/goku-crm\nbash deploy/update-module.sh /root/goku-module-chat-5.4.1.zip --dry-run</pre></li>' +
      '<li>Cài thật: <pre>bash deploy/update-module.sh /root/goku-module-chat-5.4.1.zip</pre>Công cụ kiểm tra checksum, phiên bản lõi, sao lưu tệp cũ vào <code>data/backups/modules/</code>. Modul chỉ có giao diện → không khởi động lại máy chủ; người dùng thấy thông báo "Có bản cập nhật" và chỉ tải lại phần của modul đó.</li>' +
      '<li>Quay lại bản trước nếu cần: <pre>npm run module:rollback -- chat</pre></li></ol>' +
      '<p class="m54-muted">Xem danh sách trên VPS: <code>npm run module:list</code>. Lõi đổi (khung giao diện, đăng nhập, CSDL…) → cập nhật toàn bộ như cũ: giải nén bản đầy đủ rồi <code>bash deploy/update.sh</code>. ' +
      'Vì an toàn, không có nút tải gói lên / cài đặt từ trình duyệt.</p></div>';
    return head + stats + table + guide + (d.build ? '<p class="v24-note">Mã bản dựng hiện tại: <code>' + E(d.build) + '</code></p>' : '');
  };
  window.v54ModulesReload = function () { S.data = null; S.err = ''; load(); if (G.mode !== 'server') render(); };
})();
