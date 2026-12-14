/* Goku CRM V5.3 · Trợ lý AI (robot) – LÕI DÙNG CHUNG máy chủ và trình duyệt (bản offline).
   V5.5: thêm ý định "help" (hỏi cách dùng / cài đặt → sổ tay v55/assistant-help.js kèm liên kết mở đúng màn hình),
   "leads" (Lead Marketing), "calendar" (Lịch công ty & phòng họp); toHtml hiển thị liên kết [nhãn](goku://…) thành nút
   điều hướng và liên kết http(s) thành thẻ <a> an toàn (không bao giờ chạy JS).
   - Phân loại ý định câu hỏi tiếng Việt (có / không dấu): dự án, hoa hồng, hợp đồng – đợt thanh toán, ngày công – phép,
     cơ hội, việc cần làm.
   - Các "công cụ" dữ liệu là HÀM THUẦN: nhận dữ liệu ĐÃ LỌC THEO QUYỀN của người hỏi (máy chủ: visibleData + field-guard;
     offline: state theo vai trò mô phỏng) và trả về số liệu gọn (chỉ các trường cần thiết – không mang trường hoa hồng,
     số tài khoản…).
   - Soạn câu trả lời theo luật (khi không có AI / lỗi / hết hạn mức) dạng markdown đơn giản: **đậm**, dòng "- " là danh sách.
   Máy chủ nạp file này bằng new Function như v46/sales-calc.js (server/assistant-v53.js). */
