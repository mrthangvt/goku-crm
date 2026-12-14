# Kết nối AI Claude, Lark và Zalo OA

Tất cả khoá bí mật chỉ nằm trong file `.env` trên máy chủ, trình duyệt không bao giờ thấy. Sửa `.env` xong phải **Restart** dự án Node. Trạng thái từng kết nối hiển thị ngay trong CRM (trang AI Báo giá, Lịch công ty, Email Lark, Zalo OA).

---

## 1. AI báo giá dùng Claude

1. Vào https://console.anthropic.com → **API Keys** → tạo khoá → nạp credit (Billing).
2. Trong `.env`:

```ini
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-sonnet-5-5
AI_MONTHLY_BUDGET_USD=30
AI_PRICE_INPUT_PER_M=2
AI_PRICE_OUTPUT_PER_M=10
```

3. Restart. Trang **AI Báo giá** sẽ hiện "Đã kết nối Claude" và tự chuyển sang chế độ gọi AI thật.

Cách hoạt động:

- **Gọi Claude qua máy chủ** (Tạo báo giá): gửi brief và danh mục Ratecard đã lọc. Claude chỉ được chọn hạng mục có trong Ratecard và ước lượng số lượng. **Đơn giá luôn lấy từ Ratecard**, AI không tự đặt giá. Hạng mục lạ bị loại bỏ phía máy chủ.
- **Trợ lý khai thác brief** (Goku Bell): trích thông tin dự án và gợi ý câu hỏi tiếp theo cho Sales.
- **Hỏi kho kiến thức**: chỉ trả lời từ các mục kiến thức đã duyệt.
- Mỗi lần gọi được ghi số token và chi phí ước tính. Khi chạm `AI_MONTHLY_BUDGET_USD` trong tháng, AI tự tạm dừng đến tháng sau.

Ước tính chi phí: một báo giá khoảng 3.000 token vào + 500 token ra ≈ $0,01. Hạn mức $30 tương đương khoảng 2.000–3.000 lượt/tháng.

## 2. Lark: Lịch công ty, Nghỉ phép, Lark Mail

### Tạo ứng dụng

1. https://open.larksuite.com/app → **Create Custom App** → đặt tên "Goku CRM".
2. **Credentials & Basic Info** → lấy **App ID**, **App Secret**.
3. **Permissions & Scopes** → thêm quyền (tên có thể khác đôi chút theo phiên bản Lark):
   - Lịch: `calendar:calendar` (đọc/ghi lịch), `calendar:calendar.event:read`, `calendar:calendar.event:create`
   - Nghỉ phép: `approval:approval:readonly` (đọc phiếu duyệt)
   - Danh bạ (lấy tên người nghỉ): `contact:user.base:readonly`
   - Mail: `mail:user_mailbox.message:readonly`, `mail:user_mailbox.message:send`
4. **Version Management & Release** → tạo phiên bản → gửi Admin Lark duyệt. Admin Lark cấp phạm vi dữ liệu cho ứng dụng (hộp thư dùng chung, lịch công ty).
5. Mời ứng dụng vào **lịch công ty** với quyền chỉnh sửa (Calendar → Cài đặt lịch → Chia sẻ → thêm ứng dụng "Goku CRM").

### Điền `.env`

```ini
LARK_DOMAIN=https://open.larksuite.com
LARK_APP_ID=cli_xxxxx
LARK_APP_SECRET=xxxxx
LARK_CALENDAR_ID=feishu.cn_xxxx@group.calendar.feishu.cn
LARK_LEAVE_APPROVAL_CODE=XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX
LARK_MAILBOX=sales@goku.agency
LARK_SYNC_MINUTES=10
```

- **Calendar ID**: Lark Calendar → chuột phải lịch công ty → Cài đặt → Calendar ID.
- **Approval code**: Lark Admin → Approval → mở mẫu "Nghỉ phép" → mã trên thanh địa chỉ (`definitionCode=...`).

### Cách hoạt động

