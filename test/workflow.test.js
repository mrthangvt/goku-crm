import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcileServerWorkflow } from '../server/workflow.js';

function env(seed={}) {
 const db={tasks:[],contracts:[],projects:[],leads:[],deals:[],receipts:[],...structuredClone(seed)};
 const get=k=>structuredClone(db[k]);
 const put=(k,v)=>{db[k]=structuredClone(v)};
 const fire=(key,value,old=db[key])=>{
  db[key]=structuredClone(value);
  return reconcileServerWorkflow(new Map([[key,structuredClone(old)]]),get,put);
 };
 return {db,get,fire};
}
test('V3.5 workflow: giao Lead tạo đúng 1 tác vụ chăm sóc cho Sales',()=>{
 const e=env({leads:[{id:1,name:'Khách từ Marketing',sales:''}]});
 const after=[{id:1,name:'Khách từ Marketing',sales:'Nguyễn Sales'}];
 e.fire('leads',after);
 assert.equal(e.db.tasks.length,1);
 assert.equal(e.db.tasks[0].listId,'sales');
 assert.deepEqual(e.db.tasks[0].owners,['Nguyễn Sales']);
 e.fire('leads',after);
 assert.equal(e.db.tasks.length,1);
});
test('V3.5 workflow: Cơ hội chốt → dự án, HĐ dự thảo, tác vụ Admin',()=>{
 const d={id:7,name:'BĐS Tour 360',customer:'CĐT Thử',sales:'Nguyễn Sales',status:'Brief',price:100_000_000,vat:'8'};
 const e=env({deals:[d]});
 e.fire('deals',[{...d,status:'Chốt'}]);
 assert.equal(e.db.contracts.length,1);
 assert.equal(e.db.contracts[0].status,'Nháp');
 assert.equal(e.db.contracts[0].total,108_000_000);
 assert.equal(e.db.projects.length,1);
 assert.equal(e.db.projects[0].status,'Chờ hợp đồng');
 assert.equal(e.db.tasks.filter(t=>t.ownerRole==='project_admin').length,1);
 e.fire('deals',[{...d,status:'Chốt'}]);
 assert.equal(e.db.contracts.length,1);
 assert.equal(e.db.projects.length,1);
});
test('V3.5 workflow: ký HĐ → Account, triển khai → Sản xuất',()=>{
 const d={id:8,name:'3D Phòng mẫu',customer:'CĐT',status:'Chốt',price:300_000_000,vat:'8'};
 const e=env({deals:[{...d,status:'Brief'}]});e.fire('deals',[d]);
 const c=e.db.contracts[0];
 e.fire('contracts',[{...c,status:'Đã ký'}]);
 assert.equal(e.db.projects[0].status,'Chờ triển khai');
 assert.equal(e.db.tasks.filter(t=>t.ownerRole==='account_lead').length,1);
 const p=e.db.projects[0];
 e.fire('projects',[{...p,status:'Đang triển khai'}]);
 assert.equal(e.db.tasks.filter(t=>t.ownerRole==='production_lead').length,1);
});
test('V3.5 workflow: Admin lập phiếu → Kế toán nhận nhiệm vụ, xác nhận → tự hoàn thành',()=>{
 const e=env({contracts:[{id:'hd1',name:'Hợp đồng',customer:'CĐT',total:200_000_000,status:'Đã ký'}]});
 const r={id:'pt1',code:'PT-001',contractId:'hd1',amount:10_000_000,status:'Chờ xác nhận',stageId:1,documentType:'Tạm ứng'};
 e.fire('receipts',[r]);
 const t=e.db.tasks.find(t=>t.autoKey==='receipt-confirm-pt1');
 assert.ok(t);assert.equal(t.ownerRole,'accountant');assert.equal(t.done,false);
 e.fire('receipts',[{...r,status:'Đã xác nhận'}]);
 assert.equal(e.db.tasks.find(t=>t.autoKey==='receipt-confirm-pt1').done,true);
});
