ALTER TABLE whatsapp_messages
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_attempts integer NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS locked_at timestamptz;

CREATE INDEX IF NOT EXISTS whatsapp_messages_ready
  ON whatsapp_messages(status, next_attempt_at, created_at)
  WHERE status IN ('generated', 'sending');
