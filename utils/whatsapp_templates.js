export const WHATSAPP_TEMPLATES = {
  hotel_booking: {
    key: "hotel_booking",
    env_key: "LEMINAI_TEMPLATE_HOTEL_BOOKING",
    fallback_env_key: "LEMINAI_TEMPLATE_HOTEL_REQUEST",
    default_template_name: "hotel_booking_request",
    language_env_key: "LEMINAI_TEMPLATE_HOTEL_BOOKING_LANGUAGE",
    recipient_type: "hotel",
    permission: { module: "hotels", action: "read" },
    header_type: null,
    variables: [
      "hotel_name",
      "organization_name",
      "client_name",
      "total_guests",
      "room_type",
      "meal_type",
      "requirements",
      "check_in",
      "check_out",
      "duration",
    ],
    body_template:
      "*Hotel Booking Request*\n" +
      "Hotel: {{1}}\n" +
      "Organization: {{2}}\n" +
      "Client: {{3}}\n" +
      "Guests: {{4}}\n" +
      "Room Type: {{5}}\n" +
      "Meal Type: {{6}}\n" +
      "Requirements: {{7}}\n" +
      "Check-in: {{8}}\n" +
      "Check-out: {{9}}\n" +
      "Duration: {{10}}",
  },
  transport_booking: {
    key: "transport_booking",
    env_key: "LEMINAI_TEMPLATE_TRANSPORT_BOOKING",
    fallback_env_key: "LEMINAI_TEMPLATE_TRANSPORT_REQUEST",
    default_template_name: "transport_booking_request",
    language_env_key: "LEMINAI_TEMPLATE_TRANSPORT_BOOKING_LANGUAGE",
    recipient_type: "transport",
    permission: { module: "transports", action: "read" },
    header_type: null,
    variables: [
      "operator_name",
      "client_name",
      "total_guests",
      "vehicle_number",
      "seat_type",
      "seat_requirements",
      "pickup_location",
      "drop_location",
      "travel_date",
      "notes",
    ],
    body_template:
      "*Transport Booking Request*\n" +
      "Operator: {{1}}\n" +
      "Client: {{2}}\n" +
      "Guests: {{3}}\n" +
      "Vehicle Number: {{4}}\n" +
      "Seat Type: {{5}}\n" +
      "Seat Requirements: {{6}}\n" +
      "Pickup: {{7}}\n" +
      "Drop: {{8}}\n" +
      "Travel Date: {{9}}\n" +
      "Notes: {{10}}",
  },
  query_confirmed: {
    key: "query_confirmed",
    env_key: "LEMINAI_TEMPLATE_QUERY_CONFIRMED",
    fallback_env_key: null,
    default_template_name: "query_confirmation",
    language_env_key: "LEMINAI_TEMPLATE_QUERY_CONFIRMED_LANGUAGE",
    recipient_type: "client",
    permission: { module: "quaries", action: "update" },
    header_type: null,
    variables: [
      "client_name",
      "itinerary_name",
      "query_number",
      "travel_date",
      "return_date",
      "total_adults",
      "total_children",
    ],
    body_template:
      "*Query Confirmed*\n" +
      "Dear {{1}}, your query {{3}} for {{2}} is confirmed.\n" +
      "Travel Date: {{4}}\n" +
      "Return Date: {{5}}\n" +
      "Adults: {{6}} | Children: {{7}}",
  },
  trip_confirmation: {
    key: "trip_confirmation",
    env_key: "LEMINAI_TEMPLATE_TRIP_CONFIRMATION",
    fallback_env_key: null,
    default_template_name: "trip_confirmation",
    language_env_key: "LEMINAI_TEMPLATE_TRIP_CONFIRMATION_LANGUAGE",
    recipient_type: "client",
    permission: { module: "quaries", action: "update" },
    header_type: null,
    variables: [
      "client_name",
      "itinerary_name",
      "query_number",
      "travel_date",
      "return_date",
      "total_adults",
      "total_children",
      "total_travellers",
    ],
    body_template:
      "*Trip Confirmation*\n" +
      "Dear {{1}}, your trip {{2}} ({{3}}) is confirmed.\n" +
      "Travel Date: {{4}}\n" +
      "Return Date: {{5}}\n" +
      "Adults: {{6}} | Children: {{7}} | Total Travellers: {{8}}",
  },
  payment_receipt: {
    key: "payment_receipt",
    env_key: "LEMINAI_TEMPLATE_PAYMENT_RECEIPT",
    fallback_env_key: null,
    default_template_name: "payment_receipt",
    language_env_key: "LEMINAI_TEMPLATE_PAYMENT_RECEIPT_LANGUAGE",
    recipient_type: "client",
    permission: { module: "payments", action: "read" },
    header_type: "document",
    variables: [
      "client_name",
      "query_number",
      "payment_number",
      "payment_date",
      "payment_time",
      "amount_received",
      "invoice_amount",
      "total_paid",
      "outstanding_amount",
    ],
    body_template:
      "*Payment Receipt*\n" +
      "Dear {{1}}, we received your payment for query {{2}}.\n" +
      "Receipt No: {{3}}\n" +
      "Date: {{4}} at {{5}}\n" +
      "Amount Received: {{6}}\n" +
      "Invoice Amount: {{7}}\n" +
      "Total Paid: {{8}}\n" +
      "Outstanding Amount: {{9}}",
  },
  trip_cancellation: {
    key: "trip_cancellation",
    env_key: "LEMINAI_TEMPLATE_TRIP_CANCELLATION",
    fallback_env_key: null,
    default_template_name: "trip_cancellation",
    language_env_key: "LEMINAI_TEMPLATE_TRIP_CANCELLATION_LANGUAGE",
    recipient_type: "client",
    permission: { module: "quaries", action: "update" },
    header_type: null,
    variables: [
      "client_name",
      "query_number",
      "itinerary_name",
      "travel_date",
      "return_date",
      "cancellation_date",
      "cancellation_reason",
      "invoice_amount",
      "total_paid",
      "refundable_amount",
    ],
    body_template:
      "*Trip Cancellation*\n" +
      "Dear {{1}}, your trip {{3}} ({{2}}) has been cancelled.\n" +
      "Travel: {{4}} to {{5}}\n" +
      "Cancellation Date: {{6}}\n" +
      "Reason: {{7}}\n" +
      "Invoice Amount: {{8}}\n" +
      "Total Paid: {{9}}\n" +
      "Refundable Amount: {{10}}",
  },
  refund_confirmation: {
    key: "refund_confirmation",
    env_key: "LEMINAI_TEMPLATE_REFUND_CONFIRMATION",
    fallback_env_key: null,
    default_template_name: "refund_confirmation",
    language_env_key: "LEMINAI_TEMPLATE_REFUND_CONFIRMATION_LANGUAGE",
    recipient_type: "client",
    permission: { module: "payments", action: "read" },
    header_type: null,
    variables: [
      "client_name",
      "query_number",
      "itinerary_name",
      "refund_reference",
      "payment_number",
      "refund_date",
      "refund_time",
      "original_payment_amount",
      "refund_amount",
    ],
    body_template:
      "*Refund Confirmation*\n" +
      "Dear {{1}}, your refund for {{3}} ({{2}}) has been processed.\n" +
      "Refund Ref: {{4}}\n" +
      "Payment No: {{5}}\n" +
      "Date: {{6}} at {{7}}\n" +
      "Original Payment: {{8}}\n" +
      "Refund Amount: {{9}}",
  },
  trip_reminder: {
    key: "trip_reminder",
    env_key: "LEMINAI_TEMPLATE_TRIP_REMINDER",
    fallback_env_key: null,
    default_template_name: "trip_reminder",
    language_env_key: "LEMINAI_TEMPLATE_TRIP_REMINDER_LANGUAGE",
    recipient_type: "client",
    permission: { module: "quaries", action: "read" },
    header_type: null,
    variables: [
      "client_name",
      "query_number",
      "itinerary_name",
      "travel_date",
      "return_date",
      "total_adults",
      "total_children",
    ],
    body_template:
      "*Trip Reminder*\n" +
      "Dear {{1}}, your trip {{3}} ({{2}}) starts tomorrow!\n" +
      "Travel Date: {{4}}\n" +
      "Return Date: {{5}}\n" +
      "Adults: {{6}} | Children: {{7}}",
  },
  hotel_accommodation_details: {
    key: "hotel_accommodation_details",
    env_key: "LEMINAI_TEMPLATE_HOTEL_ACCOMMODATION_DETAILS",
    fallback_env_key: null,
    default_template_name: "hotel_accommodation_details",
    language_env_key: "LEMINAI_TEMPLATE_HOTEL_ACCOMMODATION_DETAILS_LANGUAGE",
    recipient_type: "client",
    permission: { module: "hotels", action: "read" },
    header_type: null,
    variables: [
      "client_name",
      "query_number",
      "itinerary_name",
      "hotel_details",
    ],
    body_template:
      "*Hotel Accommodation Details*\n" +
      "Dear {{1}}, here are your confirmed hotel details for {{3}} ({{2}}):\n{{4}}",
  },
  transport_details: {
    key: "transport_details",
    env_key: "LEMINAI_TEMPLATE_TRANSPORT_DETAILS",
    fallback_env_key: null,
    default_template_name: "transport_details",
    language_env_key: "LEMINAI_TEMPLATE_TRANSPORT_DETAILS_LANGUAGE",
    recipient_type: "client",
    permission: { module: "transports", action: "read" },
    header_type: null,
    variables: [
      "client_name",
      "query_number",
      "itinerary_name",
      "transport_details",
    ],
    body_template:
      "*Transport Details*\n" +
      "Dear {{1}}, here are your confirmed transport details for {{3}} ({{2}}):\n{{4}}",
  },
  quary_acknowledgement: {
    key: "quary_acknowledgement",
    env_key: "LEMINAI_TEMPLATE_QUARY_ACKNOWLEDGEMENT",
    fallback_env_key: null,
    default_template_name: "query_received",
    language_env_key: "LEMINAI_TEMPLATE_QUARY_ACKNOWLEDGEMENT_LANGUAGE",
    recipient_type: "client",
    permission: { module: "quaries", action: "read" },
    header_type: "named_text",
    named_header_param: "number",
    named_body_params: [
      "client",
      "itinerary",
      "travelfrom",
      "travelto",
      "adults",
      "children",
    ],
    variables: [
      "query_number",
      "client_name",
      "itinerary_name",
      "travel_date",
      "return_date",
      "total_adults",
      "total_children",
    ],
    body_template:
      "*Enquiry received • {{1}}*\n" +
      "Dear {{2}}, thank you for your enquiry.\n" +
      "Itinerary: {{3}}\n" +
      "Travel from: {{4}}\n" +
      "Travel to: {{5}}\n" +
      "Adults: {{6}}\n" +
      "Children: {{7}}\n" +
      "Our team will follow up.",
  },
};

