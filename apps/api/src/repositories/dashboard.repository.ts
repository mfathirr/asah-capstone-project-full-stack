import type { Pool, PoolClient } from 'pg';
import type { SumberData } from '../validation/common.js';
import type { PickupMethod } from '../validation/transaction.js';

export interface DashboardSalesAggRow {
  jumlah_selesai: number;
  total_rp: string;
  total_weight_hundredths: string;
  total_ekor: number;
}

export interface DashboardPickupAggRow {
  metode_pengambilan: PickupMethod;
  jumlah: number;
  weight_hundredths: string;
  total_rp: string;
}

export interface DashboardDailySeriesAggRow {
  tanggal: string;
  total_rp: string;
  jumlah_transaksi: number;
}

export interface DashboardMortalityAggRow {
  jumlah_kejadian: number;
  mortality_weight_hundredths: string;
  jumlah_ekor: number;
}

export interface DashboardHarvestVsRestockAggRow {
  harvested_weight_hundredths: string;
  panen_ekor: number;
  restocked_weight_hundredths: string;
  masuk_ekor: number;
}

interface DbTxGroupingRow {
  is_daily_bucket: number;
  metode_pengambilan: PickupMethod | null;
  tx_date: string | null;
  tx_count: number;
  weight_hundredths: string;
  total_rp: string;
  fish_count: string;
  has_synthetic: boolean | null;
}

interface DbMovementAggRow {
  mortality_event_count: number;
  mortality_weight_hundredths: string;
  mortality_fish_count: string;
  restocked_weight_hundredths: string;
  restocked_fish_count: string;
  has_synthetic: boolean | null;
  stock_has_synthetic: boolean | null;
}

interface DbHarvestAggRow {
  harvested_weight_hundredths: string;
  harvested_fish_count: string;
  has_synthetic: boolean | null;
}

function parseSafeInt(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error('Nilai agregat dasbor melebihi batas bilangan bulat aman.');
  }
  return parsed;
}

export class DashboardRepository {
  constructor(private readonly db: Pool | PoolClient) {}

