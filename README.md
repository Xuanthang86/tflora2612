# T Flora – hướng dẫn chạy và triển khai

## Chạy local
1. Cài Node.js 20+ rồi chạy `npm install`.
2. `npx wrangler d1 create t-flora-db` → chép `database_id` vào `wrangler.jsonc`.
3. `npm run db:local` (áp dụng migration vào D1 local).
4. Tạo file `.dev.vars`:
```
SETUP_TOKEN=chuoi-bi-mat-dai
IMAGEKIT_PRIVATE_KEY=private_xxx
IMAGEKIT_PUBLIC_KEY=public_xxx
IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/ten_cua_ban
```
5. `npm run dev`, mở http://localhost:8787. Cookie đăng nhập dùng `Secure`: nếu trình duyệt không nhận trên localhost, dùng Chrome hoặc truy cập qua HTTPS (`wrangler dev --local-protocol https`).

## Tạo Super Admin
Vào `/admin` → mở mục "Khởi tạo tài khoản Super Admin", nhập SETUP_TOKEN, email và mật khẩu (≥10 ký tự). Chỉ dùng được khi chưa có tài khoản nào.

## Deploy
1. `npm run db:prod`
2. `npx wrangler secret put SETUP_TOKEN` và `npx wrangler secret put IMAGEKIT_PRIVATE_KEY`; thêm `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_URL_ENDPOINT` ở Settings → Variables.
3. `npm run deploy` (hoặc đẩy lên GitHub rồi kết nối Workers Builds). Gắn domain riêng ở Settings → Domains & Routes.
4. Vào `/admin`, tạo Super Admin, rồi điền Cấu hình (hotline, Zalo, ngân hàng…) và thêm sản phẩm.

## Tình trạng
Đã viết: API (sản phẩm 2 chế độ giá, đơn hàng xác minh giá phía server, tư vấn, tra cứu, đăng nhập PBKDF2 + cookie HttpOnly, giới hạn tần suất, phân quyền theo vai trò, nhật ký thao tác, ký upload ImageKit), schema D1, storefront, admin.
Đã bổ sung: quản lý danh mục, khách hàng, trang chính sách (nội dung sửa trong Cấu hình).\nChưa làm: banner/bài viết/khuyến mãi/mã giảm giá/tài khoản nhân viên trong admin, SEO (trang sản phẩm hiện dùng hash-route nên Google khó lập chỉ mục; cần chuyển sang đường dẫn thật + sitemap), biểu đồ, thông báo email/Zalo, ảnh phụ của sản phẩm, tùy chọn sản phẩm. Chưa chạy thử trên Cloudflare.
