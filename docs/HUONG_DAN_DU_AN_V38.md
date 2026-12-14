# Quản lý dự án trên Goku CRM V3.8

## Thiết lập một lần (Admin)

1. **Cấu hình → Nhân sự → Sửa** từng người làm sản xuất:
   - **Cấp bậc**: Intern, Junior, Middle, Senior, Lead, Expert, Manager, Director.
   - **Team sản xuất**: 3D, Modeling, Phim, Photo Editor, Web, UE, Photographer, Stylist…
2. Vai trò:
   - Account làm PM: *Trưởng phòng / Nhân viên Account*.
   - Trưởng nhóm sản xuất: *Trưởng phòng Sản xuất*.
   - Nhân viên sản xuất: *Nhân viên Sản xuất*.
3. Bật menu **Dự án** cho các phòng cần dùng tại Trung tâm quản trị.

## Luồng làm việc

1. **Sales chốt Cơ hội.** CRM tự tạo dự án `DA-năm-mã` với PM là Account của cơ hội. Dịch vụ, ngày chốt và brief được lấy sẵn.
2. **PM (Account) mở dự án**, điền Lead sản xuất, Nhân sự tham gia, Link Drive, Deadline, và tạo Epic (ví dụ "Chụp 360", "Dựng CGI"). Điền đủ thì mới chuyển được sang **Đang thực hiện**; nếu thiếu, CRM ghi rõ còn thiếu mục nào.
3. **PM / trưởng phòng tạo Sprint** (thường 2 tuần) và giao task: Tag, Point, Ưu tiên, Team, Người thực hiện, Deadline.
4. **Nhân viên** vào **Dự án → Task → Task của tôi**, chuyển trạng thái Chưa làm → Đang làm → Hoàn thành. Muốn chuyển sang Hoàn thành phải nhập **Kết quả**.
5. Dự án điền **Sản phẩm bàn giao** → **Nghiệm thu (UAT)** → **Hoàn thành**.
6. **Theo dõi:**
   - Tab *Dự án*: tiến độ theo điểm, task quá hạn.
   - Tab *Sprint & năng lực*: Velocity, Level Performance, Commitment theo người và theo team. Velocity thấp hơn 70% Baseline được tô đỏ.

## Chuyển dữ liệu đang chạy trên Lark

File `.base` anh gửi chỉ có **cấu trúc bảng**, không có bản ghi. Để đưa dự án và task đang chạy sang CRM:
1. Trên Lark Base, xuất bảng **Project** và **All_Task** ra Excel/CSV.
2. Gửi lại cho em để em viết công cụ nhập tự động (khớp theo Mã Dự án và Epic).
