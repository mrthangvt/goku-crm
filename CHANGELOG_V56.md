# Goku CRM V5.6.0 – modul Tài chính & Tài sản

> Thêm **menu mới**, nên lần này cập nhật **toàn bộ** như các bản lớn: giải nén đè lên thư mục đang chạy rồi chạy `bash deploy/update.sh`. Zalo OA, AI, tài khoản và dữ liệu giữ nguyên. Các modul khác (kể cả Trợ lý AI và AI Báo giá 5.5.0) không đổi nội dung.

## Ai được dùng
- **Chỉ Ban giám đốc (BOD) và Kế toán** thấy menu **Tài chính & Tài sản** (nhóm Phân tích & hệ thống). Máy chủ chặn mọi vai trò khác, **kể cả Quản trị hệ thống (Admin)**.
- **BOD**: toàn quyền – duyệt đề xuất chi, cài đặt tài khoản quỹ / danh mục / ánh xạ phiếu thu, cấp quyền, xoá, nhập dữ liệu bản cũ.
- **Kế toán**: ghi sổ thu chi, chuyển nội bộ, đồng bộ phiếu thu, lập phiếu chi, quản lý tài sản, license, kiểm kê, nhập Excel, xuất báo cáo. Không sửa cài đặt và quyền.
- **Cấp quyền riêng:** BOD có thể cấp cho từng tài khoản khác quyền "ghi" hoặc "chỉ xem" trong Cài đặt → Phân quyền. Mọi thay đổi quyền đều ghi lịch sử.
- Dữ liệu tài chính lưu ở bảng riêng trên máy chủ, không gửi xuống trình duyệt của người không có quyền.

## Kết nối Phiếu thu – theo dõi tiền về
- Phiếu thu được Kế toán **xác nhận** sẽ **tự ghi một dòng "Thu"** vào Sổ thu chi:
  - đúng ngày tiền về, hạng mục "Cung cấp dịch vụ";
  - đối tượng = khách hàng, số phiếu = mã phiếu thu, có gắn hợp đồng và Sales.
- **Tiền vào tài khoản quỹ nào** tuỳ hình thức thu (sửa được trong Cài đặt):

  | Hình thức | Tài khoản quỹ |
  |---|---|
  | Chuyển khoản | Tài khoản ngân hàng chính |
  | Tiền mặt | Quỹ tiền mặt |
  | Chuyển khoản cá nhân | Tài khoản cấu hình riêng |

- **Không bao giờ ghi trùng.** Phiếu thu đổi thì dòng sổ cập nhật theo; phiếu bị huỷ thì dòng sổ đánh dấu "đã gỡ".
- Số tiền dòng này **sửa ở phiếu thu**, không sửa trong sổ.
- **Đồng bộ phiếu thu** chạy tự động sau mỗi thay đổi phiếu thu / hợp đồng, và có nút "Đồng bộ phiếu thu" để bắt dữ liệu cũ.
- Chi hoa hồng Kế toán đã ghi nhận cũng tự vào sổ thành dòng "Chi".
- **Tab Tiền về:**
  - tiền đã về trong tháng, phiếu thu chờ xác nhận;
  - **dự kiến tiền về 30 / 60 / 90 ngày**, tính từ lịch thanh toán hợp đồng (đã gồm phát sinh);
  - **đợt quá hạn chưa thu** (khách, hợp đồng, Sales, số ngày);
  - biểu đồ thực thu so với dự kiến.
  - Bấm một dòng để mở hợp đồng / phiếu thu trong CRM.

## Các tab của modul (tối ưu từ bản Artifact cũ)
- **Tổng quan**: quỹ hiện còn (tiền mặt / ngân hàng), tiền về, chi phí, lợi nhuận tháng, đề xuất chờ duyệt, tài sản và license cần xử lý.
- **Sổ thu chi**:
  - theo từng tài khoản quỹ: thu / chi / nội bộ / cho mượn / thu hồi, hạng mục, phòng ban, văn phòng;
  - chuyển nội bộ ghi 2 vế;
  - số phiếu PT / PC do máy chủ đánh nên không trùng.
