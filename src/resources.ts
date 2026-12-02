import { hasPerm } from './rbac';
import type { AuthCtx, D1Database, Env, Row } from './types';
import {
  bad,
  body,
  cleanPostInput,
  cleanProduct,
  handleMediaUpload,
  hydrateProduct,
  isConflictErr,
  isImgUrl,
  J,
  log,
  logApi,
  n,
  normImg,
  nowVN,
  parseSpecs,
  PF,
  PO,
  s,
  slugify,
} from './utils';

async function listProductsQuery(db: D1Database, q: URLSearchParams, includeHidden: boolean) {
  const w: string[] = [];
  const a: unknown[] = [];
  const delMode = q.get('deleted');
  if (delMode === '1' || delMode === 'only') w.push("COALESCE(deleted_at,'')!=''");
  else if (delMode !== 'all') w.push("COALESCE(deleted_at,'')=''");

  if (!includeHidden) w.push('visible=1');
  if (q.get('category_id') || q.get('cat')) {
    w.push('category_id=?');
    a.push(n(q.get('category_id') || q.get('cat')));
  }
  if (q.get('status') && ['selling', 'hidden', 'out_of_stock'].includes(q.get('status')!)) {
    w.push('status=?');
    a.push(q.get('status'));
  }
  if (q.get('price_mode') === 'fixed' || q.get('price_mode') === 'contact') {
    w.push('price_mode=?');
    a.push(q.get('price_mode'));
  }
  if (q.get('q')) {
    const term = '%' + s(q.get('q'), 80) + '%';
    w.push('(name LIKE ? OR code LIKE ? OR slug LIKE ?)');
    a.push(term, term, term);
  }
  const whereSql = w.length ? 'WHERE ' + w.join(' AND ') : '';
  const totalRow = await db.prepare(`SELECT COUNT(*) c FROM products ${whereSql}`).bind(...a).first<{ c: number }>();
  const total = totalRow?.c || 0;
  const pg = Math.max(1, n(q.get('page')) || 1);
  const lim = Math.min(100, Math.max(1, n(q.get('limit')) || 20));
  const rows = (
    await db
      .prepare(`SELECT * FROM products ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .bind(...a, lim, (pg - 1) * lim)
      .all<Row>()
  ).results;
  return { items: rows.map(hydrateProduct), total, page: pg, limit: lim };
}

async function listPostsQuery(db: D1Database, q: URLSearchParams) {
  const w: string[] = [];
  const a: unknown[] = [];
  const delMode = q.get('deleted');
  if (delMode === '1' || delMode === 'only') w.push("COALESCE(deleted_at,'')!=''");
  else if (delMode !== 'all') w.push("COALESCE(deleted_at,'')=''");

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
  ).results;
  return { items, total, page: pg, limit: lim };
}

async function getOrdersSummary(db: D1Database) {
  const q = async (sql: string) => (await db.prepare(sql).first<{ c: number }>())?.c || 0;
  const top = (
    await db
      .prepare(
        "SELECT oi.product_id, oi.name, SUM(oi.qty) qty, SUM(oi.unit_price*oi.qty) revenue FROM order_items oi JOIN orders o ON o.code=oi.order_code WHERE o.status!='cancelled' GROUP BY oi.product_id, oi.name ORDER BY qty DESC LIMIT 10"
      )
      .all<Row>()
  ).results;
  const byDay = (
    await db
      .prepare(
        "SELECT substr(created_at,1,10) day, COUNT(*) orders, COALESCE(SUM(CASE WHEN status='done' THEN total ELSE 0 END),0) revenue FROM orders GROUP BY substr(created_at,1,10) ORDER BY day DESC LIMIT 14"
      )
      .all<Row>()
  ).results;
  return {
    total_orders: await q('SELECT COUNT(*) c FROM orders'),
    pending: await q("SELECT COUNT(*) c FROM orders WHERE status='pending'"),
    confirmed: await q("SELECT COUNT(*) c FROM orders WHERE status='confirmed'"),
    preparing: await q("SELECT COUNT(*) c FROM orders WHERE status='preparing'"),
    shipping: await q("SELECT COUNT(*) c FROM orders WHERE status='shipping'"),
    done: await q("SELECT COUNT(*) c FROM orders WHERE status='done'"),
    cancelled: await q("SELECT COUNT(*) c FROM orders WHERE status='cancelled'"),
    revenue_done: await q("SELECT COALESCE(SUM(total),0) c FROM orders WHERE status='done'"),
    consultations_new: await q("SELECT COUNT(*) c FROM consultations WHERE status='new'"),
    top_products: top,
    daily_trend: byDay,
  };
}

async function findMediaUsages(db: D1Database, url: string): Promise<string[]> {
  const base = url.split('?')[0];
  const like = `%${base}%`;
  const usedIn: string[] = [];
  const check = async (label: string, sql: string, ...args: unknown[]) => {
    const r = await db.prepare(sql).bind(...args).first<{ c: number }>();
    if ((r?.c || 0) > 0) usedIn.push(label);
  };
  await check('sản phẩm', "SELECT COUNT(*) c FROM products WHERE image=? OR image LIKE ?", url, like);
  await check('gallery sản phẩm', "SELECT COUNT(*) c FROM product_images WHERE url=? OR url LIKE ?", url, like);
  await check('bài viết', "SELECT COUNT(*) c FROM posts WHERE image=? OR image LIKE ? OR images LIKE ?", url, like, like);
  await check('danh mục sản phẩm', "SELECT COUNT(*) c FROM categories WHERE image=? OR image LIKE ?", url, like);
  await check('banner', "SELECT COUNT(*) c FROM banners WHERE image=? OR image LIKE ?", url, like);
  await check('đối tác', "SELECT COUNT(*) c FROM partners WHERE logo=? OR logo LIKE ?", url, like);
  return usedIn;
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

  const requirePerm = async (adminPerm: string, aiScope: string) => {
    if (isAi) {
      if (!ctx.scopes.includes(aiScope)) {
        await logApi(env, 'ai', actorLabel, m, p, aiScope, 403, ctx.ip, 'Forbidden scope');
        throw bad(`AI Token không có quyền: ${aiScope}`, 403);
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
      const hasPagingOrFilter =
        u.searchParams.has('page') ||
        u.searchParams.has('paginated') ||
        u.searchParams.has('limit') ||
        u.searchParams.has('q') ||
        u.searchParams.has('category_id') ||
        u.searchParams.has('cat') ||
        u.searchParams.has('status') ||
        u.searchParams.has('price_mode') ||
        u.searchParams.has('deleted');
      if (!isAi && !hasPagingOrFilter) {
        return J((await db.prepare("SELECT * FROM products WHERE COALESCE(deleted_at,'')='' ORDER BY id DESC").all<Row>()).results.map(hydrateProduct));
      }
      return J(await listProductsQuery(db, u.searchParams, true));
    }
    if (m === 'POST') {
      await requirePerm('products.create', 'products:write');
      const o = cleanProduct(await body(req));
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
      if (o.image && id) {
        await db.prepare('INSERT INTO product_images(product_id,url,sort) VALUES(?,?,1)').bind(id, o.image).run();
      }
      await record('product.create', o.code);
      const created = await db.prepare('SELECT * FROM products WHERE id=?').bind(id).first<Row>();
      return J({ ok: true, id, product: hydrateProduct(created || { id, ...o }) }, 201);
    }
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
    const prod = await db.prepare('SELECT id,image FROM products WHERE id=?').bind(id).first<Row>();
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
      const res = await db
        .prepare('INSERT INTO product_images(product_id,url,sort,alt,caption) VALUES(?,?,?,?,?)')
        .bind(id, url, sortVal, s(b.alt, 200), s(b.caption, 300))
        .run();
      if (b.is_cover || !prod.image) {
        await db.prepare('UPDATE products SET image=? WHERE id=?').bind(url, id).run();
      }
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
        const prod = await db.prepare('SELECT image FROM products WHERE id=?').bind(im.product_id).first<Row>();
        if (prod && (prod.image === im.url || b.is_cover)) {
          await db.prepare('UPDATE products SET image=? WHERE id=?').bind(nextUrl, im.product_id).run();
        }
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
    const q = s(u.searchParams.get('q'), 80);
    const pg = Math.max(1, n(u.searchParams.get('page')) || 1);
    const lim = Math.min(100, Math.max(1, n(u.searchParams.get('limit')) || 40));
    const where = q ? 'WHERE filename LIKE ? OR alt LIKE ? OR caption LIKE ?' : '';
    const args = q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [];
    const total = (await db.prepare(`SELECT COUNT(*) c FROM media ${where}`).bind(...args).first<{ c: number }>())?.c || 0;
    const items = (
      await db
        .prepare(`SELECT * FROM media ${where} ORDER BY id DESC LIMIT ? OFFSET ?`)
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

  if ((mm = /^\/media\/(\d+)$/.exec(sub))) {
    const id = +mm[1];
    const row = await db.prepare('SELECT * FROM media WHERE id=?').bind(id).first<Row>();
    if (!row) return bad('Không tìm thấy tệp ảnh', 404);
    if (m === 'GET') {
      await requirePerm('media.read', 'media:read');
      return J(row);
    }
    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('media.update', 'media:write');
      const b = await body(req);
      await db
        .prepare('UPDATE media SET alt=?, caption=? WHERE id=?')
        .bind(b.alt !== undefined ? s(b.alt, 200) : row.alt, b.caption !== undefined ? s(b.caption, 300) : row.caption, id)
        .run();
      await record('media.update', String(id));
      const updated = await db.prepare('SELECT * FROM media WHERE id=?').bind(id).first<Row>();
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
            .all()
        ).results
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
          .prepare('INSERT INTO categories(name,slug,parent_id,description,image,sort,visible,seo_title,seo_desc) VALUES(?,?,?,?,?,?,?,?,?)')
          .bind(nm, sl, pid, s(b.description, 500), img, n(b.sort), b.visible === undefined || b.visible ? 1 : 0, s(b.seo_title, 120), s(b.seo_desc, 300))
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
      return row ? J(row) : bad('Không tìm thấy danh mục', 404);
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
          .prepare('UPDATE categories SET name=?,slug=?,parent_id=?,description=?,image=?,sort=?,visible=?,seo_title=?,seo_desc=? WHERE id=?')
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
    const ids = Array.isArray(b.product_ids) ? b.product_ids.map((x) => n(x)).filter(Boolean).slice(0, 200) : [];
    if (!ids.length) return bad('Cần cung cấp danh sách product_ids');
    await db.batch(ids.map((pid) => db.prepare('UPDATE products SET category_id=? WHERE id=?').bind(id, pid)));
    await record('category.assign_products', `${id}:${ids.length}`);
    return J({ ok: true, assigned: ids.length });
  }

  // =========================================================================
  // 5. POST CATEGORIES
  // =========================================================================
  if (sub === '/post-categories') {
    if (m === 'GET') {
      await requirePerm('posts.read', 'posts:read');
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
      await requirePerm('posts.update', 'posts:write');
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
      await requirePerm('posts.read', 'posts:read');
      const row = await db
        .prepare(
          "SELECT c.*, (SELECT COUNT(*) FROM posts p WHERE p.category_id=c.id AND COALESCE(p.deleted_at,'')='') post_count FROM post_categories c WHERE c.id=?"
        )
        .bind(id)
        .first<Row>();
      return row ? J(row) : bad('Không tìm thấy chuyên mục bài viết', 404);
    }
    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('posts.update', 'posts:write');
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
      await requirePerm('posts.delete', 'posts:delete');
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
    await requirePerm('posts.update', 'posts:write');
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
      const o = cleanPostInput(merged, stayingPublished ? true : canPublish);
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
  // 7. READ-ONLY ORDERS SUMMARY (NO PII)
  // =========================================================================
  if (sub === '/orders/summary' && m === 'GET') {
    await requirePerm('orders.read', 'orders:stats');
    const summary = await getOrdersSummary(db);
    if (isAi) await logApi(env, 'ai', actorLabel, m, p, 'orders.summary', 200, ctx.ip, 'Aggregate stats');
    return J(summary);
  }

  return null;
}
