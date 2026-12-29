import pool from "../../config/db.js";
import { randomBytes, createHash } from "node:crypto";
import { public_url, queue_message } from "../../utils/whatsapp.js";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

const hash = (token) => {
  return createHash("sha256").update(token).digest("hex");
};

// ==========================================
// GET BOOKING CONTEXT
// ==========================================

async function context(db, req, lock = false) {
  if (!uuid.test(req.params.id)) {
    return null;
  }

  // Get quary details
  const { rows: quaries } = await db.query(
    `SELECT
        quaries.id AS quary_id,
        quaries.adults, quaries.childs,
        (SELECT transport_id FROM quary_transport WHERE quary_id=quaries.id) AS transport,
        quaries.organization_id,
        quaries.branch_id,
        quaries.quary_no,
        quaries.status,
        quaries.deleted_at,
        quaries.client,
        quaries.itinerary_id,
        quaries.date_from::text,
        quaries.date_to::text,
        quaries.sub_total,
        quaries.final_amount,
        quaries.currency,
        CURRENT_DATE::text AS today,
        o.name AS organization_name,
        b.branch_name
     FROM quaries
     LEFT JOIN organizations o ON o.id = quaries.organization_id
     LEFT JOIN branches b ON b.id = quaries.branch_id
     WHERE quaries.id = $1
       AND quaries.organization_id = $2
       AND ($3::uuid IS NULL OR quaries.branch_id = $3)
     ${lock ? "FOR UPDATE OF quaries" : ""}`,
    [req.params.id, req.user.organization_id, req.user.branch_id],
  );

  const quary = quaries[0];

  if (!quary) {
    return null;
  }

  // Get client details
  const { rows: clients } = await db.query(
    `SELECT name, deleted_at
     FROM clients
     WHERE id = $1
       AND organization_id = $2
       AND (branch_id IS NULL OR branch_id = $3)`,
    [quary.client, quary.organization_id, quary.branch_id],
  );

  const client = clients[0];

  if (!client) {
    return null;
  }

  // Get itinerary details
  const { rows: itineraries } = await db.query(
    `SELECT id
     FROM active_itineraries
     WHERE id = $1
       AND organization_id = $2
       AND branch_id IS NOT DISTINCT FROM $3
       AND status = 'active'`,
    [quary.itinerary_id, quary.organization_id, quary.branch_id],
  );

  const itinerary = itineraries[0];

  let booking_error = null;

  // Validate quary and itinerary
  if (quary.deleted_at !== null) {
    booking_error = "This query is no longer available.";
  } else if (client.deleted_at !== null) {
    booking_error = "This client is no longer available.";
  } else if (quary.status === "cancelled") {
    booking_error = "This query is cancelled. Bookings cannot be added.";
  } else if (quary.itinerary_id === null) {
    booking_error = "Assign an itinerary to this query before booking.";
  } else if (!itinerary) {
    const { rows: other_itineraries } = await db.query(
      `SELECT id
       FROM itineraries
       WHERE id = $1
         AND organization_id = $2
         AND branch_id IS DISTINCT FROM $3`,
      [quary.itinerary_id, quary.organization_id, quary.branch_id],
    );

    if (other_itineraries.length > 0) {
      booking_error =
        "The attached itinerary belongs to another branch. Assign one from this query’s branch.";
    } else {
      booking_error =
        "The attached itinerary is inactive or unavailable. Assign an active itinerary.";
    }
  } else if (quary.adults === 0 && quary.childs === 0) {
    booking_error = "Add at least one traveller to the query before booking.";
  }

  // Prepare booking information
  const booking_context = {
    today: quary.today,
    quary_id: quary.quary_id,
    organization_id: quary.organization_id,
    branch_id: quary.branch_id,
    organization_name: quary.branch_name || quary.organization_name || "Organization",
    quary_no: quary.quary_no,
    status: quary.status,
    booking_error,
    date_from: quary.date_from,
    date_to: quary.date_to,
    sub_total: Number(quary.sub_total ?? 0),
    final_amount: Number(quary.final_amount ?? 0),
    currency: quary.currency || "inr",
    client: client.name,
    itinerary_id: itinerary?.id ?? null,
    adults: quary.adults,
    childs: quary.childs,
    transport: quary.transport,
  };

  // Get the destinations saved on the query.
  const { rows: destinations } = await db.query(
    `SELECT destination.id, destination.title
     FROM quary_destinations query_destination

     JOIN active_destinations destination
       ON destination.id = query_destination.destination_id

     WHERE destination.organization_id = $1
       AND (
         $2::uuid IS NULL
         OR destination.branch_id IS NULL
         OR destination.branch_id = $2
       )
       AND query_destination.quary_id = $3
       AND destination.status = 'active'

     ORDER BY query_destination.visit_order, destination.title`,
    [quary.organization_id, quary.branch_id, booking_context.quary_id],
  );

  const destination_ids = destinations.map(item => item.id);

  // Get attached hotels
  const { rows: hotels } = await db.query(
    `SELECT
        hotel.id,
        hotel.name,
        hotel.phone,
        hotel.base_price,
        hotel.destinations AS destination_id

     FROM active_hotels hotel

     LEFT JOIN quary_hotels selected_hotel
       ON selected_hotel.hotel_id = hotel.id
       AND selected_hotel.quary_id = $3

     JOIN active_hotel_vendors vendor
       ON vendor.id = hotel.vendor
       AND vendor.organization_id = hotel.organization_id

     WHERE hotel.organization_id = $1
       AND ($2::uuid IS NULL OR hotel.branch_id IS NULL OR hotel.branch_id = $2)
       AND hotel.status = 'active'
       AND hotel.destinations = ANY($4::uuid[])

     ORDER BY selected_hotel.checkin_order NULLS LAST, hotel.name`,
    [quary.organization_id, quary.branch_id, quary.quary_id, destination_ids],
  );

  // Get available vehicles
  const { rows: vehicles } = await db.query(
    `SELECT
        transport.id,
        transport.vehicle_name AS name,
        transport.vehicle_type,
        transport.vehicle_number,
        transport.phone,
        operator.name AS operator,
        operator.phone AS operator_phone,
        transport.id = $3 AS attached

     FROM active_transports transport

     JOIN active_transport_operators operator
       ON operator.id = transport.operator
       AND operator.organization_id = transport.organization_id

     WHERE transport.organization_id = $1

       AND (
         $2::uuid IS NULL
         OR transport.branch_id IS NULL
         OR transport.branch_id = $2
       )

       AND (
         $2::uuid IS NULL
         OR operator.branch_id IS NULL
         OR operator.branch_id = $2
       )

       AND transport.status = 'active'
       AND operator.status = 'active'

     ORDER BY attached DESC, transport.vehicle_name`,
    [
      quary.organization_id,
      quary.branch_id,
      booking_context.transport,
    ],
  );

  return {
    ...booking_context,
    destinations,
    hotels,
    vehicles,
  };
}

