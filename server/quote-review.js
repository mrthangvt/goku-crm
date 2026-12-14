/** Bộ kiểm tra nghiệp vụ báo giá. Không dùng AI để tính giá, VAT hoặc tự suy đoán khối lượng. */
export const KNOWN_VAT = new Set(['0', '8', '10', 'KCT']);
export function quoteIssues({ brief='', customer='', project='', items=[] }={}) {
  const warnings=[], blockers=[];
  if (!String(brief).trim()) warnings.push('Chưa có brief mô tả phạm vi công việc.');
  if (!String(customer).trim()) warnings.push('Chưa xác nhận tên khách hàng.');
  if (!String(project).trim()) warnings.push('Chưa xác nhận dự án.');
  if (!Array.isArray(items) || !items.length) blockers.push('Chưa có hạng mục báo giá.');
  const counts = new Map();
  (items||[]).forEach((item,i)=>{
    const id=i+1,qty=Number(item.qty),price=item.price;
    if (!String(item.name||'').trim()) blockers.push(`Dòng ${id}: chưa có tên hạng mục.`);
    if (!Number.isFinite(qty) || qty<=0) blockers.push(`Dòng ${id}: cần xác nhận số lượng lớn hơn 0.`);
    if (price===null || price===undefined || price==='') warnings.push(`Dòng ${id}: chưa có đơn giá.`);
    else if (!Number.isFinite(Number(price)) || Number(price)<0) blockers.push(`Dòng ${id}: đơn giá không hợp lệ.`);
    if (!KNOWN_VAT.has(String(item.vat))) warnings.push(`Dòng ${id}: VAT chưa được xác định.`);
    if (item.taxReview) warnings.push(`Dòng ${id}: cần kiểm tra lại VAT.`);
    if (item.group==='UE' && price===null) warnings.push(`Dòng ${id}: UE chưa có giá được duyệt.`);
    if (item.code && !String(item.code).startsWith('NHAP-')) {
      const k=String(item.code);counts.set(k,(counts.get(k)||0)+1);
    }
  });
  for(const [id,n] of counts) if(n>1) warnings.push(`Hạng mục ${id} xuất hiện ${n} lần — cần kiểm tra có chủ ý hay không.`);
  return { warnings,blockers,readyToReview:blockers.length===0&&warnings.length===0,readyForDraft:blockers.length===0 };
}
export function normalizeAiPlan(plan, allowedServices) {
  if(!plan||!Array.isArray(plan.items))throw new Error('Claude trả về kế hoạch báo giá không hợp lệ.');
  const allowed=new Set(allowedServices);
  const items=plan.items.filter(x=>allowed.has(String(x.service))).slice(0,40).map(x=>({
    service:String(x.service),
    qty:x.qty===null||x.qty===''||x.qty===undefined?null:(Number.isFinite(Number(x.qty))&&Number(x.qty)>0?Math.min(500,Math.round(Number(x.qty))):null),
    reason:String(x.reason||'').slice(0,450),
    quantitySource:String(x.quantitySource||'').slice(0,180)
  }));
  return {items, questions:(Array.isArray(plan.questions)?plan.questions:[]).slice(0,12).map(x=>String(x).slice(0,350)),
    summary:String(plan.summary||'').slice(0,1000),assumptions:(Array.isArray(plan.assumptions)?plan.assumptions:[]).slice(0,10).map(x=>String(x).slice(0,350)),
    confidence:['cao','trung bình','thấp'].includes(plan.confidence)?plan.confidence:'thấp'};
}
