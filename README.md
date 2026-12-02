# T Flora – Hoa tươi & Giỏ quà trái cây

Website bán hàng chuẩn SEO, hệ thống Admin RBAC phân cấp vai trò và hệ thống REST API tích hợp AI (OpenAPI 3.1) cho thương hiệu **T Flora** (`https://tflora.xuanthang.io.vn/`), chạy trên **Cloudflare Workers + D1 + ImageKit** và **Node.js (dev/local)**.

---

## 1. Cấu trúc mã nguồn

```text
├── server.ts                  # Express + SQLite D1 adapter phục vụ dev/local (port 3000)
├── worker.ts                  # Entrypoint Cloudflare Worker (router Public, AI v1, Admin, SSR/SEO)
├── src/
│   ├── types.ts               # Định nghĩa kiểu dữ liệu D1, Env, AuthCtx
│   ├── rbac.ts                # Khai báo Roles, Permissions & 25 AI Token Scopes
│   ├── utils.ts               # Helpers bảo mật (PBKDF2, SHA-256, rate limit), validate, upload ImageKit
│   ├── resources.ts           # Router dùng chung cho Admin & AI v1 (Sản phẩm, Ảnh, Media, Danh mục, Chuyên mục, Bài viết, Banner, Đối tác, Khuyến mãi, Cấu hình, Thống kê)
│   ├── seo.ts                 # SSR HTML meta, canonical, OpenGraph, Twitter Card, JSON-LD, sitemap.xml, robots.txt
│   └── openapi.ts             # Sinh OpenAPI 3.1.0 Spec động tại GET /api/ai/openapi.json
├── index.html                 # Giao diện khách hàng (SPA + hydration trên SSR)
├── admin.html                 # Trang quản trị & quản lý AI Token
├── migrations/                # Các file migration SQL tuần tự cho Cloudflare D1 (0001_init.sql → 0013_*.sql)
├── prepare-cf.mjs             # Script đồng bộ public/ khi build Cloudflare Workers
└── wrangler.jsonc             # Cấu hình Cloudflare Workers & D1
```

---

## 2. Chạy local (Node.js)

1. Cài dependencies:
   ```bash
   npm install
   ```
2. Tạo file `.env` từ `.env.example`:
   - `SETUP_TOKEN`: Mã bảo mật khởi tạo tài khoản Super Admin đầu tiên.
   - `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_URL_ENDPOINT`: Cấu hình ImageKit (tùy chọn; nếu chưa cấu hình, upload server tự fallback sang inline dưới 270KB).
3. Kiểm tra TypeScript & build:
   ```bash
   npm run check
   npm run build
   ```
4. Chạy dev server (cổng `3000`):
   ```bash
   npm run dev
   ```
5. Truy cập `http://localhost:3000/admin` → mở mục **Khởi tạo tài khoản Super Admin** để tạo tài khoản đầu tiên.

---

## 3. Hệ thống Phân quyền RBAC & Upload bảo mật

- **Vai trò hỗ trợ (`src/rbac.ts`)**:
  - `super_admin` (**Super Admin**, cấp 100): Toàn quyền hệ thống, quản lý tất cả vai trò, tạo/thu hồi **AI API Token**, sao lưu & khôi phục dữ liệu JSON.
  - `sub_admin` (**Phó quản trị**, cấp 80): Quản trị vận hành và quản lý tài khoản cấp thấp hơn; **không thể** tạo/sửa/xóa `super_admin`, không được cấp quyền `users.manage`, `ai_tokens.manage`, `backup.manage`.
  - `admin` (**Quản lý**, cấp 60): Quản trị vận hành website theo phạm vi quyền được cấp.
  - `content_manager`, `product_manager` (cấp 40): Quản lý chuyên sâu nội dung hoặc danh mục/sản phẩm.
  - `editor`, `orders`, `content` (cấp 20): Soạn thảo hoặc xử lý đơn hàng.
- **Upload ảnh phía server (`POST /api/admin/media/upload` & `POST /api/ai/v1/media/upload`)**:
  - Kiểm tra **magic bytes** thực tế (JPG/JPEG/PNG/WebP), giới hạn tối đa `5MB`.
  - Hỗ trợ cả `multipart/form-data` (field `file`) lẫn JSON (`data_url` hoặc `data_base64`).
  - `IMAGEKIT_PRIVATE_KEY` chỉ xử lý ở server/Worker, tuyệt đối không trả xuống trình duyệt.
  - Tự động bảo vệ (`409 Conflict`) không cho xóa ảnh trong Media Library nếu ảnh đang được gắn ở sản phẩm, gallery, bài viết, danh mục, banner hoặc đối tác.

---

## 4. API Tích hợp AI (`/api/ai/v1/*`) & OpenAPI 3.1

- **OpenAPI 3.1.0 Spec**: `GET /api/ai/openapi.json`
- **Xác thực**: Header `Authorization: Bearer tf_ai_...` hoặc `X-API-Key: tf_ai_...`.
  - AI Token bị chặn hoàn toàn khi gọi `/api/admin/*` (`403`).
  - Session cookie quản trị bị từ chối khi gọi `/api/ai/v1/*` (`401`).
  - Kiểm tra **rate limit** theo cấu hình từng token (`429`), kiểm tra `active` & `expires_at` (`403`), và lưu vết toàn bộ vào bảng `api_logs`.
