# Technical Debt (UI Coverage Gaps & Backend Backlog)

This document tracks **Front-End UI design debt** (screens, responsive breakpoints, overlays, and component states implemented in `@fullstack/web` that **do not yet have a corresponding artboard or specification in Wonder Design**, `Capstone Project Front-End UI`) alongside **deferred Backend & infrastructure technical debt** (`apps/api`).

Whenever designers update the Wonder file or developers touch these surfaces, consult this list so code-first UI remains aligned with the [Warm Stone + Deep Pond Emerald design system](features/design-system.md) and queued backend hardening is not overlooked.

---

## Baseline: What Wonder Design currently covers

The `Capstone Project Front-End UI` Wonder file currently contains artboards across `00`–`07` (plus overlay/state artboards such as `03 Aksi Cepat`, `04 Tindakan Stok`, `05 Panen Ke Stok`, `06 Struk Dan Pembatalan`, `06 Status Transaksi`, and `07 Ubah Sandi`) alongside reusable library components:

| Canvas group                    | Desktop (`1440px`) Terang / Gelap | Mobile (`390px`) Terang / Gelap | Notes                                                                                                  |
| ------------------------------- | --------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `00 Sistem Desain Dan Alur`     | Reference sheet (`1440px`)        | —                               | Typography, light/dark swatches, status badges                                                         |
| `01 Beranda` & `Stok Habis`     | Covered                           | Covered                         | Implemented code-first in `StorefrontPage` (Phase 6); visual reconciliation pending (see item 11)      |
| `02 Masuk` (`/login`)           | Covered                           | Covered                         | Implemented in `AuthPage mode="login"`                                                                 |
| `02 Pemulihan` (`/forgot`)      | Covered                           | Covered                         | Implemented in `AuthPage mode="forgot"`                                                                |
| `02 Atur Ulang` (`/reset`)      | Covered                           | Covered                         | Implemented in `AuthPage mode="reset"`                                                                 |
| `03 Ringkasan` & `Aksi Cepat`   | Covered                           | Covered                         | Implemented in `DashboardPage` + `AdminLayout` `ActionSheet` (Phase 7); custom/table states code-first |
| `04 Stok` & `Tindakan Stok`     | Covered                           | Covered                         | Implemented in `InventoryPage` (Phase 3 + Phase 7 CSV); header CSV omitted on sub-page                 |
| `05 Panen` & `Panen Ke Stok`    | Covered                           | Covered                         | Implemented in `HarvestsPage` (Phase 4 + Phase 7 CSV); header CSV omitted on sub-page                  |
| `06 Transaksi` & `Struk`        | Covered                           | Covered                         | Implemented in `TransactionsPage` (Phase 5 + Phase 7 CSV); header CSV omitted on sub-page              |
| `07 Produk Toko` & `Ubah Sandi` | Covered                           | Covered                         | Implemented in `ProductSettingsPage` (Phase 2) & `AuthPage mode="change"` (Phase 1)                    |

---

## Tracked UI design debt

### 1. Change Password screen (`/settings/password`) _(Wonder artboards added; layout alignment pending)_

- **Status:** Wonder Design now includes `07 Ubah Sandi` Desktop & Mobile (Terang/Gelap) artboards, while `AuthPage` with `mode="change"` (`apps/web/src/pages/auth-page.tsx`) renders the Phase 1 `max-w-xl` `Card` inside `AdminLayout`.
- **Resolution path:** Reconcile spacing/copy against `07 Ubah Sandi` when touching `/settings/password`.

### 2. Mobile `"Aksi Cepat"` `ActionSheet` & mobile account/CSV actions _(Partially resolved in Phase 7)_

- **Resolved in Phase 7:** Wonder `03 Aksi Cepat` Desktop & Mobile artboards were added and the `<h2>Unduh CSV</h2>` section (`Transaksi.csv`, `Panen.csv`, `Mutasi-Stok.csv`, closing on download and using `dashboardPeriod` when on `/dashboard`) is now implemented inside `ActionSheet` (`apps/web/src/components/admin-layout.tsx`).
- **Remaining Wonder Design divergence:**
  - `ActionSheet` includes mobile account/settings controls (**Koreksi Stok**, **Pengaturan Produk & Toko**, **Ubah Kata Sandi**, **Keluar**) above `Unduh CSV` so mobile admins are never locked out of those actions, whereas `03 Aksi Cepat` lists only the 4 quick operational actions + `Tutup` and puts `Stok siap jual menipis` in a separate card (rendered inline on `DashboardPage` and `InventoryPage` instead).
  - On operational sub-pages (`/dashboard/transactions`, `/dashboard/inventory`, `/dashboard/harvests`), `ActionSheet`'s `Unduh CSV` downloads unfiltered records (`{}`), whereas each sub-page's own toolbar CSV button applies that page's active filters.
