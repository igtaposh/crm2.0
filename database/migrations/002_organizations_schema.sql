
CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),   
    name VARCHAR(200) NOT NULL,
    legal_name VARCHAR(250),
    slug VARCHAR(200) NOT NULL,
    email VARCHAR(255) CHECK (email IS NULL OR email ~ '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'),
    phone VARCHAR(30) CHECK (phone IS NULL OR phone ~ '^[6-9]\d{9}$'),
    website VARCHAR(255),
    gstin VARCHAR(15) CHECK (gstin IS NULL OR gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
    pan VARCHAR(10) CHECK (pan IS NULL OR pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
    currency CHAR(3) DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
    timezone VARCHAR(60) NOT NULL DEFAULT 'Asia/Kolkata',
    status VARCHAR(150) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive', 'suspended')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS branches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID  NOT NULL  REFERENCES organizations(id) ON DELETE CASCADE,
    branch_name VARCHAR(150) NOT NULL,
    slug VARCHAR(150) NOT NULL ,
    email VARCHAR(255) CHECK (email IS NULL OR email ~ '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'),
    phone VARCHAR(30) CHECK (phone IS NULL OR phone ~ '^[6-9]\d{9}$'),
    address TEXT,
    city VARCHAR(150) NOT NULL,
    state VARCHAR(100) NOT NULL,
    country VARCHAR(100)  DEFAULT 'india',
    gstin VARCHAR(15) CHECK (gstin IS NULL OR gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
    is_head_office BOOLEAN DEFAULT false,
    status VARCHAR(150) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT unique_branch_slug_per_organization UNIQUE (organization_id, slug)

);

CREATE TABLE IF NOT EXISTS organization_update_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID  NOT NULL  REFERENCES organizations(id) ON DELETE CASCADE,
    requested_data JSONB NOT NULL CHECK(requested_data <> '{}'::jsonb),
    status VARCHAR(100) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected', 'cancelled')),
    remark TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ,
    rejected_at TIMESTAMPTZ
);
