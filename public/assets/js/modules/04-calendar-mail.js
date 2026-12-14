// Goku CRM V2.3 — calendar and mail workspace (browser-only prototype).
(function(){
 const pnum = n=>String(n).padStart(2,'0');
 const localDate = d=>`${d.getFullYear()}-${pnum(d.getMonth()+1)}-${pnum(d.getDate())}`;
 const parseDate = s=>new Date(String(s||localDate(new Date())).slice(0,10)+'T12:00:00');
 const addDays=(date,n)=>{let d=parseDate(date);d.setDate(d.getDate()+n);return localDate(d)};
 const v23Day=(d)=>parseDate(d).toLocaleDateString('vi-VN',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
 const v23Money = n => (Number(n)||0).toLocaleString('vi-VN')+' đ';
 const now=localDate(new Date());
 const COLORS={meeting:'#3466dc',leave:'#d34d9c',work:'#1ba989',notice:'#f3ad28',room:'#7a5af8'};
 const CATNAMES={meeting:'Gặp khách / họp',leave:'Nghỉ phép',work:'Công việc',notice:'Thông báo nội bộ',room:'Đặt phòng họp'};
 // V5.4: đặt phòng họp + âm lịch (v54/calendar.js · v54/lunar.js – nạp sau, gọi lúc vẽ)
 const C54=()=>window.GOKU&&window.GOKU.cal54;
 const sid=v=>String(v).replace(/[^\w-]/g,'');
 const lunarTag=dt=>{const L=window.GOKU&&window.GOKU.lunar;if(!L)return '';const t=L.label(dt),f=L.feast(dt);return `<small class="c54-lunar ${/AL$/.test(t)?'first':''} ${f?'feast':''}" title="${esc(L.describe(dt)+(f?' · '+f:''))}">${esc(t)}</small>`;};
 const seeded=[
  {id:32011,title:'Gặp chủ đầu tư – tư vấn Tour 360',person:'Phạm Tiến Sỹ',category:'meeting',start:'2026-10-15',time:'09:30',end:'2026-10-15',detail:'Lịch ví dụ · Trao đổi đề bài dự án',room:'Phòng họp khách hàng'},
  {id:32012,title:'Xin nghỉ phép cá nhân',person:'Lê Hà',category:'leave',start:'2026-10-15',time:'',end:'2026-10-17',detail:'Đã duyệt (mô phỏng)',room:''},
  {id:32013,title:'Họp triển khai chiến dịch',person:'Nguyễn Mai',category:'meeting',start:'2026-10-16',time:'10:00',end:'2026-10-16',detail:'Marketing tuần',room:'Phòng họp nhỏ'},
  {id:32014,title:'Bàn giao tư liệu khách hàng',person:'Vũ Trường',category:'work',start:'2026-10-19',time:'14:00',end:'2026-10-19',detail:'Công việc chung',room:''},
  {id:32015,title:'Họp kinh doanh tuần',person:'Trường Thắng',category:'meeting',start:'2026-10-22',time:'09:00',end:'2026-10-22',detail:'Tổng hợp pipeline Sales',room:'Phòng họp lớn'},
  {id:32016,title:'Thông báo lịch họp toàn công ty',person:'HCNS',category:'notice',start:'2026-10-26',time:'08:00',end:'2026-10-26',detail:'Thông báo ví dụ',room:''},
 ];
 state.v23Calendar ||= seeded;
 state.v23CalendarPrefs ||= {date:now,view:'month',types:['meeting','leave','work','notice','room']};
 if(!state.v23CalendarPrefs.v54){state.v23CalendarPrefs.v54=1;if(!state.v23CalendarPrefs.types.includes('room'))state.v23CalendarPrefs.types.push('room');}
 state.v23Mail ||= {messages:[
  {id:6101,from:'Bộ phận Kinh doanh (dữ liệu mẫu)',email:'demo-sales@example.com',subject:'Yêu cầu báo giá Tour 360',date:'15/10/2026',body:'Xin chào,\n\nVui lòng tổng hợp yêu cầu và chuẩn bị bản báo giá cho dự án Tour 360.\n\nĐây là email mô phỏng, không được tải từ Lark.',read:false},
  {id:6102,from:'Phòng Marketing (dữ liệu mẫu)',email:'demo-marketing@example.com',subject:'Kế hoạch truyền thông tháng 10',date:'14/10/2026',body:'Vui lòng kiểm tra mục tiêu Lead và lịch triển khai chiến dịch.\n\nEmail ví dụ dùng để kiểm thử giao diện.',read:true},
  {id:6103,from:'Bộ phận Account (dữ liệu mẫu)',email:'demo-account@example.com',subject:'Lịch họp triển khai dự án',date:'13/10/2026',body:'Đề nghị xác nhận thời gian họp triển khai với nhóm sản xuất.\n\nĐây không phải hộp thư thật.',read:true}
  ],drafts:[]};
 state.v23Menu ||= {calendar:true,mail:true};
 save();
 let mailSelected=state.v23Mail.messages[0]?.id||0, mailTab='inbox',mailQ='';

 function menuEnabled(key){return state.v23Menu[key]!==false;}
 function menuClick(name){goto(name);}
 function daysVisible(){const pref=state.v23CalendarPrefs;let d=parseDate(pref.date),dow=d.getDay(); if(pref.view==='day')return [localDate(d)];if(pref.view==='week'){d.setDate(d.getDate()-dow);return Array.from({length:7},(_,i)=>addDays(localDate(d),i));}const first=new Date(d.getFullYear(),d.getMonth(),1,12);first.setDate(first.getDate()-first.getDay());const end=new Date(d.getFullYear(),d.getMonth()+1,0,12);const weeks=Math.ceil((end.getDate()+new Date(d.getFullYear(),d.getMonth(),1).getDay())/7);return Array.from({length:Math.max(5,weeks)*7},(_,i)=>addDays(localDate(first),i));}
 function eventMatchesDay(e,day){return day>=e.start&&day<=e.end;}
 function filteredEvents(day){const types=state.v23CalendarPrefs.types,extra=types.includes('room')&&C54()?C54().events(day):[];return state.v23Calendar.filter(e=>types.includes(e.category)&&eventMatchesDay(e,day)).concat(extra).sort((a,b)=>(a.time||'00:00').localeCompare(b.time||'00:00'));}
 const tRange=e=>e.time?e.time+(e.endTime?'–'+e.endTime:'')+' ':'';
 function miniMonth(){const pref=state.v23CalendarPrefs,day=parseDate(pref.date),month=day.getMonth(),first=new Date(day.getFullYear(),month,1,12),start=first.getDay();const count=new Date(day.getFullYear(),month+1,0).getDate();const dates=Array.from({length:42},(_,i)=>{const d=new Date(day.getFullYear(),month,1-start+i,12);return localDate(d)});
  return `<div class="v23-minihead"><strong>${day.toLocaleDateString('vi-VN',{month:'long',year:'numeric'})}</strong><span><button title="Tháng trước" onclick="v23MoveMonth(-1)">‹</button><button title="Tháng sau" onclick="v23MoveMonth(1)">›</button></span></div><div class="v23-miniweek">${['CN','T2','T3','T4','T5','T6','T7'].map(s=>`<span>${s}</span>`).join('')}</div><div class="v23-minigrid">${dates.map(dt=>`<button title="${dt}" class="${dt.slice(5,7)!==pnum(month+1)?'muted':''} ${dt===now?'today':''} ${dt===pref.date?'selected':''} ${state.v23Calendar.some(e=>eventMatchesDay(e,dt))||(C54()&&C54().events(dt).length)?'has-event':''}" onclick="v23SelectDate('${dt}')">${parseDate(dt).getDate()}</button>`).join('')}</div>`;
 }
 function sideBar(){const types=Object.keys(CATNAMES),people=[...new Set(state.v23Calendar.map(e=>e.person).filter(n=>n&&n!=='HCNS'))];
  return `<aside class="v23-side">${miniMonth()}<div style="margin-top:22px"><h3>Đang theo dõi</h3>${types.map(k=>`<label class="v23-filter-option"><input type="checkbox" ${state.v23CalendarPrefs.types.includes(k)?'checked':''} onchange="v23ToggleType('${k}',this.checked)"><span class="v23-tag-dot" style="background:${COLORS[k]}"></span>${CATNAMES[k]}</label>`).join('')}</div>
  <div style="margin-top:21px"><h3>Tình trạng nhân sự</h3><p class="v23-overline">Theo lịch demo ngày ${state.v23CalendarPrefs.date.slice(8,10)}/${state.v23CalendarPrefs.date.slice(5,7)}</p>${people.map(name=>{const leave=state.v23Calendar.find(e=>e.person===name&&e.category==='leave'&&eventMatchesDay(e,state.v23CalendarPrefs.date));return `<div class="v23-team-status"><span class="v23-person">${esc(name)}</span><span class="${leave?'v23-onleave':'v23-working'}">${leave?'Đang nghỉ':'Không báo nghỉ'}</span></div>`;}).join('')}</div>
  <p class="v23-softnote">Lịch minh họa trong trình duyệt, <b>chưa đồng bộ</b> lịch và đơn nghỉ phép từ Lark.</p></aside>`;
 }
 function calMonth(){const dates=daysVisible(),month=parseDate(state.v23CalendarPrefs.date).getMonth();return `<div class="v23-monthweek">${['CN','T2','T3','T4','T5','T6','T7'].map(n=>`<div class="v23-weekday">${n}</div>`).join('')}
   ${dates.map(dt=>{const items=filteredEvents(dt);return `<div class="v23-daycell ${parseDate(dt).getMonth()!==month?'other':''} ${state.v23CalendarPrefs.date===dt?'selected':''}" onclick="v23SelectDate('${dt}')"><div class="c54-dayhead"><span class="v23-daynum ${dt===now?'today':''}">${parseDate(dt).getDate()}</span>${lunarTag(dt)}</div>${items.slice(0,3).map(e=>`<button class="v23-eventchip" style="--evcolor:${esc(e.color||COLORS[e.category])}" onclick="event.stopPropagation();v23ShowEvent('${sid(e.id)}')" title="${esc(tRange(e)+e.title+(e.room?' · '+e.room:''))}">${e.time?esc(e.time)+' ':''}${esc(e.title)}</button>`).join('')}${items.length>3?`<div class="v23-more">+${items.length-3} sự kiện</div>`:''}</div>`}).join('')}</div>`;}
 function eventLine(e){return `<div class="v23-line" onclick="v23ShowEvent('${sid(e.id)}')"><span class="v23-tag-dot" style="background:${esc(e.color||COLORS[e.category])}"></span><div><strong>${esc(e.title)}</strong><small>${esc(e.person)} · ${e.time?esc(e.time+(e.endTime?'–'+e.endTime:''))+' · ':''}${esc(CATNAMES[e.category])}${e.room?' · '+esc(e.room):''}</small></div><span style="color:#70829a">›</span></div>`;}
 function dayAgenda(day){const es=filteredEvents(day),L=window.GOKU&&window.GOKU.lunar;return `<div class="v23-daylist"><div class="between"><div><strong>${v23Day(day)}</strong>${L?`<div class="c54-lunarline">Âm lịch: ${esc(L.describe(day))}${L.feast(day)?' · <b>'+esc(L.feast(day))+'</b>':''}</div>`:''}</div><div class="c54-dayacts"><button class="ghost" onclick="v23OpenEventForm('${day}')">＋ Tạo sự kiện</button>${C54()?`<button class="ghost" onclick="GOKU.cal54.openForm({day:'${day}'})">＋ Đặt phòng họp</button>`:''}</div></div>${es.map(eventLine).join('')||'<div class="empty">Ngày này chưa có sự kiện trong lịch demo.</div>'}</div>`;}
 function calWeek(){const dates=daysVisible();return `<div class="v23-weeks">${dates.map(day=>`<div class="v23-weekcol ${day===now?'c54-today':''}"><div class="v23-weekname">${parseDate(day).toLocaleDateString('vi-VN',{weekday:'short',day:'numeric',month:'numeric'})} ${lunarTag(day)}</div>${filteredEvents(day).map(e=>`<button onclick="v23ShowEvent('${sid(e.id)}')" class="v23-eventchip" style="white-space:normal;--evcolor:${esc(e.color||COLORS[e.category])}">${esc(tRange(e))}${esc(e.title)}${e.room&&e.category==='room'?`<small class="c54-chiproom">${esc(e.room)}</small>`:''}</button>`).join('')||'<span class="v23-overline">—</span>'}</div>`).join('')}</div>`;}
 function calendarPage(){const pref=state.v23CalendarPrefs,selected=parseDate(pref.date);if(pref.view==='rooms'&&!C54())pref.view='day';let label=pref.view==='month'?selected.toLocaleDateString('vi-VN',{month:'long',year:'numeric'}):pref.view==='week'?'Tuần của '+selected.toLocaleDateString('vi-VN',{day:'numeric',month:'long'}):v23Day(pref.date);
  return `<div class="hrow"><div><h1 class="title">Lịch công ty</h1><p class="sub">Tổng quan gặp khách, lịch họp, công việc và tình trạng nghỉ phép của nhân sự.</p></div><div class="c54-headacts"><button class="ghost" onclick="v23OpenEventForm()">＋ Tạo sự kiện</button>${C54()?`<button class="btn" onclick="GOKU.cal54.openForm()">＋ Đặt phòng họp</button>`:''}</div></div><div class="v23-layout">${sideBar()}<section class="v23-calendar-main"><div class="v23-cal-tools"><div class="v23-cal-actions"><button onclick="v23SelectDate('${now}')">Hôm nay</button><button title="Trước" onclick="v23Shift(-1)">‹</button><button title="Sau" onclick="v23Shift(1)">›</button><strong>${esc(label)}</strong></div><div class="v23-segment">${[['day','Ngày'],['week','Tuần'],['month','Tháng']].concat(C54()?[['rooms','Phòng họp']]:[]).map(([v,l])=>`<button class="${pref.view===v?'on':''}" onclick="v23SetView('${v}')">${l}</button>`).join('')}</div></div><p class="v23-overline" style="margin-top:11px">Lịch CRM mô phỏng · Kết nối Lark Calendar và duyệt nghỉ phép sẽ được thiết lập trên máy chủ.</p>${pref.view==='rooms'?C54().roomsView(pref.date):pref.view==='month'?calMonth()+dayAgenda(pref.date):pref.view==='week'?calWeek():`<div class="v23-one-day">${dayAgenda(pref.date)}</div>`}</section></div>`;
 }
 window.v23SelectDate=function(s){state.v23CalendarPrefs.date=s;save();render();};
 window.v23MoveMonth=function(delta){let d=parseDate(state.v23CalendarPrefs.date);d.setDate(1);d.setMonth(d.getMonth()+delta);v23SelectDate(localDate(d));};
 window.v23SetView=function(v){state.v23CalendarPrefs.view=v;save();render();};
 window.v23Shift=function(delta){let pref=state.v23CalendarPrefs,d=parseDate(pref.date);if(pref.view==='month'){d.setDate(1);d.setMonth(d.getMonth()+delta)}else d.setDate(d.getDate()+delta*(pref.view==='week'?7:1));v23SelectDate(localDate(d));};
 window.v23ToggleType=function(kind,on){let vals=new Set(state.v23CalendarPrefs.types);on?vals.add(kind):vals.delete(kind);state.v23CalendarPrefs.types=[...vals];save();render();};
 function modal(markup){let el=document.createElement('div');el.className='v23-modalbg';el.id='v23-modal';el.innerHTML=`<div class="v23-modal">${markup}</div>`;el.addEventListener('click',e=>{if(e.target===el)el.remove()});document.body.append(el);}
 window.v23CloseModal=function(){document.getElementById('v23-modal')?.remove()};
 window.v23OpenEventForm=function(date){const dt=date||state.v23CalendarPrefs.date;modal(`<div class="between"><h2>Tạo sự kiện nội bộ</h2><button class="ghost" onclick="v23CloseModal()">✕</button></div><div class="v23-formgrid"><label class="full">Tiêu đề<input id="v23ev_title" class="field" placeholder="Ví dụ: Gặp khách dự án mới"></label><label>Loại lịch<select id="v23ev_category" class="field">${Object.entries(CATNAMES).map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select></label><label>Nhân sự<input id="v23ev_person" class="field" placeholder="Họ tên"></label><label>Ngày bắt đầu<input id="v23ev_start" type="date" class="field" value="${dt}"></label><label>Ngày kết thúc<input id="v23ev_end" type="date" class="field" value="${dt}"></label><label>Giờ (tùy chọn)<input id="v23ev_time" type="time" class="field" value="09:00"></label><label>Địa điểm<input id="v23ev_room" class="field" placeholder="Địa điểm họp"></label><label class="full">Ghi chú<textarea id="v23ev_detail" class="field" rows="3" placeholder="Nội dung"></textarea></label></div><p class="v23-softnote">Sự kiện chỉ được lưu trên trình duyệt hiện tại, chưa gửi lời mời và chưa tạo lịch trên Lark.</p><div class="between"><button class="ghost" onclick="v23CloseModal()">Hủy</button><button class="btn" onclick="v23SaveEvent()">Lưu sự kiện</button></div>`);};
 window.v23SaveEvent=function(){const title=$('#v23ev_title')?.value.trim(),start=$('#v23ev_start')?.value,end=$('#v23ev_end')?.value;if(!title||!start||!end){notice('Nhập tiêu đề và ngày bắt đầu/kết thúc');return;}if(end<start){notice('Ngày kết thúc không được trước ngày bắt đầu');return;}state.v23Calendar.push({id:Date.now(),title,person:$('#v23ev_person').value.trim()||'Chưa phân công',category:$('#v23ev_category').value,start,end,time:$('#v23ev_time').value,detail:$('#v23ev_detail').value,room:$('#v23ev_room').value});state.v23CalendarPrefs.date=start;save();v23CloseModal();render();notice('Đã lưu sự kiện lịch demo')};
 window.v23ShowEvent=function(id){if(/^bk_\d+$/.test(String(id))&&C54())return C54().open(Number(String(id).slice(3)));let e=state.v23Calendar.find(v=>String(v.id)===String(id));if(!e)return;modal(`<div class="between"><h2>${esc(e.title)}</h2><button class="ghost" onclick="v23CloseModal()">✕</button></div><p><span class="v23-tag-dot" style="background:${COLORS[e.category]}"></span> ${esc(CATNAMES[e.category])}</p><p><b>Nhân sự:</b> ${esc(e.person)}</p><p><b>Thời gian:</b> ${esc(e.start)}${e.end!==e.start?' → '+esc(e.end):''} ${esc(e.time||'Cả ngày')}</p><p><b>Địa điểm:</b> ${esc(e.room||'—')}</p><div class="v23-softnote">${esc(e.detail||'Không có ghi chú')}</div><button class="ghost" onclick="v23CloseModal()">Đóng</button>`)};

 // Mail interface. No credentials, no remote network requests or pretending real mail was fetched.
 function mailboxItems(){if(mailTab==='drafts')return state.v23Mail.drafts;return state.v23Mail.messages.filter(m=>(m.subject+' '+m.from+' '+m.email).toLocaleLowerCase('vi').includes(mailQ.toLocaleLowerCase('vi')));}
 function mailPage(){if(window.GOKU&&GOKU.mail57)return GOKU.mail57.page(); // V5.7: trang Email lấy CRM làm trung tâm (v57/mail.js)
   let all=mailboxItems();let selected=all.find(x=>x.id===mailSelected)||all[0];if(selected)mailSelected=selected.id;
   return `<div class="hrow"><div><h1 class="title">Email</h1><p class="sub">Khu vực làm việc email ngay trong CRM · Dựng sẵn giao diện để kết nối API khi có máy chủ.</p></div><button class="btn" onclick="v23Compose()">＋ Soạn email</button></div>
   <div class="v23-warn" style="margin-top:18px"><strong>Chưa kết nối Lark Mail.</strong> Các email dưới đây chỉ là dữ liệu mẫu; CRM chưa tải hộp thư hoặc gửi email thật. <button class="ghost" onclick="v23ShowLarkSetup()">Hướng dẫn kết nối</button></div>
   <div class="v23-mail-toolbar"><div class="v23-mailnav"><button class="${mailTab==='inbox'?'active':''}" onclick="v23MailTab('inbox')">Hộp thư mẫu</button><button class="${mailTab==='drafts'?'active':''}" onclick="v23MailTab('drafts')">Nháp CRM (${state.v23Mail.drafts.length})</button></div><input class="field" placeholder="Tìm trong email mẫu" value="${esc(mailQ)}" oninput="v23MailSearch(this.value)"></div>
   <div class="v23-mailgrid"><div class="v23-maillist">${all.length?all.map(m=>`<button class="v23-mailitem ${mailSelected===m.id?'active':''}" onclick="v23MailOpen(${m.id})"><strong>${m.read?'':'● '}${esc(m.subject||'(Không có tiêu đề)')}</strong><small>${esc(m.from||m.to||'Bản nháp')} · ${esc(m.date||'')}</small><div class="v21-thin">${esc((m.body||'').slice(0,85))}</div></button>`).join(''):'<div class="empty">Không có email trong mục này.</div>'}</div><div class="v23-mailbody">${selected?`<h3>${esc(selected.subject||'(Không có tiêu đề)')}</h3><p class="v23-overline">${mailTab==='drafts'?'Gửi tới: ':'Từ: '}${esc(selected.to||selected.email||'')} · ${esc(selected.date||'')}</p><div class="v23-content">${esc(selected.body||'')}</div>${mailTab==='drafts'?`<button class="ghost" style="margin-top:17px" onclick="v23Compose(${selected.id})">✎ Sửa bản nháp</button>`:`<button class="ghost" style="margin-top:17px" onclick="v23Reply(${selected.id})">↩ Soạn trả lời nháp</button>`}`:'<p class="empty">Chọn email để xem nội dung.</p>'}</div></div>`;
 }
 window.v23MailTab=function(v){mailTab=v;mailSelected=0;render();};
 window.v23MailOpen=function(id){mailSelected=id;const m=state.v23Mail.messages.find(x=>x.id===id);if(m)m.read=true;save();render();};
 window.v23MailSearch=function(q){mailQ=q;mailSelected=0;render();let el=document.querySelector('.v23-mail-toolbar input');if(el){el.focus();el.setSelectionRange(q.length,q.length)}};
 window.v23Reply=function(id){let m=state.v23Mail.messages.find(x=>x.id===id);if(m)v23Compose(0,m.email||'', 'Re: '+(m.subject||''));};
 window.v23Compose=function(id=0,to='',subject=''){const d=state.v23Mail.drafts.find(x=>x.id===id);modal(`<div class="between"><h2>Soạn email · Lưu nháp CRM</h2><button class="ghost" onclick="v23CloseModal()">✕</button></div><div class="v23-formgrid"><label class="full">Gửi tới<input class="field" id="v23mail_to" type="email" value="${esc(d?.to||to)}" placeholder="email@congty.com"></label><label class="full">Tiêu đề<input class="field" id="v23mail_subject" value="${esc(d?.subject||subject)}" placeholder="Tiêu đề email"></label><label class="full">Nội dung<textarea class="field" id="v23mail_body" rows="9">${esc(d?.body||'')}</textarea></label></div><p class="v23-softnote"><b>Bản demo không gửi email thật.</b> Anh có thể lưu bản nháp tại đây, sau đó sao chép qua Lark Mail. Khi triển khai backend, mới kết nối hộp thư và chức năng gửi.</p><div class="between"><button class="ghost" onclick="v23CloseModal()">Hủy</button><button class="btn" onclick="v23SaveDraft(${d?.id||0})">Lưu nháp</button></div>`);};
 window.v23SaveDraft=function(id){let to=$('#v23mail_to')?.value.trim(),subject=$('#v23mail_subject')?.value.trim(),body=$('#v23mail_body')?.value.trim();if(!to||!subject){notice('Vui lòng nhập người nhận và tiêu đề');return;}let d=state.v23Mail.drafts.find(x=>x.id===id);if(!d){d={id:Date.now()};state.v23Mail.drafts.unshift(d)}Object.assign(d,{to,subject,body,from:'Nháp CRM',date:new Date().toLocaleDateString('vi-VN'),read:true});mailTab='drafts';mailSelected=d.id;save();v23CloseModal();render();notice('Đã lưu nháp trong trình duyệt, chưa gửi Lark')};
 window.v23ShowLarkSetup=function(){modal(`<div class="between"><h2>Kết nối Email & Lịch Lark</h2><button class="ghost" onclick="v23CloseModal()">✕</button></div><p>Để đồng bộ hai chiều, cần ứng dụng nội bộ trên <b>Lark Open Platform</b> và máy chủ CRM bảo mật:</p><ol><li>Tạo ứng dụng nội bộ và xác định phạm vi người dùng được phép truy cập.</li><li>Xin quyền theo nhu cầu: Mail đọc/gửi email, Calendar đọc/tạo sự kiện, Approval đọc trạng thái nghỉ phép và Contact đọc nhân sự.</li><li>Người dùng đăng nhập/ủy quyền qua OAuth; token lưu phía backend, không đặt trong HTML.</li><li>CRM gọi API với tài khoản được ủy quyền; dữ liệu email và lịch chỉ hiển thị theo đúng quyền đã cấp.</li><li>Cấu hình webhook hoặc đồng bộ định kỳ, kiểm tra nhật ký và gia hạn token.</li></ol><p class="v23-softnote">Bản hiện tại chưa tạo ứng dụng Lark, chưa xin quyền và chưa có máy chủ API. Không nhập mật khẩu hoặc token Lark vào bản demo.</p><div class="between"><a class="ghost" href="https://open.larksuite.com/" rel="noopener" target="_blank">Mở Lark Open Platform ↗</a><button class="btn" onclick="v23CloseModal()">Đã hiểu</button></div>`)};

 // Make new modules accessible from left navigation, plus compact mobile shortcuts.
 let oldRender=render;
 render=function(){
   oldRender();
   const main=document.querySelector('.content');
   if(main&&page==='calendar')main.innerHTML=calendarPage();
   if(main&&page==='mail')main.innerHTML=mailPage();
   const side=document.querySelector('.side');
   if(side){
     const tasks=[...side.querySelectorAll('.nav')].find(x=>x.textContent.includes('Việc cần làm'));
     const reports=[...side.querySelectorAll('.nav')].find(x=>x.textContent.includes('Báo cáo'));
     function insert(key,label,icon){if(!menuEnabled(key))return;const nav=document.createElement('button');nav.className='nav '+(page===key?'active':'');nav.innerHTML=`<span class="navicon">${icon}</span><span>${label}</span>`;nav.onclick=()=>menuClick(key);
       nav.setAttribute('data-page',key);if(key==='mail'){nav.setAttribute('onclick',"goto('mail')");nav.onclick=null;const G=window.GOKU;if(G&&G.canOpen&&!G.canOpen('mail')){nav.style.display='none';nav.setAttribute('data-v48-hidden','1');}} // V5.7: nhãn "Email" – khoá trang theo goto('mail'), ẩn theo quyền
       if(key==='calendar'&&tasks)tasks.after(nav);else if(reports)reports.before(nav);else side.append(nav);}
     insert('calendar','Lịch công ty','▦');insert('mail','Email','✉');
   }
   const bottom=document.querySelector('.mobileBottomNav');
   if(bottom){let n=document.createElement('button');n.className=page==='calendar'?'active':'';n.innerHTML='▦<small>Lịch</small>';n.onclick=()=>goto('calendar');bottom.append(n);}
 };
 const oldSettings=settings;
 settings=function(){return oldSettings()+`<div class="card" style="margin-top:16px"><h3>Hiển thị phân hệ mới · V2.3</h3><p class="sub">Tùy chọn ẩn/hiện Lịch công ty và Email.</p><div class="v21-settings-grid">${[['calendar','Lịch công ty'],['mail','Email']].map(([k,n])=>`<label class="v21-check"><input type="checkbox" ${menuEnabled(k)?'checked':''} onchange="v23SetMenu('${k}',this.checked)">${n}</label>`).join('')}</div></div>`;};
 window.v23SetMenu=function(k,on){state.v23Menu[k]=on;save();render()};
 let oldGoto=goto;
 goto=function(p){if((p==='calendar'&&!menuEnabled('calendar'))||(p==='mail'&&!menuEnabled('mail'))){notice('Mục này đang ẩn trong Cấu hình');return;}return oldGoto(p);};
 // On role switch, prevent showing other department's saved commission report mode; wrapped V2.2 reports enforces tabs.
 const oldPersona = typeof v2TaskListForAssistant === 'function'?v2TaskListForAssistant:null;
 if(oldPersona){
   v2TaskListForAssistant=function(){let tasks=oldPersona();let c=state.v23Calendar;
     let days=[now,addDays(now,1)];
     let label=e=>e.category==='leave'?'Nghỉ phép: '+e.person:e.title+' · '+e.person;
     c.filter(e=>days.some(day=>eventMatchesDay(e,day)) && e.category==='meeting')
       .filter(e=>e.person===((window.GOKU&&GOKU.me)?GOKU.me():v2Role().name)) // V5.1: chỉ lịch của chính mình
       .forEach(e=>tasks.push({text:label(e),due:e.start+'T'+(e.time||'08:00')}));
     return tasks;
   };
 }
 
})();
