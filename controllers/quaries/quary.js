import { saveSelections } from "./selections.js";
import pool from "../../config/db.js";
import { randomUUID } from "node:crypto";
import { queue_email_job } from "../../utils/email_jobs.js";
import { queue_message } from "../../utils/whatsapp.js";
import { build_template_payload } from "../../utils/whatsapp_data.js";
import {
  get_itinerary_pdf_snapshot,
  get_itinerary_data_snapshot,
  get_quary_email_snapshot,
} from "../../utils/customer_email_data.js";
import { generate_receipt_no } from "../../utils/random_number.js";

const queue_quary_acknowledgement = async (db, organization_id, quary_id) => {
  const snapshot = await get_quary_email_snapshot(
    db,
    organization_id,
    quary_id,
  );
  await queue_email_job(db, {
    organization_id,
    quary_id,
    email_type: "quary_acknowledgement",
    idempotency_key: `quary:${quary_id}:acknowledgement`,
    recipient: snapshot.client.email,
    payload: { snapshot },
  });
};

export const create_quary = async (req, res) => {
  const {
    client,
    travel_month,
    date_from,
    date_to,
    adults,
    childs,
    remark,
    itinerary_id,
    assigned_to,
    pickup_location,
    drop_location,
    destination_ids,
    currency,
  } = req.body;

  const { organization_id, branch_id = null } = req.user;

  let db;

  try {
    if (
      !client ||
      !travel_month ||
      !date_from ||
      !date_to ||
      adults == null ||
      childs == null
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields.",
      });
    }

    if (
      typeof client !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        client,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid client ID.",
      });
    }

    if (
      itinerary_id != null &&
      (typeof itinerary_id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          itinerary_id,
        ))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid itinerary ID.",
      });
    }

    if (
      assigned_to != null &&
      (typeof assigned_to !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          assigned_to,
        ))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid assigned user ID.",
      });
    }

    if (
      !Array.isArray(destination_ids) ||
      !destination_ids.length ||
      !destination_ids.every(
        (id) =>
          typeof id === "string" &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            id,
          ),
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid destination IDs.",
      });
    }

    const unique_destinations = [
      ...new Set(destination_ids.map((id) => id.toLowerCase())),
    ];

    if (
      typeof travel_month !== "string" ||
      !travel_month.trim() ||
      travel_month.trim().length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid travel month.",
      });
    }

    if (
      typeof date_from !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date_from) ||
      typeof date_to !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date_to) ||
      date_to < date_from
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid travel dates.",
      });
    }

    if (
      Number.isNaN(Date.parse(date_from)) ||
      Number.isNaN(Date.parse(date_to)) ||
      new Date(date_from).toISOString().slice(0, 10) !== date_from ||
      new Date(date_to).toISOString().slice(0, 10) !== date_to ||
      date_from.startsWith("0000") ||
      date_to.startsWith("0000")
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid calendar dates.",
      });
    }

    if (!Number.isInteger(adults) || adults < 0 || adults > 2147483647) {
      return res.status(400).json({
        success: false,
        message: "Invalid number of adults.",
      });
    }

    if (!Number.isInteger(childs) || childs < 0 || childs > 2147483647) {
      return res.status(400).json({
        success: false,
        message: "Invalid number of children.",
      });
    }

    if (remark != null && typeof remark !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid remark.",
      });
    }

    if (
      pickup_location != null &&
      (typeof pickup_location !== "string" ||
        pickup_location.trim().length > 150)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid pickup location.",
      });
    }

    if (
      drop_location != null &&
      (typeof drop_location !== "string" || drop_location.trim().length > 150)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid drop location.",
      });
    }

    if (
      currency !== undefined &&
      (typeof currency !== "string" || !/^[a-zA-Z]{3}$/.test(currency))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid currency.",
      });
    }

    db = await pool.connect();

    await db.query("BEGIN");

    // Check travel date
    const date_check = await db.query(
      `SELECT $1::date >= CURRENT_DATE AS is_valid`,
      [date_from],
    );

    if (!date_check.rows[0].is_valid) {
      await db.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message: "Travel date cannot be in the past.",
      });
    }

    // Check client
    const client_details = await db.query(
      `SELECT id FROM active_clients
       WHERE id = $1
       AND organization_id = $2
       AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id = $3)
       AND status = 'active'
       FOR SHARE`,
      [client, organization_id, branch_id],
    );

    if (!client_details.rowCount) {
      await db.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message: "Invalid or inactive client.",
      });
    }

    // Check itinerary
    if (itinerary_id) {
      const itinerary = await db.query(
        `SELECT id FROM active_itineraries
         WHERE id = $1
         AND organization_id = $2
         AND user_id = $3
         AND branch_id IS NOT DISTINCT FROM $4::uuid
         AND status = 'active'
         FOR SHARE`,
        [itinerary_id, organization_id, req.user.id, branch_id],
      );

      if (!itinerary.rowCount) {
        await db.query("ROLLBACK");

        return res.status(400).json({
          success: false,
          message: "Invalid or inactive itinerary.",
        });
      }
    }

    // Check assigned user
    if (assigned_to) {
      const user = await db.query(
        `SELECT id FROM users
       WHERE id = $1 AND organization_id = $2
         AND ($3::uuid IS NULL OR branch_id = $3)
         FOR SHARE`,
      [assigned_to, organization_id, branch_id],
      );

      if (!user.rowCount) {
        await db.query("ROLLBACK");

        return res.status(400).json({
          success: false,
          message: "Invalid assigned user.",
        });
      }
    }

    // Check destinations
    const destinations = await db.query(
      `SELECT id FROM active_destinations
       WHERE organization_id = $1
       AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id = $3)
       AND id = ANY($2::uuid[])
       AND status = 'active'
       FOR SHARE`,
      [organization_id, unique_destinations, branch_id],
    );

    if (destinations.rowCount !== unique_destinations.length) {
      await db.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message: "One or more destinations are invalid.",
      });
    }

    const quary_no = await generate_receipt_no("quary");

    // Create quary
    const result = await db.query(
      `INSERT INTO quaries
       (
         organization_id,
         branch_id,
         client,
         quary_no,
         travel_month,
         date_from,
         date_to,
         adults,
         childs,
         remark,
         itinerary_id,
         assigned_to,
         pickup_location,
         drop_location,
         currency, creator_id, creator_name
       )
       VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, $9, $10,
         $11, $12, $13, $14, $15, $16, (SELECT name FROM users WHERE id = $16 AND organization_id = $1))
       RETURNING *`,
      [
        organization_id,
        branch_id,
        client,
        quary_no,
        travel_month.trim(),
        date_from,
        date_to,
        adults,
        childs,
        remark || null,
        itinerary_id || null,
        assigned_to || null,
        pickup_location?.trim() || null,
        drop_location?.trim() || null,
        currency?.toLowerCase() || "inr",
        req.user.id,
      ],
    );

    const quary_id = result.rows[0].id;

    // Insert destinations
    for (const [index, destination_id] of unique_destinations.entries()) {
      await db.query(
        `INSERT INTO quary_destinations
         (quary_id, destination_id, visit_order)
         VALUES ($1, $2, $3)`,
        [quary_id, destination_id, index + 1],
      );
    }

    await queue_quary_acknowledgement(db, organization_id, quary_id);

    await db.query("COMMIT");

    return res.status(201).json({
      success: true,
      message: "Quary created successfully.",
      data: {
        ...result.rows[0],
        destination_ids: unique_destinations,
      },
    });
  } catch (error) {
    if (db) {
      await db.query("ROLLBACK");
    }
    console.log(error);
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  } finally {
    if (db) {
      db.release();
    }
  }
};

