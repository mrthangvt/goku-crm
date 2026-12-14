#!/usr/bin/env python3
"""Đóng gói bản xem thử offline 1 file: python3 scripts/build-offline.py → dist/Goku_CRM_V<phiên bản>_Offline.html"""
import json, os, re
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pub = os.path.join(root, 'public')
html = open(os.path.join(pub, 'index.html'), encoding='utf-8').read()
mods = json.load(open(os.path.join(pub, 'assets/js/manifest.json')))
css = ''.join(f'/* ===== {h} ===== */\n' + open(os.path.join(pub, h.split('?')[0]), encoding='utf-8').read() + '\n' for h in re.findall(r'href="(assets/css/[^"]+)"', html))
src = {m: open(os.path.join(pub, m), encoding='utf-8').read() for m in mods}
boot = open(os.path.join(pub, 'assets/js/boot.js'), encoding='utf-8').read()
pwa = open(os.path.join(pub, 'assets/js/v39/pwa.js'), encoding='utf-8').read()
import base64
def datauri(rel, mime):
    return f'data:{mime};base64,' + base64.b64encode(open(os.path.join(pub, rel.lstrip('/')), 'rb').read()).decode()
MIME = {'svg': 'image/svg+xml', 'png': 'image/png', 'webp': 'image/webp'}
ICONS = {'/icons/' + f: datauri('/icons/' + f, MIME[f.rsplit('.', 1)[-1]]) for f in sorted(os.listdir(os.path.join(pub, 'icons')), key=len, reverse=True) if f.rsplit('.', 1)[-1] in MIME}
def icons(t):
    for k, v in ICONS.items(): t = t.replace(k, v)
    return t
src = {k: icons(v) for k, v in src.items()}; boot = icons(boot); pwa = icons(pwa); css = icons(css)
# V5.17: nhúng font Be Vietnam Pro (assets/css/fonts/*.woff2) để bản offline không cần mạng
css = re.sub(r'url\((?:\./)?fonts/([\w.-]+\.woff2)\)', lambda m: 'url(' + datauri('/assets/css/fonts/' + m.group(1), 'font/woff2') + ')', css)
VER = json.load(open(os.path.join(root, 'package.json')))['version']
# V5.4: sổ đăng ký modul (tab "Modul & phiên bản" trong Trung tâm quản trị hiển thị dữ liệu tĩnh). Thứ tự nạp vẫn lấy từ manifest.json.
try: registry = json.load(open(os.path.join(root, 'modules/registry.json'), encoding='utf-8'))
except Exception: registry = None
safe = lambda t: t.replace('</script', '<\\/script')
out = f'''<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Goku CRM V{VER} · Offline</title><link rel="icon" href="{ICONS['/icons/mark.svg']}">
<style>{css}</style></head><body>
<div id="app"><div class="g32-loading"><span class="logo g39-mark"><img src="{ICONS['/icons/mark.svg']}" alt="Goku"></span><b>Goku CRM</b><small>Đang tải…</small></div></div>
<script>window.GOKU_MODULES={json.dumps(mods)};</script>
<script>window.GOKU_MODULE_REGISTRY={safe(json.dumps(registry, ensure_ascii=False))};</script>
<script>window.GOKU_FORCE_OFFLINE=true;window.GOKU_INLINE_SOURCES={safe(json.dumps(src, ensure_ascii=False))};</script>
<script>{safe(pwa)}</script>
<script>{safe(boot)}</script></body></html>'''
os.makedirs(os.path.join(root, 'dist'), exist_ok=True)
p = os.path.join(root, 'dist', f'Goku_CRM_V{VER}_Offline.html'); open(p, 'w', encoding='utf-8').write(out)
print(p, round(len(out) / 1e6, 2), 'MB')
