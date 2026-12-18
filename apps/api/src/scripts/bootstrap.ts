import 'dotenv/config';
import Joi from 'joi';
import { databaseUrlSchema, readConfig } from '../config/auth-env.js';
import { migrate } from '../db/migrate.js';
import { createPool } from '../db/pool.js';
import { seedAdmin } from '../services/seed-admin.js';
import { seedProduct } from '../services/seed-product.js';
import {
  seedSynthetic,
  SeedSyntheticError,
} from '../services/seed-synthetic.js';

function isTruthyEnv(
  value: string | undefined,
  defaultValue: boolean,
): boolean {
  if (value === undefined || value === '') return defaultValue;
  return value.trim().toLowerCase() === 'true';
}

try {
  const config = readConfig(
    Joi.object<{ DATABASE_URL: string }>({ DATABASE_URL: databaseUrlSchema }),
    process.env,
  );
  const pool = createPool(config.DATABASE_URL);
  try {
    console.info('==> Running PostgreSQL migrations...');
    const migrations = await migrate(pool, 'up');
    console.info(`Migrasi up selesai: ${migrations.length}.`);

    if (
      process.env.ADMIN_NAME &&
      process.env.ADMIN_EMAIL &&
      process.env.ADMIN_PASSWORD
    ) {
      console.info('==> Ensuring initial admin account exists...');
      const adminCreated = await seedAdmin(pool, {
        ADMIN_NAME: process.env.ADMIN_NAME,
        ADMIN_EMAIL: process.env.ADMIN_EMAIL,
        ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
      });
      console.info(
        adminCreated
          ? 'Akun admin berhasil dibuat.'
          : 'Akun sudah tersedia. Kredensial tidak diubah.',
      );
    }

    if (isTruthyEnv(process.env.AUTO_SEED_PRODUCT, true)) {
      console.info('==> Ensuring default product record exists...');
      const productCreated = await seedProduct(pool);
      console.info(
        productCreated
          ? 'Produk default berhasil dibuat.'
          : 'Produk sudah tersedia. Data tidak diubah.',
      );
    }

    if (isTruthyEnv(process.env.AUTO_SEED_SYNTHETIC, false)) {
      console.info('==> Ensuring synthetic demo dataset exists...');
      try {
        const result = await seedSynthetic(pool, {
          ...(process.env.ADMIN_EMAIL
            ? { adminEmail: process.env.ADMIN_EMAIL }
            : {}),
          databaseUrl: config.DATABASE_URL,
        });
        if (result.seeded) {
          console.info(
            `Data contoh sintetis berhasil dimuat (${result.counts.harvests} panen, ${result.counts.transactions} transaksi, ${result.counts.inventoryMovements} mutasi stok; saldo akhir ${result.finalStock.saldo_kg} kg • ${result.finalStock.saldo_ekor} ekor).`,
          );
        } else if (result.reason === 'existing_live_product') {
          console.info(
            'Pengaturan produk asli UMKM sudah disimpan. Data contoh sintetis tidak dimuat.',
          );
        } else {
          console.info(
            'Data operasional sudah tersedia. Data contoh sintetis tidak diubah.',
          );
        }
      } catch (error) {
        if (
          error instanceof SeedSyntheticError &&
          error.message.includes('db:seed:admin')
        ) {
          console.warn(
            `Peringatan startup: ${error.message} Melewati AUTO_SEED_SYNTHETIC agar server tetap dapat berjalan.`,
          );
        } else {
          throw error;
        }
      }
    }
  } finally {
    await pool.end();
  }
} catch (error) {
  if (error instanceof SeedSyntheticError) {
    console.error(`Bootstrap API gagal: ${error.message}`);
  } else {
    console.error(
      'Bootstrap API gagal. Periksa DATABASE_URL, kredensial admin, dan berkas migrasi/CSV. Nilai koneksi tidak ditampilkan.',
    );
  }
  process.exitCode = 1;
}
