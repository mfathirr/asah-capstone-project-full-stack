import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/migrate.js';
import { createHarvestService } from '../../src/services/harvest.service.js';
import { createInventoryService } from '../../src/services/inventory.service.js';
import { seedAdmin } from '../../src/services/seed-admin.js';
import { seedProduct } from '../../src/services/seed-product.js';
import { createTransactionService } from '../../src/services/transaction.service.js';
import { assertDedicatedTestDatabase } from '../fixtures/test-database.js';

const connection = assertDedicatedTestDatabase(
  process.env.DATABASE_URL,
  process.env.TEST_DATABASE_URL,
);

const schema = `ds_migration_test_${randomUUID().replaceAll('-', '')}`;
const adminPool = new Pool({
  connectionString: connection,
  connectionTimeoutMillis: 5000,
});
const pool = new Pool({
  connectionString: connection,
  connectionTimeoutMillis: 5000,
  options: `-c search_path=${schema}`,
});

const migrationsDir = fileURLToPath(
  new URL('../../src/db/migrations/', import.meta.url),
);

let schemaCreated = false;

beforeAll(async () => {
  await adminPool.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
});

afterAll(async () => {
  await pool.end();
  try {
    if (schemaCreated) await adminPool.query(`DROP SCHEMA "${schema}" CASCADE`);
  } finally {
    await adminPool.end();
  }
});

describe('PostgreSQL DS column alignment migration (in-place upgrade & drop analysis tables)', () => {
  it('upgrades a populated 006 database through 009 without losing operational rows', async () => {
    const client = await pool.connect();
    try {
      await runner({
        dbClient: client,
        direction: 'up',
        dir: migrationsDir,
        ignorePattern: '.*\\.(?:map|d\\.ts)',
        migrationsTable: 'pgmigrations',
        migrationsSchema: schema,
        schema,
        singleTransaction: true,
        checkOrder: true,
        count: 7,
        log: () => {},
      });
    } finally {
      client.release();
    }

    await seedAdmin(pool, {
      ADMIN_NAME: 'Pemilik',
      ADMIN_EMAIL: 'pemilik@example.test',
      ADMIN_PASSWORD: 'correct horse battery staple',
    });
    const adminRow = await pool.query<{ id: string }>(
      'SELECT id FROM users LIMIT 1',
    );
    const adminId = adminRow.rows[0]!.id;

    await pool.query(
      `INSERT INTO products (
         id, slug, name, description, price_per_kg_idr, avg_fish_per_kg,
         min_order_kg, low_stock_threshold_kg, available_weight_kg,
         available_fish_count, image_url, whatsapp_number, store_address, operating_hours
       ) VALUES ($1, 'gurame-segar', 'Ikan Gurame Segar', '', 47500, 3.90, 1.00, 10.00, 30.00, 80, NULL, '6281234567890', 'Jombang', '07.00-17.00')`,
      [randomUUID()],
    );

    const productRow = await pool.query<{ id: string }>(
      'SELECT id FROM products LIMIT 1',
    );
    const productId = productRow.rows[0]!.id;

    await pool.query(
      `INSERT INTO harvests (id, harvest_date, fish_count, weight_kg, pond_location, notes, created_by, updated_by)
       VALUES ($1, '2026-11-24', 120, 45, 'Kolam Budidaya 1', 'Panen uji', $2, $2)`,
      [randomUUID(), adminId],
    );
    const txId = randomUUID();
    await pool.query(
      `INSERT INTO transactions (id, product_id, transaction_date, fish_count, weight_kg, price_per_kg_idr, cash_inflow_idr, pickup_method, buyer_name, notes, status, created_by)
       VALUES ($1, $2, '2026-11-24', 5, 2.5, 47500, 118750, 'cod', 'Pembeli Uji', '', 'selesai', $3)`,
      [txId, productId, adminId],
    );
    await pool.query(
      `INSERT INTO inventory_movements (id, product_id, transaction_id, id_referensi, reason, delta_weight_kg, delta_fish_count, balance_weight_kg, balance_fish_count, notes, created_by)
       VALUES ($1, $2, $3, 'TRX0001', 'terjual', -2.5, -5, 27.5, 75, '', $4)`,
      [randomUUID(), productId, txId, adminId],
    );

    const applied = await migrate(pool, 'up', schema);
    expect(applied.map((m) => m.name)).toEqual([
      '1795132800007_ds_processed_analysis',
      '1795132800008_ds_column_alignment',
      '1795132800009_drop_analysis_tables',
      '1795132800010_chat_messages',
      '1795132800011_sumber_data_indexes',
    ]);

    const counts = await pool.query<{
      h: number;
      t: number;
      m: number;
      admin: string;
    }>(`SELECT
      (SELECT COUNT(*)::int FROM harvests) AS h,
      (SELECT COUNT(*)::int FROM transactions) AS t,
      (SELECT COUNT(*)::int FROM inventory_movements) AS m,
      (SELECT admin FROM inventory_movements LIMIT 1) AS admin`);
    expect(counts.rows[0]).toEqual({ h: 1, t: 1, m: 1, admin: 'Pemilik' });

    const droppedTables = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = $1
         AND table_name IN ('analysis_indicators', 'analysis_cleaned_products', 'analysis_cleaned_sales')`,
      [schema],
    );
    expect(droppedTables.rows).toHaveLength(0);

    expect(await seedProduct(pool)).toBe(false);
    const harvestService = createHarvestService(pool);
    const inventoryService = createInventoryService(pool);
    const transactionService = createTransactionService(pool);
    await harvestService.createHarvest(adminId, {
      tanggal_panen: '2026-11-25',
      jumlah_ekor: 10,
      berat_kg: 4,
      kolam: 'Kolam 1',
      catatan: '',
    });
    await inventoryService.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 10,
      jumlah_ekor: 20,
      keterangan: 'Uji',
    });
    await transactionService.createTransaction(adminId, {
      tanggal_transaksi: '2026-11-25',
      jumlah_ekor: 2,
      berat_kg: 1,
      harga_per_kg_rp: 47500,
      metode_pengambilan: 'lokasi',
      nama_pembeli: '',
      catatan: '',
    });

    await migrate(pool, 'down', schema);
    await migrate(pool, 'down', schema);
    await migrate(pool, 'up', schema);
    const afterDownUp = await pool.query<{ t: number }>(
      'SELECT COUNT(*)::int AS t FROM transactions',
    );
    expect(afterDownUp.rows[0]?.t).toBe(2);
  });
});
