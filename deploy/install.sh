#!/usr/bin/env bash
# Cài Goku CRM V3.2 trên Ubuntu 22.04 (chạy trong thư mục dự án: bash deploy/install.sh)
set -e
cd "$(dirname "$0")/.."
need=22
cur=$(node -v 2>/dev/null | sed 's/v\([0-9]*\).*/\1/' || echo 0)
if [ "${cur:-0}" -lt "$need" ]; then
  echo "✗ Cần Node.js >= 22.13 (đang có: $(node -v 2>/dev/null || echo 'chưa cài'))."
  echo "  aaPanel: App Store → Node.js version manager → cài v22 LTS, hoặc:"
  echo "  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs"
  exit 1
fi
echo "✓ Node $(node -v)"
npm install --omit=dev
[ -f .env ] || { cp .env.example .env; echo "✓ Đã tạo .env – hãy mở file và điền PUBLIC_URL, khoá API."; }
mkdir -p data/logs data/backups
if ! command -v pm2 >/dev/null; then npm install -g pm2; fi
pm2 start ecosystem.config.cjs || pm2 restart goku-crm
pm2 save
echo
echo "✓ Goku CRM đang chạy ở cổng $(grep -E '^PORT=' .env | cut -d= -f2 || echo 3000)."
echo "  Tạo Admin: npm run create-admin -- thang \"Trường Thắng\" MatKhauManh123"
echo "  Tự khởi động cùng máy chủ: pm2 startup  (chạy lệnh mà PM2 in ra)"
echo "  Sao lưu hằng ngày (crontab -e):  15 2 * * * cd $(pwd) && npm run backup >> data/logs/backup.log 2>&1"
