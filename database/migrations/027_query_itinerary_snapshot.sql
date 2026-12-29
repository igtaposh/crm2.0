ALTER TABLE quaries
  ADD COLUMN IF NOT EXISTS itinerary_snapshot JSONB;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'quaries'::regclass
      AND conname = 'quaries_itinerary_id_fkey'
      AND confdeltype <> 'n'
  ) THEN
    ALTER TABLE quaries DROP CONSTRAINT quaries_itinerary_id_fkey;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'quaries'::regclass
      AND conname = 'quaries_itinerary_id_fkey'
  ) THEN
    ALTER TABLE quaries
      ADD CONSTRAINT quaries_itinerary_id_fkey
      FOREIGN KEY (itinerary_id) REFERENCES itineraries(id) ON DELETE SET NULL;
  END IF;
END $$;
