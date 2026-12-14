// Goku CRM V3.5 - máy chủ tự tạo và kết thúc các nhiệm vụ nghiệp vụ.
// Không phụ thuộc trang trình duyệt đang mở. Dùng khoá tự động duy nhất để ngăn tạo trùng.
const dayFromNow = (n = 0) => {
  // V4.6.2: tính theo giờ Việt Nam (máy chủ/Docker chạy UTC → 00:00–07:00 từng bị lùi 1 ngày)
  return new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10) + 'T17:00';
};
const now = () => new Date().toISOString();
const list = x => Array.isArray(x) ? x : [];
// V4.9: nhận cả bản ghi lẫn id thô – trước đây sid(deal.id) / sid(c.dealId) luôn ra 'undefined' nên từ deal Chốt thứ 2 trở đi
// luồng tự động "tìm thấy" hợp đồng / dự án của deal đầu tiên và không tạo hợp đồng nháp + dự án mới
const sid = x => String(x !== null && typeof x === 'object' ? x.id : x);
const findById = (items, id) => items.find(x => String(x.id) === String(id));
function addTask(tasks, input) {
  if (tasks.some(t => t.autoKey === input.autoKey)) return false;
  tasks.unshift({ id: `auto_${input.autoKey}`, text: input.text, sales: '', owners: [], start:'', done:false,
    due: dayFromNow(input.dayOffset || 0), priority: input.priority || 'Cao', listId: input.listId || 'general',
    ownerRole: input.ownerRole || '', refType: input.refType || '', refId: input.refId || '', projectId: input.projectId || '',
    createdBy: 'Luồng tự động Goku CRM', createdAt: now(), subtasks: [], comments: [], autoKey:input.autoKey });
  return true;
}
const ymd = d => String(d || '').slice(0, 10);
const readyForMoney = r => r.noInvoice === true || !r.step || ['issued', 'paid'].includes(r.step);
function closeTask(tasks, key, by) { const t = tasks.find(t => t.autoKey === key); if (t && !t.done) { t.done = true; t.completedAt = now(); t.completedBy = by || 'Hệ thống'; return true; } return false; }
function setDue(t, day, hour = '09:00') { if (t && day && !t.done) { const v = ymd(day) + 'T' + hour; if (t.due !== v) { t.due = v; return true; } } return false; }
function stageCovered(c, receipts, stageId) {
  // đợt đã có phiếu thu (đang xử lý hoặc đã xác nhận) đủ số tiền → không cần nhắc nữa
  const sched = list(c.schedule); let paid = list(receipts).filter(r => String(r.contractId) === String(c.id) && r.status !== 'Đã huỷ').reduce((n, r) => n + Number(r.amount || 0), 0);
  for (const s of sched) { const amt = Math.round(Number(c.total || 0) * Number(s.percent || 0) / 100); const cov = Math.min(amt, Math.max(0, paid)); paid -= cov; if (String(s.id) === String(stageId)) return cov >= amt - 1; }
  return true;
}
function draftContract(deal, contracts) {
  const existing = contracts.find(c => sid(c.dealId) === sid(deal.id) && c.status !== 'Đã huỷ');
  if (existing) return existing;
  const yr = new Date().getFullYear(), n = contracts.filter(c => String(c.code||'').startsWith(`HĐ-${yr}-`)).length + 1;
  let i=n,code=`HĐ-${yr}-${String(i).padStart(3,'0')}`;
  while(contracts.some(c=>c.code===code)) code=`HĐ-${yr}-${String(++i).padStart(3,'0')}`;
  // V4.6: chiết khấu trừ vào giá trị HĐ (tính VAT); refund ghi riêng, trừ khi tính hoa hồng
  const grossValue=Math.max(0,Number(deal.price||0)),discount=Math.max(0,Number(deal.discount||0)),refund=Math.max(0,Number(deal.refund||0));
  const value=Math.max(0,grossValue-discount);
  const vatRate=(()=>{if(/^(0|5|8|10|KCT)$/.test(String(deal.vat)))return String(deal.vat);const w={};for(const x of list(deal.serviceItems)){const v=String(x.vat??'8')||'8';w[v]=(w[v]||0)+Number(x.amount||0);}const b=Object.keys(w).sort((a,b)=>w[b]-w[a])[0];return /^(0|5|8|10|KCT)$/.test(b||'')?b:'8';})(), vatAmount=Math.round(value*((vatRate==='KCT')?0:(Number(vatRate)||0))/100);
  const c={id:`hd_auto_${deal.id}`,code,dealId:deal.id,quote:deal.quote||'',name:deal.name||'',customer:deal.customer||'',sales:deal.sales||'',mktOwner:deal.mktOwner||'',contractType:'contract',invoiceRequired:true,dealType:'auto',grossValue,discount,refund,value,vatRate,vatAmount,total:value+vatAmount,signDate:'',start:'',end:'',status:'Nháp',commissionRate:Number(deal.commissionRate||0),items:Array.isArray(deal.quoteItems)?deal.quoteItems:[],marketingShare:Number(deal.marketingShare||0),schedule:[{id:1,label:'Tạm ứng khi ký',percent:50,due:''},{id:2,label:'Nghiệm thu & bàn giao',percent:50,due:''}],quoteDoc:deal.quotationDoc||'',link:'',note:'Hồ sơ tạo khi Cơ hội chuyển Chốt. Admin hồ sơ kiểm tra trước khi phát hành.',createdBy:'Luồng tự động CRM',createdByWorkflow:true,createdAt:now()};
  contracts.unshift(c);return c;
}
function projectFromDeal(deal, contract, projects) {
  let p = projects.find(p => sid(p.dealId) === sid(deal.id));
  if (!p) { const svc=[...new Set([...(Array.isArray(deal.serviceItems)?deal.serviceItems.map(x=>x.service):[]),...String(deal.service||'').split(/[,+]/)].map(x=>String(x||'').trim()).filter(Boolean))];
    // V3.8: dự án theo mô hình Lark Base của Goku (Project → Epic → Task), PM mặc định là Account của cơ hội
    p={id:`prj_deal_${deal.id}`,code:`DA-${new Date().getFullYear()}-${deal.id}`,name:deal.name||'',customer:deal.customer||'',dealId:deal.id,contractId:contract?.id||'',status:'Chờ hợp đồng',stage:'Not Started',category:'Client',priority:'Medium',services:svc,closedDate:new Date().toISOString().slice(0,10),brief:deal.quotationDoc||deal.brief||'',sales:deal.sales||'',account:deal.account||'',pm:deal.account||'',productionLead:'',members:[],production:'',deadline:deal.deadline||'',createdAt:now(),createdBy:'Luồng CRM',createdByWorkflow:true,notes:''};projects.unshift(p); }
  if(contract)p.contractId=contract.id;
  return p;
}
// ===================== V5.1 · Hợp đồng: phát sinh nghiệm thu, hồ sơ hoàn thiện, chuyển bước Kế toán =====================
// Bước hồ sơ hợp đồng với Kế toán (khác trạng thái ký `status`):
//  drafting   – Admin hồ sơ soạn hợp đồng & hồ sơ
//  accounting – đã chuyển Kế toán: lập hợp đồng nháp / hoá đơn nháp, đính kèm lại
//  confirming – Chờ xác nhận: Sales / Admin xác nhận với khách
//  confirmed  – Khách đã xác nhận: chờ Kế toán xuất chính thức
//  official   – Đã xuất chính thức
export const ACC_STEPS = ['drafting', 'accounting', 'confirming', 'confirmed', 'official'];
const SIGNED = ['Đã ký', 'Đang thực hiện', 'Hoàn thành'];
/** Hợp đồng cũ (trước V5.1) chưa có `accStep` → suy ra theo trạng thái ký hiện tại, không ghi vào dữ liệu */
export function accStepOf(c) {
  if (c && ACC_STEPS.includes(c.accStep)) return c.accStep;
  return c && SIGNED.includes(c.status) ? 'official' : 'drafting';
}
// Trường do MÁY CHỦ quản lý (chỉ đổi qua API /api/contracts51/...): trình duyệt gửi bản cũ / thiếu trường
// khi lưu hợp đồng thì giữ nguyên giá trị đang lưu → nhiều người cùng sửa không làm mất bước / phát sinh / hoa hồng.
export const SERVER_FIELDS = {
  contracts: ['acceptance', 'acceptanceTotal', 'acceptanceLog', 'docsComplete', 'docsChecklist', 'docsNote', 'docsCompleteBy', 'docsCompleteAt', 'docsLog',
    'accStep', 'accLog', 'accFiles', 'accArchive', 'accStepAt', 'accStepBy', 'commissionRateSource', 'commissionLog', 'commissionBy', 'commissionAt'],
  deals: ['acceptanceAdjust', 'priceAfterAcceptance']
};
export function protectServerFields(key, op, current) {
  const fields = SERVER_FIELDS[key];
  if (!fields || !op) return op;
  const byId = new Map((Array.isArray(current) ? current : []).map(r => [String(r?.id), r]));
  const fix = rec => {
    if (!rec || typeof rec !== 'object' || rec.id === undefined) return rec;
    const prev = byId.get(String(rec.id));
    let out = null;
    for (const f of fields) {
      const has = f in rec, had = !!prev && f in prev;
      if (!has && !had) continue;
      if (had && JSON.stringify(prev[f]) === JSON.stringify(rec[f])) continue;
      out = out || { ...rec };
      if (had) out[f] = prev[f]; else delete out[f];
    }
    return out || rec;
  };
  if (op.type === 'set' && Array.isArray(op.value)) return { ...op, value: op.value.map(fix) };
  if (op.type === 'items' && Array.isArray(op.upserts)) return { ...op, upserts: op.upserts.map(fix) };
  return op;
}
const vatPct = v => (v === 'KCT' || v === '' || v == null) ? 0 : (Number(v) || 0);
export const acceptanceSum = lines => list(lines).reduce((s, x) => s + (x?.kind === 'dec' ? -1 : 1) * Math.max(0, Math.round(Number(x?.amount) || 0)), 0);
/** V5.3: dòng phát sinh có % VAT riêng (`vatRate` là số). Dòng cũ V5.1 (không có `vatRate`) → VAT theo % VAT của hợp đồng. */
export const lineHasVat = x => x && x.vatRate !== undefined && x.vatRate !== null && x.vatRate !== '';
export function acceptanceParts(c) {
  const lines = Array.isArray(c.acceptance) ? c.acceptance : null;
  if (!lines) { const a = Number(c.acceptanceTotal) || 0; return { net: a, legacy: a, ownVat: 0 }; }
  let net = 0, legacy = 0, ownVat = 0;
  for (const x of lines) {
    const s = x?.kind === 'dec' ? -1 : 1, a = Math.max(0, Math.round(Number(x?.amount) || 0));
    net += s * a;
    if (lineHasVat(x)) ownVat += s * Math.round(a * vatPct(x.vatRate) / 100); else legacy += s * a;
  }
  return { net, legacy, ownVat };
}
/**
 * Giá trị HĐ = Giá trị trước chiết khấu − Chiết khấu + Phát sinh nghiệm thu (trước VAT).
 * VAT = VAT của HĐ gốc (+ dòng phát sinh cũ không có % VAT riêng, tính theo % VAT HĐ như V5.1) + VAT từng dòng phát sinh V5.3.
 * `total` = TỔNG HĐ + PHÁT SINH sau VAT – là con số duy nhất dùng cho lịch thanh toán, công nợ, nhắc thu (không có grandTotal riêng).
 */
