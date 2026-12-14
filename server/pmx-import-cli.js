// Goku CRM V5.13 · Chuyển dữ liệu Goku PM vào Project Manager của CRM bằng dòng lệnh (thay cho giao diện ⇪ Chuyển dữ liệu).
//   node --disable-warning=ExperimentalWarning server/pmx-import-cli.js <goku-pm-export.tar.gz>           → chỉ xem trước
//   node --disable-warning=ExperimentalWarning server/pmx-import-cli.js <goku-pm-export.tar.gz> --apply   → chuyển theo đề xuất
// Đề xuất: ghép tài khoản theo email (rồi họ tên), người chưa có tài khoản → tạo mới (mật khẩu tạm in ra màn hình),
// khách / chưa duyệt → giữ tên. Muốn chọn từng người: dùng giao diện trong CRM.
import fs from 'node:fs';
import path from 'node:path';
import './config.js';
import { stage, applyToken } from './pmx-import.js';

const [file, flag] = process.argv.slice(2);
if (!file || !fs.existsSync(file)) { console.log('Cách dùng: node server/pmx-import-cli.js <goku-pm-export.tar.gz> [--apply]'); process.exit(1); }
const copy = path.join(path.dirname(path.resolve(file)), '.pmx-import-' + Date.now() + '.tar.gz');
fs.copyFileSync(file, copy); // stage() dọn tệp tạm sau khi áp dụng – giữ nguyên tệp gốc của người dùng
const pv = await stage(copy), c = pv.counts;
console.log(`Gói: ${c.projects} dự án · ${c.modules} module · ${c.deliverables} hạng mục · ${c.nodes} node · ${c.imagesReady}/${c.images} ảnh · ${c.deadlineChanges} lần đổi deadline · ${c.snapshots} ảnh chụp tiến độ`);
for (const p of pv.projects) console.log(`  - ${p.name}${p.clientName ? ' · ' + p.clientName : ''} (${p.modules} module)${p.exists ? ' [đã có – sẽ ghi đè]' : ''}`);
console.log('Tài khoản:');
for (const u of pv.users) console.log(`  - ${u.name} <${u.email || '—'}> ${u.position}: ${u.match ? 'ghép ' + u.match.username + ' (theo ' + u.match.by + ')' : u.suggest.action === 'create' ? 'tạo ' + u.suggest.username + ' / ' + u.suggest.role : 'giữ tên'}`);
if (flag !== '--apply') { fs.rmSync(copy, { force: true }); console.log('\nChỉ xem trước. Thêm --apply để chuyển dữ liệu.'); process.exit(0); }
const r = applyToken(pv.token, {}, 'cli');
console.log(`\nĐã chuyển ${r.projects} dự án, ${r.modules} module, ${r.deliverables} hạng mục, ${r.nodes} node, ${r.images} ảnh.`);
if (r.created.length) { console.log('Tài khoản mới (mật khẩu tạm – đổi khi đăng nhập lần đầu):'); for (const u of r.created) console.log(`  ${u.name}\t${u.username}\t${u.password}\t${u.role}`); }
