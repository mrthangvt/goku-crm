# Hướng dẫn ứng dụng Goku CRM (PWA) & Goku Bell – V3.9

## 1. Điều kiện bắt buộc: HTTPS
Chỉ khi CRM được mở qua **https://tên-miền** có chứng chỉ SSL, trình duyệt mới cho:
- cài ứng dụng;
- dùng service worker;
- nhận thông báo đẩy.

Mở bằng `http://150.95.115.180` thì CRM vẫn chạy bình thường, nhưng **không cài được và không có thông báo**.

**Cách bật HTTPS trên aaPanel:**
1. **Website → Add site:** tên miền, ví dụ `crm.goku.agency`, với bản ghi A trỏ về 150.95.115.180.
2. **SSL → Let's Encrypt → Apply**, rồi bật **Force HTTPS**.
3. **Reverse proxy** về `http://127.0.0.1:3000`, chuyển tiếp header `Host` và `X-Forwarded-Proto`.
4. Trong `.env` của CRM, đặt `PUBLIC_URL=https://crm.goku.agency`, rồi khởi động lại.
5. Nếu cấu hình Nginx của site có khối cache `location ~ .*\.(js|css)?$ { expires ... }`, hãy thêm khối dưới đây **trước** khối đó, để bản cập nhật đến người dùng ngay:
   ```nginx
   location = /sw.js { proxy_pass http://127.0.0.1:3000; add_header Cache-Control "no-cache"; }
   ```

## 2. Cài đặt trên từng thiết bị
Màn hình đăng nhập có liên kết **"📲 Cài Goku CRM lên điện thoại / máy tính"**. Hướng dẫn này cũng có trong Cấu hình → Ứng dụng & bảo mật.

| Thiết bị | Cách cài | Thông báo đẩy |
|---|---|---|
| **iPhone / iPad** | Safari → Chia sẻ ⬆︎ → **Thêm vào MH chính** → Thêm | iOS/iPadOS **16.4+**, và phải mở **từ biểu tượng** trên màn hình chính |
| **Android** | Chrome → nút **Cài đặt ngay**, hoặc menu ⋮ → **Cài đặt ứng dụng** | Có (Chrome, Samsung Internet, Edge) |
| **Windows / macOS** | Chrome/Edge → biểu tượng cài ở thanh địa chỉ. Safari macOS: Tệp → Thêm vào Dock | Có |

Sau khi cài, mở app → **Cấu hình → Ứng dụng & bảo mật → Cho phép thông báo**, rồi bấm **Gửi thử**.

## 3. Phân quyền thông báo (Admin)
Vào **Cấu hình → Ứng dụng & bảo mật → Thông báo đẩy theo vai trò** và tích sự kiện × vai trò, rồi bấm **Lưu**.
- Người nhận vẫn phải **được xem bản ghi** theo Phân quyền dữ liệu. Ví dụ, Trưởng phòng KD1 chỉ nhận Lead của phòng KD1.
- "Lead mới từ Marketing" gửi cho người có phạm vi Lead **Cả phòng / Toàn bộ**. Sales nhận "Lead được giao cho tôi".
- Mỗi nhân viên có thể tự tắt từng loại thông báo ở cùng màn hình.

## 4. Dữ liệu trên thiết bị
- **Thiết bị chỉ lưu tệp giao diện** để mở nhanh.
- **Không lưu trên thiết bị:** dữ liệu khách hàng, Lead, báo giá, hợp đồng, phiếu thu, hoa hồng, Ratecard.
- **Mất mạng:** app hiện trang "Không có kết nối".

## 5. Cập nhật phiên bản
Khi máy chủ chạy bản mới (tăng `version` trong `package.json`):
- người đang mở CRM thấy thanh **"Có phiên bản Goku CRM mới · Cập nhật ngay"** trong vòng 5 phút, hoặc ngay khi mở lại app;
- bấm Cập nhật thì CRM lưu dữ liệu đang soạn rồi làm mới.

## 6. Nhân viên nghỉ việc / mất máy
1. **Cấu hình → Tài khoản đăng nhập → Sửa** (nhân viên đó) → **Thu hồi tất cả phiên & thông báo**: nhân viên bị đăng xuất ngay trên mọi thiết bị và ngừng nhận Goku Bell.
2. Bấm **Tạm khoá** để chặn đăng nhập lại.
3. Nhân viên tự xử lý được: Cấu hình → Phiên đăng nhập → **Đăng xuất các thiết bị khác** hoặc **Đăng xuất mọi thiết bị**.

## 7. Sao lưu
Khoá gửi thông báo (VAPID) được mã hoá bằng `data/secret.key`. **Sao lưu `data/secret.key` cùng CSDL.** Nếu mất khoá, nhân viên phải bấm "Cho phép thông báo" lại trên từng thiết bị.

Biến tuỳ chọn trong `.env`: `PUSH_SUBJECT=mailto:admin@goku.agency` (liên hệ kỹ thuật cho dịch vụ đẩy).
