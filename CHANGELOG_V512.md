# Goku CRM V5.12 – Dự án: Workstation + Project Manager · Admin bán hàng

> V5.12 cập nhật **5 modul** lên 5.12.0: **Dự án**, **Quản trị**, **Cơ hội**, **Hợp đồng**, **Tổng quan**. Lõi giữ nguyên bản V5.11. Cấu hình và dữ liệu giữ nguyên.
> Ứng dụng **Goku PM** (pm.goku.agency) cần thêm 1 bản vá nhỏ (gói `Goku_PM_V5.12_SSO_Patch.zip`).

## Cách cài
**1. CRM (VPS, đang chạy V5.11):**
```bash
cd /www/wwwroot/goku-crm
for m in projects admin deals contracts dashboard; do bash deploy/update-module.sh /root/goku-module-$m-5.12.0.zip; done
npm run module:sync
```
**2. Goku PM (máy dev → NAS):**
- Chép các tệp trong `files/` của gói vá đè vào mã nguồn PM, hoặc `git apply pm-crm-sso.patch`.
- Trên NAS: `openssl rand -hex 32`, thêm `CRM_SSO_SECRET=<khoá>` vào `docker/.env`.
- Chạy `bash scripts/deploy-to-nas.sh`.

**3. Trong CRM (Admin):** Cấu hình → **Tích hợp & AI** → **Project Manager**:
- địa chỉ `https://pm.goku.agency`;
- dán đúng khoá vào ô Khoá SSO;
- tick **Bật** → Lưu → **Kiểm tra kết nối**.

Đã thử: 137/137 bài kiểm thử CRM đạt, cài 5 gói lên bản V5.11 sạch trùng khớp bản phát triển. Bên PM: 125/125 bài kiểm thử đạt, `next build` thành công.

## 1. Dự án chia 2 phần
Đầu trang **Dự án** có 2 thẻ:
- **🛠 Workstation**: phần Dự án hiện có của CRM (Dự án → Epic → User Story → Task, Sprint, Đội & nhân sự, chat dự án), giữ nguyên.
- **📐 Project Manager**: ứng dụng Goku PM (timeline, milestone, hạng mục bàn giao, kho ảnh NAS) mở **ngay trong CRM**.
  - **Đăng nhập một lần:** vào bằng tài khoản CRM, không phải nhập lại mật khẩu.
    - CRM ký vé 2 phút, dùng 1 lần, khớp tài khoản PM theo **email**.
    - Người chưa có tài khoản PM được tạo tự động. Vị trí lấy theo vai trò CRM:
      - Admin → admin;
      - BOD, Admin hồ sơ, Account, Sales Director → account;
      - Lead sản xuất → lead;
      - Sản xuất → artist;
      - còn lại → chỉ xem.
    - Admin PM vẫn chỉnh vị trí ở pm.goku.agency/admin/users.
  - Có nút **↻ Tải lại** và **↗ Mở tab mới**. Khung PM được giữ nguyên khi CRM cập nhật dữ liệu hoặc khi chuyển qua lại 2 thẻ, nên không mất chỗ đang xem.
  - CRM nhớ thẻ mỗi người dùng lần trước. Đường dẫn trực tiếp: `#projects/pm`.
  - Tài khoản CRM chưa có email: thẻ hướng dẫn cập nhật email. Khung cấu hình của Admin liệt kê các tài khoản này.
- **Bảo mật:**
  - Khoá SSO lưu mã hoá, không gửi xuống trình duyệt.
  - PM chỉ cho nhúng từ `https://crm.goku.agency`.
  - Vé bị sửa hoặc dùng lại đều bị từ chối.
  - Chỉ chuyển tới đường dẫn nội bộ của PM.

## 2. Quản trị hệ thống bán hàng trong Cơ hội
- Tài khoản **Admin** (và BOD như V5.4) có trong danh sách **Sales phụ trách**.
- Admin tạo Lead / Cơ hội thì **mặc định đứng tên** người tạo.
- Admin được phân bổ KPI doanh số trong Kế hoạch doanh số.
- Admin nhận nhắc công nợ / xác nhận với khách cho hợp đồng mình đứng tên, như Sales.
- Quy định "Admin không xem hoa hồng" giữ nguyên.
