import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { streamPgCursor } from '../db/pool.js';
import type { SumberData } from '../validation/common.js';
import type {
  CreateTransactionInput,
  ListTransactionsQuery,
  PickupMethod,
  TransactionStatus,
} from '../validation/transaction.js';
import { parseNumericKg, parseSafeRupiah } from './product.repository.js';
import {
  assertUnpaginatedLimit,
  computePaginationBounds,
  normalizeJakartaTimestamp,
  normalizeNullableJakartaTimestamp,
  parseSafeWhole,
} from './repository-utils.js';

export interface TransactionRecord {
  id: string;
  id_transaksi: string;
  id_produk: string;
  tanggal_transaksi: string;
  waktu_dicatat: string;
  nama_pembeli: string;
  berat_kg: number;
  jumlah_ekor: number;
  harga_per_kg_rp: number;
  total_rp: number;
  metode_pengambilan: PickupMethod;
  status: TransactionStatus;
  alasan_pembatalan: string | null;
  waktu_dibatalkan: string | null;
  catatan: string;
  sumber_data: SumberData;
  dibatalkan_oleh: string | null;
  nama_pembatal: string | null;
  dibuat_oleh: string;
  nama_pembuat: string;
}

export interface TransactionSummary {
  jumlah_selesai: number;
  total_rp: number;
  total_berat_kg: number;
  total_ekor: number;
}

export interface TransactionPagination {
  halaman: number;
  batas: number;
  total: number;
  total_halaman: number;
}

interface DbTransactionRow {
  id: string;
  id_transaksi: string;
  id_produk: string;
  tanggal_transaksi: string;
  waktu_dicatat: Date | string;
  nama_pembeli: string;
  berat_kg: string | number;
  jumlah_ekor: number;
  harga_per_kg_rp: string | number;
  total_rp: string | number;
  metode_pengambilan: PickupMethod;
  status: TransactionStatus;
  alasan_pembatalan: string | null;
  waktu_dibatalkan: Date | string | null;
  catatan: string;
  sumber_data: SumberData;
  dibatalkan_oleh: string | null;
  nama_pembatal: string | null;
  dibuat_oleh: string;
  nama_pembuat: string;
}

interface DbLockedTransactionRow {
  id: string;
  id_transaksi: string;
  id_produk: string;
  jumlah_ekor: number;
  berat_kg: string | number;
  status: TransactionStatus;
}

interface DbTransactionAggregateRow {
  total: number;
  jumlah_selesai: number;
  total_rp: string;
  total_weight_hundredths: string;
  total_fish_count: string;
  has_synthetic: boolean | null;
}

function mapTransaction(row: DbTransactionRow): TransactionRecord {
  return {
    id: row.id,
    id_transaksi: row.id_transaksi,
    id_produk: row.id_produk,
    tanggal_transaksi: row.tanggal_transaksi,
    waktu_dicatat: normalizeJakartaTimestamp(row.waktu_dicatat),
    nama_pembeli: row.nama_pembeli,
    berat_kg: parseNumericKg(row.berat_kg),
    jumlah_ekor: row.jumlah_ekor,
    harga_per_kg_rp: parseSafeRupiah(row.harga_per_kg_rp),
    total_rp: parseSafeRupiah(row.total_rp),
    metode_pengambilan: row.metode_pengambilan,
    status: row.status,
    alasan_pembatalan: row.alasan_pembatalan,
    waktu_dibatalkan: normalizeNullableJakartaTimestamp(row.waktu_dibatalkan),
    catatan: row.catatan,
    sumber_data: row.sumber_data,
    dibatalkan_oleh: row.dibatalkan_oleh,
    nama_pembatal: row.nama_pembatal,
    dibuat_oleh: row.dibuat_oleh,
    nama_pembuat: row.nama_pembuat,
  };
}

const TRANSACTION_SELECT_COLUMNS = `
  t.id,
  t.id_transaksi,
  t.product_id AS id_produk,
  to_char(t.tanggal_transaksi, 'YYYY-MM-DD') AS tanggal_transaksi,
  t.waktu_dicatat,
  t.nama_pembeli,
  t.berat_kg,
  t.jumlah_ekor,
  t.harga_per_kg_rp,
  t.total_rp,
  t.metode_pengambilan,
  t.status,
  t.alasan_pembatalan,
  t.waktu_dibatalkan,
  t.catatan,
  t.sumber_data,
  t.voided_by AS dibatalkan_oleh,
  vu.name AS nama_pembatal,
  t.created_by AS dibuat_oleh,
  cu.name AS nama_pembuat
`;

