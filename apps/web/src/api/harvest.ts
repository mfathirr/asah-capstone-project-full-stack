import { apiClient } from './client';
import { describeApiError, type ApiFailure } from './error';
import type { SumberData } from './product';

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

export interface HarvestPayload {
  tanggal_panen: string;
  jumlah_ekor: number;
  berat_kg: number;
  kolam: string;
  catatan: string;
}

export interface ListHarvestsParams {
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  kolam?: string;
  sumber_data?: SumberData;
  halaman?: number;
  batas?: number;
}

export interface ListHarvestsResult {
  panen: HarvestRecord[];
  ringkasan: HarvestSummary;
  paginasi: HarvestPagination;
  mengandung_data_contoh?: boolean;
}

export interface SaveHarvestResult {
  panen: HarvestRecord;
  message: string;
}

export interface DeleteHarvestResult {
  id_terhapus: string;
  message: string;
}

export type HarvestApiFailure = ApiFailure;

export const describeHarvestError = describeApiError;

export async function fetchHarvests(
  params: ListHarvestsParams = {},
  signal?: AbortSignal,
): Promise<ListHarvestsResult> {
  const response = await apiClient.get<{ data: ListHarvestsResult }>(
    '/admin/harvests',
    {
      params: {
        ...(params.tanggal_mulai
          ? { tanggal_mulai: params.tanggal_mulai }
          : {}),
        ...(params.tanggal_akhir
          ? { tanggal_akhir: params.tanggal_akhir }
          : {}),
        ...(params.kolam?.trim() ? { kolam: params.kolam.trim() } : {}),
        ...(params.sumber_data ? { sumber_data: params.sumber_data } : {}),
        halaman: params.halaman ?? 1,
        batas: params.batas ?? 20,
      },
      ...(signal ? { signal } : {}),
    },
  );
  return response.data.data;
}

export async function createHarvest(
  payload: HarvestPayload,
): Promise<SaveHarvestResult> {
  const response = await apiClient.post<{ data: SaveHarvestResult }>(
    '/admin/harvests',
    payload,
  );
  return response.data.data;
}

export async function updateHarvest(
  id: string,
  payload: HarvestPayload,
): Promise<SaveHarvestResult> {
  const response = await apiClient.put<{ data: SaveHarvestResult }>(
    `/admin/harvests/${id}`,
    payload,
  );
  return response.data.data;
}

export async function deleteHarvest(id: string): Promise<DeleteHarvestResult> {
  const response = await apiClient.delete<{ data: DeleteHarvestResult }>(
    `/admin/harvests/${id}`,
  );
  return response.data.data;
}