export const list_quaries = async (req, res) => {
  const organization_id = req.user.organization_id;

  const archived = req.query?.archived === "true";
  try {
    const result = await pool.query(
      `SELECT
         q.*,
         b.branch_name,
         c.name AS client_name, c.deleted_at AS client_name_deleted_at,
         c.phone AS client_phone,
         c.email AS client_email,
         c.client_type,
         COALESCE(u.name, q.deleted_user_name || ' (No longer available)') AS assigned_user_name,
         COALESCE(created_user.name, q.creator_name) AS creator_user_name,
         created_user.phone AS creator_user_phone,
         created_user.designation AS creator_user_designation,
         i.name AS itinerary_name, i.deleted_at AS itinerary_name_deleted_at,
         (q.adults::bigint + q.childs) AS total_passengers,
         (q.date_to - q.date_from + 1) AS total_days,
         (q.date_to - q.date_from) AS total_nights
       FROM quaries q
       LEFT JOIN branches b ON b.id = q.branch_id
         AND b.organization_id = q.organization_id
       JOIN clients c ON c.id = q.client
         AND c.organization_id = q.organization_id
       LEFT JOIN users u ON u.id = q.assigned_to
         AND u.organization_id = q.organization_id
       LEFT JOIN users created_user ON created_user.id = q.creator_id
         AND created_user.organization_id = q.organization_id
       LEFT JOIN itineraries i ON i.id = q.itinerary_id
         AND i.organization_id = q.organization_id
       WHERE q.organization_id = $1
       AND (q.deleted_at IS NOT NULL) = $2
       AND ($3::uuid IS NULL OR q.branch_id IS NOT DISTINCT FROM $3::uuid)
       ORDER BY q.created_at DESC`,
      [organization_id, archived, req.user.branch_id],
    );

    const destinations = await pool.query(
      `SELECT
         qd.quary_id,
         d.id AS destination_id,
         d.title, d.deleted_at,
         d.state,
         d.country
       FROM quary_destinations qd
       JOIN quaries q ON q.id = qd.quary_id
       JOIN destinations d ON d.id = qd.destination_id
         AND d.organization_id = q.organization_id
       WHERE q.organization_id = $1
       AND (q.deleted_at IS NOT NULL) = $2
       AND ($3::uuid IS NULL OR q.branch_id IS NOT DISTINCT FROM $3::uuid)`,
      [organization_id, archived, req.user.branch_id],
    );

    return res.status(200).json({
      success: true,
      message: "Quaries fetched successfully.",
      data: {
        quaries: result.rows,
        destinations: destinations.rows,
      },
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const get_quary = async (req, res) => {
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
        message: "Invalid quary ID.",
      });
    }

    const result = await pool.query(
      `SELECT
         q.*,
         b.branch_name,
         COALESCE(u.name, q.deleted_user_name || ' (No longer available)') AS assigned_user_name,
         COALESCE(created_user.name, q.creator_name) AS creator_user_name,
         created_user.phone AS creator_user_phone,
         created_user.designation AS creator_user_designation,
         (q.adults::bigint + q.childs) AS total_passengers,
         (q.date_to - q.date_from + 1) AS total_days,
         (q.date_to - q.date_from) AS total_nights
       FROM active_quaries q
       LEFT JOIN branches b ON b.id = q.branch_id
         AND b.organization_id = q.organization_id
       LEFT JOIN users u ON u.id = q.assigned_to
         AND u.organization_id = q.organization_id
       LEFT JOIN users created_user ON created_user.id = q.creator_id
         AND created_user.organization_id = q.organization_id
       WHERE q.id = $1 AND q.organization_id = $2
         AND ($3::uuid IS NULL OR q.branch_id IS NOT DISTINCT FROM $3::uuid)`,
      [id, organization_id, req.user.branch_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Quary not found.",
      });
    }

    const quary = result.rows[0];

    const client = await pool.query(
      `SELECT * FROM clients
       WHERE id = $1 AND organization_id = $2
         AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id=$3)`,
      [quary.client, organization_id, req.user.branch_id],
    );

    const itinerary = quary.itinerary_snapshot
      ? { rows: [quary.itinerary_snapshot] }
      : await pool.query(
          `SELECT id, name, (SELECT policies FROM itinerary_documents WHERE itinerary_id=$1) AS policies, (SELECT terms FROM itinerary_documents WHERE itinerary_id=$1) AS terms, notes, currency, base_price, cover_image_link, images_link, inclusions, exclusions FROM itineraries
           WHERE id = $1 AND organization_id = $2`,
          [quary.itinerary_id, organization_id],
        );
    let itinerary_data = itinerary.rows[0] || null;

    if (itinerary_data) {
      if (itinerary_data.itinerary && itinerary_data.destinations) {
        itinerary_data = { ...itinerary_data.itinerary, ...itinerary_data };
      } else {
        const itinerary_destinations = await pool.query(
          `SELECT relationship.visit_order, d.*
           FROM itinerary_destinations relationship
           JOIN destinations d ON d.id = relationship.destination_id
             AND d.organization_id = $2
           WHERE relationship.itinerary_id = $1
           ORDER BY relationship.visit_order`,
          [itinerary_data.id, organization_id],
        );
        itinerary_data = {
          ...itinerary_data,
          destinations: itinerary_destinations.rows,
        };
      }
    }

    const destinations = await pool.query(
      `SELECT d.*
       FROM quary_destinations qd
       JOIN quaries q ON q.id = qd.quary_id
       JOIN destinations d ON d.id = qd.destination_id
         AND d.organization_id = q.organization_id
       WHERE qd.quary_id = $1
       AND q.organization_id = $2`,
      [id, organization_id],
    );

    return res.status(200).json({
      success: true,
      message: "Quary fetched successfully.",
      data: {
        quary,
        client: client.rows[0] || null,
        itinerary: itinerary_data,
        destinations: destinations.rows,
      },
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_my_quaries = async (req, res) => {
  const organization_id = req.user.organization_id;
  const user_id = req.user.id;

  try {
    const result = await pool.query(
      `SELECT
         q.*,
         c.name AS client_name, c.deleted_at AS client_name_deleted_at,
         c.phone AS client_phone,
         c.email AS client_email,
         i.name AS itinerary_name, i.deleted_at AS itinerary_name_deleted_at
       FROM active_quaries q
       JOIN clients c ON c.id = q.client
         AND c.organization_id = q.organization_id
       LEFT JOIN itineraries i ON i.id = q.itinerary_id
         AND i.organization_id = q.organization_id
       WHERE q.organization_id = $1
       AND q.assigned_to = $2
       AND ($3::uuid IS NULL OR q.branch_id IS NOT DISTINCT FROM $3::uuid)
       ORDER BY q.created_at DESC`,
      [organization_id, user_id, req.user.branch_id],
    );

    return res.status(200).json({
      success: true,
      message: "Quaries fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_client_quaries = async (req, res) => {
  const { client_id } = req.params;

  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        client_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid client ID.",
      });
    }

    const result = await pool.query(
      `SELECT
         q.*,
         i.name AS itinerary_name, i.deleted_at AS itinerary_name_deleted_at,
         COALESCE(u.name, q.deleted_user_name || ' (No longer available)') AS assigned_user_name
       FROM active_quaries q
       LEFT JOIN itineraries i ON i.id = q.itinerary_id
         AND i.organization_id = q.organization_id
       LEFT JOIN users u ON u.id = q.assigned_to
         AND u.organization_id = q.organization_id
       WHERE q.organization_id = $1
       AND q.client = $2
       AND ($3::uuid IS NULL OR q.branch_id IS NOT DISTINCT FROM $3::uuid)
       ORDER BY q.created_at DESC`,
      [organization_id, client_id, req.user.branch_id],
    );

    return res.status(200).json({
      success: true,
      message: "Client quaries fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_quary = async (req, res) => {
  const { id } = req.params;

  const {
    travel_month,
    date_from,
    date_to,
    adults,
    childs,
    remark,
    pickup_location,
    drop_location,
    destination_ids,
  } = req.body;

  const organization_id = req.user.organization_id;

  let db;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid quary ID.",
      });
    }

    if (
      typeof travel_month !== "string" ||
      !travel_month.trim() ||
      travel_month.trim().length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid travel month.",
      });
    }

    if (
      typeof date_from !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date_from) ||
      typeof date_to !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date_to) ||
      date_to < date_from
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid travel dates.",
      });
    }

    if (
      Number.isNaN(Date.parse(date_from)) ||
      Number.isNaN(Date.parse(date_to)) ||
      new Date(date_from).toISOString().slice(0, 10) !== date_from ||
      new Date(date_to).toISOString().slice(0, 10) !== date_to ||
      date_from.startsWith("0000") ||
      date_to.startsWith("0000")
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid calendar dates.",
      });
    }

    if (!Number.isInteger(adults) || adults < 0 || adults > 2147483647) {
      return res.status(400).json({
        success: false,
        message: "Invalid number of adults.",
      });
    }

    if (!Number.isInteger(childs) || childs < 0 || childs > 2147483647) {
      return res.status(400).json({
        success: false,
        message: "Invalid number of children.",
      });
    }

    if (remark != null && typeof remark !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid remark.",
      });
    }

    if (
      pickup_location != null &&
      (typeof pickup_location !== "string" ||
        pickup_location.trim().length > 150)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid pickup location.",
      });
    }

    if (
      drop_location != null &&
      (typeof drop_location !== "string" || drop_location.trim().length > 150)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid drop location.",
      });
    }

    if (
      !Array.isArray(destination_ids) ||
      !destination_ids.length ||
      !destination_ids.every(
        (id) =>
          typeof id === "string" &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            id,
          ),
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid destination IDs.",
      });
    }

    const unique_destinations = [
      ...new Set(destination_ids.map((id) => id.toLowerCase())),
    ];

    db = await pool.connect();

    await db.query("BEGIN");

    // Check existing quary
    const quary = await db.query(
      `SELECT id, status, itinerary_id
       FROM active_quaries
       WHERE id = $1 AND organization_id = $2
         AND ($3::uuid IS NULL OR branch_id IS NOT DISTINCT FROM $3::uuid)
       FOR UPDATE`,
      [id, organization_id, req.user.branch_id],
    );

    if (!quary.rowCount) {
      await db.query("ROLLBACK");

      return res.status(404).json({
        success: false,
        message: "Quary not found.",
      });
    }

    if (!["pending", "draft"].includes(quary.rows[0].status)) {
      await db.query("ROLLBACK");

      return res.status(409).json({
        success: false,
        message: "Only pending quaries can be updated.",
      });
    }

    // Check travel date
    const date_check = await db.query(
      `SELECT $1::date >= CURRENT_DATE AS is_valid`,
      [date_from],
    );

    if (!date_check.rows[0].is_valid) {
      await db.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message: "Travel date cannot be in the past.",
      });
    }

    // Check destinations
    const destinations = await db.query(
      `SELECT id FROM active_destinations
       WHERE organization_id = $1
       AND id = ANY($2::uuid[])
       AND status = 'active'
       FOR SHARE`,
      [organization_id, unique_destinations],
    );

    if (destinations.rowCount !== unique_destinations.length) {
      await db.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message: "One or more destinations are invalid.",
      });
    }

    const result = await db.query(
      `UPDATE active_quaries SET
         travel_month = $1,
         date_from = $2,
         date_to = $3,
         adults = $4,
         childs = $5,
         remark = $6,
         pickup_location = $7,
         drop_location = $8,
         updated_at = NOW()
       WHERE id = $9 AND organization_id = $10
       RETURNING *`,
      [
        travel_month.trim(),
        date_from,
        date_to,
        adults,
        childs,
        remark || null,
        pickup_location?.trim() || null,
        drop_location?.trim() || null,
        id,
        organization_id,
      ],
    );

    // Remove old destination mappings
    await db.query(
      `DELETE FROM quary_destinations
       WHERE quary_id = $1`,
      [id],
    );

    // Insert new destination mappings
    for (const [index, destination_id] of unique_destinations.entries()) {
      await db.query(
        `INSERT INTO quary_destinations
         (quary_id, destination_id, visit_order)
         VALUES ($1, $2, $3)`,
        [id, destination_id, index + 1],
      );
    }

    await db.query("COMMIT");

    return res.status(200).json({
      success: true,
      message: "Quary updated successfully.",
      data: {
        ...result.rows[0],
        destination_ids: unique_destinations,
      },
    });
  } catch (error) {
    if (db) {
      await db.query("ROLLBACK");
    }

    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  } finally {
    if (db) {
      db.release();
    }
  }
};

