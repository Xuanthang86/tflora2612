import type { D1Database, Env, Row } from '../types';
import { nowVN, s } from '../utils';

export interface EffectiveGoogleConfig {
  project_id: string;
  ga4_property_id: string;
  gsc_site_url: string;
  drive_folder_id: string;
  gemini_model: string;
  gemini_base_url: string;
  gemini_last_checked_at: string;
  gemini_last_status: string;
  gemini_last_error: string;
  gemini_last_colo: string;
  disconnected: boolean;
  has_oauth_credentials: boolean;
  has_oauth_refresh_token: boolean;
  has_service_account: boolean;
  service_account_email: string;
  has_legacy_ga4_token: boolean;
  has_legacy_gsc_token: boolean;
  auth_method: 'oauth2_refresh_token' | 'service_account' | 'legacy_static_token' | 'unconfigured';
  last_checked_at: string;
  last_sync_at: string;
  last_check: Row | null;
}

export interface GoogleTokenResult {
  ok: boolean;
  access_token?: string;
  auth_method: EffectiveGoogleConfig['auth_method'];
  code?: 'NOT_CONFIGURED' | 'RECONNECT_REQUIRED' | 'TOKEN_ERROR' | 'DISCONNECTED';
  reconnect_required?: boolean;
  error?: string;
}

const TOKEN_CACHE = new Map<string, { token: string; expiresAt: number }>();

const NON_SECRET_CONFIG_KEYS = [
  'google_cloud_project_id',
  'ga4_property_id',
  'gsc_site_url',
  'google_drive_folder_id',
  'google_sheets_spreadsheet_id',
  'gemini_model',
  'gemini_base_url',
  'gemini_last_checked_at',
  'gemini_last_status',
  'gemini_last_error',
  'gemini_last_colo',
  'google_disconnected',
  'google_last_checked_at',
  'google_last_sync_at',
  'google_last_check_json',
] as const;

export async function readMarketingConfigMap(db: D1Database): Promise<Record<string, string>> {
  try {
    const rows = (await db.prepare('SELECT k,v FROM marketing_config').all<{ k: string; v: string }>()).results;
    return Object.fromEntries(rows.map((r) => [r.k, String(r.v || '')]));
  } catch {
    return {};
  }
}

export async function setMarketingConfigValues(db: D1Database, entries: Record<string, string>) {
  const allowed = new Set<string>(NON_SECRET_CONFIG_KEYS);
  const stmts = Object.entries(entries)
    .filter(([k]) => allowed.has(k))
    .map(([k, v]) =>
      db
        .prepare('INSERT INTO marketing_config(k,v,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=CURRENT_TIMESTAMP')
        .bind(k, String(v ?? ''))
    );
  if (stmts.length) await db.batch(stmts);
}

function parseServiceAccountMeta(raw?: string): { valid: boolean; client_email: string; private_key: string; token_uri: string } {
  const txt = String(raw || '').trim();
  if (!txt) return { valid: false, client_email: '', private_key: '', token_uri: '' };
  try {
    const obj = JSON.parse(txt) as Row;
    const client_email = s(obj.client_email, 200);
    const private_key = String(obj.private_key || '');
    const token_uri = s(obj.token_uri, 200) || 'https://oauth2.googleapis.com/token';
    return { valid: !!(client_email && private_key.includes('BEGIN PRIVATE KEY')), client_email, private_key, token_uri };
  } catch {
    return { valid: false, client_email: '', private_key: '', token_uri: '' };
  }
}

export async function getEffectiveGoogleConfig(env: Env): Promise<EffectiveGoogleConfig> {
  const cfg = await readMarketingConfigMap(env.DB);
  const disconnected = cfg.google_disconnected === '1';

  const pickVal = (dbKey: string, envVal?: string) => {
    if (disconnected) return s(cfg[dbKey], 300);
    return s(cfg[dbKey], 300) || s(envVal, 300);
  };

  const project_id = pickVal('google_cloud_project_id', env.GOOGLE_CLOUD_PROJECT_ID);
  const ga4_property_id = pickVal('ga4_property_id', env.GA4_PROPERTY_ID).replace(/^properties\//i, '');
  const gsc_site_url = pickVal('gsc_site_url', env.GSC_SITE_URL);
  const drive_folder_id = pickVal('google_drive_folder_id', env.GOOGLE_DRIVE_FOLDER_ID);
  const gemini_model = s(cfg.gemini_model, 80) || s(env.GEMINI_MODEL, 80) || 'gemini-4-hydrogen';
  const gemini_base_url = s(cfg.gemini_base_url, 300) || s(env.GEMINI_BASE_URL, 300);

  const hasClient = !!(s(env.GOOGLE_CLIENT_ID, 250) && s(env.GOOGLE_CLIENT_SECRET, 250));
  const hasRefresh = !!s(env.GOOGLE_REFRESH_TOKEN, 1500);
  const sa = parseServiceAccountMeta(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const hasLegacyGa4 = !!s(env.GA4_ACCESS_TOKEN, 1500);
  const hasLegacyGsc = !!s(env.GSC_ACCESS_TOKEN, 1500);

  let auth_method: EffectiveGoogleConfig['auth_method'] = 'unconfigured';
  if (!disconnected) {
    if (hasClient && hasRefresh) auth_method = 'oauth2_refresh_token';
    else if (sa.valid) auth_method = 'service_account';
    else if (hasLegacyGa4 || hasLegacyGsc) auth_method = 'legacy_static_token';
  }

  let last_check: Row | null = null;
  if (cfg.google_last_check_json) {
    try {
      last_check = JSON.parse(cfg.google_last_check_json) as Row;
    } catch {
      last_check = null;
    }
  }

  return {
    project_id,
    ga4_property_id,
    gsc_site_url,
    drive_folder_id,
    gemini_model,
    gemini_base_url,
    gemini_last_checked_at: cfg.gemini_last_checked_at || '',
    gemini_last_status: cfg.gemini_last_status || '',
    gemini_last_error: cfg.gemini_last_error || '',
    gemini_last_colo: cfg.gemini_last_colo || '',
    disconnected,
    has_oauth_credentials: hasClient,
    has_oauth_refresh_token: hasRefresh,
    has_service_account: sa.valid,
    service_account_email: disconnected ? '' : sa.client_email,
    has_legacy_ga4_token: hasLegacyGa4,
    has_legacy_gsc_token: hasLegacyGsc,
    auth_method,
    last_checked_at: cfg.google_last_checked_at || '',
    last_sync_at: cfg.google_last_sync_at || '',
    last_check,
  };
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const clean = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function signServiceAccountJwt(sa: { client_email: string; private_key: string; token_uri: string }, scopes: string[]): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: scopes.join(' '),
      aud: sa.token_uri,
      exp: nowSec + 3600,
      iat: nowSec,
    })
  );
  const unsigned = `${header}.${claim}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${base64UrlEncode(new Uint8Array(sig))}`;
}

