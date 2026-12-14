/* Goku CRM V3.0.1 · Sales discovery assistant + task notification + Zalo OA readiness
   V5.5: robot dùng cài đặt RIÊNG của người dùng (tên, mẫu robot / linh vật, kích thước – v53/assistant.js GOKU.v55);
   chưa đặt → tên Admin đặt chung (state.assistantName) và hình đại diện Admin chọn. */
(function(){
'use strict';
const V30_SERVICE=['Ảnh','Phim','Tour 360','3D','UE'];
const V30_FIELDS=['project','projectType','location','scale','photoScope','filmScope','tourScope','modelScope','ueScope','platform','deadline','assets','deliverables','references'];
const V30_LABEL={project:'Tên dự án',projectType:'Loại hình dự án',location:'Địa điểm triển khai',scale:'Quy mô / diện tích',photoScope:'Số đợt, góc chụp, hạng mục ảnh',filmScope:'Số phim, thời lượng, độ phân giải',tourScope:'Loại Tour, số điểm, tính năng',modelScope:'Model nguồn, số góc dựng 3D',ueScope:'Tính năng tương tác UE',platform:'Nền tảng chạy UE',deadline:'Thời hạn bàn giao',assets:'Tài liệu khách cung cấp',deliverables:'Sản phẩm bàn giao',references:'Phong cách, mẫu tham khảo'};
const QUESTIONS={
 services:'Anh/chị muốn tư vấn những dịch vụ nào: Ảnh, Phim, Tour 360, 3D hay ứng dụng UE? Có thể chọn nhiều dịch vụ trong một Quote.',
 projectType:'Dự án thuộc loại hình nào (chung cư, khu đô thị, khu nghỉ dưỡng, khu công nghiệp...)? Tên dự án/chủ đầu tư là gì?',
 location:'Dự án ở tỉnh/thành nào? Có bao nhiêu địa điểm ghi hình hoặc phải khảo sát?',
 scale:'Quy mô dự án khoảng bao nhiêu (ha, m², số tòa hoặc số căn)? Cho em biết phần cần triển khai.',
 photoScope:'Với ảnh, khách cần ảnh kiến trúc, nội thất hay tiến độ? Bao nhiêu đợt/ngày, dự kiến số ảnh bàn giao và có flycam không?',
 filmScope:'Với phim, khách cần phim giới thiệu, tiến độ hay review? Bao nhiêu video, độ dài mỗi phim, định dạng 4K/FHD, voice và flycam có hay không?',
 tourScope:'Với Tour 360, khách cần tour chụp thực tế hay tour dựng 3D? Dự kiến bao nhiêu điểm xem, hotspot, sơ đồ mặt bằng và chức năng tương tác?',
 modelScope:'Với diễn họa 3D, đã có mô hình 3D/CAD/BIM chưa? Cần dựng mới phạm vi nào và bao nhiêu góc ảnh/điểm 360?',
 ueScope:'Ứng dụng UE cần những chức năng nào: toàn cảnh, lọc sản phẩm, chọn căn, tour nội thất, sa bàn tương tác, thay vật liệu hoặc cập nhật giỏ hàng?',
 platform:'UE sẽ chạy trên máy tính Windows, kiosk/màn hình cảm ứng, web streaming hay điện thoại? Có cấu hình thiết bị mục tiêu không?',
 deadline:'Thời hạn bàn giao dự kiến, mốc khai trương/mở bán hoặc tiến độ chia giai đoạn là khi nào?',
 assets:'Khách đã có những đầu vào gì: bản vẽ mặt bằng, CAD/BIM, model, hồ sơ thiết kế, phối cảnh, nội dung kịch bản, ảnh/video nguồn?',
 deliverables:'Đầu ra mong muốn gồm những gì, số lượng ra sao, định dạng bàn giao và số lần chỉnh sửa dự kiến?',
 references:'Có dự án/video/tour tham khảo nào và phong cách hoặc tiêu chuẩn chất lượng cụ thể không? Có thể bổ sung sau.'
};
const normalize=(s)=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');
const escapeHtml=(s)=>esc(String(s??''));
const now=()=>Date.now();
state.v30 ||= {sessions:{},chatOpen:false,tab:'chat',noticeClosedUntil:{},settings:{mode:'demo',provider:'anthropic'},oaPlan:'verified',positionRole:null};
state.v30.sessions ||= {};state.v30.noticeClosedUntil ||= {};state.v30.settings ||= {mode:'demo',provider:'anthropic'};
state.v30.settings.provider ||= state.v26?.provider||'anthropic';
const V=()=>state.v30;
const role=()=>state.v2Role||'admin';
const currentDeal=()=>Number(V().activeDeal||state.v26?.dealId||state.deals?.[0]?.id||0);
const key=()=>role()+'::'+currentDeal();
const canQuote=()=>typeof window.v27HasAccess==='function'?window.v27HasAccess():role()==='admin';
const canAdmin=()=>role()==='admin';
const assistantJobs=()=>{
 let arr=typeof v2TaskListForAssistant==='function'?v2TaskListForAssistant():state.tasks.filter(x=>!x.done);
 // V4.7: việc dự án (task được giao, dự án mình làm PM) sắp đến hạn / quá hạn – đưa lên đầu và ghi rõ hạn
 let pm=null;try{pm=window.GOKU?.pm47?.assistantJobs?.()||null}catch(e){pm=null}
 if(pm){arr=arr.filter(t=>!t._pm).concat(pm)}
 return arr.map(t=>({text:String(t.text||t.title||'Công việc chưa hoàn thành'),due:t.due||'',hot:!!t.hot})).sort((a,b)=>(b.hot-a.hot)||String(a.due||'9999').localeCompare(String(b.due||'9999')));
};
function session(){
 const k=key();if(!V().sessions[k]){const d=state.deals?.find(x=>+x.id===currentDeal())||{};const saved=+state.v26?.dealId===+d.id?String(state.v26?.brief||''):'';V().sessions[k]={dealId:currentDeal(),raw:saved,fields:{project:d.name||'',projectType:'',location:'',scale:'',services:[],photoScope:'',filmScope:'',tourScope:'',modelScope:'',ueScope:'',platform:'',deadline:'',assets:'',deliverables:'',references:''},chat:[{role:'bot',text:'Em là trợ lý Goku. Anh/chị cứ gửi yêu cầu khách hàng bằng ngôn ngữ tự nhiên, kể cả chỉ có vài từ khóa. Em sẽ phân tích và hỏi tiếp những dữ liệu còn thiếu trước khi chuyển sang tạo nháp báo giá.',at:now()}],deferred:{},pending:'',ready:false};
 if(saved)infer(saved,V().sessions[k]);}
 return V().sessions[k];
}
function servicesFrom(t){const n=normalize(t);let s=[];
 if(/chup|photo|anh kien truc|anh noi that|anh tien do|hinh anh/.test(n))s.push('Ảnh');
 if(/quay|phim|film|video|videography/.test(n))s.push('Phim');
 if(/tour|360|vr tour|hotspot/.test(n))s.push('Tour 360');
 if(/3d|model|cgi|render|dien hoa|phoi canh/.test(n))s.push('3D');
 if(/\bue\b|ue5|unreal|kiosk|interactive|sa ban tuong tac|loc san pham|chon can/.test(n))s.push('UE');
 return [...new Set(s)];}
function infer(raw,s){
 const n=normalize(raw),f=s.fields;
 const groups=servicesFrom(raw); if(groups.length)f.services=[...new Set([...(f.services||[]),...groups])];
 let m;
 if(!f.projectType){let d=[['Chung cư / căn hộ',/chung cu|can ho|apartment/],['Khu đô thị',/khu do thi|kdt|do thi|urban/],['Khu công nghiệp',/khu cong nghiep|kcn|industrial/],['Khu nghỉ dưỡng',/resort|khu nghi duong|khach san|hotel/],['Biệt thự / nhà ở',/biet thu|villa|nha o|nha pho/],['Trung tâm thương mại',/trung tam thuong mai|shopping mall/]].find(([_,re])=>re.test(n));if(d)f.projectType=d[0]}
 if((m=n.match(/(\d+(?:[,.]\d+)?)\s*(ha|hecta|m2|m²|can ho|can|toa|block)\b/))){let next=m[1]+' '+m[2];if(f.scale&&f.scale!==next){s.changes ||= [];s.changes.push('Quy mô: '+f.scale+' → '+next)}f.scale=next;}
 {let cities=['TP Hồ Chí Minh','Hà Nội','Huế','Đà Nẵng','Nha Trang','Phú Quốc','Đồng Nai','Bình Dương','Vũng Tàu','Hải Phòng','Cần Thơ','Long An','Quảng Ninh'];let city=cities.find(x=>n.includes(normalize(x)));if(city&&(!f.location||/\b(tai|o|dia diem|location)\b/.test(n)))f.location=city;}
 if(!f.deadline){if((m=raw.match(/tháng\s*(\d{1,2})\s*[\/-]\s*(20\d{2})/i)))f.deadline='Tháng '+m[1]+'/'+m[2];else if((m=raw.match(/\b(\d{1,2}[\/-]\d{1,2}[\/-]\d{4})\b/)))f.deadline=m[1];else if(/trong\s*\d+\s*(tuan|thang|ngay)|cuoi\s*(tuan|thang)|mo ban|khai truong/.test(n))f.deadline=(raw.match(/(?:trong\s*\d+\s*(?:tuần|tháng|ngày)|cuối\s*(?:tuần|tháng)|mở bán|khai trương)/i)||[''])[0];}
 if(f.services.includes('Ảnh')&&(m=n.match(/(?:chup\s*(?:anh\s*)?(?:tien do\s*)?(\d+)\s*(dot|lan|ngay)|\b(\d+)\s*(dot|lan)\s*chup|\b(\d+)\s*anh)/)))f.photoScope='Khách yêu cầu '+(m[1]||m[3]||m[4])+' '+(m[2]&&m[2]!=='ngay'?'đợt':m[2]==='ngay'?'ngày':'ảnh/đợt')+(n.includes('flycam')?', có nhắc tới flycam':'');
 if(f.services.includes('Phim')&&(m=n.match(/\b(\d+)\s*(phim|video)|quay\s*(\d+)\s*(phim|video)/)))f.filmScope='Dự kiến '+(m[1]||m[3])+' video/phim'+(n.includes('4k')?', chuẩn 4K':'');
 if(f.services.includes('Tour 360')&&(m=n.match(/\b(\d+)\s*(diem|point|noi)[^.,]{0,18}(tour|360)|tour[^.,]{0,26}\b(\d+)\s*(diem|noi)/)))f.tourScope='Dự kiến '+(m[1]||m[4])+' điểm Tour 360';
 if(!f.ueScope&&f.services.includes('UE')){let feats=[['Lọc sản phẩm',/loc san pham|loc can/],['Chọn căn',/chon can/],['Tour nội thất',/tour noi that|walkthrough/],['Sa bàn tương tác',/sa ban/],['Xem toàn cảnh',/toan canh/],['Thay vật liệu',/thay vat lieu/]].filter(([_,re])=>re.test(n)).map(x=>x[0]);if(feats.length)f.ueScope=feats.join(', ')}
 if(!f.platform&&f.services.includes('UE')){let p=[['Windows / PC',/windows|pc|may tinh/],['Kiosk cảm ứng',/kiosk|man hinh cam ung/],['Web / Pixel Streaming',/web streaming|pixel streaming|web app/],['Mobile',/android|ios|dien thoai/]].filter(([_,re])=>re.test(n)).map(x=>x[0]);if(p.length)f.platform=p.join(', ')}
 if(!f.assets&&/\bcad\b|\bbim\b|ban ve|ho so|model co san|co model|du lieu dau vao|phoi canh co san/.test(n))f.assets='Có nhắc đến dữ liệu đầu vào trong brief (cần xác nhận định dạng/độ đầy đủ)';
 if(!f.deliverables&&/ban giao|output|deliverable|file goc|4k|1080p/.test(n))f.deliverables='Có nhắc đến yêu cầu bàn giao trong brief (cần chốt số lượng và định dạng)';
}
function missing(s){let f=s.fields,services=f.services||[],qs=[];
 if(!services.length)qs.push('services');
 if(!f.projectType)qs.push('projectType');
 if(!f.location)qs.push('location');
 if(!f.scale)qs.push('scale');
 if(services.includes('Ảnh')&&!f.photoScope)qs.push('photoScope');
 if(services.includes('Phim')&&!f.filmScope)qs.push('filmScope');
 if(services.includes('Tour 360')&&!f.tourScope)qs.push('tourScope');
 if(services.includes('3D')&&!f.modelScope)qs.push('modelScope');
 if(services.includes('UE')&&!f.ueScope)qs.push('ueScope');
 if(services.includes('UE')&&!f.platform)qs.push('platform');
 if(!f.deadline)qs.push('deadline');
 if(!f.assets)qs.push('assets');
 if(!f.deliverables)qs.push('deliverables');
 if(!f.references)qs.push('references');
 return qs;}
function sendBot(s,text,api=false){
 let response=String(text||'');
 // Dùng họ tên và giới tính trong hồ sơ người dùng; không đoán giới tính theo tên.
 const person=window.GokuV34?.assistantAddress?.();
 if(person)response=response.replace(/Anh\/chị/g,person).replace(/anh\/chị/g,person[0].toLowerCase()+person.slice(1));
 s.chat.push({role:'bot',text:response,at:now(),api});s.chat=s.chat.slice(-90);
}
function sendUser(s,text){s.chat.push({role:'user',text:String(text||''),at:now()});s.chat=s.chat.slice(-90);}
function answerCurrent(s,txt){let field=s.pending;if(!field)return;
 const low=normalize(txt.trim());let skipped=/^(chua ro|chua co|khong biet|chua xac dinh|bo qua|chua biet|khong ro)$/.test(low);
 if(skipped){s.deferred[field]=true;}else{
  if(field==='services'){let list=servicesFrom(txt);s.fields.services=list.length?[...new Set([...(s.fields.services||[]),...list])]:s.fields.services||[];if(!list.length)s.fields.serviceOther=txt;}
  else if(field==='projectType'){s.fields.projectType=txt.slice(0,250)}
  else if(field==='scale'&&!/(\d+[,.]?\d*\s*(ha|hecta|m²|m2|căn|tòa|block|tầng|hạng mục))/i.test(txt)){s.raw+=(s.raw?'\n':'')+txt;}
  else{s.fields[field]=txt.slice(0,900)}
  delete s.deferred[field];
 }
 s.pending='';}
function nextQuestion(s){let needs=missing(s).filter(k=>!s.deferred[k]);let k=needs[0]||'';s.pending=k;return k;}
function readiness(s){let needs=missing(s),skipped=needs.filter(x=>s.deferred[x]),todo=needs.filter(x=>!s.deferred[x]);let covered=V30_FIELDS.filter(k=>s.fields[k]).length+(s.fields.services?.length?1:0);let pct=Math.max(5,Math.min(100,Math.round(100*(covered)/(covered+needs.length))));return {needs,skipped,todo,pct,ready:needs.length===0};}
function chatReply(s,source){let summary=[];if((s.fields.services||[]).length)summary.push('dịch vụ: '+s.fields.services.join(', '));if(s.fields.projectType)summary.push('loại dự án: '+s.fields.projectType);if(s.fields.scale)summary.push('quy mô: '+s.fields.scale);if(s.fields.location)summary.push('địa điểm: '+s.fields.location);
 let q=nextQuestion(s),r=readiness(s);
 if(q)return `Em đã ghi nhận ${summary.length?summary.join(' · '):'yêu cầu ban đầu'}.\n\nĐể không chọn sai hạng mục, em cần hỏi thêm:\n${QUESTIONS[q]}`;
 return r.needs.length?`Em đã tổng hợp các thông tin hiện có. Có ${r.skipped.length} mục anh/chị để chưa rõ; bản báo giá vẫn có thể tạo nháp và để trống các mục này. Bấm “Đưa vào AI Báo giá” để chỉnh số lượng, giá và VAT trước khi gửi khách.`:'Brief đã có các thông tin cơ bản để tạo nháp Quote. Em sẽ chỉ chuyển nội dung/nhóm dịch vụ sang AI Báo giá; đơn giá phải được kiểm tra Ratecard và phê duyệt. Bấm “Đưa vào AI Báo giá” để tiếp tục.';
}
function trainedAnswer(q){const txt=normalize(q);let rows=(state.v25AI?.knowledge||[]).filter(x=>x.status==='approved');const words=t=>normalize(t).split(/[^a-z0-9]+/).filter(z=>z.length>=4);let keys=new Set(words(q));let best=rows.map(r=>({r,score:words(r.question+' '+(r.category||'')).reduce((n,w)=>n+(keys.has(w)?1:0),0)})).sort((a,b)=>b.score-a.score)[0];
 if(best?.score>=2)return best.r.answer+'\n\n(Nguồn: '+(best.r.source||'Kiến thức đã duyệt')+')';
 if(/vat|thue/.test(txt))return 'Trong Goku CRM, VAT được xác định theo từng hạng mục dịch vụ. Cần kiểm tra nội dung hợp đồng, dịch vụ thực tế và thuế suất được kế toán xác nhận trước khi phát hành báo giá.';
 if(/gia|bao gia|ratecard|chiet khau/.test(txt))return 'Ratecard 2026 chỉ là giá tham chiếu. Hãy xác định đúng mã/hạng mục, đầu ra và khối lượng; giá đàm phán cần người có quyền duyệt. Nếu Ratecard chưa có giá, để trống và trình trưởng phòng, không tự ước tính.';
 return null;
}
function isFaq(q,s){let n=normalize(q);if(s.pending&&!(/\?|la gi|huong dan|vat|thue suat|ratecard/.test(n)))return false;return /\?|la gi|the nao|quy trinh|tai sao|bao nhieu|huong dan|can lam sao|quy tac|thue suat|ratecard/.test(n)&&!/(du an|khach hang can|brief|can chup|can quay|muon lam|yeu cau)/.test(n);}
function formattedBrief(s){const f=s.fields;let parts=[];const add=(label,x)=>{if(x&&String(x).trim())parts.push(label+': '+String(x).trim())};
 add('Dự án / Cơ hội',f.project);add('Loại hình',f.projectType);add('Vị trí',f.location);add('Quy mô',f.scale);add('Dịch vụ',f.services?.join(', '));
 for(let k of ['photoScope','filmScope','tourScope','modelScope','ueScope','platform','deadline','assets','deliverables','references'])add(V30_LABEL[k],f[k]);
 if(s.raw)parts.push('Mô tả ban đầu: '+s.raw.trim());if(s.changes?.length)parts.push('THAY ĐỔI CẦN RÀ SOÁT: '+[...new Set(s.changes)].join('; '));
 const rem=missing(s);if(rem.length)parts.push('CẦN XÁC NHẬN: '+rem.map(x=>x==='services'?'Nhóm dịch vụ':V30_LABEL[x]).join('; '));
 return parts.join('\n');}
function afterChatAction(){save();render();let scroll=document.querySelector('.v30-chat-scroll');if(scroll)scroll.scrollTop=scroll.scrollHeight;}
function quickPreview(){let s=session();let d=readiness(s);return `<div class="v30-missing"><strong>Độ đầy đủ brief: ${d.pct}% · ${d.needs.length} tiêu chí chưa xác nhận</strong><div class="v30-progress"><span style="width:${d.pct}%"></span></div>${d.needs.length?'Chưa rõ: '+d.needs.slice(0,3).map(k=>k==='services'?'Nhóm dịch vụ':V30_LABEL[k]).join(' · ')+(d.needs.length>3?'…':''):'Có thể chuyển sang tạo báo giá nháp.'}<div style="margin-top:5px;color:#87765a">Phân tích bằng tiêu chí Goku; AI (OpenAI) chỉ hoạt động khi máy chủ có khoá API hợp lệ.</div></div>`}
function chatHtml(){let s=session(),r=readiness(s);return `<div class="v30-chat-scroll" id="v30-scroll" role="log" aria-label="Lịch sử trò chuyện">${s.chat.map(m=>`<div class="v30-msg ${m.role==='user'?'user':'bot'} ${m.api?'api':''}"><div class="bubble">${escapeHtml(m.text)}<small>${new Date(m.at).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})}${m.api?' · '+escapeHtml(state.assistantName||'Goku Bell'):' · Goku'}</small></div></div>`).join('')}${s.pending?`<div class="v30-promptbuttons"><button onclick="v30Skip()">Chưa rõ – để bổ sung sau</button><button onclick="v30ShowForm()">Mở form điền chi tiết</button></div>`:''}${quickPreview()}<div class="v30-promptbuttons"><button onclick="v30Preset('photo')">Ví dụ Ảnh – Phim</button><button onclick="v30Preset('tour')">Ví dụ Tour 360</button><button onclick="v30Preset('ue')">Ví dụ UE</button></div></div><div class="v30-inputarea"><textarea id="v30-question" placeholder="Nhập brief hoặc trả lời câu hỏi…" onkeydown="v30InputKey(event)" aria-label="Nhập câu hỏi gửi trợ lý"></textarea><button class="v30-send" onclick="v30Submit()">Gửi ↗</button></div><div class="v30-footer"><button onclick="v30AskNext()">✦ Hỏi tiếp</button><button onclick="v30ShowForm()">☷ Form brief</button><button class="v30-ready" onclick="v30ToQuote()">↗ Đưa vào AI Báo giá</button></div>`}
function briefForm(){const f=session().fields;const val=k=>escapeHtml(f[k]||'');const label=(k,placeholder='')=>`<label class="${['project','photoScope','filmScope','tourScope','modelScope','ueScope','assets','deliverables','references'].includes(k)?'wide':''}"><span>${V30_LABEL[k]}</span>${['photoScope','filmScope','tourScope','modelScope','ueScope','deliverables','assets','references'].includes(k)?`<textarea data-v30-key="${k}" placeholder="${escapeHtml(placeholder)}">${val(k)}</textarea>`:`<input data-v30-key="${k}" value="${val(k)}" placeholder="${escapeHtml(placeholder)}">`}</label>`;
 return `<div class="v30-chat-scroll"><p class="v30-form-help">Sales điền phần đã biết; mục chưa rõ cứ để trống. Có thể quay lại Chat để trợ lý tiếp tục hỏi. Form đồng bộ với nội dung hội thoại.</p><div class="v30-brief-form">${label('project','Tên dự án')}${label('projectType','Chung cư, khu đô thị...')}${label('location','Tỉnh/thành phố')}${label('scale','Ví dụ 60 ha, 3 tòa, 800 căn')}<label class="wide"><span>Nhóm dịch vụ (chọn nhiều)</span><div class="v30-servicechecks">${V30_SERVICE.map(g=>`<label><input type="checkbox" data-v30-service="${g}" ${(f.services||[]).includes(g)?'checked':''}>${g}</label>`).join('')}</div></label>${label('photoScope','Đợt/ngày, số ảnh, flycam, hậu kỳ')}${label('filmScope','Số phim, thời lượng, 4K, voice...')}${label('tourScope','Tour chụp hay dựng, số điểm, hotspot')}${label('modelScope','Nguồn CAD/BIM, mô hình, số góc 3D')}${label('ueScope','Các tính năng lọc căn, sa bàn, vật liệu...')}${label('platform','Windows, kiosk, web, mobile')}${label('deadline','Ngày hoặc giai đoạn bàn giao')}${label('assets','Bản vẽ, model, ảnh nguồn...')}${label('deliverables','Định dạng, số lượng, chỉnh sửa')}${label('references','Video/tour mẫu hoặc link')}
 </div><div class="v30-brief-actions"><button onclick="v30SaveForm()">Lưu brief & tiếp tục hỏi</button><button class="outline" onclick="v30SaveForm(true)">Xuất thành nháp báo giá →</button></div>${quickPreview()}</div>`;}
