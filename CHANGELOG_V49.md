# Goku CRM V4.9.0 – Trò chuyện nội bộ

> Nâng cấp từ V4.8: **giữ nguyên mọi cấu hình đang chạy** (Zalo OA, khoá AI, Lark, thông báo đẩy, phân quyền, dữ liệu). Chỉ thêm bảng / cột mới, không đổi dữ liệu cũ.

## 1. Menu "Trò chuyện"
Menu mới nằm ngay dưới **Tổng quan** (trên điện thoại là nút **Chat** ở thanh dưới), có số tin chưa đọc.

**Bố cục 3 cột (kiểu Lark), màu nổi bật hơn các trang khác:**

1. **Danh sách hội thoại**
   - Nhóm ghim hiện dạng ảnh tròn trên cùng.
   - Bộ lọc: Tất cả / Chưa đọc / @Nhắc tôi / Chủ đề / Dự án / Nhóm / Riêng.
   - Tìm nhóm hoặc đồng nghiệp ngay tại đây.
2. **Khung chat**
   - Thanh tab dưới tên nhóm: **Trò chuyện · Đã ghim · Tệp tin · Dự án · Task**, cộng các tab link (Drive, Miro, Base…) do trưởng / phó nhóm thêm.
   - Vạch **"Mới"** đánh dấu chỗ bắt đầu tin chưa đọc; nút **"N tin nhắn mới ↓"** để kéo xuống tin mới nhất.
3. **Cột phải**: Chủ đề (trả lời theo chuỗi), Thông tin nhóm, Tìm kiếm, AI tóm tắt.

**Trên từng thiết bị:**
- iPad: cột phải mở dạng ngăn trượt.
- Điện thoại: 1 cột như ứng dụng chat; khi đang mở một hội thoại, thanh menu dưới tự ẩn.

## 2. Các loại nhóm
| Nhóm | Tạo | Thành viên |
|---|---|---|
| **Goku – Toàn công ty** | Có sẵn, ghim đầu danh sách | Mọi tài khoản đang hoạt động (tự vào / tự ra) |
| **Phòng ban** (Kinh doanh, Marketing, Account, Sản xuất, Hồ sơ, Kế toán) | Tự động | Theo vai trò tài khoản |
| **Team sản xuất** (VD Team 3D) | Tự động | Theo ô "Team sản xuất" của tài khoản |
| **Nhóm dự án** | Tự tạo khi Cơ hội **Chốt** (hoặc khi Hợp đồng ký – tuỳ chọn) | **PM làm trưởng nhóm**. Lead sản xuất làm phó nhóm. Thêm nhân sự dự án, Sales, Account và người được giao task |
| **Nhóm tự tạo** (Làm việc / Chuyên môn / Dự án) | Nhân viên tự tạo | Chọn từng người hoặc cả phòng ban; có thể liên kết với một dự án |
| **Chat riêng 1–1** và **Ghi chú của tôi** | Bất kỳ ai | 2 người |

**Thành viên tự đồng bộ theo CRM:**
- Đổi PM trong Dự án thì trưởng nhóm đổi theo.
- Giao task cho ai thì người đó tự vào nhóm.
- Khoá tài khoản thì người đó tự rời mọi nhóm tự động (tin cũ vẫn giữ).
- Người được thêm tay luôn được giữ nguyên.
- Không gỡ tay được người đồng bộ tự động. Muốn gỡ thì sửa ở Dự án / phòng ban.

**Tự lưu trữ nhóm:** dự án Hoàn thành / Huỷ thì nhóm chuyển sang lưu trữ (vẫn xem và tìm lại được).

**Quản lý nhóm:**
- Trưởng nhóm phân phó nhóm, chuyển quyền trưởng nhóm, đổi ảnh / màu nhóm.
- Có thể chọn chế độ "chỉ trưởng / phó nhóm đăng tin" và "thành viên mới chỉ thấy tin từ lúc vào".
- Trưởng nhóm có thể giải tán nhóm; Admin khôi phục lại được.

## 3. Nhắn tin
**Nội dung tin nhắn:**
- Gửi chữ, emoji, ảnh và tệp tới 25 MB (dán ảnh chụp màn hình hoặc kéo thả vào khung chat).
- Ảnh lớn được tự thu nhỏ còn cạnh dài 2560px trước khi gửi.
- Link **Google Drive, Miro, Figma, YouTube, Lark, Tour 360…** hiện thành thẻ.

**Gắn tên, gắn việc:**
- **@nhắc tên**: gõ `@` rồi chọn người. Người được nhắc thấy tin tô vàng và nhận thông báo đẩy.
- **@Tất cả** dành cho trưởng / phó nhóm.
- **#tag Dự án / Task**: gõ `#` rồi chọn. Thẻ task hiện tên, trạng thái và người làm; bấm vào là mở thẳng task trong Dự án.
- Người không có quyền xem task đó chỉ thấy **"Task riêng tư"**.

