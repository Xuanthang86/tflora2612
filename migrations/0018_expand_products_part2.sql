-- Bổ sung mỗi danh mục 8 sản phẩm (Phần 2: 4 danh mục còn lại, mô tả từ 200 từ trở lên + đồng bộ product_images)

-- 6. THIẾT KẾ THEO YÊU CẦU (theo-yeu-cau): +8 sản phẩm (TY02 - TY09)
INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TY02','bo-hoa-thiet-ke-theo-tone-mau-rieng','Bó hoa Thiết Kế Theo Tone Màu Riêng',id,'/assets/images/banner_fresh_flowers_1796178283083.jpg',
'Phối màu hoa và giấy gói đồng bộ theo sở thích người nhận hoặc dresscode buổi tiệc.',
'Bó hoa Thiết Kế Theo Tone Màu Riêng giúp bạn biến mọi ý tưởng về bảng màu thành một bó hoa hài hòa, mang đậm dấu ấn cá nhân. Dù người nhận yêu thích sắc hồng phấn dịu ngọt, xanh thiên thanh mát mắt, tím lavender lãng mạn hay tông cam đất ấm áp, đội ngũ thợ hoa của T Flora đều khéo léo kết hợp những loài hoa tươi đẹp nhất trong ngày để tạo nên tổng thể cân đối.

Quá trình tư vấn bắt đầu từ việc lắng nghe ngân sách, dịp trao tặng, tính cách người nhận và trang phục hoặc phông nền chụp ảnh dự kiến. Dựa trên đó, thợ hoa sẽ gợi ý các loại hoa chính, hoa phụ cùng chất liệu giấy gói lụa mờ, kraft hay giấy nhăn Hàn Quốc phù hợp nhất.

Dịch vụ này rất phù hợp cho các buổi chụp ảnh kỷ niệm, cầu hôn, tặng nghệ sĩ, sinh nhật người thân hoặc làm quà tặng bất ngờ không đụng hàng. Trước khi hoàn tất giao hàng, T Flora luôn chụp ảnh thành phẩm dưới ánh sáng tự nhiên để quý khách duyệt màu sắc và chỉnh sửa chi tiết nếu cần.',
'contact',0,0,1,1,1,'in_stock'
FROM categories WHERE slug='theo-yeu-cau';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TY03','gio-qua-ket-hop-hoa-tuoi-va-qua-tang','Giỏ quà Kết Hợp Hoa Tươi & Quà Riêng',id,'/assets/images/banner_fruit_basket_1796178283332.jpg',
'Nhận gói kèm trà, bánh, rượu vang hoặc món quà khách gửi cùng hoa tươi và trái cây.',
'Giỏ quà Kết Hợp Hoa Tươi & Quà Riêng là giải pháp trọn vẹn khi bạn muốn gửi trao một món quà tự chuẩn bị sẵn như hộp trà thượng hạng, mật ong, bánh thủ công, mỹ phẩm hoặc chai vang kỷ niệm đi kèm cùng hoa tươi và trái cây nhập khẩu. T Flora sẽ đảm nhận khâu lên bố cục, chọn kích thước giỏ mây hoặc hộp quà phù hợp để mọi vật phẩm hòa quyện như một bộ quà cao cấp.

Đội ngũ thợ hoa xử lý phần xốp giữ ẩm riêng biệt và gia cố chắc chắn phần quà khách gửi kèm để không bị xê dịch hay thấm ẩm khi di chuyển. Tông hoa và màu ruy băng được phối theo màu sắc bao bì của món quà chính, giúp tổng thể đạt độ sang trọng và thống nhất cao.

Dịch vụ đặc biệt tiện lợi cho các dịp kỷ niệm gia đình, quà tặng lễ Tết, chúc mừng đối tác hoặc tạo bất ngờ tinh tế cho người thương. Quý khách có thể gửi quà tới cửa hàng trước hoặc nhờ nhân viên tư vấn ghép sẵn combo trọn gói với mức ngân sách tối ưu và minh bạch.',
'contact',0,0,1,1,1,'in_stock'
FROM categories WHERE slug='theo-yeu-cau';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TY04','bo-hoa-cuoi-cam-tay-thiet-ke-rieng','Bó hoa Cưới Cầm Tay Thiết Kế Riêng',id,'/assets/images/product_pink_roses_1796178282367.jpg',
'Thiết kế bó hoa cô dâu và hoa cài áo chú rể đồng điệu với dáng váy và không gian lễ cưới.',
'Bó hoa Cưới Cầm Tay Thiết Kế Riêng được T Flora chăm chút tỉ mỉ cho ngày trọng đại, đảm bảo độ nhẹ tay, phom dáng cân xứng với vóc dáng cô dâu và ăn nhập tuyệt đối với chất liệu váy cưới. Tùy theo phong cách tiệc cưới cổ điển, sân vườn ngoài trời hay tối giản hiện đại, thợ hoa sẽ tư vấn các dòng hoa phù hợp như hồng ohara, tulip, mẫu đơn, linh lan hoặc lan hồ điệp.

Từng cành hoa đều được xử lý sạch gai, bọc cuống bằng vải lụa mềm và giữ ẩm bằng kỹ thuật chuyên biệt để bó hoa luôn tươi tắn từ lễ gia tiên buổi sáng đến tiệc tối. Mỗi bó hoa cô dâu thường được thiết kế đồng bộ cùng hoa cài áo chú rể để tạo sự gắn kết tinh tế trên từng khung hình.

Cô dâu chú rể có thể gửi hình ảnh váy cưới và bảng màu trang trí rạp cưới để T Flora phác thảo phương án hoa phù hợp nhất. Cửa hàng nhận đặt trước, giao hoa đúng giờ trang điểm sáng sớm và hỗ trợ hướng dẫn bảo quản hoa trong suốt buổi lễ.',
'contact',0,0,1,1,1,'preorder'
FROM categories WHERE slug='theo-yeu-cau';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TY05','hop-hoa-gui-gam-thong-diep-tu-chon','Hộp hoa Gửi Gắm Thông Điệp Tự Chọn',id,'/assets/images/product_pink_roses_1796178282367.jpg',
'Thiết kế hộp hoa vuông hoặc tròn kèm in tên người nhận và thông điệp trên nắp hộp.',
'Hộp hoa Gửi Gắm Thông Điệp Tự Chọn mang lại cảm giác riêng tư và trân trọng nhờ phần hộp thiết kế có thể cá nhân hóa tên người nhận, ngày kỷ niệm hoặc lời nhắn ngắn gọn ngay trên bề mặt nắp. Bên trong hộp là vườn hoa thu nhỏ được sắp xếp khéo léo từ hoa hồng nhập, cát tường, cẩm tú cầu và lá bạc dịu mát.

Khách hàng có thể tự do lựa chọn kích cỡ hộp vừa đặt bàn hay hộp lớn sang trọng, kèm màu sắc hoa chủ đạo phù hợp với câu chuyện của hai người. Phần xốp cắm được cấp đủ ẩm giúp hoa nở đều và tươi bền nhiều ngày ngay trong không gian phòng ngủ hoặc phòng làm việc.

