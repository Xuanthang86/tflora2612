CREATE TABLE users(id INTEGER PRIMARY KEY AUTOINCREMENT,email TEXT UNIQUE NOT NULL,pw_hash TEXT NOT NULL,salt TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN('super_admin','admin','orders','content')),created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
CREATE TABLE rate(k TEXT NOT NULL,t INTEGER NOT NULL);CREATE INDEX idx_rate ON rate(k,t);
CREATE TABLE categories(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,slug TEXT UNIQUE NOT NULL,sort INTEGER DEFAULT 0,visible INTEGER DEFAULT 1);
CREATE TABLE products(id INTEGER PRIMARY KEY AUTOINCREMENT,code TEXT UNIQUE NOT NULL,slug TEXT UNIQUE NOT NULL,name TEXT NOT NULL,category_id INTEGER REFERENCES categories(id),image TEXT DEFAULT '',short_desc TEXT DEFAULT '',description TEXT DEFAULT '',
 price_mode TEXT NOT NULL DEFAULT 'contact' CHECK(price_mode IN('fixed','contact')),price INTEGER DEFAULT 0,sale_price INTEGER DEFAULT 0,visible INTEGER DEFAULT 1,featured INTEGER DEFAULT 0,is_new INTEGER DEFAULT 0,stock TEXT DEFAULT 'in_stock' CHECK(stock IN('in_stock','preorder')),
 created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX idx_p_cat ON products(category_id,visible);
CREATE TABLE customers(id INTEGER PRIMARY KEY AUTOINCREMENT,phone TEXT UNIQUE NOT NULL,name TEXT,email TEXT,address TEXT,note TEXT DEFAULT '',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE orders(code TEXT PRIMARY KEY,buyer_name TEXT,buyer_phone TEXT NOT NULL,buyer_email TEXT,rcv_name TEXT,rcv_phone TEXT,rcv_address TEXT,deliver_date TEXT,deliver_time TEXT,card_msg TEXT,anonymous INTEGER DEFAULT 0,note TEXT,
 payment TEXT,subtotal INTEGER,ship_fee INTEGER DEFAULT 0,total INTEGER,status TEXT DEFAULT 'pending',admin_note TEXT DEFAULT '',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX idx_o_phone ON orders(buyer_phone);
CREATE TABLE order_items(id INTEGER PRIMARY KEY AUTOINCREMENT,order_code TEXT NOT NULL REFERENCES orders(code),product_id INTEGER,name TEXT,unit_price INTEGER,qty INTEGER);
CREATE TABLE order_status_history(id INTEGER PRIMARY KEY AUTOINCREMENT,order_code TEXT NOT NULL,status TEXT,by_user TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE consultations(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT,phone TEXT NOT NULL,product TEXT,budget TEXT,occasion TEXT,need_date TEXT,message TEXT,status TEXT DEFAULT 'new',admin_note TEXT DEFAULT '',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE settings(k TEXT PRIMARY KEY,v TEXT);
CREATE TABLE activity_logs(id INTEGER PRIMARY KEY AUTOINCREMENT,user_email TEXT,action TEXT,detail TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
INSERT INTO categories(name,slug,sort) VALUES('Hoa tươi','hoa-tuoi',1),('Giỏ quà trái cây','gio-qua-trai-cay',2),('Hoa khai trương','hoa-khai-truong',3),('Hoa sinh nhật','hoa-sinh-nhat',4),('Quà tặng doanh nghiệp','qua-tang-doanh-nghiep',5),('Thiết kế theo yêu cầu','theo-yeu-cau',6);
INSERT INTO settings(k,v) VALUES('brand','T Flora'),('tagline','Hoa tươi và giỏ quà trái cây, chọn kỹ từng nhành'),('phone',''),('zalo',''),('facebook',''),('email',''),('address',''),('hours',''),('bank',''),('ship_fee','0'),('payments','cod,bank');
