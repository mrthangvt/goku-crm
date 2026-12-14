import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const D = (() => { const m = { exports: {} }; new Function('module', 'window', fs.readFileSync(path.join(import.meta.dirname, '..', 'public/assets/js/v520/deals-list.js'), 'utf8'))(m, undefined); return m.exports; })();

test('V5.20 tháng tạo cơ hội: khoá, danh sách, lọc', () => {
  const deals = [{ created: '2026-11-03' }, { createdAt: '2026-10-30T10:00:00Z' }, { created: '2026-11-20' }, {}];
  assert.equal(D.monthKey(deals[0]), '2026-11');
  assert.equal(D.monthKey(deals[1]), '2026-10');
  assert.equal(D.monthKey(deals[3]), '');
  assert.deepEqual(D.monthOptions(deals), ['2026-11', '2026-10']);
  assert.equal(deals.filter(d => D.matchMonth(d, '2026-11')).length, 2);
  assert.equal(deals.filter(d => D.matchMonth(d, D.ALL)).length, 4);
});
test('V5.20 link Profile/Maptour chỉ nhận http(s)', () => {
  assert.equal(D.safeUrl('https://a.vn/x'), 'https://a.vn/x');
  assert.equal(D.safeUrl('javascript:alert(1)'), '');
  assert.equal(D.safeUrl('https://a.vn/"onclick=1'), '');
  assert.equal(D.fmtDate({ created: '2026-11-03' }), '03/11/2026');
});
