import pool from "../../config/db.js";
import { randomBytes, createHash } from "node:crypto";
import { public_url, queue_message } from "../../utils/whatsapp.js";
import { queue_email_job } from "../../utils/email_jobs.js";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

const hash = (token) => {
  return createHash("sha256").update(token).digest("hex");
};

const escape_html = (value) => {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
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
        id AS quary_id,
        adults, childs,
        (SELECT transport_id FROM quary_transport WHERE quary_id=quaries.id) AS transport,
        organization_id,
        branch_id,
        quary_no,
        status,
        deleted_at,
        client,
        itinerary_id,
        date_from::text,
        date_to::text,
        CURRENT_DATE::text AS today
     FROM quaries
     WHERE id = $1
       AND organization_id = $2
       AND ($3::uuid IS NULL OR branch_id = $3)
     ${lock ? "FOR UPDATE" : ""}`,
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
  } else if (["completed", "cancelled"].includes(quary.status)) {
    booking_error = `This query is ${quary.status}. Bookings require an open query.`;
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
    quary_no: quary.quary_no,
    status: quary.status,
    booking_error,
    date_from: quary.date_from,
    date_to: quary.date_to,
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
         destination.branch_id IS NULL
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
        hotel.destinations AS destination_id

     FROM active_hotels hotel

     LEFT JOIN quary_hotels selected_hotel
       ON selected_hotel.hotel_id = hotel.id
       AND selected_hotel.quary_id = $3

     JOIN active_hotel_vendors vendor
       ON vendor.id = hotel.vendor
       AND vendor.organization_id = hotel.organization_id

     WHERE hotel.organization_id = $1
       AND (hotel.branch_id IS NULL OR hotel.branch_id = $2)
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
        coverage.destination_names,
        operator.name AS operator,
        operator.phone AS operator_phone,
        transport.id = $3 AS attached

     FROM active_transports transport
     LEFT JOIN transport_coverage coverage ON coverage.transport_id=transport.id

     JOIN active_transport_operators operator
       ON operator.id = transport.operator
       AND operator.organization_id = transport.organization_id

     WHERE transport.organization_id = $1

       AND (
         transport.branch_id IS NULL
         OR transport.branch_id = $2
       )

       AND (
         operator.branch_id IS NULL
         OR operator.branch_id = $2
       )

       AND transport.status = 'active'
       AND operator.status = 'active'

       AND (
         transport.id = $3
         OR coverage.destination_ids && $4::uuid[]
       )

     ORDER BY attached DESC, transport.vehicle_name`,
    [
      quary.organization_id,
      quary.branch_id,
      booking_context.transport,
      destination_ids,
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
             'payment_receipt'
           )
         )

         AND ($5 OR notification_type <> 'hotel_request')
         AND ($6 OR notification_type <> 'transport_request')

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

  // Validate booking details
  if (
    !["hotel", "transport"].includes(kind) ||
    !uuid.test(request_id) ||
    !uuid.test(resource_id) ||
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
    if (
      !resource ||
      start_date < booking_context.today ||
      start_date < booking_context.date_from ||
      end_date > booking_context.date_to ||
      (is_hotel && resource.destination_id !== req.body.destination_id)
    ) {
      await db.query("ROLLBACK");

      return res.status(400).json({
        message:
          "Select an eligible supplier and dates within the active trip.",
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

    let destination;
    let travel;

    // Prepare destination and travel details
    if (is_hotel) {
      const hotel_destination = booking_context.destinations.find(
        (item) => item.id === resource.destination_id,
      );

      destination = hotel_destination.title;

      travel =
        `${destination} • ${start_date} to ${end_date} ` +
        `• ${days} days / ${nights} nights`;
    } else {
      destination = resource.destination_names || "";
      travel = [destination, start_date].filter(Boolean).join(" • ");
    }

    // Prepare booking details
    const details = {
      client: booking_context.client,
      adults: booking_context.adults,
      children: booking_context.childs,
      pax,
      guests,
      resource,
      destination,
      start_date,
      end_date,
      travel,
      category,
      requirements,
      notes,
    };

    // Add hotel-specific details
    if (is_hotel) {
      details.meal_type = req.body.meal_type;
      details.days = days;
      details.nights = nights;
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

    // Prepare supplier name
    let supplier_name = resource.operator;

    if (is_hotel) {
      supplier_name = resource.name;
    }

    // Prepare WhatsApp template parameters
    const params = [
      booking_context.quary_no,
      supplier_name,
      booking_context.client,
      guests,
      travel,
    ];

    if (is_hotel) {
      params.push(`${category} • ${requirements}`, details.meal_type);
    } else {
      const vehicle_details = [
        resource.name,
        resource.vehicle_type,
        resource.vehicle_number,
        resource.phone,
        resource.operator_phone,
      ]
        .filter(Boolean)
        .join(" • ");

      params.push(vehicle_details, `${category} • ${requirements}`);
    }

    // Generate supplier response link
    const response_url = `${public_url()}/api/bookings/respond/${token}`;

    params.push(notes, response_url);

    // Queue WhatsApp message
    await queue_message(
      db,
      {
        ...booking_context,
        booking_id: booking.id,
      },
      `${kind}_request`,
      resource.name,
      resource.phone,
      params,
      `${booking.id}:request`,
    );

    await db.query("COMMIT");

    return res.status(201).json(booking);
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
    if (["hotel_request", "hotel_confirmation"].includes(message.notification_type)) {
      can_resend = access.hotel;
    }
    if (["transport_request", "transport_confirmation"].includes(message.notification_type)) {
      can_resend = access.transport;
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

    const is_booking_request = ["hotel_request", "transport_request"].includes(
      message.notification_type,
    );

    // Additional validation for booking requests
    if (is_booking_request) {
      // Check quary status
      if (["cancelled", "completed"].includes(quary.status)) {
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
         AND quary.status NOT IN ('completed', 'cancelled')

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

      // Common WhatsApp template parameters
      const params = [booking.quary_no, details.client];

      // Hotel confirmation message
      if (is_hotel) {
        const room_details = [
          details.category,
          details.requirements,
          details.meal_type,
        ].join(" • ");

        params.push(
          details.resource.name,
          details.travel,
          details.guests,
          room_details,
          rooms,
          remarks,
        );
      }

      // Transport confirmation message
      else {
        const vehicle_details =
          `${details.resource.name} • ` +
          `${details.resource.vehicle_type} • ` +
          `${registration}`;

        const driver_details = `${driver} • ${phone}`;

        const seat_details = `${details.category} • ${details.requirements}`;

        params.push(
          details.travel,
          details.guests,
          vehicle_details,
          driver_details,
          seat_details,
          remarks,
        );
      }

      // Queue client WhatsApp confirmation
      const content = await queue_message(
        db,
        {
          ...booking,
          booking_id: booking.id,
        },
        `${booking.kind}_confirmation`,
        details.client,
        booking.phone,
        params,
        `${booking.id}:confirmation`,
      );

      // Prepare confirmation email subject
      const booking_type = is_hotel ? "Hotel" : "Transport";

      const subject = `${booking_type} confirmed • ${booking.quary_no}`;

      // Prepare confirmation email content
      const html =
        "<p>" + escape_html(content).replaceAll("\n", "<br>") + "</p>";

      // Queue confirmation email
      await queue_email_job(db, {
        organization_id: booking.organization_id,
        quary_id: booking.quary_id,
        email_type: "booking_confirmation",
        idempotency_key: `booking:${booking.id}`,
        recipient: booking.email,
        payload: {
          subject,
          html,
        },
      });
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
