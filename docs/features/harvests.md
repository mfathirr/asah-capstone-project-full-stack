# Pond Harvest Operational Notes (Phase 4)

Pond harvest logs (`harvests`) record operational pond harvests (`id_panen`, `tanggal_panen`, `jumlah_ekor`, `berat_kg`, `kolam`, and sorting/condition `catatan`) completely decoupled from sellable inventory (`products` and `inventory_movements`).

## Key files

| Workspace        | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@fullstack/api` | `src/db/migrations/1795132800004_harvests.ts`, `1795132800006_align_domain_schema.ts`, `1795132800008_ds_column_alignment.ts`, `src/db/pool.ts`, `src/validation/harvest.ts`, `src/validation/harvest.constants.ts`, `src/validation/common.ts`, `src/middleware/admin-router.ts`, `src/repositories/harvest.repository.ts`, `src/repositories/repository-utils.ts`, `src/services/harvest.service.ts`, `src/controllers/harvest.controller.ts`, `src/routes/harvest.ts` |
| `@fullstack/web` | `src/api/harvest.ts`, `src/api/exports.ts`, `src/api/error.ts`, `src/hooks/use-csv-export.ts`, `src/hooks/use-popover.ts`, `src/components/date-range-popover.tsx`, `src/components/harvest-dialogs.tsx`, `src/pages/harvests-page.tsx`, `src/components/inventory-dialog.tsx`, `src/pages/inventory-page.tsx`, `src/lib/format.ts`                                                                                                                                      |
| Tests            | `apps/api/tests/harvest-http.test.ts`, `apps/api/tests/db/harvest.test.ts`, `apps/web/tests/harvests-page.test.tsx`, `apps/web/tests/inventory-page.test.tsx`                                                                                                                                                                                                                                                                                                            |

---

## Database schema (`harvests`)

Migration `1795132800004_harvests.ts` creates the standalone `harvests` table, and migrations `1795132800006` / `1795132800008` add `id_panen`, `sumber_data`, and Indonesian DS column names:

| Column          | Type            | Constraints & purpose                                                             |
| --------------- | --------------- | --------------------------------------------------------------------------------- |
| `id`            | `uuid`          | Primary key                                                                       |
| `id_panen`      | `text`          | `NOT NULL UNIQUE` sequential business code (`PN001+` via `harvest_code_seq`)      |
| `tanggal_panen` | `date`          | `NOT NULL` (`YYYY-MM-DD`, validated `<= today` WIB)                               |
| `jumlah_ekor`   | `integer`       | `NOT NULL CHECK (jumlah_ekor > 0)`                                                |
| `berat_kg`      | `numeric(10,2)` | `NOT NULL CHECK (berat_kg > 0)`                                                   |
| `kolam`         | `text`          | `NOT NULL DEFAULT '' CHECK (length <= 120)`                                       |
| `catatan`       | `text`          | `NOT NULL DEFAULT '' CHECK (length <= 1000)`                                      |
| `sumber_data`   | `text`          | `NOT NULL DEFAULT 'sistem' CHECK (sumber_data IN ('sintetis', 'asli', 'sistem'))` |
| `created_by`    | `uuid`          | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT`                                |
| `updated_by`    | `uuid`          | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT`                                |
| `created_at`    | `timestamptz`   | `DEFAULT now()`                                                                   |
| `updated_at`    | `timestamptz`   | `DEFAULT now()`                                                                   |

An index on `(tanggal_panen DESC, created_at DESC, id DESC)` (`harvests_tanggal_panen_created_idx`) orders harvest logs consistently across pagination, and a `GIN (kolam gin_trgm_ops)` index (`harvests_kolam_trgm_idx`) is created when `pg_trgm` is available.

---

## API contract (`/api/v1/admin/harvests`)

All endpoints enforce `createAdminRouter` (`express-rate-limit` defaulting to `120` requests/minute returning `429 RATE_LIMITED`, `requireAdminAuth` — accepting Admin Bearer JWT or read-only `DS_API_KEY` on `GET` — `requireCsrf`, and `Cache-Control: no-store`). None of these endpoints modify `products` or `inventory_movements`.

- **`POST /api/v1/admin/harvests`**: Validates `{ tanggal_panen, jumlah_ekor, berat_kg, kolam?, catatan? }` (rejects future dates relative to `Asia/Jakarta` today and weights with `> 2` decimal places). Sets `created_by`, `updated_by`, and `sumber_data = 'sistem'`, returning `201` with `{ data: { panen, message } }`.
- **`GET /api/v1/admin/harvests`**: Single-CTE query ordered by `tanggal_panen DESC, created_at DESC, id DESC`, supporting `tanggal_mulai`, `tanggal_akhir`, `kolam` (case-insensitive `ILIKE` with wildcard escaping), `sumber_data`, `halaman` (default `1`, clamped to `total_halaman`), `batas` (default `20`, max `1000`), and `semua` (`boolean`, max `2000` rows or `400 TOO_MANY_ROWS`). Returns `200` with `{ data: { panen, ringkasan: { total_berat_kg, total_ekor }, paginasi, mengandung_data_contoh } }` (`mengandung_data_contoh` covers all matching pages so period summaries warn accurately).
- **`PUT /api/v1/admin/harvests/:id`**: Updates an existing harvest record and `updated_by` (`404 HARVEST_NOT_FOUND` if missing). Returns `200` with `{ data: { panen, message } }`.
- **`DELETE /api/v1/admin/harvests/:id`**: Deletes a harvest record (`404 HARVEST_NOT_FOUND` if missing). Returns `200` with `{ data: { id_terhapus, message } }`.

---

## Frontend UI (`/dashboard/harvests` & Restock shortcut)

`HarvestsPage` (`apps/web/src/pages/harvests-page.tsx`) implements Wonder Design (`05 Panen` and `05 Panen Ke Stok`):

- **Decoupled banner & quick-entry form:** Displays the informational `Alert`, followed by **Catat Panen Baru** (`Tanggal Panen` defaulting to today WIB and syncing across midnight, `Jumlah Ikan Dipanen`, `Total Berat Panen` with live `~X,XX ekor/kg` estimate, optional `Lokasi / Nama Kolam`, and `Catatan Panen / Sortir`).
- **Period summary, filters & CSV export (`Riwayat Panen`):** Defaults to **Bulan Ini** (`Asia/Jakarta` calendar month), displaying period totals (`ekor • kg`), a `<div role="search" aria-label="Filter riwayat panen">` landmark enclosing the shared `DateRangePopover` (`usePopover`, `popover="auto"`, conditional `@oddbird/popover-polyfill`, and CSS Anchor Positioning `@supports` fallbacks) and debounced `Lokasi / Kolam` input with a `44px` clear button, plus an adjacent **CSV** (`aria-label="Unduh CSV riwayat panen"`) export button outside the search landmark calling `GET /api/v1/admin/exports/harvests.csv` via `HarvestRepository.streamForExport` (`buildHarvestWhereClause` parity).
- **Edit, Delete & Manual Restock shortcut:** Displays a `SyntheticDataNotice` banner when `mengandung_data_contoh` is true and per-row `Data contoh` badges on synthetic entries. Each desktop row (showing `id_panen` and `min-h-12` action buttons in a single captioned table) and mobile `< lg` `divide-y` card renders **Buka Form Stok Jual** (navigating to `/dashboard/inventory?action=masuk&idReferensi=...&notes=...&harvestWeight=...&harvestFish=...` with `state: { returnTo: '/dashboard/harvests' }` so `InventoryDialog` pre-fills `id_referensi` and origin note, displays the harvest reference `Alert`, and returns to `/dashboard/harvests` if closed/cancelled), plus **Edit** (`EditHarvestDialog`) and **Hapus** (`DeleteHarvestDialog`) `ActionSheet` dialogs with `.sr-only` row labels (`PN001 (...)`), `skipFetchKeyRef` clamped-page deduplication, and `window.requestAnimationFrame` focus restoration to `#harvest-history-heading` after deletion.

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
- [Sellable inventory ledger](inventory.md)
- [Technical debt](../tech-debt.md)
