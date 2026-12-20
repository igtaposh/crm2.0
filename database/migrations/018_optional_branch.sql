-- A user without a branch creates organization-level records.
ALTER TABLE quaries ALTER COLUMN branch_id DROP NOT NULL;
ALTER TABLE itineraries ALTER COLUMN branch_id DROP NOT NULL;

-- These records inherit their branch from the query.
ALTER TABLE payments ALTER COLUMN branch_id DROP NOT NULL;
ALTER TABLE invoices ALTER COLUMN branch_id DROP NOT NULL;
ALTER TABLE bookings ALTER COLUMN branch_id DROP NOT NULL;
ALTER TABLE whatsapp_messages ALTER COLUMN branch_id DROP NOT NULL;