- **Resolution path:** Decide during final UI polish whether `ActionSheet` should also surface an inline low-stock alert card or move account actions to a dedicated mobile header menu.

### 3. Mobile Reset Password artboards (`02 Atur Ulang` Mobile) _(Retired)_

- **Status:** Retired — Wonder Design now includes `02 Atur Ulang Mobile Terang` and `02 Atur Ulang Mobile Gelap`, matching `AuthPage` `mode="reset"`.

### 4. Interim Dashboard (`DashboardPage`) placeholder _(Retired in Phase 7)_

- **Status:** Retired. `DashboardPage` (`apps/web/src/pages/dashboard-page.tsx`) now implements the full Wonder `03 Ringkasan` KPI dashboard, auto-bucketed cash-inflow trends, pickup-method breakdown, harvest-vs-restock comparison, and `"Unduh CSV"` controls (`CsvExportMenu` + mobile `ActionSheet`).

### 5. System, diagnostic & session-guard screens

- **Wonder Design gap:** Wonder covers business user journeys only and omits operational/edge-case screens:
  - Public API health diagnostic screen (`StatusPage`, moved from `/` to `/status` in Phase 6).
  - Unmatched route `404` screen (`"Halaman tidak ditemukan"`).
  - `AuthGuard` full-screen session-restoration spinner (`"Memeriksa sesi…"`) and connectivity-failure retry view (`session.status === 'unavailable'`).
  - Lazy-route `<Suspense>` fallback (`RouteFallback` `"Memuat halaman…"`) and initial product-fetch error/retry banner.
- **Current implementation:** Styled in code (`apps/web/src/pages/status-page.tsx`, `apps/web/src/app.tsx`, `apps/web/src/components/auth-guard.tsx`, `apps/web/src/pages/product-settings-page.tsx`) using system tokens (`--background`, `--card`, `--primary`, `Alert`). Note that `StatusPage` retains English diagnostic copy (`lang="en"`) inherited from Phase 0.
- **Resolution path:** Add lightweight utility artboards (`404`, `Offline / Retry`, `Loading Skeleton`) in Wonder Design, and decide whether `/status` should be localized or removed from the public build now that Phase 6's storefront owns `/`.

### 6. Feedback banners, toast notifications & interactive component states

- **Wonder Design gap:** Wonder's component library (`get_components`) defines only `ButtonPrimary`, `FormUnitField`, and `MetricSummary`, and `00 Sistem Desain Dan Alur` illustrates static buttons, inputs, and status badges. It does not specify:
  - Toast notifications (`sonner` `<Toaster>`).
  - Multi-variant inline `Alert` banners (`default`, `info`, `destructive`, `warning`, `success`) or invalid-link warning states on `/reset-password`.
  - Button secondary variants (`outline`, `ghost`, `link`, `icon`) as formal Wonder components.
  - Desktop collapsed-sidebar layout when clicking the `PanelLeft` header button (`AdminLayout` hides the `260px` `<aside>` completely rather than collapsing to an icon rail).
- **Current implementation:** Implemented in `apps/web/src/components/ui/alert.tsx`, `button.tsx`, `app.tsx` (`<Toaster>`), and `admin-layout.tsx`, reusing the Wonder palette's semantic status variables (`--status-masuk-*`, `--status-kematian-*`, `--status-koreksi-*`).
- **Resolution path:** Promote `Button` variants, `Alert` banners, `Toast`, and collapsed-sidebar behavior into `00 Sistem Desain Dan Alur` and Wonder's component library.

### 7. Phase 3 Inventory dialogs, low-stock banner & filter/pagination states (`/dashboard/inventory`)

