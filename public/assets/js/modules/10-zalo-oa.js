/* GOKU CRM V2.9 • Zalo OA demo + assistant fixed position
   All Zalo conversations are simulated and saved to localStorage.
   No Zalo API calls are made by this static HTML. */
(function(){
'use strict';
const ZA={
 segments:['Lead mới','Đang tư vấn','Chờ báo giá','VIP','Đã chốt','Chăm sóc sau bán'],
 statuses:['Chưa xử lý','Đang xử lý','Đã xử lý'],
 assignees:['Chưa phân công','Phạm Tiến Sỹ','Vũ Trường','Hoàng Anh','Lương Minh','Nguyễn Mai','Lê Hà'],
 baseKnowledge:[
  {id:'k1',topic:'Giới thiệu Goku',keywords:'goku,giới thiệu,công ty,profile',answer:'Goku cung cấp dịch vụ chụp ảnh, quay phim, diễn họa 3D, Tour 360 và ứng dụng tương tác. Anh/chị cho em biết tên dự án và nhu cầu để bộ phận phụ trách hỗ trợ cụ thể nhé.',approved:true},
  {id:'k2',topic:'Tour 360',keywords:'tour 360,tham quan ảo,vr',answer:'Goku có dịch vụ Tour 360 cho dự án bất động sản. Phương án triển khai và chi phí phụ thuộc quy mô, loại dữ liệu đầu vào và chức năng. Em xin ghi nhận thông tin để bộ phận phụ trách tư vấn phương án phù hợp.',approved:true},
  {id:'k3',topic:'Gửi brief',keywords:'brief,gửi tài liệu,bản vẽ,đầu vào',answer:'Anh/chị có thể gửi tên dự án, vị trí, quy mô, các hạng mục cần sản xuất và thời gian dự kiến. Goku sẽ kiểm tra và phản hồi khi có đủ thông tin.',approved:true}
 ]
};
const now=Date.now();
function init(){
 if(!state.v29Zalo){
  state.v29Zalo={
   connected:false,
   settings:{oaName:'Goku Việt Nam (demo)',oaId:'',appId:'',delay:10,mode:'suggest',outsideHours:false},
   contacts:[
    {id:'z1',name:'Chị An – CĐT An Phúc',company:'An Phúc',phone:'',segment:'Lead mới',manager:'Phạm Tiến Sỹ'},
    {id:'z2',name:'Anh Minh – Khu đô thị',company:'KĐT Miền Đông',phone:'',segment:'Chờ báo giá',manager:'Vũ Trường'},
    {id:'z3',name:'Chị Hạnh – The Residence',company:'The Residence',phone:'',segment:'Đang tư vấn',manager:'Hoàng Anh'},
    {id:'z4',name:'Anh Khánh – Đối tác cũ',company:'Khách hàng lâu năm',phone:'',segment:'VIP',manager:'Phạm Tiến Sỹ'}
   ],
   conversations:[
    {id:'c1',contactId:'z1',assigned:'Phạm Tiến Sỹ',status:'Chưa xử lý',autoFor:null,reviewedFor:null,messages:[{id:'m101',by:'customer',at:now-23*60000,text:'Bên mình cần quay phim và Tour 360 cho dự án căn hộ. Có thể tư vấn không?'}]},
    {id:'c2',contactId:'z2',assigned:'Vũ Trường',status:'Đang xử lý',autoFor:null,reviewedFor:null,messages:[{id:'m201',by:'customer',at:now-6*60000,text:'Anh cần báo giá dựng 3D và ứng dụng UE. Bên Goku có bảng giá chưa?'}]},
    {id:'c3',contactId:'z3',assigned:'Hoàng Anh',status:'Đang xử lý',autoFor:null,reviewedFor:null,messages:[{id:'m301',by:'customer',at:now-75*60000,text:'Goku có profile giới thiệu công ty không?'},{id:'m302',by:'agent',at:now-65*60000,text:'Em chào chị. Em sẽ gửi profile và kết nối người phụ trách ngay ạ.'}]},
    {id:'c4',contactId:'z4',assigned:'Phạm Tiến Sỹ',status:'Đã xử lý',autoFor:null,reviewedFor:null,messages:[{id:'m401',by:'customer',at:now-1*86400000,text:'Chào Goku, team mình đã nhận được ảnh bàn giao nhé.'},{id:'m402',by:'agent',at:now-23*3600000,text:'Goku cảm ơn anh. Bên em rất vui được đồng hành cùng dự án.'}]}
   ],
   knowledge:JSON.parse(JSON.stringify(ZA.baseKnowledge)),
   logs:[]
  };
 }
 const z=state.v29Zalo;
 z.contacts ||= [];
 z.conversations ||= [];
 z.knowledge ||= JSON.parse(JSON.stringify(ZA.baseKnowledge));
 z.logs ||= [];
 z.settings ||= {oaName:'Goku Việt Nam (demo)',oaId:'',appId:'',delay:10,mode:'suggest'};
 z.settings.delay=Math.min(240,Math.max(1,+z.settings.delay||10));
 state.v29Assistant ||= {open:false,positions:{}};
 state.v29Assistant.positions ||= {};
 state.v24 ||= {permissions:{}};
 state.v24.permissions ||= {};
 for(const [k,v] of Object.entries({sales:true,marketing:true,account:true,production:false})){
  state.v24.permissions[k] ||= {};
  if(typeof state.v24.permissions[k].zalo!=='boolean')state.v24.permissions[k].zalo=v;
 }
 save();
}
init();
let activeTab='inbox',activeConversation='c1',inboxFilter='Tất cả',inboxSearch='',suggestion='',suggestionFor='',newCustomerOpen=false;
const Z=()=>state.v29Zalo;
const roleDept=()=>{
 let r=state.v2Role||'admin';
 if(r==='admin')return 'admin';
 if(r==='bod')return 'bod'; // V5.1: Ban giám đốc
 if(r==='sales_director'||r==='sales')return 'sales';
 if(r.startsWith('mkt_'))return 'marketing';
 if(r.startsWith('account_'))return 'account';
 return 'production';
};
const canUse=()=>roleDept()==='admin'||(Z()&&state.v24?.permissions?.[roleDept()]?.zalo!==false);window.v29CanUse=canUse; // V4.8: dùng để ẩn menu khi không có quyền
const canConfigure=()=>['admin','sales_director','mkt_lead'].includes(state.v2Role);
const adminOnly=()=>state.v2Role==='admin';
function cBy(id){return Z().contacts.find(x=>x.id===id)}
function convBy(id){return Z().conversations.find(x=>x.id===id)}
function lastMsg(c){return c?.messages?.[c.messages.length-1]}
// V4.7: tin nhắn nằm ở bảng SQL – kv chỉ còn tóm tắt (lastInAt / lastOutAt)
function pending(c){const m=lastMsg(c);if(m)return m.by==='customer';return (c?.lastInAt||0)>(c?.lastOutAt||0)}
function isLate(c){return pending(c)&&Date.now()-(lastMsg(c)?.at||c.lastInAt||Date.now())>=Z().settings.delay*60000}
function hhmm(t){return new Date(t).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})}
function elapsed(t){let mins=Math.max(0,Math.floor((Date.now()-t)/60000));return mins<60?mins+' phút':Math.floor(mins/60)+' giờ'}
function log(s){Z().logs.unshift({id:'lg'+Date.now()+Math.random().toString(36).slice(2,5),at:Date.now(),actor:state.v2Role||'admin',text:s});Z().logs=Z().logs.slice(0,120)}
function noticeZ(text){notice(text)}
const html=(x)=>esc(x||'');
function safeAnswer(text){
 const inp=String(text||'').toLocaleLowerCase('vi');
 if(/báo giá|đơn giá|chi phí|bao nhiêu|giảm giá|refund|hoa hồng|điều khoản|hợp đồng|cam kết|hoàn tiền|khiếu nại|phạt|thuế/i.test(inp)){
  return {text:'Goku đã nhận được yêu cầu của anh/chị. Em xin chuyển thông tin tới nhân sự phụ trách để xác nhận phương án và báo giá chính thức. Anh/chị vui lòng cho em biết tên dự án và số điện thoại liên hệ nếu thuận tiện nhé.',type:'handoff',topic:'Cần người phụ trách xác nhận'};
 }
 const matches=Z().knowledge.filter(x=>x.approved).map(x=>({item:x, hits:String(x.keywords||'').split(',').map(k=>k.trim().toLocaleLowerCase('vi')).filter(k=>k&&inp.includes(k)).length})).filter(x=>x.hits>0).sort((a,b)=>b.hits-a.hits);
 if(matches.length)return {text:matches[0].item.answer,type:'approved',topic:matches[0].item.topic};
 return {text:'Goku đã nhận được tin nhắn của anh/chị. Nhân sự phụ trách sẽ sớm phản hồi để tư vấn đúng nhu cầu. Anh/chị có thể cho em biết thêm tên dự án và dịch vụ đang quan tâm nhé.',type:'ack',topic:'Xác nhận tiếp nhận'};
}
function updateStatus(c){if(lastMsg(c)?.by==='customer')c.status='Chưa xử lý';else if(c.status==='Chưa xử lý')c.status='Đang xử lý'}
function processAuto(force=false){
 if(window.GOKU&&GOKU.mode==='server')return 0; // V4.7: chỉ mô phỏng ở bản demo
 if(Z().settings.mode!=='auto')return 0;
 let count=0;
 for(const c of Z().conversations){
  if(!isLate(c))continue;
  let last=lastMsg(c);if(c.autoFor===last.id)continue;
  // Safe acknowledgement only. No commercial commitment or uncontrolled generative output.
  const ans=safeAnswer(last.text);
  c.messages.push({id:'ma'+Date.now()+count,by:'bot',at:Date.now(),text:ans.text,note:'Mô phỏng · chưa gửi Zalo'});
  c.autoFor=last.id;
  c.status='Đang xử lý';
  if(ans.type==='handoff')c.status='Chưa xử lý';
  log('Tự động phản hồi mô phỏng cho '+(cBy(c.contactId)?.name||'Khách hàng')+' · '+ans.topic);
  count++;
 }
 if(count){save();if(force)noticeZ('Đã mô phỏng trả lời '+count+' hội thoại quá hạn. Không có tin nhắn nào được gửi tới Zalo.')}
 return count;
}
function stats(){let cs=Z().conversations;return {pending:cs.filter(pending).length, late:cs.filter(isLate).length, contacts:Z().contacts.length, assigned:cs.filter(x=>x.assigned&&x.assigned!=='Chưa phân công').length}}
function v29Tabs(){return `<div class="v29-tabs">${[['inbox','✉ Hộp thư'],['segments','◫ Nhóm khách hàng'],['automation','✦ Tự động trả lời']].map(([k,t])=>`<button class="${activeTab===k?'active':''}" onclick="v29Tab('${k}')">${t}</button>`).join('')}</div>`}
function v29Inboxes(){
 let cs=Z().conversations.filter(x=>{let contact=cBy(x.contactId),txt=(contact?.name||'')+' '+(contact?.company||'')+' '+(x.messages||[]).map(m=>m.text).join(' ');return txt.toLocaleLowerCase('vi').includes(inboxSearch.toLocaleLowerCase('vi'))&&(inboxFilter==='Tất cả'||(inboxFilter==='Chưa xử lý'&&pending(x))||(inboxFilter==='Quá hạn'&&isLate(x))||(inboxFilter==='Của tôi'&&x.assigned===V2ROLES[state.v2Role]?.name));}).sort((a,b)=>(lastMsg(b)?.at||0)-(lastMsg(a)?.at||0));
 let c=convBy(activeConversation)||cs[0],contact=c&&cBy(c.contactId);
 return `<div class="v29-panel v29-inbox"><div class="v29-threadlist"><div class="v29-inbox-tools"><input aria-label="Tìm hội thoại" placeholder="Tìm khách hàng, nội dung..." value="${html(inboxSearch)}" oninput="v29SetSearch(this.value)"></div><div class="v29-inbox-filter">${['Tất cả','Chưa xử lý','Quá hạn','Của tôi'].map(f=>`<button class="${inboxFilter===f?'active':''}" onclick="v29InboxFilter('${f}')">${f}</button>`).join('')}</div><div class="v29-threadcollection">${cs.map(x=>{let k=cBy(x.contactId),m=lastMsg(x);return `<button class="v29-thread ${c?.id===x.id?'active':''}" onclick="v29Select('${x.id}')"><span class="v29-avatar">${html(k?.name||'?').slice(0,1)}</span><div style="flex:1;min-width:0"><div class="v29-threadname"><span>${html(k?.name||'Khách hàng')}</span><small>${m?hhmm(m.at):''}</small></div><p>${html(m?.text||'Chưa có tin nhắn')}</p><small class="v29-tag">${isLate(x)?'⚠ Quá hạn':pending(x)?'● Chờ phản hồi':html(k?.segment||'')}</small></div></button>`}).join('')||'<p class="v29-info" style="padding:15px">Không có hội thoại phù hợp.</p>'}</div></div>${c&&contact?v29Thread(c,contact):'<div style="padding:25px;color:#8190a5">Chọn một hội thoại để xem chi tiết.</div>'}</div>`;
}
function v29Thread(c,k){
 let m=lastMsg(c),msgId=m?.id,canSuggest=!!m&&m.by==='customer',need=canSuggest?safeAnswer(m.text):null;
 return `<div class="v29-chat"><div class="v29-chathead"><div><strong>${html(k.name)}</strong><div class="meta">${html(k.company)} · Hội thoại OA mô phỏng</div></div><span class="v29-badge ${isLate(c)?'red':pending(c)?'amber':'green'}">${isLate(c)?'Quá hạn phản hồi':pending(c)?'Chờ phản hồi':'Đã phản hồi'}</span></div><div class="v29-chatmeta"><label>Nhóm <select aria-label="Phân nhóm khách" onchange="v29Segment('${k.id}',this.value)">${ZA.segments.map(x=>`<option ${k.segment===x?'selected':''}>${html(x)}</option>`).join('')}</select></label><label>Phụ trách <select aria-label="Người phụ trách" onchange="v29Assign('${c.id}',this.value)">${ZA.assignees.map(x=>`<option ${c.assigned===x?'selected':''}>${html(x)}</option>`).join('')}</select></label><button class="v29-button" style="padding:6px 9px" onclick="v29LinkLead('${c.id}')">↗ Tạo Lead CRM</button></div><div class="v29-messages" id="v29-messages">${(c.messages||[]).map(msg=>`<div class="v29-msg ${msg.by==='customer'?'':'out'} ${msg.by==='bot'?'bot':''}">${html(msg.text)}<small>${msg.by==='customer'?'Khách hàng':msg.by==='bot'?'Trợ lý mô phỏng':'Sales (demo)'} · ${hhmm(msg.at)} ${msg.note?'· '+html(msg.note):''}</small></div>`).join('')}</div><div class="v29-write">${need?`<div class="v29-info" style="margin:0"><strong>✦ Gợi ý AI an toàn:</strong> ${html(need.topic)}${isLate(c)?' · Sales đã quá thời gian phản hồi.':''}</div>`:''}<textarea id="v29-reply" placeholder="Soạn tin nhắn, chỉ lưu trong bản demo; chưa gửi đến Zalo">${suggestionFor===msgId?html(suggestion):''}</textarea><div class="v29-writeActions"><div class="v29-actions"><button class="v29-button" onclick="v29Suggest('${c.id}')">✦ AI gợi ý</button><button class="v29-button" onclick="v29Incoming('${c.id}',false)">+ Khách nhắn thử</button></div><button class="v29-button primary" onclick="v29Send('${c.id}')">Gửi mô phỏng →</button></div></div></div>`;
}
function v29Segments(){let z=Z();return `<div class="v29-panel"><div class="v29-config"><h3 style="margin:0 0 7px">Phân nhóm khách hàng trong CRM</h3><p class="v29-info">Nhóm bên dưới là <b>nhãn chăm sóc khách hàng</b>, không phải nhóm chat Zalo cá nhân. Có thể gắn nhãn theo nhu cầu, trạng thái báo giá hoặc mức độ ưu tiên.</p></div><div class="v29-cards">${ZA.segments.map(s=>`<div class="v29-segcard"><strong>${html(s)}</strong><span>${z.contacts.filter(x=>x.segment===s).length}</span><small>Khách hàng đang được gắn nhãn</small></div>`).join('')}</div><div class="v29-config" style="border-top:1px solid #e8edf6"><h3>Danh sách & phân công</h3><div class="tblwrap"><table class="tbl"><thead><tr><th>Khách hàng</th><th>Đơn vị</th><th>Nhãn CSKH</th><th>Chăm sóc</th><th>CRM</th></tr></thead><tbody>${z.contacts.map(x=>{let c=z.conversations.find(c=>c.contactId===x.id);return `<tr><td><strong>${html(x.name)}</strong></td><td>${html(x.company)}</td><td><select onchange="v29Segment('${x.id}',this.value)">${ZA.segments.map(t=>`<option ${x.segment===t?'selected':''}>${html(t)}</option>`).join('')}</select></td><td>${html(c?.assigned||x.manager)}</td><td><button class="v29-button" onclick="v29LinkLead('${c?.id||''}')">Tạo Lead</button></td></tr>`}).join('')}</tbody></table></div><div class="v29-rule"><strong>Nhóm Zalo OA (GMF) là tính năng riêng:</strong> Zalo OA có khả năng quản lý nhóm GMF nhưng cần ứng dụng được cấp quyền nhóm phù hợp. Demo hiện mới quản lý <b>phân khúc/nhãn khách hàng</b>, chưa nhận hoặc gửi tin trong nhóm GMF. <a href="https://oa.zaloapp.com/home/function/interaction?type=quan-ly-nhom" target="_blank" rel="noopener noreferrer">Tài liệu GMF chính thức ↗</a></div></div></div>`}
function v29Automation(){let s=Z().settings;return `<div class="v29-panel"><div class="v29-config"><h3 style="margin:0 0 8px">Tự động trả lời khi Sales chưa phản hồi</h3><p class="v29-info">Đặt giới hạn chờ, chọn mức tự động hóa và chuẩn hóa câu trả lời. AI chỉ được sử dụng thông tin đã duyệt; giá, chiết khấu, tiến độ cam kết và thông tin hợp đồng phải chuyển nhân sự.</p><div class="v29-formgrid" style="margin-top:16px"><label class="v29-formfield">Thời gian chờ (phút)<input id="v29-delay" type="number" min="1" max="240" value="${s.delay}" ${!canConfigure()?'disabled':''}></label><label class="v29-formfield">Chế độ trả lời<select id="v29-mode" ${!canConfigure()?'disabled':''}><option value="suggest" ${s.mode==='suggest'?'selected':''}>Chỉ gợi ý để Sales duyệt (khuyến nghị)</option><option value="auto" ${s.mode==='auto'?'selected':''}>Tự gửi mẫu an toàn khi quá hạn (mô phỏng)</option><option value="off" ${s.mode==='off'?'selected':''}>Tắt gợi ý và tự động</option></select></label></div><div class="v29-actions" style="margin-top:15px">${canConfigure()?'<button class="v29-button primary" onclick="v29SaveAutomation()">Lưu cài đặt</button>':''}<button class="v29-button" onclick="v29DemoCheck()">▶ Kiểm tra phản hồi quá hạn</button><button class="v29-button" onclick="v29AddSample()">+ Tạo khách nhắn quá hạn</button></div><div class="v29-rule"><strong>Quy tắc chống trả lời sai:</strong> không tự báo giá, không hứa chiết khấu hoặc ngày bàn giao; phản hồi bảo đảm nguồn thông tin được duyệt và chuyển hồ sơ có yêu cầu thương mại cho Sales. Mỗi tin nhắn đến chỉ được tự trả lời một lần trong mô phỏng. <b>Đây không phải tích hợp đang gửi Zalo thật.</b></div><h3 style="margin-top:22px">Kho câu trả lời đã duyệt</h3>${Z().knowledge.map(x=>`<div class="v29-kbrow"><strong>${html(x.topic)}</strong><span>${html(x.answer)}</span><span>${x.approved?'✓ Đã duyệt':(adminOnly()?`<button class="v29-button" onclick="v29ApproveKnowledge('${x.id}')">Duyệt</button>`:'Chờ Admin duyệt')}</span></div>`).join('')}<div class="v29-actions" style="margin-top:14px">${canConfigure()?'<button class="v29-button" onclick="v29AddKnowledge()">+ Thêm câu trả lời chuẩn</button>':''}</div><h3 style="margin-top:20px">Nhật ký phản hồi mô phỏng</h3>${Z().logs.slice(0,8).map(x=>`<div class="v29-logrow"><span>${html(x.text)}</span><small>${hhmm(x.at)}</small></div>`).join('')||'<div class="v29-info">Chưa có sự kiện.</div>'}</div></div>`}
// V4.7: bỏ phần "Kết nối OA" cũ (form demo không kết nối). Cấu hình thật: thẻ V3.7 G.v37.zaloAdmin trong tab Kết nối của trang Zalo OA (v47/zalo-oa.js).
window.v29Page=function(){
 if(!canUse())return `<div class="card"><h2>Chưa được cấp quyền Zalo OA</h2><p>Vui lòng liên hệ Admin để được cấp quyền tại Trung tâm quản trị.</p><button class="btn" onclick="goto('dashboard')">Về Tổng quan</button></div>`;
 const st=stats();return `<section class="v29-zalo"><div class="v29-hero"><div><div class="v29-eyebrow">GOKU CRM · CHĂM SÓC KHÁCH HÀNG</div><h1>Zalo Official Account</h1><p>Quản lý hội thoại, phân nhóm khách, phân công Sales và theo dõi phản hồi quá hạn.</p></div><div class="v29-actions"><span class="v29-badge amber">DỮ LIỆU DEMO</span></div></div><div class="v29-metrics"><div class="v29-metric"><span class="label">Hội thoại chờ phản hồi</span><strong>${st.pending}</strong><small>Khách đang cần hỗ trợ</small></div><div class="v29-metric"><span class="label">Quá thời gian chờ</span><strong>${st.late}</strong><small>Chuyển tới nhân sự phụ trách</small></div><div class="v29-metric"><span class="label">Khách hàng theo dõi</span><strong>${st.contacts}</strong><small>Nhóm và nhãn CSKH</small></div><div class="v29-metric"><span class="label">Hội thoại đã phân công</span><strong>${st.assigned}</strong><small>Người phụ trách rõ ràng</small></div></div>${v29Tabs()}${activeTab==='inbox'?v29Inboxes():activeTab==='segments'?v29Segments():v29Automation()}<p class="v29-info">Bản V2.9 mô phỏng nghiệp vụ trên trình duyệt. Để nhận/gửi tin Zalo thật cần tích hợp OpenAPI qua backend, cấp quyền hợp lệ và tuân thủ chính sách nhắn tin của Zalo OA.</p></section>`;
};
window.v29Tab=function(tab){activeTab=tab;suggestion='';suggestionFor='';render()};
window.v29InboxFilter=function(v){inboxFilter=v;render()};
window.v29SetSearch=function(v){inboxSearch=v;render();const e=document.querySelector('.v29-inbox-tools input');if(e){e.focus();e.setSelectionRange(v.length,v.length)}};
window.v29Select=function(id){activeConversation=id;suggestion='';suggestionFor='';render()};
window.v29Segment=function(id,s){let k=cBy(id);if(!k||!ZA.segments.includes(s))return;k.segment=s;log('Đổi nhóm khách '+k.name+' → '+s);save();render()};
window.v29Assign=function(id,s){let c=convBy(id);if(!c||!ZA.assignees.includes(s))return;c.assigned=s;let k=cBy(c.contactId);if(k)k.manager=s;log('Giao hội thoại '+(k?.name||'')+' cho '+s);save();render()};
window.v29Suggest=function(id){let c=convBy(id),m=lastMsg(c);if(!m||m.by!=='customer'){noticeZ('Chưa có yêu cầu mới của khách để gợi ý.');return}
 const a=safeAnswer(m.text);suggestion=a.text;suggestionFor=m.id;
 const t=document.getElementById('v29-reply');if(t){t.value=suggestion;t.focus()}noticeZ('Đã chèn gợi ý từ kho kiến thức đã duyệt · cần người phụ trách xác nhận trước khi gửi');};
