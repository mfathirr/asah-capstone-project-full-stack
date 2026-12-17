import 'dotenv/config';
import { createApp } from './app.js';
import { parseAuthEnvironment } from './config/auth-env.js';
import { parseChatbotEnvironment } from './config/chatbot-env.js';
import { parseEnvironment } from './config/env.js';
import { createPool } from './db/pool.js';
import { createAdminAuthMiddleware } from './middleware/admin-auth.js';
import { createAuthHttp } from './routes/auth.js';
import { createChatHttp } from './routes/chat.js';
import { createDashboardHttp } from './routes/dashboard.js';
import { createDeveloperHttp } from './routes/developer.js';
import { createExportHttp } from './routes/export.js';
import { createHarvestHttp } from './routes/harvest.js';
import { createInventoryHttp } from './routes/inventory.js';
import { createProductHttp } from './routes/product.js';
import { createSeoHttp } from './routes/seo.js';
import { createTransactionHttp } from './routes/transaction.js';
import { createAuthService } from './services/auth.service.js';
import { createChatService } from './services/chat.service.js';
import { createChatbotClient } from './services/chatbot-client.js';
import { createDashboardService } from './services/dashboard.service.js';
import { createDeveloperAuthService } from './services/developer-auth.service.js';
import { createExportService } from './services/export.service.js';
import { createHarvestService } from './services/harvest.service.js';
import { createInventoryService } from './services/inventory.service.js';
import { createProductService } from './services/product.service.js';
import { createSeoService } from './services/seo.service.js';
import { createTransactionService } from './services/transaction.service.js';
import { AuthRepository } from './repositories/auth.repository.js';
import { ChatRepository } from './repositories/chat.repository.js';
import { createMailer } from './services/mailer.js';

const config = parseEnvironment(process.env);
const authConfig = parseAuthEnvironment(process.env);
const chatbotConfig = parseChatbotEnvironment(process.env);
if (
  config.NODE_ENV === 'production' &&
  (!config.CLIENT_ORIGIN.startsWith('https://') ||
    !config.ADMIN_ORIGIN.startsWith('https://') ||
    !config.DEVELOPER_ORIGIN?.startsWith('https://'))
) {
  throw new Error(
    'CLIENT_ORIGIN, ADMIN_ORIGIN, dan DEVELOPER_ORIGIN wajib diisi dan menggunakan HTTPS dalam production.',
  );
}
if (config.NODE_ENV === 'production' && !config.DEVELOPER_ACCESS_KEY) {
  throw new Error('DEVELOPER_ACCESS_KEY wajib diisi dalam production.');
}
const pool = createPool(authConfig.DATABASE_URL);
const mailer = createMailer(authConfig);
const authService = createAuthService(
  pool,
  authConfig,
  config.ADMIN_ORIGIN,
  mailer,
);
const auth = createAuthHttp(authService, authConfig, config);
const adminAllowedOrigins = [
  config.ADMIN_ORIGIN,
  ...(config.DEVELOPER_ORIGIN ? [config.DEVELOPER_ORIGIN] : []),
];
const adminMiddleware = createAdminAuthMiddleware(
  authService,
  adminAllowedOrigins,
  config.DS_API_KEY,
  config.NODE_ENV,
);
const developerAuthService = createDeveloperAuthService({
  ...authConfig,
  DEVELOPER_ACCESS_KEY: config.DEVELOPER_ACCESS_KEY,
});
const developerRouter = createDeveloperHttp(developerAuthService, config);
const productService = createProductService(pool);
const productRouters = createProductHttp(productService, adminMiddleware);
const seoService = createSeoService({
  productService,
  origin: config.CLIENT_ORIGIN,
  nodeEnv: config.NODE_ENV,
  webShellUrl: config.WEB_SHELL_URL,
});
const seoRouter = createSeoHttp(seoService);
const inventoryRouter = createInventoryHttp(
  createInventoryService(pool),
  adminMiddleware,
);
const harvestRouter = createHarvestHttp(
  createHarvestService(pool),
  adminMiddleware,
);
const transactionRouter = createTransactionHttp(
  createTransactionService(pool),
  adminMiddleware,
);
const dashboardRouter = createDashboardHttp(
  createDashboardService(pool),
  adminMiddleware,
);
const exportRouter = createExportHttp(
  createExportService(pool),
  adminMiddleware,
);
const chatRouter = createChatHttp(
  createChatService({
    client: createChatbotClient({
      baseUrl: chatbotConfig.CHATBOT_API_URL,
      timeoutMs: chatbotConfig.CHATBOT_TIMEOUT_MS,
    }),
    store: new ChatRepository(pool),
    productService,
  }),
);
const server = createApp(
  config,
  auth.router,
  productRouters,
  inventoryRouter,
  harvestRouter,
  transactionRouter,
  dashboardRouter,
  exportRouter,
  developerRouter,
  seoRouter,
  () => seoService.invalidateCache(),
  chatRouter,
).listen(config.PORT, () => {
  console.info(`API listening on http://localhost:${config.PORT}`);
});

server.on('error', (error) => {
  console.error('API failed to start:', error.message);
  process.exitCode = 1;
});

let cleanup: Promise<void> = Promise.resolve();
let cleaning = false;
const cleanupTimer = setInterval(() => {
  if (cleaning) return;
  cleaning = true;
  cleanup = new AuthRepository(pool)
    .cleanupExpired()
    .catch(() => console.error('Pembersihan sesi kedaluwarsa gagal.'))
    .finally(() => {
      cleaning = false;
    });
}, 60_000);
cleanupTimer.unref();

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(cleanupTimer);
  console.info(`${signal} received; closing the HTTP server.`);
  const timeout = setTimeout(() => {
    server.closeAllConnections();
    process.exit(1);
  }, 10_000);
  timeout.unref();

  server.close(async (error) => {
    if (error) {
      console.error('API shutdown failed:', error.message);
      process.exitCode = 1;
    }
    try {
      await auth.drain();
      await cleanup;
      mailer?.close();
      await pool.end();
    } catch {
      console.error('Gagal menutup koneksi layanan.');
      process.exitCode = 1;
    } finally {
      clearTimeout(timeout);
    }
  });
  server.closeIdleConnections();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
