# Goku CRM V3.9 – Nhật ký thay đổi (phát triển từ V3.8)

## 1. Ứng dụng cài đặt (PWA)
- **Bộ nhận diện Goku:**
  - Biểu tượng ứng dụng vẽ lại dạng vector từ logo Goku: chuẩn Android (192/512, có bản *maskable* cho biểu tượng tròn hoặc bo góc) và iOS (`apple-touch-icon` 180px).
  - Favicon 16/32/48 và `.ico`; biểu tượng nhỏ trên thanh thông báo Android (badge).
  - 16 màn hình mở cho các dòng iPhone và iPad: nền trắng, logo đầy đủ "GOKU – More Than Words".
  - Logo Goku thay chữ "G" ở màn hình đăng nhập, màn hình tải và thanh bên.
- **Manifest:**
  - Tên "Goku CRM", mở toàn màn hình (standalone).
  - Lối tắt khi nhấn giữ biểu tượng: Lead, Việc cần làm, Dự án.
  - Chrome kiểm tra: không có lỗi cài đặt.
- **Hướng dẫn cài theo hệ điều hành** (iPhone/iPad, Android, máy tính):
  - Tự nhận biết máy đang dùng.
  - Android, Chrome và Edge có nút **Cài đặt ngay**.
  - iPhone/iPad có hướng dẫn bước "Thêm vào MH chính" và cảnh báo khi iOS dưới 16.4.
  - Mở từ liên kết ở màn hình đăng nhập, hoặc từ Cấu hình → Ứng dụng & bảo mật.

## 2. Goku Bell – thông báo đẩy theo quyền và phòng ban
- Dùng Web Push chuẩn VAPID, không cần Firebase. Khoá được tự sinh và mã hoá trong CSDL.
- **Sự kiện gửi thông báo:**

  | Sự kiện | Ai nhận |
  |---|---|
  | **Lead mới từ Marketing hoặc hệ thống** | Trưởng phòng, quản lý thấy được Lead đó (theo Phân quyền dữ liệu: cả phòng hoặc toàn bộ) |
  | **Lead được giao cho tôi** | Sales được giao, kể cả khi giao lại |
  | **Việc / task dự án giao cho tôi** | Người được giao, hoặc cả vai trò khi việc giao chung cho vai trò |
  | **Yêu cầu chờ duyệt / kết quả duyệt** | Người duyệt; người gửi nhận kết quả |
  | **Cơ hội chốt** | Theo danh sách vai trò Admin bật |
  | **Phiếu thu chờ xác nhận** | Kế toán, Admin |

- **Hai lớp lọc:**
  1. **Admin bật/tắt theo vai trò:** Cấu hình → Ứng dụng & bảo mật → bảng "Thông báo đẩy theo vai trò".
  2. **Người nhận phải được xem bản ghi:** Sales khác phòng không nhận Lead của phòng khác.
- Mỗi nhân viên tự tắt/bật từng loại thông báo, dùng **Gửi thử**, xem số thiết bị đang nhận.
- **Nút "Cho phép thông báo":**
  - Có trong Cấu hình → Ứng dụng & bảo mật.
  - Có thanh gợi ý sau khi đăng nhập.
  - Trên iPhone chưa cài app, thanh gợi ý hướng dẫn cài ra màn hình chính trước.
- **Nội dung ngắn:** tên Lead hoặc việc, nguồn, người được giao. Không có số tiền, số điện thoại hay báo giá.
- Bấm vào thông báo mở đúng trang (Lead, Việc, Dự án…).

## 3. Bộ nhớ đệm an toàn
- Service worker chỉ lưu **tệp giao diện**: JS, CSS, biểu tượng.
- **Không bao giờ lưu:**
  - `/api/*` (khách hàng, báo giá, hợp đồng, phiếu thu…);
  - `/assets/data/*` (Ratecard, mẫu báo giá);
  - phản hồi lỗi hoặc chưa đăng nhập.
- **Dữ liệu nghiệp vụ không còn ghi xuống bộ nhớ trình duyệt:**
  - Trước V3.9, bản sao toàn bộ dữ liệu nằm trong `localStorage`.
  - Nay dữ liệu chỉ nằm trong bộ nhớ của phiên làm việc.
  - Khi mở V3.9 lần đầu, các bản sao cũ được tự xoá.
- **Tuỳ chọn cá nhân** (bộ lọc, bảng chỉ số, bản nháp báo giá…) chuyển lên máy chủ, theo tài khoản. Tuỳ chọn cũ trên máy được chuyển lên một lần rồi xoá.
- **Mất mạng:** hiện trang "Không có kết nối", không có dữ liệu.

## 4. Cập nhật phiên bản
- Phiên bản service worker lấy từ `package.json`, nên mỗi bản phát hành mới tự sinh bộ nhớ đệm mới và xoá bộ cũ.
- **Cách nhận biết bản mới:**
  - Mỗi 5 phút, và mỗi lần mở lại ứng dụng, CRM so phiên bản với máy chủ.
  - Có bản mới thì hiện thanh **"Có phiên bản Goku CRM mới · Cập nhật ngay"**.
- **Khi bấm Cập nhật:**
  - Dữ liệu đang soạn được gửi lên máy chủ trước.
  - Sau đó giao diện làm mới.
  - Không hỏi lặp lại cho cùng một bản.

## 5. Đăng xuất an toàn và thu hồi phiên
- **Đăng xuất trên thiết bị:**
  - huỷ đăng ký thông báo của thiết bị đó;
  - xoá bộ nhớ đệm và dữ liệu trình duyệt của CRM;
  - máy chủ gửi `Clear-Site-Data`.
- **Phiên đăng nhập của tôi:**
  - danh sách thiết bị, IP, lần hoạt động gần nhất;
  - đăng xuất từng thiết bị;
  - "Đăng xuất các thiết bị khác";
  - "Đăng xuất mọi thiết bị".
- **Admin, khi nhân viên nghỉ việc hoặc mất máy:**
  - Sửa tài khoản → **Thu hồi tất cả phiên & thông báo**: đăng xuất ngay trên mọi thiết bị.
  - **Tạm khoá** để chặn đăng nhập lại. Tạm khoá cũng tự thu hồi phiên và thông báo.

## 6. Kỹ thuật
- **Thư viện mới:** `web-push` 3.6.7 (cài bằng `npm ci`).
- **Bảng CSDL mới:** `push_subs`, `user_prefs`; cột `sessions.last_seen`. Tự tạo khi khởi động.
- **API mới:**
  - `/api/push/*`, `/api/prefs`;
  - `/api/auth/sessions`;
  - `/api/users/:id/sessions`, `/api/users/:id/revoke`.
- **Kiểm thử:**
  - Thêm `test/pwa-v39.test.js`; tổng cộng 30/30 kiểm thử đạt.
  - Đã chạy thử trên trình duyệt với 13 vai trò, cùng các luồng: cài đặt, bộ nhớ đệm, cập nhật 3.9.0 → 3.9.1 và đăng xuất.
