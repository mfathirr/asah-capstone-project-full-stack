# Automated Testing & Verification Results

This document records a full automated test and static verification run for the **Usaha Gurame** fullstack monorepo.

## Run Metadata

| Field         | Value                                      |
| ------------- | ------------------------------------------ |
| Date          | 2026-12-19 (UTC+7)                         |
| Branch        | `master`                                   |
| Commit        | `de29b1d`                                  |
| Runtime       | Node.js `v24.19.0`, npm `12.2.0`           |
| Test Runner   | Vitest `v5.1.1`                            |
| Commands Run  | `npm run check` + `npm run test:db`        |
| Overall State | **PASS** — 41/41 test files, 286/286 tests |

---

## Executive Summary

### Automated Test Suites

| Suite                               | Workspace        | Files  | Passed  | Failed | Skipped | Duration   | Status   |
| ----------------------------------- | ---------------- | ------ | ------- | ------ | ------- | ---------- | -------- |
| Backend Unit & HTTP Contract Tests  | `@fullstack/api` | 18     | 148     | 0      | 0       | 576 ms     | PASS     |
| PostgreSQL Integration Tests (`db`) | `@fullstack/api` | 9      | 39      | 0      | 0       | 3.50 s     | PASS     |
| Frontend Component & UI Tests       | `@fullstack/web` | 14     | 99      | 0      | 0       | 2.44 s     | PASS     |
| **Total**                           | **Monorepo**     | **41** | **286** | **0**  | **0**   | **6.52 s** | **PASS** |

> `@fullstack/seo` is verified via TypeScript compilation (`typecheck` / `build`) and covered at runtime through `apps/api/tests/seo-http.test.ts` and `apps/web/tests/storefront-page.test.tsx`.

### Static Quality & Build Gates

| Gate       | Command                | Scope                                             | Status |
| ---------- | ---------------------- | ------------------------------------------------- | ------ |
| Formatting | `npm run format:check` | Prettier check across all workspaces              | PASS   |
| Linting    | `npm run lint`         | ESLint across all workspaces (`--max-warnings 0`) | PASS   |
| Typecheck  | `npm run typecheck`    | `tsc --noEmit` across `seo`, `api`, and `web`     | PASS   |
| Build      | `npm run build`        | Production build for `seo`, `api`, and Vite `web` | PASS   |

---

## 1. Backend Unit & HTTP Contract Tests (`@fullstack/api`)

Executed with `npm run test --workspace @fullstack/api` (18 files, 148/148 passed, 576 ms total).