// ==========================================
// CHECK MESSAGE ACCESS PERMISSIONS
// ==========================================

function message_access(user) {
  const permissions = user.permissions;
  let hotel = false;
  let transport = false;
  let payments = false;
  let invoices = false;

  for (const permission of permissions) {
    if (["read", "create", "update"].includes(permission.action)) {
      if (permission.module === "hotels") hotel = true;
      if (permission.module === "transports") transport = true;
    }

    if (permission.module === "payments" && permission.action === "read") {
      payments = true;
    }

    if (permission.module === "invoices" && permission.action === "read") {
      invoices = true;
    }
  }

  return {
    hotel,
    transport,
    payments,
    invoices,
  };
}

// ==========================================
// GET ALL BOOKINGS
// ==========================================

export async function list_bookings(req, res, next) {
  try {
    const booking_context = await context(pool, req);

    if (!booking_context) {
      return res.status(404).json({
        message: "Query unavailable for this branch.",
      });
    }

    const { rows: bookings } = await pool.query(
      `SELECT
          booking.id,
          booking.kind,
          booking.resource_id,
          booking.details,
          booking.status,
          booking.response,
          booking.created_at,
          booking.sent_at,
          booking.responded_at,
          booking.expires_at,

          COALESCE(
            users.name,
            booking.deleted_user_name || ' (No longer available)'
          ) AS created_by_name,

          email_jobs.status AS email_status

       FROM bookings booking

       LEFT JOIN users
         ON users.id = booking.created_by
         AND users.organization_id = booking.organization_id

       LEFT JOIN email_jobs
         ON email_jobs.idempotency_key = 'booking:' || booking.id::text

       WHERE booking.quary_id = $1
         AND booking.organization_id = $2
         AND booking.branch_id IS NOT DISTINCT FROM $3

       ORDER BY booking.created_at DESC`,
      [
        booking_context.quary_id,
        booking_context.organization_id,
        booking_context.branch_id,
      ],
    );

    // Separate hotels and transports
    const hotel_ids = [];
    const transport_ids = [];

    for (const booking of bookings) {
      if (booking.kind === "hotel") {
        hotel_ids.push(booking.resource_id);
      } else {
        transport_ids.push(booking.resource_id);
      }
    }

    // Check available hotels
    const { rows: hotels } = await pool.query(
      `SELECT id FROM active_hotels
       WHERE organization_id = $1
         AND id = ANY($2::uuid[])`,
      [booking_context.organization_id, hotel_ids],
    );

    // Check available transports
    const { rows: transports } = await pool.query(
      `SELECT id FROM active_transports
       WHERE organization_id = $1
         AND id = ANY($2::uuid[])`,
      [booking_context.organization_id, transport_ids],
    );

    // Check whether booked suppliers are still available
    for (const booking of bookings) {
      let suppliers = transports;

      if (booking.kind === "hotel") {
        suppliers = hotels;
      }

      const supplier = suppliers.find(
        (item) => item.id === booking.resource_id,
      );

      booking.supplier_unavailable = !supplier;

      delete booking.resource_id;
    }

    // Check user permissions
    const access = message_access(req.user);

    // Get WhatsApp messages
    const { rows: messages } = await pool.query(
      `SELECT
          id,
          booking_id,
          recipient_name,
          recipient_phone,
          notification_type,
          content,
          campaign_name,
          status,
          attachment,
          failure_reason,
          sent_at,
          created_at,
          updated_at

       FROM whatsapp_messages

       WHERE quary_id = $1
         AND organization_id = $2
         AND branch_id IS NOT DISTINCT FROM $3

         AND (
           $4 OR notification_type NOT IN (
             'first_payment',
             'payment_receipt',
             'refund_confirmation'
           )
         )

         AND ($5 OR notification_type NOT IN ('hotel_request', 'hotel_booking', 'hotel_confirmation', 'hotel_accommodation_details'))
         AND ($6 OR notification_type NOT IN ('transport_request', 'transport_booking', 'transport_confirmation', 'transport_details'))

       ORDER BY created_at DESC`,
      [
        booking_context.quary_id,
        booking_context.organization_id,
        booking_context.branch_id,
        access.payments,
        access.hotel,
        access.transport,
      ],
    );

    res.set("Cache-Control", "private, no-store");

    return res.json({
      ...booking_context,
      bookings,
      messages,
      can_download_invoice: access.invoices && access.payments,
    });
  } catch (error) {
    if (typeof next === "function") {
      return next(error);
    }

    throw error;
  }
}

