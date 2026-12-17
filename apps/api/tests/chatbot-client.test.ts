import { describe, expect, it, vi } from 'vitest';
import {
  ChatbotServiceError,
  createChatbotClient,
} from '../src/services/chatbot-client.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('chatbot client (Gen AI service contract)', () => {
  it('posts session_id and message to /api/v1/chat and normalizes the reply', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        status: 'success',
        intent: 'pemesanan',
        reply: ' Silakan lanjut ke WhatsApp. ',
        redirect_whatsapp: true,
        whatsapp_url: 'https://wa.me/6281234567890?text=Halo',
        whatsapp_message: 'Halo Mang Ujang',
        confidence: 0.998,
        model_backend: 'bert',
      }),
    );
    const client = createChatbotClient({
      baseUrl: 'https://chatbot.example/',
      timeoutMs: 5_000,
      fetchImpl,
    });

    const reply = await client.sendMessage({
      sessionId: 'sesi-uji-12345678',
      message: 'Pesan 3 kg',
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://chatbot.example/api/v1/chat',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          session_id: 'sesi-uji-12345678',
          message: 'Pesan 3 kg',
        }),
      }),
    );
    expect(reply).toEqual({
      intent: 'pemesanan',
      reply: 'Silakan lanjut ke WhatsApp.',
      redirectWhatsapp: true,
      whatsappUrl: 'https://wa.me/6281234567890?text=Halo',
      whatsappMessage: 'Halo Mang Ujang',
      confidence: 0.998,
      modelBackend: 'bert',
    });
  });

  it('fills optional fields with safe defaults', async () => {
    const client = createChatbotClient({
      baseUrl: 'https://chatbot.example',
      timeoutMs: 5_000,
      fetchImpl: vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ intent: 'lainnya', reply: 'Halo juga!' }),
        ),
    });

    await expect(
      client.sendMessage({ sessionId: 'sesi-uji-12345678', message: 'Halo' }),
    ).resolves.toEqual({
      intent: 'lainnya',
      reply: 'Halo juga!',
      redirectWhatsapp: false,
      whatsappUrl: null,
      whatsappMessage: null,
      confidence: null,
      modelBackend: null,
    });
  });

  it('reports non-2xx answers as unavailable', async () => {
    const client = createChatbotClient({
      baseUrl: 'https://chatbot.example',
      timeoutMs: 5_000,
      fetchImpl: vi.fn().mockResolvedValue(
        jsonResponse(
          {
            status: 'error',
            error_code: 'SERVICE_UNAVAILABLE',
            message: 'Model belum siap.',
          },
          503,
        ),
      ),
    });

    const failure = await client
      .sendMessage({ sessionId: 'sesi-uji-12345678', message: 'Halo' })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ChatbotServiceError);
    expect(failure).toMatchObject({ kind: 'unavailable', upstreamStatus: 503 });
  });

  it('reports a reply that breaks the contract as invalid_response', async () => {
    const client = createChatbotClient({
      baseUrl: 'https://chatbot.example',
      timeoutMs: 5_000,
      fetchImpl: vi.fn().mockResolvedValue(jsonResponse({ intent: 'x' })),
    });

    await expect(
      client.sendMessage({ sessionId: 'sesi-uji-12345678', message: 'Halo' }),
    ).rejects.toMatchObject({ kind: 'invalid_response' });
  });

  it('aborts and reports a timeout when the service is too slow', async () => {
    const fetchImpl = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    );
    const client = createChatbotClient({
      baseUrl: 'https://chatbot.example',
      timeoutMs: 20,
      fetchImpl,
    });

    await expect(
      client.sendMessage({ sessionId: 'sesi-uji-12345678', message: 'Halo' }),
    ).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('reports network failures as unavailable', async () => {
    const client = createChatbotClient({
      baseUrl: 'https://chatbot.example',
      timeoutMs: 5_000,
      fetchImpl: vi.fn().mockRejectedValue(new TypeError('fetch failed')),
    });

    await expect(
      client.sendMessage({ sessionId: 'sesi-uji-12345678', message: 'Halo' }),
    ).rejects.toMatchObject({ kind: 'unavailable' });
  });
});
