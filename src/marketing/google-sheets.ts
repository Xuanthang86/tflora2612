import { extractDriveFileId, fetchGoogleDriveImageBytes } from '../drive';
import type { Env, Row } from '../types';
import { ensureMediaRecords, type MediaSeedItem, norm, shaBytes, s, nowVN } from '../utils';
import { getEffectiveGoogleConfig, getGoogleAccessToken } from './google';

const MAX_ROWS_PER_TAB = 500;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const SYNC_BATCH_SIZE = 8;

function normKey(value: unknown): string {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '');
}
function cell(row: Row, aliases: string[]): string {
  for (const alias of aliases) {
    const value = row[normKey(alias)];
    if (value !== undefined && value !== null && String(value).trim()) return s(value, 8000);
  }
  return '';
}
function parsePrice(raw: string): number {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  const value = Number(digits);
  return Number.isSafeInteger(value) && value > 0 && value <= 1000000000 ? value : 0;
}
function driveFileId(raw: string): string {
  const value = String(raw || '').trim();
  if (/^[A-Za-z0-9_-]{20,}$/.test(value)) return value;
  return extractDriveFileId(value);
}
function normalizeRow(tab: string, rowNumber: number, raw: Row): Row {
  const name = cell(raw, ['Tên sản phẩm','Tên','Sản phẩm','Product name','Name','Title']);
  const code = cell(raw, ['Mã sản phẩm','Mã SP','SKU','Code','Product code']);
  const image = cell(raw, ['Hình ảnh chính','Ảnh chính','Hình ảnh','Ảnh','Image','Image URL','Link ảnh','Photo']);
  const galleryRaw = cell(raw, ['Ảnh bổ sung','Thư viện ảnh','Gallery','Gallery URLs','Các ảnh khác']);
  const originalPriceAliases = ['Giá gốc','Giá gạch ngang','Giá niêm yết','Giá trước giảm','Giá chưa giảm','Giá trước khuyến mãi','Original price','Regular price','List price'];
  const hasOriginalPriceColumn = originalPriceAliases.some((alias) => Object.prototype.hasOwnProperty.call(raw, normKey(alias)));
  // If the Sheet has an explicit original-price column, preserve its blank cells.
  // Only use the legacy "Giá bán" fallback when no original-price column exists.
  const originalPriceText = hasOriginalPriceColumn
    ? cell(raw, originalPriceAliases)
    : cell(raw, ['Giá bán','Giá','Price','Selling price']);
  const salePriceText = cell(raw, ['Giá giảm','Giá khuyến mãi','Giá ưu đãi','Giá sau giảm','Giá bán sau giảm','Giá bán khuyến mãi','Giá sau khuyến mãi','Sale price','Discounted price']);
  const priceText = originalPriceText;
  const price = parsePrice(originalPriceText);
  const salePrice = parsePrice(salePriceText);
  const isOrchidContact = normKey(tab) === normKey('Hoa Lan');
  // Hoa Lan intentionally has no listed price; blank original/sale price means "Liên hệ".
  const priceValid = isOrchidContact
    ? !originalPriceText.trim() && !salePriceText.trim()
    : price > 0 && (!salePrice || salePrice < price);
  const gallery = galleryRaw.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean).slice(0, 10);
  const product: Row = {
    source_key: '',
    source_tab: tab,
    source_row: rowNumber,
    code,
    name,
    short_desc: cell(raw, ['Mô tả ngắn','Mô tả','Giới thiệu ngắn','Short description','Excerpt']),
    description: cell(raw, ['Mô tả chi tiết','Chi tiết','Nội dung','Description','Content']),
    price,
    price_text: priceText,
    sale_price: salePrice,
    sale_price_text: salePriceText,
    price_valid: priceValid,
    image_url: image,
    gallery_urls: gallery,
    flower_type: cell(raw, ['Loại hoa','Thành phần hoa','Flower type']),
    color: cell(raw, ['Màu sắc','Tông màu','Color']),
    size: cell(raw, ['Kích thước','Size']),
    basket_items: cell(raw, ['Thành phần giỏ','Thành phần','Basket items']),
    fruit_types: cell(raw, ['Loại trái cây','Trái cây','Fruit types']),
    occasion: cell(raw, ['Dịp sử dụng','Dịp tặng','Occasion']),
    custom_note: cell(raw, ['Ghi chú','Lưu ý','Custom note']),
    tags: cell(raw, ['Từ khóa','Tags','Keywords']),
    status: cell(raw, ['Trạng thái','Status']) || 'active',
    seo_title: cell(raw, ['SEO title','Tiêu đề SEO']),
    seo_desc: cell(raw, ['SEO description','Mô tả SEO']),
  };
  const variant = [product.color, product.size, product.flower_type, product.basket_items, product.fruit_types].map((v) => normKey(v)).filter(Boolean).join('-');
  product.source_key = code
    ? `sku-${normKey(code)}`
    : `name-${normKey(tab)}-${normKey(name)}${variant ? `-${variant}` : ''}`;
  return product;
}
async function googleFetch(url: string, token: string): Promise<Row> {
  let lastError = '';
  for (let attempt = 0; attempt < 5; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt === 4) throw new Error(`Không thể kết nối Google Sheets sau 5 lần thử: ${lastError}`);
      await new Promise((resolve) => setTimeout(resolve, Math.min(8000, 500 * (2 ** attempt))));
      continue;
    }
    const data = await response.json().catch(() => ({})) as Row;
    if (response.ok) return data;
    const message = String(data.error?.message || data.error_description || `Google API HTTP ${response.status}`);
    const retryable = response.status === 429 || response.status === 408 || response.status === 500 || response.status === 502 || response.status === 503 || response.status === 504;
    if (!retryable || attempt === 4) throw new Error(message);
    const retryAfter = Number(response.headers.get('retry-after') || 0);
    const delay = retryAfter > 0 ? Math.min(15000, retryAfter * 1000) : Math.min(8000, 500 * (2 ** attempt));
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  throw new Error(lastError || 'Google Sheets API request failed.');
}
async function getToken(env: Env) {
  const cfg = await getEffectiveGoogleConfig(env);
  const token = await getGoogleAccessToken(env, cfg, 'sheets');
  if (!token.ok || !token.access_token) throw new Error(token.error || 'Chưa xác thực Google Sheets.');
  return { cfg, accessToken: token.access_token };
}
export async function readGoogleSheetCatalog(env: Env, spreadsheetIdOverride = ''): Promise<Row> {
  const { accessToken } = await getToken(env);
  const config = await env.DB.prepare("SELECT v FROM marketing_config WHERE k='google_sheets_spreadsheet_id'").first<{v:string}>();
  const spreadsheetId = s(spreadsheetIdOverride, 150) || s(config?.v, 150) || s(env.GOOGLE_SHEETS_SPREADSHEET_ID, 150);
  if (!spreadsheetId || !/^[A-Za-z0-9_-]{20,}$/.test(spreadsheetId)) throw new Error('Google Sheets ID chưa được cấu hình hoặc không hợp lệ.');
  const base = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(spreadsheetId);
  const metadata = await googleFetch(`${base}?fields=spreadsheetId,properties(title),sheets(properties(sheetId,title,index,gridProperties(rowCount,columnCount)))`, accessToken);
  const tabs = Array.isArray(metadata.sheets) ? metadata.sheets : [];
  const output: Row[] = [];
  for (const tab of tabs) {
    const title = s(tab.properties?.title, 120);
    if (!title) continue;
    const range = `'${title.replace(/'/g, "''")}'!A1:AZ${MAX_ROWS_PER_TAB + 1}`;
    const valuesData = await googleFetch(`${base}/values/${encodeURIComponent(range)}?majorDimension=ROWS`, accessToken);
    const values = Array.isArray(valuesData.values) ? valuesData.values : [];
    if (values.length < 2) {
      output.push({ tab: title, rows: [], row_count: 0, warning: 'Tab chưa có dữ liệu (cần hàng tiêu đề và ít nhất một sản phẩm).' });
      continue;
    }
    const headers = (values[0] as unknown[]).map((h) => normKey(h));
    const rows: Row[] = [];
    for (let i = 1; i < values.length; i++) {
      const cells = values[i] as unknown[];
      const raw: Row = {};
      headers.forEach((h, idx) => { if (h) raw[h] = cells[idx] ?? ''; });
      const product = normalizeRow(title, i + 1, raw);
      if (product.name) rows.push(product);
    }
    output.push({ tab: title, rows, row_count: rows.length, warning: rows.length ? '' : 'Không tìm thấy cột tên sản phẩm phù hợp.' });
  }
  return { spreadsheet_id: spreadsheetId, spreadsheet_title: metadata.properties?.title || '', tabs: output, total_products: output.reduce((sum, tab) => sum + tab.row_count, 0), auth_method: (await getEffectiveGoogleConfig(env)).auth_method };
}

