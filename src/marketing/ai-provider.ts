import { GoogleGenAI, Type } from '@google/genai/web';
import type { Env, Row } from '../types';
import { addDaysToDate } from './helpers';
import { cleanImgArr, cleanTags, normImg, s, slugify } from '../utils';

export const GEMINI_FREE_MODEL = 'gemini-4-hydrogen';

export interface AiGenerateResult {
  ok: boolean;
  provider: 'gemini';
  model: string;
  code?: 'GEMINI_NOT_CONFIGURED' | 'GEMINI_QUOTA_EXCEEDED' | 'GEMINI_ERROR';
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

export async function generateWeekly22PlanWithGemini(
  env: Env,
  weekInfo: { weekKey: string; monthKey: string; startDate: string; endDate: string },
  focusNote = ''
): Promise<AiGenerateResult> {
  const ai = getGenAiClient(env);
  if (!ai) {
    return {
      ok: false,
      provider: 'gemini',
      model: GEMINI_FREE_MODEL,
      code: 'GEMINI_NOT_CONFIGURED',
      error:
        'Chưa cấu hình GEMINI_API_KEY trong Secrets của Cloudflare Worker hoặc file .env trên server. Hệ thống không tự giả lập nội dung AI khi thiếu khóa thật.',
    };
  }

  const db = env.DB;
  const [settingsRows, catRows, postCatRows, prodRows, postRows, mediaRows] = await Promise.all([
    db.prepare('SELECT k,v FROM settings').all<Row>(),
    db.prepare('SELECT id,name,slug,description FROM categories WHERE visible=1 ORDER BY sort,id').all<Row>(),
    db.prepare('SELECT id,name,slug FROM post_categories WHERE active=1 ORDER BY sort,id').all<Row>(),
    db.prepare("SELECT code,name,slug,category_id,price_mode,price FROM products WHERE COALESCE(deleted_at,'')='' ORDER BY id DESC LIMIT 30").all<Row>(),
    db.prepare("SELECT title,slug,category_id FROM posts WHERE COALESCE(deleted_at,'')='' ORDER BY id DESC LIMIT 20").all<Row>(),
    db
      .prepare(
        'SELECT id,url,filename,alt,caption,category_id,tags,keywords,usage_type,is_owner_photo FROM media ORDER BY COALESCE(is_owner_photo,1) DESC, id DESC LIMIT 80'
      )
      .all<Row>(),
  ]);

  const settings = Object.fromEntries(settingsRows.results.map((r) => [r.k, r.v]));
  const categories = catRows.results;
  const postCategories = postCatRows.results;
  const existingProducts = prodRows.results;
  const existingPosts = postRows.results;
  const mediaList = mediaRows.results;

  const validMediaSet = new Set(mediaList.map((m) => String(m.url)));
  const pickVerifiedMedia = (rawUrl: unknown, fallbackUsage: string, catId?: number | null): { url: string; warning: string } => {
    const u = normImg(rawUrl);
    if (u && (validMediaSet.has(u) || u.startsWith('/assets/'))) {
      return { url: u, warning: '' };
    }
    const ownerCat = mediaList.find((m) => Number(m.is_owner_photo ?? 1) === 1 && catId && Number(m.category_id) === Number(catId));
    if (ownerCat) return { url: String(ownerCat.url), warning: '' };
    const ownerUsage = mediaList.find((m) => Number(m.is_owner_photo ?? 1) === 1 && m.usage_type === fallbackUsage);
    if (ownerUsage) return { url: String(ownerUsage.url), warning: '' };
    const anyOwner = mediaList.find((m) => Number(m.is_owner_photo ?? 1) === 1) || mediaList[0];
    if (anyOwner) {
      return {
        url: String(anyOwner.url),
        warning: 'Chưa có ảnh khớp hoàn toàn theo danh mục trong Thư viện; hệ thống tạm chọn ảnh thật sẵn có để bạn kiểm tra.',
      };
    }
    return { url: '', warning: 'Thư viện ảnh chưa có ảnh phù hợp — cần tải ảnh thật lên trước khi xuất bản.' };
  };

  const contextData = {
    brand: settings.brand || 'T Flora',
    tagline: settings.tagline || 'Hoa tươi và giỏ quà trái cây, chọn kỹ từng nhành',
    week: weekInfo,
    focus_note: s(focusNote, 400),
    categories: categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug })),
    post_categories: postCategories.map((c) => ({ id: c.id, name: c.name, slug: c.slug })),
    existing_products_sample: existingProducts.slice(0, 15).map((p) => ({ code: p.code, name: p.name, slug: p.slug })),
    existing_posts_sample: existingPosts.slice(0, 12).map((p) => ({ title: p.title, slug: p.slug })),
    real_media_library: mediaList.map((m) => ({
      url: m.url,
      filename: m.filename,
      alt: m.alt,
      category_id: m.category_id,
      tags: m.tags,
      keywords: m.keywords,
      usage_type: m.usage_type,
      is_owner_photo: m.is_owner_photo,
    })),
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
          required: ['title', 'slug', 'category_id', 'price_mode', 'proposed_price', 'short_desc', 'description', 'seo_title', 'seo_desc', 'primary_keyword'],
          properties: {
            title: { type: Type.STRING },
            code_hint: { type: Type.STRING },
            slug: { type: Type.STRING },
            category_id: { type: Type.INTEGER },
            price_mode: { type: Type.STRING },
            proposed_price: { type: Type.INTEGER },
            short_desc: { type: Type.STRING },
            description: { type: Type.STRING },
            flower_type: { type: Type.STRING },
            color: { type: Type.STRING },
            size: { type: Type.STRING },
            basket_items: { type: Type.STRING },
            fruit_types: { type: Type.STRING },
            occasion: { type: Type.STRING },
            price_range: { type: Type.STRING },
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
      model: GEMINI_FREE_MODEL,
      contents: `Hãy lập kế hoạch Marketing tuần ${weekInfo.weekKey} (${weekInfo.startDate} đến ${weekInfo.endDate}) cho T Flora từ dữ liệu thật dưới đây:\n${JSON.stringify(contextData)}`,
      config: {
        systemInstruction: [
          'Bạn là chuyên gia Content & SEO Marketing cho thương hiệu hoa tươi và giỏ quà trái cây T Flora tại Việt Nam.',
          'Bắt buộc tạo ĐÚNG 22 mục: 5 products, 5 website_posts, 5 care_guides, 7 fanpage_posts.',
          'NGUYÊN TẮC TRUNG THỰC & AN TOÀN:',
          '1. CHỈ sử dụng URL hình ảnh có trong real_media_library (ưu tiên is_owner_photo=1 và khớp category_id/tags). Tuyệt đối KHÔNG tự bịa URL bên ngoài.',
          '2. Với sản phẩm: mọi thông số kỹ thuật hoặc giá bán đề xuất khi chưa có xác nhận thật phải ghi rõ ở verified_notes là "Thông số & giá đề xuất tham khảo — cần cửa hàng xác nhận". Không bịa chứng nhận hay cam kết y tế/nhập khẩu sai sự thật.',
          '3. Bài viết website & bài kinh nghiệm phải dùng Markdown rõ H2 (##), H3 (###), danh sách gạch đầu dòng, giọng văn tự nhiên hữu ích cho người Việt, có liên kết nội bộ tới /san-pham, /tu-van hoặc /p/<slug> có thật trong context.',
          '4. 7 bài Fanpage phải có đa dạng pillar: sales, story, care_tip, engagement; KHÔNG nhắc quảng cáo trả phí.',
        ].join('\n'),
        responseMimeType: 'application/json',
        responseSchema: schema,
      },
    });

    const parsed = JSON.parse(res.text || '{}') as Row;
    const products = Array.isArray(parsed.products) ? parsed.products.slice(0, 5) : [];
    const websitePosts = Array.isArray(parsed.website_posts) ? parsed.website_posts.slice(0, 5) : [];
    const careGuides = Array.isArray(parsed.care_guides) ? parsed.care_guides.slice(0, 5) : [];
    const fanpagePosts = Array.isArray(parsed.fanpage_posts) ? parsed.fanpage_posts.slice(0, 7) : [];

    if (products.length < 5 || websitePosts.length < 5 || careGuides.length < 5 || fanpagePosts.length < 7) {
      return {
        ok: false,
        provider: 'gemini',
        model: GEMINI_FREE_MODEL,
        code: 'GEMINI_ERROR',
        error: `Gemini trả về thiếu số lượng chuẩn 22 mục (nhận được ${products.length} SP, ${websitePosts.length} bài web, ${careGuides.length} kinh nghiệm, ${fanpagePosts.length} Fanpage). Vui lòng thử tạo lại.`,
      };
    }

    const defaultCatId = categories[0]?.id ? Number(categories[0].id) : null;
    const catIds = new Set(categories.map((c) => Number(c.id)));
    const postCatNew =
      postCategories.find((c) => c.slug === 'bai-viet-moi')?.id || postCategories[0]?.id || null;
    const postCatCare =
      postCategories.find((c) => /kinh-nghiem|cach-chon/.test(String(c.slug)))?.id || postCategories[0]?.id || null;
    const postCatIds = new Set(postCategories.map((c) => Number(c.id)));

    const items: Row[] = [];
    let order = 1;

    products.forEach((pr: Row, idx: number) => {
      const cid = catIds.has(Number(pr.category_id)) ? Number(pr.category_id) : defaultCatId;
      const cover = pickVerifiedMedia(pr.primary_image_url, 'product', cid);
      const galArr = Array.isArray(pr.gallery_urls)
        ? pr.gallery_urls.map((u: unknown) => pickVerifiedMedia(u, 'product', cid).url).filter(Boolean)
        : [];
      const mergedGal = Array.from(new Set([cover.url, ...galArr].filter(Boolean))).slice(0, 6);
      const title = s(pr.title, 200) || `Sản phẩm AI tuần ${weekInfo.weekKey} #${idx + 1}`;
      items.push({
        item_order: order++,
        item_type: 'product',
        title,
        slug: slugify(s(pr.slug) || title),
        category_id: cid,
        post_category_id: null,
        proposed_price: Math.max(0, Math.round(Number(pr.proposed_price) || 0)),
        price_mode: pr.price_mode === 'fixed' && Number(pr.proposed_price) > 0 ? 'fixed' : 'contact',
        specs_verified: 0,
        verified_notes:
          s(pr.verified_notes, 400) ||
          cover.warning ||
          'Giá & thông số do AI đề xuất — chủ shop cần kiểm tra thông số thật và xác nhận trước khi xuất bản.',
        primary_keyword: s(pr.primary_keyword, 120),
        secondary_keywords: s(pr.secondary_keywords, 300),
        seo_title: s(pr.seo_title, 120) || `${title} – T Flora`,
        seo_desc: s(pr.seo_desc, 300) || s(pr.short_desc, 250),
        image_url: cover.url,
        gallery_json: cleanImgArr(mergedGal),
        scheduled_at: `${addDaysToDate(weekInfo.startDate, idx)} 09:00`,
        payload: {
          code_hint: s(pr.code_hint, 30) || `AI${weekInfo.weekKey.replace(/\D/g, '').slice(-4)}${idx + 1}`,
          short_desc: s(pr.short_desc, 500),
          description: s(pr.description, 8000),
          flower_type: s(pr.flower_type, 250),
          color: s(pr.color, 120),
          size: s(pr.size, 120),
          basket_items: s(pr.basket_items, 300),
          fruit_types: s(pr.fruit_types, 300),
          occasion: s(pr.occasion, 200),
          price_range: s(pr.price_range, 120),
          custom_note: s(pr.custom_note, 300),
        },
      });
    });

    const mapArticle = (art: Row, idx: number, type: 'post' | 'care_guide', defaultPcat: unknown) => {
      const pcid = postCatIds.has(Number(art.post_category_id)) ? Number(art.post_category_id) : (defaultPcat ? Number(defaultPcat) : null);
      const pic = pickVerifiedMedia(art.image_url, 'post', null);
      const title = s(art.title, 200) || `Bài viết AI #${idx + 1}`;
      const dayOff = Math.max(0, Math.min(6, Number(art.day_offset ?? idx)));
      items.push({
        item_order: order++,
        item_type: type,
        title,
        slug: slugify(s(art.slug) || title),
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
          image_alt: s(art.image_alt, 200) || title,
          content: s(art.content_markdown, 25000),
        },
      });
    };

    websitePosts.forEach((a: Row, i: number) => mapArticle(a, i, 'post', postCatNew));
    careGuides.forEach((a: Row, i: number) => mapArticle(a, i, 'care_guide', postCatCare));

    fanpagePosts.forEach((fp: Row, idx: number) => {
      const dayOff = Math.max(0, Math.min(6, Number(fp.day_offset ?? idx)));
      const imgs = Array.isArray(fp.image_urls)
        ? fp.image_urls.map((u: unknown) => pickVerifiedMedia(u, 'fanpage', null).url).filter(Boolean)
        : [];
      const firstImg = imgs[0] || pickVerifiedMedia('', 'fanpage', null).url;
      const gallery = imgs.length ? imgs : firstImg ? [firstImg] : [];
      const timeStr = /^\d{2}:\d{2}$/.test(String(fp.suggested_time || '')) ? String(fp.suggested_time) : '19:30';
      items.push({
        item_order: order++,
        item_type: 'fanpage',
        title: s(fp.title, 200) || `Bài Fanpage ngày ${idx + 1}`,
        slug: '',
        category_id: null,
        post_category_id: null,
        proposed_price: 0,
        price_mode: 'contact',
        specs_verified: 1,
        verified_notes: firstImg ? '' : 'Chưa có ảnh từ thư viện cho bài Fanpage này.',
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
      model: GEMINI_FREE_MODEL,
      plan_summary: s(parsed.plan_summary, 1000),
      items,
    };
  } catch (err) {
    const info = classifyGeminiErr(err);
    return {
      ok: false,
      provider: 'gemini',
      model: GEMINI_FREE_MODEL,
      code: info.code,
      error: info.message,
    };
  }
}

export async function generateMonthlyReportWithGemini(
  env: Env,
  reportPayload: Row
): Promise<{ ok: boolean; ai_summary?: string; next_month_plan?: Row; error?: string }> {
  const ai = getGenAiClient(env);
  if (!ai) {
    return {
      ok: false,
      error: 'Chưa cấu hình GEMINI_API_KEY trên server nên chưa thể sinh phân tích AI cho báo cáo tháng.',
    };
  }

  const schema = {
    type: Type.OBJECT,
    required: ['executive_summary', 'highlights', 'gaps_and_missing_connections', 'next_month_focus', 'next_month_themes'],
    properties: {
      executive_summary: { type: Type.STRING },
      highlights: { type: Type.ARRAY, items: { type: Type.STRING } },
      gaps_and_missing_connections: { type: Type.ARRAY, items: { type: Type.STRING } },
      next_month_focus: { type: Type.STRING },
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
      model: GEMINI_FREE_MODEL,
      contents: `Hãy tổng hợp báo cáo Marketing tháng ${reportPayload.month_key} dựa CHỈ trên số liệu thực tế sau (tuyệt đối không tự bịa số liệu của các nguồn đang "Chưa kết nối"):\n${JSON.stringify(reportPayload)}`,
      config: {
        systemInstruction:
          'Bạn là cố vấn tăng trưởng Marketing cho T Flora. Chỉ phân tích trên dữ liệu thật được cung cấp. Nếu GA4, Search Console hoặc Facebook Insights chưa kết nối, phải nêu rõ là chưa có dữ liệu đo lường từ nguồn đó và đề xuất kế hoạch tháng tới dựa trên dữ liệu bán hàng & nội dung D1 hiện có.',
        responseMimeType: 'application/json',
        responseSchema: schema,
      },
    });
    const parsed = JSON.parse(res.text || '{}') as Row;
    return {
      ok: true,
      ai_summary: s(parsed.executive_summary, 2500),
      next_month_plan: {
        highlights: Array.isArray(parsed.highlights) ? parsed.highlights.slice(0, 6) : [],
        gaps_and_missing_connections: Array.isArray(parsed.gaps_and_missing_connections)
          ? parsed.gaps_and_missing_connections.slice(0, 6)
          : [],
        next_month_focus: s(parsed.next_month_focus, 1000),
        next_month_themes: Array.isArray(parsed.next_month_themes) ? parsed.next_month_themes.slice(0, 4) : [],
      },
    };
  } catch (err) {
    const info = classifyGeminiErr(err);
    return { ok: false, error: info.message };
  }
}
