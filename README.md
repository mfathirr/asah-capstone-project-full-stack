# Usaha Gurame — Fullstack Platform

Fullstack web application for a fresh Gurame fish business selling by kilogram (`kg`). Customers check live availability, calculate estimated weight and Rupiah totals, and start a pre-formatted WhatsApp order chat. Admins manage product and store settings, control sellable stock (`kg` and live headcount), log pond harvests, and record off-site sales.

Built as an npm workspaces monorepo (`@fullstack/api` Express 5 + PostgreSQL and `@fullstack/web` React 19 + Vite + Tailwind CSS v4) with strict TypeScript.

## Where to start reading

Start at the **[Documentation Hub](docs/README.md)** for the full map and role-based reading order:

| Audience / Goal                     | Start here                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Understand the business & rules** | [Product knowledge](docs/product/product-knowledge.md) → [Development phases](docs/product/development-phases.md)                                                                                                                                                                                                                                                          |
| **Onboard as a Developer**          | [Developer onboarding](docs/onboarding.md)                                                                                                                                                                                                                                                                                                                                 |
| **Explore implemented features**    | [Auth](docs/features/authentication.md), [Product settings](docs/features/product-settings.md), [Admin shell](docs/features/admin-shell.md), [Inventory](docs/features/inventory.md), [Harvests](docs/features/harvests.md), [Transactions](docs/features/transactions.md), [Dashboard & CSV](docs/features/dashboard.md), [Design system](docs/features/design-system.md) |
| **Check UI & backend tech debt**    | [Technical debt (UI & Backend)](docs/tech-debt.md)                                                                                                                                                                                                                                                                                                                         |

## Quickstart

Requires **Node 26 LTS**, **npm 11+**, and an existing local **PostgreSQL** server (SMTP is optional):

```sh
nvm install
nvm use
npm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
# Fill required PostgreSQL, JWT, admin seed, and rate-limit values in apps/api/.env
# (see docs/onboarding.md and docs/features/authentication.md)
npm run db:migrate:up
npm run db:seed:admin
npm run db:seed:product
# Optional: load the 3-year synthetic demo dataset (panen, transaksi, mutasi_stok)
# npm run db:seed:synthetic
npm run dev
```

- **Web app**: <http://localhost:5173> (`/` storefront, `/status`, `/login`, `/dashboard`, `/dashboard/product`, `/dashboard/inventory`, `/dashboard/harvests`, and `/dashboard/transactions`)
- **API health**: <http://localhost:3000/api/v1/health>
- **Public product endpoint**: <http://localhost:3000/api/v1/product>

Both development servers stop together on `Ctrl+C`. Use `npm ci` for reproducible installs from `package-lock.json`.

## Commands

Run from the repository root:

| Command                                       | Purpose                                                                                                                 |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                                 | Start both API and web apps with hot reload                                                                             |
| `npm run dev:api`                             | Start only `@fullstack/api`                                                                                             |
| `npm run dev:web`                             | Start only `@fullstack/web`                                                                                             |
| `npm run build`                               | Type-check and build both workspaces                                                                                    |
| `npm run lint`                                | Run ESLint with zero-warning enforcement                                                                                |
| `npm run typecheck`                           | Type-check source, tests, and config across workspaces                                                                  |
| `npm test`                                    | Run unit, HTTP, and component test suites once                                                                          |
| `npm run test:db`                             | Run PostgreSQL integration tests in isolated test schemas                                                               |
| `npm run format`                              | Format files with Prettier and sort Tailwind classes                                                                    |
| `npm run format:check`                        | Verify formatting without modifying files                                                                               |
| `npm run check`                               | Run `format:check`, `lint`, `typecheck`, `test`, and `build`                                                            |
| `npm run db:migrate:create -- migration-name` | Create a new TypeScript database migration                                                                              |
| `npm run db:migrate:up`                       | Apply pending migrations to `DATABASE_URL`                                                                              |
| `npm run db:migrate:down`                     | Roll back the latest migration (removes affected tables/data)                                                           |
| `npm run db:seed:admin`                       | Idempotently create the configured initial admin user                                                                   |
| `npm run db:seed:product`                     | Idempotently seed the default `'gurame-segar'` product record                                                           |
| `npm run db:seed:synthetic`                   | Idempotently seed the synthetic demo dataset (`data/sintetis/*.csv`); supports `-- --reset` and `-- --force-production` |

For deeper architecture rules, environment configuration, independent production builds, and engineering conventions, continue to [docs/onboarding.md](docs/onboarding.md).