async function fetchPublicImage(original: string): Promise<Response> {
  let target = new URL(original);
  for (let attempt = 0; attempt < 4; attempt++) {
    const host = target.hostname.toLowerCase();
    const isIpLiteral = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':');
    if (target.protocol !== 'https:' || !host || target.username || target.password || isIpLiteral ||
      /^(localhost|.*\.(local|internal))$/i.test(host) ||
      /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(host)) {
      throw new Error('URL ảnh không phải địa chỉ HTTPS công khai hợp lệ.');
    }
    const response = await fetch(target.toString(), { signal: AbortSignal.timeout(20000), redirect: 'manual' });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location || attempt === 3) throw new Error('URL ảnh chuyển hướng quá nhiều lần hoặc thiếu Location.');
      target = new URL(location, target);
      continue;
    }
    return response;
  }
  throw new Error('Không thể tải ảnh sau khi kiểm tra chuyển hướng.');
}

async function resolveImage(env: Env, rawUrl: string, token: string, sourceKey: string): Promise<{url:string;warning:string}> {
  const original = s(rawUrl, 1500);
  if (!original) return { url: '', warning: 'Chưa có ảnh sản phẩm.' };
  if (/^https:\/\/ik\.imagekit\.io\//i.test(original)) return { url: original, warning: '' };
  let bytes: Uint8Array;
  let mime = '';
  const fileId = driveFileId(original);
  try {
    if (fileId) {
      const drv = await fetchGoogleDriveImageBytes(fileId, token);
      if (!drv.ok || !drv.bytes || !drv.mime) {
        return { url: '', warning: drv.error || `Không tải được ảnh Google Drive (HTTP ${drv.status}).` };
      }
      if (!env.IMAGEKIT_PRIVATE_KEY) {
        return { url: `/api/media/gdrive?id=${encodeURIComponent(fileId)}`, warning: '' };
      }
      bytes = drv.bytes;
      mime = drv.mime;
    } else {
      const response = await fetchPublicImage(original);
      mime = (response.headers.get('content-type') || '').split(';')[0].toLowerCase();
      if (!response.ok || !mime.startsWith('image/')) return { url: '', warning: `Không tải được ảnh hoặc URL không phải ảnh (HTTP ${response.status}).` };
      const buf = await response.arrayBuffer();
      if (buf.byteLength < 1 || buf.byteLength > MAX_IMAGE_BYTES) return { url: '', warning: 'Ảnh rỗng hoặc vượt quá giới hạn 5MB.' };
      bytes = new Uint8Array(buf);
    }
  } catch (err) {
    return { url: '', warning: err instanceof Error ? err.message : 'Không thể tải ảnh.' };
  }
  if (!env.IMAGEKIT_PRIVATE_KEY) return { url: original, warning: '' };
  try {
    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : mime.includes('gif') ? 'gif' : 'jpg';
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    const file = new Blob([copy.buffer], { type: mime });
    const form = new FormData();
    form.append('file', file, `${sourceKey.slice(0,50)}.${ext}`);
    form.append('fileName', `${sourceKey.slice(0,50)}.${ext}`);
    form.append('useUniqueFileName', 'true');
    form.append('folder', '/tflora/google-sheets');
    const upload = await fetch('https://upload.imagekit.io/api/v1/files/upload', { method: 'POST', headers: { authorization: 'Basic ' + btoa(`${env.IMAGEKIT_PRIVATE_KEY}:`) }, body: form, signal: AbortSignal.timeout(30000) });
    const data = await upload.json().catch(() => ({})) as Row;
    if (!upload.ok || !data.url) return { url: '', warning: String(data.message || 'ImageKit upload failed.') };
    return { url: String(data.url), warning: '' };
  } catch (err) {
    return { url: '', warning: err instanceof Error ? err.message : 'ImageKit upload failed.' };
  }
}

function deduplicateCatalogRows(tabs: Row[]): { rows: Row[]; duplicate_count: number; duplicate_details: Row[] } {
  const seen = new Map<string, Row>();
  const rows: Row[] = [];
  const duplicateDetails: Row[] = [];
  let duplicateCount = 0;
  for (const tab of tabs) {
    const tabName = s(tab.tab, 120);
    for (const item of (Array.isArray(tab.rows) ? tab.rows : []) as Row[]) {
      if (/^(inactive|hidden|ngung|ngừng|0|false|tam ngung|tạm ngừng|hết hàng|het hang|out of stock|sold out)$/i.test(String(item.status || ''))) continue;
      const key = s(item.source_key, 300) || `name-${normKey(tabName)}-${normKey(item.name)}`;
      const previous = seen.get(key);
      if (previous) {
        duplicateCount++;
        if (duplicateDetails.length < 20) duplicateDetails.push({
          source_key: key,
          name: s(item.name, 200),
          duplicate_tab: tabName,
          first_tab: s(previous.source_tab, 120),
          duplicate_row: Number(item.source_row || 0),
          first_row: Number(previous.source_row || 0),
          reason: String(item.code || previous.code || '').trim() ? 'Trùng mã sản phẩm' : 'Trùng tên và thuộc tính trong cùng danh mục',
        });
        continue;
      }
      const normalized = { ...item, source_tab: tabName };
      seen.set(key, normalized);
      rows.push(normalized);
    }
  }
  return { rows, duplicate_count: duplicateCount, duplicate_details: duplicateDetails };
}

export async function previewGoogleSheetCatalog(env: Env, spreadsheetId = ''): Promise<Row> {
  const catalog = await readGoogleSheetCatalog(env, spreadsheetId);
  const deduped = deduplicateCatalogRows(catalog.tabs as Row[]);
  return {
    ...catalog,
    unique_products: deduped.rows.length,
    duplicate_count: deduped.duplicate_count,
    duplicate_details: deduped.duplicate_details,
    tabs: catalog.tabs.map((tab: Row) => ({
      ...tab,
      rows: tab.rows.slice(0, normKey(tab.tab) === normKey('Hoa Lan') ? 25 : 8)
        .map((p: Row) => ({ ...p, gallery_urls: (p.gallery_urls || []).slice(0, 3) })),
    })),
  };
}

export async function syncGoogleSheetCatalog(env: Env, spreadsheetId = '', offset = 0): Promise<Row> {
  const startAt = Math.max(0, Math.floor(Number(offset) || 0));
  if (startAt > 0 && startAt % SYNC_BATCH_SIZE !== 0) {
    throw new Error('Google Sheets pagination offset is invalid. Restart synchronization from offset 0.');
  }

  let session: Row | null = null;
  if (startAt === 0) {
    // Read Google Sheets exactly once per synchronization, then persist a D1 snapshot.
    const catalog = await readGoogleSheetCatalog(env, spreadsheetId);
    const deduped = deduplicateCatalogRows(catalog.tabs as Row[]);
    const sessionId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const startedAt = new Date().toISOString();
    await env.DB.prepare('DELETE FROM marketing_sheet_sync_rows').run();
    await env.DB.prepare(
      `INSERT INTO marketing_sheet_sync_state(id,session_id,spreadsheet_id,spreadsheet_title,total_products,duplicate_count,duplicate_details_json,started_at)
       VALUES(1,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET session_id=excluded.session_id,spreadsheet_id=excluded.spreadsheet_id,spreadsheet_title=excluded.spreadsheet_title,total_products=excluded.total_products,duplicate_count=excluded.duplicate_count,duplicate_details_json=excluded.duplicate_details_json,started_at=excluded.started_at`
    ).bind(sessionId, catalog.spreadsheet_id, catalog.spreadsheet_title, deduped.rows.length, deduped.duplicate_count, JSON.stringify(deduped.duplicate_details), startedAt).run();

    const insertRows = deduped.rows.map((item, index) =>
      env.DB.prepare('INSERT INTO marketing_sheet_sync_rows(session_id,ordinal,source_key,product_json) VALUES(?,?,?,?)')
        .bind(sessionId, index, item.source_key, JSON.stringify(item))
    );
    for (let i = 0; i < insertRows.length; i += 40) {
      await env.DB.batch(insertRows.slice(i, i + 40));
    }
    session = {
      session_id: sessionId,
      spreadsheet_id: catalog.spreadsheet_id,
      spreadsheet_title: catalog.spreadsheet_title,
      total_products: deduped.rows.length,
      duplicate_count: deduped.duplicate_count,
      duplicate_details_json: JSON.stringify(deduped.duplicate_details),
      started_at: startedAt,
    };
  } else {
    session = await env.DB.prepare('SELECT * FROM marketing_sheet_sync_state WHERE id=1').first<Row>();
    if (!session?.session_id) throw new Error('Phiên đồng bộ đã hết hạn hoặc chưa được khởi tạo. Vui lòng bắt đầu đồng bộ lại từ đầu.');
    if (spreadsheetId && spreadsheetId !== session.spreadsheet_id) throw new Error('Google Sheets ID đã thay đổi giữa phiên đồng bộ. Vui lòng bắt đầu lại từ đầu.');
    const age = Date.now() - new Date(String(session.started_at || '')).getTime();
    if (!Number.isFinite(age) || age > 2 * 60 * 60 * 1000) throw new Error('Phiên đồng bộ đã quá 2 giờ và được xem là hết hạn. Vui lòng bắt đầu lại từ đầu.');
  }

  const sessionId = String(session.session_id);
  const totalProducts = Number(session.total_products || 0);
  if (startAt > totalProducts) throw new Error('Google Sheets pagination offset is outside the current snapshot.');
  const batchRows = await env.DB.prepare(
    'SELECT product_json FROM marketing_sheet_sync_rows WHERE session_id=? AND ordinal>=? ORDER BY ordinal LIMIT ?'
  ).bind(sessionId, startAt, SYNC_BATCH_SIZE).all<Row>();
  const batch: Row[] = batchRows.results.map((row) => {
    try { return JSON.parse(String(row.product_json || '{}')) as Row; } catch { return {}; }
  }).filter((item) => !!item.name);

  const { accessToken } = await getToken(env);
  const catRows = (await env.DB.prepare('SELECT id,name,slug FROM categories').all<Row>()).results;
  const catByName = new Map<string, number>();
  for (const c of catRows) {
    if (c.name) catByName.set(norm(String(c.name)), Number(c.id));
    if (c.slug) catByName.set(norm(String(c.slug)), Number(c.id));
  }
  const sheetMediaItems: MediaSeedItem[] = [];
  let synced = 0, imageFailures = 0;
  for (const item of batch) {
    const existing = await env.DB.prepare('SELECT product_json,content_hash FROM marketing_sheet_products WHERE source_key=?').bind(item.source_key).first<Row>();
    const rawHash = await shaBytes(new TextEncoder().encode(JSON.stringify(item)));
    let record: Row = {};
    try { record = JSON.parse(String(existing?.product_json || '{}')) as Row; } catch { record = {}; }
    const primaryRaw = item.image_url || (Array.isArray(item.gallery_urls) ? item.gallery_urls[0] : '') || '';
    const sourceGallery = Array.isArray(item.gallery_urls) ? item.gallery_urls : [];
    const canReuseImages = !!existing && record.source_image_url === primaryRaw && JSON.stringify(record.source_gallery_urls || []) === JSON.stringify(sourceGallery);
    let imageUrl = canReuseImages ? s(record.image_url, 1500) : '';
    let gallery: string[] = canReuseImages && Array.isArray(record.gallery_urls) ? record.gallery_urls : [];
    let imageWarning = canReuseImages ? s(record.image_warning, 300) : '';
    if (!canReuseImages) {
      const image = await resolveImage(env, primaryRaw, accessToken, item.source_key);
      imageUrl = image.url;
      imageWarning = image.warning;
      gallery = imageUrl ? [imageUrl] : [];
      for (const [galleryIndex, galleryUrl] of sourceGallery.slice(0, 1).entries()) {
        if (galleryUrl === primaryRaw) continue;
        const extra = await resolveImage(env, galleryUrl, accessToken, `${item.source_key}-${galleryIndex + 1}`);
        if (extra.url) gallery.push(extra.url);
        else if (extra.warning) imageFailures++;
      }
      if (image.warning) imageFailures++;
    }
    const dedupedGallery = Array.from(new Set(gallery)).slice(0, 10);
    record = {
      ...item,
      image_url: imageUrl,
      gallery_urls: dedupedGallery,
      source_image_url: primaryRaw,
      source_gallery_urls: sourceGallery,
      image_warning: imageWarning,
      source_spreadsheet_id: session.spreadsheet_id,
    };
    const cid = catByName.get(norm(String(item.source_tab || ''))) || null;
    for (const mUrl of dedupedGallery) {
      sheetMediaItems.push({
        url: mUrl,
        alt: s(item.name, 200),
        category_id: cid,
        tags: s(item.tags, 300),
        keywords: s(item.tags, 300),
        usage_type: 'product',
        is_owner_photo: 1,
      });
    }
    await env.DB.prepare(
      `INSERT INTO marketing_sheet_products(source_key,source_spreadsheet_id,source_tab,source_row,product_code,name,category_name,price,price_text,image_url,gallery_json,product_json,content_hash,status,synced_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
       ON CONFLICT(source_key) DO UPDATE SET source_spreadsheet_id=excluded.source_spreadsheet_id,source_tab=excluded.source_tab,source_row=excluded.source_row,product_code=excluded.product_code,name=excluded.name,category_name=excluded.category_name,price=excluded.price,price_text=excluded.price_text,image_url=excluded.image_url,gallery_json=excluded.gallery_json,product_json=excluded.product_json,content_hash=excluded.content_hash,status='active',synced_at=CURRENT_TIMESTAMP`
    ).bind(item.source_key, session.spreadsheet_id, item.source_tab, item.source_row, item.code, item.name, item.source_tab, item.price, item.price_text, imageUrl, JSON.stringify(record.gallery_urls), JSON.stringify(record), rawHash, 'active').run();
    synced++;
  }
  if (sheetMediaItems.length) {
    await ensureMediaRecords(env.DB, sheetMediaItems, 'google-sheets').catch(() => 0);
  }

  const nextOffset = startAt + batch.length;
  const hasMore = nextOffset < totalProducts;
  if (!hasMore) {
    await env.DB.prepare(
      `UPDATE marketing_sheet_products
       SET status='inactive'
       WHERE source_spreadsheet_id=? AND status='active'
         AND NOT EXISTS (
           SELECT 1 FROM marketing_sheet_sync_rows snapshot
           WHERE snapshot.session_id=? AND snapshot.source_key=marketing_sheet_products.source_key
         )`
    ).bind(session.spreadsheet_id, sessionId).run();
    await env.DB.prepare("INSERT INTO marketing_config(k,v,updated_at) VALUES('google_sheets_last_sync_at',?,CURRENT_TIMESTAMP) ON CONFLICT(k) DO UPDATE SET v=excluded.v,updated_at=CURRENT_TIMESTAMP")
      .bind(nowVN()).run();
    await env.DB.prepare('DELETE FROM marketing_sheet_sync_rows WHERE session_id=?').bind(sessionId).run();
    await env.DB.prepare('DELETE FROM marketing_sheet_sync_state WHERE id=1 AND session_id=?').bind(sessionId).run();
  }

  let duplicateDetails: Row[] = [];
  try { duplicateDetails = JSON.parse(String(session.duplicate_details_json || '[]')) as Row[]; } catch { duplicateDetails = []; }
  return {
    ok: true,
    spreadsheet_title: session.spreadsheet_title,
    total_products: totalProducts,
    duplicate_count: Number(session.duplicate_count || 0),
    duplicate_details: duplicateDetails,
    offset: startAt,
    next_offset: hasMore ? nextOffset : null,
    has_more: hasMore,
    synced,
    skipped: 0,
    image_failures: imageFailures,
    message: hasMore
      ? `Đã đồng bộ ${nextOffset}/${totalProducts} sản phẩm hợp lệ; tiếp tục lô kế tiếp.`
      : `Đã đồng bộ xong ${totalProducts} sản phẩm hợp lệ; đã bỏ qua ${Number(session.duplicate_count || 0)} dòng trùng. Chưa sản phẩm nào được tự động công khai.`,
  };
}
export async function listSyncedSheetProducts(env: Env): Promise<Row[]> {
  const rows = await env.DB.prepare("SELECT source_key,source_tab,source_row,product_code,name,category_name,price,price_text,image_url,product_json,status,synced_at FROM marketing_sheet_products WHERE status='active' ORDER BY source_tab,source_row").all<Row>();
  return rows.results.map((row) => ({ ...row, product: JSON.parse(String(row.product_json || '{}')) }));
}
