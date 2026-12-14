# Goku CRM V5.0.0

> V5.0 = toàn bộ tính năng V4.9 (Trò chuyện nội bộ, hồ sơ & ảnh đại diện, tin chúc mừng deal Chốt, sửa lỗi luồng tự động khi Chốt – xem `CHANGELOG_V49.md`), cộng thêm **cơ chế cập nhật giữ nguyên cấu hình đã cài ở bản cũ**: khoá AI (OpenAI / Claude), Zalo OA (App ID, App Secret, OA đã kết nối), Lark, Email, thông báo đẩy, tài khoản, phân quyền, dữ liệu.

## 1. Cấu hình của bản cũ nằm ở đâu
| Thứ | Nơi lưu | Mất khi nào |
|---|---|---|
| Khoá OpenAI / Claude, App Secret Zalo, Lark, Brevo… nhập trong CRM | CSDL `data/goku-crm.sqlite`, **mã hoá bằng `data/secret.key`** | Chép CSDL mà quên `secret.key`, hoặc cài bản mới vào thư mục trống |
| OA đã kết nối (token Zalo), khoá thông báo đẩy VAPID | CSDL (VAPID cũng mã hoá bằng `secret.key`) | Như trên. Mất VAPID → mọi điện thoại phải bật lại Goku Bell |
| `PUBLIC_URL`, `PORT`, khoá đặt trong `.env` | File `.env` | Cài bản mới vào thư mục khác mà không chép `.env`. Đổi `PUBLIC_URL` thì webhook Zalo sai địa chỉ |
| Tệp đính kèm, ảnh đại diện | `data/uploads`, `data/avatars`, `data/chat-avatars` | Như trên |

File zip của bản mới **không chứa** `.env` và `data/`, nên giải nén đè lên thư mục đang chạy sẽ không đụng tới cấu hình.

## 2. Ba cách cập nhật (đều giữ nguyên cấu hình)
**Cách A – giải nén ĐÈ lên thư mục đang chạy (khuyên dùng):**
```bash
cd /www/wwwroot/goku-crm          # thư mục bản 4.8 đang chạy
# giải nén Goku_CRM_V5.0.0_Source.zip, chép nội dung thư mục goku-crm-v46/ đè vào đây
bash deploy/update.sh             # sao lưu → npm install → pm2 restart → kiểm tra cấu hình
```

**Cách B – giải nén ra thư mục MỚI:**
```bash
cd /www/wwwroot/goku-crm-v5
bash deploy/update.sh /www/wwwroot/goku-crm   # đường dẫn bản cũ; bỏ trống để tự tìm
```
- Lệnh này chép `.env`, CSDL, `secret.key`, tệp và ảnh từ bản cũ sang, rồi chuyển PM2 sang bản mới (cùng cổng).
- CSDL được chép bằng `VACUUM INTO`, nên an toàn cả khi bản cũ còn đang chạy.
- Mọi thứ bản mới đang có được sao lưu trước vào `data/backups/truoc-chuyen-du-lieu-*`.

**Cách C – chỉ chạy lệnh chuyển dữ liệu:** `npm run migrate` (tự tìm bản cũ) hoặc `npm run migrate -- /duong/dan/ban-cu`.

**Kiểm tra bất cứ lúc nào:** `npm run migrate -- --check` in ra tình trạng cấu hình:
- AI: nhà cung cấp, model, 4 ký tự cuối của khoá;
- Zalo OA: App ID, đã kết nối hay chưa, số tin nhắn;
- Lark, VAPID, Email, `PUBLIC_URL`;
- số khoá bí mật giải mã được.

## 3. Bảo vệ khi lỡ tay
- **Bản mới chưa có dữ liệu nhưng trên VPS còn bản cũ:**
  - nhật ký máy chủ chỉ ra thư mục bản cũ;
  - màn hình CRM hướng dẫn chạy `npm run migrate`, thay vì mời tạo tài khoản mới.
