import type { Env, Row } from './types';
import { extSocialUrl, getHomePayload, isAdminPreview, norm, normImg, nowVN, parseSpecs, sanitizePostContent } from './utils';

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

const clipDesc = (raw: unknown, max = 158) => {
  const clean = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  return (sp > 90 ? cut.slice(0, sp) : cut).trim() + '…';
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

const faqLd = (pairs: Array<[string, string]>) =>
  pairs.length
    ? {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: pairs.map(([q, a]) => ({
          '@type': 'Question',
          name: q,
          acceptedAnswer: { '@type': 'Answer', text: a },
        })),
      }
    : null;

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

const fmtVnd = (v: unknown) => `${Math.max(0, Math.round(Number(v || 0))).toLocaleString('vi-VN')}đ`;

const POLICY_TITLES: Record<string, string> = {
  shipping: 'Chính sách giao hàng',
  return: 'Chính sách đổi trả và khiếu nại',
  privacy: 'Chính sách bảo mật',
  terms: 'Điều khoản sử dụng',
};

const DEFAULT_HOME_TITLE = 'T Flora – Kệ Hoa Khai Trương, Hoa Sinh Nhật Đẹp Giao Nhanh';
const DEFAULT_HOME_DESC =
  'T Flora chuyên hoa sinh nhật đẹp, kệ hoa khai trương, hoa tulip, lan hồ điệp và giỏ quà trái cây cao cấp. Giao hỏa tốc đúng hẹn, chụp ảnh duyệt mẫu.';
const DEFAULT_KEYWORDS =
  'kệ hoa khai trương, hoa sinh nhật đẹp, T Flora, hoa tươi, giỏ quà trái cây, hoa khai trương hồng phát, bó hoa sinh nhật, hoa tulip, lan hồ điệp, hoa viếng chia buồn, hoa tốt nghiệp, đặt hoa giao hỏa tốc';

interface CatSeoProfile {
  match: string[];
  title: string;
  desc: string;
  keywords: string;
  faq: Array<[string, string]>;
}

const CATEGORY_SEO_PROFILES: CatSeoProfile[] = [
  {
    match: ['hoa-khai-truong', 'hoa khai truong', 'khai truong'],
    title: 'Kệ Hoa Khai Trương Đẹp, Lẵng Hoa Chúc Mừng Hồng Phát',
    desc: 'Đặt kệ hoa khai trương 2 tầng, lẵng hoa chúc mừng hồng phát sang trọng tại T Flora. Miễn phí băng rôn, chụp ảnh duyệt mẫu, giao hỏa tốc đúng giờ.',
    keywords: 'kệ hoa khai trương, hoa khai trương đẹp, lẵng hoa khai trương, kệ hoa chúc mừng hồng phát, đặt hoa khai trương giao nhanh, T Flora',
    faq: [
      ['Đặt kệ hoa khai trương giao nhanh trong bao lâu?', 'T Flora thiết kế và giao hỏa tốc kệ hoa khai trương đúng khung giờ khách chọn, tặng kèm băng rôn chúc mừng theo yêu cầu.'],
      ['Shop có chụp ảnh kệ hoa khai trương trước khi giao không?', 'Có. T Flora luôn chụp ảnh thành phẩm thực tế gửi khách duyệt chi tiết trước khi xuất giao.'],
    ],
  },
  {
    match: ['hoa-sinh-nhat', 'hoa sinh nhat', 'sinh nhat'],
    title: 'Hoa Sinh Nhật Đẹp, Bó Hoa & Giỏ Hoa Tặng Sinh Nhật Sang Trọng',
    desc: 'Đặt hoa sinh nhật đẹp tặng mẹ, người yêu, bạn bè, sếp tại T Flora. Đa dạng bó hoa tươi pastel, giỏ hoa hiện đại, tặng thiệp và giao hỏa tốc.',
    keywords: 'hoa sinh nhật đẹp, bó hoa sinh nhật, giỏ hoa sinh nhật sang trọng, đặt hoa sinh nhật giao nhanh, hoa sinh nhật tặng mẹ, hoa sinh nhật tặng người yêu, T Flora',
    faq: [
      ['Những mẫu hoa sinh nhật đẹp nào được chọn nhiều tại T Flora?', 'Bó hoa hồng pastel, hoa tulip nhập khẩu, hướng dương và giỏ hoa thiết kế theo tông màu yêu thích là lựa chọn nổi bật tại T Flora.'],
      ['Đặt hoa sinh nhật có kèm thiệp chúc mừng không?', 'Mỗi đơn hoa sinh nhật đẹp tại T Flora đều tặng kèm thiệp chúc mừng và gửi ảnh thành phẩm duyệt trước khi giao.'],
    ],
  },
  {
    match: ['hoa-vieng', 'hoa vieng', 'chia buon', 'tang le'],
    title: 'Kệ Hoa Viếng Đám Tang, Vòng Hoa Chia Buồn Trang Nghiêm',
    desc: 'Đặt kệ hoa viếng đám tang, vòng hoa chia buồn trang nghiêm, thành kính tại T Flora. Giao hoa viếng nhanh đúng giờ lễ, miễn phí băng rôn chia buồn.',
    keywords: 'kệ hoa viếng, vòng hoa đám tang, hoa chia buồn trang nghiêm, đặt hoa viếng giao nhanh, lẵng hoa tang lễ, T Flora',
    faq: [
      ['T Flora có hỗ trợ băng rôn cho kệ hoa viếng không?', 'Có. T Flora miễn phí thiết kế và in băng rôn chia buồn trang nghiêm theo đúng nội dung khách yêu cầu.'],
    ],
  },
  {
    match: ['gio-qua-trai-cay', 'gio qua trai cay', 'trai cay'],
    title: 'Giỏ Quà Trái Cây Nhập Khẩu Cao Cấp Biếu Tặng Sang Trọng',
    desc: 'Giỏ quà trái cây nhập khẩu tươi ngon kết hợp hoa tươi tinh tế tại T Flora. Phù hợp biếu tặng, thăm hỏi sức khỏe, tân gia, giao hỏa tốc.',
    keywords: 'giỏ quà trái cây, giỏ trái cây nhập khẩu, giỏ hoa quả biếu tặng, giỏ trái cây thăm hỏi, T Flora',
    faq: [
      ['Giỏ quà trái cây T Flora gồm những loại quả nào?', 'T Flora tuyển chọn trái cây nhập khẩu tươi ngon như nho mẫu đơn, táo Envy, kiwi, cam vàng, kết hợp hoa tươi và thiệp chúc mừng.'],
    ],
  },
  {
    match: ['hoa-tulip', 'hoa tulip', 'tulip'],
    title: 'Hoa Tulip Nhập Khẩu Đẹp – Bó Hoa Tulip Tươi Sang Trọng',
    desc: 'Bó hoa Tulip nhập khẩu tươi lâu, màu sắc thanh lịch tại T Flora. Quà tặng tinh tế cho sinh nhật, kỷ niệm, giao hỏa tốc kèm thiệp.',
    keywords: 'hoa tulip đẹp, bó hoa tulip, đặt hoa tulip nhập khẩu, hoa tulip sinh nhật, T Flora',
    faq: [],
  },
  {
    match: ['hoa-lan', 'hoa lan', 'lan ho diep'],
    title: 'Chậu Lan Hồ Điệp Cao Cấp – Hoa Lan Chúc Mừng Sang Trọng',
    desc: 'Chậu lan hồ điệp ghép tinh xảo, bông to bền màu tại T Flora. Sang trọng cho dịp khai trương, tân gia, chúc Tết và biếu tặng đối tác.',
    keywords: 'chậu lan hồ điệp, hoa lan hồ điệp đẹp, lan hồ điệp khai trương, lan hồ điệp biếu tặng, T Flora',
    faq: [],
  },
  {
    match: ['hoa-tot-nghiep', 'hoa tot nghiep', 'tot nghiep'],
    title: 'Hoa Tốt Nghiệp Đẹp – Bó Hoa Hướng Dương Tặng Lễ Tốt Nghiệp',
    desc: 'Đặt hoa tốt nghiệp đẹp, bó hoa hướng dương tươi rực rỡ tại T Flora. Tặng thiệp chúc mừng tốt nghiệp, chụp ảnh trước khi giao hỏa tốc.',
    keywords: 'hoa tốt nghiệp, bó hoa hướng dương tốt nghiệp, hoa tặng lễ tốt nghiệp đẹp, đặt hoa tốt nghiệp, T Flora',
    faq: [],
  },
  {
    match: ['hoa-cuoi-tinh-yeu', 'hoa cuoi', 'tinh yeu'],
    title: 'Hoa Cưới Cầm Tay Cô Dâu & Bó Hoa Tình Yêu Lãng Mạn',
    desc: 'Hoa cưới cầm tay cô dâu, bó hoa hồng tình yêu kỷ niệm thiết kế tinh tế tại T Flora. Hoa tươi nhập mới mỗi ngày, giao đúng giờ hẹn.',
    keywords: 'hoa cưới đẹp, hoa cầm tay cô dâu, bó hoa tình yêu, hoa hồng tặng người yêu, T Flora',
    faq: [],
  },
  {
    match: ['thiet-ke-theo-yeu-cau', 'theo-yeu-cau', 'theo yeu cau'],
    title: 'Thiết Kế Hoa Tươi & Giỏ Quà Theo Yêu Cầu Riêng',
    desc: 'Tư vấn thiết kế hoa tươi, kệ hoa khai trương, hoa sinh nhật đẹp và giỏ quà theo ngân sách riêng tại T Flora. Chụp ảnh duyệt mẫu trước giao.',
    keywords: 'thiết kế hoa theo yêu cầu, đặt hoa theo ngân sách, hoa tươi thiết kế riêng, T Flora',
    faq: [],
  },
];

const getCatProfile = (cat?: Row | null): CatSeoProfile | null => {
  if (!cat) return null;
  const slugN = norm(String(cat.slug || ''));
  const nameN = norm(String(cat.name || ''));
  for (const prof of CATEGORY_SEO_PROFILES) {
    if (prof.match.some((m) => slugN === m || nameN === m || slugN.includes(m) || nameN.includes(m))) {
      return prof;
    }
  }
  return null;
};

const HOME_FAQS: Array<[string, string]> = [
  [
    'Đặt kệ hoa khai trương và hoa sinh nhật đẹp tại T Flora giao nhanh bao lâu?',
    'T Flora nhận thiết kế và giao hỏa tốc trong ngày theo đúng khung giờ Sáng, Trưa, Chiều, Tối bạn chọn, miễn phí giao nội thành cho đơn từ 900.000đ.',
  ],
  [
    'T Flora có chụp ảnh thành phẩm gửi duyệt trước khi giao không?',
    'Có. Mọi đơn kệ hoa khai trương, bó hoa sinh nhật đẹp hay giỏ quà trái cây đều được T Flora chụp ảnh thực tế gửi khách duyệt trước khi giao.',
  ],
  [
    'Đặt hoa tại T Flora có được tặng kèm thiệp hoặc băng rôn không?',
    'Tất cả đơn hàng tại T Flora đều được hỗ trợ thiệp chúc mừng hoặc băng rôn khai trương / chia buồn miễn phí theo lời nhắn của bạn.',
  ],
];

const PROD_ORIGIN = 'https://tflora.xuanthang.io.vn';

const canonicalOrigin = (req: Request, u: URL) => {
  if (u.hostname.endsWith('.workers.dev') || /^(?:www\.)?tflora\.xuanthang\.io\.vn$/i.test(u.hostname)) {
    return PROD_ORIGIN;
  }
  const cfVisitor = req.headers.get('cf-visitor') || '';
  const fwdProto = req.headers.get('x-forwarded-proto') || '';
  const isHttps = u.protocol === 'https:' || fwdProto.includes('https') || cfVisitor.includes('"https"');
  return isHttps ? `https://${u.host}` : u.origin;
};

const seoOrigin = (u: URL) => {
  if (u.hostname.endsWith('.workers.dev') || /^(?:www\.)?tflora\.xuanthang\.io\.vn$/i.test(u.hostname)) {
    return PROD_ORIGIN;
  }
  return u.protocol === 'https:' || !/^(localhost|127\.0\.0\.1)$/i.test(u.hostname) ? `https://${u.host}` : u.origin;
};

export const INDEXNOW_DEFAULT_KEY = '7f3c9a2e4b8d1056a4c2f9e18b3d604a';

export const getIndexNowKey = (env: Env) => String(env.INDEXNOW_KEY || '').trim() || INDEXNOW_DEFAULT_KEY;

export async function seoData(req: Request, env: Env, u: URL) {
  const db = env.DB;
  const o = canonicalOrigin(req, u);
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
    const best = ((home.best || []) as Row[]).slice(0, 10);
    const po = (home.posts || []) as Row[];
    const featuredForLd = (best.length ? best : ps).slice(0, 12);
    const homeTitle = brand === 'T Flora' ? DEFAULT_HOME_TITLE : `${brand} – Kệ Hoa Khai Trương, Hoa Sinh Nhật Đẹp`;
    return {
      brand,
      title: homeTitle,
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
          areaServed: { '@type': 'Country', name: 'Việt Nam' },
          telephone: st.phone || undefined,
          email: st.email || undefined,
          ...(st.phone
            ? {
                contactPoint: {
                  '@type': 'ContactPoint',
                  telephone: st.phone,
                  contactType: 'customer service',
                  availableLanguage: 'Vietnamese',
                },
              }
            : {}),
          address: st.address ? { '@type': 'PostalAddress', streetAddress: st.address, addressCountry: 'VN' } : undefined,
          openingHours: st.hours || undefined,
          ...(sameAs.length ? { sameAs } : {}),
          ...(cats.length
            ? {
                hasOfferCatalog: {
                  '@type': 'OfferCatalog',
                  name: `Danh mục hoa tươi & giỏ quà ${brand}`,
                  itemListElement: cats.map((c) => ({
                    '@type': 'OfferCatalog',
                    name: c.name,
                    url: `${o}/danh-muc/${c.slug}`,
                  })),
                },
              }
            : {}),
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
                  ...(c.image && !String(c.image).startsWith('data:') ? { image: absUrl(o, c.image) } : {}),
                })),
              },
            ]
          : []),
        ...(featuredForLd.length
          ? [
              {
                '@context': 'https://schema.org',
                '@type': 'ItemList',
                name: `Mẫu kệ hoa khai trương & hoa sinh nhật đẹp nổi bật tại ${brand}`,
                itemListElement: featuredForLd.map((x, idx) => ({
                  '@type': 'ListItem',
                  position: idx + 1,
                  name: x.name,
                  url: `${o}/p/${x.slug}`,
                  ...(x.image && !String(x.image).startsWith('data:') ? { image: absUrl(o, x.image) } : {}),
                })),
              },
            ]
          : []),
        faqLd(HOME_FAQS),
      ].filter(Boolean) as unknown[],
      body: `<h1>${E(brand)} – Kệ hoa khai trương, hoa sinh nhật đẹp &amp; giỏ quà trái cây giao hỏa tốc</h1><p>${E(desc)}</p><h2>Danh mục hoa tươi &amp; giỏ quà nổi bật</h2><ul>${cats
        .map((c) => `<li><a href="/danh-muc/${E(c.slug)}">${E(c.name)}</a>${c.description ? ' – ' + E(c.description) : ''}</li>`)
        .join('')}</ul><h2>Sản phẩm nổi bật: kệ hoa khai trương, hoa sinh nhật đẹp, giỏ quà trái cây</h2><ul>${featuredForLd
        .map((x) => {
          const pr = x.price_mode === 'fixed' ? (x.sale_price > 0 && x.sale_price < x.price ? fmtVnd(x.sale_price) : fmtVnd(x.price)) : 'Liên hệ báo giá';
          return `<li><a href="/p/${E(x.slug)}">${E(x.name)}</a> – ${E(pr)}</li>`;
        })
        .join('')}</ul><h2>Câu hỏi thường gặp</h2><dl>${HOME_FAQS.map(([q, a]) => `<dt>${E(q)}</dt><dd>${E(a)}</dd>`).join('')}</dl><h2>Cẩm nang chọn hoa tươi</h2><ul>${po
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
    title: brand === 'T Flora' ? DEFAULT_HOME_TITLE : `${brand} – Kệ Hoa Khai Trương, Hoa Sinh Nhật Đẹp`,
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
    const sp = parseSpecs(r.specs);
    const catProf = getCatProfile({ name: r.category_name, slug: r.category_slug });
    const rawTitle = r.seo_title || (r.category_name ? `${r.name} – ${r.category_name} Đẹp` : r.name);
    d.title = seoTitleWithBrand(rawTitle, brand);
    const autoProdDesc = [
      r.short_desc || String(r.description || '').slice(0, 110),
      r.category_name ? `Thuộc dòng ${r.category_name}` : '',
      sp.flower_type ? `hoa ${sp.flower_type}` : '',
      sp.occasion ? `phù hợp ${sp.occasion}` : '',
      `Chụp ảnh duyệt mẫu, giao hỏa tốc tại ${brand}.`,
    ]
      .filter(Boolean)
      .join('. ');
    d.desc = clipDesc(r.seo_desc || autoProdDesc || d.desc, 158);
    d.keywords = [r.name, r.code, r.category_name || 'hoa tươi', sp.flower_type, sp.occasion, sp.color, catProf?.keywords, brand]
      .filter(Boolean)
      .join(', ');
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

    const priceValidUntil = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
    d.ld.push(
      {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: r.name,
        sku: r.code,
        mpn: r.code || undefined,
        url: d.canonical,
        category: r.category_name || undefined,
        image: allImages.length > 1 ? allImages : imgUrl || undefined,
        description: d.desc,
        brand: { '@type': 'Brand', name: brand },
        ...(r.price_mode === 'fixed' && Number(price) > 0
          ? {
              offers: {
                '@type': 'Offer',
                priceCurrency: 'VND',
                price,
                priceValidUntil,
                url: d.canonical,
                itemCondition: 'https://schema.org/NewCondition',
                seller: { '@type': 'Organization', name: brand, url: o },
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
    const specItems = [
      sp.flower_type ? `<li>Loại hoa chính: ${E(sp.flower_type)}</li>` : '',
      sp.color ? `<li>Màu chủ đạo: ${E(sp.color)}</li>` : '',
      sp.size ? `<li>Kích thước: ${E(sp.size)}</li>` : '',
      sp.occasion ? `<li>Dịp tặng phù hợp: ${E(sp.occasion)}</li>` : '',
      sp.fruit_types ? `<li>Loại trái cây: ${E(sp.fruit_types)}</li>` : '',
    ]
      .filter(Boolean)
      .join('');
    d.body = `<article><h1>${E(r.name)}</h1>${imgUrl ? `<img src="${E(imgUrl)}" alt="${E(r.name)}${r.category_name ? ' – ' + E(r.category_name) : ''}">` : ''}<p>${E(d.desc)}</p><p>${r.price_mode === 'fixed' ? 'Giá: ' + E(fmtVnd(price)) : 'Liên hệ để nhận báo giá'}</p>${r.description ? `<p>${E(String(r.description).slice(0, 600))}</p>` : ''}${specItems ? `<ul>${specItems}</ul>` : ''}${r.category_name ? `<p>Xem thêm mẫu <a href="${E(r.category_slug ? '/danh-muc/' + r.category_slug : '/san-pham?cat=' + r.category_row_id)}">${E(r.category_name)}</a> tại ${E(brand)}.</p>` : ''}</article>`;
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
    d.title = seoTitleWithBrand(r.seo_title || r.title, brand);
    d.desc = clipDesc(r.seo_desc || r.excerpt || d.desc, 158);
    d.keywords = [r.title, r.tags, r.category_name, 'kinh nghiệm chọn hoa', brand].filter(Boolean).join(', ');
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
        keywords: r.tags || d.keywords || undefined,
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
        description: d.desc,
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
      faqLd(HOME_FAQS)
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
    d.body = `<h1>${E(brand)} – Kệ hoa khai trương, hoa sinh nhật đẹp &amp; giỏ quà trái cây</h1><ul>${ps
      .map((x) => `<li><a href="/p/${E(x.slug)}">${E(x.name)}</a></li>`)
      .join('')}</ul><ul>${po
      .map((x) => `<li><a href="/bai-viet/${E(x.slug)}">${E(x.title)}</a></li>`)
      .join('')}</ul>`;
    return d;
  }

  const buildCategorySeo = async (cat: Row) => {
    const catCanonical = `${o}/danh-muc/${cat.slug}`;
    const prof = getCatProfile(cat);
    const customSeoTitle = String(cat.seo_title || '').trim();
    const useCuratedTitle =
      prof && (!customSeoTitle || norm(customSeoTitle) === norm(String(cat.name || '')));
    d.canonical = catCanonical;
    d.title = seoTitleWithBrand(useCuratedTitle ? prof.title : customSeoTitle || cat.name, brand);
    d.desc = clipDesc(
      cat.seo_desc ||
        cat.description ||
        prof?.desc ||
        `Khám phá bộ sưu tập ${cat.name} đẹp, chọn kỹ từng nhành tại ${brand}. Giao nhanh đúng hẹn, chụp ảnh duyệt mẫu, tặng kèm thiệp.`,
      158
    );
    d.keywords =
      cat.seo_keywords ||
      prof?.keywords ||
      `${cat.name}, ${cat.name} đẹp, đặt ${String(cat.name || '').toLowerCase()} giao nhanh, ${brand}`;
    if (cat.image && !String(cat.image).startsWith('data:')) d.image = absUrl(o, cat.image) || d.image;
    const ps = (
      await db
        .prepare(
          "SELECT name,slug,image,short_desc,price_mode,price,sale_price FROM products WHERE category_id=? AND visible=1 AND COALESCE(TRIM(deleted_at),'')='' ORDER BY is_new DESC, featured DESC, id DESC LIMIT 30"
        )
        .bind(cat.id)
        .all<Row>()
    ).results;
    const catFaq = prof?.faq?.length ? faqLd(prof.faq) : null;
    d.ld.push(
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: cat.name,
        headline: d.title,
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
              name: `Mẫu ${cat.name} đẹp tại ${brand}`,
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
      ...(catFaq ? [catFaq] : []),
      crumb([
        ['Trang chủ', o + '/'],
        ['Sản phẩm', o + '/san-pham'],
        [cat.name, catCanonical],
      ])
    );
    const articleHtml = seoMdHtml(cat.seo_content || cat.description);
    const faqHtml = prof?.faq?.length
      ? `<h2>Câu hỏi thường gặp về ${E(cat.name)}</h2><dl>${prof.faq.map(([q, a]) => `<dt>${E(q)}</dt><dd>${E(a)}</dd>`).join('')}</dl>`
      : '';
    d.body = `<article><h1>${E(useCuratedTitle && prof ? prof.title : cat.seo_title || cat.name)}</h1>${d.image ? `<img src="${E(d.image)}" alt="${E(cat.name)} tại ${E(brand)}">` : ''}${articleHtml || `<p>${E(d.desc)}</p>`}</article><h2>Các mẫu ${E(cat.name)} nổi bật</h2><ul>${ps
      .map((x) => {
        const pr = x.price_mode === 'fixed' ? (x.sale_price > 0 && x.sale_price < x.price ? fmtVnd(x.sale_price) : fmtVnd(x.price)) : 'Liên hệ báo giá';
        return `<li><a href="/p/${E(x.slug)}">${E(x.name)}</a> – ${E(pr)}${x.short_desc ? ': ' + E(x.short_desc) : ''}</li>`;
      })
      .join('')}</ul>${faqHtml}`;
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
      d.desc = `Kết quả tìm kiếm sản phẩm "${qTerm}" tại ${brand}.`;
    } else {
      d.title = `Mẫu Hoa Sinh Nhật Đẹp, Kệ Hoa Khai Trương & Giỏ Quà – ${brand}`;
      d.desc = DEFAULT_HOME_DESC;
      d.keywords = DEFAULT_KEYWORDS;
    }
    const ps = (
      await db
        .prepare(
          "SELECT name,slug,image,price_mode,price,sale_price FROM products WHERE visible=1 AND COALESCE(TRIM(deleted_at),'')='' ORDER BY featured DESC, is_new DESC, id DESC LIMIT 24"
        )
        .all<Row>()
    ).results;
    d.ld.push(
      { '@context': 'https://schema.org', '@type': 'CollectionPage', name: d.title, description: d.desc, url: d.canonical },
      ...(ps.length && !qTerm
        ? [
            {
              '@context': 'https://schema.org',
              '@type': 'ItemList',
              name: d.title,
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
        ['Sản phẩm', d.canonical],
      ])
    );
    d.body = `<h1>${E(d.title)}</h1><p>${E(d.desc)}</p><ul>${catsRes.results
      .map((c) => `<li><a href="/danh-muc/${E(c.slug)}">${E(c.name)}</a></li>`)
      .join('')}</ul><ul>${ps
      .map((x) => `<li><a href="/p/${E(x.slug)}">${E(x.name)}</a></li>`)
      .join('')}</ul>`;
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
    d.title = `Cẩm Nang Chọn Hoa Sinh Nhật Đẹp, Kệ Hoa Khai Trương – ${brand}`;
    d.ld.push(
      { '@context': 'https://schema.org', '@type': 'CollectionPage', name: d.title, description: d.desc, url: d.canonical },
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
    d.body = `<h1>${E(d.title)}</h1><ul>${po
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
    d.desc = clipDesc(rawPolicy || `${label} chính thức tại ${brand}.`, 155);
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
  const origin = canonicalOrigin(req, u);
  const defaultLogo = `${origin}/assets/images/og-logo.jpg`;
  const ld = d.ld.map((x: unknown) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`).join('');
  const rawImg = d.image && !String(d.image).startsWith('data:') ? String(d.image) : '';
  const safeImg = rawImg ? (rawImg.startsWith('/') ? origin + rawImg : rawImg) : defaultLogo;
  const isDefaultLogo = safeImg === defaultLogo;
  const robots = d.noindex
    ? 'noindex,nofollow'
    : 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1';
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
    .replace(/<meta\s+name=["']keywords["'][^>]*>\s*/gi, '')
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
  h.set(
    'x-robots-tag',
    d.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
  );
  h.set('cache-control', 'no-store, no-cache, must-revalidate, max-age=0');
  h.set('pragma', 'no-cache');
  h.set('cdn-cache-control', 'no-store');
  return new Response(html, { status: d.status, headers: h });
}

export async function sitemap(env: Env, u: URL) {
  const db = env.DB;
  const now = nowVN();
  const origin = seoOrigin(u);
  const today = now.slice(0, 10);
  const [ps, pImgs, po, cats, postCats] = await Promise.all([
    db.prepare("SELECT id,name,slug,image,created_at FROM products WHERE visible=1 AND COALESCE(TRIM(deleted_at),'')=''").all<Row>(),
    db.prepare('SELECT product_id,url,alt FROM product_images ORDER BY sort,id').all<Row>().catch(() => ({ results: [] as Row[] })),
    db
      .prepare(
        `SELECT title,slug,image,COALESCE(NULLIF(published_at,''),created_at) d FROM posts WHERE status='published' AND COALESCE(deleted_at,'')='' AND (COALESCE(published_at,'')='' OR REPLACE(published_at,'T',' ')<=?)`
      )
      .bind(now)
      .all<Row>(),
    db.prepare('SELECT id,name,slug,image FROM categories WHERE visible=1 ORDER BY sort,id').all<Row>(),
    db.prepare('SELECT slug FROM post_categories WHERE active=1 ORDER BY sort,id').all<Row>(),
  ]);

  const extraImgsByProd = new Map<number, Array<{ url: string; alt: string }>>();
  for (const row of pImgs.results) {
    const pid = Number(row.product_id || 0);
    const url = String(row.url || '').trim();
    if (!pid || !url || url.startsWith('data:')) continue;
    if (!extraImgsByProd.has(pid)) extraImgsByProd.set(pid, []);
    const arr = extraImgsByProd.get(pid)!;
    if (arr.length < 4) arr.push({ url, alt: String(row.alt || '') });
  }

  const imgTag = (imgPath: unknown, title: unknown) => {
    const raw = String(imgPath || '').trim();
    if (!raw || raw.startsWith('data:')) return '';
    const loc = raw.startsWith('/') ? origin + raw : raw;
    return `<image:image><image:loc>${E(loc)}</image:loc><image:title>${E(title || '')}</image:title></image:image>`;
  };

  const staticEntries: Array<{ path: string; freq: string; prio: string }> = [
    { path: '/', freq: 'daily', prio: '1.0' },
    { path: '/san-pham', freq: 'daily', prio: '0.9' },
    { path: '/bai-viet', freq: 'daily', prio: '0.8' },
    { path: '/chinh-sach/shipping', freq: 'monthly', prio: '0.5' },
    { path: '/chinh-sach/return', freq: 'monthly', prio: '0.5' },
    { path: '/chinh-sach/privacy', freq: 'monthly', prio: '0.4' },
    { path: '/chinh-sach/terms', freq: 'monthly', prio: '0.4' },
    ...postCats.results.map((c) => ({ path: '/bai-viet?cat=' + c.slug, freq: 'weekly', prio: '0.7' })),
  ];

  const items = [
    ...staticEntries.map(
      (x) =>
        `<url><loc>${E(origin + x.path)}</loc><lastmod>${E(today)}</lastmod><changefreq>${x.freq}</changefreq><priority>${x.prio}</priority></url>`
    ),
    ...cats.results.map(
      (c) =>
        `<url><loc>${E(`${origin}/danh-muc/${c.slug}`)}</loc><lastmod>${E(today)}</lastmod><changefreq>daily</changefreq><priority>0.9</priority>${imgTag(c.image, c.name)}</url>`
    ),
    ...ps.results.map((x) => {
      const mainLoc = String(x.image || '').trim();
      const extras = (extraImgsByProd.get(Number(x.id)) || []).filter((g) => g.url !== mainLoc);
      return `<url><loc>${E(`${origin}/p/${x.slug}`)}</loc>${x.created_at ? `<lastmod>${E(String(x.created_at).slice(0, 10))}</lastmod>` : ''}<changefreq>weekly</changefreq><priority>0.8</priority>${imgTag(x.image, x.name)}${extras.map((g) => imgTag(g.url, g.alt || x.name)).join('')}</url>`;
    }),
    ...po.results.map(
      (x) =>
        `<url><loc>${E(`${origin}/bai-viet/${x.slug}`)}</loc>${x.d ? `<lastmod>${E(String(x.d).slice(0, 10))}</lastmod>` : ''}<changefreq>weekly</changefreq><priority>0.7</priority>${imgTag(x.image, x.title)}</url>`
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
  const origin = seoOrigin(u);
  return new Response(
    `User-agent: *\nAllow: /\nAllow: /san-pham\nAllow: /danh-muc/\nAllow: /p/\nAllow: /bai-viet\nAllow: /assets/\nDisallow: /admin\nDisallow: /api/\nDisallow: /gio-hang\nDisallow: /tra-cuu\nDisallow: /tu-van\nSitemap: ${origin}/sitemap.xml\n`,
    {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    }
  );
}

export function indexNowKeyTxt(env: Env) {
  const key = getIndexNowKey(env);
  return new Response(key, {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
}

export async function submitIndexNow(env: Env, extraPaths: string[] = []): Promise<Row> {
  const key = getIndexNowKey(env);
  const now = nowVN();
  const host = new URL(PROD_ORIGIN).host;
  const keyLocation = `${PROD_ORIGIN}/${key}.txt`;

  const [cats, prods, posts] = await Promise.all([
    env.DB.prepare('SELECT slug FROM categories WHERE visible=1 ORDER BY sort,id').all<Row>().catch(() => ({ results: [] as Row[] })),
    env.DB.prepare("SELECT slug FROM products WHERE visible=1 AND COALESCE(TRIM(deleted_at),'')='' ORDER BY featured DESC, is_new DESC, id DESC LIMIT 60")
      .all<Row>()
      .catch(() => ({ results: [] as Row[] })),
    env.DB.prepare(
      `SELECT slug FROM posts WHERE status='published' AND COALESCE(deleted_at,'')='' AND (COALESCE(published_at,'')='' OR REPLACE(published_at,'T',' ')<=?) ORDER BY id DESC LIMIT 25`
    )
      .bind(now)
      .all<Row>()
      .catch(() => ({ results: [] as Row[] })),
  ]);

  const rawList = [
    `${PROD_ORIGIN}/`,
    `${PROD_ORIGIN}/san-pham`,
    `${PROD_ORIGIN}/bai-viet`,
    ...extraPaths.map((p) => (String(p).startsWith('http') ? String(p) : `${PROD_ORIGIN}${String(p).startsWith('/') ? '' : '/'}${p}`)),
    ...cats.results.map((c) => `${PROD_ORIGIN}/danh-muc/${c.slug}`),
    ...prods.results.map((p) => `${PROD_ORIGIN}/p/${p.slug}`),
    ...posts.results.map((p) => `${PROD_ORIGIN}/bai-viet/${p.slug}`),
  ];
  const urlList = Array.from(new Set(rawList)).slice(0, 120);

  try {
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host, key, keyLocation, urlList }),
      signal: AbortSignal.timeout(5000),
    });
    const text = await res.text().catch(() => '');
    const ok = res.status === 200 || res.status === 202;
    return {
      ok,
      status: res.status,
      submitted_count: urlList.length,
      sitemap_url: `${PROD_ORIGIN}/sitemap.xml`,
      key_url: keyLocation,
      sample_urls: urlList.slice(0, 10),
      message: ok
        ? `Đã gửi ${urlList.length} URL (${PROD_ORIGIN}) tới IndexNow (Bing, Cốc Cốc, Edge).`
        : `IndexNow trả về HTTP ${res.status}${text ? `: ${text.slice(0, 180)}` : ''}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      submitted_count: urlList.length,
      sitemap_url: `${PROD_ORIGIN}/sitemap.xml`,
      key_url: keyLocation,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