- **Wonder Design gap:** `04 Stok` covers the main desktop and mobile ledger view with static 6-row sample data, but has no artboards for:
  - The opened action dialogs/sheets (**Tambah Stok Jual**, **Catat Ikan Mati** with `rata_ikan_per_kg` estimator, and **Koreksi Stok** with `Target Stok Aktual` vs `Penyesuaian (+/-)` mode toggle and mandatory reconciliation notes) or `409 INSUFFICIENT_INVENTORY` form alerts.
  - Low-stock warning `Alert` banner (`saldo_kg <= batas_stok_menipis_kg`) and zero-stock `Rata-rata Aktual` fallback (`— kg/ekor`).
  - Opened reason/date-range filter controls, empty ledger state, and pagination bar.
  - Note: `"Unduh CSV"` in `04 Stok` is now active in Phase 7 via `GET /api/v1/admin/exports/inventory-movements.csv`.
- **Current implementation:** Built in `apps/web/src/components/inventory-dialog.tsx` and `apps/web/src/pages/inventory-page.tsx` using `ActionSheet`, `Alert`, `UnitInput`, and `src/index.css` semantic tokens.
- **Resolution path:** Add modal/dialog, empty/low-stock state, and filter-popover artboards to `04 Stok` in Wonder Design.

### 8. Phase 4 Harvest edit/delete dialogs & filter/pagination states (`/dashboard/harvests`)

- **Wonder Design gap:** `05 Panen` covers the main desktop/mobile creation form, summary card, and 3-row table/card list, and `05 Panen Ke Stok` covers the pre-filled manual restock card/sheet, but Wonder Design has no artboards for:
  - The **Edit Catatan Panen** and **Hapus Catatan Panen?** `ActionSheet` confirmation dialogs.
  - The opened period-filter popover (`Bulan Ini`, `Semua Tanggal`, `Hari Ini`, `7 Hari Terakhir`, `30 Hari Terakhir`, custom date range), `Lokasi / Kolam` search input, empty-state card, and 20-row pagination bar.
  - Note: `"CSV"` in `05 Panen` is now active in Phase 7 via `GET /api/v1/admin/exports/harvests.csv`.
  - Note: `Catatan Panen / Sortir` retains `"(opsional)"` in code for input clarity, and `Buka Form Stok Jual` reuses Phase 3's `InventoryDialog` `ActionSheet` with back-navigation to `/dashboard/harvests` on cancel.
- **Current implementation:** Built in `apps/web/src/components/harvest-dialogs.tsx`, `apps/web/src/pages/harvests-page.tsx`, and `apps/web/src/components/date-range-popover.tsx` using `ActionSheet`, `Alert`, `UnitInput`, native `popover="auto"`, and `src/index.css` tokens.
- **Resolution path:** Add edit/delete `ActionSheet` and filter-popover/empty-state artboards to `05 Panen` in Wonder Design.

### 9. Phase 5 Transactions UI differences, inline stock alert & conflict flows (`/dashboard/transactions`)

- **Wonder Design gap & intentional divergences:** `06 Transaksi` and `06 Struk Dan Pembatalan` cover the main creation form, table/cards, WA receipt preview, and void confirmation sheet, with the following differences and code-only states:
  - **Intentional divergence — voided rows hide `"Salin Struk WA"`:** `06 Transaksi` draws a `"Salin Struk"` action button on voided rows, whereas `TransactionsPage` intentionally hides `"Salin Struk WA"` once `status === 'dibatalkan'` (showing `"Stok dipulihkan"` and `alasan_pembatalan` instead) to prevent copying invalidated receipts.
  - **Added summary card:** `TransactionsPage` keeps a `Total Kas Masuk Selesai` period summary card (`ekor • kg`, `jumlah_selesai`) above filters, following `05 Panen`'s pattern (not drawn separately on `06 Transaksi`).
  - **Enabled CSV exports:** `"Unduh CSV"` in `06 Transaksi` is now active in Phase 7 via `GET /api/v1/admin/exports/transactions.csv`.
  - **Code-first error & edge states:** Inline stock-exceeded `Alert` with one-tap **Tambah Stok** and **Koreksi Stok** opening Phase 3's `InventoryDialog` modal without clearing entered fields, `VoidTransactionDialog` `409 ALREADY_VOIDED` conflict refresh state, `WhatsappReceiptDialog` manual-copy fallback warning (plus omitting `waktu_dicatat` WIB time when `tanggal_transaksi` differs from `waktu_dicatat`'s Jakarta calendar date), `<fieldset>`/`<legend>` pickup radios, filter/empty states, and pagination.
