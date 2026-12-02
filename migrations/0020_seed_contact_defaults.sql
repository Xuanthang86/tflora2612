-- Bổ sung giá trị mặc định cho Hotline và Email nếu đang để trống để Footer luôn hiển thị đầy đủ
UPDATE settings SET v = '0357377164'
WHERE k = 'phone' AND TRIM(COALESCE(v, '')) = '';

INSERT OR IGNORE INTO settings(k, v) VALUES ('phone', '0357377164');

UPDATE settings SET v = 'tflora2612@gmail.com'
WHERE k = 'email' AND TRIM(COALESCE(v, '')) = '';

INSERT OR IGNORE INTO settings(k, v) VALUES ('email', 'tflora2612@gmail.com');
