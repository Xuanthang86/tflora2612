-- Migration 0028: Chuẩn hóa các mục Marketing nháp còn tiêu đề mẫu hoặc gắn #số thứ tự

UPDATE marketing_items
SET
  title = CASE ((COALESCE(item_order, 1) - 1) % 5)
    WHEN 0 THEN 'Bó hoa hồng Juliet nắng sớm'
    WHEN 1 THEN 'Kệ hoa chúc mừng Khai Hồng Phát'
    WHEN 2 THEN 'Giỏ trái cây nhập khẩu An Khang'
    WHEN 3 THEN 'Bình hoa mẫu đơn và cát tường thanh nhã'
    ELSE 'Lẵng hoa hướng dương Rạng Rỡ Ngày Mới'
  END,
  slug = CASE ((COALESCE(item_order, 1) - 1) % 5)
    WHEN 0 THEN 'bo-hoa-hong-juliet-nang-som-' || id
    WHEN 1 THEN 'ke-hoa-chuc-mung-khai-hong-phat-' || id
    WHEN 2 THEN 'gio-trai-cay-nhap-khau-an-khang-' || id
    WHEN 3 THEN 'binh-hoa-mau-don-va-cat-tuong-thanh-nha-' || id
    ELSE 'lang-hoa-huong-duong-rang-ro-ngay-moi-' || id
  END,
  seo_title = CASE ((COALESCE(item_order, 1) - 1) % 5)
    WHEN 0 THEN 'Bó hoa hồng Juliet nắng sớm – T Flora'
    WHEN 1 THEN 'Kệ hoa chúc mừng Khai Hồng Phát – T Flora'
    WHEN 2 THEN 'Giỏ trái cây nhập khẩu An Khang – T Flora'
    WHEN 3 THEN 'Bình hoa mẫu đơn và cát tường thanh nhã – T Flora'
    ELSE 'Lẵng hoa hướng dương Rạng Rỡ Ngày Mới – T Flora'
  END,
  updated_at = CURRENT_TIMESTAMP
WHERE item_type = 'product'
  AND status IN ('draft', 'pending_review')
  AND COALESCE(approved_revision, 0) = 0
  AND COALESCE(target_id, 0) = 0
  AND (
    title LIKE 'Mẫu sản phẩm%'
    OR title LIKE 'Sản phẩm mẫu%'
    OR title LIKE 'Mục Marketing%'
    OR (title LIKE 'Gợi ý quà tặng & hoa tươi T Flora%' AND title LIKE '%#%')
    OR title GLOB '* #[0-9]*'
  );

UPDATE marketing_items
SET
  title = CASE ((COALESCE(item_order, 1) - 1) % 5)
    WHEN 0 THEN 'Cách chọn hoa tươi chúc mừng khai trương hợp phong thủy và không gian'
    WHEN 1 THEN 'Bí quyết chọn giỏ trái cây nhập khẩu biếu tặng trang trọng và thiết thực'
    WHEN 2 THEN 'Gợi ý chọn bó hoa sinh nhật theo tính cách và độ tuổi người nhận'
    WHEN 3 THEN 'Chụp ảnh duyệt mẫu trước khi giao – cam kết giữ trọn niềm tin khi đặt hoa online'
    ELSE 'Xu hướng hoa quà tặng tối giản tôn vinh vẻ đẹp tự nhiên của từng nhành hoa'
  END,
  seo_title = title,
  updated_at = CURRENT_TIMESTAMP
WHERE item_type = 'post'
  AND status IN ('draft', 'pending_review')
  AND COALESCE(approved_revision, 0) = 0
  AND COALESCE(target_id, 0) = 0
  AND (
    title LIKE 'Bài viết mẫu%'
    OR title LIKE 'Bài mẫu%'
    OR title LIKE 'Mục Marketing%'
    OR title GLOB '* #[0-9]*'
  );

UPDATE marketing_items
SET
  title = CASE ((COALESCE(item_order, 1) - 1) % 5)
    WHEN 0 THEN 'Cách cắt gốc và thay nước đúng chuẩn giúp hoa cắm bình tươi lâu gấp đôi'
    WHEN 1 THEN 'Mẹo bảo quản giỏ trái cây nhập khẩu giữ trọn độ giòn ngọt và vitamin'
    WHEN 2 THEN 'Hướng dẫn tưới nước và đặt chậu lan hồ điệp trưng bày bền đẹp hàng tháng'
    WHEN 3 THEN 'Cách cấp nước nhanh cho hoa cẩm tú cầu và tulip bị rũ đầu nhẹ sau khi giao'
    ELSE 'Cách giữ lẵng hoa xốp luôn đủ ẩm mà không làm tràn nước ra bàn trưng bày'
  END,
  seo_title = title,
  updated_at = CURRENT_TIMESTAMP
WHERE item_type = 'care_guide'
  AND status IN ('draft', 'pending_review')
  AND COALESCE(approved_revision, 0) = 0
  AND COALESCE(target_id, 0) = 0
  AND (
    title LIKE 'Bài viết mẫu%'
    OR title LIKE 'Bài mẫu%'
    OR title LIKE 'Mục Marketing%'
    OR title GLOB '* #[0-9]*'
  );

UPDATE marketing_items
SET
  title = CASE ((COALESCE(item_order, 1) - 1) % 7)
    WHEN 0 THEN 'Bộ sưu tập hoa hồng Juliet & hoa tươi đầu tuần tại T Flora'
    WHEN 1 THEN 'Góc nhỏ chọn từng nhành hoa tươi mỗi 6 giờ sáng tại T Flora'
    WHEN 2 THEN '3 thói quen 30 giây mỗi sáng giúp bình hoa tươi bền suốt tuần'
    WHEN 3 THEN 'Nếu tuần này được nhận một bó hoa bất ngờ, bạn chọn tông màu nào?'
    WHEN 4 THEN 'Giỏ trái cây nhập khẩu kết hợp hoa tươi – món quà sức khỏe trang trọng'
    WHEN 5 THEN 'Cách tưới lan hồ điệp trưng phòng khách nở hoa bền đẹp cả tháng'
    ELSE 'Cuối tuần gửi lời cảm ơn lặng lẽ cùng T Flora qua chế độ ẩn danh'
  END,
  updated_at = CURRENT_TIMESTAMP
WHERE item_type = 'fanpage'
  AND status IN ('draft', 'pending_review')
  AND COALESCE(approved_revision, 0) = 0
  AND COALESCE(target_id, 0) = 0
  AND (
    title LIKE 'Bài Fanpage%'
    OR title LIKE 'Bài mẫu%'
    OR title LIKE 'Mục Marketing%'
    OR title GLOB '* #[0-9]*'
  );
