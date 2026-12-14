# Goku CRM V4.8.0

> Nâng cấp từ V4.7: **giữ nguyên mọi cấu hình đang chạy** (Zalo OA đã kết nối, khoá AI, Lark, thông báo đẩy, phân quyền). Không đổi cấu trúc dữ liệu.

## 1. Trợ lý AI: 2 robot chuyển động
- Thêm **Robot xanh** (mặc định) và **Robot trắng**, làm từ bộ ảnh Goku cung cấp. Mỗi robot có 3 trạng thái tự chuyển:
  - **Đang chờ:** nháy mắt tự nhiên và lơ lửng nhẹ.
  - **Có việc cần xử lý:** ăng-ten phát sóng, nhắc người dùng xem việc.
  - **Đang kéo robot đi chỗ khác:** robot bước đi.
- Admin chọn hình tại *Trung tâm quản trị / Cấu hình → Trợ lý Goku AI → Hình đại diện trợ lý*. Có 4 lựa chọn: Robot xanh, Robot trắng, Robot Goku (cũ), Mèo Goku.
- Thiết bị đã bật chế độ "giảm chuyển động" thì robot đứng yên.

## 2. Cập nhật giao diện: không còn tình trạng "nâng cấp xong vẫn thấy bản cũ"
- **Mã bản dựng tự động** = phiên bản + băm nội dung toàn bộ JS/CSS (ví dụ `4.8.0-d1b73bf2f3`). Chỉ cần sửa một file là mã đổi, mọi đường dẫn tài nguyên (`?v=…`) đổi theo. Không còn phải nhớ tăng số phiên bản ở 3 nơi như trước.
- **Lưu đệm:**
  - Trang chính không bao giờ được lưu đệm.
  - JS/CSS đúng mã bản dựng được lưu đệm 1 năm (tải nhanh).
  - JS/CSS sai hoặc thiếu mã luôn hỏi lại máy chủ.
- **Service worker:**
  - Bản mới kích hoạt ngay và xoá toàn bộ bộ đệm cũ.
  - Chỉ lấy JS/CSS từ bộ đệm khi đúng mã bản dựng; ngoài ra luôn lấy bản mới nhất từ máy chủ.
- **Tự cập nhật trên máy người dùng:**
  - Ứng dụng hỏi máy chủ mỗi 2 phút, khi mở lại tab và khi có mạng trở lại.
  - Có bản mới thì lưu dữ liệu đang soạn rồi tự tải lại.
  - Nếu người dùng đang gõ dở hoặc đang mở bảng nhập, hiện thanh "Cập nhật ngay" và tự áp dụng khi rảnh tay.
  - Tải lại 2 lần vẫn còn bản cũ (do proxy hay bộ đệm cứng đầu) thì tự chuyển qua `/reset`.
- **`/reset`:**
  - Trang xoá bộ đệm của trình duyệt cho tên miền CRM (header `Clear-Site-Data`), gỡ service worker cũ rồi tải bản mới.
  - Không xoá đăng nhập hay bản nháp.
  - Mọi người có thể bấm *Cấu hình → ↻ Làm mới ứng dụng*. Mục này cũng hiện phiên bản và bản dựng đang chạy.
- **Sửa lỗi màn đăng nhập:** CSS mới (V4.7) trước đây bị chặn khi chưa đăng nhập, nên thiếu giao diện tới khi tải lại trang. Nay CSS luôn được tải.

> **Lưu ý aaPanel / Nginx:** nếu site có khối `location ~ .*\.(js|css)?$ { expires 12h; }` (aaPanel hay tự thêm), hãy **xoá** khối này. Nó ghi đè chính sách lưu đệm của CRM.

## 3. Ẩn menu không được phân quyền
- Menu trái và thanh menu dưới trên điện thoại tự ẩn các mục tài khoản không được dùng. Trước đây các mục này vẫn hiện, bấm vào mới báo "chưa được cấp quyền".
- **Căn cứ để ẩn:**
  - Phạm vi dữ liệu "Không xem" của từng phân hệ: Lead, Cơ hội, Khách hàng, Liên hệ, Việc, Hợp đồng, Phiếu thu, Dự án, Zalo.
  - Quyền AI Báo giá, Phòng Marketing, Zalo OA, Trung tâm quản trị.
  - Email Lark (theo vai trò).
- **Ví dụ đã kiểm tra:**
  - Kế toán không còn thấy Lead Marketing, Zalo OA, AI Báo giá, Phòng Marketing, Email Lark, Trung tâm quản trị.
  - Nhân viên MKT không còn thấy Dự án, Hợp đồng, Phiếu thu.

## 4. Cơ hội → "Phân bổ giá trị và VAT theo dịch vụ"
- Các cột Dịch vụ / Giá trị trước VAT / Thuế suất / Tiền VAT thẳng hàng với tiêu đề.
- **Tiền VAT** nằm trong ô có khung, căn phải, chữ số đều.
- Nút xoá dòng là biểu tượng thùng rác gọn. Trước đây nút bị đổi nhầm thành "✕ Đóng" và tràn ra ngoài.
- Trên điện thoại mỗi dịch vụ là một thẻ, ô "Tiền VAT" có nhãn.

## Kiểm thử
- 54/54 bài kiểm thử đạt. Thêm `test/update-v48.test.js`:
  - mọi module giao diện đúng cú pháp và danh sách khớp manifest;
  - mã bản dựng được gắn vào trang và service worker;
  - header lưu đệm đúng; `/reset` hoạt động.
- Đã thử đầu-cuối: sửa 1 file CSS rồi khởi động lại máy chủ, trang đang mở tự tải lại và dùng bản mới.
- Kiểm tra giao diện 588 lượt (7 thiết bị × 21 màn hình × 4 vai trò): 0 lỗi nghiêm trọng, 0 vỡ bố cục.

## Cập nhật lên VPS
```bash
npm run backup
# chép mã mới đè lên (GIỮ NGUYÊN .env và thư mục data/)
npm install --omit=dev
pm2 restart goku-crm
```
Các lần nâng cấp sau chỉ cần chép mã rồi khởi động lại. Trình duyệt của nhân viên sẽ tự cập nhật trong vòng 2 phút.
