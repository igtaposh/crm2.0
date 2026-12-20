export const public_url = () =>
  (
    process.env.BOOKING_PUBLIC_URL ||
    "http://localhost:" + (process.env.PORT || 3000)
  ).replace(/\/$/, "");

export const templates = {
  hotel_request:
    "*Hotel booking request • {{1}}*\nDear {{2}}, please check availability for {{3}}.\nGuests: {{4}}\nStay: {{5}}\nRooms: {{6}}\nMeals: {{7}}\nNotes: {{8}}\nConfirm or reject securely: {{9}}\nThank you.",
  transport_request:
    "*Transport booking request • {{1}}*\nDear {{2}}, please arrange travel for {{3}}.\nGuests: {{4}}\nTravel: {{5}}\nVehicle: {{6}}\nSeats: {{7}}\nNotes: {{8}}\nConfirm or reject securely: {{9}}\nThank you.",
  hotel_confirmation:
    "*Hotel confirmed • {{1}}*\nDear {{2}}, your stay is confirmed.\nHotel: {{3}}\nStay: {{4}}\nGuests: {{5}}\nRooms: {{6}}\nRoom numbers: {{7}}\nDetails: {{8}}\nEnjoy your stay!",
  transport_confirmation:
    "*Transport confirmed • {{1}}*\nDear {{2}}, your ride is confirmed.\nTravel: {{3}}\nGuests: {{4}}\nVehicle: {{5}}\nDriver: {{6}}\nSeats: {{7}}\nDetails: {{8}}\nSafe travels!",
  quary_acknowledgement:
    "*Enquiry received • {{1}}*\nDear {{2}}, thank you for contacting {{3}}.\nTrip: {{4}}\nGuests: {{5}}\nContact: {{6}}\nOur team will follow up.",
  quary_status:
    "*Trip update • {{1}}*\nDear {{2}}, your trip with {{3}} is {{4}}.\nTrip: {{5}}\nGuests: {{6}}\nContact: {{7}}\nThank you.",
  first_payment:
    "*First payment received • {{1}}*\nDear {{2}}, {{3}} received {{4}}.\nReference: {{5}}\nBalance: {{6}}\nTrip: {{7}}\nItinerary: {{8}}\nPlease find your invoice attached.",
  payment_receipt:
    "*Payment receipt • {{1}}*\nDear {{2}}, {{3}} received {{4}}.\nReference: {{5}}\nBalance: {{6}}\nTrip: {{7}}\nPlease find your invoice attached.",
  itinerary_followup:
    "*Your itinerary • {{1}}*\nDear {{2}}, here is your itinerary from {{3}}.\nTrip: {{4}}\nGuests: {{5}}\nContact: {{6}}\nPlease see the attached PDF.",
};
export function render_message(type, values) {
  const params = values.map(
    (value) =>
      String(value ?? "")
        .replace(/\s+/g, " ")
        .trim() || "—",
  );
  const content = templates[type].replace(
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
  await db.query(
    `INSERT INTO whatsapp_messages
 (organization_id,branch_id,quary_id,booking_id,email_job_id,recipient_name,recipient_phone,
 notification_type,content,template_params,campaign_name,event_key,attachment)
 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT(event_key) DO NOTHING`,
    [
      q.organization_id,
      q.branch_id,
      q.quary_id,
      q.booking_id,
      q.email_job_id,
      name,
      phone,
      type,
      content,
      JSON.stringify(params),
      process.env["AISENSY_" + type.toUpperCase()],
      key,
      attachment,
    ],
  );
  return content;
}

export async function send_whatsapp(row, request = fetch) {
  const body = {
    apiKey: process.env.AISENSY_API_KEY,
    campaignName: row.campaign_name,
    destination: "+91" + row.recipient_phone,
    userName: row.recipient_name,
    templateParams: row.template_params,
    source: "CRM",
  };
  if (row.attachment)
    body.media = {
      url: public_url() + "/api/bookings/document/" + row.media_token,
      filename: row.attachment,
    };
  const response = await request(
    "https://backend.aisensy.com/campaign/t1/api/v2",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    },
  );
  const data = await response.json().catch(() => ({}));
  if (response.status !== 200 || data?.success === false || data?.error) {
    return {
      status: "failed",
      reason:
        "AiSensy rejected submission (HTTP " +
        response.status +
        "). Check campaign, parameters and recipient.",
    };
  }
  return {
    status: "sent",
    id: data?.message_id || data?.messages?.[0]?.id || null,
  };
}
