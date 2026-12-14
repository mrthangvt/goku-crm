// V3.7: Admin cấu hình Zalo OA / AI / Lark trong CRM, khoá được mã hoá, trình duyệt chỉ thấy 4 ký tự cuối
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-set-'));
process.env.ZALO_APP_ID = '';
process.env.ANTHROPIC_API_KEY = 'sk-ant-from-env-0000000000000000000000';
const { config } = await import('../server/config.js');
const st = await import('../server/settings.js');
const { db } = await import('../server/db.js');
const { zaloStatus } = await import('../server/zalo.js');

test('Lưu cấu hình Zalo OA: có hiệu lực ngay, khoá bí mật mã hoá và che', () => {
  assert.equal(zaloStatus().configured, false);
  const out = st.saveSettings('zalo', { appId: '1234567890', appSecret: 'SECRET-abcdef-WXYZ', oaSecret: 'oa-secret-1234', oaId: '987654321', verifySignature: true }, [], 'admin');
  assert.equal(config.zalo.appId, '1234567890');
  assert.equal(config.zalo.appSecret, 'SECRET-abcdef-WXYZ');
  assert.equal(zaloStatus().configured, true);
  assert.equal(out.zalo.fields.appSecret.hint, '••••WXYZ');
  assert.equal(out.zalo.fields.appSecret.value, undefined, 'không trả khoá đầy đủ về trình duyệt');
  const raw = db.prepare("SELECT v FROM settings WHERE k='zalo.appSecret'").get().v;
  assert.ok(raw.startsWith('enc:v1:') && !raw.includes('SECRET'), 'khoá lưu dạng mã hoá');
  // để trống khoá bí mật = giữ nguyên
  st.saveSettings('zalo', { appSecret: '', oaId: '111111111' }, [], 'admin');
  assert.equal(config.zalo.appSecret, 'SECRET-abcdef-WXYZ');
  assert.equal(config.zalo.oaId, '111111111');
  assert.throws(() => st.saveSettings('zalo', { appId: 'abc' }, [], 'admin'), /App ID/);
});
test('AI: khoá CRM ưu tiên hơn .env, xoá thì quay về .env; kiểm tra số hợp lệ', () => {
  assert.equal(st.getSettings().ai.fields.apiKey.source, 'env');
  st.saveSettings('ai', { apiKey: 'sk-ant-api03-crmkey-12345678901234567890', model: 'claude-opus-5-5', monthlyBudgetUsd: '50' }, [], 'admin');
  assert.equal(config.ai.apiKey, 'sk-ant-api03-crmkey-12345678901234567890');
  assert.equal(config.ai.model, 'claude-opus-5-5');
  assert.equal(config.ai.monthlyBudgetUsd, 50);
  assert.equal(st.getSettings().ai.fields.apiKey.source, 'crm');
  assert.throws(() => st.saveSettings('ai', { apiKey: 'abc' }, [], 'admin'), /sk-ant/);
  assert.throws(() => st.saveSettings('ai', { maxTokens: '99999999' }, [], 'admin'), /Độ dài/);
  st.saveSettings('ai', {}, ['apiKey'], 'admin');
  assert.equal(config.ai.apiKey, 'sk-ant-from-env-0000000000000000000000');
  assert.throws(() => st.saveSettings('khac', {}, [], 'admin'), /không hợp lệ/);
});
