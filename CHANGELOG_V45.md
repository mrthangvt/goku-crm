# Goku CRM V4.5 – Nguồn quét theo danh sách

## 1. Thẻ mới "📌 Nguồn quét"
Vị trí: Phòng Marketing → AI Tìm khách hàng → 📌 Nguồn quét.
- **Thêm nguồn:** dán danh sách, mỗi dòng 1 nguồn theo mẫu `link | tên | mục đích | khu vực`. Chỉ bắt buộc có link.
  - Có thể chọn tệp .txt / .csv thay cho dán tay.
  - Tệp "⬇ Xuất CSV" nhập lại được ngay, không cần sửa.
- **Tự nhận diện:** nhóm Facebook, fanpage, TikTok, YouTube, LinkedIn, Zalo, Instagram, diễn đàn, RSS, website.
- **Tự chuẩn hoá link:** `m.facebook.com/groups/abc/?ref=share` và `facebook.com/groups/abc/posts/123` đều thành cùng một nhóm `facebook.com/groups/abc`.
- **Gộp trùng:**
  - Dòng trùng trong cùng lần nhập bị bỏ qua và có ghi lý do.
  - Nhập lại một nguồn đã có thì giữ tên đang dùng, chỉ bổ sung thông tin còn trống.
- **Mỗi nguồn có:** mục đích (Nhu cầu khách hàng / Dự án – CĐT / Cả hai), nhóm dự án, khu vực, ghi chú, bật/tắt, "Quét mỗi sáng".
- **Bảng nguồn:** lọc theo nền tảng, tìm kiếm, chọn nhiều để quét / bật quét mỗi sáng / xoá.
  - Mỗi dòng hiện kết quả lần quét gần nhất (tìm thấy / mới), tổng kết quả, lỗi nếu có.

## 2. Quét ngay → "📌 Theo danh sách nguồn"
- Chọn nguồn trong danh sách (tối đa 40 nguồn mỗi lần) và chọn tìm gì:
  - theo mục đích từng nguồn;
  - chỉ nhu cầu khách hàng;
  - chỉ dự án;
  - cả hai.
- **AI chỉ quét đúng các nguồn đã chọn**, không quét cả nền tảng. Có hai cách quét:
  - **Tải trực tiếp** (website, diễn đàn, trang tin, RSS công khai):
    - Máy chủ tải trang, AI đọc nội dung và lấy link bài từ chính trang đó.
    - Rẻ (≈ $0,01 / nguồn), không tốn lượt tìm web.
  - **AI tìm trong nguồn** (Facebook, TikTok, LinkedIn… – các trang cần đăng nhập, không được tự tải):
    - AI tìm qua chỉ mục công khai, bị khoá theo tên miền của nguồn (`allowed_domains` với Claude, `filters.allowed_domains` với OpenAI).
    - Máy chủ chỉ giữ bài có link nằm đúng trong nhóm / trang đó; bài ở nhóm khác hoặc trang khác bị loại.
    - Mỗi lượt gom 5 nguồn để tiết kiệm.
  - Trang tải trực tiếp bị lỗi (yêu cầu đăng nhập, chặn…) tự chuyển sang "AI tìm trong nguồn" và ghi lý do ở cột Quét gần nhất.
- Kết quả có gắn nhãn **📌 tên nguồn** ở thẻ Nhu cầu khách hàng. Dự án lưu kèm link bài và link nguồn.
- Nguồn bật **Quét mỗi sáng** được quét trong lịch 06:30 (2 ngày gần nhất).

## 3. Quyền
- Xem danh sách nguồn: quyền Xem.
- Thêm / sửa / quét: quyền Vận hành.
- Xoá: người đã thêm nguồn đó, hoặc Trưởng phòng / Admin.

## 4. Giới hạn cần biết
- **Nhóm Facebook kín / riêng tư:** không có kết quả. Meta không cho máy chủ đăng nhập để đọc nhóm, AI chỉ thấy bài công khai đã được công cụ tìm kiếm lập chỉ mục.
- **Nhóm công khai:** thường chỉ thấy một phần bài.

## 5. Sửa lỗi
- Trình duyệt có thể bị treo khi máy chủ từ chối một thay đổi, hoặc khi tài khoản đang ở chế độ chỉ xem (máy chủ mới chưa khởi tạo). Lý do: đồng bộ lặp pull ↔ push vô hạn. Đã sửa trong `v32/sync.js`.

## Kiểm thử
- `npm test` chạy 35 bài và đều đạt. Bài mới `test/hunter-v45.test.js` kiểm tra:
  - nhập / gộp / chuẩn hoá link;
  - quyền;
  - diễn đàn tải trực tiếp;
  - nhóm Facebook bị giới hạn tên miền, loại bài ngoài nhóm;
  - trang cần đăng nhập tự chuyển cách quét;
  - Claude và OpenAI đều nhận bộ lọc tên miền;
  - xuất CSV rồi nhập lại;
  - quét mỗi sáng;
  - xoá hàng loạt.

## Triển khai
Làm như V4.4, thư mục mới `/www/goku-crm-v45`. CSDL tự tạo bảng `hunt_sources` khi khởi động.
