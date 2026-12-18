import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/migrate.js';
import { HttpError } from '../../src/middleware/error-handler.js';
import { ProductRepository } from '../../src/repositories/product.repository.js';
import { createInventoryService } from '../../src/services/inventory.service.js';
import { createTransactionService } from '../../src/services/transaction.service.js';
import { seedAdmin } from '../../src/services/seed-admin.js';
import { seedProduct } from '../../src/services/seed-product.js';
import { assertDedicatedTestDatabase } from '../fixtures/test-database.js';

const connection = assertDedicatedTestDatabase(
  process.env.DATABASE_URL,
  process.env.TEST_DATABASE_URL,
);

const schema = `transaction_test_${randomUUID().replaceAll('-', '')}`;
const adminPool = new Pool({
  connectionString: connection,
  connectionTimeoutMillis: 5000,
});
const pool = new Pool({
  connectionString: connection,
  connectionTimeoutMillis: 5000,
  options: `-c search_path=${schema}`,
});

let schemaCreated = false;
let adminId = '';

beforeAll(async () => {
  await adminPool.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  await migrate(pool, 'up', schema);
});

beforeEach(async () => {
  await pool.query(
    'TRUNCATE inventory_movements, transactions, products, users CASCADE',
  );
  await seedAdmin(pool, {
    ADMIN_NAME: 'Pemilik',
    ADMIN_EMAIL: 'admin@example.test',
    ADMIN_PASSWORD: 'correct horse battery staple',
  });
  const userRow = await pool.query<{ id: string }>(
    'SELECT id FROM users LIMIT 1',
  );
  adminId = userRow.rows[0]!.id;
  await seedProduct(pool);
});

afterAll(async () => {
  await pool.end();
  try {
    if (schemaCreated) await adminPool.query(`DROP SCHEMA "${schema}" CASCADE`);
  } finally {
    await adminPool.end();
  }
});

