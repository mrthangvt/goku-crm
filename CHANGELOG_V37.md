# Goku CRM V3.7 – Nhật ký thay đổi (phát triển từ V3.6)

## V3.7.2
- **Sửa lỗi "Xoá dữ liệu mẫu" để sót Phiếu thu:**
  - Trước đây trình duyệt tự xoá từng loại dữ liệu. Phiếu thu "Đã xác nhận" bị quy tắc tài chính chặn xoá, còn hợp đồng thì vẫn bị xoá.
  - Kết quả là còn sót phiếu thu không gắn hợp đồng nào (cột Hợp đồng trống), làm sai doanh thu, số đã thu và hoa hồng.
  - Nay máy chủ xoá trong một giao dịch, sau khi **tự sao lưu CSDL** vào `data/backups/`. Phạm vi xoá:
    - Lead, Cơ hội, Khách hàng, Liên hệ, Việc, Dự án, Hợp đồng, Phiếu thu (kể cả đã xác nhận), chi hoa hồng
    - Lịch, chỉ tiêu mẫu, hội thoại Zalo mẫu, kế hoạch Marketing mẫu
  - Danh sách Sales được đặt lại theo các tài khoản Sales thật.
- **Nút mới "Dọn phiếu thu / việc không còn hợp đồng"** (Cấu hình → Dữ liệu & an toàn):
  - Chỉ xoá phiếu thu, chi hoa hồng, dự án và việc đang trỏ tới hợp đồng, cơ hội hoặc Lead không còn tồn tại.
  - Dữ liệu thật còn liên kết hợp lệ được giữ nguyên.
  - Dành cho máy chủ đã bấm xoá dữ liệu mẫu ở bản cũ.

## V3.7.1
- **Vai trò mới "Trưởng phòng Kinh doanh"** (`sales_lead`):
  - Mặc định xem toàn bộ dữ liệu của các Sales cùng **Phòng/nhóm** (KD1, KD2…).
  - Dùng giao diện của Sales, kể cả AI Báo giá.
  - Chỉnh được trong bảng Phân quyền dữ liệu.
- **Tổng quan và các bộ lọc của Sales "Của mình":**
  - Ẩn bộ lọc "Tất cả Sales", danh sách Sales chỉ còn chính mình.
  - Trưởng phòng có danh sách các Sales trong phòng.
- **Bảng chỉ số tuỳ biến:**
  - Bộ lọc nay là của từng người. Trước đây các tài khoản cùng vai trò ghi đè bộ lọc của nhau.
  - Trưởng phòng mặc định xem cả phòng.
- **Chân menu hiển thị phiên bản đang chạy** (vd "Nhân viên Sales · KD1 · V3.7.1"). Dùng để kiểm tra máy chủ đã chạy đúng bản chưa.


## 1. Phân quyền DỮ LIỆU (sửa lỗi nghiêm trọng)
Trước V3.7, phân quyền chỉ ẩn/hiện menu: nhân viên được mở một chức năng thì thấy dữ liệu của **mọi nhân viên khác**.
Dữ liệu vẫn được gửi xuống trình duyệt, kể cả phần bị ẩn.

V3.7 lọc dữ liệu **ngay trên máy chủ**, trước khi gửi xuống trình duyệt:

| Mức | Ý nghĩa |
|---|---|
| Của mình | Bản ghi được giao cho mình hoặc do mình tạo, kèm bản ghi liên kết (khách hàng có cơ hội của mình, liên hệ thuộc khách hàng đó, hợp đồng và phiếu thu của cơ hội đó, việc gắn với các bản ghi này) |
| Cả phòng | Mọi nhân sự cùng phòng ban, và cùng **Phòng/nhóm** (KD1, KD2…) nếu trưởng phòng được gán nhóm. Thấy thêm bản ghi chưa giao cho ai để phân công |
| Toàn bộ | Cả công ty |
| Không xem | Không thấy bản ghi nào |

- Áp dụng cho 9 phân hệ: Lead Marketing, Cơ hội, Khách hàng, Người liên hệ, Việc cần làm, Hợp đồng, Phiếu thu, Dự án, Hội thoại Zalo OA.
- Mặc định theo vai trò:
  - Nhân viên: Của mình.
  - Trưởng nhóm/Trưởng phòng: Cả phòng.
  - Sales Director, Admin hồ sơ, Kế toán: Toàn bộ (trừ Lead với Admin hồ sơ và Kế toán).
- Admin chỉnh bảng phân quyền tại **Cấu hình → Phân quyền dữ liệu**.
- **Trưởng phòng Kinh doanh**: tạo tài khoản với vai trò Nhân viên Sales, Phạm vi "Cả phòng" và cùng mã Phòng/nhóm với nhân viên của mình. Không cần vai trò mới.
- **Ghi dữ liệu:**
  - Không sửa được bản ghi ngoài phạm vi.
  - Trình duyệt gửi cả danh sách (hoặc danh sách rỗng) cũng không làm mất dữ liệu của người khác.
  - Bản ghi mới tự gắn người tạo.
- **Admin đổi họ tên nhân viên:** toàn bộ Lead, cơ hội, hợp đồng, chỉ tiêu… tự đổi theo.
- **Họ tên trùng nhau:** bị chặn, vì CRM gắn dữ liệu theo họ tên.
- **Account và Sản xuất:**
  - Dự án chưa có người Account phụ trách hiện cho Trưởng phòng Account để phân công.
  - Sau khi giao dự án, nhân viên Account thấy dự án, hợp đồng, cơ hội và khách hàng liên quan.