(function (root) {
  'use strict';
  var list = function (v) { return Array.isArray(v) ? v : []; };
  var num = function (v) { var n = Number(v); return isFinite(n) ? n : 0; };
  var norm = function (v) { return String(v == null ? '' : v).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim(); };
  var low = function (v) { return String(v == null ? '' : v).toLowerCase().replace(/\s+/g, ' ').trim(); };
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  var d10 = function (v) { var s = String(v || '').slice(0, 10); return DAY_RE.test(s) ? s : ''; };
  var addDays = function (day, n) { var d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  var dayDiff = function (a, b) { return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5); };
  var dow = function (day) { return new Date(day + 'T00:00:00Z').getUTCDay(); };
  var fmtD = function (d) { d = d10(d); return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; };
  var fmtDm = function (d) { d = d10(d); return d ? d.slice(8, 10) + '/' + d.slice(5, 7) : ''; };
  var money = function (n) { return Math.round(num(n)).toLocaleString('vi-VN') + ' đ'; };
  var monthLabel = function (m) { return 'tháng ' + Number(m.slice(5, 7)) + '/' + m.slice(0, 4); };
  var vnToday = function (ms) { return new Date((ms || Date.now()) + 7 * 3600e3).toISOString().slice(0, 10); };

  var PROJECT_STAGE = { 'Not Started': 'Chưa bắt đầu', 'In Progress': 'Đang thực hiện', UAT: 'Nghiệm thu (UAT)', Pending: 'Tạm dừng', Done: 'Hoàn thành', Canceled: 'Huỷ' };
  var ENDED = ['Done', 'Canceled'];
  var TASK_END = ['Done', 'Canceled'];
  var isUS = function (t) { return !!t && t.tag === 'User Story'; };

  // ---------------------------------------------------------------- ý định
  var INTENTS = [
    ['commission', /hoa hong|commission|tien thuong doanh so/],
    ['attendance', /ngay cong|cham cong|bang cong|nghi phep|phep nam|phep con|ngay phep|so phep|ngay nghi|so ngay nghi|nghi bao nhieu|di muon|ve som|tang ca|check ?in|check ?out|cong thang|don nghi|cong cua/],
    ['payments', /thanh toan|cong no|dot thu|ky thu|den han thu|phieu thu|den ky|ky thanh toan|thu tien|hop dong|\bhd\b/],
    ['projects', /du an|tien do|project|user story|\bepic|\bsprint|\btask/],
    ['deals', /co hoi|\bdeal|bao gia|pipeline|doanh so|chot don|khach dang cham/],
    ['tasks', /viec can lam|nhac viec|cong viec|viec cua|viec hom nay|lam gi|todo|viec tuan|viec qua han|viec sap/],
    ['leads', /\blead\b|\bleads\b|khach tiem nang/],
    ['calendar', /lich hop|lich cong ty|su kien|cuoc hop|phong hop|hop gi|co hop|lich tuan|lich hom nay|lich ngay mai|lich lam viec/]
  ];
  // Câu hỏi CÁCH DÙNG / CÀI ĐẶT (làm sao, ở đâu, hướng dẫn, "đặt … thế nào") → tra sổ tay chức năng, không tra số liệu
  var HELP_RE = /lam sao|lam the nao|(^| )o dau( |$)|cach nao|huong dan|the nao de|thao tac|cai dat|thiet lap|tuy chinh|o muc nao|nut nao|bam vao dau|vao dau de|cach (de |lam |tao |dat |doi |bat |tat |them |xem |sua |gui |xin |nhap |cai |dung |mo |xoa |ket noi |xuat )|(^| )(dat|doi|bat|tat|them|tao|sua|xoa|cai|gui|xin|nhap|dang ky|phan quyen|ket noi|xuat)( .{0,40})? (the nao|nhu the nao|kieu gi|ra sao)|^ (sua|doi|bat|tat|them|tao|cai|dat|xoa|xuat|nhap|ket noi|phan quyen|khai bao|dang ky|thay doi|chinh sua|an|hien|mo) /; // câu mở đầu bằng động từ thao tác ("sửa phát sinh hợp đồng") = hỏi cách làm
  var isHelpQ = function (q) { return HELP_RE.test(' ' + norm(q).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' '); };
  function intentsOf(q) {
    var n = norm(q), out = [];
    var at = {};
    INTENTS.forEach(function (x) { var m = n.match(x[1]); if (m) { out.push(x[0]); at[x[0]] = m.index; } });
    out.sort(function (a, b) { return at[a] - at[b]; }); // trả lời theo thứ tự người hỏi nhắc tới
    // "hoa hồng hợp đồng" là câu hỏi hoa hồng, không phải lịch thanh toán
    if (out.indexOf('commission') >= 0 && out.indexOf('payments') >= 0 && !/thanh toan|cong no|dot thu|ky thu|den ky|den han|thu tien/.test(n)) out.splice(out.indexOf('payments'), 1);
    // "tiến độ thanh toán" → thanh toán
    if (out.indexOf('payments') >= 0 && out.indexOf('projects') >= 0 && !/du an|project|user story|epic|sprint|task/.test(n)) out.splice(out.indexOf('projects'), 1);
    // "công việc trong dự án" đã nằm trong phần dự án
    if (out.indexOf('tasks') >= 0 && out.indexOf('projects') >= 0 && !/viec can lam|nhac viec|todo/.test(n)) out.splice(out.indexOf('tasks'), 1);
    return out.slice(0, 3);
  }

  // ---------------------------------------------------------------- thời gian
  function weekOf(day) { var mon = addDays(day, -((dow(day) + 6) % 7)); return { from: mon, to: addDays(mon, 6) }; }
  function monthRange(m) { var y = +m.slice(0, 4), mm = +m.slice(5, 7), n = new Date(Date.UTC(y, mm, 0)).getUTCDate(); return { from: m + '-01', to: m + '-' + pad(n) }; }
  function shiftMonth(m, k) { var y = +m.slice(0, 4), mm = +m.slice(5, 7) - 1 + k; y += Math.floor(mm / 12); mm = ((mm % 12) + 12) % 12; return y + '-' + pad(mm + 1); }
  /** Khoảng thời gian trong câu hỏi: tháng N (năm), tháng này / trước / sau, tuần này / sau / trước, N ngày tới, hôm nay */
  function periodOf(q, today) {
    var n = norm(q), cur = today.slice(0, 7), m, r;
    if ((m = n.match(/thang\s*(\d{1,2})(?:\s*(?:\/|-|nam)\s*(\d{4}))?/)) && +m[1] >= 1 && +m[1] <= 12) {
      var mo = (m[2] || today.slice(0, 4)) + '-' + pad(+m[1]); r = monthRange(mo);
      return { kind: 'month', month: mo, from: r.from, to: r.to, label: monthLabel(mo) };
    }
    if (/thang truoc/.test(n)) { var p = shiftMonth(cur, -1); r = monthRange(p); return { kind: 'month', month: p, from: r.from, to: r.to, label: monthLabel(p) }; }
    if (/thang (sau|toi)/.test(n)) { var s = shiftMonth(cur, 1); r = monthRange(s); return { kind: 'month', month: s, from: r.from, to: r.to, label: monthLabel(s) }; }
    if (/thang nay/.test(n)) { r = monthRange(cur); return { kind: 'month', month: cur, from: r.from, to: r.to, label: 'tháng này (' + monthLabel(cur) + ')' }; }
    if (/tuan (sau|toi)/.test(n)) { r = weekOf(addDays(today, 7)); return { kind: 'range', from: r.from, to: r.to, label: 'tuần sau (' + fmtDm(r.from) + '–' + fmtDm(r.to) + ')' }; }
    if (/tuan truoc/.test(n)) { r = weekOf(addDays(today, -7)); return { kind: 'range', from: r.from, to: r.to, label: 'tuần trước (' + fmtDm(r.from) + '–' + fmtDm(r.to) + ')' }; }
    if (/tuan nay/.test(n)) { r = weekOf(today); return { kind: 'range', from: r.from, to: r.to, label: 'tuần này (' + fmtDm(r.from) + '–' + fmtDm(r.to) + ')' }; }
    if ((m = n.match(/(\d{1,3})\s*ngay\s*(toi|nua|sap toi|sau)/))) { var k = Math.min(180, +m[1]); return { kind: 'range', from: today, to: addDays(today, k), label: k + ' ngày tới (' + fmtDm(today) + '–' + fmtDm(addDays(today, k)) + ')' }; }
    if (/ngay mai/.test(n)) { var t = addDays(today, 1); return { kind: 'range', from: t, to: t, label: 'ngày mai (' + fmtDm(t) + ')' }; }
    if (/hom nay/.test(n)) return { kind: 'range', from: today, to: today, label: 'hôm nay (' + fmtDm(today) + ')' };
    return null;
  }

  // ---------------------------------------------------------------- người được hỏi tới
  function identity(u) { var s = {}; if (!u) return s; [u.id, u.username, u.name].forEach(function (x) { var k = norm(x); if (k) s[k] = 1; }); return s; }
  var isP = function (v, who) { return !!v && !!who[norm(v)]; };
  var anyP = function (arr, who) { return list(arr).some(function (x) { return isP(x && typeof x === 'object' ? (x.name || x.id) : x, who); }); };
  /** Tìm nhân sự được nhắc tên trong câu hỏi (họ tên đủ hoặc 2 chữ cuối, ưu tiên khớp có dấu). Không thấy → null. */
  function personIn(q, users) {
    var lq = ' ' + low(q).replace(/[^\p{L}\p{N} ]+/gu, ' ') + ' ', nq = ' ' + norm(q).replace(/[^a-z0-9 ]+/g, ' ') + ' ';
    var best = null, score = 0;
    list(users).forEach(function (u) {
      var name = low(u.name); if (!name) return;
      var parts = name.split(' '), tail = parts.length >= 3 ? parts.slice(-2).join(' ') : name;
      var cands = [[name, 4], [tail, 3], [norm(name), 2], [norm(tail), 1]];
      for (var i = 0; i < cands.length; i++) {
        var c = cands[i][0], hay = i < 2 ? lq : nq;
        if (c.length >= 4 && hay.indexOf(' ' + c + ' ') >= 0) { var sc = cands[i][1] * 100 + c.length; if (sc > score) { score = sc; best = u; } else if (sc === score && best && best.id !== u.id) best = { ambiguous: true }; break; }
      }
    });
    return best && !best.ambiguous ? best : null;
  }

  // ---------------------------------------------------------------- công cụ dữ liệu (hàm thuần)
  /** Dự án mình quản lý / tham gia: vai trò, tiến độ (% task Done), task quá hạn, User Story, deadline */
  function projectsFacts(data, who, today) {
    var projects = list(data.projects), tasks = list(data.pmTasks), epics = list(data.pmEpics), deals = list(data.deals);
    var epicP = {}; epics.forEach(function (e) { epicP[String(e.id)] = String(e.projectId || ''); });
    var tp = function (t) { return String(t.projectId || epicP[String(t.epicId)] || ''); };
    var byP = {}; tasks.forEach(function (t) { var k = tp(t); (byP[k] = byP[k] || []).push(t); });
    var out = [];
    projects.forEach(function (p) {
      var roles = [], pt = byP[String(p.id)] || [];
      if (isP(p.pm, who)) roles.push('PM');
      if (isP(p.account, who)) roles.push('Account');
      if (isP(p.sales, who)) roles.push('Sales');
      else { var d = deals.filter(function (x) { return String(x.id) === String(p.dealId); })[0]; if (d && isP(d.sales, who)) roles.push('Sales'); }
      if (isP(p.productionLead, who)) roles.push('Lead sản xuất');
      if (isP(p.production, who)) roles.push('Sản xuất');
      if (!roles.length && (anyP(p.members, who) || anyP(p.owners, who))) roles.push('Thành viên');
      var mineT = pt.filter(function (t) { return isP(t.assignee, who); });
      if (!roles.length && mineT.length) roles.push('Được giao task');
      if (!roles.length) return;
      var work = pt.filter(function (t) { return !isUS(t) && t.status !== 'Canceled'; });
      var us = pt.filter(function (t) { return isUS(t) && t.status !== 'Canceled'; });
      var done = work.filter(function (t) { return t.status === 'Done'; }).length;
      var late = work.filter(function (t) { var dl = d10(t.deadline); return dl && dl < today && TASK_END.indexOf(t.status) < 0; });
      var soon = work.filter(function (t) { var dl = d10(t.deadline); return dl && dl >= today && dayDiff(dl, today) <= 3 && TASK_END.indexOf(t.status) < 0; }).length;
      var dl = d10(p.deadline), left = dl ? dayDiff(dl, today) : null, ended = ENDED.indexOf(p.stage) >= 0;
      var progress = work.length ? Math.round(done / work.length * 100) : null;
      var risk = ended ? (p.stage === 'Done' ? 'Đã hoàn thành' : 'Đã huỷ')
        : left !== null && left < 0 ? 'Trễ deadline ' + (-left) + ' ngày'
        : late.length ? late.length + ' task quá hạn'
        : left !== null && left <= 7 && progress !== null && progress < 70 ? 'Cần đẩy nhanh (còn ' + left + ' ngày, đạt ' + progress + '%)'
        : progress === null ? 'Chưa có task' : 'Đúng tiến độ';
      out.push({
        id: p.id, ma: p.code || '', ten: p.name || p.code || 'Dự án', vai_tro: roles.join(', '), giai_doan: PROJECT_STAGE[p.stage] || p.status || p.stage || '',
        deadline: dl, con_ngay: left, tien_do_pct: progress, task: { tong: work.length, xong: done, dang_lam: work.filter(function (t) { return t.status === 'In Progress'; }).length, qua_han: late.length, sap_han_3_ngay: soon },
        user_story: { tong: us.length, xong: us.filter(function (t) { return t.status === 'Done'; }).length }, task_cua_toi_chua_xong: mineT.filter(function (t) { return TASK_END.indexOf(t.status) < 0; }).length,
        task_qua_han: late.slice(0, 4).map(function (t) { return { ten: String(t.task || t.name || t.title || 'Task').slice(0, 90), nguoi: t.assignee || '', han: d10(t.deadline) }; }),
        danh_gia: risk, _ended: ended, _managed: roles.some(function (r) { return ['PM', 'Account', 'Sales', 'Lead sản xuất'].indexOf(r) >= 0; })
      });
    });
    out.sort(function (a, b) { return (a._ended - b._ended) || (b._managed - a._managed) || String(a.deadline || '9999').localeCompare(String(b.deadline || '9999')); });
    return out.slice(0, 15);
  }
  /** Cơ hội / deal của mình */
  function dealsFacts(data, who) {
    var ds = list(data.deals).filter(function (d) { return isP(d.sales, who) || isP(d.account, who) || isP(d.mktOwner, who) || isP(d.owner, who); });
    var by = {}; ds.forEach(function (d) { var k = d.status || 'Khác'; by[k] = by[k] || { so: 0, gia_tri: 0 }; by[k].so++; by[k].gia_tri += num(d.price); });
    var open = ds.filter(function (d) { return ['Chốt', 'Hoàn thành', 'Thất bại', 'Huỷ', 'Đã huỷ', 'Mất'].indexOf(d.status) < 0; });
    return {
      tong: ds.length, theo_giai_doan: by, dang_mo: open.length, gia_tri_dang_mo: open.reduce(function (s, d) { return s + num(d.price); }, 0),
      co_hoi_lon: open.slice().sort(function (a, b) { return num(b.price) - num(a.price); }).slice(0, 8).map(function (d) { return { ten: String(d.name || '').slice(0, 90), khach: d.customer || '', giai_doan: d.status || '', gia_tri: num(d.price), ma_bao_gia: d.quote || '' }; })
    };
  }
  /** Đợt thanh toán của hợp đồng sắp đến hạn trong [from, to] + đã quá hạn mà chưa thu đủ (giống server/reminders.js) */
  function paymentsFacts(data, from, to, today, who) {
    var receipts = list(data.receipts), up = [], over = [], next = [];
    list(data.contracts).forEach(function (c) {
      if (c.status === 'Nháp' || c.status === 'Đã huỷ') return;
      if (who && !isP(c.sales, who)) return;
      var paid = receipts.filter(function (r) { return String(r.contractId) === String(c.id) && r.status !== 'Đã huỷ'; }).reduce(function (n, r) { return n + num(r.amount); }, 0);
      list(c.schedule).forEach(function (s) {
        var amt = Math.round(num(c.total) * num(s.percent) / 100), cov = Math.min(amt, Math.max(0, paid)); paid -= cov;
        var due = d10(s.due); if (!due || cov >= amt - 1) return;
        var row = { hop_dong: c.code || '', khach: c.customer || '', sales: c.sales || '', dot: s.label || 'Đợt thanh toán', han: due, con_ngay: dayDiff(due, today), so_tien_dot: amt, con_phai_thu: amt - cov, dieu_kien: String(s.condition || '').slice(0, 120), trang_thai_hd: c.status || '' };
        if (due < today) over.push(row); else if (due >= from && due <= to) up.push(row); else if (due > to) next.push(row);
      });
    });
    up.sort(function (a, b) { return a.han.localeCompare(b.han); }); over.sort(function (a, b) { return a.han.localeCompare(b.han); });
    var sum = function (a) { return a.reduce(function (s, r) { return s + r.con_phai_thu; }, 0); };
    next.sort(function (a, b) { return a.han.localeCompare(b.han); });
    return { tu: from, den: to, tiep_theo: next.slice(0, 3), sap_den_han: up.slice(0, 20), tong_sap_den_han: sum(up), so_dot_sap_den_han: up.length, qua_han: over.slice(0, 10), tong_qua_han: sum(over), so_dot_qua_han: over.length };
  }
  /** Việc cần làm của mình (Việc cần làm CRM + task dự án được giao) */
  function tasksFacts(data, who, today) {
    var out = [];
    list(data.tasks).forEach(function (t) {
      if (t.done) return;
      if (!(anyP(t.owners, who) || isP(t.assignee, who) || isP(t.owner, who) || isP(t.sales, who))) return;
      out.push({ viec: String(t.text || t.title || 'Việc').slice(0, 120), han: d10(t.due), gio: String(t.due || '').slice(11, 16), loai: 'Việc cần làm' });
    });
    list(data.pmTasks).forEach(function (t) {
      if (TASK_END.indexOf(t.status) >= 0 || isUS(t) || !isP(t.assignee, who)) return;
      out.push({ viec: String(t.task || t.name || t.title || 'Task dự án').slice(0, 120), han: d10(t.deadline), loai: 'Task dự án', trang_thai: t.status || '' });
    });
    out.forEach(function (x) { x.con_ngay = x.han ? dayDiff(x.han, today) : null; });
    out.sort(function (a, b) { return String(a.han || '9999').localeCompare(String(b.han || '9999')); });
    return { tong: out.length, qua_han: out.filter(function (x) { return x.con_ngay !== null && x.con_ngay < 0; }).length, hom_nay: out.filter(function (x) { return x.con_ngay === 0; }).length, danh_sach: out.slice(0, 15) };
  }
  /** Lead Marketing trong phạm vi được xem (who = người được hỏi tới; null = mọi lead người hỏi được xem) */
  function leadsFacts(data, who, today, period) {
    var ls = list(data.leads).filter(function (l) { return !who || isP(l.sales, who) || isP(l.mktOwner, who); });
    if (period) ls = ls.filter(function (l) { var d = d10(l.created); return d && d >= period.from && d <= period.to; });
    var by = {}; ls.forEach(function (l) { var k = l.status || 'Khác'; by[k] = (by[k] || 0) + 1; });
    var recent = ls.filter(function (l) { var d = d10(l.created); return d && dayDiff(today, d) <= 7; }).length;
    return { tong: ls.length, theo_trang_thai: by, moi_7_ngay: recent, chua_giao_sales: ls.filter(function (l) { return !l.sales; }).length,
      danh_sach: ls.slice().sort(function (a, b) { return String(b.created || '').localeCompare(String(a.created || '')); }).slice(0, 8).map(function (l) { return { id: l.id, ten: String(l.name || '').slice(0, 90), nguon: l.source || '', dich_vu: l.service || '', trang_thai: l.status || '', sales: l.sales || '', ngay: d10(l.created) }; }) };
  }
  /** Sự kiện Lịch công ty (v23Calendar) trong [from, to]; phòng họp (máy chủ) gắn thêm ở nơi gọi */
  function calendarFacts(data, from, to, who) {
    var ev = list(data.v23Calendar).filter(function (e) { var s = d10(e.start), e2 = d10(e.end) || s; return s && s <= to && e2 >= from && (!who || isP(e.person, who)); });
    ev.sort(function (a, b) { return (d10(a.start) + (a.time || '')).localeCompare(d10(b.start) + (b.time || '')); });
    return { tu: from, den: to, so_su_kien: ev.length, su_kien: ev.slice(0, 15).map(function (e) { return { ten: String(e.title || '').slice(0, 100), ngay: d10(e.start), den: d10(e.end), gio: e.time || '', nguoi: e.person || '', loai: e.category || '', phong: e.room || '' }; }), phong_hop: null };
  }
  /** Ai được xem hoa hồng Sales (giống server/commission.js salesCommissionAccess) */
  function commissionAccess(role, pol) {
    pol = pol || {};
    if (role === 'accountant') return pol.accountantSees ? 'all' : 'none';
    if (role === 'admin') return pol.adminSees ? 'all' : 'none';
    if (role === 'bod') return 'all';
    if (/^mkt_/.test(role || '')) return 'mkt';
    if (/^(sales|account_)/.test(role || '')) return 'own';
    return 'none';
  }
  /** Rút gọn kết quả tính hoa hồng (compute của sales-calc / mkt-calc) về số liệu cần trả lời */
  function commissionFacts(res, period, kindLabel) {
    var rows = list(res && res.rows), totals = (res && res.totals) || {};
    var inMonth = period && period.kind === 'month' ? rows.filter(function (r) { return r.month === period.month; }) : [];
    return {
      loai: kindLabel || 'Sales', ky: period ? period.label : 'toàn bộ', tu: period ? period.from : '', den: period ? period.to : '',
      phat_sinh_trong_ky: Math.round(num(totals.earnedPeriod)), tong_da_dat: Math.round(num(totals.earned)), da_chi: Math.round(num(totals.paid)), con_phai_chi: Math.round(num(totals.due)), du_kien_toan_bo: Math.round(num(totals.planned)),
      hop_dong_ghi_nhan_trong_thang: inMonth.slice(0, 12).map(function (r) { return { hop_dong: r.code || '', khach: r.customer || '', loai_job: r.typeLabel || '', ty_le_pct: r.rate, doanh_so_tinh_hh: Math.round(num(r.base)), hh_du_kien: Math.round(num(r.planned)), hh_da_dat: Math.round(num(r.earned)) }; }),
      hop_dong_co_tien_ve_trong_ky: rows.filter(function (r) { return num(r.earnedPeriod) > 0; }).slice(0, 12).map(function (r) { return { hop_dong: r.code || '', khach: r.customer || '', hh_trong_ky: Math.round(num(r.earnedPeriod)) }; })
    };
  }

  // ---------------------------------------------------------------- soạn câu trả lời theo luật
  function address(me) {
    var parts = String((me && me.name) || '').trim().split(/\s+/), short = parts.length >= 3 ? parts.slice(-2).join(' ') : parts.join(' ');
    var g = norm(me && me.gender);
    return g === 'nam' ? 'Anh ' + short : g === 'nu' ? 'Chị ' + short : (short || 'Anh/chị');
  }
  var SUGGEST = {
    sales: ['Dự án em đang quản lý', 'Hoa hồng tháng này', 'Cơ hội đang mở của tôi', 'Ngày công & phép còn lại của tôi'],
    finance: ['HĐ sắp đến kỳ thanh toán tuần này', 'Công nợ quá hạn', 'Ngày công & phép còn lại của tôi'],
    hr: ['Ngày công & phép còn lại của tôi', 'Việc cần làm của tôi'],
    pm: ['Tiến độ dự án tôi đang quản lý', 'Việc cần làm của tôi', 'Ngày công & phép còn lại của tôi'],
    mkt: ['Hoa hồng tháng này', 'Việc cần làm của tôi', 'Ngày công & phép còn lại của tôi']
  };
  function suggestions(role) {
    if (/^sales/.test(role || '') || /^account_/.test(role || '')) return role === 'sales_director' ? ['HĐ sắp đến kỳ thanh toán tuần này'].concat(SUGGEST.sales) : SUGGEST.sales;
    if (['admin', 'bod', 'accountant', 'project_admin'].indexOf(role) >= 0) return role === 'bod' ? SUGGEST.finance.concat(['Tiến độ dự án tôi đang quản lý']) : SUGGEST.finance;
    if (role === 'hr') return SUGGEST.hr;
    if (/^mkt_/.test(role || '')) return SUGGEST.mkt;
    return SUGGEST.pm;
  }
  function helpText(me) {
    var A = address(me), a = /^(Anh|Chị) /.test(A) ? A.charAt(0).toLowerCase() + A.slice(1) : A;
    return 'Em là trợ lý dữ liệu trên Goku CRM, chỉ trả lời dựa trên dữ liệu mà ' + a + ' được phép xem. ' + A + ' có thể hỏi, ví dụ:\n'
      + suggestions(me && me.role).map(function (s) { return '- ' + s; }).join('\n')
      + '\n- Tổng hợp việc cần làm / việc quá hạn của tôi\n- Hợp đồng sắp đến kỳ thanh toán trong 7 ngày tới';
  }
  function pctBar(p) { return p === null || p === undefined ? 'chưa có task' : p + '%'; }
  function composeProjects(f, who, period) {
    var L = [];
    if (!f.length) return ['**Dự án:** chưa có dự án nào ' + (who ? who + ' ' : '') + 'quản lý hoặc tham gia trong phạm vi dữ liệu được xem.'];
    var active = f.filter(function (p) { return !p._ended; });
    L.push('**Dự án' + (who ? ' của ' + who : '') + ':** ' + f.length + ' dự án (' + active.length + ' chưa kết thúc, ' + f.filter(function (p) { return p._managed; }).length + ' phụ trách chính).');
    f.slice(0, 8).forEach(function (p) {
      L.push('- **' + (p.ma ? p.ma + ' · ' : '') + p.ten + '** – ' + p.vai_tro + ' · ' + p.giai_doan + ' · tiến độ ' + pctBar(p.tien_do_pct)
        + (p.task.tong ? ' (' + p.task.xong + '/' + p.task.tong + ' task xong' + (p.user_story.tong ? ', ' + p.user_story.xong + '/' + p.user_story.tong + ' User Story' : '') + ')' : '')
        + (p.deadline ? ' · deadline ' + fmtD(p.deadline) + (p.con_ngay !== null && !p._ended ? (p.con_ngay >= 0 ? ' (còn ' + p.con_ngay + ' ngày)' : '') : '') : '')
        + ' → ' + p.danh_gia + '.');
      p.task_qua_han.slice(0, 2).forEach(function (t) { L.push('  - Quá hạn: ' + t.ten + (t.nguoi ? ' – ' + t.nguoi : '') + (t.han ? ' (hạn ' + fmtDm(t.han) + ')' : '')); });
    });
    var late = active.filter(function (p) { return /Trễ|quá hạn|đẩy nhanh/.test(p.danh_gia); });
    L.push(late.length ? '**Cần chú ý:** ' + late.map(function (p) { return p.ma || p.ten; }).join(', ') + '.' : '**Nhận xét:** các dự án đang triển khai chưa có task quá hạn.');
    return L;
  }
  function composeCommission(f) {
    if (!f) return [];
    if (f.denied) return ['**Hoa hồng:** ' + f.denied];
    var L = ['**Hoa hồng ' + f.loai + ' ' + f.ky + (f.nguoi ? ' của ' + f.nguoi : '') + ':**'];
    L.push('- Hoa hồng phát sinh theo tiền khách đã thanh toán trong kỳ: **' + money(f.phat_sinh_trong_ky) + '**');
    if (f.hop_dong_ghi_nhan_trong_thang.length) {
      L.push('- Hợp đồng ghi nhận doanh số trong tháng: ' + f.hop_dong_ghi_nhan_trong_thang.length + ' (hoa hồng dự kiến ' + money(f.hop_dong_ghi_nhan_trong_thang.reduce(function (s, r) { return s + r.hh_du_kien; }, 0)) + ')');
      f.hop_dong_ghi_nhan_trong_thang.slice(0, 6).forEach(function (r) { L.push('  - ' + (r.hop_dong || 'HĐ') + ' · ' + r.khach + ': ' + (r.ty_le_pct != null ? r.ty_le_pct + '% × ' : '') + money(r.doanh_so_tinh_hh) + ' = ' + money(r.hh_du_kien) + (r.loai_job ? ' (' + r.loai_job + ')' : '')); });
    } else if (f.ky !== 'toàn bộ') L.push('- Không có hợp đồng nào ghi nhận doanh số trong kỳ này.');
    L.push('- Lũy kế đã đạt (theo tiền về): ' + money(f.tong_da_dat) + ' · đã chi: ' + money(f.da_chi) + ' · còn phải chi: **' + money(f.con_phai_chi) + '**');
    L.push('_Số liệu tạm tính theo Chính sách hoa hồng; Kế toán chốt khi chi trả._');
    return L;
  }
  function composePayments(f, label) {
    if (!f) return [];
    if (f.denied) return ['**Hợp đồng – thanh toán:** ' + f.denied];
    var L = ['**Đợt thanh toán sắp đến hạn ' + label + ':** ' + (f.so_dot_sap_den_han ? f.so_dot_sap_den_han + ' đợt, cần thu **' + money(f.tong_sap_den_han) + '**' : 'không có đợt nào chưa thu.')];
    f.sap_den_han.slice(0, 10).forEach(function (r) { L.push('- **' + (r.hop_dong || 'HĐ') + '** · ' + r.khach + (r.sales ? ' (Sales ' + r.sales + ')' : '') + ': ' + r.dot + ' – ' + money(r.con_phai_thu) + ', hạn ' + fmtD(r.han) + (r.con_ngay === 0 ? ' (hôm nay)' : ' (còn ' + r.con_ngay + ' ngày)') + (r.dieu_kien ? ' · ' + r.dieu_kien : '')); });
    if (!f.so_dot_sap_den_han && list(f.tiep_theo).length) {
      L.push('Các đợt gần nhất sau đó:');
      f.tiep_theo.forEach(function (r) { L.push('- ' + (r.hop_dong || 'HĐ') + ' · ' + r.khach + ': ' + r.dot + ' – ' + money(r.con_phai_thu) + ', hạn ' + fmtD(r.han) + ' (còn ' + r.con_ngay + ' ngày)'); });
    }
    if (f.so_dot_qua_han) {
      L.push('**Đã quá hạn chưa thu đủ:** ' + f.so_dot_qua_han + ' đợt, **' + money(f.tong_qua_han) + '**');
      f.qua_han.slice(0, 6).forEach(function (r) { L.push('- ' + (r.hop_dong || 'HĐ') + ' · ' + r.khach + ': ' + r.dot + ' – ' + money(r.con_phai_thu) + ', quá hạn ' + (-r.con_ngay) + ' ngày (từ ' + fmtD(r.han) + ')'); });
    }
    return L;
  }
  function composeAttendance(f) {
    if (!f) return [];
    if (f.denied) return ['**Ngày công:** ' + f.denied];
    var s = f.summary || {}, L = ['**Ngày công ' + monthLabel(f.month) + ' – ' + f.person.name + ':**'];
    L.push('- Công hưởng lương: **' + (s.credit || 0) + '** · ngày đi làm ' + (s.workDays || 0) + (s.trip ? ' · công tác ' + s.trip : '') + (s.otHours ? ' · tăng ca ' + s.otHours + ' giờ' : ''));
    L.push('- Ngày nghỉ: **' + (s.leaveDays || 0) + '** (phép có lương ' + (s.paidLeave || 0) + ', không lương ' + (s.unpaidLeave || 0) + ', vắng mặt ' + (s.absence || 0) + ')' + (s.missing ? ' · ' + s.missing + ' ngày không chấm công' : ''));
    if (s.lateEarly) L.push('- Đi muộn / về sớm: ' + s.lateEarly + ' lần (' + (s.lateMin || 0) + ' phút)');
    if (f.annual) L.push('- Phép năm ' + f.annual.year + ': đã dùng / đăng ký ' + f.annual.used + '/' + f.annual.total + ' ngày → **còn ' + f.annual.left + ' ngày**');
    else L.push('- Phép năm: chưa có số liệu.');
    if (list(f.pending).length) L.push('- Đơn đang chờ duyệt: ' + f.pending.map(function (r) { return r.loai + ' ' + fmtDm(r.tu) + (r.den && r.den !== r.tu ? '–' + fmtDm(r.den) : ''); }).join('; '));
    return L;
  }
  function composeDeals(f) {
    if (!f) return [];
    if (!f.tong) return ['**Cơ hội:** chưa có cơ hội nào do mình phụ trách trong phạm vi dữ liệu được xem.'];
    var L = ['**Cơ hội:** ' + f.tong + ' cơ hội, đang mở ' + f.dang_mo + ' (tổng ' + money(f.gia_tri_dang_mo) + ' trước VAT).'];
    L.push('- Theo giai đoạn: ' + Object.keys(f.theo_giai_doan).map(function (k) { return k + ' ' + f.theo_giai_doan[k].so; }).join(' · '));
    f.co_hoi_lon.slice(0, 5).forEach(function (d) { L.push('- ' + d.ten + (d.khach ? ' · ' + d.khach : '') + ' – ' + d.giai_doan + ', ' + money(d.gia_tri)); });
    return L;
  }
  function composeTasks(f) {
    if (!f) return [];
    if (!f.tong) return ['**Việc cần làm:** không còn việc nào chưa xong. 👍'];
    var L = ['**Việc cần làm:** ' + f.tong + ' việc' + (f.qua_han ? ', **' + f.qua_han + ' quá hạn**' : '') + (f.hom_nay ? ', ' + f.hom_nay + ' đến hạn hôm nay' : '') + '.'];
    f.danh_sach.slice(0, 8).forEach(function (t) { L.push('- ' + t.viec + (t.han ? ' – ' + (t.con_ngay < 0 ? 'quá hạn ' + (-t.con_ngay) + ' ngày' : t.con_ngay === 0 ? 'hôm nay' : 'hạn ' + fmtDm(t.han)) : '') + (t.loai === 'Task dự án' ? ' (task dự án)' : '')); });
    return L;
  }
  function composeLeads(f, label) {
    if (!f) return [];
    if (f.denied) return ['**Lead:** ' + f.denied];
    if (!f.tong) return ['**Lead' + (label ? ' ' + label : '') + ':** chưa có lead nào trong phạm vi dữ liệu được xem.'];
    var L = ['**Lead' + (label ? ' ' + label : '') + ':** ' + f.tong + ' lead' + (f.moi_7_ngay ? ', ' + f.moi_7_ngay + ' lead mới trong 7 ngày' : '') + (f.chua_giao_sales ? ', ' + f.chua_giao_sales + ' chưa giao Sales' : '') + '.'];
    L.push('- Theo trạng thái: ' + Object.keys(f.theo_trang_thai).map(function (k) { return k + ' ' + f.theo_trang_thai[k]; }).join(' · '));
    f.danh_sach.slice(0, 6).forEach(function (l) { L.push('- ' + (l.id != null ? '[' + l.ten.replace(/[\[\]]/g, '') + '](goku://rec/lead/' + encodeURIComponent(String(l.id)) + ')' : l.ten) + (l.nguon ? ' · ' + l.nguon : '') + ' – ' + l.trang_thai + (l.sales ? ' (Sales ' + l.sales + ')' : '') + (l.ngay ? ', ' + fmtDm(l.ngay) : '')); });
    return L;
  }
  function composeCalendar(f, label) {
    if (!f) return [];
    var L = ['**Lịch công ty ' + label + ':** ' + (f.so_su_kien ? f.so_su_kien + ' sự kiện.' : 'không có sự kiện nào.')];
    f.su_kien.slice(0, 10).forEach(function (e) { L.push('- ' + fmtDm(e.ngay) + (e.den && e.den !== e.ngay ? '–' + fmtDm(e.den) : '') + (e.gio ? ' ' + e.gio : '') + ': ' + e.ten + (e.nguoi ? ' – ' + e.nguoi : '') + (e.phong ? ' (' + e.phong + ')' : '')); });
    if (f.phong_hop && f.phong_hop.length) {
      L.push('**Phòng họp đã đặt:** ' + f.phong_hop.length + ' cuộc họp.');
      f.phong_hop.slice(0, 8).forEach(function (b) { L.push('- ' + fmtDm(b.ngay) + ' ' + b.gio + ': ' + b.tieu_de + (b.phong ? ' – ' + b.phong : '') + (b.toi_tham_gia ? ' (anh/chị tham gia)' : '')); });
    }
    return L;
  }
  function composeHelpPart(f, me) {
    if (!f) return [];
    var L = [];
    if (f.text) L.push(f.text);
    (f.denied || []).forEach(function (e) { L.push('**' + e.t + ':** chức năng này không thuộc quyền của ' + lowAddr(me) + ' – vui lòng liên hệ Quản trị hệ thống hoặc trưởng phòng.'); });
    if (!L.length) L.push('Em chưa tìm thấy hướng dẫn phù hợp trong sổ tay. ' + address(me) + ' thử hỏi cụ thể hơn, ví dụ: "làm sao đổi mật khẩu", "đặt phòng họp thế nào", "xin nghỉ phép ở đâu".');
    return L;
  }
  function lowAddr(me) { var A = address(me); return /^(Anh|Chị) /.test(A) ? A.charAt(0).toLowerCase() + A.slice(1) : A; }
  /** Câu trả lời theo luật từ số liệu đã thu thập */
  function compose(plan, facts, me) {
    if (!plan.intents.length) return helpText(me);
    if (plan.intents[0] === 'help') return composeHelpPart(facts.help, me).join('\n');
    var who = plan.target && plan.target.name && norm(plan.target.name) !== norm(me && me.name) ? plan.target.name : '';
    var A = address(me), a = /^(Anh|Chị) /.test(A) ? A.charAt(0).toLowerCase() + A.slice(1) : A;
    var L = [(who ? A + ' ơi, em tổng hợp số liệu của ' + who + ' trong phạm vi ' + a + ' được xem' : A + ' ơi, em tổng hợp từ dữ liệu ' + a + ' được phép xem') + ' (cập nhật ' + fmtD(plan.today) + '):'];
    plan.intents.forEach(function (k) {
      var part = k === 'projects' ? composeProjects(facts.projects || [], who, plan.period)
        : k === 'commission' ? composeCommission(facts.commission)
        : k === 'payments' ? composePayments(facts.payments, plan.payLabel)
        : k === 'attendance' ? composeAttendance(facts.attendance)
        : k === 'deals' ? composeDeals(facts.deals)
        : k === 'leads' ? composeLeads(facts.leads, plan.period ? plan.period.label : '')
        : k === 'calendar' ? composeCalendar(facts.calendar, plan.calLabel)
        : composeTasks(facts.tasks);
      if (part.length) { L.push(''); L = L.concat(part); }
    });
    return L.join('\n');
  }
  /** Kế hoạch trả lời: ý định, khoảng thời gian, người được hỏi tới */
  function plan(q, ctx) {
    var today = ctx.today || vnToday(), p = periodOf(q, today), intents = intentsOf(q);
    var target = personIn(q, ctx.users) || null;
    var pay = p || (function () { var w = weekOf(today); return { kind: 'range', from: w.from, to: w.to, label: 'tuần này (' + fmtDm(w.from) + '–' + fmtDm(w.to) + ')' }; })();
    var cal = p || { from: today, to: addDays(today, 7), label: '7 ngày tới (' + fmtDm(today) + '–' + fmtDm(addDays(today, 7)) + ')' };
    // V5.5: hỏi cách dùng → chỉ tra sổ tay; không có ý định số liệu nào → thử sổ tay (vd "đổi logo")
    var helpRes = null;
    if (typeof ctx.helpFind === 'function') {
      if (isHelpQ(q)) { intents = ['help']; helpRes = ctx.helpFind(q); }
      else if (!intents.length) { var h = ctx.helpFind(q); if (h && (h.top || 0) >= 5 && ((h.ok && h.ok.length) || (h.denied && h.denied.length))) { intents = ['help']; helpRes = h; } } // khớp rõ (vd "đổi logo") mới coi là hỏi cách dùng
    }
    return { q: String(q || ''), today: today, intents: intents, period: p, payFrom: pay.from, payTo: pay.to, payLabel: pay.label, calFrom: cal.from, calTo: cal.to, calLabel: cal.label, target: target, help: helpRes };
  }
  /** Thu thập số liệu "trong trình duyệt / máy chủ" cho các ý định (trừ hoa hồng & ngày công – nơi gọi tự tính vì cần quyền riêng) */
  function collect(pl, data, me) {
    var who = identity(pl.target || me), f = {};
    pl.intents.forEach(function (k) {
      if (k === 'projects') f.projects = projectsFacts(data, who, pl.today);
      if (k === 'deals') f.deals = dealsFacts(data, who);
      if (k === 'tasks') f.tasks = tasksFacts(data, who, pl.today);
      if (k === 'payments') f.payments = paymentsFacts(data, pl.payFrom, pl.payTo, pl.today, pl.target && norm(pl.target.name) !== norm(me.name) ? who : null);
      if (k === 'leads') f.leads = leadsFacts(data, pl.target ? who : null, pl.today, pl.period);
      if (k === 'calendar') f.calendar = calendarFacts(data, pl.calFrom, pl.calTo, pl.target ? who : null);
      if (k === 'help') f.help = pl.help || { ok: [], denied: [] };
    });
    return f;
  }
  /** Vài con số nổi bật hiển thị dạng thẻ nhỏ dưới câu trả lời */
  function cards(pl, f) {
    var out = [];
    if (Array.isArray(f.projects) && f.projects.length) out.push({ label: 'Dự án chưa kết thúc', value: String(f.projects.filter(function (p) { return !p._ended; }).length) });
    if (f.commission && !f.commission.denied) out.push({ label: 'Hoa hồng ' + String(f.commission.ky).replace(/^tháng này \((.*)\)$/, '$1'), value: money(f.commission.phat_sinh_trong_ky) });
    if (f.payments && !f.payments.denied) { out.push({ label: 'Cần thu ' + String(pl.payLabel).replace(/ \(.*\)$/, ''), value: money(f.payments.tong_sap_den_han) }); if (f.payments.so_dot_qua_han) out.push({ label: 'Quá hạn chưa thu', value: money(f.payments.tong_qua_han), tone: 'bad' }); }
    if (f.attendance && !f.attendance.denied) { out.push({ label: 'Công ' + Number(f.attendance.month.slice(5)) + '/' + f.attendance.month.slice(0, 4), value: String((f.attendance.summary || {}).credit || 0) }); if (f.attendance.annual) out.push({ label: 'Phép năm còn', value: f.attendance.annual.left + ' ngày' }); }
    if (f.tasks && f.tasks.tong) { out.push({ label: 'Việc chưa xong', value: String(f.tasks.tong) }); if (f.tasks.qua_han) out.push({ label: 'Việc quá hạn', value: String(f.tasks.qua_han), tone: 'bad' }); }
    if (f.deals && f.deals.tong) out.push({ label: 'Cơ hội đang mở', value: String(f.deals.dang_mo) });
    if (f.leads && f.leads.tong) out.push({ label: 'Lead', value: String(f.leads.tong) });
    return out.slice(0, 4);
  }
  /** Bỏ các khoá nội bộ (_...) trước khi gửi cho AI / trình duyệt */
  function publicFacts(f) { return JSON.parse(JSON.stringify(f, function (k, v) { return k.charAt(0) === '_' ? undefined : v; })); }

  /** markdown đơn giản → HTML AN TOÀN (escape trước, rồi mới thêm thẻ): **đậm**, _nghiêng_, dòng "- " → danh sách (2 cấp),
      dòng "1. " → danh sách đánh số, [nhãn](goku://…) → nút điều hướng, [nhãn](https://…) → liên kết mở tab mới */
  function toHtml(text) {
    var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    var unesc = function (s) { return String(s).replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); };
    // [nhãn](goku://…) → nút điều hướng trong CRM; [nhãn](http(s)://…) → thẻ <a> mở tab mới (rel=noopener); lược đồ khác → chỉ nhãn
    var link = function (m, label, url) {
      var u = unesc(url);
      if (/^goku:\/\/[A-Za-z0-9_\-\/?=&%.~]+$/.test(u)) return '<button type="button" class="v55-link" data-goto="' + esc(u) + '">' + label + '</button>';
      if (/^https?:\/\/[^\s"'<>`\\]+$/i.test(u)) return '<a class="v55-ext" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer nofollow">' + label + '</a>';
      return label;
    };
    var inline = function (s) { return esc(s).replace(/\[([^\]\n]{1,120})\]\(([^)\s]{1,400})\)/g, link).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|\s)_([^_]+)_(?=\s|$|[.,;:])/g, '$1<i>$2</i>'); };
    var out = [], open = 0, ol = false;
    String(text || '').split('\n').forEach(function (line) {
      // V5.5: "1. …" liền nhau → danh sách đánh số (các bước hướng dẫn)
      var n = line.match(/^\s*\d{1,2}[.)]\s+(.*)$/);
      if (n && !open) { if (!ol) { out.push('<ol>'); ol = true; } out.push('<li>' + inline(n[1]) + '</li>'); return; }
      if (ol) { out.push('</ol>'); ol = false; }
      var m = line.match(/^(\s*)[-•*]\s+(.*)$/);
      if (m) { var lvl = m[1].length >= 2 ? 2 : 1; while (open < lvl) { out.push('<ul>'); open++; } while (open > lvl) { out.push('</ul>'); open--; } out.push('<li>' + inline(m[2]) + '</li>'); return; }
      while (open) { out.push('</ul>'); open--; }
      var h = line.match(/^#{1,4}\s+(.*)$/);
      if (h) out.push('<p><b>' + inline(h[1]) + '</b></p>'); else if (line.trim()) out.push('<p>' + inline(line) + '</p>');
    });
    while (open) { out.push('</ul>'); open--; }
    if (ol) out.push('</ol>');
    return out.join('');
  }

  var api = { norm: norm, intentsOf: intentsOf, periodOf: periodOf, personIn: personIn, identity: identity, plan: plan, collect: collect, compose: compose, cards: cards, publicFacts: publicFacts,
    projectsFacts: projectsFacts, dealsFacts: dealsFacts, paymentsFacts: paymentsFacts, tasksFacts: tasksFacts, commissionAccess: commissionAccess, commissionFacts: commissionFacts,
    suggestions: suggestions, helpText: helpText, address: address, toHtml: toHtml, vnToday: vnToday, weekOf: weekOf, monthRange: monthRange,
    leadsFacts: leadsFacts, calendarFacts: calendarFacts, isHelpQ: isHelpQ, fmtD: fmtD, fmtDm: fmtDm, addDays: addDays, dayDiff: dayDiff, money: money };
  if (typeof module !== 'undefined' && module && module.exports) module.exports = api;
  if (root) root.GokuAssistantCore = api;
})(typeof window !== 'undefined' ? window : null);

