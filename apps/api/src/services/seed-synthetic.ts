import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool, PoolClient } from 'pg';
import { transaction } from '../db/pool.js';
import {
  getTodayJakartaYmd,
  MAX_FISH_COUNT,
  MAX_PRICE_PER_KG_IDR,
  MAX_WEIGHT_KG,
  type SumberData,
} from '../validation/common.js';
import type { InventoryReason } from '../validation/inventory.js';
import type {
  PickupMethod,
  TransactionStatus,
} from '../validation/transaction.js';
import { parseCsvRecords } from './csv.js';
import {
  loadProductSeedFromCsv,
  type ProductSeedRecord,
} from './seed-product.js';

const ADVISORY_LOCK_KEY = 78342026;
const MAX_CSV_BYTES = 10 * 1024 * 1024;
const INSERT_BATCH_SIZE = 1000;
const MAX_WEIGHT_HUNDREDTHS = Math.round(MAX_WEIGHT_KG * 100);
const CALENDAR_DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const ISO_TIMESTAMP_PATTERN =
  /^([0-9]{4}-[0-9]{2}-[0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\.[0-9]{1,6})?(Z|([+-])([0-9]{2}):([0-9]{2}))$/;
const SIGNED_DECIMAL_PATTERN = /^[+-]?[0-9]+(?:\.[0-9]{1,2})?$/;
const SIGNED_INTEGER_PATTERN = /^[+-]?[0-9]+$/;
const LOCAL_DB_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

const VALID_PICKUP_METHODS = new Set<PickupMethod>(['lokasi', 'cod', 'antar']);
const VALID_TX_STATUSES = new Set<TransactionStatus>(['selesai', 'dibatalkan']);
const VALID_MOVEMENT_REASONS = new Set<InventoryReason>([
  'masuk',
  'terjual',
  'kematian',
  'koreksi',
  'batal_transaksi',
]);

export class SeedSyntheticError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SeedSyntheticError';
  }
}

export interface HarvestSeedRecord {
  id_panen: string;
  tanggal_panen: string;
  kolam: string;
  jumlah_ekor: number;
  berat_kg: string;
  weightHundredths: number;
  catatan: string;
  sumber_data: SumberData;
}

export interface TransactionSeedRecord {
  id_transaksi: string;
  tanggal_transaksi: string;
  waktu_dicatat: string;
  waktuDicatatMs: number;
  nama_pembeli: string;
  berat_kg: string;
  weightHundredths: number;
  jumlah_ekor: number;
  harga_per_kg_rp: number;
  total_rp: number;
  metode_pengambilan: PickupMethod;
  status: TransactionStatus;
  alasan_pembatalan: string | null;
  waktu_dibatalkan: string | null;
  waktuDibatalkanMs: number | null;
  catatan: string;
  sumber_data: SumberData;
}

export interface InventoryMovementSeedRecord {
  id_mutasi: string;
  waktu: string;
  waktuMs: number;
  jenis: InventoryReason;
  perubahan_kg: string;
  deltaWeightHundredths: number;
  perubahan_ekor: number;
  saldo_kg: string;
  saldoWeightHundredths: number;
  saldo_ekor: number;
  id_referensi: string | null;
  keterangan: string;
  admin: string;
  sumber_data: SumberData;
}

export interface SyntheticDataset {
  product: ProductSeedRecord;
  harvests: HarvestSeedRecord[];
  transactions: TransactionSeedRecord[];
  inventoryMovements: InventoryMovementSeedRecord[];
  finalStock: {
    saldo_kg: string;
    saldo_ekor: number;
  };
}

export interface SeedSyntheticOptions {
  dataDir?: string;
  adminEmail?: string;
  reset?: boolean;
  forceProductionReset?: boolean;
  nodeEnv?: string;
  databaseUrl?: string;
}

export interface SeedSyntheticResult {
  seeded: boolean;
  reason?: 'existing_operational_data' | 'existing_live_product';
  resetApplied: boolean;
  counts: {
    products: number;
    harvests: number;
    transactions: number;
    inventoryMovements: number;
  };
  finalStock: {
    saldo_kg: string;
    saldo_ekor: number;
  };
}

function resolveDefaultSyntheticDir(): string {
  return fileURLToPath(new URL('../../../../data/sintetis/', import.meta.url));
}

function formatHundredthsToKg(hundredths: number): string {
  return (hundredths / 100).toFixed(2);
}

function parseRequiredText(
  raw: string | undefined,
  context: string,
  maxLength?: number,
): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    throw new SeedSyntheticError(`Kolom wajib CSV kosong (${context}).`);
  }
  if (maxLength !== undefined && trimmed.length > maxLength) {
    throw new SeedSyntheticError(
      `Kolom CSV melebihi batas ${maxLength} karakter (${context}).`,
    );
  }
  return trimmed;
}

function parseOptionalText(
  raw: string | undefined,
  context: string,
  maxLength: number,
): string {
  const trimmed = raw?.trim() ?? '';
  if (trimmed.length > maxLength) {
    throw new SeedSyntheticError(
      `Kolom CSV melebihi batas ${maxLength} karakter (${context}).`,
    );
  }
  return trimmed;
}

function parseCode(
  raw: string | undefined,
  pattern: RegExp,
  context: string,
): string {
  const value = parseRequiredText(raw, context, 64);
  if (!pattern.test(value)) {
    throw new SeedSyntheticError(
      `Format kode CSV tidak valid (${context}): "${raw}"`,
    );
  }
  return value;
}

function parseCalendarDateValue(
  raw: string | undefined,
  context: string,
): string {
  const value = parseRequiredText(raw, context);
  if (!CALENDAR_DATE_PATTERN.test(value)) {
    throw new SeedSyntheticError(
      `Format tanggal CSV tidak valid (${context}): "${raw}"`,
    );
  }
  const [yearPart, monthPart, dayPart] = value.split('-');
  const year = Number(yearPart);
  const month = Number(monthPart);
  const day = Number(dayPart);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    throw new SeedSyntheticError(
      `Tanggal kalender CSV tidak valid (${context}): "${raw}"`,
    );
  }
  return value;
}

