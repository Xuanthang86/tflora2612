export type RoleKey =
  | 'super_admin'
  | 'sub_admin'
  | 'admin'
  | 'content_manager'
  | 'product_manager'
  | 'editor'
  | 'orders'
  | 'content';

export const ROLE_META: Record<RoleKey, { label: string; desc: string }> = {
  super_admin: { label: 'Super Admin', desc: 'Toàn quyền hệ thống, tài khoản, phân quyền, AI Token và sao lưu' },
  sub_admin: {
    label: 'Phó quản trị (Sub Admin)',
    desc: 'Quản trị vận hành và quản lý tài khoản cấp dưới; thấp hơn Super Admin, không thể tạo tài khoản toàn quyền, AI Token hay sao lưu',
  },
  admin: { label: 'Quản lý (Admin)', desc: 'Quản trị vận hành website theo phạm vi quyền được cấp' },
  content_manager: { label: 'Quản lý nội dung (Content Manager)', desc: 'Quản lý bài viết, xuất bản, hình ảnh, banner và đối tác' },
  product_manager: { label: 'Quản lý sản phẩm (Product Manager)', desc: 'Quản lý sản phẩm, danh mục, giá bán, tồn kho và khuyến mãi' },
  editor: { label: 'Biên tập viên (Editor)', desc: 'Soạn thảo, chỉnh sửa nội dung & sản phẩm (không tự xuất bản hay xóa)' },
  orders: { label: 'Nhân viên đơn hàng', desc: 'Xử lý đơn hàng, tư vấn và chăm sóc khách hàng' },
  content: { label: 'Nhân viên nội dung', desc: 'Quản lý bài viết và hình ảnh' },
};

export const ROLE_LEVEL: Record<RoleKey, number> = {
  super_admin: 100,
  sub_admin: 80,
  admin: 60,
  content_manager: 40,
  product_manager: 40,
  editor: 20,
  orders: 20,
  content: 20,
};

