import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/migrate.js';
import { ProductRepository } from '../../src/repositories/product.repository.js';
import { createDashboardService } from '../../src/services/dashboard.service.js';
import { createHarvestService } from '../../src/services/harvest.service.js';
import { createInventoryService } from '../../src/services/inventory.service.js';
import { seedAdmin } from '../../src/services/seed-admin.js';
import { seedProduct } from '../../src/services/seed-product.js';
import { seedSynthetic } from '../../src/services/seed-synthetic.js';
import { createTransactionService } from '../../src/services/transaction.service.js';
import { assertDedicatedTestDatabase } from '../fixtures/test-database.js';

const connection = assertDedicatedTestDatabase(
  process.env.DATABASE_URL,
  process.env.TEST_DATABASE_URL,
);

const schema = `synthetic_seed_test_${randomUUID().replaceAll('-', '')}`;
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

beforeAll(async () => {
  await adminPool.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  await migrate(pool, 'up', schema);
});

beforeEach(async () => {
  await pool.query(
    'TRUNCATE inventory_movements, transactions, harvests, products, users CASCADE',
  );
  await pool.query(
    "SELECT setval('harvest_code_seq', 1, false), setval('transaction_code_seq', 1, false), setval('inventory_movement_code_seq', 1, false)",
  );
});

afterAll(async () => {
  await pool.end();
  try {
    if (schemaCreated) await adminPool.query(`DROP SCHEMA "${schema}" CASCADE`);
  } finally {
    await adminPool.end();
  }
});

