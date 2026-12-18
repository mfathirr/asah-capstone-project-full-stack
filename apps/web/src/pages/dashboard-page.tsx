import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Fish, LoaderCircle, Plus, Waves } from 'lucide-react';
import {
  describeDashboardError,
  fetchDashboardSummary,
  type DashboardSummary,
} from '@/api/dashboard';
import {
  CashInflowTrendCard,
  HarvestVsRestockCard,
  PickupMethodCard,
} from '@/components/dashboard-charts';
import { StockForecastCard } from '@/components/stock-forecast-card';
import {
  SyntheticDataBadge,
  SyntheticDataNotice,
} from '@/components/synthetic-data-indicator';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAdminProduct } from '@/hooks/use-admin-product';
import { loadStockForecast } from '@/lib/ds-forecast';
import {
  diffCalendarDaysInclusive,
  formatDateRangeLabel,
  formatKg,
  formatRupiah,
  getJakartaDateRangePreset,
  getTodayJakartaYmd,
  MAX_DASHBOARD_SPAN_DAYS,
  MIN_DASHBOARD_DATE,
} from '@/lib/format';
import { cn } from '@/lib/utils';

type DashboardPeriodKey = 'today' | '7d' | '30d' | 'month' | 'custom';

const PERIOD_OPTIONS: { key: DashboardPeriodKey; label: string }[] = [
  { key: 'today', label: 'Hari Ini' },
  { key: '7d', label: '7 Hari' },
  { key: '30d', label: '30 Hari' },
  { key: 'month', label: 'Bulan Ini' },
  { key: 'custom', label: 'Kustom' },
];

const PERIOD_SUBTITLES: Record<
  Exclude<DashboardPeriodKey, 'custom'>,
  string
> = {
  today: 'hari ini',
  '7d': '7 hari terakhir',
  '30d': '30 hari terakhir',
  month: 'bulan ini',
};

function computePeriodSubtitle(
  preset: DashboardPeriodKey,
  dateFrom: string,
  dateTo: string,
): string {
  return preset === 'custom'
    ? formatDateRangeLabel(dateFrom, dateTo)
    : PERIOD_SUBTITLES[preset];
}