// ==========================================
// CREATE HOTEL OR TRANSPORT BOOKING
// ==========================================

export async function create_booking(req, res) {
  const {
    kind,
    resource_id,
    start_date,
    request_id,
    notes = "",
    requirements,
    pickup_location,
    drop_location,
  } = req.body;

  const access = message_access(req.user);
  if (
    (kind === "hotel" && !access.hotel) ||
    (kind === "transport" && !access.transport)
  ) {
    return res.status(403).json({ message: "Booking permission required." });
  }

  const is_hotel = kind === "hotel";

  const end_date = is_hotel ? req.body.end_date : start_date;

  const category = is_hotel ? req.body.room_type : req.body.seat_type;
  const raw_amount = req.body.amount;
  const has_amount =
    raw_amount !== undefined && raw_amount !== null && String(raw_amount).trim() !== "";
  const transport_amount = !is_hotel && has_amount ? Number(raw_amount) : null;

  // Validate booking details
  if (
    !["hotel", "transport"].includes(kind) ||
    !uuid.test(request_id) ||
    !uuid.test(resource_id) ||
    (!is_hotel &&
      transport_amount !== null &&
      (!Number.isFinite(transport_amount) || transport_amount < 0)) ||
    typeof start_date !== "string" ||
    typeof end_date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(start_date) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(end_date) ||
    !Number.isFinite(Date.parse(start_date)) ||
    !Number.isFinite(Date.parse(end_date)) ||
    !new Date(start_date).toISOString().startsWith(start_date) ||
    !new Date(end_date).toISOString().startsWith(end_date) ||
    (is_hotel && start_date >= end_date) ||
    typeof category !== "string" ||
    !category.trim() ||
    category.length > 80 ||
    category.includes("\0") ||
    typeof requirements !== "string" ||
    !requirements.trim() ||
    requirements.length > 150 ||
    requirements.includes("\0") ||
    typeof notes !== "string" ||
    notes.length > 180 ||
    notes.includes("\0") ||
    (!is_hotel &&
      (typeof pickup_location !== "string" ||
        !pickup_location.trim() ||
        pickup_location.trim().length > 150 ||
        pickup_location.includes("\0") ||
        typeof drop_location !== "string" ||
        !drop_location.trim() ||
        drop_location.trim().length > 150 ||
        drop_location.includes("\0"))) ||
    (is_hotel && !["EP", "CP", "MAP", "AP"].includes(req.body.meal_type))
  ) {
    return res.status(400).json({
      message: "Check the dates, room or seat details and meal plan.",
    });
  }

  const db = await pool.connect();

  try {
    await db.query("BEGIN");

    // Get booking context and lock the quary
    const booking_context = await context(db, req, true);

    if (!booking_context) {
      await db.query("ROLLBACK");

      return res.status(404).json({
        message: "Query unavailable.",
      });
    }

    if (booking_context.booking_error) {
      await db.query("ROLLBACK");

      return res.status(400).json({
        message: booking_context.booking_error,
      });
    }

    // Get selected supplier
    let suppliers = booking_context.vehicles;

    if (is_hotel) {
      suppliers = booking_context.hotels;
    }

    const resource = suppliers.find((supplier) => supplier.id === resource_id);

    // Validate supplier and booking dates
    if (!resource) {
      console.error("Booking supplier not found:", {
        kind,
        resource_id,
        quary_id: booking_context.quary_id,
        available_ids: suppliers.map((s) => s.id),
      });
      await db.query("ROLLBACK");
      return res.status(400).json({
        message:
          `Selected ${kind} (${resource_id}) is not active or not eligible for this query's destinations/branch (available: ${suppliers.length}).`,
      });
    }

    if (start_date < booking_context.today) {
      await db.query("ROLLBACK");
      return res.status(400).json({
        message: `Booking start date (${start_date}) cannot be before today (${booking_context.today}).`,
      });
    }

    if (
      start_date < booking_context.date_from ||
      end_date > booking_context.date_to
    ) {
      await db.query("ROLLBACK");
      return res.status(400).json({
        message: `Booking dates (${start_date} to ${end_date}) must be within trip dates (${booking_context.date_from} to ${booking_context.date_to}).`,
      });
    }

    if (
      is_hotel &&
      req.body.destination_id &&
      resource.destination_id !== req.body.destination_id
    ) {
      await db.query("ROLLBACK");
      return res.status(400).json({
        message: "Selected hotel does not match the chosen destination.",
      });
    }

    // Calculate total days and nights
    const nights = (Date.parse(end_date) - Date.parse(start_date)) / 86400000;

    const days = nights + 1;

    // Calculate total guests
    const pax = booking_context.adults + booking_context.childs;

    const guests =
      `${booking_context.adults} adults, ` +
      `${booking_context.childs} children (${pax} pax)`;

    let destination = null;
    let travel;

    // Prepare hotel stay or transport route details
    if (is_hotel) {
      const hotel_destination = booking_context.destinations.find(
        (item) => item.id === resource.destination_id,
      );

      destination = hotel_destination.title;

      travel =
        `${destination} • ${start_date} to ${end_date} ` +
        `• ${days} days / ${nights} nights`;
    } else {
      travel =
        `Pickup: ${pickup_location.trim()} • ` +
        `Drop: ${drop_location.trim()} • ${start_date}`;
    }

    // Prepare booking details
    const details = {
      client: booking_context.client,
      adults: booking_context.adults,
      children: booking_context.childs,
      pax,
      guests,
      resource,
      ...(is_hotel ? { destination } : {}),
      start_date,
      end_date,
      travel,
      category,
      requirements,
      notes,
    };

    // Add hotel-specific details
    const hotel_base_price = is_hotel ? Number(resource.base_price ?? 0) : 0;
    const hotel_total = is_hotel && hotel_base_price > 0
      ? Math.round(hotel_base_price * Math.max(1, nights) * Math.max(1, pax))
      : 0;

    if (is_hotel) {
      details.meal_type = req.body.meal_type;
      details.days = days;
      details.nights = nights;
      if (hotel_base_price > 0) {
        details.base_price = hotel_base_price;
        details.total_amount = hotel_total;
      }
    } else {
      details.pickup_location = pickup_location.trim();
      details.drop_location = drop_location.trim();
      if (transport_amount !== null) {
        details.amount = transport_amount;
        details.total_amount = Math.round(transport_amount * pax);
      }
    }

    // Generate secure booking response token
    const token = randomBytes(32).toString("hex");

    const token_hash = hash(token);

    // Create booking
    const { rows: bookings } = await db.query(
      `INSERT INTO bookings (
          organization_id,
          branch_id,
          quary_id,
          itinerary_id,
          kind,
          resource_id,
          start_date,
          end_date,
          details,
          token_hash,
          request_id,
          created_by
       )
       VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12
       )
       RETURNING id`,
      [
        booking_context.organization_id,
        booking_context.branch_id,
        booking_context.quary_id,
        booking_context.itinerary_id,
        kind,
        resource_id,
        start_date,
        end_date,
        details,
        token_hash,
        request_id,
        req.user.id,
      ],
    );

    const booking = bookings[0];

    const format_booking_date = (value) =>
      new Date(value).toLocaleDateString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        year: "numeric",
      });

    // Prepare WhatsApp template parameters matching Meta approved templates
    let notification_type;
    let params;
    if (is_hotel) {
      notification_type = "hotel_booking";
      params = [
        resource.name,
        booking_context.organization_name || "Organization",
        booking_context.client,
        guests,
        category,
        details.meal_type || "Standard",
        requirements || notes || "None",
        format_booking_date(start_date),
        format_booking_date(end_date),
        `${days} days / ${nights} nights`,
      ];
    } else {
      notification_type = "transport_booking";
      params = [
        resource.operator || resource.name || "Operator",
        booking_context.client,
        guests,
        resource.vehicle_number || "TBA",
        category,
        requirements || "Standard",
        details.pickup_location,
        details.drop_location,
        format_booking_date(start_date),
        notes || "None",
      ];
    }

    // Queue WhatsApp message
    await queue_message(
      db,
      {
        ...booking_context,
        booking_id: booking.id,
      },
      notification_type,
      resource.name,
      resource.phone,
      params,
      `${booking.id}:request`,
    );

    let updated_query_pricing = null;
    const price_addition = is_hotel
      ? hotel_total
      : transport_amount !== null && transport_amount > 0
        ? Math.round(transport_amount * pax)
        : 0;

    if (price_addition > 0) {
      const { rows: updated_quaries } = await db.query(
        `UPDATE quaries
         SET sub_total = COALESCE(sub_total, 0) + $1,
             final_amount = GREATEST(
               0,
               COALESCE(sub_total, 0) + $1 - COALESCE(discount, 0) + COALESCE(tax_amount, 0)
             ),
             updated_at = NOW()
         WHERE id = $2
           AND organization_id = $3
         RETURNING sub_total, final_amount`,
        [price_addition, booking_context.quary_id, booking_context.organization_id],
      );
      if (updated_quaries[0]) {
        updated_query_pricing = {
          sub_total: Number(updated_quaries[0].sub_total),
          final_amount: Number(updated_quaries[0].final_amount),
        };
      }
    }

    await db.query("COMMIT");

    return res.status(201).json({
      ...booking,
      ...(updated_query_pricing ? { query_pricing: updated_query_pricing } : {}),
    });
  } catch (error) {
    await db.query("ROLLBACK");

    // Handle duplicate booking
    if (error.code === "23505") {
      return res.status(409).json({
        message: "This booking already exists. Refresh the query.",
      });
    }

    throw error;
  } finally {
    db.release();
  }
}

