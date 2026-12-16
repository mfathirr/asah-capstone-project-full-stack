import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { HttpError } from '../src/middleware/error-handler.js';
import type {
  AdminProduct,
  PublicProduct,
} from '../src/repositories/product.repository.js';
import { createSeoHttp } from '../src/routes/seo.js';
import type { ProductService } from '../src/services/product.service.js';
import { createSeoService } from '../src/services/seo.service.js';

const ORIGIN = 'https://usahagurame.example';

const samplePublic: PublicProduct = {
  nama_produk: 'Ikan Gurame Segar',
  deskripsi: 'Gurame konsumsi dari kolam sendiri',
  harga_per_kg_rp: 47500,
  rata_ikan_per_kg: 3.9,
  minimal_pemesanan_kg: 1,
  saldo_kg: 26.9,
  url_foto: null,
  nomor_whatsapp: '6281234567890',
  alamat: 'Kabupaten Jombang, Jawa Timur',
  jam_operasional: 'Senin–Minggu, 07.00–17.00 WIB',
  tanggal_update: '2026-11-24',
  sumber_data: 'sintetis',
  ref_sumber: 'data contoh',
};

const sampleAdmin: AdminProduct = {
  ...samplePublic,
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'gurame-segar',
  saldo_ekor: 73,
  batas_stok_menipis_kg: 10,
  aktif: true,
  diperbarui_pada: '2026-11-24T19:00:00+07:00',
};

function setupSeoApp(
  options: {
    product?: PublicProduct;
    shellHtml?: string;
    rateLimit?: { windowMs: number; limit: number };
    fetchImpl?: typeof fetch;
  } = {},
) {
  const productService: ProductService = {
    getPublicProduct: vi
      .fn()
      .mockResolvedValue(options.product ?? samplePublic),
    getAdminProduct: vi.fn().mockResolvedValue(sampleAdmin),
    updateAdminProduct: vi.fn().mockResolvedValue(sampleAdmin),
  };

  const shellHtml =
    options.shellHtml ??
    `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="description" content="Placeholder" />
    <title>Placeholder</title>
    <script type="module" src="/assets/app-123.js"></script>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`;

  const fetchImpl =
    options.fetchImpl ??
    vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      text: async () => shellHtml,
    } as Response);

  const seoService = createSeoService({
    productService,
    origin: ORIGIN,
    nodeEnv: 'production',
    webShellUrl: 'http://web:80/index.html',
    fetchImpl,
  });

  const app = createApp(
    { NODE_ENV: 'production', CLIENT_ORIGIN: ORIGIN },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    createSeoHttp(seoService, options.rateLimit),
  );

  return { app, productService, fetchImpl, seoService };
}