window.v29Send=function(id){let c=convBy(id);if(!c)return;let t=document.getElementById('v29-reply'),value=t?.value.trim();if(!value)return noticeZ('Hãy nhập nội dung trả lời');if(value.length>1800)return noticeZ('Tin nhắn thử tối đa 1.800 ký tự');c.messages.push({id:'m'+Date.now(),by:'agent',at:Date.now(),text:value,note:'Lưu nội bộ · chưa gửi Zalo'});c.status='Đang xử lý';log('Sales phản hồi mô phỏng: '+(cBy(c.contactId)?.name||''));suggestionFor='';suggestion='';save();render();noticeZ('Đã ghi tin nhắn vào demo; chưa gửi đến Zalo')};
window.v29Incoming=function(id,older){let c=convBy(id);if(!c)return;let x=prompt('Nhập tin nhắn mô phỏng từ khách hàng:','Anh muốn xem thêm bản demo Tour 360 và hỏi chi phí triển khai.');if(x===null)return;x=x.trim().slice(0,1200);if(!x)return;c.messages.push({id:'mi'+Date.now(),by:'customer',at:Date.now()-(older?(Z().settings.delay+4)*60000:0),text:x});c.status='Chưa xử lý';c.autoFor=null;log('Khách nhắn thử: '+(cBy(c.contactId)?.name||''));save();render();noticeZ(older?'Đã tạo tin khách quá hạn (mô phỏng)':'Đã tạo tin nhắn khách trong demo')};
window.v29AddSample=function(){let c=Z().conversations.find(x=>x.id==='c1')||Z().conversations[0];if(!c)return;let m={id:'sample'+Date.now(),by:'customer',at:Date.now()-(Z().settings.delay+3)*60000,text:'Goku ơi, bên anh muốn tìm hiểu về Tour 360 cho dự án. Nhờ tư vấn giúp nhé.'};c.messages.push(m);c.status='Chưa xử lý';c.autoFor=null;activeConversation=c.id;log('Tạo khách nhắn quá hạn để kiểm thử');save();render();noticeZ('Đã tạo tin khách quá hạn trong demo. Chọn “Kiểm tra phản hồi quá hạn” để chạy thử.')};
window.v29DemoCheck=function(){let n=processAuto(true);render();if(!n)noticeZ(Z().settings.mode==='auto'?'Không có tin quá hạn mới cần phản hồi.':'Đang ở chế độ gợi ý/tắt. Bật tự trả lời mô phỏng nếu muốn thử.')};
window.v29SaveAutomation=function(){if(!canConfigure())return noticeZ('Chỉ Admin hoặc trưởng Sales/Marketing được chỉnh tự động hóa');let d=Math.min(240,Math.max(1,parseInt(document.querySelector('#v29-delay')?.value,10)||10)),m=document.querySelector('#v29-mode')?.value;if(!['auto','suggest','off'].includes(m))return;Z().settings.delay=d;Z().settings.mode=m;log('Cập nhật chế độ tự động hóa: '+m+', chờ '+d+' phút');save();render();noticeZ('Đã lưu cấu hình, bản demo không gửi Zalo thật')};
window.v29AddKnowledge=function(){if(!canConfigure())return;let topic=prompt('Tên chủ đề kiến thức (chỉ nội dung đã được duyệt):');if(!topic)return;let keys=prompt('Từ khóa nhận diện, phân cách bằng dấu phẩy:');if(!keys)return;let ans=prompt('Câu trả lời chuẩn Goku:');if(!ans)return;topic=topic.trim().slice(0,100);keys=keys.trim().slice(0,200);ans=ans.trim().slice(0,1200);if(!topic||!keys||!ans)return;Z().knowledge.push({id:'k'+Date.now(),topic,keywords:keys,answer:ans,approved:adminOnly()});log('Tạo câu trả lời: '+topic+(adminOnly()?' · đã duyệt':' · chờ duyệt'));save();render();noticeZ(adminOnly()?'Đã thêm câu trả lời chuẩn':'Đã thêm nội dung chờ Admin duyệt')};

