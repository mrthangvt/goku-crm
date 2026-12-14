// V5.22 · Gõ tiếng Việt ổn định: giữ con trỏ khi định dạng số tiền, nhận biết ô nhập chữ
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const I = (() => { const m = { exports: {} }; new Function('module', fs.readFileSync(path.join(import.meta.dirname, '..', 'public/assets/js/v522/input-guard.js'), 'utf8'))(m); return m.exports; })();

test('V5.22 con trỏ sau khi định dạng số tiền giữ đúng chữ số', () => {
  // gõ "5" vào giữa "1.234|.567" → "12.345.567", con trỏ sau chữ số thứ 5
  assert.equal(I.caretAfterFormat('1.2345|.567'.replace('|', ''), 6, '12.345.567'), 6);
  assert.equal(I.caretAfterFormat('1234', 4, '1.234'), 5, 'cuối chuỗi → cuối chuỗi');
  assert.equal(I.caretAfterFormat('1.234', 0, '1.234'), 0);
  assert.equal(I.caretAfterFormat('1.0234', 3, '10.234'), 2, 'sau 2 chữ số "10"');
});
test('V5.22 chỉ hoãn vẽ lại với ô nhập chữ', () => {
  const el = (tag, type) => ({ tagName: tag, getAttribute: k => (k === 'type' ? type : null) });
  assert.equal(I.isTextField(el('INPUT', 'text')), true);
  assert.equal(I.isTextField(el('INPUT', null)), true);
  assert.equal(I.isTextField(el('TEXTAREA')), true);
  assert.equal(I.isTextField(el('INPUT', 'date')), false);
  assert.equal(I.isTextField(el('INPUT', 'checkbox')), false);
  assert.equal(I.shouldDefer(null, false), false);
  assert.equal(I.shouldDefer(el('INPUT', 'search'), false), true);
});
