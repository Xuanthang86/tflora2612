import type { Env, Row } from '../types';
import { generateMonthlyReportWithGemini } from './ai-provider';
import { normalizeMonthKey, parseJsonObj } from './helpers';
import { nowVN, s } from '../utils';

function monthDateRange(monthKey: string): { start: string; end: string } {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const start = `${yStr}-${mStr}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const end = `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`;
  return { start, end };
}

function base64UrlEncode(input: string | Uint8Array): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function pemToDerBytes(pem: string): ArrayBuffer {
  const normalized = pem.replace(/\\n/g, '\n');
  const b64 = normalized
    .replace(/-----BEGIN [A-Z0-9 ]+-----/g, '')
    .replace(/-----END [A-Z0-9 ]+-----/g, '')
    .replace(/\s+/g, '');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

async function getGoogleAccessToken(
  env: Env,
  scope: string,
  explicitToken?: string
): Promise<{ token: string; authMode: string; error?: string }> {
  const direct = s(explicitToken, 1500);
  if (direct) return { token: direct, authMode: 'access_token' };

  // 1. Service Account JSON or CLIENT_EMAIL + PRIVATE_KEY
  let clientEmail = s(env.GOOGLE_CLIENT_EMAIL, 250);
  let privateKey = String(env.GOOGLE_PRIVATE_KEY || '').trim();
  const saRaw = String(env.GOOGLE_SERVICE_ACCOUNT_JSON || '').trim();
  if (saRaw && (!clientEmail || !privateKey)) {
    try {
      const parsed = JSON.parse(saRaw) as Row;
      if (parsed.client_email) clientEmail = s(parsed.client_email, 250);
      if (parsed.private_key) privateKey = String(parsed.private_key);
    } catch {
      return { token: '', authMode: 'service_account_error', error: 'GOOGLE_SERVICE_ACCOUNT_JSON không phải JSON hợp lệ.' };
    }
  }

  if (clientEmail && privateKey) {
    try {
      const iat = Math.floor(Date.now() / 1000);
      const exp = iat + 3600;
      const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
      const claims = base64UrlEncode(
        JSON.stringify({
          iss: clientEmail,
          scope,
          aud: 'https://oauth2.googleapis.com/token',
          iat,
          exp,
        })
      );
      const signingInput = `${header}.${claims}`;
      const key = await crypto.subtle.importKey(
        'pkcs8',
        pemToDerBytes(privateKey),
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const sigBuf = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(signingInput));
      const assertion = `${signingInput}.${base64UrlEncode(new Uint8Array(sigBuf))}`;
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Row;
      if (!res.ok || !data.access_token) {
        return {
          token: '',
          authMode: 'service_account_error',
          error: String(data.error_description || data.error || `OAuth2 HTTP ${res.status}`),
        };
      }
      return { token: String(data.access_token), authMode: 'service_account_jwt' };
    } catch (err) {
      return {
        token: '',
        authMode: 'service_account_error',
        error: `Lỗi ký Service Account JWT: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  // 2. OAuth2 Refresh Token flow
  const cid = s(env.GOOGLE_CLIENT_ID, 250);
  const csec = s(env.GOOGLE_CLIENT_SECRET, 250);
  const rtok = s(env.GOOGLE_REFRESH_TOKEN, 1000);
  if (cid && csec && rtok) {
    try {
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: cid,
          client_secret: csec,
          refresh_token: rtok,
          grant_type: 'refresh_token',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Row;
      if (!res.ok || !data.access_token) {
        return {
          token: '',
          authMode: 'oauth_refresh_error',
          error: String(data.error_description || data.error || `OAuth2 refresh HTTP ${res.status}`),
        };
      }
      return { token: String(data.access_token), authMode: 'oauth2_refresh' };
    } catch (err) {
      return {
        token: '',
        authMode: 'oauth_refresh_error',
        error: `Lỗi đổi Google Refresh Token: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  return { token: '', authMode: 'unconfigured' };
}

async function fetchGa4Metrics(env: Env, start: string, end: string): Promise<Row> {
  const propId = s(env.GA4_PROPERTY_ID, 60);
  if (!propId) {
    return {
      source: 'GA4 (Google Analytics 4)',
      connected: false,
      status_label: 'Chưa kết nối',
      missing_secrets: ['GA4_PROPERTY_ID', 'GA4_ACCESS_TOKEN hoặc GOOGLE_SERVICE_ACCOUNT_JSON'],
      sessions: 0,
      active_users: 0,
      page_views: 0,
      conversions: 0,
      metrics: null,
    };
  }
  const auth = await getGoogleAccessToken(env, 'https://www.googleapis.com/auth/analytics.readonly', env.GA4_ACCESS_TOKEN);
  if (!auth.token) {
    return {
      source: 'GA4 (Google Analytics 4)',
      connected: false,
      status_label: auth.error ? 'Lỗi xác thực GA4' : 'Chưa kết nối',
      error: auth.error || undefined,
      missing_secrets: auth.error ? undefined : ['GA4_ACCESS_TOKEN hoặc GOOGLE_SERVICE_ACCOUNT_JSON / GOOGLE_REFRESH_TOKEN'],
      sessions: 0,
      active_users: 0,
      page_views: 0,
      conversions: 0,
      metrics: null,
    };
  }
  try {
    const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propId)}:runReport`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${auth.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        dateRanges: [{ startDate: start, endDate: end }],
        metrics: [{ name: 'sessions' }, { name: 'totalUsers' }, { name: 'screenPageViews' }, { name: 'conversions' }],
      }),
    });
    const data = (await res.json().catch(() => ({}))) as Row;
    if (!res.ok) {
      return {
        source: 'GA4 (Google Analytics 4)',
        connected: false,
        status_label: 'Lỗi kết nối GA4',
        error: String(data?.error?.message || `HTTP ${res.status}`),
        sessions: 0,
        active_users: 0,
        page_views: 0,
        conversions: 0,
        metrics: null,
      };
    }
    const vals = data?.rows?.[0]?.metricValues || [];
    const sessions = Number(vals[0]?.value || 0);
    const activeUsers = Number(vals[1]?.value || 0);
    const pageViews = Number(vals[2]?.value || 0);
    const conversions = Number(vals[3]?.value || 0);
    return {
      source: 'GA4 (Google Analytics 4)',
      connected: true,
      auth_mode: auth.authMode,
      status_label: 'Đã kết nối (dữ liệu thật)',
      sessions,
      active_users: activeUsers,
      users: activeUsers,
      page_views: pageViews,
      conversions,
      metrics: {
        sessions,
        users: activeUsers,
        active_users: activeUsers,
        page_views: pageViews,
        conversions,
      },
    };
  } catch (err) {
    return {
      source: 'GA4 (Google Analytics 4)',
      connected: false,
      status_label: 'Lỗi kết nối GA4',
      error: err instanceof Error ? err.message : String(err),
      sessions: 0,
      active_users: 0,
      page_views: 0,
      conversions: 0,
      metrics: null,
    };
  }
}

