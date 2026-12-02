-- Migration 0015: Hoàn thiện an toàn xuất bản, khóa chống chạy trùng Cron, lịch sử automation, cấu hình Google & Drive export

ALTER TABLE marketing_items ADD COLUMN error_code TEXT DEFAULT '';
ALTER TABLE marketing_items ADD COLUMN next_retry_at TEXT DEFAULT '';
ALTER TABLE marketing_items ADD COLUMN social_status TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS marketing_cron_locks(
  lock_key TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  acquired_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS marketing_cron_runs(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task TEXT NOT NULL,
  actor TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ok',
  week_key TEXT DEFAULT '',
  weekly_plan_action TEXT DEFAULT '',
  due_items_processed INTEGER DEFAULT 0,
  due_items_ok INTEGER DEFAULT 0,
  due_items_failed INTEGER DEFAULT 0,
  social_synced INTEGER DEFAULT 0,
  monthly_report TEXT DEFAULT '',
  error_message TEXT DEFAULT '',
  started_at TEXT NOT NULL,
  finished_at TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_mkt_cron_runs_id ON marketing_cron_runs(id DESC);

CREATE TABLE IF NOT EXISTS marketing_drive_exports(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  export_key TEXT UNIQUE NOT NULL,
  export_type TEXT NOT NULL,
  period_key TEXT NOT NULL,
  format TEXT NOT NULL,
  folder_id TEXT NOT NULL,
  drive_file_id TEXT DEFAULT '',
  drive_web_url TEXT DEFAULT '',
  file_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  error_message TEXT DEFAULT '',
  exported_by TEXT DEFAULT '',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_mkt_drive_period ON marketing_drive_exports(period_key, export_type);

CREATE TABLE IF NOT EXISTS marketing_config(
  k TEXT PRIMARY KEY,
  v TEXT DEFAULT '',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
