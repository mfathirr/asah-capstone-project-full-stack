import { lazy, Suspense, useEffect } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { Toaster } from 'sonner';
import { Analytics } from '@vercel/analytics/react';
import { AuthGuard } from './components/auth-guard';
import { resolveAppMode, type AppMode } from './lib/app-mode';
import { removeStorefrontJsonLd, setRobotsMeta } from './lib/seo';
import { useTheme } from './lib/theme';
import { AuthPage } from './pages/auth-page';
import { StatusPage } from './pages/status-page';
import { StorefrontPage } from './pages/storefront-page';

const AdminLayout = lazy(() =>
  import('./components/admin-layout').then((m) => ({
    default: m.AdminLayout,
  })),
);
const DashboardPage = lazy(() =>
  import('./pages/dashboard-page').then((m) => ({
    default: m.DashboardPage,
  })),
);

const ProductSettingsPage = lazy(() =>
  import('./pages/product-settings-page').then((m) => ({
    default: m.ProductSettingsPage,
  })),
);
const InventoryPage = lazy(() =>
  import('./pages/inventory-page').then((m) => ({
    default: m.InventoryPage,
  })),
);
const HarvestsPage = lazy(() =>
  import('./pages/harvests-page').then((m) => ({
    default: m.HarvestsPage,
  })),
);
const TransactionsPage = lazy(() =>
  import('./pages/transactions-page').then((m) => ({
    default: m.TransactionsPage,
  })),
);
const DeveloperPage = lazy(() =>
  import('./pages/developer-page').then((m) => ({
    default: m.DeveloperPage,
  })),
);

function RouteFallback() {
  return (
    <div
      className="flex items-center gap-3 py-12 text-sm text-muted-foreground"
      role="status"
    >
      <LoaderCircle
        className="size-5 animate-spin text-primary"
        aria-hidden="true"
      />
      Memuat halaman…
    </div>
  );
}

function NotFoundPage() {
  return (
    <main className="grid min-h-svh place-content-center gap-4 bg-background p-6 text-center text-foreground">
      <h1 className="text-2xl font-semibold">Halaman tidak ditemukan</h1>
      <Link to="/" className="text-primary underline">
        Kembali ke beranda
      </Link>
    </main>
  );
}

function RouteRobotsSync({ mode }: { mode: AppMode }) {
  const { pathname } = useLocation();
  const isPublicStorefront =
    (mode === 'all' || mode === 'customer') && pathname === '/';

  useEffect(() => {
    if (isPublicStorefront) {
      setRobotsMeta('index, follow');
      return;
    }
    setRobotsMeta('noindex, nofollow');
    removeStorefrontJsonLd();
  }, [isPublicStorefront]);

  return null;
}

export default function App({
  mode = resolveAppMode(),
}: {
  mode?: AppMode;
} = {}) {
  const { resolved } = useTheme();
  const includeAdminRoutes = mode === 'all' || mode === 'admin';
  const includeDeveloperRoutes = mode === 'all' || mode === 'developer';
  const developerBasePath = mode === 'developer' ? '' : '/developer';

  return (
    <BrowserRouter>
      <RouteRobotsSync mode={mode} />
      <Routes>
        <Route
          path="/"
          element={
            mode === 'admin' ? (
              <Navigate to="/dashboard" replace />
            ) : mode === 'developer' ? (
              <Suspense fallback={<RouteFallback />}>
                <DeveloperPage basePath="" />
              </Suspense>
            ) : (
              <StorefrontPage />
            )
          }
        />
        <Route
          path="/status"
          element={<StatusPage showAdminLink={mode === 'all'} />}
        />
        {includeDeveloperRoutes && (
          <>
            {mode === 'all' && (
              <Route
                path="/developer"
                element={
                  <Suspense fallback={<RouteFallback />}>
                    <DeveloperPage basePath={developerBasePath} />
                  </Suspense>
                }
              />
            )}
            <Route
              path={`${developerBasePath}/guides/:guideSlug`}
              element={
                <Suspense fallback={<RouteFallback />}>
                  <DeveloperPage basePath={developerBasePath} />
                </Suspense>
              }
            />
            <Route
              path={`${developerBasePath}/endpoints/:endpointId`}
              element={
                <Suspense fallback={<RouteFallback />}>
                  <DeveloperPage basePath={developerBasePath} />
                </Suspense>
              }
            />
          </>
        )}
        {includeAdminRoutes && (
          <>
            <Route element={<AuthGuard guest />}>
              <Route
                path="/login"
                element={<AuthPage key="login" mode="login" />}
              />
            </Route>
            <Route
              path="/forgot-password"
              element={<AuthPage key="forgot" mode="forgot" />}
            />
            <Route
              path="/reset-password"
              element={<AuthPage key="reset" mode="reset" />}
            />
            <Route element={<AuthGuard />}>
              <Route
                element={
                  <Suspense fallback={<RouteFallback />}>
                    <AdminLayout />
                  </Suspense>
                }
              >
                <Route
                  path="/dashboard"
                  element={
                    <Suspense fallback={<RouteFallback />}>
                      <DashboardPage />
                    </Suspense>
                  }
                />
                <Route
                  path="/dashboard/product"
                  element={
                    <Suspense fallback={<RouteFallback />}>
                      <ProductSettingsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="/dashboard/inventory"
                  element={
                    <Suspense fallback={<RouteFallback />}>
                      <InventoryPage />
                    </Suspense>
                  }
                />
                <Route
                  path="/dashboard/harvests"
                  element={
                    <Suspense fallback={<RouteFallback />}>
                      <HarvestsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="/dashboard/transactions"
                  element={
                    <Suspense fallback={<RouteFallback />}>
                      <TransactionsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="/settings/password"
                  element={<AuthPage key="change" mode="change" />}
                />
              </Route>
            </Route>
          </>
        )}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <Toaster richColors position="top-right" closeButton theme={resolved} />
      <Analytics />
    </BrowserRouter>
  );
}
