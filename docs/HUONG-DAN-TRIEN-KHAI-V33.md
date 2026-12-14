# Goku CRM V3.3 – Cách thử và triển khai

## Xem demo không cần máy chủ
Tải `Goku_CRM_V3.3_Demo.html`, mở bằng Chrome/Edge trên máy tính. Chế độ demo sử dụng localStorage, mọi tài khoản và dữ liệu đều là giả lập. Không dùng với Ratecard bí mật hay khách hàng thật.

## Đưa lên Ubuntu (aaPanel/Nginx)
1. Sao lưu website và dữ liệu máy chủ cũ; dùng tên miền phụ riêng `crm.goku.agency`.
2. Giải nén ZIP vào thư mục dự án (không đặt `.env`, thư mục `data/` trong webroot được phục vụ tĩnh).
3. Cài Node.js >=22.13 và dependencies bằng `npm ci --omit=dev`.
4. Sao chép `.env.example` thành `.env`, đặt `PUBLIC_URL` đúng HTTPS, `HOST=127.0.0.1`, `COOKIE_SECURE=true`, `TRUST_PROXY=true`.
5. Tạo quản trị qua `npm run create-admin -- ten-dang-nhap "Tên quản trị" "mật khẩu đủ mạnh"`.
6. Khởi chạy `npm start` hoặc PM2, proxy HTTPS đến `127.0.0.1:3000`, kiểm tra `/api/health`.
7. Chạy `npm test` trên máy có đủ thư viện; thực hiện test luồng Sales lập phiếu thu → Kế toán xác nhận → báo cáo hoa hồng.
8. Cấu hình Claude, Lark, Zalo OA trong `.env` riêng và kiểm tra quyền kết nối trước khi dùng thật.

### Giới hạn
Lượt này chưa chạy kiểm thử tích hợp HTTP do môi trường đóng gói không có bản cài Express hoàn chỉnh; cần chạy `npm ci` và `npm test` trên VPS trước khi công bố. Chưa kiểm định bảo mật độc lập. Không tự ý nhập dữ liệu khách hàng, báo giá thật khi chưa được nghiệm thu bảo mật.
