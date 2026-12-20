DO $$
BEGIN
  IF to_regclass('transport_destinations') IS NULL THEN
    CREATE TABLE transport_destinations (
      transport_id uuid NOT NULL REFERENCES transports(id) ON DELETE CASCADE,
      destination_id uuid NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
      position integer NOT NULL,
      PRIMARY KEY (transport_id, destination_id)
    );
    -- Import only unambiguous legacy names. Keep the old values for historical records.
    IF EXISTS (SELECT FROM information_schema.columns WHERE table_schema=current_schema()
               AND table_name='transports' AND column_name='destination_from') THEN
      INSERT INTO transport_destinations
      SELECT t.id, (array_agg(d.id))[1], route.position
      FROM transports t
      CROSS JOIN LATERAL unnest(ARRAY[t.destination_from,t.destination_to])
        WITH ORDINALITY AS route(title,position)
      JOIN active_destinations d ON d.organization_id=t.organization_id
        AND (d.branch_id IS NULL OR d.branch_id=t.branch_id)
        AND lower(trim(d.title))=lower(trim(route.title))
      GROUP BY t.id, route.position HAVING count(*)=1
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;
END $$;

CREATE OR REPLACE VIEW transport_coverage AS
SELECT td.transport_id, array_agg(d.id ORDER BY td.position) AS destination_ids,
       string_agg(d.title, ', ' ORDER BY td.position) AS destination_names
FROM transport_destinations td
JOIN active_destinations d ON d.id=td.destination_id
GROUP BY td.transport_id;