**Trao đổi trong tin nhắn:**
- **Trả lời theo chủ đề**, có tuỳ chọn "Gửi kèm vào nhóm".
- Theo dõi / bỏ theo dõi chủ đề. Bộ lọc "Chủ đề" gom các chủ đề có trả lời mới.
- Thả cảm xúc, ghim tin, trích dẫn.
- Sửa và thu hồi tin. Máy chủ lưu lại lịch sử sửa / thu hồi để đối chiếu khi cần.

**Tạo Task dự án từ một tin nhắn** (menu ⋯):
- Nội dung tin được chép vào mô tả task.
- Nhóm nhận một tin hệ thống kèm thẻ task vừa tạo.

**Tìm kiếm:** gõ có dấu hay không dấu đều được (gõ "mat dung" ra "mặt đứng"), tìm trong một nhóm hoặc trong mọi nhóm.

**Trạng thái:** biết ai đang soạn tin, ai đang online, và "Đã xem" trong chat riêng.

**AI tóm tắt** (dùng OpenAI đã cấu hình):
- Tóm tắt cả nhóm hoặc một chủ đề, rút ra quyết định, việc cần làm và câu hỏi còn bỏ ngỏ.
- Bấm **＋ Task** để tạo task cho từng việc cần làm, hoặc đăng bản tóm tắt vào nhóm.

**Thông báo:**
- Thông báo đẩy (Goku Bell) chỉ gửi khi: được nhắc tên, có chat riêng, có trả lời trong chủ đề đang theo dõi, hoặc có tin chúc mừng.
- Không đẩy khi người nhận đang mở CRM; lúc đó hiện thông báo nhỏ ngay trong trang.
- Có thể **tắt thông báo từng nhóm** (tin nhắc tên vẫn báo) hoặc chọn "báo mọi tin nhắn".
- Trợ lý AI nhắc số tin nhắc tên chưa đọc.

## 4. Tin hệ thống tự động
**🎉 Chúc mừng deal Chốt:** gửi vào nhóm Toàn công ty (tuỳ chọn gửi thêm vào nhóm Phòng Kinh doanh) theo **mẫu tin do Admin cài**.

- **Biến dùng được:**

  | Biến | Biến | Biến |
  |---|---|---|
  | `{sales}` (tự @nhắc tên) | `{ten_deal}` | `{khach_hang}` |
  | `{dich_vu}` | `{gia_tri}` | `{gia_tri_lam_tron}` |
  | `{mkt}` | `{pm}` | `{ma_du_an}` |
  | `{so_deal_thang}` | `{doanh_so_thang}` | `{thang}` |
  | `{ngay}` | | |

- **Ẩn giá trị deal:** bật mặc định. Dòng nào chỉ chứa giá trị thì tự bỏ cả dòng.
- **Nhiều mẫu:**
  - mỗi mẫu đặt được mức giá trị áp dụng (VD mẫu "🏆 DEAL LỚN" cho deal từ 500 triệu);
  - các mẫu cùng mức thì hệ thống chọn ngẫu nhiên.
- **Kèm ảnh / GIF** được.
- Có nút **Xem trước** và **Gửi thử cho tôi** (gửi vào "Ghi chú của tôi").
- **Mỗi deal chỉ chúc mừng 1 lần**, kể cả khi chuyển trạng thái qua lại.
- **Khi nào không / chưa gửi:**
  - Không gửi khi nhập hàng loạt (trên 5 deal cùng lúc).
  - Deal chốt từ 21:30 đến 7:30: tuỳ chọn gửi ngay hoặc dồn lại gửi lúc 8:30 sáng.

**Trong nhóm dự án:**
- "Dự án: Task … đã hoàn thành!"
- Task được giao người làm
- Hợp đồng đã ký
- Dự án chuyển giai đoạn
- Đổi PM

Từng loại bật / tắt được.

## 5. Hồ sơ cá nhân & ảnh đại diện
- Bấm vào ảnh góc trên hoặc tên ở cuối menu trái → **Hồ sơ của tôi**.
- **Ảnh đại diện:**
  - tải ảnh lên hoặc chụp bằng camera điện thoại;
  - cắt vuông và kéo để căn mặt;
  - tự nén WebP 256px, khoảng 10–30 KB mỗi ảnh.
- **Thông tin khác:** câu trạng thái (VD "Work Smart Not Hard"), trạng thái làm việc (Đang làm / Đang bận / Đang họp / Nghỉ phép / Làm từ xa), chức danh, điện thoại, ngày sinh.
- **Ảnh hiện ở:** Trò chuyện, thanh trên cùng, cuối menu trái, người làm trong bảng Dự án / Task.
- **Admin:** khoá đổi ảnh đại diện (để dùng ảnh đồng phục) hoặc khoá sửa chức danh. Ảnh được lưu trong `data/avatars`.

## 6. Cài đặt (Admin)
Vào **Trò chuyện → ⚙** hoặc **Trung tâm quản trị → Trò chuyện**.

