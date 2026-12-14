# Goku CRM V3.4 — 16/10/2026

- Giao diện chuẩn hóa, bỏ các nhãn phát triển và thử nghiệm ở các phân hệ chính.
- Lời chào lấy theo giờ thiết bị và hồ sơ tên/giới tính; không suy đoán giới tính.
- Thanh bên có vùng cuộn độc lập, hồ sơ cố định tại chân menu.
- Thống nhất luồng phân tích brief, Claude chỉ đề xuất mã Ratecard, không tự tạo giá/VAT/số lượng.
- Rà soát Quote trước khi xuất và cảnh báo số lượng, đơn giá, VAT chưa đủ.
- Kho kinh nghiệm báo giá có trạng thái chờ duyệt/đã duyệt, quyền Admin/Sales Director, dùng trong Claude API.
- Gói HTML độc lập để nghiệm thu ngoại tuyến và mã nguồn Node.js + SQLite giữ riêng.
- Không triển khai lên VPS trong đợt cập nhật này.

---

## V3.3.0 (16/10/2026)
- Áp dụng trên bộ mã nguồn V3.2 do người dùng gửi, không phát sinh thêm lớp vá HTML.
- Chặn đường cập nhật tổng `set` để xác nhận phiếu thu trái quyền, xóa phiếu đã xác nhận, ghi chi hoa hồng từ tài khoản Sales.
- Chặn tiền xác nhận vượt hợp đồng và phiếu thu không hợp lệ.
- Quyền Claude kiểm theo phòng; giới hạn gửi Zalo/Lark theo vai trò.
- Chống yêu cầu ghi API từ Origin ngoài site, bảo vệ tài sản frontend yêu cầu đăng nhập ở chế độ máy chủ.
- Bổ sung các ca kiểm thử bảo toàn dữ liệu/trao quyền; nâng hiển thị phiên bản 3.3.

# Goku CRM – Nhật ký thay đổi

## V3.2.0 (16/10/2026)

### Làm sạch mã nguồn
- Tách file HTML 1 MB (18 khối script, 12 khối CSS, vá chồng V18 → V3.1) thành dự án có cấu trúc: 1 file CSS giao diện, 12 phân hệ JS đặt tên theo chức năng, dữ liệu Ratecard và mẫu Excel thành file riêng.
- Bỏ 11 lần vẽ lại giao diện thừa khi tải trang và các tiêu đề trang cũ (V2.3, V2.6, V2.8…). Giao diện được so sánh từng màn hình với V3.1: không thay đổi ngoài phần mới.
- Thư viện đọc Excel lưu kèm trong dự án (không phụ thuộc mạng; có dự phòng CDN).

### Sửa số liệu lệch
- Tổng quan: "Tổng khách hàng" lấy đúng số khách hàng (10), kèm số khách đang có cơ hội (6).
- Goku Bell: tách rõ "X việc cần xử lý (Y việc cần làm, Z lịch hẹn/nhắc việc)" thay vì một con số không khớp menu.
- Dữ liệu mẫu cơ hội: dịch vụ đúng theo từng job (Tour 360 + Website, Ảnh + Tour 360, Dựng 3D, Quay phim, Chụp ảnh) thay vì tất cả là "Chụp ảnh"; thêm tỷ lệ hoa hồng mẫu.

### Khép vòng doanh thu (mới)
- **Hợp đồng**: tạo từ cơ hội đã Chốt (lấy sẵn khách hàng, giá trị sau giảm giá, VAT, tỷ lệ hoa hồng), lịch thanh toán nhiều đợt (% + hạn), theo dõi đã thu / còn phải thu / quá hạn, in tóm tắt hợp đồng.
- **Phiếu thu**: lập theo hợp đồng, gợi ý số tiền đợt kế tiếp, số tiền bằng chữ, Kế toán/Admin xác nhận, huỷ có lý do, in phiếu thu.
- **Hoa hồng thực thu** (Báo cáo): Quỹ hoa hồng × % tiền khách đã trả; chia Sales/Marketing; ghi nhận đã chi và còn phải chi theo từng người.
- Tổng quan thêm 4 thẻ doanh thu thực; ngăn kéo cơ hội có khối "Hợp đồng & thu tiền"; Goku Bell nhắc đợt thanh toán quá hạn và phiếu chờ xác nhận.

### Chạy trên máy chủ (mới)
- Máy chủ Node.js + SQLite: đăng nhập từng nhân sự, dữ liệu dùng chung cho cả team, đồng bộ 10 giây/lần, gộp theo từng bản ghi khi nhiều người sửa cùng lúc.
- Quản trị tài khoản, đổi mật khẩu, chống dò mật khẩu, nhật ký thay đổi, tải bản sao lưu, sao lưu tự động.
- Phân quyền tài chính kiểm tra tại máy chủ.

### Kết nối thật (mới)
- **Claude**: báo giá từ brief (chỉ chọn hạng mục Ratecard, giá giữ nguyên), khai thác brief, hỏi kho kiến thức, theo dõi chi phí và hạn mức tháng.
- **Lark**: đồng bộ Lịch công ty và đơn nghỉ phép, tạo sự kiện lên Lark, đọc và gửi Lark Mail.
- **Zalo OA**: kết nối OAuth, nhận tin nhắn qua webhook có kiểm chữ ký, trả lời khách từ CRM.
