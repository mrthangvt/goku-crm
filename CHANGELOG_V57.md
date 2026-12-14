# Goku CRM V5.7 – cập nhật 5 modul

> V5.7 chỉ cập nhật **5 modul** lên 5.7.0: **Nơi làm việc**, **Tài chính & Tài sản**, **Cơ hội**, **Phòng Marketing**, **Lịch công ty & Email**. Lõi và các modul khác giữ nguyên, **không cần cập nhật toàn bộ**. Zalo OA, AI, tài khoản và dữ liệu giữ nguyên.

## Cách cài trên VPS (bản đang chạy V5.6.0)
```bash
cd /www/wwwroot/goku-crm
# chép 5 tệp zip lên VPS (vd /root), rồi:
bash deploy/update-module.sh /root/goku-module-workplace-5.7.0.zip --dry-run   # chạy thử (tuỳ chọn)
bash deploy/update-module.sh /root/goku-module-workplace-5.7.0.zip
bash deploy/update-module.sh /root/goku-module-finance-5.7.0.zip
bash deploy/update-module.sh /root/goku-module-deals-5.7.0.zip
bash deploy/update-module.sh /root/goku-module-marketing-5.7.0.zip
bash deploy/update-module.sh /root/goku-module-calendar-5.7.0.zip
npm run module:sync      # cập nhật danh sách tệp dự phòng trong index.html (khuyến nghị)
```
- Mỗi gói tự sao lưu bản cũ và khởi động lại máy chủ vài giây.
- Quay lại bản trước: `npm run module:rollback -- <tên modul>` (workplace, finance, deals, marketing, calendar).
- Cài xong, mọi người tải lại trang CRM.
- Đã thử cài cả 5 gói lên một bản V5.6.0 sạch: kết quả trùng khớp bản phát triển, 108/108 bài kiểm thử đạt.

## 1. Nơi làm việc – Danh sách nhân sự toàn công ty
- **Vị trí:** Nơi làm việc → Hồ sơ nhân sự → **Danh sách nhân sự** (theo mẫu 1Office).
- **Bảng:**
  - Tab theo trạng thái có đếm số: Tất cả · Đang làm việc · Nghỉ thai sản · Nghỉ việc · Chờ nhận việc.
  - Thanh công cụ: Nhãn · Phòng ban · Email · Export · **Import** · Cài đặt.
  - Cột: Mã NV, Mã chấm công, Họ và tên, Phòng ban, Vị trí, Chức vụ, Ngày vào, Chữ ký số, Ngày sinh, Giới tính… Chọn cột hiển thị bằng nút Cài đặt; CRM nhớ lựa chọn của từng người.
  - Tìm kiếm, lọc phòng ban / nhãn, sắp xếp, phân trang.
  - Chọn nhiều dòng để gán nhãn, đổi phòng ban, đổi trạng thái hàng loạt.
  - Bấm một người để mở hồ sơ chi tiết, lịch sử thay đổi và bảng công.
- **Gồm cả nhân sự không đăng nhập CRM.** Tài khoản CRM được tự tạo hồ sơ, lấy mã NV / ngày vào / phòng ban đã nhập trước đây.
- **Import Excel:**
  - Tải mẫu nhập, hoặc nhập thẳng tệp xuất từ 1Office: CRM tự nhận tiêu đề cột có dấu / không dấu, ngày dd/mm/yyyy.
  - Có màn xem trước: dòng mới / cập nhật / lỗi.
  - Nhập lại không tạo trùng: khớp theo Mã NV, rồi email.
- **Export Excel:** theo bộ lọc hoặc theo các dòng đã chọn.
- **Quyền:**
  - HCNS, BOD, Admin: xem đủ thông tin, sửa, import / export.
  - Người khác: chỉ thấy danh bạ cơ bản (mã NV, tên, phòng ban, vị trí, chức vụ, trạng thái). Không thấy ngày sinh, giới tính, SĐT, chữ ký số.
- Nút SMS chưa làm; nút Email mở ứng dụng mail với các người đã chọn.

## 2. Tài chính & Tài sản – Admin xem được, phân quyền, xuất Excel lưu trữ
- **Quản trị hệ thống (Admin)** thấy menu và **xem được toàn bộ** hoạt động tài chính: sổ thu chi, tiền về, báo cáo, tài sản, lịch sử.
  - Mặc định Admin chỉ xem, không ghi sổ / duyệt chi. BOD có thể nâng Admin lên "Ghi".
- **Phân quyền** (Cài đặt → Phân quyền):
  - Chỉnh mức cho từng vai trò: Không truy cập / Chỉ xem / Ghi / Toàn quyền.
  - Cấp quyền riêng cho từng tài khoản.
  - Admin chỉnh được mức của Kế toán và cấp quyền tới mức "Ghi" cho tài khoản khác.
  - Admin không tự nâng quyền của mình.
  - BOD luôn Toàn quyền, không ai gỡ được.
  - Mọi thay đổi đều ghi lịch sử.
- **Xuất Excel lưu trữ:** một tệp nhiều sheet theo kỳ (tháng / quý / năm / tất cả).
  - Các sheet: Tổng hợp, Sổ thu chi, Báo cáo tháng theo tài khoản, Báo cáo quý-năm, Chi phí theo phòng ban, Tiền về & dự kiến, Phiếu thu đã ghi sổ, Đề xuất chi, Tài sản, License, Kiểm kê, Lịch sử.
  - Số tiền là số, tính toán được trong Excel.
