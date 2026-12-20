import { ImageError, save_with_images } from "../../utils/image_upload.js";
import pool from "../../config/db.js";
import { generateUniqueSlug } from "../../utils/generate_unique_slug.js";

const get_itinerary_relations = async (
  itinerary_ids,
  organization_id,
  db = pool,
) => {
  const destinations_by_itinerary = new Map();
  const hotels_by_itinerary = new Map();

  if (!itinerary_ids.length) {
    return { destinations_by_itinerary, hotels_by_itinerary };
  }

  const destinations = await db.query(
    `SELECT relationship.itinerary_id, relationship.visit_order, d.*
     FROM itinerary_destinations relationship
     JOIN destinations d ON d.id = relationship.destination_id
     JOIN itineraries i ON i.id = relationship.itinerary_id
     WHERE relationship.itinerary_id = ANY($1::uuid[])
       AND i.organization_id = $2
       AND d.organization_id = $2
     ORDER BY relationship.itinerary_id, relationship.visit_order`,
    [itinerary_ids, organization_id],
  );

  for (const row of destinations.rows) {
    const { itinerary_id, visit_order, ...destination } = row;
    if (!destinations_by_itinerary.has(itinerary_id)) {
      destinations_by_itinerary.set(itinerary_id, []);
    }
    destinations_by_itinerary
      .get(itinerary_id)
      .push({ ...destination, visit_order });
  }

  const hotels = await db.query(
    `SELECT relationship.itinerary_id, relationship.checkin_order, h.*
     FROM itinerary_hotels relationship
     JOIN hotels h ON h.id = relationship.hotel_id
     JOIN itineraries i ON i.id = relationship.itinerary_id
     WHERE relationship.itinerary_id = ANY($1::uuid[])
       AND i.organization_id = $2
       AND h.organization_id = $2
     ORDER BY relationship.itinerary_id, relationship.checkin_order`,
    [itinerary_ids, organization_id],
  );

  for (const row of hotels.rows) {
    const { itinerary_id, checkin_order, ...hotel } = row;
    if (!hotels_by_itinerary.has(itinerary_id)) {
      hotels_by_itinerary.set(itinerary_id, []);
    }
    hotels_by_itinerary.get(itinerary_id).push({ ...hotel, checkin_order });
  }

  return { destinations_by_itinerary, hotels_by_itinerary };
};

