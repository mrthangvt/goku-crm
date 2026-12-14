/* Goku CRM V3.2 · Đồng bộ dữ liệu dùng chung với máy chủ
   - Mỗi lần save(): so sánh từng khoá với bản đã đồng bộ, gửi phần thay đổi (theo từng bản ghi nếu là danh sách có id).
   - 10 giây/lần (và khi quay lại tab): lấy thay đổi của người khác, cập nhật giao diện.
   V4.7: danh sách có id giữ bản đã đồng bộ THEO TỪNG BẢN GHI (snap[k] = {ids, rows}) → so sánh từng bản ghi, không
   parse / stringify lại cả khối; nhận chênh lệch (&delta=1: chỉ bản ghi đổi / xoá) và ghép vào state + snap. */
(function () {
  'use strict';
  var G = window.GOKU;
  var PER_USER = G.perUser;
  var snap = {};          // key -> JSON đã đồng bộ | {ids:[id…], rows:{id: JSON}} với danh sách có id (V4.7)
  var needFull = {};      // V4.7: khoá phát hiện lệch so với máy chủ → lần hỏi sau xin bản đầy đủ
  var dirty = true, quickPull = false;       // V4.7: có save() từ lần đẩy gần nhất → trước khi kéo phải kiểm tra thay đổi chưa gửi
  var timer = null, inflight = false, again = false, lastError = '', pendingRender = false, status = 'ok';
  var server = G.mode === 'server';

  function J(v) { try { return JSON.stringify(v === undefined ? null : v); } catch (e) { return ''; } }
  var SPLIT = G.split || {};
  function pick(o, fields, keep) { var r = {}; if (!o || typeof o !== 'object') return o; Object.keys(o).forEach(function (f) { if ((fields.indexOf(f) >= 0) === keep) r[f] = o[f]; }); return r; }
  // phần dùng chung của một khoá (khoá tách đôi chỉ gửi các trường dùng chung)
  function sv(k) { return SPLIT[k] && state[k] && typeof state[k] === 'object' && !Array.isArray(state[k]) ? pick(state[k], SPLIT[k], true) : state[k]; }
  function shared(k) {
    if (PER_USER.indexOf(k) >= 0 || typeof state[k] === 'function') return false;
    if (server && G.user) {
      var r = G.user.role;
      // V3.7: cấu hình, phân quyền dữ liệu, trường động, kho huấn luyện AI chỉ Quản trị hệ thống ghi
      if (['v24','menuVisibility','v23Menu','userProfiles','target','v2Positions_global','dataScopes','customFields','v34QuoteKnowledge','v25AI','assistantConfig','assistantName','mktCommission','commissionPolicy'].indexOf(k) >= 0 && r !== 'admin') return false;
      if (k === 'salesPlan' && ['admin','sales_director','bod'].indexOf(r) < 0) return false;
      if (k === 'mktTeam' && ['admin','mkt_lead','bod'].indexOf(r) < 0) return false;
      if (k === 'v31' && ['admin','sales_director','bod'].indexOf(r) < 0) return false;
      if (k === 'commissionPayouts' && r !== 'accountant' && r !== 'admin') return false; // V4.6: Kế toán (V5.20: và Admin) ghi nhận chi hoa hồng
      if (k === 'resourceLinks' && ['admin','sales_director','bod'].indexOf(r) < 0) return false; // V5.20
    }
    return true;
  }
  function isIdArray(v) {
    if (!Array.isArray(v) || !v.length) return false;
    var seen = {};
    for (var i = 0; i < v.length; i++) {
      var x = v[i];
      if (!x || typeof x !== 'object' || Array.isArray(x) || x.id === undefined || x.id === null) return false;
      var id = String(x.id); if (seen[id]) return false; seen[id] = 1;
    }
    return true;
  }

  // ---- V4.7: bản đã đồng bộ theo từng bản ghi ----
  function isRows(s) { return !!s && typeof s === 'object'; }
  // rows là Map (id dạng số làm đối tượng thường chuyển sang chế độ từ điển rất chậm)
  function rowsOf(arr) { var ids = [], rows = new Map(); for (var i = 0; i < arr.length; i++) { var id = String(arr[i].id); ids.push(id); rows.set(id, J(arr[i])); } return { ids: ids, rows: rows }; }
  // JSON.stringify của mảng = '[' + từng phần tử nối bằng ',' + ']' → tái tạo đúng chuỗi cũ khi cần
  function snapJSON(k) { var s = snap[k]; if (!isRows(s)) return s; var out = new Array(s.ids.length); for (var i = 0; i < s.ids.length; i++) out[i] = s.rows.get(s.ids[i]); return '[' + out.join(',') + ']'; }
  function snapVal(k) { var j = snapJSON(k); return j === undefined ? undefined : JSON.parse(j); }
  function setSnap(k, v) { snap[k] = Array.isArray(v) && (isIdArray(v) || !v.length) ? rowsOf(v) : J(v); }
  // Mã thứ tự id – cùng công thức với server/state.js idsHash (FNV-1a 32 bit)
  function idsHash(ids) {
    var h = 0x811c9dc5;
    for (var n = 0; n < ids.length; n++) { var s = ids[n]; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= 31; h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36) + '.' + ids.length;
  }
  // So từng bản ghi với snap (mỗi bản ghi stringify 1 lần) – kết quả giống hệt cách so cả khối trước đây
  function diffRows(k, cur, s) {
    var upserts = [], up = [], n = cur.length, ids = new Array(n), orderChanged = n !== s.ids.length, sr = s.rows;
    for (var i = 0; i < n; i++) {
      var id = String(cur[i].id), j = J(cur[i]);
      ids[i] = id;
      if (sr.get(id) !== j) { upserts.push(cur[i]); up.push([id, j]); }
      if (!orderChanged && s.ids[i] !== id) orderChanged = true;
    }
    // cùng số bản ghi, cùng thứ tự id, không bản ghi nào đổi → không có thay đổi
    if (!upserts.length && !orderChanged) return null;
    var deletes = [];
    if (orderChanged) { var keep = new Set(ids); deletes = s.ids.filter(function (id) { return !keep.has(id); }); }
    // _rows: phần thay đổi của bản đồng bộ – chỉ ghép vào snap khi máy chủ đã nhận (commit)
    return { key: k, type: 'items', upserts: upserts, deletes: deletes, order: ids, _json: false, _rows: { base: s, up: up, del: deletes, ids: orderChanged ? ids : null } };
  }
  function commit(o) {
    var r = o._rows;
    if (!r) { snap[o.key] = o._json; return; }
    if (snap[o.key] !== r.base) { flagFull(o.key); return; } // bản đồng bộ đã bị thay trong lúc gửi → xin lại bản đầy đủ
    r.up.forEach(function (x) { r.base.rows.set(x[0], x[1]); });
    r.del.forEach(function (id) { r.base.rows.delete(id); });
    if (r.ids) r.base.ids = r.ids;
  }

  function savePrefs() {
    if (!server) return;
    var p = {};
    PER_USER.forEach(function (k) { if (state[k] !== undefined) p[k] = state[k]; });
    Object.keys(SPLIT).forEach(function (k) { if (state[k] && typeof state[k] === 'object') p['split:' + k] = pick(state[k], SPLIT[k], false); });
    // V3.9: lưu trên máy chủ (gộp nhiều thay đổi trong 1,5 giây), không ghi xuống bộ nhớ thiết bị
    var json = J(p); if (json === lastPrefs) return; lastPrefs = json;
    clearTimeout(prefsTimer); prefsTimer = setTimeout(function () { G.api('/api/prefs', { method: 'PUT', body: { prefs: p } }).catch(function () { lastPrefs = ''; }); }, 1500);
  }
  var lastPrefs = '', prefsTimer = null;

  function buildOps() {
    var ops = [];
    Object.keys(state).forEach(function (k) {
      if (!shared(k)) return;
      var cur = sv(k);
      // bản đồng bộ còn dạng chuỗi (khoá mới / bản cũ) của một danh sách có id → chuyển sang dạng từng bản ghi một lần
      if (typeof snap[k] === 'string' && snap[k].charAt(0) === '[' && Array.isArray(cur) && (!cur.length || isIdArray(cur))) { var pv = JSON.parse(snap[k]); if (!pv.length || isIdArray(pv)) snap[k] = rowsOf(pv); }
      if (isRows(snap[k]) && Array.isArray(cur) && (!cur.length || isIdArray(cur))) { var d = diffRows(k, cur, snap[k]); if (d) ops.push(d); return; }
      var now = J(cur);
      if (now === snapJSON(k)) return;
      var prev = snapVal(k);
      var curIsArr = isIdArray(cur) || (Array.isArray(cur) && !cur.length);
      var prevIsArr = isIdArray(prev) || (Array.isArray(prev) && !prev.length);
      if (Array.isArray(cur) && curIsArr && prevIsArr && (isIdArray(cur) || isIdArray(prev))) {
        var pm = {}; (prev || []).forEach(function (x) { pm[String(x.id)] = J(x); });
        var cm = {};
        var upserts = cur.filter(function (x) { var id = String(x.id); cm[id] = 1; return pm[id] !== J(x); });
        var deletes = Object.keys(pm).filter(function (id) { return !cm[id]; });
        var orderChanged = J((prev || []).map(function (x) { return String(x.id); })) !== J(cur.map(function (x) { return String(x.id); }));
        if (upserts.length || deletes.length || orderChanged) ops.push({ key: k, type: 'items', upserts: upserts, deletes: deletes, order: cur.map(function (x) { return String(x.id); }), _json: now });
        else ops.push({ key: k, type: 'items', upserts: [], deletes: [], _json: now });
      } else {
        ops.push({ key: k, type: 'set', value: cur, _json: now });
      }
    });
    return ops;
  }

  function setStatus(s, msg) {
    status = s; lastError = msg || '';
    var el = document.getElementById('g32-sync');
    if (el) paint(el);
  }
  function paint(el) {
    el.className = 'g32-sync ' + status;
    el.textContent = status === 'ok' ? '● Đã đồng bộ' : status === 'saving' ? '◌ Đang lưu…' : '⚠ Chưa lưu được';
    el.title = lastError || (status === 'ok' ? 'Dữ liệu đã lưu trên máy chủ Goku' : '');
  }

  var rejected = {}; // key -> JSON bị máy chủ từ chối (không gửi lại cho tới khi đổi nội dung)
  function strip(o) { var c = Object.assign({}, o); delete c._json; delete c._rows; return c; }
  function sendOps(ops) { return G.api('/api/state/ops', { method: 'POST', body: { ops: ops.map(strip) } }); }
  function rejectOp(o, msg) {
    try { console.warn('[sync] máy chủ từ chối', o.key, msg || ''); } catch (e) {}
    if (snap[o.key] !== undefined) { var back = snapVal(o.key); state[o.key] = SPLIT[o.key] && state[o.key] && back && typeof back === 'object' ? Object.assign({}, pick(state[o.key], SPLIT[o.key], false), back) : back; }
    else rejected[o.key] = o._json;
    return (msg || 'Máy chủ từ chối thay đổi') + ' (' + o.key + ')';
  }
  function push() {
    if (!server) return Promise.resolve();
    if (G.readOnly) { setStatus('ok'); return Promise.resolve('empty'); }
    if (inflight) { again = true; return Promise.resolve(); }
    dirty = false;
    var ops = buildOps().filter(function (o) { return rejected[o.key] !== o._json; });
    if (!ops.length) { setStatus('ok'); return Promise.resolve('empty'); }
    inflight = true; setStatus('saving');
    return sendOps(ops).then(function (r) {
      if (r.status === 401) { setStatus('error', 'Phiên đăng nhập hết hạn'); notice('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại'); setTimeout(function () { location.reload(); }, 1500); return; }
      if (r.status === 400 || r.status === 403) {
        // Máy chủ từ chối cả lô: gửi lại từng khoá để phần hợp lệ vẫn được lưu, chỉ hoàn tác phần bị từ chối
        if (ops.length === 1) { var m1 = rejectOp(ops[0], r.data && r.data.error); finishReject([m1]); return; }
        var msgs = [];
        return ops.reduce(function (chain, o) {
          return chain.then(function () {
            return sendOps([o]).then(function (x) {
              if (x.ok) commit(o);
              else if (x.status === 400 || x.status === 403) msgs.push(rejectOp(o, x.data && x.data.error));
              else throw new Error((x.data && x.data.error) || 'Lỗi máy chủ');
            });
          });
        }, Promise.resolve()).then(function () { finishReject(msgs); });
      }
      if (!r.ok) throw new Error((r.data && r.data.error) || 'Lỗi máy chủ');
      ops.forEach(function (o) { commit(o); delete rejected[o.key]; });
      setStatus('ok');
      // Máy chủ vừa tự sinh dữ liệu (hợp đồng nháp, dự án, nhiệm vụ…) → lấy về ngay thay vì đợi 10 giây
      if (r.data && Array.isArray(r.data.generated) && r.data.generated.length) setTimeout(pull, 50);
    }).catch(function (e) {
      dirty = true;
      setStatus('error', e.message + ' · Dữ liệu vẫn nằm trong trình duyệt, hệ thống sẽ thử lại.');
      clearTimeout(timer); timer = setTimeout(push, 8000);
    }).then(function () {
      inflight = false;
      if (again) { again = false; return push(); }
    });
  }
  function finishReject(msgs) {
    if (msgs.length) notice(msgs[0] + (msgs.length > 1 ? ' · và ' + (msgs.length - 1) + ' thay đổi khác' : '') + '. Phần còn lại đã được lưu.');
    setStatus('ok'); safeRender();
  }

  function editing() {
    var a = document.activeElement;
    return a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable) && a.id !== 'globalSearch';
  }
  function safeRender() {
    if (editing() || document.querySelector('.modalbg, .v23-modalbg, [class*="modal"][style*="flex"]')) { pendingRender = true; return; }
    pendingRender = false;
    try { render(); } catch (e) { console.error(e); }
  }
  document.addEventListener('focusout', function () { if (pendingRender) setTimeout(function () { if (pendingRender && !editing()) safeRender(); }, 300); });

  function pull() {
    if (!server || inflight) return Promise.resolve();
    // V4.5: bỏ qua thay đổi máy chủ đã từ chối – nếu không, pull ↔ push lặp vô hạn (treo trình duyệt)
    // V4.7: chỉ dựng ops khi có save() kể từ lần đẩy trước (không stringify cả state mỗi 10 giây khi đang xem)
    if (dirty && buildOps().some(function (o) { return rejected[o.key] !== o._json && (o.type === 'set' || (o.upserts && (o.upserts.length || o.deletes.length))); })) return push().then(function (x) { return x === 'empty' ? null : pull(); });
    var full = Object.keys(needFull);
    return G.api('/api/state/changes?since=' + encodeURIComponent(G.rev) + '&delta=1' + (full.length ? '&full=' + encodeURIComponent(full.join(',')) : '')).then(function (r) {
      if (r.status === 401) { location.reload(); return; }
      if (!r.ok || !r.data) return;
      var keys = r.data.keys || {}, changed = [];
      if (G.readOnly) { if (Object.keys(keys).length) location.reload(); return; }
      Object.keys(keys).forEach(function (k) {
        if (PER_USER.indexOf(k) >= 0) return;
        // V4.7: chênh lệch theo bản ghi
        if (keys[k] && keys[k].__delta) { if (applyDelta(k, keys[k])) changed.push(k); return; }
        // V3.7: khoá chỉ đọc với tài khoản này (cấu hình do Admin đặt) vẫn nhận bản mới nhất
        if (!shared(k)) { var jr = J(keys[k]); if (jr !== snapJSON(k)) { state[k] = keys[k]; setSnap(k, keys[k]); changed.push(k); } delete needFull[k]; return; }
        var json = J(keys[k]);
        if (isRows(snap[k]) && Array.isArray(state[k]) && (!state[k].length || isIdArray(state[k]))) { if (diffRows(k, state[k], snap[k])) return; } // đang có sửa đổi chưa gửi → giữ bản của mình, lần sau gộp
        else if (J(sv(k)) !== snapJSON(k)) return; // đang có sửa đổi chưa gửi → giữ bản của mình, lần sau gộp
        if (json !== snapJSON(k)) {
          if (SPLIT[k] && state[k] && typeof state[k] === 'object' && keys[k] && typeof keys[k] === 'object') state[k] = Object.assign({}, pick(state[k], SPLIT[k], false), pick(keys[k], SPLIT[k], true));
          else state[k] = keys[k];
          changed.push(k);
        }
        if (SPLIT[k]) snap[k] = json; else setSnap(k, keys[k]);
        delete needFull[k];
      });
      G.rev = r.data.rev;
      if (typeof r.data.unread === 'number' && G.setUnread) G.setUnread(r.data.unread);
      if (changed.length) {
        safeRender();
      }
      setStatus('ok');
      if (quickPull) { quickPull = false; setTimeout(pull, 200); } // vừa phát hiện lệch → xin bản đầy đủ ngay
    }).catch(function () { setStatus('error', 'Mất kết nối máy chủ'); });
  }

  /* V4.7 · Ghép chênh lệch {upserts, deletes, h} của khoá k vào snap (bản máy chủ) và state (bản đang dùng):
     - bản ghi chưa sửa ở trình duyệt (trùng snap) → nhận bản mới / xoá; sửa ngay trong đối tượng cũ để form đang mở vẫn trỏ đúng
     - bản ghi đang sửa dở / đã xoá chưa gửi → giữ của mình (lần đẩy sau gửi lên như trước)
     - bản ghi mới → thêm lên đầu (đúng thứ tự máy chủ); cuối cùng so mã thứ tự, lệch → xin bản đầy đủ */
  function applyDelta(k, d) {
    var s = snap[k];
    if (!isRows(s)) {
      var base = s === undefined ? [] : snapVal(k);
      if (!(Array.isArray(base) && (!base.length || isIdArray(base)))) { flagFull(k); return false; }
      s = snap[k] = rowsOf(base);
    }
    if (state[k] === undefined) state[k] = [];
    var A = state[k];
    if (!Array.isArray(A)) { flagFull(k); return false; }
    var force = !shared(k), changedAny = false;
    var pos = new Map(); for (var i = 0; i < A.length; i++) if (A[i] && A[i].id !== undefined && A[i].id !== null) pos.set(String(A[i].id), i);
    var inSnap = s.rows; // id có trong bản máy chủ
    var clean = function (id) { var p = pos.get(id); if (p === undefined) return !inSnap.has(id); return inSnap.has(id) && (force || J(A[p]) === s.rows.get(id)); };
    // xoá
    var del = {};
    (d.deletes || []).forEach(function (id) {
      id = String(id); if (!inSnap.has(id)) return;
      if (clean(id) && pos.has(id)) { del[id] = 1; changedAny = true; }
      s.rows.delete(id);
    });
    s.ids = s.ids.filter(function (id) { return inSnap.has(id); });
    if (Object.keys(del).length) { for (i = A.length - 1; i >= 0; i--) if (A[i] && del[String(A[i].id)]) A.splice(i, 1); }
    // cập nhật / thêm
    var fresh = [], freshState = [];
    pos = new Map(); for (i = 0; i < A.length; i++) if (A[i] && A[i].id !== undefined && A[i].id !== null) pos.set(String(A[i].id), i);
    (d.upserts || []).forEach(function (u) {
      var id = String(u.id), j = J(u), was = inSnap.has(id);
      if (was && s.rows.get(id) === j) return; // trùng bản đã có
      var ok = was ? clean(id) : !pos.has(id);
      if (ok) {
        if (pos.has(id)) { var o = A[pos.get(id)]; Object.keys(o).forEach(function (f) { delete o[f]; }); Object.assign(o, u); }
        else freshState.push(u);
        changedAny = true;
      }
      s.rows.set(id, j);
      if (!was) fresh.push(id);
    });
    if (fresh.length) s.ids = fresh.concat(s.ids);
    if (freshState.length) A.unshift.apply(A, freshState);
    if (d.h && idsHash(s.ids) !== d.h) flagFull(k);
    return changedAny;
  }
  function flagFull(k) { if (!needFull[k]) { needFull[k] = 1; quickPull = true; } }

  window.GokuSync = {
    changed: function () {
      dirty = true;
      savePrefs();
      if (!server) return;
      clearTimeout(timer); timer = setTimeout(push, 600);
    },
    push: push, pull: pull,
    flush: function () { clearTimeout(timer); return push(); },
    paint: function () {
      if (!server) return;
      var top = document.querySelector('.topRight');
      if (!top || document.getElementById('g32-sync')) return;
      var el = document.createElement('span'); el.id = 'g32-sync';
      top.insertBefore(el, top.firstChild); paint(el);
    },
    status: function () { return status; }
  };

  if (!server) return;

  // Khởi tạo: bản đã đồng bộ = dữ liệu máy chủ; khác biệt do chuẩn hoá dữ liệu sẽ được gửi lên ngay.
  if (G.memoryState) Object.keys(G.memoryState).forEach(function (k) { state[k] = G.memoryState[k]; });
  Object.keys(G.serverData || {}).forEach(function (k) { var v = G.serverData[k]; if (SPLIT[k] && v && typeof v === 'object' && !Array.isArray(v)) snap[k] = J(pick(v, SPLIT[k], true)); else setSnap(k, v); });
  G.serverData = null;
  // Máy chủ mới chưa có dữ liệu: chỉ Admin được khởi tạo; tài khoản khác xem tạm dữ liệu mẫu, không ghi đè lên máy chủ
  if (G.serverEmpty && G.user && G.user.role !== 'admin') {
    G.readOnly = true;
    setTimeout(function () { notice('Hệ thống chưa được Admin khởi tạo dữ liệu. Thay đổi của anh/chị chưa được lưu.'); }, 1200);
  }
  setTimeout(push, 300);
  var idleTick = 0;
  setInterval(function () {
    if (document.hidden) return; // V4.6.2: tab ẩn không hỏi máy chủ mỗi 10 giây
    if (G.appIdle && G.appIdle() && (++idleTick % 3)) return; // V5.22: cửa sổ đang ở sau ứng dụng khác → 30 giây/lần (quay lại cửa sổ → tải ngay)
    idleTick = 0; pull();
  }, 10000);
  G.safeRender = safeRender; // V4.6.2: cho các phân hệ cập nhật nền dùng – không xoá chữ đang gõ dở
  window.addEventListener('focus', function () { pull(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) pull(); });
  window.addEventListener('pagehide', function () {
    var ops = buildOps(); if (!ops.length) return;
    try {
      fetch('/api/state/ops', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ops: ops.map(strip) }) });
    } catch (e) {}
  });
})();
