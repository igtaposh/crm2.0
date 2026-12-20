// Choices belong to a single query. Reusing an itinerary never changes another trip.
export async function saveSelections(db, query, body) {
  const { hotel_ids, transport } = body;
  if (hotel_ids === undefined && transport === undefined) return true;
  const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (
    !Array.isArray(hotel_ids) ||
    !hotel_ids.every((id) => typeof id === "string" && uuid.test(id)) ||
    (transport != null &&
      (typeof transport !== "string" || !uuid.test(transport)))
  )
    return false;
  const params = [
    query.id,
    query.organization_id,
    query.branch_id,
    query.currency,
  ];
  const hotels = await db.query(
    `SELECT h.id FROM active_hotels h
      JOIN quary_destinations d ON d.destination_id=h.destinations AND d.quary_id=$1
      JOIN active_hotel_vendors v ON v.id=h.vendor AND v.organization_id=h.organization_id
      WHERE h.organization_id=$2 AND (h.branch_id IS NULL OR h.branch_id=$3)
        AND (v.branch_id IS NULL OR v.branch_id=$3) AND lower(h.currency)=lower($4)
        AND h.status='active' AND v.status='active' AND h.id=ANY($5::uuid[])`,
    [...params, hotel_ids],
  );
  if (hotels.rowCount !== hotel_ids.length) return false;
  if (transport) {
    const vehicle = await db.query(
      `SELECT t.id FROM active_transports t
        JOIN active_transport_operators op ON op.id=t.operator AND op.organization_id=t.organization_id
        WHERE t.id=$1 AND t.organization_id=$2 AND (t.branch_id IS NULL OR t.branch_id=$3)
          AND (op.branch_id IS NULL OR op.branch_id=$3) AND lower(t.currency)=lower($4)
          AND t.status='active' AND op.status='active'`,
      [transport, query.organization_id, query.branch_id, query.currency],
    );
    if (!vehicle.rowCount) return false;
  }
  await db.query("DELETE FROM quary_hotels WHERE quary_id=$1", [query.id]);
  await db.query(
    `INSERT INTO quary_hotels(quary_id,hotel_id,checkin_order)
      SELECT $1,hotel,position FROM unnest($2::uuid[]) WITH ORDINALITY AS chosen(hotel,position)`,
    [query.id, hotel_ids],
  );
  await db.query("DELETE FROM quary_transport WHERE quary_id=$1", [query.id]);
  if (transport)
    await db.query(
      "INSERT INTO quary_transport(quary_id,transport_id) VALUES ($1,$2)",
      [query.id, transport],
    );
  return true;
}
