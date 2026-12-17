import Joi from 'joi';

/** Normalized answer from the Gen AI team's chatbot service. */
export interface ChatbotReply {
  intent: string;
  reply: string;
  redirectWhatsapp: boolean;
  whatsappUrl: string | null;
  whatsappMessage: string | null;
  confidence: number | null;
  modelBackend: string | null;
}

export interface ChatbotClient {
  sendMessage(input: {
    sessionId: string;
    message: string;
  }): Promise<ChatbotReply>;
}

export type ChatbotFailureKind = 'timeout' | 'unavailable' | 'invalid_response';

export class ChatbotServiceError extends Error {
  constructor(
    public readonly kind: ChatbotFailureKind,
    public readonly upstreamStatus?: number,
  ) {
    super(`Chatbot service failure: ${kind}`);
    this.name = 'ChatbotServiceError';
  }
}

interface RawChatbotReply {
  intent: string;
  reply: string;
  redirect_whatsapp: boolean;
  whatsapp_url: string | null;
  whatsapp_message: string | null;
  confidence: number | null;
  model_backend: string | null;
}

// Contract: POST {base}/api/v1/chat -> ChatResponse (see the AE team's Swagger).
const chatbotReplySchema = Joi.object<RawChatbotReply>({
  intent: Joi.string().trim().min(1).max(64).required(),
  reply: Joi.string().trim().min(1).max(4000).required(),
  redirect_whatsapp: Joi.boolean().default(false),
  whatsapp_url: Joi.string().trim().max(4000).allow(null, '').default(null),
  whatsapp_message: Joi.string().max(2000).allow(null, '').default(null),
  confidence: Joi.number().min(0).max(1).allow(null).default(null),
  model_backend: Joi.string().trim().max(64).allow(null, '').default(null),
}).unknown(true);

export function createChatbotClient(options: {
  baseUrl: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}): ChatbotClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const endpoint = `${options.baseUrl.replace(/\/+$/, '')}/api/v1/chat`;

  return {
    async sendMessage({ sessionId, message }) {
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, options.timeoutMs);

      try {
        const response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ session_id: sessionId, message }),
          signal: controller.signal,
        });

        if (!response.ok) {
          void response.body?.cancel().catch(() => undefined);
          throw new ChatbotServiceError('unavailable', response.status);
        }

        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          throw new ChatbotServiceError(
            timedOut ? 'timeout' : 'invalid_response',
          );
        }

        const { error, value } = chatbotReplySchema.validate(payload, {
          abortEarly: true,
          stripUnknown: true,
        });
        if (error) {
          throw new ChatbotServiceError('invalid_response');
        }

        const raw = value as RawChatbotReply;
        return {
          intent: raw.intent,
          reply: raw.reply,
          redirectWhatsapp: raw.redirect_whatsapp,
          whatsappUrl: raw.whatsapp_url || null,
          whatsappMessage: raw.whatsapp_message?.trim() || null,
          confidence: raw.confidence,
          modelBackend: raw.model_backend || null,
        };
      } catch (error) {
        if (error instanceof ChatbotServiceError) throw error;
        throw new ChatbotServiceError(timedOut ? 'timeout' : 'unavailable');
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
