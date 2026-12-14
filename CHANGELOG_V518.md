# Goku CRM V5.18 – Hợp đồng: nhập VAT bằng số tiền ở dòng nghiệm thu · 2 nút hoá đơn ở từng đợt thanh toán

> V5.18 cập nhật **1 modul** lên 5.18.0: **Hợp đồng**. Lõi và các modul khác giữ nguyên.
> Cấu hình (Google Drive, Zalo OA, AI, Lark, VAPID), `.env`, `data/` và tài khoản giữ nguyên.

## Cách cài (VPS, đang chạy V5.17)
```bash
cd /www/wwwroot/goku-crm
bash deploy/update-module.sh /root/goku-module-contracts-5.18.0.zip
npm run module:sync
```
- `update-module.sh` tự khởi động lại máy chủ.
- Mọi người tải lại trang (Ctrl+F5).

Đã thử:
- 158/158 bài kiểm thử đạt, có thêm bộ `contracts-v518`.
- Cài gói lên bản V5.17 sạch: trùng khớp bản phát triển.
- Thử trên trình duyệt với vai trò Admin hồ sơ, Sales, Kế toán: không lỗi.

## 1. Nghiệm thu thiếu / phát sinh – chọn "Khác…" là nhập số tiền VAT
- Ở ô VAT của từng dòng, lựa chọn **"Khác… (số tiền)"** nay mở ô **nhập thẳng số tiền VAT** (đồng), thay cho ô nhập % trước đây.
- Khi vừa chọn "Khác…", ô tự điền sẵn số VAT đang tính để anh/chị sửa lại cho đúng (ví dụ theo hoá đơn điều chỉnh).
- CRM dùng **đúng số tiền đã nhập**, không tính lại theo %. Tiền VAT, Sau VAT của dòng và bảng tổng hợp đổi ngay khi gõ.
- Đổi "Thành tiền" sau đó thì số tiền VAT đã nhập vẫn giữ nguyên.
- Tiền VAT phải từ 0 đến không quá thành tiền trước VAT của dòng.
- Áp dụng cho cả dòng **Nghiệm thu thiếu** và **Phát sinh tăng**. Các mức 0% / 5% / 8% / 10% và "Theo % VAT HĐ" giữ như cũ.
- Dòng cũ đang có % lẻ (ví dụ dữ liệu nhập từ Lark) hiển thị thành số tiền tương ứng; không sửa gì thì giá trị giữ nguyên.
- Lịch sử phát sinh ghi rõ "VAT 1.234.567 đ" cho dòng nhập bằng số tiền.

## 2. Mỗi đợt thanh toán có 2 nút hoá đơn
Cột **"Hoá đơn & thanh toán"** trong lịch thanh toán của hợp đồng nay luôn hiện 2 nút cho từng đợt chưa thanh toán:

| Nút | Khi bấm |
|---|---|
| **Báo Kế toán xuất hoá đơn nháp** | Tạo phiếu thu của đợt (đúng số tiền còn lại); Kế toán nhận thông báo + việc lập hoá đơn nháp gửi khách. Đợt chuyển sang "Hoá đơn nháp". |
| **Xuất hoá đơn chính thức** | Kế toán nhận thông báo + việc "Xuất hoá đơn chính thức". Đợt chuyển sang "Chờ thanh toán". |

- **Xuất hoá đơn chính thức** bấm được ở cả hai trường hợp:
  - đợt đang ở "Hoá đơn nháp" (khách đã đồng ý bản nháp) – thay cho nút "✓ Khách đã xác nhận HĐ nháp" trước đây;
  - đợt **chưa yêu cầu gì** – báo Kế toán xuất hoá đơn chính thức ngay, không qua bước nháp.
- Sau khi đã báo, nút đổi thành **"Nhắc Kế toán xuất hoá đơn chính thức"**: bấm để gửi nhắc lại, không tạo thêm phiếu.
- Với tài khoản **Kế toán**, nút "Xuất hoá đơn chính thức" ở đợt đang chờ sẽ mở phiếu thu để nhập số hoá đơn và ngày xuất.
- Khi Kế toán đã xuất, đợt hiện "✓ Đã xuất hoá đơn chính thức số …".
- Hợp đồng còn ở trạng thái **Nháp** hoặc **Đã huỷ**: 2 nút vẫn hiện nhưng mờ, rê chuột để xem lý do. (Trước đây nút bị ẩn hẳn nên khó biết vì sao không bấm được.)
- Hợp đồng không xuất hoá đơn: chỉ có 1 nút "Yêu cầu thanh toán (không hoá đơn)".
- Người bấm được: Sales phụ trách, Account / PM của dự án, Admin hồ sơ, Kế toán, BOD, Quản trị (như V5.15, máy chủ kiểm tra).
- Ô tích "Đã thanh toán" của Kế toán và các bước tự động phía sau giữ nguyên.

## Tệp thay đổi
- **Mới:**
  - `test/contracts-v518.test.js`
- **Sửa:**
  - `server/contracts-v51.js`
  - `server/contracts-v515.js`
  - `public/assets/js/v51/contracts.js`
  - `public/assets/js/v58/contracts-pay.js`
  - `public/assets/js/v515/invoice-flow.js`
  - `public/assets/css/v58-contracts.css`
  - `modules/registry.json`
  - `public/index.html`
  - `public/assets/js/manifest.json`
  - `test/contracts-v515.test.js` (theo câu chữ mới của lịch sử)

---

## Bản Hoàn chỉnh V5.18 (đóng gói cho DEV)

- Nâng **lõi lên 5.18.0**, đồng bộ `package.json`, `package-lock.json`, `boot.js`.
- Gỡ link Google Fonts (Open Sans) khỏi `public/index.html` và `scripts/build-offline.py`; font Be Vietnam Pro chạy hoàn toàn từ máy chủ (không gọi ra ngoài).
- Thêm `docs/DEV_HANDOVER.md` (tài liệu bàn giao) và con trỏ ở đầu `README.md`.
