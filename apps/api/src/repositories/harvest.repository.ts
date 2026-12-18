import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { streamPgCursor } from '../db/pool.js';
import type { SumberData } from '../validation/common.js';
import type {
  ListHarvestsQuery,
  SaveHarvestInput,
} from '../validation/harvest.js';
import { parseNumericKg } from './product.repository.js';
import {
  assertUnpaginatedLimit,
  computePaginationBounds,
  normalizeJakartaTimestamp,
  parseSafeWhole,
} from './repository-utils.js';

export interface HarvestRecord {
  id: string;
  id_panen: string;
  tanggal_panen: string;
  kolam: string;
  jumlah_ekor: number;
  berat_kg: number;
  catatan: string;
  sumber_data: SumberData;
  dibuat_oleh: string;
  nama_pembuat: string;
  diperbarui_oleh: string;
  nama_pembaru: string;
  dibuat_pada: string;
  diperbarui_pada: string;
}

export interface HarvestSummary {
  total_berat_kg: number;
  total_ekor: number;
}

export interface HarvestPagination {
  halaman: number;
  batas: number;
  total: number;
  total_halaman: number;
}

interface DbHarvestRow {
  id: string;
  id_panen: string;
  tanggal_panen: string;
  kolam: string;
  jumlah_ekor: number;
  berat_kg: string | number;
  catatan: string;
  sumber_data: SumberData;
  dibuat_oleh: string;
  nama_pembuat: string;
  diperbarui_oleh: string;
  nama_pembaru: string;
  dibuat_pada: Date | string;
  diperbarui_pada: Date | string;
}

interface DbHarvestAggregateRow {
  total: number;
  total_weight_hundredths: string;
  total_fish_count: string;
  has_synthetic: boolean | null;
}

