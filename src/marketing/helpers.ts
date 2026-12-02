import type { D1Database, Row } from '../types';
import { cleanImgArr, cleanTags, isImgUrl, n, normImg, s, slugify, vnParts } from '../utils';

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
      proposed_price: 650000,
      price_mode: 'fixed',
      specs_verified: 0,
      verified_notes: 'Chưa xác nhận thông số thật từ cửa hàng — vui lòng kiểm tra trước khi duyệt.',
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
        flower_type: 'Đề xuất tham khảo (cần cửa hàng xác nhận)',
        color: 'Tông pastel trang nhã',
        size: 'Cỡ tiêu chuẩn (cần xác nhận kích thước)',
        occasion: 'Sinh nhật, chúc mừng, tri ân',
        reference_notes: 'Thông số và giá chỉ là gợi ý nháp, cần chủ shop xác nhận.',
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
        content: `## 3 bước chăm sóc hoa tươi đúng cách\n\n1. Cắt vát gốc 45 độ trước khi cắm.\n2. Thay nước sạch mỗi ngày.\n3. Tránh ánh nắng trực tiếp và gió điều hòa thổi thẳng.\n\n### Tham khảo mẫu phù hợp\n\n- Khám phá thêm tại [Sản phẩm T Flora](/san-pham)`,
      },
    });
  }
  const pillars = ['sales', 'story', 'care_tip', 'engagement', 'sales', 'care_tip', 'engagement'];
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
