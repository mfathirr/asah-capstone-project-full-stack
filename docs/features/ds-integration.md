# DS Integration & Schema Alignment

Cross-cutting Data Science (DS) integration aligns the PostgreSQL operational schema, HTTP API payloads, CSV exports, and `DS_API_KEY` read-only access with the DS team's Indonesian data dictionary and CSV contracts defined in [Data DS untuk Tim Full Stack](../requirements/Data%20DS%20untuk%20Tim%20Full%20Stack.md).

## Key files

| Workspace        | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data & Spec      | `docs/requirements/Data DS untuk Tim Full Stack.md`, `data/sintetis/produk_toko.csv`, `data/sintetis/panen.csv`, `data/sintetis/transaksi.csv`, `data/sintetis/mutasi_stok.csv`, `data/sintetis/metadata.json`, `apps/web/src/data/prediksi_stok_web.json`                                                                                                                                                                                                                                                                                   |
| `@fullstack/api` | `src/db/migrations/1795132800006_align_domain_schema.ts`, `1795132800007_ds_processed_analysis.ts`, `1795132800008_ds_column_alignment.ts`, `1795132800009_drop_analysis_tables.ts`, `1795132800011_sumber_data_indexes.ts`, `src/config/env.ts`, `src/middleware/admin-auth.ts`, `src/middleware/admin-router.ts`, `src/repositories/repository-utils.ts`, `src/services/csv.ts`, `src/services/seed-product.ts`, `src/services/seed-synthetic.ts`, `src/scripts/seed-synthetic.ts`, `src/scripts/bootstrap.ts`, `src/validation/common.ts` |
| `@fullstack/web` | `src/api/product.ts`, `src/api/inventory.ts`, `src/api/harvest.ts`, `src/api/transaction.ts`, `src/api/dashboard.ts`, `src/api/exports.ts`, `src/lib/ds-forecast.ts`, `src/components/stock-forecast-card.tsx`, `src/components/synthetic-data-indicator.tsx`                                                                                                                                                                                                                                                                                |
| Tests            | `apps/api/tests/db/ds-migration.test.ts`, `apps/api/tests/db/product.test.ts`, `apps/api/tests/seed-synthetic.test.ts`, `apps/api/tests/db/seed-synthetic.test.ts`, `apps/api/tests/env.test.ts`, `apps/api/tests/validation.test.ts`, `apps/web/tests/ds-forecast.test.ts`, `apps/web/tests/dashboard-page.test.tsx`, `apps/web/tests/storefront-page.test.tsx`                                                                                                                                                                             |

---

## Database alignment migrations (`0006`–`0009`, `0011`)

1. **`1795132800006_align_domain_schema.ts` — Business codes, Indonesian enums & FK validation**
   - Creates `format_business_code(prefix, seq_val, min_width)` and PostgreSQL sequences `harvest_code_seq` (`PN001+`), `transaction_code_seq` (`TRX0001+`), and `inventory_movement_code_seq` (`MS0001+`), backfilling existing rows chronologically and syncing sequence positions.
   - Adds `harvests.id_panen`, `transactions.id_transaksi`, `inventory_movements.id_mutasi`, and `inventory_movements.id_referensi` (<= 64 chars).
   - Converts stored enum values and `CHECK` constraints to Indonesian DS literals:
     - `transactions.pickup_method`: `'lokasi' | 'cod' | 'antar'` (default `'selesai'` for `status`)
     - `transactions.status`: `'selesai' | 'dibatalkan'`
     - `inventory_movements.reason`: `'masuk' | 'kematian' | 'koreksi' | 'terjual' | 'batal_transaksi'`
   - Updates `inventory_movements_transaction_reason_chk` so `'terjual'` and `'batal_transaksi'` require both `transaction_id` and non-blank `id_referensi`.
   - Validates `inventory_movements_transaction_id_fkey` via `VALIDATE CONSTRAINT`.
2. **`1795132800007_ds_processed_analysis.ts` & `1795132800009_drop_analysis_tables.ts`**
   - `0007` created `analysis_indicators`, `analysis_cleaned_products`, and `analysis_cleaned_sales`; `0009` dropped all three tables cleanly without altering operational tables.
3. **`1795132800008_ds_column_alignment.ts` — Indonesian column names & provenance**
   - Renames operational columns across `products`, `harvests`, `transactions`, and `inventory_movements` (plus corresponding indexes) to match DS CSV column names.
   - Adds `sumber_data` (`CHECK (sumber_data IN ('sintetis', 'asli', 'sistem'))`, defaulting to `'sistem'` for web/API writes), `products.tanggal_update` (`date`), `products.ref_sumber` (`text`), and `inventory_movements.admin` (`text` snapshot of operator name).
