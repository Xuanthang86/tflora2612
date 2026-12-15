import { extractDriveFileId } from './drive';
import { AI_SCOPES, hasPerm, resolveUserPerms } from './rbac';
import type { D1Database, D1PreparedStatement, Env, Row } from './types';

export const IDLE_MS = 40 * 60 * 1000;

export const J = (d: unknown, s = 200, h: Record<string, string> = {}) =>
  new Response(JSON.stringify(d), {
    status: s,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store, no-cache, must-revalidate, max-age=0',
      'cdn-cache-control': 'no-store',
      'cloudflare-cdn-cache-control': 'no-store',
      pragma: 'no-cache',
      ...h,
    },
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
export const MEDIA_USAGE_TYPES = ['product', 'post', 'fanpage', 'banner', 'general', 'brand_logo', 'partner_logo', 'cover'] as const;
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
export function parseMoney(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
  const raw = String(v ?? '').trim().replace(/(?:vnđ|vnd|đ)/gi, '').trim();
  if (!raw || raw.startsWith('-')) return 0;
  if (/^\d+(?:[.,]\d{3})+$/.test(raw)) {
    return Math.max(0, Math.floor(Number(raw.replace(/[.,]/g, '')) || 0));
  }
  if (/^\d+[.,]\d{1,2}$/.test(raw)) {
    return Math.max(0, Math.floor(Number(raw.replace(',', '.')) || 0));
  }
  const digits = raw.replace(/\D/g, '');
  return digits ? Math.max(0, Math.floor(Number(digits) || 0)) : 0;
}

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
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim();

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

let ephemeralOrdKey = '';

function getOrderHmacSecret(env: Env): string {
  const envObj = env as unknown as Record<string, unknown>;
  let secret = String(
    envObj.SESSION_SECRET ||
      envObj.CRON_SECRET ||
      envObj.MARKETING_CRON_SECRET ||
      envObj.SETUP_TOKEN ||
      ''
  );
  if (!secret) {
    if (!ephemeralOrdKey) ephemeralOrdKey = rnd(32);
    secret = ephemeralOrdKey;
  }
  return secret;
}

export async function signOrderDraftToken(env: Env, code: string, phone: string): Promise<string> {
  const secret = getOrderHmacSecret(env);
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode(`${code}:${phone}`));
  return hex(sig).slice(0, 32);
}

export async function signOrderReceiptToken(env: Env, code: string, phone: string): Promise<string> {
  const secret = getOrderHmacSecret(env);
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode(`rcpt:${code}:${phone}`));
  return hex(sig).slice(0, 32);
}

export function fmtVndInt(num: number): string {
  const intVal = Math.round(num);
  return String(intVal).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + 'đ';
}

export function parseAndValidateBudget(raw: unknown): string {
  const txt = s(raw, 60);
  if (!txt) return '';
  const negRe = /-\s*\d/g;
  let nm: RegExpExecArray | null;
  while ((nm = negRe.exec(txt))) {
    const before = txt.slice(0, nm.index).trimEnd();
    if (!before || !/[\dđdkmr]$/i.test(before)) {
      throw bad('Ngân sách phải lớn hơn 0đ (không nhập 0 hoặc số âm)', 400);
    }
  }
  const singleMatch = /^\s*([\d.,\s]+)\s*(?:đ|vnđ|vnd)?\s*$/i.exec(txt);
  if (singleMatch) {
    const digits = singleMatch[1].replace(/\D/g, '');
    if (!digits) throw bad('Ngân sách không hợp lệ', 400);
    const num = Number(digits);
    if (!Number.isFinite(num) || num <= 0) {
      throw bad('Ngân sách phải lớn hơn 0đ (không nhập 0 hoặc số âm)', 400);
    }
    return fmtVndInt(num);
  }
  const rangeMatch = /^\s*([\d.,\s]+)\s*(?:đ|vnđ|vnd)?\s*[-–—~]\s*([\d.,\s]+)\s*(?:đ|vnđ|vnd)?\s*$/i.exec(txt);
  if (rangeMatch) {
    const d1 = rangeMatch[1].replace(/\D/g, '');
    const d2 = rangeMatch[2].replace(/\D/g, '');
    const n1 = Number(d1);
    const n2 = Number(d2);
    if (!d1 || !d2 || !Number.isFinite(n1) || !Number.isFinite(n2) || n1 <= 0 || n2 <= 0) {
      throw bad('Ngân sách phải lớn hơn 0đ (không nhập 0 hoặc số âm)', 400);
    }
    return `${fmtVndInt(n1)} - ${fmtVndInt(n2)}`;
  }
  const numTokens = txt.match(/\d[\d.,]*/g) || [];
  for (const tok of numTokens) {
    const cleaned = tok.replace(/[.,]/g, '');
    if (cleaned && Number(cleaned) <= 0) {
      throw bad('Ngân sách phải lớn hơn 0đ (không nhập 0 hoặc số âm)', 400);
    }
  }
  return txt;
}

export const vnNowMins = () => {
  const v = vnParts();
  return v.hour * 60 + v.min;
};

export const isSameDayCutoffVN = () => vnNowMins() > 17 * 60 + 30;

export const minHourTodayVN = () => Math.min(20, Math.max(8, Math.ceil((vnNowMins() + 240) / 60)));

export function validateSchedule(dateRaw: any, timeRaw: any) {
  const ds = s(dateRaw, 20);
  const ts = s(timeRaw, 40);
  if (!ds) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ds)) throw bad('Ngày nhận không hợp lệ');
  const today = vnParts().date;
  if (ds < today) throw bad('Không được chọn ngày nhận trước ngày hiện tại');
  if (ds === today) {
    if (isSameDayCutoffVN()) throw bad('Hôm nay đã hết khung giờ nhận đơn mới, vui lòng chọn từ ngày mai');
    const minH = minHourTodayVN();
    if (ts) {
      const m = /\b(\d{1,2})(?:[:hH](\d{2}))?/.exec(ts);
      if (m && Number(m[1]) < minH) {
        throw bad(`Nếu nhận hôm nay, vui lòng chọn giờ từ ${minH}h00 trở về sau`);
      }
    }
  }
}

export async function limit(env: Env, key: string, max: number, mins: number) {
  const now = Date.now();
  const since = now - mins * 6e4;
  if (Math.random() < 0.05) {
    await env.DB.prepare('DELETE FROM rate WHERE t<?').bind(now - 2 * 3600_000).run().catch(() => {});
  }
  const r = await env.DB.prepare('SELECT COUNT(*) c FROM rate WHERE k=? AND t>?').bind(key, since).first<{ c: number }>();
  if ((r?.c || 0) >= max) throw bad('Bạn thao tác quá nhiều lần, vui lòng thử lại sau', 429);
  await env.DB.prepare('INSERT INTO rate(k,t) VALUES(?,?)').bind(key, now).run();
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
    'SELECT u.id,u.email,u.name,u.role,u.locked,u.permissions,u.last_login_at,x.expires FROM sessions x JOIN users u ON u.id=x.user_id WHERE x.token_hash=? AND x.expires>?'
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
  const nextExp = now + IDLE_MS;
  if (nextExp - Number(u.expires || 0) > 60_000) {
    await env.DB.prepare('UPDATE sessions SET expires=? WHERE token_hash=?').bind(nextExp, th).run();
  }
  const { expires: _expires, ...safeUser } = u;
  return { ...safeUser, permissions: perms };
}