- Nút "Khôi phục demo" chỉ hiện cho Admin.
- Tạo Lead hoặc Cơ hội: người tạo là người phụ trách mặc định. Không còn gán cứng tên "Phạm Tiến Sỹ".

## 2. Cấu hình tích hợp trong CRM (không cần sửa .env/code)
- **Zalo OA** (Admin → Cấu hình, hoặc trang Zalo OA):
  - Nhập App ID, App Secret, OA Secret, OA ID.
  - Hiển thị sẵn Callback URL và Webhook URL để dán vào Zalo Developers.
  - Nút "Kết nối Zalo OA" và "Ngắt kết nối".
- **Lark**: App ID, App Secret, Calendar, hộp thư, mã phê duyệt nghỉ phép. Đồng bộ lịch tự bật hoặc tắt khi lưu.
- **AI** (AI Báo giá → ⚙ Cấu hình AI): API key, model, hạn mức USD/tháng, độ dài trả lời, đơn giá token.
  - Nút "Kiểm tra kết nối" liệt kê model của tài khoản; bấm vào một model để chọn.
- **Khoá bí mật:**
  - Mã hoá AES-256-GCM bằng `data/secret.key`.
  - Trình duyệt chỉ thấy 4 ký tự cuối.
  - Bản sao lưu CSDL không chứa khoá dạng đọc được.
- Giá trị nhập trong CRM được ưu tiên hơn `.env`. Xoá giá trị trong CRM thì hệ thống quay về dùng `.env`.

## 3. AI báo giá & trợ lý
- **Nhân viên không thấy thông tin hệ thống**: tên nhà cung cấp, model, "Điều khiển bởi máy chủ", nút kiểm tra kết nối, tab Kết nối AI, Kinh nghiệm báo giá, ô "gửi cho AI học".
  - Ví dụ: "Chỉnh báo giá bằng lời với Claude" đổi thành "Chỉnh báo giá bằng AI".
  - API không trả model và chi phí cho nhân viên. Lỗi kỹ thuật hiển thị thành "Trợ lý AI tạm thời chưa phản hồi".
- **Dữ liệu huấn luyện chỉ Quản trị hệ thống xem và duyệt**: báo giá mẫu, kho kinh nghiệm, hỏi đáp.
  - Nhân viên chỉ nhận câu trả lời đã được "huấn luyện".
  - Báo giá nhân viên lưu vẫn tự gửi vào hàng chờ duyệt.
- **Trợ lý trên màn hình** (robot, đổi tên được) nay dùng Claude của công ty thay cho bộ câu hỏi cố định.
  - Hiểu ngữ cảnh hội thoại, khai thác brief, trả lời câu hỏi nghiệp vụ.
  - Biết việc cần làm và cơ hội **trong phạm vi quyền** của người hỏi.
  - Dùng chung tiền tố Ratecard đã cache với AI Báo giá, nên rẻ hơn.
  - Khi AI chưa sẵn sàng, tự quay về bộ câu hỏi nội bộ.
- **Huấn luyện trợ lý** (Admin, nằm trong AI Báo giá):
  - Đặt tên trợ lý, giọng điệu, hướng dẫn riêng (quy tắc nghiệp vụ, điều không được nói).
  - Ô "Thử hỏi trợ lý" để kiểm tra ngay.

## 4. Giao diện
- **Bảng nhập liệu** (Lead, Cơ hội, Khách hàng, hộp thoại): chỉ đóng khi bấm **✕ Đóng**. Bấm ra ngoài không còn làm mất nội dung đang nhập.
- Bấm "Thêm" rồi Đóng ngay khi chưa nhập gì thì không để lại bản ghi trống.
- **Khách hàng & Người liên hệ:**
  - Hồ sơ khách hàng sửa đầy đủ: mã số thuế, điện thoại, email, người phụ trách…
  - Khách hàng có danh sách nhiều người liên hệ và các cơ hội.
  - Người liên hệ bắt buộc thuộc một khách hàng (có đánh dấu liên hệ chính).
  - Dữ liệu cũ tự gắn liên hệ vào khách hàng theo tên công ty.
  - Đổi tên khách hàng tự cập nhật Cơ hội, Liên hệ, Hợp đồng.
- **Cấu hình**: nhân viên chỉ thấy "Tài khoản của tôi" (sửa email, điện thoại, cách xưng hô, đổi mật khẩu) và phạm vi dữ liệu của mình. Trường thông tin động chỉ Admin tạo.
- **Báo cáo**: một mẫu duy nhất thay các bản cũ.
  - Lọc theo tháng, quý, năm.
  - Gồm doanh số chốt, đã thu, đang theo đuổi, % chỉ tiêu, biểu đồ theo tháng, phễu, bảng theo nhân sự, Lead theo nguồn, hoa hồng.
  - Nhân viên chỉ thấy doanh số của mình, trưởng phòng thấy cả phòng.
- Chân menu hiển thị đúng người đang đăng nhập. Trước đây luôn hiện "Trường Thắng".
- Dropdown "Sales phụ trách" lấy từ tài khoản Sales thật.

## Kiểm thử
- `npm test`: 27/27 đạt. Thêm `scope-v37.test.js`, `settings-v37.test.js` và kiểm thử trợ lý AI.
- Đã mở toàn bộ trang với 13 tài khoản thuộc 11 vai trò: không lỗi, đồng bộ OK.
- Đã chạy hết luồng Lead → Cơ hội → Hợp đồng → Account → Phiếu thu → Kế toán.
