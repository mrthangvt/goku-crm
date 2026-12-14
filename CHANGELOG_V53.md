# Goku CRM V5.3.0

> Cài đè lên bản đang chạy như các bản trước: giải nén đè rồi chạy `bash deploy/update.sh`. Zalo OA, AI, tài khoản và dữ liệu giữ nguyên. Không cần cấu hình thêm; AI dùng đúng khoá OpenAI / Claude đã cài.

## 1. Robot trợ lý: nhắc việc + hỏi đáp dữ liệu của chính mình
- **Bấm vào robot** mở bảng **nhắc việc**: việc của chính mình, quá hạn / sắp hạn, nút "Xem công việc". Bên dưới là **khung chat**. Robot không còn mở bảng làm báo giá; phần đó vẫn ở menu AI Báo giá.
- **Câu hỏi gợi ý theo vai trò**, ví dụ:
  - "Dự án em đang quản lý" (tiến độ % task xong, task quá hạn, deadline);
  - "Hoa hồng tháng này";
  - "Cơ hội đang mở của tôi";
  - "HĐ sắp đến kỳ thanh toán tuần này" (Admin / Kế toán / BOD / Sales Director);
  - "Ngày công & phép còn lại của tôi".
- **Gửi câu hỏi đầu tiên** thì phần nhắc việc ẩn đi, chỉ còn khung chat. Nút "☰ Nhắc việc" để quay lại, "↺" để bắt đầu cuộc trò chuyện mới.
- **Dữ liệu đúng phân quyền**, lọc tại máy chủ giống như khi mở CRM:
  - Sales chỉ thấy dự án, cơ hội, hoa hồng của mình.
  - **Admin hỏi hoa hồng sẽ bị từ chối** (giữ quy tắc V5.1).
  - Nhân viên chỉ hỏi được ngày công của mình. HCNS / BOD / Admin hỏi được về người khác.
  - Không có dữ liệu nào ngoài quyền được gửi cho AI.
- **AI:**
  - Có khoá AI thì câu trả lời được AI viết lại tự nhiên. AI được dặn chỉ dùng số liệu được cấp, không tự đặt số.
  - Không có khoá, AI lỗi hoặc hết ngân sách tháng → trả lời theo dữ liệu có cấu trúc ngay, vẫn dùng được.
  - Giới hạn 20 câu / phút / người. Không lưu nội dung chat.
- **Bỏ chữ "Goku AI V…"** dưới chân robot, trên cả máy tính và điện thoại.

## 2. Icon đồng nhất trên điện thoại
- "Việc cần làm", "Email" và các mục khác ở thanh dưới, menu trượt, menu trái nay dùng chung một bộ icon nét mảnh. Trước đây trên iPhone một số mục hiện thành emoji màu.
- Zalo OA có icon riêng, không còn trùng với Chat.

## 3. Mở ứng dụng vào Trò chuyện
- Mở CRM sẽ vào thẳng **Trò chuyện**, cả máy tính và điện thoại.
- Link từ thông báo (có `#trang`) vẫn mở đúng trang đó.

## 4. Một logo, thương hiệu tuỳ biến
- Bỏ khối "Goku Việt Nam / Không gian làm việc" bị trùng logo, chỉ còn một khối thương hiệu.
- **Admin** đổi **logo** (PNG / JPG / WebP ≤ 1 MB), **tên** và **dòng mô tả** tại Trung tâm quản trị → **Thương hiệu**, hoặc bằng nút bút chì trên khối logo. Có xem trước khi lưu.
- Thay đổi áp dụng cho mọi người (menu trái, menu điện thoại, biểu tượng tab). Chỉ Admin được sửa, máy chủ kiểm tra quyền.

## 5. Phát sinh hợp đồng có VAT và tổng giá trị
- **Bảng phát sinh thực tế:** Admin thêm / sửa / xoá từng dòng. Mỗi dòng có:
  - nội dung, Tăng / Giảm;
  - số lượng, đơn giá (hoặc thành tiền);
  - **% VAT** (0 / 5 / 8 / 10% hoặc tự nhập), tiền VAT, thành tiền sau VAT;
  - ngày, ghi chú.
- **Bảng tổng hợp:**
  - Giá trị HĐ gốc, Phát sinh, **Tổng HĐ + phát sinh**, mỗi dòng chia trước VAT / VAT / sau VAT.
  - **Đã thanh toán**: tính các phiếu thu đã xác nhận; phiếu chờ xác nhận hiện riêng.
  - **Còn lại**, kèm thanh % đã thu.
- Danh sách hợp đồng hiện thêm "gồm PS ±…" và "Còn …".
- Tổng mới dùng luôn cho lịch thanh toán, nhắc Sales thu công nợ và phiếu thu. Phần phát sinh trước VAT vẫn cộng / trừ vào Cơ hội của Sales như V5.1.
- Dòng phát sinh cũ (V5.1, chưa có % VAT) tính theo VAT của hợp đồng nên tổng không thay đổi.
- Chỉ Admin / Admin hồ sơ sửa phát sinh. Admin vẫn không thấy hoa hồng.

## Sửa lỗi
- Trình duyệt của Sales đôi khi tự bổ sung vài trường mặc định cho hợp đồng cũ rồi đồng bộ lên. Máy chủ từ chối, làm hỏng cả lượt lưu (lead, việc… đi kèm cũng không lưu được).
- Nay máy chủ bỏ qua phần bổ sung vô hại đó và giữ nguyên hợp đồng. Sửa giá trị thật vẫn bị chặn như cũ.

## Kiểm thử
- 70/70 bài đạt.
- Bài mới: `assistant-v53`, `contracts-v53`, `brand-v53`.