export async function getGoogleAccessToken(
  env: Env,
  cfg: EffectiveGoogleConfig,
  service: 'ga4' | 'gsc' | 'drive' | 'sheets'
): Promise<GoogleTokenResult> {
  if (cfg.disconnected) {
    return {
      ok: false,
      auth_method: 'unconfigured',
      code: 'DISCONNECTED',
      reconnect_required: true,
      error: 'Kết nối Google đang ở trạng thái ngắt kết nối trên hệ thống. Hãy lưu cấu hình mới hoặc kiểm tra kết nối lại.',
    };
  }

  const clientId = s(env.GOOGLE_CLIENT_ID, 250);
  const clientSecret = s(env.GOOGLE_CLIENT_SECRET, 250);
  const refreshToken = s(env.GOOGLE_REFRESH_TOKEN, 1500);

  if (clientId && clientSecret && refreshToken) {
    const cacheKey = `oauth:${clientId}:${refreshToken.slice(-8)}`;
    const cached = TOKEN_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() + 60_000) {
      return { ok: true, access_token: cached.token, auth_method: 'oauth2_refresh_token' };
    }
    try {
      const params = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      });
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: params,
      });
      const data = (await res.json().catch(() => ({}))) as Row;
      if (!res.ok || !data.access_token) {
        TOKEN_CACHE.delete(cacheKey);
        const errCode = String(data.error || '');
        const revoked = errCode === 'invalid_grant' || errCode === 'unauthorized_client' || res.status === 400 || res.status === 401;
        return {
          ok: false,
          auth_method: 'oauth2_refresh_token',
          code: revoked ? 'RECONNECT_REQUIRED' : 'TOKEN_ERROR',
          reconnect_required: revoked,
          error: revoked
            ? 'Google OAuth Refresh Token đã hết hạn hoặc bị thu hồi (invalid_grant). Cần cấp lại GOOGLE_REFRESH_TOKEN mới trong Worker Secrets.'
            : `Không thể làm mới Access Token Google: ${String(data.error_description || data.error || res.status)}`,
        };
      }
      const ttlMs = Math.max(120, Number(data.expires_in || 3600)) * 1000;
      TOKEN_CACHE.set(cacheKey, { token: String(data.access_token), expiresAt: Date.now() + ttlMs });
      return { ok: true, access_token: String(data.access_token), auth_method: 'oauth2_refresh_token' };
    } catch (err) {
      return {
        ok: false,
        auth_method: 'oauth2_refresh_token',
        code: 'TOKEN_ERROR',
        error: `Lỗi kết nối tới Google OAuth2: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  const sa = parseServiceAccountMeta(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if (sa.valid) {
    const scopeList = [
      'https://www.googleapis.com/auth/analytics.readonly',
      'https://www.googleapis.com/auth/webmasters.readonly',
      'https://www.googleapis.com/auth/drive.readonly',
      'https://www.googleapis.com/auth/drive.metadata.readonly',
      'https://www.googleapis.com/auth/spreadsheets.readonly',
    ];
    const cacheKey = `sa:${sa.client_email}`;
    const cached = TOKEN_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() + 60_000) {
      return { ok: true, access_token: cached.token, auth_method: 'service_account' };
    }
    try {
      const assertion = await signServiceAccountJwt(sa, scopeList);
      const res = await fetch(sa.token_uri, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Row;
      if (!res.ok || !data.access_token) {
        TOKEN_CACHE.delete(cacheKey);
        return {
          ok: false,
          auth_method: 'service_account',
          code: 'RECONNECT_REQUIRED',
          reconnect_required: true,
          error: `Service Account không lấy được Access Token: ${String(data.error_description || data.error || res.status)}`,
        };
      }
      const ttlMs = Math.max(120, Number(data.expires_in || 3600)) * 1000;
      TOKEN_CACHE.set(cacheKey, { token: String(data.access_token), expiresAt: Date.now() + ttlMs });
      return { ok: true, access_token: String(data.access_token), auth_method: 'service_account' };
    } catch (err) {
      return {
        ok: false,
        auth_method: 'service_account',
        code: 'TOKEN_ERROR',
        error: `Lỗi ký JWT Service Account: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  if (service === 'ga4' && s(env.GA4_ACCESS_TOKEN, 1500)) {
    return { ok: true, access_token: s(env.GA4_ACCESS_TOKEN, 1500), auth_method: 'legacy_static_token' };
  }
  if (service === 'gsc' && s(env.GSC_ACCESS_TOKEN, 1500)) {
    return { ok: true, access_token: s(env.GSC_ACCESS_TOKEN, 1500), auth_method: 'legacy_static_token' };
  }

  return {
    ok: false,
    auth_method: 'unconfigured',
    code: 'NOT_CONFIGURED',
    error:
      'Chưa cấu hình Google OAuth2 (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN) hoặc GOOGLE_SERVICE_ACCOUNT_JSON trong Worker Secrets.',
  };
}

export async function fetchGa4Report(env: Env, start: string, end: string, includeBreakdown = true): Promise<Row> {
  const cfg = await getEffectiveGoogleConfig(env);
  if (!cfg.ga4_property_id) {
    return {
      source: 'GA4 (Google Analytics 4)',
      connected: false,
      status_code: 'NOT_CONFIGURED',
      status_label: 'Chưa cấu hình Property ID',
      auth_method: cfg.auth_method,
      empty_data: false,
      reconnect_required: false,
      missing_secrets: ['GA4_PROPERTY_ID', 'GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET + GOOGLE_REFRESH_TOKEN (hoặc GOOGLE_SERVICE_ACCOUNT_JSON)'],
      sessions: 0,
      active_users: 0,
      total_users: 0,
      page_views: 0,
      conversions: 0,
      traffic_sources: [],
      top_pages: [],
      low_pages: [],
      weekly_breakdown: [],
    };
  }

  const tok = await getGoogleAccessToken(env, cfg, 'ga4');
  if (!tok.ok || !tok.access_token) {
    return {
      source: 'GA4 (Google Analytics 4)',
      connected: false,
      status_code: tok.code || 'TOKEN_ERROR',
      status_label: tok.reconnect_required ? 'Cần kết nối lại Google' : 'Chưa kết nối',
      auth_method: tok.auth_method,
      empty_data: false,
      reconnect_required: !!tok.reconnect_required,
      error: tok.error,
      sessions: 0,
      active_users: 0,
      total_users: 0,
      page_views: 0,
      conversions: 0,
      traffic_sources: [],
      top_pages: [],
      low_pages: [],
      weekly_breakdown: [],
    };
  }

  const runGaReport = async (bodyObj: Row) => {
    const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(cfg.ga4_property_id)}:runReport`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tok.access_token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(bodyObj),
    });
    const data = (await res.json().catch(() => ({}))) as Row;
    return { ok: res.ok, status: res.status, data };
  };

  try {
    const ovRes = await runGaReport({
      dateRanges: [{ startDate: start, endDate: end }],
      metrics: [
        { name: 'sessions' },
        { name: 'activeUsers' },
        { name: 'totalUsers' },
        { name: 'screenPageViews' },
        { name: 'conversions' },
      ],
    });
    if (!ovRes.ok) {
      const authErr = ovRes.status === 401 || ovRes.status === 403;
      return {
        source: 'GA4 (Google Analytics 4)',
        connected: false,
        status_code: authErr ? 'AUTH_ERROR' : 'API_ERROR',
        status_label: authErr ? 'Thiếu quyền hoặc hết hạn token GA4' : 'Lỗi kết nối GA4',
        auth_method: tok.auth_method,
        empty_data: false,
        reconnect_required: ovRes.status === 401,
        error: String(ovRes.data?.error?.message || `HTTP ${ovRes.status}`),
        sessions: 0,
        active_users: 0,
        total_users: 0,
        page_views: 0,
        conversions: 0,
        traffic_sources: [],
        top_pages: [],
        low_pages: [],
        weekly_breakdown: [],
      };
    }

    const vals = ovRes.data?.rows?.[0]?.metricValues || [];
    const sessions = Number(vals[0]?.value || 0);
    const active_users = Number(vals[1]?.value || 0);
    const total_users = Number(vals[2]?.value || 0);
    const page_views = Number(vals[3]?.value || 0);
    const conversions = Number(vals[4]?.value || 0);

    let traffic_sources: Row[] = [];
    let top_pages: Row[] = [];
    let low_pages: Row[] = [];
    let weekly_breakdown: Row[] = [];

    if (includeBreakdown) {
      const [srcRes, pageRes, wkRes] = await Promise.all([
        runGaReport({
          dateRanges: [{ startDate: start, endDate: end }],
          dimensions: [{ name: 'sessionSourceMedium' }],
          metrics: [{ name: 'sessions' }, { name: 'activeUsers' }, { name: 'screenPageViews' }, { name: 'conversions' }],
          orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
          limit: 8,
        }),
        runGaReport({
          dateRanges: [{ startDate: start, endDate: end }],
          dimensions: [{ name: 'pagePath' }, { name: 'pageTitle' }],
          metrics: [{ name: 'screenPageViews' }, { name: 'activeUsers' }, { name: 'sessions' }, { name: 'conversions' }],
          orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
          limit: 25,
        }),
        runGaReport({
          dateRanges: [{ startDate: start, endDate: end }],
          dimensions: [{ name: 'isoYearIsoWeek' }],
          metrics: [{ name: 'sessions' }, { name: 'activeUsers' }, { name: 'screenPageViews' }, { name: 'conversions' }],
          orderBys: [{ dimension: { dimensionName: 'isoYearIsoWeek' } }],
          limit: 8,
        }),
      ]);

      if (srcRes.ok && Array.isArray(srcRes.data?.rows)) {
        traffic_sources = srcRes.data.rows.map((r: Row) => ({
          source_medium: r.dimensionValues?.[0]?.value || '(direct) / (none)',
          sessions: Number(r.metricValues?.[0]?.value || 0),
          active_users: Number(r.metricValues?.[1]?.value || 0),
          page_views: Number(r.metricValues?.[2]?.value || 0),
          conversions: Number(r.metricValues?.[3]?.value || 0),
        }));
      }

      if (pageRes.ok && Array.isArray(pageRes.data?.rows)) {
        const mappedPages: Row[] = pageRes.data.rows.map((r: Row) => ({
          path: r.dimensionValues?.[0]?.value || '/',
          title: r.dimensionValues?.[1]?.value || '',
          page_views: Number(r.metricValues?.[0]?.value || 0),
          active_users: Number(r.metricValues?.[1]?.value || 0),
          sessions: Number(r.metricValues?.[2]?.value || 0),
          conversions: Number(r.metricValues?.[3]?.value || 0),
        }));
        top_pages = mappedPages.slice(0, 8);
        low_pages = mappedPages
          .filter((p) => p.page_views > 0)
          .slice()
          .sort((a, b) => a.page_views - b.page_views || a.conversions - b.conversions)
          .slice(0, 5);
      }

      if (wkRes.ok && Array.isArray(wkRes.data?.rows)) {
        weekly_breakdown = wkRes.data.rows.map((r: Row) => ({
          iso_week: r.dimensionValues?.[0]?.value || '',
          sessions: Number(r.metricValues?.[0]?.value || 0),
          active_users: Number(r.metricValues?.[1]?.value || 0),
          page_views: Number(r.metricValues?.[2]?.value || 0),
          conversions: Number(r.metricValues?.[3]?.value || 0),
        }));
      }
    }

    const emptyData = sessions === 0 && active_users === 0 && page_views === 0;
    return {
      source: 'GA4 (Google Analytics 4)',
      connected: true,
      status_code: emptyData ? 'EMPTY_DATA' : 'CONNECTED',
      status_label: emptyData
        ? 'Đã kết nối (chưa phát sinh phiên truy cập trong kỳ)'
        : tok.auth_method === 'legacy_static_token'
          ? 'Đã kết nối (cảnh báo: đang dùng Access Token tĩnh ngắn hạn)'
          : 'Đã kết nối (dữ liệu thật)',
      auth_method: tok.auth_method,
      empty_data: emptyData,
      reconnect_required: false,
      sessions,
      active_users,
      total_users,
      page_views,
      conversions,
      traffic_sources,
      top_pages,
      low_pages,
      weekly_breakdown,
    };
  } catch (err) {
    return {
      source: 'GA4 (Google Analytics 4)',
      connected: false,
      status_code: 'NETWORK_ERROR',
      status_label: 'Lỗi kết nối GA4',
      auth_method: tok.auth_method,
      empty_data: false,
      reconnect_required: false,
      error: err instanceof Error ? err.message : String(err),
      sessions: 0,
      active_users: 0,
      total_users: 0,
      page_views: 0,
      conversions: 0,
      traffic_sources: [],
      top_pages: [],
      low_pages: [],
      weekly_breakdown: [],
    };
  }
}

export async function fetchGscReport(env: Env, start: string, end: string, includeDetails = true): Promise<Row> {
  const cfg = await getEffectiveGoogleConfig(env);
  if (!cfg.gsc_site_url) {
    return {
      source: 'Google Search Console',
      connected: false,
      status_code: 'NOT_CONFIGURED',
      status_label: 'Chưa cấu hình Site URL',
      auth_method: cfg.auth_method,
      empty_data: false,
      reconnect_required: false,
      missing_secrets: ['GSC_SITE_URL', 'GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET + GOOGLE_REFRESH_TOKEN (hoặc GOOGLE_SERVICE_ACCOUNT_JSON)'],
      clicks: 0,
      impressions: 0,
      ctr: 0,
      avg_position: 0,
      top_queries: [],
      top_pages: [],
      low_ctr_opportunities: [],
      seo_suggestions: [],
    };
  }

  const tok = await getGoogleAccessToken(env, cfg, 'gsc');
  if (!tok.ok || !tok.access_token) {
    return {
      source: 'Google Search Console',
      connected: false,
      status_code: tok.code || 'TOKEN_ERROR',
      status_label: tok.reconnect_required ? 'Cần kết nối lại Google' : 'Chưa kết nối',
      auth_method: tok.auth_method,
      empty_data: false,
      reconnect_required: !!tok.reconnect_required,
      error: tok.error,
      clicks: 0,
      impressions: 0,
      ctr: 0,
      avg_position: 0,
      top_queries: [],
      top_pages: [],
      low_ctr_opportunities: [],
      seo_suggestions: [],
    };
  }

  const queryGsc = async (payload: Row) => {
    const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(cfg.gsc_site_url)}/searchAnalytics/query`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tok.access_token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as Row;
    return { ok: res.ok, status: res.status, data };
  };

  try {
    // 1. Site-wide aggregate metrics (no dimensions => true site totals, never biased by rowLimit)
    const aggRes = await queryGsc({
      startDate: start,
      endDate: end,
      dataState: 'all',
    });

    if (!aggRes.ok) {
      const authErr = aggRes.status === 401 || aggRes.status === 403;
      return {
        source: 'Google Search Console',
        connected: false,
        status_code: aggRes.status === 401 ? 'AUTH_ERROR' : aggRes.status === 403 ? 'FORBIDDEN' : 'API_ERROR',
        status_label: authErr ? 'Thiếu quyền hoặc hết hạn token Search Console' : 'Lỗi kết nối Search Console',
        auth_method: tok.auth_method,
        empty_data: false,
        reconnect_required: aggRes.status === 401,
        error: String(aggRes.data?.error?.message || `HTTP ${aggRes.status}`),
        clicks: 0,
        impressions: 0,
        ctr: 0,
        avg_position: 0,
        top_queries: [],
        top_pages: [],
        low_ctr_opportunities: [],
        seo_suggestions: [],
      };
    }

    const aggRow = Array.isArray(aggRes.data?.rows) && aggRes.data.rows.length ? aggRes.data.rows[0] : null;
    const clicks = Number(aggRow?.clicks || 0);
    const impressions = Number(aggRow?.impressions || 0);
    const ctr = Number(((Number(aggRow?.ctr || 0)) * 100).toFixed(2));
    const avg_position = Number(Number(aggRow?.position || 0).toFixed(1));

    let top_queries: Row[] = [];
    let top_pages: Row[] = [];
    let low_ctr_opportunities: Row[] = [];
    const seo_suggestions: string[] = [];

    if (includeDetails) {
      const [qRes, pRes] = await Promise.all([
        queryGsc({ startDate: start, endDate: end, dimensions: ['query'], rowLimit: 25, dataState: 'all' }),
        queryGsc({ startDate: start, endDate: end, dimensions: ['page'], rowLimit: 15, dataState: 'all' }),
      ]);

      if (qRes.ok && Array.isArray(qRes.data?.rows)) {
        top_queries = qRes.data.rows.map((r: Row) => ({
          query: r.keys?.[0] || '',
          clicks: Number(r.clicks || 0),
          impressions: Number(r.impressions || 0),
          ctr: Number(((Number(r.ctr || 0)) * 100).toFixed(2)),
          position: Number(Number(r.position || 0).toFixed(1)),
        }));
        low_ctr_opportunities = top_queries
          .filter((q) => q.impressions >= 20 && q.ctr < 3)
          .sort((a, b) => b.impressions - a.impressions)
          .slice(0, 6);
      }

      if (pRes.ok && Array.isArray(pRes.data?.rows)) {
        top_pages = pRes.data.rows.map((r: Row) => ({
          page: r.keys?.[0] || '',
          clicks: Number(r.clicks || 0),
          impressions: Number(r.impressions || 0),
          ctr: Number(((Number(r.ctr || 0)) * 100).toFixed(2)),
          position: Number(Number(r.position || 0).toFixed(1)),
        }));
      }

      if (low_ctr_opportunities.length > 0) {
        const sample = low_ctr_opportunities[0];
        seo_suggestions.push(
          `Từ khóa "${sample.query}" có ${sample.impressions} hiển thị nhưng CTR chỉ ${sample.ctr}% (hạng ${sample.position}): nên tối ưu SEO Title & Meta Description hấp dẫn hơn.`
        );
      }
      if (impressions > 0 && avg_position > 10) {
        seo_suggestions.push(
          `Thứ hạng trung bình hiện là ${avg_position}: ưu tiên bổ sung bài viết hướng dẫn chuyên sâu và internal link từ trang chủ/bài viết về sản phẩm chủ lực.`
        );
      }
    }

    const emptyData = clicks === 0 && impressions === 0;
    return {
      source: 'Google Search Console',
      connected: true,
      status_code: emptyData ? 'EMPTY_DATA' : 'CONNECTED',
      status_label: emptyData
        ? 'Đã kết nối (chưa có dữ liệu tìm kiếm Google trong kỳ)'
        : tok.auth_method === 'legacy_static_token'
          ? 'Đã kết nối (cảnh báo: đang dùng Access Token tĩnh ngắn hạn)'
          : 'Đã kết nối (dữ liệu thật)',
      auth_method: tok.auth_method,
      empty_data: emptyData,
      reconnect_required: false,
      clicks,
      impressions,
      ctr,
      avg_position,
      top_queries,
      top_pages,
      low_ctr_opportunities,
      seo_suggestions,
    };
  } catch (err) {
    return {
      source: 'Google Search Console',
      connected: false,
      status_code: 'NETWORK_ERROR',
      status_label: 'Lỗi kết nối Search Console',
      auth_method: tok.auth_method,
      empty_data: false,
      reconnect_required: false,
      error: err instanceof Error ? err.message : String(err),
      clicks: 0,
      impressions: 0,
      ctr: 0,
      avg_position: 0,
      top_queries: [],
      top_pages: [],
      low_ctr_opportunities: [],
      seo_suggestions: [],
    };
  }
}

