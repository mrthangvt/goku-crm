#!/usr/bin/env bash
# Goku CRM V5.22 · Chạy trên VPS sau khi GitHub Actions đã đồng bộ mã (xem .github/workflows/deploy.yml).
# Sao lưu CSDL → npm ci --omit=dev → khởi động lại (systemd hoặc PM2) → chờ /api/health trả OK.
# Không đụng tới .env và thư mục dữ liệu (DATA_DIR). Có thể chạy tay: bash deploy/ci-deploy.sh
#   Biến môi trường (GitHub truyền từ secrets):
#   EXTRA_PATH  – thư mục chứa node/npm (vd /www/server/nodejs/v26.12.0/bin), nếu phiên SSH không có sẵn
#   SERVICE     – tên dịch vụ systemd đang chạy CRM (vd goku-crm). Bỏ trống → dùng PM2 (tên app goku-crm)
set -euo pipefail
cd "$(dirname "$0")/.."
REV="${1:-}"

# Phiên SSH không tương tác thường KHÔNG có node / npm / pm2 trong PATH (aaPanel: /www/server/nodejs/vXX/bin, nvm…)
[ -n "${EXTRA_PATH:-}" ] && PATH="$EXTRA_PATH:$PATH"
[ -s "$HOME/.nvm/nvm.sh" ] && { . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1 || true; }
if ! command -v node >/dev/null 2>&1; then
  # chọn bản Node mới nhất của aaPanel / nvm
  d=$(ls -d /www/server/nodejs/v*/bin "$HOME"/.nvm/versions/node/v*/bin 2>/dev/null | sort -V | tail -1 || true)
  [ -n "$d" ] && PATH="$d:$PATH"
fi
if ! command -v pm2 >/dev/null 2>&1; then
  for d in $(ls -d /www/server/nodejs/v*/bin 2>/dev/null | sort -rV) "$(npm prefix -g 2>/dev/null)/bin"; do
    [ -x "$d/pm2" ] && { PATH="$PATH:$d"; break; }
  done
fi
export PATH
command -v node >/dev/null 2>&1 || { echo "✗ Không tìm thấy Node.js trên VPS. Thêm secret VPS_EXTRA_PATH (vd /www/server/nodejs/v26.12.0/bin)."; exit 1; }
[ -f .env ] || { echo "✗ Không có $(pwd)/.env – VPS_APP_DIR có đúng thư mục CRM đang chạy không?"; exit 1; }

echo "Goku CRM $(node -p "require('./package.json').version") ${REV:+(commit $REV)} · Node $(node -v) · $(pwd)"

# 1. Thư mục dữ liệu thật (theo DATA_DIR trong .env) phải có CSDL – tránh khởi động nhầm với CSDL trống
DATA=$(node --disable-warning=ExperimentalWarning -e "import('./server/config.js').then(m=>console.log(m.config.dataDir))")
[ -f "$DATA/goku-crm.sqlite" ] || { echo "✗ Không thấy CSDL $DATA/goku-crm.sqlite – dừng để bảo vệ dữ liệu."; exit 1; }
echo "• Dữ liệu: $DATA"

# 2. Sao lưu
npm run -s backup

# 3. Thư viện
npm ci --omit=dev --no-audit --no-fund
mkdir -p "$DATA/logs" "$DATA/backups"

# Mã được đồng bộ bằng root → trả quyền sở hữu về đúng user chạy CRM (chủ thư mục), không đi theo symlink data/.env
OWNER=$(stat -c '%U:%G' .)
if [ "$(id -u)" = 0 ] && [ "${OWNER%%:*}" != root ]; then
  echo "• Trả quyền sở hữu mã nguồn về $OWNER"
  chown -R -P -h "$OWNER" .
  find "$DATA/backups" -maxdepth 1 -user root -name 'goku-crm-*.sqlite' -exec chown "$OWNER" {} + 2>/dev/null || true
fi

# 4. Khởi động lại
if [ -n "${SERVICE:-}" ]; then
  echo "• Khởi động lại dịch vụ systemd: $SERVICE"
  systemctl restart "$SERVICE"
elif command -v pm2 >/dev/null 2>&1 && pm2 describe goku-crm >/dev/null 2>&1; then
  echo "• Khởi động lại PM2: goku-crm"
  pm2 restart goku-crm --update-env && pm2 save
else
  echo "✗ Không biết khởi động lại CRM bằng gì: thêm secret VPS_SERVICE (tên dịch vụ systemd) hoặc chạy CRM bằng PM2 (tên goku-crm)."
  exit 1
fi

# 5. Kiểm tra
PORT=$(grep -E '^PORT=' .env | tail -1 | cut -d= -f2 | tr -d '"'"'"' \r')
PORT=${PORT:-3000}
sleep 2
for i in $(seq 1 30); do
  if out=$(curl -fsS --max-time 3 "http://127.0.0.1:$PORT/api/health" 2>/dev/null); then
    echo "✓ CRM đang chạy: $out"
    exit 0
  fi
  sleep 2
done
echo "✗ CRM không trả lời /api/health ở cổng $PORT sau 60 giây."
[ -n "${SERVICE:-}" ] && journalctl -u "$SERVICE" -n 40 --no-pager 2>/dev/null || pm2 logs goku-crm --lines 40 --nostream 2>/dev/null || true
exit 1
