import type { Pool } from 'pg';
import { transaction } from '../db/pool.js';
import { HttpError } from '../middleware/error-handler.js';
import { HarvestRepository } from '../repositories/harvest.repository.js';
import {
  InventoryRepository,
  type InventoryMovement,
  type MovementPagination,
} from '../repositories/inventory.repository.js';
import {
  ProductRepository,
  type AdminProduct,
} from '../repositories/product.repository.js';
import { getTodayJakartaYmd } from '../validation/common.js';
import type {
  ListMovementsQuery,
  RecordMovementInput,
} from '../validation/inventory.js';

const MAX_WEIGHT_HUNDREDTHS = 9_999_999_999;
const MAX_FISH_COUNT = 2_147_483_647;

export interface RecordMovementResult {
  produk: AdminProduct;
  mutasi: InventoryMovement;
  message: string;
}

export interface ListMovementsResult {
  mutasi_stok: InventoryMovement[];
  paginasi: MovementPagination;
  mengandung_data_contoh: boolean;
}

export interface InventoryService {
  recordMovement(
    adminUserId: string,
    input: RecordMovementInput,
  ): Promise<RecordMovementResult>;
  listMovements(query: ListMovementsQuery): Promise<ListMovementsResult>;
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

function resolveMovementDelta(input: RecordMovementInput): {
  deltaWeightHundredths: number;
  deltaFishCount: number;
  idReferensi: string | null;
  successMessage: string;
} {
  switch (input.jenis) {
    case 'masuk':
      return {
        deltaWeightHundredths: toWeightHundredths(input.berat_kg),
        deltaFishCount: input.jumlah_ekor,
        idReferensi: input.id_referensi?.trim() || null,
        successMessage: 'Stok siap jual berhasil ditambahkan.',
      };
    case 'kematian':
      return {
        deltaWeightHundredths: -toWeightHundredths(input.berat_kg),
        deltaFishCount: -input.jumlah_ekor,
        idReferensi: null,
        successMessage: 'Catatan kematian ikan berhasil disimpan.',
      };
    case 'koreksi':
      return {
        deltaWeightHundredths: toWeightHundredths(input.perubahan_kg),
        deltaFishCount: input.perubahan_ekor,
        idReferensi: null,
        successMessage: 'Koreksi stok berhasil disimpan.',
      };
  }
}

export function createInventoryService(pool: Pool): InventoryService {
  return {
    async recordMovement(adminUserId, input) {
      const {
        deltaWeightHundredths,
        deltaFishCount,
        idReferensi,
        successMessage,
      } = resolveMovementDelta(input);

      if (deltaWeightHundredths === 0 && deltaFishCount === 0) {
        throw new HttpError(
          400,
          'VALIDATION_ERROR',
          'Perubahan berat atau jumlah ikan tidak boleh keduanya 0.',
        );
      }

      if (input.jenis === 'masuk' && idReferensi !== null) {
        if (!/^PN[0-9]+$/.test(idReferensi)) {
          throw new HttpError(
            400,
            'VALIDATION_ERROR',
            'ID referensi stok masuk harus berformat kode panen (contoh: PN001).',
            [
              {
                path: 'body.id_referensi',
                message:
                  'ID referensi harus berformat kode panen (contoh: PN001).',
              },
            ],
          );
        }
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

        const inventoryRepo = new InventoryRepository(client);

        if (input.jenis === 'masuk' && idReferensi !== null) {
          const harvestRepo = new HarvestRepository(client);
          const harvest = await harvestRepo.findByCodeForUpdate(idReferensi);
          if (!harvest) {
            throw new HttpError(
              404,
              'HARVEST_NOT_FOUND',
              `Catatan panen "${idReferensi}" tidak ditemukan.`,
              [
                {
                  path: 'body.id_referensi',
                  message: `Catatan panen "${idReferensi}" tidak ditemukan.`,
                },
              ],
            );
          }

          const todayJakarta = getTodayJakartaYmd();
          if (todayJakarta < harvest.tanggal_panen) {
            throw new HttpError(
              400,
              'VALIDATION_ERROR',
              `Tanggal stok masuk (${todayJakarta}) tidak boleh sebelum tanggal panen (${harvest.tanggal_panen}).`,
              [
                {
                  path: 'body.id_referensi',
                  message:
                    'Tanggal stok masuk tidak boleh sebelum tanggal panen.',
                },
              ],
            );
          }

          const used = await inventoryRepo.sumRestockedByReference(
            product.id,
            idReferensi,
          );
          const harvestWeightHundredths = toWeightHundredths(harvest.berat_kg);
          const nextRestockWeightHundredths =
            used.weightHundredths + deltaWeightHundredths;
          const nextRestockFishCount = used.fishCount + deltaFishCount;

          if (
            nextRestockWeightHundredths > harvestWeightHundredths ||
            nextRestockFishCount > harvest.jumlah_ekor
          ) {
            const remainingKg = Math.max(
              0,
              (harvestWeightHundredths - used.weightHundredths) / 100,
            );
            const remainingFish = Math.max(
              0,
              harvest.jumlah_ekor - used.fishCount,
            );
            const details = [];
            if (nextRestockWeightHundredths > harvestWeightHundredths) {
              details.push({
                path: 'body.berat_kg',
                message: `Total stok masuk untuk ${idReferensi} melebihi hasil panen (sisa ${formatIndonesianKg(remainingKg)} kg dari ${formatIndonesianKg(harvest.berat_kg)} kg).`,
              });
            }
            if (nextRestockFishCount > harvest.jumlah_ekor) {
              details.push({
                path: 'body.jumlah_ekor',
                message: `Total ekor masuk untuk ${idReferensi} melebihi hasil panen (sisa ${remainingFish} ekor dari ${harvest.jumlah_ekor} ekor).`,
              });
            }
            throw new HttpError(
              409,
              'HARVEST_RESTOCK_EXCEEDED',
              `Total stok masuk untuk ${idReferensi} melebihi hasil panen (sisa ${formatIndonesianKg(remainingKg)} kg • ${remainingFish} ekor).`,
              details,
            );
          }
        }

        const currentWeightHundredths = toWeightHundredths(product.saldo_kg);
        const nextWeightHundredths =
          currentWeightHundredths + deltaWeightHundredths;
        const nextFishCount = product.saldo_ekor + deltaFishCount;

        if (nextWeightHundredths < 0 || nextFishCount < 0) {
          throw new HttpError(
            409,
            'INSUFFICIENT_INVENTORY',
            `Stok tidak mencukupi. Sisa stok saat ini: ${formatIndonesianKg(product.saldo_kg)} kg (${product.saldo_ekor} ekor).`,
            undefined,
            {
              saldo_kg: product.saldo_kg,
              saldo_ekor: product.saldo_ekor,
            },
          );
        }

        if (
          nextWeightHundredths > MAX_WEIGHT_HUNDREDTHS ||
          nextFishCount > MAX_FISH_COUNT
        ) {
          throw new HttpError(
            400,
            'VALIDATION_ERROR',
            'Jumlah stok hasil mutasi melebihi batas maksimum sistem.',
          );
        }

        const saved = await inventoryRepo.insertMovementAndUpdateStock({
          productId: product.id,
          reason: input.jenis,
          deltaWeightKg: deltaWeightHundredths / 100,
          deltaFishCount,
          balanceWeightKg: nextWeightHundredths / 100,
          balanceFishCount: nextFishCount,
          notes: input.keterangan,
          idReferensi,
          createdBy: adminUserId,
        });

        return {
          produk: saved.produk,
          mutasi: saved.mutasi,
          message: successMessage,
        };
      });
    },

    async listMovements(query) {
      const productRepo = new ProductRepository(pool);
      const product = await productRepo.findPrimaryAdmin();
      if (!product) {
        throw new HttpError(
          404,
          'PRODUCT_NOT_FOUND',
          'Konfigurasi produk belum ditemukan. Jalankan seeder produk terlebih dahulu.',
        );
      }

      const inventoryRepo = new InventoryRepository(pool);
      return inventoryRepo.listByProduct(product.id, query);
    },
  };
}
