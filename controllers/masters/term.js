import pool from "../../config/db.js";
import { generateUniqueSlug } from "../../utils/generate_unique_slug.js";

export const create_term = async (req, res) => {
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
        message: "Invalid term title.",
      });
    }

    if (typeof description !== "string" || !description.trim()) {
      return res.status(400).json({
        success: false,
        message: "Invalid term description.",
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
      table: "terms",
      organization_id,
      branch_id,
    });

    const result = await pool.query(
      `INSERT INTO terms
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
      message: "Term created successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_terms = async (req, res) => {
  const organization_id = req.user.organization_id;

  try {
    const result = await pool.query(
      `SELECT
         t.*,
         b.branch_name
       FROM active_terms t
       LEFT JOIN branches b ON b.id = t.branch_id
         AND b.organization_id = t.organization_id
       WHERE t.organization_id = $1
         AND ($2::uuid IS NULL OR t.branch_id IS NULL OR t.branch_id = $2)
       ORDER BY t.created_at DESC`,
      [organization_id, req.user.branch_id],
    );

    return res.status(200).json({
      success: true,
      message: "Terms fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const get_term = async (req, res) => {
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
        message: "Invalid term ID.",
      });
    }

    const result = await pool.query(
      `SELECT
         t.*,
         b.branch_name
       FROM active_terms t
       LEFT JOIN branches b ON b.id = t.branch_id
         AND b.organization_id = t.organization_id
       WHERE t.id = $1 AND t.organization_id = $2
         AND ($3::uuid IS NULL OR t.branch_id IS NULL OR t.branch_id=$3)`,
      [id, organization_id, req.user.branch_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Term not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Term fetched successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_active_terms = async (req, res) => {
  const organization_id = req.user.organization_id;

  try {
    const result = await pool.query(
      `SELECT id, branch_id, title, slug, description
       FROM active_terms
       WHERE organization_id = $1
         AND ($2::uuid IS NULL OR branch_id IS NULL OR branch_id = $2)
       AND status = 'active'
       ORDER BY title ASC`,
      [organization_id, req.user.branch_id],
    );

    return res.status(200).json({
      success: true,
      message: "Active terms fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_term = async (req, res) => {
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
        message: "Invalid term ID.",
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
        message: "Invalid term title.",
      });
    }

    if (typeof description !== "string" || !description.trim()) {
      return res.status(400).json({
        success: false,
        message: "Invalid term description.",
      });
    }

    // Check existing term
    const term = await pool.query(
      `SELECT id, title, slug, branch_id
       FROM active_terms
       WHERE id = $1 AND organization_id = $2
         AND ($3::uuid IS NULL OR branch_id = $3)`,
      [id, organization_id, req.user.branch_id],
    );

    if (!term.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Term not found.",
      });
    }

    if (branch_id === undefined) branch_id = term.rows[0].branch_id;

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
    let slug = term.rows[0].slug;

    if (
      term.rows[0].title !== title.trim() ||
      term.rows[0].branch_id !== (branch_id || null)
    ) {
      slug = await generateUniqueSlug({
        name: title,
        table: "terms",
        organization_id,
        branch_id,
      });
    }

    const result = await pool.query(
      `UPDATE active_terms SET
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
        message: "Term not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Term updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_term_status = async (req, res) => {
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
        message: "Invalid term ID.",
      });
    }

    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid term status.",
      });
    }

    const result = await pool.query(
      `UPDATE active_terms SET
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
        message: "Term not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Term status updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const delete_term = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE terms SET deleted_at = NOW()
       WHERE deleted_at IS NULL AND id = $1 AND organization_id = $2
       AND ($3::uuid IS NULL OR branch_id = $3)
       RETURNING *`,
      [id, req.user.organization_id, req.user.branch_id],
    );
    if (!result.rowCount) {
      return res.status(404).json({ success: false, message: "Term not found." });
    }
    return res.status(200).json({ success: true, message: "Term deleted successfully." });
  } catch (error) {
    if (error.code === "22P02") return res.status(400).json({ success: false, message: "Invalid term ID." });
    if (error.code === "23503") return res.status(409).json({ success: false, message: "This term is still in use." });
    return res.status(500).json({ success: false, message: "Could not delete this term." });
  }
};