export const create_itinerary = async (req, res) => {
  const {
    branch_id,
    destination_ids,
    hotel_ids,
    transport,
    policy,
    term,
    name,
    start_date,
    end_date,
    adults,
    childs,
    cover_image_link,
    images_link,
    notes,
    base_price,
    currency,
    inclusions,
    exclusions,
  } = req.body || {};

  const organization_id = req.user.organization_id;
  const user_id = req.user.id;

  let db;
  let transaction_started = false;

  try {
    if (
      !branch_id ||
      !Array.isArray(destination_ids) ||
      !destination_ids.length ||
      !Array.isArray(hotel_ids) ||
      !name ||
      !start_date ||
      !end_date ||
      adults == null ||
      childs == null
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
      !destination_ids.every(
        (destination_id) =>
          typeof destination_id === "string" &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            destination_id,
          ),
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid destination IDs.",
      });
    }

    if (
      !hotel_ids.every(
        (hotel_id) =>
          typeof hotel_id === "string" &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            hotel_id,
          ),
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid hotel IDs.",
      });
    }

    if (
      new Set(
        destination_ids.map((destination_id) => destination_id.toLowerCase()),
      ).size !== destination_ids.length
    ) {
      return res.status(400).json({
        success: false,
        message: "Duplicate destination IDs are not allowed.",
      });
    }

    if (
      new Set(hotel_ids.map((hotel_id) => hotel_id.toLowerCase())).size !==
      hotel_ids.length
    ) {
      return res.status(400).json({
        success: false,
        message: "Duplicate hotel IDs are not allowed.",
      });
    }

    if (
      transport != null &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        transport,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid transport ID.",
      });
    }

    if (
      policy != null &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        policy,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid policy ID.",
      });
    }

    if (
      term != null &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        term,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid term ID.",
      });
    }

    if (typeof name !== "string" || !name.trim() || name.trim().length > 200) {
      return res.status(400).json({
        success: false,
        message: "Invalid itinerary name.",
      });
    }

    if (
      typeof start_date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(start_date) ||
      typeof end_date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(end_date) ||
      end_date < start_date
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid travel dates.",
      });
    }

    if (
      Number.isNaN(Date.parse(start_date)) ||
      Number.isNaN(Date.parse(end_date)) ||
      new Date(start_date).toISOString().slice(0, 10) !== start_date ||
      new Date(end_date).toISOString().slice(0, 10) !== end_date ||
      start_date.startsWith("0000") ||
      end_date.startsWith("0000")
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid calendar dates.",
      });
    }

    const date_check = await pool.query(
      `SELECT $1::date >= CURRENT_DATE AS is_valid`,
      [start_date],
    );

    if (!date_check.rows[0].is_valid) {
      return res.status(400).json({
        success: false,
        message: "Start date cannot be in the past.",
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

    if (
      cover_image_link != null &&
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

    if (notes != null && typeof notes !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid notes.",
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

    if (
      inclusions != null &&
      (!Array.isArray(inclusions) ||
        !inclusions.every((item) => typeof item === "string" && item.trim()))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid inclusions.",
      });
    }

    if (
      exclusions != null &&
      (!Array.isArray(exclusions) ||
        !exclusions.every((item) => typeof item === "string" && item.trim()))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid exclusions.",
      });
    }

    // Check branch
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

    // Check user
    const user = await pool.query(
      `SELECT id FROM users
       WHERE id = $1 AND organization_id = $2`,
      [user_id, organization_id],
    );

    if (!user.rowCount) {
      return res.status(400).json({
        success: false,
        message: "Invalid user.",
      });
    }

    const destinations = await pool.query(
      `SELECT id FROM active_destinations
       WHERE id = ANY($1::uuid[])
         AND organization_id = $2
         AND (branch_id IS NULL OR branch_id = $3)
         AND status = 'active'`,
      [destination_ids, organization_id, branch_id],
    );

    if (destinations.rowCount !== destination_ids.length) {
      return res.status(400).json({
        success: false,
        message: "One or more destinations are invalid or inactive.",
      });
    }

    let hotels = { rows: [] };
    if (hotel_ids.length) {
      hotels = await pool.query(
        `SELECT id, destinations, currency FROM active_hotels
         WHERE id = ANY($1::uuid[])
           AND organization_id = $2
           AND (branch_id IS NULL OR branch_id = $3)
           AND status = 'active'`,
        [hotel_ids, organization_id, branch_id],
      );

      if (hotels.rowCount !== hotel_ids.length) {
        return res.status(400).json({
          success: false,
          message: "One or more hotels are invalid or inactive.",
        });
      }

      const selected_destinations = new Set(
        destination_ids.map((destination_id) => destination_id.toLowerCase()),
      );
      const itinerary_currency = currency?.toLowerCase() || "inr";

      for (const hotel_details of hotels.rows) {
        if (
          !selected_destinations.has(hotel_details.destinations.toLowerCase())
        ) {
          return res.status(400).json({
            success: false,
            message:
              "Every selected hotel must belong to a selected destination.",
          });
        }

        if (
          (hotel_details.currency?.toLowerCase() || "inr") !==
          itinerary_currency
        ) {
          return res.status(400).json({
            success: false,
            message: "Hotel and itinerary currencies must be the same.",
          });
        }
      }
    }

    // Check transport
    if (transport) {
      const transport_details = await pool.query(
        `SELECT id FROM active_transports
         WHERE id = $1
         AND organization_id = $2
         AND (branch_id IS NULL OR branch_id = $3)
         AND LOWER(currency) = $4
         AND status = 'active'`,
        [transport, organization_id, branch_id, currency?.toLowerCase() || "inr"],
      );

      if (!transport_details.rowCount) {
        return res.status(400).json({
          success: false,
          message: "Check the transport status, branch and currency.",
        });
      }
    }

    // Check policy
    if (policy) {
      const policy_details = await pool.query(
        `SELECT id FROM active_policies
         WHERE id = $1
         AND organization_id = $2
         AND status = 'active'`,
        [policy, organization_id],
      );

      if (!policy_details.rowCount) {
        return res.status(400).json({
          success: false,
          message: "Invalid or inactive policy.",
        });
      }
    }

    // Check term
    if (term) {
      const term_details = await pool.query(
        `SELECT id FROM active_terms
         WHERE id = $1
         AND organization_id = $2
         AND status = 'active'`,
        [term, organization_id],
      );

      if (!term_details.rowCount) {
        return res.status(400).json({
          success: false,
          message: "Invalid or inactive term.",
        });
      }
    }

    const slug = await generateUniqueSlug({
      name: name,
      table: "itineraries",
      organization_id,
      branch_id,
    });

    db = await pool.connect();
    await db.query("BEGIN");
    transaction_started = true;

    const result = await save_with_images(
      req,
      "itineraries",
      (db, cover, gallery) =>
        db.query(
          `INSERT INTO itineraries
           (
             organization_id,
             branch_id,
             user_id,
             transport,
             policy,
             term,
             name,
             slug,
             start_date,
             end_date,
             adults,
             childs,
             cover_image_link,
             images_link,
             notes,
             base_price,
             currency,
             inclusions,
             exclusions
           )
           VALUES (
             $1, $2, $3, $4, $5, $6,
             $7, $8, $9, $10, $11, $12,
             $13, $14::jsonb, $15, $16, $17,
             $18::jsonb, $19::jsonb
           )
           RETURNING *`,
          [
            organization_id,
            branch_id,
            user_id,
            transport || null,
            policy || null,
            term || null,
            name.trim(),
            slug,
            start_date,
            end_date,
            adults,
            childs,
            cover,
            JSON.stringify(gallery),
            notes || null,
            base_price ?? 0,
            currency?.toLowerCase() || "inr",
            JSON.stringify(inclusions || []),
            JSON.stringify(exclusions || []),
          ],
        ),
      db,
    );

    const itinerary = result.rows[0];
    for (let index = 0; index < destination_ids.length; index += 1) {
      await db.query(
        `INSERT INTO itinerary_destinations
         (itinerary_id, destination_id, visit_order)
         VALUES ($1, $2, $3)`,
        [itinerary.id, destination_ids[index], index + 1],
      );
    }

    for (let index = 0; index < hotel_ids.length; index += 1) {
      await db.query(
        `INSERT INTO itinerary_hotels
         (itinerary_id, hotel_id, checkin_order)
         VALUES ($1, $2, $3)`,
        [itinerary.id, hotel_ids[index], index + 1],
      );
    }

    const relations = await get_itinerary_relations(
      [itinerary.id],
      organization_id,
      db,
    );
    const itinerary_data = {
      ...itinerary,
      destinations: relations.destinations_by_itinerary.get(itinerary.id) || [],
      hotels: relations.hotels_by_itinerary.get(itinerary.id) || [],
    };

    await db.query("COMMIT");
    transaction_started = false;

    return res.status(201).json({
      success: true,
      message: "Itinerary created successfully.",
      data: itinerary_data,
    });
  } catch (error) {
    if (db && transaction_started) {
      try {
        await db.query("ROLLBACK");
      } catch (rollback_error) {
        console.error(rollback_error);
      }
    }

    if (error instanceof ImageError)
      return res.status(error.status).json({ success: false, message: error.message });
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  } finally {
    if (db) {
      db.release();
    }
  }
};

