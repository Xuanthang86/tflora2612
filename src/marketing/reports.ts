import type { Env, Row } from '../types';
import { generateMonthlyReportWithGemini } from './ai-provider';
import { normalizeMonthKey } from './helpers';
import { s } from '../utils';

function monthDateRange(monthKey: string): { start: string; end: string } {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const start = `${yStr}-${mStr}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const end = `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`;
  return { start, end };
}

async function fetchGa4Metrics(env: Env, start: string, end: string): Promise<Row> {
  const propId = s(env.GA4_PROPERTY_ID, 60);
  const token = s(env.GA4_ACCESS_TOKEN, 1200);
  if (!propId || !token) {
    return {
      source: 'GA4 (Google Analytics 4)',
      connected: false,
      status_label: 'Chưa kết nối',
      missing_secrets: ['GA4_PROPERTY_ID', 'GA4_ACCESS_TOKEN'],
      metrics: null,
    };
  }
  try {
    const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propId)}:runReport`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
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
        metrics: null,
      };
    }
    const vals = data?.rows?.[0]?.metricValues || [];
    return {
      source: 'GA4 (Google Analytics 4)',
      connected: true,
      status_label: 'Đã kết nối (dữ liệu thật)',
      metrics: {
        sessions: Number(vals[0]?.value || 0),
        users: Number(vals[1]?.value || 0),
        page_views: Number(vals[2]?.value || 0),
        conversions: Number(vals[3]?.value || 0),
      },
    };
  } catch (err) {
    return {
      source: 'GA4 (Google Analytics 4)',
      connected: false,
      status_label: 'Lỗi kết nối GA4',
      error: err instanceof Error ? err.message : String(err),
      metrics: null,
    };
  }
}

async function fetchGscMetrics(env: Env, start: string, end: string): Promise<Row> {
  const siteUrl = s(env.GSC_SITE_URL, 200);
  const token = s(env.GSC_ACCESS_TOKEN, 1200);
  if (!siteUrl || !token) {
    return {
      source: 'Google Search Console',
      connected: false,
      status_label: 'Chưa kết nối',
      missing_secrets: ['GSC_SITE_URL', 'GSC_ACCESS_TOKEN'],
      metrics: null,
    };
  }
  try {
    const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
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
        metrics: null,
      };
    }
    const rows = Array.isArray(data.rows) ? data.rows : [];
    const clicks = rows.reduce((sum: number, r: Row) => sum + Number(r.clicks || 0), 0);
    const impressions = rows.reduce((sum: number, r: Row) => sum + Number(r.impressions || 0), 0);
    return {
      source: 'Google Search Console',
      connected: true,
      status_label: 'Đã kết nối (dữ liệu thật)',
      metrics: {
        clicks_top10: clicks,
        impressions_top10: impressions,
        top_queries: rows.map((r: Row) => ({
          query: r.keys?.[0] || '',
          clicks: Number(r.clicks || 0),
          impressions: Number(r.impressions || 0),
          position: Number((r.position || 0).toFixed(1)),
        })),
      },
    };
  } catch (err) {
    return {
      source: 'Google Search Console',
      connected: false,
      status_label: 'Lỗi kết nối Search Console',
      error: err instanceof Error ? err.message : String(err),
      metrics: null,
    };
  }
}

