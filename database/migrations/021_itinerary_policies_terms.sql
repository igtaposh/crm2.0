-- Migrations run at startup. Import the original single selections just once.
DO $$
BEGIN
  IF to_regclass('itinerary_policies') IS NULL THEN
    CREATE TABLE itinerary_policies (
      itinerary_id uuid REFERENCES itineraries(id) ON DELETE CASCADE,
      policy_id uuid REFERENCES policies(id) ON DELETE RESTRICT,
      position integer NOT NULL CHECK (position > 0),
      PRIMARY KEY (itinerary_id, policy_id),
      UNIQUE (itinerary_id, position)
    );
    INSERT INTO itinerary_policies
    SELECT i.id,p.id,1 FROM itineraries i JOIN policies p
      ON p.id=i.policy AND p.organization_id=i.organization_id;
  END IF;
  IF to_regclass('itinerary_terms') IS NULL THEN
    CREATE TABLE itinerary_terms (
      itinerary_id uuid REFERENCES itineraries(id) ON DELETE CASCADE,
      term_id uuid REFERENCES terms(id) ON DELETE RESTRICT,
      position integer NOT NULL CHECK (position > 0),
      PRIMARY KEY (itinerary_id, term_id),
      UNIQUE (itinerary_id, position)
    );
    INSERT INTO itinerary_terms
    SELECT i.id,t.id,1 FROM itineraries i JOIN terms t
      ON t.id=i.term AND t.organization_id=i.organization_id;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS itinerary_days_by_number ON itinerary_days(itinerary_id,day_number);

-- Use the same ordered lists for the planner, itinerary details and customer PDFs.
CREATE OR REPLACE VIEW itinerary_documents AS
SELECT i.id AS itinerary_id, i.organization_id,
  COALESCE((
    SELECT json_agg(json_build_object('id',p.id,'title',p.title,'description',p.description,
      'deleted_at',p.deleted_at) ORDER BY ip.position)
    FROM itinerary_policies ip JOIN policies p ON p.id=ip.policy_id
    WHERE ip.itinerary_id=i.id AND p.organization_id=i.organization_id
  ),'[]') AS policies,
  COALESCE((
    SELECT json_agg(json_build_object('id',t.id,'title',t.title,'description',t.description,
      'deleted_at',t.deleted_at) ORDER BY it.position)
    FROM itinerary_terms it JOIN terms t ON t.id=it.term_id
    WHERE it.itinerary_id=i.id AND t.organization_id=i.organization_id
  ),'[]') AS terms
FROM itineraries i;