export function contractMoney(c) {
  const p = acceptanceParts(c), stored = Number(c.acceptanceTotal) || 0;
  const gross = c.grossValue == null || c.grossValue === '' ? Math.max(0, (Number(c.value) || 0) + (Number(c.discount) || 0) - stored) : Math.max(0, Number(c.grossValue) || 0);
  const discount = Math.max(0, Math.min(gross, Number(c.discount) || 0));
  const value = Math.max(0, gross - discount + p.net);
  const vatAmount = Math.round(Math.max(0, gross - discount + p.legacy) * vatPct(c.vatRate) / 100) + p.ownVat;
  const baseValue = gross - discount, baseVat = Math.round(baseValue * vatPct(c.vatRate) / 100);
  return { grossValue: gross, value, vatAmount, total: value + vatAmount, baseValue, baseVat, accNet: p.net, accVat: vatAmount - baseVat };
}
/**
 * Tổng hợp đồng đổi (phát sinh nghiệm thu) → giữ nguyên số tiền các đợt đã lập phiếu thu đủ, phần chênh lệch
 * dồn vào đợt CHƯA thu cuối cùng (thường là đợt nghiệm thu); hết đợt để dồn thì thêm đợt "Phát sinh nghiệm thu".
 * Trả về lịch mới (tỷ lệ % tính lại theo tổng mới, 8 chữ số thập phân để số tiền từng đợt không lệch).
 */
