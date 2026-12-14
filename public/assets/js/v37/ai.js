/* Goku CRM V3.7 · AI Báo giá
   - Quản trị hệ thống: tab "⚙ Cấu hình AI" – nhập khoá API, chọn model, hạn mức, huấn luyện trợ lý, thử hỏi.
     Không cần sửa file .env hay code. Khoá được mã hoá trên máy chủ, trình duyệt chỉ thấy 4 ký tự cuối.
   - Nhân viên: chỉ dùng kết quả (tạo báo giá, chỉnh bằng AI, trợ lý) – không thấy nhà cung cấp, model, kết nối, kho huấn luyện. */
(function () {
  'use strict';
  var G = window.GOKU, server = G.mode === 'server', U = G.user || {};
  var E = G.esc;
  var admin = function () { return !server || U.role === 'admin'; };
  var check = {}, test = { running: false, q: '', a: '' };

  // Trợ lý dùng AI khi máy chủ đã cấu hình; nếu chưa, quay về bộ câu hỏi nội bộ
  if (server) G.api('/api/ai/assistant').then(function (r) { if (r.ok) { G.assistantAI = !!r.data.available; if (r.data.name && !state.assistantName) state.assistantName = r.data.name; } });

  function cfgPanel() {
    var data = G.v37.adminSettings && G.v37.adminSettings();
    if (!data) { G.v37.loadAdmin && G.v37.loadAdmin(); return '<div class="card g32-panel">Đang tải cấu hình AI…</div>'; }
    var ai = data.ai || {}, f = data.settings.ai.fields;
    var ac = state.assistantConfig || {};
    var pct = ai.monthlyBudget ? Math.min(100, Math.round(100 * (ai.spentThisMonth || 0) / ai.monthlyBudget)) : 0;
    var PN = { anthropic: 'Claude (Anthropic)', openai: 'OpenAI (GPT)' };
    var checkRow = function (p) {
      var st = check[p] || {}, res = st.result, models = (res && res.models || []).map(function (m) { return m.id; });
      var cur = p === 'openai' ? (data.settings.openai && data.settings.openai.fields.model || {}).value : (f.model && f.model.value);
      return '<div class="g32-actions left"><button class="ghost" onclick="v37AICheck(\'' + p + '\')">' + (st.running ? 'Đang kiểm tra…' : '↻ Kiểm tra kết nối ' + (p === 'openai' ? 'OpenAI' : 'Claude')) + '</button>' +
        (res ? (res.ok ? '<span class="g32-pill ok">✓ Khoá hoạt động · model ' + E(res.model) + '</span>' : '<span class="g32-pill off">' + E(res.error || res.hint || 'Lỗi') + '</span>') : '<span class="g32-muted">Lưu khoá rồi bấm Kiểm tra để xem danh sách model của tài khoản.</span>') + '</div>' +
        (models.length ? '<div class="v37-models">Model khả dụng (bấm để chọn): ' + models.slice(0, 40).map(function (m) { return '<button class="ghost' + (m === cur ? ' on' : '') + '" onclick="v37PickModel(\'' + p + '\',\'' + E(m) + '\')">' + E(m) + '</button>'; }).join('') + '</div>' : '');
    };
    return '<div id="v37-aicfg">' +
      '<div class="card g32-panel"><div class="between"><div><span class="eyebrow">CHỈ QUẢN TRỊ HỆ THỐNG THẤY MỤC NÀY</span><h3 style="margin:4px 0">Kết nối AI của công ty ' + (ai.enabled ? '<span class="g32-pill ok">Đang hoạt động · ' + E(PN[ai.provider] || ai.provider) + ' · ' + E(ai.model) + '</span>' : '<span class="g32-pill off">Chưa có khoá API</span>') + '</h3>' +
      '<p class="g32-muted">Dùng được <b>Claude</b> (khoá <code>sk-ant-…</code> từ platform.claude.com) hoặc <b>OpenAI</b> (khoá <code>sk-proj-…</code> từ platform.openai.com → API keys, cần nạp tín dụng). Gói ChatGPT Plus/Team và Claude Pro/Team <b>không</b> bao gồm API. Dán nhầm ô cũng không sao – hệ thống tự nhận loại khoá.</p></div>' +
      '<div class="v37-usage"><b>$' + (ai.spentThisMonth || 0) + '</b> / $' + (ai.monthlyBudget || 0) + ' tháng này<div class="v37-meter"><i style="width:' + pct + '%"></i></div><small>' + (ai.callsThisMonth || 0) + ' lượt gọi · ' + (ai.memoryApproved || 0) + ' báo giá mẫu đã duyệt · ' + (ai.memoryPending || 0) + ' chờ duyệt</small></div></div>' +
      '<h4 class="v41-h4">Chung & Claude</h4>' +
      G.v37.settingsForm('ai', { labels: { apiKey: 'Claude API key (sk-ant-…)', model: 'Model Claude', provider: 'Nhà cung cấp dùng cho AI Báo giá & Trợ lý' }, selects: { provider: ['openai', 'auto', 'anthropic'] } }) +
      '<p class="g32-muted"><b>auto</b> = dùng Claude nếu có khoá Claude, không thì dùng OpenAI.</p>' +
      checkRow('anthropic') +
      '<h4 class="v41-h4">OpenAI</h4>' +
      G.v37.settingsForm('openai', { labels: { apiKey: 'OpenAI API key (sk-proj-… / sk-…)' }, selects: { model: ['gpt-6.1-sol', 'gpt-6-luna', 'gpt-6-sol'], hunterModel: ['', 'gpt-6.1-sol', 'gpt-6-luna'], reasoning: ['low', 'none', 'medium', 'high'], searchTool: ['web_search', 'web_search_preview'] } }) +
      checkRow('openai') + '</div>' +

      '<div class="card g32-panel"><span class="eyebrow">HUẤN LUYỆN TRỢ LÝ AI</span><h3 style="margin:4px 0">Trợ lý trên màn hình & AI báo giá trả lời theo cách của Goku</h3>' +
      '<p class="g32-muted">Mỗi lần nhân viên hỏi, hệ thống tự ghép: hướng dẫn dưới đây + Ratecard hiện hành + hỏi đáp & kinh nghiệm đã duyệt + báo giá Goku đã chốt có brief giống nhất + dữ liệu CRM trong phạm vi quyền của người hỏi. Nhân viên chỉ thấy câu trả lời.</p>' +
      '<div class="g32-grid2"><label class="g32-label">Tên trợ lý<input class="field" id="v37as_name" value="' + E(state.assistantName || 'Goku Bell') + '"></label>' +
      '<label class="g32-label">Giọng điệu<input class="field" id="v37as_tone" value="' + E(ac.aiTone || '') + '" placeholder="vd: thân thiện, ngắn gọn, chuyên nghiệp"></label></div>' +
      '<label class="g32-label">Hướng dẫn riêng (quy tắc nghiệp vụ, cách tư vấn, thông tin công ty, điều không được nói)<textarea class="field" id="v37as_ins" rows="9" placeholder="Ví dụ:\n- Khách ở ngoài TP.HCM/Hà Nội: luôn hỏi địa điểm và nhắc chi phí di chuyển, lưu trú.\n- Tour 360 dưới 10 điểm: gợi ý gói Goku360 cơ bản.\n- Không hứa tiến độ dưới 7 ngày cho phim.\n- Chiết khấu trên 10% cần Sales Director duyệt.">' + E(ac.aiInstructions || '') + '</textarea></label>' +
      '<div class="g32-actions left"><button class="btn" onclick="v37SaveAssistant()">Lưu huấn luyện</button><button class="ghost" onclick="v28Tab(\'knowledge34\')">📚 Kinh nghiệm báo giá & duyệt báo giá cho AI học →</button></div>' +
      '<div class="v37-test"><b>Thử hỏi trợ lý</b> <small class="g32-muted">(trả lời theo quyền của tài khoản Admin)</small><div class="g32-actions left"><input class="field" id="v37as_q" style="flex:1" placeholder="vd: Khách cần chụp ảnh tiến độ 6 đợt ở Bình Dương thì cần hỏi thêm gì?" value="' + E(test.q) + '" onkeydown="if(event.key===\'Enter\')v37AITest()"><button class="btn" onclick="v37AITest()">' + (test.running ? 'Đang hỏi…' : 'Hỏi') + '</button></div>' +
      (test.a ? '<div class="v37-answer">' + E(test.a) + '</div>' : '') + '</div></div></div>';
  }
  window.v37PickModel = function (p, m) { var el = document.getElementById(p === 'openai' ? 'v37s_openai_model' : 'v37s_ai_model'); if (el) { if (el.tagName === 'SELECT' && ![].some.call(el.options, function (o) { return o.value === m; })) { var o = document.createElement('option'); o.value = o.textContent = m; el.appendChild(o); } el.value = m; } notice('Đã chọn ' + m + ' – bấm "Lưu cấu hình" để áp dụng'); };
  window.v37AICheck = function (p) {
    p = p === 'openai' ? 'openai' : 'anthropic';
    check[p] = { running: true, result: (check[p] || {}).result }; render();
    G.api('/api/ai/check?provider=' + p).then(function (r) { check[p] = { running: false, result: r.ok ? r.data : { ok: false, error: (r.data && r.data.error) || 'Không kiểm tra được' } }; G.v37.loadAdmin(true); render(); });
  };
  window.v37SaveAssistant = function () {
    var v = function (id) { return (document.getElementById(id) || {}).value || ''; };
    state.assistantName = v('v37as_name').trim().slice(0, 40) || 'Goku Bell';
    state.assistantConfig = state.assistantConfig || {};
    state.assistantConfig.aiTone = v('v37as_tone').trim().slice(0, 300);
    state.assistantConfig.aiInstructions = v('v37as_ins').slice(0, 6000);
    state.assistantConfig.aiUpdatedAt = new Date().toISOString();
    save(); render(); notice('Đã lưu huấn luyện trợ lý – áp dụng cho mọi nhân viên ngay lần hỏi tiếp theo');
  };
  window.v37AITest = function () {
    var q = (document.getElementById('v37as_q') || {}).value || ''; if (!q.trim()) return;
    test.q = q; test.running = true; test.a = ''; render();
    var send = function () { return G.api('/api/ai/chat', { method: 'POST', body: { message: q, history: [] } }); };
    (window.GokuSync ? GokuSync.flush() : Promise.resolve()).then(send).then(function (r) {
      test.running = false; test.a = r.ok ? (r.data.reply + (r.data.question ? '\n\n' + r.data.question : '')) : ('Lỗi: ' + ((r.data && r.data.error) || r.status)); render();
    });
  };

  // ---------- Gắn vào trang AI Báo giá ----------
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () {
    if (page !== 'aiQuotes') return;
    var root = document.querySelector('main .content'); if (!root) return;
    var tabs = root.querySelector('.v28-tabs');
    state.v28 = state.v28 || {};
    if (tabs) {
      tabs.querySelectorAll('button').forEach(function (b) {
        var oc = b.getAttribute('onclick') || '';
        if (/v28Tab\('providers'\)/.test(oc)) b.remove(); // thay bằng "Cấu hình AI" (Admin)
        else if (!admin() && /Kinh nghiệm báo giá/.test(b.textContent)) b.remove(); // kho huấn luyện chỉ Admin
      });
      if (admin() && server && !tabs.querySelector('.v37-aitab')) {
        var t = document.createElement('button'); t.className = 'v37-aitab' + (state.v28.tab === 'v37ai' ? ' active' : '');
        t.textContent = '⚙ Cấu hình AI'; t.onclick = function () { state.v28.tab = 'v37ai'; render(); };
        tabs.appendChild(t);
        if (state.v28.tab === 'v37ai') tabs.querySelectorAll('button').forEach(function (b) { if (b !== t) b.classList.remove('active', 'on'); });
      }
    }
    if (admin() && server && state.v28.tab === 'providers') state.v28.tab = 'v37ai';
    if (!admin() && ['providers', 'knowledge34', 'v37ai'].indexOf(state.v28.tab) >= 0) { state.v28.tab = 'quote'; setTimeout(render, 0); return; }
    if (admin() && server && state.v28.tab === 'v37ai' && tabs && !root.querySelector('#v37-aicfg')) {
      var sib = tabs.nextElementSibling; while (sib) { var nx = sib.nextElementSibling; sib.style.display = 'none'; sib = nx; }
      var box = document.createElement('div'); box.innerHTML = cfgPanel(); tabs.parentNode.appendChild(box.firstChild);
    }
  });
})();
