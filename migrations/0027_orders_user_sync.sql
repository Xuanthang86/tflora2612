ALTER TABLE orders ADD COLUMN user_id INTEGER DEFAULT NULL;
CREATE INDEX IF NOT EXISTS idx_o_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_o_email ON orders(buyer_email);
CREATE TABLE IF NOT EXISTS account_saved_orders (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_code TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, order_code)
);
