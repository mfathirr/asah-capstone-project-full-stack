import type { Pool } from 'pg';
import { HttpError } from '../middleware/error-handler.js';
import {
  DashboardRepository,
  type DashboardDailySeriesAggRow,
  type DashboardPickupAggRow,
} from '../repositories/dashboard.repository.js';
import { ProductRepository } from '../repositories/product.repository.js';
import {
  diffCalendarDaysInclusive,
  getTodayJakartaYmd,
  MAX_DASHBOARD_SPAN_DAYS,
  MIN_DASHBOARD_DATE,
} from '../validation/common.js';
import type { DashboardSummaryQuery } from '../validation/dashboard.js';
import {
  PICKUP_METHODS,
  type PickupMethod,
} from '../validation/transaction.js';

export type SeriesGranularity = 'hari' | 'minggu' | 'bulan';

export interface DashboardPickupBreakdownItem {
  metode_pengambilan: PickupMethod;
  jumlah: number;
  persentase: number;
  berat_kg: number;
  total_rp: number;
}

export interface DashboardCashInflowPoint {
  kunci: string;
  label: string;
  label_singkat: string;
  label_ringkas: string;
  tanggal_mulai: string;
  tanggal_akhir: string;
  total_rp: number;
  jumlah_transaksi: number;
}

export interface DashboardSummary {
  periode: {
    tanggal_mulai: string;
    tanggal_akhir: string;
    granularitas_seri: SeriesGranularity;
  };
  ringkasan_stok: {
    saldo_kg: number;
    saldo_ekor: number;
    batas_stok_menipis_kg: number;
    stok_menipis: boolean;
    harga_per_kg_rp: number;
  };
  penjualan: {
    jumlah_selesai: number;
    total_rp: number;
    total_berat_kg: number;
    total_ekor: number;
    rata_harga_per_kg_rp: number;
    rincian_metode_pengambilan: DashboardPickupBreakdownItem[];
    seri_kas_masuk: DashboardCashInflowPoint[];
  };
  kematian: {
    jumlah_kejadian: number;
    berat_kg: number;
    jumlah_ekor: number;
    estimasi_kerugian_rp: number;
  };
  panen_vs_stok_masuk: {
    panen_berat_kg: number;
    panen_ekor: number;
    masuk_berat_kg: number;
    masuk_ekor: number;
  };
  mengandung_data_contoh: boolean;
}

export interface DashboardService {
  getSummary(query: DashboardSummaryQuery): Promise<DashboardSummary>;
}

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function parseYmdToUtc(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(0);
  dt.setUTCFullYear(y!, m! - 1, d!);
  dt.setUTCHours(0, 0, 0, 0);
  return dt;
}

function formatUtcToYmd(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const dt = parseYmdToUtc(ymd);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatUtcToYmd(dt);
}

function daysInUtcMonth(year: number, month: number): number {
  const dt = new Date(0);
  dt.setUTCFullYear(year, month, 0);
  dt.setUTCHours(0, 0, 0, 0);
  return dt.getUTCDate();
}

function formatYmdFromParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatDayShort(ymd: string): string {
  const [, month, day] = ymd.split('-').map(Number);
  return `${day} ${SHORT_MONTHS_ID[(month ?? 1) - 1] ?? ''}`;
}

function formatDayFull(ymd: string): string {
  const [year, month, day] = ymd.split('-').map(Number);
  return `${day} ${SHORT_MONTHS_ID[(month ?? 1) - 1] ?? ''} ${year}`;
}

function formatRangeShort(fromYmd: string, toYmd: string): string {
  if (fromYmd === toYmd) return formatDayShort(fromYmd);
  const [fy, fm, fd] = fromYmd.split('-').map(Number);
  const [ty, tm, td] = toYmd.split('-').map(Number);
  if (fy === ty && fm === tm) {
    return `${fd}–${td} ${SHORT_MONTHS_ID[(tm ?? 1) - 1] ?? ''}`;
  }
  return `${fd} ${SHORT_MONTHS_ID[(fm ?? 1) - 1] ?? ''}–${td} ${SHORT_MONTHS_ID[(tm ?? 1) - 1] ?? ''}`;
}

function parseSafeWhole(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error('Nilai agregat dasbor melebihi batas bilangan bulat aman.');
  }
  return parsed;
}

