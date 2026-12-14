# Goku CRM V3.5 — Nhiệm vụ liên phòng ban & luồng dự án

Phiên bản được phát triển từ Goku CRM V3.4 **để kiểm thử offline**, không tự động cập nhật máy chủ Ubuntu đang chạy V3.3.

## Xem thử

- `Goku_CRM_V3.5_Offline.html` (được phát hành bên cạnh ZIP): mở trực tiếp bằng Chrome/Edge. Dữ liệu demo lưu trong `localStorage` của trình duyệt này. Không có phân quyền máy chủ thật hoặc đồng bộ nhiều máy trong bản HTML.
- Mã nguồn trong ZIP: Node.js >=22.13, npm, SQLite. Chạy máy chủ **tại môi trường riêng** để kiểm tra phân quyền đa tài khoản.

## Có gì mới

### Việc cần làm

- Hai cột tương tự bố cục Lark: danh sách công việc riêng bên trái, vùng bảng bên phải. Trạng thái Tất cả / Của tôi / Đã tạo / Đã giao / Đã hoàn thành / Hoạt động.
- Bộ lọc hạn, quá hạn, người phụ trách; tìm kiếm, sắp xếp, nhóm theo danh sách; nhiều người phụ trách, mức ưu tiên, hạn bắt đầu/kết thúc.
- Giao việc trong Marketing theo nhóm công việc, liên kết nhiệm vụ với chiến dịch, Lead, Cơ hội, Hợp đồng, Phiếu thu, Dự án.
- Nhiệm vụ con, bình luận, nhật ký hoạt động. Nhóm việc có thể bổ sung qua hộp thoại.

### Quy trình tự sinh nhiệm vụ

1. **Marketing → Lead → Sales:** Lead được giao Sales sinh 1 tác vụ chăm sóc (lưu khóa chống trùng).
2. **Sales chốt Cơ hội:** Sinh 1 hợp đồng ở trạng thái **Nháp**, 1 dự án ở trạng thái **Chờ hợp đồng**, 1 tác vụ cho Admin hồ sơ kiểm tra/soạn hợp đồng.
3. **Admin hồ sơ hoàn tất ký hợp đồng:** Khi chuyển **Nháp → Đã ký**, sinh việc bàn giao cho Account; tiếp theo khi dự án chuyển **Đang triển khai**, sinh việc phối hợp bộ phận Sản xuất.
4. **Admin hồ sơ lập phiếu thu:** Chọn hợp đồng/đợt thanh toán, hồ sơ tạm ứng/nghiệm thu/thanh toán, ngày và liên kết nghiệm thu. Phiếu nằm **Chờ xác nhận**. Hệ thống sinh tác vụ cho **Kế toán**.
5. **Kế toán xác nhận thực thu:** Phiếu chuyển **Đã xác nhận**, việc nhắc Kế toán được đánh dấu hoàn thành tự động. Doanh thu thực thu/hoa hồng dựa trên phiếu thu đã xác nhận.

> Hợp đồng tự sinh chỉ là **dự thảo**. Admin phải soát điều khoản, phạm vi, giá và VAT từng dịch vụ. Không tự phát hành hợp đồng hay tự xác nhận tiền.

### Dự án

- Có phân hệ **Dự án** trong menu CRM, trang danh mục, trạng thái, liên kết cơ hội/hợp đồng, phân công Account/Sản xuất cơ bản.
- **Chưa xây dựng workflow chi tiết sản xuất**, chờ anh cung cấp tiêu chí quản trị dự án ở phiên bản sau.

### Quyền

- `admin` và `project_admin`: soạn/sửa hợp đồng, chuẩn bị Phiếu thu ở trạng thái chờ.
- `accountant`: xác nhận/hủy Phiếu thu; Sales không có quyền này. Chỉ phiếu thu hợp lệ, liên kết Hợp đồng thực, không vượt tổng hợp đồng mới được xác nhận.
- Nhiệm vụ xác nhận của Kế toán không thể bị đánh dấu hoàn thành thủ công trước khi chứng từ đã được xác nhận.
- Các vai trò khác được dùng nhiệm vụ được giao, dưới quản trị đơn vị. Cần nghiệm thu tiếp giới hạn xem dữ liệu theo phòng ban trong môi trường nhiều tài khoản thực tế.

## Chạy thử mã nguồn offline (Node + SQLite)

```sh
cd goku-crm-v3.5
npm ci
npm test
cp .env.example .env
# Đặt PORT=3311, HOST=127.0.0.1, PUBLIC_URL=http://127.0.0.1:3311
npm run create-admin -- gokuadmin "Quản trị Goku" "<mật-khẩu-riêng>"
npm start
```

Lệnh CLI tạo Admin yêu cầu tham số đúng theo `scripts/create-admin.js` và README gốc. Không tạo dữ liệu khách hàng thật trong bản kiểm thử.

## Triển khai trong tương lai

- **Đang chạy Ubuntu**: Goku CRM V3.3 ở `crm.vietnamchuyenminh.com`, giữ nguyên hiện trạng.
- Khi V3.5 được nghiệm thu, sao lưu `data/goku-crm.sqlite`, `.env` và dữ liệu nội bộ, kiểm thử trên môi trường staging riêng, sau đó mới triển khai. Không giải nén đè thẳng lên dữ liệu đang chạy.
- Các hình ảnh Lark người dùng gửi chỉ được sử dụng làm tham khảo giao diện; **không có đồng bộ Lark Tasks API** ở phiên bản này.

## Kiểm thử

- Kiểm thử Node `npm test`: 20 tình huống, 19 đạt, 1 trường hợp HTTP tích hợp bị bỏ qua do môi trường đóng gói chưa có Express. Không có ca thất bại.
- Kiểm tra UI offline desktop và mobile, mở/sửa nhiệm vụ, liên kết Marketing, mở Dự án, mẫu Phiếu thu nghiệm thu.
- Luồng tự sinh và chống trùng đã được kiểm tra tại trình duyệt và bộ kiểm thử quy tắc máy chủ; chưa xác minh triển khai thực tế nhiều tài khoản trên VPS.