export function rebalanceSchedule(schedule, oldTotal, newTotal, coveredAmount = 0) {
  const sched = list(schedule).map(s => ({ ...s }));
  if (!sched.length || !(newTotal > 0)) return sched;
  const amts = sched.map(s => Math.round(oldTotal * (Number(s.percent) || 0) / 100));
  let paid = Math.max(0, coveredAmount);
  const cov = amts.map(a => { const c = Math.min(a, paid); paid -= c; return c; });
  let delta = Math.round(newTotal - amts.reduce((a, b) => a + b, 0));
  if (delta > 0) {
    for (let i = sched.length - 1; i >= 0; i--) if (cov[i] < amts[i]) { amts[i] += delta; delta = 0; break; }
  } else if (delta < 0) {
    for (let i = sched.length - 1; i >= 0 && delta < 0; i--) { const take = Math.min(Math.max(0, amts[i] - cov[i]), -delta); amts[i] -= take; delta += take; }
  }
  if (delta > 0) { sched.push({ id: Date.now(), label: 'Phát sinh nghiệm thu', percent: 0, due: '', condition: 'Theo biên bản nghiệm thu thực tế' }); amts.push(delta); delta = 0; }
  if (delta < 0) throw Object.assign(new Error('Phần giảm vượt quá số tiền các đợt chưa thu – cần điều chỉnh phiếu thu trước.'), { status: 400 });
  let acc = 0;
  sched.forEach((s, i) => { if (i < sched.length - 1) { s.percent = Math.round(amts[i] / newTotal * 1e10) / 1e8; acc += s.percent; } else s.percent = Math.round((100 - acc) * 1e8) / 1e8; });
  return sched;
}
let HOOKS = {};
/** contracts-v51.js đăng ký: policyRate(contract, get) → % hoa hồng theo chính sách khi hợp đồng mới chưa có % */
export function setContractHooks(h) { HOOKS = { ...HOOKS, ...h }; }
const ACC_TASK = {
  accounting: c => ({ key: 'contract-acc', text: `Lập hợp đồng nháp / hoá đơn nháp & đính kèm: ${c.code || ''} – ${c.customer || ''}`, ownerRole: 'accountant', listId: 'finance' }),
  confirming: c => ({ key: 'contract-confirm', text: `Xác nhận với khách hợp đồng / hoá đơn nháp: ${c.code || ''} – ${c.customer || ''}`, ownerRole: 'sales', listId: 'sales', owner: c.sales || '' }),
  confirmed: c => ({ key: 'contract-issue', text: `Xuất hợp đồng / hoá đơn chính thức: ${c.code || ''} – ${c.customer || ''}`, ownerRole: 'accountant', listId: 'finance' }),
  official: c => c.status === 'Nháp' ? { key: 'contract-sign', text: `Hoàn tất ký & chuyển "Đã ký": ${c.code || ''} – ${c.customer || ''}`, ownerRole: 'project_admin', listId: 'docs' } : null,
  drafting: c => list(c.accLog).length ? { key: 'contract-fix', text: `Chỉnh sửa hồ sơ hợp đồng theo yêu cầu: ${c.code || ''} – ${c.customer || ''}`, ownerRole: 'project_admin', listId: 'docs' } : null
};
const ACC_KEYS = ['contract-acc', 'contract-confirm', 'contract-issue', 'contract-sign', 'contract-fix'];
function syncAccTasks(c, tasks) {
  let changed = false;
  const id = String(c.id), round = list(c.accLog).length, step = accStepOf(c);
  const want = c.status === 'Đã huỷ' ? null : ACC_TASK[step]?.(c);
  const wantKey = want ? `${want.key}-${id}-${round}` : '';
  for (const t of tasks) {
    if (t.done || t.refType !== 'contract' || String(t.refId) !== id || !ACC_KEYS.some(k => String(t.autoKey || '').startsWith(k + '-'))) continue;
    if (t.autoKey !== wantKey) { t.done = true; t.completedAt = now(); t.completedBy = 'Hệ thống (hợp đồng chuyển bước)'; changed = true; }
  }
  if (want && addTask(tasks, { autoKey: wantKey, text: want.text, ownerRole: want.ownerRole, listId: want.listId, refType: 'contract', refId: c.id, projectId: c.dealId ? `prj_deal_${c.dealId}` : '', dayOffset: 1 })) {
    if (want.owner) { tasks[0].owners = [want.owner]; tasks[0].sales = want.owner; }
    changed = true;
  }
  return changed;
}

