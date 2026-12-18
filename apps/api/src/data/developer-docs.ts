import {
  MAX_DASHBOARD_SPAN_DAYS,
  MIN_DASHBOARD_DATE,
} from '../validation/common.js';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export type EndpointAuthType = 'public' | 'admin' | 'cookie';

export interface ApiFieldDoc {
  name: string;
  type: 'string' | 'number' | 'integer' | 'boolean' | 'nullable-string';
  required: boolean;
  description: string;
  constraints?: string;
  example?: string | number | boolean | null;
}

export interface ApiResponseDoc {
  status: number;
  description: string;
  contentType: 'application/json' | 'text/csv';
  example: unknown;
}

export interface ApiErrorDoc {
  status: number;
  code: string;
  description: string;
}

export interface ApiEndpointDoc {
  id: string;
  tag: string;
  method: HttpMethod;
  path: string;
  summary: string;
  description: string;
  auth: EndpointAuthType;
  requiresCsrf: boolean;
  pathParams: ApiFieldDoc[];
  queryParams: ApiFieldDoc[];
  requestBody?: {
    description: string;
    fields: ApiFieldDoc[];
    example: Record<string, unknown>;
  };
  responses: ApiResponseDoc[];
  errorCodes: ApiErrorDoc[];
}

export interface GuideSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  table?: {
    headers: string[];
    rows: string[][];
  };
  codeBlock?: {
    language: string;
    title?: string;
    code: string;
  };
  callout?: {
    tone: 'info' | 'warning';
    title: string;
    body: string;
  };
}

export interface ProjectGuideDoc {
  slug: string;
  title: string;
  summary: string;
  sections: GuideSection[];
}

export interface DeveloperDocsPayload {
  title: string;
  version: string;
  basePath: string;
  guides: ProjectGuideDoc[];
  endpoints: ApiEndpointDoc[];
}

export const PROJECT_GUIDES: ProjectGuideDoc[] = [
  {
    slug: 'architecture-and-auth',
    title: 'Architecture & Auth Model',
    summary:
      'Subdomain routing, Express 5 + PostgreSQL API layering, JWT + rotating refresh cookies, read-only DS_API_KEY access, and CSRF protection.',
    sections: [
      {
        heading: 'Monorepo & Subdomain Topology',
        paragraphs: [
          'The platform runs as an npm workspaces monorepo with @fullstack/api (Express 5 + PostgreSQL) and @fullstack/web (React 19 + Vite + Tailwind CSS v4).',
          'In production, Vercel serves the React SPA across every frontend subdomain and proxies /api/* same-origin to the Dockerized Express API on Render (backed by Neon PostgreSQL).',
        ],
        table: {
          headers: ['Hostname', 'App Mode', 'Purpose'],
          rows: [
            [
              'Storefront (example.com)',
              'customer',
              'Public Gurame storefront, weight/price calculator, and WhatsApp order launcher.',
            ],
            [
              'Admin (admin.example.com)',
              'admin',
              'Pond-side admin portal for product settings, inventory, harvests, transactions, and KPI dashboard.',
            ],
            [
              'Developer (developer.example.com)',
              'developer',
              'Access-key protected API documentation, project guides, and live request runner.',
            ],
            [
              'API (api.example.com)',
              'api',
              'Direct Render Express 5 API origin (/api/v1/*) for DS/AI callers with strict CORS allowlist.',
            ],
          ],
        },
      },
      {
        heading: 'Authentication, Read-Only DS API Key & CSRF Protection',
        paragraphs: [
          'Admin sessions use short-lived HS256 Bearer JWT access tokens (15 minutes) held in memory, paired with a rotating HttpOnly refresh token cookie (admin_refresh, scoped to /api/v1/auth, 7 days).',
          'For Data Science & AI pipelines, GET endpoints and CSV exports under /api/v1/admin/* also accept a read-only DS_API_KEY via X-API-Key or Authorization: Bearer <DS_API_KEY>. Mutating endpoints (POST, PUT, DELETE) strictly reject DS_API_KEY and require an Admin Bearer JWT plus X-CSRF-Protection: 1 and Origin allowlist verification.',
        ],
        callout: {
          tone: 'warning',
          title: 'Testing Admin Endpoints in the Playground',
          body: 'Use the Auth panel in the top bar to sign in with admin credentials or paste an existing Bearer JWT. The playground keeps tokens in memory only and automatically attaches Authorization and X-CSRF-Protection: 1 headers.',
        },
      },
      {
        heading: 'Uniform Response Envelopes',
        paragraphs: [
          'Every JSON response wraps success payloads inside { "data": ... } and errors inside { "error": { "code", "message", "details"?, "meta"? } }. All domain keys, summary aggregations, and pagination envelopes use Indonesian snake_case aligned with the DS feature datasets, and operational timestamps are formatted in Asia/Jakarta ISO 8601 (+07:00).',
        ],
        codeBlock: {
          language: 'json',
          title: 'Standard Error Envelope',
          code: JSON.stringify(
            {
              error: {
                code: 'VALIDATION_ERROR',
                message: 'Data yang dikirim tidak valid.',
                details: [
                  {
                    path: 'body.berat_kg',
                    message: 'Berat (kg) tidak boleh kurang dari 0.01.',
                  },
                ],
              },
            },
            null,
            2,
          ),
        },
      },
    ],
  },
  {
    slug: 'domain-and-business-rules',
    title: 'Domain & Business Rules',
    summary:
      'How pond harvests, sellable inventory ledger, and off-site sales transactions align with DS feature columns.',
    sections: [
      {
        heading: 'Three-Module Operational Boundary',
        paragraphs: [
          'Usaha Gurame separates pond harvest logs from sellable stock and sales records so operational notes never corrupt financial or inventory balances. Live records written via the web/API carry sumber_data = "sistem".',
        ],
        bullets: [
          'Pond Harvests (/admin/harvests): Operational records of fish harvested from ponds (id_panen PN001+). Editing or deleting a harvest note never alters sellable stock.',
          'Sellable Inventory (/admin/inventory/movements): Append-only ledger (id_mutasi MS0001+) tracking masuk (+), kematian (-), koreksi (+/-), terjual (-), and batal_transaksi (+) with optional id_referensi linkage and stored admin operator name. Product stock balances (saldo_kg, saldo_ekor) update atomically under PostgreSQL row locking.',
          'Sales Transactions (/admin/transactions): Off-site sale records (id_transaksi TRX0001+, metode_pengambilan: lokasi, cod, antar). Creating a transaction atomically deducts sellable stock; voiding a completed transaction atomically restores stock via a batal_transaksi movement.',
        ],
      },
      {
        heading: 'Calendar, Timezone & Unit Conventions',
        paragraphs: [
          'All business dates (tanggal_panen, tanggal_transaksi, tanggal_update, and dashboard reporting buckets) operate in Asia/Jakarta (WIB, UTC+7) using YYYY-MM-DD strings and reject future dates. Operational timestamps (waktu, waktu_dicatat, waktu_dibatalkan) use ISO 8601 with +07:00 offset.',
          'Weights are stored and validated up to 2 decimal places in kilograms (kg), fish counts are whole integers (ekor), and prices/revenues are whole Indonesian Rupiah (IDR) integers.',
        ],
      },
    ],
  },
  {
    slug: 'quickstart-and-environments',
    title: 'Quickstart & Environments',
    summary:
      'Local development commands, environment variables, and DS/AI integration notes.',
    sections: [
      {
        heading: 'Local Development Workflow',
        paragraphs: [
          'In local development without VITE_ADMIN_HOST or VITE_DEVELOPER_HOST set, the web app runs in "all" mode—exposing the storefront (/), admin dashboard (/dashboard), and developer portal (/developer) on localhost:5173.',
        ],
        codeBlock: {
          language: 'sh',
          title: 'Bootstrap & Run Locally',
          code: [
            'npm install',
            'npm run db:migrate:up',
            'npm run db:seed:admin',
            'npm run db:seed:product',
            '# Optional: load synthetic demo dataset (supports -- --reset)',
            '# npm run db:seed:synthetic',
            'npm run dev',
          ].join('\n'),
        },
      },
      {
        heading: 'Environment Variables for Developer Portal & DS/AI Access',
        paragraphs: [
          'Set these variables in Render / Vercel (production) or apps/api/.env + apps/web/.env when enabling the dedicated developer.<domain> host or DS/AI pipeline API key.',
        ],
        table: {
          headers: ['Variable', 'Workspace', 'Description'],
          rows: [
            [
              'vercel.json hosts',
              'Vercel',
              'Custom subdomains attached to Vercel (e.g. developer.example.com) with /api/* proxied to Render.',
            ],
            [
              'VITE_DEVELOPER_HOST',
              'apps/web',
              'Hostname checked at runtime to activate developer mode at /.',
            ],
            [
              'DEVELOPER_ORIGIN',
              'apps/api',
              'Allowed HTTPS origin added to CORS and CSRF origin checks.',
            ],
            [
              'DEVELOPER_ACCESS_KEY',
              'apps/api',
              'Shared secret (min 12 chars) verified on POST /api/v1/developer/auth.',
            ],
            [
              'DS_API_KEY',
              'apps/api',
              'Optional read-only key (min 16 chars) allowing DS/AI GET & CSV export requests via X-API-Key or Bearer token.',
            ],
            [
              'AUTO_SEED_SYNTHETIC',
              'apps/api',
              'Defaults to false. When true, bootstrap.js idempotently seeds data/sintetis/*.csv if operational tables are empty and products.sumber_data is still sintetis.',
            ],
          ],
        },
      },
    ],
  },
];