- Cứ `LARK_SYNC_MINUTES` phút, máy chủ lấy sự kiện từ 31 ngày trước tới 92 ngày sau và đơn nghỉ phép (đã duyệt + chờ duyệt) đưa vào **Lịch công ty**. Có nút "Đồng bộ Lark ngay". Sự kiện tạo trong CRM được giữ nguyên.
- Khi tạo sự kiện trong CRM, tích "Đồng thời tạo sự kiện trên Lark Calendar" để đẩy lên Lark.
- **Email Lark**: tải 30 thư mới nhất của hộp thư `LARK_MAILBOX`. Cửa sổ soạn thư có thêm nút **Gửi qua Lark Mail** (hỏi xác nhận trước khi gửi).

> Lưu ý: API Lark Mail và cấu trúc biểu mẫu nghỉ phép khác nhau theo cách công ty cấu hình. Sau khi điền khoá, bấm đồng bộ và xem lỗi hiển thị (nếu có) trên trang Lịch / Email để chỉnh quyền.

## 3. Zalo Official Account

Điều kiện: OA doanh nghiệp đã xác thực, tài khoản quản trị OA.

1. https://developers.zalo.me → **Tạo ứng dụng** → lấy **App ID** và **Secret key** (ứng dụng).
2. Trong ứng dụng → **Official Account** → **Thiết lập chung**:
   - **Callback URL**: `https://crm.goku.agency/api/zalo/oauth/callback`
   - Bật quyền: gửi tin tư vấn, đọc thông tin người quan tâm, quản lý tin nhắn.
3. **Webhook**: URL `https://crm.goku.agency/api/zalo/webhook` → bật các sự kiện *Người dùng gửi tin nhắn* (text, ảnh, file, link, sticker), *Người dùng quan tâm/bỏ quan tâm*, *OA gửi tin nhắn*. Sao chép **OA Secret Key** của webhook.
4. Điền `.env`:

```ini
ZALO_APP_ID=xxxxxxxx
ZALO_APP_SECRET=xxxxxxxx
ZALO_OA_SECRET=xxxxxxxx
ZALO_OA_ID=xxxxxxxx
ZALO_VERIFY_SIGNATURE=true
```

5. Restart → đăng nhập Admin → trang **Zalo OA** → bấm **Kết nối Zalo OA** → đăng nhập Zalo bằng tài khoản quản trị OA → **Cho phép**. CRM quay lại báo "Đã kết nối Zalo OA thành công".

Cách hoạt động:

- Khách nhắn OA → webhook (có kiểm chữ ký `X-ZEvent-Signature`) → hội thoại mới hoặc tin mới xuất hiện trong **Hộp thư Zalo OA** của CRM sau tối đa 10 giây, kèm khách hàng mới ở nhóm "Lead mới".
- Sales trả lời trong CRM → gửi thẳng tới khách bằng tin **tư vấn** (miễn phí trong 48 giờ kể từ tin cuối của khách; ngoài khung đó Zalo có thể từ chối hoặc tính phí theo chính sách OA).
- Access token tự làm mới bằng refresh token (refresh token hiệu lực khoảng 3 tháng; nếu quá lâu không dùng, bấm "Kết nối lại OA").
- Hội thoại mẫu trong demo chỉ lưu nội bộ, không gửi ra ngoài.

## 4. Phân quyền thật trên máy chủ

| Vai trò | Được làm |
|---|---|
| Quản trị hệ thống | Toàn quyền, tạo/khoá tài khoản, cấu hình, sao lưu, nhật ký, "xem như" vai trò khác |
| Sales Director, Kế toán | Xác nhận/huỷ phiếu thu, ghi nhận chi hoa hồng, đặt tỷ lệ hoa hồng |
| Sales, Account | Tạo/sửa hợp đồng, lập phiếu thu ở trạng thái "Chờ xác nhận" |
| Marketing, Sản xuất | Dùng các phân hệ như bản V3.1 |

Máy chủ tự kiểm tra: chỉ Kế toán / Sales Director / Admin xác nhận được phiếu thu và ghi chi hoa hồng; phiếu đã xác nhận không ai khác sửa hay xoá được; chỉ Admin đổi cấu hình hệ thống. Mọi thay đổi được ghi vào **Nhật ký thay đổi** (Cấu hình).

Giới hạn hiện tại: mọi tài khoản đã đăng nhập đều tải được toàn bộ dữ liệu CRM; phần ẩn/hiện theo vai trò (ví dụ Marketing không thấy hoa hồng Sales) vẫn làm ở giao diện như V3.1. Nếu cần chặn hẳn ở máy chủ theo phòng ban, đó là hạng mục cho V3.3.
