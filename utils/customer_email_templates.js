const escape_html = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const format_date = (value) => {
  if (!value) {
    return "";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
};

const format_amount = (value, currency) => {
  if (value == null || value === "") {
    return "";
  }

  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    return "";
  }

  return `${String(currency || "INR").toUpperCase()} ${amount.toLocaleString(
    "en-IN",
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    },
  )}`;
};

const row = (label, value) => {
  if (value == null || value === "") {
    return "";
  }

  return `<tr>
    <td style="padding:9px 12px;color:#607080;font-size:13px;border-bottom:1px solid #e8edf0;">${escape_html(label)}</td>
    <td style="padding:9px 12px;color:#203746;font-size:13px;font-weight:600;text-align:right;border-bottom:1px solid #e8edf0;">${escape_html(value)}</td>
  </tr>`;
};

const shell = ({ organization_name, title, content, footer }) => `
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>${escape_html(title)}</title>
  </head>
  <body style="margin:0;padding:24px 10px;background:#f2f6f7;font-family:Arial,Helvetica,sans-serif;color:#203746;">
    <div style="display:none;max-height:0;overflow:hidden;">${escape_html(title)}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #e2e9ec;border-radius:14px;overflow:hidden;">
      <tr>
        <td style="padding:28px 32px;background:#123b4b;color:#ffffff;">
          <div style="font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#b9d8d8;">${escape_html(organization_name)}</div>
          <div style="margin-top:12px;font-size:25px;line-height:1.25;font-weight:700;">${escape_html(title)}</div>
        </td>
      </tr>
      <tr><td style="padding:28px 32px;">${content}</td></tr>
      <tr>
        <td style="padding:20px 32px;background:#f7fafb;border-top:1px solid #e8edf0;color:#607080;font-size:12px;line-height:1.6;">
          ${footer}
          <div style="margin-top:12px;color:#87949d;">This is an automated email from ${escape_html(organization_name)}.</div>
        </td>
      </tr>
    </table>
  </body>
</html>`;

const contact_line = (organization, branch) =>
  [
    branch?.phone || organization?.phone,
    branch?.email || organization?.email,
    organization?.website,
  ]
    .filter(Boolean)
    .map(escape_html)
    .join(" &nbsp;|&nbsp; ");

const duration_text = (quary) => {
  if (!quary.date_from || !quary.date_to) {
    return "";
  }

  const from = new Date(`${quary.date_from}T00:00:00Z`);
  const to = new Date(`${quary.date_to}T00:00:00Z`);
  const nights = Math.round((to - from) / 86400000);
  if (!Number.isFinite(nights) || nights < 0) {
    return "";
  }

  return `${nights + 1} days / ${nights} nights`;
};

