# Goku CRM V4.1 – Phòng Marketing (phát triển từ V4.0)

Phòng Marketing được làm lại theo mô hình bảng quản trị Marketing (tham khảo AMIS aiMarketing), gắn với dữ liệu thật của Goku CRM.

## 1. Tách dữ liệu theo từng nhân viên MKT (giống Sales)
- **Nhân viên Marketing chỉ thấy phần của mình:** việc, kế hoạch, mục tiêu, Lead do mình tạo và hoa hồng của mình. Không xem chéo đồng nghiệp.
- **Trưởng phòng Marketing và Admin thấy cả phòng.** Có bộ lọc theo nhân viên và theo brand.
- **Máy chủ thực thi phân quyền:**
  - Lọc dữ liệu trước khi gửi về trình duyệt.
  - Chặn sửa việc / kế hoạch của người khác, kể cả khi gửi trực tiếp qua API.
- **Cấu hình được:** Phân quyền dữ liệu có thêm cột **"Phòng Marketing"** (theo vai trò hoặc từng nhân viên).
- **Nhân sự & brand** (Trưởng phòng / Admin):
  - Mỗi nhân viên được gắn brand phụ trách (Goku, Kame…) và nhiệm vụ chính.
  - Danh sách brand thêm / bớt được.
  - Lead do MKT tạo tự gắn brand chính của người tạo. Trong chi tiết Lead có ô chọn brand.

## 2. Các tab (theo đúng thứ tự)
1. **Tổng quan**
   - 4 chỉ số, mỗi chỉ số có % so với kỳ trước: Lead phát sinh, Doanh số chốt từ Lead MKT, Chi phí Marketing, ROI = (Doanh số − Chi phí) / Chi phí.
   - Phễu chuyển đổi Lead → MQL → SAL → SQL → Khách hàng.
   - Biểu đồ doanh số theo dịch vụ, Lead theo nguồn, danh sách cần xử lý.
   - Với Trưởng phòng / Admin: thêm bảng **hiệu quả theo nhân viên**.
2. **Kế hoạch & duyệt**
   - **Bắt buộc đính kèm file kế hoạch** (PDF, Word, Excel, PowerPoint, ảnh, TXT/CSV, ZIP; tối đa 25 MB/file) thì mới gửi duyệt được.
   - **Người duyệt phải mở xem hết các file** thì nút "Duyệt cho chạy" mới bật. Máy chủ cũng kiểm tra điều này.
   - Trả lại cần sửa hoặc từ chối phải ghi lý do.
   - Vòng đời kế hoạch: Nháp → Chờ duyệt → Đã duyệt / Cần sửa / Từ chối → Đang chạy → Hoàn thành.
   - Sau khi đã duyệt, nhân viên chỉ cập nhật chi phí thực tế và kết quả; không sửa được ngân sách hay nội dung.
   - Mặc định chỉ Admin duyệt. Admin có thể giao quyền duyệt cho Trưởng phòng MKT.
   - File chỉ người lập, người duyệt và người cùng phạm vi mở được. File lưu trên máy chủ tại `data/uploads`.
3. **Giao việc**
   - Trưởng phòng giao việc theo nhân viên, brand, kênh và kế hoạch đã duyệt. Bảng việc có 4 cột trạng thái.
   - Nhân viên chỉ cập nhật trạng thái, tiến độ và kết quả của việc được giao, và tự tạo việc cho chính mình.
4. **Mục tiêu**
   - Mục tiêu theo tháng cho từng nhân viên / brand: Lead, khách chốt, doanh số, ngân sách.
   - Số thực đạt tự tính từ CRM.
5. **Hoa hồng**
   - Lead do MKT tạo → Sales chốt → Kế toán xác nhận phiếu thu → hoa hồng **tự cộng**.
   - MKT không xem hợp đồng hay phiếu thu, chỉ thấy khách, % khách đã trả, tiền về trong kỳ, tỷ lệ và hoa hồng.
   - **Admin cài tỷ lệ**:
     - Cơ sở tính: tiền đã thu trước VAT hoặc gồm VAT.
     - Thứ tự ưu tiên: tỷ lệ riêng nhân viên → tỷ lệ theo brand → tỷ lệ mặc định.
   - Khi bật, phần "% Marketing" trong hợp đồng không còn dùng: Sales nhận đủ quỹ hoa hồng của hợp đồng.
   - Báo cáo hoa hồng chung (Kế toán) tự lấy dòng Marketing theo cách tính mới.
6. **Nhân sự & brand** – chỉ Trưởng phòng / Admin.

## 3. Thông báo
- Kế hoạch gửi duyệt → người duyệt nhận thông báo.
- Duyệt / trả lại / từ chối → người lập nhận thông báo.
- Việc mới giao → người thực hiện nhận thông báo.
- Hiện ở chuông CRM và Goku Bell trên điện thoại. Bấm vào thông báo mở đúng kế hoạch hoặc việc.

## 4. Kỹ thuật
- **Khoá dữ liệu mới:** `mktTasks`, `mktPlans`, `mktGoals`, `mktTeam`, `mktCommission`.
- **Bảng CSDL mới:** `files`, `file_views`.
- **API mới:**
  - `POST /api/files`, `GET /api/files/:id`, `GET /api/files-viewed`
  - `GET /api/mkt/meta`, `GET /api/mkt/commission`
- **Mã tính hoa hồng dùng chung** cho máy chủ và giao diện: `public/assets/js/v41/mkt-calc.js`.
- **Dữ liệu cũ:** việc, kế hoạch, mục tiêu của bản cũ (`v2Mkt`) được chuyển sang khi khởi tạo mẫu. Tab "Form lead" cũ không còn trong Phòng Marketing.
- **Kiểm thử:** thêm `test/mkt-v41.test.js`; tổng 32/32 bài đạt.
- **Sao lưu:** cần sao lưu cả thư mục `data/uploads` (file kế hoạch) cùng CSDL.
