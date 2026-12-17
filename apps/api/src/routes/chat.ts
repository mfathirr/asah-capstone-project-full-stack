import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createChatController } from '../controllers/chat.controller.js';
import type { RateLimitConfig } from '../middleware/admin-router.js';
import { HttpError } from '../middleware/error-handler.js';
import type { ChatService } from '../services/chat.service.js';
import { sendChatSchema } from '../validation/chat.js';
import { validate } from '../validation/validate.js';

/**
 * Public customer chatbot endpoint. Every request reaches the AI service, so
 * the per-IP budget is tighter than the read-only public routes.
 */
export function createChatHttp(
  service: ChatService,
  rateLimitConfig: RateLimitConfig = { windowMs: 60_000, limit: 20 },
): Router {
  const controller = createChatController(service);
  const router = Router();
  const limiter = rateLimit({
    ...rateLimitConfig,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(
        new HttpError(
          429,
          'RATE_LIMITED',
          'Pesan terlalu sering dikirim. Tunggu sebentar lalu coba lagi.',
        ),
      ),
  });

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(limiter);
  router.post('/', validate({ body: sendChatSchema }), controller.send);

  return router;
}
