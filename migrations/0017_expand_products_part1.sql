-- Bổ sung mỗi danh mục 8 sản phẩm (Phần 1: 5 danh mục đầu, mô tả từ 200 từ trở lên)

-- 1. HOA TƯƠI (hoa-tuoi): +8 sản phẩm (HT03 - HT10)
INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HT03','bo-hoa-hong-kem-dau-tinh-te','Bó hoa Hồng Kem Dâu Tinh Tế',id,'/assets/images/product_pink_roses_1796178282367.jpg',
'Hồng kem dâu phối hoa baby trắng và lá bạc, gói giấy lụa kem trang nhã kèm thiệp.',
'Bó hoa Hồng Kem Dâu Tinh Tế là thiết kế được nhiều khách hàng tại T Flora lựa chọn nhờ sắc hồng kem dịu nhẹ, mang cảm giác ấm áp và gần gũi ngay từ ánh nhìn đầu tiên. Mỗi bó hoa được thợ hoa tuyển chọn từ những cành hồng Đà Lạt loại một, nụ căng tròn, cánh dày và giữ độ tươi ổn định trong điều kiện phòng máy lạnh từ ba đến năm ngày.

Điểm nhấn của bó hoa nằm ở sự chuyển tầng mềm mại giữa hoa hồng kem dâu, hoa baby trắng li ti và lá khuynh diệp xanh bạc có hương thơm tự nhiên dễ chịu. Lớp giấy gói tông kem sữa kết hợp cùng nơ ruy băng lụa mềm giúp tổng thể bó hoa trở nên thanh lịch, không phô trương nhưng vẫn đủ trang trọng cho những buổi gặp mặt ý nghĩa.

Sản phẩm phù hợp để dành tặng người thân, bạn bè, đồng nghiệp trong các dịp sinh nhật, kỷ niệm ngày quen nhau, chúc mừng thành tích mới hoặc đơn giản là một lời cảm ơn chân thành. Khi đặt hàng tại T Flora, quý khách được tặng kèm thiệp viết tay hoặc in nội dung theo yêu cầu và gói dưỡng hoa chuyên dụng giúp hoa bền màu hơn tại nhà. Đội ngũ cửa hàng luôn chụp ảnh thành phẩm thực tế để khách hàng duyệt trước khi giao hoả tốc đúng khung giờ đã hẹn.',
'fixed',520000,480000,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-tuoi';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HT04','bo-hoa-hong-pastel-suong-mai','Bó hoa Hồng Pastel Sương Mai',id,'/assets/images/banner_fresh_flowers_1796178283083.jpg',
'Phối hợp hồng pastel, cát tường trắng và lá bạc eucalyptus theo phong cách Hàn Quốc.',
'Bó hoa Hồng Pastel Sương Mai mang hơi thở nhẹ nhàng của khu vườn buổi sớm với bảng màu trung tính sang trọng gồm hồng phấn, kem bơ và xanh lá xám. Thiết kế theo dáng bó tròn thoáng tay kiểu Hàn Quốc giúp từng bông hoa có đủ không gian khoe sắc mà vẫn giữ được phom dáng cân đối khi trao tặng hay chụp ảnh kỷ niệm.

Thợ hoa của T Flora sử dụng hoa hồng phấn nhập vườn mỗi sáng sớm kết hợp cùng hoa cát tường cánh xoăn mềm mại và nhành lá bạc eucalyptus dẻo dai. Phần thân bó được bọc lớp bông giữ ẩm chuyên dụng bên trong lớp giấy mờ chống thấm nước, đảm bảo hoa luôn tươi tắn dù phải di chuyển qua nhiều chặng đường trong ngày.

Mẫu hoa này rất được ưa chuộng khi tặng mẹ, chị em gái, bạn gái hoặc đối tác nữ yêu thích phong cách tối giản và tinh tế. Quý khách có thể nhắn trước thông điệp để T Flora chuẩn bị thiệp đồng bộ, đồng thời điều chỉnh sắc giấy gói sang tông trắng ngà, hồng tro hoặc xanh olive theo sở thích riêng của người nhận. Trước khi xuất đơn, cửa hàng luôn gửi hình ảnh hoàn thiện rõ nét để quý khách yên tâm về từng chi tiết nhỏ.',
'fixed',620000,0,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-tuoi';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HT05','bo-hoa-cam-tu-cau-xanh-diu-dang','Bó hoa Cẩm Tú Cầu Xanh Dịu Dàng',id,'/assets/images/banner_fresh_flowers_1796178283083.jpg',
'Cẩm tú cầu xanh mây phối hồng trắng và hoa phi yến, mang thông điệp bình an và chân thành.',
'Bó hoa Cẩm Tú Cầu Xanh Dịu Dàng gây ấn tượng với những chùm hoa tròn đầy, sắc xanh thiên thanh thanh mát xen lẫn ánh trắng tinh khôi. Trong ngôn ngữ của các loài hoa, cẩm tú cầu tượng trưng cho lòng biết ơn, sự thấu hiểu và lời chúc bình yên bền lâu gửi tới người trân quý.

Để tạo nên chiều sâu hài hòa cho tổng thể, T Flora khéo léo điểm xuyết thêm vài nhành hoa hồng trắng, hoa cúc tana nhỏ xinh và tán lá xanh tươi mát. Vì cẩm tú cầu là loài hoa cần lượng nước ổn định, đội ngũ thợ hoa luôn xử lý kỹ phần gốc, cấp ẩm bằng ống nước hoặc bông thấm chuyên biệt trước khi hoàn thiện lớp giấy gói lụa mờ sang trọng.

Thiết kế này đặc biệt phù hợp cho các dịp tri ân thầy cô, chúc mừng bạn thân, thăm hỏi người thân yêu hoặc tặng trong những ngày thời tiết oi bức cần cảm giác thư thái. Mỗi đơn hàng đều đi kèm hướng dẫn chăm sóc đơn giản để người nhận dễ dàng giữ hoa tươi từ bốn đến sáu ngày. T Flora nhận giao hoả tốc đúng giờ và chụp ảnh sản phẩm thật trước khi giao.',
'fixed',580000,540000,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-tuoi';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HT06','gio-hoa-tuoi-ban-mai-am-ap','Giỏ hoa tươi Ban Mai Ấm Áp',id,'/assets/images/banner_fresh_flowers_1796178283083.jpg',
'Giỏ mây cắm xốp giữ ẩm gồm hồng cam, mẫu đơn và hoa phụ theo mùa, tiện đặt bàn.',
'Giỏ hoa tươi Ban Mai Ấm Áp được cắm sẵn trên cốt xốp giữ ẩm cao cấp đặt trong giỏ mây đan thủ công chắc chắn, giúp người nhận có thể trưng bày ngay trên bàn làm việc, quầy lễ tân hoặc bàn ăn gia đình mà không cần tìm bình cắm. Tông màu cam đào pha hồng kem mang đến nguồn năng lượng tích cực, rạng rỡ và đầy sức sống.

T Flora lựa chọn các loại hoa có độ bền cao như hoa hồng Đà Lạt, cúc mẫu đơn, hoa đồng tiền kép và lá bạc xanh mát để phối thành tầng lớp tự nhiên. Quai giỏ được thắt nơ lụa thủ công đồng điệu với sắc hoa chủ đạo, tạo điểm nhấn mềm mại và dễ dàng xách tay khi di chuyển.

Sản phẩm rất thích hợp để chúc mừng thăng chức, mừng nhà mới, cảm ơn khách hàng thân thiết hoặc thăm hỏi người lớn tuổi. Chỉ cần châm thêm một ít nước sạch vào phần xốp mỗi ngày, giỏ hoa có thể giữ vẻ rực rỡ suốt nhiều ngày liền. T Flora hỗ trợ viết thiệp miễn phí, điều chỉnh thông điệp theo từng mối quan hệ và gửi ảnh thành phẩm cho khách hàng kiểm tra trước khi giao tận tay người nhận.',
'fixed',780000,0,1,1,0,'in_stock'
FROM categories WHERE slug='hoa-tuoi';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HT07','bo-hoa-baby-trang-may-nhe','Bó hoa Baby Trắng Mây Nhẹ',id,'/assets/images/product_pink_roses_1796178282367.jpg',
'Hoa baby nhập khẩu bông dày mịn phối giấy gói pastel, giữ dáng đẹp và có thể trưng khô.',
'Bó hoa Baby Trắng Mây Nhẹ được tạo nên từ những nhánh hoa baby nhập khẩu thân cứng cáp, mật độ bông dày và trắng muốt như đám mây nhỏ. Thiết kế tối giản nhưng đầy chất thơ này luôn nằm trong nhóm sản phẩm được giới trẻ và khách hàng yêu nét đẹp thuần khiết ưu tiên lựa chọn.

Không cần quá nhiều hoa phụ cầu kỳ, T Flora tập trung vào kỹ thuật tạo phom tròn bồng bềnh và chọn lớp giấy gói hai mặt tông hồng pastel hoặc xanh khói để tôn lên sắc trắng tinh tế của từng chùm hoa. Đặc biệt, hoa baby sau khi chưng tươi vài ngày có thể để khô tự nhiên trong phòng thoáng mát mà vẫn giữ được nét đẹp trang trí lâu dài.

