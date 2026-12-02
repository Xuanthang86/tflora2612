ALTER TABLE posts ADD COLUMN published_at TEXT DEFAULT '';
UPDATE posts SET published_at = COALESCE(NULLIF(published_at,''), created_at) WHERE published_at = '';

ALTER TABLE consultations ADD COLUMN deliver_time TEXT DEFAULT '';

UPDATE post_categories SET name = 'Kinh nghiệm chọn hoa' WHERE slug = 'cach-chon-hoa';
UPDATE posts SET category_id = (SELECT id FROM post_categories WHERE slug = 'cach-chon-hoa')
 WHERE category_id = (SELECT id FROM post_categories WHERE slug = 'kinh-nghiem');
UPDATE post_categories SET active = 0 WHERE slug = 'kinh-nghiem';
