# Goku CRM V5.9.1 – Lọc theo thời gian & khớp số liệu Lark

> Bản vá 2 modul: **Phiếu thu & Doanh thu** (revenue 5.9.1) và **Hợp đồng** (contracts 5.9.1). Cài lên bản V5.9 đang chạy. Lõi và các modul khác giữ nguyên.

## Cách cài
```bash
cd /www/wwwroot/goku-crm
bash deploy/update-module.sh /root/goku-module-revenue-5.9.1.zip
bash deploy/update-module.sh /root/goku-module-contracts-5.9.1.zip
npm run module:sync
```
- Nên cài **cả 2 gói**: bộ lọc thời gian nằm trong gói revenue.
- Sau khi cài: mọi người tải lại trang. Anh vào Hợp đồng → **Nhập dữ liệu** → chọn lại **CRM.base** → bấm Nhập để cập nhật số liệu đã nhập bằng bản 5.9.0. Ô "Cập nhật số liệu từ Lark" đã được chọn sẵn.
  - Lần nhập lại này không tạo trùng, không đụng phiếu thu đã xác nhận, không ghi trùng sổ thu chi và không tạo việc / thông báo.

## 1. Bộ lọc thời gian
- **Trang Hợp đồng** (lọc theo ngày ký):
  - Chọn **Năm** (mặc định năm hiện tại), "Tất cả", hoặc "Chưa có ngày ký"; xem chi tiết theo **Quý / Tháng / Khoảng ngày**.
  - Mọi số tổng, các chip luồng hồ sơ / kế toán, danh sách, khối Công nợ và Xuất Excel đều theo kỳ đang chọn.
  - Có dòng nhắc công nợ của hợp đồng trước kỳ, ví dụ "Còn 1.985.753.400 đ của 25 HĐ trước kỳ". Bấm **Xem kèm** để đưa các hợp đồng đó vào danh sách.
  - Khối Công nợ có thêm công tắc "Mọi năm".
- **Trang Phiếu thu** (lọc theo ngày thu tiền):
  - Chọn năm / quý / tháng / khoảng ngày, kèm 12 ô **T1 → T12** có tổng tiền đã thu từng tháng.
  - Số tổng và Xuất Excel theo kỳ đang chọn.
- CRM nhớ kỳ đã chọn của từng người.

## 2. Số liệu khớp Lark
- **Thẻ giá trị hợp đồng** tách 3 phần: **HĐ gốc** (đúng "Giá sau VAT" Lark), **Phát sinh**, **Tổng sau phát sinh** (đúng "Giá trị nghiệm thu thực tế" Lark). Khớp từng hợp đồng trên cả 491 hợp đồng.
- **Khách trả thừa:** hiển thị riêng phần thu thừa, không làm tròn về 0. Số tổng có Còn phải thu, Thu thừa và **Còn lại ròng** (= số Lark). Phần thu thừa không tạo nhắc nợ.
- **Năm 2026 sau khi nhập lại** (khớp 100% với Lark):
  - HĐ gốc 26.178.432.400 đ;
  - phát sinh 56.925.000 đ;
  - đã thu 12.483.586.667 đ;
  - còn lại ròng 13.751.770.733 đ.
- **Các năm khác:** 2023, 2025 và nhóm "chưa có ngày ký" khớp 100%. 2022 và 2024 chỉ lệch ở cột đã thu / còn lại, vì 2 cặp hợp đồng trùng mã **QUOTE3179** và **QUOTE2854** bị Lark đếm phiếu thu chéo nhau. Hai cặp này cần kiểm tra và huỷ bản thừa.
- **Bảng "Đối chiếu Lark"** theo từng năm, có trên trang Hợp đồng (nút "≡ Đối chiếu Lark"), trong màn xem trước và sau khi nhập.

## 3. Chọn nhầm tệp
Chọn nhầm tệp báo cáo khi nhập thì CRM báo "Tệp này không phải tệp nhập theo mẫu" thay vì hiện 491 lỗi. Tệp báo cáo mới cũng ghi rõ "KHÔNG DÙNG TỆP NÀY ĐỂ NHẬP".

## Lưu ý
- **Kame/QUOTE3305:** trên Lark, giá trị nghiệm thu thực tế bị tính không có thuế, nên dòng phát sinh trong CRM mang VAT âm để khớp Lark. Nên sửa lại trên Lark.
- **Hợp đồng VAT hỗn hợp:** 44 hợp đồng có ô VAT thêm lựa chọn "Giữ x% (VAT hỗn hợp, nhập từ Lark)" để không bị đổi khi lưu.

## Kiểm thử
- 130 bài kiểm thử đạt.
- Đã cài thử lên một bản V5.9 có sẵn dữ liệu nhập bằng 5.9.0, rồi nhập lại: cập nhật đủ 491 hợp đồng, không phát sinh trùng.
