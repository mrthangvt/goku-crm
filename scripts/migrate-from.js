// Goku CRM V5.0 · Chuyển TOÀN BỘ dữ liệu & cấu hình từ bản cài cũ (V3.x – V4.9) sang bản mới.
//
//   npm run migrate                         → tự tìm bản cũ trên máy chủ, hỏi xác nhận
//   npm run migrate -- /www/wwwroot/goku-crm  → chỉ định thư mục bản cũ
//   npm run migrate -- /duong/dan --yes       → không hỏi (chạy trong script)
//   npm run migrate -- --check                → chỉ kiểm tra cấu hình của bản hiện tại (không chép gì)
//
// Chép: CSDL (tài khoản, khách hàng, cơ hội, dự án, Zalo OA, Email, Chat…), data/secret.key (khoá giải mã
// API key OpenAI / Claude, App Secret Zalo, Lark, VAPID…), tệp đính kèm, ảnh đại diện, file .env (giữ nguyên
// giá trị cũ, chỉ thêm biến mới). CSDL được chép bằng VACUUM INTO nên an toàn cả khi bản cũ còn đang chạy.
// Trước khi ghi đè, mọi thứ đang có ở bản mới được sao lưu vào data/backups/truoc-chuyen-du-lieu-*.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const flag = f => args.includes(f);
const YES = flag('--yes') || flag('-y'), FORCE = flag('--force'), CHECK = flag('--check'), WITH_BACKUPS = flag('--with-backups');
const target = args.find(a => !a.startsWith('-'));
const DB_NAME = 'goku-crm.sqlite';
const ok = s => console.log('  ✓ ' + s), warn = s => console.log('  ⚠ ' + s), info = s => console.log('    ' + s);
const die = s => { console.error('\n✗ ' + s + '\n'); process.exit(1); };
const stamp = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 19).replace(/[:T]/g, '-');

// ---------- đọc .env đơn giản (giống server/config.js)
function readEnv(file) {
  const out = {}; if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line); if (!m) continue;
    out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}
const dataDirOf = root => { const v = readEnv(path.join(root, '.env')).DATA_DIR || './data'; return path.resolve(root, v); };
const isInstall = dir => { try { return fs.existsSync(path.join(dir, 'server', 'index.js')) && fs.existsSync(path.join(dir, 'package.json')) && /goku-crm/.test(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch { return false; } };
const versionOf = dir => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version || '?'; } catch { return '?'; } };

function inspectDb(file) {
  if (!fs.existsSync(file)) return null;
  let d; try { d = new DatabaseSync(file, { readOnly: true }); } catch { try { d = new DatabaseSync(file); } catch { return null; } }
  const q = (sql, def = 0) => { try { return d.prepare(sql).get()?.n ?? def; } catch { return def; } };
  const r = { users: q('SELECT COUNT(*) n FROM users WHERE active=1'), settings: q('SELECT COUNT(*) n FROM settings'), zalo: q("SELECT COUNT(*) n FROM integration_tokens WHERE name='zalo'"), rev: q("SELECT CAST(v AS INTEGER) n FROM meta WHERE k='rev'"), mtime: fs.statSync(file).mtimeMs };
  d.close(); return r;
}

// ---------- tự tìm bản cài cũ
function candidates() {
  const seen = new Set(), out = [];
  const roots = [path.dirname(ROOT), '/www/wwwroot', '/var/www', '/opt', '/root', os.homedir(), ...(() => { try { return fs.readdirSync('/home').map(x => '/home/' + x); } catch { return []; } })()];
  const visit = (dir, depth) => {
    let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      if (!e.isDirectory() || e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name), real = (() => { try { return fs.realpathSync(p); } catch { return p; } })();
      if (seen.has(real)) continue; seen.add(real);
      if (real !== ROOT && isInstall(real)) { const db = inspectDb(path.join(dataDirOf(real), DB_NAME)); if (db && db.users) out.push({ dir: real, version: versionOf(real), ...db }); }
      else if (depth > 0) visit(p, depth - 1);
    }
  };
  for (const r of [...new Set(roots)]) visit(r, 2);
  return out.sort((a, b) => b.mtime - a.mtime);
}
export { candidates };