// ==========================================
// RENEW EXPIRED BOOKING REQUEST
// ==========================================

export async function renew_request(req, res) {
  if (!uuid.test(req.params.id) || !uuid.test(req.params.booking_id)) {
    return res.sendStatus(400);
  }

  const access = message_access(req.user);
  if (!access.hotel && !access.transport) {
    return res.status(403).json({ message: "Booking permission required." });
  }

  const db = await pool.connect();

  try {
    await db.query("BEGIN");

    // Get active booking context
    const booking_context = await context(db, req, true);

    if (!booking_context || booking_context.booking_error) {
      await db.query("ROLLBACK");

      return res.status(404).json({
        message: "Active query required.",
      });
    }

    // Generate a new token
    const token = randomBytes(32).toString("hex");

    const token_hash = hash(token);

    // Renew only expired and unanswered requests
    const { rows: bookings } = await db.query(
      `UPDATE bookings
       SET
          token_hash = $1,
          expires_at = NOW() + INTERVAL '7 days',
          updated_at = NOW()

       WHERE id = $2
         AND quary_id = $3
         AND organization_id = $4
         AND branch_id IS NOT DISTINCT FROM $5
         AND itinerary_id = $6
         AND ((kind = 'hotel' AND $7) OR (kind = 'transport' AND $8))
         AND token_hash IS NOT NULL
         AND expires_at <= NOW()
         AND start_date >= CURRENT_DATE

       RETURNING *`,
      [
        token_hash,
        req.params.booking_id,
        booking_context.quary_id,
        booking_context.organization_id,
        booking_context.branch_id,
        booking_context.itinerary_id,
        access.hotel,
        access.transport,
      ],
    );

    const booking = bookings[0];

    if (!booking) {
      await db.query("ROLLBACK");

      return res.status(409).json({
        message:
          "Only expired, unanswered requests for upcoming trips can be renewed.",
      });
    }

    // Check supplier availability
    let suppliers = booking_context.vehicles;

    if (booking.kind === "hotel") {
      suppliers = booking_context.hotels;
    }

    const supplier = suppliers.find(
      (resource) => resource.id === booking.resource_id,
    );

    // Check whether supplier phone number has changed
    if (!supplier || supplier.phone !== booking.details.resource.phone) {
      await db.query("ROLLBACK");

      return res.status(409).json({
        message: "The supplier or their number changed. Check the itinerary.",
      });
    }

    // Get original WhatsApp message
    const { rows: original_messages } = await db.query(
      `SELECT template_params
       FROM whatsapp_messages
       WHERE event_key = $1`,
      [`${booking.id}:request`],
    );

    const original_message = original_messages[0];

    // Copy original template parameters
    const params = [...original_message.template_params];

    // Replace expired response URL with new URL
    params[8] = `${public_url()}/api/bookings/respond/${token}`;

    // Queue renewed WhatsApp request
    await queue_message(
      db,
      {
        ...booking_context,
        booking_id: booking.id,
      },
      `${booking.kind}_request`,
      booking.details.resource.name,
      booking.details.resource.phone,
      params,
      `${booking.id}:renew:${token_hash}`,
    );

    await db.query("COMMIT");

    return res.sendStatus(202);
  } catch (error) {
    await db.query("ROLLBACK");

    throw error;
  } finally {
    db.release();
  }
}

