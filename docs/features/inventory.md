# Sellable Inventory Ledger & Adjustments (Phase 3)

Sellable inventory lets Admins explicitly control ready-to-sell Gurame stock (`saldo_kg` and `saldo_ekor`) through manual stock additions (`masuk`), fish death records (`kematian`), and stock reconciliations (`koreksi`), backed by an immutable `inventory_movements` ledger.

## Key files

| Workspace        | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@fullstack/api` | `src/db/migrations/1795132800003_inventory_movements.ts`, `1795132800006_align_domain_schema.ts`, `1795132800008_ds_column_alignment.ts`, `src/db/pool.ts`, `src/validation/inventory.ts`, `src/validation/common.ts`, `src/middleware/admin-router.ts`, `src/repositories/inventory.repository.ts`, `src/repositories/repository-utils.ts`, `src/services/inventory.service.ts`, `src/controllers/inventory.controller.ts`, `src/routes/inventory.ts` |
| `@fullstack/web` | `src/api/inventory.ts`, `src/api/exports.ts`, `src/api/error.ts`, `src/hooks/use-csv-export.ts`, `src/hooks/use-popover.ts`, `src/components/date-range-popover.tsx`, `src/components/inventory-dialog.tsx`, `src/pages/inventory-page.tsx`, `src/lib/format.ts`, `src/components/admin-layout.tsx`, `src/pages/dashboard-page.tsx`                                                                                                                    |
| Tests            | `apps/api/tests/inventory-http.test.ts`, `apps/api/tests/db/inventory.test.ts`, `apps/web/tests/inventory-page.test.tsx`                                                                                                                                                                                                                                                                                                                               |

---

## Database schema (`inventory_movements`)

Migration `1795132800003_inventory_movements.ts` creates the append-only `inventory_movements` table, and migrations `1795132800006` / `1795132800008` align codes, enums, and Indonesian column names:

| Column           | Type            | Constraints & purpose                                                                                                                                 |
| ---------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`             | `uuid`          | Primary key                                                                                                                                           |
| `id_mutasi`      | `text`          | `NOT NULL UNIQUE` sequential business code (`MS0001+` via `inventory_movement_code_seq`)                                                              |
| `product_id`     | `uuid`          | `NOT NULL REFERENCES products(id) ON DELETE RESTRICT` (exposed as `id_produk` in API)                                                                 |
| `transaction_id` | `uuid`          | Validated FK → `transactions(id) ON DELETE RESTRICT` (exposed as `id_transaksi_ref` in API); `NOT NULL` iff `jenis IN ('terjual', 'batal_transaksi')` |
| `id_referensi`   | `text`          | Nullable reference code (`<= 64` chars): `TRX...` for `terjual`/`batal_transaksi` (required), or optional `PN...` harvest code for `masuk`            |
| `jenis`          | `text`          | `masuk`, `kematian`, `koreksi`, `terjual`, or `batal_transaksi`                                                                                       |
| `perubahan_kg`   | `numeric(10,2)` | Signed weight change (`+` for `masuk`/`batal_transaksi`, `-` for `kematian`/`terjual`, non-zero signed for `koreksi`)                                 |
| `perubahan_ekor` | `integer`       | Signed headcount change matching `jenis` direction rules                                                                                              |
| `saldo_kg`       | `numeric(10,2)` | Post-movement `products.saldo_kg` snapshot (`>= 0`)                                                                                                   |
| `saldo_ekor`     | `integer`       | Post-movement `products.saldo_ekor` snapshot (`>= 0`)                                                                                                 |
| `keterangan`     | `text`          | `DEFAULT ''`, up to `500` characters                                                                                                                  |
| `created_by`     | `uuid`          | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` (exposed as `dibuat_oleh` in API)                                                                  |
| `admin`          | `text`          | `NOT NULL DEFAULT ''` snapshot of the operator's name (`users.name`)                                                                                  |
| `sumber_data`    | `text`          | `NOT NULL DEFAULT 'sistem' CHECK (sumber_data IN ('sintetis', 'asli', 'sistem'))`                                                                     |
| `waktu`          | `timestamptz`   | `DEFAULT now()` (serialized as `Asia/Jakarta` ISO 8601 `+07:00`)                                                                                      |

Indexes on `(product_id, waktu DESC, id DESC)` (`inventory_movements_product_waktu_idx`) and `(product_id, jenis, waktu DESC, id DESC)` (`inventory_movements_jenis_waktu_idx`) support fast paginated filtering, and `inventory_movements_transaction_reason_uidx` on `(transaction_id, reason) WHERE transaction_id IS NOT NULL` alongside `inventory_movements_transaction_reason_chk` ensures each sale transaction records at most one `'terjual'` movement and one `'batal_transaksi'` movement (each with non-blank `id_referensi`).

### Cross-module reuse

- `InventoryRepository.insertMovementAndUpdateStock` and `InventoryService.recordMovement` share transactional balance updates across manual ledger actions and [Sales transactions](transactions.md).
- `InventoryRepository.streamForExport` shares `buildMovementWhereClause` with `listByProduct` so [KPI dashboard & CSV exports](dashboard.md) (`inventory-movements.csv`) matches on-screen ledger filters.
- `InventoryDialog` (`apps/web/src/components/inventory-dialog.tsx`) is reused inline by `TransactionsPage` when a sale entry triggers an insufficient-stock adjustment (**Tambah Stok** / **Koreksi Stok**).

---

## Concurrency & precision guarantees

- **Row-level locking (`SELECT ... FOR UPDATE`):** `InventoryService.recordMovement` uses `transaction(pool, ...)` (`src/db/pool.ts`) to open a PostgreSQL transaction, lock the primary `products` row (`findPrimaryAdminForUpdate()`), validate optional `id_referensi` harvest bounds (`findByCodeForUpdate`), validate non-negative balances, update `products.saldo_kg` and `products.saldo_ekor`, and insert the `inventory_movements` row (`sumber_data = 'sistem'`, `admin = users.name`) before `COMMIT` (rolling back safely on error).
- **Exact hundredths arithmetic:** Both backend (`toWeightHundredths`) and frontend (`parseDecimalToHundredths`, `numberToHundredths`) compute weight deltas in integer hundredths, and both Joi (`validateMaxTwoDecimals`) and UI validation (`hasMoreThanTwoDecimals`) reject inputs with more than 2 decimal places instead of silently rounding.
- **Insufficient stock guard:** Any deduction that would push `saldo_kg < 0` or `saldo_ekor < 0` rolls back cleanly and throws `409 INSUFFICIENT_INVENTORY` with the remaining stock balance in Bahasa Indonesia.

---

## API contract (`/api/v1/admin/inventory`)

All endpoints enforce `createAdminRouter` (`express-rate-limit` defaulting to `120` requests/minute returning `429 RATE_LIMITED`, `requireAdminAuth` — accepting Admin Bearer JWT or read-only `DS_API_KEY` on `GET` — `requireCsrf`, and `Cache-Control: no-store`).

### 1. Record manual movement — `POST /api/v1/admin/inventory/movements`

- `masuk`: `{ jenis: 'masuk', berat_kg (> 0), jumlah_ekor (int > 0), id_referensi? (<= 64 chars), keterangan? }`
  - When `id_referensi` is supplied, validates `^PN[0-9]+$` (`400 VALIDATION_ERROR`), checks that the harvest exists (`404 HARVEST_NOT_FOUND`), ensures `todayJakarta >= harvest.tanggal_panen` (`400 VALIDATION_ERROR`), and verifies cumulative `masuk` entries for that `id_referensi` do not exceed the harvest's `berat_kg` or `jumlah_ekor` (`409 HARVEST_RESTOCK_EXCEEDED`).
- `kematian`: `{ jenis: 'kematian', berat_kg (> 0), jumlah_ekor (int > 0), keterangan? }` (converted to negative deltas on the server)
- `koreksi`: `{ jenis: 'koreksi', perubahan_kg, perubahan_ekor, keterangan }` (at least one delta must be non-zero; `keterangan` is mandatory, up to `500` characters)

Returns `201` with `{ data: { produk, mutasi, message } }`.

### 2. List movement ledger — `GET /api/v1/admin/inventory/movements`

Query parameters: `jenis?`, `tanggal_mulai?` (`YYYY-MM-DD`), `tanggal_akhir?` (`YYYY-MM-DD`), `sumber_data?` (`sintetis | asli | sistem`), `halaman` (default `1`), `batas` (default `20`, max `1000`), `semua` (`boolean`, default `false`, max `2000` rows or `400 TOO_MANY_ROWS`).

- Date filters (`tanggal_mulai` and `tanggal_akhir`) are evaluated against `Asia/Jakarta` (`UTC+7`) calendar day boundaries.
- Returns `200` with `{ data: { mutasi_stok, paginasi: { halaman, batas, total, total_halaman }, mengandung_data_contoh } }` (`mengandung_data_contoh` reports whether any row across the full filtered set has `sumber_data = 'sintetis'`).

---

## Frontend UI (`/dashboard/inventory`)

`InventoryPage` (`apps/web/src/pages/inventory-page.tsx`) implements Wonder Design (`04 Stok Desktop/Mobile Terang/Gelap`):

- **Summary cards & alerts:** Displays **Berat Siap Jual**, **Jumlah Ikan Hidup**, and **Rata-rata Aktual** (`— kg/ekor` with product reference when `0`), plus a low-stock warning `Alert` whenever `saldo_kg <= batas_stok_menipis_kg`. **Catat Ikan Mati** (and `?action=kematian`) is disabled whenever `saldo_kg <= 0 || saldo_ekor <= 0`.
- **Responsive action dialogs (`InventoryDialog`):** Native `<dialog>` modals/sheets (`ActionSheet`) for **Tambah Stok Jual** (including optional `id_referensi` input e.g. `PN001`), **Catat Ikan Mati** (with a one-tap `rata_ikan_per_kg` weight estimator), and **Koreksi Stok** (with `aria-pressed` segmented mode controls for **Target Stok Aktual** and **Penyesuaian (+/-)** plus mandatory reconciliation notes). Dialogs focus the primary input via `autoFocus`, prevent dismissal (`dismissible={!submitting}`) while saving (`ActionSheet` also resets `dialog.returnValue = ''` and guards `showModal()` when `!dismissible`), normalize `.` to `,` on blur and submit (`normalizeDecimalDisplay`), guard live previews against invalid signs, call `reload()` on `409 INSUFFICIENT_INVENTORY` so stale stock snapshots refresh, display an optional harvest reference banner when opened from `/dashboard/harvests` (`?action=masuk&idReferensi=...`), and return to `location.state.returnTo` (`/dashboard/harvests`) when closed or cancelled without saving.
- **Live shell sync & quick actions:** Successful mutations call `setProduct(result.produk)` on `useAdminProduct()` so the header stock pill updates instantaneously. Mobile `"Aksi Cepat"` shortcuts link directly via `/dashboard/inventory?action=masuk|kematian|koreksi`.
- **Ledger & CSV export:** Filterable by `jenis` and a shared `Asia/Jakarta` `DateRangePopover` (`usePopover`, `popover="auto"`, conditional `@oddbird/popover-polyfill`, and `@supports` CSS Anchor Positioning fallback) with presets and custom range validation, paired with a contextual **Unduh CSV** toolbar button calling `GET /api/v1/admin/exports/inventory-movements.csv` with the active filters. Displays a `SyntheticDataNotice` banner when `mengandung_data_contoh` is true and per-row `Data contoh` badges on synthetic entries. Renders a keyboard-scrollable table (`id_mutasi`, timestamp, `jenis`, deltas, balance snapshots, `id_referensi` + `keterangan`, and `admin`, with `tabIndex={0}`, `role="region"`, `scope="col"`, `[overflow-wrap:anywhere]`) at `lg:` and stacked record cards below `lg:` with 20-row pagination (using `skipFetchKeyRef` to avoid duplicate re-fetches when clamped `paginasi.halaman` differs from requested `page`), without an extra legend chip strip below the table.

---

## Verification

```sh
npm run format
npm run check
npm run test:db
```

---

- [Documentation hub](../README.md)
- [KPI dashboard & CSV exports](dashboard.md)
- [Sales transactions](transactions.md)
- [Technical debt](../tech-debt.md)
