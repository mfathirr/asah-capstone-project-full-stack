import type { Pool } from 'pg';
import { transaction } from '../db/pool.js';
import { HttpError, type ErrorDetail } from '../middleware/error-handler.js';
import {
  InventoryRepository,
  type InventoryMovement,
} from '../repositories/inventory.repository.js';
import {
  ProductRepository,
  type AdminProduct,
} from '../repositories/product.repository.js';
import {
  TransactionRepository,
  type TransactionPagination,
  type TransactionRecord,
  type TransactionSummary,
} from '../repositories/transaction.repository.js';
import type {
  CreateTransactionInput,
  ListTransactionsQuery,
  VoidTransactionInput,
} from '../validation/transaction.js';

const MAX_WEIGHT_HUNDREDTHS = 9_999_999_999;
const MAX_FISH_COUNT = 2_147_483_647;

export interface SaveTransactionResult {
  transaksi: TransactionRecord;
  produk: AdminProduct;
  mutasi: InventoryMovement;
  message: string;
}

export interface ListTransactionsResult {
  transaksi: TransactionRecord[];
  ringkasan: TransactionSummary;
  paginasi: TransactionPagination;
  mengandung_data_contoh: boolean;
}

export interface TransactionService {
  createTransaction(
    adminUserId: string,
    input: CreateTransactionInput,
  ): Promise<SaveTransactionResult>;
  listTransactions(
    query: ListTransactionsQuery,
  ): Promise<ListTransactionsResult>;
  voidTransaction(
    id: string,
    adminUserId: string,
    input: VoidTransactionInput,
  ): Promise<SaveTransactionResult>;
}

function toWeightHundredths(weightKg: number): number {
  return Math.round(weightKg * 100);
}