Sản phẩm rất thích hợp cho các dịp kỷ niệm ngày cưới, lời xin lỗi chân thành, chúc mừng thăng chức hay tạo bất ngờ vào một ngày bình thường đáng nhớ. T Flora hỗ trợ thiết kế thiệp đồng bộ, gửi ảnh hoàn thiện qua tin nhắn trước khi giao và đảm bảo giữ bí mật thông tin người gửi nếu quý khách chọn chế độ ẩn danh. Ngoài ra, nắp hộp được bảo vệ chắc chắn giúp hoa nguyên vẹn suốt hành trình vận chuyển.',
'fixed',880000,0,1,0,1,'in_stock'
FROM categories WHERE slug='theo-yeu-cau';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TY06','hoa-gio-de-ban-theo-ngan-sach-linh-hoat','Giỏ hoa để bàn Theo Ngân Sách Linh Hoạt',id,'/assets/images/banner_fresh_flowers_1796178283083.jpg',
'Chủ động chọn mức ngân sách từ 500k trở lên, T Flora cân đối số lượng hoa đẹp nhất.',
'Giỏ hoa để bàn Theo Ngân Sách Linh Hoạt giúp khách hàng dễ dàng sở hữu một giỏ hoa chỉn chu, đầy đặn đúng với số tiền dự kiến mà không phải băn khoăn về chi phí phát sinh. Chỉ cần chọn mức ngân sách từ năm trăm nghìn đồng trở lên và chia sẻ dịp tặng, đội ngũ T Flora sẽ tận dụng tối đa nguồn hoa tươi nhất tại xưởng trong ngày để phối thành giỏ hoa ấn tượng.

Ưu điểm của phương thức đặt theo ngân sách là thợ hoa có sự chủ động chọn những bông hoa đang độ đẹp nhất của mùa vụ hôm đó, nhờ vậy giỏ hoa thường có độ nở đều, kích thước hài hòa và giá trị thẩm mỹ cao hơn. Từng chi tiết từ giỏ mây, lá đệm đến thiệp chúc mừng đều được chuẩn bị cẩn thận.

Dịch vụ này rất được ưa chuộng khi khách hàng cần đặt hoa nhanh trong ngày cho dịp thăm hỏi, cảm ơn, mừng tân gia hoặc sinh nhật bất ngờ. Sau khi cắm xong, T Flora luôn gửi ảnh thật để quý khách kiểm tra trước khi giao đến tận tay người nhận.',
'contact',0,0,1,0,1,'in_stock'
FROM categories WHERE slug='theo-yeu-cau';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TY07','binh-hoa-nghe-thuat-phong-khach-cao-cap','Bình hoa Nghệ Thuật Phòng Khách Cao Cấp',id,'/assets/images/banner_fresh_flowers_1796178283083.jpg',
'Thiết kế bình gốm cao cấp phối hoa theo phong cách Ikebana hoặc hiện đại sang trọng.',
'Bình hoa Nghệ Thuật Phòng Khách Cao Cấp dành cho những không gian sống tinh tế, cần một tác phẩm hoa có đường nét phóng khoáng và giàu chiều sâu thị giác. Thay vì cắm dày đặc theo khối tròn truyền thống, thợ hoa T Flora áp dụng kỹ thuật tạo khoảng thở, phối hợp những cành hoa có dáng uốn tự nhiên cùng bình gốm thủ công men mờ sang trọng.

Tùy vào kích thước bàn console, bàn ăn hay kệ phòng khách của gia chủ, cửa hàng sẽ điều chỉnh chiều cao, độ tỏa và bảng màu sao cho hài hòa với màu sơn tường và ánh sáng nội thất. Các loài hoa được ưu tiên thường có tuổi thọ cao như lan hồ điệp cắt cành, hồng nhập, cúc mẫu đơn và cành lá nhiệt đới độc đáo.

Đây là món quà tặng tân gia, mừng nhà mới hoặc biếu gia đình có gu thẩm mỹ cao vô cùng ý nghĩa. T Flora hỗ trợ tư vấn qua ảnh không gian phòng khách của người nhận nếu có, đóng gói cố định chống xê dịch khi vận chuyển và chụp ảnh sản phẩm thật trước khi giao.',
'contact',0,0,1,1,1,'in_stock'
FROM categories WHERE slug='theo-yeu-cau';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TY08','combo-hoa-tuoi-va-trai-cay-thiet-ke-rieng','Combo Hoa & Trái Cây Thiết Kế Riêng',id,'/assets/images/banner_fruit_basket_1796178283332.jpg',
'Kết hợp bó hoa cầm tay riêng cùng giỏ trái cây nhập khẩu theo yêu cầu dịp lễ đặc biệt.',
'Combo Hoa & Trái Cây Thiết Kế Riêng mang lại sự trang trọng kép khi người nhận vừa được ôm trên tay bó hoa tươi thắm, vừa có giỏ trái cây nhập khẩu cao cấp để cả gia đình cùng thưởng thức. Nhiều khách hàng chọn hình thức tách đôi một bó hoa và một giỏ trái cây đồng bộ màu ruy băng cho các dịp ra mắt gia đình, chúc mừng lễ kỷ niệm hoặc tri ân đặc biệt.

T Flora phối hợp chặt chẽ bảng màu giấy gói hoa với tông nơ trên giỏ trái cây, tạo nên bộ đôi quà tặng có tính thẩm mỹ thống nhất và nổi bật. Quý khách có thể tự do chọn loại hoa yêu thích của người nhận và danh sách trái cây theo khẩu vị gia đình.

Dịch vụ giúp tiết kiệm thời gian tìm kiếm ở nhiều nơi mà vẫn đảm bảo cả hoa và quả đều đạt độ tươi ngon đồng đều trong cùng một lần giao hàng. Đội ngũ cửa hàng hỗ trợ viết hai thiệp riêng hoặc một thiệp chung chỉnh chu, chụp ảnh toàn bộ bộ quà gửi duyệt trước lúc xuất đơn. Nhờ đóng gói tách lớp vệ sinh, trái cây giữ trọn độ giòn ngọt mà không bị ám mùi giấy bọc.',
'contact',0,0,1,0,1,'in_stock'
FROM categories WHERE slug='theo-yeu-cau';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TY09','bo-hoa-size-lon-cau-hon-va-ky-niem','Bó hoa Size Lớn Cầu Hôn & Kỷ Niệm',id,'/assets/images/product_pink_roses_1796178282367.jpg',
'Bó hoa từ 50 đến 99 bông hồng thiết kế ấn tượng cho khoảnh khắc cầu hôn lãng mạn.',
'Bó hoa Size Lớn Cầu Hôn & Kỷ Niệm được tạo nên để trở thành điểm nhấn khó quên trong những khoảnh khắc trọng đại của tình yêu. Tùy theo thông điệp con số ý nghĩa như năm mươi bông hay chín mươi chín bông hồng tượng trưng cho tình cảm trọn vẹn lâu bền, thợ hoa của T Flora sẽ tỉ mỉ kết thành bó hoa khổ lớn cân đối và lộng lẫy.

Bó hoa lớn đòi hỏi kỹ thuật bó chắc tay, phân bổ đều trọng lượng để người tặng dễ dàng ôm nâng mà không làm gãy cuống hay dập cánh. Lớp giấy gói nhiều tầng mềm mại kết hợp cùng dải ruy băng lụa dài giúp bó hoa tỏa sáng rực rỡ trong không gian tiệc tối hay khung cảnh cầu hôn ngoài trời.

