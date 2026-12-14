#!/usr/bin/env bash
# Goku CRM V5.0 · Cập nhật lên bản mới mà GIỮ NGUYÊN dữ liệu + cấu hình (AI, Zalo OA, Lark, thông báo đẩy…)
#
# Cách A – giải nén ĐÈ lên thư mục đang chạy (khuyên dùng):   cd /www/wwwroot/goku-crm && bash deploy/update.sh
#   .env và thư mục data/ không có trong file zip nên không bị ghi đè → chỉ cần cài thư viện & khởi động lại.
# Cách B – giải nén ra thư mục MỚI:                            cd /www/wwwroot/goku-crm-v5 && bash deploy/update.sh /www/wwwroot/goku-crm
#   Script chép .env, CSDL, data/secret.key, tệp đính kèm, ảnh đại diện từ bản cũ sang (npm run migrate), rồi chuyển PM2 sang bản mới.
set -e
cd "$(dirname "$0")/.."
NEW="$(pwd)"
OLD="${1:-}"
echo "Goku CRM $(node -p "require('./package.json').version") · cập nhật tại $NEW"

if [ -z "$OLD" ] && [ -f data/goku-crm.sqlite ]; then
  echo "✓ Đã có dữ liệu tại $NEW/data → cập nhật tại chỗ (cách A)"
  npm run backup || true
else
  if [ -z "$OLD" ]; then echo "• Bản này chưa có dữ liệu → tìm bản cài cũ trên máy chủ…"; fi
  node --disable-warning=ExperimentalWarning scripts/migrate-from.js $OLD
fi

npm install --omit=dev
mkdir -p data/logs data/backups

if command -v pm2 >/dev/null; then
  CUR=$(pm2 jlist 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const a=JSON.parse(s).find(p=>p.name==='goku-crm');console.log(a?a.pm2_env.pm_cwd:'')}catch{console.log('')}})")
  if [ -n "$CUR" ] && [ "$CUR" != "$NEW" ]; then
    echo "• PM2 đang chạy bản cũ ở $CUR → chuyển sang $NEW"
    pm2 delete goku-crm
    pm2 start ecosystem.config.cjs
  elif [ -n "$CUR" ]; then
    pm2 restart goku-crm --update-env
  else
    pm2 start ecosystem.config.cjs
  fi
  pm2 save
else
  echo "⚠ Chưa có PM2 – khởi động thủ công: npm start"
fi
sleep 3
node --disable-warning=ExperimentalWarning scripts/migrate-from.js --check || true
echo
echo "✓ Xong. Mở CRM và đăng nhập Admin: bản mới hiện bảng tóm tắt cấu hình được giữ lại."
echo "  Nếu website trong aaPanel trỏ vào thư mục cũ, đổi sang $NEW (hoặc giữ reverse proxy về cùng cổng)."
