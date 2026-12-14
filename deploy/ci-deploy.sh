#!/usr/bin/env bash
# Goku CRM V5.22 · Chạy trên VPS sau khi GitHub Actions đã đồng bộ mã (xem .github/workflows/deploy.yml).
# Dùng lại deploy/update.sh (sao lưu → npm install --omit=dev → khởi động lại PM2), rồi chờ /api/health trả OK.
# Không đụng tới .env và data/. Có thể chạy tay: bash deploy/ci-deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
REV="${1:-}"

# Phiên SSH không tương tác đôi khi không có node/pm2 trong PATH (aaPanel, nvm) → thử các chỗ hay gặp.
if ! command -v node >/dev/null 2>&1; then
  [ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1 || true
  for d in /www/server/nodejs/v22*/bin /www/server/nodejs/*/bin /usr/local/bin; do [ -x "$d/node" ] && PATH="$d:$PATH"; done
  export PATH
fi
command -v node >/dev/null 2>&1 || { echo "✗ Không tìm thấy Node.js trên VPS (cần >= 22.13)."; exit 1; }
[ -f .env ] || { echo "✗ Chưa có $(pwd)/.env – cài lần đầu bằng deploy/install.sh rồi mới bật tự triển khai."; exit 1; }

echo "Goku CRM $(node -p "require('./package.json').version") ${REV:+(commit $REV)} · Node $(node -v) · $(pwd)"
bash deploy/update.sh

PORT=$(grep -E '^PORT=' .env | tail -1 | cut -d= -f2 | tr -d '"'"'"' \r')
PORT=${PORT:-3000}
for i in $(seq 1 30); do
  if out=$(curl -fsS --max-time 3 "http://127.0.0.1:$PORT/api/health" 2>/dev/null); then
    echo "✓ CRM đang chạy: $out"
    exit 0
  fi
  sleep 2
done
echo "✗ CRM không trả lời /api/health ở cổng $PORT sau 60 giây. Xem: pm2 logs goku-crm --lines 50"
pm2 logs goku-crm --lines 40 --nostream 2>/dev/null || true
exit 1
