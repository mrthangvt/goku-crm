#!/usr/bin/env bash
# Goku CRM V5.22 · Chạy trên VPS sau khi GitHub Actions đã đồng bộ mã (xem .github/workflows/deploy.yml).
# Dùng lại deploy/update.sh (sao lưu → npm install --omit=dev → khởi động lại PM2), rồi chờ /api/health trả OK.
# Không đụng tới .env và data/. Có thể chạy tay: bash deploy/ci-deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
REV="${1:-}"

# Phiên SSH không tương tác thường KHÔNG có node / npm / pm2 trong PATH (aaPanel cài Node ở /www/server/nodejs/vXX/bin,
# hoặc nvm) → tự dò các chỗ hay gặp. Có thể chỉ định tay bằng biến EXTRA_PATH (secret VPS_EXTRA_PATH trong GitHub).
[ -n "${EXTRA_PATH:-}" ] && PATH="$EXTRA_PATH:$PATH"
[ -s "$HOME/.nvm/nvm.sh" ] && { . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1 || true; }
for d in /www/server/nodejs/v2[2-9]*/bin "$HOME"/.nvm/versions/node/v2[2-9]*/bin /usr/local/bin /usr/bin; do
  [ -d "$d" ] || continue
  if ! command -v node >/dev/null 2>&1 && [ -x "$d/node" ]; then PATH="$d:$PATH"; fi
  if ! command -v pm2 >/dev/null 2>&1 && [ -x "$d/pm2" ]; then PATH="$PATH:$d"; fi
done
# pm2 cài toàn cục bằng npm của Node đang dùng
if command -v npm >/dev/null 2>&1 && ! command -v pm2 >/dev/null 2>&1; then
  g="$(npm prefix -g 2>/dev/null)/bin"; [ -x "$g/pm2" ] && PATH="$PATH:$g"
fi
export PATH
command -v node >/dev/null 2>&1 || { echo "✗ Không tìm thấy Node.js trên VPS (cần >= 22.13)."; exit 1; }
[ -f .env ] || { echo "✗ Chưa có $(pwd)/.env – cài lần đầu bằng deploy/install.sh rồi mới bật tự triển khai."; exit 1; }

echo "Goku CRM $(node -p "require('./package.json').version") ${REV:+(commit $REV)} · Node $(node -v) · $(pwd)"
if command -v pm2 >/dev/null 2>&1; then echo "• PM2: $(command -v pm2)"; else
  echo "✗ Không tìm thấy pm2 trên VPS. Thêm secret VPS_EXTRA_PATH = thư mục chứa pm2 (lệnh: dirname \$(readlink -f \$(which pm2)) trong Terminal aaPanel)."; exit 1; fi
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
