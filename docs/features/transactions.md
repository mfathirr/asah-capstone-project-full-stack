# Sales Transactions, Atomic Stock Deduction, Void & WA Receipt (Phase 5)

Sales transactions (`transactions`) record completed off-site Gurame sales (`id_transaksi`, `tanggal_transaksi`, `jumlah_ekor`, `berat_kg`, `harga_per_kg_rp`, server-computed `total_rp`, `metode_pengambilan`, `nama_pembeli`, and `catatan`), atomically deduct sellable stock via `inventory_movements` (`jenis = 'terjual'`), support safe mistake recovery via **Void** (`status = 'dibatalkan'` + `'batal_transaksi'` stock restoration), and format 1-click Bahasa Indonesia WhatsApp receipts.

## Key files

| Workspace        | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@fullstack/api` | `src/db/migrations/1795132800005_transactions.ts`, `1795132800006_align_domain_schema.ts`, `1795132800008_ds_column_alignment.ts`, `src/db/pool.ts`, `src/validation/transaction.ts`, `src/validation/common.ts`, `src/middleware/error-handler.ts`, `src/middleware/admin-router.ts`, `src/repositories/transaction.repository.ts`, `src/repositories/product.repository.ts`, `src/repositories/inventory.repository.ts`, `src/repositories/repository-utils.ts`, `src/services/transaction.service.ts`, `src/controllers/transaction.controller.ts`, `src/routes/transaction.ts`, `src/app.ts`, `src/server.ts` |
| `@fullstack/web` | `src/api/transaction.ts`, `src/api/exports.ts`, `src/api/error.ts`, `src/hooks/use-csv-export.ts`, `src/hooks/use-popover.ts`, `src/components/transaction-form.tsx`, `src/components/transaction-dialogs.tsx`, `src/pages/transactions-page.tsx`, `src/components/inventory-dialog.tsx`, `src/components/date-range-popover.tsx`, `src/components/ui/button.tsx`, `src/lib/format.ts`, `src/app.tsx`, `src/components/admin-layout.tsx`, `src/index.css`                                                                                                                                                         |
| Tests            | `apps/api/tests/transaction-http.test.ts`, `apps/api/tests/db/transaction.test.ts`, `apps/web/tests/transactions-page.test.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

---

## Database schema & ledger relations

Migration `1795132800005_transactions.ts` creates the `transactions` table and links `inventory_movements.transaction_id`, while `1795132800006` and `1795132800008` add `id_transaksi`, Indonesian enums, `sumber_data`, and Indonesian DS column names:

### `transactions`

