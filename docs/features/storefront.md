# Customer Storefront & WhatsApp Order Flow (Phase 6)

The public storefront turns `/` into the customer-facing Gurame page: customers see the product, live ready-to-sell stock, and price per kg, estimate their order with a calculator, and open a pre-filled WhatsApp chat with the admin. The storefront is **read-only** — it never creates transactions, reserves stock, or calls a mutating endpoint.

## Key files

| Workspace        | Files                                                                                                                                                                                                                                                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@fullstack/web` | `src/pages/storefront-page.tsx`, `src/components/synthetic-data-indicator.tsx`, `src/hooks/use-public-product.ts`, `src/api/product.ts` (`fetchPublicProduct`), `src/lib/storefront.ts`, `src/lib/seo.ts`, `src/lib/seo-content.ts`, `src/lib/format.ts`, `src/app.tsx`, `public/og-gurame.jpg`, `public/favicon.svg` |
| `@fullstack/api` | `src/services/seo.service.ts`, `src/controllers/seo.controller.ts`, `src/routes/seo.ts` (server-enhanced HTML injection + `robots.txt`, `sitemap.xml`, `llms.txt`)                                                                                                                                                    |
| Deploy           | `vercel.json`, `render.yaml`, `deploy/api/Dockerfile`, `deploy/api/start.sh`, `apps/web/public/robots-disallow.txt`                                                                                                                                                                                                   |
| Tests            | `apps/web/tests/storefront-page.test.tsx`, `apps/web/tests/status-page.test.tsx` (`/status` route), `apps/api/tests/seo-http.test.ts`                                                                                                                                                                                 |

---

## Routing

| Path      | Screen                                                                                       |
| --------- | -------------------------------------------------------------------------------------------- |
| `/`       | `StorefrontPage` (eager import so the public landing page renders without a lazy boundary)   |
| `/status` | `StatusPage` (technical API health check, previously served at `/`; English diagnostic copy) |

---

## Data loading (`usePublicProduct`)

- Calls `fetchPublicProduct(signal)` → `GET /api/v1/product` on mount and aborts on unmount.
- Exposes `{ state, retry }`, where `state.status` is `loading`, `ready` (with `product`), or `error` (with an Indonesian message from `describeApiError`, e.g. the network-failure copy or the API's `404 PRODUCT_NOT_FOUND` message).
- **Live stock refresh:** when the document becomes visible again (`visibilitychange`), the hook silently re-fetches and replaces the product while keeping the page interactive. A failed silent refresh keeps the last known data; only the initial load shows the error/retry state.

---

## UI sections

### Header

Brand link (`Usaha Gurame`, back to `/`) and `ThemeToggle`.

### Freshness & trust hero (`ProductHero`)

- Product photo from `url_foto`, falling back to the bundled `gurame-fallback.jpg` when `url_foto` is `null` or fails to load (`onError`, remembered per URL).
- Stock badge: `Stok tersedia: X,XX kg` (`masuk`) or `Stok sedang kosong` (`neutral`), plus an average size badge `~X ekor/kg` from `rata_ikan_per_kg` and a `Data contoh` badge (`SyntheticDataBadge`) when `product.sumber_data === 'sintetis'`.
- When `product.sumber_data === 'sintetis'`, `StorefrontPage` displays a top-level `SyntheticDataNotice` banner explaining that price, stock, and contact information are demo data, and `OrderCalculator` disables the live `wa.me` CTA so visitors cannot message the placeholder phone number (`6281234567890`).
- Product name (`<h1>`), `Rp X/kg` price in `JetBrains Mono`, and the description (`whitespace-pre-line`).
- A 3-step **Cara pesan** explainer: hitung estimasi → kirim pesan WhatsApp → ditimbang & dikonfirmasi.

### Interactive order calculator (`OrderCalculator`)

| Element                 | Behaviour                                                                                                                                                                                                                                          |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Berat yang diinginkan` | `UnitInput` (`kg`, `inputMode="decimal"`), accepts `2,5` or `2.5`. Defaults to the first quick-pick chip `>= minimal_pemesanan_kg` (or `minimal_pemesanan_kg` itself).                                                                             |
| Validation              | Empty → `Masukkan berat pesanan dalam kg.`; more than 2 decimals; non-positive/invalid; below `minimal_pemesanan_kg` → `Minimal pemesanan X,XX kg.`; above `9.999,99 kg` → contact admin directly.                                                 |
| Quick-pick chips        | `1 kg`, `2 kg`, `5 kg`, `10 kg` (`aria-pressed` when selected; disabled when below `minimal_pemesanan_kg`).                                                                                                                                        |
| Live estimate           | **Estimasi Total Harga** via `calculateCashInflowIdr` (whole-Rupiah, `BigInt`-safe hundredths) and **Estimasi Jumlah Ikan** via `formatFishRange`, in an `aria-live="polite"` region, plus the note that the final total follows the scale weight. |
| `Nama Anda (opsional)`  | Max 60 characters; omitted from the WhatsApp message when empty.                                                                                                                                                                                   |
| `Metode Pengambilan`    | Radio pills (`lokasi`, `cod`, `antar`) with microcopy: `Ambil di Lokasi`, `COD (Bayar saat Terima)`, `Diantar / Kurir`. The WhatsApp message uses `Ambil di Lokasi`, `COD (Bayar di Tempat)`, and `Diantar / Kurir`.                               |
| Primary CTA             | **Pesan Sekarang via WhatsApp** → `<a href="https://wa.me/<nomor_whatsapp>?text=<encodeURIComponent(message)>" target="_blank" rel="noopener noreferrer">`. Rendered as a disabled button while the weight is invalid.                             |

