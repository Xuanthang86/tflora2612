UPDATE categories SET sort = 9 WHERE slug = 'theo-yeu-cau';

INSERT OR IGNORE INTO categories(name, slug, sort, visible) VALUES
('Hoa tốt nghiệp', 'hoa-tot-nghiep', 6, 1),
('Hoa viếng', 'hoa-vieng', 7, 1),
('Hoa Lan', 'hoa-lan', 8, 1);

INSERT OR IGNORE INTO products(code, slug, name, category_id, image, short_desc, description, price_mode, price, sale_price, visible, featured, is_new, stock)
SELECT 'TN01', 'bo-hoa-huong-duong-tot-nghiep', 'Bó hoa Hướng Dương Tốt Nghiệp', id, '/assets/images/graduation_bouquet_1796181826471.jpg',
'Hướng dương rạng rỡ phối cúc họa mi trắng và lá bạc, tặng kèm thiệp chúc mừng lễ tốt nghiệp.',
'Bó hoa hướng dương tuyển chọn bông to, phối cúc họa mi và lá bạc eucalyptus gói giấy kem thắt nơ xanh thanh lịch, phù hợp chúc mừng tân cử nhân.',
'fixed', 420000, 0, 1, 1, 1, 'in_stock'
FROM categories WHERE slug = 'hoa-tot-nghiep';

INSERT OR IGNORE INTO products(code, slug, name, category_id, image, short_desc, description, price_mode, price, sale_price, visible, featured, is_new, stock)
SELECT 'HV01', 'ke-hoa-vieng-thanh-kinh', 'Kệ hoa Viếng Thành Kính Trang Trọng', id, '/assets/images/condolence_wreath_1796181827339.jpg',
'Hoa cúc trắng, ly trắng và hồng trắng thiết kế trang nghiêm, giao đúng giờ và hỗ trợ băng rôn chia buồn.',
'Kệ hoa viếng sử dụng hoàn toàn hoa tươi tông trắng thanh khiết, giao tận nơi trang trọng và gửi hình ảnh duyệt trước khi giao.',
'contact', 0, 0, 1, 0, 1, 'in_stock'
FROM categories WHERE slug = 'hoa-vieng';

INSERT OR IGNORE INTO products(code, slug, name, category_id, image, short_desc, description, price_mode, price, sale_price, visible, featured, is_new, stock)
SELECT 'HL01', 'chau-lan-ho-diep-trang-sang-trong', 'Chậu Lan Hồ Điệp Trắng Sang Trọng', id, '/assets/images/orchid_pot_1796181827277.jpg',
'Chậu lan hồ điệp Đà Lạt bông to, ghép chậu gốm cao cấp theo số cành mong muốn.',
'Lan hồ điệp được tuyển chọn kỹ từng cành, bền hoa 4–6 tuần, hỗ trợ thiết kế số cành theo phong thủy và giao tận nơi an toàn.',
'contact', 0, 0, 1, 1, 1, 'in_stock'
FROM categories WHERE slug = 'hoa-lan';

INSERT OR IGNORE INTO product_images(product_id, url, sort)
SELECT p.id, p.image, 1
FROM products p
WHERE p.code IN ('TN01', 'HV01', 'HL01')
  AND NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id = p.id);
