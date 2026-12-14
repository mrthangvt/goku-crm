// Đặt lại mật khẩu: npm run reset-password -- <tên-đăng-nhập> <mật-khẩu-mới>
import '../server/config.js';
import { db } from '../server/db.js';
import { hashPassword, validPassword } from '../server/auth.js';
const [username, pw] = process.argv.slice(2);
if (!username || !validPassword(pw)) { console.log('Cách dùng: npm run reset-password -- thang MatKhauMoi123 (tối thiểu 8 ký tự)'); process.exit(1); }
const r = db.prepare('UPDATE users SET password_hash=?, active=1 WHERE username=?').run(hashPassword(pw), username.toLowerCase());
if (!r.changes) { console.error('Không tìm thấy tài khoản', username); process.exit(1); }
db.prepare('DELETE FROM sessions WHERE user_id=(SELECT id FROM users WHERE username=?)').run(username.toLowerCase());
console.log('Đã đặt lại mật khẩu cho', username);
