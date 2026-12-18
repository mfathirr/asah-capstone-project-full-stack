import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAdminAuthMiddleware } from '../src/middleware/admin-auth.js';
import { HttpError } from '../src/middleware/error-handler.js';
import type { InventoryMovement } from '../src/repositories/inventory.repository.js';
import type { AdminProduct } from '../src/repositories/product.repository.js';
import { createInventoryHttp } from '../src/routes/inventory.js';
import type { AuthService } from '../src/services/auth.service.js';
import type { InventoryService } from '../src/services/inventory.service.js';

const environment = {
  NODE_ENV: 'test' as const,
  CLIENT_ORIGIN: 'http://localhost:5173',
};

const sampleProduct: AdminProduct = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'gurame-segar',
  nama_produk: 'Ikan Gurame Segar',
  deskripsi: 'Gurame konsumsi dari kolam sendiri',
  harga_per_kg_rp: 47500,
  rata_ikan_per_kg: 3.9,
  minimal_pemesanan_kg: 1,
  batas_stok_menipis_kg: 10,
  saldo_kg: 30,
  saldo_ekor: 80,
  url_foto: null,
  nomor_whatsapp: '6281234567890',
  alamat: 'Kabupaten Jombang, Jawa Timur',
  jam_operasional: 'Senin–Minggu, 07.00–17.00 WIB',
  aktif: true,
  tanggal_update: '2026-11-24',
  sumber_data: 'sistem',
  ref_sumber: '',
  diperbarui_pada: '2026-11-24T14:30:00+07:00',
};

const sampleMovement: InventoryMovement = {
  id: '22222222-2222-4222-8222-222222222222',
  id_mutasi: 'MS0001',
  id_produk: sampleProduct.id,
  id_transaksi_ref: null,
  waktu: '2026-11-24T07:30:00+07:00',
  jenis: 'masuk',
  perubahan_kg: 30,
  perubahan_ekor: 80,
  saldo_kg: 30,
  saldo_ekor: 80,
  id_referensi: 'PN001',
  keterangan: 'Sortir Kolam Budidaya 1',
  dibuat_oleh: 'admin-1',
  admin: 'Pemilik',
  sumber_data: 'sistem',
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

  const inventoryService: InventoryService = {
    recordMovement: vi.fn().mockResolvedValue({
      produk: sampleProduct,
      mutasi: sampleMovement,
      message: 'Stok siap jual berhasil ditambahkan.',
    }),
    listMovements: vi.fn().mockResolvedValue({
      mutasi_stok: [sampleMovement],
      paginasi: { halaman: 1, batas: 20, total: 1, total_halaman: 1 },
      mengandung_data_contoh: false,
    }),
  };

  const middleware = createAdminAuthMiddleware(
    authService,
    environment.CLIENT_ORIGIN,
    dsApiKey,
  );
  const inventoryRouter = createInventoryHttp(
    inventoryService,
    middleware,
    rateLimitConfig,
  );
  const app = createApp(environment, undefined, undefined, inventoryRouter);

  return { app, authService, inventoryService };
}

