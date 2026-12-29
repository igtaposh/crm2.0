import { createHmac, timingSafeEqual } from "node:crypto";
import pool from "../../config/db.js";

export const whatsapp_webhook = async (req, res) => {
  const verify_token = process.env.WHATSAPP_VERIFY_TOKEN;
  const app_secret = process.env.WHATSAPP_APP_SECRET;
  const phone_number_id = process.env.WHATSAPP_PHONE_NUMBER_ID;

  try {
    // Check environment variables
    if (!verify_token || !app_secret || !phone_number_id) {
      return res.sendStatus(503);
    }

    // Verify webhook registration from Meta
    if (req.method === "GET") {
      const mode = req.query["hub.mode"];
      const token = req.query["hub.verify_token"];
      const challenge = req.query["hub.challenge"];

      if (mode !== "subscribe" || token !== verify_token) {
        return res.sendStatus(403);
      }

      return res.type("text").send(String(challenge));
    }

    // Get webhook signature from request headers
    const signature = req.get("x-hub-signature-256") || "";

    // Validate request body and signature
    if (
      !Buffer.isBuffer(req.body) ||
      !/^sha256=[a-f0-9]{64}$/.test(signature)
    ) {
      return res.sendStatus(403);
    }

    // Generate expected signature using Meta app secret
    const expected_signature = createHmac("sha256", app_secret)
      .update(req.body)
      .digest();

    // Convert received signature into Buffer
    const received_signature = Buffer.from(signature.slice(7), "hex");

    // Compare both signatures securely
    const is_valid_signature = timingSafeEqual(
      expected_signature,
      received_signature,
    );

    if (!is_valid_signature) {
      return res.sendStatus(403);
    }

    // Convert raw request body into JSON
    let body;

    try {
      body = JSON.parse(req.body.toString());
    } catch {
      return res.sendStatus(400);
    }

    // Check webhook object
    if (body?.object !== "whatsapp_business_account") {
      return res.sendStatus(400);
    }

    const entries = body.entry || [];

    for (const entry of entries) {
      const changes = entry.changes || [];

      for (const change of changes) {
        const value = change.value;

        // Check whether webhook belongs to our WhatsApp number
        if (value?.metadata?.phone_number_id !== phone_number_id) {
          continue;
        }

        // ==========================================
        // UPDATE WHATSAPP MESSAGE STATUS
        // ==========================================

        const statuses = value.statuses || [];

        for (const message_status of statuses) {
          const provider_message_id = message_status.id;
          const status = message_status.status;
          const recipient_phone = message_status.recipient_id;

          // Only accept supported statuses
          if (!["delivered", "read", "failed"].includes(status)) {
            continue;
          }

          let failure_reason = null;

          // Get failure reason if delivery failed
          if (status === "failed") {
            const error_code = message_status.errors?.[0]?.code || "unknown";

            failure_reason = `Delivery failed: ${error_code}`;
          }

          // Update message status in database
          await pool.query(
            `UPDATE whatsapp_messages
             SET status = $2,
                 failure_reason = $3,
                 updated_at = NOW()
             WHERE provider_message_id = $1
               AND regexp_replace(COALESCE(recipient_phone, ''), '\\D', '', 'g') IN (
                 $4,
                 regexp_replace($4, '^91', '')
               )
               AND (
                 status = 'sent'
                 OR (status = 'delivered' AND $2 IN ('read', 'failed'))
               )`,
            [provider_message_id, status, failure_reason, recipient_phone],
          );
        }

        // ==========================================
        // RECEIVE WHATSAPP REPLIES
        // ==========================================

        const messages = value.messages || [];

        for (const message of messages) {
          const provider_message_id = message.id;
          const sender_phone = message.from;
          const replied_message_id = message.context?.id;

          let content = null;

          // Normal text message
          if (message.text?.body) {
            content = message.text.body;
          }

          // Template button reply
          else if (message.button?.text) {
            content = message.button.text;
          }

          // Interactive button reply
          else if (message.interactive?.button_reply?.title) {
            content = message.interactive.button_reply.title;
          }

          // Validate incoming reply
          if (!content || !replied_message_id || !provider_message_id) {
            continue;
          }

          const event_key = `incoming:${provider_message_id}`;

          // Save reply using details from the original message
          await pool.query(
            `INSERT INTO whatsapp_messages (
                organization_id,
                branch_id,
                quary_id,
                booking_id,
                recipient_name,
                recipient_phone,
                notification_type,
                content,
                template_params,
                status,
                event_key,
                provider_message_id
             )
             SELECT
                organization_id,
                branch_id,
                quary_id,
                booking_id,
                recipient_name,
                recipient_phone,
                'reply',
                $1,
                '[]',
                'received',
                $2,
                $3
             FROM whatsapp_messages
             WHERE provider_message_id = $4
               AND regexp_replace(COALESCE(recipient_phone, ''), '\\D', '', 'g') IN (
                 $5,
                 regexp_replace($5, '^91', '')
               )
             ON CONFLICT DO NOTHING`,
            [
              content,
              event_key,
              provider_message_id,
              replied_message_id,
              sender_phone,
            ],
          );
        }
      }
    }

    return res.sendStatus(200);
  } catch (error) {
    console.error("WhatsApp webhook error:", error);

    return res.sendStatus(500);
  }
};
