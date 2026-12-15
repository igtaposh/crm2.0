
CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    quary_id UUID NOT NULL REFERENCES quaries(id) ON DELETE CASCADE,
    type VARCHAR(100) NOT NULL DEFAULT 'credit' CHECK (type IN('credit','debit')),
    idempotency_key UUID NOT NULL,
    payment_no VARCHAR(200) NOT NULL UNIQUE,
    payment_method VARCHAR(100) NOT NULL CHECK (payment_method IN ('cash','upi','neft', 'rtgs','cheque','gateway')),
    fulfield_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(3) DEFAULT 'INR',
    status VARCHAR(100) DEFAULT 'initiated' CHECK (status IN ( 'initiated','pending','success','failed','refunded')) ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,

    UNIQUE (quary_id, idempotency_key)
);


CREATE TABLE IF NOT EXISTS invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    quary_id UUID NOT NULL REFERENCES quaries(id) ON DELETE CASCADE,
    fulfield_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    client UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    payment_no VARCHAR(200) NOT NULL UNIQUE,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    payment_method VARCHAR(100) NOT NULL CHECK (payment_method IN ('cash','upi','neft', 'rtgs','cheque','gateway')),
    due_amount NUMERIC(12, 2) NOT NULL CHECK (due_amount >= 0),
    currency VARCHAR(3) DEFAULT 'INR',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);