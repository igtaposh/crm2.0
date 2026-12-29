import pool from "../../config/db.js";
import { generateUniqueSlug } from "../../utils/generate_unique_slug.js";

export const create_hotel_vendor = async (req, res) => {
  const { name, email, phone, address, notes } = req.body;

  const { organization_id, branch_id = null } = req.user;

  let db;
  try {
    const uuid_regex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (typeof name !== "string" || !name.trim() || name.trim().length > 150) {
      return res.status(400).json({
        success: false,
        message: "Please enter valid vendor name.",
      });
    }

    if (branch_id && !uuid_regex.test(branch_id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid branch ID.",
      });
    }

    if (
      email != null &&
      (typeof email !== "string" ||
        email.length > 255 ||
        !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email))
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter valid email.",
      });
    }

    if (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({
        success: false,
        message: "Please enter valid phone.",
      });
    }

    if (address != null && typeof address !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid address.",
      });
    }

    if (notes != null && typeof notes !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid notes.",
      });
    }

    const slug = await generateUniqueSlug({
      name,
      table: "hotel_vendors",
      organization_id,
      branch_id,
    });

    // Check branch
    if (branch_id) {
      const branch = await pool.query(
        `SELECT id FROM branches
         WHERE id = $1 AND organization_id = $2
         FOR SHARE`,
        [branch_id, organization_id],
      );

      if (!branch.rowCount) {
        return res.status(400).json({
          success: false,
          message: "Invalid branch.",
        });
      }
    }

    db = await pool.connect();
    await db.query("BEGIN");
    // Create vendor
    const result = await db.query(
      `INSERT INTO hotel_vendors
       (
         organization_id,
         branch_id,
         name,
         slug,
         email,
         phone,
         address,
         notes, creator_id, creator_name
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, (SELECT name FROM users WHERE id = $9 AND organization_id = $1))
       RETURNING *`,
      [
        organization_id,
        branch_id || null,
        name.trim(),
        slug,
        email?.toLowerCase() || null,
        phone,
        address || null,
        notes || null,
        req.user.id,
      ],
    );

    const vendor = result.rows[0];

    await db.query("COMMIT");
    return res.status(201).json({
      success: true,
      message: "Hotel vendor created successfully.",
      data: vendor,
    });
  } catch (error) {
    if (db) await db.query("ROLLBACK");
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  } finally {
    if (db) db.release();
  }
};

