import { extractDriveFileId, fetchGoogleDriveImageBytes } from '../drive';
import { hasPerm } from '../rbac';
import type { AuthCtx, D1Database, Env, Row } from '../types';
import {
  bad,
  body,
  cleanImgArr,
  cleanPostInput,
  cleanProduct,
  cleanTags,
  ensureMediaRecords,
  isConflictErr,
  isImgUrl,
  J,
  log,
  logApi,
  n,
  normImg,
  nowVN,
  PF,
  PO,
  purgeExpiredTrashedProducts,
  rnd,
  s,
  slugify,
} from '../utils';
import { generateWeekly22PlanWithGemini, normalizeGeminiBaseUrl, verifyGeminiConnection } from './ai-provider';
import {
  checkDriveFolderAccess,
  exportDocumentToGoogleDrive,
  getEffectiveGoogleConfig,
  getGoogleAccessToken,
  getGoogleStatusSummary,
  listDriveFolders,
  readMarketingConfigMap,
  setMarketingConfigValues,
  verifyGoogleConnections,
} from './google';
import { previewGoogleSheetCatalog, syncGoogleSheetCatalog } from './google-sheets';
import {
  buildManual22Skeleton,
  DEFAULT_GEMINI_MODEL,
  getIsoWeekInfo,
  hydrateMarketingItem,
  isIncompleteMarketingTitle,
  isMarketingMediaEligible,
  isProductReadyToPublish,
  ITEM_TYPES,
  loadMarketingMediaPool,
  logMarketing,
  normalizeMonthKey,
  normalizeMarketingScope,
  normalizeWeekKey,
  parseJsonArr,
  parseJsonObj,
  recomputePlanStatus,
  resolveGeminiModel,
  summarizeItems,
} from './helpers';
import {
  buildMonthlyMarketingReport,
  formatMonthlyReportForExport,
  formatWeeklyPlanForExport,
  normalizeMonthlyReportRow,
} from './reports';
import {
  getSocialConfigStatus,
  hasDisallowedAdsFields,
  publishFanpagePost,
  syncFanpagePostStatus,
  verifyMetaConnection,
} from './social';

export const MAX_PUBLISH_RETRIES = 3;

