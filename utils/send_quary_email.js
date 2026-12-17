import "dotenv/config";
import { Resend } from "resend";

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

  const api_key = process.env.RESEND_API_KEY?.trim();
  if (!api_key) {
    throw new Error("RESEND_API_KEY is missing in the backend .env file.");
  }

  const resend = new Resend(api_key);
  const from = process.env.EMAIL_FROM?.trim() || "UttaraCRM@resend.dev";

  const { data, error } = await resend.emails.send(
    {
      from,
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