describe('inventory HTTP contract', () => {
  it('rejects unauthenticated and non-CSRF requests', async () => {
    const { app } = setup(false);
    await request(app).get('/api/v1/admin/inventory/movements').expect(401);
    await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set(csrf)
      .send({ jenis: 'masuk', berat_kg: 5, jumlah_ekor: 12 })
      .expect(401);

    const authed = setup(true);
    await request(authed.app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .send({ jenis: 'masuk', berat_kg: 5, jumlah_ekor: 12 })
      .expect(403);

    const dsKey = 'ds-inventory-key-123456';
    const dsEnabled = setup(false, undefined, dsKey);
    await request(dsEnabled.app)
      .get('/api/v1/admin/inventory/movements?sumber_data=sistem')
      .set('X-API-Key', dsKey)
      .expect(200);
    await request(dsEnabled.app)
      .post('/api/v1/admin/inventory/movements')
      .set('X-API-Key', dsKey)
      .send({ jenis: 'masuk', berat_kg: 5, jumlah_ekor: 12 })
      .expect(403)
      .expect((res) => {
        expect(res.body.error.code).toBe('READ_ONLY_API_KEY');
      });
  });

  it('records masuk, kematian, and koreksi movements', async () => {
    const { app, inventoryService } = setup();

    const restockRes = await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        jenis: 'masuk',
        berat_kg: 30,
        jumlah_ekor: 80,
        id_referensi: ' PN001 ',
        keterangan: '  Sortir Kolam Budidaya 1  ',
      })
      .expect(201);

    expect(restockRes.headers['cache-control']).toBe('no-store');
    expect(inventoryService.recordMovement).toHaveBeenCalledWith('admin-1', {
      jenis: 'masuk',
      berat_kg: 30,
      jumlah_ekor: 80,
      id_referensi: 'PN001',
      keterangan: 'Sortir Kolam Budidaya 1',
    });
    expect(restockRes.body.data.message).toBe(
      'Stok siap jual berhasil ditambahkan.',
    );

    await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        jenis: 'kematian',
        berat_kg: 0.5,
        jumlah_ekor: 2,
      })
      .expect(201);

    expect(inventoryService.recordMovement).toHaveBeenLastCalledWith(
      'admin-1',
      {
        jenis: 'kematian',
        berat_kg: 0.5,
        jumlah_ekor: 2,
        keterangan: '',
      },
    );

    await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        jenis: 'koreksi',
        perubahan_kg: -0.3,
        perubahan_ekor: 0,
        keterangan: 'Susut bobot',
      })
      .expect(201);

    expect(inventoryService.recordMovement).toHaveBeenLastCalledWith(
      'admin-1',
      {
        jenis: 'koreksi',
        perubahan_kg: -0.3,
        perubahan_ekor: 0,
        keterangan: 'Susut bobot',
      },
    );
  });

  it('validates movement payloads and query parameters', async () => {
    const { app, inventoryService } = setup();

    const zeroRestock = await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({ jenis: 'masuk', berat_kg: 0, jumlah_ekor: 0 })
      .expect(400);

    expect(zeroRestock.body.error.code).toBe('VALIDATION_ERROR');
    expect(zeroRestock.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'body.berat_kg' }),
        expect.objectContaining({ path: 'body.jumlah_ekor' }),
      ]),
    );

    const zeroCorrection = await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        jenis: 'koreksi',
        perubahan_kg: 0,
        perubahan_ekor: 0,
        keterangan: 'Kosong',
      })
      .expect(400);

    expect(zeroCorrection.body.error.code).toBe('VALIDATION_ERROR');

    const correctionWithoutNotes = await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        jenis: 'koreksi',
        perubahan_kg: -0.3,
        perubahan_ekor: 0,
        keterangan: '   ',
      })
      .expect(400);

    expect(correctionWithoutNotes.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'body.keterangan' }),
      ]),
    );

    const threeDecimals = await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        jenis: 'masuk',
        berat_kg: 12.345,
        jumlah_ekor: 10,
      })
      .expect(400);

    expect(threeDecimals.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'body.berat_kg' }),
      ]),
    );

    const badDateRange = await request(app)
      .get('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .query({ tanggal_mulai: '2026-11-25', tanggal_akhir: '2026-11-20' })
      .expect(400);

    expect(badDateRange.body.error.code).toBe('VALIDATION_ERROR');
    expect(inventoryService.recordMovement).not.toHaveBeenCalled();
    expect(inventoryService.listMovements).not.toHaveBeenCalled();
  });

  it('lists paginated movements with validated filters and propagates 409', async () => {
    const { app, inventoryService } = setup();

    const listRes = await request(app)
      .get('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .query({
        jenis: 'kematian',
        tanggal_mulai: '2026-11-18',
        tanggal_akhir: '2026-11-24',
        halaman: '2',
        batas: '10',
      })
      .expect(200);

    expect(listRes.headers['cache-control']).toBe('no-store');
    expect(inventoryService.listMovements).toHaveBeenCalledWith({
      jenis: 'kematian',
      tanggal_mulai: '2026-11-18',
      tanggal_akhir: '2026-11-24',
      halaman: 2,
      batas: 10,
      semua: false,
    });

    vi.mocked(inventoryService.recordMovement).mockRejectedValueOnce(
      new HttpError(
        409,
        'INSUFFICIENT_INVENTORY',
        'Stok tidak mencukupi. Sisa stok saat ini: 1,00 kg (3 ekor).',
      ),
    );

    const conflictRes = await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({ jenis: 'kematian', berat_kg: 2, jumlah_ekor: 5 })
      .expect(409);

    expect(conflictRes.body.error.code).toBe('INSUFFICIENT_INVENTORY');
  });

  it('enforces rate limiting on inventory admin endpoints', async () => {
    const { app } = setup(true, { windowMs: 60_000, limit: 2 });

    await request(app)
      .get('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .expect(200);
    await request(app)
      .get('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .expect(200);

    const limited = await request(app)
      .get('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
