# Tự động triển khai Goku CRM lên VPS bằng GitHub Actions

Từ V5.22, không cần giải nén zip và gõ lệnh trên Terminal nữa. Quy trình:

1. Sửa mã → commit → `git push` lên nhánh `main` (hoặc gộp Pull Request vào `main`).
2. GitHub tự chạy `npm ci` → `npm run module:check` → `npm test`.
3. Nếu test xanh: GitHub SSH vào VPS, đồng bộ mã (rsync) vào thư mục CRM, rồi chạy `deploy/ci-deploy.sh`
   (sao lưu CSDL → `npm ci --omit=dev` → khởi động lại dịch vụ systemd hoặc PM2) và chờ `/api/health` trả OK.
4. Test đỏ → **không** triển khai, VPS giữ nguyên bản cũ.

**Không bao giờ bị gửi lên / ghi đè:** `.env`, `data/` (CSDL, `secret.key`, tệp đính kèm, backup, log), `node_modules/`.
Tệp có trên VPS mà không có trong repo được để nguyên (không xoá).

Xem tiến trình: tab **Actions** của repo. Chạy lại thủ công: Actions → "Kiểm thử & Triển khai" → **Run workflow** (nhánh `main`).

## Cài đặt một lần

### Bước 1. Tạo khoá SSH riêng cho việc triển khai (trên VPS)

Đăng nhập VPS bằng Terminal như bình thường (bằng đúng user đang chạy PM2, thường là `root` trên aaPanel), chạy:

```bash
ssh-keygen -t ed25519 -N "" -C "github-actions-goku-crm" -f ~/.ssh/goku_deploy
cat ~/.ssh/goku_deploy.pub >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
cat ~/.ssh/goku_deploy          # KHOÁ RIÊNG → dán vào secret VPS_SSH_KEY (bước 2), không gửi cho ai khác
ssh-keyscan -p 22 localhost 2>/dev/null | sed "s/^localhost/$(curl -s4 ifconfig.me)/"   # → VPS_KNOWN_HOSTS (tuỳ chọn)
which rsync || apt-get install -y rsync
```

Sau khi đã dán khoá riêng vào GitHub, có thể xoá bản trên VPS: `rm ~/.ssh/goku_deploy` (giữ dòng trong `authorized_keys`).
Muốn thu hồi quyền: xoá dòng có chữ `github-actions-goku-crm` trong `~/.ssh/authorized_keys`.

### Bước 2. Thêm GitHub Secrets

Repo trên GitHub → **Settings → Secrets and variables → Actions → New repository secret**:

| Tên | Giá trị | Bắt buộc |
|---|---|---|
| `VPS_HOST` | IP hoặc tên miền VPS, vd `103.x.x.x` | Có |
| `VPS_USER` | User SSH, vd `root` | Có |
| `VPS_SSH_KEY` | Toàn bộ nội dung `~/.ssh/goku_deploy` (cả dòng `-----BEGIN…` và `-----END…`) | Có |
| `VPS_APP_DIR` | Thư mục CRM đang chạy, vd `/www/wwwroot/goku-crm` | Có |
| `VPS_PORT` | Cổng SSH nếu không phải 22 | Không |
| `VPS_KNOWN_HOSTS` | Dòng in ra từ lệnh `ssh-keyscan` ở bước 1 | Không (nên có) |
| `VPS_EXTRA_PATH` | Thư mục chứa `node`/`pm2` nếu không nằm trong PATH, vd `/www/server/nodejs/v22.13.0/bin` | Không |
| `VPS_SERVICE` | Tên dịch vụ systemd đang chạy CRM (nếu không dùng PM2), vd `goku-crm` | Không |

### Bước 3. (Tuỳ chọn) Bắt duyệt trước khi lên VPS

Workflow dùng environment `production`. Muốn mỗi lần triển khai phải bấm duyệt: Settings → Environments → `production`
→ **Required reviewers** → chọn mình. (Repo riêng tư gói Free có thể không có tính năng này; khi đó bỏ qua.)

### Bước 4. Thử

Actions → "Kiểm thử & Triển khai" → Run workflow → `main`. Bước "Triển khai lên VPS" xanh và in
`✓ CRM đang chạy: {"ok":true,…}` là xong.

## Lỗi hay gặp

- **Thiếu GitHub Secrets** → thêm đủ 4 secret bắt buộc.
- **Permission denied (publickey)** → khoá công khai chưa nằm trong `authorized_keys` của đúng `VPS_USER`, hoặc dán thiếu dòng của khoá riêng.
- **Host key verification failed** → `VPS_KNOWN_HOSTS` sai IP/cổng; xoá secret này để dùng `ssh-keyscan` tự động.
- **Không tìm thấy Node.js / pm2** → script tự dò `/www/server/nodejs/v22+/bin`, nvm, `/usr/local/bin`. Nếu vẫn không thấy: thêm secret `VPS_EXTRA_PATH` = thư mục chứa `node` và `pm2` (vd `/www/server/nodejs/v22.13.0/bin`).
- **Chưa có .env** → thư mục `VPS_APP_DIR` sai, hoặc chưa cài lần đầu (`deploy/install.sh`).
- **CRM không trả lời /api/health** → xem `pm2 logs goku-crm --lines 50`. Quay lại bản trước: Actions → chọn lần chạy xanh trước đó → Re-run, hoặc `git revert` rồi push; dữ liệu khôi phục từ `data/backups/`.