window.v29ApproveKnowledge=function(id){if(!adminOnly())return noticeZ('Chỉ Admin duyệt nội dung phản hồi chuẩn');let x=Z().knowledge.find(x=>x.id===id);if(!x)return;x.approved=true;log('Admin đã duyệt câu trả lời: '+x.topic);save();render();noticeZ('Đã duyệt câu trả lời cho trợ lý Zalo OA')};
window.v29SaveConnection=function(){if(!adminOnly())return;Z().settings.oaName=(document.getElementById('v29-oaName')?.value||'').trim().slice(0,110);Z().settings.oaId=(document.getElementById('v29-oaId')?.value||'').trim().slice(0,70);Z().settings.appId=(document.getElementById('v29-appId')?.value||'').trim().slice(0,70);save();noticeZ('Đã lưu thông tin định danh công khai. Chưa kết nối API Zalo OA.')};
window.v29LinkLead=function(id){let c=convBy(id);if(!c)return noticeZ('Chưa có hội thoại để tạo Lead');let k=cBy(c.contactId);if(!k)return;let exists=state.leads.find(x=>x.zaloContactId===k.id);if(exists){noticeZ('Khách hàng đã được tạo Lead #'+exists.id);return}
 let idLead=Date.now(),allMsgs=(c.messages||[]).filter(m=>m.by==='customer').map(m=>m.text).join(' · ').slice(0,250);state.leads.unshift({id:idLead,zaloContactId:k.id,name:k.company||k.name,person:k.name,phone:k.phone||'',email:'',source:'Zalo OA',campaign:'Hội thoại Goku OA',service:'Tour 360',score:70,bucket:'Tiếp cận',status:'Chờ Sales nhận',sales:c.assigned==='Chưa phân công'?'':c.assigned,note:[{text:'Lead được tạo từ hội thoại Zalo OA (demo). '+allMsgs,date:new Date().toLocaleDateString('vi-VN')}],created:new Date().toISOString().slice(0,10)});log('Tạo Lead CRM từ Zalo OA: '+k.name);save();noticeZ('Đã tạo Lead từ hội thoại (demo)');goto('leads')};