- **Current implementation:** Built in `apps/web/src/components/transaction-form.tsx`, `apps/web/src/components/transaction-dialogs.tsx`, and `apps/web/src/pages/transactions-page.tsx`.
- **Resolution path:** Reconcile `06 Transaksi` (hide `"Salin Struk"` on voided rows, add summary card and inline insufficient-stock/void-conflict states).

### 10. Phase 7 Dashboard custom range, interactive chart states & sub-page header CSV placement (`/dashboard`, `AdminLayout`)

- **Intentional divergence — desktop header `"Unduh CSV"` scoped to `/dashboard`:** Wonder `04 Stok`, `05 Panen`, and `06 Transaksi` desktop artboards draw an `"Unduh CSV"` button in the top-right header alongside the module toolbar button. By product decision, `AdminLayout` renders `CsvExportMenu` in the top-right desktop header **only on `/dashboard`**, while `/dashboard/inventory`, `/dashboard/harvests`, and `/dashboard/transactions` expose contextual CSV download buttons in their filter toolbars (passing active page filters), and mobile `/dashboard` omits a duplicate header/title CSV button (keeping it in `"Aksi Cepat"` `ActionSheet` per Wonder `03`).
- **Code-first Dashboard states (`DashboardPage` & `CashInflowTrendCard`):** Wonder `03 Ringkasan` depicts the steady 7-day state and does not specify:
  - The opened `Kustom` date-range picker `Card` (`Dari Tanggal` / `Sampai Tanggal` + validation error).
  - The loading spinner card, fetch-error retry `Alert`, or low-stock warning `Alert` banner on `/dashboard`.
  - Interactive focusable `<button>` bar selection, `aria-live="polite"` bucket readout (for `> 7` bars or keyboard/touch inspection), and the `sr-only` semantic `<table>` inside `CashInflowTrendCard` (`apps/web/src/components/dashboard-charts.tsx`).
  - The DS `StockForecastCard` (`apps/web/src/components/stock-forecast-card.tsx`) and external **Analisis & Perkiraan** navigation links (desktop sidebar item + 6th mobile bottom-bar tab in `AdminLayout`) added for Data Science dashboard integration.
- **Resolution path:** Update `04`–`06` desktop Wonder artboards to remove the duplicate top-right header `"Unduh CSV"` button (or document the `Kustom` date card, `StockForecastCard`, external `Analisis` nav item, and chart empty/error states in `03 Ringkasan`).

### 11. Phase 6 storefront built without reading the `01 Beranda` / `Stok Habis` artboards (`/`)

- **Status:** `StorefrontPage` (`apps/web/src/pages/storefront-page.tsx`) follows the Phase 6 spec in [Development phases](product/development-phases.md) and the existing Warm Stone + Deep Pond tokens, but the Wonder file could not be opened while it was implemented, so layout, spacing, copy, and imagery have not been compared against `01 Beranda` and `Stok Habis` (Desktop/Mobile, Terang/Gelap).
- **Code-first states with no artboard:** loading spinner, initial fetch-error + `Coba lagi` view, over-stock `warning` `Alert` with the **Sesuaikan ke X kg** cap button, disabled CTA with inline weight validation, and the 3-step **Cara pesan** card.
- **Resolution path:** Open the Wonder artboards, reconcile `StorefrontPage` (hero, calculator card, footer), and either retire this item or record intentional divergences here.

### 12. Customer chatbot widget has no Wonder artboard (`/`)

- **Status:** `CustomerChatWidget` (`apps/web/src/components/customer-chat-widget.tsx`) follows the floating-widget reference shared by the AE team in Discord and the storefront tokens; the Wonder file could not be opened when it was built.
- **Code-first states with no artboard:** closed launcher, open panel (desktop and mobile widths), suggestion chips, typing indicator, error bubble with **Kirim ulang**, WhatsApp CTA inside a bot bubble.
- **Resolution path:** Add launcher + panel artboards (Terang/Gelap, Desktop/Mobile) next to `01 Beranda`, then reconcile or record divergences here.

### 13. Synthetic data provenance indicators (`Data contoh` badges & notices across Admin and Storefront)

