# Goku CRM V4.6.3

## AI dùng OpenAI
- Mặc định **OpenAI** cho AI Báo giá, Trợ lý và AI Tìm khách hàng (`AI_PROVIDER=openai`, `HUNTER_PROVIDER=openai`). Nếu chưa có khoá OpenAI mà có khoá Claude, hệ thống dùng tạm Claude.
- Model mặc định: **`gpt-6.1-sol`**. Có sẵn trong danh sách chọn: `gpt-6-luna` (rẻ), `gpt-6-sol`.
- Chọn model riêng cho AI Tìm khách hàng (`OPENAI_HUNTER_MODEL`). Nếu model đang chọn không hỗ trợ tìm kiếm web, hệ thống tự chạy lại bằng `gpt-6.1-sol`.
- Ước tính chi phí theo model, đơn vị USD / 1 triệu token:
  - `gpt-6.1-sol` / `gpt-6-sol`: 2 / 10.
  - `gpt-6-luna`: 0,10 / 0,50.
- Mức suy luận chọn được: none / low / medium / high.
- Màn hình *Cấu hình → Kiểm tra kết nối AI* không còn chỉ ghi "Claude".

## Giao diện
- Menu trái:
  - Hợp đồng: biểu tượng **bắt tay**.
  - Phiếu thu: **tiền**.
  - Dự án: **cặp**.
  - Thông báo: **chuông**.
  - Chuông trên thanh trên cùng cũng đổi sang biểu tượng đơn sắc.
- AI Tìm khách hàng: toàn bộ emoji màu thay bằng biểu tượng nét đơn sắc, cùng màu chữ.
- Bỏ nhãn phiên bản cũ (V2.x / V3.x) còn sót trên các tiêu đề. Tiêu đề trang theo phiên bản ứng dụng.

## Trợ lý AI
- Tên hiển thị theo phiên bản ứng dụng: **Goku AI V4.6.3**, trên nút nổi, đầu cửa sổ chat và mục quản trị. Trước đây ghi "V3.0".
- Quản trị chọn hình đại diện trợ lý: **Robot Goku** hoặc **Mèo Goku**, tại *Cấu hình / Trung tâm quản trị → Trợ lý Goku AI*.
- Nhắc việc và lời chào hiện **đủ họ tên** người đăng nhập. Trước đây cắt còn 2 chữ cuối, ví dụ "trị Goku".

## Tổng quan → Tiến độ doanh số
- Bỏ biểu đồ minh hoạ cố định. Số liệu giờ là số thật, **cùng cách tính với Báo cáo**:
  - đếm cơ hội Chốt và Hoàn thành;
  - lấy giá trị trước VAT, đã trừ chiết khấu / refund;
  - ghi nhận theo ngày chốt, trong năm hiện tại.
- Mục tiêu lấy từ **Kế hoạch doanh số V4.6** (theo tháng, theo nhân sự). Có vạch mục tiêu từng tháng; tháng hiện tại được làm nổi.
- Danh sách Sales lấy từ tài khoản thật.

## Danh sách Sales
- Ô lọc và ô chọn Sales ở Tổng quan, Lead Marketing, Cơ hội, Hợp đồng lấy **tài khoản Sales đang hoạt động**. Không còn tên mẫu của bản demo.

## Tuỳ biến menu
- Thêm **Dự án**, **AI Báo giá**, **Zalo OA**, **Phòng Marketing** vào danh sách bật / tắt.
- Có 3 chế độ: **Theo phòng · Theo vai trò · Theo tài khoản**.
  - Thứ tự ưu tiên: tài khoản → vai trò → phòng.
  - Có nút bỏ cài đặt riêng của một tài khoản.
  - Ẩn menu không thay đổi quyền dữ liệu.

## Cập nhật lên VPS
```bash
npm run backup
# chép mã mới (giữ .env, data/)
npm install --omit=dev
pm2 restart goku-crm
```
Nếu `.env` đang có `OPENAI_MODEL=gpt-5.5`, đổi thành `gpt-6.1-sol`, hoặc chọn model trong *AI Báo giá → ⚙ Cấu hình AI*.
