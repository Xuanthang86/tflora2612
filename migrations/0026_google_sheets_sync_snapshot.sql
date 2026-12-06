-- Migration 0026: Snapshot Google Sheets synchronization to reduce API quota usage and deduplicate products
CREATE TABLE IF NOT EXISTS marketing_sheet_sync_state (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  session_id TEXT NOT NULL,
  spreadsheet_id TEXT NOT NULL,
  spreadsheet_title TEXT NOT NULL DEFAULT '',
  total_products INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  duplicate_details_json TEXT NOT NULL DEFAULT '[]',
  started_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS marketing_sheet_sync_rows (
  session_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  source_key TEXT NOT NULL,
  product_json TEXT NOT NULL,
  PRIMARY KEY(session_id, ordinal),
  UNIQUE(session_id, source_key)
);

CREATE INDEX IF NOT EXISTS idx_mkt_sheet_sync_session
  ON marketing_sheet_sync_rows(session_id, ordinal);