export const list_hotel_vendors = async (req, res) => {
  const organization_id = req.user.organization_id;
  const { branch_id, status } = req.query;

  try {
    const uuid_regex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (branch_id && !uuid_regex.test(branch_id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid branch ID.",
      });
    }

    if (status && !["active", "inactive"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status.",
      });
    }

    const result = await pool.query(
      `SELECT v.*
       FROM active_hotel_vendors v
       WHERE v.organization_id = $1
       AND ($2::uuid IS NULL OR v.branch_id = $2)
       AND ($3::varchar IS NULL OR v.status = $3)
       ORDER BY v.created_at DESC`,
      [organization_id, branch_id || null, status || null],
    );

    return res.status(200).json({
      success: true,
      message: "Hotel vendors fetched successfully.",
      total: result.rowCount,
      data: result.rows,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const get_hotel_vendor = async (req, res) => {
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
        message: "Invalid hotel vendor ID.",
      });
    }

    const result = await pool.query(
      `SELECT * FROM active_hotel_vendors
       WHERE id = $1 AND organization_id = $2
         AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id=$3)`,
      [id, organization_id, req.user.branch_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Hotel vendor not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Hotel vendor fetched successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const update_hotel_vendor = async (req, res) => {
  const { id } = req.params;
  const organization_id = req.user.organization_id;

  let { branch_id } = req.body;
  const { name, email, phone, address, notes } = req.body;

  if (req.user.branch_id) {
    if (branch_id && branch_id !== req.user.branch_id)
      return res.status(403).json({ success: false, message: "Branch access denied." });
    branch_id = req.user.branch_id;
  }

  let client;

  try {
    const uuid_regex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (!uuid_regex.test(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid hotel vendor ID.",
      });
    }

    const fields = [];
    const values = [];

    if (branch_id !== undefined) {
      if (
        branch_id !== null &&
        (typeof branch_id !== "string" || !uuid_regex.test(branch_id))
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid branch ID.",
        });
      }

      values.push(branch_id);
      fields.push(`branch_id = $${values.length}`);
    }

    if (name !== undefined) {
      if (
        typeof name !== "string" ||
        !name.trim() ||
        name.trim().length > 150
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid vendor name.",
        });
      }

      values.push(name.trim());
      fields.push(`name = $${values.length}`);
    }

    if (email !== undefined) {
      if (
        email !== null &&
        (typeof email !== "string" ||
          email.length > 255 ||
          !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email))
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid email.",
        });
      }

      values.push(email?.toLowerCase() || null);
      fields.push(`email = $${values.length}`);
    }

    if (phone !== undefined) {
      if (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone)) {
        return res.status(400).json({
          success: false,
          message: "Invalid phone.",
        });
      }

      values.push(phone);
      fields.push(`phone = $${values.length}`);
    }

    if (address !== undefined) {
      if (address !== null && typeof address !== "string") {
        return res.status(400).json({
          success: false,
          message: "Invalid address.",
        });
      }

      values.push(address);
      fields.push(`address = $${values.length}`);
    }

    if (notes !== undefined) {
      if (notes !== null && typeof notes !== "string") {
        return res.status(400).json({
          success: false,
          message: "Invalid notes.",
        });
      }

      values.push(notes);
      fields.push(`notes = $${values.length}`);
    }

    if (!fields.length) {
      return res.status(400).json({
        success: false,
        message: "Please provide fields to update.",
      });
    }

    client = await pool.connect();

    await client.query("BEGIN");

    // Check existing vendor
    const existing = await client.query(
      `SELECT * FROM active_hotel_vendors
       WHERE id = $1 AND organization_id = $2
         AND ($3::uuid IS NULL OR branch_id=$3)
       FOR UPDATE`,
      [id, organization_id, req.user.branch_id],
    );

    if (!existing.rowCount) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        success: false,
        message: "Hotel vendor not found.",
      });
    }

    // Check branch
    if (branch_id) {
      const branch = await client.query(
        `SELECT id FROM branches
         WHERE id = $1 AND organization_id = $2
         FOR SHARE`,
        [branch_id, organization_id],
      );

      if (!branch.rowCount) {
        await client.query("ROLLBACK");

        return res.status(400).json({
          success: false,
          message: "Invalid branch.",
        });
      }
    }

    const vendor = existing.rows[0];
    const nextBranch = branch_id === undefined ? vendor.branch_id : branch_id;
    const nextName = name?.trim() ?? vendor.name;
    if (nextName !== vendor.name || nextBranch !== vendor.branch_id) {
      const slug = nextName.toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, "-")
        .replace(/^-+|-+$/g, "");
      if (!slug) {
        await client.query("ROLLBACK");
        return res.status(400).json({ success: false, message: "Invalid vendor name." });
      }
      const duplicate = await client.query(
        `SELECT id FROM active_hotel_vendors
         WHERE organization_id=$1 AND slug=$2 AND id != $3
           AND branch_id IS NOT DISTINCT FROM $4::uuid`,
        [organization_id, slug, id, nextBranch],
      );
      if (duplicate.rowCount) {
        await client.query("ROLLBACK");
        return res.status(409).json({ success: false, message: "Hotel vendor already exists." });
      }
      values.push(slug);
      fields.push(`slug = $${values.length}`);
    }

    // Update vendor details
    fields.push("updated_at = NOW()");

    values.push(id, organization_id, req.user.branch_id);

    const result = await client.query(
      `UPDATE active_hotel_vendors
       SET ${fields.join(", ")}
       WHERE id = $${values.length - 2}
       AND organization_id = $${values.length - 1}
       AND ($${values.length}::uuid IS NULL OR branch_id=$${values.length})
       RETURNING *`,
      values,
    );

    await client.query("COMMIT");

    return res.status(200).json({
      success: true,
      message: "Hotel vendor updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK");
    }

    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  } finally {
    if (client) {
      client.release();
    }
  }
};

export const update_hotel_vendor_status = async (req, res) => {
  const { id } = req.params;
  const { status, notes } = req.body;

  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid hotel vendor ID.",
      });
    }

    if (notes != null && typeof notes !== "string") {
      return res.status(400).json({ success: false, message: "Invalid notes." });
    }
    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be active or inactive.",
      });
    }

    const result = await pool.query(
      `UPDATE active_hotel_vendors
       SET status = $1, notes = COALESCE($2, notes), updated_at = NOW()
       WHERE id = $3 AND organization_id = $4
         AND ($5::uuid IS NULL OR branch_id=$5)
       RETURNING id, name, status, notes`,
      [status, notes, id, organization_id, req.user.branch_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Hotel vendor not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Hotel vendor status updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const delete_hotel_vendor = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE hotel_vendors SET deleted_at = NOW()
       WHERE deleted_at IS NULL AND id = $1 AND organization_id = $2
       AND ($3::uuid IS NULL OR branch_id = $3)
       RETURNING *`,
      [id, req.user.organization_id, req.user.branch_id],
    );
    if (!result.rowCount) {
      return res.status(404).json({ success: false, message: "Hotel vendor not found." });
    }
    return res.status(200).json({ success: true, message: "Hotel vendor deleted successfully." });
  } catch (error) {
    if (error.code === "22P02") return res.status(400).json({ success: false, message: "Invalid hotel vendor ID." });
    if (error.code === "23503") return res.status(409).json({ success: false, message: "This hotel vendor is still in use." });
    return res.status(500).json({ success: false, message: "Could not delete this hotel vendor." });
  }
};
