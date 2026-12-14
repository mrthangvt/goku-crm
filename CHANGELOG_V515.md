# Goku CRM V5.15 – Báo giá cho mọi người được phân quyền · Mẫu báo giá tự điền · Nghiệm thu thiếu · Đợt thanh toán Hoá đơn nháp → Đã thanh toán

> V5.15 cập nhật **5 modul** lên 5.15.0: **Quản trị**, **Cơ hội**, **AI Báo giá**, **Hợp đồng**, **Phiếu thu & Doanh thu**.
> Lõi giữ nguyên. Cấu hình (Google Drive, Zalo OA, AI, Lark, VAPID), `.env`, `data/` và tài khoản giữ nguyên.

## Cách cài (VPS, đang chạy V5.14)
```bash
cd /www/wwwroot/goku-crm
for m in admin deals quotes contracts revenue; do bash deploy/update-module.sh /root/goku-module-$m-5.15.0.zip; done
npm run module:sync
```
- `update-module.sh` tự khởi động lại máy chủ.
- Mọi người tải lại trang (Ctrl+F5).

Đã thử:
- 154/154 bài kiểm thử đạt, có thêm 4 bộ mới cho V5.15. Có 1 bài lịch phòng họp thỉnh thoảng lỗi do thời gian chờ; chạy lại riêng thì đạt.
- Cài 5 gói lên bản V5.14 sạch: trùng khớp bản phát triển.
- Thử giao diện hợp đồng với vai trò Sales, Admin hồ sơ, Kế toán: không lỗi.

## 1. Cơ hội – ai cũng tạo được folder & báo giá (nếu được phân quyền)
- Trước đây chỉ Admin tạo được. Có 2 nguyên nhân:
  - Máy chủ chỉ cho một danh sách vai trò cố định.
  - Tệp **mẫu báo giá** công ty tải lên chỉ Admin (và người tải lên) mở được. Sales khác không dựng được file nên lỗi.
- Nay: **mọi tài khoản được phân quyền ở Cơ hội** đều tạo / cập nhật được folder & file báo giá trên Drive, kể cả tự động khi cơ hội chuyển sang bước Báo giá.
  - "Được phân quyền" nghĩa là: trong Cấu hình → Phân quyền dữ liệu, mục Cơ hội khác "Không xem" và không đặt "Chỉ xem".
  - Vẫn phải xem được đúng cơ hội đó.
  - Muốn ai không được tạo báo giá: đặt "Chỉ xem" hoặc "Không xem" Cơ hội cho người đó.
- Người làm báo giá tải được tệp mẫu báo giá của công ty mà không cần được chia sẻ qua nhóm Trò chuyện. Chỉ mở được các tệp nằm trong thư viện mẫu, không mở được tệp khác.

## 2. Mẫu báo giá tự điền theo cơ hội
- **Mẫu không có ô giữ chỗ `{{...}}`** (mẫu Goku đưa lên): CRM tự điền ở phần đầu báo giá, phía trên bảng hạng mục, theo các nhãn:

  | Nhãn trong mẫu | Điền gì |
  |---|---|
  | "Kính gửi:" / "Khách hàng:" / "Chủ đầu tư:" | khách hàng |
  | "Dự án:" | tên cơ hội |
  | "Dịch vụ:" | dịch vụ của cơ hội |
  | "Người phụ trách:" / "Kinh doanh:" / "Sales:" / "Người lập:" | tên kinh doanh |
  | "Số báo giá:" | mã Quote |
  | "Ngày:" | ngày lập |
  | "Địa điểm:" | địa điểm |
  | "Người liên hệ:" | người liên hệ |

  - Nhãn có chữ mẫu sau dấu ":" thì thay phần sau dấu ":".
  - Nhãn chỉ có dấu ":" (hoặc "……") thì ghi vào ô bên phải.
  - Tiêu đề bảng và phần chân trang không bị đụng.
- **Tên kinh doanh** = Sales phụ trách cơ hội. Chưa gán Sales thì lấy **người tạo cơ hội**. Có thêm SĐT / email / chức danh nếu CRM biết.
- **Ô giữ chỗ viết kiểu khác** vẫn hiểu: `{{Khách hàng}}`, `{{ten_khach_hang}}`, `{{customer}}`, `{{dịch vụ}}`, `{{ten_kinh_doanh}}`, `{{nhân viên kinh doanh}}`…
- Ô giữ chỗ mới: `{{dich_vu}}`, `{{sales_sdt}}`, `{{sales_email}}`, `{{sales_chuc_danh}}`, `{{nguoi_lien_he}}`.
- Sau khi tạo file, thông báo cho biết các trường đã tự điền theo nhãn.

