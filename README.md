# T Flora – Hoa tươi & Giỏ quà trái cây

Website bán hàng chuẩn SEO, hệ thống Admin RBAC phân cấp vai trò và hệ thống REST API tích hợp AI (OpenAPI 3.1) cho thương hiệu **T Flora** (`https://tflora.xuanthang.io.vn/`), chạy trên **Cloudflare Workers + D1 + ImageKit** và **Node.js (dev/local)**.

---

## 1. Cấu trúc mã nguồn

```text
├── server.ts                  # Express + SQLite D1 adapter phục vụ dev/local (port 3000)
├── worker.ts                  # Entrypoint Cloudflare Worker (router Public, AI v1, Admin, SSR/SEO)
├── src/
│   ├── types.ts               # Định nghĩa kiểu dữ liệu D1, Env, AuthCtx
│   ├── rbac.ts                # Khai báo Roles, Permissions & 29 AI Token Scopes
│   ├── utils.ts               # Helpers bảo mật (PBKDF2, SHA-256, rate limit), validate, upload ImageKit & chống trùng SHA-256
│   ├── resources.ts           # Router dùng chung cho Admin & AI v1 (Sản phẩm, Ảnh, Media phân loại, Danh mục, Chuyên mục, Bài viết, Banner, Đối tác, Khuyến mãi, Cấu hình, Thống kê)
│   ├── seo.ts                 # SSR HTML meta, canonical, OpenGraph, Twitter Card, JSON-LD, sitemap.xml, robots.txt
│   ├── openapi.ts             # Sinh OpenAPI 3.1.0 Spec động tại GET /api/ai/openapi.json
│   └── marketing/             # Phân hệ AI Marketing (Gemini AI, Meta Graph Organic/Windsor, Báo cáo tháng, Workflow duyệt & xuất bản)
│       ├── helpers.ts         # ISO week/month, skeleton 22 mục, đồng bộ trạng thái plan
│       ├── ai-provider.ts     # Tích hợp Gemini API (@google/genai/web, model gemini-4-hydrogen)
│       ├── social.ts          # Meta Graph API v21.0 (chỉ bài tự nhiên Organic, chặn Ads) & Windsor.ai
│       ├── reports.ts         # Tổng hợp báo cáo cuối tháng (D1 thực tế + GA4, Search Console, FB Insights)
│       └── routes.ts          # Router /marketing/* và hàm chạy cron tự động runMarketingCron
├── index.html                 # Giao diện khách hàng (SPA + hydration trên SSR)
├── admin.html                 # Trang quản trị, Thư viện ảnh, API Token AI & Trung tâm AI Marketing
├── migrations/                # Các file migration SQL tuần tự cho Cloudflare D1 (0001_init.sql → 0014_ai_marketing.sql)
├── .github/workflows/         # GitHub Actions backup lịch chạy marketing-automation.yml
├── prepare-cf.mjs             # Script đồng bộ public/ khi build Cloudflare Workers
└── wrangler.jsonc             # Cấu hình Cloudflare Workers, D1 & Cron Triggers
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
   - `GEMINI_API_KEY`: Khóa Gemini AI tạo kế hoạch tuần 22 mục & phân tích báo cáo tháng.
   - `FB_PAGE_ID`, `FB_PAGE_ACCESS_TOKEN`: Xuất bản & lên lịch bài đăng Fanpage tự nhiên (Organic, không chạy Ads).
   - `WINDSOR_API_KEY`, `GA4_PROPERTY_ID`, `GA4_ACCESS_TOKEN`, `GSC_SITE_URL`, `GSC_ACCESS_TOKEN`: Tùy chọn kết nối báo cáo thực tế cuối tháng.
   - `MARKETING_CRON_SECRET`: Khóa bảo vệ endpoint `POST /api/marketing/cron/run`.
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

## 3. Hệ thống Phân quyền RBAC & Thư viện hình ảnh

- **Vai trò hỗ trợ (`src/rbac.ts`)**:
  - `super_admin` (**Super Admin**, cấp 100): Toàn quyền hệ thống, quản lý tất cả vai trò, tạo/thu hồi **AI API Token**, sao lưu & khôi phục dữ liệu JSON.
  - `sub_admin` (**Phó quản trị**, cấp 80): Quản trị vận hành và quản lý tài khoản cấp thấp hơn; **không thể** tạo/sửa/xóa `super_admin`, không được cấp quyền `users.manage`, `ai_tokens.manage`, `backup.manage`.
  - `admin` (**Quản lý**, cấp 60): Quản trị vận hành website theo phạm vi quyền được cấp.
  - `content_manager`, `product_manager` (cấp 40): Quản lý chuyên sâu nội dung hoặc danh mục/sản phẩm, duyệt & xuất bản AI Marketing.
  - `editor`, `orders`, `content` (cấp 20): Soạn thảo hoặc xử lý đơn hàng (không có quyền tự duyệt/xuất bản AI Marketing).
- **Quyền AI Marketing mới**: `marketing.read`, `marketing.write`, `marketing.approve`, `marketing.publish`, `reports.read`.
- **Upload & Phân loại Media (`POST /api/admin/media/upload` & `/api/ai/v1/media/upload`)**:
  - Kiểm tra **magic bytes** thực tế (JPG/JPEG/PNG/WebP), giới hạn tối đa `5MB`.
  - Hỗ trợ phân loại theo `category_id`, `usage_type` (`product`, `post`, `fanpage`, `banner`, `general`), `tags`, `keywords`, và đánh dấu `is_owner_photo` (ảnh thật do cửa hàng tự chụp được ưu tiên hàng đầu).
  - Kiểm tra **SHA-256** chống tải trùng ảnh đã có (`409 Conflict` trả về thông tin ảnh sẵn có để dùng lại).
  - Bảo vệ (`409 Conflict`) không cho xóa ảnh nếu đang gắn vào sản phẩm, gallery, bài viết, danh mục, banner hoặc đối tác.

---

## 4. Trung tâm AI Marketing & Quy trình Duyệt 22 mục/tuần

Mỗi kế hoạch tuần (`YYYY-Www`) quản lý chuẩn **22 mục**:
- **5 sản phẩm mới**: gợi ý nội dung SEO, thuộc tính hoa/giỏ quà, ảnh thật từ Thư viện; có cờ kiểm chứng `specs_verified` và chế độ giá an toàn (`contact` cho tới khi chủ shop duyệt giá).
- **5 bài viết website SEO** & **5 bài kinh nghiệm chọn hoa / chăm sóc hoa**: chuẩn `H2/H3`, gắn thẻ và chuyên mục tương ứng.
- **7 bài đăng Facebook Fanpage Organic**: bài tự nhiên miễn phí, chặn hoàn toàn tham số quảng cáo trả phí (`is_ad`, `boost`).

### Quy tắc duyệt & xuất bản an toàn
1. **Không tự xuất bản khi chưa duyệt**: Trạng thái ban đầu là `draft` hoặc `pending_review`. AI Token bị chặn (`403`) ở các endpoint duyệt kế hoạch (`/approve`).
2. **Duyệt tập trung 1 lần**: Quản trị viên bấm **Duyệt toàn bộ kế hoạch tuần** → hệ thống ghi snapshot bất biến vào `marketing_plan_revisions` kèm người duyệt và thời gian.
3. **Sửa sau khi duyệt phải duyệt lại**: Mọi chỉnh sửa nội dung sau duyệt đều tự tăng `revision_no`, đặt `approved_revision < revision_no` và chuyển về `pending_review`.
4. **Xuất bản & Xử lý lỗi**: Mục lỗi chuyển sang `failed` kèm chi tiết `error_message` để thử lại (`retry`), hoặc dùng nút **Xác nhận đã đăng FB thủ công** nếu đăng qua Meta Business Suite / Windsor.ai.

---

## 5. API Tích hợp AI (`/api/ai/v1/*`) & OpenAPI 3.1

- **OpenAPI 3.1.0 Spec**: `GET /api/ai/openapi.json`
- **Xác thực**: Header `Authorization: Bearer tf_ai_...` hoặc `X-API-Key: tf_ai_...`.
  - AI Token bị chặn hoàn toàn khi gọi `/api/admin/*` (`403`).
  - Có kiểm tra rate limit, hạn dùng, phân quyền Scope và ghi nhật ký vào `api_logs`.
- **29 Scopes chi tiết**:
  - Sản phẩm & Danh mục: `products:read`, `products:write`, `products:delete`, `categories:read`, `categories:write`, `categories:delete`
  - Hình ảnh: `media:read`, `media:write`, `media:delete`
  - Bài viết & Chuyên mục: `posts:read`, `posts:write`, `posts:publish`, `posts:delete`, `post_categories:read`, `post_categories:write`, `post_categories:delete`
  - Banner, Đối tác, Khuyến mãi, Cấu hình: `banners:read`, `banners:write`, `partners:read`, `partners:write`, `promotions:read`, `promotions:write`, `settings:read`, `settings:write`
  - Đơn hàng (không PII): `orders:stats`
  - **AI Marketing**: `marketing:read`, `marketing:draft`, `marketing:publish`, `reports:read` *(không có quyền xóa kế hoạch, không tự duyệt thay admin)*

### Các nhóm Endpoint AI (`/api/ai/v1`)
- **Token & Tổng quan**: `GET /me`, `GET /orders/summary`
- **Sản phẩm & Gallery**: `GET / POST /products`, `GET / PUT / PATCH / DELETE /products/{id}`, `POST /products/{id}/restore`, `GET / POST / PUT /products/{id}/images`, `GET / PUT / PATCH / DELETE /products/{id}/images/{imgId}`
- **Media Library**: `GET /media`, `POST /media/upload`, `GET / PUT / PATCH / DELETE /media/{id}`
- **Danh mục & Bài viết**: `/categories*`, `/post-categories*`, `/posts*`, `/banners*`, `/partners*`, `/promotions*`, `/settings`
- **AI Marketing**:
  - `GET /marketing/status`
  - `GET / POST /marketing/plans`, `POST /marketing/plans/generate-weekly`
  - `GET / PUT / PATCH /marketing/plans/{id}`, `POST /marketing/plans/{id}/publish`
  - `GET / PUT / PATCH /marketing/items/{id}`, `POST /marketing/items/{id}/retry`, `POST /marketing/items/{id}/sync-social`
  - `GET /marketing/logs`, `GET /marketing/reports`, `POST /marketing/reports/generate`, `GET /marketing/reports/{monthKey}`

---

## 6. Hướng dẫn kết nối ChatGPT Custom GPT Actions

1. Đăng nhập **Super Admin** tại `/admin` → mở tab **API Token AI**.
2. Nhấn **Mẫu: Marketing AI (soạn & đọc)** (hoặc chọn scopes cần thiết), đặt tên token → sao chép chuỗi `tf_ai_...`.
3. Mở **ChatGPT → Explore GPTs → Create → Configure → Actions → Create new action**.
4. Nhấn **Import from URL**, nhập: `https://tflora.xuanthang.io.vn/api/ai/openapi.json` → **Import**.
5. Tại mục **Authentication**: chọn **API Key → Bearer** → dán token `tf_ai_...` → **Save**.

---

## 7. Triển khai lên Cloudflare Workers + D1 & Tự động hóa

1. Cấu hình `database_id` trong `wrangler.jsonc` (đã khai báo sẵn Cron Triggers: Thứ 2 hàng tuần tạo bản nháp 22 mục & mỗi 6 giờ kiểm tra xuất bản mục đã duyệt đến hạn).
2. Đồng bộ assets vào `public/`: `npm run build` *(giữ toàn bộ `migrations/0001_...` → `0014_ai_marketing.sql`)*.
3. Áp dụng migration lên D1 remote (chỉ chạy khi bạn đã kiểm tra kỹ):
   ```bash
   npx wrangler d1 migrations apply t-flora-db --remote
   ```
4. Cấu hình Secrets trên Cloudflare Worker (KHÔNG commit lên GitHub):
   ```bash
   npx wrangler secret put SETUP_TOKEN
   npx wrangler secret put IMAGEKIT_PRIVATE_KEY
   npx wrangler secret put GEMINI_API_KEY
   npx wrangler secret put FB_PAGE_ID
   npx wrangler secret put FB_PAGE_ACCESS_TOKEN
   npx wrangler secret put MARKETING_CRON_SECRET
   # Tùy chọn thêm cho báo cáo cuối tháng & Windsor.ai:
   npx wrangler secret put WINDSOR_API_KEY
   npx wrangler secret put GA4_PROPERTY_ID
   npx wrangler secret put GA4_ACCESS_TOKEN
   npx wrangler secret put GSC_SITE_URL
   npx wrangler secret put GSC_ACCESS_TOKEN
   ```
5. Nếu dùng thêm GitHub Actions (`.github/workflows/marketing-automation.yml`), thêm Repository Secrets `TFLORA_SITE_URL` và `MARKETING_CRON_SECRET`.
6. Deploy Worker:
   ```bash
   npx wrangler deploy
   ```