async function fetchGscMetrics(env: Env, start: string, end: string): Promise<Row> {
  const siteUrl = s(env.GSC_SITE_URL, 200);
  if (!siteUrl) {
    return {
      source: 'Google Search Console',
      connected: false,
      status_label: 'Chưa kết nối',
      missing_secrets: ['GSC_SITE_URL', 'GSC_ACCESS_TOKEN hoặc GOOGLE_SERVICE_ACCOUNT_JSON'],
      clicks: 0,
      impressions: 0,
      avg_position: 0,
      top_queries: [],
      metrics: null,
    };
  }
  const auth = await getGoogleAccessToken(env, 'https://www.googleapis.com/auth/webmasters.readonly', env.GSC_ACCESS_TOKEN);
  if (!auth.token) {
    return {
      source: 'Google Search Console',
      connected: false,
      status_label: auth.error ? 'Lỗi xác thực Search Console' : 'Chưa kết nối',
      error: auth.error || undefined,
      missing_secrets: auth.error ? undefined : ['GSC_ACCESS_TOKEN hoặc GOOGLE_SERVICE_ACCOUNT_JSON / GOOGLE_REFRESH_TOKEN'],
      clicks: 0,
      impressions: 0,
      avg_position: 0,
      top_queries: [],
      metrics: null,
    };
  }
  try {
    const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${auth.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        startDate: start,
        endDate: end,
        dimensions: ['query'],
        rowLimit: 10,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as Row;
    if (!res.ok) {
      return {
        source: 'Google Search Console',
        connected: false,
        status_label: 'Lỗi kết nối Search Console',
        error: String(data?.error?.message || `HTTP ${res.status}`),
        clicks: 0,
        impressions: 0,
        avg_position: 0,
        top_queries: [],
        metrics: null,
      };
    }
    const rows = Array.isArray(data.rows) ? data.rows : [];
    const clicks = rows.reduce((sum: number, r: Row) => sum + Number(r.clicks || 0), 0);
    const impressions = rows.reduce((sum: number, r: Row) => sum + Number(r.impressions || 0), 0);
    const weightedPos =
      impressions > 0
        ? rows.reduce((sum: number, r: Row) => sum + Number(r.position || 0) * Number(r.impressions || 0), 0) / impressions
        : rows.length
          ? rows.reduce((sum: number, r: Row) => sum + Number(r.position || 0), 0) / rows.length
          : 0;
    const avgPosition = rows.length ? Number(weightedPos.toFixed(1)) : 0;
    const topQueries = rows.map((r: Row) => ({
      query: r.keys?.[0] || '',
      clicks: Number(r.clicks || 0),
      impressions: Number(r.impressions || 0),
      position: Number((r.position || 0).toFixed(1)),
    }));
    return {
      source: 'Google Search Console',
      connected: true,
      auth_mode: auth.authMode,
      status_label: 'Đã kết nối (dữ liệu thật)',
      clicks,
      impressions,
      avg_position: avgPosition,
      top_queries: topQueries,
      metrics: {
        clicks_top10: clicks,
        impressions_top10: impressions,
        avg_position: avgPosition,
        top_queries: topQueries,
      },
    };
  } catch (err) {
    return {
      source: 'Google Search Console',
      connected: false,
      status_label: 'Lỗi kết nối Search Console',
      error: err instanceof Error ? err.message : String(err),
      clicks: 0,
      impressions: 0,
      avg_position: 0,
      top_queries: [],
      metrics: null,
    };
  }
}

async function fetchWindsorSnapshot(env: Env, start: string, end: string): Promise<Row> {
  const windsorKey = s(env.WINDSOR_API_KEY, 250);
  if (!windsorKey) {
    return {
      source: 'Windsor.ai (Read-only Analytics)',
      connected: false,
      read_only: true,
      status_label: 'Chưa kết nối',
      missing_secrets: ['WINDSOR_API_KEY'],
      note: 'Windsor.ai chỉ dùng để đọc số liệu phân tích bổ trợ, không dùng để đăng bài Fanpage.',
    };
  }
  try {
    const accountParam = env.WINDSOR_ACCOUNT_ID ? `&select_accounts=${encodeURIComponent(env.WINDSOR_ACCOUNT_ID)}` : '';
    const customExport = s(env.WINDSOR_EXPORT_URL, 500);
    const url = customExport
      ? `${customExport}${customExport.includes('?') ? '&' : '?'}api_key=${encodeURIComponent(windsorKey)}&date_from=${start}&date_to=${end}`
      : `https://connectors.windsor.ai/facebook_organic?api_key=${encodeURIComponent(windsorKey)}&date_from=${start}&date_to=${end}&fields=date,post_impressions,post_engagements,page_fans${accountParam}`;
    const res = await fetch(url);
    const data = (await res.json().catch(() => ({}))) as Row;
    if (!res.ok) {
      return {
        source: 'Windsor.ai (Read-only Analytics)',
        connected: false,
        read_only: true,
        status_label: 'Lỗi kết nối Windsor.ai',
        error: String(data?.error || data?.message || `HTTP ${res.status}`),
      };
    }
    const rows: Row[] = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
    const postImpressions = rows.reduce((a, r) => a + Number(r.post_impressions || 0), 0);
    const postEngagements = rows.reduce((a, r) => a + Number(r.post_engagements || 0), 0);
    const pageFans = rows.length ? Number(rows[rows.length - 1]?.page_fans || 0) : 0;
    return {
      source: 'Windsor.ai (Read-only Analytics)',
      connected: true,
      read_only: true,
      status_label: 'Đã kết nối Windsor.ai (chỉ đọc dữ liệu)',
      note: `Đã đồng bộ ${rows.length} ngày từ Windsor.ai (${postImpressions.toLocaleString('vi-VN')} lượt hiển thị, ${postEngagements.toLocaleString('vi-VN')} tương tác). Windsor chỉ đọc số liệu, việc đăng bài do Meta Graph API đảm nhiệm.`,
      days_returned: rows.length,
      post_impressions: postImpressions,
      post_engagements: postEngagements,
      page_fans: pageFans,
    };
  } catch (err) {
    return {
      source: 'Windsor.ai (Read-only Analytics)',
      connected: false,
      read_only: true,
      status_label: 'Lỗi kết nối Windsor.ai',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function fetchFacebookOrganicMetrics(env: Env, start: string, end: string, windsorRes: Row): Promise<Row> {
  const pageId = s(env.FB_PAGE_ID, 80);
  const pageToken = s(env.FB_PAGE_ACCESS_TOKEN, 500);

  if (pageId && pageToken) {
    try {
      const [insRes, pageRes] = await Promise.all([
        fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/insights?metric=page_impressions_unique,page_post_engagements&period=day&since=${start}&until=${end}&access_token=${encodeURIComponent(pageToken)}`
        ),
        fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}?fields=id,name,fan_count&access_token=${encodeURIComponent(pageToken)}`
        ),
      ]);
      const data = (await insRes.json().catch(() => ({}))) as Row;
      const pageInfo = (await pageRes.json().catch(() => ({}))) as Row;
      if (!insRes.ok || !Array.isArray(data.data)) {
        return {
          source: 'Facebook Page Insights (Organic)',
          connected: false,
          status_label: 'Lỗi lấy Insights Meta',
          error: String(data?.error?.message || `HTTP ${insRes.status}`),
          page_fans: Number(pageInfo?.fan_count || 0),
          post_impressions: 0,
          engaged_users: 0,
          metrics: null,
        };
      }
      const sumMetric = (name: string) => {
        const entry = (data.data as Row[]).find((d) => d.name === name);
        if (!entry || !Array.isArray(entry.values)) return 0;
        return entry.values.reduce((acc: number, v: Row) => acc + Number(v.value || 0), 0);
      };
      const reachOrganic = sumMetric('page_impressions_unique');
      const engagements = sumMetric('page_post_engagements');
      const pageFans = Number(pageInfo?.fan_count || windsorRes.page_fans || 0);
      return {
        source: 'Facebook Page Insights (Organic)',
        connected: true,
        status_label: 'Đã kết nối Meta Graph API (dữ liệu thật)',
        page_fans: pageFans,
        post_impressions: reachOrganic,
        reach_organic: reachOrganic,
        engaged_users: engagements,
        post_engagements: engagements,
        metrics: {
          page_fans: pageFans,
          reach_organic: reachOrganic,
          post_impressions: reachOrganic,
          post_engagements: engagements,
          engaged_users: engagements,
        },
      };
    } catch (err) {
      return {
        source: 'Facebook Page Insights (Organic)',
        connected: false,
        status_label: 'Lỗi kết nối Meta Insights',
        error: err instanceof Error ? err.message : String(err),
        page_fans: 0,
        post_impressions: 0,
        engaged_users: 0,
        metrics: null,
      };
    }
  }

  if (windsorRes.connected) {
    return {
      source: 'Windsor.ai Facebook Organic (Read-only)',
      connected: true,
      status_label: 'Đã kết nối Windsor.ai (dữ liệu thật)',
      page_fans: Number(windsorRes.page_fans || 0),
      post_impressions: Number(windsorRes.post_impressions || 0),
      reach_organic: Number(windsorRes.post_impressions || 0),
      engaged_users: Number(windsorRes.post_engagements || 0),
      post_engagements: Number(windsorRes.post_engagements || 0),
      metrics: {
        days_returned: windsorRes.days_returned || 0,
        post_impressions: Number(windsorRes.post_impressions || 0),
        post_engagements: Number(windsorRes.post_engagements || 0),
        latest_page_fans: Number(windsorRes.page_fans || 0),
      },
    };
  }

  return {
    source: 'Facebook Organic / Windsor.ai',
    connected: false,
    status_label: 'Chưa kết nối',
    missing_secrets: ['FB_PAGE_ID + FB_PAGE_ACCESS_TOKEN (hoặc WINDSOR_API_KEY)'],
    page_fans: 0,
    post_impressions: 0,
    engaged_users: 0,
    metrics: null,
  };
}

export async function buildMonthlyMarketingReport(
  env: Env,
  rawMonthKey: unknown,
  actorLabel: string,
  withAiOrOpts: boolean | { withAi?: boolean; forceAi?: boolean } = false
): Promise<Row> {
  const withAi = typeof withAiOrOpts === 'boolean' ? withAiOrOpts : !!withAiOrOpts.withAi;
  const forceAi = typeof withAiOrOpts === 'object' ? !!withAiOrOpts.forceAi : false;

  const monthKey = normalizeMonthKey(rawMonthKey);
  const { start, end } = monthDateRange(monthKey);
  const db = env.DB;
  const monthLike = `${monthKey}%`;

  const [
    existingRow,
    plansRows,
    itemsRows,
    newProdRow,
    pubPostRows,
    ordersAggRow,
    consultRow,
    topProdRows,
    lowProdRows,
    ga4,
    gsc,
    windsor,
  ] = await Promise.all([
    db.prepare('SELECT * FROM marketing_reports WHERE month_key=?').bind(monthKey).first<Row>(),
    db.prepare('SELECT id,title,week_key,status,approved_version FROM marketing_plans WHERE month_key=? OR start_date LIKE ? ORDER BY id').bind(monthKey, monthLike).all<Row>(),
    db
      .prepare(
        `SELECT mi.id,mi.plan_id,mi.item_type,mi.title,mi.status,mi.target_table,mi.target_id,mi.external_post_id,mi.error_message
         FROM marketing_items mi
         JOIN marketing_plans mp ON mp.id=mi.plan_id
         WHERE mp.month_key=? OR mp.start_date LIKE ? OR mi.published_at LIKE ?`
      )
      .bind(monthKey, monthLike, monthLike)
      .all<Row>(),
    db
      .prepare("SELECT COUNT(*) c FROM products WHERE COALESCE(deleted_at,'')='' AND created_at LIKE ?")
      .bind(monthLike)
      .first<{ c: number }>(),
    db
      .prepare(
        `SELECT p.id, p.title, p.slug, c.slug cat_slug, p.status
         FROM posts p
         LEFT JOIN post_categories c ON c.id=p.category_id
         WHERE COALESCE(p.deleted_at,'')='' AND (p.created_at LIKE ? OR p.published_at LIKE ?)`
      )
      .bind(monthLike, monthLike)
      .all<Row>(),
    db
      .prepare(
        `SELECT COUNT(*) total_orders,
                COALESCE(SUM(CASE WHEN status='done' THEN 1 ELSE 0 END),0) done_orders,
                COALESCE(SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END),0) cancelled_orders,
                COALESCE(SUM(CASE WHEN status='done' THEN total ELSE 0 END),0) revenue_done
         FROM orders
         WHERE created_at LIKE ?`
      )
      .bind(monthLike)
      .first<Row>(),
    db
      .prepare("SELECT COUNT(*) total_consults, COALESCE(SUM(CASE WHEN status='new' THEN 1 ELSE 0 END),0) new_consults FROM consultations WHERE created_at LIKE ?")
      .bind(monthLike)
      .first<Row>(),
    db
      .prepare(
        `SELECT oi.product_id, oi.name, SUM(oi.qty) qty, SUM(oi.unit_price*oi.qty) revenue
         FROM order_items oi
         JOIN orders o ON o.code=oi.order_code
         WHERE o.status!='cancelled' AND o.created_at LIKE ?
         GROUP BY oi.product_id, oi.name
         ORDER BY qty DESC, revenue DESC
         LIMIT 5`
      )
      .bind(monthLike)
      .all<Row>(),
    db
      .prepare(
        `SELECT p.id, p.code, p.name, p.slug,
                COALESCE((SELECT SUM(oi.qty) FROM order_items oi JOIN orders o ON o.code=oi.order_code WHERE oi.product_id=p.id AND o.status!='cancelled' AND o.created_at LIKE ?), 0) sold_qty
         FROM products p
         WHERE p.visible=1 AND COALESCE(p.deleted_at,'')=''
         ORDER BY sold_qty ASC, p.id DESC
         LIMIT 5`
      )
      .bind(monthLike)
      .all<Row>(),
    fetchGa4Metrics(env, start, end),
    fetchGscMetrics(env, start, end),
    fetchWindsorSnapshot(env, start, end),
  ]);

  const fb = await fetchFacebookOrganicMetrics(env, start, end, windsor);

  const itemStats: Record<string, Record<string, number>> = {
    product: { total: 0, published: 0, scheduled: 0, approved: 0, pending_review: 0, draft: 0, failed: 0 },
    post: { total: 0, published: 0, scheduled: 0, approved: 0, pending_review: 0, draft: 0, failed: 0 },
    care_guide: { total: 0, published: 0, scheduled: 0, approved: 0, pending_review: 0, draft: 0, failed: 0 },
    fanpage: { total: 0, published: 0, scheduled: 0, approved: 0, pending_review: 0, draft: 0, failed: 0 },
  };
  const failedItemsDetail: Row[] = [];
  for (const it of itemsRows.results) {
    const grp = itemStats[it.item_type] || itemStats.post;
    grp.total++;
    if (it.status in grp) grp[it.status]++;
    if (it.status === 'failed') {
      failedItemsDetail.push({
        id: it.id,
        item_type: it.item_type,
        title: it.title,
        error_message: s(it.error_message, 250),
      });
    }
  }

  const carePostsCount = pubPostRows.results.filter(
    (p) => p.status === 'published' && /kinh-nghiem|cach-chon/.test(String(p.cat_slug || ''))
  ).length;
  const pubPostsTotal = pubPostRows.results.filter((p) => p.status === 'published').length;

  const doneOrders = Number(ordersAggRow?.done_orders || 0);
  const totalOrders = Number(ordersAggRow?.total_orders || 0);
  const cancelledOrders = Number(ordersAggRow?.cancelled_orders || 0);
  const revenueDone = Number(ordersAggRow?.revenue_done || 0);
  const aov = doneOrders > 0 ? Math.round(revenueDone / doneOrders) : 0;
  const consultNew = Number(consultRow?.new_consults || 0);

  const totalMktItems =
    itemStats.product.total + itemStats.post.total + itemStats.care_guide.total + itemStats.fanpage.total;
  const pendingOrDraft =
    itemStats.product.pending_review +
    itemStats.product.draft +
    itemStats.post.pending_review +
    itemStats.post.draft +
    itemStats.care_guide.pending_review +
    itemStats.care_guide.draft +
    itemStats.fanpage.pending_review +
    itemStats.fanpage.draft;
  const failedTotal =
    itemStats.product.failed + itemStats.post.failed + itemStats.care_guide.failed + itemStats.fanpage.failed;

  const lowProductsNormalized = lowProdRows.results.map((r) => ({
    ...r,
    qty_sold: Number(r.sold_qty || 0),
    sold_qty: Number(r.sold_qty || 0),
  }));

  const productionBlock: Row = {
    plans_count: plansRows.results.length,
    plans: plansRows.results,
    total_items: totalMktItems,
    products_published: itemStats.product.published,
    posts_published: itemStats.post.published,
    care_guides_published: itemStats.care_guide.published,
    fanpage_published: itemStats.fanpage.published,
    fanpage_scheduled: itemStats.fanpage.scheduled,
    pending_or_draft: pendingOrDraft,
    failed: failedTotal,
    failed_items_detail: failedItemsDetail.slice(0, 20),
    marketing_items_breakdown: itemStats,
    storefront_products_created_in_month: Number(newProdRow?.c || 0),
    storefront_posts_published_in_month: pubPostsTotal,
    storefront_care_guides_published_in_month: carePostsCount,
    fanpage_posts_published: itemStats.fanpage.published,
    fanpage_posts_scheduled: itemStats.fanpage.scheduled,
    fanpage_posts_failed: itemStats.fanpage.failed,
  };

  const salesBlock: Row = {
    orders_total: totalOrders,
    total_orders: totalOrders,
    orders_done: doneOrders,
    done_orders: doneOrders,
    orders_cancelled: cancelledOrders,
    cancelled_orders: cancelledOrders,
    revenue_done: revenueDone,
    avg_order_value: aov,
    consultations_new: consultNew,
    consultations_total: Number(consultRow?.total_consults || 0),
    top_products: topProdRows.results,
    low_products: lowProductsNormalized,
    low_performing_products: lowProductsNormalized,
  };

  const reportPayload: Row = {
    month_key: monthKey,
    period: { start, end },
    generated_at: new Date().toISOString(),
    data_honesty_notice:
      'Mọi chỉ số trong báo cáo được tổng hợp trực tiếp từ dữ liệu thật trong D1 và các API đã cấu hình. Nguồn chưa cấu hình khóa bảo mật sẽ ghi rõ "Chưa kết nối", tuyệt đối không tự bịa số liệu.',
    production: productionBlock,
    sales: salesBlock,
    d1_production: productionBlock,
    d1_sales_non_pii: salesBlock,
    external_analytics: {
      ga4,
      search_console: gsc,
      facebook_organic: fb,
      windsor,
    },
  };

  let aiSummary = existingRow?.ai_summary ? String(existingRow.ai_summary) : '';
  let nextMonthPlan: Row = parseJsonObj(existingRow?.next_month_plan_json);
  if (nextMonthPlan.next_month_focus && !nextMonthPlan.focus) {
    nextMonthPlan.focus = nextMonthPlan.next_month_focus;
  }
  let aiGeneratedAt = existingRow?.ai_generated_at ? String(existingRow.ai_generated_at) : '';
  let aiStatus: Row = { requested: withAi, ok: !!aiSummary, cached_for_month: false };
  let aiWarning = '';

  const shouldCallAi = withAi && (forceAi || !aiSummary || !aiGeneratedAt);
  if (withAi && !shouldCallAi) {
    aiStatus = { requested: true, ok: true, cached_for_month: true, ai_generated_at: aiGeneratedAt };
  } else if (shouldCallAi) {
    const aiRes = await generateMonthlyReportWithGemini(env, reportPayload);
    if (aiRes.ok) {
      aiSummary = aiRes.ai_summary || '';
      nextMonthPlan = aiRes.next_month_plan || {};
      aiGeneratedAt = nowVN();
      aiStatus = { requested: true, ok: true, cached_for_month: false, ai_generated_at: aiGeneratedAt };
    } else {
      aiWarning = aiRes.error || 'Không gọi được Gemini AI';
      aiStatus = { requested: true, ok: false, error: aiWarning };
    }
  }

  await db
    .prepare(
      `INSERT INTO marketing_reports(month_key,payload_json,ai_summary,next_month_plan_json,ai_generated_at,generated_by,updated_at)
       VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP)
       ON CONFLICT(month_key) DO UPDATE SET
         payload_json=excluded.payload_json,
         ai_summary=CASE WHEN excluded.ai_summary!='' THEN excluded.ai_summary ELSE marketing_reports.ai_summary END,
         next_month_plan_json=CASE WHEN excluded.next_month_plan_json!='{}' THEN excluded.next_month_plan_json ELSE marketing_reports.next_month_plan_json END,
         ai_generated_at=CASE WHEN excluded.ai_generated_at!='' THEN excluded.ai_generated_at ELSE marketing_reports.ai_generated_at END,
         generated_by=excluded.generated_by,
         updated_at=CURRENT_TIMESTAMP`
    )
    .bind(
      monthKey,
      JSON.stringify(reportPayload),
      aiSummary,
      JSON.stringify(nextMonthPlan),
      aiGeneratedAt,
      s(actorLabel, 120)
    )
    .run();

  return {
    month_key: monthKey,
    payload: reportPayload,
    ai_summary: aiSummary,
    next_month_plan: nextMonthPlan,
    ai_generated_at: aiGeneratedAt,
    ai_status: aiStatus,
    ...(aiWarning ? { ai_warning: aiWarning } : {}),
  };
}
