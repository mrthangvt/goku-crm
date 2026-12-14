# Kết nối Claude của công ty & AI báo giá học theo Goku (V3.6)

## 1. Dùng đúng tài khoản công ty

CRM gọi Claude qua **Claude API**, dùng khoá API của **tổ chức Goku trong Claude Console** (platform.claude.com).

- Gói Claude **Team / Pro trên claude.ai** (dùng để chat) **không bao gồm API**. API tính phí riêng theo token, thanh toán trong Console → Billing. Cùng email công ty đăng nhập được cả hai, nhưng là hai hạn mức khác nhau.
- Tạo khoá riêng: Console → **API Keys** → *Create Key*, đặt tên `goku-crm`, chọn workspace của Goku. Nên đặt **giới hạn chi tiêu** cho workspace.
- Chỉ dán khoá vào `.env` trên máy chủ, không gửi qua chat/Zalo:

```ini
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-sonnet-5-5
AI_MONTHLY_BUDGET_USD=30
AI_PRICE_INPUT_PER_M=2
AI_PRICE_OUTPUT_PER_M=10
AI_MAX_TOKENS=2500
```

- Khởi động lại CRM → đăng nhập **Admin → Cấu hình → Kiểm tra kết nối Claude**. Màn hình báo khoá có hoạt động, model đang cấu hình có trong tài khoản, và liệt kê các model khả dụng. Nếu báo model không có, chọn một model trong danh sách và sửa `ANTHROPIC_MODEL`.

## 2. AI "được huấn luyện" theo Goku như thế nào

Claude không bị huấn luyện lại (không fine-tune). Thay vào đó, **mỗi lần gọi** máy chủ ghép ngữ cảnh đúng của Goku:

1. **Quy tắc báo giá Goku** (không bịa giá, VAT; phân biệt tour thật/3D, UE/render…).
2. **Toàn bộ Ratecard hiện hành** từ máy chủ (bản gốc + chỉnh sửa đã duyệt). Phần này được cache 5 phút → lần gọi sau chỉ tính khoảng 10% chi phí phần Ratecard.
3. **5 báo giá Goku đã chốt có brief giống nhất**, kèm những gì Sales đã sửa so với AI ("bỏ [mã], [mã] 2 → 4").
4. **Kinh nghiệm đã duyệt liên quan nhất** trong *Kho kinh nghiệm báo giá* (V3.4).

Càng nhiều báo giá thật được duyệt, Claude càng đề xuất giống cách Goku làm.

### Vòng học hằng ngày

1. Sales: AI Báo giá → chọn Cơ hội, nhóm dịch vụ, nhập brief → **✦ Claude phân tích & chọn Ratecard**.
2. Sales chỉnh bằng lời ở khung **"Chỉnh báo giá bằng lời với Claude"**, hoặc sửa trực tiếp số lượng/giá.
3. Sales bấm **💾 Lưu báo giá vào Cơ hội**. Giá trị trước VAT, dịch vụ và các dòng được ghi vào Cơ hội. Báo giá cuối được gửi vào kho học, ở trạng thái chờ duyệt.
4. Sales Director / Admin: AI Báo giá → **📚 Kinh nghiệm báo giá** → mục **"Báo giá đã chốt – AI học từ thực tế"** → **✓ Duyệt** những báo giá chuẩn, **Loại** những báo giá đặc biệt không nên làm mẫu.

> Trước khi gửi cho AI học, xoá số điện thoại, giá đàm phán riêng hoặc thông tin nhạy cảm khỏi brief.

### Khởi động nhanh

Nhập 15–30 báo giá thực tế gần đây: mở từng Cơ hội đã chốt, dán brief, chọn đúng các mã Ratecard và số lượng như báo giá đã gửi khách, rồi bấm Lưu báo giá vào Cơ hội. Sales Director tích "Duyệt luôn" khi lưu.

## 3. Chi phí ước tính (Sonnet, giá tham khảo $2 / $10 mỗi triệu token)

| Thao tác | Token vào | Token ra | Chi phí |
|---|---|---|---|
| Phân tích brief & đề xuất (lần đầu trong 5 phút) | ~17.000 | ~800 | ~$0,05 |
| Lần tiếp theo (Ratecard đã cache) | ~2.000 + 15.000 cache | ~800 | ~$0,015 |
| Chỉnh bằng lời | tương tự | ~600 | ~$0,01–0,04 |

Hạn mức `AI_MONTHLY_BUDGET_USD=30` tương đương khoảng 800–2.000 lượt mỗi tháng. CRM tự dừng AI khi chạm hạn mức; đây không thay cho giới hạn chi tiêu đặt trong Console.

## 4. Nâng cấp từ V3.3 đang chạy (crm.vietnamchuyenminh.com)

1. Sao lưu: `npm run backup` (hoặc tải bản sao lưu trong Cấu hình), sao chép `.env`.
2. Giải nén V3.6 vào **thư mục mới**, chép `.env` và thư mục `data/` sang, chạy `npm ci --omit=dev && npm test`.
3. Đổi thư mục dự án trong aaPanel → Node Project sang thư mục mới, rồi bấm Restart.
4. Đăng nhập Admin → Cấu hình → Kiểm tra hệ thống + Kiểm tra kết nối Claude.

Dữ liệu V3.3 được giữ nguyên; các bảng mới (kho học AI) tự tạo khi khởi động.
