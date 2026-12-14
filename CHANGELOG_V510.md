# Goku CRM V5.10 – Google Drive báo giá, VAT nhập số tiền, thanh cuộn ngang Hợp đồng

> V5.10 cập nhật **5 modul** lên 5.10.0: **Quản trị** (cấu hình Google Drive), **Cơ hội**, **AI Báo giá**, **Hợp đồng**, **Phiếu thu & Doanh thu**. Lõi và các modul khác giữ nguyên. Zalo OA, AI, Lark, tài khoản và dữ liệu giữ nguyên.

## Cách cài (bản đang chạy V5.9.1)
```bash
cd /www/wwwroot/goku-crm
bash deploy/update-module.sh /root/goku-module-admin-5.10.0.zip      # cài TRƯỚC: phần máy chủ Google Drive
bash deploy/update-module.sh /root/goku-module-deals-5.10.0.zip
bash deploy/update-module.sh /root/goku-module-quotes-5.10.0.zip
bash deploy/update-module.sh /root/goku-module-contracts-5.10.0.zip
bash deploy/update-module.sh /root/goku-module-revenue-5.10.0.zip
npm run module:sync
```
- Quay lại bản trước: `npm run module:rollback -- admin` (hoặc `deals`, `quotes`, `contracts`, `revenue`).
- Đã thử cài 5 gói lên một bản V5.9.1 sạch: kết quả trùng khớp bản phát triển, 134/134 bài kiểm thử đạt.

## 1. Google Drive báo giá (Cơ hội)
**Admin cấu hình một lần** ở Cấu hình hệ thống → thẻ **Tích hợp & AI** → **Google Drive báo giá**:
- Nhập Client ID, Client Secret. Secret được mã hoá, không bao giờ gửi xuống trình duyệt.
- Tài khoản Drive dùng chung: mặc định `goku.kinhdoanh@gmail.com`. Đăng nhập bằng tài khoản khác sẽ bị từ chối.
- Tên thư mục gốc: mặc định `Goku - Báo giá`.
- Hai tuỳ chọn:
  - tạo thêm thư mục riêng cho từng Quote (mặc định tắt);
  - tự tạo file khi Cơ hội chuyển sang bước **Báo giá** (mặc định bật).
- Bấm **Kết nối Google Drive**. Nút **Kiểm tra / tạo thư mục** dùng để thử. Có nhật ký 30 lần gần nhất.

**Cấu trúc trên Drive:** `Goku - Báo giá / 2026 / QUOTE3801 - Kusto Home - Tên cơ hội.xlsx`

**Trong hồ sơ Cơ hội** (mục Tài liệu):
- chọn mẫu báo giá (thư viện mẫu AI Báo giá) → **📁 Tạo folder & báo giá**;
- CRM tự điền **Link báo giá** của cơ hội và ghi chú vào lịch sử;
- có nút Mở file, Mở thư mục, ⬇ Tải Excel.

**Nội dung file:**
- Nếu cơ hội có bản nháp AI Báo giá, lấy các hạng mục của bản nháp đó.
- Nếu không, lấy các dịch vụ và giá trị đã nhập ở cơ hội.
- Cửa sổ xuất của AI Báo giá có thêm nút **☁ Lưu lên Google Drive**.

**Bấm lại:**
- Nút đổi thành **↻ Cập nhật file báo giá**: ghi đè đúng file cũ, **giữ nguyên link**, Drive vẫn lưu bản cũ trong Lịch sử phiên bản.
- Bấm nhiều lần, hoặc nhiều người cùng bấm, vẫn chỉ có 1 file.
- File đã bị xoá trên Drive thì CRM tạo lại.
- Cơ hội đang có link báo giá khác (không phải Drive) thì CRM hỏi trước khi thay.

**Quyền:**
- Người tạo phải xem được cơ hội đó, và thuộc Sales, Account, BOD, Admin hoặc Admin hồ sơ.
- CRM dùng quyền `drive.file`, nên chỉ thấy các thư mục và file do CRM tạo, không đọc được tài liệu khác trong Drive.

## 2. Hợp đồng – nhập VAT bằng số tiền
- Ô **Thuế VAT** có thêm lựa chọn **✎ Nhập số tiền VAT…**. Khi chọn, ô "Tiền VAT (tự nhập)" hiện ra, điền sẵn số đang tính theo % để sửa.
- Tổng sau VAT, lịch thanh toán, công nợ, bản in dùng **đúng số tiền đã nhập**. Đã kiểm tra 20.000 trường hợp ngẫu nhiên khớp từng đồng với máy chủ.
- Dòng phát sinh có VAT riêng vẫn cộng thêm như cũ.
- Chọn lại 8% / 10%… thì bỏ số tự nhập.
- Nhập lại từ Lark có thay tiền thuế thì dùng số của Lark.

## 3. Hợp đồng & Phiếu thu – thanh cuộn ngang luôn ở đáy màn hình
- Trên máy tính (màn hình rộng từ 901px), bảng rộng hơn màn hình có **thanh cuộn ngang dính ở đáy cửa sổ**, không cần kéo xuống cuối danh sách.
- Kéo con trượt, bấm vào rãnh, hoặc lăn chuột trên thanh để xem ngang.
- Điện thoại / iPad vẫn vuốt ngang như cũ.

## Lưu ý
- Thư mục `Goku - Báo giá` do CRM tự tạo. Thư mục cùng tên tạo tay trước đây CRM không thấy (quyền `drive.file`). Nên đổi tên thư mục cũ, hoặc chuyển file cũ vào thư mục CRM tạo.
- Thư mục năm lấy theo năm tạo file lần đầu. Cập nhật file sau đó vẫn giữ chỗ cũ.
- Bản offline không kết nối Drive, chỉ có nút Tải Excel.
- Phần Google Drive mới thử với máy chủ Google giả lập. Lần đầu dùng thật, anh tạo thử 1 cơ hội trước.
