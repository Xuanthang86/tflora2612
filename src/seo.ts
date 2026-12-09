import type { Env, Row } from './types';
import { extSocialUrl, getHomePayload, isAdminPreview, normImg, nowVN, sanitizePostContent } from './utils';

const E = (t: unknown) =>
  String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

const seoTitleWithBrand = (raw: unknown, brand: string) => {
  const t = String(raw ?? '').trim();
  if (!t) return brand;
  const low = t.toLowerCase();
  const bLow = brand.toLowerCase();
  if (low.includes(bLow)) return t;
  return `${t} – ${brand}`;
};

const seoMdHtml = (raw: unknown) => {
  const txt = String(raw ?? '').replace(/\\r\\n|\\n|\r\n/g, '\n').trim();
  if (!txt) return '';
  if (/<(?:h[1-6]|p|div|ul|ol|li|blockquote|b|strong|i|em|u|span|figure|img|a|br)\b/i.test(txt)) {
    return sanitizePostContent(txt);
  }
  const inl = (s: string) =>
    s
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)/g, '<a href="$2">$1</a>')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  return txt
    .split(/\n{2,}/)
    .map((block) => {
      const b = block.trim();
      if (!b) return '';
      if (b.startsWith('## ')) return `<h2>${inl(E(b.slice(3)))}</h2>`;
      if (b.startsWith('### ')) return `<h3>${inl(E(b.slice(4)))}</h3>`;
      if (/^- /.test(b)) return `<ul>${b.split('\n').map((x) => `<li>${inl(E(x.replace(/^- /, '')))}</li>`).join('')}</ul>`;
      return `<p>${inl(E(b)).replace(/\n/g, '<br>')}</p>`;
    })
    .join('');
};

const crumb = (a: [string, string][]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: a.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
});

const absUrl = (o: string, img?: string) => {
  const nImg = normImg(img || '');
  return !nImg ? '' : nImg.startsWith('/') ? o + nImg : nImg;
};

const toIso = (dt?: unknown): string | undefined => {
  const v = String(dt ?? '').trim();
  if (!v) return undefined;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(v)) return v.slice(0, 10) + 'T' + v.slice(11, 16) + ':00+07:00';
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  return v;
};

const POLICY_TITLES: Record<string, string> = {
  shipping: 'Chính sách giao hàng',
  return: 'Chính sách đổi trả và khiếu nại',
  privacy: 'Chính sách bảo mật',
  terms: 'Điều khoản sử dụng',
};

const DEFAULT_HOME_DESC =
  'T Flora chuyên hoa tươi nhập khẩu, hoa Tulip, Lan Hồ Điệp, hoa khai trương, hoa sinh nhật và giỏ quà trái cây cao cấp. Giao hoả tốc đúng hẹn, tặng thiệp.';
const DEFAULT_KEYWORDS =
  'T Flora, hoa tươi, giỏ quà trái cây, hoa sinh nhật, hoa khai trương, hoa tulip, lan hồ điệp, hoa cưới, hoa tốt nghiệp, đặt hoa giao nhanh';

