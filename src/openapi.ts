import { AI_SCOPES } from './rbac';

const ERR_REFS = {
  '400': { $ref: '#/components/responses/Err400' },
  '401': { $ref: '#/components/responses/Err401' },
  '403': { $ref: '#/components/responses/Err403' },
  '404': { $ref: '#/components/responses/Err404' },
  '409': { $ref: '#/components/responses/Err409' },
  '429': { $ref: '#/components/responses/Err429' },
  '500': { $ref: '#/components/responses/Err500' },
};

const ID_PARAM = { name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } };
const IMG_ID_PARAM = { name: 'imgId', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } };

export function buildOpenApiSpec(origin: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'T Flora AI Integration API',
      version: '1.1.0',
      description:
        'API REST dành riêng cho ChatGPT Actions và các công cụ AI được Super Admin cấp quyền vận hành catalog sản phẩm hoa tươi & giỏ quà trái cây, danh mục, chuyên mục bài viết, bài viết, thư viện hình ảnh và thống kê đơn hàng tổng hợp của T Flora. Bảo mật bằng Bearer Token dạng tf_ai_... và tách biệt hoàn toàn khỏi PII khách hàng.',
    },
    servers: [{ url: origin, description: 'T Flora Server' }],
    security: [{ AiBearerAuth: [] }],
    components: {
      securitySchemes: {
        AiBearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'API Token dạng tf_ai_... do Super Admin tạo trong trang Quản trị -> API Token AI',
        },
      },
      responses: {
        Err400: { description: 'Dữ liệu đầu vào không hợp lệ', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        Err401: { description: 'Thiếu hoặc sai AI API Token', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        Err403: { description: 'Token bị thu hồi, hết hạn hoặc thiếu scope', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        Err404: { description: 'Không tìm thấy tài nguyên', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        Err409: { description: 'Xung đột dữ liệu (trùng mã/slug hoặc đang được tham chiếu)', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        Err429: { description: 'Vượt giới hạn tốc độ gọi API', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        Err500: { description: 'Lỗi hệ thống máy chủ', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          required: ['error'],
          properties: { error: { type: 'string', example: 'Thông báo lỗi chi tiết' } },
        },
        ProductSpecs: {
          type: 'object',
          description: 'Thuộc tính đặc thù hoa tươi / giỏ quà trái cây',
          properties: {
            flower_type: { type: 'string', example: 'Hoa hồng Juliet, Baby trắng' },
            color: { type: 'string', example: 'Cam pastel / Hồng phấn' },
            size: { type: 'string', example: 'Cao 55cm x Rộng 40cm' },
            basket_items: { type: 'string', example: 'Nho mẫu đơn, Táo Envy, Cam Úc' },
            fruit_types: { type: 'string', example: 'Trái cây nhập khẩu' },
            occasion: { type: 'string', example: 'Sinh nhật, Kỷ niệm' },
            price_range: { type: 'string', example: '500.000đ - 800.000đ' },
            custom_note: { type: 'string', example: 'Có thể điều chỉnh tông màu theo yêu cầu' },
            highlights: { type: 'string' },
            care_guide: { type: 'string' },
          },
        },
        ProductInput: {
          type: 'object',
          required: ['name', 'code'],
          properties: {
            name: { type: 'string', example: 'Bó hoa hồng Juliet Tặng Sinh Nhật' },
            code: { type: 'string', example: 'HT88' },
            slug: { type: 'string', example: 'bo-hoa-hong-juliet-sinh-nhat' },
            category_id: { type: 'integer', nullable: true, example: 4 },
            price_mode: { type: 'string', enum: ['fixed', 'contact'], default: 'contact' },
            price: { type: 'integer', example: 680000 },
            sale_price: { type: 'integer', example: 620000 },
            status: { type: 'string', enum: ['selling', 'hidden', 'out_of_stock'], default: 'selling' },
            stock: { type: 'string', enum: ['in_stock', 'preorder'], default: 'in_stock' },
            stock_qty: { type: 'integer', example: 15 },
            image: { type: 'string', example: 'https://ik.imagekit.io/...' },
            short_desc: { type: 'string' },
            description: { type: 'string' },
            visible: { type: 'boolean', default: true },
            featured: { type: 'boolean', default: false },
            is_new: { type: 'boolean', default: true },
            seo_title: { type: 'string' },
            seo_desc: { type: 'string' },
            gallery_urls: { type: 'array', items: { type: 'string' }, description: 'Danh sách URL ảnh từ Thư viện ảnh để gắn gallery ngay khi tạo' },
            specs: { $ref: '#/components/schemas/ProductSpecs' },
          },
        },
        ProductPatchInput: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            code: { type: 'string' },
            slug: { type: 'string' },
            category_id: { type: 'integer', nullable: true },
            price_mode: { type: 'string', enum: ['fixed', 'contact'] },
            price: { type: 'integer' },
            sale_price: { type: 'integer' },
            status: { type: 'string', enum: ['selling', 'hidden', 'out_of_stock'] },
            stock: { type: 'string', enum: ['in_stock', 'preorder'] },
            stock_qty: { type: 'integer' },
            image: { type: 'string' },
            short_desc: { type: 'string' },
            description: { type: 'string' },
            visible: { type: 'boolean' },
            featured: { type: 'boolean' },
            is_new: { type: 'boolean' },
            seo_title: { type: 'string' },
            seo_desc: { type: 'string' },
            specs: { $ref: '#/components/schemas/ProductSpecs' },
          },
        },
        ProductImageInput: {
          type: 'object',
          properties: {
            url: { type: 'string', example: 'https://ik.imagekit.io/...' },
            alt: { type: 'string', example: 'Bó hoa hồng Juliet góc chính diện' },
            caption: { type: 'string' },
            sort: { type: 'integer' },
            is_cover: { type: 'boolean', default: false },
            action: { type: 'string', enum: ['cover', 'up', 'down'], description: 'Dùng cho PUT/PATCH để đặt làm ảnh bìa hoặc đổi thứ tự' },
          },
        },
        ProductImagesReorderInput: {
          type: 'object',
          description: 'Truyền image_ids để sắp xếp lại thứ tự gallery, hoặc images để thay thế toàn bộ gallery sản phẩm',
          properties: {
            image_ids: { type: 'array', items: { type: 'integer' }, example: [12, 10, 11] },
            images: {
              type: 'array',
              items: {
                type: 'object',
                required: ['url'],
                properties: {
                  url: { type: 'string' },
                  alt: { type: 'string' },
                  caption: { type: 'string' },
                  is_cover: { type: 'boolean' },
                },
              },
            },
          },
        },
        CategoryInput: {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string', example: 'Hoa Cưới' },
            slug: { type: 'string', example: 'hoa-cuoi' },
            parent_id: { type: 'integer', nullable: true },
            description: { type: 'string' },
            image: { type: 'string' },
            sort: { type: 'integer', default: 0 },
            visible: { type: 'boolean', default: true },
            seo_title: { type: 'string' },
            seo_desc: { type: 'string' },
          },
        },
        PostCategoryInput: {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string', example: 'Kinh nghiệm chọn hoa' },
            slug: { type: 'string', example: 'kinh-nghiem-chon-hoa' },
            sort: { type: 'integer', default: 0 },
            active: { type: 'boolean', default: true },
          },
        },
        PostInput: {
          type: 'object',
          required: ['title'],
          properties: {
            title: { type: 'string', example: 'Bí quyết chọn giỏ trái cây biếu Tết sang trọng' },
            slug: { type: 'string' },
            category_id: { type: 'integer', nullable: true, example: 1 },
            excerpt: { type: 'string' },
            content: { type: 'string', description: 'Nội dung Markdown hoặc text có xuống dòng chuẩn' },
            image: { type: 'string' },
            images: { type: 'array', items: { type: 'string' } },
            tags: { type: 'string', example: 'gio-qua,bi-quyet,tet' },
            status: { type: 'string', enum: ['draft', 'published'], default: 'draft', description: 'Xuất bản trực tiếp yêu cầu thêm scope posts:publish' },
            published_at: { type: 'string', example: '2026-12-05 09:00' },
            seo_title: { type: 'string' },
            seo_desc: { type: 'string' },
          },
        },
        PostPatchInput: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            slug: { type: 'string' },
            category_id: { type: 'integer', nullable: true },
            excerpt: { type: 'string' },
            content: { type: 'string' },
            image: { type: 'string' },
            images: { type: 'array', items: { type: 'string' } },
            tags: { type: 'string' },
            status: { type: 'string', enum: ['draft', 'published'] },
            published_at: { type: 'string' },
            seo_title: { type: 'string' },
            seo_desc: { type: 'string' },
          },
        },
        MediaUploadJson: {
          type: 'object',
          properties: {
            filename: { type: 'string', example: 'bo-hoa.jpg' },
            data_url: { type: 'string', description: 'Chuỗi data:image/jpeg;base64,... (hoặc png/webp)' },
            data_base64: { type: 'string', description: 'Chuỗi base64 thuần nếu không truyền data_url' },
            alt: { type: 'string' },
            caption: { type: 'string' },
            product_id: { type: 'integer', nullable: true, description: 'Nếu truyền product_id, ảnh sẽ tự động gắn vào gallery sản phẩm đó' },
            category_id: { type: 'integer', nullable: true },
            tags: { type: 'string', example: 'hoa hồng, sinh nhật' },
            keywords: { type: 'string' },
            usage_type: { type: 'string', enum: ['product', 'post', 'fanpage', 'banner', 'general'], default: 'general' },
            is_owner_photo: { type: 'boolean', default: true },
            allow_duplicate: { type: 'boolean', default: false },
            keepRatio: { type: 'boolean', default: false, description: 'Bật true khi tải banner để giữ nguyên tỷ lệ ảnh gốc trên ImageKit' },
          },
        },
        MediaMetaInput: {
          type: 'object',
          properties: {
            alt: { type: 'string' },
            caption: { type: 'string' },
            category_id: { type: 'integer', nullable: true },
            tags: { type: 'string' },
            keywords: { type: 'string' },
            usage_type: { type: 'string', enum: ['product', 'post', 'fanpage', 'banner', 'general'] },
            is_owner_photo: { type: 'boolean' },
          },
        },
        BannerInput: {
          type: 'object',
          required: ['title', 'image'],
          properties: {
            title: { type: 'string', example: 'Hoa Tươi Cao Cấp T Flora' },
            subtitle: { type: 'string' },
            image: { type: 'string', example: 'https://ik.imagekit.io/...' },
            link: { type: 'string', example: '/san-pham' },
            btn: { type: 'string', example: 'Xem sản phẩm' },
            sort: { type: 'integer', default: 0 },
            active: { type: 'boolean', default: true },
          },
        },
        PartnerInput: {
          type: 'object',
          required: ['name', 'logo'],
          properties: {
            name: { type: 'string', example: 'Đối tác Doanh nghiệp' },
            logo: { type: 'string', example: 'https://ik.imagekit.io/...' },
            link: { type: 'string' },
            sort: { type: 'integer', default: 0 },
            active: { type: 'boolean', default: true },
          },
        },
        PromotionInput: {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string', example: 'Ưu đãi tháng 12' },
            discount_type: { type: 'string', enum: ['percent', 'amount'], default: 'percent' },
            percent: { type: 'integer', minimum: 0, maximum: 90, example: 15 },
            discount_amount: { type: 'integer', minimum: 0, example: 50000, description: 'Số tiền giảm cố định (VNĐ) khi discount_type=amount' },
            category_id: { type: 'integer', nullable: true },
            starts: { type: 'string', example: '2026-12-01' },
            ends: { type: 'string', example: '2026-12-31' },
            active: { type: 'boolean', default: true },
          },
        },
        SettingsInput: {
          type: 'object',
          properties: {
            brand: { type: 'string' },
            tagline: { type: 'string' },
            phone: { type: 'string' },
            zalo: { type: 'string' },
            facebook: { type: 'string' },
            tiktok: { type: 'string' },
            email: { type: 'string' },
            address: { type: 'string' },
            hours: { type: 'string' },
            bank: { type: 'string' },
            ship_fee: { type: 'string' },
            payments: { type: 'string' },
            perks: { type: 'string' },
            policy_shipping: { type: 'string' },
            policy_return: { type: 'string' },
            policy_privacy: { type: 'string' },
            policy_terms: { type: 'string' },
          },
        },
      },
    },
    'x-ai-scopes': AI_SCOPES,
    paths: {
      '/api/ai/v1/me': {
        get: {
          operationId: 'getTokenInfo',
          summary: 'Kiểm tra thông tin token AI và danh sách quyền (scopes)',
          responses: { '200': { description: 'Thông tin token hiện tại' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/products': {
        get: {
          operationId: 'listProducts',
          summary: 'Danh sách sản phẩm có tìm kiếm, lọc và phân trang (products:read)',
          parameters: [
            { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Tìm theo tên, mã hoặc slug sản phẩm' },
            { name: 'category_id', in: 'query', schema: { type: 'integer' } },
            { name: 'status', in: 'query', schema: { type: 'string', enum: ['selling', 'hidden', 'out_of_stock'] } },
            { name: 'price_mode', in: 'query', schema: { type: 'string', enum: ['fixed', 'contact'] } },
            { name: 'deleted', in: 'query', schema: { type: 'string', enum: ['0', '1', 'only', 'all'] }, description: '1/only để xem thùng rác xóa mềm, all để xem tất cả' },
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 20, maximum: 100 } },
          ],
          responses: { '200': { description: 'Danh sách sản phẩm và phân trang' }, ...ERR_REFS },
        },
        post: {
          operationId: 'createProduct',
          summary: 'Tạo sản phẩm mới (products:write)',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductInput' } } } },
          responses: { '201': { description: 'Đã tạo sản phẩm' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/products/{id}': {
        get: {
          operationId: 'getProduct',
          summary: 'Chi tiết sản phẩm kèm gallery ảnh (products:read)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Chi tiết sản phẩm' }, ...ERR_REFS },
        },
        put: {
          operationId: 'updateProduct',
          summary: 'Cập nhật toàn bộ thông tin sản phẩm (products:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductInput' } } } },
          responses: { '200': { description: 'Đã cập nhật sản phẩm' }, ...ERR_REFS },
        },
        patch: {
          operationId: 'patchProduct',
          summary: 'Cập nhật từng phần sản phẩm: giá, tồn kho, trạng thái, SEO, specs (products:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductPatchInput' } } } },
          responses: { '200': { description: 'Đã cập nhật sản phẩm' }, ...ERR_REFS },
        },
        delete: {
          operationId: 'deleteProduct',
          summary: 'Xóa mềm sản phẩm (hoặc ?hard=1 để xóa cứng nếu chưa có đơn hàng) (products:delete)',
          parameters: [ID_PARAM, { name: 'hard', in: 'query', schema: { type: 'string', enum: ['0', '1'] } }],
          responses: { '200': { description: 'Đã xóa sản phẩm' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/products/{id}/restore': {
        post: {
          operationId: 'restoreProduct',
          summary: 'Khôi phục sản phẩm đã xóa mềm (products:delete)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Đã khôi phục sản phẩm' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/products/{id}/images': {
        get: {
          operationId: 'listProductImages',
          summary: 'Lấy danh sách ảnh gallery của sản phẩm (products:read hoặc media:read)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Danh sách ảnh sản phẩm' }, ...ERR_REFS },
        },
        post: {
          operationId: 'addProductImage',
          summary: 'Thêm ảnh vào gallery sản phẩm (media:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductImageInput' } } } },
          responses: { '201': { description: 'Đã thêm ảnh vào sản phẩm' }, ...ERR_REFS },
        },
        put: {
          operationId: 'reorderOrReplaceProductImages',
          summary: 'Sắp xếp thứ tự (image_ids) hoặc thay thế toàn bộ gallery (images) của sản phẩm (media:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductImagesReorderInput' } } } },
          responses: { '200': { description: 'Đã cập nhật gallery ảnh sản phẩm' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/products/{id}/images/{imgId}': {
        get: {
          operationId: 'getProductImage',
          summary: 'Xem chi tiết 1 ảnh trong gallery sản phẩm (products:read hoặc media:read)',
          parameters: [ID_PARAM, IMG_ID_PARAM],
          responses: { '200': { description: 'Thông tin ảnh sản phẩm' }, ...ERR_REFS },
        },
        put: {
          operationId: 'updateProductImage',
          summary: 'Cập nhật ảnh sản phẩm, đặt làm ảnh bìa hoặc đổi vị trí (media:write)',
          parameters: [ID_PARAM, IMG_ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductImageInput' } } } },
          responses: { '200': { description: 'Đã cập nhật ảnh sản phẩm' }, ...ERR_REFS },
        },
        patch: {
          operationId: 'patchProductImage',
          summary: 'Cập nhật từng phần thông tin ảnh sản phẩm (media:write)',
          parameters: [ID_PARAM, IMG_ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductImageInput' } } } },
          responses: { '200': { description: 'Đã cập nhật ảnh sản phẩm' }, ...ERR_REFS },
        },
        delete: {
          operationId: 'deleteProductImage',
          summary: 'Xóa 1 ảnh khỏi gallery sản phẩm (media:delete)',
          parameters: [ID_PARAM, IMG_ID_PARAM],
          responses: { '200': { description: 'Đã xóa ảnh khỏi sản phẩm' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/categories': {
        get: {
          operationId: 'listCategories',
          summary: 'Xem danh sách danh mục sản phẩm (categories:read)',
          responses: { '200': { description: 'Danh sách danh mục' }, ...ERR_REFS },
        },
        post: {
          operationId: 'createCategory',
          summary: 'Tạo danh mục sản phẩm mới (categories:write)',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CategoryInput' } } } },
          responses: { '201': { description: 'Đã tạo danh mục' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/categories/{id}': {
        get: {
          operationId: 'getCategory',
          summary: 'Xem chi tiết danh mục sản phẩm (categories:read)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Chi tiết danh mục' }, ...ERR_REFS },
        },
        put: {
          operationId: 'updateCategory',
          summary: 'Cập nhật toàn bộ danh mục sản phẩm (categories:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CategoryInput' } } } },
          responses: { '200': { description: 'Đã cập nhật danh mục' }, ...ERR_REFS },
        },
        patch: {
          operationId: 'patchCategory',
          summary: 'Cập nhật từng phần danh mục sản phẩm (categories:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CategoryInput' } } } },
          responses: { '200': { description: 'Đã cập nhật danh mục' }, ...ERR_REFS },
        },
        delete: {
          operationId: 'deleteCategory',
          summary: 'Xóa danh mục trống (categories:delete)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Đã xóa danh mục' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/categories/{id}/assign-products': {
        post: {
          operationId: 'assignProductsToCategory',
          summary: 'Gán hàng loạt sản phẩm vào danh mục (categories:write)',
          parameters: [ID_PARAM],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { type: 'object', required: ['product_ids'], properties: { product_ids: { type: 'array', items: { type: 'integer' } } } },
              },
            },
          },
          responses: { '200': { description: 'Đã gán sản phẩm vào danh mục' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/post-categories': {
        get: {
          operationId: 'listPostCategories',
          summary: 'Xem danh sách chuyên mục bài viết (post_categories:read hoặc posts:read)',
          responses: { '200': { description: 'Danh sách chuyên mục bài viết' }, ...ERR_REFS },
        },
        post: {
          operationId: 'createPostCategory',
          summary: 'Tạo chuyên mục bài viết mới (post_categories:write hoặc posts:write)',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PostCategoryInput' } } } },
          responses: { '201': { description: 'Đã tạo chuyên mục bài viết' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/post-categories/{id}': {
        get: {
          operationId: 'getPostCategory',
          summary: 'Xem chi tiết chuyên mục bài viết (post_categories:read hoặc posts:read)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Chi tiết chuyên mục bài viết' }, ...ERR_REFS },
        },
        put: {
          operationId: 'updatePostCategory',
          summary: 'Cập nhật toàn bộ chuyên mục bài viết (post_categories:write hoặc posts:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PostCategoryInput' } } } },
          responses: { '200': { description: 'Đã cập nhật chuyên mục bài viết' }, ...ERR_REFS },
        },
        patch: {
          operationId: 'patchPostCategory',
          summary: 'Cập nhật từng phần chuyên mục bài viết (post_categories:write hoặc posts:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PostCategoryInput' } } } },
          responses: { '200': { description: 'Đã cập nhật chuyên mục bài viết' }, ...ERR_REFS },
        },
        delete: {
          operationId: 'deletePostCategory',
          summary: 'Xóa chuyên mục bài viết trống (post_categories:delete hoặc posts:delete)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Đã xóa chuyên mục bài viết' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/post-categories/{id}/assign-posts': {
        post: {
          operationId: 'assignPostsToCategory',
          summary: 'Gán hàng loạt bài viết vào chuyên mục (post_categories:write hoặc posts:write)',
          parameters: [ID_PARAM],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { type: 'object', required: ['post_ids'], properties: { post_ids: { type: 'array', items: { type: 'integer' } } } },
              },
            },
          },
          responses: { '200': { description: 'Đã gán bài viết vào chuyên mục' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/media': {
        get: {
          operationId: 'listMedia',
          summary: 'Tìm & lọc thư viện hình ảnh theo danh mục, mục đích dùng, từ khóa (ưu tiên ảnh thật cửa hàng) (media:read)',
          parameters: [
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'category_id', in: 'query', schema: { type: 'integer' } },
            { name: 'usage_type', in: 'query', schema: { type: 'string', enum: ['product', 'post', 'fanpage', 'banner', 'general'] } },
            { name: 'tag', in: 'query', schema: { type: 'string' } },
            { name: 'owner_only', in: 'query', schema: { type: 'string', enum: ['0', '1'] } },
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 40, maximum: 100 } },
          ],
          responses: { '200': { description: 'Danh sách ảnh đã tải lên' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/media/upload': {
        post: {
          operationId: 'uploadMedia',
          summary: 'Tải ảnh lên ImageKit/thư viện (có kiểm tra chống trùng SHA-256) (media:write)',
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/MediaUploadJson' } },
              'multipart/form-data': {
                schema: {
                  type: 'object',
                  required: ['file'],
                  properties: {
                    file: { type: 'string', format: 'binary' },
                    alt: { type: 'string' },
                    caption: { type: 'string' },
                    product_id: { type: 'integer' },
                    category_id: { type: 'integer' },
                    tags: { type: 'string' },
                    keywords: { type: 'string' },
                    usage_type: { type: 'string', enum: ['product', 'post', 'fanpage', 'banner', 'general'] },
                    is_owner_photo: { type: 'boolean' },
                    keepRatio: { type: 'boolean' },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Thông tin ảnh sau khi tải lên' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/media/{id}': {
        get: {
          operationId: 'getMedia',
          summary: 'Xem chi tiết 1 tệp ảnh trong thư viện (media:read)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Thông tin tệp ảnh' }, ...ERR_REFS },
        },
        put: {
          operationId: 'updateMedia',
          summary: 'Cập nhật alt text, caption cho ảnh trong thư viện (media:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/MediaMetaInput' } } } },
          responses: { '200': { description: 'Đã cập nhật thông tin ảnh' }, ...ERR_REFS },
        },
        patch: {
          operationId: 'patchMedia',
          summary: 'Cập nhật từng phần alt text hoặc caption (media:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/MediaMetaInput' } } } },
          responses: { '200': { description: 'Đã cập nhật thông tin ảnh' }, ...ERR_REFS },
        },
        delete: {
          operationId: 'deleteMedia',
          summary: 'Xóa ảnh khỏi thư viện (chặn xóa 409 nếu ảnh đang được dùng bởi sản phẩm/bài viết/banner) (media:delete)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Đã xóa tệp ảnh' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/posts': {
        get: {
          operationId: 'listPosts',
          summary: 'Xem danh sách bài viết có tìm kiếm, lọc và phân trang (posts:read)',
          parameters: [
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string', enum: ['draft', 'published'] } },
            { name: 'category_id', in: 'query', schema: { type: 'integer' } },
            { name: 'tag', in: 'query', schema: { type: 'string' } },
            { name: 'deleted', in: 'query', schema: { type: 'string', enum: ['0', '1', 'only', 'all'] } },
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 20, maximum: 100 } },
          ],
          responses: { '200': { description: 'Danh sách bài viết và phân trang' }, ...ERR_REFS },
        },
        post: {
          operationId: 'createPost',
          summary: 'Tạo bài viết mới (posts:write; nếu status=published cần thêm posts:publish)',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PostInput' } } } },
          responses: { '201': { description: 'Đã tạo bài viết' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/posts/{id}': {
        get: {
          operationId: 'getPost',
          summary: 'Xem chi tiết bài viết (posts:read)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Chi tiết bài viết' }, ...ERR_REFS },
        },
        put: {
          operationId: 'updatePost',
          summary: 'Cập nhật toàn bộ bài viết (posts:write; đổi sang published cần thêm posts:publish)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PostInput' } } } },
          responses: { '200': { description: 'Đã cập nhật bài viết' }, ...ERR_REFS },
        },
        patch: {
          operationId: 'patchPost',
          summary: 'Cập nhật từng phần bài viết: nội dung, ảnh, chuyên mục, thẻ, SEO (posts:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PostPatchInput' } } } },
          responses: { '200': { description: 'Đã cập nhật bài viết' }, ...ERR_REFS },
        },
        delete: {
          operationId: 'deletePost',
          summary: 'Xóa mềm bài viết (hoặc ?hard=1 để xóa cứng) (posts:delete)',
          parameters: [ID_PARAM, { name: 'hard', in: 'query', schema: { type: 'string', enum: ['0', '1'] } }],
          responses: { '200': { description: 'Đã xóa bài viết' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/posts/{id}/publish': {
        post: {
          operationId: 'publishPost',
          summary: 'Xuất bản bài viết (posts:publish)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Đã xuất bản bài viết' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/posts/{id}/unpublish': {
        post: {
          operationId: 'unpublishPost',
          summary: 'Gỡ bài viết, chuyển về bản nháp (posts:publish)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Đã chuyển về bản nháp' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/posts/{id}/restore': {
        post: {
          operationId: 'restorePost',
          summary: 'Khôi phục bài viết đã xóa mềm (posts:delete)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Đã khôi phục bài viết' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/banners': {
        get: {
          operationId: 'listBanners',
          summary: 'Xem danh sách banner trang chủ (banners:read)',
          responses: { '200': { description: 'Danh sách banner' }, ...ERR_REFS },
        },
        post: {
          operationId: 'createBanner',
          summary: 'Tạo banner mới (banners:write)',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/BannerInput' } } } },
          responses: { '201': { description: 'Đã tạo banner' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/banners/{id}': {
        get: {
          operationId: 'getBanner',
          summary: 'Xem chi tiết banner (banners:read)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Chi tiết banner' }, ...ERR_REFS },
        },
        put: {
          operationId: 'updateBanner',
          summary: 'Cập nhật toàn bộ banner (banners:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/BannerInput' } } } },
          responses: { '200': { description: 'Đã cập nhật banner' }, ...ERR_REFS },
        },
        patch: {
          operationId: 'patchBanner',
          summary: 'Cập nhật từng phần banner (banners:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/BannerInput' } } } },
          responses: { '200': { description: 'Đã cập nhật banner' }, ...ERR_REFS },
        },
        delete: {
          operationId: 'deleteBanner',
          summary: 'Xóa banner (banners:write)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Đã xóa banner' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/partners': {
        get: {
          operationId: 'listPartners',
          summary: 'Xem danh sách đối tác (partners:read)',
          responses: { '200': { description: 'Danh sách đối tác' }, ...ERR_REFS },
        },
        post: {
          operationId: 'createPartner',
          summary: 'Thêm đối tác mới (partners:write)',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PartnerInput' } } } },
          responses: { '201': { description: 'Đã thêm đối tác' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/partners/{id}': {
        get: {
          operationId: 'getPartner',
          summary: 'Xem chi tiết đối tác (partners:read)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Chi tiết đối tác' }, ...ERR_REFS },
        },
        put: {
          operationId: 'updatePartner',
          summary: 'Cập nhật đối tác (partners:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PartnerInput' } } } },
          responses: { '200': { description: 'Đã cập nhật đối tác' }, ...ERR_REFS },
        },
        patch: {
          operationId: 'patchPartner',
          summary: 'Cập nhật từng phần đối tác (partners:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PartnerInput' } } } },
          responses: { '200': { description: 'Đã cập nhật đối tác' }, ...ERR_REFS },
        },
        delete: {
          operationId: 'deletePartner',
          summary: 'Xóa đối tác (partners:write)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Đã xóa đối tác' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/promotions': {
        get: {
          operationId: 'listPromotions',
          summary: 'Xem danh sách khuyến mãi (promotions:read)',
          responses: { '200': { description: 'Danh sách khuyến mãi' }, ...ERR_REFS },
        },
        post: {
          operationId: 'createPromotion',
          summary: 'Tạo chương trình khuyến mãi mới (promotions:write)',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PromotionInput' } } } },
          responses: { '201': { description: 'Đã tạo khuyến mãi' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/promotions/{id}': {
        get: {
          operationId: 'getPromotion',
          summary: 'Xem chi tiết khuyến mãi (promotions:read)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Chi tiết khuyến mãi' }, ...ERR_REFS },
        },
        put: {
          operationId: 'updatePromotion',
          summary: 'Cập nhật hoặc bật/tắt khuyến mãi (promotions:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PromotionInput' } } } },
          responses: { '200': { description: 'Đã cập nhật khuyến mãi' }, ...ERR_REFS },
        },
        patch: {
          operationId: 'patchPromotion',
          summary: 'Cập nhật từng phần khuyến mãi (promotions:write)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PromotionInput' } } } },
          responses: { '200': { description: 'Đã cập nhật khuyến mãi' }, ...ERR_REFS },
        },
        delete: {
          operationId: 'deletePromotion',
          summary: 'Xóa khuyến mãi (promotions:write)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Đã xóa khuyến mãi' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/settings': {
        get: {
          operationId: 'getSettings',
          summary: 'Xem cấu hình cửa hàng & chính sách (settings:read)',
          responses: { '200': { description: 'Cấu hình cửa hàng' }, ...ERR_REFS },
        },
        put: {
          operationId: 'updateSettings',
          summary: 'Cập nhật cấu hình cửa hàng & chính sách (settings:write)',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/SettingsInput' } } } },
          responses: { '200': { description: 'Đã cập nhật cấu hình' }, ...ERR_REFS },
        },
        patch: {
          operationId: 'patchSettings',
          summary: 'Cập nhật từng phần cấu hình cửa hàng & chính sách (settings:write)',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/SettingsInput' } } } },
          responses: { '200': { description: 'Đã cập nhật cấu hình' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/orders/summary': {
        get: {
          operationId: 'getOrdersSummary',
          summary: 'Xem thống kê tổng hợp đơn hàng không gồm PII khách hàng (orders:stats)',
          responses: { '200': { description: 'Số lượng đơn theo trạng thái, doanh thu, sản phẩm bán chạy' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/marketing/status': {
        get: {
          operationId: 'getMarketingStatus',
          summary: 'Kiểm tra trạng thái cấu hình Gemini, Meta Graph, Windsor, GA4, Search Console (marketing:read)',
          responses: { '200': { description: 'Trạng thái cấu hình và tổng số kế hoạch/nội dung' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/marketing/plans': {
        get: {
          operationId: 'listMarketingPlans',
          summary: 'Xem danh sách kế hoạch Marketing tuần/tháng (marketing:read)',
          parameters: [
            { name: 'week_key', in: 'query', schema: { type: 'string', example: '2026-W49' } },
            { name: 'month_key', in: 'query', schema: { type: 'string', example: '2026-12' } },
            { name: 'status', in: 'query', schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'Danh sách kế hoạch Marketing' }, ...ERR_REFS },
        },
        post: {
          operationId: 'createMarketingPlanDraft',
          summary: 'Tạo nháp kế hoạch Marketing (22 mục) chờ quản trị viên duyệt (marketing:draft)',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    plan_type: { type: 'string', enum: ['weekly', 'monthly'], default: 'weekly' },
                    week_key: { type: 'string', example: '2026-W49' },
                    summary: { type: 'string' },
                    submit_review: { type: 'boolean', default: true },
                    items: { type: 'array', items: { type: 'object' } },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Đã tạo nháp kế hoạch Marketing' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/marketing/plans/generate-weekly': {
        post: {
          operationId: 'generateWeeklyPlanWithGemini',
          summary: 'Kích hoạt Gemini tạo 22 nội dung tuần (5 SP + 5 bài web + 5 kinh nghiệm + 7 Fanpage) ở trạng thái chờ duyệt (marketing:draft)',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    week_key: { type: 'string', example: '2026-W49' },
                    focus_note: { type: 'string' },
                    replace_draft: { type: 'boolean', default: false },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Đã sinh kế hoạch 22 nội dung chờ duyệt' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/marketing/plans/{id}': {
        get: {
          operationId: 'getMarketingPlan',
          summary: 'Xem chi tiết kế hoạch, 22 nội dung, lịch sử duyệt và nhật ký (marketing:read)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Chi tiết kế hoạch Marketing' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/marketing/plans/{id}/publish': {
        post: {
          operationId: 'publishApprovedMarketingPlan',
          summary: 'Triển khai xuất bản các nội dung đã được quản trị viên duyệt trong kế hoạch (marketing:publish)',
          parameters: [ID_PARAM],
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    item_ids: { type: 'array', items: { type: 'integer' } },
                    retry_failed: { type: 'boolean', default: false },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Kết quả xuất bản từng mục' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/marketing/items/{id}': {
        get: {
          operationId: 'getMarketingItem',
          summary: 'Xem chi tiết 1 nội dung trong kế hoạch Marketing (marketing:read)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Chi tiết nội dung Marketing' }, ...ERR_REFS },
        },
        patch: {
          operationId: 'patchMarketingItem',
          summary: 'Biên tập nháp nội dung Marketing (tự yêu cầu duyệt lại nếu đã duyệt; AI Token không tự bật specs_verified/price_approved) (marketing:draft)',
          parameters: [ID_PARAM],
          requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } },
          responses: { '200': { description: 'Đã cập nhật nội dung nháp' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/marketing/items/{id}/retry': {
        post: {
          operationId: 'retryFailedMarketingItem',
          summary: 'Thử lại xuất bản an toàn cho 1 nội dung bị lỗi đã được duyệt (marketing:publish)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Kết quả thử lại' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/marketing/items/{id}/sync-social': {
        post: {
          operationId: 'syncSocialMarketingItem',
          summary: 'Đồng bộ trạng thái bài đăng Facebook Fanpage đã lên lịch/xuất bản (marketing:read)',
          parameters: [ID_PARAM],
          responses: { '200': { description: 'Trạng thái mới nhất từ Meta Graph API' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/marketing/logs': {
        get: {
          operationId: 'getMarketingLogs',
          summary: 'Xem nhật ký AI Marketing (marketing:read)',
          parameters: [
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 80 } },
            { name: 'status', in: 'query', schema: { type: 'string', enum: ['ok', 'warn', 'error'] } },
          ],
          responses: { '200': { description: 'Danh sách nhật ký Marketing' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/marketing/reports': {
        get: {
          operationId: 'listMarketingReports',
          summary: 'Xem danh sách báo cáo Marketing cuối tháng (reports:read)',
          responses: { '200': { description: 'Danh sách báo cáo tháng' }, ...ERR_REFS },
        },
      },
      '/api/ai/v1/marketing/reports/generate': {
        post: {
          operationId: 'generateMonthlyMarketingReport',
          summary: 'Tổng hợp báo cáo Marketing tháng từ số liệu thực tế D1 và nguồn kết nối thật (reports:read)',
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    month_key: { type: 'string', example: '2026-12' },
                    with_ai: { type: 'boolean', default: false },
                    force_ai: { type: 'boolean', default: false },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Báo cáo tháng tổng hợp' }, ...ERR_REFS },
        },
      },
    },
  };
}
