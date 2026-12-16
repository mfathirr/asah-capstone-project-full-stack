import {
  DEFAULT_STOREFRONT_DESCRIPTION,
  DEFAULT_STOREFRONT_TITLE,
  STOREFRONT_SERVICE_AREAS,
  STOREFRONT_SERVICE_AREA_NOTE,
  buildStorefrontFaqs,
  buildStorefrontJsonLd,
  buildStorefrontSeoMetadata,
  formatAvgFishPerKg,
  formatSeoKg,
  formatSeoRupiah,
  isSafeHttpImageUrl,
  normalizeOrigin,
  normalizeWhatsappNumber,
  serializeJsonSafe,
  type StorefrontFaqItem,
} from '@fullstack/seo';
import { HttpError } from '../middleware/error-handler.js';
import type { PublicProduct } from '../repositories/product.repository.js';
import type { ProductService } from './product.service.js';

const DEFAULT_FALLBACK_SHELL = `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
    <script defer src="/theme-init.js"></script>
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta name="robots" content="noindex, nofollow" />
    <title>${DEFAULT_STOREFRONT_TITLE}</title>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`;

const SHELL_CACHE_TTL_MS = 60_000;
const PRODUCT_CACHE_TTL_MS = 15_000;
const MAX_SHELL_BYTES = 256 * 1024;

export type SeoFaqEntry = StorefrontFaqItem;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(value: string): string {
  return escapeHtml(value);
}

export function serializeJsonLd(data: unknown): string {
  return serializeJsonSafe(data);
}

const DISALLOWED_BOT_PATHS = [
  '/api/',
  '/login',
  '/forgot-password',
  '/reset-password',
  '/settings',
  '/dashboard',
  '/status',
  '/developer',
];

const ROBOT_USER_AGENTS = [
  'Googlebot',
  'Bingbot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'GPTBot',
  'PerplexityBot',
  'ClaudeBot',
  'Claude-SearchBot',
  'Google-Extended',
  '*',
];

