import { isValidYmd } from '@/lib/format';

const DEFAULT_DS_DASHBOARD_ORIGIN =
  'https://dasbor-gurami-mang-ujang.streamlit.app';
const MAX_FORECAST_WEEKS = 12;
const MAX_LABEL_LENGTH = 120;
const MAX_NOTE_LENGTH = 500;

function resolveDsDashboardOrigin(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return DEFAULT_DS_DASHBOARD_ORIGIN;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return DEFAULT_DS_DASHBOARD_ORIGIN;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_DS_DASHBOARD_ORIGIN;
  }
}

export const DS_DASHBOARD_ORIGIN = resolveDsDashboardOrigin(
  import.meta.env.VITE_DS_DASHBOARD_URL,
);
export const DS_DASHBOARD_BASE_URL = `${DS_DASHBOARD_ORIGIN}/`;
export const DS_DASHBOARD_PANTAU_URL = `${DS_DASHBOARD_ORIGIN}/pantau`;
export const DS_DASHBOARD_PERKIRAAN_URL = `${DS_DASHBOARD_ORIGIN}/perkiraan`;

export type StockForecastWeekStatus = 'aman' | 'menipis' | 'kurang';

export interface StockForecastWeek {
  minggu: number;
  mulai: string;
  selesai: string;
  terjual_kg: number;
  terjual_ekor: number;
  sisa_kg: number;
  sisa_ekor: number;
  status: StockForecastWeekStatus;
}

export interface StockForecastData {
  versi_format: string;
  sumber_data: string;
  label: {
    hasil: string;
    data: string;
  };
  keterangan?: string;
  tanggal_acuan: string;
  stok_acuan: {
    kg: number;
    ekor: number;
  };
  batas_menipis?: {
    kg: number;
    ekor: number;
  };
  perkiraan_habis: {
    tanggal: string;
    hari_setelah_acuan: number;
  } | null;
  terjual_28_hari: {
    kg: number;
    ekor: number;
  };
  rata_meleset_28_hari: {
    kg: number;
    ekor: number;
    keterangan?: string;
  };
  kekurangan_28_hari: {
    kg: number;
    ekor: number;
  };
  per_minggu: StockForecastWeek[];
  tautan_rincian: string;
}

const forecastModules = import.meta.glob('../data/prediksi_stok_web.json', {
  eager: true,
  query: '?raw',
  import: 'default',
});

const ID_INTEGER_FORMATTER = new Intl.NumberFormat('id-ID');
const ID_ONE_DECIMAL_FORMATTER = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

let cachedForecast: StockForecastData | null | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonNegativeNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return isNonNegativeNumber(value) && Number.isInteger(value);
}

function isPositiveInteger(value: unknown): value is number {
  return isNonNegativeInteger(value) && value >= 1;
}

function isBoundedNonEmptyString(
  value: unknown,
  maxLength = MAX_LABEL_LENGTH,
): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= maxLength;
}

function isAllowedDsDashboardUrl(value: unknown): value is string {
  if (!isBoundedNonEmptyString(value, MAX_NOTE_LENGTH)) return false;
  try {
    const parsed = new URL(value.trim());
    return (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      parsed.origin === DS_DASHBOARD_ORIGIN
    );
  } catch {
    return false;
  }
}

function isNonNegativeMetricPair(
  value: unknown,
): value is { kg: number; ekor: number } {
  return (
    isRecord(value) &&
    isNonNegativeNumber(value.kg) &&
    isNonNegativeNumber(value.ekor)
  );
}

function isWeekStatus(value: unknown): value is StockForecastWeekStatus {
  return value === 'aman' || value === 'menipis' || value === 'kurang';
}

function parseWeek(value: unknown): StockForecastWeek | null {
  if (!isRecord(value)) return null;
  if (
    !isPositiveInteger(value.minggu) ||
    !isBoundedNonEmptyString(value.mulai) ||
    !isValidYmd(value.mulai) ||
    !isBoundedNonEmptyString(value.selesai) ||
    !isValidYmd(value.selesai) ||
    !isNonNegativeNumber(value.terjual_kg) ||
    !isNonNegativeNumber(value.terjual_ekor) ||
    !isFiniteNumber(value.sisa_kg) ||
    !isFiniteNumber(value.sisa_ekor) ||
    !isWeekStatus(value.status)
  ) {
    return null;
  }
  return {
    minggu: value.minggu,
    mulai: value.mulai,
    selesai: value.selesai,
    terjual_kg: value.terjual_kg,
    terjual_ekor: value.terjual_ekor,
    sisa_kg: value.sisa_kg,
    sisa_ekor: value.sisa_ekor,
    status: value.status,
  };
}

/**
 * Validates raw JSON data against the DS `prediksi_stok_web.json` schema.
 * Returns null whenever required fields are missing or invalid so the UI hides the card safely.
 */
