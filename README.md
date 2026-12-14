> **V5.18 – BẢN HOÀN CHỈNH CHO ĐỘI DEV:** đọc [`docs/DEV_HANDOVER.md`](docs/DEV_HANDOVER.md) trước tiên (cách chạy, kiến trúc, hệ thống modul, quy trình phát hành, nợ kỹ thuật). Phần mô tả bên dưới là lịch sử V3.x–V4.x; nguồn mới nhất là `docs/DEV_HANDOVER.md`, `docs/MODULES.md` và `CHANGELOG_V518.md`.
>
> **V4.8.0 (mới nhất):** trợ lý AI 2 robot chuyển động, cập nhật giao diện tự động & chắc chắn (mã bản dựng theo nội dung, /reset), ẩn menu không được phân quyền, sửa bố cục VAT trong Cơ hội – xem [`CHANGELOG_V48.md`](CHANGELOG_V48.md).
>
> **V4.7.0:** lưu theo bản ghi (hết giới hạn 8 MB, nhanh hơn ~20 lần), Zalo OA trả lời thật + giao diện chat mới, Email Marketing (Brevo miễn phí), Quản lý dự án kiểu Lark (Sprint, Velocity, nhắc hạn), Kế hoạch MKT tổng thể có timeline – xem [`CHANGELOG_V47.md`](CHANGELOG_V47.md).
>
> **V4.6.4:** `npm run ui-check` kiểm tra giao diện Máy tính/iPad/Điện thoại, `npm run capacity` dự báo dung lượng, menu iPad thu gọn – xem [`CHANGELOG_V464.md`](CHANGELOG_V464.md).
>
> **V4.6.3:** OpenAI gpt-6.1-sol / gpt-6-luna cho AI Báo giá & AI Tìm khách hàng, biểu tượng đơn sắc, tiến độ doanh số thật ở Tổng quan, tuỳ biến menu theo phòng/vai trò/tài khoản, chọn hình trợ lý Robot/Mèo – xem [`CHANGELOG_V463.md`](CHANGELOG_V463.md).
>
> **V4.6.2:** AI Báo giá & Trợ lý chạy được bằng **OpenAI** (hoặc Claude), nút kiểm tra kết nối OpenAI, sửa lỗi bảo mật & tối ưu – xem [`CHANGELOG_V462.md`](CHANGELOG_V462.md).
>
> **V4.6:** Mục tiêu kinh doanh & KPI trong Tổng quan, hoa hồng theo chính sách KPI (không nhìn chéo), chiết khấu/refund, lịch thanh toán + nhắc AI, phiếu thu nhiều bước hoá đơn, dự án không ký HĐ – xem [`CHANGELOG_V46.md`](CHANGELOG_V46.md).
>
> **V4.5:** AI Tìm khách hàng có thẻ 📌 Nguồn quét – nhập danh sách link nhóm Facebook / fanpage / diễn đàn / website, AI chỉ quét đúng các nguồn đó – xem [`CHANGELOG_V45.md`](CHANGELOG_V45.md).
>
> **V4.4:** Bảng tin dự án chuyển vào Phòng Marketing; thêm Công trình trọng điểm, Khu công nghiệp; ❤ Tiềm năng; giao Sales / MKT tìm hiểu sâu – xem [`CHANGELOG_V44.md`](CHANGELOG_V44.md).
>
> **V4.3:** AI Tìm khách hàng  Bảng tin dự án – xem [`CHANGELOG_V43.md`](CHANGELOG_V43.md), [`docs/HUONG_DAN_AI_TIM_KHACH_V43.md`](docs/HUONG_DAN_AI_TIM_KHACH_V43.md).
> **V4.1 (mới nhất):** Phòng Marketing làm lại – xem [`CHANGELOG_V41.md`](CHANGELOG_V41.md).
> **V4.0 (mới nhất):** phân quyền chi tiết theo nhân viên, trung tâm thông báo, Việc cần làm dạng nhắc việc – xem [`CHANGELOG_V40.md`](CHANGELOG_V40.md).
> **V3.9 (mới nhất):** ứng dụng cài đặt (PWA) & thông báo Goku Bell – xem [`CHANGELOG_V39.md`](CHANGELOG_V39.md), [`docs/HUONG_DAN_PWA_V39.md`](docs/HUONG_DAN_PWA_V39.md).

> **V3.4:** đọc [`README_V34.md`](README_V34.md), [`docs/HUONG_DAN_CLAUDE_V34.md`](docs/HUONG_DAN_CLAUDE_V34.md), [`docs/QUY_TRINH_HUAN_LUYEN_BAO_GIA_GOKU_V34.md`](docs/QUY_TRINH_HUAN_LUYEN_BAO_GIA_GOKU_V34.md).

# Goku CRM V3.3 – Bản tiếp nhận & tối ưu từ mã nguồn anh cung cấp

Đây là bản nâng cấp trực tiếp từ `goku-crm-v3.2.zip` người dùng tải lên, không thay thế bằng bộ demo V3.2 khác. Mã nguồn vẫn giữ các phân hệ và giao diện trong gói gốc.

