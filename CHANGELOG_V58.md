# Goku CRM V5.8 – công nợ theo điều khoản thanh toán

> V5.8 cập nhật **3 modul** lên 5.8.0: **Hợp đồng**, **Phiếu thu & Doanh thu**, **Tài chính & Tài sản**. Lõi và các modul khác giữ nguyên, không cần cập nhật toàn bộ. Zalo OA, AI, tài khoản và dữ liệu giữ nguyên.

## Cách cài trên VPS (bản đang chạy V5.7)
```bash
cd /www/wwwroot/goku-crm
bash deploy/update-module.sh /root/goku-module-contracts-5.8.0.zip
bash deploy/update-module.sh /root/goku-module-revenue-5.8.0.zip
bash deploy/update-module.sh /root/goku-module-finance-5.8.0.zip
npm run module:sync
```
- Quay lại bản trước: `npm run module:rollback -- contracts` (hoặc `revenue`, `finance`).
- Cài xong, mọi người tải lại trang CRM.
- Đã thử cài 3 gói lên một bản V5.7 sạch: kết quả trùng khớp bản phát triển, 117/117 bài kiểm thử đạt.

## 1. Hai loại ngày độc lập cho mỗi đợt thanh toán
- **Ngày đến hạn theo HĐ**:
  - Hệ thống **tự tính** = ngày mốc + số ngày thanh toán, theo căn cứ Sales Admin chọn.
  - **Giữ nguyên khi khách chậm trả** để tính quá hạn.
  - Sales không sửa được.
- **Ngày dự kiến tiền về**:
  - Sales / Account cập nhật theo xác nhận của khách, kèm **mức độ tin cậy** (Cao · Trung bình · Thấp · Chưa xác định) và ghi chú.
  - Có **lịch sử mọi lần thay đổi**.
  - Khi chưa nhập: lấy tạm ngày đến hạn, mức "Chưa xác định".
- **Ví dụ:** "Đến hạn HĐ 15/11 · Khách hẹn 25/11". Đến 25/11 chưa thu thì vẫn báo **quá hạn 10 ngày**. Ngày 25/11 chỉ dùng cho dự báo tiền về.

## 2. Sales Admin chọn mốc tính hạn
- Trong hợp đồng → **Lịch thanh toán & công nợ** → **Điều khoản thanh toán**. Mỗi đợt có:
  - tên đợt, % hoặc số tiền;
  - **căn cứ tính hạn**;
  - **số ngày thanh toán**;
  - cách tính: ngày lịch, hoặc ngày làm việc (bỏ T7, CN);
  - điều khoản ghi theo HĐ.
- Có mẫu chia đợt nhanh: 100, 50/50, 30/70, 30/40/30…
- **Các căn cứ:** ngày ký HĐ, ngày ghi trên HĐ, ngày khách nhận đủ hồ sơ, ngày khách nhận ĐNTT, ngày lập ĐNTT, ngày ký BBBG, ngày ký BBNT/NTTL, ngày xuất hoá đơn, ngày khác.
- **Mốc chứng từ** nhập một lần cho cả hợp đồng: ngày ký, ngày ghi HĐ, nhận đủ hồ sơ, lập / nhận ĐNTT, bàn giao và nghiệm thu (dự kiến và thực tế).
- **Chỉ tính hạn khi đã có ngày mốc.** Chưa có thì đợt ở trạng thái **"Chờ mốc"** (có hiện hạn dự kiến nếu đã có ngày dự kiến).
- **Ví dụ Job A, đợt 1:** HĐ 03/11, lập ĐNTT 05/11, nhận đủ hồ sơ 09/11, thời hạn 7 ngày.
  - Căn cứ "nhận đủ hồ sơ" → đến hạn **16/11**.
  - Chọn căn cứ "lập ĐNTT" → **12/11**.

## 3. Đợt 2, 3 dùng ngày hoá đơn
- Đợt có căn cứ "ngày xuất hoá đơn": khi **Kế toán nhập ngày hoá đơn** của đợt, ngày đến hạn tự tính. Ví dụ hoá đơn 20/11 + 14 ngày → **04/12**.
- Hợp đồng quy định tính từ ngày nhận đủ hồ sơ thì vẫn theo mốc đó.

