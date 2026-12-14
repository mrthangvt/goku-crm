/* Goku CRM V3.1 — Ratecard operations in-browser; backend authorization required for production. */
(function(){
'use strict';
const E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=x=>String(x??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/[^a-z0-9]/g,'');
const money=x=>Number(x).toLocaleString('vi-VN')+' đ';
// V5.5: danh sách mẫu báo giá (v31.quoteTemplates) là phần DÙNG CHUNG của khoá v31 (đồng bộ cho mọi người, chỉ Admin / SD / BOD ghi).
// Phải đăng ký trước khi v32/sync.js nạp (sync đọc G.split khi khởi tạo).
try{const GG=window.GOKU,sp=GG&&GG.split;if(sp&&Array.isArray(sp.v31)&&sp.v31.indexOf('quoteTemplates')<0)sp.v31.push('quoteTemplates');
 // boot.js đã ghép tuỳ chọn cá nhân trước khi trường này được đăng ký → lấy lại đúng bản của máy chủ
 const sv=GG&&GG.mode==='server'&&GG.serverData&&GG.serverData.v31;if(sv&&typeof sv==='object'&&state.v31&&typeof state.v31==='object'){if(sv.quoteTemplates!==undefined)state.v31.quoteTemplates=sv.quoteTemplates;else delete state.v31.quoteTemplates;}}catch(e){}
const base=window.GOKU_V28_CATALOG;
if(!Array.isArray(base))return;
const defaults=['Ảnh','Phim','Tour 360','3D','UE'];
state.v31 ||= {groups:[...defaults],overrides:{},deletedCodes:{},ratePage:1,term:'',filterGroup:'Tất cả dịch vụ',filterPrice:'Tất cả giá',filterSource:'Tất cả nguồn'};
const U=state.v31;
U.groups||=[...defaults];U.overrides||={};U.deletedCodes||={};
state.v26 ||= {ratesExtra:[],draft:[],groups:['Ảnh','Phim']};state.v26.ratesExtra ||= [];
for(const g of defaults)if(!U.groups.includes(g))U.groups.push(g);
const extra=()=>state.v26.ratesExtra;
for(let i=base.length-1;i>=0;i--){const x=base[i];if(U.deletedCodes[x.code])base.splice(i,1);else if(U.overrides[x.code])Object.assign(x,U.overrides[x.code]);}
const all=()=>[...base,...extra()];
const byKey=key=>all().find(x=>x.code===key);
const canManage=()=>['admin','bod','sales_director'].includes(state.v2Role);
const canView=()=>typeof window.v27HasAccess==='function'?window.v27HasAccess():state.v2Role==='admin';
const gate=()=>{if(!canManage()){notice('Chỉ Admin hoặc Trưởng phòng Kinh doanh được sửa Ratecard trong CRM');return false;}return true;};
function persist(x){
 if(x.code.startsWith('V31-')||extra().includes(x))return;
 U.overrides[x.code]={sourceCode:x.sourceCode,name:x.name,group:x.group,unit:x.unit,description:x.description,price:x.price,vat:x.vat,taxReview:!!x.taxReview,sourceNote:x.sourceNote||''};
}
let selected=new Set(),viewCodes=[],staged=[],previewWarnings=[];
const nGroup=()=>[...new Set([...U.groups,...all().map(x=>x.group).filter(Boolean)])];
const sourceName=x=>x.sourceSheet||x.source||'Nhập thủ công';
function filtered(){const t=norm(U.term||'');return all().filter(x=>(U.filterGroup==='Tất cả dịch vụ'||x.group===U.filterGroup)&&(U.filterPrice==='Tất cả giá'||(U.filterPrice==='Có đơn giá'?x.price!==null&&x.price!==undefined&&x.price!==''&&Number.isFinite(+x.price):x.price===null||x.price===undefined||x.price===''))&&(U.filterSource==='Tất cả nguồn'||sourceName(x)===U.filterSource)&&(!t||norm([x.code,x.sourceCode,x.name,x.description,x.group,x.unit,sourceName(x)].join(' ')).includes(t)))}
function filterPick(kind){const arr=kind==='group'?['Tất cả dịch vụ',...nGroup()]:kind==='price'?['Tất cả giá','Có đơn giá','Chờ giá']:['Tất cả nguồn',...[...new Set(all().map(sourceName))]];let active=kind==='group'?U.filterGroup:kind==='price'?U.filterPrice:U.filterSource;return arr.map(x=>`<option value="${E(x)}" ${active===x?'selected':''}>${E(x)}</option>`).join('');}
function managerHTML(){
 const arr=filtered(),max=Math.max(1,Math.ceil(arr.length/20));U.ratePage=Math.min(Math.max(1,U.ratePage||1),max);const page=arr.slice((U.ratePage-1)*20,U.ratePage*20);viewCodes=page.map(x=>x.code);
 const good=all().filter(x=>x.price!==null&&x.price!==undefined&&x.price!==''&&Number.isFinite(+x.price)).length;
 let counts={};all().forEach(x=>counts[x.group]=(counts[x.group]||0)+1);
 const checkedAll=page.length>0&&page.every(x=>selected.has(x.code));
 return `<div class="v28-brief v31-rate"><div class="v26-hero v28-hero"><div><h1>AI Báo giá · Goku CRM</h1><p>Quản lý danh mục · Đơn giá · Thuế suất từng dịch vụ</p></div><span class="v26-pill">GOKU · RATECARD</span></div>
 <div class="v28-tabs">${[['quote','✨ Tạo báo giá'],['rate','📑 Quản lý Ratecard'],['templates','📊 Mẫu Excel'],['providers','🔌 Kết nối AI']].map(([id,name])=>`<button class="${state.v28.tab===id?'active':''}" onclick="v28Tab('${id}')">${name}</button>`).join('')}</div>
 <div class="v28-card"><div class="v31-top"><div><h2>Kho đơn giá & nhóm dịch vụ</h2><p>Thêm, chỉnh sửa, nhập Excel, chọn xóa hàng loạt. Các giá chưa chuẩn hóa được giữ trống để Sales hoàn thiện sau.</p></div><div class="v31-actions">${canManage()?`<button class="v31-btn primary" onclick="v31Edit('')">＋ Thêm hạng mục</button><button class="v31-btn" onclick="v31OpenImport()">⬆ Nhập Excel</button>`:''}<button class="v31-btn" onclick="v31ExportCSV()">⬇ Sao lưu CSV</button><button class="v31-btn" onclick="v31Template()">⇩ File Excel mẫu</button></div></div>
 <div class="v31-stats"><div class="v31-stat"><span>TỔNG HẠNG MỤC</span><b>${all().length}</b></div><div class="v31-stat"><span>ĐÃ CÓ ĐƠN GIÁ</span><b>${good}</b></div><div class="v31-stat"><span>CHỜ BỔ SUNG GIÁ</span><b>${all().length-good}</b></div><div class="v31-stat"><span>NHÓM DỊCH VỤ</span><b>${nGroup().length}</b></div></div>
 <div class="v31-flex"><button class="v31-groupchip ${U.filterGroup==='Tất cả dịch vụ'?'active':''}" onclick="v31Filter('filterGroup','Tất cả dịch vụ')">Tất cả <small>${all().length}</small></button>${nGroup().map(g=>`<button class="v31-groupchip ${U.filterGroup===g?'active':''}" data-group="${E(g)}" onclick="v31Filter('filterGroup',this.dataset.group)">${E(g)} <small>${counts[g]||0}</small></button>`).join('')}</div>
 ${canManage()?`<div class="v31-groupcreate"><input id="v31_newgroup" placeholder="Tên nhóm dịch vụ mới" aria-label="Tên nhóm mới" maxlength="70"><button class="v31-btn" onclick="v31AddGroup()">＋ Tạo nhóm</button>${U.filterGroup!=='Tất cả dịch vụ'&&!defaults.includes(U.filterGroup)?`<button class="v31-btn" onclick="v31RenameGroup()">Đổi tên nhóm</button><button class="v31-btn warn" onclick="v31DeleteGroup()">Xóa nhóm rỗng</button>`:''}</div>`:''}
 <div class="v31-separator"></div>
 <div class="v31-filters"><input id="v31_search" placeholder="Tìm mã hạng mục, nhóm, tên, mô tả..." value="${E(U.term||'')}" oninput="v31Filter('term',this.value)" aria-label="Tìm Ratecard"><select onchange="v31Filter('filterGroup',this.value)" aria-label="Lọc nhóm dịch vụ">${filterPick('group')}</select><select onchange="v31Filter('filterPrice',this.value)" aria-label="Lọc đơn giá">${filterPick('price')}</select><select onchange="v31Filter('filterSource',this.value)" aria-label="Lọc nguồn">${filterPick('source')}</select></div>
 <div class="v31-flex" style="justify-content:space-between"><div><b style="font-size:13px">${arr.length} hạng mục phù hợp</b><span class="v31-muted"> · Dữ liệu Excel gốc và hạng mục nhập mới</span></div>${canManage()?`<div class="v31-mini-actions"><span id="v31-selected-count" class="v31-muted">Đã chọn ${selected.size}</span><button class="v31-btn warn" id="v31-delete-many" onclick="v31DeleteSelected()" ${selected.size?'':'disabled'}>Xóa đã chọn</button><button class="v31-btn" onclick="v31ClearSelection()">Bỏ chọn</button></div>`:''}</div>
 <div class="v31-tablewrap"><table class="v31-table"><thead><tr>${canManage()?`<th><input type="checkbox" title="Chọn các dòng ở trang này" ${checkedAll?'checked':''} onchange="v31SelectAll(this.checked)"></th>`:''}<th>Mã / nguồn</th><th>Nhóm</th><th>Tên hạng mục & mô tả</th><th>ĐVT</th><th>Đơn giá trước VAT</th><th>VAT</th><th>Thao tác</th></tr></thead><tbody>${page.map(x=>`<tr>${canManage()?`<td><input type="checkbox" ${selected.has(x.code)?'checked':''} data-key="${E(x.code)}" onchange="v31Select(this.dataset.key,this.checked)"></td>`:''}<td><div class="v31-codes">${E(x.sourceCode||x.code)}</div><small>${E(sourceName(x))}${x.sourceRow?' · dòng '+E(x.sourceRow):''}</small></td><td><span class="v31-badge">${E(x.group)}</span></td><td><strong>${E(x.name)}</strong><small>${E((x.description||'').slice(0,190))}</small></td><td>${E(x.unit||'Gói')}</td><td>${x.price===null||x.price===undefined||x.price===''?'<span class="v31-badge wait">Chờ giá</span>':`<strong>${money(x.price)}</strong>`}</td><td>${E(x.vat??'—')}${x.taxReview?' <small class="v31-err">Cần xác nhận thuế</small>':''}</td><td><div class="v31-mini-actions"><button class="v31-btn" data-key="${E(x.code)}" onclick="v28Add(this.dataset.key)">＋ Quote</button>${canManage()?`<button class="v31-btn" data-key="${E(x.code)}" onclick="v31Edit(this.dataset.key)">Sửa</button><button class="v31-btn warn" data-key="${E(x.code)}" onclick="v31DeleteOne(this.dataset.key)">Xóa</button>`:''}</div></td></tr>`).join('')||`<tr><td colspan="8" style="padding:28px;text-align:center" class="v31-muted">Không tìm thấy hạng mục phù hợp.</td></tr>`}</tbody></table></div>
 <div class="v31-pager"><span class="v31-muted">Trang ${U.ratePage} / ${max}</span><div class="v31-mini-actions"><button ${U.ratePage<=1?'disabled':''} onclick="v31GoPage(${U.ratePage-1})">← Trước</button><button ${U.ratePage>=max?'disabled':''} onclick="v31GoPage(${U.ratePage+1})">Tiếp →</button></div></div>
 <div class="v31-note"><strong>Lưu ý:</strong> Các thay đổi Ratecard được áp dụng khi tạo báo giá mới. Giá, VAT là tham chiếu; Sales vẫn phải kiểm tra trước khi gửi khách. Khi xóa Ratecard, các báo giá nháp đã thêm trước đó không bị thay đổi. Dữ liệu V3.1 chưa đồng bộ giữa các nhân viên.</div>
 </div></div>`;
}
const origPage=window.v28Page;
window.v28Page=function(){
 if(state.v28?.tab==='rate')return managerHTML();
 let html=origPage();
 if(state.v28?.tab==='quote'){
  const groupsHtml=`<div class="v28-form-group">${nGroup().map(g=>`<label class="v28-service-toggle"><input type="checkbox" value="${E(g)}" ${state.v26.groups.includes(g)?'checked':''} onchange="v31ToggleGroup(this.value,this.checked)">${E(g)}</label>`).join('')}</div>`;
  html=html.replace(/<div class="v28-form-group">[\s\S]*?<\/div>/,groupsHtml);
  html=html.replace('Xem 214 hạng mục →','Mở danh mục Ratecard →');
  html=html.replace('Ratecard đầy đủ 4 sheet','Ratecard đã cập nhật');
  html=html.replace('Goku V2.8','Goku V3.1');
 }
 return html;
};
window.v31ToggleGroup=function(group,checked){if(!canView())return;let chosen=new Set(state.v26.groups||[]);checked?chosen.add(group):chosen.delete(group);state.v26.groups=[...chosen];save();render();};
window.v31Filter=function(k,value){if(!canView())return;U[k]=value;U.ratePage=1;save();render();if(k==='term'){let a=document.getElementById('v31_search');if(a){a.focus();a.setSelectionRange(value.length,value.length)}}};
window.v31GoPage=n=>{U.ratePage=n;save();render()};
window.v31Select=(key,checked)=>{checked?selected.add(key):selected.delete(key);let t=document.getElementById('v31-selected-count');if(t)t.textContent='Đã chọn '+selected.size;let b=document.getElementById('v31-delete-many');if(b)b.disabled=!selected.size;};
window.v31SelectAll=function(checked){viewCodes.forEach(x=>checked?selected.add(x):selected.delete(x));render()};
window.v31ClearSelection=()=>{selected.clear();render()};
window.v31AddGroup=function(){if(!gate())return;const name=document.getElementById('v31_newgroup')?.value.trim();if(!name){notice('Cần nhập tên nhóm dịch vụ');return}if(nGroup().some(x=>norm(x)===norm(name))){notice('Nhóm dịch vụ đã tồn tại');return}U.groups.push(name);U.filterGroup=name;save();render();notice('Đã tạo nhóm '+name)};
window.v31RenameGroup=function(){if(!gate())return;const old=U.filterGroup;if(defaults.includes(old))return;const name=prompt('Đổi tên nhóm dịch vụ',old)?.trim();if(!name||name===old)return;if(nGroup().some(x=>norm(x)===norm(name))){notice('Tên nhóm đã tồn tại');return}U.groups=U.groups.map(g=>g===old?name:g);all().forEach(x=>{if(x.group===old){x.group=name;persist(x)}});state.v26.groups=state.v26.groups.map(g=>g===old?name:g);state.v26.draft.forEach(x=>{if(x.group===old)x.group=name});U.filterGroup=name;save();render();notice('Đã đổi tên nhóm')};
window.v31DeleteGroup=function(){if(!gate())return;const g=U.filterGroup;if(defaults.includes(g))return;if(all().some(x=>x.group===g)){notice('Hãy chuyển hoặc xóa các hạng mục trong nhóm trước');return}if(!confirm('Xóa nhóm rỗng: '+g+'?'))return;U.groups=U.groups.filter(x=>x!==g);state.v26.groups=state.v26.groups.filter(x=>x!==g);U.filterGroup='Tất cả dịch vụ';save();render()};
function removeKey(key){let index=base.findIndex(x=>x.code===key);if(index>=0){base.splice(index,1);U.deletedCodes[key]=true;delete U.overrides[key]}else{index=extra().findIndex(x=>x.code===key);if(index>=0)extra().splice(index,1);}selected.delete(key)}
window.v31DeleteOne=function(key){if(!gate())return;let item=byKey(key);if(!item)return;if(!confirm('Xóa hạng mục "'+item.name+'" khỏi Ratecard?\nBáo giá nháp đã tạo trước đó không bị xóa.'))return;removeKey(key);save();render();notice('Đã xóa hạng mục')};
window.v31DeleteSelected=function(){if(!gate())return;let keys=[...selected].filter(x=>byKey(x));if(!keys.length)return;if(!confirm('Xác nhận XÓA '+keys.length+' hạng mục Ratecard đã chọn? Thao tác áp dụng trên dữ liệu lưu trong trình duyệt.'))return;keys.forEach(removeKey);save();render();notice('Đã xóa '+keys.length+' hạng mục')};
function modal(inner){document.getElementById('v31-modal-wrap')?.remove();document.body.insertAdjacentHTML('beforeend',`<div class="v31-modalwrap" id="v31-modal-wrap" onclick="if(event.target===this)v31CloseModal()"><section class="v31-modal">${inner}</section></div>`)}
window.v31CloseModal=()=>document.getElementById('v31-modal-wrap')?.remove();
window.v31Edit=function(key){if(!gate())return;const x=byKey(key)||{};let editing=!!key;const groupOpts=nGroup().map(g=>`<option value="${E(g)}" ${x.group===g?'selected':''}>${E(g)}</option>`).join('');
 modal(`<div class="v31-top"><div><h2>${editing?'Chỉnh sửa hạng mục':'Thêm hạng mục Ratecard'}</h2><p>${editing?'Giữ nguồn gốc, mã tham chiếu nội bộ và lịch sử báo giá đã lập.':'Giá chưa xác nhận có thể để trống; nhập sau.'}</p></div><button class="v31-btn" onclick="v31CloseModal()">✕ Đóng</button></div><form id="v31-edit-form" onsubmit="event.preventDefault();v31SaveEntry()"><input type="hidden" id="v31_editkey" value="${E(key||'')}"><div class="v31-grid"><label>Nhóm dịch vụ<select id="v31_editgroup" required>${groupOpts}</select></label><label>Mã hạng mục (mã hiển thị)<input id="v31_editcode" maxlength="60" placeholder="ẢNH-001" value="${E(x.sourceCode||'')}"></label><label class="full">Tên hạng mục *<input id="v31_editname" required maxlength="220" value="${E(x.name||'')}" placeholder="Ví dụ: Chụp ảnh kiến trúc"></label><label>Đơn vị tính<input id="v31_editunit" maxlength="40" value="${E(x.unit||'Gói')}"></label><label>Đơn giá trước VAT (VND, có thể trống)<input type="number" id="v31_editprice" step="1" min="0" placeholder="Chờ báo giá" value="${x.price===null||x.price===undefined?'':E(x.price)}"></label><label>Thuế suất tham chiếu<select id="v31_editvat">${['8','10','0','KCT'].map(k=>`<option value="${k}" ${String(x.vat||'8')===k?'selected':''}>${k==='KCT'?'Không chịu thuế':k+'%'}</option>`).join('')}</select></label><label>Nguồn / Ghi chú nội bộ<input id="v31_editnote" maxlength="200" value="${E(x.sourceNote||'')}"></label><label class="full">Mô tả phạm vi công việc, bàn giao<textarea id="v31_editdesc">${E(x.description||'')}</textarea></label></div><div class="v31-note">Thuế suất chưa được xác định từ Ratecard gốc của Goku. Cần rà soát tính chất từng dịch vụ và chứng từ trước khi phát hành báo giá chính thức.</div><div class="v31-actions" style="justify-content:flex-end;margin-top:18px"><button type="button" class="v31-btn" onclick="v31CloseModal()">Hủy</button><button type="submit" class="v31-btn primary">${editing?'Lưu thay đổi':'＋ Thêm vào Ratecard'}</button></div></form>`);
};
window.v31SaveEntry=function(){if(!gate())return;let get=id=>document.getElementById(id)?.value||'',key=get('v31_editkey'),group=get('v31_editgroup'),name=get('v31_editname').trim(),sourceCode=get('v31_editcode').trim(),p=get('v31_editprice');if(!name||!group){notice('Tên hạng mục và nhóm dịch vụ là bắt buộc');return}if(p!==''&&(!Number.isFinite(+p)||+p<0)){notice('Đơn giá không hợp lệ');return}
 let x=key?byKey(key):null;if(key&&!x){notice('Không tìm thấy hạng mục cần sửa');return}
 if(!x){const code='V31-MAN-'+Date.now()+'-'+Math.random().toString(36).slice(2,7).toUpperCase();x={code,sourceCode:sourceCode||code,sourceSheet:'Nhập thủ công',sourceRow:'',source:'Nhập trực tiếp CRM',name:'',group,unit:'',description:'',price:null,vat:'8'};extra().unshift(x)}
 Object.assign(x,{name,group,sourceCode:sourceCode||x.sourceCode||x.code,unit:get('v31_editunit').trim()||'Gói',description:get('v31_editdesc').trim(),price:p===''?null:Math.round(Number(p)),vat:get('v31_editvat'),sourceNote:get('v31_editnote').trim(),taxReview:false});
 persist(x);if(!U.groups.includes(group))U.groups.push(group);save();v31CloseModal();render();notice(key?'Đã lưu thông tin Ratecard':'Đã thêm hạng mục Ratecard')};
function getTemplateB64(){return document.getElementById('v31-xlsx-template')?.textContent.trim()||''}
window.v31Template=function(){let b64=getTemplateB64();if(!b64){notice('Không tìm thấy mẫu Excel');return}let data=atob(b64),bytes=new Uint8Array(data.length);for(let i=0;i<data.length;i++)bytes[i]=data.charCodeAt(i);download(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'Goku_CRM_V3.1_Mau_Nhap_Ratecard.xlsx')};
function download(blob,name){let url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000)}
function csvSafe(v){let s=String(v??'');if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
window.v31ExportCSV=function(){const fields=['Nhóm dịch vụ','Mã hạng mục','Tên hạng mục','Mô tả / Bàn giao','Đơn vị tính','Đơn giá trước VAT','VAT','Nguồn / Ghi chú'];let rows=[fields,...all().map(x=>[x.group,x.sourceCode||x.code,x.name,x.description,x.unit,x.price===null?'':x.price,x.vat,x.sourceNote||sourceName(x)])];download(new Blob(['\ufeff'+rows.map(row=>row.map(csvSafe).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'Goku_CRM_Ratecard_sao_luu_V3.1.csv')};

// XLSX reader: minimal browser-side OOXML parser. Does not transmit the user's workbook.
async function readZipWorkbook(file){
 const bytes=new Uint8Array(await file.arrayBuffer()),view=new DataView(bytes.buffer);const u16=o=>view.getUint16(o,true),u32=o=>view.getUint32(o,true);
 let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65558);i--){if(u32(i)===0x06054b50){end=i;break}}if(end<0)throw Error('File không phải định dạng Excel .xlsx hợp lệ');
 let off=u32(end+16),count=u16(end+10),files=new Map(),dec=new TextDecoder();
 for(let n=0;n<count;n++){if(u32(off)!==0x02014b50)throw Error('Lỗi cấu trúc file XLSX');const method=u16(off+10),comp=u32(off+20),nameLen=u16(off+28),ex=u16(off+30),comment=u16(off+32),loc=u32(off+42),name=dec.decode(bytes.subarray(off+46,off+46+nameLen));
  if(name==='xl/sharedStrings.xml'||/^xl\/worksheets\/sheet\d+\.xml$/.test(name)){
   const start=loc+30+u16(loc+26)+u16(loc+28),payload=bytes.slice(start,start+comp);
   let raw;if(method===0)raw=payload;else if(method===8){if(!('DecompressionStream' in window))throw Error('Trình duyệt chưa hỗ trợ giải nén XLSX. Hãy mở bằng Chrome/Safari mới hoặc lưu thành CSV.');const rs=new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate-raw'));raw=new Uint8Array(await new Response(rs).arrayBuffer());}else throw Error('Kiểu nén Excel chưa được hỗ trợ');
   files.set(name,dec.decode(raw));
  } off+=46+nameLen+ex+comment;
 }
 let shared=[];const parser=new DOMParser();const parse=x=>{let d=parser.parseFromString(x,'application/xml');if(d.querySelector('parsererror'))throw Error('Dữ liệu XML Excel không hợp lệ');return d};
 const nodes=(e,name)=>Array.from(e.getElementsByTagNameNS('*',name));
 if(files.has('xl/sharedStrings.xml')){let d=parse(files.get('xl/sharedStrings.xml'));shared=nodes(d,'si').map(si=>nodes(si,'t').map(t=>t.textContent).join(''))}
 const toIndex=x=>{let a=0;for(let c of x)a=a*26+(c.charCodeAt(0)-64);return a-1};let sheets=[];
 for(let [path,xml]of files){if(!path.startsWith('xl/worksheets/'))continue;let d=parse(xml),rows=[];
 for(const row of nodes(d,'row')){let arr=[];for(let cell of nodes(row,'c')){let rc=cell.getAttribute('r')||'',letters=(rc.match(/^[A-Z]+/)||[])[0];if(!letters)continue;let i=toIndex(letters);if(i>=25)continue;const typ=cell.getAttribute('t');let v=nodes(cell,'v')[0]?.textContent??'';if(typ==='s')v=shared[+v]??'';else if(typ==='inlineStr')v=nodes(cell,'t').map(x=>x.textContent).join('');else if(v!==''&&typ!=='str'&&typ!=='e'&&Number.isFinite(+v))v=+v;arr[i]=v;}if(arr.some(x=>String(x??'').trim()))rows.push(arr);if(rows.length>=5000)break;}
 sheets.push({name:path.split('/').pop().replace('.xml',''),rows});
 }
 return sheets.sort((a,b)=>Number(a.name.replace(/\D/g,''))-Number(b.name.replace(/\D/g,'')));
}
function parseCSV(s){s=s.replace(/^\ufeff/,'');let first=s.split(/\r?\n/)[0]||'';let sep=(first.match(/\t/g)||[]).length>1?'\t':(first.match(/;/g)||[]).length>(first.match(/,/g)||[]).length?';':',';let rows=[],current=[],value='',quote=false;for(let i=0;i<s.length;i++){let c=s[i];if(c==='"'){if(quote&&s[i+1]==='"'){value+='"';i++}else quote=!quote;}else if(!quote&&(c===sep||c==='\n'||c==='\r')){current.push(value);value='';if(c!==sep){if(current.some(x=>x.trim()))rows.push(current);current=[];if(c==='\r'&&s[i+1]==='\n')i++;}}else value+=c}current.push(value);if(current.some(x=>x.trim()))rows.push(current);return [{name:'CSV',rows}];}
function headerKey(x){x=norm(x);if(['nhomdichvu','nhom','group','dichvu','phanloai'].includes(x))return 'group';if(['mahangmuc','madichvu','masanpham','code','sku','ma','matam'].includes(x))return 'sourceCode';if(['tenhangmuc','tendichvu','ten','hangmuc','noidung','name','tendau muc'.replace(/\s/g,'')].includes(x))return 'name';if(['mota','chitiet','chitietcongviec','noidungbangiao','phamvi','description','motabangiao','noidungdichvu'].includes(x))return 'description';if(['donvitinh','dvt','unit','donvi'].includes(x))return 'unit';if(['dongia','dongiatruocvat','giaban','giathamchieu','price','dongiavnd','dongiatruocthue'].includes(x))return 'price';if(['vat','thuesuat','thuegtgt','vatpct','vatphantram'].includes(x))return 'vat';if(['nguonghichu','nguong','ghichu','note','nguon'].includes(x))return 'sourceNote';return null}
function parsePrice(p){if(typeof p==='number')return Number.isFinite(p)&&p>=0?Math.round(p):null;let v=String(p??'').trim();if(!v||/lien he|chua co gia|chua bao gia|contact|thoa thuan|tbd/i.test(v.normalize('NFD').replace(/[\u0300-\u036f]/g,'')))return null;v=v.replace(/[^\d,.-]/g,'');if(!v)return null;if(v.includes(',')&&v.includes('.'))v=v.replace(/[.,](?=\d{3}(\D|$))/g,'').replace(',','.');else if(/^[\d]{1,3}(\.\d{3})+$/.test(v)||/^[\d]{1,3}(,\d{3})+$/.test(v))v=v.replace(/[.,]/g,'');else v=v.replace(',','.');let n=Number(v);return Number.isFinite(n)&&n>=0?Math.round(n):null}
function vatNorm(x){let v=String(x??'').trim().toUpperCase().replace(/[%\s]/g,'');if(['KCT','KHONGCHIU THUE','KHÔNGCHỊUTHUẾ','NON-TAXABLE'].includes(v))return 'KCT';if(['8','10','0'].includes(v))return v;return null}
function dedupStatus(row){if(!row.name)return {status:'skip',reason:'Thiếu tên hạng mục'};const c=all().filter(x=>norm(x.group)===norm(row.group)&&norm(x.sourceCode||x.code)===norm(row.sourceCode)&&row.sourceCode);
 if(c.length===1)return {status:'update',key:c[0].code,reason:'Cập nhật 1 mã tương ứng'};
 if(c.length>1)return {status:'skip',reason:'Mã trùng nhiều dòng: cần kiểm tra thủ công'};
 return {status:'new',reason:'Tạo mới'};
}
function stageSheets(sheets){let stagedRows=[],warnings=[];
 for(const sheet of sheets){let headers=null,start=-1;
 for(let r=0;r<Math.min(30,sheet.rows.length);r++){let map={};sheet.rows[r].forEach((cell,i)=>{let key=headerKey(cell);if(key&&!(key in map))map[key]=i});if('name' in map&&('price' in map||'group' in map)&&Object.keys(map).length>=4){headers=map;start=r+1;break;}}
 if(!headers){warnings.push('Bỏ qua '+sheet.name+': chưa tìm thấy hàng tiêu đề theo mẫu V3.1.');continue}
 for(let r=start;r<sheet.rows.length;r++){let row=sheet.rows[r];let get=k=>headers[k]===undefined?'':(row[headers[k]]??'');let name=String(get('name')).trim();if(!name)continue;
  let group=String(get('group')).trim()||'Khác',sourceCode=String(get('sourceCode')).trim(),vat=vatNorm(get('vat'));let taxReview=!vat;
  if(taxReview){vat=group==='UE'?'KCT':'8';warnings.push('Sheet '+sheet.name+', dòng '+(r+1)+': thiếu VAT. Đánh dấu cần kiểm tra thuế suất.');}
  let obj={name,group,sourceCode,description:String(get('description')).trim(),unit:String(get('unit')).trim()||'Gói',price:parsePrice(get('price')),vat,taxReview,sourceNote:String(get('sourceNote')).trim(),sourceSheet:'Nhập Excel · '+sheet.name,sourceRow:r+1};let s=dedupStatus(obj);stagedRows.push({...obj,...s});
  if(stagedRows.length>=4000){warnings.push('Chỉ xem trước tối đa 4.000 hạng mục/lần');break}
 } if(stagedRows.length>=4000)break;
 }
 return {stagedRows,warnings};
}
window.v31OpenImport=function(){if(!gate())return;staged=[];previewWarnings=[];
 modal(`<div class="v31-top"><div><h2>Nhập Ratecard hàng loạt từ Excel</h2><p>Nhập .xlsx hoặc .csv, xem trước và kiểm tra trùng mã trước khi lưu. Dữ liệu được đọc ngay trong trình duyệt.</p></div><button class="v31-btn" onclick="v31CloseModal()">✕ Đóng</button></div><div class="v31-uploader"><div class="v31-flex"><button class="v31-btn" onclick="v31Template()">⬇ Tải Excel mẫu V3.1</button><span class="v31-muted">Chấp nhận .xlsx / .csv · Tối đa 15 MB</span></div><input style="margin-top:13px" type="file" id="v31_import_file" accept=".xlsx,.csv" onchange="v31ReadImport(this.files?.[0])"></div><div class="v31-note">Nếu trùng đúng một hạng mục cùng nhóm và mã hiển thị, bản nhập sẽ <b>cập nhật</b> hạng mục đó. Nếu mã trùng nhiều dòng, CRM sẽ bỏ qua để tránh ghi nhầm. Các dòng thiếu giá vẫn được nhập. VAT thiếu sẽ đánh dấu yêu cầu kiểm tra lại.</div><div id="v31-import-results" class="v31-import-summary">Chưa chọn tệp. Hãy tải mẫu để dùng đúng tên cột.</div><div class="v31-actions" style="justify-content:flex-end;margin-top:15px"><button class="v31-btn" onclick="v31CloseModal()">Hủy</button><button class="v31-btn primary" id="v31-import-confirm" disabled onclick="v31CommitImport()">Xác nhận nhập Ratecard</button></div>`);
};
window.v31ReadImport=async function(file){if(!gate()||!file)return;let output=document.getElementById('v31-import-results');if(!output)return;output.textContent='Đang đọc và kiểm tra Excel...';let ext=file.name.split('.').pop().toLowerCase();if(file.size>15*1024*1024){output.innerHTML='<span class="v31-err">File lớn hơn 15 MB. Hãy chia thành các file nhỏ.</span>';return}
 try{let sheets=ext==='csv'?parseCSV(await file.text()):ext==='xlsx'?await readZipWorkbook(file):null;if(!sheets)throw Error('Chỉ hỗ trợ Excel .xlsx và CSV');const result=stageSheets(sheets);staged=result.stagedRows;previewWarnings=result.warnings;let newN=staged.filter(x=>x.status==='new').length,updateN=staged.filter(x=>x.status==='update').length,skipN=staged.filter(x=>x.status==='skip').length;
 output.innerHTML=`<div style="margin-bottom:10px"><b>${E(file.name)}</b> · ${staged.length} dòng nhận diện</div><div class="v31-flex"><span class="v31-badge">${newN} thêm mới</span><span class="v31-badge">${updateN} cập nhật</span><span class="v31-badge wait">${skipN} cần kiểm tra</span></div>${previewWarnings.length?`<div class="v31-err">${E(previewWarnings.slice(0,3).join(' · '))}${previewWarnings.length>3?' · …':''}</div>`:''}<div class="v31-import-preview"><table><thead><tr><th>Nhóm / Mã</th><th>Hạng mục</th><th>Đơn giá</th><th>VAT</th><th>Xử lý</th></tr></thead><tbody>${staged.slice(0,80).map(x=>`<tr><td>${E(x.group)}<br><small>${E(x.sourceCode||'Chưa có mã')}</small></td><td>${E(x.name)}</td><td>${x.price===null?'Chờ giá':money(x.price)}</td><td>${E(x.vat)}${x.taxReview?' ⚠':''}</td><td><span class="${x.status==='skip'?'v31-err':'v31-muted'}">${E(x.reason)}</span></td></tr>`).join('')}</tbody></table></div>${staged.length>80?'<p class="v31-muted">Hiển thị 80 dòng đầu, toàn bộ bản ghi hợp lệ sẽ được xử lý khi xác nhận.</p>':''}`;
 let btn=document.getElementById('v31-import-confirm');if(btn)btn.disabled=(newN+updateN===0);
 }catch(err){staged=[];output.innerHTML='<span class="v31-err">'+E(err.message||err)+'</span>';notice('Không thể đọc file. Hãy dùng mẫu Excel V3.1 hoặc CSV.');}
};
window.v31CommitImport=function(){if(!gate()||!staged.length)return;let created=0,updated=0,skipped=0;
 for(let it of staged){if(it.status==='skip'){skipped++;continue}let x=it.status==='update'?byKey(it.key):null;if(it.status==='update'&&!x){skipped++;continue}
 if(!x){let code='V31-XLS-'+Date.now()+'-'+created+'-'+Math.random().toString(36).slice(2,6);x={code,sourceCode:it.sourceCode||('MOI-'+code),sourceSheet:'Nhập Excel',sourceRow:it.sourceRow,sourceNote:'',price:null};extra().push(x);created++}else updated++;
 Object.assign(x,{name:it.name,group:it.group,sourceCode:it.sourceCode||x.sourceCode||x.code,description:it.description,unit:it.unit,price:it.price,vat:it.vat,taxReview:it.taxReview,sourceNote:it.sourceNote||x.sourceNote||''});
 if(!U.groups.includes(it.group))U.groups.push(it.group);persist(x);
 }
 staged=[];previewWarnings=[];save();v31CloseModal();U.term='';U.filterGroup='Tất cả dịch vụ';U.ratePage=1;render();notice('Đã nhập '+created+' hạng mục mới, cập nhật '+updated+', bỏ qua '+skipped+'.');};
// V3.4 uses a single canonical brief-to-Ratecard pipeline in quote-advisor.js.
})();
