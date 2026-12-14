# Goku CRM V5.19 – Modul Hợp đồng (+ Doanh thu)

Gói: `goku-module-contracts-5.19.0.zip` và `goku-module-revenue-5.19.0.zip` (cài cả hai; lõi không đổi).

## Trang Hợp đồng
1. **Cột Account** (sau Sales). Lấy theo thứ tự: Account ghi trên hợp đồng → Account của cơ hội → Account của dự án gắn với hợp đồng / cơ hội. Ô tìm kiếm cũng tìm theo tên Account.
2. **Cột Loại dự án:** *Có hoá đơn* / *Không hoá đơn* (hợp đồng "không ký HĐ – thanh toán cá nhân" cũng là Không hoá đơn). Trong ngăn kéo hợp đồng có thêm ô chọn **Account phụ trách**, và ô "Hoá đơn" được đổi tên thành **Loại dự án** (Có hoá đơn / Không hoá đơn).
3. **Bộ lọc nhiều điều kiện kiểu Lark** (nút ⚲ Bộ lọc): "Thoả mãn TẤT CẢ / BẤT KỲ điều kiện sau", mỗi điều kiện = Trường + Phép so sánh + Giá trị.
   - Trường: Mã HĐ, Quote, Khách hàng, Tên dự án, Loại dự án, Hình thức, Sales, Account, Trạng thái, Hồ sơ · Kế toán, Hồ sơ hoàn thiện, Ngày ký / bắt đầu / kết thúc / tạo, Giá trị trước VAT, Sau VAT, Đã thu, **Số tiền còn lại**, Quá hạn thanh toán, Tiến độ thu (%).
   - Phép so sánh theo kiểu dữ liệu: chứa / không chứa / là / không là / trống / không trống; = ≠ > ≥ < ≤; trước / sau…
   - Nút **Còn công nợ** = điều kiện *Số tiền còn lại > 0*. Số tiền còn lại = Sau VAT − Đã thu (hợp đồng Đã huỷ tính 0).
   - Điều kiện chưa nhập đủ bị bỏ qua, danh sách không bị trống khi đang gõ.
   - Các thẻ số liệu phía trên (Giá trị, Đã thu, Còn phải thu…) và "Xuất Excel" theo đúng danh sách đang lọc.
4. **Sắp xếp** (nút ⇅ Sắp xếp): tối đa 3 tiêu chí. Ngày ký **từ xa đến gần** (cũ → mới) hoặc **từ gần đến xa** (mới → cũ); cũng sắp theo Còn lại, Đã thu, Sau VAT, Sales, Account, Khách hàng… Ô trống luôn xuống cuối.
5. Bộ lọc và sắp xếp được **nhớ theo từng tài khoản** trên trình duyệt. Trang vẫn có bộ lọc năm/quý/tháng ở trên; khi đang lọc mà năm chưa là "Tất cả" sẽ có gợi ý nút *Xem tất cả năm* để tìm công nợ mọi năm.

## Kỹ thuật
- `public/assets/js/v519/contracts-filter.js` (modul Hợp đồng): lõi lọc/sắp xếp là hàm thuần; `test/contracts-v519.test.js` (10 bài).
- `public/assets/js/v32/revenue.js` (modul Doanh thu): thêm 2 cột, ô Account, gọi `G.contractFilter`.
- Bản cài thiếu một trong hai modul vẫn chạy (không có bộ lọc / không có cột mới).
