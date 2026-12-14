// Kiểm thử gộp dữ liệu & phân quyền tài chính: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-test-'));
const { applyOps, getKey } = await import('../server/state.js');
const admin = { username: 'a', role: 'admin' }, sales = { id: 902, username: 's', name: 'Tài khoản Sales', role: 'sales' }, kt = { username: 'k', role: 'accountant' }, docs={username:'h',role:'project_admin'};

test('gộp theo bản ghi khi hai người sửa hai Lead khác nhau', () => {
  applyOps([{ key: 'leads', type: 'set', value: [{ id: 1, n: 'A' }, { id: 2, n: 'B', sales: 'Tài khoản Sales' }] }], admin);
  applyOps([{ key: 'leads', type: 'items', upserts: [{ id: 1, n: 'A2' }], deletes: [], order: ['1', '2'] }], admin);
  applyOps([{ key: 'leads', type: 'items', upserts: [{ id: 2, n: 'B2', sales: 'Tài khoản Sales' }], deletes: [], order: ['2'] }], sales);
  assert.deepEqual(getKey('leads'), [{ id: 1, n: 'A2' }, { id: 2, n: 'B2', sales: 'Tài khoản Sales' }]);
});
test('bản ghi người khác vừa thêm không bị mất', () => {
  applyOps([{ key: 'leads', type: 'items', upserts: [{ id: 3, n: 'C' }], deletes: [], order: ['3', '1', '2'] }], admin);
  applyOps([{ key: 'leads', type: 'items', upserts: [{ id: 2, n: 'B3', sales: 'Tài khoản Sales' }], deletes: [], order: ['2'] }], sales);
  assert.deepEqual(getKey('leads').map(x => x.id), [3, 1, 2]);
  // V3.7: Sales không sửa được Lead của người khác
  assert.throws(() => applyOps([{ key: 'leads', type: 'items', upserts: [{ id: 1, n: 'X' }], deletes: [] }], sales), /nhân viên khác/);
  assert.equal(getKey('leads').length, 3);
});
test('V3.5: Admin hồ sơ tạo phiếu, Sales không tạo hoặc xác nhận được; Kế toán xác nhận', () => {
  applyOps([{key:'contracts',type:'set',value:[{id:'hd1',status:'Đã ký',total:100,sales:'Tài khoản Sales'}]}],admin);
  assert.throws(() => applyOps([{ key: 'receipts', type: 'items', upserts: [{ id: 'p1', contractId:'hd1', amount: 10, status: 'Chờ xác nhận' }], deletes: [] }], sales));
  applyOps([{ key: 'receipts', type: 'items', upserts: [{ id: 'p1', contractId:'hd1', amount: 10, status: 'Chờ xác nhận' }], deletes: [] }], docs);
  assert.throws(() => applyOps([{ key: 'receipts', type: 'items', upserts: [{ id: 'p1', contractId:'hd1', amount: 10, status: 'Đã xác nhận' }], deletes: [] }], sales));
  // V5.20: Admin được xác nhận phiếu thu như Kế toán
  applyOps([{ key: 'receipts', type: 'items', upserts: [{ id: 'p1', contractId:'hd1', amount: 10, status: 'Đã xác nhận' }], deletes: [] }], admin);
  applyOps([{ key: 'receipts', type: 'items', upserts: [{ id: 'p1', contractId:'hd1', amount: 10, status: 'Đã xác nhận' }], deletes: [] }], kt);
  assert.equal(getKey('receipts')[0].status, 'Đã xác nhận');
  assert.throws(() => applyOps([{ key: 'receipts', type: 'items', upserts: [{ id: 'p1', amount: 99, status: 'Đã xác nhận' }], deletes: [] }], sales));
  assert.throws(() => applyOps([{ key: 'receipts', type: 'items', upserts: [], deletes: ['p1'] }], sales));
});
test('chỉ Admin đổi cấu hình hệ thống', () => {
  applyOps([{ key: 'menuVisibility', type: 'set', value: { a: 1 } }], admin);
  assert.throws(() => applyOps([{ key: 'menuVisibility', type: 'set', value: { a: 0 } }], sales));
  assert.deepEqual(getKey('menuVisibility'), { a: 1 });
});
test('Zalo: tin nhắn webhook không bị bản cũ của trình duyệt ghi đè', () => {
  applyOps([{ key: 'v29Zalo', type: 'set', value: { contacts: [], conversations: [{ id: 'c', assigned: 'Tài khoản Sales', messages: [{ id: 'm1', at: 1 }, { id: 'm2', at: 2 }] }] } }], admin);
  applyOps([{ key: 'v29Zalo', type: 'set', value: { contacts: [], conversations: [{ id: 'c', status: 'x', messages: [{ id: 'm1', at: 1 }] }] } }], sales);
  const c = getKey('v29Zalo').conversations[0];
  assert.equal(c.messages.length, 2); assert.equal(c.status, 'x');
});