// ==========================================
// RESEND WHATSAPP MESSAGE
// ==========================================

export async function resend_message(req, res) {
  const { id, message_id } = req.params;

  if (!uuid.test(id) || !uuid.test(message_id)) {
    return res.sendStatus(400);
  }

  const access = message_access(req.user);
  if (!access.hotel && !access.transport) {
    return res.status(403).json({ message: "Booking permission required." });
  }

  const db = await pool.connect();

  try {
    await db.query("BEGIN");

    // Get and lock the active quary
    const { rows: quaries } = await db.query(
      `SELECT
          id,
          organization_id,
          branch_id,
          itinerary_id,
          status

       FROM active_quaries

       WHERE id = $1
         AND organization_id = $2
         AND ($3::uuid IS NULL OR branch_id = $3)

       FOR UPDATE`,
      [id, req.user.organization_id, req.user.branch_id],
    );

    const quary = quaries[0];

    if (!quary) {
      await db.query("ROLLBACK");

      return res.status(409).json({
        message: "Message already queued, sent or expired.",
      });
    }

    // Get and lock message
    const { rows: messages } = await db.query(
      `SELECT
          id,
          booking_id,
          notification_type,
          status,
          next_attempt_at

       FROM whatsapp_messages

       WHERE id = $1
         AND quary_id = $2
         AND organization_id = $3
         AND branch_id IS NOT DISTINCT FROM $4

       FOR UPDATE`,
      [message_id, quary.id, quary.organization_id, quary.branch_id],
    );

    const message = messages[0];

    if (!message) {
      await db.query("ROLLBACK");

      return res.status(409).json({
        message: "Message already queued, sent or expired.",
      });
    }

    let can_resend = false;
    if (
      [
        "hotel_request",
        "hotel_booking",
        "hotel_confirmation",
        "hotel_accommodation_details",
      ].includes(message.notification_type)
    ) {
      can_resend = access.hotel;
    }
    if (
      [
        "transport_request",
        "transport_booking",
        "transport_confirmation",
        "transport_details",
      ].includes(message.notification_type)
    ) {
      can_resend = access.transport;
    }
    if (
      [
        "query_confirmed",
        "trip_confirmation",
        "trip_cancellation",
        "trip_reminder",
        "quary_acknowledgement",
        "quary_status",
      ].includes(message.notification_type)
    ) {
      can_resend = access.hotel || access.transport;
    }
    if (
      ["payment_receipt", "first_payment", "refund_confirmation"].includes(
        message.notification_type,
      )
    ) {
      can_resend = access.payments;
    }
    if (!can_resend) {
      await db.query("ROLLBACK");
      return res.status(403).json({ message: "Permission denied." });
    }

    // Only failed or unscheduled generated messages can be resent
    if (
      message.status !== "failed" &&
      !(message.status === "generated" && message.next_attempt_at === null)
    ) {
      await db.query("ROLLBACK");

      return res.status(409).json({
        message: "Message already queued, sent or expired.",
      });
    }

    const is_booking_request = [
      "hotel_request",
      "transport_request",
      "hotel_booking",
      "transport_booking",
    ].includes(message.notification_type);

    // Additional validation for booking requests
    if (is_booking_request) {
      // Check quary status
      if (quary.status === "cancelled") {
        await db.query("ROLLBACK");

        return res.status(409).json({
          message: "Message already queued, sent or expired.",
        });
      }

      // Check booking availability and expiry
      const { rows: bookings } = await db.query(
        `SELECT id
         FROM bookings

         WHERE id = $1
           AND itinerary_id = $2
           AND token_hash IS NOT NULL
           AND expires_at > NOW()
           AND quary_id = $3
           AND organization_id = $4
           AND branch_id IS NOT DISTINCT FROM $5

         FOR UPDATE`,
        [
          message.booking_id,
          quary.itinerary_id,
          quary.id,
          quary.organization_id,
          quary.branch_id,
        ],
      );

      const booking = bookings[0];

      if (!booking) {
        await db.query("ROLLBACK");

        return res.status(409).json({
          message: "Message already queued, sent or expired.",
        });
      }

      // Get latest message for this booking
      const { rows: latest_messages } = await db.query(
        `SELECT id
         FROM whatsapp_messages
         WHERE booking_id = $1
           AND notification_type = $2
         ORDER BY created_at DESC
         LIMIT 1`,
        [message.booking_id, message.notification_type],
      );

      const latest_message = latest_messages[0];

      // Prevent resending an old or expired booking URL
      if (latest_message?.id !== message.id) {
        await db.query("ROLLBACK");

        return res.status(409).json({
          message: "Message already queued, sent or expired.",
        });
      }
    }

    // Save previous attempt and schedule a new attempt
    await db.query(
      `UPDATE whatsapp_messages
       SET
          status = 'generated',
          next_attempt_at = NOW(),

          previous_attempts =
            previous_attempts || jsonb_build_object(
              'status', status,
              'reason', failure_reason,
              'at', updated_at,
              'provider_message_id', provider_message_id,
              'campaign', campaign_name
            ),

          failure_reason = NULL,
          provider_message_id = NULL,
          updated_at = NOW()

       WHERE id = $1`,
      [message.id],
    );

    await db.query("COMMIT");

    return res.sendStatus(202);
  } catch (error) {
    await db.query("ROLLBACK");

    throw error;
  } finally {
    db.release();
  }
}

