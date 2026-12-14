#!/usr/bin/env bash
# Goku CRM V5.4 · Cập nhật RIÊNG 1 modul (1 menu) – không chạy lại toàn bộ CRM.
#   cd /www/wwwroot/goku-crm && bash deploy/update-module.sh /duong/dan/goku-module-chat-5.4.1.zip
#   Chạy thử (không ghi gì):  bash deploy/update-module.sh goku-module-chat-5.4.1.zip --dry-run
# Kiểm tra gói (checksum, đường dẫn, phiên bản lõi) → sao lưu tệp cũ vào data/backups/modules/ → chép tệp mới.
# Chỉ khởi động lại máy chủ (pm2 reload goku-crm) khi modul có phần máy chủ thay đổi. .env và data/ không bao giờ bị đụng.
# Quay lại bản trước: npm run module:rollback -- <id modul>
set -e
if [ -z "${1:-}" ]; then echo "Cách dùng: bash deploy/update-module.sh <goku-module-...zip> [--dry-run]"; exit 1; fi
PKG="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
shift
cd "$(dirname "$0")/.."
node --disable-warning=ExperimentalWarning scripts/modules.mjs install "$PKG" "$@"
