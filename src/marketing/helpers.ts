import type { D1Database, Row } from '../types';
import { cleanImgArr, cleanTags, isImgUrl, n, norm, normImg, s, slugify, vnParts } from '../utils';

export const ITEM_TYPES = ['product', 'post', 'care_guide', 'fanpage'] as const;
export type MarketingItemType = (typeof ITEM_TYPES)[number];

export const MARKETING_STATUSES = ['draft', 'pending_review', 'approved', 'scheduled', 'published', 'failed'] as const;
export type MarketingStatus = (typeof MARKETING_STATUSES)[number];

export const WEEKLY_QUOTA: Record<MarketingItemType, number> = {
  product: 5,
  post: 5,
  care_guide: 5,
  fanpage: 7,
};

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

export function resolveGeminiModel(raw?: unknown): string {
  const val = s(raw, 80);
  if (!val) return DEFAULT_GEMINI_MODEL;
  // Never allow deprecated Gemini 1.x / 2.0 aliases
  if (/gemini-(1\.|2\.0)/i.test(val)) return DEFAULT_GEMINI_MODEL;
  return val;
}

export function vnDateNow(): Date {
  return new Date(Date.now() + 7 * 3600000);
}

export function getIsoWeekInfo(dateInput?: string): { weekKey: string; monthKey: string; startDate: string; endDate: string } {
  let d = vnDateNow();
  if (dateInput && /^\d{4}-\d{2}-\d{2}/.test(dateInput)) {
    const parsed = new Date(dateInput.slice(0, 10) + 'T00:00:00Z');
    if (!Number.isNaN(parsed.getTime())) d = parsed;
  }
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  const monday = new Date(utc);
  monday.setUTCDate(utc.getUTCDate() - dayNum + 1);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  const thursday = new Date(monday);
  thursday.setUTCDate(monday.getUTCDate() + 3);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);

  const weekKey = `${thursday.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
  const startDate = monday.toISOString().slice(0, 10);
  const endDate = sunday.toISOString().slice(0, 10);
  const monthKey = thursday.toISOString().slice(0, 7);
  return { weekKey, monthKey, startDate, endDate };
}

export function normalizeWeekKey(raw?: unknown): { weekKey: string; monthKey: string; startDate: string; endDate: string } {
  const txt = s(raw, 20).toUpperCase();
  const m = /^(\d{4})-W(\d{2})$/.exec(txt);
  if (!m) return getIsoWeekInfo();
  const year = Number(m[1]);
  const week = Math.max(1, Math.min(53, Number(m[2])));
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const week1Mon = new Date(jan4);
  week1Mon.setUTCDate(jan4.getUTCDate() - jan4Day + 1);
  const monday = new Date(week1Mon);
  monday.setUTCDate(week1Mon.getUTCDate() + (week - 1) * 7);
  return getIsoWeekInfo(monday.toISOString().slice(0, 10));
}

export function normalizeMonthKey(raw?: unknown): string {
  const txt = s(raw, 10);
  if (/^\d{4}-\d{2}$/.test(txt)) return txt;
  return vnParts().date.slice(0, 7);
}

export function addDaysToDate(dateStr: string, days: number): string {
  const base = new Date(dateStr.slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(base.getTime())) return vnParts().date;
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export async function logMarketing(
  db: D1Database,
  planId: number,
  itemId: number,
  actor: string,
  action: string,
  status: 'ok' | 'warn' | 'error' = 'ok',
  detail = ''
) {
  await db
    .prepare('INSERT INTO marketing_logs(plan_id,item_id,actor,action,status,detail) VALUES(?,?,?,?,?,?)')
    .bind(planId || 0, itemId || 0, s(actor, 120) || 'system', s(action, 80), status, s(detail, 1000))
    .run();
}

export function parseJsonObj(raw: unknown): Row {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw as Row;
  if (typeof raw === 'string') {
    try {
      const p = JSON.parse(raw);
      return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function parseJsonArr(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((x) => normImg(x)).filter((x) => x && isImgUrl(x));
  if (typeof raw === 'string') {
    try {
      const p = JSON.parse(raw);
      if (Array.isArray(p)) return p.map((x) => normImg(x)).filter((x) => x && isImgUrl(x));
    } catch {}
  }
  return [];
}

const EXCLUDED_MARKETING_MEDIA_ROLES = new Set(['banner', 'brand_logo', 'partner_logo', 'cover']);
const EXCLUDED_MARKETING_MEDIA_TEXT = /\\b(banner|cover|logo|partner|doi tac|thuong hieu|brand|header|footer)\\b/i;

/** Only real shop/product imagery may be selected for marketing content. */
export function isMarketingMediaEligible(media: Row): boolean {
  if (!media || !media.url || Number(media.is_owner_photo ?? 1) !== 1) return false;
  const role = s(media.usage_type, 40).toLowerCase();
  if (EXCLUDED_MARKETING_MEDIA_ROLES.has(role)) return false;
  const descriptive = [media.filename, media.alt, media.caption, media.tags, media.keywords]
    .map((v) => norm(String(v || '')))
    .join(' ');
  return !EXCLUDED_MARKETING_MEDIA_TEXT.test(descriptive);
}

/**
 * 4-tier strict owner-photo selection:
 * 1) is_owner_photo=1 & exact category_id match
 * 2) is_owner_photo=1 & exact usage_type match (not conflicting with catId if provided)
 * 3) is_owner_photo=1 neutral / general photo (never picks non-owner photos!)
 * 4) Empty string + clear warning if no owner photo is suitable
 */
export function selectOwnerMedia(
  mediaList: Row[],
  usage: string,
  catId?: number | null,
  offset = 0
): { url: string; warning: string } {
  const ownerPhotos = mediaList.filter((m) => Number(m.is_owner_photo ?? 1) === 1 && isMarketingMediaEligible(m));
  if (!ownerPhotos.length) {
    return {
      url: '',
      warning: 'Thư viện chưa có ảnh thật do cửa hàng đánh dấu (is_owner_photo=1). Hãy tải ảnh thật lên trước khi xuất bản.',
    };
  }

  if (catId) {
    const t1 = ownerPhotos.filter((m) => Number(m.category_id) === Number(catId) && (m.usage_type === usage || m.usage_type === 'general'));
    if (t1.length) return { url: String(t1[offset % t1.length].url), warning: '' };
  }

  const t2 = ownerPhotos.filter(
    (m) => m.usage_type === usage && (!catId || !m.category_id || Number(m.category_id) === Number(catId))
  );
  if (t2.length) {
    return {
      url: String(t2[offset % t2.length].url),
      warning: catId ? 'Chưa có ảnh thật gắn đúng danh mục; tạm chọn ảnh thật cùng loại sử dụng để admin kiểm tra.' : '',
    };
  }

  const t3 = ownerPhotos.filter((m) => m.usage_type === 'general' && (!catId || !m.category_id || Number(m.category_id) === Number(catId)));
  if (t3.length) {
    return {
      url: String(t3[offset % t3.length].url),
      warning: 'Chưa có ảnh thật khớp danh mục/nhóm nội dung; tạm gắn ảnh thật trung tính để chủ shop kiểm tra lại.',
    };
  }

  return {
    url: '',
    warning: 'Không có ảnh thật phù hợp danh mục/nội dung này trong Thư viện — hệ thống để trống ảnh để tránh gắn nhầm ảnh không liên quan.',
  };
}

export function isProductReadyToPublish(item: Row): { ok: boolean; error?: string } {
  if (item.item_type !== 'product') return { ok: true };
  if (Number(item.specs_verified || 0) !== 1) {
    return { ok: false, error: 'Sản phẩm chưa có thông số đã xác minh từ nguồn dữ liệu được chủ shop duyệt.' };
  }
  const payload = parseJsonObj(item.payload_json);
  const sourceTab = String(payload.source_tab || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim();
  const isApprovedOrchidContact = payload.source_sheet_approved === true && sourceTab === 'hoa lan';
  const originalPrice = n(item.proposed_price);
  const salePrice = n(payload.source_sale_price);

  if (item.price_mode === 'contact') {
    if (!isApprovedOrchidContact || originalPrice !== 0 || salePrice !== 0) {
      return { ok: false, error: 'Chỉ sản phẩm có nguồn Google Sheets từ tab Hoa Lan mới được áp dụng giá Liên hệ.' };
    }
  } else if (item.price_mode !== 'fixed' || Number(item.price_approved || 0) !== 1 || originalPrice <= 0) {
    return { ok: false, error: 'Sản phẩm chưa có giá gốc hợp lệ đã được chủ shop duyệt trong Google Sheets.' };
  }

  if (item.price_mode === 'fixed' && salePrice > 0 && salePrice >= originalPrice) {
    return { ok: false, error: 'Giá giảm phải thấp hơn giá gốc trong Google Sheets.' };
  }
  if (!n(item.category_id)) {
    return { ok: false, error: 'Sản phẩm chưa được ánh xạ đúng danh mục website.' };
  }
  if (!normImg(item.image_url)) {
    return { ok: false, error: 'Sản phẩm chưa có hình ảnh chính hợp lệ.' };
  }
  return { ok: true };
}

export function hydrateMarketingItem(row: Row): Row {
  return {
    ...row,
    payload: parseJsonObj(row.payload_json),
    gallery: parseJsonArr(row.gallery_json),
    needs_reapproval: Number(row.revision_no || 1) > Number(row.approved_revision || 0),
  };
}

export function summarizeItems(items: Row[]) {
  const byType: Record<string, number> = { product: 0, post: 0, care_guide: 0, fanpage: 0 };
  const byStatus: Record<string, number> = { draft: 0, pending_review: 0, approved: 0, scheduled: 0, published: 0, failed: 0 };
  for (const it of items) {
    if (it.item_type in byType) byType[it.item_type]++;
    if (it.status in byStatus) byStatus[it.status]++;
  }
  return { total: items.length, by_type: byType, by_status: byStatus };
}

export async function recomputePlanStatus(db: D1Database, planId: number) {
  const rows = (await db.prepare('SELECT status, revision_no, approved_revision FROM marketing_items WHERE plan_id=?').bind(planId).all<Row>()).results;
  if (!rows.length) return 'draft';
  const counts: Record<string, number> = {};
  let unapprovedCount = 0;
  for (const r of rows) {
    counts[r.status] = (counts[r.status] || 0) + 1;
    if (Number(r.revision_no || 1) > Number(r.approved_revision || 0)) unapprovedCount++;
  }
  const nTotal = rows.length;
  let next = 'draft';
  if ((counts.published || 0) === nTotal) next = 'published';
  else if ((counts.published || 0) + (counts.scheduled || 0) === nTotal) next = 'scheduled';
  else if ((counts.failed || 0) > 0 && ((counts.published || 0) > 0 || (counts.scheduled || 0) > 0)) next = 'partial';
  else if ((counts.failed || 0) === nTotal) next = 'failed';
  else if ((counts.approved || 0) + (counts.published || 0) + (counts.scheduled || 0) === nTotal && unapprovedCount === 0) next = 'approved';
  else if ((counts.pending_review || 0) > 0 || unapprovedCount > 0) next = 'pending_review';

  await db.prepare('UPDATE marketing_plans SET status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(next, planId).run();
  return next;
}

export function buildManual22Skeleton(
  weekInfo: { weekKey: string; startDate: string },
  defaultCatId: number | null,
  defaultPostCatId: number | null,
  mediaPool: Row[]
): Row[] {
  const items: Row[] = [];
  let order = 1;
  for (let i = 1; i <= 5; i++) {
    const pic = selectOwnerMedia(mediaPool, 'product', defaultCatId, i - 1);
    const title = `Mẫu sản phẩm T Flora tuần ${weekInfo.weekKey} #${i}`;
    items.push({
      item_order: order++,
      item_type: 'product',
      title,
      slug: slugify(`${title}-${i}`),
      category_id: defaultCatId,
      post_category_id: null,
      proposed_price: 0,
      price_mode: 'contact',
      specs_verified: 0,
      verified_notes: pic.warning || 'Chưa xác nhận thông số & giá thật từ cửa hàng — mặc định Liên hệ.',
      primary_keyword: `hoa tươi t flora ${i}`,
      secondary_keywords: 'đặt hoa tươi, quà tặng tinh tế',
      seo_title: `${title} – T Flora`,
      seo_desc: 'Thiết kế hoa tươi và giỏ quà trái cây chọn kỹ từng nhành, giao đúng hẹn tại T Flora.',
      image_url: pic.url,
      gallery_json: pic.url ? JSON.stringify([pic.url]) : '[]',
      scheduled_at: `${addDaysToDate(weekInfo.startDate, i - 1)} 09:00`,
      payload: {
        code_hint: `MK${weekInfo.weekKey.replace(/\D/g, '').slice(-4)}${i}`,
        short_desc: 'Mẫu thiết kế mới theo mùa tại T Flora, giữ hoa tươi lâu và chụp ảnh thực tế trước khi giao.',
        description: 'Thiết kế cân đối, màu sắc trang nhã, tặng kèm thiệp viết tay theo yêu cầu.',
        flower_type: 'Đề xuất tham khảo (cần cửa hàng xác nhận)',
        color: 'Tông pastel trang nhã',
        size: 'Cỡ tiêu chuẩn (cần xác nhận kích thước)',
        occasion: 'Sinh nhật, chúc mừng, tri ân',
        stock_qty: 0,
        price_note: 'Giá đề xuất chưa xác nhận — mặc định chế độ Liên hệ.',
        reference_notes: 'Thông số và giá chỉ là gợi ý nháp, cần chủ shop xác nhận.',
      },
    });
  }
  for (let i = 1; i <= 5; i++) {
    const pic = selectOwnerMedia(mediaPool, 'post', null, i - 1);
    const title = `Gợi ý quà tặng & hoa tươi T Flora #${i} (${weekInfo.weekKey})`;
    items.push({
      item_order: order++,
      item_type: 'post',
      title,
      slug: slugify(`${title}-${i}`),
      category_id: null,
      post_category_id: defaultPostCatId,
      proposed_price: 0,
      price_mode: 'contact',
      specs_verified: 1,
      verified_notes: pic.warning,
      primary_keyword: `quà tặng hoa tươi t flora ${i}`,
      secondary_keywords: 'giỏ trái cây nhập khẩu, đặt hoa theo yêu cầu',
      seo_title: `${title} – T Flora`,
      seo_desc: 'Gợi ý chọn mẫu hoa tươi và giỏ quà trái cây phù hợp từng dịp tặng tại T Flora.',
      image_url: pic.url,
      gallery_json: pic.url ? JSON.stringify([pic.url]) : '[]',
      scheduled_at: `${addDaysToDate(weekInfo.startDate, i - 1)} 10:30`,
      payload: {
        excerpt: 'Gợi ý chọn mẫu hoa tươi và giỏ quà trái cây tinh tế tại T Flora.',
        tags: cleanTags(['t flora', 'hoa tươi', 'quà tặng']),
        image_alt: title,
        content: `## Vì sao nên chọn hoa tươi và giỏ quà chỉn chu\n\nNội dung bản nháp tuần ${weekInfo.weekKey}. Hãy biên tập lại chi tiết sản phẩm thực tế của T Flora trước khi duyệt.\n\n### Gợi ý xem thêm\n\n- Xem tất cả mẫu mới tại [Danh mục sản phẩm T Flora](/san-pham)\n- Đặt tư vấn theo ngân sách tại [Tư vấn thiết kế](/tu-van)`,
      },
    });
  }
  for (let i = 1; i <= 5; i++) {
    const pic = selectOwnerMedia(mediaPool, 'post', null, i + 4);
    const title = `Kinh nghiệm chọn & giữ hoa quả tươi lâu #${i} (${weekInfo.weekKey})`;
    items.push({
      item_order: order++,
      item_type: 'care_guide',
      title,
      slug: slugify(`${title}-${i}`),
      category_id: null,
      post_category_id: defaultPostCatId,
      proposed_price: 0,
      price_mode: 'contact',
      specs_verified: 1,
      verified_notes: pic.warning,
      primary_keyword: `kinh nghiệm giữ hoa tươi lâu ${i}`,
      secondary_keywords: 'cách bảo quản hoa tươi, chọn trái cây tươi ngon',
      seo_title: `${title} – T Flora`,
      seo_desc: 'Hướng dẫn thực tế giúp hoa tươi bền màu và bảo quản giỏ trái cây đúng cách.',
      image_url: pic.url,
      gallery_json: pic.url ? JSON.stringify([pic.url]) : '[]',
      scheduled_at: `${addDaysToDate(weekInfo.startDate, i - 1)} 14:00`,
      payload: {
        excerpt: 'Mẹo nhỏ dễ áp dụng tại nhà giúp hoa tươi giữ dáng lâu hơn và trái cây luôn giòn ngọt.',
        tags: cleanTags(['kinh nghiệm chọn hoa', 'chăm sóc hoa', 'bảo quản trái cây']),
        image_alt: title,
        content: `## 3 bước chăm sóc hoa tươi đúng cách\n\n1. Cắt vát gốc 45 độ trước khi cắm.\n2. Thay nước sạch mỗi ngày.\n3. Tránh ánh nắng trực tiếp và gió điều hòa thổi thẳng.\n\n### Tham khảo mẫu phù hợp\n\n- Khám phá thêm tại [Sản phẩm T Flora](/san-pham)`,
      },
    });
  }
  const pillars = ['sales', 'story', 'care_tip', 'engagement', 'sales', 'care_tip', 'engagement'];
  for (let i = 1; i <= 7; i++) {
    const pic = selectOwnerMedia(mediaPool, 'fanpage', null, i - 1);
    const pillar = pillars[i - 1];
    const title = `Bài Fanpage #${i} (${pillar}) – ${weekInfo.weekKey}`;
    items.push({
      item_order: order++,
      item_type: 'fanpage',
      title,
      slug: '',
      category_id: null,
      post_category_id: null,
      proposed_price: 0,
      price_mode: 'contact',
      specs_verified: 1,
      verified_notes: pic.warning,
      primary_keyword: '',
      secondary_keywords: '',
      seo_title: '',
      seo_desc: '',
      image_url: pic.url,
      gallery_json: cleanImgArr(pic.url ? [pic.url] : []),
      scheduled_at: `${addDaysToDate(weekInfo.startDate, i - 1)} 19:30`,
      payload: {
        pillar,
        caption: `🌸 Bản nháp bài đăng Fanpage ngày ${addDaysToDate(weekInfo.startDate, i - 1)} (${pillar}).\n\nT Flora luôn chọn kỹ từng nhành hoa & trái cây tươi mới mỗi ngày, chụp ảnh thành phẩm gửi khách duyệt trước khi giao.`,
        hashtags: '#TFlora #HoaTuoi #GioQuaTraiCay',
        cta: 'Nhắn tin hoặc xem mẫu tại tflora.xuanthang.io.vn/san-pham',
        link_path: '/san-pham',
      },
    });
  }
  return items;
}
