# Kiểm tra giao diện & theo dõi dung lượng (V4.6.4)

## 1. Tự kiểm tra giao diện trên Máy tính / iPad / Điện thoại

Script kiểm tra tự đăng nhập từng tài khoản, lần lượt mở 21 màn hình trên 7 loại thiết bị:

| Loại | Kích thước |
|---|---|
| Máy tính | 1440×900 |
| Laptop | 1280×720 |
| iPad ngang | 1180×820 |
| iPad dọc | 820×1180 |
| iPhone 15 | 390×844 |
| iPhone SE | 375×667 |
| Android | 360×800 |

Mỗi màn hình được chụp ảnh và kiểm tra các lỗi sau:
- lỗi JavaScript;
- lỗi máy chủ;
- trang tràn ngang;
- phần tử thò ra ngoài màn hình;
- nút quá nhỏ cho ngón tay;
- chữ quá nhỏ;
- nút ☰ mở menu trên điện thoại bị che.

### Cài một lần trên máy tính của anh (Windows/Mac)
```bash
cd goku-crm
npm i -D playwright
npx playwright install chromium webkit      # webkit = Safari của iPhone/iPad
```

### Chạy kiểm tra
```bash
npm run ui-check -- --url https://crm.goku.agency \
  --user admin:MatKhauAdmin --user sales1:MatKhau --user mkt1:MatKhau --user ketoan:MatKhau
```

Kết quả nằm trong `ui-report/<ngày-giờ>/index.html`. Mở bằng trình duyệt, lọc theo mức lỗi hoặc thiết bị, bấm ảnh để xem to.

Tuỳ chọn:
- `--devices iphone,ipad-p` chỉ chạy một số thiết bị.
- `--pages dashboard,leads` chỉ chạy một số màn hình.
- `--engine chromium` ép dùng Chrome cho tất cả thiết bị.

**Nên tạo tài khoản kiểm thử riêng cho mỗi vai trò** (Sales, Trưởng phòng, MKT, Account, Sản xuất, Kế toán) để thấy đúng giao diện theo quyền. Script chỉ mở và xem, không lưu dữ liệu.

### Kiểm tra trên máy thật (bổ sung cho script)
- **iPhone/iPad:** mở bằng Safari → Chia sẻ → *Thêm vào MH chính*. Thử thông báo đẩy và thử xoay ngang/dọc.
- **Android:** mở bằng Chrome → *Cài đặt ứng dụng*.
- **Xem lỗi trên iPhone:** cắm cáp vào Mac → Safari → *Phát triển* → chọn iPhone → Console.

## 2. Theo dõi dung lượng: `npm run capacity`

Chạy trên VPS, nên chạy mỗi tháng. Script chỉ đọc dữ liệu, không sửa gì. Báo cáo gồm:
- **Từng phân hệ** (Lead, Cơ hội, Việc…): đang dùng bao nhiêu % giới hạn 8 MB, tăng bao nhiêu bản ghi trong 30 ngày, và **còn khoảng bao nhiêu tháng thì đầy**.
- **Ổ đĩa:** CSDL, tệp đính kèm, bản sao lưu, dung lượng còn trống, ước tính bao lâu nữa đầy.

Đặt lịch tự chạy mỗi tháng (crontab):
```
0 8 1 * * cd /www/wwwroot/goku-crm && npm run capacity >> data/logs/capacity.log 2>&1
```
