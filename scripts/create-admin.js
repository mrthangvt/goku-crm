// Tạo tài khoản: npm run create-admin -- <tên-đăng-nhập> "<Họ tên>" <mật-khẩu> [vai-trò]
import '../server/config.js';
import { createUser, ROLES } from '../server/auth.js';
const [username, name, password, role = 'admin'] = process.argv.slice(2);
if (!username || !name || !password) {
  console.log('Cách dùng: npm run create-admin -- thang "Trường Thắng" MatKhauManh123 [vai-trò]');
  console.log('Vai trò:', Object.keys(ROLES).join(', '));
  process.exit(1);
}
try { const u = createUser({ username, name, password, role, mustChange: false }, 'cli'); console.log(`Đã tạo ${u.username} (${ROLES[u.role]})`); }
catch (e) { console.error('Lỗi:', e.message); process.exit(1); }