export const create_quary_acknowledgement_email = (snapshot) => {
  const { organization, branch, client, representative, quary } = snapshot;
  const company_name = branch?.branch_name || organization.name;
  const destinations = quary.destinations.map(
    (destination) => destination.title,
  );
  const pricing =
    quary.final_amount == null
      ? ""
      : row(
          "Final package amount",
          format_amount(quary.final_amount, quary.currency),
        );
  const representative_details = representative
    ? [
        representative.name,
        representative.designation,
        representative.email,
        representative.phone,
      ]
        .filter(Boolean)
        .map(escape_html)
        .join(" &nbsp;|&nbsp; ")
    : "";
  const subject = `Travel Enquiry Received Successfully | ${quary.quary_no}`;
  const content = `
    <p style="margin:0 0 14px;font-size:16px;line-height:1.7;">Dear ${escape_html(client.name)},</p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.7;color:#526574;">Your travel enquiry has been successfully registered with our team. We are currently reviewing your requirements and coordinating the necessary arrangements for your journey. Accommodation and transportation details will be communicated separately once they have been finalized and confirmed.</p>
    <div style="margin:18px 0;padding:13px 15px;border-left:4px solid #d59a42;background:#fff8e9;color:#6b5229;font-size:13px;line-height:1.6;">
      This email acknowledges receipt of your enquiry only. It does not represent a confirmed booking.
    </div>
    <h2 style="margin:24px 0 8px;font-size:16px;color:#123b4b;">Enquiry details</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #e8edf0;border-radius:8px;">
      ${row("Reference", quary.quary_no)}
      ${row("Created", format_date(quary.created_at))}
      ${row("Package", quary.itinerary_name)}
      ${row("Destinations", destinations.join(", "))}
      ${row("Travel month", quary.travel_month)}
      ${row("Arrival", format_date(quary.date_from))}
      ${row("Departure", format_date(quary.date_to))}
      ${row("Duration", duration_text(quary))}
      ${row("Travellers", `${quary.adults} adults, ${quary.childs} children`)}
      ${row("Pickup", quary.pickup_location)}
      ${row("Drop-off", quary.drop_location)}
      ${row("Enquiry status", quary.status)}
      ${pricing}
    </table>
    ${
      representative_details
        ? `<p style="margin:18px 0 0;font-size:13px;line-height:1.7;color:#526574;"><strong style="color:#203746;">Your travel representative:</strong><br>${representative_details}</p>`
        : ""
    }
    <p style="margin:22px 0 0;font-size:14px;line-height:1.7;color:#526574;">We appreciate the opportunity to help plan your journey.</p>`;
  const footer = `
    <strong style="color:#203746;">${escape_html(company_name)}</strong>
    ${branch?.branch_name ? `<br>${escape_html(branch.branch_name)}` : ""}
    ${contact_line(organization, branch) ? `<br>${contact_line(organization, branch)}` : ""}`;

  return {
    subject,
    html: shell({
      organization_name: company_name,
      title: "We've received your travel enquiry",
      content,
      footer,
    }),
  };
};

export const create_payment_email = (
  snapshot,
  { first_payment = false, itinerary_attached = false } = {},
) => {
  const { organization, branch, client, quary, payment, invoice } = snapshot;
  const company_name = branch?.branch_name || organization.name;
  const currency = payment.currency || quary.currency;
  const subject = first_payment
    ? `Payment Received & Travel Itinerary | ${quary.quary_no}`
    : `Payment Received | ${quary.quary_no}`;
  const introduction = first_payment
    ? `We are pleased to confirm that your payment towards your upcoming travel package has been successfully received and recorded. Thank you for choosing us as your travel partner.`
    : `Your payment towards your travel package has been successfully received and recorded. Thank you for choosing us as your travel partner.`;
  const attachment_text = itinerary_attached
    ? "Please find your detailed travel itinerary and payment receipt attached to this email."
    : first_payment
      ? "Your payment receipt is attached. Our team is preparing your detailed travel itinerary and will share it with you once it is ready."
      : "Please find your payment receipt attached to this email.";
  const content = `
    <p style="margin:0 0 14px;font-size:16px;line-height:1.7;">Dear ${escape_html(client.name)},</p>
    <p style="margin:0 0 14px;font-size:14px;line-height:1.7;color:#526574;">Greetings from ${escape_html(company_name)}!</p>
    <p style="margin:0 0 14px;font-size:14px;line-height:1.7;color:#526574;">${escape_html(introduction)}</p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.7;color:#526574;">${escape_html(attachment_text)} These documents contain your travel and payment information. Any accommodation or transportation arrangements awaiting supplier confirmation remain provisional; our team will notify you once they are finalized.</p>
    <h2 style="margin:22px 0 8px;font-size:16px;color:#123b4b;">Travel and payment summary</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #e8edf0;">
      ${row("Enquiry reference", quary.quary_no)}
      ${row("Travel package", quary.itinerary_name)}
      ${row("Destinations", quary.destinations.map((destination) => destination.title).join(", "))}
      ${row("Travel dates", `${format_date(quary.date_from)} - ${format_date(quary.date_to)}`)}
      ${row("Travellers", `${quary.adults} adults, ${quary.childs} children`)}
      ${row("Package amount", format_amount(quary.final_amount, currency))}
      ${row("Current payment", format_amount(payment.amount, currency))}
      ${row("Total received", format_amount(snapshot.payment_summary.total_received, currency))}
      ${row("Outstanding balance", format_amount(invoice.due_amount, currency))}
      ${row("Payment reference", payment.payment_no)}
      ${row("Payment method", payment.payment_method)}
      ${row("Payment status", quary.payment_status)}
    </table>
    <p style="margin:22px 0 0;font-size:14px;line-height:1.7;color:#526574;">We look forward to making your journey comfortable and memorable.</p>`;
  const footer = `
    <strong style="color:#203746;">${escape_html(company_name)}</strong>
    ${branch?.branch_name ? `<br>${escape_html(branch.branch_name)}` : ""}
    ${contact_line(organization, branch) ? `<br>${contact_line(organization, branch)}` : ""}`;

  return {
    subject,
    html: shell({
      organization_name: company_name,
      title: first_payment ? "Payment received" : "Payment acknowledgement",
      content,
      footer,
    }),
  };
};

