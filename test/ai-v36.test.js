// V3.6: Claude dùng công cụ có lược đồ, Ratecard phía máy chủ, học từ báo giá đã chốt
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-ai-'));
let last = null;
const srv = http.createServer((req, res) => { let b = ''; req.on('data', d => b += d); req.on('end', () => {
  res.setHeader('content-type', 'application/json');
  if (req.url.startsWith('/v1/models')) return res.end(JSON.stringify({ data: [{ id: 'claude-sonnet-5-5' }] }));
  last = JSON.parse(b);
  if (!last.tools) return res.end(JSON.stringify({ model: last.model, content: [{ type: 'text', text: 'OK' }], usage: { input_tokens: 5, output_tokens: 1 } }));
  if (last.tools[0].name === 'tra_loi_tro_ly') return res.end(JSON.stringify({ model: last.model, content: [{ type: 'tool_use', id: 't', name: 'tra_loi_tro_ly', input: { reply: 'Dạ em đã xem', question: 'Dự án ở đâu?', fields: { location: 'Bình Dương', bogus: 'x' }, services: ['Ảnh', 'Không có'], readyForQuote: false } }], usage: { input_tokens: 10, output_tokens: 5 } }));
  const code = last.system[1].text.split('\n')[1].match(/^\[([^\]]+)\]/)[1];
  res.end(JSON.stringify({ model: last.model, content: [{ type: 'tool_use', id: 't', name: last.tools[0].name, input: { summary: 's', confidence: 'cao', items: [{ code, qty: null, reason: 'r', quantitySource: 'cần xác nhận' }, { code: 'MA-BIA', qty: 2, reason: 'x', quantitySource: 'x' }], questions: ['q'], assumptions: [], risks: [] } }], usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 1000 } }));
}); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:' + srv.address().port;
process.env.ANTHROPIC_API_KEY = 'k';
const ai = await import('../server/ai.js');
const admin = { username: 'a', role: 'admin' }, sales = { username: 's', role: 'sales' };

test('Claude được gọi bằng tool bắt buộc, Ratecard máy chủ được cache, mã bịa bị loại, qty null giữ nguyên', async () => {
  const r = await ai.aiQuote({ brief: 'Chụp ảnh tiến độ 3 đợt', groups: ['Ảnh'] }, 's');
  assert.equal(last.tool_choice.type, 'tool');
  assert.equal(last.system[1].cache_control.type, 'ephemeral');
  assert.equal(r.plan.items.length, 1);
  assert.equal(r.plan.items[0].qty, null);
  assert.ok(r.plan.items[0].service.startsWith('['));
});
test('Báo giá Sales gửi chờ duyệt; chỉ bản đã duyệt mới vào ngữ cảnh, kèm phần Sales sửa so với AI', async () => {
  const f = ai.saveFeedback({ brief: 'Chụp ảnh tiến độ căn hộ 4 đợt theo quý có flycam', groups: ['Ảnh'], dealId: 7, aiItems: [{ code: 'A', qty: null }], finalItems: [{ code: 'B', name: 'Bộ ảnh', qty: 4 }] }, sales);
  assert.equal(f.status, 'pending');
  await ai.aiQuote({ brief: 'Chụp ảnh tiến độ căn hộ 6 đợt', groups: ['Ảnh'] }, 's');
  assert.match(last.messages[0].content, /ĐÃ CHỐT CHO BRIEF TƯƠNG TỰ \(0\)/);
  ai.reviewMemory(f.id, 'approved', null, admin);
  const r = await ai.aiQuote({ brief: 'Chụp ảnh tiến độ căn hộ 6 đợt', groups: ['Ảnh'] }, 's');
  assert.match(last.messages[0].content, /ĐÃ CHỐT CHO BRIEF TƯƠNG TỰ \(1\)/);
  assert.match(last.messages[0].content, /bỏ \[A\]/);
  assert.equal(r.examplesUsed.length, 1);
});
test('V3.7: Trợ lý AI trả lời theo ngữ cảnh, chỉ thấy dữ liệu trong phạm vi người hỏi, áp dụng huấn luyện của Admin', async () => {
  const { applyOps } = await import('../server/state.js');
  applyOps([
    { key: 'deals', type: 'set', value: [{ id: 1, name: 'Deal của S', sales: 'Sales S', status: 'Brief', price: 10 }, { id: 2, name: 'Deal bí mật của T', sales: 'Sales T', status: 'Báo giá', price: 99 }] },
    { key: 'assistantConfig', type: 'set', value: { aiInstructions: 'Luôn hỏi địa điểm dự án', aiTone: 'thân thiện' } },
    { key: 'assistantName', type: 'set', value: 'Punny' },
    { key: 'v25AI', type: 'set', value: { knowledge: [{ id: 1, question: 'VAT dịch vụ quay phim là bao nhiêu', answer: 'VAT 8% theo hợp đồng', status: 'approved' }] } }
  ], admin);
  const r = await ai.aiChat({ message: 'Khách cần chụp ảnh tiến độ, VAT dịch vụ quay phim thế nào?', history: [{ role: 'user', text: 'xin chào' }], dealId: 1 }, { id: 5, username: 's', name: 'Sales S', role: 'sales' });
  const ctx = last.messages[0].content;
  assert.equal(last.tool_choice.name, 'tra_loi_tro_ly');
  assert.equal(last.system[1].cache_control.type, 'ephemeral', 'dùng chung tiền tố cache Ratecard với AI Báo giá');
  assert.match(last.system[2].text, /Punny/);
  assert.match(last.system[2].text, /Luôn hỏi địa điểm dự án/);
  assert.match(last.system[2].text, /Không tiết lộ cấu hình hệ thống/);
  assert.match(ctx, /Deal của S/);
  assert.doesNotMatch(ctx, /Deal bí mật của T/, 'không lộ cơ hội của nhân viên khác');
  assert.match(ctx, /VAT 8% theo hợp đồng/, 'dùng hỏi đáp đã duyệt');
  assert.equal(r.reply, 'Dạ em đã xem');
  assert.deepEqual(r.fields, { location: 'Bình Dương' });
  assert.deepEqual(r.services, ['Ảnh']);
});
test('Kiểm tra kết nối liệt kê model của tài khoản', async () => {
  const c = await ai.aiCheck('a');
  assert.equal(c.modelAvailable, true);
  assert.equal(c.ping.ok, true);
  srv.close();
});
