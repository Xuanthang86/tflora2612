# T Flora – Hoa tươi & Giỏ quà trái cây

Website bán hàng chuẩn SEO, hệ thống Admin Management API phân quyền RBAC và API tích hợp AI cho thương hiệu T Flora.

## Chạy local (Node.js)
1. Cài dependencies: `npm install`
2. Tạo file `.env` từ `.env.example` (tự đặt `SETUP_TOKEN` bí mật để khởi tạo tài khoản Super Admin).
3. Chạy `npm run dev` và mở `http://localhost:3000`.
4. Vào `/admin` → mở mục **Khởi tạo tài khoản Super Admin** để tạo tài khoản đầu tiên.

## Hệ thống Phân quyền RBAC & API Quản trị
- **Vai trò hỗ trợ**:
  - `super_admin` (**Super Admin**): Toàn quyền hệ thống, quản lý tài khoản/phân quyền, tạo & thu hồi AI API Token, sao lưu/khôi phục JSON.
  - `admin` (**Quản lý**): Quản trị vận hành website theo phạm vi quyền được cấp (không quản lý tài khoản Super Admin/AI Token/Backup).
  - `product_manager` (**Quản lý sản phẩm**): Sản phẩm, danh mục, giá, tồn kho, SEO, khuyến mãi, thư viện ảnh.
  - `content_manager` (**Quản lý nội dung**): Bài viết, xuất bản/gỡ bài, thư viện ảnh, banner, đối tác.
  - `editor` (**Biên tập viên**): Soạn thảo & chỉnh sửa sản phẩm/bài viết nháp (không tự xuất bản hay xóa).
  - `orders`, `content`: Các vai trò vận hành chuyên biệt tương thích ngược.
- **Upload ảnh bảo mật phía Server (`POST /api/admin/media/upload`)**:
  - Kiểm tra magic bytes thực tế (chỉ chấp nhận JPG/JPEG/PNG/WebP, tối đa 5MB).
  - Khóa `IMAGEKIT_PRIVATE_KEY` chỉ sử dụng ở server/Worker, không bao giờ gửi xuống trình duyệt.

## API Tích hợp AI (`/api/ai/v1/*`) & ChatGPT Actions
- **OpenAPI 3.1 Spec**: `GET /api/ai/openapi.json`
- **Xác thực tách biệt**: Chỉ chấp nhận AI Token dạng `tf_ai_<random>` (`Authorization: Bearer ...` hoặc `X-API-Key`). Token AI bị từ chối ở `/api/admin/*` và phiên trình duyệt bị từ chối ở `/api/ai/v1/*`.
- **Phạm vi quyền (Scopes)**: `products:read/write/delete`, `categories:read/write/delete`, `media:read/write/delete`, `posts:read/write/publish/delete`, `orders:stats` (chỉ đọc thống kê tổng hợp, không lộ dữ liệu cá nhân khách hàng).
- **Kết nối ChatGPT Custom GPT Actions**:
  1. Đăng nhập **Super Admin** tại `/admin` → mở **API Token AI** → tạo token mới và chọn các Scope cho phép → sao chép token ngay lập tức.
  2. Vào ChatGPT → **Explore GPTs** → **Create** → **Configure** → **Actions** → **Create new action** → **Import from URL**: dán `https://<ten-mien>/api/ai/openapi.json`.
  3. Chọn **Authentication**: **API Key** → **Auth Type: Bearer** → dán token `tf_ai_...` → **Save**.

## Đưa lên Internet từ GitHub qua Cloudflare Workers + D1
1. Tạo D1 database: `npx wrangler d1 create t-flora-db`
   - Sao chép `database_id` trả về và điền vào `wrangler.jsonc`.
2. Chuẩn bị tài nguyên tĩnh & migrations cho Cloudflare:
   - Chạy `npm run build` (hệ thống tự động đồng bộ `index.html`, `admin.html` vào `public/` và các file `0001_...` → `0010_...` vào `migrations/`).
   - Chạy migration lên D1 production: `npx wrangler d1 migrations apply t-flora-db --remote`.
3. Thiết lập biến bảo mật trên Cloudflare (KHÔNG lưu vào GitHub):
   - Đặt mã khởi tạo tài khoản Admin: `npx wrangler secret put SETUP_TOKEN`
   - Đặt khóa ImageKit (nếu dùng lưu trữ ảnh ImageKit): `npx wrangler secret put IMAGEKIT_PRIVATE_KEY`
   - (Tùy chọn) Thêm biến `IMAGEKIT_PUBLIC_KEY` và `IMAGEKIT_URL_ENDPOINT` trong Cloudflare Dashboard → Workers & Pages → Settings → Variables.
4. Kết nối GitHub với Cloudflare Workers:
   - Push code sạch lên GitHub (`.gitignore` đã loại trừ `.env`, `.dev.vars`, `*.db`).
   - Cấu hình **Build command**: `npm run build`, **Deploy command**: `npx wrangler d1 migrations apply t-flora-db --remote && npx wrangler deploy`.
