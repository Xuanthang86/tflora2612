import { AI_SCOPES, hasPerm, resolveUserPerms } from './rbac';
import type { D1Database, D1PreparedStatement, Env, Row } from './types';

export const IDLE_MS = 40 * 60 * 1000;

export const J = (d: unknown, s = 200, h: Record<string, string> = {}) =>
  new Response(JSON.stringify(d), {
    status: s,
    headers: { 'content-type': 'application/json; charset=utf-8', ...h },
  });

export const bad = (m: string, s = 400) => J({ error: m }, s);

export const enc = new TextEncoder();
export const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

export const sha = async (v: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(v)));
export const shaBytes = async (bytes: Uint8Array) => {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return hex(await crypto.subtle.digest('SHA-256', copy.buffer));
};
export const MEDIA_USAGE_TYPES = ['product', 'post', 'fanpage', 'banner', 'general'] as const;
export const rnd = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)).buffer);

export async function pbkdf2(pw: string, salt: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100000 },
      k,
      256
    )
  );
}

export const s = (v: any, max = 500) => String(v ?? '').trim().slice(0, max);
export const n = (v: any) => Math.max(0, Math.floor(Number(v) || 0));

export const body = async (req: Request) => {
  try {
    return (await req.json()) as Row;
  } catch {
    throw bad('Dữ liệu JSON không hợp lệ', 400);
  }
};

export const eff = (p: Row) => (p.sale_price > 0 && p.sale_price < p.price ? p.sale_price : p.price);

export const strongPw = (p: string) =>
  p.length >= 10 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p);

export const norm = (t: string) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase().trim();

export const slugify = (t: string) => norm(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function isConflictErr(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toUpperCase();
  return msg.includes('UNIQUE') || msg.includes('CONSTRAINT');
}

export const vnParts = () => {
  const d = new Date(Date.now() + 7 * 3600000);
  return {
    date: d.toISOString().slice(0, 10),
    hour: d.getUTCHours(),
    min: d.getUTCMinutes(),
    stamp: d.toISOString().slice(0, 16).replace('T', ' '),
  };
};

export const nowVN = () => vnParts().stamp;

export const minHourTodayVN = () => {
  const v = vnParts();
  return Math.ceil((v.hour * 60 + v.min + 240) / 60);
};

export function validateSchedule(dateRaw: any, timeRaw: any) {
  const ds = s(dateRaw, 20);
  const ts = s(timeRaw, 40);
  if (!ds) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ds)) throw bad('Ngày nhận không hợp lệ');
  const today = vnParts().date;
  if (ds < today) throw bad('Không được chọn ngày nhận trước ngày hiện tại');
  if (ds === today) {
    const minH = minHourTodayVN();
    if (minH > 20) throw bad('Hôm nay đã hết khung giờ nhận mới, vui lòng chọn từ ngày mai');
    if (ts) {
      const m = /\b(\d{1,2})(?:[:hH](\d{2}))?/.exec(ts);
      if (m && Number(m[1]) < minH) {
        throw bad(`Nếu nhận hôm nay, vui lòng chọn giờ từ ${minH}h00 trở về sau`);
      }
    }
  }
}

export async function limit(env: Env, key: string, max: number, mins: number) {
  const since = Date.now() - mins * 6e4;
  const r = await env.DB.prepare('SELECT COUNT(*) c FROM rate WHERE k=? AND t>?').bind(key, since).first<{ c: number }>();
  if ((r?.c || 0) >= max) throw bad('Bạn thao tác quá nhiều lần, vui lòng thử lại sau', 429);
  await env.DB.prepare('INSERT INTO rate(k,t) VALUES(?,?)').bind(key, Date.now()).run();
}

export const log = (env: Env, u: Row, a: string, d: string) =>
  env.DB.prepare('INSERT INTO activity_logs(user_email,action,detail) VALUES(?,?,?)')
    .bind(u.email, a, s(d, 500))
    .run();