export async function optionalAuthUser(req: Request, env: Env): Promise<Row | null> {
  const c = /(?:^|; )s=([^;]+)/.exec(req.headers.get('cookie') || '');
  const bh = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') || '');
  const tok = bh?.[1] || c?.[1];
  if (!tok || tok.startsWith('tf_ai_')) return null;
  if (!bh && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    try {
      checkCookieOrigin(req);
    } catch {
      return null;
    }
  }
  const th = await sha(tok);
  const now = Date.now();
  const u = await env.DB.prepare(
    'SELECT u.id,u.email,u.name,u.role,u.locked,u.permissions,u.last_login_at,x.expires FROM sessions x JOIN users u ON u.id=x.user_id WHERE x.token_hash=? AND x.expires>?'
  )
    .bind(th, now)
    .first<Row>();
  if (!u || u.locked) return null;
  const perms = resolveUserPerms(u.role, u.permissions);
  const nextExp = now + IDLE_MS;
  if (nextExp - Number(u.expires || 0) > 60_000) {
    await env.DB.prepare('UPDATE sessions SET expires=? WHERE token_hash=?').bind(nextExp, th).run().catch(() => {});
  }
  const { expires: _expires, ...safeUser } = u;
  return { ...safeUser, permissions: perms };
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

function normPromoBound(raw: any, endOfDay: boolean): string {
  const v = String(raw || '').trim().replace('T', ' ');
  if (!v) return '';
  const vn = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(v);
  if (vn) {
    const d = `${vn[3]}-${vn[2].padStart(2, '0')}-${vn[1].padStart(2, '0')}`;
    const hm = vn[4] ? `${vn[4].padStart(2, '0')}:${vn[5]}` : endOfDay ? '23:59' : '00:00';
    return `${d} ${hm}`;
  }
  return v.length === 10 ? v + (endOfDay ? ' 23:59' : ' 00:00') : v.slice(0, 16);
}

export function parsePromoBounds(x: Row) {
  return {
    s1: normPromoBound(x.starts, false),
    e1: normPromoBound(x.ends, true),
  };
}

export function isPromoExpired(x: Row, now = nowVN()): boolean {
  const { e1 } = parsePromoBounds(x);
  return Boolean(e1 && e1 < now);
}

export async function deactivateExpiredPromotions(db: D1Database): Promise<number> {
  const now = nowVN();
  const rows = (await db.prepare('SELECT id, starts, ends FROM promotions WHERE active=1').all<Row>()).results;
  const expiredIds = rows
    .filter((x) => isPromoExpired(x, now))
    .map((x) => Number(x.id))
    .filter((id) => id > 0);
  if (!expiredIds.length) return 0;
  await db
    .prepare(`UPDATE promotions SET active=0 WHERE id IN (${expiredIds.map(() => '?').join(',')})`)
    .bind(...expiredIds)
    .run();
  return expiredIds.length;
}

export async function promos(db: D1Database) {
  const now = nowVN();
  const rows = (await db.prepare('SELECT * FROM promotions WHERE active=1').all<Row>()).results;
  const expiredIds: number[] = [];
  const activeRows = rows.filter((x) => {
    const { s1, e1 } = parsePromoBounds(x);
    if (e1 && e1 < now) {
      const id = Number(x.id);
      if (id > 0) expiredIds.push(id);
      return false;
    }
    if (s1 && s1 > now) return false;
    return true;
  });
  if (expiredIds.length) {
    await db
      .prepare(`UPDATE promotions SET active=0 WHERE id IN (${expiredIds.map(() => '?').join(',')})`)
      .bind(...expiredIds)
      .run();
  }
  return activeRows;
}

export async function visiblePromos(db: D1Database) {
  const now = nowVN();
  const rows = (await db.prepare('SELECT * FROM promotions WHERE active=1 ORDER BY id DESC').all<Row>()).results;
  const expiredIds: number[] = [];
  const out = rows
    .filter((x) => {
      const { e1 } = parsePromoBounds(x);
      if (e1 && e1 < now) {
        const id = Number(x.id);
        if (id > 0) expiredIds.push(id);
        return false;
      }
      return true;
    })
    .map((x): Row => {
      const { s1 } = parsePromoBounds(x);
      const upcoming = Boolean(s1 && s1 > now);
      return {
        ...x,
        is_upcoming: upcoming,
        is_started: !upcoming,
      };
    });
  if (expiredIds.length) {
    await db
      .prepare(`UPDATE promotions SET active=0 WHERE id IN (${expiredIds.map(() => '?').join(',')})`)
      .bind(...expiredIds)
      .run();
  }
  out.sort((a, b) => Number(a.is_upcoming) - Number(b.is_upcoming) || String(a.starts || '').localeCompare(String(b.starts || '')));
  return out;
}

export function applyPromo(p: Row, ps: Row[]) {
  if (p.price_mode !== 'fixed') return p;
  const origPrice = Number(p.price || 0);
  const rawSale = Number(p.sale_price || 0);
  const baseSale = rawSale > 0 && rawSale < origPrice ? rawSale : 0;
  const sellPrice = baseSale > 0 ? baseSale : origPrice;
  p.base_sale_price = baseSale;
  p.sell_price = sellPrice;
  let best = sellPrice;
  let promoId = 0;
  let promoName = '';
  for (const x of ps) {
    if (!x.category_id || Number(x.category_id) === Number(p.category_id)) {
      const dtype = String(x.discount_type || 'percent');
      let v = sellPrice;
      if (dtype === 'amount' && Number(x.discount_amount || 0) > 0) {
        v = Math.max(0, sellPrice - Number(x.discount_amount));
      } else if (Number(x.percent || 0) > 0) {
        v = Math.round((sellPrice * (100 - Number(x.percent))) / 100000) * 1000;
      }
      if (v > 0 && v < best) {
        best = v;
        promoId = Number(x.id || 0);
        promoName = String(x.name || '');
      }
    }
  }
  p.sale_price = best < origPrice ? best : 0;
  p.promo_id = promoId;
  p.promo_name = promoName;
  return p;
}

export const isImgUrl = (v: string) =>
  !v ||
  /^(\/assets\/|\/api\/media\/gdrive\?id=[a-zA-Z0-9_-]{10,120}(?:&[a-zA-Z0-9_=&-]+)?|https:\/\/|data:image\/(?:jpeg|png|webp|svg\+xml);(?:base64,[A-Za-z0-9+/=]+|utf8,.+))/.test(
    v
  );

export const normImg = (raw: any, keepRatio = false) => {
  let v = s(raw, 400000);
  if (!v) return '';
  if (v.startsWith('data:image/')) return v;
  v = v.slice(0, 500);
  const gdId = extractDriveFileId(v);
  if (gdId) return `/api/media/gdrive?id=${encodeURIComponent(gdId)}`;
  if (/^https:\/\/(?:lh\d+\.googleusercontent\.com|[a-z0-9-]+\.bp\.blogspot\.com)\//i.test(v)) {
    v = v.replace(/=(?:w|h|s)\d+(?:-[a-z0-9_]+)*$/i, (m) => (/-c(?:[=-]|$)/i.test(m) ? '=s600-c' : '=s0'));
  }
  if (/^https:\/\/ik\.imagekit\.io\//.test(v)) {
    if (keepRatio) {
      v = v
        .replace(/\/tr:[^/]+(?=\/)/g, '')
        .replace(/\?tr=[^&]*(&|$)/, (_, tail) => (tail ? '?' : ''))
        .replace(/&tr=[^&]*/g, '');
    } else if (/([?&]tr=)w-(?:900|1200),h-(?:720|960),fo-auto,q-(?:85|92)(?:,e-sharpen)?(?=&|$)/.test(v)) {
      v = v.replace(
        /([?&]tr=)w-(?:900|1200),h-(?:720|960),fo-auto,q-(?:85|92)(?:,e-sharpen)?(?=&|$)/,
        '$1w-1600,q-95,e-sharpen'
      );
    } else if (!/[?&]tr=/.test(v) && !/\/tr:/.test(v)) {
      v += (v.includes('?') ? '&' : '?') + 'tr=w-1600,q-95,e-sharpen';
    }
  }
  return v;
};

export const cleanPubDate = (v: any, fallback = '') => {
  const t = s(v, 25).replace('T', ' ');
  return /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?/.test(t) ? t.slice(0, 16) : fallback || nowVN();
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

const ALLOWED_HTML_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'p',
  'br',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'del',
  'ul',
  'ol',
  'li',
  'blockquote',
  'a',
  'img',
  'div',
  'span',
  'figure',
  'figcaption',
  'hr',
]);
const VOID_HTML_TAGS = new Set(['br', 'img', 'hr']);

