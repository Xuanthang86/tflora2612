-- Migration 0024: Add "Hoa Tulip" category after "Hoa tốt nghiệp", rich SEO category articles + images,
-- 8 Hoa Tulip products, and complete SEO title/desc backfill for all products & categories.

-- 1. Extend categories schema with dedicated long-form SEO article and keywords
ALTER TABLE categories ADD COLUMN seo_content TEXT DEFAULT '';
ALTER TABLE categories ADD COLUMN seo_keywords TEXT DEFAULT '';

-- 2. Insert "Hoa Tulip" right after "Hoa tốt nghiệp" and reorder sort 1..9
INSERT OR IGNORE INTO categories(name, slug, sort, visible)
VALUES ('Hoa Tulip', 'hoa-tulip', 5, 1);

UPDATE categories SET name = 'Hoa cưới & tình yêu', sort = 1, visible = 1 WHERE slug = 'hoa-cuoi-tinh-yeu';
UPDATE categories SET name = 'Hoa sinh nhật', sort = 2, visible = 1 WHERE slug = 'hoa-sinh-nhat';
UPDATE categories SET name = 'Hoa khai trương', sort = 3, visible = 1 WHERE slug = 'hoa-khai-truong';
UPDATE categories SET name = 'Hoa tốt nghiệp', sort = 4, visible = 1 WHERE slug = 'hoa-tot-nghiep';
UPDATE categories SET name = 'Hoa Tulip', sort = 5, visible = 1 WHERE slug = 'hoa-tulip';
UPDATE categories SET name = 'Hoa Lan', sort = 6, visible = 1 WHERE slug = 'hoa-lan';
UPDATE categories SET name = 'Giỏ quà trái cây', sort = 7, visible = 1 WHERE slug = 'gio-qua-trai-cay';
UPDATE categories SET name = 'Hoa viếng', sort = 8, visible = 1 WHERE slug = 'hoa-vieng';
UPDATE categories SET name = 'Thiết kế theo yêu cầu', sort = 9, visible = 1 WHERE slug = 'theo-yeu-cau';

-- 3. Populate SEO Title, SEO Description, Keywords, Featured Image, Short Intro & Full SEO Article for ALL 9 categories
UPDATE categories
SET
  image = '/assets/images/product_pink_roses_1796178282367.jpg',
  seo_title = 'Hoa Cưới & Tình Yêu Tươi Thắm – Bó Hoa Kỷ Niệm Sang Trọng',
  seo_desc = 'Khám phá bộ sưu tập hoa cưới, hoa cầm tay cô dâu và bó hoa tình yêu lãng mạn tại T Flora. Hoa nhập mới mỗi ngày, giao hoả tốc đúng hẹn, tặng thiệp.',
  seo_keywords = 'hoa cưới, hoa cầm tay cô dâu, hoa tình yêu, bó hoa tặng người yêu, hoa hồng nhập khẩu, hoa kỷ niệm ngày cưới',
  description = 'Tuyển chọn các mẫu hoa cưới cầm tay cô dâu, bó hoa hồng Ecuador và hoa kỷ niệm tình yêu thiết kế tinh tế, lưu giữ trọn vẹn từng khoảnh khắc ngọt ngào.',
  seo_content = '## Bộ sưu tập Hoa Cưới & Tình Yêu tinh tế tại T Flora

Mỗi bó **hoa cưới & tình yêu** tại T Flora là một lời nhắn gửi chân thành dành cho người bạn thương yêu trong ngày trọng đại, lễ cầu hôn, kỷ niệm ngày yêu hay Valentine. Chúng tôi tuyển chọn kỹ từng cành hồng Ecuador, mẫu đơn, cát tường, mao lương và lá bạc nhập khẩu để giữ form hoa chuẩn mực và độ bền tươi nhiều ngày.

## Gợi ý chọn hoa cưới & hoa tình yêu phù hợp

- **Hoa cầm tay cô dâu**: Form tròn cổ điển hoặc dáng rủ tự nhiên với tông trắng kem, hồng phấn thanh lịch, dễ phối cùng váy cưới ren hay satin.
- **Bó hoa tặng người yêu, vợ**: Hồng đỏ quyến rũ biểu trưng cho tình yêu sâu đậm, kết hợp cùng hồng pastel ngọt ngào cho dịp kỷ niệm.
- **Giỏ hoa & hộp hoa lãng mạn**: Dễ trưng bày tại bàn tiệc hoặc phòng khách, sang trọng và tiện chăm sóc.

## Cam kết dịch vụ tại T Flora

Đội ngũ florist T Flora gửi ảnh thành phẩm duyệt thực tế trước khi giao, hỗ trợ giao hoả tốc đúng khung giờ hẹn và tặng kèm thiệp chúc mừng viết tay theo yêu cầu. Cần phối màu riêng theo concept tiệc cưới? Hãy [nhắn tư vấn mẫu riêng](/tu-van) để nhận gợi ý phù hợp ngân sách.'
WHERE slug = 'hoa-cuoi-tinh-yeu';

UPDATE categories
SET
  image = '/assets/images/banner_fresh_flowers_1796178283083.jpg',
  seo_title = 'Hoa Sinh Nhật Đẹp & Sang Trọng – Đặt Hoa Giao Hoả Tốc',
  seo_desc = 'Đặt hoa sinh nhật đẹp tặng mẹ, người yêu, bạn bè và sếp tại T Flora. Đa dạng bó hoa pastel, giỏ hoa hiện đại, miễn phí thiệp, giao nhanh trong ngày.',
  seo_keywords = 'hoa sinh nhật, đặt hoa sinh nhật, bó hoa sinh nhật đẹp, giỏ hoa sinh nhật sang trọng, hoa tặng mẹ, hoa tặng bạn gái',
  description = 'Đa dạng mẫu bó hoa, hộp hoa và lẵng hoa sinh nhật phối màu hiện đại, trẻ trung phù hợp tặng mẹ, người yêu, bạn bè hoặc đối tác.',
  seo_content = '## Hoa Sinh Nhật T Flora – Thay lời chúc tuổi mới rạng rỡ

