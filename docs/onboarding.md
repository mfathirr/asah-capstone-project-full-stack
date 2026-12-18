# Developer Onboarding

This guide covers everything a developer needs to run the project locally, understand workspace boundaries, add vertical features cleanly, and pass every quality gate.

> **New to the domain?** Read [Product knowledge](product/product-knowledge.md) first (5 minutes) so the business rules behind Gurame weight, headcount, harvests, and WhatsApp orders make sense before touching code.

---

## 1. Local setup (step-by-step)

### Prerequisites

- **Node.js 26 LTS** (`>=26 <27`, pinned in `.nvmrc`) and **npm 11+**.
- **PostgreSQL** running locally with:
  - One application database (`DATABASE_URL`).
  - One dedicated test database with a different database name (`TEST_DATABASE_URL`, required only when running `npm run test:db`).
- **SMTP** _(optional)_ — leave all `SMTP_*` and `MAIL_FROM` fields empty during local onboarding; login, session refresh, logout, password change, and product settings work without email delivery.

No database, PostgreSQL role, SMTP server, or default admin password is created automatically.

### First-run checklist

```sh
# 1. Select Node 26 and install workspace dependencies
nvm install
nvm use
npm ci # or `npm install` if updating dependencies

# 2. Create ignored local environment files
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

Fill `apps/api/.env` with valid local values (full variable reference in [Admin authentication — Values you supply](features/authentication.md#values-you-supply)):

- `DATABASE_URL` — PostgreSQL URI (percent-encode special characters in credentials).
- `JWT_SECRET` — at least 32 random bytes (generate via `openssl rand -hex 32`).
- `JWT_ISSUER` and `JWT_AUDIENCE` — non-empty identifiers (for example `usaha-gurame-api` and `usaha-gurame-web`).
- `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` — credentials for `db:seed:admin` (`ADMIN_PASSWORD` must be **15–128 Unicode characters**).
- Optional origins & machine keys — `ADMIN_ORIGIN` (defaults to `CLIENT_ORIGIN`), `DEVELOPER_ORIGIN`, `DEVELOPER_ACCESS_KEY` (12+ chars), `DS_API_KEY` (16+ chars, no whitespace), and `TRUST_PROXY` (`false` locally; `1` behind Caddy/Nginx).
- All 5 rate-limit pairs (`LOGIN_*`, `RECOVERY_*`, `REFRESH_*`, `CHANGE_PASSWORD_*`, `RESET_PASSWORD_*`) — positive integers (for example `20` requests and `60` seconds locally; there are no implicit rate-limit defaults).

Then initialize the database and start both apps:

```sh
# 3. Run migrations and idempotent seeders
npm run db:migrate:up
npm run db:seed:admin
npm run db:seed:product
# Optional: seed the 3-year synthetic demo dataset (use `-- --reset` to wipe & re-seed locally)
# npm run db:seed:synthetic