window.v29SetPermission=function(dep,allowed){if(!adminOnly())return;if(!state.v24?.permissions?.[dep])return;state.v24.permissions[dep].zalo=!!allowed;log('Admin '+(allowed?'cấp':'thu hồi')+' quyền Zalo OA cho phòng '+dep);save();render();noticeZ('Đã thay đổi quyền Zalo OA (mô phỏng).')};

// Drop legacy free-floating bot DOM. V2.9 uses a compact draggable icon that cannot be stranded off screen.
function constrain(x,y){const w=window.innerWidth,h=window.innerHeight,low=window.matchMedia('(max-width: 760px)').matches?110:24;return {x:Math.max(8,Math.min(w-77,x)),y:Math.max(78,Math.min(h-80-low,y))}}
function assistantPos(){let map=state.v29Assistant.positions||{},p=map[state.v2Role],w=window.innerWidth,h=window.innerHeight;let x=p&&Number.isFinite(p.rx)?p.rx*(w-78):w-100,y=p&&Number.isFinite(p.ry)?p.ry*(h-80):(h-(w<760?185:165));return constrain(x,y)}
function assistantElement(){
 const cfg=state.assistantConfig||{};if(cfg.enabled===false||drawer)return '';
 const pos=assistantPos();const jobs=(typeof v2TaskListForAssistant==='function'?v2TaskListForAssistant():state.tasks.filter(t=>!t.done));const count=jobs.length;
 const active=state.v29Assistant.open;
 const cls=pos.x<360?'v29-panel-right':'';
 return `<div id="v29-assistant" class="v29-assistant ${cls}" style="left:${Math.round(pos.x)}px;top:${Math.round(pos.y)}px"><button class="v29-ai-trigger" onpointerdown="v29DragAssistant(event)" onclick="v29AssistantTap(event)" title="Nhấn mở trợ lý · Giữ kéo đến vị trí bất kỳ" aria-label="Trợ lý AI Goku"><img src="${robotImage}" alt="Trợ lý Goku">${count?`<span class="v29-ai-count">${count>99?'99+':count}</span>`:''}</button>${active?`<div class="v29-ai-panel"><div class="v29-ai-head"><div><strong>${html(state.assistantName||'Goku Bell')}</strong><span>Trợ lý của ${html(v2Persona())}</span><span class="v29-ai-grip">Kéo hình robot để đổi vị trí</span></div><button onclick="v29AssistantClose()">✕</button></div><div class="v29-ai-body">${count?`Anh/chị đang có <strong>${count} công việc</strong> cần theo dõi. Ưu tiên: <strong>${html(jobs[0]?.text||'')}</strong>.`:'Chưa có việc mới cần nhắc. Có thể truy cập Báo giá AI hoặc hộp thư Zalo OA.'}</div><div class="v29-ai-links"><button onclick="v29AssistantGoto('tasks')">☑ Công việc</button><button onclick="v29AssistantGoto('zalo')">✉ Zalo OA</button><button onclick="v29AssistantGoto('aiQuotes')">✦ AI Báo giá</button><button onclick="v29AssistantReset()">⌖ Đặt lại vị trí</button></div></div>`:''}</div>`;
}
let dragGesture=false,ignoreClick=false;
window.v29DragAssistant=function(ev){if(ev.pointerType==='mouse'&&ev.button!==0)return;
 let root=document.getElementById('v29-assistant');if(!root)return;const btn=ev.currentTarget;let rect=root.getBoundingClientRect();let sx=ev.clientX,sy=ev.clientY,px=rect.left,py=rect.top;dragGesture=false;btn.setPointerCapture?.(ev.pointerId);
 const move=e=>{let dx=e.clientX-sx,dy=e.clientY-sy;if(!dragGesture&&Math.hypot(dx,dy)>7)dragGesture=true;if(!dragGesture)return;ev.preventDefault();root.classList.add('v29-dragging');let p=constrain(px+dx,py+dy);root.style.left=p.x+'px';root.style.top=p.y+'px';root.classList.toggle('v29-panel-right',p.x<360)};
 const stop=e=>{btn.removeEventListener('pointermove',move);btn.removeEventListener('pointerup',stop);btn.removeEventListener('pointercancel',stop);root.classList.remove('v29-dragging');if(!dragGesture)return;ignoreClick=true;const r=root.getBoundingClientRect(),pos=constrain(r.left,r.top);state.v29Assistant.positions[state.v2Role]={rx:pos.x/Math.max(1,window.innerWidth-78),ry:pos.y/Math.max(1,window.innerHeight-80)};save();setTimeout(()=>{ignoreClick=false},180)};
 btn.addEventListener('pointermove',move);btn.addEventListener('pointerup',stop,{once:true});btn.addEventListener('pointercancel',stop,{once:true});};
