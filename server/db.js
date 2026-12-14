// Cơ sở dữ liệu SQLite tích hợp sẵn trong Node.js 22 (không cần cài thêm gói native).
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { config } from './config.js';

export const DB_FILE = path.join(config.dataDir, 'goku-crm.sqlite');
export const db = new DatabaseSync(DB_FILE);

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'sales',
  email TEXT DEFAULT '',
  gender TEXT DEFAULT 'Không xác định',
  password_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  must_change INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  ip TEXT, agent TEXT
);

CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  rev INTEGER NOT NULL,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS kv_rev ON kv(rev);

CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  user TEXT, key TEXT, action TEXT, item_id TEXT, summary TEXT
);

CREATE TABLE IF NOT EXISTS ai_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  month TEXT NOT NULL,
  user TEXT, kind TEXT, model TEXT,
  input_tokens INTEGER, output_tokens INTEGER, cost_usd REAL
);

CREATE TABLE IF NOT EXISTS integration_tokens (
  name TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS zalo_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  event TEXT, msg_id TEXT UNIQUE, payload TEXT
);
-- V4.6.2: chỉ mục cho truy vấn hạn mức AI theo tháng và dọn nhật ký
CREATE INDEX IF NOT EXISTS ai_usage_month ON ai_usage(month);
CREATE INDEX IF NOT EXISTS audit_at ON audit(at);
CREATE INDEX IF NOT EXISTS zalo_events_at ON zalo_events(at);
`);

// V3.7: phòng/nhóm, phạm vi dữ liệu riêng, chức danh, điện thoại của tài khoản; bảng cấu hình tích hợp do Admin nhập
{
  const cols = new Set(db.prepare('PRAGMA table_info(users)').all().map(c => c.name));
  for (const [c, def] of [['team', "TEXT DEFAULT ''"], ['scope', "TEXT DEFAULT ''"], ['title', "TEXT DEFAULT ''"], ['phone', "TEXT DEFAULT ''"], ['level', "TEXT DEFAULT ''"], ['prod_team', "TEXT DEFAULT ''"]]) {
    if (!cols.has(c)) db.exec(`ALTER TABLE users ADD COLUMN ${c} ${def}`);
  }
  const scols = new Set(db.prepare('PRAGMA table_info(sessions)').all().map(c => c.name));
  if (!scols.has('last_seen')) db.exec('ALTER TABLE sessions ADD COLUMN last_seen INTEGER');
  db.exec(`CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')))`);
}

// V4.7: lưu theo từng bản ghi. Khoá dạng danh sách có id (leads, deals, tasks…) không còn là 1 khối JSON
// trong `kv` (giới hạn 8 MB) mà mỗi bản ghi 1 dòng trong `kv_items`; dòng `kv` của khoá đó chỉ còn là
// dấu hiệu (items=1) giữ rev / người sửa. Bản ghi bị xoá giữ lại dạng "bia mộ" (deleted=1) để đồng bộ chênh lệch.
{
  const kcols = new Set(db.prepare('PRAGMA table_info(kv)').all().map(c => c.name));
  if (!kcols.has('items')) db.exec('ALTER TABLE kv ADD COLUMN items INTEGER NOT NULL DEFAULT 0');
  db.exec(`
CREATE TABLE IF NOT EXISTS kv_items (
  key TEXT NOT NULL,
  id TEXT NOT NULL,
  ord REAL NOT NULL,
  value TEXT NOT NULL,
  rev INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (key, id)
);
CREATE INDEX IF NOT EXISTS kv_items_ord ON kv_items(key, deleted, ord, id);
CREATE INDEX IF NOT EXISTS kv_items_rev ON kv_items(rev);
`);
}

export function meta(k, v) {
  if (v === undefined) return db.prepare('SELECT v FROM meta WHERE k=?').get(k)?.v;
  db.prepare('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, String(v));
  return v;
}

// V4.7: bộ nhớ đệm đọc (server/state.js) đăng ký ở đây để bị xoá khi giao dịch huỷ
const rollbackHooks = [];
export function onRollback(fn) { rollbackHooks.push(fn); }
export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); for (const h of rollbackHooks) { try { h(); } catch {} } throw e; }
}

export function audit(user, key, action, itemId = '', summary = '') {
  db.prepare('INSERT INTO audit(user,key,action,item_id,summary) VALUES(?,?,?,?,?)')
    .run(user || '', key || '', action || '', String(itemId ?? ''), String(summary || '').slice(0, 500));
}

export function getToken(name) {
  const r = db.prepare('SELECT data FROM integration_tokens WHERE name=?').get(name);
  return r ? JSON.parse(r.data) : null;
}
export function setToken(name, data) {
  db.prepare("INSERT INTO integration_tokens(name,data,updated_at) VALUES(?,?,datetime('now')) ON CONFLICT(name) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at")
    .run(name, JSON.stringify(data));
}