export const assign_quary = async (req, res) => {
  const { id } = req.params;
  const { assigned_to } = req.body;

  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid quary ID.",
      });
    }

    if (
      assigned_to !== null &&
      (typeof assigned_to !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          assigned_to,
        ))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid assigned user ID.",
      });
    }

    if (assigned_to) {
      const user = await pool.query(
        `SELECT id FROM users
         WHERE id = $1 AND organization_id = $2
           AND ($3::uuid IS NULL OR branch_id = $3)`,
        [assigned_to, organization_id, req.user.branch_id],
      );

      if (!user.rowCount) {
        return res.status(400).json({
          success: false,
          message: "Invalid assigned user.",
        });
      }
    }

    const result = await pool.query(
      `UPDATE active_quaries SET
         assigned_to = $1,
         deleted_user_name = NULL,
         updated_at = NOW()
       WHERE id = $3
       AND organization_id = $4
       AND ($5::uuid IS NULL OR branch_id IS NOT DISTINCT FROM $5::uuid)
       AND status IN ('pending', 'draft', 'confirmed', 'ongoing')
       RETURNING *`,
      [assigned_to, id, organization_id, req.user.branch_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Quary not found or cannot be assigned.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Quary assignment updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const assign_quary_itinerary = async (req, res) => {
  const { id } = req.params;
  const { itinerary_id } = req.body;

  const organization_id = req.user.organization_id;
  let db;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid quary ID.",
      });
    }

    if (
      itinerary_id !== null &&
      (typeof itinerary_id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          itinerary_id,
        ))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid itinerary ID.",
      });
    }

    db = await pool.connect();
    await db.query("BEGIN");

    const quary = await db.query(
      `SELECT id,organization_id,branch_id,currency FROM active_quaries
       WHERE id = $1 AND organization_id = $2
         AND ($3::uuid IS NULL OR branch_id IS NOT DISTINCT FROM $3::uuid)
         AND status IN ('pending', 'draft')
       FOR UPDATE`,
      [id, organization_id, req.user.branch_id],
    );

    if (!quary.rowCount) {
      await db.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Quary not found or cannot be updated.",
      });
    }

    let new_itinerary_base_price = 0;
    if (itinerary_id) {
      const itinerary = await db.query(
        `SELECT id, base_price FROM active_itineraries
         WHERE id = $1
         AND organization_id = $2
         AND user_id = $3
         AND branch_id IS NOT DISTINCT FROM $4::uuid
         AND status = 'active'
         FOR SHARE`,
        [itinerary_id, organization_id, req.user.id, quary.rows[0].branch_id],
      );

      if (!itinerary.rowCount) {
        await db.query("ROLLBACK");
        return res.status(400).json({
          success: false,
          message: "Invalid or inactive itinerary.",
        });
      }
      new_itinerary_base_price = Number(itinerary.rows[0].base_price || 0);
    }

    if (!(await saveSelections(db, quary.rows[0], req.body))) {
      await db.query("ROLLBACK");
      return res.status(400).json({
        message: "Check the selected hotels and vehicle for this query.",
      });
    }

    const itinerary_snapshot = itinerary_id
      ? await get_itinerary_data_snapshot(db, organization_id, itinerary_id)
      : null;
    if (itinerary_snapshot) {
      const query_destinations = await db.query(
        `SELECT destination_id FROM quary_destinations
         WHERE quary_id=$1 ORDER BY visit_order`,
        [id],
      );
      const query_destination_ids = query_destinations.rows
        .map((row) => row.destination_id.toLowerCase())
        .sort();
      const itinerary_destination_ids = itinerary_snapshot.destinations
        .map((destination) => destination.id.toLowerCase())
        .sort();
      if (
        query_destination_ids.length !== itinerary_destination_ids.length ||
        query_destination_ids.some(
          (destination_id, index) =>
            destination_id !== itinerary_destination_ids[index],
        )
      ) {
        await db.query("ROLLBACK");
        return res.status(400).json({
          success: false,
          message: "Selected itinerary destinations must match the query destinations.",
        });
      }
    }

    const old_snapshot = quary.rows[0].itinerary_snapshot;
    const old_itinerary_base_price = Number(
      old_snapshot?.itinerary?.base_price || old_snapshot?.base_price || 0,
    );

    const result = await db.query(
      `UPDATE active_quaries SET
         itinerary_id = $1,
         itinerary_snapshot = $2::jsonb,
         sub_total = GREATEST(0, COALESCE(sub_total, 0) - $6 + $7),
         final_amount = GREATEST(
           0,
           GREATEST(0, COALESCE(sub_total, 0) - $6 + $7) - COALESCE(discount, 0) + COALESCE(tax_amount, 0)
         ),
         updated_at = NOW()
       WHERE id = $3
       AND organization_id = $4
       AND ($5::uuid IS NULL OR branch_id IS NOT DISTINCT FROM $5::uuid)
       AND status IN ('pending', 'draft')
       RETURNING *`,
      [
        itinerary_id,
        itinerary_snapshot ? JSON.stringify(itinerary_snapshot) : null,
        id,
        organization_id,
        req.user.branch_id,
        old_itinerary_base_price,
        new_itinerary_base_price,
      ],
    );

    if (!result.rowCount) {
      await db.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Quary not found or cannot be updated.",
      });
    }

    if (itinerary_id) {
      await queue_quary_acknowledgement(db, organization_id, id);

      const waiting_job = await db.query(
        `SELECT id, payload
         FROM email_jobs
         WHERE quary_id = $1
           AND organization_id = $2
           AND email_type = 'itinerary_followup'
           AND status = 'waiting_itinerary'
         FOR UPDATE`,
        [id, organization_id],
      );

      if (waiting_job.rowCount) {
        const current_snapshot = await get_quary_email_snapshot(
          db,
          organization_id,
          id,
        );
        const previous_payload =
          typeof waiting_job.rows[0].payload === "string"
            ? JSON.parse(waiting_job.rows[0].payload)
            : waiting_job.rows[0].payload;
        const payment_snapshot = {
          ...previous_payload.snapshot,
          quary: {
            ...previous_payload.snapshot.quary,
            itinerary_id: current_snapshot.quary.itinerary_id,
            itinerary_name: current_snapshot.quary.itinerary_name,
          },
        };
        const itinerary_snapshot = await get_itinerary_pdf_snapshot(
          db,
          payment_snapshot,
        );

        if (!itinerary_snapshot.available) {
          await db.query("ROLLBACK");
          return res.status(400).json({
            success: false,
            message:
              "Assigned itinerary destinations must match the quary destinations.",
          });
        }

        await db.query(
          `UPDATE email_jobs
           SET payload = $1::jsonb,
               status = 'pending',
               next_attempt_at = NOW(),
               locked_at = NULL
           WHERE id = $2 AND organization_id = $3`,
          [
            JSON.stringify({
              ...previous_payload,
              snapshot: payment_snapshot,
              itinerary_document: itinerary_snapshot.data,
            }),
            waiting_job.rows[0].id,
            organization_id,
          ],
        );
      }
    }

    await db.query("COMMIT");

    return res.status(200).json({
      success: true,
      message: "Quary itinerary updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    if (db) {
      try {
        await db.query("ROLLBACK");
      } catch (rollback_error) {
        console.error(rollback_error);
      }
    }

    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  } finally {
    if (db) {
      db.release();
    }
  }
};

