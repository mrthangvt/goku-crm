# Goku CRM V5.2.0

> Cài đè lên V5.1 / V5.0 đang chạy, giống các bản trước: giải nén đè rồi chạy `bash deploy/update.sh`. Zalo OA, AI, Lark, tài khoản và dữ liệu giữ nguyên. Bản này chỉ thêm bảng mới (`workplace_*`) và cột mới cho hồ sơ nhân sự.

## 1. Menu mới "Nơi làm việc" (Văn phòng · Hành chính nhân sự)
Bố cục theo ảnh mẫu:
- 5 thẻ số liệu: Nhân sự đang làm việc, Đơn chờ duyệt, Đi muộn / về sớm, Giờ làm thêm, Nghỉ hôm nay.
- Nút "Xem lịch nghỉ toàn công ty" và "+ Tạo đơn mới".
- 6 tab:
  - **Tổng quan:**
    - lối tắt các mẫu đơn;
    - ai nghỉ / công tác hôm nay và sắp tới (đồng bộ Lịch công ty);
    - bảng công kỳ tháng;
    - tỷ lệ chấm công theo bộ phận;
    - phân loại đơn nghỉ trong năm.
  - **Chấm công GPS:**
    - Check-in / Check-out lấy vị trí điện thoại. Máy chủ tính khoảng cách tới văn phòng và so với bán kính hợp lệ. Giờ chấm công lấy theo đồng hồ máy chủ (giờ Việt Nam), không lấy giờ của điện thoại.
    - Kết quả: Hợp lệ / Ngoài vùng / Theo điểm công tác (khi có đơn công tác đã duyệt). Đi muộn / về sớm tính theo giờ ca.
    - Có bảng công rút gọn và nhật ký chấm công.
    - Chấm "Ngoài vùng" vẫn được ghi lại, nhưng chưa tính công cho đến khi đơn Check-in/out bù được duyệt.
  - **Các mẫu đơn:**
    - 6 loại đơn: xin nghỉ (phép năm, không lương, ốm, kết hôn, khác), tăng ca, Check-in/Check-out bù, công tác, vắng mặt, đề xuất chi.
    - Đề xuất chi được lưu lại, sẽ nối sang kế toán ở giai đoạn sau.
    - Trạng thái đơn: Chờ duyệt, Đã duyệt, Từ chối, Cần bổ sung lý do, Đã ghi nhận.
  - **Lịch nghỉ công ty:** lịch tháng và danh sách nghỉ / công tác theo ngày. Đơn nghỉ, công tác, vắng mặt khi được duyệt tự lên **Lịch công ty**; nếu bị từ chối hoặc huỷ thì tự gỡ.
  - **Hồ sơ nhân sự:**
    - Mã NV, bộ phận, ca làm, ngày vào làm (HCNS sửa).
    - 4 chỉ số kỳ công.
    - Biểu đồ đi muộn / về sớm theo tháng.
    - Bảng công chi tiết: bấm vào một ngày để xem giờ vào / ra và địa điểm.
  - **Cấu hình (Admin, HCNS sửa; BOD xem):**
    - địa chỉ và toạ độ văn phòng (có nút lấy vị trí hiện tại), bán kính hợp lệ;
    - cho phép điểm công tác, bắt buộc duyệt đơn Check-in/out;
    - định dạng xuất (CSV / Excel);
    - giờ ca, ngày làm việc, số ngày phép năm;
    - nút "Xem thử kiểm tra GPS".

**Người duyệt đơn:**
- Đơn của nhân viên do trưởng bộ phận duyệt:
  - Kinh doanh → Trưởng phòng KD, nếu không có thì Sales Director;
  - Marketing → Trưởng nhóm MKT;
  - Account → Trưởng phòng Account;
  - Sản xuất → Trưởng phòng Sản xuất.
- Đơn của trưởng bộ phận do HCNS duyệt (không có HCNS thì BOD, rồi Admin).
- HCNS / BOD / Admin duyệt được mọi đơn. Không ai tự duyệt đơn của mình.

## 2. Phân quyền ngày công (kiểm tra tại máy chủ)
- Thêm vai trò **Hành chính nhân sự (HCNS)**. Admin tạo tài khoản HCNS trong Trung tâm tài khoản.
- **Mọi bộ phận, kể cả trưởng phòng: chỉ xem và xuất ngày công của chính mình.** Trưởng phòng vẫn thấy đơn của nhân viên phòng mình để duyệt.
- **BOD và HCNS** (và Admin) xem hồ sơ, bảng công mọi người và **xuất bảng chấm công toàn công ty** (CSV mở được bằng Excel, hoặc .xlsx). Người khác gọi xuất toàn công ty sẽ bị từ chối (403).
- Dữ liệu chấm công lưu ở bảng riêng trên máy chủ, không gửi xuống trình duyệt của người không có quyền.

## 3. Đơn chờ duyệt liên kết Việc cần làm
- Mỗi đơn chờ duyệt tạo một việc **"Duyệt đơn … – Tên người gửi"** trong Việc cần làm của **đúng người duyệt**, có tính vào số trên menu và lời nhắc của trợ lý.
- Bấm vào việc sẽ mở đúng đơn để duyệt nhanh.
- Khi duyệt / từ chối / yêu cầu bổ sung, việc tự xong. Khi người gửi bổ sung lý do và gửi lại, việc mở lại.
- Người duyệt nhận thông báo khi có đơn mới; người gửi nhận thông báo kết quả.

## 4. Trợ lý AI chỉ nhắc việc của người được giao
- **Nguyên nhân:**
  - Danh sách nhắc của trợ lý (Goku Bell / Punny) có một đoạn cũ từ bản V3.5, cho tài khoản **Quản trị và Sales Director thấy mọi việc chưa xong** của cả công ty / phòng Kinh doanh.
  - Phần nhắc thu công nợ cũng nhắc Admin / Sales Director cho mọi hợp đồng.
- **Bây giờ:**
  - Mọi tài khoản, kể cả Quản trị và Sales Director, chỉ được nhắc việc giao đích danh cho mình.
  - Nhắc thu công nợ quá hạn → Sales phụ trách hợp đồng.
  - Nhắc xác nhận phiếu thu → Kế toán.
  - Đơn chờ duyệt → người duyệt.
- **Nhắc hạn Task / User Story dự án:** mặc định chỉ gửi **người được giao**.
  - Trước đây PM cũng nhận nhắc mọi task trong dự án. Cấu hình đã lưu từ bản cũ được tự chuyển sang chế độ mới một lần khi khởi động.
  - Admin vẫn bật lại được "Gửi PM" trong Dự án → Lịch nhắc hệ thống nếu muốn.
  - PM vẫn được nhắc deadline của chính dự án mình phụ trách.

## Lưu ý triển khai
- Trình duyệt chỉ cho lấy GPS khi CRM chạy **https**. Trên http, màn hình báo rõ và hướng dẫn gửi đơn Check-in bù.
- Sau khi cập nhật, vào Nơi làm việc → Cấu hình để nhập toạ độ văn phòng và bán kính, rồi tạo tài khoản HCNS.

## Kiểm thử
- 66/66 bài đạt. Bài mới: `test/workplace-v52.test.js`.
- Bài nhắc hạn dự án cập nhật theo quy tắc "chỉ người được giao".
