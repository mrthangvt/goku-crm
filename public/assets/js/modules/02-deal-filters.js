(function(){
  // ---- State bootstrap ----
  window.dealBrandFilter = window.dealBrandFilter || 'Tất cả thương hiệu';
  window.dealServiceFilter = window.dealServiceFilter || 'Tất cả dịch vụ';
  window.dealOwnerFilter = window.dealOwnerFilter || 'Người phụ trách';
  window.dealYearFilter = window.dealYearFilter || 'Tất cả năm';
  window.dealStatusFilter = window.dealStatusFilter || 'Tất cả trạng thái';
  const MENU_ITEMS=['Tổng quan','Khách hàng','Người liên hệ','Lead Marketing','Cơ hội','Hợp đồng','Phiếu thu','Việc cần làm','Thông báo','Phòng Marketing','Báo cáo','Cấu hình'];
  state.menuVisibility ||= {};
  MENU_ITEMS.forEach(x=>{ if(!(x in state.menuVisibility)) state.menuVisibility[x]=true; });
  state.services ||= ['Chụp ảnh','Quay phim','Tour 360','Dựng 3D','UE','Website','VR Tour'];
  state.assistantConfig ||= {salesName:'Trường Thắng', snoozeMinutes:5, enabled:true, move:true};
  state.v2Mkt ||= {tasks:[],plans:[],goals:[]};
  state.v2Mkt.forms ||= [
    {id:9401,name:'Form tư vấn Tour 360',brand:'Goku',page:'https://goku.agency/tour-360',fields:['Họ tên','Số điện thoại','Email','Tên công ty','Nhu cầu'],target:'Đổ Lead về CRM · Sales phụ trách',status:'Đang dùng'},
    {id:9402,name:'Form nhận brief Nhiếp ảnh Kiến trúc',brand:'Kame',page:'https://kame.asia/lien-he',fields:['Họ tên','Email','Dự án','Nội dung cần tư vấn'],target:'Đổ Lead về CRM · Marketing sàng lọc',status:'Bản nháp'}
  ];
  // normalize deals
  const inferService=n=>{
    n=(n||'').toLowerCase();
    if(n.includes('360')) return 'Tour 360';
    if(n.includes('website')) return 'Website';
    if(n.includes('3d')) return 'Dựng 3D';
    if(n.includes('quay')||n.includes('phim')) return 'Quay phim';
    if(n.includes('ue')) return 'UE';
    return 'Chụp ảnh';
  };
  const inferBrand=n=> (String(n||'').toLowerCase().includes('kame')?'Kame':'Goku');
  let maxQuote = state.quoteSeq || 3800;
  (state.deals||[]).forEach((d,i)=>{
    if(d.quote){ const m=String(d.quote).match(/(\d+)/); if(m) maxQuote=Math.max(maxQuote, +m[1]); }
    d.service ||= inferService(d.name);
    d.brand ||= inferBrand(d.name+' '+d.customer);
    d.year ||= '2026';
    d.status ||= 'Brief';
    d.quote ||= 'QUOTE'+String(3801+i);
  });
  maxQuote = Math.max(maxQuote, ...state.deals.map(d=>+(String(d.quote).match(/(\d+)/)||['',0])[1]));
  state.quoteSeq = maxQuote;
  save();

  function nextQuote(){ state.quoteSeq=(state.quoteSeq||3800)+1; return 'QUOTE'+state.quoteSeq; }
  function statusClass(s){
    return s==='Brief'?'v21-s-brief':s==='Báo giá'?'v21-s-bao':s==='Chờ chốt'?'v21-s-cho':s==='Chốt'?'v21-s-chot':s==='Hoàn thành'?'v21-s-hoanthanh':s==='Pending'?'v21-s-pending':s==='Thất bại'?'v21-s-fail':'v21-s-pending';
  }
  function statusTag(s){ return `<span class="v21-status ${statusClass(s)}">${esc(s)}</span>`; }
  function unique(arr){ return [...new Set(arr.filter(Boolean))]; }

  // ---- functional overrides ----
  window.searchAll = function(q){
    let box=$('#searchResults'); if(!box) return; const term=q.trim().toLocaleLowerCase('vi');
    if(term.length<1){ box.innerHTML=''; return; }
    let dealData=(state.deals||[]).map(d=>({type:'deal',id:d.id,label:d.name,meta:`${d.quote||''} · ${d.customer||''} · ${d.sales||''} · ${d.service||''}`}));
    let leadData=(state.leads||[]).map(l=>({type:'lead',id:l.id,label:l.name,meta:`${l.person||''} · ${l.phone||''} · ${l.source||''} · ${l.sales||'Chưa giao'}`}));
    let data=[...dealData,...leadData].filter(x=>(x.label+' '+x.meta+' '+x.id).toLocaleLowerCase('vi').includes(term)).slice(0,12);
    box.innerHTML=`<div class="searchResults">${data.length?data.map(x=>`<button class="searchHit" onclick="openItem('${x.type}',${x.id})"><strong>${esc(x.label)}</strong><small>${esc(x.meta)}</small></button>`).join(''):'<div class="empty">Không tìm thấy kết quả trong dữ liệu demo.</div>'}</div>`;
  };

  window.filteredList = function(kind){
    if(kind==='deal') return state.deals.filter(x=>{
      return filt(x)
        && (dealBrandFilter==='Tất cả thương hiệu'||x.brand===dealBrandFilter)
        && (dealServiceFilter==='Tất cả dịch vụ'||x.service===dealServiceFilter)
        && (dealOwnerFilter==='Người phụ trách'||x.sales===dealOwnerFilter)
        && (dealYearFilter==='Tất cả năm'||String(x.year)===String(dealYearFilter))
        && (dealStatusFilter==='Tất cả trạng thái'||x.status===dealStatusFilter);
    });
    return state.leads.filter(x=>filt(x) && (sourceFilter==='Tất cả nguồn'||x.source===sourceFilter) && (leadQuickFilter==='Tất cả' || (leadQuickFilter==='Lead nóng'?x.score>=75:x.bucket===leadQuickFilter)));
  };

  window.dealsTable = function(arr){ return `<div class="tblwrap"><table class="tbl"><thead><tr><th>STT</th><th>Quote</th><th>Dịch vụ</th><th>Cơ hội</th><th>Thương hiệu</th><th>Khách hàng</th><th>Sales</th><th>Trạng thái</th><th>Trước VAT</th><th>Ghi chú</th></tr></thead><tbody>${arr.map((d,i)=>`<tr class="click" onclick="openItem('deal',${d.id})"><td>${i+1}</td><td class="v21-col-quote">${esc(d.quote||'')}</td><td>${esc(d.service||'')}</td><td><strong>${esc(d.name)}</strong></td><td><span class="tag ${d.brand==='Kame'?'gold':'green'}">${esc(d.brand||'Goku')}</span></td><td>${esc(d.customer||'')}</td><td>${esc(d.sales||'')}</td><td>${statusTag(d.status)}</td><td>${money(d.price||0)}</td><td>${(d.notes||[]).length?`<span class="drawnote">${d.notes.length}</span>`:'—'}</td></tr>`).join('')}</tbody></table></div>`; };

  window.leadTable = function(arr){ return `<div class="tblwrap"><table class="tbl"><thead><tr><th>STT</th><th>Khách hàng / Liên hệ</th><th>Nguồn / Chiến dịch</th><th>Nhu cầu</th><th>Chất lượng</th><th>Bộ lọc</th><th>Trạng thái</th><th>Sales phụ trách</th><th>Ghi chú</th><th>Lịch hẹn</th></tr></thead><tbody>${arr.map((l,i)=>`<tr class="click" onclick="openItem('lead',${l.id})"><td>${i+1}</td><td><strong>${esc(l.name)}</strong><span class="subrow">${esc(l.person)} · ${esc(l.phone)}</span></td><td>${esc(l.source)}<span class="subrow">${esc(l.campaign||'—')}</span></td><td>${esc(l.service)}</td><td><span class="${badgeClass(leadQualityLabel(l.score))}">${leadQualityLabel(l.score)}</span><span class="subrow">${l.score}/100</span></td><td><span class="${badgeClass(l.bucket)}">${esc(l.bucket)}</span></td><td><span class="${badgeClass(l.status)}">${esc(l.status)}</span></td><td>${esc(l.sales||'Chưa giao')}</td><td>${l.note?.length?`<span class="drawnote">${l.note.length}</span>`:'—'}</td><td>${nextTaskTextForLead(l.id)}</td></tr>`).join('')}</tbody></table></div>`; };

  window.listing = function(kind){
    let isLead=kind==='lead', raw=isLead?state.leads:state.deals, arr=filteredList(kind);
    let groups=isLead?['Chờ Sales nhận','Đang sàng lọc','Đang liên hệ','Nuôi dưỡng','Đã chuyển đổi','Không phù hợp']:['Brief','Báo giá','Chờ chốt','Chốt','Hoàn thành','Pending','Thất bại'];
    return `<div class="hrow"><div><h1 class="title">${isLead?'Lead Marketing':'Cơ hội kinh doanh'}</h1><p class="sub">${isLead?'Tiếp nhận, sàng lọc và phân công khách hàng tiềm năng':'Quản lý cơ hội, mã Quote, thương hiệu, Project và điều kiện chuyển trạng thái'}</p></div><div class="tools">${isLead?'<button class="ghost" onclick="reset()">↻ Khôi phục demo</button>':''}<button class="btn" onclick="openNew('${kind}')">+ ${isLead?'Thêm Lead':'Tạo cơ hội'}</button></div></div><div class="card" style="margin-top:20px">${isLead?`<div class="cards" style="margin-top:0;margin-bottom:18px;grid-template-columns:repeat(4,minmax(0,1fr))">${card('Tổng Lead',raw.filter(filt).length,'Tất cả nguồn Marketing','◎')}${card('Lead nóng',raw.filter(x=>filt(x)&&x.score>=75).length,'Chuyển Sales ưu tiên','🔥')}${card('Đã phân công Sales',raw.filter(x=>filt(x)&&x.sales&&x.sales!=='Marketing').length,'Theo người phụ trách','👤')}${card('Đã chuyển đổi',raw.filter(x=>filt(x)&&x.status==='Đã chuyển đổi').length,'Liên kết cơ hội kinh doanh','↗')}</div>`:''}
    <div class="v21-listTools"><div class="left">${isLead?`<select class="field" onchange="sourceFilter=this.value;render()">${opt(['Tất cả nguồn',...new Set([...(window.gokuLeadSources?gokuLeadSources():[]),...state.leads.map(l=>l.source)])],sourceFilter)}</select><select class="field" onchange="chooseSale(this.value)">${opt(['Tất cả Sales',...sales()],saleFilter)}</select>`:`<select class="field" onchange="dealBrandFilter=this.value;render()">${opt(['Tất cả thương hiệu',...unique(state.deals.map(d=>d.brand))],dealBrandFilter)}</select><select class="field" onchange="dealServiceFilter=this.value;render()">${opt(['Tất cả dịch vụ',...unique(state.deals.map(d=>d.service))],dealServiceFilter)}</select><select class="field" onchange="dealOwnerFilter=this.value;render()">${opt(['Người phụ trách',...state.sales.filter(x=>x!=='Tất cả Sales')],dealOwnerFilter)}</select><select class="field" onchange="dealYearFilter=this.value;render()">${opt(['Tất cả năm',...unique(state.deals.map(d=>String(d.year||'2026')))],dealYearFilter)}</select><select class="field" onchange="dealStatusFilter=this.value;render()">${opt(['Tất cả trạng thái',...unique(state.deals.map(d=>d.status))],dealStatusFilter)}</select>`}</div><div class="right"><button class="ghost ${view==='list'?'on':''}" onclick="switchView('list')">☷ Danh sách</button><button class="ghost ${view==='kanban'?'on':''}" onclick="switchView('kanban')">▦ Kanban</button></div></div>
    ${isLead?leadFiltersBar(raw.filter(filt)):''}
    <div id="listbody">${view==='list'?(isLead?leadTable(arr):dealsTable(arr)):`<div class="kan v21-k-wrap">${groups.map(g=>`<div class="kan_col"><div class="between"><strong>${g}</strong><span class="tag">${arr.filter(x=>x.status===g).length}</span></div>${arr.filter(x=>x.status===g).map(x=>`<div class="mini" onclick="openItem('${kind}',${x.id})"><strong>${esc(isLead?x.name:x.quote+' · '+x.name)}</strong><div class="legend">${esc(isLead?x.source:(x.brand||'Goku')+' · '+(x.customer||''))}</div><div style="margin-top:8px">${isLead?`<span class="${badgeClass(x.bucket)}">${esc(x.bucket)}</span>`:statusTag(x.status)}</div><div class="between" style="margin-top:10px"><span class="tag">${esc(x.sales||'Chưa giao')}</span>${(isLead?x.note:x.notes).length?`<span class="drawnote">${(isLead?x.note:x.notes).length}</span>`:''}</div></div>`).join('')}</div>`).join('')}</div>`}</div><div class="legend" style="margin-top:13px">${arr.length} bản ghi · Nhấp một dòng để mở chi tiết</div></div>`;
  };

  const _openNew = window.openNew;
  window.openNew = function(type){
    if(type==='deal'){
      let id=Date.now();
      state.deals.unshift({id,quote:nextQuote(),name:'Cơ hội mới',customer:'',sales:'Phạm Tiến Sỹ',status:'Brief',service:'Chụp ảnh',brand:'Goku',year:'2026',price:0,vat:'8',notes:[]});
      save(); drawer={type:'deal',id}; page='deals'; render(); return;
    }
    return _openNew(type);
  };

  // Marketing Contact Forms
  const _v2MarketingPage = window.v2MarketingPage;
  window.v2MarketingPage = function(){const m=state.v2Mkt,assigned=v2MktVisibleTasks(),todo=assigned.filter(t=>t.status!=='Hoàn thành'),pending=m.plans.filter(x=>x.status==='Chờ duyệt').length,ls=state.leads||[];
    return `<div class="hrow"><div><div class="eyebrow">MARKETING WORKSPACE · V2.1</div><h1 class="title">Quản trị Phòng Marketing</h1><p class="sub">Giao việc, lập và duyệt kế hoạch, quản lý mục tiêu và tạo form liên hệ đổ Lead về CRM.</p></div><span class="v2-access">🔒 Chỉ tài khoản Marketing được phân quyền</span></div>
    <div class="cards v2-metrics">${v2Metric('Lead từ Marketing',ls.length,'Tất cả nguồn đã ghi nhận','◎')}${v2Metric('Việc đang thực hiện',todo.length,'Theo nhân sự phụ trách','☑')}${v2Metric('Kế hoạch chờ duyệt',pending,'Chờ trưởng nhóm xử lý','▣')}${v2Metric('Form đang dùng',state.v2Mkt.forms.length,'Website · Landingpage','⌘')}</div>
    <section class="card v2-marketing"><div class="v2-marketing-tabs">${[['overview','Tổng quan'],['tasks','Giao việc'],['plans','Kế hoạch & duyệt'],['goals','Mục tiêu'],['forms','Form liên hệ']].map(([id,title])=>`<button class="${v2MktTab===id?'active':''}" onclick="v2MktSetTab('${id}')">${title}</button>`).join('')}</div>
    ${v2MktTab==='overview'?v2MarketingOverview():v2MktTab==='tasks'?v2MarketingTasks():v2MktTab==='plans'?v2MarketingPlans():v2MktTab==='goals'?v2MarketingGoals():v2MarketingForms()}</section>
    <p class="legend" style="margin-top:12px">Luồng thu thập thông tin khách hàng từ các biểu mẫu liên hệ trên website hoặc landing page của Goku/Kame.</p>`;
  };
  window.v2MarketingForms = function(){
    return `<div class="between"><div><h3>Form liên hệ đổ Lead về CRM</h3><p class="sub">Tạo các mẫu form cho website hoặc landing page. Khi khách gửi form, dữ liệu sẽ được đưa về CRM để Marketing hoặc Sales xử lý.</p></div><button class="btn" onclick="v2ToggleForm('contact')">＋ Tạo form mới</button></div>
    <div id="v2-contact-form" class="v2-formwrap" hidden><div class="v2-gridform"><div><label>Tên form</label><input class="field" id="mf_name" placeholder="Ví dụ: Form tư vấn Tour 360"></div><div><label>Thương hiệu</label><select class="field" id="mf_brand"><option>Goku</option><option>Kame</option></select></div><div><label>Trang tích hợp</label><input class="field" id="mf_page" placeholder="https://..."></div><div><label>Trường dữ liệu</label><input class="field" id="mf_fields" placeholder="Họ tên, Số điện thoại, Email, Nhu cầu"></div><div class="full"><label>Đầu ra CRM</label><input class="field" id="mf_target" placeholder="Đổ Lead về CRM · Sales phụ trách"></div></div><button class="btn" onclick="v2SaveContactForm()">Lưu form</button></div>
    <div class="v2-table-scroll"><table class="tbl"><thead><tr><th>Tên form</th><th>Thương hiệu</th><th>Trang tích hợp</th><th>Trường dữ liệu</th><th>Đầu ra</th><th>Trạng thái</th></tr></thead><tbody>${state.v2Mkt.forms.map(f=>`<tr><td><strong>${esc(f.name)}</strong></td><td>${esc(f.brand)}</td><td>${esc(f.page)}</td><td>${esc((f.fields||[]).join(', '))}</td><td>${esc(f.target)}</td><td>${v2MktStatus(f.status)}</td></tr>`).join('')}</tbody></table></div>
    <div style="margin-top:16px"><div class="label">Mã nhúng tham khảo</div><div class="v21-form-code">&lt;form data-goku-crm="lead" data-form="tour360" data-brand="Goku"&gt;\n  &lt;input name="name" placeholder="Họ tên" /&gt;\n  &lt;input name="phone" placeholder="Số điện thoại" /&gt;\n  &lt;input name="email" placeholder="Email" /&gt;\n  &lt;textarea name="need" placeholder="Nhu cầu"&gt;&lt;/textarea&gt;\n  &lt;button type="submit"&gt;Gửi thông tin&lt;/button&gt;\n&lt;/form&gt;</div></div>`;
  };
  window.v2SaveContactForm = function(){
    let name=$('#mf_name')?.value.trim(); if(!name){notice('Hãy nhập tên form'); return}
    state.v2Mkt.forms.unshift({id:Date.now(),name,brand:$('#mf_brand').value,page:$('#mf_page').value.trim(),fields:$('#mf_fields').value.split(',').map(x=>x.trim()).filter(Boolean),target:$('#mf_target').value.trim()||'Đổ Lead về CRM',status:'Bản nháp'});
    save(); render(); notice('Đã tạo form liên hệ');
  };

  // Menu settings
  const _settings = window.settings;
  window.settings = function(){
    const base = _settings();
    return base + `<div class="card" style="margin-top:16px"><h3>Hiển thị menu</h3><p class="sub">Bật hoặc tắt các mục menu theo nhu cầu sử dụng trên giao diện CRM.</p><div class="v21-settings-grid">${MENU_ITEMS.map(name=>`<label class="v21-check"><input type="checkbox" ${state.menuVisibility[name]?'checked':''} onchange="toggleMenuVisibility('${name.replace(/'/g,"&#39;")}',this.checked)"><span>${name}</span></label>`).join('')}</div><div class="v21-menu-note">Gợi ý: có thể tắt tạm các mục chưa dùng để giao diện gọn hơn. Phân quyền thực tế vẫn sẽ cần xử lý ở máy chủ sau này.</div></div>`;
  };
  window.toggleMenuVisibility = function(name, checked){ state.menuVisibility[name]=checked; save(); render(); };

  // apply menu hiding + better role select after render
  const _render = window.render;
  window.render = function(){
    _render();
    document.querySelectorAll('.nav').forEach(btn=>{
      const name = btn.textContent.replace(/\d+/g,'').trim();
      MENU_ITEMS.forEach(menu=>{ if(name.includes(menu) && state.menuVisibility[menu]===false) btn.style.display='none'; });
    });
    const roleSpan = document.querySelector('.topRight .role');
    if(roleSpan){
      roleSpan.outerHTML = `<select class="field roleSelect" onchange="v2ChangeRole(this.value)">${Object.entries(V2ROLES).map(([key,entry])=>`<option value="${key}" ${key===state.v2Role?'selected':''}>${entry.title}</option>`).join('')}</select>`;
    }
  };

  // ensure marketing tab default
  const _v2MktSetTab = window.v2MktSetTab;
  window.v2MktSetTab = function(t){ v2MktTab=t; render(); };
})();
