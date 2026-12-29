import { randomUUID } from "node:crypto";
import pool from "../config/db.js";
import { render_message, templates } from "../utils/whatsapp.js";
import { build_template_payload } from "../utils/whatsapp_data.js";
import {
  list_template_configs,
  resolve_template_config,
} from "../utils/whatsapp_templates.js";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function has_permission(user, module, action) {
  if (!Array.isArray(user?.permissions)) return true;
  return user.permissions.some(
    (perm) => perm.module === module && perm.action === action,
  );
}

export const list_whatsapp_templates = async (_req, res) => {
  return res.status(200).json({
    success: true,
    data: list_template_configs(),
  });
};

export const preview_whatsapp_template_message = async (req, res) => {
  const {
    quary_id,
    template_type,
    booking_id,
    payment_id,
    cancellation_reason,
    refundable_amount,
  } = req.body || {};

  if (typeof quary_id !== "string" || !uuid.test(quary_id)) {
    return res.status(400).json({
      success: false,
      message: "A valid quary_id is required.",
    });
  }

  const config = resolve_template_config(template_type);
  if (!config) {
    return res.status(400).json({
      success: false,
      message: "A valid template_type is required.",
    });
  }

  if (
    config.permission &&
    !has_permission(
      req.user,
      config.permission.module,
      config.permission.action,
    )
  ) {
    return res.status(403).json({
      success: false,
      message: "You do not have permission to preview this template.",
    });
  }

  const payload = await build_template_payload(pool, {
    quary_id,
    organization_id: req.user.organization_id,
    branch_id: req.user.branch_id,
    template_type,
    booking_id: typeof booking_id === "string" && uuid.test(booking_id) ? booking_id : null,
    payment_id: typeof payment_id === "string" && uuid.test(payment_id) ? payment_id : null,
    cancellation_reason:
      typeof cancellation_reason === "string" ? cancellation_reason.trim() : null,
    refundable_amount,
  });

  if (payload.error) {
    return res.status(payload.status || 400).json({
      success: false,
      message: payload.error,
    });
  }

  return res.status(200).json({
    success: true,
    data: {
      template_type: payload.template_type,
      template_name: payload.template_name,
      language: payload.language,
      is_configured: payload.is_configured,
      missing_reason: payload.missing_reason,
      recipient_name: payload.recipient_name,
      recipient_phone: payload.recipient_phone,
      variables: payload.variables,
      template_params: payload.template_params,
      preview_text: payload.preview_text,
      attachment: payload.attachment,
      booking_id: payload.booking_id,
    },
  });
};

