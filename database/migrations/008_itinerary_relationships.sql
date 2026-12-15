CREATE TABLE IF NOT EXISTS itinerary_destinations (
    itinerary_id UUID NOT NULL REFERENCES itineraries(id) ON DELETE CASCADE,
    destination_id UUID NOT NULL REFERENCES destinations(id) ON DELETE RESTRICT,
    visit_order INTEGER NOT NULL CHECK (visit_order >= 1),
    PRIMARY KEY (itinerary_id, destination_id),
    UNIQUE (itinerary_id, visit_order)
);

CREATE TABLE IF NOT EXISTS itinerary_hotels (
    itinerary_id UUID NOT NULL REFERENCES itineraries(id) ON DELETE CASCADE,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE RESTRICT,
    checkin_order INTEGER NOT NULL CHECK (checkin_order >= 1),
    PRIMARY KEY (itinerary_id, hotel_id),
    UNIQUE (itinerary_id, checkin_order)
);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'itineraries'
          AND column_name = 'destinations'
    ) THEN
        EXECUTE $migration$
            INSERT INTO itinerary_destinations
                (itinerary_id, destination_id, visit_order)
            SELECT
                i.id,
                i.destinations,
                COALESCE((
                    SELECT MAX(existing.visit_order) + 1
                    FROM itinerary_destinations existing
                    WHERE existing.itinerary_id = i.id
                ), 1)
            FROM itineraries i
            WHERE i.destinations IS NOT NULL
              AND NOT EXISTS (
                  SELECT 1
                  FROM itinerary_destinations existing
                  WHERE existing.itinerary_id = i.id
                    AND existing.destination_id = i.destinations
              )
        $migration$;

        EXECUTE 'ALTER TABLE itineraries DROP COLUMN IF EXISTS destinations';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'itineraries'
          AND column_name = 'hotel'
    ) THEN
        EXECUTE $migration$
            INSERT INTO itinerary_hotels
                (itinerary_id, hotel_id, checkin_order)
            SELECT
                i.id,
                i.hotel,
                COALESCE((
                    SELECT MAX(existing.checkin_order) + 1
                    FROM itinerary_hotels existing
                    WHERE existing.itinerary_id = i.id
                ), 1)
            FROM itineraries i
            WHERE i.hotel IS NOT NULL
              AND NOT EXISTS (
                  SELECT 1
                  FROM itinerary_hotels existing
                  WHERE existing.itinerary_id = i.id
                    AND existing.hotel_id = i.hotel
              )
        $migration$;

        EXECUTE 'ALTER TABLE itineraries DROP COLUMN IF EXISTS hotel';
    END IF;
END
$$;

CREATE INDEX IF NOT EXISTS itinerary_destinations_destination_id_idx
    ON itinerary_destinations(destination_id);

CREATE INDEX IF NOT EXISTS itinerary_hotels_hotel_id_idx
    ON itinerary_hotels(hotel_id);

ALTER TABLE itineraries
    DROP CONSTRAINT IF EXISTS itineraries_start_date_check;
