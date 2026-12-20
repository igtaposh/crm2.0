
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),   
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE CASCADE,
    slug VARCHAR(150) NOT NULL,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE CHECK (email ~ '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'),
    phone VARCHAR(30) CHECK (phone IS NULL OR phone ~ '^[6-9]\d{9}$'),
    password_hash TEXT NOT NULL,
    designation VARCHAR(100),
    status VARCHAR(150) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive', 'suspended')),
    email_verified BOOLEAN DEFAULT false,
    last_login_at TIMESTAMPTZ,
    login_failed_attempts INTEGER DEFAULT 0,
    session_version INTEGER NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS user_otps (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose TEXT CHECK (purpose IN ('verify','reset')),
    otp_hash TEXT NOT NULL,
    email VARCHAR(255),
    expires_at TIMESTAMP NOT NULL DEFAULT (NOW() + INTERVAL '10 minutes')
);

CREATE TABLE IF NOT EXISTS permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    module VARCHAR(100) NOT NULL
        CHECK (module IN('hotels', 'clients', 'destinations','quaries','transports', 'policies','terms', 'payments', 'users', 'organization', 'branches', 'invoices', 'roles', 'vendors', 'operators', 'itineraries', 'bookings')),
    action VARCHAR(50) NOT NULL
        CHECK (action IN('create','read','update','delete')),
    description TEXT
);


CREATE TABLE IF NOT EXISTS user_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id UUID NOT NULL REFERENCES user_roles(id) ON DELETE CASCADE,
    permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,

    PRIMARY KEY (role_id, permission_id)
);





