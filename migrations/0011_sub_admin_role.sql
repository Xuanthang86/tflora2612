-- Bổ sung vai trò Phó quản trị (sub_admin) vào bảng users (tạo lại an toàn giữ nguyên dữ liệu & phiên)
CREATE TABLE users_new(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  pw_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN('super_admin','sub_admin','admin','content_manager','product_manager','editor','orders','content')),
  name TEXT DEFAULT '',
  locked INTEGER DEFAULT 0,
  permissions TEXT DEFAULT '',
  last_login_at TEXT DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO users_new(id,email,pw_hash,salt,role,name,locked,permissions,last_login_at,created_at)
SELECT id,email,pw_hash,salt,role,COALESCE(name,''),COALESCE(locked,0),COALESCE(permissions,''),COALESCE(last_login_at,''),created_at FROM users;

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
