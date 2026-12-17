import cors from 'cors';
import express, { type Router } from 'express';
import type { Environment } from './config/env.js';
import { errorHandler, notFound } from './middleware/error-handler.js';
import { apiRouter } from './routes/index.js';

export function createApp(
  config: Pick<Environment, 'NODE_ENV' | 'CLIENT_ORIGIN'> &
    Partial<
      Pick<Environment, 'ADMIN_ORIGIN' | 'DEVELOPER_ORIGIN' | 'TRUST_PROXY'>
    >,
  authRouter?: Router,
  productRouters?: { publicRouter: Router; adminRouter: Router },
  inventoryRouter?: Router,
  harvestRouter?: Router,
  transactionRouter?: Router,
  dashboardRouter?: Router,
  exportRouter?: Router,
  developerRouter?: Router,
  seoRouter?: Router,
  onAdminMutation?: () => void,
  chatRouter?: Router,
) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY ?? false);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  const allowedOrigins = Array.from(
    new Set(
      [
        config.CLIENT_ORIGIN,
        config.ADMIN_ORIGIN ?? config.CLIENT_ORIGIN,
        config.DEVELOPER_ORIGIN,
      ].filter((origin): origin is string => Boolean(origin)),
    ),
  );
  app.use(
    cors({
      origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
      credentials: true,
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-CSRF-Protection',
        'X-API-Key',
      ],
      exposedHeaders: ['Content-Disposition'],
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  if (onAdminMutation) {
    app.use('/api/v1/admin', (req, res, next) => {
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        res.on('finish', () => {
          if (res.statusCode < 400) {
            onAdminMutation();
          }
        });
      }
      next();
    });
  }
  if (authRouter) app.use('/api/v1/auth', authRouter);
  if (productRouters) {
    app.use('/api/v1/product', productRouters.publicRouter);
    app.use('/api/v1/admin/product', productRouters.adminRouter);
  }
  if (inventoryRouter) {
    app.use('/api/v1/admin/inventory', inventoryRouter);
  }
  if (harvestRouter) {
    app.use('/api/v1/admin/harvests', harvestRouter);
  }
  if (transactionRouter) {
    app.use('/api/v1/admin/transactions', transactionRouter);
  }
  if (dashboardRouter) {
    app.use('/api/v1/admin/dashboard', dashboardRouter);
  }
  if (exportRouter) {
    app.use('/api/v1/admin/exports', exportRouter);
  }
  if (developerRouter) {
    app.use('/api/v1/developer', developerRouter);
  }
  if (seoRouter) {
    app.use('/api/v1/seo', seoRouter);
  }
  if (chatRouter) {
    app.use('/api/v1/chat', chatRouter);
  }
  app.use('/api/v1', apiRouter);
  app.use(notFound);
  app.use(errorHandler(config.NODE_ENV));
  return app;
}
