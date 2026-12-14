# Hướng dẫn chuẩn bị Claude AI cho Goku CRM V3.4

> Tài liệu chuẩn bị kết nối. **Chưa bật API trên VPS** cho đến khi nghiệm thu bản offline. Không gửi hoặc dán API key vào chat, ảnh chụp hay tệp HTML.

## 1. Chuẩn bị tài khoản

1. Mở **https://platform.claude.com/** (Claude Console), đăng ký/đăng nhập tài khoản tổ chức của Goku, hoàn tất bước thanh toán hoặc nạp tín dụng API tùy chính sách tài khoản.
2. Trong Console, tìm **API Keys** và tạo một khóa riêng cho **Goku CRM**, không dùng chung khóa với các dự án khác.
3. Giao khóa cho người có quyền triển khai backend; chỉ lưu trong `.env` trên máy chủ Node.js. Cân nhắc đặt giới hạn chi tiêu/usage ở Console.
4. Trên môi trường **nội bộ/Ubuntu**, cấu hình các biến (giữ nguyên giá trị khác trong `.env`):

```ini
ANTHROPIC_API_KEY=CHEN_KHOA_BI_MAT_TRUC_TIEP_TREN_SERVER
ANTHROPIC_MODEL=claude-sonnet-5-5
AI_MONTHLY_BUDGET_USD=30
AI_PRICE_INPUT_PER_M=2
AI_PRICE_OUTPUT_PER_M=10
AI_MAX_TOKENS=2000
```

Giá `$2 / 1 triệu token đầu vào` và `$10 / 1 triệu token đầu ra` là giá tham khảo của Claude Sonnet 5.5 tại thời điểm soạn tài liệu (10/2026); kiểm tra lại ở Console trước khi chạy. `AI_MONTHLY_BUDGET_USD` là ngưỡng do phần mềm tự tính dựa trên token, **không thay cho giới hạn và cảnh báo hóa đơn từ Anthropic**.

## 2. Nguyên lý kết nối

`Trình duyệt nhân viên → /api/ai/brief /api/ai/quote → Máy chủ Node.js → API Anthropic`.

Khóa API chỉ có trên máy chủ. CRM dùng `x-api-key`, `anthropic-version`, API Messages của Claude; trình duyệt không nhìn thấy khóa. Hãy bảo vệ `.env` bằng quyền hệ thống, chỉ tài khoản dịch vụ đọc được.

**HTML offline** chỉ có chế độ rà soát brief bằng tiêu chí và danh mục Ratecard; không thể gọi Claude thật. Không nhập khóa vào HTML, Console DevTools hoặc phần quản trị Ratecard.

## 3. Cấu hình sau khi nghiệm thu offline

1. Sao lưu VPS CRM: `.env`, `data/` SQLite, ZIP phiên bản cũ.
2. Cài V3.4 vào thư mục phiên bản mới và chạy `npm ci --omit=dev && npm test` với Node ≥22.13, trước khi thay thế ứng dụng đang chạy.
3. Ghi `ANTHROPIC_API_KEY` vào `.env` trên VPS, không đưa `.env` vào ZIP hay Git.
4. Khởi động lại dịch vụ riêng CRM. **Chưa làm việc này trong giai đoạn phát triển offline.**
5. Đăng nhập Admin/Sales có quyền AI Báo giá, mở **AI Báo giá → Kết nối Claude → Kiểm tra kết nối**. `enabled=true` chỉ cho biết khóa đã được cấu hình, không chứng minh khóa hợp lệ và còn tín dụng. Sau đó dùng một brief phi nhạy cảm, gọi phân tích thật để xác minh API, quota và đầu ra.
6. Kiểm tra logs máy chủ, hạn mức, số hạng mục được đối chiếu, lỗi xác thực 401/403, hạn mức API 429, phản hồi JSON, và quyền truy cập.

## 4. Quy tắc phân tích V3.4

- Claude đọc brief, hỏi thêm phạm vi, đầu vào, đầu ra, khối lượng và thời hạn.
- Claude **chỉ đề xuất mã Ratecard hợp lệ trong danh mục gửi lên**; không được tự phát sinh SKU, đơn giá, VAT, điều khoản hoặc số lượng.
- Số lượng chưa rõ được lưu là **cần xác nhận**, không tự lấy 1. Danh mục chưa có giá vẫn là **chờ giá**.
- Mọi đề xuất cần người lập báo giá soát lại VAT, điều khoản, số lượng, công việc ngoài phạm vi; người có quyền phê duyệt kiểm tra trước khi gửi khách hàng.

## 5. Dùng kho kinh nghiệm

Tại **AI Báo giá → Kinh nghiệm báo giá**:

- Admin/Sales Director lưu tình huống, nguồn, brief, hướng hỏi thêm, đầu ra.
- Nội dung mới hoặc nhập JSON đều ở trạng thái **Chờ duyệt**.
- Chỉ tình huống **Đã duyệt** được máy chủ nạp vào ngữ cảnh Claude mỗi lần phân tích quote/brief (không phải huấn luyện trọng số AI).
- Không đưa CCCD, email riêng, số tài khoản, điều khoản NDA hoặc mật khẩu vào kho tri thức.

## 6. Bảo mật & quản lý chi phí

- Khóa API dùng riêng cho môi trường phát triển / thử nghiệm / vận hành khi có thể.
- Giới hạn quyền sử dụng AI theo phòng ban; giám sát số lượt gọi và chi phí thực tế tại Console Anthropic.
- Xử lý lỗi AI bằng cách giữ nguyên bản nháp gần nhất; không tự tạo giá để tránh báo giá sai.
- Việc gửi brief khách hàng ra nhà cung cấp AI phải tuân theo nghĩa vụ bảo mật và thỏa thuận của Goku với khách hàng. Ẩn thông tin định danh không cần thiết.

Nguồn xác minh mô hình/giá: https://platform.claude.com/docs/en/models/sonnet-5-5/overview
