# Aquaculture & Business KPI Dashboard + CSV Exports (Phase 7)

Phase 7 transforms `/dashboard` into an executive decision center (`DashboardPage` matching Wonder Design `03 Ringkasan`) and adds streamed UTF-8 BOM CSV bookkeeping exports with spreadsheet formula-injection protection across the Dashboard, mobile `Aksi Cepat`, and individual operational ledgers.

## Key files

| Workspace        | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@fullstack/api` | `src/db/pool.ts` (`streamPgCursor`), `src/validation/common.ts`, `src/validation/harvest.constants.ts`, `src/validation/dashboard.ts`, `src/services/csv.ts`, `src/repositories/dashboard.repository.ts`, `src/services/dashboard.service.ts`, `src/services/export.service.ts`, `src/controllers/dashboard.controller.ts`, `src/controllers/export.controller.ts`, `src/routes/dashboard.ts`, `src/routes/export.ts`, `src/repositories/transaction.repository.ts`, `src/repositories/harvest.repository.ts`, `src/repositories/inventory.repository.ts`, `src/app.ts`, `src/server.ts`      |
| `@fullstack/web` | `src/api/dashboard.ts`, `src/api/exports.ts`, `src/hooks/use-csv-export.ts`, `src/hooks/use-popover.ts`, `src/hooks/use-admin-product.ts`, `src/components/csv-export-menu.tsx`, `src/components/dashboard-charts.tsx`, `src/components/stock-forecast-card.tsx`, `src/components/synthetic-data-indicator.tsx`, `src/components/date-range-popover.tsx`, `src/components/admin-layout.tsx`, `src/pages/dashboard-page.tsx`, `src/pages/inventory-page.tsx`, `src/pages/harvests-page.tsx`, `src/pages/transactions-page.tsx`, `src/lib/ds-forecast.ts`, `src/lib/format.ts`, `src/index.css` |
| Tests            | `apps/api/tests/dashboard-http.test.ts`, `apps/api/tests/export-http.test.ts`, `apps/api/tests/db/dashboard.test.ts`, `apps/web/tests/dashboard-page.test.tsx`, `apps/web/tests/ds-forecast.test.ts`, `apps/web/tests/auth-pages.test.tsx`, `apps/web/tests/inventory-page.test.tsx`, `apps/web/tests/harvests-page.test.tsx`, `apps/web/tests/transactions-page.test.tsx`                                                                                                                                                                                                                    |

---

## Module relations & data flow

Phase 7 aggregates across all earlier operational domains without introducing new database tables:

```mermaid
flowchart LR
  P["products (Phase 2)"] --> DS["DashboardService"]
  T["transactions (Phase 5)"] --> DR["DashboardRepository (3 queries)"]
  H["harvests (Phase 4)"] --> DR
  M["inventory_movements (Phase 3)"] --> DR
  DR --> DS --> DC["GET /api/v1/admin/dashboard/summary"]
  DC --> DP["DashboardPage (/dashboard)"]
  FJ["apps/web/src/data/prediksi_stok_web.json"] --> DSF["ds-forecast.ts"] --> SFC["StockForecastCard"] --> DP
  DP -- "sets dashboardPeriod" --> CTX["AdminProductContext"]
  CTX --> AL["AdminLayout Header CsvExportMenu & Mobile ActionSheet"]
  T & H & M -- "streamPgCursor (500-row FETCH)" --> ES["ExportService + CsvService"] --> EC["GET /api/v1/admin/exports/*.csv"]
  EC --> DP & INV["InventoryPage"] & HAR["HarvestsPage"] & TX["TransactionsPage"]
