import type { Env, Row } from '../types';
import { s } from '../utils';

export interface SocialPublishInput {
  title: string;
  message: string;
  image_urls: string[];
  link?: string;
  scheduled_at?: string;
  site_origin: string;
  is_ad?: boolean;
  boost?: boolean;
}

export interface SocialPublishResult {
  ok: boolean;
  provider: string;
  external_post_id?: string;
  external_url?: string;
  scheduled?: boolean;
  code?: string;
  error?: string;
}

export function getSocialConfigStatus(env: Env) {
  const metaConfigured = !!(env.FB_PAGE_ID && env.FB_PAGE_ACCESS_TOKEN);
  const windsorConfigured = !!env.WINDSOR_API_KEY;
  return {
    meta_graph_configured: metaConfigured,
    fb_page_id_set: !!env.FB_PAGE_ID,
    windsor_configured: windsorConfigured,
    gemini_configured: !!env.GEMINI_API_KEY,
    ga4_configured: !!(env.GA4_PROPERTY_ID && env.GA4_ACCESS_TOKEN),
    gsc_configured: !!(env.GSC_SITE_URL && env.GSC_ACCESS_TOKEN),
    cron_secret_configured: !!env.MARKETING_CRON_SECRET,
    ads_blocked: true,
    active_social_provider: metaConfigured ? 'meta_graph' : windsorConfigured ? 'windsor_handoff' : 'unconfigured',
  };
}

function toAbsHttpUrl(rawUrl: string, siteOrigin: string): string {
  const u = rawUrl.trim();
  if (!u) return '';
  if (u.startsWith('https://')) return u;
  if (u.startsWith('/assets/')) return siteOrigin.replace(/\/+$/, '') + u;
  return '';
}

function parseScheduledUnix(scheduledAt?: string): number | null {
  if (!scheduledAt) return null;
  const clean = scheduledAt.trim().replace('T', ' ');
  const m = /^(\d{4}-\d{2}-\d{2})(?: (\d{2}):(\d{2}))?$/.exec(clean);
  if (!m) return null;
  const iso = `${m[1]}T${m[2] || '09'}:${m[3] || '00'}:00+07:00`;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  const targetSec = Math.floor(ms / 1000);
  // Meta Graph API requires scheduled_publish_time at least 10 minutes in the future and <= 30 days
  if (targetSec > nowSec + 620 && targetSec < nowSec + 30 * 86400) {
    return targetSec;
  }
  return null;
}

