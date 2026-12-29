export const get_quary_email_snapshot = async (
  db,
  organization_id,
  quary_id,
) => {
  const result = await db.query(
    `SELECT
       q.id,
       q.organization_id,
       q.branch_id,
       q.client,
       q.quary_no,
       q.travel_month,
       q.date_from,
       q.date_to,
       q.adults,
       q.childs,
       q.itinerary_id,
       q.itinerary_snapshot,
       q.assigned_to,
       q.pickup_location,
       q.drop_location,
       q.sub_total,
       q.discount,
       q.tax_amount,
       q.final_amount,
       q.currency,
       q.status,
       q.payment_status,
       q.created_at,
       c.name AS client_name,
       c.company_name AS client_company_name,
       c.email AS client_email,
       c.phone AS client_phone,
       c.address AS client_address,
       c.city AS client_city,
       c.state AS client_state,
       c.country AS client_country,
       c.gstin AS client_gstin,
       o.name AS organization_name,
       o.email AS organization_email,
       o.phone AS organization_phone,
       o.website AS organization_website,
       o.gstin AS organization_gstin,
       b.branch_name,
       b.email AS branch_email,
       b.phone AS branch_phone,
       b.address AS branch_address,
       b.city AS branch_city,
       b.state AS branch_state,
       b.country AS branch_country,
       b.gstin AS branch_gstin,
       i.name AS itinerary_name,
       assigned.name AS representative_name,
       assigned.designation AS representative_designation,
       assigned.email AS representative_email,
       assigned.phone AS representative_phone
     FROM quaries q
     JOIN clients c ON c.id = q.client
       AND c.organization_id = q.organization_id
     JOIN organizations o ON o.id = q.organization_id
     LEFT JOIN branches b ON b.id = q.branch_id
       AND b.organization_id = q.organization_id
     LEFT JOIN itineraries i ON i.id = q.itinerary_id
       AND i.organization_id = q.organization_id
     LEFT JOIN users assigned ON assigned.id = q.assigned_to
       AND assigned.organization_id = q.organization_id
     WHERE q.id = $1 AND q.organization_id = $2`,
    [quary_id, organization_id],
  );

  if (!result.rowCount) {
    throw new Error("Quary email data was not found.");
  }

  const row = result.rows[0];
  const destination_result = await db.query(
    `SELECT d.id, d.title, d.state, d.country
     FROM quary_destinations qd
     JOIN quaries q ON q.id = qd.quary_id
       AND q.organization_id = $2
     JOIN destinations d ON d.id = qd.destination_id
       AND d.organization_id = q.organization_id
     WHERE qd.quary_id = $1
     ORDER BY d.title`,
    [quary_id, organization_id],
  );

  return {
    organization: {
      id: row.organization_id,
      name: row.organization_name,
      email: row.organization_email,
      phone: row.organization_phone,
      website: row.organization_website,
      gstin: row.organization_gstin,
    },
    branch: {
      id: row.branch_id,
      branch_name: row.branch_name,
      email: row.branch_email,
      phone: row.branch_phone,
      address: row.branch_address,
      city: row.branch_city,
      state: row.branch_state,
      country: row.branch_country,
      gstin: row.branch_gstin,
    },
    client: {
      id: row.client,
      name: row.client_name,
      company_name: row.client_company_name,
      email: row.client_email,
      phone: row.client_phone,
      address: row.client_address,
      city: row.client_city,
      state: row.client_state,
      country: row.client_country,
      gstin: row.client_gstin,
    },
    representative: row.representative_name
      ? {
          name: row.representative_name,
          designation: row.representative_designation,
          email: row.representative_email,
          phone: row.representative_phone,
        }
      : null,
    quary: {
      id: row.id,
      quary_no: row.quary_no,
      travel_month: row.travel_month,
      date_from: row.date_from,
      date_to: row.date_to,
      adults: row.adults,
      childs: row.childs,
      itinerary_id: row.itinerary_id,
      itinerary_snapshot: row.itinerary_snapshot,
      itinerary_name: row.itinerary_name,
      pickup_location: row.pickup_location,
      drop_location: row.drop_location,
      sub_total: row.sub_total,
      discount: row.discount,
      tax_amount: row.tax_amount,
      final_amount: row.final_amount,
      currency: row.currency,
      status: row.status,
      payment_status: row.payment_status,
      created_at: row.created_at,
      destinations: destination_result.rows,
    },
  };
};

