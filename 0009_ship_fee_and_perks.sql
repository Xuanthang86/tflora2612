UPDATE settings
SET v = '30000'
WHERE k = 'ship_fee' AND (v = '' OR v = '0');

UPDATE settings
SET v = TRIM(REPLACE(REPLACE(v, 'Miễn phí giao hàng đơn từ 900.000đ hoặc dưới 7km', 'Miễn phí giao hàng đơn từ 900.000đ'), ' hoặc dưới 7km', ''))
WHERE k = 'perks';
