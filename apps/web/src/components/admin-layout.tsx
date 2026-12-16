import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import {
  Download,
  ExternalLink,
  Fish,
  KeyRound,
  LayoutDashboard,
  LineChart,
  LoaderCircle,
  LogOut,
  PanelLeft,
  Plus,
  Receipt,
  Scale,
  Store,
  Waves,
} from 'lucide-react';
import { toast } from 'sonner';
import { describeAuthError, signOut } from '@/api/auth';
import type { ExportDataset } from '@/api/exports';
import {
  describeProductError,
  fetchAdminProduct,
  type AdminProduct,
} from '@/api/product';
import { CsvExportMenu } from '@/components/csv-export-menu';
import { ThemeToggle } from '@/components/theme-toggle';
import { ActionSheet } from '@/components/ui/action-sheet';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  AdminProductContext,
  type DashboardPeriodFilter,
} from '@/hooks/use-admin-product';
import { useCsvExport } from '@/hooks/use-csv-export';
import { DS_DASHBOARD_BASE_URL } from '@/lib/ds-forecast';
import { formatKg } from '@/lib/format';
import { cn } from '@/lib/utils';

const navItems = [
  {
    to: '/dashboard',
    label: 'Ringkasan',
    mobileLabel: 'Ringkasan',
    icon: LayoutDashboard,
    end: true,
  },
  {
    to: '/dashboard/transactions',
    label: 'Transaksi',
    mobileLabel: 'Transaksi',
    icon: Receipt,
    end: false,
  },
  {
    to: '/dashboard/inventory',
    label: 'Stok Siap Jual',
    mobileLabel: 'Stok',
    icon: Fish,
    end: false,
  },
  {
    to: '/dashboard/harvests',
    label: 'Catatan Panen',
    mobileLabel: 'Panen',
    icon: Waves,
    end: false,
  },
  {
    to: '/dashboard/product',
    label: 'Produk & Toko',
    mobileLabel: 'Produk',
    icon: Store,
    end: false,
  },
];

function getPageTitle(pathname: string): string {
  if (pathname.startsWith('/dashboard/product')) return 'Produk & Toko';
  if (pathname.startsWith('/dashboard/inventory')) return 'Stok Siap Jual';
  if (pathname.startsWith('/dashboard/harvests')) return 'Catatan Panen';
  if (pathname.startsWith('/dashboard/transactions')) return 'Transaksi';
  if (pathname.startsWith('/settings/password')) return 'Ubah Kata Sandi';
  return 'Ringkasan';
}

