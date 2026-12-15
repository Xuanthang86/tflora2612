import type { D1Database, Row } from '../types';
import { cleanImgArr, cleanTags, isImgUrl, n, normImg, s, slugify, vnParts } from '../utils';

export const ITEM_TYPES = ['product', 'post', 'care_guide', 'fanpage'] as const;
export type MarketingItemType = (typeof ITEM_TYPES)[number];

export const MARKETING_STATUSES = ['draft', 'pending_review', 'approved', 'scheduled', 'published', 'failed'] as const;
export type MarketingStatus = (typeof MARKETING_STATUSES)[number];

export const PROVENANCE_TYPES = ['store_provided', 'catalog_existing', 'ai_suggested', 'owner_confirmed'] as const;
export type ProvenanceType = (typeof PROVENANCE_TYPES)[number];

export const FANPAGE_PILLARS = [
  'sales',
  'product_showcase',
  'brand_story',
  'care_tip',
  'guide',
  'engagement',
  'trust',
] as const;

export const WEEKLY_QUOTA: Record<MarketingItemType, number> = {
  product: 5,
  post: 5,
  care_guide: 5,
  fanpage: 7,
};

export interface SpecVerification {
  flower_or_fruit: boolean;
  size_color: boolean;
  stock: boolean;
  confirmed_by?: string;
  confirmed_at?: string;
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

export function normalizeProvenance(raw: unknown): ProvenanceType {
  const val = s(raw, 40) as ProvenanceType;
  return (PROVENANCE_TYPES as readonly string[]).includes(val) ? val : 'ai_suggested';
}

export function parseSpecVerification(raw: unknown, fallbackAllVerified = false): SpecVerification {
  const obj = parseJsonObj(raw);
  const f = obj.flower_or_fruit !== undefined ? !!obj.flower_or_fruit : fallbackAllVerified;
  const sc = obj.size_color !== undefined ? !!obj.size_color : fallbackAllVerified;
  const st = obj.stock !== undefined ? !!obj.stock : fallbackAllVerified;
  return {
    flower_or_fruit: f,
    size_color: sc,
    stock: st,
    ...(obj.confirmed_by ? { confirmed_by: s(obj.confirmed_by, 120) } : {}),
    ...(obj.confirmed_at ? { confirmed_at: s(obj.confirmed_at, 40) } : {}),
  };
}

export function areRequiredSpecGroupsVerified(item: Row): boolean {
  if (item.item_type !== 'product') return true;
  if (!Number(item.specs_verified || 0)) return false;
  const hasExplicitJson =
    typeof item.spec_verification_json === 'string' &&
    item.spec_verification_json.trim() !== '' &&
    item.spec_verification_json.trim() !== '{}';
  const sv = parseSpecVerification(item.spec_verification_json, !hasExplicitJson && Number(item.specs_verified || 0) === 1);
  if (!sv.flower_or_fruit || !sv.size_color || !sv.stock) return false;

  const payload = parseJsonObj(item.payload_json);
  const hasFlowerOrFruit = !!(s(payload.flower_type) || s(payload.fruit_types) || s(payload.basket_items));
  const hasSizeOrColor = !!(s(payload.size) || s(payload.color));
  return hasFlowerOrFruit && hasSizeOrColor;
}

export interface PublishReadinessResult {
  publishable: boolean;
  blockers: string[];
  warnings: string[];
  details: {
    plan_approved: boolean;
    revision_matches: boolean;
    price_ready: boolean;
    specs_ready: boolean;
    image_ready: boolean;
    content_ready: boolean;
  };
}

export function evaluatePublishReadiness(item: Row, plan?: Row | null): PublishReadinessResult {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const payload = parseJsonObj(item.payload_json);
  const gallery = parseJsonArr(item.gallery_json);
  const mainImg = normImg(item.image_url) || gallery[0] || '';

  const planApproved = plan === undefined ? true : !!(plan && Number(plan.approved_version || 0) > 0);
  if (plan !== undefined && !planApproved) {
    blockers.push('Kế hoạch Marketing chưa được quản trị viên duyệt.');
  }

  const revisionMatches =
    Number(item.approved_revision || 0) > 0 && Number(item.approved_revision || 0) === Number(item.revision_no || 1);
  if (!revisionMatches) {
    blockers.push(
      Number(item.approved_revision || 0) > 0
        ? 'Nội dung mục này vừa chỉnh sửa và chưa được duyệt lại.'
        : 'Mục này chưa được quản trị viên duyệt.'
    );
  }

  let imageReady = !!mainImg && isImgUrl(mainImg);
  if (!mainImg) {
    blockers.push('Chưa có hình ảnh hợp lệ (cần chọn ảnh từ Thư viện T Flora hoặc đường dẫn HTTPS).');
    imageReady = false;
  } else if (!isImgUrl(mainImg)) {
    blockers.push('Đường dẫn hình ảnh không hợp lệ.');
    imageReady = false;
  } else if (
    item.item_type === 'fanpage' &&
    (mainImg.startsWith('data:image/') || gallery.some((u) => String(u).startsWith('data:image/')))
  ) {
    blockers.push('Fanpage yêu cầu URL ảnh công khai (HTTPS / ImageKit), không hỗ trợ ảnh inline base64.');
    imageReady = false;
  }

  let priceReady = true;
  let specsReady = true;
  let contentReady = true;

  if (item.item_type === 'product') {
    const hasDesc = !!(s(payload.short_desc) || s(payload.description));
    if (!s(item.title) || !s(item.slug || slugify(item.title)) || !hasDesc) {
      contentReady = false;
      blockers.push('Sản phẩm cần có tên, slug và mô tả.');
    }
    if (item.price_mode === 'fixed') {
      if (!Number(item.price_approved || 0) || n(item.proposed_price) <= 0) {
        priceReady = false;
        blockers.push('Giá bán cố định chưa được chủ cửa hàng xác nhận hoặc giá không hợp lệ.');
      }
    }
    if (!areRequiredSpecGroupsVerified(item)) {
      specsReady = false;
      const sv = parseSpecVerification(item.spec_verification_json, false);
      const missingGroups: string[] = [];
      if (!sv.flower_or_fruit || !(s(payload.flower_type) || s(payload.fruit_types) || s(payload.basket_items))) {
        missingGroups.push('loại hoa / trái cây & thành phần');
      }
      if (!sv.size_color || !(s(payload.size) || s(payload.color))) {
        missingGroups.push('kích thước / màu sắc');
      }
      if (!sv.stock) {
        missingGroups.push('trạng thái kho');
      }
      blockers.push(
        missingGroups.length
          ? `Thông số sản phẩm chưa được xác minh đầy đủ (${missingGroups.join(', ')}).`
          : 'Sản phẩm chưa được chủ cửa hàng xác minh thông số (specs_verified).'
      );
    }
    if (!item.category_id) {
      warnings.push('Chưa chỉ định danh mục sản phẩm cụ thể (hệ thống sẽ gán danh mục hiển thị mặc định).');
    }
  } else if (item.item_type === 'post' || item.item_type === 'care_guide') {
    const contentTxt = s(payload.content || payload.content_markdown, 50000);
    if (!s(item.title) || !s(item.slug || slugify(item.title))) {
      contentReady = false;
      blockers.push('Bài viết cần có tiêu đề và slug.');
    } else if (contentTxt.length < 80) {
      contentReady = false;
      blockers.push('Nội dung bài viết quá ngắn (cần tối thiểu 80 ký tự và cấu trúc Markdown H2/H3).');
    } else if (!/^#{2,3}\s+/m.test(contentTxt)) {
      contentReady = false;
      blockers.push('Bài viết chuẩn SEO cần có ít nhất một tiêu đề H2 (##) hoặc H3 (###).');
    }
    if (!s(item.primary_keyword)) {
      warnings.push('Nên bổ sung từ khóa chính SEO cho bài viết.');
    }
  } else if (item.item_type === 'fanpage') {
    const caption = s(payload.caption, 4000);
    if (!caption) {
      contentReady = false;
      blockers.push('Bài đăng Fanpage chưa có nội dung Caption.');
    }
    if (payload.is_ad || payload.boost) {
      contentReady = false;
      blockers.push('Không được bật quảng cáo trả phí (Ads/Boost) cho bài Fanpage Organic.');
    }
  }

  return {
    publishable: blockers.length === 0,
    blockers,
    warnings,
    details: {
      plan_approved: planApproved,
      revision_matches: revisionMatches,
      price_ready: priceReady,
      specs_ready: specsReady,
      image_ready: imageReady,
      content_ready: contentReady,
    },
  };
}

export function hydrateMarketingItem(row: Row, plan?: Row | null): Row {
  const specsVerified = Number(row.specs_verified || 0) === 1;
  const hasExplicitJson =
    typeof row.spec_verification_json === 'string' &&
    row.spec_verification_json.trim() !== '' &&
    row.spec_verification_json.trim() !== '{}';
  const specVerification = parseSpecVerification(row.spec_verification_json, !hasExplicitJson && specsVerified);
  const readiness = evaluatePublishReadiness(row, plan);
  return {
    ...row,
    provenance: normalizeProvenance(row.provenance),
    spec_verification: specVerification,
    payload: parseJsonObj(row.payload_json),
    gallery: parseJsonArr(row.gallery_json),
    needs_reapproval: Number(row.revision_no || 1) > Number(row.approved_revision || 0),
    readiness,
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

export function buildManual22Skeleton(weekInfo: { weekKey: string; startDate: string }, defaultCatId: number | null, defaultPostCatId: number | null, mediaPool: Row[]): Row[] {
  const pickImg = (usage: string, idx: number): string => {
    const matched = mediaPool.filter((m) => m.usage_type === usage || usage === 'general');
    const source = matched.length ? matched : mediaPool;
    if (!source.length) return '';
    return String(source[idx % source.length]?.url || '');
  };
  const items: Row[] = [];
  let order = 1;
  for (let i = 1; i <= 5; i++) {
    const img = pickImg('product', i - 1);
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
      provenance: 'ai_suggested',
      spec_verification_json: JSON.stringify({ flower_or_fruit: false, size_color: false, stock: false }),
      verified_notes: 'Giá mặc định Liên hệ; thông số chỉ là khung tham khảo — chủ cửa hàng cần kiểm tra và xác nhận từng nhóm trước khi duyệt & xuất bản.',
      primary_keyword: 'hoa tươi t flora',
      secondary_keywords: 'đặt hoa tươi, quà tặng tinh tế',
      seo_title: `${title} – T Flora`,
      seo_desc: 'Thiết kế hoa tươi và giỏ quà trái cây chọn kỹ từng nhành, giao đúng hẹn tại T Flora.',
      image_url: img,
      gallery_json: img ? JSON.stringify([img]) : '[]',
      scheduled_at: `${addDaysToDate(weekInfo.startDate, i - 1)} 09:00`,
      payload: {
        code_hint: `MK${weekInfo.weekKey.replace(/\D/g, '').slice(-4)}${i}`,
        short_desc: 'Mẫu thiết kế mới theo mùa tại T Flora, giữ hoa tươi lâu và chụp ảnh thực tế trước khi giao.',
        description: 'Thiết kế cân đối, màu sắc trang nhã, tặng kèm thiệp viết tay theo yêu cầu.',
        flower_type: '',
        color: '',
        size: '',
        basket_items: '',
        fruit_types: '',
        occasion: 'Sinh nhật, chúc mừng, tri ân',
        price_range: 'Theo ngân sách khách hàng',
        stock_status: 'in_stock',
        reference_notes: 'Cần chủ shop bổ sung và xác nhận loại hoa/trái cây, kích thước, màu sắc và tình trạng kho.',
      },
    });
  }
  for (let i = 1; i <= 5; i++) {
    const img = pickImg('post', i - 1);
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
      provenance: 'store_provided',
      spec_verification_json: '{}',
      verified_notes: '',
      primary_keyword: 'quà tặng hoa tươi t flora',
      secondary_keywords: 'giỏ trái cây nhập khẩu, đặt hoa theo yêu cầu',
      seo_title: `${title} – T Flora`,
      seo_desc: 'Gợi ý chọn mẫu hoa tươi và giỏ quà trái cây phù hợp từng dịp tặng tại T Flora.',
      image_url: img,
      gallery_json: img ? JSON.stringify([img]) : '[]',
      scheduled_at: `${addDaysToDate(weekInfo.startDate, i - 1)} 10:30`,
      payload: {
        excerpt: 'Gợi ý chọn mẫu hoa tươi và giỏ quà trái cây tinh tế tại T Flora.',
        tags: cleanTags(['t flora', 'hoa tươi', 'quà tặng']),
        image_alt: title,
        content: `## Vì sao nên chọn hoa tươi và giỏ quà chỉn chu\n\nNội dung bản nháp tuần ${weekInfo.weekKey}. Hãy biên tập lại chi tiết sản phẩm thực tế của T Flora.\n\n### Gợi ý xem thêm\n\n- Xem tất cả mẫu mới tại [Danh mục sản phẩm T Flora](/san-pham)\n- Đặt tư vấn theo ngân sách tại [Tư vấn thiết kế](/tu-van)`,
      },
    });
  }
  for (let i = 1; i <= 5; i++) {
    const img = pickImg('post', i + 4);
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
      provenance: 'store_provided',
      spec_verification_json: '{}',
      verified_notes: '',
      primary_keyword: 'kinh nghiệm giữ hoa tươi lâu',
      secondary_keywords: 'cách bảo quản hoa tươi, chọn trái cây tươi ngon',
      seo_title: `${title} – T Flora`,
      seo_desc: 'Hướng dẫn thực tế giúp hoa tươi bền màu và bảo quản giỏ trái cây đúng cách.',
      image_url: img,
      gallery_json: img ? JSON.stringify([img]) : '[]',
      scheduled_at: `${addDaysToDate(weekInfo.startDate, i - 1)} 14:00`,
      payload: {
        excerpt: 'Mẹo nhỏ dễ áp dụng tại nhà giúp hoa tươi giữ dáng lâu hơn và trái cây luôn giòn ngọt.',
        tags: cleanTags(['kinh nghiệm chọn hoa', 'chăm sóc hoa', 'bảo quản trái cây']),
        image_alt: title,
        content: `## 3 bước chăm sóc hoa tươi đúng cách\n\n- Cắt vát gốc 45 độ trước khi cắm.\n- Thay nước sạch mỗi ngày.\n- Tránh ánh nắng trực tiếp và gió điều hòa thổi thẳng.\n\n### Tham khảo mẫu phù hợp\n\n- Khám phá thêm tại [Sản phẩm T Flora](/san-pham)\n- Đặt tư vấn giữ hoa tươi tại [Tư vấn T Flora](/tu-van)`,
      },
    });
  }
  const pillars = [...FANPAGE_PILLARS];
  for (let i = 1; i <= 7; i++) {
    const img = pickImg('fanpage', i - 1);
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
      provenance: 'store_provided',
      spec_verification_json: '{}',
      verified_notes: '',
      primary_keyword: '',
      secondary_keywords: '',
      seo_title: '',
      seo_desc: '',
      image_url: img,
      gallery_json: cleanImgArr(img ? [img] : []),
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
