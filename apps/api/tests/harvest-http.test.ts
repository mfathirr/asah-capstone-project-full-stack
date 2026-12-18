import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAdminAuthMiddleware } from '../src/middleware/admin-auth.js';
import { HttpError } from '../src/middleware/error-handler.js';
import type { HarvestRecord } from '../src/repositories/harvest.repository.js';
import { createHarvestHttp } from '../src/routes/harvest.js';
import type { AuthService } from '../src/services/auth.service.js';
import type { HarvestService } from '../src/services/harvest.service.js';
import { getTodayJakartaYmd } from '../src/validation/harvest.js';

const environment = {
  NODE_ENV: 'test' as const,
  CLIENT_ORIGIN: 'http://localhost:5173',
};

const sampleHarvestId = '33333333-3333-4333-8333-333333333333';

const sampleHarvest: HarvestRecord = {
  id: sampleHarvestId,
  id_panen: 'PN001',
  tanggal_panen: '2026-11-24',
  jumlah_ekor: 100,
  berat_kg: 36.5,
  kolam: 'Kolam Budidaya 1',
  catatan: '80 ekor layak jual, 20 ekor dikembalikan ke kolam budidaya.',
  sumber_data: 'sistem',
  dibuat_oleh: 'admin-1',
  nama_pembuat: 'Pemilik',
  diperbarui_oleh: 'admin-1',
  nama_pembaru: 'Pemilik',
  dibuat_pada: '2026-11-24T08:00:00+07:00',
  diperbarui_pada: '2026-11-24T08:00:00+07:00',
};

const csrf = { 'X-CSRF-Protection': '1', Origin: environment.CLIENT_ORIGIN };

