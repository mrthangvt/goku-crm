# Goku CRM V4.3 – AI Tìm khách hàng & Bảng tin dự án (làm lại từ bản vá V4.2)

## 1. Rà soát bản V4.2 (AI Lead Hunter offline)
Các vấn đề phát hiện trong bản V4.2, đã xử lý ở V4.3:

| Vấn đề ở V4.2 | V4.3 |
|---|---|
| Chỉ chạy trên trình duyệt, không quét Internet, chỉ có 8 tín hiệu mẫu hư cấu | Máy chủ quét thật: báo điện tử (RSS) + Claude web search + OpenAI web search |
| Phân quyền chỉ ở giao diện, lưu chung một khoá `v42Hunter`, ai cũng tải được toàn bộ dữ liệu | Quyền kiểm tra tại máy chủ cho mọi API; dữ liệu lưu bảng riêng trong CSDL |
| Không có lịch tự động | Tự quét mỗi sáng (mặc định 06:30) và tạo bảng tin |
| Chuyển Lead không chống trùng ở máy chủ | Chuyển Lead một lần, gọi lại không tạo trùng; Lead thuộc đúng nhân viên MKT nhận nhu cầu |
| Ô tìm kiếm dựng lại danh sách thủ công, dễ lỗi | Tìm và lọc do máy chủ xử lý |
| Tab AI chen vào vị trí thứ 2, phá thứ tự đã thống nhất | Đặt sau tab Mục tiêu |

## 2. AI Tìm khách hàng (Phòng Marketing)
1. **📰 Bảng tin dự án**
   - Dự án mới trong ngày / 7 ngày / 30 ngày; dải lịch 14 ngày kèm số dự án từng ngày.
   - Phần tóm tắt do AI viết; số chủ đầu tư mới, tin báo, nhu cầu khách.
   - Thẻ dự án gồm: chủ đầu tư, địa điểm, loại hình, giai đoạn, cơ hội cho Goku, link nguồn.
   - Nút trên thẻ: **Tạo Lead chủ đầu tư**, Theo dõi, Bỏ qua.
   - Danh sách tin báo liên quan; xuất CSV.
2. **🏗 Dự án & chủ đầu tư**
   - Danh sách tổng hợp, tự gộp khi trùng tên.
   - Chủ đầu tư có website, fanpage, hotline / email công khai, số dự án, link nguồn.
3. **🎯 Nhu cầu khách hàng**
   - Bài đăng công khai trên Facebook (trang, nhóm công khai), diễn đàn, MXH, của người đang tìm đơn vị chụp ảnh, quay phim, flycam, Tour 360, 3D…
   - **Có link bài đăng và link trang cá nhân người đăng.** Số điện thoại / email chỉ ghi khi chính người đăng ghi công khai trong bài.
   - Điểm 0–100 theo 5 tiêu chí.
   - Quy trình: Nhận xử lý → Gửi duyệt (ghi kênh tiếp cận) → Duyệt → Chuyển Lead.
   - Nhân viên chỉ thấy kho chung chưa ai nhận và phần mình đã nhận.
4. **⚡ Quét ngay**
   - Bốn loại quét: Dự án mới, Chủ đầu tư, Nhu cầu khách hàng, Báo điện tử.
   - Chọn AI (Claude / OpenAI / Cả hai), khu vực, loại hình / dịch vụ, số ngày, yêu cầu thêm.
   - Quét chạy nền, có lịch sử và chi phí từng lần.
5. **⚙ Nguồn, lịch & quyền** (Admin)
   - Khoá OpenAI, lịch quét, AI mặc định.
   - Danh sách RSS có nút "Kiểm tra".
   - Từ khoá, khu vực, loại hình, dịch vụ.
   - Quyền từng nhân viên: Bảng tin / Xem / Vận hành / Duyệt.
   - Hướng dẫn tích hợp API.

**Bảng tin dự án** còn có menu riêng bên trái cho Sales & Marketing. Mỗi sáng hệ thống gửi thông báo Goku Bell "Bảng tin dự án".

## 3. Quyền mặc định

| Vai trò | Bảng tin | Nhu cầu khách | Quét | Duyệt / chuyển Lead |
|---|---|---|---|---|
| Admin | ✓ | ✓ | ✓ | ✓ |
| Trưởng phòng MKT | ✓ | ✓ | ✓ | ✓ |
| Nhân viên MKT | ✓ | ✓ | ✓ | – |
| Sales Director | ✓ | ✓ | – | – |
| Trưởng phòng KD, Sales, Trưởng phòng Account | ✓ | – | – | – |

Admin chỉnh riêng cho từng người.

## 4. Kỹ thuật
- **Bảng CSDL mới:** `hunt_projects`, `hunt_developers`, `hunt_signals`, `hunt_news`, `hunt_runs`, `hunt_digest`.
- **Mã nguồn:** `server/hunter.js`, `public/assets/js/v43/hunter.js`.
- **Claude:** công cụ `web_search_20250305` (đổi được trong cấu hình); tự xử lý `pause_turn`.
- **OpenAI:** Responses API, công cụ `web_search`.
- **Chi phí:** token và lượt tìm ghi vào `ai_usage`, dùng chung hạn mức "USD/tháng" của AI.
- **Kiểm thử:** thêm `test/hunter-v43.test.js` (dùng máy chủ giả lập Claude / OpenAI / RSS); tổng 33/33 bài đạt.