// ==========================================
// MANUAL DOCUMENT DOWNLOAD
// ==========================================

export async function manual_document(req, res, next) {
  const { id, message_id } = req.params;

  if (!uuid.test(id) || !uuid.test(message_id)) {
    return res.sendStatus(400);
  }

  try {
    // Check user permissions
    const access = message_access(req.user);

    // Get requested document
    const { rows: documents } = await pool.query(
      `SELECT
          file->>'content' AS content,
          message.attachment

       FROM whatsapp_messages message

       JOIN email_jobs email
         ON email.id = message.email_job_id
         AND email.organization_id = message.organization_id
         AND email.quary_id = message.quary_id

       JOIN quaries quary
         ON quary.id = message.quary_id
         AND quary.organization_id = message.organization_id
         AND quary.branch_id IS NOT DISTINCT FROM message.branch_id

       CROSS JOIN jsonb_array_elements(email.documents) file

       WHERE message.id = $1
         AND message.quary_id = $2
         AND message.organization_id = $3
         AND ($4::uuid IS NULL OR message.branch_id = $4)
         AND file->>'filename' = message.attachment

         AND (
           $5 OR message.notification_type = 'itinerary_followup'
         )`,
      [
        message_id,
        id,
        req.user.organization_id,
        req.user.branch_id,
        access.invoices && access.payments,
      ],
    );

    const document = documents[0];

    if (!document) {
      return res.sendStatus(404);
    }

    // Convert base64 content into file buffer
    const file = Buffer.from(document.content, "base64");

    return res
      .set("Cache-Control", "no-store")
      .attachment(document.attachment)
      .send(file);
  } catch (error) {
    if (typeof next === "function") {
      return next(error);
    }

    throw error;
  }
}