/* ====================================================================================================================
   Goku CRM V5.5 · Trợ lý AI – SỔ TAY CHỨC NĂNG (dùng chung máy chủ và trình duyệt / bản offline).
   (Đặt chung tệp với lõi trợ lý để gói modul V5.5 không thêm tệp giao diện mới – danh sách tĩnh index.html / manifest.json
   của lõi 5.4.0 trên máy chủ khách vẫn khớp sổ đăng ký sau khi cài gói.)
   - Mỗi mục: id, tiêu đề, từ khoá, các bước, đích liên kết (goku://<trang>[/<tab>][?do=<thao tác>&hl=<chữ cần tô sáng>]),
     điều kiện được dùng (vai trò `roles`, phạm vi dữ liệu `need`). Trang / tab lấy đúng theo mã menu của CRM V5.4.
   - Liên kết bản ghi: goku://rec/<loại>/<id> (lead, deal, customer, contact, contract, receipt, project).
   - Máy chủ (server/assistant-v55.js) dùng qua core().help: công cụ `huong_dan` cho AI,
     trả lời theo luật khi không có AI, và KIỂM TRA mọi liên kết goku:// trong câu trả lời (chỉ giữ liên kết tới chỗ người hỏi có quyền).
   - Trình duyệt (v53/assistant.js) dùng TAB_FN / ACTIONS để mở đúng trang + tab khi người dùng bấm liên kết. */