export const logApi = (
  env: Env,
  actorType: 'user' | 'ai',
  actorLabel: string,
  method: string,
  path: string,
  action: string,
  statusCode: number,
  ip: string,
  detail = ''
) =>
  env.DB.prepare(
    'INSERT INTO api_logs(actor_type,actor_label,method,path,action,status_code,ip,detail) VALUES(?,?,?,?,?,?,?,?)'
  )
    .bind(actorType, s(actorLabel, 120), s(method, 10), s(path, 200), s(action, 80), statusCode, s(ip, 64), s(detail, 500))
    .run();

export function checkCookieOrigin(req: Request) {
  const origin = req.headers.get('origin');
  if (!origin) return;
  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').split(',')[0].trim();
  if (!host) return;
  try {
    if (new URL(origin).host !== host) throw bad('Yêu cầu không hợp lệ (Origin mismatch)', 403);
  } catch (e) {
    if (e instanceof Response) throw e;
    throw bad('Yêu cầu không hợp lệ', 403);
  }
}

export async function auth(req: Request, env: Env, perm?: string): Promise<Row> {
  const c = /(?:^|; )s=([^;]+)/.exec(req.headers.get('cookie') || '');
  const bh = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') || '');
  const tok = bh?.[1] || c?.[1];
  if (!tok) throw bad('Chưa đăng nhập', 401);
  if (tok.startsWith('tf_ai_')) throw bad('Token tích hợp AI không được phép truy cập API quản trị nội bộ', 403);
  if (!bh && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) checkCookieOrigin(req);

  const th = await sha(tok);
  const now = Date.now();
  const u = await env.DB.prepare(
    'SELECT u.id,u.email,u.name,u.role,u.locked,u.permissions,u.last_login_at FROM sessions x JOIN users u ON u.id=x.user_id WHERE x.token_hash=? AND x.expires>?'
  )
    .bind(th, now)
    .first<Row>();
  if (!u) throw bad('Phiên đăng nhập đã hết hạn', 401);
  if (u.locked) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(th).run();
    throw bad('Tài khoản của bạn đã bị khóa', 403);
  }
  const perms = resolveUserPerms(u.role, u.permissions);
  if (perm && !hasPerm(perms, perm)) {
    throw bad('Bạn không có quyền thực hiện thao tác này', 403);
  }
  await env.DB.prepare('UPDATE sessions SET expires=? WHERE token_hash=?').bind(now + IDLE_MS, th).run();
  return { ...u, permissions: perms };
}

export async function authAi(
  req: Request,
  env: Env,
  scope: string | null,
  ip: string,
  p: string
): Promise<{ token: Row; scopes: string[] }> {
  const bh = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') || '');
  const xk = s(req.headers.get('x-api-key'), 200);
  const raw = bh?.[1] || xk;
  if (!raw || !raw.startsWith('tf_ai_')) {
    throw bad('Thiếu AI API Token hợp lệ (dạng Bearer tf_ai_...)', 401);
  }
  const th = await sha(raw);
  const row = await env.DB.prepare('SELECT * FROM ai_tokens WHERE token_hash=?').bind(th).first<Row>();
  if (!row) throw bad('AI API Token không hợp lệ', 401);
  if (!row.active) {
    await logApi(env, 'ai', `${row.name} (${row.prefix})`, req.method, p, scope || 'auth', 403, ip, 'Token disabled');
    throw bad('AI Token đã bị vô hiệu hóa hoặc thu hồi', 403);
  }
  if (row.expires_at && Number(row.expires_at) > 0 && Number(row.expires_at) < Date.now()) {
    await logApi(env, 'ai', `${row.name} (${row.prefix})`, req.method, p, scope || 'auth', 403, ip, 'Token expired');
    throw bad('AI Token đã hết hạn sử dụng', 403);
  }
  await limit(env, 'ai:' + row.id, Math.max(5, Math.min(300, Number(row.rate_limit_per_min) || 60)), 1);

  let scopes: string[] = [];
  try {
    const parsed = JSON.parse(String(row.scopes || '[]'));
    if (Array.isArray(parsed)) scopes = parsed.filter((x) => typeof x === 'string' && x in AI_SCOPES);
  } catch {
    scopes = [];
  }
  if (scope && !scopes.includes(scope)) {
    await logApi(env, 'ai', `${row.name} (${row.prefix})`, req.method, p, scope, 403, ip, 'Insufficient scope');
    throw bad(`AI Token không có quyền: ${scope}`, 403);
  }
  await env.DB.prepare('UPDATE ai_tokens SET last_used_at=? WHERE id=?').bind(nowVN(), row.id).run();
  return { token: row, scopes };
}