export const create_itinerary_followup_email = (snapshot) => {
  const { organization, branch, client, quary } = snapshot;
  const company_name = branch?.branch_name || organization.name;
  const subject = `Your Travel Itinerary | ${quary.quary_no}`;
  const content = `
    <p style="margin:0 0 14px;font-size:16px;line-height:1.7;">Dear ${escape_html(client.name)},</p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.7;color:#526574;">Your travel itinerary is now ready. Please find the itinerary attached. Any accommodation or transportation arrangements awaiting supplier confirmation remain provisional; our team will notify you once they are finalized.</p>
    <p style="margin:0;font-size:14px;line-height:1.7;color:#526574;">Enquiry reference: <strong>${escape_html(quary.quary_no)}</strong></p>`;
  const footer = `
    <strong style="color:#203746;">${escape_html(company_name)}</strong>
    ${branch?.branch_name ? `<br>${escape_html(branch.branch_name)}` : ""}
    ${contact_line(organization, branch) ? `<br>${contact_line(organization, branch)}` : ""}`;

  return {
    subject,
    html: shell({
      organization_name: company_name,
      title: "Your travel itinerary is ready",
      content,
      footer,
    }),
  };
};

export const create_quary_status_email = (snapshot) => {
  const { organization, branch, client, quary } = snapshot;
  const company_name = branch?.branch_name || organization.name;
  let title;
  let message;

  if (quary.status === "confirmed") {
    title = "Your booking is confirmed";
    message = "We’re looking forward to your trip! Please check the details below and contact our team if anything needs to change.";
  } else if (quary.status === "completed") {
    title = "Thank you for travelling with us";
    message = "We hope you enjoyed your trip. Thank you for trusting us with your travel plans. We’d love to hear what you enjoyed and what we could do better next time.";
  } else if (quary.status === "cancelled") {
    title = "Your booking has been cancelled";
    message = "We’re sorry your trip couldn’t go ahead as planned. If you have questions about the cancellation or would like to explore other dates, our team is here to help.";
  } else {
    throw new Error("Unsupported quary status for customer email.");
  }

  const destinations = quary.destinations.map((destination) => destination.title);
  const content = `
    <p style="margin:0 0 14px;font-size:16px;line-height:1.7;">Dear ${escape_html(client.name)},</p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.7;color:#526574;">${message}</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      ${row("Reference", quary.quary_no)}
      ${row("Package", quary.itinerary_name)}
      ${row("Destinations", destinations.join(", "))}
      ${row("Start date", format_date(quary.date_from))}
      ${row("End date", format_date(quary.date_to))}
    </table>`;

  return {
    subject: `${title} | ${quary.quary_no}`,
    html: shell({
      organization_name: company_name,
      title,
      content,
      footer: contact_line(organization, branch),
    }),
  };
};
