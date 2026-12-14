# Goku CRM V5.21 · Tài liệu bàn giao cho đội DEV

Tài liệu này dành cho anh em DEV tiếp quản phát triển. Đọc theo thứ tự: 1 → 4 để chạy được trong 15 phút, 5 → 9 để hiểu cách làm việc, 10 → 11 là các lưu ý và việc tồn đọng.

## 1. Tổng quan

- CRM nội bộ của GOKU Vietnam JSC: Lead, Cơ hội, AI Báo giá, Hợp đồng → Phiếu thu → Hoa hồng, Dự án (Project Manager), Marketing, Email Marketing, Zalo OA, Lark (lịch/mail), Trò chuyện, Nơi làm việc (chấm công, đơn từ), Tài chính & Tài sản, Trợ lý AI, Trung tâm quản trị.
- **Công nghệ:** Node.js ≥ 22.13, Express 4, `node:sqlite` (SQLite có sẵn trong Node, không cần MySQL), giao diện là PWA JavaScript thuần (không framework, không bước build). Thư viện npm chỉ có 3: `express`, `nodemailer`, `web-push`.
- **Chạy 1 tiến trình** (SQLite): PM2 `instances: 1`. Khoảng 80–250 MB RAM.
- **Quy mô mã:** ~16.000 dòng máy chủ (`server/`), 93 tệp JS + 39 tệp CSS giao diện, 70 tệp kiểm thử, 158 bài kiểm thử.
- Mọi giao diện/chuỗi hiển thị bằng **tiếng Việt**. Giữ nguyên khi sửa.

## 2. Chạy trên máy dev

```bash
node -v                                   # >= 22.13
npm install                               # cài cả 3 thư viện
cp .env.example .env                      # PUBLIC_URL=http://127.0.0.1:3000 khi dev
npm run create-admin -- admin "Tên Admin" MatKhauManh2026
npm run dev                               # node --watch, http://127.0.0.1:3000
npm test                                  # 158 bài, ~2–3 phút
```

- Dữ liệu nằm ở `data/` (SQLite + `secret.key` + tệp đính kèm + backup). **`data/` và `.env` đã nằm trong `.gitignore`, không bao giờ commit.**
- Mở `public/index.html` trực tiếp (không có máy chủ) → **chế độ DEMO/ngoại tuyến**, dữ liệu lưu trong trình duyệt. Bản gộp 1 tệp: `python3 scripts/build-offline.py` → `dist/Goku_CRM_V<phiên bản>_Offline.html`.
- Không có dữ liệu khách hàng thật trong repo, test hay gói phát hành. Dữ liệu mẫu trong test là tự tạo.

## 3. Cấu trúc thư mục

| Đường dẫn | Nội dung |
|---|---|
| `server/index.js` | Điểm vào: Express, middleware (Origin, đăng nhập, nén), API lõi, nạp các `mount*` của từng modul |
| `server/db.js` | Mở SQLite, tạo bảng nền, `audit()`, `tx()` |
| `server/state.js` | **Kho dữ liệu dùng chung** (xem mục 5) |
| `server/scope.js`, `field-guard.js`, `workflow.js` | Phân quyền dữ liệu, ẩn trường nhạy cảm, quy tắc nghiệp vụ phía máy chủ |
| `server/auth.js`, `config.js`, `settings.js` | Đăng nhập/phiên, cấu hình `.env`, cấu hình lưu trong CRM (mã hoá bằng `data/secret.key`) |
| `server/<tính năng>-vNN.js` | Mã theo tính năng; hậu tố là phiên bản đưa vào (`pmx.js`, `contracts-v515.js`…) |
| `public/index.html`, `manifest.webmanifest` | **Sinh tự động** bởi `npm run module:sync`, đừng sửa tay danh sách `<script>`/`<link>` |
| `public/assets/js/boot.js` | Khởi động: có máy chủ → đăng nhập + tải dữ liệu; không có → DEMO |
| `public/assets/js/vNN/…`, `public/assets/css/…` | Giao diện, thư mục theo phiên bản đưa vào (vì lịch sử); modul nào sở hữu tệp nào xem `modules/registry.json` |
| `public/assets/css/fonts/` | Font Be Vietnam Pro (SIL OFL 1.1, kèm giấy phép) |
| `modules/registry.json` | **Sổ đăng ký modul** (nguồn sự thật) |
| `scripts/` | `modules.mjs` (công cụ modul), `build-offline.py`, `backup.js`, `create-admin.js`, `reset-password.js`, `migrate-from.js`, `ui-check.mjs`, `capacity.mjs` |
| `deploy/` | `install.sh`, `update.sh` (cập nhật đầy đủ), `update-module.sh` (cập nhật 1 modul), `nginx-goku-crm.conf` |
| `test/` | `node:test`, tệp `*.test.js`; test nghiệp vụ gọi API thật bằng cách bật `server/index.js` ở cổng ngẫu nhiên với DB tạm |
| `docs/` | Hướng dẫn triển khai, tích hợp, từng tính năng (xem mục 12) |
| `CHANGELOG_V*.md` | Nhật ký từng phiên bản (tiếng Việt), V5.21 là mới nhất |

