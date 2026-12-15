import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

export const send_quary_email = async ({
  to,
  subject,
  html,
  attachments = [],
  idempotency_key,
}) => {
  if (
    typeof to !== "string" ||
    !to.trim() ||
    typeof subject !== "string" ||
    !subject.trim() ||
    typeof html !== "string" ||
    !html.trim()
  ) {
    throw new TypeError("Invalid customer email options.");
  }

  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
    throw new Error("Resend email configuration is incomplete.");
  }

  const { data, error } = await resend.emails.send(
    {
      from: process.env.EMAIL_FROM,
      to: [to],
      subject,
      html,
      attachments,
    },
    idempotency_key ? { idempotencyKey: idempotency_key } : {},
  );

  if (error) {
    throw new Error(error.message);
  }

  return data;
};
