# Goku CRM V5.16 – Project Manager: giao diện mới · Ưu tiên · AI phân tích tiến độ & nhắc feedback · Xuất Excel / XML · Bộ đếm ngày

> V5.16 cập nhật **2 modul** lên 5.16.0: **Dự án** (Project Manager) và **Trợ lý AI**. Lõi giữ nguyên.
> Cấu hình (Google Drive, Zalo OA, AI, Lark, VAPID), `.env`, `data/` và tài khoản giữ nguyên. Dữ liệu Project Manager hiện có được giữ; CRM tự thêm cột mới khi khởi động.

## Cách cài (VPS, đang chạy V5.15)
```bash
cd /www/wwwroot/goku-crm
for m in projects assistant; do bash deploy/update-module.sh /root/goku-module-$m-5.16.0.zip; done
npm run module:sync
```
- `update-module.sh` tự khởi động lại máy chủ.
- Mọi người tải lại trang (Ctrl+F5).

Đã thử:
- 155/155 bài kiểm thử đạt, có thêm bộ `pmx-v516`.
- Cài 2 gói lên bản V5.15 sạch: trùng khớp bản phát triển.
- Thử giao diện bằng trình duyệt ở 1440 px và 390 px, vai trò PM và người làm, giao diện Sáng và Tối: không lỗi.
- Tệp Excel xuất ra mở được, đủ 3 trang tính.

## 1. Giao diện theo Goku PM gốc
- Nền trắng, nút chính màu đen, hàng dự án / module nền xám, trạng thái là **chấm màu** (xám = chưa bắt đầu, cam = đang làm, xanh = hoàn thành).
- **Danh sách dự án:** Dự án | Module | Status | PM | Nhân sự | Ưu tiên | Tiến độ | Số ngày | Start | End | Deadline. Tiêu đề hiện "n/N dự án" theo bộ lọc.
- **Trong dự án:** # | Hạng mục bàn giao | Thành viên | Input | Feedback | Status | Ưu tiên | Tiến độ | Số ngày | Start | End | Deadline | Latest | các cột milestone.
  - Module đánh số 1, 2…; hạng mục 1.1, 1.2…
  - Nút **＋ đen** ở mỗi hạng mục để thêm node tiến độ; nút ＋ viền đứt ở ô Input / Feedback.
  - Menu **⋯** cho module và hạng mục; hàng cuối **＋ Module / Hạng mục**.
  - Thanh công cụ: View (Milestone / Timeline) · Hiển thị (Tất cả / Của tôi) · Status dạng ô tích · tìm kiếm · Thu gọn tất cả · Cài milestone.
- Cửa sổ node: tên milestone + loại node ở trên, ảnh lớn, nội dung, người tạo và giờ, các nút Lịch sử sửa / Sửa / Xoá.

## 2. Tìm dự án theo tên
- Ô tìm kiếm ngay cạnh tiêu đề "Dự án". Tìm theo tên dự án, khách hàng, tên module; không phân biệt dấu.

## 3. Lọc theo tên PM
- Ô **PM** gõ được: gõ một phần tên là lọc, hoặc chọn từ danh sách gợi ý. Tính cả PM dự án và PM module.

## 4. Mức độ ưu tiên
- 4 mức: **Khẩn · Cao · Bình thường · Thấp**, đặt cho dự án và cho từng hạng mục.
- PM bấm vào nhãn ưu tiên để đổi ngay; cũng có trong hộp tạo / sửa dự án, hạng mục.
- Module tự hiện mức cao nhất của các hạng mục chưa xong.
- Danh sách dự án có lọc "Khẩn + Cao" và sắp xếp "Ưu tiên cao trước".
- Chỉ PM trở lên đổi được (máy chủ kiểm tra).

