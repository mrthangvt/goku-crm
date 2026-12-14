# Goku CRM V3.6 – Nhật ký thay đổi (phát triển từ V3.5)

## Lỗi nghiêm trọng đã sửa

| # | Lỗi ở V3.5 | Hậu quả | Đã sửa |
|---|---|---|---|
| 1 | Thiếu thư mục `public/assets/data/` (Ratecard 2026 + 4 mẫu Excel) trong mã nguồn | Chạy máy chủ: đăng nhập xong **không mở được ứng dụng** ("Không tải được assets/data/…") | Bổ sung đủ 6 tệp dữ liệu |
| 2 | Máy chủ mới: lần lưu đầu gửi kèm hợp đồng/phiếu thu mẫu "Đã xác nhận" → máy chủ từ chối **cả lô** | **Không dữ liệu nào được lưu lên máy chủ**, với mọi tài khoản, mãi mãi (đã kiểm chứng: CSDL rỗng sau khi 11 tài khoản dùng thử) | Chứng từ mẫu chỉ tạo ở bản demo; trên máy chủ chỉ Admin khởi tạo dữ liệu, tài khoản khác chờ |
| 3 | Một thay đổi bị từ chối làm hoàn tác **mọi** thay đổi gửi cùng lúc và lặp lại thông báo lỗi | Sửa Lead cùng lúc với một thao tác không đủ quyền → mất luôn phần sửa Lead | Đồng bộ tự tách lô: phần hợp lệ vẫn lưu, chỉ phần sai quyền bị hoàn tác, không lặp lỗi |
| 4 | Bản nháp báo giá (`v26`), trạng thái AI, phiên chat trợ lý là dữ liệu dùng chung | Hai Sales soạn báo giá cùng lúc **ghi đè bản nháp của nhau** | Tách: bản nháp/brief/bộ lọc là của từng người; Ratecard bổ sung vẫn dùng chung |
| 5 | Luồng tự động chạy song song ở mọi trình duyệt **và** máy chủ | Có thể sinh việc trùng / lệch giữa các máy; Kế toán xác nhận tiền làm sửa hợp đồng → bị từ chối | Luồng chỉ chạy ở máy chủ (một nguồn sự thật); giao diện nhận kết quả ngay sau khi lưu |
| 6 | Admin hồ sơ không thấy số chứng từ ngân hàng của phiếu mình lập | Lần sửa sau vô tình **xoá mất số chứng từ** | Admin hồ sơ thấy đủ trường chứng từ |
| 7 | Kiểm tra nguồn yêu cầu chỉ chấp nhận đúng `PUBLIC_URL` | Mở CRM bằng tên miền thứ hai / IP: mọi thao tác lưu bị 403 | Chấp nhận cùng tên miền đang mở + `ALLOWED_ORIGINS` |
| 8 | Bổ sung hạng mục Ratecard (`v26.ratesExtra`) không kiểm quyền ở máy chủ | Sales có thể tự thêm giá vào Ratecard | Chỉ Admin / Sales Director |
| 9 | Module "Kiểm tra hệ thống" V3.3 và CSS bị rơi khỏi danh sách nạp | Mất màn hình chẩn đoán | Nạp lại |
| 10 | Xuất Excel ghi cứng tên Sales "Trường Thắng" cho Admin | Báo giá sai người phụ trách | Dùng tên tài khoản đăng nhập |
| 11 | Ánh xạ kết quả AI chỉ trong 30 mã/nhóm gửi lên | Claude chọn đúng mã nhưng bị loại | Ánh xạ theo toàn bộ Ratecard |
| 12 | Kiểm thử API bị bỏ qua và sai thứ tự | Không phát hiện được các lỗi trên | Chạy thật, 23/23 đạt |

## Tối ưu luồng CRM
- Lead → Sales → Cơ hội → **Báo giá lưu vào Cơ hội** → Chốt → Hợp đồng nháp **mang đúng các dòng báo giá** → Ký → Account → Phiếu thu → Kế toán xác nhận → Hợp đồng tự chuyển "Đang thực hiện".
- Hợp đồng chuyển thẳng Nháp → Đang thực hiện vẫn sinh việc bàn giao Account.
- Phiếu thu đầu tiên của hệ thống vẫn sinh việc cho Kế toán.
- Máy chủ chỉ chạy luồng tự động khi khoá liên quan thay đổi.
- Không gọi kiểm tra AI với phòng ban không có quyền (hết lỗi 403 thừa).

## AI báo giá Claude
- Gọi bằng **tool use có lược đồ** → kết quả luôn đúng cấu trúc; mã ngoài Ratecard bị loại ở máy chủ; số lượng không rõ giữ trống.
- **Ratecard lấy từ máy chủ** (bản gốc + chỉnh sửa đã duyệt), gửi đủ 214 mã, **cache prompt** → các lần gọi sau rẻ hơn ~90% phần Ratecard.
- **Học từ báo giá đã chốt**: nút "Lưu báo giá vào Cơ hội" gửi bản cuối + phần Sales sửa so với AI về kho học; Sales Director/Admin duyệt; Claude tự tìm 5 báo giá có brief giống nhất làm ví dụ. Kho kinh nghiệm V3.4 cũng được chọn theo độ liên quan thay vì 40 mục cuối.
- **Chỉnh bằng lời theo ngữ cảnh**: "bỏ flycam, thêm 2 phim 60s" → Claude sửa đúng phần được yêu cầu, giữ giá đã chỉnh.
- Thêm phân tích **rủi ro phạm vi / chi phí dễ bỏ sót**.
- **Kiểm tra kết nối Claude** (Admin → Cấu hình): xác minh khoá công ty, liệt kê model khả dụng, gửi lệnh thử.
- Báo lỗi dễ hiểu: khoá sai, hết tín dụng, model không có, quá tải. Tính đúng chi phí có cache.

## Khác
- `scripts/build-offline.py` tạo bản HTML offline 1 tệp từ mã nguồn (không còn lệch giữa bản offline và mã nguồn).