export async function isAdminPreview(req: Request, env: Env, u: URL) {
  if (u.searchParams.get('preview') !== '1') return false;
  try {
    await auth(req, env);
    return true;
  } catch {
    return false;
  }
}

export async function promos(db: D1Database) {
  const t = new Date().toISOString().slice(0, 10);
  return (
    await db
      .prepare(`SELECT * FROM promotions WHERE active=1 AND (starts='' OR starts<=?) AND (ends='' OR ends>=?)`)
      .bind(t, t)
      .all<Row>()
  ).results;
}

export function applyPromo(p: Row, ps: Row[]) {
  if (p.price_mode !== 'fixed') return p;
  let best = p.sale_price > 0 && p.sale_price < p.price ? p.sale_price : p.price;
  for (const x of ps) {
    if (!x.category_id || x.category_id === p.category_id) {
      const v = Math.round((p.price * (100 - x.percent)) / 100000) * 1000;
      if (v > 0) best = Math.min(best, v);
    }
  }
  p.sale_price = best < p.price ? best : 0;
  return p;
}

export const isImgUrl = (v: string) =>
  !v || /^(\/assets\/|https:\/\/|data:image\/(?:jpeg|png|webp|svg\+xml);(?:base64,[A-Za-z0-9+/=]+|utf8,.+))/.test(v);

export const normImg = (raw: any, keepRatio = false) => {
  let v = s(raw, 400000);
  if (!v) return '';
  if (v.startsWith('data:image/')) return v;
  v = v.slice(0, 500);
  const gd =
    /^https:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/.exec(v) ||
    /^https:\/\/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/.exec(v);
  if (gd) v = `https://drive.google.com/uc?export=view&id=${gd[1]}`;
  if (/^https:\/\/ik\.imagekit\.io\//.test(v)) {
    if (keepRatio) {
      v = v
        .replace(/\?tr=w-900,h-720,fo-auto,q-85(&|$)/, (_, tail) => (tail ? '?' : ''))
        .replace(/&tr=w-900,h-720,fo-auto,q-85/g, '');
    } else if (!/[?&]tr=/.test(v) && !/\/tr:/.test(v)) {
      v += (v.includes('?') ? '&' : '?') + 'tr=w-900,h-720,fo-auto,q-85';
    }
  }
  return v;
};

export const cleanPubDate = (v: any) => {
  const t = s(v, 25).replace('T', ' ');
  return /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?/.test(t) ? t.slice(0, 16) : nowVN();
};

export const cleanTags = (v: any) => {
  if (Array.isArray(v)) return v.map((x) => s(x, 40)).filter(Boolean).slice(0, 20).join(', ');
  return s(v, 300);
};

export const cleanImgArr = (v: any) => {
  let arr: string[] = [];
  if (Array.isArray(v)) arr = v.map((x) => normImg(x)).filter((x) => x && isImgUrl(x));
  else if (typeof v === 'string' && v.trim().startsWith('[')) {
    try {
      const p = JSON.parse(v);
      if (Array.isArray(p)) arr = p.map((x) => normImg(x)).filter((x) => x && isImgUrl(x));
    } catch {}
  }
  return arr.length ? JSON.stringify(arr.slice(0, 20)) : '';
};