Một bó **hoa sinh nhật** tươi tắn không chỉ mang đến niềm vui bất ngờ mà còn thể hiện sự quan tâm tinh tế dành cho người nhận. Tại T Flora, từng mẫu hoa sinh nhật đều được phối màu hài hòa giữa hoa hồng Ohara, cẩm tú cầu, cúc mẫu đơn, đồng tiền kép và các loại lá phụ cao cấp.

## Cách chọn hoa sinh nhật theo từng người nhận

- **Tặng bạn gái, vợ**: Ưu tiên tông hồng pastel, kem sữa, tím khói hoặc bó tulip nhẹ nhàng mang thông điệp yêu thương.
- **Tặng mẹ, người lớn tuổi**: Giỏ hoa tông vàng ấm, cam san hô hoặc hồng sen mang ý nghĩa sức khỏe, bình an và sung túc.
- **Tặng sếp, đồng nghiệp, bạn bè**: Hộp hoa hoặc bó hướng dương rực rỡ chúc thành công, thuận lợi và nhiều năng lượng tích cực.

## Giao nhanh đúng giờ – Duyệt ảnh trước khi đi đơn

Mỗi đơn hàng đều đi kèm thiệp chúc mừng sang trọng và hướng dẫn giữ hoa tươi lâu. T Flora chụp ảnh sản phẩm thật gửi khách kiểm tra trước khi giao hoả tốc tận tay người nhận.'
WHERE slug = 'hoa-sinh-nhat';

UPDATE categories
SET
  image = '/assets/images/product_opening_stand_1796178284139.jpg',
  seo_title = 'Hoa Khai Trương Hồng Phát – Kệ Hoa & Lẵng Hoa Chúc Mừng',
  seo_desc = 'Kệ hoa khai trương 2 tầng, lẵng hoa để bàn chúc mừng hồng phát thiết kế bề thế tại T Flora. Giao đúng giờ vàng khai trương, hỗ trợ in banner miễn phí.',
  seo_keywords = 'hoa khai trương, kệ hoa khai trương, lẵng hoa khai trương, hoa chúc mừng khai trương, đặt hoa khai trương giao nhanh',
  description = 'Kệ hoa khai trương bề thế và lẵng hoa chúc mừng phối tông đỏ, vàng, cam tài lộc, hỗ trợ thiết kế banner chúc mừng và giao đúng giờ lễ.',
  seo_content = '## Kệ Hoa & Lẵng Hoa Khai Trương – Khởi đầu hưng thịnh

Trong ngày mở bán, khánh thành hay kỷ niệm thành lập công ty, một kệ **hoa khai trương** rực rỡ là lời chúc làm ăn phát đạt, thuận buồm xuôi gió đầy trang trọng. T Flora chú trọng kết cấu khung vững chắc, tán hoa rộng bề thế và sắc hoa tươi rạng ngời suốt nhiều ngày trưng bày.

## Tông màu & kiểu dáng khai trương được ưa chuộng

- **Kệ hoa 2 tầng cao cấp**: Kết hợp hồng đỏ, đồng tiền, hướng dương, thiên điểu và lan mokara mang năng lượng bứt phá.
- **Lẵng hoa khai trương để bàn**: Gọn gàng, tinh tế cho quầy lễ tân văn phòng, spa, showroom hoặc quán cà phê.
- **Tông vàng – cam tài lộc / đỏ hồng phát**: Dễ hài hòa với nhận diện thương hiệu của đối tác.

## Hỗ trợ trọn gói cho doanh nghiệp & khách cá nhân

T Flora miễn phí thiết kế và in banner nội dung chúc mừng chuẩn chỉnh, giao đúng giờ vàng khai trương và gửi ảnh bàn giao tận nơi rõ ràng.'
WHERE slug = 'hoa-khai-truong';

UPDATE categories
SET
  image = '/assets/images/graduation_bouquet_1796181826471.jpg',
  seo_title = 'Hoa Tốt Nghiệp Hướng Dương Rạng Rỡ – Chụp Ảnh Đẹp',
  seo_desc = 'Mẫu bó hoa tốt nghiệp hướng dương, hồng kem, cúc tana trẻ trung và bền form cả buổi lễ tại T Flora. Tặng kèm thiệp chúc mừng, giao nhanh tận trường.',
  seo_keywords = 'hoa tốt nghiệp, bó hoa hướng dương tốt nghiệp, hoa chúc mừng tốt nghiệp, đặt hoa lễ tốt nghiệp',
  description = 'Những bó hoa tốt nghiệp hướng dương rạng rỡ, phối giấy gói Hàn Quốc hiện đại, giữ form đẹp suốt buổi lễ trao bằng và chụp ảnh kỷ yếu.',
  seo_content = '## Hoa Tốt Nghiệp T Flora – Đánh dấu cột mốc trưởng thành rực rỡ

Lễ tốt nghiệp là khoảnh khắc đáng nhớ khép lại hành trình học tập và mở ra chặng đường mới đầy hoài bão. Bộ sưu tập **hoa tốt nghiệp** của T Flora nổi bật với sắc vàng hướng dương vươn nắng, phối cùng cúc họa mi, baby trắng và giấy gói chống thấm bền đẹp suốt nhiều giờ di chuyển ngoài trời.

## Bí quyết chọn bó hoa tốt nghiệp lên hình đẹp

- **Bó hướng dương phối trắng – xanh**: Nổi bật cực kỳ trên nền áo cử nhân đen xanh hoặc đỏ truyền thống.
- **Bó hoa tông pastel nhẹ nhàng**: Phù hợp phong cách nữ tính, thanh lịch khi chụp ảnh chân dung cùng gia đình và bạn bè.
- **Thiết kế gọn tay, chắc chắn**: Giúp người nhận cầm thoải mái trong suốt buổi lễ mà không bị héo rũ.

## Giao đúng khung giờ lễ – Kèm thiệp chúc mừng

Đặt trước hoặc đặt giao nhanh trong ngày tại T Flora để kịp giờ làm lễ trao bằng, kèm lời chúc ý nghĩa dành tặng tân cử nhân.'
WHERE slug = 'hoa-tot-nghiep';

