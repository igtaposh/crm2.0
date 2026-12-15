export const queue_email_job = async (
  db,
  {
    organization_id,
    quary_id,
    payment_no = null,
    email_type,
    idempotency_key,
    recipient,
    payload,
    status = "pending",
  },
) => {
  await db.query(
    `INSERT INTO email_jobs
     (
       organization_id,
       quary_id,
       payment_no,
       email_type,
       idempotency_key,
       recipient,
       payload,
       status
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
     ON CONFLICT (idempotency_key) DO NOTHING`,
    [
      organization_id,
      quary_id,
      payment_no,
      email_type,
      idempotency_key,
      recipient || null,
      JSON.stringify(payload),
      status,
    ],
  );
};
