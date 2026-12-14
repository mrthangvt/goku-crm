/* Goku CRM V5.3 · Bảng trợ lý của robot (góc phải): NHẮC VIỆC ở trên + KHUNG HỎI ĐÁP dữ liệu của chính người hỏi ở dưới.
   - Bấm robot → mở / đóng bảng (modules/11-assistant.js gọi GOKU.v53.toggle). Gửi câu hỏi đầu tiên → ẩn phần nhắc việc,
     chỉ còn khung chat (nút "Nhắc việc" để quay lại).
   - Máy chủ: POST /api/assistant/ask (đã lọc quyền, có AI thì AI gọi công cụ tra cứu rồi trả lời, không thì theo luật).
   - Bản offline (G.mode !== 'server'): trả lời theo luật ngay trong trình duyệt từ `state` (theo vai trò mô phỏng) và API
     giả của Nơi làm việc (v52/workplace-demo.js) – dùng chung lõi v53/assistant-core.js + sổ tay v55/assistant-help.js.
   - Câu trả lời hiển thị bằng core.toHtml (escape trước rồi mới thêm thẻ <b>/<ul>/nút liên kết), tin nhắn người dùng dùng textContent.
   V5.5:
   - Bỏ các câu hỏi mẫu (chip gợi ý).
   - Nút ⚙: mỗi người tự đặt TÊN trợ lý, chọn MẪU robot / linh vật (SVG tự vẽ, mẫu "Mặc định" = robot Admin chọn) và KÍCH THƯỚC.
     Lưu máy chủ (/api/assistant/prefs – chỉ của chính mình, theo người qua mọi thiết bị) + bản sao localStorage; offline chỉ localStorage.
   - Liên kết trong câu trả lời [nhãn](goku://trang/tab?do=…&hl=…) / goku://rec/<loại>/<id> → nút: mở đúng trang, chọn tab,
     mở ngăn chi tiết hoặc form, tô sáng chỗ cần thao tác. Kiểm tra lại quyền ở trình duyệt trước khi điều hướng. */
