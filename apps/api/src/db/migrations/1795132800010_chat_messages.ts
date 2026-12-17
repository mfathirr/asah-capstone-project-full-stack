import type { MigrationBuilder } from 'node-pg-migrate';

// One row per customer chat exchange: the customer's message and the AI
// service's reply (or the failure code when the AI service could not answer).
export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE TABLE chat_messages (
      id uuid PRIMARY KEY,
      session_id text NOT NULL CHECK (session_id ~ '^[A-Za-z0-9_-]{8,64}$'),
      user_message text NOT NULL CHECK (
        length(btrim(user_message)) > 0 AND length(user_message) <= 1000
      ),
      status text NOT NULL CHECK (status IN ('dijawab', 'gagal')),
      bot_reply text CHECK (bot_reply IS NULL OR length(bot_reply) <= 4000),
      intent text CHECK (intent IS NULL OR length(intent) <= 64),
      confidence numeric(5,4) CHECK (
        confidence IS NULL OR (confidence >= 0 AND confidence <= 1)
      ),
      model_backend text CHECK (model_backend IS NULL OR length(model_backend) <= 64),
      redirect_whatsapp boolean NOT NULL DEFAULT false,
      error_code text CHECK (error_code IS NULL OR length(error_code) <= 64),
      latency_ms integer CHECK (latency_ms IS NULL OR latency_ms >= 0),
      created_at timestamptz NOT NULL DEFAULT now(),
      CHECK (
        (status = 'dijawab' AND bot_reply IS NOT NULL AND error_code IS NULL)
        OR (status = 'gagal' AND bot_reply IS NULL AND error_code IS NOT NULL)
      )
    );

    CREATE INDEX chat_messages_session_created_idx
      ON chat_messages (session_id, created_at, id);

    CREATE INDEX chat_messages_created_idx
      ON chat_messages (created_at DESC, id DESC);
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql(`
    DROP INDEX IF EXISTS chat_messages_created_idx;
    DROP INDEX IF EXISTS chat_messages_session_created_idx;
    DROP TABLE IF EXISTS chat_messages;
  `);
}
