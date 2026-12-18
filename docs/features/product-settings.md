# Product & Store Settings (Phase 2)

Product & Store Settings establishes the primary Gurame catalog record (`products`), exposes a read-only public endpoint for the customer storefront, and provides admins with an authenticated management form (`/dashboard/product`) featuring live storefront and WhatsApp order previews.

## Key files

| Workspace        | Files                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@fullstack/api` | `src/db/migrations/1795132800002_products.ts`, `src/db/migrations/1795132800008_ds_column_alignment.ts`, `src/middleware/admin-router.ts`, `src/repositories/product.repository.ts`, `src/services/product.service.ts`, `src/services/csv.ts`, `src/services/seed-product.ts`, `src/scripts/seed-product.ts`, `src/validation/product.ts`, `src/controllers/product.controller.ts`, `src/routes/product.ts` |
| `@fullstack/web` | `src/api/product.ts`, `src/hooks/use-admin-product.ts`, `src/pages/product-settings-page.tsx`, `src/lib/format.ts`, `src/assets/gurame-fallback.jpg`                                                                                                                                                                                                                                                        |
| Tests            | `apps/api/tests/product-http.test.ts`, `apps/api/tests/db/product.test.ts`, `apps/web/tests/product-page.test.tsx`                                                                                                                                                                                                                                                                                          |

---

## Database schema & product seeder

Migration `1795132800002_products.ts` creates the `products` table, and `1795132800008_ds_column_alignment.ts` renames the operational columns to Indonesian DS names and adds provenance columns:

| Column                     | Type            | Constraints & purpose                                                                        |
| -------------------------- | --------------- | -------------------------------------------------------------------------------------------- |
| `id`                       | `uuid`          | Primary key                                                                                  |
| `slug`                     | `text`          | `NOT NULL UNIQUE DEFAULT 'gurame-segar'` (primary product lookup priority)                   |
| `nama_produk`              | `text`          | `1`–`120` trimmed characters                                                                 |
| `deskripsi`                | `text`          | `DEFAULT ''`, up to `2000` characters                                                        |
| `harga_per_kg_rp`          | `bigint`        | `> 0`; whole Indonesian Rupiah (`IDR`) per kilogram (API capped at `1_000_000_000`)          |
| `rata_ikan_per_kg`         | `numeric(5,2)`  | `> 0`; used to estimate fish count (`~min–max ekor`) from customer `kg` input                |
| `minimal_pemesanan_kg`     | `numeric(6,2)`  | `DEFAULT 1.00`, `> 0`                                                                        |
| `batas_stok_menipis_kg`    | `numeric(10,2)` | `DEFAULT 10.00`, `>= 0` (internal admin warning threshold)                                   |
| `saldo_kg`                 | `numeric(10,2)` | `DEFAULT 0`, `>= 0` (read-only in Phase 2; mutated only via Phase 3/5 stock movements)       |
| `saldo_ekor`               | `integer`       | `DEFAULT 0`, `>= 0` (read-only in Phase 2; mutated only via Phase 3/5 stock movements)       |
| `url_foto`                 | `text`          | Nullable URL (`https` in production; `http`/`https` in dev); falls back to bundled photo     |
| `nomor_whatsapp`           | `text`          | `CHECK (nomor_whatsapp ~ '^62[0-9]{7,13}$')` normalized Indonesian digits                    |
| `alamat`                   | `text`          | `DEFAULT ''`, up to `500` characters                                                         |
| `jam_operasional`          | `text`          | `DEFAULT ''`, up to `200` characters                                                         |
| `aktif`                    | `boolean`       | `DEFAULT true`                                                                               |
| `tanggal_update`           | `date`          | `NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Jakarta')::date)`                               |
| `sumber_data`              | `text`          | `NOT NULL DEFAULT 'sistem' CHECK (sumber_data IN ('sintetis', 'asli', 'sistem'))`            |
| `ref_sumber`               | `text`          | `NOT NULL DEFAULT ''` (CSV source provenance notes; reset to `''` on web `PUT`)              |
| `created_at`, `updated_at` | `timestamptz`   | `DEFAULT now()` (`updated_at` and `tanggal_update` refreshed on `PUT /api/v1/admin/product`) |

### Locking helpers (`product.repository.ts`)

`ProductRepository` provides `findPrimaryAdminForUpdate()` (used by Phase 3 stock adjustments and Phase 5 sale creation) and `findByIdForUpdate(id)` (used by Phase 5 transaction void reversal) to lock the target `products` row inside PostgreSQL transactions before updating `saldo_kg` and `saldo_ekor`.

### Precision helpers (`product.repository.ts`)

Because `node-pg` (`pg`) returns `BIGINT` and `NUMERIC` columns as strings, `ProductRepository` parses them deterministically through:

- `parseSafeRupiah(value)` — parses whole-Rupiah integers and throws if outside `Number.isSafeInteger`.
- `parseNumericKg(value)` — rounds `NUMERIC(_, 2)` values cleanly to 2 decimal places (`Math.round(parsed * 100) / 100`).

### Idempotent seeding

```sh
npm run db:seed:product
```

`seedProduct(pool, options?)` checks `SELECT 1 FROM products LIMIT 1`. When the table is empty, `loadProductSeedFromCsv` parses and validates `data/sintetis/produk_toko.csv` (1 row, `Ikan Gurame Segar`, `Rp 47.500/kg`, `3.90 ekor/kg`, `saldo_kg = 0.00`, `saldo_ekor = 0`, `url_foto = null`) and inserts the `'gurame-segar'` row. Re-running it never overwrites admin edits.

---

## API contract

### 1. Public product card — `GET /api/v1/product`

