# Goku CRM V5.17 – Project Manager: cột PM + Nhân sự triển khai · sửa nhanh tên · cột gọn · biểu tượng đơn sắc · Font Be Vietnam Pro toàn CRM

> V5.17 cập nhật **2 modul** lên 5.17.0: **Dự án** (Project Manager) và **Quản trị** (chứa font chữ dùng chung). Lõi giữ nguyên.
> Cấu hình (Google Drive, Zalo OA, AI, Lark, VAPID), `.env`, `data/` và tài khoản giữ nguyên.

## Cách cài (VPS, đang chạy V5.16)
```bash
cd /www/wwwroot/goku-crm
for m in projects admin; do bash deploy/update-module.sh /root/goku-module-$m-5.17.0.zip; done
npm run module:sync
```
- `update-module.sh` tự khởi động lại máy chủ.
- Mọi người tải lại trang (Ctrl+F5) để nhận font và giao diện mới.

Đã thử:
- 157/157 bài kiểm thử đạt, có thêm bộ `pmx-v517`.
- Cài 2 gói lên bản V5.16 sạch: trùng khớp bản phát triển.
- Thử bằng trình duyệt ở 1440 px và 390 px, giao diện Sáng và Tối: không lỗi, không tràn ngang.

## 1. Bảng / menu không còn bị che (cả điện thoại)
- Menu **⋯** ở các hàng cuối bảng trước đây bị cắt mất phần dưới. Nay menu tự lật lên trên khi không đủ chỗ; menu dài hơn màn hình thì cuộn được ngay trong menu. Áp dụng cho mọi menu của Project Manager, cả mép phải.
- Trên điện thoại, phần đầu trang (tên dự án, các nút) và thanh lọc gom thành **một hàng vuốt ngang**, nhường chỗ cho bảng.
- Hộp thoại (Cài milestone, Thêm node…) luôn nằm gọn trong màn hình điện thoại, nút Lưu không bị khuất.

## 2. Cột tên gọn lại
- Cột **Dự án** (danh sách) và **Hạng mục bàn giao** (trong dự án) có độ rộng cố định 280 px trên máy tính, 150 px trên điện thoại. Tên dài được cắt bằng "…", rê chuột để xem đủ tên.
- Tên khách hàng chuyển sang cột Module ở danh sách dự án.
- Cột Input / Feedback thu hẹp theo nội dung.

## 3. Biểu tượng đơn sắc
- Toàn bộ biểu tượng trong Project Manager (nút, menu, nhãn ưu tiên, bảng phân tích, hai thẻ Workstation / Project Manager) đổi từ emoji màu sang **biểu tượng nét một màu**, đổi màu theo chữ và theo giao diện Sáng / Tối.
- Chấm trạng thái (xám / cam / xanh) và màu milestone giữ nguyên vì là thông tin, không phải biểu tượng.

## 4. Nút bút sửa nhanh tên
- Rê chuột vào hàng dự án, module hoặc hạng mục sẽ hiện **nút bút** sau tên (điện thoại: luôn hiện). Bấm để sửa ngay tại chỗ.
- **Enter** hoặc bấm ra ngoài để lưu, **Esc** để bỏ.
- Có ở danh sách dự án (dự án, module) và trong dự án (module, hạng mục). Chỉ PM trở lên thấy nút.

## 5. Cột PM + cột Nhân sự triển khai
- Trong dự án, cột "Thành viên" đổi tên thành **PM**; thêm cột **Nhân sự triển khai** ngay bên cạnh.
  - Hàng module: cột PM là PM module (bấm để đổi; trống = theo PM dự án), cột Nhân sự gộp nhân sự của các hạng mục.
  - Hàng hạng mục: bấm vào ô PM hoặc ô Nhân sự triển khai để chọn người. Cũng có trong menu ⋯.
  - Một người chỉ ở một nhóm trong cùng hạng mục.
- **Feedback báo cho nhân sự triển khai:** khi thêm Feedback, việc "Xử lý feedback…" giao cho **nhân sự triển khai của hạng mục** và robot nhắc tới khi xong. Hạng mục chưa có nhân sự triển khai thì giao PM hạng mục → PM module → PM dự án.
- **Dữ liệu cũ tự xếp lại một lần:** người trong cột "Thành viên" trước đây có quyền PM trở lên thì ở cột PM; người còn lại (ví dụ nhân viên Sản xuất) chuyển sang Nhân sự triển khai. Anh/chị PM nên xem lại các hạng mục sau khi cập nhật.
- Ở danh sách dự án: bấm ô **PM** của dự án / module để đổi PM, bấm ô **Nhân sự** để thêm nhân sự dự án.
- Tệp xuất Excel / XML tách hai cột PM và Nhân sự triển khai.

## 6. Ngày dưới biểu tượng Input / Feedback
- Mỗi biểu tượng Input và Feedback trong bảng có **ngày (dd/mm)** ngay bên dưới. Feedback chưa xử lý viền cam, ngày màu cam.

## 7. Font chữ Be Vietnam Pro cho toàn bộ CRM
- Mọi trang của CRM (kể cả màn đăng nhập, Trò chuyện, Trợ lý AI, Project Manager, bản offline) dùng **Be Vietnam Pro**, độ đậm 400–800.
- Tệp font nằm ngay trên máy chủ CRM (`public/assets/css/fonts/`, khoảng 200 KB), **không tải từ Google**. Font miễn phí, giấy phép SIL OFL 1.1 (kèm tệp giấy phép).
- Các modul cũ ghi cứng tên "Open Sans" cũng tự đổi sang font mới nhờ khai báo bí danh, nên các modul cập nhật sau này không cần sửa gì.
- Lưu ý: trang vẫn còn một dòng gọi Google Fonts cũ nằm ở phần lõi (không còn tải tệp font chữ Latin / tiếng Việt nào từ đó). Dòng này sẽ được gỡ ở lần cập nhật lõi kế tiếp.
- Be Vietnam Pro rộng hơn Open Sans một chút; em đã soát các trang chính (Cơ hội, Hợp đồng, Trò chuyện, Việc cần làm, Dự án) không bị tràn. Nếu anh thấy chỗ nào chữ bị xuống dòng xấu, chụp gửi em chỉnh.

## Tệp thay đổi
- **Mới:**
  - `public/assets/css/v517-font.css`
  - `public/assets/css/fonts/` (10 tệp `.woff2` + `BeVietnamPro-OFL.txt`)
  - `test/pmx-v517.test.js`
- **Sửa:**
  - `server/pmx.js`
  - `server/pmx-v516.js`
  - `public/assets/js/v513/pmx.js`
  - `public/assets/js/v513/pmx-calc.js`
  - `public/assets/js/v54/projects.js`
  - `public/assets/css/v513-pmx.css`
  - `modules/registry.json`
  - `public/index.html`
  - `public/assets/js/manifest.json`
  - `scripts/build-offline.py` (nhúng font vào bản offline; không cần trên VPS)
  - `test/pmx-import-v513.test.js` (theo cách xếp nhóm mới)
