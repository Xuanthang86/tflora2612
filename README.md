# T Flora – Hoa tươi & Giỏ quà trái cây

Website bán hàng chuẩn SEO, quản trị nội dung và đơn hàng cho T Flora.

## Chạy local (Node.js)
1. Cài dependencies: `npm install`
2. Tạo file `.env` từ `.env.example` (tự đặt `SETUP_TOKEN` bí mật để khởi tạo tài khoản Super Admin).
3. Chạy `npm run dev` và mở `http://localhost:3000`.
4. Vào `/admin` → mở mục **Khởi tạo tài khoản Super Admin** để tạo tài khoản đầu tiên.

## Đưa lên Internet từ GitHub qua Cloudflare Workers + D1
1. Tạo D1 database: `npx wrangler d1 create t-flora-db`
   - Sao chép `database_id` trả về và điền vào `wrangler.jsonc`.
2. Chuẩn bị tài nguyên tĩnh & migrations cho Cloudflare:
   - Chạy `npm run build` (hệ thống tự động đồng bộ `index.html`, `admin.html` vào `public/` và các file `0001_...` → `0009_...` vào `migrations/`).
   - Chạy migration lên D1 production: `npx wrangler d1 migrations apply t-flora-db --remote`.
3. Thiết lập biến bảo mật trên Cloudflare (KHÔNG lưu vào GitHub):
   - Đặt mã khởi tạo tài khoản Admin: `npx wrangler secret put SETUP_TOKEN` (nhập một chuỗi bí mật dài, ví dụ 32 ký tự ngẫu nhiên).
   - Đặt khóa ImageKit (nếu dùng tải ảnh lên ImageKit): `npx wrangler secret put IMAGEKIT_PRIVATE_KEY`.
   - Thêm biến công khai `IMAGEKIT_PUBLIC_KEY` và `IMAGEKIT_URL_ENDPOINT` trong Cloudflare Dashboard → Workers & Pages → Settings → Variables.
4. Kết nối GitHub với Cloudflare Workers (hoặc deploy trực tiếp):
   - Push code sạch lên GitHub (file `.gitignore` đã loại trừ `.env`, `.dev.vars`, `*.db`).
   - Trong Cloudflare Dashboard → **Workers & Pages** → **Create** → **Import a repository** → chọn repo GitHub.
   - Cấu hình **Build command**: `npm run build`, **Deploy command**: `npx wrangler d1 migrations apply t-flora-db --remote && npx wrangler deploy`.

## Hướng dẫn tạo tài khoản Admin sau khi đưa lên Cloudflare
1. Mở trang quản trị tại `https://<ten-mien-cua-ban>/admin`.
2. Ở lần truy cập đầu tiên (khi chưa có tài khoản nào trong D1):
   - Mở mục **Khởi tạo tài khoản Super Admin (chỉ lần đầu)**.
   - Nhập đúng chuỗi `SETUP_TOKEN` bạn đã cài bằng lệnh `npx wrangler secret put SETUP_TOKEN`.
   - Nhập Họ tên, Email và Mật khẩu (tối thiểu 10 ký tự gồm chữ hoa, chữ thường, chữ số và ký tự đặc biệt).
   - Nhấn **Tạo tài khoản Super Admin** (chức năng khởi tạo sẽ tự động khóa vĩnh viễn sau khi tạo xong tài khoản đầu tiên).
3. Để tạo thêm tài khoản nhân viên (`Quản lý`, `Nhân viên đơn hàng`, `Nhân viên nội dung`):
   - Đăng nhập bằng tài khoản **Super Admin** tại `/admin`.
   - Chọn mục **Tài khoản** ở menu bên trái → điền Email, Họ tên, Vai trò, Mật khẩu → nhấn **Tạo tài khoản**.

## Lưu ý bảo mật GitHub
- File `.gitignore` đã loại trừ `.env`, `.env.*`, `.dev.vars`, `.wrangler/`, `*.db`, `node_modules/`.
- Không đưa `SETUP_TOKEN`, `IMAGEKIT_PRIVATE_KEY` hoặc file `.dev.vars` lên GitHub.