| Column               | Type            | Constraints & purpose                                                                                                   |
| -------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `id`                 | `uuid`          | Primary key                                                                                                             |
| `id_transaksi`       | `text`          | `NOT NULL UNIQUE` sequential business code (`TRX0001+` via `transaction_code_seq`)                                      |
| `product_id`         | `uuid`          | `NOT NULL REFERENCES products(id) ON DELETE RESTRICT` (exposed as `id_produk` in API)                                   |
| `tanggal_transaksi`  | `date`          | `NOT NULL` (`YYYY-MM-DD`, validated `<= today` WIB)                                                                     |
| `jumlah_ekor`        | `integer`       | `NOT NULL CHECK (jumlah_ekor > 0)`                                                                                      |
| `berat_kg`           | `numeric(10,2)` | `NOT NULL CHECK (berat_kg > 0)`                                                                                         |
| `harga_per_kg_rp`    | `bigint`        | `NOT NULL CHECK (harga_per_kg_rp > 0)`                                                                                  |
| `total_rp`           | `bigint`        | `NOT NULL CHECK (total_rp >= 0)` (server-computed)                                                                      |
| `metode_pengambilan` | `text`          | `NOT NULL CHECK (metode_pengambilan IN ('lokasi', 'cod', 'antar'))`                                                     |
| `nama_pembeli`       | `text`          | `NOT NULL DEFAULT '' CHECK (length(nama_pembeli) <= 120)`                                                               |
| `catatan`            | `text`          | `NOT NULL DEFAULT '' CHECK (length(catatan) <= 1000)`                                                                   |
| `status`             | `text`          | `NOT NULL DEFAULT 'selesai' CHECK (status IN ('selesai', 'dibatalkan'))`                                                |
| `alasan_pembatalan`  | `text`          | Nullable when `selesai`; `NOT NULL`, non-blank (`length(btrim(alasan_pembatalan)) > 0`), and `<= 500` when `dibatalkan` |
| `waktu_dibatalkan`   | `timestamptz`   | Null when `selesai`; `NOT NULL` when `dibatalkan`                                                                       |
| `voided_by`          | `uuid`          | `REFERENCES users(id) ON DELETE RESTRICT`; null when `selesai`, `NOT NULL` when `dibatalkan` (`dibatalkan_oleh` in API) |
| `created_by`         | `uuid`          | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` (`dibuat_oleh` in API)                                               |
| `sumber_data`        | `text`          | `NOT NULL DEFAULT 'sistem' CHECK (sumber_data IN ('sintetis', 'asli', 'sistem'))`                                       |
| `waktu_dicatat`      | `timestamptz`   | `DEFAULT now()`                                                                                                         |

Indexes on `(tanggal_transaksi DESC, waktu_dicatat DESC, id DESC)` (`transactions_tanggal_transaksi_waktu_idx`) and `(status, tanggal_transaksi DESC, waktu_dicatat DESC, id DESC)` (`transactions_status_tanggal_idx`) support period/status filtering and stable pagination.

### Relations to `products` & `inventory_movements`

- **Foreign key (`inventory_movements_transaction_id_fkey`):** Links `inventory_movements.transaction_id` to `transactions(id) ON DELETE RESTRICT` (validated via `VALIDATE CONSTRAINT` in `1795132800006_align_domain_schema.ts`).
- **Reason/link check (`inventory_movements_transaction_reason_chk`):** Enforces that `transaction_id IS NOT NULL` and `id_referensi` is non-blank when `jenis IN ('terjual', 'batal_transaksi')` (storing `transactions.id_transaksi`), and `transaction_id IS NULL` for manual movements (`masuk`, `kematian`, `koreksi`).
- **One movement per reason (`inventory_movements_transaction_reason_uidx`):** Partial `UNIQUE` index on `(transaction_id, reason) WHERE transaction_id IS NOT NULL` guarantees at most one `'terjual'` movement and one `'batal_transaksi'` movement per transaction.
- **Rollback guard (`down()`):** `0005` prevents rollback whenever `EXISTS (SELECT 1 FROM transactions)` so active transaction rows and linked movements (`ON DELETE RESTRICT`) cannot be silently dropped, while permitting clean rollbacks when `transactions` is empty.

---

## Concurrency, precision & atomic guarantees

- **BigInt whole-Rupiah inflow:** Both server (`TransactionService`) and live client preview (`calculateCashInflowIdr` in `apps/web/src/lib/format.ts`) compute `total_rp` from integer weight hundredths via `(BigInt(weightHundredths) * BigInt(harga_per_kg_rp) + 50n) / 100n`, avoiding floating-point multiplication overflow beyond `Number.MAX_SAFE_INTEGER`.
- **Atomic sale creation (`TransactionService.createTransaction`):** Opens a single `transaction(pool, ...)` client, locks the primary `products` row via `findPrimaryAdminForUpdate()`, verifies non-negative resulting `saldo_kg` and `saldo_ekor`, inserts the `transactions` row (`sumber_data = 'sistem'`), and delegates stock deduction + `'terjual'` ledger insertion (`id_referensi = savedTx.id_transaksi`) to `InventoryRepository.insertMovementAndUpdateStock`. On stock shortfall, it rolls back completely and throws `409 INSUFFICIENT_INVENTORY` with field-level `details` (`body.berat_kg`, `body.jumlah_ekor`) and `meta: { saldo_kg, saldo_ekor }`.
- **Atomic void recovery (`TransactionService.voidTransaction`):** Locks the transaction (`TransactionRepository.findByIdForUpdate`) and product (`ProductRepository.findByIdForUpdate`), throws `404 TRANSACTION_NOT_FOUND` if missing or `409 ALREADY_VOIDED` if already `dibatalkan`, verifies stock capacity bounds (`MAX_WEIGHT_HUNDREDTHS`, `MAX_FISH_COUNT`), trims `alasan_pembatalan`, sets `status = 'dibatalkan'`, restores exact `berat_kg` and `jumlah_ekor` to `products`, and appends a `'batal_transaksi'` movement (`id_referensi = voidedTx.id_transaksi`).

---

## API contract (`/api/v1/admin/transactions`)

All endpoints mount via `createAdminRouter` (`express-rate-limit` returning `429 RATE_LIMITED`, `requireAdminAuth` — accepting Admin Bearer JWT or read-only `DS_API_KEY` on `GET` — `requireCsrf`, and `Cache-Control: no-store`):

- **`POST /api/v1/admin/transactions`**: Validates `{ tanggal_transaksi, jumlah_ekor, berat_kg, harga_per_kg_rp, metode_pengambilan, nama_pembeli?, catatan? }` (rejecting unknown keys and dates after `Asia/Jakarta` today, capping `harga_per_kg_rp` at `1_000_000_000`, and allowing weights with up to 2 decimal places). Returns `201` with `{ data: { transaksi, produk, mutasi, message } }`.
- **`GET /api/v1/admin/transactions`**: Filters by `tanggal_mulai?`, `tanggal_akhir?`, `metode_pengambilan?`, `status?`, and `sumber_data?`, ordered by `tanggal_transaksi DESC, waktu_dicatat DESC, id DESC` with `halaman` clamped to `total_halaman` (`batas` default `20`, max `1000`, or `semua=true` up to `2000` rows / `400 TOO_MANY_ROWS`). Returns `ringkasan: { jumlah_selesai, total_rp, total_berat_kg, total_ekor }` computed solely from matching `'selesai'` transactions, `paginasi`, and `mengandung_data_contoh` across all matching pages (`200`).
- **`POST /api/v1/admin/transactions/:id/void`**: Validates UUID `:id` and non-blank `{ alasan_pembatalan }` (`1`–`500` chars). Returns `200` with `{ data: { transaksi, produk, mutasi, message } }`, or `404 TRANSACTION_NOT_FOUND` / `409 ALREADY_VOIDED`.

---

## Frontend UI (`/dashboard/transactions`)

`TransactionsPage` (`apps/web/src/pages/transactions-page.tsx`) splits quick entry and dialogs into `TransactionForm` (`apps/web/src/components/transaction-form.tsx`) and `transaction-dialogs.tsx`:

- **Pond-Side entry form (`TransactionForm`):**
  - Focuses `Tanggal Transaksi` when navigated via `/dashboard/transactions?action=create` (for example from mobile `ActionSheet` `"Catat Transaksi"`), defaults to today in `Asia/Jakarta` and syncs across midnight if unedited.
  - Pre-fills `Harga per Kg` from `product.harga_per_kg_rp` until edited (`priceOverride`) with a persistent `"Reset ke harga produk"` helper, normalizes decimals (`.` → `,`), validates on blur, renders `Total Kas Masuk` live, and uses a native `<fieldset>`/`<legend>` radio group for `metode_pengambilan` (`Ambil di Lokasi`, `COD`, `Diantar`).
  - Displays live remaining stock badges (`saldo_kg kg`, `saldo_ekor ekor`). When input or a `409 INSUFFICIENT_INVENTORY` response exceeds stock, links inputs via `aria-describedby` to an inline warning `Alert` offering one-tap **Tambah Stok** and **Koreksi Stok** buttons that open Phase 3's `InventoryDialog` modal, update `useAdminProduct()`, and clear stale stock errors without discarding entered transaction fields.
- **Summary, filters, CSV export & list (`Daftar Transaksi`):**
  - Displays the `Total Kas Masuk Selesai` summary card (`jumlah_selesai`, `ekor • kg`) above the filter toolbar.
  - Defaults `DateRangePopover` to **7 Hari Terakhir**, paired with `metode_pengambilan` and `status` `<select>` filters (`text-base md:text-sm` mobile typography) and an **Unduh CSV** toolbar button calling `GET /api/v1/admin/exports/transactions.csv` via `TransactionRepository.streamForExport` (`buildTransactionWhereClause` parity).
  - Displays a `SyntheticDataNotice` banner when `mengandung_data_contoh` is true and per-row `Data contoh` badges on synthetic entries. Renders a captioned, keyboard-scrollable desktop table (showing `id_transaksi` and fields) at `lg:` and `<dl>` stacked list cards (`<ul>`/`<li>`) below `lg:` with `skipFetchKeyRef` clamped-page deduplication.
- **WhatsApp receipt & Void dialogs (`transaction-dialogs.tsx`):**
  - Completed (`selesai`) rows expose **Salin Struk WA** (copies directly or opens `WhatsappReceiptDialog` on clipboard failure) and **Batalkan** (`VoidTransactionDialog`). Voided (`dibatalkan`) rows intentionally hide **Salin Struk WA** and display `"Stok dipulihkan"` + `alasan_pembatalan` instead.
  - After saving a transaction, `WhatsappReceiptDialog` opens automatically with `*STRUK PEMBELIAN — USAHA GURAME*` including `No. Transaksi: <id_transaksi>` (omitting `waktu_dicatat` WIB time when `tanggal_transaksi` is backdated), `Copy`/`Check` feedback, and a polite `role="status"` live region.
  - `VoidTransactionDialog` uses `variant="destructive"`, locks dismissal while submitting, focuses `reasonInputRef`, renders `role="alert"` on validation errors, triggers a list + product refresh on `409 ALREADY_VOIDED`, updates `AdminProductContext`, and restores focus to `#transactions-list-heading` upon confirmation.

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
- [Product & store settings](product-settings.md)
- [Technical debt](../tech-debt.md)
