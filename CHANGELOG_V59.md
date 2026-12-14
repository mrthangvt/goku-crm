# Goku CRM V5.9 – Nhập / xuất dữ liệu Hợp đồng (Lark Base & Excel)

> V5.9 cập nhật **2 modul** lên 5.9.0: **Hợp đồng** và **Tài chính & Tài sản**. Lõi và các modul khác giữ nguyên. Zalo OA, AI, tài khoản và dữ liệu giữ nguyên.

## Cách cài (bản đang chạy V5.8)
```bash
cd /www/wwwroot/goku-crm
bash deploy/update-module.sh /root/goku-module-contracts-5.9.0.zip
bash deploy/update-module.sh /root/goku-module-finance-5.9.0.zip
npm run module:sync
```
Đã thử cài 2 gói lên một bản V5.8 sạch: kết quả trùng khớp bản phát triển, 121/121 bài kiểm thử đạt.

## Chức năng mới (trang Hợp đồng)
- **Nhập dữ liệu**: chọn tệp **`.base` xuất từ Lark Base**, hoặc **Excel theo mẫu** (có nút tải mẫu).
  - **Xem trước** trước khi nhập:
    - số bản ghi mới / trùng / lỗi theo từng loại: Hợp đồng, Phiếu thu, Khách hàng, Người liên hệ, Cơ hội;
    - giá trị theo năm ký: tổng HĐ, đã thu, chờ thu, còn lại;
    - lọc theo năm ký;
    - danh sách cảnh báo.
  - **Khi bản ghi đã có trong CRM:**
    - **Bỏ qua** (mặc định);
    - **Cập nhật trường còn trống**;
    - **Ghi đè**.
    - Phiếu thu đã xác nhận không bao giờ bị sửa.
  - Tuỳ chọn **Ghi phiếu thu đã thu vào Sổ thu chi** (mặc định bật).
  - **Nhập lại cùng tệp không tạo trùng.** CRM nhớ mã bản ghi Lark; khớp dữ liệu có sẵn theo mã HĐ, MST, SĐT, email, mã Quote (Quote phải cùng khách).
  - **Không gửi thông báo, không tạo việc hàng loạt** cho dữ liệu lịch sử.
  - **Hoàn tác lần nhập gần nhất**: chỉ làm được khi chưa ai sửa các bản ghi vừa nhập.
  - **Quyền nhập:** Admin, BOD, Sales Admin (Admin hồ sơ). Kế toán chỉ xem trước.
- **Xuất Excel**: theo bộ lọc hoặc tất cả hợp đồng được xem.
  - Gồm 3 sheet: Hợp đồng, Lịch thanh toán, Phiếu thu.
  - Định dạng trùng mẫu nhập, nên xuất ra → sửa → nhập lại được.
  - Không xuất hoa hồng cho người không được xem.

## Dữ liệu từ tệp CRM.base của Goku
Tệp này là **toàn bộ Lark Base "CRM"**, không chỉ năm 2026. Đã nhập thử vào một CRM tạm:

| Loại | Nhập được | Ghi chú |
|---|---|---|
| Hợp đồng | 491 | 2022: 3 · 2023: 64 · 2024: 138 · 2025: 106 · 2026: 75 · chưa có ngày ký: 105 |
| Phiếu thu | 746 | 7 phiếu không gắn hợp đồng nào nên bỏ qua |
| Khách hàng | 556 mới | 6 trùng với khách đã có |
| Người liên hệ | 560 | |
| Cơ hội | 920 | |

**Năm 2026:**
- **Tổng HĐ 26.235.357.400 đ:** gồm phát sinh +/-, nên cao hơn số "Giá sau VAT" gốc của Lark (26.178.432.400 đ) đúng 56.925.000 đ (7 HĐ có phát sinh).
- **Đã thu 12.483.586.667 đ:** khớp Lark.
- **Còn lại 13.776.394.733 đ:** Lark ghi 13.751.770.733 đ vì cộng cả số âm của 2 HĐ thu thừa (QUOTE3539, QUOTE3604: −24.624.000 đ); CRM tính số còn lại của mỗi HĐ tối thiểu bằng 0.

**Kết quả khác:**
- Không phát sinh việc hay thông báo nào.
- Nhập lại lần 2 không ghi thêm gì.
- Trang Hợp đồng với khoảng 500 HĐ vẫn mở nhanh.

## Cần làm TRƯỚC khi nhập thật
1. **Tạo tài khoản CRM đúng họ tên** cho những người có trong Lark mà CRM chưa có. Có 12/17 tên chưa khớp, ví dụ: Nguyễn Đức Anh Minh, Lương Thị Quí Lành, Phạm Thị Thuý Hồng, Võ Như Quỳnh, Vũ Tuấn Anh, Nguyễn Lê Long Vân, Chu Quốc Thắng. Danh sách đủ trong báo cáo Excel. Nếu không tạo, tên vẫn được giữ dạng chữ nhưng Sales đó không thấy HĐ của mình.
2. **Kiểm tra Sổ thu chi tháng 10/2026.** Phiếu thu có ngày trước ngày số dư đầu kỳ của tài khoản quỹ vẫn hiện trong sổ nhưng **không cộng vào số dư** (số dư đầu kỳ đã gồm khoản đó). Các tài khoản quỹ nhập từ trang Tài chính cũ có số dư đầu kỳ từ 01/10/2026. Trang cũ đã có các dòng "Tổng hợp T10/2026 từ file Excel", nên phiếu thu tháng 10 từ Lark có thể bị **trùng** với các dòng tổng hợp này. Nếu thấy trùng: hoặc bỏ dòng tổng hợp cũ, hoặc khi nhập **tắt** "Ghi phiếu thu vào Sổ thu chi".
3. **Xem báo cáo `Bao_cao_du_lieu_Lark_CRM.xlsx`** để xử lý các cảnh báo:
   - 105 HĐ chưa có ngày ký;
   - 63 HĐ có tổng các đợt khác tổng HĐ (CRM giữ % đợt);
   - 42 HĐ có VAT hỗn hợp: giữ đúng tiền thuế, nhưng khi sửa HĐ phải chọn lại VAT;
   - 2 mã HĐ trùng (QUOTE2854, QUOTE3179);
   - 4 HĐ không có mã;
   - 7 phiếu thu không gắn HĐ.
4. **Sau khi nhập:** các đợt chưa có căn cứ tính hạn (V5.8) hiện "Chưa hẹn ngày" (khoảng 18 tỷ còn phải thu của mọi năm). Sales Admin bổ sung điều khoản dần cho các HĐ còn nợ.

## Cách nhập
Đăng nhập Admin / BOD / Sales Admin → Hợp đồng → **Nhập dữ liệu** → chọn `CRM.base` → xem trước, kiểm tra số liệu → **Nhập**.

Chi tiết ánh xạ từng trường Lark → CRM: `docs/IMPORT_LARK_BASE.md` (gửi kèm).