function setup(
  authenticated = true,
  rateLimitConfig?: { windowMs: number; limit: number },
  dsApiKey?: string,
) {
  const authService: Pick<AuthService, 'authenticate'> = {
    authenticate: authenticated
      ? vi.fn().mockResolvedValue({
          user: {
            id: 'admin-1',
            name: 'Pemilik',
            email: 'admin@example.test',
            role: 'admin' as const,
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

  const harvestService: HarvestService = {
    createHarvest: vi.fn().mockResolvedValue({
      panen: sampleHarvest,
      message: 'Catatan panen berhasil disimpan.',
    }),
    listHarvests: vi.fn().mockResolvedValue({
      panen: [sampleHarvest],
      ringkasan: {
        total_berat_kg: 36.5,
        total_ekor: 100,
      },
      paginasi: { halaman: 1, batas: 20, total: 1, total_halaman: 1 },
      mengandung_data_contoh: false,
    }),
    updateHarvest: vi.fn().mockResolvedValue({
      panen: { ...sampleHarvest, kolam: 'Kolam Budidaya 2' },
      message: 'Catatan panen berhasil diperbarui.',
    }),
    deleteHarvest: vi.fn().mockResolvedValue({
      id_terhapus: sampleHarvestId,
      message: 'Catatan panen berhasil dihapus.',
    }),
  };

  const middleware = createAdminAuthMiddleware(
    authService,
    environment.CLIENT_ORIGIN,
    dsApiKey,
  );
  const harvestRouter = createHarvestHttp(
    harvestService,
    middleware,
    rateLimitConfig,
  );
  const app = createApp(
    environment,
    undefined,
    undefined,
    undefined,
    harvestRouter,
  );

  return { app, harvestService };
}

function getTomorrowJakartaYmd(): string {
  const today = getTodayJakartaYmd();
  const [y, m, d] = today.split('-').map(Number);
  const next = new Date(Date.UTC(y!, m! - 1, d! + 1));
  return next.toISOString().slice(0, 10);
}

describe('harvest HTTP contract', () => {
  it('rejects unauthenticated and non-CSRF requests', async () => {
    const { app } = setup(false);
    await request(app).get('/api/v1/admin/harvests').expect(401);
    await request(app)
      .post('/api/v1/admin/harvests')
      .set(csrf)
      .send({
        tanggal_panen: '2026-11-24',
        jumlah_ekor: 100,
        berat_kg: 36.5,
      })
      .expect(401);

    const authed = setup(true);
    await request(authed.app)
      .post('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .send({
        tanggal_panen: '2026-11-24',
        jumlah_ekor: 100,
        berat_kg: 36.5,
      })
      .expect(403);
  });

  it('supports DS_API_KEY read-only GET with semua=true & sumber_data and blocks POST/DELETE', async () => {
    const dsKey = 'ds-harvest-key-123456';
    const { app, harvestService } = setup(false, undefined, dsKey);

    await request(app)
      .get('/api/v1/admin/harvests')
      .set('X-API-Key', dsKey)
      .query({ semua: 'true', sumber_data: 'sistem' })
      .expect(200);

    expect(harvestService.listHarvests).toHaveBeenCalledWith({
      sumber_data: 'sistem',
      halaman: 1,
      batas: 20,
      semua: true,
    });

    await request(app)
      .post('/api/v1/admin/harvests')
      .set('X-API-Key', dsKey)
      .set(csrf)
      .send({ tanggal_panen: '2026-11-24', jumlah_ekor: 10, berat_kg: 5 })
      .expect(403)
      .expect((res) => {
        expect(res.body.error.code).toBe('READ_ONLY_API_KEY');
      });
  });

  it('creates, lists, updates, and deletes harvest records', async () => {
    const { app, harvestService } = setup();
    const today = getTodayJakartaYmd();

    const createRes = await request(app)
      .post('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        tanggal_panen: today,
        jumlah_ekor: 100,
        berat_kg: 36.5,
        kolam: '  Kolam Budidaya 1  ',
        catatan: '  Sortir pagi  ',
      })
      .expect(201);

    expect(createRes.headers['cache-control']).toBe('no-store');
    expect(harvestService.createHarvest).toHaveBeenCalledWith('admin-1', {
      tanggal_panen: today,
      jumlah_ekor: 100,
      berat_kg: 36.5,
      kolam: 'Kolam Budidaya 1',
      catatan: 'Sortir pagi',
    });
    expect(createRes.body.data.message).toBe(
      'Catatan panen berhasil disimpan.',
    );

    const listRes = await request(app)
      .get('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .query({
        tanggal_mulai: '2026-11-01',
        tanggal_akhir: today,
        kolam: '  Budidaya 1 ',
        halaman: '2',
        batas: '10',
      })
      .expect(200);

    expect(listRes.headers['cache-control']).toBe('no-store');
    expect(harvestService.listHarvests).toHaveBeenCalledWith({
      tanggal_mulai: '2026-11-01',
      tanggal_akhir: today,
      kolam: 'Budidaya 1',
      halaman: 2,
      batas: 10,
      semua: false,
    });
    expect(listRes.body.data.ringkasan).toEqual({
      total_berat_kg: 36.5,
      total_ekor: 100,
    });

    const updateRes = await request(app)
      .put(`/api/v1/admin/harvests/${sampleHarvestId}`)
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        tanggal_panen: today,
        jumlah_ekor: 95,
        berat_kg: 35.25,
        kolam: 'Kolam Budidaya 2',
      })
      .expect(200);

    expect(harvestService.updateHarvest).toHaveBeenCalledWith(
      sampleHarvestId,
      'admin-1',
      {
        tanggal_panen: today,
        jumlah_ekor: 95,
        berat_kg: 35.25,
        kolam: 'Kolam Budidaya 2',
        catatan: '',
      },
    );
    expect(updateRes.body.data.message).toBe(
      'Catatan panen berhasil diperbarui.',
    );

    const deleteRes = await request(app)
      .delete(`/api/v1/admin/harvests/${sampleHarvestId}`)
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .expect(200);

    expect(harvestService.deleteHarvest).toHaveBeenCalledWith(sampleHarvestId);
    expect(deleteRes.body.data.id_terhapus).toBe(sampleHarvestId);
  });

  it('validates payloads, route params, query filters, and propagates 404', async () => {
    const { app, harvestService } = setup();

    const futureDateRes = await request(app)
      .post('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        tanggal_panen: getTomorrowJakartaYmd(),
        jumlah_ekor: 10,
        berat_kg: 4.5,
      })
      .expect(400);

    expect(futureDateRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(futureDateRes.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'body.tanggal_panen' }),
      ]),
    );

    const invalidNumbersRes = await request(app)
      .post('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        tanggal_panen: '2026-02-30',
        jumlah_ekor: 0,
        berat_kg: 12.345,
      })
      .expect(400);

    expect(invalidNumbersRes.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'body.tanggal_panen' }),
        expect.objectContaining({ path: 'body.jumlah_ekor' }),
        expect.objectContaining({ path: 'body.berat_kg' }),
      ]),
    );

    await request(app)
      .put('/api/v1/admin/harvests/not-a-uuid')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        tanggal_panen: '2026-11-24',
        jumlah_ekor: 10,
        berat_kg: 4.5,
      })
      .expect(400);

    await request(app)
      .get('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .query({ tanggal_mulai: '2026-11-25', tanggal_akhir: '2026-11-20' })
      .expect(400);

    expect(harvestService.createHarvest).not.toHaveBeenCalled();
    expect(harvestService.updateHarvest).not.toHaveBeenCalled();
    expect(harvestService.listHarvests).not.toHaveBeenCalled();

    vi.mocked(harvestService.deleteHarvest).mockRejectedValueOnce(
      new HttpError(404, 'HARVEST_NOT_FOUND', 'Catatan panen tidak ditemukan.'),
    );

    const missingRes = await request(app)
      .delete(`/api/v1/admin/harvests/${sampleHarvestId}`)
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .expect(404);

    expect(missingRes.body.error.code).toBe('HARVEST_NOT_FOUND');

    vi.mocked(harvestService.updateHarvest).mockRejectedValueOnce(
      new HttpError(404, 'HARVEST_NOT_FOUND', 'Catatan panen tidak ditemukan.'),
    );
    const missingUpdateRes = await request(app)
      .put(`/api/v1/admin/harvests/${sampleHarvestId}`)
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        tanggal_panen: '2026-11-24',
        jumlah_ekor: 10,
        berat_kg: 4.5,
      })
      .expect(404);
    expect(missingUpdateRes.body.error.code).toBe('HARVEST_NOT_FOUND');

    await request(app)
      .post('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        tanggal_panen: '2026-11-24',
        jumlah_ekor: 10,
        berat_kg: 4.5,
        kolam: 'K'.repeat(121),
        catatan: 'N'.repeat(1001),
      })
      .expect(400);

    await request(app)
      .get('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .query({ tanggal_mulai: '2026-02-30', halaman: '0', batas: '1001' })
      .expect(400);
  });

  it('enforces rate limiting on harvest admin endpoints', async () => {
    const { app } = setup(true, { windowMs: 60_000, limit: 2 });

    await request(app)
      .get('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .expect(200);
    await request(app)
      .get('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .expect(200);

    const limited = await request(app)
      .get('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
