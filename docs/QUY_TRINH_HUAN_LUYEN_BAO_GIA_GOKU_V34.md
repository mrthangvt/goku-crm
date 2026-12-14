# Kế hoạch xây trợ lý báo giá chuyên sâu cho Sales Goku

## Nguyên tắc cốt lõi

Mục tiêu là để Sales mới hoặc CTV chỉ cần đưa yêu cầu khách hàng, trợ lý sẽ **đào sâu yêu cầu**, đưa ra câu hỏi cần làm rõ, xác định **phạm vi và mã Ratecard**, rồi soạn báo giá nháp đúng cấu trúc. AI không được tự ra quyết định về giá và thuế.

“Huấn luyện” trong V3.4 nghĩa là tạo **kho tình huống đã được duyệt + quy tắc nghiệp vụ + tra cứu Ratecard**, rồi gửi ngữ cảnh liên quan cho Claude mỗi lần yêu cầu. Hệ thống hiện **không fine-tune trọng số Claude**.

## Giai đoạn A – Chuẩn hóa nguồn chuẩn

1. **Ratecard**: mã SKU duy nhất, nhóm Ảnh/Phim/Tour 360/3D/UE, tên, mô tả, đơn vị, đơn giá hoặc `Chờ giá`, thời hạn áp dụng, người duyệt.
2. **Mẫu Quote**: tiêu đề, thông tin khách hàng/dự án, cấu trúc hạng mục, số lượng, giá, VAT, thanh toán, lịch bàn giao, bản quyền, giới hạn chỉnh sửa, hiệu lực.
3. **Phân loại phạm vi**: Phim quay mới ≠ dựng hậu kỳ; ảnh kiến trúc ≠ lifestyle; Tour 360 chụp thật ≠ Tour 3D; render phối cảnh ≠ dựng model; App UE ≠ ảnh render UE.
4. **Biểu mẫu brief đa dịch vụ**: số đầu ra và thông số; nguồn khách cấp; khối lượng; địa điểm và số đợt; tiến độ; cấp độ hậu kỳ; nhân sự/talent; bản quyền; định dạng và vòng sửa.
5. **Bảng giải thích VAT**: do kế toán phê duyệt theo hợp đồng/dịch vụ cụ thể. AI không tự xác nhận “KCT” hay mặc định 8% cho bất kỳ dịch vụ nào.

## Giai đoạn B – Kho tình huống đã giải quyết

Đề xuất thu thập **15–30 Quote thực tế đã hoàn tất** (ẩn tên và dữ liệu nhạy cảm) từ nhiều dự án:

| Nhóm | Số ca khởi đầu | Các tình huống ưu tiên |
|---|---:|---|
| Ảnh | 5 | Kiến trúc, lifestyle, ảnh tiến độ theo tháng, chỉnh sửa chuyên sâu, talent |
| Phim | 5 | TVC, review dự án, flycam tiến độ, phim công trình, voice/diễn viên |
| Tour 360 | 5 | Tour chụp thật, tour CGI, hotspot, tích hợp website, lưu trữ |
| 3D | 5 | Khách có model, khách chỉ có CAD, dựng model nội/ngoại thất, nhiều góc |
| UE / tương tác | 5 | Chọn căn, lọc căn, masterplan, kiosk, tính năng đa nền tảng |
| Hỗn hợp | 5 | Một hợp đồng bao gồm Ảnh + Phim + 360 + 3D + UE và nhiều đầu ra |

Mỗi tình huống có: brief gốc → câu hỏi cần hỏi → thông tin khách trả lời → phạm vi kết luận → SKU chọn/không chọn và lý do → tiêu chí bàn giao → ghi chú rủi ro → nguồn nội bộ xác nhận. Không bắt buộc nhập đơn giá trong kho kinh nghiệm (giá lấy Ratecard).

## Giai đoạn C – Chuỗi hỏi sâu khi tiếp nhận yêu cầu

**Câu 1:** Anh/chị đang làm loại dự án nào, vị trí nào, mục tiêu hình ảnh/dịch vụ là gì?

**Câu 2:** Phạm vi được hiểu là chụp/quay thực tế, dựng hình hay lập trình? Số sản phẩm bàn giao? Thời hạn?

**Câu 3:** Khách hàng đã cung cấp gì (bản vẽ CAD, BIM, model, moodboard, hình tham chiếu, dữ liệu căn)? Còn thiếu gì phải tự sản xuất?

**Câu 4:** Địa điểm, số đợt triển khai, ngày công, talent/diễn viên/đạo cụ, flycam, nhu cầu trình chiếu, định dạng bàn giao, quyền sử dụng?

**Câu 5:** Điều khoản ngoài phạm vi, số vòng sửa, nghiệm thu, trách nhiệm khách hàng, xác nhận thuế suất và đơn giá?

Thứ tự ưu tiên có thể khác giữa các dịch vụ. Ví dụ UE cần hỏi model, nền tảng thiết bị, chức năng tương tác trước khi tính khối lượng.

## Giai đoạn D – Chấm chất lượng AI trước khi giao cho CTV

Tạo bộ **30 brief đã biết kết quả chuẩn**. Với mỗi ca, so sánh:

- Có phân loại đúng nhóm dịch vụ không?
- Có chọn sai nhóm giá Goku360/Web 2.0/3D/UE không?
- Có bỏ sót hạng mục quan trọng hoặc thêm hạng mục không liên quan?
- Có phát sinh giá, số lượng, VAT, thời hạn từ suy đoán không? (Yêu cầu **0 lỗi bịa số liệu**.)
- Hỏi đủ câu quyết định phạm vi chưa? Có hỏi trùng lặp quá nhiều không?
- Có giữ bản nháp, cảnh báo `Chờ giá`, yêu cầu phê duyệt trước khi gửi không?

Sau đó Sales Director duyệt và bổ sung các trường hợp sai vào kho tri thức. Rà soát hàng tháng; mỗi lần đổi Ratecard phải kiểm thử lại 30 brief chuẩn.

## Giai đoạn E – Quyền sử dụng

- **Sales/CTV:** nhập brief, trả lời câu hỏi, xem Ratecard, tạo báo giá nháp.
- **Sales Director:** kiểm tra scope, điều khoản, giá tham chiếu, duyệt kho kinh nghiệm.
- **Admin/Kế toán:** phê duyệt quyền, kho dữ liệu, kiểm tra VAT trước phát hành.
- **Máy chủ:** giữ API key, lịch sử gọi AI và kiểm soát hạn mức.

## Cách nhập kho tại V3.4

Mở **AI Báo giá → Kinh nghiệm báo giá**, tạo tình huống thủ công hoặc **Nhập JSON** bằng bộ mẫu trong ZIP. Tất cả mục nhập mới ở trạng thái **Chờ duyệt** cho đến khi người được cấp quyền duyệt. Không dùng ví dụ chưa được thẩm định làm cam kết hợp đồng.