# 4. Start API (port 3000) and Web (port 5173)
npm run dev
```

> **Important:** Do not skip `npm run db:seed:product`. It reads `data/sintetis/produk_toko.csv` and seeds the primary `'gurame-segar'` product row (`saldo_kg = 0.00`, `saldo_ekor = 0`). Without that row, `GET /api/v1/product` and `GET /api/v1/admin/product` return `404 PRODUCT_NOT_FOUND` and `/dashboard/product` prompts you to run the product seeder.

### Smoke-testing your local setup

1. Open <http://localhost:3000/api/v1/health> → returns `{ "data": { "status": "ok" } }`.
2. Open <http://localhost:3000/api/v1/product> → returns the seeded `Ikan Gurame Segar` payload.
3. Open <http://localhost:5173> → displays the public `StorefrontPage` with the seeded product (`Stok sedang kosong` until you restock), and <http://localhost:5173/status> → displays `StatusPage` confirming live API connectivity.
4. Sign in at <http://localhost:5173/login> with your `ADMIN_EMAIL` / `ADMIN_PASSWORD` → opens `/dashboard` inside `AdminLayout` with the live stock badge (`0,00 kg • 0 ekor`) and navigation to `/dashboard/product`, `/dashboard/inventory`, `/dashboard/harvests`, and `/dashboard/transactions`.

---

## 2. Monorepo structure & responsibilities

```text
apps/
  api/                        Express 5 + PostgreSQL backend (@fullstack/api)
    src/
      config/                 Joi environment schemas (env.ts, auth-env.ts)
      controllers/            HTTP request/response handlers (auth, product, inventory, harvest, transaction, dashboard, export, developer, health)
      data/                   Developer portal catalog & OpenAPI generator (developer-docs.ts)
      db/                     pg Pool, transaction/streamPgCursor helpers, migration runner, and versioned SQL/TS migrations
      middleware/             error-handler, rate-limit, admin-auth (Bearer JWT / DS_API_KEY + CSRF), and admin-router (createAdminRouter)
      repositories/           Parameterized SQL queries, shared pagination/timestamp utils (repository-utils.ts), cursor export streams, and DB-to-domain mappers
      routes/                 Express routers mounted under /api/v1
      scripts/                Explicit CLI entry points (bootstrap, migrate, seed-admin, seed-product, seed-synthetic)
      services/               Business rules, Argon2id hashing, JOSE JWTs, SMTP, CSV parsing/escaping/streaming (csv.ts), seeders
      validation/             Reusable Joi request schemas, field normalizers, domain constants, and shared validators (common.ts)
      app.ts                  Express app factory without binding a port (CORS + X-Content-Type-Options: nosniff; used by Supertest)
      server.ts               Env validation, HTTP listener, session cleanup timer, shutdown
    tests/                    HTTP/unit tests (*.test.ts) and real PostgreSQL tests (tests/db/)
  web/                        React 19 + Vite + Tailwind CSS v4 frontend (@fullstack/web)
    src/
      api/                    Axios clients (apiClient, authTransport), shared error.ts, product, inventory, harvest, transaction, dashboard, exports, developer
      assets/                 Bundled fallback & hero images (gurame-fallback.jpg, pond-hero.jpg)
      components/             AuthGuard, AdminLayout, CsvExportMenu, DashboardCharts, DateRangePopover, HarvestDialogs, InventoryDialog, SyntheticDataIndicator, TransactionForm, TransactionDialogs, developer/, ThemeToggle, ui/
      hooks/                  Session, health, public product, AdminProductContext, useCsvExport, and usePopover hooks
      lib/                    Rupiah/kg/decimal/date/WhatsApp formatters, validators, app-mode hostname resolver, color-scheme store, class merge
      pages/                  Route-level screens (Storefront, Status, Auth, Dashboard, ProductSettings, Inventory, Harvests, Transactions, Developer)
      app.tsx                 BrowserRouter route tree, lazy boundaries, and Sonner Toaster
      index.css               Design tokens, light-dark() palette, typography, dialog & anchored-popover rules
    tests/                    Vitest + React Testing Library suites
tooling/
  function-spacing.js         Custom ESLint rule enforcing blank lines between functions/methods
