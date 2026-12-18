import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAdminAuthMiddleware } from '../src/middleware/admin-auth.js';
import { HttpError } from '../src/middleware/error-handler.js';
import { createDashboardHttp } from '../src/routes/dashboard.js';
import type { AuthService } from '../src/services/auth.service.js';
import type {
  DashboardService,
  DashboardSummary,
} from '../src/services/dashboard.service.js';

const environment = {
  NODE_ENV: 'test' as const,
  CLIENT_ORIGIN: 'http://localhost:5173',
};

const sampleSummary: DashboardSummary = {
  periode: {
    tanggal_mulai: '2026-11-18',
    tanggal_akhir: '2026-11-24',
    granularitas_seri: 'hari',
  },
  ringkasan_stok: {
    saldo_kg: 26.9,
    saldo_ekor: 73,
    batas_stok_menipis_kg: 10,
    stok_menipis: false,
    harga_per_kg_rp: 45000,
  },
  penjualan: {
    jumlah_selesai: 38,
    total_rp: 4860000,
    total_berat_kg: 108,
    total_ekor: 274,
    rata_harga_per_kg_rp: 45000,
    rincian_metode_pengambilan: [
      {
        metode_pengambilan: 'lokasi',
        jumlah: 20,
        persentase: 53,
        berat_kg: 57,
        total_rp: 2565000,
      },
      {
        metode_pengambilan: 'cod',
        jumlah: 12,
        persentase: 31,
        berat_kg: 34,
        total_rp: 1530000,
      },
      {
        metode_pengambilan: 'antar',
        jumlah: 6,
        persentase: 16,
        berat_kg: 17,
        total_rp: 765000,
      },
    ],
    seri_kas_masuk: [
      {
        kunci: '2026-11-18',
        label: '18 Nov 2026',
        label_singkat: '18 Nov',
        label_ringkas: '18',
        tanggal_mulai: '2026-11-18',
        tanggal_akhir: '2026-11-18',
        total_rp: 540000,
        jumlah_transaksi: 4,
      },
    ],
  },
  kematian: {
    jumlah_kejadian: 2,
    berat_kg: 4.2,
    jumlah_ekor: 11,
    estimasi_kerugian_rp: 189000,
  },
  panen_vs_stok_masuk: {
    panen_berat_kg: 165,
    panen_ekor: 420,
    masuk_berat_kg: 124.5,
    masuk_ekor: 310,
  },
  mengandung_data_contoh: false,
};

const authHeader = { Authorization: 'Bearer valid-token' };

function setup(
  authenticated = true,
  role: 'admin' | 'customer' = 'admin',
  rateLimitConfig?: { windowMs: number; limit: number },
  dsApiKey?: string,
) {
  const authService: Pick<AuthService, 'authenticate'> = {
    authenticate: authenticated
      ? vi.fn().mockResolvedValue({
          user: {
            id: 'admin-1',
            name: 'Fathir',
            email: 'admin@example.test',
            role,
          },
          userId: 'admin-1',
          sessionId: 'session-1',
        })
      : vi
          .fn()
          .mockRejectedValue(
            new HttpError(401, 'UNAUTHENTICATED', 'Sesi tidak valid.'),
          ),
  };

  const dashboardService: DashboardService = {
    getSummary: vi.fn().mockResolvedValue(sampleSummary),
  };

  const router = createDashboardHttp(
    dashboardService,
    createAdminAuthMiddleware(authService, environment.CLIENT_ORIGIN, dsApiKey),
    rateLimitConfig,
  );
  const app = createApp(
    environment,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    router,
  );

  return { app, dashboardService };
}

describe('Dashboard HTTP API', () => {
  it('requires authentication and admin role on GET /api/v1/admin/dashboard/summary', async () => {
    const unauth = setup(false);
    await request(unauth.app)
      .get('/api/v1/admin/dashboard/summary')
      .expect(401);

    const customer = setup(true, 'customer');
    await request(customer.app)
      .get('/api/v1/admin/dashboard/summary')
      .set(authHeader)
      .expect(403);
  });

  it('allows DS_API_KEY read-only access to summary', async () => {
    const dsKey = 'ds-dashboard-key-1234';
    const { app } = setup(false, 'admin', undefined, dsKey);

    await request(app)
      .get('/api/v1/admin/dashboard/summary?sumber_data=sistem')
      .set('X-API-Key', dsKey)
      .expect(200);

    await request(app)
      .get('/api/v1/admin/dashboard/summary')
      .set('Authorization', `Bearer ${dsKey}`)
      .expect(200);
  });

  it('returns summary metrics and passes validated date filters', async () => {
    const { app, dashboardService } = setup();
    const res = await request(app)
      .get(
        '/api/v1/admin/dashboard/summary?tanggal_mulai=2026-11-18&tanggal_akhir=2026-11-24',
      )
      .set(authHeader)
      .expect(200);

    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data).toEqual(sampleSummary);
    expect(dashboardService.getSummary).toHaveBeenCalledWith({
      tanggal_mulai: '2026-11-18',
      tanggal_akhir: '2026-11-24',
    });
  });

  it('rejects inverted date ranges, future dates, oversized spans, and unknown query params', async () => {
    const { app, dashboardService } = setup();
    const res = await request(app)
      .get(
        '/api/v1/admin/dashboard/summary?tanggal_mulai=2026-11-25&tanggal_akhir=2026-11-24',
      )
      .set(authHeader)
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(dashboardService.getSummary).not.toHaveBeenCalled();

    await request(app)
      .get(
        '/api/v1/admin/dashboard/summary?tanggal_mulai=2026-01-01&tanggal_akhir=9999-12-31',
      )
      .set(authHeader)
      .expect(400);

    await request(app)
      .get(
        '/api/v1/admin/dashboard/summary?tanggal_mulai=1969-12-31&tanggal_akhir=1970-01-10',
      )
      .set(authHeader)
      .expect(400);

    await request(app)
      .get('/api/v1/admin/dashboard/summary?tanggal_mulai=2015-01-01')
      .set(authHeader)
      .expect(400);

    await request(app)
      .get(
        '/api/v1/admin/dashboard/summary?tanggal_mulai=2015-01-01&tanggal_akhir=2026-11-24',
      )
      .set(authHeader)
      .expect(400);

    await request(app)
      .get('/api/v1/admin/dashboard/summary?extra=1')
      .set(authHeader)
      .expect(400);
  });

  it('enforces rate limiting on dashboard summary', async () => {
    const { app } = setup(true, 'admin', { windowMs: 60_000, limit: 1 });
    await request(app)
      .get('/api/v1/admin/dashboard/summary')
      .set(authHeader)
      .expect(200);
    const limited = await request(app)
      .get('/api/v1/admin/dashboard/summary')
      .set(authHeader)
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