```

- **Database read aggregation:** `DashboardRepository.getSummaryAggregates` reads `products` (via `ProductRepository`), `transactions` (`status = 'selesai'`), `inventory_movements` (`jenis IN ('kematian', 'masuk')` using `Asia/Jakarta` calendar boundaries), and `harvests` (`tanggal_panen`), optionally filtered by `sumber_data`.
- **Shared shell context:** `DashboardPage` syncs its active `{ tanggal_mulai, tanggal_akhir }` period to `AdminProductContext.dashboardPeriod` (`src/hooks/use-admin-product.ts`) so desktop header `CsvExportMenu` and mobile `ActionSheet` (`AdminLayout`) export the matching dashboard period while `/dashboard` is active.
- **Filter-parity exports:** Each operational module (`TransactionsPage`, `InventoryPage`, `HarvestsPage`) shares its SQL `WHERE` builder (`buildTransactionWhereClause`, `buildMovementWhereClause`, `buildHarvestWhereClause`) between paginated `list*` queries and `streamForExport`, guaranteeing 1:1 parity between on-screen tables and downloaded CSV files.
- **Shared popover infrastructure:** `usePopover` (`src/hooks/use-popover.ts`) centralizes native `popover="auto"` detection, conditional `@oddbird/popover-polyfill` loading, `Escape`/outside-click fallbacks, and trigger focus restoration across `CsvExportMenu` and `DateRangePopover`.

---

## API contract

All routes mount via `createAdminRouter` (`express-rate-limit`, `requireAdminAuth` accepting Admin Bearer JWT or read-only `DS_API_KEY`, `requireCsrf`, `Cache-Control: no-store`), and [app.ts](../../apps/api/src/app.ts) sets `X-Content-Type-Options: nosniff` globally.

### 1. Executive KPI summary — `GET /api/v1/admin/dashboard/summary`

Query parameters: `tanggal_mulai?` (`YYYY-MM-DD`), `tanggal_akhir?` (`YYYY-MM-DD`), `sumber_data?` (`sintetis | asli | sistem`).

- Defaults to the last 7 days in `Asia/Jakarta` when omitted.
- Validates `>= 1970-01-01` (`MIN_DASHBOARD_DATE`), `<= today` in `Asia/Jakarta` (`validatePastOrTodayJakartaDate`), `tanggal_mulai <= tanggal_akhir` (`validateDateRange`), and a maximum span of `1827` days / 5 years (`MAX_DASHBOARD_SPAN_DAYS`) in both Joi (`dashboardSummaryQuerySchema`) and `DashboardService.resolvePeriodBounds` (`400 VALIDATION_ERROR`).
- Executes **3 single-scan PostgreSQL queries** in parallel (`GROUPING SETS ((metode_pengambilan), (tanggal_transaksi))` on `transactions`, `FILTER (WHERE jenis = ...)` on `inventory_movements`, and a single aggregate scan on `harvests`):
  - **`periode`**: `{ tanggal_mulai, tanggal_akhir, granularitas_seri: 'hari' | 'minggu' | 'bulan' }`.
  - **`ringkasan_stok`**: Live `saldo_kg`, `saldo_ekor`, `batas_stok_menipis_kg`, `stok_menipis` (`saldo_kg <= batas_stok_menipis_kg`), and `harga_per_kg_rp`.
  - **`penjualan`**: Aggregates strictly from `status = 'selesai'` transactions (`jumlah_selesai`, `total_rp`, `total_berat_kg`, `total_ekor`, `BigInt`-rounded `rata_harga_per_kg_rp`), `rincian_metode_pengambilan` (`Ambil di Lokasi`, `COD`, `Diantar` with largest-remainder count percentages), and `seri_kas_masuk` auto-bucketed in $O(D)$ by span length (`≤ 14` days → `hari`, `15–90` days → `minggu`, `> 90` days → `bulan` using safe integer/UTC-year iteration).
  - **`kematian`**: Aggregates `inventory_movements` (`jenis = 'kematian'`) using `Asia/Jakarta` day boundaries (`jumlah_kejadian`, `berat_kg`, `jumlah_ekor`, and `BigInt`-rounded `estimasi_kerugian_rp = berat_kg × harga_per_kg_rp`).
  - **`panen_vs_stok_masuk`**: Side-by-side comparison of pond harvests (`harvests.tanggal_panen`) against manual stock additions (`inventory_movements` `jenis = 'masuk'` in `Asia/Jakarta` day boundaries).
  - **`mengandung_data_contoh`**: Boolean flag indicating whether the returned metrics include synthetic demo rows (`sumber_data = 'sintetis'`). On unfiltered queries (`sumber_data` omitted), it checks the aggregated tables (using `BOOL_OR` on the pickup-method grouping bucket only), `products.sumber_data === 'sintetis'`, and whether any synthetic stock movement exists when live stock is positive; when `sumber_data` is explicitly filtered, it avoids per-row `BOOL_OR` scans and returns `true` only when `sumber_data === 'sintetis'` with matching rows or synthetic product metadata.

### 2. Streamed accountant-ready CSV exports — `/api/v1/admin/exports/*.csv`

- `GET /api/v1/admin/exports/transactions.csv?tanggal_mulai&tanggal_akhir&metode_pengambilan&status&sumber_data`
  - Headers: `id_transaksi,tanggal_transaksi,waktu_dicatat,nama_pembeli,berat_kg,jumlah_ekor,harga_per_kg_rp,total_rp,metode_pengambilan,status,alasan_pembatalan,waktu_dibatalkan,catatan,sumber_data`
- `GET /api/v1/admin/exports/harvests.csv?tanggal_mulai&tanggal_akhir&kolam&sumber_data` (`kolam` capped at `MAX_POND_LOCATION_LENGTH = 120`)
  - Headers: `id_panen,tanggal_panen,kolam,jumlah_ekor,berat_kg,catatan,sumber_data`
- `GET /api/v1/admin/exports/inventory-movements.csv?jenis&tanggal_mulai&tanggal_akhir&sumber_data`
  - Headers: `id_mutasi,waktu,jenis,perubahan_kg,perubahan_ekor,saldo_kg,saldo_ekor,id_referensi,keterangan,admin,sumber_data`

Streaming & security guarantees:

- **PostgreSQL cursor streaming (`streamPgCursor`):** Opens a `BEGIN READ ONLY` transaction with `SET LOCAL statement_timeout = 30000` (default) and `NO SCROLL CURSOR` fetching `500` rows per batch. `createCsvChunkStream` pulls the first batch before yielding so initial query/connection errors return JSON `500` rather than truncated `200` CSV headers, and `sendCsvStream` writes chunks to Express `res.write(...)` with abort-aware `waitForDrain` backpressure plus idempotent `closeIterator` cleanup if the HTTP client disconnects early.
- **Headers & CORS:** Sets `Content-Type: text/csv; charset=utf-8`, sanitized `Content-Disposition: attachment; filename="..."` (exposed via CORS `exposedHeaders`), `X-Content-Type-Options: nosniff`, and `Cache-Control: no-store`.
- **Excel/Sheets safety:** Prepends UTF-8 BOM `\uFEFF`, formats RFC 4180 comma quoting (`"` → `""`), keeps numeric columns, business IDs, and Jakarta ISO timestamps unprefixed, and neutralizes spreadsheet formula-injection prefixes (`/^[ \t\r\n]*[=+\-@\t\r]/`) on free-text columns by prepending `'`.

---

## Frontend UI

- **`/dashboard` (`DashboardPage`):**
  - Period selector (`Hari Ini`, `7 Hari`, `30 Hari`, `Bulan Ini`, `Kustom`) syncing `todayYmd` across midnight, enforcing `MIN_DASHBOARD_DATE` (`1970-01-01`) and `MAX_DASHBOARD_SPAN_DAYS` (`1827` days), and tracking `resolvedSummary` together with its `subtitle` so failed preset switches never desynchronize displayed cards and chart subtitles.
  - Synthetic data transparency: renders `SyntheticDataBadge` (`Data contoh`) beside the page heading and a `SyntheticDataNotice` (`role="note"`) banner whenever `summary?.mengandung_data_contoh` or `product?.sumber_data === 'sintetis'` is true.
  - Responsive `Alert` banners (`flex-col sm:flex-row`) for fetch retries and low-stock warnings (`<= batas_stok_menipis_kg`).
  - 4 KPI cards (**Total Kas Masuk**, **Ikan Terjual**, **Stok Siap Jual Saat Ini**, **Kematian Ikan (Kerugian)**), `PickupMethodCard`, `HarvestVsRestockCard`, and 4 Pond-Side quick action buttons (`Catat Ikan Mati` disabled at zero stock, falling back to `AdminProductContext` while summary loads).
  - **`CashInflowTrendCard` (`dashboard-charts.tsx`):** Accessible `<button type="button">` trend bars (`min-w-11`, `aria-pressed`) with interactive tap/focus `aria-live="polite"` readout and an `sr-only` semantic `<table>` alternative.
  - **`StockForecastCard` (`stock-forecast-card.tsx`):** Placed below the charts row and above the 4 quick actions; loads `apps/web/src/data/prediksi_stok_web.json` via memoized `loadStockForecast()` (`src/lib/ds-forecast.ts`), displays `label.hasil` (e.g. `Hasil model`), `label.data` (e.g. `Data contoh s.d. <tanggal>`), and the `keterangan` disclaimer footnote, renders rounded model figures without recalculating (`ekor` without decimals, `kg` with 1 decimal, negative stock shown as `Kurang ...`), includes weekly status labels (`Aman`, `Menipis`, `Kurang`), links to the 3 Streamlit DS dashboard views (`Buku penjualan 2026`, `Pantau stok`, `Rincian perkiraan`, origin-allowlisted against `VITE_DS_DASHBOARD_URL`), and hides automatically if the file is absent or invalid.
- **CSV Menus & Client Download (`AdminLayout`, `CsvExportMenu`, `api/exports.ts`):**
  - Desktop top-right header renders `CsvExportMenu` (`data-align="end"`, passing `tanggal_mulai`/`tanggal_akhir`, restoring focus to trigger on download) only on `/dashboard` (per Wonder `03 Ringkasan Desktop`).
  - Mobile renders CSV buttons strictly inside `"Aksi Cepat"` `ActionSheet` (`<h2>Unduh CSV</h2>`, closing the sheet on successful export, per Wonder `03 Aksi Cepat Mobile`).
  - Operational sub-pages (`/dashboard/transactions`, `/dashboard/inventory`, `/dashboard/harvests`) expose contextual CSV download buttons passing their active filters (kept outside `<search>` on `HarvestsPage`).
  - `downloadCsvExport` uses a `60_000` ms timeout and defers `URL.revokeObjectURL` (`1000` ms) to avoid premature blob revocation in WebKit/Safari.

---

## Verification

```sh
npm run format
npm run check
npm run test:db
```

---

- [Documentation hub](../README.md)
- [Pond-side admin shell](admin-shell.md)
- [Sellable inventory ledger](inventory.md)
- [Pond harvest operational notes](harvests.md)
- [Sales transactions](transactions.md)
- [Technical debt](../tech-debt.md)