## 4. Triển khai (VPS aaPanel, Ubuntu, PM2 + Nginx)

- Cài lần đầu: `docs/HUONG-DAN-TRIEN-KHAI.md` và `deploy/install.sh`.
- Cập nhật **đầy đủ**: giải nén **đè** lên thư mục đang chạy (gói không chứa `.env`, `data/`) rồi `bash deploy/update.sh`. Script tự `backup`, `npm install --omit=dev`, khởi động lại PM2.
- Cập nhật **một modul**: `bash deploy/update-module.sh /đường/dẫn/goku-module-<id>-<ver>.zip && npm run module:sync`, sau đó người dùng Ctrl+F5.
- Quay lại bản trước: `npm run module:rollback` (modul) hoặc khôi phục từ `data/backups/`.
- **Phải giữ nguyên khi cập nhật:** `.env`, `data/` (CSDL, `secret.key`), cấu hình Zalo OA, AI, Lark, Google Drive, khoá VAPID, tài khoản. Mất `data/secret.key` = mất toàn bộ khoá API đã nhập trong CRM và khoá VAPID. Luôn sao lưu cùng CSDL.
- Cookie `Secure`, PWA và thông báo đẩy chỉ chạy khi `PUBLIC_URL` là `https://`.

## 5. Kiến trúc dữ liệu & phân quyền

1. **Kho trạng thái (`state.js`).** Trình duyệt giữ một đối tượng `state`; mỗi khoá cấp 1 là một dòng trong SQLite. Mảng bản ghi có `id` (leads, deals, contracts, receipts, tasks…) được lưu **từng bản ghi** và đồng bộ chênh lệch (`changesSince`, `applyOps`) nên 2 người sửa 2 bản ghi khác nhau không ghi đè nhau. Khoá cấu hình dạng khối bị giới hạn 8 MB (`MAX_VALUE_BYTES`). Một số khoá chỉ Admin được ghi (`ADMIN_KEYS`).
2. **Có 2 kiểu lưu:** (a) qua `state` chung (hầu hết module cũ); (b) bảng riêng + API riêng (Dự án `pmx_*`, Chat, Tài chính, Workplace, Email MKT…). Module mới nên dùng kiểu (b).
3. **Phân quyền thực thi ở MÁY CHỦ**, không tin trình duyệt: `scope.js` lọc bản ghi theo `none / own / team / all` cho từng phân hệ, `field-guard.js` ẩn trường nhạy cảm, các hook `check*Write` (`pm.js`, `mkt.js`, `requests.js`) từ chối ghi ngoài quyền. Ẩn menu ở giao diện chỉ là phần trình bày. Mọi tính năng mới **phải** kiểm tra quyền trong route.
4. **Vai trò:** `admin`, `bod`, `sales_director`, `sales_lead`, `sales`, `mkt_lead`, `mkt_staff`, `account_lead`, `account_staff`, `production_lead`, `production`, `project_admin`, `accountant`, `hr` (xem `ROLES` trong `server/auth.js`). Project Manager có thang riêng `none/read/node/manage/admin` (`server/pmx.js`, bảng `pmx_perms`).
5. **Ghi nhật ký:** `audit()` trong `db.js` cho thao tác nhạy cảm.
6. **Bí mật:** khoá API nhập trong CRM được mã hoá bằng `data/secret.key`, **không bao giờ trả về trình duyệt**. Không ghi khoá thật vào repo, test, gói phát hành.

