/* Goku CRM V5.4 · Trò chuyện – định dạng văn bản tin nhắn (dùng chung giao diện + bản offline + kiểm thử Node)
   Cú pháp giới hạn: **đậm**, _nghiêng_, __gạch chân__, ==highlight==, `mã`, danh sách "1. " / "- " / "• ", trích dẫn "> ".
   An toàn: LUÔN escape toàn bộ chữ trước, sau đó mới thay ký hiệu bằng thẻ cố định (<b>, <i>, <u>, <mark>, <code>) không thuộc tính,
   nên chữ người dùng không bao giờ thành HTML. Link được tách riêng (giữ chỗ) để ký hiệu _ = * trong link không bị hiểu nhầm. */
(function (root) {
  'use strict';
  var MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return MAP[c]; }); }
  // Ranh giới chữ theo Unicode (tiếng Việt): _nghiêng_ / __gạch__ không ăn vào snake_case, tên tệp ten_tep.pdf
  var RE = {
    bold: /\*\*([^*\s](?:[^*\n]{0,1998}[^*\s])?)\*\*/g,
    under: /(^|[^\p{L}\p{N}_])__([^_\s](?:[^_\n]{0,1998}[^_\s])?)__(?![\p{L}\p{N}_])/gu,
    ital: /(^|[^\p{L}\p{N}_])_([^_\s](?:[^_\n]{0,1998}[^_\s])?)_(?![\p{L}\p{N}_])/gu,
    mark: /==([^=\s](?:[^=\n]{0,1998}[^=\s])?)==/g,
    code: /`([^`\n]{1,400})`/g,
    url: /\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g
  };
  function marks(s) {
    return s.replace(RE.bold, '<b>$1</b>').replace(RE.under, '$1<u>$2</u>').replace(RE.ital, '$1<i>$2</i>').replace(RE.mark, '<mark>$1</mark>');
  }
  /** Chữ thô → HTML an toàn (link + định dạng trong dòng), giữ nguyên ký tự xuống dòng "\n" */
  function inline(text) {
    var keep = [];
    var s = esc(String(text == null ? '' : text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''));
    // `mã` và link: giữ chỗ trước để không bị áp định dạng bên trong
    s = s.replace(RE.code, function (m, c) { keep.push('<code>' + c + '</code>'); return '\u0001' + (keep.length - 1) + '\u0002'; });
    s = s.replace(RE.url, function (u) { keep.push('<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + (u.length > 70 ? u.slice(0, 60) + '…' : u) + '</a>'); return '\u0001' + (keep.length - 1) + '\u0002'; });
    s = marks(s);
    return s.replace(/\u0001(\d+)\u0002/g, function (m, i) { return keep[Number(i)] || ''; });
  }
  /** Ghép dòng: dòng danh sách đánh số / gạch đầu dòng / trích dẫn thành khối, còn lại nối bằng <br> */
  function blocks(html) {
    var lines = String(html).split('\n'), out = [], prevBlock = false;
    lines.forEach(function (ln, i) {
      var m, blk = '';
      if ((m = /^(\d{1,3})[.)] (.*)$/.exec(ln))) blk = '<span class="c54-li ol"><b class="c54-n">' + m[1] + '.</b><span>' + m[2] + '</span></span>';
      else if ((m = /^(?:[-*•]) (.*)$/.exec(ln))) blk = '<span class="c54-li ul"><b class="c54-n">•</b><span>' + m[1] + '</span></span>';
      else if ((m = /^&gt; ?(.*)$/.exec(ln))) blk = '<span class="c54-qt">' + m[1] + '</span>';
      if (blk) { out.push(blk); prevBlock = true; return; }
      if (i > 0 && !prevBlock) out.push('<br>');
      out.push(ln); prevBlock = false;
    });
    return out.join('');
  }
  function render(text) { return blocks(inline(text)); }
  /** Bỏ ký hiệu định dạng – xem trước danh sách hội thoại, thông báo, sao chép nội dung */
  function strip(t) {
    return String(t == null ? '' : t).replace(RE.bold, '$1').replace(RE.under, '$1$2').replace(RE.ital, '$1$2').replace(RE.mark, '$1').replace(/^[-*] (?=\S)/gm, '• ');
  }

  // ------------------------------------------------------------------ soạn tin: các phép biến đổi thuần (dễ kiểm thử)
  var MK = { b: '**', i: '_', u: '__', h: '==' };
  /** Bọc / bỏ bọc vùng chọn bằng ký hiệu. Không chọn gì → chèn cặp ký hiệu và đặt con trỏ ở giữa. */
  function wrap(v, a, z, kind) {
    var mk = MK[kind] || kind, sel = v.slice(a, z);
    var before = v.slice(0, a), after = v.slice(z);
    if (before.slice(-mk.length) === mk && after.slice(0, mk.length) === mk && (kind !== 'i' || (before.slice(-2) !== '__' && after.slice(0, 2) !== '__'))) // đang có → bỏ
      return { value: before.slice(0, -mk.length) + sel + after.slice(mk.length), start: a - mk.length, end: z - mk.length };
    if (sel.length > mk.length * 2 && sel.slice(0, mk.length) === mk && sel.slice(-mk.length) === mk)
      return { value: before + sel.slice(mk.length, -mk.length) + after, start: a, end: z - mk.length * 2 };
    // giữ khoảng trắng hai đầu ra ngoài ký hiệu ("**chữ **" không hợp lệ)
    var lead = /^\s*/.exec(sel)[0], trail = /\s*$/.exec(sel.slice(lead.length))[0], core = sel.slice(lead.length, sel.length - trail.length);
    if (!core) return { value: before + lead + mk + mk + trail + after, start: a + lead.length + mk.length, end: a + lead.length + mk.length };
    // nhiều dòng: bọc từng dòng (định dạng không vượt qua xuống dòng)
    var w = core.split('\n').map(function (l) { var m = /^(\s*(?:\d{1,3}[.)] |[-*•] |> )?)(.*?)(\s*)$/.exec(l); return m[2] ? m[1] + mk + m[2] + mk + m[3] : l; }).join('\n');
    if (w.indexOf('\n') < 0 && w === mk + core + mk) return { value: before + lead + w + trail + after, start: a + lead.length + mk.length, end: a + lead.length + mk.length + core.length };
    return { value: before + lead + w + trail + after, start: a + lead.length, end: a + lead.length + w.length };
  }
  var LI = { ol: /^(\s*)(\d{1,3})[.)] /, ul: /^(\s*)[-*•] / };
  /** Bật / tắt danh sách cho các dòng có vùng chọn */
  function toggleList(v, a, z, kind) {
    var s = v.lastIndexOf('\n', a - 1) + 1, e = v.indexOf('\n', z); if (e < 0) e = v.length;
    var lines = v.slice(s, e).split('\n'), all = lines.every(function (l) { return !l.trim() || LI[kind].test(l); });
    var n = 0, out = lines.map(function (l) {
      var bare = l.replace(LI.ol, '$1').replace(LI.ul, '$1');
      if (all) return bare;
      if (!bare.trim() && lines.length > 1) return bare;
      n++; return (kind === 'ol' ? n + '. ' : '• ') + bare.replace(/^\s+/, '');
    }).join('\n');
    var nv = v.slice(0, s) + out + v.slice(e), caret = s + out.length;
    return { value: nv, start: lines.length > 1 ? s : caret, end: caret };
  }
  /** Xuống dòng trong danh sách (Shift+Enter, hoặc Enter trên điện thoại): tự thêm "2. " / "• "; dòng mục trống → thoát danh sách. null = không phải danh sách */
  function continueList(v, caret) {
    var s = v.lastIndexOf('\n', caret - 1) + 1, line = v.slice(s, caret), m;
    if ((m = /^(\s*)(\d{1,3})([.)]) (.*)$/.exec(line))) {
      if (!m[4].trim() && v.slice(caret).split('\n')[0].trim() === '') return { value: v.slice(0, s) + v.slice(caret), caret: s, exit: true };
      var ins = '\n' + m[1] + (Number(m[2]) + 1) + m[3] + ' ';
      return { value: v.slice(0, caret) + ins + v.slice(caret), caret: caret + ins.length };
    }
    if ((m = /^(\s*)([-*•]) (.*)$/.exec(line))) {
      if (!m[3].trim() && v.slice(caret).split('\n')[0].trim() === '') return { value: v.slice(0, s) + v.slice(caret), caret: s, exit: true };
      var ins2 = '\n' + m[1] + '• ';
      return { value: v.slice(0, caret) + ins2 + v.slice(caret), caret: caret + ins2.length };
    }
    return null;
  }
  /** Gõ "- " hoặc "* " ở đầu dòng → đổi thành "• " (con trỏ đứng ngay sau) */
  function autoBullet(v, caret) {
    var s = v.lastIndexOf('\n', caret - 1) + 1, line = v.slice(s, caret);
    if (/^\s*[-*] $/.test(line)) { var nl = line.replace(/[-*] $/, '• '); return { value: v.slice(0, s) + nl + v.slice(caret), caret: s + nl.length }; }
    return null;
  }
  var api = { esc: esc, inline: inline, blocks: blocks, render: render, strip: strip, wrap: wrap, toggleList: toggleList, continueList: continueList, autoBullet: autoBullet };
  root.GokuChatFormat = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