export function sanitizePostContent(raw: any): string {
  let txt = String(raw ?? '').replace(/\r\n/g, '\n').replace(/\\n/g, '\n');
  txt = txt
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<\/?script\b[^>]*>/gi, '')
    .replace(/\bjavascript\s*:/gi, '');
  return txt.trim().slice(0, 50000);
}

export const PO = [
  'title',
  'slug',
  'category_id',
  'excerpt',
  'content',
  'image',
  'images',
  'tags',
  'status',
  'published_at',
  'seo_title',
  'seo_desc',
];

export function cleanPostInput(b: Row, canPublish = true) {
  const status = b.status === 'published' ? 'published' : 'draft';
  if (status === 'published' && !canPublish) {
    throw bad('Tài khoản hoặc token của bạn không có quyền xuất bản bài viết (chỉ được lưu bản nháp)', 403);
  }
  const o: Row = {
    title: s(b.title, 200),
    slug: slugify(s(b.slug) || s(b.title)),
    category_id: n(b.category_id) || null,
    excerpt: s(b.excerpt, 500),
    content: sanitizePostContent(b.content),
    image: normImg(b.image),
    images: cleanImgArr(b.images),
    tags: cleanTags(b.tags),
    status,
    published_at: cleanPubDate(b.published_at),
    seo_title: s(b.seo_title, 120),
    seo_desc: s(b.seo_desc, 300),
  };
  if (!o.title || !o.slug) throw bad('Cần nhập tiêu đề bài viết');
  if (!isImgUrl(o.image)) throw bad('Ảnh phải là đường dẫn https, /assets/ hoặc tải từ thiết bị');
  return o;
}

export const PF = [
  'code',
  'slug',
  'name',
  'category_id',
  'image',
  'short_desc',
  'description',
  'price_mode',
  'price',
  'sale_price',
  'visible',
  'featured',
  'is_new',
  'stock',
  'status',
  'stock_qty',
  'seo_title',
  'seo_desc',
  'specs',
];

export const SPEC_KEYS = [
  'flower_type',
  'color',
  'size',
  'basket_items',
  'fruit_types',
  'occasion',
  'price_range',
  'custom_note',
  'highlights',
  'care_guide',
];

export function cleanSpecs(raw: any): string {
  if (!raw) return '';
  let obj: Row = {};
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = parsed;
    } catch {
      return '';
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw;
  }
  const out: Row = {};
  for (const k of SPEC_KEYS) {
    const v = s(obj[k], 400);
    if (v) out[k] = v;
  }
  return Object.keys(out).length ? JSON.stringify(out) : '';
}

export function parseSpecs(raw: any): Row {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const p = JSON.parse(raw);
    return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
  } catch {
    return {};
  }
}

export function cleanProduct(b: Row) {
  let status = ['selling', 'hidden', 'out_of_stock'].includes(b.status) ? String(b.status) : '';
  let visible = b.visible !== undefined ? (b.visible ? 1 : 0) : status === 'hidden' ? 0 : 1;
  if (!status) status = visible ? 'selling' : 'hidden';
  if (status === 'hidden') visible = 0;

  const slugSrc = s(b.slug, 120) || slugify(s(b.name, 200));
  const o: Row = {
    code: s(b.code, 40),
    slug: slugSrc.toLowerCase().replace(/[^a-z0-9-]/g, ''),
    name: s(b.name, 200),
    category_id: n(b.category_id) || null,
    image: normImg(b.image),
    short_desc: s(b.short_desc, 500),
    description: s(b.description, 10000),
    price_mode: b.price_mode === 'fixed' ? 'fixed' : 'contact',
    price: n(b.price),
    sale_price: n(b.sale_price),
    visible,
    featured: b.featured ? 1 : 0,
    is_new: b.is_new ? 1 : 0,
    stock: b.stock === 'preorder' ? 'preorder' : 'in_stock',
    status,
    stock_qty: n(b.stock_qty),
    seo_title: s(b.seo_title, 120),
    seo_desc: s(b.seo_desc, 300),
    specs: cleanSpecs(b.specs),
  };
  if (!o.name || !o.code || !o.slug) throw bad('Cần nhập tên, mã và slug sản phẩm');
  if (!isImgUrl(o.image)) throw bad('Ảnh phải là đường dẫn https, /assets/ hoặc tải từ thiết bị');
  if (o.price_mode === 'fixed') {
    if (!o.price) throw bad('Sản phẩm giá cụ thể cần có giá bán');
    if (o.sale_price >= o.price) o.sale_price = 0;
  } else {
    o.price = 0;
    o.sale_price = 0;
  }
  return o;
}