export function parseStockForecast(raw: unknown): StockForecastData | null {
  if (!isRecord(raw)) return null;
  if (
    !isBoundedNonEmptyString(raw.versi_format) ||
    !isBoundedNonEmptyString(raw.sumber_data) ||
    !isRecord(raw.label) ||
    !isBoundedNonEmptyString(raw.label.hasil) ||
    !isBoundedNonEmptyString(raw.label.data) ||
    !isBoundedNonEmptyString(raw.tanggal_acuan) ||
    !isValidYmd(raw.tanggal_acuan) ||
    !isNonNegativeMetricPair(raw.stok_acuan) ||
    !isNonNegativeMetricPair(raw.terjual_28_hari) ||
    !isRecord(raw.rata_meleset_28_hari) ||
    !isNonNegativeNumber(raw.rata_meleset_28_hari.kg) ||
    !isNonNegativeNumber(raw.rata_meleset_28_hari.ekor) ||
    !isNonNegativeMetricPair(raw.kekurangan_28_hari) ||
    !Array.isArray(raw.per_minggu) ||
    raw.per_minggu.length === 0 ||
    raw.per_minggu.length > MAX_FORECAST_WEEKS ||
    !isAllowedDsDashboardUrl(raw.tautan_rincian)
  ) {
    return null;
  }

  let perkiraanHabis: StockForecastData['perkiraan_habis'] = null;
  if (raw.perkiraan_habis !== null && raw.perkiraan_habis !== undefined) {
    if (
      !isRecord(raw.perkiraan_habis) ||
      !isBoundedNonEmptyString(raw.perkiraan_habis.tanggal) ||
      !isValidYmd(raw.perkiraan_habis.tanggal) ||
      !isNonNegativeInteger(raw.perkiraan_habis.hari_setelah_acuan)
    ) {
      return null;
    }
    perkiraanHabis = {
      tanggal: raw.perkiraan_habis.tanggal,
      hari_setelah_acuan: raw.perkiraan_habis.hari_setelah_acuan,
    };
  }

  const weeks: StockForecastWeek[] = [];
  const seenWeeks = new Set<number>();
  for (const item of raw.per_minggu) {
    const parsed = parseWeek(item);
    if (!parsed || seenWeeks.has(parsed.minggu)) return null;
    seenWeeks.add(parsed.minggu);
    weeks.push(parsed);
  }

  return {
    versi_format: raw.versi_format.trim(),
    sumber_data: raw.sumber_data.trim(),
    label: {
      hasil: raw.label.hasil.trim(),
      data: raw.label.data.trim(),
    },
    ...(isBoundedNonEmptyString(raw.keterangan, MAX_NOTE_LENGTH)
      ? { keterangan: raw.keterangan.trim() }
      : {}),
    tanggal_acuan: raw.tanggal_acuan,
    stok_acuan: raw.stok_acuan,
    ...(isNonNegativeMetricPair(raw.batas_menipis)
      ? { batas_menipis: raw.batas_menipis }
      : {}),
    perkiraan_habis: perkiraanHabis,
    terjual_28_hari: raw.terjual_28_hari,
    rata_meleset_28_hari: {
      kg: raw.rata_meleset_28_hari.kg,
      ekor: raw.rata_meleset_28_hari.ekor,
      ...(isBoundedNonEmptyString(
        raw.rata_meleset_28_hari.keterangan,
        MAX_NOTE_LENGTH,
      )
        ? { keterangan: raw.rata_meleset_28_hari.keterangan.trim() }
        : {}),
    },
    kekurangan_28_hari: raw.kekurangan_28_hari,
    per_minggu: weeks,
    tautan_rincian: raw.tautan_rincian.trim(),
  };
}

/**
 * Loads and validates the bundled `apps/web/src/data/prediksi_stok_web.json` file.
 * Result is memoized at module scope and returns null if absent, unreadable, or malformed.
 */
export function loadStockForecast(): StockForecastData | null {
  if (cachedForecast !== undefined) {
    return cachedForecast;
  }
  const entries = Object.values(forecastModules);
  if (entries.length === 0) {
    cachedForecast = null;
    return null;
  }
  const rawEntry = entries[0];
  try {
    const parsedJson: unknown =
      typeof rawEntry === 'string' ? JSON.parse(rawEntry) : rawEntry;
    cachedForecast = parseStockForecast(parsedJson);
    return cachedForecast;
  } catch {
    cachedForecast = null;
    return null;
  }
}

export function formatForecastFishCount(value: number): string {
  const rounded = Math.round(Math.abs(value));
  const safe = Object.is(rounded, -0) ? 0 : rounded;
  return ID_INTEGER_FORMATTER.format(safe);
}

export function formatForecastKgOneDecimal(value: number): string {
  const rounded = Math.round(Math.abs(value) * 10) / 10;
  const safe = Object.is(rounded, -0) ? 0 : rounded;
  return ID_ONE_DECIMAL_FORMATTER.format(safe);
}