(function (root) {
  'use strict';
  var norm = function (v) { return String(v == null ? '' : v).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim(); };
  var ADMIN_CENTER = ['admin', 'sales_director', 'mkt_lead', 'account_lead', 'production_lead']; // modules/05-admin-center.js
  var MKT = ['admin', 'bod', 'mkt_lead', 'mkt_staff']; // v2CanMarketing
  var AIQ = /^(admin|bod|sales|sales_lead|sales_director|mkt_lead|mkt_staff)$/; // quyền AI Báo giá mặc định theo phòng ban
  var REPORTS = ['admin', 'bod', 'sales_director', 'sales_lead', 'mkt_lead', 'account_lead', 'accountant', 'project_admin'];

  /** Trang (mã `page` của CRM) → nhãn menu, điều kiện vào trang, hàm chọn tab mà trang đó đang dùng */
  var PAGES = {
    dashboard: { label: 'Tổng quan', tabFn: 'g46Tab', tabs: { company: 'Tổng quan doanh số', people: 'Doanh số nhân viên', mkt: 'Mục tiêu Marketing', policy: 'Chính sách hoa hồng', setup: 'Thiết lập mục tiêu' } },
    chat: { label: 'Trò chuyện' },
    customers: { label: 'Khách hàng', need: 'customers' },
    contacts: { label: 'Người liên hệ', need: 'contacts' },
    leads: { label: 'Lead Marketing', need: 'leads' },
    zalo: { label: 'Zalo OA', need: 'zalo', tabFn: 'zx.tab', tabs: { chat: 'Hội thoại', templates: 'Mẫu trả lời', connection: 'Cấu hình OA' } },
    deals: { label: 'Cơ hội', need: 'deals' },
    aiQuotes: { label: 'AI Báo giá', test: function (c) { return AIQ.test(c.role); }, tabFn: 'v28Tab', tabs: { quote: 'Tạo báo giá', rate: 'Ratecard', templates: 'Mẫu Excel' } },
    projects: { label: 'Dự án', need: 'projects', tabFn: 'v51Tab', tabs: { dash: 'Tổng quan', projects: 'Dự án', epics: 'Epic', us: 'User Story', tasks: 'Task', sprints: 'Sprint', people: 'Đội & nhân sự' } },
    contracts: { label: 'Hợp đồng', need: 'contracts' },
    receipts: { label: 'Phiếu thu', need: 'receipts' },
    tasks: { label: 'Việc cần làm', tabFn: 'v35SetTab', tabs: { all: 'Tất cả tác vụ', mine: 'Đã sở hữu', assigned: 'Đã chỉ định', open: 'Đang thực hiện', done: 'Đã hoàn thành' } },
    calendar: { label: 'Lịch công ty', tabFn: 'v23SetView', tabs: { day: 'Ngày', week: 'Tuần', month: 'Tháng', rooms: 'Phòng họp' } },
    mail: { label: 'Email Lark' },
    workplace: { label: 'Nơi làm việc', tabFn: 'wp52Tab', tabs: { overview: 'Tổng quan', gps: 'Chấm công GPS', sheet: 'Bảng chấm công', forms: 'Các mẫu đơn', calendar: 'Lịch nghỉ công ty', profile: 'Hồ sơ nhân sự', config: 'Cấu hình' } },
    notifications: { label: 'Thông báo' },
    marketing: { label: 'Phòng Marketing', roles: MKT, tabFn: 'v41Tab', tabs: { overview: 'Tổng quan', plans: 'Kế hoạch & duyệt', tasks: 'Giao việc', goals: 'Mục tiêu', hunter: 'AI Tìm khách hàng', email: 'Email Marketing', commission: 'Hoa hồng', catalog: 'Nguồn Lead & kênh', team: 'Nhân sự & brand' } },
    reports: { label: 'Báo cáo', roles: REPORTS },
    adminCenter: { label: 'Trung tâm quản trị', roles: ADMIN_CENTER, tabFn: 'v24Tab', tabs: { overview: 'Tổng quan', users: 'Nhân sự & tài khoản', departments: 'Phòng ban', permissions: 'Phân quyền', catalog: 'Danh mục hệ thống', workflows: 'Quy trình', fields: 'Trường dữ liệu', menu: 'Tuỳ biến menu', menuorder: 'Thứ tự menu', brand: 'Thương hiệu', rooms: 'Phòng họp', integrations: 'Tích hợp', modules: 'Modul & phiên bản', audit: 'Nhật ký & dữ liệu' },
      tabRoles: { departments: ['admin'], permissions: ['admin'], catalog: ['admin'], integrations: ['admin'], audit: ['admin'], menuorder: ['admin'], brand: ['admin'], modules: ['admin'] } },
    settings: { label: 'Cấu hình', tabFn: 'v40SetTab', tabs: { account: 'Tài khoản & nhân sự', perm: 'Phân quyền dữ liệu', app: 'Ứng dụng & thông báo', integr: 'Tích hợp & AI', system: 'Hệ thống' }, tabRoles: { perm: ['admin'], integr: ['admin'], system: ['admin'] } }
  };
  /** Thao tác mở form sau khi vào trang (?do=…) – trình duyệt chỉ gọi đúng các hàm trong danh sách này */
  var ACTIONS = {
    newEvent: { page: 'calendar', label: 'Tạo sự kiện' }, bookRoom: { page: 'calendar', label: 'Đặt phòng họp' },
    newContract: { page: 'contracts', label: 'Tạo hợp đồng', roles: ['admin', 'project_admin', 'accountant'] }, newReceipt: { page: 'receipts', label: 'Tạo phiếu thu', roles: ['admin', 'project_admin', 'accountant'] },
    newTask: { page: 'tasks', label: 'Nhiệm vụ mới' }, newProject: { page: 'projects', label: 'Tạo dự án' }, newRequest: { page: 'workplace', label: 'Tạo đơn mới' },
    password: { page: 'settings', label: 'Đổi mật khẩu' }, profile: { label: 'Tài khoản của tôi' }, install: { page: 'settings', label: 'Cài ứng dụng' },
    assistant: { label: 'Cài đặt trợ lý' }
  };
  var REC = { lead: 'leads', deal: 'deals', customer: 'customers', contact: 'contacts', contract: 'contracts', receipt: 'receipts', project: 'projects' };

  // ---------------------------------------------------------------- sổ tay
  // to: đích liên kết; roles: chỉ các vai trò này; need: cần xem được phân hệ; k: từ khoá thêm (có / không dấu đều được)
  var E = [
    // ---- Tài khoản & ứng dụng (mọi người)
    { id: 'profile', t: 'Đổi ảnh đại diện, trạng thái, thông tin cá nhân', k: 'avatar anh dai dien tai khoan cua toi ho so ca nhan trang thai dang hop ten hien thi', to: 'goku://dashboard?do=profile',
      s: ['Bấm vào tên / ảnh của mình ở cuối menu trái để mở "Tài khoản của tôi".', 'Đổi ảnh đại diện, dòng trạng thái (Đang làm việc, Đang họp…) và thông tin liên hệ.', 'Bấm Lưu – mọi người thấy thay đổi ngay trong Trò chuyện và danh bạ.'] },
    { id: 'password', t: 'Đổi mật khẩu', k: 'doi mat khau password quen mat khau bao mat', to: 'goku://settings/account?do=password',
      s: ['Mở Cấu hình → thẻ "Tài khoản & nhân sự".', 'Bấm "Đổi mật khẩu", nhập mật khẩu cũ và mật khẩu mới (tối thiểu 10 ký tự).', 'Quên mật khẩu: nhờ Quản trị hệ thống đặt lại trong Trung tâm quản trị → Nhân sự & tài khoản.'] },
    { id: 'logout-devices', t: 'Đăng xuất các thiết bị khác', k: 'dang xuat thiet bi phien dang nhap mat dien thoai', to: 'goku://settings/app&hl=Đăng xuất các thiết bị khác',
      s: ['Mở Cấu hình → "Ứng dụng & thông báo".', 'Xem danh sách thiết bị đang đăng nhập, bấm "Đăng xuất các thiết bị khác" (hoặc "Đăng xuất mọi thiết bị").'] },
    { id: 'push', t: 'Bật thông báo đẩy trên điện thoại / máy tính', k: 'bat thong bao day push notification nhan thong bao dien thoai chuong', to: 'goku://settings/app&hl=Cho phép thông báo',
      s: ['Mở Cấu hình → "Ứng dụng & thông báo".', 'Bấm "Cho phép thông báo" và chọn Cho phép khi trình duyệt hỏi.', 'Trên iPhone cần cài CRM ra màn hình chính trước (Safari → Chia sẻ → Thêm vào MH chính).'] },
    { id: 'install', t: 'Cài Goku CRM như ứng dụng (PWA) trên điện thoại', k: 'cai dat ung dung app dien thoai man hinh chinh pwa iphone android', to: 'goku://settings/app?do=install',
      s: ['Mở Cấu hình → "Ứng dụng & thông báo" → "Hướng dẫn cài đặt".', 'Android/Chrome: menu ⋮ → Cài đặt ứng dụng. iPhone/Safari: nút Chia sẻ → Thêm vào MH chính.'] },
    { id: 'update', t: 'Kiểm tra / tải bản cập nhật mới', k: 'cap nhat phien ban moi lam moi ung dung tai lai', to: 'goku://settings/app&hl=Kiểm tra cập nhật',
      s: ['Khi có bản mới CRM tự hiện thông báo "Có bản cập nhật" – bấm để tải lại.', 'Hoặc vào Cấu hình → "Ứng dụng & thông báo" → "Kiểm tra cập nhật".'] },
    { id: 'assistant', t: 'Đặt tên, chọn hình và kích thước trợ lý AI của riêng mình', k: 'doi ten tro ly robot hinh robot linh vat kich thuoc an robot thu nho phong to cai dat tro ly', to: 'goku://dashboard?do=assistant',
      s: ['Bấm robot ở góc phải để mở bảng trợ lý.', 'Bấm nút ⚙ trên đầu bảng: đặt tên, chọn mẫu robot / linh vật và kích thước (Nhỏ / Vừa / Lớn hoặc kéo thanh trượt).', 'Bấm Lưu – cài đặt đi theo tài khoản của anh/chị trên mọi thiết bị.', 'Kéo robot để đổi vị trí; muốn đưa về góc mặc định: Cấu hình → "Đưa trợ lý về góc mặc định".'] },

    // ---- Trò chuyện
    { id: 'chat-group', t: 'Tạo nhóm trò chuyện', k: 'tao nhom chat nhom tro chuyen group them thanh vien', to: 'goku://chat',
      s: ['Mở Trò chuyện.', 'Bấm nút ＋ cạnh ô tìm kiếm → "Tạo nhóm", đặt tên và chọn thành viên.', 'Nhóm của dự án được tạo tự động khi Cơ hội chuyển Chốt.'] },
    { id: 'chat-search', t: 'Tìm tin nhắn, gắn cờ, trả lời theo chuỗi', k: 'tim tin nhan gan co tra loi chuoi thread nhac ten mention', to: 'goku://chat',
      s: ['Trong Trò chuyện: ô tìm kiếm phía trên tìm theo tên nhóm / người và nội dung tin.', 'Rê chuột (hoặc nhấn giữ trên điện thoại) vào tin nhắn để Trả lời theo chuỗi, gắn cờ, thả biểu tượng.', 'Gõ @ để nhắc tên đồng nghiệp, # để gắn task dự án.'] },

    // ---- Khách hàng / Lead / Cơ hội
    { id: 'customer-new', t: 'Thêm khách hàng / người liên hệ', k: 'them khach hang moi tao khach hang nguoi lien he contact', need: 'customers', to: 'goku://customers',
      s: ['Mở Khách hàng.', 'Bấm "＋ Khách hàng" (hoặc chọn khách rồi thêm Người liên hệ trong ngăn chi tiết).', 'Nhập tên, khu vực, loại khách → Lưu. Người liên hệ gắn với khách hàng để dùng khi tạo Cơ hội / Hợp đồng.'] },
    { id: 'lead-new', t: 'Nhập Lead Marketing và chuyển cho Sales', k: 'them lead tao lead nhap lead chuyen sales phan bo lead', need: 'leads', to: 'goku://leads',
      s: ['Mở Lead Marketing → bấm "＋ Lead".', 'Nhập nguồn, chiến dịch, dịch vụ quan tâm, người liên hệ.', 'Mở Lead → chọn Sales phụ trách và chuyển trạng thái "Chuyển Sales" / "Chuyển đổi" để tạo Cơ hội.', 'Sửa / xoá Lead đã giao cần Trưởng phòng duyệt (yêu cầu thay đổi).'] },
    { id: 'deal-new', t: 'Tạo Cơ hội và cập nhật giai đoạn', k: 'tao co hoi moi deal pipeline giai doan bao gia chot don chot co hoi', need: 'deals', to: 'goku://deals',
      s: ['Mở Cơ hội → bấm "＋ Cơ hội" và điền bảng nhập (khách hàng, dịch vụ, giá trị trước VAT, Sales).', 'Mở Cơ hội để cập nhật giai đoạn: Brief → Báo giá → Chờ chốt → Chốt.', 'Khi chuyển "Chốt", hệ thống tự tạo Hợp đồng nháp, Dự án và nhóm chat dự án.'] },
    { id: 'quote', t: 'Lập báo giá bằng AI Báo giá', k: 'lap bao gia tao bao gia quote ratecard xuat excel bao gia ai', to: 'goku://aiQuotes/quote',
      s: ['Mở AI Báo giá → thẻ "Tạo báo giá", chọn Cơ hội.', 'Dán brief của khách (hoặc trao đổi với trợ lý báo giá), AI đề xuất hạng mục theo Ratecard.', 'Kiểm tra số lượng, đơn giá, VAT rồi xuất Excel theo mẫu.'] },
    { id: 'ratecard', t: 'Xem / sửa Ratecard (bảng giá)', k: 'ratecard bang gia don gia dich vu sua gia', to: 'goku://aiQuotes/rate',
      s: ['Mở AI Báo giá → thẻ Ratecard ("Quản lý Ratecard").', 'Tìm theo mã / tên hạng mục; Admin chỉnh giá và VAT, thay đổi cần được duyệt.'] },
    { id: 'ai-config', t: 'Cấu hình AI (khoá OpenAI / Claude, hạn mức chi phí)', k: 'cau hinh ai openai claude khoa api model han muc chi phi ai', roles: ['admin'], to: 'goku://settings/integr&hl=Mở Cấu hình AI',
      s: ['Mở Cấu hình → "Tích hợp & AI" → "Mở Cấu hình AI →".', 'Chọn nhà cung cấp (OpenAI / Claude), nhập khoá, chọn model và hạn mức chi phí tháng.', 'Bấm "Kiểm tra kết nối AI" để thử.'] },

    // ---- Hợp đồng & phiếu thu
    { id: 'contract-new', t: 'Tạo hợp đồng / soạn hồ sơ hợp đồng', k: 'tao hop dong soan hop dong ho so hop dong ky hop dong', need: 'contracts', to: 'goku://contracts?do=newContract',
      s: ['Hợp đồng nháp được tạo tự động khi Cơ hội chuyển "Chốt"; Admin hồ sơ / Kế toán cũng có thể bấm "＋ Tạo hợp đồng".', 'Mở hợp đồng → hoàn thiện hồ sơ theo các bước: Admin soạn hồ sơ → Kế toán lập nháp → Chờ khách xác nhận → Xuất chính thức.', 'Nhập lịch thanh toán (các đợt, % và hạn) để hệ thống nhắc thu.'] },
    { id: 'contract-acceptance', t: 'Ghi phát sinh nghiệm thu của hợp đồng (tăng / giảm)', k: 'phat sinh hop dong sua phat sinh nghiem thu tang giam gia tri hop dong dieu chinh hop dong', need: 'contracts', roles: ['admin', 'project_admin'], to: 'goku://contracts&hl=Giá trị hợp đồng & phát sinh nghiệm thu',
      s: ['Mở Hợp đồng → bấm vào hợp đồng cần sửa để mở ngăn chi tiết.', 'Kéo tới mục "Giá trị hợp đồng & phát sinh nghiệm thu" → "＋ Thêm dòng".', 'Chọn Tăng / Giảm, nhập nội dung, số lượng, đơn giá, % VAT → bấm "Lưu phát sinh".', 'Máy chủ tự tính lại giá trị HĐ, VAT, lịch thanh toán còn lại và giá trị Cơ hội của Sales.'] },
    { id: 'receipt-new', t: 'Lập phiếu thu khi khách thanh toán', k: 'lap phieu thu tao phieu thu khach thanh toan thu tien xac nhan phieu thu', need: 'receipts', to: 'goku://receipts?do=newReceipt',
      s: ['Mở Phiếu thu → "＋ Tạo phiếu thu".', 'Chọn hợp đồng, số tiền, ngày, hình thức thanh toán → Lưu (trạng thái Chờ xác nhận).', 'Kế toán xác nhận phiếu thu → công nợ, doanh số và hoa hồng tự cập nhật.'] },
    { id: 'payments-due', t: 'Xem hợp đồng sắp đến kỳ thanh toán / công nợ', k: 'cong no den han thanh toan dot thanh toan nhac thu tien qua han', need: 'contracts', to: 'goku://contracts',
      s: ['Hỏi trợ lý: "Hợp đồng sắp đến kỳ thanh toán tuần này" để xem tổng hợp.', 'Hoặc mở Hợp đồng, mở từng hợp đồng để xem lịch thanh toán và số đã thu.'] },
    { id: 'commission-policy', t: 'Cài chính sách hoa hồng Sales', k: 'chinh sach hoa hong ty le hoa hong cai hoa hong sales', roles: ['admin', 'bod', 'sales_director', 'accountant'], to: 'goku://dashboard/policy',
      s: ['Mở Tổng quan → thẻ "Chính sách hoa hồng".', 'Đặt tỷ lệ theo loại job / mức doanh số, ai được xem hoa hồng.', 'Hoa hồng từng người chỉ chính người đó, Kế toán chi trả và Ban giám đốc xem được.'] },
    { id: 'commission-view', t: 'Xem hoa hồng của tôi', k: 'xem hoa hong cua toi hoa hong thang nay bang hoa hong', roles: ['sales', 'sales_lead', 'sales_director', 'account_staff', 'account_lead', 'bod', 'accountant'], to: 'goku://dashboard/people',
      s: ['Hỏi trợ lý: "Hoa hồng tháng này của tôi".', 'Hoặc mở Tổng quan → "Doanh số nhân viên" để xem doanh số, hoa hồng dự kiến / đã đạt.'] },
    { id: 'mkt-commission', t: 'Xem hoa hồng Marketing', k: 'hoa hong marketing hoa hong mkt', roles: ['admin', 'bod', 'mkt_lead', 'mkt_staff'], to: 'goku://marketing/commission',
      s: ['Mở Phòng Marketing → thẻ "Hoa hồng".'] },
    { id: 'targets', t: 'Thiết lập mục tiêu doanh số (KPI) năm / tháng', k: 'muc tieu doanh so kpi thiet lap muc tieu target nam', roles: ['admin', 'bod', 'sales_director'], to: 'goku://dashboard/setup',
      s: ['Mở Tổng quan → "⚙ Thiết lập mục tiêu".', 'Nhập mục tiêu năm, phân bổ theo tháng và theo nhân viên → Lưu.'] },

    // ---- Dự án & việc
    { id: 'project-new', t: 'Tạo dự án, Epic, User Story, Task', k: 'tao du an moi epic user story task giao viec du an', need: 'projects', to: 'goku://projects/projects',
      s: ['Mở Dự án → thẻ "Dự án" → nút "Dự án" để tạo mới (Cơ hội Chốt cũng tự tạo dự án).', 'Mở dự án → thêm Epic, rồi User Story / Task trong Epic, giao người làm, deadline, point.', 'Thẻ "Task" / "User Story" xem toàn bộ; lọc theo người, trạng thái, sprint.'] },
    { id: 'project-sprint', t: 'Sprint, nhắc việc dự án và Gantt', k: 'sprint nhac viec du an gantt tien do du an deadline', need: 'projects', to: 'goku://projects/sprints',
      s: ['Mở Dự án → thẻ "Sprint" để xem việc theo tuần.', 'Nút "Nhắc việc & Sprint" (Admin/PM) cài giờ nhắc và độ dài sprint.', 'Mở một dự án để xem tiến độ, biểu đồ Gantt, task quá hạn.'] },
    { id: 'project-team', t: 'Đội sản xuất & nhân sự dự án', k: 'doi nhan su team san xuat phan cong', need: 'projects', to: 'goku://projects/people',
      s: ['Mở Dự án → thẻ "Đội & nhân sự".'] },
    { id: 'task-new', t: 'Tạo việc cần làm / nhắc việc', k: 'tao viec can lam nhiem vu moi todo nhac viec giao viec', to: 'goku://tasks?do=newTask',
      s: ['Mở Việc cần làm → "＋ Nhiệm vụ mới".', 'Nhập nội dung, hạn, người phụ trách, danh sách (Kinh doanh, Marketing…).', 'Việc đến hạn / quá hạn hiện trong bảng nhắc của trợ lý và thông báo.'] },

    // ---- Lịch công ty
    { id: 'room-book', t: 'Đặt phòng họp', k: 'dat phong hop phong hop hop dat lich hop meeting cuoc hop', to: 'goku://calendar?do=bookRoom',
      s: ['Mở Lịch công ty → "＋ Đặt phòng họp".', 'Chọn ngày, giờ, phòng (hoặc Họp trực tuyến), người tham gia – hệ thống báo trùng phòng / người bận.', 'Lưu: người tham gia nhận thông báo và lời nhắc trước giờ họp.', 'Xem lịch các phòng: Lịch công ty → chế độ xem "Phòng họp".'] },
    { id: 'room-view', t: 'Xem lịch phòng họp còn trống', k: 'lich phong hop phong trong xem phong hop', to: 'goku://calendar/rooms',
      s: ['Mở Lịch công ty → chế độ xem "Phòng họp" để xem các phòng theo ngày.'] },
    { id: 'event-new', t: 'Tạo sự kiện trên Lịch công ty', k: 'tao su kien lich cong ty them lich hen lich hen khach am lich', to: 'goku://calendar?do=newEvent',
      s: ['Mở Lịch công ty → "＋ Tạo sự kiện".', 'Nhập tiêu đề, ngày giờ, người liên quan → Lưu. Lịch hiển thị kèm âm lịch.'] },
    { id: 'room-admin', t: 'Thêm / sửa danh mục phòng họp, địa điểm', k: 'them phong hop danh muc phong hop dia diem sua phong', roles: ['admin'], to: 'goku://adminCenter/rooms',
      s: ['Mở Trung tâm quản trị → thẻ "Phòng họp".', 'Thêm địa điểm, phòng (sức chứa, loại phòng) hoặc ngừng dùng phòng.'] },

    // ---- Nơi làm việc
    { id: 'checkin', t: 'Chấm công (check-in / check-out) bằng GPS', k: 'cham cong check in check out diem danh gps vao ca ra ca', to: 'goku://workplace/gps',
      s: ['Mở Nơi làm việc → thẻ "Chấm công GPS" (hoặc thẻ điểm danh ở Tổng quan).', 'Cho phép định vị, bấm Check-in khi đến và Check-out khi về.', 'Quên chấm công: tạo đơn "Check-in / Check-out" bù ở thẻ "Các mẫu đơn".'] },
    { id: 'remind-me', t: 'Bật / tắt nhắc chấm công của riêng mình', k: 'nhac cham cong bat nhac cham cong tat nhac gio nhac check in nhac toi', to: 'goku://workplace/overview&hl=Nhắc tôi chấm công',
      s: ['Mở Nơi làm việc → thẻ "Tổng quan".', 'Ở thẻ điểm danh: bật công tắc "Nhắc tôi chấm công", bấm "Đổi giờ" để chọn giờ nhắc riêng.', 'HCNS bật / tắt nhắc cho cả công ty trong thẻ "Cấu hình".'] },
    { id: 'remind-config', t: 'Cài nhắc chấm công cho toàn công ty (HCNS)', k: 'cau hinh nhac cham cong bat nhac cham cong cong ty gio nhac check in check out hcns', roles: ['hr', 'admin'], to: 'goku://workplace/config&hl=Thông báo nhắc chấm công',
      s: ['Mở Nơi làm việc → thẻ "Cấu hình" → mục "Thông báo nhắc chấm công".', 'Chọn Bật, đặt giờ nhắc check-in / check-out → "Lưu cấu hình".', 'Bỏ qua ngày lễ, ngày nghỉ, người đã có đơn nghỉ được duyệt và người miễn chấm công.'] },
    { id: 'leave', t: 'Xin nghỉ phép / tạo đơn từ (tăng ca, công tác, vắng mặt, đề xuất chi)', k: 'xin nghi phep don nghi tao don tang ca cong tac vang mat de xuat chi don tu', to: 'goku://workplace/forms?do=newRequest',
      s: ['Mở Nơi làm việc → "＋ Tạo đơn mới" (hoặc thẻ "Các mẫu đơn").', 'Chọn loại đơn, ngày, lý do → Gửi. Đơn đi tới người duyệt (Trưởng phòng / HCNS).', 'Theo dõi trạng thái ở thẻ "Các mẫu đơn" (Chờ duyệt, Đã duyệt, Cần bổ sung).'] },
    { id: 'approve', t: 'Duyệt đơn từ của nhân viên', k: 'duyet don duyet nghi phep phe duyet don cho duyet', roles: ['hr', 'admin', 'bod', 'sales_director', 'sales_lead', 'mkt_lead', 'account_lead', 'production_lead'], to: 'goku://workplace/forms',
      s: ['Mở Nơi làm việc → thẻ "Các mẫu đơn", lọc "Chờ anh/chị duyệt".', 'Bấm vào đơn → Duyệt / Từ chối / Yêu cầu bổ sung lý do.'] },
    { id: 'timesheet', t: 'Bảng chấm công & xuất Excel', k: 'bang cham cong xuat excel tong hop cong ngay cong thang bang cong', to: 'goku://workplace/sheet',
      s: ['Mở Nơi làm việc → thẻ "Bảng chấm công", chọn tháng.', 'HCNS / BGĐ / Admin xem cả công ty và bấm Xuất Excel / CSV; nhân viên xem bảng của mình.'] },
    { id: 'leave-calendar', t: 'Lịch nghỉ công ty', k: 'lich nghi cong ty ai nghi hom nay lich nghi phep', to: 'goku://workplace/calendar',
      s: ['Mở Nơi làm việc → thẻ "Lịch nghỉ công ty" để xem ai nghỉ theo ngày / tháng.'] },
    { id: 'holidays', t: 'Khai báo ngày nghỉ lễ', k: 'ngay le nghi le tet khai bao ngay le them ngay nghi', roles: ['hr', 'admin'], to: 'goku://workplace/config&hl=Ngày lễ',
      s: ['Mở Nơi làm việc → thẻ "Cấu hình" → mục Ngày lễ.', 'Thêm ngày lễ (hoặc nhập nhanh lễ Việt Nam theo năm); ngày lễ có lương tự tính đủ công và hiện trên Lịch công ty.'] },
    { id: 'hr-profile', t: 'Hồ sơ nhân sự, số ngày phép năm', k: 'ho so nhan su phep nam so ngay phep mien cham cong', to: 'goku://workplace/profile',
      s: ['Mở Nơi làm việc → thẻ "Hồ sơ nhân sự" để xem công, phép của mình.', 'HCNS chỉnh hồ sơ, đánh dấu "Không phải chấm công", số ngày phép năm ở thẻ "Cấu hình".'] },
    { id: 'office-gps', t: 'Cài toạ độ văn phòng, ca làm việc', k: 'toa do van phong ban kinh gps ca lam viec gio vao ca gio ra ca', roles: ['hr', 'admin'], to: 'goku://workplace/config',
      s: ['Mở Nơi làm việc → thẻ "Cấu hình".', 'Nhập toạ độ văn phòng, bán kính hợp lệ, giờ vào / ra ca, ngày làm việc → Lưu cấu hình.'] },

    // ---- Marketing
    { id: 'mkt-plan', t: 'Lập và duyệt kế hoạch Marketing', k: 'ke hoach marketing duyet ke hoach chien dich ngan sach', roles: MKT, to: 'goku://marketing/plans',
      s: ['Mở Phòng Marketing → thẻ "Kế hoạch & duyệt" → tạo kế hoạch (kênh, ngân sách, mục tiêu Lead).', 'Gửi duyệt; Trưởng phòng / BGĐ duyệt hoặc trả lại.'] },
    { id: 'mkt-tasks', t: 'Giao việc Marketing', k: 'giao viec marketing viec mkt', roles: MKT, to: 'goku://marketing/tasks',
      s: ['Mở Phòng Marketing → thẻ "Giao việc" → tạo việc, chọn người, kênh, hạn.'] },
    { id: 'mkt-goals', t: 'Mục tiêu Marketing (Lead, khách hàng, doanh thu)', k: 'muc tieu marketing kpi marketing', roles: MKT, to: 'goku://marketing/goals',
      s: ['Mở Phòng Marketing → thẻ "Mục tiêu".'] },
    { id: 'email-mkt', t: 'Gửi Email Marketing', k: 'email marketing gui email chien dich email mau email', roles: MKT, to: 'goku://marketing/email',
      s: ['Mở Phòng Marketing → thẻ "Email Marketing".', 'Tạo danh sách người nhận, mẫu email, chiến dịch → gửi thử rồi gửi.'] },
    { id: 'hunter', t: 'AI Tìm khách hàng & Bảng tin dự án', k: 'ai tim khach hang bang tin du an chu dau tu quet tin hunter', roles: MKT, to: 'goku://marketing/hunter',
      s: ['Mở Phòng Marketing → thẻ "AI Tìm khách hàng".', 'Xem Bảng tin dự án, Dự án & chủ đầu tư; người có quyền bấm "Quét ngay" hoặc cài nguồn, lịch quét.'] },
    { id: 'lead-sources', t: 'Danh mục nguồn Lead & kênh', k: 'nguon lead kenh marketing danh muc nguon', roles: MKT, to: 'goku://marketing/catalog',
      s: ['Mở Phòng Marketing → thẻ "Nguồn Lead & kênh".'] },

    // ---- Zalo OA
    { id: 'zalo', t: 'Trả lời khách qua Zalo OA, mẫu trả lời', k: 'zalo oa tin nhan zalo mau tra loi hoi thoai zalo', need: 'zalo', to: 'goku://zalo/chat',
      s: ['Mở Zalo OA → thẻ "Hội thoại" để trả lời khách, gắn khách vào CRM.', 'Thẻ "Mẫu trả lời" để lưu câu trả lời nhanh.'] },
    { id: 'zalo-config', t: 'Kết nối / cấu hình Zalo OA', k: 'ket noi zalo oa cau hinh zalo oa', roles: ['admin'], to: 'goku://zalo/connection',
      s: ['Mở Zalo OA → thẻ "Cấu hình OA" (hoặc Cấu hình → Tích hợp & AI).'] },

    // ---- Quản trị
    { id: 'logo', t: 'Đổi logo, tên và mô tả công ty trên menu', k: 'doi logo thuong hieu ten cong ty brand mo ta menu trai doi ten crm', roles: ['admin'], to: 'goku://adminCenter/brand',
      s: ['Mở Trung tâm quản trị → thẻ "Thương hiệu".', 'Tải logo (PNG / SVG / WebP), nhập tên hiển thị và dòng mô tả → Lưu.', 'Mọi người dùng thấy thương hiệu mới sau khi tải lại trang.'] },
    { id: 'users', t: 'Thêm tài khoản nhân viên, đổi vai trò, khoá tài khoản', k: 'them tai khoan nhan vien moi tao user doi vai tro khoa tai khoan dat lai mat khau', roles: ['admin'], to: 'goku://adminCenter/users',
      s: ['Mở Trung tâm quản trị → "Nhân sự & tài khoản" (hoặc Cấu hình → Tài khoản & nhân sự → "＋ Thêm tài khoản").', 'Nhập họ tên, tên đăng nhập, vai trò, phòng / nhóm, mật khẩu tạm.', 'Sửa tài khoản để đổi vai trò, khoá, đặt lại mật khẩu.'] },
    { id: 'data-perm', t: 'Phân quyền dữ liệu (ai xem được gì)', k: 'phan quyen du lieu pham vi xem cua minh ca phong toan bo quyen truy cap', roles: ['admin'], to: 'goku://settings/perm',
      s: ['Mở Cấu hình → "Phân quyền dữ liệu".', 'Chọn "Theo vai trò" hoặc "Theo từng nhân viên", đặt mức Không xem / Của mình / Cả phòng / Toàn bộ cho từng phân hệ → "Lưu phân quyền".'] },
    { id: 'menu-perm', t: 'Ẩn / hiện menu theo phòng ban', k: 'an menu hien menu tuy bien menu phan quyen menu phong ban', roles: ADMIN_CENTER, to: 'goku://adminCenter/menu',
      s: ['Mở Trung tâm quản trị → "Tuỳ biến menu", chọn phòng ban rồi bật / tắt các mục.'] },
    { id: 'menu-order', t: 'Đổi thứ tự menu trái', k: 'thu tu menu sap xep menu', roles: ['admin'], to: 'goku://adminCenter/menuorder',
      s: ['Mở Trung tâm quản trị → "Thứ tự menu", kéo thả rồi Lưu.'] },
    { id: 'workflows', t: 'Quy trình & giai đoạn theo phòng ban', k: 'quy trinh giai doan buoc xu ly workflow', roles: ADMIN_CENTER, to: 'goku://adminCenter/workflows',
      s: ['Mở Trung tâm quản trị → "Quy trình", chọn phòng ban để chỉnh các bước.'] },
    { id: 'fields', t: 'Thêm trường dữ liệu tuỳ chỉnh', k: 'truong du lieu tuy chinh them truong custom field', roles: ADMIN_CENTER, to: 'goku://adminCenter/fields',
      s: ['Mở Trung tâm quản trị → "Trường dữ liệu" → thêm trường cho phòng ban.'] },
    { id: 'catalog', t: 'Danh mục dịch vụ, VAT, nguồn', k: 'danh muc dich vu vat thue danh muc he thong', roles: ['admin'], to: 'goku://adminCenter/catalog',
      s: ['Mở Trung tâm quản trị → "Danh mục hệ thống".'] },
    { id: 'modules', t: 'Xem phiên bản các modul', k: 'modul phien ban version cap nhat modul', roles: ['admin'], to: 'goku://adminCenter/modules',
      s: ['Mở Trung tâm quản trị → "Modul & phiên bản" (chỉ xem).'] },
    { id: 'audit', t: 'Nhật ký thay đổi, sao lưu dữ liệu', k: 'nhat ky audit sao luu backup tai ban sao luu csdl', roles: ['admin'], to: 'goku://adminCenter/audit',
      s: ['Mở Trung tâm quản trị → "Nhật ký & dữ liệu".', 'Tải bản sao lưu: Cấu hình → Hệ thống → "Tải bản sao lưu CSDL".'] },
    { id: 'assistant-admin', t: 'Cài đặt chung của trợ lý (tên mặc định, thời gian nhắc lại)', k: 'cau hinh tro ly ten mac dinh tro ly thoi gian nhac lai tam an loi nhac hinh dai dien mac dinh', roles: ['admin'], to: 'goku://adminCenter/overview&hl=Trợ lý AI · Thông báo công việc',
      s: ['Mở Trung tâm quản trị → kéo xuống mục "Trợ lý AI · Thông báo công việc".', 'Chọn hình đại diện mặc định, số phút tự nhắc lại sau khi tạm ẩn → Lưu.', 'Tên trợ lý mặc định đặt ở Cấu hình → "Ứng dụng & thông báo"; mỗi người có thể đặt tên riêng bằng nút ⚙ trong bảng trợ lý.'] },
    { id: 'reports', t: 'Báo cáo doanh thu, pipeline', k: 'bao cao doanh thu pipeline thong ke', roles: REPORTS, to: 'goku://reports',
      s: ['Mở Báo cáo để xem doanh thu, pipeline theo kỳ, phòng ban.'] },
    { id: 'notif', t: 'Xem thông báo', k: 'thong bao chuong xem thong bao', to: 'goku://notifications',
      s: ['Bấm Thông báo ở menu trái (hoặc chuông) để xem việc được giao, nhắc hạn, đơn từ, tin nhắn nhắc tên.'] }
  ];

  // Liên kết viết tay trong sổ tay có thể chứa dấu / khoảng trắng ở hl= → chuẩn hoá (mã hoá URL) một lần khi nạp
  function canon(to) {
    var m = String(to || '').match(/^(goku:\/\/[A-Za-z]+(?:\/[A-Za-z]+)?)(?:[?&](.*))?$/); if (!m) return to;
    var q = String(m[2] || '').split('&').filter(Boolean).map(function (kv) { var i = kv.indexOf('='); return i < 0 ? '' : kv.slice(0, i) + '=' + encodeURIComponent(kv.slice(i + 1)); }).filter(Boolean);
    return m[1] + (q.length ? '?' + q.join('&') : '');
  }
  E.forEach(function (e) { e.to = canon(e.to); });

  // ---------------------------------------------------------------- quyền
  /** ctx = { role, lv: function(key) → 'none'|'own'|'team'|'all' } */
  function pageAllowed(ctx, pg, tab) {
    var p = PAGES[pg]; if (!p || !ctx) return false;
    var role = ctx.role || '';
    if (p.roles && p.roles.indexOf(role) < 0) return false;
    if (p.test && !p.test(ctx)) return false;
    if (p.need && ctx.lv && ctx.lv(p.need) === 'none') return false;
    if (tab) {
      if (!p.tabs || !p.tabs[tab]) return false;
      if (p.tabRoles && p.tabRoles[tab] && p.tabRoles[tab].indexOf(role) < 0) return false;
    }
    return true;
  }
  function entryAllowed(ctx, e) {
    if (!e || !ctx) return false;
    if (e.roles && e.roles.indexOf(ctx.role || '') < 0) return false;
    if (e.need && ctx.lv && ctx.lv(e.need) === 'none') return false;
    var l = parseLink(e.to);
    return !l || l.kind !== 'page' || linkAllowed(ctx, l);
  }

  // ---------------------------------------------------------------- liên kết
  var PAGE_RE = /^goku:\/\/([A-Za-z]{2,20})(?:\/([A-Za-z]{2,20}))?(?:[?&]([^\s]*))?$/;
  var REC_RE = /^goku:\/\/rec\/([a-z]{3,10})\/([^\s/?#()<>"']{1,120})$/;
  /** goku://page/tab?do=x&hl=y → { kind:'page', page, tab, act, hl } | goku://rec/type/id → { kind:'rec', type, id, page } | null */
  function parseLink(url) {
    url = String(url || '').trim();
    if (url.length > 300) return null;
    var m = url.match(REC_RE);
    if (m) { if (!REC[m[1]]) return null; var id; try { id = decodeURIComponent(m[2]); } catch (e) { return null; } return { kind: 'rec', type: m[1], id: id, page: REC[m[1]] }; }
    m = url.match(PAGE_RE);
    if (!m || m[1] === 'rec' || !PAGES[m[1]]) return null;
    var out = { kind: 'page', page: m[1], tab: m[2] || '', act: '', hl: '' };
    String(m[3] || '').split('&').forEach(function (kv) {
      var i = kv.indexOf('='); if (i < 0) return;
      var k = kv.slice(0, i), v = kv.slice(i + 1); try { v = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (e) { v = ''; }
      if (k === 'do' && ACTIONS[v]) out.act = v;
      if (k === 'hl') out.hl = v.slice(0, 60);
    });
    return out;
  }
  function linkAllowed(ctx, l) {
    if (!l) return false;
    if (l.kind === 'rec') return pageAllowed(ctx, l.page);
    if (!pageAllowed(ctx, l.page, l.tab)) return false;
    if (l.act) { var a = ACTIONS[l.act]; if (a.roles && a.roles.indexOf(ctx.role || '') < 0) return false; }
    return true;
  }
  function recLink(type, id) { return REC[type] && id != null && String(id) !== '' ? 'goku://rec/' + type + '/' + encodeURIComponent(String(id)) : ''; }
  function pageLabel(l) {
    if (!l) return '';
    if (l.kind === 'rec') return (PAGES[l.page] || {}).label || '';
    var p = PAGES[l.page] || {}, t = l.tab && p.tabs ? p.tabs[l.tab] : '';
    return (p.label || l.page) + (t ? ' › ' + t : '');
  }

  // ---------------------------------------------------------------- tìm trong sổ tay
  var STOP = { la: 1, lam: 1, sao: 1, the: 1, nao: 1, o: 1, dau: 1, cach: 1, de: 1, toi: 1, minh: 1, em: 1, anh: 1, chi: 1, muon: 1, can: 1, co: 1, duoc: 1, khong: 1, va: 1, cua: 1, cho: 1, voi: 1, trong: 1, mot: 1, cac: 1, nhung: 1, huong: 1, dan: 1, giup: 1, hay: 1, nhu: 1, ra: 1, vao: 1, thi: 1, gi: 1, ai: 0, nay: 1, bang: 0 };
  function words(s) { return norm(s).replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(function (w) { return w && !STOP[w]; }); }
  /** Tìm mục sổ tay khớp câu hỏi (chỉ các mục người hỏi được dùng). Trả tối đa n mục, kèm điểm. */
  function search(q, ctx, n, all) {
    var ws = words(q); if (!ws.length) return [];
    var out = [];
    E.forEach(function (e) {
      if (!all && !entryAllowed(ctx, e)) return;
      var hay = ' ' + norm(e.t + ' ' + e.k).replace(/[^a-z0-9 ]+/g, ' ') + ' ', title = ' ' + norm(e.t).replace(/[^a-z0-9 ]+/g, ' ') + ' ';
      var sc = 0;
      ws.forEach(function (w) { if (hay.indexOf(' ' + w + ' ') >= 0) sc += w.length >= 4 ? 2 : 1; if (title.indexOf(' ' + w + ' ') >= 0) sc += 1; });
      // cụm 2 từ liền nhau trong câu hỏi khớp nguyên cụm → cộng thêm
      for (var i = 0; i + 1 < ws.length; i++) if (hay.indexOf(' ' + ws[i] + ' ' + ws[i + 1] + ' ') >= 0) sc += 3;
      if (sc >= 3) out.push({ e: e, score: sc });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    if (out.length) { var top = out[0].score; out = out.filter(function (x) { return x.score * 2 >= top; }); }
    if (out.length > 1 && out[0].score >= out[1].score * 2) out = out.slice(0, 1);
    out = out.slice(0, n || 3);
    var res = out.map(function (x) { return x.e; });
    res.top = out.length ? out[0].score : 0;
    return res;
  }
  /** Như search nhưng tách: mục được dùng (ok) và mục có trong sổ tay nhưng người hỏi KHÔNG có quyền (denied – chỉ nêu tên, không đưa liên kết) */
  function find(q, ctx, n) {
    var ok = search(q, ctx, n), seen = {}, all = search(q, ctx, n, true);
    ok.forEach(function (e) { seen[e.id] = 1; });
    var denied = all.filter(function (e) { return !seen[e.id] && !entryAllowed(ctx, e); });
    // mục bị chặn khớp RÕ hơn mục được dùng → nói rõ không có quyền, bỏ các mục được dùng khớp yếu
    if (denied.length && all.top > ok.top) return { ok: ok.top * 2 > all.top ? ok.slice() : [], denied: denied.slice(0, 2), top: all.top };
    return { ok: ok.slice(), denied: [], top: ok.top };
  }
  /** Dữ liệu 1 mục gửi cho AI / trình duyệt */
  function entryOut(e) { return { id: e.id, tieu_de: e.t, cac_buoc: e.s.slice(), lien_ket: e.to, mo_toi: pageLabel(parseLink(e.to)) }; }
  /** Câu trả lời theo luật cho câu hỏi hướng dẫn */
  function composeHelp(list) {
    if (!list.length) return '';
    var L = [];
    list.forEach(function (e, i) {
      if (i) L.push('');
      L.push('**' + e.t + '**');
      e.s.forEach(function (s, j) { L.push((j + 1) + '. ' + s); });
      L.push('[Mở ' + pageLabel(parseLink(e.to)) + '](' + e.to + ')');
    });
    return L.join('\n');
  }
  function byId(id) { for (var i = 0; i < E.length; i++) if (E[i].id === id) return E[i]; return null; }

  var api = { PAGES: PAGES, ACTIONS: ACTIONS, REC: REC, ENTRIES: E, norm: norm, pageAllowed: pageAllowed, entryAllowed: entryAllowed, parseLink: parseLink, linkAllowed: linkAllowed,
    recLink: recLink, pageLabel: pageLabel, search: search, find: find, entryOut: entryOut, composeHelp: composeHelp, byId: byId };
  if (typeof module !== 'undefined' && module && module.exports) module.exports.help = api; // máy chủ: core().help
  if (root) root.GokuAssistantHelp = api;
})(typeof window !== 'undefined' ? window : null);
