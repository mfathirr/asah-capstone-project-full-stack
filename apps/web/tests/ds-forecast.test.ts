import { describe, expect, it } from 'vitest';
import rawForecastJson from '../src/data/prediksi_stok_web.json';
import {
  formatForecastFishCount,
  formatForecastKgOneDecimal,
  loadStockForecast,
  parseStockForecast,
} from '../src/lib/ds-forecast';
import {
  formatShortCalendarDate,
  formatShortDateRange,
} from '../src/lib/format';

describe('DS stock forecast helpers', () => {
  it('loads and validates bundled apps/web/src/data/prediksi_stok_web.json accurately', () => {
    const loaded = loadStockForecast();
    expect(loaded).not.toBeNull();
    expect(loaded?.label.hasil).toBe('Hasil model');
    expect(loaded?.label.data).toBe('Data contoh s.d. 23 Des 2026');
    expect(loaded?.stok_acuan.ekor).toBe(86);
    expect(loaded?.per_minggu).toHaveLength(4);
    expect(loaded?.tautan_rincian).toBe(
      'https://dasbor-gurami-mang-ujang.streamlit.app/perkiraan',
    );
  });

  it('rounds fish counts without decimals and kg to one decimal without recalculating totals', () => {
    expect(formatForecastFishCount(86.0)).toBe('86');
    expect(formatForecastFishCount(129.504)).toBe('130');
    expect(formatForecastFishCount(7.024)).toBe('7');
    expect(formatForecastFishCount(-43.504)).toBe('44');
    expect(formatForecastFishCount(-17.174)).toBe('17');
    expect(formatForecastFishCount(47.548)).toBe('48');
    expect(formatForecastFishCount(10.994)).toBe('11');

    expect(formatForecastKgOneDecimal(23.02)).toBe('23,0');
    expect(formatForecastKgOneDecimal(30.685)).toBe('30,7');
    expect(formatForecastKgOneDecimal(7.665)).toBe('7,7');
    expect(formatForecastKgOneDecimal(-0.01)).toBe('0,0');
  });

  it('formats short Indonesian calendar dates and ranges', () => {
    expect(formatShortCalendarDate('2026-12-23')).toBe('23 Des');
    expect(formatShortCalendarDate('2027-01-08')).toBe('8 Jan');
    expect(formatShortDateRange('2026-12-24', '2026-12-30')).toBe('24–30 Des');
    expect(formatShortDateRange('2026-12-31', '2027-01-06')).toBe(
      '31 Des–6 Jan',
    );
    expect(formatShortDateRange('2027-01-07', '2027-01-13')).toBe('7–13 Jan');
    expect(formatShortDateRange('2027-01-14', '2027-01-20')).toBe('14–20 Jan');
  });

  it('allows null perkiraan_habis when stock is sufficient', () => {
    const parsed = parseStockForecast({
      ...rawForecastJson,
      perkiraan_habis: null,
      kekurangan_28_hari: { kg: 0, ekor: 0 },
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.perkiraan_habis).toBeNull();
  });

  it('returns null when forecast payload is missing or invalid so the card stays hidden', () => {
    expect(parseStockForecast(null)).toBeNull();
    expect(parseStockForecast([])).toBeNull();
    expect(parseStockForecast({})).toBeNull();
    expect(
      parseStockForecast({
        ...rawForecastJson,
        label: { hasil: '', data: 'Data contoh' },
      }),
    ).toBeNull();
    expect(
      parseStockForecast({
        ...rawForecastJson,
        tanggal_acuan: '2026-99-99',
      }),
    ).toBeNull();
    expect(
      parseStockForecast({
        ...rawForecastJson,
        per_minggu: [],
      }),
    ).toBeNull();
    expect(
      parseStockForecast({
        ...rawForecastJson,
        per_minggu: [
          {
            ...rawForecastJson.per_minggu[0],
            status: 'unknown',
          },
        ],
      }),
    ).toBeNull();
    expect(
      parseStockForecast({
        ...rawForecastJson,
        tautan_rincian: 'javascript:alert(1)',
      }),
    ).toBeNull();
    expect(
      parseStockForecast({
        ...rawForecastJson,
        tautan_rincian: 'https://evil.example/perkiraan',
      }),
    ).toBeNull();
    expect(
      parseStockForecast({
        ...rawForecastJson,
        tautan_rincian:
          'https://user:pass@dasbor-gurami-mang-ujang.streamlit.app/perkiraan',
      }),
    ).toBeNull();
    expect(
      parseStockForecast({
        ...rawForecastJson,
        stok_acuan: { kg: -5, ekor: 10 },
      }),
    ).toBeNull();
    expect(
      parseStockForecast({
        ...rawForecastJson,
        perkiraan_habis: {
          tanggal: '2027-01-08',
          hari_setelah_acuan: -1,
        },
      }),
    ).toBeNull();
    expect(
      parseStockForecast({
        ...rawForecastJson,
        per_minggu: [
          rawForecastJson.per_minggu[0],
          rawForecastJson.per_minggu[0],
        ],
      }),
    ).toBeNull();
  });
});