export function DashboardPage() {
  const { product, setDashboardPeriod } = useAdminProduct();
  const stockForecast = useMemo(() => loadStockForecast(), []);
  const initialRange = useMemo(() => getJakartaDateRangePreset('7d'), []);
  const [todayYmd, setTodayYmd] = useState(() => getTodayJakartaYmd());
  const [activePreset, setActivePreset] = useState<DashboardPeriodKey>('7d');
  const [dateFrom, setDateFrom] = useState(initialRange.dateFrom);
  const [dateTo, setDateTo] = useState(initialRange.dateTo);
  const [customOpen, setCustomOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(initialRange.dateFrom);
  const [draftTo, setDraftTo] = useState(initialRange.dateTo);
  const [customError, setCustomError] = useState<string | null>(null);

  const [resolvedSummary, setResolvedSummary] = useState<{
    data: DashboardSummary;
    subtitle: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [resolvedQueryKey, setResolvedQueryKey] = useState('');

  const customFromId = useId();
  const customToId = useId();

  useEffect(() => {
    const syncToday = () => {
      const freshToday = getTodayJakartaYmd();
      setTodayYmd((prev) => (prev === freshToday ? prev : freshToday));
    };
    const interval = window.setInterval(syncToday, 60_000);
    window.addEventListener('focus', syncToday);
    document.addEventListener('visibilitychange', syncToday);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', syncToday);
      document.removeEventListener('visibilitychange', syncToday);
    };
  }, []);

  useEffect(() => {
    setDashboardPeriod({ tanggal_mulai: dateFrom, tanggal_akhir: dateTo });
    return () => {
      setDashboardPeriod(null);
    };
  }, [dateFrom, dateTo, setDashboardPeriod]);

  const queryKey = useMemo(
    () => JSON.stringify({ dateFrom, dateTo, refreshTick }),
    [dateFrom, dateTo, refreshTick],
  );
  const pendingSubtitle = computePeriodSubtitle(activePreset, dateFrom, dateTo);
  const pendingSubtitleRef = useRef(pendingSubtitle);

  useEffect(() => {
    pendingSubtitleRef.current = pendingSubtitle;
  }, [pendingSubtitle]);

  useEffect(() => {
    const controller = new AbortController();

    void fetchDashboardSummary(
      { tanggal_mulai: dateFrom, tanggal_akhir: dateTo },
      controller.signal,
    ).then(
      (data) => {
        if (controller.signal.aborted) return;
        setResolvedSummary({ data, subtitle: pendingSubtitleRef.current });
        setError(null);
        setResolvedQueryKey(queryKey);
      },
      (failure) => {
        if (controller.signal.aborted) return;
        setError(describeDashboardError(failure).message);
        setResolvedQueryKey(queryKey);
      },
    );

    return () => {
      controller.abort();
    };
  }, [dateFrom, dateTo, queryKey]);

  const loading = resolvedQueryKey !== queryKey;
  const summary = resolvedSummary?.data ?? null;

  function selectPreset(preset: DashboardPeriodKey) {
    if (preset === 'custom') {
      setDraftFrom(dateFrom);
      setDraftTo(dateTo);
      setCustomError(null);
      setCustomOpen((prev) => !prev || activePreset !== 'custom');
      return;
    }
    const freshToday = getTodayJakartaYmd();
    setTodayYmd(freshToday);
    const range = getJakartaDateRangePreset(preset);
    setActivePreset(preset);
    setDateFrom(range.dateFrom);
    setDateTo(range.dateTo);
    setCustomOpen(false);
    setCustomError(null);
  }

  function applyCustomRange() {
    const freshToday = getTodayJakartaYmd();
    setTodayYmd(freshToday);
    if (!draftFrom || !draftTo) {
      setCustomError('Pilih tanggal mulai dan tanggal akhir.');
      return;
    }
    if (draftFrom < MIN_DASHBOARD_DATE || draftTo < MIN_DASHBOARD_DATE) {
      setCustomError(
        `Tanggal filter tidak boleh sebelum ${MIN_DASHBOARD_DATE}.`,
      );
      return;
    }
    if (draftFrom > draftTo) {
      setCustomError('Tanggal mulai tidak boleh melebihi tanggal akhir.');
      return;
    }
    if (draftFrom > freshToday || draftTo > freshToday) {
      setCustomError('Tanggal filter tidak boleh melebihi hari ini.');
      return;
    }
    if (
      diffCalendarDaysInclusive(draftFrom, draftTo) > MAX_DASHBOARD_SPAN_DAYS
    ) {
      setCustomError(
        `Rentang tanggal dasbor maksimal ${MAX_DASHBOARD_SPAN_DAYS} hari (5 tahun).`,
      );
      return;
    }
    setCustomError(null);
    setActivePreset('custom');
    setDateFrom(draftFrom);
    setDateTo(draftTo);
    setCustomOpen(false);
  }

  const isOutOfStock = summary
    ? summary.ringkasan_stok.saldo_kg <= 0 ||
      summary.ringkasan_stok.saldo_ekor <= 0
    : !product || product.saldo_kg <= 0 || product.saldo_ekor <= 0;
  const hasSyntheticData = Boolean(
    summary?.mengandung_data_contoh || product?.sumber_data === 'sintetis',
  );

  return (
    <div className="grid gap-6">
      <div className="grid gap-5">
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl leading-tight font-semibold tracking-[-0.02em] md:text-[28px]">
              Ringkasan usaha
            </h1>
            <SyntheticDataBadge
              sumberData={hasSyntheticData ? 'sintetis' : 'sistem'}
            />
          </div>
          <p className="text-sm leading-[1.6] text-muted-foreground">
            Pantau penjualan, persediaan, dan kesehatan ikan Anda.
          </p>
        </div>

        {hasSyntheticData && (
          <SyntheticDataNotice description="Sebagian atau seluruh angka pada tampilan ini berasal dari data contoh (sintetis), bukan catatan asli UMKM." />
        )}

        <div className="grid gap-3">
          <div
            role="group"
            aria-label="Filter periode ringkasan"
            className="flex flex-wrap gap-1 rounded-[var(--radius-control)] bg-muted p-1"
          >
            {PERIOD_OPTIONS.map((option) => {
              const isSelected = activePreset === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => selectPreset(option.key)}
                  className={cn(
                    'min-h-11 cursor-pointer rounded-[var(--radius-control)] px-3 text-xs font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                    isSelected
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-foreground hover:bg-card/60',
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          {customOpen && (
            <Card className="gap-3 p-4">
              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <div className="grid gap-1.5">
                  <Label htmlFor={customFromId}>Dari Tanggal</Label>
                  <Input
                    id={customFromId}
                    type="date"
                    min={MIN_DASHBOARD_DATE}
                    max={todayYmd}
                    value={draftFrom}
                    onChange={(e) => {
                      setDraftFrom(e.target.value);
                      setCustomError(null);
                    }}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={customToId}>Sampai Tanggal</Label>
                  <Input
                    id={customToId}
                    type="date"
                    min={MIN_DASHBOARD_DATE}
                    max={todayYmd}
                    value={draftTo}
                    onChange={(e) => {
                      setDraftTo(e.target.value);
                      setCustomError(null);
                    }}
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setCustomOpen(false);
                      setCustomError(null);
                    }}
                  >
                    Batal
                  </Button>
                  <Button type="button" onClick={applyCustomRange}>
                    Terapkan
                  </Button>
                </div>
              </div>
              {customError && (
                <p role="alert" className="text-[13px] text-destructive">
                  {customError}
                </p>
              )}
            </Card>
          )}
        </div>
      </div>

      {error && (
        <Alert
          variant="warning"
          className="flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{error}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 shrink-0 sm:min-h-9"
            onClick={() => {
              setError(null);
              setRefreshTick((t) => t + 1);
            }}
          >
            Muat ulang
          </Button>
        </Alert>
      )}

      {summary?.ringkasan_stok.stok_menipis && (
        <Alert
          variant="warning"
          className="flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 size-[18px] shrink-0"
              aria-hidden="true"
            />
            <span>
              Stok siap jual menipis (
              {formatKg(summary.ringkasan_stok.saldo_kg)} kg tersisa dari batas
              minimum {formatKg(summary.ringkasan_stok.batas_stok_menipis_kg)}{' '}
              kg).
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            asChild
            className="min-h-11 shrink-0 sm:min-h-9"
          >
            <Link to="/dashboard/inventory?action=masuk">Tambah Stok</Link>
          </Button>
        </Alert>
      )}

      {loading && !summary ? (
        <Card className="flex-row items-center gap-3 p-6 text-sm text-muted-foreground">
          <LoaderCircle
            className="size-5 animate-spin text-primary"
            aria-hidden="true"
          />
          <span>Memuat ringkasan usaha…</span>
        </Card>
      ) : resolvedSummary ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="gap-4 p-5 md:p-6">
              <span className="text-[13px] leading-[1.6] text-muted-foreground">
                Total Kas Masuk
              </span>
              <span className="font-mono text-[26px] leading-[1.3] font-semibold tracking-[-0.04em] text-foreground md:text-2xl">
                {formatRupiah(resolvedSummary.data.penjualan.total_rp)}
              </span>
              <span className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
                {resolvedSummary.data.penjualan.jumlah_selesai.toLocaleString(
                  'id-ID',
                )}{' '}
                transaksi selesai
              </span>
            </Card>

            <Card className="gap-4 p-5 md:p-6">
              <span className="text-[13px] leading-[1.6] text-muted-foreground">
                Ikan Terjual
              </span>
              <span className="font-mono text-[26px] leading-[1.3] font-semibold tracking-[-0.04em] text-foreground md:text-2xl">
                {formatKg(resolvedSummary.data.penjualan.total_berat_kg)} kg
              </span>
              <span className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
                {resolvedSummary.data.penjualan.total_ekor.toLocaleString(
                  'id-ID',
                )}{' '}
                ekor • rata-rata{' '}
                {resolvedSummary.data.penjualan.rata_harga_per_kg_rp > 0
                  ? `${formatRupiah(resolvedSummary.data.penjualan.rata_harga_per_kg_rp)}/kg`
                  : '—'}
              </span>
            </Card>

            <Card className="gap-4 p-5 md:p-6">
              <span className="text-[13px] leading-[1.6] text-muted-foreground">
                Stok Siap Jual Saat Ini
              </span>
              <span className="font-mono text-[26px] leading-[1.3] font-semibold tracking-[-0.04em] text-foreground md:text-2xl">
                {formatKg(resolvedSummary.data.ringkasan_stok.saldo_kg)} kg
              </span>
              <span className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
                {resolvedSummary.data.ringkasan_stok.saldo_ekor.toLocaleString(
                  'id-ID',
                )}{' '}
                ekor hidup di kolam jual
              </span>
            </Card>

            <Card className="gap-4 p-5 md:p-6">
              <span className="text-[13px] leading-[1.6] text-muted-foreground">
                Kematian Ikan (Kerugian)
              </span>
              <span className="font-mono text-[26px] leading-[1.3] font-semibold tracking-[-0.04em] text-kematian-text md:text-xl">
                {formatKg(resolvedSummary.data.kematian.berat_kg)} kg •{' '}
                {resolvedSummary.data.kematian.jumlah_ekor.toLocaleString(
                  'id-ID',
                )}{' '}
                ekor
              </span>
              <span className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
                Estimasi potensi hilang:{' '}
                {formatRupiah(
                  resolvedSummary.data.kematian.estimasi_kerugian_rp,
                )}
              </span>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.7fr_1fr]">
            <CashInflowTrendCard
              total_rp={resolvedSummary.data.penjualan.total_rp}
              periodSubtitle={resolvedSummary.subtitle}
              tanggal_mulai={resolvedSummary.data.periode.tanggal_mulai}
              tanggal_akhir={resolvedSummary.data.periode.tanggal_akhir}
              granularitas_seri={resolvedSummary.data.periode.granularitas_seri}
              series={resolvedSummary.data.penjualan.seri_kas_masuk}
            />

            <div className="grid content-start gap-4">
              <PickupMethodCard
                breakdown={
                  resolvedSummary.data.penjualan.rincian_metode_pengambilan
                }
              />
              <HarvestVsRestockCard
                panen_berat_kg={
                  resolvedSummary.data.panen_vs_stok_masuk.panen_berat_kg
                }
                panen_ekor={resolvedSummary.data.panen_vs_stok_masuk.panen_ekor}
                masuk_berat_kg={
                  resolvedSummary.data.panen_vs_stok_masuk.masuk_berat_kg
                }
                masuk_ekor={resolvedSummary.data.panen_vs_stok_masuk.masuk_ekor}
              />
            </div>
          </div>
        </>
      ) : null}

      {stockForecast && <StockForecastCard forecast={stockForecast} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Button asChild className="w-full justify-center">
          <Link to="/dashboard/transactions?action=create">
            <Plus aria-hidden="true" />
            Catat Transaksi
          </Link>
        </Button>
        <Button variant="outline" asChild className="w-full justify-center">
          <Link to="/dashboard/inventory?action=masuk">
            <Plus aria-hidden="true" />
            Tambah Stok Jual
          </Link>
        </Button>
        <Button variant="outline" asChild className="w-full justify-center">
          <Link to="/dashboard/harvests?action=create">
            <Waves aria-hidden="true" />
            Catat Panen
          </Link>
        </Button>
        {isOutOfStock ? (
          <Button
            type="button"
            variant="outline"
            disabled
            className="w-full justify-center"
          >
            <Fish aria-hidden="true" />
            Catat Ikan Mati
          </Button>
        ) : (
          <Button variant="outline" asChild className="w-full justify-center">
            <Link to="/dashboard/inventory?action=kematian">
              <Fish aria-hidden="true" />
              Catat Ikan Mati
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
