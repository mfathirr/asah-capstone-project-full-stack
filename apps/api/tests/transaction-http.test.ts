import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAdminAuthMiddleware } from '../src/middleware/admin-auth.js';
import { HttpError } from '../src/middleware/error-handler.js';
import type { InventoryMovement } from '../src/repositories/inventory.repository.js';
import type { AdminProduct } from '../src/repositories/product.repository.js';
import type { TransactionRecord } from '../src/repositories/transaction.repository.js';
import { createTransactionHttp } from '../src/routes/transaction.js';
import type { AuthService } from '../src/services/auth.service.js';
import type { TransactionService } from '../src/services/transaction.service.js';
import { getTodayJakartaYmd } from '../src/validation/common.js';

const environment = {
  NODE_ENV: 'test' as const,
  CLIENT_ORIGIN: 'http://localhost:5173',
};

const sampleTxId = '44444444-4444-4444-8444-444444444444';

const sampleProduct: AdminProduct = {
  id: 'prod-1',
  slug: 'gurame-segar',
  nama_produk: 'Ikan Gurame Segar',
  deskripsi: 'Gurame konsumsi dari kolam sendiri',
  harga_per_kg_rp: 47500,
  rata_ikan_per_kg: 3.9,
  minimal_pemesanan_kg: 1,
  batas_stok_menipis_kg: 10,
  saldo_kg: 23.8,
  saldo_ekor: 66,
  url_foto: null,
  nomor_whatsapp: '6281234567890',
  alamat: 'Kabupaten Jombang, Jawa Timur',
  jam_operasional: 'Senin–Minggu, 07.00–17.00 WIB',
  aktif: true,
  tanggal_update: '2026-11-24',
  sumber_data: 'sistem',
  ref_sumber: '',
  diperbarui_pada: '2026-11-24T10:30:00+07:00',
};

const sampleTransaction: TransactionRecord = {
  id: sampleTxId,
  id_transaksi: 'TRX0001',
  id_produk: 'prod-1',
  tanggal_transaksi: '2026-11-24',
  waktu_dicatat: '2026-11-24T10:30:00+07:00',
  nama_pembeli: 'Budi Santoso',
  berat_kg: 3.1,
  jumlah_ekor: 7,
  harga_per_kg_rp: 45000,
  total_rp: 139500,
  metode_pengambilan: 'cod',
  status: 'selesai',
  alasan_pembatalan: null,
  waktu_dibatalkan: null,
  catatan: 'Gurame dibersihkan; COD pukul 11.00',
  sumber_data: 'sistem',
  dibatalkan_oleh: null,
  nama_pembatal: null,
  dibuat_oleh: 'admin-1',
  nama_pembuat: 'Pemilik',
};

const sampleMovement: InventoryMovement = {
  id: 'mov-1',
  id_mutasi: 'MS0002',
  id_produk: 'prod-1',
  id_transaksi_ref: sampleTxId,
  waktu: '2026-11-24T10:30:00+07:00',
  jenis: 'terjual',
  perubahan_kg: -3.1,
  perubahan_ekor: -7,
  saldo_kg: 23.8,
  saldo_ekor: 66,
  id_referensi: 'TRX0001',
  keterangan: 'Penjualan • Budi Santoso',
  dibuat_oleh: 'admin-1',
  admin: 'Pemilik',
  sumber_data: 'sistem',
};

const authHeader = { Authorization: 'Bearer valid-token' };
const csrf = { 'X-CSRF-Protection': '1', Origin: environment.CLIENT_ORIGIN };

