-- Migration 0014: Hệ thống AI Marketing T Flora & nâng cấp Thư viện hình ảnh (Media Library)

-- 1. Mở rộng bảng media: phân loại danh mục, tag, từ khóa, mục đích dùng, ưu tiên ảnh thật cửa hàng, chống trùng SHA-256
ALTER TABLE media ADD COLUMN category_id INTEGER DEFAULT NULL;
ALTER TABLE media ADD COLUMN tags TEXT DEFAULT '';
ALTER TABLE media ADD COLUMN keywords TEXT DEFAULT '';
ALTER TABLE media ADD COLUMN usage_type TEXT DEFAULT 'general';
ALTER TABLE media ADD COLUMN is_owner_photo INTEGER DEFAULT 1;
ALTER TABLE media ADD COLUMN sha256 TEXT DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_media_cat ON media(category_id);
CREATE INDEX IF NOT EXISTS idx_media_usage ON media(usage_type, is_owner_photo);
CREATE INDEX IF NOT EXISTS idx_media_sha ON media(sha256);

-- 2. Kế hoạch Marketing theo tuần / tháng (mỗi tuần 22 nội dung: 5 SP + 5 bài website + 5 bài kinh nghiệm + 7 bài Fanpage)
CREATE TABLE IF NOT EXISTS marketing_plans(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  plan_type TEXT NOT NULL DEFAULT 'weekly' CHECK(plan_type IN('weekly','monthly')),
  week_key TEXT DEFAULT '',
  month_key TEXT DEFAULT '',
  start_date TEXT DEFAULT '',
  end_date TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN('draft','pending_review','approved','scheduled','published','partial','failed')),
  approved_version INTEGER DEFAULT 0,
  approved_by TEXT DEFAULT '',
  approved_at TEXT DEFAULT '',
  summary TEXT DEFAULT '',
  ai_provider TEXT DEFAULT 'gemini',
  ai_model TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_mkt_plans_week ON marketing_plans(week_key) WHERE week_key != '';
CREATE INDEX IF NOT EXISTS idx_mkt_plans_month ON marketing_plans(month_key);

-- 3. Chi tiết từng nội dung trong kế hoạch Marketing + khóa idempotency & trạng thái duyệt theo từng phiên bản
CREATE TABLE IF NOT EXISTS marketing_items(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL REFERENCES marketing_plans(id) ON DELETE CASCADE,
  week_key TEXT DEFAULT '',
  item_order INTEGER DEFAULT 1,
  item_type TEXT NOT NULL CHECK(item_type IN('product','post','care_guide','fanpage')),
  title TEXT NOT NULL,
  slug TEXT DEFAULT '',
  category_id INTEGER DEFAULT NULL,
  post_category_id INTEGER DEFAULT NULL,
  proposed_price INTEGER DEFAULT 0,
  price_mode TEXT DEFAULT 'contact' CHECK(price_mode IN('fixed','contact')),
  price_approved INTEGER DEFAULT 0,
  specs_verified INTEGER DEFAULT 0,
  verified_notes TEXT DEFAULT '',
  primary_keyword TEXT DEFAULT '',
  secondary_keywords TEXT DEFAULT '',
  seo_title TEXT DEFAULT '',
  seo_desc TEXT DEFAULT '',
  image_url TEXT DEFAULT '',
  gallery_json TEXT DEFAULT '[]',
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN('draft','pending_review','approved','scheduled','published','failed')),
  revision_no INTEGER NOT NULL DEFAULT 1,
  approved_revision INTEGER NOT NULL DEFAULT 0,
  scheduled_at TEXT DEFAULT '',
  published_at TEXT DEFAULT '',
  target_table TEXT DEFAULT '',
  target_id INTEGER DEFAULT 0,
  external_post_id TEXT DEFAULT '',
  external_url TEXT DEFAULT '',
  social_provider TEXT DEFAULT '',
  error_message TEXT DEFAULT '',
  retry_count INTEGER DEFAULT 0,
  last_attempt_at TEXT DEFAULT '',
  idempotency_key TEXT UNIQUE NOT NULL,
  updated_by TEXT DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_mkt_items_plan ON marketing_items(plan_id, item_type, item_order);
CREATE INDEX IF NOT EXISTS idx_mkt_items_status ON marketing_items(status, scheduled_at);

-- 4. Lịch sử phiên bản đã duyệt (snapshot bất biến mỗi lần duyệt kế hoạch)
CREATE TABLE IF NOT EXISTS marketing_plan_revisions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL REFERENCES marketing_plans(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  approved_by TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  note TEXT DEFAULT '',
  items_snapshot_json TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_mkt_rev_plan_ver ON marketing_plan_revisions(plan_id, version);

-- 5. Nhật ký hoạt động & lỗi riêng cho phân hệ AI Marketing
CREATE TABLE IF NOT EXISTS marketing_logs(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER DEFAULT 0,
  item_id INTEGER DEFAULT 0,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ok',
  detail TEXT DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_mkt_logs_plan ON marketing_logs(plan_id, id DESC);

-- 6. Báo cáo tổng hợp Marketing cuối tháng (số liệu thực tế từ D1 và nguồn kết nối thật)
CREATE TABLE IF NOT EXISTS marketing_reports(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month_key TEXT UNIQUE NOT NULL,
  payload_json TEXT NOT NULL,
  ai_summary TEXT DEFAULT '',
  next_month_plan_json TEXT DEFAULT '{}',
  generated_by TEXT DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