export function resolve_template_config(template_key) {
  const config = WHATSAPP_TEMPLATES[template_key];
  if (!config) {
    return null;
  }

  const primary_name = process.env[config.env_key]?.trim() || "";
  const fallback_name = config.fallback_env_key
    ? process.env[config.fallback_env_key]?.trim() || ""
    : "";
  const template_name = primary_name || fallback_name || null;

  const language =
    process.env[config.language_env_key]?.trim() ||
    process.env.LEMINAI_TEMPLATE_LANGUAGE?.trim() ||
    null;

  const missing_reasons = [];
  if (!template_name) {
    missing_reasons.push(
      `${config.env_key} is not configured (suggested Meta template: ${config.default_template_name}).`,
    );
  }
  if (!language) {
    missing_reasons.push("LEMINAI_TEMPLATE_LANGUAGE is not configured.");
  }

  return {
    ...config,
    template_name,
    language,
    expected_param_count: config.variables.length,
    is_configured: missing_reasons.length === 0,
    missing_reason: missing_reasons.join(" ") || null,
  };
}

export function list_template_configs() {
  return Object.keys(WHATSAPP_TEMPLATES).map((key) => {
    const resolved = resolve_template_config(key);
    return {
      key: resolved.key,
      env_key: resolved.env_key,
      default_template_name: resolved.default_template_name,
      template_name: resolved.template_name,
      language: resolved.language,
      expected_param_count: resolved.expected_param_count,
      variables: resolved.variables,
      header_type: resolved.header_type,
      recipient_type: resolved.recipient_type,
      is_configured: resolved.is_configured,
      missing_reason: resolved.missing_reason,
    };
  });
}
