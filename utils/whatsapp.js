import {
  WHATSAPP_TEMPLATES,
  resolve_template_config,
} from "./whatsapp_templates.js";

export const public_url = () =>
  (
    process.env.BOOKING_PUBLIC_URL ||
    "http://localhost:" + (process.env.PORT || 3000)
  ).replace(/\/$/, "");

export const templates = {
  ...Object.fromEntries(
    Object.entries(WHATSAPP_TEMPLATES).map(([key, config]) => [
      key,
      config.body_template,
    ]),
  ),
  hotel_request:
    "*Hotel booking request • {{1}}*\nDear {{2}}, please check availability for {{3}}.\nGuests: {{4}}\nStay: {{5}}\nRooms: {{6}}\nMeals: {{7}}\nNotes: {{8}}\nConfirm or reject securely: {{9}}\nThank you.",
  transport_request:
    "*Transport booking request • {{1}}*\nDear {{2}}, please arrange travel for {{3}}.\nGuests: {{4}}\nTravel: {{5}}\nVehicle: {{6}}\nSeats: {{7}}\nNotes: {{8}}\nConfirm or reject securely: {{9}}\nThank you.",
  hotel_confirmation:
    "*Hotel confirmed • {{1}}*\nDear {{2}}, your stay is confirmed.\nHotel: {{3}}\nStay: {{4}}\nGuests: {{5}}\nRooms: {{6}}\nRoom numbers: {{7}}\nDetails: {{8}}\nEnjoy your stay!",
  transport_confirmation:
    "*Transport confirmed • {{1}}*\nDear {{2}}, your ride is confirmed.\nTravel: {{3}}\nGuests: {{4}}\nVehicle: {{5}}\nDriver: {{6}}\nSeats: {{7}}\nDetails: {{8}}\nSafe travels!",
  quary_status:
    "*Trip update • {{1}}*\nDear {{2}}, your trip with {{3}} is {{4}}.\nTrip: {{5}}\nGuests: {{6}}\nContact: {{7}}\nThank you.",
  first_payment:
    "*First payment received • {{1}}*\nDear {{2}}, {{3}} received {{4}}.\nReference: {{5}}\nBalance: {{6}}\nTrip: {{7}}\nItinerary: {{8}}\nPlease find your invoice attached.",
  itinerary_followup:
    "*Your itinerary • {{1}}*\nDear {{2}}, here is your itinerary from {{3}}.\nTrip: {{4}}\nGuests: {{5}}\nContact: {{6}}\nPlease see the attached PDF.",
};

const named_template_parameters = {
  quary_acknowledgement: WHATSAPP_TEMPLATES.quary_acknowledgement.named_body_params,
};

export function render_message(type, values) {
  const params = values.map(
    (value) =>
      String(value ?? "")
        .replace(/\s+/g, " ")
        .trim() || "—",
  );
  const template_body = templates[type];
  if (!template_body) {
    throw new Error(`Unsupported WhatsApp template type: ${type}`);
  }
  const content = template_body.replace(
    /{{(\d+)}}/g,
    (_, n) => params[n - 1],
  );
  return { content, params };
}

export async function queue_message(
  db,
  q,
  type,
  name,
  phone,
  values,
  key,
  attachment = null,
) {
  const { content, params } = render_message(type, values);
  const resolved = resolve_template_config(type);
  const campaign_name =
    resolved?.template_name ||
    process.env["LEMINAI_TEMPLATE_" + type.toUpperCase()] ||
    null;

  await db.query(
    `INSERT INTO whatsapp_messages
 (organization_id,branch_id,quary_id,booking_id,email_job_id,recipient_name,recipient_phone,
 notification_type,content,template_params,campaign_name,event_key,attachment)
 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT(event_key) DO NOTHING`,
    [
      q.organization_id,
      q.branch_id,
      q.quary_id,
      q.booking_id || null,
      q.email_job_id || null,
      name,
      phone,
      type,
      content,
      JSON.stringify(params),
      campaign_name,
      key,
      attachment,
    ],
  );
  return content;
}