UPDATE categories
SET
  image = '/assets/images/tulip_bouquet_pink_1796555602500.jpg',
  seo_title = 'Hoa Tulip Nhập Khẩu Hà Lan – Bó Hoa Tulip Đẹp | T Flora',
  seo_desc = 'Bộ sưu tập hoa Tulip Hà Lan tươi mới với các gam hồng pastel, trắng, vàng, đỏ và tím sang trọng. Bó tulip hiện đại, tặng kèm thiệp, giao hoả tốc.',
  seo_keywords = 'hoa tulip, bó hoa tulip, hoa tulip nhập khẩu, hoa tulip hồng, hoa tulip trắng, đặt hoa tulip đẹp',
  description = 'Hoa Tulip nhập khẩu Hà Lan cánh dày, form cúp sang trọng với đa dạng sắc hồng pastel, vàng, trắng, đỏ và cam san hô thời thượng.',
  seo_content = '## Hoa Tulip Nhập Khẩu T Flora – Vẻ đẹp tối giản và thanh lịch chuẩn châu Âu

**Hoa Tulip** luôn nằm trong top những dòng hoa được yêu thích nhất nhờ dáng bông thanh thoát, đường nét tối giản mà vô cùng sang trọng. Tại T Flora, từng cành Tulip nhập khẩu được bảo quản lạnh đúng chuẩn để giữ độ căng mọng, nụ khép e ấp khi giao và nở dần tuyệt đẹp trong những ngày kế tiếp.

## Ý nghĩa các sắc màu Hoa Tulip được yêu thích

- **Tulip hồng pastel**: Tượng trưng cho sự dịu dàng, lời chúc hạnh phúc và tình cảm ngọt ngào trong ngày sinh nhật, kỷ niệm.
- **Tulip trắng tinh khôi**: Mang vẻ đẹp thuần khiết, trang nhã, cực kỳ phù hợp tặng người yêu phong cách tối giản hoặc làm hoa cầm tay.
- **Tulip vàng & cam san hô**: Lan tỏa năng lượng tích cực, niềm vui và lời chúc khởi đầu suôn sẻ.
- **Tulip đỏ & tím**: Đậm nét quyến rũ, quý phái và lời khẳng định tình yêu sâu sắc.

## Lưu ý chăm sóc hoa Tulip tươi lâu

Giữ hoa ở nơi thoáng mát, tránh nắng gắt trực tiếp và châm nước mát sạch hàng ngày (có thể thả 1-2 viên đá nhỏ vào bình). Đặt ngay mẫu **Hoa Tulip** yêu thích hoặc [liên hệ tư vấn](/tu-van) để chọn số cành theo ngân sách.'
WHERE slug = 'hoa-tulip';

UPDATE categories
SET
  image = '/assets/images/orchid_pot_1796181827277.jpg',
  seo_title = 'Chậu Lan Hồ Điệp Cao Cấp – Quà Tặng Sang Trọng T Flora',
  seo_desc = 'Chậu Lan Hồ Điệp Đà Lạt ghép gỗ lũa, chậu gốm sứ sang trọng chúc mừng khai trương, tân gia, tặng sếp và dịp lễ Tết. Tư vấn báo giá theo số cành.',
  seo_keywords = 'hoa lan, lan hồ điệp, chậu lan hồ điệp, lan hồ điệp khai trương, lan hồ điệp tặng sếp, lan hồ điệp trắng',
  description = 'Chậu Lan Hồ Điệp Đà Lạt bông to, cánh dày bền hoa 4–6 tuần, thiết kế ghép chậu sứ hoặc lũa nghệ thuật theo số cành phong thủy.',
  seo_content = '## Chậu Hoa Lan Hồ Điệp – Đẳng cấp sang trọng và bền bỉ vượt thời gian

**Hoa Lan Hồ Điệp** được mệnh danh là nữ hoàng của các loài lan nhờ vẻ đẹp kiêu sa, đối xứng hài hòa và thời gian trưng bày lên đến 4–6 tuần. Đây là lựa chọn hàng đầu cho quà tặng khai trương, tân gia, chúc thọ, tặng đối tác VIP hoặc trang trí sảnh công ty, phòng khách.

## Tùy chọn ghép chậu Lan Hồ Điệp theo yêu cầu

- **Số lượng cành linh hoạt**: Từ chậu 3–5 cành thanh lịch đến chậu đại sảnh 9, 12, 18 hay 36 cành mang ý nghĩa phát tài phát lộc.
- **Sắc hoa đa dạng**: Lan trắng tinh khôi sang trọng, lan vàng rực rỡ phú quý, lan tím hồng đằm thắm hoặc phối đa sắc nghệ thuật.
- **Chậu sứ cao cấp & tiểu cảnh**: Kết hợp gỗ lũa, sen đá, dương xỉ tạo bố cục bề thế và cân đối.

## Báo giá minh bạch theo số cành & mùa hoa

Vì giá cành lan thay đổi theo kích thước bông và số lượng cành thiết kế, các mẫu thuộc danh mục Hoa Lan áp dụng hình thức tư vấn báo giá trực tiếp kèm hình ảnh thực tế trước khi chốt đơn.'
WHERE slug = 'hoa-lan';

UPDATE categories
SET
  image = '/assets/images/product_fruit_gift_1796178284084.jpg',
  seo_title = 'Giỏ Quà Trái Cây Nhập Khẩu Kết Hợp Hoa Tươi | T Flora',
  seo_desc = 'Giỏ quà trái cây nhập khẩu tươi ngon kết hợp hoa tươi tinh tế tại T Flora. Phù hợp đi thăm hỏi sức khỏe, chúc mừng, lễ Tết và quà tặng đối tác.',
  seo_keywords = 'giỏ quà trái cây, giỏ trái cây nhập khẩu, giỏ hoa quả tặng, giỏ trái cây thăm bệnh, giỏ quà trái cây đẹp',
  description = 'Giỏ quà trái cây nhập khẩu chọn lọc kỹ lưỡng (nho mẫu đơn, táo Envy, cherry, lê Hàn Quốc) kết hợp cùng hoa tươi và ruy băng sang trọng.',
  seo_content = '## Giỏ Quà Trái Cây T Flora – Món quà sức khỏe tinh tế và thiết thực

Một **giỏ quà trái cây** tươi ngon kết hợp điểm xuyết hoa tươi luôn là lựa chọn chu đáo cho nhiều dịp: thăm hỏi sức khỏe, chúc mừng tân gia, tặng thầy cô, lễ vu lan hay tri ân khách hàng doanh nghiệp. T Flora kiểm tra từng trái trước khi đóng gói để đảm bảo độ giòn ngọt và thẩm mỹ cao nhất.