function formatIndonesianKg(weightKg: number): string {
  return weightKg.toLocaleString('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function calculateTotalRp(
  weightHundredths: number,
  pricePerKgIdr: number,
): number | null {
  const numerator = BigInt(weightHundredths) * BigInt(pricePerKgIdr);
  const rounded = (numerator + 50n) / 100n;
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  return Number(rounded);
}

function buildSaleMovementNote(input: CreateTransactionInput): string {
  const buyer = input.nama_pembeli.trim();
  const note = input.catatan.trim();
  const parts = [buyer ? `Penjualan • ${buyer}` : 'Penjualan'];
  if (note) {
    parts.push(note);
  }
  return parts.join(' — ').slice(0, 500);
}

export function createTransactionService(pool: Pool): TransactionService {
  return {
    async createTransaction(adminUserId, input) {
      const saleWeightHundredths = toWeightHundredths(input.berat_kg);
      const totalRp = calculateTotalRp(
        saleWeightHundredths,
        input.harga_per_kg_rp,
      );
      if (totalRp === null) {
        throw new HttpError(
          400,
          'VALIDATION_ERROR',
          'Total kas masuk melebihi batas maksimum sistem.',
        );
      }

      return transaction(pool, async (client) => {
        const productRepo = new ProductRepository(client);
        const product = await productRepo.findPrimaryAdminForUpdate();
        if (!product) {
          throw new HttpError(
            404,
            'PRODUCT_NOT_FOUND',
            'Konfigurasi produk belum ditemukan. Jalankan seeder produk terlebih dahulu.',
          );
        }

        const currentWeightHundredths = toWeightHundredths(product.saldo_kg);
        const nextWeightHundredths =
          currentWeightHundredths - saleWeightHundredths;
        const nextFishCount = product.saldo_ekor - input.jumlah_ekor;

        if (nextWeightHundredths < 0 || nextFishCount < 0) {
          const details: ErrorDetail[] = [];
          if (nextWeightHundredths < 0) {
            details.push({
              path: 'body.berat_kg',
              message: `Berat transaksi (${formatIndonesianKg(input.berat_kg)} kg) melebihi stok siap jual (${formatIndonesianKg(product.saldo_kg)} kg). Tambah atau koreksi stok terlebih dahulu.`,
            });
          }
          if (nextFishCount < 0) {
            details.push({
              path: 'body.jumlah_ekor',
              message: `Jumlah ikan (${input.jumlah_ekor} ekor) melebihi stok hidup (${product.saldo_ekor} ekor).`,
            });
          }

          throw new HttpError(
            409,
            'INSUFFICIENT_INVENTORY',
            `Stok tidak mencukupi. Sisa stok saat ini: ${formatIndonesianKg(product.saldo_kg)} kg (${product.saldo_ekor} ekor).`,
            details,
            {
              saldo_kg: product.saldo_kg,
              saldo_ekor: product.saldo_ekor,
            },
          );
        }

        const txRepo = new TransactionRepository(client);
        const savedTx = await txRepo.create({
          productId: product.id,
          adminUserId,
          totalRp,
          input,
        });

        const inventoryRepo = new InventoryRepository(client);
        const savedStock = await inventoryRepo.insertMovementAndUpdateStock({
          productId: product.id,
          transactionId: savedTx.id,
          idReferensi: savedTx.id_transaksi,
          reason: 'terjual',
          deltaWeightKg: -(saleWeightHundredths / 100),
          deltaFishCount: -input.jumlah_ekor,
          balanceWeightKg: nextWeightHundredths / 100,
          balanceFishCount: nextFishCount,
          notes: buildSaleMovementNote(input),
          createdBy: adminUserId,
        });

        return {
          transaksi: savedTx,
          produk: savedStock.produk,
          mutasi: savedStock.mutasi,
          message: 'Transaksi penjualan berhasil disimpan.',
        };
      });
    },

    async listTransactions(query) {
      const txRepo = new TransactionRepository(pool);
      return txRepo.list(query);
    },

    async voidTransaction(id, adminUserId, input) {
      return transaction(pool, async (client) => {
        const txRepo = new TransactionRepository(client);
        const existing = await txRepo.findByIdForUpdate(id);
        if (!existing) {
          throw new HttpError(
            404,
            'TRANSACTION_NOT_FOUND',
            'Transaksi tidak ditemukan.',
          );
        }
        if (existing.status === 'dibatalkan') {
          throw new HttpError(
            409,
            'ALREADY_VOIDED',
            'Transaksi ini sudah dibatalkan sebelumnya.',
          );
        }

        const productRepo = new ProductRepository(client);
        const product = await productRepo.findByIdForUpdate(existing.id_produk);
        if (!product) {
          throw new HttpError(
            404,
            'PRODUCT_NOT_FOUND',
            'Konfigurasi produk belum ditemukan.',
          );
        }

        const restoreWeightHundredths = toWeightHundredths(existing.berat_kg);
        const nextWeightHundredths =
          toWeightHundredths(product.saldo_kg) + restoreWeightHundredths;
        const nextFishCount = product.saldo_ekor + existing.jumlah_ekor;

        if (
          nextWeightHundredths > MAX_WEIGHT_HUNDREDTHS ||
          nextFishCount > MAX_FISH_COUNT
        ) {
          throw new HttpError(
            400,
            'VALIDATION_ERROR',
            'Stok hasil pemulihan transaksi melebihi batas maksimum sistem.',
          );
        }

        const trimmedVoidReason = input.alasan_pembatalan.trim();
        if (!trimmedVoidReason) {
          throw new HttpError(
            400,
            'VALIDATION_ERROR',
            'Alasan pembatalan wajib diisi.',
          );
        }

        const voidedTx = await txRepo.markVoided({
          id: existing.id,
          voidReason: trimmedVoidReason,
          voidedBy: adminUserId,
        });
        if (!voidedTx) {
          throw new HttpError(
            409,
            'ALREADY_VOIDED',
            'Transaksi ini sudah dibatalkan sebelumnya.',
          );
        }

        const inventoryRepo = new InventoryRepository(client);
        const savedStock = await inventoryRepo.insertMovementAndUpdateStock({
          productId: product.id,
          transactionId: existing.id,
          idReferensi: voidedTx.id_transaksi,
          reason: 'batal_transaksi',
          deltaWeightKg: restoreWeightHundredths / 100,
          deltaFishCount: existing.jumlah_ekor,
          balanceWeightKg: nextWeightHundredths / 100,
          balanceFishCount: nextFishCount,
          notes: trimmedVoidReason.slice(0, 500),
          createdBy: adminUserId,
        });

        return {
          transaksi: voidedTx,
          produk: savedStock.produk,
          mutasi: savedStock.mutasi,
          message: 'Transaksi berhasil dibatalkan dan stok dipulihkan.',
        };
      });
    },
  };
}