function briefSummary(){let s=session(),r=readiness(s),f=s.fields;return `<div class="v30-chat-scroll"><p class="v30-form-help">Bảng tổng hợp để Sales xác nhận trước khi lập báo giá. Không có giá nào được AI tự điền.</p><div class="v30-summary-table">${[['Cơ hội',state.deals?.find(x=>+x.id===currentDeal())?.quote||'Chưa chọn'],...Object.entries(V30_LABEL).map(([k,l])=>[l,f[k]||'Chưa rõ']),['Dịch vụ',(f.services||[]).join(', ')||'Chưa chọn'],['Tiêu chí chưa đủ',r.needs.map(k=>V30_LABEL[k]||k).join(' · ')||'Không']].map(([l,v])=>`<span>${escapeHtml(l)}</span><strong>${escapeHtml(v)}</strong>`).join('')}</div><div class="v30-brief-actions"><button onclick="v30CopyBrief()">Sao chép brief chuẩn</button><button class="outline" onclick="v30ToQuote()">Đưa vào AI Báo giá →</button></div><div class="v30-missing">Các mục chưa rõ được ghi rõ trong nháp; cần người phụ trách kiểm tra và xác nhận trước khi báo giá gửi khách.</div></div>`;}
function v30ChatWindow(){let s=session();const access=canQuote();if(!access)return `<div class="v30-chat" id="v30-chat"><div class="v30-chat-head"><div class="v30-head-icon">♧</div><div><h3>Trợ lý Goku · Nhắc việc</h3><p>Chưa được cấp quyền sử dụng AI Báo giá</p></div><button class="v30-x" onclick="v30CloseChat()">×</button></div><div class="v30-chat-scroll"><p>Liên hệ Admin để cấp quyền AI Báo giá trong Trung tâm quản trị.</p><button onclick="v30ViewTasks()" class="v30-send">Xem công việc</button></div></div>`;
 let ds=state.deals||[],current=currentDeal();return `<section class="v30-chat" id="v30-chat" aria-label="Trò chuyện với trợ lý Goku"><div class="v30-chat-head"><div class="v30-head-icon">✦</div><div><h3>${escapeHtml(state.assistantName||'Goku Bell')} · ${assistantVersionLabel()}</h3><p>Phân tích yêu cầu · hỏi sâu · chuẩn hóa brief</p></div><button class="v30-x" onclick="v30CloseChat()" title="Đóng cửa sổ">×</button></div><div class="v30-mode"><select aria-label="Chọn cơ hội" onchange="v30ChangeDeal(this.value)" style="width:55%;max-width:240px">${ds.map(d=>`<option value="${d.id}" ${+d.id===current?'selected':''}>${escapeHtml(d.quote||'')} · ${escapeHtml(d.name).slice(0,26)}</option>`).join('')}</select>${window.GOKU&&GOKU.mode==='server'?'':`<select aria-label="Chế độ trợ lý" onchange="v30SetMode(this.value)"><option value="demo" ${V().settings.mode!=='api'?'selected':''}>Phân tích nội bộ</option><option value="anthropic" ${V().settings.mode==='api'&&V().settings.provider==='anthropic'?'selected':''}>Claude API</option></select>`}</div><div class="v30-toolbar"><button class="${V().tab==='chat'?'on':''}" onclick="v30Tab('chat')">💬 Trò chuyện</button><button class="${V().tab==='brief'?'on':''}" onclick="v30Tab('brief')">▤ Form brief</button><button class="${V().tab==='summary'?'on':''}" onclick="v30Tab('summary')">☷ Tóm tắt</button></div>${V().tab==='brief'?briefForm():V().tab==='summary'?briefSummary():chatHtml()}</section>`;}
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function assistantCoordinates(){let r=state.v29Assistant?.positions?.[role()],w=window.innerWidth,h=window.innerHeight;let x=r&&Number.isFinite(r.rx)?r.rx*(w-78):w-106,y=r&&Number.isFinite(r.ry)?r.ry*(h-80):h-(w<760?183:153);return {x:clamp(x,10,Math.max(10,w-95)),y:clamp(y,76,Math.max(76,h-(w<760?132:96)))}}
// V5.5: cài đặt trợ lý riêng của người đang đăng nhập (GOKU.v55 nạp sau file này – chỉ gọi lúc chạy)
const myPrefs=()=>{try{return window.GOKU?.v55?.prefs?.()||null}catch(e){return null}};
const myAssistantName=()=>{try{return window.GOKU?.v55?.name?.()||state.assistantName||'Goku Bell'}catch(e){return state.assistantName||'Goku Bell'}};
function renderNotice(){
 const jobs=assistantJobs(),cfg=state.assistantConfig||{},until=+V().noticeClosedUntil[role()]||0;
 if(!jobs.length||cfg.enabled===false||V().chatOpen||drawer||until>now()||window.GOKU?.v53?.isOpen?.())return ''; // V5.3: bảng trợ lý đang mở → không hiện thêm lời nhắc nổi
 const first=jobs[0];
 const overdue=jobs.filter(j=>j.due&&new Date(j.due).getTime()<now()).length;
 return `<section class="v30-notice" id="v30-notice" role="status" aria-label="Nhắc công việc chưa hoàn thành">
  <div class="v30-notice-head"><div class="v30-notice-title"><span class="v30-bell">♧</span><span>${escapeHtml(myAssistantName())}<small>Trợ lý nhắc việc</small></span></div><button class="v30-notice-close" onclick="v30DismissNotice()" title="Tạm ẩn theo thời gian Admin đã đặt" aria-label="Tạm ẩn lời nhắc">×</button></div>
  <div class="v30-notice-content">
    <div class="v30-notice-main">${window.GokuV34?.assistantAddress?.() || "Bạn"} còn <strong class="v30-count-text">${jobs.length} việc</strong> cần xử lý${(()=>{const tk=Math.min(jobs.length,(state.tasks||[]).filter(t=>!t.done).length),ev=jobs.length-tk;return ev>0?` (${tk} việc cần làm, ${ev} lịch hẹn/nhắc việc)`:''})()}.${overdue?` <span class="v30-due-note">${overdue} việc quá hạn.</span>`:''}</div>
    <div class="v30-notice-row"><span>Ưu tiên tiếp theo</span><strong class="v30-task-title">${escapeHtml(first.text)}</strong></div>
  </div>
  <div class="v30-notice-actions"><button class="v30-primary" onclick="v30ViewTasks()">Xem công việc</button><button onclick="v30DismissNotice()">Tạm ẩn</button></div>
 </section>`;
}
function placeFloating(useCurrent=false){let p=assistantCoordinates();const robot=document.getElementById('v30-robot');if(robot){if(useCurrent){p={x:parseFloat(robot.style.left)||p.x,y:parseFloat(robot.style.top)||p.y}}else{robot.style.left=p.x+'px';robot.style.top=p.y+'px'}}
 if(window.innerWidth<=640)return;
 let chat=document.getElementById('v30-chat'),notice=document.getElementById('v30-notice');
 for(let node of [chat,notice]){if(!node)continue;let ww=node.classList.contains('v30-chat')?445:328,hh=node.classList.contains('v30-chat')?Math.min(680,window.innerHeight-32):Math.min(node.offsetHeight||180,320);
  let left=p.x>window.innerWidth/2?p.x-ww-15:p.x+89;
  left=clamp(left,12,Math.max(12,window.innerWidth-ww-12));let top=clamp(p.y+66-hh,12,Math.max(12,window.innerHeight-hh-12));node.style.left=left+'px';node.style.top=top+'px';node.style.bottom='auto';}
}
// V4.6.3: tên trợ lý theo phiên bản ứng dụng; chọn hình đại diện (Robot / Mèo Goku) trong quản trị
// V5.3: bỏ nhãn "Goku AI V…" (dưới robot, đầu cửa sổ chat) – cửa sổ chat cũ chỉ còn dùng cho AI Báo giá
function assistantVersionLabel(){return 'AI Báo giá'}
// V4.8: thêm 2 robot chuyển động (sprite: nháy mắt khi chờ · phát sóng khi có việc · bước đi khi kéo). Mặc định: Robot xanh.
const AVATARS={'bot-blue':{name:'Robot xanh (động)',sprite:'/icons/robot-blue.webp'},'bot-white':{name:'Robot trắng (động)',sprite:'/icons/robot-white.webp'},robot:{name:'Robot Goku',src:()=>robotImage},cat:{name:'Mèo Goku',src:()=>'/icons/assistant-cat.webp'}};
function assistantAvatarKey(){const a=state.assistantConfig?.avatar;return AVATARS[a]?a:'bot-blue'}
function assistantAvatarSrc(){const a=AVATARS[assistantAvatarKey()];return a.src?a.src():a.sprite}
function avatarHtml(k,state2){const a=AVATARS[k];return a.sprite?`<span class="v48-bot v48-${k} v48-${state2||'idle'}" aria-hidden="true"><i></i></span>`:`<img src="${a.src()}" alt="Trợ lý AI Goku" class="v30-avatar-${k}">`}
function avatarPicker(){const cur=assistantAvatarKey(),dis=canAdmin()?'':'disabled';return `<div class="v463-avatars"><b>Hình đại diện trợ lý</b><div class="v463-avatar-list">${Object.keys(AVATARS).map(k=>`<label class="v463-avatar ${cur===k?'on':''}"><input type="radio" name="v463-avatar" value="${k}" ${cur===k?'checked':''} ${dis} onchange="v463SetAvatar('${k}')"><span class="v48-pick">${avatarHtml(k,'idle')}</span><span>${AVATARS[k].name}</span></label>`).join('')}</div></div>`}
window.v463SetAvatar=function(k){if(!canAdmin()||!AVATARS[k])return;state.assistantConfig ||= {};state.assistantConfig.avatar=k;save();render();notice('Đã đổi hình đại diện trợ lý: '+AVATARS[k].name)};
function renderAssistant(){document.getElementById('v29-assistant')?.remove();document.getElementById('v30-robot')?.remove();document.getElementById('v30-notice')?.remove();document.getElementById('v30-chat')?.remove();
 if(state.assistantConfig?.enabled===false||drawer)return;
 let pos=assistantCoordinates(),num=assistantJobs().length,mp=myPrefs(),st=num?'signal':'idle';
 // V5.5: mẫu riêng của người dùng (SVG) – "default" = hình Admin chọn; kích thước 60–150%
 let pic=mp&&mp.avatar&&mp.avatar!=='default'&&window.GOKU?.v55?.avatarHtml?window.GOKU.v55.avatarHtml(mp.avatar,st):'';
 let sc=mp?Math.min(150,Math.max(60,Number(mp.size)||100))/100:1,nm=escapeHtml(myAssistantName());
 let html=`<div id="v30-robot" class="v30-robot${sc!==1?' v55-sized':''}" style="left:${pos.x}px;top:${pos.y}px${sc!==1?';--v55-scale:'+sc:''}"><button class="v30-robot-button" onpointerdown="v30Drag(event)" onclick="v30ClickRobot(event)" aria-label="Mở trợ lý ${nm}: nhắc việc và hỏi đáp" title="${nm} · bấm để xem nhắc việc & hỏi trợ lý, kéo để di chuyển">${pic||avatarHtml(assistantAvatarKey(),st)}${num?`<span class="v30-counter">${num>99?'99+':num}</span>`:''}</button></div>`; /* V5.3: bỏ nhãn "Goku AI V…" dưới chân robot */
 document.body.insertAdjacentHTML('beforeend',html+renderNotice()+(V().chatOpen?v30ChatWindow():''));placeFloating();if(V().chatOpen&&V().tab==='chat'){let s=document.getElementById('v30-scroll');if(s)s.scrollTop=s.scrollHeight;}
}
let ignoreRobotClick=false;
window.v30Drag=function(event){if(event.pointerType==='mouse'&&event.button!==0)return;let root=document.getElementById('v30-robot');if(!root)return;let rect=root.getBoundingClientRect(),sx=event.clientX,sy=event.clientY,moved=false,btn=event.currentTarget;btn.setPointerCapture?.(event.pointerId);
 function move(e){let dx=e.clientX-sx,dy=e.clientY-sy;if(Math.hypot(dx,dy)>8){if(!moved)root.querySelector('.v48-bot')?.classList.add('v48-walk');moved=true;}if(!moved)return;root.style.left=clamp(rect.left+dx,10,Math.max(10,window.innerWidth-95))+'px';root.style.top=clamp(rect.top+dy,76,Math.max(76,window.innerHeight-96))+'px';const notice=document.getElementById('v30-notice');const chat=document.getElementById('v30-chat');if(notice||chat)placeFloating(true);window.GOKU?.v53?.place?.();}
 function end(){root.querySelector('.v48-bot')?.classList.remove('v48-walk');btn.removeEventListener('pointermove',move);btn.removeEventListener('pointerup',end);btn.removeEventListener('pointercancel',end);if(!moved)return;ignoreRobotClick=true;const rr=root.getBoundingClientRect();state.v29Assistant ||= {positions:{}};state.v29Assistant.positions ||= {};state.v29Assistant.positions[role()]={rx:rr.left/Math.max(1,window.innerWidth-78),ry:rr.top/Math.max(1,window.innerHeight-80)};save();setTimeout(()=>ignoreRobotClick=false,200);}
 btn.addEventListener('pointermove',move);btn.addEventListener('pointerup',end,{once:true});btn.addEventListener('pointercancel',end,{once:true});};