function parseIsoTimestampValue(
  raw: string | undefined,
  context: string,
): { value: string; ms: number } {
  const value = parseRequiredText(raw, context);
  const match = ISO_TIMESTAMP_PATTERN.exec(value);
  if (!match) {
    throw new SeedSyntheticError(
      `Format timestamp ISO 8601 CSV tidak valid (${context}): "${raw}"`,
    );
  }
  const [, datePart, hourPart, minutePart, secondPart, tzPart, , tzH, tzM] =
    match;
  parseCalendarDateValue(datePart, context);
  const hour = Number(hourPart);
  const minute = Number(minutePart);
  const second = Number(secondPart);
  if (hour > 23 || minute > 59 || second > 59) {
    throw new SeedSyntheticError(
      `Waktu timestamp CSV tidak valid (${context}): "${raw}"`,
    );
  }
  if (tzPart !== 'Z') {
    const tzHour = Number(tzH);
    const tzMinute = Number(tzM);
    if (tzHour > 14 || tzMinute > 59 || (tzHour === 14 && tzMinute > 0)) {
      throw new SeedSyntheticError(
        `Offset zona waktu CSV tidak valid (${context}): "${raw}"`,
      );
    }
  }
  const parsedMs = Date.parse(value);
  if (Number.isNaN(parsedMs)) {
    throw new SeedSyntheticError(
      `Timestamp CSV tidak valid (${context}): "${raw}"`,
    );
  }
  return { value, ms: parsedMs };
}

function parseSignedInteger(
  raw: string | undefined,
  context: string,
  bounds: { min?: number; max?: number } = {},
): number {
  const value = parseRequiredText(raw, context);
  if (!SIGNED_INTEGER_PATTERN.test(value)) {
    throw new SeedSyntheticError(
      `Nilai bilangan bulat CSV tidak valid (${context}): "${raw}"`,
    );
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new SeedSyntheticError(
      `Nilai bilangan bulat CSV melebihi batas aman (${context}): "${raw}"`,
    );
  }
  if (bounds.min !== undefined && parsed < bounds.min) {
    throw new SeedSyntheticError(
      `Nilai bilangan bulat CSV harus >= ${bounds.min} (${context}): "${raw}"`,
    );
  }
  if (bounds.max !== undefined && parsed > bounds.max) {
    throw new SeedSyntheticError(
      `Nilai bilangan bulat CSV harus <= ${bounds.max} (${context}): "${raw}"`,
    );
  }
  return parsed;
}

