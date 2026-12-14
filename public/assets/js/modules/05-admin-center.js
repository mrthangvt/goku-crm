/* Goku CRM V2.4 – Administration Center; client-side demonstration only */
(function(){
'use strict';
// Trưởng phòng mới được bổ sung cho mô phỏng quyền theo bộ phận.
Object.assign(V2ROLES,{project_admin:{title:'Admin hồ sơ dự án',name:'Nhân viên Hồ sơ',gender:'Không xác định'},
 account_lead:{title:'Trưởng phòng Account',name:'Nguyễn Linh',gender:'Nữ'},
 account_staff:{title:'Nhân viên Account',name:'Lê Phương',gender:'Nữ'},
 production_lead:{title:'Trưởng phòng Sản xuất',name:'Trần Dũng',gender:'Nam'},
 bod:{title:'Ban giám đốc',name:'Đỗ Minh Quân',gender:'Nam'}, // V5.1: Ban giám đốc – điều phối mọi phòng ban
 hr:{title:'Hành chính nhân sự',name:'Lê Thu Hà',gender:'Nữ'} // V5.2: HCNS – chấm công, đơn từ, hồ sơ nhân sự
});
const DPT={bod:'Ban giám đốc',sales:'Kinh doanh',marketing:'Marketing',account:'Account',production:'Sản xuất'};
const deptForRole=r=>({bod:'bod',sales:'sales',sales_director:'sales',mkt_staff:'marketing',mkt_lead:'marketing',account_staff:'account',account_lead:'account',production:'production',production_lead:'production'})[r]||((r.endsWith('_staff')||r.endsWith('_lead'))?r.replace(/_(staff|lead)$/,''):null);
const managerRoles=['sales_director','mkt_lead','account_lead','production_lead'];
const adminOnly=['departments','permissions','catalog','integrations','audit','menuorder','brand','modules']; // V5.4: Modul & phiên bản – chỉ Admin
const tabs=[['overview','Tổng quan'],['users','Nhân sự & tài khoản'],['departments','Phòng ban'],['permissions','Phân quyền'],['catalog','Danh mục hệ thống'],['workflows','Quy trình'],['fields','Trường dữ liệu'],['menu','Tuỳ biến menu'],['menuorder','Thứ tự menu'],['brand','Thương hiệu'],['rooms','Phòng họp'],['integrations','Tích hợp'],['modules','Modul & phiên bản'],['audit','Nhật ký & dữ liệu']];
const moduleLabels={dashboard:'Tổng quan',customers:'Khách hàng',contacts:'Người liên hệ',leads:'Lead Marketing',deals:'Cơ hội',contracts:'Hợp đồng',receipts:'Phiếu thu',tasks:'Việc cần làm',notifications:'Thông báo',reports:'Báo cáo',calendar:'Lịch công ty',mail:'Email Lark',projects:'Dự án',aiQuotes:'AI Báo giá',zalo:'Zalo OA',marketing:'Phòng Marketing',chat:'Trò chuyện',workplace:'Nơi làm việc'}; // V4.6.3: thêm Dự án, AI Báo giá, Zalo OA, Phòng Marketing vào tuỳ biến menu
const seedStages={sales:['Brief','Báo giá','Chờ chốt','Chốt','Hoàn thành','Pending','Thất bại'],marketing:['Mới','Chưa tiếp cận','Tiếp cận','Tiềm năng','Chuyển Sales','Nuôi dưỡng'],account:['Tiếp nhận','Phân công','Triển khai','Nghiệm thu','Bàn giao'],production:['Chờ sản xuất','Đang thực hiện','Kiểm tra nội bộ','Yêu cầu chỉnh sửa','Hoàn thành']};
const seedServices=[['Chụp ảnh','8'],['Quay phim','8'],['Tour 360','8'],['Lập trình Tour 360','KCT'],['Dựng 3D','8'],['UE Interactive','KCT'],['VR Tour','8'],['Website','8'],['Timelapse','8'],['Flycam','8']].map(([name,vat])=>({id:name.toLowerCase().replace(/[^a-z0-9]/g,'')+Math.round(Math.random()*1e4),name,vat,active:true}));
const seedUsers=[
 ['adm1','Trường Thắng','admin','', 'admin@goku.demo','Đang hoạt động'],
 ['b1','Đỗ Minh Quân','bod','bod','quan.do@goku.demo','Đang hoạt động'],
 ['s1','Vũ Trường','sales_director','sales','vu.truong@goku.demo','Đang hoạt động'],
 ['s2','Phạm Tiến Sỹ','sales','sales','tien.sy@goku.demo','Đang hoạt động'],
 ['s3','Hoàng Anh','sales','sales','hoang.anh@goku.demo','Đang hoạt động'],
 ['s4','Lương Minh','sales','sales','luong.minh@goku.demo','Tạm khóa'],
 ['m1','Nguyễn Mai','mkt_lead','marketing','mai.nguyen@goku.demo','Đang hoạt động'],
 ['m2','Lê Hà','mkt_staff','marketing','ha.le@goku.demo','Đang hoạt động'],
 ['a1','Nguyễn Linh','account_lead','account','linh.nguyen@goku.demo','Đang hoạt động'],
 ['a2','Lê Phương','account_staff','account','phuong.le@goku.demo','Đang hoạt động'],
 ['p1','Trần Dũng','production_lead','production','dung.tran@goku.demo','Đang hoạt động'],
 ['p2','Lê Minh','production','production','minh.le@goku.demo','Đang hoạt động']
].map(([id,name,role,dept,email,status])=>({id,name,role,dept,email,status}));
const emptyPermissions=()=>Object.fromEntries(Object.keys(moduleLabels).map(k=>[k,true]));
function boot(){
 state.v24 ||= {};
 const a=state.v24;
 a.departments ||= Object.entries(DPT).map(([id,name])=>({id,name,manager:(window.GOKU&&GOKU.mode==='server')?'':{sales:'Vũ Trường',marketing:'Nguyễn Mai',account:'Nguyễn Linh',production:'Trần Dũng'}[id],active:true}));
 a.users ||=seedUsers;
 a.permissions ||= Object.fromEntries(Object.keys(DPT).map(k=>[k,emptyPermissions()]));
 a.menus ||=Object.fromEntries(Object.keys(DPT).map(k=>[k,Object.fromEntries(Object.keys(moduleLabels).map(key=>[key,true]))]));
 a.workflows ||=JSON.parse(JSON.stringify(seedStages));
 a.fields ||= [{id:'f24-1',name:'Nguồn hợp tác',dept:'sales',type:'select',options:'Marketing, Quan hệ, SEO, Giới thiệu',required:false,active:true}, {id:'f24-2',name:'Kênh quảng cáo',dept:'marketing',type:'text',options:'',required:false,active:true}];
 a.services ||=seedServices;
 a.sources ||=['Google Ads','Facebook Ads','SEO','Website','Sự kiện','Giới thiệu','Quan hệ trực tiếp'];
 a.integrations ||= [{name:'Lark – Danh bạ',key:'contacts',status:'Chưa kết nối'},{name:'Lark – Email',key:'mail',status:'Chưa kết nối'},{name:'Lark – Lịch & Nghỉ phép',key:'calendar',status:'Chưa kết nối'},{name:'Form Website / Landing page',key:'forms',status:'Demo HTML'},{name:'Trợ lý AI',key:'ai',status:'Demo nội bộ'}];
 // V5.1: bản cài cũ chưa có phòng Ban giám đốc → bổ sung (giữ nguyên các phòng khác)
 if(!a.departments.some(d=>d.id==='bod'))a.departments.unshift({id:'bod',name:'Ban giám đốc',manager:'',active:true});
 a.permissions.bod ||= emptyPermissions(); a.menus.bod ||= Object.fromEntries(Object.keys(moduleLabels).map(key=>[key,true])); a.workflows.bod ||= ['Mới','Đang điều phối','Hoàn thành'];
 a.logs ||= [{id:1,at:new Date().toLocaleString('vi-VN'),actor:'Hệ thống',dept:'Toàn hệ thống',text:'Khởi tạo Trung tâm quản trị V2.4'}];
}
boot();save();
const A=state.v24;
function registerDepartmentRoles(d){
 if(Object.keys(DPT).includes(d.id))return;
 const k=d.id;
 if(!V2ROLES[k+'_staff'])V2ROLES[k+'_staff']={title:'Nhân viên '+d.name,name:'Nhân viên '+d.name,gender:'Nam'};
 if(!V2ROLES[k+'_lead'])V2ROLES[k+'_lead']={title:'Trưởng phòng '+d.name,name:d.manager||'Trưởng phòng',gender:'Nam'};
 if(!managerRoles.includes(k+'_lead'))managerRoles.push(k+'_lead');
}
A.departments.forEach(registerDepartmentRoles);
let currentTab='overview';let deptFilter='all';let searchUsers='';let modalOpen=false;
const isAdmin=()=>state.v2Role==='admin';
const isManager=()=>managerRoles.includes(state.v2Role);
const canAdmin=()=>isAdmin()||isManager();
window.v24CanAdmin=canAdmin; // V4.8
const myDepartment=()=>deptForRole(state.v2Role);
function scopeDept(){return isAdmin()?(deptFilter==='all'?null:deptFilter):myDepartment()}
function visibleDepts(){return isAdmin()?A.departments:A.departments.filter(d=>d.id===myDepartment())}
function depLabel(d){return d?(A.departments.find(x=>x.id===d)?.name||DPT[d]||d):'Toàn hệ thống'}
function yes(v){return v?'<span class="v24-yes">✓</span>':'<span class="v24-no">–</span>'}
function fieldVal(id){return document.getElementById(id)?.value||''}
function log(text,dept){A.logs.unshift({id:Date.now()+Math.random(),at:new Date().toLocaleString('vi-VN'),actor:v2Role().name+' · '+v2Role().title,dept:depLabel(dept||myDepartment()),text}); A.logs=A.logs.slice(0,150);save();}
function requireAdmin(){if(isAdmin())return true;notice('Chỉ Admin được thực hiện thao tác cấp hệ thống');return false;}
function requireManagerFor(dept){if(isAdmin()||isManager()&&dept===myDepartment())return true;notice('Bạn không có quyền sửa cấu hình của phòng ban này');return false;}
function canSeeTab(k){return canAdmin() && (isAdmin()||!adminOnly.includes(k))}
function selectOptions(opts,val){return opts.map(([id,n])=>`<option value="${esc(id)}" ${String(val)===String(id)?'selected':''}>${esc(n)}</option>`).join('')}
function departmentOptions(val,includeAll=false){return selectOptions([...(includeAll?[['all','Tất cả phòng ban']]:[]),...visibleDepts().map(d=>[d.id,d.name])],val)}
function roleAllowed(dept){return Object.keys(V2ROLES).filter(x=>x!=='admin'&&deptForRole(x)===dept&&(isAdmin()||!managerRoles.includes(x))).sort((a,b)=>Number(managerRoles.includes(a))-Number(managerRoles.includes(b)));}
function money(n){return (+n||0).toLocaleString('vi-VN')}
function roleText(r){return V2ROLES[r]?.title||r}
function idNow(){return 'v24-'+Date.now()+'-'+Math.floor(Math.random()*100000)}
function metric(title,value,detail,icon){return `<div class="v24-metric"><span class="v24-muted">${esc(title)} <b>${icon}</b></span><strong>${esc(value)}</strong><small>${esc(detail)}</small></div>`}
function pill(text,blue){return `<span class="v24-pill ${blue?'blue':''}">${esc(text)}</span>`}
function errorNotice(t){notice(t)}
function toolbar(title,desc,action=''){return `<div class="v24-tooltitle"><div><h3>${title}</h3><p>${desc}</p></div>${action}</div>`}
function onlyDept(x){let d=scopeDept();return d?x.filter(t=>t.dept===d):x}
function adminPage(){
 if(!canAdmin())return `<div class="card"><h2>Không có quyền truy cập</h2><p>Khu vực quản trị chỉ dành cho Admin hoặc Trưởng phòng.</p><button class="btn" onclick="goto('dashboard')">Về Tổng quan</button></div>`;
 if(!canSeeTab(currentTab))currentTab='overview';
 const visible=visibleDepts(), dept=scopeDept(), numUsers=onlyDept(A.users).length;
 const head=`<div class="v24-hero"><div><div class="v24-eyebrow">GOKU CRM · QUẢN TRỊ NỘI BỘ</div><h1>Trung tâm quản trị</h1><p>${isAdmin()?'Điều hành và cấu hình toàn bộ hệ thống từ một giao diện chung.':'Thiết lập nhân sự, quy trình và hiển thị chỉ trong phạm vi phòng '+depLabel(myDepartment())+'.'}</p></div><div class="v24-heroside">${pill(isAdmin()?'Quản trị toàn hệ thống':'Quản trị cấp phòng',true)}<small>Vai trò hiện tại: ${esc(v2Role().title)}</small></div></div>
 <div class="v24-banner"> <strong>● Quản trị hệ thống</strong> · Thiết lập nhân sự, quy trình và phân quyền theo từng phòng ban.</div>
 <div class="v24-summary">${metric('Phòng ban',visible.length,'Trong phạm vi được quản trị','▦')}${metric('Tài khoản',numUsers,'Bao gồm trạng thái tạm khóa','♙')}${metric('Trường dữ liệu',onlyDept(A.fields).length,'Tùy biến theo từng phòng','☷')}${metric('Quy trình',visible.length,'Mỗi phòng có các trạng thái riêng','↔')}</div>`;
 const nav=`<div class="v24-layout"><aside class="v24-subnav">${tabs.filter(([k])=>canSeeTab(k)).map(([k,label])=>`<button class="${k===currentTab?'on':''}" onclick="v24Tab('${k}')"><span>${{overview:'◫',users:'♙',departments:'▦',permissions:'♧',catalog:'▤',workflows:'↔',fields:'☷',menu:'☰',menuorder:'⇅',brand:'◆',rooms:'◧',integrations:'⌁',modules:'⧉',audit:'◷'}[k]}</span> ${label}</button>`).join('')}</aside><div class="v24-panel"><div class="v24-crumb">Trung tâm quản trị <span>›</span> ${tabs.find(x=>x[0]===currentTab)?.[1]||''}</div>${pageContent()}</div></div>`;
 return head+nav;
}
function pageContent(){switch(currentTab){case 'overview':return overview();case 'users':return usersPage();case 'departments':return departmentsPage();case 'permissions':return permissionsPage();case 'catalog':return catalogPage();case 'workflows':return workflowsPage();case 'fields':return fieldsPage();case 'menu':return menusPage();case 'menuorder':return window.v51MenuOrderPage?window.v51MenuOrderPage():'';case 'brand':return window.v53BrandPage?window.v53BrandPage():'';case 'rooms':return window.v54RoomsAdminPage?window.v54RoomsAdminPage():'';case 'integrations':return integrationsPage();case 'modules':return window.v54ModulesPage?window.v54ModulesPage():'';case 'audit':return auditPage();default:return overview();}}
function overview(){const d=scopeDept(), employees=onlyDept(U24()),active=employees.filter(x=>x.status==='Đang hoạt động').length;
 return `${toolbar('Bảng điều hành quản trị','Truy cập nhanh các cấu hình thường dùng, theo dõi tài khoản và phạm vi phân quyền.')}
 <div class="v24-overviewGrid"><div class="v24-welcome"><span class="v24-eyebrow">QUYỀN ĐANG SỬ DỤNG</span><h2>${isAdmin()?'Admin – toàn bộ Goku CRM':'Trưởng phòng '+depLabel(myDepartment())}</h2><p>${isAdmin()?'Quản lý toàn bộ phòng ban, phân quyền, danh mục hệ thống, trường dữ liệu và tích hợp.':'Có quyền quản lý nhân sự thuộc phòng, trường dữ liệu, quy trình và menu của phòng. Không xem cấu hình cấp hệ thống.'}</p><div class="v24-quick"><button class="btn" onclick="v24Tab('users')">Quản lý tài khoản →</button><button class="ghost" onclick="v24Tab('workflows')">Quản lý quy trình</button></div></div><div class="v24-statcard"><div class="v24-big">${active}<span> / ${employees.length}</span></div><strong>Tài khoản đang hoạt động</strong><div class="v24-progress"><i style="width:${employees.length?100*active/employees.length:0}%"></i></div><p>Đang hoạt động / tổng tài khoản trong phạm vi</p></div></div>
 <div class="v24-blocks"><div class="v24-block"><h3><span>▦</span> Sơ đồ phòng ban</h3>${visibleDepts().map(dep=>`<div class="v24-minirow"><div><b>${esc(dep.name)}</b><small>Trưởng phòng: ${esc(dep.manager)}</small></div>${pill(U24().filter(u=>u.dept===dep.id).length+' người')}</div>`).join('')}</div><div class="v24-block"><h3><span>⚙</span> Thao tác nhanh</h3>${[['users','Thêm tài khoản hoặc đổi trạng thái'],['fields','Tạo trường dữ liệu của phòng'],['workflows','Điều chỉnh các bước xử lý'],['menu','Ẩn/hiện chức năng theo phòng']].map(([key,label])=>`<button class="v24-actionline" onclick="v24Tab('${key}')"><span>${label}</span><b>→</b></button>`).join('')}</div></div>
 <div class="v24-help"><b>Nguyên tắc quyền:</b> Admin thay đổi cấu hình toàn hệ thống; Trưởng phòng chỉ được chỉnh thông tin thuộc phòng đang phụ trách. Nhân viên thường không thấy menu quản trị. Dữ liệu này mới là mô phỏng giao diện – chưa thể chống việc sửa trực tiếp localStorage.</div>`;
}
// V4.7: chạy trên máy chủ → danh sách nhân sự lấy từ TÀI KHOẢN THẬT (không còn tên demo)
function U24(){const G=window.GOKU;if(!(G&&G.mode==='server'&&Array.isArray(G.users)))return A.users;return G.users.map(u=>{const r=G.uiRole?G.uiRole(u.role):u.role;return {id:'u'+u.id,name:u.name,role:r,dept:deptForRole(r)||'',email:u.email||u.username||'',status:u.active===false?'Tạm khóa':'Đang hoạt động'}})}
function usersPage(){const users=onlyDept(U24()).filter(u=>[u.name,u.email,roleText(u.role)].join(' ').toLocaleLowerCase('vi').includes(searchUsers.toLocaleLowerCase('vi')));
 return `${toolbar('Nhân sự & tài khoản','Tạo, chỉnh sửa, tạm khóa tài khoản; trưởng phòng không được bổ nhiệm quyền Admin hay sửa tài khoản ngoài phòng.',`<button class="btn" onclick="v24UserModal('')">＋ Thêm tài khoản</button>`)}
 <div class="v24-row v24-userTools"><div class="v24-inputSearch">⌕ <input class="field" id="v24-userSearch" placeholder="Tên, email hoặc vai trò..." value="${esc(searchUsers)}" oninput="v24UserSearch(this.value)"></div>${isAdmin()?`<select class="field" onchange="v24ChangeDepartment(this.value)">${departmentOptions(deptFilter,true)}</select>`:`${pill(depLabel(myDepartment()),true)}`}</div>
 <div class="v24-scroll"><table class="tbl v24-table"><thead><tr><th>Nhân sự</th><th>Tài khoản / Email</th><th>Phòng ban</th><th>Vai trò</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>${users.map(u=>`<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.email)}</td><td>${pill(depLabel(u.dept))}</td><td>${esc(roleText(u.role))}</td><td>${u.status==='Đang hoạt động'?'<span class="v24-green">● Đang hoạt động</span>':'<span class="v24-red">● Tạm khóa</span>'}</td><td>${u.role==='admin'?'<span class="v24-muted">Tài khoản hệ thống</span>':`<button class="ghost" onclick="v24UserModal('${esc(u.id)}')">Chỉnh sửa</button>`}</td></tr>`).join('')||'<tr><td colspan="6">Chưa có tài khoản phù hợp.</td></tr>'}</tbody></table></div><p class="v24-note">Tài khoản ở đây dùng để mô phỏng cơ cấu quản trị. Chưa cấp được mật khẩu, phiên đăng nhập hay quyền máy chủ.</p>`;
}
function departmentsPage(){if(!requireTab('departments'))return '';
 return `${toolbar('Cơ cấu phòng ban','Admin duy trì phòng ban và người chịu trách nhiệm; trưởng phòng chỉ thay đổi phạm vi được giao.',`<button class="btn" onclick="v24DeptModal('')">＋ Thêm phòng ban</button>`)}
 <div class="v24-deptgrid">${A.departments.map(d=>`<div class="v24-deptcard"><div class="v24-depticon">▦</div><div><h3>${esc(d.name)}</h3><span>${esc(d.id)} · ${d.active?'Đang hoạt động':'Tạm ẩn'}</span></div><p>Trưởng phòng <b>${esc(d.manager||'Chưa phân công')}</b></p><div class="v24-deptfoot">${pill(U24().filter(u=>u.dept===d.id).length+' tài khoản')}<button class="ghost" onclick="v24DeptModal('${esc(d.id)}')">Cấu hình</button></div></div>`).join('')}</div>`;
}
function permissionsPage(){if(!requireTab('permissions'))return '';
 const modules=Object.entries(moduleLabels);return `${toolbar('Phân quyền theo phòng ban','Admin xác định phân hệ được phép truy cập. Quyền từ Trung tâm quản trị là một lớp cấu hình, cần backend xác thực khi vận hành thật.')}
 <div class="v24-scroll"><table class="tbl v24-table v24-matrix"><thead><tr><th>Phân hệ</th>${A.departments.map(d=>`<th>${esc(d.name)}</th>`).join('')}</tr></thead><tbody>${modules.map(([key,n])=>`<tr><td><b>${esc(n)}</b></td>${A.departments.map(d=>`<td><label class="v24-switch"><input type="checkbox" ${A.permissions[d.id]?.[key]!==false?'checked':''} onchange="v24Permission('${d.id}','${key}',this.checked)"><span></span></label></td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="v24-help">Gợi ý: chỉ Admin quản lý quyền toàn hệ thống. Trưởng phòng tùy biến thứ tự/hiển thị menu trong giới hạn các phân hệ đã được Admin cấp.</div>`;
}
function catalogPage(){if(!requireTab('catalog'))return '';
 return `${toolbar('Danh mục dịch vụ & nguồn Lead','Thiết lập dịch vụ và VAT tham chiếu. Thuế suất thực tế của mỗi job vẫn có thể chỉnh tại từng dòng Quote.',`<button class="btn" onclick="v24ServiceModal('')">＋ Thêm dịch vụ</button>`)}
 <div class="v24-scroll"><table class="tbl v24-table"><thead><tr><th>Tên dịch vụ</th><th>VAT mặc định</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>${A.services.map(s=>`<tr><td><b>${esc(s.name)}</b></td><td>${pill(s.vat==='KCT'?'Không chịu thuế':s.vat+'%')}</td><td>${s.active?'<span class="v24-green">Đang sử dụng</span>':'<span class="v24-red">Tạm ẩn</span>'}</td><td><button class="ghost" onclick="v24ServiceModal('${esc(s.id)}')">Chỉnh sửa</button></td></tr>`).join('')}</tbody></table></div>
 <div class="v24-subsection">${toolbar('Nguồn Lead Marketing','Danh mục nguồn đầu vào dùng khi thiết lập phân loại, quy trình và biểu mẫu.',`<button class="ghost" onclick="v24SourceAdd()">＋ Thêm nguồn</button>`)}<div class="v24-chips">${A.sources.map(n=>`<span class="v24-sourcechip">${esc(n)}<button aria-label="Xóa ${esc(n)}" onclick="v24SourceRemove('${encodeURIComponent(n)}')">×</button></span>`).join('')}</div></div>
 <p class="v24-note">Thay đổi danh mục dịch vụ được hiển thị trong danh sách chọn của Quote. Các dữ liệu lịch sử và cách áp thuế cho từng hợp đồng cần được xác nhận riêng khi triển khai thật.</p>`;
}
function workflowsPage(){const dept=scopeDept();return `${toolbar('Quy trình xử lý theo phòng ban','Tùy biến tên bước và thứ tự; chỉ ảnh hưởng cấu hình mô phỏng, không tự thay đổi điều kiện duyệt Quote hiện có.')}
 ${isAdmin()?`<div class="v24-row v24-selectrow"><label>Phòng cần cấu hình</label><select class="field" onchange="v24ChangeDepartment(this.value)">${departmentOptions(deptFilter==='all'?'sales':deptFilter,false)}</select></div>`:`<p>${pill('Phòng '+depLabel(dept),true)}</p>`}
 ${workflowDetail(dept||'sales')}`;}
function workflowDetail(dept){const arr=A.workflows[dept]||[];return `<div class="v24-workflow"><div class="v24-eyebrow">LUỒNG XỬ LÝ · ${esc(depLabel(dept))}</div>${arr.map((stage,i)=>`<div class="v24-workrow"><span class="v24-step">${String(i+1).padStart(2,'0')}</span><span>${esc(stage)}</span><span class="v24-workbuttons"><button class="ghost" title="Lên" onclick="v24MoveStage('${dept}',${i},-1)" ${i===0?'disabled':''}>↑</button><button class="ghost" title="Xuống" onclick="v24MoveStage('${dept}',${i},1)" ${i===arr.length-1?'disabled':''}>↓</button><button class="ghost" title="Đổi tên" onclick="v24RenameStage('${dept}',${i})">Sửa</button><button class="ghost" title="Xóa" onclick="v24RemoveStage('${dept}',${i})" ${arr.length<=1?'disabled':''}>×</button></span></div>`).join('')}<div class="v24-row" style="margin-top:16px"><input class="field" id="v24-newStage" placeholder="Tên trạng thái mới..."><button class="btn" onclick="v24AddStage('${dept}')">＋ Thêm bước</button></div></div><p class="v24-note">Cấu hình này sẽ làm cơ sở xây dựng bộ quy tắc chuyển trạng thái ở backend. Workflow hiện tại của cơ hội kinh doanh vẫn được giữ nguyên để tránh thay đổi dữ liệu demo cũ.</p>`;}
function fieldsPage(){const dept=scopeDept(),items=onlyDept(A.fields);return `${toolbar('Trường dữ liệu tùy biến','Tạo trường văn bản, số, ngày hoặc danh sách lựa chọn theo từng phòng. Trường được bổ sung trong Quote hoặc Lead demo theo ngữ cảnh.',`<button class="btn" onclick="v24FieldModal('')">＋ Tạo trường mới</button>`)}
 ${isAdmin()?`<div class="v24-selectrow"><label>Phòng ban</label><select class="field" onchange="v24ChangeDepartment(this.value)">${departmentOptions(deptFilter,true)}</select></div>`:pill(depLabel(dept),true)}
 <div class="v24-scroll"><table class="tbl v24-table"><thead><tr><th>Tên trường</th><th>Phòng</th><th>Kiểu dữ liệu</th><th>Bắt buộc</th><th>Hiển thị</th><th>Thao tác</th></tr></thead><tbody>${items.map(f=>`<tr><td><b>${esc(f.name)}</b></td><td>${esc(depLabel(f.dept))}</td><td>${esc(({text:'Văn bản',number:'Số',date:'Ngày',select:'Danh sách'})[f.type]||f.type)}</td><td>${yes(f.required)}</td><td>${f.active?'<span class="v24-green">Bật</span>':'<span class="v24-muted">Tắt</span>'}</td><td><button class="ghost" onclick="v24FieldModal('${esc(f.id)}')">Sửa</button></td></tr>`).join('')||'<tr><td colspan="6">Chưa có trường dữ liệu.</td></tr>'}</tbody></table></div>`;}
// V4.6.3: tuỳ biến menu theo PHÒNG · VAI TRÒ · TÀI KHOẢN (ưu tiên: tài khoản > vai trò > phòng; quyền phòng bị thu hồi thì luôn ẩn)
// V4.6.3: ẩn menu theo phòng / vai trò / tài khoản – chạy SAU khi mọi phân hệ đã gắn mục menu (gọi lại ở lớp cuối)
window.v463ApplyMenus=function(){const side=document.querySelector('.side');if(!side||isAdmin())return;
  const dep=myDepartment(),role=(window.GOKU&&GOKU.user&&GOKU.user.role)?GOKU.user.role:state.v2Role,uid=window.GOKU&&GOKU.user?String(GOKU.user.id):null;
  side.querySelectorAll('.nav').forEach(el=>{
    if(el.classList.contains('v24-nav'))return;
    const txt=el.textContent.replace(/\d+/g,'').trim();const hit=Object.entries(moduleLabels).find(([k,n])=>txt===n||txt.startsWith(n));if(hit){const k=hit[0];if(!menuState(k,dep,role,uid).on)el.style.display='none'}
  });
};
let menuMode='dept',menuRoleSel='',menuUserSel='';
function roleList(){const R=(window.GOKU&&GOKU.roles&&Object.keys(GOKU.roles).length)?GOKU.roles:Object.fromEntries(Object.entries(V2ROLES).map(([k,v])=>[k,v.title||k]));return Object.entries(R).filter(([k])=>k!=='admin')}
function userList(){return ((window.GOKU&&GOKU.users)||[]).filter(u=>u.role!=='admin'&&u.active!==false)}
function menuState(k,dept,role,uid){const u=uid!=null?A.menusUser?.[uid]?.[k]:undefined,r=role?A.menusRole?.[role]?.[k]:undefined,d=dept?A.menus?.[dept]?.[k]:undefined;if(dept&&A.permissions[dept]?.[k]===false)return {on:false,src:'perm'};if(u!==undefined)return {on:u!==false,src:'user'};if(r!==undefined)return {on:r!==false,src:'role'};return {on:d!==false,src:d===undefined?'':'dept'}}
function menusPage(){const dept=scopeDept()||'sales';const adm=isAdmin();
 const modes=adm?`<div class="v463-seg">${[['dept','Theo phòng'],['role','Theo vai trò'],['user','Theo tài khoản']].map(([k,l])=>`<button class="${menuMode===k?'on':''}" onclick="v463MenuMode('${k}')">${l}</button>`).join('')}</div>`:'';
 let picker='',grid='';
 const SRC={user:'Đặt riêng cho tài khoản',role:'Theo vai trò',dept:'Theo phòng',perm:'Admin chưa cấp quyền phòng','':'Mặc định: hiện'};
 if(!adm||menuMode==='dept'){
  picker=adm?`<div class="v24-selectrow"><label>Phòng ban</label><select class="field" onchange="v24ChangeDepartment(this.value)">${departmentOptions(deptFilter==='all'?'sales':deptFilter,false)}</select></div>`:`<p>${pill('Phòng '+depLabel(dept),true)}</p>`;
  grid=Object.entries(moduleLabels).map(([k,label])=>{const ok=A.permissions[dept]?.[k]!==false;const on=A.menus[dept]?.[k]!==false;return `<label class="v24-menuitem ${!ok?'off':''}"><span><b>${esc(label)}</b><small>${ok?'Tùy chọn hiển thị':'Admin chưa cấp quyền'}</small></span><input type="checkbox" ${on&&ok?'checked':''} ${!ok?'disabled':''} onchange="v24MenuChange('${dept}','${k}',this.checked)"></label>`}).join('');
 }else if(menuMode==='role'){
  const roles=roleList();if(!menuRoleSel||!roles.some(([k])=>k===menuRoleSel))menuRoleSel=roles[0]?.[0]||'';
  const d=deptForRole((window.GOKU&&GOKU.uiRole)?GOKU.uiRole(menuRoleSel):menuRoleSel);
  picker=`<div class="v24-selectrow"><label>Vai trò</label><select class="field" onchange="v463MenuPick('role',this.value)">${roles.map(([k,l])=>`<option value="${esc(k)}" ${k===menuRoleSel?'selected':''}>${esc(l)}</option>`).join('')}</select></div>`;
  grid=Object.entries(moduleLabels).map(([k,label])=>{const st=menuState(k,d,menuRoleSel,null),dis=st.src==='perm';return `<label class="v24-menuitem ${dis?'off':''}"><span><b>${esc(label)}</b><small>${SRC[st.src]}</small></span><input type="checkbox" ${st.on?'checked':''} ${dis?'disabled':''} onchange="v463MenuSet('role','${esc(menuRoleSel)}','${k}',this.checked)"></label>`}).join('');
 }else{
  const us=userList();if(!menuUserSel||!us.some(u=>String(u.id)===menuUserSel))menuUserSel=us[0]?String(us[0].id):'';
  const u=us.find(x=>String(x.id)===menuUserSel),role=u?u.role:'',d=role?deptForRole((window.GOKU&&GOKU.uiRole)?GOKU.uiRole(role):role):'';
  picker=us.length?`<div class="v24-selectrow"><label>Tài khoản</label><select class="field" onchange="v463MenuPick('user',this.value)">${us.map(x=>`<option value="${esc(String(x.id))}" ${String(x.id)===menuUserSel?'selected':''}>${esc(x.name)} · ${esc(x.roleTitle||x.role)}</option>`).join('')}</select>${A.menusUser?.[menuUserSel]?`<button class="ghost" onclick="v463MenuReset('${esc(menuUserSel)}')">↺ Bỏ cài đặt riêng</button>`:''}</div>`:'<p class="v24-note">Chưa có tài khoản nhân viên.</p>';
  grid=u?Object.entries(moduleLabels).map(([k,label])=>{const st=menuState(k,d,role,menuUserSel),dis=st.src==='perm';return `<label class="v24-menuitem ${dis?'off':''}"><span><b>${esc(label)}</b><small>${SRC[st.src]}</small></span><input type="checkbox" ${st.on?'checked':''} ${dis?'disabled':''} onchange="v463MenuSet('user','${esc(menuUserSel)}','${k}',this.checked)"></label>`}).join(''):'';
 }
 return `${toolbar('Tùy biến menu','Bật / tắt menu hiển thị theo phòng, theo vai trò hoặc riêng từng tài khoản. Ưu tiên: tài khoản → vai trò → phòng. Ẩn menu không thay đổi quyền dữ liệu (Phân quyền dữ liệu vẫn áp dụng).')}
 ${modes}${picker}<div class="v24-menugrid">${grid}</div>`;}
window.v463MenuMode=function(m){menuMode=m;render()};
window.v463MenuPick=function(t,v){if(t==='role')menuRoleSel=v;else menuUserSel=v;render()};
window.v463MenuSet=function(t,id,k,on){if(!requireAdmin())return;const key=t==='role'?'menusRole':'menusUser';A[key] ||= {};A[key][id] ||= {};A[key][id][k]=on;log((on?'Bật':'Ẩn')+' menu '+moduleLabels[k]+' cho '+(t==='role'?'vai trò '+id:'tài khoản #'+id));save();render()};
window.v463MenuReset=function(id){if(!requireAdmin())return;if(A.menusUser)delete A.menusUser[id];log('Bỏ cài đặt menu riêng của tài khoản #'+id);save();render()};
function integrationsPage(){if(!requireTab('integrations'))return '';
 return `${toolbar('Tích hợp & kết nối dịch vụ','Tình trạng kết nối API, email, lịch, hệ thống nhân sự và biểu mẫu website.')}
 <div class="v24-integgrid">${A.integrations.map(x=>`<div class="v24-integration"><div class="v24-integicon">${{contacts:'♙',mail:'✉',calendar:'▦',forms:'⊞',ai:'✧'}[x.key]||'⌁'}</div><div><h3>${esc(x.name)}</h3><p>${x.key==='mail'?'Đọc/gửi email phải qua OAuth và API máy chủ.':x.key==='calendar'?'Đồng bộ lịch, nghỉ phép và sự kiện.':x.key==='forms'?'Nhận Lead từ website qua endpoint bảo mật.':x.key==='ai'?'Kết nối nhà cung cấp AI qua máy chủ.':'Đồng bộ người dùng và phòng ban.'}</p></div><div>${pill(x.status)}</div><button class="ghost" onclick="v24IntegrationInfo('${x.key}')">Hướng dẫn kết nối</button></div>`).join('')}</div><div class="v24-help"><b>Bảo mật:</b> Không nhập App Secret, access token, mật khẩu email hay API Key vào file HTML demo. Chỉ kết nối sau khi xây backend và chính sách phân quyền thật.</div>`;
}
function auditPage(){if(!requireTab('audit'))return '';
 return `${toolbar('Nhật ký thao tác & xuất dữ liệu','Ghi lại các thao tác quản trị nội bộ; có thể xuất cấu hình demo để kiểm tra.',`<button class="btn" onclick="v24Export()">↓ Xuất cấu hình JSON</button>`)}
 <div class="v24-scroll"><table class="tbl v24-table"><thead><tr><th>Thời điểm</th><th>Người thao tác</th><th>Phạm vi</th><th>Nội dung thay đổi</th></tr></thead><tbody>${A.logs.map(x=>`<tr><td>${esc(x.at)}</td><td>${esc(x.actor)}</td><td>${esc(x.dept)}</td><td>${esc(x.text)}</td></tr>`).join('')}</tbody></table></div><p class="v24-note">Lịch sử này chưa phải nhật ký kiểm toán bảo mật: người dùng có thể sửa hoặc xóa localStorage. Khi vận hành thật phải ghi ở máy chủ với cơ chế kiểm soát độc lập.</p>`;
}
function requireTab(k){if(canSeeTab(k))return true;notice('Bạn không có quyền xem mục này');return false}
function openModal(inner){document.getElementById('v24-modal')?.remove();let el=document.createElement('div');el.id='v24-modal';el.className='v24-modalshade';el.innerHTML=`<div class="v24-modal">${inner}</div>`;el.addEventListener('click',e=>{if(e.target===el)closeModal()});document.body.appendChild(el);modalOpen=true;}
function closeModal(){document.getElementById('v24-modal')?.remove();modalOpen=false;}
function foot(button){return `<div class="v24-modfoot"><button class="ghost" onclick="v24Close()">Hủy</button>${button}</div>`}
function inputField(label,id,val='',type='text',extra=''){return `<label class="v24-formField"><span>${esc(label)}</span><input class="field" id="${id}" value="${esc(val)}" type="${type}" ${extra}></label>`}
function selectField(label,id,options,value){return `<label class="v24-formField"><span>${esc(label)}</span><select class="field" id="${id}">${selectOptions(options,value)}</select></label>`}
function checkField(label,id,checked){return `<label class="v24-checkbox"><input type="checkbox" id="${id}" ${checked?'checked':''}><span>${label}</span></label>`}
window.v24Tab=function(t){if(!canSeeTab(t)){notice('Không được phép truy cập phần này');return}currentTab=t;if(t==='workflows'||t==='menu'){if(isAdmin()&&deptFilter==='all')deptFilter='sales';}render();};
window.v24ChangeDepartment=function(d){if(!isAdmin()&&d!==myDepartment())return;deptFilter=d;render()};
window.v24UserSearch=function(s){searchUsers=s;let el=document.getElementById('v24-userSearch');let pos=el?.selectionStart||s.length;render();el=document.getElementById('v24-userSearch');if(el){el.focus();el.setSelectionRange(pos,pos)}};
window.v24Close=closeModal;
window.v24UserModal=function(id){if(!canAdmin())return;let u=A.users.find(x=>x.id===id);
 if(u&&!requireManagerFor(u.dept))return;
 if(u&&u.role==='admin'){notice('Tài khoản Admin gốc chỉ được quản lý khi có đăng nhập và máy chủ bảo mật');return;}
 let dep=u?.dept||scopeDept()||'sales';
 let body=`<h2>${u?'Cập nhật tài khoản':'Thêm tài khoản'}</h2><p class="v24-note">Tài khoản mẫu chưa dùng để đăng nhập thật. Quyền trưởng phòng luôn bị giới hạn theo bộ phận.</p><div class="v24-modalgrid">${inputField('Họ và tên','v24_name',u?.name||'')}${inputField('Email công việc','v24_email',u?.email||'','email')}${isAdmin()?selectField('Phòng ban','v24_dept',A.departments.map(d=>[d.id,d.name]),dep).replace('id="v24_dept"','id="v24_dept" onchange="v24UserDeptChange(this.value)"'):`<div class="v24-formField"><span>Phòng ban</span><strong>${esc(depLabel(dep))}</strong></div>`}${selectField('Vai trò','v24_role',roleAllowed(dep).map(r=>[r,roleText(r)]),u?.role||roleAllowed(dep)[0])}${selectField('Trạng thái','v24_status',[['Đang hoạt động','Đang hoạt động'],['Tạm khóa','Tạm khóa']],u?.status||'Đang hoạt động')}</div>`;
 if(isAdmin())body += `<p class="v24-note">Khi đổi phòng ban, hệ thống sẽ tự đặt vai trò phù hợp khi lưu nếu vai trò cũ không thuộc phòng mới.</p>`;
 openModal(body+foot(`<button class="btn" onclick="v24UserSave('${esc(id||'')}')">Lưu tài khoản</button>`));
};
window.v24UserDeptChange=function(d){const input=document.getElementById('v24_role');if(!input)return;const opts=roleAllowed(d);input.innerHTML=selectOptions(opts.map(r=>[r,roleText(r)]),opts[0]);};
window.v24UserSave=function(id){if(!canAdmin())return;
 let u=A.users.find(x=>x.id===id),dep=isAdmin()?fieldVal('v24_dept'):myDepartment();
 if(!dep||!requireManagerFor(dep))return;if(u&&!requireManagerFor(u.dept))return;
 let name=fieldVal('v24_name').trim(),email=fieldVal('v24_email').trim().toLowerCase(),role=fieldVal('v24_role');
 if(!name||!email||!email.includes('@'))return errorNotice('Cần nhập tên và email hợp lệ');
 if(A.users.some(x=>x.id!==id&&x.email.toLowerCase()===email))return errorNotice('Email này đã có trong danh sách');
 if(!roleAllowed(dep).includes(role))role=roleAllowed(dep)[0];
 if(!role)return errorNotice('Phòng ban này chưa có vai trò nhân sự');
 const status=fieldVal('v24_status');
 if(u){Object.assign(u,{name,email,role,dept:dep,status})}else{u={id:idNow(),name,email,role,dept:dep,status};A.users.push(u)}
 log((id?'Cập nhật':'Tạo')+' tài khoản '+name+' · '+roleText(role),dep);closeModal();render();notice('Đã lưu tài khoản')};
window.v24DeptModal=function(id){if(!requireAdmin())return;let d=A.departments.find(x=>x.id===id);
 openModal(`<h2>${d?'Cấu hình phòng ban':'Thêm phòng ban'}</h2><div class="v24-modalgrid">${inputField('Tên phòng ban','v24_dname',d?.name||'')}${inputField('Mã phòng ban (không dấu)','v24_did',d?.id||'','text',d?'disabled':'')}${inputField('Trưởng phòng','v24_dmanager',d?.manager||'')}${selectField('Trạng thái','v24_dstatus',[['true','Đang hoạt động'],['false','Tạm ẩn']],d?String(d.active):'true')}</div>${foot(`<button class="btn" onclick="v24DeptSave('${esc(id||'')}')">Lưu phòng ban</button>`)}`)};
window.v24DeptSave=function(id){if(!requireAdmin())return;let name=fieldVal('v24_dname').trim(),code=id||fieldVal('v24_did').toLowerCase().trim().replace(/[^a-z0-9_-]/g,'-');if(!name||!code)return notice('Nhập tên và mã phòng ban');if(!id&&A.departments.some(d=>d.id===code))return notice('Mã phòng ban đã tồn tại');
 let x=A.departments.find(d=>d.id===id),manager=fieldVal('v24_dmanager').trim(),active=fieldVal('v24_dstatus')==='true';
 if(x){Object.assign(x,{name,manager,active})}else{const created={id:code,name,manager,active};A.departments.push(created);registerDepartmentRoles(created);A.permissions[code]=emptyPermissions();A.menus[code]=emptyPermissions();A.workflows[code]=['Mới','Đang triển khai','Hoàn thành']};
 log((id?'Cập nhật':'Tạo')+' phòng ban '+name);closeModal();render();notice('Đã lưu phòng ban')};
window.v24Permission=function(dep,key,on){if(!requireAdmin())return;A.permissions[dep] ||=emptyPermissions();A.permissions[dep][key]=on;if(!on){A.menus[dep]||={};A.menus[dep][key]=false}log((on?'Cấp':'Thu hồi')+' quyền xem '+moduleLabels[key]+' cho '+depLabel(dep),dep);render()};
window.v24ServiceModal=function(id){if(!requireAdmin())return;let s=A.services.find(x=>x.id===id);
 openModal(`<h2>${s?'Chỉnh sửa dịch vụ':'Thêm dịch vụ'}</h2><div class="v24-modalgrid">${inputField('Tên dịch vụ','v24_sname',s?.name||'')}${selectField('VAT mặc định','v24_svat',[['8','8%'],['10','10%'],['0','0%'],['KCT','Không chịu thuế']],s?.vat||'8')}${selectField('Trạng thái','v24_sstatus',[['true','Đang sử dụng'],['false','Tạm ẩn']],s?String(s.active):'true')}</div><p class="v24-note">Thuế suất tham chiếu có thể khác tùy nội dung hợp đồng và chính sách thuế thực tế.</p>${foot(`<button class="btn" onclick="v24ServiceSave('${esc(id||'')}')">Lưu dịch vụ</button>`)}`)};
window.v24ServiceSave=function(id){if(!requireAdmin())return;let name=fieldVal('v24_sname').trim(),vat=fieldVal('v24_svat'),active=fieldVal('v24_sstatus')==='true';if(!name)return notice('Cần nhập tên dịch vụ');if(A.services.some(s=>s.id!==id&&s.name.toLocaleLowerCase('vi')===name.toLocaleLowerCase('vi')))return notice('Dịch vụ đã tồn tại');
 let s=A.services.find(x=>x.id===id);if(s)Object.assign(s,{name,vat,active});else A.services.push({id:idNow(),name,vat,active});
 log((id?'Cập nhật':'Tạo')+' dịch vụ '+name+' · VAT '+vat);closeModal();render();notice('Đã lưu danh mục dịch vụ')};
window.v24SourceAdd=function(){if(!requireAdmin())return;let val=prompt('Nhập tên nguồn Lead mới:');if(!val)return;val=val.trim().slice(0,80);if(!val||A.sources.includes(val))return notice('Nguồn này đã có');A.sources.push(val);log('Tạo nguồn Lead '+val);render()};
window.v24SourceRemove=function(k){if(!requireAdmin())return;let s=decodeURIComponent(k);if(!confirm('Xóa nguồn '+s+' khỏi danh mục?'))return;A.sources=A.sources.filter(x=>x!==s);log('Xóa nguồn Lead '+s);render()};
window.v24AddStage=function(d){if(!requireManagerFor(d))return;let value=fieldVal('v24-newStage').trim();if(!value)return notice('Nhập tên trạng thái');if((A.workflows[d]||[]).includes(value))return notice('Trạng thái đã tồn tại');A.workflows[d]||=[];A.workflows[d].push(value);log('Thêm trạng thái '+value,d);render()};
window.v24RenameStage=function(d,i){if(!requireManagerFor(d))return;let old=A.workflows[d]?.[i];if(!old)return;let n=prompt('Đổi tên trạng thái:',old);if(!n)return;n=n.trim();if(!n||A.workflows[d].some((x,j)=>x===n&&j!==i))return notice('Tên trạng thái trùng hoặc không hợp lệ');A.workflows[d][i]=n;log('Đổi trạng thái '+old+' → '+n,d);render()};
window.v24RemoveStage=function(d,i){if(!requireManagerFor(d)||A.workflows[d]?.length<=1)return;let name=A.workflows[d][i];if(!confirm('Xóa trạng thái '+name+' khỏi cấu hình demo?'))return;A.workflows[d].splice(i,1);log('Xóa trạng thái '+name,d);render()};
window.v24MoveStage=function(d,i,n){if(!requireManagerFor(d))return;let a=A.workflows[d],j=i+n;if(j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]];log('Thay đổi thứ tự '+a[j],d);render()};
window.v24FieldModal=function(id){if(!canAdmin())return;let f=A.fields.find(x=>x.id===id);if(f&&!requireManagerFor(f.dept))return;let dep=f?.dept||scopeDept()||'sales';
 openModal(`<h2>${f?'Sửa trường dữ liệu':'Thêm trường dữ liệu'}</h2><div class="v24-modalgrid">${inputField('Tên trường','v24_fname',f?.name||'')}${isAdmin()?selectField('Phòng ban','v24_fdept',A.departments.map(d=>[d.id,d.name]),dep):`<div class="v24-formField"><span>Phòng ban</span><strong>${esc(depLabel(dep))}</strong></div>`}${selectField('Kiểu dữ liệu','v24_ftype',[['text','Văn bản'],['number','Số'],['date','Ngày'],['select','Danh sách']],f?.type||'text')}${inputField('Các lựa chọn (ngăn bằng dấu phẩy)','v24_foptions',f?.options||'')}</div><div class="v24-checkrow">${checkField('Bắt buộc nhập','v24_frequired',f?.required||false)}${checkField('Hiển thị','v24_factive',f?.active!==false)}</div>${foot(`<button class="btn" onclick="v24FieldSave('${esc(id||'')}')">Lưu trường</button>`)}`)};
window.v24FieldSave=function(id){if(!canAdmin())return;let f=A.fields.find(x=>x.id===id),dep=isAdmin()?fieldVal('v24_fdept'):myDepartment();if(!dep||!requireManagerFor(dep))return;if(f&&!requireManagerFor(f.dept))return;let name=fieldVal('v24_fname').trim(),type=fieldVal('v24_ftype'),options=fieldVal('v24_foptions').trim();if(!name)return notice('Cần nhập tên trường');if(A.fields.some(x=>x.id!==id&&x.dept===dep&&x.name.toLocaleLowerCase('vi')===name.toLocaleLowerCase('vi')))return notice('Tên trường bị trùng trong phòng');if(type==='select'&&!options)return notice('Nhập các lựa chọn cho danh sách');let required=$('#v24_frequired')?.checked||false,active=$('#v24_factive')?.checked||false;
 if(f)Object.assign(f,{name,dept:dep,type,options,required,active});else A.fields.push({id:idNow(),name,dept:dep,type,options,required,active});log((id?'Sửa':'Tạo')+' trường '+name,dep);closeModal();render();notice('Đã lưu trường dữ liệu')};
window.v24MenuChange=function(d,k,on){if(!requireManagerFor(d))return;if(A.permissions[d]?.[k]===false)return notice('Admin chưa cấp quyền phân hệ này');A.menus[d]||={};A.menus[d][k]=on;log((on?'Bật':'Ẩn')+' menu '+moduleLabels[k],d);render()};
window.v24IntegrationInfo=function(k){if(!requireAdmin())return;const d=A.integrations.find(x=>x.key===k);openModal(`<h2>${esc(d?.name||'Tích hợp hệ thống')}</h2><p>Để kết nối thực tế, cần API backend, phân quyền, ủy quyền từ tài khoản có thẩm quyền và cấu hình bảo mật.</p><div class="v24-help">Hiện trạng: <b>${esc(d?.status||'Chưa kết nối')}</b>. Đây là màn hình thiết kế để lên kế hoạch tích hợp, chưa có kết nối API.</div>${foot('<button class="btn" onclick="v24Close()">Đã hiểu</button>')}`)};
window.v24Export=function(){if(!requireAdmin())return;let json=JSON.stringify({version:'2.4-demo',exportedAt:new Date().toISOString(),configuration:A},null,2);let blob=new Blob([json],{type:'application/json'});let url=URL.createObjectURL(blob);let a=document.createElement('a');a.href=url;a.download='Goku_CRM_V2.4_admin_config.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);log('Xuất cấu hình quản trị demo');notice('Đã xuất cấu hình JSON')};

// Đồng bộ hình thức chọn dịch vụ mới và VAT mặc định vào Quote.
function enrichQuote(){
 document.querySelectorAll('#v22-serviceList select[id^="v22_svc_"]').forEach(el=>{
   let current=el.value;
   A.services.filter(s=>s.active||s.name===current).forEach(s=>{if(![...el.options].some(o=>o.value===s.name)){let opt=document.createElement('option');opt.value=s.name;opt.textContent=s.name;el.appendChild(opt)}});
 });
}
const v23Change=window.v23ServiceChanged;
window.v23ServiceChanged=function(el){
 let rec=A.services.find(x=>x.name===el.value);if(rec){const row=el.closest('.v22-serviceRow'),vat=row?.querySelectorAll('select')[1];if(vat){vat.value=rec.vat;v22UpdateLive();return}}return v23Change(el);
};
const v22Add=window.v22AddService;window.v22AddService=function(){v22Add();enrichQuote()};
const v22Remove=window.v22RemoveService;window.v22RemoveService=function(i){v22Remove(i);enrichQuote()};

function inputDynamic(f,val,index){const id='v24_dynamic_'+index;const common=`id="${id}" data-v24-id="${esc(f.id)}" class="field" ${f.required?'required':''}`;
 if(f.type==='select')return `<select ${common}><option value="">Chọn...</option>${f.options.split(',').map(x=>x.trim()).filter(Boolean).map(x=>`<option value="${esc(x)}" ${x===val?'selected':''}>${esc(x)}</option>`).join('')}</select>`;
 return `<input ${common} type="${f.type==='number'?'number':f.type==='date'?'date':'text'}" value="${esc(val)}">`;
}
function addDynamicFields(){
 let dx=drawer?.type;if(!dx||!['lead','deal'].includes(dx))return;
 const dept=dx==='lead'?'marketing':'sales';const rows=A.fields.filter(f=>f.active&&f.dept===dept);if(!rows.length)return;
 const target=dx==='deal'?document.querySelector('.v22-deal .inlineForm'):document.querySelector('.drawer .formgrid');if(!target)return;
 let obj=dx==='deal'?state.deals.find(x=>x.id===drawer.id):state.leads.find(x=>x.id===drawer.id);if(!obj)return;
 obj.v24Attrs ||= {};
 let wrap=document.createElement('div');wrap.className=dx==='deal'?'v24-dynamicQuote':'v24-dynamicLead';wrap.innerHTML=`<div class="v24-dynTitle">Trường tùy biến · ${esc(depLabel(dept))}</div><div class="v24-dynGrid">${rows.map((f,i)=>`<label class="v24-formField"><span>${esc(f.name)} ${f.required?'<b style="color:#d34b4b">*</b>':''}</span>${inputDynamic(f,obj.v24Attrs[f.id]||'',i)}</label>`).join('')}</div>`;
 if(dx==='deal'){target.after(wrap)}else{target.after(wrap)}
}
function captureAttrs(){const dx=drawer?.type;if(!['lead','deal'].includes(dx))return true;let obj=(dx==='deal'?state.deals:state.leads).find(x=>x.id===drawer.id);if(!obj)return true;obj.v24Attrs||={};let dept=dx==='deal'?'sales':'marketing';let fList=A.fields.filter(f=>f.active&&f.dept===dept);
 for(let i=0;i<fList.length;i++){let f=fList[i],el=document.getElementById('v24_dynamic_'+i);if(!el)continue;if(f.required&&!el.value.trim()){notice('Vui lòng nhập trường bắt buộc: '+f.name);el.focus();return false}obj.v24Attrs[f.id]=el.value}return true;
}
const saveQuote=window.saveDealDetails;window.saveDealDetails=function(id){if(!captureAttrs())return;return saveQuote(id)};
const saveLead=window.saveDrawer;window.saveDrawer=function(){if(!captureAttrs())return;return saveLead()};

// Bản mô phỏng: lớp giao diện và kiểm tra hành vi ở phía trình duyệt, không thay thế bảo mật backend.
const oldRoleChange=window.v2ChangeRole;window.v2ChangeRole=function(r){if(!V2ROLES[r])return;oldRoleChange(r);if(!canAdmin()&&page==='adminCenter')goto('dashboard');};
const oldGoto=goto;goto=function(p){if(p==='adminCenter'&&!canAdmin()){notice('Khu vực quản trị chỉ dành cho Admin và trưởng phòng');return;}if(p!=='adminCenter'&&canAdmin()){const dep=myDepartment();const accessible=(isAdmin()||!dep||A.permissions[dep]?.[p]!==false);if(!accessible&&p in moduleLabels){notice('Admin chưa cấp quyền truy cập phân hệ này');return;}}return oldGoto(p)};
const oldRender=render;
render=function(){
 if(page==='adminCenter'&&!canAdmin())page='dashboard';
 oldRender();
 const side=document.querySelector('.side');
 if(side && canAdmin()){
  const nav=document.createElement('button');nav.className='nav v24-nav '+(page==='adminCenter'?'active':'');nav.innerHTML=`<span class="navicon">⚙</span><span>Trung tâm quản trị</span><span class="v24-new">V2.4</span>`;nav.onclick=()=>goto('adminCenter');const settingsBtn=[...side.querySelectorAll('.nav')].find(el=>el.textContent.includes('Cấu hình'));if(settingsBtn)settingsBtn.before(nav);else side.append(nav);
 }
 window.v463ApplyMenus();
 const main=document.querySelector('.content');if(page==='adminCenter'&&main){main.innerHTML=adminPage();main.classList.add('v24-content')}
 enrichQuote();addDynamicFields();
 const bottom=document.querySelector('.mobileBottomNav');if(bottom&&canAdmin()){let n=document.createElement('button');n.className=page==='adminCenter'?'active':'';n.innerHTML='⚙<small>Quản trị</small>';n.onclick=()=>goto('adminCenter');bottom.append(n)}
};
window.v24Go=function(){goto('adminCenter')};

})();
