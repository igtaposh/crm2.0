import { ImageError, save_with_images } from "../../utils/image_upload.js";
import pool from "../../config/db.js";
import { generateUniqueSlug } from "../../utils/generate_unique_slug.js";

export const create_transport = async (req, res) => {
  const {
    branch_id,
    operator,
    vehicle_type,
    vehicle_name,
    vehicle_number,
    location,
    destination_from,
    destination_to,
    phone,
    stars,
    cover_image_link,
    images_link,
    price_valid_from,
    price_valid_to,
    base_price,
    currency,
    description,
  } = req.body;

  const organization_id = req.user.organization_id;

  try {
    if (
      !operator ||
      !vehicle_type ||
      !vehicle_name ||
      !vehicle_number ||
      !cover_image_link ||
      !price_valid_from ||
      !price_valid_to
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields.",
      });
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        operator,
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

    if (
      typeof vehicle_type !== "string" ||
      !vehicle_type.trim() ||
      vehicle_type.trim().length > 150
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid vehicle type.",
      });
    }

    if (
      typeof vehicle_name !== "string" ||
      !vehicle_name.trim() ||
      vehicle_name.trim().length > 150
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid vehicle name.",
      });
    }

    if (
      typeof vehicle_number !== "string" ||
      !/^[a-zA-Z0-9 -]{4,15}$/.test(vehicle_number.trim()) ||
      !/[a-zA-Z0-9]/.test(vehicle_number)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid vehicle number.",
      });
    }

    if (
      location != null &&
      (typeof location !== "string" || location.length > 100)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid location.",
      });
    }

    if (
      destination_from != null &&
      (typeof destination_from !== "string" || destination_from.length > 150)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid starting destination.",
      });
    }

    if (
      destination_to != null &&
      (typeof destination_to !== "string" || destination_to.length > 150)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid ending destination.",
      });
    }

    if (
      phone != null &&
      (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid phone number.",
      });
    }

    if (
      stars !== undefined &&
      (!Number.isInteger(stars) || stars < 0 || stars > 5)
    ) {
      return res.status(400).json({
        success: false,
        message: "Stars must be between 0 and 5.",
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

    if (
      typeof price_valid_from !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(price_valid_from) ||
      typeof price_valid_to !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(price_valid_to) ||
      price_valid_to < price_valid_from
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid price validity dates.",
      });
    }

    if (
      Number.isNaN(Date.parse(price_valid_from)) ||
      Number.isNaN(Date.parse(price_valid_to)) ||
      new Date(price_valid_from).toISOString().slice(0, 10) !==
        price_valid_from ||
      new Date(price_valid_to).toISOString().slice(0, 10) !== price_valid_to ||
      price_valid_from.startsWith("0000") ||
      price_valid_to.startsWith("0000")
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid calendar dates.",
      });
    }

    if (
      base_price !== undefined &&
      (!Number.isInteger(base_price) ||
        base_price < 0 ||
        base_price > 2147483647)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid base price.",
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

    // Check operator
    const transport_operator = await pool.query(
      `SELECT id FROM active_transport_operators
       WHERE id = $1
       AND organization_id = $2
       AND status = 'active'`,
      [operator, organization_id],
    );

    if (!transport_operator.rowCount) {
      return res.status(400).json({
        success: false,
        message: "Invalid or inactive transport operator.",
      });
    }

    const slug = await generateUniqueSlug({
      name: vehicle_name,
      table: "transports",
      organization_id,
      branch_id,
    });

    const result = await save_with_images(
      req,
      "transports",
      (db, cover, gallery) =>
        db.query(
          `INSERT INTO transports
           (
             organization_id,
             branch_id,
             operator,
             vehicle_type,
             vehicle_name,
             slug,
             vehicle_number,
             location,
             destination_from,
             destination_to,
             phone,
             stars,
             cover_image_link,
             images_link,
             price_valid_from,
             price_valid_to,
             base_price,
             currency,
             description, creator_id, creator_name
           )
           VALUES (
             $1, $2, $3, $4, $5,
             $6, $7, $8, $9, $10,
             $11, $12, $13, $14::jsonb, $15,
             $16, $17, $18, $19, $20, (SELECT name FROM users WHERE id = $20 AND organization_id = $1))
           RETURNING *`,
          [
            organization_id,
            branch_id || null,
            operator,
            vehicle_type.trim(),
            vehicle_name.trim(),
            slug,
            vehicle_number.trim().toUpperCase(),
            location || null,
            destination_from || null,
            destination_to || null,
            phone || null,
            stars ?? 0,
            cover,
            JSON.stringify(gallery),
            price_valid_from,
            price_valid_to,
            base_price ?? 0,
            currency?.toLowerCase() || "inr",
            description || null,
            req.user.id,
          ],
        ),
    );

    return res.status(201).json({
      success: true,
      message: "Transport created successfully.",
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

export const list_transports = async (req, res) => {
  const organization_id = req.user.organization_id;

  try {
    const result = await pool.query(
      `SELECT
         t.*,
         o.name AS operator_name, o.deleted_at AS operator_name_deleted_at,
         o.phone AS operator_phone,
         o.status AS operator_status,
         b.branch_name
       FROM active_transports t
       JOIN transport_operators o ON o.id = t.operator
         AND o.organization_id = t.organization_id
       LEFT JOIN branches b ON b.id = t.branch_id
         AND b.organization_id = t.organization_id
       WHERE t.organization_id = $1
       ORDER BY t.created_at DESC`,
      [organization_id],
    );

    return res.status(200).json({
      success: true,
      message: "Transports fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const get_transport = async (req, res) => {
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
        message: "Invalid transport ID.",
      });
    }

    const result = await pool.query(
      `SELECT
         t.*,
         o.name AS operator_name, o.deleted_at AS operator_name_deleted_at,
         o.phone AS operator_phone,
         o.address AS operator_address,
         o.status AS operator_status,
         b.branch_name
       FROM active_transports t
       JOIN transport_operators o ON o.id = t.operator
         AND o.organization_id = t.organization_id
       LEFT JOIN branches b ON b.id = t.branch_id
         AND b.organization_id = t.organization_id
       WHERE t.id = $1 AND t.organization_id = $2`,
      [id, organization_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Transport not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Transport fetched successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_transports_by_operator = async (req, res) => {
  const  operator_id  = req.params.id;
  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        operator_id,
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
         o.name AS operator_name, o.deleted_at AS operator_name_deleted_at,
         o.status AS operator_status
       FROM active_transports t
       JOIN transport_operators o ON o.id = t.operator
         AND o.organization_id = t.organization_id
       WHERE t.operator = $1
       AND t.organization_id = $2
       ORDER BY t.created_at DESC`,
      [operator_id, organization_id],
    );

    return res.status(200).json({
      success: true,
      message: "Transports fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_transport = async (req, res) => {
  const { id } = req.params;

  const {
    branch_id,
    operator,
    vehicle_type,
    vehicle_name,
    vehicle_number,
    location,
    destination_from,
    destination_to,
    phone,
    stars,
    cover_image_link,
    images_link,
    description,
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
        message: "Invalid transport ID.",
      });
    }

    if (
      !operator ||
      !vehicle_type ||
      !vehicle_name ||
      !vehicle_number
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields.",
      });
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        operator,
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

    if (
      typeof vehicle_type !== "string" ||
      !vehicle_type.trim() ||
      vehicle_type.trim().length > 150
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid vehicle type.",
      });
    }

    if (
      typeof vehicle_name !== "string" ||
      !vehicle_name.trim() ||
      vehicle_name.trim().length > 150
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid vehicle name.",
      });
    }

    if (
      typeof vehicle_number !== "string" ||
      !/^[a-zA-Z0-9 -]{4,15}$/.test(vehicle_number.trim()) ||
      !/[a-zA-Z0-9]/.test(vehicle_number)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid vehicle number.",
      });
    }

    if (
      location != null &&
      (typeof location !== "string" || location.length > 100)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid location.",
      });
    }

    if (
      destination_from != null &&
      (typeof destination_from !== "string" || destination_from.length > 150)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid starting destination.",
      });
    }

    if (
      destination_to != null &&
      (typeof destination_to !== "string" || destination_to.length > 150)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid ending destination.",
      });
    }

    if (
      phone != null &&
      (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid phone number.",
      });
    }

    if (!Number.isInteger(stars) || stars < 0 || stars > 5) {
      return res.status(400).json({
        success: false,
        message: "Stars must be between 0 and 5.",
      });
    }

    if (
      cover_image_link !== undefined &&
      (typeof cover_image_link !== "string" ||
        !/^https?:\/\/[^\s]+$/i.test(cover_image_link))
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

    if (description != null && typeof description !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid description.",
      });
    }

    // Check existing transport
    const transport = await pool.query(
      `SELECT id, vehicle_name, slug, branch_id
       FROM active_transports
       WHERE id = $1 AND organization_id = $2`,
      [id, organization_id],
    );

    if (!transport.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Transport not found.",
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

    // Check operator
    const transport_operator = await pool.query(
      `SELECT id FROM active_transport_operators
       WHERE id = $1
       AND organization_id = $2
       AND status = 'active'`,
      [operator, organization_id],
    );

    if (!transport_operator.rowCount) {
      return res.status(400).json({
        success: false,
        message: "Invalid or inactive transport operator.",
      });
    }

    let slug = transport.rows[0].slug;

    if (
      transport.rows[0].vehicle_name !== vehicle_name.trim() ||
      transport.rows[0].branch_id !== (branch_id || null)
    ) {
      slug = await generateUniqueSlug({
        name: vehicle_name.trim(),
        table: "transports",
        organization_id,
        branch_id: branch_id || null,
      });
    }

    const result = await save_with_images(
      req,
      "transports",
      (db, cover, gallery) =>
        db.query(
          `UPDATE active_transports SET
             branch_id = $1,
             operator = $2,
             vehicle_type = $3,
             vehicle_name = $4,
             slug = $5,
             vehicle_number = $6,
             location = $7,
             destination_from = $8,
             destination_to = $9,
             phone = $10,
             stars = $11,
             cover_image_link = $12,
             images_link = $13::jsonb,
             description = $14,
             updated_at = NOW()
           WHERE id = $15 AND organization_id = $16
           RETURNING *`,
          [
            branch_id || null,
            operator,
            vehicle_type.trim(),
            vehicle_name.trim(),
            slug,
            vehicle_number.trim().toUpperCase(),
            location || null,
            destination_from || null,
            destination_to || null,
            phone || null,
            stars,
            cover,
            JSON.stringify(gallery),
            description || null,
            id,
            organization_id,
          ],
        ),
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Transport not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Transport updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    if (error instanceof ImageError)
      return res.status(error.status).json({ success: false, message: error.message });

    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  }
};

export const update_transport_status = async (req, res) => {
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
        message: "Invalid transport ID.",
      });
    }

    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status.",
      });
    }

    const result = await pool.query(
      `UPDATE active_transports SET
         status = $1,
         updated_at = NOW()
       WHERE id = $2 AND organization_id = $3
       RETURNING *`,
      [status, id, organization_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Transport not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Transport status updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_transport_price = async (req, res) => {
  const { id } = req.params;

  const { base_price, currency, price_valid_from, price_valid_to } = req.body;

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
        message: "Invalid transport ID.",
      });
    }

    if (
      !Number.isInteger(base_price) ||
      base_price < 0 ||
      base_price > 2147483647
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid base price.",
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

    if (
      typeof price_valid_from !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(price_valid_from) ||
      typeof price_valid_to !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(price_valid_to) ||
      price_valid_to < price_valid_from
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid price validity dates.",
      });
    }

    if (
      Number.isNaN(Date.parse(price_valid_from)) ||
      Number.isNaN(Date.parse(price_valid_to)) ||
      new Date(price_valid_from).toISOString().slice(0, 10) !==
        price_valid_from ||
      new Date(price_valid_to).toISOString().slice(0, 10) !== price_valid_to ||
      price_valid_from.startsWith("0000") ||
      price_valid_to.startsWith("0000")
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid calendar dates.",
      });
    }

    db = await pool.connect();

    await db.query("BEGIN");

    // Get existing transport price
    const transport = await db.query(
      `SELECT id, base_price, currency
       FROM active_transports
       WHERE id = $1 AND organization_id = $2
       FOR UPDATE`,
      [id, organization_id],
    );

    if (!transport.rowCount) {
      await db.query("ROLLBACK");

      return res.status(404).json({
        success: false,
        message: "Transport not found.",
      });
    }

    const old_base_price = transport.rows[0].base_price;

    const price_difference = base_price - old_base_price;

    const new_currency =
      currency?.toLowerCase() ||
      transport.rows[0].currency?.toLowerCase() ||
      "inr";

    // Get associated itineraries
    const itineraries = await db.query(
      `SELECT id, base_price, currency
       FROM active_itineraries
       WHERE transport = $1
       AND organization_id = $2
       ORDER BY id
       FOR UPDATE`,
      [id, organization_id],
    );

    // Validate associated itinerary prices
    for (const itinerary of itineraries.rows) {
      if (
        itinerary.currency?.toLowerCase() !== new_currency ||
        transport.rows[0].currency?.toLowerCase() !== new_currency
      ) {
        await db.query("ROLLBACK");

        return res.status(400).json({
          success: false,
          message: "Transport and itinerary currencies must be the same.",
        });
      }

      const new_itinerary_price = itinerary.base_price + price_difference;

      if (
        itinerary.base_price == null ||
        new_itinerary_price < 0 ||
        new_itinerary_price > 2147483647
      ) {
        await db.query("ROLLBACK");

        return res.status(400).json({
          success: false,
          message: "Invalid resulting itinerary price.",
        });
      }
    }

    // Update transport price
    const result = await db.query(
      `UPDATE active_transports SET
         base_price = $1,
         currency = $2,
         price_valid_from = $3,
         price_valid_to = $4,
         updated_at = NOW()
       WHERE id = $5 AND organization_id = $6
       RETURNING *`,
      [
        base_price,
        new_currency,
        price_valid_from,
        price_valid_to,
        id,
        organization_id,
      ],
    );

    // Update associated itinerary prices
    const updated_itineraries = await db.query(
      `UPDATE active_itineraries SET
         base_price = base_price + $1,
         updated_at = NOW()
       WHERE transport = $2
       AND organization_id = $3
       AND $1 <> 0
       RETURNING id, name, base_price, currency`,
      [price_difference, id, organization_id],
    );

    await db.query("COMMIT");

    return res.status(200).json({
      success: true,
      message: "Transport price updated successfully.",
      data: {
        transport: result.rows[0],
        old_base_price,
        new_base_price: base_price,
        price_difference,
        updated_itineraries: updated_itineraries.rows,
        total_updated_itineraries: updated_itineraries.rowCount,
      },
    });
  } catch (error) {
    if (db) {
      try {
        await db.query("ROLLBACK");
      } catch (rollback_error) {
        console.error(rollback_error);
      }
    }

    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  } finally {
    if (db) {
      db.release();
    }
  }
};

export const delete_transport = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE transports SET deleted_at = NOW()
       WHERE deleted_at IS NULL AND id = $1 AND organization_id = $2
       AND ($3::uuid IS NULL OR branch_id = $3)
       RETURNING *`,
      [id, req.user.organization_id, req.user.branch_id],
    );
    if (!result.rowCount) {
      return res.status(404).json({ success: false, message: "Vehicle not found." });
    }
    return res.status(200).json({ success: true, message: "Vehicle deleted successfully." });
  } catch (error) {
    if (error.code === "22P02") return res.status(400).json({ success: false, message: "Invalid vehicle ID." });
    if (error.code === "23503") return res.status(409).json({ success: false, message: "This vehicle is still in use." });
    return res.status(500).json({ success: false, message: "Could not delete this vehicle." });
  }
};