function mapHarvest(row: DbHarvestRow): HarvestRecord {
  return {
    id: row.id,
    id_panen: row.id_panen,
    tanggal_panen: row.tanggal_panen,
    kolam: row.kolam,
    jumlah_ekor: row.jumlah_ekor,
    berat_kg: parseNumericKg(row.berat_kg),
    catatan: row.catatan,
    sumber_data: row.sumber_data,
    dibuat_oleh: row.dibuat_oleh,
    nama_pembuat: row.nama_pembuat,
    diperbarui_oleh: row.diperbarui_oleh,
    nama_pembaru: row.nama_pembaru,
    dibuat_pada: normalizeJakartaTimestamp(row.dibuat_pada),
    diperbarui_pada: normalizeJakartaTimestamp(row.diperbarui_pada),
  };
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

const HARVEST_SELECT_COLUMNS = `
  h.id,
  h.id_panen,
  to_char(h.tanggal_panen, 'YYYY-MM-DD') AS tanggal_panen,
  h.kolam,
  h.jumlah_ekor,
  h.berat_kg,
  h.catatan,
  h.sumber_data,
  h.created_by AS dibuat_oleh,
  cu.name AS nama_pembuat,
  h.updated_by AS diperbarui_oleh,
  uu.name AS nama_pembaru,
  h.created_at AS dibuat_pada,
  h.updated_at AS diperbarui_pada
`;

function buildHarvestWhereClause(query: {
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  kolam?: string;
  sumber_data?: SumberData;
}): { whereClause: string; values: unknown[] } {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (query.tanggal_mulai) {
    values.push(query.tanggal_mulai);
    conditions.push(`h.tanggal_panen >= $${values.length}::date`);
  }

  if (query.tanggal_akhir) {
    values.push(query.tanggal_akhir);
    conditions.push(`h.tanggal_panen <= $${values.length}::date`);
  }

  const pondFilter = query.kolam?.trim();
  if (pondFilter) {
    values.push(`%${escapeIlikePattern(pondFilter)}%`);
    conditions.push(`h.kolam ILIKE $${values.length} ESCAPE '\\'`);
  }

  if (query.sumber_data) {
    values.push(query.sumber_data);
    conditions.push(`h.sumber_data = $${values.length}`);
  }

  return {
    whereClause:
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    values,
  };
}

export class HarvestRepository {
  constructor(private readonly db: Pool | PoolClient) {}

  async create(
    adminUserId: string,
    input: SaveHarvestInput,
  ): Promise<HarvestRecord> {
    const id = randomUUID();
    const result = await this.db.query<DbHarvestRow>(
      `WITH inserted AS (
         INSERT INTO harvests (
           id,
           tanggal_panen,
           jumlah_ekor,
           berat_kg,
           kolam,
           catatan,
           sumber_data,
           created_by,
           updated_by
         )
         VALUES ($1, $2::date, $3, $4, $5, $6, 'sistem', $7, $7)
         RETURNING id, id_panen, tanggal_panen, jumlah_ekor, berat_kg, kolam,
                   catatan, sumber_data, created_by, updated_by, created_at, updated_at
       )
       SELECT ${HARVEST_SELECT_COLUMNS}
       FROM inserted h
       JOIN users cu ON cu.id = h.created_by
       JOIN users uu ON uu.id = h.updated_by`,
      [
        id,
        input.tanggal_panen,
        input.jumlah_ekor,
        input.berat_kg.toFixed(2),
        input.kolam,
        input.catatan,
        adminUserId,
      ],
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Gagal menyimpan catatan panen.');
    }
    return mapHarvest(row);
  }

  async updateById(
    id: string,
    adminUserId: string,
    input: SaveHarvestInput,
  ): Promise<HarvestRecord | null> {
    const result = await this.db.query<DbHarvestRow>(
      `WITH updated AS (
         UPDATE harvests
         SET tanggal_panen = $2::date,
             jumlah_ekor = $3,
             berat_kg = $4,
             kolam = $5,
             catatan = $6,
             sumber_data = 'sistem',
             updated_by = $7,
             updated_at = now()
         WHERE id = $1
         RETURNING id, id_panen, tanggal_panen, jumlah_ekor, berat_kg, kolam,
                   catatan, sumber_data, created_by, updated_by, created_at, updated_at
       )
       SELECT ${HARVEST_SELECT_COLUMNS}
       FROM updated h
       JOIN users cu ON cu.id = h.created_by
       JOIN users uu ON uu.id = h.updated_by`,
      [
        id,
        input.tanggal_panen,
        input.jumlah_ekor,
        input.berat_kg.toFixed(2),
        input.kolam,
        input.catatan,
        adminUserId,
      ],
    );

    const row = result.rows[0];
    return row ? mapHarvest(row) : null;
  }

  async deleteById(id: string): Promise<boolean> {
    const result = await this.db.query<{ id: string }>(
      `DELETE FROM harvests
       WHERE id = $1
       RETURNING id`,
      [id],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async *streamForExport(
    query: {
      tanggal_mulai?: string;
      tanggal_akhir?: string;
      kolam?: string;
      sumber_data?: SumberData;
    },
    batchSize = 500,
  ): AsyncGenerator<HarvestRecord[], void, void> {
    const { whereClause, values } = buildHarvestWhereClause(query);
    const sql = `SELECT ${HARVEST_SELECT_COLUMNS}
                 FROM harvests h
                 JOIN users cu ON cu.id = h.created_by
                 JOIN users uu ON uu.id = h.updated_by
                 ${whereClause}
                 ORDER BY h.tanggal_panen DESC, h.created_at DESC, h.id DESC`;
    for await (const batch of streamPgCursor<DbHarvestRow>(
      this.db,
      sql,
      values,
      batchSize,
    )) {
      yield batch.map(mapHarvest);
    }
  }

  async findByCodeForUpdate(idPanen: string): Promise<{
    id: string;
    id_panen: string;
    tanggal_panen: string;
    jumlah_ekor: number;
    berat_kg: number;
  } | null> {
    const result = await this.db.query<{
      id: string;
      id_panen: string;
      tanggal_panen: string;
      jumlah_ekor: number;
      berat_kg: string | number;
    }>(
      `SELECT id,
              id_panen,
              to_char(tanggal_panen, 'YYYY-MM-DD') AS tanggal_panen,
              jumlah_ekor,
              berat_kg
       FROM harvests
       WHERE id_panen = $1
       FOR UPDATE`,
      [idPanen],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      id_panen: row.id_panen,
      tanggal_panen: row.tanggal_panen,
      jumlah_ekor: row.jumlah_ekor,
      berat_kg: parseNumericKg(row.berat_kg),
    };
  }

  async list(query: ListHarvestsQuery): Promise<{
    panen: HarvestRecord[];
    ringkasan: HarvestSummary;
    paginasi: HarvestPagination;
    mengandung_data_contoh: boolean;
  }> {
    const { whereClause, values } = buildHarvestWhereClause(query);
    const syntheticExpr = query.sumber_data
      ? query.sumber_data === 'sintetis'
        ? '(COUNT(*) > 0)'
        : 'false'
      : "BOOL_OR(h.sumber_data = 'sintetis')";
    const aggResult = await this.db.query<DbHarvestAggregateRow>(
      `SELECT COUNT(*)::integer AS total,
              COALESCE(ROUND(SUM(h.berat_kg) * 100), 0)::text AS total_weight_hundredths,
              COALESCE(SUM(h.jumlah_ekor), 0)::text AS total_fish_count,
              ${syntheticExpr} AS has_synthetic
       FROM harvests h
       ${whereClause}`,
      values,
    );

    const aggRow = aggResult.rows[0];
    const total = aggRow?.total ?? 0;
    const mengandungDataContoh = Boolean(aggRow?.has_synthetic);
    assertUnpaginatedLimit(query.semua, total);

    const totalWeightHundredths = parseSafeWhole(
      aggRow?.total_weight_hundredths ?? '0',
    );
    const totalFishCount = parseSafeWhole(aggRow?.total_fish_count ?? '0');
    const bounds = computePaginationBounds(total, query);

    if (total === 0) {
      return {
        panen: [],
        ringkasan: {
          total_berat_kg: totalWeightHundredths / 100,
          total_ekor: totalFishCount,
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
    const rowsResult = await this.db.query<DbHarvestRow>(
      `SELECT h.id,
              h.id_panen,
              to_char(h.tanggal_panen, 'YYYY-MM-DD') AS tanggal_panen,
              h.kolam,
              h.jumlah_ekor,
              h.berat_kg,
              h.catatan,
              h.sumber_data,
              h.created_by AS dibuat_oleh,
              cu.name AS nama_pembuat,
              h.updated_by AS diperbarui_oleh,
              uu.name AS nama_pembaru,
              to_char(h.created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD"T"HH24:MI:SS"+07:00"') AS dibuat_pada,
              to_char(h.updated_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD"T"HH24:MI:SS"+07:00"') AS diperbarui_pada
       FROM harvests h
       JOIN users cu ON cu.id = h.created_by
       JOIN users uu ON uu.id = h.updated_by
       ${whereClause}
       ORDER BY h.tanggal_panen DESC, h.created_at DESC, h.id DESC
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      [...values, bounds.limit, bounds.offset],
    );

    const panen = rowsResult.rows.map(mapHarvest);

    return {
      panen,
      ringkasan: {
        total_berat_kg: totalWeightHundredths / 100,
        total_ekor: totalFishCount,
      },
      paginasi: {
        halaman: bounds.halamanEfektif,
        batas: query.semua ? Math.max(panen.length, 1) : query.batas,
        total,
        total_halaman: bounds.totalHalaman,
      },
      mengandung_data_contoh: mengandungDataContoh,
    };
  }
}
