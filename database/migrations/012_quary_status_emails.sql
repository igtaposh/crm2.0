-- Migrations run at every startup. Replace the old check only once.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'email_jobs'::regclass
          AND conname = 'email_jobs_supported_type'
    ) THEN
        ALTER TABLE email_jobs DROP CONSTRAINT IF EXISTS email_jobs_email_type_check;
        ALTER TABLE email_jobs ADD CONSTRAINT email_jobs_supported_type
            CHECK (email_type IN (
                'quary_acknowledgement', 'first_payment', 'payment_receipt',
                'itinerary_followup', 'quary_status'
            ));
    END IF;
END $$;

-- A trip can be marked completed after its start date. Validate the start
-- date only when creating a trip or changing that date.
CREATE OR REPLACE FUNCTION validate_quary_start_date() RETURNS trigger AS $$
BEGIN
    IF NEW.date_from < CURRENT_DATE
       AND (TG_OP = 'INSERT' OR NEW.date_from IS DISTINCT FROM OLD.date_from) THEN
        RAISE EXCEPTION 'Travel start date cannot be in the past.'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER check_quary_start_date
BEFORE INSERT OR UPDATE OF date_from ON quaries
FOR EACH ROW EXECUTE FUNCTION validate_quary_start_date();

ALTER TABLE quaries DROP CONSTRAINT IF EXISTS quaries_date_from_check;
