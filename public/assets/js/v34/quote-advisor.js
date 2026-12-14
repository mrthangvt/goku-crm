/* Goku CRM V3.4 · Một luồng hướng dẫn brief → Ratecard → kiểm tra → xuất.
   AI chỉ phân tích phạm vi và hạng mục. Giá & VAT lấy từ Ratecard hoặc người có quyền nhập. */
(function(){
'use strict';
const G=window.GOKU, server=G.mode==='server';
const clean=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');
const cat=window.GOKU_V28_CATALOG||[];
let status=null,statusAt=0,busy=false;
state.v34QuoteKnowledge ||= [];
state.v34BriefReview ||= {questions:[],assumptions:[],confidence:'',summary:'',source:''};
const knowledge=()=>state.v34QuoteKnowledge;
const manager=()=>(G.user?.role||state.v2Role)==='admin';
function activeProfile(){
 if (server) return {name:G.user?.name||'',gender:G.user?.gender||''};
 const r=typeof v2Role==='function'?v2Role():null;
 return {name:r?.name||state.demoUser||'',gender:r?.gender||state.userProfiles?.[r?.name]?.gender||''};
}
function currentName(){return String(activeProfile().name||'').trim()}
function gender(){const g=activeProfile().gender;return g==='Nam'||g==='Nữ'?g:''}
function shortName(){return currentName().replace(/\s+/g,' ')} // V4.6.3: hiện đủ họ tên người đăng nhập (trước cắt 2 chữ cuối → "trị Goku")
function prefix(){return gender()==='Nam'?'anh':gender()==='Nữ'?'chị':''}
function greeting(){const hr=new Date().getHours();return hr<11?'Chào buổi sáng':hr<18?'Chào buổi chiều':'Chào buổi tối'}
function greetingText(){const name=shortName(),p=prefix();return `${greeting()}${name?', '+(p?p+' ':'')+name:''}`}
function assistantAddress(){const name=shortName(),p=prefix();return p?(p==='anh'?'Anh':'Chị')+(name?' '+name:''):(name||'Bạn')}
window.GokuV34={greetingText,assistantAddress};
function refreshGreeting(){
 if(page!=='dashboard')return;
 const el=document.querySelector('.content .hrow h1.title');
 if(el&&(!el.dataset.g34||el.dataset.g34==='1')){el.textContent=greetingText();el.dataset.g34='1';}
}
setInterval(refreshGreeting,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshGreeting()});
function scrollSidebar(){
 const side=document.querySelector('.side');if(!side||side.querySelector(':scope > .g34-side-scroll'))return;
 const brand=side.querySelector(':scope > .brand'),org=side.querySelector(':scope > .org'),foot=side.querySelector(':scope > .sidefoot');
 const scroll=document.createElement('div');scroll.className='g34-side-scroll';scroll.setAttribute('aria-label','Điều hướng CRM');
 let prev=0;try{prev=Number(sessionStorage.getItem('g34-side-top')||0)}catch{}
 const children=Array.from(side.children).filter(el=>el!==brand&&el!==org&&el!==foot);
 children.forEach(el=>scroll.appendChild(el));
 if(foot)side.insertBefore(scroll,foot);else side.appendChild(scroll);
 scroll.scrollTop=prev;
 scroll.addEventListener('scroll',()=>{try{sessionStorage.setItem('g34-side-top',String(scroll.scrollTop))}catch{}},{passive:true});
}
function userChrome(){
 let s=document.querySelector('.side .org span:nth-child(2) span');if(s)s.textContent='Không gian làm việc';
 document.querySelectorAll('.lockbadge,#g32-demo,.v25-badge').forEach(el=>{
  if(el.classList.contains('v25-badge'))el.remove();else el.remove();
 });
 const nav=[...document.querySelectorAll('.side .nav')].find(x=>x.textContent.includes('AI Báo giá'));
 if(nav)nav.querySelector('.v25-badge')?.remove();
 const n=document.querySelector('.v30-notice-main');if(n&&n.textContent.includes('Anh/chị'))n.innerHTML=n.innerHTML.replace('Anh/chị',clean(assistantAddress()));
}
function review(){
 const q=state.v26||{},v=state.v28||{},items=q.draft||[],d=(state.deals||[]).find(x=>+x.id===+q.dealId)||{};
 const warnings=[],blocks=[],duplicates={};
 if(!String(q.brief||'').trim())warnings.push('Brief chưa ghi rõ phạm vi công việc.');
 if(!String(q.customer||d.customer||'').trim())warnings.push('Chưa có tên khách hàng.');
 if(!String(q.project||d.name||'').trim())warnings.push('Chưa có tên dự án.');
 if(!items.length)blocks.push('Chưa có hạng mục dịch vụ.');
 items.forEach((x,i)=>{
  const idx=i+1,num=Number(x.qty),p=x.price;
  if(!String(x.name||'').trim())blocks.push('Dòng '+idx+': thiếu tên hạng mục.');
  if(!Number.isFinite(num)||num<=0)blocks.push('Dòng '+idx+': số lượng chưa xác nhận.');
  if(p===null||p===undefined||p==='')warnings.push('Dòng '+idx+': chưa có đơn giá.');
  else if(!Number.isFinite(Number(p))||Number(p)<0)blocks.push('Dòng '+idx+': đơn giá không hợp lệ.');
  if(!['0','8','10','KCT'].includes(String(x.vat)))warnings.push('Dòng '+idx+': VAT chưa xác định.');
  if(x.taxReview)warnings.push('Dòng '+idx+': VAT phải được kiểm tra trước khi phát hành.');
  if(x.code){duplicates[x.code]=(duplicates[x.code]||0)+1}
 });
 Object.keys(duplicates).filter(k=>duplicates[k]>1).forEach(k=>warnings.push('Mã '+k+' lặp '+duplicates[k]+' dòng: kiểm tra có chủ ý hay không.'));
 return {warnings,blocks,ready:!warnings.length&&!blocks.length};
}
function reviewHTML(){const x=review(),brief=state.v34BriefReview||{},has=!!(state.v26?.draft||[]).length;
 const title=x.ready?'Đủ thông tin để kiểm tra phê duyệt':x.blocks.length?'Cần sửa trước khi xuất':'Cần xác nhận trước khi gửi khách';
 return `<section class="g34-review ${x.ready?'ok':x.blocks.length?'critical':'warn'}" aria-label="Kiểm tra báo giá"><div class="g34-review-title"><strong>✓ Kiểm tra trước khi phát hành</strong><span>${clean(title)}</span></div>
 <p>AI chỉ đề xuất hạng mục. Số lượng, đơn giá, thuế suất và điều khoản phải do người phụ trách kiểm tra.</p>
 ${brief.summary?`<div class="g34-briefsum"><b>Phân tích brief:</b> ${clean(brief.summary)}${brief.confidence?' · Mức tin cậy: '+clean(brief.confidence):''}</div>`:''}
 ${brief.questions?.length?`<details class="g34-questions" open><summary>${brief.questions.length} câu hỏi cần làm rõ với khách</summary><ol>${brief.questions.map(q=>'<li>'+clean(q)+'</li>').join('')}</ol></details>`:''}
 ${brief.assumptions?.length?`<details><summary>${brief.assumptions.length} điều kiện cần xác nhận</summary><ul>${brief.assumptions.map(q=>'<li>'+clean(q)+'</li>').join('')}</ul></details>`:''}
 ${brief.risks?.length?`<details><summary>${brief.risks.length} rủi ro phạm vi / chi phí dễ bỏ sót</summary><ul>${brief.risks.map(q=>'<li>'+clean(q)+'</li>').join('')}</ul></details>`:''}
 ${brief.examples?`<div class="g34-briefsum">✦ Claude đã tham khảo ${brief.examples} báo giá Goku đã chốt có brief tương tự.</div>`:''}
 ${(x.blocks.length||x.warnings.length)?`<div class="g34-review-list">${x.blocks.map(w=>'<div class="g34-block">● '+clean(w)+'</div>').join('')}${x.warnings.map(w=>'<div>• '+clean(w)+'</div>').join('')}</div>`:`<div class="g34-pass">Không phát hiện trường bắt buộc bị thiếu. Vẫn cần phê duyệt nội dung, giá và thuế suất theo quy trình Goku.</div>`}
 <div class="g34-review-actions"><button class="v26-outline" onclick="GokuV34.openAssistant()">✦ Hỏi sâu brief</button><button class="v26-outline" onclick="GokuV34.checkConnection()">↻ Kiểm tra Claude</button><span id="g34-ai-status">${server?'Chưa kiểm tra kết nối':'Claude cần máy chủ API để hoạt động'}</span></div></section>`;
}
async function checkConnection(){
 const el=document.getElementById('g34-ai-status');if(el)el.textContent='Đang kiểm tra kết nối…';
 if(!server){if(el)el.textContent='Chưa kết nối · Cần máy chủ Claude API';return null}
 try{const r=await fetch('/api/ai/status',{credentials:'same-origin'});const j=await r.json();if(!r.ok)throw Error(j.error||'API không phản hồi');status=j;statusAt=Date.now();if(el)el.textContent=j.enabled?'Đã kết nối Claude · '+j.model:'Chưa cấu hình ANTHROPIC_API_KEY';return j}
 catch(e){if(el)el.textContent='Lỗi kết nối: '+e.message;return null}
}
window.GokuV34.checkConnection=checkConnection;
window.GokuV34.openAssistant=()=>{if(typeof window.v30OpenChat==='function')window.v30OpenChat();else notice('Chưa có quyền mở trợ lý');};
function offlineQuestions(brief,groups){
 const t=norm(brief),questions=[];
 if(!/(ha|m2|m²|can|toa|tang|dien tich|quy mo)/.test(t))questions.push('Dự án có quy mô bao nhiêu và phạm vi khu vực nào cần thực hiện?');
 if(!/(tai |o |quan |huyen |tinh |ha noi|sai gon|hcm|da nang)/.test(t))questions.push('Địa điểm thi công/chụp quay cụ thể ở đâu?');
 if(groups.includes('Ảnh')&&!/(\d+\s*(anh|goc|buoi|dot|ngay))/i.test(t))questions.push('Ảnh: số buổi/đợt, số ảnh cần bàn giao và mức hậu kỳ?');
 if(groups.includes('Phim')&&!/(\d+\s*(phim|video|clip|phut|giay))/i.test(t))questions.push('Phim: số phim, thời lượng, voice, flycam và định dạng bàn giao?');
 if(groups.includes('Tour 360'))questions.push('Tour 360: chụp hiện trạng hay tour 3D? Số điểm, hotspot và nơi lưu trữ?');
 if(groups.includes('3D'))questions.push('3D: đã có CAD/BIM/model chưa? Số phối cảnh, yêu cầu dựng model và độ phân giải?');
 if(groups.includes('UE'))questions.push('UE: nguồn model, tính năng chọn/lọc căn, nền tảng Windows/kiosk/web và thiết bị mục tiêu?');
 if(!/(ban giao|deadline|tien do|thang|ngay)/.test(t))questions.push('Thời hạn bàn giao và số vòng chỉnh sửa dự kiến?');
 return [...new Set(questions)].slice(0,10);
}
function scoreItem(item,terms){
 let text=norm([item.name,item.description,item.sourceCode,item.module,item.variant].join(' '));let points=0;
 terms.forEach(t=>{if(t.length>3&&text.includes(t))points++});return points;
}
function rankedCatalog(){
 let groups=state.v26?.groups||[];
 let all=[...cat,...(state.v26?.ratesExtra||[])].filter(x=>groups.includes(x.group)&&!state.v31?.deletedCodes?.[x.code]);
 let terms=new Set(norm(state.v26?.brief||'').split(/[^a-z0-9]+/).filter(t=>t.length>=4));
 // giữ tối thiểu các mã ở mỗi nhóm để AI không bỏ sót nhóm nhiều dữ liệu
 return groups.flatMap(g=>all.filter(x=>x.group===g).map(x=>({x,score:scoreItem(x,terms)})).sort((a,b)=>b.score-a.score).slice(0,30).map(t=>t.x)).slice(0,150);
}
const previousGenerate=window.v28Generate;
window.v28Generate=async function(useApi){
 if(busy)return;
 if(!state.v26?.groups?.length){notice('Hãy chọn nhóm dịch vụ trước khi phân tích.');return}
 const b=document.getElementById('v28_brief')?.value?.trim()||state.v26.brief||'';
 state.v26.brief=b;
 if(!b){notice('Vui lòng nhập brief trước khi tiếp tục.');return}
 if(useApi){
  if(!server){notice('Claude API chỉ dùng khi đăng nhập vào máy chủ đã cấu hình API key. Không nhập khóa vào HTML.');return}
  let ok=await checkConnection();if(!ok?.enabled){notice('Claude chưa kết nối. Liên hệ Admin để cấu hình ANTHROPIC_API_KEY.');return}
 }
 const prev=state.v26.draft||[];
 if(prev.length&&!confirm('Tạo đề xuất mới sẽ thay thế '+prev.length+' hạng mục trong bản nháp đang soạn. Tiếp tục?'))return;
 if(!useApi){
  state.v34BriefReview={source:'internal',summary:'Đã phân tích tiêu chí đầu vào theo nhóm dịch vụ được chọn. Hãy trả lời câu hỏi còn thiếu rồi chọn mã Ratecard phù hợp.',confidence:'',questions:offlineQuestions(b,state.v26.groups),assumptions:[]};
  state.v28.notice='Đã kiểm tra brief theo tiêu chí Goku. Chưa tự chọn hạng mục hay đơn giá khi dữ liệu còn thiếu.';
  save();render();return;
 }
 busy=true;state.v28.notice='Đang trao đổi với Claude để phân tích brief và đối chiếu Ratecard…';render();
 try{
  const rates=rankedCatalog();if(!rates.length)throw Error('Chưa có hạng mục Ratecard cho nhóm dịch vụ này.');
  const payload={brief:b,groups:state.v26.groups,opportunity:{quote:(state.deals||[]).find(d=>+d.id===+state.v26.dealId)?.quote||'',groups:state.v26.groups},catalog:rates.map(x=>({service:'['+x.code+'] '+String(x.name).slice(0,85),description:String(x.description||'').slice(0,380)}))};
  const res=await fetch('/api/ai/quote',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const ans=await res.json();if(!res.ok||!ans.ok)throw Error(ans.error||'Claude chưa trả lời');
  // V3.6: máy chủ dùng toàn bộ Ratecard → ánh xạ theo toàn bộ danh mục (trước đây chỉ 30 mã/nhóm nên rơi mất mã đúng)
  const allowed=new Map([...cat,...(state.v26?.ratesExtra||[])].filter(x=>!state.v31?.deletedCodes?.[x.code]).map(x=>[x.code,x]));
  const draft=(ans.plan.items||[]).map(i=>{
   const key=i.code||String(i.service||'').match(/^\[([^\]]+)\]/)?.[1],r=allowed.get(key);if(!r)return null;
   return {...r,qty:i.qty===null||i.qty===undefined?0:Math.max(0,Math.round(Number(i.qty)||0)),price:r.price??null,
    vat:r.vat??'',description:r.description||'',aiReason:String(i.reason||''),quantitySource:String(i.quantitySource||'')};
  }).filter(Boolean);
  if(!draft.length)throw Error('Chưa xác định được mã Ratecard. Hãy bổ sung yêu cầu hoặc chọn thủ công.');
  state.v26.draft=draft;
  state.v26.aiLast={at:new Date().toISOString(),brief:b,groups:[...state.v26.groups],dealId:state.v26.dealId,items:draft.map(x=>({code:x.code,qty:x.qty||null}))};state.v26.aiChat=[];
  state.v34BriefReview={source:'claude',questions:ans.plan.questions||[],assumptions:ans.plan.assumptions||[],risks:ans.plan.risks||[],examples:(ans.examplesUsed||[]).length,summary:ans.plan.summary||'',confidence:ans.plan.confidence||'thấp'};
  state.v28.notice='Claude đã đề xuất '+draft.length+' dòng theo Ratecard. Số lượng thiếu được đánh dấu 0 để Sales xác nhận, không tự ước lượng.';
 }catch(e){state.v28.notice='Không hoàn tất phân tích Claude: '+e.message+' (bản nháp cũ được giữ nguyên).';}
 finally{busy=false;save();render()}
};
const origExport=window.v28Export;
window.v28Export=async function(){
 const r=review();if(r.blocks.length){notice('Chưa thể xuất: '+r.blocks.slice(0,2).join('; '));return}
 if(r.warnings.length&&!confirm('Báo giá còn '+r.warnings.length+' điểm cần xác nhận. Chỉ xuất EXCEL NHÁP để kiểm tra nội bộ, không gửi khách. Tiếp tục?'))return;
 return origExport();
};
function trainingTab(){
 const arr=knowledge(),n=arr.filter(k=>k.status==='approved').length;
 const cards=arr.map((k,i)=>`<div class="g34-kb-row"><div><strong>${clean(k.title)}</strong><small>${clean(k.group||'Chung')} · ${clean(k.source||'Nguồn nội bộ')} · ${k.status==='approved'?'Đã duyệt':'Chờ duyệt'}</small><p>${clean((k.guidance||'').slice(0,220))}${(k.guidance||'').length>220?'…':''}</p></div><div class="g34-kb-buttons">${manager()&&k.status!=='approved'?`<button onclick="GokuV34.approveKnowledge(${i})">✓ Duyệt</button>`:''}${manager()?`<button onclick="GokuV34.editKnowledge(${i})">Sửa</button><button onclick="GokuV34.removeKnowledge(${i})">Xóa</button>`:''}</div></div>`).join('');
 return `<div class="v28-brief"><div class="v26-hero v28-hero"><div><h1>Kho kinh nghiệm báo giá Goku</h1><p>Quy tắc đã duyệt · tình huống thực tế · biểu mẫu hỏi brief</p></div><span class="v26-pill">${n} tình huống đã duyệt</span></div><div class="v28-tabs"><button onclick="v28Tab('quote')">← Tạo báo giá</button><button onclick="v28Tab('rate')">Ratecard</button><button class="active">Kho kiến thức</button></div>
 <div class="g34-knowledge"><h3>Huấn luyện trợ lý theo nghiệp vụ Goku</h3><p>Đây là kho kinh nghiệm được đưa vào ngữ cảnh mỗi lần gọi Claude trên máy chủ; không phải huấn luyện lại trọng số mô hình. Chỉ mục <b>Đã duyệt</b> được AI sử dụng.</p>
 ${manager()?`<div class="g34-grid"><label>Nhóm dịch vụ<select id="g34-kb-group"><option>Ảnh</option><option>Phim</option><option>Tour 360</option><option>3D</option><option>UE</option><option>Quy trình chung</option></select></label><label>Tên tình huống / quy tắc<input id="g34-kb-title" placeholder="Ví dụ: Chụp ảnh nội thất 20 căn mẫu"></label><label class="full">Brief khách hàng hoặc tình huống mẫu<textarea id="g34-kb-brief" placeholder="Yêu cầu gốc, quy mô, đầu vào, điểm dễ hiểu nhầm…"></textarea></label><label class="full">Cách phân tích đúng và câu hỏi cần hỏi thêm<textarea id="g34-kb-guidance" placeholder="Hỏi số góc ảnh, thời gian chụp, ekip, bản quyền, chỉnh sửa; không mặc định…"></textarea></label><label class="full">Đầu ra chuẩn / tiêu chí nghiệm thu<textarea id="g34-kb-output" placeholder="Đầu ra, số lượng, độ phân giải, thời hạn, giới hạn chỉnh sửa…"></textarea></label><label class="full">Nguồn đã kiểm chứng<input id="g34-kb-source" placeholder="Mã Quote, biên bản nghiệm thu hoặc SOP nội bộ (đã ẩn dữ liệu riêng tư)"></label></div><div class="g34-kb-actions"><button class="v26-btn" onclick="GokuV34.saveKnowledge()">＋ Lưu tình huống</button><button class="v26-outline" onclick="GokuV34.exportKnowledge()">↓ Xuất kho JSON</button><label class="g34-import">↑ Nhập JSON<input type="file" accept=".json" onchange="GokuV34.importKnowledge(this.files[0])" hidden></label></div>`:'<p>Liên hệ Admin hoặc Sales Director để bổ sung và duyệt kinh nghiệm báo giá.</p>'}
 <h3 style="margin-top:25px">Danh sách tình huống (${arr.length})</h3>${cards||'<div class="g34-kb-empty">Chưa có tình huống. Hãy nhập những báo giá thực tế đã được Goku xác nhận.</div>'}
 <p class="g34-kb-hint">Không tải lên thông tin khách hàng nhạy cảm, số tài khoản hoặc mật khẩu API. Ratecard, VAT và điều khoản tài chính cần phê duyệt riêng; kiến thức chỉ hỗ trợ phân tích brief.</p></div></div>`;
}
function val(id){return document.getElementById(id)?.value?.trim()||''}
window.GokuV34.saveKnowledge=()=>{
 if(!manager())return;
 let title=val('g34-kb-title'),guidance=val('g34-kb-guidance');if(!title||!guidance)return notice('Cần nhập tên tình huống và cách phân tích.');
 let data={id:'KB-'+Date.now(),group:val('g34-kb-group'),title,brief:val('g34-kb-brief'),guidance,output:val('g34-kb-output'),source:val('g34-kb-source'),status:'pending',at:new Date().toISOString()};
 let ix=state.v34KnowledgeEdit;if(Number.isInteger(ix)&&knowledge()[ix]){data.id=knowledge()[ix].id;knowledge()[ix]=data}else knowledge().unshift(data);
 delete state.v34KnowledgeEdit;save();render();notice('Đã lưu tình huống ở trạng thái chờ duyệt.');
};
window.GokuV34.approveKnowledge=i=>{if(!manager()||!knowledge()[i])return;knowledge()[i].status='approved';save();render();notice('Đã duyệt tình huống cho Claude sử dụng.');};
window.GokuV34.removeKnowledge=i=>{if(!manager()||!knowledge()[i])return;if(!confirm('Xóa tình huống này?'))return;knowledge().splice(i,1);save();render();};
window.GokuV34.editKnowledge=i=>{
 if(!manager()||!knowledge()[i])return;const k=knowledge()[i];state.v34KnowledgeEdit=i;
 for(const [key,field] of Object.entries({group:'group',title:'title',brief:'brief',guidance:'guidance',output:'output',source:'source'})){
  const el=document.getElementById('g34-kb-'+key);if(el)el.value=k[field]||'';
 }document.getElementById('g34-kb-title')?.focus();
};
window.GokuV34.exportKnowledge=()=>{const data=JSON.stringify(knowledge(),null,2),b=new Blob([data],{type:'application/json'}),url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download='Goku_KhoKinhNghiemBaoGia_V34.json';a.click();URL.revokeObjectURL(url)};
window.GokuV34.importKnowledge=async file=>{
 if(!file||!manager())return;if(file.size>2e6)return notice('File vượt 2 MB.');try{
  const arr=JSON.parse(await file.text());if(!Array.isArray(arr)||arr.length>250)throw Error('Chỉ nhận mảng JSON tối đa 250 tình huống.');
  let added=0;for(const x of arr){if(typeof x.title!=='string'||typeof x.guidance!=='string'||!x.title.trim()||!x.guidance.trim())continue;
   knowledge().push({id:'IMP-'+Date.now()+'-'+added,group:String(x.group||'Quy trình chung').slice(0,40),title:x.title.slice(0,180),brief:String(x.brief||'').slice(0,2400),guidance:x.guidance.slice(0,4500),output:String(x.output||'').slice(0,2500),source:String(x.source||'').slice(0,220),status:'pending',at:new Date().toISOString()});added++;}
  save();render();notice('Đã nhập '+added+' tình huống đang chờ duyệt.');
 }catch(e){notice('Không đọc được kho JSON: '+e.message)};
};
function enhanceQuote(){
 const area=document.querySelector('.content .v28-brief');if(!area)return;
 const active=state.v28?.tab;
 if(active==='knowledge34'){area.outerHTML=trainingTab();return}
 const tabs=document.querySelector('.content .v28-tabs');if(tabs){const btn=document.createElement('button');btn.textContent='📚 Kinh nghiệm báo giá';btn.onclick=()=>{state.v28.tab='knowledge34';save();render()};tabs.append(btn)}
 const hero=document.querySelector('.content .v28-hero h1');if(hero)hero.textContent=active==='quote'?'AI Báo giá':'AI Báo giá · '+(active==='rate'?'Ratecard':active==='providers'?'Kết nối Claude':'Mẫu báo giá');
 const pill=document.querySelector('.content .v28-hero .v26-pill');if(pill)pill.textContent=server?'CLAUDE · ĐIỀU KHIỂN BỞI MÁY CHỦ':'CHẾ ĐỘ NGOẠI TUYẾN';
 if(active==='quote'){
  const cols=area.querySelector('.v26-cols');if(cols)cols.insertAdjacentHTML('beforebegin',reviewHTML());
  const old=document.querySelectorAll('.content .v26-actions');
  const b=[...document.querySelectorAll('.content button')].find(b=>b.textContent.includes('Phân tích brief'));
  if(b)b.textContent='✓ Kiểm tra brief theo tiêu chí Goku';
  const bt=[...document.querySelectorAll('.content button')].find(b=>b.textContent.includes('qua máy chủ'));
  if(bt)bt.textContent='✦ Claude phân tích & chọn Ratecard';
  const banner=area.querySelector('.v28-noticebar');if(banner){const t=banner.querySelector('b');if(t)t.textContent='Quy trình báo giá Goku';const small=banner.querySelector('small');if(small)small.textContent='Brief → Xác nhận phạm vi → Chọn Ratecard → Kiểm tra VAT → Duyệt trước khi gửi';}
 }
 if(active==='providers'){
  const card=area.querySelector('.v28-card');if(card){card.innerHTML=`<h3>Claude AI · Kết nối qua máy chủ</h3><p>Goku CRM sử dụng Claude để hiểu brief, đặt câu hỏi và đề xuất hạng mục từ Ratecard. API key không lưu trong trình duyệt hoặc file HTML.</p><div class="g34-review-actions"><button class="v26-btn" onclick="GokuV34.checkConnection()">Kiểm tra kết nối Claude</button><span id="g34-ai-status">${server?'Chưa kiểm tra':'Chưa có máy chủ API'}</span></div><div class="g34-kb-hint">Admin cấu hình <code>ANTHROPIC_API_KEY</code>, <code>ANTHROPIC_MODEL</code> và hạn mức trong file <code>.env</code> trên máy chủ. Bản offline không thể gọi Claude trực tiếp.</div>`;}
 }
}
G.afterRender=G.afterRender||[];
G.afterRender.push(()=>{
 scrollSidebar();refreshGreeting();userChrome();if(page==='aiQuotes')enhanceQuote();
});
window.GokuV34.review=review;
})();
