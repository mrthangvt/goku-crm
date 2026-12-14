# Goku CRM V4.7.0

> Nâng cấp **giữ nguyên toàn bộ cấu hình đang có**: khoá OpenAI/Claude, Zalo OA (App ID, Secret, token), Lark, VAPID thông báo, phân quyền. CSDL được tự **sao lưu trước khi chuyển đổi** (`data/backups/truoc-v47-*.sqlite`).

## 1. Sửa lỗi & lưu trữ (kết quả kiểm tra V4.6.4)
- **Lưu từng bản ghi thay cho khối 8 MB.** Trước đây Lead / Cơ hội chạm giới hạn sau khoảng 4 tháng (ở mức ~50 nhân sự) và không lưu thêm được. Giờ mỗi Lead, Cơ hội, Việc… là một dòng riêng. Mô phỏng 8 tháng chạy hết, không lỗi.

  | Đo đạc | V4.6 | V4.7 |
  |---|---|---|
  | Sửa 1 lead | ~1–1,5 giây (khoá cả máy chủ) | ~56 ms |
  | Sales đăng nhập | 1,5 giây | 0,12 giây |
  | Đồng bộ sau khi 1 người sửa 1 lead | 7,8 MB | 1,8 KB |

- **Đồng bộ chênh lệch:** máy người dùng chỉ nhận những bản ghi vừa đổi. Phân quyền vẫn áp dụng như cũ.
- **Chuyển đổi dữ liệu:**
  - tự chạy một lần khi khởi động, kiểm tra lại từng danh sách;
  - nếu có lỗi thì tự quay lại cách lưu cũ;
  - `npm run backup -- --v46` xuất được bản CSDL dùng lại cho V4.6.
- **Giao diện điện thoại / iPad:** nút bấm tối thiểu 34px, chữ phụ tối thiểu 11px. Kiểm tra 588 lượt: 0 lỗi nghiêm trọng, 0 vỡ bố cục.
- **PM2:** `max_memory_restart` nâng từ 400M lên 1G, vì bộ đệm dữ liệu mới cần thêm RAM. Có thể chỉnh bằng `STATE_CACHE_MB`.

## 2. Zalo OA
- **Trả lời khách thật** qua API tin tư vấn v3.0, không còn mô phỏng.
  - Trạng thái mỗi tin: đang gửi / đã gửi / đã xem / lỗi (có lý do tiếng Việt) và nút Gửi lại.
  - Token tự làm mới.
  - Ghi nhật ký người gửi.
- **Hiện đúng tên và ảnh đại diện khách.**
  - Tên tự lấy lại khi khách nhắn tin mới.
  - Admin có nút "Cập nhật tên khách" để chạy lại cho tất cả.
  - Nhận được ảnh, sticker, file, link, vị trí, quan tâm / bỏ quan tâm.
- **Trang Kết nối OA:** bỏ phần cấu hình trùng ở dưới, chỉ giữ phần đang dùng được.
- **Giao diện chat mới 3 cột:**
  - Danh sách hội thoại có tìm kiếm, tag, các bộ đếm (Chưa đọc / Chưa trả lời / Đình trệ / Đã giao Sales) và các thẻ (Tất cả / Của tôi / Chưa giao / Ưu tiên).
  - Khung chat có chọn người phụ trách (từ tài khoản thật), mẫu trả lời gõ "/", gắn tag nhanh.
  - Bảng thông tin khách: Tạo Lead, Liên kết khách hàng, điểm tương tác, ghi chú nội bộ.
  - Trên điện thoại hiển thị 1 cột, trên iPad 2 cột.
- **Tin nhắn lưu trong bảng riêng `zalo_messages`;** tin cũ được chuyển sang tự động.

## 3. Email Marketing (Phòng Marketing → Email Marketing)
- **Dịch vụ gửi: Brevo gói miễn phí** (khoảng 300 thư/ngày, 0đ). Phù hợp với việc chăm sóc khách cũ và giới thiệu công cụ mới vì số lượng ít. Ngoài ra dùng được SMTP bất kỳ, ví dụ Amazon SES.
- **Gửi từ tên miền phụ riêng,** không ảnh hưởng tên miền chính. Hướng dẫn cài đặt: `docs/HUONG_DAN_EMAIL_MKT_V47.md`.
- **Danh bạ:**
  - nhập bằng dán / CSV / Excel hoặc chọn từ Khách hàng, Người liên hệ, Lead;
  - mỗi người có bằng chứng đồng ý nhận thư;
  - chặn dữ liệu từ AI Tìm khách hàng.