export const get_itinerary_data_snapshot = async (db, organization_id, itinerary_id) => {
  const { rows } = await db.query(
    `SELECT i.id, i.name, i.cover_image_link, i.images_link, i.currency,
            i.base_price, i.inclusions, i.exclusions, i.notes,
            docs.policies, docs.terms
     FROM itineraries i
     LEFT JOIN itinerary_documents docs ON docs.itinerary_id=i.id
     WHERE i.id=$1 AND i.organization_id=$2`,
    [itinerary_id, organization_id],
  );
  if (!rows[0]) return null;

  const destinations = await db.query(
    `SELECT d.id,d.title,d.state,d.country,d.description,d.cover_image_link,
            relation.visit_order
     FROM itinerary_destinations relation
     JOIN destinations d ON d.id=relation.destination_id
       AND d.organization_id=$2
     WHERE relation.itinerary_id=$1 ORDER BY relation.visit_order`,
    [itinerary_id, organization_id],
  );
  const days = await db.query(
    `SELECT day_number,title,description,starting_point,ending_point,
            distance_km,travel_duration
     FROM itinerary_days WHERE itinerary_id=$1 ORDER BY day_number`,
    [itinerary_id],
  );
  return {
    itinerary: rows[0],
    destinations: destinations.rows,
    itinerary_days: days.rows,
    policies: rows[0].policies || [],
    terms: rows[0].terms || [],
    hotels: [],
    transport: null,
  };
};