4. **`1795132800011_sumber_data_indexes.ts` — Provenance composite indexes**
   - Adds composite indexes `transactions_product_status_sumber_tanggal_idx`, `inventory_movements_product_sumber_waktu_idx`, and `harvests_sumber_tanggal_idx` to accelerate `sumber_data`-filtered dashboard, list, and CSV export queries.

### Enum mapping reference

| Domain concept     | PostgreSQL / API / CSV value                                 |
| ------------------ | ------------------------------------------------------------ |
| Pickup method      | `lokasi`, `cod`, `antar`                                     |
| Transaction status | `selesai`, `dibatalkan`                                      |
| Stock movement     | `masuk`, `kematian`, `koreksi`, `terjual`, `batal_transaksi` |
| Data provenance    | `sintetis`, `asli`, `sistem`                                 |

---

## Read-only `DS_API_KEY` machine access

Configured via optional `DS_API_KEY` (`Joi.string().pattern(/^\S+$/).min(16).max(256)` in `src/config/env.ts`) and enforced in `createAdminAuthMiddleware` (`src/middleware/admin-auth.ts`):

- **Accepted headers:** `X-API-Key: <DS_API_KEY>` or `Authorization: Bearer <DS_API_KEY>` (allowed in CORS via `allowedHeaders` in `src/app.ts`).
- **Verification:** Constant-time `timingSafeEqual` comparison of SHA-256 digests (`sha256Digest`).
- **Scope & permissions:** Only HTTP `GET` requests under `/api/v1/admin/*` are permitted (setting `res.locals.auth` to `{ user: { id: 'ds-service', name: 'DS Service', email: '', role: 'ds_reader' }, sessionId: 'ds-api-key' }`). Any mutating request (`POST`, `PUT`, `PATCH`, `DELETE`) using `DS_API_KEY` fails with `403 READ_ONLY_API_KEY`.
- **Middleware order (`createAdminRouter`):** Runs `express-rate-limit` → `requireAdminAuth` → `requireCsrf`, so `DS_API_KEY` machine `GET` requests work without browser cookies or `Origin` headers while mutating admin routes still enforce `X-CSRF-Protection: 1` and origin allowlisting (requiring a non-empty `Origin` in `production`).

---

## Shared API, pagination & CSV contracts

- **Indonesian query parameters (`validation/common.ts` & `repositories/repository-utils.ts`):**
  - Date range filters use `tanggal_mulai` and `tanggal_akhir` (`YYYY-MM-DD`, evaluated in `Asia/Jakarta`).
  - Provenance filter `sumber_data` (`sintetis | asli | sistem`) is supported on `GET /api/v1/admin/harvests`, `GET /api/v1/admin/inventory/movements`, `GET /api/v1/admin/transactions`, `GET /api/v1/admin/dashboard/summary`, and all three `/api/v1/admin/exports/*.csv` endpoints.
  - List endpoints (`harvests`, `inventory/movements`, `transactions`) accept `halaman` (default `1`), `batas` (`1`–`1000`, default `20`), and `semua` (`boolean`, default `false`). When `semua=true`, `computePaginationBounds` returns all matching rows in a single page (`halaman: 1`, `total_halaman: 1`), capped at `MAX_UNPAGINATED_ROWS = 2000` (`400 TOO_MANY_ROWS` if exceeded, directing callers to pagination or CSV export).
