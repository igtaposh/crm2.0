CREATE TABLE IF NOT EXISTS quaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    client UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    quary_no VARCHAR(200) NOT NULL UNIQUE,
    travel_month VARCHAR(100) NOT NULL,
    date_from DATE NOT NULL CHECK (date_from >= CURRENT_DATE),
    date_to DATE NOT NULL CHECK (date_to >= date_from),
    adults INTEGER NOT NULL CHECK (adults >= 0),
    childs INTEGER NOT NULL CHECK (childs >= 0),
    remark TEXT,
    itinerary_id UUID REFERENCES itineraries(id) ON DELETE CASCADE,
    assigned_to UUID REFERENCES users(id) ON DELETE CASCADE,
    pickup_location VARCHAR(150),
    drop_location VARCHAR(150),
    sub_total NUMERIC(12, 2) NOT NULL CHECK (sub_total > 0),
    discount INTEGER,
    tax_amount NUMERIC(12, 2) NOT NULL CHECK (tax_amount > 0),
    final_amount NUMERIC(12, 2) NOT NULL CHECK (final_amount > 0),
    currency VARCHAR(3) DEFAULT 'inr', 
    payment_status VARCHAR(150)  DEFAULT 'pending' CHECK (payment_status IN ('paid','partial', 'refunded', 'completed', 'cancelled', 'pending')),
    partial_paid_amount INTEGER,
    payment_method VARCHAR(100) CHECK (payment_method IN ('cash','upi','neft', 'rtgs','cheque','gateway')),
    status VARCHAR(150) NOT NULL DEFAULT 'draft' CHECK (status IN ('pending','confirmed', 'ongoing', 'completed', 'cancelled', 'draft')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    
);

CREATE TABLE IF NOT EXISTS quary_destinations (
    quary_id UUID NOT NULL REFERENCES quaries(id) ON DELETE CASCADE,
    destination_id UUID NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,

    PRIMARY KEY (quary_id, destination_id)
);