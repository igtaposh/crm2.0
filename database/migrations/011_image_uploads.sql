-- One row per asset. Existing cover and ordered gallery URLs remain unchanged.
CREATE TABLE IF NOT EXISTS image_uploads (
    public_id TEXT PRIMARY KEY,
    organization_id UUID NOT NULL,
    user_id UUID NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('hotels','destinations','transports','itineraries')),
    record_id UUID,
    image_url TEXT UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    cleanup_at TIMESTAMPTZ DEFAULT NOW() + INTERVAL '2 hours'
);
CREATE INDEX IF NOT EXISTS image_uploads_record ON image_uploads (purpose, record_id);
CREATE INDEX IF NOT EXISTS image_uploads_cleanup ON image_uploads (cleanup_at) WHERE cleanup_at IS NOT NULL;

-- Queue removal in the same transaction, including cascaded record deletes.
CREATE OR REPLACE FUNCTION queue_removed_images() RETURNS trigger AS $$
BEGIN
    UPDATE image_uploads
    SET cleanup_at = NOW()
    WHERE purpose = TG_TABLE_NAME AND record_id = OLD.id AND image_url IS NOT NULL
      AND cleanup_at IS NULL
      AND (TG_OP = 'DELETE' OR (
          image_url IS DISTINCT FROM NEW.cover_image_link
          AND NOT (COALESCE(NEW.images_link, '[]'::jsonb) ? image_url)
      ));
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE module TEXT;
BEGIN
    FOREACH module IN ARRAY ARRAY['hotels','destinations','transports','itineraries'] LOOP
        EXECUTE format('CREATE OR REPLACE TRIGGER removed_images
            AFTER UPDATE OF cover_image_link, images_link OR DELETE ON %I
            FOR EACH ROW EXECUTE FUNCTION queue_removed_images()', module);
    END LOOP;
END $$;
