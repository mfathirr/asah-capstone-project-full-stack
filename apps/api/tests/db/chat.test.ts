import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/migrate.js';
import { ChatRepository } from '../../src/repositories/chat.repository.js';
import { assertDedicatedTestDatabase } from '../fixtures/test-database.js';

const connection = assertDedicatedTestDatabase(
  process.env.DATABASE_URL,
  process.env.TEST_DATABASE_URL,
);

const schema = `chat_test_${randomUUID().replaceAll('-', '')}`;
const adminPool = new Pool({
  connectionString: connection,
  connectionTimeoutMillis: 5000,
});
const pool = new Pool({
  connectionString: connection,
  connectionTimeoutMillis: 5000,
  options: `-c search_path=${schema}`,
});

let schemaCreated = false;

beforeAll(async () => {
  await adminPool.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  await migrate(pool, 'up', schema);
});

beforeEach(async () => {
  await pool.query('TRUNCATE chat_messages');
});

afterAll(async () => {
  await pool.end();
  try {
    if (schemaCreated) await adminPool.query(`DROP SCHEMA "${schema}" CASCADE`);
  } finally {
    await adminPool.end();
  }
});

describe('PostgreSQL chat history', () => {
  it('rolls the chat_messages migration down and up cleanly', async () => {
    const downIndex = await migrate(pool, 'down', schema);
    expect(downIndex.map((migration) => migration.name)).toEqual([
      '1795132800011_sumber_data_indexes',
    ]);
    const downChat = await migrate(pool, 'down', schema);
    expect(downChat.map((migration) => migration.name)).toEqual([
      '1795132800010_chat_messages',
    ]);
    const up = await migrate(pool, 'up', schema);
    expect(up.map((migration) => migration.name)).toEqual([
      '1795132800010_chat_messages',
      '1795132800011_sumber_data_indexes',
    ]);
  });

  it('stores answered and failed exchanges per session', async () => {
    const repository = new ChatRepository(pool);
    const answered = await repository.save({
      sessionId: 'sesi-uji-12345678',
      userMessage: 'Harga per kg berapa?',
      status: 'dijawab',
      botReply: 'Rp47.500 per kg.',
      intent: 'tanya_produk',
      confidence: 0.9612,
      modelBackend: 'bert',
      redirectWhatsapp: false,
      errorCode: null,
      latencyMs: 1200,
    });
    await repository.save({
      sessionId: 'sesi-uji-12345678',
      userMessage: 'Halo?',
      status: 'gagal',
      botReply: null,
      intent: null,
      confidence: null,
      modelBackend: null,
      redirectWhatsapp: false,
      errorCode: 'CHATBOT_TIMEOUT',
      latencyMs: 30000,
    });

    expect(answered.createdAt).toBeInstanceOf(Date);
    const rows = await pool.query<{
      status: string;
      bot_reply: string | null;
      intent: string | null;
      confidence: string | null;
      error_code: string | null;
    }>(
      `SELECT status, bot_reply, intent, confidence, error_code
       FROM chat_messages
       WHERE session_id = $1
       ORDER BY created_at, status DESC`,
      ['sesi-uji-12345678'],
    );
    expect(rows.rows).toEqual([
      {
        status: 'dijawab',
        bot_reply: 'Rp47.500 per kg.',
        intent: 'tanya_produk',
        confidence: '0.9612',
        error_code: null,
      },
      {
        status: 'gagal',
        bot_reply: null,
        intent: null,
        confidence: null,
        error_code: 'CHATBOT_TIMEOUT',
      },
    ]);
  });

  it('rejects inconsistent rows at the database level', async () => {
    const repository = new ChatRepository(pool);
    await expect(
      repository.save({
        sessionId: 'sesi-uji-12345678',
        userMessage: 'Halo',
        status: 'gagal',
        botReply: 'Tidak boleh ada balasan untuk status gagal.',
        intent: null,
        confidence: null,
        modelBackend: null,
        redirectWhatsapp: false,
        errorCode: 'CHATBOT_UNAVAILABLE',
        latencyMs: 10,
      }),
    ).rejects.toThrow();
    await expect(
      repository.save({
        sessionId: 'bad id!',
        userMessage: 'Halo',
        status: 'dijawab',
        botReply: 'Halo juga',
        intent: 'lainnya',
        confidence: null,
        modelBackend: null,
        redirectWhatsapp: false,
        errorCode: null,
        latencyMs: 10,
      }),
    ).rejects.toThrow();
  });
});