Mẫu hoa phù hợp cho dịp hẹn hò, kỷ niệm tình yêu, chúc mừng sinh nhật nhẹ nhàng hoặc tặng các bạn nữ yêu phong cách tinh giản. Quý khách có thể yêu cầu thêm một bông hồng điểm xuyết ở trung tâm hoặc thay đổi màu ruy băng theo sở thích riêng. T Flora luôn cam kết dùng hoa mới mỗi ngày, hỗ trợ ghi thiệp tay cẩn thận và giao đúng khung giờ đã hẹn.',
'fixed',450000,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-tuoi';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HT08','hop-hoa-tuoi-ruby-sang-trong','Hộp hoa tươi Ruby Sang Trọng',id,'/assets/images/product_pink_roses_1796178282367.jpg',
'Hộp hoa tròn nắp mở cao cấp phối hồng đỏ nhung, hồng phấn và lá bạc tạo chiều sâu.',
'Hộp hoa tươi Ruby Sang Trọng là lựa chọn nổi bật dành cho những khoảnh khắc cần sự chỉn chu và ấn tượng mạnh mẽ. Thiết kế sử dụng hộp giấy cứng mỹ thuật phủ vân mịn, bên trong là cốt xốp ẩm nâng đỡ từng bông hồng đỏ nhung quyến rũ hòa quyện cùng sắc hồng phấn ngọt ngào và hoa baby trắng tinh khôi.

Sự tương phản có chủ đích giữa gam màu trầm ấm và nét nhẹ nhàng giúp hộp hoa toát lên vẻ đẳng cấp, vừa nồng nhiệt lại vừa tinh tế. Thợ hoa của T Flora sắp xếp độ cao thấp của từng bông hoa theo đường cong tự nhiên, đảm bảo góc nhìn nào cũng đầy đặn và cân xứng.

Hộp hoa rất tiện lợi khi mang theo đến nhà hàng, sự kiện hoặc gửi tặng trực tiếp tại văn phòng mà không lo dập cánh. Đây là món quà lý tưởng cho ngày kỷ niệm hôn nhân, lễ tình nhân, sinh nhật người thương hay tri ân đối tác quan trọng. Khi đặt tại T Flora, sản phẩm đi kèm túi xách giấy đồng bộ, thiệp chúc mừng sang trọng và ảnh chụp thực tế gửi khách hàng xác nhận trước lúc giao.',
'fixed',890000,820000,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-tuoi';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HT09','binh-hoa-de-ban-huong-thao-moc','Bình hoa để bàn Hương Thảo Mộc',id,'/assets/images/banner_fresh_flowers_1796178283083.jpg',
'Cắm sẵn trong bình gốm men kem với hoa hồng, cúc tana và thảo mộc thơm nhẹ.',
'Bình hoa để bàn Hương Thảo Mộc được thiết kế dành riêng cho những không gian sống và làm việc cần một điểm nhấn thư giãn mỗi ngày. Sản phẩm sử dụng bình gốm sứ men kem dáng tối giản, bên trong phối hài hòa hoa hồng vườn thơm nhẹ, hoa cúc tana trắng nhụy vàng cùng lá bạc và cành hương thảo tươi mát.

Không chỉ mang lại vẻ đẹp thanh lịch cho bàn tiếp khách, bàn ăn gia đình hay góc làm việc sáng tạo, bình hoa còn lan tỏa mùi hương thảo mộc dịu nhẹ giúp tinh thần thêm sảng khoái. Từng nhành hoa được T Flora xử lý sạch lá phần ngâm nước và bổ sung dung dịch dưỡng hoa giúp nước trong bình luôn sạch và hoa nở đều từng ngày.

Ưu điểm lớn của dòng sản phẩm cắm sẵn trong bình gốm là người nhận có thể sử dụng lại chiếc bình cho những lần cắm hoa tiếp theo. Đây là món quà đầy tinh tế cho dịp tân gia, khai trương văn phòng nhỏ, tặng sếp hoặc gửi lời chúc sức khỏe đến người thân. T Flora hỗ trợ giao nhanh an toàn với khay cố định chống nghiêng đổ và gửi ảnh duyệt trước khi giao.',
'fixed',850000,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-tuoi';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'HT10','bo-hoa-tuoi-tulip-nang-som','Bó hoa tươi Tulip Nắng Sớm',id,'/assets/images/product_pink_roses_1796178282367.jpg',
'Tulip nhập khẩu kết hợp lá xanh mềm và giấy gói lụa cao cấp, đặt trước theo mùa.',
'Bó hoa tươi Tulip Nắng Sớm mang vẻ đẹp kiêu kỳ nhưng vẫn đằm thắm, rất được lòng những khách hàng yêu thích dòng hoa nhập khẩu tinh xảo. Từng bông tulip được tuyển chọn ở độ hé vừa phải để khi đến tay người nhận, cánh hoa tiếp tục bung nở mềm mại và giữ sắc tươi trong nhiều ngày liền.

T Flora phối tulip tông hồng đào hoặc vàng kem cùng nhành lá xanh mảnh và giấy gói lụa mờ nhập khẩu, tôn lên đường nét thanh thoát đặc trưng của thân hoa. Điểm thú vị của tulip là thân hoa vẫn tiếp tục vươn nhẹ về phía ánh sáng sau khi cắt, mang lại cảm giác sống động tự nhiên như một khu vườn thu nhỏ.

Vì đặc thù bảo quản lạnh nghiêm ngặt và nguồn hoa nhập theo chuyến, sản phẩm thường được nhận đặt trước để đảm bảo chọn đúng màu sắc đẹp nhất tại thời điểm giao. Mẫu hoa rất thích hợp làm quà kỷ niệm đặc biệt, tặng sinh nhật người yêu cái đẹp hoặc chúc mừng dịp quan trọng. Đội ngũ T Flora luôn tư vấn kỹ cách chăm hoa với nước mát và chụp ảnh hoàn thiện trước khi bàn giao.',
'contact',0,0,1,1,1,'preorder'
FROM categories WHERE slug='hoa-tuoi';

-- 2. GIỎ QUÀ TRÁI CÂY (gio-qua-trai-cay): +8 sản phẩm (TC03 - TC10)
INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TC03','gio-trai-cay-an-khang-thinh-vuong','Giỏ trái cây An Khang Thịnh Vượng',id,'/assets/images/product_fruit_gift_1796178284084.jpg',
'Táo Envy, nho xanh không hạt, lê Hàn Quốc và cam vàng Úc đóng giỏ mây thắt nơ sang trọng.',
'Giỏ trái cây An Khang Thịnh Vượng là sự kết hợp cân đối giữa giá trị dinh dưỡng và hình thức biếu tặng trang trọng. Từng loại trái cây trong giỏ đều được T Flora kiểm tra kỹ độ tươi, độ giòn ngọt và vẻ ngoài căng mọng trước khi đưa vào khâu sắp xếp, bao gồm táo Envy đỏ thẫm, nho xanh không hạt giòn ngọt, lê Hàn Quốc thanh mát và cam vàng mọng nước.

Phần giỏ mây đan dày dặn được lót giấy rơm mềm chống va đập, xung quanh điểm xuyết thêm vài nhành hoa tươi và lá bạc giúp món quà có sức sống và mềm mại hơn hẳn các giỏ quà thông thường. Lớp màng bọc thực phẩm trong suốt ôm gọn giỏ giữ vệ sinh và cố định trái cây chắc chắn trong suốt quá trình vận chuyển.

Sản phẩm rất phù hợp để biếu bố mẹ, thăm hỏi sức khỏe người thân, chúc mừng tân gia hoặc gửi tặng đối tác trong những dịp lễ quan trọng. Mỗi giỏ quà đều kèm thiệp chúc mừng thiết kế riêng theo thông điệp của quý khách. T Flora luôn chụp ảnh thành phẩm thực tế gửi khách duyệt trước khi giao hoả tốc đúng giờ hẹn.',
'fixed',1150000,1080000,1,1,1,'in_stock'
FROM categories WHERE slug='gio-qua-trai-cay';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TC04','gio-trai-cay-sum-vay-nhap-khau','Giỏ trái cây Sum Vầy Nhập Khẩu',id,'/assets/images/banner_fruit_basket_1796178283332.jpg',
'Phối hợp nho đen, kiwi vàng, táo đỏ và quýt Úc kèm hoa hồng pastel trang nhã.',
'Giỏ trái cây Sum Vầy Nhập Khẩu được thiết kế với mong muốn gửi trao lời chúc đủ đầy, ấm áp và gắn kết tới gia đình hoặc đối tác thân thiết. Thành phần trái cây được lựa chọn đa dạng hương vị từ ngọt dịu đến thanh mát như nho đen không hạt, kiwi vàng giàu vitamin, táo đỏ giòn thơm và quýt Úc dễ bóc vỏ.

Thợ cắm của T Flora bố trí các loại quả theo bố cục phân tầng hài hòa màu sắc, kết hợp cùng một cụm hoa hồng pastel và lá xanh ở góc giỏ để tạo điểm nhấn thẩm mỹ tinh tế. Dải ruy băng lụa bản rộng được thắt khéo léo trên quai giỏ giúp tổng thể trở nên lịch sự và nổi bật ngay khi trao tay.

