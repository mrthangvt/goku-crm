# Hướng dẫn Email Marketing – Goku CRM V4.7

Phân hệ nằm trong **Phòng Marketing → thẻ Email Marketing**. Dùng để chăm sóc khách hàng cũ / đã làm dịch vụ và giới thiệu công cụ mới của Goku. Số lượng thư ít, không gửi đại trà.

- Gửi từ **tên miền phụ riêng** (ví dụ `news.goku.agency`), để uy tín tên miền chính `goku.agency` không bị ảnh hưởng.
- Dịch vụ gửi mặc định: **Brevo gói miễn phí qua API**. Gói này gửi được khoảng **300 thư/ngày**, số liên hệ không giới hạn. Brevo có thể đổi giá và hạn mức, nên kiểm tra lại tại brevo.com/pricing.
- Có thể dùng **SMTP bất kỳ** thay cho Brevo (Amazon SES, Zoho…), qua thư viện nodemailer.

## 1. Phân quyền
| Vai trò | Được làm |
|---|---|
| Admin | Toàn quyền. Là người duy nhất mở được **Cài đặt gửi** (API key, SMTP, chân thư, hạn mức, webhook). |
| Trưởng nhóm Marketing (`mkt_lead`) | Toàn quyền nghiệp vụ: nhập danh bạ, **duyệt** chiến dịch, tạm dừng, huỷ. |
| Nhân viên Marketing (`mkt_staff`) | Soạn mẫu và chiến dịch, gửi thử tới email của chính mình, gửi duyệt, xem báo cáo. |
| Vai trò khác | Không vào được phân hệ. Chỉ xem được lịch sử email trong hồ sơ của khách hàng mà họ có quyền xem. |

Mọi quyền đều được kiểm tra trên máy chủ (`server/email-mkt.js`).

## 2. Cài đặt Brevo và tên miền phụ (Admin, khoảng 30 phút)
1. **Tạo tài khoản**
   - Đăng ký tại brevo.com bằng email công ty, chọn gói **Free**.
   - Xác minh email và điền thông tin công ty.
2. **Thêm tên miền gửi**
   - Vào Brevo → *Senders, Domains & Dedicated IPs → Domains → Add a domain*.
   - Nhập `news.goku.agency`.
3. **Khai báo DNS**
   - Người quản trị DNS của goku.agency thêm **đúng các bản ghi mà Brevo hiển thị**. Thường gồm:
     - TXT `brevo-code:…` để xác minh tên miền;
     - bản ghi **DKIM** (TXT hoặc CNAME, dạng `brevo1._domainkey.news.goku.agency`);
     - **SPF**, nếu Brevo yêu cầu;
     - **DMARC**: TXT `_dmarc.news.goku.agency` = `v=DMARC1; p=none; rua=mailto:dmarc@goku.agency`.
   - Chờ từ 15 phút đến vài giờ, rồi bấm **Authenticate** trên Brevo.
   - Sau 2–4 tuần gửi ổn định, nâng DMARC lên `p=quarantine`.
4. **Tạo người gửi**
   - Vào *Senders → Add a sender*. Tên "Goku Agency", email `hello@news.goku.agency`.
   - Reply-To nên là hộp thư có người đọc (ví dụ `care@goku.agency`). Hộp thư này còn nhận các yêu cầu "HUỶ".
5. **Lấy API key**
   - Vào *SMTP & API → API Keys → Generate* (khoá có dạng `xkeysib-…`).
6. **Nhập vào CRM**: Email Marketing → **Cài đặt gửi**
   - Điền: Brevo API key, tên và email người gửi, Reply-To, tên miền gửi.
   - Điền **chân thư bắt buộc**: tên công ty, hotline, email, địa chỉ, website, fanpage.
   - Đặt hạn mức gửi mỗi ngày.
   - Bấm **Lưu** → **Kiểm tra kết nối** → **Gửi thử**.
   - Kiểm tra thư thử nằm ở Hộp thư đến chứ không vào Spam.
