// Goku CRM · Kiểm tra giao diện tự động trên Máy tính / iPad / Điện thoại
// Chạy:  npm run ui-check -- --url https://crm.goku.agency --user admin:MatKhau --user sales1:MatKhau
// Cần cài 1 lần trên máy chạy kiểm tra:  npm i -D playwright && npx playwright install chromium webkit
// Kết quả: thư mục ui-report/<thời gian>/index.html (ảnh chụp từng trang + danh sách lỗi)
//
// Mỗi trang × thiết bị × tài khoản được kiểm tra:
//   - Lỗi JavaScript (pageerror, console.error), yêu cầu mạng lỗi (HTTP ≥ 400 của chính CRM)
//   - Tràn ngang (trang rộng hơn màn hình → phải vuốt ngang), phần tử thò ra ngoài màn hình
//   - Nút / ô bấm quá nhỏ trên cảm ứng (< 32px), chữ quá nhỏ (< 11px)
//   - Bảng nhập liệu (drawer) mở được và vừa màn hình; menu mobile mở/đóng được
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const all = k => args.flatMap((a, i) => a === '--' + k ? [args[i + 1]] : []);
const BASE = (opt('url', process.env.CRM_URL || 'http://127.0.0.1:3000')).replace(/\/$/, '');
const USERS = all('user').length ? all('user') : [process.env.CRM_USER || 'admin:admin'];
const ENGINE = opt('engine', 'auto'); // auto = iPhone/iPad chạy WebKit (Safari) nếu đã cài, còn lại Chromium
const ONLY = (opt('pages', '') || '').split(',').filter(Boolean);
const OUT = path.resolve(opt('out', 'ui-report'), new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 16).replace(/[:T]/g, '-'));
const EXE = process.env.CHROMIUM_PATH || '';

let pw;
try { pw = await import('playwright'); } catch { console.error('Chưa cài Playwright. Chạy: npm i -D playwright && npx playwright install chromium webkit'); process.exit(1); }
const { chromium, webkit, devices } = pw.default || pw;

const DEVICES = [
  { key: 'desktop', name: 'Máy tính 1440×900', base: { viewport: { width: 1440, height: 900 } }, engine: 'chromium' },
  { key: 'laptop', name: 'Laptop 1280×720', base: { viewport: { width: 1280, height: 720 } }, engine: 'chromium' },
  { key: 'ipad-l', name: 'iPad ngang 1180×820', base: { ...devices['iPad (gen 7) landscape'], viewport: { width: 1180, height: 820 } }, engine: 'webkit' },
  { key: 'ipad-p', name: 'iPad dọc 820×1180', base: { ...devices['iPad (gen 7)'], viewport: { width: 820, height: 1180 } }, engine: 'webkit' },
  { key: 'iphone', name: 'iPhone 15 390×844', base: devices['iPhone 14'] || devices['iPhone 13'], engine: 'webkit' },
  { key: 'iphone-se', name: 'iPhone SE 375×667', base: devices['iPhone SE'], engine: 'webkit' },
  { key: 'android', name: 'Android 360×800', base: devices['Galaxy S9+'] || { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true }, engine: 'chromium' }
].filter(d => !opt('devices') || opt('devices').split(',').includes(d.key));

const PAGES = [
  ['dashboard', 'Tổng quan'], ['chat', 'Trò chuyện'], ['customers', 'Khách hàng'], ['contacts', 'Người liên hệ'], ['leads', 'Lead Marketing'], ['zalo', 'Zalo OA'],
  ['deals', 'Cơ hội'], ['aiQuotes', 'AI Báo giá'], ['projects', 'Dự án'], ['contracts', 'Hợp đồng'], ['receipts', 'Phiếu thu'], ['tasks', 'Việc cần làm'],
  ['calendar', 'Lịch công ty'], ['notifications', 'Thông báo'], ['marketing', 'Phòng Marketing'], ['marketing:hunter', 'AI Tìm khách hàng'], ['mail', 'Email Lark'],
  ['reports', 'Báo cáo'], ['adminCenter', 'Trung tâm quản trị'], ['settings', 'Cấu hình'], ['leads:drawer', 'Chi tiết Lead (bảng nhập)'], ['menu:mobile', 'Menu trên điện thoại']
].filter(([k]) => !ONLY.length || ONLY.includes(k.split(':')[0]));