Giỏ quà phù hợp dùng trong các buổi gặp mặt gia đình hai bên, thăm hỏi cuối tuần, mừng thọ hoặc biếu tặng dịp lễ Tết. T Flora cam kết sử dụng trái cây tươi mới mỗi ngày, không dùng hàng tồn cũ và bảo quản lạnh đúng tiêu chuẩn trước khi đóng gói. Quý khách sẽ nhận được ảnh chụp sản phẩm hoàn chỉnh cùng thông tin thiệp chúc mừng trước khi đơn hàng rời cửa hàng.',
'fixed',980000,0,1,1,1,'in_stock'
FROM categories WHERE slug='gio-qua-trai-cay';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TC05','hop-qua-trai-cay-cherry-cao-cap','Hộp quà trái cây Cherry Cao Cấp',id,'/assets/images/product_fruit_gift_1796178284084.jpg',
'Hộp quà nắp kính sang trọng kết hợp cherry đỏ, nho mẫu đơn và dâu tây tươi theo mùa.',
'Hộp quà trái cây Cherry Cao Cấp hướng tới sự tinh gọn, hiện đại nhưng vẫn giữ trọn nét sang trọng cho những dịp biếu tặng quan trọng. Thay vì dáng giỏ truyền thống, sản phẩm sử dụng hộp quà cứng có quai xách hoặc cửa sổ kính trong suốt, bên trong xếp ngay ngắn cherry đỏ cuống xanh, nho mẫu đơn thơm dịu và dâu tây chín mọng theo mùa.

Mỗi loại quả đều được phân tách bằng khay lót giấy sạch sẽ, giúp hạn chế tối đa tình trạng cọ xát hay dập nát khi di chuyển đường xa. Điểm xuyết bên cạnh là nhành hoa baby trắng nhỏ và lá khuynh diệp thơm nhẹ tạo cảm giác trang nhã như một hộp trang sức ẩm thực cao cấp.

Món quà rất được lòng khách hàng doanh nghiệp, khách hàng trẻ khi biếu tặng sếp, đối tác nữ, bác sĩ hoặc người thân yêu thích các dòng trái cây cao cấp. Vì cherry và dâu tây nhạy cảm với nhiệt độ, T Flora đóng gói ngay trước giờ giao và vận chuyển nhanh để quả luôn giữ được độ giòn lạnh tự nhiên. Quý khách được hỗ trợ viết hoặc in thiệp miễn phí và duyệt ảnh thực tế trước lúc giao.',
'fixed',1450000,1390000,1,1,1,'in_stock'
FROM categories WHERE slug='gio-qua-trai-cay';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TC06','gio-qua-trai-cay-suc-khoe-binh-an','Giỏ quà trái cây Sức Khỏe Bình An',id,'/assets/images/banner_fruit_basket_1796178283332.jpg',
'Ưu tiên các loại quả mềm, ít chua, giàu vitamin như lê sữa, cam vàng, táo và kiwi vàng.',
'Giỏ quà trái cây Sức Khỏe Bình An được T Flora xây dựng công thức riêng dành cho nhu cầu thăm hỏi người ốm, người lớn tuổi hoặc phụ nữ sau sinh cần bổ sung dưỡng chất nhẹ nhàng. Các loại trái cây trong giỏ đều ưu tiên độ mềm vừa phải, vị ngọt thanh dễ ăn và giàu vitamin như lê sữa Hàn Quốc, kiwi vàng, cam ngọt và táo giòn tự nhiên.

Giỏ quà được phối cùng tông màu hoa dịu nhẹ như hồng kem hoặc trắng xanh, tránh mùi hương quá nồng gây khó chịu trong không gian phòng nghỉ. Mọi bề mặt quả đều được lau sạch cẩn thận và bọc kín gọn gàng nhằm đảm bảo vệ sinh an toàn thực phẩm ở mức cao nhất.

Khi gửi giỏ quà thăm hỏi, một lời chúc chân thành trên tấm thiệp nhỏ sẽ giúp người nhận cảm nhận trọn vẹn sự quan tâm chu đáo của người gửi. T Flora hỗ trợ chuẩn bị thiệp viết tay cẩn thận, tư vấn thay đổi thành phần trái cây nếu người nhận có chế độ ăn kiêng riêng và giao tận nơi đúng giờ hẹn cùng hình ảnh xác nhận rõ ràng.',
'fixed',820000,0,1,0,1,'in_stock'
FROM categories WHERE slug='gio-qua-trai-cay';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TC07','gio-trai-cay-phoi-hoa-thanh-nha','Giỏ trái cây phối hoa Thanh Nhã',id,'/assets/images/banner_fruit_basket_1796178283332.jpg',
'Cân bằng giữa cụm hoa hồng tươi một bên và giỏ trái cây nhập khẩu tươi ngon một bên.',
'Giỏ trái cây phối hoa Thanh Nhã mang đến trải nghiệm quà tặng hai trong một khi vừa có sắc hương rực rỡ của hoa tươi, vừa có vị ngon bổ dưỡng từ trái cây nhập khẩu chất lượng cao. Thiết kế chia bố cục lệch nghệ thuật giúp nửa giỏ hoa hồng kem và hoa cúc nhỏ khoe sắc mềm mại bên cạnh tầng trái cây đầy đặn gồm táo, lê, cam và nho xanh.

Phần hoa được cắm trên mút xốp riêng biệt có lớp chống thấm ngăn cách hoàn toàn với trái cây, vừa giữ hoa tươi lâu vừa giữ cho trái cây luôn khô ráo, sạch sẽ. Tông nơ lụa hồng tro hoặc xanh rêu được phối đồng bộ tạo nên tổng thể nhẹ nhàng, rất ăn ảnh khi chụp hình kỷ niệm.

Mẫu giỏ quà này là gợi ý tuyệt vời cho dịp sinh nhật mẹ, chúc mừng ngày Quốc tế Phụ nữ, ngày Nhà giáo Việt Nam hoặc mừng khai trương cửa hàng theo phong cách ấm cúng. T Flora hỗ trợ điều chỉnh tông hoa theo tuổi hoặc sở thích của người nhận và gửi ảnh thật cho khách duyệt trước khi giao hoả tốc.',
'fixed',1180000,0,1,1,0,'in_stock'
FROM categories WHERE slug='gio-qua-trai-cay';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TC08','gio-trai-cay-khai-truong-phat-tai','Giỏ trái cây Khai Trương Phát Tài',id,'/assets/images/product_fruit_gift_1796178284084.jpg',
'Tông đỏ vàng may mắn với táo Envy, cam Úc, nho đỏ và hoa đồng tiền rực rỡ.',
'Giỏ trái cây Khai Trương Phát Tài lấy cảm hứng từ sắc đỏ và sắc vàng tượng trưng cho tài lộc, khởi đầu thuận lợi và sự sung túc bền vững. T Flora chọn lọc những trái táo Envy đỏ bóng, cam vàng rực rỡ, nho đỏ căng mọng và dưa lưới thơm ngọt để xếp thành giỏ cao ráo, bề thế.

Điểm nhấn nổi bật là cụm hoa chúc mừng tông đỏ cam hoặc vàng tươi cắm lệch cạnh quai giỏ cùng bảng chúc mừng nhỏ hoặc thiệp đứng sang trọng. Giỏ quà khai trương bằng trái cây ngày càng được ưa chuộng vì vừa trang trọng khi trưng bày tại buổi lễ, vừa thiết thực để gia chủ và đội ngũ thưởng thức sau sự kiện.

Sản phẩm phù hợp tặng khai trương văn phòng, spa, tiệm cà phê, showroom hoặc mừng thăng chức, ký kết hợp đồng thành công. T Flora nhận thiết kế kích thước lớn hơn theo ngân sách riêng, hỗ trợ in nội dung băng rôn chúc mừng chỉn chu và cam kết giao đúng khung giờ làm lễ đã hẹn trước. Ngoài ra, toàn bộ trái cây đều có nguồn gốc rõ ràng, được bảo quản mát trước lúc đóng gói để giữ độ giòn ngọt và vẻ ngoài bóng bẩy suốt cả ngày sự kiện.',
'fixed',1350000,1290000,1,1,1,'in_stock'
FROM categories WHERE slug='gio-qua-trai-cay';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TC09','gio-trai-cay-nho-mau-don-han-quoc','Giỏ trái cây Nho Mẫu Đơn Hàn Quốc',id,'/assets/images/product_fruit_gift_1796178284084.jpg',
'Nho mẫu đơn xanh giòn ngọt hương thơm dịu làm chủ đạo cùng táo, lê và kiwi nhập khẩu.',
'Giỏ trái cây Nho Mẫu Đơn Hàn Quốc nổi bật với những chùm nho xanh quả tròn đều, vỏ mỏng, thịt giòn và hương thơm thoang thoảng đặc trưng khiến cả người lớn lẫn trẻ nhỏ đều yêu thích. Xung quanh chùm nho chủ đạo, T Flora kết hợp thêm táo giòn, lê Hàn Quốc và kiwi vàng để tạo nên sự đa dạng về hương vị lẫn màu sắc bắt mắt.

Từng chùm nho được nâng niu đặt trên lớp giấy lót êm ái, hạn chế rụng cuống và giữ nguyên lớp phấn tự nhiên trên vỏ quả. Kết hợp cùng vài nhành lá bạc xanh dịu và dải ruy băng kem tinh tế, chiếc giỏ toát lên vẻ thanh mát, hiện đại và rất phù hợp với gu quà tặng sang trọng ngày nay.

