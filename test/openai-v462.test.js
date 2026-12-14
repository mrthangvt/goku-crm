// V4.6.2: AI Báo giá / Trợ lý chạy bằng OpenAI (Responses API, function calling) khi chỉ có khoá OpenAI
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-oai-'));
let last = null, lastAuth = '', mode = 'ok';
const srv = http.createServer((req, res) => { let b = ''; req.on('data', d => b += d); req.on('end', () => {
  res.setHeader('content-type', 'application/json');
  lastAuth = req.headers.authorization || '';
  if (mode === '401') { res.statusCode = 401; return res.end(JSON.stringify({ error: { message: 'Incorrect API key provided', code: 'invalid_api_key' } })); }
  if (mode === 'quota') { res.statusCode = 429; return res.end(JSON.stringify({ error: { message: 'You exceeded your current quota, please check your plan and billing details.', code: 'insufficient_quota' } })); }
  if (req.url.startsWith('/v1/models')) return res.end(JSON.stringify({ data: [{ id: 'gpt-6.1-sol' }, { id: 'gpt-6-luna' }, { id: 'gpt-5.5' }, { id: 'gpt-5.4-mini' }, { id: 'whisper-1' }, { id: 'gpt-image-2' }] }));
  if (req.url !== '/v1/responses') { res.statusCode = 404; return res.end('{}'); }
  last = JSON.parse(b);
  const usage = { input_tokens: 1000, output_tokens: 50, input_tokens_details: { cached_tokens: 800 } };
  if (!last.tools) return res.end(JSON.stringify({ model: last.model, status: 'completed', output: [{ type: 'reasoning', summary: [] }, { type: 'message', content: [{ type: 'output_text', text: 'OK' }] }], usage }));
  const name = last.tools[0].name;
  let args;
  if (name === 'tra_loi_tro_ly') args = { reply: 'Dạ em đây', question: 'Dự án ở đâu?', fields: { location: 'Bình Dương' }, services: ['Ảnh'], readyForQuote: false };
  else { const code = last.instructions.split('RATECARD GOKU HIỆN HÀNH')[1].split('\n')[1].match(/^\[([^\]]+)\]/)[1]; args = { summary: 's', confidence: 'cao', items: [{ code, qty: 3, reason: 'r', quantitySource: 'brief' }, { code: 'MA-BIA', qty: 1, reason: 'x', quantitySource: 'x' }], questions: ['q'], assumptions: [], risks: [] }; }
  res.end(JSON.stringify({ model: last.model, status: 'completed', output: [{ type: 'reasoning', summary: [] }, { type: 'function_call', name, call_id: 'c1', arguments: JSON.stringify(args) }], usage }));
}); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
process.env.OPENAI_BASE_URL = 'http://127.0.0.1:' + srv.address().port;
process.env.ANTHROPIC_API_KEY = '';
process.env.OPENAI_API_KEY = 'sk-proj-test1234567890abcdefghij';
const ai = await import('../server/ai.js');
const settings = await import('../server/settings.js');
const { config } = await import('../server/config.js');

test('Chỉ có khoá OpenAI → AI Báo giá hoạt động bằng OpenAI function calling', async () => {
  const st = ai.aiStatus();
  assert.equal(st.enabled, true);
  assert.equal(st.provider, 'openai');
  const r = await ai.aiQuote({ brief: 'Chụp ảnh tiến độ 3 đợt', groups: ['Ảnh'] }, 's');
  assert.equal(lastAuth, 'Bearer sk-proj-test1234567890abcdefghij');
  assert.equal(last.model, 'gpt-6.1-sol');
  assert.equal(last.tools[0].type, 'function');
  assert.deepEqual(last.tool_choice, { type: 'function', name: 'de_xuat_bao_gia' });
  assert.equal(last.reasoning.effort, 'low');
  assert.ok(last.max_output_tokens > 2500, 'cộng dư địa cho token suy luận');
  assert.equal(r.plan.items.length, 1, 'mã bịa bị loại');
  assert.equal(r.plan.items[0].qty, 3);
  assert.ok(r.usage.cache_read === 800);
});
test('Trợ lý AI (chat) chạy bằng OpenAI', async () => {
  const r = await ai.aiChat({ message: 'Khách cần chụp ảnh', history: [] }, { id: 1, username: 'a', name: 'Admin', role: 'admin' });
  assert.equal(r.reply, 'Dạ em đây');
  assert.equal(r.fields.location, 'Bình Dương');
});
test('Kiểm tra kết nối OpenAI: liệt kê model chat, ping OK', async () => {
  const r = await ai.aiCheck('a', 'openai');
  assert.equal(r.ok, true);
  assert.equal(r.provider, 'openai');
  assert.ok(r.models.some(m => m.id === 'gpt-6-luna'));
  assert.ok(!r.models.some(m => m.id === 'whisper-1'));
  assert.equal(r.ping.reply, 'OK');
});
test('Lỗi OpenAI được dịch rõ ràng (khoá sai, hết tín dụng)', async () => {
  mode = '401'; let r = await ai.aiCheck('a', 'openai'); assert.match(r.error, /không hợp lệ/);
  mode = 'quota'; await assert.rejects(ai.aiAsk({ question: 'VAT?' }, 'a'), /hết tín dụng/);
  mode = 'ok';
});
test('Dán khoá OpenAI vào ô Claude → tự lưu sang OpenAI; dọn "Bearer"/ngoặc kép', () => {
  settings.saveSettings('ai', { apiKey: '"Bearer sk-proj-NEWKEY_abcdefghijklmnopqrstuvwxyz"' }, [], 'admin');
  assert.equal(config.openai.apiKey, 'sk-proj-NEWKEY_abcdefghijklmnopqrstuvwxyz');
  assert.equal(config.ai.apiKey, '');
  settings.saveSettings('openai', { apiKey: 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz' }, [], 'admin');
  assert.equal(config.ai.apiKey, 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz');
  assert.equal(ai.aiStatus().provider, 'openai', 'mặc định V4.6.3: OpenAI');
  settings.saveSettings('ai', { provider: 'auto' }, [], 'admin');
  assert.equal(ai.aiStatus().provider, 'anthropic', 'auto: có Claude thì ưu tiên Claude');
  settings.saveSettings('ai', { provider: 'openai' }, [], 'admin');
  assert.equal(ai.aiStatus().provider, 'openai');
  assert.throws(() => settings.saveSettings('ai', { provider: 'gemini' }, [], 'admin'));
});
test('V4.6.3: gpt-6-luna tính giá rẻ; AI Tìm khách dùng model riêng', async () => {
  settings.saveSettings('openai', { model: 'gpt-6-luna' }, [], 'admin');
  const r = await ai.aiAsk({ question: 'VAT?' }, 'a');
  assert.equal(last.model, 'gpt-6-luna');
  assert.ok(r.usage.cost_usd < 0.001, 'giá luna $0.10/$0.50 mỗi 1M token');
  assert.deepEqual(ai.openaiPrice('gpt-6.1-sol'), { in: 2, out: 10 });
});
test.after(() => srv.close());
