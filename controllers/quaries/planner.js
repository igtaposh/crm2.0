import pool from "../../config/db.js";

export async function getPlanner(req, res) {
  const { id } = req.params;
  const { organization_id, branch_id, permissions } = req.user;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    return res.status(400).json({ message: "Invalid query ID." });
  }
  const read = permissions.some(
    (p) => p.module === "quaries" && p.action === "read",
  );
  const result = await pool.query(
    `SELECT q.id,q.quary_no,q.branch_id,q.itinerary_id,q.itinerary_snapshot,q.status,q.payment_status,
            q.date_from::text,q.date_to::text,CURRENT_DATE::text AS today,
            q.adults,q.childs,q.currency,
            q.date_to - q.date_from + 1 AS total_days,
            COALESCE(c.name,c.company_name) AS client_name,i.name AS itinerary_name,
            qt.transport_id
     FROM active_quaries q
     JOIN clients c ON c.id=q.client AND c.organization_id=q.organization_id
     LEFT JOIN quary_transport qt ON qt.quary_id=q.id
     LEFT JOIN itineraries i ON i.id=q.itinerary_id AND i.organization_id=q.organization_id
     WHERE q.id=$1 AND q.organization_id=$2 AND ($3::uuid IS NULL OR q.branch_id=$3)
       AND ($4 OR q.creator_id=$5)`,
    [id, organization_id, branch_id, read, req.user.id],
  );
  const query = result.rows[0];
  if (!query) return res.status(404).json({ message: "Query not found." });

  const destinations = (
    await pool.query(
      `SELECT d.id,d.title FROM quary_destinations qd JOIN destinations d ON d.id=qd.destination_id
     WHERE qd.quary_id=$1 AND d.organization_id=$2 ORDER BY qd.visit_order,d.title`,
      [id, organization_id],
    )
  ).rows;
  const bookings = (
    await pool.query(
      "SELECT kind,status,count(*)::int AS count FROM bookings WHERE quary_id=$1 AND organization_id=$2 GROUP BY kind,status",
      [id, organization_id],
    )
  ).rows;
  const days = query.itinerary_name
    ? (
        await pool.query(
          "SELECT * FROM itinerary_days WHERE itinerary_id=$1 ORDER BY day_number",
          [query.itinerary_id],
        )
      ).rows
    : [];

  const destinationIds = destinations.map((d) => d.id);
  const params = [
    organization_id,
    query.branch_id,
    destinationIds,
    query.currency,
  ];
  const hotels = (
    await pool.query(
      `SELECT h.id,h.name,h.phone,h.destinations,h.stars,h.cover_image_link,h.base_price,h.currency,
       h.price_valid_from::text,h.price_valid_to::text,ih.checkin_order
     FROM active_hotels h
     JOIN active_hotel_vendors v ON v.id=h.vendor AND v.organization_id=h.organization_id
     LEFT JOIN quary_hotels ih ON ih.hotel_id=h.id AND ih.quary_id=$5
     WHERE h.organization_id=$1 AND (h.branch_id IS NULL OR h.branch_id=$2)
       AND (v.branch_id IS NULL OR v.branch_id=$2)
       AND h.destinations=ANY($3::uuid[]) AND lower(h.currency)=lower($4)
       AND h.status='active' AND v.status='active'
     ORDER BY h.stars DESC,h.base_price,h.name`,
      [...params, query.id],
    )
  ).rows;

  // The planner ranks vehicles using their linked destinations and location.
  const vehicles = (
    await pool.query(
      `SELECT t.id,t.vehicle_name AS name,t.vehicle_type,t.vehicle_number,t.phone,
       t.location,c.destination_ids,c.destination_names,
       op.name AS operator,op.phone AS operator_phone,
       t.cover_image_link,t.base_price,t.currency,t.price_valid_from::text,t.price_valid_to::text
     FROM active_transports t
     LEFT JOIN transport_coverage c ON c.transport_id=t.id
     JOIN active_transport_operators op ON op.id=t.operator AND op.organization_id=t.organization_id
     WHERE t.organization_id=$1 AND (t.branch_id IS NULL OR t.branch_id=$2)
       AND (op.branch_id IS NULL OR op.branch_id=$2) AND lower(t.currency)=lower($3)
       AND t.status='active' AND op.status='active'
     ORDER BY t.base_price,t.vehicle_name`,
      [organization_id, query.branch_id, query.currency],
    )
  ).rows;

  const itineraries = (
    await pool.query(
      `SELECT i.id,i.name,(SELECT count(*)::int FROM itinerary_days WHERE itinerary_id=i.id) AS total_days
     FROM active_itineraries i
     WHERE i.organization_id=$1 AND i.branch_id IS NOT DISTINCT FROM $2::uuid
       AND i.user_id=$5
       AND i.status='active' AND lower(i.currency)=lower($4)
       AND ARRAY(SELECT destination_id FROM itinerary_destinations WHERE itinerary_id=i.id ORDER BY destination_id)
         = ARRAY(SELECT unnest($3::uuid[]) ORDER BY 1)
     ORDER BY i.name`,
      [...params, req.user.id],
    )
  ).rows;
  res.json({
    success: true,
    data: {
      query,
      destinations,
      bookings,
      days,
      hotels,
      vehicles,
      itineraries,
    },
  });
}