function buildTransactionWhereClause(query: {
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  metode_pengambilan?: PickupMethod;
  status?: TransactionStatus;
  sumber_data?: SumberData;
}): { whereClause: string; values: unknown[] } {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (query.tanggal_mulai) {
    values.push(query.tanggal_mulai);
    conditions.push(`t.tanggal_transaksi >= $${values.length}::date`);
  }

  if (query.tanggal_akhir) {
    values.push(query.tanggal_akhir);
    conditions.push(`t.tanggal_transaksi <= $${values.length}::date`);
  }

  if (query.metode_pengambilan) {
    values.push(query.metode_pengambilan);
    conditions.push(`t.metode_pengambilan = $${values.length}`);
  }

  if (query.status) {
    values.push(query.status);
    conditions.push(`t.status = $${values.length}`);
  }

  if (query.sumber_data) {
    values.push(query.sumber_data);
    conditions.push(`t.sumber_data = $${values.length}`);
  }

  return {
    whereClause:
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    values,
  };
}

export class TransactionRepository {
  constructor(private readonly db: Pool | PoolClient) {}

  async create(params: {
    productId: string;
    adminUserId: string;
    totalRp: number;
    input: CreateTransactionInput;
  }): Promise<TransactionRecord> {
    const id = randomUUID();
    const { input } = params;
    const result = await this.db.query<DbTransactionRow>(
      `WITH inserted AS (
         INSERT INTO transactions (
           id,
           product_id,
           tanggal_transaksi,
           jumlah_ekor,
           berat_kg,
           harga_per_kg_rp,
           total_rp,
           metode_pengambilan,
           nama_pembeli,
           catatan,
           status,
           sumber_data,
           created_by
         )
         VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10, 'selesai', 'sistem', $11)
         RETURNING id, id_transaksi, product_id, tanggal_transaksi, waktu_dicatat,
                   nama_pembeli, berat_kg, jumlah_ekor, harga_per_kg_rp, total_rp,
                   metode_pengambilan, status, alasan_pembatalan, waktu_dibatalkan,
                   catatan, sumber_data, voided_by, created_by
       )
       SELECT ${TRANSACTION_SELECT_COLUMNS}
       FROM inserted t
       JOIN users cu ON cu.id = t.created_by
       LEFT JOIN users vu ON vu.id = t.voided_by`,
      [
        id,
        params.productId,
        input.tanggal_transaksi,
        input.jumlah_ekor,
        input.berat_kg.toFixed(2),
        input.harga_per_kg_rp,
        params.totalRp,
        input.metode_pengambilan,
        input.nama_pembeli,
        input.catatan,
        params.adminUserId,
      ],
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Gagal menyimpan transaksi penjualan.');
    }
    return mapTransaction(row);
  }

  async findByIdForUpdate(id: string): Promise<{
    id: string;
    id_transaksi: string;
    id_produk: string;
    jumlah_ekor: number;
    berat_kg: number;
    status: TransactionStatus;
  } | null> {
    const result = await this.db.query<DbLockedTransactionRow>(
      `SELECT id, id_transaksi, product_id AS id_produk, jumlah_ekor, berat_kg, status
       FROM transactions
       WHERE id = $1
       FOR UPDATE`,
      [id],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      id_transaksi: row.id_transaksi,
      id_produk: row.id_produk,
      jumlah_ekor: row.jumlah_ekor,
      berat_kg: parseNumericKg(row.berat_kg),
      status: row.status,
    };
  }

  async markVoided(params: {
    id: string;
    voidReason: string;
    voidedBy: string;
  }): Promise<TransactionRecord | null> {
    const result = await this.db.query<DbTransactionRow>(
      `WITH updated AS (
         UPDATE transactions
         SET status = 'dibatalkan',
             alasan_pembatalan = $2,
             waktu_dibatalkan = now(),
             voided_by = $3
         WHERE id = $1 AND status = 'selesai'
         RETURNING id, id_transaksi, product_id, tanggal_transaksi, waktu_dicatat,
                   nama_pembeli, berat_kg, jumlah_ekor, harga_per_kg_rp, total_rp,
                   metode_pengambilan, status, alasan_pembatalan, waktu_dibatalkan,
                   catatan, sumber_data, voided_by, created_by
       )
       SELECT ${TRANSACTION_SELECT_COLUMNS}
       FROM updated t
       JOIN users cu ON cu.id = t.created_by
       LEFT JOIN users vu ON vu.id = t.voided_by`,
      [params.id, params.voidReason, params.voidedBy],
    );
    const row = result.rows[0];
    return row ? mapTransaction(row) : null;
  }

