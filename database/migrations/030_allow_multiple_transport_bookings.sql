DROP INDEX IF EXISTS bookings_unique_active;

CREATE UNIQUE INDEX IF NOT EXISTS bookings_unique_active
  ON bookings(quary_id, kind, resource_id, start_date, end_date)
  WHERE status <> 'rejected' AND kind = 'hotel';