export function buildRobotsTxt(origin: string): string {
  const base = normalizeOrigin(origin);
  const blocks = ROBOT_USER_AGENTS.flatMap((agent) => [
    `User-agent: ${agent}`,
    'Allow: /',
    ...DISALLOWED_BOT_PATHS.map((path) => `Disallow: ${path}`),
    '',
  ]);

  return [
    '# Usaha Gurame — Storefront Robots & AI Crawler Policy',
    `# LLMs context: ${base}/llms.txt`,
    '',
    ...blocks,
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildSitemapXml(
  origin: string,
  lastmod?: string | null,
): string {
  const base = normalizeOrigin(origin);
  const validLastmod =
    lastmod && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(lastmod) ? lastmod : null;

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <url>',
    `    <loc>${escapeXml(`${base}/`)}</loc>`,
    ...(validLastmod
      ? [`    <lastmod>${escapeXml(validLastmod)}</lastmod>`]
      : []),
    '    <changefreq>daily</changefreq>',
    '    <priority>1.0</priority>',
    '  </url>',
    '</urlset>',
    '',
  ].join('\n');
}

function buildServiceAreaLines(): string[] {
  return [
    '## Area Layanan',
    '',
    `- ${STOREFRONT_SERVICE_AREA_NOTE}`,
    ...STOREFRONT_SERVICE_AREAS.map(
      (area) => `- ${area.title}: ${area.description}`,
    ),
    '',
  ];
}

export function buildLlmsTxt(
  origin: string,
  product: PublicProduct | null,
): string {
  const base = normalizeOrigin(origin);
  if (!product) {
    return [
      '# Usaha Gurame',
      '',
      '> Penjualan ikan gurame segar konsumsi langsung dari kolam di Kabupaten Jombang, Jawa Timur.',
      '',
      `- Storefront: ${base}/`,
      '- Pemesanan: Kalkulator estimasi berat & pesan langsung via WhatsApp',
      '- Metode pengambilan: Ambil di Lokasi, COD (Bayar di Tempat), Diantar / Kurir',
      '',
      ...buildServiceAreaLines(),
    ].join('\n');
  }

  const faqs = buildStorefrontFaqs(product);
  const stockLine =
    product.saldo_kg > 0
      ? `Tersedia ${formatSeoKg(product.saldo_kg)} kg`
      : 'Stok sedang kosong (tanya jadwal panen via WhatsApp)';
  const avgFish = formatAvgFishPerKg(product.rata_ikan_per_kg);
  const normalizedWhatsapp = normalizeWhatsappNumber(product.nomor_whatsapp);

  return [
    '# Usaha Gurame',
    '',
    `> Jual ${product.nama_produk} langsung dari kolam budidaya di ${product.alamat || 'Kabupaten Jombang, Jawa Timur'}. Pelanggan dapat mengecek stok live, menghitung estimasi harga per kg, dan memesan via WhatsApp.`,
    '',
    '## Informasi Produk Utama',
    '',
    `- URL Storefront: ${base}/`,
    `- Nama Produk: ${product.nama_produk}`,
    `- Deskripsi: ${product.deskripsi || 'Gurame konsumsi segar dari kolam sendiri'}`,
    `- Harga per kg: ${formatSeoRupiah(product.harga_per_kg_rp)}/kg`,
    `- Estimasi ukuran: ~${avgFish} ekor/kg`,
    `- Minimal pemesanan: ${formatSeoKg(product.minimal_pemesanan_kg)} kg`,
    `- Status stok siap jual: ${stockLine}`,
    `- Pembaruan data terakhir: ${product.tanggal_update}`,
    '',
    '## Lokasi, Jam Operasional & Pemesanan',
    '',
    `- Lokasi: ${product.alamat || 'Kabupaten Jombang, Jawa Timur'}`,
    `- Jam Operasional: ${product.jam_operasional || 'Senin–Minggu'}`,
    ...(normalizedWhatsapp
      ? [`- WhatsApp Pemesanan: https://wa.me/${normalizedWhatsapp}`]
      : []),
    '- Metode Pengambilan: Ambil di Lokasi, COD (Bayar di Tempat), Diantar / Kurir',
    '- Catatan Penimbangan: Harga di website adalah estimasi; total akhir mengikuti berat aktual saat ikan ditimbang.',
    '',
    ...buildServiceAreaLines(),
    '## Pertanyaan Umum (FAQ)',
    '',
    ...faqs.flatMap((faq) => [`### ${faq.question}`, faq.answer, '']),
  ].join('\n');
}

function buildFallbackRootMarkup(product: PublicProduct): string {
  const priceText = formatSeoRupiah(product.harga_per_kg_rp);
  const stockText =
    product.saldo_kg > 0
      ? `Stok tersedia: ${formatSeoKg(product.saldo_kg)} kg`
      : 'Stok sedang kosong';
  const avgFish = formatAvgFishPerKg(product.rata_ikan_per_kg);
  const faqs = buildStorefrontFaqs(product);
  const normalizedWhatsapp = normalizeWhatsappNumber(product.nomor_whatsapp);
  const whatsappUrl = normalizedWhatsapp
    ? `https://wa.me/${normalizedWhatsapp}`
    : null;

  return `
    <main class="mx-auto max-w-4xl px-5 py-8 font-sans">
      <header>
        <p><strong>Usaha Gurame</strong></p>
      </header>
      <section>
        <h1>${escapeHtml(product.nama_produk)}</h1>
        <p>${escapeHtml(priceText)} / kg — ${escapeHtml(stockText)} (~${escapeHtml(avgFish)} ekor/kg)</p>
        ${product.deskripsi ? `<p>${escapeHtml(product.deskripsi)}</p>` : ''}
        <p>Minimal pemesanan ${escapeHtml(formatSeoKg(product.minimal_pemesanan_kg))} kg. Metode pengambilan: Ambil di Lokasi, COD (Bayar saat Terima), Diantar / Kurir.</p>
        ${whatsappUrl ? `<p><a href="${escapeHtml(whatsappUrl)}" rel="noopener noreferrer">Pesan via WhatsApp</a></p>` : ''}
      </section>
      <section>
        <h2>Area Pengambilan &amp; Pengiriman Lokal</h2>
        <p>Alamat: ${escapeHtml(product.alamat || 'Kabupaten Jombang, Jawa Timur')}</p>
        ${product.jam_operasional ? `<p>Jam operasional: ${escapeHtml(product.jam_operasional)}</p>` : ''}
        <p>${escapeHtml(STOREFRONT_SERVICE_AREA_NOTE)}</p>
        <ul>
          ${STOREFRONT_SERVICE_AREAS.map(
            (area) =>
              `<li><strong>${escapeHtml(area.title)}</strong>: ${escapeHtml(area.description)}</li>`,
          ).join('\n')}
        </ul>
      </section>
      <section>
        <h2>Pertanyaan yang Sering Diajukan (FAQ)</h2>
        ${faqs
          .map(
            (faq) =>
              `<details open><summary>${escapeHtml(faq.question)}</summary><p>${escapeHtml(faq.answer)}</p></details>`,
          )
          .join('\n')}
      </section>
    </main>
  `.trim();
}

export function renderStorefrontHtml(params: {
  shellHtml: string;
  origin: string;
  product: PublicProduct | null;
  nodeEnv?: string;
}): string {
  const base = normalizeOrigin(params.origin);
  const nodeEnv = params.nodeEnv ?? 'production';
  const requireHttps = nodeEnv === 'production';
  const product = params.product;

  const meta = buildStorefrontSeoMetadata(product, base, requireHttps);
  const title = product ? meta.title : DEFAULT_STOREFRONT_TITLE;
  const description = product
    ? meta.description
    : DEFAULT_STOREFRONT_DESCRIPTION;
  const safeRemoteHeroUrl =
    product?.url_foto && isSafeHttpImageUrl(product.url_foto, requireHttps)
      ? product.url_foto
      : null;

  const seoHeadBlock = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    '<meta name="robots" content="index, follow" />',
    `<link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />`,
    ...(safeRemoteHeroUrl
      ? [
          `<link rel="preload" as="image" fetchpriority="high" href="${escapeHtml(safeRemoteHeroUrl)}" referrerpolicy="no-referrer" />`,
        ]
      : []),
    '<meta property="og:type" content="website" />',
    '<meta property="og:locale" content="id_ID" />',
    '<meta property="og:site_name" content="Usaha Gurame" />',
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(meta.imageUrl)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(meta.imageUrl)}" />`,
    ...(product
      ? [
          `<script id="storefront-jsonld" type="application/ld+json">${serializeJsonSafe(buildStorefrontJsonLd(product, base, { requireHttps }))}</script>`,
          `<script id="storefront-initial-data" type="application/json">${serializeJsonSafe(product)}</script>`,
        ]
      : []),
  ].join('\n    ');

  let html = params.shellHtml
    .replace(/<title>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\s+[^>]*name=["']description["'][^>]*\/?>/gi, '')
    .replace(/<meta\s+[^>]*name=["']robots["'][^>]*\/?>/gi, '')
    .replace(/<link\s+[^>]*rel=["']canonical["'][^>]*\/?>/gi, '')
    .replace(
      /<link\s+[^>]*rel=["']preload["'][^>]*as=["']image["'][^>]*\/?>/gi,
      '',
    )
    .replace(/<meta\s+[^>]*property=["']og:[^"']+["'][^>]*\/?>/gi, '')
    .replace(/<meta\s+[^>]*name=["']twitter:[^"']+["'][^>]*\/?>/gi, '')
    .replace(
      /<script\s+[^>]*id=["']storefront-jsonld["'][^>]*>[\s\S]*?<\/script>/gi,
      '',
    )
    .replace(
      /<script\s+[^>]*id=["']storefront-initial-data["'][^>]*>[\s\S]*?<\/script>/gi,
      '',
    );

  if (html.includes('</head>')) {
    html = html.replace('</head>', () => `    ${seoHeadBlock}\n  </head>`);
  }

  if (product) {
    html = html.replace(
      /<div\s+id=["']root["']\s*>\s*<\/div>/i,
      () => `<div id="root">${buildFallbackRootMarkup(product)}</div>`,
    );
  }

  return html;
}

export interface SeoService {
  getRobotsTxt(): string;
  getSitemapXml(): Promise<string>;
  getLlmsTxt(): Promise<string>;
  getStorefrontHtml(): Promise<string>;
  invalidateCache(): void;
}

export function createSeoService(params: {
  productService: ProductService;
  origin: string;
  nodeEnv: string;
  webShellUrl?: string | undefined;
  fetchImpl?: typeof fetch | undefined;
}): SeoService {
  const fetchFn = params.fetchImpl ?? fetch;
  let cachedShell: { html: string; expiresAt: number } | null = null;
  let inFlightShell: Promise<string> | null = null;

  let cachedProduct: {
    value: PublicProduct | null;
    expiresAt: number;
  } | null = null;
  let inFlightProduct: Promise<PublicProduct | null> | null = null;

  async function fetchPublicProductOrNull(): Promise<PublicProduct | null> {
    try {
      return await params.productService.getPublicProduct();
    } catch (error) {
      if (error instanceof HttpError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  async function loadPublicProductOrNull(): Promise<PublicProduct | null> {
    const now = Date.now();
    if (cachedProduct && now < cachedProduct.expiresAt) {
      return cachedProduct.value;
    }
    if (inFlightProduct) {
      return inFlightProduct;
    }
    const request = fetchPublicProductOrNull()
      .then((value) => {
        cachedProduct = { value, expiresAt: Date.now() + PRODUCT_CACHE_TTL_MS };
        return value;
      })
      .finally(() => {
        if (inFlightProduct === request) {
          inFlightProduct = null;
        }
      });
    inFlightProduct = request;
    return request;
  }

  async function fetchShellHtmlFromOrigin(): Promise<string> {
    try {
      const response = await fetchFn(params.webShellUrl!, {
        redirect: 'error',
        signal: AbortSignal.timeout(2000),
      });
      if (!response.ok) {
        return cachedShell?.html ?? DEFAULT_FALLBACK_SHELL;
      }
      const contentType = response.headers?.get?.('content-type');
      if (contentType && !contentType.toLowerCase().includes('text/html')) {
        return cachedShell?.html ?? DEFAULT_FALLBACK_SHELL;
      }
      const contentLengthHeader = response.headers?.get?.('content-length');
      if (contentLengthHeader) {
        const declaredBytes = Number(contentLengthHeader);
        if (Number.isFinite(declaredBytes) && declaredBytes > MAX_SHELL_BYTES) {
          return cachedShell?.html ?? DEFAULT_FALLBACK_SHELL;
        }
      }
      const html = await response.text();
      if (
        Buffer.byteLength(html, 'utf8') > MAX_SHELL_BYTES ||
        !html.includes('<div id="root">')
      ) {
        return cachedShell?.html ?? DEFAULT_FALLBACK_SHELL;
      }
      cachedShell = { html, expiresAt: Date.now() + SHELL_CACHE_TTL_MS };
      return html;
    } catch {
      return cachedShell?.html ?? DEFAULT_FALLBACK_SHELL;
    }
  }

  async function loadShellHtml(): Promise<string> {
    if (!params.webShellUrl) {
      return DEFAULT_FALLBACK_SHELL;
    }
    const now = Date.now();
    if (cachedShell && now < cachedShell.expiresAt) {
      return cachedShell.html;
    }
    if (inFlightShell) {
      return inFlightShell;
    }
    const request = fetchShellHtmlFromOrigin().finally(() => {
      if (inFlightShell === request) {
        inFlightShell = null;
      }
    });
    inFlightShell = request;
    return request;
  }

  return {
    getRobotsTxt() {
      return buildRobotsTxt(params.origin);
    },

    async getSitemapXml() {
      const product = await loadPublicProductOrNull();
      return buildSitemapXml(params.origin, product?.tanggal_update);
    },

    async getLlmsTxt() {
      const product = await loadPublicProductOrNull();
      return buildLlmsTxt(params.origin, product);
    },

    async getStorefrontHtml() {
      const [shellHtml, product] = await Promise.all([
        loadShellHtml(),
        loadPublicProductOrNull(),
      ]);
      return renderStorefrontHtml({
        shellHtml,
        origin: params.origin,
        product,
        nodeEnv: params.nodeEnv,
      });
    },

    invalidateCache() {
      cachedProduct = null;
      inFlightProduct = null;
    },
  };
}