- **Timestamps (`formatJakartaIsoTimestamp`):** All API timestamps (`waktu`, `waktu_dicatat`, `waktu_dibatalkan`, `dibuat_pada`, `diperbarui_pada`) and CSV timestamps serialize as `Asia/Jakarta` ISO 8601 strings (`YYYY-MM-DDTHH:mm:ss+07:00`).
- **Harvest-to-restock linkage (`id_referensi`):** `POST /api/v1/admin/inventory/movements` with `jenis = 'masuk'` accepts optional `id_referensi` (`^PN[0-9]+$`), validating harvest existence (`404 HARVEST_NOT_FOUND`), `todayJakarta >= tanggal_panen` (`400 VALIDATION_ERROR`), and cumulative `masuk` bounds against the harvest's `berat_kg` and `jumlah_ekor` (`409 HARVEST_RESTOCK_EXCEEDED`).
- **CSV seeding & exports:**
  - `npm run db:seed:product` (`src/services/seed-product.ts`) parses `data/sintetis/produk_toko.csv` via `parseCsvRecords` (`src/services/csv.ts`, which rejects reserved prototype keys `__proto__`, `prototype`, `constructor` and creates null-prototype row objects) and inserts the primary `'gurame-segar'` row when `products` is empty (`saldo_kg = 0.00`, `saldo_ekor = 0`, `url_foto = null`).
  - `npm run db:seed:synthetic` (`src/services/seed-synthetic.ts` + `src/scripts/seed-synthetic.ts`) loads and cross-validates all four synthetic CSV files (`data/sintetis/produk_toko.csv`, `panen.csv`, `transaksi.csv`, `mutasi_stok.csv`) with a 10 MiB file cap, strict `sumber_data = 'sintetis'` checks, `BigInt` rounding verification, calendar/offset ISO timestamp validation, `waktu_dibatalkan >= waktu_dicatat` checks, running stock-balance verification, and harvest-restock bounds before bulk-inserting in 1,000-row `UNNEST` batches.
    - **Idempotency & safety:** On non-reset runs, it pre-checks the database before reading CSVs from disk and skips if any operational row already exists (`existing_operational_data`) or if the admin has already saved live product settings (`existing_live_product`, `products.sumber_data !== 'sintetis'`). Inside the transaction, it acquires `pg_advisory_xact_lock(78342026)` and locks `products FOR UPDATE` first (matching live API lock ordering) before syncing sequences in a single `::bigint` `setval` query.
    - **Destructive reset guard (`--reset`):** Uses `TRUNCATE inventory_movements, transactions, harvests` and restores `products` from `produk_toko.csv`, preserving `users`. Fails closed unless `--force-production` is passed whenever `NODE_ENV` is not `development`/`test` or `DATABASE_URL` points to a non-local host.
    - **Container startup:** `deploy/api/Dockerfile` bundles `data/sintetis/*.csv` (excluding `metadata.json`), and `deploy/api/start.sh` executes `apps/api/dist/scripts/bootstrap.js` over a single `pg.Pool` (`migrate up`, optional `seedAdmin`, `AUTO_SEED_PRODUCT`, and opt-in `AUTO_SEED_SYNTHETIC=false`).
  - **UI `"Data contoh"` provenance indicators (`src/components/synthetic-data-indicator.tsx`):** `SyntheticDataBadge` and `SyntheticDataNotice` (`role="note"`) surface synthetic data clearly across `DashboardPage`, `ProductSettingsPage`, `InventoryPage`, `HarvestsPage`, `TransactionsPage` (using server-computed `mengandung_data_contoh` so paginated summaries warn even if synthetic rows appear on other pages), and `StorefrontPage` (which also disables the live WhatsApp CTA while `product.sumber_data === 'sintetis'`).
  - `/api/v1/admin/exports/transactions.csv`, `harvests.csv`, and `inventory-movements.csv` emit DS-aligned headers (`transaksi.csv`, `panen.csv`, `mutasi-stok.csv`) with UTF-8 BOM, RFC 4180 escaping, formula-injection sanitization on free text (keeping IDs, timestamps, and numbers unprefixed), and PostgreSQL cursor `SET LOCAL statement_timeout` protection (`30_000` ms default).

---

## Bundled stock forecast artifact (`apps/web/src/data/prediksi_stok_web.json`)

The admin dashboard integrates a static 28-day Random Forest stock forecast JSON exported by the DS team (`apps/web/src/data/prediksi_stok_web.json`) and loaded via `loadStockForecast()` (`apps/web/src/lib/ds-forecast.ts`):

- **Schema & safety validation (`parseStockForecast`):** Validates required metadata (`versi_format`, `sumber_data`, `label.hasil`, `label.data`), `YYYY-MM-DD` calendar dates (`tanggal_acuan`, `perkiraan_habis.tanggal`, weekly `mulai`/`selesai`), non-negative numeric metrics, unique positive integer week indices (`1..12`), valid weekly statuses (`aman | menipis | kurang`), and strict `https:` origin allowlisting on `tautan_rincian` (matching `VITE_DS_DASHBOARD_URL`, defaulting to `https://dasbor-gurami-mang-ujang.streamlit.app`, with no embedded credentials).
- **Display & fallback rules (`StockForecastCard`):** Rounds model figures without recalculating totals (`ekor` as whole integers, `kg` to 1 decimal, negative remaining stock shown as `Kurang ...`), displays the `keterangan` synthetic-data disclaimer, links to the 3 Streamlit views (`/` Buku penjualan 2026, `/pantau` Pantau stok, and `tautan_rincian`), and hides the card silently if the file is missing or fails validation.

---

## Verification

```sh
npm run format:check
npm run check
npm run test:db
```

- `apps/api/tests/db/ds-migration.test.ts` verifies upgrading a populated `006` schema cleanly through `009` without losing operational rows.
- `apps/api/tests/validation.test.ts`, `apps/api/tests/developer-http.test.ts`, and `apps/api/tests/*-http.test.ts` verify Indonesian field schemas, `semua=true` / `MAX_UNPAGINATED_ROWS`, `sumber_data` filters, and `DS_API_KEY` read-only enforcement.

---

- [Documentation hub](../README.md)
- [Admin authentication](authentication.md)
- [KPI dashboard & CSV exports](dashboard.md)
- [Data DS untuk Tim Full Stack](../requirements/Data%20DS%20untuk%20Tim%20Full%20Stack.md)