// ---------- giải mã thử bằng secret.key → biết cấu hình AI / Zalo có đọc được không
function report(dataDir, envFile, title) {
  const file = path.join(dataDir, DB_NAME), keyFile = path.join(dataDir, 'secret.key');
  console.log(`\n${title}`);
  if (!fs.existsSync(file)) { warn('Chưa có CSDL ở ' + file); return { bad: 1 }; }
  const d = new DatabaseSync(file);
  const env = readEnv(envFile);
  const key = fs.existsSync(keyFile) ? Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'base64') : null;
  const dec = v => { if (!String(v).startsWith('enc:v1:')) return v; if (!key) return null; try { const [iv, tag, ct] = String(v).slice(7).split(':').map(x => Buffer.from(x, 'base64')); const c = crypto.createDecipheriv('aes-256-gcm', key, iv); c.setAuthTag(tag); return Buffer.concat([c.update(ct), c.final()]).toString('utf8'); } catch { return null; } };
  const S = Object.fromEntries((() => { try { return d.prepare('SELECT k, v FROM settings').all(); } catch { return []; } })().map(r => [r.k, r.v]));
  const encRows = Object.entries(S).filter(([, v]) => String(v).startsWith('enc:v1:'));
  const unreadable = encRows.filter(([, v]) => dec(v) === null).map(([k]) => k);
  const val = (k, e) => S[k] !== undefined ? dec(S[k]) : (e ? env[e] : undefined);
  const src = (k, e) => S[k] !== undefined ? 'cấu hình trong CRM' : (e && env[e] ? '.env' : '');
  const mask = v => v ? '••••' + String(v).slice(-4) : '';
  const n = sql => { try { return d.prepare(sql).get().n; } catch { return 0; } };
  ok(`Tài khoản đang hoạt động: ${n('SELECT COUNT(*) n FROM users WHERE active=1')}`);
  // AI
  const prov = val('ai.provider', 'AI_PROVIDER') || 'auto', oKey = val('openai.apiKey', 'OPENAI_API_KEY'), cKey = val('ai.apiKey', 'ANTHROPIC_API_KEY');
  if (oKey) ok(`OpenAI: khoá ${mask(oKey)} (${src('openai.apiKey', 'OPENAI_API_KEY')}) · model ${val('openai.model', 'OPENAI_MODEL') || 'mặc định'} · nhà cung cấp ${prov}`);
  else if (cKey) ok(`Claude: khoá ${mask(cKey)} (${src('ai.apiKey', 'ANTHROPIC_API_KEY')}) · nhà cung cấp ${prov}`);
  else warn('Chưa có khoá AI (OpenAI / Claude)');
  // Zalo
  const zId = val('zalo.appId', 'ZALO_APP_ID'), zSec = val('zalo.appSecret', 'ZALO_APP_SECRET'), zTok = (() => { try { return d.prepare("SELECT data FROM integration_tokens WHERE name='zalo'").get(); } catch { return null; } })();
  if (zId) ok(`Zalo OA: App ID ${zId}${zSec ? ' · Secret ' + mask(zSec) : ''} · ${zTok ? 'đã kết nối OA (có token)' : 'chưa có token – cần bấm Kết nối OA'} · ${n('SELECT COUNT(*) n FROM zalo_messages')} tin nhắn`);
  else warn('Chưa cấu hình Zalo OA');
  const lark = val('lark.appId', 'LARK_APP_ID'); if (lark) ok(`Lark: App ID ${lark}`);
  if (S['push.vapidPublic'] && dec(S['push.vapidPublic'])) ok('Thông báo đẩy (VAPID): giữ nguyên khoá – thiết bị đã đăng ký không phải đăng ký lại');
  const em = val('email.brevoApiKey', 'BREVO_API_KEY') || val('email.smtpHost', 'SMTP_HOST'); if (em) ok('Email Marketing: đã cấu hình dịch vụ gửi');
  ok(`Dữ liệu CRM: phiên bản dữ liệu #${n("SELECT CAST(v AS INTEGER) n FROM meta WHERE k='rev'")} · ${n('SELECT COUNT(*) n FROM kv_items WHERE deleted=0')} bản ghi theo dòng · ${n('SELECT COUNT(*) n FROM files')} tệp`);
  if (env.PUBLIC_URL) ok('PUBLIC_URL: ' + env.PUBLIC_URL + (env.PORT ? ' · cổng ' + env.PORT : ''));
  if (unreadable.length) warn(`${unreadable.length} khoá bí mật KHÔNG giải mã được (${unreadable.slice(0, 6).join(', ')}${unreadable.length > 6 ? '…' : ''}) – data/secret.key không khớp với CSDL. Chép đúng file secret.key của bản cũ.`);
  else if (encRows.length) ok(`${encRows.length} khoá bí mật giải mã được bằng data/secret.key`);
  d.close();
  return { bad: unreadable.length };
}