- **Báo cáo**: tháng (bảng sổ theo tài khoản: dư đầu, thu, chi, dư cuối), quý / năm, chi phí theo phòng ban. Xuất Excel, in.
- **Đề xuất chi & mua sắm**:
  - các bước: chờ duyệt → BOD duyệt / từ chối → lập phiếu chi → nhận hàng thành tài sản;
  - sửa đề xuất đã duyệt thì phải duyệt lại.
- **Tài sản**: TSCĐ hữu hình / vô hình / công cụ dụng cụ, mã tự sinh, cấp phát / điều chuyển / thu hồi / sửa / thanh lý, mã QR và in nhãn. Người sử dụng chọn từ danh bạ nhân sự CRM.
- **License**: phần mềm, AI tool, hosting, tên miền; chu kỳ, hạn, gia hạn, cảnh báo sắp hết hạn.
- **Kiểm kê QR**: mở đợt, quét bằng camera hoặc ảnh; kết thúc đợt thì tài sản chưa quét ghi "Thiếu".
- **Lịch sử**: ai làm gì, lúc nào.
- **Cài đặt**: tài khoản quỹ và số dư đầu kỳ, danh mục thu / chi / phòng ban / văn phòng / nhóm tài sản, ánh xạ phiếu thu, phân quyền.
- **Nhập dữ liệu:** từ Excel (sổ thu chi, tài sản – có xem trước, bỏ dòng trùng), và **từ tệp JSON của bản Artifact cũ** (chỉ BOD, có xem trước, nhập lại không trùng).
- Giao diện đồng bộ màu CRM, dùng được trên máy tính, iPad và điện thoại. Không tải thư viện từ mạng ngoài.

## Sau khi cập nhật
1. Đăng nhập tài khoản **BOD** → Tài chính & Tài sản → **Cài đặt**: nhập số dư đầu kỳ thật cho 2 tài khoản quỹ CRM tạo sẵn (Quỹ tiền mặt, TK ngân hàng chính, số dư đang là 0 từ 01/01). Thêm tài khoản nếu cần, kiểm tra ánh xạ hình thức thu.
2. Bấm **Đồng bộ phiếu thu** để đưa các phiếu thu đã xác nhận trước đây vào sổ.
3. **Chuyển dữ liệu từ trang Artifact cũ:** dùng tệp `goku-fin-du-lieu-cu.json` gửi kèm, lấy từ trang cũ: 7 tài khoản quỹ và 28 giao dịch, trang cũ chưa có tài sản / license / đề xuất. BOD vào Cài đặt → Nhập dữ liệu từ bản cũ → chọn tệp → xem trước → Nhập.
   - Đã thử nhập vào CRM: đủ 7 tài khoản và 28 giao dịch, số dư khớp.
   - Nhập lại lần nữa không bị trùng.
4. Sau khi nhập, vào Cài đặt → **Ánh xạ phiếu thu** để chọn tài khoản thật cho từng hình thức thu (vd Chuyển khoản → TK NH TCB 5555). Nếu không dùng 2 tài khoản mặc định thì ẩn hoặc xoá chúng.

## Kiểm thử
- 98/98 bài đạt. Bài mới: `test/finance-v56.test.js`, gồm:
  - quyền: Admin / Sales / HCNS bị chặn, cấp quyền riêng;
  - phiếu thu → sổ: đúng tài khoản, sửa, huỷ, đồng bộ lại không trùng;
  - dự kiến tiền về và đợt quá hạn;
  - số dư, báo cáo tháng, số phiếu không trùng, nhập JSON bản cũ.
- Bản offline `Goku_CRM_V5.6.0_Offline.html`: chuyển vai trò sang **Ban giám đốc** hoặc **Kế toán** để thấy menu. Bản offline không quét QR bằng camera được (bản trên máy chủ quét được).