## Thành phần trái cây nhập khẩu chọn lọc

- **Trái cây tươi chuẩn nguồn gốc**: Nho mẫu đơn, nho đen không hạt, táo Envy/Rockit, cam vàng Navel, kiwi vàng Zespri, lê Hàn Quốc, dưa lưới Nhật.
- **Đóng gói an toàn & lịch sự**: Giỏ mây đan thủ công, hộp quà nắp kính hoặc vali quà bọc màng co sạch sẽ kèm thiệp chúc mừng.
- **Phối hoa tươi tạo điểm nhấn**: Giúp tổng thể món quà vừa ấm áp, vừa nổi bật khi trao tặng trực tiếp.

## Giao nhanh giữ lạnh – Đảm bảo chất lượng khi đến tay người nhận

Quý khách có thể chọn mẫu có sẵn hoặc nhắn T Flora điều chỉnh thành phần trái cây theo khẩu vị người nhận và ngân sách dự kiến.'
WHERE slug = 'gio-qua-trai-cay';

UPDATE categories
SET
  image = '/assets/images/condolence_wreath_1796181827339.jpg',
  seo_title = 'Hoa Viếng Đám Tang Trang Trọng – Kệ Hoa Chia Buồn T Flora',
  seo_desc = 'Đặt kệ hoa viếng, vòng hoa tang lễ trang nghiêm với tông trắng, tím, vàng thanh tịnh tại T Flora. Giao nhanh đúng giờ phúng viếng, miễn phí băng rôn.',
  seo_keywords = 'hoa viếng, kệ hoa viếng, vòng hoa đám tang, hoa chia buồn, đặt hoa viếng giao nhanh',
  description = 'Kệ hoa viếng và vòng hoa chia buồn thiết kế trang nghiêm với tông trắng, tím, vàng thanh tịnh; giao đúng giờ lễ và hỗ trợ băng rôn chuẩn mực.',
  seo_content = '## Hoa Viếng & Vòng Hoa Chia Buồn – Trọn vẹn tấm lòng thành kính

Trong giây phút tiễn biệt thiêng liêng, một kệ **hoa viếng** trang nhã thể hiện sự kính trọng sâu sắc và lời chia sẻ chân thành gửi đến gia quyến. T Flora chăm chút từng dáng kệ từ cúc trắng, ly trắng, hồng trắng, lan thái tím và lá xanh thanh tịnh.

## Gợi ý chọn màu sắc hoa viếng phù hợp phong tục

- **Tông trắng tinh khôi**: Phù hợp viếng người trẻ tuổi hoặc theo nghi thức trang nghiêm hiện đại, thể hiện sự thanh khiết và tưởng nhớ.
- **Tông tím trắng nhã nhặn**: Thể hiện nỗi tiếc thương sâu lắng và sự trang trọng lịch sự.
- **Tông vàng – trắng ấm áp**: Thường dùng phúng viếng người lớn tuổi, mang ý nghĩa cầu chúc an lạc và bình yên.

## Giao đúng giờ phúng viếng – Duyệt ảnh & nội dung băng rôn

T Flora hỗ trợ tư vấn câu chữ băng rôn chia buồn đúng vai vế, giao tận nhà tang lễ hoặc tư gia đúng khung giờ hẹn và gửi ảnh xác nhận tại nơi giao.'
WHERE slug = 'hoa-vieng';

UPDATE categories
SET
  image = '/assets/images/banner_fruit_basket_1796178283332.jpg',
  seo_title = 'Hoa & Giỏ Quà Thiết Kế Theo Yêu Cầu Riêng | T Flora',
  seo_desc = 'Dịch vụ thiết kế bó hoa, hộp hoa và giỏ quà trái cây theo ngân sách, tông màu và loài hoa yêu thích tại T Flora. Tư vấn 1-1, duyệt ảnh thật trước khi giao.',
  seo_keywords = 'hoa thiết kế theo yêu cầu, đặt hoa theo ngân sách, bó hoa thiết kế riêng, giỏ quà thiết kế riêng',
  description = 'Dịch vụ cắm hoa và kết giỏ quà thiết kế riêng theo tông màu, loài hoa yêu thích, thông điệp riêng hoặc ngân sách doanh nghiệp.',
  seo_content = '## Thiết Kế Hoa & Giỏ Quà Theo Yêu Cầu – Dấu ấn riêng không trùng lặp

Nếu bạn đang tìm kiếm một món quà thật khác biệt theo bảng màu yêu thích, loài hoa kỷ niệm của người nhận hoặc đồng bộ nhận diện sự kiện, dịch vụ **thiết kế theo yêu cầu** tại T Flora sẽ biến ý tưởng của bạn thành tác phẩm chỉn chu.

## Quy trình đặt thiết kế riêng nhanh gọn

1. **Chia sẻ mong muốn**: Chọn mẫu gợi ý hoặc [gửi yêu cầu tư vấn](/tu-van) về dịp tặng, ngân sách, tông màu và thời gian giao.
2. **Đề xuất phối hoa tối ưu**: Florist chọn lựa những cành hoa đẹp nhất trong ngày và tư vấn phương án phù hợp nhất.
3. **Duyệt ảnh thực tế trước khi giao**: Điều chỉnh chi tiết nếu cần để sản phẩm đạt độ hài lòng cao nhất trước khi lên đường.

## Linh hoạt cho cá nhân, sự kiện và doanh nghiệp

Dù là bó hoa bất ngờ trong ngày bình thường hay đơn hàng quà tặng số lượng lớn cho công ty, T Flora luôn đảm bảo chất lượng đồng đều và giao đúng hẹn.'
WHERE slug = 'theo-yeu-cau';

