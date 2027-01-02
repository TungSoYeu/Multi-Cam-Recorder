import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export type DB = DatabaseSync;

/** Migration theo phiên bản (PRAGMA user_version). Chỉ thêm, không xóa dữ liệu cũ. */
const MIGRATIONS: ((db: DB) => void)[] = [
  // v1: lược đồ gốc
  (db) => db.exec(fs.readFileSync(path.join(import.meta.dirname, 'schema.sql'), 'utf8')),
  // v2: thông tin clip trong phiên upload, tiến độ upload của thiết bị
  (db) =>
    db.exec(`
      ALTER TABLE upload_sessions ADD COLUMN meta TEXT;
      ALTER TABLE upload_sessions ADD COLUMN updated_at INTEGER;
      ALTER TABLE device_states ADD COLUMN uploads_pending INTEGER;
      ALTER TABLE device_states ADD COLUMN upload_progress INTEGER;
      CREATE INDEX IF NOT EXISTS ix_upload_sessions_user ON upload_sessions (user_id, status);
      CREATE INDEX IF NOT EXISTS ix_videos_owner ON videos (owner_user_id);
      CREATE INDEX IF NOT EXISTS ix_videos_room ON videos (room_id);
    `),
  // v3: số byte đã upload của clip đang quay (upload ngay trong lúc quay)
  (db) => db.exec('ALTER TABLE device_states ADD COLUMN live_uploaded_bytes INTEGER;'),
  // v4: tên đăng nhập, ngày sinh, email không bắt buộc; độ trễ mạng của thiết bị.
  // SQLite không bỏ được NOT NULL bằng ALTER nên phải dựng lại bảng users (migrate() đã tắt khóa ngoại)
  (db) =>
    db.exec(`
      CREATE TABLE users_new (
        id                  TEXT PRIMARY KEY,
        first_name          TEXT NOT NULL,
        last_name           TEXT NOT NULL,
        username            TEXT UNIQUE,
        email               TEXT UNIQUE,
        phone               TEXT NOT NULL UNIQUE,
        birth_date          TEXT,
        password_hash       TEXT NOT NULL,
        role                TEXT NOT NULL CHECK (role IN ('controller', 'remote')),
        active              INTEGER NOT NULL DEFAULT 0,
        locked              INTEGER NOT NULL DEFAULT 0,
        storage_quota_bytes INTEGER NOT NULL DEFAULT 21474836480,
        created_at          INTEGER NOT NULL,
        updated_at          INTEGER NOT NULL
      );
      INSERT INTO users_new (id, first_name, last_name, email, phone, password_hash, role, active, locked,
          storage_quota_bytes, created_at, updated_at)
        SELECT id, first_name, last_name, email, phone, password_hash, role, active, locked,
          storage_quota_bytes, created_at, updated_at FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
      CREATE UNIQUE INDEX ux_users_single_controller ON users (role) WHERE role = 'controller';
      ALTER TABLE device_states ADD COLUMN latency_ms INTEGER;
    `),
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export function openDatabase(file: string): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db);
  return db;
}

function migrate(db: DB) {
  const { user_version: current } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (current >= MIGRATIONS.length) return;
  // Tắt khóa ngoại khi nâng cấp: nếu không, DROP TABLE users sẽ xóa dây chuyền mọi bảng con
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    for (let v = current; v < MIGRATIONS.length; v++) {
      tx(db, () => {
        MIGRATIONS[v](db);
        if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error(`Migration v${v + 1}: sai khóa ngoại`);
        db.exec(`PRAGMA user_version = ${v + 1}`);
      });
    }
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
}

/** Chạy fn trong một transaction (BEGIN IMMEDIATE để tránh tranh chấp ghi). */
export function tx<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
