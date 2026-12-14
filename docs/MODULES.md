# Goku CRM V5.4 · Modul theo menu

Từ V5.4, CRM được chia thành **modul**: mỗi menu (Trò chuyện, Dự án, Hợp đồng…) là một modul có **phiên bản riêng**.
Khi chỉ một menu có bản mới, chỉ cần cài gói của modul đó – nhẹ hơn, nhanh hơn, không phải chạy lại toàn bộ CRM.
Phần dùng chung cho mọi menu là modul **core (lõi)**; đổi lõi thì vẫn cập nhật toàn bộ như trước.

## 1. Sổ đăng ký modul

Một tệp duy nhất: `modules/registry.json` (nguồn sự thật). Mỗi modul gồm:

| Trường | Ý nghĩa |
|---|---|
| `id` | mã modul (chữ thường, vd `chat`) – tên gói `goku-module-<id>-<version>.zip` |
| `name` | tên tiếng Việt hiển thị |
| `version` | phiên bản riêng của modul (mặc định 5.4.0) |
| `menu` | các trang (page id) thuộc modul, vd `["calendar","mail"]` |
| `minCore` | phiên bản lõi tối thiểu modul cần |
| `updatedAt` | ngày cài / cập nhật gần nhất |
| `client.js` / `client.css` | danh sách tệp giao diện, mỗi tệp có `order` = **thứ tự nạp toàn cục** |
| `client.files` | tệp tĩnh khác (dữ liệu, thư viện) |
| `server` | tệp máy chủ của modul (gồm cả tệp giao diện mà máy chủ đọc khi khởi động, vd `public/assets/js/v46/sales-calc.js`) |
| `tests` | tệp kiểm thử của modul |
| `dependencies` | (tuỳ chọn) thư viện npm mới modul cần, vd `{ "abc": "1.2.3" }` |

Tệp **không di chuyển**: sổ đăng ký trỏ tới đường dẫn hiện tại (`public/assets/js/v49/chat.js`…), nên không vỡ import / đường dẫn.

### Danh sách modul

| id | Tên | Menu | JS | CSS | Máy chủ |
|---|---|---|---|---|---|
| core | Lõi hệ thống (khung giao diện, đồng bộ, đăng nhập, phân quyền, CSDL, đẩy thông báo, AI dùng chung) | – | 9 | 11 | 16 |
| chat | Trò chuyện | chat | 4 | 2 | 1 |
| dashboard | Tổng quan (mục tiêu, KPI, hoa hồng Sales) | dashboard | 2 | 0 | 2 |
| customers | Khách hàng | customers, contacts | 2 | 1 | 0 |
| leads | Lead Marketing (duyệt sửa / xoá Lead) | leads | 1 | 0 | 1 |
| zalo | Zalo OA | zalo | 2 | 1 | 1 |
| deals | Cơ hội | deals | 3 | 1 | 1 |
| quotes | AI Báo giá (Ratecard, mẫu Excel) | aiQuotes | 15 | 1 | 2 |
| projects | Dự án | projects | 4 | 3 | 4 |
| contracts | Hợp đồng | contracts | 1 | 1 | 1 |
| revenue | Phiếu thu & Doanh thu | receipts | 1 | 0 | 0 |
| tasks | Việc cần làm | tasks | 2 | 0 | 0 |
| calendar | Lịch công ty & Email Lark | calendar, mail | 3 | 1 | 2 |
| workplace | Nơi làm việc | workplace | 3 | 1 | 1 |
| notifications | Thông báo | notifications | 1 | 0 | 0 |
| marketing | Phòng Marketing | marketing | 3 | 2 | 4 |
| email | Email Marketing (thẻ trong Phòng Marketing) | marketing | 1 | 1 | 1 |
| reports | Báo cáo | reports | 1 | 0 | 0 |
| hunter | AI Tìm khách hàng & Bảng tin dự án | marketing, projectNews | 1 | 1 | 1 |
| admin | Trung tâm quản trị · Tài khoản · Cấu hình | adminCenter, settings | 9 | 1 | 2 |
| assistant | Trợ lý AI (robot góc phải) | robot trợ lý | 3 | 1 | 2 |
| finance | Tài chính & Tài sản (sổ thu chi, tiền về từ phiếu thu, báo cáo, đề xuất chi, tài sản + QR, license, kiểm kê – chỉ BOD & Kế toán) | finance | 3 | 1 | 2 |

Xem bản mới nhất: `npm run module:list` hoặc **Trung tâm quản trị → Modul & phiên bản** (chỉ Admin, chỉ xem).

Ghi chú phân loại: trang danh sách Lead nằm trong `01-core.js` (lõi); `server/ai.js` (bộ gọi AI) và `server/push.js`
(thông báo đẩy) ở lõi vì nhiều menu dùng chung; CSS theo phiên bản cũ (`v32.css` … `v46.css`) dùng cho nhiều trang nên ở lõi.

## 2. Trình duyệt nạp theo modul như thế nào

- Máy chủ đọc sổ đăng ký, sắp tệp theo `order` (giữ **đúng thứ tự cũ** – tệp sau vá hàm của tệp trước) và gắn
  `?v=<phiên bản modul>-<băm nội dung modul>` cho từng tệp (`window.GOKU_ASSET_V`).
- Cập nhật 1 modul → chỉ URL của modul đó đổi → trình duyệt / service worker chỉ tải lại phần đó; bộ đệm
  `goku-assets-v54` của các modul khác được giữ nguyên.
