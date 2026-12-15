import { hasPerm } from '../rbac';
import type { AuthCtx, D1Database, Env, Row } from '../types';
import {
  bad,
  body,
  cleanImgArr,
  cleanPostInput,
  cleanProduct,
  cleanTags,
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
  s,
  slugify,
} from '../utils';
import { generateWeekly22PlanWithGemini } from './ai-provider';
import {
  addDaysToDate,
  areRequiredSpecGroupsVerified,
  buildManual22Skeleton,
  evaluatePublishReadiness,
  getIsoWeekInfo,
  hydrateMarketingItem,
  ITEM_TYPES,
  logMarketing,
  normalizeMonthKey,
  normalizeProvenance,
  normalizeWeekKey,
  parseJsonArr,
  parseJsonObj,
  parseSpecVerification,
  recomputePlanStatus,
  summarizeItems,
} from './helpers';
import { buildMonthlyMarketingReport } from './reports';
import {
  getSocialConfigStatus,
  parseScheduledUnix,
  publishFanpagePost,
  syncFanpagePostStatus,
  verifyMetaPageToken,
} from './social';

function vnTimeMinusMinutes(mins: number): string {
  const d = new Date(Date.now() + 7 * 3600000 - mins * 60000);
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

async function acquireCronLock(db: D1Database, lockKey: string, owner: string, ttlMs = 240_000): Promise<boolean> {
  const nowMs = Date.now();
  await db.prepare('DELETE FROM marketing_locks WHERE lock_key=? AND expires_at < ?').bind(lockKey, nowMs).run();
  try {
    await db
      .prepare('INSERT INTO marketing_locks(lock_key,owner,acquired_at,expires_at) VALUES(?,?,?,?)')
      .bind(lockKey, owner, nowVN(), nowMs + ttlMs)
      .run();
    return true;
  } catch (err) {
    if (isConflictErr(err)) return false;
    throw err;
  }
}

async function releaseCronLock(db: D1Database, lockKey: string, owner: string) {
  await db.prepare('DELETE FROM marketing_locks WHERE lock_key=? AND owner=?').bind(lockKey, owner).run().catch(() => {});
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
    const title = s(it.title, 200) || `Mục Marketing #${order}`;
    const slug = type === 'fanpage' ? '' : slugify(s(it.slug) || title);
    const img = normImg(it.image_url);
    const galJson = typeof it.gallery_json === 'string' ? it.gallery_json : cleanImgArr(it.gallery_urls || it.gallery || (img ? [img] : []));
    const payloadStr = typeof it.payload_json === 'string' ? it.payload_json : JSON.stringify(it.payload || {});
    const idemp = `${planId}:${weekKey || 'manual'}:${type}:${order}`;
    const isProd = type === 'product';
    // Priority 1: Products inside new plans always begin unconfirmed ('contact', price_approved=0, specs_verified=0)
    const provenance = isProd ? normalizeProvenance(it.provenance || 'ai_suggested') : normalizeProvenance(it.provenance || 'store_provided');
    const safePriceMode = isProd ? 'contact' : it.price_mode === 'fixed' && n(it.proposed_price) > 0 ? 'fixed' : 'contact';
    const safeSpecsVerified = isProd ? 0 : it.specs_verified ? 1 : 0;
    const specVerJson = isProd
      ? JSON.stringify({ flower_or_fruit: false, size_color: false, stock: false })
      : typeof it.spec_verification_json === 'string'
        ? it.spec_verification_json
        : '{}';

    return db
      .prepare(
        `INSERT INTO marketing_items(
          plan_id,week_key,item_order,item_type,title,slug,category_id,post_category_id,
          proposed_price,price_mode,price_approved,specs_verified,verified_notes,
          provenance,spec_verification_json,
          primary_keyword,secondary_keywords,seo_title,seo_desc,
          image_url,gallery_json,payload_json,status,revision_no,approved_revision,
          scheduled_at,idempotency_key,updated_by
        ) VALUES(?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?,?,?,?,?,?,?,1,0,?,?,?)`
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
        n(it.proposed_price),
        safePriceMode,
        safeSpecsVerified,
        s(it.verified_notes, 500),
        provenance,
        specVerJson,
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

export async function publishApprovedItem(
  env: Env,
  itemInput: Row,
  plan: Row,
  siteOrigin: string,
  actorLabel: string
): Promise<{ ok: boolean; status: string; target_id?: number; external_url?: string; non_retryable?: boolean; error?: string }> {
  const db = env.DB;
  const lockToken = `${actorLabel}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  const now = nowVN();
  const staleAt = vnTimeMinusMinutes(10);

  // Re-fetch latest item row & enforce backend publish blockers BEFORE taking action
  const item = (await db.prepare('SELECT * FROM marketing_items WHERE id=?').bind(itemInput.id).first<Row>()) || itemInput;

  if (item.status === 'published' || item.status === 'scheduled') {
    return { ok: true, status: item.status, target_id: Number(item.target_id || 0), external_url: item.external_url || '' };
  }
  if (!['approved', 'failed'].includes(String(item.status))) {
    return { ok: false, status: item.status, non_retryable: true, error: 'Mục này chưa ở trạng thái đã duyệt (approved).' };
  }

  const readiness = evaluatePublishReadiness(item, plan);
  if (!readiness.publishable) {
    const reason = readiness.blockers.join(' ');
    await db
      .prepare('UPDATE marketing_items SET error_message=?, non_retryable=1, updated_at=CURRENT_TIMESTAMP WHERE id=?')
      .bind(s(reason, 800), item.id)
      .run();
    return { ok: false, status: item.status, non_retryable: true, error: reason };
  }

  // Atomic claim to eliminate race conditions / duplicate external posts
  const claim = await db
    .prepare(
      "UPDATE marketing_items SET processing_lock=?, processing_at=? WHERE id=? AND status IN ('approved','failed') AND (COALESCE(processing_lock,'')='' OR COALESCE(processing_at,'')<=?)"
    )
    .bind(lockToken, now, item.id, staleAt)
    .run();

  if (!claim.meta?.changes) {
    const latest = await db.prepare('SELECT status,target_id,external_url FROM marketing_items WHERE id=?').bind(item.id).first<Row>();
    if (latest && (latest.status === 'published' || latest.status === 'scheduled')) {
      return { ok: true, status: latest.status, target_id: Number(latest.target_id || 0), external_url: latest.external_url || '' };
    }
    return { ok: false, status: latest?.status || item.status, error: 'Mục này đang được xử lý ở một tiến trình khác.' };
  }

  const payload = parseJsonObj(item.payload_json);
  const gallery = parseJsonArr(item.gallery_json);
  const mainImg = normImg(item.image_url) || gallery[0] || '';

  try {
    if (item.item_type === 'product') {
      if (Number(item.target_id || 0) > 0) {
        await db
          .prepare(
            "UPDATE marketing_items SET status='published', published_at=COALESCE(NULLIF(published_at,''),?), error_message='', non_retryable=0, updated_at=CURRENT_TIMESTAMP WHERE id=?"
          )
          .bind(now, item.id)
          .run();
        return { ok: true, status: 'published', target_id: Number(item.target_id) };
      }

      const { code, slug } = await resolveUniqueProductSlugCode(
        db,
        String(payload.code_hint || `MK${item.id}`),
        String(item.slug || item.title)
      );
      let catId = item.category_id ? Number(item.category_id) : null;
      if (catId) {
        const catExists = await db.prepare('SELECT id FROM categories WHERE id=?').bind(catId).first<{ id: number }>();
        if (!catExists) catId = null;
      }
      if (!catId) {
        const cats = (await db.prepare('SELECT id FROM categories WHERE visible=1 ORDER BY sort,id LIMIT 1').all<Row>()).results;
        catId = cats[0]?.id ? Number(cats[0].id) : null;
      }

      // Priority 1: NEVER fabricate stock_qty=10. Default stock='in_stock' (or preorder) and stock_qty=0 unless owner provided real qty.
      const stockMode = payload.stock_status === 'preorder' ? 'preorder' : 'in_stock';
      const verifiedQty = item.provenance === 'owner_confirmed' && n(payload.stock_qty) > 0 ? n(payload.stock_qty) : 0;

      const prodObj = cleanProduct({
        code,
        slug,
        name: item.title,
        category_id: catId,
        image: mainImg,
        short_desc: payload.short_desc || '',
        description: payload.description || payload.short_desc || item.title,
        price_mode: item.price_mode === 'fixed' && Number(item.price_approved) === 1 && n(item.proposed_price) > 0 ? 'fixed' : 'contact',
        price: item.price_mode === 'fixed' && Number(item.price_approved) === 1 ? n(item.proposed_price) : 0,
        sale_price: 0,
        visible: 1,
        featured: 0,
        is_new: 1,
        stock: stockMode,
        status: 'selling',
        stock_qty: verifiedQty,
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
      if (prodId && allImgs.length) {
        await db.batch(
          allImgs.map((url, idx) =>
            db.prepare('INSERT INTO product_images(product_id,url,sort,alt) VALUES(?,?,?,?)').bind(prodId, url, idx + 1, prodObj.name)
          )
        );
      }
      const extUrl = `/p/${prodObj.slug}`;
      await db
        .prepare(
          "UPDATE marketing_items SET status='published', target_table='products', target_id=?, external_url=?, published_at=?, error_message='', non_retryable=0, last_attempt_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
        )
        .bind(prodId, extUrl, now, now, item.id)
        .run();
      await logMarketing(db, plan.id, item.id, actorLabel, 'item.publish_product', 'ok', `${prodObj.code} -> ${extUrl}`);
      return { ok: true, status: 'published', target_id: prodId, external_url: extUrl };
    }

    if (item.item_type === 'post' || item.item_type === 'care_guide') {
      if (Number(item.target_id || 0) > 0) {
        const finalSt = item.scheduled_at && item.scheduled_at > now ? 'scheduled' : 'published';
        await db
          .prepare(
            "UPDATE marketing_items SET status=?, published_at=COALESCE(NULLIF(published_at,''),?), error_message='', non_retryable=0, updated_at=CURRENT_TIMESTAMP WHERE id=?"
          )
          .bind(finalSt, item.scheduled_at || now, item.id)
          .run();
        return { ok: true, status: finalSt, target_id: Number(item.target_id) };
      }

      const slug = await resolveUniquePostSlug(db, String(item.slug || item.title));
      let pcatId = item.post_category_id ? Number(item.post_category_id) : null;
      if (pcatId) {
        const existsPcat = await db.prepare('SELECT id FROM post_categories WHERE id=?').bind(pcatId).first<{ id: number }>();
        if (!existsPcat) pcatId = null;
      }
      if (!pcatId) {
        const targetSlug = item.item_type === 'care_guide' ? 'kinh-nghiem-chon-hoa' : 'bai-viet-moi';
        const matched = await db.prepare('SELECT id FROM post_categories WHERE slug=? LIMIT 1').bind(targetSlug).first<{ id: number }>();
        const fallback = await db.prepare('SELECT id FROM post_categories ORDER BY sort,id LIMIT 1').first<{ id: number }>();
        pcatId = matched?.id || fallback?.id || null;
      }
      const pubAt = s(item.scheduled_at, 20).replace('T', ' ') || now;
      const isFuture = pubAt > now;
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
          "UPDATE marketing_items SET status=?, target_table='posts', target_id=?, external_url=?, published_at=?, error_message='', non_retryable=0, last_attempt_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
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
      scheduled_at: item.scheduled_at,
      site_origin: siteOrigin,
      is_ad: !!payload.is_ad,
      boost: !!payload.boost,
    });

    if (!socialRes.ok) {
      const nonRetry = socialRes.non_retryable ? 1 : 0;
      await db
        .prepare(
          "UPDATE marketing_items SET status='failed', social_provider=?, error_message=?, non_retryable=?, retry_count=retry_count+1, last_attempt_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
        )
        .bind(socialRes.provider, s(socialRes.error, 800), nonRetry, now, item.id)
        .run();
      await logMarketing(db, plan.id, item.id, actorLabel, 'item.publish_fanpage', 'error', socialRes.error || 'Unknown social error');
      return { ok: false, status: 'failed', non_retryable: !!socialRes.non_retryable, error: socialRes.error };
    }

    const nextSt = socialRes.scheduled ? 'scheduled' : 'published';
    await db
      .prepare(
        "UPDATE marketing_items SET status=?, target_table='facebook_page', external_post_id=?, external_url=?, social_provider=?, published_at=?, error_message='', non_retryable=0, last_attempt_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
      )
      .bind(
        nextSt,
        socialRes.external_post_id || '',
        socialRes.external_url || '',
        socialRes.provider,
        item.scheduled_at || now,
        now,
        item.id
      )
      .run();
    await logMarketing(db, plan.id, item.id, actorLabel, 'item.publish_fanpage', 'ok', `${socialRes.external_post_id} (${nextSt})`);
    return { ok: true, status: nextSt, external_url: socialRes.external_url || '' };
  } catch (err) {
    const errMsg =
      err instanceof Response ? ((await err.json().catch(() => ({}))) as Row).error || 'Validation error' : err instanceof Error ? err.message : String(err);
    await db
      .prepare("UPDATE marketing_items SET status='failed', error_message=?, retry_count=retry_count+1, last_attempt_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
      .bind(s(errMsg, 800), now, item.id)
      .run();
    await logMarketing(db, plan.id, item.id, actorLabel, 'item.publish_error', 'error', String(errMsg));
    return { ok: false, status: 'failed', error: String(errMsg) };
  } finally {
    await db.prepare("UPDATE marketing_items SET processing_lock='' WHERE id=? AND processing_lock=?").bind(item.id, lockToken).run().catch(() => {});
  }
}

export async function runMarketingCron(
  env: Env,
  siteOrigin: string,
  opts: { task?: string; actor?: string; forceAi?: boolean } = {}
): Promise<Row> {
  const db = env.DB;
  const actor = opts.actor || 'cron:automation';
  const task = opts.task || 'all';
  const weekInfo = getIsoWeekInfo();
  const monthKey = normalizeMonthKey();
  const now = nowVN();

  const lockKey = 'cron:global';
  const lockOwner = `${actor}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
  const gotLock = await acquireCronLock(db, lockKey, lockOwner);
  if (!gotLock) {
    return {
      ok: true,
      skipped: 'locked',
      ran_at: now,
      week_key: weekInfo.weekKey,
      message: 'Tác vụ Cron Marketing đang chạy ở phiên khác; bỏ qua để tránh trùng lặp.',
    };
  }

  const summary: Row = {
    ok: true,
    ran_at: now,
    week_key: weekInfo.weekKey,
    weekly_plan_action: 'skipped',
    due_items_processed: 0,
    due_items_ok: 0,
    due_items_failed: 0,
    social_synced_published: 0,
    retried_failed_processed: 0,
    retried_failed_ok: 0,
    monthly_report: 'skipped',
  };

  try {
    // 1. Idempotent weekly AI plan generation (only creates pending_review, NEVER auto-publishes)
    if (task === 'all' || task === 'weekly_plan') {
      const existing = await db.prepare('SELECT id,status FROM marketing_plans WHERE week_key=?').bind(weekInfo.weekKey).first<Row>();
      if (existing) {
        summary.weekly_plan_action = `exists:#${existing.id}(${existing.status})`;
      } else if (!env.GEMINI_API_KEY) {
        summary.weekly_plan_action = 'skipped:GEMINI_API_KEY_not_configured';
      } else {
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
          await logMarketing(db, planId, 0, actor, 'cron.weekly_plan_created', 'ok', `Đã tạo nháp 22 mục cho tuần ${weekInfo.weekKey} — chờ quản trị viên duyệt.`);
          summary.weekly_plan_action = `created:#${planId}`;
        } else {
          await logMarketing(db, 0, 0, actor, 'cron.weekly_plan_failed', 'error', gen.error || 'Gemini failed');
          summary.weekly_plan_action = `failed:${gen.code || gen.error}`;
        }
      }
    }

    // 2. Auto-publish approved due items + pre-schedule future Fanpage posts + sync scheduled FB + bounded retry
    if (task === 'all' || task === 'publish_due') {
      const metaReady = !!(env.FB_PAGE_ID && env.FB_PAGE_ACCESS_TOKEN);
      const dueRows = (
        await db
          .prepare(
            `SELECT mi.* FROM marketing_items mi
             JOIN marketing_plans mp ON mp.id=mi.plan_id
             WHERE mi.status='approved'
               AND mi.approved_revision > 0
               AND mi.approved_revision = mi.revision_no
               AND mp.approved_version > 0
               AND (mi.item_type != 'product' OR (mi.specs_verified = 1 AND (mi.price_mode != 'fixed' OR (mi.price_approved = 1 AND mi.proposed_price > 0))))
             ORDER BY mi.id
             LIMIT 60`
          )
          .all<Row>()
      ).results;

      const touchedPlans = new Set<number>();
      for (const it of dueRows) {
        const sched = s(it.scheduled_at, 30).replace('T', ' ');
        const isDue = !sched || sched <= now;
        const canPreScheduleFb = it.item_type === 'fanpage' && metaReady && parseScheduledUnix(sched) !== null;
        if (!isDue && !canPreScheduleFb) continue;

        const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(it.plan_id).first<Row>();
        if (!plan) continue;
        summary.due_items_processed++;
        const r = await publishApprovedItem(env, it, plan, siteOrigin, actor);
        touchedPlans.add(Number(it.plan_id));
        if (r.ok) summary.due_items_ok++;
        else summary.due_items_failed++;
      }

      // 2b. Flip scheduled website posts whose publish time has arrived
      await db
        .prepare(
          "UPDATE marketing_items SET status='published', updated_at=CURRENT_TIMESTAMP WHERE status='scheduled' AND item_type IN ('post','care_guide') AND REPLACE(published_at,'T',' ')<=?"
        )
        .bind(now)
        .run();

      // 2c. Auto-sync scheduled Facebook Fanpage posts via Meta Graph API
      if (metaReady) {
        const scheduledFb = (
          await db
            .prepare(
              `SELECT * FROM marketing_items
               WHERE status='scheduled' AND item_type='fanpage' AND COALESCE(external_post_id,'')!=''
                 AND (COALESCE(scheduled_at,'')='' OR REPLACE(scheduled_at,'T',' ')<=?)
               ORDER BY id LIMIT 20`
            )
            .bind(now)
            .all<Row>()
        ).results;

        for (const fbItem of scheduledFb) {
          const syncRes = await syncFanpagePostStatus(env, String(fbItem.external_post_id));
          if (syncRes.ok && syncRes.is_published) {
            await db
              .prepare(
                "UPDATE marketing_items SET status='published', external_url=COALESCE(NULLIF(?,''),external_url), published_at=COALESCE(NULLIF(published_at,''),?), updated_at=CURRENT_TIMESTAMP WHERE id=?"
              )
              .bind(syncRes.permalink_url || '', now, fbItem.id)
              .run();
            await logMarketing(db, Number(fbItem.plan_id), Number(fbItem.id), actor, 'cron.sync_fanpage_published', 'ok', String(fbItem.external_post_id));
            summary.social_synced_published++;
            touchedPlans.add(Number(fbItem.plan_id));
          }
        }
      }

      // 2d. Controlled bounded retry for transient failures (retry_count < 3, non_retryable = 0, cooldown >= 30 mins)
      const cooldownAt = vnTimeMinusMinutes(30);
      const retryRows = (
        await db
          .prepare(
            `SELECT mi.* FROM marketing_items mi
             JOIN marketing_plans mp ON mp.id=mi.plan_id
             WHERE mi.status='failed'
               AND COALESCE(mi.non_retryable,0)=0
               AND mi.retry_count < 3
               AND mi.approved_revision > 0
               AND mi.approved_revision = mi.revision_no
               AND mp.approved_version > 0
               AND (COALESCE(mi.last_attempt_at,'')='' OR REPLACE(mi.last_attempt_at,'T',' ') <= ?)
             ORDER BY mi.id
             LIMIT 10`
          )
          .bind(cooldownAt)
          .all<Row>()
      ).results;

      for (const fItem of retryRows) {
        const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(fItem.plan_id).first<Row>();
        if (!plan) continue;
        summary.retried_failed_processed++;
        const r = await publishApprovedItem(env, fItem, plan, siteOrigin, actor);
        touchedPlans.add(Number(fItem.plan_id));
        if (r.ok) summary.retried_failed_ok++;
      }

      for (const pid of touchedPlans) {
        await recomputePlanStatus(db, pid);
      }
    }

    // 3. Monthly report snapshot (calls Gemini automatically at most ONCE per month)
    if (task === 'monthly_report' || (task === 'all' && Number(now.slice(8, 10)) >= 28)) {
      const rep = await buildMonthlyMarketingReport(env, monthKey, actor, {
        withAi: !!env.GEMINI_API_KEY,
        forceAi: !!opts.forceAi,
      });
      await logMarketing(db, 0, 0, actor, 'cron.monthly_report', 'ok', `Report ${monthKey} (ai_cached=${!!rep.ai_status?.cached_for_month})`);
      summary.monthly_report = `generated:${rep.month_key}`;
      summary.monthly_report_ai_status = rep.ai_status;
    }

    return summary;
  } finally {
    await releaseCronLock(db, lockKey, lockOwner);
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
  if (!sub.startsWith('/marketing')) return null;

  const isAi = ctx.kind === 'ai';
  const actorLabel = isAi ? `${ctx.token.name} (${ctx.token.prefix})` : String(ctx.user.email);

  const requirePerm = async (adminPerm: string, aiScope: string) => {
    if (isAi) {
      if (!ctx.scopes.includes(aiScope)) {
        await logApi(env, 'ai', actorLabel, m, p, aiScope, 403, ctx.ip, 'Forbidden marketing scope');
        throw bad(`AI Token không có quyền: ${aiScope}`, 403);
      }
    } else if (!hasPerm(ctx.perms, adminPerm)) {
      throw bad('Bạn không có quyền thực hiện thao tác AI Marketing này', 403);
    }
  };

  const record = async (planId: number, itemId: number, action: string, detail = '', st: 'ok' | 'warn' | 'error' = 'ok') => {
    await logMarketing(db, planId, itemId, actorLabel, action, st, detail);
    if (!isAi) await log(env, ctx.user, action, detail);
    await logApi(env, ctx.kind, actorLabel, m, p, action, 200, ctx.ip, detail);
  };

  let mm: RegExpExecArray | null;

  // 1. Secret/Provider status, notifications & overview
  if (sub === '/marketing/status' && m === 'GET') {
    await requirePerm('marketing.read', 'marketing:read');
    const [plansCountRow, pendingPlansRows, itemRows] = await Promise.all([
      db.prepare('SELECT COUNT(*) c FROM marketing_plans').first<{ c: number }>(),
      db.prepare("SELECT id,title,week_key,status,created_at FROM marketing_plans WHERE status IN ('pending_review','draft') ORDER BY id DESC LIMIT 10").all<Row>(),
      db.prepare('SELECT status, item_type FROM marketing_items').all<Row>(),
    ]);
    const stats = summarizeItems(itemRows.results);
    return J({
      providers: getSocialConfigStatus(env),
      current_week: getIsoWeekInfo(),
      current_month: normalizeMonthKey(),
      totals: {
        plans: plansCountRow?.c || 0,
        ...stats,
      },
      notifications: {
        pending_plans: pendingPlansRows.results.length,
        pending_items: (stats.by_status.pending_review || 0) + (stats.by_status.draft || 0),
        failed_items: stats.by_status.failed || 0,
        latest_pending_plan: pendingPlansRows.results[0] || null,
      },
    });
  }

  // Verify live Meta Graph API Page token & permissions
  if (sub === '/marketing/social/verify' && (m === 'GET' || m === 'POST')) {
    await requirePerm('marketing.read', 'marketing:read');
    const res = await verifyMetaPageToken(env);
    return J(res, res.ok ? 200 : res.configured ? 502 : 200);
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
      const plans = (await db.prepare(`SELECT * FROM marketing_plans ${whereSql} ORDER BY id DESC LIMIT 50`).bind(...a).all<Row>()).results;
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
      const weekInfo = planType === 'weekly' ? (b.week_key ? normalizeWeekKey(b.week_key) : getIsoWeekInfo(b.start_date)) : null;
      const weekKey = weekInfo ? weekInfo.weekKey : '';
      const monthKey = weekInfo ? weekInfo.monthKey : normalizeMonthKey(b.month_key);
      const startDate = weekInfo ? weekInfo.startDate : s(b.start_date, 10) || `${monthKey}-01`;
      const endDate = weekInfo ? weekInfo.endDate : s(b.end_date, 10) || `${monthKey}-28`;

      if (weekKey) {
        const dup = await db.prepare('SELECT id FROM marketing_plans WHERE week_key=?').bind(weekKey).first();
        if (dup) return bad(`Tuần ${weekKey} đã có kế hoạch Marketing. Hãy mở kế hoạch hiện có để chỉnh sửa hoặc duyệt.`, 409);
      }

      const title = s(b.title, 200) || (weekKey ? `Kế hoạch Marketing tuần ${weekKey}` : `Kế hoạch Marketing tháng ${monthKey}`);
      let incomingItems: Row[] = Array.isArray(b.items) ? b.items : [];
      if (!incomingItems.length && planType === 'weekly') {
        const [cats, pcats, mediaRows] = await Promise.all([
          db.prepare('SELECT id FROM categories WHERE visible=1 ORDER BY sort,id LIMIT 1').all<Row>(),
          db.prepare('SELECT id FROM post_categories ORDER BY sort,id LIMIT 1').all<Row>(),
          db.prepare('SELECT url, usage_type FROM media ORDER BY COALESCE(is_owner_photo,1) DESC, id DESC LIMIT 30').all<Row>(),
        ]);
        incomingItems = buildManual22Skeleton(
          { weekKey, startDate },
          cats.results[0]?.id ? Number(cats.results[0].id) : null,
          pcats.results[0]?.id ? Number(pcats.results[0].id) : null,
          mediaRows.results
        );
      }
      if (!incomingItems.length) return bad('Cần cung cấp danh sách items cho kế hoạch');

      const initialStatus: 'draft' | 'pending_review' = b.submit_review ? 'pending_review' : 'draft';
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
      await record(planId, 0, 'plan.create', `${title} (${incomingItems.length} items)`);
      const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(planId).first<Row>();
      const items = (await db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(planId).all<Row>()).results.map((it) =>
        hydrateMarketingItem(it, plan)
      );
      return J({ ok: true, id: planId, plan, items, summary_counts: summarizeItems(items) }, 201);
    }
  }

  // 3. Generate 22-item weekly plan using Gemini API free tier
  if (sub === '/marketing/plans/generate-weekly' && m === 'POST') {
    await requirePerm('marketing.write', 'marketing:draft');
    const b = await body(req);
    const weekInfo = b.week_key ? normalizeWeekKey(b.week_key) : getIsoWeekInfo(b.start_date);
    const existing = await db.prepare('SELECT * FROM marketing_plans WHERE week_key=?').bind(weekInfo.weekKey).first<Row>();
    if (existing && !b.replace_draft) {
      return bad(`Tuần ${weekInfo.weekKey} đã có kế hoạch (#${existing.id}). Không tạo trùng để tránh lặp nội dung.`, 409);
    }
    if (existing && b.replace_draft) {
      if (Number(existing.approved_version || 0) > 0 || ['approved', 'scheduled', 'published', 'partial'].includes(String(existing.status))) {
        return bad('Kế hoạch tuần này đã được duyệt hoặc xuất bản, không thể ghi đè tự động.', 409);
      }
    }

    const gen = await generateWeekly22PlanWithGemini(env, weekInfo, s(b.focus_note, 400));
    if (!gen.ok || !gen.items?.length) {
      await logMarketing(db, existing?.id || 0, 0, actorLabel, 'plan.generate_gemini', 'error', gen.error || 'Gemini failed');
      const codeNum = gen.code === 'GEMINI_NOT_CONFIGURED' ? 503 : gen.code === 'GEMINI_QUOTA_EXCEEDED' ? 429 : 502;
      return J({ error: gen.error, code: gen.code, provider: gen.provider, model: gen.model }, codeNum);
    }

    let planId = existing ? Number(existing.id) : 0;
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
    await record(planId, 0, 'plan.generate_gemini', `${weekInfo.weekKey}: 22 items (${gen.model})`);
    const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(planId).first<Row>();
    const items = (await db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(planId).all<Row>()).results.map((it) =>
      hydrateMarketingItem(it, plan)
    );
    return J({ ok: true, id: planId, plan, items, summary_counts: summarizeItems(items) }, 201);
  }

  // 4. Plan detail, edit, one-click approve, publish approved
  if ((mm = /^\/marketing\/plans\/(\d+)$/.exec(sub))) {
    const planId = +mm[1];
    const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(planId).first<Row>();
    if (!plan) return bad('Không tìm thấy kế hoạch Marketing', 404);

    if (m === 'GET') {
      await requirePerm('marketing.read', 'marketing:read');
      const [itemsRes, revsRes, logsRes] = await Promise.all([
        db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(planId).all<Row>(),
        db.prepare('SELECT id,plan_id,version,approved_by,approved_at,note FROM marketing_plan_revisions WHERE plan_id=? ORDER BY version DESC').bind(planId).all<Row>(),
        db.prepare('SELECT * FROM marketing_logs WHERE plan_id=? ORDER BY id DESC LIMIT 50').bind(planId).all<Row>(),
      ]);
      const items = itemsRes.results.map((it) => hydrateMarketingItem(it, plan));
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

  // One-click approve plan (HUMAN ADMIN ONLY — NEVER silently verifies unconfirmed products or prices!)
  if ((mm = /^\/marketing\/plans\/(\d+)\/approve$/.exec(sub)) && m === 'POST') {
    if (isAi) return bad('Bước duyệt kế hoạch bắt buộc do quản trị viên thực hiện trực tiếp trên hệ thống', 403);
    await requirePerm('marketing.approve', 'marketing:draft');
    const planId = +mm[1];
    const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(planId).first<Row>();
    if (!plan) return bad('Không tìm thấy kế hoạch Marketing', 404);

    const b = (await req.json().catch(() => ({}))) as Row;
    const note = s(b.note, 300) || 'Duyệt kế hoạch Marketing';
    const items = (await db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(planId).all<Row>()).results;
    if (!items.length) return bad('Kế hoạch chưa có nội dung để duyệt', 400);

    const nextVer = Number(plan.approved_version || 0) + 1;
    const now = nowVN();

    const approvedStmts: ReturnType<D1Database['prepare']>[] = [];
    const skippedUnverified: Row[] = [];

    for (const it of items) {
      if (['published', 'scheduled'].includes(String(it.status))) continue;

      if (it.item_type === 'product') {
        const specsOk = areRequiredSpecGroupsVerified(it);
        const fixedNeedsConfirm = it.price_mode === 'fixed' && (!Number(it.price_approved || 0) || n(it.proposed_price) <= 0);
        if (!specsOk || fixedNeedsConfirm) {
          const check = evaluatePublishReadiness({ ...it, approved_revision: it.revision_no }, { ...plan, approved_version: nextVer });
          skippedUnverified.push({
            id: it.id,
            item_order: it.item_order,
            title: it.title,
            reasons: check.blockers,
          });
          continue;
        }
      } else {
        const check = evaluatePublishReadiness({ ...it, approved_revision: it.revision_no }, { ...plan, approved_version: nextVer });
        if (!check.publishable) {
          skippedUnverified.push({
            id: it.id,
            item_order: it.item_order,
            title: it.title,
            reasons: check.blockers,
          });
          continue;
        }
      }

      approvedStmts.push(
        db
          .prepare(
            "UPDATE marketing_items SET status='approved', approved_revision=revision_no, error_message='', non_retryable=0, updated_by=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
          )
          .bind(actorLabel, it.id)
      );
    }

    if (!approvedStmts.length && skippedUnverified.length) {
      return J(
        {
          error: 'Chưa có mục nào đủ điều kiện duyệt (các sản phẩm chưa xác minh thông số/giá hoặc bài viết thiếu nội dung/ảnh hợp lệ).',
          skipped_unverified_products: skippedUnverified,
        },
        409
      );
    }

    if (approvedStmts.length) await db.batch(approvedStmts);

    const refreshed = (await db.prepare('SELECT * FROM marketing_items WHERE plan_id=? ORDER BY item_order,id').bind(planId).all<Row>()).results;
    await db
      .prepare('INSERT INTO marketing_plan_revisions(plan_id,version,approved_by,approved_at,note,items_snapshot_json) VALUES(?,?,?,?,?,?)')
      .bind(planId, nextVer, actorLabel, now, note, JSON.stringify(refreshed))
      .run();
    await db
      .prepare('UPDATE marketing_plans SET approved_version=?, approved_by=?, approved_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?')
      .bind(nextVer, actorLabel, now, planId)
      .run();
    const nextPlanStatus = await recomputePlanStatus(db, planId);
    await record(
      planId,
      0,
      'plan.approve',
      `v${nextVer} (${approvedStmts.length} approved, ${skippedUnverified.length} skipped unverified)`
    );
    return J({
      ok: true,
      approved_version: nextVer,
      status: nextPlanStatus,
      approved_items: approvedStmts.length,
      skipped_count: skippedUnverified.length,
      skipped_unverified_products: skippedUnverified,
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
          ? 'Các nội dung trong kế hoạch vẫn đang chờ duyệt/xác minh thông số hoặc chưa được duyệt lại sau chỉnh sửa.'
          : 'Không có mục nào ở trạng thái đã duyệt (approved) sẵn sàng xuất bản.',
        409
      );
    }

    const results: Row[] = [];
    for (const it of candidates) {
      const r = await publishApprovedItem(env, it, plan, u.origin, actorLabel);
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
    const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(item.plan_id).first<Row>();

    if (m === 'GET') {
      await requirePerm('marketing.read', 'marketing:read');
      return J(hydrateMarketingItem(item, plan));
    }

    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('marketing.write', 'marketing:draft');
      if (item.status === 'published') {
        return bad('Mục này đã xuất bản. Hãy chỉnh sửa trực tiếp trong Sản phẩm / Bài viết tương ứng.', 409);
      }
      const b = await body(req);

      // Priority 1 & RBAC: AI Tokens MUST NEVER confirm prices, verify specs, or mark provenance as owner_confirmed
      if (isAi) {
        const aiTriedConfirmPrice = b.price_approved === true || b.price_approved === 1;
        const aiTriedConfirmSpecs =
          b.specs_verified === true ||
          b.specs_verified === 1 ||
          b.provenance === 'owner_confirmed' ||
          (b.spec_verification && typeof b.spec_verification === 'object' && Object.values(b.spec_verification).some(Boolean));
        if (aiTriedConfirmPrice || aiTriedConfirmSpecs) {
          await logApi(env, 'ai', actorLabel, m, p, 'marketing:verify_blocked', 403, ctx.ip, 'AI attempted self-verification');
          return bad('AI Token không được phép tự xác nhận giá bán hoặc tự xác minh thông số sản phẩm', 403);
        }
      }

      const nextTitle = b.title !== undefined ? s(b.title, 200) : item.title;
      const nextSlug = item.item_type === 'fanpage' ? '' : slugify(b.slug !== undefined ? s(b.slug, 120) : s(item.slug || nextTitle, 120));
      const nextCatId = b.category_id !== undefined ? n(b.category_id) || null : item.category_id;
      const nextPcatId = b.post_category_id !== undefined ? n(b.post_category_id) || null : item.post_category_id;
      const nextPriceMode = b.price_mode !== undefined ? (b.price_mode === 'fixed' ? 'fixed' : 'contact') : item.price_mode;
      const nextPrice = b.proposed_price !== undefined ? n(b.proposed_price) : n(item.proposed_price);
      const nextImg = b.image_url !== undefined ? normImg(b.image_url) : item.image_url;
      if (nextImg && !isImgUrl(nextImg)) return bad('URL ảnh không hợp lệ');
      const nextGal = b.gallery !== undefined || b.gallery_urls !== undefined ? cleanImgArr(b.gallery ?? b.gallery_urls) || '[]' : item.gallery_json;
      const curPayload = parseJsonObj(item.payload_json);
      const nextPayloadObj = b.payload && typeof b.payload === 'object' ? { ...curPayload, ...b.payload } : curPayload;
      const nextPayloadJson = JSON.stringify(nextPayloadObj);
      const nextSched = b.scheduled_at !== undefined ? s(b.scheduled_at, 30).replace('T', ' ') : item.scheduled_at;
      const nextPrimaryKw = b.primary_keyword !== undefined ? s(b.primary_keyword, 120) : item.primary_keyword;
      const nextSecondaryKw = b.secondary_keywords !== undefined ? s(b.secondary_keywords, 300) : item.secondary_keywords;
      const nextSeoTitle = b.seo_title !== undefined ? s(b.seo_title, 120) : item.seo_title;
      const nextSeoDesc = b.seo_desc !== undefined ? s(b.seo_desc, 300) : item.seo_desc;
      const nextVerifiedNotes = b.verified_notes !== undefined ? s(b.verified_notes, 500) : item.verified_notes;

      const contentChanged =
        nextTitle !== item.title ||
        nextSlug !== item.slug ||
        nextCatId !== item.category_id ||
        nextPcatId !== item.post_category_id ||
        nextPrice !== Number(item.proposed_price || 0) ||
        nextPriceMode !== item.price_mode ||
        nextImg !== item.image_url ||
        nextGal !== item.gallery_json ||
        nextPayloadJson !== item.payload_json ||
        nextSched !== item.scheduled_at ||
        nextPrimaryKw !== item.primary_keyword ||
        nextSecondaryKw !== item.secondary_keywords ||
        nextSeoTitle !== item.seo_title ||
        nextSeoDesc !== item.seo_desc;

      const priceChanged = nextPrice !== Number(item.proposed_price || 0) || nextPriceMode !== item.price_mode;
      const specsTextChanged =
        item.item_type === 'product' &&
        (s(nextPayloadObj.flower_type) !== s(curPayload.flower_type) ||
          s(nextPayloadObj.fruit_types) !== s(curPayload.fruit_types) ||
          s(nextPayloadObj.basket_items) !== s(curPayload.basket_items) ||
          s(nextPayloadObj.size) !== s(curPayload.size) ||
          s(nextPayloadObj.color) !== s(curPayload.color));

      const now = nowVN();

      // Compute spec verification & provenance
      let nextSpecVer = parseSpecVerification(item.spec_verification_json, Number(item.specs_verified || 0) === 1);
      let nextSpecsVerified = Number(item.specs_verified || 0);
      let nextSpecsBy = String(item.specs_verified_by || '');
      let nextSpecsAt = String(item.specs_verified_at || '');
      let nextProvenance = normalizeProvenance(item.provenance);

      if (isAi) {
        if (specsTextChanged || priceChanged) {
          nextProvenance = 'ai_suggested';
          nextSpecsVerified = 0;
          nextSpecVer = { flower_or_fruit: false, size_color: false, stock: false };
          nextSpecsBy = '';
          nextSpecsAt = '';
        }
      } else {
        if (b.provenance !== undefined) nextProvenance = normalizeProvenance(b.provenance);
        if (item.item_type === 'product') {
          if (b.spec_verification && typeof b.spec_verification === 'object') {
            nextSpecVer = {
              flower_or_fruit: !!b.spec_verification.flower_or_fruit,
              size_color: !!b.spec_verification.size_color,
              stock: !!b.spec_verification.stock,
              confirmed_by: actorLabel,
              confirmed_at: now,
            };
          } else if (b.specs_verified !== undefined) {
            const flag = !!b.specs_verified;
            nextSpecVer = {
              flower_or_fruit: flag,
              size_color: flag,
              stock: flag,
              confirmed_by: flag ? actorLabel : '',
              confirmed_at: flag ? now : '',
            };
          } else if (specsTextChanged) {
            // Changing actual spec text invalidates old verification until re-confirmed
            nextSpecVer = { flower_or_fruit: false, size_color: false, stock: false };
          }

          const hasFlowerOrFruit = !!(s(nextPayloadObj.flower_type) || s(nextPayloadObj.fruit_types) || s(nextPayloadObj.basket_items));
          const hasSizeOrColor = !!(s(nextPayloadObj.size) || s(nextPayloadObj.color));
          const groupsOk = nextSpecVer.flower_or_fruit && nextSpecVer.size_color && nextSpecVer.stock && hasFlowerOrFruit && hasSizeOrColor;
          nextSpecsVerified = groupsOk ? 1 : 0;
          if (nextSpecsVerified) {
            nextSpecsBy = actorLabel;
            nextSpecsAt = now;
            nextProvenance = 'owner_confirmed';
          } else {
            nextSpecsBy = '';
            nextSpecsAt = '';
            if (nextProvenance === 'owner_confirmed') nextProvenance = 'store_provided';
          }
        }
      }

      const wasApproved = Number(item.approved_revision || 0) > 0 && ['approved', 'scheduled', 'failed'].includes(String(item.status));

      // Compute price verification
      let nextPriceApproved = Number(item.price_approved || 0);
      let nextPriceBy = String(item.price_verified_by || '');
      let nextPriceAt = String(item.price_verified_at || '');
      if (isAi || priceChanged || nextPriceMode !== 'fixed' || nextPrice <= 0) {
        nextPriceApproved = 0;
        nextPriceBy = '';
        nextPriceAt = '';
      }
      // Human admin can confirm price on unapproved draft ONLY if price wasn't changed from an already-approved state (if edited after approval, force re-approval first)
      if (!isAi && b.price_approved !== undefined) {
        if (b.price_approved && nextPriceMode === 'fixed' && nextPrice > 0 && !(wasApproved && priceChanged)) {
          nextPriceApproved = 1;
          nextPriceBy = actorLabel;
          nextPriceAt = now;
        } else {
          nextPriceApproved = 0;
          nextPriceBy = '';
          nextPriceAt = '';
        }
      }

      const verificationChanged =
        nextSpecsVerified !== Number(item.specs_verified || 0) ||
        nextPriceApproved !== Number(item.price_approved || 0);

      const mustReapprove = wasApproved && (contentChanged || !nextSpecsVerified || (nextPriceMode === 'fixed' && !nextPriceApproved));
      const nextRevision =
        wasApproved && (contentChanged || verificationChanged) ? Number(item.revision_no || 1) + 1 : Number(item.revision_no || 1);
      const nextStatus = mustReapprove ? 'pending_review' : b.submit_review ? 'pending_review' : item.status;

      await db
        .prepare(
          `UPDATE marketing_items SET
            title=?, slug=?, category_id=?, post_category_id=?, proposed_price=?, price_mode=?, price_approved=?,
            price_verified_by=?, price_verified_at=?,
            specs_verified=?, specs_verified_by=?, specs_verified_at=?, spec_verification_json=?, provenance=?, verified_notes=?,
            primary_keyword=?, secondary_keywords=?, seo_title=?, seo_desc=?,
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
          nextPriceBy,
          nextPriceAt,
          nextSpecsVerified,
          nextSpecsBy,
          nextSpecsAt,
          JSON.stringify(nextSpecVer),
          nextProvenance,
          nextVerifiedNotes,
          nextPrimaryKw,
          nextSecondaryKw,
          nextSeoTitle,
          nextSeoDesc,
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
        mustReapprove ? 'item.edited_requires_reapproval' : 'item.update',
        `rev=${nextRevision}, status=${nextStatus}, specs=${nextSpecsVerified}, price_ok=${nextPriceApproved}`,
        mustReapprove ? 'warn' : 'ok'
      );
      const updated = await db.prepare('SELECT * FROM marketing_items WHERE id=?').bind(itemId).first<Row>();
      return J({ ok: true, item: hydrateMarketingItem(updated!, plan) });
    }
  }

  if ((mm = /^\/marketing\/items\/(\d+)\/approve$/.exec(sub)) && m === 'POST') {
    if (isAi) return bad('AI Token không được phép tự duyệt nội dung', 403);
    await requirePerm('marketing.approve', 'marketing:draft');
    const itemId = +mm[1];
    const item = await db.prepare('SELECT * FROM marketing_items WHERE id=?').bind(itemId).first<Row>();
    if (!item) return bad('Không tìm thấy nội dung', 404);
    const b = (await req.json().catch(() => ({}))) as Row;

    let priceOk = Number(item.price_approved || 0);
    let priceBy = String(item.price_verified_by || '');
    let priceAt = String(item.price_verified_at || '');
    const now = nowVN();

    if (item.item_type === 'product') {
      if (!areRequiredSpecGroupsVerified(item)) {
        const pre = evaluatePublishReadiness({ ...item, approved_revision: item.revision_no });
        return bad(pre.blockers.find((x) => /Thông số|xác minh/.test(x)) || 'Phải xác minh đầy đủ từng nhóm thông số sản phẩm trước khi duyệt.', 409);
      }
      if (item.price_mode === 'fixed') {
        if (b.price_approved === true && n(item.proposed_price) > 0) {
          priceOk = 1;
          priceBy = actorLabel;
          priceAt = now;
        } else if (b.price_approved === false) {
          priceOk = 0;
          priceBy = '';
          priceAt = '';
        }
        if (!priceOk || n(item.proposed_price) <= 0) {
          return bad('Sản phẩm giá cố định phải được chủ cửa hàng chủ động xác nhận giá (price_approved = true) và giá > 0 trước khi duyệt.', 409);
        }
      }
    }

    const simulated = { ...item, approved_revision: item.revision_no, price_approved: priceOk };
    const readiness = evaluatePublishReadiness(simulated);
    if (!readiness.publishable) {
      return bad(readiness.blockers.join(' '), 409);
    }

    await db
      .prepare(
        "UPDATE marketing_items SET status='approved', approved_revision=revision_no, price_approved=?, price_verified_by=?, price_verified_at=?, error_message='', non_retryable=0, updated_by=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
      )
      .bind(priceOk, priceBy, priceAt, actorLabel, itemId)
      .run();
    await db
      .prepare('UPDATE marketing_plans SET approved_version=MAX(1,approved_version), approved_by=?, approved_at=? WHERE id=? AND approved_version=0')
      .bind(actorLabel, now, item.plan_id)
      .run();
    await recomputePlanStatus(db, Number(item.plan_id));
    await record(Number(item.plan_id), itemId, 'item.approve', `rev=${item.revision_no}`);
    const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(item.plan_id).first<Row>();
    const updated = await db.prepare('SELECT * FROM marketing_items WHERE id=?').bind(itemId).first<Row>();
    return J({ ok: true, item: hydrateMarketingItem(updated!, plan) });
  }

  if ((mm = /^\/marketing\/items\/(\d+)\/retry$/.exec(sub)) && m === 'POST') {
    await requirePerm('marketing.publish', 'marketing:publish');
    const itemId = +mm[1];
    const item = await db.prepare('SELECT * FROM marketing_items WHERE id=?').bind(itemId).first<Row>();
    if (!item) return bad('Không tìm thấy nội dung', 404);
    const plan = await db.prepare('SELECT * FROM marketing_plans WHERE id=?').bind(item.plan_id).first<Row>();
    if (!plan) return bad('Không tìm thấy kế hoạch', 404);
    const r = await publishApprovedItem(env, item, plan, u.origin, actorLabel);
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
        "UPDATE marketing_items SET status='published', social_provider='manual_handoff', external_post_id=?, external_url=?, published_at=?, error_message='', non_retryable=0, updated_by=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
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
    const nextSt = syncRes.is_published ? 'published' : 'scheduled';
    await db
      .prepare("UPDATE marketing_items SET status=?, external_url=COALESCE(NULLIF(?,''),external_url), updated_at=CURRENT_TIMESTAMP WHERE id=?")
      .bind(nextSt, syncRes.permalink_url || '', itemId)
      .run();
    await recomputePlanStatus(db, Number(item.plan_id));
    return J({ ok: true, status: nextSt, permalink_url: syncRes.permalink_url || item.external_url });
  }

  // 6. Marketing Logs
  if (sub === '/marketing/logs' && m === 'GET') {
    await requirePerm('marketing.read', 'marketing:read');
    const lim = Math.min(200, Math.max(10, n(u.searchParams.get('limit')) || 80));
    const rows = (await db.prepare('SELECT * FROM marketing_logs ORDER BY id DESC LIMIT ?').bind(lim).all<Row>()).results;
    return J({ logs: rows });
  }

  // 7. Monthly Marketing Reports
  if (sub === '/marketing/reports' && m === 'GET') {
    await requirePerm('reports.read', 'reports:read');
    const rows = (
      await db
        .prepare('SELECT month_key,ai_summary,ai_generated_at,generated_by,created_at,updated_at FROM marketing_reports ORDER BY month_key DESC LIMIT 24')
        .all<Row>()
    ).results;
    return J({ reports: rows, providers: getSocialConfigStatus(env) });
  }

  if (sub === '/marketing/reports/generate' && m === 'POST') {
    await requirePerm('reports.read', 'reports:read');
    const b = (await req.json().catch(() => ({}))) as Row;
    const report = await buildMonthlyMarketingReport(env, b.month_key, actorLabel, {
      withAi: !!b.with_ai,
      forceAi: !!b.force_ai,
    });
    await record(0, 0, 'report.generate', `${report.month_key} (with_ai=${!!b.with_ai}, force_ai=${!!b.force_ai})`);
    return J({ ok: true, ...report });
  }

  if ((mm = /^\/marketing\/reports\/(\d{4}-\d{2})$/.exec(sub)) && m === 'GET') {
    await requirePerm('reports.read', 'reports:read');
    const row = await db.prepare('SELECT * FROM marketing_reports WHERE month_key=?').bind(mm[1]).first<Row>();
    if (!row) {
      const fresh = await buildMonthlyMarketingReport(env, mm[1], actorLabel, false);
      return J(fresh);
    }
    return J({
      month_key: row.month_key,
      payload: parseJsonObj(row.payload_json),
      ai_summary: row.ai_summary || '',
      next_month_plan: parseJsonObj(row.next_month_plan_json),
      ai_generated_at: row.ai_generated_at || '',
      generated_by: row.generated_by,
      updated_at: row.updated_at,
    });
  }

  // 8. Manual trigger of Cron automation from Admin UI (never bypasses approval!)
  if (sub === '/marketing/automation/run' && m === 'POST') {
    if (isAi) return bad('Không hỗ trợ AI Token gọi trigger cron trực tiếp', 403);
    await requirePerm('marketing.publish', 'marketing:publish');
    const b = (await req.json().catch(() => ({}))) as Row;
    const summary = await runMarketingCron(env, u.origin, {
      task: s(b.task, 30) || 'all',
      actor: actorLabel,
      forceAi: !!b.force_ai,
    });
    await record(0, 0, 'automation.run', JSON.stringify(summary));
    return J(summary);
  }

  return null;
}