- **Chép CSDL mà quên `data/secret.key`:**
  - máy chủ cảnh báo ngay khi khởi động;
  - Admin thấy thanh đỏ "N khoá bí mật không đọc được" kèm lệnh khắc phục;
  - máy chủ **không ghi đè** các khoá cũ (VAPID, webhook…) bằng khoá mới. Chỉ cần chép đúng `secret.key` vào là mọi thứ chạy lại như cũ, không phải nhập lại khoá, điện thoại không phải bật lại thông báo.
- **`.env` khi chuyển:** giữ nguyên mọi giá trị cũ (`PUBLIC_URL`, `PORT`, khoá…), chỉ thêm các biến mới ở cuối file.
- **Lần đầu Admin mở bản mới:** hiện bảng tóm tắt cấu hình được giữ lại (AI, Zalo OA, Lark).

## 4. Trò chuyện – bố cục kiểu Zalo (góp ý sau bản xem thử)
**Đầu danh sách:**
- Ô **Tìm kiếm**, nút **Nhắn tin riêng** (hình người +) và nút **Tạo nhóm** (hình 2 người +). Thay cho cụm nút cũ bị lệch bố cục.
- Bên dưới: **Tất cả / Chưa đọc** · nút **Phân loại ▾** · nút **⋯**. Nút ⋯ lọc theo @Nhắc tôi, Chủ đề, Nhóm dự án, Nhóm, Chat riêng, và có "Đánh dấu tất cả đã đọc".

**Thẻ phân loại** (giống Zalo):
- Mỗi người tự đặt thẻ, đổi tên và màu tại "Quản lý thẻ phân loại". Thẻ mặc định: Khách hàng, Goku, Công việc, Gấp, Trả lời sau.
- Gắn thẻ cho hội thoại bằng biểu tượng 🏷 cạnh số thành viên trên đầu khung chat.
- Lọc danh sách theo một hoặc nhiều thẻ. Mỗi hội thoại hiện vạch màu thẻ cạnh tên.
- Thẻ là của riêng từng người, người khác không thấy.

**Thanh tin ghim** trên đầu khung chat:
- Luôn hiện tin ghim mới nhất; bấm vào để nhảy tới tin đó.
- Có nút **"+N ghim ▾"** để xem toàn bộ tin đã ghim.

**Thông tin nhóm / hội thoại** (nút ở góc phải đầu khung chat, có cả cho chat riêng):
- Nút nhanh: Tắt thông báo · Ghim hội thoại · Thêm thành viên · Quản lý nhóm · Phân loại.
- **Bảng tin nhóm:** tin đã ghim, Task của dự án, Thông tin dự án, các link Drive / Miro đã gắn.
- **Thành viên**.
- **Ảnh / Video:** lưới ảnh đã gửi.
- **File:** tên, dung lượng, người gửi, ngày.
- **Link:** mọi link đã gửi (Drive, Miro, Figma…), tự nhận biết loại link.
- Mỗi mục thu gọn được, có nút "Xem tất cả".

**Tab "Ảnh, file, link":** lọc Tất cả / Ảnh / File / Link, mỗi dòng có nút "Xem tin" để quay lại đúng tin nhắn đã gửi.

**Sửa lỗi:**
- Vạch "Mới" (chỗ bắt đầu tin chưa đọc) hiện thành dải trắng lớn.
- Đầu khung chat tràn nút khi mở cột thông tin.

## 5. Kiểm thử
57/57 bài đạt. Thêm `test/migrate-v50.test.js`, mô phỏng đúng tình huống của Goku:
- Bản cũ đã cài OpenAI và Zalo OA (đã kết nối), có dữ liệu và tệp. Bản mới giải nén ra thư mục khác, rồi chạy `npm run migrate`.
- Sau khi chuyển, đăng nhập bằng tài khoản cũ, kiểm tra:
  - khoá OpenAI, model;
  - App Secret Zalo và OA vẫn kết nối, webhook giữ đúng `PUBLIC_URL`;
  - khoá VAPID giữ nguyên;
  - lead và tệp đính kèm còn đủ.
- Trường hợp quên `secret.key`: có cảnh báo. Chép lại đúng file thì toàn bộ khoá đọc được, VAPID không đổi.
