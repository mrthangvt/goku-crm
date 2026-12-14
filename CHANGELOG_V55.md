# Goku CRM V5.5 – cập nhật 2 modul

> V5.5 **chỉ cập nhật 2 modul**: **Trợ lý AI** (`assistant` 5.5.0) và **AI Báo giá** (`quotes` 5.5.0). Lõi và các modul khác giữ nguyên 5.4.0, **không cần cập nhật toàn bộ**. Zalo OA, khoá AI (OpenAI), tài khoản và dữ liệu giữ nguyên.

## Cách cài trên VPS (bản đang chạy V5.4.0)
```bash
cd /www/wwwroot/goku-crm                      # thư mục CRM đang chạy
# chép 2 tệp zip lên VPS (vd vào /root), rồi:
bash deploy/update-module.sh /root/goku-module-assistant-5.5.0.zip --dry-run   # chạy thử, không ghi gì
bash deploy/update-module.sh /root/goku-module-assistant-5.5.0.zip
bash deploy/update-module.sh /root/goku-module-quotes-5.5.0.zip
npm run module:sync                            # cập nhật danh sách tệp dự phòng trong index.html (khuyến nghị)
```
- Mỗi gói tự sao lưu bản cũ, kiểm tra cấu hình và khởi động lại máy chủ trong vài giây (`pm2 reload`).
- Muốn quay lại bản trước: `npm run module:rollback -- assistant` (hoặc `quotes`).
- Sau khi cài, mọi người **tải lại trang CRM** (CRM có báo "Có bản cập nhật").
- Admin / Sales Director đang mở CRM nên tải lại trước khi sửa Ratecard, để không ghi đè danh sách mẫu báo giá mới.

## 1. Trợ lý AI của riêng từng người
- **Tự cài đặt** bằng nút ⚙ trong bảng trợ lý:
  - **Đặt tên** trợ lý.
  - **Chọn mẫu:** robot mặc định + 7 mẫu (Robot tròn, Cú mèo, Mèo xám, Cáo nhỏ, Gấu trúc, Phi hành gia, Mây bông).
  - **Kích thước:** Nhỏ / Vừa / Lớn hoặc kéo 60–150%.
- Cài đặt lưu theo tài khoản, dùng được trên mọi thiết bị và không ảnh hưởng người khác. Chưa đặt tên thì dùng tên Admin đặt chung.
- **Bỏ các câu hỏi mẫu.** Mở trợ lý là hỏi tự do.
- **Hỏi được mọi hoạt động trong phạm vi quyền của mình:** lead, cơ hội, khách hàng, báo giá, hợp đồng và đợt thanh toán, phiếu thu, hoa hồng (nếu được xem), dự án / Epic / User Story / Task, việc cần làm, lịch họp và phòng họp, ngày công / phép / đơn từ…
  - AI tự tra cứu nhiều bước trên dữ liệu **đã lọc theo quyền** của người hỏi. Dữ liệu ngoài quyền không bao giờ được gửi cho AI. Ví dụ Admin không xem được hoa hồng, nhân viên không xem được ngày công người khác.
  - Dùng nhà cung cấp AI đang cấu hình (OpenAI); có khoá Claude thì dùng được cả Claude.
  - Không có AI / lỗi / hết hạn mức thì trả lời theo dữ liệu tổng hợp sẵn.
- **Hướng dẫn cài đặt, chỉnh sửa kèm liên kết:**
  - Hỏi "đổi logo ở đâu", "bật nhắc chấm công", "đặt phòng họp thế nào", "sửa phát sinh hợp đồng"… trợ lý trả lời các bước kèm **nút liên kết**.
  - Bấm vào là mở đúng trang, đúng tab hoặc form, và tô sáng chỗ cần thao tác.
  - Sổ tay gồm 62 chức năng. Chỉ hiện liên kết tới chỗ người hỏi có quyền.
  - Câu trả lời có tên bản ghi (lead, cơ hội…) cũng là liên kết mở thẳng bản ghi đó.

## 2. AI Báo giá: tải mẫu lên và chọn mẫu khi xuất
- **Thư viện mẫu báo giá** (AI Báo giá → tab "📄 Mẫu báo giá"). Admin, Sales Director và BOD:
  - **tải lên mẫu .xlsx** của công ty (tối đa 2 MB);
  - đặt tên, mô tả, dịch vụ áp dụng, chọn mẫu mặc định; đổi tên, xoá.
- **Cách làm mẫu:**
  - Trong Excel gõ các ô giữ chỗ như `{{khach_hang}}`, `{{du_an}}`, `{{ngay}}`, `{{ma_bao_gia}}`, `{{tong_truoc_vat}}`, `{{vat}}`, `{{tong_sau_vat}}`, `{{tong_bang_chu}}`, `{{sales}}`…
  - Bảng hạng mục là một dòng có `{{#items}}` cùng `{{stt}} {{hang_muc}} {{mo_ta}} {{dvt}} {{so_luong}} {{don_gia}} {{thanh_tien}} {{vat_pct}}`.
  - Có nút **tải mẫu trắng có sẵn ô giữ chỗ** và trang hướng dẫn.
  - Khi tải lên, CRM liệt kê ô giữ chỗ tìm thấy và báo ô lạ.
- **Xuất báo giá:**
  - Nút Xuất mở bảng **chọn mẫu**: mẫu đã tải lên + mẫu hệ thống (Mẫu Goku chuẩn, Mẫu Goku Proposal, Mẫu rút gọn mới không giới hạn số dòng).
  - Bảng hiện tổng trước VAT / VAT / sau VAT để đối chiếu, có nút **In / Lưu PDF**.
  - CRM nhớ mẫu mỗi người chọn lần trước.
  - File xuất giữ nguyên định dạng, logo, ô gộp của mẫu. Bảng hạng mục tự giãn theo số dòng. Công thức SUM tự mở rộng, số tiền là số (tính được trong Excel).
- **Chia sẻ mẫu cho Sales:** khi tải mẫu lên, chọn nhóm chia sẻ, mặc định "Goku – Toàn công ty", để Sales tải được tệp mẫu khi xuất. CRM gửi tệp mẫu vào nhóm đó thành một tin nhắn.
  - Nếu xoá tin nhắn đó, Sales không tải được mẫu nữa. Dùng nút "Chia sẻ lại" trong thư viện.
  - Lần cập nhật toàn bộ sau sẽ chuyển sang cấp quyền trực tiếp, không cần tin nhắn.
- AI trong báo giá vẫn dùng OpenAI như đang cấu hình. Không đổi cấu hình AI.

## Giới hạn hiện tại
- **Bộ điền mẫu:** chưa tự giãn Excel Table (`Insert → Table`). Ô có nhiều kiểu chữ khác nhau sẽ mất kiểu khi điền.
- **Mẫu hệ thống:** Mẫu Goku chuẩn / Proposal tối đa 40 dòng như trước.
- **Xoá mẫu:** chỉ gỡ khỏi danh sách, tệp vẫn lưu trên máy chủ.
- **Chi phí trợ lý:** mỗi câu hỏi có thể gọi AI 2–6 lượt, nên tốn hơn V5.3. Vẫn bị chặn theo hạn mức USD/tháng trong Cấu hình AI.

## Kiểm thử
- 95/95 bài đạt. Bài mới: `assistant-v55`, `quote-template-v55`, `quotes-v55`.
- **Cài thử cả 2 gói lên một bản V5.4.0 sạch:**
  - cài thành công, tệp sau khi cài trùng khớp bản phát triển;
  - test của 2 modul đạt 20/20;
  - giao diện chạy đúng ở 1440px và 390px.
