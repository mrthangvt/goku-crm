// V5.15 · Nghiệm thu thiếu: trình duyệt (v32/revenue.js recalc) tính VAT giống máy chủ (workflow.contractMoney) khi HĐ nhập VAT bằng số tiền.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { contractMoney } from '../server/workflow.js';

const root = path.resolve(import.meta.dirname, '..');
// công thức trình duyệt V5.15 (v32/revenue.js recalc): % thực = VAT nhập ÷ giá trị HĐ gốc; VAT = làm tròn((gốc + dòng theo % HĐ) × %) + VAT dòng có % riêng
function client(gross, discount, manual, lines) {
  let net = 0, legacy = 0, own = 0;
  for (const x of lines) { const s = x.kind === 'dec' ? -1 : 1, a = x.amount; net += s * a; if (x.vatRate !== undefined) own += s * Math.round(a * x.vatRate / 100); else legacy += s * a; }
  const base = gross - discount, rate = base > 0 ? manual * 100 / base : 0, taxable = Math.max(0, base + legacy);
  const vat = (base > 0 ? Math.round(taxable * rate / 100) : 0) + own;
  return { rate, value: Math.max(0, base + net), vat, total: Math.max(0, base + net) + vat };
}

test('V5.15 trình duyệt = máy chủ: HĐ VAT tự nhập + nghiệm thu thiếu / phát sinh "Theo % VAT HĐ" và % riêng', () => {
  let seed = 515; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
  for (let i = 0; i < 5000; i++) {
    const gross = 1e6 + rnd(3e9), discount = rnd(Math.floor(gross / 4)), base = gross - discount, manual = rnd(Math.floor(base * 0.1));
    const lines = [{ kind: 'dec', amount: rnd(Math.floor(base / 3)) }, { kind: 'inc', amount: rnd(5e7) }, { kind: 'dec', amount: rnd(1e7), vatRate: [0, 8, 10][rnd(3)] }];
    const net = lines.reduce((s, x) => s + (x.kind === 'dec' ? -1 : 1) * x.amount, 0);
    const k = client(gross, discount, manual, lines), m = contractMoney({ grossValue: gross, discount, vatRate: k.rate, acceptance: lines, acceptanceTotal: net });
    assert.equal(m.vatAmount, k.vat); assert.equal(m.total, k.total); assert.equal(m.baseVat, manual, 'HĐ gốc vẫn ra đúng tiền VAT đã nhập');
  }
  // ví dụ: HĐ 200tr, VAT nhập 16tr (8%) – thiếu 25tr → VAT giảm 2tr, tổng 189tr
  const e = client(200000000, 0, 16000000, [{ kind: 'dec', amount: 25000000 }]);
  assert.deepEqual([e.value, e.vat, e.total], [175000000, 14000000, 189000000]);
});

test('V5.15 giao diện Hợp đồng: nút Nghiệm thu thiếu, % VAT "Theo HĐ", hướng dẫn trừ VAT, trạng thái đợt', () => {
  const c = fs.readFileSync(path.join(root, 'public/assets/js/v51/contracts.js'), 'utf8'), p = fs.readFileSync(path.join(root, 'public/assets/js/v58/contracts-pay.js'), 'utf8'), r = fs.readFileSync(path.join(root, 'public/assets/js/v32/revenue.js'), 'utf8');
  assert.match(c, /data-kind="dec">－ Nghiệm thu thiếu/); assert.match(c, /Theo % VAT HĐ/); assert.match(c, /Nghiệm thu thiếu – trừ tiền & VAT thế nào\?/);
  assert.match(p, /→ Hoá đơn nháp/); assert.match(p, /✓ Khách đã xác nhận HĐ nháp/); assert.match(p, /Đã thanh toán<\/label>/);
  assert.match(r, /c\.vatRate = base > 0 \? c\.vatManual \* 100 \/ base : 0/); assert.match(r, /class="g515-paid"/);
});
