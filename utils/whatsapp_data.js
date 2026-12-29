import { render_message } from "./whatsapp.js";
import { resolve_template_config } from "./whatsapp_templates.js";

export function format_whatsapp_date(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function format_whatsapp_time(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function format_whatsapp_amount(amount, currency = "INR") {
  const numeric = Number(amount ?? 0);
  if (!Number.isFinite(numeric)) return "—";
  return `${String(currency || "INR").toUpperCase()} ${numeric.toFixed(2)}`;
}

async function fetch_quary_context(db, quary_id, organization_id, branch_id) {
  const { rows } = await db.query(
    `SELECT
        q.id AS quary_id,
        q.organization_id,
        q.branch_id,
        q.quary_no,
        q.date_from,
        q.date_to,
        q.adults,
        q.childs,
        q.final_amount,
        q.currency,
        q.status,
        q.updated_at,
        c.name AS client_name,
        c.phone AS client_phone,
        o.name AS organization_name,
        b.branch_name,
        COALESCE(i.name, 'Custom Itinerary') AS itinerary_name
     FROM quaries q
     JOIN clients c
       ON c.id = q.client
       AND c.organization_id = q.organization_id
     JOIN organizations o
       ON o.id = q.organization_id
     LEFT JOIN branches b
       ON b.id = q.branch_id
     LEFT JOIN itineraries i
       ON i.id = q.itinerary_id
     WHERE q.id = $1
       AND q.organization_id = $2
       AND ($3::uuid IS NULL OR q.branch_id IS NOT DISTINCT FROM $3::uuid)
       AND q.deleted_at IS NULL`,
    [quary_id, organization_id, branch_id ?? null],
  );
  return rows[0] || null;
}

async function fetch_payment_totals(db, quary_id, organization_id) {
  const { rows } = await db.query(
    `SELECT
        COALESCE(SUM(CASE WHEN type = 'credit' AND status = 'success' THEN amount ELSE 0 END), 0) AS total_credited,
        COALESCE(SUM(CASE WHEN type = 'debit' AND status = 'success' THEN amount ELSE 0 END), 0) AS total_debited
     FROM payments
     WHERE quary_id = $1
       AND organization_id = $2`,
    [quary_id, organization_id],
  );
  const credited = Number(rows[0]?.total_credited ?? 0);
  const debited = Number(rows[0]?.total_debited ?? 0);
  return {
    total_credited: credited,
    total_debited: debited,
    total_paid: Math.max(0, credited - debited),
  };
}

export async function build_template_payload(
  db,
  {
    quary_id,
    organization_id,
    branch_id = null,
    template_type,
    booking_id = null,
    payment_id = null,
    cancellation_reason = null,
    refundable_amount = null,
  },
) {
  const config = resolve_template_config(template_type);
  if (!config) {
    return { error: `Unsupported template type: ${template_type}`, status: 400 };
  }

  const quary = await fetch_quary_context(
    db,
    quary_id,
    organization_id,
    branch_id,
  );
  if (!quary) {
    return { error: "Query not found.", status: 404 };
  }

  const total_adults = Number(quary.adults ?? 0);
  const total_children = Number(quary.childs ?? 0);
  const total_travellers = total_adults + total_children;
  const total_guests = `${total_adults} adults, ${total_children} children (${total_travellers} pax)`;
  const travel_date = format_whatsapp_date(quary.date_from);
  const return_date = format_whatsapp_date(quary.date_to);
  const currency = (quary.currency || "INR").toUpperCase();
  const org_name = quary.branch_name || quary.organization_name;

  let recipient_name = quary.client_name || "Customer";
  let recipient_phone = quary.client_phone || null;
  let attachment = null;
  let resolved_booking_id = booking_id || null;
  let template_params = [];

  if (template_type === "hotel_booking") {
    const { rows: bookings } = await db.query(
      `SELECT b.*, h.name AS hotel_name, h.phone AS hotel_phone
       FROM bookings b
       JOIN active_hotels h ON h.id = b.resource_id
       WHERE b.quary_id = $1
         AND b.organization_id = $2
         AND b.kind = 'hotel'
         AND ($3::uuid IS NULL OR b.id = $3::uuid)
       ORDER BY b.created_at DESC
       LIMIT 1`,
      [quary_id, organization_id, booking_id || null],
    );
    const booking = bookings[0];
    if (!booking) {
      return { error: "Hotel booking not found for this query.", status: 404 };
    }
    const details = booking.details || {};
    const days =
      details.days ??
      Math.max(
        1,
        Math.round(
          (Date.parse(booking.end_date) - Date.parse(booking.start_date)) /
            86400000,
        ) + 1,
      );
    const nights = details.nights ?? Math.max(0, days - 1);

    resolved_booking_id = booking.id;
    recipient_name = booking.hotel_name || details.resource?.name || "Hotel";
    recipient_phone = booking.hotel_phone || details.resource?.phone || null;
    template_params = [
      recipient_name,
      org_name,
      quary.client_name,
      total_guests,
      details.category || "Standard",
      details.meal_type || "Standard",
      details.requirements || details.notes || "None",
      format_whatsapp_date(booking.start_date),
      format_whatsapp_date(booking.end_date),
      `${days} days / ${nights} nights`,
    ];
  } else if (template_type === "transport_booking") {
    const { rows: bookings } = await db.query(
      `SELECT b.*, t.vehicle_name, t.vehicle_number, t.phone AS vehicle_phone,
              op.name AS operator_name, op.phone AS operator_phone
       FROM bookings b
       JOIN active_transports t ON t.id = b.resource_id
       LEFT JOIN transport_operators op ON op.id = t.operator
       WHERE b.quary_id = $1
         AND b.organization_id = $2
         AND b.kind = 'transport'
         AND ($3::uuid IS NULL OR b.id = $3::uuid)
       ORDER BY b.created_at DESC
       LIMIT 1`,
      [quary_id, organization_id, booking_id || null],
    );
    const booking = bookings[0];
    if (!booking) {
      return { error: "Transport booking not found for this query.", status: 404 };
    }
    const details = booking.details || {};
    const operator_name =
      booking.operator_name || details.resource?.operator || booking.vehicle_name || "Operator";

    resolved_booking_id = booking.id;
    recipient_name = operator_name;
    recipient_phone =
      booking.vehicle_phone ||
      booking.operator_phone ||
      details.resource?.phone ||
      details.resource?.operator_phone ||
      null;
    template_params = [
      operator_name,
      quary.client_name,
      total_guests,
      booking.vehicle_number || details.resource?.vehicle_number || "TBA",
      details.category || "Standard",
      details.requirements || "Standard",
      details.pickup_location || "TBA",
      details.drop_location || "TBA",
      format_whatsapp_date(booking.start_date),
      details.notes || "None",
    ];
  } else if (template_type === "query_confirmed") {
    template_params = [
      quary.client_name,
      quary.itinerary_name,
      quary.quary_no,
      travel_date,
      return_date,
      String(total_adults),
      String(total_children),
    ];
  } else if (template_type === "trip_confirmation") {
    template_params = [
      quary.client_name,
      quary.itinerary_name,
      quary.quary_no,
      travel_date,
      return_date,
      String(total_adults),
      String(total_children),
      String(total_travellers),
    ];
  } else if (template_type === "payment_receipt") {
    const { rows: payments } = await db.query(
      `SELECT p.*, inv.due_amount, inv.amount AS invoice_payment_amount
       FROM payments p
       LEFT JOIN invoices inv
         ON inv.payment_no = p.payment_no
         AND inv.organization_id = p.organization_id
       WHERE p.quary_id = $1
         AND p.organization_id = $2
         AND p.type = 'credit'
         AND p.status = 'success'
         AND ($3::uuid IS NULL OR p.id = $3::uuid)
       ORDER BY p.completed_at DESC NULLS LAST, p.created_at DESC
       LIMIT 1`,
      [quary_id, organization_id, payment_id || null],
    );
    const payment = payments[0];
    if (!payment) {
      return {
        error: "No successful payment record found for this query.",
        status: 404,
      };
    }
    const totals = await fetch_payment_totals(db, quary_id, organization_id);
    const invoice_amount = Number(quary.final_amount ?? payment.amount ?? 0);
    const outstanding_amount = Math.max(0, invoice_amount - totals.total_paid);
    const paid_at = payment.completed_at || payment.created_at;
    const pay_currency = (payment.currency || currency).toUpperCase();

    attachment = `Invoice-${String(payment.payment_no).replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`;
    template_params = [
      quary.client_name,
      quary.quary_no,
      payment.payment_no,
      format_whatsapp_date(paid_at),
      format_whatsapp_time(paid_at),
      format_whatsapp_amount(payment.amount, pay_currency),
      format_whatsapp_amount(invoice_amount, pay_currency),
      format_whatsapp_amount(totals.total_paid, pay_currency),
      format_whatsapp_amount(outstanding_amount, pay_currency),
    ];
  } else if (template_type === "trip_cancellation") {
    const totals = await fetch_payment_totals(db, quary_id, organization_id);
    const invoice_amount = Number(quary.final_amount ?? 0);
    const computed_refundable =
      refundable_amount !== null && refundable_amount !== undefined
        ? Number(refundable_amount)
        : totals.total_paid;

    template_params = [
      quary.client_name,
      quary.quary_no,
      quary.itinerary_name,
      travel_date,
      return_date,
      format_whatsapp_date(new Date()),
      cancellation_reason || "Cancelled as requested",
      format_whatsapp_amount(invoice_amount, currency),
      format_whatsapp_amount(totals.total_paid, currency),
      format_whatsapp_amount(computed_refundable, currency),
    ];
  } else if (template_type === "refund_confirmation") {
    const { rows: refunds } = await db.query(
      `SELECT *
       FROM payments
       WHERE quary_id = $1
         AND organization_id = $2
         AND type = 'debit'
         AND status = 'success'
         AND ($3::uuid IS NULL OR id = $3::uuid)
       ORDER BY completed_at DESC NULLS LAST, created_at DESC
       LIMIT 1`,
      [quary_id, organization_id, payment_id || null],
    );
    const refund = refunds[0];
    if (!refund) {
      return {
        error: "No successful refund record found for this query.",
        status: 404,
      };
    }
    const { rows: original_credits } = await db.query(
      `SELECT COALESCE(SUM(amount), 0) AS total_credited
       FROM payments
       WHERE quary_id = $1
         AND organization_id = $2
         AND type = 'credit'
         AND status = 'success'`,
      [quary_id, organization_id],
    );
    const original_amount = Number(original_credits[0]?.total_credited ?? 0);
    const refunded_at = refund.completed_at || refund.created_at;
    const refund_currency = (refund.currency || currency).toUpperCase();

    template_params = [
      quary.client_name,
      quary.quary_no,
      quary.itinerary_name,
      refund.idempotency_key || refund.payment_no,
      refund.payment_no,
      format_whatsapp_date(refunded_at),
      format_whatsapp_time(refunded_at),
      format_whatsapp_amount(original_amount, refund_currency),
      format_whatsapp_amount(refund.amount, refund_currency),
    ];
  } else if (template_type === "trip_reminder") {
    template_params = [
      quary.client_name,
      quary.quary_no,
      quary.itinerary_name,
      travel_date,
      return_date,
      String(total_adults),
      String(total_children),
    ];
  } else if (template_type === "hotel_accommodation_details") {
    const { rows: confirmed_hotels } = await db.query(
      `SELECT b.*, h.name AS hotel_name, d.title AS destination_title
       FROM bookings b
       JOIN active_hotels h ON h.id = b.resource_id
       LEFT JOIN destinations d ON d.id = h.destinations
       WHERE b.quary_id = $1
         AND b.organization_id = $2
         AND b.kind = 'hotel'
         AND b.status = 'confirmed'
       ORDER BY b.start_date ASC, b.created_at ASC`,
      [quary_id, organization_id],
    );
    if (!confirmed_hotels.length) {
      return {
        error: "No confirmed hotel bookings found for this query.",
        status: 400,
      };
    }
    const combined_hotels = confirmed_hotels
      .map((b, idx) => {
        const details = b.details || {};
        const resp = b.response || {};
        const dest = b.destination_title || details.destination || "Destination";
        const room_no = resp.rooms || "TBA";
        const room_type = details.category || "Standard";
        return `${idx + 1}. ${b.hotel_name} (${dest}) | ${format_whatsapp_date(b.start_date)} to ${format_whatsapp_date(b.end_date)} | Room: ${room_no} (${room_type})`;
      })
      .join(" ; ");

    template_params = [
      quary.client_name,
      quary.quary_no,
      quary.itinerary_name,
      combined_hotels,
    ];
  } else if (template_type === "transport_details") {
    const { rows: confirmed_transports } = await db.query(
      `SELECT b.*, t.vehicle_name, t.vehicle_number
       FROM bookings b
       JOIN active_transports t ON t.id = b.resource_id
       WHERE b.quary_id = $1
         AND b.organization_id = $2
         AND b.kind = 'transport'
         AND b.status = 'confirmed'
       ORDER BY b.start_date ASC, b.created_at ASC`,
      [quary_id, organization_id],
    );
    if (!confirmed_transports.length) {
      return {
        error: "No confirmed transport bookings found for this query.",
        status: 400,
      };
    }
    const combined_transports = confirmed_transports
      .map((b, idx) => {
        const details = b.details || {};
        const resp = b.response || {};
        const pickup = details.pickup_location || "TBA";
        const drop = details.drop_location || "TBA";
        const reg = resp.registration || b.vehicle_number || "TBA";
        const driver = resp.driver || "TBA";
        const phone = resp.phone || "TBA";
        return `${idx + 1}. ${format_whatsapp_date(b.start_date)} | ${pickup} -> ${drop} | Vehicle: ${reg} | Driver: ${driver} (${phone})`;
      })
      .join(" ; ");

    template_params = [
      quary.client_name,
      quary.quary_no,
      quary.itinerary_name,
      combined_transports,
    ];
  } else if (template_type === "quary_acknowledgement") {
    template_params = [
      quary.quary_no,
      quary.client_name,
      quary.itinerary_name,
      travel_date,
      return_date,
      String(total_adults),
      String(total_children),
    ];
  }

  if (!recipient_phone) {
    return {
      error: `Recipient phone number is missing for ${recipient_name}.`,
      status: 400,
    };
  }

  const { content, params } = render_message(template_type, template_params);

  return {
    quary,
    booking_id: resolved_booking_id,
    template_type,
    template_name: config.template_name,
    language: config.language,
    is_configured: config.is_configured,
    missing_reason: config.missing_reason,
    variables: config.variables,
    recipient_name,
    recipient_phone,
    template_params: params,
    preview_text: content,
    attachment,
  };
}
