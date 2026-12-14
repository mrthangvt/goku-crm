# Goku CRM V4.4 – Bảng tin trong Phòng Marketing, Công trình trọng điểm, Khu công nghiệp, ❤ Tiềm năng

## 1. Bảng tin dự án nằm trong Phòng Marketing
- Bỏ mục "Bảng tin dự án" ở menu chính. Bảng tin mở tại **Phòng Marketing → AI Tìm khách hàng → 📰 Bảng tin dự án**.
- Liên kết cũ `/#projectNews` và thông báo Goku Bell tự chuyển về đúng chỗ đó.
- Sales không vào Phòng Marketing nhưng vẫn nhận việc "tìm hiểu sâu" ở **Việc cần làm** (xem mục 4).

## 2. Ba nhóm khách hàng
- 🏠 **Bất động sản**: như V4.3.
- 🏛 **Công trình trọng điểm**: cao tốc, cầu, sân bay, cảng, metro, năng lượng, bệnh viện, công trình đầu tư công.
  - Ghi nhận các mốc: khởi công, thông xe, khánh thành.
  - Thông tin kèm theo: chủ đầu tư / Ban QLDA, **nhà thầu**, **vốn đầu tư**.
- 🏭 **Khu công nghiệp / nhà máy**: KCN, cụm công nghiệp, nhà máy FDI, logistics, data center.
  - Thông tin kèm theo: chủ đầu tư hạ tầng / nhà đầu tư, tổng thầu, vốn.
- Bảng tin và danh sách có nút lọc theo nhóm, kèm số lượng từng nhóm.
- Mỗi thẻ hiện huy hiệu nhóm, nhà thầu và vốn đầu tư.
- **Quét ngay** có thêm 2 loại quét: Công trình trọng điểm và Khu công nghiệp.
- AI trích tin báo RSS tự phân loại vào 3 nhóm.
- **Lịch quét 06:30**: Admin chọn nhóm nào chạy mỗi sáng (Nguồn, lịch & quyền → "Bảng tin tự động mỗi sáng gồm").

## 3. ❤ Tiềm năng
- **Đánh dấu:** bấm ♡ ở góc thẻ dự án hoặc ở đầu dòng danh sách dự án / chủ đầu tư.
  - Cần quyền Vận hành.
  - Ghi lại người đánh dấu và thời điểm.
- **Bộ lọc ❤ Tiềm năng:**
  - Hiện mọi dự án và chủ đầu tư đã đánh dấu, không phụ thuộc ngày.
  - Có cả trong danh sách tổng hợp.
  - Xuất CSV được (cột Nhóm, Đánh dấu, Nhà thầu, Vốn).

## 4. Giao tìm hiểu sâu chủ đầu tư / dự án
- Nút **👤 Giao tìm hiểu** dành cho người có quyền Duyệt (Trưởng phòng MKT, Admin).
  - Chọn nhân viên (Sales / Marketing / Account), hạn, đối tượng (dự án hay chủ đầu tư) và yêu cầu cụ thể.
- **Hệ thống tự tạo việc:**
  - Sales / Account: vào **Việc cần làm**, ưu tiên Cao, hạn 17:00.
  - Marketing: vào **Phòng Marketing → Giao việc**, kênh "Nghiên cứu thị trường".
  - Người được giao nhận thông báo "Việc mới".
- Nội dung việc ghi sẵn: CĐT, nhà thầu, khu vực, vốn, link nguồn và gợi ý cần tìm (người quyết định, kế hoạch truyền thông, đơn vị đang cung cấp ảnh / phim).
- Khi giao, mục đó tự được đánh dấu ❤ và chuyển sang "Đang theo dõi".
- **Ghi kết quả tìm hiểu:**
  - Người được giao bấm **✎ Ghi kết quả** (Sales: khung "Tìm hiểu khách hàng tiềm năng" ở đầu Việc cần làm), có thể tick "Đã tìm hiểu xong".
  - Kết quả hiện ngay trên thẻ dự án cho quản lý xem.
  - Máy chủ chỉ cho người được giao (hoặc người có quyền Vận hành) ghi kết quả.

## 5. Sửa lỗi
- Danh sách người được giao loại đúng Kế toán. Lỗi cũ: trong SQL, `LIKE 'account_%'` coi `_` là ký tự đại diện nên khớp cả `accountant`.

## Kiểm thử
- `npm test` chạy 34 bài và đều đạt, gồm bài mới `test/hunter-v44.test.js`:
  - phân nhóm, nhà thầu, vốn;
  - ❤ trên bảng tin cũ;
  - quyền đánh dấu;
  - giao Sales → Việc cần làm, giao MKT → Giao việc;
  - Sales khác không thấy việc;
  - người được giao ghi kết quả kể cả khi bị tắt quyền bảng tin;
  - cấu hình nhóm quét hằng ngày.

## Triển khai
Làm như V4.3: giải nén vào `/www/goku-crm-v44`, chép `.env` và thư mục `data`, chạy `npm ci`, chạy thử cổng 3999, rồi đổi thư mục.
- CSDL tự thêm cột mới (category, contractor, capital, potential, research) khi khởi động. Dữ liệu V4.3 giữ nguyên và mặc định thuộc nhóm Bất động sản.