Món quà thích hợp biếu gia đình đối tác, tặng bạn bè dịp cuối tuần, mừng nhà mới hoặc cảm ơn người thân đã giúp đỡ. T Flora luôn kiểm tra kỹ độ ngọt và độ tươi của nho mẫu đơn theo từng lô hàng trong ngày trước khi đóng gói, đồng thời gửi hình ảnh hoàn thiện để khách hàng kiểm chứng trước khi giao hàng.',
'fixed',1580000,0,1,0,1,'in_stock'
FROM categories WHERE slug='gio-qua-trai-cay';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'TC10','gio-qua-trai-cay-thiet-ke-theo-mua','Giỏ quà trái cây Thiết Kế Theo Mùa',id,'/assets/images/banner_fruit_basket_1796178283332.jpg',
'Tuyển chọn trái cây ngon nhất đúng mùa vụ theo ngân sách và khẩu vị riêng của người nhận.',
'Giỏ quà trái cây Thiết Kế Theo Mùa là dịch vụ linh hoạt tại T Flora giúp khách hàng luôn chọn được những loại quả đạt độ chín ngon nhất đúng vụ thu hoạch với mức ngân sách mong muốn. Tùy từng thời điểm trong năm, đội ngũ cửa hàng sẽ tư vấn phối hợp giữa trái cây nhập khẩu cao cấp và đặc sản vườn tuyển chọn có hương vị nổi bật nhất.

Quý khách có thể nêu rõ sở thích của người nhận như thích ăn giòn hay ăn mềm, ưu tiên vị ngọt thanh, ít đường hay cần phối thêm hoa tươi cùng tông màu thương hiệu. Dựa trên thông tin đó, T Flora sẽ lên danh sách loại quả cụ thể, báo trọng lượng dự kiến và kiểu giỏ mây hoặc hộp quà phù hợp trước khi tiến hành đóng gói.

Giải pháp này đặc biệt tiện lợi cho khách hàng cần đặt giỏ quà cá nhân hóa cho dịp lễ gia đình, kính biếu người lớn tuổi hoặc gửi tặng khách hàng VIP. Mọi đơn hàng đều đi kèm thiệp chúc mừng miễn phí, bọc giữ vệ sinh chắc chắn và hình ảnh thành phẩm gửi khách duyệt trước lúc xuất kho.',
'contact',0,0,1,0,1,'in_stock'
FROM categories WHERE slug='gio-qua-trai-cay';

-- 3. HOA KHAI TRƯƠNG (hoa-khai-truong): +8 sản phẩm (KT02 - KT09)
INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'KT02','ke-hoa-khai-truong-cat-tuong-hai-tang','Kệ hoa khai trương Cát Tường Hai Tầng',id,'/assets/images/product_opening_stand_1796178284139.jpg',
'Kệ hoa hai tầng bề thế với hồng đỏ, đồng tiền kép, hoa ly vàng và lá thiết mộc lan.',
'Kệ hoa khai trương Cát Tường Hai Tầng được thiết kế với dáng đứng cao ráo, cân đối gồm hai tầng hoa đan xen tạo hiệu ứng thị giác nổi bật ngay tại khu vực sảnh đón khách. Sự kết hợp giữa hoa hồng đỏ nhung, đồng tiền kép rạng rỡ và hoa ly vàng thơm ngát mang thông điệp chúc gia chủ kinh doanh phát đạt, tài lộc dồi dào và vạn sự hanh thông.

Khung kệ sắt sơn tĩnh điện hoặc chân gỗ chắc chắn giúp kệ đứng vững cả ở không gian ngoài trời có gió nhẹ lẫn trong sảnh lễ tân sang trọng. Thợ hoa của T Flora sử dụng lượng hoa lớn, cắm phủ dày kết hợp cùng lá thiết mộc lan và lá dương xỉ tạo dáng tỏa rộng đầy đặn.

Mỗi kệ hoa khai trương đều được tặng kèm bảng chúc mừng in rõ tên người gửi và câu chúc trang trọng theo đúng chuẩn mực giao tiếp doanh nghiệp. Trước giờ khai trương, T Flora luôn gửi hình ảnh thực tế tại cửa hàng và ảnh xác nhận đã giao đến địa điểm để quý khách hoàn toàn yên tâm dù không thể trực tiếp tham dự buổi lễ.',
'fixed',1450000,1350000,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-khai-truong';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'KT03','ke-hoa-khai-truong-nang-vang-ruc-ro','Kệ hoa khai trương Nắng Vàng Rực Rỡ',id,'/assets/images/product_opening_stand_1796178284139.jpg',
'Tông vàng cam may mắn gồm hướng dương, hồng cam spirit và lan vũ nữ mềm mại.',
'Kệ hoa khai trương Nắng Vàng Rực Rỡ mang sắc màu tươi sáng của ánh nắng ban mai, biểu trưng cho nguồn năng lượng bứt phá và khởi đầu đầy hứng khởi. Tông màu vàng chủ đạo từ hoa hướng dương lớn, lan vũ nữ rủ mềm mại hòa cùng sắc cam ấm áp của hồng spirit tạo nên điểm nhấn thu hút mọi ánh nhìn tại buổi lễ khai trương.

Thiết kế chân kệ tối giản hiện đại kết hợp cùng dải lụa quấn chân tinh tế giúp tổng thể kệ hoa vừa trang trọng vừa trẻ trung, đặc biệt phù hợp với các công ty công nghệ, studio sáng tạo, quán cà phê hay cửa hàng thời trang mới mở. Phần xốp cắm luôn được ngậm đủ nước giúp hoa duy trì vẻ tươi mới suốt cả ngày diễn ra sự kiện.

T Flora hỗ trợ tùy chỉnh nội dung bảng chúc mừng theo yêu cầu của cá nhân hoặc tập thể công ty, đảm bảo phông chữ rõ nét, lịch sự. Quý khách có thể đặt giao đúng khung giờ làm lễ vào sáng sớm và kiểm tra hình ảnh thành phẩm hoàn thiện trước khi đơn hàng lên đường.',
'fixed',1650000,0,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-khai-truong';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'KT04','ke-hoa-khai-truong-pastel-hien-dai','Kệ hoa khai trương Pastel Hiện Đại',id,'/assets/images/product_opening_stand_1796178284139.jpg',
'Kệ hoa tông hồng kem, trắng sữa và xanh lá bạc dành cho spa, thẩm mỹ viện và showroom.',
'Kệ hoa khai trương Pastel Hiện Đại mang phong cách nghệ thuật đương đại với bảng màu nhẹ nhàng gồm hồng kem, trắng sữa, tím nhạt và sắc xanh bạc dịu mắt. Khác với kiểu kệ truyền thống rực rỡ, mẫu hoa này tôn vinh sự thanh lịch và tinh tế, rất hài hòa với không gian nội thất sáng màu của spa, phòng khám thẩm mỹ, tiệm bánh hoặc showroom thời trang.

Thợ hoa của T Flora phối hợp hoa hồng nhập, hoa cẩm tú cầu, hoa cát tường và lá khuynh diệp theo đường nét bất đối xứng mềm mại. Chân kệ gỗ hoặc khung kim loại sơn mờ được bọc vải voan lụa nhẹ tạo cảm giác bay bổng nhưng vẫn đảm bảo độ vững chãi khi trưng bày ở mặt tiền.

Sản phẩm rất phù hợp khi khách hàng muốn gửi lời chúc mừng mang dấu ấn thẩm mỹ riêng và dễ dàng ăn nhập với phông nền chụp ảnh của gia chủ. T Flora hỗ trợ thiết kế bảng tên đồng bộ tông màu pastel, giao hàng cẩn thận bằng xe chuyên dụng và chụp ảnh nghiệm thu rõ ràng gửi đến quý khách. Khi nhận hoa, gia chủ chỉ cần xịt sương nhẹ lên cánh hoa và châm thêm nước vào phần xốp nếu trưng bày nhiều ngày.',
'fixed',1850000,0,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-khai-truong';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'KT05','lang-hoa-khai-truong-de-ban-thinh-phat','Lẵng hoa khai trương để bàn Thịnh Phát',id,'/assets/images/banner_fresh_flowers_1796178283083.jpg',
'Lẵng hoa kích thước gọn đẹp đặt tại quầy thu ngân hoặc bàn lễ tân văn phòng mới.',
'Lẵng hoa khai trương để bàn Thịnh Phát là giải pháp tinh gọn nhưng không kém phần trang trọng khi buổi lễ khai trương tổ chức tại văn phòng nhỏ, quầy giao dịch hoặc cửa hàng có mặt tiền hạn chế. Với kích thước cân đối đặt vừa vặn trên quầy lễ tân hoặc bàn tiếp khách, lẵng hoa giúp không gian làm việc thêm rạng rỡ suốt nhiều ngày liền.

T Flora sử dụng hoa hồng cam, cúc mẫu đơn, hoa đồng tiền và các cành lá xanh khỏe để tạo khối vươn cao vững vàng. Điểm cộng lớn của lẵng hoa để bàn là gia chủ có thể dễ dàng di chuyển vào bên trong phòng làm việc sau khi kết thúc giờ đón khách mà không chiếm nhiều diện tích.

