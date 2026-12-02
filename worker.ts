import { buildOpenApiSpec } from './src/openapi';
import {
  AI_SCOPES,
  ALL_PERMS,
  hasPerm,
  isPermAllowedForRole,
  normalizeRole,
  PERM_CATALOG,
  resolveUserPerms,
  ROLE_DEFAULTS,
  ROLE_LEVEL,
  ROLE_META,
  SUPER_ONLY_PERMS,
} from './src/rbac';

export interface D1PreparedStatement {
  bind(...values: any[]): D1PreparedStatement;
  first<T = Record<string, any>>(colName?: string): Promise<T | null>;
  all<T = Record<string, any>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean; meta?: Record<string, any> }>;
}
export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = any>(statements: D1PreparedStatement[]): Promise<T[]>;
}
export interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}
export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SETUP_TOKEN?: string;
  IMAGEKIT_PRIVATE_KEY?: string;
  IMAGEKIT_PUBLIC_KEY?: string;
  IMAGEKIT_URL_ENDPOINT?: string;
}

type Row = Record<string, any>;
type AuthCtx = { kind: 'user'; user: Row; perms: string[]; ip: string } | { kind: 'ai'; token: Row; scopes: string[]; ip: string };

const J = (d: unknown, s = 200, h: Record<string, string> = {}) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', ...h } });
const bad = (m: string, s = 400) => J({ error: m }, s);
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (v: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(v)));
const rnd = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)).buffer);

async function pbkdf2(pw: string, salt: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100000 }, k, 256));
}

