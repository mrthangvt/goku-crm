# Goku CRM V5.13 – Project Manager thành modul của CRM

> V5.13 cập nhật **2 modul** lên 5.13.0: **Dự án** và **Quản trị**. Lõi giữ nguyên bản V5.11.
> Cấu hình (Zalo OA, AI, Lark, Google Drive, VAPID), `.env`, `data/` và tài khoản giữ nguyên.
> **Project Manager không còn chạy qua pm.goku.agency.** Dữ liệu, tài khoản và quyền đều nằm trong CRM. Ứng dụng chạy thử trên NAS chỉ còn dùng để xuất dữ liệu cũ một lần.

## Cách cài
**1. CRM (VPS, đang chạy V5.12):**
```bash
cd /www/wwwroot/goku-crm
for m in projects admin; do bash deploy/update-module.sh /root/goku-module-$m-5.13.0.zip; done
npm run module:sync
```
`update-module.sh` tự khởi động lại máy chủ vì 2 modul có phần máy chủ. Khi khởi động, CRM tự tạo các bảng `pmx_*` mới trong CSDL. Các bảng cũ không bị đụng tới.

**2. Chuyển dữ liệu từ Goku PM (làm 1 lần, sau khi cài):**
1. Chép `export-for-crm.sh` (trong gói `Goku_PM_V5.13_Export.zip`) vào thư mục `scripts/` của Goku PM trên NAS.
2. Trên NAS, trong thư mục Goku PM, chạy `sudo bash scripts/export-for-crm.sh`.
   - Lệnh chỉ đọc dữ liệu.
   - Kết quả là tệp `goku-pm-export-YYYYmmdd-HHMM.tar.gz`.
3. Đăng nhập CRM bằng tài khoản **Admin**, vào Dự án → **📐 Project Manager** → **⇪ Chuyển dữ liệu từ Goku PM**.
4. Chọn tệp vừa xuất. Màn hình xem trước cho thấy số dự án, module, hạng mục, node và ảnh, cùng bảng ghép tài khoản.
5. Kiểm tra bảng ghép tài khoản rồi bấm **Chuyển dữ liệu**.
6. Gửi riêng tài khoản và mật khẩu tạm cho từng người mới. Họ phải đổi mật khẩu khi đăng nhập lần đầu.
7. Xoá tệp `.tar.gz` sau khi xong.

Có thể chuyển lại nhiều lần (ví dụ trước ngày tắt hẳn pm.goku.agency). Bản ghi giữ nguyên mã gốc nên lần sau chỉ cập nhật, không nhân đôi.

Nếu thích dòng lệnh trên VPS: `node server/pmx-import-cli.js goku-pm-export.tar.gz`. Lệnh này chỉ xem trước; thêm `--apply` để chuyển theo đề xuất.

**3. Sau khi kiểm tra xong:** có thể tắt ứng dụng Goku PM trên NAS. Kho ảnh gốc trên NAS vẫn giữ nguyên.

Đã thử:
- 143/143 bài kiểm thử CRM đạt, trong đó có 3 bộ mới cho Project Manager.
- Cài 2 gói lên bản V5.12 sạch rồi chạy `module:sync`: trùng khớp bản phát triển.
- Thử giao diện ở màn hình 1440 px và 390 px: không lỗi, không tràn ngang.

## 1. Project Manager ngay trong CRM
Dự án → thẻ **📐 Project Manager** (thẻ **🛠 Workstation** giữ nguyên).
- **Danh sách dự án:**
  - mỗi dự án có module, trạng thái, PM, % tiến độ, Start / End, deadline và cờ trễ;
  - lọc theo trạng thái, tìm không dấu, lọc "Của tôi" và theo PM.
- **Milestone view (bảng):**
  - Module → Hạng mục bàn giao, kèm Status, Tiến độ, Start, End, Deadline, Thành viên và node mới nhất;
  - mỗi milestone có một cột với ảnh thu nhỏ và số lần nộp;
  - module **Input thông tin toàn dự án** luôn nằm trên cùng.
- **Timeline view:**
  - zoom Tháng / Tuần / Ngày / Chi tiết, hoặc Ctrl + lăn chuột;
  - kéo nền để di chuyển, nút ⌖ Hôm nay;
  - dải màu theo milestone, vạch hôm nay, chấm và đường deadline;
  - dải kế hoạch / quá hạn;
  - nhiều node cùng ngày được gom lại, bấm vào để mở danh sách.
- **Bảng lịch sử hạng mục** (bấm tên hạng mục): milestone hiện tại, các node mới nhất ở trên, nút ＋ Node / ＋ Feedback / ＋ Input.
- **Node:**
  - Có 3 loại:
    - **Milestone**: tiến độ.
    - **Feedback**: ý kiến, không đổi tiến độ.
    - **Input**: thông tin khách gửi. Bắt buộc ảnh chụp Zalo / email làm bằng chứng và tên người bên khách; áp dụng được cho nhiều hạng mục cùng lúc.
  - Nội dung tối đa 50 ký tự.
  - Có đường dẫn tới file gốc: NAS, Google Drive, YouTube, tour 360.
  - Ghi bù ngày trước được, ngày tương lai thì không.
  - Sửa / xoá: người tạo hoặc PM. Mọi lần sửa / xoá được giữ trong **Lịch sử**.
