# Goku CRM V5.21 (lõi 5.21.0)

**Hợp đồng / Phiếu thu**
1. Kế toán bấm "gửi nháp – chờ xác nhận" → tự lập Phiếu thu cho đợt kế tiếp (bước "đã gửi HĐN, chờ khách xác nhận"). Kế toán xuất chính thức → phiếu chuyển "Đã xuất hoá đơn – chờ tiền về" (chưa có phiếu thì tự lập). Không lập trùng.
2. Hai tab trên trang Hợp đồng: **Chờ xác nhận** (có HĐ: đã lập HĐN; không HĐ: đã ký nghiệm thu) và **Chờ thanh toán** (có HĐ: đã xuất hoá đơn; không HĐ: đã lập / gửi ĐNTT). Chỉ tính hợp đồng còn công nợ.
3. Mục "Thông tin nhận hoá đơn": email nhận HĐ của khách + ghi chú xuất hoá đơn (Admin hồ sơ nhập).
4. Bảng đính kèm: tải tệp **hoặc dán link**; nhận tệp **XML**; thêm loại "Khách xác nhận xuất hoá đơn".
5. Phiếu thu đã xác nhận tiền về → **kết thúc luồng hồ sơ** của đợt đó: tệp chuyển vào mục "Lưu trữ", hợp đồng mở lại bước lập nháp cho đợt sau (còn đợt chưa thu) hoặc đóng hẳn (thu đủ).

**Cơ hội**: giữ nguyên tên cột "Khách hàng" (bỏ đổi thành "Chủ đầu tư").

**Điện thoại**
6. Không còn bị phóng to khi bấm vào ô nhập (chữ ô nhập ≥ 16px, khoá zoom).
7. Chat: khung bám sát bàn phím như Zalo; ô nhập 1 hàng [😊][ô nhập][⋯][gửi]; Đính kèm / Sticker / @ / # / định dạng chữ nằm trong nút ⋯.
8. Chat: thanh ▲▼✓ của iOS là của hệ điều hành – web không tắt hẳn được; đã khoá các ô nhập khác khi đang gõ để mũi tên bị vô hiệu.
9. Dưới mỗi tin nhắn luôn có nút ♡ để thả cảm xúc / chọn mẫu khác.

Modul: core, contracts, revenue, deals, chat, marketing = 5.21.0. Lõi đổi → cập nhật toàn bộ.
