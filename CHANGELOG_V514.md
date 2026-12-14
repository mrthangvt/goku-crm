# Goku CRM V5.14 – Trò chuyện nền trắng · Menu kéo độ rộng · Giao diện Sáng / Tối

> V5.14 cập nhật **2 modul** lên 5.14.0: **Trò chuyện** và **Quản trị**. Lõi giữ nguyên (V5.11), modul Dự án giữ 5.13.0.
> Cấu hình, `.env`, `data/` và tài khoản giữ nguyên.

## Cách cài (VPS, đang chạy V5.13)
```bash
cd /www/wwwroot/goku-crm
for m in chat admin; do bash deploy/update-module.sh /root/goku-module-$m-5.14.0.zip; done
npm run module:sync
```
Sau khi cài, mọi người tải lại trang (Ctrl+F5) là thấy giao diện mới.

Đã thử:
- 145/145 bài kiểm thử đạt, có thêm bộ kiểm thử cho giao diện Tối.
- Cài 2 gói lên bản V5.13 sạch: trùng khớp bản phát triển.
- Kiểm tra giao diện ở 1440 px và 390 px: không lỗi, không tràn ngang.
- Bản offline cũng có giao diện Tối và kéo được menu.

## 1. Trò chuyện
- **Chữ tin nhắn về font thường.**
  - Nguyên nhân chữ trông như bôi đậm: lớp `c49-on` được dùng cho 2 việc khác nhau – chữ "đang online" (màu xanh, đậm) và lớp đánh dấu trang Trò chuyện đang mở trên `<body>`.
  - Vì vậy cả trang Trò chuyện bị đậm 700.
  - Đã tách riêng: nội dung tin nhắn, tên và giờ về đúng độ đậm thiết kế.
- **Khung chat nền trắng:**
  - bỏ nền tím nhạt có hoa văn;
  - tin nhắn của người khác là bong bóng xám rất nhạt để dễ phân biệt;
  - tin của mình giữ màu tím.

## 2. Menu trái kéo được độ rộng
- Rê chuột vào **mép phải của menu** (hiện vạch xanh) rồi kéo sang trái / phải, từ 72 px đến 380 px.
- Kéo hẹp hơn 150 px thì menu tự **thu về chỉ còn biểu tượng**:
  - rê chuột lên biểu tượng để xem tên mục;
  - số đếm (tin chưa đọc, cơ hội…) hiện ở góc biểu tượng.
- **Nháy đúp** mép menu để thu gọn ↔ mở lại.
- Có thể dùng phím ← / → khi mép menu đang được chọn.
- Mỗi trình duyệt nhớ độ rộng riêng.
- Áp dụng trên màn hình máy tính (≥ 1181 px). Máy tính bảng vẫn chỉ biểu tượng, điện thoại vẫn menu trượt như cũ.

## 3. Giao diện Sáng / Tối
- Nút mới trên thanh trên cùng, cạnh chuông thông báo (☀ / ☾), có 3 lựa chọn: **Sáng** (mặc định), **Tối**, **Theo hệ thống** (tự đổi theo cài đặt Windows / macOS / điện thoại).
- Mỗi trình duyệt nhớ lựa chọn riêng. Mở nhiều thẻ CRM thì đổi ở một thẻ, các thẻ khác đổi theo.
- **Cách làm:**
  - Giao diện Tối được dựng tự động từ chính các tệp CSS của CRM:
    - nền sáng → tối;
    - chữ tối → sáng;
    - viền nhạt → viền tối vừa đủ thấy;
    - màu thương hiệu (nút xanh, tím, nhãn trạng thái) giữ nguyên.
  - Màu viết thẳng trong HTML (ảnh đại diện chữ, nhãn, biểu đồ SVG) được đổi theo cùng quy tắc.
  - Vì vậy mọi trang hiện có (Tổng quan, Cơ hội, Hợp đồng, Dự án / Project Manager, Lịch, Cấu hình, Trò chuyện…) và các modul cập nhật sau này đều tự có giao diện Tối, không cần viết CSS riêng.
- Logo, ảnh và video không bị đổi màu (ảnh chỉ dịu đi một chút).
- Khi in trang (Ctrl+P) vẫn in nền trắng; tệp xuất Excel / PDF không bị ảnh hưởng.

## Tệp thay đổi
- **Mới:**
  - `public/assets/js/v514/theme.js`
  - `public/assets/js/v514/shell.js`
  - `public/assets/css/v514-shell.css`
  - `test/theme-v514.test.js`
- **Sửa:**
  - `public/assets/css/v49-chat.css`
  - `modules/registry.json`
  - `public/index.html`
  - `public/assets/js/manifest.json`
  - `test/modules-v54.test.js` (không phụ thuộc số phiên bản modul Trò chuyện)