/** V5.22: HĐ huỷ / xoá → huỷ phiếu chờ xác nhận + đóng việc nhắc thu / hồ sơ còn mở (công nợ của HĐ về 0) */
function cancelContractDebt(ids, tasks, get, persist, changedTasks) {
  const receipts = list(get('receipts')); let rch = false; const rids = new Set();
  const out = receipts.map(r => {
    if (!r || !ids.has(sid(r.contractId))) return r;
    rids.add(sid(r));
    if (r.status !== 'Chờ xác nhận') return r;
    rch = true;
    return { ...r, status: 'Đã huỷ', autoCancelledByContract: true, cancelledAt: now(), cancelledBy: 'Hệ thống (hợp đồng đã huỷ / xoá)', cancelReason: 'Hợp đồng đã huỷ / xoá – công nợ về 0' };
  });
  if (rch) persist('receipts', out);
  for (const t of tasks) {
    if (!t || t.done) continue;
    const k = String(t.autoKey || '');
    const own = (t.refType === 'contract' && ids.has(sid(t.refId))) || (t.refType === 'receipt' && rids.has(sid(t.refId))) || [...ids].some(id => k.startsWith(`contract-stage-${id}-`));
    if (own) { t.done = true; t.completedAt = now(); t.completedBy = 'Hệ thống (hợp đồng đã huỷ / xoá)'; changedTasks(); }
  }
}

