-- A null organization identifies a shared, read-only role.
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS organization_id UUID
    REFERENCES organizations(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS shared_role_name ON user_roles(lower(name))
    WHERE organization_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS custom_role_name ON user_roles(organization_id, lower(name));

ALTER TABLE permissions DROP CONSTRAINT IF EXISTS permissions_module_check;
UPDATE permissions SET module = 'roles' WHERE module = 'permissions';
-- Booking actions now follow hotel and transport access. Role links cascade.
DELETE FROM permissions WHERE module = 'bookings';
ALTER TABLE permissions ADD CONSTRAINT permissions_module_check CHECK (module IN (
    'organization','branches','users','roles','quaries','itineraries','payments','invoices',
    'hotels','vendors','transports','operators','destinations','terms','policies','clients'
));

-- Only installation creates permissions. Role forms only link existing IDs.
INSERT INTO permissions(module, action)
SELECT module_name, action_name
FROM unnest(ARRAY['organization','branches','users','roles','quaries','itineraries',
    'payments','invoices','hotels','vendors','transports','operators','destinations',
    'terms','policies','clients']) AS module_name
CROSS JOIN unnest(ARRAY['create','read','update','delete']) AS action_name
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE module = module_name AND action = action_name);

INSERT INTO user_roles(name) VALUES ('Admin'), ('Sales'), ('Service'), ('Accounts')
ON CONFLICT DO NOTHING;

-- Refresh only the four shared templates.
DELETE FROM role_permissions WHERE role_id IN (
    SELECT id FROM user_roles WHERE organization_id IS NULL
    AND lower(name) IN ('admin','sales','service','accounts')
);
INSERT INTO role_permissions(role_id, permission_id)
SELECT r.id, p.id FROM user_roles r CROSS JOIN permissions p
WHERE r.organization_id IS NULL AND CASE lower(r.name)
    WHEN 'admin' THEN p.module IN ('organization','branches','users','roles')
    WHEN 'sales' THEN p.module IN ('quaries','itineraries','invoices')
        OR (p.module = 'payments' AND p.action = 'read')
    WHEN 'service' THEN p.module IN ('hotels','vendors','transports','operators','destinations','terms','policies')
        OR (p.module = 'quaries' AND p.action IN ('read','update','delete'))
    WHEN 'accounts' THEN p.module IN ('payments','invoices') AND p.action = 'read'
    ELSE false END;

ALTER TABLE users ADD COLUMN IF NOT EXISTS role_id UUID REFERENCES user_roles(id);

-- Upgrade old accounts once. Preserve individual grants for nonstandard roles.
DO $$
DECLARE employee RECORD;
DECLARE custom_id UUID;
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
               AND table_name = 'users' AND column_name = 'role') THEN
        UPDATE users u SET role_id = r.id FROM user_roles r
        WHERE r.organization_id IS NULL AND lower(r.name) = lower(u.role) AND u.role_id IS NULL;
        FOR employee IN SELECT id, organization_id FROM users WHERE role_id IS NULL LOOP
            INSERT INTO user_roles(name, organization_id)
            VALUES ('Imported ' || employee.id, employee.organization_id) RETURNING id INTO custom_id;
            INSERT INTO role_permissions(role_id, permission_id)
            SELECT DISTINCT custom_id, permission_id FROM user_permissions WHERE user_id = employee.id;
            UPDATE users SET role_id = custom_id WHERE id = employee.id;
        END LOOP;
        ALTER TABLE users DROP COLUMN role;
    END IF;
END $$;
ALTER TABLE users ALTER COLUMN role_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS users_role_id ON users(role_id);