window.v30ClickRobot=function(){if(ignoreRobotClick)return;
 // V5.3: robot mở bảng Nhắc việc + hỏi đáp dữ liệu (v53/assistant.js); chat báo giá chỉ còn ở menu AI Báo giá
 if(window.GOKU?.v53?.toggle){if(V().chatOpen){V().chatOpen=false;save();renderAssistant()}window.GOKU.v53.toggle();return}
 V().chatOpen=!V().chatOpen;V().tab='chat';save();renderAssistant();};
window.v30AssistantJobs=assistantJobs; // V5.3: dùng chung danh sách việc cho bảng trợ lý
window.v30QuietNotice=ms=>{const u=now()+Math.max(0,Math.min(600000,Number(ms)||0));if((+V().noticeClosedUntil[role()]||0)<u)V().noticeClosedUntil[role()]=u;document.getElementById('v30-notice')?.remove()}; // V5.5: tạm không hiện lời nhắc nổi sau khi trợ lý mở một màn hình
window.v30RenderAssistant=renderAssistant; // V5.5: vẽ lại robot khi người dùng đổi mẫu / kích thước (không vẽ lại cả trang)
window.v30AvatarPreview=()=>avatarHtml(assistantAvatarKey(),'idle'); // V5.5: ô "Mặc định" trong cài đặt trợ lý
window.v30OpenChat=function(){if(!canQuote()){notice('Admin chưa cấp quyền AI Báo giá');return}V().chatOpen=true;V().tab='chat';save();renderAssistant()};
window.v30CloseChat=function(){V().chatOpen=false;save();renderAssistant()};
window.v30DismissNotice=function(){let mins=Math.max(1,Math.min(120,Number(state.assistantConfig?.snoozeMinutes)||5));V().noticeClosedUntil[role()]=now()+mins*60000;save();renderAssistant();notice('Đã tạm ẩn lời nhắc '+mins+' phút; chưa hoàn thành sẽ tự mở lại khi trang đang chạy.')};
window.v30ViewTasks=function(){V().chatOpen=false;save();goto('tasks');};
window.v30Tab=function(k){if(!canQuote())return;V().tab=k;save();renderAssistant();};
window.v30ShowForm=function(){V().tab='brief';save();renderAssistant()};
window.v30ChangeDeal=function(id){V().activeDeal=Number(id);V().tab='chat';save();renderAssistant()};
window.v30SetMode=function(mode){V().settings.mode=mode==='demo'?'demo':'api';if(mode==='anthropic'||mode==='openai')V().settings.provider=mode;save();renderAssistant();if(mode!=='demo')notice('API chỉ hoạt động khi máy chủ Ubuntu đã cấu hình khóa Claude/OpenAI và xác thực đăng nhập.')};
window.v30InputKey=function(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();v30Submit()}};
window.v30Submit=async function(){if(!canQuote())return;let el=document.getElementById('v30-question'),q=el?.value.trim();if(!q)return;let s=session();sendUser(s,q);
 // V3.7: trên máy chủ, mọi tin nhắn do trợ lý AI (Claude của công ty) trả lời theo ngữ cảnh; bộ câu hỏi cố định chỉ dùng khi AI chưa sẵn sàng
 if(window.GOKU&&GOKU.mode==='server'&&GOKU.assistantAI!==false){
  if(!s.pending){s.raw+=(s.raw?'\n':'')+q;}else answerCurrent(s,q);
  infer(q,s);
  const name=state.assistantName||'Goku Bell';
  sendBot(s,'Đang soạn câu trả lời…');afterChatAction();
  try{let resp=await fetch('/api/ai/chat',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:q,history:s.chat.slice(-15,-2).map(x=>({role:x.role,text:x.text})),dealId:currentDeal(),brief:s.raw,fields:s.fields})});let data=await resp.json();if(!resp.ok||!data.ok)throw Error(data.error||'Trợ lý AI chưa sẵn sàng');
   s.chat.pop();if(data.fields&&typeof data.fields==='object'){for(let k of V30_FIELDS){if(typeof data.fields[k]==='string'&&data.fields[k].trim())s.fields[k]=data.fields[k].slice(0,550)}}
   if(Array.isArray(data.services)&&data.services.length)s.fields.services=[...new Set([...(s.fields.services||[]),...data.services.filter(x=>V30_SERVICE.includes(x))])];
   s.pending='';sendBot(s,data.reply||'…',true);if(data.question)sendBot(s,data.question,true);if(data.readyForQuote)sendBot(s,'Brief đã đủ để lập báo giá. Bấm “Đưa vào AI Báo giá” ở thẻ Tóm tắt để tiếp tục.',true);afterChatAction();return;
  }catch(err){s.chat.pop();sendBot(s,(err.message||'Trợ lý AI chưa phản hồi')+'\n\n'+(isFaq(q,s)?(trainedAnswer(q)||'Câu hỏi này chưa có câu trả lời đã được phê duyệt.'):chatReply(s,q)));afterChatAction();return;}
 }
 let faq=isFaq(q,s);if(faq){sendBot(s,trainedAnswer(q)||'Câu hỏi này chưa có câu trả lời đã được phê duyệt. Anh/chị hãy hỏi trưởng phòng hoặc Admin để bổ sung kho kiến thức.');afterChatAction();return}
 if(s.pending)answerCurrent(s,q);else{s.raw+=(s.raw?'\n':'')+q;infer(q,s)}
 // Even a response to a structured question may contain additional relevant information.
 infer(q,s);
 const fallback=chatReply(s,q);
 if(V().settings.mode==='api'){
  let payload={provider:V().settings.provider||state.v26?.provider||'anthropic',brief:s.raw,latest:q,fields:s.fields,history:s.chat.slice(-12).map(x=>({role:x.role,text:x.text})),missing:missing(s),suggestedQuestion:s.pending?QUESTIONS[s.pending]:''};
  sendBot(s,'Đang phân tích yêu cầu qua API máy chủ…');afterChatAction();
  try{let resp=await fetch('/api/ai/brief',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});let data=await resp.json();if(!resp.ok||!data.ok)throw Error(data.error||'API chưa sẵn sàng');
    s.chat.pop();if(data.fields&&typeof data.fields==='object'){for(let k of V30_FIELDS){if(typeof data.fields[k]==='string'&&!s.fields[k]&&data.fields[k].trim())s.fields[k]=data.fields[k].slice(0,550)}}
    if(Array.isArray(data.services)&&data.services.length)s.fields.services=[...new Set([...(s.fields.services||[]),...data.services.filter(x=>V30_SERVICE.includes(x))])];
    sendBot(s,data.reply||fallback,true);if(data.question)sendBot(s,'Em cần xác nhận thêm: '+data.question,true);afterChatAction();return;
  }catch(err){s.chat.pop();sendBot(s,'Máy chủ AI chưa kết nối ('+err.message+'). Em tiếp tục hỏi theo bộ tiêu chí nội bộ:\n\n'+fallback);afterChatAction();return;}
 }
 sendBot(s,fallback);afterChatAction();};
