import pool from "../config/db.js";
import { generate_invoice_pdf } from "./generate_invoice_pdf.js";
import { generate_itinerary_pdf } from "./generate_itinerary_pdf.js";
import { send_quary_email } from "./send_quary_email.js";
import {
  create_itinerary_followup_email,
  create_payment_email,
  create_quary_acknowledgement_email,
  create_quary_status_email,
} from "./customer_email_templates.js";

const claim_next_email_job = async (db) => {
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `UPDATE email_jobs
       SET status = 'failed',
           locked_at = NULL,
           last_error = COALESCE(last_error, 'Worker lease expired after maximum attempts.')
       WHERE status = 'processing'
         AND locked_at < NOW() - INTERVAL '10 minutes'
         AND attempts >= max_attempts`,
    );

    const result = await client.query(
      `WITH next_job AS (
         SELECT id
         FROM email_jobs
         WHERE EXISTS (SELECT 1 FROM active_quaries q WHERE q.id=email_jobs.quary_id)
           AND attempts < max_attempts
           AND (
             (status = 'pending' AND next_attempt_at <= NOW())
             OR
             (status = 'processing' AND locked_at < NOW() - INTERVAL '10 minutes')
           )
         ORDER BY created_at
         FOR UPDATE SKIP LOCKED
         LIMIT 1
       )
       UPDATE email_jobs job
       SET status = 'processing',
           attempts = job.attempts + 1,
           locked_at = NOW()
       FROM next_job
       WHERE job.id = next_job.id
       RETURNING job.*`,
    );

    await client.query("COMMIT");
    return result.rows[0] || null;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

const get_payload = (job) =>
  typeof job.payload === "string" ? JSON.parse(job.payload) : job.payload;

const pdf_attachment = (buffer, filename) => ({
  filename,
  content: buffer.toString("base64"),
  contentType: "application/pdf",
});

const safe_filename = (value) =>
  String(value || "document").replace(/[^a-zA-Z0-9_-]/g, "_");

const build_email = async (job) => {
  const payload = get_payload(job);
  const snapshot = payload.snapshot;
  const attachments = [];
  let email;

  if (job.email_type === "booking_confirmation") {
    email = { subject: payload.subject, html: payload.html };
  } else if (job.email_type === "quary_acknowledgement") {
    email = create_quary_acknowledgement_email(snapshot);
  } else if (job.email_type === "quary_status") {
    email = create_quary_status_email(snapshot);
    if (snapshot.quary.status === "confirmed") {
      const itinerary_document = await get_itinerary_pdf_snapshot(
        pool,
        snapshot,
      );
      if (!itinerary_document.available) {
        throw new Error("A complete itinerary is required for confirmation.");
      }
      const pdf = await generate_itinerary_pdf(itinerary_document.data);
      attachments.push(
        pdf_attachment(
          pdf,
          `Itinerary-${safe_filename(snapshot.quary.quary_no)}.pdf`,
        ),
      );
    }
  } else if (
    ["first_payment", "payment_receipt", "itinerary_followup"].includes(
      job.email_type,
    )
  ) {
    const first_payment = job.email_type === "first_payment";
    const followup = job.email_type === "itinerary_followup";
    const itinerary_attached =
      followup || (first_payment && Boolean(payload.itinerary_document));
    if (!job.documents && itinerary_attached) {
      const pdf = await generate_itinerary_pdf(payload.itinerary_document);
      attachments.push(
        pdf_attachment(
          pdf,
          `Itinerary-${safe_filename(snapshot.quary.quary_no)}.pdf`,
        ),
      );
    }
    if (!job.documents && !followup) {
      const pdf = await generate_invoice_pdf(snapshot);
      attachments.push(
        pdf_attachment(
          pdf,
          `Invoice-${safe_filename(snapshot.payment.payment_no)}.pdf`,
        ),
      );
    }
    email = followup
      ? create_itinerary_followup_email(snapshot)
      : create_payment_email(snapshot, { first_payment, itinerary_attached });
  } else {
    throw new Error("Unsupported customer email job type.");
  }

  return {
    ...email,
    attachments: job.documents || attachments,
  };
};

// Both workers use the same immutable PDF bytes, even on retries.
export async function shared_email(db, job) {
  if (
    job.documents ||
    !["first_payment", "payment_receipt", "itinerary_followup"].includes(
      job.email_type,
    )
  )
    return build_email(job);
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      "SELECT documents FROM email_jobs WHERE id=$1 FOR UPDATE",
      [job.id],
    );
    const email = await build_email({ ...job, documents: rows[0].documents });
    if (!rows[0].documents) {
      await client.query("UPDATE email_jobs SET documents=$1 WHERE id=$2", [
        JSON.stringify(email.attachments),
        job.id,
      ]);
    }
    await client.query("COMMIT");
    return email;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export const deliver_email_job = async (
  job,
  email_sender = send_quary_email,
  db,
) => {
  if (!job.recipient) {
    throw new Error("Client email address is not available.");
  }

  const email = db ? await shared_email(db, job) : await build_email(job);
  return email_sender({
    to: job.recipient,
    subject: email.subject,
    html: email.html,
    attachments: email.attachments,
    idempotency_key: job.id,
  });
};

const record_email_job_error = async (db, job, error, terminal = false) => {
  const retry_delay_seconds = Math.min(
    300,
    30 * 2 ** Math.max(0, job.attempts - 1),
  );
  const status =
    terminal || job.attempts >= job.max_attempts ? "failed" : "pending";
  const next_attempt_at =
    status === "pending"
      ? new Date(Date.now() + retry_delay_seconds * 1000)
      : new Date();
  const message =
    error instanceof Error
      ? error.message.slice(0, 1000)
      : "Email delivery failed.";

  await db.query(
    `UPDATE email_jobs
     SET status = $1,
         next_attempt_at = $2,
         locked_at = NULL,
         last_error = $3
     WHERE id = $4 AND status = 'processing'`,
    [status, next_attempt_at, message, job.id],
  );
};

export const run_email_worker_once = async ({
  db = pool,
  email_sender = send_quary_email,
} = {}) => {
  const job = await claim_next_email_job(db);

  if (!job) {
    return false;
  }

  try {
    const result = await deliver_email_job(job, email_sender, db);

    await db.query(
      `UPDATE email_jobs
       SET status = 'accepted',
           accepted_at = NOW(),
           provider_message_id = $1,
           locked_at = NULL,
           last_error = NULL
       WHERE id = $2 AND status = 'processing'`,
      [result?.id || null, job.id],
    );
  } catch (error) {
    console.error(`Customer email job ${job.id} failed:`, error.message);
    await record_email_job_error(db, job, error, !job.recipient);
  }

  return true;
};

export const start_email_worker = () => {
  let stopped = false;
  let timer;

  const poll = async () => {
    try {
      while (await run_email_worker_once()) {
        // Drain ready jobs while preserving retry delays.
      }
    } catch (error) {
      console.error("Customer email worker failed:", error.message);
    }

    if (!stopped) {
      timer = setTimeout(poll, 5000);
    }
  };

  poll();

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
};
