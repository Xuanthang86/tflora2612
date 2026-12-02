CREATE TABLE product_images(id INTEGER PRIMARY KEY AUTOINCREMENT,product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,url TEXT NOT NULL,sort INTEGER DEFAULT 0);
CREATE INDEX idx_pi ON product_images(product_id,sort);
CREATE TABLE post_categories(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,slug TEXT UNIQUE NOT NULL,sort INTEGER DEFAULT 0,active INTEGER DEFAULT 1);
CREATE TABLE posts(id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,slug TEXT UNIQUE NOT NULL,category_id INTEGER,excerpt TEXT DEFAULT '',content TEXT DEFAULT '',image TEXT DEFAULT '',status TEXT DEFAULT 'draft' CHECK(status IN('draft','published')),seo_title TEXT DEFAULT '',seo_desc TEXT DEFAULT '',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX idx_posts ON posts(status,category_id);
CREATE TABLE banners(id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT,subtitle TEXT,image TEXT,link TEXT,btn TEXT,sort INTEGER DEFAULT 0,active INTEGER DEFAULT 1);
CREATE TABLE partners(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,logo TEXT,link TEXT,sort INTEGER DEFAULT 0,active INTEGER DEFAULT 1);
INSERT INTO post_categories(name,slug,sort) VALUES('Cách chọn hoa','cach-chon-hoa',1),('Kinh nghiệm','kinh-nghiem',2),('Tin tức','tin-tuc',3);
UPDATE settings SET v=REPLACE(REPLACE(v,'Giao hỏa tốc trong ngày','Giao hoả tốc'),'Giao hoả tốc trong ngày','Giao hoả tốc') WHERE k='perks';