-- 4. Seed 8 Hoa Tulip products (TL01..TL08), all with fixed prices (>0), >=200-word SEO descriptions, specs & SEO meta
INSERT OR IGNORE INTO products(
  code, slug, name, category_id, image, short_desc, description,
  price_mode, price, sale_price, visible, featured, is_new, stock, status, stock_qty,
  seo_title, seo_desc, specs
)
SELECT
  'TL01', 'bo-hoa-tulip-hong-pastel-ha-lan', 'Bó Hoa Tulip Hồng Pastel Nhập Khẩu',
  id, '/assets/images/tulip_bouquet_pink_1796555602500.jpg',
  '15 cành Tulip hồng pastel Hà Lan nhập khẩu, gói giấy lụa Hàn Quốc và thắt nơ ruy băng lụa sang trọng.',
  'Bó Hoa Tulip Hồng Pastel Nhập Khẩu (mã TL01) được tuyển chọn từ 15 cành Tulip Hà Lan loại A, cánh hoa dày mịn và độ nở chuẩn đẹp, phối khéo léo cùng lá bạc eucalyptus tạo chiều sâu tự nhiên. Sản phẩm được bọc giấy lụa kem chống thấm phong cách Hàn Quốc, thắt nơ ruy băng hồng đất trang nhã, mang lại cảm giác nhẹ nhàng nhưng vẫn rất nổi bật khi trao tay. Hoa Tulip hồng tượng trưng cho tình cảm ngọt ngào, lời chúc may mắn và sự trân trọng tinh tế, cực kỳ phù hợp để tặng sinh nhật bạn gái, vợ, kỷ niệm ngày yêu, 8/3, 20/10 hoặc những dịp hẹn hò lãng mạn. Trước khi giao hàng, đội ngũ florist của T Flora luôn dưỡng hoa trong kho mát, cắm kèm ống giữ ẩm cho từng cành và gửi ảnh thành phẩm thật để bạn kiểm tra trực tiếp. Mỗi đơn hàng đều được tặng kèm thiệp chúc mừng in hoặc viết tay trang trọng cùng hướng dẫn chăm sóc giúp hoa Tulip giữ dáng tươi lâu từ 5 đến 7 ngày trong điều kiện phòng mát. T Flora hỗ trợ giao hoả tốc nội thành đúng khung giờ bạn chọn để món quà giữ nguyên độ tươi mới.',
  'fixed', 1180000, 990000, 1, 1, 1, 'in_stock', 'active', 20,
  'Bó Hoa Tulip Hồng Pastel Nhập Khẩu (TL01) – T Flora',
  'Bó 15 cành Tulip hồng pastel Hà Lan gói giấy Hàn Quốc sang trọng, tặng kèm thiệp và giao hoả tốc đúng hẹn tại T Flora.',
  '{"flower_type":"Hoa Tulip hồng pastel Hà Lan, lá bạc eucalyptus","color":"Hồng pastel - Kem","size":"Cao 45cm · Ngang 34cm","occasion":"Sinh nhật, Kỷ niệm, Tỏ tình, 8/3, 20/10","highlights":"15 cành Tulip loại A nhập khẩu, cánh dày bền dáng","care_guide":"Đặt nơi mát, châm nước sạch hoặc 1-2 viên đá nhỏ mỗi ngày"}'
FROM categories WHERE slug = 'hoa-tulip';

INSERT OR IGNORE INTO products(
  code, slug, name, category_id, image, short_desc, description,
  price_mode, price, sale_price, visible, featured, is_new, stock, status, stock_qty,
  seo_title, seo_desc, specs
)
SELECT
  'TL02', 'binh-hoa-tulip-mix-sac-xuan', 'Bình Hoa Tulip Mix Sắc Xuân Trang Nhã',
  id, '/assets/images/tulip_pastel_mix_1796555603097.jpg',
  '20 cành Tulip mix vàng bơ, cam san hô, kem và trắng cắm bình gốm thủ công mộc mạc sang trọng.',
  'Bình Hoa Tulip Mix Sắc Xuân Trang Nhã (mã TL02) kết hợp hài hòa 20 cành hoa Tulip nhiều sắc độ tươi sáng gồm vàng bơ, cam đào, kem sữa và trắng tinh khôi, cắm tròn đầy trong bình gốm thủ công men mờ cực kỳ sang trọng. Thiết kế dạng bình giúp người nhận có thể đặt ngay tại bàn làm việc, phòng khách, quầy lễ tân hoặc bàn tiệc gia đình mà không cần tốn thời gian tìm bình hay cắt tỉa lại. Sắc hoa ấm áp mang lại cảm giác thư thái, nguồn năng lượng tích cực và lời chúc bình an, hanh thông, rất thích hợp làm quà tặng sinh nhật mẹ, chúc mừng tân gia, tri ân đối tác nữ hoặc làm điểm nhấn trang trí dịp cuối tuần. Tất cả cành Tulip tại T Flora đều được xử lý gốc sạch, pha sẵn gói dưỡng hoa trong bình và kiểm soát nhiệt độ cẩn thận suốt quá trình vận chuyển. Chúng tôi luôn gửi hình ảnh hoàn thiện thực tế trước khi xuất đơn và kèm hướng dẫn thay nước định kỳ giúp bình hoa giữ được vẻ căng mọng tự nhiên suốt nhiều ngày trưng bày.',
  'fixed', 1550000, 0, 1, 1, 1, 'in_stock', 'active', 18,
  'Bình Hoa Tulip Mix Sắc Xuân Trang Nhã (TL02) – T Flora',
  'Bình 20 cành Tulip Hà Lan mix vàng, cam đào và trắng cắm bình gốm cao cấp. Thích hợp tặng sinh nhật, tân gia, giao nhanh tận nơi.',
  '{"flower_type":"Hoa Tulip vàng, cam đào, kem, trắng Hà Lan","color":"Pastel đa sắc ấm áp","size":"Cao 42cm · Rộng 38cm (cả bình)","occasion":"Tân gia, Sinh nhật mẹ, Trang trí, Đối tác","highlights":"20 cành Tulip mix phối sẵn trong bình gốm cao cấp","care_guide":"Thay nước mát 2 ngày/lần, tránh ánh nắng trực tiếp"}'
FROM categories WHERE slug = 'hoa-tulip';

