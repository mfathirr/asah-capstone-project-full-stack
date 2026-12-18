import type { MigrationBuilder } from 'node-pg-migrate';

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE INDEX IF NOT EXISTS transactions_product_status_sumber_tanggal_idx
      ON transactions (product_id, status, sumber_data, tanggal_transaksi DESC);

    CREATE INDEX IF NOT EXISTS inventory_movements_product_sumber_waktu_idx
      ON inventory_movements (product_id, sumber_data, waktu DESC);

    CREATE INDEX IF NOT EXISTS harvests_sumber_tanggal_idx
      ON harvests (sumber_data, tanggal_panen DESC);
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql(`
    DROP INDEX IF EXISTS harvests_sumber_tanggal_idx;
    DROP INDEX IF EXISTS inventory_movements_product_sumber_waktu_idx;
    DROP INDEX IF EXISTS transactions_product_status_sumber_tanggal_idx;
  `);
}
