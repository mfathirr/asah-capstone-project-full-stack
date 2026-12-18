import { apiClient } from './client';
import { describeApiError, type ApiFailure } from './error';
import type { AdminProduct, SumberData } from './product';

export type InventoryReason =
  'masuk' | 'kematian' | 'koreksi' | 'terjual' | 'batal_transaksi';

export type ManualMovementReason = 'masuk' | 'kematian' | 'koreksi';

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

export type RecordMovementPayload =
  | {
      jenis: 'masuk';
      berat_kg: number;
      jumlah_ekor: number;
      id_referensi?: string | null;
      keterangan: string;
    }
  | {
      jenis: 'kematian';
      berat_kg: number;
      jumlah_ekor: number;
      keterangan: string;
    }
  | {
      jenis: 'koreksi';
      perubahan_kg: number;
      perubahan_ekor: number;
      keterangan: string;
    };

export interface ListMovementsParams {
  jenis?: InventoryReason;
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  sumber_data?: SumberData;
  halaman?: number;
  batas?: number;
}

export interface RecordMovementResult {
  produk: AdminProduct;
  mutasi: InventoryMovement;
  message: string;
}

export interface ListMovementsResult {
  mutasi_stok: InventoryMovement[];
  paginasi: MovementPagination;
  mengandung_data_contoh?: boolean;
}

export type InventoryApiFailure = ApiFailure;

export const describeInventoryError = describeApiError;

export async function fetchInventoryMovements(
  params: ListMovementsParams = {},
  signal?: AbortSignal,
): Promise<ListMovementsResult> {
  const response = await apiClient.get<{ data: ListMovementsResult }>(
    '/admin/inventory/movements',
    {
      params: {
        ...(params.jenis ? { jenis: params.jenis } : {}),
        ...(params.tanggal_mulai
          ? { tanggal_mulai: params.tanggal_mulai }
          : {}),
        ...(params.tanggal_akhir
          ? { tanggal_akhir: params.tanggal_akhir }
          : {}),
        ...(params.sumber_data ? { sumber_data: params.sumber_data } : {}),
        halaman: params.halaman ?? 1,
        batas: params.batas ?? 20,
      },
      ...(signal ? { signal } : {}),
    },
  );
  return response.data.data;
}

export async function recordInventoryMovement(
  payload: RecordMovementPayload,
): Promise<RecordMovementResult> {
  const response = await apiClient.post<{ data: RecordMovementResult }>(
    '/admin/inventory/movements',
    payload,
  );
  return response.data.data;
}
