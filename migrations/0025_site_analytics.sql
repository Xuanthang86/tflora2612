-- Site traffic, search, funnel & performance analytics events (privacy-safe, aggregated in Admin)
CREATE TABLE IF NOT EXISTS analytics_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '/',
  route_group TEXT NOT NULL DEFAULT 'home',
  target_id INTEGER,
  target_slug TEXT NOT NULL DEFAULT '',
  target_label TEXT NOT NULL DEFAULT '',
  search_results INTEGER,
  referrer_host TEXT NOT NULL DEFAULT '',
  source_channel TEXT NOT NULL DEFAULT 'Direct',
  device_type TEXT NOT NULL DEFAULT 'desktop',
  load_ms INTEGER,
  ttfb_ms INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now','+7 hours'))
);

CREATE INDEX IF NOT EXISTS idx_ae_created_type ON analytics_events(created_at, event_type);
CREATE INDEX IF NOT EXISTS idx_ae_type_path ON analytics_events(event_type, path);
CREATE INDEX IF NOT EXISTS idx_ae_session ON analytics_events(session_id);
CREATE INDEX IF NOT EXISTS idx_ae_visitor ON analytics_events(visitor_id);
