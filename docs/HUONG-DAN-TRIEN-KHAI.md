# Hướng dẫn đưa Goku CRM V3.2 lên máy chủ aaPanel (Ubuntu 22)

Áp dụng cho máy chủ **150.95.115.180** (aaPanel 8.0.6, Ubuntu 22, 2 CPU, 2 GB RAM). CRM dùng khoảng 80–150 MB RAM, không ảnh hưởng 2 website đang chạy.

Tên miền ví dụ trong hướng dẫn: **crm.goku.agency**. Đổi thành tên miền anh muốn dùng.

---

## Bước 1. Trỏ tên miền

Vào trang quản lý DNS của tên miền `goku.agency` (nơi anh mua tên miền hoặc Cloudflare) và thêm bản ghi:

| Loại | Tên (Host) | Giá trị | TTL |
|---|---|---|---|
| A | `crm` | `150.95.115.180` | Auto / 300 |

- Nếu dùng **Cloudflare**: để đám mây **xám (DNS only)** trong lúc cấp SSL ở bước 5, sau đó có thể bật cam (Proxied) với chế độ SSL **Full (strict)**.
- Kiểm tra: mở Terminal của aaPanel, chạy `ping crm.goku.agency` → phải ra `150.95.115.180` (thường 5–30 phút).

## Bước 2. Cài Node.js 22

aaPanel → **App Store** → tìm **Node.js version manager** (hoặc "Node.js") → Cài → mở ra, cài bản **v22.x LTS** (bản 22.13 trở lên).

Kiểm tra trong **Terminal** của aaPanel:

```bash
node -v    # phải là v22.13.0 trở lên
```

> CRM dùng SQLite có sẵn trong Node 22 nên **không cần cài MySQL** hay gói biên dịch nào.

## Bước 3. Tải mã nguồn lên

1. aaPanel → **Files** → vào `/www/wwwroot/` → **New folder** `goku-crm`.
2. Vào thư mục đó → **Upload** file `goku-crm-v3.2.zip` → chuột phải → **Unzip** (giải nén thẳng vào `/www/wwwroot/goku-crm`, sao cho thấy ngay `package.json`, `server/`, `public/`).
3. Mở **Terminal** và chạy:

```bash
cd /www/wwwroot/goku-crm
npm install --omit=dev
cp .env.example .env
```

## Bước 4. Cấu hình `.env`

aaPanel → Files → mở `/www/wwwroot/goku-crm/.env` → sửa tối thiểu:

```ini
PORT=3000
HOST=127.0.0.1
PUBLIC_URL=https://crm.goku.agency
```

Các khoá AI / Lark / Zalo có thể điền sau (xem `HUONG-DAN-TICH-HOP.md`). Mỗi lần sửa `.env` phải **khởi động lại** dự án Node.

> Cổng 3000 đã bị dùng? Kiểm tra bằng `ss -ltnp | grep 3000`. Nếu có, đổi `PORT=3010` (và dùng 3010 ở bước 5).

Tạo tài khoản Admin (khuyến nghị làm ngay bằng lệnh, trước khi mở web):

```bash
cd /www/wwwroot/goku-crm
npm run create-admin -- thang "Trường Thắng" MatKhauManh2026
```

## Bước 5. Tạo dự án Node trong aaPanel và gắn tên miền

aaPanel → **Website** → tab **Node Project** → **Add Node project**:

| Mục | Giá trị |
|---|---|
| Project directory | `/www/wwwroot/goku-crm` |
| Project name | `goku-crm` |
| Run option / Start command | `start` (script trong package.json) hoặc lệnh `npm start` |
| Port | `3000` |
| Run user | `www` |
| Node version | v22.x |
| Domain | `crm.goku.agency` |

Bấm **Confirm**. aaPanel tự tạo Nginx reverse proxy từ tên miền vào cổng 3000 và giữ tiến trình chạy nền.

Bật HTTPS: trong danh sách Node Project → bấm **SSL** (hoặc Conf → SSL) → **Let's Encrypt** → chọn tên miền → **Apply** → bật **Force HTTPS**.

> Thư mục `data/` phải ghi được bởi user chạy dự án: `chown -R www:www /www/wwwroot/goku-crm/data` (nếu chạy bằng user `www`).

## Bước 6. Mở CRM và kiểm tra

1. Mở `https://crm.goku.agency` → màn hình **Đăng nhập** (nếu chưa tạo Admin ở bước 4, màn hình sẽ cho tạo Admin đầu tiên: làm ngay để không ai khác tạo trước).
2. Đăng nhập Admin → **Cấu hình** → **Thêm tài khoản** cho từng nhân sự (Sales, Marketing, Account, Sản xuất, Kế toán). Họ tên nên trùng tên đang dùng trong CRM để gắn đúng cơ hội và hoa hồng.
3. Khi đã thử xong với dữ liệu mẫu: **Cấu hình → Xoá dữ liệu mẫu, bắt đầu dữ liệu thật**.
4. Kiểm tra nhanh: `curl -s https://crm.goku.agency/api/health` → `{"ok":true,"app":"goku-crm",...}`.

## Bước 7. Sao lưu tự động

aaPanel → **Cron** → **Add task**:

- Type: **Shell Script** · Execution cycle: **Daily 02:15**
- Script:

```bash
cd /www/wwwroot/goku-crm && npm run backup
```

Bản sao lưu nằm ở `data/backups/` (giữ 30 bản gần nhất). Nên tải về máy hoặc đẩy lên Google Drive định kỳ. Admin cũng tải được bản sao lưu ngay trong **Cấu hình → Tải bản sao lưu CSDL**.

## Cập nhật phiên bản sau này

```bash
cd /www/wwwroot/goku-crm
npm run backup                         # sao lưu trước
# tải bản mới lên, giải nén đè (KHÔNG xoá .env và thư mục data/)
npm install --omit=dev
```

Rồi bấm **Restart** dự án trong Website → Node Project.

## Cách khác (không dùng giao diện Node Project)

```bash
cd /www/wwwroot/goku-crm && bash deploy/install.sh   # cài phụ thuộc + chạy bằng PM2
pm2 startup && pm2 save                              # tự chạy lại khi máy khởi động
```

Sau đó tạo website `crm.goku.agency` dạng **Reverse proxy** tới `http://127.0.0.1:3000` (Website → Add site → rồi Conf → Reverse proxy), hoặc dùng mẫu `deploy/nginx-goku-crm.conf`. Docker cũng được hỗ trợ: `docker compose up -d --build`.

## Xử lý sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| 502 Bad Gateway | Dự án Node chưa chạy hoặc sai cổng. Xem log trong Node Project → Log, hoặc chạy thử `npm start` trong Terminal để thấy lỗi. |
| Báo `node:sqlite` không tồn tại | Node cũ hơn 22.13. Cài lại Node v22 và chọn đúng phiên bản cho dự án. |
| `SQLITE_CANTOPEN` / không ghi được | `chown -R www:www /www/wwwroot/goku-crm/data` |
| Đăng nhập xong lại bị đẩy ra | `PUBLIC_URL` phải là `https://…` đúng tên miền; nếu chưa có SSL, tạm đặt `COOKIE_SECURE=false`. |
| Quên mật khẩu Admin | `npm run reset-password -- thang MatKhauMoi2026` |
| Sai mật khẩu quá nhiều lần | Đợi 15 phút hoặc khởi động lại dự án. |
