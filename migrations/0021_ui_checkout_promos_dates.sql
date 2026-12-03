-- 1. Cập nhật khẩu hiệu chuẩn "chọn kỹ từng sản phẩm"
UPDATE settings
SET v = 'Hoa tươi và giỏ quà trái cây, chọn kỹ từng sản phẩm'
WHERE k = 'tagline'
  AND (v = 'Hoa tươi và giỏ quà trái cây, chọn kỹ từng nhành' OR TRIM(COALESCE(v, '')) = '');

INSERT OR IGNORE INTO settings(k, v)
VALUES ('tagline', 'Hoa tươi và giỏ quà trái cây, chọn kỹ từng sản phẩm');

-- 2. Cấu hình tài khoản ngân hàng VietQR (không ghi đè nếu đã thiết lập)
INSERT OR IGNORE INTO settings(k, v) VALUES ('bank_code', '');
INSERT OR IGNORE INTO settings(k, v) VALUES ('bank_account', '');
INSERT OR IGNORE INTO settings(k, v) VALUES ('bank_owner', '');

-- 3. Bổ sung trạng thái thanh toán cho đơn hàng (hỗ trợ xác nhận chuyển khoản VietQR)
ALTER TABLE orders ADD COLUMN payment_status TEXT DEFAULT 'unpaid';
ALTER TABLE orders ADD COLUMN paid_at TEXT DEFAULT '';
ALTER TABLE orders ADD COLUMN payment_ref TEXT DEFAULT '';

UPDATE orders
SET payment_status = 'paid'
WHERE status = 'done' AND COALESCE(payment_status, 'unpaid') = 'unpaid';

-- 4. Cố định ngày đăng các bài viết mẫu để không bị lấy theo ngày chạy migration
UPDATE posts SET published_at = '2026-11-10 09:00' WHERE id = 1 AND (published_at = '' OR published_at = created_at OR published_at LIKE '2026-12-%');
UPDATE posts SET published_at = '2026-11-12 10:30' WHERE id = 2 AND (published_at = '' OR published_at = created_at OR published_at LIKE '2026-12-%');
UPDATE posts SET published_at = '2026-11-14 08:45' WHERE id = 3 AND (published_at = '' OR published_at = created_at OR published_at LIKE '2026-12-%');
UPDATE posts SET published_at = '2026-11-16 14:15' WHERE id = 4 AND (published_at = '' OR published_at = created_at OR published_at LIKE '2026-12-%');
UPDATE posts SET published_at = '2026-11-18 09:20' WHERE id = 5 AND (published_at = '' OR published_at = created_at OR published_at LIKE '2026-12-%');
UPDATE posts SET published_at = '2026-11-20 08:30' WHERE id = 6 AND (published_at = '' OR published_at = created_at OR published_at LIKE '2026-12-%');
UPDATE posts SET published_at = '2026-11-21 15:00' WHERE id = 7 AND (published_at = '' OR published_at = created_at OR published_at LIKE '2026-12-%');
UPDATE posts SET published_at = '2026-11-23 09:10' WHERE id = 8 AND (published_at = '' OR published_at = created_at OR published_at LIKE '2026-12-%');
UPDATE posts SET published_at = '2026-11-25 10:00' WHERE id = 9 AND (published_at = '' OR published_at = created_at OR published_at LIKE '2026-12-%');
UPDATE posts SET published_at = '2026-11-26 14:30' WHERE id = 10 AND (published_at = '' OR published_at = created_at OR published_at LIKE '2026-12-%');
UPDATE posts SET published_at = '2026-11-28 09:45' WHERE id = 11 AND (published_at = '' OR published_at = created_at OR published_at LIKE '2026-12-%');
