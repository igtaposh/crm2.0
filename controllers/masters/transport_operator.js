import pool from "../../config/db.js";
import { generateUniqueSlug } from "../../utils/generate_unique_slug.js";

export const create_transport_operator = async (req, res) => {
  const { name, phone, address, description } = req.body;

  const { organization_id, branch_id = null } = req.user;

  try {
    if (!name || !phone) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields.",
      });
    }

    if (
      branch_id != null &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        branch_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid branch ID.",
      });
    }

    if (typeof name !== "string" || !name.trim() || name.trim().length > 150) {
      return res.status(400).json({
        success: false,
        message: "Invalid operator name.",
      });
    }

    if (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({
        success: false,
        message: "Invalid phone number.",
      });
    }

    if (address != null && typeof address !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid address.",
      });
    }

    if (description != null && typeof description !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid description.",
      });
    }

    // Check branch
    if (branch_id) {
      const branch = await pool.query(
        `SELECT id FROM branches
         WHERE id = $1 AND organization_id = $2`,
        [branch_id, organization_id],
      );

      if (!branch.rowCount) {
        return res.status(400).json({
          success: false,
          message: "Invalid branch.",
        });
      }
    }

    const slug = await generateUniqueSlug({
      name: name,
      table: "transport_operators",
      organization_id,
      branch_id,
    });

    const result = await pool.query(
      `INSERT INTO transport_operators
       (
         organization_id,
         branch_id,
         name,
         slug,
         phone,
         address,
         description, creator_id, creator_name
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, (SELECT name FROM users WHERE id = $8 AND organization_id = $1))
       RETURNING *`,
      [
        organization_id,
        branch_id || null,
        name.trim(),
        slug,
        phone,
        address || null,
        description || null,
        req.user.id,
      ],
    );

    return res.status(201).json({
      success: true,
      message: "Transport operator created successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_transport_operators = async (req, res) => {
  const organization_id = req.user.organization_id;

  try {
    const result = await pool.query(
      `SELECT
         t.*,
         b.branch_name
       FROM active_transport_operators t
       LEFT JOIN branches b ON b.id = t.branch_id
         AND b.organization_id = t.organization_id
       WHERE t.organization_id = $1
       AND ($2::uuid IS NULL OR t.branch_id IS NULL OR t.branch_id=$2)
       ORDER BY t.created_at DESC`,
      [organization_id, req.user.branch_id],
    );

    return res.status(200).json({
      success: true,
      message: "Transport operators fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const get_transport_operator = async (req, res) => {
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
        message: "Invalid transport operator ID.",
      });
    }

    const result = await pool.query(
      `SELECT
         t.*,
         b.branch_name
       FROM active_transport_operators t
       LEFT JOIN branches b ON b.id = t.branch_id
         AND b.organization_id = t.organization_id
       WHERE t.id = $1 AND t.organization_id = $2
         AND ($3::uuid IS NULL OR t.branch_id IS NULL OR t.branch_id=$3)`,
      [id, organization_id, req.user.branch_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Transport operator not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Transport operator fetched successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_transport_operator = async (req, res) => {
  const { id } = req.params;
  let { branch_id } = req.body;
  const { name, phone, address, description } = req.body;

  const organization_id = req.user.organization_id;

  if (req.user.branch_id) {
    if (branch_id && branch_id !== req.user.branch_id)
      return res.status(403).json({ success: false, message: "Branch access denied." });
    branch_id = req.user.branch_id;
  }

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid transport operator ID.",
      });
    }

    if (
      branch_id != null &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        branch_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid branch ID.",
      });
    }

    if (typeof name !== "string" || !name.trim() || name.trim().length > 150) {
      return res.status(400).json({
        success: false,
        message: "Invalid operator name.",
      });
    }

    if (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({
        success: false,
        message: "Invalid phone number.",
      });
    }

    if (address != null && typeof address !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid address.",
      });
    }

    if (description != null && typeof description !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid description.",
      });
    }

    // Check existing operator
    const operator = await pool.query(
      `SELECT id, name, slug, branch_id
       FROM active_transport_operators
       WHERE id = $1 AND organization_id = $2
         AND ($3::uuid IS NULL OR branch_id=$3)`,
      [id, organization_id, req.user.branch_id],
    );

    if (!operator.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Transport operator not found.",
      });
    }

    if (branch_id === undefined) branch_id = operator.rows[0].branch_id;

    // Check branch
    if (branch_id) {
      const branch = await pool.query(
        `SELECT id FROM branches
         WHERE id = $1 AND organization_id = $2`,
        [branch_id, organization_id],
      );

      if (!branch.rowCount) {
        return res.status(400).json({
          success: false,
          message: "Invalid branch.",
        });
      }
    }

    let slug = operator.rows[0].slug;

    if (
      operator.rows[0].name !== name.trim() ||
      operator.rows[0].branch_id !== (branch_id || null)
    ) {
      slug = await generateUniqueSlug({
        name: name,
        table: "transport_operators",
        organization_id,
        branch_id,
      });
    }

    const result = await pool.query(
      `UPDATE active_transport_operators SET
         branch_id = $1,
         name = $2,
         slug = $3,
         phone = $4,
         address = $5,
         description = $6,
         updated_at = NOW()
       WHERE id = $7 AND organization_id = $8
         AND ($9::uuid IS NULL OR branch_id=$9)
       RETURNING *`,
      [
        branch_id || null,
        name.trim(),
        slug,
        phone,
        address || null,
        description || null,
        id,
        organization_id,
        req.user.branch_id,
      ],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Transport operator not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Transport operator updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_transport_operator_status = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid transport operator ID.",
      });
    }

    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status.",
      });
    }

    const result = await pool.query(
      `UPDATE active_transport_operators SET
         status = $1,
         updated_at = NOW()
       WHERE id = $2 AND organization_id = $3
         AND ($4::uuid IS NULL OR branch_id=$4)
       RETURNING *`,
      [status, id, organization_id, req.user.branch_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Transport operator not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Transport operator status updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const delete_transport_operator = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE transport_operators SET deleted_at = NOW()
       WHERE deleted_at IS NULL AND id = $1 AND organization_id = $2
       AND ($3::uuid IS NULL OR branch_id = $3)
       RETURNING *`,
      [id, req.user.organization_id, req.user.branch_id],
    );
    if (!result.rowCount) {
      return res.status(404).json({ success: false, message: "Transport operator not found." });
    }
    return res.status(200).json({ success: true, message: "Transport operator deleted successfully." });
  } catch (error) {
    if (error.code === "22P02") return res.status(400).json({ success: false, message: "Invalid transport operator ID." });
    if (error.code === "23503") return res.status(409).json({ success: false, message: "This transport operator is still in use." });
    return res.status(500).json({ success: false, message: "Could not delete this transport operator." });
  }
};
