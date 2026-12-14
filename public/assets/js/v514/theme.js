/* Goku CRM V5.14 · Giao diện Sáng / Tối / Theo hệ thống (mỗi trình duyệt nhớ riêng).
   Chế độ Tối được DỰNG TỰ ĐỘNG từ chính các tệp CSS của CRM: đọc mọi quy tắc có màu (nền, chữ, viền, bóng, biến màu),
   đổi độ sáng (nền sáng → tối, chữ tối → sáng, màu thương hiệu giữ nguyên) rồi ghi vào 1 tệp style đặt cuối <head>.
   Màu viết thẳng trong HTML (style="…", fill / stroke của SVG) được đổi theo cùng quy tắc khi phần tử xuất hiện.
   → Modul nào cập nhật sau này cũng tự có giao diện Tối, không phải viết CSS riêng. Quy tắc màu: GokuTheme.map(). */
(function () {
  'use strict';
  var KEY = 'goku-theme', SHEET_ID = 'g514-dark', root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : { matches: false, addEventListener: function () {} };
  var pref = function () { try { var v = localStorage.getItem(KEY); return v === 'dark' || v === 'auto' ? v : 'light'; } catch (e) { return 'light'; } };
  var mode = function () { var p = pref(); return p === 'auto' ? (mq.matches ? 'dark' : 'light') : p; };

  // ------------------------------------------------------------------ màu
  var NAMED = { white: [255, 255, 255], black: [0, 0, 0], red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255], gray: [128, 128, 128], grey: [128, 128, 128], silver: [192, 192, 192], whitesmoke: [245, 245, 245], ghostwhite: [248, 248, 255], aliceblue: [240, 248, 255], gainsboro: [220, 220, 220], lightgray: [211, 211, 211], lightgrey: [211, 211, 211], orange: [255, 165, 0], yellow: [255, 255, 0], navy: [0, 0, 128], snow: [255, 250, 250], ivory: [255, 255, 240], beige: [245, 245, 220], linen: [250, 240, 230], floralwhite: [255, 250, 240], honeydew: [240, 255, 240], mintcream: [245, 255, 250], azure: [240, 255, 255], lavender: [230, 230, 250], seashell: [255, 245, 238], oldlace: [253, 245, 230] };
  var COLOR_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\([^()]*\)|hsla?\([^()]*\)|\b(?:white|black|red|green|blue|gray|grey|silver|whitesmoke|ghostwhite|aliceblue|gainsboro|lightgray|lightgrey|orange|yellow|navy|snow|ivory|beige|linen|floralwhite|honeydew|mintcream|azure|lavender|seashell|oldlace)\b/g;
  function num(s, max) { s = String(s).trim(); return /%$/.test(s) ? parseFloat(s) / 100 * max : parseFloat(s); }
  function parse(c) {
    c = c.trim().toLowerCase();
    if (c[0] === '#') {
      var h = c.slice(1); if (h.length === 3 || h.length === 4) h = h.split('').map(function (x) { return x + x; }).join('');
      if (h.length !== 6 && h.length !== 8) return null;
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
    }
    if (NAMED[c]) return NAMED[c].concat(1);
    var m = c.match(/^(rgba?|hsla?)\((.*)\)$/); if (!m) return null;
    var p = m[2].replace(/\s*\/\s*/, ',').split(/\s*,\s*|\s+/).filter(Boolean); if (p.length < 3 || /var|calc/.test(m[2])) return null;
    var a = p[3] != null ? num(p[3], 1) : 1;
    if (m[1][0] === 'r') return [num(p[0], 255), num(p[1], 255), num(p[2], 255), a];
    var rgb = hsl2rgb(parseFloat(p[0]) / 360, num(p[1], 1), num(p[2], 1)); return [rgb[0], rgb[1], rgb[2], a];
  }
  function rgb2hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255; var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d) { s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
    return [h, s, l];
  }
  function hsl2rgb(h, s, l) {
    if (!s) return [l * 255, l * 255, l * 255];
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    var f = function (t) { t = (t + 1) % 1; return 255 * (t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p); };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
  }
  var lum = function (c) { return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; };
  function out(rgb, a) { var r = Math.round(rgb[0]), g = Math.round(rgb[1]), b = Math.round(rgb[2]); return a < 1 ? 'rgba(' + r + ',' + g + ',' + b + ',' + (Math.round(a * 1000) / 1000) + ')' : '#' + [r, g, b].map(function (x) { return ('0' + Math.max(0, Math.min(255, x)).toString(16)).slice(-2); }).join(''); }
  /** kind: bg (nền) · fg (chữ, icon) · line (viền) · var (biến màu – đoán theo độ sáng) · shadow */
  function mapColor(c, kind) {
    var v = parse(c); if (!v) return c;
    if (v[3] === 0 || (v[3] < 0.5 && kind !== 'shadow' && kind !== 'fg')) return c; // lớp phủ trong suốt (hover trắng / đen mờ) giữ nguyên
    var L = lum(v), hsl = rgb2hsl(v[0], v[1], v[2]), t = null, s = hsl[1];
    if (kind === 'shadow') return out([0, 0, 0], Math.min(0.6, v[3] * (L < 0.5 ? 1.6 : 0.5)));
    // biến màu: sáng → nền tối; xám đậm / gần đen → chữ sáng; màu thương hiệu bão hoà (nút, nhấn) giữ nguyên
    if (kind === 'var') kind = L > 0.6 ? 'vbg' : L < 0.42 && (hsl[1] < 0.35 || L < 0.2) ? 'fg' : 'keep';
    if (kind === 'auto') kind = L > 0.6 ? 'bg' : L < 0.42 ? 'fg' : 'keep';
    if (kind === 'bg' && L > 0.6) { t = 0.085 + (1 - L) * 0.55; s = s * 0.55; }
    else if (kind === 'vbg' && L > 0.6) { t = 0.1 + (1 - L) * 0.6; s = s * 0.55; }
    else if (kind === 'line' && L > 0.6) { t = 0.19 + (1 - L) * 0.5; s = s * 0.5; }
    else if (kind === 'fg' && L < 0.55) { t = 0.93 - L * 0.55; s = Math.min(s, 0.75); }
    if (t === null) return c;
    // giữ màu sắc (hue), đưa độ sáng cảm nhận về t
    var rgb = hsl2rgb(hsl[0], s, t), k = lum(rgb.concat(1));
    if (k > 0 && Math.abs(k - t) > 0.02) rgb = hsl2rgb(hsl[0], s, Math.max(0, Math.min(1, t * t / k)));
    // nền bán trong suốt (rgba trắng 0.1…) trên nền tối: giữ độ trong suốt
    return out(rgb, v[3]);
  }
  function mapValue(val, kind) {
    if (!val || val.indexOf('url(') >= 0 && !/gradient/.test(val)) return val;
    if (/gradient\(/.test(val) && kind !== 'shadow') kind = 'bg'; // dải màu luôn là nền
    return val.replace(COLOR_RE, function (c) { return mapColor(c, kind); });
  }
  var KIND = function (prop) {
    if (prop.slice(0, 2) === '--') return 'var';
    if (prop === 'color' || prop === 'fill' || prop === 'stroke' || prop === 'caret-color' || prop === 'text-decoration-color' || prop === '-webkit-text-fill-color') return 'fg';
    if (prop.indexOf('background') === 0) return 'bg';
    if (/border.*color|outline-color|column-rule-color/.test(prop)) return 'line';
    if (prop === 'box-shadow' || prop === 'text-shadow') return 'shadow';
    return null;
  };

  // ------------------------------------------------------------------ dựng CSS tối từ các tệp CSS đang nạp
  var SKIP_SEL = /(^|[\s,])(img|video|canvas)\b|\.g514-keep|\.logo\b|g39-mark/;
  function ruleCss(rule) {
    if (rule.type === 1) { // CSSStyleRule
      var st = rule.style, parts = [];
      for (var i = 0; i < st.length; i++) {
        var prop = st[i], kind = KIND(prop); if (!kind) continue;
        var v = st.getPropertyValue(prop); if (!v || !COLOR_RE.test(v)) { COLOR_RE.lastIndex = 0; continue; } COLOR_RE.lastIndex = 0;
        if (kind === 'var' && !/gradient/.test(v) && !/^\s*(#[0-9a-f]{3,8}|rgba?\([^()]*\)|hsla?\([^()]*\)|[a-z]+)\s*$/i.test(v)) continue;
        var nv = mapValue(v, kind); if (nv !== v) parts.push(prop + ':' + nv + (st.getPropertyPriority(prop) ? '!important' : ''));
      }
      return parts.length && !SKIP_SEL.test(rule.selectorText) ? rule.selectorText + '{' + parts.join(';') + '}' : '';
    }
    if (rule.type === 4 || rule.type === 12) { // @media, @supports
      var inner = rules(rule.cssRules); if (!inner) return '';
      return (rule.type === 4 ? '@media ' + rule.media.mediaText : '@supports ' + rule.conditionText) + '{' + inner + '}';
    }
    return '';
  }
  function rules(list) { var s = ''; for (var i = 0; i < list.length; i++) s += ruleCss(list[i]); return s; }
  var BASE = 'html{color-scheme:dark;background:#14161b}' +
    'html[data-theme="dark"] img:not(.g514-keep),html[data-theme="dark"] video{filter:brightness(.92)}' +
    'html[data-theme="dark"] ::-webkit-scrollbar-thumb{background:#3a4150}' +
    'html[data-theme="dark"] input::placeholder,html[data-theme="dark"] textarea::placeholder{color:#7d8799}';
  function build() {
    var css = '';
    for (var i = 0; i < document.styleSheets.length; i++) {
      var sh = document.styleSheets[i]; if (sh.ownerNode && sh.ownerNode.id === SHEET_ID) continue;
      if (sh.disabled || (sh.media && sh.media.mediaText && !/all|screen/.test(sh.media.mediaText))) continue;
      var list; try { list = sh.cssRules; } catch (e) { continue; } // tệp ngoài (Google Fonts)
      if (list) css += rules(list);
    }
    return BASE + css;
  }
  var sheet = null, sigLast = '';
  function sig() { var s = ''; for (var i = 0; i < document.styleSheets.length; i++) { var sh = document.styleSheets[i], n = sh.ownerNode; if (n && n.id === SHEET_ID) continue; var c = 0; try { c = sh.cssRules.length; } catch (e) {} s += (sh.href || (n && n.id) || 'i') + ':' + c + '|'; } return s; }
  function ensureSheet(force) {
    var s = sig(); if (!force && sheet && s === sigLast && sheet.parentNode) { if (sheet !== document.head.lastElementChild) document.head.appendChild(sheet); return; }
    sigLast = s;
    var css = build();
    if (!sheet) { sheet = document.createElement('style'); sheet.id = SHEET_ID; sheet.setAttribute('media', 'screen'); } // bản in luôn nền trắng
    if (sheet.textContent !== css) sheet.textContent = css;
    document.head.appendChild(sheet);
  }

  // ------------------------------------------------------------------ màu viết thẳng trong HTML
  var orig = new WeakMap(), mine = new WeakMap(), SVG_ATTR = ['fill', 'stroke', 'stop-color'];
  function splitDecl(s) { var out = [], d = 0, cur = ''; for (var i = 0; i < s.length; i++) { var ch = s[i]; if (ch === '(') d++; else if (ch === ')') d--; if (ch === ';' && !d) { out.push(cur); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur); return out; }
  function styleText(s) {
    return splitDecl(s).map(function (d) {
      var k = d.indexOf(':'); if (k < 0) return d;
      var prop = d.slice(0, k).trim().toLowerCase(), kind = KIND(prop === 'background' ? 'background-color' : prop === 'border' || /^border(-(top|right|bottom|left))?$/.test(prop) ? 'border-color' : prop);
      return kind ? d.slice(0, k + 1) + mapValue(d.slice(k + 1), kind) : d;
    }).join(';');
  }
  function fix(el) {
    if (el.nodeType !== 1 || (el.closest && el.closest('.g514-keep'))) return;
    var s = el.getAttribute('style');
    if (s && mine.get(el) !== s && COLOR_RE.test(s)) {
      COLOR_RE.lastIndex = 0;
      var n = styleText(s); orig.set(el, s);
      if (n !== s) { mine.set(el, n); el.setAttribute('style', n); }
    }
    COLOR_RE.lastIndex = 0;
    if (el.namespaceURI === 'http://www.w3.org/2000/svg') SVG_ATTR.forEach(function (a) {
      var v = el.getAttribute(a); if (!v || v === 'none' || v === 'currentColor' || /^url/.test(v) || mine.get(el) === a + v) return;
      var n = mapColor(v, 'auto'); if (n !== v) { el.setAttribute('data-g514-' + a, v); mine.set(el, a + n); el.setAttribute(a, n); }
    });
  }
  function fixTree(node) {
    if (node.nodeType !== 1) return; fix(node);
    var list = node.querySelectorAll('[style*="#"],[style*="rgb"],[style*="hsl"],[style*="white"],[style*="black"],svg [fill],svg [stroke],svg[fill],svg[stroke]');
    for (var i = 0; i < list.length; i++) fix(list[i]);
  }
  function restoreTree() {
    var list = document.querySelectorAll('[style]'); for (var i = 0; i < list.length; i++) { var o = orig.get(list[i]); if (o != null && list[i].getAttribute('style') === mine.get(list[i])) list[i].setAttribute('style', o); orig.delete(list[i]); mine.delete(list[i]); }
    SVG_ATTR.forEach(function (a) { var l = document.querySelectorAll('[data-g514-' + a + ']'); for (var i = 0; i < l.length; i++) { l[i].setAttribute(a, l[i].getAttribute('data-g514-' + a)); l[i].removeAttribute('data-g514-' + a); mine.delete(l[i]); } });
  }
  var obs = null, pendSheet = 0;
  function watch(on) {
    if (!window.MutationObserver) return;
    if (!on) { if (obs) obs.disconnect(); obs = null; return; }
    if (obs) return;
    obs = new MutationObserver(function (ms) {
      if (cur !== 'dark') return;
      for (var i = 0; i < ms.length; i++) {
        var m = ms[i];
        if (m.type === 'attributes') { if (m.target.getAttribute('style') !== mine.get(m.target)) fix(m.target); continue; }
        for (var j = 0; j < m.addedNodes.length; j++) {
          var n = m.addedNodes[j]; if (n.nodeType !== 1) continue;
          if ((n.tagName === 'STYLE' || n.tagName === 'LINK') && n.id !== SHEET_ID) { schedule(n); continue; }
          fixTree(n);
        }
      }
    });
    obs.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  }
  function schedule(n) { // style / link mới chèn bằng JS → dựng lại (link: đợi tải xong)
    if (n && n.tagName === 'LINK') n.addEventListener('load', function () { schedule(); }, { once: true });
    clearTimeout(pendSheet); pendSheet = setTimeout(function () { if (cur === 'dark') ensureSheet(); }, 30);
  }

  // ------------------------------------------------------------------ áp dụng
  var cur = 'light';
  function apply() {
    var m = mode(); root.setAttribute('data-theme', m); root.setAttribute('data-theme-pref', pref());
    if (m === 'dark') { ensureSheet(cur !== 'dark'); if (cur !== 'dark' && document.body) fixTree(document.body); watch(true); }
    else { if (sheet && sheet.parentNode) sheet.parentNode.removeChild(sheet); watch(false); if (cur === 'dark') restoreTree(); }
    cur = m;
    var meta = document.querySelector('meta[name="theme-color"]'); if (meta) { if (!meta.getAttribute('data-g514')) meta.setAttribute('data-g514', meta.getAttribute('content') || ''); meta.setAttribute('content', m === 'dark' ? '#14161b' : meta.getAttribute('data-g514')); }
    try { window.dispatchEvent(new CustomEvent('goku-theme', { detail: { mode: m, pref: pref() } })); } catch (e) {}
  }
  function set(p) { try { if (p === 'light') localStorage.removeItem(KEY); else localStorage.setItem(KEY, p); } catch (e) {} apply(); }
  if (mq.addEventListener) mq.addEventListener('change', function () { if (pref() === 'auto') apply(); });
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(); });
  window.addEventListener('load', function () { if (cur === 'dark') ensureSheet(); });
  window.GokuTheme = { set: set, pref: pref, mode: mode, apply: apply, map: mapColor, mapValue: mapValue, build: build, refresh: function () { if (cur === 'dark') { ensureSheet(true); fixTree(document.body); } } };
  apply();
})();