  async *streamForExport(
    query: {
      tanggal_mulai?: string;
      tanggal_akhir?: string;
      metode_pengambilan?: PickupMethod;
      status?: TransactionStatus;
      sumber_data?: SumberData;
    },
    batchSize = 500,
  ): AsyncGenerator<TransactionRecord[], void, void> {
    const { whereClause, values } = buildTransactionWhereClause(query);
    const sql = `SELECT ${TRANSACTION_SELECT_COLUMNS}
                 FROM transactions t
                 JOIN users cu ON cu.id = t.created_by
                 LEFT JOIN users vu ON vu.id = t.voided_by
                 ${whereClause}
                 ORDER BY t.tanggal_transaksi DESC, t.waktu_dicatat DESC, t.id DESC`;
    for await (const batch of streamPgCursor<DbTransactionRow>(
      this.db,
      sql,
      values,
      batchSize,
    )) {
      yield batch.map(mapTransaction);
    }
  }

  async list(query: ListTransactionsQuery): Promise<{
    transaksi: TransactionRecord[];
    ringkasan: TransactionSummary;
    paginasi: TransactionPagination;
    mengandung_data_contoh: boolean;
  }> {
    const { whereClause, values } = buildTransactionWhereClause(query);
    const syntheticExpr = query.sumber_data
      ? query.sumber_data === 'sintetis'
        ? '(COUNT(*) > 0)'
        : 'false'
      : "BOOL_OR(t.sumber_data = 'sintetis')";
    const aggResult = await this.db.query<DbTransactionAggregateRow>(
      `SELECT COUNT(*)::integer AS total,
              COUNT(*) FILTER (WHERE t.status = 'selesai')::integer AS jumlah_selesai,
              COALESCE(SUM(t.total_rp) FILTER (WHERE t.status = 'selesai'), 0)::text AS total_rp,
              COALESCE(ROUND(SUM(t.berat_kg) FILTER (WHERE t.status = 'selesai') * 100), 0)::text AS total_weight_hundredths,
              COALESCE(SUM(t.jumlah_ekor) FILTER (WHERE t.status = 'selesai'), 0)::text AS total_fish_count,
              ${syntheticExpr} AS has_synthetic
       FROM transactions t
       ${whereClause}`,
      values,
    );

    const aggRow = aggResult.rows[0];
    const total = aggRow?.total ?? 0;
    const mengandungDataContoh = Boolean(aggRow?.has_synthetic);
    assertUnpaginatedLimit(query.semua, total);

    const totalRp = parseSafeWhole(aggRow?.total_rp ?? '0');
    const totalWeightHundredths = parseSafeWhole(
      aggRow?.total_weight_hundredths ?? '0',
    );
    const totalEkor = parseSafeWhole(aggRow?.total_fish_count ?? '0');
    const bounds = computePaginationBounds(total, query);

    if (total === 0) {
      return {
        transaksi: [],
        ringkasan: {
          jumlah_selesai: aggRow?.jumlah_selesai ?? 0,
          total_rp: totalRp,
          total_berat_kg: totalWeightHundredths / 100,
          total_ekor: totalEkor,
        },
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
    const rowsResult = await this.db.query<DbTransactionRow>(
      `SELECT t.id,
              t.id_transaksi,
              t.product_id AS id_produk,
              to_char(t.tanggal_transaksi, 'YYYY-MM-DD') AS tanggal_transaksi,
              to_char(t.waktu_dicatat AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD"T"HH24:MI:SS"+07:00"') AS waktu_dicatat,
              t.nama_pembeli,
              t.berat_kg,
              t.jumlah_ekor,
              t.harga_per_kg_rp,
              t.total_rp,
              t.metode_pengambilan,
              t.status,
              t.alasan_pembatalan,
              CASE
                WHEN t.waktu_dibatalkan IS NULL THEN NULL
                ELSE to_char(t.waktu_dibatalkan AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD"T"HH24:MI:SS"+07:00"')
              END AS waktu_dibatalkan,
              t.catatan,
              t.sumber_data,
              t.voided_by AS dibatalkan_oleh,
              vu.name AS nama_pembatal,
              t.created_by AS dibuat_oleh,
              cu.name AS nama_pembuat
       FROM transactions t
       JOIN users cu ON cu.id = t.created_by
       LEFT JOIN users vu ON vu.id = t.voided_by
       ${whereClause}
       ORDER BY t.tanggal_transaksi DESC, t.waktu_dicatat DESC, t.id DESC
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      [...values, bounds.limit, bounds.offset],
    );

    const transaksi = rowsResult.rows.map(mapTransaction);

    return {
      transaksi,
      ringkasan: {
        jumlah_selesai: aggRow?.jumlah_selesai ?? 0,
        total_rp: totalRp,
        total_berat_kg: totalWeightHundredths / 100,
        total_ekor: totalEkor,
      },
      paginasi: {
        halaman: bounds.halamanEfektif,
        batas: query.semua ? Math.max(transaksi.length, 1) : query.batas,
        total,
        total_halaman: bounds.totalHalaman,
      },
      mengandung_data_contoh: mengandungDataContoh,
    };
  }
}
