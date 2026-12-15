import type { Env, Row } from '../types';
import type { EffectiveGoogleConfig } from './google';
import { DEFAULT_GEMINI_MODEL, resolveGeminiModel } from './helpers';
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
  extra_params?: Row;
}

export interface SocialPublishResult {
  ok: boolean;
  provider: string;
  external_post_id?: string;
  external_url?: string;
  scheduled?: boolean;
  social_status?: 'published' | 'scheduled' | 'failed';
  code?: string;
  transient?: boolean;
  permanent?: boolean;
  error?: string;
}

export interface SocialSyncResult {
  ok: boolean;
  social_status: 'published' | 'scheduled' | 'cancelled' | 'failed' | 'unknown';
  is_published?: boolean;
  permalink_url?: string;
  scheduled_publish_time?: string;
  transient?: boolean;
  error?: string;
}

export function getSocialConfigStatus(env: Env, googleCfg?: EffectiveGoogleConfig) {
  const metaConfigured = !!(env.FB_PAGE_ID && env.FB_PAGE_ACCESS_TOKEN);
  const windsorConfigured = !!env.WINDSOR_API_KEY;
  const ga4Configured = googleCfg
    ? !googleCfg.disconnected && !!googleCfg.ga4_property_id && googleCfg.auth_method !== 'unconfigured'
    : !!(env.GA4_PROPERTY_ID && (env.GA4_ACCESS_TOKEN || env.GOOGLE_REFRESH_TOKEN || env.GOOGLE_SERVICE_ACCOUNT_JSON));
  const gscConfigured = googleCfg
    ? !googleCfg.disconnected && !!googleCfg.gsc_site_url && googleCfg.auth_method !== 'unconfigured'
    : !!(env.GSC_SITE_URL && (env.GSC_ACCESS_TOKEN || env.GOOGLE_REFRESH_TOKEN || env.GOOGLE_SERVICE_ACCOUNT_JSON));
  const driveConfigured = googleCfg
    ? !googleCfg.disconnected && !!googleCfg.drive_folder_id && googleCfg.auth_method !== 'unconfigured'
    : !!(env.GOOGLE_DRIVE_FOLDER_ID && (env.GOOGLE_REFRESH_TOKEN || env.GOOGLE_SERVICE_ACCOUNT_JSON));
  const geminiModel = googleCfg?.gemini_model || resolveGeminiModel(env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL);
  const geminiKeySet = !!env.GEMINI_API_KEY;
  const rawStoredErr = geminiKeySet ? googleCfg?.gemini_last_error || '' : '';
  const isStored503 = /\b503\b|unavailable|high demand|overloaded|try again later/i.test(rawStoredErr);
  const geminiRawStatus = !geminiKeySet
    ? 'not_configured'
    : googleCfg?.gemini_last_status === 'error' && isStored503
      ? 'high_demand'
      : googleCfg?.gemini_last_status || 'unverified';
  const geminiLastError =
    geminiRawStatus === 'high_demand' && rawStoredErr.includes('{')
      ? 'Hệ thống Gemini AI hiện đang quá tải tạm thời (503 UNAVAILABLE) trên các model khả dụng. Vui lòng thử lại sau 1–2 phút hoặc dùng nút "Tạo khung nháp 22 mục thủ công" / đổi sang model gemini-3.1-flash-lite.'
      : rawStoredErr;
  const geminiStatusLabels: Record<string, string> = {
    connected: 'Đã kết nối',
    high_demand: 'Quá tải tạm thời (503)',
    location_unsupported: 'Lỗi vùng kết nối',
    auth_error: 'Lỗi API Key',
    quota_exceeded: 'Hết hạn mức (429)',
    model_error: 'Model không hợp lệ',
    error: 'Lỗi kết nối',
    unverified: 'Đã đặt Key (chưa kiểm tra)',
    not_configured: 'Chưa cấu hình',
  };
  const effectiveBaseUrl = googleCfg?.gemini_base_url || s(env.GEMINI_BASE_URL, 300);
  const geminiViaGateway = /^https:\/\/[^\s]+$/i.test(effectiveBaseUrl);

  return {
    meta_configured: metaConfigured,
    meta_graph_configured: metaConfigured,
    fb_page_id_set: !!env.FB_PAGE_ID,
    windsor_configured: windsorConfigured,
    windsor_export_configured: !!env.WINDSOR_EXPORT_URL,
    gemini_configured: geminiKeySet,
    gemini_connected: geminiKeySet && geminiRawStatus === 'connected',
    gemini_status: geminiRawStatus,
    gemini_status_label: geminiStatusLabels[geminiRawStatus] || 'Lỗi kết nối',
    gemini_last_error: geminiLastError,
    gemini_last_checked_at: googleCfg?.gemini_last_checked_at || '',
    gemini_last_colo: googleCfg?.gemini_last_colo || '',
    gemini_via_gateway: geminiViaGateway,
    gemini_base_url: effectiveBaseUrl,
    gemini_model: geminiModel,
    ga4_configured: ga4Configured,
    gsc_configured: gscConfigured,
    drive_configured: driveConfigured,
    google_auth_method: googleCfg?.auth_method || (env.GOOGLE_REFRESH_TOKEN && env.GOOGLE_CLIENT_ID ? 'oauth2_refresh_token' : env.GOOGLE_SERVICE_ACCOUNT_JSON ? 'service_account' : env.GA4_ACCESS_TOKEN || env.GSC_ACCESS_TOKEN ? 'legacy_static_token' : 'unconfigured'),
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

function isTransientMetaErr(status: number, errCode: unknown): boolean {
  const c = Number(errCode || 0);
  return status >= 500 || status === 429 || [1, 2, 4, 17, 32, 341, 613].includes(c);
}

function formatMetaError(
  status: number,
  data: Row,
  prefix = ''
): { code: string; status_code: 'AUTH_ERROR' | 'API_ERROR'; transient: boolean; permanent: boolean; message: string } {
  const errCode = Number(data?.error?.code || 0);
  const rawMsg = String(data?.error?.message || `HTTP ${status}`);
  const isAuth =
    status === 401 ||
    errCode === 190 ||
    /session is invalid|user logged out|error validating access token|access token has expired/i.test(rawMsg);
  if (isAuth) {
    return {
      code: 'AUTH_ERROR',
      status_code: 'AUTH_ERROR',
      transient: false,
      permanent: true,
      message:
        'Meta Access Token (FB_PAGE_ACCESS_TOKEN) đã hết hạn hoặc bị vô hiệu hóa do tài khoản Facebook vừa đăng xuất / đổi mật khẩu. Hãy tạo System User Token hoặc Page Access Token không hết hạn mới và cập nhật lại Secret FB_PAGE_ACCESS_TOKEN trên Cloudflare Worker.',
    };
  }
  const transient = isTransientMetaErr(status, errCode);
  return {
    code: String(errCode || status),
    status_code: 'API_ERROR',
    transient,
    permanent: !transient,
    message: prefix ? `${prefix}${rawMsg}` : rawMsg,
  };
}

const DISALLOWED_AD_KEYS = ['is_ad', 'boost', 'ad_account_id', 'campaign_id', 'adset_id', 'promoted_object', 'boost_budget'];

export function hasDisallowedAdsFields(obj: Row): boolean {
  if (!obj || typeof obj !== 'object') return false;
  for (const k of DISALLOWED_AD_KEYS) {
    const val = obj[k];
    if (val === true || val === 1 || (typeof val === 'string' && val.trim() !== '' && val !== '0' && val !== 'false')) {
      return true;
    }
  }
  return false;
}

export async function verifyMetaConnection(env: Env): Promise<Row> {
  const pageId = s(env.FB_PAGE_ID, 80);
  const token = s(env.FB_PAGE_ACCESS_TOKEN, 500);
  if (!pageId || !token) {
    return {
      connected: false,
      status_code: 'NOT_CONFIGURED',
      status_label: 'Chưa kết nối Meta Graph API',
      missing_secrets: ['FB_PAGE_ID', 'FB_PAGE_ACCESS_TOKEN'],
    };
  }
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}?fields=id,name&access_token=${encodeURIComponent(token)}`
    );
    const data = (await res.json().catch(() => ({}))) as Row;
    if (!res.ok || !data.id) {
      const formatted = formatMetaError(res.status, data);
      return {
        connected: false,
        status_code: formatted.status_code,
        status_label: formatted.status_code === 'AUTH_ERROR' ? 'Token Meta hết hạn' : 'Lỗi kết nối Meta Fanpage',
        error: formatted.message,
      };
    }
    return {
      connected: true,
      status_code: 'CONNECTED',
      status_label: 'Đã kết nối Meta Graph API v21.0',
      page_id: data.id,
      page_name: data.name || '',
      fan_count: 0,
    };
  } catch (err) {
    return {
      connected: false,
      status_code: 'NETWORK_ERROR',
      status_label: 'Lỗi kết nối Meta Fanpage',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function publishFanpagePost(env: Env, input: SocialPublishInput): Promise<SocialPublishResult> {
  if (input.is_ad || input.boost || (input.extra_params && hasDisallowedAdsFields(input.extra_params))) {
    return {
      ok: false,
      provider: 'policy_guard',
      code: 'ADS_DISABLED',
      permanent: true,
      error: 'Hệ thống T Flora Marketing nghiêm cấm bật quảng cáo trả phí (Facebook Ads / Boost). Chỉ hỗ trợ đăng bài Organic.',
    };
  }

  const pageId = s(env.FB_PAGE_ID, 80);
  const pageToken = s(env.FB_PAGE_ACCESS_TOKEN, 500);
  if (!pageId || !pageToken) {
    return {
      ok: false,
      provider: env.WINDSOR_API_KEY ? 'windsor_handoff' : 'unconfigured',
      code: 'META_NOT_CONFIGURED',
      permanent: true,
      error:
        'Chưa cấu hình FB_PAGE_ID và FB_PAGE_ACCESS_TOKEN trong Secrets của Cloudflare Worker / .env. Lưu ý: Windsor.ai là connector phân tích dữ liệu (read-only), để tự động đăng bài Fanpage cần Page Access Token từ Meta Graph API, hoặc bạn có thể sao chép nội dung đăng thủ công rồi xác nhận link bài viết.',
    };
  }

  if ((input.image_urls || []).some((x) => String(x || '').startsWith('data:image/'))) {
    return {
      ok: false,
      provider: 'meta_graph',
      code: 'INLINE_IMAGE_UNSUPPORTED',
      permanent: true,
      error: 'Meta Graph API chỉ nhận URL ảnh HTTPS công khai (ImageKit), không hỗ trợ ảnh inline base64. Hãy tải ảnh qua ImageKit trước khi đăng.',
    };
  }

  const absImages = (input.image_urls || [])
    .map((x) => toAbsHttpUrl(String(x || ''), input.site_origin))
    .filter(Boolean)
    .slice(0, 10);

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
        const formatted = formatMetaError(res.status, data, 'Meta Graph API trả về lỗi: ');
        return {
          ok: false,
          provider: 'meta_graph',
          code: formatted.code,
          transient: formatted.transient,
          permanent: formatted.permanent,
          error: formatted.message,
        };
      }
      const postId = String(data.id);
      return {
        ok: true,
        provider: 'meta_graph',
        external_post_id: postId,
        external_url: `https://www.facebook.com/${postId}`,
        scheduled: !!scheduledSec,
        social_status: scheduledSec ? 'scheduled' : 'published',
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
        const formatted = formatMetaError(res.status, data, 'Meta Graph API trả về lỗi: ');
        return {
          ok: false,
          provider: 'meta_graph',
          code: formatted.code,
          transient: formatted.transient,
          permanent: formatted.permanent,
          error: formatted.message,
        };
      }
      const postId = String(data.post_id || data.id);
      return {
        ok: true,
        provider: 'meta_graph',
        external_post_id: postId,
        external_url: `https://www.facebook.com/${postId}`,
        scheduled: !!scheduledSec,
        social_status: scheduledSec ? 'scheduled' : 'published',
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
        const formatted = formatMetaError(upRes.status, upData, 'Lỗi tải ảnh đa hình lên Fanpage: ');
        return {
          ok: false,
          provider: 'meta_graph',
          code: formatted.code,
          transient: formatted.transient,
          permanent: formatted.permanent,
          error: formatted.message,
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
      const formatted = formatMetaError(feedRes.status, feedData, 'Meta Graph API trả về lỗi: ');
      return {
        ok: false,
        provider: 'meta_graph',
        code: formatted.code,
        transient: formatted.transient,
        permanent: formatted.permanent,
        error: formatted.message,
      };
    }
    const postId = String(feedData.id);
    return {
      ok: true,
      provider: 'meta_graph',
      external_post_id: postId,
      external_url: `https://www.facebook.com/${postId}`,
      scheduled: !!scheduledSec,
      social_status: scheduledSec ? 'scheduled' : 'published',
    };
  } catch (err) {
    return {
      ok: false,
      provider: 'meta_graph',
      code: 'NETWORK_ERROR',
      transient: true,
      permanent: false,
      error: `Không thể kết nối Meta Graph API: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function syncFanpagePostStatus(
  env: Env,
  externalPostId: string
): Promise<SocialSyncResult> {
  const token = s(env.FB_PAGE_ACCESS_TOKEN, 500);
  if (!token || !externalPostId) {
    return {
      ok: false,
      social_status: 'unknown',
      error: 'Thiếu FB_PAGE_ACCESS_TOKEN hoặc external_post_id để đồng bộ trạng thái.',
    };
  }
  try {
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(externalPostId)}?fields=id,permalink_url,is_published,scheduled_publish_time&access_token=${encodeURIComponent(token)}`;
    const res = await fetch(url);
    const data = (await res.json().catch(() => ({}))) as Row;
    if (!res.ok) {
      const errCode = Number(data?.error?.code || 0);
      const subCode = Number(data?.error?.error_subcode || 0);
      // Deleted or not found on Facebook Page
      if (res.status === 404 || (errCode === 100 && subCode === 33)) {
        return {
          ok: true,
          social_status: 'cancelled',
          is_published: false,
          error: 'Bài đăng đã bị xóa hoặc hủy lịch trên Facebook Page.',
        };
      }
      const formatted = formatMetaError(res.status, data);
      return {
        ok: false,
        social_status: formatted.transient ? 'unknown' : 'failed',
        transient: formatted.transient,
        error: formatted.message,
      };
    }

    const isPublished = data.is_published !== false;
    return {
      ok: true,
      social_status: isPublished ? 'published' : 'scheduled',
      is_published: isPublished,
      permalink_url: data.permalink_url ? String(data.permalink_url) : undefined,
      scheduled_publish_time: data.scheduled_publish_time ? String(data.scheduled_publish_time) : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      social_status: 'unknown',
      transient: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