function computeNextRetryAt(retryCount: number): string {
  const mins = retryCount <= 1 ? 5 : retryCount === 2 ? 20 : 60;
  const d = new Date(Date.now() + 7 * 3600000 + mins * 60_000);
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

async function verifyImageReachable(
  env: Env,
  imgUrl: string,
  siteOrigin: string
): Promise<{ ok: boolean; permanent?: boolean; transient?: boolean; error?: string }> {
  if (!imgUrl) return { ok: true };
  if (imgUrl.startsWith('data:image/')) return { ok: true };
  const normUrl = normImg(imgUrl);

  // Fail closed for assets already registered as site banners, partner logos,
  // or protected media roles. This also protects previously-created drafts.
  try {
    const [banner, partner, media] = await Promise.all([
      env.DB.prepare('SELECT 1 AS found FROM banners WHERE image IN (?,?) LIMIT 1').bind(imgUrl, normUrl).first<Row>(),
      env.DB.prepare('SELECT 1 AS found FROM partners WHERE logo IN (?,?) LIMIT 1').bind(imgUrl, normUrl).first<Row>(),
      env.DB.prepare('SELECT url,filename,alt,caption,tags,keywords,usage_type,is_owner_photo FROM media WHERE url IN (?,?) LIMIT 1').bind(imgUrl, normUrl).first<Row>(),
    ]);
    if (banner) return { ok: false, permanent: true, error: 'Ảnh đang được sử dụng làm banner website; không được dùng cho sản phẩm/bài đăng Marketing.' };
    if (partner) return { ok: false, permanent: true, error: 'Ảnh đang được sử dụng làm logo đối tác; không được dùng cho sản phẩm/bài đăng Marketing.' };
    if (media && !isMarketingMediaEligible(media)) return { ok: false, permanent: true, error: 'Ảnh thuộc nhóm Banner/Logo/Ảnh bìa hoặc không được đánh dấu là ảnh cửa hàng hợp lệ. Hãy thay bằng ảnh sản phẩm thực tế trong Thư viện.' };
  } catch (err) {
    return { ok: false, transient: true, error: 'Không kiểm tra được quyền sử dụng ảnh trong thư viện: ' + (err instanceof Error ? err.message : String(err)) };
  }
  const driveFileId = extractDriveFileId(normUrl || imgUrl);
  if (driveFileId) {
    try {
      let fetched = await fetchGoogleDriveImageBytes(driveFileId);
      if (!fetched.ok) {
        try {
          const cfg = await getEffectiveGoogleConfig(env);
          const tok = await getGoogleAccessToken(env, cfg, 'drive');
          if (tok.ok && tok.access_token) {
            fetched = await fetchGoogleDriveImageBytes(driveFileId, tok.access_token);
          }
        } catch {}
      }
      if (fetched.ok) return { ok: true };
      const status = fetched.status || 400;
      const perm = status === 400 || status === 401 || status === 403 || status === 404 || status === 415;
      return {
        ok: false,
        permanent: perm,
        transient: !perm,
        error: fetched.error || `Không tải được ảnh Google Drive (${driveFileId}). Hãy kiểm tra quyền chia sẻ công khai.`,
      };
    } catch (err) {
      return {
        ok: false,
        transient: true,
        error: `Lỗi kiểm tra ảnh Google Drive (${driveFileId}): ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
  if (imgUrl.startsWith('/assets/')) {
    try {
      const target = siteOrigin.replace(/\/+$/, '') + imgUrl;
      const res = await env.ASSETS.fetch(new Request(target));
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || (ct && !ct.startsWith('image/'))) {
        return { ok: false, permanent: true, error: `Ảnh nội bộ ${imgUrl} không tồn tại hoặc không phải tệp ảnh (${res.status} ${ct}).` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, transient: true, error: `Lỗi đọc ảnh nội bộ ${imgUrl}: ${err instanceof Error ? err.message : String(err)}` };
    }
  }
  if (/^https:\/\//i.test(imgUrl)) {
    try {
      let res = await fetch(imgUrl, { method: 'HEAD', signal: AbortSignal.timeout(4000) });
      if (res.status === 405 || res.status === 501) {
        res = await fetch(imgUrl, {
          method: 'GET',
          headers: { Range: 'bytes=0-0' },
          signal: AbortSignal.timeout(4000),
        });
      }
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if ((res.ok || res.status === 206) && (!ct || !ct.startsWith('text/html'))) return { ok: true };
      if (ct && ct.startsWith('text/html')) {
        return { ok: false, permanent: true, error: `URL ảnh trả về trang HTML thay vì tệp ảnh: ${imgUrl}` };
      }
      const perm = res.status === 404 || res.status === 410 || res.status === 403;
      return {
        ok: false,
        permanent: perm,
        transient: !perm,
        error: `URL ảnh không truy cập được (HTTP ${res.status}): ${imgUrl}`,
      };
    } catch (err) {
      return {
        ok: false,
        transient: true,
        error: `Không kiểm tra được URL ảnh (${imgUrl}): ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
  return { ok: false, permanent: true, error: 'Định dạng URL ảnh không hợp lệ.' };
}

async function insertMarketingItemsBatch(
  db: D1Database,
  planId: number,
  weekKey: string,
  items: Row[],
  initialStatus: 'draft' | 'pending_review',
  actorLabel: string
) {
  const statements = items.map((it, idx) => {
    const order = Number(it.item_order || idx + 1);
    const type = ITEM_TYPES.includes(it.item_type) ? it.item_type : 'post';
    const title = s(it.title, 200) || `Mục Marketing ${order}`;
    const slug = type === 'fanpage' ? '' : slugify(s(it.slug) || title);
    const img = normImg(it.image_url);
    const galJson = typeof it.gallery_json === 'string' ? it.gallery_json : cleanImgArr(it.gallery_urls || it.gallery || (img ? [img] : []));
    const payloadStr = typeof it.payload_json === 'string' ? it.payload_json : JSON.stringify(it.payload || {});
    let payloadObj: Row = {};
    try { payloadObj = JSON.parse(payloadStr || '{}') as Row; } catch { payloadObj = {}; }
    const idemp = `${planId}:${weekKey || 'manual'}:${type}:${order}`;
    const isProd = type === 'product';
    const sourcePrice = n(payloadObj.source_price);
    const sourceSalePrice = n(payloadObj.source_sale_price);
    const sourceTab = String(payloadObj.source_tab || '').trim().toLowerCase();
    const isOrchidContact = sourceTab === 'hoa lan' && sourcePrice === 0 && sourceSalePrice === 0;
    const validSourcePrice = isOrchidContact
      ? true
      : sourcePrice > 0 && (!sourceSalePrice || sourceSalePrice < sourcePrice);
    const sheetApproved = isProd && payloadObj.source_sheet_approved === true && validSourcePrice &&
      !!img && !!(it.category_id ? n(it.category_id) : 0);
    // Only validated owner-approved Sheet rows may enter the weekly approval flow.
    const safeSpecsVerified = isProd ? (sheetApproved ? 1 : 0) : it.specs_verified ? 1 : 0;
    const safePriceMode = sheetApproved ? (isOrchidContact ? 'contact' : 'fixed') : 'contact';
    const safePrice = sheetApproved && !isOrchidContact ? sourcePrice : 0;
    const safePriceApproved = sheetApproved ? 1 : 0;

    return db
      .prepare(
        `INSERT INTO marketing_items(
          plan_id,week_key,item_order,item_type,title,slug,category_id,post_category_id,
          proposed_price,price_mode,price_approved,specs_verified,verified_notes,
          primary_keyword,secondary_keywords,seo_title,seo_desc,
          image_url,gallery_json,payload_json,status,revision_no,approved_revision,
          scheduled_at,idempotency_key,updated_by
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,0,?,?,?)`
      )
      .bind(
        planId,
        weekKey,
        order,
        type,
        title,
        slug,
        it.category_id ? n(it.category_id) : null,
        it.post_category_id ? n(it.post_category_id) : null,
        safePrice,
        safePriceMode,
        safePriceApproved,
        safeSpecsVerified,
        s(it.verified_notes, 500),
        s(it.primary_keyword, 120),
        s(it.secondary_keywords, 300),
        s(it.seo_title, 120),
        s(it.seo_desc, 300),
        img,
        galJson || '[]',
        payloadStr,
        initialStatus,
        s(it.scheduled_at, 30),
        idemp,
        s(actorLabel, 120)
      );
  });
  if (statements.length) await db.batch(statements);
}

async function resolveUniqueProductSlugCode(db: D1Database, baseCode: string, baseSlug: string): Promise<{ code: string; slug: string }> {
  const code = (s(baseCode, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'TFMK').slice(0, 32);
  const slug = slugify(baseSlug) || 'san-pham-t-flora';
  for (let i = 0; i < 15; i++) {
    const tryCode = i === 0 ? code : `${code.slice(0, 26)}-${i}`;
    const trySlug = i === 0 ? slug : `${slug.slice(0, 90)}-${i}`;
    const dup = await db.prepare('SELECT id FROM products WHERE code=? OR slug=?').bind(tryCode, trySlug).first();
    if (!dup) return { code: tryCode, slug: trySlug };
  }
  return { code: `${code.slice(0, 20)}-${Date.now().toString().slice(-6)}`, slug: `${slug.slice(0, 80)}-${Date.now().toString().slice(-6)}` };
}

async function resolveUniquePostSlug(db: D1Database, baseSlug: string): Promise<string> {
  const slug = slugify(baseSlug) || 'bai-viet-t-flora';
  for (let i = 0; i < 15; i++) {
    const trySlug = i === 0 ? slug : `${slug.slice(0, 90)}-${i}`;
    const dup = await db.prepare('SELECT id FROM posts WHERE slug=?').bind(trySlug).first();
    if (!dup) return trySlug;
  }
  return `${slug.slice(0, 80)}-${Date.now().toString().slice(-6)}`;
}

async function markItemFailed(
  db: D1Database,
  planId: number,
  item: Row,
  actorLabel: string,
  action: string,
  errCode: string,
  errMsg: string,
  transient = false
) {
  const nextRetryCount = Number(item.retry_count || 0) + 1;
  const nextRetryAt = transient && nextRetryCount < MAX_PUBLISH_RETRIES ? computeNextRetryAt(nextRetryCount) : '';
  const now = nowVN();
  await db
    .prepare(
      "UPDATE marketing_items SET status='failed', error_code=?, error_message=?, retry_count=?, next_retry_at=?, last_attempt_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
    )
    .bind(s(errCode, 60), s(errMsg, 800), nextRetryCount, nextRetryAt, now, item.id)
    .run();
  await logMarketing(db, planId, Number(item.id), actorLabel, action, 'error', `[${errCode}] ${errMsg}`);
}

export async function publishApprovedItem(
  env: Env,
  item: Row,
  plan: Row,
  siteOrigin: string,
  actorLabel: string,
  forceRetry = false,
  opts: {
    publishNow?: boolean;
    verifiedImageCache?: Map<string, Promise<{ ok: boolean; permanent?: boolean; transient?: boolean; error?: string }>>;
  } = {}
): Promise<{ ok: boolean; status: string; target_id?: number; external_url?: string; error?: string; error_code?: string }> {
  const db = env.DB;

  if (!plan || Number(plan.approved_version || 0) <= 0) {
    return { ok: false, status: item.status, error_code: 'PLAN_UNAPPROVED', error: 'Kế hoạch chưa được quản trị viên duyệt.' };
  }
  if (Number(item.approved_revision || 0) <= 0 || Number(item.approved_revision || 0) !== Number(item.revision_no || 1)) {
    return { ok: false, status: item.status, error_code: 'REAPPROVAL_REQUIRED', error: 'Nội dung mục này vừa chỉnh sửa và chưa được duyệt lại.' };
  }
  if (!['approved', 'failed'].includes(String(item.status))) {
    if (item.status === 'published' || item.status === 'scheduled') {
      return { ok: true, status: item.status, target_id: Number(item.target_id || 0), external_url: item.external_url || '' };
    }
    return { ok: false, status: item.status, error_code: 'NOT_APPROVED', error: 'Mục này chưa ở trạng thái đã duyệt (approved).' };
  }
  if (item.status === 'failed' && !forceRetry && Number(item.retry_count || 0) >= MAX_PUBLISH_RETRIES) {
    return {
      ok: false,
      status: 'failed',
      error_code: 'MAX_RETRIES_EXCEEDED',
      error: `Đã vượt quá giới hạn ${MAX_PUBLISH_RETRIES} lần thử tự động. Vui lòng kiểm tra lỗi rồi bấm Thử lại thủ công.`,
    };
  }

  // Product specs + price safety check
  const prodGate = isProductReadyToPublish(item);
  if (!prodGate.ok) {
    return {
      ok: false,
      status: item.status,
      error_code: item.specs_verified ? 'PRICE_UNAPPROVED' : 'SPECS_UNVERIFIED',
      error: prodGate.error,
    };
  }

  const payload = parseJsonObj(item.payload_json);
  const gallery = parseJsonArr(item.gallery_json);
  const mainImg = normImg(item.image_url) || gallery[0] || '';
  const now = nowVN();

  // Ads policy guard
  if (hasDisallowedAdsFields(payload)) {
    await markItemFailed(db, Number(plan.id), item, actorLabel, 'item.publish_guard', 'ADS_DISABLED', 'Chặn tham số quảng cáo trả phí (Ads/Boost).', false);
    return { ok: false, status: 'failed', error_code: 'ADS_DISABLED', error: 'Chặn tham số quảng cáo trả phí (Ads/Boost).' };
  }

  // Pre-publish image reachability verification (cached per batch)
  if (mainImg) {
    let imgCheckPromise = opts.verifiedImageCache?.get(mainImg);
    if (!imgCheckPromise) {
      imgCheckPromise = verifyImageReachable(env, mainImg, siteOrigin);
      opts.verifiedImageCache?.set(mainImg, imgCheckPromise);
    }
    const imgCheck = await imgCheckPromise;
    if (!imgCheck.ok) {
      await markItemFailed(
        db,
        Number(plan.id),
        item,
        actorLabel,
        'item.image_check',
        imgCheck.permanent ? 'IMAGE_NOT_FOUND' : 'IMAGE_UNREACHABLE',
        imgCheck.error || 'Ảnh không truy cập được',
        !!imgCheck.transient
      );
      return { ok: false, status: 'failed', error_code: imgCheck.permanent ? 'IMAGE_NOT_FOUND' : 'IMAGE_UNREACHABLE', error: imgCheck.error };
    }
  }

  try {
    if (item.item_type === 'product') {
      if (Number(item.target_id || 0) > 0) {
        const existingProd = await db.prepare('SELECT id,slug FROM products WHERE id=?').bind(item.target_id).first<Row>();
        if (existingProd) {
          const extUrl = `/p/${existingProd.slug}`;
          await db
            .prepare("UPDATE marketing_items SET status='published', external_url=?, published_at=COALESCE(NULLIF(published_at,''),?), error_code='', error_message='', next_retry_at='', updated_at=CURRENT_TIMESTAMP WHERE id=?")
            .bind(extUrl, now, item.id)
            .run();
          return { ok: true, status: 'published', target_id: Number(existingProd.id), external_url: extUrl };
        }
      }

      const { code, slug } = await resolveUniqueProductSlugCode(
        db,
        String(payload.code_hint || `MK${item.id}`),
        String(item.slug || item.title)
      );
      const catId = n(item.category_id);
      const matchedCategory = catId ? await db.prepare('SELECT id FROM categories WHERE id=? AND visible=1').bind(catId).first<{id:number}>() : null;
      if (!matchedCategory) {
        await markItemFailed(db, Number(plan.id), item, actorLabel, 'item.category_check', 'CATEGORY_UNMAPPED', 'Không tìm thấy danh mục website khớp chính xác với sản phẩm; vui lòng chọn lại danh mục trước khi xuất bản.', false);
        return { ok: false, status: 'failed', error_code: 'CATEGORY_UNMAPPED', error: 'Danh mục sản phẩm chưa được ánh xạ chính xác.' };
      }
      const stockQty = n(payload.stock_qty);
      const originalPrice = n(item.proposed_price);
      const salePrice = n(payload.source_sale_price);
      const fromSheet = payload.source_sheet_approved === true;
      const sourceTab = String(payload.source_tab || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
      const isOrchidContact = item.price_mode === 'contact' && fromSheet &&
        sourceTab === 'hoa lan' && originalPrice === 0 && salePrice === 0;
      const isHumanManualContact = !fromSheet && item.price_mode === 'contact' && Number(item.price_approved || 0) === 1 && Number(item.approved_revision || 0) > 0;
      const isFixedOk = item.price_mode === 'fixed' && Number(item.price_approved || 0) === 1 && originalPrice > 0 && (!salePrice || salePrice < originalPrice);
      if (!isOrchidContact && !isHumanManualContact && !isFixedOk) {
        await markItemFailed(db, Number(plan.id), item, actorLabel, 'item.price_check', 'SHEET_PRICE_INVALID', 'Giá gốc/giá giảm sản phẩm chưa hợp lệ hoặc chưa được duyệt; sản phẩm không được xuất bản.', false);
        return { ok: false, status: 'failed', error_code: 'SHEET_PRICE_INVALID', error: 'Giá sản phẩm chưa hợp lệ hoặc chưa được duyệt.' };
      }
      const isContactFinal = isOrchidContact || isHumanManualContact;
      const prodObj = cleanProduct({
        code,
        slug,
        name: item.title,
        category_id: catId,
        image: mainImg,
        short_desc: payload.short_desc || '',
        description: payload.description || payload.short_desc || item.title,
        price_mode: isContactFinal ? 'contact' : 'fixed',
        price: isContactFinal ? 0 : originalPrice,
        sale_price: isContactFinal ? 0 : salePrice,
        visible: 1,
        featured: 0,
        is_new: 1,
        stock: stockQty > 0 ? 'in_stock' : 'preorder',
        status: 'selling',
        stock_qty: stockQty,
        seo_title: item.seo_title || `${item.title} – T Flora`,
        seo_desc: item.seo_desc || payload.short_desc || '',
        specs: {
          flower_type: payload.flower_type || '',
          color: payload.color || '',
          size: payload.size || '',
          basket_items: payload.basket_items || '',
          fruit_types: payload.fruit_types || '',
          occasion: payload.occasion || '',
          price_range: payload.price_range || '',
          custom_note: payload.custom_note || '',
        },
      });
      const res = await db
        .prepare(`INSERT INTO products(${PF.join(',')}) VALUES(${PF.map(() => '?').join(',')})`)
        .bind(...PF.map((k) => prodObj[k]))
        .run();
      const prodId = Number(res.meta?.last_row_id || 0);
      const allImgs = Array.from(new Set([mainImg, ...gallery].filter(Boolean))).slice(0, 15);
      const imgAlt = s(payload.image_alt, 200) || prodObj.name;
      if (prodId && allImgs.length) {
        await db.batch(
          allImgs.map((url, idx) =>
            db.prepare('INSERT INTO product_images(product_id,url,sort,alt) VALUES(?,?,?,?)').bind(prodId, url, idx + 1, imgAlt)
          )
        );
        await ensureMediaRecords(
          db,
          allImgs.map((url) => ({
            url,
            alt: imgAlt,
            category_id: catId,
            usage_type: 'product',
            is_owner_photo: 1,
          })),
          actorLabel
        ).catch(() => 0);
      }
      const extUrl = `/p/${prodObj.slug}`;
      await db
        .prepare(
          "UPDATE marketing_items SET status='published', target_table='products', target_id=?, external_url=?, published_at=?, error_code='', error_message='', next_retry_at='', last_attempt_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
        )
        .bind(prodId, extUrl, now, now, item.id)
        .run();
      await logMarketing(db, plan.id, item.id, actorLabel, 'item.publish_product', 'ok', `${prodObj.code} -> ${extUrl}`);
      return { ok: true, status: 'published', target_id: prodId, external_url: extUrl };
    }

    if (item.item_type === 'post' || item.item_type === 'care_guide') {
      if (Number(item.target_id || 0) > 0) {
        const existingPost = await db.prepare('SELECT id,slug,published_at FROM posts WHERE id=?').bind(item.target_id).first<Row>();
        if (existingPost) {
          const pubTime = String(existingPost.published_at || item.scheduled_at || now);
          const finalSt = pubTime > now ? 'scheduled' : 'published';
          const extUrl = `/bai-viet/${existingPost.slug}`;
          await db
            .prepare("UPDATE marketing_items SET status=?, external_url=?, published_at=?, error_code='', error_message='', next_retry_at='', updated_at=CURRENT_TIMESTAMP WHERE id=?")
            .bind(finalSt, extUrl, pubTime, item.id)
            .run();
          return { ok: true, status: finalSt, target_id: Number(existingPost.id), external_url: extUrl };
        }
      }

      const slug = await resolveUniquePostSlug(db, String(item.slug || item.title));
      let pcatId = item.post_category_id ? Number(item.post_category_id) : null;
      if (!pcatId) {
        const targetSlug = item.item_type === 'care_guide' ? 'kinh-nghiem-chon-hoa' : 'bai-viet-moi';
        const matched = await db.prepare('SELECT id FROM post_categories WHERE slug=? LIMIT 1').bind(targetSlug).first<{ id: number }>();
        const fallback = await db.prepare('SELECT id FROM post_categories ORDER BY sort,id LIMIT 1').first<{ id: number }>();
        pcatId = matched?.id || fallback?.id || null;
      }
      const pubAt = opts.publishNow ? now : (s(item.scheduled_at, 20).replace('T', ' ') || now);
      const isFuture = !opts.publishNow && pubAt > now;
      const postObj = cleanPostInput(
        {
          title: item.title,
          slug,
          category_id: pcatId,
          excerpt: payload.excerpt || item.seo_desc || '',
          content: payload.content || payload.content_markdown || item.title,
          image: mainImg,
          images: gallery,
          tags: cleanTags([item.primary_keyword, item.secondary_keywords, payload.tags].filter(Boolean).join(', ')),
          status: 'published',
          published_at: pubAt,
          seo_title: item.seo_title || `${item.title} – T Flora`,
          seo_desc: item.seo_desc || payload.excerpt || '',
        },
        true
      );
      const res = await db
        .prepare(`INSERT INTO posts(${PO.join(',')}) VALUES(${PO.map(() => '?').join(',')})`)
        .bind(...PO.map((k) => postObj[k]))
        .run();
      const postId = Number(res.meta?.last_row_id || 0);
      const extUrl = `/bai-viet/${postObj.slug}`;
      const nextSt = isFuture ? 'scheduled' : 'published';
      await db
        .prepare(
          "UPDATE marketing_items SET status=?, target_table='posts', target_id=?, external_url=?, published_at=?, error_code='', error_message='', next_retry_at='', last_attempt_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
        )
        .bind(nextSt, postId, extUrl, pubAt, now, item.id)
        .run();
      await logMarketing(db, plan.id, item.id, actorLabel, `item.publish_${item.item_type}`, 'ok', `${postObj.slug} (${nextSt})`);
      return { ok: true, status: nextSt, target_id: postId, external_url: extUrl };
    }

    // Fanpage Organic
    if (item.external_post_id) {
      return { ok: true, status: item.status, external_url: item.external_url || '' };
    }
    const msgParts = [s(payload.caption, 4000), s(payload.cta, 300), s(payload.hashtags, 400)].filter(Boolean);
    const socialRes = await publishFanpagePost(env, {
      title: item.title,
      message: msgParts.join('\n\n'),
      image_urls: gallery.length ? gallery : mainImg ? [mainImg] : [],
      link: s(payload.link_path, 200) || '/san-pham',
      scheduled_at: opts.publishNow ? '' : item.scheduled_at,
      site_origin: siteOrigin,
      is_ad: !!payload.is_ad,
      boost: !!payload.boost,
      extra_params: payload,
    });

    if (!socialRes.ok) {
      const nextRetryCount = Number(item.retry_count || 0) + 1;
      const nextRetryAt = socialRes.transient && nextRetryCount < MAX_PUBLISH_RETRIES ? computeNextRetryAt(nextRetryCount) : '';
      await db
        .prepare(
          "UPDATE marketing_items SET status='failed', social_provider=?, social_status='failed', error_code=?, error_message=?, retry_count=?, next_retry_at=?, last_attempt_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
        )
        .bind(socialRes.provider, s(socialRes.code || 'SOCIAL_ERROR', 60), s(socialRes.error, 800), nextRetryCount, nextRetryAt, now, item.id)
        .run();
      await logMarketing(db, plan.id, item.id, actorLabel, 'item.publish_fanpage', 'error', socialRes.error || 'Unknown social error');
      return { ok: false, status: 'failed', error_code: socialRes.code, error: socialRes.error };
    }

    const nextSt = socialRes.scheduled ? 'scheduled' : 'published';
    await db
      .prepare(
        "UPDATE marketing_items SET status=?, target_table='facebook_page', external_post_id=?, external_url=?, social_provider=?, social_status=?, published_at=?, error_code='', error_message='', next_retry_at='', last_attempt_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
      )
      .bind(
        nextSt,
        socialRes.external_post_id || '',
        socialRes.external_url || '',
        socialRes.provider,
        socialRes.social_status || nextSt,
        item.scheduled_at || now,
        now,
        item.id
      )
      .run();
    await logMarketing(db, plan.id, item.id, actorLabel, 'item.publish_fanpage', 'ok', `${socialRes.external_post_id} (${nextSt})`);
    return { ok: true, status: nextSt, external_url: socialRes.external_url || '' };
  } catch (err) {
    const errMsg = err instanceof Response ? ((await err.json().catch(() => ({}))) as Row).error || 'Validation error' : err instanceof Error ? err.message : String(err);
    await markItemFailed(db, Number(plan.id), item, actorLabel, 'item.publish_error', 'UNEXPECTED_ERROR', String(errMsg), false);
    return { ok: false, status: 'failed', error_code: 'UNEXPECTED_ERROR', error: String(errMsg) };
  }
}

async function acquireCronLock(db: D1Database, lockKey: string, ownerId: string, ttlMs = 120_000): Promise<boolean> {
  const nowMs = Date.now();
  try {
    await db.prepare('DELETE FROM marketing_cron_locks WHERE lock_key=? AND expires_at<?').bind(lockKey, nowMs).run();
    await db
      .prepare('INSERT INTO marketing_cron_locks(lock_key,owner_id,acquired_at,expires_at) VALUES(?,?,?,?)')
      .bind(lockKey, ownerId, nowMs, nowMs + ttlMs)
      .run();
    return true;
  } catch {
    return false;
  }
}

async function releaseCronLock(db: D1Database, lockKey: string, ownerId: string) {
  try {
    await db.prepare('DELETE FROM marketing_cron_locks WHERE lock_key=? AND owner_id=?').bind(lockKey, ownerId).run();
  } catch {}
}

export async function runMarketingCron(
  env: Env,
  siteOrigin: string,
  opts: { task?: string; actor?: string } = {}
): Promise<Row> {
  const db = env.DB;
  const actor = opts.actor || 'cron:automation';
  const task = opts.task || 'all';
  const weekInfo = getIsoWeekInfo();
  const monthKey = normalizeMonthKey();
  const startedAt = nowVN();
  const ownerId = `${actor}:${rnd(6)}`;
  const lockKey = 'marketing_cron_main';

  const locked = await acquireCronLock(db, lockKey, ownerId, 180_000);
  if (!locked) {
    await logMarketing(db, 0, 0, actor, 'cron.skipped_locked', 'warn', `Bỏ qua chạy trùng (${task}) vì đang có tiến trình giữ khóa.`);
    return {
      ok: true,
      skipped: true,
      reason: 'LOCKED_BY_ANOTHER_RUN',
      task,
      ran_at: startedAt,
    };
  }

  let runId = 0;
  try {
    const runIns = await db
      .prepare('INSERT INTO marketing_cron_runs(task,actor,status,week_key,started_at) VALUES(?,?,?,?,?)')
      .bind(task, s(actor, 120), 'running', weekInfo.weekKey, startedAt)
      .run();
    runId = Number(runIns.meta?.last_row_id || 0);
  } catch {}

  const summary: Row = {
    ok: true,
    task,
    ran_at: startedAt,
    week_key: weekInfo.weekKey,
    month_key: monthKey,
    weekly_plan_action: 'skipped',
    due_items_processed: 0,
    due_items_ok: 0,
    due_items_failed: 0,
    social_synced: 0,
    monthly_report: 'skipped',
    trashed_products_purged: 0,
  };

  try {
    const purgedTrash = await purgeExpiredTrashedProducts(db).catch(() => 0);
    if (purgedTrash > 0) {
      summary.trashed_products_purged = purgedTrash;
      await logMarketing(
        db,
        0,
        0,
        actor,
        'products.trash_auto_purge',
        'ok',
        `Đã tự động xóa vĩnh viễn ${purgedTrash} sản phẩm quá 30 ngày trong thùng rác`
      ).catch(() => {});
    }

    // 1. Idempotent weekly AI plan generation (only creates draft/pending_review, NEVER auto-publishes)
    if (task === 'all' || task === 'weekly_plan') {
      const existing = await db.prepare('SELECT id,status FROM marketing_plans WHERE week_key=?').bind(weekInfo.weekKey).first<Row>();
      if (existing) {
        summary.weekly_plan_action = `exists:${existing.id}(${existing.status})`;
      } else if (!env.GEMINI_API_KEY) {
        summary.weekly_plan_action = 'skipped:GEMINI_API_KEY_not_configured';
      } else {
        // Reuse the latest synchronized Google Sheets catalog. Full catalog/image
        // synchronization runs separately so this scheduled Worker invocation stays
        // within Cloudflare's subrequest budget.
        await logMarketing(db, 0, 0, actor, 'cron.google_sheets_snapshot', 'ok', 'Using the latest active Google Sheets catalog snapshot.');
        const gen = await generateWeekly22PlanWithGemini(env, weekInfo);
        if (gen.ok && gen.items?.length === 22) {
          const res = await db
            .prepare(
              "INSERT INTO marketing_plans(title,plan_type,week_key,month_key,start_date,end_date,status,summary,ai_provider,ai_model,created_by) VALUES(?,?,?,?,?,?,'pending_review',?,?,?,?)"
            )
            .bind(
              `Kế hoạch AI Marketing tuần ${weekInfo.weekKey}`,
              'weekly',
              weekInfo.weekKey,
              weekInfo.monthKey,
              weekInfo.startDate,
              weekInfo.endDate,
              gen.plan_summary || '',
              gen.provider,
              gen.model,
              actor
            )
            .run();
          const planId = Number(res.meta?.last_row_id || 0);
          await insertMarketingItemsBatch(db, planId, weekInfo.weekKey, gen.items, 'pending_review', actor);
          await logMarketing(db, planId, 0, actor, 'cron.weekly_plan_created', 'ok', `Created 22 items for ${weekInfo.weekKey} (${gen.model})`);
          summary.weekly_plan_action = `created:${planId}`;
        } else {
          await logMarketing(db, 0, 0, actor, 'cron.weekly_plan_failed', 'error', gen.error || 'Gemini failed');
          summary.weekly_plan_action = `failed:${gen.code || gen.error}`;
        }
      }
    }

    // 2. Auto-publish ONLY approved items (with verified product specs & approved price) + retry eligible failed items
    if (task === 'all' || task === 'publish_due') {
      const dueRows = (
        await db
          .prepare(
            `SELECT mi.* FROM marketing_items mi
             JOIN marketing_plans mp ON mp.id=mi.plan_id
             WHERE (
                 mi.status='approved'
                 OR (mi.status='failed' AND COALESCE(mi.retry_count,0) < ? AND COALESCE(mi.error_code,'') NOT IN ('ADS_DISABLED','SPECS_UNVERIFIED','PRICE_UNAPPROVED','IMAGE_NOT_FOUND') AND (COALESCE(mi.next_retry_at,'')='' OR mi.next_retry_at<=?))
               )
               AND mi.approved_revision > 0
               AND mi.approved_revision = mi.revision_no
               AND mp.approved_version > 0
               AND (mi.item_type != 'product' OR (mi.specs_verified = 1 AND (mi.price_mode != 'fixed' OR (mi.price_approved = 1 AND mi.proposed_price > 0))))
               AND (
                 COALESCE(mi.scheduled_at,'')=''
                 OR REPLACE(mi.scheduled_at,'T',' ')<=?
                 OR (mi.item_type='fanpage' AND REPLACE(mi.scheduled_at,'T',' ')>? AND REPLACE(mi.scheduled_at,'T',' ')<=?)
               )
             ORDER BY mi.id
             LIMIT 30`
          )
          .bind(MAX_PUBLISH_RETRIES, startedAt, startedAt, startedAt, new Date(Date.now() + 29 * 86400000 + 7 * 3600000).toISOString().slice(0, 16).replace('T', ' '))
          .all<Row>()
      ).results;

      const touchedPlans = new Set<number>();
      for (const it of dueRows) {
        const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(it.plan_id).first<Row>();
        if (!plan) continue;
        summary.due_items_processed++;
        const r = await publishApprovedItem(env, it, plan, siteOrigin, actor, false);
        touchedPlans.add(Number(it.plan_id));
        if (r.ok) summary.due_items_ok++;
        else summary.due_items_failed++;
      }

      // Flip scheduled website posts whose publish time has arrived
      await db
        .prepare("UPDATE marketing_items SET status='published', updated_at=CURRENT_TIMESTAMP WHERE status='scheduled' AND item_type IN ('post','care_guide') AND REPLACE(published_at,'T',' ')<=?")
        .bind(startedAt)
        .run();

      for (const pid of touchedPlans) {
        await recomputePlanStatus(db, pid);
      }
    }

    // 3. Automatic sync of scheduled Facebook Fanpage posts
    if (task === 'all' || task === 'publish_due' || task === 'sync_social') {
      if (env.FB_PAGE_ACCESS_TOKEN) {
        const scheduledFb = (
          await db
            .prepare("SELECT * FROM marketing_items WHERE item_type='fanpage' AND status='scheduled' AND COALESCE(external_post_id,'')!='' ORDER BY id LIMIT 20")
            .all<Row>()
        ).results;
        const touchedFbPlans = new Set<number>();
        for (const it of scheduledFb) {
          const sr = await syncFanpagePostStatus(env, String(it.external_post_id));
          summary.social_synced++;
          if (sr.social_status === 'published') {
            await db
              .prepare("UPDATE marketing_items SET status='published', social_status='published', external_url=COALESCE(NULLIF(?,''),external_url), error_code='', error_message='', updated_at=CURRENT_TIMESTAMP WHERE id=?")
              .bind(sr.permalink_url || '', it.id)
              .run();
            touchedFbPlans.add(Number(it.plan_id));
          } else if (sr.social_status === 'cancelled') {
            await db
              .prepare("UPDATE marketing_items SET status='failed', social_status='cancelled', error_code='FB_POST_CANCELLED', error_message=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
              .bind(s(sr.error || 'Bài hẹn giờ đã bị hủy hoặc xóa trên Fanpage.', 500), it.id)
              .run();
            touchedFbPlans.add(Number(it.plan_id));
          } else if (sr.social_status === 'failed') {
            await db
              .prepare("UPDATE marketing_items SET social_status='failed', error_message=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
              .bind(s(sr.error, 500), it.id)
              .run();
          }
        }
        for (const pid of touchedFbPlans) {
          await recomputePlanStatus(db, pid);
        }
      }
    }

    // 4. Monthly report snapshot (runs Gemini AI at most ONCE per month automatically)
    const dayNum = Number(startedAt.slice(8, 10));
    if (task === 'monthly_report' || (task === 'all' && dayNum >= 28)) {
      const rep = await buildMonthlyMarketingReport(env, monthKey, actor, !!env.GEMINI_API_KEY, false);
      await logMarketing(db, 0, 0, actor, 'cron.monthly_report', 'ok', `Generated report ${monthKey}`);
      summary.monthly_report = `generated:${rep.month_key}`;
    }

    if (runId) {
      await db
        .prepare(
          'UPDATE marketing_cron_runs SET status=?, weekly_plan_action=?, due_items_processed=?, due_items_ok=?, due_items_failed=?, social_synced=?, monthly_report=?, finished_at=? WHERE id=?'
        )
        .bind(
          'ok',
          String(summary.weekly_plan_action),
          Number(summary.due_items_processed || 0),
          Number(summary.due_items_ok || 0),
          Number(summary.due_items_failed || 0),
          Number(summary.social_synced || 0),
          String(summary.monthly_report),
          nowVN(),
          runId
        )
        .run();
    }
    return summary;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    summary.ok = false;
    summary.error = errMsg;
    if (runId) {
      await db
        .prepare('UPDATE marketing_cron_runs SET status=?, error_message=?, finished_at=? WHERE id=?')
        .bind('error', s(errMsg, 800), nowVN(), runId)
        .run();
    }
    return summary;
  } finally {
    await releaseCronLock(db, lockKey, ownerId);
  }
}

export async function handleMarketingRoutes(
  ctx: AuthCtx,
  req: Request,
  env: Env,
  u: URL,
  p: string,
  prefix: '/api/admin' | '/api/ai/v1'
): Promise<Response | null> {
  const db = env.DB;
  const m = req.method;
  const sub = p.slice(prefix.length);
  const runtimeColo = s((req as Row)?.cf?.colo || req.headers.get('cf-ray')?.split('-')[1] || '', 24);

  const isAi = ctx.kind === 'ai';
  const actorLabel = isAi ? `${ctx.token.name} (${ctx.token.prefix})` : String(ctx.user.email);

  const requirePerm = async (adminPerm: string, aiScope: string) => {
    if (isAi) {
      if (!ctx.scopes.includes(aiScope)) {
        await logApi(env, 'ai', actorLabel, m, p, aiScope, 403, ctx.ip, 'Forbidden marketing scope');
        throw bad(`AI Token không có quyền: ${aiScope}`, 403);
      }
    } else if (!hasPerm(ctx.perms, adminPerm)) {
      throw bad('Bạn không có quyền thực hiện thao tác này', 403);
    }
  };

  const requireGoogleAdmin = () => {
    if (isAi) throw bad('AI Token không được phép cấu hình tích hợp Google Cloud', 403);
    if (!hasPerm(ctx.perms, 'marketing.approve') && !hasPerm(ctx.perms, 'settings.write')) {
      throw bad('Bạn không có quyền cấu hình tích hợp Google Cloud', 403);
    }
  };

  const record = async (planId: number, itemId: number, action: string, detail = '', st: 'ok' | 'warn' | 'error' = 'ok') => {
    await logMarketing(db, planId, itemId, actorLabel, action, st, detail);
    if (!isAi) await log(env, ctx.user, action, detail);
    await logApi(env, ctx.kind, actorLabel, m, p, action, 200, ctx.ip, detail);
  };

  // =========================================================================
  // GOOGLE CLOUD WORKSPACE (GA4, GSC, GOOGLE DRIVE) — ADMIN UI ONLY
  // =========================================================================
  if (sub.startsWith('/google/')) {
    if (isAi) return bad('AI Token không được phép truy cập API cấu hình Google Cloud', 403);

    if (sub === '/google/status' && m === 'GET') {
      if (!hasPerm(ctx.perms, 'marketing.read') && !hasPerm(ctx.perms, 'reports.read')) {
        return bad('Bạn không có quyền xem trạng thái Google Cloud', 403);
      }
      const [gStatus, metaConn] = await Promise.all([
        getGoogleStatusSummary(env, u.origin),
        env.FB_PAGE_ID && env.FB_PAGE_ACCESS_TOKEN ? verifyMetaConnection(env) : Promise.resolve({ connected: false, status_label: 'Chưa kết nối' }),
      ]);
      return J({ ...gStatus, meta: metaConn });
    }

    if (sub === '/google/config' && (m === 'PUT' || m === 'POST')) {
      requireGoogleAdmin();
      const b = await body(req);
      const updates: Record<string, string> = { google_disconnected: '0' };
      if (b.project_id !== undefined) updates.google_cloud_project_id = s(b.project_id, 120);
      if (b.ga4_property_id !== undefined) updates.ga4_property_id = s(b.ga4_property_id, 60).replace(/^properties\//i, '');
      if (b.gsc_site_url !== undefined) updates.gsc_site_url = s(b.gsc_site_url, 250);
      if (b.drive_folder_id !== undefined) updates.google_drive_folder_id = s(b.drive_folder_id, 120);
      if (b.sheets_spreadsheet_id !== undefined) updates.google_sheets_spreadsheet_id = s(b.sheets_spreadsheet_id, 150);
      if (b.gemini_model !== undefined) {
        updates.gemini_model = resolveGeminiModel(b.gemini_model);
        updates.gemini_last_status = '';
        updates.gemini_last_error = '';
        updates.gemini_last_checked_at = '';
      }
      if (b.gemini_base_url !== undefined) {
        const rawGw = s(b.gemini_base_url, 300).trim();
        const cleanGw = rawGw ? normalizeGeminiBaseUrl(rawGw, false) : '';
        if (rawGw && !cleanGw) {
          return bad('Gemini Base URL / AI Gateway phải bắt đầu bằng https:// và trỏ tới tên miền công khai hợp lệ (không dùng localhost hoặc IP nội bộ).');
        }
        updates.gemini_base_url = cleanGw;
        updates.gemini_last_status = '';
        updates.gemini_last_error = '';
        updates.gemini_last_checked_at = '';
      }
      await setMarketingConfigValues(db, updates);
      await record(0, 0, 'google.config_update', `project=${updates.google_cloud_project_id || ''}, ga4=${updates.ga4_property_id || ''}${updates.gemini_base_url !== undefined ? `, gw=${updates.gemini_base_url || 'cleared'}` : ''}`);
      return J({ ok: true, ...(await getGoogleStatusSummary(env, u.origin)) });
    }

    if ((sub === '/google/test' || sub === '/google/verify' || sub === '/google/sync') && m === 'POST') {
      requireGoogleAdmin();
      const isSync = sub === '/google/sync';
      const result = await verifyGoogleConnections(env, u.origin, isSync);
      await record(0, 0, isSync ? 'google.sync' : 'google.test', `ga4=${result.ga4?.status_code}, gsc=${result.search_console?.status_code}, drive=${result.drive?.status_code}`);
      return J({ ok: true, ...result, status: await getGoogleStatusSummary(env, u.origin) });
    }

    if (sub === '/google/drive/folders' && m === 'GET') {
      requireGoogleAdmin();
      const res = await listDriveFolders(env);
      const access = await checkDriveFolderAccess(env);
      return J({ ...res, current_folder: access });
    }

    if (sub === '/google/sheets/preview' && m === 'POST') {
      requireGoogleAdmin();
      const b = await body(req);
      try {
        const preview = await previewGoogleSheetCatalog(env, s(b.spreadsheet_id, 150));
        await record(0, 0, 'google.sheets.preview', `tabs=${preview.tabs?.length || 0}, products=${preview.total_products || 0}`);
        return J({ ok: true, ...preview });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await record(0, 0, 'google.sheets.preview', message, 'error');
        return bad(message, 400);
      }
    }

    if (sub === '/google/sheets/sync' && m === 'POST') {
      requireGoogleAdmin();
      const b = await body(req);
      try {
        const spreadsheetId = s(b.spreadsheet_id, 150);
        if (spreadsheetId) await setMarketingConfigValues(db, { google_sheets_spreadsheet_id: spreadsheetId, google_disconnected: '0' });
        const result = await syncGoogleSheetCatalog(env, spreadsheetId, Math.max(0, n(b.offset)));
        await record(0, 0, 'google.sheets.sync', `synced=${result.synced || 0}, image_failures=${result.image_failures || 0}`, result.image_failures ? 'warn' : 'ok');
        return J(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await record(0, 0, 'google.sheets.sync', message, 'error');
        return bad(message, 400);
      }
    }

    if (sub === '/google/drive/export' && m === 'POST') {
      if (!hasPerm(ctx.perms, 'reports.read') && !hasPerm(ctx.perms, 'marketing.read')) {
        return bad('Bạn không có quyền xuất tài liệu lên Google Drive', 403);
      }
      const b = await body(req);
      const exportType = b.export_type === 'weekly_plan' ? 'weekly_plan' : 'monthly_report';
      const format = ['json', 'csv', 'html'].includes(String(b.format)) ? (String(b.format) as 'json' | 'csv' | 'html') : 'html';

      let doc: { file_name: string; mime_type: string; content: string };
      let periodKey = '';
      if (exportType === 'weekly_plan') {
        const planId = n(b.plan_id);
        const plan = planId
          ? await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(planId).first<Row>()
          : await db.prepare('SELECT * FROM marketing_plans WHERE week_key=?').bind(s(b.period_key, 20)).first<Row>();
        if (!plan) return bad('Không tìm thấy kế hoạch tuần để xuất lên Drive', 404);
        const items = (await db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(plan.id).all<Row>()).results;
        periodKey = String(plan.week_key || plan.month_key || plan.id);
        doc = formatWeeklyPlanForExport(plan, items, format);
      } else {
        const mk = normalizeMonthKey(b.period_key || b.month_key);
        periodKey = mk;
        const row = await db.prepare('SELECT * FROM marketing_reports WHERE month_key=?').bind(mk).first<Row>();
        const normalized = row ? normalizeMonthlyReportRow(row) : await buildMonthlyMarketingReport(env, mk, actorLabel, false, false);
        doc = formatMonthlyReportForExport(normalized, format);
      }

      const expRes = await exportDocumentToGoogleDrive(env, {
        export_type: exportType,
        period_key: periodKey,
        format,
        file_name: doc.file_name,
        mime_type: doc.mime_type,
        content: doc.content,
        actor: actorLabel,
      });
      await record(0, 0, 'google.drive_export', `${exportType}:${periodKey}:${format} -> ${expRes.ok ? expRes.drive_file_id : expRes.error}`, expRes.ok ? 'ok' : 'error');
      return J(expRes, expRes.ok ? 200 : 400);
    }

    if (sub === '/google/disconnect' && m === 'POST') {
      requireGoogleAdmin();
      const b = (await req.json().catch(() => ({}))) as Row;
      const updates: Record<string, string> = {
        google_disconnected: '1',
        google_last_checked_at: '',
        google_last_check_json: '',
      };
      if (b.clear_config) {
        updates.google_cloud_project_id = '';
        updates.ga4_property_id = '';
        updates.gsc_site_url = '';
        updates.google_drive_folder_id = '';
      }
      await setMarketingConfigValues(db, updates);
      await record(0, 0, 'google.disconnect', b.clear_config ? 'disconnected_and_cleared' : 'disconnected', 'warn');
      return J({ ok: true, ...(await getGoogleStatusSummary(env, u.origin)) });
    }

    return bad('Endpoint Google không tồn tại', 404);
  }

  if (!sub.startsWith('/marketing')) return null;
  let mm: RegExpExecArray | null;

  // 1. Secret/Provider status & overview
  if (sub === '/marketing/status' && m === 'GET') {
    await requirePerm('marketing.read', 'marketing:read');
    const [plansCountRow, itemRows, initialGoogleCfg] = await Promise.all([
      db.prepare('SELECT COUNT(*) c FROM marketing_plans').first<{ c: number }>(),
      db.prepare('SELECT status, item_type FROM marketing_items').all<Row>(),
      getEffectiveGoogleConfig(env),
    ]);
    let googleCfg = initialGoogleCfg;
    const rawSt = String(googleCfg.gemini_last_status || '');
    const rawErr = String(googleCfg.gemini_last_error || '');
    const stale503 = rawSt === 'high_demand' || (rawSt === 'error' && /\b503\b|unavailable|high demand|overloaded/i.test(rawErr));
    const lastCheckedMs = googleCfg.gemini_last_checked_at ? Date.parse(googleCfg.gemini_last_checked_at.replace(' ', 'T') + '+07:00') : 0;
    const regionMovedOrGw =
      rawSt === 'location_unsupported' &&
      ((runtimeColo && runtimeColo !== String(googleCfg.gemini_last_colo || '')) ||
        !!(googleCfg.gemini_base_url || env.GEMINI_BASE_URL) ||
        !lastCheckedMs ||
        Date.now() - lastCheckedMs > 60_000);
    const shouldAutoVerify =
      !isAi &&
      !!env.GEMINI_API_KEY &&
      (!rawSt || rawSt === 'unverified' || stale503 || regionMovedOrGw) &&
      (!lastCheckedMs || Date.now() - lastCheckedMs > 45_000);
    if (shouldAutoVerify) {
      await verifyGeminiConnection(env, runtimeColo).catch(() => null);
      googleCfg = await getEffectiveGoogleConfig(env);
    }
    return J({
      providers: getSocialConfigStatus(env, googleCfg),
      current_week: getIsoWeekInfo(),
      current_month: normalizeMonthKey(),
      totals: {
        plans: plansCountRow?.c || 0,
        ...summarizeItems(itemRows.results),
      },
    });
  }

  if (sub === '/marketing/config' && m === 'PUT') {
    if (isAi) return bad('AI Token không được phép thay đổi cấu hình AI model', 403);
    await requirePerm('marketing.approve', 'marketing:draft');
    const b = await body(req);
    const updates: Record<string, string> = {
      gemini_last_status: '',
      gemini_last_error: '',
      gemini_last_checked_at: '',
    };
    let model = '';
    if (b.gemini_model !== undefined) {
      model = resolveGeminiModel(b.gemini_model || DEFAULT_GEMINI_MODEL);
      updates.gemini_model = model;
    }
    if (b.gemini_base_url !== undefined) {
      const rawGw = s(b.gemini_base_url, 300).trim();
      const cleanGw = rawGw ? normalizeGeminiBaseUrl(rawGw, false) : '';
      if (rawGw && !cleanGw) {
        return bad('Gemini Base URL / AI Gateway phải bắt đầu bằng https:// và trỏ tới tên miền công khai hợp lệ (không dùng localhost hoặc IP nội bộ).');
      }
      updates.gemini_base_url = cleanGw;
    }
    if (!model) {
      const cfg = await getEffectiveGoogleConfig(env);
      model = cfg.gemini_model;
    }
    await setMarketingConfigValues(db, updates);
    await record(0, 0, 'marketing.config_update', `gemini_model=${model}${updates.gemini_base_url !== undefined ? `, gw=${updates.gemini_base_url || 'cleared'}` : ''}`);
    return J({ ok: true, gemini_model: model, gemini_base_url: updates.gemini_base_url });
  }

  if (sub === '/marketing/gemini/test' && m === 'POST') {
    if (isAi) return bad('AI Token không được phép kiểm tra cấu hình Gemini', 403);
    if (
      !hasPerm(ctx.perms, 'marketing.write') &&
      !hasPerm(ctx.perms, 'marketing.approve') &&
      !hasPerm(ctx.perms, 'reports.read') &&
      !hasPerm(ctx.perms, 'settings.write')
    ) {
      throw bad('Bạn không có quyền kiểm tra kết nối Gemini AI', 403);
    }
    const res = await verifyGeminiConnection(env, runtimeColo);
    const googleCfg = await getEffectiveGoogleConfig(env);
    await record(0, 0, 'marketing.gemini_test', `${res.status_code}${res.colo ? ` (${res.colo})` : ''}: ${res.error || res.reply || 'OK'}`, res.ok ? 'ok' : 'error');
    return J({ ...res, providers: getSocialConfigStatus(env, googleCfg) });
  }

  // 2. List plans & create plan (manual skeleton or AI Agent 22-item draft)
  if (sub === '/marketing/plans') {
    if (m === 'GET') {
      await requirePerm('marketing.read', 'marketing:read');
      const w: string[] = [];
      const a: unknown[] = [];
      if (u.searchParams.get('week_key')) {
        w.push('week_key=?');
        a.push(s(u.searchParams.get('week_key'), 20).toUpperCase());
      }
      if (u.searchParams.get('month_key')) {
        w.push('month_key=?');
        a.push(s(u.searchParams.get('month_key'), 10));
      }
      if (u.searchParams.get('status')) {
        w.push('status=?');
        a.push(s(u.searchParams.get('status'), 20));
      }
      const whereSql = w.length ? 'WHERE ' + w.join(' AND ') : '';
      const plans = (await db.prepare(`SELECT * FROM marketing_plans ${whereSql} ORDER BY id DESC LIMIT 200`).bind(...a).all<Row>()).results;
      const planIds = plans.map((x) => x.id);
      const itemsByPlan: Record<number, Row[]> = {};
      if (planIds.length) {
        const allItems = (
          await db
            .prepare(`SELECT plan_id, item_type, status, revision_no, approved_revision FROM marketing_items WHERE plan_id IN (${planIds.map(() => '?').join(',')})`)
            .bind(...planIds)
            .all<Row>()
        ).results;
        for (const it of allItems) {
          (itemsByPlan[it.plan_id] ||= []).push(it);
        }
      }
      return J({
        items: plans.map((pl) => ({ ...pl, summary_counts: summarizeItems(itemsByPlan[pl.id] || []) })),
      });
    }

    if (m === 'POST') {
      await requirePerm('marketing.write', 'marketing:draft');
      const b = await body(req);
      const planType = b.plan_type === 'monthly' ? 'monthly' : 'weekly';
      const scope = normalizeMarketingScope(b.scope);
      const productScheduledAt = s(b.product_scheduled_at, 30);
      const weekInfo = planType === 'weekly' ? (b.week_key ? normalizeWeekKey(b.week_key) : getIsoWeekInfo(b.start_date)) : null;
      const weekKey = weekInfo ? weekInfo.weekKey : '';
      const monthKey = weekInfo ? weekInfo.monthKey : normalizeMonthKey(b.month_key);
      const startDate = weekInfo ? weekInfo.startDate : s(b.start_date, 10) || `${monthKey}-01`;
      const endDate = weekInfo ? weekInfo.endDate : s(b.end_date, 10) || `${monthKey}-28`;

      const existingDup = weekKey
        ? await db.prepare('SELECT * FROM marketing_plans WHERE week_key=?').bind(weekKey).first<Row>()
        : null;
      if (existingDup && (scope === 'all' || Array.isArray(b.items) || planType !== 'weekly')) {
        return bad(`Tuần ${weekKey} đã có kế hoạch Marketing. Hãy mở kế hoạch hiện có để chỉnh sửa hoặc chọn phạm vi từng loại nội dung để tạo bổ sung.`, 409);
      }

      const title = s(b.title, 200) || (weekKey ? `Kế hoạch Marketing tuần ${weekKey}` : `Kế hoạch Marketing tháng ${monthKey}`);
      let incomingItems: Row[] = Array.isArray(b.items) ? b.items : [];
      let existingPlanItems: Row[] = [];
      let startOrder = 1;
      if (existingDup) {
        existingPlanItems = (await db.prepare('SELECT id,item_order,item_type,title,slug FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(existingDup.id).all<Row>()).results;
        startOrder = existingPlanItems.reduce((mx, r) => Math.max(mx, Number(r.item_order || 0)), 0) + 1;
      }

      if (!incomingItems.length && planType === 'weekly') {
        const [cats, pcats, mediaPool, sheetRows] = await Promise.all([
          db.prepare('SELECT id, name, slug FROM categories WHERE visible=1 ORDER BY sort,id').all<Row>(),
          db.prepare('SELECT id, name, slug FROM post_categories ORDER BY sort,id').all<Row>(),
          loadMarketingMediaPool(db),
          db
            .prepare("SELECT source_key, source_tab, source_row, product_json FROM marketing_sheet_products WHERE status='active' ORDER BY source_tab, source_row LIMIT 100")
            .all<Row>(),
        ]);
        const sheetProducts: Row[] = sheetRows.results.map((r) => {
          try {
            return { ...JSON.parse(String(r.product_json || '{}')), source_key: r.source_key, source_tab: r.source_tab, source_row: r.source_row };
          } catch {
            return {};
          }
        });
        const existingTitles = new Set(existingPlanItems.map((it) => String(it.title || '')).filter(Boolean));
        const existingSlugs = new Set(existingPlanItems.map((it) => String(it.slug || '')).filter(Boolean));
        incomingItems = buildManual22Skeleton(
          { weekKey, startDate },
          cats.results,
          pcats.results,
          mediaPool,
          sheetProducts,
          { scope, productScheduledAt, startOrder, existingTitles, existingSlugs }
        );
      }
      if (!incomingItems.length) return bad('Cần cung cấp danh sách items cho kế hoạch');
      const badItem = incomingItems.find((it) => isIncompleteMarketingTitle(it?.title));
      if (badItem) {
        return bad(`Mục "${s(badItem?.title, 120) || 'Chưa đặt tên'}" chưa hoàn thiện tên. Vui lòng đặt tên đầy đủ cho từng sản phẩm, bài viết và bài đăng Fanpage trước khi lưu kế hoạch.`, 400);
      }

      const initialStatus: 'draft' | 'pending_review' = b.submit_review ? 'pending_review' : 'draft';
      if (existingDup) {
        const existingPlanId = Number(existingDup.id);
        await insertMarketingItemsBatch(db, existingPlanId, weekKey, incomingItems.slice(0, 40), initialStatus, actorLabel);
        await recomputePlanStatus(db, existingPlanId);
        await record(existingPlanId, 0, 'plan.append_scope', `${weekKey}:${scope} (+${incomingItems.length} items)`);
        const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(existingPlanId).first<Row>();
        const items = (await db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(existingPlanId).all<Row>()).results.map(hydrateMarketingItem);
        return J({ ok: true, id: existingPlanId, appended: true, added_count: incomingItems.length, scope, plan, items, summary_counts: summarizeItems(items) }, 201);
      }

      let planId = 0;
      try {
        const res = await db
          .prepare(
            'INSERT INTO marketing_plans(title,plan_type,week_key,month_key,start_date,end_date,status,summary,ai_provider,ai_model,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)'
          )
          .bind(title, planType, weekKey, monthKey, startDate, endDate, initialStatus, s(b.summary, 1000), isAi ? 'ai_agent' : 'manual', s(b.ai_model, 60), actorLabel)
          .run();
        planId = Number(res.meta?.last_row_id || 0);
      } catch (e) {
        if (isConflictErr(e)) return bad(`Kế hoạch tuần ${weekKey} đã tồn tại`, 409);
        throw e;
      }

      await insertMarketingItemsBatch(db, planId, weekKey, incomingItems.slice(0, 40), initialStatus, actorLabel);
      await record(planId, 0, 'plan.create', `${title} (${incomingItems.length} items, scope=${scope})`);
      const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(planId).first<Row>();
      const items = (await db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(planId).all<Row>()).results.map(hydrateMarketingItem);
      return J({ ok: true, id: planId, scope, plan, items, summary_counts: summarizeItems(items) }, 201);
    }
  }

  // 3. Generate weekly plan (full 22 items or single content type) using Gemini API
  if (sub === '/marketing/plans/generate-weekly' && m === 'POST') {
    await requirePerm('marketing.write', 'marketing:draft');
    const b = await body(req);
    const scope = normalizeMarketingScope(b.scope);
    const productScheduledAt = s(b.product_scheduled_at, 30);
    const weekInfo = b.week_key ? normalizeWeekKey(b.week_key) : getIsoWeekInfo(b.start_date);
    const existing = await db.prepare('SELECT * FROM marketing_plans WHERE week_key=?').bind(weekInfo.weekKey).first<Row>();
    const appendMode = !!existing && !b.replace_draft && scope !== 'all';

    if (existing && !b.replace_draft && scope === 'all') {
      return bad(`Tuần ${weekInfo.weekKey} đã có kế hoạch (mã ${existing.id}). Không tạo trùng toàn tuần để tránh lặp nội dung — bạn có thể chọn tạo bổ sung từng loại (Sản phẩm, Bài viết, Kinh nghiệm hoặc Fanpage).`, 409);
    }
    if (existing && b.replace_draft) {
      if (Number(existing.approved_version || 0) > 0 || ['approved', 'scheduled', 'published', 'partial'].includes(String(existing.status))) {
        return bad('Kế hoạch tuần này đã được duyệt hoặc xuất bản, không thể ghi đè tự động.', 409);
      }
    }

    const existingPlanItems = appendMode && existing
      ? (await db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(existing.id).all<Row>()).results
      : [];
    const startOrder = appendMode
      ? existingPlanItems.reduce((mx, r) => Math.max(mx, Number(r.item_order || 0)), 0) + 1
      : 1;

    await logMarketing(
      db,
      Number(existing?.id || 0),
      0,
      actorLabel,
      'plan.google_sheets_snapshot',
      'ok',
      'Using the latest active Google Sheets catalog snapshot; synchronize Sheets separately before generating if the source has changed.'
    );
    const gen = await generateWeekly22PlanWithGemini(env, weekInfo, s(b.focus_note, 400), runtimeColo, {
      scope,
      productScheduledAt,
      startOrder,
      existingPlanItems,
    });
    if (!gen.ok || !gen.items?.length) {
      await logMarketing(db, existing?.id || 0, 0, actorLabel, 'plan.generate_gemini', 'error', gen.error || 'Gemini failed');
      const googleCfg = await getEffectiveGoogleConfig(env);
      const codeNum =
        gen.code === 'GEMINI_NOT_CONFIGURED' || gen.code === 'GEMINI_UNAVAILABLE'
          ? 503
          : gen.code === 'GEMINI_QUOTA_EXCEEDED'
            ? 429
            : 502;
      return J({ error: gen.error, code: gen.code, provider: gen.provider, model: gen.model, providers: getSocialConfigStatus(env, googleCfg) }, codeNum);
    }

    let planId = existing ? Number(existing.id) : 0;
    if (existing && appendMode) {
      await insertMarketingItemsBatch(db, planId, weekInfo.weekKey, gen.items, 'pending_review', actorLabel);
      await db
        .prepare("UPDATE marketing_plans SET ai_provider=?, ai_model=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
        .bind(gen.provider, gen.model, planId)
        .run();
      await recomputePlanStatus(db, planId);
      await record(planId, 0, 'plan.generate_gemini_scope', `${weekInfo.weekKey}:${scope} (+${gen.items.length} items, ${gen.model})`);
      const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(planId).first<Row>();
      const items = (await db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(planId).all<Row>()).results.map(hydrateMarketingItem);
      return J({ ok: true, id: planId, appended: true, added_count: gen.items.length, scope, plan, items, summary_counts: summarizeItems(items) }, 201);
    }

    if (existing) {
      await db.prepare('DELETE FROM marketing_items WHERE plan_id=?').bind(planId).run();
      await db
        .prepare(
          "UPDATE marketing_plans SET title=?, summary=?, status='pending_review', ai_provider=?, ai_model=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
        )
        .bind(
          s(b.title, 200) || `Kế hoạch AI Marketing tuần ${weekInfo.weekKey}`,
          gen.plan_summary || '',
          gen.provider,
          gen.model,
          planId
        )
        .run();
    } else {
      const res = await db
        .prepare(
          "INSERT INTO marketing_plans(title,plan_type,week_key,month_key,start_date,end_date,status,summary,ai_provider,ai_model,created_by) VALUES(?,?,?,?,?,?,'pending_review',?,?,?,?)"
        )
        .bind(
          s(b.title, 200) || `Kế hoạch AI Marketing tuần ${weekInfo.weekKey}`,
          'weekly',
          weekInfo.weekKey,
          weekInfo.monthKey,
          weekInfo.startDate,
          weekInfo.endDate,
          gen.plan_summary || '',
          gen.provider,
          gen.model,
          actorLabel
        )
        .run();
      planId = Number(res.meta?.last_row_id || 0);
    }

    await insertMarketingItemsBatch(db, planId, weekInfo.weekKey, gen.items, 'pending_review', actorLabel);
    await record(planId, 0, 'plan.generate_gemini', `${weekInfo.weekKey}: ${gen.items.length} items (${scope}, ${gen.model})`);
    const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(planId).first<Row>();
    const items = (await db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(planId).all<Row>()).results.map(hydrateMarketingItem);
    return J({ ok: true, id: planId, scope, plan, items, summary_counts: summarizeItems(items) }, 201);
  }

  const repairIncompletePlanItems = async (plan: Row): Promise<number> => {
    const planId = Number(plan.id);
    const rawItems = (await db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(planId).all<Row>()).results;
    const candidates = rawItems.filter(
      (it) =>
        ['draft', 'pending_review'].includes(String(it.status)) &&
        Number(it.approved_revision || 0) === 0 &&
        Number(it.target_id || 0) === 0 &&
        (isIncompleteMarketingTitle(it.title) || !normImg(it.image_url))
    );
    if (!candidates.length) return 0;

    const [cats, pcats, mediaPool, sheetRows] = await Promise.all([
      db.prepare('SELECT id, name, slug FROM categories WHERE visible=1 ORDER BY sort,id').all<Row>(),
      db.prepare('SELECT id, name, slug FROM post_categories ORDER BY sort,id').all<Row>(),
      loadMarketingMediaPool(db),
      db
        .prepare("SELECT source_key, source_tab, source_row, product_json FROM marketing_sheet_products WHERE status='active' ORDER BY source_tab, source_row LIMIT 100")
        .all<Row>(),
    ]);
    const sheetProducts: Row[] = sheetRows.results.map((r) => {
      try {
        return { ...JSON.parse(String(r.product_json || '{}')), source_key: r.source_key, source_tab: r.source_tab, source_row: r.source_row };
      } catch {
        return {};
      }
    });
    const usedTitles = new Set(rawItems.filter((it) => !isIncompleteMarketingTitle(it.title)).map((it) => String(it.title).trim().toLowerCase()));
    const usedSlugs = new Set(rawItems.map((it) => String(it.slug || '').trim()).filter(Boolean));
    const skel = buildManual22Skeleton(
      { weekKey: String(plan.week_key || getIsoWeekInfo().weekKey), startDate: String(plan.start_date || getIsoWeekInfo().startDate) },
      cats.results,
      pcats.results,
      mediaPool,
      sheetProducts
    );
    const byType = (t: string) => skel.filter((x) => x.item_type === t);
    const cursors: Record<string, number> = { product: 0, post: 0, care_guide: 0, fanpage: 0 };
    const stmts: ReturnType<D1Database['prepare']>[] = [];

    for (const it of candidates) {
      const needsTitleRepair = isIncompleteMarketingTitle(it.title);
      const needsImageRepair = !normImg(it.image_url);
      const pool = byType(String(it.item_type));
      if (!pool.length) continue;
      let tpl: Row | null = null;
      for (let step = 0; step < pool.length; step++) {
        const probe = pool[(cursors[String(it.item_type)] + step) % pool.length];
        if (!needsTitleRepair || !usedTitles.has(String(probe.title || '').trim().toLowerCase())) {
          tpl = probe;
          cursors[String(it.item_type)] = (cursors[String(it.item_type)] + step + 1) % pool.length;
          break;
        }
      }
      if (!tpl) {
        tpl = pool[cursors[String(it.item_type)] % pool.length];
        cursors[String(it.item_type)]++;
      }

      if (!needsTitleRepair && needsImageRepair) {
        const nextImg = normImg(tpl.image_url);
        if (!nextImg) continue;
        const curGal = parseJsonArr(it.gallery_json);
        const nextGal = cleanImgArr(Array.from(new Set([nextImg, ...curGal])).slice(0, 6));
        stmts.push(
          db
            .prepare('UPDATE marketing_items SET image_url=?, gallery_json=?, updated_by=?, updated_at=CURRENT_TIMESTAMP WHERE id=?')
            .bind(nextImg, nextGal || JSON.stringify([nextImg]), actorLabel, it.id)
        );
        continue;
      }

      const nextTitle = s(tpl.title, 200);
      let nextSlug = it.item_type === 'fanpage' ? '' : slugify(String(tpl.slug || nextTitle));
      if (nextSlug && usedSlugs.has(nextSlug)) nextSlug = `${nextSlug.slice(0, 88)}-${it.id}`;
      if (nextSlug) usedSlugs.add(nextSlug);
      usedTitles.add(nextTitle.toLowerCase());

      const tplPayload = (tpl.payload && typeof tpl.payload === 'object' ? tpl.payload : {}) as Row;
      const curPayload = parseJsonObj(it.payload_json);
      const isSheetBacked = it.item_type === 'product' && tplPayload.source_sheet_approved === true;
      const repairedImg = normImg(it.image_url) || normImg(tpl.image_url);
      const curGal = parseJsonArr(it.gallery_json);
      const tplGal = parseJsonArr(tpl.gallery_json);
      const repairedGal = cleanImgArr(Array.from(new Set([...(repairedImg ? [repairedImg] : []), ...curGal, ...tplGal])).slice(0, 6));

      if (isSheetBacked) {
        const nextImg = normImg(tpl.image_url) || repairedImg;
        const nextGal = typeof tpl.gallery_json === 'string' && tplGal.length ? tpl.gallery_json : repairedGal;
        stmts.push(
          db
            .prepare(
              `UPDATE marketing_items SET
                title=?, slug=?, category_id=?, proposed_price=?, price_mode=?, price_approved=?, specs_verified=?,
                verified_notes=?, primary_keyword=?, secondary_keywords=?, seo_title=?, seo_desc=?,
                image_url=?, gallery_json=?, payload_json=?, updated_by=?, updated_at=CURRENT_TIMESTAMP
              WHERE id=?`
            )
            .bind(
              nextTitle,
              nextSlug,
              tpl.category_id ? n(tpl.category_id) : it.category_id,
              n(tpl.proposed_price),
              tpl.price_mode === 'fixed' ? 'fixed' : 'contact',
              1,
              1,
              s(tpl.verified_notes, 500),
              s(it.primary_keyword || tpl.primary_keyword, 120),
              s(it.secondary_keywords || tpl.secondary_keywords, 300),
              `${nextTitle} – T Flora`,
              s(tpl.seo_desc || it.seo_desc, 300),
              nextImg,
              nextGal || it.gallery_json || '[]',
              JSON.stringify({ ...curPayload, ...tplPayload }),
              actorLabel,
              it.id
            )
        );
      } else {
        const nextPayload = { ...tplPayload, ...curPayload };
        if (it.item_type === 'product') {
          if (!s(nextPayload.short_desc, 500) && tplPayload.short_desc) nextPayload.short_desc = tplPayload.short_desc;
          if (!s(nextPayload.description, 8000) && tplPayload.description) nextPayload.description = tplPayload.description;
          if (!s(nextPayload.flower_type, 250) && tplPayload.flower_type) nextPayload.flower_type = tplPayload.flower_type;
          if (!s(nextPayload.color, 120) && tplPayload.color) nextPayload.color = tplPayload.color;
          if (!s(nextPayload.size, 120) && tplPayload.size) nextPayload.size = tplPayload.size;
          if (!s(nextPayload.occasion, 200) && tplPayload.occasion) nextPayload.occasion = tplPayload.occasion;
        }
        const nextSeoTitle = isIncompleteMarketingTitle(it.seo_title) || !s(it.seo_title, 120) ? `${nextTitle} – T Flora` : s(it.seo_title, 120);
        stmts.push(
          db
            .prepare(
              `UPDATE marketing_items SET
                title=?, slug=?, seo_title=?, primary_keyword=?, secondary_keywords=?, image_url=?, gallery_json=?, payload_json=?, updated_by=?, updated_at=CURRENT_TIMESTAMP
              WHERE id=?`
            )
            .bind(
              nextTitle,
              nextSlug,
              nextSeoTitle,
              s(it.primary_keyword || tpl.primary_keyword, 120),
              s(it.secondary_keywords || tpl.secondary_keywords, 300),
              repairedImg,
              repairedGal || it.gallery_json || '[]',
              JSON.stringify(nextPayload),
              actorLabel,
              it.id
            )
        );
      }
    }
    if (stmts.length) {
      await db.batch(stmts);
      await logMarketing(db, planId, 0, actorLabel, 'plan.repair_placeholders', 'ok', `Đã tự động hoàn thiện ${stmts.length} mục nháp (tiêu đề / hình ảnh)`);
    }
    return stmts.length;
  };

  // 4. Plan detail, edit, bulk approve, publish
  if ((mm = /^\/marketing\/plans\/(\d+)$/.exec(sub))) {
    const planId = +mm[1];
    const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(planId).first<Row>();
    if (!plan) return bad('Không tìm thấy kế hoạch Marketing', 404);

    if (m === 'GET') {
      await requirePerm('marketing.read', 'marketing:read');
      await repairIncompletePlanItems(plan).catch(() => 0);
      const [itemsRes, revsRes, logsRes] = await Promise.all([
        db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(planId).all<Row>(),
        db.prepare('SELECT id,plan_id,version,approved_by,approved_at,note FROM marketing_plan_revisions WHERE plan_id=? ORDER BY version DESC').bind(planId).all<Row>(),
        db.prepare('SELECT * FROM marketing_logs WHERE plan_id=? ORDER BY id DESC LIMIT 60').bind(planId).all<Row>(),
      ]);
      const items = itemsRes.results.map(hydrateMarketingItem);
      return J({ plan, items, summary_counts: summarizeItems(items), revisions: revsRes.results, logs: logsRes.results });
    }

    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('marketing.write', 'marketing:draft');
      const b = await body(req);
      await db
        .prepare('UPDATE marketing_plans SET title=?, summary=?, updated_at=CURRENT_TIMESTAMP WHERE id=?')
        .bind(b.title !== undefined ? s(b.title, 200) : plan.title, b.summary !== undefined ? s(b.summary, 1000) : plan.summary, planId)
        .run();
      await record(planId, 0, 'plan.update', String(planId));
      const updated = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(planId).first<Row>();
      return J({ ok: true, plan: updated });
    }

    if (m === 'DELETE') {
      if (isAi) return bad('AI Token không được phép xóa kế hoạch Marketing', 403);
      await requirePerm('marketing.approve', 'marketing:draft');
      if (Number(plan.approved_version || 0) > 0 && ['published', 'scheduled', 'partial'].includes(String(plan.status))) {
        return bad('Không thể xóa kế hoạch đã triển khai xuất bản', 409);
      }
      await db.prepare('DELETE FROM marketing_plans WHERE id=?').bind(planId).run();
      await log(env, ctx.user, 'marketing.plan_delete', String(planId));
      return J({ ok: true });
    }
  }

  // One-click bulk approve weekly plan (HUMAN ADMIN ONLY — never auto-verifies specs or unapproved fixed prices!)
  if ((mm = /^\/marketing\/plans\/(\d+)\/approve$/.exec(sub)) && m === 'POST') {
    if (isAi) return bad('Bước duyệt kế hoạch bắt buộc do quản trị viên thực hiện trực tiếp trên hệ thống', 403);
    await requirePerm('marketing.approve', 'marketing:draft');
    const planId = +mm[1];
    const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(planId).first<Row>();
    if (!plan) return bad('Không tìm thấy kế hoạch Marketing', 404);

    await repairIncompletePlanItems(plan).catch(() => 0);

    const b = (await req.json().catch(() => ({}))) as Row;
    // Strict opt-in ONLY: defaults to false so bulk approve NEVER blindly approves unverified fixed prices
    const approveVerifiedFixedPrices = b.approve_prices === true;
    const note = s(b.note, 300) || 'Duyệt tập trung kế hoạch tuần';
    const items = (await db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(planId).all<Row>()).results;
    if (!items.length) return bad('Kế hoạch chưa có nội dung để duyệt', 400);

    const nextVer = Number(plan.approved_version || 0) + 1;
    const now = nowVN();

    const blockedProducts: Row[] = [];
    const stmts: ReturnType<D1Database['prepare']>[] = [];

    for (const it of items) {
      if (['published', 'scheduled'].includes(String(it.status))) continue;

      if (isIncompleteMarketingTitle(it.title)) {
        blockedProducts.push({ id: it.id, item_order: it.item_order, title: it.title, reason: 'Tên nội dung chưa hoàn thiện (không được để tên mẫu hoặc gắn #số thứ tự); cần cập nhật tên đầy đủ trước khi duyệt' });
        continue;
      }

      if (it.item_type === 'product') {
        if (Number(it.specs_verified || 0) !== 1) {
          blockedProducts.push({ id: it.id, item_order: it.item_order, title: it.title, reason: 'Chưa xác minh thông số (specs_verified=0)' });
          continue;
        }
        if (it.price_mode === 'fixed' && !approveVerifiedFixedPrices && Number(it.price_approved || 0) !== 1) {
          blockedProducts.push({ id: it.id, item_order: it.item_order, title: it.title, reason: 'Sản phẩm giá cố định chưa duyệt giá bán' });
          continue;
        }
        const priceOk = it.price_mode !== 'fixed' ? 1 : approveVerifiedFixedPrices || Number(it.price_approved || 0) === 1 ? 1 : 0;
        stmts.push(
          db
            .prepare(
              "UPDATE marketing_items SET status='approved', approved_revision=revision_no, price_approved=?, error_code='', error_message='', updated_by=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
            )
            .bind(priceOk, actorLabel, it.id)
        );
        continue;
      }

      stmts.push(
        db
          .prepare(
            "UPDATE marketing_items SET status='approved', approved_revision=revision_no, price_approved=1, error_code='', error_message='', updated_by=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
          )
          .bind(actorLabel, it.id)
      );
    }

    if (stmts.length) await db.batch(stmts);

    const refreshed = (await db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(planId).all<Row>()).results;
    await db
      .prepare('INSERT INTO marketing_plan_revisions(plan_id,version,approved_by,approved_at,note,items_snapshot_json) VALUES(?,?,?,?,?,?)')
      .bind(planId, nextVer, actorLabel, now, note, JSON.stringify(refreshed))
      .run();
    await db
      .prepare('UPDATE marketing_plans SET approved_version=?, approved_by=?, approved_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?')
      .bind(nextVer, actorLabel, now, planId)
      .run();

    const pubResults: Row[] = [];
    if (b.publish_now === true && hasPerm(ctx.perms, 'marketing.publish')) {
      const updatedPlan = (await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(planId).first<Row>()) || { ...plan, approved_version: nextVer };
      const imgCache = new Map<string, Promise<{ ok: boolean; permanent?: boolean; transient?: boolean; error?: string }>>();
      for (const it of refreshed) {
        if (it.status !== 'approved') continue;
        const r = await publishApprovedItem(env, it, updatedPlan, u.origin, actorLabel, true, { publishNow: true, verifiedImageCache: imgCache });
        pubResults.push({ id: it.id, item_type: it.item_type, title: it.title, ...r });
      }
    }

    const nextPlanStatus = await recomputePlanStatus(db, planId);
    const pubOkCount = pubResults.filter((r) => r.ok).length;
    const pubFailCount = pubResults.length - pubOkCount;
    await record(
      planId,
      0,
      'plan.approve',
      `v${nextVer} (approved=${stmts.length}, blocked=${blockedProducts.length}, published=${pubOkCount}, failed=${pubFailCount})`,
      blockedProducts.length || pubFailCount ? 'warn' : 'ok'
    );
    return J({
      ok: true,
      approved_version: nextVer,
      status: nextPlanStatus,
      approved_items: stmts.length,
      blocked_unverified_products: blockedProducts,
      published: pubOkCount,
      failed: pubFailCount,
      results: pubResults,
    });
  }

  // Publish approved items of a plan
  if ((mm = /^\/marketing\/plans\/(\d+)\/publish$/.exec(sub)) && m === 'POST') {
    await requirePerm('marketing.publish', 'marketing:publish');
    const planId = +mm[1];
    const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(planId).first<Row>();
    if (!plan) return bad('Không tìm thấy kế hoạch Marketing', 404);
    if (Number(plan.approved_version || 0) <= 0) {
      return bad('Kế hoạch chưa được duyệt. Vui lòng duyệt kế hoạch trước khi triển khai xuất bản.', 409);
    }

    const b = (await req.json().catch(() => ({}))) as Row;
    const onlyIds = Array.isArray(b.item_ids) ? new Set(b.item_ids.map((x: unknown) => n(x)).filter(Boolean)) : null;
    const includeFailed = !!b.retry_failed;
    const publishNow = b.publish_now === true;
    const allItems = (await db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(planId).all<Row>()).results;
    const candidates = allItems.filter((it) => {
      if (onlyIds && !onlyIds.has(Number(it.id))) return false;
      if (it.status === 'approved') return true;
      if (includeFailed && it.status === 'failed') return true;
      return false;
    });

    if (!candidates.length) {
      const unapprovedPending = allItems.some((it) => ['draft', 'pending_review'].includes(String(it.status)));
      return bad(
        unapprovedPending
          ? 'Các nội dung trong kế hoạch vẫn đang chờ duyệt hoặc chưa được xác minh thông số sản phẩm.'
          : 'Không có mục nào ở trạng thái đã duyệt (approved) sẵn sàng xuất bản.',
        409
      );
    }

    const results: Row[] = [];
    const imgCache = new Map<string, Promise<{ ok: boolean; permanent?: boolean; transient?: boolean; error?: string }>>();
    for (const it of candidates) {
      const r = await publishApprovedItem(env, it, plan, u.origin, actorLabel, includeFailed, { publishNow, verifiedImageCache: imgCache });
      results.push({ id: it.id, item_type: it.item_type, title: it.title, ...r });
    }
    const nextPlanStatus = await recomputePlanStatus(db, planId);
    const okCount = results.filter((r) => r.ok).length;
    const failCount = results.length - okCount;
    await record(planId, 0, 'plan.publish', `ok=${okCount}, failed=${failCount}`, failCount > 0 ? 'warn' : 'ok');
    return J({ ok: failCount === 0, plan_status: nextPlanStatus, published: okCount, failed: failCount, results });
  }

  // 5. Individual item edit / review / single approve / retry / manual confirm / sync social
  if ((mm = /^\/marketing\/items\/(\d+)$/.exec(sub))) {
    const itemId = +mm[1];
    const item = await db.prepare('SELECT * FROM marketing_items WHERE id=?').bind(itemId).first<Row>();
    if (!item) return bad('Không tìm thấy nội dung Marketing', 404);

    if (m === 'GET') {
      await requirePerm('marketing.read', 'marketing:read');
      return J(hydrateMarketingItem(item));
    }

    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('marketing.write', 'marketing:draft');
      if (item.status === 'published') {
        return bad('Mục này đã xuất bản. Hãy chỉnh sửa trực tiếp trong Sản phẩm / Bài viết tương ứng.', 409);
      }
      const b = await body(req);

      if (b.payload && typeof b.payload === 'object' && hasDisallowedAdsFields(b.payload as Row)) {
        return bad('Không được phép bật quảng cáo trả phí (is_ad / boost) trên bài đăng Fanpage.', 400);
      }

      const nextTitle = b.title !== undefined ? s(b.title, 200) : item.title;
      const nextSlug = item.item_type === 'fanpage' ? '' : slugify(b.slug !== undefined ? s(b.slug, 120) : s(item.slug || nextTitle, 120));
      const nextCatId = b.category_id !== undefined ? (n(b.category_id) || null) : item.category_id;
      const nextPcatId = b.post_category_id !== undefined ? (n(b.post_category_id) || null) : item.post_category_id;

      // AI Tokens can NEVER set specs_verified=1, price_approved=1, or switch product to fixed price
      let nextPriceMode = b.price_mode !== undefined ? (b.price_mode === 'fixed' ? 'fixed' : 'contact') : item.price_mode;
      let nextPrice = b.proposed_price !== undefined ? n(b.proposed_price) : n(item.proposed_price);
      let nextSpecsVerified = b.specs_verified !== undefined ? (b.specs_verified ? 1 : 0) : item.specs_verified;

      if (isAi && item.item_type === 'product') {
        nextSpecsVerified = 0;
        if (b.price_mode !== undefined || b.proposed_price !== undefined) {
          nextPriceMode = 'contact';
          nextPrice = 0;
        }
      }

      const nextImg = b.image_url !== undefined ? normImg(b.image_url) : item.image_url;
      if (nextImg && !isImgUrl(nextImg)) return bad('URL ảnh không hợp lệ');
      const nextGal = b.gallery !== undefined || b.gallery_urls !== undefined ? cleanImgArr(b.gallery ?? b.gallery_urls) || '[]' : item.gallery_json;
      const curPayload = parseJsonObj(item.payload_json);
      const nextPayloadObj = b.payload && typeof b.payload === 'object' ? { ...curPayload, ...b.payload } : curPayload;
      const nextPayloadJson = JSON.stringify(nextPayloadObj);
      const nextSched = b.scheduled_at !== undefined ? s(b.scheduled_at, 30).replace('T', ' ') : item.scheduled_at;
      const nextVerifiedNotes = b.verified_notes !== undefined ? s(b.verified_notes, 500) : item.verified_notes;

      const contentChanged =
        nextTitle !== item.title ||
        nextSlug !== item.slug ||
        nextPrice !== Number(item.proposed_price || 0) ||
        nextPriceMode !== item.price_mode ||
        nextImg !== item.image_url ||
        nextGal !== item.gallery_json ||
        nextPayloadJson !== item.payload_json ||
        nextSched !== item.scheduled_at ||
        (item.item_type === 'product' && nextSpecsVerified !== Number(item.specs_verified || 0)) ||
        (b.seo_title !== undefined && s(b.seo_title, 120) !== item.seo_title) ||
        (b.seo_desc !== undefined && s(b.seo_desc, 300) !== item.seo_desc);

      const wasApproved = Number(item.approved_revision || 0) > 0 && ['approved', 'scheduled', 'failed'].includes(String(item.status));
      const nextRevision = contentChanged && wasApproved ? Number(item.revision_no || 1) + 1 : Number(item.revision_no || 1);
      const nextStatus = contentChanged && wasApproved ? 'pending_review' : b.submit_review ? 'pending_review' : item.status;
      const priceChanged = nextPrice !== Number(item.proposed_price || 0) || nextPriceMode !== item.price_mode;
      const nextPriceApproved = isAi || priceChanged || !nextSpecsVerified ? 0 : item.price_approved;

      await db
        .prepare(
          `UPDATE marketing_items SET
            title=?, slug=?, category_id=?, post_category_id=?, proposed_price=?, price_mode=?, price_approved=?,
            specs_verified=?, verified_notes=?, primary_keyword=?, secondary_keywords=?, seo_title=?, seo_desc=?,
            image_url=?, gallery_json=?, payload_json=?, scheduled_at=?, status=?, revision_no=?, updated_by=?, updated_at=CURRENT_TIMESTAMP
          WHERE id=?`
        )
        .bind(
          nextTitle,
          nextSlug,
          nextCatId,
          nextPcatId,
          nextPrice,
          nextPriceMode,
          nextPriceApproved,
          nextSpecsVerified,
          nextVerifiedNotes,
          b.primary_keyword !== undefined ? s(b.primary_keyword, 120) : item.primary_keyword,
          b.secondary_keywords !== undefined ? s(b.secondary_keywords, 300) : item.secondary_keywords,
          b.seo_title !== undefined ? s(b.seo_title, 120) : item.seo_title,
          b.seo_desc !== undefined ? s(b.seo_desc, 300) : item.seo_desc,
          nextImg,
          nextGal,
          nextPayloadJson,
          nextSched,
          nextStatus,
          nextRevision,
          actorLabel,
          itemId
        )
        .run();

      await recomputePlanStatus(db, Number(item.plan_id));
      await record(
        Number(item.plan_id),
        itemId,
        contentChanged && wasApproved ? 'item.edited_requires_reapproval' : 'item.update',
        `rev=${nextRevision}, status=${nextStatus}`,
        contentChanged && wasApproved ? 'warn' : 'ok'
      );
      const updated = await db.prepare('SELECT * FROM marketing_items WHERE id=?').bind(itemId).first<Row>();
      return J({ ok: true, item: hydrateMarketingItem(updated!) });
    }

    if (m === 'DELETE') {
      if (isAi) return bad('AI Token không được phép xóa nội dung Marketing', 403);
      await requirePerm('marketing.write', 'marketing:draft');
      if (!['draft', 'pending_review'].includes(String(item.status)) ||
          Number(item.approved_revision || 0) > 0 ||
          Number(item.target_id || 0) > 0 ||
          String(item.external_post_id || '').trim() ||
          String(item.published_at || '').trim()) {
        return bad('Chỉ được xóa nội dung nháp hoặc chờ duyệt chưa từng được duyệt, lên lịch hay xuất bản.', 409);
      }
      await db.prepare('DELETE FROM marketing_items WHERE id=? AND plan_id=?').bind(itemId, item.plan_id).run();
      await recomputePlanStatus(db, Number(item.plan_id));
      await record(Number(item.plan_id), itemId, 'item.delete', 'Quản trị viên đã xóa mục nháp/chờ duyệt riêng lẻ');
      return J({ ok: true, deleted_id: itemId, plan_id: Number(item.plan_id) });
    }
  }

  if ((mm = /^\/marketing\/items\/(\d+)\/approve$/.exec(sub)) && m === 'POST') {
    if (isAi) return bad('AI Token không được phép tự duyệt nội dung', 403);
    await requirePerm('marketing.approve', 'marketing:draft');
    const itemId = +mm[1];
    const item = await db.prepare('SELECT * FROM marketing_items WHERE id=?').bind(itemId).first<Row>();
    if (!item) return bad('Không tìm thấy nội dung', 404);
    const b = (await req.json().catch(() => ({}))) as Row;
    if (isIncompleteMarketingTitle(item.title)) {
      return bad('Tên nội dung vẫn chưa hoàn thiện (không dùng tên mẫu hoặc #số thứ tự). Hãy đặt tên đầy đủ trước khi duyệt.', 409);
    }

    let specsOk = Number(item.specs_verified || 0);
    if (b.specs_verified === true) specsOk = 1;
    let priceOk = Number(item.price_approved || 0);
    if (b.price_approved === true) priceOk = 1;
    else if (b.price_approved === false) priceOk = 0;

    if (item.item_type === 'product') {
      if (specsOk !== 1) {
        return bad('Sản phẩm cần được chủ shop đánh dấu xác minh thông số (specs_verified) trước khi duyệt.', 409);
      }
      if (item.price_mode === 'fixed' && (priceOk !== 1 || n(item.proposed_price) <= 0)) {
        return bad('Sản phẩm giá bán cụ thể cần giá > 0 và được xác nhận duyệt giá (price_approved).', 409);
      }
      if (item.price_mode !== 'fixed') priceOk = 1;
    } else {
      priceOk = 1;
    }

    await db
      .prepare("UPDATE marketing_items SET status='approved', approved_revision=revision_no, specs_verified=?, price_approved=?, error_code='', error_message='', updated_by=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
      .bind(specsOk, priceOk, actorLabel, itemId)
      .run();
    await db
      .prepare("UPDATE marketing_plans SET approved_version=MAX(1,approved_version), approved_by=?, approved_at=? WHERE id=? AND approved_version=0")
      .bind(actorLabel, nowVN(), item.plan_id)
      .run();

    let publishResult: { ok: boolean; status: string; target_id?: number; external_url?: string; error?: string; error_code?: string } | null = null;
    if (b.publish_now !== false && hasPerm(ctx.perms, 'marketing.publish')) {
      const [freshItem, freshPlan] = await Promise.all([
        db.prepare('SELECT * FROM marketing_items WHERE id=?').bind(itemId).first<Row>(),
        db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(item.plan_id).first<Row>(),
      ]);
      if (freshItem && freshPlan) {
        publishResult = await publishApprovedItem(env, freshItem, freshPlan, u.origin, actorLabel, true, { publishNow: true });
      }
    }

    const nextPlanStatus = await recomputePlanStatus(db, Number(item.plan_id));
    await record(Number(item.plan_id), itemId, 'item.approve', `rev=${item.revision_no}${publishResult ? ` -> ${publishResult.status}` : ''}`);
    const updated = await db.prepare('SELECT * FROM marketing_items WHERE id=?').bind(itemId).first<Row>();
    return J({ ok: true, item: hydrateMarketingItem(updated!), publish_result: publishResult, plan_status: nextPlanStatus });
  }

  if ((mm = /^\/marketing\/items\/(\d+)\/retry$/.exec(sub)) && m === 'POST') {
    await requirePerm('marketing.publish', 'marketing:publish');
    const itemId = +mm[1];
    const item = await db.prepare('SELECT * FROM marketing_items WHERE id=?').bind(itemId).first<Row>();
    if (!item) return bad('Không tìm thấy nội dung', 404);
    const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(item.plan_id).first<Row>();
    if (!plan) return bad('Không tìm thấy kế hoạch', 404);
    const r = await publishApprovedItem(env, item, plan, u.origin, actorLabel, !isAi);
    const nextPlanStatus = await recomputePlanStatus(db, Number(item.plan_id));
    return J({ ...r, plan_status: nextPlanStatus }, r.ok ? 200 : 409);
  }

  if ((mm = /^\/marketing\/items\/(\d+)\/mark-manual-published$/.exec(sub)) && m === 'POST') {
    if (isAi) return bad('Chỉ quản trị viên mới xác nhận đăng thủ công', 403);
    await requirePerm('marketing.publish', 'marketing:publish');
    const itemId = +mm[1];
    const item = await db.prepare('SELECT * FROM marketing_items WHERE id=?').bind(itemId).first<Row>();
    if (!item) return bad('Không tìm thấy nội dung', 404);
    if (Number(item.approved_revision || 0) <= 0 || Number(item.approved_revision) !== Number(item.revision_no)) {
      return bad('Mục này chưa được duyệt phiên bản hiện tại.', 409);
    }
    const b = await body(req);
    const extUrl = s(b.external_url, 400);
    if (extUrl && !/^https:\/\//i.test(extUrl)) return bad('Link bài viết Facebook phải bắt đầu bằng https://');
    await db
      .prepare(
        "UPDATE marketing_items SET status='published', social_provider='manual_handoff', social_status='published', external_post_id=?, external_url=?, published_at=?, error_code='', error_message='', next_retry_at='', updated_by=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
      )
      .bind(s(b.external_post_id, 120), extUrl, nowVN(), actorLabel, itemId)
      .run();
    const nextPlanStatus = await recomputePlanStatus(db, Number(item.plan_id));
    await record(Number(item.plan_id), itemId, 'item.mark_manual_published', extUrl || 'confirmed');
    return J({ ok: true, plan_status: nextPlanStatus });
  }

  if ((mm = /^\/marketing\/items\/(\d+)\/sync-social$/.exec(sub)) && m === 'POST') {
    await requirePerm('marketing.read', 'marketing:read');
    const itemId = +mm[1];
    const item = await db.prepare('SELECT * FROM marketing_items WHERE id=?').bind(itemId).first<Row>();
    if (!item) return bad('Không tìm thấy nội dung', 404);
    if (!item.external_post_id) return bad('Mục này chưa có external_post_id từ Meta Graph API', 400);
    const syncRes = await syncFanpagePostStatus(env, String(item.external_post_id));
    if (!syncRes.ok) return bad(syncRes.error || 'Không đồng bộ được trạng thái Fanpage', 502);

    let nextSt = item.status;
    if (syncRes.social_status === 'published') nextSt = 'published';
    else if (syncRes.social_status === 'scheduled') nextSt = 'scheduled';
    else if (syncRes.social_status === 'cancelled') nextSt = 'failed';

    await db
      .prepare(
        "UPDATE marketing_items SET status=?, social_status=?, external_url=COALESCE(NULLIF(?,''),external_url), error_message=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
      )
      .bind(
        nextSt,
        syncRes.social_status,
        syncRes.permalink_url || '',
        syncRes.social_status === 'cancelled' ? s(syncRes.error || 'Đã hủy trên Facebook Page', 500) : '',
        itemId
      )
      .run();
    await recomputePlanStatus(db, Number(item.plan_id));
    return J({
      ok: true,
      status: nextSt,
      social_status: syncRes.social_status,
      permalink_url: syncRes.permalink_url || item.external_url,
    });
  }

  // 6. Marketing Logs
  if (sub === '/marketing/logs' && m === 'GET') {
    await requirePerm('marketing.read', 'marketing:read');
    const lim = Math.min(200, Math.max(10, n(u.searchParams.get('limit')) || 80));
    const statusFilter = s(u.searchParams.get('status'), 20);
    const sql = statusFilter && ['ok', 'warn', 'error'].includes(statusFilter)
      ? 'SELECT * FROM marketing_logs WHERE status=? ORDER BY id DESC LIMIT ?'
      : 'SELECT * FROM marketing_logs ORDER BY id DESC LIMIT ?';
    const rows = statusFilter && ['ok', 'warn', 'error'].includes(statusFilter)
      ? (await db.prepare(sql).bind(statusFilter, lim).all<Row>()).results
      : (await db.prepare(sql).bind(lim).all<Row>()).results;
    return J({ logs: rows });
  }

  // 7. Monthly Marketing Reports
  if (sub === '/marketing/reports' && m === 'GET') {
    await requirePerm('reports.read', 'reports:read');
    const [rows, googleCfg] = await Promise.all([
      db.prepare('SELECT month_key,ai_summary,generated_by,created_at,updated_at FROM marketing_reports ORDER BY month_key DESC LIMIT 24').all<Row>(),
      getEffectiveGoogleConfig(env),
    ]);
    return J({ reports: rows.results, providers: getSocialConfigStatus(env, googleCfg) });
  }

  if (sub === '/marketing/reports/generate' && m === 'POST') {
    await requirePerm('reports.read', 'reports:read');
    const b = (await req.json().catch(() => ({}))) as Row;
    const report = await buildMonthlyMarketingReport(env, b.month_key, actorLabel, !!b.with_ai, !!b.force_ai, runtimeColo);
    await record(0, 0, 'report.generate', `${report.month_key} (with_ai=${!!b.with_ai}, force_ai=${!!b.force_ai})`);
    return J({ ok: true, ...report });
  }

  if ((mm = /^\/marketing\/reports\/(\d{4}-\d{2})$/.exec(sub)) && m === 'GET') {
    await requirePerm('reports.read', 'reports:read');
    const row = await db.prepare('SELECT * FROM marketing_reports WHERE month_key=?').bind(mm[1]).first<Row>();
    if (!row) {
      const fresh = await buildMonthlyMarketingReport(env, mm[1], actorLabel, false, false);
      return J(fresh);
    }
    return J(normalizeMonthlyReportRow(row));
  }

  // 8. Automation status, runs history & manual trigger (Admin ONLY)
  if (sub === '/marketing/automation/runs' && m === 'GET') {
    if (isAi) return bad('AI Token không được phép xem lịch sử cron hệ thống', 403);
    await requirePerm('marketing.read', 'marketing:read');
    const [runsRes, locksRes, googleCfg] = await Promise.all([
      db.prepare('SELECT * FROM marketing_cron_runs ORDER BY id DESC LIMIT 30').all<Row>(),
      db.prepare('SELECT lock_key, owner_id, acquired_at, expires_at FROM marketing_cron_locks WHERE expires_at >= ?').bind(Date.now()).all<Row>(),
      getEffectiveGoogleConfig(env),
    ]);
    return J({
      primary_scheduler: 'github_actions',
      runs: runsRes.results,
      active_locks: locksRes.results,
      providers: getSocialConfigStatus(env, googleCfg),
    });
  }

  if (sub === '/marketing/automation/run' && m === 'POST') {
    if (isAi) return bad('Không hỗ trợ AI Token gọi trigger cron trực tiếp', 403);
    await requirePerm('marketing.publish', 'marketing:publish');
    const b = (await req.json().catch(() => ({}))) as Row;
    const summary = await runMarketingCron(env, u.origin, { task: s(b.task, 30) || 'all', actor: actorLabel });
    await record(0, 0, 'automation.run', JSON.stringify(summary));
    return J(summary);
  }

  // Keep readMarketingConfigMap referenced cleanly if needed
  void readMarketingConfigMap;
  return null;
}