test('V3.3: Sales không thể dùng set để xác nhận phiếu thu', () => {
  assert.throws(() => applyOps([{key:'receipts',type:'set',value:[{id:'p1',contractId:'hd1',amount:10,status:'Đã xác nhận'},{id:'p2',contractId:'hd1',amount:10,status:'Đã xác nhận'}]}],sales));
  assert.equal(getKey('receipts').length,1);
});
test('V3.5: từ chối xác nhận vượt tổng hợp đồng', () => {
  applyOps([{key:'receipts',type:'items',upserts:[{id:'p2',contractId:'hd1',amount:95,status:'Chờ xác nhận'}],deletes:[]}],docs);
  assert.throws(() => applyOps([{key:'receipts',type:'items',upserts:[{id:'p2',contractId:'hd1',amount:95,status:'Đã xác nhận'}],deletes:[]}],kt), /vượt/);
});
test('V3.3: Sales không thể set danh sách chi hoa hồng', () => {
  assert.throws(() => applyOps([{key:'commissionPayouts',type:'set',value:[{id:'c1',amount:9999999}]}],sales));
});
test('V3.3: Sales không thể sửa Ratecard hay cấu hình cấp Admin qua set', () => {
  assert.throws(() => applyOps([{key:'v31',type:'set',value:{groups:[]}}],sales));
  assert.throws(() => applyOps([{key:'v24',type:'set',value:{permissions:{}}}],sales));
});

test('V3.7: chỉ Quản trị hệ thống quản lý kho huấn luyện AI', () => {
  const entries = [{ id:'KB-1',group:'Phim',title:'Brief phim',guidance:'Phải xác nhận số buổi quay',status:'approved' }];
  assert.throws(() => applyOps([{key:'v34QuoteKnowledge',type:'set',value:entries}],sales),/Admin/);
  applyOps([{key:'v34QuoteKnowledge',type:'set',value:entries}],admin);
  assert.equal(getKey('v34QuoteKnowledge')[0].title,'Brief phim');
  assert.throws(() => applyOps([{key:'v34QuoteKnowledge',type:'set',value:[{...entries[0],status:'pending'}]}],{username:'director',role:'sales_director'}),/Admin/);
  assert.equal(getKey('v34QuoteKnowledge')[0].status,'approved');
});

test('V3.5: không cho xác nhận nghiệm thu thiếu tài liệu', () => {
  applyOps([{key:'receipts',type:'items',upserts:[{id:'p3',contractId:'hd1',amount:15,status:'Chờ xác nhận',stageId:2,documentType:'Nghiệm thu',acceptanceLink:''}],deletes:[]}],docs);
  assert.throws(()=>applyOps([{key:'receipts',type:'items',upserts:[{id:'p3',contractId:'hd1',amount:15,status:'Đã xác nhận',stageId:2,documentType:'Nghiệm thu',acceptanceLink:''}],deletes:[]}],kt),/nghiệm thu/);
});
test('V3.5: hợp đồng nháp tự tạo từ Cơ hội Chốt chỉ chấp nhận dạng workflow',()=>{
  applyOps([{key:'deals',type:'set',value:[{id:990,status:'Chốt',price:100,name:'Khách',sales:'Tài khoản Sales'}]}],admin);
  const d={id:'hd_auto_990',dealId:990,status:'Nháp',createdByWorkflow:true,name:'Khách',total:108};
  applyOps([{key:'contracts',type:'items',upserts:[d],deletes:[]}],sales);
  assert.ok(getKey('contracts').some(x=>x.id==='hd_auto_990'));
  assert.throws(()=>applyOps([{key:'contracts',type:'items',upserts:[{...d,status:'Đã ký'}],deletes:[]}],sales),/Admin hồ sơ/);
  assert.throws(()=>applyOps([{key:'contracts',type:'items',upserts:[{id:'bad',status:'Nháp',createdByWorkflow:true,dealId:990}],deletes:[]}],sales),/Admin hồ sơ/);
  applyOps([{key:'contracts',type:'items',upserts:[{...d,status:'Đã ký'}],deletes:[]}],docs);
  assert.equal(getKey('contracts').find(c=>c.id==='hd_auto_990').status,'Đã ký');
});
