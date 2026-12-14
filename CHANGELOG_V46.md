# Goku CRM V4.6 – Mục tiêu kinh doanh & KPI, hoa hồng theo chính sách, hồ sơ thanh toán nhiều bước

## 1. Mục tiêu kinh doanh trong Tổng quan
- **Quản trị / Sales Director** (Kế toán chỉ xem) có thêm khối **Kế hoạch doanh số năm**, gồm 5 thẻ:
  1. **Kế hoạch công ty:** dựng theo file "Kế hoạch mục tiêu doanh số 2026".
     - KPI mục tiêu tháng và quý, KPI thử thách (% mục tiêu).
     - Brand → dịch vụ: tỷ trọng, giá trị HĐ trung bình, số HĐ dự kiến.
     - Có dòng thực đạt và % đạt từng tháng.
     - Chỉnh trực tiếp trong bảng, có nút "Chia đều 12 tháng".
     - Nút **Nạp kế hoạch mẫu 2026** nạp đúng số liệu file anh gửi: 20 tỷ, thử thách 125%; Kame 20% / Goku 80%; Thành 35%, Thắng 35%, Sỹ 10%, Hồng 10%.
  2. **Phân bổ theo nhân sự:** tỷ trọng từng người, gắn tài khoản CRM, tỷ trọng brand / dịch vụ riêng. Tự tính mục tiêu năm, tháng, quý.
  3. **KPI từng Sales:** thực đạt / mục tiêu từng tháng, tô màu theo mức hoa hồng (dưới 80%, đạt KPI, trên 100%).
  4. **Chính sách hoa hồng:** bảng như file "Chính sách hoa hồng Sale".
     - New deal 9 / 10 / 11%, Renewal 6 / 7 / 8%, Cross-selling 7 / 8 / 9%, GĐ 1,5%.
     - Tái ký trong 9 tháng tính Renewal.
     - Chỉ Quản trị sửa.
  5. **Mục tiêu Marketing:** doanh số cần đến từ Lead MKT (% tuỳ chỉnh), số khách cần chốt, số Lead cần có, ngân sách theo chi phí/Lead, theo brand và tháng. Nút **Áp dụng** tạo mục tiêu tháng cho Phòng Marketing.
- **Sales** chỉ thấy phần của mình:
  - mục tiêu năm, mục tiêu tháng, đã đạt, % so với mục tiêu luỹ kế;
  - mức hoa hồng tháng đang áp dụng và số doanh số còn thiếu để lên mức kế tiếp;
  - hoa hồng của mình trong tháng.
- **Phòng Marketing → Mục tiêu:** có khối "Mục tiêu theo kế hoạch doanh số". Trưởng phòng bấm cập nhật để mục tiêu MKT bám theo kế hoạch kinh doanh.

## 2. Hoa hồng tính tại máy chủ, không nhìn chéo
- **Doanh số tính HH** = giá trị HĐ trước VAT (đã trừ chiết khấu) − refund.
- **Tháng ghi nhận doanh số:** tháng ký HĐ (bản cứng / scan) hoặc tháng tạm ứng đợt 1, lấy mốc sớm hơn.
- **Tỷ lệ** = mức đạt KPI tháng × loại job.
  - Loại job tự nhận diện: New deal / Renewal (≤ 9 tháng); Cross-selling chọn trên hợp đồng.
  - Mức đạt KPI xét theo KPI cá nhân hoặc KPI tổng công ty (cài trong chính sách).
- **Tiền hoa hồng** chi theo tiền thực tế về công ty.
- **Hoa hồng Marketing** cũng trừ refund. Có thêm "% MKT riêng" theo từng hợp đồng.
- **Ai xem được gì:**
  - Sales chỉ xem hoa hồng của mình.
  - Sales Director xem phần 1,5% GĐ của mình.
  - Marketing chỉ xem hoa hồng Marketing.
  - Quản trị không xem số tiền hoa hồng từng người, chỉ cài chính sách.
  - Kế toán xem để chi trả (tắt được). Chỉ Kế toán ghi nhận chi hoa hồng.

## 3. Hợp đồng
- **Giá trị:** giá trị trước chiết khấu → chiết khấu → giá trị HĐ trước VAT → VAT → tổng.
  - Refund ghi riêng, không đổi giá trị hoá đơn, chỉ trừ khi tính doanh số / hoa hồng.
  - Tính lại ngay khi đang gõ.
- **Lịch thanh toán:**
  - Đã sửa lỗi "Thêm đợt không ra trường": bảng bị CSS ép chiều cao về 0.
  - Mỗi đợt nhập % hoặc số tiền (tự quy đổi), hạn dự kiến, điều kiện thanh toán.
  - Mẫu chia đợt: 100 / 50-50 / 30-70 / 30-40-30 / 40-30-30 / 50-30-20, tự gợi ý ngày.
  - Mỗi đợt có hạn sinh việc "Đến hạn thu" cho Admin hồ sơ. Trợ lý nhắc trước 3 ngày và khi quá hạn.
