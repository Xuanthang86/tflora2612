import { fetchGoogleDriveImageBytes } from './src/drive';
import { checkGscVerificationFile, getEffectiveGoogleConfig, getGoogleAccessToken, submitGscSitemap } from './src/marketing/google';
import { handleMarketingRoutes, runMarketingCron } from './src/marketing/routes';
import { buildOpenApiSpec } from './src/openapi';
import { AI_SCOPES, hasPerm, isPermAllowedForRole, normalizeRole, PERM_CATALOG, resolveUserPerms, ROLE_DEFAULTS, ROLE_LEVEL, ROLE_META } from './src/rbac';
import { handleResourceRoutes } from './src/resources';
import { getIndexNowKey, indexNowKeyTxt, page, robotsTxt, sitemap, submitIndexNow } from './src/seo';
import type { AuthCtx, D1Database, D1PreparedStatement, Env, Fetcher, Row } from './src/types';
import {
  applyPromo,
  auth,
  authAi,
  bad,
  body,
  buildDynamicEmvQr,
  cleanProduct,
  classifyHomeSearchIntent,
  deactivateExpiredPromotions,
  eff,
  enc,
  ensureMediaRecords,
  fuzzyTextScore,
  getBestSellerIdSet,
  getCategoryCodePrefix,
  getHomePayload,
  hex,
  IDLE_MS,
  isAdminPreview,
  isConflictErr,
  isImgUrl,
  J,
  limit,
  log,
  logApi,
  type MediaSeedItem,
  n,
  nextCategoryProductCode,
  norm,
  normImg,
  nowVN,
  optionalAuthUser,
  parseAndValidateBudget,
  parseEmvBankInfo,
  parseMoney,
  pbkdf2,
  PF,
  promos,
  purgeExpiredTrashedProducts,
  reindexPartnersSort,
  reorderPartnersSort,
  rnd,
  s,
  scorePostSearch,
  scoreProductSearch,
  sha,
  signOrderDraftToken,
  signOrderReceiptToken,
  slugify,
  strongPw,
  validateSchedule,
  visiblePromos,
} from './src/utils';

export type { D1Database, D1PreparedStatement, Env, Fetcher };

const ORDER_STATUS = ['pending', 'confirmed', 'preparing', 'shipping', 'done', 'cancelled'];

const CR: Record<string, { t: string; f: string[]; permR: string; permW: string }> = {
  banners: { t: 'banners', f: ['title', 'subtitle', 'image', 'link', 'btn', 'sort', 'active'], permR: 'banners.read', permW: 'banners.write' },
  partners: { t: 'partners', f: ['name', 'logo', 'link', 'sort', 'active'], permR: 'partners.read', permW: 'partners.write' },
  'post-categories': { t: 'post_categories', f: ['name', 'slug', 'sort', 'active'], permR: 'posts.read', permW: 'posts.update' },
};

async function searchProductsForStore(
  db: D1Database,
  whereSqlNoQ: string,
  binds: unknown[],
  rawQ: string,
  bestIds: Set<number>,
  sortMode = ''
): Promise<{ items: Row[]; scores: number[] }> {
  const [prodRes, catRes] = await Promise.all([
    db
      .prepare(
        `SELECT products.*, (SELECT COALESCE(SUM(qty),0) FROM order_items WHERE product_id=products.id) _sold FROM products WHERE ${whereSqlNoQ} ORDER BY id DESC`
      )
      .bind(...binds)
      .all<Row>(),
    db.prepare('SELECT id,name,slug,seo_keywords,description FROM categories').all<Row>(),
  ]);
  const catMap = new Map<number, Row>();
  for (const c of catRes.results) catMap.set(Number(c.id), c);

  const runPass = (allowFuzzy: boolean) => {
    const out: { row: Row; score: number }[] = [];
    for (const rawRow of prodRes.results) {
      const cat = catMap.get(Number(rawRow.category_id || 0));
      const enriched: Row = {
        ...rawRow,
        category_name: cat?.name || '',
        category_slug: cat?.slug || '',
        category_keywords: cat?.seo_keywords || '',
        category_desc: cat?.description || '',
      };
      const sc = scoreProductSearch(rawQ, enriched, allowFuzzy);
      if (sc > 0) out.push({ row: rawRow, score: sc });
    }
    return out;
  };

  let scored = runPass(false);
  if (!scored.length) scored = runPass(true);

  const effPrice = (r: Row) => (Number(r.sale_price) > 0 && Number(r.sale_price) < Number(r.price) ? Number(r.sale_price) : Number(r.price));
  scored.sort((x, y) => {
    const a = x.row;
    const b = y.row;
    if (sortMode === 'price_asc') {
      const ma = a.price_mode === 'fixed' ? 0 : 1;
      const mb = b.price_mode === 'fixed' ? 0 : 1;
      if (ma !== mb) return ma - mb;
      return effPrice(a) - effPrice(b) || y.score - x.score;
    }
    if (sortMode === 'price_desc') {
      const ma = a.price_mode === 'fixed' ? 0 : 1;
      const mb = b.price_mode === 'fixed' ? 0 : 1;
      if (ma !== mb) return ma - mb;
      return effPrice(b) - effPrice(a) || y.score - x.score;
    }
    if (sortMode === 'featured') {
      return Number(b.featured || 0) - Number(a.featured || 0) || y.score - x.score || Number(b.id) - Number(a.id);
    }
    if (sortMode === 'best') {
      return Number(b._sold || 0) - Number(a._sold || 0) || y.score - x.score || Number(b.id) - Number(a.id);
    }
    const aBest = bestIds.has(Number(a.id)) ? 1 : 0;
    const bBest = bestIds.has(Number(b.id)) ? 1 : 0;
    return y.score - x.score || bBest - aBest || Number(b.featured || 0) - Number(a.featured || 0) || Number(b.id) - Number(a.id);
  });

  const items = scored.map(({ row }) => {
    const { _sold: _s, ...rest } = row;
    const isBest = bestIds.has(Number(rest.id)) ? 1 : 0;
    return { ...rest, image: normImg(rest.image), is_best: isBest, is_new: isBest ? 0 : rest.is_new };
  });
  return { items, scores: scored.map((x) => x.score) };
}

async function searchPostsForStore(
  db: D1Database,
  pv: boolean,
  catSlug: string,
  rawQ: string
): Promise<{ items: Row[]; scores: number[] }> {
  const now = nowVN();
  const w = pv
    ? ["COALESCE(TRIM(p.deleted_at),'')=''"]
    : ["COALESCE(TRIM(p.deleted_at),'')=''", "p.status='published'", "(COALESCE(p.published_at,'')='' OR REPLACE(p.published_at,'T',' ')<=?)"];
  const a: unknown[] = pv ? [] : [now];
  if (catSlug) {
    w.push('c.slug=?');
    a.push(catSlug);
  }
  const rows = (
    await db
      .prepare(
        `SELECT p.id,p.title,p.slug,p.excerpt,p.content,p.image,p.tags,p.seo_title,p.seo_desc,COALESCE(NULLIF(p.published_at,''),p.created_at) published_at,p.created_at,c.name category,c.slug category_slug FROM posts p LEFT JOIN post_categories c ON c.id=p.category_id WHERE ${w.join(' AND ')} ORDER BY COALESCE(NULLIF(p.published_at,''),p.created_at) DESC,p.id DESC`
      )
      .bind(...a)
      .all<Row>()
  ).results;

  const runPass = (allowFuzzy: boolean) => {
    const out: { row: Row; score: number }[] = [];
    for (const row of rows) {
      const sc = scorePostSearch(rawQ, row, allowFuzzy);
      if (sc > 0) out.push({ row, score: sc });
    }
    return out;
  };

  let scored = runPass(false);
  if (!scored.length) scored = runPass(true);

  scored.sort(
    (x, y) =>
      y.score - x.score ||
      String(y.row.published_at || y.row.created_at || '').localeCompare(String(x.row.published_at || x.row.created_at || '')) ||
      Number(y.row.id) - Number(x.row.id)
  );

  const items = scored.map(({ row }) => {
    const { content: _c, seo_title: _st, seo_desc: _sd, ...rest } = row;
    return { ...rest, image: normImg(rest.image) };
  });
  return { items, scores: scored.map((x) => x.score) };
}