```

### Dependency & layer discipline

- Keep runtime dependencies in the workspace (`apps/api` or `apps/web`) that imports them; shared lint/test/build tooling lives at the root with a single `package-lock.json`.
- Add `services/` and `repositories/` when real business rules or persistence queries exist—avoid empty pass-through wrappers.
- No `@fullstack/shared` runtime package exists yet; introduce one only when cross-app contract duplication warrants it.

---

## 3. Adding features cleanly

### Adding an API feature (`@fullstack/api`)

1. **Database migration (if needed):** Create a versioned TypeScript migration via `npm run db:migrate:create -- <name>` under `apps/api/src/db/migrations` (note `migrate.ts` ignores `*.map` and `*.d.ts` files). Enforce invariants with PostgreSQL `CHECK` constraints (non-negative stock, positive Rupiah `bigint`). Note that `pg` returns `BIGINT` and `NUMERIC` columns as strings—parse them through explicit helpers (`parseSafeRupiah`, `parseNumericKg` in `repositories/product.repository.ts`, `parseSafeWhole` in `repositories/repository-utils.ts`). For large/export queries, use `streamPgCursor` (`src/db/pool.ts`, which applies `SET LOCAL statement_timeout = 30000` by default) to stream batches via a `BEGIN READ ONLY` PostgreSQL cursor instead of buffering full tables in memory.
2. **Validation (`validation/`):** Define Joi schemas and apply `validate({ body, query, params })` only for the request parts used. Reuse shared domain limits and validators from `validation/common.ts` (`MAX_WEIGHT_KG`, `MAX_FISH_COUNT`, `MAX_PRICE_PER_KG_IDR`, `MAX_UNPAGINATED_ROWS`, `MIN_DASHBOARD_DATE`, `MAX_DASHBOARD_SPAN_DAYS`, `SUMBER_DATA_VALUES`, `formatJakartaIsoTimestamp`, `validateMaxTwoDecimals`, `parseCalendarDate`, `getTodayJakartaYmd`, `validatePastOrTodayJakartaDate`, `validateDateRange`, `diffCalendarDaysInclusive`, `sharedValidationMessages`) and domain constants such as `MAX_POND_LOCATION_LENGTH` (`validation/harvest.constants.ts`). Joi conversion and defaults are enabled, `abortEarly` is disabled, and unknown object keys are rejected by default.
3. **Read validated inputs (`controllers/`):** Read converted inputs from `res.locals.validated` (never mutate Express 5's read-only `req.query` getter). Express 5 forwards rejected async handlers automatically to `errorHandler`; throw `HttpError(status, code, indonesianMessage, details?, meta?)` for expected client/conflict errors. File/CSV downloads set `X-Content-Type-Options: nosniff` (applied globally in `app.ts` and explicitly on export streams), sanitize `Content-Disposition` filenames, pull the first cursor batch before sending HTTP `200` headers, and handle abort-aware `drain` backpressure plus early client close.
4. **Protect admin routes (`middleware/admin-router.ts`):** Build `/api/v1/admin/*` routers with `createAdminRouter(middleware, rateLimitConfig)`, which configures `Cache-Control: no-store`, `express-rate-limit` (`429 RATE_LIMITED`), `requireAdminAuth` (Admin Bearer JWT + active database session, or read-only `DS_API_KEY` via `X-API-Key` / Bearer for `GET` requests), and `requireCsrf` (`X-CSRF-Protection: 1`, non-empty `Origin` in `production`, and allowlisted `Origin` on mutating verbs). Also keep `src/data/developer-docs.ts` in sync whenever adding or changing endpoints.
5. **Response envelopes:**
   - Success: `{ "data": { ... } }`
   - Error: `{ "error": { "code": "...", "message": "Indonesian user-facing message", "details"?: [{ "path": "body.field", "message": "..." }], "meta"?: { ... } } }`
6. **Tests:** Cover HTTP contracts with Supertest via `createApp(...)` in `apps/api/tests/*.test.ts`, and cover SQL constraints/transactions in `apps/api/tests/db/*.test.ts`.

### Adding a Frontend feature (`@fullstack/web`)

1. **API layer (`src/api/`):** Reuse `apiClient` (`10s` default timeout, automatic Bearer token injection, single-flight refresh retry, and automatic `X-CSRF-Protection: 1` on mutating requests via `src/api/auth.ts`), and map Axios/validation failures through `describeApiError` (`src/api/error.ts`) for shared network and field-level error handling (`product.ts` retains `describeProductError`, `transaction.ts` extends it via `describeTransactionError` for `meta` stock snapshots, and `exports.ts` adds `describeExportError` to parse JSON errors returned as `Blob`s and overrides `timeout: 60_000` + deferred `URL.revokeObjectURL` for streamed downloads). Pass `AbortSignal` for mount-scoped reads. Joi is backend-only—never import Joi in `@fullstack/web`.
2. **Hooks & Fast Refresh (`src/hooks/`):** Keep React contexts and custom hooks (`useAdminProduct`, `useCsvExport`, `usePopover`) in `src/hooks/` separate from component files. ESLint enforces `react-refresh/only-export-components` (`allowConstantExport: true`) across `apps/web/src/**/*.{ts,tsx}`.
3. **Pond-Side UX, browser baseline & accessibility:**
   - Target **Baseline Widely Available** web platform features by default. Pair newer APIs with explicit fallbacks or conditional polyfills—for example, `ActionSheet` pairs `<dialog closedby="any">` with a bounding-box backdrop click fallback, `src/index.css` wraps `light-dark()` and `position-area` CSS Anchor Positioning (`block-end span-inline-end` / `data-align="end"` `span-inline-start`) in `@supports` blocks plus pre-polyfill `data-fallback-open` positioning, and `usePopover` (`src/hooks/use-popover.ts`, shared by `DateRangePopover` and `CsvExportMenu`) loads `@oddbird/popover-polyfill` dynamically when native `popover="auto"` is missing while restoring trigger focus on close.
   - Use semantic CSS variables from `src/index.css` (`bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `bg-primary`, status tokens `masuk`, `terjual`, `kematian`, `koreksi`)—never hardcode light-only Tailwind grays/whites.
   - Format weights, headcounts, Rupiah amounts, phone numbers, and timestamps in `font-mono` (`JetBrains Mono`) using helpers in `src/lib/format.ts` (`formatRupiah`, `formatRupiahDigits`, `formatKg`, etc.).
   - Maintain minimum `48px` (`min-h-12`) primary interactive controls (and at least `44px` on compact icon/table/chart actions), appropriate mobile keyboards (`inputMode="numeric"` / `inputMode="decimal"`), semantic landmarks (`<search>` for filter controls only, `<caption>`, `.sr-only` row context and chart data `<table>` alternatives), and deterministic focus restoration when closing dialogs, popovers, or deleting items.
