// V5.10 · Hợp đồng: VAT nhập bằng số tiền (vatManual). Trình duyệt lưu kèm % VAT quy đổi chính xác (tiền VAT × 100 / giá trị chịu thuế)
// → máy chủ (workflow.contractMoney), lịch thanh toán, công nợ tính lại ra ĐÚNG số tiền đã nhập, kể cả khi có dòng phát sinh có VAT riêng.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { contractMoney } from '../server/workflow.js';

const root = path.resolve(import.meta.dirname, '..');
const derive = (gross, discount, manual, legacy = 0) => { const t = Math.max(0, gross - discount + legacy); return t > 0 ? manual * 100 / t : 0; };

test('V5.10 VAT tự nhập: % quy đổi cho ra đúng từng đồng ở máy chủ', () => {
  let seed = 20261110; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
  for (let i = 0; i < 20000; i++) {
    const gross = 1000 + rnd(5e9), discount = rnd(Math.floor(gross / 3)), manual = rnd(Math.floor((gross - discount) * 0.12));
    const m = contractMoney({ grossValue: gross, discount, vatRate: derive(gross, discount, manual) });
    assert.equal(m.vatAmount, manual, `gross ${gross} discount ${discount} VAT ${manual}`);
    assert.equal(m.baseVat, manual);
    assert.equal(m.total, gross - discount + manual);
  }
});

test('V5.10 VAT tự nhập + phát sinh có VAT riêng / dòng cũ không VAT riêng', () => {
  const lines = [{ kind: 'inc', amount: 30000000, vatRate: 8 }, { kind: 'dec', amount: 5000000, vatRate: 10 }];
  const m = contractMoney({ grossValue: 520000000, discount: 20000000, vatRate: derive(520000000, 20000000, 37777777), acceptance: lines, acceptanceTotal: 25000000 });
  assert.equal(m.baseVat, 37777777);
  assert.equal(m.vatAmount, 37777777 + 2400000 - 500000);
  assert.equal(m.total, 525000000 + m.vatAmount);
  // V5.15: dòng "Theo % VAT HĐ" (dòng cũ không % riêng) tăng / giảm VAT theo % thực của HĐ GỐC (tiền VAT ÷ giá trị HĐ gốc)
  const legacy = [{ kind: 'inc', amount: 10000000 }];
  const m2 = contractMoney({ grossValue: 100000000, discount: 0, vatRate: derive(100000000, 0, 9000000), acceptance: legacy, acceptanceTotal: 10000000 });
  assert.equal(m2.vatAmount, 9900000);
});

test('V5.10 giao diện Hợp đồng có lựa chọn "Nhập số tiền VAT" và thanh cuộn ngang dính đáy', () => {
  const src = fs.readFileSync(path.join(root, 'public/assets/js/v32/revenue.js'), 'utf8');
  assert.match(src, /\['AMT', '✎ Nhập số tiền VAT…'\]/);
  assert.match(src, /id="g32c_vatamt"|inp\('vatamt'/);
  assert.match(src, /c\.vatRate = base > 0 \? c\.vatManual \* 100 \/ base : 0/);
  assert.match(src, /tblwrap g510-hs/);
  assert.match(src, /position:sticky;bottom:0/);
  new Function(src); // cú pháp hợp lệ
});
