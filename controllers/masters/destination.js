import { ImageError, save_with_images } from "../../utils/image_upload.js";
import pool from "../../config/db.js";
import { generateUniqueSlug } from "../../utils/generate_unique_slug.js";

export const create_destination = async (req, res) => {
  const {
    branch_id,
    title,
    state,
    country,
    latitude,
    longitude,
    description,
    cover_image_link,
    images_link,
    notes,
  } = req.body;

  const organization_id = req.user.organization_id;

  try {
    if (
      !title ||
      !state ||
      latitude == null ||
      longitude == null ||
      !description ||
      !cover_image_link
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields.",
      });
    }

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

    if (
      typeof title !== "string" ||
      !title.trim() ||
      title.trim().length > 150
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid destination title.",
      });
    }

    if (
      typeof state !== "string" ||
      !state.trim() ||
      state.trim().length > 150
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid state.",
      });
    }

    if (
      country != null &&
      (typeof country !== "string" ||
        !country.trim() ||
        country.trim().length > 100)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid country.",
      });
    }

    if (
      !["string", "number"].includes(typeof latitude) ||
      String(latitude).trim() === "" ||
      !Number.isFinite(Number(latitude)) ||
      Number(latitude) < -90 ||
      Number(latitude) > 90
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid latitude.",
      });
    }

    if (
      !["string", "number"].includes(typeof longitude) ||
      String(longitude).trim() === "" ||
      !Number.isFinite(Number(longitude)) ||
      Number(longitude) < -180 ||
      Number(longitude) > 180
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid longitude.",
      });
    }

    if (typeof description !== "string" || !description.trim()) {
      return res.status(400).json({
        success: false,
        message: "Invalid description.",
      });
    }

    if (
      typeof cover_image_link !== "string" ||
      !/^https?:\/\/[^\s]+$/i.test(cover_image_link)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid cover image link.",
      });
    }

    if (
      images_link !== undefined &&
      (!Array.isArray(images_link) ||
        !images_link.every(
          (link) =>
            typeof link === "string" && /^https?:\/\/[^\s]+$/i.test(link),
        ))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid image links.",
      });
    }

    if (notes != null && typeof notes !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid notes.",
      });
    }
    if (branch_id) {
      const branch = await pool.query(
        `SELECT id FROM branches
       WHERE id = $1 AND organization_id = $2 AND status = 'active'`,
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
      table: "destinations",
      organization_id,
      branch_id,
    });

    const result = await save_with_images(
      req,
      "destinations",
      (db, cover, gallery) =>
        db.query(
          `INSERT INTO destinations
           (
             organization_id,
             branch_id,
             title,
             slug,
             state,
             country,
             latitude,
             longitude,
             description,
             cover_image_link,
             images_link,
             notes, creator_id, creator_name
           )
           VALUES ($1, $2, $3, $4, $5, $6,
                   $7, $8, $9, $10, $11::jsonb, $12, $13, (SELECT name FROM users WHERE id = $13 AND organization_id = $1))
           RETURNING *`,
          [
            organization_id,
            branch_id || null,
            title.trim(),
            slug,
            state.trim(),
            country?.trim() || "india",
            String(latitude).trim(),
            String(longitude).trim(),
            description.trim(),
            cover,
            JSON.stringify(gallery),
            notes || null,
            req.user.id,
          ],
        ),
    );

    return res.status(201).json({
      success: true,
      message: "Destination created successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    if (error instanceof ImageError)
      return res.status(error.status).json({ success: false, message: error.message });

    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_destinations = async (req, res) => {
  const organization_id = req.user.organization_id;
  const { branch_id, status, search } = req.query;

  try {
    let query = `
      SELECT * FROM active_destinations
      WHERE organization_id = $1
    `;

    const values = [organization_id];

    if (branch_id) {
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

      values.push(branch_id);
      query += ` AND branch_id = $${values.length}`;
    }

    if (status) {
      if (!["active", "inactive"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid status.",
        });
      }

      values.push(status);
      query += ` AND status = $${values.length}`;
    }

    if (search) {
      if (typeof search !== "string") {
        return res.status(400).json({
          success: false,
          message: "Invalid search value.",
        });
      }

      values.push(`%${search.trim()}%`);

      query += `
        AND (
          title ILIKE $${values.length}
          OR state ILIKE $${values.length}
          OR country ILIKE $${values.length}
        )
      `;
    }

    query += ` ORDER BY created_at DESC`;

    const result = await pool.query(query, values);

    return res.status(200).json({
      success: true,
      message: "Destinations fetched successfully.",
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

export const get_destination = async (req, res) => {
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
        message: "Invalid destination ID.",
      });
    }

    const result = await pool.query(
      `SELECT * FROM active_destinations
       WHERE id = $1 AND organization_id = $2`,
      [id, organization_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Destination not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Destination fetched successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const update_destination = async (req, res) => {
  const { id } = req.params;
  const organization_id = req.user.organization_id;

  const {
    branch_id,
    title,
    state,
    country,
    latitude,
    longitude,
    description,
    cover_image_link,
    images_link,
    notes,
  } = req.body;

  try {
    const uuid_regex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (!uuid_regex.test(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid destination ID.",
      });
    }

    const fields = [];
    const values = [];

    if (branch_id !== undefined) {
      if (typeof branch_id !== "string" || !uuid_regex.test(branch_id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid branch ID.",
        });
      }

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

      values.push(branch_id);
      fields.push(`branch_id = $${values.length}`);
    }

    if (title !== undefined) {
      if (
        typeof title !== "string" ||
        !title.trim() ||
        title.trim().length > 150
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid destination title.",
        });
      }

      const slug = await generateUniqueSlug({
        name: title,
        table: "destinations",
        organization_id,
        branch_id,
      });

      values.push(title.trim());
      fields.push(`title = $${values.length}`);

      values.push(slug);
      fields.push(`slug = $${values.length}`);
    }

    if (state !== undefined) {
      if (
        typeof state !== "string" ||
        !state.trim() ||
        state.trim().length > 150
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid state.",
        });
      }

      values.push(state.trim());
      fields.push(`state = $${values.length}`);
    }

    if (country !== undefined) {
      if (
        typeof country !== "string" ||
        !country.trim() ||
        country.trim().length > 100
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid country.",
        });
      }

      values.push(country.trim());
      fields.push(`country = $${values.length}`);
    }

    if (latitude !== undefined) {
      if (
        !["string", "number"].includes(typeof latitude) ||
        String(latitude).trim() === "" ||
        !Number.isFinite(Number(latitude)) ||
        Number(latitude) < -90 ||
        Number(latitude) > 90
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid latitude.",
        });
      }

      values.push(String(latitude).trim());
      fields.push(`latitude = $${values.length}`);
    }

    if (longitude !== undefined) {
      if (
        !["string", "number"].includes(typeof longitude) ||
        String(longitude).trim() === "" ||
        !Number.isFinite(Number(longitude)) ||
        Number(longitude) < -180 ||
        Number(longitude) > 180
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid longitude.",
        });
      }

      values.push(String(longitude).trim());
      fields.push(`longitude = $${values.length}`);
    }

    if (description !== undefined) {
      if (typeof description !== "string" || !description.trim()) {
        return res.status(400).json({
          success: false,
          message: "Invalid description.",
        });
      }

      values.push(description.trim());
      fields.push(`description = $${values.length}`);
    }

    if (cover_image_link !== undefined) {
      if (
        typeof cover_image_link !== "string" ||
        !/^https?:\/\/[^\s]+$/i.test(cover_image_link)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid cover image link.",
        });
      }

      values.push(cover_image_link);
      fields.push(`cover_image_link = $${values.length}`);
    }

    if (images_link !== undefined) {
      if (
        !Array.isArray(images_link) ||
        !images_link.every(
          (link) =>
            typeof link === "string" && /^https?:\/\/[^\s]+$/i.test(link),
        )
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid image links.",
        });
      }

      values.push(JSON.stringify(images_link));
      fields.push(`images_link = $${values.length}::jsonb`);
    }

    if (notes !== undefined) {
      if (notes !== null && typeof notes !== "string") {
        return res.status(400).json({
          success: false,
          message: "Invalid notes.",
        });
      }

      values.push(notes || null);
      fields.push(`notes = $${values.length}`);
    }

    if (!fields.length) {
      return res.status(400).json({
        success: false,
        message: "Please provide fields to update.",
      });
    }

    fields.push("updated_at = NOW()");

    values.push(id, organization_id);

    const result = await save_with_images(
      req,
      "destinations",
      (db) =>
        db.query(
          `UPDATE active_destinations
           SET ${fields.join(", ")}
           WHERE id = $${values.length - 1}
           AND organization_id = $${values.length}
           RETURNING *`,
          values,
        ),
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Destination not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Destination updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    if (error instanceof ImageError)
      return res.status(error.status).json({ success: false, message: error.message });

    return res.status(error.code === "23505" ? 409 : 500).json({
      success: false,
      message:
        error.code === "23505"
          ? "Destination already exists."
          : "Internal server error.",
    });
  }
};

export const update_destination_status = async (req, res) => {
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
        message: "Invalid destination ID.",
      });
    }

    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be active or inactive.",
      });
    }

    const result = await pool.query(
      `UPDATE active_destinations
       SET status = $1, updated_at = NOW()
       WHERE id = $2 AND organization_id = $3
       RETURNING id, title, status, updated_at`,
      [status, id, organization_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Destination not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Destination status updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const delete_destination = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE destinations SET deleted_at = NOW()
       WHERE deleted_at IS NULL AND id = $1 AND organization_id = $2
       AND ($3::uuid IS NULL OR branch_id = $3)
       RETURNING *`,
      [id, req.user.organization_id, req.user.branch_id],
    );
    if (!result.rowCount) {
      return res.status(404).json({ success: false, message: "Destination not found." });
    }
    return res.status(200).json({ success: true, message: "Destination deleted successfully." });
  } catch (error) {
    if (error.code === "22P02") return res.status(400).json({ success: false, message: "Invalid destination ID." });
    if (error.code === "23503") return res.status(409).json({ success: false, message: "This destination is still in use." });
    return res.status(500).json({ success: false, message: "Could not delete this destination." });
  }
};
