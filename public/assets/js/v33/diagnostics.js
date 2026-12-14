/* Goku CRM V3.3 · Trạng thái hệ thống và kiểm tra dữ liệu không phụ thuộc dịch vụ ngoài. */
(function () {
  'use strict';
  var G = window.GOKU;
  var esc = G.esc || function (s) { return String(s||'').replace(/[&<>"']/g, function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]}); };
  function label(ok) { return ok ? '<span class="g33-status ok">Hoạt động</span>' : '<span class="g33-status off">Chưa kết nối</span>'; }
  function money(v) { return Number(v||0).toLocaleString('vi-VN')+' đ'; }
  function checks() {
    var cs=Array.isArray(state.contracts)?state.contracts:[], rs=Array.isArray(state.receipts)?state.receipts:[];
    var anomalies=[];
    rs.forEach(function(r){if(!cs.some(function(c){return String(c.id)===String(r.contractId)})) anomalies.push('Phiếu '+(r.code||r.id)+' chưa có hợp đồng tương ứng');});
    cs.forEach(function(c){var paid=rs.filter(function(r){return String(r.contractId)===String(c.id)&&r.status==='Đã xác nhận'}).reduce(function(a,r){return a+(Number(r.amount)||0)},0);
      if(paid>Number(c.total||0)+.01) anomalies.push((c.code||c.id)+': tiền đã thu vượt tổng giá trị HĐ ('+money(paid)+' / '+money(c.total)+')');
    });
    return anomalies;
  }
  function card() {
    var online=G.mode==='server', info=G.integrations||{}, anomalies=checks();
    return '<section id="g33-diagnostics" class="card g33-diagnostics">'+
      '<div class="between"><div><h3 style="margin:0 0 5px">Kiểm tra hệ thống · V3.3</h3><p class="sub">Giúp kiểm tra đúng môi trường và phát hiện sai lệch dữ liệu trước khi đối soát.</p></div>'+
      (online?'<button class="ghost" onclick="g33CheckConnections()">↻ Kiểm tra kết nối</button>':'<span class="g33-status off">DEMO · không đồng bộ</span>')+'</div>'+
      '<div class="g33-grid">'+
      '<div><small>Cơ sở dữ liệu</small><strong>'+ (online ? 'Máy chủ CRM' : 'Trình duyệt')+'</strong>'+label(online)+'</div>'+
      '<div><small>Đồng bộ</small><strong>'+ (online ? 'Dữ liệu dùng chung' : 'Chỉ trên thiết bị') +'</strong><span id="g33-sync-state">'+(online ? esc(window.GokuSync?.status?.() || 'đang kiểm tra') : 'Không có máy chủ')+'</span></div>'+
      '<div><small>Claude AI</small><strong>'+ (info.ai?.model ? esc(info.ai.model) : 'Claude') +'</strong>'+label(online&&!!info.ai?.enabled)+'</div>'+
      '<div><small>Lark</small><strong>Lịch · Email</strong>'+label(online&&!!info.lark?.enabled)+'</div>'+
      '<div><small>Zalo OA</small><strong>CSKH</strong>'+label(online&&!!info.zalo?.connected)+'</div>'+
      '<div><small>Đối soát dữ liệu</small><strong>'+anomalies.length+' cảnh báo</strong><span class="g33-status '+(anomalies.length?'warn':'ok')+'">'+(anomalies.length?'Cần kiểm tra':'Không có chênh lệch phát hiện')+'</span></div>'+
      '</div>'+ (anomalies.length?'<div class="g33-warnings">'+anomalies.slice(0,8).map(function(t){return '<p>⚠ '+esc(t)+'</p>'}).join('')+'</div>':'')+
      (online?'<p class="legend" id="g33-connection-result">Kiểm tra API chỉ đọc trạng thái, không gửi tin nhắn hoặc gọi AI trả phí.</p>':'<p class="legend">Chế độ demo chỉ dùng để kiểm thử giao diện. Không nhập dữ liệu kinh doanh thật.</p>')+'</section>';
  }
  window.g33CheckConnections = function () {
    if(G.mode!=='server')return;
    var el=document.getElementById('g33-connection-result');if(el)el.textContent='Đang kiểm tra…';
    Promise.all(['/api/health','/api/ai/status','/api/lark/status','/api/zalo/status'].map(function(url){return G.api(url).then(function(r){return url.split('/').pop()+': '+(r.ok?'OK':r.status)}).catch(function(){return url.split('/').pop()+': lỗi mạng'})})).then(function(result){if(el)el.textContent='Kết quả: '+result.join(' · ');});
  };
  G.afterRender=G.afterRender||[];
  G.afterRender.push(function(){
    if(page!=='settings')return;
    var root=document.querySelector('main .content');
    if(!root||document.getElementById('g33-diagnostics'))return;
    root.insertAdjacentHTML('afterbegin', card());
  });
})();