export const list_itineraries = async (req, res) => {
  const organization_id = req.user.organization_id;

  try {
    const result = await pool.query(
      `SELECT
         i.*,
         b.branch_name,
         COALESCE(u.name, i.deleted_user_name || ' (No longer available)') AS user_name,
         t.vehicle_name AS transport_name, t.deleted_at AS transport_name_deleted_at,
         p.title AS policy_title, p.deleted_at AS policy_title_deleted_at,
         tr.title AS term_title, tr.deleted_at AS term_title_deleted_at,
         (i.adults + i.childs) AS total_passengers,
         (i.end_date - i.start_date + 1) AS total_days,
         (i.end_date - i.start_date) AS total_nights
       FROM active_itineraries i
       JOIN branches b ON b.id = i.branch_id
         AND b.organization_id = i.organization_id
       LEFT JOIN users u ON u.id = i.user_id
         AND u.organization_id = i.organization_id
       LEFT JOIN transports t ON t.id = i.transport
         AND t.organization_id = i.organization_id
       LEFT JOIN policies p ON p.id = i.policy
         AND p.organization_id = i.organization_id
       LEFT JOIN terms tr ON tr.id = i.term
         AND tr.organization_id = i.organization_id
       WHERE i.organization_id = $1
       ORDER BY i.created_at DESC`,
      [organization_id],
    );

    const relations = await get_itinerary_relations(
      result.rows.map((itinerary) => itinerary.id),
      organization_id,
    );
    const itineraries = result.rows.map((itinerary) => ({
      ...itinerary,
      destinations: relations.destinations_by_itinerary.get(itinerary.id) || [],
      hotels: relations.hotels_by_itinerary.get(itinerary.id) || [],
    }));

    return res.status(200).json({
      success: true,
      message: "Itineraries fetched successfully.",
      data: itineraries,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const get_itinerary = async (req, res) => {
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
        message: "Invalid itinerary ID.",
      });
    }

    const result = await pool.query(
      `SELECT
         i.*,
         b.branch_name,
         COALESCE(u.name, i.deleted_user_name || ' (No longer available)') AS user_name,
         (i.adults + i.childs) AS total_passengers,
         (i.end_date - i.start_date + 1) AS total_days,
         (i.end_date - i.start_date) AS total_nights
       FROM active_itineraries i
       JOIN branches b ON b.id = i.branch_id
         AND b.organization_id = i.organization_id
       LEFT JOIN users u ON u.id = i.user_id
         AND u.organization_id = i.organization_id
       WHERE i.id = $1 AND i.organization_id = $2`,
      [id, organization_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Itinerary not found.",
      });
    }

    const itinerary = result.rows[0];

    const relations = await get_itinerary_relations(
      [itinerary.id],
      organization_id,
    );

    const transport = await pool.query(
      `SELECT * FROM transports
       WHERE id = $1 AND organization_id = $2`,
      [itinerary.transport, organization_id],
    );

    const policy = await pool.query(
      `SELECT * FROM policies
       WHERE id = $1 AND organization_id = $2`,
      [itinerary.policy, organization_id],
    );

    const term = await pool.query(
      `SELECT * FROM terms
       WHERE id = $1 AND organization_id = $2`,
      [itinerary.term, organization_id],
    );

    return res.status(200).json({
      success: true,
      message: "Itinerary fetched successfully.",
      data: {
        itinerary,
        destinations:
          relations.destinations_by_itinerary.get(itinerary.id) || [],
        hotels: relations.hotels_by_itinerary.get(itinerary.id) || [],
        transport: transport.rows[0] || null,
        policy: policy.rows[0] || null,
        term: term.rows[0] || null,
      },
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_itineraries_by_destination = async (req, res) => {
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
         i.*,
         d.title AS destination_name,
         (i.end_date - i.start_date + 1) AS total_days,
         (i.end_date - i.start_date) AS total_nights
       FROM active_itineraries i
       JOIN destinations d ON d.id = $2
         AND d.organization_id = i.organization_id
       WHERE i.organization_id = $1
       AND EXISTS (
         SELECT 1 FROM itinerary_destinations relationship
         WHERE relationship.itinerary_id = i.id
           AND relationship.destination_id = $2
       )
       ORDER BY i.created_at DESC`,
      [organization_id, destination_id],
    );

    const relations = await get_itinerary_relations(
      result.rows.map((itinerary) => itinerary.id),
      organization_id,
    );
    const itineraries = result.rows.map((itinerary) => ({
      ...itinerary,
      destinations: relations.destinations_by_itinerary.get(itinerary.id) || [],
      hotels: relations.hotels_by_itinerary.get(itinerary.id) || [],
    }));

    return res.status(200).json({
      success: true,
      message: "Itineraries fetched successfully.",
      data: itineraries,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_itinerary = async (req, res) => {
  const { id } = req.params;

  const {
    branch_id,
    destination_ids,
    hotel_ids,
    transport,
    policy,
    term,
    name,
    start_date,
    end_date,
    adults,
    childs,
    cover_image_link,
    images_link,
    notes,
    base_price,
    currency,
    inclusions,
    exclusions,
  } = req.body || {};

  const organization_id = req.user.organization_id;

  let db;
  let transaction_started = false;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid itinerary ID.",
      });
    }

    if (
      !branch_id ||
      !Array.isArray(destination_ids) ||
      !destination_ids.length ||
      !Array.isArray(hotel_ids) ||
      !name ||
      !start_date ||
      !end_date ||
      adults == null ||
      childs == null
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
      !destination_ids.every(
        (destination_id) =>
          typeof destination_id === "string" &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            destination_id,
          ),
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid destination IDs.",
      });
    }

    if (
      !hotel_ids.every(
        (hotel_id) =>
          typeof hotel_id === "string" &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            hotel_id,
          ),
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid hotel IDs.",
      });
    }

    if (
      new Set(
        destination_ids.map((destination_id) => destination_id.toLowerCase()),
      ).size !== destination_ids.length
    ) {
      return res.status(400).json({
        success: false,
        message: "Duplicate destination IDs are not allowed.",
      });
    }

    if (
      new Set(hotel_ids.map((hotel_id) => hotel_id.toLowerCase())).size !==
      hotel_ids.length
    ) {
      return res.status(400).json({
        success: false,
        message: "Duplicate hotel IDs are not allowed.",
      });
    }

    if (
      transport != null &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        transport,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid transport ID.",
      });
    }

    if (
      policy != null &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        policy,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid policy ID.",
      });
    }

    if (
      term != null &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        term,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid term ID.",
      });
    }

    if (typeof name !== "string" || !name.trim() || name.trim().length > 200) {
      return res.status(400).json({
        success: false,
        message: "Invalid itinerary name.",
      });
    }

    if (
      typeof start_date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(start_date) ||
      typeof end_date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(end_date) ||
      end_date < start_date
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid travel dates.",
      });
    }

    if (
      Number.isNaN(Date.parse(start_date)) ||
      Number.isNaN(Date.parse(end_date)) ||
      new Date(start_date).toISOString().slice(0, 10) !== start_date ||
      new Date(end_date).toISOString().slice(0, 10) !== end_date ||
      start_date.startsWith("0000") ||
      end_date.startsWith("0000")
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

    if (
      cover_image_link != null &&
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

    if (notes != null && typeof notes !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid notes.",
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
      inclusions != null &&
      (!Array.isArray(inclusions) ||
        !inclusions.every((item) => typeof item === "string" && item.trim()))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid inclusions.",
      });
    }

    if (
      exclusions != null &&
      (!Array.isArray(exclusions) ||
        !exclusions.every((item) => typeof item === "string" && item.trim()))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid exclusions.",
      });
    }

    // Check existing itinerary
    const itinerary = await pool.query(
      `SELECT id, name, slug, branch_id, base_price, currency, start_date
       FROM active_itineraries
       WHERE id = $1 AND organization_id = $2`,
      [id, organization_id],
    );

    if (!itinerary.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Itinerary not found.",
      });
    }

    // Check branch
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

    // Check destination
    const destinations = await pool.query(
      `SELECT id FROM active_destinations
       WHERE id = ANY($1::uuid[])
         AND organization_id = $2
         AND (branch_id IS NULL OR branch_id = $3)
         AND status = 'active'`,
      [destination_ids, organization_id, branch_id],
    );

    if (destinations.rowCount !== destination_ids.length) {
      return res.status(400).json({
        success: false,
        message: "One or more destinations are invalid or inactive.",
      });
    }

    let hotels = { rows: [] };
    if (hotel_ids.length) {
      hotels = await pool.query(
        `SELECT id, destinations, currency FROM active_hotels
         WHERE id = ANY($1::uuid[])
           AND organization_id = $2
           AND (branch_id IS NULL OR branch_id = $3)
           AND status = 'active'`,
        [hotel_ids, organization_id, branch_id],
      );

      if (hotels.rowCount !== hotel_ids.length) {
        return res.status(400).json({
          success: false,
          message: "One or more hotels are invalid or inactive.",
        });
      }

      const selected_destinations = new Set(
        destination_ids.map((destination_id) => destination_id.toLowerCase()),
      );
      const itinerary_currency = currency?.toLowerCase() || "inr";

      for (const hotel_details of hotels.rows) {
        if (
          !selected_destinations.has(hotel_details.destinations.toLowerCase())
        ) {
          return res.status(400).json({
            success: false,
            message:
              "Every selected hotel must belong to a selected destination.",
          });
        }

        if (hotel_details.currency?.toLowerCase() !== itinerary_currency) {
          return res.status(400).json({
            success: false,
            message: "Hotel and itinerary currencies must be the same.",
          });
        }
      }
    }

    // Check transport
    if (transport) {
      const transport_details = await pool.query(
        `SELECT id FROM active_transports
         WHERE id = $1
         AND organization_id = $2
         AND (branch_id IS NULL OR branch_id = $3)
         AND LOWER(currency) = $4
         AND status = 'active'`,
        [transport, organization_id, branch_id, currency?.toLowerCase() || "inr"],
      );

      if (!transport_details.rowCount) {
        return res.status(400).json({
          success: false,
          message: "Check the transport status, branch and currency.",
        });
      }
    }

    // Check policy
    if (policy) {
      const policy_details = await pool.query(
        `SELECT id FROM active_policies
         WHERE id = $1
         AND organization_id = $2
         AND status = 'active'`,
        [policy, organization_id],
      );

      if (!policy_details.rowCount) {
        return res.status(400).json({
          success: false,
          message: "Invalid or inactive policy.",
        });
      }
    }

    // Check term
    if (term) {
      const term_details = await pool.query(
        `SELECT id FROM active_terms
         WHERE id = $1
         AND organization_id = $2
         AND status = 'active'`,
        [term, organization_id],
      );

      if (!term_details.rowCount) {
        return res.status(400).json({
          success: false,
          message: "Invalid or inactive term.",
        });
      }
    }

    const new_currency = currency?.toLowerCase() || "inr";
    const old_hotel_mappings = await pool.query(
      `SELECT hotel_id FROM itinerary_hotels
       WHERE itinerary_id = $1
       ORDER BY hotel_id`,
      [id],
    );
    const old_hotel_ids = old_hotel_mappings.rows.map((row) =>
      row.hotel_id.toLowerCase(),
    );
    const locked_hotel_ids = [
      ...new Set([
        ...old_hotel_ids,
        ...hotel_ids.map((hotel_id) => hotel_id.toLowerCase()),
      ]),
    ].sort();

    db = await pool.connect();
    await db.query("BEGIN");
    transaction_started = true;

    let locked_hotels = { rows: [] };
    if (locked_hotel_ids.length) {
      locked_hotels = await db.query(
        `SELECT id, organization_id, branch_id, destinations,
                base_price, currency, status
         FROM active_hotels
         WHERE id = ANY($1::uuid[])
         ORDER BY id
         FOR UPDATE`,
        [locked_hotel_ids],
      );
    }

    if (locked_hotels.rowCount !== locked_hotel_ids.length) {
      await db.query("ROLLBACK");
      transaction_started = false;
      return res.status(409).json({
        success: false,
        message: "A hotel associated with this itinerary is unavailable.",
      });
    }

    const locked_hotels_by_id = new Map(
      locked_hotels.rows.map((hotel_details) => [
        hotel_details.id.toLowerCase(),
        hotel_details,
      ]),
    );
    const new_hotels = hotel_ids.map((hotel_id) =>
      locked_hotels_by_id.get(hotel_id.toLowerCase()),
    );

    for (const hotel_details of new_hotels) {
      if (
        hotel_details.organization_id.toLowerCase() !==
          organization_id.toLowerCase() ||
        hotel_details.status !== "active" ||
        (hotel_details.branch_id &&
          hotel_details.branch_id.toLowerCase() !== branch_id.toLowerCase()) ||
        !destination_ids.some(
          (destination_id) =>
            destination_id.toLowerCase() ===
            hotel_details.destinations.toLowerCase(),
        ) ||
        (hotel_details.currency?.toLowerCase() || "inr") !== new_currency
      ) {
        await db.query("ROLLBACK");
        transaction_started = false;
        return res.status(400).json({
          success: false,
          message: "One or more hotels are invalid for this itinerary.",
        });
      }
    }

    const current_itinerary_result = await db.query(
      `SELECT id, name, slug, branch_id, base_price, currency, start_date
       FROM active_itineraries
       WHERE id = $1 AND organization_id = $2
       FOR UPDATE`,
      [id, organization_id],
    );

    if (!current_itinerary_result.rowCount) {
      await db.query("ROLLBACK");
      transaction_started = false;
      return res.status(404).json({
        success: false,
        message: "Itinerary not found.",
      });
    }

    const current_itinerary = current_itinerary_result.rows[0];
    const current_itinerary_currency =
      current_itinerary.currency?.toLowerCase() || "inr";
    const current_hotel_mappings = await db.query(
      `SELECT hotel_id FROM itinerary_hotels
       WHERE itinerary_id = $1
       ORDER BY hotel_id`,
      [id],
    );
    const current_hotel_ids = current_hotel_mappings.rows.map((row) =>
      row.hotel_id.toLowerCase(),
    );

    if (current_hotel_ids.join(",") !== old_hotel_ids.join(",")) {
      await db.query("ROLLBACK");
      transaction_started = false;
      return res.status(409).json({
        success: false,
        message:
          "The itinerary hotels changed during the request. Please retry.",
      });
    }

    const old_hotels = old_hotel_ids.map((hotel_id) =>
      locked_hotels_by_id.get(hotel_id),
    );

    for (const hotel_details of old_hotels) {
      if (
        hotel_details.organization_id.toLowerCase() !==
          organization_id.toLowerCase() ||
        (hotel_details.branch_id &&
          hotel_details.branch_id.toLowerCase() !==
            current_itinerary.branch_id.toLowerCase()) ||
        (hotel_details.currency?.toLowerCase() || "inr") !==
          current_itinerary_currency
      ) {
        await db.query("ROLLBACK");
        transaction_started = false;
        return res.status(409).json({
          success: false,
          message: "An existing hotel has incompatible ownership or currency.",
        });
      }
    }

    if (old_hotels.length && current_itinerary_currency !== new_currency) {
      await db.query("ROLLBACK");
      transaction_started = false;
      return res.status(400).json({
        success: false,
        message: "Currency cannot change while existing hotels are selected.",
      });
    }

    const old_hotels_total = old_hotels.reduce(
      (total, hotel_details) => total + hotel_details.base_price,
      0,
    );
    const new_hotels_total = new_hotels.reduce(
      (total, hotel_details) => total + hotel_details.base_price,
      0,
    );
    const hotel_price_difference = new_hotels_total - old_hotels_total;
    const new_base_price = base_price + hotel_price_difference;

    if (
      !Number.isInteger(new_base_price) ||
      new_base_price < 0 ||
      new_base_price > 2147483647
    ) {
      await db.query("ROLLBACK");
      transaction_started = false;
      return res.status(400).json({
        success: false,
        message: "Invalid resulting itinerary price.",
      });
    }

    const current_date = await db.query("SELECT CURRENT_DATE::text AS today");
    if (
      start_date < current_date.rows[0].today &&
      start_date !== current_itinerary.start_date
    ) {
      await db.query("ROLLBACK");
      transaction_started = false;
      return res.status(400).json({
        success: false,
        message: "Start date cannot be changed to a past date.",
      });
    }

    let slug = current_itinerary.slug;
    if (
      current_itinerary.name !== name.trim() ||
      current_itinerary.branch_id !== branch_id
    ) {
      slug = await generateUniqueSlug({
        name,
        table: "itineraries",
        organization_id,
        branch_id,
        db,
      });
    }

    const result = await save_with_images(
      req,
      "itineraries",
      (db, cover, gallery) =>
        db.query(
          `UPDATE active_itineraries SET
             branch_id = $1,
             transport = $2,
             policy = $3,
             term = $4,
             name = $5,
             slug = $6,
             start_date = $7,
             end_date = $8,
             adults = $9,
             childs = $10,
             cover_image_link = $11,
             images_link = $12::jsonb,
             notes = $13,
             base_price = $14,
             currency = $15,
             inclusions = $16::jsonb,
             exclusions = $17::jsonb,
             updated_at = NOW()
           WHERE id = $18 AND organization_id = $19
           RETURNING *`,
          [
            branch_id,
            transport || null,
            policy || null,
            term || null,
            name.trim(),
            slug,
            start_date,
            end_date,
            adults,
            childs,
            cover,
            JSON.stringify(gallery),
            notes || null,
            new_base_price,
            new_currency,
            JSON.stringify(inclusions || []),
            JSON.stringify(exclusions || []),
            id,
            organization_id,
          ],
        ),
      db,
    );

    await db.query(
      "DELETE FROM itinerary_destinations WHERE itinerary_id = $1",
      [id],
    );
    await db.query("DELETE FROM itinerary_hotels WHERE itinerary_id = $1", [
      id,
    ]);

    for (let index = 0; index < destination_ids.length; index += 1) {
      await db.query(
        `INSERT INTO itinerary_destinations
         (itinerary_id, destination_id, visit_order)
         VALUES ($1, $2, $3)`,
        [id, destination_ids[index], index + 1],
      );
    }

    for (let index = 0; index < hotel_ids.length; index += 1) {
      await db.query(
        `INSERT INTO itinerary_hotels
         (itinerary_id, hotel_id, checkin_order)
         VALUES ($1, $2, $3)`,
        [id, hotel_ids[index], index + 1],
      );
    }

    const relations = await get_itinerary_relations([id], organization_id, db);
    const itinerary_data = {
      ...result.rows[0],
      destinations: relations.destinations_by_itinerary.get(id) || [],
      hotels: relations.hotels_by_itinerary.get(id) || [],
    };

    await db.query("COMMIT");
    transaction_started = false;

    return res.status(200).json({
      success: true,
      message: "Itinerary updated successfully.",
      data: itinerary_data,
    });
  } catch (error) {
    if (db && transaction_started) {
      try {
        await db.query("ROLLBACK");
      } catch (rollback_error) {
        console.error(rollback_error);
      }
    }

    if (error instanceof ImageError)
      return res.status(error.status).json({ success: false, message: error.message });
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  } finally {
    if (db) {
      db.release();
    }
  }
};

export const update_itinerary_status = async (req, res) => {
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
        message: "Invalid itinerary ID.",
      });
    }

    if (!["active", "inactive", "suspended"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid itinerary status.",
      });
    }

    const result = await pool.query(
      `UPDATE active_itineraries SET
         status = $1,
         updated_at = NOW()
       WHERE id = $2 AND organization_id = $3
       RETURNING *`,
      [status, id, organization_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Itinerary not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Itinerary status updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const delete_itinerary = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE itineraries SET deleted_at = NOW()
       WHERE deleted_at IS NULL AND id = $1 AND organization_id = $2
       AND ($3::uuid IS NULL OR branch_id = $3)
       RETURNING *`,
      [id, req.user.organization_id, req.user.branch_id],
    );
    if (!result.rowCount) {
      return res.status(404).json({ success: false, message: "Itinerary not found." });
    }
    return res.status(200).json({ success: true, message: "Itinerary deleted successfully." });
  } catch (error) {
    if (error.code === "22P02") return res.status(400).json({ success: false, message: "Invalid itinerary ID." });
    if (error.code === "23503") return res.status(409).json({ success: false, message: "This itinerary is still in use." });
    return res.status(500).json({ success: false, message: "Could not delete this itinerary." });
  }
};