Quý khách có thể đặt trước để cửa hàng chọn đúng giống hồng đỏ nhung, hồng kem ohara hoặc hồng pastel nhập khẩu có bông to và hương thơm quyến rũ nhất. T Flora hỗ trợ giữ bí mật lịch giao, phối hợp giờ nhận chính xác từng phút theo kịch bản bất ngờ và chụp ảnh duyệt mẫu trước khi giao.',
'contact',0,0,1,1,1,'preorder'
FROM categories WHERE slug='theo-yeu-cau';

-- 7. HOA TỐT NGHIỆP (hoa-tot-nghiep): +8 sản phẩm (TN02 - TN09)
INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TN02','bo-hoa-tot-nghiep-huong-duong-anh-nang','Bó hoa Tốt Nghiệp Hướng Dương Ánh Nắng',id,'/assets/images/graduation_bouquet_1796181826471.jpg',
'Năm bông hướng dương nở đều phối baby trắng và giấy gói xanh navy thanh lịch.',
'Bó hoa Tốt Nghiệp Hướng Dương Ánh Nắng mang sắc vàng rực rỡ của hoa hướng dương kết hợp cùng giấy gói xanh navy viền kem, tạo nên vẻ ngoài cực kỳ hài hòa khi chụp ảnh cùng bộ lễ phục cử nhân. Năm bông hướng dương vươn cao tượng trưng cho tương lai tươi sáng, ý chí kiên định và lời chúc thành công trên chặng đường sự nghiệp mới.

Bên cạnh sắc vàng chủ đạo, T Flora điểm thêm hoa baby trắng li ti và lá bạc tạo sự mềm mại, giúp bó hoa không bị cứng mà vẫn giữ được nét trẻ trung năng động của tuổi đôi mươi. Phần tay cầm được bọc gọn gàng để tân cử nhân dễ ôm trọn cả buổi chụp hình kỷ yếu ngoài trời nắng nhẹ.

Sản phẩm rất phù hợp tặng bạn thân, anh chị em hoặc người yêu trong ngày lễ nhận bằng tốt nghiệp đại học, cao đẳng. T Flora tặng kèm thiệp chúc mừng nhỏ xinh và giao nhanh tới cổng trường đại học hoặc địa điểm tổ chức lễ đúng giờ hẹn của quý khách. Phần gốc hoa được giữ ẩm sẵn để giữ cánh hướng dương rạng rỡ suốt nhiều giờ chụp ảnh kỷ yếu.',
'fixed',480000,450000,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-tot-nghiep';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TN03','bo-hoa-tot-nghiep-tulip-tuong-lai-moi','Bó hoa Tốt Nghiệp Tulip Tương Lai Mới',id,'/assets/images/graduation_bouquet_1796181826471.jpg',
'Hoa hướng dương phối cẩm tú cầu và hoa phụ tông vàng kem hiện đại, lên hình nổi bật.',
'Bó hoa Tốt Nghiệp Tulip Tương Lai Mới là mẫu thiết kế mới đầy sức sống dành cho lễ tốt nghiệp của các bạn trẻ yêu phong cách Hàn Quốc hiện đại. Sự kết hợp giữa những bông hoa sắc vàng ấm áp, cẩm tú cầu nhẹ nhàng và lá xanh thanh mảnh mang lại tổng thể tươi sáng, rạng ngời trong mọi bức ảnh kỷ niệm cùng gia đình và thầy cô.

Thợ hoa của T Flora chú trọng xử lý độ thoáng giữa các tầng hoa và chọn chất liệu giấy gói bóng mờ chống nhăn tốt, hạn chế bị nhàu khi di chuyển giữa nhiều khu vực chụp hình trong khuôn viên trường. Phần gốc hoa được giữ ẩm tốt giúp cánh hoa không bị héo dù buổi lễ diễn ra suốt nhiều giờ.

Mẫu hoa phù hợp cho cả bạn nam lẫn bạn nữ tốt nghiệp cử nhân, thạc sĩ hoặc hoàn thành khóa đào tạo quan trọng. Quý khách được tặng kèm thiệp chúc mừng viết sẵn lời chúc ý nghĩa và có thể đặt giao sớm ngay từ buổi sáng để kịp giờ khai mạc lễ trao bằng. Đội ngũ cửa hàng luôn chụp ảnh thành phẩm trước khi xuất kho để quý khách hoàn toàn yên tâm.',
'fixed',560000,0,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-tot-nghiep';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TN04','bo-hoa-tot-nghiep-bong-nho-tinh-te','Bó hoa Tốt Nghiệp Bông Nhỏ Tinh Tế',id,'/assets/images/graduation_bouquet_1796181826471.jpg',
'Một bông hướng dương lớn điểm cúc tana và giấy kraft mộc mạc, gọn nhẹ dễ cầm.',
'Bó hoa Tốt Nghiệp Bông Nhỏ Tinh Tế được thiết kế nhỏ gọn với mức chi phí hợp lý nhưng vẫn đầy đủ sự chỉn chu và đẹp mắt để chúc mừng bạn bè trong ngày ra trường. Tâm điểm là một bông hướng dương to tròn rực rỡ được bao bọc bởi vòng hoa cúc tana trắng xinh xắn và lá bạc tươi mát.

Ưu điểm lớn của mẫu bó gọn là sự nhẹ nhàng, giúp người nhận thoải mái cầm tay suốt cả buổi lễ mà không bị vướng víu khi lên sân khấu nhận bằng hay di chuyển chụp ảnh cùng nhiều nhóm bạn. Lớp giấy kraft mộc mạc phối ruy băng kem mang lại nét đẹp thanh lịch, rất hợp với sinh viên.

Sản phẩm thường được các nhóm bạn cùng lớp, câu lạc bộ hoặc người thân đặt số lượng nhiều để tặng đồng loạt trong mùa tốt nghiệp. T Flora luôn đảm bảo từng bó hoa nhỏ đều tươi tắn, kèm thiệp ghi lời chúc riêng và chụp ảnh xác nhận trước khi giao hàng. Sau khi mang về nhà, tân cử nhân chỉ cần cắt nhẹ gốc và cắm vào ly nước sạch để hoa nở đẹp thêm nhiều ngày.',
'fixed',290000,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-tot-nghiep';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TN05','bo-hoa-tot-nghiep-hong-cam-nhiet-huyet','Bó hoa Tốt Nghiệp Hồng Cam Nhiệt Huyết',id,'/assets/images/banner_fresh_flowers_1796178283083.jpg',
'Phối hướng dương, hồng cam spirit và hoa đồng tiền tượng trưng cho tuổi trẻ bứt phá.',
'Bó hoa Tốt Nghiệp Hồng Cam Nhiệt Huyết mang bảng màu ấm nóng tràn đầy khát vọng tuổi trẻ, kết hợp giữa hoa hướng dương vươn sáng và hoa hồng cam spirit rực rỡ. Gam màu cam vàng phối cùng lớp giấy gói kem nâu tạo cảm giác nổi bật mạnh mẽ trên nền áo choàng tốt nghiệp màu đen hoặc xanh đậm truyền thống.

T Flora lựa chọn những bông hoa thân cứng cáp, cánh dày và xử lý dưỡng ẩm kỹ phần gốc để bó hoa giữ được vẻ tươi tắn suốt từ sáng đến chiều. Từng lớp giấy gói được xếp nếp tạo độ phồng sang trọng, giúp bó hoa trông đầy đặn và ấn tượng trong những khung hình lưu niệm cùng gia đình.