Sản phẩm đi kèm thiệp cắm hoặc bảng chúc mừng nhỏ xinh ghi rõ tên người tặng, phù hợp cho cả khách hàng cá nhân lẫn đại diện phòng ban công ty. T Flora luôn cam kết hoa tươi mới trong ngày, giữ dáng lâu khi chăm nước đều đặn và gửi ảnh thành phẩm cho khách hàng duyệt trước khi giao. Nếu cần điều chỉnh màu sắc hợp mệnh gia chủ hoặc đổi kiểu giỏ, đội ngũ tư vấn luôn sẵn sàng hỗ trợ nhanh chóng.',
'fixed',790000,740000,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-khai-truong';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'KT06','ke-hoa-khai-truong-lan-ho-diep-tai-loc','Kệ hoa khai trương Lan Hồ Điệp Tài Lộc',id,'/assets/images/orchid_pot_1796181827277.jpg',
'Phối lan hồ điệp trắng tím cùng hoa hồng và lá nhiệt đới trên khung kệ cao sang trọng.',
'Kệ hoa khai trương Lan Hồ Điệp Tài Lộc là sự giao thoa đẳng cấp giữa vẻ đẹp bền bỉ của hoa lan hồ điệp và nét rực rỡ của các loài hoa cắt cành cao cấp. Thiết kế mang lại cảm giác bề thế, uy tín và trân trọng, đặc biệt thích hợp khi gửi tặng đối tác chiến lược, chủ đầu tư, ngân hàng hoặc lễ khánh thành tòa nhà lớn.

Những cành lan hồ điệp bông to được cố định khéo léo ở vị trí trung tâm, tỏa ra xung quanh là hoa hồng kem, hoa cúc mẫu đơn và lá trầu bà thanh lịch. Khung kệ chắc chắn giúp tổng thể đứng vững và nổi bật ở sảnh chính sự kiện, đồng thời làm phông nền tuyệt đẹp cho những bức ảnh lưu niệm ngày khai trương.

Do sử dụng hoa lan hồ điệp cao cấp phối theo số cành và bảng màu phong thủy của gia chủ, sản phẩm được tư vấn báo giá trực tiếp theo kích thước mong muốn. Đội ngũ T Flora hỗ trợ thiết kế bảng chúc mừng trang trọng, giao đúng giờ vàng và gửi ảnh xác nhận tại sự kiện cho quý khách.',
'contact',0,0,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-khai-truong';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'KT07','ke-hoa-khai-truong-hong-do-dai-cat','Kệ hoa khai trương Hồng Đỏ Đại Cát',id,'/assets/images/product_opening_stand_1796178284139.jpg',
'Tông đỏ thắm truyền thống phối hoa môn đỏ, hồng đỏ và lá xanh tượng trưng cho may mắn.',
'Kệ hoa khai trương Hồng Đỏ Đại Cát giữ trọn nét truyền thống Á Đông với sắc đỏ may mắn làm chủ đạo, gửi gắm lời chúc hồng phát, thuận buồm xuôi gió và gặt hái nhiều thành công mới. Thiết kế kết hợp hài hòa hoa hồng đỏ Ecuador hoặc Đà Lạt bông lớn cùng hoa hồng môn đỏ bóng bẩy, hoa đồng tiền và lá xanh cứng cáp.

Bố cục kệ được xây dựng theo dáng tỏa tròn đều hai tầng, tạo cảm giác sung túc và viên mãn. Phần chân kệ được quấn vải bố hoặc ruy băng đỏ trang nhã, gắn kèm bảng chúc mừng in rõ tên đơn vị gửi tặng với bố cục dễ đọc từ xa.

Mẫu kệ hoa này luôn là lựa chọn an toàn và trang trọng cho các lễ khai trương chi nhánh mới, lễ động thổ, kỷ niệm thành lập công ty hoặc khánh thành nhà hàng. T Flora đảm bảo sử dụng hoa tươi mới cắt trong ngày, hỗ trợ giao hàng cẩn thận tận sảnh sự kiện và gửi hình ảnh hoàn thiện trước khi xuất đơn để quý khách hoàn toàn chủ động. Bố cục hoa chắc chắn giúp kệ giữ dáng bền đẹp từ ba đến năm ngày.',
'fixed',1550000,0,1,0,0,'in_stock'
FROM categories WHERE slug='hoa-khai-truong';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'KT08','lang-hoa-khai-truong-cam-dao-vuon-cao','Lẵng hoa khai trương Cam Đào Vươn Cao',id,'/assets/images/product_opening_stand_1796178284139.jpg',
'Bố cục vươn cao hiện đại phối hồng cam đào, cúc mẫu đơn và hoa thiên điểu ấn tượng.',
'Lẵng hoa khai trương Cam Đào Vươn Cao mang thông điệp về sự phát triển không ngừng và khát vọng vươn xa trên hành trình kinh doanh mới. Thợ hoa của T Flora khéo léo kết hợp hoa thiên điểu có dáng vươn thanh thoát cùng cụm hoa hồng cam đào và cúc mẫu đơn bồng bềnh, tạo nên chiều cao ấn tượng dù chỉ đặt trên bàn hoặc đôn gỗ.

Gam màu cam đào chuyển sắc nhẹ sang hồng kem mang lại cảm giác vừa năng động, hiện đại vừa gần gũi, dễ gây thiện cảm trong môi trường công sở và dịch vụ. Phần giỏ hoặc bình đựng cốt xốp được xử lý chắc chắn giúp giữ nước tốt suốt sự kiện.

Thiết kế phù hợp để chúc mừng khai trương văn phòng đại diện, phòng khám, trung tâm đào tạo hoặc chúc mừng đối tác thăng tiến vị trí mới. T Flora tặng kèm thiệp hoặc bảng tên in chỉnh chu, hỗ trợ tư vấn kích thước phù hợp với không gian tổ chức và chụp ảnh gửi khách hàng duyệt trước khi giao tận nơi. Khách hàng có thể đặt giao hoả tốc trong ngày để kịp nghi thức đón khách đầu giờ sáng.',
'fixed',1120000,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-khai-truong';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'KT09','ke-hoa-khai-truong-thiet-ke-nhan-dien','Kệ hoa khai trương Thiết Kế Theo Nhận Diện',id,'/assets/images/product_opening_stand_1796178284139.jpg',
'Tùy chỉnh màu hoa, chiều cao kệ và bảng chúc mừng đồng bộ màu sắc thương hiệu doanh nghiệp.',
'Kệ hoa khai trương Thiết Kế Theo Nhận Diện là dịch vụ chuyên biệt tại T Flora dành cho những khách hàng muốn món quà chúc mừng mang dấu ấn đồng bộ với bộ màu thương hiệu của người nhận hoặc công ty gửi tặng. Từ tông xanh dương hy vọng, cam năng động, tím thủy chung cho đến trắng vàng tinh giản, đội ngũ thợ hoa đều có thể lên phương án phối hoa phù hợp.

Quý khách chỉ cần chia sẻ ngân sách dự kiến, không gian tổ chức và màu sắc mong muốn, T Flora sẽ đề xuất chi tiết loại hoa chủ đạo, chiều cao kệ một tầng hoặc hai tầng cùng mẫu bảng chúc mừng in logo hoặc thông điệp riêng. Sự đầu tư tinh tế này giúp kệ hoa nổi bật giữa hàng chục kệ chúc mừng khác tại buổi lễ.

Sản phẩm nhận đặt và tư vấn báo giá trực tiếp để đảm bảo nguồn hoa đúng tông màu và chuẩn tiến độ giao nhận. Sau khi hoàn thiện tại xưởng hoa, T Flora luôn gửi ảnh thực tế cho quý khách xác nhận và hỗ trợ giao đến tận tay người đại diện sự kiện đúng giờ.',
'contact',0,0,1,1,1,'preorder'
FROM categories WHERE slug='hoa-khai-truong';

-- 4. HOA SINH NHẬT (hoa-sinh-nhat): +8 sản phẩm (SN02 - SN09)
INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'SN02','bo-hoa-sinh-nhat-nang-tho-pastel','Bó hoa sinh nhật Nàng Thơ Pastel',id,'/assets/images/product_pink_roses_1796178282367.jpg',
'Hồng ohara thơm nhẹ phối cát tường kem và giấy lụa hồng tro kèm thiệp viết tay.',
'Bó hoa sinh nhật Nàng Thơ Pastel là món quà tràn ngập sự dịu dàng dành cho những cô gái yêu nét đẹp lãng mạn và tinh tế. Thiết kế kết hợp hoa hồng ohara có hương thơm thoang thoảng quyến rũ cùng hoa hồng phấn, cát tường kem và hoa baby trắng, tạo nên độ xòe tròn tự nhiên đầy sức sống.

Lớp giấy gói tông hồng tro và trắng ngà được xếp nếp mềm mại quanh bó hoa, điểm xuyết bằng dải ruy băng lụa rủ duyên dáng. Khi cầm trên tay, bó hoa vừa nhẹ nhàng vừa tôn dáng, giúp nhân vật chính của buổi tiệc dễ dàng lưu giữ những khoảnh khắc chụp ảnh thật rạng rỡ.

Sản phẩm thích hợp tặng bạn gái, vợ, em gái hoặc bạn thân trong ngày sinh nhật đáng nhớ. T Flora luôn tặng kèm thiệp chúc mừng viết tay hoặc in nội dung theo lời nhắn riêng của quý khách, đồng thời giữ ẩm phần gốc cẩn thận để hoa tươi lâu suốt nhiều ngày sau bữa tiệc. Cửa hàng gửi ảnh hoàn thiện để khách duyệt trước khi giao hoả tốc đúng giờ. Sau khi nhận hoa, người nhận chỉ cần cắt nhẹ gốc và cắm vào bình nước sạch mát.',
'fixed',680000,620000,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-sinh-nhat';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'SN03','bo-hoa-sinh-nhat-huong-duong-rang-ro','Bó hoa sinh nhật Hướng Dương Rạng Rỡ',id,'/assets/images/graduation_bouquet_1796181826471.jpg',
'Hướng dương vàng tươi phối cúc tana và lá bạc mang thông điệp lạc quan, vui vẻ.',
'Bó hoa sinh nhật Hướng Dương Rạng Rỡ mang sắc vàng ấm áp như lời chúc tuổi mới luôn tràn đầy năng lượng tích cực, mạnh mẽ và gặp thật nhiều may mắn. Những bông hướng dương cánh dày, nhụy đậm được chọn lọc kỹ lưỡng để đứng dáng vững vàng bên cạnh sắc trắng nhỏ xinh của hoa cúc tana và lá bạc xanh dịu.

