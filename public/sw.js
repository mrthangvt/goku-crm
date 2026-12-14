/* Goku CRM · Service Worker (bản dựng __VERSION__)
 * V4.8 – cơ chế cập nhật chắc chắn:
 *  - Mã bản dựng (__VERSION__) = phiên bản + băm nội dung giao diện, do máy chủ gắn. Đổi bất kỳ file JS/CSS nào → SW mới.
 *  - SW mới kích hoạt NGAY (skipWaiting + clients.claim); trang tự tải lại sau khi lưu dữ liệu đang soạn.
 *  - V5.4: JS/CSS lưu đệm theo URL có mã phiên bản MODUL – không xoá phần của modul không đổi (xem docs/MODULES.md).
 *  - JS/CSS đúng mã bản dựng (?v=…) → lưu đệm; còn lại (thiếu/sai mã) → luôn lấy từ máy chủ trước, đệm chỉ dùng khi mất mạng.
 *  - Trang chính & /api/* & /assets/data/* không bao giờ lưu đệm.
 */
const VERSION = '__VERSION__';
const CACHE = 'goku-ui-' + VERSION;          // vỏ ứng dụng (biểu tượng, trang ngoại tuyến) – theo bản dựng
// V5.4 · Bộ đệm JS/CSS dùng chung qua các bản dựng, khoá theo URL có mã phiên bản modul (?v=<phiên bản>-<băm>).
// Cập nhật 1 modul → chỉ URL của modul đó đổi → chỉ tải lại phần đó; tệp của modul không đổi vẫn dùng bản đã lưu.
const ASSETS = 'goku-assets-v54';
const SHELL = ['/icons/icon-192.png', '/icons/badge-96.png', '/icons/mark.svg', '/icons/logo-full.svg', '/offline.html'];
const TOKEN = /^\d+\.\d+\.\d+[\w.+]*-[0-9a-f]{10}$/; // <phiên bản>-<băm nội dung> → nội dung bất biến

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).catch(() => {}));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    // xoá vỏ của bản dựng cũ; GIỮ bộ đệm tài nguyên theo modul (tệp của modul không đổi không phải tải lại)
    await Promise.all(keys.filter(k => k !== CACHE && k !== ASSETS).map(k => caches.delete(k)));
    await self.clients.claim();
    const list = await self.clients.matchAll({ type: 'window' });
    list.forEach(c => c.postMessage({ type: 'SW_ACTIVATED', build: VERSION }));
  })());
});

self.addEventListener('message', e => {
  const t = e.data && e.data.type;
  if (t === 'SKIP_WAITING') self.skipWaiting();
  if (t === 'CLEAR') e.waitUntil(caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))));
  if (t === 'VERSION' && e.ports && e.ports[0]) e.ports[0].postMessage(VERSION);
});

const isAsset = url => /^\/assets\/(js|css)\//.test(url.pathname) || url.pathname.startsWith('/icons/');

// lưu bản mới của một tệp và bỏ các bản cũ (khác mã ?v=) của CHÍNH tệp đó
async function putFresh(cache, req, res) {
  try {
    const url = new URL(req.url);
    const ks = await cache.keys(url.pathname, { ignoreSearch: true });
    await Promise.all(ks.filter(k => k.url !== req.url).map(k => cache.delete(k)));
    await cache.put(req, res);
  } catch (e) {}
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/assets/data/') || url.pathname === '/reset' || url.pathname === '/sw.js') return; // luôn đi mạng
  if (req.mode === 'navigate') {
    // Trang chính: luôn lấy bản mới từ máy chủ (bỏ qua bộ đệm HTTP). Mất mạng → trang ngoại tuyến.
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(async () => (await caches.match('/offline.html')) || new Response('<h1>Mất kết nối mạng</h1>', { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } })));
    return;
  }
  if (!isAsset(url)) return;
  const icon = url.pathname.startsWith('/icons/'), v = url.searchParams.get('v') || '';
  const current = icon || v === VERSION || TOKEN.test(v);
  e.respondWith((async () => {
    const cache = await caches.open(icon ? CACHE : ASSETS);
    if (current) {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok && res.status === 200 && res.type === 'basic') (icon ? cache.put(req, res.clone()) : putFresh(cache, req, res.clone())).catch(() => {});
      return res;
    }
    // không có mã phiên bản hợp lệ → mạng trước (bản mới nhất), đệm chỉ khi mất mạng
    try { return await fetch(req, { cache: 'no-cache' }); }
    catch (err) { const hit = await cache.match(req, { ignoreSearch: true }); if (hit) return hit; throw err; }
  })());
});

// ---------- Goku Bell · thông báo đẩy ----------
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: 'Goku CRM', body: e.data && e.data.text() }; }
  const title = d.title || 'Goku Bell';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { url: d.url || '/' },
    lang: 'vi'
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if (new URL(c.url).origin === self.location.origin) {
        await c.focus();
        c.postMessage({ type: 'NAVIGATE', url: target });
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