## 6. Hệ thống modul (cần hiểu trước khi sửa)

Chi tiết đầy đủ: [`docs/MODULES.md`](MODULES.md). Tóm tắt thao tác:

```bash
npm run module:list                       # xem modul + phiên bản
npm run module:check                      # kiểm tra mỗi tệp thuộc đúng 1 modul, order khớp index.html
npm run module:bump -- <id> <x.y.z>       # tăng phiên bản (sửa registry.json)
npm run module:sync                       # sinh lại public/index.html + manifest.webmanifest
npm run module:pack -- <id>               # đóng gói dist/modules/goku-module-<id>-<ver>.zip (không đóng gói được core)
npm run module:install -- <zip> --root .  # cài gói (có kiểm tra phiên bản lõi, rollback)
```

Quy tắc:

- **Mỗi tệp (kể cả test) thuộc đúng 1 modul**, trái lại cài gói báo "thuộc 2 modul".
- `order` của JS và CSS phải **duy nhất** trong từng loại; thêm tệp mới thì chọn order chưa dùng rồi `module:sync`.
- Sửa `registry.json` bằng **thay chuỗi văn bản**, đừng nạp lại rồi dump JSON (sẽ làm đổi định dạng cả tệp).
- Chỉ sửa tệp của modul → bump modul đó → pack. Sửa tệp của `core` (khung giao diện, đăng nhập, phân quyền, DB, `index.js`…) → bump core → phát hành **bản đầy đủ**.
- Tệp tĩnh (font, dữ liệu) có thể khai trong `client.files`.

## 7. Quy trình phát hành (đang dùng, nên giữ)

1. Sửa mã + viết/sửa test cho đúng tính năng.
2. `npm run module:bump -- <id> <ver>` → `npm run module:sync` → `npm run module:check`.
3. `npm test` phải **xanh toàn bộ** (hiện 158/158).
4. `python3 scripts/build-offline.py` → bản HTML ngoại tuyến để xem nhanh (luôn kèm theo mỗi lần phát hành).
5. `npm run module:pack -- <id>` → zip modul.
6. **Thử cài sạch:** `git archive <commit trước> | tar -x -C <thư mục tạm>`, symlink `node_modules`, cài zip bằng `module:install --root .`, `module:sync`, `module:check`, rồi `diff -rq` với cây phát triển (bỏ `node_modules`, `dist`, `.git`, `data`, `CHANGELOG*`). Chỉ được lệch ở các tệp dự kiến.
7. Viết `CHANGELOG_V<số>.md` (tiếng Việt), commit.
8. Kiểm tra giao diện bằng Playwright (Chromium) hoặc `npm run ui-check` cho Máy tính/iPad/Điện thoại.

## 8. Quy ước mã

- Tệp nguồn có chú thích tiếng Việt, đầu mỗi tệp ghi phiên bản đưa vào và mục đích.
- Giao diện: JS thuần theo kiểu IIFE gắn vào `window` (vd `window.GokuPayTerms`, `window.p518Official`), render bằng chuỗi HTML + uỷ quyền sự kiện `data-a`. Cẩn thận XSS: luôn escape dữ liệu người dùng khi nối chuỗi HTML.
- Số tiền: số nguyên VND. Tính tiền/VAT dùng chung hàm lõi (`contractMoney`, `lineHasVat`…), không tính lại rải rác. Chú ý sai số số thực (xem vòng sửa lỗi trong `cleanLines`, `server/contracts-v51.js`).
- Máy chủ trả `{ ok: true, … }` hoặc `{ ok: false, error: 'thông báo tiếng Việt' }`, bọc route bằng `wrap`.
- Font: **Be Vietnam Pro** cho toàn bộ CRM (`public/assets/css/v517-font.css`, có alias `Open Sans` để mã cũ tự đổi). Không nạp font từ Google.
- Biểu tượng: SVG đơn sắc dùng `currentColor`, **không dùng emoji màu** trong giao diện chính.
- Commit nhỏ theo phiên bản/tính năng, thông điệp tiếng Việt như lịch sử git hiện có.

