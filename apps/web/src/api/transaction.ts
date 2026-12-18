import axios from 'axios';
import { apiClient } from './client';
import { describeApiError, type ApiFailure } from './error';
import type { InventoryMovement } from './inventory';
import type { AdminProduct, SumberData } from './product';

export type PickupMethod = 'lokasi' | 'cod' | 'antar';
export type TransactionStatus = 'selesai' | 'dibatalkan';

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

export interface CreateTransactionPayload {
  tanggal_transaksi: string;
  jumlah_ekor: number;
  berat_kg: number;
  harga_per_kg_rp: number;
  metode_pengambilan: PickupMethod;
  nama_pembeli: string;
  catatan: string;
}

export interface VoidTransactionPayload {
  alasan_pembatalan: string;
}

export interface SaveTransactionResult {
  transaksi: TransactionRecord;
  produk: AdminProduct;
  mutasi: InventoryMovement;
  message: string;
}

export interface ListTransactionsParams {
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  metode_pengambilan?: PickupMethod;
  status?: TransactionStatus;
  sumber_data?: SumberData;
  halaman?: number;
  batas?: number;
}

export interface ListTransactionsResult {
  transaksi: TransactionRecord[];
  ringkasan: TransactionSummary;
  paginasi: TransactionPagination;
  mengandung_data_contoh?: boolean;
}

export interface TransactionApiFailure extends ApiFailure {
  saldo_kg?: number;
  saldo_ekor?: number;
}

export function describeTransactionError(
  error: unknown,
): TransactionApiFailure {
  const base = describeApiError(error);
  if (!axios.isAxiosError(error)) {
    return base;
  }
  const meta = error.response?.data?.error?.meta as
    { saldo_kg?: unknown; saldo_ekor?: unknown } | undefined;
  return {
    ...base,
    ...(typeof meta?.saldo_kg === 'number' && Number.isFinite(meta.saldo_kg)
      ? { saldo_kg: meta.saldo_kg }
      : {}),
    ...(typeof meta?.saldo_ekor === 'number' && Number.isFinite(meta.saldo_ekor)
      ? { saldo_ekor: meta.saldo_ekor }
      : {}),
  };
}

export async function fetchTransactions(
  params: ListTransactionsParams = {},
  signal?: AbortSignal,
): Promise<ListTransactionsResult> {
  const response = await apiClient.get<{ data: ListTransactionsResult }>(
    '/admin/transactions',
    {
      params: {
        ...(params.tanggal_mulai
          ? { tanggal_mulai: params.tanggal_mulai }
          : {}),
        ...(params.tanggal_akhir
          ? { tanggal_akhir: params.tanggal_akhir }
          : {}),
        ...(params.metode_pengambilan
          ? { metode_pengambilan: params.metode_pengambilan }
          : {}),
        ...(params.status ? { status: params.status } : {}),
        ...(params.sumber_data ? { sumber_data: params.sumber_data } : {}),
        halaman: params.halaman ?? 1,
        batas: params.batas ?? 20,
      },
      ...(signal ? { signal } : {}),
    },
  );
  return response.data.data;
}

export async function createTransaction(
  payload: CreateTransactionPayload,
): Promise<SaveTransactionResult> {
  const response = await apiClient.post<{ data: SaveTransactionResult }>(
    '/admin/transactions',
    payload,
  );
  return response.data.data;
}

export async function voidTransaction(
  id: string,
  payload: VoidTransactionPayload,
): Promise<SaveTransactionResult> {
  const response = await apiClient.post<{ data: SaveTransactionResult }>(
    `/admin/transactions/${id}/void`,
    payload,
  );
  return response.data.data;
}
