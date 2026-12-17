import { HttpError } from '../middleware/error-handler.js';
import type {
  ChatMessageRecord,
  ChatMessageStore,
} from '../repositories/chat.repository.js';
import { formatJakartaIsoTimestamp } from '../validation/common.js';
import type { SendChatInput } from '../validation/chat.js';
import {
  ChatbotServiceError,
  type ChatbotClient,
  type ChatbotReply,
} from './chatbot-client.js';
import type { ProductService } from './product.service.js';

export interface ChatReply {
  balasan: string;
  intent: string;
  arahkan_whatsapp: boolean;
  url_whatsapp: string | null;
  dibuat_pada: string;
}

export interface ChatService {
  sendMessage(input: SendChatInput): Promise<ChatReply>;
}

const WHATSAPP_NUMBER_PATTERN = /^[0-9]{8,15}$/;
const WHATSAPP_HOSTS = new Set(['wa.me', 'api.whatsapp.com']);

function isSafeWhatsappUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && WHATSAPP_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

function buildWhatsappUrl(number: string, text: string | null): string {
  const base = `https://wa.me/${number}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

export function createChatService(deps: {
  client: ChatbotClient;
  store: ChatMessageStore;
  productService: Pick<ProductService, 'getPublicProduct'>;
  now?: () => number;
  onStoreError?: () => void;
}): ChatService {
  const now = deps.now ?? Date.now;
  const onStoreError =
    deps.onStoreError ??
    (() => console.error('Riwayat chat gagal disimpan ke database.'));

  // The conversation history is a side quest requirement, but a storage
  // failure must not hide an answer the customer is already waiting for.
  async function saveSafely(record: ChatMessageRecord): Promise<Date> {
    try {
      const stored = await deps.store.save(record);
      return stored.createdAt;
    } catch {
      onStoreError();
      return new Date(now());
    }
  }

  // The store's current WhatsApp number (editable by the admin) wins over the
  // number baked into the AI service, so customers always reach the right chat.
  async function resolveWhatsappUrl(
    reply: ChatbotReply,
  ): Promise<string | null> {
    if (!reply.redirectWhatsapp && !reply.whatsappMessage) return null;
    try {
      const product = await deps.productService.getPublicProduct();
      if (WHATSAPP_NUMBER_PATTERN.test(product.nomor_whatsapp)) {
        return buildWhatsappUrl(product.nomor_whatsapp, reply.whatsappMessage);
      }
    } catch {
      // Fall back to the AI service's own link below.
    }
    return reply.whatsappUrl && isSafeWhatsappUrl(reply.whatsappUrl)
      ? reply.whatsappUrl
      : null;
  }

  return {
    async sendMessage({ id_sesi, pesan }) {
      const startedAt = now();
      let reply: ChatbotReply;
      try {
        reply = await deps.client.sendMessage({
          sessionId: id_sesi,
          message: pesan,
        });
      } catch (error) {
        const kind =
          error instanceof ChatbotServiceError ? error.kind : 'unavailable';
        const timedOut = kind === 'timeout';
        const failure = timedOut
          ? new HttpError(
              504,
              'CHATBOT_TIMEOUT',
              'Asisten butuh waktu terlalu lama untuk menjawab. Silakan coba lagi atau tanya langsung lewat WhatsApp.',
            )
          : new HttpError(
              503,
              'CHATBOT_UNAVAILABLE',
              'Asisten sedang tidak bisa dihubungi. Silakan coba lagi sebentar atau tanya langsung lewat WhatsApp.',
            );
        await saveSafely({
          sessionId: id_sesi,
          userMessage: pesan,
          status: 'gagal',
          botReply: null,
          intent: null,
          confidence: null,
          modelBackend: null,
          redirectWhatsapp: false,
          errorCode: failure.code,
          latencyMs: Math.max(0, Math.round(now() - startedAt)),
        });
        throw failure;
      }

      const whatsappUrl = await resolveWhatsappUrl(reply);
      const createdAt = await saveSafely({
        sessionId: id_sesi,
        userMessage: pesan,
        status: 'dijawab',
        botReply: reply.reply,
        intent: reply.intent,
        confidence: reply.confidence,
        modelBackend: reply.modelBackend,
        redirectWhatsapp: reply.redirectWhatsapp,
        errorCode: null,
        latencyMs: Math.max(0, Math.round(now() - startedAt)),
      });

      return {
        balasan: reply.reply,
        intent: reply.intent,
        arahkan_whatsapp: whatsappUrl !== null,
        url_whatsapp: whatsappUrl,
        dibuat_pada:
          formatJakartaIsoTimestamp(createdAt) ?? createdAt.toISOString(),
      };
    },
  };
}