// ==========================================
// PUBLIC DOCUMENT DOWNLOAD
// ==========================================

export async function download_document(req, res, next) {
  const { token } = req.params;

  if (!uuid.test(token)) {
    return res.sendStatus(404);
  }

  try {
    // Get document using valid media token
    const { rows: documents } = await pool.query(
      `SELECT file->>'content' AS content

       FROM whatsapp_messages message

       JOIN email_jobs email
         ON email.id = message.email_job_id
         AND email.organization_id = message.organization_id
         AND email.quary_id = message.quary_id

       CROSS JOIN jsonb_array_elements(email.documents) file

       WHERE message.media_token = $1
         AND message.media_expires_at > NOW()
         AND file->>'filename' = message.attachment`,
      [token],
    );

    const document = documents[0];

    if (!document) {
      return res.sendStatus(404);
    }

    const file = Buffer.from(document.content, "base64");

    return res
      .set("Cache-Control", "no-store")
      .type("application/pdf")
      .send(file);
  } catch (error) {
    if (typeof next === "function") {
      return next(error);
    }

    throw error;
  }
}

// ==========================================
// SUPPLIER BOOKING RESPONSE
// ==========================================

export async function supplier_response(req, res) {
  const { token } = req.params;

  res.set({
    "Cache-Control": "no-store",
    "Referrer-Policy": "origin",
  });

  // Validate supplier response token
  if (!/^[a-f0-9]{64}$/.test(token)) {
    return res.sendStatus(404);
  }

  const db = await pool.connect();

  try {
    await db.query("BEGIN");

    // Get booking and lock booking and quary
    const { rows: bookings } = await db.query(
      `SELECT
          booking.*,
          quary.quary_no,
          client.email,
          client.phone

       FROM bookings booking

       JOIN active_quaries quary
         ON quary.id = booking.quary_id
         AND quary.branch_id IS NOT DISTINCT FROM booking.branch_id
         AND quary.organization_id = booking.organization_id

       JOIN active_clients client
         ON client.id = quary.client
         AND client.organization_id = booking.organization_id
         AND (
           client.branch_id IS NULL
           OR client.branch_id = booking.branch_id
         )

       JOIN active_itineraries itinerary
         ON itinerary.id = booking.itinerary_id
         AND itinerary.organization_id = booking.organization_id

       WHERE booking.token_hash = $1
         AND booking.expires_at > NOW()
         AND booking.status IN ('pending', 'sent')
         AND quary.itinerary_id = booking.itinerary_id
         AND quary.status <> 'cancelled'

       FOR UPDATE OF booking, quary`,
      [hash(token)],
    );

    const booking = bookings[0];

    if (!booking) {
      await db.query("ROLLBACK");

      return res
        .status(410)
        .send("This request has expired or has already been answered.");
    }

    // Check supplier availability
    let suppliers = [];

    if (booking.kind === "hotel") {
      const { rows: hotels } = await db.query(
        `SELECT id
         FROM active_hotels
         WHERE id = $1
           AND organization_id = $2`,
        [booking.resource_id, booking.organization_id],
      );

      suppliers = hotels;
    } else if (booking.kind === "transport") {
      const { rows: transports } = await db.query(
        `SELECT id
         FROM active_transports
         WHERE id = $1
           AND organization_id = $2`,
        [booking.resource_id, booking.organization_id],
      );

      suppliers = transports;
    }

    if (suppliers.length === 0) {
      await db.query("ROLLBACK");

      return res
        .status(410)
        .send("This request has expired or has already been answered.");
    }

    const details = booking.details;

    const is_hotel = booking.kind === "hotel";

    // ==========================================
    // GET REQUEST - DISPLAY BOOKING FORM
    // ==========================================

    if (req.method === "GET") {
      const booking_details = [
        booking.quary_no,
        details.resource.name,
        details.client,
        details.travel,
        details.guests,
        details.category,
        details.requirements,
        details.meal_type,
        details.notes,
      ]
        .filter(Boolean)
        .join(" • ");

      let form_fields = "";

      if (is_hotel) {
        form_fields = `
          <label>
            Room numbers
            <input
              required
              name="rooms"
              maxlength="80"
            >
          </label>
        `;
      } else {
        form_fields = `
          <label>
            Driver name
            <input
              required
              name="driver"
              maxlength="80"
            >
          </label>

          <label>
            Driver phone
            <input
              required
              name="phone"
              type="tel"
            >
          </label>

          <label>
            Registration number
            <input
              required
              name="registration"
              maxlength="15"
            >
          </label>
        `;
      }

      await db.query("COMMIT");

      return res.type("html").send(`
        <!DOCTYPE html>

        <html>
          <head>
            <meta
              name="viewport"
              content="width=device-width,initial-scale=1"
            >

            <title>Booking response</title>

            <style>
              body {
                font: 16px/1.5 system-ui;
                max-width: 30rem;
                margin: 6vh auto;
                padding: 20px;
                color: #14334a;
              }

              input,
              button {
                display: block;
                box-sizing: border-box;
                width: 100%;
                font: inherit;
                padding: 10px;
                margin: 6px 0 16px;
                border: 1px solid #bdccda;
                border-radius: 9px;
              }

              button {
                background: #12694f;
                color: white;
                cursor: pointer;
              }

              button:last-child {
                background: #953739;
              }
            </style>
          </head>

          <body>
            <h1>Booking request</h1>

            <p>
              ${escape_html(booking_details)}
            </p>

            <form method="post">
              ${form_fields}

              <label>
                Confirmation details or reason for rejection

                <input
                  name="remarks"
                  maxlength="160"
                >
              </label>

              <button
                name="decision"
                value="confirmed"
              >
                Confirm
              </button>

              <button
                formnovalidate
                name="decision"
                value="rejected"
              >
                Reject
              </button>
            </form>
          </body>
        </html>
      `);
    }

    // ==========================================
    // POST REQUEST - CONFIRM OR REJECT BOOKING
    // ==========================================

    const {
      decision,
      remarks = "",
      rooms,
      driver,
      phone,
      registration,
    } = req.body;

    let invalid_details = false;

    // Validate decision and remarks
    if (
      !["confirmed", "rejected"].includes(decision) ||
      typeof remarks !== "string" ||
      remarks.length > 160 ||
      remarks.includes("\0")
    ) {
      invalid_details = true;
    }

    // Validate confirmation details
    if (decision === "confirmed") {
      // Hotel confirmation
      if (is_hotel) {
        if (
          typeof rooms !== "string" ||
          !rooms.trim() ||
          rooms.length > 80 ||
          rooms.includes("\0")
        ) {
          invalid_details = true;
        }
      }

      // Transport confirmation
      else {
        if (
          typeof driver !== "string" ||
          !driver.trim() ||
          driver.length > 80 ||
          driver.includes("\0") ||
          typeof phone !== "string" ||
          !phone.trim() ||
          phone.length > 16 ||
          phone.includes("\0") ||
          !/^(?:\+91)?[6-9]\d{9}$/.test(phone) ||
          typeof registration !== "string" ||
          !registration.trim() ||
          registration.length > 15 ||
          registration.includes("\0") ||
          !/^[A-Z0-9 -]{4,15}$/i.test(registration)
        ) {
          invalid_details = true;
        }
      }
    }

    if (invalid_details) {
      await db.query("ROLLBACK");

      return res
        .status(400)
        .send(
          "Invalid details. Go back and check all required fields and phone number.",
        );
    }

    // Prepare supplier response
    const response = {
      remarks,
    };

    // If supplier confirms the booking
    if (decision === "confirmed") {
      if (is_hotel) {
        response.rooms = rooms;
      } else {
        response.driver = driver;
        response.phone = phone;
        response.registration = registration;
      }

    }

    // Update booking status and invalidate token
    await db.query(
      `UPDATE bookings

       SET
          status = $1,
          response = $2,
          token_hash = NULL,
          responded_at = NOW(),
          updated_at = NOW()

       WHERE id = $3`,
      [decision, response, booking.id],
    );

    await db.query("COMMIT");

    return res.send(`Booking ${decision}. Thank you.`);
  } catch (error) {
    await db.query("ROLLBACK");

    throw error;
  } finally {
    db.release();
  }
}