| Test File                                 | Coverage Area                                                                                                    | Tests | Duration | Status |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ----- | -------- | ------ |
| `apps/api/tests/app.test.ts`              | Health contract, JSON 404/parse errors, body size limits, multi-origin CORS, `TRUST_PROXY` IP resolution         | 8/8   | 41 ms    | PASS   |
| `apps/api/tests/auth-http.test.ts`        | Login, refresh cookies, CSRF origin enforcement, Bearer auth, rate limits, logout, password recovery & change    | 12/12 | 91 ms    | PASS   |
| `apps/api/tests/auth-security.test.ts`    | Isolated DB URL guards, Argon2id hashing, password & schema validation, JWT verification, auth/SMTP env rules    | 28/28 | 104 ms   | PASS   |
| `apps/api/tests/chat-http.test.ts`        | `POST /api/v1/chat` proxy, history persistence, WhatsApp redirect fallback, validation, timeouts/503, rate limit | 8/8   | 36 ms    | PASS   |
| `apps/api/tests/chatbot-client.test.ts`   | Upstream Gen AI service client contract, default fields, non-2xx/invalid payload/timeout/network errors          | 6/6   | 44 ms    | PASS   |
| `apps/api/tests/chatbot-env.test.ts`      | Chatbot base URL & timeout environment configuration and validation                                              | 3/3   | 15 ms    | PASS   |
| `apps/api/tests/dashboard-http.test.ts`   | Admin/DS KPI summary endpoint auth, `DS_API_KEY` read-only access, date range validation                         | 5/5   | 25 ms    | PASS   |
| `apps/api/tests/developer-http.test.ts`   | Developer portal documentation, OpenAPI spec, and sandbox routes                                                 | 5/5   | 79 ms    | PASS   |
| `apps/api/tests/env.test.ts`              | Core API environment parsing, defaults, and strict production validation                                         | 18/18 | 17 ms    | PASS   |
| `apps/api/tests/export-http.test.ts`      | CSV serialization, formula-injection neutralization, UTF-8 BOM, headers, and export HTTP routes                  | 6/6   | 21 ms    | PASS   |
| `apps/api/tests/harvest-http.test.ts`     | Pond harvest CRUD HTTP routes, filters, auth, and validation                                                     | 5/5   | 81 ms    | PASS   |
| `apps/api/tests/inventory-http.test.ts`   | Sellable inventory ledger HTTP routes, movement types, auth, and validation                                      | 5/5   | 53 ms    | PASS   |
| `apps/api/tests/optional-smtp.test.ts`    | Optional SMTP transport behavior when SMTP settings are omitted                                                  | 1/1   | 2 ms     | PASS   |
| `apps/api/tests/product-http.test.ts`     | WhatsApp phone normalization, public/admin product endpoints, URL/price validation                               | 9/9   | 57 ms    | PASS   |
| `apps/api/tests/seed-synthetic.test.ts`   | Synthetic CSV dataset loader and schema validation                                                               | 7/7   | 42 ms    | PASS   |
| `apps/api/tests/seo-http.test.ts`         | SEO and GEO endpoints (`robots.txt`, `sitemap.xml`, `llms.txt`, structured metadata)                             | 8/8   | 72 ms    | PASS   |
| `apps/api/tests/transaction-http.test.ts` | Sales transaction creation, listing, voiding HTTP contract, auth, and validation                                 | 4/4   | 84 ms    | PASS   |
| `apps/api/tests/validation.test.ts`       | Request validation helpers, unexpected error mapping, CSV parsing and neutralization                             | 10/10 | 31 ms    | PASS   |

---

## 2. PostgreSQL Integration Tests (`@fullstack/api` — `test:db`)

Executed with `npm run test:db` against isolated PostgreSQL test schemas using `TEST_DATABASE_URL` (9 files, 39/39 passed, 3.50 s total).

| Test File                                  | Coverage Area                                                                                                  | Tests | Duration | Status |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | ----- | -------- | ------ |
| `apps/api/tests/db/auth.test.ts`           | Migrations, admin seeding, rotating refresh token replay revocation, session cleanup, password reset cooldowns | 13/13 | 845 ms   | PASS   |
| `apps/api/tests/db/chat.test.ts`           | `chat_messages` persistence, session filtering, and failure-exchange logging                                   | 3/3   | 23 ms    | PASS   |
| `apps/api/tests/db/dashboard.test.ts`      | KPI math accuracy (void exclusion, mortality loss, bucketing) and cursor-streamed CSV export parity            | 2/2   | 96 ms    | PASS   |
| `apps/api/tests/db/ds-migration.test.ts`   | In-place DS column alignment migration and analysis table cleanup                                              | 1/1   | 110 ms   | PASS   |
| `apps/api/tests/db/harvest.test.ts`        | Harvest operational notes persistence, period filtering, and stock non-coupling                                | 2/2   | 82 ms    | PASS   |
| `apps/api/tests/db/inventory.test.ts`      | Transactional ledger updates, `SELECT ... FOR UPDATE` concurrency safety, non-negative stock constraints       | 6/6   | 226 ms   | PASS   |
| `apps/api/tests/db/product.test.ts`        | Product schema `CHECK` constraints, business code sequences, and stock immutability via settings endpoint      | 4/4   | 114 ms   | PASS   |
| `apps/api/tests/db/seed-synthetic.test.ts` | Idempotent synthetic dataset seeding across products, harvests, inventory, and transactions                    | 3/3   | 145 ms   | PASS   |
| `apps/api/tests/db/transaction.test.ts`    | Atomic stock deduction on sale, parallel race-condition guard, and exact stock restoration on void             | 5/5   | 246 ms   | PASS   |

