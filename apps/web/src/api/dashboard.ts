import { apiClient } from './client';
import { describeApiError } from './error';
import type { SumberData } from './product';
import type { PickupMethod } from './transaction';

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

export interface DashboardSummaryParams {
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  sumber_data?: SumberData;
}

export const describeDashboardError = describeApiError;

export async function fetchDashboardSummary(
  params: DashboardSummaryParams = {},
  signal?: AbortSignal,
): Promise<DashboardSummary> {
  const response = await apiClient.get<{ data: DashboardSummary }>(
    '/admin/dashboard/summary',
    {
      params: {
        ...(params.tanggal_mulai
          ? { tanggal_mulai: params.tanggal_mulai }
          : {}),
        ...(params.tanggal_akhir
          ? { tanggal_akhir: params.tanggal_akhir }
          : {}),
        ...(params.sumber_data ? { sumber_data: params.sumber_data } : {}),
      },
      ...(signal ? { signal } : {}),
    },
  );
  return response.data.data;
}