export const API_ENDPOINTS: ApiEndpointDoc[] = [
  {
    id: 'system-health',
    tag: 'System',
    method: 'GET',
    path: '/health',
    summary: 'API health check',
    description:
      'Verifies that the Express API process is running and able to respond to HTTP probes.',
    auth: 'public',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [],
    responses: [
      {
        status: 200,
        description: 'Service is healthy.',
        contentType: 'application/json',
        example: { data: { status: 'ok' } },
      },
    ],
    errorCodes: [],
  },
  {
    id: 'product-public-get',
    tag: 'Public Storefront',
    method: 'GET',
    path: '/product',
    summary: 'Get public Gurame storefront product',
    description:
      'Returns the active Gurame product pricing, live sellable stock availability (saldo_kg), store address, operating hours, source metadata, and normalized WhatsApp contact details.',
    auth: 'public',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [],
    responses: [
      {
        status: 200,
        description: 'Public product snapshot.',
        contentType: 'application/json',
        example: {
          data: {
            produk: {
              nama_produk: 'Ikan Gurame Segar',
              deskripsi: 'Gurame konsumsi dari kolam sendiri',
              harga_per_kg_rp: 47500,
              rata_ikan_per_kg: 3.9,
              minimal_pemesanan_kg: 1,
              saldo_kg: 23.02,
              url_foto: null,
              nomor_whatsapp: '6281234567890',
              alamat: 'Kabupaten Jombang, Jawa Timur',
              jam_operasional: 'Senin–Minggu, 07.00–17.00 WIB',
              tanggal_update: '2026-12-23',
              sumber_data: 'sintetis',
              ref_sumber: 'data contoh',
            },
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 404,
        code: 'PRODUCT_NOT_FOUND',
        description: 'Default product record has not been seeded yet.',
      },
    ],
  },
  {
    id: 'auth-login',
    tag: 'Authentication',
    method: 'POST',
    path: '/auth/login',
    summary: 'Sign in as admin',
    description:
      'Authenticates an admin user by email and password, returning a 15-minute Bearer access token and setting an HttpOnly rotating refresh cookie (admin_refresh).',
    auth: 'public',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description: 'Admin credentials.',
      fields: [
        {
          name: 'email',
          type: 'string',
          required: true,
          description: 'Admin email address (trimmed and lowercased).',
          constraints: 'Valid email, max 254 chars',
          example: 'admin@example.com',
        },
        {
          name: 'password',
          type: 'string',
          required: true,
          description: 'Admin account password.',
          constraints: 'Max 512 chars',
          example: 'your-admin-password',
        },
      ],
      example: {
        email: 'admin@example.com',
        password: 'your-admin-password',
      },
    },
    responses: [
      {
        status: 200,
        description: 'Authenticated session with Bearer access token.',
        contentType: 'application/json',
        example: {
          data: {
            accessToken: '<jwt-access-token>',
            expiresIn: 900,
            user: {
              id: '550e8400-e29b-41d4-a716-446655440000',
              name: 'Admin Usaha Gurame',
              email: 'admin@example.com',
              role: 'admin',
            },
            message: 'Berhasil masuk.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 401,
        code: 'INVALID_CREDENTIALS',
        description: 'Email or password is incorrect.',
      },
      {
        status: 403,
        code: 'FORBIDDEN_ORIGIN',
        description:
          'Missing X-CSRF-Protection: 1 header or disallowed Origin.',
      },
      {
        status: 429,
        code: 'RATE_LIMITED',
        description: 'Login rate limit exceeded.',
      },
    ],
  },
  {
    id: 'auth-refresh',
    tag: 'Authentication',
    method: 'POST',
    path: '/auth/refresh',
    summary: 'Rotate refresh cookie and issue new access token',
    description:
      'Reads the HttpOnly admin_refresh cookie, rotates the refresh session in PostgreSQL, and returns a fresh Bearer access token.',
    auth: 'cookie',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    responses: [
      {
        status: 200,
        description: 'Session refreshed.',
        contentType: 'application/json',
        example: {
          data: {
            accessToken: '<new-jwt-access-token>',
            expiresIn: 900,
            user: {
              id: '550e8400-e29b-41d4-a716-446655440000',
              name: 'Admin Usaha Gurame',
              email: 'admin@example.com',
              role: 'admin',
            },
            message: 'Sesi diperbarui.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 401,
        code: 'UNAUTHENTICATED',
        description: 'Missing, expired, or revoked refresh cookie.',
      },
      {
        status: 403,
        code: 'FORBIDDEN_ORIGIN',
        description:
          'Missing X-CSRF-Protection: 1 header or disallowed Origin.',
      },
    ],
  },
  {
    id: 'auth-logout',
    tag: 'Authentication',
    method: 'POST',
    path: '/auth/logout',
    summary: 'Revoke refresh session and clear cookie',
    description:
      'Revokes the active refresh token session if present and clears the admin_refresh cookie.',
    auth: 'cookie',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    responses: [
      {
        status: 200,
        description: 'Logged out.',
        contentType: 'application/json',
        example: { data: { message: 'Berhasil keluar.' } },
      },
    ],
    errorCodes: [
      {
        status: 403,
        code: 'FORBIDDEN_ORIGIN',
        description:
          'Missing X-CSRF-Protection: 1 header or disallowed Origin.',
      },
    ],
  },
  {
    id: 'auth-me',
    tag: 'Authentication',
    method: 'GET',
    path: '/auth/me',
    summary: 'Get authenticated admin profile',
    description:
      'Validates the Bearer JWT access token and returns the currently signed-in user profile.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [],
    responses: [
      {
        status: 200,
        description: 'Authenticated user.',
        contentType: 'application/json',
        example: {
          data: {
            user: {
              id: '550e8400-e29b-41d4-a716-446655440000',
              name: 'Admin Usaha Gurame',
              email: 'admin@example.com',
              role: 'admin',
            },
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 401,
        code: 'UNAUTHENTICATED',
        description: 'Missing or invalid Bearer JWT.',
      },
    ],
  },
  {
    id: 'auth-change-password',
    tag: 'Authentication',
    method: 'POST',
    path: '/auth/change-password',
    summary: 'Change admin password',
    description:
      'Verifies currentPassword, updates the password hash (Argon2id), revokes all active sessions, and clears the refresh cookie.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description: 'Current and new password fields.',
      fields: [
        {
          name: 'currentPassword',
          type: 'string',
          required: true,
          description: 'Existing admin password.',
          constraints: 'Max 512 chars',
          example: 'old-admin-password',
        },
        {
          name: 'newPassword',
          type: 'string',
          required: true,
          description: 'New admin password.',
          constraints: '15-128 chars',
          example: 'new-strong-password-15',
        },
        {
          name: 'confirmPassword',
          type: 'string',
          required: true,
          description: 'Must match newPassword.',
          constraints: 'Matches newPassword',
          example: 'new-strong-password-15',
        },
      ],
      example: {
        currentPassword: 'old-admin-password',
        newPassword: 'new-strong-password-15',
        confirmPassword: 'new-strong-password-15',
      },
    },
    responses: [
      {
        status: 200,
        description: 'Password changed.',
        contentType: 'application/json',
        example: {
          data: {
            message: 'Kata sandi berhasil diubah. Silakan masuk kembali.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 400,
        code: 'VALIDATION_ERROR',
        description: 'Password policy or confirmation mismatch.',
      },
      {
        status: 400,
        code: 'INCORRECT_PASSWORD',
        description: 'currentPassword does not match.',
      },
    ],
  },
  {
    id: 'auth-forgot-password',
    tag: 'Authentication',
    method: 'POST',
    path: '/auth/forgot-password',
    summary: 'Request password recovery email',
    description:
      'Queues an email password-reset link when SMTP is configured. Always returns 202 with a uniform acknowledgement to prevent account enumeration.',
    auth: 'public',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description: 'Registered admin email.',
      fields: [
        {
          name: 'email',
          type: 'string',
          required: true,
          description: 'Admin email address.',
          constraints: 'Valid email, max 254 chars',
          example: 'admin@example.com',
        },
      ],
      example: { email: 'admin@example.com' },
    },
    responses: [
      {
        status: 202,
        description: 'Recovery request accepted.',
        contentType: 'application/json',
        example: {
          data: {
            message:
              'Jika email terdaftar, tautan pemulihan akan dikirim. Periksa kotak masuk dan folder spam Anda.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 503,
        code: 'RECOVERY_UNAVAILABLE',
        description: 'SMTP settings are not configured on the server.',
      },
    ],
  },
  {
    id: 'auth-reset-password',
    tag: 'Authentication',
    method: 'POST',
    path: '/auth/reset-password',
    summary: 'Reset password using recovery token',
    description:
      'Consumes a 43-character base64url password reset token and sets a new admin password.',
    auth: 'public',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description: 'Recovery token and new password.',
      fields: [
        {
          name: 'token',
          type: 'string',
          required: true,
          description: '43-char recovery token from reset email.',
          constraints: '^[A-Za-z0-9_-]{43}$',
          example: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        },
        {
          name: 'newPassword',
          type: 'string',
          required: true,
          description: 'New admin password.',
          constraints: '15-128 chars',
          example: 'new-strong-password-15',
        },
        {
          name: 'confirmPassword',
          type: 'string',
          required: true,
          description: 'Must match newPassword.',
          constraints: 'Matches newPassword',
          example: 'new-strong-password-15',
        },
      ],
      example: {
        token: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        newPassword: 'new-strong-password-15',
        confirmPassword: 'new-strong-password-15',
      },
    },
    responses: [
      {
        status: 200,
        description: 'Password reset completed.',
        contentType: 'application/json',
        example: {
          data: {
            message: 'Kata sandi berhasil diatur ulang. Silakan masuk.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 400,
        code: 'INVALID_RESET_TOKEN',
        description: 'Token is expired, already used, or invalid.',
      },
    ],
  },
  {
    id: 'admin-product-get',
    tag: 'Admin Product',
    method: 'GET',
    path: '/admin/product',
    summary: 'Get admin product & store settings',
    description:
      'Returns full product configuration including batas_stok_menipis_kg and live sellable stock totals (saldo_kg, saldo_ekor). Accepts Admin Bearer JWT or read-only DS_API_KEY.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [],
    responses: [
      {
        status: 200,
        description: 'Admin product configuration.',
        contentType: 'application/json',
        example: {
          data: {
            produk: {
              id: '550e8400-e29b-41d4-a716-446655440001',
              slug: 'gurame-segar',
              nama_produk: 'Ikan Gurame Segar',
              deskripsi: 'Gurame konsumsi dari kolam sendiri',
              harga_per_kg_rp: 47500,
              rata_ikan_per_kg: 3.9,
              minimal_pemesanan_kg: 1,
              batas_stok_menipis_kg: 10,
              saldo_kg: 23.02,
              saldo_ekor: 86,
              url_foto: null,
              nomor_whatsapp: '6281234567890',
              alamat: 'Kabupaten Jombang, Jawa Timur',
              jam_operasional: 'Senin–Minggu, 07.00–17.00 WIB',
              aktif: true,
              tanggal_update: '2026-12-23',
              sumber_data: 'sintetis',
              ref_sumber: 'data contoh',
              diperbarui_pada: '2026-12-23T10:00:00+07:00',
            },
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 401,
        code: 'UNAUTHENTICATED',
        description: 'Missing or expired admin Bearer JWT or DS_API_KEY.',
      },
    ],
  },
  {
    id: 'admin-product-put',
    tag: 'Admin Product',
    method: 'PUT',
    path: '/admin/product',
    summary: 'Update product & store settings',
    description:
      'Updates pricing, average fish per kg, minimum order, low stock threshold, WhatsApp number, and store details. Marks sumber_data as "sistem" and refreshes tanggal_update.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description: 'Full product settings payload.',
      fields: [
        {
          name: 'nama_produk',
          type: 'string',
          required: true,
          description: 'Display product name.',
          constraints: '1-120 chars',
          example: 'Ikan Gurame Segar',
        },
        {
          name: 'deskripsi',
          type: 'string',
          required: true,
          description: 'Storefront description (empty string allowed).',
          constraints: '0-2000 chars',
          example: 'Gurame konsumsi dari kolam sendiri',
        },
        {
          name: 'harga_per_kg_rp',
          type: 'integer',
          required: true,
          description: 'Price per kg in IDR.',
          constraints: 'Positive integer',
          example: 47500,
        },
        {
          name: 'rata_ikan_per_kg',
          type: 'number',
          required: true,
          description: 'Estimated fish headcount per kg.',
          constraints: '0.01 - 999.99 (max 2 decimals)',
          example: 3.9,
        },
        {
          name: 'minimal_pemesanan_kg',
          type: 'number',
          required: true,
          description: 'Minimum storefront order weight.',
          constraints: '0.01 - 9999.99 (max 2 decimals)',
          example: 1,
        },
        {
          name: 'batas_stok_menipis_kg',
          type: 'number',
          required: true,
          description: 'Threshold below which stock shows low-stock status.',
          constraints: '0 - 99999999.99 (max 2 decimals)',
          example: 10,
        },
        {
          name: 'url_foto',
          type: 'nullable-string',
          required: true,
          description: 'Optional HTTP(S) image URL or null.',
          constraints: 'HTTP/HTTPS URI max 2048 chars or null',
          example: null,
        },
        {
          name: 'nomor_whatsapp',
          type: 'string',
          required: true,
          description: 'Indonesian WhatsApp number (08... or 628...).',
          constraints: 'Normalized to 62...',
          example: '6281234567890',
        },
        {
          name: 'alamat',
          type: 'string',
          required: true,
          description: 'Store pickup address.',
          constraints: '0-500 chars',
          example: 'Kabupaten Jombang, Jawa Timur',
        },
        {
          name: 'jam_operasional',
          type: 'string',
          required: true,
          description: 'Store operating hours text.',
          constraints: '0-200 chars',
          example: 'Senin–Minggu, 07.00–17.00 WIB',
        },
      ],
      example: {
        nama_produk: 'Ikan Gurame Segar',
        deskripsi: 'Gurame konsumsi dari kolam sendiri',
        harga_per_kg_rp: 47500,
        rata_ikan_per_kg: 3.9,
        minimal_pemesanan_kg: 1,
        batas_stok_menipis_kg: 10,
        url_foto: null,
        nomor_whatsapp: '6281234567890',
        alamat: 'Kabupaten Jombang, Jawa Timur',
        jam_operasional: 'Senin–Minggu, 07.00–17.00 WIB',
      },
    },
    responses: [
      {
        status: 200,
        description: 'Updated product settings.',
        contentType: 'application/json',
        example: {
          data: {
            produk: {
              slug: 'gurame-segar',
              nama_produk: 'Ikan Gurame Segar',
              harga_per_kg_rp: 47500,
              sumber_data: 'sistem',
            },
            message: 'Pengaturan produk dan toko berhasil disimpan.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 400,
        code: 'VALIDATION_ERROR',
        description: 'Invalid field values or malformed WhatsApp number.',
      },
      {
        status: 404,
        code: 'PRODUCT_NOT_FOUND',
        description: 'Primary product row is missing (run db:seed:product).',
      },
    ],
  },
  {
    id: 'admin-inventory-list',
    tag: 'Admin Inventory',
    method: 'GET',
    path: '/admin/inventory/movements',
    summary: 'List inventory ledger movements',
    description:
      'Returns paginated (or full via semua=true) stock ledger entries filtered optionally by jenis, sumber_data, and Jakarta calendar date range. Accepts Admin Bearer JWT or read-only DS_API_KEY.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [
      {
        name: 'jenis',
        type: 'string',
        required: false,
        description:
          'Filter by movement type: masuk | kematian | koreksi | terjual | batal_transaksi.',
        example: 'masuk',
      },
      {
        name: 'tanggal_mulai',
        type: 'string',
        required: false,
        description: 'Start date in YYYY-MM-DD.',
        example: '2026-12-01',
      },
      {
        name: 'tanggal_akhir',
        type: 'string',
        required: false,
        description: 'End date in YYYY-MM-DD.',
        example: '2026-12-05',
      },
      {
        name: 'sumber_data',
        type: 'string',
        required: false,
        description: 'Filter by source label: sintetis | asli | sistem.',
        example: 'sistem',
      },
      {
        name: 'halaman',
        type: 'integer',
        required: false,
        description: 'Page number (default 1).',
        example: 1,
      },
      {
        name: 'batas',
        type: 'integer',
        required: false,
        description: 'Items per page (1-1000, default 20).',
        example: 20,
      },
      {
        name: 'semua',
        type: 'boolean',
        required: false,
        description:
          'When true, returns all matching rows up to 2,000 rows for DS/AI ingestion (use CSV export for larger datasets).',
        example: false,
      },
    ],
    responses: [
      {
        status: 200,
        description: 'Paginated movement history.',
        contentType: 'application/json',
        example: {
          data: {
            mutasi_stok: [],
            paginasi: { halaman: 1, batas: 20, total: 0, total_halaman: 1 },
            mengandung_data_contoh: false,
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 400,
        code: 'VALIDATION_ERROR',
        description: 'Invalid date range or filter parameter.',
      },
    ],
  },
  {
    id: 'admin-inventory-create',
    tag: 'Admin Inventory',
    method: 'POST',
    path: '/admin/inventory/movements',
    summary: 'Record manual stock movement',
    description:
      'Atomically records a masuk (+), kematian (-), or koreksi (+/-) movement against sellable stock. Rejects adjustments that would make stock negative.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description:
        'Use berat_kg & jumlah_ekor (with optional id_referensi) for masuk/kematian, or signed perubahan_kg & perubahan_ekor (with required keterangan) for koreksi.',
      fields: [
        {
          name: 'jenis',
          type: 'string',
          required: true,
          description: 'masuk | kematian | koreksi',
          example: 'masuk',
        },
        {
          name: 'berat_kg',
          type: 'number',
          required: false,
          description: 'Required for masuk or kematian (> 0).',
          constraints: '0.01 - 99999999.99',
          example: 15.5,
        },
        {
          name: 'jumlah_ekor',
          type: 'integer',
          required: false,
          description: 'Required for masuk or kematian (>= 1).',
          constraints: 'Positive integer',
          example: 30,
        },
        {
          name: 'perubahan_kg',
          type: 'number',
          required: false,
          description: 'Signed delta for koreksi.',
          example: -0.5,
        },
        {
          name: 'perubahan_ekor',
          type: 'integer',
          required: false,
          description: 'Signed delta for koreksi.',
          example: -1,
        },
        {
          name: 'id_referensi',
          type: 'nullable-string',
          required: false,
          description:
            'Optional reference code for masuk only (e.g. PN001). Must be omitted for kematian and koreksi.',
          constraints: 'Max 64 chars',
          example: 'PN001',
        },
        {
          name: 'keterangan',
          type: 'string',
          required: false,
          description: 'Optional for masuk/kematian; required for koreksi.',
          constraints: 'Max 500 chars',
          example: 'Hasil sortir panen Kolam Budidaya 1',
        },
      ],
      example: {
        jenis: 'masuk',
        berat_kg: 15.5,
        jumlah_ekor: 30,
        id_referensi: 'PN001',
        keterangan: 'Hasil sortir panen Kolam Budidaya 1',
      },
    },
    responses: [
      {
        status: 201,
        description: 'Stock movement recorded and product totals updated.',
        contentType: 'application/json',
        example: {
          data: {
            produk: { saldo_kg: 58, saldo_ekor: 115 },
            mutasi: {
              id: '550e8400-e29b-41d4-a716-446655440010',
              id_mutasi: 'MS0001',
              waktu: '2026-12-11T08:30:00+07:00',
              jenis: 'masuk',
              perubahan_kg: 15.5,
              perubahan_ekor: 30,
              saldo_kg: 58,
              saldo_ekor: 115,
              id_referensi: 'PN001',
              admin: 'Pemilik',
              sumber_data: 'sistem',
            },
            message: 'Stok siap jual berhasil ditambahkan.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 409,
        code: 'INSUFFICIENT_INVENTORY',
        description:
          'Resulting sellable weight or fish count would be negative.',
      },
    ],
  },
  {
    id: 'admin-harvests-list',
    tag: 'Admin Harvests',
    method: 'GET',
    path: '/admin/harvests',
    summary: 'List pond harvest operational notes',
    description:
      'Returns paginated (or full via semua=true) pond harvest records and aggregate period summary. Accepts Admin Bearer JWT or read-only DS_API_KEY.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [
      {
        name: 'tanggal_mulai',
        type: 'string',
        required: false,
        description: 'Start date in YYYY-MM-DD.',
        example: '2026-12-01',
      },
      {
        name: 'tanggal_akhir',
        type: 'string',
        required: false,
        description: 'End date in YYYY-MM-DD.',
        example: '2026-12-05',
      },
      {
        name: 'kolam',
        type: 'string',
        required: false,
        description: 'Filter by pond location substring.',
        example: 'Kolam Budidaya 1',
      },
      {
        name: 'sumber_data',
        type: 'string',
        required: false,
        description: 'Filter by source label: sintetis | asli | sistem.',
        example: 'sistem',
      },
      {
        name: 'halaman',
        type: 'integer',
        required: false,
        description: 'Page number (default 1).',
        example: 1,
      },
      {
        name: 'batas',
        type: 'integer',
        required: false,
        description: 'Page size (1-1000, default 20).',
        example: 20,
      },
      {
        name: 'semua',
        type: 'boolean',
        required: false,
        description:
          'When true, returns all matching rows up to 2,000 rows for DS/AI ingestion (use CSV export for larger datasets).',
        example: false,
      },
    ],
    responses: [
      {
        status: 200,
        description: 'Harvest records and period totals.',
        contentType: 'application/json',
        example: {
          data: {
            panen: [],
            ringkasan: { total_berat_kg: 0, total_ekor: 0 },
            paginasi: { halaman: 1, batas: 20, total: 0, total_halaman: 1 },
            mengandung_data_contoh: false,
          },
        },
      },
    ],
    errorCodes: [],
  },
  {
    id: 'admin-harvests-create',
    tag: 'Admin Harvests',
    method: 'POST',
    path: '/admin/harvests',
    summary: 'Create pond harvest record',
    description:
      'Creates a pond harvest operational note for today or a past Jakarta date.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description: 'Harvest payload.',
      fields: [
        {
          name: 'tanggal_panen',
          type: 'string',
          required: true,
          description: 'YYYY-MM-DD (today or past in Asia/Jakarta).',
          example: '2026-12-05',
        },
        {
          name: 'jumlah_ekor',
          type: 'integer',
          required: true,
          description: 'Number of harvested fish (ekor).',
          example: 40,
        },
        {
          name: 'berat_kg',
          type: 'number',
          required: true,
          description: 'Total harvested weight (kg).',
          example: 20.5,
        },
        {
          name: 'kolam',
          type: 'string',
          required: false,
          description: 'Pond identifier (e.g. Kolam Budidaya 1).',
          example: 'Kolam Budidaya 1',
        },
        {
          name: 'catatan',
          type: 'string',
          required: false,
          description: 'Operational notes.',
          example: 'Panen pagi kualitas baik',
        },
      ],
      example: {
        tanggal_panen: '2026-12-05',
        jumlah_ekor: 40,
        berat_kg: 20.5,
        kolam: 'Kolam Budidaya 1',
        catatan: 'Panen pagi kualitas baik',
      },
    },
    responses: [
      {
        status: 201,
        description: 'Harvest created.',
        contentType: 'application/json',
        example: {
          data: {
            panen: {
              id: '550e8400-e29b-41d4-a716-446655440020',
              id_panen: 'PN001',
              tanggal_panen: '2026-12-05',
              jumlah_ekor: 40,
              berat_kg: 20.5,
              sumber_data: 'sistem',
            },
            message: 'Catatan panen berhasil disimpan.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 400,
        code: 'VALIDATION_ERROR',
        description: 'Future date or invalid numeric field.',
      },
    ],
  },
  {
    id: 'admin-harvests-update',
    tag: 'Admin Harvests',
    method: 'PUT',
    path: '/admin/harvests/:id',
    summary: 'Update pond harvest record',
    description: 'Replaces fields on an existing pond harvest note by UUID.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [
      {
        name: 'id',
        type: 'string',
        required: true,
        description: 'Harvest UUID.',
        example: '550e8400-e29b-41d4-a716-446655440020',
      },
    ],
    queryParams: [],
    requestBody: {
      description: 'Updated harvest fields.',
      fields: [
        {
          name: 'tanggal_panen',
          type: 'string',
          required: true,
          description: 'YYYY-MM-DD (today or past in Asia/Jakarta).',
          example: '2026-12-05',
        },
        {
          name: 'jumlah_ekor',
          type: 'integer',
          required: true,
          description: 'Number of harvested fish (ekor).',
          example: 42,
        },
        {
          name: 'berat_kg',
          type: 'number',
          required: true,
          description: 'Total harvested weight (kg).',
          example: 21.0,
        },
        {
          name: 'kolam',
          type: 'string',
          required: false,
          description: 'Pond identifier.',
          example: 'Kolam Budidaya 1',
        },
        {
          name: 'catatan',
          type: 'string',
          required: false,
          description: 'Operational notes.',
          example: 'Pembaruan timbangan',
        },
      ],
      example: {
        tanggal_panen: '2026-12-05',
        jumlah_ekor: 42,
        berat_kg: 21.0,
        kolam: 'Kolam Budidaya 1',
        catatan: 'Pembaruan timbangan',
      },
    },
    responses: [
      {
        status: 200,
        description: 'Harvest updated.',
        contentType: 'application/json',
        example: {
          data: {
            panen: { id: '550e8400-e29b-41d4-a716-446655440020' },
            message: 'Catatan panen berhasil diperbarui.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 404,
        code: 'HARVEST_NOT_FOUND',
        description: 'Harvest record does not exist.',
      },
    ],
  },
  {
    id: 'admin-harvests-delete',
    tag: 'Admin Harvests',
    method: 'DELETE',
    path: '/admin/harvests/:id',
    summary: 'Delete pond harvest record',
    description:
      'Deletes a pond harvest operational note by UUID without touching sellable inventory.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [
      {
        name: 'id',
        type: 'string',
        required: true,
        description: 'Harvest UUID.',
        example: '550e8400-e29b-41d4-a716-446655440020',
      },
    ],
    queryParams: [],
    responses: [
      {
        status: 200,
        description: 'Harvest deleted.',
        contentType: 'application/json',
        example: {
          data: {
            id_terhapus: '550e8400-e29b-41d4-a716-446655440020',
            message: 'Catatan panen berhasil dihapus.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 404,
        code: 'HARVEST_NOT_FOUND',
        description: 'Harvest record does not exist.',
      },
    ],
  },
  {
    id: 'admin-transactions-list',
    tag: 'Admin Transactions',
    method: 'GET',
    path: '/admin/transactions',
    summary: 'List sales transactions',
    description:
      'Returns paginated (or full via semua=true) sales transactions filtered by date range, metode_pengambilan, status, or sumber_data along with summary totals. Accepts Admin Bearer JWT or read-only DS_API_KEY.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [
      {
        name: 'tanggal_mulai',
        type: 'string',
        required: false,
        description: 'Start date YYYY-MM-DD.',
        example: '2026-12-01',
      },
      {
        name: 'tanggal_akhir',
        type: 'string',
        required: false,
        description: 'End date YYYY-MM-DD.',
        example: '2026-12-05',
      },
      {
        name: 'metode_pengambilan',
        type: 'string',
        required: false,
        description: 'lokasi | cod | antar',
        example: 'lokasi',
      },
      {
        name: 'status',
        type: 'string',
        required: false,
        description: 'selesai | dibatalkan',
        example: 'selesai',
      },
      {
        name: 'sumber_data',
        type: 'string',
        required: false,
        description: 'Filter by source label: sintetis | asli | sistem.',
        example: 'sistem',
      },
      {
        name: 'halaman',
        type: 'integer',
        required: false,
        description: 'Page number (default 1).',
        example: 1,
      },
      {
        name: 'batas',
        type: 'integer',
        required: false,
        description: 'Items per page (1-1000, default 20).',
        example: 20,
      },
      {
        name: 'semua',
        type: 'boolean',
        required: false,
        description:
          'When true, returns all matching rows up to 2,000 rows for DS/AI ingestion (use CSV export for larger datasets).',
        example: false,
      },
    ],
    responses: [
      {
        status: 200,
        description: 'Transactions list and summary.',
        contentType: 'application/json',
        example: {
          data: {
            transaksi: [],
            ringkasan: {
              jumlah_selesai: 0,
              total_rp: 0,
              total_berat_kg: 0,
              total_ekor: 0,
            },
            paginasi: { halaman: 1, batas: 20, total: 0, total_halaman: 1 },
            mengandung_data_contoh: false,
          },
        },
      },
    ],
    errorCodes: [],
  },
  {
    id: 'admin-transactions-create',
    tag: 'Admin Transactions',
    method: 'POST',
    path: '/admin/transactions',
    summary: 'Record sale transaction & deduct stock',
    description:
      'Creates a completed (selesai) sale transaction and atomically deducts sellable stock via a terjual inventory movement.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description: 'Off-site sale transaction details.',
      fields: [
        {
          name: 'tanggal_transaksi',
          type: 'string',
          required: true,
          description: 'YYYY-MM-DD (today or past in Asia/Jakarta).',
          example: '2026-12-05',
        },
        {
          name: 'jumlah_ekor',
          type: 'integer',
          required: true,
          description: 'Fish sold (ekor).',
          example: 4,
        },
        {
          name: 'berat_kg',
          type: 'number',
          required: true,
          description: 'Weight sold (kg).',
          example: 2.0,
        },
        {
          name: 'harga_per_kg_rp',
          type: 'integer',
          required: true,
          description: 'Agreed price per kg in IDR.',
          example: 47500,
        },
        {
          name: 'metode_pengambilan',
          type: 'string',
          required: true,
          description: 'lokasi | cod | antar',
          example: 'lokasi',
        },
        {
          name: 'nama_pembeli',
          type: 'string',
          required: false,
          description: 'Optional buyer name (max 120 chars).',
          example: 'Budi Santoso',
        },
        {
          name: 'catatan',
          type: 'string',
          required: false,
          description: 'Optional transaction notes.',
          example: 'Pembayaran tunai',
        },
      ],
      example: {
        tanggal_transaksi: '2026-12-05',
        jumlah_ekor: 4,
        berat_kg: 2.0,
        harga_per_kg_rp: 47500,
        metode_pengambilan: 'lokasi',
        nama_pembeli: 'Budi Santoso',
        catatan: 'Pembayaran tunai',
      },
    },
    responses: [
      {
        status: 201,
        description: 'Sale recorded and stock deducted.',
        contentType: 'application/json',
        example: {
          data: {
            transaksi: {
              id: '550e8400-e29b-41d4-a716-446655440030',
              id_transaksi: 'TRX0001',
              waktu_dicatat: '2026-12-05T08:30:00+07:00',
              status: 'selesai',
              total_rp: 95000,
              sumber_data: 'sistem',
            },
            produk: { saldo_kg: 21.02, saldo_ekor: 82 },
            mutasi: {
              id_mutasi: 'MS0002',
              jenis: 'terjual',
              perubahan_kg: -2.0,
              id_referensi: 'TRX0001',
            },
            message: 'Transaksi penjualan berhasil disimpan.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 400,
        code: 'VALIDATION_ERROR',
        description: 'Invalid transaction date, quantity, weight, or price.',
      },
      {
        status: 404,
        code: 'PRODUCT_NOT_FOUND',
        description: 'Primary product row is missing (run db:seed:product).',
      },
      {
        status: 409,
        code: 'INSUFFICIENT_INVENTORY',
        description:
          'Requested berat_kg or jumlah_ekor exceeds sellable stock.',
      },
    ],
  },
  {
    id: 'admin-transactions-void',
    tag: 'Admin Transactions',
    method: 'POST',
    path: '/admin/transactions/:id/void',
    summary: 'Void transaction and restore stock',
    description:
      'Marks a completed transaction as dibatalkan with a required reason and atomically restores stock via a batal_transaksi movement.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [
      {
        name: 'id',
        type: 'string',
        required: true,
        description: 'Transaction UUID.',
        example: '550e8400-e29b-41d4-a716-446655440030',
      },
    ],
    queryParams: [],
    requestBody: {
      description: 'Void reason payload.',
      fields: [
        {
          name: 'alasan_pembatalan',
          type: 'string',
          required: true,
          description: 'Reason for voiding the transaction (1-500 chars).',
          example: 'Pembeli batal mengambil',
        },
      ],
      example: {
        alasan_pembatalan: 'Pembeli batal mengambil',
      },
    },
    responses: [
      {
        status: 200,
        description: 'Transaction voided and stock restored.',
        contentType: 'application/json',
        example: {
          data: {
            transaksi: {
              id: '550e8400-e29b-41d4-a716-446655440030',
              id_transaksi: 'TRX0001',
              status: 'dibatalkan',
              waktu_dibatalkan: '2026-12-05T09:00:00+07:00',
            },
            produk: { saldo_kg: 23.02, saldo_ekor: 86 },
            mutasi: {
              id_mutasi: 'MS0003',
              jenis: 'batal_transaksi',
              perubahan_kg: 2.0,
              id_referensi: 'TRX0001',
            },
            message: 'Transaksi berhasil dibatalkan dan stok dipulihkan.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 404,
        code: 'TRANSACTION_NOT_FOUND',
        description: 'Transaction UUID does not exist.',
      },
      {
        status: 409,
        code: 'ALREADY_VOIDED',
        description: 'Transaction has already been voided.',
      },
    ],
  },
  {
    id: 'admin-dashboard-summary',
    tag: 'Admin Dashboard & Exports',
    method: 'GET',
    path: '/admin/dashboard/summary',
    summary: 'Get KPI summary & auto-bucketed trends',
    description: `Returns stock snapshot, completed sales volume & cash inflow breakdown, mortality loss, harvest vs restock totals, time-series buckets for up to ${MAX_DASHBOARD_SPAN_DAYS} days (5 years), and mengandung_data_contoh (true when aggregated metrics, synthetic product settings, or unfiltered live stock movements include sumber_data = "sintetis"). Accepts Admin Bearer JWT or read-only DS_API_KEY.`,
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [
      {
        name: 'tanggal_mulai',
        type: 'string',
        required: false,
        description: `Start date YYYY-MM-DD (>= ${MIN_DASHBOARD_DATE}, <= today WIB).`,
        example: '2026-11-05',
      },
      {
        name: 'tanggal_akhir',
        type: 'string',
        required: false,
        description: `End date YYYY-MM-DD (max ${MAX_DASHBOARD_SPAN_DAYS}-day span).`,
        example: '2026-12-05',
      },
      {
        name: 'sumber_data',
        type: 'string',
        required: false,
        description:
          'Filter aggregations by sumber_data (sintetis | asli | sistem).',
        example: 'sistem',
      },
    ],
    responses: [
      {
        status: 200,
        description: 'Dashboard KPI summary.',
        contentType: 'application/json',
        example: {
          data: {
            periode: {
              tanggal_mulai: '2026-11-05',
              tanggal_akhir: '2026-12-05',
              granularitas_seri: 'minggu',
            },
            ringkasan_stok: {
              saldo_kg: 23.02,
              saldo_ekor: 86,
              batas_stok_menipis_kg: 10,
              stok_menipis: false,
              harga_per_kg_rp: 47500,
            },
            penjualan: {
              jumlah_selesai: 24,
              total_rp: 4800000,
              total_berat_kg: 100,
              total_ekor: 390,
              rata_harga_per_kg_rp: 48000,
              rincian_metode_pengambilan: [
                {
                  metode_pengambilan: 'lokasi',
                  jumlah: 10,
                  persentase: 42,
                  berat_kg: 40,
                  total_rp: 1900000,
                },
              ],
              seri_kas_masuk: [],
            },
            kematian: {
              jumlah_kejadian: 1,
              berat_kg: 1.5,
              jumlah_ekor: 5,
              estimasi_kerugian_rp: 71250,
            },
            panen_vs_stok_masuk: {
              panen_berat_kg: 120,
              panen_ekor: 420,
              masuk_berat_kg: 90,
              masuk_ekor: 310,
            },
            mengandung_data_contoh: true,
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 400,
        code: 'VALIDATION_ERROR',
        description: `Span exceeds ${MAX_DASHBOARD_SPAN_DAYS} days (5 years) or date precedes ${MIN_DASHBOARD_DATE}.`,
      },
      {
        status: 404,
        code: 'PRODUCT_NOT_FOUND',
        description: 'Primary product row is missing (run db:seed:product).',
      },
    ],
  },
  {
    id: 'admin-export-transactions',
    tag: 'Admin Dashboard & Exports',
    method: 'GET',
    path: '/admin/exports/transactions.csv',
    summary: 'Export transactions CSV',
    description:
      'Streams filtered sales transactions as a formula-safe UTF-8 CSV file matching DS transaksi.csv columns. Accepts Admin Bearer JWT or read-only DS_API_KEY.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [
      {
        name: 'tanggal_mulai',
        type: 'string',
        required: false,
        description: 'Start date YYYY-MM-DD.',
        example: '2026-12-01',
      },
      {
        name: 'tanggal_akhir',
        type: 'string',
        required: false,
        description: 'End date YYYY-MM-DD.',
        example: '2026-12-05',
      },
      {
        name: 'metode_pengambilan',
        type: 'string',
        required: false,
        description: 'lokasi | cod | antar',
        example: 'lokasi',
      },
      {
        name: 'status',
        type: 'string',
        required: false,
        description: 'selesai | dibatalkan',
        example: 'selesai',
      },
      {
        name: 'sumber_data',
        type: 'string',
        required: false,
        description: 'sintetis | asli | sistem',
        example: 'sistem',
      },
    ],
    responses: [
      {
        status: 200,
        description: 'CSV attachment stream.',
        contentType: 'text/csv',
        example:
          'id_transaksi,tanggal_transaksi,waktu_dicatat,nama_pembeli,berat_kg,jumlah_ekor,harga_per_kg_rp,total_rp,metode_pengambilan,status,alasan_pembatalan,waktu_dibatalkan,catatan,sumber_data',
      },
    ],
    errorCodes: [],
  },
  {
    id: 'admin-export-harvests',
    tag: 'Admin Dashboard & Exports',
    method: 'GET',
    path: '/admin/exports/harvests.csv',
    summary: 'Export pond harvests CSV',
    description:
      'Streams filtered pond harvest operational notes as a formula-safe UTF-8 CSV file matching DS panen.csv columns. Accepts Admin Bearer JWT or read-only DS_API_KEY.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [
      {
        name: 'tanggal_mulai',
        type: 'string',
        required: false,
        description: 'Start date YYYY-MM-DD.',
        example: '2026-12-01',
      },
      {
        name: 'tanggal_akhir',
        type: 'string',
        required: false,
        description: 'End date YYYY-MM-DD.',
        example: '2026-12-05',
      },
      {
        name: 'kolam',
        type: 'string',
        required: false,
        description: 'Filter by pond location substring.',
        example: 'Kolam Budidaya 1',
      },
      {
        name: 'sumber_data',
        type: 'string',
        required: false,
        description: 'sintetis | asli | sistem',
        example: 'sistem',
      },
    ],
    responses: [
      {
        status: 200,
        description: 'CSV attachment stream.',
        contentType: 'text/csv',
        example:
          'id_panen,tanggal_panen,kolam,jumlah_ekor,berat_kg,catatan,sumber_data',
      },
    ],
    errorCodes: [],
  },
  {
    id: 'admin-export-movements',
    tag: 'Admin Dashboard & Exports',
    method: 'GET',
    path: '/admin/exports/inventory-movements.csv',
    summary: 'Export inventory movements CSV',
    description:
      'Streams filtered sellable inventory ledger entries as a formula-safe UTF-8 CSV file matching DS mutasi_stok.csv columns. Accepts Admin Bearer JWT or read-only DS_API_KEY.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [
      {
        name: 'jenis',
        type: 'string',
        required: false,
        description: 'masuk | kematian | koreksi | terjual | batal_transaksi',
        example: 'masuk',
      },
      {
        name: 'tanggal_mulai',
        type: 'string',
        required: false,
        description: 'Start date YYYY-MM-DD.',
        example: '2026-12-01',
      },
      {
        name: 'tanggal_akhir',
        type: 'string',
        required: false,
        description: 'End date YYYY-MM-DD.',
        example: '2026-12-05',
      },
      {
        name: 'sumber_data',
        type: 'string',
        required: false,
        description: 'sintetis | asli | sistem',
        example: 'sistem',
      },
    ],
    responses: [
      {
        status: 200,
        description: 'CSV attachment stream.',
        contentType: 'text/csv',
        example:
          'id_mutasi,waktu,jenis,perubahan_kg,perubahan_ekor,saldo_kg,saldo_ekor,id_referensi,keterangan,admin,sumber_data',
      },
    ],
    errorCodes: [],
  },
];

const CACHED_DOCS_PAYLOAD: DeveloperDocsPayload = {
  title: 'Usaha Gurame API & Developer Reference',
  version: '1.0.0',
  basePath: '/api/v1',
  guides: PROJECT_GUIDES,
  endpoints: API_ENDPOINTS,
};

export function getDeveloperDocsPayload(): DeveloperDocsPayload {
  return CACHED_DOCS_PAYLOAD;
}

function toOpenApiParamType(type: ApiFieldDoc['type']): {
  type: string | string[];
  nullable?: boolean;
} {
  if (type === 'nullable-string') {
    return { type: ['string', 'null'] };
  }
  return { type };
}

function toOpenApiPath(path: string): string {
  return path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

const openApiSpecCache = new Map<
  string,
  ReturnType<typeof createOpenApiSpec>
>();

export function buildOpenApiSpec(serverUrl: string) {
  const cached = openApiSpecCache.get(serverUrl);
  if (cached) return cached;
  const spec = createOpenApiSpec(serverUrl);
  if (openApiSpecCache.size < 16) {
    openApiSpecCache.set(serverUrl, spec);
  }
  return spec;
}

function createOpenApiSpec(serverUrl: string) {
  const paths: Record<string, Record<string, unknown>> = {};

  for (const endpoint of API_ENDPOINTS) {
    const openApiPath = toOpenApiPath(endpoint.path);
    const parameters = [
      ...endpoint.pathParams.map((param) => ({
        name: param.name,
        in: 'path',
        required: true,
        description: param.description,
        schema: toOpenApiParamType(param.type),
        example: param.example,
      })),
      ...endpoint.queryParams.map((param) => ({
        name: param.name,
        in: 'query',
        required: param.required,
        description: param.description,
        schema: toOpenApiParamType(param.type),
        example: param.example,
      })),
      ...(endpoint.requiresCsrf
        ? [
            {
              name: 'X-CSRF-Protection',
              in: 'header',
              required: true,
              description: 'CSRF defense header required on mutating routes.',
              schema: { type: 'string', enum: ['1'] },
              example: '1',
            },
          ]
        : []),
    ];

    const responses: Record<string, unknown> = {};
    for (const response of endpoint.responses) {
      responses[String(response.status)] = {
        description: response.description,
        content: {
          [response.contentType]: {
            example: response.example,
          },
        },
      };
    }

    for (const err of endpoint.errorCodes) {
      if (!responses[String(err.status)]) {
        responses[String(err.status)] = {
          description: err.description,
          content: {
            'application/json': {
              example: {
                error: { code: err.code, message: err.description },
              },
            },
          },
        };
      }
    }

    const operation: Record<string, unknown> = {
      operationId: endpoint.id,
      tags: [endpoint.tag],
      summary: endpoint.summary,
      description: endpoint.description,
      parameters,
      responses,
    };

    if (endpoint.auth === 'admin') {
      operation.security =
        endpoint.method === 'GET'
          ? [{ bearerAuth: [] }, { apiKeyAuth: [] }]
          : [{ bearerAuth: [] }];
    } else if (endpoint.auth === 'cookie') {
      operation.security = [{ cookieAuth: [] }];
    }

    if (endpoint.requestBody) {
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const field of endpoint.requestBody.fields) {
        properties[field.name] = {
          ...toOpenApiParamType(field.type),
          description: field.description,
          ...(field.example !== undefined ? { example: field.example } : {}),
        };
        if (field.required) required.push(field.name);
      }

      operation.requestBody = {
        required: true,
        description: endpoint.requestBody.description,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties,
              ...(required.length ? { required } : {}),
            },
            example: endpoint.requestBody.example,
          },
        },
      };
    }

    paths[openApiPath] ??= {};
    paths[openApiPath][endpoint.method.toLowerCase()] = operation;
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'Usaha Gurame API',
      version: '1.0.0',
      description:
        'Public storefront, authentication, pond-side admin operations, and DS/AI read-only data API for Usaha Gurame.',
    },
    servers: [{ url: serverUrl }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
        apiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
        },
        cookieAuth: {
          type: 'apiKey',
          in: 'cookie',
          name: 'admin_refresh',
        },
      },
    },
    paths,
  };
}
