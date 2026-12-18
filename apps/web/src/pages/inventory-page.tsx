import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Fish,
  Info,
  LoaderCircle,
  Plus,
  Scale,
} from 'lucide-react';
import {
  describeInventoryError,
  fetchInventoryMovements,
  type InventoryMovement,
  type InventoryReason,
  type ManualMovementReason,
  type MovementPagination,
  type RecordMovementResult,
} from '@/api/inventory';
import { DateRangePopover } from '@/components/date-range-popover';
import {
  InventoryDialog,
  type HarvestRestockContext,
} from '@/components/inventory-dialog';
import {
  SyntheticDataBadge,
  SyntheticDataNotice,
} from '@/components/synthetic-data-indicator';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAdminProduct } from '@/hooks/use-admin-product';
import { useCsvExport } from '@/hooks/use-csv-export';
import {
  formatActualAverage,
  formatDateRangeLabel,
  formatKg,
  formatMovementTimestamp,
  formatSignedFish,
  formatSignedKg,
} from '@/lib/format';

const REASON_META: Record<InventoryReason, { label: string }> = {
  masuk: { label: 'Masuk' },
  terjual: { label: 'Terjual' },
  kematian: { label: 'Kematian' },
  koreksi: { label: 'Koreksi' },
  batal_transaksi: { label: 'Batal Transaksi' },
};

const FILTER_REASON_OPTIONS: { value: '' | InventoryReason; label: string }[] =
  [
    { value: '', label: 'Semua Jenis' },
    { value: 'masuk', label: 'Masuk' },
    { value: 'kematian', label: 'Kematian' },
    { value: 'koreksi', label: 'Koreksi' },
    { value: 'terjual', label: 'Terjual' },
    { value: 'batal_transaksi', label: 'Batal Transaksi' },
  ];

const PAGE_LIMIT = 20;

function isManualReason(value: string | null): value is ManualMovementReason {
  return value === 'masuk' || value === 'kematian' || value === 'koreksi';
}

