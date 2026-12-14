# Goku CRM V5.22 · Tự động triển khai qua GitHub

- **CI/CD (GitHub Actions)** `.github/workflows/deploy.yml`: mỗi lần push/PR chạy `npm ci`, `module:check`, `npm test`; push lên `main` và test xanh thì tự đồng bộ mã lên VPS qua SSH và chạy `deploy/ci-deploy.sh`. Không gửi/ghi đè `.env`, `data/`, `node_modules/`.
- **`deploy/ci-deploy.sh`** (mới): kiểm tra có CSDL thật (theo `DATA_DIR`), sao lưu → `npm ci --omit=dev` → khởi động lại systemd (`VPS_SERVICE`) hoặc PM2, tự tìm Node của aaPanel/nvm, chờ `/api/health`.
- **Hướng dẫn** `docs/TRIEN-KHAI-TU-DONG.md`: tạo khoá SSH, thêm GitHub Secrets, xử lý lỗi.
- **Sửa (email 5.21.1)** `server/email-mkt.js`: `processSystem()` đang chạy dở (sau khi xếp hàng thư xin xác nhận / xác nhận huỷ) thì lượt "Chạy gửi" chờ lượt đó xong thay vì bỏ qua → hết lỗi ngẫu nhiên của `email-mkt-v47.test.js` (lỗi do tranh chấp thời điểm, không phải do ngày).
- `pmx-v513.test.js`: không tái hiện được lỗi (đã thử nhiều mốc ngày/giờ, múi giờ UTC và Asia/Ho_Chi_Minh); CI sẽ theo dõi.
