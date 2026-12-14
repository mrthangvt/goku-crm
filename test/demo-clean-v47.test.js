// V4.7: bỏ tên nhân sự demo, giữ tài khoản thật (kể cả khi tài khoản thật trùng tên demo)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-demo-'));
const { createUser } = await import('../server/auth.js');
const st = await import('../server/state.js');
const { cleanDemoNames } = await import('../server/demo-clean.js');
const admin = createUser({ username: 'admin', name: 'Quản trị Goku', role: 'admin', password: 'MatKhauManh2026', mustChange: false });
createUser({ username: 'tiensy', name: 'Phạm Tiến Sỹ', role: 'sales', password: 'MatKhauManh2026', mustChange: false }); // tên demo nhưng là tài khoản THẬT
createUser({ username: 'vanan', name: 'Nguyễn Văn An', role: 'sales', password: 'MatKhauManh2026', mustChange: false });
const A = { ...admin, role: 'admin', username: 'admin' };

test('Bỏ tên demo khỏi danh sách, giữ tên trùng tài khoản thật; bản ghi chỉ đổi khi Admin chọn', () => {
  st.applyOps([
    { key: 'sales', type: 'set', value: ['Tất cả Sales', 'Phạm Tiến Sỹ', 'Vũ Trường', 'Hoàng Anh'] },
    { key: 'target', type: 'set', value: { 'Phạm Tiến Sỹ': 1, 'Vũ Trường': 2 } },
    { key: 'v24', type: 'set', value: { users: [{ id: 's1', name: 'Vũ Trường', email: 'vu.truong@goku.demo' }, { id: 'x', name: 'Nhân sự thật', email: 'that@goku.agency' }], departments: [{ id: 'sales', manager: 'Vũ Trường' }] } },
    { key: 'deals', type: 'set', value: [{ id: 1, name: 'A', sales: 'Vũ Trường' }, { id: 2, name: 'B', sales: 'Phạm Tiến Sỹ' }] }
  ], A);
  const r = cleanDemoNames('admin', { backup: false });
  assert.deepEqual(st.getKey('sales'), ['Tất cả Sales', 'Phạm Tiến Sỹ', 'Nguyễn Văn An']);
  assert.deepEqual(st.getKey('target'), { 'Phạm Tiến Sỹ': 1 });
  assert.deepEqual(st.getKey('v24').users.map(u => u.id), ['x']);
  assert.equal(st.getKey('v24').departments[0].manager, '');
  assert.equal(st.getKey('deals')[0].sales, 'Vũ Trường', 'mặc định không đổi bản ghi');
  assert.ok(!r.names.includes('Phạm Tiến Sỹ'));
  cleanDemoNames('admin', { backup: false, records: true });
  assert.equal(st.getKey('deals')[0].sales, '');
  assert.equal(st.getKey('deals')[1].sales, 'Phạm Tiến Sỹ', 'tài khoản thật giữ nguyên');
});
