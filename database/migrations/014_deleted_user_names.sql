-- Delete the account, keeping only its display name on existing business records.
ALTER TABLE itineraries ADD COLUMN IF NOT EXISTS deleted_user_name text;
ALTER TABLE quaries ADD COLUMN IF NOT EXISTS deleted_user_name text;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS deleted_user_name text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS deleted_user_name text;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS deleted_user_name text;

-- Older installations may lack some user foreign keys. Keep any old orphan
-- records while enforcing the relationship for future writes.
DO $$
DECLARE
  item record;
  fk_name text;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('itineraries','user_id'),
    ('quaries','assigned_to'),
    ('payments','fulfield_by'),
    ('invoices','fulfield_by'),
    ('bookings','created_by')
  ) AS links(table_name, column_name)
  LOOP
    fk_name := item.table_name || '_' || item.column_name || '_fkey';
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
      WHERE conrelid=item.table_name::regclass AND conname=fk_name AND confdeltype='n') THEN
      EXECUTE format('ALTER TABLE %I ALTER COLUMN %I DROP NOT NULL,
        DROP CONSTRAINT IF EXISTS %I', item.table_name,item.column_name,fk_name);
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I)
        REFERENCES users(id) ON DELETE SET NULL NOT VALID',item.table_name,fk_name,item.column_name);
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION preserve_deleted_user_name() RETURNS trigger AS $$
BEGIN
  UPDATE itineraries SET deleted_user_name=OLD.name
    WHERE user_id=OLD.id AND organization_id=OLD.organization_id;
  UPDATE quaries SET deleted_user_name=OLD.name
    WHERE assigned_to=OLD.id AND organization_id=OLD.organization_id;
  UPDATE payments SET deleted_user_name=OLD.name
    WHERE fulfield_by=OLD.id AND organization_id=OLD.organization_id;
  UPDATE invoices SET deleted_user_name=OLD.name
    WHERE fulfield_by=OLD.id AND organization_id=OLD.organization_id;
  UPDATE bookings SET deleted_user_name=OLD.name
    WHERE created_by=OLD.id AND organization_id=OLD.organization_id;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER preserve_user_history BEFORE DELETE ON users
FOR EACH ROW EXECUTE FUNCTION preserve_deleted_user_name();
