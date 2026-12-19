# Documentation Hub

Welcome to the Usaha Gurame project documentation. Every domain concept, onboarding workflow, implemented feature, and tracked UI/backend technical debt is documented in focused, modular files rather than a single monolith.

## Where to start reading

Follow the reading order that matches your goal:

### 1. New Developer Onboarding

1. **[Product knowledge](product/product-knowledge.md)** — Understand the business model, customer WhatsApp flow, and why harvests, sellable inventory, and transactions are strictly separated.
2. **[Developer onboarding](onboarding.md)** — Configure PostgreSQL and `.env` files, run migrations and seeders (`db:seed:admin` and `db:seed:product`), learn layer conventions, and run `npm run check`.
3. **[Development phases](product/development-phases.md)** — See what has been completed (Phases 0–7) and how each phase was built.
4. **Feature docs (`features/`)** — Read the contract and implementation details for the module you are working on:
   - [Admin authentication](features/authentication.md)
   - [Product & store settings](features/product-settings.md)
   - [Customer storefront & WhatsApp order flow](features/storefront.md)
   - [Customer chatbot widget (Gen AI via backend)](features/customer-chatbot.md)
   - [Pond-side admin shell & dashboard](features/admin-shell.md)
   - [Sellable inventory ledger](features/inventory.md)
   - [Pond harvest operational notes](features/harvests.md)
   - [Sales transactions & WA receipts](features/transactions.md)
   - [KPI dashboard & CSV exports](features/dashboard.md)
   - [Design system & dark/light theming](features/design-system.md)
   - [Developer portal & live API playground](features/developer-portal.md)
   - [DS integration & schema alignment](features/ds-integration.md)
5. **[Technical debt](tech-debt.md)** — Check which frontend screens, dialogs, and states diverge from Wonder Design and which backend/infrastructure hardening items remain queued before modifying code.

### 2. Product Owner / Capstone Evaluator

1. **[Product knowledge](product/product-knowledge.md)** — Confirmed user roles, customer estimation flow, and operational rules.
2. **[Development phases](product/development-phases.md)** — Fullstack roadmap, PostgreSQL blueprint, Bahasa Indonesia WhatsApp templates, and 5-minute demo script.
3. **[Technical debt](tech-debt.md)** — Audit of UI surfaces beyond the current Wonder Design artboards plus tracked backend/infrastructure debt.
4. **[Testing & verification results](testing-results.md)** — Latest automated test run summary across API unit/HTTP, PostgreSQL integration, web component suites, and static checks.

---

## Documentation map

```text
docs/
  README.md                          Documentation hub & reading paths (start here)
  onboarding.md                      Developer setup, architecture conventions, builds, and verification
  deployment.md                      Free-tier Vercel, Render, and Neon deployment guide
  script-presentasi.md               9-minute capstone presentation & live demo script (Tim A26-CS181)
  tech-debt.md                       Wonder Design UI coverage gaps & backend/infrastructure backlog
  testing-results.md                 Automated test run results & static quality verification report
  product/
    product-knowledge.md             Confirmed business rules and domain definitions
    development-phases.md            Vertical roadmap (Phases 0–7 + DS alignment), schema blueprint, and demo script
  requirements/
    Data DS untuk Tim Full Stack.md  Data Science schema & dataset handoff specification
  features/
    authentication.md                Admin login, rotating refresh cookies, DS_API_KEY, recovery, and auth middleware
    product-settings.md              Primary Gurame product schema, CSV seed, public/admin API, and settings UI
    storefront.md                    Phase 6 public storefront, order calculator, and WhatsApp order/inquiry links
    customer-chatbot.md              Storefront chatbot widget, /api/v1/chat proxy to the AE service, and chat history table
    admin-shell.md                   Pond-side AdminLayout, live stock context, mobile ActionSheet, and dashboard
    inventory.md                     Sellable inventory ledger, concurrency locking, and /dashboard/inventory UI
    harvests.md                      Pond harvest operational notes, period filters, and manual restock shortcut
    transactions.md                  Sales transactions, atomic stock deduction, void recovery, and WA receipts
    dashboard.md                     Phase 7 KPI dashboard, auto-bucketed trends, and CSV bookkeeping exports
    design-system.md                 Warm Stone + Deep Pond Emerald tokens, light-dark() theme, and UI primitives
    developer-portal.md              Developer Portal, OpenAPI 3.1.0 spec, and Live API Runner
    ds-integration.md                Cross-cutting DS schema alignment, DS_API_KEY, pagination, and CSV parity
```

For top-level repository scripts, see the [root README](../README.md).
