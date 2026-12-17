import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

export type ChatMessageStatus = 'dijawab' | 'gagal';

export interface ChatMessageRecord {
  sessionId: string;
  userMessage: string;
  status: ChatMessageStatus;
  botReply: string | null;
  intent: string | null;
  confidence: number | null;
  modelBackend: string | null;
  redirectWhatsapp: boolean;
  errorCode: string | null;
  latencyMs: number | null;
}

export interface StoredChatMessage {
  id: string;
  createdAt: Date;
}

export interface ChatMessageStore {
  save(record: ChatMessageRecord): Promise<StoredChatMessage>;
}

export class ChatRepository implements ChatMessageStore {
  constructor(private readonly pool: Pool) {}

  async save(record: ChatMessageRecord): Promise<StoredChatMessage> {
    const id = randomUUID();
    const result = await this.pool.query<{ created_at: Date }>(
      `INSERT INTO chat_messages (
         id, session_id, user_message, status, bot_reply, intent, confidence,
         model_backend, redirect_whatsapp, error_code, latency_ms
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING created_at`,
      [
        id,
        record.sessionId,
        record.userMessage,
        record.status,
        record.botReply,
        record.intent,
        record.confidence,
        record.modelBackend,
        record.redirectWhatsapp,
        record.errorCode,
        record.latencyMs,
      ],
    );
    const createdAt = result.rows[0]?.created_at ?? new Date();
    return { id, createdAt };
  }
}