export const get_itinerary_pdf_snapshot = async (db, snapshot) => {
  const { organization, quary } = snapshot;

  if (quary.itinerary_snapshot) {
    const saved_itinerary =
      typeof quary.itinerary_snapshot === "string"
        ? JSON.parse(quary.itinerary_snapshot)
        : quary.itinerary_snapshot;
    const query_destination_ids = quary.destinations
      .map((destination) => destination.id.toLowerCase())
      .sort();
    const itinerary_destination_ids = (saved_itinerary.destinations || [])
      .map((destination) => destination.id.toLowerCase())
      .sort();
    if (
      !query_destination_ids.length ||
      query_destination_ids.length !== itinerary_destination_ids.length ||
      query_destination_ids.some(
        (destination_id, index) =>
          destination_id !== itinerary_destination_ids[index],
      )
    ) {
      return { available: false, reason: "destination_mismatch" };
    }
    return { available: true, data: { ...snapshot, ...saved_itinerary } };
  }

  if (!quary.itinerary_id) {
    return { available: false, reason: "not_assigned" };
  }

  const itinerary_result = await db.query(
    `SELECT
       id,
       name,
       (SELECT transport_id FROM quary_transport WHERE quary_id=$3) AS transport,
       (SELECT policies FROM itinerary_documents WHERE itinerary_id=$1) AS policies,
       (SELECT terms FROM itinerary_documents WHERE itinerary_id=$1) AS terms,
       inclusions,
       exclusions
     FROM itineraries
     WHERE id = $1 AND organization_id = $2`,
    [quary.itinerary_id, organization.id, quary.id],
  );

  if (!itinerary_result.rowCount) {
    return { available: false, reason: "not_found" };
  }

  const itinerary = itinerary_result.rows[0];
  const destination_result = await db.query(
    `SELECT
       d.id,
       d.title,
       d.state,
       d.country,
       d.description,
       d.cover_image_link,
       relation.visit_order
     FROM itinerary_destinations relation
     JOIN destinations d ON d.id = relation.destination_id
       AND d.organization_id = $2
     JOIN itineraries i ON i.id = relation.itinerary_id
       AND i.organization_id = d.organization_id
     WHERE relation.itinerary_id = $1
     ORDER BY relation.visit_order`,
    [itinerary.id, organization.id],
  );

  const quary_destination_ids = quary.destinations
    .map((destination) => destination.id.toLowerCase())
    .sort();
  const itinerary_destination_ids = destination_result.rows
    .map((destination) => destination.id.toLowerCase())
    .sort();

  if (
    !quary_destination_ids.length ||
    quary_destination_ids.length !== itinerary_destination_ids.length ||
    quary_destination_ids.some(
      (destination_id, index) =>
        destination_id !== itinerary_destination_ids[index],
    )
  ) {
    return { available: false, reason: "destination_mismatch" };
  }

  const days_result = await db.query(
    `SELECT
       day.day_number,
       day.title,
       day.description,
       day.starting_point,
       day.ending_point,
       day.distance_km,
       day.travel_duration
     FROM itinerary_days day
     JOIN itineraries i ON i.id = day.itinerary_id
       AND i.organization_id = $2
     WHERE day.itinerary_id = $1
     ORDER BY day.day_number`,
    [itinerary.id, organization.id],
  );

  const hotels_result = await db.query(
    `SELECT
       h.name,
       h.stars,
       h.description,
       h.cover_image_link,
       d.title AS destination_name,
       relation.checkin_order
     FROM quary_hotels relation
     JOIN hotels h ON h.id = relation.hotel_id
       AND h.organization_id = $2
     JOIN destinations d ON d.id = h.destinations
       AND d.organization_id = h.organization_id
     JOIN quaries i ON i.id = relation.quary_id
       AND i.organization_id = h.organization_id
     WHERE relation.quary_id = $1
     ORDER BY relation.checkin_order`,
    [quary.id, organization.id],
  );

  let transport = null;
  if (itinerary.transport) {
    const transport_result = await db.query(
      `SELECT
         vehicle_name,
         vehicle_type,
         coverage.destination_names,
         description,
         cover_image_link
       FROM transports
       LEFT JOIN transport_coverage coverage ON coverage.transport_id=transports.id
       WHERE id = $1 AND organization_id = $2`,
      [itinerary.transport, organization.id],
    );
    transport = transport_result.rows[0] || null;
  }

  return {
    available: true,
    data: {
      ...snapshot,
      itinerary: {
        name: itinerary.name,
        inclusions: itinerary.inclusions || [],
        exclusions: itinerary.exclusions || [],
      },
      itinerary_days: days_result.rows,
      destinations: destination_result.rows,
      hotels: hotels_result.rows,
      transport,
      policies:itinerary.policies,
      terms:itinerary.terms,
    },
  };
};

export const get_payment_email_snapshot = async (
  db,
  snapshot,
  { payment, invoice, previous_total_received, total_received },
) => {
  const user_result = await db.query(
    `SELECT name, designation, email, phone
     FROM users
     WHERE id = $1 AND organization_id = $2`,
    [payment.fulfield_by, snapshot.organization.id],
  );

  return {
    ...snapshot,
    payment: {
      payment_no: payment.payment_no,
      payment_method: payment.payment_method,
      amount: payment.amount,
      currency: payment.currency,
      status: payment.status,
      created_at: payment.created_at,
      completed_at: payment.completed_at,
    },
    invoice: {
      payment_no: invoice.payment_no,
      amount: invoice.amount,
      payment_method: invoice.payment_method,
      due_amount: invoice.due_amount,
      currency: invoice.currency,
      created_at: invoice.created_at,
    },
    payment_summary: {
      package_total: snapshot.quary.final_amount,
      previous_total_received,
      total_received,
      outstanding_balance: invoice.due_amount,
    },
    fulfield_by: user_result.rows[0] || null,
  };
};
