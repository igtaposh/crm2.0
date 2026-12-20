-- Keep referenced data available for historical reads. Ordinary lists and
-- writes use these simple, automatically updatable views.
DO $$
DECLARE
  resource text;
BEGIN
  FOREACH resource IN ARRAY ARRAY['clients','destinations','hotel_vendors','hotels',
    'transport_operators','transports','policies','terms','itineraries','quaries']
  LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS deleted_at timestamptz',resource);
    IF resource <> 'itineraries' THEN
      EXECUTE format('ALTER TABLE %I
        ADD COLUMN IF NOT EXISTS creator_id uuid REFERENCES users(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS creator_name text',resource);
    END IF;
    EXECUTE format('CREATE OR REPLACE VIEW %I AS SELECT * FROM %I WHERE deleted_at IS NULL',
       'active_' || resource,resource);
  END LOOP;
END $$;