/**
 * snapshots: Map<key, old value> only for touched keys; current is already written.
 * get(key) and persist(key,value) execute within the caller's SQLite transaction.
 */
export function reconcileServerWorkflow(snapshots, get, persist) {
  // V3.6: chỉ đọc dữ liệu khi có thay đổi ở khoá liên quan (tránh parse toàn bộ nhiệm vụ/hợp đồng ở mỗi lần lưu)
  if(!['leads','deals','contracts','projects','receipts'].some(k=>snapshots.has(k)))return [];
  const keyChanges=new Set();
  const tasks=[...list(get('tasks'))], contracts=[...list(get('contracts'))], projects=[...list(get('projects'))];
  const prev=k=>list(snapshots.get(k));
  const changed=(k)=>snapshots.has(k) && snapshots.get(k)!==undefined;
  const changedTasks=()=>keyChanges.add('tasks');
  // V5.1: ảnh chụp bước hồ sơ / trạng thái hợp đồng TRƯỚC khi luồng tự động sửa (nhận biết hợp đồng mới & chuyển bước)
  const accSig=c=>`${c.status}|${accStepOf(c)}|${list(c.accLog).length}`;
  const accBefore=new Map((snapshots.has('contracts')?prev('contracts'):contracts).map(c=>[sid(c),accSig(c)]));
  if(changed('leads')) {
    const old=new Map(prev('leads').map(x=>[sid(x),x]));
    for(const l of list(get('leads'))) {
      const was=old.get(sid(l));const newSales=String(l.sales||'');
      // V3.7: Sales tự tạo Lead cho mình thì không cần việc "tiếp nhận"
      if (newSales && newSales!=='Marketing' && String(l.createdBy||'')!==newSales && (!was || String(was.sales||'')!==newSales)) {
        if(addTask(tasks,{autoKey:`lead-owner-${l.id}-${newSales}`,text:`Tiếp nhận & chăm sóc Lead: ${l.name||'Lead'}`,ownerRole:'sales',listId:'sales',refType:'lead',refId:l.id,dayOffset:1})) {
          tasks[0].owners=[newSales];tasks[0].sales=newSales;changedTasks();
        }
      }
    }
  }
  let dealsArr=null;
  if(changed('leads')) {
    // Lead bị xoá → đóng việc "tiếp nhận Lead" còn treo
    const ids=new Set(list(get('leads')).map(sid));
    for(const t of tasks) if(!t.done&&String(t.autoKey||'').startsWith('lead-owner-')&&t.refType==='lead'&&!ids.has(String(t.refId))){t.done=true;t.completedAt=now();t.completedBy='Hệ thống (Lead đã xoá)';changedTasks();}
  }
  if(changed('deals')) {
    const old=new Map(prev('deals').map(x=>[sid(x),x]));
    dealsArr=list(get('deals'));
    for(const d of dealsArr) {
      const previous=old.get(sid(d));
      // V3.7: ghi ngày chốt để báo cáo doanh số theo kỳ
      // V5.22: giao diện bắt buộc chọn Ngày chốt; nếu vẫn thiếu (nhập dữ liệu, bản cũ) → ghi tạm ngày hiện tại + cờ closedAtAuto để người dùng xác nhận lại
      if(['Chốt','Hoàn thành'].includes(d.status)&&!d.closedAt){d.closedAt=now();d.closedAtAuto=true;keyChanges.add('deals');}
      else if(d.closedAtAuto&&previous&&previous.closedAt&&d.closedAt!==previous.closedAt&&d.closedAtAuto===previous.closedAtAuto){delete d.closedAtAuto;keyChanges.add('deals');}
      if(d.status==='Chốt'&&(!previous||previous.status!=='Chốt')) {
        const before=contracts.length,c=draftContract(d,contracts),pBefore=projects.length,p=projectFromDeal(d,c,projects);
        if(contracts.length!==before)keyChanges.add('contracts');
        if(projects.length!==pBefore)keyChanges.add('projects');
        if(addTask(tasks,{autoKey:`deal-won-contract-${d.id}`,text:`Soạn hợp đồng ${c.code} – ${d.name}`,ownerRole:'project_admin',listId:'docs',refType:'contract',refId:c.id,projectId:p.id,dayOffset:2}))changedTasks();
      }
    }
  }
  if(changed('contracts')) {
    const old=new Map(prev('contracts').map(x=>[sid(x),x]));
    for(const c of contracts) {
      const previous=old.get(sid(c));
      // Hợp đồng rời trạng thái Nháp sang ký/đang thực hiện (kể cả khi bỏ qua bước Đã ký)
      if(['Đã ký','Đang thực hiện'].includes(c.status)&&previous?.status==='Nháp') {
        const p=projects.find(p=>sid(p.contractId)===sid(c.id));
        if(p&&p.status==='Chờ hợp đồng'){p.status='Chờ triển khai';keyChanges.add('projects');}
        if(addTask(tasks,{autoKey:`contract-signed-${c.id}`,text:`Nhận bàn giao hồ sơ triển khai: ${c.name}`,ownerRole:'account_lead',listId:'account',refType:'contract',refId:c.id,projectId:p?.id||'',dayOffset:1}))changedTasks();
      }
    }
    // V5.22: hợp đồng chuyển "Đã huỷ" (kể cả "Chờ xoá") hoặc bị xoá → công nợ của dự án về 0:
    // huỷ các phiếu thu CHỜ XÁC NHẬN của HĐ (phiếu đã xác nhận giữ nguyên) và đóng mọi việc tự động còn mở của HĐ / phiếu đó.
    const gone=new Set();
    for(const c of contracts){const was=old.get(sid(c));if(c.status==='Đã huỷ'&&was&&was.status!=='Đã huỷ')gone.add(sid(c));}
    const alive=new Set(contracts.map(sid));
    for(const id of old.keys())if(!alive.has(id))gone.add(id);
    if(gone.size)cancelContractDebt(gone,tasks,get,persist,changedTasks);
  }
  // V5.1: hợp đồng mới chưa có % hoa hồng → lấy theo chính sách; giá trị theo phát sinh nghiệm thu; việc theo bước Kế toán
  if(snapshots.has('contracts')||keyChanges.has('contracts')) {
    for(const c of contracts) {
      const was=accBefore.get(sid(c));
      if(was===undefined&&c.commissionRateSource===undefined) {
        if(Number(c.commissionRate)>0)c.commissionRateSource='deal';
        else { let r=null; try{r=HOOKS.policyRate?HOOKS.policyRate(c,get):null;}catch{} if(Number.isFinite(r)){c.commissionRate=r;c.commissionRateSource='policy';} }
        if(c.commissionRateSource!==undefined)keyChanges.add('contracts');
      }
      if(Number(c.acceptanceTotal)||list(c.acceptance).length) { // V5.3: dòng phát sinh có VAT riêng (tổng trước VAT có thể = 0)
        const m=contractMoney(c);
        if(m.value!==c.value||m.vatAmount!==c.vatAmount||m.total!==c.total){c.value=m.value;c.vatAmount=m.vatAmount;c.total=m.total;keyChanges.add('contracts');}
      }
      if(was!==accSig(c)&&(was!==undefined||accStepOf(c)!=='drafting'||list(c.accLog).length)){ if(syncAccTasks(c,tasks))changedTasks(); }
    }
    // phát sinh nghiệm thu → cộng / trừ vào giá trị Cơ hội (giữ nguyên giá báo giá gốc `price`)
    const adj=new Map();
    for(const c of contracts) if(c.dealId!=null&&c.dealId!==''&&'acceptanceTotal' in c) adj.set(sid(c.dealId),(adj.get(sid(c.dealId))||0)+(c.status==='Đã huỷ'?0:Number(c.acceptanceTotal)||0));
    if(adj.size||snapshots.has('deals')) {
      const ds=dealsArr||list(get('deals'));let dch=false;
      for(const d of ds){const a=adj.get(sid(d))||0;if(!a&&d.acceptanceAdjust===undefined)continue;const after=Math.max(0,(Number(d.price)||0)+a);if(d.acceptanceAdjust!==a||d.priceAfterAcceptance!==after){d.acceptanceAdjust=a;d.priceAfterAcceptance=after;dch=true;}}
      if(dch){dealsArr=ds;keyChanges.add('deals');}
    }
  } else if(changed('deals')) {
    // giá báo giá đổi sau khi đã có phát sinh → tính lại giá trị sau phát sinh
    const ds=dealsArr||list(get('deals'));let dch=false;
    for(const d of ds){if(d.acceptanceAdjust===undefined)continue;const after=Math.max(0,(Number(d.price)||0)+(Number(d.acceptanceAdjust)||0));if(d.priceAfterAcceptance!==after){d.priceAfterAcceptance=after;dch=true;}}
    if(dch){dealsArr=ds;keyChanges.add('deals');}
  }
  // V5.1: link báo giá của Sales đổi → cập nhật vào hợp đồng (Admin hồ sơ bấm mở ngay trong hợp đồng)
  if(changed('deals')) {
    const old=new Map(prev('deals').map(x=>[sid(x),x]));
    for(const d of dealsArr||list(get('deals'))){const was=old.get(sid(d));if(!was||String(was.quotationDoc||'')===String(d.quotationDoc||''))continue;for(const c of contracts)if(sid(c.dealId)===sid(d)&&c.status!=='Đã huỷ'&&c.quoteDoc!==(d.quotationDoc||'')){c.quoteDoc=d.quotationDoc||'';keyChanges.add('contracts');}}
  }
  // V4.6: lịch thanh toán → việc nhắc thu tiền từng đợt (hạn = ngày dự kiến thanh toán); tự đóng khi đã lập phiếu thu đủ
  if(snapshots.has('contracts')||snapshots.has('receipts')) {
    const receipts=list(get('receipts'));
    for(const c of contracts) {
      const live=c.status!=='Nháp'&&c.status!=='Đã huỷ';
      for(const s of list(c.schedule)) {
        const key=`contract-stage-${c.id}-${s.id}`, covered=stageCovered(c,receipts,s.id), t=tasks.find(t=>t.autoKey===key);
        if(!live||covered){ if(closeTask(tasks,key,covered?'Hệ thống (đã lập phiếu thu)':'Hệ thống'))changedTasks(); continue; }
        if(!s.due)continue;
        const amt=Math.round(Number(c.total||0)*Number(s.percent||0)/100);
        if(!t){ if(addTask(tasks,{autoKey:key,text:`Đến hạn thu ${s.label||'đợt thanh toán'} (${Number(s.percent||0)}% · ${amt.toLocaleString('vi-VN')} đ) – ${c.code||''} ${c.customer||''}`,ownerRole:'project_admin',listId:'finance',refType:'contract',refId:c.id,projectId:c.dealId?`prj_deal_${c.dealId}`:'',priority:'Cao'})){ setDue(tasks[0],s.due);changedTasks(); } }
        else if(setDue(t,s.due))changedTasks();
      }
    }
  }
  if(changed('projects')) {
    const old=new Map(prev('projects').map(x=>[sid(x),x]));
    for(const p of projects) {
      if(p.status==='Đang triển khai'&&old.get(sid(p))?.status!=='Đang triển khai') {
        if(addTask(tasks,{autoKey:`project-production-${p.id}`,text:`Phối hợp Account triển khai sản xuất: ${p.name}`,ownerRole:'production_lead',listId:'account',refType:'project',refId:p.id,dayOffset:1}))changedTasks();
      }
    }
  }
  // phiếu thu đầu tiên của hệ thống (khoá chưa tồn tại) vẫn phải sinh việc cho Kế toán
  if(snapshots.has('receipts')) {
    const old=new Map(prev('receipts').map(x=>[sid(x),x]));
    for(const r of list(get('receipts'))) {
      const previous=old.get(sid(r));
      // V4.6: hồ sơ hoá đơn trước khi tiền về
      if(r.status==='Chờ xác nhận'&&!r.noInvoice&&['request','draft'].includes(r.step||'')){
        const c=findById(contracts,r.contractId);
        if(addTask(tasks,{autoKey:`receipt-invoice-${r.id}`,text:`Xuất hoá đơn nháp & gửi khách xác nhận: ${r.code||r.id} – ${c?.customer||r.payer||''}`,ownerRole:'accountant',listId:'finance',refType:'receipt',refId:r.id,projectId:c?.dealId?`prj_deal_${c.dealId}`:'',dayOffset:1}))changedTasks();
      }
      if(r.status!=='Chờ xác nhận'||!['request','draft'].includes(r.step||'')){ if(closeTask(tasks,`receipt-invoice-${r.id}`))changedTasks(); }
      if(r.status==='Chờ xác nhận'&&r.step==='draft'&&r.invoiceConfirmDue){
        const c=findById(contracts,r.contractId), key=`receipt-invoice-confirm-${r.id}`, t=tasks.find(t=>t.autoKey===key);
        if(!t){ if(addTask(tasks,{autoKey:key,text:`Nhắc CĐT xác nhận hoá đơn nháp ${r.code||''} – ${c?.customer||r.payer||''} (hẹn ${ymd(r.invoiceConfirmDue).split('-').reverse().join('/')})`,ownerRole:'project_admin',listId:'finance',refType:'receipt',refId:r.id,projectId:c?.dealId?`prj_deal_${c.dealId}`:''})){ setDue(tasks[0],r.invoiceConfirmDue,'08:30');changedTasks(); } }
        else if(t.done&&previous?.invoiceConfirmDue!==r.invoiceConfirmDue){ t.done=false;delete t.completedAt;setDue(t,r.invoiceConfirmDue,'08:30');changedTasks(); }
        else if(setDue(t,r.invoiceConfirmDue,'08:30'))changedTasks();
      } else if(closeTask(tasks,`receipt-invoice-confirm-${r.id}`,'Hệ thống (khách đã xác nhận hoá đơn)'))changedTasks();
      if(r.status==='Chờ xác nhận'&&readyForMoney(r)&&(!previous||previous.status!=='Chờ xác nhận'||!readyForMoney(previous))){
        const c=findById(contracts,r.contractId);
        if(addTask(tasks,{autoKey:`receipt-confirm-${r.id}`,text:`Kiểm tra tiền về & xác nhận ${r.code||r.id} – ${c?.customer||r.payer||''}`,ownerRole:'accountant',listId:'finance',refType:'receipt',refId:r.id,projectId:c?.dealId?`prj_deal_${c.dealId}`:'',dayOffset:0}))changedTasks();
      }
      if(r.status==='Đã xác nhận' && previous?.status!==r.status){
        // Có tiền về đầu tiên: hợp đồng Đã ký → Đang thực hiện (máy chủ cập nhật, Kế toán không cần quyền sửa hợp đồng)
        const c=findById(contracts,r.contractId);
        if(c&&c.status==='Đã ký'){c.status='Đang thực hiện';c.updatedBy='Luồng tự động';c.updatedAt=now();keyChanges.add('contracts');}
      }
      if(['Đã xác nhận','Đã huỷ'].includes(r.status) && previous?.status!==r.status){
        const t=tasks.find(t=>t.autoKey===`receipt-confirm-${r.id}`);if(t&&!t.done){t.done=true;t.completedAt=now();t.completedBy='Hệ thống';changedTasks();}
      }
    }
  }
  if(keyChanges.has('deals')&&dealsArr)persist('deals',dealsArr);
  if(keyChanges.has('contracts'))persist('contracts',contracts);
  if(keyChanges.has('projects'))persist('projects',projects);
  if(keyChanges.has('tasks'))persist('tasks',tasks);
  return [...keyChanges];
}