Mẫu hoa rất thích hợp để bố mẹ, anh chị hoặc người yêu tặng tân cử nhân, tân kỹ sư trong ngày đánh dấu cột mốc bước vào đời. T Flora hỗ trợ gắn thêm tag chúc mừng tốt nghiệp xinh xắn, ghi thiệp tay cẩn thận và giao tận địa điểm tổ chức lễ đúng khung giờ hẹn. Ngoài ra, túi xách đựng hoa đồng bộ giúp người nhận dễ dàng mang về sau buổi lễ.',
'fixed',620000,580000,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-tot-nghiep';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TN06','bo-hoa-tot-nghiep-baby-va-gau-bong','Bó hoa Tốt Nghiệp Baby & Gấu Cử Nhân',id,'/assets/images/graduation_bouquet_1796181826471.jpg',
'Hướng dương và hoa baby trắng phối gấu bông đội mũ cử nhân làm kỷ niệm lâu dài.',
'Bó hoa Tốt Nghiệp Baby & Gấu Cử Nhân là món quà đáng yêu kết hợp giữa hoa tươi rạng rỡ và chú gấu bông nhỏ đội mũ tốt nghiệp làm kỷ niệm lưu giữ lâu dài. Sắc vàng của hướng dương hòa cùng hoa baby trắng bồng bềnh tạo nên phông nền ngọt ngào tôn lên chú gấu cử nhân ở trung tâm bó hoa.

Sau buổi lễ tốt nghiệp, người nhận vẫn có thể giữ lại chú gấu cử nhân như một vật kỷ niệm đáng nhớ của thời sinh viên bên cạnh những tấm ảnh rạng rỡ. T Flora sử dụng giấy gói hai lớp tông pastel hoặc xanh than thanh lịch, thắt nơ lụa mềm mại và đóng gói gọn gàng dễ cầm tay.

Đây là món quà được các bạn học sinh, sinh viên và phụ huynh yêu thích khi tặng tân cử nhân nữ hoặc bạn thân trong ngày ra trường. T Flora luôn kiểm tra kỹ độ chắc chắn khi cố định gấu bông vào bó hoa, tặng kèm thiệp chúc mừng miễn phí và gửi ảnh sản phẩm thực tế trước khi giao. Hoa baby sau buổi lễ có thể treo ngược nơi khô ráo để trưng khô làm kỷ niệm rất đẹp.',
'fixed',590000,0,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-tot-nghiep';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TN07','bo-hoa-tot-nghiep-pastel-ngot-ngao','Bó hoa Tốt Nghiệp Pastel Ngọt Ngào',id,'/assets/images/product_pink_roses_1796178282367.jpg',
'Hồng phấn phối hướng dương mini và hoa baby dành riêng cho các bạn nữ thích nét dịu dàng.',
'Bó hoa Tốt Nghiệp Pastel Ngọt Ngào dành cho những cô nàng tân cử nhân yêu vẻ đẹp dịu dàng nhưng vẫn muốn có sắc tươi sáng của ngày tốt nghiệp. T Flora khéo léo phối hoa hồng phấn ngọt ngào cùng hướng dương mini cánh mảnh và hoa baby trắng, tạo nên bảng màu chuyển sắc mềm mại vô cùng nịnh mắt.

Lớp giấy gói tông hồng sữa phối trắng mờ giúp khuôn mặt người nhận trở nên sáng bừng và hài hòa khi chụp ảnh chân dung. Dù mang sắc thái nhẹ nhàng, bó hoa vẫn giữ được sự chắc chắn và phom dáng gọn gàng nhờ kỹ thuật bó nhiều lớp cẩn thận từ thợ hoa.

Sản phẩm rất thích hợp để bạn trai, hội bạn thân hoặc gia đình gửi tặng tân cử nhân nữ trong ngày lễ nhận bằng. Khi đặt tại T Flora, mỗi bó hoa đều đi kèm thiệp chúc mừng viết tay, gói giữ ẩm cho gốc hoa và cam kết giao đúng giờ hẹn tại trường học hoặc nhà riêng. Trước giờ xuất đơn, nhân viên luôn gửi ảnh thật dưới ánh sáng tự nhiên để bạn duyệt kỹ từng nhành hoa và ruy băng.',
'fixed',540000,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-tot-nghiep';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TN08','bo-hoa-tot-nghiep-tan-thac-si-trang-trong','Bó hoa Tốt Nghiệp Tân Thạc Sĩ Trang Trọng',id,'/assets/images/banner_fresh_flowers_1796178283083.jpg',
'Bó hoa kích thước lớn phối hướng dương, lan và hồng kem sang trọng cho lễ nhận bằng cao học.',
'Bó hoa Tốt Nghiệp Tân Thạc Sĩ Trang Trọng được thiết kế với quy mô đầy đặn và nét chững chạc hơn, phù hợp chúc mừng cột mốc bảo vệ luận văn thành công hay lễ trao bằng thạc sĩ, tiến sĩ. Sự kết hợp giữa hoa hướng dương lớn, hoa hồng kem thanh lịch và nhành hoa phụ cao cấp mang lại vẻ bề thế, tri ân nỗ lực học tập bền bỉ.

Thợ hoa của T Flora chọn tông giấy gói nâu kem hoặc xanh rêu sang trọng kết hợp ruy băng lụa bản rộng, giúp tổng thể vừa lịch sự khi trao tặng thầy cô, đồng nghiệp, vừa nổi bật khi chụp ảnh tập thể. Bó hoa có khả năng giữ nước tốt suốt nhiều giờ tại hội trường lễ tốt nghiệp.

Sản phẩm phù hợp cho gia đình, cơ quan hoặc bạn bè đồng nghiệp gửi lời chúc mừng trang trọng nhất đến người nhận. T Flora nhận giao sớm trước giờ làm lễ, hỗ trợ in băng rôn nhỏ hoặc thiệp chúc mừng chỉn chu và gửi ảnh hoàn thiện trước khi giao. Từng bông hoa đều được tuyển lựa mới trong ngày để đảm bảo độ tươi rạng rỡ suốt lễ vinh danh.',
'fixed',780000,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-tot-nghiep';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TN09','combo-hoa-tot-nghiep-dat-nhom-theo-lop','Combo Hoa Tốt Nghiệp Đặt Nhóm Theo Lớp',id,'/assets/images/graduation_bouquet_1796181826471.jpg',
'Nhận thiết kế đồng loạt nhiều bó hoa tốt nghiệp đồng bộ màu sắc với ngân sách ưu đãi.',
'Combo Hoa Tốt Nghiệp Đặt Nhóm Theo Lớp là dịch vụ hỗ trợ các tập thể lớp, câu lạc bộ sinh viên hoặc nhóm bạn thân cần đặt từ năm bó hoa trở lên trong cùng ngày lễ tốt nghiệp. Việc đặt theo nhóm giúp đồng bộ phong cách bó hoa khi chụp ảnh tập thể, đồng thời tối ưu chi phí cho từng thành viên mà vẫn giữ nguyên độ tươi đẹp và chỉn chu.

T Flora tư vấn nhiều mức ngân sách từ bó hoa hướng dương một bông gọn nhẹ đến bó nhiều bông phối hoa phụ bắt mắt. Cửa hàng có thể chuẩn bị sẵn danh sách tên người nhận trên từng tấm thiệp nhỏ để ban đại diện lớp dễ dàng phân phát ngay tại sân trường mà không bị nhầm lẫn.

