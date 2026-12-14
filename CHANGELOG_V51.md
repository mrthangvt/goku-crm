# Goku CRM V5.1.0

> Phát triển trực tiếp từ bản V5.0 đang chạy (đã cấu hình Zalo OA và API AI). **Cập nhật không phải cài đặt lại**: file zip không chứa `.env` và `data/`; mọi thay đổi dữ liệu chỉ THÊM trường mới, có giá trị mặc định tương thích dữ liệu cũ.

## Cách cập nhật (giữ nguyên Zalo OA / AI / Lark / tài khoản)
```bash
cd /www/wwwroot/goku-crm            # thư mục bản V5.0 đang chạy
# giải nén Goku_CRM_V5.1.0_Source.zip, chép nội dung goku-crm-v46/ đè vào đây
bash deploy/update.sh               # sao lưu → npm install → pm2 restart → kiểm tra cấu hình
npm run migrate -- --check          # (tuỳ chọn) xem lại AI, Zalo OA, Lark còn nguyên
```

## 1. Quản lý dự án: Dự án → Epic → User Story → Task
- **Danh sách dự án** dạng thẻ. Bấm vào một dự án sẽ mở cây Epic / User Story / Task.
- Mỗi cấp có màu riêng:
  - Tổng quan: xám
  - Dự án: chàm
  - Epic: xanh da trời
  - User Story: tím
  - Task: xanh lá
- **User Story** là cấp mới trong quy trình:
  - Task gắn vào US.
  - US có người phụ trách, Deadline và trường "Trở ngại chính".
  - US chỉ chuyển sang Hoàn thành khi mọi Task con đã xong.
- **Không gửi thông báo / tin nhóm khi Task hay US hoàn thành**, để không đẩy trôi trao đổi trên nhóm.
- **Deadline cho Task và US:** AI Punny (Goku Bell) nhắc đúng người được giao khi sắp đến hạn hoặc đã quá hạn.

## 2. Nút chuyển trạng thái
- Khi đã điền đủ thông tin bắt buộc, cuối thẻ chi tiết hiện nút **"Chuyển sang <trạng thái tiếp theo>"**.
- Nếu còn thiếu, nút hiện danh sách các mục cần bổ sung.
- Mỗi trạng thái có một màu riêng.
- Máy chủ cũng kiểm tra lại điều kiện, nên không lách được bằng cách gọi thẳng API.

## 3. Nhân sự sản xuất không thấy link Brief
- Link Brief và link báo giá bị **gỡ ngay từ máy chủ** với vai trò Sản xuất và Trưởng sản xuất, ở cả Dự án, Epic, Task và Cơ hội.
- Khi họ lưu bản ghi, dữ liệu Brief cũ vẫn được giữ nguyên, không bị xoá.

## 4. Hợp đồng
- Hiện **link báo giá của Sales**, để Admin mở ra làm hợp đồng.
- **Danh mục hồ sơ** và nút "Hồ sơ đã hoàn thiện". Sau khi bấm, hệ thống **tự nhắc Sales thu công nợ**:
  - trước hạn 3 ngày;
  - đúng ngày đến hạn;
  - khi quá hạn, cứ 3 ngày nhắc một lần.
- **Phát sinh nghiệm thu thực tế (+/−):**
  - Admin thêm hoặc sửa các dòng phát sinh.
  - Giá trị sau nghiệm thu tự cộng hoặc trừ vào Cơ hội của Sales và vào tổng hợp đồng.
- **Admin không thấy hoa hồng Sales / MKT** (máy chủ ẩn trường).
- **% hoa hồng:**
  - Sales Director (hoặc BOD) điền.
  - Nếu chưa điền, hệ thống tự lấy theo cấu hình hoa hồng đã tạo.

## 5. Luồng chuyển Kế toán
Các bước: Admin soạn HĐ & hồ sơ → **Kế toán lập bản nháp** (đính kèm file) → Chờ xác nhận → Khách đã xác nhận → **Đã xuất chính thức**.
- Mỗi bước gửi thông báo cho người cần làm tiếp.
- Chỉ Kế toán được đính kèm bản nháp và bản chính thức.

## 6. Trò chuyện
- **Âm thanh** khi có người @nhắc bạn hoặc nhắn riêng. Tắt / bật bằng nút 🔊.
- **Tin của mình nằm bên phải, tin người khác bên trái**, như Zalo.
- **Bảng biểu tượng cảm xúc** (5 nhóm và mục "Dùng gần đây") cùng **20 sticker Goku**.

## 7. Gộp Khách hàng và Người liên hệ
- Bỏ menu "Người liên hệ".
- Hồ sơ khách hàng có các tab **Người liên hệ** (nhiều người, chọn người liên hệ chính), **Cơ hội** và **Thông tin**.
- **Tạo Cơ hội:** chọn Khách hàng và Người liên hệ từ hệ thống bằng ô tìm kiếm. Có nút "+ Tạo khách hàng mới" và "+ Thêm liên hệ" ngay trong form.
- Liên hệ cũ được tự nối với khách hàng theo tên công ty.

## 8. Sắp xếp thứ tự menu
Vào Trung tâm quản trị → tab **"Thứ tự menu"**, kéo lên / xuống cho nhóm Vận hành và nhóm Hệ thống. Thứ tự áp dụng cho toàn công ty.

## 9. Tài khoản đăng nhập
- **Đổi tên đăng nhập.**
- **Xoá tài khoản**: phải gõ lại tên đăng nhập để xác nhận. Không xoá được chính mình hoặc Admin cuối cùng.

## 10. Việc cần làm chỉ hiện việc của chính mình
- Danh sách "Việc của tôi", số trên menu và nhắc việc của AI Punny chỉ tính việc được giao cho người đang đăng nhập, kể cả với tài khoản Quản trị.
- Muốn xem việc của cả công ty, vào mục "Tất cả tác vụ" trong Việc cần làm.

## 11. Ban giám đốc (BOD)
- Thêm vai trò và phòng ban **Ban giám đốc**.
- BOD được:
  - xem toàn bộ dữ liệu các phòng ban, kể cả hoa hồng;
  - **điều phối tài khoản** (đổi phòng ban, vai trò, trạng thái) của các tài khoản không phải Admin / BOD.
- Giả định: BOD **không** đổi cấu hình hệ thống (AI, Zalo OA, …) và không tạo / xoá tài khoản. Việc này vẫn do Admin làm.

## Kiểm thử
- 65/65 bài đạt (`npm test`).
- Bài mới: `pm-v51`, `contracts-v51`, `chat-v51`, `customers-v51`, `admin-v51`.
- Bản offline `dist/Goku_CRM_V5.1.0_Offline.html` chạy không lỗi JS ở 1440px và 390px.