async function fetchFacebookOrganicMetrics(env: Env, start: string, end: string): Promise<Row> {
  const pageId = s(env.FB_PAGE_ID, 80);
  const pageToken = s(env.FB_PAGE_ACCESS_TOKEN, 500);
  const windsorKey = s(env.WINDSOR_API_KEY, 250);

  if (pageId && pageToken) {
    try {
      const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/insights?metric=page_impressions_unique,page_post_engagements&period=day&since=${start}&until=${end}&access_token=${encodeURIComponent(pageToken)}`;
      const res = await fetch(url);
      const data = (await res.json().catch(() => ({}))) as Row;
      if (!res.ok || !Array.isArray(data.data)) {
        return {
          source: 'Facebook Page Insights (Organic)',
          connected: false,
          status_label: 'Lỗi lấy Insights Meta',
          error: String(data?.error?.message || `HTTP ${res.status}`),
          metrics: null,
        };
      }
      const sumMetric = (name: string) => {
        const entry = (data.data as Row[]).find((d) => d.name === name);
        if (!entry || !Array.isArray(entry.values)) return 0;
        return entry.values.reduce((acc: number, v: Row) => acc + Number(v.value || 0), 0);
      };
      return {
        source: 'Facebook Page Insights (Organic)',
        connected: true,
        status_label: 'Đã kết nối Meta Graph API (dữ liệu thật)',
        metrics: {
          reach_organic: sumMetric('page_impressions_unique'),
          post_engagements: sumMetric('page_post_engagements'),
        },
      };
    } catch (err) {
      return {
        source: 'Facebook Page Insights (Organic)',
        connected: false,
        status_label: 'Lỗi kết nối Meta Insights',
        error: err instanceof Error ? err.message : String(err),
        metrics: null,
      };
    }
  }

  if (windsorKey) {
    try {
      const accountParam = env.WINDSOR_ACCOUNT_ID ? `&select_accounts=${encodeURIComponent(env.WINDSOR_ACCOUNT_ID)}` : '';
      const url = `https://connectors.windsor.ai/facebook_organic?api_key=${encodeURIComponent(windsorKey)}&date_from=${start}&date_to=${end}&fields=date,post_impressions,post_engagements,page_fans${accountParam}`;
      const res = await fetch(url);
      const data = (await res.json().catch(() => ({}))) as Row;
      if (!res.ok) {
        return {
          source: 'Windsor.ai Facebook Organic',
          connected: false,
          status_label: 'Lỗi kết nối Windsor.ai',
          error: String(data?.error || data?.message || `HTTP ${res.status}`),
          metrics: null,
        };
      }
      const rows: Row[] = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
      return {
        source: 'Windsor.ai Facebook Organic',
        connected: true,
        status_label: 'Đã kết nối Windsor.ai (dữ liệu thật)',
        metrics: {
          days_returned: rows.length,
          post_impressions: rows.reduce((a, r) => a + Number(r.post_impressions || 0), 0),
          post_engagements: rows.reduce((a, r) => a + Number(r.post_engagements || 0), 0),
          latest_page_fans: rows.length ? Number(rows[rows.length - 1]?.page_fans || 0) : 0,
        },
      };
    } catch (err) {
      return {
        source: 'Windsor.ai Facebook Organic',
        connected: false,
        status_label: 'Lỗi kết nối Windsor.ai',
        error: err instanceof Error ? err.message : String(err),
        metrics: null,
      };
    }
  }

  return {
    source: 'Facebook Organic / Windsor.ai',
    connected: false,
    status_label: 'Chưa kết nối',
    missing_secrets: ['FB_PAGE_ID + FB_PAGE_ACCESS_TOKEN (hoặc WINDSOR_API_KEY)'],
    metrics: null,
  };
}