## 9. Kiểm thử

- `npm test` chạy `node --test test/*.test.js`. Test khởi động máy chủ thật với `DATA_DIR` tạm, chờ `/api/health`, rồi gọi API bằng `fetch`.
- Test giao diện thuần tính toán (vd `pmx-calc`, `payment-terms`) import trực tiếp tệp JS trình duyệt; tệp nào chỉ chạy trong trình duyệt (gắn `window`) thì không import vào test Node.
- Khi chạy giao diện bằng trình duyệt tự động trên CSDL mới: mở trang admin 1 lần để khởi tạo dữ liệu mẫu trước khi gọi API gieo dữ liệu; ẩn chuông thông báo `#g39-bell` để khỏi chặn click.
- `npm run ui-check` (cần cài Playwright) quét lỗi JS, tràn ngang, nút quá nhỏ trên 3 loại thiết bị.

## 10. Lưu ý & nợ kỹ thuật (nên xử lý dần)

1. **Mã giao diện kế thừa nhiều lớp (V2.x → V5.x):** thư mục `public/assets/js/vNN/` theo phiên bản đưa vào, một số tệp ghi đè hàm của tệp cũ qua `window`. Thứ tự nạp (`order`) quan trọng. Chưa có khung component thống nhất. Hướng đề xuất: gom dần theo modul và bỏ lớp ghi đè.
2. **Hai kiểu lưu dữ liệu** (kho `state` vs bảng riêng) cùng tồn tại; chưa có lớp truy cập dữ liệu thống nhất.
3. **README.md gốc và `README_V34/V35.md` đã cũ** (mô tả V3.x/V4.x). Nguồn đúng là tài liệu này, `docs/MODULES.md` và các `CHANGELOG_V*.md`.
4. **Khoá/phiên bản:** `registry.json` là nguồn sự thật cho phiên bản modul. Phiên bản lõi hiện 5.21.0 (đã đồng bộ với `package.json` và `boot.js`). Từ nay khi bump core nhớ đổi cả 3 chỗ.
5. **SQLite 1 tiến trình:** không scale ngang. Nếu cần nhiều tiến trình/HA thì phải chuyển DB.
6. **`acceptance-vat-v515.test.js`** nằm trong modul `revenue` dù kiểm tra cả Hợp đồng (chuyển sang `contracts` làm gói bị trùng sở hữu); nếu tách lại thì phải sửa registry cả hai phía.
7. **Tích hợp ngoài** (Zalo OA, Lark, OpenAI/Claude, Google Drive, Brevo/Zoho Mail) cần tài khoản và khoá thật; test chỉ kiểm tra logic và mô phỏng, **chưa kiểm chứng trực tiếp với dịch vụ thật** trong repo này.
8. **Bảo mật cần kiểm thử độc lập** trước khi mở rộng người dùng: phân quyền theo phạm vi, kiểm tra `Origin`, tệp đính kèm, webhook Zalo.

## 11. Việc đã hoàn thành gần nhất (V5.14 → V5.21)

- **V5.14** Trò chuyện nền trắng, menu trái kéo độ rộng, giao diện Sáng/Tối.
- **V5.15** Báo giá theo phân quyền Cơ hội, mẫu báo giá tự điền theo nhãn, nghiệm thu thiếu & VAT, đợt thanh toán Hoá đơn nháp → Đã thanh toán.
- **V5.16** Project Manager theo giao diện Goku PM gốc, ưu tiên, AI phân tích tiến độ, feedback → việc nhắc, xuất Excel/XML.
- **V5.17** Cột PM + Nhân sự triển khai, sửa nhanh tên, biểu tượng đơn sắc, **font Be Vietnam Pro toàn CRM**.
- **V5.18** Dòng nghiệm thu thiếu nhập VAT bằng số tiền khi chọn "Khác…"; mỗi đợt có nút **Báo Kế toán xuất hoá đơn nháp** / **Xuất hoá đơn chính thức**. Bản Hoàn chỉnh này nâng lõi lên 5.18.0 và gỡ hẳn link Google Fonts khỏi `index.html` và bản ngoại tuyến.
- **V5.19** Hợp đồng: cột Account, Loại dự án (có / không hoá đơn), bộ lọc nhiều điều kiện kiểu Lark, sắp xếp theo thời gian (`v519/contracts-filter.js`).
- **V5.20** Admin làm được việc Kế toán (phiếu thu, chi hoa hồng, hợp đồng); Cơ hội có cột Ngày tạo + lọc theo tháng + link Profile/Maptour/thư mục báo giá sửa được (`state.resourceLinks`); nút đóng nổi cho khung chi tiết (`v520/drawer-close.js`); @Tất cả cho mọi thành viên (trừ kênh toàn công ty).
- **V5.21** Kế toán gửi HĐN → tự lập Phiếu thu; xuất chính thức → phiếu "đã xuất hoá đơn"; thu tiền → đóng luồng hồ sơ, tệp chuyển `accArchive` (`server/contracts-v515.js`: `autoReceiptOnDraft/OnIssue/archiveCycle`); tab Chờ xác nhận / Chờ thanh toán (`tabOf` trong `v519/contracts-filter.js`); đính kèm bằng link + XML; email nhận hoá đơn; chat điện thoại bám bàn phím, nút ⋯ (`v521/chat-mobile.js`), nút thả cảm xúc dưới tin; CSS chống zoom iOS.