INSERT OR IGNORE INTO products(
  code, slug, name, category_id, image, short_desc, description,
  price_mode, price, sale_price, visible, featured, is_new, stock, status, stock_qty,
  seo_title, seo_desc, specs
)
SELECT
  'TL03', 'bo-hoa-tulip-trang-tinh-khoi', 'Bó Hoa Tulip Trắng Tinh Khôi Hiện Đại',
  id, '/assets/images/tulip_bouquet_pink_1796555602500.jpg',
  '12 cành Tulip trắng muốt dáng cúp thanh lịch gói giấy kraft trắng kem tinh giản chuẩn boutique.',
  'Bó Hoa Tulip Trắng Tinh Khôi Hiện Đại (mã TL03) tôn vinh vẻ đẹp tối giản đầy cuốn hút với 12 cành hoa Tulip trắng muốt đều nụ, kết hợp khéo léo cùng vài nhành phụ trắng nhẹ, lá bạc thanh thoát và lớp giấy gói kem sữa mịn màng. Tông trắng biểu trưng cho sự thuần khiết, tấm lòng chân thành, lời xin lỗi nhẹ nhàng hoặc lời chúc khởi đầu mới tinh tươm, được giới trẻ và các cô dâu đặc biệt yêu thích khi chụp ảnh kỷ niệm hay làm hoa cầm tay hiện đại. Từng cành hoa được T Flora chọn lọc kỹ từ lô hàng mới nhập trong ngày, đảm bảo thân xanh cứng cáp, lá không dập gãy và nụ hoa khép đẹp mắt khi trao tận tay người nhận. Bó hoa đi kèm túi đựng bảo vệ chỉn chu, ống dưỡng ẩm ở gốc giúp hoa luôn tươi tỉnh suốt hành trình di chuyển và thiệp chúc mừng in hoặc viết tay theo nội dung bạn gửi. Ngoài kích thước tiêu chuẩn 12 cành, bạn hoàn toàn có thể nhắn T Flora tăng số lượng cành hoặc đổi tông ruy băng theo sở thích riêng để món quà thêm phần ý nghĩa, đồng điệu và sang trọng nhất.',
  'fixed', 960000, 880000, 1, 0, 1, 'in_stock', 'active', 20,
  'Bó Hoa Tulip Trắng Tinh Khôi Hiện Đại (TL03) – T Flora',
  'Bó 12 cành Tulip trắng tinh khôi gói phong cách tối giản thanh lịch. Phù hợp chụp ảnh, hoa cưới, sinh nhật, giao nhanh T Flora.',
  '{"flower_type":"Hoa Tulip trắng nhập khẩu Hà Lan","color":"Trắng tinh khôi - Kem","size":"Cao 42cm · Ngang 30cm","occasion":"Hoa cưới, Chụp ảnh, Sinh nhật, Xin lỗi","highlights":"12 cành Tulip trắng dáng cúp đều đẹp, thiết kế tối giản","care_guide":"Cắm bình nước lạnh sạch sau khi tháo giấy bọc, để phòng máy lạnh"}'
FROM categories WHERE slug = 'hoa-tulip';

INSERT OR IGNORE INTO products(
  code, slug, name, category_id, image, short_desc, description,
  price_mode, price, sale_price, visible, featured, is_new, stock, status, stock_qty,
  seo_title, seo_desc, specs
)
SELECT
  'TL04', 'bo-hoa-tulip-vang-rang-ro', 'Bó Hoa Tulip Vàng Rạng Rỡ Tinh Tế',
  id, '/assets/images/tulip_pastel_mix_1796555603097.jpg',
  '15 cành Tulip vàng tươi rạng rỡ tượng trưng cho niềm vui, ánh nắng và khởi đầu thành công.',
  'Bó Hoa Tulip Vàng Rạng Rỡ Tinh Tế (mã TL04) mang nguồn năng lượng tươi mới như nắng mai với 15 cành Tulip vàng óng nhập khẩu, cánh hoa căng tràn sức sống nổi bật trên nền giấy gói kem ánh vàng dịu mắt và dây ruy băng lụa mềm mại. Trong ngôn ngữ các loài hoa, Tulip vàng đại diện cho nụ cười hạnh phúc, sự lạc quan, tình bạn bền chặt và lời chúc công việc thuận lợi, hanh thông. Đây là món quà tuyệt vời cho dịp chúc mừng thăng chức, lễ tốt nghiệp, sinh nhật bạn thân, đồng nghiệp, tri ân thầy cô hoặc gửi lời động viên tinh thần ấm áp đến người thân yêu. Đội ngũ florist T Flora cắm bó theo bố cục tròn tự nhiên giúp tổng thể cân đối, vừa vặn khi ôm tay chụp ảnh kỷ niệm, đồng thời giữ cuống hoa được cấp ẩm liên tục trong quá trình giao nhận. Quý khách sẽ nhận ảnh chụp bó hoa thật qua Zalo trước khi shipper khởi hành để kiểm tra kỹ kiểu dáng, cùng cam kết giao nhanh hoả tốc đúng giờ hẹn và miễn phí thiệp chúc mừng thiết kế riêng theo thông điệp cá nhân của bạn.',
  'fixed', 1120000, 0, 1, 0, 1, 'in_stock', 'active', 16,
  'Bó Hoa Tulip Vàng Rạng Rỡ Tinh Tế (TL04) – T Flora',
  'Bó 15 cành Tulip vàng rạng rỡ gói giấy cao cấp, thích hợp tặng sinh nhật, chúc mừng tốt nghiệp và thăng chức tại T Flora.',
  '{"flower_type":"Hoa Tulip vàng Hà Lan, lá xanh tươi","color":"Vàng nắng - Kem","size":"Cao 44cm · Ngang 33cm","occasion":"Sinh nhật, Tốt nghiệp, Chúc mừng, Bạn bè","highlights":"Sắc vàng tươi tắn nổi bật khi chụp hình, giữ form lâu","care_guide":"Tránh nơi gió nóng trực tiếp, thay nước mát hàng ngày"}'
FROM categories WHERE slug = 'hoa-tulip';

