// V4.8 · Cơ chế cập nhật giao diện: mã bản dựng theo nội dung, chống lưu đệm bản cũ, /reset; mọi module giao diện hợp lệ cú pháp
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import vm from 'node:vm';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('V4.8: mọi module giao diện trong manifest & index.html phân tích cú pháp được', () => {
  const list = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/js/manifest.json'), 'utf8'));
  const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  const inHtml = JSON.parse(html.match(/window\.GOKU_MODULES=(\[[^\]]*\])/)[1]);
  assert.deepEqual(inHtml, list, 'GOKU_MODULES trong index.html phải khớp manifest.json');
  for (const f of [...list, 'assets/js/boot.js', 'assets/js/v39/pwa.js', 'sw.js']) {
    const file = path.join(root, 'public', f);
    assert.ok(fs.existsSync(file), 'thiếu ' + f);
    assert.doesNotThrow(() => new vm.Script(fs.readFileSync(file, 'utf8'), { filename: f }), 'lỗi cú pháp ' + f);
  }
});

test('V4.8: mã bản dựng gắn vào trang/SW, tài nguyên đúng mã lưu đệm lâu, sai mã luôn hỏi lại, /reset xoá bộ đệm', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v48-'));
  const port = 35000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, PUBLIC_URL: base, HUNTER_ENABLED: '0', PUSH_DRY_RUN: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    let h;
    for (let i = 0; i < 100; i++) { try { h = await (await fetch(base + '/api/health')).json(); break; } catch { await sleep(100); } }
    assert.match(h.build, /^\d+\.\d+\.\d+-[0-9a-f]{10}$/);
    const page = await fetch(base + '/');
    assert.match(page.headers.get('cache-control'), /no-store/);
    const html = await page.text();
    assert.ok(html.includes('window.GOKU_BUILD=' + JSON.stringify(h.build)));
    assert.ok(html.includes('assets/js/boot.js?v=' + h.build));
    assert.ok(!/\?v=4\.\d+\.\d+["']/.test(html), 'không còn ?v= cố định');
    const good = await fetch(base + '/assets/css/v46.css?v=' + h.build);
    assert.equal(good.status, 200);
    assert.match(good.headers.get('cache-control'), /immutable/);
    const old = await fetch(base + '/assets/css/v46.css?v=4.6.0');
    assert.equal(old.headers.get('cache-control'), 'no-cache');
    const css47 = await fetch(base + '/assets/css/v47-zalo-oa.css?v=' + h.build);
    assert.equal(css47.status, 200, 'CSS tải được cả khi chưa đăng nhập');
    const sw = await (await fetch(base + '/sw.js')).text();
    assert.ok(sw.includes(`const VERSION = '${h.build}'`));
    assert.ok(sw.includes('self.skipWaiting()'));
    const reset = await fetch(base + '/reset');
    assert.equal(reset.headers.get('clear-site-data'), '"cache"');
  } finally { child.kill(); }
});
