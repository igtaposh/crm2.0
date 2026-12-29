ALTER TABLE whatsapp_messages
  ADD COLUMN IF NOT EXISTS provider_payload jsonb;
