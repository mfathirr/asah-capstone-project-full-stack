import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { HttpError } from '../src/middleware/error-handler.js';
import type {
  ChatMessageRecord,
  ChatMessageStore,
} from '../src/repositories/chat.repository.js';
import type { PublicProduct } from '../src/repositories/product.repository.js';
import { createChatHttp } from '../src/routes/chat.js';
import { createChatService } from '../src/services/chat.service.js';
import {
  ChatbotServiceError,
  type ChatbotClient,
  type ChatbotReply,
} from '../src/services/chatbot-client.js';

const environment = {
  NODE_ENV: 'test' as const,
  CLIENT_ORIGIN: 'http://localhost:5173',
};

const SESSION_ID = 'sesi-uji-12345678';

const product: PublicProduct = {
  nama_produk: 'Ikan Gurame Segar',
  deskripsi: 'Gurame konsumsi dari kolam sendiri',
  harga_per_kg_rp: 47500,
  rata_ikan_per_kg: 3.9,
  minimal_pemesanan_kg: 1,
  saldo_kg: 23.02,
  url_foto: null,
  nomor_whatsapp: '6289876543210',
  alamat: 'Kabupaten Jombang, Jawa Timur',
  jam_operasional: 'Senin–Minggu, 07.00–17.00 WIB',
  tanggal_update: '2026-12-17',
  sumber_data: 'sintetis',
  ref_sumber: 'data contoh',
};

const orderReply: ChatbotReply = {
  intent: 'pemesanan',
  reply: 'Silakan konfirmasi pesanan lewat WhatsApp.',
  redirectWhatsapp: true,
  whatsappUrl: 'https://wa.me/6281234567890?text=Halo',
  whatsappMessage: 'Halo Mang Ujang, saya mau pesan 3 kg.',
  confidence: 0.998,
  modelBackend: 'bert',
};

function setup(
  options: {
    sendMessage?: ChatbotClient['sendMessage'];
    save?: ChatMessageStore['save'];
    getPublicProduct?: () => Promise<PublicProduct>;
    rateLimit?: { windowMs: number; limit: number };
  } = {},
) {
  const records: ChatMessageRecord[] = [];
  const client: ChatbotClient = {
    sendMessage: vi.fn(options.sendMessage ?? (async () => orderReply)),
  };
  const store: ChatMessageStore = {
    save: vi.fn(
      options.save ??
        (async (record: ChatMessageRecord) => {
          records.push(record);
          return {
            id: '11111111-1111-4111-8111-111111111111',
            createdAt: new Date('2026-12-17T14:30:00.000Z'),
          };
        }),
    ),
  };
  const onStoreError = vi.fn();
  const service = createChatService({
    client,
    store,
    productService: {
      getPublicProduct: vi.fn(
        options.getPublicProduct ?? (async () => product),
      ),
    },
    onStoreError,
  });
  const app = createApp(
    environment,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    createChatHttp(service, options.rateLimit),
  );
  return { app, client, store, records, onStoreError };
}