(function () {
  'use strict';
  var G = window.GOKU, C = window.GokuAssistantCore, Hh = window.GokuAssistantHelp;
  if (!G || !C) return;
  var server = G.mode === 'server';
  var S = { open: false, chatting: false, busy: false, msgs: [], view: 'main', draft: null };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var today = function () { return C.vnToday(); };
  var say = function (t) { try { if (typeof notice === 'function') notice(t); } catch (e) {} };
  // Phiên trước còn lưu "đang mở chat báo giá" → không tự bật lại cửa sổ chat cũ khi tải trang
  try { if (typeof state !== 'undefined' && state.v30) state.v30.chatOpen = false; } catch (e) {}

  function role() { return server ? (G.user && G.user.role) || '' : (typeof state !== 'undefined' && state.v2Role) || 'admin'; }
  function me() {
    if (server && G.user) return { id: G.user.id, name: G.user.name, username: G.user.username, role: G.user.role, gender: G.user.gender };
    var r = role(), v = (typeof V2ROLES !== 'undefined' && V2ROLES[r]) || {};
    var name = (G.me && G.me()) || v.name || 'Bạn';
    var g = (typeof state !== 'undefined' && state.userProfiles && state.userProfiles[name] && state.userProfiles[name].gender) || v.gender || '';
    return { id: 'demo_' + r, name: name, username: r, role: r, gender: g };
  }
  function adminName() { try { return (typeof state !== 'undefined' && state.assistantName) || 'Goku Bell'; } catch (e) { return 'Goku Bell'; } }
  function jobs() { try { return (window.v30AssistantJobs && window.v30AssistantJobs()) || []; } catch (e) { return []; } }

  // ================================================================ V5.5 · mẫu trợ lý (SVG nguyên bản, tự vẽ)
  var AV = {
    robo: ['Robot tròn', '<line x1="40" y1="9" x2="40" y2="19" stroke="#2747c4" stroke-width="3" stroke-linecap="round"/><circle class="v55-ant" cx="40" cy="8" r="4.5" fill="#ffb020"/><rect x="7" y="33" width="7" height="13" rx="3.5" fill="#2747c4"/><rect x="66" y="33" width="7" height="13" rx="3.5" fill="#2747c4"/><rect x="13" y="18" width="54" height="42" rx="19" fill="#3d6cf0"/><rect x="13" y="18" width="54" height="16" rx="8" fill="#5b86ff" opacity=".55"/><rect x="21" y="28" width="38" height="23" rx="11.5" fill="#0f1d4a"/><circle class="v55-eye" cx="32" cy="39.5" r="4.6" fill="#7ef0ff"/><circle class="v55-eye" cx="48" cy="39.5" r="4.6" fill="#7ef0ff"/><path d="M35 46.5q5 3 10 0" stroke="#7ef0ff" stroke-width="2" fill="none" stroke-linecap="round"/><rect x="25" y="61" width="30" height="13" rx="6.5" fill="#2747c4"/><circle cx="40" cy="67.5" r="3.2" fill="#7ef0ff"/>'],
    owl: ['Cú mèo', '<path d="M18 22 L24 8 L32 20 Z" fill="#8a5a33"/><path d="M62 22 L56 8 L48 20 Z" fill="#8a5a33"/><ellipse cx="40" cy="44" rx="26" ry="28" fill="#a86f3f"/><ellipse cx="40" cy="54" rx="15" ry="15" fill="#f1d6a8"/><path d="M33 52q3-3 6 0M41 52q3-3 6 0M37 59q3-3 6 0" stroke="#c99a5f" stroke-width="1.6" fill="none"/><circle cx="29" cy="34" r="10" fill="#fff"/><circle cx="51" cy="34" r="10" fill="#fff"/><circle class="v55-eye" cx="30" cy="35" r="4.8" fill="#24160b"/><circle class="v55-eye" cx="50" cy="35" r="4.8" fill="#24160b"/><circle cx="31.5" cy="33.5" r="1.4" fill="#fff"/><circle cx="51.5" cy="33.5" r="1.4" fill="#fff"/><path d="M36 41 L44 41 L40 48 Z" fill="#f29a1f"/><path d="M14 46q-6 10 2 18M66 46q6 10-2 18" stroke="#8a5a33" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M32 72h6M42 72h6" stroke="#f29a1f" stroke-width="3" stroke-linecap="round"/>'],
    cat: ['Mèo xám', '<path d="M15 30 L19 8 L35 22 Z" fill="#7b8494"/><path d="M65 30 L61 8 L45 22 Z" fill="#7b8494"/><path d="M19 26 L21 14 L30 22 Z" fill="#f4b6c2"/><path d="M61 26 L59 14 L50 22 Z" fill="#f4b6c2"/><ellipse cx="40" cy="44" rx="28" ry="26" fill="#8e97a8"/><ellipse cx="40" cy="54" rx="14" ry="10" fill="#e9edf3"/><ellipse class="v55-eye" cx="29" cy="40" rx="4.2" ry="5.4" fill="#2d3a4f"/><ellipse class="v55-eye" cx="51" cy="40" rx="4.2" ry="5.4" fill="#2d3a4f"/><circle cx="30.3" cy="38.3" r="1.4" fill="#fff"/><circle cx="52.3" cy="38.3" r="1.4" fill="#fff"/><path d="M37.5 49h5l-2.5 3z" fill="#f08aa0"/><path d="M40 52v2.5M40 54.5q-3 3-6 0M40 54.5q3 3 6 0" stroke="#4b5568" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M10 47h13M11 53l12-2M70 47H57M69 53l-12-2" stroke="#4b5568" stroke-width="1.3" stroke-linecap="round"/>'],
    fox: ['Cáo nhỏ', '<path d="M13 34 L17 6 L36 24 Z" fill="#ef7d2d"/><path d="M67 34 L63 6 L44 24 Z" fill="#ef7d2d"/><path d="M18 27 L20 13 L30 23 Z" fill="#3b2316"/><path d="M62 27 L60 13 L50 23 Z" fill="#3b2316"/><path d="M12 36 Q14 18 40 18 Q66 18 68 36 Q66 56 40 72 Q14 56 12 36Z" fill="#f28a3a"/><path d="M12 38 Q24 44 40 46 Q56 44 68 38 Q64 58 40 72 Q16 58 12 38Z" fill="#fff3e6"/><ellipse class="v55-eye" cx="29" cy="37" rx="3.8" ry="4.6" fill="#2b1a10"/><ellipse class="v55-eye" cx="51" cy="37" rx="3.8" ry="4.6" fill="#2b1a10"/><circle cx="30.2" cy="35.6" r="1.2" fill="#fff"/><circle cx="52.2" cy="35.6" r="1.2" fill="#fff"/><ellipse cx="40" cy="55" rx="4.5" ry="3.4" fill="#2b1a10"/><path d="M40 58.5q-3 3-6 1M40 58.5q3 3 6 1" stroke="#2b1a10" stroke-width="1.5" fill="none" stroke-linecap="round"/>'],
    panda: ['Gấu trúc', '<circle cx="18" cy="20" r="10" fill="#1f2430"/><circle cx="62" cy="20" r="10" fill="#1f2430"/><ellipse cx="40" cy="44" rx="29" ry="27" fill="#fff"/><ellipse cx="40" cy="44" rx="29" ry="27" fill="none" stroke="#dfe3ea" stroke-width="2"/><ellipse cx="28" cy="40" rx="8" ry="10" transform="rotate(-25 28 40)" fill="#1f2430"/><ellipse cx="52" cy="40" rx="8" ry="10" transform="rotate(25 52 40)" fill="#1f2430"/><circle class="v55-eye" cx="29" cy="39" r="3.2" fill="#fff"/><circle class="v55-eye" cx="51" cy="39" r="3.2" fill="#fff"/><ellipse cx="40" cy="52" rx="5" ry="3.6" fill="#1f2430"/><path d="M40 55.5v3M40 58.5q-3.5 3-7 0M40 58.5q3.5 3 7 0" stroke="#1f2430" stroke-width="1.6" fill="none" stroke-linecap="round"/><ellipse cx="23" cy="54" rx="4" ry="2.4" fill="#ffc2cf" opacity=".8"/><ellipse cx="57" cy="54" rx="4" ry="2.4" fill="#ffc2cf" opacity=".8"/>'],
    astro: ['Phi hành gia', '<path class="v55-ant" d="M62 9l1.8 3.8 4.2.6-3 2.9.7 4.2-3.7-2-3.8 2 .8-4.2-3-2.9 4.2-.6z" fill="#ffc83d"/><rect x="24" y="60" width="32" height="14" rx="7" fill="#d9e1ef"/><rect x="33" y="63" width="14" height="7" rx="2" fill="#315be8"/><circle cx="40" cy="38" r="27" fill="#f4f7fc"/><circle cx="40" cy="38" r="27" fill="none" stroke="#c8d3e6" stroke-width="2.5"/><rect x="19" y="24" width="42" height="30" rx="15" fill="#18306e"/><path d="M25 32q4-6 12-6" stroke="#7fb2ff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/><circle class="v55-eye" cx="33" cy="40" r="3.6" fill="#8ff3ff"/><circle class="v55-eye" cx="47" cy="40" r="3.6" fill="#8ff3ff"/><path d="M36 46q4 3 8 0" stroke="#8ff3ff" stroke-width="2" fill="none" stroke-linecap="round"/><rect x="10" y="33" width="5" height="12" rx="2.5" fill="#c8d3e6"/><rect x="65" y="33" width="5" height="12" rx="2.5" fill="#c8d3e6"/>'],
    cloud: ['Mây bông', '<path d="M20 62 Q6 62 7 49 Q8 38 20 38 Q20 22 36 20 Q50 18 55 31 Q72 29 73 46 Q74 62 58 62 Z" fill="#dff0ff"/><path d="M20 62 Q6 62 7 49 Q8 38 20 38 Q20 22 36 20 Q50 18 55 31 Q72 29 73 46 Q74 62 58 62 Z" fill="none" stroke="#9cc9f5" stroke-width="2.5"/><circle class="v55-eye" cx="32" cy="44" r="3.6" fill="#24456e"/><circle class="v55-eye" cx="50" cy="44" r="3.6" fill="#24456e"/><circle cx="33.2" cy="42.8" r="1.1" fill="#fff"/><circle cx="51.2" cy="42.8" r="1.1" fill="#fff"/><path d="M36 51q5 4 10 0" stroke="#24456e" stroke-width="2.2" fill="none" stroke-linecap="round"/><ellipse cx="26" cy="51" rx="4" ry="2.4" fill="#ffc2cf" opacity=".85"/><ellipse cx="56" cy="51" rx="4" ry="2.4" fill="#ffc2cf" opacity=".85"/><path class="v55-ant" d="M30 70q-2 4 0 6q2-2 0-6zM48 70q-2 4 0 6q2-2 0-6z" fill="#7ab8f0"/>']
  };
  var AV_KEYS = ['default'].concat(Object.keys(AV));
  var SZ = { min: 60, max: 150, def: 100, presets: [['Nhỏ', 80], ['Vừa', 100], ['Lớn', 125]] };
  function svgOf(k) { return '<svg viewBox="0 0 80 80" width="78" height="78" xmlns="http://www.w3.org/2000/svg" focusable="false">' + AV[k][1] + '</svg>'; }
  /** HTML hình trợ lý cho robot / ô chọn. k = khoá mẫu (không gồm 'default') */
  function avatarHtml(k, st) { return AV[k] ? '<span class="v55-bot v55-' + (st || 'idle') + '" aria-hidden="true">' + svgOf(k) + '</span>' : ''; }

  // ================================================================ V5.5 · cài đặt riêng (tên / mẫu / kích thước)
  var PREF_DEF = { name: '', avatar: 'default', size: SZ.def };
  var P = { cur: null, loaded: false };
  function lsKey() { return 'goku-assistant55-' + (server ? 'u' + ((G.user && G.user.id) || '') : 'demo-' + role()); }
  function normPrefs(p) {
    p = p || {};
    var n = String(p.name || '').replace(/[\u0000-\u001f\u007f<>"`{}\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30);
    var s = Math.round(Number(p.size)); if (!isFinite(s)) s = SZ.def;
    return { name: n, avatar: AV_KEYS.indexOf(p.avatar) >= 0 ? p.avatar : 'default', size: Math.min(SZ.max, Math.max(SZ.min, s)) };
  }
  function readLocal() { try { var j = JSON.parse(localStorage.getItem(lsKey()) || 'null'); return j ? normPrefs(j) : null; } catch (e) { return null; } }
  function writeLocal(p) { try { localStorage.setItem(lsKey(), JSON.stringify(p)); } catch (e) {} }
  function prefs() { if (!P.cur) P.cur = readLocal() || normPrefs(PREF_DEF); return S.draft || P.cur; }
  function myName() { return prefs().name || adminName(); }
  function loadPrefs() {
    if (!server || P.loaded) return;
    P.loaded = true;
    G.api('/api/assistant/prefs').then(function (r) {
      if (!r || !r.ok || !r.data || !r.data.prefs) return;
      var p = normPrefs(r.data.prefs), old = JSON.stringify(prefs());
      P.cur = p; writeLocal(p);
      if (JSON.stringify(p) !== old) applyRobot();
    }).catch(function () {});
  }
  function savePrefs(p) {
    p = normPrefs(p); P.cur = p; writeLocal(p);
    if (!server) return Promise.resolve(p);
    return G.api('/api/assistant/prefs', { method: 'PUT', body: p }).then(function (r) {
      if (!r || !r.ok || !r.data || !r.data.ok) throw new Error((r && r.data && r.data.error) || 'Chưa lưu được cài đặt trợ lý lên máy chủ.');
      P.cur = normPrefs(r.data.prefs); writeLocal(P.cur); return P.cur;
    });
  }
  /** Vẽ lại robot (modules/11-assistant.js đọc G.v55.prefs()) mà không vẽ lại cả trang */
  function applyRobot() {
    try { if (typeof window.v30RenderAssistant === 'function') window.v30RenderAssistant(); } catch (e) {}
    var p = document.getElementById('v53-panel'); if (p) { var b = p.querySelector('.v53-title b'); if (b) b.textContent = myName(); }
    place();
  }

  // ---------------------------------------------------------------- vẽ bảng
  function dueChip(due) {
    if (!due) return '';
    var d = String(due).slice(0, 10), t = today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return '';
    var diff = Math.round((Date.parse(d) - Date.parse(t)) / 864e5);
    var cls = diff < 0 ? 'late' : diff === 0 ? 'today' : diff <= 2 ? 'soon' : '';
    var txt = diff < 0 ? 'Quá hạn ' + (-diff) + ' ngày' : diff === 0 ? 'Hôm nay' + (String(due).slice(11, 16) ? ' ' + String(due).slice(11, 16) : '') : diff === 1 ? 'Ngày mai' : d.slice(8, 10) + '/' + d.slice(5, 7);
    return '<span class="v53-due ' + cls + '">' + esc(txt) + '</span>';
  }
  function remindHtml() {
    var js = jobs(), m = me(), addr = C.address(m);
    var late = js.filter(function (j) { return j.due && String(j.due).slice(0, 10) < today(); }).length;
    if (!js.length) return '<div class="v53-remind"><div class="v53-remind-sum ok">🎉 ' + esc(addr) + ' không còn việc nào cần nhắc.</div></div>';
    return '<div class="v53-remind"><div class="v53-remind-sum">' + esc(addr) + ' còn <b>' + js.length + ' việc</b> cần xử lý' + (late ? ' · <span class="v53-late-txt">' + late + ' quá hạn</span>' : '') + '</div>'
      + '<ol class="v53-jobs">' + js.slice(0, 6).map(function (j, i) { return '<li class="' + (j.hot ? 'hot' : '') + '"><span class="v53-num">' + (i + 1) + '</span><span class="v53-job">' + esc(j.text) + '</span>' + dueChip(j.due) + '</li>'; }).join('') + '</ol>'
      + '<div class="v53-remind-act"><button type="button" class="v53-btn primary" data-a="tasks">Xem công việc' + (js.length > 6 ? ' (' + js.length + ')' : '') + '</button><button type="button" class="v53-btn" data-a="snooze" title="Tạm ẩn lời nhắc nổi theo thời gian Admin đặt">Tạm ẩn lời nhắc</button></div></div>';
  }
  function msgNode(m) {
    var el = document.createElement('div');
    el.className = 'v53-msg ' + (m.role === 'user' ? 'user' : 'bot') + (m.error ? ' err' : '');
    var b = document.createElement('div'); b.className = 'v53-bubble';
    if (m.role === 'user') b.textContent = m.text;
    else {
      b.innerHTML = C.toHtml(m.text); // toHtml escape toàn bộ chuỗi trước khi thêm <b>, <ul>, <li>, <p>, nút liên kết
      // liên kết nội bộ mà người xem không được mở (vd dữ liệu cũ trong lịch sử) → chỉ còn chữ
      Array.prototype.forEach.call(b.querySelectorAll('.v55-link'), function (x) { if (!linkOk(x.getAttribute('data-goto'))) { var t = document.createElement('span'); t.textContent = x.textContent; x.replaceWith(t); } });
      if (m.cards && m.cards.length) {
        var cs = document.createElement('div'); cs.className = 'v53-cards';
        m.cards.forEach(function (c) { var d = document.createElement('div'); d.className = 'v53-card' + (c.tone === 'bad' ? ' bad' : ''); var l = document.createElement('small'); l.textContent = c.label; var v = document.createElement('b'); v.textContent = c.value; d.appendChild(l); d.appendChild(v); cs.appendChild(d); });
        b.appendChild(cs);
      }
      if (m.source) { var s = document.createElement('div'); s.className = 'v53-src'; s.textContent = m.source === 'ai' ? '✦ Trợ lý AI · theo dữ liệu bạn được xem' : 'Tổng hợp tự động từ dữ liệu CRM'; b.appendChild(s); }
    }
    el.appendChild(b);
    return el;
  }
  function paintLog() {
    var log = document.getElementById('v53-log'); if (!log) return;
    log.innerHTML = '';
    S.msgs.forEach(function (m) { log.appendChild(msgNode(m)); });
    if (S.busy) { var t = document.createElement('div'); t.className = 'v53-msg bot'; t.innerHTML = '<div class="v53-bubble v53-typing" aria-label="Đang soạn câu trả lời"><i></i><i></i><i></i></div>'; log.appendChild(t); }
    // câu trả lời mới: cuộn tới ĐẦU câu trả lời (đọc từ trên xuống), đang chờ / tin của mình: cuộn xuống cuối
    var body = log.parentNode, last = log.lastElementChild;
    if (!body || !last) return;
    if (!S.busy && last.classList.contains('bot') && S.msgs.length > 1) body.scrollTop = Math.max(0, last.offsetTop - body.offsetTop - 10);
    else body.scrollTop = body.scrollHeight;
  }
  function settingsHtml() {
    var p = prefs(), def = adminName();
    var pick = function (k) {
      var on = p.avatar === k, label = k === 'default' ? 'Mặc định' : AV[k][0];
      var pic = k === 'default' ? (window.v30AvatarPreview ? window.v30AvatarPreview() : '<span class="v55-def">✦</span>') : avatarHtml(k, 'idle');
      return '<button type="button" class="v55-av' + (on ? ' on' : '') + '" data-av="' + k + '" aria-pressed="' + on + '" title="' + esc(label) + '"><span class="v55-av-pic">' + pic + '</span><span class="v55-av-name">' + esc(label) + '</span></button>';
    };
    return '<form class="v55-set" autocomplete="off">'
      + '<label class="v55-f"><span>Tên trợ lý của bạn</span><input type="text" name="name" maxlength="30" value="' + esc(p.name) + '" placeholder="' + esc(def) + ' (mặc định)"></label>'
      + '<div class="v55-f"><span>Mẫu trợ lý</span><div class="v55-avs" role="group" aria-label="Chọn mẫu trợ lý">' + AV_KEYS.map(pick).join('') + '</div></div>'
      + '<div class="v55-f"><span>Kích thước hiển thị <b class="v55-szv">' + p.size + '%</b></span><div class="v55-szp" role="group" aria-label="Kích thước nhanh">'
      + SZ.presets.map(function (x) { return '<button type="button" class="v55-sz' + (p.size === x[1] ? ' on' : '') + '" data-sz="' + x[1] + '">' + x[0] + '</button>'; }).join('')
      + '</div><input type="range" name="size" min="' + SZ.min + '" max="' + SZ.max + '" step="5" value="' + p.size + '" aria-label="Kích thước trợ lý (%)"></div>'
      + '<p class="v55-note">' + (server ? 'Cài đặt lưu theo tài khoản của bạn – áp dụng trên mọi thiết bị, không ảnh hưởng người khác.' : 'Bản xem thử: cài đặt lưu trên trình duyệt này.') + '</p>'
      + '<div class="v55-set-act"><button type="button" class="v53-btn" data-a="set-reset">Về mặc định</button><span></span><button type="button" class="v53-btn" data-a="set-cancel">Huỷ</button><button type="submit" class="v53-btn primary">Lưu</button></div>'
      + '</form>';
  }
  function paint() {
    var p = document.getElementById('v53-panel'); if (!p) return;
    var setting = S.view === 'settings';
    p.classList.toggle('chatting', S.chatting && !setting);
    p.classList.toggle('setting', setting);
    p.querySelector('.v53-title b').textContent = myName();
    p.querySelector('.v53-title small').textContent = setting ? 'Cài đặt trợ lý của bạn' : S.chatting ? 'Hỏi đáp & hướng dẫn' : 'Nhắc việc · hỏi đáp dữ liệu của bạn';
    var sw = p.querySelector('.v55-set-wrap'); if (sw) sw.innerHTML = setting ? settingsHtml() : '';
    var r = p.querySelector('.v53-remind-wrap'); if (r) r.innerHTML = S.chatting || setting ? '' : remindHtml();
    var resume = p.querySelector('.v53-resume'); if (resume) { resume.hidden = setting || S.chatting || !S.msgs.length; resume.textContent = '↩ Quay lại cuộc trò chuyện (' + S.msgs.length + ' tin)'; }
    place();
    if (!setting) paintLog();
  }
  function build() {
    if (document.getElementById('v53-panel')) return;
    var p = document.createElement('section');
    p.id = 'v53-panel'; p.className = 'v53-panel'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Trợ lý: nhắc việc và hỏi đáp');
    p.innerHTML = '<header class="v53-head"><span class="v53-ava" aria-hidden="true">✦</span><div class="v53-title"><b></b><small></small></div>'
      + '<button type="button" class="v53-ic v53-back" data-a="back" title="Xem lại nhắc việc">☰<span class="v55-lbl"> Nhắc việc</span></button>'
      + '<button type="button" class="v53-ic v53-new" data-a="new" title="Cuộc trò chuyện mới" aria-label="Cuộc trò chuyện mới">↺</button>'
      + '<button type="button" class="v53-ic v55-gear" data-a="settings" title="Cài đặt trợ lý của bạn: tên, mẫu, kích thước" aria-label="Cài đặt trợ lý">⚙</button>'
      + '<button type="button" class="v53-ic v53-x" data-a="close" title="Đóng" aria-label="Đóng">×</button></header>'
      + '<div class="v53-body"><div class="v55-set-wrap"></div><div class="v53-remind-wrap"></div><button type="button" class="v53-resume" data-a="resume" hidden></button>'
      + '<div class="v53-log" id="v53-log" role="log" aria-live="polite"></div></div>'
      + '<div class="v53-foot">'
      + '<form class="v53-form" autocomplete="off"><textarea rows="1" maxlength="1000" placeholder="Hỏi dữ liệu hoặc cách dùng CRM…" aria-label="Câu hỏi cho trợ lý"></textarea><button type="submit" class="v53-send" aria-label="Gửi">➤</button></form></div>';
    document.body.appendChild(p);
    p.addEventListener('click', function (e) {
      var lk = e.target.closest('.v55-link[data-goto]'); if (lk) { e.preventDefault(); go(lk.getAttribute('data-goto')); return; }
      var av = e.target.closest('[data-av]'); if (av) { draft().avatar = av.getAttribute('data-av'); repaintSet(); return; }
      var sz = e.target.closest('[data-sz]'); if (sz) { draft().size = Number(sz.getAttribute('data-sz')); repaintSet(); return; }
      var a = e.target.closest('[data-a]'); if (!a) return;
      var k = a.getAttribute('data-a');
      if (k === 'close') close();
      else if (k === 'back') { S.chatting = false; S.view = 'main'; paint(); }
      else if (k === 'resume') { S.chatting = true; paint(); }
      else if (k === 'new') { S.msgs = []; S.chatting = false; paint(); }
      else if (k === 'tasks') { close(); if (typeof window.v30ViewTasks === 'function') window.v30ViewTasks(); }
      else if (k === 'snooze') { close(); if (typeof window.v30DismissNotice === 'function') window.v30DismissNotice(); }
      else if (k === 'settings') { if (S.view === 'settings') cancelSet(); else openSettings(); }
      else if (k === 'set-cancel') cancelSet();
      else if (k === 'set-reset') { S.draft = normPrefs(PREF_DEF); repaintSet(); }
    });
    p.addEventListener('input', function (e) {
      if (!e.target.closest('.v55-set')) return;
      if (e.target.name === 'size') { draft().size = Number(e.target.value); repaintSet(true); }
      if (e.target.name === 'name') { draft().name = e.target.value; var b = p.querySelector('.v53-title b'); if (b) b.textContent = normPrefs(S.draft).name || adminName(); }
    });
    p.addEventListener('submit', function (e) {
      var f = e.target.closest('.v55-set'); if (!f) return;
      e.preventDefault();
      var d = normPrefs(S.draft || prefs()), btn = f.querySelector('[type=submit]'); if (btn) btn.disabled = true;
      savePrefs(d).then(function () { S.draft = null; S.view = 'main'; paint(); applyRobot(); say('Đã lưu cài đặt trợ lý của bạn.'); })
        .catch(function (er) { if (btn) btn.disabled = false; say(er.message); });
    });
    var form = p.querySelector('.v53-form'), ta = form.querySelector('textarea');
    form.addEventListener('submit', function (e) { e.preventDefault(); var v = ta.value.trim(); if (!v) return; ta.value = ''; grow(ta); if (S.view === 'settings') cancelSet(); send(v); });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit')); } });
    ta.addEventListener('input', function () { grow(ta); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.open && !document.querySelector('.g32-modalbg')) close(); });
  }
  function draft() { if (!S.draft) S.draft = normPrefs(prefs()); return S.draft; }
  function openSettings() { S.view = 'settings'; S.draft = normPrefs(prefs()); paint(); setTimeout(function () { var i = document.querySelector('#v53-panel .v55-set input[name=name]'); if (i && window.innerWidth > 640) i.focus(); }, 30); }
  function cancelSet() { S.draft = null; S.view = 'main'; paint(); applyRobot(); }
  /** Xem trước ngay trên robot thật khi đang chỉnh (chưa lưu) */
  function repaintSet(sizeOnly) {
    var f = document.querySelector('#v53-panel .v55-set'); if (!f) return;
    var d = S.draft;
    if (!sizeOnly) {
      Array.prototype.forEach.call(f.querySelectorAll('[data-av]'), function (b) { var on = b.getAttribute('data-av') === d.avatar; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      var r = f.querySelector('input[name=size]'); if (r) r.value = d.size;
      var n = f.querySelector('input[name=name]'); if (n && n.value !== d.name) n.value = d.name;
    }
    Array.prototype.forEach.call(f.querySelectorAll('[data-sz]'), function (b) { b.classList.toggle('on', Number(b.getAttribute('data-sz')) === d.size); });
    var v = f.querySelector('.v55-szv'); if (v) v.textContent = d.size + '%';
    applyRobot();
  }
  function grow(ta) { if (!ta.value) { ta.style.height = ''; return; } ta.style.height = 'auto'; ta.style.height = Math.min(110, ta.scrollHeight) + 'px'; }
  function place() {
    var p = document.getElementById('v53-panel'), robot = document.getElementById('v30-robot');
    if (!p || !S.open) return;
    if (window.innerWidth <= 640) { p.style.left = p.style.top = p.style.height = ''; return; } // điện thoại: CSS gần toàn màn hình
    var w = 380, max = Math.min(600, window.innerHeight - 24), r = robot ? robot.getBoundingClientRect() : { left: window.innerWidth - 100, top: window.innerHeight - 160, width: 80 };
    // chưa chat: cao vừa nội dung (tối đa 600); đang chat: cố định để khung hội thoại không nhảy
    p.style.maxHeight = max + 'px'; p.style.height = S.chatting && S.view !== 'settings' ? max + 'px' : '';
    var h = Math.min(max, p.offsetHeight || max);
    var left = r.left > window.innerWidth / 2 ? r.left - w - 12 : r.left + (r.width || 80) + 12;
    left = Math.max(12, Math.min(left, window.innerWidth - w - 12));
    var top = Math.max(12, Math.min(r.top + 90 - h, window.innerHeight - h - 12));
    p.style.left = left + 'px'; p.style.top = top + 'px';
  }
  function open(view) {
    build(); S.open = true; loadPrefs();
    if (view === 'settings') { S.view = 'settings'; S.draft = normPrefs(prefs()); }
    document.getElementById('v53-panel').classList.add('on'); document.body.classList.add('v53-open');
    document.getElementById('v30-notice') && document.getElementById('v30-notice').remove();
    paint(); place();
    if (window.innerWidth > 640 && view !== 'settings') setTimeout(function () { var ta = document.querySelector('#v53-panel textarea'); if (ta) ta.focus(); }, 50);
  }
  function close() {
    S.open = false;
    if (S.view === 'settings') { S.draft = null; S.view = 'main'; applyRobot(); }
    var p = document.getElementById('v53-panel'); if (p) p.classList.remove('on');
    document.body.classList.remove('v53-open');
  }

  // ================================================================ V5.5 · liên kết → mở đúng màn hình
  function hctx() { var r = role(); return { role: r, lv: function (k) { try { return G.scopeLevel ? G.scopeLevel(k) : 'all'; } catch (e) { return 'all'; } } }; }
  function linkOk(url) { if (!Hh) return false; var l = Hh.parseLink(url); return !!l && Hh.linkAllowed(hctx(), l); }
  var ACT = {
    newEvent: function () { if (window.v23OpenEventForm) window.v23OpenEventForm(); },
    bookRoom: function () { if (G.cal54 && G.cal54.openForm) G.cal54.openForm(); },
    newContract: function () { if (window.g32NewContract) window.g32NewContract(); },
    newReceipt: function () { if (window.g32NewReceipt) window.g32NewReceipt(); },
    newTask: function () { if (window.v35NewTask) window.v35NewTask(); },
    newProject: function () { if (window.v51NewProject) window.v51NewProject(); },
    newRequest: function () { var b = document.querySelector('main .content [data-wp="newreq"]'); if (b) b.click(); },
    password: function () { if (window.g32ChangePassword) window.g32ChangePassword(); },
    profile: function () { if (window.g49Profile) window.g49Profile(); },
    install: function () { if (window.GokuPWA && window.GokuPWA.showInstall) window.GokuPWA.showInstall(); },
    assistant: function () { open('settings'); }
  };
  function fnAt(path) { var o = window; String(path || '').split('.').forEach(function (k) { o = o && o[k]; }); return typeof o === 'function' ? o : null; }
  function curPage() { try { return typeof page !== 'undefined' ? page : ''; } catch (e) { return ''; } }
  /** Tô sáng phần tử chứa đúng dòng chữ (tab, tiêu đề, nút…) trong trang hiện tại */
  function flash(text) {
    var t = Hh.norm(text); if (!t) return false;
    var root = document.querySelector('main .content') || document.body, best = null;
    Array.prototype.forEach.call(root.querySelectorAll('h1,h2,h3,h4,button,label,a,b,strong,span,legend,summary,th,[role=tab]'), function (el) {
      if (!el.offsetParent && el.getClientRects().length === 0) return;
      var x = Hh.norm(el.textContent); if (!x || x.indexOf(t) < 0 || x.length > t.length + 60) return;
      if (!best || x.length < Hh.norm(best.textContent).length) best = el;
    });
    if (!best) return false;
    var box = best.closest('.card,.wp-card,label,.v53-sum,section') || best;
    if (box !== best && box.getBoundingClientRect().height > 360) box = best; // khung quá lớn (cả trang) → chỉ tô phần tử
    try { best.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { best.scrollIntoView(); }
    (box === best ? [best] : [best, box]).forEach(function (el) { el.classList.remove('v55-flash'); void el.offsetWidth; el.classList.add('v55-flash'); setTimeout(function () { el.classList.remove('v55-flash'); }, 2600); });
    return true;
  }
  function go(url) {
    var l = Hh && Hh.parseLink(url);
    if (!l) return;
    if (!Hh.linkAllowed(hctx(), l)) { say('Anh/chị không có quyền mở mục này.'); return; }
    if (l.act !== 'assistant') close(); // mở màn hình đích → đóng bảng để người dùng thao tác ngay
    try { if (window.v30QuietNotice) window.v30QuietNotice(3 * 60000); } catch (e) {} // không bật lời nhắc nổi che màn hình vừa mở
    if (l.kind === 'rec') {
      var st = typeof state !== 'undefined' ? state : {}, rows = Array.isArray(st[Hh.REC[l.type]]) ? st[Hh.REC[l.type]] : [];
      var rec = rows.filter(function (r) { return r && String(r.id) === String(l.id); })[0];
      if (!rec) { say('Không tìm thấy bản ghi – có thể đã bị xoá hoặc ngoài phạm vi anh/chị được xem.'); return; }
      if (l.type === 'project') { if (window.v51Open) { goto('projects'); window.v51Open(rec.id); } else goto('projects'); return; }
      goto(l.page); if (curPage() !== l.page && !(l.page === 'contacts' && curPage() === 'customers')) return;
      drawer = { type: l.type, id: rec.id }; render(); return;
    }
    var a = l.act ? Hh.ACTIONS[l.act] : null;
    if (!(a && !a.page)) {
      if (curPage() !== l.page) goto(l.page);
      if (curPage() !== l.page) return; // trang bị chặn (goto đã báo lý do)
      var p = Hh.PAGES[l.page];
      if (l.tab && p.tabFn) { var fn = fnAt(p.tabFn); if (fn) { try { fn(l.tab); } catch (e) {} } }
    }
    setTimeout(function () {
      if (l.act && ACT[l.act]) { try { ACT[l.act](); } catch (e) { say('Chưa mở được: ' + e.message); } return; }
      if (l.hl && flash(l.hl)) return;
      if (l.tab) flash(Hh.PAGES[l.page].tabs[l.tab]);
      else window.scrollTo(0, 0);
    }, 180);
  }

  // ---------------------------------------------------------------- hỏi
  function send(q) {
    q = String(q || '').trim().slice(0, 1000); if (!q || S.busy) return;
    var history = S.msgs.slice(-6).map(function (m) { return { role: m.role, text: m.text }; });
    S.msgs.push({ role: 'user', text: q }); S.chatting = true; S.view = 'main'; S.busy = true; paint();
    var done = function (r) { S.busy = false; S.msgs.push(r); S.msgs = S.msgs.slice(-60); paint(); };
    var p = server
      ? G.api('/api/assistant/ask', { method: 'POST', body: { message: q, history: history } }).then(function (r) {
          if (!r.ok || !r.data || !r.data.ok) throw new Error((r.data && r.data.error) || 'Trợ lý chưa trả lời được, thử lại sau.');
          return { role: 'bot', text: String(r.data.answer || ''), cards: r.data.cards || [], source: r.data.source };
        })
      : localAsk(q).then(function (r) { return { role: 'bot', text: r.answer, cards: r.cards, source: 'rules' }; });
    p.then(done, function (e) { done({ role: 'bot', text: e.message || 'Trợ lý chưa trả lời được.', error: true }); });
  }

  // ---------------------------------------------------------------- bản offline: trả lời theo luật trong trình duyệt
  var OWN = ['sales', 'mkt_staff', 'account_staff', 'production'];
  var NO_CONTRACT = /^(mkt_|production|hr$)/;
  function demoUsers() {
    var out = [], seen = {};
    var add = function (name, r, g) { var k = C.norm(name); if (!k || seen[k]) return; seen[k] = 1; out.push({ id: 'demo_' + (out.length + 1), name: name, username: k, role: r || '', gender: g || '', active: 1 }); };
    if (typeof V2ROLES !== 'undefined') Object.keys(V2ROLES).forEach(function (r) { add(V2ROLES[r].name, r, V2ROLES[r].gender); });
    var st = typeof state !== 'undefined' ? state : {};
    (st.contracts || []).concat(st.deals || []).forEach(function (x) { add(x.sales, 'sales'); });
    return out;
  }
  function scoped(m) {
    var st = typeof state !== 'undefined' ? state : {}, r = m.role, who = C.identity(m);
    var is = function (v) { return !!v && !!who[C.norm(v)]; };
    var any = function (a) { return (Array.isArray(a) ? a : []).some(function (x) { return is(x && typeof x === 'object' ? (x.name || x.id) : x); }); };
    var d = { projects: st.projects || [], pmTasks: st.pmTasks || [], pmEpics: st.pmEpics || [], deals: st.deals || [], contracts: st.contracts || [], receipts: st.receipts || [], tasks: st.tasks || [], leads: st.leads || [], v23Calendar: st.v23Calendar || [] };
    if (NO_CONTRACT.test(r)) { d.contracts = []; d.receipts = []; }
    if (/^(production|hr$|account_)/.test(r)) d.leads = [];
    if (OWN.indexOf(r) < 0) return d;
    d.deals = d.deals.filter(function (x) { return is(x.sales) || is(x.account) || is(x.mktOwner); });
    d.leads = d.leads.filter(function (x) { return is(x.sales) || is(x.mktOwner); });
    var dealIds = {}; d.deals.forEach(function (x) { dealIds[String(x.id)] = 1; });
    d.contracts = d.contracts.filter(function (c) { return is(c.sales) || is(c.account) || is(c.mktOwner) || dealIds[String(c.dealId)]; });
    var cIds = {}; d.contracts.forEach(function (c) { cIds[String(c.id)] = 1; });
    d.receipts = d.receipts.filter(function (x) { return cIds[String(x.contractId)]; });
    d.projects = d.projects.filter(function (p) { return is(p.pm) || is(p.sales) || is(p.account) || is(p.productionLead) || is(p.production) || any(p.members) || any(p.owners) || dealIds[String(p.dealId)] || d.pmTasks.some(function (t) { return String(t.projectId) === String(p.id) && is(t.assignee); }); });
    d.tasks = d.tasks.filter(function (t) { return any(t.owners) || is(t.assignee) || is(t.owner) || is(t.sales); });
    return d;
  }
  function apiData(url) { return G.api(url).then(function (r) { if (!r || !r.ok || !r.data) throw new Error((r && r.data && r.data.error) || 'Không đọc được dữ liệu Nơi làm việc.'); return r.data; }); }
  function localAttendance(m, target, month) {
    var mo = month || today().slice(0, 7);
    if (!target) return apiData('/api/workplace/overview?month=' + mo).then(function (o) {
      var a = o.annual || null, s = o.summary || {};
      return { person: { id: o.me && o.me.id, name: (o.me && o.me.name) || m.name }, month: o.month || mo, summary: s, annual: a ? { year: (o.leaveYear || mo.slice(0, 4)), total: a.total, used: a.used, left: Math.max(0, Math.round((a.total - a.used) * 10) / 10) } : null,
        pending: (o.requests || []).filter(function (q) { return q.mine && ['pending', 'need_info'].indexOf(q.status) >= 0; }).slice(0, 10).map(function (q) { return { loai: q.subtypeLabel || q.typeLabel, tu: q.start, den: q.end, so_ngay: q.days }; }) };
    });
    if (['hr', 'bod', 'admin'].indexOf(m.role) < 0) return Promise.resolve({ denied: 'Theo quy định, anh/chị chỉ xem được ngày công và phép của chính mình (HCNS, Ban giám đốc, Admin mới xem được của người khác).' });
    return apiData('/api/workplace/people').then(function (r) {
      var p = (r.people || []).filter(function (x) { return C.norm(x.name) === C.norm(target.name); })[0];
      if (!p) return { denied: 'Chưa có hồ sơ nhân sự của ' + target.name + ' trong bản xem thử.' };
      return Promise.all([apiData('/api/workplace/profile?user=' + encodeURIComponent(p.id) + '&month=' + mo), apiData('/api/workplace/requests?type=leave').catch(function () { return {}; }), apiData('/api/workplace/config').catch(function () { return {}; })]).then(function (x) {
        var pr = x[0], reqs = (x[1].requests || []).filter(function (q) { return String(q.userId) === String(p.id); }), total = Number(x[2].config && x[2].config.annualLeave), yr = (pr.month || mo).slice(0, 4);
        var used = reqs.filter(function (q) { return q.subtype === 'annual' && ['approved', 'pending', 'need_info'].indexOf(q.status) >= 0 && String(q.start).slice(0, 4) === yr; }).reduce(function (n, q) { return n + (Number(q.days) || 0); }, 0);
        return { person: { id: p.id, name: p.name }, month: pr.month || mo, summary: pr.summary || {}, annual: isFinite(total) && total > 0 ? { year: yr, total: total, used: used, left: Math.max(0, Math.round((total - used) * 10) / 10) } : null,
          pending: reqs.filter(function (q) { return ['pending', 'need_info'].indexOf(q.status) >= 0; }).slice(0, 10).map(function (q) { return { loai: q.subtypeLabel || q.typeLabel, tu: q.start, den: q.end, so_ngay: q.days }; }) };
      });
    });
  }
  function localCommission(m, target, period, users) {
    var st = typeof state !== 'undefined' ? state : {}, calc = window.GokuSalesCalc;
    var pol = calc ? calc.policy(st.commissionPolicy) : {};
    var lv = C.commissionAccess(m.role, pol), self = !target;
    if (lv === 'none') return { denied: m.role === 'admin' ? 'Theo quy định, hoa hồng của Sales / Marketing chỉ chính người đó (và Kế toán chi trả, Ban giám đốc) xem được – Quản trị chỉ cài chính sách, nên em không cung cấp số liệu này.' : 'Vai trò của anh/chị không được xem hoa hồng.' };
    if ((lv === 'own' || lv === 'mkt') && !self) return { denied: 'Anh/chị chỉ xem được hoa hồng của chính mình, không xem được của người khác.' };
    if (lv === 'mkt') return { denied: 'Bản xem thử chưa tính hoa hồng Marketing trong trợ lý – xem ở trang Hoa hồng Marketing.' };
    if (!calc) return { denied: 'Chưa nạp được bộ tính hoa hồng.' };
    var res = calc.compute({ contracts: st.contracts || [], receipts: st.receipts || [], plan: st.salesPlan || {}, policy: st.commissionPolicy || {}, users: users, payouts: st.commissionPayouts || [], from: period.from, to: period.to });
    var who = C.identity(target || m);
    var mine = function (r) { return !!who[C.norm(r.person)]; };
    var people = res.people.filter(mine);
    var totals = people.reduce(function (t, p) { ['planned', 'earned', 'earnedPeriod', 'paid', 'due'].forEach(function (k) { t[k] += p[k] || 0; }); return t; }, { planned: 0, earned: 0, earnedPeriod: 0, paid: 0, due: 0 });
    var f = C.commissionFacts({ rows: res.rows.filter(mine), totals: totals }, period, 'Sales'); f.nguoi = (target || m).name; return f;
  }
  function localAsk(q) {
    var m = me(), users = demoUsers(), hc = hctx();
    var helpFind = Hh ? function (x) { var r = Hh.find(x, hc, 3); r.text = Hh.composeHelp(r.ok); return r; } : null;
    var pl = C.plan(q, { users: users, helpFind: helpFind });
    if (pl.target && C.norm(pl.target.name) === C.norm(m.name)) pl.target = null;
    var data = scoped(m), facts = C.collect(pl, data, m), jobsP = [];
    if (pl.intents.indexOf('commission') >= 0) {
      var per = pl.period || (function () { var mo = pl.today.slice(0, 7), r = C.monthRange(mo); return { kind: 'month', month: mo, from: r.from, to: r.to, label: 'tháng này (tháng ' + Number(mo.slice(5)) + '/' + mo.slice(0, 4) + ')' }; })();
      try { facts.commission = localCommission(m, pl.target, per, users); } catch (e) { facts.commission = { denied: 'Chưa tính được hoa hồng: ' + e.message }; }
    }
    if (pl.intents.indexOf('payments') >= 0 && NO_CONTRACT.test(m.role)) facts.payments = { denied: 'Vai trò của anh/chị không được xem hợp đồng / công nợ.' };
    if (pl.intents.indexOf('leads') >= 0 && /^(production|hr$|account_)/.test(m.role)) facts.leads = { denied: 'Vai trò của anh/chị không được xem Lead Marketing.' };
    if (pl.intents.indexOf('attendance') >= 0) jobsP.push(localAttendance(m, pl.target, pl.period && pl.period.kind === 'month' ? pl.period.month : '').then(function (a) { facts.attendance = a; }, function (e) { facts.attendance = { denied: e.message }; }));
    return Promise.all(jobsP).then(function () { return { answer: C.compose(pl, facts, m), cards: C.cards(pl, facts) }; });
  }

  // ---------------------------------------------------------------- gắn vào vòng vẽ lại
  G.v53 = { toggle: function () { S.open ? close() : open(); }, open: open, close: close, place: place, isOpen: function () { return S.open; }, ask: send, _localAsk: localAsk };
  G.v55 = { prefs: prefs, name: myName, avatarHtml: avatarHtml, avatars: AV_KEYS, go: go, openSettings: function () { open('settings'); }, linkOk: linkOk, _save: savePrefs };
  // Mở chat báo giá (nút "Trao đổi brief với trợ lý" ở trang AI Báo giá) → đóng bảng trợ lý để không chồng hai cửa sổ
  if (typeof window.v30OpenChat === 'function') { var openQuote = window.v30OpenChat; window.v30OpenChat = function () { close(); return openQuote.apply(this, arguments); }; }
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () { loadPrefs(); if (S.open) setTimeout(refresh, 0); });
  function refresh() {
    if (!S.open) return;
    // robot bị ẩn (tắt trợ lý / đang mở ngăn chi tiết) → đóng bảng; còn lại cập nhật danh sách nhắc việc
    if (!document.getElementById('v30-robot')) { close(); return; }
    if (!S.chatting && S.view !== 'settings') { var r = document.querySelector('#v53-panel .v53-remind-wrap'); if (r) r.innerHTML = remindHtml(); }
    place();
  }
  window.addEventListener('resize', place);
})();