describe('SEO and GEO endpoints', () => {
  it('serves robots.txt allowing search and AI bots while blocking internal paths', async () => {
    const { app } = setupSeoApp();
    const response = await request(app)
      .get('/api/v1/seo/robots.txt')
      .expect(200);

    expect(response.headers['content-type']).toMatch(/text\/plain/);
    expect(response.text).toContain('User-agent: Googlebot');
    expect(response.text).toContain('User-agent: OAI-SearchBot');
    expect(response.text).toContain('User-agent: PerplexityBot');
    expect(response.text).toContain('User-agent: GPTBot');
    expect(response.text).toContain('User-agent: ClaudeBot');
    expect(response.text).toContain('Disallow: /api/');
    expect(response.text).toContain('Disallow: /login');
    expect(response.text).toContain('Disallow: /dashboard');
    expect(response.text).toContain('Disallow: /status');
    expect(response.text).toContain('Disallow: /forgot-password');
    expect(response.text).toContain('Disallow: /reset-password');
    expect(response.text).toContain('Disallow: /settings');
    expect(response.text).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
    expect(response.text).toContain(`${ORIGIN}/llms.txt`);

    const gptBotSection = response.text.split('User-agent: GPTBot')[1] ?? '';
    expect(gptBotSection.split('\n\n')[0]).toContain('Disallow: /dashboard');
    expect(gptBotSection.split('\n\n')[0]).toContain('Disallow: /login');
  });

  it('serves sitemap.xml with canonical storefront URL and product lastmod', async () => {
    const { app } = setupSeoApp();
    const response = await request(app)
      .get('/api/v1/seo/sitemap.xml')
      .expect(200);

    expect(response.headers['content-type']).toMatch(/application\/xml/);
    expect(response.text).toContain(`<loc>${ORIGIN}/</loc>`);
    expect(response.text).toContain('<lastmod>2026-11-24</lastmod>');
  });

  it('serves llms.txt with live product pricing, stock, location, and FAQ', async () => {
    const { app } = setupSeoApp();
    const response = await request(app).get('/api/v1/seo/llms.txt').expect(200);

    expect(response.headers['content-type']).toMatch(/text\/plain/);
    expect(response.text).toContain('# Usaha Gurame');
    expect(response.text).toContain('Rp 47.500/kg');
    expect(response.text).toContain('Tersedia 26,90 kg');
    expect(response.text).toContain('Kabupaten Jombang, Jawa Timur');
    expect(response.text).toContain('https://wa.me/6281234567890');
    expect(response.text).toContain('## Pertanyaan Umum (FAQ)');
    expect(response.text).toContain('## Area Layanan');
    expect(response.text).toContain(
      'hanya untuk wilayah Kabupaten Jombang dan sekitarnya',
    );
    expect(response.text).toContain(
      '### Daerah mana saja yang dilayani untuk COD dan pengantaran gurame?',
    );
  });

  it('injects live metadata, JSON-LD, and semantic root fallback into storefront HTML', async () => {
    const { app, fetchImpl } = setupSeoApp();
    const response = await request(app)
      .get('/api/v1/seo/storefront')
      .expect(200);

    expect(response.headers['content-type']).toMatch(/text\/html/);
    expect(response.headers['cache-control']).toBe('no-cache');
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    expect(response.text).toContain(
      '<title>Ikan Gurame Segar Jombang — Rp 47.500/kg | Usaha Gurame</title>',
    );
    expect(response.text).toContain(
      `<link rel="canonical" href="${ORIGIN}/" />`,
    );
    expect(response.text).toContain(
      `<meta property="og:image" content="${ORIGIN}/og-gurame.jpg" />`,
    );
    expect(response.text).toContain('src="/assets/app-123.js"');
    expect(response.text).toContain('<h1>Ikan Gurame Segar</h1>');
    expect(response.text).toContain('Pertanyaan yang Sering Diajukan (FAQ)');
    expect(response.text).toContain('<strong>COD (Bayar di Tempat)</strong>');
    expect(response.text).toContain(
      'hanya untuk wilayah Kabupaten Jombang dan sekitarnya',
    );
    expect(response.text).not.toContain('batas_stok_menipis_kg');
    expect(response.text).not.toContain('saldo_ekor');

    const jsonLdMatch = response.text.match(
      /<script id="storefront-jsonld" type="application\/ld\+json">([\s\S]*?)<\/script>/,
    );
    expect(jsonLdMatch).not.toBeNull();
    const parsed = JSON.parse(jsonLdMatch![1]!);
    expect(parsed['@graph']).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          '@type': 'Product',
          name: 'Ikan Gurame Segar',
          offers: expect.objectContaining({
            priceCurrency: 'IDR',
            price: 47500,
            availability: 'https://schema.org/InStock',
          }),
        }),
        expect.objectContaining({
          '@type': ['LocalBusiness', 'Store'],
          name: 'Usaha Gurame',
          openingHours: 'Mo-Su 07:00-17:00',
        }),
        expect.objectContaining({
          '@type': 'FAQPage',
        }),
      ]),
    );
    const initialDataScript = response.text.match(
      /<script id="storefront-initial-data" type="application\/json">([\s\S]*?)<\/script>/,
    );
    expect(initialDataScript).not.toBeNull();
    expect(JSON.parse(initialDataScript![1]!)).toMatchObject({
      nama_produk: 'Ikan Gurame Segar',
      harga_per_kg_rp: 47500,
    });
  });

  it('escapes HTML, JSON-LD breakouts, and replacement $-patterns from database fields', async () => {
    const { app } = setupSeoApp({
      product: {
        ...samplePublic,
        nama_produk: 'Gurame </script><script>alert(1)</script>',
        deskripsi: 'Segar "Mantap" & Promo $\' $& $1 $$',
        url_foto: 'https://cdn.example.com/gurame.jpg',
        saldo_kg: 0,
      },
    });

    const response = await request(app)
      .get('/api/v1/seo/storefront')
      .expect(200);

    expect(response.text).not.toContain('<script>alert(1)</script>');
    expect(response.text).toContain('&lt;/script&gt;&lt;script&gt;alert(1)');
    expect(response.text).toContain('\\u003c/script\\u003e');
    expect(response.text).toContain('https://schema.org/OutOfStock');
    expect(response.text).toContain(
      '<link rel="preload" as="image" fetchpriority="high" href="https://cdn.example.com/gurame.jpg"',
    );
    expect(response.text.match(/<html/gi)?.length).toBe(1);
    expect(response.text.match(/<\/head>/gi)?.length).toBe(1);
  });

  it('caches public product briefly, deduplicates shell fetches, and invalidates cache on demand', async () => {
    const { app, productService, fetchImpl, seoService } = setupSeoApp();

    await Promise.all([
      request(app).get('/api/v1/seo/storefront').expect(200),
      request(app).get('/api/v1/seo/storefront').expect(200),
    ]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(productService.getPublicProduct).toHaveBeenCalledTimes(1);

    seoService.invalidateCache();
    await request(app).get('/api/v1/seo/storefront').expect(200);
    expect(productService.getPublicProduct).toHaveBeenCalledTimes(2);
  });

  it('rejects non-HTML shell responses and rate-limits excessive requests', async () => {
    const badFetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => '{"not":"html"}',
    } as Response);

    const { app } = setupSeoApp({
      fetchImpl: badFetch,
      rateLimit: { windowMs: 60_000, limit: 2 },
    });

    const first = await request(app).get('/api/v1/seo/storefront').expect(200);
    expect(first.text).toContain('Ikan Gurame Segar');
    await request(app).get('/api/v1/seo/robots.txt').expect(200);
    const limited = await request(app)
      .get('/api/v1/seo/sitemap.xml')
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });

  it('still returns valid storefront HTML when product is not seeded yet (404)', async () => {
    const { app, productService } = setupSeoApp();
    vi.mocked(productService.getPublicProduct).mockRejectedValueOnce(
      new HttpError(404, 'PRODUCT_NOT_FOUND', 'Produk belum tersedia.'),
    );

    const response = await request(app)
      .get('/api/v1/seo/storefront')
      .expect(200);
    expect(response.text).toContain('<title>Ikan Gurame Segar Jombang');
    expect(response.text).toContain('<div id="root"></div>');
  });
});
