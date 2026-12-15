CREATE TABLE IF NOT EXISTS itineraries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    user_id UUID NOT NULL  REFERENCES users(id) ON DELETE CASCADE,
    destinations UUID NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
    hotel UUID REFERENCES hotels(id) ON DELETE CASCADE,
    transport UUID REFERENCES transports(id) ON DELETE CASCADE,
    policy UUID REFERENCES policies(id) ON DELETE CASCADE,
    term UUID REFERENCES terms(id) ON DELETE CASCADE,
    name VARCHAR(200) NOT NULL,
    slug VARCHAR(200) NOT NULL,
    start_date DATE NOT NULL CHECK (start_date >= CURRENT_DATE),
    end_date DATE NOT NULL CHECK (end_date >= start_date),
    adults INTEGER NOT NULL CHECK (adults >= 0),
    childs INTEGER NOT NULL CHECK ( childs >= 0),
    cover_image_link TEXT,
    images_link JSONB DEFAULT '[]'::JSONB,
    notes TEXT,
    base_price INTEGER DEFAULT 0,
    currency VARCHAR(3) DEFAULT 'inr',
    inclusions JSONB,
    exclusions JSONB,
    status VARCHAR(150) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive', 'suspended')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    
);


CREATE TABLE IF NOT EXISTS itinerary_days (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),   
    itinerary_id UUID NOT NULL REFERENCES itineraries(id) ON DELETE CASCADE,
    day_number INTEGER NOT NULL CHECK (day_number >= 0),
    title VARCHAR(200),
    description TEXT,
    starting_point VARCHAR(150),
    ending_point VARCHAR(150),
    distance_km DECIMAL(8,2) CHECK (distance_km >= 0),
    travel_duration VARCHAR(50)
);

CREATE TABLE IF NOT EXISTS itinerary_destinations (
    itinerary_id UUID NOT NULL REFERENCES itineraries(id) ON DELETE CASCADE,
    destination_id UUID NOT NULL REFERENCES destinations(id) ON DELETE RESTRICT,
    visit_order INTEGER NOT NULL CHECK (visit_order >= 1),

    PRIMARY KEY (itinerary_id, destination_id),
    UNIQUE (itinerary_id, visit_order)
);

CREATE TABLE IF NOT EXISTS itinerary_hotels (
    itinerary_id UUID NOT NULL REFERENCES itineraries(id) ON DELETE CASCADE,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE RESTRICT,
    checkin_order INTEGER NOT NULL CHECK (checkin_order >= 1),

    PRIMARY KEY (itinerary_id, hotel_id),
    UNIQUE (itinerary_id, checkin_order)
);