## 3. Hợp đồng – Nghiệm thu thiếu (giảm trừ)
- Mục "Giá trị hợp đồng & phát sinh nghiệm thu" có 2 nút: **＋ Phát sinh tăng** và **－ Nghiệm thu thiếu**.
- Dòng nghiệm thu thiếu có ô **"Lấy đơn giá & % VAT từ hạng mục báo giá"** để điền nhanh đơn giá và % VAT của hạng mục gốc.
- Bảng tổng hợp tách riêng các dòng: Giá trị HĐ gốc · Phát sinh tăng · **Nghiệm thu thiếu (giảm trừ)** · Chênh lệch · **Tổng HĐ sau nghiệm thu** (trước VAT · VAT · sau VAT).
- **Cách trừ tiền & VAT** (có hướng dẫn ngay trong hợp đồng):
  1. Tiền giảm trước VAT = số lượng thiếu × đơn giá của hạng mục gốc (hoặc nhập thẳng thành tiền).
  2. VAT giảm = tiền giảm × **đúng % VAT của hạng mục gốc**:
     - Mặc định "Theo % VAT HĐ".
     - Hợp đồng **nhập VAT bằng số tiền** thì dùng **tỷ lệ thực = tiền VAT ÷ giá trị HĐ gốc**. Ví dụ: HĐ 200tr, VAT nhập 16tr, thiếu 25tr → VAT giảm 2tr, tổng còn 189tr.
     - Hạng mục KCT / % khác thì chọn đúng % của hạng mục đó.
  3. Làm tròn từng dòng đến đồng.
  4. Phần giảm trừ vào **đợt chưa thu cuối cùng**; các đợt đã có phiếu thu giữ nguyên.
  5. Không được giảm vượt giá trị HĐ, hoặc làm tổng HĐ thấp hơn số tiền đã thu.
  6. Doanh số, KPI, hoa hồng tính theo giá trị sau khi trừ.
  7. Đợt bị giảm chưa xuất hoá đơn thì xuất theo số mới. Đã xuất hoá đơn thì Kế toán lập **hoá đơn điều chỉnh giảm** (cả tiền hàng & thuế).
- **Sửa lỗi:** trước đây hợp đồng nhập VAT bằng số tiền thì VAT **không giảm** khi có dòng giảm "theo HĐ". Nay giảm đúng tỷ lệ.

## 4. Hợp đồng – Đợt thanh toán: Hoá đơn nháp → Chờ thanh toán → Đã thanh toán
Lịch thanh toán trong hợp đồng có thêm cột **"Hoá đơn & thanh toán"** cho từng đợt:

| Trạng thái đợt | Ai bấm | Hệ thống làm gì |
|---|---|---|
| Chưa yêu cầu thanh toán → bấm **"→ Hoá đơn nháp"** | Sales phụ trách / Account / Admin hồ sơ / Kế toán / BOD | Tạo phiếu thu cho đợt (đúng số tiền còn lại của đợt); **báo Kế toán** (thông báo + việc "Xuất hoá đơn nháp & gửi khách xác nhận") |
| **Hoá đơn nháp** → bấm **"✓ Khách đã xác nhận HĐ nháp"** | như trên | Đợt tự sang **Chờ thanh toán**; **báo Kế toán xuất hoá đơn chính thức** (thông báo + việc) |
| **Chờ thanh toán** | Kế toán xuất hoá đơn ở phiếu thu | Hiện số hoá đơn, ngày khách hẹn trả |
| Kế toán tích **"Đã thanh toán"** (ở phiếu thu, danh sách phiếu thu hoặc ngay trên đợt) | Kế toán | Đợt hiện **"Đã thanh toán Đợt 1"**; hợp đồng ghi lịch sử; **báo Sales phụ trách** và Admin hồ sơ; việc xuất hoá đơn tự đóng |

- Tiền về trước khi xuất hoá đơn: Kế toán vẫn tích "Đã thanh toán" được, đợt nhảy thẳng sang "Đã thanh toán".
- Thu một phần thì đợt hiện "Đã thanh toán một phần".
- Đợt chưa có phiếu thu mà Kế toán tích "Đã thanh toán": CRM tạo phiếu đúng số tiền đợt rồi mở cửa sổ xác nhận tiền về.
- Bấm "Hoá đơn nháp" lần nữa không tạo trùng phiếu. Hợp đồng nháp / đã huỷ không chuyển được.

## Tệp thay đổi
- **Mới:**
  - `server/contracts-v515.js`
  - `public/assets/js/v515/invoice-flow.js`
  - `test/contracts-v515.test.js`
  - `test/quote-drive-v515.test.js`
  - `test/quote-label-v515.test.js`
  - `test/acceptance-vat-v515.test.js`
- **Sửa:**
  - `server/quote-drive.js`
  - `server/contracts-v51.js`
  - `public/assets/js/v54/deals.js`
  - `public/assets/js/v55/quotes.js`
  - `public/assets/js/v55/quote-template.js`
  - `public/assets/js/v51/contracts.js`
  - `public/assets/js/v58/contracts-pay.js`
  - `public/assets/js/v32/revenue.js`
  - `public/assets/css/v58-contracts.css`
  - `public/assets/css/v59-period.css`
  - `modules/registry.json`
  - `public/index.html`
  - `public/assets/js/manifest.json`
  - `test/contract-vat-v510.test.js` (theo quy tắc VAT mới)
