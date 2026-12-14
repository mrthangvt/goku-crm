# Goku CRM V5.4.0

> Lần này vẫn cập nhật toàn bộ như các bản trước: giải nén đè lên thư mục đang chạy rồi chạy `bash deploy/update.sh`. Zalo OA, AI, tài khoản và dữ liệu giữ nguyên. Từ các bản sau có thể cập nhật **riêng từng modul** (mục 1).

## 1. Tách CRM thành modul theo menu
- 21 modul: mỗi menu là một modul, cộng modul **core (lõi)** là phần dùng chung.
  - Các modul: Trò chuyện, Tổng quan, Khách hàng, Lead, Zalo OA, Cơ hội, AI Báo giá, Dự án, Hợp đồng, Phiếu thu, Việc cần làm, Lịch công ty, Nơi làm việc, Thông báo, Phòng Marketing, Email, Báo cáo, AI Tìm khách hàng, Quản trị, Trợ lý AI.
  - Mỗi modul có phiên bản riêng, khai báo trong `modules/registry.json`.
- Trình duyệt nạp theo modul. Cập nhật một modul thì người dùng **chỉ tải lại phần của modul đó**.
- **Cập nhật 1 modul trên VPS:**
  ```bash
  bash deploy/update-module.sh goku-module-chat-5.4.1.zip --dry-run   # chạy thử
  bash deploy/update-module.sh goku-module-chat-5.4.1.zip             # cài thật
  npm run module:rollback -- chat                                     # quay lại bản trước
  ```
  - Modul chỉ có giao diện: **không khởi động lại máy chủ**.
  - Modul có phần máy chủ: tự `pm2 reload`, mất vài giây.
- **Gói được kiểm tra trước khi cài:**
  - mã kiểm tra (checksum), phiên bản lõi tối thiểu;
  - chống ghi ra ngoài thư mục; không bao giờ đụng `.env`, `data/`, hay file của modul khác.
  - Bản cũ được sao lưu vào `data/backups/modules/`.
- Trung tâm quản trị → **Modul & phiên bản**: xem danh sách modul, phiên bản, ngày cập nhật.
- Đổi lõi, thêm menu mới hoặc thêm tệp máy chủ mới vẫn cần cập nhật toàn bộ. Chi tiết trong `docs/MODULES.md`.

## 2. BOD bán hàng như Sales
- Ban giám đốc tạo và nhập Cơ hội, báo giá như một Sales.
- BOD có tên trong danh sách Sales phụ trách, được tính doanh số và báo cáo.

## 3. Dự án: thông báo hoàn thành theo mức
- Khi Dự án / Epic / User Story / Task chuyển "Hoàn thành", người theo dõi nhận thông báo qua chuông và điện thoại, không đăng vào nhóm chat.
- **Mỗi dự án có bảng "Thông báo hoàn thành":** từng người bật / tắt từng mức (Dự án · Epic · US · Task).
  - Mặc định theo vai trò:
    - PM / Account: đủ 4 mức;
    - Kinh doanh: Dự án + Epic;
    - Lead sản xuất: Epic + US.
  - PM thêm được người theo dõi khác (vd Sales Director, BOD).
- Người tự bấm hoàn thành không nhận thông báo của chính mình. Không gửi trùng.

## 4. Ngày hoàn thành tự động
- **Epic:** tự hoàn thành và điền ngày khi mọi US / Task bên trong xong. Mở lại thì xoá ngày.
- **Dự án:** tự điền ngày hoàn thành khi chuyển sang trạng thái hoàn thành.

## 5. Trò chuyện kiểu Lark
- **Rê chuột / chạm vào tin nhắn** hiện thanh thao tác nhanh: thả cảm xúc, trả lời, trả lời theo chuỗi, chuyển tiếp, và nút **…**.
- **Nút …** mở menu: Chọn nhiều, Gắn cờ, Ghim, Sao chép liên kết, Sao chép nội dung, Xoá, Thêm nhiệm vụ, Tạo Task dự án.
- **Bấm vào cảm xúc đã thả** để xem tên những người đã thả.
- **Khung soạn tin:**
  - nút **in đậm, nghiêng, gạch chân, tô sáng**, danh sách số và danh sách chấm;
  - gõ `1.` hoặc `-` thì dòng sau **tự đánh số / thêm chấm**.
  - Máy chủ lọc định dạng an toàn, không lọt mã HTML.