Dịch vụ nhận đặt trước và báo giá chi tiết theo số lượng thực tế. Đội ngũ giao hàng của T Flora giao tận cổng trường đúng giờ hẹn buổi sáng sớm, đóng gói vào thùng gọn gàng giúp giữ phom hoa an toàn cho đến lúc trao tay từng tân cử nhân. Đặt sớm theo nhóm còn giúp tối ưu ngân sách đáng kể và dễ dàng tùy chỉnh màu ruy băng đồng bộ cùng khoa ngành.',
'contact',0,0,1,0,1,'preorder'
FROM categories WHERE slug='hoa-tot-nghiep';

-- 8. HOA VIẾNG (hoa-vieng): +8 sản phẩm (HV02 - HV09)
INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HV02','ke-hoa-vieng-trang-thanh-khiet-hai-tang','Kệ hoa Viếng Trắng Thanh Khiết Hai Tầng',id,'/assets/images/condolence_wreath_1796181827339.jpg',
'Kệ hai tầng phối hoa cúc trắng, ly trắng và hồng trắng trang nghiêm kèm băng rôn chia buồn.',
'Kệ hoa Viếng Trắng Thanh Khiết Hai Tầng được thiết kế với bố cục cân xứng và trang nghiêm, thể hiện lòng thành kính sâu sắc trước sự ra đi của người đã khuất và lời sẻ chia chân thành tới gia quyến. Toàn bộ kệ sử dụng tông trắng chủ đạo từ hoa cúc trắng thanh tao, hoa ly trắng thơm dịu và hồng trắng tinh khôi, xen kẽ cùng lá xanh sẫm trang trọng.

Thợ hoa của T Flora xử lý hoa mới cắt trong ngày, cắm chắc chắn trên cốt xốp lớn ngậm đủ nước để kệ hoa giữ được vẻ trang nghiêm trong suốt nhiều ngày diễn ra tang lễ. Phần chân kệ phủ lụa trắng hoặc đen lịch sự, giúp tổng thể hài hòa với không khí trang trọng của nhà tang lễ hay tư gia.

Mỗi kệ hoa đều được hỗ trợ in băng rôn chia buồn chuẩn mực theo đúng xưng hô và phong tục từng vùng miền. T Flora ưu tiên giao nhanh đúng giờ lễ viếng và gửi hình ảnh thực tế tại nơi nhận để gia đình hoặc đơn vị gửi viếng hoàn toàn yên tâm. Đội ngũ giao hàng có kinh nghiệm sắp đặt nhẹ nhàng, tôn trọng sự trang nghiêm của tang lễ.',
'contact',0,0,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-vieng';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HV03','vong-hoa-vieng-lan-ho-diep-trang-trang-nghiem','Vòng hoa Viếng Lan Hồ Điệp Trắng Trang Nghiêm',id,'/assets/images/condolence_wreath_1796181827339.jpg',
'Vòng hoa tròn kết hợp lan hồ điệp trắng, hồng trắng và cúc mẫu đơn thanh lịch.',
'Vòng hoa Viếng Lan Hồ Điệp Trắng Trang Nghiêm là mẫu hoa chia buồn cao cấp mang thông điệp tiễn biệt nhẹ nhàng, thanh thản và kính trọng. Thiết kế dạng vòng tròn truyền thống kết hợp những cành lan hồ điệp trắng mềm mại rủ tự nhiên cùng hoa hồng trắng, cúc mẫu đơn trắng và tán lá xanh trầm ấm.

Lan hồ điệp nổi tiếng với độ bền cao và dáng hoa thanh cao, giúp vòng hoa giữ nguyên vẻ trang trọng suốt thời gian lễ tang dù đặt trong sảnh lớn hay khu vực có máy lạnh. Từng chi tiết gắn kết trên vòng hoa được gia cố cẩn thận, đảm bảo không rơi rụng trong quá trình di chuyển.

Mẫu vòng hoa này thường được cơ quan, doanh nghiệp, đối tác hoặc gia đình thông gia lựa chọn để bày tỏ sự kính trọng đặc biệt. Đội ngũ T Flora tư vấn chuẩn xác nội dung chữ trên dải băng rôn chia buồn, hỗ trợ giao đúng khung giờ viếng và gửi ảnh xác nhận đầy đủ. Toàn bộ hoa đều được tuyển mới trong ngày và bảo quản cẩn thận trong phòng mát trước lúc vận chuyển đến nơi hành lễ.',
'contact',0,0,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-vieng';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HV04','ke-hoa-vieng-tim-trang-an-ui-sau-sac','Kệ hoa Viếng Tím Trắng An Ủi Sâu Sắc',id,'/assets/images/condolence_wreath_1796181827339.jpg',
'Phối lan thái tím, cúc trắng và hoa hồng trắng gửi lời phân ưu trang trọng đến gia đình.',
'Kệ hoa Viếng Tím Trắng An Ủi Sâu Sắc sử dụng sự hòa quyện dịu nhẹ giữa sắc trắng tinh khiết và sắc tím trầm lắng, tượng trưng cho niềm thương tiếc khôn nguôi và sự kính trọng sâu sắc. Thiết kế gồm hoa lan thái tím vươn mềm mại kết hợp cùng cúc trắng, hoa ly và hoa hồng trắng được sắp đặt ngay ngắn trên khung kệ chắc chắn.

Gam màu tím trắng phù hợp với hầu hết các nghi thức tang lễ truyền thống lẫn hiện đại, mang đến cảm giác trang nhã, không quá lạnh lẽo nhưng vẫn giữ trọn sự tôn nghiêm cần thiết. Lá xanh đệm được lựa chọn kỹ với độ tươi bóng tự nhiên giúp kệ hoa cân đối và bền đẹp.

T Flora hỗ trợ kiểm tra kỹ chính tả tên người mất, tên tập thể viếng và lời chia buồn trên băng rôn trước khi in. Cửa hàng luôn ưu tiên xử lý nhanh các đơn hoa viếng khẩn cấp, giao đúng thời gian tổ chức lễ viếng và gửi hình ảnh hoàn thiện cho người đặt kiểm chứng. Kệ hoa được vận chuyển bằng xe chuyên dụng giúp giữ nguyên bố cục khi tới nơi.',
'fixed',1250000,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-vieng';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HV05','ke-hoa-vieng-vang-trang-kinh-trong','Kệ hoa Viếng Vàng Trắng Kính Trọng',id,'/assets/images/condolence_wreath_1796181827339.jpg',
'Tông vàng nhạt và trắng trang nhã phù hợp viếng người lớn tuổi theo phong tục Á Đông.',
'Kệ hoa Viếng Vàng Trắng Kính Trọng được thiết kế theo phong tục truyền thống dành riêng cho lễ tang của người lớn tuổi, người cao niên đáng kính trong gia tộc hoặc cộng đồng. Sự kết hợp giữa cúc vàng, hồng kem nhạt và cúc trắng mang ý nghĩa tri ân một đời phúc đức viên mãn và cầu chúc hương linh an yên.

Thợ hoa của T Flora sắp xếp các cụm hoa theo hình khối vững chãi, không sử dụng màu sắc quá sặc sỡ mà tập trung vào sắc vàng dịu kết hợp trắng kem trang nhã. Phần khung kệ được bọc vải trắng sạch sẽ, đi kèm dải băng rôn nền đen chữ trắng hoặc nền trắng chữ đen trang nghiêm.

