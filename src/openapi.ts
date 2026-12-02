import { AI_SCOPES } from './rbac';

export function buildOpenApiSpec(origin: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'T Flora AI Integration API',
      version: '1.0.0',
      description:
        'API REST dành riêng cho các công cụ AI được SUPER_ADMIN cấp phép vận hành catalog sản phẩm hoa tươi & giỏ quà trái cây, danh mục, thư viện hình ảnh, bài viết và xem thống kê đơn hàng tổng hợp của T Flora (tách biệt hoàn toàn với tài khoản quản trị nội bộ và không truy cập PII khách hàng).',
    },
    servers: [{ url: origin, description: 'T Flora Production / Preview Server' }],
    security: [{ AiBearerAuth: [] }],
    components: {
      securitySchemes: {
        AiBearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'API Token dạng tf_ai_... do SUPER_ADMIN tạo trong mục API Token AI',
        },
      },
      schemas: {
        ProductInput: {
          type: 'object',
          required: ['name', 'code'],
          properties: {
            name: { type: 'string', example: 'Bó hoa hồng Juliet Tặng Sinh Nhật' },
            code: { type: 'string', example: 'HT88' },
            slug: { type: 'string', example: 'bo-hoa-hong-juliet-sinh-nhat' },
            category_id: { type: 'integer', example: 4 },
            price_mode: { type: 'string', enum: ['fixed', 'contact'], default: 'fixed' },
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
            specs: {
              type: 'object',
              description: 'Thông tin đặc thù hoa tươi / giỏ quà trái cây',
              properties: {
                flower_type: { type: 'string', example: 'Hoa hồng Juliet, Baby trắng' },
                color: { type: 'string', example: 'Cam pastel / Hồng phấn' },
                size: { type: 'string', example: 'Cao 55cm x Rộng 40cm' },
                basket_items: { type: 'string', example: 'Nho mẫu đơn, Táo Envy, Cam Úc' },
                fruit_types: { type: 'string', example: 'Trái cây nhập khẩu' },
                occasion: { type: 'string', example: 'Sinh nhật, Kỷ niệm' },
                price_range: { type: 'string', example: '500.000đ - 800.000đ' },
                custom_note: { type: 'string', example: 'Có thể điều chỉnh tông màu theo yêu cầu' },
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
        PostInput: {
          type: 'object',
          required: ['title'],
          properties: {
            title: { type: 'string', example: 'Bí quyết chọn giỏ trái cây biếu Tết sang trọng' },
            slug: { type: 'string' },
            category_id: { type: 'integer', example: 1 },
            excerpt: { type: 'string' },
            content: { type: 'string', description: 'Nội dung Markdown' },
            image: { type: 'string' },
            images: { type: 'array', items: { type: 'string' } },
            tags: { type: 'string', example: 'gio-qua,bi-quyet,tet' },
            status: { type: 'string', enum: ['draft', 'published'], default: 'draft', description: 'Xuất bản trực tiếp yêu cầu thêm scope posts:publish' },
            published_at: { type: 'string', example: '2026-12-05 09:00' },
            seo_title: { type: 'string' },
            seo_desc: { type: 'string' },
          },
        },
        MediaUploadJson: {
          type: 'object',
          required: ['data_url'],
          properties: {
            filename: { type: 'string', example: 'bo-hoa.jpg' },
            data_url: { type: 'string', description: 'Chuỗi data:image/jpeg;base64,... (hoặc png/webp)' },
            alt: { type: 'string' },
            caption: { type: 'string' },
            product_id: { type: 'integer', nullable: true },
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
          responses: { '200': { description: 'Thông tin token hiện tại' } },
        },
      },
      '/api/ai/v1/products': {
        get: {
          operationId: 'listProducts',
          summary: 'Danh sách sản phẩm có tìm kiếm, lọc và phân trang (products:read)',
          parameters: [
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'category_id', in: 'query', schema: { type: 'integer' } },
            { name: 'status', in: 'query', schema: { type: 'string', enum: ['selling', 'hidden', 'out_of_stock'] } },
            { name: 'price_mode', in: 'query', schema: { type: 'string', enum: ['fixed', 'contact'] } },
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
          ],
          responses: { '200': { description: 'Danh sách sản phẩm và phân trang' } },
        },
        post: {
          operationId: 'createProduct',
          summary: 'Tạo sản phẩm mới (products:write)',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductInput' } } } },
          responses: { '201': { description: 'Đã tạo sản phẩm' } },
        },
      },
      '/api/ai/v1/products/{id}': {
        get: {
          operationId: 'getProduct',
          summary: 'Chi tiết sản phẩm kèm gallery ảnh (products:read)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Chi tiết sản phẩm' } },
        },
        put: {
          operationId: 'updateProduct',
          summary: 'Cập nhật toàn bộ thông tin sản phẩm (products:write)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductInput' } } } },
          responses: { '200': { description: 'Đã cập nhật sản phẩm' } },
        },
        patch: {
          operationId: 'patchProduct',
          summary: 'Cập nhật từng phần sản phẩm: giá, tồn kho, trạng thái, SEO, specs (products:write)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductInput' } } } },
          responses: { '200': { description: 'Đã cập nhật sản phẩm' } },
        },
        delete: {
          operationId: 'softDeleteProduct',
          summary: 'Xóa mềm sản phẩm (products:delete)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Đã chuyển sản phẩm vào thùng rác (xóa mềm)' } },
        },
      },
      '/api/ai/v1/products/{id}/images': {
        get: {
          operationId: 'listProductImages',
          summary: 'Lấy danh sách ảnh của sản phẩm (products:read hoặc media:read)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Danh sách ảnh sản phẩm' } },
        },
        post: {
          operationId: 'addProductImage',
          summary: 'Thêm ảnh vào gallery sản phẩm (media:write)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['url'],
                  properties: { url: { type: 'string' }, alt: { type: 'string' }, caption: { type: 'string' } },
                },
              },
            },
          },
          responses: { '201': { description: 'Đã thêm ảnh vào sản phẩm' } },
        },
      },
      '/api/ai/v1/categories': {
        get: {
          operationId: 'listCategories',
          summary: 'Xem danh sách danh mục sản phẩm (categories:read)',
          responses: { '200': { description: 'Danh sách danh mục' } },
        },
        post: {
          operationId: 'createCategory',
          summary: 'Tạo danh mục sản phẩm mới (categories:write)',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CategoryInput' } } } },
          responses: { '201': { description: 'Đã tạo danh mục' } },
        },
      },
      '/api/ai/v1/categories/{id}': {
        put: {
          operationId: 'updateCategory',
          summary: 'Chỉnh sửa danh mục sản phẩm (categories:write)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CategoryInput' } } } },
          responses: { '200': { description: 'Đã cập nhật danh mục' } },
        },
        delete: {
          operationId: 'deleteCategory',
          summary: 'Xóa danh mục trống (categories:delete)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Đã xóa danh mục' } },
        },
      },
      '/api/ai/v1/media': {
        get: {
          operationId: 'listMedia',
          summary: 'Xem thư viện hình ảnh (media:read)',
          responses: { '200': { description: 'Danh sách ảnh đã tải lên' } },
        },
      },
      '/api/ai/v1/media/upload': {
        post: {
          operationId: 'uploadMedia',
          summary: 'Tải ảnh lên ImageKit/thư viện (hỗ trợ multipart/form-data hoặc JSON data_url) (media:write)',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/MediaUploadJson' } } } },
          responses: { '201': { description: 'Thông tin ảnh sau khi tải lên' } },
        },
      },
      '/api/ai/v1/posts': {
        get: {
          operationId: 'listPosts',
          summary: 'Xem danh sách bài viết (posts:read)',
          responses: { '200': { description: 'Danh sách bài viết' } },
        },
        post: {
          operationId: 'createPost',
          summary: 'Tạo bài viết mới (posts:write; nếu status=published cần thêm posts:publish)',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PostInput' } } } },
          responses: { '201': { description: 'Đã tạo bài viết' } },
        },
      },
      '/api/ai/v1/posts/{id}': {
        get: {
          operationId: 'getPost',
          summary: 'Xem chi tiết bài viết (posts:read)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Chi tiết bài viết' } },
        },
        put: {
          operationId: 'updatePost',
          summary: 'Cập nhật bài viết (posts:write; đổi sang published cần thêm posts:publish)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PostInput' } } } },
          responses: { '200': { description: 'Đã cập nhật bài viết' } },
        },
        delete: {
          operationId: 'softDeletePost',
          summary: 'Xóa mềm bài viết (posts:delete)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Đã chuyển bài viết vào thùng rác' } },
        },
      },
      '/api/ai/v1/posts/{id}/publish': {
        post: {
          operationId: 'publishPost',
          summary: 'Xuất bản bài viết (posts:publish)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Đã xuất bản bài viết' } },
        },
      },
      '/api/ai/v1/posts/{id}/unpublish': {
        post: {
          operationId: 'unpublishPost',
          summary: 'Chuyển bài viết về bản nháp (posts:publish)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Đã chuyển về bản nháp' } },
        },
      },
      '/api/ai/v1/orders/summary': {
        get: {
          operationId: 'getOrdersSummary',
          summary: 'Xem thống kê tổng hợp đơn hàng không gồm PII khách hàng (orders:stats)',
          responses: { '200': { description: 'Số lượng đơn theo trạng thái, doanh thu, sản phẩm bán chạy' } },
        },
      },
    },
  };
}
