# Phân tích: tích hợp Email Marketing vào Goku CRM (Phòng Marketing)

*Phân tích trên mã nguồn Goku CRM V4.6.4 – 20/10/2026. Đây chưa phải tư vấn pháp lý: cần đối chiếu văn bản gốc trước khi gửi.*

## 1. Kết luận nhanh
- **Làm được.** CRM đã có sẵn những phần nền mà email marketing cần:
  - danh sách email trong Lead, Người liên hệ, Khách hàng;
  - Phòng Marketing có kế hoạch cần duyệt, giao việc và hoa hồng tính theo Lead do MKT tạo;
  - AI (OpenAI) để viết nội dung;
  - phân quyền theo nhân viên;
  - kênh "Email" đã có trong danh sách kênh Marketing.
- **Không gửi email hàng loạt qua Lark Mail.** Lark Mail hiện chỉ gửi thư văn bản thuần (không có HTML) từ một hộp thư dùng chung. Gửi số lượng lớn qua đó dễ bị chặn và làm hỏng uy tín tên miền goku.agency. Lark Mail nên giữ cho thư trao đổi 1–1 của Sales.
- **Nên dùng một dịch vụ gửi email chuyên dụng** (Amazon SES hoặc Brevo), gửi từ **tên miền phụ riêng**, ví dụ `news.goku.agency`.
- **Dữ liệu email lưu trong bảng SQL riêng**, không nằm trong khối dữ liệu dùng chung (khối này giới hạn 8 MB / phân hệ). Nhờ vậy tính năng email không làm CRM chậm thêm và không phải chờ bản V4.7.

## 2. Yêu cầu pháp lý (Việt Nam)

### Nghị định 91/2020/NĐ-CP – chống thư điện tử rác
| Yêu cầu | Cách CRM tự đảm bảo |
|---|---|
| Chỉ gửi khi người nhận đã đồng ý trước | Mỗi địa chỉ email có trạng thái đồng ý, nguồn đồng ý, thời điểm và bằng chứng. Người chưa đồng ý không thể được chọn để gửi. |
| Tiêu đề có nhãn **[QC]** hoặc **[AD]** ở đầu (Điều 18) | Hệ thống tự gắn nhãn, người dùng không xoá được. |
| Thông tin người quảng cáo (tên, điện thoại, email, địa chỉ, website, MXH) đặt ngay trước phần từ chối (Điều 19) | Chân thư cố định do Admin cài một lần. |
| Phần từ chối đặt ở cuối thư, có ít nhất 3 cách: qua web, qua email, qua điện thoại; dừng gửi ngay; gửi đúng một thư xác nhận, không chứa quảng cáo (Điều 20) | Trang hủy đăng ký 1 chạm. Thư trả lời "hủy" được tự xử lý. Có số hotline. Người đã hủy bị chặn gửi ngay lập tức. Thư xác nhận tự gửi một lần. |
| Tối đa 3 thư quảng cáo / địa chỉ / 24 giờ; khung giờ nên là 7h–22h | Bộ đếm theo từng địa chỉ. Lịch gửi chỉ chạy trong 7h–22h. |

### Luật Bảo vệ dữ liệu cá nhân 2025 (hiệu lực 01/01/2026)
- Dùng dữ liệu để quảng cáo **phải có đồng ý**, không được đặt sẵn "đồng ý mặc định", và phải lưu bằng chứng.
- Mức phạt có thể tới **3 tỷ đồng**.

**Hệ quả với dữ liệu hiện có:**
- Lead hiện có chủ yếu liên hệ để được tư vấn, chưa chắc đã đồng ý nhận email quảng cáo. Nên chạy **một đợt xin phép lại** (thư mời đăng ký, không mang nội dung quảng cáo) hoặc chỉ gửi cho người đã đồng ý.
- **Dữ liệu từ AI Tìm khách hàng** (lấy từ bài đăng công khai) **không được đưa vào danh sách gửi email marketing**. Hệ thống chặn mặc định.

### Yêu cầu của Gmail / Yahoo với người gửi số lượng lớn
- Tên miền gửi phải có đủ SPF, DKIM, DMARC.
- Thư phải có nút **hủy đăng ký 1 chạm** (header `List-Unsubscribe`).
- Tỷ lệ bị đánh dấu spam phải dưới 0,3%.

## 3. Kiến trúc đề xuất trong CRM

