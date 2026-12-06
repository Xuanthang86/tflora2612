-- Migration 0023: Unify 8 product categories and enforce category pricing rules

-- 1. Rename 'hoa-tuoi' -> 'Hoa cưới & tình yêu' ('hoa-cuoi-tinh-yeu') if 'hoa-cuoi-tinh-yeu' does not already exist
UPDATE categories
SET name = 'Hoa cưới & tình yêu',
    slug = 'hoa-cuoi-tinh-yeu',
    visible = 1
WHERE slug = 'hoa-tuoi'
  AND NOT EXISTS (SELECT 1 FROM categories WHERE slug = 'hoa-cuoi-tinh-yeu');

-- If both 'hoa-tuoi' and 'hoa-cuoi-tinh-yeu' somehow exist, move products from 'hoa-tuoi' to 'hoa-cuoi-tinh-yeu'
UPDATE products
SET category_id = (SELECT id FROM categories WHERE slug = 'hoa-cuoi-tinh-yeu')
WHERE category_id = (SELECT id FROM categories WHERE slug = 'hoa-tuoi')
  AND EXISTS (SELECT 1 FROM categories WHERE slug = 'hoa-cuoi-tinh-yeu');

-- 2. Ensure all 8 unified categories exist
INSERT OR IGNORE INTO categories(name, slug, sort, visible) VALUES
('Hoa cưới & tình yêu', 'hoa-cuoi-tinh-yeu', 1, 1),
('Hoa sinh nhật', 'hoa-sinh-nhat', 2, 1),
('Hoa khai trương', 'hoa-khai-truong', 3, 1),
('Hoa tốt nghiệp', 'hoa-tot-nghiep', 4, 1),
('Hoa Lan', 'hoa-lan', 5, 1),
('Giỏ quà trái cây', 'gio-qua-trai-cay', 6, 1),
('Hoa viếng', 'hoa-vieng', 7, 1),
('Thiết kế theo yêu cầu', 'theo-yeu-cau', 8, 1);

-- 3. Migrate products from 'qua-tang-doanh-nghiep' cleanly into unified categories
UPDATE products
SET category_id = (SELECT id FROM categories WHERE slug = 'hoa-lan')
WHERE code = 'DN05'
  AND EXISTS (SELECT 1 FROM categories WHERE slug = 'hoa-lan');

UPDATE products
SET category_id = (SELECT id FROM categories WHERE slug = 'gio-qua-trai-cay')
WHERE code IN ('DN02', 'DN09')
  AND EXISTS (SELECT 1 FROM categories WHERE slug = 'gio-qua-trai-cay');

UPDATE products
SET category_id = (SELECT id FROM categories WHERE slug = 'hoa-khai-truong')
WHERE code IN ('DN04', 'DN08')
  AND EXISTS (SELECT 1 FROM categories WHERE slug = 'hoa-khai-truong');

UPDATE products
SET category_id = (SELECT id FROM categories WHERE slug = 'theo-yeu-cau')
WHERE category_id IN (
  SELECT id FROM categories
  WHERE slug NOT IN (
    'hoa-cuoi-tinh-yeu',
    'hoa-sinh-nhat',
    'hoa-khai-truong',
    'hoa-tot-nghiep',
    'hoa-lan',
    'gio-qua-trai-cay',
    'hoa-vieng',
    'theo-yeu-cau'
  )
)
AND EXISTS (SELECT 1 FROM categories WHERE slug = 'theo-yeu-cau');

-- Update auxiliary category references before deleting deprecated categories
UPDATE categories
SET parent_id = NULL
WHERE parent_id IN (
  SELECT id FROM categories
  WHERE slug NOT IN (
    'hoa-cuoi-tinh-yeu',
    'hoa-sinh-nhat',
    'hoa-khai-truong',
    'hoa-tot-nghiep',
    'hoa-lan',
    'gio-qua-trai-cay',
    'hoa-vieng',
    'theo-yeu-cau'
  )
);

UPDATE media
SET category_id = (SELECT id FROM categories WHERE slug = 'theo-yeu-cau')
WHERE category_id IN (
  SELECT id FROM categories
  WHERE slug NOT IN (
    'hoa-cuoi-tinh-yeu',
    'hoa-sinh-nhat',
    'hoa-khai-truong',
    'hoa-tot-nghiep',
    'hoa-lan',
    'gio-qua-trai-cay',
    'hoa-vieng',
    'theo-yeu-cau'
  )
);