## 4. Phân quyền theo trách nhiệm (máy chủ kiểm tra)
| Bộ phận | Được làm |
|---|---|
| **Sales Admin** (vai trò "Admin hồ sơ dự án") | Điều khoản, tỷ lệ, số ngày từng đợt; ngày nhận hồ sơ / ĐNTT; ngày lập ĐNTT; ngày ký BBBG / NTTL thực tế |
| **Account / PM** | Ngày bàn giao, nghiệm thu dự kiến và thực tế (hệ thống tự tính lại các đợt chưa có mốc thực tế) |
| **Sales / Account** | Ngày khách hẹn chuyển, mức tin cậy, ghi chú. Nút **"Cập nhật hẹn"** nhanh trong danh sách "Công nợ của tôi" |
| **Kế toán** | Xác nhận phiếu thu, **đối trừ đúng đợt**, ngày hoá đơn, lập phiếu thu |
| **BOD** | Xem dashboard công nợ, sửa được khi cần (có ghi lịch sử) |

## 5. Phiếu thu đối trừ đúng đợt
- **Lập phiếu thu:** chọn **đợt** để đối trừ. CRM gợi ý đợt đến hạn sớm nhất còn nợ và hiện số còn lại của đợt.
- **Còn lại từng đợt** tính theo phiếu thu gắn với đợt đó. Phiếu không gắn đợt thì trừ lần lượt từ đợt đầu.
- **Kế toán chuyển phiếu sang đợt khác** nếu chọn nhầm.

## 6. Luồng tự động sau khi ký hợp đồng
- **HĐ ký** → tự tạo 2 việc chạy song song:
  - cho **Kế toán**: "Lập phiếu thu & hoá đơn nháp";
  - cho **Sales Admin**: "Hoàn thiện ĐNTT / BBBG / NTTL".
- **Ngày ký BBBG / NTTL được nhập, hoặc tiền tạm ứng đã xác nhận** mà chưa có hoá đơn → **cảnh báo Kế toán "Phát hành hoá đơn đợt …"**. Việc tự đóng khi có ngày hoá đơn.
- **Đợt quá 3 ngày** sau mốc dự kiến mà chưa có mốc thực tế → nhắc người phụ trách mốc đó.
- **Không tạo trùng** việc hay cảnh báo.

## 7. Dashboard công nợ (Tài chính & Tài sản → tab "Công nợ")
- **Số tổng:** tổng phải thu, **quá hạn theo ngày đến hạn HĐ**, các đợt **chờ mốc**, số đợt **cần phát hành hoá đơn**.
- **Tuổi nợ quá hạn:** 1–30, 31–60, 61–90, trên 90 ngày.
- **Công nợ chi tiết** theo khách hàng, theo Sales, theo hợp đồng.
- **Dự báo tiền về theo tháng, tách mức tin cậy:**
  - **Chắc chắn** (Cao), **Có điều kiện** (Trung bình), **Thấp** – theo dõi riêng.
  - **Chưa xác định** không gán vào tháng nào.
  - **Trễ hẹn** (đã qua ngày khách hẹn) để riêng.
- Tab **Tiền về** cũng tách dự báo theo mức tin cậy; vẫn giữ con số 30/60/90 ngày cũ để so sánh.

## Dữ liệu cũ
- Đợt cũ có ngày đến hạn nhập tay được giữ nguyên, coi như căn cứ "Ngày khác". Sales Admin nên mở lại các HĐ đang chạy để chọn đúng căn cứ.
- Phiếu thu cũ đã có đợt gắn sẵn; nếu trước đây chọn nhầm đợt, Kế toán chuyển lại.
- Lúc đầu dự báo "Chắc chắn" gần bằng 0 cho đến khi Sales nhập ngày hẹn và mức tin cậy. Đây là chủ ý, để dự báo chỉ gồm khoản có xác nhận.
- Danh sách "Cần phát hành hoá đơn" có thể hiện cả phiếu thu cũ chưa có ngày hoá đơn. Kế toán nhập ngày hoá đơn để dọn.

## Giới hạn
- Nhắc đợt thanh toán của lõi (gửi Admin hồ sơ) vẫn trừ tiền tuần tự theo thứ tự đợt. Nhắc Sales, màn hình và dashboard thì đã đối trừ đúng đợt. Lần cập nhật toàn bộ sau sẽ sửa phần lõi.
- Ngày làm việc chỉ bỏ T7, CN, chưa trừ ngày lễ.