function computeBigIntWholeFromString(value: string): bigint {
  return BigInt(value);
}

/**
 * Allocate integer percentages summing to 100 via largest-remainder rounding.
 */
function buildPickupBreakdown(
  rows: DashboardPickupAggRow[],
  completedCount: number,
): DashboardPickupBreakdownItem[] {
  const byMethod = new Map(rows.map((row) => [row.metode_pengambilan, row]));
  const items = PICKUP_METHODS.map((method) => {
    const row = byMethod.get(method);
    const jumlah = row?.jumlah ?? 0;
    const weightHundredths = parseSafeWhole(row?.weight_hundredths ?? '0');
    const totalRp = parseSafeWhole(row?.total_rp ?? '0');
    return {
      metode_pengambilan: method,
      jumlah,
      persentase: 0,
      berat_kg: weightHundredths / 100,
      total_rp: totalRp,
    };
  });

  if (completedCount <= 0) {
    return items;
  }

  const exact = items.map((item, idx) => {
    const raw = (item.jumlah * 100) / completedCount;
    const floor = Math.floor(raw);
    return { idx, floor, remainder: raw - floor };
  });
  let remaining = 100 - exact.reduce((sum, entry) => sum + entry.floor, 0);
  const ranked = [...exact].sort((a, b) => b.remainder - a.remainder);
  for (const entry of ranked) {
    if (remaining <= 0) break;
    entry.floor += 1;
    remaining -= 1;
  }
  for (const entry of exact) {
    items[entry.idx]!.persentase = entry.floor;
  }
  return items;
}

