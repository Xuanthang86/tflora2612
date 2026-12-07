import { GoogleGenAI, Type } from '@google/genai/web';
import type { Env, Row } from '../types';
import { addDaysToDate, DEFAULT_GEMINI_MODEL, isMarketingMediaEligible, resolveGeminiModel, selectOwnerMedia } from './helpers';
import { readMarketingConfigMap } from './google';
import { cleanImgArr, cleanTags, norm, normImg, s, slugify } from '../utils';

export const GEMINI_FREE_MODEL = DEFAULT_GEMINI_MODEL;

export interface AiGenerateResult {
  ok: boolean;
  provider: 'gemini';
  model: string;
  code?: 'GEMINI_NOT_CONFIGURED' | 'GEMINI_QUOTA_EXCEEDED' | 'GEMINI_VALIDATION_ERROR' | 'GEMINI_ERROR' | 'SHEET_CATALOG_INSUFFICIENT' | 'SHEET_CATALOG_VALIDATION_ERROR' | 'SHEET_CATEGORY_MISMATCH' | 'SHEET_PRODUCT_DATA_INVALID';
  error?: string;
  plan_summary?: string;
  items?: Row[];
}

function getGenAiClient(env: Env): GoogleGenAI | null {
  const key = s(env.GEMINI_API_KEY, 250);
  if (!key) return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function getConfiguredGeminiModel(env: Env): Promise<string> {
  const cfg = await readMarketingConfigMap(env.DB);
  return resolveGeminiModel(cfg.gemini_model || env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL);
}

function classifyGeminiErr(err: unknown): { code: 'GEMINI_QUOTA_EXCEEDED' | 'GEMINI_ERROR'; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (/429|quota|resource_exhausted|rate/i.test(msg)) {
    return {
      code: 'GEMINI_QUOTA_EXCEEDED',
      message: 'Gemini API đã chạm giới hạn miễn phí (quota / 429). Vui lòng thử lại sau hoặc kiểm tra hạn mức API Key trên Google AI Studio.',
    };
  }
  return {
    code: 'GEMINI_ERROR',
    message: `Gemini API trả về lỗi: ${msg.slice(0, 260)}`,
  };
}

const ADS_PATTERN = /\b(facebook ads|chạy ads|chạy quảng cáo|boost post|promoted post|sponsored ad)\b/i;

export async function generateWeekly22PlanWithGemini(
  env: Env,
  weekInfo: { weekKey: string; monthKey: string; startDate: string; endDate: string },
  focusNote = ''
): Promise<AiGenerateResult> {
  const model = await getConfiguredGeminiModel(env);
  const ai = getGenAiClient(env);
  if (!ai) {
    return {
      ok: false,
      provider: 'gemini',
      model,
      code: 'GEMINI_NOT_CONFIGURED',
      error:
        'Chưa cấu hình GEMINI_API_KEY trong Secrets của Cloudflare Worker hoặc file .env trên server. Hệ thống không tự giả lập nội dung AI khi thiếu khóa thật.',
    };
  }

  const db = env.DB;
  const [settingsRows, catRows, postCatRows, prodRows, postRows, mediaRows, sheetRows] = await Promise.all([
    db.prepare('SELECT k,v FROM settings').all<Row>(),
    db.prepare('SELECT id,name,slug,description FROM categories WHERE visible=1 ORDER BY sort,id').all<Row>(),
    db.prepare('SELECT id,name,slug FROM post_categories WHERE active=1 ORDER BY sort,id').all<Row>(),
    db.prepare("SELECT code,name,slug,category_id,price_mode,price FROM products WHERE COALESCE(deleted_at,'')='' ORDER BY id DESC LIMIT 40").all<Row>(),
    db.prepare("SELECT title,slug,category_id FROM posts WHERE COALESCE(deleted_at,'')='' ORDER BY id DESC LIMIT 30").all<Row>(),
    db
      .prepare(
        'SELECT id,url,filename,alt,caption,category_id,tags,keywords,usage_type,is_owner_photo FROM media ORDER BY COALESCE(is_owner_photo,1) DESC, id DESC LIMIT 100'
      )
      .all<Row>(),
    db.prepare("SELECT source_key,source_tab,product_json FROM marketing_sheet_products WHERE status='active' ORDER BY source_tab,source_row").all<Row>(),
  ]);

  const settings = Object.fromEntries(settingsRows.results.map((r) => [r.k, r.v]));
  const categories = catRows.results;
  const postCategories = postCatRows.results;
  const existingProducts = prodRows.results;
  const existingPosts = postRows.results;
  const mediaList = mediaRows.results;
  const sheetProducts: Row[] = sheetRows.results
    .map((r) => { try { return { ...JSON.parse(String(r.product_json || '{}')), source_key: r.source_key, source_tab: r.source_tab }; } catch { return {}; } })
    .filter((r) => {
      const hasDescription = !!(s(r.short_desc, 500) || s(r.description, 8000));
      const hasSpecs = ['flower_type', 'color', 'size', 'basket_items', 'fruit_types', 'occasion'].some((key) => !!s(r[key], 300));
      const originalPrice = Number(r.price || 0);
      const salePrice = Number(r.sale_price || 0);
      const isOrchidContact = norm(String(r.source_tab || '')) === norm('Hoa Lan');
      const validPrice = isOrchidContact
        ? originalPrice === 0 && salePrice === 0 && !s(r.price_text, 120) && !s(r.sale_price_text, 120)
        : originalPrice > 0 && r.price_valid !== false && (!salePrice || salePrice < originalPrice);
      return !!r.name && validPrice && !!s(r.image_url, 1500) && hasDescription && hasSpecs;
    })
    .slice(0, 100);

  const ownerMediaMap = new Map<string, Row>();
  for (const m of mediaList) {
    if (Number(m.is_owner_photo ?? 1) === 1 && isMarketingMediaEligible(m)) {
      ownerMediaMap.set(String(m.url), m);
    }
  }

  const pickVerifiedMedia = (rawUrl: unknown, fallbackUsage: string, catId?: number | null, offset = 0): { url: string; warning: string; alt: string } => {
    const u = normImg(rawUrl);
    if (u && ownerMediaMap.has(u)) {
      const mRow = ownerMediaMap.get(u)!;
      if (!catId || !mRow.category_id || Number(mRow.category_id) === Number(catId)) {
        return { url: u, warning: '', alt: s(mRow.alt, 180) };
      }
    }
        const sel = selectOwnerMedia(mediaList, fallbackUsage, catId, offset);
    const matchedRow = sel.url ? ownerMediaMap.get(sel.url) : null;
    return { url: sel.url, warning: sel.warning, alt: s(matchedRow?.alt, 180) };
  };

  for (const product of sheetProducts) {
    if (product.image_url) ownerMediaMap.set(normImg(product.image_url), { url: normImg(product.image_url), alt: product.name, category_id: null, is_owner_photo: 1, usage_type: 'product' });
    for (const url of Array.isArray(product.gallery_urls) ? product.gallery_urls : []) if (url) ownerMediaMap.set(normImg(url), { url: normImg(url), alt: product.name, category_id: null, is_owner_photo: 1, usage_type: 'product' });
  }

  const contextData = {
    brand: settings.brand || 'T Flora',
    tagline: settings.tagline || 'Hoa tươi và giỏ quà trái cây, chọn kỹ từng nhành',
    week: weekInfo,
    focus_note: s(focusNote, 400),
    categories: categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug })),
    post_categories: postCategories.map((c) => ({ id: c.id, name: c.name, slug: c.slug })),
    existing_products_sample: existingProducts.slice(0, 20).map((p) => ({ code: p.code, name: p.name, slug: p.slug })),
    existing_posts_sample: existingPosts.slice(0, 15).map((p) => ({ title: p.title, slug: p.slug })),
    google_sheets_catalog: sheetProducts.map((p) => ({ source_key: p.source_key, source_tab: p.source_tab, code: p.code, name: p.name, short_desc: s(p.short_desc, 500), description: s(p.description, 1500), price: p.price, price_text: p.price_text, sale_price: p.sale_price, sale_price_text: p.sale_price_text, price_valid: p.price_valid, image_url: p.image_url, gallery_urls: p.gallery_urls, flower_type: p.flower_type, color: p.color, size: p.size, basket_items: p.basket_items, fruit_types: p.fruit_types, occasion: p.occasion, custom_note: p.custom_note, tags: s(p.tags, 200) })).slice(0, 60),
    real_media_library: mediaList
      .filter((m) => Number(m.is_owner_photo ?? 1) === 1 && isMarketingMediaEligible(m))
      .map((m) => ({
        url: m.url,
        filename: m.filename,
        alt: m.alt,
        category_id: m.category_id,
        tags: m.tags,
        keywords: m.keywords,
        usage_type: m.usage_type,
        is_owner_photo: m.is_owner_photo,
      }))
      .concat(sheetProducts.flatMap((p) => [p.image_url, ...(Array.isArray(p.gallery_urls) ? p.gallery_urls : [])].filter(Boolean).map((url) => ({ url: normImg(url), filename: p.name, alt: p.name, category_id: null, tags: p.tags || '', keywords: p.tags || '', usage_type: 'product', is_owner_photo: 1, source_tab: p.source_tab })))),
  };

  const schema = {
    type: Type.OBJECT,
    required: ['plan_summary', 'products', 'website_posts', 'care_guides', 'fanpage_posts'],
    properties: {
      plan_summary: { type: Type.STRING, description: 'Tóm tắt định hướng chiến dịch tuần bằng tiếng Việt.' },
      products: {
        type: Type.ARRAY,
        description: 'Đúng 5 sản phẩm mới cho website T Flora.',
        items: {
          type: Type.OBJECT,
          required: ['title', 'code_hint', 'slug', 'category_id', 'short_desc', 'description', 'seo_title', 'seo_desc', 'primary_keyword'],
          properties: {
            title: { type: Type.STRING },
            code_hint: { type: Type.STRING },
            slug: { type: Type.STRING },
            category_id: { type: Type.INTEGER },
            price_range: { type: Type.STRING },
            short_desc: { type: Type.STRING },
            description: { type: Type.STRING },
            flower_type: { type: Type.STRING },
            color: { type: Type.STRING },
            size: { type: Type.STRING },
            basket_items: { type: Type.STRING },
            fruit_types: { type: Type.STRING },
            occasion: { type: Type.STRING },
            custom_note: { type: Type.STRING },
            verified_notes: { type: Type.STRING },
            primary_image_url: { type: Type.STRING },
            gallery_urls: { type: Type.ARRAY, items: { type: Type.STRING } },
            primary_keyword: { type: Type.STRING },
            secondary_keywords: { type: Type.STRING },
            seo_title: { type: Type.STRING },
            seo_desc: { type: Type.STRING },
          },
        },
      },
      website_posts: {
        type: Type.ARRAY,
        description: 'Đúng 5 bài viết website chuẩn SEO (chọn quà, giới thiệu BST, dịp tặng).',
        items: {
          type: Type.OBJECT,
          required: ['title', 'slug', 'primary_keyword', 'excerpt', 'content_markdown', 'seo_title', 'seo_desc'],
          properties: {
            title: { type: Type.STRING },
            slug: { type: Type.STRING },
            post_category_id: { type: Type.INTEGER },
            primary_keyword: { type: Type.STRING },
            secondary_keywords: { type: Type.STRING },
            tags: { type: Type.STRING },
            excerpt: { type: Type.STRING },
            content_markdown: { type: Type.STRING },
            image_url: { type: Type.STRING },
            image_alt: { type: Type.STRING },
            seo_title: { type: Type.STRING },
            seo_desc: { type: Type.STRING },
            day_offset: { type: Type.INTEGER },
          },
        },
      },
      care_guides: {
        type: Type.ARRAY,
        description: 'Đúng 5 bài kinh nghiệm chăm sóc hoa tươi & bảo quản giỏ trái cây.',
        items: {
          type: Type.OBJECT,
          required: ['title', 'slug', 'primary_keyword', 'excerpt', 'content_markdown', 'seo_title', 'seo_desc'],
          properties: {
            title: { type: Type.STRING },
            slug: { type: Type.STRING },
            post_category_id: { type: Type.INTEGER },
            primary_keyword: { type: Type.STRING },
            secondary_keywords: { type: Type.STRING },
            tags: { type: Type.STRING },
            excerpt: { type: Type.STRING },
            content_markdown: { type: Type.STRING },
            image_url: { type: Type.STRING },
            image_alt: { type: Type.STRING },
            seo_title: { type: Type.STRING },
            seo_desc: { type: Type.STRING },
            day_offset: { type: Type.INTEGER },
          },
        },
      },
      fanpage_posts: {
        type: Type.ARRAY,
        description: 'Đúng 7 bài đăng Facebook Fanpage (1 bài/ngày) đa dạng góc tiếp cận.',
        items: {
          type: Type.OBJECT,
          required: ['title', 'pillar', 'caption', 'hashtags', 'cta', 'day_offset', 'suggested_time'],
          properties: {
            title: { type: Type.STRING },
            pillar: { type: Type.STRING },
            caption: { type: Type.STRING },
            hashtags: { type: Type.STRING },
            cta: { type: Type.STRING },
            link_path: { type: Type.STRING },
            image_urls: { type: Type.ARRAY, items: { type: Type.STRING } },
            day_offset: { type: Type.INTEGER },
            suggested_time: { type: Type.STRING },
          },
        },
      },
    },
  };

  try {
    const res = await ai.models.generateContent({
      model,
      contents: `Hãy lập kế hoạch Marketing tuần ${weekInfo.weekKey} (${weekInfo.startDate} đến ${weekInfo.endDate}) cho T Flora từ dữ liệu thật dưới đây:\n${JSON.stringify(contextData)}`,
      config: {
        systemInstruction: [
          'Bạn là chuyên gia Content & SEO Marketing cho thương hiệu hoa tươi và giỏ quà trái cây T Flora tại Việt Nam.',
          'Bắt buộc tạo ĐÚNG 22 mục khác nhau: 5 products, 5 website_posts, 5 care_guides, 7 fanpage_posts.',
          'NGUYÊN TẮC TRUNG THỰC & AN TOÀN:',
          '1. CHỈ sử dụng URL hình ảnh có trong real_media_library (ưu tiên khớp category_id/usage_type). Tuyệt đối KHÔNG tự bịa URL bên ngoài.',
          '2. Với 5 sản phẩm: chỉ sử dụng đúng giá gốc và giá giảm đã được chủ shop nhập trong Google Sheets. RIÊNG tab Hoa Lan: chủ shop chủ động để trống giá gốc và giá giảm; bắt buộc giữ price_mode=contact, hiển thị “Liên hệ”, tuyệt đối không tự đặt giá hoặc coi thiếu giá là lỗi. Các danh mục khác vẫn phải có giá hợp lệ. Không bịa chứng nhận hữu cơ/nhập khẩu hoặc thông số không có trong nguồn.',
          '3. Bài viết website & bài kinh nghiệm phải dài tối thiểu 250 ký tự, có Markdown H2 (## ), H3 (### ), danh sách gạch đầu dòng, đầy đủ seo_title, seo_desc, image_alt và ít nhất 1 liên kết nội bộ tới /san-pham, /tu-van hoặc /p/<slug> có thật.',
          '4. 7 bài Fanpage phải khác biệt hoàn toàn về tiêu đề & nội dung caption, đa dạng pillar (sales, story, care_tip, engagement), tuyệt đối KHÔNG nhắc đến chạy quảng cáo trả phí / Facebook Ads / Boost post.',
          '5. Không tạo trùng tên hoặc trùng slug với existing_products_sample và existing_posts_sample.',
          '6. GOOGLE_SHEETS_CATALOG là nguồn dữ liệu sản phẩm do chủ cửa hàng cung cấp. Ưu tiên lấy đúng tên, mã, mô tả, thành phần, màu sắc, kích thước, giá tham khảo và ảnh từ nguồn này; không tự bịa thông số. Chỉ dùng dữ liệu sheet cho các nội dung liên quan, không tự suy diễn thành phần hoặc giá.',
          '7. Với sản phẩm được chọn từ Google Sheets, code_hint PHẢI bằng chính xác mã sản phẩm (code), nếu không có mã thì dùng source_key. Chỉ chọn đúng 5 dòng khác nhau từ nguồn; dùng đúng ảnh image_url/gallery_urls và danh mục khớp chính xác tên tab. Giá gốc và giá giảm trong Sheet đã được chủ shop duyệt, phải giữ nguyên và sử dụng để xuất bản sau khi duyệt toàn bộ kế hoạch tuần.',
          '8. 5 bài website phải khai thác tên sản phẩm, mô tả, thành phần, màu sắc, kích thước, dịp sử dụng và hình ảnh có thật trong GOOGLE_SHEETS_CATALOG; ưu tiên giới thiệu các sản phẩm/danh mục đang có, không tự bịa giá, chất liệu, nguồn gốc hoặc thông số.',
          '9. 7 bài Fanpage phải luân phiên giới thiệu sản phẩm thực tế, câu chuyện cửa hàng, mẹo chăm sóc và tương tác; khi giới thiệu sản phẩm phải dùng đúng tên, mô tả, giá (nếu nêu) và ảnh đã có trong nguồn dữ liệu.',
        ].join('\n'),
        responseMimeType: 'application/json',
        responseSchema: schema,
      },
    });

    const parsed = JSON.parse(res.text || '{}') as Row;
    const products = Array.isArray(parsed.products) ? parsed.products : [];
    const websitePosts = Array.isArray(parsed.website_posts) ? parsed.website_posts : [];
    const careGuides = Array.isArray(parsed.care_guides) ? parsed.care_guides : [];
    const fanpagePosts = Array.isArray(parsed.fanpage_posts) ? parsed.fanpage_posts : [];

    if (products.length !== 5 || websitePosts.length !== 5 || careGuides.length !== 5 || fanpagePosts.length !== 7) {
      return {
        ok: false,
        provider: 'gemini',
        model,
        code: 'GEMINI_VALIDATION_ERROR',
        error: `Gemini trả về sai số lượng chuẩn 22 mục (5/5/5/7), nhận được ${products.length} SP, ${websitePosts.length} bài web, ${careGuides.length} kinh nghiệm, ${fanpagePosts.length} Fanpage. Vui lòng thử tạo lại.`,
      };
    }

    if (sheetProducts.length < 5) {
      return { ok: false, provider: 'gemini', model, code: 'SHEET_CATALOG_INSUFFICIENT', error: `Google Sheets hiện có ${sheetProducts.length} sản phẩm đã đồng bộ; cần ít nhất 5 sản phẩm hợp lệ để lập kế hoạch tuần. Hệ thống không tự tạo sản phẩm giả.` };
    }
      const selectedSources = products.map((pr: Row) => sheetProducts.find((p) =>
        (pr.code_hint && (String(p.code || '') === String(pr.code_hint) || String(p.source_key || '') === String(pr.code_hint))) ||
        norm(p.name) === norm(pr.title)
      )).filter(Boolean);
      const uniqueSources = new Set(selectedSources.map((p: any) => String(p.source_key)));
      if (selectedSources.length !== 5 || uniqueSources.size !== 5) {
        return { ok: false, provider: 'gemini', model, code: 'SHEET_CATALOG_VALIDATION_ERROR', error: 'AI không ghép được chính xác 5 sản phẩm khác nhau từ Google Sheets. Hệ thống từ chối tạo sản phẩm ngoài nguồn dữ liệu.' };
      }
      for (const source of selectedSources as Row[]) {
        const hasDescription = !!(s(source.short_desc, 500) || s(source.description, 8000));
        const hasSpecs = ['flower_type', 'color', 'size', 'basket_items', 'fruit_types', 'occasion'].some((key) => !!s(source[key], 300));
        const originalPrice = Number(source.price || 0);
        const salePrice = Number(source.sale_price || 0);
        const isOrchidContact = norm(String(source.source_tab || '')) === norm('Hoa Lan');
        const validPrice = isOrchidContact
          ? originalPrice === 0 && salePrice === 0 && !s(source.price_text, 120) && !s(source.sale_price_text, 120)
          : Number.isSafeInteger(originalPrice) && originalPrice > 0 && (!salePrice || salePrice < originalPrice);
        if (!validPrice) {
          return { ok: false, provider: 'gemini', model, code: 'SHEET_PRODUCT_DATA_INVALID', error: isOrchidContact
            ? `Sản phẩm "${source.name}" trong tab Hoa Lan phải để trống cả giá gốc và giá giảm để áp dụng giá Liên hệ.`
            : `Sản phẩm "${source.name}" trong tab "${source.source_tab}" thiếu giá gốc hợp lệ hoặc giá giảm không thấp hơn giá gốc. Hãy sửa dữ liệu Google Sheets.` };
        }
        if (!s(source.image_url, 1500)) {
          return { ok: false, provider: 'gemini', model, code: 'SHEET_PRODUCT_DATA_INVALID', error: `Sản phẩm "${source.name}" trong tab "${source.source_tab}" chưa có ảnh hợp lệ đã đồng bộ. Hãy kiểm tra URL ảnh và quyền Google Drive/ImageKit.` };
        }
        if (!hasDescription || !hasSpecs) {
          return { ok: false, provider: 'gemini', model, code: 'SHEET_PRODUCT_DATA_INVALID', error: `Sản phẩm "${source.name}" trong tab "${source.source_tab}" thiếu mô tả hoặc thông số cơ bản. Hãy bổ sung mô tả và ít nhất một trường loại hoa/màu sắc/kích thước/thành phần/dịp sử dụng.` };
        }
        const categoryMatch = categories.find((cat) => norm(cat.name) === norm(source.source_tab));
        if (!categoryMatch) {
          return { ok: false, provider: 'gemini', model, code: 'SHEET_CATEGORY_MISMATCH', error: `Tên tab "${source.source_tab}" chưa trùng khớp tên danh mục website. Hãy thống nhất tên tab Google Sheets và tên danh mục website trước khi tạo kế hoạch.` };
        }
      }

    // Strict deduplication & quality checks
    const seenTitles = new Set<string>();
    let duplicateTitles = 0;
    for (const grp of [products, websitePosts, careGuides, fanpagePosts]) {
      for (const x of grp) {
        const nt = norm(s(x.title, 200));
        if (!nt || seenTitles.has(nt)) duplicateTitles++;
        else seenTitles.add(nt);
      }
    }
    if (duplicateTitles > 0) {
      return {
        ok: false,
        provider: 'gemini',
        model,
        code: 'GEMINI_VALIDATION_ERROR',
        error: `Gemini trả về ${duplicateTitles} mục bị trống hoặc trùng lặp tiêu đề trong cùng tuần. Hệ thống từ chối lưu và không tạo dữ liệu giả.`,
      };
    }

    const fbCaptions = new Set<string>();
    for (const fp of fanpagePosts) {
      const cap = norm(s(fp.caption, 1000));
      if (!cap || cap.length < 30 || fbCaptions.has(cap)) {
        return {
          ok: false,
          provider: 'gemini',
          model,
          code: 'GEMINI_VALIDATION_ERROR',
          error: 'Nội dung 7 bài Fanpage bị trùng lặp hoặc quá ngắn. Vui lòng tạo lại để đảm bảo mỗi ngày 1 góc tiếp cận khác nhau.',
        };
      }
      if (ADS_PATTERN.test(String(fp.caption || '')) || ADS_PATTERN.test(String(fp.title || ''))) {
        return {
          ok: false,
          provider: 'gemini',
          model,
          code: 'GEMINI_VALIDATION_ERROR',
          error: 'Nội dung Fanpage do AI sinh có chứa từ khóa quảng cáo trả phí (Ads/Boost). Hệ thống đã chặn để giữ chuẩn Organic.',
        };
      }
      fbCaptions.add(cap);
    }

    const existingProdSlugs = new Set(existingProducts.map((p) => String(p.slug || '')));
    const existingPostSlugs = new Set(existingPosts.map((p) => String(p.slug || '')));

    const defaultCatId = categories[0]?.id ? Number(categories[0].id) : null;
    const catIds = new Set(categories.map((c) => Number(c.id)));
    const postCatNew =
      postCategories.find((c) => c.slug === 'bai-viet-moi')?.id || postCategories[0]?.id || null;
    const postCatCare =
      postCategories.find((c) => /kinh-nghiem|cach-chon/.test(String(c.slug)))?.id || postCategories[0]?.id || null;
    const postCatIds = new Set(postCategories.map((c) => Number(c.id)));

    const items: Row[] = [];
    let order = 1;
    const usedSlugs = new Set<string>();

    const makeUniqueSlug = (base: string, blocked: Set<string>): string => {
      const clean = slugify(base) || 't-flora-item';
      if (!blocked.has(clean) && !usedSlugs.has(clean)) {
        usedSlugs.add(clean);
        return clean;
      }
      for (let i = 2; i < 30; i++) {
        const cand = `${clean.slice(0, 88)}-${i}`;
        if (!blocked.has(cand) && !usedSlugs.has(cand)) {
          usedSlugs.add(cand);
          return cand;
        }
      }
      const cand = `${clean.slice(0, 75)}-${weekInfo.weekKey.toLowerCase()}-${order}`;
      usedSlugs.add(cand);
      return cand;
    };

    products.forEach((pr: Row, idx: number) => {
      const source = sheetProducts.find((p) => (pr.code_hint && (String(p.code || '') === String(pr.code_hint) || String(p.source_key || '') === String(pr.code_hint))) || norm(p.name) === norm(pr.title)) || null;
      const matchedCategory = source ? categories.find((cat) => norm(cat.name) === norm(source.source_tab)) : null;
      const cid = source ? (matchedCategory?.id ? Number(matchedCategory.id) : null) : (catIds.has(Number(pr.category_id)) ? Number(pr.category_id) : defaultCatId);
      const cover = source ? (source.image_url ? pickVerifiedMedia(source.image_url, 'product', cid, idx) : { url: '', warning: 'Google Sheets chưa cung cấp ảnh chính hợp lệ.', alt: '' }) : pickVerifiedMedia(pr.primary_image_url, 'product', cid, idx);
      const sourceGallery = source && Array.isArray(source.gallery_urls) ? source.gallery_urls : [];
      const requestedGallery = sourceGallery.length ? sourceGallery : (Array.isArray(pr.gallery_urls) ? pr.gallery_urls : []);
      const galArr = requestedGallery.map((u: unknown) => { const nu = normImg(u); return nu && ownerMediaMap.has(nu) ? nu : ''; }).filter(Boolean);
      const mergedGal = Array.from(new Set([cover.url, ...galArr].filter(Boolean))).slice(0, 6);
      const title = s(source?.name || pr.title, 200);
      if (/^(mẫu sản phẩm|sản phẩm mẫu)\b/i.test(title)) {
        throw new Error(`Gemini trả về tên mẫu nội bộ "${title}" thay vì tên sản phẩm thật. Vui lòng kiểm tra dữ liệu Google Sheets và yêu cầu AI tạo lại tên sản phẩm theo tên trong nguồn.`);
      }
      const slug = makeUniqueSlug(s(pr.slug) || title, existingProdSlugs);

      // Sheet data is owner-approved; publishing still waits for the single weekly plan approval.
      items.push({
        item_order: order++,
        item_type: 'product',
        title,
        slug,
        category_id: cid,
        post_category_id: null,
        proposed_price: Number(source?.price || 0),
        price_mode: source && norm(String(source.source_tab || '')) !== norm('Hoa Lan') ? 'fixed' : 'contact',
        specs_verified: source ? 1 : 0,
        verified_notes: source ? (norm(String(source.source_tab || '')) === norm('Hoa Lan')
          ? `Dữ liệu và thông số lấy từ Google Sheets tab Hoa Lan, dòng ${source.source_row}; sản phẩm áp dụng giá Liên hệ theo cấu hình cửa hàng.`
          : `Dữ liệu, giá và thông số lấy từ Google Sheets tab ${source.source_tab}, dòng ${source.source_row}; được chủ shop duyệt tại nguồn.`) : (cover.warning || s(pr.verified_notes, 350) || 'Sản phẩm không có nguồn Google Sheets đã xác thực.'),
        primary_keyword: s(pr.primary_keyword, 120),
        secondary_keywords: s(pr.secondary_keywords, 300),
        seo_title: s(pr.seo_title, 120) || `${title} – T Flora`,
        seo_desc: s(pr.seo_desc, 300) || s(pr.short_desc, 250),
        image_url: cover.url,
        gallery_json: cleanImgArr(mergedGal),
        scheduled_at: `${addDaysToDate(weekInfo.startDate, idx)} 09:00`,
        payload: {
          code_hint: s(source ? (source.code || source.source_key) : pr.code_hint, 120) || `AI${weekInfo.weekKey.replace(/\D/g, '').slice(-4)}${idx + 1}`,
          short_desc: s(source ? source.short_desc : pr.short_desc, 500),
          description: s(source ? source.description : pr.description, 8000),
          flower_type: s(source ? source.flower_type : pr.flower_type, 250),
          color: s(source ? source.color : pr.color, 120),
          size: s(source ? source.size : pr.size, 120),
          basket_items: s(source ? source.basket_items : pr.basket_items, 300),
          fruit_types: s(source ? source.fruit_types : pr.fruit_types, 300),
          occasion: s(source ? source.occasion : pr.occasion, 200),
          price_range: source ? (source.sale_price ? `${source.price_text} (giá gốc) - ${source.sale_price_text} (giá giảm)` : source.price_text) : s(pr.price_range, 120),
          source_key: s(source?.source_key, 150),
          source_tab: s(source?.source_tab, 120),
          source_sheet_approved: !!source,
          source_price: Number(source?.price || 0),
          source_price_text: s(source?.price_text, 120),
          source_sale_price: Number(source?.sale_price || 0),
          source_sale_price_text: s(source?.sale_price_text, 120),
          custom_note: s(source?.custom_note || pr.custom_note, 300),
          stock_qty: 0,
          image_alt: cover.alt || title,
        },
      });
    });

    const validateAndMapArticle = (art: Row, idx: number, type: 'post' | 'care_guide', defaultPcat: unknown): string | null => {
      const pcid = postCatIds.has(Number(art.post_category_id)) ? Number(art.post_category_id) : (defaultPcat ? Number(defaultPcat) : null);
      const pic = pickVerifiedMedia(art.image_url, 'post', null, type === 'care_guide' ? idx + 5 : idx);
      const title = s(art.title, 200);
      const slug = makeUniqueSlug(s(art.slug) || title, existingPostSlugs);
      let md = s(art.content_markdown, 25000);

      if (!md || md.length < 180) {
        return `Bài viết "${title}" quá ngắn (${md.length} ký tự).`;
      }
      if (!/^##\s+/m.test(md)) {
        md = `## ${title}\n\n${md}`;
      }
      if (!/\]\(\//.test(md)) {
        md += `\n\n### Xem thêm tại T Flora\n\n- Khám phá các mẫu mới nhất tại [Sản phẩm T Flora](/san-pham) hoặc [Liên hệ tư vấn thiết kế](/tu-van).`;
      }

      const dayOff = Math.max(0, Math.min(6, Number(art.day_offset ?? idx)));
      items.push({
        item_order: order++,
        item_type: type,
        title,
        slug,
        category_id: null,
        post_category_id: pcid,
        proposed_price: 0,
        price_mode: 'contact',
        specs_verified: 1,
        verified_notes: pic.warning,
        primary_keyword: s(art.primary_keyword, 120),
        secondary_keywords: s(art.secondary_keywords, 300),
        seo_title: s(art.seo_title, 120) || `${title} – T Flora`,
        seo_desc: s(art.seo_desc, 300) || s(art.excerpt, 250),
        image_url: pic.url,
        gallery_json: cleanImgArr(pic.url ? [pic.url] : []),
        scheduled_at: `${addDaysToDate(weekInfo.startDate, dayOff)} ${type === 'post' ? '10:30' : '14:30'}`,
        payload: {
          excerpt: s(art.excerpt, 500),
          tags: cleanTags(art.tags || art.secondary_keywords || ''),
          image_alt: s(art.image_alt, 200) || pic.alt || title,
          content: md,
        },
      });
      return null;
    };

    for (let i = 0; i < websitePosts.length; i++) {
      const errMsg = validateAndMapArticle(websitePosts[i], i, 'post', postCatNew);
      if (errMsg) {
        return { ok: false, provider: 'gemini', model, code: 'GEMINI_VALIDATION_ERROR', error: errMsg };
      }
    }
    for (let i = 0; i < careGuides.length; i++) {
      const errMsg = validateAndMapArticle(careGuides[i], i, 'care_guide', postCatCare);
      if (errMsg) {
        return { ok: false, provider: 'gemini', model, code: 'GEMINI_VALIDATION_ERROR', error: errMsg };
      }
    }

    fanpagePosts.forEach((fp: Row, idx: number) => {
      const dayOff = Math.max(0, Math.min(6, Number(fp.day_offset ?? idx)));
      const imgs = Array.isArray(fp.image_urls)
        ? fp.image_urls
            .map((u: unknown) => {
              const nu = normImg(u);
              return nu && ownerMediaMap.has(nu) ? nu : '';
            })
            .filter(Boolean)
        : [];
      const fallback = imgs.length ? null : pickVerifiedMedia('', 'fanpage', null, idx);
      const firstImg = imgs[0] || fallback?.url || '';
      const gallery = imgs.length ? imgs : firstImg ? [firstImg] : [];
      const timeStr = /^\d{2}:\d{2}$/.test(String(fp.suggested_time || '')) ? String(fp.suggested_time) : '19:30';
      items.push({
        item_order: order++,
        item_type: 'fanpage',
        title: s(fp.title, 200),
        slug: '',
        category_id: null,
        post_category_id: null,
        proposed_price: 0,
        price_mode: 'contact',
        specs_verified: 1,
        verified_notes: firstImg ? fallback?.warning || '' : 'Chưa có ảnh thật (is_owner_photo=1) phù hợp cho bài Fanpage này.',
        primary_keyword: '',
        secondary_keywords: '',
        seo_title: '',
        seo_desc: '',
        image_url: firstImg,
        gallery_json: cleanImgArr(gallery),
        scheduled_at: `${addDaysToDate(weekInfo.startDate, dayOff)} ${timeStr}`,
        payload: {
          pillar: ['sales', 'story', 'care_tip', 'engagement'].includes(String(fp.pillar)) ? String(fp.pillar) : 'sales',
          caption: s(fp.caption, 4000),
          hashtags: s(fp.hashtags, 400),
          cta: s(fp.cta, 300),
          link_path: s(fp.link_path, 200) || '/san-pham',
        },
      });
    });

    return {
      ok: true,
      provider: 'gemini',
      model,
      plan_summary: s(parsed.plan_summary, 1000),
      items,
    };
  } catch (err) {
    const info = classifyGeminiErr(err);
    return {
      ok: false,
      provider: 'gemini',
      model,
      code: info.code,
      error: info.message,
    };
  }
}