---

## 3. Frontend Component & UI Tests (`@fullstack/web`)

Executed with `npm run test --workspace @fullstack/web` using Vitest + React Testing Library in jsdom (14 files, 99/99 passed, 2.44 s total).

| Test File                                      | Coverage Area                                                                                                       | Tests | Duration | Status |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----- | -------- | ------ |
| `apps/web/tests/app-mode.test.tsx`             | Host-based app mode routing (storefront, admin, and developer portal isolation)                                     | 4/4   | 423 ms   | PASS   |
| `apps/web/tests/auth-pages.test.tsx`           | Login, password recovery, URL fragment stripping, password visibility toggle, auth guard redirects, password change | 12/12 | 1384 ms  | PASS   |
| `apps/web/tests/auth-session.test.ts`          | In-memory access token lifecycle, deduplicated refresh, and session expiration handling                             | 9/9   | 220 ms   | PASS   |
| `apps/web/tests/customer-chat-widget.test.tsx` | Storefront AI chatbot widget interactions, loading/error states, and WhatsApp CTA handoff                           | 6/6   | 388 ms   | PASS   |
| `apps/web/tests/dashboard-page.test.tsx`       | KPI summary cards, trend charts, period presets, custom date validation, harvest comparison, and CSV exports        | 9/9   | 1281 ms  | PASS   |
| `apps/web/tests/developer-page.test.tsx`       | Developer Portal documentation tabs, endpoint viewer, and Live API Runner                                           | 5/5   | 378 ms   | PASS   |
| `apps/web/tests/ds-forecast.test.ts`           | Bundled `prediksi_stok_web.json` validation, rounding rules, Indonesian date formatting, null fallback              | 5/5   | 2 ms     | PASS   |
| `apps/web/tests/harvests-page.test.tsx`        | Harvest note CRUD, live average weight calculation, date/kolam filters, restock shortcut, synthetic data badge      | 6/6   | 1563 ms  | PASS   |
| `apps/web/tests/health.test.ts`                | Shared Axios health check client, cancellation forwarding, and invalid payload rejection                            | 2/2   | 2 ms     | PASS   |
| `apps/web/tests/inventory-page.test.tsx`       | Stock summary cards, movement ledger, restock/mortality/correction dialogs, 409 conflict recovery, CSV export       | 10/10 | 1511 ms  | PASS   |
| `apps/web/tests/product-page.test.tsx`         | AdminLayout header stock pill, live previews, Indonesian decimal input, ThemeToggle sync, mobile ActionSheet        | 6/6   | 1114 ms  | PASS   |
| `apps/web/tests/status-page.test.tsx`          | `/status` connection diagnostics, loading/error/retry flow, and unmount cancellation                                | 6/6   | 81 ms    | PASS   |
| `apps/web/tests/storefront-page.test.tsx`      | Public hero & live stock, Rupiah/fish calculator, `wa.me` links, zero-stock CTA, SSR hydration, SEO/JSON-LD         | 11/11 | 556 ms   | PASS   |
| `apps/web/tests/transactions-page.test.tsx`    | Sale creation & cash calculation, WA receipt copy, in-place restock dialog, void workflow, synthetic data notice    | 8/8   | 1477 ms  | PASS   |

---

## Reproducing These Results

```bash
# Run formatting, linting, typechecking, unit/HTTP/UI tests, and production builds
npm run check

# Run PostgreSQL integration tests (requires TEST_DATABASE_URL in apps/api/.env)
npm run test:db
```