function parseSignedWeightHundredths(
  raw: string | undefined,
  context: string,
  bounds: { min?: number; max?: number } = {},
): { formatted: string; hundredths: number } {
  const value = parseRequiredText(raw, context);
  if (!SIGNED_DECIMAL_PATTERN.test(value)) {
    throw new SeedSyntheticError(
      `Nilai berat desimal CSV tidak valid (${context}): "${raw}"`,
    );
  }
  const sign = value.startsWith('-') ? -1 : 1;
  const unsigned = value.replace(/^[+-]/, '');
  const [wholePart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const magnitude = Number(wholePart) * 100 + Number(paddedFrac);
  const rawHundredths = sign * magnitude;
  const hundredths = rawHundredths === 0 ? 0 : rawHundredths;
  if (!Number.isSafeInteger(hundredths)) {
    throw new SeedSyntheticError(
      `Nilai berat CSV melebihi batas aman (${context}): "${raw}"`,
    );
  }
  const min = bounds.min ?? -MAX_WEIGHT_HUNDREDTHS;
  const max = bounds.max ?? MAX_WEIGHT_HUNDREDTHS;
  if (hundredths < min || hundredths > max) {
    throw new SeedSyntheticError(
      `Nilai berat CSV di luar rentang yang diizinkan (${context}): "${raw}"`,
    );
  }
  return {
    formatted: formatHundredthsToKg(hundredths),
    hundredths,
  };
}

function parseSyntheticSumberDataValue(
  raw: string | undefined,
  context: string,
): SumberData {
  const value = parseRequiredText(raw, context);
  if (value !== 'sintetis') {
    throw new SeedSyntheticError(
      `Nilai sumber_data CSV sintetis wajib "sintetis" (${context}): "${raw}"`,
    );
  }
  return value;
}

function parseHarvestRows(rows: Record<string, string>[]): HarvestSeedRecord[] {
  const seenIds = new Set<string>();
  return rows.map((row, idx) => {
    const label = `panen.csv baris ${idx + 2}`;
    const id_panen = parseCode(row.id_panen, /^PN[0-9]+$/, `${label}.id_panen`);
    if (seenIds.has(id_panen)) {
      throw new SeedSyntheticError(
        `Duplikat id_panen pada ${label}: "${id_panen}"`,
      );
    }
    seenIds.add(id_panen);

    const weight = parseSignedWeightHundredths(
      row.berat_kg,
      `${label}.berat_kg`,
      { min: 1 },
    );

    return {
      id_panen,
      tanggal_panen: parseCalendarDateValue(
        row.tanggal_panen,
        `${label}.tanggal_panen`,
      ),
      kolam: parseOptionalText(row.kolam, `${label}.kolam`, 120),
      jumlah_ekor: parseSignedInteger(row.jumlah_ekor, `${label}.jumlah_ekor`, {
        min: 1,
        max: MAX_FISH_COUNT,
      }),
      berat_kg: weight.formatted,
      weightHundredths: weight.hundredths,
      catatan: parseOptionalText(row.catatan, `${label}.catatan`, 1000),
      sumber_data: parseSyntheticSumberDataValue(
        row.sumber_data,
        `${label}.sumber_data`,
      ),
    };
  });
}

function parseTransactionRows(
  rows: Record<string, string>[],
): TransactionSeedRecord[] {
  const seenIds = new Set<string>();
  return rows.map((row, idx) => {
    const label = `transaksi.csv baris ${idx + 2}`;
    const id_transaksi = parseCode(
      row.id_transaksi,
      /^TRX[0-9]+$/,
      `${label}.id_transaksi`,
    );
    if (seenIds.has(id_transaksi)) {
      throw new SeedSyntheticError(
        `Duplikat id_transaksi pada ${label}: "${id_transaksi}"`,
      );
    }
    seenIds.add(id_transaksi);

    const weight = parseSignedWeightHundredths(
      row.berat_kg,
      `${label}.berat_kg`,
      { min: 1 },
    );
    const jumlah_ekor = parseSignedInteger(
      row.jumlah_ekor,
      `${label}.jumlah_ekor`,
      { min: 1, max: MAX_FISH_COUNT },
    );
    const harga_per_kg_rp = parseSignedInteger(
      row.harga_per_kg_rp,
      `${label}.harga_per_kg_rp`,
      { min: 1, max: MAX_PRICE_PER_KG_IDR },
    );
    const total_rp = parseSignedInteger(row.total_rp, `${label}.total_rp`, {
      min: 0,
    });
    const expectedTotalBigInt =
      (BigInt(weight.hundredths) * BigInt(harga_per_kg_rp) + 50n) / 100n;
    if (BigInt(total_rp) !== expectedTotalBigInt) {
      throw new SeedSyntheticError(
        `Nilai total_rp tidak sesuai pembulatan berat × harga (${label}): CSV=${total_rp}, hitung=${expectedTotalBigInt.toString()}.`,
      );
    }

    const metode = parseRequiredText(
      row.metode_pengambilan,
      `${label}.metode_pengambilan`,
    ) as PickupMethod;
    if (!VALID_PICKUP_METHODS.has(metode)) {
      throw new SeedSyntheticError(
        `Metode pengambilan CSV tidak valid (${label}): "${row.metode_pengambilan}"`,
      );
    }

    const status = parseRequiredText(
      row.status,
      `${label}.status`,
    ) as TransactionStatus;
    if (!VALID_TX_STATUSES.has(status)) {
      throw new SeedSyntheticError(
        `Status transaksi CSV tidak valid (${label}): "${row.status}"`,
      );
    }

    const recordedAt = parseIsoTimestampValue(
      row.waktu_dicatat,
      `${label}.waktu_dicatat`,
    );
    const rawVoidReason = row.alasan_pembatalan?.trim() ?? '';
    const rawVoidedAt = row.waktu_dibatalkan?.trim() ?? '';
    let alasan_pembatalan: string | null = null;
    let waktu_dibatalkan: string | null = null;
    let waktuDibatalkanMs: number | null = null;

    if (status === 'dibatalkan') {
      alasan_pembatalan = parseRequiredText(
        rawVoidReason,
        `${label}.alasan_pembatalan`,
        500,
      );
      const voidedAt = parseIsoTimestampValue(
        rawVoidedAt,
        `${label}.waktu_dibatalkan`,
      );
      if (voidedAt.ms < recordedAt.ms) {
        throw new SeedSyntheticError(
          `Waktu pembatalan tidak boleh lebih awal dari waktu pencatatan (${label}).`,
        );
      }
      waktu_dibatalkan = voidedAt.value;
      waktuDibatalkanMs = voidedAt.ms;
    } else if (rawVoidReason || rawVoidedAt) {
      throw new SeedSyntheticError(
        `Transaksi berstatus selesai tidak boleh memiliki alasan_pembatalan atau waktu_dibatalkan (${label}).`,
      );
    }

    return {
      id_transaksi,
      tanggal_transaksi: parseCalendarDateValue(
        row.tanggal_transaksi,
        `${label}.tanggal_transaksi`,
      ),
      waktu_dicatat: recordedAt.value,
      waktuDicatatMs: recordedAt.ms,
      nama_pembeli: parseOptionalText(
        row.nama_pembeli,
        `${label}.nama_pembeli`,
        120,
      ),
      berat_kg: weight.formatted,
      weightHundredths: weight.hundredths,
      jumlah_ekor,
      harga_per_kg_rp,
      total_rp,
      metode_pengambilan: metode,
      status,
      alasan_pembatalan,
      waktu_dibatalkan,
      waktuDibatalkanMs,
      catatan: parseOptionalText(row.catatan, `${label}.catatan`, 1000),
      sumber_data: parseSyntheticSumberDataValue(
        row.sumber_data,
        `${label}.sumber_data`,
      ),
    };
  });
}

function validateMovementSign(
  jenis: InventoryReason,
  deltaWeightHundredths: number,
  deltaFishCount: number,
  label: string,
): void {
  const valid =
    (jenis === 'masuk' && deltaWeightHundredths > 0 && deltaFishCount > 0) ||
    (jenis === 'kematian' && deltaWeightHundredths < 0 && deltaFishCount < 0) ||
    (jenis === 'terjual' && deltaWeightHundredths < 0 && deltaFishCount < 0) ||
    (jenis === 'batal_transaksi' &&
      deltaWeightHundredths > 0 &&
      deltaFishCount > 0) ||
    (jenis === 'koreksi' &&
      (deltaWeightHundredths !== 0 || deltaFishCount !== 0));
  if (!valid) {
    throw new SeedSyntheticError(
      `Tanda perubahan stok tidak sesuai jenis "${jenis}" (${label}): perubahan_kg=${formatHundredthsToKg(deltaWeightHundredths)}, perubahan_ekor=${deltaFishCount}.`,
    );
  }
}

function parseMovementRows(
  rows: Record<string, string>[],
): InventoryMovementSeedRecord[] {
  const seenIds = new Set<string>();
  let runningWeightHundredths = 0;
  let runningFishCount = 0;
  let prevTimestampMs: number | null = null;

  return rows.map((row, idx) => {
    const label = `mutasi_stok.csv baris ${idx + 2}`;
    const id_mutasi = parseCode(
      row.id_mutasi,
      /^MS[0-9]+$/,
      `${label}.id_mutasi`,
    );
    if (seenIds.has(id_mutasi)) {
      throw new SeedSyntheticError(
        `Duplikat id_mutasi pada ${label}: "${id_mutasi}"`,
      );
    }
    seenIds.add(id_mutasi);

    const parsedWaktu = parseIsoTimestampValue(row.waktu, `${label}.waktu`);
    if (prevTimestampMs !== null && parsedWaktu.ms < prevTimestampMs) {
      throw new SeedSyntheticError(
        `Urutan waktu mutasi_stok.csv tidak kronologis (${label}): "${parsedWaktu.value}".`,
      );
    }
    prevTimestampMs = parsedWaktu.ms;

    const jenis = parseRequiredText(
      row.jenis,
      `${label}.jenis`,
    ) as InventoryReason;
    if (!VALID_MOVEMENT_REASONS.has(jenis)) {
      throw new SeedSyntheticError(
        `Jenis mutasi CSV tidak valid (${label}): "${row.jenis}"`,
      );
    }

    const deltaWeight = parseSignedWeightHundredths(
      row.perubahan_kg,
      `${label}.perubahan_kg`,
    );
    const deltaFish = parseSignedInteger(
      row.perubahan_ekor,
      `${label}.perubahan_ekor`,
      { min: -MAX_FISH_COUNT, max: MAX_FISH_COUNT },
    );
    validateMovementSign(jenis, deltaWeight.hundredths, deltaFish, label);

    const saldoWeight = parseSignedWeightHundredths(
      row.saldo_kg,
      `${label}.saldo_kg`,
      { min: 0 },
    );
    const saldoFish = parseSignedInteger(
      row.saldo_ekor,
      `${label}.saldo_ekor`,
      {
        min: 0,
        max: MAX_FISH_COUNT,
      },
    );

    runningWeightHundredths += deltaWeight.hundredths;
    runningFishCount += deltaFish;
    if (runningWeightHundredths < 0 || runningFishCount < 0) {
      throw new SeedSyntheticError(
        `Saldo berjalan tidak boleh negatif (${label}): saldo_kg=${formatHundredthsToKg(runningWeightHundredths)}, saldo_ekor=${runningFishCount}.`,
      );
    }
    if (
      runningWeightHundredths !== saldoWeight.hundredths ||
      runningFishCount !== saldoFish
    ) {
      throw new SeedSyntheticError(
        `Saldo berjalan tidak cocok dengan CSV (${label}): hitung=(${formatHundredthsToKg(runningWeightHundredths)} kg, ${runningFishCount} ekor), CSV=(${saldoWeight.formatted} kg, ${saldoFish} ekor).`,
      );
    }

    const rawRef = row.id_referensi?.trim() ?? '';
    if (rawRef.length > 64) {
      throw new SeedSyntheticError(
        `Kolom id_referensi melebihi batas 64 karakter (${label}).`,
      );
    }
    const id_referensi = rawRef || null;

    const keterangan =
      jenis === 'koreksi'
        ? parseRequiredText(row.keterangan, `${label}.keterangan`, 500)
        : parseOptionalText(row.keterangan, `${label}.keterangan`, 500);

    return {
      id_mutasi,
      waktu: parsedWaktu.value,
      waktuMs: parsedWaktu.ms,
      jenis,
      perubahan_kg: deltaWeight.formatted,
      deltaWeightHundredths: deltaWeight.hundredths,
      perubahan_ekor: deltaFish,
      saldo_kg: saldoWeight.formatted,
      saldoWeightHundredths: saldoWeight.hundredths,
      saldo_ekor: saldoFish,
      id_referensi,
      keterangan,
      admin: parseRequiredText(row.admin, `${label}.admin`, 100),
      sumber_data: parseSyntheticSumberDataValue(
        row.sumber_data,
        `${label}.sumber_data`,
      ),
    };
  });
}

function validateCrossTableInvariants(
  harvests: HarvestSeedRecord[],
  transactions: TransactionSeedRecord[],
  movements: InventoryMovementSeedRecord[],
): void {
  const harvestByCode = new Map(harvests.map((h) => [h.id_panen, h]));
  const txByCode = new Map(transactions.map((t) => [t.id_transaksi, t]));
  const saleCountByTx = new Map<string, number>();
  const voidCountByTx = new Map<string, number>();
  const restockTotalsByHarvest = new Map<
    string,
    { weightHundredths: number; fishCount: number }
  >();

  for (const m of movements) {
    if (m.jenis === 'terjual') {
      if (!m.id_referensi) {
        throw new SeedSyntheticError(
          `Mutasi terjual "${m.id_mutasi}" wajib memiliki id_referensi transaksi.`,
        );
      }
      const tx = txByCode.get(m.id_referensi);
      if (!tx) {
        throw new SeedSyntheticError(
          `Mutasi terjual "${m.id_mutasi}" merujuk transaksi "${m.id_referensi}" yang tidak ditemukan.`,
        );
      }
      if (
        m.deltaWeightHundredths !== -tx.weightHundredths ||
        m.perubahan_ekor !== -tx.jumlah_ekor ||
        m.waktuMs !== tx.waktuDicatatMs
      ) {
        throw new SeedSyntheticError(
          `Mutasi terjual "${m.id_mutasi}" tidak cocok dengan transaksi "${tx.id_transaksi}".`,
        );
      }
      saleCountByTx.set(
        tx.id_transaksi,
        (saleCountByTx.get(tx.id_transaksi) ?? 0) + 1,
      );
    } else if (m.jenis === 'batal_transaksi') {
      if (!m.id_referensi) {
        throw new SeedSyntheticError(
          `Mutasi batal_transaksi "${m.id_mutasi}" wajib memiliki id_referensi transaksi.`,
        );
      }
      const tx = txByCode.get(m.id_referensi);
      if (!tx) {
        throw new SeedSyntheticError(
          `Mutasi batal_transaksi "${m.id_mutasi}" merujuk transaksi "${m.id_referensi}" yang tidak ditemukan.`,
        );
      }
      if (tx.status !== 'dibatalkan' || tx.waktuDibatalkanMs === null) {
        throw new SeedSyntheticError(
          `Mutasi batal_transaksi "${m.id_mutasi}" merujuk transaksi "${tx.id_transaksi}" yang tidak dibatalkan.`,
        );
      }
      if (
        m.deltaWeightHundredths !== tx.weightHundredths ||
        m.perubahan_ekor !== tx.jumlah_ekor ||
        m.waktuMs !== tx.waktuDibatalkanMs
      ) {
        throw new SeedSyntheticError(
          `Mutasi batal_transaksi "${m.id_mutasi}" tidak cocok dengan pembatalan transaksi "${tx.id_transaksi}".`,
        );
      }
      voidCountByTx.set(
        tx.id_transaksi,
        (voidCountByTx.get(tx.id_transaksi) ?? 0) + 1,
      );
    } else if (m.jenis === 'masuk' && m.id_referensi !== null) {
      const harvest = harvestByCode.get(m.id_referensi);
      if (!harvest) {
        throw new SeedSyntheticError(
          `Mutasi masuk "${m.id_mutasi}" merujuk panen "${m.id_referensi}" yang tidak ditemukan.`,
        );
      }
      const movementYmd = getTodayJakartaYmd(new Date(m.waktuMs));
      if (movementYmd < harvest.tanggal_panen) {
        throw new SeedSyntheticError(
          `Tanggal mutasi masuk "${m.id_mutasi}" (${movementYmd}) lebih awal dari tanggal panen "${harvest.id_panen}" (${harvest.tanggal_panen}).`,
        );
      }
      const current = restockTotalsByHarvest.get(harvest.id_panen) ?? {
        weightHundredths: 0,
        fishCount: 0,
      };
      current.weightHundredths += m.deltaWeightHundredths;
      current.fishCount += m.perubahan_ekor;
      restockTotalsByHarvest.set(harvest.id_panen, current);
      if (
        current.weightHundredths > harvest.weightHundredths ||
        current.fishCount > harvest.jumlah_ekor
      ) {
        throw new SeedSyntheticError(
          `Total stok masuk untuk panen "${harvest.id_panen}" melebihi hasil panen.`,
        );
      }
    }
  }

  for (const tx of transactions) {
    const saleCount = saleCountByTx.get(tx.id_transaksi) ?? 0;
    if (saleCount !== 1) {
      throw new SeedSyntheticError(
        `Transaksi "${tx.id_transaksi}" harus memiliki tepat 1 mutasi terjual (ditemukan ${saleCount}).`,
      );
    }
    const voidCount = voidCountByTx.get(tx.id_transaksi) ?? 0;
    if (tx.status === 'dibatalkan' && voidCount !== 1) {
      throw new SeedSyntheticError(
        `Transaksi dibatalkan "${tx.id_transaksi}" harus memiliki tepat 1 mutasi batal_transaksi (ditemukan ${voidCount}).`,
      );
    }
    if (tx.status === 'selesai' && voidCount !== 0) {
      throw new SeedSyntheticError(
        `Transaksi selesai "${tx.id_transaksi}" tidak boleh memiliki mutasi batal_transaksi.`,
      );
    }
  }
}

async function readBoundedCsvFile(
  filePath: string,
  fileLabel: string,
): Promise<string> {
  const fileStat = await stat(filePath);
  if (fileStat.size > MAX_CSV_BYTES) {
    throw new SeedSyntheticError(
      `Ukuran file ${fileLabel} melebihi batas maksimum ${MAX_CSV_BYTES} byte.`,
    );
  }
  return readFile(filePath, 'utf8');
}

export async function loadSyntheticDatasetFromDir(
  dataDir: string = resolveDefaultSyntheticDir(),
): Promise<SyntheticDataset> {
  const produkPath = join(dataDir, 'produk_toko.csv');
  const produkStat = await stat(produkPath);
  if (produkStat.size > MAX_CSV_BYTES) {
    throw new SeedSyntheticError(
      `Ukuran file produk_toko.csv melebihi batas maksimum ${MAX_CSV_BYTES} byte.`,
    );
  }

  let product: ProductSeedRecord;
  let panenCsv: string;
  let transaksiCsv: string;
  let mutasiCsv: string;
  try {
    [product, panenCsv, transaksiCsv, mutasiCsv] = await Promise.all([
      loadProductSeedFromCsv(produkPath),
      readBoundedCsvFile(join(dataDir, 'panen.csv'), 'panen.csv'),
      readBoundedCsvFile(join(dataDir, 'transaksi.csv'), 'transaksi.csv'),
      readBoundedCsvFile(join(dataDir, 'mutasi_stok.csv'), 'mutasi_stok.csv'),
    ]);
  } catch (error) {
    if (error instanceof SeedSyntheticError) throw error;
    throw new SeedSyntheticError(
      error instanceof Error
        ? error.message
        : 'Gagal membaca berkas CSV data sintetis.',
    );
  }

  if (product.sumber_data !== 'sintetis') {
    throw new SeedSyntheticError(
      `Nilai sumber_data CSV sintetis wajib "sintetis" (produk_toko.csv): "${product.sumber_data}"`,
    );
  }

  let harvests: HarvestSeedRecord[];
  let transactions: TransactionSeedRecord[];
  let inventoryMovements: InventoryMovementSeedRecord[];
  try {
    harvests = parseHarvestRows(parseCsvRecords(panenCsv));
    transactions = parseTransactionRows(parseCsvRecords(transaksiCsv));
    inventoryMovements = parseMovementRows(parseCsvRecords(mutasiCsv));
  } catch (error) {
    if (error instanceof SeedSyntheticError) throw error;
    throw new SeedSyntheticError(
      error instanceof Error
        ? error.message
        : 'Format CSV data sintetis tidak valid.',
    );
  }

  validateCrossTableInvariants(harvests, transactions, inventoryMovements);

  const lastMovement = inventoryMovements.at(-1);
  const finalStock = {
    saldo_kg: lastMovement?.saldo_kg ?? '0.00',
    saldo_ekor: lastMovement?.saldo_ekor ?? 0,
  };

  return {
    product,
    harvests,
    transactions,
    inventoryMovements,
    finalStock,
  };
}

async function resolveAdminUserId(
  client: PoolClient,
  adminEmail?: string,
): Promise<string> {
  const normalizedEmail = adminEmail?.trim().toLowerCase();
  if (normalizedEmail) {
    const matched = await client.query<{ id: string }>(
      'SELECT id FROM users WHERE email = $1 LIMIT 1',
      [normalizedEmail],
    );
    const matchedId = matched.rows[0]?.id;
    if (!matchedId) {
      throw new SeedSyntheticError(
        'Akun admin sesuai ADMIN_EMAIL tidak ditemukan. Jalankan npm run db:seed:admin terlebih dahulu.',
      );
    }
    return matchedId;
  }

  const firstAdmin = await client.query<{ id: string }>(
    'SELECT id FROM users ORDER BY created_at ASC, id ASC LIMIT 1',
  );
  const adminId = firstAdmin.rows[0]?.id;
  if (!adminId) {
    throw new SeedSyntheticError(
      'Akun admin belum tersedia. Jalankan npm run db:seed:admin terlebih dahulu.',
    );
  }
  return adminId;
}

interface ExistingProductState {
  id: string;
  sumber_data: SumberData;
  saldo_kg: string;
  saldo_ekor: number;
}

async function ensurePrimaryProduct(
  client: PoolClient,
  productSeed: ProductSeedRecord,
  finalStock: { saldo_kg: string; saldo_ekor: number },
  reset: boolean,
  existingProduct: ExistingProductState | null,
): Promise<{ productId: string; inserted: number }> {
  const existingId = existingProduct?.id;

  if (!existingId) {
    const productId = randomUUID();
    await client.query(
      `INSERT INTO products (
         id,
         slug,
         nama_produk,
         deskripsi,
         harga_per_kg_rp,
         rata_ikan_per_kg,
         minimal_pemesanan_kg,
         batas_stok_menipis_kg,
         saldo_kg,
         saldo_ekor,
         url_foto,
         nomor_whatsapp,
         alamat,
         jam_operasional,
         tanggal_update,
         sumber_data,
         ref_sumber
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::date, $16, $17
       )`,
      [
        productId,
        productSeed.slug,
        productSeed.nama_produk,
        productSeed.deskripsi,
        productSeed.harga_per_kg_rp,
        productSeed.rata_ikan_per_kg,
        productSeed.minimal_pemesanan_kg,
        productSeed.batas_stok_menipis_kg,
        finalStock.saldo_kg,
        finalStock.saldo_ekor,
        productSeed.url_foto,
        productSeed.nomor_whatsapp,
        productSeed.alamat,
        productSeed.jam_operasional,
        productSeed.tanggal_update,
        productSeed.sumber_data,
        productSeed.ref_sumber,
      ],
    );
    return { productId, inserted: 1 };
  }

  if (reset) {
    await client.query(
      `UPDATE products
       SET nama_produk = $2,
           deskripsi = $3,
           harga_per_kg_rp = $4,
           rata_ikan_per_kg = $5,
           minimal_pemesanan_kg = $6,
           batas_stok_menipis_kg = $7,
           saldo_kg = $8,
           saldo_ekor = $9,
           url_foto = $10,
           nomor_whatsapp = $11,
           alamat = $12,
           jam_operasional = $13,
           tanggal_update = $14::date,
           sumber_data = $15,
           ref_sumber = $16,
           aktif = true,
           updated_at = now()
       WHERE id = $1`,
      [
        existingId,
        productSeed.nama_produk,
        productSeed.deskripsi,
        productSeed.harga_per_kg_rp,
        productSeed.rata_ikan_per_kg,
        productSeed.minimal_pemesanan_kg,
        productSeed.batas_stok_menipis_kg,
        finalStock.saldo_kg,
        finalStock.saldo_ekor,
        productSeed.url_foto,
        productSeed.nomor_whatsapp,
        productSeed.alamat,
        productSeed.jam_operasional,
        productSeed.tanggal_update,
        productSeed.sumber_data,
        productSeed.ref_sumber,
      ],
    );
  } else {
    await client.query(
      `UPDATE products
       SET saldo_kg = $2,
           saldo_ekor = $3,
           updated_at = now()
       WHERE id = $1`,
      [existingId, finalStock.saldo_kg, finalStock.saldo_ekor],
    );
  }

  return { productId: existingId, inserted: 0 };
}

function buildHarvestCreatedAt(tanggalPanen: string, index: number): string {
  const baseMs = Date.parse(`${tanggalPanen}T05:00:00+07:00`);
  return new Date(baseMs + index * 1000).toISOString();
}

async function insertHarvests(
  client: PoolClient,
  harvests: HarvestSeedRecord[],
  adminId: string,
): Promise<void> {
  if (harvests.length === 0) return;

  for (let start = 0; start < harvests.length; start += INSERT_BATCH_SIZE) {
    const end = Math.min(start + INSERT_BATCH_SIZE, harvests.length);
    const ids: string[] = [];
    const codes: string[] = [];
    const dates: string[] = [];
    const ponds: string[] = [];
    const fishCounts: number[] = [];
    const weights: string[] = [];
    const notes: string[] = [];
    const sources: SumberData[] = [];
    const createdBys: string[] = [];
    const updatedBys: string[] = [];
    const timestamps: string[] = [];

    for (let i = start; i < end; i++) {
      const h = harvests[i]!;
      ids.push(randomUUID());
      codes.push(h.id_panen);
      dates.push(h.tanggal_panen);
      ponds.push(h.kolam);
      fishCounts.push(h.jumlah_ekor);
      weights.push(h.berat_kg);
      notes.push(h.catatan);
      sources.push(h.sumber_data);
      createdBys.push(adminId);
      updatedBys.push(adminId);
      timestamps.push(buildHarvestCreatedAt(h.tanggal_panen, i));
    }

    await client.query(
      `INSERT INTO harvests (
         id,
         id_panen,
         tanggal_panen,
         kolam,
         jumlah_ekor,
         berat_kg,
         catatan,
         sumber_data,
         created_by,
         updated_by,
         created_at,
         updated_at
       )
       SELECT *
       FROM UNNEST(
         $1::uuid[],
         $2::text[],
         $3::date[],
         $4::text[],
         $5::integer[],
         $6::numeric[],
         $7::text[],
         $8::text[],
         $9::uuid[],
         $10::uuid[],
         $11::timestamptz[],
         $12::timestamptz[]
       )`,
      [
        ids,
        codes,
        dates,
        ponds,
        fishCounts,
        weights,
        notes,
        sources,
        createdBys,
        updatedBys,
        timestamps,
        timestamps,
      ],
    );
  }
}

async function insertTransactions(
  client: PoolClient,
  transactions: TransactionSeedRecord[],
  productId: string,
  adminId: string,
): Promise<Map<string, string>> {
  const txIdByCode = new Map<string, string>();
  if (transactions.length === 0) return txIdByCode;

  for (let start = 0; start < transactions.length; start += INSERT_BATCH_SIZE) {
    const end = Math.min(start + INSERT_BATCH_SIZE, transactions.length);
    const ids: string[] = [];
    const codes: string[] = [];
    const productIds: string[] = [];
    const dates: string[] = [];
    const recordedAts: string[] = [];
    const buyers: string[] = [];
    const weights: string[] = [];
    const fishCounts: number[] = [];
    const prices: string[] = [];
    const totals: string[] = [];
    const pickupMethods: PickupMethod[] = [];
    const statuses: TransactionStatus[] = [];
    const voidReasons: (string | null)[] = [];
    const voidedAts: (string | null)[] = [];
    const notes: string[] = [];
    const sources: SumberData[] = [];
    const voidedBys: (string | null)[] = [];
    const createdBys: string[] = [];

    for (let i = start; i < end; i++) {
      const tx = transactions[i]!;
      const id = randomUUID();
      txIdByCode.set(tx.id_transaksi, id);
      ids.push(id);
      codes.push(tx.id_transaksi);
      productIds.push(productId);
      dates.push(tx.tanggal_transaksi);
      recordedAts.push(tx.waktu_dicatat);
      buyers.push(tx.nama_pembeli);
      weights.push(tx.berat_kg);
      fishCounts.push(tx.jumlah_ekor);
      prices.push(String(tx.harga_per_kg_rp));
      totals.push(String(tx.total_rp));
      pickupMethods.push(tx.metode_pengambilan);
      statuses.push(tx.status);
      voidReasons.push(tx.alasan_pembatalan);
      voidedAts.push(tx.waktu_dibatalkan);
      notes.push(tx.catatan);
      sources.push(tx.sumber_data);
      voidedBys.push(tx.status === 'dibatalkan' ? adminId : null);
      createdBys.push(adminId);
    }

    await client.query(
      `INSERT INTO transactions (
         id,
         id_transaksi,
         product_id,
         tanggal_transaksi,
         waktu_dicatat,
         nama_pembeli,
         berat_kg,
         jumlah_ekor,
         harga_per_kg_rp,
         total_rp,
         metode_pengambilan,
         status,
         alasan_pembatalan,
         waktu_dibatalkan,
         catatan,
         sumber_data,
         voided_by,
         created_by
       )
       SELECT *
       FROM UNNEST(
         $1::uuid[],
         $2::text[],
         $3::uuid[],
         $4::date[],
         $5::timestamptz[],
         $6::text[],
         $7::numeric[],
         $8::integer[],
         $9::bigint[],
         $10::bigint[],
         $11::text[],
         $12::text[],
         $13::text[],
         $14::timestamptz[],
         $15::text[],
         $16::text[],
         $17::uuid[],
         $18::uuid[]
       )`,
      [
        ids,
        codes,
        productIds,
        dates,
        recordedAts,
        buyers,
        weights,
        fishCounts,
        prices,
        totals,
        pickupMethods,
        statuses,
        voidReasons,
        voidedAts,
        notes,
        sources,
        voidedBys,
        createdBys,
      ],
    );
  }

  return txIdByCode;
}

async function insertInventoryMovements(
  client: PoolClient,
  movements: InventoryMovementSeedRecord[],
  productId: string,
  adminId: string,
  txIdByCode: Map<string, string>,
): Promise<void> {
  if (movements.length === 0) return;

  for (let start = 0; start < movements.length; start += INSERT_BATCH_SIZE) {
    const end = Math.min(start + INSERT_BATCH_SIZE, movements.length);
    const ids: string[] = [];
    const codes: string[] = [];
    const productIds: string[] = [];
    const transactionIds: (string | null)[] = [];
    const references: (string | null)[] = [];
    const timestamps: string[] = [];
    const reasons: InventoryReason[] = [];
    const deltaWeights: string[] = [];
    const deltaFishes: number[] = [];
    const balanceWeights: string[] = [];
    const balanceFishes: number[] = [];
    const descriptions: string[] = [];
    const createdBys: string[] = [];
    const admins: string[] = [];
    const sources: SumberData[] = [];

    for (let i = start; i < end; i++) {
      const m = movements[i]!;
      const isTxMovement =
        m.jenis === 'terjual' || m.jenis === 'batal_transaksi';
      const txId =
        isTxMovement && m.id_referensi
          ? (txIdByCode.get(m.id_referensi) ?? null)
          : null;

      ids.push(randomUUID());
      codes.push(m.id_mutasi);
      productIds.push(productId);
      transactionIds.push(txId);
      references.push(m.id_referensi);
      timestamps.push(m.waktu);
      reasons.push(m.jenis);
      deltaWeights.push(m.perubahan_kg);
      deltaFishes.push(m.perubahan_ekor);
      balanceWeights.push(m.saldo_kg);
      balanceFishes.push(m.saldo_ekor);
      descriptions.push(m.keterangan);
      createdBys.push(adminId);
      admins.push(m.admin);
      sources.push(m.sumber_data);
    }

    await client.query(
      `INSERT INTO inventory_movements (
         id,
         id_mutasi,
         product_id,
         transaction_id,
         id_referensi,
         waktu,
         jenis,
         perubahan_kg,
         perubahan_ekor,
         saldo_kg,
         saldo_ekor,
         keterangan,
         created_by,
         admin,
         sumber_data
       )
       SELECT *
       FROM UNNEST(
         $1::uuid[],
         $2::text[],
         $3::uuid[],
         $4::uuid[],
         $5::text[],
         $6::timestamptz[],
         $7::text[],
         $8::numeric[],
         $9::integer[],
         $10::numeric[],
         $11::integer[],
         $12::text[],
         $13::uuid[],
         $14::text[],
         $15::text[]
       )`,
      [
        ids,
        codes,
        productIds,
        transactionIds,
        references,
        timestamps,
        reasons,
        deltaWeights,
        deltaFishes,
        balanceWeights,
        balanceFishes,
        descriptions,
        createdBys,
        admins,
        sources,
      ],
    );
  }
}

async function syncBusinessCodeSequences(client: PoolClient): Promise<void> {
  await client.query(`
    WITH
      h AS (SELECT MAX(substring(id_panen FROM '[0-9]+$')::bigint) AS max_val FROM harvests),
      t AS (SELECT MAX(substring(id_transaksi FROM '[0-9]+$')::bigint) AS max_val FROM transactions),
      m AS (SELECT MAX(substring(id_mutasi FROM '[0-9]+$')::bigint) AS max_val FROM inventory_movements)
    SELECT
      setval('harvest_code_seq', GREATEST(COALESCE(h.max_val, 0), 1), h.max_val IS NOT NULL),
      setval('transaction_code_seq', GREATEST(COALESCE(t.max_val, 0), 1), t.max_val IS NOT NULL),
      setval('inventory_movement_code_seq', GREATEST(COALESCE(m.max_val, 0), 1), m.max_val IS NOT NULL)
    FROM h, t, m
  `);
}

function isLocalDatabaseUrl(databaseUrl: string): boolean {
  try {
    const parsed = new URL(databaseUrl);
    return LOCAL_DB_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function assertResetAllowed(options: SeedSyntheticOptions): void {
  if (options.forceProductionReset) return;

  const normalizedEnv = (options.nodeEnv ?? process.env.NODE_ENV ?? '')
    .trim()
    .toLowerCase();
  if (normalizedEnv === 'production') {
    throw new SeedSyntheticError(
      'Opsi --reset diblokir pada NODE_ENV=production. Tambahkan --force-production jika Anda benar-benar ingin menghapus data operasional dan mengisi ulang data contoh.',
    );
  }
  if (normalizedEnv !== 'development' && normalizedEnv !== 'test') {
    throw new SeedSyntheticError(
      'Opsi --reset diblokir saat NODE_ENV bukan development atau test. Tambahkan --force-production jika Anda benar-benar ingin mengatur ulang data.',
    );
  }
  if (options.databaseUrl && !isLocalDatabaseUrl(options.databaseUrl)) {
    throw new SeedSyntheticError(
      'Opsi --reset diblokir untuk host database non-lokal. Tambahkan --force-production jika Anda benar-benar ingin menghapus data operasional pada database remote.',
    );
  }
}

async function inspectExistingState(
  db: Pool | PoolClient,
  lockProduct = false,
): Promise<{
  hasOperationalRows: boolean;
  product: ExistingProductState | null;
}> {
  const productResult = await db.query<{
    id: string;
    sumber_data: SumberData;
    saldo_kg: string;
    saldo_ekor: number;
  }>(
    `SELECT id, sumber_data, saldo_kg::text AS saldo_kg, saldo_ekor
     FROM products
     WHERE slug = 'gurame-segar'
     ${lockProduct ? 'FOR UPDATE' : ''}`,
  );
  const existingCheck = await db.query<{ has_operational_rows: boolean }>(`
    SELECT (
      EXISTS (SELECT 1 FROM harvests)
      OR EXISTS (SELECT 1 FROM transactions)
      OR EXISTS (SELECT 1 FROM inventory_movements)
    ) AS has_operational_rows
  `);

  const productRow = productResult.rows[0];
  return {
    hasOperationalRows: existingCheck.rows[0]?.has_operational_rows ?? false,
    product: productRow
      ? {
          id: productRow.id,
          sumber_data: productRow.sumber_data,
          saldo_kg: Number(productRow.saldo_kg).toFixed(2),
          saldo_ekor: productRow.saldo_ekor,
        }
      : null,
  };
}

function buildSkippedResult(
  reason: 'existing_operational_data' | 'existing_live_product',
  product: ExistingProductState | null,
): SeedSyntheticResult {
  return {
    seeded: false,
    reason,
    resetApplied: false,
    counts: {
      products: 0,
      harvests: 0,
      transactions: 0,
      inventoryMovements: 0,
    },
    finalStock: {
      saldo_kg: product?.saldo_kg ?? '0.00',
      saldo_ekor: product?.saldo_ekor ?? 0,
    },
  };
}

export async function seedSynthetic(
  pool: Pool,
  options: SeedSyntheticOptions = {},
): Promise<SeedSyntheticResult> {
  const reset = options.reset === true;
  if (reset) {
    assertResetAllowed(options);
  }

  if (!reset) {
    const precheck = await inspectExistingState(pool, false);
    if (precheck.hasOperationalRows) {
      return buildSkippedResult('existing_operational_data', precheck.product);
    }
    if (precheck.product && precheck.product.sumber_data !== 'sintetis') {
      return buildSkippedResult('existing_live_product', precheck.product);
    }
  }

  const dataset = await loadSyntheticDatasetFromDir(options.dataDir);

  return transaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [ADVISORY_LOCK_KEY]);

    // Lock primary product row first to match API lock ordering (products -> operational tables)
    const state = await inspectExistingState(client, true);

    if (!reset) {
      if (state.hasOperationalRows) {
        return buildSkippedResult('existing_operational_data', state.product);
      }
      if (state.product && state.product.sumber_data !== 'sintetis') {
        return buildSkippedResult('existing_live_product', state.product);
      }
    }

    const adminId = await resolveAdminUserId(client, options.adminEmail);

    if (reset) {
      await client.query(
        'TRUNCATE inventory_movements, transactions, harvests',
      );
    }

    const { productId, inserted: insertedProducts } =
      await ensurePrimaryProduct(
        client,
        dataset.product,
        dataset.finalStock,
        reset,
        state.product,
      );

    await insertHarvests(client, dataset.harvests, adminId);
    const txIdByCode = await insertTransactions(
      client,
      dataset.transactions,
      productId,
      adminId,
    );
    await insertInventoryMovements(
      client,
      dataset.inventoryMovements,
      productId,
      adminId,
      txIdByCode,
    );
    await syncBusinessCodeSequences(client);

    return {
      seeded: true,
      resetApplied: reset,
      counts: {
        products: insertedProducts,
        harvests: dataset.harvests.length,
        transactions: dataset.transactions.length,
        inventoryMovements: dataset.inventoryMovements.length,
      },
      finalStock: dataset.finalStock,
    };
  });
}