function setup(
  authenticated = true,
  rateLimitConfig?: { windowMs: number; limit: number },
  role: 'admin' | 'customer' = 'admin',
  dsApiKey?: string,
) {
  const authService: Pick<AuthService, 'authenticate'> = {
    authenticate: authenticated
      ? vi.fn().mockResolvedValue({
          user: {
            id: 'admin-1',
            name: 'Pemilik',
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

  const transactionService: TransactionService = {
    createTransaction: vi.fn().mockResolvedValue({
      transaksi: sampleTransaction,
      produk: sampleProduct,
      mutasi: sampleMovement,
      message: 'Transaksi penjualan berhasil disimpan.',
    }),
    listTransactions: vi.fn().mockResolvedValue({
      transaksi: [sampleTransaction],
      ringkasan: {
        jumlah_selesai: 1,
        total_rp: 139500,
        total_berat_kg: 3.1,
        total_ekor: 7,
      },
      paginasi: { halaman: 1, batas: 20, total: 1, total_halaman: 1 },
      mengandung_data_contoh: false,
    }),
    voidTransaction: vi.fn().mockResolvedValue({
      transaksi: {
        ...sampleTransaction,
        status: 'dibatalkan',
        alasan_pembatalan: 'Salah memasukkan berat transaksi',
        waktu_dibatalkan: '2026-11-24T11:00:00+07:00',
        dibatalkan_oleh: 'admin-1',
        nama_pembatal: 'Pemilik',
      },
      produk: {
        ...sampleProduct,
        saldo_kg: 26.9,
        saldo_ekor: 73,
      },
      mutasi: {
        ...sampleMovement,
        id: 'mov-2',
        id_mutasi: 'MS0003',
        jenis: 'batal_transaksi',
        perubahan_kg: 3.1,
        perubahan_ekor: 7,
        saldo_kg: 26.9,
        saldo_ekor: 73,
      },
      message: 'Transaksi berhasil dibatalkan dan stok dipulihkan.',
    }),
  };

  const middleware = createAdminAuthMiddleware(
    authService,
    environment.CLIENT_ORIGIN,
    dsApiKey,
  );
  const transactionRouter = createTransactionHttp(
    transactionService,
    middleware,
    rateLimitConfig,
  );
  const app = createApp(
    environment,
    undefined,
    undefined,
    undefined,
    undefined,
    transactionRouter,
  );

  return { app, transactionService };
}

function getTomorrowJakartaYmd(): string {
  const today = getTodayJakartaYmd();
  const [y, m, d] = today.split('-').map(Number);
  const next = new Date(Date.UTC(y!, m! - 1, d! + 1));
  return next.toISOString().slice(0, 10);
}

describe('transaction HTTP contract', () => {
  it('rejects unauthenticated and non-CSRF requests', async () => {
    const { app } = setup(false);
    await request(app).get('/api/v1/admin/transactions').expect(401);
    await request(app)
      .post('/api/v1/admin/transactions')
      .set(csrf)
      .send({
        tanggal_transaksi: getTodayJakartaYmd(),
        jumlah_ekor: 7,
        berat_kg: 3.1,
        harga_per_kg_rp: 45000,
        metode_pengambilan: 'cod',
      })
      .expect(401);

    const nonAdmin = setup(true, undefined, 'customer').app;
    await request(nonAdmin)
      .get('/api/v1/admin/transactions')
      .set(authHeader)
      .expect(403);

    const dsKey = 'ds-transaction-key-123456';
    const dsEnabled = setup(false, undefined, 'admin', dsKey).app;
    await request(dsEnabled)
      .get('/api/v1/admin/transactions?sumber_data=sistem')
      .set('X-API-Key', dsKey)
      .expect(200);
    await request(dsEnabled)
      .post('/api/v1/admin/transactions')
      .set('X-API-Key', dsKey)
      .send({
        tanggal_transaksi: getTodayJakartaYmd(),
        jumlah_ekor: 7,
        berat_kg: 3.1,
        harga_per_kg_rp: 45000,
        metode_pengambilan: 'cod',
      })
      .expect(403)
      .expect((res) => {
        expect(res.body.error.code).toBe('READ_ONLY_API_KEY');
      });

    const authed = setup(true).app;
    await request(authed)
      .post('/api/v1/admin/transactions')
      .set(authHeader)
      .send({
        tanggal_transaksi: getTodayJakartaYmd(),
        jumlah_ekor: 7,
        berat_kg: 3.1,
        harga_per_kg_rp: 45000,
        metode_pengambilan: 'cod',
      })
      .expect(403);
    await request(authed)
      .post(`/api/v1/admin/transactions/${sampleTxId}/void`)
      .set(authHeader)
      .send({ alasan_pembatalan: 'Salah catat' })
      .expect(403);
  });

  it('validates transaction creation and void payloads', async () => {
    const { app, transactionService } = setup();
    const tomorrow = getTomorrowJakartaYmd();

    const invalidDate = await request(app)
      .post('/api/v1/admin/transactions')
      .set(authHeader)
      .set(csrf)
      .send({
        tanggal_transaksi: tomorrow,
        jumlah_ekor: 7,
        berat_kg: 3.1,
        harga_per_kg_rp: 45000,
        metode_pengambilan: 'cod',
      })
      .expect(400);
    expect(invalidDate.body.error.code).toBe('VALIDATION_ERROR');

    const invalidPrecision = await request(app)
      .post('/api/v1/admin/transactions')
      .set(authHeader)
      .set(csrf)
      .send({
        tanggal_transaksi: getTodayJakartaYmd(),
        jumlah_ekor: 7,
        berat_kg: 3.125,
        harga_per_kg_rp: 45000,
        metode_pengambilan: 'cod',
      })
      .expect(400);
    expect(invalidPrecision.body.error.details[0].path).toBe('body.berat_kg');

    const invalidMethod = await request(app)
      .post('/api/v1/admin/transactions')
      .set(authHeader)
      .set(csrf)
      .send({
        tanggal_transaksi: getTodayJakartaYmd(),
        jumlah_ekor: 7,
        berat_kg: 3.1,
        harga_per_kg_rp: 45000,
        metode_pengambilan: 'courier',
      })
      .expect(400);
    expect(invalidMethod.body.error.details[0].path).toBe(
      'body.metode_pengambilan',
    );

    await request(app)
      .post('/api/v1/admin/transactions/not-a-uuid/void')
      .set(authHeader)
      .set(csrf)
      .send({ alasan_pembatalan: 'Salah catat' })
      .expect(400);

    const emptyVoidReason = await request(app)
      .post(`/api/v1/admin/transactions/${sampleTxId}/void`)
      .set(authHeader)
      .set(csrf)
      .send({ alasan_pembatalan: '   ' })
      .expect(400);
    expect(emptyVoidReason.body.error.details[0].path).toBe(
      'body.alasan_pembatalan',
    );

    const unknownField = await request(app)
      .post('/api/v1/admin/transactions')
      .set(authHeader)
      .set(csrf)
      .send({
        tanggal_transaksi: getTodayJakartaYmd(),
        jumlah_ekor: 7,
        berat_kg: 3.1,
        harga_per_kg_rp: 45000,
        metode_pengambilan: 'cod',
        total_rp: 1,
      })
      .expect(400);
    expect(unknownField.body.error.code).toBe('VALIDATION_ERROR');

    expect(transactionService.createTransaction).not.toHaveBeenCalled();
    expect(transactionService.voidTransaction).not.toHaveBeenCalled();
  });

  it('creates, lists with filters, and voids transactions cleanly', async () => {
    const { app, transactionService } = setup();
    const today = getTodayJakartaYmd();

    const createRes = await request(app)
      .post('/api/v1/admin/transactions')
      .set(authHeader)
      .set(csrf)
      .send({
        tanggal_transaksi: today,
        jumlah_ekor: 7,
        berat_kg: 3.1,
        harga_per_kg_rp: 45000,
        metode_pengambilan: 'cod',
        nama_pembeli: '  Budi Santoso  ',
        catatan: '  Gurame dibersihkan  ',
      })
      .expect(201);

    expect(createRes.body.data.transaksi.total_rp).toBe(139500);
    expect(transactionService.createTransaction).toHaveBeenCalledWith(
      'admin-1',
      {
        tanggal_transaksi: today,
        jumlah_ekor: 7,
        berat_kg: 3.1,
        harga_per_kg_rp: 45000,
        metode_pengambilan: 'cod',
        nama_pembeli: 'Budi Santoso',
        catatan: 'Gurame dibersihkan',
      },
    );

    const listRes = await request(app)
      .get('/api/v1/admin/transactions')
      .set(authHeader)
      .query({
        tanggal_mulai: '2026-11-01',
        tanggal_akhir: '2026-11-30',
        metode_pengambilan: 'cod',
        status: 'selesai',
        halaman: 1,
        batas: 20,
      })
      .expect(200);

    expect(listRes.body.data.transaksi).toHaveLength(1);
    expect(listRes.body.data.ringkasan.total_rp).toBe(139500);
    expect(transactionService.listTransactions).toHaveBeenCalledWith({
      tanggal_mulai: '2026-11-01',
      tanggal_akhir: '2026-11-30',
      metode_pengambilan: 'cod',
      status: 'selesai',
      halaman: 1,
      batas: 20,
      semua: false,
    });

    await request(app)
      .get('/api/v1/admin/transactions')
      .set(authHeader)
      .query({ tanggal_mulai: '2026-11-25', tanggal_akhir: '2026-11-01' })
      .expect(400);

    const voidRes = await request(app)
      .post(`/api/v1/admin/transactions/${sampleTxId}/void`)
      .set(authHeader)
      .set(csrf)
      .send({ alasan_pembatalan: '  Salah memasukkan berat transaksi  ' })
      .expect(200);

    expect(voidRes.body.data.transaksi.status).toBe('dibatalkan');
    expect(transactionService.voidTransaction).toHaveBeenCalledWith(
      sampleTxId,
      'admin-1',
      { alasan_pembatalan: 'Salah memasukkan berat transaksi' },
    );
  });

  it('propagates 409 INSUFFICIENT_INVENTORY, 409 ALREADY_VOIDED, 404 TRANSACTION_NOT_FOUND, and 429 rate limits', async () => {
    const { app, transactionService } = setup(true, {
      windowMs: 60_000,
      limit: 4,
    });

    vi.mocked(transactionService.createTransaction).mockRejectedValueOnce(
      new HttpError(
        409,
        'INSUFFICIENT_INVENTORY',
        'Stok tidak mencukupi.',
        [{ path: 'body.berat_kg', message: 'Berat melebihi stok.' }],
        { saldo_kg: 26.9, saldo_ekor: 73 },
      ),
    );

    const conflictRes = await request(app)
      .post('/api/v1/admin/transactions')
      .set(authHeader)
      .set(csrf)
      .send({
        tanggal_transaksi: getTodayJakartaYmd(),
        jumlah_ekor: 10,
        berat_kg: 30,
        harga_per_kg_rp: 45000,
        metode_pengambilan: 'cod',
      })
      .expect(409);

    expect(conflictRes.body.error.code).toBe('INSUFFICIENT_INVENTORY');
    expect(conflictRes.body.error.meta).toEqual({
      saldo_kg: 26.9,
      saldo_ekor: 73,
    });

    vi.mocked(transactionService.voidTransaction).mockRejectedValueOnce(
      new HttpError(409, 'ALREADY_VOIDED', 'Sudah dibatalkan.'),
    );

    const voidConflict = await request(app)
      .post(`/api/v1/admin/transactions/${sampleTxId}/void`)
      .set(authHeader)
      .set(csrf)
      .send({ alasan_pembatalan: 'Ulangi batal' })
      .expect(409);
    expect(voidConflict.body.error.code).toBe('ALREADY_VOIDED');

    vi.mocked(transactionService.voidTransaction).mockRejectedValueOnce(
      new HttpError(404, 'TRANSACTION_NOT_FOUND', 'Transaksi tidak ditemukan.'),
    );
    const missingVoid = await request(app)
      .post(`/api/v1/admin/transactions/${sampleTxId}/void`)
      .set(authHeader)
      .set(csrf)
      .send({ alasan_pembatalan: 'Tidak ada' })
      .expect(404);
    expect(missingVoid.body.error.code).toBe('TRANSACTION_NOT_FOUND');

    await request(app)
      .get('/api/v1/admin/transactions')
      .set(authHeader)
      .expect(200);
    const limited = await request(app)
      .get('/api/v1/admin/transactions')
      .set(authHeader)
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
