import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Info,
  LoaderCircle,
  Search,
  X,
} from 'lucide-react';
import {
  describeHarvestError,
  fetchHarvests,
  type HarvestPagination,
  type HarvestRecord,
  type HarvestSummary,
} from '@/api/harvest';
import {
  DateRangePopover,
  type DateRangePresetOption,
} from '@/components/date-range-popover';
import {
  DeleteHarvestDialog,
  EditHarvestDialog,
  HarvestForm,
} from '@/components/harvest-dialogs';
import {
  SyntheticDataBadge,
  SyntheticDataNotice,
} from '@/components/synthetic-data-indicator';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useCsvExport } from '@/hooks/use-csv-export';
import {
  buildHarvestRestockNote,
  formatCalendarDate,
  formatDateRangeLabel,
  formatKg,
  getJakartaDateRangePreset,
  getTodayJakartaYmd,
} from '@/lib/format';

const PAGE_LIMIT = 20;

type ActivePreset = 'month' | 'all' | 'today' | '7d' | '30d' | 'custom';

const HARVEST_PRESETS: DateRangePresetOption[] = [
  { key: 'month', label: 'Bulan Ini' },
  { key: 'all', label: 'Semua Tanggal' },
  { key: 'today', label: 'Hari Ini' },
  { key: '7d', label: '7 Hari Terakhir' },
  { key: '30d', label: '30 Hari Terakhir' },
];

function getPresetTriggerLabel(
  preset: ActivePreset,
  dateFrom: string,
  dateTo: string,
): string {
  if (preset === 'month') return 'Bulan Ini';
  if (preset === 'today') return 'Hari Ini';
  if (preset === '7d') return '7 Hari Terakhir';
  if (preset === '30d') return '30 Hari Terakhir';
  return formatDateRangeLabel(dateFrom, dateTo);
}

function getSummarySubtitle(
  preset: ActivePreset,
  dateFrom: string,
  dateTo: string,
  pondLocation: string,
): string {
  const pondSuffix = pondLocation.trim() ? ` (${pondLocation.trim()})` : '';
  if (preset === 'month') return `Total Panen Bulan Ini${pondSuffix}`;
  if (preset === 'today') return `Total Panen Hari Ini${pondSuffix}`;
  if (preset === '7d') return `Total Panen 7 Hari Terakhir${pondSuffix}`;
  if (preset === '30d') return `Total Panen 30 Hari Terakhir${pondSuffix}`;
  if (!dateFrom && !dateTo) return `Total Panen Semua Tanggal${pondSuffix}`;
  return `Total Panen ${formatDateRangeLabel(dateFrom, dateTo)}${pondSuffix}`;
}

function buildHarvestQueryKey(params: {
  dateFrom: string;
  dateTo: string;
  pondFilter: string;
  page: number;
  refreshTick: number;
}): string {
  return JSON.stringify(params);
}

function getHarvestAccessibleContext(harvest: HarvestRecord): string {
  const dateLabel = formatCalendarDate(harvest.tanggal_panen);
  const pond = harvest.kolam.trim();
  const base = pond ? `panen ${dateLabel} ${pond}` : `panen ${dateLabel}`;
  return `${harvest.id_panen} (${base})`;
}