**Thay đổi V3.3:**
- Củng cố kiểm tra nghiệp vụ Phiếu thu/Hoa hồng ở máy chủ cho cả hai kiểu đồng bộ `items` và `set`; chặn tiền thu vượt tổng hợp đồng, số tiền không hợp lệ, xóa/sửa phiếu đã xác nhận.
- Chỉ Admin hoặc Kế toán xác nhận thu/chi hoa hồng. Bản xem thử không phân quyền thật; máy chủ mới là nơi thực thi.
- Admin/Director mới chỉnh được Ratecard; nhân viên không thể thay cấu hình Admin bằng lời gọi API tự tạo.
- Claude AI API kiểm quyền phòng ban từ ma trận `v24.permissions`, Zalo gửi tin và Lark gửi mail kiểm quyền vai trò.
- API ghi dữ liệu kiểm tra `Origin` so với `PUBLIC_URL`; thư mục assets nội bộ yêu cầu đăng nhập khi dùng máy chủ.
- Chặn web tự tạo tài khoản Admin khi chưa cấu hình `WEB_SETUP_TOKEN`: nên chạy lệnh `npm run create-admin` từ terminal VPS.
- Bản demo HTML gộp riêng để xem nhanh, không phải bản vận hành thật.

**Chưa giải quyết hoàn toàn:** mã frontend vẫn còn nhiều lớp kế thừa V2.x trong các phân hệ (chưa được tái cấu trúc thành khung component duy nhất). Dữ liệu demo không đại diện thực tế. Thông tin tài chính và quyền người dùng cần kiểm thử độc lập trước khi đưa dữ liệu khách hàng thật lên VPS. API Claude/Lark/Zalo cần tài khoản và quyền thật, chưa kiểm chứng live ở lượt này.

---

# Goku CRM V3.3

CRM nội bộ của Goku Việt Nam: Lead Marketing, Cơ hội & Quote, AI báo giá (Claude), **Hợp đồng → Phiếu thu → Hoa hồng thực thu**, Lịch công ty & Email (Lark), Zalo OA, Phòng Marketing, Trung tâm quản trị.

- Hướng dẫn đưa lên máy chủ aaPanel và trỏ tên miền: [`docs/HUONG-DAN-TRIEN-KHAI.md`](docs/HUONG-DAN-TRIEN-KHAI.md)
- Kết nối Claude, Lark, Zalo OA và phân quyền: [`docs/HUONG-DAN-TICH-HOP.md`](docs/HUONG-DAN-TICH-HOP.md)
- Thay đổi so với V3.1: [`CHANGELOG.md`](CHANGELOG.md)

## Chạy nhanh

```bash
# Node.js >= 22.13
npm install --omit=dev
cp .env.example .env            # điền PUBLIC_URL, khoá API
npm run create-admin -- thang "Trường Thắng" MatKhauManh2026
npm start                       # http://127.0.0.1:3000
npm test                        # kiểm thử gộp dữ liệu & phân quyền
```

Mở `public/index.html` trực tiếp (không có máy chủ) sẽ chạy **chế độ DEMO**: dữ liệu mẫu, lưu trong trình duyệt, AI/Lark/Zalo ở dạng mô phỏng như V3.1.

## Cấu trúc

```
server/            Máy chủ Node (Express + SQLite có sẵn của Node 22)
  index.js         Định tuyến API, phục vụ giao diện
  auth.js          Đăng nhập, phiên, mật khẩu (scrypt), vai trò
  state.js         Dữ liệu dùng chung, gộp theo từng bản ghi, kiểm quyền tài chính
  ai.js            Claude: báo giá, khai thác brief, hỏi kho kiến thức, hạn mức chi phí
  lark.js          Lark Calendar, Approval (nghỉ phép), Mail
  zalo.js          Zalo OA: OAuth v4 + PKCE, webhook có kiểm chữ ký, gửi tin tư vấn
public/
  index.html       Trang chính
  assets/css/      app.css (giao diện V3.1 đã gộp) + v32.css
  assets/js/boot.js        Khởi động: phát hiện máy chủ, đăng nhập, tải dữ liệu
  assets/js/modules/       12 phân hệ V3.1 tách theo chức năng, giữ nguyên giao diện
  assets/js/v32/           sync · accounts · revenue · integrations · finalize
  assets/data/             Ratecard 2026, mẫu Excel báo giá
scripts/           create-admin, reset-password, backup
deploy/            install.sh (PM2), nginx-goku-crm.conf
test/              Kiểm thử máy chủ
data/              (tạo khi chạy) CSDL goku-crm.sqlite, backups/, logs/
```

## API chính

| Đường dẫn | Mô tả |
|---|---|
| `GET /api/health` | Kiểm tra máy chủ |
| `POST /api/auth/login` · `logout` · `GET /api/auth/me` · `POST /api/auth/password` | Đăng nhập |
| `GET/POST /api/users`, `PATCH /api/users/:id` | Quản lý tài khoản (Admin) |
| `GET /api/state`, `GET /api/state/changes?since=`, `POST /api/state/ops` | Dữ liệu CRM dùng chung |
| `GET /api/audit`, `GET /api/backup` | Nhật ký, sao lưu (Admin) |
| `GET /api/ai/status`, `POST /api/ai/quote` · `brief` · `ask` | Claude |
| `GET /api/lark/status`, `POST /api/lark/sync`, `GET /api/lark/mail`, `POST /api/lark/mail/send`, `POST /api/lark/calendar/events` | Lark |
| `GET /api/zalo/status`, `GET /api/zalo/oauth/start`, `/api/zalo/oauth/callback`, `POST /api/zalo/webhook`, `POST /api/zalo/send` | Zalo OA |