**Các tuỳ chọn:**
- **Nhóm Toàn công ty:** bật / tắt, tên nhóm, ai được đăng tin (mọi người, hay chỉ Admin / quản trị nhóm).
- **Nhóm phòng ban** và **nhóm Team sản xuất:** bật / tắt.
- **Nhóm dự án:** thời điểm tạo nhóm (khi Chốt / khi Hợp đồng ký); thêm Sales / Account / người được giao task; tự lưu trữ khi dự án kết thúc.
- **Tạo nhóm cho dự án đang chạy:** dự án có từ trước V4.9 chưa có nhóm. Bấm nút này khi sẵn sàng chuyển trao đổi từ Lark sang CRM.
- **Tin hệ thống**, **tin chúc mừng** (mẫu, ảnh, ẩn giá trị, giờ gửi).
- **Quyền tạo nhóm** (mọi nhân viên / trưởng phòng trở lên / chỉ Admin) và thời gian cho phép sửa tin.

**Danh sách mọi nhóm:**
- Admin tham gia được nhóm bất kỳ (có tin hệ thống báo cho thành viên) và khôi phục được nhóm đã giải tán.
- **Chat riêng không hiện trong danh sách và Admin không đọc được.**

**Menu "Trò chuyện"** ẩn / hiện được theo phòng ban, vai trò, tài khoản ở *Trung tâm quản trị → Tuỳ biến menu*.

## 7. Sửa lỗi luồng tự động khi Chốt cơ hội (quan trọng)
- **Lỗi:** từ **deal Chốt thứ 2 trở đi**, CRM không tạo **Hợp đồng nháp** và **Dự án** mới. Nó "tìm thấy" hợp đồng / dự án của deal đầu tiên, nên việc "Soạn hợp đồng" ghi nhầm mã hợp đồng của deal đầu. Hàm so khớp id luôn trả về `undefined`, nên deal nào cũng bị coi là trùng với deal đầu tiên.
- **Đã sửa:** mỗi deal Chốt có hợp đồng nháp, dự án và nhóm chat riêng. Có thêm bài kiểm thử cho trường hợp này.
- **Cần kiểm tra trên máy chủ thật:** các deal đã Chốt trước khi cập nhật mà chưa có hợp đồng / dự án thì tạo bổ sung thủ công (hoặc chuyển deal về trạng thái trước rồi Chốt lại).

## 8. Kỹ thuật
- **Lưu trữ:** bảng SQL riêng `chat_*`, tìm kiếm FTS5 bỏ dấu tiếng Việt. Không đụng khối dữ liệu CRM dùng chung.
- **Thời gian thực:**
  - dùng SSE `/api/chat/stream`, không cần cài thêm thư viện;
  - mất mạng thì tự nối lại và lấy bù tin bị lỡ;
  - máy chủ gửi `X-Accel-Buffering: no` nên Nginx không đệm.
  - Cấu hình mẫu trong `deploy/nginx-goku-crm.conf` có thêm khối `location /api/chat/stream`.
- **Quyền:**
  - mọi API đều kiểm tra thành viên nhóm ở máy chủ;
  - thẻ #Task kiểm tra quyền Dự án của từng người xem;
  - tệp trong chat chỉ thành viên nhóm mở được;
  - ảnh đại diện kiểm tra "chữ ký" file thật (chặn SVG / file giả ảnh);
  - nội dung tin được escape khi hiển thị (chống chèn mã).
- **Dung lượng:**
  - tin chữ khoảng 25 MB / năm với 50 người;
  - ảnh và tệp là phần làm đầy ổ – `npm run capacity` nay tính cả ảnh đại diện, ảnh nhóm, số tin nhắn.
- **Kiểm thử:** 56/56 đạt. Thêm `test/chat-v49.test.js`, gồm:
  - nhóm tự động, nhắn tin, chủ đề, @nhắc tên;
  - quyền chat riêng (Admin không đọc được);
  - chúc mừng chỉ 1 lần và ẩn giá trị;
  - nhóm dự án với PM làm trưởng nhóm;
  - #tag theo quyền, tạo task từ tin;
  - tệp, SSE, ảnh đại diện, deal Chốt thứ 2.
- **Kiểm tra giao diện:**
  - 7 thiết bị × 2 vai trò: 0 lỗi nghiêm trọng, 0 vỡ bố cục, 0 lỗi JavaScript;
  - thử 2 người nhắn qua lại thời gian thực (máy tính ↔ điện thoại).

## Cập nhật lên VPS
```bash
npm run backup
# chép mã mới đè lên (GIỮ NGUYÊN .env và thư mục data/ – trong đó có data/avatars, data/uploads)
npm install --omit=dev
pm2 restart goku-crm
```
**Sau khi cập nhật:**
1. Vào *Trò chuyện → ⚙* xem lại mẫu tin chúc mừng, bấm **Gửi thử cho tôi**.
2. Khi muốn chuyển trao đổi từ Lark sang CRM: bấm **Tạo nhóm cho dự án đang chạy**.
3. Nếu dùng aaPanel và tin nhắn chậm vài giây mới hiện: thêm khối `location /api/chat/stream` (xem `deploy/nginx-goku-crm.conf`).
