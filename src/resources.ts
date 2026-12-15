import { hasPerm } from './rbac';
import type { AuthCtx, D1Database, Env, Row } from './types';
import {
  bad,
  body,
  cleanPostInput,
  cleanProduct,
  cleanTags,
  deactivateExpiredPromotions,
  ensureMediaRecords,
  handleMediaUpload,
  hydrateProduct,
  isConflictErr,
  isImgUrl,
  J,
  log,
  logApi,
  MEDIA_USAGE_TYPES,
  n,
  normImg,
  nowVN,
  parseSpecs,
  PF,
  PO,
  purgeExpiredTrashedProducts,
  reindexPartnersSort,
  reorderPartnersSort,
  replaceMediaImageFile,
  s,
  slugify,
  syncMissingProductImagesToMedia,
} from './utils';

async function listProductsQuery(db: D1Database, q: URLSearchParams, includeHidden: boolean) {
  const w: string[] = [];
  const a: unknown[] = [];
  const delMode = q.get('deleted');
  if (delMode === '1' || delMode === 'only') w.push("COALESCE(TRIM(p.deleted_at),'')!=''");
  else if (delMode !== 'all') w.push("COALESCE(TRIM(p.deleted_at),'')=''");

  if (!includeHidden) w.push('p.visible=1');
  if (q.get('category_id') || q.get('cat')) {
    w.push('p.category_id=?');
    a.push(n(q.get('category_id') || q.get('cat')));
  }
  if (q.get('status') && ['selling', 'hidden', 'out_of_stock'].includes(q.get('status')!)) {
    w.push('p.status=?');
    a.push(q.get('status'));
  }
  if (q.get('price_mode') === 'fixed' || q.get('price_mode') === 'contact') {
    w.push('p.price_mode=?');
    a.push(q.get('price_mode'));
  }
  if (q.get('q')) {
    const term = '%' + s(q.get('q'), 80) + '%';
    w.push('(p.name LIKE ? OR p.code LIKE ? OR p.slug LIKE ?)');
    a.push(term, term, term);
  }
  const whereSql = w.length ? 'WHERE ' + w.join(' AND ') : '';
  const totalRow = await db.prepare(`SELECT COUNT(*) c FROM products p ${whereSql}`).bind(...a).first<{ c: number }>();
  const total = totalRow?.c || 0;
  const pg = Math.max(1, n(q.get('page')) || 1);
  const lim = Math.min(100, Math.max(1, n(q.get('limit')) || 20));
  const sortMode = s(q.get('sort'), 24);
  const orderSql =
    sortMode === 'category'
      ? 'ORDER BY CASE WHEN c.id IS NULL THEN 1 ELSE 0 END ASC, COALESCE(c.sort, 999999) ASC, COALESCE(p.category_id, 999999) ASC, p.id DESC'
      : 'ORDER BY p.id DESC';
  const rows = (
    await db
      .prepare(
        `SELECT p.*, COALESCE(c.name,'') category_name, COALESCE(c.sort,999999) category_sort FROM products p LEFT JOIN categories c ON c.id=p.category_id ${whereSql} ${orderSql} LIMIT ? OFFSET ?`
      )
      .bind(...a, lim, (pg - 1) * lim)
      .all<Row>()
  ).results;
  return { items: rows.map(hydrateProduct), total, page: pg, limit: lim };
}

async function listPostsQuery(db: D1Database, q: URLSearchParams) {
  const w: string[] = [];
  const a: unknown[] = [];
  const delMode = q.get('deleted');
  if (delMode === '1' || delMode === 'only') w.push("COALESCE(TRIM(deleted_at),'')!=''");
  else if (delMode !== 'all') w.push("COALESCE(TRIM(deleted_at),'')=''");

  if (q.get('status') === 'draft' || q.get('status') === 'published') {
    w.push('status=?');
    a.push(q.get('status'));
  }
  if (q.get('category_id')) {
    w.push('category_id=?');
    a.push(n(q.get('category_id')));
  }
  if (q.get('tag')) {
    w.push('tags LIKE ?');
    a.push('%' + s(q.get('tag'), 50) + '%');
  }
  if (q.get('q')) {
    const term = '%' + s(q.get('q'), 80) + '%';
    w.push('(title LIKE ? OR slug LIKE ? OR tags LIKE ? OR excerpt LIKE ?)');
    a.push(term, term, term, term);
  }
  const whereSql = w.length ? 'WHERE ' + w.join(' AND ') : '';
  const total = (await db.prepare(`SELECT COUNT(*) c FROM posts ${whereSql}`).bind(...a).first<{ c: number }>())?.c || 0;
  const pg = Math.max(1, n(q.get('page')) || 1);
  const lim = Math.min(100, Math.max(1, n(q.get('limit')) || 20));
  const items = (
    await db
      .prepare(
        `SELECT id,title,slug,category_id,excerpt,tags,status,published_at,created_at,image,seo_title,seo_desc,deleted_at FROM posts ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`
      )
      .bind(...a, lim, (pg - 1) * lim)
      .all<Row>()
  ).results.map((x) => ({ ...x, image: normImg(x.image, true) }));
  return { items, total, page: pg, limit: lim };
}

async function getOrdersSummary(db: D1Database) {
  const [ordAgg, consultRow, topRes, byDayRes] = await Promise.all([
    db
      .prepare(
        "SELECT COUNT(*) total_orders, COALESCE(SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END),0) pending, COALESCE(SUM(CASE WHEN status='confirmed' THEN 1 ELSE 0 END),0) confirmed, COALESCE(SUM(CASE WHEN status='preparing' THEN 1 ELSE 0 END),0) preparing, COALESCE(SUM(CASE WHEN status='shipping' THEN 1 ELSE 0 END),0) shipping, COALESCE(SUM(CASE WHEN status='done' THEN 1 ELSE 0 END),0) done, COALESCE(SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END),0) cancelled, COALESCE(SUM(CASE WHEN status='done' THEN total ELSE 0 END),0) revenue_done FROM orders"
      )
      .first<Row>(),
    db.prepare("SELECT COUNT(*) c FROM consultations WHERE status='new'").first<{ c: number }>(),
    db
      .prepare(
        "SELECT oi.product_id, oi.name, SUM(oi.qty) qty, SUM(oi.unit_price*oi.qty) revenue FROM order_items oi JOIN orders o ON o.code=oi.order_code WHERE o.status!='cancelled' GROUP BY oi.product_id, oi.name ORDER BY qty DESC LIMIT 10"
      )
      .all<Row>(),
    db
      .prepare(
        "SELECT substr(created_at,1,10) day, COUNT(*) orders, COALESCE(SUM(CASE WHEN status='done' THEN total ELSE 0 END),0) revenue FROM orders GROUP BY substr(created_at,1,10) ORDER BY day DESC LIMIT 14"
      )
      .all<Row>(),
  ]);
  return {
    total_orders: Number(ordAgg?.total_orders || 0),
    pending: Number(ordAgg?.pending || 0),
    confirmed: Number(ordAgg?.confirmed || 0),
    preparing: Number(ordAgg?.preparing || 0),
    shipping: Number(ordAgg?.shipping || 0),
    done: Number(ordAgg?.done || 0),
    cancelled: Number(ordAgg?.cancelled || 0),
    revenue_done: Number(ordAgg?.revenue_done || 0),
    consultations_new: Number(consultRow?.c || 0),
    top_products: topRes.results,
    daily_trend: byDayRes.results,
  };
}

async function findMediaUsages(db: D1Database, url: string): Promise<string[]> {
  const base = url.split('?')[0];
  const like = `%${base}%`;
  const checks = await Promise.all([
    db.prepare('SELECT COUNT(*) c FROM products WHERE image=? OR image LIKE ?').bind(url, like).first<{ c: number }>().then((r) => ((r?.c || 0) > 0 ? 'sản phẩm' : '')),
    db.prepare('SELECT COUNT(*) c FROM product_images WHERE url=? OR url LIKE ?').bind(url, like).first<{ c: number }>().then((r) => ((r?.c || 0) > 0 ? 'gallery sản phẩm' : '')),
    db.prepare('SELECT COUNT(*) c FROM posts WHERE image=? OR image LIKE ? OR images LIKE ?').bind(url, like, like).first<{ c: number }>().then((r) => ((r?.c || 0) > 0 ? 'bài viết' : '')),
    db.prepare('SELECT COUNT(*) c FROM categories WHERE image=? OR image LIKE ?').bind(url, like).first<{ c: number }>().then((r) => ((r?.c || 0) > 0 ? 'danh mục sản phẩm' : '')),
    db.prepare('SELECT COUNT(*) c FROM banners WHERE image=? OR image LIKE ?').bind(url, like).first<{ c: number }>().then((r) => ((r?.c || 0) > 0 ? 'banner' : '')),
    db.prepare('SELECT COUNT(*) c FROM partners WHERE logo=? OR logo LIKE ?').bind(url, like).first<{ c: number }>().then((r) => ((r?.c || 0) > 0 ? 'đối tác' : '')),
  ]);
  return checks.filter(Boolean);
}