INSERT OR IGNORE INTO products(
  code, slug, name, category_id, image, short_desc, description,
  price_mode, price, sale_price, visible, featured, is_new, stock, status, stock_qty,
  seo_title, seo_desc, specs
)
SELECT
  'TL05', 'bo-hoa-tulip-do-nong-nan', 'Bó Hoa Tulip Đỏ Nồng Nàn Lãng Mạn',
  id, '/assets/images/tulip_bouquet_pink_1796555602500.jpg',
  '18 cành Tulip đỏ nhung quyến rũ thể hiện tình yêu sâu đậm, nồng nhiệt cho ngày kỷ niệm đặc biệt.',
  'Bó Hoa Tulip Đỏ Nồng Nàn Lãng Mạn (mã TL05) gồm 18 cành Tulip đỏ rực tuyển chọn kỹ lưỡng từ những bông đều màu và cánh dày nhất, phối hài hòa cùng giấy gói tông be kem sang trọng và nơ ruy băng lụa cao cấp để tôn lên sắc đỏ kiêu kỳ của hoa. Không mang nét cầu kỳ truyền thống như hoa hồng cổ điển, Tulip đỏ đem lại cảm giác tình yêu sâu sắc, thủy chung, chân thành và đầy phong cách cho các cặp đôi hiện đại trong dịp tỏ tình, Valentine, kỷ niệm ngày cưới hay sinh nhật nửa kia. Mỗi cành Tulip đều được cắt vát gốc chuẩn kỹ thuật, giữ lạnh trong phòng bảo quản chuyên dụng trước khi lên bó để hoa luôn cứng cáp và bung nở duyên dáng từ từ sau khi người nhận mang về trưng bày trong phòng mát. T Flora đính kèm thiệp viết tay trang trọng, ảnh kiểm tra sản phẩm thật trước giờ giao để quý khách an tâm tuyệt đối và dịch vụ giao nhanh hoả tốc đúng khung giờ hẹn giúp khoảnh khắc trao hoa trở nên lãng mạn, đáng nhớ và trọn vẹn nhất.',
  'fixed', 1350000, 0, 1, 1, 0, 'in_stock', 'active', 15,
  'Bó Hoa Tulip Đỏ Nồng Nàn Lãng Mạn (TL05) – T Flora',
  'Bó 18 cành Tulip đỏ quyến rũ biểu trưng cho tình yêu sâu đậm, giao nhanh trong ngày và tặng thiệp chúc mừng tại T Flora.',
  '{"flower_type":"Hoa Tulip đỏ nhập khẩu Hà Lan","color":"Đỏ nhung - Kem","size":"Cao 46cm · Ngang 36cm","occasion":"Tỏ tình, Kỷ niệm, Valentine, Sinh nhật người yêu","highlights":"18 cành Tulip đỏ sắc nét, gói sang trọng hiện đại","care_guide":"Để nơi thoáng mát, cắt lại gốc 1cm mỗi 2 ngày"}'
FROM categories WHERE slug = 'hoa-tulip';

INSERT OR IGNORE INTO products(
  code, slug, name, category_id, image, short_desc, description,
  price_mode, price, sale_price, visible, featured, is_new, stock, status, stock_qty,
  seo_title, seo_desc, specs
)
SELECT
  'TL06', 'hop-hoa-tulip-cam-san-ho', 'Hộp Hoa Tulip Cam San Hô Thanh Lịch',
  id, '/assets/images/tulip_pastel_mix_1796555603097.jpg',
  '12 cành Tulip cam san hô phối hoa baby và cúc tana cắm gọn trong hộp quà tròn hiện đại.',
  'Hộp Hoa Tulip Cam San Hô Thanh Lịch (mã TL06) mang thiết kế hộp trụ sang trọng tích hợp sẵn xốp cấp ẩm chuyên dụng bên trong, giúp 12 cành Tulip cam san hô cùng hoa cúc tana và lá phụ đồng điệu giữ được độ tươi mát ngay tại bàn tiệc hay bàn làm việc mà không cần tìm bình cắm lại. Sắc cam san hô pha ánh đào dịu ngọt gợi cảm giác ấm áp, gần gũi và tràn đầy sức sống, rất được yêu thích làm quà tặng sinh nhật, cảm ơn thầy cô, tri ân đồng nghiệp, chúc mừng tân gia hay gửi tặng khách hàng nữ trong các dịp sự kiện. Từng bông Tulip được florist cắm cố định khéo léo ở khoảng cách thông thoáng để mỗi nụ hoa đều có không gian hé nở đẹp mắt sau 1 đến 2 ngày trưng bày. Toàn bộ hộp quà đi kèm nắp mica trong suốt bảo vệ khỏi gió bụi lúc di chuyển, túi xách đồng bộ lịch sự và thiệp chúc mừng thiết kế theo yêu cầu. T Flora chụp ảnh thành phẩm thực tế gửi bạn xác nhận trước khi giao và hỗ trợ tư vấn thêm nếu bạn muốn gắn tag tên thương hiệu hoặc thiệp công ty.',
  'fixed', 1050000, 0, 1, 0, 0, 'in_stock', 'active', 18,
  'Hộp Hoa Tulip Cam San Hô Thanh Lịch (TL06) – T Flora',
  'Hộp hoa 12 cành Tulip cam san hô cắm xốp giữ ẩm tiện trưng bày, tặng kèm túi xách và thiệp tại T Flora.',
  '{"flower_type":"Hoa Tulip cam san hô, cúc tana, lá bạc","color":"Cam đào - Trắng","size":"Cao 34cm · Đường kính 26cm","occasion":"Sinh nhật, Cảm ơn, Tri ân, Tặng đồng nghiệp","highlights":"Cắm hộp quà tiện lợi, không cần tìm bình cắm lại","care_guide":"Châm thêm chút nước mát vào xốp mỗi ngày"}'
FROM categories WHERE slug = 'hoa-tulip';

