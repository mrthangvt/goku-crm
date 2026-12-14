# Goku CRM V3.8 – Nhật ký thay đổi (phát triển từ V3.7.2)

## 1. Sửa, xoá Lead do người khác giao phải được duyệt
- **Lead do nhân viên tự tạo:** nhân viên được sửa và xoá tự do như cũ.
- **Lead do Marketing hoặc hệ thống giao:**
  - Nhân viên vẫn chăm sóc bình thường: trạng thái, bộ lọc, điểm, ghi chú, lịch hẹn.
  - Sửa thông tin chính sẽ thành **yêu cầu chỉnh sửa** (có lý do); dữ liệu chỉ đổi sau khi duyệt. Thông tin chính gồm: tên, người liên hệ, điện thoại, email, dịch vụ, nguồn, chiến dịch, Sales phụ trách, trường tuỳ biến.
  - Xoá Lead cũng phải gửi yêu cầu.
  - Máy chủ chặn mọi thao tác vượt quyền, kể cả gửi trực tiếp qua API.
- **Người duyệt:** Quản trị hệ thống, hoặc tài khoản có phạm vi "Cả phòng"/"Toàn bộ" với Lead (Trưởng phòng KD, Sales Director, Trưởng nhóm MKT).
  - Bảng **"Chờ anh/chị duyệt"** hiện trên trang Lead Marketing, có số đếm trên menu, so sánh giá trị cũ và mới.
  - Khi duyệt, máy chủ áp dụng thay đổi và ghi chú vào lịch sử Lead.
- **Người gửi:** thấy trạng thái yêu cầu (Đang chờ / Đã duyệt / Bị từ chối, kèm lý do) ngay trong chi tiết Lead.
- **Cấu hình theo vai trò:** Cấu hình → Phân quyền dữ liệu → cột "Sửa / xoá Lead người khác giao": *Cần quản lý duyệt* hoặc *Tự sửa*.
  - Mặc định cần duyệt với Nhân viên Sales, Nhân viên Marketing, Nhân viên Account.

## 2. Quản lý dự án (theo Lark Base "Dự án" của Goku)

| Lark Base | Goku CRM V3.8 |
|---|---|
| Project (Tình trạng có điều kiện chuyển) | **Dự án**: Chưa bắt đầu → Đang thực hiện → Nghiệm thu (UAT) / Tạm dừng → Hoàn thành / Huỷ |
| Epic | **Epic / Milestone** của dự án (trạng thái, ngày, điểm dự kiến) |
| All_Task (User Story / Task / Bug / Spike / CR) | **Task**: bảng Kanban Backlog → Chưa làm → Đang làm → Hoàn thành; có User Story cha |
| Sprint | **Sprint** (chỉ 1 Sprint "Đang chạy") |
| Employee Masterdata, Team, Review | **Năng lực**: cấp bậc và team sản xuất của từng tài khoản. Báo cáo theo người và theo team |
| Cơ hội → automation tạo Project | Cơ hội **Chốt** tự tạo dự án: PM = Account của cơ hội, dịch vụ lấy từ cơ hội |

- **Điều kiện chuyển giai đoạn** giữ đúng như Lark:
  - Dự án rời "Chưa bắt đầu" cần: Phân loại, Ưu tiên, PM, Lead sản xuất, Nhân sự tham gia, Link Drive, ngày bắt đầu, Deadline và ít nhất 1 Epic.
  - Rời "Đang thực hiện" hoặc "Tạm dừng" cần Sản phẩm bàn giao.
  - Task rời Backlog cần: Point, Ưu tiên, Sprint, Tag, Epic, Team. Bắt đầu làm cần Deadline và Người thực hiện. Hoàn thành cần Kết quả.
  - Ngày bắt đầu và ngày hoàn thành thực tế tự ghi.
- **Chỉ số (cùng công thức với Lark):**
  - Tiến độ = Velocity / Total Point
  - % US, % Task
  - Level Baseline theo cấp bậc: Intern 15, Junior 25, Middle 40, Senior/Lead/Manager/Director 55, Expert 70
  - Min Capability = 70% Baseline
  - Level Performance = Velocity / Baseline
  - Commitment = Velocity / điểm được giao
- **Phân quyền** (máy chủ kiểm tra):
  - *Quản lý dự án* (Admin, Sales Director, Trưởng phòng Account, Trưởng phòng Sản xuất, Admin hồ sơ): xem và sửa mọi dự án trong phạm vi.
  - *PM / Lead sản xuất của dự án*: sửa dự án, Epic, giao và sửa mọi task, tạo Sprint.
  - *Thành viên*: xem dự án mình tham gia; tự tạo task cho mình; với task được giao chỉ cập nhật trạng thái, kết quả, link, ngày thực tế. Không sửa điểm, người nhận, không xoá.
  - *Sales của cơ hội*: xem tiến độ, không sửa.
  - *Người ngoài dự án*: không thấy.
- Trợ lý Goku Bell nhắc task dự án của chính mình.
- Cấu hình → Nhân sự có thêm **Cấp bậc** và **Team sản xuất**.
- "Xoá dữ liệu mẫu" và "Dọn chứng từ còn sót" xử lý cả Epic, Task dự án.

## Kiểm thử
- `npm test`: 29/29 đạt. Thêm `pm-v38.test.js`: duyệt Lead, quyền PM / thành viên / Sales, điều kiện chuyển giai đoạn, năng lực.
- Đã mở mọi trang với 13 tài khoản thuộc 12 vai trò: không lỗi.
- Đã chạy hết luồng: chốt cơ hội → dự án → Sprint → Epic → task → thành viên hoàn thành → báo cáo năng lực.
- Đã chạy luồng Sales gửi yêu cầu sửa Lead → Trưởng phòng duyệt.
