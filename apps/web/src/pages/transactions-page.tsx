import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  Info,
  LoaderCircle,
  Plus,
  Receipt,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  ManualMovementReason,
  RecordMovementResult,
} from '@/api/inventory';
import {
  describeTransactionError,
  fetchTransactions,
  type PickupMethod,
  type SaveTransactionResult,
  type TransactionPagination,
  type TransactionRecord,
  type TransactionStatus,
  type TransactionSummary,
} from '@/api/transaction';
import {
  DateRangePopover,
  type DateRangePresetOption,
} from '@/components/date-range-popover';
import { InventoryDialog } from '@/components/inventory-dialog';
import {
  SyntheticDataBadge,
  SyntheticDataNotice,
} from '@/components/synthetic-data-indicator';
import {
  VoidTransactionDialog,
  WhatsappReceiptDialog,
} from '@/components/transaction-dialogs';
import {
  TransactionForm,
  type TransactionFormHandle,
} from '@/components/transaction-form';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAdminProduct } from '@/hooks/use-admin-product';
import { useCsvExport } from '@/hooks/use-csv-export';
import {
  buildWhatsappTransactionReceipt,
  formatCalendarDate,
  formatDateRangeLabel,
  formatKg,
  formatRupiah,
  getJakartaDateRangePreset,
  getTodayJakartaYmd,
  PICKUP_METHOD_LABELS,
  PICKUP_METHOD_OPTIONS,
} from '@/lib/format';
import { cn } from '@/lib/utils';

const PAGE_LIMIT = 20;

type ActivePreset = 'month' | 'all' | 'today' | '7d' | '30d' | 'custom';

const TRANSACTION_PRESETS: DateRangePresetOption[] = [
  { key: '7d', label: '7 Hari Terakhir' },
  { key: 'today', label: 'Hari Ini' },
  { key: '30d', label: '30 Hari Terakhir' },
  { key: 'month', label: 'Bulan Ini' },
  { key: 'all', label: 'Semua Tanggal' },
];

const STATUS_FILTER_OPTIONS: {
  value: '' | TransactionStatus;
  label: string;
}[] = [
  { value: '', label: 'Semua Status' },
  { value: 'selesai', label: 'Selesai' },
  { value: 'dibatalkan', label: 'Dibatalkan' },
];

function buildTransactionQueryKey(params: {
  dateFrom: string;
  dateTo: string;
  pickupFilter: '' | PickupMethod;
  statusFilter: '' | TransactionStatus;
  page: number;
  refreshTick: number;
}): string {
  return JSON.stringify(params);
}

function getPresetTriggerLabel(
  preset: ActivePreset,
  dateFrom: string,
  dateTo: string,
): string {
  if (preset === '7d') return '7 Hari Terakhir';
  if (preset === 'today') return 'Hari Ini';
  if (preset === '30d') return '30 Hari Terakhir';
  if (preset === 'month') return 'Bulan Ini';
  return formatDateRangeLabel(dateFrom, dateTo);
}

function getSummarySubtitle(
  preset: ActivePreset,
  dateFrom: string,
  dateTo: string,
): string {
  if (preset === '7d') return 'Total Kas Masuk Selesai (7 Hari Terakhir)';
  if (preset === 'today') return 'Total Kas Masuk Selesai (Hari Ini)';
  if (preset === '30d') return 'Total Kas Masuk Selesai (30 Hari Terakhir)';
  if (preset === 'month') return 'Total Kas Masuk Selesai (Bulan Ini)';
  if (!dateFrom && !dateTo) return 'Total Kas Masuk Selesai (Semua Tanggal)';
  return `Total Kas Masuk Selesai (${formatDateRangeLabel(dateFrom, dateTo)})`;
}

function getTransactionContextLabel(tx: TransactionRecord): string {
  const dateLabel = formatCalendarDate(tx.tanggal_transaksi);
  const buyer = tx.nama_pembeli.trim();
  const base = buyer
    ? `transaksi ${dateLabel} ${buyer}`
    : `transaksi ${dateLabel}`;
  return `${tx.id_transaksi} (${base})`;
}

