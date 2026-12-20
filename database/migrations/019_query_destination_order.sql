-- Keep the destination order selected in the query drawer.
ALTER TABLE quary_destinations ADD COLUMN IF NOT EXISTS visit_order integer;