INSERT OR IGNORE INTO products(
  code, slug, name, category_id, image, short_desc, description,
  price_mode, price, sale_price, visible, featured, is_new, stock, status, stock_qty,
  seo_title, seo_desc, specs
)
SELECT
  'TL07', 'bo-hoa-tulip-song-sac-han-quoc', 'Bó Hoa Tulip Song Sắc Hồng Trắng Hàn Quốc',
  id, '/assets/images/tulip_bouquet_pink_1796555602500.jpg',
  '20 cành Tulip song sắc hồng kem và trắng phối tầng bồng bềnh chuẩn phong cách tiệm hoa Seoul.',
  'Bó Hoa Tulip Song Sắc Hồng Trắng Hàn Quốc (mã TL07) là mẫu bó hoa cao cấp gồm 20 cành Tulip đan xen tinh tế giữa hồng phấn, hồng đào và trắng kem theo kỹ thuật sắp lớp so le nhiều tầng, tạo độ phồng tự nhiên mà vẫn giữ nguyên dáng vươn thanh thoát đặc trưng của loài hoa Tulip Hà Lan. Phần giấy gói lụa mờ chống thấm nhiều lớp kết hợp dây ruy băng lụa dài thướt tha mang đến tổng thể bay bổng, mềm mại và cực kỳ nịnh mắt khi lên ảnh tại các buổi hẹn hò, cầu hôn hay lễ kỷ niệm đặc biệt. T Flora luôn ưu tiên sử dụng lô Tulip mới nhập trong ngày với búp hoa tròn căng, thân lá xanh mướt không trầy xước và hương thơm dịu nhẹ thoang thoảng đầy thư giãn. Quý khách có thể yêu cầu điều chỉnh tỷ lệ sắc hồng hoặc trắng theo gu thẩm mỹ riêng của người nhận, bổ sung chữ in ruy băng theo thông điệp cá nhân, nhận ảnh duyệt sản phẩm hoàn chỉnh qua Zalo và đặt giao hàng hoả tốc tận tay đúng khung giờ mong muốn.',
  'fixed', 1480000, 0, 1, 1, 1, 'in_stock', 'active', 14,
  'Bó Hoa Tulip Song Sắc Hồng Trắng Hàn Quốc (TL07) – T Flora',
  'Bó 20 cành Tulip song sắc hồng trắng phong cách Hàn Quốc bồng bềnh sang trọng, tặng thiệp và giao nhanh tại T Flora.',
  '{"flower_type":"Hoa Tulip hồng phấn, Tulip trắng Hà Lan","color":"Hồng pastel - Trắng kem","size":"Cao 48cm · Ngang 38cm","occasion":"Cầu hôn, Sinh nhật, Kỷ niệm, Tỏ tình","highlights":"20 cành Tulip phối tầng bồng bềnh chuẩn boutique","care_guide":"Đặt nơi mát, tránh ánh nắng trực tiếp và gió điều hòa thổi thẳng"}'
FROM categories WHERE slug = 'hoa-tulip';

INSERT OR IGNORE INTO products(
  code, slug, name, category_id, image, short_desc, description,
  price_mode, price, sale_price, visible, featured, is_new, stock, status, stock_qty,
  seo_title, seo_desc, specs
)
SELECT
  'TL08', 'bo-hoa-tulip-tim-quy-phai', 'Bó Hoa Tulip Tím Quý Phái Độc Đáo',
  id, '/assets/images/tulip_pastel_mix_1796555603097.jpg',
  '10 cành Tulip tím và trắng kem điểm xuyết tinh tế, sắc hoa hiếm sang trọng cho món quà ấn tượng.',
  'Bó Hoa Tulip Tím Quý Phái Độc Đáo (mã TL08) gây ấn tượng mạnh ngay từ ánh nhìn đầu tiên với 10 cành Tulip sắc tím mận sang trọng pha nhẹ cùng Tulip trắng kem tạo chiều sâu đầy nghệ thuật. Trong văn hóa tặng hoa phương Tây lẫn hiện đại, hoa Tulip tím gắn liền với nét quý phái, sự ngưỡng mộ chân thành, lòng trân trọng và vẻ đẹp riêng biệt không hòa lẫn, cực kỳ thích hợp dành tặng mẹ, chị gái, sếp nữ, cô giáo hoặc những người yêu thích gu thẩm mỹ cá tính, tinh tế. Để tôn bật màu hoa tím sâu lắng, florist của T Flora lựa chọn lớp giấy gói kem ánh ngà kết hợp ruy băng satin thanh mảnh tạo nên sự tương phản hài hòa, trẻ trung chứ không hề kén tuổi. Mỗi sản phẩm trước khi giao đều được kiểm tra độ tươi từng nụ hoa, cấp ẩm kỹ bằng ống dưỡng chuyên dụng ở cuống, tặng kèm thiệp chúc mừng in hoặc viết tay sang trọng, hướng dẫn chăm hoa tươi lâu nhiều ngày và gửi ảnh thực tế cho khách hàng duyệt trước khi giao hoả tốc đúng hẹn tại nội thành.',
  'fixed', 890000, 0, 1, 0, 0, 'in_stock', 'active', 16,
  'Bó Hoa Tulip Tím Quý Phái Độc Đáo (TL08) – T Flora',
  'Bó 10 cành Tulip tím phối trắng kem độc đáo, sắc hoa sang trọng tặng sinh nhật, tri ân và ngày lễ tại T Flora.',
  '{"flower_type":"Hoa Tulip tím Hà Lan, Tulip kem","color":"Tím quý phái - Kem ngà","size":"Cao 42cm · Ngang 29cm","occasion":"Tặng sếp nữ, Sinh nhật, Tri ân, 20/10","highlights":"Sắc Tulip tím lạ mắt, thanh lịch và ấn tượng","care_guide":"Cắm vào nước sạch mát và tỉa nhẹ gốc sau 2 ngày"}'
FROM categories WHERE slug = 'hoa-tulip';

INSERT OR IGNORE INTO product_images(product_id, url, sort)
SELECT p.id, p.image, 1
FROM products p
WHERE p.code IN ('TL01','TL02','TL03','TL04','TL05','TL06','TL07','TL08')
  AND NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id = p.id);

-- 5. Backfill SEO Title & SEO Description for ALL existing products missing SEO meta
UPDATE products
SET
  seo_title = substr(
    name || ' (' || code || ') – ' || COALESCE((SELECT name FROM categories WHERE id = products.category_id), 'T Flora'),
    1, 110
  )
WHERE COALESCE(seo_title, '') = '';

UPDATE products
SET
  seo_desc = CASE
    WHEN length(COALESCE(short_desc, '')) >= 60 THEN
      substr(short_desc || ' Đặt hàng giao nhanh tại T Flora.', 1, 158)
    ELSE
      substr(name || ' (' || code || ') tuyển chọn hoa tươi mới mỗi ngày, tặng kèm thiệp và giao hoả tốc đúng hẹn tại T Flora.', 1, 158)
  END
WHERE COALESCE(seo_desc, '') = '';