describe('PostgreSQL transaction integration', () => {
  it('supports migration down/up and enforces transactions & inventory_movements constraints', async () => {
    await migrate(pool, 'down', schema);
    await migrate(pool, 'up', schema);

    const productRow = await pool.query<{ id: string }>(
      'SELECT id FROM products LIMIT 1',
    );
    const productId = productRow.rows[0]!.id;

    // Invalid dibatalkan row without alasan_pembatalan / waktu_dibatalkan / voided_by
    await expect(
      pool.query(
        `INSERT INTO transactions
         (id, product_id, tanggal_transaksi, jumlah_ekor, berat_kg, harga_per_kg_rp, total_rp, metode_pengambilan, status, created_by)
         VALUES ($1, $2, '2026-11-24', 5, 2.00, 45000, 90000, 'cod', 'dibatalkan', $3)`,
        [randomUUID(), productId, adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    // Invalid terjual movement without transaction_id
    await expect(
      pool.query(
        `INSERT INTO inventory_movements
         (id, product_id, jenis, perubahan_kg, perubahan_ekor, saldo_kg, saldo_ekor, keterangan, created_by)
         VALUES ($1, $2, 'terjual', -1.00, -2, 0.00, 0, '', $3)`,
        [randomUUID(), productId, adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    // Invalid terjual movement referencing a non-existent transaction_id
    await expect(
      pool.query(
        `INSERT INTO inventory_movements
         (id, product_id, transaction_id, id_referensi, jenis, perubahan_kg, perubahan_ekor, saldo_kg, saldo_ekor, keterangan, created_by)
         VALUES ($1, $2, $3, 'TRX9999', 'terjual', -2.00, -5, 0.00, 0, '', $4)`,
        [randomUUID(), productId, randomUUID(), adminId],
      ),
    ).rejects.toMatchObject({ code: '23503' });

    // Enforces at most one movement per (transaction_id, jenis)
    const txId = randomUUID();
    await pool.query(
      `INSERT INTO transactions
       (id, product_id, tanggal_transaksi, jumlah_ekor, berat_kg, harga_per_kg_rp, total_rp, metode_pengambilan, status, created_by)
       VALUES ($1, $2, '2026-11-24', 5, 2.00, 45000, 90000, 'cod', 'selesai', $3)`,
      [txId, productId, adminId],
    );
    await expect(
      pool.query(
        `INSERT INTO inventory_movements
         (id, product_id, transaction_id, jenis, perubahan_kg, perubahan_ekor, saldo_kg, saldo_ekor, keterangan, created_by)
         VALUES ($1, $2, $3, 'terjual', -2.00, -5, 0.00, 0, '', $4)`,
        [randomUUID(), productId, txId, adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await pool.query(
      `INSERT INTO inventory_movements
       (id, product_id, transaction_id, id_referensi, jenis, perubahan_kg, perubahan_ekor, saldo_kg, saldo_ekor, keterangan, created_by)
       VALUES ($1, $2, $3, 'TRX0001', 'terjual', -2.00, -5, 0.00, 0, '', $4)`,
      [randomUUID(), productId, txId, adminId],
    );
    await expect(
      pool.query(
        `INSERT INTO inventory_movements
         (id, product_id, transaction_id, id_referensi, jenis, perubahan_kg, perubahan_ekor, saldo_kg, saldo_ekor, keterangan, created_by)
         VALUES ($1, $2, $3, 'TRX0001', 'terjual', -2.00, -5, 0.00, 0, '', $4)`,
        [randomUUID(), productId, txId, adminId],
      ),
    ).rejects.toMatchObject({ code: '23505' });

    // Down/up of 011..006 succeeds cleanly while transactions exist, then 005 transactions down refuses
    try {
      await migrate(pool, 'down', schema);
      await migrate(pool, 'down', schema);
      await migrate(pool, 'down', schema);
      await migrate(pool, 'down', schema);
      await migrate(pool, 'down', schema);
      await migrate(pool, 'down', schema);
      await expect(migrate(pool, 'down', schema)).rejects.toThrow(
        /Cannot roll back transactions migration/,
      );
    } finally {
      await migrate(pool, 'up', schema);
    }
  });

  it('creates a sale atomically, computes server total_rp, and logs terjual movement with id_referensi', async () => {
    const inventoryService = createInventoryService(pool);
    const txService = createTransactionService(pool);

    await inventoryService.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 26.9,
      jumlah_ekor: 73,
      keterangan: 'Sortir awal',
    });

    const result = await txService.createTransaction(adminId, {
      tanggal_transaksi: '2026-11-24',
      jumlah_ekor: 7,
      berat_kg: 3.1,
      harga_per_kg_rp: 45000,
      metode_pengambilan: 'cod',
      nama_pembeli: 'Budi Santoso',
      catatan: 'Dibersihkan',
    });

    expect(result.transaksi).toMatchObject({
      jumlah_ekor: 7,
      berat_kg: 3.1,
      harga_per_kg_rp: 45000,
      total_rp: 139500,
      metode_pengambilan: 'cod',
      nama_pembeli: 'Budi Santoso',
      status: 'selesai',
      sumber_data: 'sistem',
    });
    expect(result.transaksi.id_transaksi).toMatch(/^TRX\d{4,}$/);
    expect(result.transaksi.waktu_dicatat).toMatch(/\+07:00$/);
    expect(result.produk).toMatchObject({
      saldo_kg: 23.8,
      saldo_ekor: 66,
    });
    expect(result.mutasi).toMatchObject({
      id_transaksi_ref: result.transaksi.id,
      id_referensi: result.transaksi.id_transaksi,
      jenis: 'terjual',
      perubahan_kg: -3.1,
      perubahan_ekor: -7,
      saldo_kg: 23.8,
      saldo_ekor: 66,
      admin: 'Pemilik',
      sumber_data: 'sistem',
    });

    const roundingResult = await txService.createTransaction(adminId, {
      tanggal_transaksi: '2026-11-24',
      jumlah_ekor: 2,
      berat_kg: 1.01,
      harga_per_kg_rp: 333,
      metode_pengambilan: 'lokasi',
      nama_pembeli: '',
      catatan: '',
    });
    expect(roundingResult.transaksi.total_rp).toBe(336);

    await inventoryService.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 100000,
      jumlah_ekor: 1000,
      keterangan: 'Stok besar uji presisi',
    });
    const bigResult = await txService.createTransaction(adminId, {
      tanggal_transaksi: '2026-11-24',
      jumlah_ekor: 100,
      berat_kg: 100000,
      harga_per_kg_rp: 900000001,
      metode_pengambilan: 'cod',
      nama_pembeli: '',
      catatan: '',
    });
    expect(bigResult.transaksi.total_rp).toBe(90000000100000);
  });

  it('rolls back completely when weight or fish count exceeds stock', async () => {
    const inventoryService = createInventoryService(pool);
    const txService = createTransactionService(pool);

    await inventoryService.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 5,
      jumlah_ekor: 10,
      keterangan: 'Stok terbatas',
    });

    await expect(
      txService.createTransaction(adminId, {
        tanggal_transaksi: '2026-11-24',
        jumlah_ekor: 5,
        berat_kg: 6,
        harga_per_kg_rp: 45000,
        metode_pengambilan: 'cod',
        nama_pembeli: 'Siti',
        catatan: '',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'INSUFFICIENT_INVENTORY',
      meta: { saldo_kg: 5, saldo_ekor: 10 },
    });

    await expect(
      txService.createTransaction(adminId, {
        tanggal_transaksi: '2026-11-24',
        jumlah_ekor: 11,
        berat_kg: 4,
        harga_per_kg_rp: 45000,
        metode_pengambilan: 'antar',
        nama_pembeli: 'Siti',
        catatan: '',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'INSUFFICIENT_INVENTORY',
    });

    const product = await new ProductRepository(pool).findPrimaryAdmin();
    expect(product).toMatchObject({
      saldo_kg: 5,
      saldo_ekor: 10,
    });

    const txCount = await pool.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM transactions',
    );
    expect(txCount.rows[0]!.count).toBe('0');

    const movCount = await pool.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM inventory_movements WHERE jenis = 'terjual'",
    );
    expect(movCount.rows[0]!.count).toBe('0');
  });

  it('prevents negative stock under concurrent transaction writes', async () => {
    const inventoryService = createInventoryService(pool);
    const txService = createTransactionService(pool);

    await inventoryService.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 5,
      jumlah_ekor: 10,
      keterangan: 'Stok awal',
    });

    const outcomes = await Promise.allSettled([
      txService.createTransaction(adminId, {
        tanggal_transaksi: '2026-11-24',
        jumlah_ekor: 6,
        berat_kg: 3,
        harga_per_kg_rp: 45000,
        metode_pengambilan: 'cod',
        nama_pembeli: 'Pembeli A',
        catatan: '',
      }),
      txService.createTransaction(adminId, {
        tanggal_transaksi: '2026-11-24',
        jumlah_ekor: 6,
        berat_kg: 3,
        harga_per_kg_rp: 45000,
        metode_pengambilan: 'cod',
        nama_pembeli: 'Pembeli B',
        catatan: '',
      }),
    ]);

    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter(
      (o): o is PromiseRejectedResult => o.status === 'rejected',
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toBeInstanceOf(HttpError);
    expect((rejected[0]!.reason as HttpError).code).toBe(
      'INSUFFICIENT_INVENTORY',
    );

    const product = await new ProductRepository(pool).findPrimaryAdmin();
    expect(product).toMatchObject({
      saldo_kg: 2,
      saldo_ekor: 4,
    });
  });

  it('voids a transaction atomically, excludes it from summary, and prevents double-voiding', async () => {
    const inventoryService = createInventoryService(pool);
    const txService = createTransactionService(pool);

    await inventoryService.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 26.9,
      jumlah_ekor: 73,
      keterangan: 'Stok awal',
    });

    const tx1 = await txService.createTransaction(adminId, {
      tanggal_transaksi: '2026-11-24',
      jumlah_ekor: 7,
      berat_kg: 3.1,
      harga_per_kg_rp: 45000,
      metode_pengambilan: 'cod',
      nama_pembeli: 'Budi Santoso',
      catatan: 'Dibersihkan',
    });

    const tx2 = await txService.createTransaction(adminId, {
      tanggal_transaksi: '2026-11-23',
      jumlah_ekor: 13,
      berat_kg: 5.2,
      harga_per_kg_rp: 45000,
      metode_pengambilan: 'antar',
      nama_pembeli: 'Warung Sari',
      catatan: '',
    });

    const voidOutcomes = await Promise.allSettled([
      txService.voidTransaction(tx1.transaksi.id, adminId, {
        alasan_pembatalan: 'Salah timbang',
      }),
      txService.voidTransaction(tx1.transaksi.id, adminId, {
        alasan_pembatalan: 'Klik ganda',
      }),
    ]);

    const succeeded = voidOutcomes.filter((o) => o.status === 'fulfilled');
    const failed = voidOutcomes.filter(
      (o): o is PromiseRejectedResult => o.status === 'rejected',
    );
    expect(succeeded).toHaveLength(1);
    expect(failed).toHaveLength(1);
    expect((failed[0]!.reason as HttpError).code).toBe('ALREADY_VOIDED');

    const product = await new ProductRepository(pool).findPrimaryAdmin();
    expect(product).toMatchObject({
      saldo_kg: 21.7,
      saldo_ekor: 60,
    });

    const allList = await txService.listTransactions({
      halaman: 1,
      batas: 20,
      semua: false,
    });
    expect(allList.paginasi.total).toBe(2);
    expect(allList.ringkasan).toEqual({
      jumlah_selesai: 1,
      total_rp: tx2.transaksi.total_rp,
      total_berat_kg: 5.2,
      total_ekor: 13,
    });

    const deliverOnly = await txService.listTransactions({
      metode_pengambilan: 'antar',
      status: 'selesai',
      halaman: 99,
      batas: 20,
      semua: false,
    });
    expect(deliverOnly.paginasi.halaman).toBe(1);
    expect(deliverOnly.transaksi).toHaveLength(1);
    expect(deliverOnly.transaksi[0]!.id).toBe(tx2.transaksi.id);

    const voidedOnly = await txService.listTransactions({
      status: 'dibatalkan',
      halaman: 1,
      batas: 20,
      semua: false,
    });
    expect(voidedOnly.transaksi).toHaveLength(1);
    expect(voidedOnly.ringkasan).toEqual({
      jumlah_selesai: 0,
      total_rp: 0,
      total_berat_kg: 0,
      total_ekor: 0,
    });

    const nov23Only = await txService.listTransactions({
      tanggal_mulai: '2026-11-23',
      tanggal_akhir: '2026-11-23',
      halaman: 1,
      batas: 20,
      semua: false,
    });
    expect(nov23Only.transaksi).toHaveLength(1);
    expect(nov23Only.transaksi[0]!.id).toBe(tx2.transaksi.id);

    await expect(
      txService.voidTransaction(randomUUID(), adminId, {
        alasan_pembatalan: 'Tidak ada',
      }),
    ).rejects.toMatchObject({
      status: 404,
      code: 'TRANSACTION_NOT_FOUND',
    });
  });
});