window.v30AskNext=function(){if(!canQuote())return;let s=session();let q=nextQuestion(s);sendBot(s,q?QUESTIONS[q]:'Brief đã được kiểm tra. Nếu có thông tin mới, anh/chị cứ nhắn để em cập nhật; có thể mở Form brief hoặc tạo nháp báo giá.');afterChatAction()};
window.v30Skip=function(){let s=session(),k=s.pending;if(!k)return;s.deferred[k]=true;s.pending='';sendBot(s,'Em đánh dấu “'+(V30_LABEL[k]||'Nhóm dịch vụ')+'” là chưa xác nhận, không tự giả định.\n\n'+chatReply(s,''));afterChatAction()};
window.v30Preset=function(type){if(!canQuote())return;let presets={photo:'Khách có chung cư tại TP Hồ Chí Minh, cần chụp ảnh tiến độ 6 đợt, quay 3 phim 4K và có flycam. Chưa rõ ngày bàn giao và nguồn bản vẽ.',tour:'Khách có khu đô thị 60 ha tại Đồng Nai, cần dựng 3D và Tour 360, dự kiến 8 điểm tour. Chưa có danh sách tiện ích chi tiết.',ue:'CĐT có dự án chung cư 800 căn tại Bình Dương cần UE5 tương tác: xem toàn cảnh, lọc sản phẩm, chọn căn và tour nội thất trên màn hình kiosk.'};let s=session();let str=presets[type];if(!str)return;sendUser(s,str);s.raw+=(s.raw?'\n':'')+str;infer(str,s);sendBot(s,chatReply(s,str));afterChatAction();};
window.v30SaveForm=function(toQuote=false){if(!canQuote())return;let s=session();document.querySelectorAll('[data-v30-key]').forEach(el=>{s.fields[el.dataset.v30Key]=String(el.value||'').trim().slice(0,900);if(s.fields[el.dataset.v30Key])delete s.deferred[el.dataset.v30Key];});let gs=[...document.querySelectorAll('[data-v30-service]:checked')].map(e=>e.dataset.v30Service);s.fields.services=gs;s.pending='';save();if(toQuote){v30ToQuote();return}sendBot(s,'Đã lưu thông tin trong Form brief.\n\n'+chatReply(s,''));V().tab='chat';afterChatAction()};
window.v30CopyBrief=function(){let text=formattedBrief(session());if(navigator.clipboard?.writeText)navigator.clipboard.writeText(text).then(()=>notice('Đã sao chép brief chuẩn')).catch(()=>notice('Không thể sao chép trực tiếp trong chế độ file.'));else{const ta=document.createElement('textarea');ta.value=text;document.body.append(ta);ta.select();document.execCommand('copy');ta.remove();notice('Đã sao chép brief')}};
window.v30ToQuote=function(){if(!canQuote())return notice('Chưa có quyền AI Báo giá.');if(V().tab==='brief'){let s=session();document.querySelectorAll('[data-v30-key]').forEach(el=>s.fields[el.dataset.v30Key]=el.value.trim());s.fields.services=[...document.querySelectorAll('[data-v30-service]:checked')].map(el=>el.dataset.v30Service)}let s=session(),f=s.fields;state.v26 ||= {};state.v26.dealId=currentDeal();state.v26.brief=formattedBrief(s);state.v26.groups=(f.services||[]).length?[...f.services]:[];state.v28 ||= {};state.v28.tab='quote';V().chatOpen=false;save();goto('aiQuotes');notice('Đã chuyển brief sang AI Báo giá. Hãy kiểm tra hạng mục, Ratecard và VAT trước khi xuất Excel.')};
window.v30ResetRobot=function(){if(state.v29Assistant?.positions)delete state.v29Assistant.positions[role()];save();renderAssistant()};
window.v30SaveAdminReminder=function(){if(!canAdmin())return;const n=Number(document.getElementById('v30-snooze-min')?.value);if(!Number.isFinite(n)||n<1||n>120)return notice('Chọn từ 1 đến 120 phút.');state.assistantConfig ||= {};state.assistantConfig.snoozeMinutes=Math.round(n);save();render();notice('Đã lưu thời gian lặp lời nhắc: '+n+' phút.');};
function augmentAdmin(){if(page!=='adminCenter'&&page!=='settings')return;let root=document.querySelector('.content');if(!root||root.querySelector('.v30-admin-settings'))return;
 root.insertAdjacentHTML('beforeend',`<section class="card v30-admin-settings" style="margin-top:18px"><h3>✦ Trợ lý AI · Thông báo công việc</h3>${avatarPicker()}<p class="sub">Lời nhắc luôn hiển thị khi còn việc chưa xử lý. Nhân viên có thể tạm ẩn; hết thời gian cài đặt, hệ thống tự hiển thị lại khi trình duyệt đang mở.</p><div class="tools" style="margin-top:12px"><label class="label">Tự nhắc lại sau (phút) <input id="v30-snooze-min" type="number" min="1" max="120" class="field" value="${Math.max(1,Number(state.assistantConfig?.snoozeMinutes)||5)}" ${canAdmin()?'':'disabled'} style="width:90px;margin-left:8px"></label>${canAdmin()?'<button class="btn" onclick="v30SaveAdminReminder()">Lưu thời gian</button>':''}<button class="ghost" onclick="v30ResetRobot()">Đưa robot về vị trí mặc định</button></div><div class="legend" style="margin-top:12px">Phân quyền chat báo giá sử dụng quyền AI Báo giá đã có tại Trung tâm quản trị. Thời gian lặp khi triển khai thật sẽ cần dịch vụ thông báo phía máy chủ.</div></section>`);
}
// V4.7: bỏ thẻ "Lộ trình tích hợp Zalo OA" (trùng với phần cấu hình OA thật ở tab Kết nối của trang Zalo OA)
function augmentOA(){}
const _render30=render;
render=function(){_render30();augmentAdmin();augmentOA();if(page==='aiQuotes'){let card=document.querySelector('.v26-hero');if(card&&!card.querySelector('.v30-start-brief')){let btn=document.createElement('button');btn.className='v26-outline v30-start-brief';btn.textContent='✦ Trao đổi brief với trợ lý';btn.onclick=()=>v30OpenChat();card.appendChild(btn)}}renderAssistant();};
window.addEventListener('resize',()=>{if(!document.getElementById('v30-robot'))return;placeFloating();});
// Browser timers only: no claim of background service. The interface updates while the page remains open.
setInterval(()=>{
 if(document.hidden||(window.GOKU?.appIdle&&window.GOKU.appIdle()))return; // V5.22: cửa sổ không dùng → không quét toàn bộ việc / hợp đồng mỗi 4 giây
 if(!document.getElementById('v30-robot')||state.assistantConfig?.enabled===false)return;
 if(V().chatOpen||window.GOKU?.v53?.isOpen?.())return;
 const should=assistantJobs().length>0&&!(+V().noticeClosedUntil[role()]>now());
 const current=!!document.getElementById('v30-notice');
 if(should!==current)renderAssistant();
},4000);
session();save();
})();