export function HarvestsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialMonthRange = useMemo(
    () => getJakartaDateRangePreset('month'),
    [],
  );

  const [activePreset, setActivePreset] = useState<ActivePreset>('month');
  const [dateFrom, setDateFrom] = useState(initialMonthRange.dateFrom);
  const [dateTo, setDateTo] = useState(initialMonthRange.dateTo);
  const [pondInput, setPondInput] = useState('');
  const [pondFilter, setPondFilter] = useState('');
  const [page, setPage] = useState(1);

  const [harvests, setHarvests] = useState<HarvestRecord[]>([]);
  const [serverHasSynthetic, setServerHasSynthetic] = useState<boolean | null>(
    null,
  );
  const [summary, setSummary] = useState<HarvestSummary>({
    total_berat_kg: 0,
    total_ekor: 0,
  });
  const [pagination, setPagination] = useState<HarvestPagination>({
    halaman: 1,
    batas: PAGE_LIMIT,
    total: 0,
    total_halaman: 1,
  });
  const [listError, setListError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [resolvedQueryKey, setResolvedQueryKey] = useState('');

  const [editingHarvest, setEditingHarvest] = useState<HarvestRecord | null>(
    null,
  );
  const [deletingHarvest, setDeletingHarvest] = useState<HarvestRecord | null>(
    null,
  );
  const { downloading: exportingCsv, exportCsv } = useCsvExport();

  const createDateInputRef = useRef<HTMLInputElement>(null);
  const historyHeadingRef = useRef<HTMLHeadingElement>(null);
  const fetchController = useRef<AbortController | null>(null);
  const skipFetchKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (searchParams.get('action') === 'create') {
      createDateInputRef.current?.scrollIntoView?.({ block: 'center' });
      createDateInputRef.current?.focus();
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const normalized = pondInput.trim();
      if (normalized !== pondFilter) {
        setPondFilter(normalized);
        setPage(1);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
    };
  }, [pondFilter, pondInput]);

  const queryKey = useMemo(
    () =>
      buildHarvestQueryKey({
        dateFrom,
        dateTo,
        pondFilter,
        page,
        refreshTick,
      }),
    [dateFrom, dateTo, page, pondFilter, refreshTick],
  );

  useEffect(() => {
    const shouldSkip = skipFetchKeyRef.current === queryKey;
    skipFetchKeyRef.current = null;
    if (shouldSkip) {
      return;
    }

    fetchController.current?.abort();
    const controller = new AbortController();
    fetchController.current = controller;

    void fetchHarvests(
      {
        ...(dateFrom ? { tanggal_mulai: dateFrom } : {}),
        ...(dateTo ? { tanggal_akhir: dateTo } : {}),
        ...(pondFilter ? { kolam: pondFilter } : {}),
        halaman: page,
        batas: PAGE_LIMIT,
      },
      controller.signal,
    ).then(
      (data) => {
        if (controller.signal.aborted) return;
        setHarvests(data.panen);
        setServerHasSynthetic(data.mengandung_data_contoh ?? null);
        setSummary(data.ringkasan);
        setPagination(data.paginasi);
        const effectiveKey = buildHarvestQueryKey({
          dateFrom,
          dateTo,
          pondFilter,
          page: data.paginasi.halaman,
          refreshTick,
        });
        if (data.paginasi.halaman !== page) {
          skipFetchKeyRef.current = effectiveKey;
          setPage(data.paginasi.halaman);
        }
        setListError(null);
        setResolvedQueryKey(effectiveKey);
      },
      (failure) => {
        if (controller.signal.aborted) return;
        setListError(describeHarvestError(failure).message);
        setResolvedQueryKey(queryKey);
      },
    );

    return () => {
      controller.abort();
    };
  }, [dateFrom, dateTo, page, pondFilter, queryKey, refreshTick]);

  const loading = resolvedQueryKey !== queryKey;
  const hasSyntheticHarvests = useMemo(
    () =>
      serverHasSynthetic ??
      harvests.some((harvest) => harvest.sumber_data === 'sintetis'),
    [harvests, serverHasSynthetic],
  );

  function openRestockShortcut(harvest: HarvestRecord) {
    const params = new URLSearchParams({
      action: 'masuk',
      idReferensi: harvest.id_panen,
      notes: buildHarvestRestockNote(harvest),
      harvestWeight: harvest.berat_kg.toFixed(2),
      harvestFish: String(harvest.jumlah_ekor),
    });
    navigate(`/dashboard/inventory?${params.toString()}`, {
      state: { returnTo: '/dashboard/harvests' },
    });
  }

  const triggerLabel = getPresetTriggerLabel(activePreset, dateFrom, dateTo);
  const summarySubtitle = getSummarySubtitle(
    activePreset,
    dateFrom,
    dateTo,
    pondFilter,
  );

  return (
    <div className="grid gap-6">
      <div className="grid gap-5">
        <div className="grid gap-2">
          <h1 className="text-2xl leading-tight font-semibold tracking-[-0.02em] md:text-[28px]">
            Catatan panen
          </h1>
          <p className="text-sm leading-[1.6] text-muted-foreground">
            Buku log operasional kolam, terpisah dari stok siap jual.
          </p>
        </div>

        <Alert variant="info">
          <Info className="mt-0.5 size-[18px] shrink-0" aria-hidden="true" />
          <span>
            Catatan panen tidak otomatis menambah stok siap jual. Setelah ikan
            disortir, gunakan <strong>Buka Form Stok Jual</strong> untuk
            memasukkan jumlah yang layak jual.
          </span>
        </Alert>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        <Card className="gap-4 p-5 md:p-6">
          <h2
            id="create-harvest-heading"
            className="text-lg leading-[1.35] font-semibold tracking-[-0.02em]"
          >
            Catat Panen Baru
          </h2>
          <HarvestForm
            formHeadingId="create-harvest-heading"
            submitLabel="Simpan Catatan Panen"
            helperText="Catatan tersimpan tanpa perubahan stok."
            dateInputRef={createDateInputRef}
            onSuccess={() => {
              setPage(1);
              setRefreshTick((t) => t + 1);
            }}
          />
        </Card>

        <section className="grid min-w-0 gap-4">
          <Card className="gap-4 p-5 md:p-6">
            <div className="grid gap-1">
              <h2
                ref={historyHeadingRef}
                tabIndex={-1}
                id="harvest-history-heading"
                className="text-lg leading-[1.35] font-semibold tracking-[-0.02em] outline-none"
              >
                Riwayat Panen
              </h2>
              <p className="font-mono text-2xl font-semibold tracking-[-0.02em] text-foreground">
                {summary.total_ekor.toLocaleString('id-ID')} ekor •{' '}
                {formatKg(summary.total_berat_kg)} kg
              </p>
              <p className="text-[13px] leading-[1.6] text-muted-foreground">
                {summarySubtitle}
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div
                role="search"
                aria-label="Filter riwayat panen"
                className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-[auto_minmax(0,1fr)]"
              >
                <DateRangePopover
                  id="harvest-date-range-popover"
                  triggerLabel={triggerLabel}
                  ariaLabel="Pilih rentang tanggal panen"
                  dateFrom={dateFrom}
                  dateTo={dateTo}
                  activePresetKey={activePreset}
                  presets={HARVEST_PRESETS}
                  maxDate={getTodayJakartaYmd()}
                  triggerClassName="w-full justify-center sm:w-auto"
                  onApplyPreset={(preset, range) => {
                    setDateFrom(range.dateFrom);
                    setDateTo(range.dateTo);
                    setActivePreset(preset);
                    setPage(1);
                  }}
                  onApplyCustomRange={(range) => {
                    setDateFrom(range.dateFrom);
                    setDateTo(range.dateTo);
                    setActivePreset(
                      !range.dateFrom && !range.dateTo ? 'all' : 'custom',
                    );
                    setPage(1);
                  }}
                />

                <div className="relative flex items-center">
                  <Search
                    className="pointer-events-none absolute left-3 size-[18px] text-muted-foreground"
                    aria-hidden="true"
                  />
                  <label htmlFor="harvest-pond-filter" className="sr-only">
                    Filter lokasi kolam
                  </label>
                  <Input
                    id="harvest-pond-filter"
                    type="text"
                    value={pondInput}
                    maxLength={120}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="Cari lokasi kolam…"
                    className="pr-12 pl-9"
                    onChange={(e) => setPondInput(e.target.value)}
                  />
                  {pondInput && (
                    <button
                      type="button"
                      aria-label="Hapus filter kolam"
                      onClick={() => {
                        setPondInput('');
                        setPondFilter('');
                        setPage(1);
                      }}
                      className="absolute right-1 inline-flex size-11 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                disabled={exportingCsv !== null}
                aria-label="Unduh CSV riwayat panen"
                onClick={() => {
                  void exportCsv('harvests', {
                    ...(dateFrom ? { tanggal_mulai: dateFrom } : {}),
                    ...(dateTo ? { tanggal_akhir: dateTo } : {}),
                    ...(pondFilter ? { kolam: pondFilter } : {}),
                  });
                }}
                className="w-full justify-center sm:w-auto"
              >
                {exportingCsv === 'harvests' ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : (
                  <Download aria-hidden="true" />
                )}
                CSV
              </Button>
            </div>
          </Card>

          {loading ? (
            <Card className="flex-row items-center gap-3 p-6 text-sm text-muted-foreground">
              <LoaderCircle
                className="size-5 animate-spin text-primary"
                aria-hidden="true"
              />
              Memuat riwayat panen…
            </Card>
          ) : listError ? (
            <Alert variant="warning" className="items-center justify-between">
              <span>{listError}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 sm:min-h-9"
                onClick={() => {
                  setListError(null);
                  setRefreshTick((t) => t + 1);
                }}
              >
                Muat ulang
              </Button>
            </Alert>
          ) : harvests.length === 0 ? (
            <Card className="items-center py-10 text-center">
              <p className="text-sm font-medium text-foreground">
                Belum ada catatan panen
              </p>
              <p className="text-[13px] text-muted-foreground">
                {pondFilter || dateFrom || dateTo
                  ? 'Tidak ada catatan panen yang sesuai dengan filter periode atau kolam.'
                  : 'Isi formulir Catat Panen Baru untuk mencatat panen kolam.'}
              </p>
            </Card>
          ) : (
            <>
              {hasSyntheticHarvests && (
                <SyntheticDataNotice description="Daftar catatan panen di bawah memuat data contoh (sintetis), bukan catatan asli UMKM." />
              )}

              <div
                tabIndex={0}
                role="region"
                aria-labelledby="harvest-history-heading"
                className="hidden overflow-x-auto rounded-[var(--radius-card)] border border-border bg-card focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none lg:block"
              >
                <table className="w-full border-collapse text-left text-xs">
                  <caption className="sr-only">
                    Daftar riwayat panen kolam
                  </caption>
                  <thead className="bg-muted text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-3 py-3 font-medium">
                        ID
                      </th>
                      <th scope="col" className="px-3 py-3 font-medium">
                        Tanggal
                      </th>
                      <th scope="col" className="px-3 py-3 font-medium">
                        Kolam
                      </th>
                      <th scope="col" className="px-3 py-3 font-medium">
                        Jumlah
                      </th>
                      <th scope="col" className="px-3 py-3 font-medium">
                        Berat
                      </th>
                      <th scope="col" className="px-3 py-3 font-medium">
                        Catatan
                      </th>
                      <th scope="col" className="px-3 py-3 font-medium">
                        Tindakan
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-foreground">
                    {harvests.map((harvest) => {
                      const contextLabel = getHarvestAccessibleContext(harvest);
                      return (
                        <tr key={harvest.id} className="align-top">
                          <td className="px-3 py-3 font-mono whitespace-nowrap">
                            <div className="grid gap-1">
                              <span>{harvest.id_panen}</span>
                              <SyntheticDataBadge
                                sumberData={harvest.sumber_data}
                              />
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono whitespace-nowrap">
                            {formatCalendarDate(harvest.tanggal_panen)}
                          </td>
                          <td className="px-3 py-3 text-[13px]">
                            {harvest.kolam || '—'}
                          </td>
                          <td className="px-3 py-3 font-mono whitespace-nowrap">
                            {harvest.jumlah_ekor} ekor
                          </td>
                          <td className="px-3 py-3 font-mono whitespace-nowrap">
                            {formatKg(harvest.berat_kg)} kg
                          </td>
                          <td className="px-3 py-3 leading-[1.6] [overflow-wrap:anywhere]">
                            {harvest.catatan || '—'}
                          </td>
                          <td className="px-3 py-3">
                            <div className="grid min-w-[168px] gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                className="min-h-12 w-full justify-center px-2 py-0 text-[11px]"
                                onClick={() => openRestockShortcut(harvest)}
                              >
                                Buka Form Stok Jual{' '}
                                <span className="sr-only">
                                  untuk {contextLabel}
                                </span>
                                <ArrowUpRight aria-hidden="true" />
                              </Button>
                              <div className="grid grid-cols-2 gap-1">
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="min-h-12 px-2 py-0 text-[11px]"
                                  onClick={() => setEditingHarvest(harvest)}
                                >
                                  Edit{' '}
                                  <span className="sr-only">
                                    {contextLabel}
                                  </span>
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="min-h-12 px-2 py-0 text-[11px] text-destructive hover:text-destructive"
                                  onClick={() => setDeletingHarvest(harvest)}
                                >
                                  Hapus{' '}
                                  <span className="sr-only">
                                    {contextLabel}
                                  </span>
                                </Button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="divide-y divide-border overflow-hidden rounded-[var(--radius-card)] border border-border bg-card lg:hidden">
                {harvests.map((harvest) => {
                  const contextLabel = getHarvestAccessibleContext(harvest);
                  return (
                    <div key={harvest.id} className="grid gap-3 p-3">
                      <div className="grid gap-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-mono text-xs text-foreground">
                            {harvest.id_panen} •{' '}
                            {formatCalendarDate(harvest.tanggal_panen)}
                          </p>
                          <SyntheticDataBadge
                            sumberData={harvest.sumber_data}
                          />
                        </div>
                        <p className="text-[13px] text-foreground">
                          {harvest.kolam || '—'}
                        </p>
                        <p className="font-mono text-xs text-foreground">
                          {harvest.jumlah_ekor} ekor
                        </p>
                        <p className="font-mono text-xs text-foreground">
                          {formatKg(harvest.berat_kg)} kg
                        </p>
                        {harvest.catatan && (
                          <p className="text-xs leading-[1.6] [overflow-wrap:anywhere] text-foreground">
                            {harvest.catatan}
                          </p>
                        )}
                      </div>

                      <div className="grid gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-12 w-full justify-center px-2 py-0 text-[11px]"
                          onClick={() => openRestockShortcut(harvest)}
                        >
                          Buka Form Stok Jual{' '}
                          <span className="sr-only">untuk {contextLabel}</span>
                          <ArrowUpRight aria-hidden="true" />
                        </Button>
                        <div className="grid grid-cols-2 gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-12 px-2 py-0 text-[11px]"
                            onClick={() => setEditingHarvest(harvest)}
                          >
                            Edit <span className="sr-only">{contextLabel}</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-12 px-2 py-0 text-[11px] text-destructive hover:text-destructive"
                            onClick={() => setDeletingHarvest(harvest)}
                          >
                            Hapus{' '}
                            <span className="sr-only">{contextLabel}</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {pagination.total_halaman > 1 && (
                <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
                  <p className="font-mono text-xs text-muted-foreground">
                    Halaman {pagination.halaman} dari {pagination.total_halaman}{' '}
                    ({pagination.total} catatan)
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11 sm:min-h-9"
                      disabled={pagination.halaman <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft aria-hidden="true" />
                      Sebelumnya
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11 sm:min-h-9"
                      disabled={pagination.halaman >= pagination.total_halaman}
                      onClick={() =>
                        setPage((p) =>
                          Math.min(pagination.total_halaman, p + 1),
                        )
                      }
                    >
                      Berikutnya
                      <ChevronRight aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}

          <p className="text-[13px] leading-[1.6] text-muted-foreground">
            Form stok hanya mengisi catatan asal panen. Berat dan jumlah ikan
            tetap Anda konfirmasi.
          </p>
        </section>
      </div>

      <EditHarvestDialog
        harvest={editingHarvest}
        onClose={() => setEditingHarvest(null)}
        onSuccess={() => {
          setEditingHarvest(null);
          setRefreshTick((t) => t + 1);
        }}
      />

      <DeleteHarvestDialog
        harvest={deletingHarvest}
        onClose={() => setDeletingHarvest(null)}
        onDeleted={() => {
          setDeletingHarvest(null);
          if (harvests.length === 1 && page > 1) {
            setPage((p) => Math.max(1, p - 1));
          }
          setRefreshTick((t) => t + 1);
          window.requestAnimationFrame(() => {
            historyHeadingRef.current?.focus();
          });
        }}
      />
    </div>
  );
}
