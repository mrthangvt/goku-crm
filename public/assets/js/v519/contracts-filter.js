/* Goku CRM V5.19 · Danh sách Hợp đồng: bộ lọc nhiều điều kiện (kiểu Lark) + sắp xếp theo thời gian / số tiền.
   - Lọc: "Thoả mãn TẤT CẢ / BẤT KỲ điều kiện sau", mỗi điều kiện = Trường + Phép so sánh + Giá trị
     (ví dụ  Số tiền còn lại  >  0  để tìm các job còn công nợ).
   - Sắp xếp: nhiều tiêu chí; Ngày ký "từ xa đến gần" (cũ → mới) hoặc "từ gần đến xa" (mới → cũ). Ô trống luôn xuống cuối.
   - Phần tính toán là HÀM THUẦN (chạy được ở Node để kiểm thử); phần giao diện chỉ chạy trong trình duyệt.
   - Trang danh sách (modul Doanh thu, v32/revenue.js) gọi: G.contractFilter.apply / buttons / panel.
   - Lựa chọn được nhớ theo từng người dùng trong trình duyệt (localStorage, bọc try/catch). */
(function (root) {
  'use strict';
  var list = function (v) { return Array.isArray(v) ? v : []; };
  var num = function (v) { return Number(v) || 0; };
  var d10 = function (s) { var v = String(s || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; };
  var fold = function (s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim(); };
  /** Số kiểu Việt Nam: "1.234.567" / "1.234,5" / "-200" → số; không hợp lệ → NaN */
  function parseNum(v) { var s = String(v == null ? '' : v).trim().replace(/\s/g, ''); if (s === '') return NaN; s = s.replace(/\./g, '').replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN; }

  var INV = [['inv', 'Có hoá đơn'], ['none', 'Không hoá đơn']];
  /** Loại dự án theo hoá đơn: 'none' nếu hợp đồng không xuất hoá đơn (hoặc không ký HĐ – thanh toán cá nhân) */
  function invKind(c) { return c && (c.invoiceRequired === false || c.contractType === 'nocontract') ? 'none' : 'inv'; }
  var paidOf = function (c, x) { return x && typeof x.paid === 'function' ? num(x.paid(c)) : 0; };
  /** Số tiền còn lại = Sau VAT − Đã thu (hợp đồng Đã huỷ = 0; thu thừa cho số âm) */
  function leftOf(c, x) { return c.status === 'Đã huỷ' || c.pendingDelete === true || fold(c.status) === 'da huy' ? 0 : num(c.total) - paidOf(c, x); }

  // type: text | num | date | enum
  var FIELDS = [
    { id: 'code', label: 'Mã HĐ', type: 'text', sort: true, get: function (c) { return c.code || ''; } },
    { id: 'quote', label: 'Quote', type: 'text', get: function (c) { return c.quote || ''; } },
    { id: 'customer', label: 'Khách hàng', type: 'text', sort: true, get: function (c) { return c.customer || ''; } },
    { id: 'name', label: 'Tên dự án', type: 'text', get: function (c) { return c.name || ''; } },
    { id: 'projType', label: 'Loại dự án', type: 'enum', get: function (c) { return invKind(c); }, opts: function () { return INV; } },
    { id: 'ctype', label: 'Hình thức', type: 'enum', get: function (c) { return c.contractType === 'nocontract' ? 'nocontract' : 'contract'; }, opts: function () { return [['contract', 'Hợp đồng'], ['nocontract', 'Không ký HĐ – thanh toán cá nhân']]; } },
    { id: 'sales', label: 'Sales', type: 'text', sort: true, get: function (c) { return c.sales || ''; } },
    { id: 'account', label: 'Account', type: 'text', sort: true, get: function (c, x) { return String((x && typeof x.account === 'function' ? x.account(c) : c.account) || ''); } },
    { id: 'status', label: 'Trạng thái', type: 'enum', get: function (c) { return c.pendingDelete === true ? 'Chờ xoá' : (c.status || ''); }, opts: function (x) { return list(x && x.statuses).concat(['Chờ xoá']).filter(function (s, i, a) { return a.indexOf(s) === i; }).map(function (s) { return [s, s]; }); } }, // V5.22: + Chờ xoá
    { id: 'step', label: 'Hồ sơ · Kế toán', type: 'enum', get: function (c, x) { return x && typeof x.step === 'function' ? (x.step(c) || '') : ''; }, opts: function (x) { return list(x && x.steps); } },
    { id: 'docs', label: 'Hồ sơ hoàn thiện', type: 'enum', get: function (c) { return c.docsComplete === true ? 'yes' : 'no'; }, opts: function () { return [['yes', 'Đã hoàn thiện'], ['no', 'Chưa hoàn thiện']]; } },
    { id: 'signDate', label: 'Ngày ký', type: 'date', sort: true, get: function (c) { return d10(c.signDate); } },
    { id: 'start', label: 'Ngày bắt đầu', type: 'date', sort: true, get: function (c) { return d10(c.start); } },
    { id: 'end', label: 'Ngày kết thúc / bàn giao', type: 'date', sort: true, get: function (c) { return d10(c.end); } },
    { id: 'createdAt', label: 'Ngày tạo', type: 'date', sort: true, get: function (c) { return d10(c.createdAt); } },
    { id: 'value', label: 'Giá trị trước VAT', type: 'num', sort: true, get: function (c) { return num(c.value); } },
    { id: 'total', label: 'Giá trị sau VAT', type: 'num', sort: true, get: function (c) { return num(c.total); } },
    { id: 'paid', label: 'Đã thu', type: 'num', sort: true, get: function (c, x) { return paidOf(c, x); } },
    { id: 'left', label: 'Số tiền còn lại', type: 'num', sort: true, get: function (c, x) { return leftOf(c, x); } },
    { id: 'overdue', label: 'Quá hạn thanh toán', type: 'num', get: function (c, x) { return x && typeof x.overdue === 'function' ? num(x.overdue(c)) : 0; } },
    { id: 'progress', label: 'Tiến độ thu (%)', type: 'num', get: function (c, x) { var t = num(c.total); return t > 0 ? Math.round(paidOf(c, x) / t * 1000) / 10 : 0; } }
  ];
  var BY = {}; FIELDS.forEach(function (f) { BY[f.id] = f; });
  var OPS = {
    text: [['contains', 'chứa'], ['ncontains', 'không chứa'], ['eq', 'là'], ['ne', 'không là'], ['empty', 'trống'], ['nempty', 'không trống']],
    num: [['eq', '='], ['ne', '≠'], ['gt', '>'], ['ge', '≥'], ['lt', '<'], ['le', '≤']],
    date: [['eq', 'là'], ['lt', 'trước'], ['le', 'trước hoặc bằng'], ['gt', 'sau'], ['ge', 'sau hoặc bằng'], ['empty', 'trống'], ['nempty', 'không trống']],
    enum: [['eq', 'là'], ['ne', 'không là'], ['empty', 'trống'], ['nempty', 'không trống']]
  };
  var DEF_OP = { text: 'contains', num: 'gt', date: 'eq', enum: 'eq' };
  var NOVAL = { empty: 1, nempty: 1 };

  function blank(c, F, x) { var v = F.get(c, x); return v === '' || v == null; }
  /** Điều kiện đã nhập đủ chưa (chưa đủ → bỏ qua, danh sách không bị trống khi đang nhập dở) */
  function ready(cond) {
    var F = BY[cond && cond.f]; if (!F) return false;
    if (NOVAL[cond.op]) return true;
    if (F.type === 'num') return !isNaN(parseNum(cond.v));
    return String(cond.v == null ? '' : cond.v).trim() !== '';
  }
  function test(c, cond, x) {
    var F = BY[cond.f]; if (!F || !ready(cond)) return true;
    var op = cond.op, val = F.get(c, x);
    if (op === 'empty') return blank(c, F, x);
    if (op === 'nempty') return !blank(c, F, x);
    if (F.type === 'text') {
      var a = fold(val), b = fold(cond.v);
      return op === 'contains' ? a.indexOf(b) >= 0 : op === 'ncontains' ? a.indexOf(b) < 0 : op === 'eq' ? a === b : op === 'ne' ? a !== b : true;
    }
    if (F.type === 'enum') { var ea = fold(val), eb = fold(cond.v); return op === 'eq' ? ea === eb : op === 'ne' ? ea !== eb : true; } // V5.22: không phân biệt dấu / cách gõ "huỷ" – "hủy"
    if (F.type === 'date') {
      var dv = d10(cond.v); if (!dv) return true;
      if (!val) return false;
      return op === 'eq' ? val === dv : op === 'lt' ? val < dv : op === 'le' ? val <= dv : op === 'gt' ? val > dv : op === 'ge' ? val >= dv : true;
    }
    var n = parseNum(cond.v), v = num(val), eps = 0.0001; // làm tròn nhẹ để tránh sai số số thực khi so sánh = / ≠
    return op === 'eq' ? Math.abs(v - n) < eps : op === 'ne' ? Math.abs(v - n) >= eps : op === 'gt' ? v > n + eps : op === 'ge' ? v >= n - eps : op === 'lt' ? v < n - eps : op === 'le' ? v <= n + eps : true;
  }
  /** Lọc theo các điều kiện; logic 'and' (tất cả) | 'or' (bất kỳ). Không có điều kiện hợp lệ → giữ nguyên */
  function filterRows(rows, conds, logic, x) {
    var cs = list(conds).filter(ready);
    if (!cs.length) return list(rows).slice();
    return list(rows).filter(function (c) {
      return logic === 'or' ? cs.some(function (k) { return test(c, k, x); }) : cs.every(function (k) { return test(c, k, x); });
    });
  }
  /** Sắp xếp ổn định theo nhiều tiêu chí [{ f, dir: 'asc' | 'desc' }]; ô trống luôn nằm cuối */
  function sortRows(rows, sorts, x) {
    var ss = list(sorts).filter(function (s) { return BY[s && s.f]; });
    var arr = list(rows).map(function (c, i) { return { c: c, i: i, k: ss.map(function (s) { return BY[s.f].get(c, x); }) }; });
    if (!ss.length) return arr.map(function (r) { return r.c; });
    arr.sort(function (A, B) {
      for (var j = 0; j < ss.length; j++) {
        var a = A.k[j], b = B.k[j], ea = a === '' || a == null, eb = b === '' || b == null;
        if (ea || eb) { if (ea && eb) continue; return ea ? 1 : -1; }
        var r = BY[ss[j].f].type === 'text' ? String(a).localeCompare(String(b), 'vi', { sensitivity: 'base', numeric: true }) : (a < b ? -1 : a > b ? 1 : 0);
        if (r) return ss[j].dir === 'desc' ? -r : r;
      }
      return A.i - B.i;
    });
    return arr.map(function (r) { return r.c; });
  }
  function normState(s) {
    s = s && typeof s === 'object' ? s : {};
    var conds = list(s.conds).filter(function (k) { return k && BY[k.f]; }).slice(0, 10).map(function (k) {
      var t = BY[k.f].type, ok = OPS[t].some(function (o) { return o[0] === k.op; });
      return { f: k.f, op: ok ? k.op : DEF_OP[t], v: k.v == null ? '' : String(k.v) };
    });
    var sorts = list(s.sorts).filter(function (k) { return k && BY[k.f] && BY[k.f].sort; }).slice(0, 3).map(function (k) { return { f: k.f, dir: k.dir === 'desc' ? 'desc' : 'asc' }; });
    return { logic: s.logic === 'or' ? 'or' : 'and', conds: conds, sorts: sorts };
  }
  function apply(rows, st, x) { st = normState(st); return sortRows(filterRows(rows, st.conds, st.logic, x), st.sorts, x); }

  /** V5.21 – tab Chờ xác nhận / Chờ thanh toán (theo Lark).
      Có HĐ: Chờ xác nhận = Kế toán đã lập HĐN gửi xác nhận (bước "confirming"); Chờ thanh toán = đã xuất hoá đơn chính thức (bước "official").
      Không HĐ: Chờ xác nhận = đã ký nghiệm thu nhưng chưa gửi ĐNTT; Chờ thanh toán = đã lập / gửi ĐNTT. Luôn yêu cầu còn công nợ. */
  function tabOf(c, x) {
    if (!c || c.status === 'Đã huỷ' || leftOf(c, x) <= 0) return '';
    var m = c.payMilestones || {}, dntt = d10(m.dnttDate) || d10(m.dnttReceived), acc = d10(m.acceptanceDate);
    if (invKind(c) === 'inv') return c.accStep === 'confirming' ? 'confirm' : c.accStep === 'official' ? 'pay' : '';
    return dntt ? 'pay' : acc ? 'confirm' : '';
  }
  var TABS = [['all', 'Tất cả'], ['confirm', 'Chờ xác nhận'], ['pay', 'Chờ thanh toán']];
  var API = { tabOf: tabOf, TABS: TABS, FIELDS: FIELDS, OPS: OPS, invKind: invKind, leftOf: leftOf, parseNum: parseNum, ready: ready, test: test, filterRows: filterRows, sortRows: sortRows, normState: normState, applyState: apply };
  if (typeof module === 'object' && module && module.exports) { module.exports = API; return; }

  // ======================================================================= GIAO DIỆN (trình duyệt)
  var G = root.GOKU; if (!G) { root.GokuContractFilterCore = API; return; }
  var E = G.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); };
  var S = normState(null), tab = 'all', tabN = { confirm: 0, pay: 0 }, open = '', info = { before: 0, after: 0 }, loaded = false, lastCtx = null;
  var key = function () { return 'goku.cfilter.v519.' + String((G.user && (G.user.id || G.user.username)) || 'demo'); };
  function load() { if (loaded) return; loaded = true; try { var s = root.localStorage && root.localStorage.getItem(key()); if (s) S = normState(JSON.parse(s)); } catch (e) {} }
  function keep() { try { if (root.localStorage) root.localStorage.setItem(key(), JSON.stringify(S)); } catch (e) {} }
  function redraw() { keep(); if (typeof root.render === 'function') root.render(); }
  var activeConds = function () { return S.conds.filter(ready); };
  var dirLabel = function (type, dir) { return type === 'date' ? (dir === 'asc' ? 'Từ xa đến gần (cũ → mới)' : 'Từ gần đến xa (mới → cũ)') : type === 'text' ? (dir === 'asc' ? 'A → Z' : 'Z → A') : (dir === 'asc' ? 'Nhỏ → lớn' : 'Lớn → nhỏ'); };

  function applyUi(rows, x) {
    load(); lastCtx = x || {};
    var out; try { out = apply(rows, S, x); } catch (e) { console.error('[contracts filter]', e); out = list(rows); }
    tabN = { confirm: 0, pay: 0 }; out.forEach(function (c) { var t = tabOf(c, x); if (t) tabN[t]++; });
    if (tab !== 'all') out = out.filter(function (c) { return tabOf(c, x) === tab; });
    info = { before: list(rows).length, after: out.length };
    return out;
  }
  function tabs() {
    return '<div class="c521-tabs" role="tablist">' + TABS.map(function (t) { var n = t[0] === 'all' ? '' : ' <b>' + tabN[t[0]] + '</b>'; return '<button type="button" role="tab" class="c521-tab' + (tab === t[0] ? ' on' : '') + '" onclick="c519F(\'tab\',\'' + t[0] + '\')">' + t[1] + n + '</button>'; }).join('') + '</div>';
  }
  function buttons() {
    load();
    var nf = activeConds().length, ns = S.sorts.length;
    var b = function (id, label, n) { return '<button type="button" class="ghost c519-btn' + (open === id ? ' on' : '') + (n ? ' has' : '') + '" onclick="c519F(\'toggle\',\'' + id + '\')">' + label + (n ? ' <b>' + n + '</b>' : '') + '</button>'; };
    return '<span class="c519-btns">' + b('f', '⚲ Bộ lọc', nf) + b('s', '⇅ Sắp xếp', ns) + '</span>';
  }
  function fieldSel(cur, sortOnly, handler) {
    return '<select class="field c519-f" onchange="' + handler + '">' + FIELDS.filter(function (f) { return !sortOnly || f.sort; }).map(function (f) { return '<option value="' + f.id + '"' + (f.id === cur ? ' selected' : '') + '>' + E(f.label) + '</option>'; }).join('') + '</select>';
  }
  function valueInput(k, i) {
    var F = BY[k.f];
    if (NOVAL[k.op]) return '<span class="c519-na"></span>';
    var h = 'c519F(\'cond\',' + i + ',\'v\',this.value)';
    if (F.type === 'enum') {
      var o = F.opts(lastCtx || {});
      if (k.v && !o.some(function (p) { return String(p[0]) === String(k.v); })) o = o.concat([[k.v, k.v]]);
      return '<select class="field c519-v" onchange="' + h + '"><option value="">— Chọn —</option>' + o.map(function (p) { return '<option value="' + E(p[0]) + '"' + (String(p[0]) === String(k.v) ? ' selected' : '') + '>' + E(p[1]) + '</option>'; }).join('') + '</select>';
    }
    if (F.type === 'date') return '<input class="field c519-v" type="date" value="' + E(k.v) + '" onchange="' + h + '">';
    if (F.type === 'num') return '<input class="field c519-v" type="text" inputmode="decimal" placeholder="Nhập số, vd 0" value="' + E(k.v) + '" onchange="' + h + '">';
    var dl = (F.id === 'sales' || F.id === 'account') ? 'c519dl-' + F.id : '';
    return '<input class="field c519-v" type="text" placeholder="Nhập nội dung" value="' + E(k.v) + '"' + (dl ? ' list="' + dl + '"' : '') + ' onchange="' + h + '">';
  }
  function panel(opt) {
    load(); opt = opt || {};
    if (open === 'f') {
      var h = '<div class="c519-pnl" id="c519-pnl"><div class="c519-hd">Hiển thị hợp đồng thoả mãn <select class="field c519-logic" onchange="c519F(\'logic\',this.value)"><option value="and"' + (S.logic === 'and' ? ' selected' : '') + '>TẤT CẢ</option><option value="or"' + (S.logic === 'or' ? ' selected' : '') + '>BẤT KỲ</option></select> điều kiện sau</div>';
      if (!S.conds.length) h += '<p class="c519-empty">Chưa có điều kiện. Bấm “＋ Thêm điều kiện”, ví dụ <b>Số tiền còn lại &gt; 0</b> để tìm các job còn công nợ.</p>';
      S.conds.forEach(function (k, i) {
        var F = BY[k.f];
        h += '<div class="c519-row">' + fieldSel(k.f, false, 'c519F(\'cond\',' + i + ',\'f\',this.value)') +
          '<select class="field c519-op" onchange="c519F(\'cond\',' + i + ',\'op\',this.value)">' + OPS[F.type].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === k.op ? ' selected' : '') + '>' + E(o[1]) + '</option>'; }).join('') + '</select>' +
          valueInput(k, i) + '<button type="button" class="ghost c519-x" title="Xoá điều kiện" aria-label="Xoá điều kiện" onclick="c519F(\'delc\',' + i + ')">✕</button></div>';
      });
      h += '<div class="c519-ft"><button type="button" class="ghost" onclick="c519F(\'addc\')"' + (S.conds.length >= 10 ? ' disabled' : '') + '>＋ Thêm điều kiện</button>' +
        '<button type="button" class="ghost" onclick="c519F(\'preset\',\'debt\')">Còn công nợ</button>' +
        (S.conds.length ? '<button type="button" class="ghost" onclick="c519F(\'clearc\')">Xoá bộ lọc</button>' : '') +
        '<span class="c519-cnt">' + (activeConds().length ? 'Đang lọc: <b>' + info.after + '</b> / ' + info.before + ' hợp đồng' : '') + '</span></div>';
      var yr = opt.year && opt.year !== 'all' ? opt.year : '';
      if (yr && activeConds().length) h += '<div class="c519-hint">Đang giới hạn theo bộ lọc thời gian của trang (' + E(opt.label || yr) + '). Để tìm công nợ của mọi năm: <button type="button" class="ghost g32-sm" onclick="c519F(\'allyears\')">Xem tất cả năm</button></div>';
      return h + '<datalist id="c519dl-sales">' + (opt.sales || []).map(function (n) { return '<option value="' + E(n) + '">'; }).join('') + '</datalist><datalist id="c519dl-account">' + (opt.accounts || []).map(function (n) { return '<option value="' + E(n) + '">'; }).join('') + '</datalist></div>';
    }
    if (open === 's') {
      var s = '<div class="c519-pnl" id="c519-pnl"><div class="c519-hd">Sắp xếp danh sách hợp đồng</div><div class="c519-quick">Nhanh: ' +
        '<button type="button" class="ghost" onclick="c519F(\'preset\',\'old\')">Ngày ký: xa → gần</button><button type="button" class="ghost" onclick="c519F(\'preset\',\'new\')">Ngày ký: gần → xa</button><button type="button" class="ghost" onclick="c519F(\'preset\',\'left\')">Còn lại: lớn → nhỏ</button>' +
        (S.sorts.length ? '<button type="button" class="ghost" onclick="c519F(\'clears\')">Về thứ tự mặc định</button>' : '') + '</div>';
      S.sorts.forEach(function (k, i) {
        var F = BY[k.f];
        s += '<div class="c519-row"><span class="c519-by">' + (i ? 'Rồi theo' : 'Theo') + '</span>' + fieldSel(k.f, true, 'c519F(\'sort\',' + i + ',\'f\',this.value)') +
          '<select class="field c519-dir" onchange="c519F(\'sort\',' + i + ',\'dir\',this.value)"><option value="asc"' + (k.dir === 'asc' ? ' selected' : '') + '>' + E(dirLabel(F.type, 'asc')) + '</option><option value="desc"' + (k.dir === 'desc' ? ' selected' : '') + '>' + E(dirLabel(F.type, 'desc')) + '</option></select>' +
          '<button type="button" class="ghost c519-x" title="Xoá tiêu chí" aria-label="Xoá tiêu chí" onclick="c519F(\'dels\',' + i + ')">✕</button></div>';
      });
      return s + '<div class="c519-ft"><button type="button" class="ghost" onclick="c519F(\'adds\')"' + (S.sorts.length >= 3 ? ' disabled' : '') + '>＋ Thêm tiêu chí</button><span class="c519-cnt">Ô chưa có dữ liệu luôn nằm cuối danh sách.</span></div></div>';
    }
    return '';
  }

  root.c519F = function (act, a, b, c) {
    if (act === 'tab') { tab = TABS.some(function (t) { return t[0] === a; }) ? a : 'all'; return redraw(); }
    load();
    if (act === 'toggle') { open = open === a ? '' : a; if (typeof root.render === 'function') root.render(); return; }
    if (act === 'allyears') { if (typeof root.g591P === 'function') root.g591P('c', 'year', 'all'); return; }
    if (act === 'logic') S.logic = a === 'or' ? 'or' : 'and';
    else if (act === 'addc') { if (S.conds.length < 10) S.conds.push({ f: 'left', op: 'gt', v: '0' }); }
    else if (act === 'delc') S.conds.splice(+a, 1);
    else if (act === 'clearc') S.conds = [];
    else if (act === 'cond') {
      var k = S.conds[+a]; if (!k) return;
      if (b === 'f') { var t0 = BY[k.f].type; k.f = c; var t1 = BY[k.f].type; if (t0 !== t1 || !OPS[t1].some(function (o) { return o[0] === k.op; })) k.op = DEF_OP[t1]; k.v = ''; }
      else if (b === 'op') k.op = c;
      else k.v = String(c == null ? '' : c);
    }
    else if (act === 'preset') {
      if (a === 'debt') { S.logic = 'and'; S.conds = S.conds.filter(function (k2) { return k2.f !== 'left'; }); S.conds.push({ f: 'left', op: 'gt', v: '0' }); }
      else if (a === 'old') S.sorts = [{ f: 'signDate', dir: 'asc' }];
      else if (a === 'new') S.sorts = [{ f: 'signDate', dir: 'desc' }];
      else if (a === 'left') S.sorts = [{ f: 'left', dir: 'desc' }];
    }
    else if (act === 'adds') { if (S.sorts.length < 3) S.sorts.push({ f: 'signDate', dir: 'asc' }); }
    else if (act === 'dels') S.sorts.splice(+a, 1);
    else if (act === 'clears') S.sorts = [];
    else if (act === 'sort') { var s = S.sorts[+a]; if (!s) return; if (b === 'f') s.f = c; else s.dir = c === 'desc' ? 'desc' : 'asc'; }
    S = normState(S);
    open = (act === 'addc' || act === 'delc' || act === 'clearc' || act === 'cond' || act === 'logic' || (act === 'preset' && a === 'debt')) ? 'f' : 's';
    redraw();
  };
  // V5.22: điều kiện NGÀY trong bộ lọc → trang bỏ qua bộ lọc năm ký; đếm kết quả ngoài kỳ (không đổi số liệu tab); xoá hết bộ lọc
  function hasDateCond() { load(); return activeConds().some(function (k) { return BY[k.f] && BY[k.f].type === 'date'; }); }
  function count(rows, x) { load(); var out = apply(rows, S, x); if (tab !== 'all') out = out.filter(function (c) { return tabOf(c, x) === tab; }); return out.length; }
  function reset() { load(); S = normState({ sorts: S.sorts }); tab = 'all'; open = ''; keep(); }
  G.contractFilter = { apply: applyUi, buttons: buttons, tabs: tabs, tab: function () { return tab; }, panel: panel, core: API, state: function () { load(); return S; }, hasDateCond: hasDateCond, count: count, reset: reset };
})(typeof window !== 'undefined' ? window : globalThis);