export const update_quary_price = async (req, res) => {
  const { id } = req.params;

  let { sub_total, discount = 0, tax_amount = 0, currency } = req.body;

  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid quary ID.",
      });
    }

    // Check existing quary
    const quary = await pool.query(
      `SELECT id, itinerary_id FROM active_quaries
       WHERE id = $1
       AND organization_id = $2
       AND status IN ('pending', 'draft')
       AND payment_method IS NULL
       AND payment_status = 'partial'`,
      [id, organization_id],
    );

    if (!quary.rowCount) {
      return res.status(409).json({
        success: false,
        message: "Quary not found or pricing cannot be updated.",
      });
    }

    // Get subtotal from itinerary if available
    if (quary.rows[0].itinerary_id) {
      const itinerary = await pool.query(
        `SELECT base_price FROM active_itineraries
         WHERE id = $1 AND organization_id = $2`,
        [quary.rows[0].itinerary_id, organization_id],
      );

      if (!itinerary.rowCount) {
        return res.status(404).json({
          success: false,
          message: "Itinerary not found.",
        });
      }

      sub_total = itinerary.rows[0].base_price;
    }

    if (
      !Number.isInteger(sub_total) ||
      sub_total <= 0 ||
      sub_total > 2147483647
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid subtotal.",
      });
    }

    if (!Number.isInteger(discount) || discount < 0 || discount > sub_total) {
      return res.status(400).json({
        success: false,
        message: "Invalid discount amount.",
      });
    }

    if (
      !Number.isInteger(tax_amount) ||
      tax_amount < 0 ||
      tax_amount > 2147483647
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid tax amount.",
      });
    }

    if (
      currency !== undefined &&
      (typeof currency !== "string" || !/^[a-zA-Z]{3}$/.test(currency))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid currency.",
      });
    }

    const final_amount = sub_total - discount + tax_amount;

    if (final_amount <= 0 || final_amount > 2147483647) {
      return res.status(400).json({
        success: false,
        message: "Final amount must be positive and within the allowed limit.",
      });
    }

    const result = await pool.query(
      `UPDATE active_quaries SET
         sub_total = $1,
         discount = $2,
         tax_amount = NULLIF($3, 0),
         final_amount = $4,
         currency = COALESCE($5, currency),
         updated_at = NOW()
       WHERE id = $6
       AND organization_id = $7
       AND status IN ('pending', 'draft')
       AND payment_method IS NULL
       AND payment_status = 'partial'
       AND itinerary_id IS NOT DISTINCT FROM $8::uuid
       RETURNING *`,
      [
        sub_total,
        discount,
        tax_amount,
        final_amount,
        currency?.toLowerCase() || null,
        id,
        organization_id,
        quary.rows[0].itinerary_id,
      ],
    );

    if (!result.rowCount) {
      return res.status(409).json({
        success: false,
        message: "Quary not found or pricing cannot be updated.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Quary pricing updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  }
};

export const update_quary_status = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  const organization_id = req.user.organization_id;

  let db;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid quary ID.",
      });
    }

    if (
      !["pending", "draft", "confirmed", "ongoing", "completed", "cancelled"].includes(
        status,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid quary status.",
      });
    }

    db = await pool.connect();
    await db.query("BEGIN");

    // Lock this enquiry so simultaneous requests cannot queue the same change twice.
    const current = await db.query(
      `SELECT * FROM active_quaries
       WHERE id = $1 AND organization_id = $2
         AND ($3::uuid IS NULL OR branch_id IS NOT DISTINCT FROM $3::uuid)
       FOR UPDATE`,
      [id, organization_id, req.user.branch_id],
    );

    if (!current.rowCount) {
      await db.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Quary not found.",
      });
    }

    let quary = current.rows[0];
    if (status === "confirmed" && !quary.itinerary_id) {
      await db.query("ROLLBACK");
      return res.status(409).json({
        success: false,
        message: "Assign an itinerary before confirming this query.",
      });
    }
    if (quary.status !== status) {
      const result = await db.query(
        `UPDATE active_quaries SET status = $1, updated_at = NOW()
         WHERE id = $2 AND organization_id = $3
           AND ($4::uuid IS NULL OR branch_id IS NOT DISTINCT FROM $4::uuid)
         RETURNING *`,
        [status, id, organization_id, req.user.branch_id],
      );
      quary = result.rows[0];

      if (["confirmed", "completed", "cancelled"].includes(status)) {
        const snapshot = await get_quary_email_snapshot(
          db,
          organization_id,
          id,
        );
        if (snapshot.client.email) {
          await queue_email_job(db, {
            organization_id,
            quary_id: id,
            email_type: "quary_status",
            idempotency_key: `quary_status:${id}:${status}:${Math.floor(1000000000 + Math.random() * 9000000000)}`,
            recipient: snapshot.client.email,
            payload: { snapshot },
          });
        }
      }

      if (status === "confirmed" || status === "cancelled") {
        const wa_template_type =
          status === "confirmed" ? "query_confirmed" : "trip_cancellation";
        const wa_payload = await build_template_payload(db, {
          quary_id: id,
          organization_id,
          branch_id: quary.branch_id,
          template_type: wa_template_type,
          cancellation_reason:
            req.body?.cancellation_reason || req.body?.reason || null,
          refundable_amount: req.body?.refundable_amount ?? null,
        });
        if (!wa_payload.error && wa_payload.recipient_phone) {
          await queue_message(
            db,
            {
              organization_id,
              branch_id: quary.branch_id,
              quary_id: id,
            },
            wa_template_type,
            wa_payload.recipient_name,
            wa_payload.recipient_phone,
            wa_payload.template_params,
            `${wa_template_type}:${id}:${Date.now()}`,
          );
        }
      }
    }

    await db.query("COMMIT");

    return res.status(200).json({
      success: true,
      message: "Quary status updated successfully.",
      data: quary,
    });
  } catch (error) {
    if (db) await db.query("ROLLBACK");
    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  } finally {
    db?.release();
  }
};

