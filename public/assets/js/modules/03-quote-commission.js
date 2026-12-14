// Goku CRM V2.2 — additive prototype features; persistent browser-only data.
(function(){
 const V22_SERVICE_OPTIONS=['Chụp ảnh','Quay phim','Tour 360','Lập trình Tour 360','Dựng 3D','UE Interactive','VR Tour','Website','Timelapse','Flycam','Thiết kế','Khác'];
 const v23VatDefault = s => /UE|Lập trình Tour 360/i.test(s||'')?'KCT':'8';
 const v23ItemVat = s => s?.vat==='KCT'?0:(Number(s?.vat)||0)*(Number(s?.amount)||0)/100;
 const v23SumVat = items=>(items||[]).reduce((a,s)=>a+v23ItemVat(s),0);
 const v23FormatVat = s => s==='KCT'?'KCT':s+'%';
 const V22_STAGES=['Brief','Báo giá','Chờ chốt','Chốt','Hoàn thành','Pending','Thất bại'];
 const V22_METRICS={projects:'Số cơ hội',quotes:'Số báo giá',quotedValue:'Tổng tiền báo giá',won:'Dự án đã chốt',wonValue:'Doanh số đã chốt (trước VAT, sau giảm/hoàn)',salesCommission:'Hoa hồng Sales',mktCommission:'Hoa hồng Marketing',budget:'Quỹ hoa hồng'};
 const V22_FIELDS={sales:'Sales',brand:'Thương hiệu',service:'Dịch vụ',year:'Năm',status:'Trạng thái',origin:'Nguồn phát sinh'};
 const V22_DEFAULT=['quotes','quotedValue','won','wonValue'];
 const wonStates=['Chốt','Hoàn thành'];
 const asNumber = x => {const n=Number(String(x??0).replace(/[^\d-]/g,''));return Number.isFinite(n)?n:0};
 const vn = x => (Number(x)||0).toLocaleString('vi-VN');
 const amount = x=> money(Math.round(Number(x)||0));
 const stamp = ()=>new Date().toLocaleString('vi-VN');
 const field=(label,ctrl)=>`<div class="v22-formRow"><label>${label}</label>${ctrl}</div>`;
 const inp=(id,v,placeholder='',on='')=>`<input id="${id}" class="field v18field" value="${esc(v??'')}" placeholder="${esc(placeholder)}" ${on}>`;
 const sell=(id,options,v,on='')=>`<select id="${id}" class="field v22-select" ${on}>${options.map(a=>`<option value="${esc(a)}" ${String(a)===String(v)?'selected':''}>${esc(a||'— Chưa chọn —')}</option>`).join('')}</select>`;
 const v22Ensure = d => {
   if(!d)return;
   d.brand ||= 'Goku';d.notes ||= [];d.history ||= [];d.quote ||= d.quoteId||'CHƯA CÓ MÃ';d.year ||= (d.created||'2026').slice(0,4)||'2026';d.service ||= 'Chụp ảnh';
   d.serviceItems ||= [{id:1,service:V22_SERVICE_OPTIONS.includes(d.service)?d.service:(d.service==='Ảnh'?'Chụp ảnh':d.service==='Phim'?'Quay phim':V22_SERVICE_OPTIONS[0]),amount:Number(d.price)||0}];
   d.serviceItems.forEach((a,i)=>{a.id ||=i+1;a.amount=Number(a.amount)||0;a.service ||= 'Chụp ảnh';if(a.vat===undefined||a.vat===null||a.vat==='')a.vat=v23VatDefault(a.service);});
   d.discount=Math.max(0,Number(d.discount)||0);d.refund=Math.max(0,Number(d.refund)||0);
   // V5.1: % hoa hồng bị máy chủ ẩn với Admin → chỉ chuẩn hoá khi có trường (không tự thêm 0 rồi gửi lại máy chủ)
   if('commissionRate' in d)d.commissionRate=Math.max(0,Math.min(100,Number(d.commissionRate)||0));if('marketingShare' in d)d.marketingShare=Math.max(0,Math.min(100,Number(d.marketingShare)||0));
   d.origin ||= d.leadId?'Marketing':'Sales / Quan hệ';d.customAttributes ||= {};
   if(!('quoteIssued' in d))d.quoteIssued=Boolean(d.quotationDoc)||(V22_STAGES.indexOf(d.status)>=1 && V22_STAGES.indexOf(d.status)<=4);
   d.service=d.serviceItems.map(s=>s.service).filter(Boolean).join(', ');
 };
 state.v22Dashboard ||= {};
 state.v22ReportView ||= 'custom';
 state.deals.forEach(v22Ensure);
 save();
 // V5.1: + phát sinh nghiệm thu thực tế (máy chủ cộng / trừ từ hợp đồng vào acceptanceAdjust)
 function valueNet(d){return Math.max(0,(Number(d.price)||0)+(Number(d.acceptanceAdjust)||0)-(Number(d.discount)||0)-(Number(d.refund)||0));}
 function pool(d){return valueNet(d)*(Number(d.commissionRate)||0)/100;}
 function marketingPct(d){return d.origin==='Marketing'?(Number(d.marketingShare)||0):0;}
 function salesCom(d){return pool(d)*(1-marketingPct(d)/100);}
 function mktCom(d){return pool(d)*marketingPct(d)/100;}
 function quoteCounted(d){return Boolean(d.quoteIssued||d.quotationDoc)||(V22_STAGES.indexOf(d.status)>=1&&V22_STAGES.indexOf(d.status)<=4);}
 function fullyWon(d){return wonStates.includes(d.status);}
 function allocationSum(d){return (d.serviceItems||[]).reduce((sum,s)=>sum+(Number(s.amount)||0),0);}
 function serviceText(d){return [...new Set((d.serviceItems||[]).map(s=>s.service))].join(', ')||d.service||'Chưa chọn';}
 function leadName(d){return state.leads.find(l=>String(l.id)===String(d.leadId))?.name||'Không liên kết';}
 function originText(d){return d.origin==='Marketing'?'Marketing':'Sales / Quan hệ';}
 const v22Current = d => `<div class="v22-statebox"><div class="v22-stateinline"><span class="label">Trạng thái hiện tại:</span><span class="v22-currenttag ${'v21-s-'+({Brief:'brief','Báo giá':'bao','Chờ chốt':'cho',Chốt:'chot','Hoàn thành':'hoanthanh',Pending:'pending','Thất bại':'fail'}[d.status]||'pending')}">${esc(d.status)}</span></div><span class="v22-muted">Mã ${esc(d.quote)}</span></div>`;
 const docLinks = d => [['Brief dự án','brief'],['Báo giá / liên kết','quotationDoc']].map(([name,key])=>`<div class="docrow"><div><strong>${esc(name)}</strong><span class="legend">${esc(d[key]||'Chưa cập nhật')}</span></div>${/^https?:\/\//i.test(d[key]||'')?`<a class="ghost" href="${esc(d[key])}" target="_blank" rel="noopener noreferrer">Mở ↗</a>`:''}</div>`).join('');
 function v22ServiceRow(s,index){return `<div class="v22-serviceRow v23-serviceRow" data-v22-row="${index}">
   ${sell('v22_svc_'+index,V22_SERVICE_OPTIONS,s.service,'onchange="v23ServiceChanged(this)"')}
   <input id="v22_amt_${index}" inputmode="numeric" class="field" value="${vn(s.amount)}" aria-label="Giá trị dịch vụ" oninput="v22MoneyInput(this);v22UpdateLive()" >
   ${sell('v23_vat_'+index,['8','10','0','KCT'],s.vat??v23VatDefault(s.service),'onchange="v22UpdateLive()"').replace(/>(8|10|0)<\/option>/g,'>$1%</option>')}
   <strong class="v23-rowVat" title="Tiền VAT của hạng mục" data-label="Tiền VAT">${amount(v23ItemVat(s))}</strong>
   <button type="button" class="v22-remove" onclick="v22RemoveService(${index})" title="Xóa dịch vụ" aria-label="Xóa dịch vụ"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/></svg></button>
 </div>`;}
 function v22ServiceControls(d){return `<div class="v22-section"><h3>Phân bổ giá trị và VAT theo dịch vụ</h3><p>Mỗi dịch vụ có mức VAT riêng. Tổng phân bổ trước VAT phải bằng giá trị Quote; tổng thuế được cộng theo từng dòng.</p>
 <div class="v23-service-head"><span>Dịch vụ</span><span>Giá trị trước VAT</span><span>Thuế suất</span><span>Tiền VAT</span><span></span></div>
 <div class="v22-serviceList" id="v22-serviceList">${d.serviceItems.map((s,i)=>v22ServiceRow(s,i)).join('')}</div>
 <div class="v22-service-footer"><button class="ghost" type="button" onclick="v22AddService()">＋ Thêm dịch vụ</button><strong id="v22-alloc-total">Tổng phân bổ: ${amount(allocationSum(d))}</strong></div>
 <div id="v22-alloc-info" class="${allocationSum(d)===Number(d.price)?'v22-ok':'v22-error'}">${allocationSum(d)===Number(d.price)?'✓ Đã cân đối giá trị dịch vụ.':`Chênh lệch: ${amount(allocationSum(d)-Number(d.price))}. Hãy kiểm tra lại trước khi Chốt.`}</div>
 <p class="v23-tax-note">Chụp ảnh/quay phim mặc định 8%; UE và Lập trình Tour 360 tham chiếu KCT. Người lập Quote cần kiểm tra tính chất dịch vụ và chính sách thuế áp dụng. Các khoản giảm giá làm thay đổi giá tính thuế phải được cập nhật vào giá trị hạng mục trước khi xuất hóa đơn.</p></div>`;}
 function v22CommissionControls(d){
  const admin=state.v2Role==='admin',salesView=admin||state.v2Role==='sales'||state.v2Role==='sales_director'||state.v2Role==='bod',mktView=admin||state.v2Role==='bod'||state.v2Role==='mkt_lead'||state.v2Role==='mkt_staff';
  const salesRate=(Number(d.commissionRate)||0)*(100-marketingPct(d))/100;
  const mktRate=(Number(d.commissionRate)||0)*marketingPct(d)/100;
  return `<div class="v22-section"><h3>Nguồn Lead và chính sách hoa hồng</h3><p>Chính sách được thiết lập theo từng Quote. Dữ liệu nhạy cảm chỉ hiển thị theo vai trò mô phỏng; việc bảo mật thật cần API máy chủ.</p>
  <div class="inlineForm">
  ${field('Nguồn phát sinh',sell('v22_origin',['Sales / Quan hệ','Marketing'],d.origin,admin?'onchange="v22OriginChange()"':'disabled'))}
  ${field('Lead Marketing liên kết',sell('v22_leadid',['',...state.leads.map(x=>String(x.id))],String(d.leadId||''),admin?'onchange="v22UpdateLive()"':'disabled').replace(/<option value="(\d+)"[^>]*>\d+<\/option>/g,m=>m.replace(/>\d+<\/option>/,'>'+esc(state.leads.find(l=>m.includes('value="'+l.id+'"'))?.name||'Lead')+'</option>')))}
  ${field('Giảm giá / chương trình (VND)',inp('v22_discount',vn(d.discount),'0',`inputmode="numeric" ${admin?'oninput="v22MoneyInput(this);v22UpdateLive()"':'readonly'}`))}
  ${field('Refund / hoàn tiền (VND)',inp('v22_refund',vn(d.refund),'0',`inputmode="numeric" ${admin?'oninput="v22MoneyInput(this);v22UpdateLive()"':'readonly'}`))}
  ${field('Loại job (tính hoa hồng)',`<input class="field" disabled value="Tự nhận diện khi lập hợp đồng (New deal / Renewal ≤ 9 tháng / Cross-selling)">`)}
  </div><div class="v22-commissionTop"><strong id="v22-commission-title">Giá trị tính hoa hồng: ${amount(valueNet(d))}</strong><p>Giá trị trước VAT trừ giảm giá và refund; chỉ ghi nhận job Chốt/Hoàn thành.</p></div>
  <div class="v22-calc-details" id="v22-calc-rule">V4.6 · Hoa hồng Sales / Marketing tính theo <b>Chính sách hoa hồng</b> (Tổng quan → Mục tiêu &amp; KPI): doanh số tính HH = giá trị trước VAT − giảm giá − refund, tỷ lệ theo mức đạt KPI tháng; chi theo tiền thực thu. Số tiền chỉ người được hưởng xem trong hợp đồng / báo cáo.</div>
  </div>`;
 }
 function v22Stages(d){return `<div class="v19-stagebox">${V22_STAGES.map(v=>`<button type="button" class="v19-stage ${V19CLASS[v]||''} ${d.status===v?'active':''}" onclick="v22Stage(${d.id},'${v}')">${esc(v)}</button>`).join('')}</div>`;}
 function v22QuoteDrawer(id){const d=state.deals.find(x=>x.id===id);if(!d)return '';v22Ensure(d);
  return `<div class="drawerbg v22-deal" onclick="if(event.target===this)closeDrawer()"><aside class="drawer" style="width:min(860px,100vw)">
 <div class="between v22-quote-head"><div><span class="eyebrow">${esc(d.quote)}</span><h2>${esc(d.name)}</h2><div class="sub">${esc(d.customer)} · ${esc(d.sales)}</div></div><button class="ghost" onclick="closeDrawer()">✕ Đóng</button></div>
 ${v22Stages(d)}${v22Current(d)}<h3 class="detailTitle">Thông tin cơ hội</h3><div class="inlineForm">
 ${field('Thương hiệu',sell('dv_brand',['Goku','Kame'],d.brand))}
 ${field('Tên cơ hội',inp('dv_name',d.name))}
 ${field('Khách hàng',inp('dv_customer',d.customer))}
 ${field('Sales phụ trách',sell('dv_sales',['',...sales()],d.sales))}
 ${field('Account phụ trách',sell('dv_account',['',...sales(),d.account].filter((x,i,a)=>a.indexOf(x)===i),d.account,['Brief','Báo giá'].includes(d.status)?'disabled title=\"Phân công Account ở bước Chờ chốt\"':''))}
 ${field('Người liên hệ',inp('dv_contact',d.contact||''))}
 ${field('Deadline',`<input id="dv_deadline" type="date" class="field v18field" value="${esc(/^\d{4}-\d{2}-\d{2}$/.test(d.deadline||'')?d.deadline:'')}">`)}
 ${field('Giá trị Quote trước VAT (VND)',inp('dv_price',vn(d.price),'0','inputmode="numeric" oninput="v22MoneyInput(this);v22UpdateLive()"'))}
 ${field('Brief dự án (ghi chú hoặc URL)',`<textarea id="dv_brief" class="field v18field" rows="3">${esc(d.brief||'')}</textarea>`)}
 ${field('Báo giá (URL)',inp('dv_quotationDoc',d.quotationDoc||'','https://...'))}
 </div>
 <div class="v22-pricegrid"><div class="v22-pricecard"><span class="label">Trước VAT</span><b id="v18before">${amount(d.price)}</b></div><div class="v22-pricecard"><span class="label">Tiền VAT</span><b id="v18vat">${amount(v23SumVat(d.serviceItems))}</b></div><div class="v22-pricecard"><span class="label">Sau VAT</span><b id="v18after">${amount((Number(d.price)||0)+v23SumVat(d.serviceItems))}</b></div></div>
 ${v22ServiceControls(d)}${v22CommissionControls(d)}
 ${state.customFields?.length?`<div class="v22-section"><h3>Trường tùy biến</h3><p>Các trường này có thể đưa vào báo cáo phối hợp.</p><div class="inlineForm">${state.customFields.map((n,i)=>field(esc(n),inp('v22_custom_'+i,d.customAttributes[n]||''))).join('')}</div></div>`:''}
 <div class="v22-actions"><button class="btn" onclick="saveDealDetails(${d.id})">Lưu thông tin Quote</button><span class="v22-note">Dữ liệu được lưu trong trình duyệt của bản demo</span></div>
 <div class="v22-section"><h3>Tài liệu</h3>${docLinks(d)}</div>
 <div class="v22-section"><h3>Điều kiện & chuyển bước</h3><div class="requirements" id="v22-requirements">${v19ReqList(d)}</div><div class="v22-status-actions"><button class="btn" onclick="v19Next(${d.id})">Chuyển bước tiếp theo →</button><button class="ghost" onclick="v19ChooseBack(${d.id})">← Quay lại bước trước</button></div></div>
 <div class="v22-section"><h3>Ghi chú & lịch sử <span class="drawnote">${d.notes.length}</span></h3><div class="history">${d.notes.map(n=>`<div class="entry"><div>${esc(n.text)}</div><div class="legend">${esc(n.date||'')}</div></div>`).join('')||'<span class="muted">Chưa có ghi chú.</span>'}</div><textarea id="noteText" class="field" rows="3" style="width:100%" placeholder="Phản hồi khách hàng..."></textarea><div class="between" style="margin-top:10px"><input id="noteDue" type="datetime-local" class="field"><button class="btn" onclick="addNote()">＋ Lưu ghi chú</button></div><div class="history">${(d.history||[]).map(h=>`<div class="entry"><div>${esc(h.text)}</div><div class="legend">${esc(h.at)}</div></div>`).join('')}</div></div>
 </aside></div>`;}
 drawDealV16=v22QuoteDrawer;
 // editing service allocations must not be lost during DOM recalculation
 window.v22MoneyInput=function(el){const raw=el.value,n=asNumber(raw),out=vn(n);if(out===raw)return;let at=null;try{at=el===document.activeElement?el.selectionStart:null}catch(e){}el.value=out;const IG=window.GOKU&&window.GOKU.inputGuard;if(at!=null&&IG){const p=IG.caretAfterFormat(raw,at,out);try{el.setSelectionRange(p,p)}catch(e){}}}; // V5.22: giữ vị trí con trỏ
 window.v22CollectService=function(){return [...document.querySelectorAll('#v22-serviceList .v22-serviceRow')].map((el,i)=>({id:i+1,service:el.querySelector('select')?.value||'Chụp ảnh',amount:asNumber(el.querySelector('input')?.value),vat:el.querySelectorAll('select')[1]?.value||v23VatDefault(el.querySelector('select')?.value)}));};
 window.v23ServiceChanged=function(el){const row=el.closest('.v22-serviceRow');const vat=row?.querySelectorAll('select')[1];if(vat)vat.value=v23VatDefault(el.value);v22UpdateLive();};
 window.v22AddService=function(){const box=$('#v22-serviceList');if(!box)return;let s=v22CollectService(),n=s.length;box.insertAdjacentHTML('beforeend',v22ServiceRow({service:'Chụp ảnh',amount:0,vat:'8'},n));v22UpdateLive();};
 window.v22RemoveService=function(i){const rows=[...document.querySelectorAll('#v22-serviceList .v22-serviceRow')];if(rows.length===1){notice('Quote cần tối thiểu một dịch vụ');return;} rows[i]?.remove();
  const values=v22CollectService();const box=$('#v22-serviceList');box.innerHTML=values.map((s,j)=>v22ServiceRow(s,j)).join('');v22UpdateLive();};
 window.v22OriginChange=function(){let source=$('#v22_origin')?.value||'';let share=$('#v22_mktshare');if(share){share.disabled=source!=='Marketing';if(source!=='Marketing')share.value='0'}v22UpdateLive();};
 window.v22UpdateLive=function(){if(!document.getElementById('dv_price'))return;
  let p=asNumber($('#dv_price').value),serviceTotal=v22CollectService().reduce((a,x)=>a+x.amount,0),delta=serviceTotal-p;
  const total=$('#v22-alloc-total'),inf=$('#v22-alloc-info');if(total)total.textContent='Tổng phân bổ: '+amount(serviceTotal);
  if(inf){inf.className=delta===0?'v22-ok':'v22-error';inf.textContent=delta===0?'✓ Đã cân đối giá trị dịch vụ.':'Chênh lệch '+amount(delta)+'. Giá trị phân bổ cần bằng giá trị Quote trước VAT.';}
  const lines=v22CollectService();const tax=v23SumVat(lines);document.querySelectorAll('#v22-serviceList .v22-serviceRow').forEach((row,i)=>{const cell=row.querySelector('.v23-rowVat');if(cell)cell.textContent=amount(v23ItemVat(lines[i]));});
  [['v18before',p],['v18vat',tax],['v18after',p+tax]].forEach(([k,val])=>{const e=document.getElementById(k);if(e)e.textContent=amount(val)});
  let dis=asNumber($('#v22_discount')?.value),refund=asNumber($('#v22_refund')?.value),net=Math.max(0,p-dis-refund);
  let deal=state.deals.find(x=>x.id===drawer?.id)||{};let rate=Math.min(100,Math.max(0,Number($('#v22_rate')?.value??deal.commissionRate)||0)),share=$('#v22_origin')?.value==='Marketing'?Math.min(100,Math.max(0,Number($('#v22_mktshare')?.value??deal.marketingShare)||0)):0;
  let fee=net*rate/100;const changes=[['v22-commission-title','Giá trị tính hoa hồng: '+amount(net)],['v22_pool',amount(fee)],['v22_sales-com',amount(fee*(100-share)/100)],['v22_mkt-com',amount(fee*share/100)]];
  changes.forEach(([id,content])=>{let e=document.getElementById(id);if(e)e.textContent=content});
  let info=$('#v22-calc-rule');if(info&&state.v2Role==='admin')info.textContent=`Trước VAT ${amount(p)} - giảm giá ${amount(dis)} - refund ${amount(refund)} = ${amount(net)} · Quỹ ${rate}% · Sales ${100-share}% · Marketing ${share}%`;
  let sr=$('#v23_sales-rate'),mr=$('#v23_mkt-rate');if(sr)sr.textContent=(rate*(100-share)/100).toFixed(2)+'%';if(mr)mr.textContent=(rate*share/100).toFixed(2)+'%';
 };
 window.v22SaveDeal = function(id,announce=true){const d=state.deals.find(x=>x.id===id);if(!d)return false; if(!$('#dv_name'))return true;
  ['name','customer','brand','sales','account','contact','deadline','brief','quotationDoc'].forEach(k=>{let e=document.getElementById('dv_'+k);if(e)d[k]=e.value});
  d.price=Math.max(0,asNumber($('#dv_price')?.value));d.serviceItems=v22CollectService();d.vat='MIX';d.service=serviceText(d);d.discount=Math.max(0,asNumber($('#v22_discount')?.value));d.refund=Math.max(0,asNumber($('#v22_refund')?.value));
  if(state.v2Role==='admin'){d.origin=$('#v22_origin')?.value||'Sales / Quan hệ';d.leadId=$('#v22_leadid')?.value||'';
  // V5.1: ô % hoa hồng không còn trên form (Sales Director chốt % trong Hợp đồng) → không ghi đè % về 0
  if($('#v22_rate'))d.commissionRate=Math.max(0,Math.min(100,Number($('#v22_rate')?.value)||0));if($('#v22_mktshare'))d.marketingShare=d.origin==='Marketing'?Math.max(0,Math.min(100,Number($('#v22_mktshare')?.value)||0)):0;}
  d.customAttributes ||= {}; (state.customFields||[]).forEach((k,i)=>{let e=document.getElementById('v22_custom_'+i);if(e)d.customAttributes[k]=e.value.trim()});
  if(d.quotationDoc?.trim())d.quoteIssued=true;
  if(announce){d.history ||= [];d.history.push({at:stamp(),text:'Cập nhật thông tin Quote, dịch vụ và chính sách hoa hồng'});}
  save();const balance=Math.round(allocationSum(d)-d.price);
  if(announce){render();notice(balance===0?'Đã lưu thông tin Quote':`Đã lưu nháp, phân bổ dịch vụ chênh ${amount(balance)}`);}
  return balance===0;
 };
 saveDealDetails=function(id){v22SaveDeal(id,true)};
 const v22OriginalDraft=saveDraft17;
 saveDraft17=function(){if(drawer?.type==='deal'){v22SaveDeal(drawer.id,false);return}return v22OriginalDraft();};
 const v22RequirementOld=dealRequirements;
 dealRequirements=function(d,next){let issues=v22RequirementOld(d,next);if(next==='Chốt'){
   if(Math.round(allocationSum(d)-Number(d.price))!==0) issues=[...issues,'Giá trị dịch vụ phân bổ phải bằng giá trị Quote'];
   if(d.discount+d.refund>Number(d.price))issues=[...issues,'Giảm giá và refund không được lớn hơn giá trị Quote'];
  }return issues;};
 window.v22Stage=function(id,next){const d=state.deals.find(x=>x.id===id);if(!d)return;let before=d.status;v19Transition(id,next);if(d.status!==before){d.quoteIssued ||= next==='Báo giá'||quoteCounted(d);d.year||='2026';save();}};
 // ensure transition wrappers for next/previous update quote issued state
 const _v19Transition=v19Transition;
 v19Transition=function(id,next){const d=state.deals.find(x=>x.id===id),before=d?.status;_v19Transition(id,next);
  if(d&&d.status!==before){if(next==='Báo giá'||quoteCounted(d))d.quoteIssued=true;save();}
 };
 // New opportunities originating from Marketing automatically retain their Lead source.
 convert=function(id){const lead=state.leads.find(x=>x.id===id);if(!lead)return;
   if(lead.convertedDealId&&state.deals.some(d=>d.id===lead.convertedDealId)){page='deals';drawer={type:'deal',id:lead.convertedDealId};render();notice('Lead này đã liên kết một cơ hội');return;}
   const newId=Date.now();const s=V22_SERVICE_OPTIONS.includes(lead.service)?lead.service:'Chụp ảnh';
   const d={id:newId,quote:nextQuote(),name:lead.name,customer:lead.name.split(' – ')[0],sales:lead.sales&&lead.sales!=='Marketing'?lead.sales:'Phạm Tiến Sỹ',status:'Brief',brand:'Goku',service:s,serviceItems:[{id:1,service:s,amount:0}],origin:'Marketing',leadId:lead.id,leadSource:lead.source,leadCampaign:lead.campaign,price:0,discount:0,refund:0,vat:'8',commissionRate:0,marketingShare:0,notes:[{text:'Chuyển từ Lead Marketing · '+(lead.source||''),date:stamp()}],history:[{at:stamp(),text:'Khởi tạo cơ hội từ Lead Marketing'}],created:new Date().toISOString().slice(0,10),year:String(new Date().getFullYear())};
   lead.status='Đã chuyển đổi';lead.convertedDealId=newId;state.deals.unshift(d);save();page='deals';drawer={type:'deal',id:newId};render();notice('Đã tạo cơ hội từ Lead Marketing');
 };
 // Sales and MKT overview reporting
 const v22OldTable=dealsTable;
 dealsTable=function(arr){return `<div class="tblwrap"><table class="tbl"><thead><tr><th>STT</th><th>Quote</th><th>Dịch vụ</th><th>Cơ hội</th><th>Thương hiệu</th><th>Khách hàng</th><th>Sales</th><th>Trạng thái</th><th>Trước VAT</th><th>Tiền VAT</th><th>Sau VAT</th><th>Ghi chú</th></tr></thead><tbody>${arr.map((d,i)=>{v22Ensure(d);return `<tr class="click" onclick="openItem('deal',${d.id})"><td>${i+1}</td><td class="v21-col-quote">${esc(d.quote)}</td><td>${esc(serviceText(d))}</td><td><strong>${esc(d.name)}</strong></td><td><span class="tag ${d.brand==='Kame'?'gold':'green'}">${esc(d.brand)}</span></td><td>${esc(d.customer||'')}</td><td>${esc(d.sales||'')}</td><td>${v19Pill(d.status)}</td><td>${amount(d.price)}</td><td>${amount(v23SumVat(d.serviceItems))}</td><td>${amount((Number(d.price)||0)+v23SumVat(d.serviceItems))}</td><td>${(d.notes||[]).length?`<span class="drawnote">${d.notes.length}</span>`:'—'}</td></tr>`}).join('')}</tbody></table></div>`;};
 // Service filter operates on allocated service lines rather than the old single-service text.
 const v22OldFilteredList=filteredList;
 filteredList=function(kind){if(kind!=='deal')return v22OldFilteredList(kind);
  return state.deals.filter(d=>filt(d)
   &&(dealBrandFilter==='Tất cả thương hiệu'||d.brand===dealBrandFilter)
   &&(dealServiceFilter==='Tất cả dịch vụ'||(d.serviceItems||[]).some(it=>it.service===dealServiceFilter))
   &&(dealOwnerFilter==='Người phụ trách'||d.sales===dealOwnerFilter)
   &&(dealYearFilter==='Tất cả năm'||String(d.year)===String(dealYearFilter))
   &&(dealStatusFilter==='Tất cả trạng thái'||d.status===dealStatusFilter));
 };
 const v22PrevListing=listing;
 listing=function(kind){let html=v22PrevListing(kind);if(kind!=='deal')return html;
  const before='<select class="field" onchange="dealServiceFilter=this.value;render()">';
  let i=html.indexOf(before);if(i>=0){let end=html.indexOf('</select>',i)+9;
   const allServices=[...new Set(state.deals.flatMap(d=>(d.serviceItems||[]).map(x=>x.service)))];
   const newSelect='<select class="field" onchange="dealServiceFilter=this.value;render()">'+options(['Tất cả dịch vụ',...allServices],dealServiceFilter)+'</select>';
   if(end>i)html=html.slice(0,i)+newSelect+html.slice(end);
  }return html;
 };
 // v21 listing calls dealsTable, so its table will show multiselect labels.
 // create widget settings per simulated user
 const ROLE_KEY=()=>state.v2Role||'admin';
 const defaultCfg=()=>({sales:'Tất cả Sales',brand:'Tất cả thương hiệu',service:'Tất cả dịch vụ',year:'Tất cả năm',origin:'Tất cả nguồn',status:'Tất cả trạng thái',group:['sales'],metrics:[...V22_DEFAULT],showConfig:false});
 function conf(){state.v22Dashboard ||= {};return state.v22Dashboard[ROLE_KEY()] ||= defaultCfg();}
 function option(label,value,collection){return `<option value="${esc(value)}" ${String(collection)===String(value)?'selected':''}>${esc(label)}</option>`;}
 function options(arr,current){return arr.map(s=>option(s,s,current)).join('');}
 function availableGroups(){return {...V22_FIELDS,...Object.fromEntries((state.customFields||[]).map(x=>['custom:'+x,x]))};}
 function dimension(d,name){if(name.startsWith('custom:'))return d.customAttributes?.[name.slice(7)]||'Chưa điền';if(name==='origin')return originText(d);if(name==='service')return serviceText(d);return d[name]||'Chưa điền';}
 function matchedDeals(c){return state.deals.filter(d=>(c.sales==='Tất cả Sales'||d.sales===c.sales)&&(c.brand==='Tất cả thương hiệu'||d.brand===c.brand)&&
 (c.service==='Tất cả dịch vụ'||(d.serviceItems||[]).some(it=>it.service===c.service))&&(c.year==='Tất cả năm'||String(d.year)===String(c.year))&&
 (c.origin==='Tất cả nguồn'||originText(d)===c.origin)&&(c.status==='Tất cả trạng thái'||d.status===c.status));}
 function metrics(ds,weight=()=>1){let quoted=ds.filter(quoteCounted),won=ds.filter(fullyWon);let sum=(rows,fn)=>rows.reduce((acc,d)=>acc+fn(d)*weight(d),0);
  return {projects:ds.length,quotes:quoted.length,quotedValue:sum(quoted,d=>d.price),won:won.length,wonValue:sum(won,valueNet),salesCommission:sum(won,salesCom),mktCommission:sum(won,mktCom),budget:sum(won,pool)};}
 function metricFmt(k,val){return ['projects','quotes','won'].includes(k)?vn(val):amount(val);}
 function allowedDeals(){if(window.GOKU&&GOKU.mode==='server')return state.deals; /* V3.7.1: máy chủ đã lọc theo phạm vi */ if(state.v2Role==='sales')return state.deals.filter(d=>d.sales===V2ROLES.sales.name);return state.deals;}
 function filteredForUser(c){return matchedDeals(c).filter(d=>allowedDeals().includes(d));}
 function metricRowData(ds,c){let map=new Map();let group=c.group?.length?c.group:['sales'];
  ds.forEach(d=>{
   let items=group.includes('service')?d.serviceItems:[{service:'',amount:d.price}];
   if(group.includes('service') && c.service!=='Tất cả dịch vụ')items=items.filter(x=>x.service===c.service);
   for(const it of items){const labels=group.map(k=>k==='service'?it.service:dimension(d,k));const key=JSON.stringify(labels);
     let bucket=map.get(key);if(!bucket){bucket={labels,ids:new Set(),quotes:new Set(),wins:new Set(),quotedValue:0,wonValue:0,salesCommission:0,mktCommission:0,budget:0};map.set(key,bucket);}
     const weight=group.includes('service')?(Number(d.price)>0?it.amount/d.price:1/items.length):(c.service!=='Tất cả dịch vụ'?(Number(d.price)>0?(d.serviceItems||[]).filter(x=>x.service===c.service).reduce((a,x)=>a+(Number(x.amount)||0),0)/d.price:0):1);
     bucket.ids.add(d.id);if(quoteCounted(d)){bucket.quotes.add(d.id);bucket.quotedValue+=Number(d.price)*weight;}
     if(fullyWon(d)){bucket.wins.add(d.id);bucket.wonValue+=valueNet(d)*weight;bucket.salesCommission+=salesCom(d)*weight;bucket.mktCommission+=mktCom(d)*weight;bucket.budget+=pool(d)*weight;}
   }
  });
  return [...map.values()].map(x=>({label:x.labels.join(' / '),projects:x.ids.size,quotes:x.quotes.size,quotedValue:x.quotedValue,won:x.wins.size,wonValue:x.wonValue,salesCommission:x.salesCommission,mktCommission:x.mktCommission,budget:x.budget}));
 }
 function canSeeMetric(k){if(state.v2Role==='admin')return !['salesCommission','mktCommission','budget'].includes(k); /* V4.6: Quản trị không xem hoa hồng */if(state.v2Role==='bod')return true; /* V5.1: Ban giám đốc xem đủ chỉ số kể cả hoa hồng */if(['sales','sales_director'].includes(state.v2Role))return !['mktCommission','budget'].includes(k);if(['mkt_lead','mkt_staff'].includes(state.v2Role))return !['salesCommission','budget'].includes(k);return !['salesCommission','mktCommission','budget'].includes(k);}
 function reportCard(k,v){return `<div class="v22-kpi"><span class="label">${V22_METRICS[k]}</span><b>${metricFmt(k,v)}</b><small>${['projects','quotes','won'].includes(k)?'Số lượng':'VNĐ · trước VAT (nếu áp dụng)'}</small></div>`;}
 window.v22SaveFilter=function(k,val){let c=conf();c[k]=val;save();render();};
 window.v22ToggleConfig=function(){let c=conf();c.showConfig=!c.showConfig;save();render();};
 window.v22ToggleMetric=function(k,on){if(!canSeeMetric(k))return;let c=conf();let set=new Set(c.metrics);on?set.add(k):set.delete(k);c.metrics=[...set];if(!c.metrics.length)c.metrics=['projects'];save();render();};
 window.v22ToggleGroup=function(k,on){let c=conf(),set=new Set(c.group);on?set.add(k):set.delete(k);c.group=[...set];if(!c.group.length)c.group=['sales'];save();render();};
 function v22ReportChooser(c){let dimensions=availableGroups();let allSales=['Tất cả Sales',...sales()];if((state.v2Role==='sales'&&!(window.GOKU&&GOKU.mode==='server'&&GOKU.scopeLevel&&GOKU.scopeLevel('deals')!=='own')))allSales=[V2ROLES.sales.name];
  return `<div class="v22-report-config"><h3>Chọn trường & bộ lọc báo cáo</h3><p class="sub">Có thể kết hợp nhiều trường khi nhóm dữ liệu, ví dụ Sales + Dịch vụ + Thương hiệu. Cấu hình lưu riêng theo vai trò demo.</p>
  <div class="v22-config-grid">
  ${[['sales','Sales',allSales],['brand','Thương hiệu',['Tất cả thương hiệu','Goku','Kame']],['service','Dịch vụ',['Tất cả dịch vụ',...V22_SERVICE_OPTIONS]],['year','Năm',['Tất cả năm',...new Set(state.deals.map(d=>String(d.year)))]],['origin','Nguồn phát sinh',['Tất cả nguồn','Marketing','Sales / Quan hệ']],['status','Trạng thái',['Tất cả trạng thái',...V22_STAGES]]].map(([k,name,arr])=>`<div><label>${name}</label><select class="field" onchange="v22SaveFilter('${k}',this.value)">${options(arr,c[k])}</select></div>`).join('')}
  </div><h4 style="margin:18px 0 8px">Các chỉ số muốn hiển thị</h4><div class="v22-checkboxes">${Object.entries(V22_METRICS).filter(([k])=>canSeeMetric(k)).map(([k,label])=>`<label><input type="checkbox" ${c.metrics.includes(k)?'checked':''} onchange="v22ToggleMetric('${k}',this.checked)"> ${label}</label>`).join('')}</div>
  <h4 style="margin:16px 0 8px">Nhóm dữ liệu theo (có thể chọn nhiều)</h4><div class="v22-checkboxes">${Object.entries(dimensions).map(([k,label])=>`<label><input type="checkbox" ${c.group.includes(k)?'checked':''} onchange="v22ToggleGroup('${k}',this.checked)"> ${label}</label>`).join('')}</div>
  <div class="v22-hint">Báo cáo tiền theo dịch vụ được phân bổ theo từng hạng mục; khi chọn nhiều dịch vụ, số Quote có thể xuất hiện tại nhiều nhóm dịch vụ nhưng tổng quan chỉ đếm từng Quote một lần.</div>
  </div>`;}
 function v22CustomDashboard(){let c=conf();if((state.v2Role==='sales'&&!(window.GOKU&&GOKU.mode==='server'&&GOKU.scopeLevel&&GOKU.scopeLevel('deals')!=='own'))&&c.sales!==V2ROLES.sales.name){c.sales=V2ROLES.sales.name;save()}if(window.GOKU&&GOKU.mode==='server'&&!c.v371&&GOKU.scopeLevel&&GOKU.scopeLevel('deals')!=='own'){c.sales='Tất cả Sales';c.v371=1;}if(window.GOKU&&GOKU.mode==='server'&&c.sales!=='Tất cả Sales'&&sales().indexOf(c.sales)<0){c.sales='Tất cả Sales';}
   let ds=filteredForUser(c),vals=metrics(ds,d=>c.service==='Tất cả dịch vụ'?1:(Number(d.price)>0?(d.serviceItems||[]).filter(it=>it.service===c.service).reduce((a,it)=>a+(Number(it.amount)||0),0)/d.price:0)),rows=metricRowData(ds,c),visibleMetrics=c.metrics.filter(canSeeMetric);if(!visibleMetrics.length)visibleMetrics=['projects'];
   return `<section class="card" style="margin-top:18px"><div class="v22-report-head"><div><div class="eyebrow">BẢNG CHỈ SỐ TÙY BIẾN · V2.3</div><h3 style="margin:5px 0">Báo cáo theo các trường CRM</h3><p class="sub">Đếm số Quote, cơ hội chốt, tổng giá trị và hoa hồng theo tiêu chí anh chọn.</p></div><button class="ghost" onclick="v22ToggleConfig()">${c.showConfig?'✓ Ẩn tùy chỉnh':'⚙ Tùy biến báo cáo'}</button></div>
   ${c.showConfig?v22ReportChooser(c):''}<div class="v22-report-cards">${visibleMetrics.map(k=>reportCard(k,vals[k])).join('')}</div>
   <div class="v22-report-head"><strong>Phân tích theo: ${esc(c.group.map(x=>availableGroups()[x]||x).join(' + '))}</strong><span class="v22-muted">${ds.length} cơ hội trong phạm vi lọc</span></div>
   <div class="v22-table"><table class="tbl"><thead><tr><th>Nhóm dữ liệu</th>${visibleMetrics.map(k=>`<th>${esc(V22_METRICS[k])}</th>`).join('')}</tr></thead><tbody>${rows.map(x=>`<tr><td><strong>${esc(x.label)}</strong></td>${visibleMetrics.map(k=>`<td>${metricFmt(k,x[k])}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${visibleMetrics.length+1}" class="muted">Chưa có dữ liệu cho bộ lọc này.</td></tr>`}</tbody></table></div>
  </section>`;}
 const prevDashboard=dashboard;
 dashboard=function(){let h=prevDashboard();let anchor='<div class="dashCharts">';let i=h.indexOf(anchor);return i>=0?h.slice(0,i)+v22CustomDashboard()+h.slice(i):h+v22CustomDashboard();};
 // Commission sales ledger and Marketing ledger (read-only reporting)
 const v22OldReports=reports;
 let v22ReportMode='custom';
 function v22CommissionTable(kind){
  let isMkt=kind==='mkt';
  if(isMkt&&!v2CanMarketing())return '<div class="card">Không có quyền xem bảng này.</div>';
  if(!isMkt&&!['admin','bod','sales','sales_director'].includes(state.v2Role))return '<div class="card">Không có quyền xem bảng này.</div>';
  let allowed=allowedDeals().filter(d=>fullyWon(d) && (!isMkt||d.origin==='Marketing'));
  let rows=allowed.map(d=>({d,base:valueNet(d),rate:d.commissionRate||0, effective:isMkt?(d.commissionRate||0)*marketingPct(d)/100:(d.commissionRate||0)*(100-marketingPct(d))/100,value:isMkt?mktCom(d):salesCom(d)}));
  let total=rows.reduce((s,x)=>s+x.value,0);
  return `<div class="card"><div class="v22-report-head"><div><h3>${isMkt?'Bảng theo dõi hoa hồng Marketing':'Bảng theo dõi hoa hồng Sales'}</h3><p class="sub">Chỉ tính job đã Chốt/Hoàn thành · Giá trị trước VAT sau giảm giá và hoàn tiền. Không hiển thị tỷ lệ của bộ phận còn lại.</p></div><div class="v22-kpi"><span class="label">Tổng hoa hồng</span><b>${amount(total)}</b></div></div>
  <div class="v22-table"><table class="tbl"><thead><tr><th>Quote</th><th>Khách hàng</th><th>Sales</th><th>Nguồn</th><th>Giá trị tính HH</th><th>Tỷ lệ HH ${isMkt?'MKT':'Sales'} / Doanh số</th><th>Hoa hồng ${isMkt?'MKT':'Sales'}</th></tr></thead><tbody>${rows.map(x=>`<tr><td><strong>${esc(x.d.quote)}</strong></td><td>${esc(x.d.customer)}</td><td>${esc(x.d.sales)}</td><td>${esc(originText(x.d))}</td><td>${amount(x.base)}</td><td>${x.effective.toFixed(2)}%</td><td class="v22-value">${amount(x.value)}</td></tr>`).join('')||'<tr><td colspan="7">Chưa có job đủ điều kiện tính hoa hồng.</td></tr>'}</tbody></table></div>
  <p class="v22-note">Các giá trị là dự tính; không phải bảng thanh toán đã được duyệt. Phân quyền giao diện chỉ là mô phỏng.</p></div>`;
 }
  window.v22ReportSwitch=function(mode){v22ReportMode=mode;render()};
 reports=function(){const tabList=[['custom','Tùy biến chỉ số']];if(['admin','bod','sales','sales_director'].includes(state.v2Role))tabList.push(['sales','Hoa hồng Sales']);if(v2CanMarketing())tabList.push(['mkt','Hoa hồng Marketing']);tabList.push(['legacy','Báo cáo cũ']);
  if((v22ReportMode==='mkt'&&!v2CanMarketing())||(v22ReportMode==='sales'&&!['admin','bod','sales','sales_director'].includes(state.v2Role)))v22ReportMode='custom';
  return `<div class="hrow"><div><h1 class="title">Báo cáo</h1><p class="sub">Báo cáo phối hợp Sales – Marketing và bảng theo dõi hoa hồng từng job.</p></div></div><div class="v22-tabs">${tabList.map(([id,name])=>`<button class="${v22ReportMode===id?'on':''}" onclick="v22ReportSwitch('${id}')">${name}</button>`).join('')}</div>${v22ReportMode==='custom'?v22CustomDashboard():v22ReportMode==='sales'?v22CommissionTable('sales'):v22ReportMode==='mkt'?v22CommissionTable('mkt'):v22OldReports()}`;
 };
 // Add marketing commission to Marketing management tab
 const prevMktPage=v2MarketingPage;
 v2MarketingPage=function(){let s=prevMktPage();return s.replace(`[['overview','Tổng quan'],['tasks','Giao việc'],['plans','Kế hoạch & duyệt'],['goals','Mục tiêu'],['forms','Form liên hệ']]`, `[['overview','Tổng quan'],['tasks','Giao việc'],['plans','Kế hoạch & duyệt'],['goals','Mục tiêu'],['forms','Form liên hệ'],['commission','Hoa hồng MKT']]`)
   .replace('<div class="v2-marketing-tabs">','<div class="v2-marketing-tabs">');};
 // V2.1 markup is already generated by function; override with a tiny robust insertion
 const previousV22MktPage=v2MarketingPage;
 v2MarketingPage=function(){let html=previousV22MktPage().replace('MARKETING WORKSPACE · V2.1','MARKETING WORKSPACE · V2.3');if(!v2CanMarketing())return html;
   html=html.replace('</div>\n    <p class="legend"','</div>\n    <p class="legend"');
   let anchor='<button class="'+(v2MktTab==='forms'?'active':'')+'" onclick="v2MktSetTab(\'forms\')">Form liên hệ</button>';
   html=html.replace(anchor,anchor+`<button class="${v2MktTab==='commission'?'active':''}" onclick="v2MktSetTab('commission')">Hoa hồng Marketing</button>`);
   if(v2MktTab==='commission'){
     const start=html.indexOf('</div>', html.indexOf('v2-marketing-tabs'))+6;
     const end=html.indexOf('</section>',start);
     if(start>5&&end>start)html=html.slice(0,start)+v22CommissionTable('mkt')+html.slice(end);
   }
   return html;
 };
 // fixes on V2.1: banner state, title, styling remain from V1.9, but quote drawer replaced with a clean single-select renderer.
 const v22OriginalDrawDrawer=drawDrawer;
 drawDrawer=function(){if(drawer?.type==='deal')return v22QuoteDrawer(drawer.id);return v22OriginalDrawDrawer();};
 
})();
