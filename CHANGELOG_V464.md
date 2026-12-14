# Goku CRM V4.6.4 – Kiểm tra giao diện đa thiết bị & theo dõi dung lượng

- **`npm run ui-check`** (scripts/ui-check.mjs) tự kiểm tra 21 màn hình × 7 thiết bị × các tài khoản:
  - **Thiết bị:** máy tính, laptop, iPad ngang/dọc, iPhone 15, iPhone SE, Android.
  - **Phát hiện:** lỗi JavaScript, tràn ngang, nút ☰ bị che, nút hoặc chữ quá nhỏ.
  - **Kết quả:** báo cáo HTML kèm ảnh chụp từng màn hình.
- **`npm run capacity`** (scripts/capacity.mjs): báo cáo dung lượng trên VPS.
  - Mỗi phân hệ đã dùng bao nhiêu % giới hạn 8 MB và còn bao nhiêu tháng thì đầy.
  - Dung lượng ổ đĩa, tệp đính kèm, bản sao lưu.
- **iPad (761–1180px):** menu trái thu gọn chỉ còn biểu tượng (rê vào hiện tên), nội dung rộng thêm 200px. Trước đây bảng Cơ hội trên iPad dọc bị cắt cột.
- **Điện thoại:**
  - Cửa sổ chat trợ lý không còn tự mở lại khi vào ứng dụng. Trước đây đã mở trên máy tính thì vào điện thoại cũng mở, che kín màn hình và che nút ☰.
  - Thanh trên cùng gọn hơn.
- Hướng dẫn chi tiết: `docs/KIEM_TRA_GIAO_DIEN_VA_DUNG_LUONG_V464.md`.
