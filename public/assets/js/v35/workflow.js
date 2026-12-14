/* Goku CRM V3.5 – Unified worklist & operational handoffs.
   Offline demo and authenticated server use identical UI; permissions must also be enforced by server/state.js.
   Business task autoKeys are deterministic so repeat renders/saves never multiply tasks. */
(function () {
 'use strict';
 const G=window.GOKU, E=G.esc || (s=>String(s));
 const stateTask=()=>Array.isArray(state.tasks)?state.tasks:(state.tasks=[]);
 const txt=x=>String(x==null?'':x);
 const now=()=>new Date().toISOString();
 const isoDay=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
 const dueDays=n=>{const d=new Date();d.setDate(d.getDate()+n);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')+'T17:00';};
 const role=()=>G.mode==='server'?G.user?.role:(state.v2Role||'admin');
 const me=()=>G.mode==='server'?G.user?.name:(window.v2Role?.().name||state.demoUser||'Quản trị Goku');
 const taskId=()=> 'cv_'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
 const amts=x=>(Number(x)||0).toLocaleString('vi-VN')+' đ';
 const isDocs=()=>['admin','project_admin'].includes(role());
 const isFinance=()=>['admin','accountant'].includes(role());
 const isManager=()=>['admin','bod','sales_director','mkt_lead','account_lead','production_lead','project_admin'].includes(role());
 const escAttr=x=>E(txt(x));
 const linkName={lead:'Lead',deal:'Cơ hội',contract:'Hợp đồng',receipt:'Phiếu thu',project:'Dự án',marketing:'Chiến dịch',workplace:'Nơi làm việc'};
 const init=()=>{
  state.tasks=Array.isArray(state.tasks)?state.tasks:[];
  state.contracts=Array.isArray(state.contracts)?state.contracts:[];
  state.receipts=Array.isArray(state.receipts)?state.receipts:[];
  state.projects=Array.isArray(state.projects)?state.projects:[];
  state.v35Lists=Array.isArray(state.v35Lists)?state.v35Lists:[{id:'general',name:'Công việc chung',dept:'all'},{id:'sales',name:'Kinh doanh',dept:'sales'},{id:'mkt',name:'Marketing',dept:'marketing'},{id:'docs',name:'Hồ sơ & Hợp đồng',dept:'docs'},{id:'account',name:'Triển khai & Account',dept:'account'},{id:'finance',name:'Kế toán',dept:'finance'}];
  state.v35Audit=Array.isArray(state.v35Audit)?state.v35Audit:[];
  if (!state.v35Flow || !state.v35Flow.v) state.v35Flow={v:1,leads:Object.fromEntries((state.leads||[]).map(l=>[l.id,txt(l.sales)])),deals:Object.fromEntries((state.deals||[]).map(d=>[d.id,txt(d.status)])),contracts:Object.fromEntries(state.contracts.map(c=>[c.id,txt(c.status)])),receipts:Object.fromEntries(state.receipts.map(r=>[r.id,txt(r.status)])),projects:Object.fromEntries(state.projects.map(p=>[p.id,txt(p.status)]))};
  state.tasks.forEach(t=>{t.listId ||= t.refType==='lead'?'sales':t.refType==='deal'?'sales':'general';t.priority ||= 'Bình thường';t.owners ||= t.sales?[t.sales]:[];t.subtasks ||= [];t.comments ||= [];t.createdBy ||= 'Goku CRM';});
 };
 const log=(message,task)=>{state.v35Audit.unshift({id:taskId(),at:now(),actor:me(),text:message,taskId:task||null});state.v35Audit=state.v35Audit.slice(0,300);};
 const hasTask=k=>state.tasks.some(t=>t.autoKey===k);
 const task=(fields)=>{
  if(fields.autoKey && hasTask(fields.autoKey))return null;
  const t={id:taskId(),text:'',sales:'',owners:[],ownerRole:'',start:'',due:'',done:false,priority:'Bình thường',listId:'general',refType:'',refId:'',subtasks:[],comments:[],createdAt:now(),createdBy:me(),...fields};
  t.owners=(Array.isArray(t.owners)?t.owners:[]).filter(Boolean);t.sales=t.owners[0]||t.sales||'';
  state.tasks.unshift(t);log('Tạo nhiệm vụ: '+t.text,t.id);return t;
 };
 const oneDraft=d=>{
   if(state.contracts.some(c=>String(c.dealId)===String(d.id)&&c.status!=='Đã huỷ'))return state.contracts.find(c=>String(c.dealId)===String(d.id)&&c.status!=='Đã huỷ');
   const year=new Date().getFullYear();let seq=state.contracts.filter(c=>String(c.code||'').startsWith('HĐ-'+year+'-')).length+1;
   let code='HĐ-'+year+'-'+String(seq).padStart(3,'0');while(state.contracts.some(c=>c.code===code))code='HĐ-'+year+'-'+String(++seq).padStart(3,'0');
   const value=Math.max(0,Number(d.price||0)-Number(d.discount||0)-Number(d.refund||0));
   const vatRate=txt(d.vat||'8');const vatAmount=Math.round(value*(vatRate==='KCT'?0:Number(vatRate)||0)/100);
   const c={id:'hd_auto_'+d.id,code,dealId:d.id,quote:d.quote||'',name:d.name,customer:d.customer||'',sales:d.sales||'',mktOwner:d.mktOwner||'',value,vatRate,vatAmount,total:value+vatAmount,signDate:'',start:'',end:'',status:'Nháp',commissionRate:Number(d.commissionRate||0),marketingShare:Number(d.marketingShare||0),schedule:[{id:1,label:'Tạm ứng khi ký',percent:50,due:''},{id:2,label:'Nghiệm thu & bàn giao',percent:50,due:''}],link:'',note:'Hồ sơ dự thảo tự tạo khi Cơ hội chuyển sang Chốt. Admin hồ sơ phải kiểm tra và hoàn thiện.',createdBy:'Luồng tự động CRM',createdByWorkflow:true,createdAt:now()};
   state.contracts.unshift(c);return c;
 };
 const oneProject=(d,c)=>{
   let p=state.projects.find(x=>String(x.dealId)===String(d.id));
   if(!p){p={id:'prj_deal_'+d.id,code:'DA-'+new Date().getFullYear()+'-'+String(d.id),name:d.name,customer:d.customer||'',dealId:d.id,contractId:c?.id||'',status:'Chờ hợp đồng',sales:d.sales||'',account:'',production:'',createdAt:now(),createdBy:'Luồng CRM',notes:'Dự án được tạo từ cơ hội đã chốt; cấu trúc sản xuất sẽ được bổ sung sau.'};state.projects.unshift(p);}
   if(c)p.contractId=c.id;return p;
 };
 let syncing=false;
 // V3.6: trên máy chủ, luồng tự động chạy duy nhất ở server/workflow.js (một nguồn sự thật, không trùng việc giữa nhiều trình duyệt).
 // Trình duyệt chỉ tự chạy luồng ở bản demo offline.
 const reconcile=()=>{
  if(G.mode==='server')return false;
  if(syncing)return false;syncing=true;let changed=false;
  try{
   init();const f=state.v35Flow;
   (state.leads||[]).forEach(l=>{
    const was=f.leads[l.id],who=txt(l.sales);if(who!==was&&who&&who!=='Marketing'){
      if(task({autoKey:'lead-owner-'+l.id+'-'+who,text:'Tiếp nhận & chăm sóc Lead: '+l.name,listId:'sales',owners:[who],ownerRole:'sales',refType:'lead',refId:l.id,due:dueDays(1),priority:'Cao',note:'Lead được phân từ Marketing đến Sales. Liên hệ khách và cập nhật lịch sử chăm sóc.'}))changed=true;
    }f.leads[l.id]=who;
   });
   (state.deals||[]).forEach(d=>{
    const was=f.deals[d.id],status=txt(d.status);if(was!=='Chốt'&&status==='Chốt'){
      const c=oneDraft(d),p=oneProject(d,c);
      if(task({autoKey:'deal-won-contract-'+d.id,text:'Soạn hợp đồng '+c.code+' – '+d.name,listId:'docs',ownerRole:'project_admin',priority:'Cao',due:dueDays(2),refType:'contract',refId:c.id,projectId:p.id,notes:'Hợp đồng dự thảo đã tạo tự động. Kiểm tra hồ sơ, điều khoản và lịch thanh toán.'}))changed=true;
      changed=true;
    }f.deals[d.id]=status;
   });
   state.projects.forEach(p=>{
    const old=f.projects?.[p.id];if(old!==undefined&&old!=='Đang triển khai'&&p.status==='Đang triển khai'){
      if(task({autoKey:'project-production-'+p.id,text:'Phối hợp Account triển khai sản xuất: '+p.name,listId:'account',ownerRole:'production_lead',owners:p.production?[p.production]:[],refType:'project',refId:p.id,priority:'Cao',due:dueDays(1)}))changed=true;
    }(f.projects ||= {})[p.id]=p.status;
   });
   state.contracts.forEach(c=>{
    const was=f.contracts[c.id],status=txt(c.status);if(was==='Nháp'&&status==='Đã ký'){
      let p=state.projects.find(x=>String(x.contractId)===String(c.id));if(p){p.status='Chờ triển khai';changed=true;}
      if(task({autoKey:'contract-signed-'+c.id,text:'Nhận bàn giao hồ sơ để triển khai: '+c.name,listId:'account',ownerRole:'account_lead',refType:'contract',refId:c.id,projectId:p?.id||'',due:dueDays(1),priority:'Cao'}))changed=true;
    }f.contracts[c.id]=status;
   });
   state.receipts.forEach(r=>{
    const was=f.receipts[r.id],status=txt(r.status);
    if((was===undefined||was!==status)&&status==='Chờ xác nhận'){
      const c=state.contracts.find(x=>String(x.id)===String(r.contractId));
      if(task({autoKey:'receipt-confirm-'+r.id,text:'Kiểm tra tiền về & xác nhận '+r.code+' – '+(c?.customer||r.payer||''),listId:'finance',ownerRole:'accountant',refType:'receipt',refId:r.id,projectId:c?.dealId?'prj_deal_'+c.dealId:'',priority:'Cao',due:dueDays(0),notes:'Admin hồ sơ đã lập chứng từ đợt thanh toán. Kế toán đối chiếu sao kê/chứng từ trước khi xác nhận.'}))changed=true;
    }
    if(status==='Đã xác nhận'&&was!==status){let t=state.tasks.find(t=>t.autoKey==='receipt-confirm-'+r.id);if(t&&!t.done){t.done=true;t.completedAt=now();t.completedBy=me();log('Phiếu thu đã xác nhận; tự hoàn thành nhiệm vụ',t.id);changed=true;}}
    if(status==='Đã huỷ'&&was!==status){let t=state.tasks.find(t=>t.autoKey==='receipt-confirm-'+r.id);if(t&&!t.done){t.done=true;t.completedAt=now();changed=true;}}
    f.receipts[r.id]=status;
   });
  }finally{syncing=false;}return changed;
 };
 init();
 // save() is a const in the legacy core. Intercept its sync callback, then persist the
 // reconciled state (including generated records) before the actual network sync.
 if(window.GokuSync){const old=window.GokuSync.changed;window.GokuSync.changed=function(){reconcile();if(G.mode!=='server'){try{localStorage.setItem(G.key||'goku-crm-v15',JSON.stringify(state));}catch(e){}}return old.apply(this,arguments);};}
 function flush(){reconcile();save();render();}
 let tab='mine',query='',filterOwner='',filterStatus='all',group='none',sort='due',collapsed={},activeList='all';
 const shortDate=s=>{if(!s)return '—';const m=txt(s).slice(0,10).split('-');return m.length===3?m[2]+'/'+m[1]+'/'+m[0]:s;};
 const dateFlag=t=>!t.done&&t.due&&txt(t.due).slice(0,10)<isoDay();
 const canEditTask=t=>role()==='admin'||isManager()||t?.createdBy===me()||t?.owners?.includes(me())||t?.sales===me()||t?.ownerRole===role();
 const match=t=>{
  const owner=Array.isArray(t.owners)?t.owners:[t.sales].filter(Boolean);
  if(activeList!=='all'&&t.listId!==activeList)return false;
  if(tab==='activity')return false;
  if(tab==='done'&&!t.done)return false;
  if(tab==='open'&&t.done)return false;
  if(tab==='mine'&&!owner.includes(me())&&t.ownerRole!==role())return false;
  if(tab==='created'&&t.createdBy!==me())return false;
  if(tab==='assigned'&&t.createdBy!==me())return false;
  if(filterOwner&&!owner.includes(filterOwner)&&t.ownerRole!==filterOwner)return false;
  if(filterStatus==='overdue'&&!dateFlag(t))return false;
  if(filterStatus==='today'&&(!t.due||txt(t.due).slice(0,10)!==isoDay()))return false;
  if(query&&!([t.text,t.notes,t.sales,linkName[t.refType],t.refId,t.listId].join(' ').toLowerCase().includes(query.toLowerCase())))return false;
  return true;
 };
 const sorted=items=>items.sort((a,b)=>sort==='name'?txt(a.text).localeCompare(txt(b.text),'vi'):sort==='priority'?prio(b)-prio(a):sort==='newest'?txt(b.createdAt).localeCompare(txt(a.createdAt)):txt(a.due||'9999').localeCompare(txt(b.due||'9999')));
 const prio=t=>t.priority==='Khẩn'?3:t.priority==='Cao'?2:t.priority==='Bình thường'?1:0;
 const ownerOptions=()=>[...new Set(state.tasks.flatMap(t=>[...(t.owners||[]),t.ownerRole||'']).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'vi'));
 const filterB=(label,fn)=>'<button class="v35-quick '+(fn?'selected':'')+'" type="button">'+label+'</button>';
 function tasksPage35(){init();const rows=sorted(state.tasks.filter(match));
  const counts=(tab)=>state.tasks.filter(t=>tab==='done'?t.done:!t.done).length;
  const subTitle={all:'Tất cả tác vụ',open:'Đang thực hiện',mine:'Tác vụ của tôi',created:'Đã tạo',assigned:'Đã chỉ định',done:'Đã hoàn thành',activity:'Hoạt động'}[tab]||'Tất cả tác vụ';
  const section=(arr,title)=>'<div class="v35-group-title" onclick="v35ToggleGroup(\''+E(title).replace(/'/g,'')+'\')"><span>▾</span> '+E(title)+' <small>'+arr.length+' tác vụ</small></div>'+(collapsed[title]?'':arr.map(row).join(''));
  const listRows=tab==='activity'?state.v35Audit.slice(0,100).map(a=>'<div class="v35-history"><strong>'+E(a.actor)+'</strong><small>'+new Date(a.at).toLocaleString('vi-VN')+'</small><p>'+E(a.text)+'</p></div>').join(''):group==='list'?state.v35Lists.filter(l=>rows.some(t=>t.listId===l.id)).map(l=>section(rows.filter(t=>t.listId===l.id),l.name)).join(''):rows.map(row).join('');
  return '<div class="v35-shell"><aside class="v35-tasknav"><div class="v35-tasknav-head"><b>☷　Nhiệm vụ</b><button title="Tạo nhóm" onclick="v35NewList()">＋</button></div>'+[
   ['all','☷','Tất cả tác vụ'],['activity','◷','Hoạt động'],['mine','♙','Đã sở hữu'],['created','♧','Đã tạo'],['assigned','♙','Đã chỉ định'],['open','◷','Đang thực hiện'],['done','✓','Đã hoàn thành']].map(x=>'<button class="v35-navlink '+(tab===x[0]?'on':'')+'" onclick="v35SetTab(\''+x[0]+'\')"><span>'+x[1]+'</span>'+x[2]+'</button>').join('')+'<div class="v35-navdiv">Danh sách tác vụ <button title="Tạo nhóm" onclick="v35NewList()">＋</button></div>'+state.v35Lists.map(l=>'<button class="v35-navlink '+(activeList===l.id?'on':'')+'" onclick="v35List(\''+E(l.id)+'\')"><span>▦</span>'+E(l.name)+'</button>').join('')+'</aside><section class="v35-taskmain"><div class="v35-tasktitle"><div><h1>'+E(subTitle)+'</h1><small>'+rows.length+' tác vụ · '+counts('open')+' chưa hoàn thành</small></div><button class="btn" onclick="v35NewTask()">＋ Nhiệm vụ mới ▾</button></div><div class="v35-filters"><input aria-label="Tìm tác vụ" class="field" placeholder="⌕ Tìm tác vụ" value="'+E(query)+'" oninput="v35Search(this.value)"><select aria-label="Lọc trạng thái" class="field" onchange="v35Status(this.value)"><option value="all">Tất cả trạng thái</option><option value="today" '+(filterStatus==='today'?'selected':'')+'>Hôm nay</option><option value="overdue" '+(filterStatus==='overdue'?'selected':'')+'>Quá hạn</option></select><select class="field" aria-label="Chủ sở hữu" onchange="v35Owner(this.value)"><option value="">Tất cả người phụ trách</option>'+ownerOptions().map(o=>'<option value="'+E(o)+'" '+(filterOwner===o?'selected':'')+'>'+E(o)+'</option>').join('')+'</select><select class="field" aria-label="Sắp xếp" onchange="v35Sort(this.value)"><option value="due" '+(sort==='due'?'selected':'')+'>Ngày đến hạn</option><option value="newest" '+(sort==='newest'?'selected':'')+'>Mới nhất</option><option value="priority" '+(sort==='priority'?'selected':'')+'>Ưu tiên</option><option value="name" '+(sort==='name'?'selected':'')+'>Tên tác vụ</option></select><select class="field" aria-label="Phân nhóm" onchange="v35Group(this.value)"><option value="none">Không phân nhóm</option><option value="list" '+(group==='list'?'selected':'')+'>Theo danh sách</option></select><button class="ghost" onclick="v35SetTab(\'open\')">☷ Đang làm</button></div><div class="v35-tablewrap"><div class="v35-gridhead"><span>Tiêu đề tác vụ</span><span>Chủ sở hữu</span><span>Thời gian bắt đầu</span><span>Ngày đến hạn</span><span>Liên kết</span></div><div class="v35-gridbody">'+(listRows||'<div class="v35-empty">Không có nhiệm vụ phù hợp. Nhấn “Nhiệm vụ mới” để bắt đầu.</div>')+'</div></div></section></div>';
 }
 function row(t){const owners=(t.owners?.length?t.owners:[t.sales].filter(Boolean));const total=t.subtasks?.length||0,done=(t.subtasks||[]).filter(s=>s.done).length;
  return '<div class="v35-taskrow '+(t.done?'isdone':'')+'"><div class="v35-namecol"><input title="Đánh dấu hoàn thành" class="v35-check" type="checkbox" '+(t.done?'checked':'')+' onchange="v35Done(\''+E(t.id)+'\')"/><button class="v35-taskname" onclick="v35OpenTask(\''+E(t.id)+'\')">'+E(t.text)+'</button>'+(total?'<small class="v35-progress">▤ '+done+'/'+total+'</small>':'')+(t.comments?.length?'<small class="v35-progress">▢ '+t.comments.length+'</small>':'')+(t.priority==='Cao'||t.priority==='Khẩn'?'<span class="v35-priority">'+E(t.priority)+'</span>':'')+'</div><span class="v35-owners">'+(owners.length?owners.map(x=>'<span class="v35-person">'+E(x)+'</span>').join(''):(t.ownerRole?'<span class="v35-role">'+E({accountant:'Phòng Kế toán',project_admin:'Admin hồ sơ',account_lead:'Trưởng phòng Account'}[t.ownerRole]||t.ownerRole)+'</span>':'<span class="v35-unassigned">+ Giao việc</span>'))+'</span><span class="v35-cell">'+shortDate(t.start)+'</span><span class="v35-cell '+(dateFlag(t)?'v35-overdue':'')+'">'+(t.due?shortDate(t.due):'—')+'</span><span class="v35-cell">'+(t.refType?'<button class="v35-ref" onclick="v35Link(\''+E(t.refType)+'\',\''+E(t.refId)+'\')">'+E(linkName[t.refType]||t.refType)+'</button>':'—')+'</span></div>';
 }
 let selected=null;
 function options(list,v){return list.map(x=>'<option value="'+E(x.id||x)+'" '+(txt(x.id||x)===txt(v)?'selected':'')+'>'+E(x.name||x)+'</option>').join('');}
 const roleChoices=[['','— Không chỉ định theo vai trò —'],['sales','Sales'],['mkt_staff','Nhân viên Marketing'],['mkt_lead','Trưởng phòng Marketing'],['project_admin','Admin hồ sơ'],['accountant','Kế toán'],['account_lead','Trưởng phòng Account'],['production_lead','Trưởng phòng Sản xuất']];
 function taskModal(id){init();let t=id?state.tasks.find(x=>txt(x.id)===txt(id)):null;selected=id||null;
  const refType=t?.refType||'', ref=t?.refId||'';
  const owners=t?.owners||[];const s=(t?.subtasks||[]).map((x,i)=>'<label class="v35-sub"><input type="checkbox" '+(x.done?'checked':'')+' onchange="v35Sub(\''+E(t.id)+'\','+i+',this.checked)"/> '+E(x.text)+'</label>').join('');
  const history=(t?.comments||[]).map(x=>'<div class="v35-history"><strong>'+E(x.by)+'</strong><small>'+new Date(x.at).toLocaleString('vi-VN')+'</small><p>'+E(x.text)+'</p></div>').join('');
  G.modal('<div class="v35-dialog"><div class="between"><div><span class="eyebrow">NHIỆM VỤ · '+(t?'CHI TIẾT':'TẠO MỚI')+'</span><h2>'+(t?'Chỉnh sửa nhiệm vụ':'Tạo nhiệm vụ')+'</h2></div><button class="ghost" onclick="v35Close()">✕</button></div><div class="v35-modal-grid"><label class="full">Tên nhiệm vụ<input class="field" id="v35_title" value="'+E(t?.text||'')+'" placeholder="Nhập việc cần làm"></label><label>Danh sách<select class="field" id="v35_list">'+options(state.v35Lists,t?.listId||(activeList==='all'?'general':activeList))+'</select></label><label>Ưu tiên<select class="field" id="v35_priority">'+options(['Bình thường','Cao','Khẩn'],t?.priority||'Bình thường')+'</select></label><label>Người phụ trách (phân tách bằng dấu phẩy)<input class="field" id="v35_owners" value="'+E(owners.join(', '))+'" placeholder="VD: Nguyễn Mai, Lê Hà"></label><label>Giao theo vai trò<select class="field" id="v35_role">'+roleChoices.map(x=>'<option value="'+x[0]+'" '+(x[0]===txt(t?.ownerRole)?'selected':'')+'>'+x[1]+'</option>').join('')+'</select></label><label>Ngày bắt đầu<input type="datetime-local" class="field" id="v35_start" value="'+E(t?.start||'')+'"></label><label>Hạn hoàn thành<input type="datetime-local" class="field" id="v35_due" value="'+E(t?.due||'')+'"></label><label>Liên kết hồ sơ<select class="field" id="v35_refType" onchange="v35ChangeRef(this.value)">'+[['','— Không liên kết —'],...Object.entries(linkName)].map(x=>'<option value="'+x[0]+'" '+(x[0]===refType?'selected':'')+'>'+x[1]+'</option>').join('')+'</select></label><label>Chọn hồ sơ<select class="field" id="v35_refId">'+refOptions(refType,ref)+'</select></label><label class="full">Mô tả<textarea rows="3" class="field" id="v35_notes" placeholder="Hướng dẫn, kết quả cần bàn giao...">'+E(t?.notes||'')+'</textarea></label></div>'+(t?'<div class="v35-dialog-section"><strong>Tác vụ con</strong><div>'+s+'</div><div class="v35-inputrow"><input class="field" id="v35_subtext" placeholder="Thêm tác vụ con"><button class="ghost" onclick="v35AddSub(\''+E(t.id)+'\')">＋ Thêm</button></div></div><div class="v35-dialog-section"><strong>Bình luận và hoạt động</strong>'+history+'<div class="v35-inputrow"><input class="field" id="v35_comment" placeholder="Bình luận / cập nhật tiến độ"><button class="ghost" onclick="v35Comment(\''+E(t.id)+'\')">Gửi</button></div></div>':'')+'<div class="v35-modal-actions">'+(t?'<button class="ghost" onclick="v35DeleteTask(\''+E(t.id)+'\')">Xóa nhiệm vụ</button>':'')+'<button class="btn" onclick="v35SaveTask(\''+E(t?.id||'')+'\')">'+(t?'Lưu thay đổi':'Tạo nhiệm vụ')+'</button></div></div>');
 }
 function refOptions(refType,selected){let a=[];if(refType==='lead')a=state.leads||[];if(refType==='deal')a=state.deals||[];if(refType==='project')a=state.projects||[];if(refType==='contract')a=state.contracts||[];if(refType==='receipt')a=state.receipts||[];if(refType==='marketing')a=state.v2Mkt?.plans||[];
 return '<option value="">— Chọn —</option>'+a.map(x=>'<option value="'+E(x.id)+'" '+(txt(x.id)===txt(selected)?'selected':'')+'>'+E(x.code||x.title||x.name||x.text||x.id)+'</option>').join('');}
 function projectPage(){init();return '<div class="hrow"><div><div class="eyebrow">QUẢN TRỊ DỰ ÁN</div><h1 class="title">Dự án</h1><p class="sub">Từ Cơ hội đã chốt → hồ sơ hợp đồng → Account bàn giao cho Sản xuất. Chi tiết triển khai dự án sẽ được bổ sung theo quy trình Goku ở phiên bản sau.</p></div><button class="btn" onclick="v35NewProject()">＋ Thêm dự án</button></div><div class="cards" style="margin:18px 0"><div class="card"><small>Tổng dự án</small><h2>'+state.projects.length+'</h2></div><div class="card"><small>Chờ hợp đồng</small><h2>'+state.projects.filter(p=>p.status==='Chờ hợp đồng').length+'</h2></div><div class="card"><small>Chờ triển khai</small><h2>'+state.projects.filter(p=>p.status==='Chờ triển khai').length+'</h2></div></div><div class="card"><div class="tblwrap"><table class="tbl"><thead><tr><th>Mã dự án</th><th>Tên / Khách hàng</th><th>Cơ hội</th><th>Hợp đồng</th><th>Account</th><th>Trạng thái</th><th></th></tr></thead><tbody>'+(state.projects.length?state.projects.map(p=>'<tr><td><strong>'+E(p.code||'')+'</strong></td><td><strong>'+E(p.name)+'</strong><small class="v35-muted" style="display:block">'+E(p.customer)+'</small></td><td>'+(p.dealId?'<button class="ghost" onclick="v35Link(\'deal\',\''+E(p.dealId)+'\')">Mở cơ hội ↗</button>':'—')+'</td><td>'+(p.contractId?'<button class="ghost" onclick="v35Link(\'contract\',\''+E(p.contractId)+'\')">Mở HĐ ↗</button>':'—')+'</td><td>'+E(p.account||'Chưa phân công')+'</td><td><span class="tag">'+E(p.status||'Chờ hợp đồng')+'</span></td><td><button class="ghost" onclick="v35EditProject(\''+E(p.id)+'\')">Cập nhật</button></td></tr>').join(''):'<tr><td colspan="7"><div class="v35-empty">Chưa có dự án. Cơ hội chuyển sang “Chốt” sẽ tự tạo dự án.</div></td></tr>')+'</tbody></table></div></div>';
 }
 window.v35SetTab=v=>{tab=v;activeList='all';render();};window.v35List=v=>{activeList=v;tab='all';render();};window.v35Search=v=>{query=v;const active=document.activeElement;const pos=active?.selectionStart;render();let input=document.querySelector('.v35-filters input');if(input){input.focus();try{input.setSelectionRange(pos,pos)}catch(e){}}};window.v35Status=v=>{filterStatus=v;render();};window.v35Owner=v=>{filterOwner=v;render();};window.v35Sort=v=>{sort=v;render();};window.v35Group=v=>{group=v;render();};window.v35ToggleGroup=v=>{collapsed[v]=!collapsed[v];render();};
 window.v35NewTask=()=>taskModal(null);window.v35OpenTask=id=>taskModal(id);window.v35Close=()=>G.closeModal();window.v35ChangeRef=v=>{const s=document.getElementById('v35_refId');if(s)s.innerHTML=refOptions(v,'');};
 window.v35SaveTask=id=>{
  const get=k=>document.getElementById('v35_'+k)?.value||'';const title=get('title').trim();if(!title){notice('Cần nhập tên nhiệm vụ');return;}
  const t=id?state.tasks.find(x=>txt(x.id)===txt(id)):null;if(t&&!canEditTask(t)){notice('Bạn không có quyền sửa nhiệm vụ này');return;}
  const owners=get('owners').split(',').map(x=>x.trim()).filter(Boolean);
  const f={text:title,listId:get('list'),priority:get('priority'),owners,sales:owners[0]||'',ownerRole:get('role'),start:get('start'),due:get('due'),refType:get('refType'),refId:get('refId'),notes:get('notes')};
  if(t){Object.assign(t,f,{updatedBy:me(),updatedAt:now()});log('Cập nhật nhiệm vụ: '+title,t.id);}else task(f);
  G.closeModal();flush();notice(id?'Đã lưu nhiệm vụ':'Đã tạo nhiệm vụ');
 };
 window.v35Done=id=>{const t=state.tasks.find(x=>txt(x.id)===txt(id));if(!t||!canEditTask(t)){notice('Bạn không có quyền cập nhật tác vụ');render();return;}if(t.autoKey?.startsWith('receipt-confirm-')){notice('Việc xác nhận Phiếu thu chỉ tự hoàn thành khi Kế toán xác nhận khoản đã thu.');render();return;}t.done=!t.done;t.completedBy=t.done?me():'';t.completedAt=t.done?now():'';log((t.done?'Hoàn thành':'Mở lại')+' nhiệm vụ',t.id);flush();};
 window.v35AddSub=id=>{let t=state.tasks.find(x=>txt(x.id)===txt(id)),v=document.getElementById('v35_subtext')?.value.trim();if(!t||!v||!canEditTask(t))return;t.subtasks ||= [];t.subtasks.push({id:taskId(),text:v,done:false});log('Thêm tác vụ con',id);G.closeModal();flush();taskModal(id);};
 window.v35Sub=(id,i,checked)=>{let t=state.tasks.find(x=>txt(x.id)===txt(id));if(!t||!canEditTask(t))return;t.subtasks[i].done=checked;log('Cập nhật tác vụ con',id);G.closeModal();flush();taskModal(id);};
 window.v35Comment=id=>{let t=state.tasks.find(x=>txt(x.id)===txt(id)),v=document.getElementById('v35_comment')?.value.trim();if(!t||!v)return;t.comments ||= [];t.comments.push({id:taskId(),at:now(),by:me(),text:v});log('Bình luận tác vụ',id);G.closeModal();flush();taskModal(id);};
 window.v35DeleteTask=id=>{const t=state.tasks.find(x=>txt(x.id)===txt(id));if(!t||!canEditTask(t))return;if(t.autoKey){notice('Nhiệm vụ do quy trình tạo: hãy hoàn thành hoặc cập nhật trạng thái thay vì xóa');return;}G.ask('Xóa nhiệm vụ này?',{ok:'Xóa',danger:true}).then(ok=>{if(!ok)return;state.tasks=state.tasks.filter(x=>txt(x.id)!==txt(id));G.closeModal();flush();});};
 window.v35NewList=()=>{G.ask('Tên danh sách tác vụ mới:',{title:'Tạo danh sách',input:'',ok:'Tạo'}).then(name=>{if(!name||!txt(name).trim())return;state.v35Lists.push({id:'list_'+Date.now().toString(36),name:txt(name).trim(),dept:'all'});flush();});};
 window.v35Link=(type,id)=>{if(type==='lead'||type==='deal'){page=type==='lead'?'leads':'deals';drawer={type,id:Number(id)};render();return;}if(type==='contract'){window.g32OpenContract?.(id);return;}if(type==='receipt'){page='receipts';window.g32OpenReceipt?.(id);return;}if(type==='project'){page='projects';render();return;}if(type==='marketing'){goto('marketing');return;}};
 window.v35NewProject=()=>{G.ask('Tên dự án:',{title:'Tạo dự án',input:'',ok:'Tạo'}).then(name=>{if(!name||!txt(name).trim())return;state.projects.unshift({id:taskId(),code:'DA-'+Date.now().toString().slice(-7),name:txt(name).trim(),customer:'',dealId:'',contractId:'',account:'',production:'',status:'Mới',createdAt:now(),createdBy:me()});flush();});};
 window.v35EditProject=id=>{const p=state.projects.find(x=>txt(x.id)===txt(id));if(!p)return;G.modal('<div class="v35-dialog"><div class="between"><h2>'+E(p.code)+'</h2><button class="ghost" onclick="v35Close()">✕</button></div><label class="g32-label">Tên dự án<input class="field" id="v35p_name" value="'+E(p.name)+'"></label><label class="g32-label">Khách hàng<input class="field" id="v35p_customer" value="'+E(p.customer)+'"></label><label class="g32-label">Account phụ trách<input class="field" id="v35p_account" value="'+E(p.account)+'"></label><label class="g32-label">Bộ phận sản xuất<input class="field" id="v35p_prod" value="'+E(p.production)+'"></label><label class="g32-label">Trạng thái<select id="v35p_status" class="field">'+options(['Mới','Chờ hợp đồng','Chờ triển khai','Đang triển khai','Hoàn thành'],p.status)+'</select></label><div class="v35-modal-actions"><button class="btn" onclick="v35SaveProject(\''+E(p.id)+'\')">Lưu dự án</button></div></div>');};
 window.v35SaveProject=id=>{const p=state.projects.find(x=>txt(x.id)===txt(id));if(!p)return;const x=k=>document.getElementById('v35p_'+k)?.value||'';Object.assign(p,{name:x('name'),customer:x('customer'),account:x('account'),production:x('prod'),status:x('status'),updatedAt:now()});G.closeModal();flush();};
 // Keep the existing task button and dashboard Goku Bell count in sync with the new data source.
 window.tasksPage=tasksPage35;
 // Source of truth for Goku Bell is exactly the incomplete worklist (per role), not legacy calendar reminders.
 v2TaskListForAssistant=function(){const r=role(),n=me();/* V5.2: chỉ việc được giao cho chính mình – kể cả Quản trị, Sales Director */return stateTask().filter(t=>!t.done && (G.isMyTask?G.isMyTask(t):((t.owners||[]).includes(n)||t.sales===n))).map(t=>({text:t.text,due:t.due||''}));};
 window.GokuWorkflowV35={init,reconcile,createTask:task,createContractDraft:oneDraft,createProject:oneProject};
 G.afterRender=G.afterRender||[];
 G.afterRender.push(()=>{
   const side=document.querySelector('.side');if(side&&!side.querySelector('.v35-project-nav')){
     const b=document.createElement('button');b.className='nav v35-project-nav '+(page==='projects'?'active':'');b.innerHTML='<span class="navicon">▣</span><span>Dự án</span><span class="navBadge">'+state.projects.length+'</span>';b.onclick=()=>goto('projects');
     const btn=[...side.querySelectorAll('.nav')].find(x=>x.textContent.includes('Hợp đồng'));if(btn && btn.parentNode)btn.parentNode.insertBefore(b,btn);else side.appendChild(b);
   }
   if(page==='projects'){const main=document.querySelector('main .content');if(main)main.innerHTML=projectPage();}
   if(page==='tasks'){document.querySelector('main .content')?.classList.add('v35-task-content');}
 });
})();