7. **Cài webhook**
   - Chép URL webhook ở khung *Trạng thái*.
   - Dán vào Brevo → *Transactional → Settings → Webhook*, chọn các sự kiện: Hard bounce, Soft bounce, Spam, Blocked, Unsubscribed.
   - Nhờ webhook, CRM tự đánh dấu thư lỗi, báo spam và huỷ nhận thư. Có nút đổi mã bí mật của URL khi cần.

**Dùng SMTP thay cho Brevo**
- Chọn *Dịch vụ gửi* = `smtp`.
- Điền host, port (587 STARTTLS hoặc 465 SSL – với 465 thì bật "SSL trực tiếp"), user và mật khẩu.
- Tên miền gửi vẫn phải xác thực DKIM/SPF/DMARC theo hướng dẫn của nhà cung cấp đó.

Khoá bí mật được mã hoá AES trên máy chủ. Trình duyệt chỉ thấy 4 ký tự cuối.

### Làm nóng tên miền mới (2–4 tuần đầu)
| Tuần | Thư / ngày | Gửi cho ai |
|---|---|---|
| 1 | 20–30 | Khách thân thiết nhất |
| 2 | 50–80 | |
| 3 | 100–150 | |
| 4 | tối đa 300 | |

- Chỉnh *Hạn mức gửi / ngày* theo từng tuần.
- Theo dõi để giữ tỷ lệ báo spam dưới 0,3% và thư lỗi dưới 2%. Nếu vượt: dừng gửi và làm sạch danh bạ.

## 3. Quy trình gửi
1. **Danh bạ** (Trưởng phòng / Admin): bấm *Nhập danh bạ*.
   - Ba cách nhập: dán danh sách, tệp CSV/Excel (cột Email, Tên, Công ty, Dịch vụ, Tag), hoặc chọn từ Khách hàng / Người liên hệ / Lead.
   - Gắn tag cho nhóm, ví dụ `khach-cu`, `tour360`.
   - **Đã đồng ý**: phải tick xác nhận và ghi bằng chứng (ví dụ "đồng ý khi ký HĐ…"). CRM ghi lại người xác nhận và thời điểm.
   - **Chưa xác nhận**: bấm *Gửi thư xin xác nhận*. Đây là thư không quảng cáo. Khách bấm "Tôi đồng ý" thì tự chuyển sang Đã đồng ý, có lưu IP và thời điểm.
   - Dữ liệu từ **AI Tìm khách hàng** bị chặn, không nhập được.
   - Người đã huỷ, thư lỗi hoặc báo spam được giữ lại để chặn gửi lại. Không xoá được và không nhập đè được.
2. **Soạn** (Nhân viên MKT): *Chiến dịch mới* → chọn mẫu (chăm sóc khách cũ, giới thiệu công cụ mới, chúc mừng dịp lễ) hoặc thư trống.
   - Soạn theo khối: tiêu đề, chữ, ảnh (URL), nút, 2 cột, đường kẻ, chữ ký.
   - Biến cá nhân hoá: `{{ten}}`, `{{cong_ty}}`.
   - Nút **AI viết**: AI đề xuất 2 phương án tiêu đề và nội dung theo giọng Goku. Chi phí tính vào hạn mức AI của công ty.
   - Xem trước trên máy tính và điện thoại.
   - Chọn loại thư:
     - **Quảng cáo**: tự gắn nhãn **[QC]** ở đầu tiêu đề, không tắt được.
     - **Chăm sóc / Thông báo dịch vụ**: không gắn nhãn. Nếu nội dung có dấu hiệu chào bán, hệ thống cảnh báo.
   - Chọn tag nhận thư và lịch gửi.
   - *Gửi thử* tới email của chính mình, sau đó *Gửi duyệt*.
3. **Duyệt** (Trưởng phòng MKT / Admin): mở chiến dịch, xem trước thư.
   - Bấm *Duyệt & lên lịch gửi*, hoặc *Yêu cầu sửa* (bắt buộc ghi lý do).
   - Nếu sửa nội dung sau khi đã duyệt, chiến dịch phải duyệt lại.
4. **Máy chủ gửi nền**
   - Hàng đợi lưu trong SQLite. Khởi động lại máy chủ vẫn gửi tiếp từ chỗ dở.
   - Chỉ gửi trong khung **7h–22h giờ Việt Nam**.
   - Tuân thủ hạn mức ngày và tốc độ (số thư/phút).
   - Mỗi địa chỉ tối đa **3 thư quảng cáo trong 24 giờ**. Thư vượt mức được hoãn sang lượt sau.
   - Trước mỗi thư đều kiểm tra lại trạng thái đồng ý.