export function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [logoutPending, setLogoutPending] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const logoutInFlight = useRef(false);

  const [product, setProduct] = useState<AdminProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dashboardPeriod, setDashboardPeriod] =
    useState<DashboardPeriodFilter | null>(null);
  const { downloading: exportingCsv, exportCsv } = useCsvExport();
  const fetchController = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchController.current = controller;
    void fetchAdminProduct(controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setProduct(data);
        setError(null);
        setLoading(false);
      },
      (failure) => {
        if (controller.signal.aborted) return;
        setError(describeProductError(failure).message);
        setLoading(false);
      },
    );
    return () => {
      fetchController.current?.abort();
    };
  }, []);

  const reload = useCallback(async () => {
    fetchController.current?.abort();
    const controller = new AbortController();
    fetchController.current = controller;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminProduct(controller.signal);
      if (controller.signal.aborted) return;
      setProduct(data);
      setError(null);
      setLoading(false);
    } catch (failure) {
      if (controller.signal.aborted) return;
      setError(describeProductError(failure).message);
      setLoading(false);
    }
  }, []);

  async function logout() {
    if (logoutInFlight.current) return;
    logoutInFlight.current = true;
    setLogoutPending(true);
    setLogoutError(null);
    try {
      const message = await signOut();
      setSheetOpen(false);
      toast.success(message);
      navigate('/login', { replace: true, state: { success: message } });
    } catch (failure) {
      setLogoutError(describeAuthError(failure).message);
    } finally {
      logoutInFlight.current = false;
      setLogoutPending(false);
    }
  }

  const pageTitle = getPageTitle(location.pathname);
  const stockLabel = product
    ? `${formatKg(product.saldo_kg)} kg • ${product.saldo_ekor} ekor`
    : '— kg • — ekor';
  const isDashboardRoute =
    location.pathname === '/dashboard' || location.pathname === '/dashboard/';
  const contextValue = useMemo(
    () => ({
      product,
      loading,
      error,
      reload,
      setProduct,
      dashboardPeriod,
      setDashboardPeriod,
    }),
    [dashboardPeriod, error, loading, product, reload],
  );

  return (
    <AdminProductContext.Provider value={contextValue}>
      <div className="flex min-h-svh bg-background text-foreground">
        {sidebarOpen && (
          <aside className="hidden w-[260px] shrink-0 flex-col border-r border-border bg-card p-5 md:sticky md:top-0 md:flex md:h-dvh md:overflow-y-auto">
            <div className="flex items-center gap-3 pb-8">
              <Fish
                className="size-[26px] shrink-0 text-primary"
                aria-hidden="true"
              />
              <div className="grid gap-0.5">
                <span className="text-base leading-tight font-semibold">
                  Usaha Gurame
                </span>
                <span className="text-[13px] text-muted-foreground">
                  Area Admin
                </span>
              </div>
            </div>

            <nav aria-label="Menu admin" className="flex flex-col gap-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-12 items-center gap-3 rounded-[var(--radius-control)] px-3 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-accent text-accent-foreground'
                          : 'text-foreground hover:bg-muted',
                      )
                    }
                  >
                    <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
              <div className="my-1 border-t border-border" role="separator" />
              <a
                href={DS_DASHBOARD_BASE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-12 items-center gap-3 rounded-[var(--radius-control)] px-3 text-sm font-medium text-primary transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <LineChart
                  className="size-[18px] shrink-0"
                  aria-hidden="true"
                />
                <span className="flex-1">Analisis &amp; Perkiraan</span>
                <ExternalLink
                  className="size-4 shrink-0 opacity-85"
                  aria-hidden="true"
                />
                <span className="sr-only"> (buka di tab baru)</span>
              </a>
            </nav>

            <div className="mt-auto flex flex-col gap-3 pt-6">
              <p className="text-[13px] font-normal tracking-wide text-muted-foreground uppercase">
                Pengelola Toko
              </p>
              <Button
                variant="outline"
                asChild
                className="w-full justify-center"
              >
                <Link to="/settings/password">
                  <KeyRound aria-hidden="true" />
                  Ubah Kata Sandi
                </Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={logoutPending}
                onClick={() => {
                  void logout();
                }}
                className="w-full justify-center"
              >
                <LogOut aria-hidden="true" />
                {logoutPending ? 'Memproses…' : 'Keluar'}
              </Button>
            </div>
          </aside>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 hidden h-20 items-center justify-between border-b border-border bg-card px-8 md:flex">
            <div className="flex items-center gap-4">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-10"
                onClick={() => setSidebarOpen((open) => !open)}
                aria-label={
                  sidebarOpen
                    ? 'Sembunyikan menu samping'
                    : 'Tampilkan menu samping'
                }
                aria-expanded={sidebarOpen}
              >
                <PanelLeft className="size-5" aria-hidden="true" />
              </Button>
              <span className="text-base font-semibold">{pageTitle}</span>
            </div>
            <div className="flex items-center gap-3">
              <Badge
                variant={product && product.saldo_kg > 0 ? 'masuk' : 'neutral'}
                className="font-mono"
                aria-label={`Stok siap jual ${stockLabel}`}
              >
                <span aria-hidden="true">●</span>
                <span>{stockLabel}</span>
              </Badge>
              <ThemeToggle />
              {isDashboardRoute && (
                <CsvExportMenu
                  id="header-csv-export"
                  align="end"
                  {...(dashboardPeriod?.tanggal_mulai
                    ? { tanggal_mulai: dashboardPeriod.tanggal_mulai }
                    : {})}
                  {...(dashboardPeriod?.tanggal_akhir
                    ? { tanggal_akhir: dashboardPeriod.tanggal_akhir }
                    : {})}
                />
              )}
            </div>
          </header>

          <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-border bg-card p-4 md:hidden">
            <div className="grid gap-1">
              <span className="text-base font-semibold">{pageTitle}</span>
              <Badge
                variant={product && product.saldo_kg > 0 ? 'masuk' : 'neutral'}
                className="font-mono"
              >
                <span aria-hidden="true">●</span>
                <span>{stockLabel}</span>
              </Badge>
            </div>
            <ThemeToggle />
          </header>

          <main className="flex-1 p-4 pb-44 md:p-8 md:pb-8">
            {logoutError && (
              <Alert variant="warning" className="mb-6">
                {logoutError}
              </Alert>
            )}
            <Outlet />
          </main>

          <div className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-3 border-t border-border bg-card px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
            <Button
              type="button"
              className="w-full"
              onClick={() => setSheetOpen(true)}
            >
              <Plus aria-hidden="true" />
              Aksi Cepat
            </Button>
            <nav
              aria-label="Navigasi bawah admin"
              className="grid grid-cols-6 gap-1"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-[var(--radius-control)] px-1 text-[10px] font-semibold transition-colors',
                        isActive
                          ? 'bg-accent text-accent-foreground'
                          : 'text-foreground hover:bg-muted',
                      )
                    }
                  >
                    <Icon className="size-5 shrink-0" aria-hidden="true" />
                    <span className="max-w-full truncate">
                      {item.mobileLabel}
                    </span>
                  </NavLink>
                );
              })}
              <a
                href={DS_DASHBOARD_BASE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="relative flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-[var(--radius-control)] px-1 text-[10px] font-semibold text-primary transition-colors before:pointer-events-none before:absolute before:inset-y-2 before:-left-0.5 before:w-px before:bg-border hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className="relative inline-flex items-center justify-center">
                  <LineChart className="size-5 shrink-0" aria-hidden="true" />
                  <ExternalLink
                    className="absolute -top-1 -right-2 size-2.5 shrink-0"
                    aria-hidden="true"
                  />
                </span>
                <span className="max-w-full truncate">Analisis</span>
                <span className="sr-only">
                  {' '}
                  &amp; Perkiraan (buka di tab baru)
                </span>
              </a>
            </nav>
          </div>
        </div>
      </div>

      <ActionSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Aksi Cepat"
        description="Pilih tindakan cepat untuk pengelolaan kolam & toko."
      >
        <Button
          variant="default"
          asChild
          className="w-full justify-start"
          onClick={() => setSheetOpen(false)}
        >
          <Link to="/dashboard/transactions?action=create">
            <Receipt aria-hidden="true" />
            Catat Transaksi
          </Link>
        </Button>
        <Button
          variant="outline"
          asChild
          className="w-full justify-start"
          onClick={() => setSheetOpen(false)}
        >
          <Link to="/dashboard/inventory?action=masuk">
            <Plus aria-hidden="true" />
            Tambah Stok Jual
          </Link>
        </Button>
        {product && (product.saldo_kg <= 0 || product.saldo_ekor <= 0) ? (
          <Button
            type="button"
            variant="outline"
            disabled
            className="w-full justify-start"
          >
            <Fish aria-hidden="true" />
            Catat Ikan Mati
          </Button>
        ) : (
          <Button
            variant="outline"
            asChild
            className="w-full justify-start"
            onClick={() => setSheetOpen(false)}
          >
            <Link to="/dashboard/inventory?action=kematian">
              <Fish aria-hidden="true" />
              Catat Ikan Mati
            </Link>
          </Button>
        )}
        <Button
          variant="outline"
          asChild
          className="w-full justify-start"
          onClick={() => setSheetOpen(false)}
        >
          <Link to="/dashboard/inventory?action=koreksi">
            <Scale aria-hidden="true" />
            Koreksi Stok
          </Link>
        </Button>
        <Button
          variant="outline"
          asChild
          className="w-full justify-start"
          onClick={() => setSheetOpen(false)}
        >
          <Link to="/dashboard/harvests?action=create">
            <Waves aria-hidden="true" />
            Catat Panen Kolam
          </Link>
        </Button>
        <Button
          variant="outline"
          asChild
          className="w-full justify-start"
          onClick={() => setSheetOpen(false)}
        >
          <Link to="/dashboard/product">
            <Store aria-hidden="true" />
            Pengaturan Produk &amp; Toko
          </Link>
        </Button>
        <Button
          variant="outline"
          asChild
          className="w-full justify-start"
          onClick={() => setSheetOpen(false)}
        >
          <Link to="/settings/password">
            <KeyRound aria-hidden="true" />
            Ubah Kata Sandi
          </Link>
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={logoutPending}
          onClick={() => {
            void logout();
          }}
          className="w-full justify-start"
        >
          <LogOut aria-hidden="true" />
          {logoutPending ? 'Memproses…' : 'Keluar'}
        </Button>

        <div className="mt-2 grid gap-2 border-t border-border pt-3">
          <h2 className="text-sm font-semibold text-foreground">Unduh CSV</h2>
          {(
            [
              { dataset: 'transactions', label: 'Transaksi.csv' },
              { dataset: 'harvests', label: 'Panen.csv' },
              { dataset: 'inventory-movements', label: 'Mutasi-Stok.csv' },
            ] satisfies { dataset: ExportDataset; label: string }[]
          ).map((item) => (
            <Button
              key={item.dataset}
              type="button"
              variant="outline"
              disabled={exportingCsv !== null}
              onClick={() => {
                void exportCsv(
                  item.dataset,
                  isDashboardRoute && dashboardPeriod ? dashboardPeriod : {},
                ).then((ok) => {
                  if (ok) {
                    setSheetOpen(false);
                  }
                });
              }}
              className="w-full justify-start"
            >
              {exportingCsv === item.dataset ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Download aria-hidden="true" />
              )}
              {item.label}
            </Button>
          ))}
          <p className="text-xs text-muted-foreground">
            {isDashboardRoute && dashboardPeriod
              ? 'Laporan mengikuti filter periode yang dipilih.'
              : 'Mengunduh seluruh catatan terbaru dalam format CSV.'}
          </p>
        </div>
      </ActionSheet>
    </AdminProductContext.Provider>
  );
}