- **Mẫu thư theo khối,** xem trước trên máy tính và điện thoại; nút **AI viết thư**.
- **Chiến dịch có duyệt:** nhân viên MKT soạn, Trưởng phòng MKT / Admin duyệt. Gửi nền theo lịch, chỉ trong khung 7h–22h.
- **Tuân thủ Nghị định 91/2020:**
  - thư quảng cáo tự gắn nhãn **[QC]** ở tiêu đề;
  - chân thư có thông tin công ty;
  - 3 cách từ chối nhận thư; hủy 1 chạm;
  - tối đa 3 thư quảng cáo / người / 24 giờ.
- **Báo cáo:** đã gửi / mở / bấm / hủy / Lead phát sinh; xem được lịch sử email trong hồ sơ khách.

## 4. Quản lý dự án (thiết kế lại theo Lark Base của Goku)
- **Các thẻ:** Tổng quan / Dự án / Epic / Task / Sprint / Đội & nhân sự.
- **Tiện ích bảng:**
  - view lưu sẵn: Tất cả, Client, Internal, Đang chạy, Pending, Của tôi;
  - lọc, nhóm, sắp xếp, ẩn / hiện cột;
  - sửa trực tiếp tại ô (theo quyền);
  - Task con nằm dưới User Story.
- **Kanban** kéo-thả và **Timeline** theo tuần.
- **Sprint tuần** tự sinh và tự tính trạng thái. Tính Total Point, Velocity, % US, Commitment / Level Performance cho đội và từng nhân sự (dữ liệu từ tài khoản thật).
- **Nhắc việc:**
  - sắp đến hạn / quá hạn gửi thông báo cho người làm và PM;
  - hiện nổi bật ở trợ lý AI;
  - lịch nhắc theo hệ thống (mặc định 8:30, trước hạn 1 ngày) hoặc PM đặt riêng cho từng dự án.

## 5. Kế hoạch Marketing
- **Kế hoạch tổng thể có timeline,** theo mẫu "Kế hoạch triển khai truyền thông Goku":
  - ngân sách năm / quý (hoặc tính theo % mục tiêu doanh thu);
  - các hạng mục với chi phí theo tháng, lưới tháng 1–12;
  - so sánh với ngân sách, Gantt theo tháng / tuần, thực chi;
  - xuất / nhập Excel.
- **Duyệt riêng từng hạng mục.** Mục đã duyệt khóa ngân sách.
- **Thẻ Nguồn Lead & kênh:** thêm / sửa / ẩn nguồn, dùng chung cho ô chọn nguồn, bộ lọc và biểu đồ.

## 6. Giao diện & dữ liệu
- **Bỏ tên nhân sự demo,** chỉ giữ tài khoản thật. Áp dụng cho danh sách Sales, mục tiêu, Trung tâm quản trị (nhân sự, trưởng phòng), tên trong "Xem như", người phụ trách hội thoại Zalo mẫu.
  - Tên trùng với tài khoản thật được giữ nguyên.
  - Tự chạy một lần khi nâng cấp, có sao lưu trước.
  - Admin chạy lại được ở *Cấu hình → Bỏ tên nhân sự demo*.
- **Thanh menu dưới trên điện thoại:** biểu tượng nét đồng bộ, sửa biểu tượng "Việc cần làm" bị to và lệch kiểu.

## Cập nhật lên VPS
```bash
npm run backup                     # sao lưu trước
# chép mã mới đè lên (GIỮ NGUYÊN .env và thư mục data/)
npm install --omit=dev             # V4.7 thêm thư viện nodemailer
pm2 delete goku-crm && pm2 start ecosystem.config.cjs && pm2 save   # nạp giới hạn RAM mới 1G
npm run capacity                   # kiểm tra dung lượng sau nâng cấp
```

**Kiểm tra sau khi nâng cấp:**
1. Zalo OA: gửi thử một tin trả lời cho một khách thật.
2. Email: làm theo `docs/HUONG_DAN_EMAIL_MKT_V47.md` (tạo tài khoản Brevo, xác thực tên miền phụ, nhập API key), rồi gửi thử.
