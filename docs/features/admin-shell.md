# Pond-Side Admin Shell & Dashboard (Phase 2)

The Pond-Side Admin Shell (`AdminLayout`) wraps all authenticated admin routes with persistent navigation, a shared live-stock context, desktop sidebar ergonomics, and single-handed mobile controls designed for outdoor fish-pond operations.

## Key files

| File                                          | Responsibility                                                                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src/app.tsx`                        | Route hierarchy, `AuthGuard` nesting, `React.lazy` code splitting, and `RouteFallback`                                          |
| `apps/web/src/components/admin-layout.tsx`    | Desktop sidebar/header (`CsvExportMenu` on `/dashboard`), mobile header/bottom nav, live stock badge, logout, and `ActionSheet` |
| `apps/web/src/components/csv-export-menu.tsx` | Right-aligned `Unduh CSV` popover on desktop `/dashboard` using `usePopover` and `useCsvExport`                                 |
| `apps/web/src/hooks/use-admin-product.ts`     | `AdminProductContext` (`product` + `dashboardPeriod`) and `useAdminProduct()` hook shared across admin screens                  |
| `apps/web/src/components/ui/action-sheet.tsx` | Accessible native `<dialog>` bottom sheet / modal for mobile `"Aksi Cepat"`                                                     |
| `apps/web/src/lib/ds-forecast.ts`             | External DS Streamlit dashboard URL config (`DS_DASHBOARD_BASE_URL`) and bundled stock forecast loader/validator                |
| `apps/web/src/pages/dashboard-page.tsx`       | Phase 7 `/dashboard` KPI hub (`Ringkasan usaha`) with period filters, charts, stock forecast card, and quick actions            |
| `apps/web/src/pages/transactions-page.tsx`    | Phase 5 `/dashboard/transactions` page replacing the temporary `ComingSoonPage` placeholder                                     |

---

## Route map

```text
/                         StorefrontPage — Fase 6 public customer storefront
/status                   StatusPage (technical API health check)
/login                    AuthPage (guest-guarded via <AuthGuard guest />)
/forgot-password          AuthPage (mode="forgot")
/reset-password           AuthPage (mode="reset")
<AuthGuard>
  <AdminLayout>
    /dashboard            DashboardPage (Phase 2 stock summary; Phase 7 KPI hub)
    /dashboard/product    ProductSettingsPage (lazy-loaded)
    /dashboard/inventory  InventoryPage — Fase 3 (lazy-loaded)
    /dashboard/harvests   HarvestsPage — Fase 4 (lazy-loaded)
    /dashboard/transactions TransactionsPage — Fase 5 (lazy-loaded)
    /settings/password    AuthPage (mode="change")
*                         404 "Halaman tidak ditemukan" fallback
```

---

## Shared product & stock context (`AdminProductContext`)

`AdminLayout` fetches `GET /api/v1/admin/product` once on mount (with `AbortController` cleanup) and exposes a memoized `{ product, loading, error, reload, setProduct, dashboardPeriod, setDashboardPeriod }` context value via `useAdminProduct()`:

- **Header live stock pill:** Both desktop (`h-20` top bar) and mobile sticky headers render `● X,XX kg • Y ekor` in `JetBrains Mono`, switching badge styling between `masuk` (emerald when `saldo_kg > 0`) and `neutral` (`0,00 kg` or loading).
- **Zero stale reads after edits:** When [ProductSettingsPage](product-settings.md) updates settings—or when [InventoryPage](inventory.md) and [TransactionsPage](transactions.md) mutate stock—calling `setProduct(updated)` or `reload()` updates the shell header and child pages simultaneously.
- **Dashboard period export sync:** [DashboardPage](dashboard.md) publishes its active `{ tanggal_mulai, tanggal_akhir }` range into `dashboardPeriod` so both the desktop header `CsvExportMenu` (rendered on `/dashboard`) and the mobile `ActionSheet` export section filter downloads by the active dashboard period.

---

## Responsive Pond-Side ergonomics

### Desktop (`md:` and up)

- **Collapsible `260px` sidebar:** Sticky viewport-height (`h-dvh`, internally scrollable if needed) drawer containing brand identity (`Usaha Gurame • Area Admin`), 5 primary `NavLink` items (`min-h-12`), a divider followed by the primary-styled external link **Analisis & Perkiraan** (opening `https://dasbor-gurami-mang-ujang.streamlit.app/` in a new tab with `LineChart` and `ExternalLink` icons), and bottom account actions (`Ubah Kata Sandi`, `Keluar`). Toggled via the header's `PanelLeft` icon button (`aria-expanded`).
- **Sticky top header:** Displays the active route title, live stock badge, [ThemeToggle](design-system.md), and on `/dashboard` the right-aligned `CsvExportMenu` (`Unduh CSV`).