const browsers = {};
async function browserFor(engine) {
  const want = ENGINE === 'auto' ? engine : ENGINE;
  if (browsers[want]) return browsers[want];
  try { browsers[want] = await (want === 'webkit' ? webkit : chromium).launch(want === 'chromium' && EXE ? { executablePath: EXE } : {}); }
  catch (e) { if (want === 'webkit') { console.warn('⚠ Chưa có WebKit (Safari) → iPhone/iPad chạy bằng Chromium. Cài: npx playwright install webkit'); return browserFor('chromium'); } throw e; }
  return browsers[want];
}

// Đo bố cục ngay trong trang
const MEASURE = () => {
  const vw = window.innerWidth, out = { overflowX: 0, offenders: [], smallTaps: 0, smallTapSamples: [], tinyText: 0 };
  const se = document.scrollingElement || document.documentElement;
  out.overflowX = Math.max(0, se.scrollWidth - vw);
  const vis = el => { const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const inScroller = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
  const label = el => (el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '')).slice(0, 80) + ' "' + (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30) + '"';
  document.querySelectorAll('body *').forEach(el => {
    if (!vis(el)) return;
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (s.position !== 'fixed' && r.right > vw + 2 && r.left < vw && !inScroller(el) && out.offenders.length < 12 && !el.closest('svg')) {
      if (![...el.children].some(c => c.getBoundingClientRect().right > vw + 2)) out.offenders.push(label(el) + ' (thò ' + Math.round(r.right - vw) + 'px)');
    }
    if (matchMedia('(pointer: coarse)').matches && el.matches('button, a[href], select, input:not([type=hidden]), [onclick]') && !el.closest('.monthbars, svg') && (r.height < 32 || r.width < 32) && r.width > 0) {
      out.smallTaps++; if (out.smallTapSamples.length < 6) out.smallTapSamples.push(label(el) + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
    }
    if (el.childNodes.length && [...el.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) && parseFloat(s.fontSize) < 11) out.tinyText++;
  });
  return out;
};

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
fs.mkdirSync(OUT, { recursive: true });
const results = [];

for (const spec of USERS) {
  const [user, ...pwParts] = spec.split(':'); const pass = pwParts.join(':');
  for (const dev of DEVICES) {
    const browser = await browserFor(dev.engine);
    const ctx = await browser.newContext({ ...dev.base, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', serviceWorkers: 'block' });
    if (args.includes('--offline-fonts')) await ctx.route(u => !u.href.startsWith(BASE), r => r.abort());
    const page = await ctx.newPage();
    let errs = [];
    page.on('pageerror', e => errs.push('JS: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|fonts\.g|ERR_TUNNEL|ERR_PROXY/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); });
    page.on('response', r => { if (r.url().startsWith(BASE) && r.status() >= 400 && !/\/api\/(auth\/me|lark|zalo)/.test(r.url())) errs.push('HTTP ' + r.status() + ' ' + r.url().replace(BASE, '')); });
    const login = await ctx.request.post(BASE + '/api/auth/login', { data: { username: user, password: pass }, headers: { origin: BASE } });
    if (!login.ok()) { console.error(`✗ Đăng nhập ${user} thất bại (HTTP ${login.status()})`); await ctx.close(); continue; }
    await page.goto(BASE + '/', { waitUntil: 'load' }).catch(() => {});
    await page.waitForFunction(() => typeof window.goto === 'function' && document.querySelector('.side, .app'), null, { timeout: 20000 }).catch(() => errs.push('Ứng dụng không khởi động trong 20 giây'));
    const quiet = () => page.evaluate(() => {
      try { if (typeof state !== 'undefined' && state.v30) state.v30.chatOpen = false; } catch (e) {}
      document.querySelectorAll('#v30-chat, .g39-bar').forEach(n => n.remove()); // đóng chat trợ lý & thanh gợi ý cài ứng dụng để chụp đúng giao diện
    }).catch(() => {});
    errs = errs.filter(e => !/^HTTP 401/.test(e));
    for (const [key, title] of PAGES) {
      const [pg, sub] = key.split(':');
      const before = errs.length;
      let note = '';
      try {
        const allowed = await page.evaluate(([pg, sub]) => {
          if (pg === 'menu') return true;
          const navs = [...document.querySelectorAll('.side .nav')].filter(b => b.offsetParent !== null || getComputedStyle(b).display !== 'none').map(b => b.textContent);
          window.goto(pg);
          if (sub === 'hunter' && window.v41Tab) window.v41Tab('hunter');
          if (sub === 'drawer' && typeof state !== 'undefined' && state.leads && state.leads[0] && window.openItem) openItem('lead', state.leads[0].id);
          return (typeof page !== 'undefined' ? page : null) === pg || !navs.length;
        }, [pg, sub]);
        if (!allowed) note = 'Tài khoản không vào được trang này (bị chặn quyền / ẩn menu)';
        if (pg === 'menu') {
          const t = await page.$('.mobileToggle'); const shown = t && await t.isVisible();
          if (shown) { await t.click({ timeout: 5000 }).catch(e => errs.push('Không bấm được nút ☰ mở menu (bị phần khác che): ' + e.message.split('\n')[0].slice(0, 120))); } else note = 'Màn hình rộng: không dùng menu thu gọn';
        }
        await page.waitForTimeout(900); await quiet();
      } catch (e) { errs.push('Lỗi điều hướng: ' + e.message.slice(0, 200)); }
      const m = await page.evaluate(MEASURE).catch(e => ({ overflowX: 0, offenders: [], smallTaps: 0, smallTapSamples: [], tinyText: 0, err: e.message }));
      const file = `${user}-${dev.key}-${key.replace(':', '_')}.png`;
      await page.screenshot({ path: path.join(OUT, file), fullPage: !/menu|drawer/.test(key) }).catch(() => {});
      const pageErrs = errs.slice(before);
      const issues = [...pageErrs];
      if (m.overflowX > 2) issues.push(`Tràn ngang ${m.overflowX}px – phải vuốt ngang trang`);
      m.offenders.forEach(o => issues.push('Thò ra ngoài màn hình: ' + o));
      if (m.smallTaps > 5) issues.push(`${m.smallTaps} nút/ô bấm nhỏ hơn 32px (khó bấm bằng tay): ` + m.smallTapSamples.join(' · '));
      if (m.tinyText > 15) issues.push(`${m.tinyText} đoạn chữ nhỏ hơn 11px`);
      results.push({ user, dev: dev.name, devKey: dev.key, page: title, key, file, issues, note, sev: pageErrs.some(e => /^JS|Lỗi|không khởi động/.test(e)) ? 'cao' : (m.overflowX > 2 || m.offenders.length) ? 'tb' : issues.length ? 'thấp' : 'ok' });
      process.stdout.write(issues.length ? '!' : '.');
      if (sub === 'drawer') await page.evaluate(() => window.closeDrawer && closeDrawer()).catch(() => {});
      if (pg === 'menu') await page.evaluate(() => window.toggleMobileMenu && toggleMobileMenu(false)).catch(() => {});
    }
    await ctx.close();
  }
}
for (const b of Object.values(browsers)) await b.close();

// ---------- Báo cáo ----------
const SEV = { cao: '#dc2626', tb: '#ea580c', 'thấp': '#ca8a04', ok: '#16a34a' };
const count = s => results.filter(r => r.sev === s).length;
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Goku CRM · Kiểm tra giao diện</title>
<style>body{font:14px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;background:#f5f7fb;color:#0f172a}header{background:#0b1f3a;color:#fff;padding:20px 24px}h1{margin:0 0 4px;font-size:20px}main{padding:16px 24px}
.sum span{display:inline-block;margin-right:14px;font-weight:600}.f{margin:12px 0;display:flex;gap:8px;flex-wrap:wrap}.f button{border:1px solid #cbd5e1;background:#fff;border-radius:8px;padding:6px 10px;cursor:pointer}.f button.on{background:#1d4ed8;color:#fff;border-color:#1d4ed8}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:10px;overflow:hidden}td,th{padding:8px 10px;border-bottom:1px solid #e2e8f0;vertical-align:top;text-align:left}th{background:#f1f5f9;font-size:12px;text-transform:uppercase;color:#475569}
.b{display:inline-block;padding:2px 8px;border-radius:99px;color:#fff;font-size:12px;font-weight:600}img{width:160px;border:1px solid #e2e8f0;border-radius:6px}ul{margin:0;padding-left:18px}.muted{color:#64748b}</style>
<header><h1>Goku CRM · Kiểm tra giao diện tự động</h1><div>${esc(BASE)} · ${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} · ${DEVICES.length} thiết bị × ${PAGES.length} màn hình × ${USERS.length} tài khoản</div></header>
<main><div class="sum"><span style="color:${SEV.cao}">● Nghiêm trọng: ${count('cao')}</span><span style="color:${SEV.tb}">● Vỡ bố cục: ${count('tb')}</span><span style="color:${SEV['thấp']}">● Cần chỉnh: ${count('thấp')}</span><span style="color:${SEV.ok}">● Đạt: ${count('ok')}</span></div>
<div class="f" id="f"><button data-s="" class="on">Tất cả</button><button data-s="cao">Nghiêm trọng</button><button data-s="tb">Vỡ bố cục</button><button data-s="thấp">Cần chỉnh</button>${DEVICES.map(d => `<button data-d="${d.key}">${esc(d.name)}</button>`).join('')}</div>
<table><thead><tr><th>Mức</th><th>Tài khoản</th><th>Thiết bị</th><th>Màn hình</th><th>Vấn đề</th><th>Ảnh</th></tr></thead><tbody>
${results.map(r => `<tr data-s="${r.sev}" data-d="${r.devKey}"><td><span class="b" style="background:${SEV[r.sev]}">${{ cao: 'Nghiêm trọng', tb: 'Vỡ bố cục', 'thấp': 'Cần chỉnh', ok: 'Đạt' }[r.sev]}</span></td><td>${esc(r.user)}</td><td>${esc(r.dev)}</td><td>${esc(r.page)}</td><td>${r.issues.length ? '<ul>' + r.issues.map(i => `<li>${esc(i)}</li>`).join('') + '</ul>' : '<span class="muted">Không phát hiện lỗi</span>'}${r.note ? `<div class="muted">${esc(r.note)}</div>` : ''}</td><td><a href="${esc(r.file)}" target="_blank"><img loading="lazy" src="${esc(r.file)}"></a></td></tr>`).join('')}
</tbody></table></main>
<script>document.getElementById('f').onclick=e=>{const b=e.target.closest('button');if(!b)return;document.querySelectorAll('#f button').forEach(x=>x.classList.toggle('on',x===b));document.querySelectorAll('tbody tr').forEach(tr=>{tr.style.display=(!b.dataset.s&&!b.dataset.d)||(b.dataset.s&&tr.dataset.s===b.dataset.s)||(b.dataset.d&&tr.dataset.d===b.dataset.d)?'':'none'})}</script>`;
fs.writeFileSync(path.join(OUT, 'index.html'), html);
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
console.log(`\n\nXong: ${results.length} lượt kiểm tra · Nghiêm trọng ${count('cao')} · Vỡ bố cục ${count('tb')} · Cần chỉnh ${count('thấp')}`);
console.log('Mở báo cáo: ' + path.join(OUT, 'index.html'));
process.exit(count('cao') ? 2 : 0);