Unauthenticated read endpoint consumed by the customer storefront at `/` ([Phase 6](storefront.md)). Returns the primary active product (`WHERE aktif = true`), omitting internal admin-only fields (`id`, `slug`, `saldo_ekor`, `batas_stok_menipis_kg`, `aktif`, `diperbarui_pada`).

```json
{
  "data": {
    "produk": {
      "nama_produk": "Ikan Gurame Segar",
      "deskripsi": "Gurame konsumsi dari kolam sendiri",
      "harga_per_kg_rp": 47500,
      "rata_ikan_per_kg": 3.9,
      "minimal_pemesanan_kg": 1,
      "saldo_kg": 0,
      "url_foto": null,
      "nomor_whatsapp": "6281234567890",
      "alamat": "Kabupaten Jombang, Jawa Timur",
      "jam_operasional": "Senin–Minggu, 07.00–17.00 WIB",
      "tanggal_update": "2026-12-23",
      "sumber_data": "sintetis",
      "ref_sumber": "..."
    }
  }
}
```

Returns `404 PRODUCT_NOT_FOUND` if no active product exists.

### 2. Admin product configuration — `GET /api/v1/admin/product`

Mounted via `createAdminRouter` (`src/middleware/admin-router.ts`), enforcing `requireAdminAuth` (Admin Bearer JWT or read-only `DS_API_KEY`), `express-rate-limit` (default `120` requests/minute returning `429 RATE_LIMITED`), and `Cache-Control: no-store`. Returns `{ data: { produk } }` with the full `AdminProduct` object including `id`, `slug`, `saldo_ekor`, `batas_stok_menipis_kg`, `aktif`, and `diperbarui_pada` (`Asia/Jakarta` ISO 8601 `+07:00`).

### 3. Update product & store settings — `PUT /api/v1/admin/product`

Mounted via the same `createAdminRouter` (`requireAdminAuth` rejecting `DS_API_KEY` with `403`, `requireCsrf` validating `X-CSRF-Protection: 1` and allowed `Origin`, rate limiting, and `Cache-Control: no-store`). Validated by `updateProductSchema` (`src/validation/product.ts`) with Bahasa Indonesia field labels:

- **`nomor_whatsapp` normalization:** Accepts `0812-3456-7890`, `+62 812 3456 7890`, or `6281234567890`, strips spaces/punctuation, converts leading `0` or `+62` to `62`, and validates `^62[0-9]{7,13}$`.
- **`url_foto` normalization:** Empty/whitespace strings convert to `null`; non-empty values must be valid URLs (`<= 2048` chars), restricted to `https` in `production` (`http` or `https` in `development`/`test`).
- **Provenance & stock safety:** `ProductRepository.updatePrimary` refreshes `tanggal_update` to today (`Asia/Jakarta`), sets `sumber_data = 'sistem'` and `ref_sumber = ''`, and rejects `saldo_kg` / `saldo_ekor` as unknown keys (`unknown(false)`).

Returns `200` with `{ data: { produk, message: "Pengaturan produk dan toko berhasil disimpan." } }`.

---

## Frontend UI (`/dashboard/product`)

`ProductSettingsPage` (`apps/web/src/pages/product-settings-page.tsx`) is lazy-loaded inside `AdminLayout` and consumes `useAdminProduct()` so saving immediately updates the header's live stock/product state without an extra round-trip. When `product.sumber_data === 'sintetis'`, the header shows a `Data contoh` badge (`SyntheticDataBadge`) and a `SyntheticDataNotice` banner reminding the admin to save real store settings and WhatsApp contact details:

- **Two-column desktop / stacked mobile layout:**
  - **Left column (editable cards):**
    1. _Informasi Produk Gurame_ — `nama_produk`, `deskripsi`, `UnitInput` fields for `harga_per_kg_rp` (`Rp`), `rata_ikan_per_kg` (`ekor/kg`), `minimal_pemesanan_kg` (`kg`), `batas_stok_menipis_kg` (`kg`), plus `url_foto` with a one-tap `"Gunakan foto bawaan"` reset button. Decimal inputs display Indonesian comma formatting (`formatDecimalInput`, e.g., `3,90`), normalize typed `.` to `,` on blur and submit (`normalizeDecimalDisplay`), enforce up to 2 decimal places (`hasMoreThanTwoDecimals`), and parse exact hundredths via `parseDecimalToHundredths`.
    2. _Kontak WhatsApp & Informasi Toko_ — `nomor_whatsapp` (`font-mono`), live `"Tes Buka Link WA"` external link button (enabled whenever the normalized number matches `^62[0-9]{7,13}$`), `alamat`, and `jam_operasional`.
  - **Right column (live previews):**
    1. _Pratinjau Toko_ — live preview of the customer product card, formatted Rupiah price (`formatRupiah`), stock badge, and automatic fallback to `gurame-fallback.jpg` when `url_foto` is empty or fails `onError`.
    2. _Pratinjau Pesan WhatsApp_ — live `3.00 kg` sample order message built with `buildWhatsappOrderMessage` showing estimated fish range (`formatFishRange`) and total Rupiah estimate.

---

## Verification

```sh
npm test
npm run test:db
```

- **HTTP & normalization tests:** `apps/api/tests/product-http.test.ts`
- **Migration, `CHECK` constraint & stock-immutability DB tests:** `apps/api/tests/db/product.test.ts`
- **Form, validation & live preview RTL tests:** `apps/web/tests/product-page.test.tsx`

---

- [Documentation hub](../README.md)
- [Pond-side admin shell](admin-shell.md)
- [Sellable inventory ledger](inventory.md)
- [Sales transactions](transactions.md)
- [Development phases](../product/development-phases.md)
