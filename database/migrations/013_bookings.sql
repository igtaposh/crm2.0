-- Existing mail must never be replayed on installation.
ALTER TABLE email_jobs ADD COLUMN IF NOT EXISTS whatsapp_pending boolean NOT NULL DEFAULT false;
ALTER TABLE email_jobs ALTER COLUMN whatsapp_pending SET DEFAULT true;
ALTER TABLE email_jobs ADD COLUMN IF NOT EXISTS documents jsonb;
ALTER TABLE email_jobs ADD COLUMN IF NOT EXISTS whatsapp_after timestamptz DEFAULT now();
ALTER TABLE email_jobs DROP CONSTRAINT IF EXISTS email_jobs_booking_type;
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='email_jobs'::regclass AND conname='email_jobs_supported_type' AND pg_get_constraintdef(oid) LIKE '%booking_confirmation%') THEN
   ALTER TABLE email_jobs DROP CONSTRAINT IF EXISTS email_jobs_supported_type;
   ALTER TABLE email_jobs ADD CONSTRAINT email_jobs_supported_type CHECK(email_type IN
    ('quary_acknowledgement','quary_status','first_payment','payment_receipt','itinerary_followup','booking_confirmation'));
 END IF;
END $$;

CREATE TABLE IF NOT EXISTS bookings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 branch_id uuid NOT NULL REFERENCES branches ON DELETE CASCADE,
 quary_id uuid NOT NULL REFERENCES quaries ON DELETE CASCADE,
 itinerary_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('hotel','transport')),
 resource_id uuid NOT NULL,
 start_date date NOT NULL,
 end_date date NOT NULL CHECK(end_date >= start_date),
 details jsonb NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sent','confirmed','rejected')),
 response jsonb,
 token_hash text UNIQUE,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
 request_id uuid NOT NULL,
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 sent_at timestamptz,
 responded_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (quary_id, request_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS bookings_unique_active ON bookings(quary_id,kind,resource_id,start_date,end_date) WHERE status <> 'rejected';

CREATE TABLE IF NOT EXISTS whatsapp_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 branch_id uuid NOT NULL REFERENCES branches ON DELETE CASCADE,
 quary_id uuid NOT NULL REFERENCES quaries ON DELETE CASCADE,
 booking_id uuid REFERENCES bookings ON DELETE CASCADE,
 email_job_id uuid REFERENCES email_jobs ON DELETE CASCADE,
 recipient_name text NOT NULL,
 recipient_phone text,
 notification_type text NOT NULL,
 content text NOT NULL,
 template_params jsonb NOT NULL,
 campaign_name text,
 provider_message_id text UNIQUE,
 status text NOT NULL DEFAULT 'generated' CHECK(status IN ('generated','sending','sent','delivered','read','failed','unknown','received')),
 failure_reason text,
 attachment text,
 media_token uuid UNIQUE,
 media_expires_at timestamptz,
 event_key text NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 sent_at timestamptz,
 next_attempt_at timestamptz DEFAULT now()
);
ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS previous_attempts jsonb NOT NULL DEFAULT '[]';
CREATE INDEX IF NOT EXISTS whatsapp_history ON whatsapp_messages(quary_id,created_at);
CREATE INDEX IF NOT EXISTS whatsapp_ready ON whatsapp_messages(next_attempt_at) WHERE status='generated';
CREATE INDEX IF NOT EXISTS whatsapp_pending_jobs ON email_jobs(whatsapp_after) WHERE whatsapp_pending;