Khác với vẻ dịu dàng của hoa hồng pastel, bó hoa hướng dương đem lại cảm giác tươi tắn, cởi mở và phù hợp cho cả nam lẫn nữ ở nhiều độ tuổi khác nhau. Lớp giấy gói kraft phối kem thanh lịch cùng nơ dây thừng hoặc ruy băng xanh olive tạo nét trẻ trung, hiện đại.

Sản phẩm là lựa chọn tuyệt vời để tặng bạn bè, anh chị em, đồng nghiệp hoặc thầy cô nhân dịp sinh nhật. T Flora luôn đính kèm thiệp chúc mừng miễn phí và gói dưỡng hoa để người nhận dễ dàng chăm sóc bình hoa sau khi nhận quà. Trước khi giao hàng, cửa hàng chụp ảnh thực tế gửi quý khách xem trước nhằm đảm bảo đúng mẫu và đúng hẹn. Bó hoa được bọc giấy chống thấm giúp giữ tay khô ráo khi cầm lâu.',
'fixed',490000,0,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-sinh-nhat';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'SN04','gio-hoa-sinh-nhat-me-yeu-am-ap','Giỏ hoa sinh nhật Mẹ Yêu Ấm Áp',id,'/assets/images/banner_fresh_flowers_1796178283083.jpg',
'Giỏ hoa cắm xốp gồm hồng kem, mẫu đơn và cẩm chướng tôn vinh sự dịu hiền, ấm áp.',
'Giỏ hoa sinh nhật Mẹ Yêu Ấm Áp được thiết kế với tất cả sự trân trọng dành cho mẹ, bà hoặc những người phụ nữ lớn tuổi trong gia đình. Bảng màu ấm áp gồm hồng dâu, kem sữa, tím nhạt và sắc xanh tự nhiên mang lại cảm giác bình yên, gần gũi ngay khi đặt trong phòng khách gia đình.

Thợ hoa của T Flora kết hợp hoa cẩm chướng biểu trưng cho lòng hiếu thảo cùng hoa hồng Đà Lạt nở đều và cúc mẫu đơn sang trọng. Vì hoa được cắm sẵn vào cốt xốp giữ ẩm trong chiếc giỏ mây chắc chắn, mẹ không cần mất công cắt tỉa hay thay bình mà chỉ cần châm thêm chút nước sạch mỗi ngày để giữ hoa tươi lâu.

Món quà giúp bạn gửi trọn lời chúc sức khỏe, niềm vui và sự sum vầy dù đang ở gần hay ở xa không kịp về dự tiệc. T Flora hỗ trợ ghi nắn nót lời chúc lên thiệp chúc mừng, giao hoa tận nhà đúng khung giờ sum họp gia đình và gửi ảnh xác nhận đầy đủ để bạn yên tâm. Ngoài ra, quý khách có thể yêu cầu thêm một giỏ trái cây nhỏ kèm theo để bữa tiệc gia đình thêm trọn vẹn.',
'fixed',760000,0,1,1,0,'in_stock'
FROM categories WHERE slug='hoa-sinh-nhat';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'SN05','hop-hoa-sinh-nhat-cam-tu-cau-ngot-ngao','Hộp hoa sinh nhật Cẩm Tú Cầu Ngọt Ngào',id,'/assets/images/product_pink_roses_1796178282367.jpg',
'Hộp hoa chữ nhật sang trọng phối cẩm tú cầu, hồng phấn và hoa phụ theo mùa.',
'Hộp hoa sinh nhật Cẩm Tú Cầu Ngọt Ngào là mẫu quà tặng hiện đại kết hợp giữa vẻ tròn đầy của cẩm tú cầu và nét quyến rũ của hoa hồng phấn. Đặt trong hộp giấy mỹ thuật cứng cáp tông kem sữa, từng bông hoa được cắm xen kẽ tầng cao thấp tạo nên vẻ bề ngoài gọn gàng mà vẫn vô cùng thu hút.

Điểm tiện lợi của hộp hoa sinh nhật là khả năng đặt ngay trên bàn tiệc tại nhà hàng, quán ăn hoặc bàn làm việc văn phòng mà không sợ nghiêng đổ. Lớp xốp ngậm nước bên trong giữ cho các bông cẩm tú cầu và hoa hồng luôn căng mọng suốt nhiều giờ tiệc tùng lẫn nhiều ngày trưng bày sau đó.

Mẫu hoa phù hợp cho sinh nhật bạn gái, đồng nghiệp nữ, đối tác hoặc kỷ niệm tuổi mới của người thân yêu. Khi đặt hàng tại T Flora, hộp hoa được đi kèm túi xách giấy lịch sự, thiệp chúc mừng viết theo yêu cầu và dịch vụ giao hoả tốc đúng giờ để tạo bất ngờ trọn vẹn cho người nhận. Sau khi sử dụng xong, chiếc hộp cứng sang trọng còn có thể tận dụng để cất giữ đồ lưu niệm rất tiện lợi.',
'fixed',840000,790000,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-sinh-nhat';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'SN06','bo-hoa-sinh-nhat-red-velvet-nong-nan','Bó hoa sinh nhật Red Velvet Nồng Nàn',id,'/assets/images/product_pink_roses_1796178282367.jpg',
'Hồng đỏ nhung bông lớn phối lá bạc và giấy gói đen kem tương phản đầy thu hút.',
'Bó hoa sinh nhật Red Velvet Nồng Nàn dành cho những lời chúc sinh nhật giàu cảm xúc và sâu sắc nhất. Sắc đỏ nhung cổ điển của những bông hồng tuyển chọn nổi bật trên nền giấy gói đen tuyền viền kem sang trọng, tạo nên phong thái cuốn hút và trưởng thành khó lẫn.

Để bó hoa không bị nặng nề, thợ hoa của T Flora phối thêm nhành lá bạc eucalyptus mềm mại và vài cụm hoa baby trắng nhỏ li ti như ánh sao đêm. Mỗi cánh hồng được nâng niu giữ nguyên độ căng mọng, giúp bó hoa luôn rực rỡ dưới ánh đèn buổi tiệc tối lãng mạn.

Đây là món quà lý tưởng để tặng vợ, người yêu trong dịp sinh nhật hoặc kết hợp cùng bữa tối kỷ niệm đặc biệt. Quý khách có thể nhắn thêm lời tỏ tình hoặc lời chúc riêng tư để cửa hàng ghi thiệp cẩn thận và niêm phong kín đáo. T Flora nhận giao đúng giờ hẹn tại nhà riêng hoặc nhà hàng, kèm ảnh chụp thành phẩm gửi trước cho người đặt. Mỗi bông hồng đều được loại bỏ gai cẩn thận để an toàn khi ôm tay.',
'fixed',750000,0,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-sinh-nhat';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'SN07','bo-hoa-sinh-nhat-cuc-hoa-mi-xinh-xan','Bó hoa sinh nhật Cúc Họa Mi Xinh Xắn',id,'/assets/images/graduation_bouquet_1796181826471.jpg',
'Cúc họa mi hoặc cúc tana phối hồng kem và giấy kraft mộc mạc, giá vừa vặn dễ tặng.',
'Bó hoa sinh nhật Cúc Họa Mi Xinh Xắn mang vẻ đẹp mộc mạc, trong trẻo và gần gũi với mức ngân sách nhẹ nhàng nhưng vẫn rất chỉn chu. Những bông cúc trắng nhụy vàng tươi tắn điểm xuyết cùng ba đến năm bông hồng kem dịu mắt tạo nên cảm giác tươi mới như một buổi sáng mùa thu thanh lành.

T Flora sử dụng giấy gói kraft Nhật hoặc giấy lụa mờ tông be ấm áp, thắt nơ vải bố đơn giản nhưng tinh tế, rất hợp với phong cách nhẹ nhàng, tự nhiên. Bó hoa có kích thước vừa tay, dễ mang theo khi gặp gỡ bạn bè tại quán cà phê hay tặng bất ngờ tại lớp học, văn phòng.

Đây là lựa chọn phổ biến cho sinh nhật bạn bè, đồng nghiệp, em nhỏ hoặc những dịp muốn gửi một niềm vui nho nhỏ đúng ngày đặc biệt. Dù giá thành dễ tiếp cận, T Flora vẫn chuẩn bị đầy đủ túi giấy, thiệp chúc mừng và chụp ảnh sản phẩm thật trước khi giao để đảm bảo trải nghiệm dịch vụ trọn vẹn nhất. Để hoa cúc và hoa hồng giữ độ tươi lâu, bạn chỉ cần đặt bình ở nơi thoáng mát tránh nắng gắt.',
'fixed',390000,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-sinh-nhat';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'SN08','combo-sinh-nhat-hoa-tuoi-va-trai-cay','Combo Sinh Nhật Hoa Tươi & Trái Cây',id,'/assets/images/banner_fruit_basket_1796178283332.jpg',
'Giỏ quà kết hợp hoa hồng sinh nhật và trái cây nhập khẩu tươi ngon, thiết thực và ý nghĩa.',
'Combo Sinh Nhật Hoa Tươi & Trái Cây là lựa chọn ngày càng được nhiều gia đình và doanh nghiệp ưa chuộng nhờ tính thiết thực song hành cùng vẻ đẹp thẩm mỹ. Trong cùng một chiếc giỏ mây thanh lịch, một nửa là cụm hoa hồng pastel tươi tắn chúc mừng tuổi mới, nửa còn lại là trái cây nhập khẩu tuyển chọn như táo Envy, nho không hạt, cam vàng và lê ngọt.