export function hydrateProduct(p: Row) {
  return { ...p, specs_obj: parseSpecs(p.specs) };
}

function inspectImageBytes(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function handleMediaUpload(req: Request, env: Env, actorLabel: string) {
  const ct = (req.headers.get('content-type') || '').toLowerCase();
  let bytes: Uint8Array | null = null;
  let filename = `tflora-${Date.now()}`;
  let alt = '';
  let caption = '';
  let productId = 0;
  let categoryId: number | null = null;
  let tags = '';
  let keywords = '';
  let usageType = 'general';
  let isOwnerPhoto = 1;
  let allowDuplicate = false;
  let keepRatio = false;

  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    const f = fd.get('file');
    if (!f || typeof f === 'string') throw bad('Thiếu tệp hình ảnh (field "file")');
    bytes = new Uint8Array(await (f as File).arrayBuffer());
    filename = s((f as File).name, 120) || filename;
    alt = s(fd.get('alt'), 200);
    caption = s(fd.get('caption'), 300);
    productId = n(fd.get('product_id'));
    const rawCat = n(fd.get('category_id'));
    categoryId = rawCat > 0 ? rawCat : null;
    tags = cleanTags(fd.get('tags'));
    keywords = cleanTags(fd.get('keywords'));
    const rawUsage = s(fd.get('usage_type'), 20);
    if ((MEDIA_USAGE_TYPES as readonly string[]).includes(rawUsage)) usageType = rawUsage;
    const rawOwner = fd.get('is_owner_photo');
    if (rawOwner === '0' || rawOwner === 'false') isOwnerPhoto = 0;
    allowDuplicate = fd.get('allow_duplicate') === '1' || fd.get('allow_duplicate') === 'true';
    keepRatio = fd.get('keepRatio') === '1' || fd.get('keepRatio') === 'true';
  } else {
    const b = await body(req);
    const rawData = s(b.data_url || b.data_base64, 7_500_000);
    if (!rawData) throw bad('Thiếu dữ liệu ảnh (data_url hoặc data_base64)');
    const m = /^data:image\/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(rawData);
    const b64 = m ? m[1] : rawData;
    try {
      bytes = base64ToBytes(b64);
    } catch {
      throw bad('Dữ liệu base64 ảnh không hợp lệ');
    }
    filename = s(b.filename, 120) || filename;
    alt = s(b.alt, 200);
    caption = s(b.caption, 300);
    productId = n(b.product_id);
    const rawCat = n(b.category_id);
    categoryId = rawCat > 0 ? rawCat : null;
    tags = cleanTags(b.tags);
    keywords = cleanTags(b.keywords);
    const rawUsage = s(b.usage_type, 20);
    if ((MEDIA_USAGE_TYPES as readonly string[]).includes(rawUsage)) usageType = rawUsage;
    if (b.is_owner_photo === false || b.is_owner_photo === 0 || b.is_owner_photo === '0') isOwnerPhoto = 0;
    allowDuplicate = !!b.allow_duplicate;
    keepRatio = !!b.keepRatio;
  }

  if (!bytes || bytes.length === 0) throw bad('Tệp ảnh rỗng');
  if (bytes.length > 5 * 1024 * 1024) throw bad('Dung lượng ảnh tối đa 5MB');

  const detected = inspectImageBytes(bytes);
  if (!detected) throw bad('Định dạng ảnh không hợp lệ (chỉ chấp nhận tệp JPG, JPEG, PNG hoặc WebP thực tế)');

  if (categoryId) {
    const catExists = await env.DB.prepare('SELECT id FROM categories WHERE id=?').bind(categoryId).first();
    if (!catExists) throw bad('Danh mục ảnh không tồn tại', 400);
  }

  const digest = await shaBytes(bytes);
  if (!allowDuplicate) {
    const dup = await env.DB.prepare('SELECT * FROM media WHERE sha256=? ORDER BY id DESC LIMIT 1').bind(digest).first<Row>();
    if (dup) {
      if (productId > 0) {
        const exists = await env.DB.prepare("SELECT id FROM products WHERE id=? AND COALESCE(deleted_at,'')=''").bind(productId).first();
        if (exists) {
          const alreadyLinked = await env.DB.prepare('SELECT id FROM product_images WHERE product_id=? AND url=?')
            .bind(productId, dup.url)
            .first();
          if (!alreadyLinked) {
            const mx = await env.DB.prepare('SELECT COALESCE(MAX(sort),0)+1 c FROM product_images WHERE product_id=?')
              .bind(productId)
              .first<{ c: number }>();
            await env.DB.prepare('INSERT INTO product_images(product_id,url,sort,alt,caption) VALUES(?,?,?,?,?)')
              .bind(productId, dup.url, mx?.c || 1, alt || dup.alt || '', caption || dup.caption || '')
              .run();
          }
        }
      }
      throw J(
        {
          error: `Ảnh này đã tồn tại trong thư viện (${dup.filename || 'ID #' + dup.id}). Hệ thống không tải trùng để tiết kiệm dung lượng.`,
          duplicate: true,
          existing: dup,
        },
        409
      );
    }
  }

  const safeBase = (filename.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-') || 'tflora').slice(0, 60);
  const safeName = `${safeBase}.${detected.ext}`;

  let finalUrl = '';
  let storage = 'inline';
  let externalId = '';

  if (env.IMAGEKIT_PRIVATE_KEY) {
    const ikFd = new FormData();
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: detected.mime });
    ikFd.append('file', blob, safeName);
    ikFd.append('fileName', safeName);
    ikFd.append('useUniqueFileName', 'true');
    ikFd.append('folder', '/tflora');

    const ikRes = await fetch('https://upload.imagekit.io/api/v1/files/upload', {
      method: 'POST',
      headers: {
        authorization: 'Basic ' + btoa(`${env.IMAGEKIT_PRIVATE_KEY}:`),
      },
      body: ikFd,
    });
    const ikData = (await ikRes.json().catch(() => ({}))) as Row;
    if (!ikRes.ok || !ikData.url) {
      throw bad(String(ikData.message || 'Lỗi tải ảnh lên ImageKit'), 502);
    }
    const rawUrl = String(ikData.url);
    finalUrl = keepRatio ? rawUrl : normImg(rawUrl);
    storage = 'imagekit';
    externalId = s(ikData.fileId, 120);
  } else {
    if (bytes.length > 280_000) {
      throw bad(
        'Hệ thống chưa cấu hình ImageKit nên chỉ lưu ảnh trực tiếp dưới 270KB. Vui lòng nén ảnh nhỏ hơn hoặc cấu hình ImageKit.',
        400
      );
    }
    finalUrl = `data:${detected.mime};base64,${bytesToBase64(bytes)}`;
    storage = 'inline';
  }

  const res = await env.DB.prepare(
    'INSERT INTO media(url,filename,mime,size,alt,caption,storage,external_id,uploaded_by,category_id,tags,keywords,usage_type,is_owner_photo,sha256) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
  )
    .bind(
      finalUrl,
      safeName,
      detected.mime,
      bytes.length,
      alt,
      caption,
      storage,
      externalId,
      s(actorLabel, 120),
      categoryId,
      tags,
      keywords,
      usageType,
      isOwnerPhoto,
      digest
    )
    .run();
  const mediaId = Number(res.meta?.last_row_id || 0);

  if (productId > 0) {
    const exists = await env.DB.prepare("SELECT id FROM products WHERE id=? AND COALESCE(deleted_at,'')=''").bind(productId).first();
    if (exists) {
      const mx = await env.DB.prepare('SELECT COALESCE(MAX(sort),0)+1 c FROM product_images WHERE product_id=?')
        .bind(productId)
        .first<{ c: number }>();
      await env.DB.prepare('INSERT INTO product_images(product_id,url,sort,alt,caption) VALUES(?,?,?,?,?)')
        .bind(productId, finalUrl, mx?.c || 1, alt, caption)
        .run();
    }
  }

  return {
    id: mediaId,
    url: finalUrl,
    filename: safeName,
    mime: detected.mime,
    size: bytes.length,
    alt,
    caption,
    storage,
    category_id: categoryId,
    tags,
    keywords,
    usage_type: usageType,
    is_owner_photo: isOwnerPhoto,
    sha256: digest,
  };
}

