# Goku CRM V4.6.2 – Kết nối OpenAI, sửa lỗi bảo mật & tối ưu

## 1. Vì sao khoá OpenAI "đã có mà chưa kết nối được"
Bản V4.6.1 **chỉ dùng OpenAI cho AI Tìm khách hàng**. AI Báo giá, Trợ lý Goku Bell, Hỏi kho kiến thức và Khai thác brief **chỉ chạy bằng Claude**:
- Ô nhập khoá ở *AI Báo giá → ⚙ Cấu hình AI* là ô **Claude** và chỉ nhận khoá `sk-ant-…`. Dán khoá OpenAI `sk-proj-…` vào đây sẽ bị báo lỗi "API key Claude phải bắt đầu bằng sk-ant-".
- Ô khoá OpenAI nằm khuất trong *Phòng Marketing → AI Tìm khách hàng → Nguồn, lịch & quyền* và không có nút kiểm tra kết nối.
- Không có khoá Claude thì mọi tính năng AI đều báo "chưa cấu hình", kể cả khi đã nhập khoá OpenAI.

## 2. Đã sửa
- **OpenAI chạy được cho toàn bộ AI**: Báo giá, Chỉnh báo giá bằng lời, Trợ lý, Hỏi đáp, Brief. Dùng Responses API và function calling, cùng lược đồ JSON như Claude.
- Chọn nhà cung cấp `auto` / `anthropic` / `openai` (`auto` = có khoá Claude thì dùng Claude, không thì dùng OpenAI). Đổi trong *Cấu hình AI* hoặc bằng `AI_PROVIDER` trong `.env`.
- Màn hình *⚙ Cấu hình AI* có hai phần **Claude** và **OpenAI**. Mỗi phần có nút **Kiểm tra kết nối**:
  - liệt kê model của tài khoản, bấm vào model để chọn;
  - gọi thử một lệnh rất nhỏ.
- **Dán nhầm ô vẫn lưu đúng**: hệ thống tự nhận `sk-ant-…` là khoá Claude, `sk-…` và `sk-proj-…` là khoá OpenAI. Khi dán, ngoặc kép, `Bearer `, `OPENAI_API_KEY=` và dấu xuống dòng thừa được tự bỏ.
- Báo lỗi OpenAI rõ ràng cho từng trường hợp:
  - khoá sai (401);
  - hết tín dụng hoặc chưa nạp tiền (429 quota);
  - model không có trong tài khoản;
  - máy chủ không ra được Internet.
- Mức suy luận `OPENAI_REASONING` mặc định `low` (nhanh, rẻ). Hệ thống tự cộng thêm token cho phần suy luận để câu trả lời không bị cắt.
- AI Tìm khách hàng: nếu AI đã chọn chưa có khoá thì tự chuyển sang AI còn lại.

## 3. Lỗi bảo mật & nghiệp vụ
| Mức | Lỗi | Sửa |
|---|---|---|
| Cao | Gửi `op.type` lạ qua API là vượt mọi kiểm tra quyền, ghi đè được Hợp đồng, Ratecard và quyền duyệt Marketing | Chỉ nhận `set` / `items` |
| Cao | Mã bản ghi (id) chứa mã độc được chèn vào `onclick`, chạy JS trên máy người xem (XSS) | Máy chủ chặn id chứa ký tự nguy hiểm |
| Cao | Webhook Zalo vẫn nhận tin khi chưa có OA Secret, nên ai cũng đẩy được tin giả vào CRM | Bắt buộc OA Secret; mỗi hội thoại giữ tối đa 500 tin |
| Cao | Docker image chép cả `.env` và `data/` (CSDL, `secret.key`) | Thêm `.dockerignore` |
| TB | Mọi tài khoản đọc được hộp thư Lark dùng chung | Chỉ các vai trò được gửi mail mới đọc được |
| TB | Marketing chuyển kế hoạch từ Nháp sang Đang chạy mà không qua duyệt | Chặn, bắt buộc gửi duyệt |
| TB | Danh sách nguồn quét nhận địa chỉ nội bộ (127.0.0.1, 169.254…) – lỗi SSRF | Chặn IP nội bộ, kiểm tra cả sau khi chuyển hướng |
| TB | Máy chủ chạy giờ UTC nên từ 0h đến 7h sáng, hạn việc và ngày dự án bị lùi 1 ngày | Tính theo giờ Việt Nam |
| TB | Mạng chậm quá 4 giây thì người đã đăng nhập rơi vào DEMO, dữ liệu sửa bị mất | Trên tên miền thật không tự chuyển DEMO nữa |
| TB | Dữ liệu cập nhật nền làm mất chữ đang gõ dở | Hoãn vẽ lại khi đang nhập |
| TB | Đánh số hợp đồng lỗi khi số bị nhảy (`const seq`) | Đổi thành `let seq` |
| Thấp | Cookie lạ có ký tự `%` làm lỗi đăng nhập; lỗi đọc tệp làm sập máy chủ | Bỏ qua cookie hỏng; bắt lỗi khi đọc tệp |
| Thấp | Dò được tên đăng nhập qua thời gian phản hồi; đổi mật khẩu không đăng xuất thiết bị khác | Thời gian phản hồi như nhau; đổi mật khẩu thì đăng xuất thiết bị khác |
| Thấp | Nginx giới hạn 20MB, nhỏ hơn tệp tối đa 25MB; timeout 90s quá ngắn cho AI | Nâng lên 26MB; 180s |

## 4. Tối ưu
- Tab đang ẩn không còn hỏi máy chủ mỗi 10 giây (đồng bộ) và 30 giây (yêu cầu duyệt).
- Thêm chỉ mục CSDL: `ai_usage(month)`, `audit(at)`, `zalo_events(at)`, `hunt_projects(developer_key)`.
- Tự dọn dữ liệu cũ:
  - `zalo_events`: giữ 90 ngày;
  - nhật ký quét: giữ 1 năm;
  - nhật ký thao tác: giữ 2 năm;
  - bộ đếm đăng nhập sai và state OAuth hết hạn: dọn định kỳ.
- Service worker bỏ qua bộ đệm HTTP khi nạp bản mới và có trang dự phòng khi mất mạng.
- Thêm `test/openai-v462.test.js`. Kết quả kiểm thử: **41/41 đạt**.

## 5. Cập nhật lên VPS
```bash
npm run backup                 # sao lưu trước
# chép mã mới đè lên (GIỮ NGUYÊN .env và thư mục data/)
npm install --omit=dev
pm2 restart goku-crm
```
Sau khi khởi động lại:
1. Vào *AI Báo giá → ⚙ Cấu hình AI*.
2. Dán khoá OpenAI vào ô OpenAI.
3. Bấm **Lưu cấu hình OpenAI**, rồi bấm **Kiểm tra kết nối OpenAI**.

Nếu dùng file Nginx mẫu, cập nhật `proxy_read_timeout 180s` và `client_max_body_size 26m`.

**Lưu ý:** gói ChatGPT Plus/Team **không** bao gồm API. Khoá phải được tạo tại platform.openai.com → API keys, và tài khoản phải nạp tín dụng (Billing). Nếu chưa nạp, OpenAI trả lỗi 429 "quota".