Cách kết hợp này mang thông điệp vừa chúc người nhận luôn rạng rỡ như hoa, vừa chúc sức khỏe dồi dào và cuộc sống ngọt ngào viên mãn. Mọi thành phần đều được đóng gói tách lớp vệ sinh, lót đệm êm ái và thắt nơ lụa đồng điệu.

Combo rất thích hợp làm quà sinh nhật cho bố mẹ, sếp, đối tác hoặc đồng nghiệp trong tập thể phòng ban cùng gửi tặng. Quý khách có thể yêu cầu thay đổi tông hoa hoặc bổ sung loại trái cây yêu thích của người nhận. T Flora hỗ trợ viết thiệp miễn phí, giao đúng giờ tổ chức tiệc và chụp ảnh sản phẩm hoàn chỉnh gửi duyệt trước. Nhờ quy trình chọn quả mỗi sáng sớm, giỏ quà luôn giữ trọn vị giòn ngọt tự nhiên.',
'fixed',1280000,1190000,1,1,1,'in_stock'
FROM categories WHERE slug='hoa-sinh-nhat';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'SN09','thiet-ke-hoa-sinh-nhat-theo-cung-hoang-dao','Hoa sinh nhật Thiết Kế Theo Cá Tính Riêng',id,'/assets/images/banner_fresh_flowers_1796178283083.jpg',
'Tư vấn chọn loài hoa, bảng màu và thông điệp thiệp theo độ tuổi, tính cách người nhận.',
'Hoa sinh nhật Thiết Kế Theo Cá Tính Riêng giúp bạn tạo nên món quà độc bản mang dấu ấn cá nhân sâu sắc dành cho người nhận đặc biệt. Thay vì chọn một mẫu cố định, bạn chỉ cần chia sẻ cùng T Flora về độ tuổi, màu sắc yêu thích, loài hoa kỷ niệm hoặc phong cách sống của người được tặng để đội ngũ thợ hoa gợi ý phương án phối hoa phù hợp nhất.

Từ những bó hoa dáng dài phóng khoáng, bó hoa phối tông tím mộng mơ cho đến giỏ hoa rực rỡ sắc cam nhiệt đới, T Flora đều tỉ mỉ chọn hoa theo mùa và điều chỉnh tỷ lệ cân đối theo ngân sách bạn đề xuất. Mỗi thiết kế hoàn thiện đều đi kèm thiệp riêng được chăm chút từng câu chữ.

Dịch vụ nhận tư vấn và báo giá linh hoạt cho các dịp sinh nhật đặc biệt như sinh nhật tròn tuổi, kỷ niệm cột mốc trưởng thành hoặc tạo bất ngờ cho người thương. Trước khi giao hàng, cửa hàng luôn gửi hình ảnh sản phẩm thật để bạn xem kỹ và điều chỉnh nếu cần. Nhờ sự tận tâm trong từng công đoạn chọn hoa và phối giấy gói, món quà sinh nhật cá nhân hóa luôn để lại kỷ niệm đáng nhớ nhất.',
'contact',0,0,1,0,1,'in_stock'
FROM categories WHERE slug='hoa-sinh-nhat';

-- 5. QUÀ TẶNG DOANH NGHIỆP (qua-tang-doanh-nghiep): +8 sản phẩm (DN02 - DN09)
INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'DN02','gio-qua-tri-an-doi-tac-thanh-cong','Giỏ quà Tri Ân Đối Tác Thành Công',id,'/assets/images/product_fruit_gift_1796178284084.jpg',
'Giỏ trái cây nhập khẩu cao cấp phối hoa tươi và thiệp in logo thương hiệu doanh nghiệp.',
'Giỏ quà Tri Ân Đối Tác Thành Công được T Flora chuẩn bị riêng theo tiêu chuẩn quà tặng doanh nghiệp, đề cao sự chỉn chu, đồng bộ và giá trị sử dụng thiết thực. Giỏ quà gồm các loại trái cây nhập khẩu tuyển chọn kỹ lưỡng như táo Envy, nho mẫu đơn hoặc nho đen, lê Hàn Quốc và cam vàng mọng nước, kết hợp cùng cụm hoa hồng điểm xuyết sang trọng.

Điểm khác biệt của dòng quà doanh nghiệp là khả năng tùy biến thiệp chúc mừng có gắn tên công ty, logo hoặc chữ ký đại diện ban lãnh đạo trên nền giấy mỹ thuật dày dặn. Giỏ mây được bọc màng giữ vệ sinh cẩn thận, thắt nơ đồng bộ màu nhận diện của doanh nghiệp gửi tặng.

Sản phẩm rất phù hợp cho các dịp tri ân khách hàng VIP cuối năm, kỷ niệm hợp tác song phương, chúc mừng đối tác mở rộng chi nhánh hoặc gửi tặng dịp lễ lớn. T Flora hỗ trợ xuất chứng từ hóa đơn theo quy định, nhận giao đa điểm trong cùng ngày và gửi báo cáo hình ảnh từng điểm giao nhận rõ ràng cho bộ phận hành chính nhân sự.',
'fixed',1390000,0,1,1,1,'in_stock'
FROM categories WHERE slug='qua-tang-doanh-nghiep';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'DN03','hop-qua-doanh-nghiep-tinh-hoa-ket-noi','Hộp quà Doanh Nghiệp Tinh Hoa Kết Nối',id,'/assets/images/banner_fruit_basket_1796178283332.jpg',
'Hộp quà trái cây tuyển chọn gọn đẹp, dễ vận chuyển hàng loạt và gắn thẻ thương hiệu.',
'Hộp quà Doanh Nghiệp Tinh Hoa Kết Nối là giải pháp quà tặng hiện đại dành cho các công ty cần trao gửi số lượng lớn đến khách hàng, đối tác hoặc đội ngũ nhân sự xuất sắc. Thiết kế dạng hộp cứng có quai xách tiện lợi giúp việc bảo quản, di chuyển và trao nhận trở nên gọn gàng, lịch sự ngay tại văn phòng hoặc hội nghị.

Bên trong mỗi hộp quà là những loại trái cây tươi ngon có độ bền cao khi vận chuyển như táo đỏ nhập khẩu, cam vàng, kiwi vàng và nho không hạt được đặt gọn trong khay lót sạch sẽ. T Flora hỗ trợ thiết kế đai hộp hoặc thiệp gắn logo công ty với tông màu trang nhã, giúp gia tăng dấu ấn thương hiệu một cách tinh tế.

Sản phẩm rất thích hợp cho các chương trình hội nghị khách hàng, lễ tổng kết quý, mừng ngày doanh nhân hoặc quà tặng phúc lợi nội bộ. Đội ngũ T Flora nhận lên kế hoạch giao hàng theo danh sách nhiều địa chỉ khác nhau, kiểm soát chất lượng từng hộp trước khi xuất xưởng và cung cấp đầy đủ chứng từ cần thiết.',
'contact',0,0,1,1,1,'preorder'
FROM categories WHERE slug='qua-tang-doanh-nghiep';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'DN04','bo-hoa-su-kien-va-hoi-nghi-chuan-muc','Bó hoa Sự Kiện & Hội Nghị Chuẩn Mực',id,'/assets/images/banner_fresh_flowers_1796178283083.jpg',
'Bó hoa cầm tay dáng dài trang trọng dành tặng diễn giả, khách mời và lễ trao giải.',
'Bó hoa Sự Kiện & Hội Nghị Chuẩn Mực được thiết kế theo phom dáng dài hoặc tròn cao ráo, giúp người nhận dễ dàng ôm gọn khi đứng trên sân khấu và nổi bật trên khung hình truyền thông. T Flora lựa chọn những loài hoa có cánh dày, đứng form tốt dưới ánh đèn hội trường như hoa hồng nhập, hoa ly, hướng dương hoặc lan mokara phối cùng lá xanh bóng đẹp.

Lớp giấy gói tối giản nhưng cứng cáp giữ phom bó hoa luôn thẳng thớm suốt thời gian chờ lễ vinh danh, đồng thời được cấp ẩm đủ để hoa không bị rũ cánh giữa buổi hội thảo kéo dài. Cửa hàng có thể điều chỉnh số lượng từ vài bó đến hàng chục bó đồng đều kích thước và màu sắc theo đúng màu chủ đề sự kiện.

