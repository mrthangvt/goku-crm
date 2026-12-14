import {test} from 'node:test';
import assert from 'node:assert/strict';
import {quoteIssues,normalizeAiPlan} from '../server/quote-review.js';
test('Báo giá không bịa giá hay số lượng',()=>{
 const x=quoteIssues({brief:'Dự án',customer:'CĐT',project:'P',items:[{code:'UE:01',name:'UE',group:'UE',qty:0,price:null,vat:'KCT'}]});
 assert.equal(x.blockers.length,1);assert.ok(x.warnings.some(t=>t.includes('đơn giá')));
});
test('VAT chưa xác minh cần cảnh báo',()=>{
 const x=quoteIssues({brief:'x',customer:'x',project:'x',items:[{name:'Chụp ảnh',code:'A1',qty:1,price:100,vat:'8',taxReview:true}]});
 assert.equal(x.readyToReview,false);
});
test('Claude chỉ chọn mã Ratecard cho phép, giữ qty null',()=>{
 const result=normalizeAiPlan({items:[{service:'[A] Hợp lệ',qty:null},{service:'[BAD] Bịa',qty:10}],confidence:'cao'},['[A] Hợp lệ']);
 assert.equal(result.items.length,1);assert.equal(result.items[0].qty,null);
});
