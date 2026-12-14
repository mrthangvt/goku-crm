# Goku CRM V5.11 – Phiếu thu lịch sử mất liên kết hợp đồng

> V5.11 sửa ở **lõi** (máy chủ kiểm tra phiếu thu), nên lần này **cập nhật toàn bộ**. Bản này gồm luôn V5.10 / 5.10.1. Zalo OA, AI, Lark, Google Drive, `.env`, `data/` và tài khoản giữ nguyên.

## Cách cài
```bash
cd /root && unzip -o Goku_CRM_V5.11_Source.zip           # ra thư mục /root/goku-crm-v46
rsync -a /root/goku-crm-v46/ /www/wwwroot/goku-crm/      # gói không có .env / data/ nên không ghi đè cấu hình, dữ liệu
cd /www/wwwroot/goku-crm && bash deploy/update.sh         # tự sao lưu CSDL, cài thư viện, khởi động lại
```
Cài xong, mọi người tải lại trang CRM. Đã thử: 135/135 bài kiểm thử đạt.

## Quy tắc mới khi lưu phiếu thu (máy chủ kiểm tra)
| # | Quy tắc | Cách làm |
|---|---|---|
| 1 | Phiếu lịch sử mất liên kết, **không thay đổi gì** → không chặn phiếu khác | Máy chủ chỉ kiểm tra phiếu **mới** hoặc **có thay đổi**. So sánh nội dung, không phụ thuộc thứ tự trường. |
| 2 | Phiếu **mới** phải gắn hợp đồng tồn tại | Báo rõ mã phiếu: "Phiếu thu PT-… phải liên kết với hợp đồng tồn tại". |
| 3 | Phiếu mất liên kết khi **sửa / gửi xác nhận** | Phải gắn với hợp đồng hợp lệ mới lưu / xác nhận được. |
| 4 | Không tự xoá phiếu, không tạo hợp đồng giả, không tự đổi `contractId` | "Dọn chứng từ còn sót" **không còn xoá phiếu thu / chi hoa hồng**, chỉ báo số phiếu mất liên kết. Gắn lại hoặc xoá chỉ làm được bằng tay. |
| 5 | Giữ các kiểm tra cũ | Chỉ Kế toán xác nhận; HĐ Nháp / Đã huỷ không xác nhận tiền; số tiền > 0; tổng đã thu không vượt giá trị HĐ. |
| 6 | Phiếu **Đã xác nhận** không đổi khi chưa có chứng từ điều chỉnh | Không sửa, không đổi trạng thái, không xoá, không gắn lại. |
| 7 | **Cấm xoá hợp đồng** đang có phiếu "Đã xác nhận" | Chặn cả kiểu xoá một hợp đồng lẫn kiểu ghi lại cả danh sách. Thông báo đề nghị chuyển HĐ sang "Đã huỷ". |

- Hợp đồng còn phiếu chờ xác nhận / đã huỷ cũng không xoá được, trừ khi xoá kèm phiếu chờ xác nhận lập nhầm, có hỏi xác nhận và liệt kê mã phiếu.
- Từ nay không phát sinh thêm phiếu thu mất liên kết.

## Trang Phiếu thu – khung "phiếu thu lịch sử mất liên kết"
- Admin, Admin hồ sơ, Kế toán, BOD thấy danh sách. Khung có ghi rõ các phiếu này **không chặn** phiếu khác.
- **Phiếu chờ xác nhận:** Admin / Admin hồ sơ gắn lại đúng hợp đồng (gợi ý ★ theo mã Lark, mã Quote, tên khách), hoặc xoá nếu lập nhầm. Thao tác đi qua đầy đủ kiểm tra của máy chủ và ghi nhật ký (gắn từ HĐ cũ nào, ai gắn, lúc nào).
- **Phiếu đã xác nhận / đã huỷ:** chỉ xem.

## Ví dụ của anh
Có 2 phiếu thu cũ trỏ tới hợp đồng đã bị xoá: 1 phiếu chờ xác nhận, 1 phiếu đã xác nhận. Kế toán vẫn xác nhận được PTL-2026-0124 (Goku/QUOTE3597) bình thường. Thử xoá một HĐ có phiếu đã xác nhận thì bị chặn kèm hướng dẫn.
