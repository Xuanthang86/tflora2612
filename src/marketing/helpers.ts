import type { D1Database, Row } from '../types';
import { cleanImgArr, cleanTags, isImgUrl, n, norm, normImg, s, slugify, vnParts } from '../utils';

export const ITEM_TYPES = ['product', 'post', 'care_guide', 'fanpage'] as const;
export type MarketingItemType = (typeof ITEM_TYPES)[number];
export type MarketingPlanScope = 'all' | MarketingItemType;
export const MARKETING_PLAN_SCOPES: readonly MarketingPlanScope[] = ['all', 'product', 'post', 'care_guide', 'fanpage'];

export function normalizeMarketingScope(raw?: unknown): MarketingPlanScope {
  const val = s(raw, 30).toLowerCase() as MarketingPlanScope;
  return (MARKETING_PLAN_SCOPES as readonly string[]).includes(val) ? val : 'all';
}

export function cleanSchedTimestamp(raw: unknown, fallbackDate: string, fallbackTime = '09:00'): string {
  const txt = s(raw, 30).replace('T', ' ').trim();
  const m = /^(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?/.exec(txt);
  if (m) return `${m[1]} ${m[2] || fallbackTime}`;
  return `${fallbackDate.slice(0, 10)} ${fallbackTime}`;
}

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
const EXCLUDED_MARKETING_MEDIA_TEXT = /\b(banner|cover|logo|partner|doi tac|thuong hieu|brand|header|footer)\b/i;

/** Only real shop/product imagery may be selected for marketing content. */
export function isMarketingMediaEligible(media: Row): boolean {
  if (!media || !media.url || Number(media.is_owner_photo ?? 1) !== 1) return false;
  const normalizedUrl = normImg(media.url);
  if (!normalizedUrl || !isImgUrl(normalizedUrl)) return false;
  const role = s(media.usage_type, 40).toLowerCase();
  if (EXCLUDED_MARKETING_MEDIA_ROLES.has(role)) return false;
  const descriptive = [media.filename, media.alt, media.caption, media.tags, media.keywords]
    .map((v) => norm(String(v || '')))
    .join(' ');
  return !EXCLUDED_MARKETING_MEDIA_TEXT.test(descriptive);
}

/**
 * Loads eligible shop media from media library first, and falls back to active sheet
 * products, visible catalog products, categories, and posts — strictly excluding
 * any banner or partner logo URLs.
 */
export async function loadMarketingMediaPool(db: D1Database): Promise<Row[]> {
  const [mediaRes, banRes, parRes, sheetRes, prodRes, catRes, postRes] = await Promise.all([
    db
      .prepare(
        'SELECT id,url,filename,alt,caption,category_id,tags,keywords,usage_type,is_owner_photo FROM media ORDER BY COALESCE(is_owner_photo,1) DESC, id DESC LIMIT 120'
      )
      .all<Row>(),
    db.prepare('SELECT image FROM banners').all<Row>(),
    db.prepare('SELECT logo FROM partners').all<Row>(),
    db
      .prepare("SELECT source_tab,product_json FROM marketing_sheet_products WHERE status='active' ORDER BY source_tab,source_row LIMIT 100")
      .all<Row>(),
    db
      .prepare(
        "SELECT name,image,category_id FROM products WHERE COALESCE(TRIM(deleted_at),'')='' AND visible=1 AND COALESCE(TRIM(image),'')!='' ORDER BY featured DESC, id DESC LIMIT 60"
      )
      .all<Row>(),
    db
      .prepare("SELECT id,name,image FROM categories WHERE visible=1 AND COALESCE(TRIM(image),'')!='' ORDER BY sort,id")
      .all<Row>(),
    db
      .prepare(
        "SELECT title,image FROM posts WHERE COALESCE(TRIM(deleted_at),'')='' AND COALESCE(TRIM(image),'')!='' ORDER BY id DESC LIMIT 40"
      )
      .all<Row>(),
  ]);

  const blocked = new Set<string>();
  const blockUrl = (raw: unknown) => {
    const t = String(raw || '').trim();
    const u = normImg(raw);
    if (t) blocked.add(t);
    if (u) blocked.add(u);
  };
  for (const r of banRes.results) blockUrl(r.image);
  for (const r of parRes.results) blockUrl(r.logo);

  const catIdByName = new Map<string, number>();
  for (const c of catRes.results) {
    if (c.name && c.id) catIdByName.set(norm(String(c.name)), Number(c.id));
  }

  const out: Row[] = [];
  const seen = new Set<string>();
  const pushItem = (candidate: Row) => {
    const rawStr = String(candidate.url || '').trim();
    const u = normImg(rawStr);
    if (!u || !isImgUrl(u) || blocked.has(u) || (rawStr && blocked.has(rawStr)) || seen.has(u)) return;
    const item: Row = { ...candidate, url: u, is_owner_photo: Number(candidate.is_owner_photo ?? 1) };
    if (!isMarketingMediaEligible(item)) return;
    seen.add(u);
    out.push(item);
  };

  for (const m of mediaRes.results) pushItem(m);

  for (const r of sheetRes.results) {
    try {
      const sh = JSON.parse(String(r.product_json || '{}')) as Row;
      const cid = catIdByName.get(norm(String(r.source_tab || ''))) || null;
      const imgs = [sh.image_url, ...(Array.isArray(sh.gallery_urls) ? sh.gallery_urls : [])].filter(Boolean);
      for (const u of imgs) {
        pushItem({
          url: u,
          filename: sh.name || '',
          alt: sh.name || '',
          caption: '',
          category_id: cid,
          tags: sh.tags || '',
          keywords: sh.tags || '',
          usage_type: 'product',
          is_owner_photo: 1,
        });
      }
    } catch {}
  }

  for (const p of prodRes.results) {
    pushItem({
      url: p.image,
      filename: p.name || '',
      alt: p.name || '',
      caption: '',
      category_id: p.category_id || null,
      tags: '',
      keywords: '',
      usage_type: 'product',
      is_owner_photo: 1,
    });
  }

  for (const c of catRes.results) {
    pushItem({
      url: c.image,
      filename: c.name || '',
      alt: c.name || '',
      caption: '',
      category_id: c.id || null,
      tags: '',
      keywords: '',
      usage_type: 'general',
      is_owner_photo: 1,
    });
  }

  for (const p of postRes.results) {
    pushItem({
      url: p.image,
      filename: p.title || '',
      alt: p.title || '',
      caption: '',
      category_id: null,
      tags: '',
      keywords: '',
      usage_type: 'post',
      is_owner_photo: 1,
    });
  }

  return out;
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
    url: String(ownerPhotos[offset % ownerPhotos.length].url),
    warning: 'Chưa có ảnh thật khớp danh mục/nhóm nội dung; tạm gắn ảnh thật từ thư viện shop để chủ shop kiểm tra lại.',
  };
}