- Máy chủ tự đọc lại sổ đăng ký khi tệp thay đổi (trong ~2 giây) → **modul chỉ có giao diện không cần khởi động lại máy chủ**.
  Mã bản dựng đổi theo nên người dùng đang mở CRM thấy thông báo "Có bản cập nhật".
- Sổ đăng ký hỏng / thiếu → máy chủ dùng danh sách tĩnh trong `public/index.html` như các bản trước.
- Bản offline (`python3 scripts/build-offline.py`) vẫn nạp theo `public/assets/js/manifest.json` và nhúng sổ đăng ký để tab
  "Modul & phiên bản" hiển thị.

## 3. Cập nhật 1 modul trên VPS

```bash
cd /www/wwwroot/goku-crm
# 1) chạy thử – kiểm tra gói, liệt kê tệp sẽ đổi, KHÔNG ghi gì
bash deploy/update-module.sh /root/goku-module-chat-5.4.1.zip --dry-run
# 2) cài thật
bash deploy/update-module.sh /root/goku-module-chat-5.4.1.zip
#    (tương đương: npm run module:install -- /root/goku-module-chat-5.4.1.zip)
```

Công cụ sẽ:
1. Kiểm tra gói: đúng cấu trúc (`module.json`, `checksums.sha256`, `files/…`), **sha256 từng tệp**, đường dẫn an toàn
   (chặn `..`, đường dẫn tuyệt đối, liên kết tượng trưng – chống zip-slip), chỉ ghi đúng các tệp khai báo của modul đó,
   không bao giờ đụng `.env`, `data/`, `node_modules/`, `package.json`, tệp của modul khác hay của lõi; `minCore` ≤ lõi đang chạy;
   không hạ phiên bản (trừ khi `--force`).
2. Sao lưu tệp cũ của modul vào `data/backups/modules/<id>-<phiên bản cũ>-<thời gian>/`.
3. Chép tệp mới (ghi tạm rồi đổi tên), gỡ tệp không còn thuộc modul, cập nhật phiên bản trong `modules/registry.json`.
4. **Chỉ khởi động lại máy chủ khi phần máy chủ của modul thay đổi** (`pm2 reload goku-crm`; tên app đổi bằng biến
   `GOKU_PM2_APP`). Modul chỉ có giao diện → không khởi động lại.
5. Modul khai báo thư viện mới (`dependencies`) → báo và chạy `npm install` cho thư viện đó.
6. Kiểm tra `.env`, `data/secret.key` không đổi và chạy `npm run migrate -- --check` (cấu hình AI / Zalo OA / Lark).

### Quay lại bản trước

```bash
npm run module:rollback -- chat            # quay lại bản ngay trước (gọi nhiều lần để lùi tiếp)
npm run module:rollback -- chat --list     # xem các bản sao lưu
npm run module:rollback -- chat --to chat-5.4.0-2026-10-27-14-05-00
```

## 4. Khi nào phải cập nhật TOÀN BỘ

- Lõi (`core`) thay đổi: `01-core.js`, đồng bộ, đăng nhập, phân quyền, `server/index.js`, `state.js`, CSDL, service worker…
- Modul mới (menu mới) hoặc thay đổi `package.json`.
- Gói báo "cần lõi ≥ x.y.z".

Cách làm như cũ: giải nén bản đầy đủ đè lên thư mục đang chạy rồi `bash deploy/update.sh` (sao lưu → npm install → pm2 restart).
Bản đầy đủ mang theo `modules/registry.json` của bản phát hành (phiên bản modul theo bản đó).

## 5. Quy ước cho lập trình viên

- **Tệp mới đặt vào modul của menu nó phục vụ.** Thêm vào `client.js` / `client.css` / `server` / `tests` của modul đó trong
  `modules/registry.json`. Tệp dùng chung nhiều menu → `core` (hoặc modul chính của nó, ghi chú trong `note`).
- `order`: số thứ tự nạp toàn cục (đang cách nhau 10). Chèn tệp mới giữa hai tệp bằng số ở giữa (vd 685). Không trùng.
  `v46/ui-v463.js` và `v32/finalize.js` luôn nạp sau cùng.
- Sau khi sửa sổ đăng ký: `npm run module:sync` (ghi lại danh sách tĩnh trong `public/index.html` + `manifest.json`) rồi
  `npm run module:check` (mọi tệp thuộc đúng 1 modul, thứ tự khớp). `npm test` kiểm tra lại điều này (`test/modules-v54.test.js`).
- Tệp máy chủ mới của modul chỉ dùng được nếu được `import` từ tệp máy chủ sẵn có của modul; đăng ký route mới trong
  `server/index.js` là thay đổi lõi.
- Tệp giao diện mà máy chủ đọc khi khởi động (vd `sales-calc.js`, `mkt-calc.js`, `assistant-core.js`) phải liệt kê thêm trong
  `server` để công cụ biết cần khởi động lại.
- Phát hành bản vá 1 modul:
  ```bash
  npm run module:bump -- chat 5.4.1        # hoặc bỏ số để tự +1 bản vá
  npm test
  npm run module:pack -- chat --notes "Sửa lỗi gửi tệp"   # → dist/modules/goku-module-chat-5.4.1.zip
  npm run module:pack -- --all             # đóng gói mọi modul (trừ core)
  ```
  Ghi chú thay đổi dài có thể để ở `modules/notes/<id>.md` (tự đưa vào gói thành `CHANGES.md`).
- Gói là `.zip` chuẩn (mở được bằng unzip/Windows), tạo bằng `zlib` có sẵn của Node – không thêm thư viện.