## 6. Nơi làm việc: điểm danh và bảng chấm công
- **Tab Tổng quan:**
  - Khối **Điểm danh hôm nay**: đồng hồ, giờ vào / ra, nút **Check-in / Check-out** lớn.
  - Công tắc **Nhắc tôi chấm công** theo khung giờ tự đặt.
- **Tab mới "Bảng chấm công toàn công ty"** (theo mẫu 1Office):
  - mỗi nhân sự một dòng, mỗi ngày một cột; ký hiệu 1 / 0.5 / số lẻ đi muộn (đỏ), N, P, x, MC;
  - lọc theo phòng ban, tìm theo tên; bấm vào ô để xem chi tiết;
  - **xuất Excel / CSV**.
  - **Chỉ HCNS và BOD xem và tải toàn công ty**, máy chủ kiểm tra quyền. Nhân viên chỉ thấy dòng của mình.

## 7. Ngày nghỉ lễ và nhân sự miễn chấm công
- **Ngày nghỉ lễ** (tab Lịch nghỉ công ty): HCNS nhập ngày nghỉ lễ, có nút **Nạp ngày lễ Việt Nam năm 2026**.
  - Ngày lễ có lương: toàn công ty **tự được tính đủ công**, không bị nhắc chấm công.
  - Ngày lễ hiện trên Lịch công ty.
- **Miễn chấm công** (trong Hồ sơ nhân sự): bật cho những người đặc biệt. Người này luôn đủ công, ký hiệu MC trên bảng.

## 8. Lịch công ty: đặt phòng họp và âm lịch
- **Đặt phòng họp:**
  - Mọi người đều đặt được, qua nút Đặt phòng họp hoặc tab Phòng họp (xem lịch theo từng phòng).
  - **Trùng phòng: không tạo được.**
  - Chọn người tham gia: nếu ai đang có họp khác, nghỉ phép hoặc công tác thì hiện cảnh báo, người đặt xác nhận mới lưu.
  - Người được mời nhận thông báo.
  - Người tạo chọn **nhắc trước bao nhiêu phút**; đến giờ trợ lý nhắc tất cả người tham gia.
- **Trung tâm quản trị → Phòng họp:** khai báo loại phòng, sức chứa, thiết bị, địa điểm. Có cả phòng họp trực tuyến (Google Meet…).
- **Âm lịch:** hiển thị trên lịch tháng và trong chi tiết ngày (vd "Ngày 18 tháng 9 năm Bính Ngọ"). Mùng 1 được làm nổi bật.

## 9. Tạo Cơ hội qua bảng nhập
- Bấm **+ Tạo cơ hội** mở bảng nhập:
  - **Tên cơ hội** và **Khách hàng** bắt buộc;
  - người liên hệ, Sales, dịch vụ, giá trị dự kiến tuỳ chọn.
- Bấm **Tạo mới** thì Cơ hội mới xuất hiện và ngăn chi tiết mở ra để điền sâu hơn.
- **Không còn tạo nhiều Cơ hội trống khi lỡ bấm 2–3 lần:** nút bị khoá trong lúc lưu, và máy chủ chặn cơ hội trùng tạo liên tiếp.

## Kiểm thử
- 84/84 bài đạt.
- Bài mới: `pm-v54`, `chat-v54`, `workplace-v54`, `calendar-v54`, `deals-v54`, `modules-v54`.
- Bản offline `Goku_CRM_V5.4.0_Offline.html` chạy không lỗi ở 1440px và 390px với các vai trò Admin, BOD, Sales, HCNS.