export function isIncompleteMarketingTitle(rawTitle: unknown): boolean {
  const t = s(rawTitle, 200).trim();
  if (!t || t.length < 6) return true;
  if (/^(mẫu sản phẩm|sản phẩm mẫu|bài viết mẫu|bài mẫu|bài fanpage|mục marketing|nháp|draft|test)\b/i.test(t)) return true;
  if (/^gợi ý quà tặng & hoa tươi t flora\b/i.test(t) && /#\d+/.test(t)) return true;
  if (/^#\d+\b/.test(t) || /\s+#\d+$/.test(t)) return true;
  return false;
}

export function isProductReadyToPublish(item: Row): { ok: boolean; error?: string } {
  if (isIncompleteMarketingTitle(item.title)) {
    return { ok: false, error: 'Tên nội dung chưa hoàn thiện (không được để tên mẫu hoặc gắn #số thứ tự). Hãy cập nhật tên hoàn chỉnh trước khi duyệt.' };
  }
  if (item.item_type !== 'product') return { ok: true };
  if (Number(item.specs_verified || 0) !== 1) {
    return { ok: false, error: 'Sản phẩm chưa có thông số đã xác minh từ nguồn dữ liệu được chủ shop duyệt.' };
  }
  const payload = parseJsonObj(item.payload_json);
  const sourceTab = String(payload.source_tab || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const fromSheet = payload.source_sheet_approved === true;
  const isApprovedOrchidContact = fromSheet && sourceTab === 'hoa lan';
  const originalPrice = n(item.proposed_price);
  const salePrice = n(payload.source_sale_price);
  const humanApprovedCurrent = Number(item.approved_revision || 0) > 0 && Number(item.approved_revision || 0) === Number(item.revision_no || 1) && Number(item.price_approved || 0) === 1;

  if (fromSheet) {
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
  } else {
    if (item.price_mode === 'fixed') {
      if (Number(item.price_approved || 0) !== 1 || originalPrice <= 0) {
        return { ok: false, error: 'Sản phẩm giá cụ thể cần giá > 0 và được chủ shop xác nhận duyệt giá.' };
      }
    } else if (!humanApprovedCurrent) {
      return { ok: false, error: 'Sản phẩm giá Liên hệ thủ công cần được quản trị viên xác nhận duyệt trực tiếp.' };
    }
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
    image_url: normImg(row.image_url),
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
  catsInput: Row[] | number | null,
  pcatsInput: Row[] | number | null,
  mediaPool: Row[],
  sheetProducts: Row[] = [],
  opts: {
    scope?: MarketingPlanScope;
    productScheduledAt?: string;
    startOrder?: number;
    existingTitles?: Set<string>;
    existingSlugs?: Set<string>;
  } = {}
): Row[] {
  const scope = normalizeMarketingScope(opts.scope);
  const includeType = (t: MarketingItemType) => scope === 'all' || scope === t;
  const prodSched = cleanSchedTimestamp(opts.productScheduledAt, weekInfo.startDate, '09:00');
  const cats: Row[] = Array.isArray(catsInput)
    ? catsInput
    : catsInput
      ? [{ id: catsInput, name: 'Hoa tươi', slug: 'hoa-tuoi' }]
      : [];
  const pcats: Row[] = Array.isArray(pcatsInput)
    ? pcatsInput
    : pcatsInput
      ? [{ id: pcatsInput, name: 'Bài viết mới', slug: 'bai-viet-moi' }]
      : [];

  const defaultCatId = cats[0]?.id ? Number(cats[0].id) : null;
  const postCatNew =
    pcats.find((c) => String(c.slug || '') === 'bai-viet-moi')?.id ||
    pcats[0]?.id ||
    null;
  const postCatCare =
    pcats.find((c) => /kinh-nghiem|cach-chon/.test(String(c.slug || '')))?.id ||
    pcats[0]?.id ||
    null;

  const validSheetProducts = (Array.isArray(sheetProducts) ? sheetProducts : []).filter((p) => {
    const hasDesc = !!(s(p.short_desc, 500) || s(p.description, 8000));
    const hasSpecs = ['flower_type', 'color', 'size', 'basket_items', 'fruit_types', 'occasion'].some((k) => !!s(p[k], 300));
    const origPrice = Number(p.price || 0);
    const salePrice = Number(p.sale_price || 0);
    const isOrchid = norm(String(p.source_tab || '')) === norm('Hoa Lan');
    const validPrice = isOrchid
      ? origPrice === 0 && salePrice === 0 && !s(p.price_text, 120) && !s(p.sale_price_text, 120)
      : Number.isSafeInteger(origPrice) && origPrice > 0 && p.price_valid !== false && (!salePrice || salePrice < origPrice);
    const matchedCat = cats.find((c) => norm(String(c.name || '')) === norm(String(p.source_tab || '')));
    return !!p.name && validPrice && !!normImg(p.image_url) && hasDesc && hasSpecs && !!matchedCat;
  });

  const usedSlugs = new Set<string>(opts.existingSlugs ? [...opts.existingSlugs] : []);
  const uniqSlug = (raw: string, fallback: string) => {
    const base = slugify(raw) || slugify(fallback) || 't-flora';
    if (!usedSlugs.has(base)) {
      usedSlugs.add(base);
      return base;
    }
    for (let k = 2; k < 40; k++) {
      const cand = `${base.slice(0, 88)}-${k}`;
      if (!usedSlugs.has(cand)) {
        usedSlugs.add(cand);
        return cand;
      }
    }
    const cand = `${base.slice(0, 72)}-${weekInfo.weekKey.toLowerCase()}-${usedSlugs.size + 1}`;
    usedSlugs.add(cand);
    return cand;
  };
  const usedTitles = new Set<string>(opts.existingTitles ? [...opts.existingTitles].map((t) => norm(t)) : []);
  const uniqTitle = (raw: string) => {
    const clean = s(raw, 200);
    if (!usedTitles.has(norm(clean))) {
      usedTitles.add(norm(clean));
      return clean;
    }
    for (let k = 2; k < 20; k++) {
      const cand = `${clean.slice(0, 185)} (${k})`;
      if (!usedTitles.has(norm(cand))) {
        usedTitles.add(norm(cand));
        return cand;
      }
    }
    return clean;
  };

  const items: Row[] = [];
  let order = Math.max(1, Number(opts.startOrder || 1));
  const wkTag = weekInfo.weekKey.replace(/\D/g, '').slice(-4) || '26';

  const fallbackProducts = [
    {
      title: 'Bó hoa hồng Juliet nắng sớm',
      keyword: 'bó hoa hồng juliet sinh nhật',
      sec: 'hoa tặng sinh nhật, bó hoa tươi cao cấp, hoa tặng người thương',
      short_desc: 'Bó hoa hồng Juliet phối lá bạc dịu mắt, bó giấy lụa Hàn Quốc trang nhã và thiệp viết tay kèm theo.',
      description: 'Thiết kế tươi mới mỗi sáng với hoa hồng Juliet nở đều cánh kép, phối cùng hoa phụ theo mùa và lá khuynh diệp thơm nhẹ. T Flora luôn chụp ảnh thành phẩm thật gửi quý khách duyệt trước khi giao tận tay người nhận.',
      flower_type: 'Hồng Juliet, cúc tana, lá bạc',
      color: 'Cam đào – pastel',
      size: 'Cao 50cm · Ngang 38cm',
      basket_items: 'Giấy gói lụa Hàn Quốc, ruy băng satin, thiệp chúc mừng',
      fruit_types: '',
      occasion: 'Sinh nhật, kỷ niệm, chúc mừng',
    },
    {
      title: 'Kệ hoa chúc mừng Khai Hồng Phát',
      keyword: 'kệ hoa khai trương sang trọng',
      sec: 'hoa chúc mừng khai trương, lẵng hoa sự kiện, điện hoa hỏa tốc',
      short_desc: 'Kệ hoa hai tầng rực rỡ sắc đỏ hồng và vàng cát tường mang lời chúc khai trương hanh thông.',
      description: 'Kệ hoa chúc mừng kết hợp hồng đỏ Ohara, đồng tiền kép, hướng dương và lan vũ nữ rực rỡ. Kệ đứng chắc chắn, giữ độ tươi suốt sự kiện và hỗ trợ in băng rôn chúc mừng trang trọng miễn phí.',
      flower_type: 'Hồng Ohara, hướng dương, lan vũ nữ',
      color: 'Đỏ – vàng rực rỡ',
      size: 'Cao 165cm · Ngang 85cm',
      basket_items: 'Chân kệ gỗ/sắt vững chãi, băng rôn in theo nội dung riêng',
      fruit_types: '',
      occasion: 'Khai trương, tân gia, khánh thành',
    },
    {
      title: 'Giỏ trái cây nhập khẩu An Khang',
      keyword: 'giỏ trái cây nhập khẩu biếu tặng',
      sec: 'giỏ quà trái cây tươi, quà thăm hỏi sức khỏe, giỏ quà đối tác',
      short_desc: 'Giỏ trái cây nhập khẩu chọn lọc gồm táo Envy, nho mẫu đơn, lê Hàn Quốc kết hợp hoa tươi điểm xuyết.',
      description: 'Mỗi trái cây trong giỏ quà An Khang đều được tuyển chọn độ chín giòn ngọt đồng đều trong ngày, sắp xếp trên giỏ mây thủ công kèm nơ lụa sang trọng và hoa tươi tạo điểm nhấn tinh tế.',
      flower_type: 'Hoa phụ điểm xuyết theo mùa',
      color: 'Xanh ngọc – đỏ burgundy',
      size: 'Cao 48cm · Ngang 36cm',
      basket_items: 'Giỏ mây đan, ruy băng lụa, thiệp viết tay',
      fruit_types: 'Nho mẫu đơn, táo Envy, lê Hàn Quốc, cam vàng Úc',
      occasion: 'Biếu tặng đối tác, thăm hỏi sức khỏe, chúc mừng',
    },
    {
      title: 'Bình hoa mẫu đơn và cát tường thanh nhã',
      keyword: 'bình hoa tươi để bàn sang trọng',
      sec: 'hoa để bàn tiếp khách, bình hoa tặng mẹ, hoa tươi cao cấp',
      short_desc: 'Bình hoa để bàn cắm theo dáng tự nhiên với mẫu đơn mềm mại, cát tường xanh và lá Olive dịu mắt.',
      description: 'Lựa chọn tinh tế cho không gian phòng khách hoặc bàn làm việc, mang lại cảm giác thư thái và sang trọng. Hoa được cắm sẵn trong bình gốm men mờ giúp giữ ẩm lâu và trưng bày tiện lợi ngay khi nhận.',
      flower_type: 'Mẫu đơn, cát tường, cẩm tú cầu',
      color: 'Trắng kem – hồng phấn',
      size: 'Cao 42cm · Ngang 36cm',
      basket_items: 'Bình gốm men mờ, dưỡng chất giữ hoa tươi, thiệp nhỏ',
      fruit_types: '',
      occasion: 'Tặng mẹ, tân gia, tri ân khách hàng',
    },
    {
      title: 'Lẵng hoa hướng dương Rạng Rỡ Ngày Mới',
      keyword: 'lẵng hoa hướng dương chúc mừng',
      sec: 'hoa tốt nghiệp, lẵng hoa để bàn, hoa tặng đồng nghiệp',
      short_desc: 'Lẵng hoa để bàn tông vàng ấm áp từ hoa hướng dương, hồng vàng và hoa baby trắng trẻ trung.',
      description: 'Thông điệp tích cực và năng lượng bền bỉ qua sắc vàng tươi của hướng dương tuyển chọn cánh dày. Xốp cắm cấp ẩm đều giúp hoa giữ dáng đẹp nhiều ngày tại văn phòng hoặc gia đình.',
      flower_type: 'Hướng dương, hồng vàng, hoa baby',
      color: 'Vàng nắng – kem ấm',
      size: 'Cao 45cm · Ngang 38cm',
      basket_items: 'Lẵng cói/hộp cứng, nơ lụa, thiệp chúc mừng',
      fruit_types: '',
      occasion: 'Chúc mừng thăng chức, tốt nghiệp, sinh nhật',
    },
  ];

  if (includeType('product')) {
    for (let i = 0; i < 5; i++) {
      const sh = validSheetProducts[i] || null;
      const tpl = fallbackProducts[i];
      const matchedCat = sh
        ? cats.find((c) => norm(String(c.name || '')) === norm(String(sh.source_tab || ''))) || null
        : cats[i % Math.max(1, cats.length)] || null;
      const cid = matchedCat?.id ? Number(matchedCat.id) : defaultCatId;
      const pic = sh && normImg(sh.image_url)
        ? { url: normImg(sh.image_url), warning: '' }
        : selectOwnerMedia(mediaPool, 'product', cid, i);
      const title = uniqTitle(s(sh?.name || tpl.title, 200));
      const isOrchid = sh && norm(String(sh.source_tab || '')) === norm('Hoa Lan');
      const galArr = sh && Array.isArray(sh.gallery_urls) && sh.gallery_urls.length
        ? Array.from(new Set([pic.url, ...sh.gallery_urls.map((x: unknown) => normImg(x)).filter(Boolean)])).slice(0, 6)
        : (pic.url ? [pic.url] : []);

      items.push({
        item_order: order++,
        item_type: 'product',
        title,
        slug: uniqSlug(title, `sp-${wkTag}-${i + 1}`),
        category_id: cid,
        post_category_id: null,
        proposed_price: sh ? Number(sh.price || 0) : 0,
        price_mode: sh && !isOrchid ? 'fixed' : 'contact',
        specs_verified: sh ? 1 : 0,
        verified_notes: sh
          ? isOrchid
            ? `Dữ liệu lấy từ Google Sheets tab Hoa Lan, dòng ${sh.source_row}; áp dụng giá Liên hệ.`
            : `Dữ liệu & giá lấy từ Google Sheets tab ${sh.source_tab}, dòng ${sh.source_row}; đã xác thực tại nguồn.`
          : pic.warning || 'Cần kiểm tra lại giá bán và thông số thực tế của sản phẩm trước khi duyệt xuất bản.',
        primary_keyword: sh ? `${title.toLowerCase()} t flora` : tpl.keyword,
        secondary_keywords: sh ? `${s(sh.tags, 180) || 'hoa tươi T Flora, quà tặng tinh tế'}` : tpl.sec,
        seo_title: `${title} – T Flora`,
        seo_desc: s(sh?.short_desc || tpl.short_desc, 260),
        image_url: pic.url,
        gallery_json: cleanImgArr(galArr),
        scheduled_at: prodSched,
        payload: {
          code_hint: s(sh ? (sh.code || sh.source_key) : `TF${wkTag}${i + 1}`, 120),
          short_desc: s(sh ? sh.short_desc : tpl.short_desc, 500),
          description: s(sh ? sh.description : tpl.description, 8000),
          flower_type: s(sh ? sh.flower_type : tpl.flower_type, 250),
          color: s(sh ? sh.color : tpl.color, 120),
          size: s(sh ? sh.size : tpl.size, 120),
          basket_items: s(sh ? sh.basket_items : tpl.basket_items, 300),
          fruit_types: s(sh ? sh.fruit_types : tpl.fruit_types, 300),
          occasion: s(sh ? sh.occasion : tpl.occasion, 200),
          price_range: sh ? (sh.sale_price ? `${sh.price_text} (giá gốc) - ${sh.sale_price_text} (giá giảm)` : sh.price_text) : '',
          source_key: s(sh?.source_key, 150),
          source_tab: s(sh?.source_tab, 120),
          source_sheet_approved: !!sh,
          source_price: Number(sh?.price || 0),
          source_price_text: s(sh?.price_text, 120),
          source_sale_price: Number(sh?.sale_price || 0),
          source_sale_price_text: s(sh?.sale_price_text, 120),
          custom_note: s(sh?.custom_note, 300) || 'Hỗ trợ viết thiệp tay & chụp ảnh thực tế gửi duyệt trước khi giao.',
          stock_qty: sh ? Number(sh.stock_qty || 0) : 0,
          image_alt: title,
        },
      });
    }
  }

  const webArticles = [
    {
      title: 'Cách chọn hoa tươi chúc mừng khai trương hợp phong thủy và không gian',
      kw: 'chọn hoa chúc mừng khai trương',
      sec: 'kệ hoa khai trương đẹp, hoa chúc mừng doanh nghiệp, đặt hoa hỏa tốc',
      excerpt: 'Kinh nghiệm phối màu sắc, kích thước và lời chúc trên băng rôn giúp lẵng hoa khai trương thật nổi bật và ý nghĩa.',
      content: `## Tiêu chí chọn hoa chúc mừng khai trương ấn tượng\n\nMột kệ hoa hay lẵng hoa khai trương đẹp không chỉ tạo không khí phấn khởi cho ngày đầu mở hàng mà còn thể hiện sự trân trọng của người gửi dành cho đối tác, bạn bè.\n\n### 1. Chọn tông màu mang thông điệp phát đạt\n- **Đỏ – cam – vàng**: Tượng trưng cho nhiệt huyết, tài lộc và khởi đầu rực rỡ.\n- **Hồng pastel – kem sang trọng**: Phù hợp với các showroom làm đẹp, studio hoặc quán cà phê hiện đại.\n\n### 2. Chú ý tỷ lệ không gian trưng bày\n- Với mặt tiền rộng rãi, kệ hoa hai tầng đứng giúp tạo điểm nhấn ngay từ xa.\n- Với cửa hàng nhỏ hoặc bàn lễ tân, lẵng hoa để bàn gọn gàng sẽ tinh tế và tiện trưng bày lâu ngày hơn.\n\n### Đặt hoa đúng hẹn tại T Flora\n\n- Khám phá các mẫu hoa mới nhất tại [Sản phẩm T Flora](/san-pham)\n- Nhận gợi ý mẫu theo ngân sách riêng tại [Tư vấn thiết kế T Flora](/tu-van)`,
    },
    {
      title: 'Bí quyết chọn giỏ trái cây nhập khẩu biếu tặng trang trọng và thiết thực',
      kw: 'chọn giỏ trái cây nhập khẩu biếu tặng',
      sec: 'giỏ trái cây quà tặng, trái cây tươi chọn lọc, quà sức khỏe cao cấp',
      excerpt: 'Những lưu ý quan trọng về độ chín, sự hài hòa màu sắc và cách đóng gói giúp giỏ trái cây luôn sang trọng khi trao tay.',
      content: `## Vì sao giỏ trái cây nhập khẩu ngày càng được ưa chuộng\n\nGiỏ quà trái cây kết hợp hài hòa giữa giá trị sức khỏe thiết thực và vẻ ngoài chỉn chu, phù hợp từ dịp thăm hỏi gia đình đến biếu tặng đối tác.\n\n### 1. Phối hợp đa dạng hương vị và màu sắc\n- Kết hợp cân đối giữa vị ngọt giòn như táo Envy, nho mẫu đơn cùng sắc cam vàng rực rỡ của cam Úc, lê Hàn Quốc.\n- Ưu tiên các loại trái cây vỏ căng mịn, còn cuống xanh tươi và không dập xước.\n\n### 2. Điểm xuyết hoa tươi tạo nét mềm mại\n- Thêm vài nhành hoa hồng nhỏ, cúc tana hoặc lá bạc ở tay cầm giúp giỏ quà trở nên nổi bật và có dấu ấn riêng.\n\n### Xem thêm các mẫu giỏ quà\n\n- Chọn nhanh giỏ quà sẵn có tại [Giỏ quà & Hoa tươi T Flora](/san-pham)\n- Liên hệ kết giỏ theo ngân sách riêng tại [Đặt tư vấn T Flora](/tu-van)`,
    },
    {
      title: 'Gợi ý chọn bó hoa sinh nhật theo tính cách và độ tuổi người nhận',
      kw: 'gợi ý chọn bó hoa sinh nhật',
      sec: 'hoa sinh nhật đẹp, bó hoa tặng mẹ, hoa tặng người thương',
      excerpt: 'Mỗi gam màu hoa kể một câu chuyện khác nhau — cùng khám phá cách chọn bó hoa sinh nhật chạm đúng cảm xúc người nhận.',
      content: `## Chọn đúng bó hoa cho từng đối tượng trong ngày sinh nhật\n\nThay vì chọn theo cảm tính, việc cân nhắc độ tuổi và gu thẩm mỹ của người nhận giúp món quà hoa tươi trở nên đáng nhớ hơn rất nhiều.\n\n### 1. Tặng mẹ hoặc người lớn tuổi\n- Ưu tiên tông hồng phấn, tím nhạt hoặc vàng dịu với các loài hoa bền dáng như lan, mẫu đơn, cát tường hay hồng cổ.\n- Dáng bình hoặc lẵng có tay cầm tiện đặt trang trọng tại phòng khách.\n\n### 2. Tặng bạn bè, đồng nghiệp trẻ\n- Bó hoa hướng dương rạng rỡ hoặc hồng cam Juliet kết hợp giấy gói tối giản Hàn Quốc luôn mang lại thiện cảm tự nhiên.\n\n### Đặt hoa & viết thiệp tay tại T Flora\n\n- Xem bộ sưu tập sinh nhật tại [Sản phẩm T Flora](/san-pham)\n- Nhắn yêu cầu thiết kế riêng tại [Tư vấn mẫu hoa](/tu-van)`,
    },
    {
      title: 'Chụp ảnh duyệt mẫu trước khi giao – cam kết giữ trọn niềm tin khi đặt hoa online',
      kw: 'đặt hoa online chụp ảnh trước khi giao',
      sec: 'điện hoa uy tín, đặt hoa tươi online, giao hoa đúng giờ',
      excerpt: 'Quy trình chụp ảnh thành phẩm gửi khách kiểm tra giúp mỗi đơn hàng trực tuyến tại T Flora luôn đúng mẫu, đúng lời nhắn thiệp.',
      content: `## Sự an tâm đến từ quy trình minh bạch từng bước\n\nNhiều khách hàng băn khoăn liệu bó hoa thực tế khi giao có giống hình hay lời chúc thiệp có bị viết sai sót hay không. Đó là lý do bước duyệt ảnh thành phẩm luôn đóng vai trò then chốt.\n\n### 1. Kiểm tra dáng hoa và sắc độ thực tế\n- Ngay sau khi thợ hoa hoàn thiện cắm và thắt nơ, ảnh chụp cận cảnh dưới ánh sáng tự nhiên sẽ được gửi trực tiếp tới bạn.\n- Bạn có thể góp ý tinh chỉnh độ cao, giấy gói hoặc nội dung băng rôn trước khi đơn rời tiệm.\n\n### 2. Chủ động theo dõi hành trình giao nhận\n- Hỗ trợ giao theo 4 khung giờ rõ ràng trong ngày và chế độ bảo mật thông tin người gửi khi có nhu cầu tặng bất ngờ.\n\n### Trải nghiệm đặt hoa chỉn chu\n\n- Chọn mẫu hoa và giỏ quà tại [Danh mục sản phẩm](/san-pham)\n- Kiểm tra trạng thái đơn hàng bất cứ lúc nào tại [Tra cứu đơn hàng](/tra-cuu)`,
    },
    {
      title: 'Xu hướng hoa quà tặng tối giản tôn vinh vẻ đẹp tự nhiên của từng nhành hoa',
      kw: 'xu hướng bó hoa tối giản hàn quốc',
      sec: 'hoa tươi phong cách hàn quốc, chọn hoa tinh tế, quà tặng hiện đại',
      excerpt: 'Giảm bớt phụ kiện rườm rà để tập trung vào độ tươi, form dáng tự nhiên và bảng màu chuyển sắc nhẹ nhàng.',
      content: `## Vẻ đẹp đến từ sự tiết chế có chủ đích\n\nThay vì bó giấy nhiều lớp sặc sỡ, phong cách cắm hoa hiện đại ưu tiên chất liệu giấy mờ, ruy băng lụa đơn sắc và khoảng thở tự nhiên để từng bông hoa được tỏa sáng.\n\n### 1. Phối hợp tối đa 2 đến 3 tông màu chính\n- Bảng màu đồng điệu như trắng kem – xanh olive hoặc hồng đào – nude tạo cảm giác thư thái ngay từ ánh nhìn đầu tiên.\n\n### 2. Tập trung vào độ tươi của hoa đầu cành\n- Khi ít chi tiết che chắn, từng cánh hoa đạt chuẩn mới giữ được đường nét mượt mà và hương thơm dịu nhẹ.\n\n### Gợi ý mẫu thiết kế tại T Flora\n\n- Khám phá bộ sưu tập mới tại [Sản phẩm T Flora](/san-pham)\n- Chia sẻ tông màu yêu thích cùng chúng tôi tại [Tư vấn thiết kế](/tu-van)`,
    },
  ];

  if (includeType('post')) {
    for (let i = 0; i < 5; i++) {
      const a = webArticles[i];
      const pic = selectOwnerMedia(mediaPool, 'post', null, i);
      const title = uniqTitle(a.title);
      items.push({
        item_order: order++,
        item_type: 'post',
        title,
        slug: uniqSlug(title, `bai-viet-${wkTag}-${i + 1}`),
        category_id: null,
        post_category_id: postCatNew ? Number(postCatNew) : null,
        proposed_price: 0,
        price_mode: 'contact',
        specs_verified: 1,
        verified_notes: pic.warning,
        primary_keyword: a.kw,
        secondary_keywords: a.sec,
        seo_title: `${title} – T Flora`,
        seo_desc: a.excerpt,
        image_url: pic.url,
        gallery_json: cleanImgArr(pic.url ? [pic.url] : []),
        scheduled_at: `${addDaysToDate(weekInfo.startDate, i)} 10:30`,
        payload: {
          excerpt: a.excerpt,
          tags: cleanTags(['T Flora', 'hoa tươi', 'quà tặng']),
          image_alt: title,
          content: a.content,
        },
      });
    }
  }

  const careArticles = [
    {
      title: 'Cách cắt gốc và thay nước đúng chuẩn giúp hoa cắm bình tươi lâu gấp đôi',
      kw: 'cách giữ hoa tươi lâu trong bình',
      sec: 'chăm sóc hoa tươi tại nhà, mẹo cắm hoa bền màu, bảo quản hoa cắt cành',
      excerpt: 'Chỉ cần 5 phút mỗi sáng cắt vát gốc 45 độ, rửa sạch bình và thêm dưỡng hoa đúng tỷ lệ để hoa bền đẹp 5–7 ngày.',
      content: `## Quy trình chăm sóc hoa cắm bình đơn giản tại nhà\n\nĐộ bền của bình hoa phụ thuộc phần lớn vào khả năng hút nước của thân cành và độ sạch của nước trong bình.\n\n### 1. Cắt vát gốc 45 độ dưới vòi nước\n- Dùng kéo sắc cắt chéo gốc khoảng 2 cm giúp tăng diện tích tiếp xúc với nước và tránh bọt khí làm nghẽn mạch dẫn.\n- Loại bỏ hết phần lá ngập dưới mực nước để nước không nhanh bị đục.\n\n### 2. Thay nước mới mỗi ngày\n- Tráng sạch thành bình trước khi đổ nước mát mới ở nhiệt độ phòng.\n- Đặt bình ở nơi thoáng mát, tránh ánh nắng trưa chiếu trực tiếp và không đặt ngay luồng gió điều hòa.\n\n### Tham khảo thêm mẫu hoa bền dáng\n\n- Xem các dòng hoa tươi mỗi ngày tại [Sản phẩm T Flora](/san-pham)\n- Nhắn yêu cầu tư vấn bảo quản tại [Tư vấn T Flora](/tu-van)`,
    },
    {
      title: 'Mẹo bảo quản giỏ trái cây nhập khẩu giữ trọn độ giòn ngọt và vitamin',
      kw: 'bảo quản giỏ trái cây nhập khẩu',
      sec: 'cách giữ nho mẫu đơn tươi lâu, bảo quản táo cherry đúng cách',
      excerpt: 'Phân loại từng nhóm trái cây trước khi cho vào ngăn mát giúp giữ độ giòn tự nhiên và tránh dập hỏng lây sang quả khác.',
      content: `## Cách xử lý giỏ trái cây ngay sau khi nhận quà\n\nSau khi trưng bày trang trọng trong buổi lễ hoặc chụp ảnh kỷ niệm, việc bảo quản đúng cách sẽ giúp gia đình thưởng thức trọn vẹn hương vị trái cây nhập khẩu.\n\n### 1. Phân loại và bảo quản ngăn mát 2–5 độ C\n- **Nho, cherry, việt quất**: Giữ nguyên trong hộp thoáng hoặc túi có lỗ thở, chỉ rửa ngay trước khi ăn.\n- **Táo, lê, cam**: Lau khô bề mặt rồi xếp riêng từng loại để tránh khí ethylene làm trái cây chín nhanh quá mức.\n\n### 2. Kiểm tra nhiệt độ trước khi dùng\n- Không đặt trái cây sát dàn lạnh khiến thịt quả bị đông đá và mất độ giòn.\n\n### Chọn giỏ trái cây tươi mới mỗi ngày\n\n- Tham khảo các mẫu giỏ quà tại [Giỏ quà trái cây T Flora](/san-pham)\n- Yêu cầu phối giỏ theo sở thích tại [Tư vấn thiết kế](/tu-van)`,
    },
    {
      title: 'Hướng dẫn tưới nước và đặt chậu lan hồ điệp trưng bày bền đẹp hàng tháng',
      kw: 'cách chăm sóc chậu lan hồ điệp',
      sec: 'giữ lan hồ điệp lâu tàn, chăm sóc lan trong nhà, hoa lan biếu tặng',
      excerpt: 'Tưới đúng vào gốc giá thể khi rễ chuyển màu bạc và đặt nơi có ánh sáng tán xạ giúp lan hồ điệp giữ hoa rực rỡ 6–8 tuần.',
      content: `## Lan hồ điệp chỉ cần độ ẩm vừa phải và không khí thông thoáng\n\nNhiều chậu lan bị thối rễ hoặc rụng nụ sớm do người chăm vô tình tưới quá nhiều nước hoặc xịt trực tiếp lên cánh hoa.\n\n### 1. Quy tắc tưới nước cho gốc lan\n- Kiểm tra lớp dớn hoặc vỏ thông quanh gốc: chỉ tưới khi bề mặt giá thể đã se khô (khoảng 5–7 ngày/lần).\n- Rót từ từ lượng nước vừa đủ quanh gốc rễ, tuyệt đối không để nước đọng trong nách lá hoặc làm ướt cánh hoa.\n\n### 2. Ánh sáng và nhiệt độ lý tưởng\n- Đặt chậu gần cửa sổ có rèm che hoặc phòng khách sáng nhẹ, nhiệt độ ổn định từ 20–28 độ C.\n\n### Đặt thiết kế chậu lan theo không gian\n\n- Liên hệ đặt mẫu lan hồ điệp tinh tế tại [Tư vấn T Flora](/tu-van)\n- Xem thêm bộ sưu tập hoa tại [Danh mục sản phẩm](/san-pham)`,
    },
    {
      title: 'Cách cấp nước nhanh cho hoa cẩm tú cầu và tulip bị rũ đầu nhẹ sau khi giao',
      kw: 'cách phục hồi hoa cẩm tú cầu bị héo',
      sec: 'chăm sóc hoa tulip, cấp ẩm cho hoa nhạy nhiệt, giữ hoa tươi',
      excerpt: 'Cẩm tú cầu và tulip hút nước qua cánh và thân rất mạnh — chỉ cần ngâm gốc sâu hoặc phun sương đúng cách hoa sẽ tươi căng trở lại.',
      content: `## Đánh thức độ căng mọng cho các dòng hoa ưa ẩm mát\n\nCẩm tú cầu và hoa tulip là những loại hoa nhạy cảm với thời tiết nóng, đôi khi hơi mềm cánh nhẹ trong quá trình vận chuyển đường dài.\n\n### 1. Đối với hoa cẩm tú cầu\n- Cắt vát lại gốc, chẻ nhẹ phần cuống dưới cùng khoảng 2 cm và cắm vào bình nhiều nước mát.\n- Có thể phun sương thật mịn lên mặt bông để hoa hấp thụ ẩm trực tiếp.\n\n### 2. Đối với hoa tulip\n- Quấn thẳng thân tulip bằng giấy báo trong 2 giờ khi cắm ngập 2/3 bình nước lạnh; thân hoa sẽ tự vươn thẳng và cánh khép đẹp.\n\n### Gửi ảnh cần tư vấn bất kỳ lúc nào\n\n- Khám phá bộ sưu tập hoa theo mùa tại [Sản phẩm T Flora](/san-pham)\n- Nhắn hỗ trợ trực tiếp với cửa hàng tại [Tư vấn T Flora](/tu-van)`,
    },
    {
      title: 'Cách giữ lẵng hoa xốp luôn đủ ẩm mà không làm tràn nước ra bàn trưng bày',
      kw: 'cách chăm lẵng hoa cắm xốp lâu tàn',
      sec: 'bảo quản kệ hoa chúc mừng, giữ ẩm xốp cắm hoa, hoa để bàn bền đẹp',
      excerpt: 'Rót nước mát chậm rãi vào phần lõi xốp vào sáng sớm và chiều mát giúp lẵng hoa để bàn hoặc kệ hoa tươi bền nhiều ngày.',
      content: `## Giữ ẩm đúng cách cho hoa cắm trên xốp Oasis\n\nKhác với hoa cắm bình thủy tinh, hoa cắm lẵng hoặc hộp quà sử dụng khối xốp giữ ẩm bên trong nên cần cấp nước đều đặn với lượng vừa phải.\n\n### 1. Châm nước từ tốn vào giữa khối xốp\n- Vạch nhẹ phần lá nền ở chính giữa lẵng hoa để tìm bề mặt xốp, rót khoảng 100–150ml nước mát mỗi ngày một lần.\n- Tránh đổ dồn một lúc quá mạnh khiến nước tràn qua lớp giấy bọc dưới đáy.\n\n### 2. Tỉa bỏ hoa phụ đã tàn sớm\n- Rút nhẹ các bông đã héo để chừa không gian và dưỡng chất cho những nụ hoa còn lại bung nở đẹp hơn.\n\n### Chọn mẫu lẵng hoa thanh lịch tại T Flora\n\n- Xem các mẫu lẵng và hộp hoa sẵn có tại [Sản phẩm T Flora](/san-pham)\n- Đặt tư vấn mẫu theo dịp tặng tại [Tư vấn thiết kế](/tu-van)`,
    },
  ];

  if (includeType('care_guide')) {
    for (let i = 0; i < 5; i++) {
      const c = careArticles[i];
      const pic = selectOwnerMedia(mediaPool, 'post', null, i + 5);
      const title = uniqTitle(c.title);
      items.push({
        item_order: order++,
        item_type: 'care_guide',
        title,
        slug: uniqSlug(title, `kinh-nghiem-${wkTag}-${i + 1}`),
        category_id: null,
        post_category_id: postCatCare ? Number(postCatCare) : null,
        proposed_price: 0,
        price_mode: 'contact',
        specs_verified: 1,
        verified_notes: pic.warning,
        primary_keyword: c.kw,
        secondary_keywords: c.sec,
        seo_title: `${title} – T Flora`,
        seo_desc: c.excerpt,
        image_url: pic.url,
        gallery_json: cleanImgArr(pic.url ? [pic.url] : []),
        scheduled_at: `${addDaysToDate(weekInfo.startDate, i)} 14:30`,
        payload: {
          excerpt: c.excerpt,
          tags: cleanTags(['kinh nghiệm chọn hoa', 'chăm sóc hoa', 'T Flora']),
          image_alt: title,
          content: c.content,
        },
      });
    }
  }

  const fanpageItems = [
    {
      pillar: 'sales',
      title: 'Bộ sưu tập hoa hồng Juliet & hoa tươi đầu tuần tại T Flora',
      caption: '🌸 Đầu tuần dịu dàng với những cành hoa hồng Juliet vừa cập bến T Flora sáng nay.\n\nTừng nhành hoa được chọn lọc kỹ độ nở, phối lá khuynh diệp thơm nhẹ và thắt nơ lụa tinh tế. T Flora luôn chụp ảnh thành phẩm thật gửi bạn duyệt trước khi giao hỏa tốc.\n\n🎁 Tặng kèm thiệp viết tay theo lời chúc riêng của bạn.',
      hashtags: '#TFlora #HoaTuoi #BoHoaSinhNhat #GiaoHoaHoaToc',
      cta: 'Xem thêm mẫu mới tại tflora.xuanthang.io.vn/san-pham hoặc nhắn tin để T Flora tư vấn nhanh theo ngân sách của bạn.',
      link_path: '/san-pham',
      time: '09:30',
    },
    {
      pillar: 'story',
      title: 'Góc nhỏ chọn từng nhành hoa tươi mỗi 6 giờ sáng tại T Flora',
      caption: '🌿 6 giờ sáng mỗi ngày ở T Flora luôn bắt đầu bằng việc đón hoa mới từ nhà vườn và kiểm tra từng trái cây nhập khẩu trước khi lên kệ.\n\nChúng tôi tin một món quà đẹp không chỉ nằm ở phút giây trao tay mà còn ở sự chỉn chu thầm lặng: tỉa sạch gai lá, giữ ẩm đúng nhiệt độ và viết nắn nót từng dòng thiệp thay bạn.',
      hashtags: '#TFlora #ChuyenTiemHoa #ChonKyTungNhanh #HoaTuoiMoiNgay',
      cta: 'Cần đặt hoa giao hẹn giờ trong ngày? Nhắn T Flora giữ lịch đẹp ngay hôm nay.',
      link_path: '/tu-van',
      time: '19:30',
    },
    {
      pillar: 'care_tip',
      title: '3 thói quen 30 giây mỗi sáng giúp bình hoa tươi bền suốt tuần',
      caption: '💡 Nhiều khách hỏi T Flora làm sao để bó hoa trưng trên bàn làm việc giữ được sắc tươi suốt 5–7 ngày? Chỉ cần nhớ 3 bước nhỏ:\n\n1️⃣ Cắt vát gốc 45 độ khoảng 1–2 cm bằng kéo sắc.\n2️⃣ Thay nước sạch mỗi ngày và tuốt hết lá ngập dưới nước.\n3️⃣ Tránh ánh nắng gắt buổi trưa và luồng gió điều hòa thổi trực tiếp.\n\nLưu ngay bài viết để chăm bình hoa cuối tuần thật khéo bạn nhé!',
      hashtags: '#MeoChamHoa #TFlora #KinhNghiemChonHoa #HoaCamBinh',
      cta: 'Đọc thêm cẩm nang chăm hoa chi tiết tại tflora.xuanthang.io.vn/bai-viet',
      link_path: '/bai-viet',
      time: '12:00',
    },
    {
      pillar: 'engagement',
      title: 'Nếu tuần này được nhận một bó hoa bất ngờ, bạn chọn tông màu nào?',
      caption: '🌷 Cuối ngày thư giãn chút nhé: nếu ngay chiều nay nhận được một bó hoa bất ngờ, trái tim bạn sẽ rung rinh với gam màu nào nhất?\n\nA. Trắng kem – xanh olive thanh lịch\nB. Hồng pastel – cam đào ngọt ngào\nC. Vàng nắng hướng dương rạng rỡ\n\nBình luận chữ cái bạn thích, T Flora bật mí gợi ý mẫu hoa đồng điệu nhất dành cho bạn!',
      hashtags: '#TFlora #HoaTuoiTinhTe #GocHoaMoiNgay #QuaTangYNgia',
      cta: 'Khám phá bảng màu hoa tươi đa dạng tại tflora.xuanthang.io.vn/san-pham',
      link_path: '/san-pham',
      time: '20:00',
    },
    {
      pillar: 'sales',
      title: 'Giỏ trái cây nhập khẩu kết hợp hoa tươi – món quà sức khỏe trang trọng',
      caption: '🍇 Vừa tinh tế để biếu tặng đối tác, vừa thiết thực khi thăm hỏi gia đình — giỏ trái cây nhập khẩu T Flora kết hợp táo giòn ngọt, nho mẫu đơn căng mọng cùng điểm nhấn hoa tươi dịu mắt.\n\n✔️ Chọn lọc trái chín đều trong ngày\n✔️ Chụp ảnh thành phẩm gửi duyệt trước khi giao\n✔️ Miễn phí giao hàng với đơn từ 900.000đ.',
      hashtags: '#GioTraiCayNhapKhau #TFlora #QuaBieuSucKhoe #QuaTangDoiTac',
      cta: 'Nhắn ngân sách bạn mong muốn tại tflora.xuanthang.io.vn/tu-van để tiệm thiết kế riêng.',
      link_path: '/tu-van',
      time: '11:00',
    },
    {
      pillar: 'care_tip',
      title: 'Cách tưới lan hồ điệp trưng phòng khách nở hoa bền đẹp cả tháng',
      caption: '🪴 Chậu lan hồ điệp tặng khai trương hay tân gia có thể giữ hoa rực rỡ đến 6–8 tuần nếu tránh tưới thừa nước:\n\n• Chỉ tưới vào gốc giá thể 5–7 ngày/lần khi thấy rễ ngả màu bạc nhạt.\n• Không phun nước trực tiếp lên cánh hoa.\n• Đặt chậu ở góc phòng thoáng sáng dịu, tránh sát dàn nóng điều hòa.',
      hashtags: '#LanHoDiep #TFlora #ChamSocLanHoDiep #QuaTangKhaiTruong',
      cta: 'Cần tư vấn thiết kế chậu lan hồ điệp theo không gian? Nhắn T Flora ngay tại /tu-van.',
      link_path: '/tu-van',
      time: '17:30',
    },
    {
      pillar: 'engagement',
      title: 'Cuối tuần gửi lời cảm ơn lặng lẽ cùng T Flora qua chế độ ẩn danh',
      caption: '✉️ Có những lời cảm ơn hay lời chúc dịu dàng đôi khi muốn trao đi thật bất ngờ mà chẳng cần nói quá nhiều.\n\nTại T Flora, bạn có thể chọn viết thiệp tay theo ý muốn và bật chế độ "Ẩn danh người gửi" ngay khi đặt đơn. Tiệm giữ kín thông tin người đặt, chỉ trao tận tay người nhận bó hoa tươi kèm tấm thiệp ấm áp nhất.',
      hashtags: '#TFlora #TangHoaAnDanh #ThiepVietTay #CuoiTuanAnYen',
      cta: 'Gửi gắm điều bất ngờ ngay hôm nay tại tflora.xuanthang.io.vn/san-pham',
      link_path: '/san-pham',
      time: '19:30',
    },
  ];

  if (includeType('fanpage')) {
    for (let i = 0; i < 7; i++) {
      const fb = fanpageItems[i];
      const pic = selectOwnerMedia(mediaPool, 'fanpage', null, i);
      items.push({
        item_order: order++,
        item_type: 'fanpage',
        title: uniqTitle(fb.title),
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
        scheduled_at: `${addDaysToDate(weekInfo.startDate, i)} ${fb.time}`,
        payload: {
          pillar: fb.pillar,
          caption: fb.caption,
          hashtags: fb.hashtags,
          cta: fb.cta,
          link_path: fb.link_path,
        },
      });
    }
  }
  return items;
}
