ALTER TABLE quaries
    ALTER COLUMN sub_total DROP NOT NULL,
    ALTER COLUMN tax_amount DROP NOT NULL,
    ALTER COLUMN final_amount DROP NOT NULL;

CREATE TABLE IF NOT EXISTS email_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    quary_id UUID NOT NULL REFERENCES quaries(id) ON DELETE CASCADE,
    payment_no VARCHAR(200),
    email_type VARCHAR(50) NOT NULL CHECK (
        email_type IN (
            'quary_acknowledgement',
            'first_payment',
            'payment_receipt',
            'itinerary_followup'
        )
    ),
    idempotency_key VARCHAR(250) NOT NULL UNIQUE,
    recipient VARCHAR(255),
    payload JSONB NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (
        status IN (
            'pending',
            'processing',
            'waiting_itinerary',
            'accepted',
            'failed'
        )
    ),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    locked_at TIMESTAMPTZ,
    last_error TEXT,
    provider_message_id VARCHAR(250),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    accepted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS email_jobs_ready_idx
    ON email_jobs(status, next_attempt_at, created_at);

CREATE INDEX IF NOT EXISTS email_jobs_quary_type_idx
    ON email_jobs(quary_id, email_type, status);

CREATE INDEX IF NOT EXISTS payments_successful_credit_quary_idx
    ON payments(organization_id, quary_id)
    WHERE type = 'credit' AND status = 'success';
