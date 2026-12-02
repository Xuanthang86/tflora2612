-- 1. Mở rộng bảng users cho RBAC đầy đủ (tạo lại an toàn không mất dữ liệu & không lỗi FK)
CREATE TABLE users_new(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  pw_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN('super_admin','admin','content_manager','product_manager','editor','orders','content')),
  name TEXT DEFAULT '',
  locked INTEGER DEFAULT 0,
  permissions TEXT DEFAULT '',
  last_login_at TEXT DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO users_new(id,email,pw_hash,salt,role,name,created_at)
SELECT id,email,pw_hash,salt,role,COALESCE(name,''),created_at FROM users;

CREATE TABLE sessions_bak(token_hash TEXT,user_id INTEGER,expires INTEGER);
INSERT INTO sessions_bak(token_hash,user_id,expires) SELECT token_hash,user_id,expires FROM sessions;
DROP TABLE sessions;
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;
CREATE TABLE sessions(
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
INSERT INTO sessions(token_hash,user_id,expires)
SELECT token_hash,user_id,expires FROM sessions_bak WHERE user_id IN (SELECT id FROM users);
DROP TABLE sessions_bak;

-- 2. Mở rộng bảng products (trạng thái kinh doanh, tồn kho, SEO, thuộc tính hoa/giỏ quà, xóa mềm)
ALTER TABLE products ADD COLUMN status TEXT DEFAULT 'selling';
ALTER TABLE products ADD COLUMN stock_qty INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN seo_title TEXT DEFAULT '';
ALTER TABLE products ADD COLUMN seo_desc TEXT DEFAULT '';
ALTER TABLE products ADD COLUMN specs TEXT DEFAULT '';
ALTER TABLE products ADD COLUMN deleted_at TEXT DEFAULT '';

-- 3. Mở rộng bảng categories (danh mục cha-con, mô tả, ảnh, SEO)
ALTER TABLE categories ADD COLUMN parent_id INTEGER DEFAULT NULL;
ALTER TABLE categories ADD COLUMN description TEXT DEFAULT '';
ALTER TABLE categories ADD COLUMN image TEXT DEFAULT '';
ALTER TABLE categories ADD COLUMN seo_title TEXT DEFAULT '';
ALTER TABLE categories ADD COLUMN seo_desc TEXT DEFAULT '';

-- 4. Mở rộng bảng product_images & tạo bảng media quản lý tập trung hình ảnh
ALTER TABLE product_images ADD COLUMN alt TEXT DEFAULT '';
ALTER TABLE product_images ADD COLUMN caption TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS media(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  url TEXT NOT NULL,
  filename TEXT DEFAULT '',
  mime TEXT DEFAULT '',
  size INTEGER DEFAULT 0,
  alt TEXT DEFAULT '',
  caption TEXT DEFAULT '',
  storage TEXT DEFAULT 'inline',
  external_id TEXT DEFAULT '',
  uploaded_by TEXT DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_media_created ON media(id DESC);

-- 5. Mở rộng bảng posts (tags, ảnh minh họa, xóa mềm)
ALTER TABLE posts ADD COLUMN tags TEXT DEFAULT '';
ALTER TABLE posts ADD COLUMN images TEXT DEFAULT '';
ALTER TABLE posts ADD COLUMN deleted_at TEXT DEFAULT '';

-- 6. Bảng AI Integration API Tokens (chỉ lưu hash SHA-256)
CREATE TABLE IF NOT EXISTS ai_tokens(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  token_hash TEXT UNIQUE NOT NULL,
  scopes TEXT NOT NULL,
  active INTEGER DEFAULT 1,
  expires_at INTEGER DEFAULT 0,
  rate_limit_per_min INTEGER DEFAULT 60,
  last_used_at TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 7. Nhật ký API & tích hợp AI
CREATE TABLE IF NOT EXISTS api_logs(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_type TEXT NOT NULL,
  actor_label TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  action TEXT DEFAULT '',
  status_code INTEGER DEFAULT 200,
  ip TEXT DEFAULT '',
  detail TEXT DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_api_logs_created ON api_logs(id DESC);