- **Ảnh:** CRM chỉ lưu ảnh xem trước (tối đa 1600 px) và ảnh thu nhỏ (360 px).
  - Ảnh được thu nhỏ ngay trong trình duyệt trước khi tải lên.
  - Có thể chọn tệp, kéo thả hoặc dán ảnh chụp màn hình (Ctrl+V).
  - File gốc (EXR, TIFF, PSD, video…) để trên NAS / Drive, dán đường dẫn vào node.
  - Ảnh chỉ xem được bởi người thấy dự án đó.
- **Quy tắc tính** (giống bản chạy thử):
  - % hạng mục = milestone cao nhất đã đạt.
  - Đạt **Final** thì hạng mục hoàn thành và khoá, không thêm node tiến độ được nữa.
  - % module = trung bình các hạng mục; % dự án = trung bình các module (bỏ module Input).
  - Deadline chỉ nhập ở hạng mục. Deadline module / dự án = deadline muộn nhất bên trong.
  - Cờ: **Trễ N ngày**, **Có nguy cơ** (còn ≤ 2 ngày làm việc và chưa đạt 70%), **Xong trễ**. Tính theo ngày làm việc T2–T6, giờ Việt Nam.
- **Deadline:** từ lần đổi thứ hai trở đi bắt buộc nhập lý do. Nút 🕘 xem toàn bộ lịch sử đổi deadline.
- **⚙ Cài milestone** theo từng dự án:
  - mặc định Cam Angle & mood tone 20% → Draft 0 30% → Draft 1 50% → Draft 2 70% → Final 100%;
  - milestone đã có node 🔒 thì không xoá và không đổi thứ tự được.
- **📈 Biểu đồ tiến độ:**
  - CRM tự chụp tiến độ lúc **22:00 mỗi ngày**;
  - đường thực tế so với đường kế hoạch tuyến tính tới deadline.
- **Xem tại ngày:** xem lại dự án như lúc 22:00 của một ngày đã qua (chỉ xem, không sửa).
- **Hoạt động:** nhật ký mọi thao tác. Dữ liệu tự làm mới mỗi 12 giây khi người khác cập nhật.
- Module / hạng mục:
  - đổi tên, đổi PM module;
  - nhân bản (không kèm node);
  - chuyển lên / xuống;
  - xoá mềm: vẫn hiện khi "xem tại ngày" trước lúc xoá.

## 2. Tài khoản & phân quyền
- Dùng **tài khoản CRM**, không còn tài khoản riêng của PM.
- Mức quyền **mặc định theo vai trò CRM**:

  | Vai trò CRM | Mức quyền Project Manager |
  |---|---|
  | Admin, BOD | **Toàn quyền**: thấy mọi dự án |
  | Admin hồ sơ, Account, Sales Director, Lead sản xuất | **PM**: tạo / sửa dự án, module, hạng mục, deadline, Feedback / Input |
  | Sản xuất | **Thêm node tiến độ** |
  | Các vai trò khác | **Chỉ xem** |

- **🔐 Phân quyền** (chỉ Admin): chỉnh riêng từng người, kể cả "Không truy cập". Chọn "— theo vai trò —" để quay về mặc định.
- Ai không phải Toàn quyền chỉ thấy dự án mình là PM / PM module / nhân sự dự án / thành viên hạng mục. Quy tắc này được máy chủ kiểm tra, kể cả với ảnh.
- **Khi chuyển dữ liệu:**
  - người dùng PM được ghép với tài khoản CRM theo **email** (rồi theo họ tên);
  - người chưa có tài khoản CRM được tạo mới, vai trò đề xuất theo vị trí cũ, mật khẩu tạm bắt buộc đổi;
  - khách và tài khoản chưa duyệt được giữ tên trên node, không đăng nhập được;
  - Admin chỉnh được từng dòng trước khi chuyển.

## 3. Gỡ phần cũ của V5.12
- Bỏ khung nhúng pm.goku.agency, đăng nhập một lần (SSO) và thẻ cấu hình "Project Manager" trong Cấu hình → Tích hợp & AI. Thẻ cấu hình nay chỉ hướng dẫn.
- Bản vá SSO V5.12 phía PM không cần dùng nữa.

## Tệp thay đổi
- **Mới:**
  - `server/pmx.js`
  - `server/pmx-import.js`
  - `server/pmx-import-cli.js`
  - `public/assets/js/v513/pmx-calc.js`
  - `public/assets/js/v513/pmx.js`
  - `public/assets/css/v513-pmx.css`
  - `test/pmx-calc-v513.test.js`
  - `test/pmx-v513.test.js`
  - `test/pmx-import-v513.test.js`
- **Sửa:**
  - `server/pm-v51.js`
  - `public/assets/js/v54/projects.js`
  - `public/assets/js/v37/settings.js`
  - `modules/registry.json`
  - `public/index.html`
  - `manifest.json`
- **Bỏ:**
  - `server/pm-link.js`
  - `test/pmlink-v512.test.js`
- **Bên Goku PM:** thêm `scripts/export-for-crm.sh`.