describe('POST /api/v1/chat', () => {
  it('forwards the message through the backend, stores the exchange, and uses the store WhatsApp number', async () => {
    const { app, client, records } = setup();

    const response = await request(app)
      .post('/api/v1/chat')
      .send({ id_sesi: SESSION_ID, pesan: '  Saya mau pesan 3 kg  ' })
      .expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
    expect(client.sendMessage).toHaveBeenCalledWith({
      sessionId: SESSION_ID,
      message: 'Saya mau pesan 3 kg',
    });
    expect(response.body).toEqual({
      data: {
        balasan: 'Silakan konfirmasi pesanan lewat WhatsApp.',
        intent: 'pemesanan',
        arahkan_whatsapp: true,
        url_whatsapp: `https://wa.me/6289876543210?text=${encodeURIComponent(
          'Halo Mang Ujang, saya mau pesan 3 kg.',
        )}`,
        dibuat_pada: '2026-12-17T21:30:00+07:00',
      },
    });
    expect(records).toEqual([
      expect.objectContaining({
        sessionId: SESSION_ID,
        userMessage: 'Saya mau pesan 3 kg',
        status: 'dijawab',
        botReply: 'Silakan konfirmasi pesanan lewat WhatsApp.',
        intent: 'pemesanan',
        confidence: 0.998,
        modelBackend: 'bert',
        redirectWhatsapp: true,
        errorCode: null,
      }),
    ]);
  });

  it('returns no WhatsApp link when the AI does not redirect', async () => {
    const { app } = setup({
      sendMessage: async () => ({
        ...orderReply,
        intent: 'tanya_produk',
        reply: 'Harga gurame Rp47.500 per kg.',
        redirectWhatsapp: false,
        whatsappUrl: null,
        whatsappMessage: null,
      }),
    });

    const response = await request(app)
      .post('/api/v1/chat')
      .send({ id_sesi: SESSION_ID, pesan: 'Harga per kg berapa?' })
      .expect(200);

    expect(response.body.data).toMatchObject({
      balasan: 'Harga gurame Rp47.500 per kg.',
      arahkan_whatsapp: false,
      url_whatsapp: null,
    });
  });

  it("falls back to the AI service's wa.me link when the product is unavailable, and rejects other hosts", async () => {
    const fallback = setup({
      getPublicProduct: async () => {
        throw new HttpError(404, 'PRODUCT_NOT_FOUND', 'Produk belum tersedia.');
      },
    });
    const fallbackResponse = await request(fallback.app)
      .post('/api/v1/chat')
      .send({ id_sesi: SESSION_ID, pesan: 'Pesan 2 kg' })
      .expect(200);
    expect(fallbackResponse.body.data.url_whatsapp).toBe(
      'https://wa.me/6281234567890?text=Halo',
    );

    const unsafe = setup({
      getPublicProduct: async () => {
        throw new Error('db down');
      },

      sendMessage: async () => ({
        ...orderReply,
        whatsappUrl: 'https://evil.example/phish',
      }),
    });
    const unsafeResponse = await request(unsafe.app)
      .post('/api/v1/chat')
      .send({ id_sesi: SESSION_ID, pesan: 'Pesan 2 kg' })
      .expect(200);
    expect(unsafeResponse.body.data).toMatchObject({
      arahkan_whatsapp: false,
      url_whatsapp: null,
    });
  });

  it('validates the session id and message with Indonesian messages', async () => {
    const { app, client } = setup();

    const response = await request(app)
      .post('/api/v1/chat')
      .send({ id_sesi: 'pendek', pesan: '   ', extra: true })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    const paths = response.body.error.details.map(
      (detail: { path: string }) => detail.path,
    );
    expect(paths).toEqual(
      expect.arrayContaining(['body.id_sesi', 'body.pesan', 'body.extra']),
    );
    expect(client.sendMessage).not.toHaveBeenCalled();

    const tooLong = await request(app)
      .post('/api/v1/chat')
      .send({ id_sesi: SESSION_ID, pesan: 'a'.repeat(1001) })
      .expect(400);
    expect(tooLong.body.error.details[0].message).toContain(
      'maksimal 1000 karakter',
    );
  });

  it('maps an AI timeout to 504 and still stores the failed exchange', async () => {
    const { app, records } = setup({
      sendMessage: async () => {
        throw new ChatbotServiceError('timeout');
      },
    });

    const response = await request(app)
      .post('/api/v1/chat')
      .send({ id_sesi: SESSION_ID, pesan: 'Halo' })
      .expect(504);

    expect(response.body.error.code).toBe('CHATBOT_TIMEOUT');
    expect(records).toEqual([
      expect.objectContaining({
        status: 'gagal',
        botReply: null,
        errorCode: 'CHATBOT_TIMEOUT',
      }),
    ]);
  });

  it('maps other AI failures to 503 with a clear message', async () => {
    const { app } = setup({
      sendMessage: async () => {
        throw new ChatbotServiceError('unavailable', 503);
      },
    });

    const response = await request(app)
      .post('/api/v1/chat')
      .send({ id_sesi: SESSION_ID, pesan: 'Halo' })
      .expect(503);

    expect(response.body.error).toEqual({
      code: 'CHATBOT_UNAVAILABLE',
      message:
        'Asisten sedang tidak bisa dihubungi. Silakan coba lagi sebentar atau tanya langsung lewat WhatsApp.',
    });
  });

  it('still answers the customer when saving the history fails', async () => {
    const { app, onStoreError } = setup({
      save: async () => {
        throw new Error('db down');
      },
    });

    const response = await request(app)
      .post('/api/v1/chat')
      .send({ id_sesi: SESSION_ID, pesan: 'Halo' })
      .expect(200);

    expect(response.body.data.balasan).toBe(
      'Silakan konfirmasi pesanan lewat WhatsApp.',
    );
    expect(onStoreError).toHaveBeenCalledTimes(1);
  });

  it('rate limits chat requests per client', async () => {
    const { app } = setup({ rateLimit: { windowMs: 60_000, limit: 1 } });

    await request(app)
      .post('/api/v1/chat')
      .send({ id_sesi: SESSION_ID, pesan: 'Halo' })
      .expect(200);
    const limited = await request(app)
      .post('/api/v1/chat')
      .send({ id_sesi: SESSION_ID, pesan: 'Halo lagi' })
      .expect(429);

    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
