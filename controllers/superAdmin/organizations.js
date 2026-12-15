import pool from "../../config/db.js";
import { generateUniqueSlug } from "../../utils/generate_unique_slug.js";

export const create_organization = async (req, res) => {
  const {
    name,
    legal_name,
    email,
    phone,
    website,
    gstin,
    pan,
    currency,
    timezone,
  } = req.body || {};

  const currencyValue = currency ?? "INR";
  const timezoneValue = timezone ?? "Asia/Kolkata";

  try {
    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: "Name is required to fill.",
      });
    }

    if (
      name.length > 200 ||
      (currency != null && !/^[A-Z]{3}$/.test(currency))
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid name or currency." });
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
    if (website) {
      if (
        !/^(https?:\/\/)?([\w-]+\.)+[a-zA-Z]{2,}(:\d+)?(\/[^\s]*)?$/.test(
          website,
        )
      ) {
        return res.status(400).json({
          success: false,
          message: "Please enter valid URL.",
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
    if (pan) {
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
        return res.status(400).json({
          success: false,
          message: "Please enter valid pan number.",
        });
      }
    }
    const { rows } = await pool.query(
      `SELECT name FROM organizations WHERE name = $1`,
      [name],
    );

    if (rows.length) {
      return res
        .status(409)
        .json({ success: false, message: "Organization already exists." });
    }
    const slug = await generateUniqueSlug({
      name,
      table: "organizations",
    });

    const result = await pool.query(
      `INSERT INTO organizations
        (name, legal_name, slug, email, phone, website, gstin, pan, currency, timezone)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING *`,
      [
        name,
        legal_name || null,
        slug,
        email || null,
        phone || null,
        website || null,
        gstin || null,
        pan || null,
        currencyValue,
        timezoneValue,
      ],
    );
    if (!result.rowCount) {
      return res.status(400).json({
        success: false,
        message: "Unable to create organization.",
      });
    }

    return res.status(201).json({
      success: true,
      message: "Organization created successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const get_all_organizations = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT * FROM organizations
      `);
    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "No organization found.",
      });
    }
    return res.status(200).json({
      success: true,
      message: "All organizations fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const accept_organization_update = async (req, res) => {
  const request_id = req.params.id;

  let db;
  try {
    if (
      !request_id ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        request_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid request ID.",
      });
    }

    db = await pool.connect();
    await db.query("BEGIN");
    const request_result = await db.query(
      `SELECT * FROM organization_update_requests WHERE id = $1 AND status = 'pending' FOR UPDATE`,
      [request_id],
    );

    if (request_result.rowCount === 0) {
      await db.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Pending update request not found.",
      });
    }

    const { organization_id, requested_data } = request_result.rows[0];

    const {
      legal_name,
      name,
      email,
      phone,
      website,
      gstin,
      pan,
      currency,
      timezone,
    } = requested_data;

    const slug = name
      ? await generateUniqueSlug({
          name,
          table: "organizations",
          db,
        })
      : null;

    const updateResult = await db.query(
      `UPDATE organizations SET
          legal_name = COALESCE($1, legal_name),
          name = COALESCE($2, name),
          slug = COALESCE($3, slug),
          email = COALESCE($4, email),
          phone = COALESCE($5, phone),
          website = COALESCE($6, website),
          gstin = COALESCE($7, gstin),
          pan = COALESCE($8, pan),
          currency = COALESCE($9, currency),
          timezone = COALESCE($10, timezone),
          updated_at = NOW()
         WHERE id = $11 RETURNING *`,
      [
        legal_name,
        name,
        slug,
        email,
        phone,
        website,
        gstin,
        pan,
        currency,
        timezone,
        organization_id,
      ],
    );

    await db.query(
      `UPDATE organization_update_requests
         SET status = 'accepted', updated_at = NOW() WHERE id = $1`,
      [request_id],
    );

    await db.query("COMMIT");
    return res.status(200).json({
      success: true,
      message: "Organization details updated successfully.",
      data: updateResult.rows[0],
    });
  } catch (error) {
    if (db) await db.query("ROLLBACK");
    return res
      .status(500)
      .json({ success: false, message: "Internal server error." });
  } finally {
    if (db) db.release();
  }
};

export const update_organization_status = async (req, res) => {
  const organization_id = req.params.id;
  const { status } = req.body;
  try {
    if (
      !organization_id ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        organization_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid organization ID.",
      });
    }
    if (!["active", "inactive", "suspended"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status value.",
      });
    }

    const result = await pool.query(
      `UPDATE organizations SET status = $1 WHERE id = $2 AND status != $3 RETURNING status, id`,
      [status, organization_id, status],
    );
    if (result.rowCount === 0) {
      return res.status(400).json({
        success: false,
        message: "Organization not found or status unchanged.",
      });
    }
    return res.status(200).json({
      success: true,
      message: "Organization status updated successfully.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const list_organization_update_requests = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM organization_update_requests`,
    );

    if (rows.length == 0) {
      return res.status(404).json({
        message: "No requests found.",
        success: false,
        data: rows,
      });
    }
    return res.status(200).json({
      message: "All requests fetched successfully.",
      success: true,
      data: rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};
