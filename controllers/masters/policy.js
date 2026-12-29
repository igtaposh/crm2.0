import pool from "../../config/db.js";
import { generateUniqueSlug } from "../../utils/generate_unique_slug.js";

export const create_policy = async (req, res) => {
  const { title, description } = req.body;

  const { organization_id, branch_id = null } = req.user;

  try {
    if (!title || !description) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields.",
      });
    }

    if (
      branch_id != null &&
      (typeof branch_id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          branch_id,
        ))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid branch ID.",
      });
    }

    if (
      typeof title !== "string" ||
      !title.trim() ||
      title.trim().length > 150
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid policy title.",
      });
    }

    if (typeof description !== "string" || !description.trim()) {
      return res.status(400).json({
        success: false,
        message: "Invalid policy description.",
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
      name: title,
      table: "policies",
      organization_id,
      branch_id,
    });

    const result = await pool.query(
      `INSERT INTO policies
       (
         organization_id,
         branch_id,
         title,
         slug,
         description, creator_id, creator_name
       )
       VALUES ($1, $2, $3, $4, $5, $6, (SELECT name FROM users WHERE id = $6 AND organization_id = $1))
       RETURNING *`,
      [
        organization_id,
        branch_id || null,
        title.trim(),
        slug,
        description.trim(),
        req.user.id,
      ],
    );

    return res.status(201).json({
      success: true,
      message: "Policy created successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_policies = async (req, res) => {
  const organization_id = req.user.organization_id;

  try {
    const result = await pool.query(
      `SELECT
         p.*,
         b.branch_name
       FROM active_policies p
       LEFT JOIN branches b ON b.id = p.branch_id
         AND b.organization_id = p.organization_id
       WHERE p.organization_id = $1
         AND ($2::uuid IS NULL OR p.branch_id IS NULL OR p.branch_id = $2)
       ORDER BY p.created_at DESC`,
      [organization_id, req.user.branch_id],
    );

    return res.status(200).json({
      success: true,
      message: "Policies fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const get_policy = async (req, res) => {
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
        message: "Invalid policy ID.",
      });
    }

    const result = await pool.query(
      `SELECT
         p.*,
         b.branch_name
       FROM active_policies p
       LEFT JOIN branches b ON b.id = p.branch_id
         AND b.organization_id = p.organization_id
       WHERE p.id = $1 AND p.organization_id = $2
         AND ($3::uuid IS NULL OR p.branch_id IS NULL OR p.branch_id=$3)`,
      [id, organization_id, req.user.branch_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Policy not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Policy fetched successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_active_policies = async (req, res) => {
  const organization_id = req.user.organization_id;

  try {
    const result = await pool.query(
      `SELECT id, branch_id, title, slug, description
       FROM active_policies
       WHERE organization_id = $1
         AND ($2::uuid IS NULL OR branch_id IS NULL OR branch_id = $2)
       AND status = 'active'
       ORDER BY title ASC`,
      [organization_id, req.user.branch_id],
    );

    return res.status(200).json({
      success: true,
      message: "Active policies fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_policy = async (req, res) => {
  const { id } = req.params;
  let { branch_id } = req.body;
  const { title, description } = req.body;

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
        message: "Invalid policy ID.",
      });
    }

    if (
      branch_id != null &&
      (typeof branch_id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          branch_id,
        ))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid branch ID.",
      });
    }

    if (
      typeof title !== "string" ||
      !title.trim() ||
      title.trim().length > 150
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid policy title.",
      });
    }

    if (typeof description !== "string" || !description.trim()) {
      return res.status(400).json({
        success: false,
        message: "Invalid policy description.",
      });
    }

    // Check existing policy
    const policy = await pool.query(
      `SELECT id, title, slug, branch_id
       FROM active_policies
       WHERE id = $1 AND organization_id = $2
         AND ($3::uuid IS NULL OR branch_id = $3)`,
      [id, organization_id, req.user.branch_id],
    );

    if (!policy.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Policy not found.",
      });
    }

    if (branch_id === undefined) branch_id = policy.rows[0].branch_id;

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

    // Generate slug if title or branch changes
    let slug = policy.rows[0].slug;

    if (
      policy.rows[0].title !== title.trim() ||
      policy.rows[0].branch_id !== (branch_id || null)
    ) {
      slug = await generateUniqueSlug({
        name: title,
        table: "policies",
        organization_id,
        branch_id,
      });
    }

    const result = await pool.query(
      `UPDATE active_policies SET
         branch_id = $1,
         title = $2,
         slug = $3,
         description = $4,
         updated_at = NOW()
       WHERE id = $5 AND organization_id = $6
         AND ($7::uuid IS NULL OR branch_id = $7)
       RETURNING *`,
      [
        branch_id || null,
        title.trim(),
        slug,
        description.trim(),
        id,
        organization_id,
        req.user.branch_id,
      ],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Policy not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Policy updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_policy_status = async (req, res) => {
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
        message: "Invalid policy ID.",
      });
    }

    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid policy status.",
      });
    }

    const result = await pool.query(
      `UPDATE active_policies SET
         status = $1,
         updated_at = NOW()
       WHERE id = $2 AND organization_id = $3
         AND ($4::uuid IS NULL OR branch_id = $4)
       RETURNING *`,
      [status, id, organization_id, req.user.branch_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Policy not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Policy status updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const delete_policy = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE policies SET deleted_at = NOW()
       WHERE deleted_at IS NULL AND id = $1 AND organization_id = $2
       AND ($3::uuid IS NULL OR branch_id = $3)
       RETURNING *`,
      [id, req.user.organization_id, req.user.branch_id],
    );
    if (!result.rowCount) {
      return res.status(404).json({ success: false, message: "Policy not found." });
    }
    return res.status(200).json({ success: true, message: "Policy deleted successfully." });
  } catch (error) {
    if (error.code === "22P02") return res.status(400).json({ success: false, message: "Invalid policy ID." });
    if (error.code === "23503") return res.status(409).json({ success: false, message: "This policy is still in use." });
    return res.status(500).json({ success: false, message: "Could not delete this policy." });
  }
};
