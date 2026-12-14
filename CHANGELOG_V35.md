# Goku CRM V3.5 – Nhật ký thay đổi

- Tạo module giao diện `public/assets/js/v35/workflow.js` và CSS `public/assets/css/v35.css`.
- Tạo module máy chủ `server/workflow.js`, tự động hóa lưu theo trạng thái từ API.
- Thêm phân hệ Dự án và các liên kết Lead / Cơ hội / Hợp đồng / Phiếu thu / chiến dịch Marketing.
- Tách vai trò Admin hồ sơ dự án `project_admin`; phiếu thu chờ xác nhận do Admin hồ sơ lập, Kế toán xác nhận cuối.
- Bổ sung đợt thanh toán, loại hồ sơ và liên kết nghiệm thu.
- Đồng bộ việc xác nhận của Kế toán với trạng thái phiếu; chặn hoàn thành thủ công nếu phiếu chưa xác nhận.
- Mở rộng bộ kiểm thử workflow, phân quyền và xác nhận tiền.
- Giữ nguyên tài nguyên AI Báo giá / Ratecard của V3.4.

Không thay đổi VPS đang chạy V3.3.