window.v29AssistantTap=function(){if(ignoreClick||dragGesture)return;state.v29Assistant.open=!state.v29Assistant.open;save();render()};
window.v29AssistantClose=function(){state.v29Assistant.open=false;save();render()};
window.v29AssistantGoto=function(p){state.v29Assistant.open=false;save();if(p==='zalo'&&!canUse())return noticeZ('Tài khoản chưa được cấp quyền Zalo OA');goto(p)};
window.v29AssistantReset=function(){delete state.v29Assistant.positions[state.v2Role];state.v29Assistant.open=false;save();render();noticeZ('Đã đưa trợ lý về vị trí mặc định')};
function adjustAssistant(){let root=document.getElementById('v29-assistant');if(!root)return;let p=assistantPos();root.style.left=p.x+'px';root.style.top=p.y+'px';root.classList.toggle('v29-panel-right',p.x<360)}
window.addEventListener('resize',adjustAssistant);
function injectPermissionToggle(){
 // The existing Admin permissions matrix is built inside the V2.4 closure, so append an equivalent row here.
 let table=document.querySelector('.v24-matrix');if(!table||table.querySelector('.v29-permission-row'))return;
 let ds=state.v24?.departments||[];let row=document.createElement('tr');row.className='v29-permission-row';row.innerHTML=`<td><strong>✉ Zalo OA · Chăm sóc khách hàng</strong></td>${ds.map(d=>`<td><label class="v24-switch"><input type="checkbox" ${state.v24.permissions[d.id]?.zalo!==false?'checked':''} onchange="v29SetPermission('${d.id}',this.checked)"><span></span></label></td>`).join('')}`;table.querySelector('tbody')?.appendChild(row);
}
const oldRender=render;
render=function(){
 if(page==='zalo'&&!canUse())page='dashboard';
 oldRender();
 
 if(page==='zalo'){
  let content=document.querySelector('.content');if(content)content.innerHTML=window.v29Page();
 }
 let side=document.querySelector('.side');if(side&&canUse()){
  let b=document.createElement('button');b.className='nav v29-nav '+(page==='zalo'?'active':'');b.innerHTML='<span class="navicon">✉</span><span>Zalo OA</span><span class="navBadge">'+stats().pending+'</span>';b.onclick=()=>goto('zalo');let other=[...side.querySelectorAll('.nav')].find(x=>x.textContent.includes('Lead Marketing'));if(other)other.after(b);else side.append(b);
 }
 let bottom=document.querySelector('.mobileBottomNav');if(bottom&&canUse()){
  let b=document.createElement('button');b.className='v29-mobile-nav '+(page==='zalo'?'active':'');b.innerHTML='✉<small>Zalo OA</small>';b.onclick=()=>goto('zalo');bottom.insertBefore(b,bottom.firstChild);
 }
 injectPermissionToggle();
 if(page==='adminCenter'){let integr=document.querySelector('.v24-integgrid');if(integr&&!integr.querySelector('.v29-int-link')){let box=document.createElement('div');box.className='v24-integration v29-int-link';box.innerHTML='<div class="v24-integicon">✉</div><div><h3>Zalo OA · CSKH tự động</h3><p>Hộp thư chat Zalo OA: nhận & trả lời tin thật, phân công, tag, ghi chú nội bộ, tạo Lead.</p></div><button class="v29-button" onclick="goto(\'zalo\')">Mở quản lý Zalo OA →</button>';integr.appendChild(box)}}
 document.querySelectorAll('.assistantDock,.botLauncher').forEach(e=>e.remove());
 document.getElementById('v29-assistant')?.remove();
 document.body.insertAdjacentHTML('beforeend',assistantElement());
};
const oldGoto=goto;goto=function(p){if(p==='zalo'&&!canUse())return noticeZ('Chưa được cấp quyền Zalo OA');return oldGoto(p)};
// Only while the demo tab is open. Live automation must be implemented as a backend job.
setInterval(()=>{if(!Z()?.settings||page!=='zalo')return;if(processAuto(false))(window.GOKU.safeRender||render)()},30000);
})();
