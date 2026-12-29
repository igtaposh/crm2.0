import pool from "../../config/db.js";

export const create_itinerary_day = async (req, res) => {
  const {
    itinerary_id,
    day_number,
    title,
    description,
    starting_point,
    ending_point,
    distance_km,
    travel_duration,
  } = req.body;

  const organization_id = req.user.organization_id;

  try {
    if (!itinerary_id || day_number == null) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields.",
      });
    }

    if (
      typeof itinerary_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        itinerary_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid itinerary ID.",
      });
    }

    if (
      !Number.isInteger(day_number) ||
      day_number < 0 ||
      day_number > 2147483647
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid day number.",
      });
    }

    if (
      title != null &&
      (typeof title !== "string" || title.trim().length > 200)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid title.",
      });
    }

    if (description != null && typeof description !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid description.",
      });
    }

    if (
      starting_point != null &&
      (typeof starting_point !== "string" || starting_point.trim().length > 150)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid starting point.",
      });
    }

    if (
      ending_point != null &&
      (typeof ending_point !== "string" || ending_point.trim().length > 150)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid ending point.",
      });
    }

    if (
      distance_km != null &&
      (typeof distance_km !== "number" ||
        !Number.isFinite(distance_km) ||
        distance_km < 0 ||
        distance_km > 999999.99)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid distance.",
      });
    }

    if (
      travel_duration != null &&
      (typeof travel_duration !== "string" ||
        travel_duration.trim().length > 50)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid travel duration.",
      });
    }

    // Check itinerary
    const itinerary = await pool.query(
      `SELECT id FROM active_itineraries
       WHERE id = $1 AND organization_id = $2 AND user_id=$3
         AND branch_id IS NOT DISTINCT FROM $4::uuid`,
      [itinerary_id, organization_id, req.user.id, req.user.branch_id],
    );

    if (!itinerary.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Itinerary not found.",
      });
    }

    // Check duplicate day number
    const existing_day = await pool.query(
      `SELECT id FROM itinerary_days
       WHERE itinerary_id = $1 AND day_number = $2`,
      [itinerary_id, day_number],
    );

    if (existing_day.rowCount) {
      return res.status(409).json({
        success: false,
        message: "This day already exists in the itinerary.",
      });
    }

    const result = await pool.query(
      `INSERT INTO itinerary_days
       (
         itinerary_id,
         day_number,
         title,
         description,
         starting_point,
         ending_point,
         distance_km,
         travel_duration
       )
       SELECT $1, $2, $3, $4, $5, $6, $7, $8
       FROM active_itineraries
       WHERE id = $1 AND organization_id = $9 AND user_id=$10
         AND branch_id IS NOT DISTINCT FROM $11::uuid
       RETURNING *`,
      [
        itinerary_id,
        day_number,
        title?.trim() || null,
        description || null,
        starting_point?.trim() || null,
        ending_point?.trim() || null,
        distance_km ?? null,
        travel_duration?.trim() || null,
        organization_id,
        req.user.id,
        req.user.branch_id,
      ],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Itinerary not found.",
      });
    }

    return res.status(201).json({
      success: true,
      message: "Itinerary day created successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_itinerary_days = async (req, res) => {
  const itinerary_id = req.params.id;

  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        itinerary_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid itinerary ID.",
      });
    }

    // Check itinerary
    const itinerary = await pool.query(
      `SELECT id FROM active_itineraries
       WHERE id = $1 AND organization_id = $2 AND user_id=$3
         AND branch_id IS NOT DISTINCT FROM $4::uuid`,
      [itinerary_id, organization_id, req.user.id, req.user.branch_id],
    );

    if (!itinerary.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Itinerary not found.",
      });
    }

    const result = await pool.query(
      `SELECT d.*
       FROM itinerary_days d
       JOIN active_itineraries i ON i.id = d.itinerary_id
       WHERE d.itinerary_id = $1
       AND i.organization_id = $2
       AND i.user_id = $3 AND i.branch_id IS NOT DISTINCT FROM $4::uuid
       ORDER BY d.day_number ASC`,
      [itinerary_id, organization_id, req.user.id, req.user.branch_id],
    );

    return res.status(200).json({
      success: true,
      message: "Itinerary days fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const get_itinerary_day = async (req, res) => {
  const { id } = req.params;

  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid itinerary day ID.",
      });
    }

    const result = await pool.query(
      `SELECT
         d.*,
         i.name AS itinerary_name
       FROM itinerary_days d
       JOIN active_itineraries i ON i.id = d.itinerary_id
       WHERE d.id = $1 AND i.organization_id = $2
         AND i.user_id=$3 AND i.branch_id IS NOT DISTINCT FROM $4::uuid`,
      [id, organization_id, req.user.id, req.user.branch_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Itinerary day not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Itinerary day fetched successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_itinerary_day = async (req, res) => {
  const { id } = req.params;

  const {
    day_number,
    title,
    description,
    starting_point,
    ending_point,
    distance_km,
    travel_duration,
  } = req.body;

  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid itinerary day ID.",
      });
    }

    if (
      !Number.isInteger(day_number) ||
      day_number < 0 ||
      day_number > 2147483647
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid day number.",
      });
    }

    if (
      title != null &&
      (typeof title !== "string" || title.trim().length > 200)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid title.",
      });
    }

    if (description != null && typeof description !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid description.",
      });
    }

    if (
      starting_point != null &&
      (typeof starting_point !== "string" || starting_point.trim().length > 150)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid starting point.",
      });
    }

    if (
      ending_point != null &&
      (typeof ending_point !== "string" || ending_point.trim().length > 150)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid ending point.",
      });
    }

    if (
      distance_km != null &&
      (typeof distance_km !== "number" ||
        !Number.isFinite(distance_km) ||
        distance_km < 0 ||
        distance_km > 999999.99)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid distance.",
      });
    }

    if (
      travel_duration != null &&
      (typeof travel_duration !== "string" ||
        travel_duration.trim().length > 50)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid travel duration.",
      });
    }

    // Check existing itinerary day
    const itinerary_day = await pool.query(
      `SELECT d.id, d.itinerary_id, d.day_number
       FROM itinerary_days d
       JOIN active_itineraries i ON i.id = d.itinerary_id
       WHERE d.id = $1 AND i.organization_id = $2
         AND i.user_id=$3 AND i.branch_id IS NOT DISTINCT FROM $4::uuid`,
      [id, organization_id, req.user.id, req.user.branch_id],
    );

    if (!itinerary_day.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Itinerary day not found.",
      });
    }

    // Check duplicate day number
    const existing_day = await pool.query(
      `SELECT id FROM itinerary_days
       WHERE itinerary_id = $1
       AND day_number = $2
       AND id != $3`,
      [itinerary_day.rows[0].itinerary_id, day_number, id],
    );

    if (existing_day.rowCount) {
      return res.status(409).json({
        success: false,
        message: "This day already exists in the itinerary.",
      });
    }

    const result = await pool.query(
      `UPDATE itinerary_days d SET
         day_number = $1,
         title = $2,
         description = $3,
         starting_point = $4,
         ending_point = $5,
         distance_km = $6,
         travel_duration = $7
       FROM active_itineraries i
       WHERE d.id = $8
       AND i.id = d.itinerary_id
       AND i.organization_id = $9
       AND i.user_id = $10 AND i.branch_id IS NOT DISTINCT FROM $11::uuid
       RETURNING d.*`,
      [
        day_number,
        title?.trim() || null,
        description || null,
        starting_point?.trim() || null,
        ending_point?.trim() || null,
        distance_km ?? null,
        travel_duration?.trim() || null,
        id,
        organization_id,
        req.user.id,
        req.user.branch_id,
      ],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Itinerary day not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Itinerary day updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};