export const PERM_CATALOG: Record<string, { label: string; group: string; superOnly?: boolean; subAdminOk?: boolean }> = {
  'products.read': { label: 'Xem sản phẩm', group: 'Sản phẩm' },
  'products.create': { label: 'Tạo sản phẩm', group: 'Sản phẩm' },
  'products.update': { label: 'Sửa sản phẩm, giá, tồn kho, SEO', group: 'Sản phẩm' },
  'products.delete': { label: 'Xóa / khôi phục sản phẩm', group: 'Sản phẩm' },

  'categories.read': { label: 'Xem danh mục', group: 'Danh mục' },
  'categories.write': { label: 'Tạo, sửa & gán sản phẩm vào danh mục', group: 'Danh mục' },
  'categories.delete': { label: 'Xóa danh mục', group: 'Danh mục' },

  'media.read': { label: 'Xem thư viện hình ảnh', group: 'Hình ảnh' },
  'media.upload': { label: 'Tải hình ảnh lên', group: 'Hình ảnh' },
  'media.update': { label: 'Sửa thông tin & sắp xếp ảnh', group: 'Hình ảnh' },
  'media.delete': { label: 'Xóa hình ảnh', group: 'Hình ảnh' },

  'posts.read': { label: 'Xem bài viết', group: 'Bài viết' },
  'posts.create': { label: 'Tạo bài viết (nháp)', group: 'Bài viết' },
  'posts.update': { label: 'Chỉnh sửa bài viết', group: 'Bài viết' },
  'posts.publish': { label: 'Xuất bản / gỡ bài viết', group: 'Bài viết' },
  'posts.delete': { label: 'Xóa / khôi phục bài viết', group: 'Bài viết' },

  'promotions.read': { label: 'Xem khuyến mãi', group: 'Vận hành & Giao diện' },
  'promotions.write': { label: 'Quản lý khuyến mãi', group: 'Vận hành & Giao diện' },
  'banners.read': { label: 'Xem banner', group: 'Vận hành & Giao diện' },
  'banners.write': { label: 'Quản lý banner', group: 'Vận hành & Giao diện' },
  'partners.read': { label: 'Xem đối tác', group: 'Vận hành & Giao diện' },
  'partners.write': { label: 'Quản lý đối tác', group: 'Vận hành & Giao diện' },

  'orders.read': { label: 'Xem đơn hàng', group: 'Đơn hàng & Khách hàng' },
  'orders.write': { label: 'Cập nhật trạng thái đơn hàng', group: 'Đơn hàng & Khách hàng' },
  'consultations.read': { label: 'Xem yêu cầu tư vấn', group: 'Đơn hàng & Khách hàng' },
  'consultations.write': { label: 'Cập nhật yêu cầu tư vấn', group: 'Đơn hàng & Khách hàng' },
  'customers.read': { label: 'Xem danh sách khách hàng', group: 'Đơn hàng & Khách hàng' },
  'customers.write': { label: 'Cập nhật ghi chú khách hàng', group: 'Đơn hàng & Khách hàng' },

  'settings.read': { label: 'Xem cấu hình cửa hàng', group: 'Hệ thống' },
  'settings.write': { label: 'Cập nhật cấu hình cửa hàng', group: 'Hệ thống' },
  'logs.read': { label: 'Xem nhật ký hoạt động & API', group: 'Hệ thống' },

  'marketing.read': { label: 'Xem kế hoạch, 22 nội dung & lịch AI Marketing', group: 'AI Marketing' },
  'marketing.write': { label: 'Tạo & biên tập nháp nội dung AI Marketing', group: 'AI Marketing' },
  'marketing.approve': { label: 'Duyệt kế hoạch tuần & giá sản phẩm đề xuất', group: 'AI Marketing' },
  'marketing.publish': { label: 'Xuất bản sản phẩm, bài viết & Fanpage đã duyệt', group: 'AI Marketing' },
  'reports.read': { label: 'Xem & tổng hợp báo cáo Marketing tháng', group: 'AI Marketing' },

  'users.manage': { label: 'Quản lý tài khoản & phân quyền cấp dưới', group: 'Quản trị tài khoản', superOnly: true, subAdminOk: true },
  'ai_tokens.manage': { label: 'Quản lý API Token tích hợp AI', group: 'Super Admin', superOnly: true },
  'backup.manage': { label: 'Sao lưu & khôi phục dữ liệu', group: 'Super Admin', superOnly: true },
};

export const ALL_PERMS = Object.keys(PERM_CATALOG);
export const SUPER_ONLY_PERMS = new Set(ALL_PERMS.filter((k) => PERM_CATALOG[k].superOnly));

export function isPermAllowedForRole(perm: string, role: RoleKey): boolean {
  const meta = PERM_CATALOG[perm];
  if (!meta) return false;
  if (role === 'super_admin') return true;
  if (!meta.superOnly) return true;
  return role === 'sub_admin' && !!meta.subAdminOk;
}

export const ROLE_DEFAULTS: Record<RoleKey, string[]> = {
  super_admin: [...ALL_PERMS],
  sub_admin: ALL_PERMS.filter((k) => isPermAllowedForRole(k, 'sub_admin')),
  admin: ALL_PERMS.filter((k) => !SUPER_ONLY_PERMS.has(k)),
  content_manager: [
    'posts.read', 'posts.create', 'posts.update', 'posts.publish', 'posts.delete',
    'media.read', 'media.upload', 'media.update', 'media.delete',
    'banners.read', 'banners.write', 'partners.read', 'partners.write',
    'products.read', 'categories.read', 'logs.read',
    'marketing.read', 'marketing.write', 'marketing.approve', 'marketing.publish', 'reports.read',
  ],
  product_manager: [
    'products.read', 'products.create', 'products.update', 'products.delete',
    'categories.read', 'categories.write', 'categories.delete',
    'media.read', 'media.upload', 'media.update', 'media.delete',
    'promotions.read', 'promotions.write',
    'marketing.read', 'marketing.write', 'reports.read',
  ],
  editor: [
    'products.read', 'products.update',
    'categories.read',
    'posts.read', 'posts.create', 'posts.update',
    'media.read', 'media.upload',
    'marketing.read', 'marketing.write',
  ],
  orders: [
    'orders.read', 'orders.write',
    'consultations.read', 'consultations.write',
    'customers.read', 'customers.write',
    'products.read', 'categories.read',
  ],
  content: [
    'posts.read', 'posts.create', 'posts.update', 'posts.publish',
    'media.read', 'media.upload', 'media.update',
    'products.read', 'categories.read',
    'marketing.read', 'marketing.write',
  ],
};