4. **Tests (`apps/web/tests/`):** Test loading, validation, error recovery, and user interactions with Vitest + React Testing Library, mocking API functions cleanly.

---

## 4. Configuration & independent production builds

| App | Variable            | Default                        | Meaning                                                                     |
| --- | ------------------- | ------------------------------ | --------------------------------------------------------------------------- |
| API | `NODE_ENV`          | `development`                  | `development`, `test`, or `production`                                      |
| API | `PORT`              | `3000`                         | Listening port (`1`–`65535`)                                                |
| API | `CLIENT_ORIGIN`     | `http://localhost:5173`        | Exact allowed storefront origin without path or trailing slash              |
| API | `ADMIN_ORIGIN`      | `CLIENT_ORIGIN`                | Optional separate admin origin (`https://` required in `production`)        |
| API | `DEVELOPER_ORIGIN`  | —                              | Optional developer portal origin (`https://` required in `production`)      |
| API | `DS_API_KEY`        | —                              | Optional read-only key (`16`–`256` chars, no whitespace) for DS `GET` calls |
| API | `TRUST_PROXY`       | `false`                        | Reverse-proxy hops (`false`, `true`, or `1`–`10`)                           |
| Web | `VITE_API_BASE_URL` | `http://localhost:3000/api/v1` | Public API URL compiled into the bundle (never put secrets in `VITE_*`)     |

```sh
npm run build
npm run start --workspace @fullstack/api
```

- **API (`apps/api/dist/server.js`):** Validates environment before binding its port, requires `https://` `CLIENT_ORIGIN` in `production`, and drains active requests/mailers within 10 seconds on `SIGINT`/`SIGTERM`. Server startup never runs migrations automatically.
- **Web (`apps/web/dist`):** Static SPA bundle served separately from Express. Configure your static host to rewrite client routes (`/login`, `/dashboard/*`, `/settings/password`) to `index.html`, and host web + API on HTTPS same-site domains so `SameSite=Lax` refresh cookies work in production.