  async getSummaryAggregates(params: {
    productId: string;
    tanggalMulai: string;
    tanggalAkhir: string;
    sumberData?: SumberData;
    checkLiveStockSynthetic?: boolean;
  }): Promise<{
    penjualan: DashboardSalesAggRow;
    rincian_metode_pengambilan: DashboardPickupAggRow[];
    seri_harian: DashboardDailySeriesAggRow[];
    kematian: DashboardMortalityAggRow;
    panen_vs_stok_masuk: DashboardHarvestVsRestockAggRow;
    mengandung_data_contoh: boolean;
  }> {
    const txValues: unknown[] = [
      params.productId,
      params.tanggalMulai,
      params.tanggalAkhir,
    ];
    const txSourceClause = params.sumberData
      ? `AND sumber_data = $${txValues.push(params.sumberData)}`
      : '';
    const txSyntheticExpr = params.sumberData
      ? params.sumberData === 'sintetis'
        ? 'CASE WHEN GROUPING(metode_pengambilan) = 0 THEN (COUNT(*) > 0) ELSE false END'
        : 'false'
      : "CASE WHEN GROUPING(metode_pengambilan) = 0 THEN BOOL_OR(sumber_data = 'sintetis') ELSE false END";

    const movValues: unknown[] = [
      params.productId,
      params.tanggalMulai,
      params.tanggalAkhir,
    ];
    const movSourceClause = params.sumberData
      ? `AND sumber_data = $${movValues.push(params.sumberData)}`
      : '';
    const movSyntheticExpr = params.sumberData
      ? params.sumberData === 'sintetis'
        ? '(COUNT(*) > 0)'
        : 'false'
      : "BOOL_OR(sumber_data = 'sintetis')";
    const stockSyntheticExpr = params.checkLiveStockSynthetic
      ? "EXISTS (SELECT 1 FROM inventory_movements WHERE product_id = $1 AND sumber_data = 'sintetis')"
      : 'false';

    const harvestValues: unknown[] = [params.tanggalMulai, params.tanggalAkhir];
    const harvestSourceClause = params.sumberData
      ? `AND sumber_data = $${harvestValues.push(params.sumberData)}`
      : '';
    const harvestSyntheticExpr = params.sumberData
      ? params.sumberData === 'sintetis'
        ? '(COUNT(*) > 0)'
        : 'false'
      : "BOOL_OR(sumber_data = 'sintetis')";

    const [txGroupingResult, movementAggResult, harvestAggResult] =
      await Promise.all([
        this.db.query<DbTxGroupingRow>(
          `SELECT GROUPING(metode_pengambilan)::integer AS is_daily_bucket,
                  metode_pengambilan,
                  to_char(tanggal_transaksi, 'YYYY-MM-DD') AS tx_date,
                  COUNT(*)::integer AS tx_count,
                  COALESCE(ROUND(SUM(berat_kg) * 100), 0)::text AS weight_hundredths,
                  COALESCE(SUM(total_rp), 0)::text AS total_rp,
                  COALESCE(SUM(jumlah_ekor), 0)::text AS fish_count,
                  ${txSyntheticExpr} AS has_synthetic
           FROM transactions
           WHERE product_id = $1
             AND status = 'selesai'
             AND tanggal_transaksi >= $2::date
             AND tanggal_transaksi <= $3::date
             ${txSourceClause}
           GROUP BY GROUPING SETS ((metode_pengambilan), (tanggal_transaksi))
           ORDER BY tx_date ASC NULLS LAST`,
          txValues,
        ),
        this.db.query<DbMovementAggRow>(
          `SELECT
             COUNT(*) FILTER (WHERE jenis = 'kematian')::integer AS mortality_event_count,
             COALESCE(ROUND(SUM(ABS(perubahan_kg)) FILTER (WHERE jenis = 'kematian') * 100), 0)::text AS mortality_weight_hundredths,
             COALESCE(SUM(ABS(perubahan_ekor)) FILTER (WHERE jenis = 'kematian'), 0)::text AS mortality_fish_count,
             COALESCE(ROUND(SUM(perubahan_kg) FILTER (WHERE jenis = 'masuk') * 100), 0)::text AS restocked_weight_hundredths,
             COALESCE(SUM(perubahan_ekor) FILTER (WHERE jenis = 'masuk'), 0)::text AS restocked_fish_count,
             ${movSyntheticExpr} AS has_synthetic,
             ${stockSyntheticExpr} AS stock_has_synthetic
           FROM inventory_movements
           WHERE product_id = $1
             AND jenis IN ('kematian', 'masuk')
             AND waktu >= ($2::date AT TIME ZONE 'Asia/Jakarta')
             AND waktu < (($3::date + 1) AT TIME ZONE 'Asia/Jakarta')
             ${movSourceClause}`,
          movValues,
        ),
        this.db.query<DbHarvestAggRow>(
          `SELECT COALESCE(ROUND(SUM(berat_kg) * 100), 0)::text AS harvested_weight_hundredths,
                  COALESCE(SUM(jumlah_ekor), 0)::text AS harvested_fish_count,
                  ${harvestSyntheticExpr} AS has_synthetic
           FROM harvests
           WHERE tanggal_panen >= $1::date
             AND tanggal_panen <= $2::date
             ${harvestSourceClause}`,
          harvestValues,
        ),
      ]);

    const rincianMetode: DashboardPickupAggRow[] = [];
    const seriHarian: DashboardDailySeriesAggRow[] = [];
    let jumlahSelesai = 0;
    let totalRpBigInt = 0n;
    let totalSoldWeightBigInt = 0n;
    let totalEkor = 0;
    let txHasSynthetic = false;

    for (const row of txGroupingResult.rows) {
      if (row.is_daily_bucket === 0 && row.metode_pengambilan) {
        if (row.has_synthetic) {
          txHasSynthetic = true;
        }
        rincianMetode.push({
          metode_pengambilan: row.metode_pengambilan,
          jumlah: row.tx_count,
          weight_hundredths: row.weight_hundredths,
          total_rp: row.total_rp,
        });
        jumlahSelesai += row.tx_count;
        totalRpBigInt += BigInt(row.total_rp);
        totalSoldWeightBigInt += BigInt(row.weight_hundredths);
        totalEkor += parseSafeInt(row.fish_count);
      } else if (row.is_daily_bucket === 1 && row.tx_date) {
        seriHarian.push({
          tanggal: row.tx_date,
          total_rp: row.total_rp,
          jumlah_transaksi: row.tx_count,
        });
      }
    }

    if (!Number.isSafeInteger(totalEkor)) {
      throw new Error(
        'Nilai agregat dasbor melebihi batas bilangan bulat aman.',
      );
    }

    const movementRow = movementAggResult.rows[0];
    const harvestRow = harvestAggResult.rows[0];

    return {
      penjualan: {
        jumlah_selesai: jumlahSelesai,
        total_rp: totalRpBigInt.toString(),
        total_weight_hundredths: totalSoldWeightBigInt.toString(),
        total_ekor: totalEkor,
      },
      rincian_metode_pengambilan: rincianMetode,
      seri_harian: seriHarian,
      kematian: {
        jumlah_kejadian: movementRow?.mortality_event_count ?? 0,
        mortality_weight_hundredths:
          movementRow?.mortality_weight_hundredths ?? '0',
        jumlah_ekor: parseSafeInt(movementRow?.mortality_fish_count ?? '0'),
      },
      panen_vs_stok_masuk: {
        harvested_weight_hundredths:
          harvestRow?.harvested_weight_hundredths ?? '0',
        panen_ekor: parseSafeInt(harvestRow?.harvested_fish_count ?? '0'),
        restocked_weight_hundredths:
          movementRow?.restocked_weight_hundredths ?? '0',
        masuk_ekor: parseSafeInt(movementRow?.restocked_fish_count ?? '0'),
      },
      mengandung_data_contoh:
        txHasSynthetic ||
        Boolean(movementRow?.has_synthetic) ||
        Boolean(movementRow?.stock_has_synthetic) ||
        Boolean(harvestRow?.has_synthetic),
    };
  }
}
