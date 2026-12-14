/* Goku CRM V5.0 · Kiểm tra cấu hình sau khi nâng cấp (chỉ Admin)
   - Lần đầu mở bản mới: báo tóm tắt cấu hình được giữ lại (AI, Zalo OA, Lark).
   - Nếu khoá bí mật đã lưu trong CRM không giải mã được (thiếu / sai data/secret.key của bản cũ): thanh cảnh báo đỏ
     kèm hướng dẫn chạy "npm run migrate" – cho tới khi được xử lý. */
(function () {
  'use strict';
  var G = window.GOKU; if (G.mode !== 'server' || !G.user || G.user.role !== 'admin') return;
  var E = G.esc, H = null;
  function bar() {
    if (!H || !H.secrets || !H.secrets.unreadable) return;
    var c = document.querySelector('main .content'); if (!c || c.querySelector('.g50-bar')) return;
    var d = document.createElement('div'); d.className = 'g50-bar';
    d.innerHTML = '<b>⚠ ' + H.secrets.unreadable + ' khoá bí mật không đọc được sau khi nâng cấp</b> (' + E(H.secrets.keys.slice(0, 4).join(', ')) + ').' +
      '<span>Bản mới đang thiếu file <code>data/secret.key</code> của bản cũ nên chưa đọc được API key AI / App Secret Zalo OA đã cài. Trên VPS chạy trong thư mục bản mới: <code>npm run migrate -- /thu-muc-ban-cu</code> rồi <code>pm2 restart goku-crm</code>. Không cần nhập lại khoá.</span>';
    c.prepend(d);
  }
  function summary() {
    var seen = ''; try { seen = localStorage.getItem('goku-v50-upgrade') || ''; } catch (e) {}
    if (seen === G.version || (H.secrets && H.secrets.unreadable)) return;
    try { localStorage.setItem('goku-v50-upgrade', G.version); } catch (e) {}
    var row = function (okv, t) { return '<li class="' + (okv ? 'ok' : 'no') + '">' + (okv ? '✓ ' : '○ ') + t + '</li>'; };
    var ai = H.ai || {}, z = H.zalo || {};
    G.modal('<div class="between"><h2>Đã nâng cấp lên V' + E(G.version) + '</h2><button class="ghost" onclick="g32Close()">✕</button></div>' +
      '<p class="g32-muted">Cấu hình đang chạy được giữ nguyên:</p><ul class="g50-list">' +
      row(ai.enabled, 'AI: ' + (ai.enabled ? E(ai.provider === 'openai' ? 'OpenAI · ' + (ai.openaiModel || '') : 'Claude · ' + (ai.anthropicModel || '')) : 'chưa cấu hình')) +
      row(z.connected, 'Zalo OA: ' + (z.connected ? 'đã kết nối' + (z.oaId ? ' (OA ' + E(z.oaId) + ')' : '') : z.configured ? 'đã có App ID, chưa kết nối OA' : 'chưa cấu hình')) +
      row(H.lark, 'Lark: ' + (H.lark ? 'đã kết nối' : 'chưa cấu hình')) +
      row(true, 'Tài khoản, phân quyền, dữ liệu CRM, thông báo đẩy') + '</ul>' +
      '<p class="g32-muted" style="font-size:12px">Mới ở bản này: Trò chuyện nội bộ (menu dưới Tổng quan), hồ sơ & ảnh đại diện, tin chúc mừng deal Chốt.</p>' +
      '<div class="g32-actions"><button class="btn" onclick="g32Close()">Đã hiểu</button></div>');
  }
  setTimeout(function () {
    G.api('/api/admin/config-health').then(function (r) { if (!r.ok) return; H = r.data; bar(); summary(); });
  }, 2500);
  G.afterRender = G.afterRender || [];
  G.afterRender.push(function () { try { bar(); } catch (e) {} });
})();