const s = (v: any, max = 500) => String(v ?? '').trim().slice(0, max);
const n = (v: any) => Math.max(0, Math.floor(Number(v) || 0));
const body = async (req: Request) => {
  try {
    return (await req.json()) as Row;
  } catch {
    throw bad('Dữ liệu JSON không hợp lệ');
  }
};
const eff = (p: Row) => (p.sale_price > 0 && p.sale_price < p.price ? p.sale_price : p.price);
const strongPw = (p: string) => p.length >= 10 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p);
const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase().trim();
const slugify = (t: string) => norm(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function limit(env: Env, key: string, max: number, mins: number) {
  const since = Date.now() - mins * 6e4;
  const r = await env.DB.prepare('SELECT COUNT(*) c FROM rate WHERE k=? AND t>?').bind(key, since).first<{ c: number }>();
  if (r!.c >= max) throw bad('Bạn thao tác quá nhiều lần, vui lòng thử lại sau', 429);
  await env.DB.prepare('INSERT INTO rate(k,t) VALUES(?,?)').bind(key, Date.now()).run();
}

const IDLE_MS = 40 * 60 * 1000;

function checkCookieOrigin(req: Request) {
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

async function auth(req: Request, env: Env, perm?: string): Promise<Row> {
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

async function authAi(req: Request, env: Env, scope: string | null, ip: string, p: string): Promise<{ token: Row; scopes: string[] }> {
  const bh = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') || '');
  const xk = s(req.headers.get('x-api-key'), 200);
  const raw = bh?.[1] || xk;
  if (!raw || !raw.startsWith('tf_ai_')) throw bad('Thiếu AI API Token hợp lệ (dạng Bearer tf_ai_...)', 401);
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

const log = (env: Env, u: Row, a: string, d: string) =>
  env.DB.prepare('INSERT INTO activity_logs(user_email,action,detail) VALUES(?,?,?)').bind(u.email, a, s(d, 500)).run();

const logApi = (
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

async function promos(db: D1Database) {
  const t = new Date().toISOString().slice(0, 10);
  return (await db.prepare(`SELECT * FROM promotions WHERE active=1 AND (starts='' OR starts<=?) AND (ends='' OR ends>=?)`).bind(t, t).all<Row>()).results;
}

function applyPromo(p: Row, ps: Row[]) {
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

const CR: Record<string, { t: string; f: string[]; permR: string; permW: string }> = {
  banners: { t: 'banners', f: ['title', 'subtitle', 'image', 'link', 'btn', 'sort', 'active'], permR: 'banners.read', permW: 'banners.write' },
  partners: { t: 'partners', f: ['name', 'logo', 'link', 'sort', 'active'], permR: 'partners.read', permW: 'partners.write' },
  'post-categories': { t: 'post_categories', f: ['name', 'slug', 'sort', 'active'], permR: 'posts.read', permW: 'posts.update' },
};

const isImgUrl = (v: string) =>
  !v || /^(\/assets\/|https:\/\/|data:image\/(?:jpeg|png|webp|svg\+xml);(?:base64,[A-Za-z0-9+/=]+|utf8,.+))/.test(v);

const normImg = (raw: any, keepRatio = false) => {
  let v = s(raw, 400000);
  if (!v) return '';
  if (v.startsWith('data:image/')) return v;
  v = v.slice(0, 500);
  const gd =
    /^https:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/.exec(v) ||
    /^https:\/\/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/.exec(v);
  if (gd) v = `https://drive.google.com/uc?export=view&id=${gd[1]}`;
  if (!keepRatio && /^https:\/\/ik\.imagekit\.io\//.test(v) && !/[?&]tr=/.test(v) && !/\/tr:/.test(v)) {
    v += (v.includes('?') ? '&' : '?') + 'tr=w-900,h-720,fo-auto,q-85';
  }
  return v;
};

const vnParts = () => {
  const d = new Date(Date.now() + 7 * 3600000);
  return {
    date: d.toISOString().slice(0, 10),
    hour: d.getUTCHours(),
    min: d.getUTCMinutes(),
    stamp: d.toISOString().slice(0, 16).replace('T', ' '),
  };
};
const nowVN = () => vnParts().stamp;
const minHourTodayVN = () => {
  const v = vnParts();
  return Math.ceil((v.hour * 60 + v.min + 240) / 60);
};

function validateSchedule(dateRaw: any, timeRaw: any) {
  const ds = s(dateRaw, 20),
    ts = s(timeRaw, 40);
  if (!ds) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ds)) throw bad('Ngày nhận không hợp lệ');
  const today = vnParts().date;
  if (ds < today) throw bad('Không được chọn ngày nhận trước ngày hiện tại');
  if (ds === today) {
    const minH = minHourTodayVN();
    if (minH > 20) throw bad('Hôm nay đã hết khung giờ nhận mới, vui lòng chọn từ ngày mai');
    if (ts) {
      const m = /\b(\d{1,2})(?:[:hH](\d{2}))?/.exec(ts);
      if (m) {
        const h = Number(m[1]);
        if (h < minH) throw bad(`Nếu nhận hôm nay, vui lòng chọn giờ từ ${minH}h00 trở về sau`);
      }
    }
  }
}

const cleanPubDate = (v: any) => {
  const t = s(v, 25).replace('T', ' ');
  return /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?/.test(t) ? t.slice(0, 16) : nowVN();
};

const cleanTags = (v: any) => {
  if (Array.isArray(v)) return v.map((x) => s(x, 40)).filter(Boolean).slice(0, 20).join(', ');
  return s(v, 300);
};

const cleanImgArr = (v: any) => {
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

const cp = (b: Row, canPublish = true) => {
  const status = b.status === 'published' ? 'published' : 'draft';
  if (status === 'published' && !canPublish) {
    throw bad('Tài khoản hoặc token của bạn không có quyền xuất bản bài viết (chỉ được lưu bản nháp)', 403);
  }
  const o: Row = {
    title: s(b.title, 200),
    slug: slugify(s(b.slug) || s(b.title)),
    category_id: n(b.category_id) || null,
    excerpt: s(b.excerpt, 500),
    content: s(b.content, 50000),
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
};

const PO = ['title', 'slug', 'category_id', 'excerpt', 'content', 'image', 'images', 'tags', 'status', 'published_at', 'seo_title', 'seo_desc'];
const PF = [
  'code', 'slug', 'name', 'category_id', 'image', 'short_desc', 'description',
  'price_mode', 'price', 'sale_price', 'visible', 'featured', 'is_new',
  'stock', 'status', 'stock_qty', 'seo_title', 'seo_desc', 'specs',
];

const SPEC_KEYS = ['flower_type', 'color', 'size', 'basket_items', 'fruit_types', 'occasion', 'price_range', 'custom_note', 'highlights', 'care_guide'];

function cleanSpecs(raw: any): string {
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

function parseSpecs(raw: any) {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const p = JSON.parse(raw);
    return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
  } catch {
    return {};
  }
}

function cleanProduct(b: Row) {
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

function hydrateProduct(p: Row) {
  return { ...p, specs_obj: parseSpecs(p.specs) };
}

function inspectImageBytes(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return { mime: 'image/png', ext: 'png' };
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return { mime: 'image/webp', ext: 'webp' };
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

async function handleMediaUpload(req: Request, env: Env, actorLabel: string) {
  const ct = (req.headers.get('content-type') || '').toLowerCase();
  let bytes: Uint8Array | null = null;
  let filename = `tflora-${Date.now()}`;
  let alt = '';
  let caption = '';
  let productId = 0;
  let keepRatio = false;

  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    const f = fd.get('file');
    if (!f || typeof f === 'string') throw bad('Thiếu tệp hình ảnh (field "file")');
    const ab = await (f as File).arrayBuffer();
    bytes = new Uint8Array(ab);
    filename = s((f as File).name, 120) || filename;
    alt = s(fd.get('alt'), 200);
    caption = s(fd.get('caption'), 300);
    productId = n(fd.get('product_id'));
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
    keepRatio = !!b.keepRatio;
  }

  if (!bytes || bytes.length === 0) throw bad('Tệp ảnh rỗng');
  if (bytes.length > 5 * 1024 * 1024) throw bad('Dung lượng ảnh tối đa 5MB');

  const detected = inspectImageBytes(bytes);
  if (!detected) throw bad('Định dạng ảnh không hợp lệ (chỉ chấp nhận tệp JPG, JPEG, PNG hoặc WebP thực tế)');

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
      throw bad('Hệ thống chưa cấu hình ImageKit nên chỉ lưu ảnh trực tiếp dưới 270KB. Vui lòng nén ảnh nhỏ hơn hoặc cấu hình ImageKit.', 400);
    }
    finalUrl = `data:${detected.mime};base64,${bytesToBase64(bytes)}`;
    storage = 'inline';
  }

  const res = await env.DB.prepare(
    'INSERT INTO media(url,filename,mime,size,alt,caption,storage,external_id,uploaded_by) VALUES(?,?,?,?,?,?,?,?,?)'
  )
    .bind(finalUrl, safeName, detected.mime, bytes.length, alt, caption, storage, externalId, s(actorLabel, 120))
    .run();
  const mediaId = Number(res.meta?.last_row_id || 0);

  if (productId > 0) {
    const exists = await env.DB.prepare("SELECT id FROM products WHERE id=? AND COALESCE(deleted_at,'')=''").bind(productId).first();
    if (exists) {
      const mx = await env.DB.prepare('SELECT COALESCE(MAX(sort),0)+1 c FROM product_images WHERE product_id=?').bind(productId).first<{ c: number }>();
      await env.DB.prepare('INSERT INTO product_images(product_id,url,sort,alt,caption) VALUES(?,?,?,?,?)')
        .bind(productId, finalUrl, mx?.c || 1, alt, caption)
        .run();
    }
  }

  return { id: mediaId, url: finalUrl, filename: safeName, mime: detected.mime, size: bytes.length, alt, caption, storage };
}

async function listProductsQuery(db: D1Database, q: URLSearchParams, includeHidden: boolean) {
  const w: string[] = [];
  const a: any[] = [];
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
    w.push('(name LIKE ? OR code LIKE ?)');
    a.push(term, term);
  }
  const whereSql = w.length ? 'WHERE ' + w.join(' AND ') : '';
  const totalRow = await db.prepare(`SELECT COUNT(*) c FROM products ${whereSql}`).bind(...a).first<{ c: number }>();
  const total = totalRow?.c || 0;
  const pg = Math.max(1, n(q.get('page')) || 1);
  const lim = Math.min(100, Math.max(1, n(q.get('limit')) || 20));
  const rows = (await db.prepare(`SELECT * FROM products ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`).bind(...a, lim, (pg - 1) * lim).all<Row>()).results;
  return { items: rows.map(hydrateProduct), total, page: pg, limit: lim };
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

const STATUS = ['pending', 'confirmed', 'preparing', 'shipping', 'done', 'cancelled'];

async function isAdminPreview(req: Request, env: Env, u: URL) {
  if (u.searchParams.get('preview') !== '1') return false;
  try {
    await auth(req, env);
    return true;
  } catch {
    return false;
  }
}

async function handleResourceRoutes(ctx: AuthCtx, req: Request, env: Env, u: URL, p: string, prefix: '/api/admin' | '/api/ai/v1'): Promise<Response | null> {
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

  // --- Products ---
  if (sub === '/products') {
    if (m === 'GET') {
      await requirePerm('products.read', 'products:read');
      const hasPagingOrFilter = u.searchParams.has('page') || u.searchParams.has('paginated') || u.searchParams.has('q') || u.searchParams.has('category_id') || u.searchParams.has('status') || u.searchParams.has('deleted');
      if (!isAi && !hasPagingOrFilter) {
        return J((await db.prepare("SELECT * FROM products WHERE COALESCE(deleted_at,'')='' ORDER BY id DESC").all<Row>()).results.map(hydrateProduct));
      }
      return J(await listProductsQuery(db, u.searchParams, true));
    }
    if (m === 'POST') {
      await requirePerm('products.create', 'products:write');
      const o = cleanProduct(await body(req));
      let res;
      try {
        res = await db
          .prepare(`INSERT INTO products(${PF.join(',')}) VALUES(${PF.map(() => '?').join(',')})`)
          .bind(...PF.map((k) => o[k]))
          .run();
      } catch {
        return bad('Mã hoặc slug đã tồn tại');
      }
      const id = Number(res.meta?.last_row_id || 0);
      if (o.image && id) {
        await db.prepare('INSERT INTO product_images(product_id,url,sort) VALUES(?,?,1)').bind(id, o.image).run();
      }
      await record('product.create', o.code);
      return J({ ok: true, id, product: hydrateProduct({ id, ...o }) }, 201);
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
      const merged = m === 'PATCH' ? { ...cur, ...raw, specs: raw.specs !== undefined ? raw.specs : cur.specs } : raw;
      const o = cleanProduct(merged);
      try {
        await db
          .prepare(`UPDATE products SET ${PF.map((k) => k + '=?').join(',')} WHERE id=?`)
          .bind(...PF.map((k) => o[k]), id)
          .run();
      } catch {
        return bad('Mã hoặc slug đã tồn tại');
      }
      await record('product.update', String(id));
      return J({ ok: true, product: hydrateProduct({ id, ...o }) });
    }
    if (m === 'DELETE') {
      await requirePerm('products.delete', 'products:delete');
      const cur = await db.prepare('SELECT id,code FROM products WHERE id=?').bind(id).first<Row>();
      if (!cur) return bad('Không tìm thấy sản phẩm', 404);
      if (u.searchParams.get('hard') === '1') {
        const ref = await db.prepare('SELECT COUNT(*) c FROM order_items WHERE product_id=?').bind(id).first<{ c: number }>();
        if ((ref?.c || 0) > 0) return bad('Sản phẩm đã có lịch sử đơn hàng, chỉ cho phép xóa mềm để bảo toàn dữ liệu', 400);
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
    await db.prepare("UPDATE products SET deleted_at='', visible=1, status='selling' WHERE id=?").bind(id).run();
    await record('product.restore', String(id));
    return J({ ok: true });
  }

  // --- Product Images ---
  if ((mm = /^\/products\/(\d+)\/images$/.exec(sub))) {
    const id = +mm[1];
    if (m === 'GET') {
      if (isAi) {
        if (!ctx.scopes.includes('products:read') && !ctx.scopes.includes('media:read')) throw bad('AI Token thiếu quyền xem ảnh sản phẩm', 403);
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
      const res = await db
        .prepare('INSERT INTO product_images(product_id,url,sort,alt,caption) VALUES(?,?,?,?,?)')
        .bind(id, url, mx!.c, s(b.alt, 200), s(b.caption, 300))
        .run();
      if (b.is_cover) await db.prepare('UPDATE products SET image=? WHERE id=?').bind(url, id).run();
      await record('image.add', `${id}:${res.meta?.last_row_id || ''}`);
      return J({ ok: true, id: res.meta?.last_row_id }, 201);
    }
  }

  if ((mm = /^\/images\/(\d+)$/.exec(sub))) {
    const imgId = +mm[1];
    const im = await db.prepare('SELECT * FROM product_images WHERE id=?').bind(imgId).first<Row>();
    if (!im) return bad('Không tìm thấy ảnh', 404);
    if (m === 'DELETE') {
      await requirePerm('media.delete', 'media:delete');
      await db.prepare('DELETE FROM product_images WHERE id=?').bind(im.id).run();
      await record('image.delete', String(im.id));
      return J({ ok: true });
    }
    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('media.update', 'media:write');
      const b = await body(req);
      if (b.action === 'cover') {
        await db.prepare('UPDATE products SET image=? WHERE id=?').bind(im.url, im.product_id).run();
        await record('image.cover', String(im.id));
        return J({ ok: true });
      }
      if (b.action === 'up' || b.action === 'down') {
        const all = (await db.prepare('SELECT id FROM product_images WHERE product_id=? ORDER BY sort,id').bind(im.product_id).all<Row>()).results.map((x) => x.id);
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
      await db
        .prepare('UPDATE product_images SET url=?, alt=?, caption=?, sort=? WHERE id=?')
        .bind(nextUrl, b.alt !== undefined ? s(b.alt, 200) : im.alt || '', b.caption !== undefined ? s(b.caption, 300) : im.caption || '', nextSort, im.id)
        .run();
      await record('image.update', String(im.id));
      return J({ ok: true });
    }
  }

  // --- Media Library ---
  if (sub === '/media' && m === 'GET') {
    await requirePerm('media.read', 'media:read');
    const q = s(u.searchParams.get('q'), 80);
    const pg = Math.max(1, n(u.searchParams.get('page')) || 1);
    const lim = Math.min(100, Math.max(1, n(u.searchParams.get('limit')) || 40));
    const where = q ? 'WHERE filename LIKE ? OR alt LIKE ?' : '';
    const args = q ? [`%${q}%`, `%${q}%`] : [];
    const total = (await db.prepare(`SELECT COUNT(*) c FROM media ${where}`).bind(...args).first<{ c: number }>())?.c || 0;
    const items = (await db.prepare(`SELECT * FROM media ${where} ORDER BY id DESC LIMIT ? OFFSET ?`).bind(...args, lim, (pg - 1) * lim).all<Row>()).results;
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
    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('media.update', 'media:write');
      const b = await body(req);
      await db
        .prepare('UPDATE media SET alt=?, caption=? WHERE id=?')
        .bind(b.alt !== undefined ? s(b.alt, 200) : row.alt, b.caption !== undefined ? s(b.caption, 300) : row.caption, id)
        .run();
      await record('media.update', String(id));
      return J({ ok: true });
    }
    if (m === 'DELETE') {
      await requirePerm('media.delete', 'media:delete');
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

  // --- Categories ---
  if (sub === '/categories') {
    if (m === 'GET') {
      await requirePerm('categories.read', 'categories:read');
      return J(
        (
          await db
            .prepare("SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id=c.id AND COALESCE(p.deleted_at,'')='') product_count FROM categories c ORDER BY c.sort, c.id")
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
      try {
        const res = await db
          .prepare('INSERT INTO categories(name,slug,parent_id,description,image,sort,visible,seo_title,seo_desc) VALUES(?,?,?,?,?,?,?,?,?)')
          .bind(nm, sl, pid, s(b.description, 500), img, n(b.sort), b.visible === undefined || b.visible ? 1 : 0, s(b.seo_title, 120), s(b.seo_desc, 300))
          .run();
        await record('category.create', sl);
        return J({ ok: true, id: res.meta?.last_row_id }, 201);
      } catch {
        return bad('Slug đã tồn tại');
      }
    }
  }

  if ((mm = /^\/categories\/(\d+)$/.exec(sub))) {
    const id = +mm[1];
    if (m === 'PUT' || m === 'PATCH') {
      await requirePerm('categories.write', 'categories:write');
      const cur = await db.prepare('SELECT * FROM categories WHERE id=?').bind(id).first<Row>();
      if (!cur) return bad('Không tìm thấy danh mục', 404);
      const b = await body(req);
      const nm = s(b.name !== undefined ? b.name : cur.name, 100);
      const sl = slugify(s(b.slug !== undefined ? b.slug : cur.slug, 100) || nm);
      const pid = b.parent_id !== undefined ? (n(b.parent_id) || null) : cur.parent_id;
      if (pid === id) return bad('Danh mục không thể làm cha của chính nó');
      const img = b.image !== undefined ? normImg(b.image) : cur.image || '';
      if (!nm || !sl) return bad('Cần nhập tên và slug danh mục');
      if (!isImgUrl(img)) return bad('Ảnh danh mục không hợp lệ');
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
        return J({ ok: true });
      } catch {
        return bad('Slug đã tồn tại');
      }
    }
    if (m === 'DELETE') {
      await requirePerm('categories.delete', 'categories:delete');
      const c = await db.prepare("SELECT COUNT(*) c FROM products WHERE category_id=? AND COALESCE(deleted_at,'')=''").bind(id).first<{ c: number }>();
      if (c!.c > 0) return bad(`Danh mục còn ${c!.c} sản phẩm, hãy chuyển sản phẩm sang danh mục khác trước khi xóa`);
      const ch = await db.prepare('SELECT COUNT(*) c FROM categories WHERE parent_id=?').bind(id).first<{ c: number }>();
      if (ch!.c > 0) return bad(`Danh mục đang có ${ch!.c} danh mục con, vui lòng chuyển danh mục con trước khi xóa`);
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

  // --- Posts ---
  if (sub === '/posts') {
    if (m === 'GET') {
      await requirePerm('posts.read', 'posts:read');
      const q = u.searchParams;
      const w: string[] = [];
      const a: any[] = [];
      if (q.get('deleted') === '1') w.push("COALESCE(deleted_at,'')!=''");
      else if (q.get('deleted') !== 'all') w.push("COALESCE(deleted_at,'')=''");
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
        w.push('title LIKE ?');
        a.push('%' + s(q.get('q'), 80) + '%');
      }
      const whereSql = w.length ? 'WHERE ' + w.join(' AND ') : '';
      return J(
        (await db.prepare(`SELECT id,title,slug,category_id,tags,status,published_at,created_at,image,deleted_at FROM posts ${whereSql} ORDER BY id DESC`).bind(...a).all()).results
      );
    }
    if (m === 'POST') {
      await requirePerm('posts.create', 'posts:write');
      const o = cp(await body(req), canPublish);
      let res;
      try {
        res = await db.prepare(`INSERT INTO posts(${PO.join(',')}) VALUES(${PO.map(() => '?').join(',')})`).bind(...PO.map((k) => o[k])).run();
      } catch {
        return bad('Slug bài viết đã tồn tại');
      }
      await record('post.create', o.slug);
      return J({ ok: true, id: res.meta?.last_row_id }, 201);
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
      const o = cp(merged, cur.status === 'published' && merged.status === 'published' ? true : canPublish);
      if (cur.status !== 'published' && o.status === 'published' && !canPublish) {
        return bad('Bạn không có quyền xuất bản bài viết', 403);
      }
      try {
        await db.prepare(`UPDATE posts SET ${PO.map((k) => k + '=?').join(',')} WHERE id=?`).bind(...PO.map((k) => o[k]), id).run();
      } catch {
        return bad('Slug bài viết đã tồn tại');
      }
      await record('post.update', String(id));
      return J({ ok: true });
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
    if (op === 'restore') {
      await requirePerm('posts.delete', 'posts:delete');
      await db.prepare("UPDATE posts SET deleted_at='' WHERE id=?").bind(id).run();
      await record('post.restore', String(id));
      return J({ ok: true });
    }
    await requirePerm('posts.publish', 'posts:publish');
    const nextStatus = op === 'publish' ? 'published' : 'draft';
    await db.prepare("UPDATE posts SET status=?, deleted_at='' WHERE id=?").bind(nextStatus, id).run();
    await record('post.' + op, String(id));
    return J({ ok: true, status: nextStatus });
  }

  // --- Read-only Orders Summary (no customer PII) ---
  if (sub === '/orders/summary' && m === 'GET') {
    await requirePerm('orders.read', 'orders:stats');
    const summary = await getOrdersSummary(db);
    if (isAi) await logApi(env, 'ai', actorLabel, m, p, 'orders.summary', 200, ctx.ip, 'Aggregate stats');
    return J(summary);
  }

  return null;
}

async function route(req: Request, env: Env, u: URL, p: string): Promise<Response> {
  const m = req.method;
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'x';
  const db = env.DB;
  let mm: RegExpExecArray | null;

  // --- Storefront Public Endpoints (100% compatible, ignores soft-deleted rows) ---
  if (m === 'GET' && p === '/api/settings') {
    const r = await db.prepare('SELECT k,v FROM settings').all<Row>();
    return J(Object.fromEntries(r.results.map((x) => [x.k, x.v])));
  }
  if (m === 'GET' && p === '/api/categories') {
    return J((await db.prepare('SELECT id,name,slug,parent_id,description,image FROM categories WHERE visible=1 ORDER BY sort,id').all()).results);
  }
  if (m === 'GET' && p === '/api/products') {
    const q = u.searchParams;
    const pv = await isAdminPreview(req, env, u);
    const w = pv ? ["COALESCE(deleted_at,'')=''"] : ["visible=1", "COALESCE(deleted_at,'')=''"];
    const a: any[] = [];
    const E = 'COALESCE(NULLIF(sale_price,0),price)';
    if (q.get('cat')) {
      w.push('category_id=?');
      a.push(n(q.get('cat')));
    }
    if (q.get('id')) {
      w.push('id=?');
      a.push(n(q.get('id')));
    }
    if (q.get('q')) {
      w.push('name LIKE ?');
      a.push('%' + s(q.get('q'), 60) + '%');
    }
    if (q.get('slug')) {
      w.push('slug=?');
      a.push(s(q.get('slug'), 120));
    }
    if (q.get('mode') === 'fixed' || q.get('mode') === 'contact') {
      w.push('price_mode=?');
      a.push(q.get('mode'));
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
      best: '(SELECT COALESCE(SUM(qty),0) FROM order_items WHERE product_id=products.id) DESC,featured DESC,id DESC',
    };
    const pg = Math.max(1, n(q.get('page')));
    const lim = Math.min(12, n(q.get('limit')) || 12);
    const r = await db
      .prepare(`SELECT * FROM products WHERE ${w.join(' AND ')} ORDER BY ${ord[q.get('sort') || ''] || 'id DESC'} LIMIT ${lim + 1} OFFSET ${(pg - 1) * lim}`)
      .bind(...a)
      .all<Row>();
    const ps = await promos(db);
    const items = r.results.slice(0, lim).map((x) => applyPromo(x, ps));
    if (q.get('slug') && items[0]) {
      items[0].images = (await db.prepare('SELECT url FROM product_images WHERE product_id=? ORDER BY sort,id').bind(items[0].id).all<Row>()).results.map((x) => x.url);
    }
    return J({ items, more: r.results.length > lim });
  }
  if (m === 'POST' && p === '/api/orders') {
    await limit(env, 'order:' + ip, 10, 60);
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
    if (!f.buyer_name || !f.rcv_name || !f.rcv_address) return bad('Vui lòng điền đủ họ tên và địa chỉ nhận hàng');
    if (!/^0\d{9,10}$/.test(f.buyer_phone) || !/^0\d{9,10}$/.test(f.rcv_phone)) return bad('Số điện thoại không hợp lệ');
    validateSchedule(b.deliver_date, b.deliver_time);
    const st = Object.fromEntries((await db.prepare('SELECT k,v FROM settings').all<Row>()).results.map((x) => [x.k, x.v]));
    const pay = s(b.payment, 10);
    if (!(st.payments || '').split(',').includes(pay)) return bad('Phương thức thanh toán không được hỗ trợ');
    let sub = 0;
    const lines: Row[] = [];
    const ps = await promos(db);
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
    const code = 'TF' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + rnd(3).toUpperCase();
    await db.batch([
      db
        .prepare(
          'INSERT INTO orders(code,buyer_name,buyer_phone,buyer_email,rcv_name,rcv_phone,rcv_address,deliver_date,deliver_time,card_msg,anonymous,note,payment,subtotal,ship_fee,total) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
        )
        .bind(code, f.buyer_name, f.buyer_phone, s(b.buyer_email, 120), f.rcv_name, f.rcv_phone, f.rcv_address, s(b.deliver_date, 20), s(b.deliver_time, 40), s(b.card_msg, 500), b.anonymous ? 1 : 0, s(b.note, 500), pay, sub, ship, sub + ship),
      ...lines.map((l) => db.prepare('INSERT INTO order_items(order_code,product_id,name,unit_price,qty) VALUES(?,?,?,?,?)').bind(code, l.id, l.name, l.up, l.qty)),
      db.prepare('INSERT INTO order_status_history(order_code,status,by_user) VALUES(?,?,?)').bind(code, 'pending', 'khách'),
      db
        .prepare('INSERT INTO customers(phone,name,email,address) VALUES(?,?,?,?) ON CONFLICT(phone) DO UPDATE SET name=excluded.name,address=excluded.address')
        .bind(f.buyer_phone, f.buyer_name, s(b.buyer_email, 120), f.rcv_address),
    ]);
    return J({ code, total: sub + ship }, 201);
  }
  if (m === 'GET' && p === '/api/orders/lookup') {
    await limit(env, 'lookup:' + ip, 20, 15);
    const o = await db
      .prepare('SELECT code,status,total,created_at,deliver_date FROM orders WHERE code=? AND buyer_phone=?')
      .bind(s(u.searchParams.get('code'), 30).toUpperCase(), s(u.searchParams.get('phone'), 15))
      .first<Row>();
    if (!o) return bad('Không tìm thấy đơn hàng phù hợp', 404);
    o.items = (await db.prepare('SELECT name,qty,unit_price FROM order_items WHERE order_code=?').bind(o.code).all()).results;
    return J(o);
  }
  if (m === 'POST' && p === '/api/consultations') {
    await limit(env, 'consult:' + ip, 5, 60);
    const b = await body(req);
    if (!s(b.name) || !/^0\d{9,10}$/.test(s(b.phone, 15))) return bad('Vui lòng nhập họ tên và số điện thoại hợp lệ');
    validateSchedule(b.need_date, b.deliver_time);
    await db
      .prepare('INSERT INTO consultations(name,phone,product,budget,occasion,need_date,deliver_time,message) VALUES(?,?,?,?,?,?,?,?)')
      .bind(s(b.name, 100), s(b.phone, 15), s(b.product, 200), s(b.budget, 60), s(b.occasion, 100), s(b.need_date, 20), s(b.deliver_time, 40), s(b.message, 1000))
      .run();
    return J({ ok: true }, 201);
  }
  if (m === 'GET' && p === '/api/banners') return J((await db.prepare('SELECT * FROM banners WHERE active=1 ORDER BY sort,id').all()).results);
  if (m === 'GET' && p === '/api/partners') return J((await db.prepare('SELECT * FROM partners WHERE active=1 ORDER BY sort,id').all()).results);
  if (m === 'GET' && p === '/api/post-categories') return J((await db.prepare('SELECT id,name,slug FROM post_categories WHERE active=1 ORDER BY sort').all()).results);
  if (m === 'GET' && p === '/api/posts') {
    const q = u.searchParams;
    const pv = await isAdminPreview(req, env, u);
    const now = nowVN();
    const w = pv
      ? ["COALESCE(p.deleted_at,'')=''"]
      : ["COALESCE(p.deleted_at,'')=''", "p.status='published'", "(COALESCE(p.published_at,'')='' OR REPLACE(p.published_at,'T',' ')<=?)"];
    const a: any[] = pv ? [] : [now];
    if (q.get('cat')) {
      w.push('c.slug=?');
      a.push(s(q.get('cat'), 100));
    }
    const lim = Math.min(24, n(q.get('limit')) || 12);
    const pg = Math.max(1, n(q.get('page')));
    const r = await db
      .prepare(
        `SELECT p.id,p.title,p.slug,p.excerpt,p.image,p.tags,COALESCE(NULLIF(p.published_at,''),p.created_at) published_at,p.created_at,c.name category,c.slug category_slug FROM posts p LEFT JOIN post_categories c ON c.id=p.category_id WHERE ${w.join(' AND ')} ORDER BY COALESCE(NULLIF(p.published_at,''),p.created_at) DESC,p.id DESC LIMIT ${lim + 1} OFFSET ${(pg - 1) * lim}`
      )
      .bind(...a)
      .all<Row>();
    return J({ items: r.results.slice(0, lim), more: r.results.length > lim });
  }
  if (m === 'GET' && (mm = /^\/api\/posts\/([a-z0-9-]+)$/.exec(p))) {
    const pv = await isAdminPreview(req, env, u);
    const now = nowVN();
    const r = await db
      .prepare(
        `SELECT p.*,COALESCE(NULLIF(p.published_at,''),p.created_at) published_at,c.name category FROM posts p LEFT JOIN post_categories c ON c.id=p.category_id WHERE p.slug=? AND COALESCE(p.deleted_at,'')='' ${pv ? '' : "AND p.status='published' AND (COALESCE(p.published_at,'')='' OR REPLACE(p.published_at,'T',' ')<=?)"}`
      )
      .bind(...(pv ? [mm[1]] : [mm[1], now]))
      .first();
    return r ? J(r) : bad('Không tìm thấy bài viết', 404);
  }

  // --- OpenAPI Spec for AI Tools ---
  if (m === 'GET' && p === '/api/ai/openapi.json') {
    return J(buildOpenApiSpec(u.origin));
  }

  // --- Dedicated AI Integration API (/api/ai/v1/*) ---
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
    const res = await handleResourceRoutes({ kind: 'ai', token: ai.token, scopes: ai.scopes, ip }, req, env, u, p, '/api/ai/v1');
    if (res) return res;
    return bad('Endpoint AI API không tồn tại', 404);
  }

  // --- Admin Auth & Bootstrap ---
  if (m === 'GET' && p === '/api/admin/init-status') {
    const c = await db.prepare('SELECT COUNT(*) c FROM users').first<{ c: number }>();
    return J({ hasUsers: (c?.c || 0) > 0, setupTokenRequired: !!env.SETUP_TOKEN });
  }
  if (m === 'POST' && p === '/api/admin/setup') {
    const b = await body(req);
    const c = await db.prepare('SELECT COUNT(*) c FROM users').first<{ c: number }>();
    if (c!.c > 0) return bad('Hệ thống đã được khởi tạo', 403);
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
    const cAttr = isHttps ? 'HttpOnly; Secure; SameSite=None; Path=/' : 'HttpOnly; SameSite=Lax; Path=/';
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
    const cAttr = isHttps ? 'HttpOnly; Secure; SameSite=None; Path=/' : 'HttpOnly; SameSite=Lax; Path=/';
    return J({ ok: true }, 200, { 'set-cookie': `s=; ${cAttr}; Max-Age=0` });
  }
  if (p === '/api/admin/me' && m === 'GET') {
    const us = await auth(req, env);
    return J({ id: us.id, email: us.email, name: us.name, role: us.role, permissions: us.permissions, last_login_at: us.last_login_at });
  }
  if (p === '/api/admin/stats' && m === 'GET') {
    const u2 = await auth(req, env);
    const q = async (sql: string) => (await db.prepare(sql).first<{ c: number }>())!.c;
    return J({
      products: await q("SELECT COUNT(*) c FROM products WHERE COALESCE(deleted_at,'')=''"),
      visible: await q("SELECT COUNT(*) c FROM products WHERE visible=1 AND COALESCE(deleted_at,'')=''"),
      contact: await q("SELECT COUNT(*) c FROM products WHERE price_mode='contact' AND COALESCE(deleted_at,'')=''"),
      fixed: await q("SELECT COUNT(*) c FROM products WHERE price_mode='fixed' AND COALESCE(deleted_at,'')=''"),
      orders_new: await q("SELECT COUNT(*) c FROM orders WHERE status='pending'"),
      orders_processing: await q("SELECT COUNT(*) c FROM orders WHERE status IN('confirmed','preparing','shipping')"),
      orders_done: await q("SELECT COUNT(*) c FROM orders WHERE status='done'"),
      orders_cancelled: await q("SELECT COUNT(*) c FROM orders WHERE status='cancelled'"),
      consult_new: await q("SELECT COUNT(*) c FROM consultations WHERE status='new'"),
      revenue: await q("SELECT COALESCE(SUM(total),0) c FROM orders WHERE status='done'"),
      role: u2.role,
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

  // --- Shared Resource Routes for Admin ---
  if (p.startsWith('/api/admin/')) {
    const uAuth = await auth(req, env);
    const ctx: AuthCtx = { kind: 'user', user: uAuth, perms: uAuth.permissions, ip };
    const handled = await handleResourceRoutes(ctx, req, env, u, p, '/api/admin');
    if (handled) return handled;
  }

  // --- Bulk Product Import ---
  if (p === '/api/admin/products/bulk' && m === 'POST') {
    const us = await auth(req, env, 'products.create');
    const b = await body(req);
    const rows = Array.isArray(b.rows) ? b.rows.slice(0, 500) : [];
    const cats = (await db.prepare('SELECT id,name FROM categories').all<Row>()).results;
    let ok = 0;
    const errors: string[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      try {
        const c = cats.find((x) => norm(x.name) === norm(s(r.category)));
        const pm = /lien he|contact/.test(norm(s(r.price_mode))) ? 'contact' : n(r.price) > 0 ? 'fixed' : 'contact';
        const o = cleanProduct({ ...r, category_id: c?.id, slug: s(r.slug) || slugify(s(r.name)), price_mode: pm, visible: 1 });
        const res = await db.prepare(`INSERT INTO products(${PF.join(',')}) VALUES(${PF.map(() => '?').join(',')})`).bind(...PF.map((k) => o[k])).run();
        if (o.image && res.meta?.last_row_id) {
          await db.prepare('INSERT INTO product_images(product_id,url,sort) VALUES(?,?,1)').bind(res.meta.last_row_id, o.image).run();
        }
        ok++;
      } catch (e) {
        errors.push(`Dòng ${i + 2}: ` + (e instanceof Response ? ((await e.json()) as Row).error : 'Mã hoặc slug đã tồn tại'));
      }
    }
    await log(env, us, 'product.bulk', String(ok));
    return J({ created: ok, errors: errors.slice(0, 30) });
  }

  // --- Orders, Consultations, Customers ---
  if (p === '/api/admin/orders' && m === 'GET') {
    await auth(req, env, 'orders.read');
    const st = u.searchParams.get('status');
    const r = await db
      .prepare(`SELECT o.*,(SELECT GROUP_CONCAT(name||' x'||qty,', ') FROM order_items WHERE order_code=o.code) items FROM orders o ${st ? 'WHERE status=?' : ''} ORDER BY created_at DESC LIMIT 200`)
      .bind(...(st ? [st] : []))
      .all();
    return J(r.results);
  }
  if ((mm = /^\/api\/admin\/orders\/([A-Z0-9]+)$/.exec(p)) && m === 'PUT') {
    const us = await auth(req, env, 'orders.write');
    const b = await body(req);
    if (!STATUS.includes(b.status)) return bad('Trạng thái không hợp lệ');
    await db.batch([
      db.prepare('UPDATE orders SET status=?,admin_note=? WHERE code=?').bind(b.status, s(b.admin_note, 1000), mm[1]),
      db.prepare('INSERT INTO order_status_history(order_code,status,by_user) VALUES(?,?,?)').bind(mm[1], b.status, us.email),
    ]);
    await log(env, us, 'order.status', mm[1] + ':' + b.status);
    return J({ ok: true });
  }
  if (p === '/api/admin/consultations' && m === 'GET') {
    await auth(req, env, 'consultations.read');
    return J((await db.prepare('SELECT * FROM consultations ORDER BY id DESC LIMIT 200').all()).results);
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
          .prepare("SELECT c.*,(SELECT COUNT(*) FROM orders WHERE buyer_phone=c.phone) orders,(SELECT COALESCE(SUM(total),0) FROM orders WHERE buyer_phone=c.phone AND status='done') spent FROM customers c ORDER BY id DESC LIMIT 300")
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

  // --- Promotions ---
  if (p === '/api/admin/promotions') {
    const us = await auth(req, env, m === 'GET' ? 'promotions.read' : 'promotions.write');
    if (m === 'GET') return J((await db.prepare('SELECT * FROM promotions ORDER BY id DESC').all()).results);
    if (m === 'POST') {
      const b = await body(req);
      const pc = n(b.percent);
      const nm = s(b.name, 100);
      if (!nm || pc < 1 || pc > 90) return bad('Cần nhập tên và mức giảm từ 1 đến 90%');
      if (b.starts && b.ends && b.ends < b.starts) return bad('Ngày kết thúc phải sau ngày bắt đầu');
      await db.prepare('INSERT INTO promotions(name,percent,category_id,starts,ends) VALUES(?,?,?,?,?)').bind(nm, pc, n(b.category_id) || null, s(b.starts, 10), s(b.ends, 10)).run();
      await log(env, us, 'promo.create', nm);
      return J({ ok: true }, 201);
    }
  }
  if ((mm = /^\/api\/admin\/promotions\/(\d+)$/.exec(p))) {
    const us = await auth(req, env, 'promotions.write');
    if (m === 'PUT') {
      const b = await body(req);
      await db.prepare('UPDATE promotions SET active=? WHERE id=?').bind(b.active ? 1 : 0, +mm[1]).run();
    } else if (m === 'DELETE') {
      await db.prepare('DELETE FROM promotions WHERE id=?').bind(+mm[1]).run();
    } else return bad('Không hỗ trợ', 405);
    await log(env, us, 'promo.' + m, mm[1]);
    return J({ ok: true });
  }

  // --- Banners, Partners, Post Categories ---
  if ((mm = /^\/api\/admin\/x\/([a-z-]+)(?:\/(\d+))?$/.exec(p)) && CR[mm[1]]) {
    const crKind = mm[1];
    const c = CR[crKind];
    const id = mm[2] ? +mm[2] : 0;
    const us = await auth(req, env, m === 'GET' ? c.permR : c.permW);
    if (m === 'GET' && !id) return J((await db.prepare(`SELECT * FROM ${c.t} ORDER BY sort,id`).all()).results);
    if (m === 'DELETE' && id) {
      await db.prepare(`DELETE FROM ${c.t} WHERE id=?`).bind(id).run();
      await log(env, us, crKind + '.delete', String(id));
      return J({ ok: true });
    }
    const b = await body(req);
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
      return s(b[k], 500);
    });
    try {
      if (m === 'POST' && !id) await db.prepare(`INSERT INTO ${c.t}(${c.f.join(',')}) VALUES(${c.f.map(() => '?').join(',')})`).bind(...v).run();
      else if (m === 'PUT' && id) await db.prepare(`UPDATE ${c.t} SET ${c.f.map((k) => k + '=?').join(',')} WHERE id=?`).bind(...v, id).run();
      else return bad('Không hỗ trợ', 405);
    } catch {
      return bad('Slug đã tồn tại');
    }
    await log(env, us, mm[1] + '.save', String(id));
    return J({ ok: true });
  }

  // --- Users & RBAC Management ---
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
          .prepare('SELECT id,email,name,role,locked,permissions,last_login_at,created_at,(SELECT COUNT(*) FROM sessions s WHERE s.user_id=users.id AND s.expires>?) active_sessions FROM users ORDER BY id')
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
        const cleanP = b.permissions.filter(
          (x) => typeof x === 'string' && isPermAllowedForRole(x, role) && (isSuper || x !== 'users.manage')
        );
        if (cleanP.length) customPerms = JSON.stringify(Array.from(new Set(cleanP)));
      }
      const salt = rnd(16);
      try {
        await db
          .prepare('INSERT INTO users(email,name,pw_hash,salt,role,permissions) VALUES(?,?,?,?,?,?)')
          .bind(em, s(b.name, 100), await pbkdf2(pw, salt), salt, role, customPerms)
          .run();
      } catch {
        return bad('Email đã tồn tại');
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
          const cleanP = b.permissions.filter(
            (x) => typeof x === 'string' && isPermAllowedForRole(x, nextRole) && (isSuper || x !== 'users.manage')
          );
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

  // --- Profile & Password (Self — cannot elevate role or permissions) ---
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

  // --- AI Integration Tokens Management (SUPER_ADMIN exclusive) ---
  if (p === '/api/admin/ai-tokens') {
    const us = await auth(req, env, 'ai_tokens.manage');
    if (m === 'GET') {
      const tokens = (await db.prepare('SELECT id,name,prefix,scopes,active,expires_at,rate_limit_per_min,last_used_at,created_by,created_at FROM ai_tokens ORDER BY id DESC').all<Row>()).results;
      return J({
        tokens: tokens.map((t) => ({ ...t, scopes: (() => { try { return JSON.parse(t.scopes || '[]'); } catch { return []; } })() })),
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
        .bind(name || curFull.name, scopes && scopes.length ? JSON.stringify(scopes) : curFull.scopes, active !== undefined ? active : curFull.active, rateLim !== undefined ? rateLim : curFull.rate_limit_per_min, id)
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

  // --- Audit Logs (Activity & AI API) ---
  if (p === '/api/admin/logs' && m === 'GET') {
    await auth(req, env, 'logs.read');
    const lim = Math.min(200, Math.max(10, n(u.searchParams.get('limit')) || 80));
    const activity = (await db.prepare('SELECT * FROM activity_logs ORDER BY id DESC LIMIT ?').bind(lim).all()).results;
    const api = (await db.prepare('SELECT * FROM api_logs ORDER BY id DESC LIMIT ?').bind(lim).all()).results;
    return J({ activity, api });
  }

  // --- Safe Backup & Restore (SUPER_ADMIN exclusive) ---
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
              .prepare('INSERT INTO categories(id,name,slug,parent_id,description,image,sort,visible,seo_title,seo_desc) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET name=excluded.name,sort=excluded.sort,visible=excluded.visible,description=excluded.description,image=excluded.image,seo_title=excluded.seo_title,seo_desc=excluded.seo_desc')
              .bind(n(x.id) || null, s(x.name, 100), s(x.slug, 100), x.parent_id ? n(x.parent_id) : null, s(x.description, 500), s(x.image, 400000), n(x.sort), x.visible ? 1 : 0, s(x.seo_title, 120), s(x.seo_desc, 300))
          );
        }
      }
    }
    if (Array.isArray(b.products)) {
      for (const x of b.products.slice(0, 1000)) {
        if (x?.code && x?.slug && x?.name) {
          stmts.push(
            db
              .prepare('INSERT INTO products(code,slug,name,category_id,image,short_desc,description,price_mode,price,sale_price,visible,featured,is_new,stock,status,stock_qty,seo_title,seo_desc,specs,deleted_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name,price=excluded.price,sale_price=excluded.sale_price,visible=excluded.visible,status=excluded.status,stock_qty=excluded.stock_qty,seo_title=excluded.seo_title,seo_desc=excluded.seo_desc,specs=excluded.specs,deleted_at=excluded.deleted_at')
              .bind(s(x.code, 40), s(x.slug, 120), s(x.name, 200), n(x.category_id) || null, s(x.image, 400000), s(x.short_desc, 500), s(x.description, 10000), x.price_mode === 'fixed' ? 'fixed' : 'contact', n(x.price), n(x.sale_price), x.visible ? 1 : 0, x.featured ? 1 : 0, x.is_new ? 1 : 0, x.stock === 'preorder' ? 'preorder' : 'in_stock', s(x.status, 20) || 'selling', n(x.stock_qty), s(x.seo_title, 120), s(x.seo_desc, 300), s(x.specs, 4000), s(x.deleted_at, 30))
          );
        }
      }
    }
    if (stmts.length) await db.batch(stmts.slice(0, 500));
    await log(env, us, 'system.restore', `${stmts.length} records`);
    return J({ ok: true, restored_statements: Math.min(500, stmts.length) });
  }

  // --- Settings ---
  if (p === '/api/admin/settings' && m === 'PUT') {
    const us = await auth(req, env, 'settings.write');
    const b = await body(req);
    const ks = ['brand', 'tagline', 'phone', 'zalo', 'facebook', 'tiktok', 'email', 'address', 'hours', 'bank', 'ship_fee', 'payments', 'perks', 'policy_shipping', 'policy_return', 'policy_privacy', 'policy_terms'];
    await db.batch(ks.filter((k) => k in b).map((k) => db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, s(b[k], 1000))));
    await log(env, us, 'settings.update', '');
    return J({ ok: true });
  }

  return bad('Không tìm thấy', 404);
}

const E = (t: any) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const crumb = (a: [string, string][]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: a.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
});
const absUrl = (o: string, img?: string) => (!img ? '' : img.startsWith('/') ? o + img : img);

async function seoData(req: Request, env: Env, u: URL) {
  const db = env.DB,
    o = u.origin,
    P = u.pathname.split('/').filter(Boolean),
    pv = await isAdminPreview(req, env, u),
    now = nowVN();
  const st = Object.fromEntries((await db.prepare('SELECT k,v FROM settings').all<Row>()).results.map((x) => [x.k, x.v])),
    brand = st.brand || 'T Flora';
  const d: Row = {
    brand,
    title: `${brand} – hoa tươi và giỏ quà trái cây`,
    desc: st.tagline || 'Hoa tươi, giỏ quà trái cây và quà tặng thiết kế theo yêu cầu.',
    canonical: o + u.pathname,
    type: 'website',
    image: o + '/assets/aistudio/image_1ca35161.png',
    ld: [],
    body: '',
    status: 200,
    noindex: u.searchParams.get('preview') === '1',
  };
  if (P[0] === 'p' && P[1]) {
    const r = await db
      .prepare(`SELECT p.*,c.name category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.slug=? AND COALESCE(p.deleted_at,'')='' ${pv ? '' : 'AND p.visible=1'}`)
      .bind(P[1])
      .first<Row>();
    if (!r) {
      d.status = 404;
      d.noindex = true;
      d.title = 'Không tìm thấy sản phẩm';
      return d;
    }
    applyPromo(r, await promos(db));
    const price = r.sale_price > 0 ? r.sale_price : r.price;
    const imgUrl = absUrl(o, r.image) || d.image;
    d.title = `${r.seo_title || r.name} – ${brand}`;
    d.desc = r.seo_desc || r.short_desc || String(r.description).slice(0, 155);
    d.image = imgUrl;
    d.ld.push(
      {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: r.name,
        sku: r.code,
        category: r.category_name || undefined,
        image: imgUrl || undefined,
        description: d.desc,
        brand: { '@type': 'Brand', name: brand },
        ...(r.price_mode === 'fixed'
          ? { offers: { '@type': 'Offer', priceCurrency: 'VND', price, url: d.canonical, availability: r.stock === 'preorder' ? 'https://schema.org/PreOrder' : 'https://schema.org/InStock' } }
          : {}),
      },
      crumb([
        ['Trang chủ', o + '/'],
        ['Sản phẩm', o + '/san-pham'],
        [r.name, d.canonical],
      ])
    );
    d.body = `<h1>${E(r.name)}</h1><p>${E(d.desc)}</p><p>${r.price_mode === 'fixed' ? 'Giá: ' + price + ' VND' : 'Liên hệ để nhận báo giá'}</p>`;
  } else if (P[0] === 'bai-viet' && P[1]) {
    const r = await db
      .prepare(`SELECT * FROM posts WHERE slug=? AND COALESCE(deleted_at,'')='' ${pv ? '' : "AND status='published' AND (COALESCE(published_at,'')='' OR REPLACE(published_at,'T',' ')<=?)"}`)
      .bind(...(pv ? [P[1]] : [P[1], now]))
      .first<Row>();
    if (!r) {
      d.status = 404;
      d.noindex = true;
      d.title = 'Không tìm thấy bài viết';
      return d;
    }
    const imgUrl = absUrl(o, r.image) || d.image;
    d.title = (r.seo_title || r.title) + ` – ${brand}`;
    d.desc = r.seo_desc || r.excerpt;
    d.image = imgUrl;
    d.type = 'article';
    d.ld.push(
      {
        '@context': 'https://schema.org',
        '@type': 'Article',
        mainEntityOfPage: d.canonical,
        headline: r.title,
        description: d.desc,
        image: imgUrl || undefined,
        datePublished: r.published_at || r.created_at,
        author: { '@type': 'Organization', name: brand },
        publisher: { '@type': 'Organization', name: brand, logo: { '@type': 'ImageObject', url: o + '/assets/aistudio/image_1ca35161.png' } },
      },
      crumb([
        ['Trang chủ', o + '/'],
        ['Bài viết', o + '/bai-viet'],
        [r.title, d.canonical],
      ])
    );
    d.body = `<h1>${E(r.title)}</h1><p>${E(r.excerpt)}</p>`;
  } else if (!P.length) {
    d.ld.push({
      '@context': 'https://schema.org',
      '@type': 'Florist',
      name: brand,
      url: o,
      logo: o + '/assets/aistudio/image_1ca35161.png',
      image: o + '/assets/images/banner_fresh_flowers_1796178283083.jpg',
      telephone: st.phone || undefined,
      email: st.email || undefined,
      address: st.address ? { '@type': 'PostalAddress', streetAddress: st.address, addressCountry: 'VN' } : undefined,
      openingHours: st.hours || undefined,
      sameAs: [st.facebook].filter(Boolean),
    });
    const ps = (await db.prepare("SELECT name,slug FROM products WHERE visible=1 AND COALESCE(deleted_at,'')='' ORDER BY id DESC LIMIT 12").all<Row>()).results;
    const po = (
      await db
        .prepare(`SELECT title,slug FROM posts WHERE status='published' AND COALESCE(deleted_at,'')='' AND (COALESCE(published_at,'')='' OR REPLACE(published_at,'T',' ')<=?) ORDER BY id DESC LIMIT 6`)
        .bind(now)
        .all<Row>()
    ).results;
    d.body = `<h1>${E(brand)} – hoa tươi và giỏ quà trái cây</h1><ul>${ps.map((x) => `<li><a href="/p/${x.slug}">${E(x.name)}</a></li>`).join('')}</ul><ul>${po.map((x) => `<li><a href="/bai-viet/${x.slug}">${E(x.title)}</a></li>`).join('')}</ul>`;
  } else {
    const T: Record<string, string> = {
      'san-pham': 'Sản phẩm',
      'bai-viet': 'Bài viết và kinh nghiệm chọn hoa',
      'tu-van': 'Tư vấn',
      'gio-hang': 'Giỏ hàng',
      'tra-cuu': 'Tra cứu đơn hàng',
      'chinh-sach': 'Chính sách',
    };
    d.title = `${T[P[0]] || 'Trang'} – ${brand}`;
    if (['gio-hang', 'tra-cuu', 'tu-van'].includes(P[0])) d.noindex = true;
  }
  return d;
}

async function page(req: Request, env: Env, u: URL) {
  const [d, r] = await Promise.all([seoData(req, env, u), env.ASSETS.fetch(new Request(new URL('/', u).toString(), { headers: req.headers }))]);
  const ld = d.ld.map((x: any) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`).join('');
  const head = `<link rel="canonical" href="${E(d.canonical)}"><meta property="og:site_name" content="${E(d.brand)}"><meta property="og:locale" content="vi_VN"><meta property="og:title" content="${E(d.title)}"><meta property="og:description" content="${E(d.desc)}"><meta property="og:type" content="${d.type}"><meta property="og:url" content="${E(d.canonical)}">${d.image ? `<meta property="og:image" content="${E(d.image)}"><meta name="twitter:image" content="${E(d.image)}">` : ''}<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${E(d.title)}"><meta name="twitter:description" content="${E(d.desc)}">${d.noindex ? '<meta name="robots" content="noindex">' : ''}${ld}`;
  let html = await r.text();
  html = html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${E(d.title)}</title>`);
  html = html.replace(/(<meta\s+name=["']description["']\s+content=)(["'])[\s\S]*?\2/i, (_, p2, q2) => `${p2}${q2}${E(d.desc)}${q2}`);
  html = html.replace(/<\/head>/i, () => `${head}</head>`);
  html = html.replace(/(<main\b[^>]*\bid=["']app["'][^>]*>)/i, (_, m2) => `${m2}${d.body}`);
  const h = new Headers(r.headers);
  h.delete('content-length');
  return new Response(html, { status: d.status, headers: h });
}

async function sitemap(env: Env, u: URL) {
  const db = env.DB,
    now = nowVN(),
    ps = (await db.prepare("SELECT slug,created_at FROM products WHERE visible=1 AND COALESCE(deleted_at,'')=''").all<Row>()).results,
    po = (await db.prepare(`SELECT slug,COALESCE(NULLIF(published_at,''),created_at) d FROM posts WHERE status='published' AND COALESCE(deleted_at,'')='' AND (COALESCE(published_at,'')='' OR REPLACE(published_at,'T',' ')<=?)`).bind(now).all<Row>()).results,
    cats = (await db.prepare('SELECT id FROM categories WHERE visible=1').all<Row>()).results;
  const staticUrls = ['/', '/san-pham', '/bai-viet', '/chinh-sach/shipping', '/chinh-sach/return', '/chinh-sach/privacy', '/chinh-sach/terms', ...cats.map((c) => '/san-pham?cat=' + c.id)];
  const items = [
    ...staticUrls.map((x) => `<url><loc>${u.origin}${x}</loc></url>`),
    ...ps.map((x) => `<url><loc>${u.origin}/p/${x.slug}</loc>${x.created_at ? `<lastmod>${String(x.created_at).slice(0, 10)}</lastmod>` : ''}</url>`),
    ...po.map((x) => `<url><loc>${u.origin}/bai-viet/${x.slug}</loc>${x.d ? `<lastmod>${String(x.d).slice(0, 10)}</lastmod>` : ''}</url>`),
  ];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items.join('')}</urlset>`, {
    headers: { 'content-type': 'application/xml; charset=utf-8' },
  });
}

export default {
  async fetch(req: Request, env: Env) {
    const u = new URL(req.url),
      p = u.pathname;
    try {
      if (p === '/sitemap.xml') return await sitemap(env, u);
      if (p === '/robots.txt') {
        return new Response(`User-agent: *\nDisallow: /admin\nDisallow: /api/\nAllow: /\nSitemap: ${u.origin}/sitemap.xml\n`, {
          headers: { 'content-type': 'text/plain' },
        });
      }
      if (/^\/($|san-pham$|p\/|bai-viet|tu-van$|gio-hang$|tra-cuu$|chinh-sach\/)/.test(p)) return await page(req, env, u);
      if (!p.startsWith('/api/')) return env.ASSETS.fetch(req);
      return await route(req, env, u, p);
    } catch (e) {
      if (e instanceof Response) return e;
      console.error(e);
      return bad('Lỗi hệ thống, vui lòng thử lại', 500);
    }
  },
};