export async function buildMonthlyMarketingReport(
  env: Env,
  rawMonthKey: unknown,
  actorLabel: string,
  withAi = false
): Promise<Row> {
  const monthKey = normalizeMonthKey(rawMonthKey);
  const { start, end } = monthDateRange(monthKey);
  const db = env.DB;
  const monthLike = `${monthKey}%`;

  const [plansRows, itemsRows, newProdRow, pubPostRows, ordersAggRow, topProdRows, lowProdRows, ga4, gsc, fb] = await Promise.all([
    db.prepare('SELECT id,title,week_key,status,approved_version FROM marketing_plans WHERE month_key=? OR start_date LIKE ? ORDER BY id').bind(monthKey, monthLike).all<Row>(),
    db
      .prepare(
        `SELECT mi.id,mi.plan_id,mi.item_type,mi.status,mi.target_table,mi.target_id,mi.external_post_id,mi.error_message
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
    fetchFacebookOrganicMetrics(env, start, end),
  ]);

  const itemStats: Record<string, Record<string, number>> = {
    product: { total: 0, published: 0, scheduled: 0, approved: 0, pending_review: 0, draft: 0, failed: 0 },
    post: { total: 0, published: 0, scheduled: 0, approved: 0, pending_review: 0, draft: 0, failed: 0 },
    care_guide: { total: 0, published: 0, scheduled: 0, approved: 0, pending_review: 0, draft: 0, failed: 0 },
    fanpage: { total: 0, published: 0, scheduled: 0, approved: 0, pending_review: 0, draft: 0, failed: 0 },
  };
  for (const it of itemsRows.results) {
    const grp = itemStats[it.item_type] || itemStats.post;
    grp.total++;
    if (it.status in grp) grp[it.status]++;
  }

  const carePostsCount = pubPostRows.results.filter(
    (p) => p.status === 'published' && /kinh-nghiem|cach-chon/.test(String(p.cat_slug || ''))
  ).length;
  const pubPostsTotal = pubPostRows.results.filter((p) => p.status === 'published').length;

  const doneOrders = Number(ordersAggRow?.done_orders || 0);
  const revenueDone = Number(ordersAggRow?.revenue_done || 0);

  const reportPayload: Row = {
    month_key: monthKey,
    period: { start, end },
    generated_at: new Date().toISOString(),
    data_honesty_notice:
      'Mọi chỉ số trong báo cáo được tổng hợp trực tiếp từ dữ liệu thật trong D1 và các API đã cấu hình. Nguồn chưa cấu hình khóa bảo mật sẽ ghi rõ "Chưa kết nối", tuyệt đối không tự bịa số liệu.',
    d1_production: {
      plans_count: plansRows.results.length,
      plans: plansRows.results,
      marketing_items_breakdown: itemStats,
      storefront_products_created_in_month: Number(newProdRow?.c || 0),
      storefront_posts_published_in_month: pubPostsTotal,
      storefront_care_guides_published_in_month: carePostsCount,
      fanpage_posts_published: itemStats.fanpage.published,
      fanpage_posts_scheduled: itemStats.fanpage.scheduled,
      fanpage_posts_failed: itemStats.fanpage.failed,
    },
    d1_sales_non_pii: {
      total_orders: Number(ordersAggRow?.total_orders || 0),
      done_orders: doneOrders,
      cancelled_orders: Number(ordersAggRow?.cancelled_orders || 0),
      revenue_done: revenueDone,
      avg_order_value: doneOrders > 0 ? Math.round(revenueDone / doneOrders) : 0,
      top_products: topProdRows.results,
      low_performing_products: lowProdRows.results,
    },
    external_analytics: {
      ga4,
      search_console: gsc,
      facebook_organic: fb,
    },
  };

  let aiSummary = '';
  let nextMonthPlan: Row = {};
  let aiStatus: Row = { requested: withAi, ok: false };

  if (withAi) {
    const aiRes = await generateMonthlyReportWithGemini(env, reportPayload);
    if (aiRes.ok) {
      aiSummary = aiRes.ai_summary || '';
      nextMonthPlan = aiRes.next_month_plan || {};
      aiStatus = { requested: true, ok: true };
    } else {
      aiStatus = { requested: true, ok: false, error: aiRes.error };
    }
  }

  await db
    .prepare(
      `INSERT INTO marketing_reports(month_key,payload_json,ai_summary,next_month_plan_json,generated_by,updated_at)
       VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)
       ON CONFLICT(month_key) DO UPDATE SET
         payload_json=excluded.payload_json,
         ai_summary=CASE WHEN excluded.ai_summary!='' THEN excluded.ai_summary ELSE marketing_reports.ai_summary END,
         next_month_plan_json=CASE WHEN excluded.next_month_plan_json!='{}' THEN excluded.next_month_plan_json ELSE marketing_reports.next_month_plan_json END,
         generated_by=excluded.generated_by,
         updated_at=CURRENT_TIMESTAMP`
    )
    .bind(monthKey, JSON.stringify(reportPayload), aiSummary, JSON.stringify(nextMonthPlan), s(actorLabel, 120))
    .run();

  return {
    month_key: monthKey,
    payload: reportPayload,
    ai_summary: aiSummary,
    next_month_plan: nextMonthPlan,
    ai_status: aiStatus,
  };
}
