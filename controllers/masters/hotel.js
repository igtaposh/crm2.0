import { ImageError, save_with_images } from "../../utils/image_upload.js";
import pool from "../../config/db.js";
import { generateUniqueSlug } from "../../utils/generate_unique_slug.js";

export const create_hotel = async (req, res) => {
  const {
    branch_id,
    destinations,
    vendor,
    name,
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
      !destinations ||
      !vendor ||
      !name ||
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
        destinations,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid destination ID.",
      });
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        vendor,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid vendor ID.",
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
        message: "Invalid hotel name.",
      });
    }

    if (
      phone != null &&
      (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone))
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter valid phone.",
      });
    }

    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      return res.status(400).json({
        success: false,
        message: "Hotel stars must be between 1 and 5.",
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

    // Check destination
    const destination = await pool.query(
      `SELECT id FROM active_destinations
       WHERE id = $1
       AND organization_id = $2
       AND status = 'active'`,
      [destinations, organization_id],
    );

    if (!destination.rowCount) {
      return res.status(400).json({
        success: false,
        message: "Invalid or inactive destination.",
      });
    }

    // Check vendor
    const hotel_vendor = await pool.query(
      `SELECT id FROM active_hotel_vendors
       WHERE id = $1
       AND organization_id = $2
       AND status = 'active'`,
      [vendor, organization_id],
    );

    if (!hotel_vendor.rowCount) {
      return res.status(400).json({
        success: false,
        message: "Invalid or inactive hotel vendor.",
      });
    }

    // Check vendor destination assignment
    const vendor_destination = await pool.query(
      `SELECT vendor_id FROM hotel_vendor_destinations
       WHERE vendor_id = $1 AND destination_id = $2`,
      [vendor, destinations],
    );

    if (!vendor_destination.rowCount) {
      return res.status(400).json({
        success: false,
        message: "Vendor is not assigned to this destination.",
      });
    }

    const slug = await generateUniqueSlug({
      name,
      table: "hotels",
      organization_id,
      branch_id,
    });

    const result = await save_with_images(
      req,
      "hotels",
      (db, cover, gallery) =>
        db.query(
          `INSERT INTO hotels
           (
             organization_id,
             branch_id,
             destinations,
             vendor,
             name,
             slug,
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
             $6, $7, $8, $9, $10::jsonb,
             $11, $12, $13, $14, $15, $16, (SELECT name FROM users WHERE id = $16 AND organization_id = $1))
           RETURNING *`,
          [
            organization_id,
            branch_id || null,
            destinations,
            vendor,
            name.trim(),
            slug,
            phone || null,
            stars,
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
      message: "Hotel created successfully.",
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

export const list_hotels = async (req, res) => {
  const organization_id = req.user.organization_id;

  try {
    const result = await pool.query(
      `SELECT 
         h.*,
         d.title AS destination_name, d.deleted_at AS destination_name_deleted_at,
         v.name AS vendor_name, v.deleted_at AS vendor_name_deleted_at,
         b.branch_name
       FROM active_hotels h
       JOIN destinations d ON d.id = h.destinations
         AND d.organization_id = h.organization_id
       JOIN hotel_vendors v ON v.id = h.vendor
         AND v.organization_id = h.organization_id
       LEFT JOIN branches b ON b.id = h.branch_id
         AND b.organization_id = h.organization_id
       WHERE h.organization_id = $1
       ORDER BY h.created_at DESC`,
      [organization_id],
    );

    return res.status(200).json({
      success: true,
      message: "Hotels fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_hotels_by_destination = async (req, res) => {
  const destination_id = req.params.id;
  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        destination_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid destination ID.",
      });
    }

    const result = await pool.query(
      `SELECT 
         h.*,
         v.name AS vendor_name, v.deleted_at AS vendor_name_deleted_at,
         d.title AS destination_name, d.deleted_at AS destination_name_deleted_at
       FROM active_hotels h
       JOIN hotel_vendors v ON v.id = h.vendor
         AND v.organization_id = h.organization_id
       JOIN destinations d ON d.id = h.destinations
         AND d.organization_id = h.organization_id
       WHERE h.organization_id = $1
       AND h.destinations = $2
       AND h.status = 'active'
       AND v.status = 'active'
       AND d.status = 'active'
       ORDER BY h.name ASC`,
      [organization_id, destination_id],
    );

    return res.status(200).json({
      success: true,
      message: "Hotels fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_hotels_by_vendor = async (req, res) => {
  const vendor_id = req.params.id;
  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        vendor_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid vendor ID.",
      });
    }

    const result = await pool.query(
      `SELECT 
         h.*,
         d.title AS destination_name, d.deleted_at AS destination_name_deleted_at,
         v.name AS vendor_name, v.deleted_at AS vendor_name_deleted_at
       FROM active_hotels h
       JOIN destinations d ON d.id = h.destinations
         AND d.organization_id = h.organization_id
       JOIN hotel_vendors v ON v.id = h.vendor
         AND v.organization_id = h.organization_id
       WHERE h.organization_id = $1
       AND h.vendor = $2
       ORDER BY h.created_at DESC`,
      [organization_id, vendor_id],
    );

    return res.status(200).json({
      success: true,
      message: "Hotels fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_hotel = async (req, res) => {
  const { id } = req.params;

  const {
    branch_id,
    destinations,
    vendor,
    name,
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
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid hotel ID.",
      });
    }

    if (
      !destinations ||
      !vendor ||
      !name ||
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
        destinations,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid destination ID.",
      });
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        vendor,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid vendor ID.",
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
        message: "Invalid hotel name.",
      });
    }

    if (
      phone != null &&
      (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone))
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter valid phone.",
      });
    }

    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      return res.status(400).json({
        success: false,
        message: "Hotel stars must be between 1 and 5.",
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

    if (description != null && typeof description !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid description.",
      });
    }

    // Check existing hotel
    const hotel = await pool.query(
      `SELECT id, name, slug, branch_id, base_price, currency, destinations FROM active_hotels
       WHERE id = $1 AND organization_id = $2`,
      [id, organization_id],
    );

    if (!hotel.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Hotel not found.",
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

    // Check destination
    const destination = await pool.query(
      `SELECT id FROM active_destinations
       WHERE id = $1
       AND organization_id = $2
       AND status = 'active'`,
      [destinations, organization_id],
    );

    if (!destination.rowCount) {
      return res.status(400).json({
        success: false,
        message: "Invalid or inactive destination.",
      });
    }

    // Check vendor
    const hotel_vendor = await pool.query(
      `SELECT id FROM active_hotel_vendors
       WHERE id = $1
       AND organization_id = $2
       AND status = 'active'`,
      [vendor, organization_id],
    );

    if (!hotel_vendor.rowCount) {
      return res.status(400).json({
        success: false,
        message: "Invalid or inactive hotel vendor.",
      });
    }

    // Check vendor destination assignment
    const vendor_destination = await pool.query(
      `SELECT vendor_id FROM hotel_vendor_destinations
       WHERE vendor_id = $1 AND destination_id = $2`,
      [vendor, destinations],
    );

    if (!vendor_destination.rowCount) {
      return res.status(400).json({
        success: false,
        message: "Vendor is not assigned to this destination.",
      });
    }

    if (hotel.rows[0].base_price !== base_price ||
        (currency && (hotel.rows[0].currency || "inr").toLowerCase() !== currency.toLowerCase())) {
      return res.status(400).json({
        success: false,
        message: "Use the hotel price endpoint to change price or currency.",
      });
    }

    if (hotel.rows[0].destinations !== destinations.toLowerCase()) {
      const conflict = await pool.query(
        `SELECT 1 FROM itinerary_hotels h
         WHERE h.hotel_id = $1 AND NOT EXISTS (
           SELECT 1 FROM itinerary_destinations d
           WHERE d.itinerary_id = h.itinerary_id AND d.destination_id = $2
         ) LIMIT 1`,
        [id, destinations],
      );
      if (conflict.rowCount) {
        return res.status(409).json({
          success: false,
          message: "Destination is missing from a linked itinerary.",
        });
      }
    }

    // Generate slug only when name or branch changes
    let slug = hotel.rows[0].slug;

    if (
      hotel.rows[0].name !== name.trim() ||
      hotel.rows[0].branch_id !== (branch_id || null)
    ) {
      slug = await generateUniqueSlug({
        name,
        table: "hotels",
        organization_id,
        branch_id,
      });
    }

    const result = await save_with_images(
      req,
      "hotels",
      (db, cover, gallery) =>
        db.query(
          `UPDATE active_hotels SET
             branch_id = $1,
             destinations = $2,
             vendor = $3,
             name = $4,
             slug = $5,
             phone = $6,
             stars = $7,
             cover_image_link = $8,
             images_link = $9::jsonb,
             price_valid_from = $10,
             price_valid_to = $11,
             description = $12,
             updated_at = NOW()
           WHERE id = $13 AND organization_id = $14
           RETURNING *`,
          [
            branch_id || null,
            destinations,
            vendor,
            name.trim(),
            slug,
            phone || null,
            stars,
            cover,
            JSON.stringify(gallery),
            price_valid_from,
            price_valid_to,
            description || null,
            id,
            organization_id,
          ],
        ),
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Hotel not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Hotel updated successfully.",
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

export const update_hotel_status = async (req, res) => {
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
        message: "Invalid hotel ID.",
      });
    }

    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid hotel status.",
      });
    }

    const result = await pool.query(
      `UPDATE active_hotels
       SET status = $1, updated_at = NOW()
       WHERE id = $2 AND organization_id = $3
       RETURNING *`,
      [status, id, organization_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Hotel not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Hotel status updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_hotel_price = async (req, res) => {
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
        message: "Invalid hotel ID.",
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

    // Get existing hotel price
    const hotel = await db.query(
      `SELECT id, base_price, currency FROM active_hotels
       WHERE id = $1 AND organization_id = $2
       FOR UPDATE`,
      [id, organization_id],
    );

    if (!hotel.rowCount) {
      await db.query("ROLLBACK");

      return res.status(404).json({
        success: false,
        message: "Hotel not found.",
      });
    }

    const old_base_price = hotel.rows[0].base_price;

    const price_difference = base_price - old_base_price;

    const new_currency =
      currency?.toLowerCase() || hotel.rows[0].currency?.toLowerCase() || "inr";

    // Get associated itineraries
    const itineraries = await db.query(
      `SELECT i.id, i.base_price, i.currency
       FROM active_itineraries i
       JOIN itinerary_hotels relationship
         ON relationship.itinerary_id = i.id
       WHERE relationship.hotel_id = $1
         AND i.organization_id = $2
       ORDER BY i.id
       FOR UPDATE OF i`,
      [id, organization_id],
    );

    // Validate itinerary prices and currencies
    for (const itinerary of itineraries.rows) {
      if (
        itinerary.currency?.toLowerCase() !== new_currency ||
        hotel.rows[0].currency?.toLowerCase() !== new_currency
      ) {
        await db.query("ROLLBACK");

        return res.status(400).json({
          success: false,
          message: "Hotel and itinerary currencies must be the same.",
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

    // Update hotel price
    const result = await db.query(
      `UPDATE active_hotels SET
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
       WHERE id = ANY($2::uuid[])
       AND organization_id = $3
       AND $1 <> 0
       RETURNING id, name, base_price, currency`,
      [
        price_difference,
        itineraries.rows.map((itinerary) => itinerary.id),
        organization_id,
      ],
    );

    await db.query("COMMIT");

    return res.status(200).json({
      success: true,
      message: "Hotel price updated successfully.",
      data: {
        hotel: result.rows[0],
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

export const delete_hotel = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE hotels SET deleted_at = NOW()
       WHERE deleted_at IS NULL AND id = $1 AND organization_id = $2
       AND ($3::uuid IS NULL OR branch_id = $3)
       RETURNING *`,
      [id, req.user.organization_id, req.user.branch_id],
    );
    if (!result.rowCount) {
      return res.status(404).json({ success: false, message: "Hotel not found." });
    }
    return res.status(200).json({ success: true, message: "Hotel deleted successfully." });
  } catch (error) {
    if (error.code === "22P02") return res.status(400).json({ success: false, message: "Invalid hotel ID." });
    if (error.code === "23503") return res.status(409).json({ success: false, message: "This hotel is still in use." });
    return res.status(500).json({ success: false, message: "Could not delete this hotel." });
  }
};
