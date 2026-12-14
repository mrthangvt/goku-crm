# Hướng dẫn Goku CRM V3.7

## 1. Nâng cấp từ bản đang chạy (V3.3 hoặc V3.6)

Không ghi đè bản đang chạy.

1. Sao lưu. Vào Admin → Cấu hình → **Tải bản sao lưu CSDL**, rồi sao chép `.env` và thư mục `data/`.
2. Giải nén V3.7 vào **thư mục mới**. Chép `.env` và `data/` sang.
3. Chạy lệnh:

   ```bash
   npm ci --omit=dev && npm test
   ```

4. Trong aaPanel → Node Project: đổi thư mục dự án sang thư mục mới, rồi bấm **Restart**.
5. Đăng nhập Admin và làm tiếp mục 2.

CSDL tự thêm các cột và bảng mới. Dữ liệu cũ giữ nguyên.

### Kiểm tra máy chủ đã chạy V3.7.2 chưa
1. Mở `https://<tên-miền>/api/health`. Kết quả phải có `"version":"3.7.2"`.
2. Đăng nhập bằng tài khoản Sales:
   - Chân menu phải hiện **họ tên của Sales đó · V3.7.2**. Nếu vẫn hiện "Trường Thắng – Quản trị hệ thống" là máy chủ còn chạy bản cũ.
   - Cạnh tiêu đề trang phải có nhãn 🔒 **Dữ liệu của tôi**.
3. Nếu vẫn ra bản cũ:
   - aaPanel → Node Project: kiểm tra **đường dẫn dự án** đã trỏ sang thư mục V3.7.2 chưa, rồi bấm **Restart**.
   - Xoá cache trình duyệt bằng Ctrl+F5.

## 2. Phân quyền theo phòng (làm một lần)

1. **Cấu hình → Nhân sự dùng CRM → Sửa** từng người:
   - **Phòng/nhóm**: ví dụ `KD1`, `KD2`, `Account HN`. Có thể để trống nếu công ty chỉ có một phòng.
   - **Trưởng phòng kinh doanh**: chọn vai trò **Trưởng phòng Kinh doanh**, cùng mã Phòng/nhóm với các Sales của phòng.
   - Trưởng phòng ở phòng khác: dùng vai trò có sẵn (Trưởng nhóm Marketing, Trưởng phòng Account…), hoặc vai trò nhân viên kèm **Phạm vi dữ liệu = Cả phòng**.
   - Ô **Chức danh** chỉ để hiển thị, ví dụ "Trưởng phòng KD1".
   - **Giám đốc kinh doanh**: vai trò Sales Director, tự xem toàn bộ.
2. **Họ tên** tài khoản phải trùng tên "Sales phụ trách" trên Lead và Cơ hội. Đổi họ tên tại đây thì dữ liệu tự đổi theo.
3. Nếu cần khác mặc định, chỉnh tại **Cấu hình → Phân quyền dữ liệu** (ví dụ cho Sales xem Khách hàng của cả phòng).
4. Menu nào hiện cho phòng nào vẫn cấu hình ở **Trung tâm quản trị** như trước.

**Kiểm tra:** đăng nhập bằng một tài khoản Sales. Nhãn 🔒 "Dữ liệu của tôi" hiện cạnh tiêu đề, và danh sách chỉ còn dữ liệu của người đó.

## 3. Kết nối Zalo OA

Vào Admin → **Zalo OA** (hoặc Cấu hình).

1. Trên developers.zalo.me: tạo hoặc chọn ứng dụng, rồi liên kết với OA của Goku.
2. Dán **Callback URL** và **Webhook URL** mà CRM hiển thị vào ứng dụng. Bật sự kiện nhận tin nhắn.
3. Nhập App ID, App Secret, OA Secret Key, OA ID → **Lưu cấu hình Zalo OA**.
4. Bấm **Kết nối Zalo OA**, đăng nhập bằng tài khoản quản trị OA và cấp quyền.

Hội thoại được giao cho Sales nào thì chỉ Sales đó (và trưởng phòng) thấy.

## 4. AI báo giá và trợ lý

Vào Admin → **AI Báo giá → ⚙ Cấu hình AI**.

1. Dán **API key** tạo trong Claude Console của tổ chức Goku (platform.claude.com → API Keys) → Lưu. Gói Claude Team trên claude.ai không bao gồm API.
2. Bấm **Kiểm tra kết nối**, rồi bấm vào một model trong danh sách → Lưu.
3. Đặt **hạn mức USD/tháng**. Nên đặt thêm giới hạn chi tiêu trong Console.
4. **Huấn luyện trợ lý**: đặt tên, giọng điệu và hướng dẫn riêng (quy tắc nghiệp vụ Goku) → Lưu. Dùng ô "Thử hỏi trợ lý" để kiểm tra.
5. **Kinh nghiệm báo giá**: duyệt các báo giá Sales đã lưu để AI học. Chỉ Admin thấy mục này.

Nhân viên chỉ thấy "AI" và câu trả lời. Không có thông tin nhà cung cấp, model hay cấu hình.

## 5. Sao lưu

- Khoá nhập trong CRM được mã hoá bằng `data/secret.key`. **Sao lưu file này cùng CSDL.**
- Nếu mất `data/secret.key`, cần nhập lại các khoá.

## 6. Xoá dữ liệu mẫu và dọn chứng từ còn sót

Vào **Cấu hình → Dữ liệu & an toàn**:

- **Dọn phiếu thu / việc không còn hợp đồng**: dùng khi đã bấm xoá dữ liệu mẫu ở bản cũ mà Phiếu thu vẫn còn. Chỉ xoá chứng từ không còn hợp đồng hoặc cơ hội đi kèm.
- **Xoá dữ liệu mẫu / Xoá toàn bộ dữ liệu kinh doanh**: xoá sạch để bắt đầu nhập dữ liệu thật (gõ `XOA DU LIEU MAU` để xác nhận).

Cả hai thao tác đều tự sao lưu CSDL trước khi xoá, vào `data/backups/truoc-...sqlite`.