5. **Báo cáo**: số đã gửi, lỗi, mở, bấm, huỷ, Lead phát sinh, lượt bấm theo từng link, danh sách người nhận.
   - Tỷ lệ mở chỉ để tham khảo, vì iPhone tự tải ảnh trong thư.
   - Link trong thư tự gắn `utm_source=email&utm_medium=email&utm_campaign=<chiến dịch>`.
   - Lịch sử email của khách hiện trong hồ sơ Khách hàng.

## 4. Tuân thủ Nghị định 91/2020 (tự động)
- **Điều 18 – nhãn [QC]**: thư quảng cáo luôn có nhãn [QC] ở đầu tiêu đề.
- **Điều 19 – thông tin người quảng cáo**: tên, hotline, email, địa chỉ, website và fanpage đặt **ngay trước** phần từ chối.
- **Điều 20 – phần từ chối**: nằm ở **cuối thư**, có 3 cách:
  - link trang huỷ công khai `/e/u/<mã>`;
  - trả lời thư với nội dung "HUỶ";
  - gọi hotline.
- Có header `List-Unsubscribe` và `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, đáp ứng yêu cầu huỷ một chạm của Gmail và Yahoo.
- **Khi khách huỷ**:
  - dừng ngay, mọi thư đang chờ bị bỏ;
  - gửi **đúng 1 thư xác nhận**, ghi thời điểm nhận yêu cầu, không chứa quảng cáo.
- **Khách huỷ qua email hoặc điện thoại**: Trưởng phòng mở người nhận → *Huỷ nhận thư* → chọn cách khách báo.
- Admin không cài đủ chân thư thì không duyệt được chiến dịch.

## 5. Kỹ thuật
- **Dữ liệu**: các bảng SQL `em_subscribers`, `em_templates`, `em_campaigns`, `em_sends`, `em_events`. Không dùng khối `kv`.
- **Đường dẫn công khai** (không cần đăng nhập, mã ngẫu nhiên 24 ký tự):
  - `GET /e/o/:token.gif`: ghi nhận mở thư;
  - `GET /e/c/:token/:i`: chỉ chuyển tới link đã lưu của chiến dịch;
  - `GET|POST /e/u/:token`: trang huỷ nhận thư;
  - `GET|POST /e/s/:token`: xác nhận đăng ký.
- **Webhook**: `POST /api/email/webhook/<mã bí mật>`.
  - Brevo gọi webhook không kèm Origin, nên bộ lọc Origin của `/api` cho qua.
  - Xác thực bằng mã bí mật trong URL, so sánh an toàn thời gian (timing-safe).
- **Biến môi trường tuỳ chọn**:

| Biến | Tác dụng |
|---|---|
| `BREVO_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `EMAIL_DOMAIN`, `EMAIL_COMPANY`, `EMAIL_HOTLINE`, `EMAIL_CONTACT`, `EMAIL_ADDRESS`, `EMAIL_WEBSITE`, `EMAIL_FANPAGE` | Giá trị mặc định cho cấu hình gửi và chân thư |
| `EMAIL_DAILY_LIMIT` (mặc định 300), `EMAIL_PER_MINUTE` (mặc định 30) | Hạn mức ngày và tốc độ gửi |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | Cấu hình SMTP |
| `EMAIL_TICK_MS` | Chu kỳ chạy hàng đợi gửi |
| `EMAIL_WORKER=0` | Tắt tiến trình gửi nền |
| `BREVO_API_BASE` | Đổi địa chỉ API Brevo (dùng khi kiểm thử) |
| `EMAIL_PUBLIC_URL` | Tên miền dùng trong link theo dõi, nếu khác `PUBLIC_URL` |
| `EMAIL_TEST_CLOCK=1` | Chỉ dùng khi kiểm thử: bật API đặt giờ giả |

- **Kiểm thử**: `test/email-mkt-v47.test.js` dùng Brevo giả lập chạy cục bộ.