export const AI_SCOPES: Record<string, string> = {
  'products:read': 'Xem danh sách & chi tiết sản phẩm',
  'products:write': 'Tạo & cập nhật sản phẩm (giá, tồn kho, SEO, thuộc tính)',
  'products:delete': 'Xóa mềm & khôi phục sản phẩm',
  'categories:read': 'Xem danh mục sản phẩm',
  'categories:write': 'Tạo, sửa danh mục & gán sản phẩm',
  'categories:delete': 'Xóa danh mục trống',
  'media:read': 'Xem danh sách hình ảnh',
  'media:write': 'Tải ảnh lên, cập nhật thông tin & gắn vào sản phẩm',
  'media:delete': 'Xóa hình ảnh',
  'posts:read': 'Xem danh sách & chi tiết bài viết',
  'posts:write': 'Tạo & chỉnh sửa bài viết (lưu bản nháp)',
  'posts:publish': 'Xuất bản hoặc chuyển bài viết về nháp',
  'posts:delete': 'Xóa mềm bài viết',
  'post_categories:read': 'Xem chuyên mục bài viết',
  'post_categories:write': 'Tạo, sửa chuyên mục bài viết & gán bài viết',
  'post_categories:delete': 'Xóa chuyên mục bài viết trống',
  'banners:read': 'Xem danh sách banner trang chủ',
  'banners:write': 'Tạo, sửa & xóa banner trang chủ',
  'partners:read': 'Xem danh sách đối tác',
  'partners:write': 'Tạo, sửa & xóa đối tác',
  'promotions:read': 'Xem danh sách khuyến mãi',
  'promotions:write': 'Tạo, bật/tắt & xóa khuyến mãi',
  'settings:read': 'Xem cấu hình cửa hàng & chính sách',
  'settings:write': 'Cập nhật cấu hình cửa hàng & chính sách',
  'orders:stats': 'Xem thống kê đơn hàng tổng hợp (chỉ đọc, không lộ dữ liệu cá nhân khách)',
  'marketing:read': 'Xem kế hoạch, 22 nội dung tuần & trạng thái AI Marketing',
  'marketing:draft': 'Tạo & chỉnh sửa bản nháp kế hoạch AI Marketing (chưa được tự duyệt/xuất bản)',
  'marketing:publish': 'Triển khai xuất bản các nội dung Marketing đã được quản trị viên duyệt',
  'reports:read': 'Xem & tổng hợp báo cáo Marketing cuối tháng (chỉ số thực tế, không lộ PII khách)',
};

export function normalizeRole(raw: unknown): RoleKey | null {
  const k = String(raw ?? '').trim().toLowerCase();
  if (k in ROLE_META) return k as RoleKey;
  return null;
}

export function resolveUserPerms(role: string, customRaw: unknown): string[] {
  const rk = normalizeRole(role);
  if (!rk) return [];
  if (rk === 'super_admin') return [...ALL_PERMS];
  if (typeof customRaw === 'string' && customRaw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(customRaw);
      if (Array.isArray(parsed)) {
        const clean = parsed.filter((x) => typeof x === 'string' && isPermAllowedForRole(x, rk));
        if (clean.length > 0) return Array.from(new Set(clean));
      }
    } catch {
      // fall through to role defaults
    }
  }
  return [...(ROLE_DEFAULTS[rk] || [])];
}

export function hasPerm(perms: string[], required: string): boolean {
  return perms.includes(required);
}
