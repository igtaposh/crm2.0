-- Keep existing coordinates intact on older installations.
DO $$
BEGIN
  IF EXISTS (SELECT FROM information_schema.columns WHERE table_schema=current_schema()
             AND table_name='destinations' AND column_name='latitude' AND is_nullable='NO') THEN
    ALTER TABLE destinations ALTER COLUMN latitude DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT FROM information_schema.columns WHERE table_schema=current_schema()
             AND table_name='destinations' AND column_name='longitude' AND is_nullable='NO') THEN
    ALTER TABLE destinations ALTER COLUMN longitude DROP NOT NULL;
  END IF;
END $$;