### Over-stock & zero-stock UX

- **Over-stock (`desiredKg > saldo_kg > 0`):** a `warning` `Alert` shows the current ready stock (`Stok siap jual saat ini X,XX kg`). If that stock still meets `minimal_pemesanan_kg`, a **Sesuaikan ke X,XX kg** button caps the input. The customer can also keep the larger amount — the WhatsApp message then adds `Pesanan saya melebihi stok siap jual di website (X.XX kg). Apakah bisa dipenuhi?`.
- **Zero stock (`saldo_kg === 0`):** an `info` `Alert` explains that stock is empty, the name and pickup controls are hidden, and the CTA switches to **Tanya Ketersediaan Stok via WhatsApp** with the stock-inquiry template (including `sekitar X.XX kg` only when the weight input is valid).

Message templates are documented in [Development phases — Standard Bahasa Indonesia message templates](../product/development-phases.md#6-standard-bahasa-indonesia-message-templates) and built by `buildWhatsappOrderMessage` / `buildWhatsappStockInquiryMessage` in `src/lib/format.ts`.

### Store info footer

Store address (`MapPin`) and operating hours (`Clock`, `font-mono`) from the product record (each row hidden when empty), without exposing an admin login link on the public storefront.

### SEO & GEO storefront sections & technical endpoints

- **Enriched storefront copy (`/`):** Below the hero and calculator grid, `StorefrontSeoSections` renders _Keunggulan Gurame Segar dari Kolam Sendiri_, _Area Pengambilan & Pengiriman Lokal_ (Kabupaten Jombang, Jawa Timur), and an accessible native `<details>` **FAQ** matching the `FAQPage` JSON-LD schema.
- **Head & JSON-LD synchronization (`src/lib/seo.ts`):** Updates `<title>`, meta description, `<link rel="canonical">`, Open Graph / Twitter Card tags, and `#storefront-jsonld` (`WebSite`, `LocalBusiness` + `Store`, `Product` + `Offer`, `FAQPage`) from live product data and `visibilitychange` refreshes, while `RouteRobotsSync` applies `noindex, nofollow` to non-storefront routes (`/status`, `/login`, `/dashboard*`, `/developer*`, and 404).
- **Server-enhanced HTML & GEO endpoints (`/api/v1/seo/*`):** In production, Caddy routes `/`, `/robots.txt`, `/sitemap.xml`, and `/llms.txt` on `APP_DOMAIN` to Express (`seo.service.ts`), injecting live PostgreSQL product metadata, escaped JSON-LD, and semantic `#root` fallback markup into the built Vite `index.html` fetched from `WEB_SHELL_URL`, while `ADMIN_DOMAIN`, `DEVELOPER_DOMAIN`, and `API_DOMAIN` return `X-Robots-Tag: noindex, nofollow` and `Disallow: /`.

---

## Verification

```sh
npm run format
npm run check
```

`apps/web/tests/storefront-page.test.tsx` covers:

- Hero, stock badge, average size, price, image, and footer rendering at `/`.
- Live Rupiah and fish-range estimates while typing `kg`, including decimal commas and quick-pick chips.
- Exact decoded `wa.me` message and URL encoding for every pickup option, plus the optional name line.
- Minimum-order, decimal-precision, and empty-input validation disabling the CTA.
- Over-stock warning, the cap button, and the extra stock note in the WhatsApp message.
- Zero-stock inquiry CTA and message variants.
- API error state with a successful retry, and live stock refresh on `visibilitychange`.

---

- [Documentation hub](../README.md)
- [Product & store settings](product-settings.md)
- [Design system](design-system.md)
- [Technical debt](../tech-debt.md)
- [Development phases](../product/development-phases.md)