function buildCashInflowSeries(
  dailyRows: DashboardDailySeriesAggRow[],
  tanggalMulai: string,
  tanggalAkhir: string,
): {
  granularitas_seri: SeriesGranularity;
  seri_kas_masuk: DashboardCashInflowPoint[];
} {
  const spanDays = diffCalendarDaysInclusive(tanggalMulai, tanggalAkhir);
  if (spanDays <= 14) {
    const dailyMap = new Map<
      string,
      { total_rp: number; jumlah_transaksi: number }
    >();
    for (const row of dailyRows) {
      dailyMap.set(row.tanggal, {
        total_rp: parseSafeWhole(row.total_rp),
        jumlah_transaksi: row.jumlah_transaksi,
      });
    }

    const points: DashboardCashInflowPoint[] = [];
    for (let i = 0; i < spanDays; i++) {
      const ymd = addDaysYmd(tanggalMulai, i);
      const entry = dailyMap.get(ymd);
      const dayNumber = String(Number(ymd.slice(8, 10)));
      points.push({
        kunci: ymd,
        label: formatDayFull(ymd),
        label_singkat: formatDayShort(ymd),
        label_ringkas: dayNumber,
        tanggal_mulai: ymd,
        tanggal_akhir: ymd,
        total_rp: entry?.total_rp ?? 0,
        jumlah_transaksi: entry?.jumlah_transaksi ?? 0,
      });
    }
    return { granularitas_seri: 'hari', seri_kas_masuk: points };
  }

  if (spanDays <= 90) {
    const weekBuckets = new Map<
      number,
      { total_rp: number; jumlah_transaksi: number }
    >();
    for (const row of dailyRows) {
      if (row.tanggal < tanggalMulai || row.tanggal > tanggalAkhir) continue;
      const offsetDays =
        diffCalendarDaysInclusive(tanggalMulai, row.tanggal) - 1;
      const weekIndex = Math.floor(offsetDays / 7);
      const existing = weekBuckets.get(weekIndex);
      const rowInflow = parseSafeWhole(row.total_rp);
      if (existing) {
        existing.total_rp += rowInflow;
        existing.jumlah_transaksi += row.jumlah_transaksi;
      } else {
        weekBuckets.set(weekIndex, {
          total_rp: rowInflow,
          jumlah_transaksi: row.jumlah_transaksi,
        });
      }
    }

    const bucketCount = Math.ceil(spanDays / 7);
    const points: DashboardCashInflowPoint[] = [];
    for (let weekIndex = 0; weekIndex < bucketCount; weekIndex++) {
      const bucketStart = addDaysYmd(tanggalMulai, weekIndex * 7);
      const rawEnd = addDaysYmd(bucketStart, 6);
      const bucketEnd = rawEnd <= tanggalAkhir ? rawEnd : tanggalAkhir;
      const bucket = weekBuckets.get(weekIndex);
      points.push({
        kunci: `${bucketStart}_${bucketEnd}`,
        label: `${formatRangeShort(bucketStart, bucketEnd)} ${bucketEnd.slice(0, 4)}`,
        label_singkat: formatRangeShort(bucketStart, bucketEnd),
        label_ringkas: `M${weekIndex + 1}`,
        tanggal_mulai: bucketStart,
        tanggal_akhir: bucketEnd,
        total_rp: bucket?.total_rp ?? 0,
        jumlah_transaksi: bucket?.jumlah_transaksi ?? 0,
      });
    }
    return { granularitas_seri: 'minggu', seri_kas_masuk: points };
  }

  const monthBuckets = new Map<
    string,
    { total_rp: number; jumlah_transaksi: number }
  >();
  for (const row of dailyRows) {
    if (row.tanggal < tanggalMulai || row.tanggal > tanggalAkhir) continue;
    const monthKey = row.tanggal.slice(0, 7);
    const existing = monthBuckets.get(monthKey);
    const rowInflow = parseSafeWhole(row.total_rp);
    if (existing) {
      existing.total_rp += rowInflow;
      existing.jumlah_transaksi += row.jumlah_transaksi;
    } else {
      monthBuckets.set(monthKey, {
        total_rp: rowInflow,
        jumlah_transaksi: row.jumlah_transaksi,
      });
    }
  }

  const startYear = Number(tanggalMulai.slice(0, 4));
  const startMonth = Number(tanggalMulai.slice(5, 7));
  const endYear = Number(tanggalAkhir.slice(0, 4));
  const endMonth = Number(tanggalAkhir.slice(5, 7));
  const points: DashboardCashInflowPoint[] = [];

  let year = startYear;
  let month = startMonth;
  while (year < endYear || (year === endYear && month <= endMonth)) {
    const monthKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
    const bucketStart =
      year === startYear && month === startMonth
        ? tanggalMulai
        : formatYmdFromParts(year, month, 1);
    const bucketEnd =
      year === endYear && month === endMonth
        ? tanggalAkhir
        : formatYmdFromParts(year, month, daysInUtcMonth(year, month));
    const bucket = monthBuckets.get(monthKey);
    const monthLabel = SHORT_MONTHS_ID[month - 1] ?? String(month);
    points.push({
      kunci: monthKey,
      label: `${monthLabel} ${year}`,
      label_singkat: `${monthLabel} ${year}`,
      label_ringkas: monthLabel,
      tanggal_mulai: bucketStart,
      tanggal_akhir: bucketEnd,
      total_rp: bucket?.total_rp ?? 0,
      jumlah_transaksi: bucket?.jumlah_transaksi ?? 0,
    });
    if (month === 12) {
      year += 1;
      month = 1;
    } else {
      month += 1;
    }
  }
  return { granularitas_seri: 'bulan', seri_kas_masuk: points };
}

function resolvePeriodBounds(query: DashboardSummaryQuery): {
  tanggal_mulai: string;
  tanggal_akhir: string;
} {
  const today = getTodayJakartaYmd();
  if (!query.tanggal_mulai && !query.tanggal_akhir) {
    return {
      tanggal_mulai: addDaysYmd(today, -6),
      tanggal_akhir: today,
    };
  }
  const tanggalMulai = query.tanggal_mulai ?? query.tanggal_akhir!;
  const tanggalAkhir = query.tanggal_akhir ?? today;
  if (tanggalMulai < MIN_DASHBOARD_DATE || tanggalAkhir < MIN_DASHBOARD_DATE) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      `Tanggal filter tidak boleh sebelum ${MIN_DASHBOARD_DATE}.`,
    );
  }
  if (tanggalMulai > today || tanggalAkhir > today) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Tanggal filter tidak boleh melebihi hari ini.',
    );
  }
  if (tanggalMulai > tanggalAkhir) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Tanggal mulai tidak boleh melebihi tanggal akhir.',
    );
  }
  if (
    diffCalendarDaysInclusive(tanggalMulai, tanggalAkhir) >
    MAX_DASHBOARD_SPAN_DAYS
  ) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      `Rentang tanggal dasbor maksimal ${MAX_DASHBOARD_SPAN_DAYS} hari (5 tahun).`,
    );
  }
  return { tanggal_mulai: tanggalMulai, tanggal_akhir: tanggalAkhir };
}