Sản phẩm rất phù hợp khi con cháu ở xa, bạn bè đồng hương hoặc đại diện cơ quan gửi vòng hoa phúng điếu. T Flora cam kết sử dụng hoa tươi mới, giao hàng tận nơi trang trọng và chụp ảnh kệ hoa đặt tại khu vực lễ tang gửi lại cho quý khách. Phần chân kệ chắc chắn và cốt xốp ẩm giúp hoa giữ độ tươi trang nghiêm nhiều ngày liên tiếp.',
'fixed',1350000,0,1,0,0,'in_stock'
FROM categories WHERE slug='hoa-vieng';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HV06','vong-hoa-vieng-cuc-hoa-thanh-tao','Vòng hoa Viếng Cúc Họa Thanh Tao',id,'/assets/images/condolence_wreath_1796181827339.jpg',
'Thiết kế kệ đơn gọn gàng tông trắng xanh phù hợp không gian lễ tang tại tư gia.',
'Vòng hoa Viếng Cúc Họa Thanh Tao có kiểu dáng kệ một tầng gọn gàng nhưng vẫn đầy đủ sự trang nghiêm, rất phù hợp đặt tại những không gian lễ tang tổ chức ở tư gia, ngõ hẻm hoặc sảnh nhà tang lễ có diện tích vừa phải. Hoa cúc trắng, hoa hồng trắng và lá xanh được cắm đều tay tạo thành vòng tròn hoặc hình giọt nước thanh thoát.

Nhờ trọng lượng vừa phải và chân kệ vững vàng, việc sắp xếp vị trí trong khu vực hành lễ trở nên dễ dàng mà không làm che khuất lối đi của khách viếng. Phần xốp giữ ẩm được xử lý kỹ giúp hoa giữ độ tươi lâu trong điều kiện thời tiết nóng ẩm.

Đây là lựa chọn trang nhã với mức chi phí hợp lý cho cá nhân, nhóm bạn bè đồng nghiệp hoặc hàng xóm láng giềng gửi lời chia buồn. T Flora hỗ trợ chuẩn bị băng rôn in rõ ràng, giao nhanh trong ngày và gửi ảnh thực tế để người gửi xác nhận. Nhờ kiểu dáng gọn gàng, vòng hoa dễ dàng di chuyển vào vị trí trang trọng bên trong sảnh viếng.',
'fixed',950000,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-vieng';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HV07','gio-hoa-vieng-de-ban-chia-buon','Giỏ hoa Viếng Để Bàn Chia Buồn',id,'/assets/images/condolence_wreath_1796181827339.jpg',
'Giỏ hoa nhỏ tông trắng dịu nhẹ đặt bàn thờ hoặc gửi chia buồn riêng tới gia quyến.',
'Giỏ hoa Viếng Để Bàn Chia Buồn là giải pháp tinh tế khi bạn muốn gửi lời hỏi thăm, chia buồn riêng tư đến gia đình người quen sau lễ tang hoặc đặt trực tiếp trên bàn lễ tại nhà riêng. Giỏ hoa được phối từ cúc trắng, hồng trắng, cát tường trắng và lá bạc nhẹ nhàng, không quá cồng kềnh nhưng vẫn thể hiện trọn vẹn tấm lòng thành kính.

Vì được cắm sẵn trong giỏ mây chắc chắn với cốt xốp giữ nước, gia đình có thể đặt trang trọng bên bàn thờ gia tiên hoặc khu vực tiếp khách viếng mà không cần tìm bình cắm. Một tấm thiệp chia buồn nhỏ gọn viết lời phân ưu chân thành được gắn khéo léo cạnh giỏ hoa.

Sản phẩm phù hợp cho các trường hợp viếng muộn, gửi lời chia buồn đến gia đình đồng nghiệp hoặc các nghi lễ tưởng niệm, giỗ đầu trang trọng. T Flora đảm bảo hoa tươi sạch, giao đúng giờ hẹn và chụp ảnh gửi khách hàng xem trước. Gia quyến chỉ cần châm thêm ít nước sạch vào xốp mỗi hai ngày để giỏ hoa luôn giữ vẻ thanh tịnh dài lâu.',
'fixed',680000,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-vieng';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HV08','ke-hoa-vieng-cong-giao-thanh-gia','Kệ hoa Viếng Công Giáo Thanh Nhã',id,'/assets/images/condolence_wreath_1796181827339.jpg',
'Thiết kế dáng thánh giá hoặc tông trắng tím trang trọng theo nghi thức tang lễ Công Giáo.',
'Kệ hoa Viếng Công Giáo Thanh Nhã được T Flora thiết kế riêng theo đúng nghi thức và biểu tượng trang trọng của tang lễ Công Giáo. Hoa trắng và hoa tím nhạt được kết tạo dáng cân đối hoặc dáng thánh giá trang nghiêm trên khung kệ vững chãi, mang thông điệp cầu nguyện linh hồn người đã khuất sớm về nơi bình an vĩnh cửu.

Đội ngũ thợ hoa sử dụng các loài hoa có độ bền tốt như lan hồ điệp trắng, hoa cúc trắng, hoa hồng trắng và lan thái tím, kết hợp lá xanh sẫm để làm nổi bật từng đường nét thanh khiết. Băng rôn chia buồn được tư vấn câu chữ phù hợp theo truyền thống Công Giáo như "Thành Kính Phân Ưu" hay "Kính Viếng".

T Flora có kinh nghiệm giao hoa trực tiếp tại nhà thờ, giáo xứ và nhà tang lễ theo đúng khung giờ thánh lễ an táng. Quý khách sẽ nhận được hình ảnh thành phẩm hoàn thiện trước khi giao và ảnh xác nhận tại địa điểm hành lễ. Mỗi chi tiết từ màu vải quấn khung đến dải chữ chia buồn đều được kiểm tra kỹ nhằm đảm bảo sự tôn nghiêm tuyệt đối.',
'contact',0,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-vieng';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HV09','bo-hoa-vieng-cam-tay-trang-trong','Bó hoa Viếng Cầm Tay Trang Trọng',id,'/assets/images/condolence_wreath_1796181827339.jpg',
'Bó hoa ly trắng hoặc cúc trắng gói giấy đen kem tối giản dành cho khách đi viếng trực tiếp.',
'Bó hoa Viếng Cầm Tay Trang Trọng được chuẩn bị dành riêng cho khách hàng trực tiếp đến dự lễ tang hoặc lễ tưởng niệm tại nghĩa trang muốn tự tay dâng hoa. Bó hoa kết hợp giữa hoa ly trắng thơm dịu, hoa hồng trắng và cúc trắng thanh tao, gói bằng giấy lụa mờ tông trắng ngà hoặc xám tro tối giản.

Kiểu dáng bó gọn tay giúp người đi viếng dễ dàng mang theo trong suốt hành trình di chuyển và đặt lên khu vực dâng hoa một cách trang trọng, gọn gàng. Cuống hoa được bọc bông ẩm kín đáo giúp hoa giữ độ tươi tắn cả ngày mà không làm ướt trang phục của người cầm.

Mẫu hoa phù hợp khi đi viếng cá nhân, tham dự lễ tưởng niệm, tảo mộ hoặc gửi lời chia buồn trực tiếp tới gia quyến. T Flora hỗ trợ gắn kèm thiệp chia buồn nhỏ trang nhã, chuẩn bị nhanh theo khung giờ hẹn và gửi ảnh trước lúc giao. Tất cả hoa đều được tỉa sạch gai và lá dập, mang lại sự chỉn chu, thanh khiết trong từng nhành hoa dâng kính tới người đã khuất.',
'fixed',450000,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-vieng';

