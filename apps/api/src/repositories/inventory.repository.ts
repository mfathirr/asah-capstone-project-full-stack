import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { streamPgCursor } from '../db/pool.js';
import type { SumberData } from '../validation/common.js';
import type {
  InventoryReason,
  ListMovementsQuery,
} from '../validation/inventory.js';
import {
  mapAdminProduct,
  parseNumericKg,
  PRODUCT_ADMIN_COLUMNS,
  type AdminProduct,
  type DbProductRow,
} from './product.repository.js';
import {
  assertUnpaginatedLimit,
  computePaginationBounds,
  normalizeJakartaTimestamp,
  parseSafeWhole,
} from './repository-utils.js';

export interface InventoryMovement {
  id: string;
  id_mutasi: string;
  id_produk: string;
  id_transaksi_ref: string | null;
  waktu: string;
  jenis: InventoryReason;
  perubahan_kg: number;
  perubahan_ekor: number;
  saldo_kg: number;
  saldo_ekor: number;
  id_referensi: string | null;
  keterangan: string;
  dibuat_oleh: string;
  admin: string;
  sumber_data: SumberData;
}

export interface MovementPagination {
  halaman: number;
  batas: number;
  total: number;
  total_halaman: number;
}

interface DbMovementRow {
  id: string;
  id_mutasi: string;
  id_produk: string;
  id_transaksi_ref: string | null;
  waktu: Date | string;
  jenis: InventoryReason;
  perubahan_kg: string | number;
  perubahan_ekor: number;
  saldo_kg: string | number;
  saldo_ekor: number;
  id_referensi: string | null;
  keterangan: string;
  dibuat_oleh: string;
  admin: string;
  sumber_data: SumberData;
}

interface DbMovementAggregateRow {
  total: number;
  has_synthetic: boolean | null;
}

function mapMovement(row: DbMovementRow): InventoryMovement {
  return {
    id: row.id,
    id_mutasi: row.id_mutasi,
    id_produk: row.id_produk,
    id_transaksi_ref: row.id_transaksi_ref,
    waktu: normalizeJakartaTimestamp(row.waktu),
    jenis: row.jenis,
    perubahan_kg: parseNumericKg(row.perubahan_kg),
    perubahan_ekor: row.perubahan_ekor,
    saldo_kg: parseNumericKg(row.saldo_kg),
    saldo_ekor: row.saldo_ekor,
    id_referensi: row.id_referensi,
    keterangan: row.keterangan,
    dibuat_oleh: row.dibuat_oleh,
    admin: row.admin,
    sumber_data: row.sumber_data,
  };
}

function buildMovementWhereClause(
  productId: string,
  query: {
    jenis?: InventoryReason;
    tanggal_mulai?: string;
    tanggal_akhir?: string;
    sumber_data?: SumberData;
  },
): { whereClause: string; values: unknown[] } {
  const conditions: string[] = ['m.product_id = $1'];
  const values: unknown[] = [productId];

  if (query.jenis) {
    values.push(query.jenis);
    conditions.push(`m.jenis = $${values.length}`);
  }

  if (query.tanggal_mulai) {
    values.push(query.tanggal_mulai);
    conditions.push(
      `m.waktu >= ($${values.length}::date AT TIME ZONE 'Asia/Jakarta')`,
    );
  }

  if (query.tanggal_akhir) {
    values.push(query.tanggal_akhir);
    conditions.push(
      `m.waktu < (($${values.length}::date + 1) AT TIME ZONE 'Asia/Jakarta')`,
    );
  }

  if (query.sumber_data) {
    values.push(query.sumber_data);
    conditions.push(`m.sumber_data = $${values.length}`);
  }

  return {
    whereClause: conditions.join(' AND '),
    values,
  };
}

export class InventoryRepository {
  constructor(private readonly db: Pool | PoolClient) {}

  async insertMovementAndUpdateStock(params: {
    productId: string;
    reason: InventoryReason;
    deltaWeightKg: number;
    deltaFishCount: number;
    balanceWeightKg: number;
    balanceFishCount: number;
    notes: string;
    createdBy: string;
    transactionId?: string | null;
    idReferensi?: string | null;
  }): Promise<{ produk: AdminProduct; mutasi: InventoryMovement }> {
    const productResult = await this.db.query<DbProductRow>(
      `UPDATE products
       SET saldo_kg = $2,
           saldo_ekor = $3,
           tanggal_update = (now() AT TIME ZONE 'Asia/Jakarta')::date,
           updated_at = now()
       WHERE id = $1
       RETURNING ${PRODUCT_ADMIN_COLUMNS}`,
      [
        params.productId,
        params.balanceWeightKg.toFixed(2),
        params.balanceFishCount,
      ],
    );
    const productRow = productResult.rows[0];
    if (!productRow) {
      throw new Error('Produk tidak ditemukan saat memperbarui stok.');
    }

    const movementId = randomUUID();
    const movementResult = await this.db.query<DbMovementRow>(
      `INSERT INTO inventory_movements (
         id,
         product_id,
         transaction_id,
         id_referensi,
         jenis,
         perubahan_kg,
         perubahan_ekor,
         saldo_kg,
         saldo_ekor,
         keterangan,
         created_by,
         admin,
         sumber_data
       )
       SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, u.id, u.name, 'sistem'
       FROM users u
       WHERE u.id = $11
       RETURNING id, id_mutasi, product_id AS id_produk,
                 transaction_id AS id_transaksi_ref, id_referensi, jenis,
                 perubahan_kg, perubahan_ekor, saldo_kg, saldo_ekor,
                 keterangan, created_by AS dibuat_oleh, admin, sumber_data, waktu`,
      [
        movementId,
        params.productId,
        params.transactionId ?? null,
        params.idReferensi ?? null,
        params.reason,
        params.deltaWeightKg.toFixed(2),
        params.deltaFishCount,
        params.balanceWeightKg.toFixed(2),
        params.balanceFishCount,
        params.notes,
        params.createdBy,
      ],
    );

    const movementRow = movementResult.rows[0];
    if (!movementRow) {
      throw new Error('Gagal mencatat riwayat mutasi stok.');
    }

    return {
      produk: mapAdminProduct(productRow),
      mutasi: mapMovement(movementRow),
    };
  }

