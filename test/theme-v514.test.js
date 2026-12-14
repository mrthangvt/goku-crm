// V5.14 · Giao diện Tối dựng tự động từ CSS (public/assets/js/v514/theme.js): quy tắc đổi màu + dựng CSS từ các quy tắc có màu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '../public/assets/js/v514/theme.js'), 'utf8');
function load(sheets = [], stored = null) {
  const attrs = {}, store = stored ? { 'goku-theme': stored } : {}, head = { children: [], appendChild(n) { this.children.push(n); n.parentNode = this; }, removeChild(n) { this.children = this.children.filter(x => x !== n); n.parentNode = null; }, get lastElementChild() { return this.children.at(-1); } };
  const el = () => ({ id: '', textContent: '', setAttribute() {}, getAttribute() { return null; } });
  const document = { documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: k => attrs[k] }, head, body: null, styleSheets: sheets, readyState: 'complete',
    querySelector: () => null, querySelectorAll: () => [], createElement: el };
  const window = { matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, dispatchEvent() {}, CustomEvent: function () {}, localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } } };
  window.window = window; window.document = document; window.CustomEvent = function () {};
  vm.runInNewContext(src, { window, document, localStorage: window.localStorage, WeakMap, setTimeout, clearTimeout, console, CustomEvent: window.CustomEvent });
  return { T: window.GokuTheme, attrs, head, store };
}
const lum = h => { const n = parseInt(h.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; };

test('V5.14 đổi màu: nền sáng → tối, chữ tối → sáng, màu thương hiệu & lớp phủ giữ nguyên', () => {
  const { T, attrs } = load();
  assert.equal(attrs['data-theme'], 'light', 'mặc định Sáng');
  assert.ok(lum(T.map('#fff', 'bg')) < 0.12); assert.ok(lum(T.map('#f5f7fb', 'bg')) < 0.13);
  assert.ok(lum(T.map('#1b2740', 'fg')) > 0.8); assert.ok(lum(T.map('black', 'fg')) > 0.88);
  assert.ok(lum(T.map('#e5eaf2', 'line')) > lum(T.map('#e5eaf2', 'bg')), 'viền sáng hơn nền để còn thấy');
  assert.equal(T.map('#315be8', 'bg'), '#315be8', 'nút màu thương hiệu giữ');
  assert.equal(T.map('#2269d9', 'var'), '#2269d9', 'biến màu thương hiệu giữ');
  assert.ok(lum(T.map('#17263b', 'var')) > 0.8, 'biến màu chữ đậm → sáng');
  assert.equal(T.map('rgba(255,255,255,.1)', 'bg'), 'rgba(255,255,255,.1)', 'lớp phủ hover giữ');
  assert.match(T.map('rgba(26,46,86,.05)', 'shadow'), /^rgba\(0,0,0,/);
  assert.equal(T.map('#fff', 'fg'), '#fff', 'chữ trắng trên nút giữ');
  assert.match(T.mapValue('linear-gradient(135deg,#4f46e5,#7c3aed)', 'var'), /#4f46e5.*#7c3aed/, 'dải màu thương hiệu không bị làm nhạt');
  assert.equal(T.mapValue('url(data:image/png;base64,AAAA)', 'bg'), 'url(data:image/png;base64,AAAA)');
  const hsl = T.map('hsl(155,70%,88%)', 'bg'); assert.ok(lum(hsl) < 0.2);
});

test('V5.14 dựng CSS Tối từ quy tắc có màu (giữ @media, !important, bỏ logo / ảnh), lưu lựa chọn', () => {
  const rule = (sel, decl) => { const keys = Object.keys(decl); return { type: 1, selectorText: sel, style: Object.assign(keys.slice(), { length: keys.length, getPropertyValue: k => decl[k].replace('!', ''), getPropertyPriority: k => decl[k].endsWith('!') ? 'important' : '' }) }; };
  const sheets = [{ cssRules: [rule('.card', { 'background-color': '#fff', padding: '4px', color: '#1b2740' }), rule('.logo', { 'background-color': '#fff' }), rule('.x', { 'border-top-color': '#e5eaf2!' }),
    { type: 4, media: { mediaText: '(max-width:700px)' }, cssRules: [rule('.m', { color: '#000' })] }, rule('.nocolor', { padding: '1px' })] }, { get cssRules() { throw new Error('cross-origin'); } }];
  const { T, attrs, head, store } = load(sheets, 'dark');
  assert.equal(attrs['data-theme'], 'dark'); const css = head.children[0].textContent;
  assert.match(css, /\.card\{background-color:#[0-9a-f]{6};color:#[0-9a-f]{6}\}/); assert.doesNotMatch(css, /padding|\.logo|\.nocolor/);
  assert.match(css, /\.x\{border-top-color:#[0-9a-f]{6}!important\}/); assert.match(css, /@media \(max-width:700px\)\{\.m\{color:#[0-9a-f]{6}\}\}/);
  T.set('light'); assert.equal(attrs['data-theme'], 'light'); assert.equal(store['goku-theme'], undefined);
  T.set('auto'); assert.equal(store['goku-theme'], 'auto'); assert.equal(attrs['data-theme-pref'], 'auto'); assert.equal(attrs['data-theme'], 'light', 'hệ thống đang Sáng');
});