export async function checkDriveFolderAccess(env: Env, folderIdOverride?: string): Promise<Row> {
  const cfg = await getEffectiveGoogleConfig(env);
  const folderId = s(folderIdOverride, 120) || cfg.drive_folder_id;
  if (!folderId) {
    return {
      source: 'Google Drive',
      connected: false,
      status_code: 'NOT_CONFIGURED',
      status_label: 'Chưa cấu hình Google Drive Folder ID',
      auth_method: cfg.auth_method,
      reconnect_required: false,
    };
  }

  const tok = await getGoogleAccessToken(env, cfg, 'drive');
  if (!tok.ok || !tok.access_token) {
    return {
      source: 'Google Drive',
      connected: false,
      status_code: tok.code || 'TOKEN_ERROR',
      status_label: tok.reconnect_required ? 'Cần kết nối lại Google' : 'Chưa kết nối',
      auth_method: tok.auth_method,
      reconnect_required: !!tok.reconnect_required,
      error: tok.error,
    };
  }

  try {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType,capabilities(canAddChildren,canEdit),webViewLink&supportsAllDrives=true`,
      { headers: { authorization: `Bearer ${tok.access_token}` } }
    );
    const data = (await res.json().catch(() => ({}))) as Row;
    if (!res.ok) {
      return {
        source: 'Google Drive',
        connected: false,
        status_code: res.status === 401 ? 'AUTH_ERROR' : res.status === 403 || res.status === 404 ? 'FORBIDDEN' : 'API_ERROR',
        status_label: res.status === 404 ? 'Không tìm thấy thư mục Drive' : 'Lỗi quyền truy cập Google Drive',
        auth_method: tok.auth_method,
        reconnect_required: res.status === 401,
        error: String(data?.error?.message || `HTTP ${res.status}`),
      };
    }
    if (data.mimeType !== 'application/vnd.google-apps.folder') {
      return {
        source: 'Google Drive',
        connected: false,
        status_code: 'INVALID_FOLDER',
        status_label: 'ID không phải thư mục Google Drive',
        auth_method: tok.auth_method,
        error: `Mục ${data.name || folderId} có loại ${data.mimeType}, không phải thư mục.`,
      };
    }
    const canWrite = data.capabilities?.canAddChildren !== false;
    return {
      source: 'Google Drive',
      connected: canWrite,
      status_code: canWrite ? 'CONNECTED' : 'READ_ONLY',
      status_label: canWrite ? 'Đã kết nối (có quyền ghi file)' : 'Chỉ có quyền đọc (cần quyền Editor cho thư mục)',
      auth_method: tok.auth_method,
      folder_id: data.id,
      folder_name: data.name,
      folder_url: data.webViewLink || `https://drive.google.com/drive/folders/${data.id}`,
      error: canWrite ? '' : 'Tài khoản Google chưa có quyền thêm/cập nhật file trong thư mục này.',
    };
  } catch (err) {
    return {
      source: 'Google Drive',
      connected: false,
      status_code: 'NETWORK_ERROR',
      status_label: 'Lỗi kết nối Google Drive',
      auth_method: tok.auth_method,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function listDriveFolders(env: Env): Promise<{ ok: boolean; folders: Row[]; error?: string }> {
  const cfg = await getEffectiveGoogleConfig(env);
  const tok = await getGoogleAccessToken(env, cfg, 'drive');
  if (!tok.ok || !tok.access_token) {
    return { ok: false, folders: [], error: tok.error || 'Chưa kết nối Google Drive' };
  }
  try {
    const q = encodeURIComponent("mimeType='application/vnd.google-apps.folder' and trashed=false");
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,webViewLink)&orderBy=modifiedTime desc&pageSize=25&supportsAllDrives=true&includeItemsFromAllDrives=true`,
      { headers: { authorization: `Bearer ${tok.access_token}` } }
    );
    const data = (await res.json().catch(() => ({}))) as Row;
    if (!res.ok) return { ok: false, folders: [], error: String(data?.error?.message || `HTTP ${res.status}`) };
    return { ok: true, folders: Array.isArray(data.files) ? data.files : [] };
  } catch (err) {
    return { ok: false, folders: [], error: err instanceof Error ? err.message : String(err) };
  }
}

function escapeDriveQueryLiteral(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function exportDocumentToGoogleDrive(
  env: Env,
  opts: {
    export_type: 'monthly_report' | 'weekly_plan';
    period_key: string;
    format: 'json' | 'csv' | 'html';
    file_name: string;
    mime_type: string;
    content: string;
    actor: string;
  }
): Promise<Row> {
  const db = env.DB;
  const cfg = await getEffectiveGoogleConfig(env);
  const folderId = cfg.drive_folder_id;
  const exportKey = `${opts.export_type}:${opts.period_key}:${opts.format}`;

  const recordFail = async (msg: string) => {
    await db
      .prepare(
        `INSERT INTO marketing_drive_exports(export_key,export_type,period_key,format,folder_id,file_name,status,error_message,exported_by,updated_at)
         VALUES(?,?,?,?,?,?,'failed',?,?,CURRENT_TIMESTAMP)
         ON CONFLICT(export_key) DO UPDATE SET
           folder_id=excluded.folder_id,
           file_name=excluded.file_name,
           status='failed',
           error_message=excluded.error_message,
           exported_by=excluded.exported_by,
           updated_at=CURRENT_TIMESTAMP`
      )
      .bind(exportKey, opts.export_type, opts.period_key, opts.format, folderId || '', opts.file_name, s(msg, 800), s(opts.actor, 120))
      .run();
    return { ok: false, export_key: exportKey, error: msg };
  };

  if (!folderId) return recordFail('Chưa cấu hình GOOGLE_DRIVE_FOLDER_ID.');

  const tok = await getGoogleAccessToken(env, cfg, 'drive');
  if (!tok.ok || !tok.access_token) return recordFail(tok.error || 'Chưa xác thực Google Drive.');

  try {
    const existingRow = await db.prepare('SELECT drive_file_id FROM marketing_drive_exports WHERE export_key=?').bind(exportKey).first<{ drive_file_id: string }>();
    let targetFileId = s(existingRow?.drive_file_id, 120);

    // Search Drive folder by exact filename to avoid duplicates if DB lost drive_file_id
    if (!targetFileId) {
      const q = encodeURIComponent(
        `name='${escapeDriveQueryLiteral(opts.file_name)}' and '${escapeDriveQueryLiteral(folderId)}' in parents and trashed=false`
      );
      const findRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,webViewLink)&supportsAllDrives=true&includeItemsFromAllDrives=true`, {
        headers: { authorization: `Bearer ${tok.access_token}` },
      });
      if (findRes.ok) {
        const findData = (await findRes.json().catch(() => ({}))) as Row;
        if (Array.isArray(findData.files) && findData.files[0]?.id) {
          targetFileId = String(findData.files[0].id);
        }
      }
    }

    let uploaded: Row | null = null;
    if (targetFileId) {
      const patchRes = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(targetFileId)}?uploadType=media&fields=id,name,webViewLink&supportsAllDrives=true`,
        {
          method: 'PATCH',
          headers: {
            authorization: `Bearer ${tok.access_token}`,
            'content-type': opts.mime_type,
          },
          body: opts.content,
        }
      );
      if (patchRes.ok) {
        uploaded = (await patchRes.json().catch(() => ({}))) as Row;
      } else if (patchRes.status === 404) {
        targetFileId = '';
      } else {
        const errData = (await patchRes.json().catch(() => ({}))) as Row;
        return recordFail(String(errData?.error?.message || `Drive PATCH HTTP ${patchRes.status}`));
      }
    }

    if (!uploaded) {
      const boundary = `tflora_${Date.now().toString(36)}`;
      const metaJson = JSON.stringify({
        name: opts.file_name,
        parents: [folderId],
        description: `T Flora AI Marketing export (${opts.export_type} ${opts.period_key}, non-PII)`,
      });
      const multipartBody =
        `--${boundary}\r\n` +
        `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${metaJson}\r\n` +
        `--${boundary}\r\n` +
        `Content-Type: ${opts.mime_type}\r\n\r\n` +
        `${opts.content}\r\n` +
        `--${boundary}--`;

      const createRes = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink&supportsAllDrives=true',
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${tok.access_token}`,
            'content-type': `multipart/related; boundary=${boundary}`,
          },
          body: multipartBody,
        }
      );
      const createData = (await createRes.json().catch(() => ({}))) as Row;
      if (!createRes.ok || !createData.id) {
        return recordFail(String(createData?.error?.message || `Drive POST HTTP ${createRes.status}`));
      }
      uploaded = createData;
    }

    const fileId = String(uploaded.id || '');
    const webUrl = String(uploaded.webViewLink || `https://drive.google.com/file/d/${fileId}/view`);
    await db
      .prepare(
        `INSERT INTO marketing_drive_exports(export_key,export_type,period_key,format,folder_id,drive_file_id,drive_web_url,file_name,status,error_message,exported_by,updated_at)
         VALUES(?,?,?,?,?,?,?,?,'ok','',?,CURRENT_TIMESTAMP)
         ON CONFLICT(export_key) DO UPDATE SET
           folder_id=excluded.folder_id,
           drive_file_id=excluded.drive_file_id,
           drive_web_url=excluded.drive_web_url,
           file_name=excluded.file_name,
           status='ok',
           error_message='',
           exported_by=excluded.exported_by,
           updated_at=CURRENT_TIMESTAMP`
      )
      .bind(exportKey, opts.export_type, opts.period_key, opts.format, folderId, fileId, webUrl, opts.file_name, s(opts.actor, 120))
      .run();

    return {
      ok: true,
      export_key: exportKey,
      drive_file_id: fileId,
      drive_web_url: webUrl,
      file_name: opts.file_name,
      updated: !!targetFileId,
    };
  } catch (err) {
    return recordFail(err instanceof Error ? err.message : String(err));
  }
}

