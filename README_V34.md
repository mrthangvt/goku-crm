# Goku CRM V3.4 – Bộ mã nguồn offline

Phiên bản phát triển offline. Không tự cập nhật VPS hiện đang sử dụng V3.3.

## Tải và mở để kiểm tra giao diện

Mở `Goku_CRM_V3.4_Offline.html` (file đính kèm riêng) bằng Chrome, Safari, Edge. File có CSS, JavaScript, dữ liệu Ratecard và mẫu báo giá nhúng, **không cần Internet**. Chức năng AI gọi Claude **không hoạt động** trong HTML offline vì khóa API tuyệt đối không được đưa vào trình duyệt.

## Chạy toàn bộ ứng dụng trên máy tính với Node.js

1. Yêu cầu Node.js từ 22.13.0 trở lên.
2. Giải nén mã nguồn ZIP ra thư mục riêng.
3. Mở Terminal tại thư mục gốc và chạy `npm ci --omit=dev`, sau đó `npm test`.
4. Tạo `.env` từ `.env.example`; dùng `HOST=127.0.0.1`, `PORT=3310`, `PUBLIC_URL=http://127.0.0.1:3310`, `DATA_DIR=./data-local` cho môi trường máy tính. Để `ANTHROPIC_API_KEY` trống khi chưa kết nối.
5. Tạo Admin bằng `npm run create-admin -- admin "Quản trị Goku" "MAT_KHAU_MOI_DU_MANH"`, không dùng mật khẩu trong tài liệu, không nhập dữ liệu nhạy cảm vào bộ chạy thử.
6. Chạy `npm start`, sau đó vào `http://127.0.0.1:3310`.

**Chú ý**: Đây là hướng chạy offline đầy đủ tại máy tính. Trên Ubuntu đang chạy V3.3 phải dùng quy trình sao lưu và nâng cấp riêng, tuyệt đối không chép ZIP vào thư mục `data/` cũ hoặc thay `.env`.

## Các thay đổi chính

- Lời chào theo giờ thực, cập nhật 30 giây/lần.
- Trợ lý xưng hô theo **tên & giới tính đã được thiết lập trong hồ sơ**, không tự đoán giới tính theo tên.
- Menu bên trái cuộn độc lập, footer/tài khoản cố định, phù hợp màn hình thấp và mobile.
- Bỏ nhãn/phần giới thiệu dành cho phiên bản dùng thử khỏi các trang người dùng chính.
- Một luồng phân tích AI Báo giá từ brief tới hạng mục Ratecard, không tự đặt SKU/giá/số lượng/VAT.
- Kiểm tra trước khi phát hành: thiếu brief, khách hàng, dự án, số lượng, đơn giá, VAT.
- **Kho Kinh nghiệm báo giá** với thêm/sửa/xóa, nhập/xuất JSON, duyệt bởi Admin hoặc Sales Director; tình huống được duyệt được máy chủ gửi vào ngữ cảnh Claude.
- Backend Claude Messages API với key trên server, trạng thái kết nối và hạn mức tháng.
- Giữ các chức năng CRM, Hợp đồng, Phiếu thu, Hoa hồng, Ratecard và Excel từ V3.3.

## Giới hạn và nghiệm thu

- Đã kiểm tra UI bản HTML bằng Chromium trên desktop/mobile, kiểm tra kho kiến thức và chặn quyền Sales sửa kho.
- Bộ test Node.js đạt 13 ca, 0 lỗi, **1 bài kiểm thử HTTP bỏ qua** vì môi trường build thiếu file Express; bắt buộc chạy `npm ci && npm test` trên máy Dev với thư viện thật.
- Chưa gọi Claude API thật vì chưa có key/credit hợp lệ, vì vậy chưa thể xác nhận đầu ra thực tế hoặc tính tương thích của account API.
- Khi lên máy chủ cần kiểm tra phân quyền thật, dữ liệu lưu từ nhiều tài khoản, quote nhiều VAT, nghiệm thu thuế và backup/rollback.

## Tài liệu liên quan

- `docs/HUONG_DAN_CLAUDE_V34.md`
- `docs/QUY_TRINH_HUAN_LUYEN_BAO_GIA_GOKU_V34.md`
- `docs/KHO_KINH_NGHIEM_BAO_GIA_MAU_V34.json`