**Bảng dữ liệu mới (SQLite):**
- `em_subscribers`: email, nguồn (Lead / Người liên hệ / Khách hàng / form web), trạng thái (đã đồng ý / đã hủy / thư bị trả lại / bị báo spam), bằng chứng đồng ý, sở thích dịch vụ (Ảnh / Phim / Tour 360 / 3D / UE).
- `em_segments`: danh sách theo bộ lọc. Ví dụ: chủ đầu tư ở TP.HCM, quan tâm Tour 360, đã nhận báo giá nhưng chưa chốt.
- `em_templates`: mẫu thư theo khối (tiêu đề, chữ, ảnh, nút, dự án mẫu từ Maptour360…), xem thử trên máy tính và điện thoại.
- `em_campaigns`: chiến dịch, gồm tiêu đề A/B, người gửi, danh sách, lịch gửi, trạng thái duyệt (dùng lại luồng "Kế hoạch & duyệt" của Phòng MKT).
- `em_sends` và `em_events`: từng người nhận, cùng các sự kiện đã gửi / đã nhận / mở / bấm / bị trả lại / báo spam / hủy.

**Tiến trình gửi chạy nền** (giống cách AI Tìm khách hàng đang chạy):
- gửi theo hàng đợi, giới hạn tốc độ;
- máy chủ khởi động lại vẫn gửi tiếp được;
- trước mỗi thư tự kiểm tra lại: đã đồng ý chưa, có trong khung 7h–22h không, còn dưới 3 thư / 24 giờ không.

**Các đường dẫn công khai** (không cần đăng nhập, có mã chống giả mạo):
- trang hủy đăng ký;
- ảnh theo dõi lượt mở;
- link theo dõi lượt bấm (chỉ chuyển tới đúng link đã lưu sẵn);
- nơi nhận thông báo từ dịch vụ gửi (webhook), có kiểm tra chữ ký.

**Kết nối với các phần khác của CRM:**
- Link trong thư tự gắn mã nguồn (UTM), nên khách để lại thông tin sẽ thành Lead với nguồn **Email · tên chiến dịch**, và tự tính vào **hoa hồng MKT**.
- Sales thấy được trong hồ sơ khách: đã nhận / mở / bấm email nào.
- AI viết tiêu đề và nội dung bằng tiếng Việt theo giọng Goku, gợi ý tiêu đề A/B, tự điền tên khách (`{{ten}}`).
- Phân quyền: nhân viên MKT soạn và gửi thử; Trưởng phòng MKT hoặc Admin duyệt rồi mới gửi thật; Sales chỉ xem.

## 4. Lộ trình
| Giai đoạn | Nội dung | Thời gian ước tính |
|---|---|---|
| 1 – Gửi được, đúng luật | Cấu hình dịch vụ gửi + tên miền; danh sách người nhận và trạng thái đồng ý; mẫu thư; chiến dịch có duyệt; gửi thử; gửi theo lịch; hủy đăng ký; xử lý thư bị trả lại / báo spam; báo cáo cơ bản | 1,5–2 tuần |
| 2 – Đo hiệu quả | Theo dõi mở / bấm; gắn UTM → Lead → doanh số; AI viết thư; thử nghiệm A/B; form đăng ký nhúng website (xác nhận 2 bước) | 1–1,5 tuần |
| 3 – Tự động hoá | Chuỗi thư tự động: chào mừng; nhắc khách sau báo giá chưa phản hồi; nuôi dưỡng theo dịch vụ; kích hoạt theo giai đoạn Lead / Cơ hội | 1,5 tuần |

## 5. Chi phí & tải hệ thống
- **Amazon SES:** khoảng 0,10 USD / 1.000 thư. 20.000 thư/tháng ≈ 2 USD.
- **Brevo:** có gói miễn phí và có sẵn trình soạn thư. Giá các gói trả phí cần kiểm tra trên trang Brevo.
- **Dung lượng:** mỗi người nhận / chiến dịch khoảng 300 byte. 20.000 thư/tháng ≈ 6 MB/tháng. Thống kê chi tiết giữ 12 tháng, sau đó chỉ giữ số tổng hợp.
- **Tốc độ:** gửi 5.000 thư mất khoảng 8–10 phút, chạy nền, không ảnh hưởng người đang dùng CRM.

## 6. Rủi ro cần lưu ý
- Tên miền mới cần "làm nóng": tăng dần số thư trong 2–4 tuần đầu.
- Tỷ lệ mở không còn chính xác, vì iPhone tự tải ảnh trong thư. Nên đánh giá bằng lượt bấm và số Lead tạo ra.
- Phần lớn dữ liệu cũ có thể chưa có đồng ý nhận email, nên danh sách gửi ban đầu có thể nhỏ.

## 7. Cần Goku quyết định
1. Chọn dịch vụ gửi: Amazon SES (rẻ nhất, cần tự cấu hình) hay Brevo (có sẵn giao diện, dễ bắt đầu).
2. Tên miền gửi, ví dụ `news.goku.agency`; ai quản trị DNS.
3. Số email hiện có và bao nhiêu trong đó đã đồng ý nhận email.
4. Nội dung chân thư bắt buộc: tên công ty, hotline, địa chỉ, website, fanpage.
