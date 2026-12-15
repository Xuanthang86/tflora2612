-- Migration 0015: Cứng hóa quy trình kiểm soát xác minh sản phẩm, khóa đồng thời cron, và theo dõi phân tích AI Marketing

-- 1. Phân biệt nguồn gốc thông tin, xác nhận từng nhóm thông số, xác nhận giá và khóa xử lý đồng thời
ALTER TABLE marketing_items ADD COLUMN provenance TEXT DEFAULT 'ai_suggested';
ALTER TABLE marketing_items ADD COLUMN spec_verification_json TEXT DEFAULT '{}';
ALTER TABLE marketing_items ADD COLUMN price_verified_by TEXT DEFAULT '';
ALTER TABLE marketing_items ADD COLUMN price_verified_at TEXT DEFAULT '';
ALTER TABLE marketing_items ADD COLUMN specs_verified_by TEXT DEFAULT '';
ALTER TABLE marketing_items ADD COLUMN specs_verified_at TEXT DEFAULT '';
ALTER TABLE marketing_items ADD COLUMN non_retryable INTEGER DEFAULT 0;
ALTER TABLE marketing_items ADD COLUMN processing_lock TEXT DEFAULT '';
ALTER TABLE marketing_items ADD COLUMN processing_at TEXT DEFAULT '';

-- Chỉ mục duy nhất cục bộ ngăn chặn xuất bản trùng lặp ngay cả khi chạy đồng thời
CREATE UNIQUE INDEX IF NOT EXISTS idx_mkt_items_target_uniq
  ON marketing_items(target_table, target_id)
  WHERE COALESCE(target_table, '') != '' AND target_id > 0;

CREATE UNIQUE INDEX IF NOT EXISTS idx_mkt_items_ext_post_uniq
  ON marketing_items(external_post_id)
  WHERE COALESCE(external_post_id, '') != '';

-- 2. Theo dõi thời điểm Gemini phân tích báo cáo tháng (đảm bảo tự động chỉ gọi 1 lần/tháng)
ALTER TABLE marketing_reports ADD COLUMN ai_generated_at TEXT DEFAULT '';

-- 3. Bảng khóa chống chạy trùng lặp cho Cron tự động hóa
CREATE TABLE IF NOT EXISTS marketing_locks(
  lock_key TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  acquired_at TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