export async function handleResourceRoutes(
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
  const isAi = ctx.kind === 'ai';
  const actorLabel = isAi ? `${ctx.token.name} (${ctx.token.prefix})` : String(ctx.user.email);

  const requirePerm = async (adminPerm: string, aiScope: string | string[]) => {
    const allowedScopes = Array.isArray(aiScope) ? aiScope : [aiScope];
    if (isAi) {
      if (!allowedScopes.some((sc) => ctx.scopes.includes(sc))) {
        await logApi(env, 'ai', actorLabel, m, p, allowedScopes[0], 403, ctx.ip, 'Forbidden scope');
        throw bad(`AI Token không có quyền: ${allowedScopes[0]}`, 403);
      }
    } else if (!hasPerm(ctx.perms, adminPerm)) {
      throw bad('Bạn không có quyền thực hiện thao tác này', 403);
    }
  };

  const canPublish = isAi ? ctx.scopes.includes('posts:publish') : hasPerm(ctx.perms, 'posts.publish');
  const record = async (action: string, detail = '') => {
    if (!isAi) await log(env, ctx.user, action, detail);
    await logApi(env, ctx.kind, actorLabel, m, p, action, 200, ctx.ip, detail);
  };

  let mm: RegExpExecArray | null;

  // =========================================================================
  // 1. PRODUCTS
  // =========================================================================
  if (sub === '/products') {
    if (m === 'GET') {
      await requirePerm('products.read', 'products:read');
      const purged = await purgeExpiredTrashedProducts(db).catch(() => 0);
      if (purged > 0 && !isAi) {
        await record('product.trash_auto_purge', `auto_30d=${purged}`).catch(() => {});
      }
      const hasPagingOrFilter =
        u.searchParams.has('page') ||
        u.searchParams.has('paginated') ||
        u.searchParams.has('limit') ||
        u.searchParams.has('q') ||
        u.searchParams.has('category_id') ||
        u.searchParams.has('cat') ||
        u.searchParams.has('status') ||
        u.searchParams.has('price_mode') ||
        u.searchParams.has('deleted') ||
        u.searchParams.has('sort');
      if (!isAi && !hasPagingOrFilter) {
        return J(
          (
            await db
              .prepare(
                "SELECT p.*, COALESCE(c.name,'') category_name, COALESCE(c.sort,999999) category_sort FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE COALESCE(TRIM(p.deleted_at),'')='' ORDER BY CASE WHEN c.id IS NULL THEN 1 ELSE 0 END ASC, COALESCE(c.sort,999999) ASC, COALESCE(p.category_id,999999) ASC, p.id DESC"
              )
              .all<Row>()
          ).results.map(hydrateProduct)
        );
      }
      return J(await listProductsQuery(db, u.searchParams, true));
    }
    if (m === 'POST') {
      await requirePerm('products.create', 'products:write');
      const raw = await body(req);
      const o = cleanProduct(raw);
      if (o.category_id) {
        const cat = await db.prepare('SELECT id FROM categories WHERE id=?').bind(o.category_id).first();
        if (!cat) return bad('Danh mục sản phẩm không tồn tại', 400);
      }
      const dup = await db.prepare('SELECT id FROM products WHERE code=? OR slug=?').bind(o.code, o.slug).first();
      if (dup) return bad('Mã hoặc slug sản phẩm đã tồn tại', 409);

      let res;
      try {
        res = await db
          .prepare(`INSERT INTO products(${PF.join(',')}) VALUES(${PF.map(() => '?').join(',')})`)
          .bind(...PF.map((k) => o[k]))
          .run();
      } catch (e) {
        if (isConflictErr(e)) return bad('Mã hoặc slug sản phẩm đã tồn tại', 409);
        throw e;
      }
      const id = Number(res.meta?.last_row_id || 0);
      const galleryUrls = Array.isArray(raw.gallery_urls)
        ? raw.gallery_urls.map((x: unknown) => normImg(x)).filter((x: string) => x && isImgUrl(x))
        : [];
      const mergedImgs = Array.from(new Set([o.image, ...galleryUrls].filter(Boolean))).slice(0, 20);
      if (mergedImgs.length && id) {
        await db.batch(
          mergedImgs.map((u2, idx) =>
            db.prepare('INSERT INTO product_images(product_id,url,sort,alt) VALUES(?,?,?,?)').bind(id, u2, idx + 1, o.name)
          )
        );
      }
      if (mergedImgs.length) {
        await ensureMediaRecords(
          db,
          mergedImgs.map((u2) => ({
            url: u2,
            alt: o.name,
            category_id: o.category_id,
            usage_type: 'product',
            is_owner_photo: 1,
          })),
          actorLabel
        ).catch(() => 0);
      }
      await record('product.create', o.code);
      const created = await db.prepare('SELECT * FROM products WHERE id=?').bind(id).first<Row>();
      return J({ ok: true, id, product: hydrateProduct(created || { id, ...o }) }, 201);
    }
  }

  if (sub === '/products/bulk-delete' && m === 'POST') {
    await requirePerm('products.delete', 'products:delete');
    const b = await body(req);
    const isAll = Boolean(b.all);
    const isHard = Boolean(b.hard);

    if (isAll) {
      if (b.confirm_all !== true) {
        return bad('Thao tác xóa toàn bộ sản phẩm yêu cầu xác nhận đầy đủ', 400);
      }
      const scope = s(b.scope, 20) || (isHard ? 'trash' : 'active');
      if (isHard) {
        const whereSql = scope === 'all' ? '' : scope === 'active' ? "WHERE COALESCE(TRIM(deleted_at),'')=''" : "WHERE COALESCE(TRIM(deleted_at),'')!=''";
        const targetRows = (await db.prepare(`SELECT id FROM products ${whereSql}`).all<{ id: number }>()).results;
        const targetIds = targetRows.map((r) => Number(r.id)).filter((id) => id > 0);
        if (!targetIds.length) return J({ ok: true, count: 0, skipped_with_orders: 0 });

        const refRows = (await db.prepare('SELECT DISTINCT product_id FROM order_items WHERE product_id IS NOT NULL').all<{ product_id: number }>()).results;
        const refSet = new Set(refRows.map((r) => Number(r.product_id)));
        const deletable = targetIds.filter((id) => !refSet.has(id));
        const skipped = targetIds.length - deletable.length;

        let deletedCount = 0;
        for (let i = 0; i < deletable.length; i += 80) {
          const chunk = deletable.slice(i, i + 80);
          const ph = chunk.map(() => '?').join(',');
          await db.prepare(`DELETE FROM product_images WHERE product_id IN (${ph})`).bind(...chunk).run().catch(() => {});
          const res = await db
            .prepare(`DELETE FROM products WHERE id IN (${ph})`)
            .bind(...chunk)
            .run();
          deletedCount += Number(res.meta?.changes || 0);
        }
        await record('product.bulk_hard_delete', `all=1,scope=${scope},deleted=${deletedCount},skipped=${skipped}`);
        return J({ ok: true, count: deletedCount, skipped_with_orders: skipped });
      }

      const res = await db
        .prepare("UPDATE products SET deleted_at=?, visible=0, status='hidden' WHERE COALESCE(TRIM(deleted_at),'')=''")
        .bind(nowVN())
        .run();
      const count = Number(res.meta?.changes || 0);
      await record('product.bulk_soft_delete', `all=1,count=${count}`);
      return J({ ok: true, count, skipped_with_orders: 0 });
    }

    const ids = Array.isArray(b.ids)
      ? [...new Set(b.ids.map((x: unknown) => n(x)).filter((x: number) => x > 0))].slice(0, 500)
      : [];
    if (!ids.length) return bad('Chưa chọn sản phẩm nào');

    if (isHard) {
      let deletedCount = 0;
      let skipped = 0;
      for (let i = 0; i < ids.length; i += 80) {
        const chunk = ids.slice(i, i + 80);
        const refRows = (
          await db
            .prepare(`SELECT DISTINCT product_id FROM order_items WHERE product_id IN (${chunk.map(() => '?').join(',')})`)
            .bind(...chunk)
            .all<{ product_id: number }>()
        ).results;
        const refSet = new Set(refRows.map((r) => Number(r.product_id)));
        const deletable = chunk.filter((id) => !refSet.has(id));
        skipped += chunk.length - deletable.length;
        if (deletable.length) {
          const ph = deletable.map(() => '?').join(',');
          await db.prepare(`DELETE FROM product_images WHERE product_id IN (${ph})`).bind(...deletable).run().catch(() => {});
          const res = await db
            .prepare(`DELETE FROM products WHERE id IN (${ph})`)
            .bind(...deletable)
            .run();
          deletedCount += Number(res.meta?.changes || 0);
        }
      }
      await record('product.bulk_hard_delete', `ids=${ids.length},deleted=${deletedCount},skipped=${skipped}`);
      return J({ ok: true, count: deletedCount, skipped_with_orders: skipped });
    }

    const stamp = nowVN();
    let count = 0;
    for (let i = 0; i < ids.length; i += 80) {
      const chunk = ids.slice(i, i + 80);
      const res = await db
        .prepare(`UPDATE products SET deleted_at=?, visible=0, status='hidden' WHERE id IN (${chunk.map(() => '?').join(',')}) AND COALESCE(TRIM(deleted_at),'')=''`)
        .bind(stamp, ...chunk)
        .run();
      count += Number(res.meta?.changes || 0);
    }
    await record('product.bulk_soft_delete', `ids=${ids.length},count=${count}`);
    return J({ ok: true, count, skipped_with_orders: 0 });
  }

  if (sub === '/products/bulk-restore' && m === 'POST') {
    await requirePerm('products.delete', 'products:delete');
    const b = await body(req);
    if (b.all) {
      if (b.confirm_all !== true) return bad('Thao tác khôi phục toàn bộ yêu cầu xác nhận đầy đủ', 400);
      const res = await db
        .prepare("UPDATE products SET deleted_at='', visible=1, status='selling' WHERE COALESCE(TRIM(deleted_at),'')!=''")
        .run();
      const count = Number(res.meta?.changes || 0);
      await record('product.bulk_restore', `all=1,count=${count}`);
      return J({ ok: true, count });
    }
    const ids = Array.isArray(b.ids)
      ? [...new Set(b.ids.map((x: unknown) => n(x)).filter((x: number) => x > 0))].slice(0, 500)
      : [];
    if (!ids.length) return bad('Chưa chọn sản phẩm nào');
    let count = 0;
    for (let i = 0; i < ids.length; i += 80) {
      const chunk = ids.slice(i, i + 80);
      const res = await db
        .prepare(`UPDATE products SET deleted_at='', visible=1, status='selling' WHERE id IN (${chunk.map(() => '?').join(',')}) AND COALESCE(TRIM(deleted_at),'')!=''`)
        .bind(...chunk)
        .run();
      count += Number(res.meta?.changes || 0);
    }
    await record('product.bulk_restore', `ids=${ids.length},count=${count}`);
    return J({ ok: true, count });
  }

  if ((mm = /^\/products\/(\d+)$/.exec(sub))) {
    const id = +mm[1];
    if (m === 'GET') {
      await requirePerm('products.read', 'products:read');
      const prod = await db.prepare('SELECT * FROM products WHERE id=?').bind(id).first<Row>();
      if (!prod) return bad('Không tìm thấy sản phẩm', 404);
      const images = (await db.prepare('SELECT * FROM product_images WHERE product_id=? ORDER BY sort,id').bind(id).all<Row>()).results;
      return J({ ...hydrateProduct(prod), images });
    }
    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('products.update', 'products:write');
      const cur = await db.prepare('SELECT * FROM products WHERE id=?').bind(id).first<Row>();
      if (!cur) return bad('Không tìm thấy sản phẩm', 404);
      const raw = await body(req);

      let merged = raw;
      if (m === 'PATCH') {
        const nextSpecs =
          raw.specs !== undefined
            ? raw.specs && typeof raw.specs === 'object' && !Array.isArray(raw.specs)
              ? { ...parseSpecs(cur.specs), ...raw.specs }
              : raw.specs
            : cur.specs;

        let nextVisible = raw.visible !== undefined ? raw.visible : cur.visible;
        let nextStatus = raw.status !== undefined ? raw.status : cur.status;
        if (raw.status !== undefined && raw.visible === undefined) {
          nextVisible = raw.status === 'hidden' ? 0 : 1;
        } else if (raw.visible !== undefined && raw.status === undefined) {
          nextStatus = raw.visible ? (cur.status === 'out_of_stock' ? 'out_of_stock' : 'selling') : 'hidden';
        }
        merged = { ...cur, ...raw, visible: nextVisible, status: nextStatus, specs: nextSpecs };
      }

      const o = cleanProduct(merged);
      if (o.category_id) {
        const cat = await db.prepare('SELECT id FROM categories WHERE id=?').bind(o.category_id).first();
        if (!cat) return bad('Danh mục sản phẩm không tồn tại', 400);
      }
      const dup = await db.prepare('SELECT id FROM products WHERE (code=? OR slug=?) AND id!=?').bind(o.code, o.slug, id).first();
      if (dup) return bad('Mã hoặc slug sản phẩm đã tồn tại', 409);

      try {
        await db
          .prepare(`UPDATE products SET ${PF.map((k) => k + '=?').join(',')} WHERE id=?`)
          .bind(...PF.map((k) => o[k]), id)
          .run();
      } catch (e) {
        if (isConflictErr(e)) return bad('Mã hoặc slug sản phẩm đã tồn tại', 409);
        throw e;
      }
      if (o.image) {
        await ensureMediaRecords(
          db,
          [{ url: o.image, alt: o.name, category_id: o.category_id, usage_type: 'product', is_owner_photo: 1 }],
          actorLabel
        ).catch(() => 0);
      }
      await record('product.update', String(id));
      const updated = await db.prepare('SELECT * FROM products WHERE id=?').bind(id).first<Row>();
      return J({ ok: true, product: hydrateProduct(updated || { id, ...o }) });
    }
    if (m === 'DELETE') {
      await requirePerm('products.delete', 'products:delete');
      const cur = await db.prepare('SELECT id,code FROM products WHERE id=?').bind(id).first<Row>();
      if (!cur) return bad('Không tìm thấy sản phẩm', 404);
      if (u.searchParams.get('hard') === '1') {
        const ref = await db.prepare('SELECT COUNT(*) c FROM order_items WHERE product_id=?').bind(id).first<{ c: number }>();
        if ((ref?.c || 0) > 0) return bad('Sản phẩm đã có lịch sử đơn hàng, chỉ cho phép xóa mềm để bảo toàn dữ liệu', 409);
        await db.prepare('DELETE FROM products WHERE id=?').bind(id).run();
        await record('product.hard_delete', String(id));
        return J({ ok: true, hard_deleted: true });
      }
      await db.prepare("UPDATE products SET deleted_at=?, visible=0, status='hidden' WHERE id=?").bind(nowVN(), id).run();
      await record('product.soft_delete', String(id));
      return J({ ok: true, soft_deleted: true });
    }
  }

  if ((mm = /^\/products\/(\d+)\/restore$/.exec(sub)) && m === 'POST') {
    await requirePerm('products.delete', 'products:delete');
    const id = +mm[1];
    const cur = await db.prepare('SELECT id FROM products WHERE id=?').bind(id).first();
    if (!cur) return bad('Không tìm thấy sản phẩm', 404);
    await db.prepare("UPDATE products SET deleted_at='', visible=1, status='selling' WHERE id=?").bind(id).run();
    await record('product.restore', String(id));
    return J({ ok: true, id, restored: true });
  }

  // =========================================================================
  // 2. PRODUCT GALLERY IMAGES
  // =========================================================================
  if ((mm = /^\/products\/(\d+)\/images$/.exec(sub))) {
    const id = +mm[1];
    const prod = await db.prepare('SELECT id,name,category_id,image FROM products WHERE id=?').bind(id).first<Row>();
    if (!prod) return bad('Không tìm thấy sản phẩm', 404);

    if (m === 'GET') {
      if (isAi) {
        if (!ctx.scopes.includes('products:read') && !ctx.scopes.includes('media:read')) {
          throw bad('AI Token thiếu quyền xem ảnh sản phẩm', 403);
        }
      } else if (!hasPerm(ctx.perms, 'products.read') && !hasPerm(ctx.perms, 'media.read')) {
        throw bad('Bạn không có quyền xem ảnh sản phẩm', 403);
      }
      return J((await db.prepare('SELECT * FROM product_images WHERE product_id=? ORDER BY sort,id').bind(id).all()).results);
    }

    if (m === 'POST') {
      await requirePerm('media.upload', 'media:write');
      const b = await body(req);
      const url = normImg(b.url);
      if (!url || !isImgUrl(url)) return bad('Ảnh phải là đường dẫn https, /assets/ hoặc tải từ thiết bị');
      const mx = await db.prepare('SELECT COALESCE(MAX(sort),0)+1 c FROM product_images WHERE product_id=?').bind(id).first<{ c: number }>();
      const sortVal = b.sort !== undefined ? n(b.sort) : mx?.c || 1;
      const altVal = s(b.alt, 200);
      const capVal = s(b.caption, 300);
      const res = await db
        .prepare('INSERT INTO product_images(product_id,url,sort,alt,caption) VALUES(?,?,?,?,?)')
        .bind(id, url, sortVal, altVal, capVal)
        .run();
      if (b.is_cover || !prod.image) {
        await db.prepare('UPDATE products SET image=? WHERE id=?').bind(url, id).run();
      }
      await ensureMediaRecords(
        db,
        [
          {
            url,
            alt: altVal || s(prod.name, 200),
            caption: capVal,
            category_id: prod.category_id ? Number(prod.category_id) : null,
            usage_type: 'product',
            is_owner_photo: 1,
          },
        ],
        actorLabel
      ).catch(() => 0);
      await record('image.add', `${id}:${res.meta?.last_row_id || ''}`);
      return J({ ok: true, id: res.meta?.last_row_id, url, is_cover: !!(b.is_cover || !prod.image) }, 201);
    }

    if (m === 'PUT') {
      await requirePerm('media.update', 'media:write');
      const b = await body(req);
      if (Array.isArray(b.image_ids) && b.image_ids.length) {
        const ids = b.image_ids.map((x: unknown) => n(x)).filter(Boolean);
        await db.batch(ids.map((imgId: number, idx: number) => db.prepare('UPDATE product_images SET sort=? WHERE id=? AND product_id=?').bind(idx, imgId, id)));
        const imgs = (await db.prepare('SELECT * FROM product_images WHERE product_id=? ORDER BY sort,id').bind(id).all<Row>()).results;
        await record('image.reorder', `${id}:${ids.length}`);
        return J({ ok: true, images: imgs });
      }
      if (Array.isArray(b.images)) {
        const list = b.images
          .slice(0, 30)
          .map((item: unknown, idx: number) => {
            const obj: Row = typeof item === 'string' ? { url: item } : (item as Row) || {};
            const url = normImg(obj.url);
            if (!url || !isImgUrl(url)) throw bad('URL ảnh không hợp lệ');
            return { url, alt: s(obj.alt, 200), caption: s(obj.caption, 300), sort: idx + 1, is_cover: !!obj.is_cover };
          });
        await db.prepare('DELETE FROM product_images WHERE product_id=?').bind(id).run();
        if (list.length) {
          await db.batch(
            list.map((x) =>
              db.prepare('INSERT INTO product_images(product_id,url,sort,alt,caption) VALUES(?,?,?,?,?)').bind(id, x.url, x.sort, x.alt, x.caption)
            )
          );
          const cover = list.find((x) => x.is_cover) || list[0];
          await db.prepare('UPDATE products SET image=? WHERE id=?').bind(cover.url, id).run();
          await ensureMediaRecords(
            db,
            list.map((x) => ({
              url: x.url,
              alt: x.alt || s(prod.name, 200),
              caption: x.caption,
              category_id: prod.category_id ? Number(prod.category_id) : null,
              usage_type: 'product',
              is_owner_photo: 1,
            })),
            actorLabel
          ).catch(() => 0);
        } else {
          await db.prepare("UPDATE products SET image='' WHERE id=?").bind(id).run();
        }
        const imgs = (await db.prepare('SELECT * FROM product_images WHERE product_id=? ORDER BY sort,id').bind(id).all<Row>()).results;
        await record('image.replace_gallery', `${id}:${imgs.length}`);
        return J({ ok: true, images: imgs });
      }
      return bad('Cần cung cấp image_ids để sắp xếp hoặc images để thay thế bộ ảnh');
    }
  }

  if ((mm = /^\/(?:products\/(\d+)\/)?images\/(\d+)$/.exec(sub))) {
    const reqProdId = mm[1] ? +mm[1] : 0;
    const imgId = +mm[2];
    const im = await db.prepare('SELECT * FROM product_images WHERE id=?').bind(imgId).first<Row>();
    if (!im || (reqProdId && im.product_id !== reqProdId)) return bad('Không tìm thấy ảnh sản phẩm', 404);

    if (m === 'GET') {
      if (isAi) {
        if (!ctx.scopes.includes('products:read') && !ctx.scopes.includes('media:read')) {
          throw bad('AI Token thiếu quyền xem ảnh sản phẩm', 403);
        }
      } else if (!hasPerm(ctx.perms, 'products.read') && !hasPerm(ctx.perms, 'media.read')) {
        throw bad('Bạn không có quyền xem ảnh sản phẩm', 403);
      }
      return J(im);
    }

    if (m === 'DELETE') {
      await requirePerm('media.delete', 'media:delete');
      const prod = await db.prepare('SELECT id,image FROM products WHERE id=?').bind(im.product_id).first<Row>();
      await db.prepare('DELETE FROM product_images WHERE id=?').bind(im.id).run();
      if (prod && prod.image === im.url) {
        const nextImg = await db.prepare('SELECT url FROM product_images WHERE product_id=? ORDER BY sort,id LIMIT 1').bind(im.product_id).first<Row>();
        await db.prepare('UPDATE products SET image=? WHERE id=?').bind(nextImg?.url || '', im.product_id).run();
      }
      await record('image.delete', String(im.id));
      return J({ ok: true });
    }

    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('media.update', 'media:write');
      const b = await body(req);
      if (b.action === 'cover' || b.is_cover === true) {
        await db.prepare('UPDATE products SET image=? WHERE id=?').bind(im.url, im.product_id).run();
        if (b.alt === undefined && b.caption === undefined && b.url === undefined && b.sort === undefined) {
          await record('image.cover', String(im.id));
          return J({ ok: true });
        }
      }
      if (b.action === 'up' || b.action === 'down') {
        const all = (
          await db.prepare('SELECT id FROM product_images WHERE product_id=? ORDER BY sort,id').bind(im.product_id).all<Row>()
        ).results.map((x) => x.id);
        const i = all.indexOf(im.id);
        const j = b.action === 'up' ? i - 1 : i + 1;
        if (j >= 0 && j < all.length) {
          [all[i], all[j]] = [all[j], all[i]];
          await db.batch(all.map((x, k) => db.prepare('UPDATE product_images SET sort=? WHERE id=?').bind(k, x)));
        }
        return J({ ok: true });
      }
      const nextUrl = b.url ? normImg(b.url) : im.url;
      if (!isImgUrl(nextUrl)) return bad('URL ảnh không hợp lệ');
      const nextSort = b.sort !== undefined ? n(b.sort) : im.sort;
      const nextAlt = b.alt !== undefined ? s(b.alt, 200) : im.alt || '';
      const nextCap = b.caption !== undefined ? s(b.caption, 300) : im.caption || '';
      await db.prepare('UPDATE product_images SET url=?, alt=?, caption=?, sort=? WHERE id=?').bind(nextUrl, nextAlt, nextCap, nextSort, im.id).run();
      if (b.url) {
        const prod = await db.prepare('SELECT name,category_id,image FROM products WHERE id=?').bind(im.product_id).first<Row>();
        if (prod && (prod.image === im.url || b.is_cover)) {
          await db.prepare('UPDATE products SET image=? WHERE id=?').bind(nextUrl, im.product_id).run();
        }
        await ensureMediaRecords(
          db,
          [
            {
              url: nextUrl,
              alt: nextAlt || s(prod?.name, 200),
              caption: nextCap,
              category_id: prod?.category_id ? Number(prod.category_id) : null,
              usage_type: 'product',
              is_owner_photo: 1,
            },
          ],
          actorLabel
        ).catch(() => 0);
      }
      await record('image.update', String(im.id));
      const updated = await db.prepare('SELECT * FROM product_images WHERE id=?').bind(im.id).first<Row>();
      return J({ ok: true, image: updated });
    }
  }

  // =========================================================================
  // 3. MEDIA LIBRARY
  // =========================================================================
  if (sub === '/media' && m === 'GET') {
    await requirePerm('media.read', 'media:read');
    await syncMissingProductImagesToMedia(db, actorLabel).catch(() => 0);
    const q = s(u.searchParams.get('q'), 80);
    const tag = s(u.searchParams.get('tag'), 50);
    const catId = n(u.searchParams.get('category_id'));
    const usageType = s(u.searchParams.get('usage_type'), 20);
    const ownerOnly = u.searchParams.get('owner_only') === '1';
    const pg = Math.max(1, n(u.searchParams.get('page')) || 1);
    const lim = Math.min(500, Math.max(1, n(u.searchParams.get('limit')) || 40));

    const w: string[] = [];
    const args: unknown[] = [];
    if (q) {
      w.push('(m.filename LIKE ? OR m.alt LIKE ? OR m.caption LIKE ? OR m.tags LIKE ? OR m.keywords LIKE ?)');
      const term = `%${q}%`;
      args.push(term, term, term, term, term);
    }
    if (catId > 0) {
      w.push('m.category_id=?');
      args.push(catId);
    }
    if (usageType && (MEDIA_USAGE_TYPES as readonly string[]).includes(usageType)) {
      w.push('m.usage_type=?');
      args.push(usageType);
    }
    if (tag) {
      w.push('(m.tags LIKE ? OR m.keywords LIKE ?)');
      const term = `%${tag}%`;
      args.push(term, term);
    }
    if (ownerOnly) {
      w.push('COALESCE(m.is_owner_photo,1)=1');
    }
    const whereSql = w.length ? 'WHERE ' + w.join(' AND ') : '';
    const total = (await db.prepare(`SELECT COUNT(*) c FROM media m ${whereSql}`).bind(...args).first<{ c: number }>())?.c || 0;
    const items = (
      await db
        .prepare(
          `SELECT m.*, c.name category_name FROM media m LEFT JOIN categories c ON c.id=m.category_id ${whereSql} ORDER BY COALESCE(m.is_owner_photo,1) DESC, m.id DESC LIMIT ? OFFSET ?`
        )
        .bind(...args, lim, (pg - 1) * lim)
        .all<Row>()
    ).results;
    return J({ items, total, page: pg, limit: lim });
  }

  if (sub === '/media/upload' && m === 'POST') {
    await requirePerm('media.upload', 'media:write');
    const uploaded = await handleMediaUpload(req, env, actorLabel);
    await record('media.upload', `${uploaded.filename} (${uploaded.storage})`);
    return J(uploaded, 201);
  }

  if ((mm = /^\/media\/(\d+)\/replace-image$/.exec(sub)) && m === 'POST') {
    await requirePerm('media.update', 'media:write');
    await requirePerm('media.upload', 'media:write');
    const id = +mm[1];
    const row = await db.prepare('SELECT m.*, c.name category_name FROM media m LEFT JOIN categories c ON c.id=m.category_id WHERE m.id=?').bind(id).first<Row>();
    if (!row) return bad('Không tìm thấy tệp ảnh', 404);
    const updated = await replaceMediaImageFile(req, env, row);
    await record('media.sharpen_replace', `${id}:${updated?.filename || ''}`);
    return J({ ok: true, media: updated });
  }

  if ((mm = /^\/media\/(\d+)$/.exec(sub))) {
    const id = +mm[1];
    const row = await db.prepare('SELECT m.*, c.name category_name FROM media m LEFT JOIN categories c ON c.id=m.category_id WHERE m.id=?').bind(id).first<Row>();
    if (!row) return bad('Không tìm thấy tệp ảnh', 404);
    if (m === 'GET') {
      await requirePerm('media.read', 'media:read');
      return J(row);
    }
    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('media.update', 'media:write');
      const b = await body(req);
      let nextCatId = row.category_id ?? null;
      if (b.category_id !== undefined) {
        const cid = n(b.category_id);
        if (cid > 0) {
          const catOk = await db.prepare('SELECT id FROM categories WHERE id=?').bind(cid).first();
          if (!catOk) return bad('Danh mục ảnh không tồn tại', 400);
          nextCatId = cid;
        } else {
          nextCatId = null;
        }
      }
      const nextUsage =
        b.usage_type !== undefined && (MEDIA_USAGE_TYPES as readonly string[]).includes(String(b.usage_type))
          ? String(b.usage_type)
          : row.usage_type || 'general';
      const nextOwner = b.is_owner_photo !== undefined ? (b.is_owner_photo ? 1 : 0) : row.is_owner_photo ?? 1;
      await db
        .prepare('UPDATE media SET alt=?, caption=?, category_id=?, tags=?, keywords=?, usage_type=?, is_owner_photo=? WHERE id=?')
        .bind(
          b.alt !== undefined ? s(b.alt, 200) : row.alt || '',
          b.caption !== undefined ? s(b.caption, 300) : row.caption || '',
          nextCatId,
          b.tags !== undefined ? cleanTags(b.tags) : row.tags || '',
          b.keywords !== undefined ? cleanTags(b.keywords) : row.keywords || '',
          nextUsage,
          nextOwner,
          id
        )
        .run();
      await record('media.update', String(id));
      const updated = await db
        .prepare('SELECT m.*, c.name category_name FROM media m LEFT JOIN categories c ON c.id=m.category_id WHERE m.id=?')
        .bind(id)
        .first<Row>();
      return J({ ok: true, media: updated });
    }
    if (m === 'DELETE') {
      await requirePerm('media.delete', 'media:delete');
      const usages = await findMediaUsages(db, String(row.url || ''));
      if (usages.length) {
        return bad(`Ảnh đang được sử dụng trong: ${usages.join(', ')}. Hãy gỡ liên kết trước khi xóa`, 409);
      }
      if (row.storage === 'imagekit' && row.external_id && env.IMAGEKIT_PRIVATE_KEY) {
        await fetch(`https://api.imagekit.io/v1/files/${encodeURIComponent(String(row.external_id))}`, {
          method: 'DELETE',
          headers: { authorization: 'Basic ' + btoa(`${env.IMAGEKIT_PRIVATE_KEY}:`) },
        }).catch(() => {});
      }
      await db.prepare('DELETE FROM media WHERE id=?').bind(id).run();
      await record('media.delete', String(id));
      return J({ ok: true });
    }
  }

  // =========================================================================
  // 4. PRODUCT CATEGORIES
  // =========================================================================
  if (sub === '/categories') {
    if (m === 'GET') {
      await requirePerm('categories.read', 'categories:read');
      return J(
        (
          await db
            .prepare(
              "SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id=c.id AND COALESCE(p.deleted_at,'')='') product_count FROM categories c ORDER BY c.sort, c.id"
            )
            .all<Row>()
        ).results.map((c) => ({ ...c, image: normImg(c.image, true) }))
      );
    }
    if (m === 'POST') {
      await requirePerm('categories.write', 'categories:write');
      const b = await body(req);
      const nm = s(b.name, 100);
      const sl = slugify(s(b.slug, 100) || nm);
      const img = normImg(b.image);
      if (!nm || !sl) return bad('Cần nhập tên và slug danh mục');
      if (!isImgUrl(img)) return bad('Ảnh danh mục không hợp lệ');
      const pid = n(b.parent_id) || null;
      if (pid) {
        const pCat = await db.prepare('SELECT id FROM categories WHERE id=?').bind(pid).first();
        if (!pCat) return bad('Danh mục cha không tồn tại', 400);
      }
      const dup = await db.prepare('SELECT id FROM categories WHERE slug=?').bind(sl).first();
      if (dup) return bad('Slug danh mục đã tồn tại', 409);
      try {
        const res = await db
          .prepare('INSERT INTO categories(name,slug,parent_id,description,image,sort,visible,seo_title,seo_desc,seo_content,seo_keywords) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
          .bind(
            nm,
            sl,
            pid,
            s(b.description, 500),
            img,
            n(b.sort),
            b.visible === undefined || b.visible ? 1 : 0,
            s(b.seo_title, 120),
            s(b.seo_desc, 300),
            s(b.seo_content, 12000),
            s(b.seo_keywords, 500)
          )
          .run();
        const newId = Number(res.meta?.last_row_id || 0);
        await record('category.create', sl);
        const created = await db.prepare('SELECT * FROM categories WHERE id=?').bind(newId).first<Row>();
        return J({ ok: true, id: newId, category: created }, 201);
      } catch (e) {
        if (isConflictErr(e)) return bad('Slug danh mục đã tồn tại', 409);
        throw e;
      }
    }
  }

  if ((mm = /^\/categories\/(\d+)$/.exec(sub))) {
    const id = +mm[1];
    if (m === 'GET') {
      await requirePerm('categories.read', 'categories:read');
      const row = await db
        .prepare(
          "SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id=c.id AND COALESCE(p.deleted_at,'')='') product_count FROM categories c WHERE c.id=?"
        )
        .bind(id)
        .first<Row>();
      return row ? J({ ...row, image: normImg(row.image, true) }) : bad('Không tìm thấy danh mục', 404);
    }
    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('categories.write', 'categories:write');
      const cur = await db.prepare('SELECT * FROM categories WHERE id=?').bind(id).first<Row>();
      if (!cur) return bad('Không tìm thấy danh mục', 404);
      const b = await body(req);
      const nm = s(b.name !== undefined ? b.name : cur.name, 100);
      const sl = slugify(s(b.slug !== undefined ? b.slug : cur.slug, 100) || nm);
      const pid = b.parent_id !== undefined ? n(b.parent_id) || null : cur.parent_id;
      if (pid === id) return bad('Danh mục không thể làm cha của chính nó');
      if (pid) {
        const pCat = await db.prepare('SELECT id FROM categories WHERE id=?').bind(pid).first();
        if (!pCat) return bad('Danh mục cha không tồn tại', 400);
      }
      const img = b.image !== undefined ? normImg(b.image) : cur.image || '';
      if (!nm || !sl) return bad('Cần nhập tên và slug danh mục');
      if (!isImgUrl(img)) return bad('Ảnh danh mục không hợp lệ');
      const dup = await db.prepare('SELECT id FROM categories WHERE slug=? AND id!=?').bind(sl, id).first();
      if (dup) return bad('Slug danh mục đã tồn tại', 409);
      try {
        await db
          .prepare('UPDATE categories SET name=?,slug=?,parent_id=?,description=?,image=?,sort=?,visible=?,seo_title=?,seo_desc=?,seo_content=?,seo_keywords=? WHERE id=?')
          .bind(
            nm,
            sl,
            pid,
            b.description !== undefined ? s(b.description, 500) : cur.description || '',
            img,
            b.sort !== undefined ? n(b.sort) : cur.sort,
            b.visible !== undefined ? (b.visible ? 1 : 0) : cur.visible,
            b.seo_title !== undefined ? s(b.seo_title, 120) : cur.seo_title || '',
            b.seo_desc !== undefined ? s(b.seo_desc, 300) : cur.seo_desc || '',
            b.seo_content !== undefined ? s(b.seo_content, 12000) : cur.seo_content || '',
            b.seo_keywords !== undefined ? s(b.seo_keywords, 500) : cur.seo_keywords || '',
            id
          )
          .run();
        await record('category.update', String(id));
        const updated = await db.prepare('SELECT * FROM categories WHERE id=?').bind(id).first<Row>();
        return J({ ok: true, category: updated });
      } catch (e) {
        if (isConflictErr(e)) return bad('Slug danh mục đã tồn tại', 409);
        throw e;
      }
    }
    if (m === 'DELETE') {
      await requirePerm('categories.delete', 'categories:delete');
      const cur = await db.prepare('SELECT id FROM categories WHERE id=?').bind(id).first();
      if (!cur) return bad('Không tìm thấy danh mục', 404);
      const c = await db.prepare("SELECT COUNT(*) c FROM products WHERE category_id=? AND COALESCE(deleted_at,'')=''").bind(id).first<{ c: number }>();
      if ((c?.c || 0) > 0) return bad(`Danh mục còn ${c!.c} sản phẩm, hãy chuyển sản phẩm sang danh mục khác trước khi xóa`, 409);
      const ch = await db.prepare('SELECT COUNT(*) c FROM categories WHERE parent_id=?').bind(id).first<{ c: number }>();
      if ((ch?.c || 0) > 0) return bad(`Danh mục đang có ${ch!.c} danh mục con, vui lòng chuyển danh mục con trước khi xóa`, 409);
      await db.prepare('UPDATE products SET category_id=NULL WHERE category_id=?').bind(id).run();
      await db.prepare('DELETE FROM categories WHERE id=?').bind(id).run();
      await record('category.delete', String(id));
      return J({ ok: true });
    }
  }

  if ((mm = /^\/categories\/(\d+)\/assign-products$/.exec(sub)) && m === 'POST') {
    await requirePerm('categories.write', 'categories:write');
    const id = +mm[1];
    const cat = await db.prepare('SELECT id FROM categories WHERE id=?').bind(id).first();
    if (!cat) return bad('Không tìm thấy danh mục', 404);
    const b = await body(req);
    const ids = Array.isArray(b.product_ids) ? Array.from(new Set(b.product_ids.map((x) => n(x)).filter(Boolean))).slice(0, 1000) : [];
    if (!ids.length) return bad('Cần cung cấp danh sách product_ids');
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      await db.batch(chunk.map((pid) => db.prepare('UPDATE products SET category_id=? WHERE id=?').bind(id, pid)));
    }
    await record('category.assign_products', `${id}:${ids.length}`);
    return J({ ok: true, assigned: ids.length });
  }

  // =========================================================================
  // 5. POST CATEGORIES
  // =========================================================================
  if (sub === '/post-categories') {
    if (m === 'GET') {
      await requirePerm('posts.read', ['post_categories:read', 'posts:read']);
      return J(
        (
          await db
            .prepare(
              "SELECT c.*, (SELECT COUNT(*) FROM posts p WHERE p.category_id=c.id AND COALESCE(p.deleted_at,'')='') post_count FROM post_categories c ORDER BY c.sort, c.id"
            )
            .all()
        ).results
      );
    }
    if (m === 'POST') {
      await requirePerm('posts.update', ['post_categories:write', 'posts:write']);
      const b = await body(req);
      const nm = s(b.name, 100);
      const sl = slugify(s(b.slug, 100) || nm);
      if (!nm || !sl) return bad('Cần nhập tên và slug chuyên mục bài viết');
      const dup = await db.prepare('SELECT id FROM post_categories WHERE slug=?').bind(sl).first();
      if (dup) return bad('Slug chuyên mục bài viết đã tồn tại', 409);
      try {
        const res = await db
          .prepare('INSERT INTO post_categories(name,slug,sort,active) VALUES(?,?,?,?)')
          .bind(nm, sl, n(b.sort), b.active === undefined || b.active ? 1 : 0)
          .run();
        const newId = Number(res.meta?.last_row_id || 0);
        await record('post_category.create', sl);
        const created = await db.prepare('SELECT * FROM post_categories WHERE id=?').bind(newId).first<Row>();
        return J({ ok: true, id: newId, category: created }, 201);
      } catch (e) {
        if (isConflictErr(e)) return bad('Slug chuyên mục bài viết đã tồn tại', 409);
        throw e;
      }
    }
  }

  if ((mm = /^\/post-categories\/(\d+)$/.exec(sub))) {
    const id = +mm[1];
    if (m === 'GET') {
      await requirePerm('posts.read', ['post_categories:read', 'posts:read']);
      const row = await db
        .prepare(
          "SELECT c.*, (SELECT COUNT(*) FROM posts p WHERE p.category_id=c.id AND COALESCE(p.deleted_at,'')='') post_count FROM post_categories c WHERE c.id=?"
        )
        .bind(id)
        .first<Row>();
      return row ? J(row) : bad('Không tìm thấy chuyên mục bài viết', 404);
    }
    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('posts.update', ['post_categories:write', 'posts:write']);
      const cur = await db.prepare('SELECT * FROM post_categories WHERE id=?').bind(id).first<Row>();
      if (!cur) return bad('Không tìm thấy chuyên mục bài viết', 404);
      const b = await body(req);
      const nm = s(b.name !== undefined ? b.name : cur.name, 100);
      const sl = slugify(s(b.slug !== undefined ? b.slug : cur.slug, 100) || nm);
      if (!nm || !sl) return bad('Cần nhập tên và slug chuyên mục bài viết');
      const dup = await db.prepare('SELECT id FROM post_categories WHERE slug=? AND id!=?').bind(sl, id).first();
      if (dup) return bad('Slug chuyên mục bài viết đã tồn tại', 409);
      try {
        await db
          .prepare('UPDATE post_categories SET name=?,slug=?,sort=?,active=? WHERE id=?')
          .bind(nm, sl, b.sort !== undefined ? n(b.sort) : cur.sort, b.active !== undefined ? (b.active ? 1 : 0) : cur.active, id)
          .run();
        await record('post_category.update', String(id));
        const updated = await db.prepare('SELECT * FROM post_categories WHERE id=?').bind(id).first<Row>();
        return J({ ok: true, category: updated });
      } catch (e) {
        if (isConflictErr(e)) return bad('Slug chuyên mục bài viết đã tồn tại', 409);
        throw e;
      }
    }
    if (m === 'DELETE') {
      await requirePerm('posts.delete', ['post_categories:delete', 'posts:delete']);
      const cur = await db.prepare('SELECT id FROM post_categories WHERE id=?').bind(id).first();
      if (!cur) return bad('Không tìm thấy chuyên mục bài viết', 404);
      const c = await db.prepare("SELECT COUNT(*) c FROM posts WHERE category_id=? AND COALESCE(deleted_at,'')=''").bind(id).first<{ c: number }>();
      if ((c?.c || 0) > 0) return bad(`Chuyên mục còn ${c!.c} bài viết, hãy chuyển bài viết sang chuyên mục khác trước khi xóa`, 409);
      await db.prepare('UPDATE posts SET category_id=NULL WHERE category_id=?').bind(id).run();
      await db.prepare('DELETE FROM post_categories WHERE id=?').bind(id).run();
      await record('post_category.delete', String(id));
      return J({ ok: true });
    }
  }

  if ((mm = /^\/post-categories\/(\d+)\/assign-posts$/.exec(sub)) && m === 'POST') {
    await requirePerm('posts.update', ['post_categories:write', 'posts:write']);
    const id = +mm[1];
    const cat = await db.prepare('SELECT id FROM post_categories WHERE id=?').bind(id).first();
    if (!cat) return bad('Không tìm thấy chuyên mục bài viết', 404);
    const b = await body(req);
    const ids = Array.isArray(b.post_ids) ? b.post_ids.map((x) => n(x)).filter(Boolean).slice(0, 200) : [];
    if (!ids.length) return bad('Cần cung cấp danh sách post_ids');
    await db.batch(ids.map((pid) => db.prepare('UPDATE posts SET category_id=? WHERE id=?').bind(id, pid)));
    await record('post_category.assign_posts', `${id}:${ids.length}`);
    return J({ ok: true, assigned: ids.length });
  }

  // =========================================================================
  // 6. POSTS
  // =========================================================================
  if (sub === '/posts') {
    if (m === 'GET') {
      await requirePerm('posts.read', 'posts:read');
      const hasPaging = u.searchParams.has('page') || u.searchParams.has('paginated') || u.searchParams.has('limit');
      const res = await listPostsQuery(db, u.searchParams);
      if (!isAi && !hasPaging) return J(res.items);
      return J(res);
    }
    if (m === 'POST') {
      await requirePerm('posts.create', 'posts:write');
      const o = cleanPostInput(await body(req), canPublish);
      if (o.category_id) {
        const pc = await db.prepare('SELECT id FROM post_categories WHERE id=?').bind(o.category_id).first();
        if (!pc) return bad('Chuyên mục bài viết không tồn tại', 400);
      }
      const dup = await db.prepare('SELECT id FROM posts WHERE slug=?').bind(o.slug).first();
      if (dup) return bad('Slug bài viết đã tồn tại', 409);

      let res;
      try {
        res = await db.prepare(`INSERT INTO posts(${PO.join(',')}) VALUES(${PO.map(() => '?').join(',')})`).bind(...PO.map((k) => o[k])).run();
      } catch (e) {
        if (isConflictErr(e)) return bad('Slug bài viết đã tồn tại', 409);
        throw e;
      }
      const id = Number(res.meta?.last_row_id || 0);
      await record('post.create', o.slug);
      const created = await db.prepare('SELECT * FROM posts WHERE id=?').bind(id).first<Row>();
      return J({ ok: true, id, post: created || { id, ...o } }, 201);
    }
  }

  if ((mm = /^\/posts\/(\d+)$/.exec(sub))) {
    const id = +mm[1];
    if (m === 'GET') {
      await requirePerm('posts.read', 'posts:read');
      const row = await db.prepare('SELECT * FROM posts WHERE id=?').bind(id).first<Row>();
      return row ? J(row) : bad('Không tìm thấy bài viết', 404);
    }
    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('posts.update', 'posts:write');
      const cur = await db.prepare('SELECT * FROM posts WHERE id=?').bind(id).first<Row>();
      if (!cur) return bad('Không tìm thấy bài viết', 404);
      const raw = await body(req);
      const merged = m === 'PATCH' ? { ...cur, ...raw } : raw;
      const stayingPublished = cur.status === 'published' && merged.status === 'published';
      const fallbackPubDate = String(cur.published_at || cur.created_at || '');
      const o = cleanPostInput(merged, stayingPublished ? true : canPublish, fallbackPubDate);
      if (cur.status !== 'published' && o.status === 'published' && !canPublish) {
        return bad('Bạn không có quyền xuất bản bài viết', 403);
      }
      if (o.category_id) {
        const pc = await db.prepare('SELECT id FROM post_categories WHERE id=?').bind(o.category_id).first();
        if (!pc) return bad('Chuyên mục bài viết không tồn tại', 400);
      }
      const dup = await db.prepare('SELECT id FROM posts WHERE slug=? AND id!=?').bind(o.slug, id).first();
      if (dup) return bad('Slug bài viết đã tồn tại', 409);

      try {
        await db.prepare(`UPDATE posts SET ${PO.map((k) => k + '=?').join(',')} WHERE id=?`).bind(...PO.map((k) => o[k]), id).run();
      } catch (e) {
        if (isConflictErr(e)) return bad('Slug bài viết đã tồn tại', 409);
        throw e;
      }
      await record('post.update', String(id));
      const updated = await db.prepare('SELECT * FROM posts WHERE id=?').bind(id).first<Row>();
      return J({ ok: true, post: updated || { id, ...o } });
    }
    if (m === 'DELETE') {
      await requirePerm('posts.delete', 'posts:delete');
      const cur = await db.prepare('SELECT id FROM posts WHERE id=?').bind(id).first();
      if (!cur) return bad('Không tìm thấy bài viết', 404);
      if (u.searchParams.get('hard') === '1') {
        await db.prepare('DELETE FROM posts WHERE id=?').bind(id).run();
        await record('post.hard_delete', String(id));
        return J({ ok: true, hard_deleted: true });
      }
      await db.prepare("UPDATE posts SET deleted_at=?, status='draft' WHERE id=?").bind(nowVN(), id).run();
      await record('post.soft_delete', String(id));
      return J({ ok: true, soft_deleted: true });
    }
  }

  if ((mm = /^\/posts\/(\d+)\/(publish|unpublish|restore)$/.exec(sub)) && m === 'POST') {
    const id = +mm[1];
    const op = mm[2];
    const cur = await db.prepare('SELECT id,status FROM posts WHERE id=?').bind(id).first<Row>();
    if (!cur) return bad('Không tìm thấy bài viết', 404);
    if (op === 'restore') {
      await requirePerm('posts.delete', 'posts:delete');
      await db.prepare("UPDATE posts SET deleted_at='' WHERE id=?").bind(id).run();
      await record('post.restore', String(id));
      return J({ ok: true, id, restored: true });
    }
    await requirePerm('posts.publish', 'posts:publish');
    const nextStatus = op === 'publish' ? 'published' : 'draft';
    await db.prepare("UPDATE posts SET status=?, deleted_at='' WHERE id=?").bind(nextStatus, id).run();
    await record('post.' + op, String(id));
    return J({ ok: true, id, status: nextStatus });
  }

  // =========================================================================
  // 7. BANNERS
  // =========================================================================
  if (sub === '/banners') {
    if (m === 'GET') {
      await requirePerm('banners.read', 'banners:read');
      return J((await db.prepare('SELECT * FROM banners ORDER BY sort, id').all()).results);
    }
    if (m === 'POST') {
      await requirePerm('banners.write', 'banners:write');
      const b = await body(req);
      const title = s(b.title, 200);
      const img = normImg(b.image, true);
      if (!title || !img) return bad('Cần nhập tiêu đề và đường dẫn ảnh banner');
      if (!isImgUrl(img)) return bad('Ảnh banner phải là đường dẫn https hoặc /assets/');
      const res = await db
        .prepare('INSERT INTO banners(title,subtitle,image,link,btn,sort,active) VALUES(?,?,?,?,?,?,?)')
        .bind(title, s(b.subtitle, 400), img, s(b.link, 300), s(b.btn, 80), n(b.sort), b.active === undefined || b.active ? 1 : 0)
        .run();
      const newId = Number(res.meta?.last_row_id || 0);
      await record('banner.create', title);
      const created = await db.prepare('SELECT * FROM banners WHERE id=?').bind(newId).first<Row>();
      return J({ ok: true, id: newId, banner: created }, 201);
    }
  }

  if ((mm = /^\/banners\/(\d+)$/.exec(sub))) {
    const id = +mm[1];
    if (m === 'GET') {
      await requirePerm('banners.read', 'banners:read');
      const row = await db.prepare('SELECT * FROM banners WHERE id=?').bind(id).first<Row>();
      return row ? J(row) : bad('Không tìm thấy banner', 404);
    }
    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('banners.write', 'banners:write');
      const cur = await db.prepare('SELECT * FROM banners WHERE id=?').bind(id).first<Row>();
      if (!cur) return bad('Không tìm thấy banner', 404);
      const b = await body(req);
      const title = s(b.title !== undefined ? b.title : cur.title, 200);
      const img = b.image !== undefined ? normImg(b.image, true) : cur.image;
      if (!title || !img) return bad('Cần nhập tiêu đề và ảnh banner');
      if (!isImgUrl(img)) return bad('Ảnh banner không hợp lệ');
      await db
        .prepare('UPDATE banners SET title=?,subtitle=?,image=?,link=?,btn=?,sort=?,active=? WHERE id=?')
        .bind(
          title,
          b.subtitle !== undefined ? s(b.subtitle, 400) : cur.subtitle || '',
          img,
          b.link !== undefined ? s(b.link, 300) : cur.link || '',
          b.btn !== undefined ? s(b.btn, 80) : cur.btn || '',
          b.sort !== undefined ? n(b.sort) : cur.sort,
          b.active !== undefined ? (b.active ? 1 : 0) : cur.active,
          id
        )
        .run();
      await record('banner.update', String(id));
      const updated = await db.prepare('SELECT * FROM banners WHERE id=?').bind(id).first<Row>();
      return J({ ok: true, banner: updated });
    }
    if (m === 'DELETE') {
      await requirePerm('banners.write', 'banners:write');
      const cur = await db.prepare('SELECT id FROM banners WHERE id=?').bind(id).first();
      if (!cur) return bad('Không tìm thấy banner', 404);
      await db.prepare('DELETE FROM banners WHERE id=?').bind(id).run();
      await record('banner.delete', String(id));
      return J({ ok: true });
    }
  }

  // =========================================================================
  // 8. PARTNERS
  // =========================================================================
  if (sub === '/partners') {
    if (m === 'GET') {
      await requirePerm('partners.read', 'partners:read');
      await reindexPartnersSort(db);
      return J((await db.prepare('SELECT * FROM partners ORDER BY sort, id').all()).results);
    }
    if (m === 'POST') {
      await requirePerm('partners.write', 'partners:write');
      const b = await body(req);
      const name = s(b.name, 200);
      const logo = normImg(b.logo, true);
      if (!name || !logo) return bad('Cần nhập tên và logo đối tác');
      if (!isImgUrl(logo)) return bad('Logo đối tác phải là đường dẫn https hoặc /assets/');
      const res = await db
        .prepare('INSERT INTO partners(name,logo,link,sort,active) VALUES(?,?,?,?,?)')
        .bind(name, logo, s(b.link, 300), n(b.sort), b.active === undefined || b.active ? 1 : 0)
        .run();
      const newId = Number(res.meta?.last_row_id || 0);
      if (newId > 0) await reorderPartnersSort(db, newId, n(b.sort));
      await record('partner.create', name);
      const created = await db.prepare('SELECT * FROM partners WHERE id=?').bind(newId).first<Row>();
      return J({ ok: true, id: newId, partner: created }, 201);
    }
  }

  if (sub === '/partners/bulk-delete' && m === 'POST') {
    await requirePerm('partners.write', 'partners:write');
    const b = await body(req);
    if (b.all) {
      if (b.confirm_all !== true) return bad('Thao tác xóa toàn bộ đối tác yêu cầu xác nhận đầy đủ', 400);
      const res = await db.prepare('DELETE FROM partners').run();
      const count = Number(res.meta?.changes || 0);
      await record('partner.bulk_delete', `all=1,count=${count}`);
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
    await record('partner.bulk_delete', `ids=${ids.length},count=${count}`);
    return J({ ok: true, count });
  }

  if ((mm = /^\/partners\/(\d+)$/.exec(sub))) {
    const id = +mm[1];
    if (m === 'GET') {
      await requirePerm('partners.read', 'partners:read');
      const row = await db.prepare('SELECT * FROM partners WHERE id=?').bind(id).first<Row>();
      return row ? J(row) : bad('Không tìm thấy đối tác', 404);
    }
    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('partners.write', 'partners:write');
      const cur = await db.prepare('SELECT * FROM partners WHERE id=?').bind(id).first<Row>();
      if (!cur) return bad('Không tìm thấy đối tác', 404);
      const b = await body(req);
      const name = s(b.name !== undefined ? b.name : cur.name, 200);
      const logo = b.logo !== undefined ? normImg(b.logo, true) : cur.logo;
      if (!name || !logo) return bad('Cần nhập tên và logo đối tác');
      if (!isImgUrl(logo)) return bad('Logo đối tác không hợp lệ');
      await db
        .prepare('UPDATE partners SET name=?,logo=?,link=?,sort=?,active=? WHERE id=?')
        .bind(
          name,
          logo,
          b.link !== undefined ? s(b.link, 300) : cur.link || '',
          b.sort !== undefined ? n(b.sort) : cur.sort,
          b.active !== undefined ? (b.active ? 1 : 0) : cur.active,
          id
        )
        .run();
      if (b.sort !== undefined) await reorderPartnersSort(db, id, n(b.sort));
      else await reindexPartnersSort(db);
      await record('partner.update', String(id));
      const updated = await db.prepare('SELECT * FROM partners WHERE id=?').bind(id).first<Row>();
      return J({ ok: true, partner: updated });
    }
    if (m === 'DELETE') {
      await requirePerm('partners.write', 'partners:write');
      const cur = await db.prepare('SELECT id FROM partners WHERE id=?').bind(id).first();
      if (!cur) return bad('Không tìm thấy đối tác', 404);
      await db.prepare('DELETE FROM partners WHERE id=?').bind(id).run();
      await reindexPartnersSort(db);
      await record('partner.delete', String(id));
      return J({ ok: true });
    }
  }

  // =========================================================================
  // 9. PROMOTIONS
  // =========================================================================
  if (sub === '/promotions') {
    if (m === 'GET') {
      await requirePerm('promotions.read', 'promotions:read');
      await deactivateExpiredPromotions(db);
      return J((await db.prepare('SELECT * FROM promotions ORDER BY id DESC').all()).results);
    }
    if (m === 'POST') {
      await requirePerm('promotions.write', 'promotions:write');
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
      const cid = n(b.category_id) || null;
      if (cid) {
        const cat = await db.prepare('SELECT id FROM categories WHERE id=?').bind(cid).first();
        if (!cat) return bad('Danh mục áp dụng khuyến mãi không tồn tại', 400);
      }
      const isExp = Boolean(eCmp && eCmp < nowVN());
      const active = isExp ? 0 : (b.active === undefined || b.active ? 1 : 0);
      const res = await db
        .prepare('INSERT INTO promotions(name,discount_type,percent,discount_amount,category_id,starts,ends,active) VALUES(?,?,?,?,?,?,?,?)')
        .bind(nm, dtype, pc, amt, cid, starts, ends, active)
        .run();
      const newId = Number(res.meta?.last_row_id || 0);
      await record('promo.create', nm);
      const created = await db.prepare('SELECT * FROM promotions WHERE id=?').bind(newId).first<Row>();
      return J({ ok: true, id: newId, promotion: created }, 201);
    }
  }

  if ((mm = /^\/promotions\/(\d+)$/.exec(sub))) {
    const id = +mm[1];
    if (m === 'GET') {
      await requirePerm('promotions.read', 'promotions:read');
      await deactivateExpiredPromotions(db);
      const row = await db.prepare('SELECT * FROM promotions WHERE id=?').bind(id).first<Row>();
      return row ? J(row) : bad('Không tìm thấy khuyến mãi', 404);
    }
    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('promotions.write', 'promotions:write');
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
      if (cid) {
        const cat = await db.prepare('SELECT id FROM categories WHERE id=?').bind(cid).first();
        if (!cat) return bad('Danh mục áp dụng khuyến mãi không tồn tại', 400);
      }
      const isExp = Boolean(eCmp && eCmp < nowVN());
      if (isExp && b.active !== undefined && Boolean(b.active)) {
        return bad('Chương trình khuyến mãi đã hết hạn, vui lòng gia hạn thời gian kết thúc trước khi bật lại.', 400);
      }
      const active = isExp ? 0 : (b.active !== undefined ? (b.active ? 1 : 0) : cur.active);
      await db
        .prepare('UPDATE promotions SET name=?,discount_type=?,percent=?,discount_amount=?,category_id=?,starts=?,ends=?,active=? WHERE id=?')
        .bind(nm, dtype, pc, amt, cid, starts, ends, active, id)
        .run();
      await record('promo.update', String(id));
      const updated = await db.prepare('SELECT * FROM promotions WHERE id=?').bind(id).first<Row>();
      return J({ ok: true, promotion: updated });
    }
    if (m === 'DELETE') {
      await requirePerm('promotions.write', 'promotions:write');
      const cur = await db.prepare('SELECT id FROM promotions WHERE id=?').bind(id).first();
      if (!cur) return bad('Không tìm thấy khuyến mãi', 404);
      await db.prepare('DELETE FROM promotions WHERE id=?').bind(id).run();
      await record('promo.delete', String(id));
      return J({ ok: true });
    }
  }

  // =========================================================================
  // 10. STOREFRONT SETTINGS (BRAND, CONTACT, POLICIES)
  // =========================================================================
  if (sub === '/settings') {
    const ALLOWED_KEYS = [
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
    if (m === 'GET') {
      await requirePerm('settings.read', 'settings:read');
      const r = await db.prepare('SELECT k,v FROM settings').all<Row>();
      return J(Object.fromEntries(r.results.map((x) => [x.k, x.v])));
    }
    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('settings.write', 'settings:write');
      const b = await body(req);
      const updates = ALLOWED_KEYS.filter((k) => k in b);
      if (!updates.length) return bad('Không có trường cấu hình hợp lệ để cập nhật');
      if ('bank_qr' in b) {
        const qrVal = normImg(b.bank_qr, true);
        if (!isImgUrl(qrVal)) return bad('Ảnh mã QR thanh toán không hợp lệ');
      }
      await db.batch(
        updates.map((k) => {
          const val = k === 'bank_qr' ? normImg(b[k], true) : s(b[k], 1000);
          return db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, val);
        })
      );
      await record('settings.update', updates.join(','));
      const r = await db.prepare('SELECT k,v FROM settings').all<Row>();
      return J({ ok: true, settings: Object.fromEntries(r.results.map((x) => [x.k, x.v])) });
    }
  }

  // =========================================================================
  // 11. READ-ONLY ORDERS SUMMARY (NO PII)
  // =========================================================================
  if (sub === '/orders/summary' && m === 'GET') {
    await requirePerm('orders.read', 'orders:stats');
    const summary = await getOrdersSummary(db);
    if (isAi) await logApi(env, 'ai', actorLabel, m, p, 'orders.summary', 200, ctx.ip, 'Aggregate stats');
    return J(summary);
  }

  return null;
}