export function InventoryPage() {
  const {
    product,
    loading: productLoading,
    error: productError,
    reload: reloadProduct,
    setProduct,
  } = useAdminProduct();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [reasonFilter, setReasonFilter] = useState<'' | InventoryReason>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [page, setPage] = useState(1);

  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [serverHasSynthetic, setServerHasSynthetic] = useState<boolean | null>(
    null,
  );
  const [pagination, setPagination] = useState<MovementPagination>({
    halaman: 1,
    batas: PAGE_LIMIT,
    total: 0,
    total_halaman: 1,
  });
  const [ledgerError, setLedgerError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [resolvedQueryKey, setResolvedQueryKey] = useState('');

  const [localDialogMode, setLocalDialogMode] =
    useState<ManualMovementReason | null>(null);
  const [dialogSessionKey, setDialogSessionKey] = useState(0);
  const { downloading: exportingCsv, exportCsv } = useCsvExport();
  const ledgerController = useRef<AbortController | null>(null);
  const skipFetchKeyRef = useRef<string | null>(null);

  const returnTo =
    (location.state as { returnTo?: unknown } | null)?.returnTo ===
    '/dashboard/harvests'
      ? '/dashboard/harvests'
      : null;

  const isOutOfStock =
    !product || product.saldo_kg <= 0 || product.saldo_ekor <= 0;
  const actionParam = searchParams.get('action');
  const urlAction =
    isManualReason(actionParam) && !(actionParam === 'kematian' && isOutOfStock)
      ? actionParam
      : null;
  const activeDialogMode = urlAction ?? localDialogMode;

  const urlInitialNotes =
    urlAction === 'masuk'
      ? (searchParams.get('notes')?.trim().slice(0, 500) ?? undefined)
      : undefined;
  const urlInitialReferenceId =
    urlAction === 'masuk'
      ? (searchParams.get('idReferensi')?.trim().slice(0, 64) ?? undefined)
      : undefined;
  const urlHarvestContext = useMemo<HarvestRestockContext | null>(() => {
    if (urlAction !== 'masuk') return null;
    const rawWeight = Number(searchParams.get('harvestWeight'));
    const rawFish = Number(searchParams.get('harvestFish'));
    if (
      !Number.isFinite(rawWeight) ||
      rawWeight <= 0 ||
      rawWeight > 99999999.99 ||
      !Number.isInteger(rawFish) ||
      rawFish <= 0 ||
      rawFish > 2147483647
    ) {
      return null;
    }
    return {
      weightKg: Math.round(rawWeight * 100) / 100,
      fishCount: rawFish,
    };
  }, [searchParams, urlAction]);

  const openActionDialog = useCallback((mode: ManualMovementReason) => {
    setLocalDialogMode(mode);
    setDialogSessionKey((key) => key + 1);
  }, []);

  const clearActionSearchParams = useCallback(() => {
    if (
      searchParams.has('action') ||
      searchParams.has('idReferensi') ||
      searchParams.has('notes') ||
      searchParams.has('harvestWeight') ||
      searchParams.has('harvestFish')
    ) {
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      next.delete('idReferensi');
      next.delete('notes');
      next.delete('harvestWeight');
      next.delete('harvestFish');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const closeActionDialog = useCallback(() => {
    setLocalDialogMode(null);
    if (returnTo) {
      navigate(returnTo, { replace: true });
      return;
    }
    clearActionSearchParams();
  }, [clearActionSearchParams, navigate, returnTo]);

  const handleMovementSuccess = useCallback(
    (result: RecordMovementResult) => {
      setProduct(result.produk);
      setLocalDialogMode(null);
      clearActionSearchParams();
      setPage(1);
      setRefreshTick((tick) => tick + 1);
    },
    [clearActionSearchParams, setProduct],
  );

  const productId = product?.id ?? '';
  const queryKey = useMemo(
    () =>
      JSON.stringify({
        productId,
        reasonFilter,
        dateFrom,
        dateTo,
        page,
        refreshTick,
      }),
    [dateFrom, dateTo, page, productId, reasonFilter, refreshTick],
  );

  useEffect(() => {
    if (!productId) {
      return;
    }

    const shouldSkip = skipFetchKeyRef.current === queryKey;
    skipFetchKeyRef.current = null;
    if (shouldSkip) {
      return;
    }

    ledgerController.current?.abort();
    const controller = new AbortController();
    ledgerController.current = controller;

    void fetchInventoryMovements(
      {
        ...(reasonFilter ? { jenis: reasonFilter } : {}),
        ...(dateFrom ? { tanggal_mulai: dateFrom } : {}),
        ...(dateTo ? { tanggal_akhir: dateTo } : {}),
        halaman: page,
        batas: PAGE_LIMIT,
      },
      controller.signal,
    ).then(
      (data) => {
        if (controller.signal.aborted) return;
        setMovements(data.mutasi_stok);
        setServerHasSynthetic(data.mengandung_data_contoh ?? null);
        setPagination(data.paginasi);
        const effectiveKey = JSON.stringify({
          productId,
          reasonFilter,
          dateFrom,
          dateTo,
          page: data.paginasi.halaman,
          refreshTick,
        });
        if (data.paginasi.halaman !== page) {
          skipFetchKeyRef.current = effectiveKey;
          setPage(data.paginasi.halaman);
        }
        setLedgerError(null);
        setResolvedQueryKey(effectiveKey);
      },
      (failure) => {
        if (controller.signal.aborted) return;
        setLedgerError(describeInventoryError(failure).message);
        setResolvedQueryKey(queryKey);
      },
    );

    return () => {
      controller.abort();
    };
  }, [dateFrom, dateTo, page, productId, queryKey, reasonFilter, refreshTick]);

  const ledgerLoading = Boolean(productId) && resolvedQueryKey !== queryKey;
  const hasSyntheticMovements = useMemo(
    () =>
      serverHasSynthetic ??
      movements.some((movement) => movement.sumber_data === 'sintetis'),
    [movements, serverHasSynthetic],
  );

  const actualAverage = useMemo(() => {
    if (!product) return null;
    return formatActualAverage(product.saldo_kg, product.saldo_ekor);
  }, [product]);

  if (productLoading && !product) {
    return (
      <div className="flex items-center gap-3 py-12 text-sm text-muted-foreground">
        <LoaderCircle
          className="size-5 animate-spin text-primary"
          aria-hidden="true"
        />
        Memuat data stok siap jual…
      </div>
    );
  }

  if (productError && !product) {
    return (
      <Alert variant="warning" className="items-center justify-between">
        <span>{productError}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 sm:min-h-9"
          onClick={() => {
            void reloadProduct();
          }}
        >
          Coba lagi
        </Button>
      </Alert>
    );
  }

  if (!product) {
    return null;
  }

  const isLowStock = product.saldo_kg <= product.batas_stok_menipis_kg;
  const dateRangeLabel = formatDateRangeLabel(dateFrom, dateTo);
  const referenceAvgLabel = `Acuan produk: ~${product.rata_ikan_per_kg.toLocaleString(
    'id-ID',
    {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2,
    },
  )} ekor/kg`;

  return (
    <div className="grid gap-6">
      <div className="grid gap-5">
        <div className="grid gap-2">
          <h1 className="text-2xl leading-tight font-semibold tracking-[-0.02em] md:text-[28px]">
            Stok siap jual
          </h1>
          <p className="text-sm leading-[1.6] text-muted-foreground">
            Saldo berat dan jumlah ikan diperbarui dari setiap mutasi.
          </p>
        </div>

        {isLowStock && (
          <Alert variant="warning">
            <AlertTriangle
              className="mt-0.5 size-[18px] shrink-0"
              aria-hidden="true"
            />
            <span>
              Stok siap jual menipis ({formatKg(product.saldo_kg)} kg dari batas
              minimal {formatKg(product.batas_stok_menipis_kg)} kg). Segera
              lakukan sortir panen dan tambah stok jual.
            </span>
          </Alert>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="gap-4 p-5 md:p-6">
            <span className="text-[13px] leading-[1.6] text-muted-foreground">
              Berat Siap Jual
            </span>
            <span className="font-mono text-[26px] leading-[1.3] font-semibold tracking-[-0.04em] md:text-2xl">
              {formatKg(product.saldo_kg)} kg
            </span>
            <span className="text-[13px] leading-[1.6] text-muted-foreground">
              Berat tersedia saat ini
            </span>
          </Card>

          <Card className="gap-4 p-5 md:p-6">
            <span className="text-[13px] leading-[1.6] text-muted-foreground">
              Jumlah Ikan Hidup
            </span>
            <span className="font-mono text-[26px] leading-[1.3] font-semibold tracking-[-0.04em] md:text-2xl">
              {product.saldo_ekor} ekor
            </span>
            <span className="text-[13px] leading-[1.6] text-muted-foreground">
              Ikan di kolam penampungan
            </span>
          </Card>

          <Card className="gap-4 p-5 md:p-6">
            <span className="text-[13px] leading-[1.6] text-muted-foreground">
              Rata-rata Aktual
            </span>
            <span className="font-mono text-[26px] leading-[1.3] font-semibold tracking-[-0.04em] md:text-2xl">
              {actualAverage ? actualAverage.kgPerFish : '— kg/ekor'}
            </span>
            <span className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
              {actualAverage ? actualAverage.fishPerKg : referenceAvgLabel}
            </span>
          </Card>
        </div>
      </div>

      <div className="grid gap-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Button
            type="button"
            variant="default"
            onClick={() => openActionDialog('masuk')}
          >
            <Plus aria-hidden="true" />
            Tambah Stok Jual
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isOutOfStock}
            onClick={() => openActionDialog('kematian')}
          >
            <Fish aria-hidden="true" />
            Catat Ikan Mati
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => openActionDialog('koreksi')}
          >
            <Scale aria-hidden="true" />
            Koreksi Stok
          </Button>
        </div>

        <Alert variant="info">
          <Info className="mt-0.5 size-[18px] shrink-0" aria-hidden="true" />
          <span>
            Berat dan jumlah ikan tidak boleh kurang dari nol. Riwayat mutasi
            tersimpan permanen.
          </span>
        </Alert>
      </div>

      <section aria-labelledby="ledger-heading" className="grid gap-4">
        <h2
          id="ledger-heading"
          className="text-lg leading-[1.35] font-semibold tracking-[-0.02em]"
        >
          Riwayat Mutasi Stok
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="relative">
            <label htmlFor="filter-reason" className="sr-only">
              Filter alasan mutasi
            </label>
            <select
              id="filter-reason"
              value={reasonFilter}
              onChange={(e) => {
                setReasonFilter(e.target.value as '' | InventoryReason);
                setPage(1);
              }}
              className="min-h-12 w-full cursor-pointer appearance-none rounded-[var(--radius-control)] border border-input bg-card pr-10 pl-4 text-sm font-medium text-foreground transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {FILTER_REASON_OPTIONS.map((option) => (
                <option key={option.value || 'all'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute top-1/2 right-3.5 size-[18px] -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
          </div>

          <DateRangePopover
            id="date-range-popover"
            triggerLabel={dateRangeLabel}
            ariaLabel="Pilih rentang tanggal mutasi"
            dateFrom={dateFrom}
            dateTo={dateTo}
            onApplyPreset={(_preset, range) => {
              setDateFrom(range.dateFrom);
              setDateTo(range.dateTo);
              setPage(1);
            }}
            onApplyCustomRange={(range) => {
              setDateFrom(range.dateFrom);
              setDateTo(range.dateTo);
              setPage(1);
            }}
          />

          <Button
            type="button"
            variant="outline"
            disabled={exportingCsv !== null}
            onClick={() => {
              void exportCsv('inventory-movements', {
                ...(reasonFilter ? { jenis: reasonFilter } : {}),
                ...(dateFrom ? { tanggal_mulai: dateFrom } : {}),
                ...(dateTo ? { tanggal_akhir: dateTo } : {}),
              });
            }}
            className="w-full justify-center"
          >
            {exportingCsv === 'inventory-movements' ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Download aria-hidden="true" />
            )}
            Unduh CSV
          </Button>
        </div>

        {ledgerLoading ? (
          <Card className="flex-row items-center gap-3 p-6 text-sm text-muted-foreground">
            <LoaderCircle
              className="size-5 animate-spin text-primary"
              aria-hidden="true"
            />
            Memuat riwayat mutasi stok…
          </Card>
        ) : ledgerError ? (
          <Alert variant="warning" className="items-center justify-between">
            <span>{ledgerError}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11 sm:min-h-9"
              onClick={() => {
                setLedgerError(null);
                setRefreshTick((tick) => tick + 1);
              }}
            >
              Muat ulang
            </Button>
          </Alert>
        ) : movements.length === 0 ? (
          <Card className="items-center py-10 text-center">
            <p className="text-sm font-medium text-foreground">
              Belum ada riwayat mutasi stok
            </p>
            <p className="text-[13px] text-muted-foreground">
              {reasonFilter || dateFrom || dateTo
                ? 'Tidak ada mutasi yang sesuai dengan filter yang dipilih.'
                : 'Klik Tambah Stok Jual untuk mulai mencatat stok siap jual.'}
            </p>
          </Card>
        ) : (
          <>
            {hasSyntheticMovements && (
              <SyntheticDataNotice description="Riwayat mutasi stok di bawah memuat data contoh (sintetis), bukan catatan asli UMKM." />
            )}

            <div
              tabIndex={0}
              role="region"
              aria-labelledby="ledger-heading"
              className="hidden overflow-x-auto rounded-[var(--radius-card)] border border-border bg-card focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none lg:block"
            >
              <table className="w-full border-collapse text-left text-xs">
                <caption className="sr-only">
                  Riwayat mutasi stok siap jual
                </caption>
                <thead className="bg-muted text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-4 font-medium">
                      ID
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Waktu
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Jenis Mutasi
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Perubahan Berat
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Perubahan Ikan
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Saldo Akhir
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Referensi &amp; Keterangan
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Admin
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-foreground">
                  {movements.map((movement) => {
                    const meta = REASON_META[movement.jenis];
                    return (
                      <tr key={movement.id}>
                        <td className="px-4 py-5 font-mono whitespace-nowrap">
                          <div className="grid gap-1">
                            <span>{movement.id_mutasi}</span>
                            <SyntheticDataBadge
                              sumberData={movement.sumber_data}
                            />
                          </div>
                        </td>
                        <td className="px-4 py-5 font-mono whitespace-nowrap">
                          {formatMovementTimestamp(movement.waktu)}
                        </td>
                        <td className="px-4 py-5 whitespace-nowrap">
                          {meta.label}
                        </td>
                        <td className="px-4 py-5 font-mono whitespace-nowrap">
                          {formatSignedKg(movement.perubahan_kg)}
                        </td>
                        <td className="px-4 py-5 font-mono whitespace-nowrap">
                          {formatSignedFish(movement.perubahan_ekor)}
                        </td>
                        <td className="px-4 py-5 font-mono whitespace-nowrap">
                          {formatKg(movement.saldo_kg)} kg •{' '}
                          {movement.saldo_ekor} ekor
                        </td>
                        <td className="px-4 py-5 [overflow-wrap:anywhere]">
                          <div className="grid gap-1">
                            {movement.id_referensi && (
                              <span className="font-mono text-[11px] font-medium text-foreground">
                                {movement.id_referensi}
                              </span>
                            )}
                            <span className="text-muted-foreground">
                              {movement.keterangan ||
                                (movement.id_referensi ? '' : '—')}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-5 whitespace-nowrap">
                          {movement.admin}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="grid gap-3 lg:hidden">
              {movements.map((movement) => {
                const meta = REASON_META[movement.jenis];
                return (
                  <div
                    key={movement.id}
                    className="grid gap-2 rounded-[var(--radius-control)] border border-border bg-card p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="text-sm font-medium [overflow-wrap:anywhere] text-foreground">
                        <span className="font-mono">{movement.id_mutasi}</span>{' '}
                        • {meta.label}
                        {movement.id_referensi
                          ? ` (${movement.id_referensi})`
                          : ''}
                        {movement.keterangan ? ` • ${movement.keterangan}` : ''}
                      </p>
                      <SyntheticDataBadge sumberData={movement.sumber_data} />
                    </div>
                    <p className="font-mono text-[13px] text-foreground">
                      {formatSignedKg(movement.perubahan_kg)} •{' '}
                      {formatSignedFish(movement.perubahan_ekor)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatMovementTimestamp(movement.waktu)} • Saldo{' '}
                      {formatKg(movement.saldo_kg)} kg • {movement.saldo_ekor}{' '}
                      ekor • {movement.admin}
                    </p>
                  </div>
                );
              })}
            </div>

            {pagination.total_halaman > 1 && (
              <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
                <p className="font-mono text-xs text-muted-foreground">
                  Halaman {pagination.halaman} dari {pagination.total_halaman} (
                  {pagination.total} mutasi)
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
                      setPage((p) => Math.min(pagination.total_halaman, p + 1))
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
      </section>

      <InventoryDialog
        open={activeDialogMode !== null}
        mode={activeDialogMode}
        sessionKey={dialogSessionKey}
        product={product}
        initialNotes={urlInitialNotes}
        initialReferenceId={urlInitialReferenceId}
        harvestContext={urlHarvestContext}
        onClose={closeActionDialog}
        onSuccess={handleMovementSuccess}
        onConflict={() => {
          void reloadProduct();
        }}
      />
    </div>
  );
}