- **25 Scopes chi tiết**:
  - `products:read`, `products:write`, `products:delete`
  - `categories:read`, `categories:write`, `categories:delete`
  - `media:read`, `media:write`, `media:delete`
  - `posts:read`, `posts:write`, `posts:publish`, `posts:delete`
  - `post_categories:read`, `post_categories:write`, `post_categories:delete`
  - `banners:read`, `banners:write`
  - `partners:read`, `partners:write`
  - `promotions:read`, `promotions:write`
  - `settings:read`, `settings:write`
  - `orders:stats` *(chỉ đọc số liệu tổng hợp, không chứa họ tên/SĐT/địa chỉ khách hàng)*

### Các nhóm Endpoint AI (`/api/ai/v1`)
- **Kiểm tra Token**: `GET /me`
- **Sản phẩm**:
  - `GET /products` *(lọc `q`, `category_id`, `status`, `price_mode`, `deleted`, `page`, `limit`)*
  - `POST /products`
  - `GET / PUT / PATCH / DELETE /products/{id}` *(mặc định xóa mềm; `?hard=1` xóa cứng nếu chưa có đơn hàng)*
  - `POST /products/{id}/restore`
- **Gallery ảnh sản phẩm**:
  - `GET / POST / PUT /products/{id}/images` *(`PUT` hỗ trợ `image_ids` sắp xếp lại hoặc `images` thay thế bộ ảnh)*
  - `GET / PUT / PATCH / DELETE /products/{id}/images/{imgId}`
- **Thư viện hình ảnh (Media)**:
  - `GET /media`
  - `POST /media/upload`
  - `GET / PUT / PATCH / DELETE /media/{id}`
- **Danh mục sản phẩm**:
  - `GET / POST /categories`
  - `GET / PUT / PATCH / DELETE /categories/{id}`
  - `POST /categories/{id}/assign-products`
- **Chuyên mục bài viết**:
  - `GET / POST /post-categories`
  - `GET / PUT / PATCH / DELETE /post-categories/{id}` *(chặn xóa `409` nếu còn bài viết)*
  - `POST /post-categories/{id}/assign-posts`
- **Bài viết**:
  - `GET / POST /posts` *(lọc `q`, `status`, `category_id`, `tag`, `deleted`, `page`, `limit`)*
  - `GET / PUT / PATCH / DELETE /posts/{id}`
  - `POST /posts/{id}/publish`, `POST /posts/{id}/unpublish`, `POST /posts/{id}/restore`
- **Banner, Đối tác, Khuyến mãi & Cấu hình cửa hàng**:
  - `GET / POST /banners`, `GET / PUT / PATCH / DELETE /banners/{id}`
  - `GET / POST /partners`, `GET / PUT / PATCH / DELETE /partners/{id}`
  - `GET / POST /promotions`, `GET / PUT / PATCH / DELETE /promotions/{id}`
  - `GET / PUT / PATCH /settings`
- **Thống kê đơn hàng (không PII)**: `GET /orders/summary`

---

## 5. Hướng dẫn kết nối ChatGPT Custom GPT Actions

1. Đăng nhập **Super Admin** tại `/admin` → mở tab **API Token AI**.
2. Nhấn **Tạo token AI mới**, đặt tên (ví dụ `ChatGPT Assistant`), chọn các **Scopes** cần thiết, giới hạn tốc độ & thời hạn → sao chép chuỗi token `tf_ai_...` *(chỉ hiển thị 1 lần)*.
3. Mở **ChatGPT** → **Explore GPTs** → **Create** → chuyển sang tab **Configure** → **Actions** → **Create new action**.
4. Nhấn **Import from URL**, nhập: `https://tflora.xuanthang.io.vn/api/ai/openapi.json` → **Import**.
5. Tại mục **Authentication**: chọn **API Key** → **Auth Type: Bearer** → dán token `tf_ai_...` → **Save**.
6. Bật thử nghiệm bằng prompt: *"Hãy kiểm tra quyền token hiện tại qua endpoint getTokenInfo và liệt kê 5 sản phẩm mới nhất."*

---

## 6. Triển khai lên Cloudflare Workers + D1

1. Cấu hình `database_id` trong `wrangler.jsonc`.
2. Đồng bộ assets vào `public/`: `npm run build` *(giữ các file migration trong `migrations/0001_...` → `0013_...`)*.
3. Áp dụng migration lên D1 remote:
   ```bash
   npx wrangler d1 migrations apply t-flora-db --remote
   ```
4. Cấu hình biến môi trường / secrets bảo mật trên Cloudflare (KHÔNG commit lên GitHub):
   ```bash
   npx wrangler secret put SETUP_TOKEN
   npx wrangler secret put IMAGEKIT_PRIVATE_KEY
   ```
   *(Tùy chọn thêm `IMAGEKIT_PUBLIC_KEY` và `IMAGEKIT_URL_ENDPOINT` trong Variables của Worker).*
5. Deploy Worker:
   ```bash
   npx wrangler deploy
   ```