async function route(req: Request, env: Env, u: URL, p: string): Promise<Response> {
  const m = req.method;
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'x';
  const db = env.DB;
  let mm: RegExpExecArray | null;

  // =========================================================================
  // 1. PUBLIC STOREFRONT API
  // =========================================================================
  if (m === 'GET' && p === '/api/media/gdrive') {
    const fileId = s(u.searchParams.get('id'), 120).trim();
    const edgeCache = typeof caches !== 'undefined' && (caches as unknown as { default?: Cache }).default ? (caches as unknown as { default: Cache }).default : null;
    const cacheKey = new Request(`${u.origin}/api/media/gdrive?id=${encodeURIComponent(fileId)}&hq=2`, { method: 'GET' });
    if (edgeCache && fileId) {
      const cached = await edgeCache.match(cacheKey).catch(() => undefined);
      if (cached) return cached;
    }
    let res = await fetchGoogleDriveImageBytes(fileId);
    if (!res.ok && res.status !== 400) {
      try {
        const cfg = await getEffectiveGoogleConfig(env);
        if (cfg && cfg.auth_method && cfg.auth_method !== 'unconfigured') {
          const tok = await getGoogleAccessToken(env, cfg, 'drive');
          if (tok.ok && tok.access_token) res = await fetchGoogleDriveImageBytes(fileId, tok.access_token);
        }
      } catch {}
    }
    if (!res.ok || !res.bytes || !res.mime) {
      return new Response(res.error || 'Không tìm thấy ảnh Google Drive', {
        status: res.status || 404,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    const bodyBytes = new Uint8Array(res.bytes.byteLength);
    bodyBytes.set(res.bytes);
    const outRes = new Response(bodyBytes, {
      status: 200,
      headers: {
        'content-type': res.mime,
        'cache-control': 'public, max-age=86400, stale-while-revalidate=604800',
        'x-content-type-options': 'nosniff',
        'access-control-allow-origin': '*',
      },
    });
    if (edgeCache && fileId) {
      await edgeCache.put(cacheKey, outRes.clone()).catch(() => {});
    }
    return outRes;
  }

  if (m === 'GET' && p === '/api/settings') {
    const r = await db.prepare('SELECT k,v FROM settings').all<Row>();
    return J(Object.fromEntries(r.results.map((x) => [x.k, x.v])));
  }

  if (m === 'GET' && p === '/api/categories') {
    return J(
      (
        await db
          .prepare('SELECT id,name,slug,parent_id,description,image,seo_title,seo_desc,seo_content,seo_keywords FROM categories WHERE visible=1 ORDER BY sort,id')
          .all<Row>()
      ).results.map((c) => ({ ...c, image: normImg(c.image, true) }))
    );
  }

  if (m === 'GET' && p === '/api/home') {
    const pv = await isAdminPreview(req, env, u);
    return J(await getHomePayload(db, pv));
  }

  if (m === 'GET' && p === '/api/products') {
    const q = u.searchParams;
    const pv = await isAdminPreview(req, env, u);
    const w = pv ? ["COALESCE(TRIM(deleted_at),'')=''"] : ['visible=1', "COALESCE(TRIM(deleted_at),'')=''"];
    const a: unknown[] = [];
    const E = 'COALESCE(NULLIF(sale_price,0),price)';
    const defaultOrd = 'is_new DESC,(SELECT COALESCE(SUM(qty),0) FROM order_items WHERE product_id=products.id) DESC,id DESC';

    const bestIds = await getBestSellerIdSet(db, 2);
    const markBest = (row: Row): Row => {
      const isBest = bestIds.has(Number(row.id)) ? 1 : 0;
      return { ...row, image: normImg(row.image), is_best: isBest, is_new: isBest ? 0 : row.is_new };
    };

    if (q.get('grouped') === '1' && !q.get('cat') && !q.get('q') && !q.get('mode') && !q.get('sort') && !q.get('slug') && !q.get('id')) {
      const perCat = Math.max(1, Math.min(24, n(q.get('per_cat')) || 5));
      const rowsPerPage = Math.max(1, Math.min(12, n(q.get('rows')) || 3));
      const pg = Math.max(1, n(q.get('page')) || 1);
      const cats = (
        await db
          .prepare('SELECT id,name,slug,parent_id,description,image,seo_title,seo_desc,seo_content,seo_keywords FROM categories WHERE visible=1 ORDER BY sort,id')
          .all<Row>()
      ).results;
      const allProds = (
        await db
          .prepare(
            `SELECT * FROM (SELECT p.*, (SELECT COALESCE(SUM(qty),0) FROM order_items WHERE product_id=p.id) _sold, ROW_NUMBER() OVER (PARTITION BY p.category_id ORDER BY p.is_new DESC, (SELECT COALESCE(SUM(qty),0) FROM order_items WHERE product_id=p.id) DESC, p.id DESC) rn FROM products p WHERE p.category_id IS NOT NULL AND ${w.join(' AND ')}) WHERE rn<=? ORDER BY category_id, is_new DESC, _sold DESC, id DESC`
          )
          .bind(perCat)
          .all<Row>()
      ).results;
      const byCatMap: Record<string, Row[]> = {};
      for (const row of allProds) {
        const { rn: _rn, _sold: _s, ...item } = row;
        const k = String(item.category_id);
        if (!byCatMap[k]) byCatMap[k] = [];
        byCatMap[k].push(markBest(item));
      }
      const nonEmptyGroups = cats
        .map((c) => ({ category: { ...c, image: normImg(c.image) }, items: byCatMap[String(c.id)] || [] }))
        .filter((g) => g.items.length > 0);
      const groupsTotal = nonEmptyGroups.length;
      const totalPages = Math.max(1, Math.ceil(groupsTotal / rowsPerPage));
      const curPage = Math.min(pg, totalPages);
      const startRow = (curPage - 1) * rowsPerPage;
      const pageGroups = nonEmptyGroups.slice(startRow, startRow + rowsPerPage);
      const totalGroupedItems = nonEmptyGroups.reduce((sum, g) => sum + g.items.length, 0);
      const offsetItems = nonEmptyGroups.slice(0, startRow).reduce((sum, g) => sum + g.items.length, 0);
      const flatItems = pageGroups.flatMap((g) => g.items);
      const cntRow = await db.prepare(`SELECT COUNT(*) c FROM products WHERE ${w.join(' AND ')}`).first<{ c: number }>();
      return J({
        grouped: true,
        groups: pageGroups,
        items: flatItems,
        page: curPage,
        rows_per_page: rowsPerPage,
        per_cat: perCat,
        groups_total: groupsTotal,
        total_pages: totalPages,
        total: totalGroupedItems,
        catalog_total: Number(cntRow?.c || 0),
        start_index: flatItems.length ? offsetItems + 1 : 0,
        end_index: offsetItems + flatItems.length,
        more: curPage < totalPages,
      });
    }

    if (q.get('cat')) {
      w.push('category_id=?');
      a.push(n(q.get('cat')));
    } else if (q.get('cat_slug')) {
      w.push('category_id=(SELECT id FROM categories WHERE slug=? AND visible=1 LIMIT 1)');
      a.push(s(q.get('cat_slug'), 120));
    }
    if (q.get('id')) {
      w.push('id=?');
      a.push(n(q.get('id')));
    }
    if (q.get('slug')) {
      w.push('slug=?');
      a.push(s(q.get('slug'), 120));
    }
    if (q.get('mode') === 'fixed' || q.get('mode') === 'contact') {
      w.push('price_mode=?');
      a.push(q.get('mode'));
    }
    if (q.get('exclude')) {
      w.push('id!=?');
      a.push(n(q.get('exclude')));
    }
    if (q.get('min')) {
      w.push(`price_mode='fixed' AND ${E}>=?`);
      a.push(n(q.get('min')));
    }
    if (q.get('max')) {
      w.push(`price_mode='fixed' AND ${E}<=?`);
      a.push(n(q.get('max')));
    }
    const ord: Record<string, string> = {
      price_asc: `price_mode DESC,${E} ASC`,
      price_desc: `${E} DESC`,
      featured: 'featured DESC,id DESC',
      best: '(SELECT COALESCE(SUM(qty),0) FROM order_items WHERE product_id=products.id) DESC,is_new ASC,featured DESC,id DESC',
    };
    const pg = Math.max(1, n(q.get('page')) || 1);
    const lim = Math.min(100, n(q.get('limit')) || 15);
    const rawSearchQ = s(q.get('q'), 80).trim();
    if (rawSearchQ && !q.get('id') && !q.get('slug')) {
      const { items: matched } = await searchProductsForStore(db, w.join(' AND '), a, rawSearchQ, bestIds, s(q.get('sort'), 24));
      const total = matched.length;
      const totalPages = Math.max(1, Math.ceil(total / lim));
      const curPage = Math.min(pg, totalPages);
      const offset = (curPage - 1) * lim;
      const items = matched.slice(offset, offset + lim);
      const startIdx = items.length ? offset + 1 : 0;
      const endIdx = offset + items.length;
      return J({
        items,
        total,
        page: curPage,
        limit: lim,
        total_pages: totalPages,
        start_index: startIdx,
        end_index: endIdx,
        more: offset + items.length < total,
      });
    }
    if (rawSearchQ) {
      const term = '%' + rawSearchQ + '%';
      const normClean = norm(rawSearchQ).replace(/[^a-z0-9]+/g, ' ').trim();
      if (normClean) {
        const normTerm = '%' + normClean + '%';
        w.push("(name LIKE ? OR code LIKE ? OR slug LIKE ? OR REPLACE(slug,'-',' ') LIKE ?)");
        a.push(term, term, term, normTerm);
      } else {
        w.push('(name LIKE ? OR code LIKE ? OR slug LIKE ?)');
        a.push(term, term, term);
      }
    }
    const whereSql = w.join(' AND ');

    if (q.get('sort') === 'random') {
      const allRows = (
        await db.prepare(`SELECT * FROM products WHERE ${whereSql} ORDER BY id DESC`).bind(...a).all<Row>()
      ).results;
      const seedVal = Math.max(1, n(q.get('seed')) || Math.floor(Math.random() * 2147483647) + 1);
      let sState = seedVal >>> 0;
      const nextRand = () => {
        sState = (sState + 0x6d2b79f5) >>> 0;
        let r = Math.imul(sState ^ (sState >>> 15), 1 | sState);
        r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
      };
      const shuffle = <T,>(arr: T[]) => {
        const out = [...arr];
        for (let i = out.length - 1; i > 0; i--) {
          const j = Math.floor(nextRand() * (i + 1));
          const tmp = out[i];
          out[i] = out[j];
          out[j] = tmp;
        }
        return out;
      };
      const preferCat = n(q.get('prefer_cat'));
      const ordered =
        preferCat > 0
          ? [
              ...shuffle(allRows.filter((x) => Number(x.category_id) === preferCat)),
              ...shuffle(allRows.filter((x) => Number(x.category_id) !== preferCat)),
            ]
          : shuffle(allRows);
      const total = ordered.length;
      const totalPages = Math.max(1, Math.ceil(total / lim));
      const curPage = Math.min(pg, totalPages);
      const offset = (curPage - 1) * lim;
      const items = ordered.slice(offset, offset + lim).map(markBest);
      const startIdx = items.length ? offset + 1 : 0;
      const endIdx = offset + items.length;
      return J({
        items,
        total,
        page: curPage,
        limit: lim,
        total_pages: totalPages,
        start_index: startIdx,
        end_index: endIdx,
        more: offset + items.length < total,
      });
    }

    if (q.get('sort') === 'best' && !q.get('cat') && !q.get('cat_slug')) {
      const whereBestSql = [...w, 'EXISTS (SELECT 1 FROM categories c WHERE c.id=products.category_id AND c.visible=1)'].join(' AND ');
      const allBestRows = (
        await db
          .prepare(
            `SELECT products.*,
                    (SELECT c.slug FROM categories c WHERE c.id=products.category_id) _cat_slug,
                    (SELECT c.sort FROM categories c WHERE c.id=products.category_id) _cat_sort,
                    (SELECT COALESCE(SUM(qty),0) FROM order_items WHERE product_id=products.id) _sold
             FROM products
             WHERE ${whereBestSql}
             ORDER BY _sold DESC, is_new ASC, featured DESC, id DESC`
          )
          .bind(...a)
          .all<Row>()
      ).results;
      const buckets = new Map<string, Row[]>();
      const catMeta = new Map<string, { sort: number; id: number }>();
      for (const row of allBestRows) {
        const { _cat_slug: _cs, _cat_sort: _csort, _sold: _s, ...item } = row;
        const k = String(_cs || item.category_id || '0');
        if (!buckets.has(k)) {
          buckets.set(k, []);
          catMeta.set(k, { sort: Number(_csort || 0), id: Number(item.category_id || 0) });
        }
        buckets.get(k)!.push(item);
      }
      const catCycle = [...buckets.keys()].sort((ka, kb) => {
        const ma = catMeta.get(ka) || { sort: 0, id: 0 };
        const mb = catMeta.get(kb) || { sort: 0, id: 0 };
        return ma.sort - mb.sort || ma.id - mb.id;
      });
      const interleaved: Row[] = [];
      let round = 0;
      let added = true;
      while (added) {
        added = false;
        for (const k of catCycle) {
          const list = buckets.get(k) || [];
          if (round < list.length) {
            interleaved.push(list[round]);
            added = true;
          }
        }
        round++;
      }
      const total = interleaved.length;
      const totalPages = Math.max(1, Math.ceil(total / lim));
      const curPage = Math.min(pg, totalPages);
      const offset = (curPage - 1) * lim;
      const items = interleaved.slice(offset, offset + lim).map(markBest);
      const startIdx = items.length ? offset + 1 : 0;
      const endIdx = offset + items.length;
      return J({
        items,
        total,
        page: curPage,
        limit: lim,
        total_pages: totalPages,
        start_index: startIdx,
        end_index: endIdx,
        more: offset + items.length < total,
      });
    }

    const [cntRow, r] = await Promise.all([
      db.prepare(`SELECT COUNT(*) c FROM products WHERE ${whereSql}`).bind(...a).first<{ c: number }>(),
      db
        .prepare(`SELECT * FROM products WHERE ${whereSql} ORDER BY ${ord[q.get('sort') || ''] || defaultOrd} LIMIT ${lim + 1} OFFSET ${(pg - 1) * lim}`)
        .bind(...a)
        .all<Row>(),
    ]);
    const total = Number(cntRow?.c || 0);
    const items = r.results.slice(0, lim).map(markBest);
    if (q.get('slug') && items[0]) {
      items[0].images = (
        await db.prepare('SELECT url FROM product_images WHERE product_id=? ORDER BY sort,id').bind(items[0].id).all<Row>()
      ).results.map((x) => normImg(x.url));
    }
    const startIdx = items.length ? (pg - 1) * lim + 1 : 0;
    const endIdx = (pg - 1) * lim + items.length;
    return J({
      items,
      total,
      page: pg,
      limit: lim,
      total_pages: Math.max(1, Math.ceil(total / lim)),
      start_index: startIdx,
      end_index: endIdx,
      more: r.results.length > lim,
    });
  }

  if (m === 'GET' && p === '/api/address-suggest') {
    await limit(env, 'addr:' + ip, 45, 1);
    const qAddr = s(u.searchParams.get('q'), 140).trim();
    if (qAddr.length < 2) return J({ items: [] });
    try {
      const apiUrl = new URL('https://nominatim.openstreetmap.org/search');
      apiUrl.searchParams.set('format', 'jsonv2');
      apiUrl.searchParams.set('addressdetails', '1');
      apiUrl.searchParams.set('countrycodes', 'vn');
      apiUrl.searchParams.set('accept-language', 'vi');
      apiUrl.searchParams.set('limit', '6');
      apiUrl.searchParams.set('q', qAddr);
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 2200) : null;
      try {
        const res = await fetch(apiUrl.toString(), {
          headers: { 'user-agent': 'TFloraStorefront/1.0 (+https://tflora.xuanthang.io.vn)' },
          signal: ctrl?.signal,
        });
        if (!res.ok) return J({ items: [] });
        const rows = (await res.json()) as any[];
        const seen = new Set<string>();
        const items = (Array.isArray(rows) ? rows : [])
          .map((row) => {
            const addr = row?.address || {};
            const streetPart = [addr.house_number, addr.road || addr.pedestrian || addr.residential].filter(Boolean).join(' ').trim();
            const ward = addr.suburb || addr.quarter || addr.neighbourhood || addr.village || addr.hamlet || '';
            const district = addr.city_district || addr.county || addr.town || addr.district || '';
            const province = addr.city || addr.state || addr.province || '';
            const parts = [streetPart || row?.name || '', ward, district, province]
              .map((x) => String(x || '').trim())
              .filter(Boolean);
            const dedupParts = parts.filter((x, idx) => parts.indexOf(x) === idx);
            const rawDisp = String(row?.display_name || '')
              .replace(/,\s*Việt Nam$/i, '')
              .replace(/,\s*\d{5,6}(?=,|$)/g, '')
              .trim();
            const label = (dedupParts.length >= 2 ? dedupParts.join(', ') : rawDisp || dedupParts.join(', ')).slice(0, 260);
            return label ? { label, street: streetPart, ward, district, province } : null;
          })
          .filter((it): it is { label: string; street: string; ward: string; district: string; province: string } => {
            if (!it || !it.label || seen.has(it.label.toLowerCase())) return false;
            seen.add(it.label.toLowerCase());
            return true;
          })
          .slice(0, 6);
        return J({ items });
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      return J({ items: [] });
    }
  }

  if (m === 'POST' && p === '/api/orders') {
    await limit(env, 'order:' + ip, 10, 60);
    const authUser = await optionalAuthUser(req, env);
    const b = await body(req);
    const it = Array.isArray(b.items) ? b.items.slice(0, 50) : [];
    if (!it.length) return bad('Giỏ hàng trống');
    const f = {
      buyer_name: s(b.buyer_name, 100),
      buyer_phone: s(b.buyer_phone, 15),
      rcv_name: s(b.rcv_name, 100),
      rcv_phone: s(b.rcv_phone, 15),
      rcv_address: s(b.rcv_address, 300),
    };
    const buyerEmail = s(b.buyer_email, 120) || s(authUser?.email, 120);
    const orderUserId = authUser ? Number(authUser.id) : null;
    if (!f.buyer_name || !f.rcv_name || !f.rcv_address) return bad('Vui lòng điền đủ họ tên và địa chỉ nhận hàng');
    if (!/^0\d{9,10}$/.test(f.buyer_phone) || !/^0\d{9,10}$/.test(f.rcv_phone)) return bad('Số điện thoại không hợp lệ');
    validateSchedule(b.deliver_date, b.deliver_time);
    const st = Object.fromEntries((await db.prepare('SELECT k,v FROM settings').all<Row>()).results.map((x) => [x.k, x.v]));
    const pay = s(b.payment, 10);
    if (!String(st.payments || '').split(',').map((x: string) => x.trim()).includes(pay)) return bad('Phương thức thanh toán chưa được hỗ trợ');
    const bankQr = normImg(st.bank_qr, true);
    const bankQrPayload = s(st.bank_qr_payload, 1000);
    const emvInfo = bankQrPayload ? parseEmvBankInfo(bankQrPayload) : { bin: '', bank_code: '', bank_account: '', bank_owner: '' };
    const bankCode = s(st.bank_code, 30) || emvInfo.bank_code;
    const bankAccount = s(st.bank_account, 50) || emvInfo.bank_account;
    const bankOwner = s(st.bank_owner, 120) || emvInfo.bank_owner;
    const bankText = s(st.bank, 500);
    const bankReady = Boolean((bankCode && bankAccount) || bankQr || bankQrPayload || bankText);
    if (pay === 'bank' && !bankReady) return bad('Phương thức thanh toán chưa được hỗ trợ', 400);
    let sub = 0;
    const lines: Row[] = [];
    const rawPromoId = String(b.promo_id ?? '').trim();
    const skipPromo = rawPromoId === 'none';
    const psAll = await promos(db);
    const selPromoId = skipPromo ? 0 : n(b.promo_id);
    const ps = skipPromo ? [] : selPromoId ? psAll.filter((x) => Number(x.id) === selPromoId) : psAll;
    if (selPromoId && !ps.length) {
      return bad('Chương trình khuyến mãi đã chọn chưa bắt đầu hoặc đã hết hạn');
    }
    for (const x of it) {
      const qty = Math.min(99, n(x.qty));
      const pr0 = await db.prepare("SELECT * FROM products WHERE id=? AND visible=1 AND COALESCE(deleted_at,'')=''").bind(n(x.id)).first<Row>();
      const pr = pr0 && applyPromo(pr0, ps);
      if (!pr || pr.price_mode !== 'fixed' || !qty) return bad('Có sản phẩm không còn hợp lệ, vui lòng kiểm tra lại giỏ hàng');
      const up = eff(pr);
      sub += up * qty;
      lines.push({ id: pr.id, name: pr.name, up, qty });
    }
    const ship = sub >= 900000 ? 0 : n(st.ship_fee) || 30000;
    const total = sub + ship;
    const payStatus = pay === 'bank' ? 'pending' : 'unpaid';
    const code = 'TF' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + rnd(3).toUpperCase();
    const qrEmv = pay === 'bank' && bankQrPayload ? buildDynamicEmvQr(bankQrPayload, total, code) : '';
    const qrUrl =
      pay === 'bank' && bankCode && bankAccount
        ? `https://img.vietqr.io/image/${encodeURIComponent(bankCode)}-${encodeURIComponent(bankAccount)}-compact2.jpg?amount=${total}&addInfo=${encodeURIComponent(code)}${bankOwner ? '&accountName=' + encodeURIComponent(bankOwner) : ''}`
        : '';
    const replaceCode = s(b.replace_code, 30).toUpperCase();
    const replaceToken = s(b.replace_token, 80);
    const replaceStmts: D1PreparedStatement[] = [];
    if (replaceCode && replaceToken) {
      const oldOrder = await db
        .prepare("SELECT code,buyer_phone,payment,payment_status,status FROM orders WHERE code=?")
        .bind(replaceCode)
        .first<Row>();
      if (oldOrder && oldOrder.payment === 'bank' && oldOrder.payment_status === 'pending' && oldOrder.status === 'pending') {
        const expectedTok = await signOrderDraftToken(env, replaceCode, String(oldOrder.buyer_phone || ''));
        if (replaceToken === expectedTok) {
          replaceStmts.push(
            db.prepare('DELETE FROM account_saved_orders WHERE order_code=?').bind(replaceCode),
            db.prepare('DELETE FROM order_items WHERE order_code=?').bind(replaceCode),
            db.prepare('DELETE FROM order_status_history WHERE order_code=?').bind(replaceCode),
            db.prepare("DELETE FROM orders WHERE code=? AND payment='bank' AND payment_status='pending' AND status='pending'").bind(replaceCode)
          );
        }
      }
    }
    const qrExpiresAt = Date.now() + 20 * 60 * 1000;
    const [draftToken, receiptToken] = await Promise.all([
      pay === 'bank' ? signOrderDraftToken(env, code, f.buyer_phone) : Promise.resolve(''),
      signOrderReceiptToken(env, code, f.buyer_phone),
    ]);
    await db.batch([
      ...replaceStmts,
      db
        .prepare(
          'INSERT INTO orders(code,user_id,buyer_name,buyer_phone,buyer_email,rcv_name,rcv_phone,rcv_address,deliver_date,deliver_time,card_msg,anonymous,note,payment,payment_status,subtotal,ship_fee,total) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
        )
        .bind(
          code,
          orderUserId,
          f.buyer_name,
          f.buyer_phone,
          buyerEmail,
          f.rcv_name,
          f.rcv_phone,
          f.rcv_address,
          s(b.deliver_date, 20),
          s(b.deliver_time, 40),
          s(b.card_msg, 500),
          b.anonymous ? 1 : 0,
          s(b.note, 500),
          pay,
          payStatus,
          sub,
          ship,
          total
        ),
      ...lines.map((l) => db.prepare('INSERT INTO order_items(order_code,product_id,name,unit_price,qty) VALUES(?,?,?,?,?)').bind(code, l.id, l.name, l.up, l.qty)),
      db.prepare('INSERT INTO order_status_history(order_code,status,by_user) VALUES(?,?,?)').bind(code, 'pending', 'khách'),
      ...(orderUserId ? [db.prepare('INSERT OR IGNORE INTO account_saved_orders(user_id,order_code) VALUES(?,?)').bind(orderUserId, code)] : []),
      db
        .prepare('INSERT INTO customers(phone,name,email,address) VALUES(?,?,?,?) ON CONFLICT(phone) DO UPDATE SET name=excluded.name,address=excluded.address')
        .bind(f.buyer_phone, f.buyer_name, buyerEmail, f.rcv_address),
    ]);
    return J(
      {
        code,
        total,
        payment: pay,
        payment_status: payStatus,
        qr_emv: qrEmv,
        qr_url: qrUrl,
        bank_qr: pay === 'bank' ? bankQr : '',
        bank_code: bankCode,
        bank_account: bankAccount,
        bank_owner: bankOwner,
        bank: bankText,
        qr: {
          bank_code: bankCode,
          bank_account: bankAccount,
          bank_owner: bankOwner,
          transfer_content: code,
          amount: total,
        },
        qr_ttl_sec: 1200,
        qr_expires_at: pay === 'bank' ? qrExpiresAt : 0,
        draft_token: draftToken,
        receipt_token: receiptToken,
      },
      201
    );
  }

  if (m === 'GET' && p === '/api/orders/payment-status') {
    await limit(env, 'payst:' + ip, 120, 5);
    const code = s(u.searchParams.get('code'), 30).toUpperCase();
    const phone = s(u.searchParams.get('phone'), 15);
    if (!code || !phone) return bad('Thiếu mã đơn hoặc số điện thoại');
    const o = await db
      .prepare('SELECT code,total,payment,payment_status,status,paid_at,created_at FROM orders WHERE code=? AND buyer_phone=?')
      .bind(code, phone)
      .first<Row>();
    if (!o) return bad('Không tìm thấy đơn hàng phù hợp', 404);
    const createdStr = String(o.created_at || '').trim();
    const createdMs = createdStr ? Date.parse(createdStr.includes('T') ? createdStr : createdStr.replace(' ', 'T') + 'Z') : NaN;
    const expiresAt = Number.isFinite(createdMs) ? createdMs + 20 * 60 * 1000 : Date.now() + 20 * 60 * 1000;
    const paySt = String(o.payment_status || 'unpaid');
    const expired = paySt !== 'paid' && Date.now() > expiresAt;
    const receiptToken = await signOrderReceiptToken(env, String(o.code || ''), phone);
    return J({
      code: o.code,
      total: o.total,
      payment: o.payment,
      payment_status: paySt,
      status: o.status,
      paid_at: o.paid_at || '',
      expires_at: expiresAt,
      expired,
      receipt_token: receiptToken,
    });
  }

  if (m === 'GET' && p === '/api/orders/lookup') {
    await limit(env, 'lookup:' + ip, 20, 15);
    const authUser = await optionalAuthUser(req, env);
    const code = s(u.searchParams.get('code'), 30).toUpperCase();
    const phone = s(u.searchParams.get('phone'), 15);
    const o = await db
      .prepare(
        'SELECT code,user_id,buyer_email,status,payment,payment_status,paid_at,subtotal,ship_fee,total,created_at,deliver_date,deliver_time,rcv_name,rcv_address FROM orders WHERE code=? AND buyer_phone=?'
      )
      .bind(code, phone)
      .first<Row>();
    if (!o) return bad('Không tìm thấy đơn hàng phù hợp', 404);
    if (authUser) {
      await db
        .prepare('INSERT OR IGNORE INTO account_saved_orders(user_id,order_code) VALUES(?,?)')
        .bind(Number(authUser.id), String(o.code || ''))
        .run()
        .catch(() => {});
    }
    o.items = (await db.prepare('SELECT name,qty,unit_price FROM order_items WHERE order_code=?').bind(o.code).all()).results;
    o.receipt_token = await signOrderReceiptToken(env, String(o.code || ''), phone);
    o.synced_account = Boolean(authUser);
    delete o.user_id;
    delete o.buyer_email;
    return J(o);
  }

  if (m === 'GET' && p === '/api/account/session') {
    const u2 = await optionalAuthUser(req, env);
    if (!u2) return J({ logged_in: false, user: null });
    return J({
      logged_in: true,
      user: {
        id: u2.id,
        email: u2.email,
        name: u2.name || '',
        role: u2.role,
        permissions: u2.permissions,
        last_login_at: u2.last_login_at || '',
      },
    });
  }

  if (p === '/api/orders/search' && m === 'POST') {
    await limit(env, 'ordsearch:' + ip, 60, 5);
    const authUser = await optionalAuthUser(req, env);
    const b = await body(req);
    const rawQ = s(b.q, 120);
    const mode = b.mode === 'suggest' ? 'suggest' : 'search';
    if (!rawQ) return J({ orders: [], suggestions: [], locked_match: null });

    const seen = new Set<string>();
    const validPairs: { code: string; phone: string }[] = [];
    if (Array.isArray(b.items)) {
      for (const rawIt of b.items.slice(0, 25)) {
        const code = s(rawIt?.code, 30).toUpperCase();
        const phone = s(rawIt?.phone, 15);
        const token = s(rawIt?.token, 80);
        if (!code || !/^0\d{9,10}$/.test(phone) || !token || seen.has(code)) continue;
        const expected = await signOrderReceiptToken(env, code, phone);
        if (token === expected) {
          seen.add(code);
          validPairs.push({ code, phone });
        }
      }
    }

    let pairRows: Row[] = [];
    if (validPairs.length) {
      const codes = validPairs.map((x) => x.code);
      const pairSet = new Set(validPairs.map((x) => `${x.code}|${x.phone}`));
      pairRows = (
        await db
          .prepare(
            `SELECT code,user_id,buyer_name,buyer_phone,buyer_email,status,payment,payment_status,paid_at,subtotal,ship_fee,total,created_at,deliver_date,deliver_time,rcv_name,rcv_address FROM orders WHERE code IN (${codes.map(() => '?').join(',')}) ORDER BY created_at DESC`
          )
          .bind(...codes)
          .all<Row>()
      ).results.filter((r) => pairSet.has(`${String(r.code || '').toUpperCase()}|${String(r.buyer_phone || '')}`));
    }

    const canReadAll = Boolean(authUser && hasPerm(authUser.permissions, 'orders.read'));
    const byCode = new Map<string, Row>();
    const syncedCodes = new Set<string>();

    if (canReadAll) {
      const allRows = (
        await db
          .prepare(
            'SELECT code,user_id,buyer_name,buyer_phone,buyer_email,status,payment,payment_status,paid_at,subtotal,ship_fee,total,created_at,deliver_date,deliver_time,rcv_name,rcv_address FROM orders ORDER BY created_at DESC LIMIT 250'
          )
          .all<Row>()
      ).results;
      for (const r of allRows) {
        const ck = String(r.code || '').toUpperCase();
        if (ck) byCode.set(ck, r);
      }
    } else if (authUser) {
      const acctRows = (
        await db
          .prepare(
            `SELECT code,user_id,buyer_name,buyer_phone,buyer_email,status,payment,payment_status,paid_at,subtotal,ship_fee,total,created_at,deliver_date,deliver_time,rcv_name,rcv_address
             FROM orders
             WHERE user_id=?
                OR (COALESCE(buyer_email,'')!='' AND LOWER(buyer_email)=LOWER(?))
                OR code IN (SELECT order_code FROM account_saved_orders WHERE user_id=?)
             ORDER BY created_at DESC LIMIT 150`
          )
          .bind(Number(authUser.id), String(authUser.email || ''), Number(authUser.id))
          .all<Row>()
      ).results;
      for (const r of acctRows) {
        const ck = String(r.code || '').toUpperCase();
        if (!ck) continue;
        byCode.set(ck, r);
        syncedCodes.add(ck);
      }
    }
    for (const r of pairRows) {
      const ck = String(r.code || '').toUpperCase();
      if (ck && !byCode.has(ck)) byCode.set(ck, r);
    }

    const candidates = [...byCode.values()];
    const itemsByCode = new Map<string, Row[]>();
    if (candidates.length) {
      const codes = candidates.map((r) => String(r.code || '')).filter(Boolean);
      for (let i = 0; i < codes.length; i += 80) {
        const chunk = codes.slice(i, i + 80);
        const res = (
          await db
            .prepare(`SELECT order_code,name,qty,unit_price FROM order_items WHERE order_code IN (${chunk.map(() => '?').join(',')})`)
            .bind(...chunk)
            .all<Row>()
        ).results;
        for (const itRow of res) {
          const k = String(itRow.order_code || '').toUpperCase();
          const arr = itemsByCode.get(k) || [];
          arr.push({ name: itRow.name, qty: itRow.qty, unit_price: itRow.unit_price });
          itemsByCode.set(k, arr);
        }
      }
    }

    const scored: { row: Row; items: Row[]; score: number; codeScore: number; buyerScore: number; rcvScore: number }[] = [];
    for (const r of candidates) {
      const ck = String(r.code || '').toUpperCase();
      const items = itemsByCode.get(ck) || [];
      const codeScore = fuzzyTextScore(rawQ, ck);
      const buyerScore = fuzzyTextScore(rawQ, String(r.buyer_name || ''));
      const rcvScore = fuzzyTextScore(rawQ, String(r.rcv_name || ''));
      let bestItemScore = 0;
      for (const it of items) {
        bestItemScore = Math.max(bestItemScore, fuzzyTextScore(rawQ, String(it.name || '')));
      }
      const bestScore = Math.max(codeScore, bestItemScore, buyerScore, rcvScore);
      if (bestScore >= 13) {
        scored.push({ row: r, items, score: bestScore, codeScore, buyerScore, rcvScore });
      }
    }
    scored.sort((a, c) => c.score - a.score || String(c.row.created_at || '').localeCompare(String(a.row.created_at || '')));

    const suggMap = new Map<string, { label: string; value: string; sub: string; score: number }>();
    const addSugg = (labelRaw: string, subRaw: string, sc: number) => {
      const label = String(labelRaw || '').trim();
      if (!label || sc < 13) return;
      const key = norm(label);
      const prev = suggMap.get(key);
      if (!prev || sc > prev.score) {
        suggMap.set(key, { label, value: label, sub: subRaw, score: sc });
      }
    };
    for (const entry of scored.slice(0, 25)) {
      const oCode = String(entry.row.code || '');
      for (const it of entry.items) {
        const itName = String(it.name || '').trim();
        const itScore = fuzzyTextScore(rawQ, itName);
        if (itScore >= 13) addSugg(itName, oCode, itScore);
      }
      if (entry.codeScore >= 13) {
        const firstItem = String(entry.items[0]?.name || '').trim();
        addSugg(oCode, firstItem || String(entry.row.rcv_name || ''), entry.codeScore + 2);
      }
      if (entry.buyerScore >= 18) addSugg(String(entry.row.buyer_name || ''), oCode, entry.buyerScore);
      if (entry.rcvScore >= 18) addSugg(String(entry.row.rcv_name || ''), oCode, entry.rcvScore);
    }
    const suggestions = [...suggMap.values()]
      .sort((a, c) => c.score - a.score || a.label.localeCompare(c.label))
      .slice(0, 8)
      .map(({ label, value, sub }) => ({ label, value, sub }));

    if (mode === 'suggest') {
      if (!authUser) return J({ suggestions: [] });
      return J({ suggestions });
    }

    const authUid = authUser ? Number(authUser.id) : 0;
    const authEmail = authUser ? String(authUser.email || '').trim().toLowerCase() : '';
    const pairKeySet = new Set(validPairs.map((x) => x.code));
    const ordersOut = await Promise.all(
      scored.slice(0, 30).map(async ({ row: r, items }) => {
        const ck = String(r.code || '').toUpperCase();
        const ph = String(r.buyer_phone || '');
        const ownedByAccount = Boolean(
          authUser &&
            ((r.user_id !== null && r.user_id !== undefined && Number(r.user_id) === authUid) ||
              (authEmail && String(r.buyer_email || '').trim().toLowerCase() === authEmail))
        );
        const canReceipt = pairKeySet.has(ck) || ownedByAccount || syncedCodes.has(ck);
        return {
          code: r.code,
          buyer_name: r.buyer_name || '',
          status: r.status,
          payment: r.payment,
          payment_status: r.payment_status,
          paid_at: r.paid_at || '',
          subtotal: r.subtotal,
          ship_fee: r.ship_fee,
          total: r.total,
          created_at: r.created_at,
          deliver_date: r.deliver_date || '',
          deliver_time: r.deliver_time || '',
          rcv_name: r.rcv_name || '',
          rcv_address: r.rcv_address || '',
          items,
          receipt_token: canReceipt && ph ? await signOrderReceiptToken(env, String(r.code || ''), ph) : '',
          synced_account: Boolean(authUser && (ownedByAccount || syncedCodes.has(ck))),
          can_hide: false,
        };
      })
    );

    let lockedMatch: Row | null = null;
    if (!ordersOut.length && /^TF[A-Z0-9]{4,}$/i.test(rawQ.trim())) {
      const exactRow = await db
        .prepare('SELECT code,status,payment,payment_status,total,created_at FROM orders WHERE code=?')
        .bind(rawQ.trim().toUpperCase())
        .first<Row>();
      if (exactRow) {
        lockedMatch = {
          code: exactRow.code,
          status: exactRow.status,
          payment: exactRow.payment,
          payment_status: exactRow.payment_status,
          total: exactRow.total,
          created_at: exactRow.created_at,
        };
      }
    }

    return J({ orders: ordersOut, suggestions: authUser ? suggestions : [], locked_match: lockedMatch });
  }

  if (p === '/api/orders/my-orders/hide' && m === 'POST') {
    await limit(env, 'myord:' + ip, 30, 15);
    const authUser = await optionalAuthUser(req, env);
    const b = await body(req);
    const code = s(b.code, 30).toUpperCase();
    if (authUser && code) {
      await db
        .prepare('DELETE FROM account_saved_orders WHERE user_id=? AND order_code=?')
        .bind(Number(authUser.id), code)
        .run()
        .catch(() => {});
    }
    return J({ ok: true });
  }

  if (p === '/api/orders/my-orders' && (m === 'GET' || m === 'POST')) {
    await limit(env, 'myord:' + ip, 30, 15);
    const authUser = await optionalAuthUser(req, env);

    const hydrateOrderRows = async (rows: Row[], phoneForTok?: string, syncedSet?: Set<string>) => {
      if (!rows.length) return [];
      const codes = rows.map((r) => String(r.code || '')).filter(Boolean);
      const itemsByCode = new Map<string, Row[]>();
      for (let i = 0; i < codes.length; i += 80) {
        const chunk = codes.slice(i, i + 80);
        const res = (
          await db
            .prepare(`SELECT order_code,name,qty,unit_price FROM order_items WHERE order_code IN (${chunk.map(() => '?').join(',')})`)
            .bind(...chunk)
            .all<Row>()
        ).results;
        for (const itRow of res) {
          const k = String(itRow.order_code || '');
          const arr = itemsByCode.get(k) || [];
          arr.push({ name: itRow.name, qty: itRow.qty, unit_price: itRow.unit_price });
          itemsByCode.set(k, arr);
        }
      }
      const authUid = authUser ? Number(authUser.id) : 0;
      const authEmail = authUser ? String(authUser.email || '').trim().toLowerCase() : '';
      return Promise.all(
        rows.map(async (r) => {
          const ph = phoneForTok || String(r.buyer_phone || '');
          const codeKey = String(r.code || '').toUpperCase();
          const ownedByAccount = Boolean(
            authUser &&
              ((r.user_id !== null && r.user_id !== undefined && Number(r.user_id) === authUid) ||
                (authEmail && String(r.buyer_email || '').trim().toLowerCase() === authEmail))
          );
          const isSynced = Boolean(authUser && (ownedByAccount || syncedSet?.has(codeKey)));
          return {
            code: r.code,
            buyer_phone: r.buyer_phone || '',
            status: r.status,
            payment: r.payment,
            payment_status: r.payment_status,
            paid_at: r.paid_at || '',
            subtotal: r.subtotal,
            ship_fee: r.ship_fee,
            total: r.total,
            created_at: r.created_at,
            deliver_date: r.deliver_date || '',
            deliver_time: r.deliver_time || '',
            rcv_name: r.rcv_name || '',
            rcv_address: r.rcv_address || '',
            items: itemsByCode.get(String(r.code || '')) || [],
            receipt_token: ph ? await signOrderReceiptToken(env, String(r.code || ''), ph) : '',
            synced_account: isSynced,
            can_hide: !ownedByAccount,
          };
        })
      );
    };

    const fetchAccountOrders = async (uid: number, email: string) => {
      return (
        await db
          .prepare(
            `SELECT code,user_id,buyer_phone,buyer_email,status,payment,payment_status,paid_at,subtotal,ship_fee,total,created_at,deliver_date,deliver_time,rcv_name,rcv_address
             FROM orders
             WHERE user_id=?
                OR (COALESCE(buyer_email,'')!='' AND LOWER(buyer_email)=LOWER(?))
                OR code IN (SELECT order_code FROM account_saved_orders WHERE user_id=?)
             ORDER BY created_at DESC LIMIT 100`
          )
          .bind(uid, email, uid)
          .all<Row>()
      ).results;
    };

    if (m === 'GET') {
      if (!authUser) return J({ logged_in: false, orders: [] });
      const acctRows = await fetchAccountOrders(Number(authUser.id), String(authUser.email || ''));
      const acctCodes = new Set(acctRows.map((r) => String(r.code || '').toUpperCase()));
      return J({
        logged_in: true,
        user_email: authUser.email,
        orders: await hydrateOrderRows(acctRows, undefined, acctCodes),
      });
    }

    const b = await body(req);

    if (Array.isArray(b.items)) {
      const seen = new Set<string>();
      const validPairs: { code: string; phone: string }[] = [];
      for (const rawIt of b.items.slice(0, 25)) {
        const code = s(rawIt?.code, 30).toUpperCase();
        const phone = s(rawIt?.phone, 15);
        const token = s(rawIt?.token, 80);
        if (!code || !/^0\d{9,10}$/.test(phone) || !token || seen.has(code)) continue;
        const expected = await signOrderReceiptToken(env, code, phone);
        if (token === expected) {
          seen.add(code);
          validPairs.push({ code, phone });
        }
      }

      let pairRows: Row[] = [];
      if (validPairs.length) {
        const codes = validPairs.map((x) => x.code);
        const pairSet = new Set(validPairs.map((x) => `${x.code}|${x.phone}`));
        pairRows = (
          await db
            .prepare(
              `SELECT code,user_id,buyer_phone,buyer_email,status,payment,payment_status,paid_at,subtotal,ship_fee,total,created_at,deliver_date,deliver_time,rcv_name,rcv_address FROM orders WHERE code IN (${codes.map(() => '?').join(',')}) ORDER BY created_at DESC`
            )
            .bind(...codes)
            .all<Row>()
        ).results.filter((r) => pairSet.has(`${String(r.code || '').toUpperCase()}|${String(r.buyer_phone || '')}`));
      }

      if (authUser && pairRows.length) {
        await db
          .batch(
            pairRows.map((r) =>
              db
                .prepare('INSERT OR IGNORE INTO account_saved_orders(user_id,order_code) VALUES(?,?)')
                .bind(Number(authUser.id), String(r.code || ''))
            )
          )
          .catch(() => {});
      }

      let mergedRows: Row[] = pairRows;
      const syncedCodes = new Set<string>();
      if (authUser) {
        const acctRows = await fetchAccountOrders(Number(authUser.id), String(authUser.email || ''));
        const byCode = new Map<string, Row>();
        for (const r of acctRows) {
          const ck = String(r.code || '').toUpperCase();
          if (!ck) continue;
          byCode.set(ck, r);
          syncedCodes.add(ck);
        }
        for (const r of pairRows) {
          const ck = String(r.code || '').toUpperCase();
          if (ck && !byCode.has(ck)) byCode.set(ck, r);
        }
        mergedRows = [...byCode.values()].sort((a, b2) => String(b2.created_at || '').localeCompare(String(a.created_at || '')));
      }

      return J({
        logged_in: Boolean(authUser),
        user_email: authUser?.email || '',
        orders: await hydrateOrderRows(mergedRows, undefined, syncedCodes),
      });
    }

    const phone = s(b.phone, 15);
    const verifier = s(b.verifier, 100);
    if (!/^0\d{9,10}$/.test(phone)) {
      return bad('Vui lòng nhập số điện thoại đặt hàng hợp lệ (bắt đầu bằng 0, 10-11 số)');
    }
    if (!verifier) {
      return bad('Vui lòng nhập Họ tên người đặt hoặc 1 mã đơn hàng để xác minh');
    }
    const rows = (
      await db
        .prepare(
          'SELECT code,user_id,buyer_name,buyer_phone,buyer_email,status,payment,payment_status,paid_at,subtotal,ship_fee,total,created_at,deliver_date,deliver_time,rcv_name,rcv_address FROM orders WHERE buyer_phone=? ORDER BY created_at DESC LIMIT 50'
        )
        .bind(phone)
        .all<Row>()
    ).results;
    const verNorm = norm(verifier);
    const verCode = verifier.trim().toUpperCase();
    const authorized = rows.some(
      (r) => String(r.code || '').toUpperCase() === verCode || (verNorm.length >= 2 && norm(String(r.buyer_name || '')) === verNorm)
    );
    if (!rows.length || !authorized) {
      return bad('Không tìm thấy đơn hàng khớp với số điện thoại và thông tin xác minh', 404);
    }
    const syncedSet = new Set<string>();
    if (authUser) {
      await db
        .batch(
          rows.map((r) => {
            const ck = String(r.code || '').toUpperCase();
            if (ck) syncedSet.add(ck);
            return db
              .prepare('INSERT OR IGNORE INTO account_saved_orders(user_id,order_code) VALUES(?,?)')
              .bind(Number(authUser.id), String(r.code || ''));
          })
        )
        .catch(() => {});
    }
    return J({
      logged_in: Boolean(authUser),
      orders: await hydrateOrderRows(rows, phone, syncedSet),
    });
  }

  if (m === 'POST' && p === '/api/consultations') {
    await limit(env, 'consult:' + ip, 5, 60);
    const b = await body(req);
    if (!s(b.name) || !/^0\d{9,10}$/.test(s(b.phone, 15))) return bad('Vui lòng nhập họ tên và số điện thoại hợp lệ');
    validateSchedule(b.need_date, b.deliver_time);
    const cleanBudget = parseAndValidateBudget(b.budget);
    await db
      .prepare('INSERT INTO consultations(name,phone,product,budget,occasion,need_date,deliver_time,message) VALUES(?,?,?,?,?,?,?,?)')
      .bind(s(b.name, 100), s(b.phone, 15), s(b.product, 200), cleanBudget, s(b.occasion, 100), s(b.need_date, 20), s(b.deliver_time, 40), s(b.message, 1000))
      .run();
    return J({ ok: true }, 201);
  }

  if (m === 'GET' && p === '/api/banners') {
    return J((await db.prepare('SELECT * FROM banners WHERE active=1 ORDER BY sort,id').all<Row>()).results.map((x) => ({ ...x, image: normImg(x.image, true) })));
  }
  if (m === 'GET' && p === '/api/partners') {
    return J((await db.prepare('SELECT * FROM partners WHERE active=1 ORDER BY sort,id').all<Row>()).results.map((x) => ({ ...x, logo: normImg(x.logo, true) })));
  }
  if (m === 'GET' && p === '/api/post-categories') {
    return J((await db.prepare('SELECT id,name,slug FROM post_categories WHERE active=1 ORDER BY sort,id').all()).results);
  }

  if (m === 'GET' && p === '/api/promotions') {
    const [items, applicable] = await Promise.all([visiblePromos(db), promos(db)]);
    return J({ items, applicable });
  }

  if (m === 'GET' && p === '/api/search') {
    const rawQ = s(u.searchParams.get('q'), 80).trim();
    const lim = Math.max(1, Math.min(20, n(u.searchParams.get('limit')) || 6));
    if (!rawQ) {
      return J({ q: '', intent: 'products', products: [], products_total: 0, posts: [], posts_total: 0 });
    }
    const pv = await isAdminPreview(req, env, u);
    const bestIds = await getBestSellerIdSet(db, 2);
    const wProd = pv ? ["COALESCE(TRIM(deleted_at),'')=''"] : ['visible=1', "COALESCE(TRIM(deleted_at),'')=''"];
    const [prodRes, postRes] = await Promise.all([
      searchProductsForStore(db, wProd.join(' AND '), [], rawQ, bestIds, ''),
      searchPostsForStore(db, pv, '', rawQ),
    ]);
    const intent = classifyHomeSearchIntent(rawQ, prodRes.scores, postRes.scores);
    return J({
      q: rawQ,
      intent,
      products: prodRes.items.slice(0, lim),
      products_total: prodRes.items.length,
      posts: postRes.items.slice(0, lim),
      posts_total: postRes.items.length,
    });
  }

  if (m === 'GET' && p === '/api/posts') {
    const q = u.searchParams;
    const pv = await isAdminPreview(req, env, u);
    const now = nowVN();
    const catSlug = s(q.get('cat'), 100);
    const rawSearchQ = s(q.get('q'), 80).trim();
    const lim = Math.min(24, n(q.get('limit')) || 9);
    const pg = Math.max(1, n(q.get('page')) || 1);
    if (rawSearchQ) {
      const { items: matched } = await searchPostsForStore(db, pv, catSlug, rawSearchQ);
      const total = matched.length;
      const totalPages = Math.max(1, Math.ceil(total / lim));
      const curPage = Math.min(pg, totalPages);
      const offset = (curPage - 1) * lim;
      const items = matched.slice(offset, offset + lim);
      const startIdx = items.length ? offset + 1 : 0;
      const endIdx = offset + items.length;
      return J({
        items,
        total,
        page: curPage,
        limit: lim,
        total_pages: totalPages,
        start_index: startIdx,
        end_index: endIdx,
        more: endIdx < total,
      });
    }
    const w = pv
      ? ["COALESCE(TRIM(p.deleted_at),'')=''"]
      : ["COALESCE(TRIM(p.deleted_at),'')=''", "p.status='published'", "(COALESCE(p.published_at,'')='' OR REPLACE(p.published_at,'T',' ')<=?)"];
    const a: unknown[] = pv ? [] : [now];
    if (catSlug) {
      w.push('c.slug=?');
      a.push(catSlug);
    }
    const whereSql = w.join(' AND ');
    const [cntRow, r] = await Promise.all([
      db
        .prepare(`SELECT COUNT(*) c FROM posts p LEFT JOIN post_categories c ON c.id=p.category_id WHERE ${whereSql}`)
        .bind(...a)
        .first<{ c: number }>(),
      db
        .prepare(
          `SELECT p.id,p.title,p.slug,p.excerpt,p.image,p.tags,COALESCE(NULLIF(p.published_at,''),p.created_at) published_at,p.created_at,c.name category,c.slug category_slug FROM posts p LEFT JOIN post_categories c ON c.id=p.category_id WHERE ${whereSql} ORDER BY COALESCE(NULLIF(p.published_at,''),p.created_at) DESC,p.id DESC LIMIT ${lim} OFFSET ${(pg - 1) * lim}`
        )
        .bind(...a)
        .all<Row>(),
    ]);
    const total = Number(cntRow?.c || 0);
    const totalPages = Math.max(1, Math.ceil(total / lim));
    const items = r.results.map((x) => ({ ...x, image: normImg(x.image, true) }));
    const startIdx = items.length ? (pg - 1) * lim + 1 : 0;
    const endIdx = (pg - 1) * lim + items.length;
    return J({
      items,
      total,
      page: pg,
      limit: lim,
      total_pages: totalPages,
      start_index: startIdx,
      end_index: endIdx,
      more: endIdx < total,
    });
  }

  if (m === 'GET' && (mm = /^\/api\/posts\/([a-z0-9-]+)$/.exec(p))) {
    const pv = await isAdminPreview(req, env, u);
    const now = nowVN();
    const r = await db
      .prepare(
        `SELECT p.*,COALESCE(NULLIF(p.published_at,''),p.created_at) published_at,c.name category FROM posts p LEFT JOIN post_categories c ON c.id=p.category_id WHERE p.slug=? AND COALESCE(TRIM(p.deleted_at),'')='' ${
          pv ? '' : "AND p.status='published' AND (COALESCE(p.published_at,'')='' OR REPLACE(p.published_at,'T',' ')<=?)"
        }`
      )
      .bind(...(pv ? [mm[1]] : [mm[1], now]))
      .first<Row>();
    return r ? J({ ...r, image: normImg(r.image, true) }) : bad('Không tìm thấy bài viết', 404);
  }

  if (m === 'POST' && p === '/api/track') {
    const b = (await req.json().catch(() => null)) as Row | null;
    if (!b || typeof b !== 'object') return J({ ok: true, skipped: true });
    const ALLOWED_EV = new Set([
      'pageview',
      'view_product',
      'search',
      'add_cart',
      'checkout_start',
      'order_done',
      'consult_submit',
      'perf',
    ]);
    const evType = s(b.event_type, 24);
    if (!ALLOWED_EV.has(evType)) return bad('Loại sự kiện không hợp lệ', 400);
    const sid = s(b.session_id, 64).replace(/[^a-zA-Z0-9_-]/g, '');
    const vid = s(b.visitor_id, 64).replace(/[^a-zA-Z0-9_-]/g, '');
    if (!sid || !vid) return J({ ok: true, skipped: true });

    const nowMs = Date.now();
    const rateRow = await db
      .prepare('SELECT COUNT(*) c FROM rate WHERE k=? AND t>?')
      .bind('trk:' + ip, nowMs - 60_000)
      .first<{ c: number }>();
    if ((rateRow?.c || 0) >= 120) return J({ ok: true, skipped: true });
    await db.prepare('INSERT INTO rate(k,t) VALUES(?,?)').bind('trk:' + ip, nowMs).run();

    const rawPath = s(b.path, 200) || '/';
    if (rawPath.includes('preview=1') || rawPath.startsWith('/admin')) return J({ ok: true, skipped: true });

    const ALLOW_GROUPS = new Set([
      'home',
      'products',
      'category',
      'product',
      'posts',
      'post',
      'cart',
      'consult',
      'lookup',
      'policy',
    ]);
    const routeGroup = ALLOW_GROUPS.has(String(b.route_group)) ? String(b.route_group) : 'home';
    const targetId = b.target_id !== undefined && b.target_id !== null && n(b.target_id) > 0 ? n(b.target_id) : null;
    const targetSlug = s(b.target_slug, 120);
    const targetLabel = s(b.target_label, 160);
    const searchResults =
      evType === 'search' && b.search_results !== undefined && b.search_results !== null
        ? Math.min(5000, Math.max(0, Math.floor(Number(b.search_results) || 0)))
        : null;
    const rawRefHost = s(b.referrer_host, 120).toLowerCase();
    const utmSource = s(b.utm_source, 60).toLowerCase();
    const hint = `${utmSource} ${rawRefHost}`.trim();
    let sourceChannel = 'Direct';
    if (hint) {
      if (hint.includes('zalo')) sourceChannel = 'Zalo';
      else if (hint.includes('facebook') || hint.includes('fb.') || hint.includes('fbclid') || hint.includes('messenger') || hint.includes('instagram')) {
        sourceChannel = 'Facebook';
      } else if (hint.includes('tiktok')) sourceChannel = 'TikTok';
      else if (hint.includes('google') || hint.includes('bing') || hint.includes('coccoc') || hint.includes('yahoo')) {
        sourceChannel = 'Google / Search';
      } else if (rawRefHost && rawRefHost === u.host.toLowerCase()) {
        sourceChannel = 'Direct';
      } else if (rawRefHost) {
        sourceChannel = 'Referral';
      }
    }
    const devRaw = s(b.device_type, 16);
    const deviceType = devRaw === 'mobile' || devRaw === 'tablet' ? devRaw : 'desktop';
    const loadMs =
      b.load_ms !== undefined && b.load_ms !== null && Number(b.load_ms) > 0
        ? Math.min(60000, Math.round(Number(b.load_ms)))
        : null;
    const ttfbMs =
      b.ttfb_ms !== undefined && b.ttfb_ms !== null && Number(b.ttfb_ms) > 0
        ? Math.min(30000, Math.round(Number(b.ttfb_ms)))
        : null;
    const vnCreated = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' ');

    if (Math.random() < 0.01) {
      const oldCutoff = new Date(Date.now() + 7 * 3600000 - 730 * 86400000).toISOString().slice(0, 10) + ' 00:00:00';
      await db.prepare('DELETE FROM analytics_events WHERE created_at<?').bind(oldCutoff).run().catch(() => {});
    }

    await db
      .prepare(
        'INSERT INTO analytics_events(session_id,visitor_id,event_type,path,route_group,target_id,target_slug,target_label,search_results,referrer_host,source_channel,device_type,load_ms,ttfb_ms,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
      )
      .bind(
        sid,
        vid,
        evType,
        rawPath,
        routeGroup,
        targetId,
        targetSlug,
        targetLabel,
        searchResults,
        rawRefHost,
        sourceChannel,
        deviceType,
        loadMs,
        ttfbMs,
        vnCreated
      )
      .run();
    return J({ ok: true }, 201);
  }

  // =========================================================================
  // 2. AI INTEGRATION API & OPENAPI 3.1
  // =========================================================================
  if (m === 'GET' && p === '/api/ai/openapi.json') {
    return J(buildOpenApiSpec(u.origin));
  }

  if (p === '/api/marketing/cron/run' && m === 'POST') {
    const secret = s(env.MARKETING_CRON_SECRET, 200);
    if (!secret) return bad('Chưa cấu hình MARKETING_CRON_SECRET trên server', 503);
    const bh = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') || '');
    const supplied = bh?.[1] || s(req.headers.get('x-cron-secret'), 200);
    if (!supplied || (await sha(supplied)) !== (await sha(secret))) {
      return bad('Không có quyền chạy Marketing Automation Cron', 403);
    }
    const b = (await req.json().catch(() => ({}))) as Row;
    const summary = await runMarketingCron(env, u.origin, {
      task: s(b.task || u.searchParams.get('task'), 30) || 'all',
      actor: 'cron:webhook',
    });
    return J(summary);
  }

  if (p.startsWith('/api/ai/v1/')) {
    if (p === '/api/ai/v1/me' && m === 'GET') {
      const ai = await authAi(req, env, null, ip, p);
      return J({
        id: ai.token.id,
        name: ai.token.name,
        prefix: ai.token.prefix,
        scopes: ai.scopes,
        expires_at: ai.token.expires_at,
        rate_limit_per_min: ai.token.rate_limit_per_min,
      });
    }
    const ai = await authAi(req, env, null, ip, p);
    const ctx: AuthCtx = { kind: 'ai', token: ai.token, scopes: ai.scopes, ip };
    const mktRes = await handleMarketingRoutes(ctx, req, env, u, p, '/api/ai/v1');
    if (mktRes) return mktRes;
    const res = await handleResourceRoutes(ctx, req, env, u, p, '/api/ai/v1');
    if (res) return res;
    return bad('Endpoint AI API không tồn tại', 404);
  }

  // =========================================================================
  // 3. ADMIN AUTH & BOOTSTRAP
  // =========================================================================
  if (m === 'GET' && p === '/api/admin/init-status') {
    const c = await db.prepare('SELECT COUNT(*) c FROM users').first<{ c: number }>();
    return J({ hasUsers: (c?.c || 0) > 0, setupTokenRequired: !!env.SETUP_TOKEN });
  }

  if (m === 'POST' && p === '/api/admin/setup') {
    const b = await body(req);
    const c = await db.prepare('SELECT COUNT(*) c FROM users').first<{ c: number }>();
    if ((c?.c || 0) > 0) return bad('Hệ thống đã được khởi tạo', 403);
    if (env.SETUP_TOKEN && b.token !== env.SETUP_TOKEN) return bad('Mã khởi tạo không đúng', 403);
    if (!/^\S+@\S+$/.test(s(b.email)) || !strongPw(s(b.password, 200))) {
      return bad('Email không hợp lệ hoặc mật khẩu chưa đạt yêu cầu (10 ký tự, chữ hoa, chữ thường, số, ký tự đặc biệt)');
    }
    const salt = rnd(16);
    await db
      .prepare('INSERT INTO users(email,name,pw_hash,salt,role) VALUES(?,?,?,?,?)')
      .bind(s(b.email).toLowerCase(), s(b.name, 100) || 'Super Admin', await pbkdf2(s(b.password, 200), salt), salt, 'super_admin')
      .run();
    return J({ ok: true }, 201);
  }

  if (m === 'POST' && p === '/api/admin/login') {
    await limit(env, 'login:' + ip, 8, 15);
    const b = await body(req);
    const email = s(b.email).toLowerCase();
    const us = await db.prepare('SELECT * FROM users WHERE email=?').bind(email).first<Row>();
    if (!us || (await pbkdf2(s(b.password, 200), us.salt)) !== us.pw_hash) {
      await logApi(env, 'user', email || 'unknown', m, p, 'auth.login_failed', 401, ip, 'Invalid credentials');
      return bad('Email hoặc mật khẩu không đúng', 401);
    }
    if (us.locked) {
      await logApi(env, 'user', us.email, m, p, 'auth.login_locked', 403, ip, 'Account locked');
      return bad('Tài khoản đã bị khóa, vui lòng liên hệ Super Admin', 403);
    }
    const t = rnd(32);
    const now = Date.now();
    await db.batch([
      db.prepare('DELETE FROM sessions WHERE expires<?').bind(now),
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await sha(t), us.id, now + IDLE_MS),
      db.prepare('UPDATE users SET last_login_at=? WHERE id=?').bind(nowVN(), us.id),
    ]);
    await log(env, us, 'auth.login', ip);
    await logApi(env, 'user', us.email, m, p, 'auth.login', 200, ip, 'Login success');
    const isHttps = req.headers.get('x-forwarded-proto') === 'https' || u.protocol === 'https:';
    const cAttr = isHttps ? 'HttpOnly; Secure; SameSite=None; Partitioned; Path=/' : 'HttpOnly; SameSite=Lax; Path=/';
    return J(
      {
        id: us.id,
        email: us.email,
        name: us.name || '',
        role: us.role,
        permissions: resolveUserPerms(us.role, us.permissions),
        token: t,
      },
      200,
      { 'set-cookie': `s=${t}; ${cAttr}` }
    );
  }

  if (m === 'POST' && p === '/api/admin/logout') {
    const c = /(?:^|; )s=([^;]+)/.exec(req.headers.get('cookie') || '');
    const bh = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') || '');
    const tok = bh?.[1] || c?.[1];
    if (tok) await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha(tok)).run();
    const isHttps = req.headers.get('x-forwarded-proto') === 'https' || u.protocol === 'https:';
    const cAttr = isHttps ? 'HttpOnly; Secure; SameSite=None; Partitioned; Path=/' : 'HttpOnly; SameSite=Lax; Path=/';
    return J({ ok: true }, 200, { 'set-cookie': `s=; ${cAttr}; Max-Age=0` });
  }

  if (p === '/api/admin/me' && m === 'GET') {
    const us = await auth(req, env);
    return J({ id: us.id, email: us.email, name: us.name, role: us.role, permissions: us.permissions, last_login_at: us.last_login_at });
  }

  if (p === '/api/admin/stats' && m === 'GET') {
    const u2 = await auth(req, env);
    const [prodStats, ordStats, consultRow] = await Promise.all([
      db
        .prepare(
          "SELECT COUNT(*) products, COALESCE(SUM(CASE WHEN visible=1 THEN 1 ELSE 0 END),0) visible, COALESCE(SUM(CASE WHEN price_mode='contact' THEN 1 ELSE 0 END),0) contact, COALESCE(SUM(CASE WHEN price_mode='fixed' THEN 1 ELSE 0 END),0) fixed FROM products WHERE COALESCE(deleted_at,'')=''"
        )
        .first<Row>(),
      db
        .prepare(
          "SELECT COALESCE(SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END),0) ord_pending, COALESCE(SUM(CASE WHEN status='confirmed' THEN 1 ELSE 0 END),0) ord_confirmed, COALESCE(SUM(CASE WHEN status='preparing' THEN 1 ELSE 0 END),0) ord_preparing, COALESCE(SUM(CASE WHEN status='shipping' THEN 1 ELSE 0 END),0) ord_shipping, COALESCE(SUM(CASE WHEN status='done' THEN 1 ELSE 0 END),0) ord_done, COALESCE(SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END),0) ord_cancelled, COALESCE(SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END),0) orders_new, COALESCE(SUM(CASE WHEN status IN('confirmed','preparing','shipping') THEN 1 ELSE 0 END),0) orders_processing, COALESCE(SUM(CASE WHEN status='done' THEN 1 ELSE 0 END),0) orders_done, COALESCE(SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END),0) orders_cancelled, COALESCE(SUM(CASE WHEN status='done' THEN total ELSE 0 END),0) revenue FROM orders"
        )
        .first<Row>(),
      db
        .prepare(
          "SELECT COALESCE(SUM(CASE WHEN status='new' THEN 1 ELSE 0 END),0) con_new, COALESCE(SUM(CASE WHEN status='contacting' THEN 1 ELSE 0 END),0) con_contacting, COALESCE(SUM(CASE WHEN status='advised' THEN 1 ELSE 0 END),0) con_advised, COALESCE(SUM(CASE WHEN status='converted' THEN 1 ELSE 0 END),0) con_converted, COALESCE(SUM(CASE WHEN status='closed' THEN 1 ELSE 0 END),0) con_closed FROM consultations"
        )
        .first<Row>(),
    ]);
    return J({
      products: Number(prodStats?.products || 0),
      visible: Number(prodStats?.visible || 0),
      contact: Number(prodStats?.contact || 0),
      fixed: Number(prodStats?.fixed || 0),
      ord_pending: Number(ordStats?.ord_pending || 0),
      ord_confirmed: Number(ordStats?.ord_confirmed || 0),
      ord_preparing: Number(ordStats?.ord_preparing || 0),
      ord_shipping: Number(ordStats?.ord_shipping || 0),
      ord_done: Number(ordStats?.ord_done || 0),
      ord_cancelled: Number(ordStats?.ord_cancelled || 0),
      orders_new: Number(ordStats?.orders_new || 0),
      orders_processing: Number(ordStats?.orders_processing || 0),
      orders_done: Number(ordStats?.orders_done || 0),
      orders_cancelled: Number(ordStats?.orders_cancelled || 0),
      con_new: Number(consultRow?.con_new || 0),
      con_contacting: Number(consultRow?.con_contacting || 0),
      con_advised: Number(consultRow?.con_advised || 0),
      con_converted: Number(consultRow?.con_converted || 0),
      con_closed: Number(consultRow?.con_closed || 0),
      consult_new: Number(consultRow?.con_new || 0),
      revenue: Number(ordStats?.revenue || 0),
      role: u2.role,
    });
  }

  if (p === '/api/admin/analytics' && m === 'GET') {
    await auth(req, env);
    const parseIsoDay = (raw: string): { y: number; m: number; d: number; ms: number; iso: string } | null => {
      const mIso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
      if (!mIso) return null;
      const y = Number(mIso[1]), mo = Number(mIso[2]), d = Number(mIso[3]);
      if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
      const ms = Date.UTC(y, mo - 1, d);
      const dt = new Date(ms);
      if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
      return { y, m: mo, d, ms, iso: `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
    };
    const addDaysIso = (iso: string, delta: number): string => {
      const parsed = parseIsoDay(iso);
      if (!parsed) return iso;
      return new Date(parsed.ms + delta * 86400000).toISOString().slice(0, 10);
    };
    const fmtVnShort = (iso: string): string => {
      const parts = iso.split('-');
      return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
    };

    const vnNowMs = Date.now() + 7 * 3600000;
    const todayDate = new Date(vnNowMs).toISOString().slice(0, 10);
    const curYear = Number(todayDate.slice(0, 4));
    const rawMode = s(u.searchParams.get('mode'), 16).toLowerCase();
    const rawFrom = s(u.searchParams.get('from'), 20);
    const rawTo = s(u.searchParams.get('to'), 20);
    const rawYearParam = s(u.searchParams.get('year'), 10);
    const rawDays = n(u.searchParams.get('days'));

    const mode: 'days' | 'year' | 'custom' =
      rawMode === 'custom' || (!rawMode && (rawFrom !== '' || rawTo !== ''))
        ? 'custom'
        : rawMode === 'year' || (!rawMode && rawYearParam !== '')
          ? 'year'
          : 'days';

    let days = 30;
    let selectedYear: number | null = null;
    let sinceDate = '';
    let untilDate = '';
    let prevSinceDate = '';
    let prevUntilDate = '';
    let spanDays = 30;
    let periodLabel = '30 ngày';

    if (mode === 'custom') {
      const fromParsed = parseIsoDay(rawFrom);
      const toParsed = parseIsoDay(rawTo);
      if (!fromParsed || !toParsed) {
        return bad('Vui lòng chọn ngày bắt đầu và ngày kết thúc hợp lệ.', 400);
      }
      if (fromParsed.ms > toParsed.ms) {
        return bad('Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.', 400);
      }
      spanDays = Math.round((toParsed.ms - fromParsed.ms) / 86400000) + 1;
      if (spanDays > 731) {
        return bad('Khoảng ngày tùy chọn tối đa 731 ngày (2 năm).', 400);
      }
      sinceDate = fromParsed.iso;
      untilDate = toParsed.iso;
      prevUntilDate = addDaysIso(sinceDate, -1);
      prevSinceDate = addDaysIso(sinceDate, -spanDays);
      periodLabel = sinceDate === untilDate ? fmtVnShort(sinceDate) : `${fmtVnShort(sinceDate)} – ${fmtVnShort(untilDate)}`;
    } else if (mode === 'year') {
      const yr = rawYearParam ? Math.trunc(Number(rawYearParam)) : curYear;
      if (!Number.isFinite(yr) || yr < 2020 || yr > curYear) {
        return bad(`Năm phân tích phải nằm trong khoảng 2020 đến ${curYear}.`, 400);
      }
      selectedYear = yr;
      sinceDate = `${yr}-01-01`;
      untilDate = yr === curYear ? todayDate : `${yr}-12-31`;
      const pSince = parseIsoDay(sinceDate)!;
      const pUntil = parseIsoDay(untilDate)!;
      spanDays = Math.round((pUntil.ms - pSince.ms) / 86400000) + 1;
      prevSinceDate = `${yr - 1}-01-01`;
      prevUntilDate = addDaysIso(prevSinceDate, spanDays - 1);
      periodLabel = `năm ${yr}`;
    } else {
      days = rawDays === 7 || rawDays === 90 ? rawDays : 30;
      sinceDate = addDaysIso(todayDate, -(days - 1));
      untilDate = todayDate;
      spanDays = days;
      prevSinceDate = addDaysIso(sinceDate, -days);
      prevUntilDate = addDaysIso(sinceDate, -1);
      periodLabel = `${days} ngày`;
    }

    const endNextDate = addDaysIso(untilDate, 1);
    const tomorrowDate = addDaysIso(todayDate, 1);
    const sinceStamp = `${sinceDate} 00:00:00`;
    const endNextStamp = `${endNextDate} 00:00:00`;
    const prevSinceStamp = `${prevSinceDate} 00:00:00`;
    const prevEndNextStamp = `${addDaysIso(prevUntilDate, 1)} 00:00:00`;
    const todayStamp = `${todayDate} 00:00:00`;
    const tomorrowStamp = `${tomorrowDate} 00:00:00`;

    const granularity: 'day' | 'month' = mode === 'year' || spanDays > 95 ? 'month' : 'day';
    const bucketLen = granularity === 'month' ? 7 : 10;

    const [
      curTraffic,
      prevTraffic,
      todayTraffic,
      sessCounts,
      funnelRows,
      orderPeriod,
      perfRows,
      apiHealth,
      seriesEvents,
      seriesOrders,
      topPages,
      topProducts,
      topCategories,
      topSearches,
      sources,
      devices,
      seoHealth,
      minYearRow,
    ] = await Promise.all([
      db
        .prepare(
          "SELECT COUNT(*) pageviews, COUNT(DISTINCT visitor_id) visitors, COUNT(DISTINCT session_id) sessions FROM analytics_events WHERE event_type='pageview' AND created_at>=? AND created_at<?"
        )
        .bind(sinceStamp, endNextStamp)
        .first<Row>(),
      db
        .prepare(
          "SELECT COUNT(*) pageviews, COUNT(DISTINCT visitor_id) visitors, COUNT(DISTINCT session_id) sessions FROM analytics_events WHERE event_type='pageview' AND created_at>=? AND created_at<?"
        )
        .bind(prevSinceStamp, prevEndNextStamp)
        .first<Row>(),
      db
        .prepare(
          "SELECT COUNT(*) pageviews, COUNT(DISTINCT visitor_id) visitors FROM analytics_events WHERE event_type='pageview' AND created_at>=? AND created_at<?"
        )
        .bind(todayStamp, tomorrowStamp)
        .first<Row>(),
      db
        .prepare(
          "SELECT COUNT(*) total_sessions, COALESCE(SUM(CASE WHEN pv=1 THEN 1 ELSE 0 END),0) single_sessions FROM (SELECT session_id, COUNT(*) pv FROM analytics_events WHERE event_type='pageview' AND created_at>=? AND created_at<? GROUP BY session_id)"
        )
        .bind(sinceStamp, endNextStamp)
        .first<Row>(),
      db
        .prepare('SELECT event_type, COUNT(*) c FROM analytics_events WHERE created_at>=? AND created_at<? GROUP BY event_type')
        .bind(sinceStamp, endNextStamp)
        .all<Row>(),
      db
        .prepare(
          "SELECT COUNT(*) total_orders, COALESCE(SUM(CASE WHEN status='done' THEN 1 ELSE 0 END),0) done_orders, COALESCE(SUM(CASE WHEN status!='cancelled' THEN total ELSE 0 END),0) gross_revenue, COALESCE(SUM(CASE WHEN status='done' THEN total ELSE 0 END),0) done_revenue, (SELECT COUNT(*) FROM consultations WHERE created_at>=? AND created_at<?) consults FROM orders WHERE created_at>=? AND created_at<?"
        )
        .bind(sinceDate, endNextDate, sinceDate, endNextDate)
        .first<Row>(),
      db
        .prepare(
          'SELECT load_ms, ttfb_ms FROM analytics_events WHERE created_at>=? AND created_at<? AND (load_ms IS NOT NULL OR ttfb_ms IS NOT NULL) ORDER BY id DESC LIMIT 1000'
        )
        .bind(sinceStamp, endNextStamp)
        .all<Row>(),
      db
        .prepare(
          'SELECT COUNT(*) total, COALESCE(SUM(CASE WHEN status_code>=200 AND status_code<400 THEN 1 ELSE 0 END),0) ok_2xx, COALESCE(SUM(CASE WHEN status_code>=400 AND status_code<500 THEN 1 ELSE 0 END),0) err_4xx, COALESCE(SUM(CASE WHEN status_code>=500 THEN 1 ELSE 0 END),0) err_5xx FROM api_logs WHERE created_at>=? AND created_at<?'
        )
        .bind(sinceDate, endNextDate)
        .first<Row>(),
      db
        .prepare(
          `SELECT substr(created_at,1,${bucketLen}) d, COUNT(*) pageviews, COUNT(DISTINCT visitor_id) visitors FROM analytics_events WHERE event_type='pageview' AND created_at>=? AND created_at<? GROUP BY substr(created_at,1,${bucketLen}) ORDER BY d`
        )
        .bind(sinceStamp, endNextStamp)
        .all<Row>(),
      db
        .prepare(
          `SELECT substr(created_at,1,${bucketLen}) d, COUNT(*) orders, COALESCE(SUM(CASE WHEN status!='cancelled' THEN total ELSE 0 END),0) revenue FROM orders WHERE created_at>=? AND created_at<? GROUP BY substr(created_at,1,${bucketLen}) ORDER BY d`
        )
        .bind(sinceDate, endNextDate)
        .all<Row>(),
      db
        .prepare(
          "SELECT path, route_group, COUNT(*) views, COUNT(DISTINCT visitor_id) visitors FROM analytics_events WHERE event_type='pageview' AND created_at>=? AND created_at<? GROUP BY path, route_group ORDER BY views DESC LIMIT 8"
        )
        .bind(sinceStamp, endNextStamp)
        .all<Row>(),
      db
        .prepare(
          `SELECT ae.target_id id,
                  COALESCE(NULLIF(p.name,''), ae.target_label, ae.target_slug) name,
                  COALESCE(NULLIF(p.code,''), '') code,
                  COALESCE(NULLIF(p.slug,''), ae.target_slug) slug,
                  COUNT(*) views,
                  COUNT(DISTINCT ae.visitor_id) visitors,
                  COALESCE((SELECT SUM(oi.qty) FROM order_items oi JOIN orders o ON o.code=oi.order_code WHERE oi.product_id=ae.target_id AND o.status!='cancelled' AND o.created_at>=? AND o.created_at<?),0) sold
           FROM analytics_events ae
           LEFT JOIN products p ON p.id=ae.target_id
           WHERE ae.event_type='view_product' AND ae.created_at>=? AND ae.created_at<?
           GROUP BY ae.target_id, ae.target_slug
           ORDER BY views DESC LIMIT 8`
        )
        .bind(sinceDate, endNextDate, sinceStamp, endNextStamp)
        .all<Row>(),
      db
        .prepare(
          `SELECT c.id, c.name, c.slug, COUNT(*) views
           FROM analytics_events ae
           JOIN categories c ON (c.id=ae.target_id OR c.slug=ae.target_slug)
           WHERE ae.event_type='pageview' AND ae.route_group='category' AND ae.created_at>=? AND ae.created_at<?
           GROUP BY c.id, c.name, c.slug
           ORDER BY views DESC LIMIT 8`
        )
        .bind(sinceStamp, endNextStamp)
        .all<Row>(),
      db
        .prepare(
          `SELECT LOWER(TRIM(target_label)) keyword,
                  MAX(target_label) display_keyword,
                  COUNT(*) searches,
                  ROUND(AVG(COALESCE(search_results,0)),1) avg_results,
                  COALESCE(SUM(CASE WHEN COALESCE(search_results,0)=0 THEN 1 ELSE 0 END),0) zero_hits
           FROM analytics_events
           WHERE event_type='search' AND TRIM(target_label)!='' AND created_at>=? AND created_at<?
           GROUP BY LOWER(TRIM(target_label))
           ORDER BY searches DESC LIMIT 10`
        )
        .bind(sinceStamp, endNextStamp)
        .all<Row>(),
      db
        .prepare(
          "SELECT source_channel label, COUNT(DISTINCT session_id) sessions, COUNT(*) views FROM analytics_events WHERE event_type='pageview' AND created_at>=? AND created_at<? GROUP BY source_channel ORDER BY sessions DESC"
        )
        .bind(sinceStamp, endNextStamp)
        .all<Row>(),
      db
        .prepare(
          "SELECT device_type label, COUNT(DISTINCT session_id) sessions, COUNT(*) views FROM analytics_events WHERE event_type='pageview' AND created_at>=? AND created_at<? GROUP BY device_type ORDER BY sessions DESC"
        )
        .bind(sinceStamp, endNextStamp)
        .all<Row>(),
      db
        .prepare(
          `SELECT
             (SELECT COUNT(*) FROM products WHERE visible=1 AND COALESCE(deleted_at,'')='') prod_visible,
             (SELECT COUNT(*) FROM products WHERE visible=1 AND COALESCE(deleted_at,'')='' AND COALESCE(seo_title,'')!='' AND COALESCE(seo_desc,'')!='') prod_seo_ok,
             (SELECT COUNT(*) FROM products WHERE visible=1 AND COALESCE(deleted_at,'')='' AND COALESCE(image,'')='') prod_no_img,
             (SELECT COUNT(*) FROM categories WHERE visible=1) cat_visible,
             (SELECT COUNT(*) FROM categories WHERE visible=1 AND COALESCE(seo_content,'')!='') cat_seo_ok,
             (SELECT COUNT(*) FROM posts WHERE status='published' AND COALESCE(deleted_at,'')='') post_pub,
             (SELECT COUNT(*) FROM posts WHERE status='draft' AND COALESCE(deleted_at,'')='') post_draft`
        )
        .first<Row>(),
      db
        .prepare(
          `SELECT MIN(y) min_y FROM (
             SELECT CAST(substr(created_at,1,4) AS INTEGER) y FROM orders WHERE length(created_at)>=4
             UNION ALL
             SELECT CAST(substr(created_at,1,4) AS INTEGER) y FROM analytics_events WHERE length(created_at)>=4
           ) WHERE y>=2020 AND y<=?`
        )
        .bind(curYear)
        .first<Row>(),
    ]);

    const pvCount = Number(curTraffic?.pageviews || 0);
    const visCount = Number(curTraffic?.visitors || 0);
    const sessCount = Number(curTraffic?.sessions || 0);
    const prevPv = Number(prevTraffic?.pageviews || 0);
    const prevVis = Number(prevTraffic?.visitors || 0);

    const totalSessForBounce = Number(sessCounts?.total_sessions || 0);
    const singleSess = Number(sessCounts?.single_sessions || 0);
    const bounceRate = totalSessForBounce > 0 ? Math.round((singleSess * 1000) / totalSessForBounce) / 10 : 0;
    const avgPagesPerSession = sessCount > 0 ? Math.round((pvCount * 10) / sessCount) / 10 : 0;

    const evMap = Object.fromEntries(funnelRows.results.map((r) => [String(r.event_type), Number(r.c || 0)]));
    const realOrders = Number(orderPeriod?.total_orders || 0);
    const realConsults = Number(orderPeriod?.consults || 0);
    const doneOrders = Number(orderPeriod?.done_orders || 0);
    const grossRevenue = Number(orderPeriod?.gross_revenue || 0);
    const doneRevenue = Number(orderPeriod?.done_revenue || 0);
    const aov = realOrders > 0 ? Math.round(grossRevenue / realOrders) : 0;
    const orderConvRate = sessCount > 0 ? Math.round((realOrders * 1000) / sessCount) / 10 : 0;
    const leadConvRate = sessCount > 0 ? Math.round(((realOrders + realConsults) * 1000) / sessCount) / 10 : 0;

    const loads = perfRows.results.map((r) => Number(r.load_ms || 0)).filter((x) => x > 0).sort((a, b) => a - b);
    const ttfbs = perfRows.results.map((r) => Number(r.ttfb_ms || 0)).filter((x) => x > 0).sort((a, b) => a - b);
    const avgLoad = loads.length ? Math.round(loads.reduce((a, b) => a + b, 0) / loads.length) : 0;
    const p95Load = loads.length ? loads[Math.min(loads.length - 1, Math.floor(loads.length * 0.95))] : 0;
    const avgTtfb = ttfbs.length ? Math.round(ttfbs.reduce((a, b) => a + b, 0) / ttfbs.length) : 0;

    const evBucketMap = new Map(seriesEvents.results.map((r) => [String(r.d), r]));
    const ordBucketMap = new Map(seriesOrders.results.map((r) => [String(r.d), r]));
    const series: Row[] = [];
    if (granularity === 'month') {
      let curY = Number(sinceDate.slice(0, 4));
      let curM = Number(sinceDate.slice(5, 7));
      const endY = Number(untilDate.slice(0, 4));
      const endM = Number(untilDate.slice(5, 7));
      while (curY < endY || (curY === endY && curM <= endM)) {
        const msKey = `${String(curY).padStart(4, '0')}-${String(curM).padStart(2, '0')}`;
        const evM = evBucketMap.get(msKey);
        const orM = ordBucketMap.get(msKey);
        series.push({
          date: msKey,
          pageviews: Number(evM?.pageviews || 0),
          visitors: Number(evM?.visitors || 0),
          orders: Number(orM?.orders || 0),
          revenue: Number(orM?.revenue || 0),
        });
        curM += 1;
        if (curM > 12) {
          curM = 1;
          curY += 1;
        }
      }
    } else {
      for (let i = 0; i < spanDays; i++) {
        const ds = addDaysIso(sinceDate, i);
        const evD = evBucketMap.get(ds);
        const orD = ordBucketMap.get(ds);
        series.push({
          date: ds,
          pageviews: Number(evD?.pageviews || 0),
          visitors: Number(evD?.visitors || 0),
          orders: Number(orD?.orders || 0),
          revenue: Number(orD?.revenue || 0),
        });
      }
    }

    const earliestYear = Math.min(curYear - 1, Math.max(2020, Number(minYearRow?.min_y || curYear)));
    const availableYears: number[] = [];
    for (let y = curYear; y >= earliestYear; y--) availableYears.push(y);

    const totalDevSess = devices.results.reduce((a, r) => a + Number(r.sessions || 0), 0);
    const mobileSess = Number(devices.results.find((r) => r.label === 'mobile')?.sessions || 0);
    const mobileShare = totalDevSess > 0 ? Math.round((mobileSess * 100) / totalDevSess) : 0;

    const insights: { level: 'good' | 'warn' | 'tip'; title: string; detail: string }[] = [];
    if (pvCount === 0) {
      insights.push({
        level: 'tip',
        title: 'Dữ liệu truy cập đang bắt đầu thu thập',
        detail: 'Hệ thống vừa kích hoạt bộ đo lường lượt xem, tìm kiếm và tốc độ tải thực tế từ trang khách hàng. Số liệu sẽ tự động cập nhật theo thời gian thực khi có khách ghé thăm.',
      });
    } else {
      if (prevPv > 0) {
        const pct = Math.round(((pvCount - prevPv) / prevPv) * 100);
        insights.push({
          level: pct >= 0 ? 'good' : 'warn',
          title: pct >= 0 ? `Lưu lượng tăng ${pct}% so với kỳ trước` : `Lưu lượng giảm ${Math.abs(pct)}% so với kỳ trước`,
          detail: `Kỳ này ghi nhận ${pvCount.toLocaleString('vi-VN')} lượt xem (${visCount.toLocaleString('vi-VN')} khách), kỳ trước ${prevPv.toLocaleString('vi-VN')} lượt xem.`,
        });
      }
      if (bounceRate > 65 && totalSessForBounce >= 5) {
        insights.push({
          level: 'warn',
          title: `Tỷ lệ thoát hiện ở mức ${bounceRate}%`,
          detail: 'Khách thường xem 1 trang rồi rời đi. Nên gắn nút kêu gọi hành động (CTA) rõ hơn trên banner đầu trang và liên kết sản phẩm liên quan trong bài viết.',
        });
      }
      if (avgLoad > 2500) {
        insights.push({
          level: 'warn',
          title: `Tốc độ tải trang TB ${avgLoad}ms cần tối ưu`,
          detail: 'Khuyến nghị nén ảnh banner/sản phẩm dưới 250KB hoặc sử dụng CDN ImageKit với kích thước vừa khung hiển thị.',
        });
      } else if (avgLoad > 0) {
        insights.push({
          level: 'good',
          title: `Tốc độ tải trang tốt (${avgLoad}ms TB · TTFB ${avgTtfb}ms)`,
          detail: 'Trải nghiệm phản hồi nhanh giúp giữ chân khách truy cập và hỗ trợ xếp hạng SEO tự nhiên.',
        });
      }
      if (mobileShare >= 60) {
        insights.push({
          level: 'tip',
          title: `${mobileShare}% phiên truy cập đến từ Điện thoại`,
          detail: 'Đa số khách đặt hoa trên di động — nên ưu tiên ảnh dọc/5:4 rõ nét, tiêu đề ngắn gọn và nút Zalo/Gọi nhanh nổi bật.',
        });
      }
    }

    const zeroKw = topSearches.results.filter((x) => Number(x.zero_hits || 0) > 0);
    if (zeroKw.length) {
      insights.push({
        level: 'warn',
        title: `Có ${zeroKw.length} từ khóa tìm kiếm chưa ra sản phẩm`,
        detail: `Khách đang tìm "${zeroKw.slice(0, 3).map((x) => x.display_keyword).join('", "')}" nhưng chưa có kết quả khớp — cân nhắc bổ sung sản phẩm hoặc cập nhật từ khóa tên/slug.`,
      });
    }
    const missedSeoProds = Math.max(0, Number(seoHealth?.prod_visible || 0) - Number(seoHealth?.prod_seo_ok || 0));
    const missedSeoCats = Math.max(0, Number(seoHealth?.cat_visible || 0) - Number(seoHealth?.cat_seo_ok || 0));
    if (missedSeoProds > 0 || missedSeoCats > 0) {
      insights.push({
        level: 'tip',
        title: 'Cơ hội tăng truy cập tự nhiên (SEO)',
        detail: `Còn ${missedSeoProds} sản phẩm đang bán chưa điền đủ SEO Title/Description và ${missedSeoCats} danh mục chưa có bài viết SEO đầu trang.`,
      });
    }
    const err5 = Number(apiHealth?.err_5xx || 0);
    if (err5 > 0) {
      insights.push({
        level: 'warn',
        title: `Phát hiện ${err5} phản hồi lỗi hệ thống (5xx) trong ${periodLabel}`,
        detail: 'Kiểm tra mục Nhật ký hoạt động để rà soát và xử lý dứt điểm lỗi máy chủ/tích hợp.',
      });
    }

    return J({
      days: spanDays,
      range: {
        mode,
        days: mode === 'days' ? days : null,
        year: selectedYear,
        since: sinceDate,
        until: untilDate,
        today: todayDate,
        span_days: spanDays,
        granularity,
        label: periodLabel,
        available_years: availableYears,
      },
      traffic: {
        pageviews: pvCount,
        visitors: visCount,
        sessions: sessCount,
        prev_pageviews: prevPv,
        prev_visitors: prevVis,
        today_pageviews: Number(todayTraffic?.pageviews || 0),
        today_visitors: Number(todayTraffic?.visitors || 0),
        bounce_rate: bounceRate,
        avg_pages_per_session: avgPagesPerSession,
      },
      business: {
        orders: realOrders,
        done_orders: doneOrders,
        consultations: realConsults,
        gross_revenue: grossRevenue,
        done_revenue: doneRevenue,
        aov,
        order_conv_rate: orderConvRate,
        lead_conv_rate: leadConvRate,
      },
      funnel: {
        pageviews: pvCount,
        product_views: Number(evMap.view_product || 0),
        add_carts: Number(evMap.add_cart || 0),
        orders: realOrders,
        consults: realConsults,
      },
      performance: {
        avg_load_ms: avgLoad,
        p95_load_ms: p95Load,
        avg_ttfb_ms: avgTtfb,
        samples: loads.length,
        api_total: Number(apiHealth?.total || 0),
        api_ok: Number(apiHealth?.ok_2xx || 0),
        api_4xx: Number(apiHealth?.err_4xx || 0),
        api_5xx: err5,
      },
      series,
      top_pages: topPages.results,
      top_products: topProducts.results,
      top_categories: topCategories.results,
      top_searches: topSearches.results,
      sources: sources.results,
      devices: devices.results,
      seo_health: {
        prod_visible: Number(seoHealth?.prod_visible || 0),
        prod_seo_ok: Number(seoHealth?.prod_seo_ok || 0),
        prod_no_img: Number(seoHealth?.prod_no_img || 0),
        cat_visible: Number(seoHealth?.cat_visible || 0),
        cat_seo_ok: Number(seoHealth?.cat_seo_ok || 0),
        post_pub: Number(seoHealth?.post_pub || 0),
        post_draft: Number(seoHealth?.post_draft || 0),
      },
      insights,
    });
  }

  if (p === '/api/admin/imagekit-auth') {
    await auth(req, env, 'media.upload');
    if (!env.IMAGEKIT_PRIVATE_KEY) return bad('Chưa cấu hình ImageKit', 503);
    const token = rnd(16);
    const expire = Math.floor(Date.now() / 1000) + 600;
    const k = await crypto.subtle.importKey('raw', enc.encode(env.IMAGEKIT_PRIVATE_KEY), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    return J({
      token,
      expire,
      signature: hex(await crypto.subtle.sign('HMAC', k, enc.encode(token + expire))),
      publicKey: env.IMAGEKIT_PUBLIC_KEY,
      urlEndpoint: env.IMAGEKIT_URL_ENDPOINT,
    });
  }

  // =========================================================================
  // 4. SHARED ADMIN & AI RESOURCES (Products, Media, Categories, Posts)
  // =========================================================================
  if (p.startsWith('/api/admin/')) {
    const uAuth = await auth(req, env);
    const ctx: AuthCtx = { kind: 'user', user: uAuth, perms: uAuth.permissions, ip };
    const mktRes = await handleMarketingRoutes(ctx, req, env, u, p, '/api/admin');
    if (mktRes) return mktRes;
    const handled = await handleResourceRoutes(ctx, req, env, u, p, '/api/admin');
    if (handled) return handled;
  }

  // =========================================================================
  // 5. BULK PRODUCT IMPORT, ORDERS, CONSULTATIONS, CUSTOMERS, PROMOTIONS
  // =========================================================================
  if (p === '/api/admin/products/bulk' && m === 'POST') {
    const us = await auth(req, env, 'products.create');
    const b = await body(req);
    const rows = Array.isArray(b.rows) ? b.rows.slice(0, 500) : [];
    await purgeExpiredTrashedProducts(db).catch(() => 0);
    const [catsRes, existingProdsRes] = await Promise.all([
      db.prepare('SELECT id,name,slug FROM categories').all<Row>(),
      db.prepare('SELECT code,slug FROM products').all<Row>(),
    ]);
    const cats = catsRes.results;
    const usedCodes = new Set(existingProdsRes.results.map((x) => String(x.code || '').trim().toUpperCase()).filter(Boolean));
    const usedSlugs = new Set(existingProdsRes.results.map((x) => String(x.slug || '').trim().toLowerCase()).filter(Boolean));
    let ok = 0;
    const createdItems: Array<{ code: string; name: string; category: string }> = [];
    const bulkMediaItems: MediaSeedItem[] = [];
    const errors: string[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      try {
        const rawCat = s(r.category, 120);
        const catNorm = norm(rawCat);
        const catKey = catNorm.replace(/[^a-z0-9]+/g, ' ').trim();
        const c =
          cats.find((x) => norm(String(x.name || '')) === catNorm || norm(String(x.slug || '')) === catNorm) ||
          (catKey
            ? cats.find(
                (x) =>
                  norm(String(x.name || '')).replace(/[^a-z0-9]+/g, ' ').trim() === catKey ||
                  norm(String(x.slug || '')).replace(/[^a-z0-9]+/g, ' ').trim() === catKey
              )
            : undefined);
        if (rawCat && !c) {
          throw bad(`Danh mục "${rawCat}" chưa khớp danh mục nào trên website`, 400);
        }
        const catPrefix = getCategoryCodePrefix(c ? c.name || c.slug : rawCat);
        const rawName = s(r.name, 200);
        let prodCode = s(r.code, 40).trim();
        if (!prodCode && rawName) {
          prodCode = nextCategoryProductCode(catPrefix, usedCodes);
        } else if (prodCode && usedCodes.has(prodCode.toUpperCase())) {
          throw bad(`Mã sản phẩm "${prodCode}" đã tồn tại`, 409);
        }

        const explicitSlug = s(r.slug, 120);
        let prodSlug = explicitSlug || slugify(rawName) || slugify(prodCode);
        if (!explicitSlug && prodSlug && usedSlugs.has(prodSlug)) {
          const codeSlug = slugify(prodCode);
          let candSlug = codeSlug ? `${prodSlug.slice(0, 88)}-${codeSlug}` : `${prodSlug.slice(0, 96)}-2`;
          let seq = 2;
          while (usedSlugs.has(candSlug)) {
            candSlug = `${prodSlug.slice(0, 92)}-${seq++}`;
          }
          prodSlug = candSlug;
        }

        const parsedPrice = parseMoney(r.price);
        const parsedSale = parseMoney(r.sale_price);
        const pmNorm = norm(s(r.price_mode));
        const pm = /lien he|contact/.test(pmNorm)
          ? 'contact'
          : /cu the|fixed/.test(pmNorm) || parsedPrice > 0
            ? 'fixed'
            : 'contact';

        const rawDesc = s(r.description, 10000);
        const rawShort = s(r.short_desc, 500);
        const finalDesc = rawDesc || rawShort;
        const finalShort = rawShort || (rawDesc.length > 220 ? `${rawDesc.slice(0, 217).replace(/\s+\S*$/, '')}...` : rawDesc);

        const o = cleanProduct({
          ...r,
          code: prodCode,
          name: rawName,
          price: parsedPrice,
          sale_price: parsedSale,
          short_desc: finalShort,
          description: finalDesc,
          category_id: c?.id,
          slug: prodSlug,
          price_mode: pm,
          visible: 1,
        });
        const res = await db.prepare(`INSERT INTO products(${PF.join(',')}) VALUES(${PF.map(() => '?').join(',')})`).bind(...PF.map((k) => o[k])).run();
        usedCodes.add(o.code.toUpperCase());
        usedSlugs.add(o.slug.toLowerCase());
        if (o.image && res.meta?.last_row_id) {
          await db.prepare('INSERT INTO product_images(product_id,url,sort,alt) VALUES(?,?,1,?)').bind(res.meta.last_row_id, o.image, o.name).run();
          bulkMediaItems.push({
            url: o.image,
            alt: o.name,
            category_id: o.category_id,
            usage_type: 'product',
            is_owner_photo: 1,
          });
        }
        createdItems.push({ code: o.code, name: o.name, category: String(c?.name || rawCat || '') });
        ok++;
      } catch (e) {
        errors.push(`Dòng ${i + 2}: ` + (e instanceof Response ? ((await e.json()) as Row).error : 'Mã hoặc slug đã tồn tại'));
      }
    }
    if (bulkMediaItems.length) {
      await ensureMediaRecords(db, bulkMediaItems, us.email).catch(() => 0);
    }
    await log(env, us, 'product.bulk', String(ok));
    return J({ created: ok, created_items: createdItems, errors: errors.slice(0, 30) });
  }

  if (p === '/api/admin/orders' && m === 'GET') {
    await auth(req, env, 'orders.read');
    const st = u.searchParams.get('status');
    const r = await db
      .prepare(
        `SELECT o.*,(SELECT GROUP_CONCAT(name||' x'||qty,', ') FROM order_items WHERE order_code=o.code) items FROM orders o ${st ? 'WHERE status=?' : ''} ORDER BY created_at DESC LIMIT 200`
      )
      .bind(...(st ? [st] : []))
      .all();
    return J(r.results);
  }
  if ((mm = /^\/api\/admin\/orders\/([A-Z0-9]+)$/.exec(p)) && (m === 'PUT' || m === 'PATCH')) {
    const us = await auth(req, env, 'orders.write');
    const cur = await db.prepare('SELECT * FROM orders WHERE code=?').bind(mm[1]).first<Row>();
    if (!cur) return bad('Không tìm thấy đơn hàng', 404);
    const b = await body(req);
    const nextStatus = b.status !== undefined ? s(b.status, 30) : String(cur.status || 'pending');
    if (!ORDER_STATUS.includes(nextStatus)) return bad('Trạng thái không hợp lệ');
    const nextNote = b.admin_note !== undefined ? s(b.admin_note, 1000) : String(cur.admin_note || '');
    let nextPayStatus = String(cur.payment_status || 'unpaid');
    let nextPaidAt = String(cur.paid_at || '');
    if (b.payment_status !== undefined) {
      const psVal = s(b.payment_status, 20);
      if (!['unpaid', 'pending', 'paid'].includes(psVal)) return bad('Trạng thái thanh toán không hợp lệ');
      nextPayStatus = psVal;
      nextPaidAt = psVal === 'paid' ? nextPaidAt || nowVN() : '';
    }
    const stmts: D1PreparedStatement[] = [
      db
        .prepare('UPDATE orders SET status=?,admin_note=?,payment_status=?,paid_at=? WHERE code=?')
        .bind(nextStatus, nextNote, nextPayStatus, nextPaidAt, mm[1]),
    ];
    if (b.status !== undefined && nextStatus !== cur.status) {
      stmts.push(db.prepare('INSERT INTO order_status_history(order_code,status,by_user) VALUES(?,?,?)').bind(mm[1], nextStatus, us.email));
    }
    await db.batch(stmts);
    if (nextPayStatus === 'paid' && cur.payment_status !== 'paid') {
      await log(env, us, 'order.payment_paid', mm[1]);
    } else {
      await log(env, us, 'order.status', mm[1] + ':' + nextStatus);
    }
    return J({ ok: true, status: nextStatus, payment_status: nextPayStatus, paid_at: nextPaidAt });
  }

  if (p === '/api/admin/consultations' && m === 'GET') {
    await auth(req, env, 'consultations.read');
    const qStr = s(u.searchParams.get('q'), 80);
    const st = s(u.searchParams.get('status'), 24);
    const fromD = s(u.searchParams.get('from'), 10);
    const toD = s(u.searchParams.get('to'), 10);
    const w: string[] = [];
    const args: unknown[] = [];
    if (qStr) {
      w.push('(name LIKE ? OR phone LIKE ? OR product LIKE ? OR occasion LIKE ? OR message LIKE ? OR admin_note LIKE ?)');
      const term = `%${qStr}%`;
      args.push(term, term, term, term, term, term);
    }
    if (st && ['new', 'contacting', 'advised', 'converted', 'closed'].includes(st)) {
      w.push('status=?');
      args.push(st);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(fromD)) {
      w.push('substr(created_at,1,10)>=?');
      args.push(fromD);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(toD)) {
      w.push('substr(created_at,1,10)<=?');
      args.push(toD);
    }
    const whereSql = w.length ? 'WHERE ' + w.join(' AND ') : '';
    return J((await db.prepare(`SELECT * FROM consultations ${whereSql} ORDER BY id DESC LIMIT 500`).bind(...args).all()).results);
  }
  if ((mm = /^\/api\/admin\/consultations\/(\d+)$/.exec(p)) && m === 'PUT') {
    const us = await auth(req, env, 'consultations.write');
    const b = await body(req);
    if (!['new', 'contacting', 'advised', 'converted', 'closed'].includes(b.status)) return bad('Trạng thái không hợp lệ');
    await db.prepare('UPDATE consultations SET status=?,admin_note=? WHERE id=?').bind(b.status, s(b.admin_note, 1000), +mm[1]).run();
    await log(env, us, 'consult.update', mm[1]);
    return J({ ok: true });
  }

  if (p === '/api/admin/customers' && m === 'GET') {
    await auth(req, env, 'customers.read');
    return J(
      (
        await db
          .prepare(
            "SELECT c.*,(SELECT COUNT(*) FROM orders WHERE buyer_phone=c.phone) orders,(SELECT COALESCE(SUM(total),0) FROM orders WHERE buyer_phone=c.phone AND status='done') spent FROM customers c ORDER BY id DESC LIMIT 300"
          )
          .all()
      ).results
    );
  }
  if ((mm = /^\/api\/admin\/customers\/(\d+)$/.exec(p)) && m === 'PUT') {
    const us = await auth(req, env, 'customers.write');
    const b = await body(req);
    await db.prepare('UPDATE customers SET note=? WHERE id=?').bind(s(b.note, 1000), +mm[1]).run();
    await log(env, us, 'customer.note', mm[1]);
    return J({ ok: true });
  }

  if (p === '/api/admin/promotions') {
    const us = await auth(req, env, m === 'GET' ? 'promotions.read' : 'promotions.write');
    if (m === 'GET') {
      await deactivateExpiredPromotions(db);
      return J((await db.prepare('SELECT * FROM promotions ORDER BY id DESC').all()).results);
    }
    if (m === 'POST') {
      const b = await body(req);
      const nm = s(b.name, 100);
      const dtype = b.discount_type === 'amount' || (!b.percent && n(b.discount_amount) > 0) ? 'amount' : 'percent';
      const pc = dtype === 'percent' ? n(b.percent) : 0;
      const amt = dtype === 'amount' ? n(b.discount_amount) : 0;
      if (!nm) return bad('Cần nhập tên chương trình khuyến mãi');
      if (dtype === 'percent' && (pc < 1 || pc > 90)) return bad('Cần nhập mức giảm từ 1 đến 90%');
      if (dtype === 'amount' && amt < 1000) return bad('Cần nhập số tiền giảm từ 1.000đ trở lên');
      const starts = s(b.starts, 25).replace('T', ' ').slice(0, 16);
      const ends = s(b.ends, 25).replace('T', ' ').slice(0, 16);
      if (starts && !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(starts)) return bad('Thời gian bắt đầu không hợp lệ');
      if (ends && !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(ends)) return bad('Thời gian kết thúc không hợp lệ');
      const sCmp = starts.length === 10 ? starts + ' 00:00' : starts;
      const eCmp = ends.length === 10 ? ends + ' 23:59' : ends;
      if (starts && ends && eCmp < sCmp) return bad('Thời gian kết thúc phải sau thời gian bắt đầu');
      const isExp = Boolean(eCmp && eCmp < nowVN());
      const active = isExp ? 0 : (b.active === undefined || b.active ? 1 : 0);
      await db
        .prepare('INSERT INTO promotions(name,discount_type,percent,discount_amount,category_id,starts,ends,active) VALUES(?,?,?,?,?,?,?,?)')
        .bind(nm, dtype, pc, amt, n(b.category_id) || null, starts, ends, active)
        .run();
      await log(env, us, 'promo.create', nm);
      return J({ ok: true }, 201);
    }
  }
  if ((mm = /^\/api\/admin\/promotions\/(\d+)$/.exec(p))) {
    const us = await auth(req, env, 'promotions.write');
    const id = +mm[1];
    if (m === 'PUT' || m === 'PATCH') {
      const cur = await db.prepare('SELECT * FROM promotions WHERE id=?').bind(id).first<Row>();
      if (!cur) return bad('Không tìm thấy khuyến mãi', 404);
      const b = await body(req);
      const nm = b.name !== undefined ? s(b.name, 100) : String(cur.name);
      const dtype =
        b.discount_type !== undefined
          ? b.discount_type === 'amount'
            ? 'amount'
            : 'percent'
          : String(cur.discount_type || 'percent') === 'amount'
            ? 'amount'
            : 'percent';
      const pc = dtype === 'percent' ? (b.percent !== undefined ? n(b.percent) : Number(cur.percent || 0)) : 0;
      const amt = dtype === 'amount' ? (b.discount_amount !== undefined ? n(b.discount_amount) : Number(cur.discount_amount || 0)) : 0;
      if (!nm) return bad('Cần nhập tên chương trình khuyến mãi');
      if (dtype === 'percent' && (pc < 1 || pc > 90)) return bad('Cần nhập mức giảm từ 1 đến 90%');
      if (dtype === 'amount' && amt < 1000) return bad('Cần nhập số tiền giảm từ 1.000đ trở lên');
      const starts = b.starts !== undefined ? s(b.starts, 25).replace('T', ' ').slice(0, 16) : String(cur.starts || '');
      const ends = b.ends !== undefined ? s(b.ends, 25).replace('T', ' ').slice(0, 16) : String(cur.ends || '');
      if (starts && !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(starts)) return bad('Thời gian bắt đầu không hợp lệ');
      if (ends && !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(ends)) return bad('Thời gian kết thúc không hợp lệ');
      const sCmp = starts.length === 10 ? starts + ' 00:00' : starts;
      const eCmp = ends.length === 10 ? ends + ' 23:59' : ends;
      if (starts && ends && eCmp < sCmp) return bad('Thời gian kết thúc phải sau thời gian bắt đầu');
      const cid = b.category_id !== undefined ? n(b.category_id) || null : cur.category_id;
      const isExp = Boolean(eCmp && eCmp < nowVN());
      if (isExp && b.active !== undefined && Boolean(b.active)) {
        return bad('Chương trình khuyến mãi đã hết hạn, vui lòng gia hạn thời gian kết thúc trước khi bật lại.');
      }
      const active = isExp ? 0 : (b.active !== undefined ? (b.active ? 1 : 0) : cur.active);
      await db
        .prepare('UPDATE promotions SET name=?,discount_type=?,percent=?,discount_amount=?,category_id=?,starts=?,ends=?,active=? WHERE id=?')
        .bind(nm, dtype, pc, amt, cid, starts, ends, active, id)
        .run();
    } else if (m === 'DELETE') {
      await db.prepare('DELETE FROM promotions WHERE id=?').bind(id).run();
    } else return bad('Không hỗ trợ', 405);
    await log(env, us, 'promo.' + m, mm[1]);
    return J({ ok: true });
  }

  // =========================================================================
  // 6. BANNERS, PARTNERS, POST CATEGORIES (ADMIN /x/* ALIAS)
  // =========================================================================
  if (p === '/api/admin/x/partners/bulk-delete' && m === 'POST') {
    const us = await auth(req, env, 'partners.write');
    const b = await body(req);
    if (b.all) {
      if (b.confirm_all !== true) return bad('Thao tác xóa toàn bộ đối tác yêu cầu xác nhận đầy đủ', 400);
      const res = await db.prepare('DELETE FROM partners').run();
      const count = Number(res.meta?.changes || 0);
      await log(env, us, 'partners.bulk_delete', `all=1,count=${count}`);
      return J({ ok: true, count });
    }
    const ids = Array.isArray(b.ids)
      ? [...new Set(b.ids.map((x: unknown) => n(x)).filter((x: number) => x > 0))].slice(0, 500)
      : [];
    if (!ids.length) return bad('Chưa chọn đối tác nào');
    if (b.confirm !== true) return bad('Thao tác xóa nhiều đối tác yêu cầu xác nhận', 400);
    let count = 0;
    for (let i = 0; i < ids.length; i += 80) {
      const chunk = ids.slice(i, i + 80);
      const res = await db
        .prepare(`DELETE FROM partners WHERE id IN (${chunk.map(() => '?').join(',')})`)
        .bind(...chunk)
        .run();
      count += Number(res.meta?.changes || 0);
    }
    await reindexPartnersSort(db);
    await log(env, us, 'partners.bulk_delete', `ids=${ids.length},count=${count}`);
    return J({ ok: true, count });
  }

  if ((mm = /^\/api\/admin\/x\/([a-z-]+)(?:\/(\d+))?$/.exec(p)) && CR[mm[1]]) {
    const crKind = mm[1];
    const c = CR[crKind];
    const id = mm[2] ? +mm[2] : 0;
    const us = await auth(req, env, m === 'GET' ? c.permR : c.permW);
    if (m === 'GET' && !id) {
      if (crKind === 'partners') await reindexPartnersSort(db);
      return J((await db.prepare(`SELECT * FROM ${c.t} ORDER BY sort,id`).all()).results);
    }
    if (m === 'DELETE' && id) {
      if (crKind === 'post-categories') {
        const ref = await db.prepare("SELECT COUNT(*) c FROM posts WHERE category_id=? AND COALESCE(deleted_at,'')=''").bind(id).first<{ c: number }>();
        if ((ref?.c || 0) > 0) return bad(`Chuyên mục còn ${ref!.c} bài viết, hãy chuyển bài viết sang chuyên mục khác trước khi xóa`, 409);
        await db.prepare('UPDATE posts SET category_id=NULL WHERE category_id=?').bind(id).run();
      }
      if (crKind === 'partners') {
        const cur = await db.prepare('SELECT id FROM partners WHERE id=?').bind(id).first();
        if (!cur) return bad('Không tìm thấy đối tác', 404);
      }
      await db.prepare(`DELETE FROM ${c.t} WHERE id=?`).bind(id).run();
      if (crKind === 'partners') {
        await reindexPartnersSort(db);
      }
      await log(env, us, crKind + '.delete', String(id));
      return J({ ok: true });
    }
    const b = await body(req);
    if (id && (m === 'PATCH' || (m === 'PUT' && 'active' in b && Object.keys(b).every((k) => k === 'active' || k === 'sort')))) {
      const cur = await db.prepare(`SELECT * FROM ${c.t} WHERE id=?`).bind(id).first<Row>();
      if (!cur) return bad('Không tìm thấy bản ghi', 404);
      const nextActive = b.active !== undefined ? (b.active ? 1 : 0) : cur.active;
      const nextSort = b.sort !== undefined ? n(b.sort) : cur.sort;
      await db.prepare(`UPDATE ${c.t} SET active=?,sort=? WHERE id=?`).bind(nextActive, nextSort, id).run();
      if (crKind === 'partners') {
        if (b.sort !== undefined) await reorderPartnersSort(db, id, n(b.sort));
        else await reindexPartnersSort(db);
      }
      await log(env, us, crKind + '.toggle', String(id));
      return J({ ok: true, active: nextActive });
    }
    if (!s(b[c.f[0]])) return bad('Vui lòng nhập đủ thông tin bắt buộc');
    const v = c.f.map((k) => {
      if (k === 'active') return b.active ? 1 : 0;
      if (k === 'sort') return n(b.sort);
      if (k === 'slug') return slugify(s(b.slug) || s(b.name));
      if (k === 'image' || k === 'logo') {
        const iv = normImg(b[k], crKind === 'banners' || crKind === 'partners');
        if (!isImgUrl(iv)) throw bad('Ảnh phải là đường dẫn https, /assets/ hoặc tải từ thiết bị');
        return iv;
      }
      if (k === 'link' && crKind === 'partners') {
        const rawL = s(b[k], 500);
        if (!rawL) return '';
        if (/^(?:javascript|data|vbscript):/i.test(rawL)) throw bad('Đường dẫn website đối tác không hợp lệ');
        return /^https?:\/\//i.test(rawL) ? rawL : rawL.startsWith('//') ? 'https:' + rawL : 'https://' + rawL.replace(/^\/+/, '');
      }
      return s(b[k], 500);
    });
    let savedId = id;
    try {
      if (m === 'POST' && !id) {
        const ins = await db.prepare(`INSERT INTO ${c.t}(${c.f.join(',')}) VALUES(${c.f.map(() => '?').join(',')})`).bind(...v).run();
        savedId = Number(ins.meta?.last_row_id || 0);
      } else if ((m === 'PUT' || m === 'PATCH') && id) {
        await db.prepare(`UPDATE ${c.t} SET ${c.f.map((k) => k + '=?').join(',')} WHERE id=?`).bind(...v, id).run();
      } else return bad('Không hỗ trợ', 405);
    } catch (e) {
      if (isConflictErr(e)) return bad('Slug đã tồn tại', 409);
      throw e;
    }
    if (crKind === 'partners') {
      if (savedId > 0) await reorderPartnersSort(db, savedId, n(b.sort));
      else await reindexPartnersSort(db);
    }
    await log(env, us, crKind + '.save', String(savedId || id));
    return J({ ok: true });
  }

  // =========================================================================
  // 7. USERS & RBAC, AI TOKENS, LOGS, BACKUP & SETTINGS
  // =========================================================================
  if (p === '/api/admin/roles' && m === 'GET') {
    await auth(req, env, 'users.manage');
    return J({ roles: ROLE_META, defaults: ROLE_DEFAULTS, permissions: PERM_CATALOG, role_levels: ROLE_LEVEL, ai_scopes: AI_SCOPES });
  }

  if (p === '/api/admin/users') {
    const us = await auth(req, env, 'users.manage');
    const actorRole = normalizeRole(us.role) || 'orders';
    const actorLevel = ROLE_LEVEL[actorRole] || 0;
    const isSuper = actorRole === 'super_admin';
    if (m === 'GET') {
      const rows = (
        await db
          .prepare(
            'SELECT id,email,name,role,locked,permissions,last_login_at,created_at,(SELECT COUNT(*) FROM sessions s WHERE s.user_id=users.id AND s.expires>?) active_sessions FROM users ORDER BY id'
          )
          .bind(Date.now())
          .all<Row>()
      ).results;
      return J(rows.map((u2) => ({ ...u2, effective_permissions: resolveUserPerms(u2.role, u2.permissions) })));
    }
    if (m === 'POST') {
      const b = await body(req);
      const em = s(b.email, 120).toLowerCase();
      const pw = s(b.password, 200);
      const role = normalizeRole(b.role);
      if (!/^\S+@\S+$/.test(em)) return bad('Email không hợp lệ');
      if (!role || role === 'super_admin') return bad('Không có quyền tạo tài khoản toàn quyền (Super Admin)', 403);
      if (!isSuper && (ROLE_LEVEL[role] || 0) >= actorLevel) {
        return bad('Bạn chỉ có quyền tạo tài khoản ở vai trò thấp hơn vai trò hiện tại', 403);
      }
      if (!strongPw(pw)) return bad('Mật khẩu chưa đạt yêu cầu');
      let customPerms = '';
      if (Array.isArray(b.permissions)) {
        const cleanP = b.permissions.filter((x) => typeof x === 'string' && isPermAllowedForRole(x, role) && (isSuper || x !== 'users.manage'));
        if (cleanP.length) customPerms = JSON.stringify(Array.from(new Set(cleanP)));
      }
      const salt = rnd(16);
      try {
        await db
          .prepare('INSERT INTO users(email,name,pw_hash,salt,role,permissions) VALUES(?,?,?,?,?,?)')
          .bind(em, s(b.name, 100), await pbkdf2(pw, salt), salt, role, customPerms)
          .run();
      } catch (e) {
        if (isConflictErr(e)) return bad('Email đã tồn tại', 409);
        throw e;
      }
      await log(env, us, 'user.create', `${em} (${role})`);
      return J({ ok: true }, 201);
    }
  }

  if ((mm = /^\/api\/admin\/users\/(\d+)$/.exec(p))) {
    const us = await auth(req, env, 'users.manage');
    const actorRole = normalizeRole(us.role) || 'orders';
    const actorLevel = ROLE_LEVEL[actorRole] || 0;
    const isSuper = actorRole === 'super_admin';
    const targetId = +mm[1];
    const target = await db.prepare('SELECT id,email,role,locked,permissions,name FROM users WHERE id=?').bind(targetId).first<Row>();
    if (!target) return bad('Không tìm thấy tài khoản', 404);
    const targetRole = normalizeRole(target.role) || 'orders';
    const targetLevel = ROLE_LEVEL[targetRole] || 0;
    if (!isSuper && targetLevel >= actorLevel) {
      return bad('Bạn không có quyền thao tác với tài khoản ngang cấp hoặc cao hơn', 403);
    }
    if (m === 'PUT') {
      const b = await body(req);
      let nextRole = targetRole;
      if (b.role !== undefined) {
        const rk = normalizeRole(b.role);
        if (!rk) return bad('Vai trò không hợp lệ');
        if (targetId === us.id && rk !== 'super_admin') return bad('Không thể tự hạ cấp tài khoản đang đăng nhập');
        if (target.role === 'super_admin' && rk !== 'super_admin') return bad('Không thể hạ cấp tài khoản Super Admin');
        if (target.role !== 'super_admin' && rk === 'super_admin') return bad('Không thể nâng cấp tài khoản lên Super Admin', 403);
        if (!isSuper && (ROLE_LEVEL[rk] || 0) >= actorLevel) {
          return bad('Bạn không có quyền gán vai trò ngang cấp hoặc cao hơn', 403);
        }
        nextRole = rk;
      }
      const nextLocked = b.locked !== undefined ? (b.locked ? 1 : 0) : target.locked ? 1 : 0;
      if (targetId === us.id && nextLocked) return bad('Không thể tự khóa tài khoản đang đăng nhập');
      if (target.role === 'super_admin' && nextLocked) return bad('Không thể khóa tài khoản Super Admin');

      let customPerms = target.permissions || '';
      if (b.permissions !== undefined) {
        if (Array.isArray(b.permissions) && b.permissions.length) {
          const cleanP = b.permissions.filter((x) => typeof x === 'string' && isPermAllowedForRole(x, nextRole) && (isSuper || x !== 'users.manage'));
          customPerms = cleanP.length ? JSON.stringify(Array.from(new Set(cleanP))) : '';
        } else {
          customPerms = '';
        }
      }
      const nextName = b.name !== undefined ? s(b.name, 100) : target.name || '';
      await db.prepare('UPDATE users SET name=?,role=?,locked=?,permissions=? WHERE id=?').bind(nextName, nextRole, nextLocked, customPerms, targetId).run();
      if (nextLocked) await db.prepare('DELETE FROM sessions WHERE user_id=?').bind(targetId).run();
      await log(env, us, 'user.update', `${target.email}:${nextRole}:locked=${nextLocked}`);
      return J({ ok: true });
    }
    if (m === 'DELETE') {
      if (targetId === us.id) return bad('Không thể xóa tài khoản đang đăng nhập');
      if (target.role === 'super_admin') return bad('Không thể xóa tài khoản Super Admin');
      await db.prepare('DELETE FROM users WHERE id=?').bind(targetId).run();
      await log(env, us, 'user.delete', target.email);
      return J({ ok: true });
    }
  }

  if ((mm = /^\/api\/admin\/users\/(\d+)\/(lock|unlock|revoke-sessions)$/.exec(p)) && m === 'POST') {
    const us = await auth(req, env, 'users.manage');
    const actorRole = normalizeRole(us.role) || 'orders';
    const actorLevel = ROLE_LEVEL[actorRole] || 0;
    const isSuper = actorRole === 'super_admin';
    const targetId = +mm[1];
    const act = mm[2];
    const target = await db.prepare('SELECT id,email,role FROM users WHERE id=?').bind(targetId).first<Row>();
    if (!target) return bad('Không tìm thấy tài khoản', 404);
    const targetRole = normalizeRole(target.role) || 'orders';
    const targetLevel = ROLE_LEVEL[targetRole] || 0;
    if (!isSuper && targetLevel >= actorLevel) {
      return bad('Bạn không có quyền thao tác với tài khoản ngang cấp hoặc cao hơn', 403);
    }
    if (act === 'lock') {
      if (targetId === us.id || target.role === 'super_admin') return bad('Không thể khóa tài khoản này');
      await db.batch([db.prepare('UPDATE users SET locked=1 WHERE id=?').bind(targetId), db.prepare('DELETE FROM sessions WHERE user_id=?').bind(targetId)]);
      await log(env, us, 'user.lock', target.email);
    } else if (act === 'unlock') {
      await db.prepare('UPDATE users SET locked=0 WHERE id=?').bind(targetId).run();
      await log(env, us, 'user.unlock', target.email);
    } else {
      if (target.role === 'super_admin' && !isSuper) return bad('Không thể thu hồi phiên tài khoản Super Admin', 403);
      await db.prepare('DELETE FROM sessions WHERE user_id=?').bind(targetId).run();
      await log(env, us, 'user.revoke_sessions', target.email);
    }
    return J({ ok: true });
  }

  if (p === '/api/admin/profile' && m === 'PUT') {
    const us = await auth(req, env);
    const b = await body(req);
    await db.prepare('UPDATE users SET name=? WHERE id=?').bind(s(b.name, 100), us.id).run();
    return J({ ok: true });
  }

  if (p === '/api/admin/password' && m === 'POST') {
    const us = await auth(req, env);
    const b = await body(req);
    await limit(env, 'pw:' + us.id, 5, 15);
    const row = await db.prepare('SELECT pw_hash,salt FROM users WHERE id=?').bind(us.id).first<Row>();
    if (!row || (await pbkdf2(s(b.current, 200), row.salt)) !== row.pw_hash) return bad('Mật khẩu hiện tại không đúng');
    if (!strongPw(s(b.new, 200))) return bad('Mật khẩu mới chưa đạt yêu cầu');
    const salt = rnd(16);
    await db.prepare('UPDATE users SET pw_hash=?,salt=? WHERE id=?').bind(await pbkdf2(s(b.new, 200), salt), salt, us.id).run();
    await log(env, us, 'password.change', '');
    return J({ ok: true });
  }

  if (p === '/api/admin/ai-tokens') {
    const us = await auth(req, env, 'ai_tokens.manage');
    if (m === 'GET') {
      const tokens = (
        await db.prepare('SELECT id,name,prefix,scopes,active,expires_at,rate_limit_per_min,last_used_at,created_by,created_at FROM ai_tokens ORDER BY id DESC').all<Row>()
      ).results;
      return J({
        tokens: tokens.map((t) => ({
          ...t,
          scopes: (() => {
            try {
              return JSON.parse(t.scopes || '[]');
            } catch {
              return [];
            }
          })(),
        })),
        catalog: AI_SCOPES,
      });
    }
    if (m === 'POST') {
      const b = await body(req);
      const name = s(b.name, 100);
      if (!name) return bad('Cần nhập tên cho AI Token');
      const scopes = Array.isArray(b.scopes) ? Array.from(new Set(b.scopes.filter((x) => typeof x === 'string' && x in AI_SCOPES))) : [];
      if (!scopes.length) return bad('Cần chọn ít nhất 1 phạm vi quyền (scope)');
      const days = Number(b.expires_days || 0);
      const expiresAt = b.expires_at ? Number(b.expires_at) : days > 0 ? Date.now() + Math.min(3650, days) * 86400000 : 0;
      const rateLimit = Math.max(5, Math.min(300, n(b.rate_limit_per_min) || 60));
      const rawToken = 'tf_ai_' + rnd(24);
      const prefix = rawToken.slice(0, 14) + '...';
      const th = await sha(rawToken);
      const res = await db
        .prepare('INSERT INTO ai_tokens(name,prefix,token_hash,scopes,active,expires_at,rate_limit_per_min,created_by) VALUES(?,?,?,?,1,?,?,?)')
        .bind(name, prefix, th, JSON.stringify(scopes), expiresAt, rateLimit, us.email)
        .run();
      await log(env, us, 'ai_token.create', `${name} (${prefix})`);
      return J({ ok: true, id: res.meta?.last_row_id, name, prefix, token: rawToken, scopes, expires_at: expiresAt, rate_limit_per_min: rateLimit }, 201);
    }
  }

  if ((mm = /^\/api\/admin\/ai-tokens\/(\d+)(?:\/(revoke))?$/.exec(p))) {
    const us = await auth(req, env, 'ai_tokens.manage');
    const id = +mm[1];
    const row = await db.prepare('SELECT id,name,prefix FROM ai_tokens WHERE id=?').bind(id).first<Row>();
    if (!row) return bad('Không tìm thấy AI Token', 404);
    if (mm[2] === 'revoke' && m === 'POST') {
      await db.prepare('UPDATE ai_tokens SET active=0 WHERE id=?').bind(id).run();
      await log(env, us, 'ai_token.revoke', `${row.name} (${row.prefix})`);
      return J({ ok: true });
    }
    if (m === 'PUT') {
      const b = await body(req);
      const name = b.name !== undefined ? s(b.name, 100) : row.name;
      const scopes = Array.isArray(b.scopes) ? Array.from(new Set(b.scopes.filter((x) => typeof x === 'string' && x in AI_SCOPES))) : null;
      const active = b.active !== undefined ? (b.active ? 1 : 0) : undefined;
      const rateLim = b.rate_limit_per_min !== undefined ? Math.max(5, Math.min(300, n(b.rate_limit_per_min) || 60)) : undefined;
      const curFull = (await db.prepare('SELECT * FROM ai_tokens WHERE id=?').bind(id).first<Row>())!;
      await db
        .prepare('UPDATE ai_tokens SET name=?, scopes=?, active=?, rate_limit_per_min=? WHERE id=?')
        .bind(
          name || curFull.name,
          scopes && scopes.length ? JSON.stringify(scopes) : curFull.scopes,
          active !== undefined ? active : curFull.active,
          rateLim !== undefined ? rateLim : curFull.rate_limit_per_min,
          id
        )
        .run();
      await log(env, us, 'ai_token.update', `${row.name} (${row.prefix})`);
      return J({ ok: true });
    }
    if (m === 'DELETE') {
      await db.prepare('DELETE FROM ai_tokens WHERE id=?').bind(id).run();
      await log(env, us, 'ai_token.delete', `${row.name} (${row.prefix})`);
      return J({ ok: true });
    }
  }

  if (p === '/api/admin/logs' && m === 'GET') {
    await auth(req, env, 'logs.read');
    const lim = Math.min(500, Math.max(10, n(u.searchParams.get('limit')) || 80));
    const activity = (await db.prepare('SELECT * FROM activity_logs ORDER BY id DESC LIMIT ?').bind(lim).all()).results;
    const api = (await db.prepare('SELECT * FROM api_logs ORDER BY id DESC LIMIT ?').bind(lim).all()).results;
    return J({ activity, api });
  }

  if (p === '/api/admin/backup' && m === 'GET') {
    const us = await auth(req, env, 'backup.manage');
    const all = async (sql: string) => (await db.prepare(sql).all()).results;
    await log(env, us, 'system.backup', '');
    return J({
      version: 1,
      exported_at: nowVN(),
      settings: await all('SELECT k,v FROM settings'),
      categories: await all('SELECT * FROM categories ORDER BY id'),
      products: await all('SELECT * FROM products ORDER BY id'),
      product_images: await all('SELECT * FROM product_images ORDER BY id'),
      post_categories: await all('SELECT * FROM post_categories ORDER BY id'),
      posts: await all('SELECT * FROM posts ORDER BY id'),
      banners: await all('SELECT * FROM banners ORDER BY id'),
      partners: await all('SELECT * FROM partners ORDER BY id'),
      promotions: await all('SELECT * FROM promotions ORDER BY id'),
      media: await all('SELECT id,url,filename,mime,size,alt,caption,storage,uploaded_by,created_at FROM media ORDER BY id'),
    });
  }

  if (p === '/api/admin/restore' && m === 'POST') {
    const us = await auth(req, env, 'backup.manage');
    const b = await body(req);
    if (!b || typeof b !== 'object' || b.version !== 1) return bad('Tệp sao lưu không hợp lệ');
    const stmts: D1PreparedStatement[] = [];
    if (Array.isArray(b.settings)) {
      for (const x of b.settings.slice(0, 50)) {
        if (x?.k) stmts.push(db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(s(x.k, 60), s(x.v, 2000)));
      }
    }
    if (Array.isArray(b.categories)) {
      for (const x of b.categories.slice(0, 200)) {
        if (x?.name && x?.slug) {
          stmts.push(
            db
              .prepare(
                'INSERT INTO categories(id,name,slug,parent_id,description,image,sort,visible,seo_title,seo_desc) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET name=excluded.name,sort=excluded.sort,visible=excluded.visible,description=excluded.description,image=excluded.image,seo_title=excluded.seo_title,seo_desc=excluded.seo_desc'
              )
              .bind(
                n(x.id) || null,
                s(x.name, 100),
                s(x.slug, 100),
                x.parent_id ? n(x.parent_id) : null,
                s(x.description, 500),
                s(x.image, 400000),
                n(x.sort),
                x.visible ? 1 : 0,
                s(x.seo_title, 120),
                s(x.seo_desc, 300)
              )
          );
        }
      }
    }
    if (Array.isArray(b.products)) {
      for (const x of b.products.slice(0, 1000)) {
        if (x?.code && x?.slug && x?.name) {
          stmts.push(
            db
              .prepare(
                'INSERT INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock,status,stock_qty,seo_title,seo_desc,specs,deleted_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name,price=excluded.price,sale_price=excluded.sale_price,visible=excluded.visible,status=excluded.status,stock_qty=excluded.stock_qty,seo_title=excluded.seo_title,seo_desc=excluded.seo_desc,specs=excluded.specs,deleted_at=excluded.deleted_at'
              )
              .bind(
                s(x.code, 40),
                s(x.slug, 120),
                s(x.name, 200),
                n(x.category_id) || null,
                s(x.image, 400000),
                s(x.short_desc, 500),
                s(x.description, 10000),
                x.price_mode === 'fixed' ? 'fixed' : 'contact',
                n(x.price),
                n(x.sale_price),
                x.visible ? 1 : 0,
                x.featured ? 1 : 0,
                x.is_new ? 1 : 0,
                x.stock === 'preorder' ? 'preorder' : 'in_stock',
                s(x.status, 20) || 'selling',
                n(x.stock_qty),
                s(x.seo_title, 120),
                s(x.seo_desc, 300),
                s(x.specs, 4000),
                s(x.deleted_at, 30)
              )
          );
        }
      }
    }
    if (stmts.length) await db.batch(stmts.slice(0, 500));
    await log(env, us, 'system.restore', `${stmts.length} records`);
    return J({ ok: true, restored_statements: Math.min(500, stmts.length) });
  }

  if (p === '/api/admin/settings' && m === 'PUT') {
    const us = await auth(req, env, 'settings.write');
    const b = await body(req);
    const ks = [
      'brand',
      'tagline',
      'phone',
      'zalo',
      'facebook',
      'tiktok',
      'email',
      'address',
      'hours',
      'bank',
      'bank_code',
      'bank_account',
      'bank_owner',
      'bank_qr',
      'bank_qr_payload',
      'ship_fee',
      'payments',
      'perks',
      'policy_shipping',
      'policy_return',
      'policy_privacy',
      'policy_terms',
    ];
    if ('bank_qr' in b) {
      const qrVal = normImg(b.bank_qr, true);
      if (!isImgUrl(qrVal)) return bad('Ảnh mã QR thanh toán không hợp lệ');
    }
    await db.batch(
      ks
        .filter((k) => k in b)
        .map((k) => {
          const val = k === 'bank_qr' ? normImg(b[k], true) : s(b[k], 1000);
          return db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, val);
        })
    );
    await log(env, us, 'settings.update', '');
    return J({ ok: true });
  }

  if (p === '/api/admin/seo/ping-index' && m === 'POST') {
    const us = await auth(req, env, 'settings.write');
    const b = (await body(req).catch(() => ({}))) as Row;
    const extra = Array.isArray(b.urls) ? b.urls.slice(0, 20).map((x) => s(x, 200)).filter(Boolean) : [];
    const [indexnow, gscSitemap, verification] = await Promise.all([
      submitIndexNow(env, extra),
      submitGscSitemap(env, 'https://tflora.xuanthang.io.vn/sitemap.xml'),
      checkGscVerificationFile(env, 'https://tflora.xuanthang.io.vn'),
    ]);
    await log(env, us, 'seo.ping_index', `indexnow=${indexnow.ok ? indexnow.submitted_count : 'err'}, gsc_sitemap=${gscSitemap.ok ? 'ok' : 'skip'}`);
    return J({
      ok: true,
      production_url: 'https://tflora.xuanthang.io.vn/',
      sitemap_url: 'https://tflora.xuanthang.io.vn/sitemap.xml',
      indexnow,
      gsc_sitemap: gscSitemap,
      verification,
    });
  }

  return bad('Không tìm thấy', 404);
}

export default {
  async fetch(req: Request, env: Env) {
    const u = new URL(req.url);
    const p = u.pathname;
    try {
      const idxKey = getIndexNowKey(env);
      if (p === `/${idxKey}.txt`) return indexNowKeyTxt(env);
      if (p === '/sitemap.xml') return await sitemap(env, u);
      if (p === '/robots.txt') return robotsTxt(u);
      if (/^\/($|san-pham\/?$|danh-muc\/|p\/|bai-viet|tu-van\/?$|gio-hang\/?$|tra-cuu\/?$|chinh-sach\/)/.test(p)) return await page(req, env, u);
      if (!p.startsWith('/api/')) {
        const assetRes = await env.ASSETS.fetch(req);
        if (/^\/admin(?:\.html|\/.*)?$/i.test(p)) {
          const h = new Headers(assetRes.headers);
          h.set('x-robots-tag', 'noindex, nofollow');
          return new Response(assetRes.body, { status: assetRes.status, headers: h });
        }
        return assetRes;
      }
      return await route(req, env, u, p);
    } catch (e) {
      if (e instanceof Response) return e;
      console.error(e);
      return bad('Lỗi hệ thống, vui lòng thử lại', 500);
    }
  },
  async scheduled(_event: unknown, env: Env, ctx?: { waitUntil?: (p: Promise<unknown>) => void }) {
    const run = runMarketingCron(env, 'https://tflora.xuanthang.io.vn', { task: 'all', actor: 'cf:scheduled' }).catch((e) => {
      console.error('Marketing scheduled error:', e);
    });
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(run);
    else await run;
  },
};