---

## 5. Engineering guardrails & pre-PR checklist

Before starting or submitting changes in this repository, follow this checklist to prevent regressions:

### Step 1 — Review relevant module documentation

1. Check [docs/README.md](README.md) to locate the relevant module guide.
2. Review [Product knowledge](product/product-knowledge.md) and the specific phase in [Development phases](product/development-phases.md) before designing schemas, endpoints, or calculations.
3. Read the matching feature doc under `docs/features/` before modifying existing auth, product, layout, or theme files.
4. When modifying frontend UI or shared backend guards, check [Technical debt](tech-debt.md) and [Design system](features/design-system.md) to see whether the target screen/component has a Wonder Design (`Capstone Project Front-End UI`) artboard or tracks open technical debt.

### Step 2 — Respect non-negotiable invariants

- **Harvests ≠ Sellable Inventory:** Recording, editing, or deleting pond harvests (`harvests`) must **never** automatically change `products.saldo_kg`, `products.saldo_ekor`, or `inventory_movements`.
- **Dual-unit non-negative stock:** Sellable inventory tracks both `saldo_kg` (`numeric(10,2)`) and `saldo_ekor` (`integer`), strictly `>= 0` under `SELECT ... FOR UPDATE` transactions. Product settings (`PUT /api/v1/admin/product`) never overwrite stock columns.
- **Whole-Rupiah arithmetic:** Store and compute money (`harga_per_kg_rp`, `total_rp`) as whole Indonesian Rupiah integers (`bigint` in PostgreSQL, safe integers in TypeScript, `(BigInt(weightHundredths) * BigInt(harga_per_kg_rp) + 50n) / 100n` on the server).
- **CSV injection & date-bound safety:** Always sanitize free-text CSV cells via `sanitizeCsvText` (`src/services/csv.ts`) and keep dashboard queries bounded to `Asia/Jakarta` past/today dates (`>= 1970-01-01`, span `<= 1827` days).
- **Language convention:** Keep code identifiers and documentation prose in **English**; write all user-facing UI copy, form labels, validation errors, and API error messages in natural **Bahasa Indonesia**.

### Step 3 — Watch codebase-specific lint & test rules

- **Blank line between functions (`local/function-spacing`):** `tooling/function-spacing.js` fails `npm run lint` if two adjacent functions, arrow-function variable declarations, class methods, or object function properties do not have an empty line between them.
- **Zero ESLint warnings:** `npm run lint` runs with `--max-warnings 0`.
- **Fast Refresh exports:** Never export non-component helpers or hooks alongside React components in `apps/web/src/**/*.{ts,tsx}`; place hooks/contexts in `src/hooks/` and pure helpers in `src/lib/`.
- **Prettier Tailwind sorting:** Run `npm run format` after editing JSX class names so `prettier-plugin-tailwindcss` orders utility classes deterministically before `npm run check`.
- **Session restoration in tests/effects:** Auth session restoration is intentionally shared across mounts (`src/api/auth.ts`); never abort refresh requests in React StrictMode cleanup.

### Step 4 — Verification gate before finishing

Always run from the repository root:

```sh
npm run format
npm run check
```

If you modified migrations, SQL queries, or transactional repository/service code and `DATABASE_URL` + `TEST_DATABASE_URL` are configured locally (with PostgreSQL reachable from your shell), also run:

```sh
npm run test:db
```

If an already-applied migration was updated locally during active phase development (causing a schema mismatch or `500 INTERNAL_ERROR` on an API call), inspect migration state or recreate/rollback the latest step on your local dev database (`npm run db:migrate:down && npm run db:migrate:up`)—never roll back shared production data.

Update the corresponding file in `docs/features/`, [Development phases](product/development-phases.md), and [Technical debt](tech-debt.md) whenever your changes add a feature or close a documented UI or backend debt item.
