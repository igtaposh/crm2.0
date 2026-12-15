-- Older installations checked role names against status.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conrelid = 'users'::regclass
    AND conname = 'users_status_check' AND pg_get_constraintdef(oid) LIKE '%admin%'
  ) THEN
    ALTER TABLE users DROP CONSTRAINT users_status_check;
    ALTER TABLE users ADD CONSTRAINT users_role_check
      CHECK (role IN ('admin','user','sales','service','accounts','etc','other'));
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conrelid = 'permissions'::regclass
    AND conname = 'permissions_module_check'
    AND pg_get_constraintdef(oid) LIKE '%organization, branches%'
    AND pg_get_constraintdef(oid) NOT LIKE '%''branches''%'
  ) THEN
    ALTER TABLE permissions DROP CONSTRAINT permissions_module_check;
    ALTER TABLE permissions ADD CONSTRAINT permissions_module_check
      CHECK (module IN ('hotels','clients','destinations','quaries','transports',
        'policies','terms','payments','users','organization','branches','invoices','organization, branches'));
  END IF;
END $$;

ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE super_admins ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_otps ADD COLUMN IF NOT EXISTS purpose TEXT CHECK (purpose IN ('verify','reset'));
ALTER TABLE user_otps ADD COLUMN IF NOT EXISTS email VARCHAR(255);
