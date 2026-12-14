# Goku CRM V4.0 – Nhật ký thay đổi (phát triển từ V3.9)

## 1. Phân quyền dữ liệu chi tiết (Cấu hình → 🛡 Phân quyền dữ liệu)
Bảng phân quyền V3.7 vẫn còn ở V3.9, nhưng nằm ở giữa một trang Cấu hình rất dài nên khó tìm. V4.0 làm lại như sau:

- **Trang Cấu hình của Admin chia 5 thẻ:**
  1. Tài khoản & nhân sự
  2. **Phân quyền dữ liệu**
  3. Ứng dụng & thông báo
  4. Tích hợp & AI
  5. Hệ thống
- **Theo vai trò:**
  - Mỗi phân hệ có 7 mức: Không xem / Của mình / Cả phòng / Toàn bộ, ba mức sau mỗi mức có thêm bản **"· chỉ xem"**. "Chỉ xem" nghĩa là thấy dữ liệu nhưng không được thêm, sửa, xoá.
  - Thêm cột **Sửa / xoá Lead người khác giao** (cần duyệt hoặc tự sửa).
  - Thêm cột **Việc cần làm dạng nhắc việc**.
- **Theo từng nhân viên (mới):**
  - Đặt riêng cho từng người, từng phân hệ. Phân quyền riêng **ưu tiên hơn** vai trò. Để "Theo vai trò" thì không áp dụng ngoại lệ.
  - Mỗi ô ghi rõ mức đang được hưởng theo vai trò.
  - Có ô tìm nhân viên, lọc theo vai trò; dòng có phân quyền riêng được tô vàng; nút ↺ bỏ phân quyền riêng.
  - Danh sách tài khoản hiện nhãn "+ Riêng" cho những người này.
- **Máy chủ thực thi:**
  - Lọc dữ liệu trước khi gửi xuống trình duyệt.
  - Chặn thêm, sửa, xoá ở phân hệ "chỉ xem", kể cả khi gửi trực tiếp qua API.
  - Không gửi phân quyền riêng của người này cho người khác.
- **Phía nhân viên:**
  - Trang nào chỉ được xem thì có nhãn **👁 Chỉ xem**.
  - "Tài khoản của tôi" hiện rõ phạm vi của từng phân hệ.

## 2. Trung tâm thông báo
- **Chuông trên thanh trên cùng:**
  - Có số thông báo chưa đọc. Bấm vào mở bảng xem nhanh 8 thông báo mới nhất.
  - Bảng xem nhanh cảnh báo việc quá hạn, yêu cầu chờ duyệt.
  - Có nút "Đã đọc tất cả".
- **Trang Thông báo:**
  - **Cần xử lý ngay:** việc quá hạn, việc hôm nay, Lead mới chưa liên hệ, yêu cầu chờ duyệt (kèm nút Duyệt / Từ chối), phiếu thu chờ xác nhận (Kế toán).
  - **Lịch sử thông báo:** chia nhóm Hôm nay / Hôm qua / Trước đó, lọc theo Chưa đọc / Lead / Công việc / Duyệt / Cơ hội / Phiếu thu, có xem thêm.
  - Bấm một thông báo thì mở đúng Lead, cơ hội, task dự án hoặc phiếu thu.
- **Nguồn thông báo:**
  - Cùng nguồn với Goku Bell, nhưng mọi tài khoản đều nhận trong CRM, không cần bật thông báo trên điện thoại.
  - Thông báo đẩy ra điện thoại chỉ là bản sao.
  - Cùng một Lead hay việc còn chưa đọc thì gộp lại, không tạo trùng.
  - Thông báo tự xoá sau 90 ngày.
- **Số chưa đọc:**
  - Đồng bộ 10 giây/lần cùng dữ liệu CRM.
  - Hiện trên biểu tượng ứng dụng đã cài (nếu thiết bị hỗ trợ).

## 3. "Việc cần làm" cho Nhân viên Sales
- **Trang tóm tắt "Việc cần làm của tôi":**
  - 4 ô số: Quá hạn, Hôm nay, 7 ngày tới, Lead mới cần liên hệ.
  - Danh sách việc theo nhóm Quá hạn → Hôm nay → Sắp tới → Chưa đặt hạn.
  - Tích tròn để đánh dấu xong; mỗi việc có nút mở Lead hoặc cơ hội liên quan.
  - Bấm vào việc để xem ghi chú và việc con.
  - Có thêm "Lead mới cần liên hệ" và "Đã xong 7 ngày qua" (mở lại được).
- **Đã bỏ khỏi trang này:** tạo việc, chỉ định người, danh sách tác vụ, bộ lọc nâng cao.
- **Quản lý vẫn dùng bảng công việc đầy đủ:** Trưởng phòng, Sales Director, Admin…
- **Admin chọn vai trò dùng dạng nhắc việc** ở bảng Phân quyền. Mặc định là Nhân viên Sales.

## 4. Kỹ thuật
- **Bảng CSDL mới:** `notifications`.
- **API mới:**
  - `GET /api/notifications`
  - `GET /api/notifications/count`
  - `POST /api/notifications/read`
  - `POST /api/notifications/clear`
- **`dataScopes` có thêm:**
  - `readonly` (theo vai trò);
  - `users[id]` (mức theo phân hệ, `readonly`, `editPolicy`);
  - `simpleTasks`.
- **Kiểm thử:** thêm `test/v40.test.js`; tổng 31/31 bài đạt. Đã chạy thử trên trình duyệt với 13 vai trò.