export async function publishFanpagePost(env: Env, input: SocialPublishInput): Promise<SocialPublishResult> {
  if (input.is_ad || input.boost) {
    return {
      ok: false,
      provider: 'policy_guard',
      code: 'ADS_DISABLED',
      error: 'Hệ thống T Flora Marketing nghiêm cấm bật quảng cáo trả phí (Facebook Ads). Chỉ hỗ trợ đăng bài Organic.',
    };
  }

  const pageId = s(env.FB_PAGE_ID, 80);
  const pageToken = s(env.FB_PAGE_ACCESS_TOKEN, 500);
  if (!pageId || !pageToken) {
    return {
      ok: false,
      provider: env.WINDSOR_API_KEY ? 'windsor_handoff' : 'unconfigured',
      code: 'META_NOT_CONFIGURED',
      error:
        'Chưa cấu hình FB_PAGE_ID và FB_PAGE_ACCESS_TOKEN trong Secrets của Cloudflare Worker / .env. Lưu ý: Windsor.ai là connector phân tích dữ liệu (read-only), để tự động đăng bài Fanpage cần Page Access Token từ Meta Graph API, hoặc bạn có thể sao chép nội dung đăng thủ công rồi cập nhật link bài viết.',
    };
  }

  const absImages = (input.image_urls || [])
    .map((x) => toAbsHttpUrl(String(x || ''), input.site_origin))
    .filter(Boolean)
    .slice(0, 10);

  if ((input.image_urls || []).some((x) => String(x || '').startsWith('data:image/'))) {
    return {
      ok: false,
      provider: 'meta_graph',
      code: 'INLINE_IMAGE_UNSUPPORTED',
      error: 'Meta Graph API chỉ nhận URL ảnh HTTPS công khai (ImageKit), không hỗ trợ ảnh inline base64. Hãy tải ảnh qua ImageKit trước khi đăng.',
    };
  }

  const scheduledSec = parseScheduledUnix(input.scheduled_at);
  const message = s(input.message, 5000);
  const graphBase = `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}`;

  try {
    if (absImages.length === 0) {
      const params = new URLSearchParams({
        message,
        access_token: pageToken,
      });
      if (input.link && input.link.startsWith('/')) {
        params.set('link', input.site_origin.replace(/\/+$/, '') + input.link);
      } else if (input.link && input.link.startsWith('https://')) {
        params.set('link', input.link);
      }
      if (scheduledSec) {
        params.set('published', 'false');
        params.set('scheduled_publish_time', String(scheduledSec));
      }
      const res = await fetch(`${graphBase}/feed`, { method: 'POST', body: params });
      const data = (await res.json().catch(() => ({}))) as Row;
      if (!res.ok || !data.id) {
        return {
          ok: false,
          provider: 'meta_graph',
          code: String(data?.error?.code || res.status),
          error: String(data?.error?.message || `Meta Graph API trả về lỗi ${res.status}`),
        };
      }
      const postId = String(data.id);
      return {
        ok: true,
        provider: 'meta_graph',
        external_post_id: postId,
        external_url: `https://www.facebook.com/${postId}`,
        scheduled: !!scheduledSec,
      };
    }

    if (absImages.length === 1) {
      const params = new URLSearchParams({
        url: absImages[0],
        caption: message,
        access_token: pageToken,
      });
      if (scheduledSec) {
        params.set('published', 'false');
        params.set('scheduled_publish_time', String(scheduledSec));
      }
      const res = await fetch(`${graphBase}/photos`, { method: 'POST', body: params });
      const data = (await res.json().catch(() => ({}))) as Row;
      if (!res.ok || (!data.post_id && !data.id)) {
        return {
          ok: false,
          provider: 'meta_graph',
          code: String(data?.error?.code || res.status),
          error: String(data?.error?.message || `Meta Graph API trả về lỗi ${res.status}`),
        };
      }
      const postId = String(data.post_id || data.id);
      return {
        ok: true,
        provider: 'meta_graph',
        external_post_id: postId,
        external_url: `https://www.facebook.com/${postId}`,
        scheduled: !!scheduledSec,
      };
    }

    // Multi-image organic post: upload unpublished photos, then attach to /feed
    const mediaFbids: string[] = [];
    for (const imgUrl of absImages) {
      const upParams = new URLSearchParams({
        url: imgUrl,
        published: 'false',
        access_token: pageToken,
      });
      const upRes = await fetch(`${graphBase}/photos`, { method: 'POST', body: upParams });
      const upData = (await upRes.json().catch(() => ({}))) as Row;
      if (!upRes.ok || !upData.id) {
        return {
          ok: false,
          provider: 'meta_graph',
          code: String(upData?.error?.code || upRes.status),
          error: `Lỗi tải ảnh đa hình lên Fanpage: ${String(upData?.error?.message || upRes.status)}`,
        };
      }
      mediaFbids.push(String(upData.id));
    }

    const feedParams = new URLSearchParams({
      message,
      access_token: pageToken,
    });
    mediaFbids.forEach((fbid, idx) => {
      feedParams.set(`attached_media[${idx}]`, JSON.stringify({ media_fbid: fbid }));
    });
    if (scheduledSec) {
      feedParams.set('published', 'false');
      feedParams.set('scheduled_publish_time', String(scheduledSec));
    }

    const feedRes = await fetch(`${graphBase}/feed`, { method: 'POST', body: feedParams });
    const feedData = (await feedRes.json().catch(() => ({}))) as Row;
    if (!feedRes.ok || !feedData.id) {
      return {
        ok: false,
        provider: 'meta_graph',
        code: String(feedData?.error?.code || feedRes.status),
        error: String(feedData?.error?.message || `Meta Graph API trả về lỗi ${feedRes.status}`),
      };
    }
    const postId = String(feedData.id);
    return {
      ok: true,
      provider: 'meta_graph',
      external_post_id: postId,
      external_url: `https://www.facebook.com/${postId}`,
      scheduled: !!scheduledSec,
    };
  } catch (err) {
    return {
      ok: false,
      provider: 'meta_graph',
      code: 'NETWORK_ERROR',
      error: `Không thể kết nối Meta Graph API: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function syncFanpagePostStatus(
  env: Env,
  externalPostId: string
): Promise<{ ok: boolean; is_published?: boolean; permalink_url?: string; error?: string }> {
  const token = s(env.FB_PAGE_ACCESS_TOKEN, 500);
  if (!token || !externalPostId) {
    return { ok: false, error: 'Thiếu FB_PAGE_ACCESS_TOKEN hoặc external_post_id để đồng bộ trạng thái.' };
  }
  try {
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(externalPostId)}?fields=id,permalink_url,is_published,scheduled_publish_time&access_token=${encodeURIComponent(token)}`;
    const res = await fetch(url);
    const data = (await res.json().catch(() => ({}))) as Row;
    if (!res.ok) {
      return { ok: false, error: String(data?.error?.message || `Lỗi ${res.status}`) };
    }
    return {
      ok: true,
      is_published: data.is_published !== false,
      permalink_url: data.permalink_url ? String(data.permalink_url) : undefined,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
