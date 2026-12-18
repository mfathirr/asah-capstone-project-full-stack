import 'dotenv/config';
import Joi from 'joi';
import { databaseUrlSchema, readConfig } from '../config/auth-env.js';
import { createPool } from '../db/pool.js';
import {
  seedSynthetic,
  SeedSyntheticError,
} from '../services/seed-synthetic.js';

const USAGE_TEXT = [
  'Penggunaan: npm run db:seed:synthetic [-- --reset] [-- --force-production]',
  '',
  'Opsi:',
  '  --reset             Hapus tabel operasional (panen, transaksi, mutasi stok) dan muat ulang data contoh.',
  '  --force-production  Izinkan --reset pada NODE_ENV non-dev/test atau host database remote.',
  '  --help, -h          Tampilkan bantuan ini.',
].join('\n');

function parseCliFlags(argv: string[]): {
  help: boolean;
  reset: boolean;
  forceProductionReset: boolean;
} {
  let help = false;
  let reset = false;
  let forceProductionReset = false;

  for (const arg of argv) {
    if (arg === '--') continue;
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--reset') {
      reset = true;
    } else if (arg === '--force-production') {
      forceProductionReset = true;
    } else {
      throw new SeedSyntheticError(
        'Argumen tidak dikenali. Opsi yang didukung: --reset, --force-production, --help.',
      );
    }
  }

  return { help, reset, forceProductionReset };
}

try {
  const flags = parseCliFlags(process.argv.slice(2));
  if (flags.help) {
    console.info(USAGE_TEXT);
  } else {
    const config = readConfig(
      Joi.object<{ DATABASE_URL: string }>({ DATABASE_URL: databaseUrlSchema }),
      process.env,
    );
    const pool = createPool(config.DATABASE_URL);
    try {
      const result = await seedSynthetic(pool, {
        ...(process.env.ADMIN_EMAIL
          ? { adminEmail: process.env.ADMIN_EMAIL }
          : {}),
        reset: flags.reset,
        forceProductionReset: flags.forceProductionReset,
        databaseUrl: config.DATABASE_URL,
      });
      if (result.seeded) {
        const actionLabel = result.resetApplied
          ? 'Data contoh sintetis berhasil direset dan dimuat ulang'
          : 'Data contoh sintetis berhasil dimuat';
        console.info(
          `${actionLabel} (${result.counts.harvests} panen, ${result.counts.transactions} transaksi, ${result.counts.inventoryMovements} mutasi stok; saldo akhir ${result.finalStock.saldo_kg} kg • ${result.finalStock.saldo_ekor} ekor).`,
        );
      } else if (result.reason === 'existing_live_product') {
        console.info(
          'Pengaturan produk asli UMKM sudah disimpan. Data contoh sintetis tidak dimuat (gunakan --reset untuk mengatur ulang ke data demo).',
        );
      } else {
        console.info(
          'Data operasional sudah tersedia. Data contoh sintetis tidak diubah (gunakan --reset untuk mengatur ulang data demo).',
        );
      }
    } finally {
      await pool.end();
    }
  }
} catch (error) {
  if (error instanceof SeedSyntheticError) {
    console.error(`Seeder data sintetis gagal: ${error.message}`);
  } else {
    console.error(
      'Seeder data sintetis gagal. Periksa DATABASE_URL, file di data/sintetis/, akun admin (db:seed:admin), dan pastikan migrasi sudah dijalankan. Nilai koneksi tidak ditampilkan.',
    );
  }
  process.exitCode = 1;
}