export async function send_whatsapp(row, request = fetch) {
  const api_key = process.env.LEMINAI_API_KEY;
  if (!api_key || !row.recipient_phone) {
    return {
      status: "failed",
      retryable: false,
      reason: "LeMinAI API key or recipient is not configured.",
    };
  }

  const digits = String(row.recipient_phone).replace(/\D/g, "");
  const to =
    digits.length === 10
      ? `91${digits}`
      : /^[1-9]\d{7,14}$/.test(digits)
        ? digits
        : null;
  if (!to) {
    return {
      status: "failed",
      retryable: false,
      reason: "Recipient phone number is invalid.",
    };
  }

  const is_service_message = row.notification_type === "service_message";
  let endpoint;
  let body;
  if (is_service_message) {
    const message = row.provider_payload?.text?.body;
    if (row.provider_payload?.type !== "text" || typeof message !== "string") {
      return {
        status: "failed",
        retryable: false,
        reason: "Queued service message payload is invalid.",
      };
    }
    endpoint = "/api/v1/messages/service";
    body = { to, type: "text", text: { body: message } };
  } else {
    const resolved = resolve_template_config(row.notification_type);
    const template_environment_key =
      resolved?.env_key ||
      "LEMINAI_TEMPLATE_" + row.notification_type.toUpperCase();
    const template_name =
      row.campaign_name ||
      resolved?.template_name ||
      process.env[template_environment_key];
    const template_language =
      resolved?.language || process.env.LEMINAI_TEMPLATE_LANGUAGE;

    if (!template_name) {
      return {
        status: "failed",
        reason: `${template_environment_key} is not configured.`,
      };
    }
    if (!template_language) {
      return {
        status: "failed",
        retryable: false,
        reason: "LEMINAI_TEMPLATE_LANGUAGE is not configured.",
      };
    }
    if (
      resolved?.header_type === "document" &&
      row.attachment &&
      !row.media_token
    ) {
      return {
        status: "failed",
        retryable: false,
        reason: "Document header media token is missing.",
      };
    }

    endpoint = "/api/v1/messages/template";
    const components = [];
    if (row.attachment) {
      components.push({
        type: "header",
        parameters: [
          {
            type: "document",
            document: {
              link: `${public_url()}/api/bookings/document/${row.media_token}`,
              filename: row.attachment,
            },
          },
        ],
      });
    }
    if (Array.isArray(row.template_params) && row.template_params.length) {
      const parameter_names = named_template_parameters[row.notification_type];
      const has_named_header = row.notification_type === "quary_acknowledgement";
      if (has_named_header) {
        components.push({
          type: "header",
          parameters: [
            {
              type: "text",
              parameter_name: "number",
              text: String(row.template_params[0] ?? ""),
            },
          ],
        });
      }
      components.push({
        type: "body",
        parameters: row.template_params
          .slice(has_named_header ? 1 : 0)
          .map((value, index) => ({
            type: "text",
            ...(parameter_names?.[index]
              ? { parameter_name: parameter_names[index] }
              : {}),
            text: String(value ?? ""),
          })),
      });
    }
    body = {
      to,
      template_name,
      language: template_language,
      ...(components.length ? { components } : {}),
    };
  }

  const base_url = (
    process.env.LEMINAI_API_URL || "https://app.leminai.com"
  ).replace(/\/$/, "");
  const response = await request(`${base_url}${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${api_key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.success === false || data?.error) {
    const provider_error =
      typeof data?.error === "string"
        ? data.error
        : typeof data?.error?.message === "string"
          ? data.error.message
          : typeof data?.error?.code === "string"
            ? data.error.code
            : typeof data?.errors?.[0]?.message === "string"
              ? data.errors[0].message
              : null;
    const provider_message =
      typeof data?.message === "string" ? data.message : null;
    return {
      status: "failed",
      retryable:
        response.ok
          ? false
          : response.status === 408 ||
            response.status === 429 ||
            response.status >= 500,
      reason: provider_error
        ? provider_message && provider_message !== provider_error
          ? `${provider_message} (${provider_error})`
          : provider_error
        : provider_message ||
          `LeMinAI rejected the message (HTTP ${response.status}).`,
    };
  }
  return {
    status: "sent",
    id:
      data?.data?.message_id ||
      data?.data?.wamid ||
      data?.message_id ||
      data?.wamid ||
      data?.messages?.[0]?.id ||
      null,
  };
}