export async function checkGscVerificationFile(env: Env, origin: string): Promise<Row> {
  const pathUrl = '/google272b99956d632818.html';
  const expected = 'google-site-verification: google272b99956d632818.html';
  try {
    const res = await env.ASSETS.fetch(new Request(origin.replace(/\/+$/, '') + pathUrl));
    const txt = (await res.text()).trim();
    const ok = res.ok && txt === expected;
    return {
      path: pathUrl,
      url: origin.replace(/\/+$/, '') + pathUrl,
      local_served: ok,
      content_valid: txt === expected,
      note: ok
        ? 'Tệp xác minh Search Console đang phục vụ đúng nội dung ở đường dẫn gốc; cần bấm Verify trên Google Search Console để hoàn tất xác minh domain production.'
        : `Không đọc được đúng nội dung tệp ${pathUrl} (HTTP ${res.status}).`,
    };
  } catch (err) {
    return {
      path: pathUrl,
      url: origin.replace(/\/+$/, '') + pathUrl,
      local_served: false,
      content_valid: false,
      note: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function submitGscSitemap(env: Env, sitemapUrl = 'https://tflora.xuanthang.io.vn/sitemap.xml'): Promise<Row> {
  const cfg = await getEffectiveGoogleConfig(env);
  if (!cfg.gsc_site_url) {
    return { ok: false, skipped: true, reason: 'Chưa cấu hình Search Console Site URL' };
  }
  const tok = await getGoogleAccessToken(env, cfg, 'gsc');
  if (!tok.ok || !tok.access_token) {
    return { ok: false, skipped: true, reason: tok.error || 'Chưa có token Google Search Console' };
  }
  try {
    const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(cfg.gsc_site_url)}/sitemaps/${encodeURIComponent(sitemapUrl)}`;
    const res = await fetch(endpoint, {
      method: 'PUT',
      headers: { authorization: `Bearer ${tok.access_token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok || res.status === 204) {
      return { ok: true, site_url: cfg.gsc_site_url, sitemap_url: sitemapUrl };
    }
    const errData = (await res.json().catch(() => ({}))) as Row;
    return {
      ok: false,
      status: res.status,
      reason: String(errData?.error?.message || `HTTP ${res.status} (nếu dùng scope webmasters.readonly, hãy bấm gửi sitemap trực tiếp trong Google Search Console)`),
    };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

export async function verifyGoogleConnections(env: Env, origin: string, markSync = false): Promise<Row> {
  const cfg = await getEffectiveGoogleConfig(env);
  const now = nowVN();
  const today = now.slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);

  const [ga4, gsc, drive, htmlCheck] = await Promise.all([
    fetchGa4Report(env, weekAgo, today, false),
    fetchGscReport(env, weekAgo, today, false),
    checkDriveFolderAccess(env),
    checkGscVerificationFile(env, origin),
  ]);

  const result: Row = {
    checked_at: now,
    project_id: cfg.project_id,
    auth_method: cfg.auth_method,
    disconnected: cfg.disconnected,
    ga4,
    search_console: gsc,
    drive,
    verification_file: htmlCheck,
  };

  const patch: Record<string, string> = {
    google_last_checked_at: now,
    google_last_check_json: JSON.stringify(result),
  };
  if (markSync && (ga4.connected || gsc.connected || drive.connected)) {
    patch.google_last_sync_at = now;
  }
  await setMarketingConfigValues(env.DB, patch);
  return result;
}

export async function getGoogleStatusSummary(env: Env, origin: string): Promise<Row> {
  const cfg = await getEffectiveGoogleConfig(env);
  const [exportsRows, htmlCheck, cfgMap, sheetCount] = await Promise.all([
    env.DB.prepare('SELECT id,export_key,export_type,period_key,format,folder_id,drive_file_id,drive_web_url,file_name,status,error_message,exported_by,updated_at FROM marketing_drive_exports ORDER BY id DESC LIMIT 20').all<Row>(),
    checkGscVerificationFile(env, origin),
    readMarketingConfigMap(env.DB),
    env.DB.prepare("SELECT COUNT(*) AS c FROM marketing_sheet_products WHERE status='active'").first<{c:number}>().catch(() => ({c:0})),
  ]);

  return {
    config: {
      project_id: cfg.project_id,
      ga4_property_id: cfg.ga4_property_id,
      gsc_site_url: cfg.gsc_site_url,
      drive_folder_id: cfg.drive_folder_id,
      sheets_spreadsheet_id: cfgMap.google_sheets_spreadsheet_id || s(env.GOOGLE_SHEETS_SPREADSHEET_ID, 150),
      sheets_last_sync_at: cfgMap.google_sheets_last_sync_at || '',
      sheets_product_count: Number(sheetCount?.c || 0),
      gemini_model: cfg.gemini_model,
      gemini_base_url: cfg.gemini_base_url,
      disconnected: cfg.disconnected,
      auth_method: cfg.auth_method,
      has_oauth_credentials: cfg.has_oauth_credentials,
      has_oauth_refresh_token: cfg.has_oauth_refresh_token,
      has_service_account: cfg.has_service_account,
      service_account_email: cfg.service_account_email,
      has_legacy_static_tokens: cfg.has_legacy_ga4_token || cfg.has_legacy_gsc_token,
      last_checked_at: cfg.last_checked_at,
      last_sync_at: cfg.last_sync_at,
    },
    last_check: cfg.last_check,
    verification_file: htmlCheck,
    drive_exports: exportsRows.results,
  };
}