## 5. Trợ lý AI đọc & phân tích tiến độ
- **Hỏi Trợ lý AI** (robot góc phải), ví dụ: "Phân tích tiến độ từng job", "Dự án nào đang trễ?", "Tiến độ dự án ABC". Trợ lý trả lời theo từng dự án → module → hạng mục:
  - % tiến độ, trạng thái, deadline, trễ / có nguy cơ trễ, mức ưu tiên;
  - hạng mục **đứng yên ≥ 5 ngày** và ai đang làm;
  - **feedback chưa xử lý**.
- Nút **🤖 Phân tích tiến độ** trong Project Manager cho cùng bản phân tích (toàn bộ, hoặc riêng dự án đang mở), có nút sao chép.
- Trợ lý chỉ đọc những dự án **người hỏi được xem**.
- Chưa cấu hình khoá AI vẫn dùng được: CRM trả bản tổng hợp sẵn. Có khoá AI thì Trợ lý diễn giải và trả lời câu hỏi tự do hơn.

## 6. Feedback → AI báo người làm, nhắc đến khi xong
- Khi thêm **Feedback** vào hạng mục, CRM tạo một **việc cần làm** "Xử lý feedback …" cho **thành viên hạng mục đó**, hạn 17:00 ngày hôm sau, kèm thông báo "Việc mới".
  - Hạng mục chưa có thành viên: giao PM module, rồi PM dự án.
  - Không giao cho chính người gửi feedback.
- Việc nằm trong "Việc cần làm" nên robot nhắc hằng ngày như mọi việc khác.
- **Robot thôi nhắc khi:**
  - người làm thêm **node tiến độ mới** cho hạng mục đó (feedback tự chuyển "Đã xử lý"), hoặc
  - người làm / người gửi feedback / PM mở feedback và bấm **✓ Đã xử lý**.
- Bấm **↺ Mở lại** thì việc mở lại và robot nhắc tiếp. Xoá feedback thì việc tự đóng.
- Feedback chưa xử lý được viền cam trong bảng và có số đếm 💬 ở hạng mục, module, dự án.

## 7. Xuất Excel / XML
- Nút **⇩ Xuất dữ liệu**: chọn Excel (.xlsx) hoặc XML, cho dự án đang mở hoặc tất cả dự án mình xem được.
- Excel có 3 trang tính: **Dự án · Hạng mục · Node** (dòng tiêu đề cố định, có bộ lọc).
- Chỉ xuất dữ liệu người xuất được xem; mỗi lần xuất ghi vào nhật ký hệ thống. Ảnh xem trước không nằm trong tệp (có đường dẫn file gốc).

## 8. Thanh cuộn ngang cố định
- Thanh cuộn ngang lớn nằm cố định ở đáy bảng, luôn hiện khi bảng rộng hơn màn hình — kéo bằng chuột được ở cả danh sách, Milestone view và Timeline view.

## 9. Bộ đếm số ngày
- **Dự án và module:** số ngày từ khi tạo.
- **Hạng mục:** tên milestone đang đứng + số ngày đã ở milestone đó (chưa có node thì tính từ ngày tạo hạng mục).
- Tô **vàng** khi ≥ 5 ngày chưa có cập nhật tiến độ, **đỏ** khi ≥ 10 ngày. Dự án đứng yên có thêm dòng "đứng yên N ngày".
- Ngưỡng 5 ngày của bản phân tích đổi được bằng `PMX_STALE_DAYS` trong `.env` (màu trên bảng vẫn theo 5 / 10 ngày).

## Tệp thay đổi
- **Mới:**
  - `server/pmx-v516.js`
  - `test/pmx-v516.test.js`
- **Sửa:**
  - `server/pmx.js`
  - `server/pm-v51.js`
  - `server/assistant-v53.js`
  - `server/assistant-v55.js`
  - `public/assets/js/v513/pmx.js`
  - `public/assets/css/v513-pmx.css`
  - `modules/registry.json`
  - `public/index.html`
  - `public/assets/js/manifest.json`