export function createDashboardService(pool: Pool): DashboardService {
  return {
    async getSummary(query) {
      const { tanggal_mulai, tanggal_akhir } = resolvePeriodBounds(query);
      const productRepo = new ProductRepository(pool);
      const product = await productRepo.findPrimaryAdmin();
      if (!product) {
        throw new HttpError(
          404,
          'PRODUCT_NOT_FOUND',
          'Produk belum tersedia. Jalankan seeder produk terlebih dahulu.',
        );
      }

      const dashboardRepo = new DashboardRepository(pool);
      const agg = await dashboardRepo.getSummaryAggregates({
        productId: product.id,
        tanggalMulai: tanggal_mulai,
        tanggalAkhir: tanggal_akhir,
        ...(query.sumber_data ? { sumberData: query.sumber_data } : {}),
        checkLiveStockSynthetic:
          !query.sumber_data &&
          (product.saldo_kg > 0 || product.saldo_ekor > 0),
      });

      const totalRp = parseSafeWhole(agg.penjualan.total_rp);
      const totalSoldWeightHundredths = computeBigIntWholeFromString(
        agg.penjualan.total_weight_hundredths,
      );
      const rataHargaPerKgRp =
        totalSoldWeightHundredths > 0n
          ? Number(
              (BigInt(totalRp) * 100n + totalSoldWeightHundredths / 2n) /
                totalSoldWeightHundredths,
            )
          : 0;

      const mortalityWeightHundredths = computeBigIntWholeFromString(
        agg.kematian.mortality_weight_hundredths,
      );
      const estimatedMortalityLossBigInt =
        (mortalityWeightHundredths * BigInt(product.harga_per_kg_rp) + 50n) /
        100n;
      if (estimatedMortalityLossBigInt > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error(
          'Estimasi kerugian kematian melebihi batas bilangan bulat aman.',
        );
      }

      const { granularitas_seri, seri_kas_masuk } = buildCashInflowSeries(
        agg.seri_harian,
        tanggal_mulai,
        tanggal_akhir,
      );

      return {
        periode: {
          tanggal_mulai,
          tanggal_akhir,
          granularitas_seri,
        },
        ringkasan_stok: {
          saldo_kg: product.saldo_kg,
          saldo_ekor: product.saldo_ekor,
          batas_stok_menipis_kg: product.batas_stok_menipis_kg,
          stok_menipis: product.saldo_kg <= product.batas_stok_menipis_kg,
          harga_per_kg_rp: product.harga_per_kg_rp,
        },
        penjualan: {
          jumlah_selesai: agg.penjualan.jumlah_selesai,
          total_rp: totalRp,
          total_berat_kg: Number(totalSoldWeightHundredths) / 100,
          total_ekor: agg.penjualan.total_ekor,
          rata_harga_per_kg_rp: rataHargaPerKgRp,
          rincian_metode_pengambilan: buildPickupBreakdown(
            agg.rincian_metode_pengambilan,
            agg.penjualan.jumlah_selesai,
          ),
          seri_kas_masuk,
        },
        kematian: {
          jumlah_kejadian: agg.kematian.jumlah_kejadian,
          berat_kg: Number(mortalityWeightHundredths) / 100,
          jumlah_ekor: agg.kematian.jumlah_ekor,
          estimasi_kerugian_rp: Number(estimatedMortalityLossBigInt),
        },
        panen_vs_stok_masuk: {
          panen_berat_kg:
            parseSafeWhole(
              agg.panen_vs_stok_masuk.harvested_weight_hundredths,
            ) / 100,
          panen_ekor: agg.panen_vs_stok_masuk.panen_ekor,
          masuk_berat_kg:
            parseSafeWhole(
              agg.panen_vs_stok_masuk.restocked_weight_hundredths,
            ) / 100,
          masuk_ekor: agg.panen_vs_stok_masuk.masuk_ekor,
        },
        mengandung_data_contoh:
          agg.mengandung_data_contoh ||
          ((!query.sumber_data || query.sumber_data === 'sintetis') &&
            product.sumber_data === 'sintetis'),
      };
    },
  };
}