  async *streamForExport(
    productId: string,
    query: {
      jenis?: InventoryReason;
      tanggal_mulai?: string;
      tanggal_akhir?: string;
      sumber_data?: SumberData;
    },
    batchSize = 500,
  ): AsyncGenerator<InventoryMovement[], void, void> {
    const { whereClause, values } = buildMovementWhereClause(productId, query);
    const sql = `SELECT m.id, m.id_mutasi, m.product_id AS id_produk,
                        m.transaction_id AS id_transaksi_ref, m.id_referensi,
                        m.jenis, m.perubahan_kg, m.perubahan_ekor,
                        m.saldo_kg, m.saldo_ekor, m.keterangan,
                        m.created_by AS dibuat_oleh,
                        COALESCE(NULLIF(m.admin, ''), u.name) AS admin,
                        m.sumber_data,
                        m.waktu
                 FROM inventory_movements m
                 JOIN users u ON u.id = m.created_by
                 WHERE ${whereClause}
                 ORDER BY m.waktu DESC, m.id DESC`;
    for await (const batch of streamPgCursor<DbMovementRow>(
      this.db,
      sql,
      values,
      batchSize,
    )) {
      yield batch.map(mapMovement);
    }
  }

  async sumRestockedByReference(
    productId: string,
    idReferensi: string,
  ): Promise<{ weightHundredths: number; fishCount: number }> {
    const result = await this.db.query<{
      weight_hundredths: string;
      fish_count: string;
    }>(
      `SELECT COALESCE(ROUND(SUM(perubahan_kg) * 100), 0)::text AS weight_hundredths,
              COALESCE(SUM(perubahan_ekor), 0)::text AS fish_count
       FROM inventory_movements
       WHERE product_id = $1
         AND jenis = 'masuk'
         AND id_referensi = $2`,
      [productId, idReferensi],
    );
    const row = result.rows[0];
    return {
      weightHundredths: parseSafeWhole(row?.weight_hundredths ?? '0'),
      fishCount: parseSafeWhole(row?.fish_count ?? '0'),
    };
  }

  async listByProduct(
    productId: string,
    query: ListMovementsQuery,
  ): Promise<{
    mutasi_stok: InventoryMovement[];
    paginasi: MovementPagination;
    mengandung_data_contoh: boolean;
  }> {
    const { whereClause, values } = buildMovementWhereClause(productId, query);
    const syntheticExpr = query.sumber_data
      ? query.sumber_data === 'sintetis'
        ? '(COUNT(*) > 0)'
        : 'false'
      : "BOOL_OR(m.sumber_data = 'sintetis')";
    const aggResult = await this.db.query<DbMovementAggregateRow>(
      `SELECT COUNT(*)::integer AS total,
              ${syntheticExpr} AS has_synthetic
       FROM inventory_movements m
       WHERE ${whereClause}`,
      values,
    );

    const total = aggResult.rows[0]?.total ?? 0;
    const mengandungDataContoh = Boolean(aggResult.rows[0]?.has_synthetic);
    assertUnpaginatedLimit(query.semua, total);
    const bounds = computePaginationBounds(total, query);

    if (total === 0) {
      return {
        mutasi_stok: [],
        paginasi: {
          halaman: bounds.halamanEfektif,
          batas: query.semua ? 1 : query.batas,
          total: 0,
          total_halaman: bounds.totalHalaman,
        },
        mengandung_data_contoh: false,
      };
    }

    const limitParam = values.length + 1;
    const offsetParam = values.length + 2;
    const rowsResult = await this.db.query<DbMovementRow>(
      `SELECT m.id,
              m.id_mutasi,
              m.product_id AS id_produk,
              m.transaction_id AS id_transaksi_ref,
              m.id_referensi,
              m.jenis,
              m.perubahan_kg,
              m.perubahan_ekor,
              m.saldo_kg,
              m.saldo_ekor,
              m.keterangan,
              m.created_by AS dibuat_oleh,
              COALESCE(NULLIF(m.admin, ''), u.name) AS admin,
              m.sumber_data,
              to_char(m.waktu AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD"T"HH24:MI:SS"+07:00"') AS waktu
       FROM inventory_movements m
       JOIN users u ON u.id = m.created_by
       WHERE ${whereClause}
       ORDER BY m.waktu DESC, m.id DESC
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      [...values, bounds.limit, bounds.offset],
    );

    const mutasi_stok = rowsResult.rows.map(mapMovement);
    return {
      mutasi_stok,
      paginasi: {
        halaman: bounds.halamanEfektif,
        batas: query.semua ? Math.max(mutasi_stok.length, 1) : query.batas,
        total,
        total_halaman: bounds.totalHalaman,
      },
      mengandung_data_contoh: mengandungDataContoh,
    };
  }
}