- **V5.22** CI/CD GitHub Actions; Cơ hội bắt buộc Ngày chốt (lọc tháng theo ngày chốt); Hợp đồng: bộ lọc chuẩn hoá, Admin hồ sơ xoá / chờ xoá, HĐ huỷ → huỷ phiếu chờ xác nhận + đóng việc (công nợ 0); Admin hồ sơ dùng AI Báo giá & gắn link báo giá; thông báo đơn từ tự đọc khi đơn đã xử lý; `v522/input-guard.js` chống nhảy chữ khi gõ tiếng Việt và giảm tải khi cửa sổ không dùng (xem `CHANGELOG_V522.md`).
- "Admin làm hợp đồng" = vai trò `project_admin` (Admin hồ sơ dự án / Sales Admin); "Admin quản trị" = `admin` (mọi quyền).

### Gợi ý backlog

- Hai test lỗi sẵn từ trước, phụ thuộc ngày giờ: `email-mkt-v47.test.js` và `pmx-v513.test.js` (không liên quan thay đổi gần đây) – nên sửa để CI xanh.
- Thanh ▲▼✓ của bàn phím iOS là của hệ điều hành; hiện chỉ làm mờ mũi tên. Muốn bỏ hẳn cần đổi ô nhập chat sang `contenteditable` (cần thử trên iPhone thật).
- Tab Chờ xác nhận / Chờ thanh toán đang theo cách hiểu của người phát triển (xem `tabOf`); đối chiếu lại với quy ước Lark của kế toán.

- Bắt buộc qua "Hoá đơn nháp" trước "Hoá đơn chính thức" (hiện cho phép bỏ qua, có thể bật cờ cấu hình).
- Chuẩn hoá một lớp truy cập dữ liệu; chuyển dần các khoá `state` còn lại sang bảng riêng.
- Viết lại README gốc; dọn các `README_V3x`.
- Thêm test giao diện tự động (Playwright) vào quy trình CI.
- Thiết lập CI (GitHub Actions): `npm ci`, `npm test`, `module:check`.

## 12. Tài liệu liên quan

- Triển khai: `docs/HUONG-DAN-TRIEN-KHAI.md`, `docs/HUONG-DAN-TRIEN-KHAI-V33.md`
- Tích hợp Claude/OpenAI, Lark, Zalo, phân quyền: `docs/HUONG-DAN-TICH-HOP.md`, `docs/HUONG_DAN_CLAUDE_V34.md`
- Modul: `docs/MODULES.md`
- Google Drive: `docs/HUONG_DAN_GOOGLE_DRIVE_V510.md` · Email MKT: `docs/HUONG_DAN_EMAIL_MKT_V47.md` · PWA: `docs/HUONG_DAN_PWA_V39.md`
- Import Lark Base: `docs/IMPORT_LARK_BASE.md` · Dự án: `docs/HUONG_DAN_DU_AN_V38.md`
- Kiểm tra giao diện/dung lượng: `docs/KIEM_TRA_GIAO_DIEN_VA_DUNG_LUONG_V464.md`