export async function seoData(req: Request, env: Env, u: URL) {
  const db = env.DB;
  const cfVisitor = req.headers.get('cf-visitor') || '';
  const fwdProto = req.headers.get('x-forwarded-proto') || '';
  const isHttps = u.protocol === 'https:' || fwdProto.includes('https') || cfVisitor.includes('"https"');
  const o = isHttps ? `https://${u.host}` : u.origin;
  const P = u.pathname.split('/').filter(Boolean);
  const pv = await isAdminPreview(req, env, u);
  const now = nowVN();
  const defaultLogoMark = o + '/assets/aistudio/image_1ca35161.png';
  const defaultImg = o + '/assets/images/og-logo.jpg';

  if (!P.length && !pv) {
    const home = await getHomePayload(db, false);
    const st = home.settings;
    const brand = st.brand || 'T Flora';
    const desc = DEFAULT_HOME_DESC;
    const sameAs = [extSocialUrl(st.facebook, 'fb'), extSocialUrl(st.tiktok, 'tiktok')].filter(Boolean);
    const cats = (home.categories || []) as Row[];
    const ps = (home.prod_links || []) as Row[];
    const po = (home.posts || []) as Row[];
    return {
      brand,
      title: `${brand} – Hoa Tươi & Giỏ Quà Trái Cây Giao Hoả Tốc`,
      desc,
      keywords: DEFAULT_KEYWORDS,
      canonical: o + '/',
      type: 'website',
      image: defaultImg,
      ld: [
        {
          '@context': 'https://schema.org',
          '@type': 'Florist',
          name: brand,
          url: o,
          logo: defaultLogoMark,
          image: o + '/assets/images/banner_fresh_flowers_1796178283083.jpg',
          description: desc,
          priceRange: '$$',
          telephone: st.phone || undefined,
          email: st.email || undefined,
          address: st.address ? { '@type': 'PostalAddress', streetAddress: st.address, addressCountry: 'VN' } : undefined,
          openingHours: st.hours || undefined,
          ...(sameAs.length ? { sameAs } : {}),
        },
        {
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: brand,
          url: o,
          potentialAction: {
            '@type': 'SearchAction',
            target: `${o}/san-pham?q={search_term_string}`,
            'query-input': 'required name=search_term_string',
          },
        },
        ...(cats.length
          ? [
              {
                '@context': 'https://schema.org',
                '@type': 'ItemList',
                name: `Danh mục sản phẩm ${brand}`,
                itemListElement: cats.map((c, idx) => ({
                  '@type': 'ListItem',
                  position: idx + 1,
                  name: c.name,
                  url: `${o}/danh-muc/${c.slug}`,
                })),
              },
            ]
          : []),
      ] as unknown[],
      body: `<h1>${E(brand)} – Hoa tươi và giỏ quà trái cây, chọn kỹ từng sản phẩm</h1><p>${E(desc)}</p><ul>${cats
        .map((c) => `<li><a href="/danh-muc/${E(c.slug)}">${E(c.name)}</a> – ${E(c.description || '')}</li>`)
        .join('')}</ul><ul>${ps
        .map((x) => `<li><a href="/p/${E(x.slug)}">${E(x.name)}</a></li>`)
        .join('')}</ul><ul>${po
        .map((x) => `<li><a href="/bai-viet/${E(x.slug)}">${E(x.title)}</a></li>`)
        .join('')}</ul>`,
      status: 200,
      noindex: false,
      boot: {
        settings: home.settings,
        categories: home.categories,
        prod_hints: home.prod_hints,
        home,
      },
    } as Row;
  }

  const [stRes, catsRes, hintsRes] = await Promise.all([
    db.prepare('SELECT k,v FROM settings').all<Row>(),
    pv
      ? Promise.resolve({ results: [] as Row[] })
      : db
          .prepare('SELECT id,name,slug,parent_id,description,image,seo_title,seo_desc,seo_content,seo_keywords FROM categories WHERE visible=1 ORDER BY sort,id')
          .all<Row>(),
    pv
      ? Promise.resolve({ results: [] as Row[] })
      : db.prepare("SELECT name FROM products WHERE visible=1 AND COALESCE(TRIM(deleted_at),'')='' ORDER BY id DESC LIMIT 12").all<Row>(),
  ]);
  const st = Object.fromEntries(stRes.results.map((x) => [x.k, x.v]));
  const brand = st.brand || 'T Flora';

  const d: Row = {
    brand,
    title: `${brand} – Hoa Tươi & Giỏ Quà Trái Cây Giao Hoả Tốc`,
    desc: DEFAULT_HOME_DESC,
    keywords: DEFAULT_KEYWORDS,
    canonical: o + u.pathname,
    type: 'website',
    image: defaultImg,
    ld: [] as unknown[],
    body: '',
    status: 200,
    noindex: u.searchParams.get('preview') === '1',
    boot: pv
      ? null
      : {
          settings: st,
          categories: catsRes.results.map((c) => ({ ...c, image: normImg(c.image) })),
          prod_hints: hintsRes.results.map((x) => x.name).filter(Boolean),
        },
  };

  if (P[0] === 'p' && P[1]) {
    const r = await db
      .prepare(
        `SELECT p.*,c.name category_name,c.slug category_slug,c.id category_row_id FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.slug=? AND COALESCE(TRIM(p.deleted_at),'')='' ${pv ? '' : 'AND p.visible=1'}`
      )
      .bind(P[1])
      .first<Row>();
    if (!r) {
      d.status = 404;
      d.noindex = true;
      d.title = `Không tìm thấy sản phẩm – ${brand}`;
      return d;
    }
    const price = r.sale_price > 0 && r.sale_price < r.price ? r.sale_price : r.price;
    const gallery = (
      await db.prepare('SELECT url FROM product_images WHERE product_id=? ORDER BY sort,id').bind(r.id).all<Row>()
    ).results
      .map((x) => absUrl(o, x.url))
      .filter(Boolean);
    const imgUrl = absUrl(o, r.image) || gallery[0] || defaultImg;
    const allImages = Array.from(new Set([imgUrl, ...gallery].filter(Boolean)));
    d.title = seoTitleWithBrand(r.seo_title || r.name, brand);
    d.desc = r.seo_desc || r.short_desc || String(r.description || '').slice(0, 155) || d.desc;
    d.keywords = `${r.name}, ${r.code}, ${r.category_name || 'hoa tươi'}, ${brand}`;
    d.image = imgUrl;

    const crumbs: [string, string][] = [
      ['Trang chủ', o + '/'],
      ['Sản phẩm', o + '/san-pham'],
    ];
    if (r.category_name && r.category_row_id) {
      crumbs.push([
        r.category_name,
        r.category_slug ? `${o}/danh-muc/${r.category_slug}` : `${o}/san-pham?cat=${r.category_row_id}`,
      ]);
    }
    crumbs.push([r.name, d.canonical]);

    d.ld.push(
      {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: r.name,
        sku: r.code,
        url: d.canonical,
        category: r.category_name || undefined,
        image: allImages.length > 1 ? allImages : imgUrl || undefined,
        description: d.desc,
        brand: { '@type': 'Brand', name: brand },
        ...(r.price_mode === 'fixed'
          ? {
              offers: {
                '@type': 'Offer',
                priceCurrency: 'VND',
                price,
                url: d.canonical,
                itemCondition: 'https://schema.org/NewCondition',
                availability:
                  r.status === 'out_of_stock'
                    ? 'https://schema.org/OutOfStock'
                    : r.stock === 'preorder'
                      ? 'https://schema.org/PreOrder'
                      : 'https://schema.org/InStock',
              },
            }
          : {}),
      },
      crumb(crumbs)
    );
    d.body = `<h1>${E(r.name)}</h1><p>${E(d.desc)}</p><p>${r.price_mode === 'fixed' ? 'Giá: ' + price + ' VND' : 'Liên hệ để nhận báo giá'}</p>`;
    return d;
  }

  if (P[0] === 'bai-viet' && P[1]) {
    const r = await db
      .prepare(
        `SELECT p.*,c.name category_name,c.slug category_slug FROM posts p LEFT JOIN post_categories c ON c.id=p.category_id WHERE p.slug=? AND COALESCE(TRIM(p.deleted_at),'')='' ${
          pv ? '' : "AND p.status='published' AND (COALESCE(p.published_at,'')='' OR REPLACE(p.published_at,'T',' ')<=?)"
        }`
      )
      .bind(...(pv ? [P[1]] : [P[1], now]))
      .first<Row>();
    if (!r) {
      d.status = 404;
      d.noindex = true;
      d.title = `Không tìm thấy bài viết – ${brand}`;
      return d;
    }
    const imgUrl = absUrl(o, r.image) || defaultImg;
    d.title = `${r.seo_title || r.title} – ${brand}`;
    d.desc = r.seo_desc || r.excerpt || d.desc;
    d.image = imgUrl;
    d.type = 'article';

    const crumbs: [string, string][] = [
      ['Trang chủ', o + '/'],
      ['Bài viết', o + '/bai-viet'],
    ];
    if (r.category_name && r.category_slug) {
      crumbs.push([r.category_name, `${o}/bai-viet?cat=${r.category_slug}`]);
    }
    crumbs.push([r.title, d.canonical]);

    d.ld.push(
      {
        '@context': 'https://schema.org',
        '@type': 'Article',
        mainEntityOfPage: d.canonical,
        headline: r.title,
        description: d.desc,
        image: imgUrl || undefined,
        datePublished: toIso(r.published_at || r.created_at),
        dateModified: toIso(r.published_at || r.created_at),
        articleSection: r.category_name || undefined,
        keywords: r.tags || undefined,
        author: { '@type': 'Organization', name: brand },
        publisher: {
          '@type': 'Organization',
          name: brand,
          logo: { '@type': 'ImageObject', url: defaultLogoMark },
        },
      },
      crumb(crumbs)
    );
    d.body = `<h1>${E(r.title)}</h1><p>${E(r.excerpt || d.desc)}</p>${seoMdHtml(r.content)}`;
    return d;
  }

  if (!P.length) {
    const sameAs = [extSocialUrl(st.facebook, 'fb'), extSocialUrl(st.tiktok, 'tiktok')].filter(Boolean);
    d.ld.push(
      {
        '@context': 'https://schema.org',
        '@type': 'Florist',
        name: brand,
        url: o,
        logo: defaultLogoMark,
        image: o + '/assets/images/banner_fresh_flowers_1796178283083.jpg',
        telephone: st.phone || undefined,
        email: st.email || undefined,
        address: st.address ? { '@type': 'PostalAddress', streetAddress: st.address, addressCountry: 'VN' } : undefined,
        openingHours: st.hours || undefined,
        ...(sameAs.length ? { sameAs } : {}),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: brand,
        url: o,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${o}/san-pham?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      }
    );
    const ps = (
      await db.prepare("SELECT name,slug FROM products WHERE visible=1 AND COALESCE(TRIM(deleted_at),'')='' ORDER BY id DESC LIMIT 12").all<Row>()
    ).results;
    const po = (
      await db
        .prepare(
          `SELECT title,slug FROM posts WHERE status='published' AND COALESCE(TRIM(deleted_at),'')='' AND (COALESCE(published_at,'')='' OR REPLACE(published_at,'T',' ')<=?) ORDER BY id DESC LIMIT 6`
        )
        .bind(now)
        .all<Row>()
    ).results;
    d.body = `<h1>${E(brand)} – hoa tươi và giỏ quà trái cây</h1><ul>${ps
      .map((x) => `<li><a href="/p/${E(x.slug)}">${E(x.name)}</a></li>`)
      .join('')}</ul><ul>${po
      .map((x) => `<li><a href="/bai-viet/${E(x.slug)}">${E(x.title)}</a></li>`)
      .join('')}</ul>`;
    return d;
  }

  const buildCategorySeo = async (cat: Row) => {
    const catCanonical = `${o}/danh-muc/${cat.slug}`;
    d.canonical = catCanonical;
    d.title = seoTitleWithBrand(cat.seo_title || cat.name, brand);
    d.desc = cat.seo_desc || cat.description || `Khám phá bộ sưu tập ${cat.name} đẹp, chọn kỹ từng nhành tại ${brand}. Giao nhanh đúng hẹn, tặng kèm thiệp.`;
    d.keywords = cat.seo_keywords || `${cat.name}, ${brand}, đặt ${cat.name.toLowerCase()} giao nhanh`;
    if (cat.image && !String(cat.image).startsWith('data:')) d.image = absUrl(o, cat.image) || d.image;
    const ps = (
      await db
        .prepare("SELECT name,slug,image FROM products WHERE category_id=? AND visible=1 AND COALESCE(TRIM(deleted_at),'')='' ORDER BY is_new DESC, featured DESC, id DESC LIMIT 15")
        .bind(cat.id)
        .all<Row>()
    ).results;
    d.ld.push(
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: cat.name,
        description: d.desc,
        url: catCanonical,
        image: d.image || undefined,
      },
      {
        '@context': 'https://schema.org',
        '@type': 'Article',
        mainEntityOfPage: catCanonical,
        headline: d.title,
        description: d.desc,
        image: d.image || undefined,
        articleSection: cat.name,
        keywords: d.keywords || undefined,
        author: { '@type': 'Organization', name: brand },
        publisher: {
          '@type': 'Organization',
          name: brand,
          logo: { '@type': 'ImageObject', url: defaultLogoMark },
        },
      },
      ...(ps.length
        ? [
            {
              '@context': 'https://schema.org',
              '@type': 'ItemList',
              name: `Sản phẩm ${cat.name} tại ${brand}`,
              itemListElement: ps.map((x, idx) => ({
                '@type': 'ListItem',
                position: idx + 1,
                name: x.name,
                url: `${o}/p/${x.slug}`,
                ...(x.image && !String(x.image).startsWith('data:') ? { image: absUrl(o, x.image) } : {}),
              })),
            },
          ]
        : []),
      crumb([
        ['Trang chủ', o + '/'],
        ['Sản phẩm', o + '/san-pham'],
        [cat.name, catCanonical],
      ])
    );
    const articleHtml = seoMdHtml(cat.seo_content || cat.description);
    d.body = `<article><h1>${E(cat.name)}</h1>${d.image ? `<img src="${E(d.image)}" alt="${E(cat.name)}">` : ''}${articleHtml || `<p>${E(d.desc)}</p>`}</article><ul>${ps
      .map((x) => `<li><a href="/p/${E(x.slug)}">${E(x.name)}</a></li>`)
      .join('')}</ul>`;
    return d;
  };

  if (P[0] === 'danh-muc' && P[1]) {
    const cat = await db.prepare('SELECT * FROM categories WHERE slug=? AND visible=1').bind(P[1]).first<Row>();
    if (!cat) {
      d.status = 404;
      d.noindex = true;
      d.title = `Không tìm thấy danh mục – ${brand}`;
      return d;
    }
    return buildCategorySeo(cat);
  }

  if (P[0] === 'san-pham') {
    const catId = Number(u.searchParams.get('cat') || 0);
    if (catId > 0) {
      const cat = await db.prepare('SELECT * FROM categories WHERE id=? AND visible=1').bind(catId).first<Row>();
      if (cat) return buildCategorySeo(cat);
    }
    const qTerm = String(u.searchParams.get('q') || '').trim();
    if (qTerm) {
      d.noindex = true;
      d.title = `Tìm "${qTerm}" – Sản phẩm ${brand}`;
      d.desc = `Kết quả tìm kiếm cho "${qTerm}" tại ${brand} cùng hướng dẫn danh mục sản phẩm phù hợp.`;
    } else {
      d.title = `Tất Cả Sản Phẩm Hoa Tươi & Giỏ Quà – ${brand}`;
      d.desc = DEFAULT_HOME_DESC;
    }
    d.ld.push(
      { '@context': 'https://schema.org', '@type': 'CollectionPage', name: d.title, description: d.desc, url: d.canonical },
      crumb([
        ['Trang chủ', o + '/'],
        ['Sản phẩm', d.canonical],
      ])
    );
    const ps = (
      await db.prepare("SELECT name,slug FROM products WHERE visible=1 AND COALESCE(TRIM(deleted_at),'')='' ORDER BY id DESC LIMIT 15").all<Row>()
    ).results;
    d.body = `<h1>${E(d.title)}</h1><ul>${catsRes.results
      .map((c) => `<li><a href="/danh-muc/${E(c.slug)}">${E(c.name)}</a></li>`)
      .join('')}</ul><ul>${ps.map((x) => `<li><a href="/p/${E(x.slug)}">${E(x.name)}</a></li>`).join('')}</ul>`;
    return d;
  }

  if (P[0] === 'bai-viet') {
    const catSlug = String(u.searchParams.get('cat') || '').trim();
    if (catSlug) {
      const pc = await db.prepare('SELECT * FROM post_categories WHERE slug=? AND active=1').bind(catSlug).first<Row>();
      if (pc) {
        d.canonical = `${o}/bai-viet?cat=${pc.slug}`;
        d.title = `${pc.name} – ${brand}`;
        d.desc = `Tổng hợp bài viết chuyên mục ${pc.name} từ ${brand}.`;
        d.ld.push(
          { '@context': 'https://schema.org', '@type': 'CollectionPage', name: pc.name, description: d.desc, url: d.canonical },
          crumb([
            ['Trang chủ', o + '/'],
            ['Bài viết', o + '/bai-viet'],
            [pc.name, d.canonical],
          ])
        );
        const po = (
          await db
            .prepare(
              `SELECT title,slug FROM posts WHERE category_id=? AND status='published' AND COALESCE(deleted_at,'')='' AND (COALESCE(published_at,'')='' OR REPLACE(published_at,'T',' ')<=?) ORDER BY id DESC LIMIT 12`
            )
            .bind(pc.id, now)
            .all<Row>()
        ).results;
        d.body = `<h1>${E(pc.name)}</h1><ul>${po.map((x) => `<li><a href="/bai-viet/${E(x.slug)}">${E(x.title)}</a></li>`).join('')}</ul>`;
        return d;
      }
    }
    d.title = `Bài viết và kinh nghiệm chọn hoa – ${brand}`;
    d.ld.push(
      { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Bài viết và kinh nghiệm chọn hoa', description: d.desc, url: d.canonical },
      crumb([
        ['Trang chủ', o + '/'],
        ['Bài viết', d.canonical],
      ])
    );
    const po = (
      await db
        .prepare(
          `SELECT title,slug FROM posts WHERE status='published' AND COALESCE(deleted_at,'')='' AND (COALESCE(published_at,'')='' OR REPLACE(published_at,'T',' ')<=?) ORDER BY id DESC LIMIT 12`
        )
        .bind(now)
        .all<Row>()
    ).results;
    d.body = `<h1>Bài viết và kinh nghiệm chọn hoa</h1><ul>${po
      .map((x) => `<li><a href="/bai-viet/${E(x.slug)}">${E(x.title)}</a></li>`)
      .join('')}</ul>`;
    return d;
  }

  if (P[0] === 'chinh-sach') {
    const key = P[1] && POLICY_TITLES[P[1]] ? P[1] : 'shipping';
    const label = POLICY_TITLES[key];
    const rawPolicy = String(st[`policy_${key}`] || '').replace(/#{1,3}\s*/g, '').replace(/\s+/g, ' ').trim();
    d.canonical = `${o}/chinh-sach/${key}`;
    d.title = `${label} – ${brand}`;
    d.desc = (rawPolicy ? rawPolicy.slice(0, 155) : `${label} chính thức tại ${brand}.`);
    d.ld.push(
      crumb([
        ['Trang chủ', o + '/'],
        [label, d.canonical],
      ])
    );
    d.body = `<h1>${E(label)}</h1>${rawPolicy ? `<p>${E(rawPolicy.slice(0, 300))}</p>` : ''}`;
    return d;
  }

  const T: Record<string, string> = {
    'tu-van': 'Tư vấn mẫu hoa & giỏ quà',
    'gio-hang': 'Giỏ hàng',
    'tra-cuu': 'Đơn hàng của bạn',
  };
  const label = T[P[0]] || 'Trang';
  d.title = `${label} – ${brand}`;
  if (['gio-hang', 'tra-cuu', 'tu-van'].includes(P[0])) d.noindex = true;
  d.body = `<h1>${E(label)}</h1>`;
  return d;
}

export async function page(req: Request, env: Env, u: URL) {
  const [d, r] = await Promise.all([
    seoData(req, env, u),
    env.ASSETS.fetch(new Request(new URL('/', u).toString())),
  ]);
  const cfVisitor = req.headers.get('cf-visitor') || '';
  const fwdProto = req.headers.get('x-forwarded-proto') || '';
  const isHttps = u.protocol === 'https:' || fwdProto.includes('https') || cfVisitor.includes('"https"');
  const origin = isHttps ? `https://${u.host}` : u.origin;
  const defaultLogo = `${origin}/assets/images/og-logo.jpg`;
  const ld = d.ld.map((x: unknown) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`).join('');
  const rawImg = d.image && !String(d.image).startsWith('data:') ? String(d.image) : '';
  const safeImg = rawImg ? (rawImg.startsWith('/') ? origin + rawImg : rawImg) : defaultLogo;
  const isDefaultLogo = safeImg === defaultLogo;
  const robots = d.noindex ? 'noindex,nofollow' : 'index,follow';
  const metaHead = [
    `<link rel="canonical" href="${E(d.canonical)}">`,
    `<meta name="robots" content="${robots}">`,
    ...(d.keywords ? [`<meta name="keywords" content="${E(d.keywords)}">`] : []),
    `<meta property="og:site_name" content="${E(d.brand)}">`,
    `<meta property="og:locale" content="vi_VN">`,
    `<meta property="og:title" content="${E(d.title)}">`,
    `<meta property="og:description" content="${E(d.desc)}">`,
    `<meta property="og:type" content="${E(d.type)}">`,
    `<meta property="og:url" content="${E(d.canonical)}">`,
    `<meta property="og:image" content="${E(safeImg)}">`,
    `<meta property="og:image:url" content="${E(safeImg)}">`,
    ...(safeImg.startsWith('https://') ? [`<meta property="og:image:secure_url" content="${E(safeImg)}">`] : []),
    ...(isDefaultLogo
      ? [
          `<meta property="og:image:type" content="image/jpeg">`,
          `<meta property="og:image:width" content="1200">`,
          `<meta property="og:image:height" content="630">`,
        ]
      : []),
    `<meta property="og:image:alt" content="${E(d.title)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${E(d.title)}">`,
    `<meta name="twitter:description" content="${E(d.desc)}">`,
    `<meta name="twitter:image" content="${E(safeImg)}">`,
    `<meta name="twitter:image:alt" content="${E(d.title)}">`,
  ].join('');

  let html = await r.text();
  html = html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${E(d.title)}</title>`);
  if (/(<meta\s+name=["']description["']\s+content=)(["'])[\s\S]*?\2/i.test(html)) {
    html = html.replace(/(<meta\s+name=["']description["']\s+content=)(["'])[\s\S]*?\2/i, (_, p2, q2) => `${p2}${q2}${E(d.desc)}${q2}`);
  } else {
    html = html.replace(/<\/head>/i, () => `<meta name="description" content="${E(d.desc)}"></head>`);
  }
  html = html
    .replace(/<meta\s+(?:property|name)=["'](?:og:|twitter:)[^"']*["'][^>]*>\s*/gi, '')
    .replace(/<meta\s+name=["']robots["'][^>]*>\s*/gi, '')
    .replace(/<link\s+rel=["']canonical["'][^>]*>\s*/gi, '');
  const descTagRe = /<meta\s+name=["']description["']\s+content=(["'])[\s\S]*?\1[^>]*>/i;
  if (descTagRe.test(html)) {
    html = html.replace(descTagRe, (m2) => `${m2}${metaHead}`);
  } else {
    html = html.replace(/<\/head>/i, () => `${metaHead}</head>`);
  }
  if (ld) {
    html = html.replace(/<\/head>/i, () => `${ld}</head>`);
  }
  if (d.body) {
    html = html.replace(/(<main\b[^>]*\bid=["']app["'][^>]*>)/i, (_, m2) => `${m2}<div class="seo-ssr">${d.body}</div>`);
  }
  if (d.boot && d.status === 200) {
    const bootTag = `<script id="tf-boot" type="application/json">${JSON.stringify(d.boot).replace(/</g, '\\u003c')}</script>`;
    html = html.replace(/<\/body>/i, () => `${bootTag}</body>`);
  }
  const h = new Headers(r.headers);
  h.delete('content-length');
  h.delete('etag');
  h.delete('last-modified');
  h.delete('expires');
  h.delete('age');
  h.delete('cf-cache-status');
  h.set('content-type', 'text/html; charset=utf-8');
  h.set('cache-control', 'no-store, no-cache, must-revalidate, max-age=0');
  h.set('pragma', 'no-cache');
  h.set('cdn-cache-control', 'no-store');
  return new Response(html, { status: d.status, headers: h });
}

export async function sitemap(env: Env, u: URL) {
  const db = env.DB;
  const now = nowVN();
  const [ps, po, cats, postCats] = await Promise.all([
    db.prepare("SELECT name,slug,image,created_at FROM products WHERE visible=1 AND COALESCE(TRIM(deleted_at),'')=''").all<Row>(),
    db
      .prepare(
        `SELECT title,slug,image,COALESCE(NULLIF(published_at,''),created_at) d FROM posts WHERE status='published' AND COALESCE(deleted_at,'')='' AND (COALESCE(published_at,'')='' OR REPLACE(published_at,'T',' ')<=?)`
      )
      .bind(now)
      .all<Row>(),
    db.prepare('SELECT id,name,slug,image FROM categories WHERE visible=1 ORDER BY sort,id').all<Row>(),
    db.prepare('SELECT slug FROM post_categories WHERE active=1 ORDER BY sort,id').all<Row>(),
  ]);

  const imgTag = (imgPath: unknown, title: unknown) => {
    const raw = String(imgPath || '').trim();
    if (!raw || raw.startsWith('data:')) return '';
    const loc = raw.startsWith('/') ? u.origin + raw : raw;
    return `<image:image><image:loc>${E(loc)}</image:loc><image:title>${E(title || '')}</image:title></image:image>`;
  };

  const staticUrls = [
    '/',
    '/san-pham',
    '/bai-viet',
    '/chinh-sach/shipping',
    '/chinh-sach/return',
    '/chinh-sach/privacy',
    '/chinh-sach/terms',
    ...postCats.results.map((c) => '/bai-viet?cat=' + c.slug),
  ];

  const items = [
    ...staticUrls.map((x) => `<url><loc>${E(u.origin + x)}</loc></url>`),
    ...cats.results.map(
      (c) => `<url><loc>${E(`${u.origin}/danh-muc/${c.slug}`)}</loc>${imgTag(c.image, c.name)}</url>`
    ),
    ...ps.results.map(
      (x) =>
        `<url><loc>${E(`${u.origin}/p/${x.slug}`)}</loc>${x.created_at ? `<lastmod>${E(String(x.created_at).slice(0, 10))}</lastmod>` : ''}${imgTag(x.image, x.name)}</url>`
    ),
    ...po.results.map(
      (x) =>
        `<url><loc>${E(`${u.origin}/bai-viet/${x.slug}`)}</loc>${x.d ? `<lastmod>${E(String(x.d).slice(0, 10))}</lastmod>` : ''}${imgTag(x.image, x.title)}</url>`
    ),
  ];

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${items.join('')}</urlset>`,
    {
      headers: {
        'content-type': 'application/xml; charset=utf-8',
        'cache-control': 'no-cache, must-revalidate',
      },
    }
  );
}

export function robotsTxt(u: URL) {
  return new Response(`User-agent: *\nDisallow: /admin\nDisallow: /api/\nAllow: /\nSitemap: ${u.origin}/sitemap.xml\n`, {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