-- 9. HOA LAN (hoa-lan): +8 sản phẩm (HL02 - HL09)
INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HL02','chau-lan-ho-diep-trang-5-canh-thanh-cao','Chậu Lan Hồ Điệp Trắng 5 Cành Thanh Cao',id,'/assets/images/orchid_pot_1796181827277.jpg',
'Năm cành lan hồ điệp trắng bông đại ghép chậu gốm men sứ kèm tiểu cảnh xanh.',
'Chậu Lan Hồ Điệp Trắng 5 Cành Thanh Cao là lựa chọn hài hòa giữa kích thước vừa vặn và vẻ đẹp sang trọng, rất dễ đặt tại bàn tiếp khách, kệ tivi phòng khách hoặc quầy lễ tân công ty. Năm cành lan hồ điệp trắng Đà Lạt loại một có đường kính bông lớn, cánh dày mịn và chuỗi nụ đầu cành tiếp tục bung nở đều đặn trong suốt bốn đến sáu tuần.

Thợ hoa của T Flora ghép năm cành lan hướng về một mặt hoặc tỏa đều duyên dáng trong chậu gốm sứ trắng cao cấp, bên dưới phối thêm cây xanh tiểu cảnh, rêu giữ ẩm và nơ lụa đồng điệu. Con số năm cành trong phong thủy còn tượng trưng cho sự cân bằng ngũ hành và phúc lộc vững bền.

Sản phẩm rất phù hợp tặng tân gia, chúc mừng sinh nhật người lớn tuổi, mừng khai trương hoặc tri ân khách hàng thân thiết. T Flora đi kèm hướng dẫn tưới nước đơn giản tại nhà, bảng chúc mừng in rõ đẹp và xe giao hàng chuyên dụng giúp chậu lan nguyên vẹn tuyệt đối. Nếu đặt ở nơi thoáng mát tránh gió máy lạnh thổi trực tiếp, hoa có thể bền tới sáu tuần.',
'fixed',1450000,1380000,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-lan';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HL03','chau-lan-ho-diep-vang-tai-loc-8-canh','Chậu Lan Hồ Điệp Vàng Tài Lộc 8 Cành',id,'/assets/images/orchid_pot_1796181827277.jpg',
'Tám cành lan hồ điệp vàng rực rỡ ghép chậu sứ cao cấp mang ý nghĩa phát đạt, sung túc.',
'Chậu Lan Hồ Điệp Vàng Tài Lộc 8 Cành mang sắc vàng vương giả rực rỡ, từ lâu đã trở thành món quà chúc mừng kinh doanh và lễ Tết được giới doanh nhân đặc biệt ưa chuộng. Tám cành lan khỏe khoắn ghép thành ba tầng cao thấp hài hòa tượng trưng cho phát đạt, thịnh vượng và may mắn nối dài.

Từng cành lan được T Flora kiểm tra kỹ phần rễ khỏe, lá xanh mướt và mật độ bông dày từ gốc lên ngọn để đảm bảo thời gian chưng hoa kéo dài hơn một tháng. Chậu gốm sứ dáng cao màu trắng kem làm nền giúp sắc vàng của cánh hoa lan càng trở nên nổi bật trong không gian sảnh lớn.

Món quà lý tưởng dành cho dịp khai trương văn phòng mới, mừng thăng chức, biếu đối tác đầu năm mới hoặc mừng thọ gia đình. Quý khách được hỗ trợ gắn bảng chúc mừng sang trọng, thắt nơ đỏ may mắn và nhận hình ảnh thực tế từng góc cạnh chậu lan trước lúc giao hàng. Sau khi hết đợt hoa, chủ nhà có thể chăm lại cành lan để tiếp tục ra hoa vụ sau.',
'fixed',2250000,0,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-lan';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HL04','chau-lan-ho-diep-tim-hong-quy-phai','Chậu Lan Hồ Điệp Tím Hồng Quý Phái',id,'/assets/images/orchid_pot_1796181827277.jpg',
'Sắc tím hồng đằm thắm ghép chậu sứ nghệ thuật, quà tặng tinh tế cho mẹ và sếp nữ.',
'Chậu Lan Hồ Điệp Tím Hồng Quý Phái chinh phục ánh nhìn bằng sắc tím hồng ngọt ngào, sang trọng và đầy nữ tính. Khác với sắc vàng rực rỡ hay trắng tinh khôi, lan hồ điệp tím hồng mang vẻ đẹp ấm áp, đằm thắm và gợi cảm giác gần gũi trong không gian sống hiện đại.

T Flora lựa chọn những cành lan có bông nở đều, vân cánh sắc nét và phối cùng lá xanh tiểu cảnh, đá cuội trang trí để tạo nên một khu vườn mini sống động bên trong chậu gốm cao cấp. Nếu đặt tại nơi thoáng mát tránh ánh nắng trực tiếp và tưới lượng nước vừa phải vào gốc mỗi tuần hai lần, hoa có thể bền đẹp suốt nhiều tuần liền.

Mẫu chậu lan này rất thích hợp để làm quà sinh nhật mẹ, chúc mừng ngày Phụ nữ, tặng sếp nữ hoặc mừng tân gia gia đình trẻ. T Flora luôn đính kèm thiệp chúc mừng chỉn chu, bảng tên trang nhã và đảm bảo vận chuyển nhẹ nhàng tận tay người nhận. Từng chậu gốm đều được bọc lót cẩn thận giúp không gian trưng bày luôn sạch sẽ và sang trọng.',
'fixed',1550000,0,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-lan';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HL05','chau-lan-ho-diep-mini-de-ban-lam-viec','Chậu Lan Hồ Điệp Mini Để Bàn Làm Việc',id,'/assets/images/orchid_pot_1796181827277.jpg',
'Ba cành lan hồ điệp mini nhỏ xinh đặt gọn trên bàn làm việc hoặc kệ sách văn phòng.',
'Chậu Lan Hồ Điệp Mini Để Bàn Làm Việc mang lại nét chấm phá thanh tao và thư giãn cho góc làm việc cá nhân, bàn học hay quầy thu ngân nhỏ. Thay vì những chậu lan cỡ lớn chiếm nhiều diện tích, ba cành lan hồ điệp mini với chuỗi hoa nhỏ nhắn dày bông được ghép gọn trong chiếc chậu gốm thanh lịch, dễ dàng đặt ở mọi góc bàn.

Dù kích thước nhỏ gọn, hoa lan mini vẫn sở hữu độ bền đáng nể kéo dài từ ba đến năm tuần nếu được đặt ở phòng có ánh sáng gián tiếp và giữ ẩm rễ nhẹ nhàng. Sự hiện diện của chậu lan tươi giúp giảm căng thẳng trong giờ làm việc và tạo cảm giác tươi mới mỗi ngày.

