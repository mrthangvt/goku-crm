/* Goku CRM V2.7 - quote permissions, multi-service brief, flexible business Excel */
(function(){
'use strict';
const PROFILE='https://drive.google.com/file/d/1TpsuPZ5fcFFgsKQ75VJR4r1Q1sYN0xi2/view?usp=drive_link';
const TOUR='https://vietnamchuyenminh.com/maptour360/';
const CATEGORIES=['Ảnh','Phim','Tour 360','3D','UE'];
const RATE27=[
 {code:'A004',group:'Ảnh',name:'Bộ ảnh Tiến độ dự án',unit:'Ngày',price:10000000,vat:'8',desc:'Chụp hiện trạng, hậu kỳ và bàn giao ảnh theo đợt'},
 {code:'A007',group:'Ảnh',name:'Ảnh kiến trúc dự án',unit:'Ảnh',price:3000000,vat:'8',desc:'Chụp kiến trúc ngoại thất, hậu kỳ ảnh'},
 {code:'A008',group:'Ảnh',name:'Ảnh nội thất',unit:'Ảnh',price:2000000,vat:'8',desc:'Chụp không gian nội thất, hậu kỳ ảnh'},
 {code:'A14',group:'Ảnh',name:'Xin giấy phép bay ở HN và TPHCM',unit:'Ngày',price:2000000,vat:'8',desc:'Thủ tục xin phép bay trong phạm vi công việc'},
 {code:'B001',group:'Phim',name:'Phim tiến độ dự án',unit:'Phim',price:25000000,vat:'8',desc:'Quay phim tiến độ, hậu kỳ, xuất bản phim'},
 {code:'B005',group:'Phim',name:'Dựng phim Social media (30s/phim)',unit:'Phim',price:8000000,vat:'8',desc:'Hậu kỳ phim ngắn 30 giây'},
 {code:'B007',group:'Phim',name:'Lời bình giọng Nam/Nữ tiếng Việt',unit:'Phim',price:12000000,vat:'8',desc:'Viết lời bình, thu âm và xử lý âm thanh'},
 {code:'G360-R04',group:'Tour 360',name:'Nền tảng Gokuverse 2.0',unit:'Gói',price:30000000,vat:'KCT',desc:'Lập trình nền tảng Tour 360 và giao diện tương tác'},
 {code:'G360-R07',group:'Tour 360',name:'Tiện ích dự án (Integrated Facilities)',unit:'Gói',price:15000000,vat:'KCT',desc:'Tích hợp nội dung tiện ích trên bản đồ Tour 360'},
 {code:'G360-R08',group:'Tour 360',name:'Gallery Ảnh',unit:'Gói',price:8000000,vat:'KCT',desc:'Xây dựng thư viện hình ảnh trong Tour 360'},
 {code:'G360-R11',group:'Tour 360',name:'Tích hợp căn hộ mẫu 360',unit:'Ảnh',price:1000000,vat:'KCT',desc:'Tích hợp điểm nhìn căn hộ mẫu'},
 {code:'D001:ROW08',group:'3D',name:'Model tổng thể 40–70 ha',unit:'Gói',price:50000000,vat:'8',desc:'Dựng mô hình tổng thể khu đô thị'},
 {code:'D014:ROW30',group:'3D',name:'3D 360 tổng thể dự án',unit:'Ảnh',price:30000000,vat:'8',desc:'Diễn họa 3D panorama toàn cảnh'},
 {code:'D015',group:'3D',name:'3D 360 tiện ích',unit:'Ảnh',price:20000000,vat:'8',desc:'Diễn họa 3D panorama tiện ích'},
 {code:'UE:FRAMEWORK',group:'UE',name:'UE APP – Framework và giao diện tương tác',unit:'Gói',price:null,vat:'KCT',desc:'Xây dựng framework, hệ thống giao diện UE5'},
 {code:'UE:PRODUCT',group:'UE',name:'UE – Tương tác sản phẩm bất động sản',unit:'Gói',price:null,vat:'KCT',desc:'Tương tác chọn căn, lọc sản phẩm và thông tin căn hộ'}
];
const clean=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const vi=x=>(Number(x)||0).toLocaleString('vi-VN')+' đ';
const norm=x=>String(x||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');
const v=()=>state.v26;
state.v24 ||= {permissions:{},departments:[]};state.v24.permissions ||= {};
for(const d of (state.v24.departments||[])){
 state.v24.permissions[d.id] ||= {};
 if(state.v24.permissions[d.id].aiQuotes===undefined)state.v24.permissions[d.id].aiQuotes=['sales','marketing'].includes(d.id);
}
state.v26 ||= {draft:[],ratesExtra:[]};
state.v26.groups ||= ['Ảnh','Phim'];
state.v26.draft ||= [];
let showing='new';
function currentDept(){const roles={sales:'sales',sales_director:'sales',mkt_staff:'marketing',mkt_lead:'marketing',account_lead:'account',account_staff:'account',production:'production',production_lead:'production'};return roles[state.v2Role]||((String(state.v2Role).endsWith('_lead')||String(state.v2Role).endsWith('_staff'))?String(state.v2Role).replace(/_(lead|staff)$/,''):null)}
function allowed(){if(state.v2Role==='admin'||state.v2Role==='bod'||state.v2Role==='project_admin')return true; // V5.22: Admin hồ sơ (làm hợp đồng) sửa báo giá, gắn link báo giá
const d=currentDept();return !!(d&&state.v24?.permissions?.[d]?.aiQuotes===true)}
window.v27Allowed=allowed; // V4.8
function manageAllowed(){return state.v2Role==='admin'}
function services(){return [...RATE27,...(v().ratesExtra||[]).map(x=>({code:x.code,group:x.group,name:x.name,unit:x.unit||'Gói',price:x.price??null,vat:x.vat||'KCT',desc:x.description||x.keywords||''}))]}
function selectedDeal(){return state.deals.find(x=>Number(x.id)===Number(v().dealId))||state.deals[0]||{quote:'QUOTE-NHAP',customer:'',name:''}}
function totals(){let net=0,tax=0,missing=0;for(const it of v().draft){if(it.price===null||it.price===''||it.price===undefined||!Number.isFinite(Number(it.price))){missing++;continue}const n=Math.round((Math.max(0,Number(it.qty)||0))*(Math.max(0,Number(it.price)||0)));net+=n;tax+=it.vat==='KCT'?0:Math.round(n*(Number(String(it.vat).replace('%',''))||0)/100)}return {net,tax,total:net+tax,missing}}
function groupSuggestions(){const selected=v().groups||[];let b=norm(v().brief);const prioritized=[];
 const words={Ảnh:/anh|chup|flycam|kien truc|noi that/,Phim:/phim|quay|video|clip|timelapse/,'Tour 360':/360|tour|tham quan ao|website/, '3D':/3d|model|dien hoa|panorama/,UE:/ue5|unreal|ung dung ue|tuong tac san pham/};
 for(const g of selected){const primary=services().find(x=>x.group===g&&(b.match(words[g])||g===selected[0]));if(primary)prioritized.push(primary)}
 return prioritized;
}
function warnAccess(){notice('Tài khoản hiện tại chưa được Admin cấp quyền sử dụng AI Báo giá.')}
window.v27HasAccess=allowed;
window.v27AccessChange=function(dept,on){if(!manageAllowed()){notice('Chỉ Admin được thay đổi phân quyền AI Báo giá');return}let found=state.v24.departments?.some(x=>x.id===dept);if(!found)return;state.v24.permissions[dept] ||= {};state.v24.permissions[dept].aiQuotes=!!on;state.v24.logs ||= [];state.v24.logs.unshift({id:Date.now(),at:new Date().toLocaleString('vi-VN'),actor:'Admin (demo)',dept,text:(on?'Cấp':'Thu hồi')+' quyền AI Báo giá cho phòng '+dept});save();render();notice('Đã lưu quyền AI Báo giá cho phòng '+dept)};
function accessPanel(){const depts=state.v24.departments||[];return `<section class="v27-admin-access"><h3>✦ AI Báo giá – Phân quyền theo phòng ban</h3><p>Admin chọn bộ phận được mở AI Báo giá, nhập brief, đọc Ratecard và xuất Excel. Trưởng phòng vẫn quản trị trong phạm vi phòng mình nhưng không được tự cấp quyền phân hệ mới. Demo chỉ kiểm tra quyền ở trình duyệt.</p><div style="overflow-x:auto"><table class="v27-admin-table"><thead><tr><th>Chức năng</th>${depts.map(d=>`<th>${clean(d.name)}</th>`).join('')}</tr></thead><tbody><tr><td>AI Báo giá</td>${depts.map(d=>`<td><input aria-label="Quyền AI Báo giá phòng ${clean(d.name)}" type="checkbox" ${state.v24.permissions[d.id]?.aiQuotes?'checked':''} onchange="v27AccessChange('${clean(d.id)}',this.checked)"></td>`).join('')}</tr></tbody></table></div></section>`}
window.v27ToggleGroup=function(g,on){if(!allowed())return warnAccess();const groups=new Set(v().groups||[]);on?groups.add(g):groups.delete(g);v().groups=[...groups];save();render()};
window.v27Update=function(k,val){if(!allowed())return warnAccess();v()[k]=val;save()};
window.v27LoadPreset=function(which){if(!allowed())return warnAccess();if(which==='photo'){v().groups=['Ảnh','Phim'];v().brief='Chụp ảnh tiến độ 6 đợt, quay phim tiến độ 3 phim, xin giấy phép bay 6 ngày';}
 else if(which==='mixed'){v().groups=['Ảnh','Phim','Tour 360','3D','UE'];v().brief='Báo giá tổng chụp ảnh, phim tiến độ, Tour 360, dựng 3D tổng thể và UE5 tương tác sản phẩm';}
 else{v().groups=['3D','Tour 360','UE'];v().brief='Dựng model khu đô thị, xây nền tảng Tour 360 và trải nghiệm UE5 tương tác căn hộ';}
 v().draft=[];save();render()};
window.v27Generate=function(useApi=false){if(!allowed())return warnAccess();const box=document.querySelector('#v27_brief');if(box)v().brief=box.value;
 if(useApi){save();if(typeof v26Generate==='function')return v26Generate(true);}
 const proposed=groupSuggestions();const existing=new Set(v().draft.map(x=>x.code));const toAdd=proposed.filter(x=>!existing.has(x.code)).map(x=>({...x,qty:1,description:x.desc||'',source:'Đề xuất từ Ratecard 2026 (demo)'}));
 v().draft.push(...toAdd);save();render();notice(toAdd.length?'Đã thêm '+toAdd.length+' nhóm dịch vụ; hãy kiểm tra số lượng và đơn giá.':'Chưa chọn nhóm mới; hãy thêm hạng mục từ Ratecard.');};
window.v27AddSku=function(code){if(!allowed())return warnAccess();const item=services().find(x=>x.code===code);if(!item)return;v().draft.push({...item,qty:1,description:item.desc||'',source:'Ratecard thử nghiệm'});save();render();notice('Đã thêm '+item.name)};
window.v27Blank=function(){if(!allowed())return warnAccess();v().draft.push({code:'TBD-'+Date.now(),group:v().groups?.[0]||'Ảnh',name:'Hạng mục mới (chưa chuẩn hóa)',description:'',unit:'Gói',qty:1,price:null,vat:'8',source:'Nhập thủ công – cần duyệt'});save();render()};
window.v27EditLine=function(i,k,val){if(!allowed())return warnAccess();const x=v().draft[i];if(!x)return;if(k==='qty')x.qty=Math.max(0,Number(val)||0);else if(k==='price')x.price=val===''?null:Math.max(0,Number(val)||0);else x[k]=val;save();render()};
window.v27RemoveLine=function(i){if(!allowed())return warnAccess();v().draft.splice(i,1);save();render()};
window.v27Deal=function(id){if(!allowed())return warnAccess();v().dealId=Number(id);v().customer='';v().project='';save();render()};
window.v27Legacy=function(){showing=showing==='old'?'new':'old';render()};
window.v27Export=async function(){if(!allowed())return warnAccess();if(!window.GokuV27Excel||!window.GOKU_V27_TEMPLATE_B64){notice('Chưa nạp mẫu Excel V2.7');return}
 const d=selectedDeal();const details={quote:d.quote||'QUOTE-NHAP',customer:v().customer||d.customer||'',project:v().project||d.name||'',location:v().location||'',sales:(window.GOKU&&GOKU.mode==='server'&&GOKU.user)?GOKU.user.name:(state.v2Role==='admin'?'Trường Thắng':(typeof v2Role==='function'?v2Role().name:'')),brief:v().brief||'',items:v().draft};
 try{const blob=await window.GokuV27Excel.build(window.GOKU_V27_TEMPLATE_B64,details),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Goku_'+String(details.quote).replace(/[^a-zA-Z0-9_-]/g,'')+'_BaoGia_Business_V27.xlsx';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),20000);notice('Đã xuất Excel nháp, kể cả khi một số đơn giá còn trống.');}
 catch(e){console.error(e);notice('Xuất Excel gặp lỗi: '+e.message)}};
function quotePage(){const d=selectedDeal(),t=totals(),rows=v().draft,filtered=services().filter(x=>(v().groups||[]).includes(x.group));
return `<div class="v27-page"><div class="v26-hero"><div><h1>AI Báo giá – Goku V2.7</h1><p>Chọn nhiều dịch vụ · Đối chiếu Ratecard · Xuất Excel nháp theo mẫu Business</p></div><span class="v27-hero-badge">DỮ LIỆU DEMO · KHÔNG TỰ GỬI KHÁCH</span></div>
<div class="v27-welcome"><div><b>Thư viện báo giá thống nhất Ảnh · Phim · Tour 360 · 3D · UE</b><div class="v27-hint">Excel bản nháp vẫn xuất được khi chưa đủ tên khách, mô tả hoặc giá. Mục thiếu giá được để trống, không tự coi là miễn phí.</div></div><button class="v26-outline" onclick="v27Legacy()">Xem chức năng V2.6 cũ ↗</button></div>
<div class="v26-cols"><section class="v26-card"><h3>1. Nhập đề bài và chọn dịch vụ</h3><p class="v26-desc">Chọn một hay nhiều nhóm. AI chỉ hỗ trợ nhận diện hạng mục; Sales có thể thêm, bớt và điều chỉnh trước khi xuất.</p>
<label class="v26-form"><span>Cơ hội kinh doanh</span><select onchange="v27Deal(this.value)">${(state.deals||[]).map(x=>`<option value="${x.id}" ${Number(x.id)===Number(d.id)?'selected':''}>${clean(x.quote)} · ${clean(x.name)}</option>`).join('')}</select></label>
<div class="v26-grid" style="margin-top:12px"><label class="v26-form"><span>Khách hàng</span><input value="${clean(v().customer||d.customer||'')}" oninput="v27Update('customer',this.value)"></label><label class="v26-form"><span>Dự án</span><input value="${clean(v().project||d.name||'')}" oninput="v27Update('project',this.value)"></label></div>
<label class="v26-form" style="margin-top:12px"><span>Brief / Yêu cầu triển khai</span><textarea id="v27_brief" oninput="v27Update('brief',this.value)" placeholder="Mô tả đầy đủ yêu cầu hoặc chỉ vài từ khóa ban đầu...">${clean(v().brief||'')}</textarea></label>
<div class="v26-actions"><button class="v26-outline" onclick="v27LoadPreset('photo')">Thử Ảnh–Phim</button><button class="v26-outline" onclick="v27LoadPreset('mixed')">Thử báo giá tổng</button><button class="v26-outline" onclick="v27LoadPreset('digital')">Thử 3D–Tour–UE</button></div>
<div class="v26-mini-title">CHỌN NHÓM DỊCH VỤ (CÓ THỂ CHỌN NHIỀU)</div>
<div class="v27-pills">${CATEGORIES.map(g=>`<label class="v27-toggle"><input type="checkbox" ${v().groups.includes(g)?'checked':''} onchange="v27ToggleGroup('${g}',this.checked)">${g}</label>`).join('')}</div>
<div class="v26-actions"><button class="v26-btn" onclick="v27Generate(false)">✦ Đề xuất hạng mục (demo)</button><button class="v26-outline" onclick="v27Generate(true)">Gọi ${v().provider==='anthropic'?'Claude':'OpenAI'} qua máy chủ</button></div>
<div class="v27-blank"><b>Xuất được ngay từ bản nháp:</b> chưa có Ratecard hoàn chỉnh không làm khóa nút xuất. Dòng thiếu giá giữ trống, đánh dấu chưa duyệt; không phát sinh chi phí token khi dùng chế độ demo.</div>
<div class="v26-row" style="margin-top:20px"><strong>Bổ sung nhanh từ Ratecard</strong><span class="v26-tag">${filtered.length} mã phù hợp</span></div>
<div class="v27-ratepicker">${filtered.length?filtered.map(it=>`<div><div><strong>${clean(it.code)} · ${clean(it.name)}</strong><small>${clean(it.group)} · ${clean(it.unit)} · ${it.price===null?'Chưa có giá':vi(it.price)} · VAT ${clean(it.vat)}</small></div><button class="v26-outline" onclick="v27AddSku('${clean(it.code)}')">+ Thêm</button></div>`).join(''):'<div class="v27-hint">Chọn ít nhất một nhóm dịch vụ phía trên để xem danh sách.</div>'}</div></section>
<section class="v26-card"><div class="v26-row"><h3>2. Bản nháp báo giá</h3><span class="v26-tag ${t.missing?'wait':''}">${rows.length} hạng mục · ${t.missing} chờ giá</span></div><p class="v26-desc">Mỗi hạng mục có VAT riêng, phù hợp Quote nhiều dịch vụ. Giá trị tổng chỉ tính dòng đã đủ số lượng và đơn giá.</p>
<div class="v26-tablewrap"><table class="v26-table v27-quote-table"><thead><tr><th>Nhóm</th><th>Hạng mục</th><th>Mô tả / Đầu ra</th><th>SL</th><th>Đơn giá</th><th>VAT</th><th>Sau VAT</th><th></th></tr></thead><tbody>${rows.map((x,i)=>{const hasPrice=x.price!==null&&x.price!==''&&x.price!==undefined;const base=hasPrice?(Number(x.price)||0)*(Number(x.qty)||0):null;const tax=hasPrice?(x.vat==='KCT'?0:Math.round(base*(Number(String(x.vat).replace('%',''))||0)/100)):null;return `<tr><td><select onchange="v27EditLine(${i},'group',this.value)">${CATEGORIES.map(g=>`<option ${x.group===g?'selected':''}>${g}</option>`).join('')}</select></td><td><input class="v27-line-name" aria-label="Tên hạng mục ${i+1}" value="${clean(x.name)}" onchange="v27EditLine(${i},'name',this.value)"><span class="v26-sub">${clean(x.code||'MỚI')} · ${clean(x.unit||'Gói')}</span></td><td><textarea class="v27-textarea v27-line-desc" onchange="v27EditLine(${i},'description',this.value)">${clean(x.description||x.desc||'')}</textarea></td><td><input type="number" min="0" value="${x.qty??1}" onchange="v27EditLine(${i},'qty',this.value)"></td><td><input type="number" min="0" step="100000" placeholder="Chờ giá" value="${hasPrice?x.price:''}" onchange="v27EditLine(${i},'price',this.value)"></td><td><select onchange="v27EditLine(${i},'vat',this.value)">${['KCT','8','10','0'].map(q=>`<option value="${q}" ${String(x.vat)===q?'selected':''}>${q==='KCT'?q:q+'%'}</option>`).join('')}</select></td><td class="v26-money">${hasPrice?vi(base+tax):'<span class="v26-tag wait">Chờ giá</span>'}</td><td><button class="v26-outline" onclick="v27RemoveLine(${i})">×</button></td></tr>`}).join('')||'<tr><td colspan="8" class="v27-hint" style="text-align:center;padding:28px">Chưa có hạng mục. Anh vẫn có thể xuất khung Excel trống hoặc thêm hạng mục phía dưới.</td></tr>'}</tbody></table></div>
<div class="v26-actions"><button class="v26-outline" onclick="v27Blank()">＋ Thêm hạng mục trống</button></div>
<div class="v27-summary"><div><small>Trước VAT</small><strong>${vi(t.net)}</strong></div><div><small>VAT theo từng dòng</small><strong>${vi(t.tax)}</strong></div><div><small>Tổng tạm tính</small><strong>${vi(t.total)}</strong></div></div>
${t.missing?`<div class="v27-flag">⚠ ${t.missing} hạng mục chưa có đơn giá. Excel xuất ra sẽ để trống giá của các mục đó và giữ công thức cho Sales chỉnh trực tiếp.</div>`:''}
<div class="v26-actions"><button class="v26-btn" onclick="v27Export()">⬇ Xuất Excel Business V2.7</button><button class="v26-outline" onclick="v27Legacy()">So sánh mẫu V2.6</button></div>
<div class="v27-preview-note">Excel mới giữ cấu trúc nhận diện báo giá Goku, được thiết kế lại theo phong cách business. Tối đa 40 dòng mỗi file trong bản demo; nếu nhiều hơn cần mở rộng mẫu xuất.</div></section></div></div>`}
function resourceBar(){return `<div class="v27-resources"><div class="v27-resources-title">▣ <div>Tài liệu tư vấn & Tour mẫu <small>Dùng nhanh khi Sales nghiên cứu hoặc chuẩn bị gặp khách hàng</small></div></div><div class="v27-resource-links"><a href="${PROFILE}" class="v27-resource v27-resource-primary" target="_blank" rel="noopener noreferrer">↗ Profile Goku (Google Drive)</a><a href="${TOUR}" class="v27-resource" target="_blank" rel="noopener noreferrer">◉ Maptour360 · Thư viện tour</a>${allowed()?'<button class="v27-resource" onclick="v25Open()">✦ AI Báo giá</button>':''}</div></div>`}
function mount(){
 const aside=document.querySelector('.side');
 if(aside){let nav=aside.querySelector('.v25-nav');if(nav&&!allowed())nav.remove();if(!nav&&allowed()){let b=document.createElement('button');b.className='nav v25-nav '+(page==='aiQuotes'?'active':'');b.innerHTML='<span class="navicon">✦</span><span>AI Báo giá</span><span class="v25-badge">V2.7</span>';b.onclick=()=>v25Open();aside.append(b)}else if(nav){nav.querySelector('.v25-badge')?.replaceChildren(document.createTextNode('V2.7'))}}
 document.querySelectorAll('.v25-quote-btn,.v25-botstart,.v25-bottom').forEach(el=>{if(!allowed())el.remove()});
 if(page==='aiQuotes'){const c=document.querySelector('.content');if(c){c.innerHTML=allowed()?(showing==='new'?quotePage():`<div class="v26-actions"><button class="v26-btn" onclick="v27Legacy()">← Quay lại V2.7</button></div>`+c.innerHTML):`<section class="v26-card"><h2>Chưa được phân quyền AI Báo giá</h2><p>Admin cần cấp quyền phân hệ này trong Trung tâm quản trị.</p></section>`}}
 if(page==='deals'){const c=document.querySelector('.content');if(c&&!c.querySelector('.v27-resources')){const top=c.querySelector('.hrow');top?.insertAdjacentHTML('afterend',resourceBar())}}
 if(page==='adminCenter'&&manageAllowed()){
   const panel=document.querySelector('.v24-panel');const title=panel?.innerText||'';
   if(panel&&title.includes('Phân quyền')&&!panel.querySelector('.v27-ai-permission-row')){
     const table=panel.querySelector('.v24-matrix tbody');
     if(table){const cells=(state.v24.departments||[]).map(d=>`<td><label class="v24-switch"><input aria-label="Quyền AI Báo giá phòng ${clean(d.name)}" type="checkbox" ${state.v24.permissions[d.id]?.aiQuotes?'checked':''} onchange="v27AccessChange('${clean(d.id)}',this.checked)"><span></span></label></td>`).join('');
       table.insertAdjacentHTML('beforeend',`<tr class="v27-ai-permission-row"><td><b>✦ AI Báo giá</b></td>${cells}</tr>`);
       const tbl=panel.querySelector('.v24-scroll');tbl?.insertAdjacentHTML('afterend','<p class="v27-hint">Quyền AI Báo giá áp dụng cho cả nhập brief, tra cứu Ratecard và xuất Excel. Admin chọn phòng được sử dụng; trưởng phòng không thể tự cấp quyền phân hệ.</p>');
     }
   }
 }
 
}
const oldV25Open=window.v25Open;
window.v25Open=function(dealId){if(!allowed())return warnAccess();if(dealId)v().dealId=Number(dealId);drawer=null;page='aiQuotes';showing='new';render();};
const gotoBase=goto;
goto=function(p){if(p==='aiQuotes'){if(!allowed())return warnAccess();page=p;drawer=null;render();return}return gotoBase(p)};
const oldRender=render;
render=function(){if(page==='aiQuotes'&&!allowed())page='dashboard';oldRender();mount()};
save();
})();
