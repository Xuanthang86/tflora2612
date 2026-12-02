ALTER TABLE users ADD COLUMN name TEXT DEFAULT '';
CREATE TABLE promotions(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,percent INTEGER NOT NULL,category_id INTEGER,starts TEXT DEFAULT '',ends TEXT DEFAULT '',active INTEGER DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
INSERT INTO settings(k,v) VALUES('perks','Miễn phí giao hàng đơn từ 900.000đ hoặc dưới 7km|Giao hỏa tốc trong ngày|Tư vấn theo ngân sách|Hỗ trợ thiệp chúc mừng');