function TransactionRowActions({
  transaction,
  fullWidth = false,
  onCopyReceipt,
  onVoid,
}: {
  transaction: TransactionRecord;
  fullWidth?: boolean;
  onCopyReceipt: (tx: TransactionRecord) => void;
  onVoid: (tx: TransactionRecord) => void;
}) {
  const contextLabel = getTransactionContextLabel(transaction);

  if (transaction.status === 'dibatalkan') {
    return (
      <div className={cn('grid gap-1', !fullWidth && 'min-w-[132px]')}>
        <span className="text-[11px] font-medium text-muted-foreground">
          Stok dipulihkan
        </span>
        {transaction.alasan_pembatalan && (
          <span className="text-[11px] [overflow-wrap:anywhere] text-muted-foreground">
            Alasan: {transaction.alasan_pembatalan}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={cn('grid gap-2', !fullWidth && 'min-w-[132px]')}>
      <Button
        type="button"
        variant="outline"
        className={cn('min-h-12 px-2 py-0 text-[11px]', fullWidth && 'w-full')}
        onClick={() => onCopyReceipt(transaction)}
      >
        Salin Struk WA <span className="sr-only">untuk {contextLabel}</span>
      </Button>
      <Button
        type="button"
        variant="outline"
        className={cn(
          'min-h-12 px-2 py-0 text-[11px] text-destructive hover:text-destructive',
          fullWidth && 'w-full',
        )}
        onClick={() => onVoid(transaction)}
      >
        Batalkan <span className="sr-only">{contextLabel}</span>
      </Button>
    </div>
  );
}

export function TransactionsPage() {
  const {
    product,
    loading: productLoading,
    error: productError,
    reload: reloadProduct,
    setProduct,
  } = useAdminProduct();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialRange = useMemo(() => getJakartaDateRangePreset('7d'), []);
  const [activePreset, setActivePreset] = useState<ActivePreset>('7d');
  const [dateFrom, setDateFrom] = useState(initialRange.dateFrom);
  const [dateTo, setDateTo] = useState(initialRange.dateTo);
  const [pickupFilter, setPickupFilter] = useState<'' | PickupMethod>('');
  const [statusFilter, setStatusFilter] = useState<'' | TransactionStatus>('');
  const [page, setPage] = useState(1);

  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [serverHasSynthetic, setServerHasSynthetic] = useState<boolean | null>(
    null,
  );
  const [summary, setSummary] = useState<TransactionSummary>({
    jumlah_selesai: 0,
    total_rp: 0,
    total_berat_kg: 0,
    total_ekor: 0,
  });
  const [pagination, setPagination] = useState<TransactionPagination>({
    halaman: 1,
    batas: PAGE_LIMIT,
    total: 0,
    total_halaman: 1,
  });
  const [listError, setListError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [resolvedQueryKey, setResolvedQueryKey] = useState('');

  const [receiptState, setReceiptState] = useState<{
    transaction: TransactionRecord;
    copyFailed: boolean;
  } | null>(null);
  const [voidingTransaction, setVoidingTransaction] =
    useState<TransactionRecord | null>(null);
  const [stockDialogMode, setStockDialogMode] =
    useState<ManualMovementReason | null>(null);
  const [stockDialogKey, setStockDialogKey] = useState(0);
  const { downloading: exportingCsv, exportCsv } = useCsvExport();

  const dateInputRef = useRef<HTMLInputElement>(null);
  const formHandleRef = useRef<TransactionFormHandle>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const listController = useRef<AbortController | null>(null);
  const skipFetchKeyRef = useRef<string | null>(null);

  const hasProduct = Boolean(product);

  useEffect(() => {
    if (hasProduct && searchParams.get('action') === 'create') {
      dateInputRef.current?.scrollIntoView?.({ block: 'center' });
      dateInputRef.current?.focus();
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [hasProduct, searchParams, setSearchParams]);

  const queryKey = useMemo(
    () =>
      buildTransactionQueryKey({
        dateFrom,
        dateTo,
        pickupFilter,
        statusFilter,
        page,
        refreshTick,
      }),
    [dateFrom, dateTo, page, pickupFilter, refreshTick, statusFilter],
  );

  useEffect(() => {
    if (!hasProduct) {
      return;
    }

    const shouldSkip = skipFetchKeyRef.current === queryKey;
    skipFetchKeyRef.current = null;
    if (shouldSkip) {
      return;
    }

    listController.current?.abort();
    const controller = new AbortController();
    listController.current = controller;

    void fetchTransactions(
      {
        ...(dateFrom ? { tanggal_mulai: dateFrom } : {}),
        ...(dateTo ? { tanggal_akhir: dateTo } : {}),
        ...(pickupFilter ? { metode_pengambilan: pickupFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        halaman: page,
        batas: PAGE_LIMIT,
      },
      controller.signal,
    ).then(
      (data) => {
        if (controller.signal.aborted) return;
        setTransactions(data.transaksi);
        setServerHasSynthetic(data.mengandung_data_contoh ?? null);
        setSummary(data.ringkasan);
        setPagination(data.paginasi);
        const effectiveKey = buildTransactionQueryKey({
          dateFrom,
          dateTo,
          pickupFilter,
          statusFilter,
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
        setListError(describeTransactionError(failure).message);
        setResolvedQueryKey(queryKey);
      },
    );

    return () => {
      controller.abort();
    };
  }, [
    dateFrom,
    dateTo,
    hasProduct,
    page,
    pickupFilter,
    queryKey,
    refreshTick,
    statusFilter,
  ]);

  const listLoading = hasProduct && resolvedQueryKey !== queryKey;
  const hasSyntheticTransactions = useMemo(
    () =>
      serverHasSynthetic ??
      transactions.some((tx) => tx.sumber_data === 'sintetis'),
    [serverHasSynthetic, transactions],
  );

  const openStockDialog = useCallback((mode: ManualMovementReason) => {
    setStockDialogMode(mode);
    setStockDialogKey((k) => k + 1);
  }, []);

  const handleStockUpdated = useCallback(
    (result: RecordMovementResult) => {
      setProduct(result.produk);
      setStockDialogMode(null);
      formHandleRef.current?.clearStockErrors();
    },
    [setProduct],
  );

  const handleTransactionCreated = useCallback(
    (result: SaveTransactionResult) => {
      setProduct(result.produk);
      setReceiptState({ transaction: result.transaksi, copyFailed: false });
      setPage(1);
      setRefreshTick((t) => t + 1);
    },
    [setProduct],
  );

  const handleCopyRowReceipt = useCallback(async (tx: TransactionRecord) => {
    const text = buildWhatsappTransactionReceipt(tx);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(text);
      toast.success('Struk berhasil disalin ke clipboard.');
    } catch {
      setReceiptState({ transaction: tx, copyFailed: true });
    }
  }, []);

  if (productLoading && !product) {
    return (
      <div className="flex items-center gap-3 py-12 text-sm text-muted-foreground">
        <LoaderCircle
          className="size-5 animate-spin text-primary"
          aria-hidden="true"
        />
        Memuat data transaksi…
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
          Coba Lagi
        </Button>
      </Alert>
    );
  }

  if (!product) {
    return null;
  }

  const triggerLabel = getPresetTriggerLabel(activePreset, dateFrom, dateTo);
  const summarySubtitle = getSummarySubtitle(activePreset, dateFrom, dateTo);

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <h1 className="text-2xl leading-tight font-semibold tracking-[-0.02em] md:text-[28px]">
          Transaksi penjualan
        </h1>
        <p className="text-sm leading-[1.6] text-muted-foreground">
          Catat penjualan setelah ikan ditimbang dan pembayaran diterima.
        </p>
      </div>

      <TransactionForm
        product={product}
        dateInputRef={dateInputRef}
        formHandleRef={formHandleRef}
        onOpenStockDialog={openStockDialog}
        onInsufficientStock={() => {
          void reloadProduct();
        }}
        onSuccess={handleTransactionCreated}
      />

      <section className="grid gap-4">
        <h2
          ref={listHeadingRef}
          tabIndex={-1}
          id="transactions-list-heading"
          className="text-lg leading-[1.35] font-semibold tracking-[-0.02em] outline-none"
        >
          Daftar Transaksi
        </h2>

        <Card className="gap-1 p-5">
          <span className="text-[13px] leading-[1.6] text-muted-foreground">
            {summarySubtitle}
          </span>
          <p className="font-mono text-2xl font-semibold tracking-[-0.02em] text-foreground">
            {formatRupiah(summary.total_rp)}
          </p>
          <p className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
            {summary.jumlah_selesai.toLocaleString('id-ID')} transaksi selesai •{' '}
            {formatKg(summary.total_berat_kg)} kg •{' '}
            {summary.total_ekor.toLocaleString('id-ID')} ekor
          </p>
        </Card>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <DateRangePopover
            id="transaction-date-range-popover"
            triggerLabel={triggerLabel}
            ariaLabel="Pilih rentang tanggal transaksi"
            dateFrom={dateFrom}
            dateTo={dateTo}
            activePresetKey={activePreset}
            presets={TRANSACTION_PRESETS}
            maxDate={getTodayJakartaYmd()}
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

          <div className="relative">
            <label htmlFor="filter-pickup" className="sr-only">
              Filter metode pengambilan
            </label>
            <select
              id="filter-pickup"
              value={pickupFilter}
              onChange={(e) => {
                setPickupFilter(e.target.value as '' | PickupMethod);
                setPage(1);
              }}
              className="min-h-12 w-full cursor-pointer appearance-none rounded-[var(--radius-control)] border border-input bg-card pr-10 pl-4 text-base font-medium text-foreground transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm"
            >
              <option value="">Semua Metode</option>
              {PICKUP_METHOD_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute top-1/2 right-3.5 size-[18px] -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
          </div>

          <div className="relative">
            <label htmlFor="filter-status" className="sr-only">
              Filter status transaksi
            </label>
            <select
              id="filter-status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as '' | TransactionStatus);
                setPage(1);
              }}
              className="min-h-12 w-full cursor-pointer appearance-none rounded-[var(--radius-control)] border border-input bg-card pr-10 pl-4 text-base font-medium text-foreground transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm"
            >
              {STATUS_FILTER_OPTIONS.map((option) => (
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

          <Button
            type="button"
            variant="outline"
            disabled={exportingCsv !== null}
            onClick={() => {
              void exportCsv('transactions', {
                ...(dateFrom ? { tanggal_mulai: dateFrom } : {}),
                ...(dateTo ? { tanggal_akhir: dateTo } : {}),
                ...(pickupFilter ? { metode_pengambilan: pickupFilter } : {}),
                ...(statusFilter ? { status: statusFilter } : {}),
              });
            }}
            className="w-full justify-center"
          >
            {exportingCsv === 'transactions' ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Download aria-hidden="true" />
            )}
            Unduh CSV
          </Button>
        </div>

        {listLoading ? (
          <Card className="gap-4 p-6" role="status">
            <p className="text-lg leading-[1.35] font-semibold tracking-[-0.02em] text-foreground">
              Memuat riwayat transaksi…
            </p>
            <div className="grid gap-3" aria-hidden="true">
              <div className="h-12 animate-pulse rounded-[var(--radius-control)] bg-muted" />
              <div className="h-12 animate-pulse rounded-[var(--radius-control)] bg-muted" />
              <div className="h-12 animate-pulse rounded-[var(--radius-control)] bg-muted" />
            </div>
            <p className="text-[13px] leading-[1.6] text-muted-foreground">
              Menyiapkan data sesuai periode yang dipilih.
            </p>
          </Card>
        ) : listError ? (
          <Card className="gap-4 p-6" role="alert">
            <CircleAlert
              className="size-7 text-foreground"
              aria-hidden="true"
            />
            <div className="grid gap-2">
              <h3 className="text-lg leading-[1.35] font-semibold tracking-[-0.02em]">
                Data belum dapat dimuat
              </h3>
              <p className="text-[13px] leading-[1.6] text-muted-foreground">
                {listError} Pencatatan yang sudah tersimpan tetap aman.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setListError(null);
                setRefreshTick((t) => t + 1);
              }}
            >
              Coba Lagi
            </Button>
          </Card>
        ) : transactions.length === 0 ? (
          <Card className="gap-4 p-6">
            <Receipt className="size-7 text-foreground" aria-hidden="true" />
            <div className="grid gap-2">
              <h3 className="text-lg leading-[1.35] font-semibold tracking-[-0.02em]">
                Belum ada transaksi
              </h3>
              <p className="text-[13px] leading-[1.6] text-muted-foreground">
                {pickupFilter || statusFilter || dateFrom || dateTo
                  ? 'Tidak ada transaksi yang sesuai dengan filter yang dipilih.'
                  : 'Penjualan yang selesai akan tampil di sini. Catat transaksi setelah pembayaran diterima.'}
              </p>
            </div>
            <Button
              type="button"
              onClick={() => {
                dateInputRef.current?.scrollIntoView?.({ block: 'center' });
                dateInputRef.current?.focus();
              }}
            >
              <Plus aria-hidden="true" />
              Catat Transaksi
            </Button>
          </Card>
        ) : (
          <>
            {hasSyntheticTransactions && (
              <SyntheticDataNotice description="Daftar transaksi di bawah memuat data contoh (sintetis) dengan nama pembeli fiktif, bukan catatan asli UMKM." />
            )}

            <div
              tabIndex={0}
              role="region"
              aria-labelledby="transactions-list-heading"
              className="hidden overflow-x-auto rounded-[var(--radius-card)] border border-border bg-card focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none lg:block"
            >
              <table className="w-full border-collapse text-left text-xs">
                <caption className="sr-only">
                  Daftar transaksi penjualan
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
                      Pembeli &amp; Catatan
                    </th>
                    <th scope="col" className="px-3 py-3 font-medium">
                      Ikan &amp; Berat
                    </th>
                    <th scope="col" className="px-3 py-3 font-medium">
                      Harga/kg
                    </th>
                    <th scope="col" className="px-3 py-3 font-medium">
                      Kas Masuk
                    </th>
                    <th scope="col" className="px-3 py-3 font-medium">
                      Metode
                    </th>
                    <th scope="col" className="px-3 py-3 font-medium">
                      Status
                    </th>
                    <th scope="col" className="px-3 py-3 font-medium">
                      Tindakan
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-foreground">
                  {transactions.map((tx) => {
                    const isVoided = tx.status === 'dibatalkan';
                    return (
                      <tr key={tx.id} className="align-top">
                        <td className="px-3 py-3 font-mono whitespace-nowrap">
                          <div className="grid gap-1">
                            <span>{tx.id_transaksi}</span>
                            <SyntheticDataBadge sumberData={tx.sumber_data} />
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono whitespace-nowrap">
                          {formatCalendarDate(tx.tanggal_transaksi)}
                        </td>
                        <td className="px-3 py-3">
                          <div className="grid gap-1">
                            <span className="text-[13px] font-medium">
                              {tx.nama_pembeli.trim() || '—'}
                            </span>
                            {tx.catatan.trim() && (
                              <span className="text-xs [overflow-wrap:anywhere] text-muted-foreground">
                                {tx.catatan}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono whitespace-nowrap">
                          {tx.jumlah_ekor} ekor • {formatKg(tx.berat_kg)} kg
                        </td>
                        <td className="px-3 py-3 font-mono whitespace-nowrap">
                          {formatRupiah(tx.harga_per_kg_rp)}
                        </td>
                        <td
                          className={cn(
                            'px-3 py-3 font-mono whitespace-nowrap',
                            isVoided
                              ? 'text-muted-foreground line-through'
                              : 'font-medium text-foreground',
                          )}
                        >
                          {formatRupiah(tx.total_rp)}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {PICKUP_METHOD_LABELS[tx.metode_pengambilan]}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <Badge
                            variant={isVoided ? 'neutral' : 'masuk'}
                            className="px-2 py-1 text-[11px]"
                          >
                            {isVoided ? 'Dibatalkan' : 'Selesai'}
                          </Badge>
                        </td>
                        <td className="px-3 py-3">
                          <TransactionRowActions
                            transaction={tx}
                            onCopyReceipt={(row) => {
                              void handleCopyRowReceipt(row);
                            }}
                            onVoid={setVoidingTransaction}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul
              aria-labelledby="transactions-list-heading"
              className="divide-y divide-border overflow-hidden rounded-[var(--radius-card)] border border-border bg-card lg:hidden"
            >
              {transactions.map((tx) => {
                const isVoided = tx.status === 'dibatalkan';
                return (
                  <li key={tx.id} className="grid gap-3 p-3">
                    <div className="grid gap-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-mono text-xs text-foreground">
                          {tx.id_transaksi} •{' '}
                          {formatCalendarDate(tx.tanggal_transaksi)}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <SyntheticDataBadge sumberData={tx.sumber_data} />
                          <Badge
                            variant={isVoided ? 'neutral' : 'masuk'}
                            className="px-2 py-1 text-[11px]"
                          >
                            {isVoided ? 'Dibatalkan' : 'Selesai'}
                          </Badge>
                        </div>
                      </div>
                      <div className="grid gap-0.5">
                        <p className="text-[13px] font-medium text-foreground">
                          {tx.nama_pembeli.trim() || '—'}
                        </p>
                        {tx.catatan.trim() && (
                          <p className="text-xs [overflow-wrap:anywhere] text-muted-foreground">
                            {tx.catatan}
                          </p>
                        )}
                      </div>
                      <dl className="grid gap-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-muted-foreground">
                            Ikan &amp; Berat
                          </dt>
                          <dd className="font-mono text-foreground">
                            {tx.jumlah_ekor} ekor • {formatKg(tx.berat_kg)} kg
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-muted-foreground">Harga/kg</dt>
                          <dd className="font-mono text-foreground">
                            {formatRupiah(tx.harga_per_kg_rp)}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-muted-foreground">Kas Masuk</dt>
                          <dd
                            className={cn(
                              'font-mono',
                              isVoided
                                ? 'text-muted-foreground line-through'
                                : 'font-medium text-foreground',
                            )}
                          >
                            {formatRupiah(tx.total_rp)}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-muted-foreground">Metode</dt>
                          <dd className="text-foreground">
                            {PICKUP_METHOD_LABELS[tx.metode_pengambilan]}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <TransactionRowActions
                      transaction={tx}
                      fullWidth
                      onCopyReceipt={(row) => {
                        void handleCopyRowReceipt(row);
                      }}
                      onVoid={setVoidingTransaction}
                    />
                  </li>
                );
              })}
            </ul>

            {pagination.total_halaman > 1 && (
              <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
                <p className="font-mono text-xs text-muted-foreground">
                  Halaman {pagination.halaman} dari {pagination.total_halaman} (
                  {pagination.total} transaksi)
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

        <Alert variant="info">
          <Info className="mt-0.5 size-[18px] shrink-0" aria-hidden="true" />
          <span>
            Transaksi yang dibatalkan tidak dihitung sebagai kas masuk. Riwayat
            tetap disimpan.
          </span>
        </Alert>
      </section>

      <WhatsappReceiptDialog
        transaction={receiptState?.transaction ?? null}
        initialCopyFailed={receiptState?.copyFailed ?? false}
        onClose={() => setReceiptState(null)}
      />

      <VoidTransactionDialog
        transaction={voidingTransaction}
        onClose={() => setVoidingTransaction(null)}
        onConflict={() => {
          setRefreshTick((t) => t + 1);
          void reloadProduct();
        }}
        onVoided={(result: SaveTransactionResult) => {
          setProduct(result.produk);
          setVoidingTransaction(null);
          setRefreshTick((t) => t + 1);
          toast.success(result.message);
          window.requestAnimationFrame(() => {
            listHeadingRef.current?.focus();
          });
        }}
      />

      <InventoryDialog
        open={stockDialogMode !== null}
        mode={stockDialogMode}
        sessionKey={stockDialogKey}
        product={product}
        onClose={() => setStockDialogMode(null)}
        onSuccess={handleStockUpdated}
        onConflict={() => {
          void reloadProduct();
        }}
      />
    </div>
  );
}
