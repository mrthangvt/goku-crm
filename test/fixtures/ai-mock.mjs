// Máy chủ giả lập Claude (/v1/messages) và OpenAI (/v1/responses) + RSS cho kiểm thử V4.3 / V4.4
import http from 'node:http';
const port = Number(process.argv[2] || 4599);
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const projects = { projects: [
  { name: 'Khu đô thị Mẫu Thử Sông Xanh', developer: 'Công ty CP Địa ốc Mẫu Thử', developerWebsite: 'https://mauthu.example.vn', province: 'Đồng Nai', type: 'Khu đô thị', stage: 'Ra mắt', eventDate: today, summary: 'Ra mắt phân khu đầu tiên 120ha.', gokuFit: 'Cần phim ra mắt, flycam tiến độ', sources: [{ url: 'https://news.example.vn/kdt-song-xanh', title: 'Ra mắt KĐT Sông Xanh', site: 'news.example.vn', date: today }] },
  { name: 'Căn hộ Mẫu Thử Tower', developer: 'Tập đoàn Mẫu Thử Group', province: 'TP.HCM', type: 'Căn hộ', stage: 'Mở bán', summary: 'Mở bán 500 căn.', sources: [] },
  { name: 'Dự án không nguồn', developer: 'Ai đó', sources: [] }
] };
const devs = { developers: [{ name: 'Công ty CP Địa ốc Mẫu Thử', website: 'https://mauthu.example.vn', fanpage: 'https://facebook.com/mauthu', phone: '028 3999 8888', address: 'Q.1, TP.HCM', projects: [{ name: 'Khu đô thị Mẫu Thử Sông Xanh', province: 'Đồng Nai' }], sources: [{ url: 'https://mauthu.example.vn/gioi-thieu', title: 'Giới thiệu' }] }] };
const signals = { signals: [
  { kind: 'direct', title: 'Cần tìm ekip quay phim flycam cho dự án nhà phố', need: 'Quay phim + flycam tiến độ 6 tháng', service: 'Flycam', posterName: 'Nguyễn Văn Mẫu', posterProfileUrl: 'https://www.facebook.com/nguyenvanmau.demo', postUrl: 'https://www.facebook.com/groups/bdsdemo/posts/123', platform: 'facebook', phone: '0909 123 456', postedAt: today, quote: 'Mình cần ekip quay flycam dự án' },
  { kind: 'direct', title: 'Tìm photographer chụp khách sạn', posterName: 'Chị Demo', posterProfileUrl: 'https://www.facebook.com/chidemo', postUrl: 'https://www.facebook.com/groups/khachsan/posts/456', platform: 'facebook', phone: 'không có' },
  { kind: 'direct', title: 'Bài không có link nào' }
] };
const keyworks = { projects: [{ name: 'Cao tốc Mẫu Thử – Biên Hoà', category: 'trongdiem', developer: 'Ban QLDA Giao thông Mẫu Thử', contractor: 'Liên danh Xây dựng Mẫu Thử', capital: '18.000 tỷ đồng (đầu tư công)', province: 'Đồng Nai', type: 'Cao tốc', stage: 'Khởi công', summary: 'Khởi công gói thầu XL1.', gokuFit: 'Phim tiến độ định kỳ, flycam, phim khánh thành', sources: [{ url: 'https://baochinhphu.example.vn/cao-toc-mau-thu', title: 'Khởi công cao tốc', site: 'baochinhphu.example.vn' }] }] };
const industrial = { projects: [{ name: 'KCN Mẫu Thử Yên Phong 3', developer: 'Công ty Hạ tầng KCN Mẫu Thử', contractor: 'Tổng thầu Mẫu Thử E&C', capital: '250 triệu USD (FDI)', province: 'Bắc Ninh', type: 'Khu công nghiệp', stage: 'Phê duyệt', summary: 'Mở rộng giai đoạn 3, 300ha.', gokuFit: 'Phim xúc tiến đầu tư, flycam hạ tầng', sources: [{ url: 'https://vneconomy.example.vn/kcn-mau-thu', title: 'Phê duyệt KCN', site: 'vneconomy.example.vn' }] }] };
const forumHtml = `<html><head><title>Diễn đàn Mẫu</title><script>var x=1</script></head><body><nav>menu</nav><h1>Chuyên mục Cần thuê dịch vụ</h1>
<div class="thread"><a href="/threads/can-quay-flycam-du-an-nha-pho.101/">Cần thuê ekip quay flycam dự án nhà phố Thủ Đức</a> – đăng bởi <a href="/members/anh-binh.55/">Anh Bình</a> hôm nay. Liên hệ 0908 111 222.</div>
<div class="thread"><a href="/threads/chu-dau-tu-mau-ra-mat-the-garden.102/">Chủ đầu tư Mẫu Garden ra mắt dự án The Garden Long An</a> tin mới.</div>
${'<p>Nội dung diễn đàn mẫu để đủ độ dài trang. </p>'.repeat(12)}</body></html>`;
let lastTools = [];
const json = (res, o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
http.createServer((req, res) => {
  if (req.url.startsWith('/rss.xml')) { res.writeHead(200, { 'content-type': 'application/rss+xml' }); return res.end(`<?xml version="1.0"?><rss><channel><item><title><![CDATA[Chủ đầu tư Mẫu Thử ra mắt dự án căn hộ Riverside Demo]]></title><link>https://news.example.vn/riverside-demo</link><pubDate>${new Date().toUTCString()}</pubDate><description>Dự án 30 tầng tại Thủ Đức</description></item><item><title>Giá vàng hôm nay tăng mạnh</title><link>https://news.example.vn/gia-vang</link><pubDate>${new Date().toUTCString()}</pubDate></item><item><title>Thời tiết</title><link>https://news.example.vn/thoi-tiet</link></item></channel></rss>`); }
  if (req.url === '/last-tools') return json(res, lastTools);
  if (req.url.startsWith('/forum')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(forumHtml); }
  if (req.url.startsWith('/login')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<html><body>Vui lòng đăng nhập</body></html>'); }
  let b = ''; req.on('data', c => b += c); req.on('end', () => {
    const body = JSON.parse(b || '{}');
    const prompt = JSON.stringify(body.messages || body.input || '');
    const web = (body.tools || []).length > 0;
    let out = { summary: 'Hôm nay có dự án đáng chú ý.' };
    const lastTool = (body.tools || [])[0] || {};
    if (/CHỈ tìm trong/.test(prompt)) lastTools = body.tools || [];
    if (/--- NỘI DUNG ---/.test(prompt)) out = { signals: [{ sourceNo: 1, kind: 'direct', title: 'Cần thuê ekip quay flycam dự án nhà phố Thủ Đức', posterName: 'Anh Bình', posterProfileUrl: (prompt.match(/(http[^\s]+members\/anh-binh[^\s]*)/) || [])[1] || '', postUrl: (prompt.match(/(http[^\s]+threads\/can-quay[^\s]*)/) || [])[1] || '', phone: '0908 111 222' }], projects: /projects\\?":\[/.test(prompt) ? [{ sourceNo: 1, name: 'The Garden Long An', developer: 'Chủ đầu tư Mẫu Garden', province: 'Long An', sources: [{ url: (prompt.match(/(http[^\s]+threads\/chu-dau-tu[^\s]*)/) || [])[1] || '' }] }] : [] };
    else if (/CHỈ tìm trong/.test(prompt)) out = { domains: lastTool.allowed_domains || lastTool.filters?.allowed_domains, signals: [{ sourceNo: 1, kind: 'direct', title: 'Cần tìm đơn vị chụp ảnh căn hộ mẫu Quận 7', posterName: 'Chị Lan', posterProfileUrl: 'https://www.facebook.com/chilan.demo', postUrl: 'https://www.facebook.com/groups/bdsmiennam/posts/777', postedAt: today }, { sourceNo: 1, kind: 'direct', title: 'Bài ở nhóm khác', postUrl: 'https://www.facebook.com/groups/nhomkhac/posts/1' }, { sourceNo: 1, kind: 'direct', title: 'Bài ngoài Facebook', postUrl: 'https://example.com/x' }] };
    else if (/Trích xuất các DỰ ÁN/.test(prompt)) out = { projects: [{ name: 'Riverside Demo', developer: 'Công ty CP Địa ốc Mẫu Thử', province: 'TP.HCM', type: 'Căn hộ', stage: 'Ra mắt', articles: [1] }] };
    else if (/DỰ ÁN BẤT ĐỘNG SẢN MỚI/.test(prompt)) out = projects;
    else if (/CÔNG TRÌNH TRỌNG ĐIỂM/.test(prompt)) out = keyworks;
    else if (/Tìm các KHU CÔNG NGHIỆP/.test(prompt)) out = industrial;
    else if (/CHỦ ĐẦU TƯ/.test(prompt)) out = devs;
    else if (/BÀI ĐĂNG CÔNG KHAI/.test(prompt)) out = signals;
    const text = JSON.stringify(out);
    if (req.url === '/v1/messages') return json(res, { id: 'msg', model: body.model, stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 500, server_tool_use: { web_search_requests: web ? 2 : 0 } },
      content: [...(web ? [{ type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'x' } }, { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: 'https://cafef.vn/mau-thu-tower.chn', title: 'Mẫu Thử Tower mở bán 500 căn', page_age: today }] }] : []), { type: 'text', text }] });
    if (req.url === '/v1/responses') return json(res, { model: body.model, usage: { input_tokens: 800, output_tokens: 400 }, output: [...(web ? [{ type: 'web_search_call', status: 'completed' }] : []), { type: 'message', content: [{ type: 'output_text', text, annotations: [{ type: 'url_citation', url: 'https://cafef.vn/mau-thu-tower.chn', title: 'Mẫu Thử Tower' }] }] }] });
    res.writeHead(404); res.end('{}');
  });
}).listen(port, '127.0.0.1', () => console.log('mock ' + port));
