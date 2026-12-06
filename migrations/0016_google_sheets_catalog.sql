-- Migration 0016: Google Sheets catalog source for AI Marketing
CREATE TABLE IF NOT EXISTS marketing_sheet_products(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_key TEXT NOT NULL UNIQUE,
  source_spreadsheet_id TEXT NOT NULL DEFAULT '',
  source_tab TEXT NOT NULL DEFAULT '',
  source_row INTEGER NOT NULL DEFAULT 0,
  product_code TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  category_name TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL DEFAULT 0,
  price_text TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  gallery_json TEXT NOT NULL DEFAULT '[]',
  product_json TEXT NOT NULL DEFAULT '{}',
  content_hash TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN('active','inactive','error')),
  synced_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mkt_sheet_status ON marketing_sheet_products(status,source_tab);
CREATE INDEX IF NOT EXISTS idx_mkt_sheet_code ON marketing_sheet_products(product_code);
