import pool from "../config/db.js";

// Supply only the labels and IDs needed by the two forms.
async function commonOptions(user) {
  const params = [user.organization_id, user.branch_id];
  const branches = await pool.query(
    `SELECT id, branch_name FROM branches WHERE organization_id = $1
     AND status = 'active' AND ($2::uuid IS NULL OR id = $2) ORDER BY branch_name`,
    params,
  );
  const destinations = await pool.query(
    `SELECT id, title FROM active_destinations WHERE organization_id = $1
     AND status = 'active' AND ($2::uuid IS NULL OR branch_id IS NULL OR branch_id = $2) ORDER BY title`,
    params,
  );
  return { branch_id: branches.rows, destination_ids: destinations.rows };
}

const scope = `WHERE organization_id = $1 AND status = 'active'
  AND ($2::uuid IS NULL OR branch_id IS NULL OR branch_id = $2)`;

export async function queryOptions(req, res) {
  const data = await commonOptions(req.user);
  const params = [req.user.organization_id, req.user.branch_id];
  if (
    req.user.permissions.some(
      (p) => p.module === "quaries" && p.action === "create",
    )
  ) {
    data.client = (
      await pool.query(
        `SELECT id, name FROM active_clients ${scope} ORDER BY name`,
        params,
      )
    ).rows;
  }
  data.assigned_to = (
    await pool.query(
      `SELECT id, name FROM users ${scope} ORDER BY name`,
      params,
    )
  ).rows;
  data.itinerary_id = (
    await pool.query(
      `SELECT id, name FROM active_itineraries ${scope} ORDER BY name`,
      params,
    )
  ).rows;
  res.json({ success: true, data });
}

export async function itineraryOptions(req, res) {
  const data = await commonOptions(req.user);
  const params = [req.user.organization_id, req.user.branch_id];
  data.hotel_ids = (
    await pool.query(
      `SELECT id, name, destinations FROM active_hotels ${scope} ORDER BY name`,
      params,
    )
  ).rows;
  data.transport = (
    await pool.query(
      `SELECT id, vehicle_name FROM active_transports ${scope} ORDER BY vehicle_name`,
      params,
    )
  ).rows;
  data.policy = (
    await pool.query(
      `SELECT id, title FROM active_policies ${scope} ORDER BY title`,
      params,
    )
  ).rows;
  data.term = (
    await pool.query(
      `SELECT id, title FROM active_terms ${scope} ORDER BY title`,
      params,
    )
  ).rows;
  res.json({ success: true, data });
}