- **Wonder Design gap:** Wonder artboards depict steady-state live UMKM records and do not specify `"Data contoh"` provenance badges or informational banners when synthetic CSV data (`sumber_data = 'sintetis'`) is active.
- **Current implementation:** Implemented in `apps/web/src/components/synthetic-data-indicator.tsx` (`SyntheticDataBadge` using the `koreksi` semantic token and `SyntheticDataNotice` using `Alert variant="info" role="note"`) and rendered across `StorefrontPage` (also disabling the live WhatsApp CTA while placeholder demo data is active), `DashboardPage`, `ProductSettingsPage`, `InventoryPage`, `HarvestsPage`, and `TransactionsPage`.
- **Resolution path:** Add `"Data contoh"` badge/banner variants to `00 Sistem Desain Dan Alur` and demo-state notes to `01` and `03`–`07` artboards during final design polish.

---

## Backend & infrastructure tech debt

### 1. Distributed rate-limiting store (`apps/api`) _(Partially resolved — `TRUST_PROXY` implemented)_

- **Resolved:** Validated `TRUST_PROXY` (`false` locally, `1`–`10` hops behind reverse proxies such as Caddy/Nginx) was implemented in `apps/api/src/config/env.ts` and applied via `app.set('trust proxy', ...)` in `createApp`.
- **Remaining gap:** Admin and auth routers (`createAdminRouter` in `apps/api/src/middleware/admin-router.ts` and `createAuthHttp` in `apps/api/src/routes/auth.ts`) still use `express-rate-limit` with its default in-memory store keyed by `req.ip` before `requireAdminAuth`.
- **Impact:** Multi-instance deployments do not share in-memory rate-limit counters.
- **Resolution path:** Adopt a shared store (e.g., Redis/PostgreSQL) plus per-admin user rate limiting if scaling horizontally beyond a single API container.

### 2. Unvalidated foreign key (`NOT VALID`) for legacy `inventory_movements` rows _(Retired)_

- **Status:** Retired — migration `1795132800006_align_domain_schema.ts` ran `ALTER TABLE inventory_movements VALIDATE CONSTRAINT inventory_movements_transaction_id_fkey;`.

### 3. Dedicated export pool for long-lived CSV cursor streams (`apps/api`) _(Partially resolved — `statement_timeout` added)_

- **Resolved:** `streamPgCursor` (`apps/api/src/db/pool.ts`) now applies `SET LOCAL statement_timeout` (`30_000` ms default, bounded `1_000`–`300_000` ms) inside its `BEGIN READ ONLY` transaction.
- **Remaining gap:** `streamPgCursor` still checks out a client from the shared application `Pool` (`max: 10`) for the duration of a streamed CSV download (`/api/v1/admin/exports/*.csv`), so many concurrent slow-network downloads on large datasets could compete with interactive API queries.
- **Resolution path:** Isolate CSV export streams onto a dedicated read-only pool (or read replica) as dataset sizes and concurrency grow.

### 4. Customer chat history: retention, admin view, and API docs (`apps/api`)

- **Status:** `chat_messages` stores every storefront chat exchange (side quest: Gen AI history in the database), keyed by an anonymous per-tab session id.
- **Remaining gaps:** no retention/cleanup job (customers may type names or phone numbers), no admin screen or CSV export to read the history, `POST /api/v1/chat` is not yet listed in the Developer Portal spec (`src/data/developer-docs.ts`), and its rate limit uses the same per-process in-memory store as item 1.
- **Resolution path:** Add a retention window (e.g., delete rows older than 90 days in the existing cleanup interval), a read-only admin list or CSV under `/api/v1/admin`, and a Developer Portal entry.

---

## Guardrails when touching non-Wonder UI

1. **Never introduce off-palette colors or radii:** Bind every code-only component strictly to `src/index.css` tokens (`bg-card`, `border-border`, `rounded-[var(--radius-card)]`, `rounded-[var(--radius-control)]`, status tokens) so both Light (`Warm Stone`) and Dark (`Deep Pond`) modes stay visually seamless alongside Wonder-designed screens.
2. **Preserve `48px` touch targets and `JetBrains Mono` numbers:** Keep `min-h-12` on primary actions/inputs and `font-mono` on numeric metrics even on utility or placeholder views.
3. **Retire entries here as artboards or phases land:** Whenever a Wonder artboard is created or a Phase 3–7 screen replaces a placeholder, remove or update the corresponding item in this file.

---

- [Documentation hub](README.md)
- [Design system & theming](features/design-system.md)
- [Pond-side admin shell](features/admin-shell.md)
- [Development phases](product/development-phases.md)