export const extSocialUrl = (raw: any, kind: 'fb' | 'tiktok') => {
  const h = String(raw ?? '').trim();
  if (!h) return '';
  if (/^https?:\/\//i.test(h)) return h;
  if (kind === 'tiktok') {
    if (h.includes('tiktok.com')) return 'https://' + h.replace(/^\/+/, '');
    return 'https://www.tiktok.com/@' + h.replace(/^@+/, '');
  }
  if (h.includes('facebook.com') || h.includes('fb.com')) return 'https://' + h.replace(/^\/+/, '');
  return 'https://facebook.com/' + h.replace(/^\/+/, '');
};

export interface MediaSeedItem {
  url: string;
  filename?: string;
  mime?: string;
  size?: number;
  alt?: string;
  caption?: string;
  category_id?: number | null;
  tags?: string;
  keywords?: string;
  usage_type?: string;
  is_owner_photo?: number;
  sha256?: string;
}

function extractDriveFileIdSafe(raw: string): string {
  const m =
    /^\/api\/media\/gdrive\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{10,120})(?:&|#|$)/i.exec(raw) ||
    /[?&]id=([a-zA-Z0-9_-]{10,120})/i.exec(raw) ||
    /\/file\/d\/([a-zA-Z0-9_-]{10,120})/i.exec(raw);
  return m ? m[1] : '';
}

function mediaDedupKey(rawUrl: string): string {
  const u = normImg(rawUrl);
  if (!u) return '';
  if (u.startsWith('/api/media/gdrive')) {
    const id = extractDriveFileIdSafe(u);
    return id ? `gdrive:${id}` : u;
  }
  if (/^https:\/\/ik\.imagekit\.io\//i.test(u)) {
    return u.split('?')[0].toLowerCase();
  }
  return u;
}

function inferMediaMeta(url: string, altHint = '', explicitFilename = '', explicitMime = '') {
  const isGdrive = url.startsWith('/api/media/gdrive');
  const isIk = /^https:\/\/ik\.imagekit\.io\//i.test(url);
  const isAsset = url.startsWith('/assets/');
  const isInline = url.startsWith('data:image/');

  const storage = isIk ? 'imagekit' : isGdrive ? 'gdrive' : isAsset ? 'asset' : isInline ? 'inline' : 'external';
  const externalId = isGdrive ? extractDriveFileIdSafe(url) : '';

  let mime = s(explicitMime, 60).toLowerCase();
  if (!mime) {
    if (isInline) {
      const m = /^data:(image\/[a-z0-9.+-]+);/i.exec(url);
      mime = m ? m[1].toLowerCase() : 'image/jpeg';
    } else {
      const cleanPath = url.split('?')[0].toLowerCase();
      if (cleanPath.endsWith('.png')) mime = 'image/png';
      else if (cleanPath.endsWith('.webp')) mime = 'image/webp';
      else if (cleanPath.endsWith('.svg')) mime = 'image/svg+xml';
      else if (cleanPath.endsWith('.gif')) mime = 'image/gif';
      else mime = 'image/jpeg';
    }
  }

  let filename = s(explicitFilename, 120);
  if (!filename) {
    if (isGdrive && externalId) {
      const base = slugify(altHint || 'san-pham') || 'gdrive';
      filename = `${base.slice(0, 48)}-${externalId.slice(0, 8)}.jpg`;
    } else if (isInline) {
      const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : mime.includes('svg') ? 'svg' : 'jpg';
      filename = `${(slugify(altHint || 'san-pham') || 'tflora').slice(0, 48)}.${ext}`;
    } else {
      const pathPart = url.split('?')[0].split('/').pop() || '';
      let decoded = pathPart;
      try {
        decoded = decodeURIComponent(pathPart);
      } catch {}
      filename = s(decoded, 120) || `${(slugify(altHint || 'san-pham') || 'tflora').slice(0, 48)}.jpg`;
    }
  }

  return { storage, externalId, mime, filename };
}

export async function ensureMediaRecords(db: D1Database, items: MediaSeedItem[], actorLabel = 'system'): Promise<number> {
  if (!Array.isArray(items) || !items.length) return 0;

  const normalized: Array<MediaSeedItem & { _url: string; _key: string }> = [];
  for (const item of items) {
    if (!item || !item.url) continue;
    const rawStr = String(item.url).trim();
    if (!rawStr) continue;
    const keepRatio =
      item.usage_type === 'banner' ||
      item.usage_type === 'partner_logo' ||
      item.usage_type === 'brand_logo' ||
      item.usage_type === 'cover';
    const url = normImg(rawStr, keepRatio);
    if (!url || !isImgUrl(url)) continue;
    const key = mediaDedupKey(url);
    if (!key) continue;
    normalized.push({ ...item, _url: url, _key: key });
  }
  if (!normalized.length) return 0;

  const [existingRes, catsRes] = await Promise.all([
    db.prepare('SELECT url, external_id FROM media').all<Row>(),
    db.prepare('SELECT id FROM categories').all<{ id: number }>(),
  ]);

  const seenKeys = new Set<string>();
  for (const row of existingRes.results) {
    const k = mediaDedupKey(String(row.url || ''));
    if (k) seenKeys.add(k);
    if (row.external_id) seenKeys.add(`gdrive:${String(row.external_id)}`);
  }
  const validCatIds = new Set(catsRes.results.map((c) => Number(c.id)));

  const toInsert: D1PreparedStatement[] = [];
  for (const item of normalized) {
    if (seenKeys.has(item._key)) continue;
    seenKeys.add(item._key);

    const alt = s(item.alt, 200);
    const { storage, externalId, mime, filename } = inferMediaMeta(item._url, alt, item.filename, item.mime);
    const catId = item.category_id && validCatIds.has(Number(item.category_id)) ? Number(item.category_id) : null;
    const usageType = (MEDIA_USAGE_TYPES as readonly string[]).includes(String(item.usage_type || ''))
      ? String(item.usage_type)
      : 'product';
    const isOwner = item.is_owner_photo === 0 ? 0 : 1;

    toInsert.push(
      db
        .prepare(
          'INSERT INTO media(url,filename,mime,size,alt,caption,storage,external_id,uploaded_by,category_id,tags,keywords,usage_type,is_owner_photo,sha256) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
        )
        .bind(
          item._url,
          filename,
          mime,
          Math.max(0, Math.round(Number(item.size || 0))),
          alt,
          s(item.caption, 300),
          storage,
          externalId,
          s(actorLabel, 120),
          catId,
          cleanTags(item.tags),
          cleanTags(item.keywords),
          usageType,
          isOwner,
          s(item.sha256, 128)
        )
    );
  }

  for (let i = 0; i < toInsert.length; i += 40) {
    await db.batch(toInsert.slice(i, i + 40));
  }
  return toInsert.length;
}