Sản phẩm rất phù hợp làm quà tặng đồng nghiệp, chúc mừng nhận việc mới, tri ân giáo viên hoặc tự thưởng cho góc làm việc tại nhà. T Flora hỗ trợ viết thiệp nhỏ xinh, hướng dẫn chăm sóc chi tiết và giao hàng an toàn trong ngày. Chỉ cần tưới lượng nước nhỏ vào phần rễ mỗi tuần một đến hai lần là chậu lan luôn xanh tốt.',
'fixed',890000,840000,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-lan';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HL06','chau-lan-ho-diep-phoi-hai-mau-truyen-thong','Chậu Lan Hồ Điệp Phối Hai Màu Sang Trọng',id,'/assets/images/orchid_pot_1796181827277.jpg',
'Kết hợp hài hòa giữa lan hồ điệp trắng và tím hoặc vàng trong chậu gốm thuyền nghệ thuật.',
'Chậu Lan Hồ Điệp Phối Hai Màu Sang Trọng mang lại hiệu ứng tương phản tinh tế khi ghép hai sắc hoa bổ trợ lẫn nhau trong cùng một chậu gốm dáng thuyền hoặc dáng tròn thấp. Sự đan xen giữa sắc trắng tinh khôi ở tầng trên và sắc tím hồng hoặc vàng dịu ở tầng dưới tạo nên chiều sâu nghệ thuật bắt mắt từ mọi góc nhìn.

Đội ngũ thợ hoa của T Flora cân chỉnh hướng mặt hoa đồng đều, uốn ty cố định mềm mại để các cành lan vươn cong duyên dáng mà không bị gãy gập. Lớp tiểu cảnh xanh mướt ở gốc chậu giúp che kín bầu rễ và giữ độ ẩm tự nhiên tốt hơn.

Thiết kế phù hợp để trưng bày ở phòng khách rộng, sảnh chờ khách sạn, văn phòng đại diện hoặc làm quà chúc mừng lễ khai trương, tân gia. Khách hàng được tùy chọn số cành và cặp màu yêu thích, kèm bảng tên chúc mừng trang trọng và ảnh duyệt thực tế trước khi giao. Nhờ kỹ thuật ghép giữ ẩm tốt, chậu lan thích nghi nhanh với không gian điều hòa công sở và giữ bông tươi lâu.',
'contact',0,0,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-lan';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HL07','chau-lan-ho-diep-thien-than-12-canh','Chậu Lan Hồ Điệp Đại Cát 12 Cành',id,'/assets/images/orchid_pot_1796181827277.jpg',
'Chậu lan cỡ lớn mười hai cành bề thế dành cho sảnh tòa nhà, lễ khánh thành và đối tác lớn.',
'Chậu Lan Hồ Điệp Đại Cát 12 Cành là tác phẩm hoa lan quy mô lớn, tỏa sáng đầy uy nghi tại sảnh chính tòa nhà, hội trường sự kiện hay phòng khách biệt thự sang trọng. Mười hai cành lan hồ điệp loại tuyển chọn được sắp đặt thành nhiều tầng lớp bề thế, tượng trưng cho mười hai tháng trong năm đều thuận lợi, viên mãn và phát đạt.

Mỗi cành lan đều được kiểm soát nghiêm ngặt về số lượng bông nở và nụ còn lại trên cành nhằm đảm bảo chậu lan duy trì vẻ rực rỡ ổn định suốt nhiều tuần sau ngày trao tặng. Phần chậu gốm họa tiết trang nhã đi kèm đôn kê hoặc trang trí tiểu cảnh bonsai nhỏ ở phần gốc làm tăng thêm giá trị nghệ thuật.

Do kích thước lớn và nhu cầu tùy biến màu sắc hoa theo phong thủy của người nhận, sản phẩm nhận tư vấn báo giá trực tiếp theo yêu cầu. T Flora đảm nhận vận chuyển bằng xe tải nhẹ hoặc xe chuyên dụng cẩn thận, hỗ trợ đặt đúng vị trí trang trọng tại nơi nhận. Quý khách sẽ được gửi ảnh hoàn chỉnh và ảnh nghiệm thu ngay tại buổi lễ.',
'contact',0,0,1,1,1,'preorder'
FROM categories WHERE slug='hoa-lan';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HL08','chau-lan-ho-diep-xanh-bo-la-la-mat','Chậu Lan Hồ Điệp Xanh Bơ Lạ Mắt',id,'/assets/images/orchid_pot_1796181827277.jpg',
'Giống lan hồ điệp sắc xanh vàng nhẹ độc đáo, hợp không gian tối giản và hiện đại.',
'Chậu Lan Hồ Điệp Xanh Bơ Lạ Mắt là dòng lan màu độc đáo dành cho những khách hàng yêu thích sự mới mẻ và tinh tế khác biệt so với các tông màu truyền thống. Cánh hoa mang sắc vàng chanh pha xanh nhẹ thanh mát, ở giữa nổi bật phần nhụy hồng cam hoặc trắng dịu tạo nên vẻ đẹp hiện đại rất thu hút.

T Flora ghép dòng lan xanh bơ trong chậu gốm men mờ màu xám đá hoặc trắng ngà để tôn vinh nét đẹp tự nhiên tối giản. Mẫu chậu này đặc biệt phù hợp với các căn hộ phong cách Bắc Âu, văn phòng thiết kế kiến trúc, phòng trà hoặc không gian nhiều ánh sáng tự nhiên.

Đây là món quà tặng sinh nhật, mừng tân gia hoặc tri ân đối tác có gu thẩm mỹ riêng biệt. Khi giao hàng, T Flora kèm theo phiếu hướng dẫn chăm sóc lan chi tiết, thiệp chúc mừng thiết kế tối giản và ảnh xác nhận chậu hoa thực tế trước khi xuất đơn. Sắc xanh bơ dịu mắt giúp căn phòng trở nên mát mẻ, thư thái và giàu sức sống tự nhiên hơn suốt nhiều tuần liền.',
'fixed',1680000,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-lan';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HL09','chau-lan-ho-diep-ghep-so-canh-phong-thuy','Chậu Lan Hồ Điệp Ghép Số Cành Theo Yêu Cầu',id,'/assets/images/orchid_pot_1796181827277.jpg',
'Tùy chọn số cành theo con số may mắn (3, 5, 6, 8, 9, 10, 18 cành) và màu chậu sứ.',
'Chậu Lan Hồ Điệp Ghép Số Cành Theo Yêu Cầu giúp bạn chủ động đặt đúng số lượng cành lan mang ý nghĩa phong thủy hoặc cột mốc kỷ niệm riêng như ba cành, sáu cành lộc phát, chín cành trường cửu hay mười tám cành đại phát. Đội ngũ T Flora luôn dự trữ đa dạng các tông màu lan phổ biến gồm trắng, vàng, tím, hồng và lan đốm để phối theo sở thích khách hàng.

Quý khách có thể lựa chọn kiểu dáng chậu tròn truyền thống, chậu thuyền dài hoặc chậu gỗ mộc mạc tùy theo vị trí trưng bày của người nhận. Mọi chậu lan sau khi ghép hoàn thiện đều được vệ sinh lá bóng đẹp, gắn nơ trang trí tinh tế và chèn bảng chúc mừng cân đối.

Dịch vụ phù hợp cho cả quà tặng cá nhân lẫn đơn hàng doanh nghiệp dịp khai trương, lễ Tết hay kỷ niệm thành lập. T Flora tư vấn báo giá minh bạch theo số cành thực tế, hỗ trợ xuất hóa đơn và chụp ảnh nghiệm thu rõ ràng trước khi bàn giao. Thời gian chơi hoa kéo dài nhiều tuần giúp món quà mang giá trị trưng bày bền lâu cho gia chủ.',
'contact',0,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-lan';

-- Đồng bộ ảnh chính vào bảng product_images cho toàn bộ sản phẩm mới chưa có ảnh gallery
INSERT INTO product_images(product_id,url,sort)
SELECT p.id,p.image,1
FROM products p
WHERE p.image!=''
  AND NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id=p.id);