- Sửa 2 lỗi xuất Excel cũ: tab "Chi phí theo phòng ban" xuất nhầm báo cáo năm; xuất sổ thu chi không theo bộ lọc.

## 3. Phòng Marketing – đổi trạng thái kế hoạch xuôi / ngược
- **Đổi trạng thái:** trong bảng kế hoạch, bấm vào ô **Trạng thái** để chọn Chờ duyệt → Đã duyệt → Đang chạy → Hoàn thành (và Nháp / Cần sửa / Từ chối). Mỗi trạng thái một màu.
- **Bấm nhầm:**
  - **Chuyển ngược lại** được, có hỏi xác nhận và ghi lý do (tuỳ chọn).
  - Ngay sau mỗi lần chuyển có nút **Hoàn tác** khoảng 6 giây.
- **Lịch sử:** chi tiết kế hoạch ghi lại ai đổi, lúc nào, từ trạng thái nào sang trạng thái nào.
- **Quyền (máy chủ kiểm tra):**
  - Người phụ trách được chuyển qua lại giữa Đã duyệt ⇄ Đang chạy ⇄ Hoàn thành.
  - **Duyệt / huỷ duyệt** chỉ người có quyền duyệt như trước: Admin, BOD, Trưởng nhóm MKT nếu được bật. Nhân viên không tự duyệt hay huỷ duyệt được.
  - Quy tắc cũ (duyệt cần có file, từ chối cần lý do) giữ nguyên.

## 4. Email (đổi tên từ "Email Lark") – làm việc theo CRM, sẵn sàng Zoho Mail
- **Menu và tiêu đề** đổi thành **Email**.
- **Hộp thư lấy CRM làm trung tâm:**
  - Thư mục: Hộp thư đến, Đã gửi, Nháp, **Theo khách hàng / Theo cơ hội / Theo hợp đồng**, Chưa gắn CRM, Nhật ký email CRM.
  - **Mỗi thư tự gắn** với khách hàng / người liên hệ / lead / cơ hội / hợp đồng khớp địa chỉ email. Bấm chip để mở bản ghi.
  - Thao tác trên thư: Gắn vào cơ hội, Tạo lead từ thư, Tạo việc cần làm.
- **Soạn thư:**
  - Chọn người nhận từ danh bạ CRM.
  - **Mẫu thư:** gửi báo giá, gửi hợp đồng, nhắc thanh toán, cảm ơn. Tên khách, mã Quote, số tiền, hạn thanh toán… tự điền từ bản ghi.
  - Thư gửi được ghi vào nhật ký của cơ hội / lead.
- **Kết nối Zoho Mail (Admin cấu hình một lần):**
  1. Vào **api-console.zoho.com** (hoặc .eu / .in… đúng trung tâm dữ liệu của công ty) → Add Client → **Server-based Applications**.
  2. Ở **Authorized Redirect URI**, dán địa chỉ hiện trong CRM: Email → Cài đặt kết nối (dạng `https://<tên miền CRM>/api/mail57/zoho/callback`). `PUBLIC_URL` trong `.env` phải đúng địa chỉ https thật.
  3. Chép **Client ID**, **Client Secret** vào trang Cài đặt kết nối, chọn trung tâm dữ liệu, Lưu.
  4. Mỗi nhân viên bấm **"Kết nối hộp thư Zoho của tôi"** và đồng ý quyền. Muốn dùng **hộp thư chung** thì chọn chế độ dùng chung, Admin kết nối hộp thư đó.
  - Mỗi người chỉ thấy thư của hộp thư mình.
  - Client Secret và token được mã hoá, không bao giờ gửi xuống trình duyệt.
  - CRM chỉ lưu thông tin tóm tắt của thư, không lưu nội dung.
  - Chưa kết nối thì soạn thư mở bằng ứng dụng mail của máy, và vẫn ghi nhật ký vào CRM.
- **Lark Mail:** chuyển thành tuỳ chọn, mặc định ẩn. Lịch Lark không bị ảnh hưởng.

## 5. Cơ hội – Xuất Excel
- Nút **Xuất Excel** trên trang Cơ hội. Chọn xuất **theo bộ lọc đang áp dụng** hoặc **tất cả cơ hội tôi được xem**.
- **Cột:** Mã Quote, Tên cơ hội, Khách hàng, Người liên hệ, SĐT / Email, Sales, Dịch vụ, Giá trị dự kiến, Giá trị sau nghiệm thu, VAT, phát sinh, Trạng thái, Nguồn, Ngày tạo / cập nhật / chốt, Ghi chú…
- Sheet thứ hai ghi lại bộ lọc đã dùng.
- Cột % hoa hồng chỉ có với người được xem hoa hồng; Admin không có.

## Kiểm thử
- 108/108 bài đạt. Bài mới: `workplace-v57`, `finance-v57`, `deals-v57`, `mkt-v57`, `email-v57`.
- **Phần Zoho Mail mới thử với máy chủ Zoho giả lập.** Lần đầu kết nối thật, anh kiểm tra giúp 1 hộp thư trước khi cho cả công ty dùng.
