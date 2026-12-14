/* Goku CRM V5.20 · Cơ hội – danh sách
   - Thêm cột "Ngày tạo" (bảng) + ngày tạo trên thẻ Kanban (giữ tên cột "Khách hàng").
   - Bộ lọc theo THÁNG TẠO (dealMonthFilter).
   - Link nút Profile / Maptour (và thư mục báo giá) sửa được bởi Admin / BOD / Sales Director, lưu ở state.resourceLinks.
   Phần thuần (monthKey, monthOptions, matchMonth, safeUrl) kiểm thử ở test/deals-v520.test.js. */
(function (root) {
  'use strict';
  var ALL = 'Tất cả tháng';
  function monthKey(d) { var s = String((d && (d.created || d.createdAt)) || '').slice(0, 7); return /^\d{4}-\d{2}$/.test(s) ? s : ''; }
  function monthOptions(deals) {
    var set = {}; (deals || []).forEach(function (d) { var k = monthKey(d); if (k) set[k] = 1; });
    return Object.keys(set).sort().reverse();
  }
  function matchMonth(d, m) { return !m || m === ALL || monthKey(d) === m; }
  function safeUrl(u) { u = String(u || '').trim(); return /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : ''; }
  function fmtDate(d) { var s = String((d && (d.created || d.createdAt)) || '').slice(0, 10); var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return m ? m[3] + '/' + m[2] + '/' + m[1] : '—'; }
  var api = { ALL: ALL, monthKey: monthKey, monthOptions: monthOptions, matchMonth: matchMonth, safeUrl: safeUrl, fmtDate: fmtDate };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  if (typeof window === 'undefined') return;
  var W = window; W.dealMonthFilter = W.dealMonthFilter || ALL; W.g520Deals = api;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  try {
    var prevFiltered = W.filteredList;
    if (typeof prevFiltered === 'function') W.filteredList = function (kind) { var r = prevFiltered.apply(this, arguments); return kind === 'deal' ? r.filter(function (d) { return matchMonth(d, W.dealMonthFilter); }) : r; };
    var prevListing = W.listing;
    if (typeof prevListing === 'function') W.listing = function (kind) {
      var html = prevListing.apply(this, arguments); if (kind !== 'deal') return html;
      var before = '<select class="field" onchange="dealStatusFilter=this.value;render()">'; var i = html.indexOf(before);
      if (i >= 0) {
        var opts = [ALL].concat(monthOptions(state.deals)).map(function (m) { var lab = m === ALL ? m : 'Tháng ' + m.slice(5) + '/' + m.slice(0, 4); return '<option value="' + m + '"' + (m === W.dealMonthFilter ? ' selected' : '') + '>' + lab + '</option>'; }).join('');
        html = html.slice(0, i) + '<select class="field g520-month" onchange="dealMonthFilter=this.value;render()" title="Lọc theo tháng tạo cơ hội">' + opts + '</select>' + html.slice(i);
      }
      html = html.replace(/(openItem\('deal',(\d+)\)"[\s\S]*?<div class="legend">)([^<]*)(<\/div>)/g, function (_, a, id, txt, z) {
        var d = (state.deals || []).find(function (x) { return String(x.id) === id; });
        return a + txt + ' · tạo ' + fmtDate(d) + z;
      });
      return html;
    };
    var prevTable = W.dealsTable;
    if (typeof prevTable === 'function') W.dealsTable = function (arr) {
      var html = prevTable.apply(this, arguments);
      html = html.replace('<th>Trạng thái</th>', '<th>Trạng thái</th><th>Ngày tạo</th>'); // V5.21: giữ nguyên tên cột "Khách hàng"
      return addDate(html, arr);
    };
    function addDate(html, arr) {
      // chèn ô Ngày tạo ngay sau ô Trạng thái (ô thứ 8) của từng dòng
      return html.replace(/<tr class="click" onclick="openItem\('deal',(\d+)\)">([\s\S]*?)<\/tr>/g, function (m, id, inner) {
        var cells = inner.match(/<td[\s\S]*?<\/td>/g) || []; if (cells.length < 8) return m;
        var d = (state.deals || []).find(function (x) { return String(x.id) === id; });
        cells.splice(8, 0, '<td>' + esc(fmtDate(d)) + '</td>');
        return '<tr class="click" onclick="openItem(\'deal\',' + id + ')">' + cells.join('') + '</tr>';
      });
    }
  } catch (e) { console.warn('[v520 deals]', e); }

  // ---- Link Profile / Maptour sửa được ----
  var EDITORS = ['admin', 'bod', 'sales_director'];
  function links() { var r = state.resourceLinks; return r && typeof r === 'object' ? r : {}; }
  function applyLinks() {
    var box = document.querySelector('.v27-resources'); if (!box) return;
    var L = links(), p = safeUrl(L.profile), t = safeUrl(L.tour);
    var a = box.querySelector('.v27-resource-primary'); if (a && p) a.setAttribute('href', p);
    var b = box.querySelectorAll('a.v27-resource'); if (b[1] && t) b[1].setAttribute('href', t);
    var role = (W.GOKU && GOKU.user && GOKU.user.role) || '';
    if (EDITORS.indexOf(role) >= 0 && !box.querySelector('.g520-edit')) {
      var wrap = box.querySelector('.v27-resource-links'); if (!wrap) return;
      var bt = document.createElement('button'); bt.className = 'v27-resource g520-edit'; bt.type = 'button'; bt.textContent = '✎ Sửa link';
      bt.onclick = openEdit; wrap.appendChild(bt);
    }
  }
  function openEdit() {
    var L = links(), old = document.getElementById('g520-links'); if (old) old.remove();
    var el = document.createElement('div'); el.id = 'g520-links'; el.className = 'g520-modalbg';
    el.innerHTML = '<div class="g520-modal"><h3>Link tài liệu & thư mục báo giá</h3><label>Profile Goku<input id="g520-p" value="' + esc(L.profile || '') + '" placeholder="https://…"></label><label>Maptour360<input id="g520-t" value="' + esc(L.tour || '') + '" placeholder="https://…"></label><label>Thư mục báo giá (Google Drive)<input id="g520-q" value="' + esc(L.quoteFolder || '') + '" placeholder="https://drive.google.com/drive/folders/…"></label><p class="g520-hint">Để trống = dùng link mặc định. Chỉ nhận link http(s).</p><div class="g520-row"><button type="button" class="btn" id="g520-x">Huỷ</button><button type="button" class="btn primary" id="g520-s">Lưu</button></div></div>';
    document.body.appendChild(el);
    el.querySelector('#g520-x').onclick = function () { el.remove(); };
    el.querySelector('#g520-s').onclick = function () {
      var v = { profile: el.querySelector('#g520-p').value, tour: el.querySelector('#g520-t').value, quoteFolder: el.querySelector('#g520-q').value };
      for (var k in v) { if (v[k].trim() && !safeUrl(v[k])) { alert('Link không hợp lệ: ' + k); return; } v[k] = safeUrl(v[k]); }
      state.resourceLinks = v; try { save(); } catch (e) { } el.remove(); try { render(); } catch (e) { }
    };
  }
  if (W.GOKU) { GOKU.afterRender = GOKU.afterRender || []; GOKU.afterRender.push(applyLinks); }
})(typeof window !== 'undefined' ? window : globalThis);
