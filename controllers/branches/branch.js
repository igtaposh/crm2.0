import pool from "../../config/db.js";
import { generateUniqueSlug } from "../../utils/generate_unique_slug.js";

export const create_branch = async (req, res) => {
  const {
    branch_name,
    email,
    phone,
    address,
    city,
    state,
    country,
    gstin,
    is_head_office,
  } = req.body;
  const { organization_id } = req.user;

  let db;
  try {
    if (
      typeof branch_name !== "string" ||
      !branch_name.trim() ||
      branch_name.length > 150 ||
      typeof city !== "string" ||
      !city.trim() ||
      city.length > 150 ||
      typeof state !== "string" ||
      !state.trim() ||
      state.length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields.",
      });
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        organization_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid organization ID.",
      });
    }

    if (typeof is_head_office !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "Choose if its head office or not..",
      });
    }
    if (email) {
      if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)) {
        return res.status(400).json({
          success: false,
          message: "Please enter valid email.",
        });
      }
    }
    if (phone) {
      if (!/^[6-9]\d{9}$/.test(phone)) {
        return res.status(400).json({
          success: false,
          message: "Please enter valid phone.",
        });
      }
    }

    if (gstin) {
      if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
        return res.status(400).json({
          success: false,
          message: "Please enter valid GST number.",
        });
      }
    }

    db = await pool.connect();
    await db.query("BEGIN");
    const existing_head_office = await db.query(
      `SELECT id FROM branches WHERE organization_id = $1 AND is_head_office = true`,
      [organization_id],
    );

    if (is_head_office && existing_head_office.rowCount != 0) {
      await db.query(
        `UPDATE branches SET is_head_office = false WHERE organization_id = $1 AND is_head_office = true`,
        [organization_id],
      );
    }
    const slug = await generateUniqueSlug({
      name: branch_name,
      table: "branches",
      organization_id,
      db,
    });
    const result = await db.query(
      `INSERT INTO branches
        (organization_id, branch_name, slug, email, phone, address, city, state, country, gstin, is_head_office)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING *`,
      [
        organization_id,
        branch_name,
        slug,
        email || null,
        phone || null,
        address || null,
        city,
        state,
        country,
        gstin || null,
        is_head_office || false,
      ],
    );

    await db.query("COMMIT");
    return res.status(201).json({
      success: true,
      message: "Branch created successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    if (db) await db.query("ROLLBACK");
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  } finally {
    if (db) db.release();
  }
};

export const list_branches = async (req, res) => {
  const { organization_id } = req.user;
  try {
    const result = await pool.query(
      `SELECT * FROM branches WHERE organization_id = $1`,
      [organization_id],
    );
    return res.status(200).json({
      success: true,
      message: "Branches fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const list_branch_profile = async (req, res) => {
  const branch_id = req.params.id;
  const { organization_id } = req.user;
  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        branch_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid branch ID.",
      });
    }
    const result = await pool.query(
      `SELECT * FROM branches WHERE id = $1 AND organization_id = $2`,
      [branch_id, organization_id],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "No branch found with this ID.",
      });
    }
    return res.status(200).json({
      success: true,
      message: "Branch data fetched successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const update_branch_data = async (req, res) => {
  const branch_id = req.params.id;
  const { organization_id } = req.user;
  const {
    branch_name,
    email,
    phone,
    address,
    city,
    state,
    country,
    gstin,
    is_head_office,
  } = req.body;

  let db;
  try {
    if (
      typeof branch_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        branch_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid branch ID.",
      });
    }

    if (
      !branch_name &&
      !email &&
      !phone &&
      !address &&
      !city &&
      !state &&
      !country &&
      !gstin &&
      is_head_office == null
    ) {
      return res.status(400).json({
        success: false,
        message: "Update fields cannot be empty.",
      });
    }

    if (is_head_office != null && typeof is_head_office !== "boolean") {
      return res
        .status(400)
        .json({ success: false, message: "Invalid head office flag." });
    }
    let slug;

    if (branch_name != null) {
      if (typeof branch_name !== "string" || !branch_name.trim()) {
        return res.status(400).json({
          success: false,
          message: "Invalid branch name.",
        });
      }
      slug = await generateUniqueSlug({
        name: branch_name,
        table: "branches",
        organization_id,
      });
    }

    if (
      gstin != null &&
      (typeof gstin !== "string" ||
        !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin))
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid GSTIN." });
    }
    if (email != null) {
      if (
        typeof email !== "string" ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid email address.",
        });
      }
    }

    if (phone != null) {
      if (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone)) {
        return res.status(400).json({
          success: false,
          message: "Invalid phone number.",
        });
      }
    }

    if (address != null) {
      if (typeof address !== "string") {
        return res.status(400).json({
          success: false,
          message: "Invalid address.",
        });
      }
    }

    if (city != null) {
      if (typeof city !== "string") {
        return res.status(400).json({
          success: false,
          message: "Invalid city.",
        });
      }
    }

    if (state != null) {
      if (typeof state !== "string") {
        return res.status(400).json({
          success: false,
          message: "Invalid state.",
        });
      }
    }

    if (country != null) {
      if (typeof country !== "string") {
        return res.status(400).json({
          success: false,
          message: "Invalid country.",
        });
      }
    }

    db = await pool.connect();
    await db.query("BEGIN");
    if (is_head_office) {
      await db.query(
        `UPDATE branches SET is_head_office = false WHERE organization_id = $1 AND is_head_office = true`,
        [organization_id],
      );
    }

    const { rows } = await db.query(
      `UPDATE branches SET
          branch_name = COALESCE($1, branch_name),
          slug = COALESCE($2, slug),
          email = COALESCE($3, email),
          phone = COALESCE($4, phone),
          address = COALESCE($5, address),
          city = COALESCE($6, city),
          state = COALESCE($7, state),
          country = COALESCE($8, country),
          gstin = COALESCE($9, gstin),
          is_head_office = COALESCE($10, is_head_office)
         WHERE id = $11 AND organization_id = $12 RETURNING *`,
      [
        branch_name,
        slug,
        email,
        phone,
        address,
        city,
        state,
        country,
        gstin,
        is_head_office,
        branch_id,
        organization_id,
      ],
    );

    if (rows.length === 0) {
      await db.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "No branch found with this ID.",
      });
    }

    await db.query("COMMIT");
    return res.status(200).json({
      success: true,
      message: "Branch updated successfully.",
      data: rows[0],
    });
  } catch (error) {
    if (db) await db.query("ROLLBACK");
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  } finally {
    if (db) db.release();
  }
};

export const update_branch_status = async (req, res) => {
  const branch_id = req.params.id;
  const { status } = req.body || {};
  const { organization_id } = req.user;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        branch_id,
      )
    ) {
      return res.status(400).json({ success: false, message: "Invalid ID." });
    }
    if (status !== "active" && status !== "inactive") {
      return res.status(400).json({
        success: false,
        message: "Branch status must be active or inactive.",
      });
    }

    const result = await pool.query(
      `UPDATE branches SET status = $1
       WHERE id = $2 AND organization_id = $3 AND status != $4 RETURNING id, organization_id, status`,
      [status, branch_id, organization_id, status],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "No branch found with this ID.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Branch status updated successfully.",
      data: result.rows[0],
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};