export const delete_quary = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE quaries SET deleted_at = NOW()
       WHERE deleted_at IS NULL AND id = $1 AND organization_id = $2
       AND ($3::uuid IS NULL OR branch_id = $3)
       RETURNING *`,
      [id, req.user.organization_id, req.user.branch_id],
    );
    if (!result.rowCount) {
      return res
        .status(404)
        .json({ success: false, message: "Query not found." });
    }
    return res
      .status(200)
      .json({ success: true, message: "Query deleted successfully." });
  } catch (error) {
    if (error.code === "22P02")
      return res
        .status(400)
        .json({ success: false, message: "Invalid query ID." });
    if (error.code === "23503")
      return res
        .status(409)
        .json({ success: false, message: "This query is still in use." });
    return res
      .status(500)
      .json({ success: false, message: "Could not delete this query." });
  }
};

export const discard_quary = async (req, res) => {
  try {
    const result = await pool.query(
      `DELETE FROM quaries
       WHERE id = $1
         AND organization_id = $2
         AND ($3::uuid IS NULL OR branch_id = $3)
         AND status IN ('pending', 'draft')
       RETURNING id`,
      [req.params.id, req.user.organization_id, req.user.branch_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Pending query or draft not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Query discarded permanently.",
    });
  } catch (error) {
    if (error.code === "22P02") {
      return res.status(400).json({
        success: false,
        message: "Invalid query ID.",
      });
    }
    return res.status(500).json({
      success: false,
      message: "Could not discard this query.",
    });
  }
};