### Mobile (`< md`, 390px Pond-Side view)

- **Sticky compact top header:** Current page title, live stock badge, and `ThemeToggle`.
- **Fixed bottom bar (`pb-[max(0.75rem,env(safe-area-inset-bottom))]`):**
  1. Full-width primary `"Aksi Cepat"` button (`min-h-12`).
  2. 6-column bottom tab bar (`Ringkasan`, `Transaksi`, `Stok`, `Panen`, `Produk`, plus primary-styled external **Analisis** tab linking to `https://dasbor-gurami-mang-ujang.streamlit.app/` in a new tab) with `60px` minimum height tap targets (`min-h-[60px]`).
  3. Main content reserves bottom padding (`pb-44 md:pb-8`) so form footers and cards are never obscured behind the fixed bar.

---

## Native `<dialog>` `ActionSheet`

`apps/web/src/components/ui/action-sheet.tsx` implements the mobile `"Aksi Cepat"` sheet using modern web platform primitives without heavy third-party drawer dependencies:

- Opens as a true top-layer modal via `dialog.showModal()`, providing native Escape-key dismissal, focus trapping, and inert background behavior.
- Uses HTML `<dialog closedby="any">` for native backdrop light-dismiss, paired with a `pointerdown` + `pointerup` bounding-box fallback for browsers where `HTMLDialogElement.prototype.closedBy` is not yet supported. Passing `dismissible={false}` switches to `closedby="none"`, prevents `cancel` events, and disables the close button while async form submissions are in flight (`onClose` also clears `dialog.returnValue = ''` and re-calls `dialog.showModal()` if closed unexpectedly while `!dismissible`).
- Prevents background page scroll chaining via `dialog:modal { overscroll-behavior: contain; }` in `src/index.css`.
- Houses direct Phase 3–5 quick actions (**Catat Transaksi** linking to `/dashboard/transactions?action=create`, **Tambah Stok Jual**, **Catat Ikan Mati** — disabled whenever `saldo_kg <= 0 || saldo_ekor <= 0` — **Koreksi Stok** linking to `/dashboard/inventory?action=masuk|kematian|koreksi`, and **Catat Panen Kolam** linking to `/dashboard/harvests?action=create`), navigation to **Pengaturan Produk & Toko**, mobile account controls (**Ubah Kata Sandi** and **Keluar**, which are hidden when the desktop sidebar collapses on mobile), and the Phase 7 `<h2>Unduh CSV</h2>` section (`Transaksi.csv`, `Panen.csv`, `Mutasi-Stok.csv`, closing the sheet upon successful download).

> **Design note:** Several views and states in this shell (`ActionSheet`, `/settings/password`, and header CSV placement across sub-pages) diverge from or extend Wonder Design artboards. See [Technical debt](../tech-debt.md) for details.

---

- [Documentation hub](../README.md)
- [KPI dashboard & CSV exports](dashboard.md)
- [Product & store settings](product-settings.md)
- [Sales transactions](transactions.md)
- [Design system & theming](design-system.md)
- [Technical debt](../tech-debt.md)
