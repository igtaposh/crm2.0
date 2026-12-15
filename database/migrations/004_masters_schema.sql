
CREATE TABLE IF NOT EXISTS destinations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),   
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE CASCADE,
    title VARCHAR(150) NOT NULL,
    slug VARCHAR(150) NOT NULL,
    state VARCHAR(150) NOT NULL,
    country VARCHAR(100) DEFAULT 'india',
    latitude TEXT NOT NULL,
    longitude TEXT NOT NULL,
    description TEXT NOT NULL,
    cover_image_link TEXT NOT NULL,
    images_link JSONB DEFAULT '[]'::JSONB,
    notes TEXT,
    status VARCHAR(150) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS hotel_vendors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),   
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    slug VARCHAR(150) NOT NULL,
    email VARCHAR(255) CHECK (email IS NULL OR email ~ '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'),
    phone VARCHAR(30) NOT NULL CHECK (phone ~ '^[6-9]\d{9}$'),
    address TEXT,
    notes TEXT,
    status VARCHAR(150) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hotel_vendor_destinations (
    vendor_id UUID NOT NULL REFERENCES hotel_vendors(id) ON DELETE CASCADE,
    destination_id UUID NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,

    PRIMARY KEY (vendor_id, destination_id)
);

CREATE TABLE IF NOT EXISTS hotels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),   
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE CASCADE,
    destinations UUID NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
    vendor UUID NOT NULL REFERENCES hotel_vendors(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    slug VARCHAR(150) NOT NULL,
    phone VARCHAR(30) CHECK ( phone ~ '^[6-9]\d{9}$'),
    stars INTEGER NOT NULL DEFAULT 0 CHECK (stars IN (1, 2, 3, 4, 5)),
    cover_image_link TEXT NOT NULL,
    images_link JSONB DEFAULT '[]'::JSONB,
    price_valid_from DATE NOT NULL,
    price_valid_to DATE NOT NULL CHECK (price_valid_to >= price_valid_from),
    base_price INTEGER NOT NULL DEFAULT 0 CHECK (base_price >= 0),
    currency VARCHAR(3) DEFAULT 'inr',
    description TEXT,
    status VARCHAR(150) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transport_operators (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),   
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    slug VARCHAR(150) NOT NULL,
    phone VARCHAR(30) NOT NULL CHECK (phone ~ '^[6-9]\d{9}$'),
    address TEXT,
    description TEXT,
    status VARCHAR(150) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS transports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),   
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE CASCADE,
    operator UUID NOT NULL REFERENCES transport_operators(id) ON DELETE CASCADE,
    vehicle_type VARCHAR(150) NOT NULL,
    vehicle_name VARCHAR(150) NOT NULL,
    slug VARCHAR(150) NOT NULL,
    vehicle_number VARCHAR(15) NOT NULL,
    location VARCHAR(100),
    destination_from VARCHAR(150),
    destination_to VARCHAR(150),
    phone VARCHAR(30) CHECK ( phone ~ '^[6-9]\d{9}$'),
    stars INTEGER DEFAULT 0 CHECK (stars BETWEEN 0 AND 5),
    cover_image_link TEXT NOT NULL,
    images_link JSONB DEFAULT '[]'::JSONB,
    price_valid_from DATE NOT NULL,
    price_valid_to DATE NOT NULL CHECK (price_valid_to >= price_valid_from),
    base_price INTEGER NOT NULL DEFAULT 0 CHECK (base_price >= 0),
    currency VARCHAR(3) DEFAULT 'inr',
    description TEXT,
    status VARCHAR(150) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE CASCADE,
    title VARCHAR(150) NOT NULL,
    slug VARCHAR(150) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(150) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS terms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE CASCADE,
    title VARCHAR(150) NOT NULL,
    slug VARCHAR(150) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(150) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS clients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE CASCADE,
    client_type VARCHAR(50) DEFAULT 'individual' CHECK ( client_type IN ('individual','agent','corporate')),
    name VARCHAR(200) NOT NULL,
    slug VARCHAR(200) NOT NULL,
    company_name VARCHAR(200),
    email VARCHAR(255) CHECK (email IS NULL OR email ~ '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'),
    phone VARCHAR(30) CHECK ( phone IS NULL OR phone ~ '^[6-9]\d{9}$'),
    gstin VARCHAR(15) CHECK (gstin IS NULL OR gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
    address TEXT,
    city VARCHAR(150) NOT NULL,
    state VARCHAR(100) NOT NULL,
    country VARCHAR(100) DEFAULT 'india',
    notes TEXT,
    status VARCHAR(150) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    
);




