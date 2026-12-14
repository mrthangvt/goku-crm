# Hướng dẫn tích hợp AI Tìm khách hàng & Bảng tin dự án – V4.3 / V4.4 / V4.5

> V4.4: Bảng tin nằm trong **Phòng Marketing → AI Tìm khách hàng** (không còn ở menu chính). Có 3 nhóm: Bất động sản, Công trình trọng điểm, Khu công nghiệp. Nút ❤ Tiềm năng và "Giao tìm hiểu" – xem `CHANGELOG_V44.md`.

## 1. Claude (khuyến nghị, dùng ngay khoá đang có)
1. Vào **Admin → AI Báo giá → Cấu hình AI** và kiểm tra khoá Claude đã kết nối.
2. Công cụ **web search** của Claude bật mặc định cho tổ chức.
   - Nếu gặp lỗi "web search is not enabled": vào **platform.claude.com → Settings → Capabilities** và bật Web search.
   - Ở đó cũng giới hạn được các tên miền Claude được phép tìm.
3. Chi phí: **$10 / 1.000 lượt tìm**, cộng tiền token.
   - Mỗi lần quét dùng tối đa 6 lượt tìm (chỉnh trong cấu hình).
   - Một lần quét thường tốn khoảng $0,05 – $0,15.

## 2. OpenAI (tuỳ chọn – để đối chiếu, giảm sót dự án)
1. Vào **platform.openai.com → API keys → Create new secret key**, rồi nạp tín dụng ở Billing.
2. Trong CRM: **Phòng Marketing → AI Tìm khách hàng → Nguồn, lịch & quyền → OpenAI**.
   - Dán khoá, chọn model (mặc định `gpt-5.5`; đổi theo model tài khoản có quyền dùng).
   - Công cụ tìm kiếm: `web_search`.
   - Hoặc khai báo trong `.env`: `OPENAI_API_KEY`, `OPENAI_MODEL`.
3. Chọn AI quét **"Cả hai"** để chạy song song Claude và OpenAI. Kết quả trùng tên sẽ tự gộp.

## 3. Báo điện tử (RSS) – miễn phí
- Danh sách RSS mặc định: VnExpress, Dân trí, Tuổi Trẻ, VietnamNet, CafeF.
- **Sau khi đưa lên máy chủ, bấm "Kiểm tra tất cả" một lần.**
  - Nguồn báo lỗi thì lấy link RSS đúng ở trang RSS của báo đó, hoặc tắt nguồn đi.
  - Lý do: đường dẫn RSS có thể thay đổi, và em chưa thử được từ máy chủ của Goku.
- Có khoá AI thì AI tự trích tên dự án và chủ đầu tư từ tiêu đề bài báo. Cách này rẻ vì không cần tìm kiếm web.

## 4. Lịch tự động
Mặc định **06:30 sáng mỗi ngày** (giờ Việt Nam), chạy lần lượt:
1. Đọc RSS.
2. AI trích dự án từ bài báo.
3. AI tìm dự án BĐS, công trình trọng điểm, khu công nghiệp mới trong 3 ngày qua (chọn nhóm ở "Bảng tin tự động mỗi sáng gồm").
4. (Tuỳ chọn) quét nhu cầu khách hàng trên MXH.
5. Tạo bảng tin, gửi thông báo Goku Bell.

Đổi giờ, AI mặc định, bật / tắt ở thẻ **Nguồn, lịch & quyền → Lịch quét**.

## 5. Facebook / mạng xã hội – lưu ý pháp lý
- **Meta không cho phép tự động cào nhóm hoặc trang cá nhân**, và không có API công khai để tìm bài viết.
  - CRM tìm qua chỉ mục công khai của công cụ tìm kiếm (Claude / OpenAI web search).
  - Vì vậy chỉ thấy bài và nhóm **công khai**; nhóm kín không xuất hiện.
- **Lưu gì về người đăng:** chỉ lưu link bài đăng, link trang cá nhân người đăng, và số điện thoại / email khi chính họ ghi công khai.
- **Cách liên hệ:** nhân viên nhắn tin thủ công, không nhắn hàng loạt.
- **Xoá dữ liệu:** người có quyền Duyệt xoá được dữ liệu cá nhân bất kỳ lúc nào (Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân).
- **Muốn số lượng lớn hơn:** có thể bổ sung dịch vụ tìm kiếm trả phí (Serper, SerpAPI…). Báo em để làm thêm bộ chuyển đổi.


## 6. Nguồn quét theo danh sách (V4.5)
1. Vào **AI Tìm khách hàng → 📌 Nguồn quét → Thêm nguồn**.
2. Nhập danh sách nguồn, mỗi dòng 1 nguồn theo mẫu `link | tên | mục đích | khu vực`. Có thể dán tay hoặc chọn tệp .txt / .csv. Ví dụ:
   ```
   https://www.facebook.com/groups/bdsmiennam | Hội BĐS Miền Nam | nhu cầu | TP.HCM
   https://diendan.example.vn/f/can-thue-dich-vu | Diễn đàn – cần thuê | cả hai
   ```
3. Tick các nguồn cần quét → **⚡ Quét … nguồn đã chọn** (hoặc vào **Quét ngay → 📌 Theo danh sách nguồn**).
4. Nguồn nào cần theo dõi hằng ngày thì tick **Mỗi sáng**.

Lưu ý: website / diễn đàn công khai được tải trực tiếp nên rẻ và đầy đủ. Facebook / TikTok chỉ thấy bài công khai đã được lập chỉ mục; nhóm kín không quét được.