describe('PostgreSQL synthetic dataset seeder integration', () => {
  it('fails with an actionable message when no admin user exists yet', async () => {
    await expect(seedSynthetic(pool)).rejects.toThrow(/db:seed:admin/);
  });

  it('seeds all 4 synthetic tables atomically, syncs final stock and sequences, and stays idempotent', async () => {
    await seedAdmin(pool, {
      ADMIN_NAME: 'Admin Demo',
      ADMIN_EMAIL: 'admin@example.test',
      ADMIN_PASSWORD: 'correct horse battery staple',
    });
    // Also verify seeding works smoothly after db:seed:product already created the 0-stock product row
    expect(await seedProduct(pool)).toBe(true);

    const firstRun = await seedSynthetic(pool, {
      adminEmail: 'admin@example.test',
    });
    expect(firstRun).toEqual({
      seeded: true,
      resetApplied: false,
      counts: {
        products: 0,
        harvests: 33,
        transactions: 276,
        inventoryMovements: 324,
      },
      finalStock: {
        saldo_kg: '23.02',
        saldo_ekor: 86,
      },
    });

    const secondRun = await seedSynthetic(pool);
    expect(secondRun).toMatchObject({
      seeded: false,
      reason: 'existing_operational_data',
      resetApplied: false,
    });

    const productRepo = new ProductRepository(pool);
    const product = await productRepo.findPrimaryAdmin();
    expect(product).toMatchObject({
      slug: 'gurame-segar',
      nama_produk: 'Ikan Gurame Segar',
      harga_per_kg_rp: 47500,
      saldo_kg: 23.02,
      saldo_ekor: 86,
      sumber_data: 'sintetis',
    });

    const integrity = await pool.query<{
      voided_without_voided_by: number;
      tx_moves_without_tx_id: number;
      non_pemilik_admin_count: number;
      non_sintetis_count: number;
    }>(`
      SELECT
        (SELECT COUNT(*)::integer FROM transactions WHERE status = 'dibatalkan' AND voided_by IS NULL) AS voided_without_voided_by,
        (SELECT COUNT(*)::integer FROM inventory_movements WHERE jenis IN ('terjual', 'batal_transaksi') AND transaction_id IS NULL) AS tx_moves_without_tx_id,
        (SELECT COUNT(*)::integer FROM inventory_movements WHERE admin <> 'Pemilik') AS non_pemilik_admin_count,
        (
          (SELECT COUNT(*)::integer FROM harvests WHERE sumber_data <> 'sintetis')
          + (SELECT COUNT(*)::integer FROM transactions WHERE sumber_data <> 'sintetis')
          + (SELECT COUNT(*)::integer FROM inventory_movements WHERE sumber_data <> 'sintetis')
        ) AS non_sintetis_count
    `);
    expect(integrity.rows[0]).toEqual({
      voided_without_voided_by: 0,
      tx_moves_without_tx_id: 0,
      non_pemilik_admin_count: 0,
      non_sintetis_count: 0,
    });

    const adminRow = await pool.query<{ id: string }>(
      'SELECT id FROM users LIMIT 1',
    );
    const adminId = adminRow.rows[0]!.id;

    // Verify sequences advanced cleanly so new operational writes continue at PN034 / MS0325 / TRX0277
    const harvestService = createHarvestService(pool);
    const inventoryService = createInventoryService(pool);
    const txService = createTransactionService(pool);

    const nextHarvest = await harvestService.createHarvest(adminId, {
      tanggal_panen: '2026-12-10',
      jumlah_ekor: 40,
      berat_kg: 12,
      kolam: 'Kolam Baru',
      catatan: '',
    });
    expect(nextHarvest.panen.id_panen).toBe('PN034');
    expect(nextHarvest.panen.sumber_data).toBe('sistem');

    const nextMove = await inventoryService.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 10,
      jumlah_ekor: 30,
      id_referensi: nextHarvest.panen.id_panen,
      keterangan: 'Restock baru',
    });
    expect(nextMove.mutasi.id_mutasi).toBe('MS0325');
    expect(nextMove.mutasi.sumber_data).toBe('sistem');

    const nextTx = await txService.createTransaction(adminId, {
      tanggal_transaksi: '2026-12-10',
      jumlah_ekor: 4,
      berat_kg: 1.5,
      harga_per_kg_rp: 47500,
      metode_pengambilan: 'cod',
      nama_pembeli: 'Pelanggan Baru',
      catatan: '',
    });
    expect(nextTx.transaksi.id_transaksi).toBe('TRX0277');
    expect(nextTx.transaksi.sumber_data).toBe('sistem');

    // Verify dashboard synthetic flag across unfiltered, filtered, and empty synthetic queries
    const dashboardService = createDashboardService(pool);
    const syntheticPeriod = await dashboardService.getSummary({
      tanggal_mulai: '2024-03-01',
      tanggal_akhir: '2024-03-31',
    });
    expect(syntheticPeriod.mengandung_data_contoh).toBe(true);

    const emptySyntheticPeriod = await dashboardService.getSummary({
      tanggal_mulai: '2024-01-01',
      tanggal_akhir: '2024-01-31',
      sumber_data: 'sintetis',
    });
    expect(emptySyntheticPeriod.mengandung_data_contoh).toBe(true);

    const systemOnlyPeriod = await dashboardService.getSummary({
      tanggal_mulai: '2024-03-01',
      tanggal_akhir: '2024-03-31',
      sumber_data: 'sistem',
    });
    expect(systemOnlyPeriod.mengandung_data_contoh).toBe(false);

    // Verify paginated lists report mengandung_data_contoh even when page 1 holds only sistem rows
    const firstPageHarvests = await harvestService.listHarvests({
      halaman: 1,
      batas: 1,
      semua: false,
    });
    expect(firstPageHarvests.panen[0]?.sumber_data).toBe('sistem');
    expect(firstPageHarvests.mengandung_data_contoh).toBe(true);

    const firstPageTransactions = await txService.listTransactions({
      tanggal_mulai: '2026-12-01',
      tanggal_akhir: '2026-12-10',
      halaman: 1,
      batas: 1,
      semua: false,
    });
    expect(firstPageTransactions.transaksi[0]?.sumber_data).toBe('sistem');
    expect(firstPageTransactions.mengandung_data_contoh).toBe(true);

    const firstPageMovements = await inventoryService.listMovements({
      jenis: 'masuk',
      halaman: 1,
      batas: 1,
      semua: false,
    });
    expect(firstPageMovements.mutasi_stok[0]?.sumber_data).toBe('sistem');
    expect(firstPageMovements.mengandung_data_contoh).toBe(true);

    // Verify dashboard still warns on unfiltered query if product settings were updated to sistem while synthetic movements exist
    await productRepo.updatePrimary({
      nama_produk: 'Gurame Asli',
      deskripsi: 'Kolam asli',
      harga_per_kg_rp: 50000,
      rata_ikan_per_kg: 3.5,
      minimal_pemesanan_kg: 1,
      batas_stok_menipis_kg: 10,
      url_foto: null,
      nomor_whatsapp: '6281111111111',
      alamat: 'Jombang',
      jam_operasional: '07.00-17.00',
    });
    const afterProductEditPeriod = await dashboardService.getSummary({
      tanggal_mulai: '2026-12-09',
      tanggal_akhir: '2026-12-11',
    });
    expect(afterProductEditPeriod.mengandung_data_contoh).toBe(true);

    // Verify --reset wipes operational tables, restores exact synthetic counts/stock, and preserves users
    const resetRun = await seedSynthetic(pool, { reset: true });
    expect(resetRun).toEqual({
      seeded: true,
      resetApplied: true,
      counts: {
        products: 0,
        harvests: 33,
        transactions: 276,
        inventoryMovements: 324,
      },
      finalStock: {
        saldo_kg: '23.02',
        saldo_ekor: 86,
      },
    });

    const afterResetCounts = await pool.query<{
      users_count: number;
      harvests_count: number;
      tx_count: number;
      mov_count: number;
    }>(`
      SELECT
        (SELECT COUNT(*)::integer FROM users) AS users_count,
        (SELECT COUNT(*)::integer FROM harvests) AS harvests_count,
        (SELECT COUNT(*)::integer FROM transactions) AS tx_count,
        (SELECT COUNT(*)::integer FROM inventory_movements) AS mov_count
    `);
    expect(afterResetCounts.rows[0]).toEqual({
      users_count: 1,
      harvests_count: 33,
      tx_count: 276,
      mov_count: 324,
    });

    const resetProduct = await productRepo.findPrimaryAdmin();
    expect(resetProduct).toMatchObject({
      saldo_kg: 23.02,
      saldo_ekor: 86,
      sumber_data: 'sintetis',
    });
  });

  it('skips non-reset seeding when live product settings (sumber_data = sistem) already exist', async () => {
    await seedAdmin(pool, {
      ADMIN_NAME: 'Admin Demo',
      ADMIN_EMAIL: 'admin@example.test',
      ADMIN_PASSWORD: 'correct horse battery staple',
    });
    await seedProduct(pool);
    const productRepo = new ProductRepository(pool);
    await productRepo.updatePrimary({
      nama_produk: 'Gurame Asli UMKM',
      deskripsi: 'Produk asli',
      harga_per_kg_rp: 52000,
      rata_ikan_per_kg: 3.5,
      minimal_pemesanan_kg: 1,
      batas_stok_menipis_kg: 10,
      url_foto: null,
      nomor_whatsapp: '6281111111111',
      alamat: 'Jombang',
      jam_operasional: '07.00-17.00',
    });

    const skipped = await seedSynthetic(pool);
    expect(skipped).toEqual({
      seeded: false,
      reason: 'existing_live_product',
      resetApplied: false,
      counts: {
        products: 0,
        harvests: 0,
        transactions: 0,
        inventoryMovements: 0,
      },
      finalStock: {
        saldo_kg: '0.00',
        saldo_ekor: 0,
      },
    });

    const product = await productRepo.findPrimaryAdmin();
    expect(product).toMatchObject({
      nama_produk: 'Gurame Asli UMKM',
      saldo_kg: 0,
      saldo_ekor: 0,
      sumber_data: 'sistem',
    });
  });
});