export const queue_whatsapp_template_message = async (req, res) => {
  const quary_id = req.body?.quary_id;
  const template_type = req.body?.template_type;
  const auto_fill = req.body?.auto_fill === true;
  let template_params = req.body?.template_params;
  const idempotency_key = req.get("Idempotency-Key") || randomUUID();
  const is_valid_template_type =
    typeof template_type === "string" && Object.hasOwn(templates, template_type);
  const resolved = is_valid_template_type
    ? resolve_template_config(template_type)
    : null;
  const template_name =
    resolved?.template_name ||
    (is_valid_template_type
      ? process.env["LEMINAI_TEMPLATE_" + template_type.toUpperCase()]
      : null);
  const template_language =
    resolved?.language || process.env.LEMINAI_TEMPLATE_LANGUAGE;
  const expected_param_count = is_valid_template_type
    ? Math.max(
        0,
        ...Array.from(
          templates[template_type].matchAll(/{{(\d+)}}/g),
          (match) => Number(match[1]),
        ),
      )
    : 0;

  if (
    typeof quary_id !== "string" ||
    !uuid.test(quary_id) ||
    !is_valid_template_type ||
    !/^[\w.-]{1,100}$/.test(idempotency_key)
  ) {
    return res.status(400).json({
      success: false,
      message:
        "A valid quary_id, configured template_type, and matching template_params are required; Idempotency-Key must be 1-100 letters, numbers, dots or dashes when supplied.",
    });
  }

  if (
    resolved?.permission &&
    !has_permission(
      req.user,
      resolved.permission.module,
      resolved.permission.action,
    )
  ) {
    return res.status(403).json({
      success: false,
      message: "You do not have permission to send this WhatsApp template.",
    });
  }

  if (!process.env.LEMINAI_API_KEY || !template_name || !template_language) {
    return res.status(503).json({
      success: false,
      message:
        resolved?.missing_reason ||
        "LeMinAI API key, template name or template language is not configured.",
    });
  }

  let recipient_name = null;
  let recipient_phone = null;
  let booking_id = null;
  let attachment = null;
  let organization_id = req.user.organization_id;
  let branch_id = req.user.branch_id;

  if (auto_fill || template_params === undefined) {
    const built = await build_template_payload(pool, {
      quary_id,
      organization_id: req.user.organization_id,
      branch_id: req.user.branch_id,
      template_type,
      booking_id:
        typeof req.body?.booking_id === "string" && uuid.test(req.body.booking_id)
          ? req.body.booking_id
          : null,
      payment_id:
        typeof req.body?.payment_id === "string" && uuid.test(req.body.payment_id)
          ? req.body.payment_id
          : null,
      cancellation_reason:
        typeof req.body?.cancellation_reason === "string"
          ? req.body.cancellation_reason.trim()
          : null,
      refundable_amount: req.body?.refundable_amount,
    });
    if (built.error) {
      return res.status(built.status || 400).json({
        success: false,
        message: built.error,
      });
    }
    template_params = built.template_params;
    recipient_name = built.recipient_name;
    recipient_phone = built.recipient_phone;
    booking_id = built.booking_id;
    attachment = built.attachment;
    organization_id = built.quary.organization_id;
    branch_id = built.quary.branch_id;
  } else {
    if (
      !Array.isArray(template_params) ||
      template_params.length !== expected_param_count ||
      template_params.some(
        (value) =>
          !["string", "number"].includes(typeof value) ||
          String(value).length > 1024,
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "A valid quary_id, configured template_type, and matching template_params are required; Idempotency-Key must be 1-100 letters, numbers, dots or dashes when supplied.",
      });
    }

    const { rows: customers } = await pool.query(
      `SELECT q.id, q.organization_id, q.branch_id, c.name, c.phone
       FROM quaries q
       JOIN clients c ON c.id = q.client
       WHERE q.id = $1
         AND q.organization_id = $2
         AND c.organization_id = q.organization_id
         AND ($3::uuid IS NULL OR q.branch_id = $3)
         AND q.deleted_at IS NULL`,
      [quary_id, req.user.organization_id, req.user.branch_id],
    );
    const customer = customers[0];
    if (!customer?.phone) {
      return res.status(404).json({
        success: false,
        message: "Query or customer phone number not found.",
      });
    }
    recipient_name = customer.name || "Customer";
    recipient_phone = customer.phone;
    organization_id = customer.organization_id;
    branch_id = customer.branch_id;
  }

  const { content, params } = render_message(template_type, template_params);
  const event_key =
    `leminai:template:${req.user.organization_id}:` + idempotency_key;
  const media_token = attachment ? randomUUID() : null;
  const media_expires_at = attachment
    ? new Date(Date.now() + 7 * 86400000)
    : null;

  const { rows: inserted } = await pool.query(
    `INSERT INTO whatsapp_messages (
       organization_id, branch_id, quary_id, recipient_name, recipient_phone,
       notification_type, content, template_params, campaign_name, event_key,
       booking_id, attachment, media_token, media_expires_at
     )
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     ON CONFLICT (event_key) DO NOTHING
     RETURNING id, status`,
    [
      organization_id,
      branch_id,
      quary_id,
      recipient_name,
      recipient_phone,
      template_type,
      content,
      JSON.stringify(params),
      template_name,
      event_key,
      booking_id,
      attachment,
      media_token,
      media_expires_at,
    ],
  );

  let queued = inserted[0];
  if (!queued) {
    const { rows } = await pool.query(
      `SELECT id, status FROM whatsapp_messages
       WHERE event_key = $1 AND organization_id = $2`,
      [event_key, organization_id],
    );
    queued = rows[0];
  }

  return res.status(202).json({
    success: true,
    id: queued.id,
    status: queued.status,
  });
};

export const get_whatsapp_history = async (req, res) => {
  const { quary_id } = req.params;
  if (typeof quary_id !== "string" || !uuid.test(quary_id)) {
    return res.status(400).json({
      success: false,
      message: "Invalid quary_id.",
    });
  }

  const can_payments = has_permission(req.user, "payments", "read");
  const can_hotel = has_permission(req.user, "hotels", "read");
  const can_transport = has_permission(req.user, "transports", "read");

  const { rows } = await pool.query(
    `SELECT
        id, booking_id, recipient_name, recipient_phone,
        notification_type, content, campaign_name, status,
        attachment, failure_reason, sent_at, created_at, updated_at
     FROM whatsapp_messages
     WHERE quary_id = $1
       AND organization_id = $2
       AND ($3::uuid IS NULL OR branch_id IS NOT DISTINCT FROM $3::uuid)
       AND ($4 OR notification_type NOT IN ('first_payment', 'payment_receipt', 'refund_confirmation'))
       AND ($5 OR notification_type NOT IN ('hotel_request', 'hotel_booking', 'hotel_confirmation', 'hotel_accommodation_details'))
       AND ($6 OR notification_type NOT IN ('transport_request', 'transport_booking', 'transport_confirmation', 'transport_details'))
     ORDER BY created_at DESC`,
    [
      quary_id,
      req.user.organization_id,
      req.user.branch_id ?? null,
      can_payments,
      can_hotel,
      can_transport,
    ],
  );

  return res.status(200).json({
    success: true,
    data: rows,
  });
};