function ask(q) {
  if (YES) return Promise.resolve(true);
  if (!process.stdin.isTTY) die('Thêm --yes để chạy không hỏi (VD: npm run migrate -- /duong/dan --yes).');
  return new Promise(r => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q + ' (y/N) ', a => { rl.close(); r(/^(y|yes|c|co|có)$/i.test(a.trim())); }); });
}
function mergeEnv(oldFile, newFile, exampleFile) {
  const oldTxt = fs.readFileSync(oldFile, 'utf8'), oldEnv = readEnv(oldFile);
  const extra = { ...readEnv(exampleFile), ...readEnv(newFile) };
  const add = Object.entries(extra).filter(([k]) => !(k in oldEnv) && k !== 'DATA_DIR');
  return oldTxt.replace(/\s*$/, '\n') + (add.length ? `\n# --- Biến mới thêm khi chuyển lên V${versionOf(ROOT)} (${stamp()}) ---\n` + add.map(([k, v]) => `${k}=${v}`).join('\n') + '\n' : '');
}

async function main() {
  console.log(`Goku CRM ${versionOf(ROOT)} · chuyển dữ liệu & cấu hình từ bản cũ`);
  const newData = dataDirOf(ROOT), newEnv = path.join(ROOT, '.env');
  if (CHECK) { const r = report(newData, newEnv, `Cấu hình của bản hiện tại (${ROOT}):`); process.exit(r.bad ? 2 : 0); }

  let src = target ? path.resolve(target) : null;
  if (!src) {
    const list = candidates();
    if (!list.length) die('Không tìm thấy bản cài cũ nào có dữ liệu. Chỉ định thư mục: npm run migrate -- /www/wwwroot/<thu-muc-ban-cu>');
    console.log('\nTìm thấy bản cài cũ:');
    list.slice(0, 6).forEach((c, i) => console.log(`  ${i + 1}. ${c.dir}  (V${c.version} · ${c.users} tài khoản · ${c.zalo ? 'có Zalo OA' : 'chưa Zalo'} · sửa lần cuối ${new Date(c.mtime).toLocaleString('vi-VN')})`));
    src = list[0].dir;
    if (list.length > 1) console.log(`  → dùng bản mới sửa gần nhất: ${src} (muốn bản khác thì chỉ định đường dẫn)`);
  }
  if (fs.realpathSync(src) === ROOT) die('Thư mục bản cũ trùng thư mục bản mới. Nếu anh/chị giải nén ĐÈ lên thư mục cũ thì dữ liệu & cấu hình đã được giữ nguyên – không cần chạy lệnh này.');
  const oldData = fs.existsSync(path.join(src, DB_NAME)) ? src : dataDirOf(src);
  const oldEnv = path.join(src, '.env');
  if (!fs.existsSync(path.join(oldData, DB_NAME))) die('Không thấy CSDL ' + path.join(oldData, DB_NAME));
  const sharedData = path.resolve(oldData) === path.resolve(newData);

  report(oldData, oldEnv, `Bản cũ (${src}, V${versionOf(src)}):`);
  const cur = inspectDb(path.join(newData, DB_NAME));
  if (cur && cur.users && !sharedData && !FORCE) {
    console.log(`\nBản mới đã có CSDL riêng với ${cur.users} tài khoản (${path.join(newData, DB_NAME)}).`);
    if (!(await ask('Ghi đè bằng dữ liệu của bản cũ? (bản hiện có sẽ được sao lưu trước)'))) die('Đã huỷ. Không có gì thay đổi.');
  } else if (!(await ask(`\nChép dữ liệu & cấu hình từ ${src} sang ${ROOT}?`))) die('Đã huỷ. Không có gì thay đổi.');

  console.log('\nĐang chuyển…');
  fs.mkdirSync(path.join(newData, 'backups'), { recursive: true });
  const bk = path.join(newData, 'backups', 'truoc-chuyen-du-lieu-' + stamp()); fs.mkdirSync(bk, { recursive: true });
  // 1) .env – giữ giá trị cũ, thêm biến mới
  if (fs.existsSync(oldEnv)) {
    if (fs.existsSync(newEnv)) fs.copyFileSync(newEnv, path.join(bk, '.env'));
    const txt = fs.existsSync(newEnv) || fs.existsSync(path.join(ROOT, '.env.example')) ? mergeEnv(oldEnv, newEnv, path.join(ROOT, '.env.example')) : fs.readFileSync(oldEnv, 'utf8');
    // DATA_DIR tương đối của bản cũ → dữ liệu được chép vào data/ của bản mới, giữ nguyên dạng tương đối
    fs.writeFileSync(newEnv, txt, { mode: 0o600 });
    ok('.env: giữ nguyên toàn bộ giá trị của bản cũ (khoá API, PUBLIC_URL, PORT, Zalo, Lark…), chỉ thêm biến mới');
  } else warn('Bản cũ không có .env – cấu hình nằm trong CSDL (Cấu hình hệ thống trong CRM)');
  if (sharedData) { ok('Bản cũ & bản mới dùng chung thư mục dữ liệu ' + newData + ' – không cần chép CSDL'); }
  else {
    fs.mkdirSync(newData, { recursive: true });
    // 2) CSDL – sao lưu bản hiện có rồi chép bằng VACUUM INTO (nhất quán kể cả khi bản cũ đang chạy)
    const dst = path.join(newData, DB_NAME);
    for (const f of [DB_NAME, DB_NAME + '-wal', DB_NAME + '-shm', 'secret.key']) if (fs.existsSync(path.join(newData, f))) fs.renameSync(path.join(newData, f), path.join(bk, f));
    const s = new DatabaseSync(path.join(oldData, DB_NAME));
    s.exec(`VACUUM INTO '${dst.replace(/'/g, "''")}'`); s.close();
    ok(`CSDL: ${(fs.statSync(dst).size / 1048576).toFixed(1)} MB`);
    // 3) khoá giải mã cấu hình bí mật
    if (fs.existsSync(path.join(oldData, 'secret.key'))) { fs.copyFileSync(path.join(oldData, 'secret.key'), path.join(newData, 'secret.key')); fs.chmodSync(path.join(newData, 'secret.key'), 0o600); ok('data/secret.key (khoá giải mã API key, App Secret Zalo, Lark, VAPID)'); }
    else warn('Bản cũ không có data/secret.key – nếu bản cũ từng lưu khoá API trong CRM, các khoá đó cần nhập lại');
    // 4) tệp
    for (const d of ['uploads', 'avatars', 'chat-avatars', ...(WITH_BACKUPS ? ['backups'] : [])]) {
      const from = path.join(oldData, d); if (!fs.existsSync(from)) continue;
      fs.cpSync(from, path.join(newData, d), { recursive: true, force: true });
      ok(`data/${d}`);
    }
    for (const f of ['push-subs.json']) if (fs.existsSync(path.join(oldData, f))) fs.copyFileSync(path.join(oldData, f), path.join(newData, f));
    fs.mkdirSync(path.join(newData, 'logs'), { recursive: true });
  }
  const r = report(newData, newEnv, `Kiểm tra bản mới (${ROOT}):`);
  info(`Bản sao lưu những gì bản mới có trước đó: ${bk}`);
  console.log(`\n${r.bad ? '⚠ Đã chuyển nhưng còn khoá không giải mã được – xem cảnh báo ở trên.' : '✓ Xong. Toàn bộ dữ liệu & cấu hình đã sang bản mới.'}
Bước tiếp theo (dùng cùng cổng với bản cũ):
  pm2 stop goku-crm            # dừng bản cũ
  pm2 delete goku-crm
  cd ${ROOT} && pm2 start ecosystem.config.cjs && pm2 save
Nếu đường dẫn website trong aaPanel / Nginx trỏ vào thư mục cũ: đổi sang ${ROOT}/public hoặc giữ reverse proxy về cổng ${readEnv(newEnv).PORT || 3000}.`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) main().catch(e => die(e.message));
