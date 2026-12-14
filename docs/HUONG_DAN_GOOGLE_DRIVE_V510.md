# Kết nối Google Drive báo giá (V5.10)

Làm một lần, bằng tài khoản **goku.kinhdoanh@gmail.com**.

## A. Kiểm tra Google Cloud (anh đã có Client ID / Secret)
1. Mở **console.cloud.google.com** → đúng project → **APIs & Services → Library** → **Google Drive API** phải ở trạng thái **Enabled**.
2. **OAuth consent screen** (Google Auth Platform):
   - User type: **External**.
   - Data access / Scopes: thêm `https://www.googleapis.com/auth/drive.file`.
   - **Audience → Publish app** (trạng thái **In production**).
     - Nếu để **Testing**, Google tự ngắt kết nối sau 7 ngày.
     - Nếu vẫn để Testing thì phải thêm goku.kinhdoanh@gmail.com vào **Test users**.
3. **Credentials → OAuth 2.0 Client IDs**:
   - Loại **Web application**. Loại Desktop không dùng được.
   - **Authorized JavaScript origins:** `https://<tên miền CRM>`
   - **Authorized redirect URIs:** `https://<tên miền CRM>/api/gdrive/callback`
   - Hai địa chỉ này hiện sẵn trong CRM, có nút Chép. Phải trùng từng ký tự, bắt đầu bằng https.
4. Nếu mới đổi redirect URI, chờ khoảng 5 phút để Google áp dụng.

## B. Trong CRM
1. Đăng nhập **Admin** → **Cấu hình** → thẻ **Tích hợp & AI** → khung **Google Drive báo giá**.
2. Dán **Client ID**, **Client Secret** → **Lưu cấu hình**.
3. Bấm **🔗 Kết nối Google Drive**:
   - đăng nhập **goku.kinhdoanh@gmail.com**;
   - nếu Google báo "ứng dụng chưa được xác minh": bấm **Nâng cao → Tiếp tục**;
   - bấm **Cho phép**.
4. Về CRM, khung hiện "Đã kết nối · goku.kinhdoanh@gmail.com". Bấm **📁 Kiểm tra / tạo thư mục**: trong Drive xuất hiện `Goku - Báo giá / 2026`.
5. `PUBLIC_URL` trong `.env` phải là địa chỉ https thật của CRM. CRM sẽ cảnh báo nếu đang là http.

## C. Sales dùng
Cơ hội → mục **Tài liệu** → chọn mẫu → **📁 Tạo folder & báo giá**. Link báo giá tự điền.
- Sửa báo giá xong, bấm **↻ Cập nhật file báo giá**. Link giữ nguyên.
- Từ AI Báo giá: **Xuất Excel** → **☁ Lưu lên Google Drive**.

## Lỗi thường gặp
| Thông báo | Cách xử lý |
|---|---|
| `redirect_uri_mismatch` | Redirect URI trong Google Cloud chưa trùng địa chỉ CRM hiển thị |
| `invalid_client` | Client ID / Secret sai: dán lại, Lưu |
| "Đã đăng nhập … – cần đăng nhập đúng tài khoản" | Chọn đúng goku.kinhdoanh@gmail.com khi Google hỏi |
| "Kết nối đã hết hiệu lực" | App đang ở Testing quá 7 ngày, hoặc quyền bị gỡ: Publish app rồi bấm Kết nối lại |
| "Google không trả refresh token" | myaccount.google.com → Bảo mật → Kết nối với ứng dụng bên thứ ba → gỡ ứng dụng → Kết nối lại |
| "bật Google Drive API" | Mục A.1 |
