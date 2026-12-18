# Free-Tier Deployment Guide (Vercel + Render + Neon)

This guide deploys the monorepo at **$0/month** for MVP and prototype workloads using **Vercel** (frontend + edge proxy), **Render** (Docker API), and **Neon** (managed PostgreSQL).

## Architecture

- **Vercel** ([vercel.json](../vercel.json)): Builds `@fullstack/seo` + `@fullstack/web` and serves the static SPA across three subdomains (`<domain>`, `admin.<domain>`, `developer.<domain>`). Serves `/` statically for instant load, applies security headers (`CSP`, `HSTS`, `X-Robots-Tag`), and proxies `/api/*` (plus storefront `/robots.txt`, `/sitemap.xml`, `/llms.txt`) same-origin to Render so `sameSite: 'lax'` refresh and developer cookies work without cross-site restrictions.
- **Render** ([render.yaml](../render.yaml), [deploy/api/Dockerfile](../deploy/api/Dockerfile), [deploy/api/start.sh](../deploy/api/start.sh)): Builds the Node 26 API container with `argon2` and `data/sintetis/*.csv`, runs the consolidated startup bootstrap (`apps/api/dist/scripts/bootstrap.js`) over a single PostgreSQL pool for `migrate up` plus idempotent admin/product (and optional synthetic demo) seeding, and serves direct `api.<domain>` requests for external DS/AI callers (`DS_API_KEY`).
- **Neon**: Persistent free-tier serverless PostgreSQL (`?sslmode=require`) without Render's 30-day free database expiry.

---

## 1. Replace Placeholder Domains in Repo Config

Before pushing to deploy, replace the placeholder domains (`example.com`, `admin.example.com`, `developer.example.com`, `api.example.com`) in:

1. [vercel.json](../vercel.json) (`headers` and `rewrites` host/destination entries)
2. [render.yaml](../render.yaml) (`domains` entry if deploying via Render Blueprint)

---

## 2. Provision Neon PostgreSQL

1. Create a free project in **Neon** (pick a region close to your Render region, e.g., Singapore).
2. Copy the **Connection String** (make sure `?sslmode=require` is included).
3. Keep this value ready as `DATABASE_URL` for Render.

---

## 3. Deploy the API on Render (Free Docker Web Service)

You can deploy either via **New → Blueprint** (using [render.yaml](../render.yaml)) or **New → Web Service** (Docker runtime pointing to `./deploy/api/Dockerfile` and Docker context `.`).

Configure the required environment variables in Render (see [deploy/api/.env.example](../deploy/api/.env.example) for the complete list):

- `NODE_ENV=production`, `PORT=3000`, `NODE_OPTIONS=--max-old-space-size=384`, `TRUST_PROXY=1`
- `CLIENT_ORIGIN=https://<domain>`
- `ADMIN_ORIGIN=https://admin.<domain>`
- `DEVELOPER_ORIGIN=https://developer.<domain>`
- `DATABASE_URL` (your Neon connection string)
- `JWT_SECRET` (generate with `openssl rand -hex 32`)
- `JWT_ISSUER=usaha-gurame-api`, `JWT_AUDIENCE=usaha-gurame-admin`
- `DEVELOPER_ACCESS_KEY` (12+ chars, e.g., `openssl rand -hex 16`)
- `DS_API_KEY` (optional 16+ chars, e.g., `openssl rand -hex 24`)
- `AUTO_SEED_PRODUCT=true`
- `AUTO_SEED_SYNTHETIC=false` _(set to `true` only on demo/staging environments to idempotently load `data/sintetis/*.csv` when operational tables are empty and `products.sumber_data` is still `'sintetis'`)_
- `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (15–128 chars; used once on startup if no admin user exists yet; `ADMIN_EMAIL` is also optionally used by synthetic seeding to resolve the attributing admin account)
- Rate-limit variables (`LOGIN_RATE_LIMIT`, etc. — prefilled in `render.yaml` / `deploy/api/.env.example`)

Attach custom domain `api.<domain>` in **Render → Settings → Custom Domains** and add the `CNAME` record at your DNS provider.

> **Startup Migrations & Seeding:** [deploy/api/start.sh](../deploy/api/start.sh) runs `node apps/api/dist/scripts/bootstrap.js` in a single process sharing one PostgreSQL pool: it executes `migrate up`, idempotent admin seeding (when `ADMIN_*` env vars are set), idempotent product seeding (`AUTO_SEED_PRODUCT=true`), and optional idempotent synthetic dataset seeding (`AUTO_SEED_SYNTHETIC=true`, default `false`). Synthetic startup seeding skips automatically if any operational row already exists or if the admin has already saved real store settings (`products.sumber_data !== 'sintetis'`), and logs a warning without failing startup if no admin account exists yet. After the first admin account is created, you may remove `ADMIN_PASSWORD` from Render if preferred.

---

## 4. Deploy the Web App on Vercel (Hobby / Free Tier)

1. Import the repository root in **Vercel** (`vercel.json` automatically sets `installCommand`, `buildCommand`, and `outputDirectory: apps/web/dist`).
2. Add these **Environment Variables** in Vercel:
   - `VITE_API_BASE_URL=/api/v1`
   - `VITE_ADMIN_HOST=admin.<domain>`
   - `VITE_DEVELOPER_HOST=developer.<domain>`
3. In **Vercel → Project Settings → Domains**, attach all three web domains and point their DNS records as instructed by Vercel:
   - `<domain>` (Customer Storefront)
   - `admin.<domain>` (Admin Portal)
   - `developer.<domain>` (Developer Portal)

---

## 5. Free-Tier Behavior & Useful Operations

- **Cold Starts:** Render free web services spin down after 15 minutes of inactivity (~30–60s wake-up) and Neon free compute scales to zero after 5 minutes (~1–2s wake-up). `/` loads immediately from Vercel's CDN, and `apps/web` uses a 65s Axios timeout so the initial API call waits cleanly for Render to wake up.
- **Manual Migrations / Seeding from Local Machine (Optional):**
  ```sh
  DATABASE_URL="postgresql://..." npm run db:migrate:up
  DATABASE_URL="postgresql://..." ADMIN_NAME="..." ADMIN_EMAIL="..." ADMIN_PASSWORD="..." npm run db:seed:admin
  DATABASE_URL="postgresql://..." npm run db:seed:product
  # Optional demo dataset (skips if operational rows or live product settings exist):
  DATABASE_URL="postgresql://..." npm run db:seed:synthetic
  # Destructive demo reset on production or remote DB hosts requires explicit opt-in:
  DATABASE_URL="postgresql://..." npm run db:seed:synthetic -- --reset --force-production
  ```
- **Database Backup:**
  ```sh
  pg_dump "postgresql://USER:PASSWORD@HOST.neon.tech/neondb?sslmode=require" > "backup_$(date +%F).sql"
  ```