const getTagAttr = (attrs: string, name: string): string => {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = re.exec(attrs);
  return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim();
};

const escAttrVal = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const sanitizeInlineStyle = (rawStyle: string, rawAlign = ''): string => {
  const out: string[] = [];
  const src = `${rawStyle};${rawAlign ? `text-align:${rawAlign}` : ''}`;
  const ta = /(?:^|;)\s*text-align\s*:\s*(left|center|right|justify)\s*(?:;|$)/i.exec(src);
  if (ta) out.push(`text-align:${ta[1].toLowerCase()}`);
  const fs = /(?:^|;)\s*font-size\s*:\s*(\d{1,2}(?:\.\d+)?)\s*px\s*(?:;|$)/i.exec(src);
  if (fs) {
    const px = Number(fs[1]);
    if (px >= 11 && px <= 36) out.push(`font-size:${px}px`);
  }
  return out.join(';');
};

export function sanitizePostContent(raw: any): string {
  let txt = String(raw ?? '').replace(/\r\n/g, '\n').replace(/\\n/g, '\n');
  txt = txt
    .replace(/<(script|style|iframe|object|embed|svg|math|form|textarea|select|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/?(?:script|style|iframe|object|embed|svg|math|form|input|button|textarea|select|meta|link|base|noscript)\b[^>]*>/gi, '')
    .replace(/\b(?:javascript|vbscript)\s*:/gi, '');

  if (/<(?:h[1-6]|p|div|ul|ol|li|blockquote|b|strong|i|em|u|s|strike|del|span|figure|figcaption|img|a|br|hr)\b/i.test(txt)) {
    txt = txt.replace(/<(\/?)([a-zA-Z0-9-]+)([^>]*)>/g, (_m, slash: string, tagRaw: string, attrsRaw: string) => {
      const tag = tagRaw.toLowerCase();
      if (!ALLOWED_HTML_TAGS.has(tag)) return '';
      if (slash) return VOID_HTML_TAGS.has(tag) ? '' : `</${tag}>`;

      const safeAttrs: string[] = [];
      const styleVal = sanitizeInlineStyle(getTagAttr(attrsRaw, 'style'), getTagAttr(attrsRaw, 'align'));
      if (styleVal) safeAttrs.push(`style="${escAttrVal(styleVal)}"`);

      if (tag === 'a') {
        const href = getTagAttr(attrsRaw, 'href');
        if (href && (/^https?:\/\//i.test(href) || /^\/(?!\/)/.test(href))) {
          safeAttrs.push(`href="${escAttrVal(href)}"`);
          if (/^https?:\/\//i.test(href)) safeAttrs.push('target="_blank"', 'rel="noopener noreferrer"');
        }
      } else if (tag === 'img') {
        const src = getTagAttr(attrsRaw, 'src');
        const cleanedSrc = normImg(src, true);
        if (!cleanedSrc || !isImgUrl(cleanedSrc)) return '';
        safeAttrs.push(`src="${escAttrVal(cleanedSrc)}"`);
        const alt = getTagAttr(attrsRaw, 'alt').slice(0, 200);
        if (alt) safeAttrs.push(`alt="${escAttrVal(alt)}"`);
        safeAttrs.push('loading="lazy"', 'referrerpolicy="no-referrer"');
      }

      return `<${tag}${safeAttrs.length ? ' ' + safeAttrs.join(' ') : ''}>`;
    });
  }
  return txt.trim().slice(0, 80000);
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

export function cleanPostInput(b: Row, canPublish = true, fallbackPubDate = '') {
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
    published_at: cleanPubDate(b.published_at, fallbackPubDate),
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

  const slugRaw = s(b.slug, 120);
  const slugVal = slugRaw ? (/^[a-z0-9-]+$/.test(slugRaw) ? slugRaw : slugify(slugRaw)) : slugify(s(b.name, 200));
  const o: Row = {
    code: s(b.code, 40),
    slug: slugVal,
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
  return {
    ...p,
    image: normImg(p.image),
    ...(Array.isArray(p.images) ? { images: p.images.map((x: unknown) => normImg(x)) } : {}),
    specs_obj: parseSpecs(p.specs),
  };
}

export const CATEGORY_CODE_PREFIXES: Array<{ match: string[]; prefix: string }> = [
  { match: ['hoa cuoi tinh yeu', 'hoa-cuoi-tinh-yeu', 'hoa cuoi'], prefix: 'HCTY' },
  { match: ['hoa sinh nhat', 'hoa-sinh-nhat'], prefix: 'HSNH' },
  { match: ['hoa khai truong', 'hoa-khai-truong'], prefix: 'HKTR' },
  { match: ['hoa tot nghiep', 'hoa-tot-nghiep'], prefix: 'HTN' },
  { match: ['hoa tulip', 'hoa-tulip'], prefix: 'HTUL' },
  { match: ['hoa lan', 'hoa-lan'], prefix: 'HLAN' },
  { match: ['gio qua trai cay', 'gio-qua-trai-cay'], prefix: 'GQTC' },
  { match: ['hoa vieng', 'hoa-vieng'], prefix: 'HVI' },
  { match: ['thiet ke theo yeu cau', 'theo-yeu-cau'], prefix: 'TKYC' },
];

export function getCategoryCodePrefix(catNameOrSlug?: unknown): string {
  const key = norm(String(catNameOrSlug || '')).replace(/[^a-z0-9]+/g, ' ').trim();
  if (!key) return 'SP';
  for (const item of CATEGORY_CODE_PREFIXES) {
    if (item.match.some((m) => m.replace(/-/g, ' ') === key)) return item.prefix;
  }
  for (const item of CATEGORY_CODE_PREFIXES) {
    if (item.match.some((m) => key.includes(m.replace(/-/g, ' ')))) return item.prefix;
  }
  const abbr = key
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return (abbr || 'SP').slice(0, 6);
}

export function nextCategoryProductCode(prefixRaw: string, usedCodes: Set<string>): string {
  const prefix = String(prefixRaw || 'SP').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'SP';
  const rx = new RegExp(`^TF-${prefix}-(\\d+)$`, 'i');
  let maxNum = 0;
  for (const existing of usedCodes) {
    const m = rx.exec(String(existing || '').trim());
    if (m) maxNum = Math.max(maxNum, Number(m[1]) || 0);
  }
  let num = maxNum + 1;
  let candidate = `TF-${prefix}-${String(num).padStart(3, '0')}`;
  while (usedCodes.has(candidate.toUpperCase())) {
    num++;
    candidate = `TF-${prefix}-${String(num).padStart(3, '0')}`;
  }
  usedCodes.add(candidate.toUpperCase());
  return candidate;
}

export const PRODUCT_TRASH_RETENTION_DAYS = 30;

export function getProductTrashCutoffStamp(retentionDays = PRODUCT_TRASH_RETENTION_DAYS): string {
  const days = Math.max(1, Math.floor(retentionDays));
  const cutoff = new Date(Date.now() + 7 * 3600000 - days * 86400000);
  return cutoff.toISOString().slice(0, 16).replace('T', ' ');
}

export async function purgeExpiredTrashedProducts(
  db: D1Database,
  retentionDays = PRODUCT_TRASH_RETENTION_DAYS
): Promise<number> {
  const cutoff = getProductTrashCutoffStamp(retentionDays);
  const expiredRows = (
    await db
      .prepare(
        "SELECT id FROM products WHERE COALESCE(TRIM(deleted_at),'')!='' AND LENGTH(TRIM(deleted_at))>=10 AND SUBSTR(TRIM(deleted_at),1,10) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND REPLACE(SUBSTR(TRIM(deleted_at),1,16),'T',' ')<=? LIMIT 500"
      )
      .bind(cutoff)
      .all<{ id: number }>()
  ).results;
  const ids = expiredRows.map((r) => Number(r.id)).filter((id) => id > 0);
  if (!ids.length) return 0;
  let purged = 0;
  for (let i = 0; i < ids.length; i += 80) {
    const chunk = ids.slice(i, i + 80);
    const ph = chunk.map(() => '?').join(',');
    await db.prepare(`DELETE FROM product_images WHERE product_id IN (${ph})`).bind(...chunk).run().catch(() => {});
    const res = await db.prepare(`DELETE FROM products WHERE id IN (${ph})`).bind(...chunk).run();
    purged += Number(res.meta?.changes || 0);
  }
  return purged;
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
  let addLogo = false;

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
    addLogo = fd.get('add_logo') === '1' || fd.get('add_logo') === 'true';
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
    addLogo = !!b.add_logo;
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
    finalUrl = `data:${detected.mime};base64,${bytesToBase64(bytes)}${addLogo ? '#tfwm' : ''}`;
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

export async function replaceMediaImageFile(req: Request, env: Env, row: Row) {
  const ct = (req.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('multipart/form-data')) {
    throw bad('Yêu cầu multipart/form-data chứa tệp ảnh mới');
  }
  const fd = await req.formData();
  const f = fd.get('file');
  if (!f || typeof f === 'string') throw bad('Thiếu tệp hình ảnh (field "file")');
  const bytes = new Uint8Array(await (f as File).arrayBuffer());
  if (!bytes.length) throw bad('Tệp ảnh rỗng');
  if (bytes.length > 5 * 1024 * 1024) throw bad('Dung lượng ảnh tối đa 5MB');

  const detected = inspectImageBytes(bytes);
  if (!detected) throw bad('Định dạng ảnh không hợp lệ (JPG, PNG hoặc WebP)');

  const usageType = String(row.usage_type || 'general');
  const keepRatio =
    fd.get('keepRatio') === '1' ||
    fd.get('keepRatio') === 'true' ||
    ['banner', 'partner_logo', 'brand_logo', 'cover', 'category'].includes(usageType);
  const addLogo = fd.get('add_logo') === '1' || fd.get('add_logo') === 'true';

  const origName = s((f as File).name, 120) || String(row.filename || `tflora-${row.id}`);
  const safeBase = (origName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-') || 'tflora').slice(0, 60);
  const safeName = `${safeBase}.${detected.ext}`;
  const digest = await shaBytes(bytes);

  let nextUrl = '';
  let nextStorage = 'inline';
  let nextExternalId = '';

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
    nextUrl = keepRatio ? rawUrl : normImg(rawUrl);
    nextStorage = 'imagekit';
    nextExternalId = s(ikData.fileId, 120);
  } else {
    if (bytes.length > 280_000) {
      throw bad(
        'Hệ thống chưa cấu hình ImageKit nên chỉ lưu ảnh trực tiếp dưới 270KB. Vui lòng nén nhẹ ảnh hoặc cấu hình ImageKit.',
        400
      );
    }
    nextUrl = `data:${detected.mime};base64,${bytesToBase64(bytes)}${addLogo ? '#tfwm' : ''}`;
    nextStorage = 'inline';
  }

  const oldUrl = String(row.url || '').trim();
  const oldStorage = String(row.storage || '');
  const oldExternalId = String(row.external_id || '');
  const oldBase = oldUrl.split('?')[0];
  const canMatchBase = /^https:\/\/ik\.imagekit\.io\//i.test(oldBase);

  await env.DB.prepare('UPDATE media SET url=?, filename=?, mime=?, size=?, storage=?, external_id=?, sha256=? WHERE id=?')
    .bind(nextUrl, safeName, detected.mime, bytes.length, nextStorage, nextExternalId, digest, row.id)
    .run();

  if (oldUrl && nextUrl && oldUrl !== nextUrl) {
    const nextKeepRatioUrl = normImg(nextUrl, true);
    const matchClause = canMatchBase ? '(url=? OR url LIKE ?)' : 'url=?';
    const imgMatchClause = canMatchBase ? '(image=? OR image LIKE ?)' : 'image=?';
    const logoMatchClause = canMatchBase ? '(logo=? OR logo LIKE ?)' : 'logo=?';
    const args = canMatchBase ? [nextUrl, oldUrl, `${oldBase}%`] : [nextUrl, oldUrl];
    const argsKr = canMatchBase ? [nextKeepRatioUrl, oldUrl, `${oldBase}%`] : [nextKeepRatioUrl, oldUrl];

    await Promise.all([
      env.DB.prepare(`UPDATE products SET image=? WHERE ${imgMatchClause}`).bind(...args).run().catch(() => {}),
      env.DB.prepare(`UPDATE product_images SET url=? WHERE ${matchClause}`).bind(...args).run().catch(() => {}),
      env.DB.prepare(`UPDATE categories SET image=? WHERE ${imgMatchClause}`).bind(...argsKr).run().catch(() => {}),
      env.DB.prepare(`UPDATE posts SET image=? WHERE ${imgMatchClause}`).bind(...argsKr).run().catch(() => {}),
      env.DB.prepare(`UPDATE banners SET image=? WHERE ${imgMatchClause}`).bind(...argsKr).run().catch(() => {}),
      env.DB.prepare(`UPDATE partners SET logo=? WHERE ${logoMatchClause}`).bind(...argsKr).run().catch(() => {}),
    ]);
  }

  if (oldStorage === 'imagekit' && oldExternalId && oldExternalId !== nextExternalId && env.IMAGEKIT_PRIVATE_KEY) {
    await fetch(`https://api.imagekit.io/v1/files/${encodeURIComponent(oldExternalId)}`, {
      method: 'DELETE',
      headers: { authorization: 'Basic ' + btoa(`${env.IMAGEKIT_PRIVATE_KEY}:`) },
    }).catch(() => {});
  }

  return env.DB.prepare('SELECT m.*, c.name category_name FROM media m LEFT JOIN categories c ON c.id=m.category_id WHERE m.id=?')
    .bind(row.id)
    .first<Row>();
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

function shuffleRows<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

export async function getBestSellerIdSet(db: D1Database, topPerCat = 2): Promise<Set<number>> {
  const rows = (
    await db
      .prepare(
        `SELECT id FROM (
          SELECT p.id,
                 ROW_NUMBER() OVER (
                   PARTITION BY p.category_id
                   ORDER BY (SELECT COALESCE(SUM(qty),0) FROM order_items WHERE product_id=p.id) DESC, p.is_new ASC, p.featured DESC, p.id DESC
                 ) rn
          FROM products p
          JOIN categories c ON c.id=p.category_id
          WHERE p.visible=1 AND COALESCE(TRIM(p.deleted_at),'')='' AND c.visible=1
        ) WHERE rn<=?`
      )
      .bind(Math.max(1, Math.min(5, topPerCat)))
      .all<{ id: number }>()
  ).results;
  return new Set(rows.map((r) => Number(r.id)));
}

export async function getHomePayload(db: D1Database, pv = false) {
  const now = nowVN();
  const prodCond = pv ? "COALESCE(TRIM(deleted_at),'')=''" : "visible=1 AND COALESCE(TRIM(deleted_at),'')=''";
  const prodCondP = pv ? "COALESCE(TRIM(p.deleted_at),'')=''" : "p.visible=1 AND COALESCE(TRIM(p.deleted_at),'')=''";
  const postCond = pv
    ? "COALESCE(TRIM(p.deleted_at),'')=''"
    : "COALESCE(TRIM(p.deleted_at),'')='' AND p.status='published' AND (COALESCE(p.published_at,'')='' OR REPLACE(p.published_at,'T',' ')<=?)";
  const postArgs = pv ? [] : [now];

  const [stRes, catsRes, banRes, parRes, ps, displayPs, bestIds, bestCandRes, catProdRes, postsRes, guideRes, hintsRes] = await Promise.all([
    db.prepare('SELECT k,v FROM settings').all<Row>(),
    db
      .prepare(
        'SELECT id,name,slug,parent_id,description,image,seo_title,seo_desc,seo_content,seo_keywords FROM categories WHERE visible=1 ORDER BY sort,id'
      )
      .all<Row>(),
    db.prepare('SELECT * FROM banners WHERE active=1 ORDER BY sort,id').all<Row>(),
    db.prepare('SELECT * FROM partners WHERE active=1 ORDER BY sort,id').all<Row>(),
    promos(db),
    visiblePromos(db),
    getBestSellerIdSet(db, 2),
    db
      .prepare(
        `SELECT * FROM (
          SELECT p.*, c.slug _cat_slug,
                 (SELECT COALESCE(SUM(qty),0) FROM order_items WHERE product_id=p.id) _sold,
                 ROW_NUMBER() OVER (
                   PARTITION BY p.category_id
                   ORDER BY (SELECT COALESCE(SUM(qty),0) FROM order_items WHERE product_id=p.id) DESC, p.is_new ASC, p.featured DESC, p.id DESC
                 ) rn
          FROM products p
          JOIN categories c ON c.id=p.category_id
          WHERE ${prodCondP} AND c.visible=1
        ) WHERE rn<=4 ORDER BY category_id, rn`
      )
      .all<Row>(),
    db
      .prepare(
        `SELECT * FROM (SELECT p.*, (SELECT COALESCE(SUM(qty),0) FROM order_items WHERE product_id=p.id) _sold, ROW_NUMBER() OVER (PARTITION BY p.category_id ORDER BY p.is_new DESC, (SELECT COALESCE(SUM(qty),0) FROM order_items WHERE product_id=p.id) DESC, p.id DESC) rn FROM products p WHERE p.category_id IS NOT NULL AND ${prodCond}) WHERE rn<=5 ORDER BY category_id, is_new DESC, _sold DESC, id DESC`
      )
      .all<Row>(),
    db
      .prepare(
        `SELECT p.id,p.title,p.slug,p.excerpt,p.image,p.tags,COALESCE(NULLIF(p.published_at,''),p.created_at) published_at,p.created_at,c.name category,c.slug category_slug FROM posts p LEFT JOIN post_categories c ON c.id=p.category_id WHERE ${postCond} ORDER BY COALESCE(NULLIF(p.published_at,''),p.created_at) DESC,p.id DESC LIMIT 4`
      )
      .bind(...postArgs)
      .all<Row>(),
    db
      .prepare(
        `SELECT p.id,p.title,p.slug,p.excerpt,p.image,p.tags,COALESCE(NULLIF(p.published_at,''),p.created_at) published_at,p.created_at,c.name category,c.slug category_slug FROM posts p LEFT JOIN post_categories c ON c.id=p.category_id WHERE ${postCond} AND c.slug='cach-chon-hoa' ORDER BY COALESCE(NULLIF(p.published_at,''),p.created_at) DESC,p.id DESC LIMIT 4`
      )
      .bind(...postArgs)
      .all<Row>(),
    db.prepare(`SELECT name,slug FROM products WHERE ${prodCond} ORDER BY id DESC LIMIT 12`).all<Row>(),
  ]);

  // Group top candidates per visible category, then rotate 1 candidate per category across ALL visible categories
  const candsByCat = new Map<string, Row[]>();
  for (const row of bestCandRes.results) {
    const { rn: _rn, _sold: _s, _cat_slug: catSlug, ...item } = row;
    const key = String(catSlug || item.category_id);
    const list = candsByCat.get(key) || [];
    list.push({ ...item, image: normImg(item.image), is_best: 1, is_new: 0 });
    candsByCat.set(key, list);
  }
  const allVisibleKeys = shuffleRows([...candsByCat.keys()]);
  const onePerCat: Row[] = [];
  for (const sl of allVisibleKeys) {
    const cands = candsByCat.get(sl) || [];
    if (!cands.length) continue;
    const pick = cands[Math.floor(Math.random() * cands.length)];
    onePerCat.push(pick);
  }
  const rotatedBest = onePerCat.slice(0, 5);
  for (const bItem of rotatedBest) bestIds.add(Number(bItem.id));

  const byCat: Record<string, Row[]> = {};
  for (const row of catProdRes.results) {
    const { rn: _rn, _sold: _s, ...item } = row;
    const key = String(item.category_id);
    if (!byCat[key]) byCat[key] = [];
    const isBest = bestIds.has(Number(item.id)) ? 1 : 0;
    byCat[key].push({ ...item, image: normImg(item.image), is_best: isBest, is_new: isBest ? 0 : item.is_new });
  }

  return {
    settings: Object.fromEntries(stRes.results.map((x) => [x.k, x.v])),
    categories: catsRes.results.map((c) => ({ ...c, image: normImg(c.image, true) })),
    banners: banRes.results.map((b) => ({ ...b, image: normImg(b.image, true) })),
    partners: parRes.results.map((p) => ({ ...p, logo: normImg(p.logo, true) })),
    active_promos: displayPs,
    applicable_promos: ps,
    best: rotatedBest,
    posts: postsRes.results.map((p) => ({ ...p, image: normImg(p.image, true) })),
    guide: guideRes.results.map((p) => ({ ...p, image: normImg(p.image, true) })),
    by_cat: byCat,
    prod_hints: hintsRes.results.map((x) => x.name).filter(Boolean),
    prod_links: hintsRes.results,
  };
}

const BIN_TO_BANK: Record<string, string> = {
  '970436': 'VCB',
  '970422': 'MB',
  '970407': 'TCB',
  '970415': 'ICB',
  '970418': 'BIDV',
  '970416': 'ACB',
  '970405': 'VBA',
  '970403': 'STB',
  '970423': 'TPB',
  '970432': 'VPB',
  '970441': 'VIB',
  '970437': 'HDB',
  '970443': 'SHB',
  '970426': 'MSB',
  '970448': 'OCB',
  '970431': 'EIB',
  '970428': 'NAB',
  '970449': 'LPB',
  '970429': 'SCB',
  '970414': 'OJB',
  '970427': 'VAB',
  '970433': 'VIETBANK',
  '970454': 'BVB',
};

function parseEmvTlv(raw: string): { id: string; val: string }[] | null {
  const out: { id: string; val: string }[] = [];
  let i = 0;
  while (i + 4 <= raw.length) {
    const id = raw.slice(i, i + 2);
    const lenStr = raw.slice(i + 2, i + 4);
    if (!/^\d{2}$/.test(lenStr)) return null;
    const len = Number(lenStr);
    const start = i + 4;
    if (start + len > raw.length) return null;
    out.push({ id, val: raw.slice(start, start + len) });
    i = start + len;
  }
  return i === raw.length && out.length > 0 ? out : null;
}

function encodeEmvTlv(items: { id: string; val: string }[]): string {
  return items
    .map((item) => {
      const len = String(item.val.length).padStart(2, '0');
      return `${item.id}${len}${item.val}`;
    })
    .join('');
}

export function crc16Ccitt(str: string): string {
  const bytes = enc.encode(str);
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function parseEmvBankInfo(rawPayload: string): { bin: string; bank_code: string; bank_account: string; bank_owner: string } {
  const raw = String(rawPayload || '').trim();
  const empty = { bin: '', bank_code: '', bank_account: '', bank_owner: '' };
  if (!raw.startsWith('000201')) return empty;
  const top = parseEmvTlv(raw);
  if (!top) return empty;
  let bin = '';
  let bankAccount = '';
  const tag38 = top.find((x) => x.id === '38' || x.id === '39');
  if (tag38) {
    const sub = parseEmvTlv(tag38.val);
    const t01 = sub?.find((x) => x.id === '01');
    if (t01) {
      const deep = parseEmvTlv(t01.val);
      if (deep) {
        bin = deep.find((x) => x.id === '00')?.val || '';
        bankAccount = deep.find((x) => x.id === '01')?.val || '';
      } else {
        bankAccount = t01.val;
      }
    }
  }
  const owner = top.find((x) => x.id === '59')?.val || '';
  return {
    bin,
    bank_code: BIN_TO_BANK[bin] || '',
    bank_account: bankAccount,
    bank_owner: owner,
  };
}

export function buildDynamicEmvQr(rawPayload: string, amount: number, addInfo = ''): string {
  const raw = String(rawPayload || '').trim();
  if (!raw || !raw.startsWith('000201')) return '';
  const parsed = parseEmvTlv(raw);
  if (!parsed) return '';

  const tags = parsed.filter((x) => x.id !== '63');
  const setTag = (id: string, val: string) => {
    const idx = tags.findIndex((x) => x.id === id);
    if (idx >= 0) tags[idx] = { id, val };
    else tags.push({ id, val });
  };

  const amt = Math.max(0, Math.round(Number(amount) || 0));
  if (amt > 0) {
    setTag('01', '12');
    if (!tags.some((x) => x.id === '53')) setTag('53', '704');
    if (!tags.some((x) => x.id === '58')) setTag('58', 'VN');
    setTag('54', String(amt));
  }

  const cleanInfo = norm(String(addInfo || ''))
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, 25);

  if (cleanInfo) {
    const existing62 = tags.find((x) => x.id === '62');
    const sub62 = existing62 ? parseEmvTlv(existing62.val) || [] : [];
    const filtered = sub62.filter((x) => x.id !== '08');
    filtered.push({ id: '08', val: cleanInfo });
    filtered.sort((a, b) => a.id.localeCompare(b.id));
    setTag('62', encodeEmvTlv(filtered));
  }

  tags.sort((a, b) => a.id.localeCompare(b.id));
  const bodyStr = encodeEmvTlv(tags) + '6304';
  return bodyStr + crc16Ccitt(bodyStr);
}

export function editDist(a: string, b: string, maxDist = 4): number {
  const m = a.length;
  const nLen = b.length;
  if (Math.abs(m - nLen) > maxDist) return maxDist + 1;
  if (!m) return nLen;
  if (!nLen) return m;
  let prev = new Array<number>(nLen + 1);
  let curr = new Array<number>(nLen + 1);
  for (let j = 0; j <= nLen; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= nLen; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[nLen];
}

export function fuzzyTextScore(queryRaw: string, targetRaw: string): number {
  const nq = norm(String(queryRaw || '')).replace(/\s+/g, ' ').trim();
  const nt = norm(String(targetRaw || '')).replace(/\s+/g, ' ').trim();
  if (!nq || !nt) return 0;
  if (nt === nq) return 120;
  if (nt.startsWith(nq)) return 100;
  if (nt.includes(nq)) return 88;
  const cq = nq.replace(/[^a-z0-9]/g, '');
  const ct = nt.replace(/[^a-z0-9]/g, '');
  if (cq.length >= 3 && ct.includes(cq)) return 82;

  const qTokens = nq.split(/\s+/).filter(Boolean);
  const tTokens = nt.split(/\s+/).filter(Boolean);
  if (!qTokens.length || !tTokens.length) return 0;

  let matchedTokens = 0;
  let score = 0;
  for (const qt of qTokens) {
    let bestTok = 0;
    const maxTokDist = qt.length >= 6 ? 2 : qt.length >= 3 ? 1 : 0;
    for (const tt of tTokens) {
      if (tt === qt) {
        bestTok = 24;
        break;
      }
      if (qt.length >= 2 && (tt.startsWith(qt) || tt.includes(qt))) {
        bestTok = Math.max(bestTok, 18);
      } else if (qt.length >= 3 && maxTokDist > 0) {
        const d = editDist(qt, tt, maxTokDist);
        if (d <= maxTokDist) {
          bestTok = Math.max(bestTok, d === 1 ? 13 : 9);
        } else if (tt.length > qt.length + 1) {
          const pref = tt.slice(0, qt.length);
          const dp = editDist(qt, pref, 1);
          if (dp <= 1) bestTok = Math.max(bestTok, 11);
        }
      }
    }
    if (bestTok > 0) {
      matchedTokens++;
      score += bestTok;
    }
  }

  if (cq.length >= 4 && ct.length >= 4) {
    const maxPhraseDist = Math.min(3, Math.max(1, Math.floor(cq.length / 4)));
    if (Math.abs(cq.length - ct.length) <= maxPhraseDist) {
      const pd = editDist(cq, ct, maxPhraseDist);
      if (pd <= maxPhraseDist) score = Math.max(score, 76 - pd * 10);
    }
  }

  const ratio = matchedTokens / qTokens.length;
  if (matchedTokens === 0) return 0;
  if (qTokens.length >= 2 && ratio < 0.5) return 0;
  return score + Math.round(ratio * 20);
}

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

function mediaDedupKey(rawUrl: string): string {
  const u = normImg(rawUrl);
  if (!u) return '';
  if (u.startsWith('/api/media/gdrive')) {
    const id = extractDriveFileId(u);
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
  const externalId = isGdrive ? extractDriveFileId(url) : '';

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
    const keepRatio = item.usage_type === 'banner' || item.usage_type === 'partner_logo' || item.usage_type === 'brand_logo' || item.usage_type === 'cover';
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

export async function syncMissingProductImagesToMedia(db: D1Database, actorLabel = 'product-sync'): Promise<number> {
  const [prodsRes, prodImgsRes, sheetRes, catsRes, mediaRes] = await Promise.all([
    db
      .prepare(
        "SELECT id, name, category_id, image FROM products WHERE COALESCE(TRIM(deleted_at),'')='' AND COALESCE(TRIM(image),'')!='' ORDER BY id DESC"
      )
      .all<Row>(),
    db
      .prepare(
        "SELECT pi.url, pi.alt, pi.caption, p.name prod_name, p.category_id FROM product_images pi JOIN products p ON p.id=pi.product_id WHERE COALESCE(TRIM(p.deleted_at),'')='' AND COALESCE(TRIM(pi.url),'')!='' ORDER BY pi.id DESC"
      )
      .all<Row>(),
    db
      .prepare(
        "SELECT source_tab, category_name, name, image_url, gallery_json, product_json FROM marketing_sheet_products WHERE status='active' ORDER BY id DESC"
      )
      .all<Row>()
      .catch(() => ({ results: [] as Row[] })),
    db.prepare('SELECT id, name, slug FROM categories').all<Row>(),
    db.prepare('SELECT url, external_id FROM media').all<Row>(),
  ]);

  const seenKeys = new Set<string>();
  for (const row of mediaRes.results) {
    const k = mediaDedupKey(String(row.url || ''));
    if (k) seenKeys.add(k);
    if (row.external_id) seenKeys.add(`gdrive:${String(row.external_id)}`);
  }

  const catByName = new Map<string, number>();
  for (const c of catsRes.results) {
    const id = Number(c.id);
    if (c.name) catByName.set(norm(String(c.name)), id);
    if (c.slug) catByName.set(norm(String(c.slug)), id);
  }

  const candidates: MediaSeedItem[] = [];
  const checkAndPush = (urlRaw: unknown, item: Omit<MediaSeedItem, 'url'>) => {
    const rawStr = String(urlRaw || '').trim();
    if (!rawStr) return;
    const url = normImg(rawStr);
    if (!url || !isImgUrl(url)) return;
    const key = mediaDedupKey(url);
    if (!key || seenKeys.has(key)) return;
    seenKeys.add(key);
    candidates.push({ url, ...item });
  };

  for (const p of prodsRes.results) {
    checkAndPush(p.image, {
      alt: s(p.name, 200),
      category_id: p.category_id ? Number(p.category_id) : null,
      usage_type: 'product',
      is_owner_photo: 1,
    });
  }

  for (const pi of prodImgsRes.results) {
    checkAndPush(pi.url, {
      alt: s(pi.alt || pi.prod_name, 200),
      caption: s(pi.caption, 300),
      category_id: pi.category_id ? Number(pi.category_id) : null,
      usage_type: 'product',
      is_owner_photo: 1,
    });
  }

  for (const sh of sheetRes.results) {
    let parsed: Row = {};
    try {
      parsed = JSON.parse(String(sh.product_json || '{}')) as Row;
    } catch {}
    const cid =
      catByName.get(norm(String(sh.source_tab || sh.category_name || ''))) || null;
    const alt = s(sh.name || parsed.name, 200);
    const tags = s(parsed.tags, 300);
    checkAndPush(sh.image_url || parsed.image_url, {
      alt,
      category_id: cid,
      tags,
      keywords: tags,
      usage_type: 'product',
      is_owner_photo: 1,
    });
    let gal: unknown[] = [];
    try {
      gal = JSON.parse(String(sh.gallery_json || '[]'));
    } catch {}
    if (Array.isArray(gal)) {
      for (const gUrl of gal) {
        checkAndPush(gUrl, {
          alt,
          category_id: cid,
          tags,
          keywords: tags,
          usage_type: 'product',
          is_owner_photo: 1,
        });
      }
    }
  }

  if (!candidates.length) return 0;

  const stmts: D1PreparedStatement[] = candidates.map((item) => {
    const alt = s(item.alt, 200);
    const { storage, externalId, mime, filename } = inferMediaMeta(item.url, alt);
    return db
      .prepare(
        'INSERT INTO media(url,filename,mime,size,alt,caption,storage,external_id,uploaded_by,category_id,tags,keywords,usage_type,is_owner_photo,sha256) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
      )
      .bind(
        item.url,
        filename,
        mime,
        0,
        alt,
        s(item.caption, 300),
        storage,
        externalId,
        s(actorLabel, 120),
        item.category_id || null,
        cleanTags(item.tags),
        cleanTags(item.keywords),
        'product',
        1,
        ''
      );
  });

  for (let i = 0; i < stmts.length; i += 40) {
    await db.batch(stmts.slice(i, i + 40));
  }
  return stmts.length;
}

export function cleanSearchWords(raw: unknown): string {
  return norm(String(raw ?? ''))
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasSearchPhrase(hayWords: string, phraseWords: string): boolean {
  if (!hayWords || !phraseWords) return false;
  return (' ' + hayWords + ' ').includes(' ' + phraseWords + ' ');
}

function hasSearchToken(hayWords: string, tok: string): boolean {
  if (!hayWords || !tok) return false;
  if (tok.length <= 2) return (' ' + hayWords + ' ').includes(' ' + tok + ' ');
  return (' ' + hayWords + ' ').includes(' ' + tok) || hayWords.includes(tok);
}

export function scoreProductSearch(rawQ: string, row: Row, allowFuzzy = false): number {
  const nq = cleanSearchWords(rawQ);
  if (!nq) return 0;
  const qTokens = nq.split(' ').filter(Boolean);
  if (!qTokens.length) return 0;

  const pCodeRaw = norm(String(row.code || ''));
  const nqCompact = nq.replace(/\s+/g, '');
  const codeCompact = pCodeRaw.replace(/[^a-z0-9]/g, '');

  let codeScore = 0;
  if (nqCompact && codeCompact) {
    if (codeCompact === nqCompact) codeScore = 1000;
    else if (nqCompact.length >= 2 && codeCompact.startsWith(nqCompact)) codeScore = 720;
    else if (nqCompact.length >= 3 && codeCompact.includes(nqCompact)) codeScore = 540;
  }

  const pName = cleanSearchWords(row.name);
  const pCode = cleanSearchWords(row.code);
  const pSlug = cleanSearchWords(String(row.slug || '').replace(/-/g, ' '));
  const pCatName = cleanSearchWords(row.category_name);
  const pCatSlug = cleanSearchWords(String(row.category_slug || '').replace(/-/g, ' '));
  const SHAPE_WORDS = new Set(['ke', 'vong', 'lang', 'bo', 'gio', 'hop', 'chau', 'binh']);
  const pCatKw = cleanSearchWords(row.category_keywords)
    .split(' ')
    .filter((w) => w && !SHAPE_WORDS.has(w))
    .join(' ');
  const pCatMeta = [pCatSlug, pCatKw].filter(Boolean).join(' ');
  const pShort = cleanSearchWords(row.short_desc);
  const pSpecs = cleanSearchWords(row.specs);
  const pDesc = cleanSearchWords(row.description);

  const pPrimary = [pName, pCode, pSlug, pCatName, pCatMeta, pShort, pSpecs].filter(Boolean).join(' ');
  const pAll = [pPrimary, pDesc].filter(Boolean).join(' ');

  let matchedAll = 0;
  let matchedPrimary = 0;
  let tokScore = 0;
  for (const tok of qTokens) {
    const inAll = hasSearchToken(pAll, tok) || (tok.length >= 2 && codeCompact.includes(tok));
    if (!inAll) continue;
    matchedAll++;
    const inName = hasSearchToken(pName, tok);
    const inCatName = hasSearchToken(pCatName, tok);
    const inShort = hasSearchToken(pShort, tok);
    const inSpecs = hasSearchToken(pSpecs, tok);
    const inCatMeta = hasSearchToken(pCatMeta, tok);
    const inSlug = hasSearchToken(pSlug, tok);
    const inCode = hasSearchToken(pCode, tok) || (tok.length >= 2 && codeCompact.includes(tok));
    if (inName || inCode || inSlug || inCatName || inCatMeta || inShort || inSpecs) matchedPrimary++;
    if (inCode) tokScore += 75;
    if (inName) tokScore += (' ' + pName + ' ').includes(' ' + tok + ' ') ? 65 : 48;
    if (inCatName) tokScore += (' ' + pCatName + ' ').includes(' ' + tok + ' ') ? 56 : 40;
    if (inShort) tokScore += 24;
    if (inSpecs) tokScore += 20;
    if (inCatMeta) tokScore += 14;
    if (inSlug) tokScore += 14;
    if (hasSearchToken(pDesc, tok)) tokScore += 6;
  }

  if (codeScore > 0 || matchedAll === qTokens.length) {
    let phraseScore = 0;
    if (pName === nq) phraseScore += 600;
    else if (pName.startsWith(nq)) phraseScore += 480;
    else if (hasSearchPhrase(pName, nq)) phraseScore += 380;
    else if (nq.length >= 3 && pName.includes(nq)) phraseScore += 320;

    if (hasSearchPhrase(pSlug, nq)) phraseScore += 240;
    if (pCatName === nq) phraseScore += 320;
    else if (hasSearchPhrase(pCatName, nq)) phraseScore += 250;
    if (hasSearchPhrase(pCatMeta, nq)) phraseScore += 120;
    if (hasSearchPhrase(pShort, nq)) phraseScore += 130;
    if (hasSearchPhrase(pSpecs, nq)) phraseScore += 100;
    if (hasSearchPhrase(pDesc, nq)) phraseScore += 45;
    if (matchedPrimary === qTokens.length) phraseScore += 120;

    return Math.max(codeScore, phraseScore + tokScore);
  }

  if (allowFuzzy) {
    const fz = Math.max(
      fuzzyTextScore(rawQ, `${row.name || ''} ${row.code || ''}`),
      fuzzyTextScore(rawQ, `${row.category_name || ''} ${row.name || ''}`),
      fuzzyTextScore(rawQ, `${row.short_desc || ''}`)
    );
    return fz >= 48 ? fz : 0;
  }

  return 0;
}

export function scorePostSearch(rawQ: string, row: Row, allowFuzzy = false): number {
  const nq = cleanSearchWords(rawQ);
  if (!nq) return 0;
  const qTokens = nq.split(' ').filter(Boolean);
  if (!qTokens.length) return 0;

  const pTitle = cleanSearchWords(row.title);
  const pSlug = cleanSearchWords(String(row.slug || '').replace(/-/g, ' '));
  const pCat = cleanSearchWords(`${row.category || ''} ${String(row.category_slug || '').replace(/-/g, ' ')}`);
  const pTags = cleanSearchWords(row.tags);
  const pExcerpt = cleanSearchWords(`${row.excerpt || ''} ${row.seo_title || ''} ${row.seo_desc || ''}`);
  const pContent = cleanSearchWords(String(row.content || '').replace(/<[^>]+>/g, ' '));

  const pPrimary = [pTitle, pSlug, pCat, pTags, pExcerpt].filter(Boolean).join(' ');
  const pAll = [pPrimary, pContent].filter(Boolean).join(' ');

  let matchedAll = 0;
  let matchedPrimary = 0;
  let tokScore = 0;
  for (const tok of qTokens) {
    if (!hasSearchToken(pAll, tok)) continue;
    matchedAll++;
    const inTitle = hasSearchToken(pTitle, tok);
    const inCat = hasSearchToken(pCat, tok);
    const inTags = hasSearchToken(pTags, tok);
    const inExcerpt = hasSearchToken(pExcerpt, tok);
    const inSlug = hasSearchToken(pSlug, tok);
    if (inTitle || inCat || inTags || inExcerpt || inSlug) matchedPrimary++;
    if (inTitle) tokScore += (' ' + pTitle + ' ').includes(' ' + tok + ' ') ? 65 : 48;
    if (inCat) tokScore += 42;
    if (inTags) tokScore += 36;
    if (inExcerpt) tokScore += 24;
    if (inSlug) tokScore += 14;
    if (hasSearchToken(pContent, tok)) tokScore += 8;
  }

  if (matchedAll === qTokens.length) {
    let phraseScore = 0;
    if (pTitle === nq) phraseScore += 600;
    else if (pTitle.startsWith(nq)) phraseScore += 480;
    else if (hasSearchPhrase(pTitle, nq)) phraseScore += 380;
    else if (nq.length >= 3 && pTitle.includes(nq)) phraseScore += 320;

    if (hasSearchPhrase(pCat, nq)) phraseScore += 250;
    if (hasSearchPhrase(pTags, nq)) phraseScore += 220;
    if (hasSearchPhrase(pExcerpt, nq)) phraseScore += 160;
    if (hasSearchPhrase(pSlug, nq)) phraseScore += 140;
    if (hasSearchPhrase(pContent, nq)) phraseScore += 65;
    if (matchedPrimary === qTokens.length) phraseScore += 100;

    return phraseScore + tokScore;
  }

  if (allowFuzzy) {
    const fz = Math.max(
      fuzzyTextScore(rawQ, `${row.title || ''}`),
      fuzzyTextScore(rawQ, `${row.category || ''} ${row.tags || ''} ${row.excerpt || ''}`)
    );
    return fz >= 48 ? fz : 0;
  }

  return 0;
}

export function classifyHomeSearchIntent(rawQ: string, prodScores: number[], postScores: number[]): 'products' | 'posts' {
  const nq = cleanSearchWords(rawQ);
  const topProd = prodScores[0] || 0;
  const topPost = postScores[0] || 0;

  const hasExplicitPostIntent =
    /(?:^| )(?:chon hoa|cach chon|kinh nghiem|bi quyet|huong dan|y nghia|cach giu|giu hoa|bao quan|cham soc|phong tuc|nghi thuc|bang ron|cau chu|xu huong|quy trinh|bai viet|tin tuc|meo|goi y chon|cach cam)(?: |$)/.test(
      nq
    ) || /^(?:cach|kinh nghiem|bi quyet|huong dan|y nghia|meo) /.test(nq);

  const hasExplicitProdIntent =
    topProd >= 500 ||
    /(?:^| )(?:ke hoa|ke vieng|vong hoa|lang hoa|bo hoa|gio hoa|hop hoa|chau hoa|binh hoa|hoa sinh nhat|hoa vieng|hoa dam tang|hoa chia buon|hoa tang le|hoa khai truong|hoa cuoi|hoa tinh yeu|hoa tot nghiep|hoa tulip|tulip|hoa lan|lan ho diep|gio qua|trai cay|combo|ma sp)(?: |$)/.test(
      nq
    );

  if (hasExplicitPostIntent && postScores.length > 0) return 'posts';
  if (hasExplicitProdIntent && prodScores.length > 0) return 'products';
  if (prodScores.length > 0 && postScores.length === 0) return 'products';
  if (postScores.length > 0 && prodScores.length === 0) return 'posts';
  if (postScores.length > 0 && prodScores.length > 0) {
    if (topPost > topProd + 40) return 'posts';
    return 'products';
  }
  return hasExplicitPostIntent ? 'posts' : 'products';
}

export async function reindexPartnersSort(db: D1Database): Promise<number> {
  const rows = (
    await db.prepare('SELECT id, sort FROM partners ORDER BY sort ASC, id ASC').all<{ id: number; sort: number }>()
  ).results;
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < rows.length; i++) {
    const expected = i + 1;
    if (Number(rows[i].sort) !== expected) {
      stmts.push(db.prepare('UPDATE partners SET sort=? WHERE id=?').bind(expected, rows[i].id));
    }
  }
  for (let i = 0; i < stmts.length; i += 80) {
    await db.batch(stmts.slice(i, i + 80));
  }
  return stmts.length;
}

export async function reorderPartnersSort(db: D1Database, targetId: number, desiredSort: number): Promise<number> {
  const rows = (
    await db.prepare('SELECT id, sort FROM partners ORDER BY sort ASC, id ASC').all<{ id: number; sort: number }>()
  ).results;
  if (!rows.length) return 0;
  const targetRow = rows.find((r) => Number(r.id) === Number(targetId));
  if (!targetRow) return reindexPartnersSort(db);
  const others = rows.filter((r) => Number(r.id) !== Number(targetId));
  const rawPos = Number.isFinite(desiredSort) && desiredSort > 0 ? Math.round(desiredSort) : others.length + 1;
  const pos = Math.max(1, Math.min(others.length + 1, rawPos));
  others.splice(pos - 1, 0, targetRow);
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < others.length; i++) {
    const expected = i + 1;
    if (Number(others[i].sort) !== expected) {
      stmts.push(db.prepare('UPDATE partners SET sort=? WHERE id=?').bind(expected, others[i].id));
    }
  }
  for (let i = 0; i < stmts.length; i += 80) {
    await db.batch(stmts.slice(i, i + 80));
  }
  return stmts.length;
}
