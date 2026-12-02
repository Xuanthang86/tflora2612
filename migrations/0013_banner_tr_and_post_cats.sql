-- 1. Bảo đảm tồn tại nhóm danh mục bài viết "Bài viết mới" mà không trùng lặp hay làm mất bài viết hiện có
INSERT INTO post_categories(name, slug, sort, active)
SELECT 'Bài viết mới', 'bai-viet-moi', 2, 1
WHERE NOT EXISTS (
  SELECT 1 FROM post_categories WHERE slug = 'bai-viet-moi' OR LOWER(TRIM(name)) = 'bài viết mới'
);

-- 2. Gỡ bỏ tham số cắt tỷ lệ 5:4 tự động khỏi URL banner trên ImageKit (nếu có từ bản cũ)
UPDATE banners
SET image = REPLACE(REPLACE(image, '?tr=w-900,h-720,fo-auto,q-85', ''), '&tr=w-900,h-720,fo-auto,q-85', '')
WHERE image LIKE '%tr=w-900,h-720,fo-auto,q-85%';