UPDATE promotions
SET category_id = (SELECT id FROM categories WHERE slug = 'theo-yeu-cau')
WHERE category_id IN (
  SELECT id FROM categories
  WHERE slug NOT IN (
    'hoa-cuoi-tinh-yeu',
    'hoa-sinh-nhat',
    'hoa-khai-truong',
    'hoa-tot-nghiep',
    'hoa-lan',
    'gio-qua-trai-cay',
    'hoa-vieng',
    'theo-yeu-cau'
  )
);

UPDATE marketing_items
SET category_id = (SELECT id FROM categories WHERE slug = 'theo-yeu-cau')
WHERE category_id IN (
  SELECT id FROM categories
  WHERE slug NOT IN (
    'hoa-cuoi-tinh-yeu',
    'hoa-sinh-nhat',
    'hoa-khai-truong',
    'hoa-tot-nghiep',
    'hoa-lan',
    'gio-qua-trai-cay',
    'hoa-vieng',
    'theo-yeu-cau'
  )
);

-- Remove deprecated categories so only the 8 unified categories remain
DELETE FROM categories
WHERE slug NOT IN (
  'hoa-cuoi-tinh-yeu',
  'hoa-sinh-nhat',
  'hoa-khai-truong',
  'hoa-tot-nghiep',
  'hoa-lan',
  'gio-qua-trai-cay',
  'hoa-vieng',
  'theo-yeu-cau'
);

-- 4. Standardize unified category names, visibility, and sort order
UPDATE categories SET name = 'Hoa cưới & tình yêu', sort = 1, visible = 1 WHERE slug = 'hoa-cuoi-tinh-yeu';
UPDATE categories SET name = 'Hoa sinh nhật', sort = 2, visible = 1 WHERE slug = 'hoa-sinh-nhat';
UPDATE categories SET name = 'Hoa khai trương', sort = 3, visible = 1 WHERE slug = 'hoa-khai-truong';
UPDATE categories SET name = 'Hoa tốt nghiệp', sort = 4, visible = 1 WHERE slug = 'hoa-tot-nghiep';
UPDATE categories SET name = 'Hoa Lan', sort = 5, visible = 1 WHERE slug = 'hoa-lan';
UPDATE categories SET name = 'Giỏ quà trái cây', sort = 6, visible = 1 WHERE slug = 'gio-qua-trai-cay';
UPDATE categories SET name = 'Hoa viếng', sort = 7, visible = 1 WHERE slug = 'hoa-vieng';
UPDATE categories SET name = 'Thiết kế theo yêu cầu', sort = 8, visible = 1 WHERE slug = 'theo-yeu-cau';

-- 5. Pricing rule: all non-Hoa Lan products must have fixed prices (>0); all Hoa Lan products must be 'contact'
UPDATE products SET price_mode = 'fixed', price = 750000 WHERE code = 'HT10' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 1150000 WHERE code = 'TC10' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 1350000 WHERE code = 'KT01' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 2200000 WHERE code = 'KT06' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 1750000 WHERE code = 'KT09' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 690000 WHERE code = 'SN09' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 1250000 WHERE code = 'TN09' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 1150000 WHERE code = 'HV01' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 1450000 WHERE code = 'HV02' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 1950000 WHERE code = 'HV03' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 1380000 WHERE code = 'HV08' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 1280000 WHERE code = 'DN01' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 1190000 WHERE code = 'DN03' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 950000 WHERE code = 'DN06' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 890000 WHERE code = 'DN07' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 850000 WHERE code = 'TY01' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 720000 WHERE code = 'TY02' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 1320000 WHERE code = 'TY03' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 980000 WHERE code = 'TY04' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 650000 WHERE code = 'TY06' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 1450000 WHERE code = 'TY07' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 1390000 WHERE code = 'TY08' AND (price_mode != 'fixed' OR price <= 0);
UPDATE products SET price_mode = 'fixed', price = 1550000 WHERE code = 'TY09' AND (price_mode != 'fixed' OR price <= 0);

UPDATE products
SET price_mode = 'fixed',
    price = CASE WHEN price > 0 THEN price ELSE 680000 END
WHERE category_id != (SELECT id FROM categories WHERE slug = 'hoa-lan')
  AND (price_mode != 'fixed' OR price <= 0);

UPDATE products
SET price_mode = 'contact',
    price = 0,
    sale_price = 0
WHERE category_id = (SELECT id FROM categories WHERE slug = 'hoa-lan');
