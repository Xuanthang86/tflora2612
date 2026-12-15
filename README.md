# T Flora – Hoa tươi & Giỏ quà trái cây

Website bán hàng chuẩn SEO, hệ thống Admin RBAC phân cấp vai trò và hệ thống REST API tích hợp AI (OpenAPI 3.1) cho thương hiệu **T Flora** (`https://tflora.xuanthang.io.vn/`), chạy trên **Cloudflare Workers + D1 + ImageKit** và **Node.js (dev/local)**.

---

## Google Sheets – nguồn dữ liệu sản phẩm T Flora

- Trong Admin → Trung tâm AI Marketing → Google, nhập Spreadsheet ID vào mục Google Sheets.
- Bật Google Sheets API và Drive API trong Google Cloud Project.
- Dùng OAuth2 Refresh Token đã được cấp scope `spreadsheets.readonly`; nếu ảnh nằm trong Drive riêng tư, cần thêm `drive.readonly`. Scope Sheets là sensitive, còn `drive.readonly` là restricted và có thể phát sinh yêu cầu xác minh ứng dụng/đánh giá bảo mật khi triển khai OAuth công khai. Nếu OAuth consent screen ở trạng thái External/Testing, Google cấp refresh token hết hạn sau 7 ngày khi dùng các scope này; không dùng Testing làm cấu hình automation dài hạn.
- Phương án Service Account tránh OAuth consent cho người dùng: chia sẻ riêng bảng tính và các tệp/thư mục ảnh cho email Service Account ở quyền Viewer; không cần bật chia sẻ công khai. Nếu chính sách Google Cloud chặn tạo khóa Service Account, cần quản trị viên điều chỉnh chính sách cho một tài khoản chuyên dụng hoặc dùng OAuth đã hoàn tất yêu cầu xác minh.
- Mỗi tab là một danh mục sản phẩm và tên tab phải trùng với tên danh mục trên website; hàng đầu tiên là tiêu đề cột. Các cột chính gồm Mã sản phẩm, Tên sản phẩm, **Giá gốc**, **Giá giảm** (có thể để trống nếu không giảm), Mô tả ngắn, Mô tả chi tiết, Hình ảnh chính, Ảnh bổ sung, Loại hoa, Màu sắc, Kích thước, Thành phần giỏ, Loại trái cây, Dịp sử dụng, Ghi chú, Từ khóa và Trạng thái. Có thể dùng các tiêu đề tương đương như Original price / Sale price.
- Giá gốc phải lớn hơn 0; nếu có giá giảm thì giá giảm phải lớn hơn 0 và thấp hơn giá gốc. Giá gốc được lưu làm giá niêm yết (giá gạch ngang); giá giảm được lưu làm giá bán hiện tại. Hai giá trong Sheet được xem là dữ liệu đã được chủ shop duyệt.
- Dùng nút “Đọc thử Google Sheets” để kiểm tra tab/cột/dữ liệu, sau đó “Đồng bộ sản phẩm từ Sheets”. Ảnh Google Drive riêng tư được tải qua quyền Google và chuyển sang ImageKit; ảnh URL công khai cũng được kiểm tra trước khi lưu. Mỗi lượt đồng bộ xử lý theo lô 8 sản phẩm để giới hạn số lần gọi Google/Drive/ImageKit; có thể tiếp tục nhiều lô.
- Trước khi AI tạo kế hoạch tuần, hệ thống tự đồng bộ lại Google Sheets. AI chỉ chọn 5 sản phẩm nguồn riêng biệt có giá hợp lệ, ảnh đã đồng bộ, mô tả/thông số cơ bản và danh mục khớp chính xác tên tab. Nếu không đủ 5 sản phẩm hợp lệ, hệ thống từ chối tạo kế hoạch thay vì tự bịa sản phẩm.
- AI tạo đủ 22 nội dung mỗi tuần: 5 sản phẩm, 5 bài website, 5 bài kinh nghiệm và 7 bài Fanpage. Sản phẩm được lấy giá gốc/giá giảm và thông số từ Sheet; bạn duyệt toàn bộ kế hoạch tuần một lần. Sau khi kế hoạch được duyệt, hệ thống tự xuất bản/lên lịch theo lịch đã duyệt; Fanpage được gửi sang Meta để đặt lịch trước thời điểm đăng nếu nằm trong giới hạn lịch của Meta.
- Ảnh phải là URL ảnh trực tiếp hoặc liên kết Google Drive có quyền Viewer. Ảnh chèn trong ô bằng công thức `IMAGE()` hoặc ảnh nổi (over-grid image) không được Sheets Values API trả về như một URL; hãy thêm cột URL ảnh vào bảng tính.
- Không đưa Google Client Secret, Refresh Token hoặc Service Account JSON vào bảng tính, mã nguồn hay trình duyệt. Chỉ lưu chúng trong Cloudflare Worker Secrets.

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
│   └── marketing/             # Phân hệ AI Marketing (Gemini AI, Google Cloud, Meta Graph Organic/Windsor, Báo cáo tháng, Workflow duyệt & xuất bản)
│       ├── helpers.ts         # ISO week/month, skeleton 22 mục, chọn ảnh chủ shop 4 tầng, cổng an toàn sản phẩm
│       ├── ai-provider.ts     # Tích hợp Gemini API (@google/genai/web, model cấu hình từ GEMINI_MODEL / marketing_config)
│       ├── google.ts          # Google OAuth2 Refresh Token / Service Account RS256 JWT, GA4, Search Console & Drive Export (non-PII)
│       ├── google-sheets.ts   # Đọc bảng tính riêng tư nhiều tab, chuẩn hóa sản phẩm, chuyển ảnh Drive sang ImageKit
│       ├── social.ts          # Meta Graph API v21.0 (chỉ bài tự nhiên Organic, chặn Ads, đồng bộ lịch) & Windsor.ai
│       ├── reports.ts         # Tổng hợp báo cáo cuối tháng chuẩn hóa (D1 thực tế + GA4, Search Console, FB Insights, 1 lần AI/tháng)
│       └── routes.ts          # Router /marketing/*, /admin/google/*, D1 lease lock & runMarketingCron
├── index.html                 # Giao diện khách hàng (SPA + hydration trên SSR)
├── admin.html                 # Trang quản trị, Thư viện ảnh, API Token AI & Trung tâm AI Marketing (6 tab)
├── migrations/                # Các file migration SQL tuần tự cho Cloudflare D1 (0001_init.sql → 0016_google_sheets_catalog.sql)
├── .github/workflows/         # GitHub Actions scheduler duy nhất: marketing-automation.yml
├── prepare-cf.mjs             # Script đồng bộ public/ khi build Cloudflare Workers
└── wrangler.jsonc             # Cấu hình Cloudflare Workers & D1 (không bật CF Cron trùng lặp)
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
   - `GEMINI_API_KEY`, `GEMINI_MODEL` (mặc định `gemini-4-hydrogen`): Khóa & model Gemini AI tạo kế hoạch tuần 22 mục và phân tích báo cáo tháng.
   - `FB_PAGE_ID`, `FB_PAGE_ACCESS_TOKEN`: Xuất bản & lên lịch bài đăng Fanpage tự nhiên (Organic, không chạy Ads).
   - **Google Cloud (OAuth2 Refresh Token hoặc Service Account JWT RS256)**:
     - `GOOGLE_CLOUD_PROJECT_ID`, `GOOGLE_DRIVE_FOLDER_ID`
     - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` (hoặc `GOOGLE_SERVICE_ACCOUNT_JSON`)
     - `GA4_PROPERTY_ID`, `GSC_SITE_URL` *(và fallback legacy `GA4_ACCESS_TOKEN`, `GSC_ACCESS_TOKEN` nếu chưa dùng OAuth2/SA)*
   - `WINDSOR_API_KEY`: Tùy chọn kết nối báo cáo Windsor.ai.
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
  - `super_admin` (**Super Admin**, cấp 100): Toàn quyền hệ thống, quản lý tất cả vai trò, tạo/thu hồi **AI API Token**, sao lưu & khôi phục dữ liệu JSON, cấu hình & đồng bộ Google Cloud.
  - `sub_admin` (**Phó quản trị**, cấp 80): Quản trị vận hành và quản lý tài khoản cấp thấp hơn; **không thể** tạo/sửa/xóa `super_admin`, không được cấp quyền `users.manage`, `ai_tokens.manage`, `backup.manage`.
  - `admin` (**Quản lý**, cấp 60): Quản trị vận hành website theo phạm vi quyền được cấp.
  - `content_manager`, `product_manager` (cấp 40): Quản lý chuyên sâu nội dung hoặc danh mục/sản phẩm, duyệt & xuất bản AI Marketing.
  - `editor`, `orders`, `content` (cấp 20): Soạn thảo hoặc xử lý đơn hàng (không có quyền tự duyệt/xuất bản AI Marketing).
- **Quyền AI Marketing**: `marketing.read`, `marketing.write`, `marketing.approve`, `marketing.publish`, `reports.read`.
- **Upload & Phân loại Media (`POST /api/admin/media/upload` & `/api/ai/v1/media/upload`)**:
  - Kiểm tra **magic bytes** thực tế (JPG/JPEG/PNG/WebP), giới hạn tối đa `5MB`.
  - Hỗ trợ phân loại theo `category_id`, `usage_type` (`product`, `post`, `fanpage`, `banner`, `general`), `tags`, `keywords`, và đánh dấu `is_owner_photo` (ảnh thật do cửa hàng tự chụp được ưu tiên theo 4 tầng trong AI Marketing).
  - Kiểm tra **SHA-256** chống tải trùng ảnh đã có (`409 Conflict` trả về thông tin ảnh sẵn có để dùng lại).
  - Bảo vệ (`409 Conflict`) không cho xóa ảnh nếu đang gắn vào sản phẩm, gallery, bài viết, danh mục, banner hoặc đối tác.

---

## 4. Trung tâm AI Marketing & Quy trình Duyệt 22 mục/tuần

Mỗi kế hoạch tuần (`YYYY-Www`) quản lý chuẩn **22 mục**:
- **5 sản phẩm mới**: mặc định `price_mode='contact'`, `proposed_price=0`, `specs_verified=0`, `price_approved=0`, `stock_qty=0`. Chỉ sử dụng ảnh chủ shop (`is_owner_photo=1`) nếu có; nếu không có ảnh đạt chuẩn, trường ảnh để trống cho admin gán thủ công.
- **5 bài viết website SEO** & **5 bài kinh nghiệm chọn hoa / chăm sóc hoa**: chuẩn `H2/H3`, gắn thẻ và chuyên mục tương ứng, kiểm tra độ dài và liên kết nội bộ.
- **7 bài đăng Facebook Fanpage Organic**: bài tự nhiên miễn phí (1 ảnh hoặc nhiều ảnh), chặn hoàn toàn tham số/từ khóa quảng cáo trả phí (`is_ad`, `boost`, `ad_account`...).

### Quy tắc duyệt & xuất bản an toàn
1. **Không tự xuất bản khi chưa duyệt**: Trạng thái ban đầu là `draft` hoặc `pending_review`. AI Token bị chặn (`403`) ở các endpoint duyệt (`/approve`), xóa kế hoạch, thay đổi `specs_verified`/`price_approved`, và cấu hình Google Cloud.
2. **Duyệt tập trung an toàn**: Quản trị viên bấm **Duyệt kế hoạch tuần** (`approve_prices: false` mặc định) → hệ thống tự động giữ lại sản phẩm chưa tích `specs_verified` và sản phẩm giá cố định chưa `price_approved`, đồng thời ghi snapshot bất biến vào `marketing_plan_revisions`.
3. **Sửa sau khi duyệt phải duyệt lại**: Mọi chỉnh sửa nội dung sau duyệt đều tự tăng `revision_no`, đặt `approved_revision < revision_no` và chuyển về `pending_review`.
4. **Xuất bản, kiểm tra ảnh & Retry**: Pre-publish kiểm tra tính khả dụng của ảnh; lỗi chuyển sang `failed` kèm `error_code`, tối đa 3 lần thử lại (`MAX_RETRIES = 3`) có giãn cách (`next_retry_at`). Fanpage hỗ trợ **Đồng bộ FB** (`published`, `scheduled`, `cancelled`, `failed`, `unknown`) và **Xác nhận đã đăng FB thủ công**.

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
  - **AI Marketing**: `marketing:read`, `marketing:draft`, `marketing:publish`, `reports:read` *(không có quyền xóa kế hoạch, không tự duyệt thay admin, không sửa `specs_verified`/`price_approved`)*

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

### Endpoint Google Cloud Admin (`/api/admin/google/*`)
- `GET /status`, `PUT /config`, `POST /test`, `POST /sync`, `POST /disconnect`, `GET /drive/folders`, `POST /drive/export` *(chỉ cấu hình non-PII/non-secret được lưu vào bảng `marketing_config`; mọi secret luôn nằm ở Worker Secrets / `.env`)*.

---

## 6. Hướng dẫn kết nối ChatGPT Custom GPT Actions

1. Đăng nhập **Super Admin** tại `/admin` → mở tab **API Token AI**.
2. Nhấn **Mẫu: Marketing AI (soạn & đọc)** (hoặc chọn scopes cần thiết), đặt tên token → sao chép chuỗi `tf_ai_...`.
3. Mở **ChatGPT → Explore GPTs → Create → Configure → Actions → Create new action**.
4. Nhấn **Import from URL**, nhập: `https://tflora.xuanthang.io.vn/api/ai/openapi.json` → **Import**.
5. Tại mục **Authentication**: chọn **API Key → Bearer** → dán token `tf_ai_...` → **Save**.

---

## 7. Triển khai lên Cloudflare Workers + D1 & Tự động hóa

1. Cấu hình `database_id` trong `wrangler.jsonc` (hệ thống chỉ dùng GitHub Actions làm bộ lập lịch duy nhất để tránh xung đột cron, kèm khóa `marketing_cron_locks` trong D1).
2. Đồng bộ assets vào `public/`: `npm run build` *(giữ toàn bộ `migrations/0001_...` → `0015_marketing_hardening.sql` và tệp xác minh Search Console `/google272b99956d632818.html`)*.
3. Áp dụng migration lên D1 remote (chỉ chạy khi bạn đã kiểm tra kỹ):
   ```bash
   npx wrangler d1 migrations apply t-flora-db --remote
   ```
4. Cấu hình Secrets trên Cloudflare Worker (KHÔNG commit lên GitHub):
   ```bash
   npx wrangler secret put SETUP_TOKEN
   npx wrangler secret put IMAGEKIT_PRIVATE_KEY
   npx wrangler secret put GEMINI_API_KEY
   npx wrangler secret put GEMINI_MODEL
   npx wrangler secret put FB_PAGE_ID
   npx wrangler secret put FB_PAGE_ACCESS_TOKEN
   npx wrangler secret put MARKETING_CRON_SECRET
   # Google Cloud OAuth2 Refresh Token (khuyên dùng) hoặc Service Account JSON:
   npx wrangler secret put GOOGLE_CLOUD_PROJECT_ID
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   npx wrangler secret put GOOGLE_REFRESH_TOKEN
   # Hoặc: npx wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON
   # Tùy chọn thêm:
   npx wrangler secret put GOOGLE_DRIVE_FOLDER_ID
   npx wrangler secret put GA4_PROPERTY_ID
   npx wrangler secret put GSC_SITE_URL
   npx wrangler secret put WINDSOR_API_KEY
   ```
5. Trên GitHub Repository Secrets cho `.github/workflows/marketing-automation.yml`, cấu hình `TFLORA_SITE_URL` và `MARKETING_CRON_SECRET`.
6. Deploy Worker:
   ```bash
   npx wrangler deploy
   ```


