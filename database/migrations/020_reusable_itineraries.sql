-- Keep historical itinerary values intact. New trips use the query dates and guests.
ALTER TABLE itineraries
  ALTER COLUMN start_date DROP NOT NULL,
  ALTER COLUMN end_date DROP NOT NULL,
  ALTER COLUMN adults DROP NOT NULL,
  ALTER COLUMN childs DROP NOT NULL;

-- Startup runs every migration again. Copy historical selections only once.
DO $$
BEGIN
  IF to_regclass('quary_hotels') IS NULL THEN
    CREATE TABLE quary_hotels (
      quary_id uuid REFERENCES quaries(id) ON DELETE CASCADE,
      hotel_id uuid REFERENCES hotels(id) ON DELETE RESTRICT,
      checkin_order integer NOT NULL CHECK(checkin_order > 0),
      PRIMARY KEY(quary_id, hotel_id),
      UNIQUE(quary_id, checkin_order)
    );
    INSERT INTO quary_hotels
    SELECT q.id,h.hotel_id,h.checkin_order FROM quaries q
    JOIN itinerary_hotels h ON h.itinerary_id=q.itinerary_id
    JOIN hotels hotel ON hotel.id=h.hotel_id AND hotel.organization_id=q.organization_id;
  END IF;
  IF to_regclass('quary_transport') IS NULL THEN
    CREATE TABLE quary_transport (
      quary_id uuid PRIMARY KEY REFERENCES quaries(id) ON DELETE CASCADE,
      transport_id uuid NOT NULL REFERENCES transports(id) ON DELETE RESTRICT
    );
    INSERT INTO quary_transport
    SELECT q.id,i.transport FROM quaries q
    JOIN itineraries i ON i.id=q.itinerary_id AND i.organization_id=q.organization_id
    JOIN transports t ON t.id=i.transport AND t.organization_id=q.organization_id;
  END IF;
END $$;
