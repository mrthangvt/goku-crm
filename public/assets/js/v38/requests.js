/* Goku CRM V3.8 · Duyệt chỉnh sửa dữ liệu
   - Sales / nhân viên chỉ tự sửa & xoá Lead do chính mình tạo.
   - Lead do Marketing hoặc hệ thống giao: vẫn chăm sóc được (trạng thái, phân loại, điểm, ghi chú, lịch hẹn);
     sửa thông tin chính hoặc xoá → gửi yêu cầu, trưởng phòng / quản trị duyệt thì máy chủ mới áp dụng.
   - Quy tắc do Admin cấu hình theo vai trò (Cấu hình → Phân quyền dữ liệu). */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server', U = G.user || {};
  var E = G.esc;
  if (!server) return;
  var PROTECTED = ['name', 'person', 'phone', 'email', 'service', 'source', 'campaign', 'sales', 'mktOwner', 'customer', 'company', 'customAttributes'];
  var LABEL = { name: 'Tên Lead', person: 'Người liên hệ', phone: 'Số điện thoại', email: 'Email', service: 'Dịch vụ', source: 'Nguồn', campaign: 'Chiến dịch', sales: 'Sales phụ trách', mktOwner: 'Marketing phụ trách', customer: 'Khách hàng', company: 'Công ty', customAttributes: 'Trường tuỳ biến' };
  var DEFAULT_POLICY = { sales: 'approval', mkt_staff: 'approval', account_staff: 'approval' };
  var R = { mine: [], toApprove: [], canApprove: false, loaded: false };
  G.requests = R;
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var J = function (v) { return JSON.stringify(v == null ? null : v); };
  function policy() { if (U.role === 'admin') return 'free'; var ds = state.dataScopes || {}, mine = ds.users && ds.users[String(U.id)]; if (mine && (mine.editPolicy === 'approval' || mine.editPolicy === 'free')) return mine.editPolicy; var p = ds.editPolicy || {}; return p[U.role] || DEFAULT_POLICY[U.role] || 'free'; }
  function own(l) {
    if (!l) return true;
    if (l.createdById !== undefined && l.createdById !== null && l.createdById !== '') return String(l.createdById) === String(U.id);
    return [low(U.name), low(U.username)].indexOf(low(l.createdBy)) >= 0;
  }
  G.leadNeedsApproval = function (l) { return policy() === 'approval' && !own(l); };

  function load() {
    return G.api('/api/requests').then(function (r) {
      if (!r.ok) return;
      var before = J([R.toApprove.length, R.mine.map(function (x) { return x.status; })]);
      R.mine = r.data.mine || []; R.toApprove = r.data.toApprove || []; R.canApprove = !!r.data.canApprove; R.loaded = true;
      if (before !== J([R.toApprove.length, R.mine.map(function (x) { return x.status; })])) { try { (window.GOKU.safeRender||render)(); } catch (e) {} }
    });
  }
  G.loadRequests = load;
  setTimeout(load, 800); setInterval(function () { if (!document.hidden) load(); }, 30000); // V4.6.2: tab ẩn không hỏi máy chủ

  function fmt(v) { if (v == null || v === '') return '—'; if (typeof v === 'object') return E(JSON.stringify(v)); return E(v); }
  function sendRequest(lead, action, changes) {
    var keys = Object.keys(changes || {});
    var diff = keys.map(function (k) { return '<tr><td>' + E(LABEL[k] || k) + '</td><td>' + fmt(lead[k]) + '</td><td><b>' + fmt(changes[k]) + '</b></td></tr>'; }).join('');
    var bg = G.modal('<div class="between"><h2>' + (action === 'delete' ? 'Đề nghị xoá Lead' : 'Gửi yêu cầu chỉnh sửa') + '</h2><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<p class="g32-muted">Lead “' + E(lead.name) + '” do Marketing / hệ thống giao cho anh/chị. ' + (action === 'delete' ? 'Việc xoá' : 'Các thay đổi dưới đây') + ' cần trưởng phòng hoặc quản trị duyệt. Phần chăm sóc (trạng thái, ghi chú, lịch hẹn) đã được lưu.</p>' +
      (diff ? '<div class="g32-tablewrap"><table class="g32-table"><thead><tr><th>Thông tin</th><th>Hiện tại</th><th>Đề nghị</th></tr></thead><tbody>' + diff + '</tbody></table></div>' : '') +
      '<label class="g32-label">Lý do<textarea class="field" id="v38rq_reason" rows="2" style="width:100%;box-sizing:border-box" placeholder="vd: Khách đổi số điện thoại, Lead trùng…"></textarea></label>' +
      '<div class="g32-actions"><button class="ghost" onclick="g32Close()">Huỷ</button><button class="btn" id="v38rq_send">Gửi yêu cầu</button></div>');
    bg.querySelector('#v38rq_send').onclick = function () {
      var reason = (document.getElementById('v38rq_reason').value || '').trim();
      if (!reason) { notice('Nhập lý do để quản lý duyệt nhanh hơn'); return; }
      G.api('/api/requests', { method: 'POST', body: { recordId: lead.id, action: action, changes: changes, reason: reason } }).then(function (r) {
        if (!r.ok) { notice((r.data && r.data.error) || 'Không gửi được yêu cầu'); return; }
        G.closeModal(); notice('Đã gửi yêu cầu duyệt tới quản lý'); load();
      });
    };
  }

  // Tự lưu nháp khi gõ (V1.7) không được ghi các trường cần duyệt vào dữ liệu – chỉ xử lý khi bấm Lưu
  if (typeof window.saveDraft17 === 'function') {
    var baseDraft = window.saveDraft17;
    window.saveDraft17 = function () {
      var lead = drawer && drawer.type === 'lead' ? state.leads.find(function (x) { return x.id === drawer.id; }) : null;
      if (!lead || !G.leadNeedsApproval(lead)) return baseDraft.apply(this, arguments);
      var keep = {}; PROTECTED.forEach(function (f) { keep[f] = lead[f]; });
      var res = baseDraft.apply(this, arguments);
      PROTECTED.forEach(function (f) { if (keep[f] === undefined) delete lead[f]; else lead[f] = keep[f]; });
      return res;
    };
    try { saveDraft17 = window.saveDraft17; } catch (e) {}
  }
  // ---------- Lưu Lead: tách phần cần duyệt ----------
  if (typeof window.saveDrawer === 'function') {
    var baseSave = window.saveDrawer;
    window.saveDrawer = function () {
      if (!drawer || drawer.type !== 'lead') return baseSave.apply(this, arguments);
      var lead = state.leads.find(function (x) { return x.id === drawer.id; });
      if (!lead || !G.leadNeedsApproval(lead)) return baseSave.apply(this, arguments);
      var snap = JSON.parse(JSON.stringify(lead));
      var res = baseSave.apply(this, arguments);
      // base đã sửa trực tiếp bản ghi + hẹn đồng bộ sau 600ms → trả lại trường cần duyệt trước khi gửi
      var changes = {};
      PROTECTED.forEach(function (f) { if (J(snap[f]) !== J(lead[f])) { changes[f] = lead[f]; if (snap[f] === undefined) delete lead[f]; else lead[f] = snap[f]; } });
      if (Object.keys(changes).length) { save(); render(); sendRequest(snap, 'update', changes); }
      return res;
    };
    try { saveDrawer = window.saveDrawer; } catch (e) {}
  }
  if (typeof window.deleteLead17 === 'function') {
    var baseDel = window.deleteLead17;
    window.deleteLead17 = function (id) {
      var lead = state.leads.find(function (x) { return x.id === id; });
      if (lead && G.leadNeedsApproval(lead)) { sendRequest(lead, 'delete', {}); return; }
      return baseDel.apply(this, arguments);
    };
    try { deleteLead17 = window.deleteLead17; } catch (e) {}
  }

  // ---------- Duyệt ----------
  window.v38Decide = function (id, approve) {
    var go = function (note) {
      G.api('/api/requests/' + id + '/decide', { method: 'POST', body: { approve: approve, note: note || '' } }).then(function (r) {
        if (!r.ok) { notice((r.data && r.data.error) || 'Không xử lý được'); return; }
        notice(approve ? 'Đã duyệt và áp dụng thay đổi' : 'Đã từ chối yêu cầu');
        load(); if (window.GokuSync) GokuSync.pull();
      });
    };
    if (approve) go(''); else G.ask('Lý do từ chối (gửi lại cho nhân viên):', { title: 'Từ chối yêu cầu', input: '', ok: 'Từ chối', danger: true }).then(function (v) { if (v !== null) go(v); });
  };
  function panel() {
    if (!R.toApprove.length) return '';
    return '<div class="card v38-approve" id="v38-approve"><div class="between"><div><span class="eyebrow">CHỜ ANH/CHỊ DUYỆT</span><h3 style="margin:2px 0">' + R.toApprove.length + ' yêu cầu chỉnh sửa / xoá Lead</h3></div></div>' +
      R.toApprove.map(function (q) {
        var rows = Object.keys(q.changes || {}).map(function (k) { return '<span class="v38-chg"><b>' + E(LABEL[k] || k) + ':</b> ' + fmt(q.before[k]) + ' → <b>' + fmt(q.changes[k]) + '</b></span>'; }).join('');
        return '<div class="v38-req"><div><b>' + (q.action === 'delete' ? '🗑 Xoá' : '✎ Sửa') + ' · ' + E(q.record_name || ('Lead #' + q.record_id)) + '</b> <span class="legend">bởi ' + E(q.requested_by_name) + ' · ' + E(new Date(q.created_at.replace(' ', 'T') + 'Z').toLocaleString('vi-VN')) + '</span>' +
          '<div class="v38-chgs">' + rows + '</div>' + (q.reason ? '<div class="legend">Lý do: ' + E(q.reason) + '</div>' : '') + '</div>' +
          '<div class="g32-actions"><button class="ghost" onclick="v38Decide(' + q.id + ',false)">Từ chối</button><button class="btn" onclick="v38Decide(' + q.id + ',true)">Duyệt</button></div></div>';
      }).join('') + '</div>';
  }
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    // Lead page: bảng chờ duyệt cho quản lý
    if ((page === 'leads' || page === 'notifications') && R.toApprove.length) {
      var c = document.querySelector('main .content');
      if (c && !c.querySelector('#v38-approve')) { var h = c.querySelector('.hrow') || c.firstElementChild; var box = document.createElement('div'); box.innerHTML = panel(); if (h && h.parentNode) h.parentNode.insertBefore(box.firstChild, h.nextSibling); }
    }
    // Badge trên menu Lead Marketing
    document.querySelectorAll('.side .nav').forEach(function (b) {
      if (!/goto\('leads'\)/.test(b.getAttribute('onclick') || '')) return;
      var old = b.querySelector('.v38-badge'); if (old) old.remove();
      if (R.toApprove.length) { var s = document.createElement('span'); s.className = 'navBadge v38-badge'; s.title = 'Yêu cầu chờ duyệt'; s.textContent = R.toApprove.length; b.appendChild(s); }
    });
    // Trong chi tiết Lead: cảnh báo trường cần duyệt + yêu cầu đang chờ
    if (drawer && drawer.type === 'lead') {
      var dr = document.querySelector('.drawerbg .drawer'); var lead = state.leads.find(function (x) { return x.id === drawer.id; });
      if (dr && lead && !dr.querySelector('.v38-lock')) {
        var pend = R.mine.filter(function (q) { return String(q.record_id) === String(lead.id); }).slice(0, 3);
        var note = '';
        if (G.leadNeedsApproval(lead)) note += '<div class="v38-lock">🔒 Lead do Marketing / hệ thống giao. Anh/chị chăm sóc bình thường (trạng thái, phân loại, ghi chú, lịch hẹn). Sửa <b>tên, liên hệ, nguồn, chiến dịch, Sales phụ trách</b> hoặc <b>xoá</b> sẽ gửi yêu cầu để quản lý duyệt.</div>';
        pend.forEach(function (q) { note += '<div class="v38-rqline st-' + q.status + '">' + (q.status === 'pending' ? '⏳ Đang chờ duyệt' : q.status === 'approved' ? '✓ Đã duyệt' : '✕ Bị từ chối') + ' · ' + (q.action === 'delete' ? 'xoá Lead' : Object.keys(q.changes || {}).map(function (k) { return LABEL[k] || k; }).join(', ')) + (q.decided_by ? ' · ' + E(q.decided_by) : '') + (q.note ? ' · ' + E(q.note) : '') + '</div>'; });
        if (note) { var head = dr.querySelector('.between'); var el = document.createElement('div'); el.innerHTML = note; if (head && head.parentNode) head.parentNode.insertBefore(el, head.nextSibling); if (!el.querySelector('.v38-lock')) { var mark = document.createElement('span'); mark.className = 'v38-lock'; mark.style.display = 'none'; el.appendChild(mark); } }
        if (G.leadNeedsApproval(lead)) ['f_name', 'f_person', 'f_phone', 'f_email', 'f_service', 'f_source', 'f_campaign', 'f_sales'].forEach(function (id) { var i = document.getElementById(id); var lb = i && i.parentElement && i.parentElement.querySelector('label'); if (lb && !/🔒/.test(lb.textContent)) lb.textContent = '🔒 ' + lb.textContent; });
      }
    }
  });
})();
