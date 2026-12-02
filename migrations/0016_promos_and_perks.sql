-- 1. Hỗ trợ khuyến mãi giảm theo số tiền cố định (VNĐ) bên cạnh giảm theo %
ALTER TABLE promotions ADD COLUMN discount_type TEXT NOT NULL DEFAULT 'percent';
ALTER TABLE promotions ADD COLUMN discount_amount INTEGER NOT NULL DEFAULT 0;

-- 2. Bỏ nội dung "hoặc dưới 7km" / "hoặc bán kính dưới 7km" trong ưu đãi phí giao hàng
UPDATE settings
SET v = TRIM(
  REPLACE(
    REPLACE(
      REPLACE(v, ' hoặc bán kính dưới 7km', ''),
      ' hoặc dưới 7km', ''
    ),
    'bán kính dưới 7km', ''
  )
)
WHERE k = 'perks';

-- 3. Làm sạch câu chữ tương ứng ở bài viết chính sách mẫu (nếu chưa chỉnh sửa)
UPDATE posts
SET excerpt = REPLACE(REPLACE(excerpt, ' hoặc bán kính dưới 7km', ''), ' hoặc dưới 7km', ''),
    content = REPLACE(REPLACE(content, ' hoặc bán kính dưới 7km', ''), ' hoặc dưới 7km', ''),
    seo_desc = REPLACE(REPLACE(seo_desc, ' hoặc bán kính dưới 7km', ''), ' hoặc dưới 7km', '')
WHERE excerpt LIKE '%7km%' OR content LIKE '%7km%' OR seo_desc LIKE '%7km%';