export async function generateMonthlyReportWithGemini(
  env: Env,
  reportPayload: Row
): Promise<{ ok: boolean; model?: string; ai_summary?: string; next_month_plan?: Row; error?: string }> {
  const model = await getConfiguredGeminiModel(env);
  const ai = getGenAiClient(env);
  if (!ai) {
    return {
      ok: false,
      model,
      error: 'Chưa cấu hình GEMINI_API_KEY trên server nên chưa thể sinh phân tích AI cho báo cáo tháng.',
    };
  }

  const schema = {
    type: Type.OBJECT,
    required: [
      'executive_summary',
      'highlights',
      'underperforming_points',
      'gaps_and_missing_connections',
      'seo_assessment',
      'fanpage_assessment',
      'focus',
      'next_month_themes',
    ],
    properties: {
      executive_summary: { type: Type.STRING },
      highlights: { type: Type.ARRAY, items: { type: Type.STRING } },
      underperforming_points: { type: Type.ARRAY, items: { type: Type.STRING } },
      gaps_and_missing_connections: { type: Type.ARRAY, items: { type: Type.STRING } },
      seo_assessment: { type: Type.STRING },
      fanpage_assessment: { type: Type.STRING },
      focus: { type: Type.STRING },
      next_month_themes: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: ['week', 'theme', 'product_focus', 'content_focus'],
          properties: {
            week: { type: Type.STRING },
            theme: { type: Type.STRING },
            product_focus: { type: Type.STRING },
            content_focus: { type: Type.STRING },
          },
        },
      },
    },
  };

  try {
    const res = await ai.models.generateContent({
      model,
      contents: `Hãy tổng hợp báo cáo Marketing tháng ${reportPayload.month_key} dựa CHỈ trên số liệu thực tế sau (tuyệt đối không tự bịa số liệu của các nguồn đang chưa kết nối hoặc trống dữ liệu):\n${JSON.stringify(reportPayload)}`,
      config: {
        systemInstruction:
          'Bạn là cố vấn tăng trưởng Marketing cho T Flora. Chỉ phân tích trên dữ liệu thật được cung cấp. Nếu GA4, Search Console hoặc Facebook Insights chưa kết nối hoặc không có dữ liệu (empty_data), phải nêu rõ trong gaps_and_missing_connections và đề xuất kế hoạch tháng tới thực tế cho hoa tươi & giỏ quà trái cây.',
        responseMimeType: 'application/json',
        responseSchema: schema,
      },
    });
    const parsed = JSON.parse(res.text || '{}') as Row;
    return {
      ok: true,
      model,
      ai_summary: s(parsed.executive_summary, 3000),
      next_month_plan: {
        model,
        highlights: Array.isArray(parsed.highlights) ? parsed.highlights.slice(0, 6) : [],
        underperforming_points: Array.isArray(parsed.underperforming_points) ? parsed.underperforming_points.slice(0, 6) : [],
        gaps_and_missing_connections: Array.isArray(parsed.gaps_and_missing_connections)
          ? parsed.gaps_and_missing_connections.slice(0, 6)
          : [],
        seo_assessment: s(parsed.seo_assessment, 1000),
        fanpage_assessment: s(parsed.fanpage_assessment, 1000),
        focus: s(parsed.focus, 1000),
        next_month_themes: Array.isArray(parsed.next_month_themes) ? parsed.next_month_themes.slice(0, 4) : [],
      },
    };
  } catch (err) {
    const info = classifyGeminiErr(err);
    return { ok: false, model, error: info.message };
  }
}
