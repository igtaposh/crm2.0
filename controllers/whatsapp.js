import { randomUUID } from "node:crypto";
import pool from "../config/db.js";
import { render_message, templates } from "../utils/whatsapp.js";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export const queue_whatsapp_template_message = async (req, res) => {
  const quary_id = req.body?.quary_id;
  const template_type = req.body?.template_type;
  const template_params = req.body?.template_params;
  const idempotency_key = req.get("Idempotency-Key") || randomUUID();
  const is_valid_template_type =
    typeof template_type === "string" && Object.hasOwn(templates, template_type);
  const template_name = is_valid_template_type
    ? process.env["LEMINAI_TEMPLATE_" + template_type.toUpperCase()]
    : null;
  const template_language = process.env.LEMINAI_TEMPLATE_LANGUAGE;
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
    !Array.isArray(template_params) ||
    template_params.length !== expected_param_count ||
    template_params.some(
      (value) =>
        !["string", "number"].includes(typeof value) ||
        String(value).length > 1024,
    ) ||
    !/^[\w.-]{1,100}$/.test(idempotency_key)
  ) {
    return res.status(400).json({
      success: false,
      message:
        "A valid quary_id, configured template_type, and matching template_params are required; Idempotency-Key must be 1-100 letters, numbers, dots or dashes when supplied.",
    });
  }

  if (!process.env.LEMINAI_API_KEY || !template_name || !template_language) {
    return res.status(503).json({
      success: false,
      message: "LeMinAI API key, template name or template language is not configured.",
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

  const { content, params } = render_message(template_type, template_params);
  const event_key =
    `leminai:template:${req.user.organization_id}:` + idempotency_key;
  const { rows: inserted } = await pool.query(
    `INSERT INTO whatsapp_messages (
       organization_id, branch_id, quary_id, recipient_name, recipient_phone,
       notification_type, content, template_params, campaign_name, event_key
     )
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT (event_key) DO NOTHING
     RETURNING id, status`,
    [
      customer.organization_id,
      customer.branch_id,
      customer.id,
      customer.name || "Customer",
      customer.phone,
      template_type,
      content,
      JSON.stringify(params),
      template_name,
      event_key,
    ],
  );

  let queued = inserted[0];
  if (!queued) {
    const { rows } = await pool.query(
      `SELECT id, status FROM whatsapp_messages
       WHERE event_key = $1 AND organization_id = $2`,
      [event_key, customer.organization_id],
    );
    queued = rows[0];
  }

  return res.status(202).json({
    success: true,
    id: queued.id,
    status: queued.status,
  });
};
