import type { Env, Row } from '../types';
import { generateMonthlyReportWithGemini } from './ai-provider';
import { fetchGa4Report, fetchGscReport } from './google';
import { normalizeMonthKey } from './helpers';
import { parseJsonObj } from './helpers';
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

async function fetchFacebookAndWindsorMetrics(
  env: Env,
  start: string,
  end: string
): Promise<{ facebook_organic: Row; windsor: Row }> {
  const pageId = s(env.FB_PAGE_ID, 80);
  const pageToken = s(env.FB_PAGE_ACCESS_TOKEN, 500);
  const windsorKey = s(env.WINDSOR_API_KEY, 250);

  let fb: Row = {
    source: 'Facebook Page Insights (Organic)',
    connected: false,
    status_code: 'NOT_CONFIGURED',
    status_label: 'Chưa kết nối',
    missing_secrets: ['FB_PAGE_ID', 'FB_PAGE_ACCESS_TOKEN'],
    page_fans: 0,
    post_impressions: 0,
    engaged_users: 0,
  };

  let windsor: Row = {
    source: 'Windsor.ai',
    connected: false,
    status_code: 'NOT_CONFIGURED',
    status_label: 'Chưa kết nối',
    note: '',
  };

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
      const insData = (await insRes.json().catch(() => ({}))) as Row;
      const pageData = (await pageRes.json().catch(() => ({}))) as Row;

      if (!insRes.ok || !Array.isArray(insData.data)) {
        fb = {
          source: 'Facebook Page Insights (Organic)',
          connected: false,
          status_code: insRes.status === 401 ? 'AUTH_ERROR' : 'API_ERROR',
          status_label: 'Lỗi lấy Insights Meta',
          error: String(insData?.error?.message || `HTTP ${insRes.status}`),
          page_fans: Number(pageData?.fan_count || 0),
          post_impressions: 0,
          engaged_users: 0,
        };
      } else {
        const sumMetric = (name: string) => {
          const entry = (insData.data as Row[]).find((d) => d.name === name);
          if (!entry || !Array.isArray(entry.values)) return 0;
          return entry.values.reduce((acc: number, v: Row) => acc + Number(v.value || 0), 0);
        };
        fb = {
          source: 'Facebook Page Insights (Organic)',
          connected: true,
          status_code: 'CONNECTED',
          status_label: 'Đã kết nối Meta Graph API (dữ liệu thật)',
          page_name: s(pageData?.name, 120),
          page_fans: Number(pageData?.fan_count || 0),
          post_impressions: sumMetric('page_impressions_unique'),
          engaged_users: sumMetric('page_post_engagements'),
        };
      }
    } catch (err) {
      fb = {
        source: 'Facebook Page Insights (Organic)',
        connected: false,
        status_code: 'NETWORK_ERROR',
        status_label: 'Lỗi kết nối Meta Insights',
        error: err instanceof Error ? err.message : String(err),
        page_fans: 0,
        post_impressions: 0,
        engaged_users: 0,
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
        windsor = {
          source: 'Windsor.ai',
          connected: false,
          status_code: 'API_ERROR',
          status_label: 'Lỗi kết nối Windsor.ai',
          error: String(data?.error || data?.message || `HTTP ${res.status}`),
        };
      } else {
        const rows: Row[] = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
        const wImpr = rows.reduce((a, r) => a + Number(r.post_impressions || 0), 0);
        const wEng = rows.reduce((a, r) => a + Number(r.post_engagements || 0), 0);
        const wFans = rows.length ? Number(rows[rows.length - 1]?.page_fans || 0) : 0;
        windsor = {
          source: 'Windsor.ai',
          connected: true,
          status_code: 'CONNECTED',
          status_label: 'Đã kết nối Windsor.ai (dữ liệu thật)',
          days_returned: rows.length,
          post_impressions: wImpr,
          engaged_users: wEng,
          page_fans: wFans,
          note: `Dữ liệu ${rows.length} ngày từ Windsor.ai (${wImpr.toLocaleString('vi-VN')} hiển thị, ${wEng.toLocaleString('vi-VN')} tương tác).`,
        };
        if (!fb.connected) {
          fb = {
            source: 'Windsor.ai Facebook Organic',
            connected: true,
            status_code: 'CONNECTED',
            status_label: 'Đã kết nối qua Windsor.ai (dữ liệu thật)',
            page_fans: wFans,
            post_impressions: wImpr,
            engaged_users: wEng,
          };
        }
      }
    } catch (err) {
      windsor = {
        source: 'Windsor.ai',
        connected: false,
        status_code: 'NETWORK_ERROR',
        status_label: 'Lỗi kết nối Windsor.ai',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return { facebook_organic: fb, windsor };
}

export function normalizeMonthlyReportPayload(rawPayload: Row): Row {
  if (!rawPayload || typeof rawPayload !== 'object') return {};
  if (rawPayload.schema_version === 2 && rawPayload.production && rawPayload.sales) {
    return rawPayload;
  }

  const d1Prod = rawPayload.production || rawPayload.d1_production || {};
  const breakdown = d1Prod.breakdown || d1Prod.marketing_items_breakdown || {};
  const d1Sales = rawPayload.sales || rawPayload.d1_sales_non_pii || {};
  const ext = rawPayload.external_analytics || {};
  const rawGa = ext.ga4 || {};
  const rawGsc = ext.search_console || {};
  const rawFb = ext.facebook_organic || {};

  const sumKey = (field: string) =>
    ['product', 'post', 'care_guide', 'fanpage'].reduce((acc, k) => acc + Number(breakdown[k]?.[field] || 0), 0);

  return {
    ...rawPayload,
    schema_version: 2,
    production: {
      plans_count: Number(d1Prod.plans_count || 0),
      plans: d1Prod.plans || [],
      total_items: Number(d1Prod.total_items ?? sumKey('total')),
      products_published: Number(d1Prod.products_published ?? breakdown.product?.published ?? 0),
      posts_published: Number(d1Prod.posts_published ?? breakdown.post?.published ?? 0),
      care_guides_published: Number(d1Prod.care_guides_published ?? breakdown.care_guide?.published ?? 0),
      fanpage_published: Number(d1Prod.fanpage_published ?? d1Prod.fanpage_posts_published ?? breakdown.fanpage?.published ?? 0),
      fanpage_scheduled: Number(d1Prod.fanpage_scheduled ?? d1Prod.fanpage_posts_scheduled ?? breakdown.fanpage?.scheduled ?? 0),
      pending_or_draft: Number(d1Prod.pending_or_draft ?? sumKey('draft') + sumKey('pending_review')),
      failed: Number(d1Prod.failed ?? sumKey('failed')),
      breakdown,
      storefront_products_created_in_month: Number(d1Prod.storefront_products_created_in_month || 0),
      storefront_posts_published_in_month: Number(d1Prod.storefront_posts_published_in_month || 0),
      storefront_care_guides_published_in_month: Number(d1Prod.storefront_care_guides_published_in_month || 0),
    },
    sales: {
      orders_total: Number(d1Sales.orders_total ?? d1Sales.total_orders ?? 0),
      orders_done: Number(d1Sales.orders_done ?? d1Sales.done_orders ?? 0),
      orders_cancelled: Number(d1Sales.orders_cancelled ?? d1Sales.cancelled_orders ?? 0),
      consultations_new: Number(d1Sales.consultations_new ?? 0),
      revenue_done: Number(d1Sales.revenue_done || 0),
      revenue_definition:
        d1Sales.revenue_definition || 'Tổng giá trị đơn hàng trạng thái done tạo trong tháng (VND), không gồm PII khách hàng.',
      avg_order_value: Number(d1Sales.avg_order_value || 0),
      top_products: Array.isArray(d1Sales.top_products) ? d1Sales.top_products : [],
      low_products: (d1Sales.low_products || d1Sales.low_performing_products || []).map((x: Row) => ({
        ...x,
        qty_sold: Number(x.qty_sold ?? x.sold_qty ?? 0),
      })),
    },
    external_analytics: {
      ga4: {
        ...rawGa,
        sessions: Number(rawGa.sessions ?? rawGa.metrics?.sessions ?? 0),
        active_users: Number(rawGa.active_users ?? rawGa.metrics?.active_users ?? rawGa.metrics?.users ?? 0),
        total_users: Number(rawGa.total_users ?? rawGa.metrics?.total_users ?? rawGa.metrics?.users ?? 0),
        page_views: Number(rawGa.page_views ?? rawGa.metrics?.page_views ?? 0),
        conversions: Number(rawGa.conversions ?? rawGa.metrics?.conversions ?? 0),
        traffic_sources: Array.isArray(rawGa.traffic_sources) ? rawGa.traffic_sources : [],
        top_pages: Array.isArray(rawGa.top_pages) ? rawGa.top_pages : [],
        low_pages: Array.isArray(rawGa.low_pages) ? rawGa.low_pages : [],
        weekly_breakdown: Array.isArray(rawGa.weekly_breakdown) ? rawGa.weekly_breakdown : [],
      },
      search_console: {
        ...rawGsc,
        clicks: Number(rawGsc.clicks ?? rawGsc.metrics?.clicks ?? rawGsc.metrics?.clicks_top10 ?? 0),
        impressions: Number(rawGsc.impressions ?? rawGsc.metrics?.impressions ?? rawGsc.metrics?.impressions_top10 ?? 0),
        ctr: Number(rawGsc.ctr ?? 0),
        avg_position: Number(rawGsc.avg_position ?? 0),
        top_queries: Array.isArray(rawGsc.top_queries) ? rawGsc.top_queries : Array.isArray(rawGsc.metrics?.top_queries) ? rawGsc.metrics.top_queries : [],
        top_pages: Array.isArray(rawGsc.top_pages) ? rawGsc.top_pages : [],
        low_ctr_opportunities: Array.isArray(rawGsc.low_ctr_opportunities) ? rawGsc.low_ctr_opportunities : [],
        seo_suggestions: Array.isArray(rawGsc.seo_suggestions) ? rawGsc.seo_suggestions : [],
      },
      facebook_organic: {
        ...rawFb,
        page_fans: Number(rawFb.page_fans ?? rawFb.metrics?.latest_page_fans ?? 0),
        post_impressions: Number(rawFb.post_impressions ?? rawFb.metrics?.post_impressions ?? rawFb.metrics?.reach_organic ?? 0),
        engaged_users: Number(rawFb.engaged_users ?? rawFb.metrics?.post_engagements ?? 0),
      },
      windsor: ext.windsor || { connected: false, status_label: 'Chưa kết nối', note: '' },
    },
  };
}

export function normalizeMonthlyReportRow(row: Row): Row {
  const payload = normalizeMonthlyReportPayload(parseJsonObj(row.payload_json));
  const rawNext = parseJsonObj(row.next_month_plan_json);
  const nextPlan = {
    ...rawNext,
    focus: rawNext.focus || rawNext.next_month_focus || '',
  };
  return {
    month_key: row.month_key,
    payload,
    ai_summary: row.ai_summary || '',
    next_month_plan: nextPlan,
    generated_by: row.generated_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function buildMonthlyMarketingReport(
  env: Env,
  rawMonthKey: unknown,
  actorLabel: string,
  withAi = false,
  forceAi = false,
  runtimeColo = ''
): Promise<Row> {
  const monthKey = normalizeMonthKey(rawMonthKey);
  const { start, end } = monthDateRange(monthKey);
  const db = env.DB;
  const monthLike = `${monthKey}%`;

  const [
    existingRep,
    plansRows,
    itemsRows,
    newProdRow,
    pubPostRows,
    ordersAggRow,
    consultAggRow,
    topProdRows,
    lowProdRows,
    ga4,
    gsc,
    fbAndWindsor,
  ] = await Promise.all([
    db.prepare('SELECT ai_summary, next_month_plan_json FROM marketing_reports WHERE month_key=?').bind(monthKey).first<Row>(),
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
      .prepare('SELECT COUNT(*) c FROM consultations WHERE created_at LIKE ?')
      .bind(monthLike)
      .first<{ c: number }>(),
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
                COALESCE((SELECT SUM(oi.qty) FROM order_items oi JOIN orders o ON o.code=oi.order_code WHERE oi.product_id=p.id AND o.status!='cancelled' AND o.created_at LIKE ?), 0) qty_sold
         FROM products p
         WHERE p.visible=1 AND COALESCE(p.deleted_at,'')=''
         ORDER BY qty_sold ASC, p.id DESC
         LIMIT 5`
      )
      .bind(monthLike)
      .all<Row>(),
    fetchGa4Report(env, start, end, true),
    fetchGscReport(env, start, end, true),
    fetchFacebookAndWindsorMetrics(env, start, end),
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

  const pendingOrDraft =
    itemStats.product.draft +
    itemStats.product.pending_review +
    itemStats.post.draft +
    itemStats.post.pending_review +
    itemStats.care_guide.draft +
    itemStats.care_guide.pending_review +
    itemStats.fanpage.draft +
    itemStats.fanpage.pending_review;
  const totalFailed = itemStats.product.failed + itemStats.post.failed + itemStats.care_guide.failed + itemStats.fanpage.failed;

  const reportPayload: Row = {
    schema_version: 2,
    month_key: monthKey,
    period: { start, end },
    generated_at: new Date().toISOString(),
    data_honesty_notice:
      'Mọi chỉ số trong báo cáo được tổng hợp trực tiếp từ dữ liệu thật trong D1 và các API đã cấu hình. Nguồn chưa cấu hình hoặc chưa có dữ liệu sẽ hiển thị trạng thái trung thực, tuyệt đối không tự bịa số liệu.',
    production: {
      plans_count: plansRows.results.length,
      plans: plansRows.results,
      total_items: itemsRows.results.length,
      products_published: itemStats.product.published,
      posts_published: itemStats.post.published,
      care_guides_published: itemStats.care_guide.published,
      fanpage_published: itemStats.fanpage.published,
      fanpage_scheduled: itemStats.fanpage.scheduled,
      pending_or_draft: pendingOrDraft,
      failed: totalFailed,
      breakdown: itemStats,
      storefront_products_created_in_month: Number(newProdRow?.c || 0),
      storefront_posts_published_in_month: pubPostsTotal,
      storefront_care_guides_published_in_month: carePostsCount,
    },
    sales: {
      orders_total: Number(ordersAggRow?.total_orders || 0),
      orders_done: doneOrders,
      orders_cancelled: Number(ordersAggRow?.cancelled_orders || 0),
      consultations_new: Number(consultAggRow?.c || 0),
      revenue_done: revenueDone,
      revenue_definition: 'Tổng giá trị đơn hàng trạng thái hoàn thành (done) tạo trong tháng (VNĐ), không gồm PII khách hàng.',
      avg_order_value: doneOrders > 0 ? Math.round(revenueDone / doneOrders) : 0,
      top_products: topProdRows.results,
      low_products: lowProdRows.results,
    },
    external_analytics: {
      ga4,
      search_console: gsc,
      facebook_organic: fbAndWindsor.facebook_organic,
      windsor: fbAndWindsor.windsor,
    },
  };

  let aiSummary = s(existingRep?.ai_summary, 4000);
  let nextMonthPlan: Row = parseJsonObj(existingRep?.next_month_plan_json);
  let aiStatus: Row = { requested: withAi, ok: !!aiSummary, cached: false };
  let aiWarning = '';

  if (withAi) {
    if (!forceAi && aiSummary) {
      aiStatus = {
        requested: true,
        ok: true,
        cached: true,
        note: 'Báo cáo tháng này đã có phân tích Gemini AI (tự động chỉ gọi 1 lần/tháng để tiết kiệm quota).',
      };
    } else {
      const aiRes = await generateMonthlyReportWithGemini(env, reportPayload, runtimeColo);
      if (aiRes.ok) {
        aiSummary = aiRes.ai_summary || '';
        nextMonthPlan = aiRes.next_month_plan || {};
        aiStatus = { requested: true, ok: true, cached: false, model: aiRes.model };
      } else {
        aiWarning = aiRes.error || 'Gemini AI không phản hồi';
        aiStatus = { requested: true, ok: false, model: aiRes.model, error: aiWarning };
      }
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
    ai_warning: aiWarning || undefined,
  };
}

function csvCell(v: unknown): string {
  const txt = String(v ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(txt)) return '"' + txt.replace(/"/g, '""') + '"';
  return txt;
}

function escHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatMonthlyReportForExport(
  reportRow: Row,
  format: 'json' | 'csv' | 'html'
): { file_name: string; mime_type: string; content: string } {
  const mk = String(reportRow.month_key || 'month');
  const p = normalizeMonthlyReportPayload(reportRow.payload || {});
  const prod = p.production || {};
  const sales = p.sales || {};
  const ga4 = p.external_analytics?.ga4 || {};
  const gsc = p.external_analytics?.search_console || {};
  const fb = p.external_analytics?.facebook_organic || {};
  const nextPlan = reportRow.next_month_plan || {};

  if (format === 'json') {
    return {
      file_name: `tflora-marketing-report-${mk}.json`,
      mime_type: 'application/json; charset=UTF-8',
      content: JSON.stringify(
        {
          month_key: mk,
          payload: p,
          ai_summary: reportRow.ai_summary || '',
          next_month_plan: nextPlan,
        },
        null,
        2
      ),
    };
  }

  if (format === 'csv') {
    const rows: string[][] = [
      ['Nhóm', 'Chỉ số', 'Giá trị', 'Ghi chú'],
      ['Sản xuất nội dung', 'Tổng mục kế hoạch', String(prod.total_items || 0), ''],
      ['Sản xuất nội dung', 'Sản phẩm đã xuất bản', String(prod.products_published || 0), ''],
      ['Sản xuất nội dung', 'Bài website đã xuất bản', String(prod.posts_published || 0), ''],
      ['Sản xuất nội dung', 'Bài kinh nghiệm đã xuất bản', String(prod.care_guides_published || 0), ''],
      ['Sản xuất nội dung', 'Bài Fanpage đã xuất bản', String(prod.fanpage_published || 0), ''],
      ['Sản xuất nội dung', 'Bài Fanpage đang lên lịch', String(prod.fanpage_scheduled || 0), ''],
      ['Bán hàng (non-PII)', 'Tổng đơn hàng', String(sales.orders_total || 0), ''],
      ['Bán hàng (non-PII)', 'Đơn hoàn thành (done)', String(sales.orders_done || 0), ''],
      ['Bán hàng (non-PII)', 'Doanh thu hoàn thành (VNĐ)', String(sales.revenue_done || 0), String(sales.revenue_definition || '')],
      ['Bán hàng (non-PII)', 'Yêu cầu tư vấn mới', String(sales.consultations_new || 0), ''],
      ['GA4', 'Trạng thái', String(ga4.status_label || 'Chưa kết nối'), ''],
      ['GA4', 'Sessions', String(ga4.sessions || 0), ''],
      ['GA4', 'Active Users', String(ga4.active_users || 0), ''],
      ['GA4', 'Page Views', String(ga4.page_views || 0), ''],
      ['GA4', 'Conversions', String(ga4.conversions || 0), ''],
      ['Search Console', 'Trạng thái', String(gsc.status_label || 'Chưa kết nối'), ''],
      ['Search Console', 'Clicks', String(gsc.clicks || 0), ''],
      ['Search Console', 'Impressions', String(gsc.impressions || 0), ''],
      ['Search Console', 'CTR (%)', String(gsc.ctr || 0), ''],
      ['Search Console', 'Vị trí trung bình', String(gsc.avg_position || 0), ''],
      ['Facebook Organic', 'Trạng thái', String(fb.status_label || 'Chưa kết nối'), ''],
      ['Facebook Organic', 'Page Fans', String(fb.page_fans || 0), ''],
      ['Facebook Organic', 'Impressions / Reach', String(fb.post_impressions || 0), ''],
      ['Facebook Organic', 'Engagements', String(fb.engaged_users || 0), ''],
      ['Gemini AI', 'Tóm tắt điều hành', String(reportRow.ai_summary || ''), ''],
      ['Gemini AI', 'Trọng tâm tháng tới', String(nextPlan.focus || ''), ''],
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
    return {
      file_name: `tflora-marketing-report-${mk}.csv`,
      mime_type: 'text/csv; charset=UTF-8',
      content: csv,
    };
  }

  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Báo cáo T Flora Marketing ${escHtml(mk)}</title>
<style>body{font-family:Arial,sans-serif;max-width:960px;margin:24px auto;padding:0 16px;color:#222a24}h1,h2{color:#254630}table{border-collapse:collapse;width:100%;margin:12px 0}th,td{border:1px solid #ddd;padding:8px;text-align:left}th{background:#f4efe8}</style></head>
<body><h1>Báo cáo Marketing T Flora — ${escHtml(mk)}</h1><p>Không chứa dữ liệu cá nhân (PII) khách hàng. Tạo lúc: ${escHtml(p.generated_at || '')}</p>
<h2>1. Sản xuất & Bán hàng (D1 thực tế)</h2>
<table><tr><th>Chỉ số</th><th>Giá trị</th></tr>
<tr><td>Tổng mục kế hoạch</td><td>${prod.total_items || 0} (${prod.products_published || 0} SP, ${prod.posts_published || 0} bài web, ${prod.care_guides_published || 0} kinh nghiệm, ${prod.fanpage_published || 0} Fanpage)</td></tr>
<tr><td>Đơn hàng hoàn thành / Tổng đơn</td><td>${sales.orders_done || 0} / ${sales.orders_total || 0}</td></tr>
<tr><td>Doanh thu hoàn thành</td><td>${Number(sales.revenue_done || 0).toLocaleString('vi-VN')} đ</td></tr>
<tr><td>Tư vấn mới</td><td>${sales.consultations_new || 0}</td></tr></table>
<h2>2. Kênh đo lường Google & Facebook Organic</h2>
<table><tr><th>Kênh</th><th>Trạng thái</th><th>Chỉ số chính</th></tr>
<tr><td>GA4</td><td>${escHtml(ga4.status_label || '')}</td><td>${ga4.sessions || 0} phiên · ${ga4.active_users || 0} active users · ${ga4.page_views || 0} lượt xem · ${ga4.conversions || 0} conversions</td></tr>
<tr><td>Search Console</td><td>${escHtml(gsc.status_label || '')}</td><td>${gsc.clicks || 0} clicks · ${gsc.impressions || 0} hiển thị · CTR ${gsc.ctr || 0}% · Hạng TB ${gsc.avg_position || 0}</td></tr>
<tr><td>Facebook Organic</td><td>${escHtml(fb.status_label || '')}</td><td>${fb.page_fans || 0} fans · ${fb.post_impressions || 0} tiếp cận · ${fb.engaged_users || 0} tương tác</td></tr></table>
${reportRow.ai_summary ? `<h2>3. Phân tích Gemini AI</h2><p>${escHtml(reportRow.ai_summary)}</p><p><b>Trọng tâm tháng tới:</b> ${escHtml(nextPlan.focus || '')}</p>` : ''}
</body></html>`;
  return {
    file_name: `tflora-marketing-report-${mk}.html`,
    mime_type: 'text/html; charset=UTF-8',
    content: html,
  };
}

export function formatWeeklyPlanForExport(
  plan: Row,
  items: Row[],
  format: 'json' | 'csv' | 'html'
): { file_name: string; mime_type: string; content: string } {
  const wk = String(plan.week_key || plan.month_key || `plan-${plan.id}`);
  if (format === 'json') {
    return {
      file_name: `tflora-marketing-plan-${wk}.json`,
      mime_type: 'application/json; charset=UTF-8',
      content: JSON.stringify({ plan, items }, null, 2),
    };
  }
  if (format === 'csv') {
    const rows: string[][] = [
      ['STT', 'Loại', 'Tiêu đề', 'Slug', 'Trạng thái', 'Giá đề xuất', 'Xác minh SP', 'Lịch đăng', 'Từ khóa chính', 'URL kết quả'],
      ...items.map((it) => [
        String(it.item_order || ''),
        String(it.item_type || ''),
        String(it.title || ''),
        String(it.slug || ''),
        String(it.status || ''),
        it.item_type === 'product' ? (it.price_mode === 'fixed' ? String(it.proposed_price || 0) : 'contact') : '',
        it.item_type === 'product' ? (it.specs_verified ? 'verified' : 'unverified') : 'n/a',
        String(it.scheduled_at || ''),
        String(it.primary_keyword || ''),
        String(it.external_url || ''),
      ]),
    ];
    return {
      file_name: `tflora-marketing-plan-${wk}.csv`,
      mime_type: 'text/csv; charset=UTF-8',
      content: '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n'),
    };
  }
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Kế hoạch Marketing ${escHtml(wk)}</title>
<style>body{font-family:Arial,sans-serif;max-width:1040px;margin:24px auto;padding:0 16px;color:#222a24}h1{color:#254630}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:7px;text-align:left;font-size:13px}th{background:#f4efe8}</style></head>
<body><h1>${escHtml(plan.title || wk)}</h1><p>Tuần: ${escHtml(wk)} · Trạng thái: ${escHtml(plan.status)} · Duyệt: v${plan.approved_version || 0}</p>
<table><tr><th>#</th><th>Loại</th><th>Tiêu đề</th><th>Trạng thái</th><th>Lịch</th><th>Từ khóa</th><th>URL</th></tr>
${items.map((it) => `<tr><td>${it.item_order}</td><td>${escHtml(it.item_type)}</td><td>${escHtml(it.title)}</td><td>${escHtml(it.status)}</td><td>${escHtml(it.scheduled_at || '')}</td><td>${escHtml(it.primary_keyword || '')}</td><td>${escHtml(it.external_url || '')}</td></tr>`).join('')}
</table></body></html>`;
  return {
    file_name: `tflora-marketing-plan-${wk}.html`,
    mime_type: 'text/html; charset=UTF-8',
    content: html,
  };
}