Mẫu hoa phù hợp dùng trong lễ ký kết hợp đồng, lễ vinh danh nhân viên, hội thảo khách hàng hoặc đón tiếp đối tác quan trọng tại sân bay, sảnh khách sạn. T Flora giao hoa sớm trước giờ khai mạc để ban tổ chức kịp kiểm tra và chuẩn bị hậu cần chu đáo.',
'fixed',550000,0,1,0,1,'in_stock'
FROM categories WHERE slug='qua-tang-doanh-nghiep';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'DN05','chau-lan-doanh-nghiep-vinh-hoa','Chậu Lan Doanh Nghiệp Vinh Hoa',id,'/assets/images/orchid_pot_1796181827277.jpg',
'Chậu lan hồ điệp ghép sứ cao cấp trưng sảnh lễ tân, phòng họp hoặc biếu lãnh đạo.',
'Chậu Lan Doanh Nghiệp Vinh Hoa là dòng quà tặng đẳng cấp với sức sống bền bỉ kéo dài từ bốn đến sáu tuần, thường được các tập đoàn và doanh nghiệp lựa chọn để gửi tặng ban lãnh đạo, đối tác lâu năm hoặc trưng bày tại sảnh chính công ty. Hoa lan hồ điệp mang vẻ đẹp điềm đạm, sang trọng và biểu trưng cho sự phát triển vững vàng.

Từng cành lan được T Flora tuyển chọn kỹ với thân mập, lá xanh bóng và chuỗi nụ phân bố đều từ gốc đến ngọn. Hoa được ghép nghệ thuật vào chậu gốm men sứ cao cấp kết hợp cùng tiểu cảnh xanh dịu mắt, tạo nên điểm nhấn thanh tao cho không gian phòng giám đốc hoặc quầy lễ tân.

Khách hàng doanh nghiệp có thể tùy chọn số lượng cành theo ý nghĩa phong thủy và màu sắc như trắng tinh khôi, vàng tài lộc hoặc tím sang trọng. Sản phẩm đi kèm bảng tên chúc mừng gắn khéo léo trên chậu, hướng dẫn tưới chăm đơn giản và dịch vụ giao tận văn phòng an toàn bằng xe chuyên dụng. T Flora hỗ trợ đầy đủ hóa đơn chứng từ và giao đúng lịch hẹn đã thống nhất với bộ phận lễ tân.',
'contact',0,0,1,1,1,'in_stock'
FROM categories WHERE slug='qua-tang-doanh-nghiep';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'DN06','set-hoa-ban-tiec-va-le-tan-dinh-ky','Set hoa Bàn Tiệc & Lễ Tân Định Kỳ',id,'/assets/images/banner_fresh_flowers_1796178283083.jpg',
'Cung cấp hoa tươi thay mới hàng tuần cho quầy lễ tân văn phòng, showroom và nhà hàng.',
'Set hoa Bàn Tiệc & Lễ Tân Định Kỳ giúp không gian đón tiếp của doanh nghiệp luôn tươi mới, chuyên nghiệp và tạo ấn tượng thân thiện ngay từ giây phút khách hàng bước vào sảnh. Mỗi tuần, T Flora sẽ thiết kế bình hoa mới theo chủ đề mùa vụ, kết hợp đa dạng hoa hồng, hoa ly, cẩm tú cầu, lan và lá trang trí để văn phòng luôn có diện mạo sinh động.

Dịch vụ được xây dựng linh hoạt theo ngân sách hàng tháng và lịch thay hoa cố định vào đầu tuần hoặc trước các buổi họp quan trọng. Toàn bộ bình gốm hoặc thủy tinh sẽ được nhân viên T Flora luân phiên vệ sinh, thay nước và xử lý dưỡng hoa sẵn trước khi bàn giao, giúp bộ phận văn phòng không tốn thêm thời gian chăm sóc.

Giải pháp rất phù hợp cho văn phòng công ty, khách sạn boutique, phòng khám nha khoa, spa và showroom ô tô hoặc nội thất. Quý khách sẽ nhận được báo giá trọn gói minh bạch theo tháng, hỗ trợ xuất hóa đơn đầy đủ và cam kết thay mới nhanh chóng nếu cần phục vụ sự kiện đột xuất.',
'contact',0,0,1,0,0,'in_stock'
FROM categories WHERE slug='qua-tang-doanh-nghiep';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'DN07','combo-qua-ngay-le-8-3-va-20-10','Combo Quà Doanh Nghiệp Dịp Lễ 8/3 & 20/10',id,'/assets/images/product_pink_roses_1796178282367.jpg',
'Đặt số lượng lớn bó hoa mini hoặc hộp quà trái cây kèm thiệp riêng tặng nhân viên nữ.',
'Combo Quà Doanh Nghiệp Dịp Lễ 8/3 & 20/10 được tối ưu để doanh nghiệp dễ dàng chuẩn bị đồng loạt những phần quà tinh tế dành tặng toàn thể cán bộ nhân viên nữ hoặc khách hàng thân thiết trong các ngày lễ lớn. Tùy theo mức ngân sách mỗi suất quà, T Flora gợi ý các mẫu bó hoa tươi mini xinh xắn, hộp hoa để bàn hoặc hộp trái cây tươi gọn nhẹ.

Tất cả các phần quà đều được đóng gói đồng đều về kích thước, phối ruy băng theo màu nhận diện công ty và gắn thiệp in lời chúc từ ban giám đốc. Việc đặt trước theo số lượng giúp T Flora chủ động nguồn hoa tươi giá tốt và đảm bảo chất lượng từng bó hoa từ phần đầu tiên đến phần cuối cùng.

Đội ngũ giao vận của cửa hàng có kinh nghiệm xử lý đơn hàng số lượng từ hai mươi đến hàng trăm phần quà trong cùng một buổi sáng tại các tòa nhà văn phòng. Quý khách được gửi trước mẫu thử để duyệt kiểu dáng, hỗ trợ hóa đơn chứng từ đầy đủ và giao đúng giờ phát quà nội bộ.',
'contact',0,0,1,1,1,'preorder'
FROM categories WHERE slug='qua-tang-doanh-nghiep';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'DN08','ke-hoa-chuc-mung-ky-niem-thanh-lap','Kệ hoa Chúc Mừng Kỷ Niệm Thành Lập',id,'/assets/images/product_opening_stand_1796178284139.jpg',
'Kệ hoa hai tầng trang trọng mang sắc màu thương hiệu chúc mừng cột mốc doanh nghiệp.',
'Kệ hoa Chúc Mừng Kỷ Niệm Thành Lập là món quà trang trọng thể hiện sự gắn bó và lời chúc thịnh vượng gửi tới đối tác trong ngày đánh dấu cột mốc phát triển mới. Thiết kế sử dụng các loại hoa cao cấp như lan hồ điệp, hoa hồng nhập, hoa đồng tiền kép và cẩm tú cầu được sắp đặt theo tầng lớp bề thế, hài hòa.

Đội ngũ T Flora đặc biệt chú trọng vào phần bảng chúc mừng đi kèm, đảm bảo trình bày chuẩn xác tên doanh nghiệp chúc mừng, tên đơn vị nhận và thông điệp kỷ niệm trang nhã. Màu hoa và dải lụa trang trí có thể điều chỉnh linh hoạt để tôn lên không khí trang trọng của buổi gala hoặc lễ kỷ niệm tại văn phòng.

Đây là lựa chọn hàng đầu của các phòng ban đối ngoại và doanh nghiệp khi chúc mừng sinh nhật công ty đối tác, kỷ niệm hợp tác hay lễ ra mắt sản phẩm mới. T Flora hỗ trợ đặt lịch giao chính xác trước giờ đón khách, gửi ảnh nghiệm thu tại chỗ và cung cấp đầy đủ thông tin thanh toán chuyển khoản tiện lợi.',
'fixed',1950000,1850000,1,0,1,'in_stock'
FROM categories WHERE slug='qua-tang-doanh-nghiep';

INSERT OR IGNORE INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock)
SELECT 'DN09','gio-qua-doanh-nghiep-le-tet-sum-vay','Giỏ quà Doanh Nghiệp Lễ Tết Sum Vầy',id,'/assets/images/product_fruit_gift_1796178284084.jpg',
'Giỏ trái cây nhập khẩu tuyển chọn kết hợp nơ đỏ vàng và thiệp chúc mừng năm mới.',
'Giỏ quà Doanh Nghiệp Lễ Tết Sum Vầy là sự lựa chọn an toàn và giàu ý nghĩa sức khỏe mỗi dịp lễ lớn, Tết Nguyên Đán hoặc Tết Trung Thu. Giỏ quà tập trung vào những loại trái cây nhập khẩu có hình thức đẹp, màu sắc cát tường như táo đỏ Envy, cam vàng, nho xanh không hạt, lê vàng và kiwi cao cấp.

Từng giỏ quà được xếp cân đối trong giỏ mây vững chắc, điểm xuyết hoa lụa hoặc hoa tươi bền màu cùng nơ đỏ thẫm tạo không khí ấm áp, sung túc. Với các đơn hàng doanh nghiệp đặt sớm, T Flora hỗ trợ thiết kế thiệp chúc Tết mang dấu ấn thương hiệu riêng và phân chia lịch giao hàng linh hoạt đến từng địa chỉ đối tác.

Việc biếu tặng giỏ trái cây tươi thay cho các phần quà truyền thống quen thuộc luôn được khách hàng đánh giá cao bởi sự tinh tế và tốt cho sức khỏe gia đình. T Flora cam kết nguồn trái cây tươi mới nhập kho mỗi ngày, đóng gói cẩn thận và gửi ảnh xác nhận từng đơn hàng hoàn tất. Với đơn số lượng lớn, cửa hàng luôn có chính sách chiết khấu hợp lý và đội ngũ điều phối giao hàng đúng hẹn.',
'fixed',1480000,0,1,0,1,'in_stock'
FROM categories WHERE slug='qua-tang-doanh-nghiep';