- **Bố cục hoa hồng mới:**
  - Dòng tiêu đề "Hoa hồng (chỉ tính trên tiền đã thu, trước VAT, đã trừ chiết khấu & refund)".
  - Hàng chọn: Loại job · Marketing phụ trách · % MKT riêng.
  - Thẻ số liệu gọn một dòng, không xuống dòng.
- **Dự án không ký hợp đồng:**
  - Hình thức "Không ký HĐ – thanh toán cá nhân": mã TT-…, mặc định không VAT, không bước hoá đơn, trạng thái "Đã chốt".
  - Doanh số ghi nhận khi tiền về.
- VAT hợp đồng lấy theo hạng mục dịch vụ của Quote, sửa lỗi VAT = 0 khi Quote có nhiều mức VAT.

## 4. Phiếu thu = hồ sơ thanh toán nhiều bước
- **Các bước:**
  - ① Hoá đơn nháp: ngày gửi, link, **ngày CĐT hẹn xác nhận** (nút +3 / +5 / +7 / +10 ngày).
  - ② CĐT xác nhận hoá đơn.
  - ③ Xuất hoá đơn: số, ngày, link lưu trữ, **đính kèm tệp hoá đơn**.
  - ④ Kế toán xác nhận tiền về: **chỉnh ngày tiền về thực tế**, số chứng từ.
- Có thanh tiến trình bước, nhật ký hồ sơ, cột "Hồ sơ" trong danh sách phiếu thu.
- **Việc tự sinh và nhắc nhở:**
  - Kế toán: "Xuất hoá đơn nháp & gửi khách".
  - Admin hồ sơ: "Nhắc CĐT xác nhận hoá đơn" đúng ngày hẹn. Trợ lý nhắc qua Goku Bell 1 ngày trước, đúng ngày và khi quá hẹn.
  - Việc "Kiểm tra tiền về" của Kế toán chỉ giao sau khi đã xuất hoá đơn, hoặc ngay nếu phiếu không xuất hoá đơn.
- **Quyền:** Kế toán được cập nhật các bước hoá đơn và ngày tiền về, nhưng không sửa số tiền / hợp đồng (máy chủ kiểm tra).
- Doanh thu, hoa hồng và "Đã thu tháng" tính theo ngày tiền về thực tế.

## 5. Kiểm thử
- `npm test` chạy 36 bài và đều đạt. Bài mới `test/finance-v46.test.js` kiểm tra:
  - quyền lập kế hoạch;
  - lọc phân bổ theo Sales;
  - chiết khấu / refund;
  - việc nhắc theo đợt;
  - các bước hoá đơn và quyền Kế toán;
  - tỷ lệ theo KPI (180% → 11%, 100% Renewal → 7%);
  - GĐ 1,5%;
  - Quản trị / MKT / Sales khác không xem được;
  - hoa hồng MKT trừ refund;
  - chi hoa hồng chỉ Kế toán;
  - dự án không HĐ;
  - nhắc việc hằng ngày.

## Triển khai
- Giống bản trước, thư mục mới `/www/goku-crm-v46`.
- Lịch nhắc chạy 08:00 mỗi sáng, đổi bằng `REMINDER_TIME`, tắt bằng `REMINDERS_ENABLED=0`.
- Lịch sử chi hoa hồng cũ (do Admin nhập trước đây) vẫn giữ, từ nay chỉ Kế toán xem và ghi.

---

# V4.6.1 – Mục tiêu doanh số: tự nhập số, giao diện CRM, biểu đồ

- **Bỏ số liệu mẫu:** không còn nút "Nạp kế hoạch mẫu", không tự điền brand / dịch vụ. Quản trị / Sales Director tự nhập toàn bộ ở thẻ **⚙ Thiết lập mục tiêu**, gồm 4 khối:
  1. Mục tiêu công ty: KPI năm, % thử thách, 12 tháng theo quý, nút chia đều.
  2. Cơ cấu brand & dịch vụ (tuỳ chọn).
  3. Phân bổ cho nhân viên: chọn tài khoản CRM, tỷ trọng, tỷ trọng brand riêng.
  4. Thông số Marketing.
  - Có tổng kiểm tra tự động (chênh KPI năm, tổng tỷ trọng). Bấm Lưu mới áp dụng.
- **Giao diện theo thiết kế CRM, không theo bảng Excel:**
  - Thẻ số liệu, thẻ theo quý, nút chuyển **📊 Biểu đồ / ☰ Bảng** (ghi nhớ lựa chọn).
  - Biểu đồ cột theo tháng: cột = đạt được, vạch đậm = mục tiêu, vạch nhạt = thử thách; di chuột xem chi tiết.
  - Thanh ngang theo nhân viên, có mốc 80% / 100% KPI, xem theo Tháng / Quý / Năm.
  - Cột chồng theo brand cho mục tiêu Marketing.
  - Bảng dạng dọc gọn, không phải kéo ngang.
- **Sửa lỗi chuyển thẻ chậm:**
  - Nguyên nhân: nút vừa bấm còn giữ con trỏ nên khối không vẽ lại cho tới lần đồng bộ kế tiếp (tới 10 giây).
  - Nay chuyển thẻ tức thì (~0,1 giây).
- **Sửa lỗi số tiền định dạng (1.000.000) bị đọc thành 0** khi lưu kế hoạch.
