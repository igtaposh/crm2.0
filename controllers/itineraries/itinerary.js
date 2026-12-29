import { saveDocuments, saveDays, SectionError } from "./sections.js";
import { ImageError, save_with_images } from "../../utils/image_upload.js";
import pool from "../../config/db.js";
import { generateUniqueSlug } from "../../utils/generate_unique_slug.js";

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function validId(value) {
  return typeof value === "string" && uuid.test(value);
}
function validLines(lines) {
  return (
    Array.isArray(lines) &&
    lines.every((line) => typeof line === "string" && line.trim())
  );
}

// Only reusable package fields belong in the itinerary response.
const fields = `i.id, i.organization_id, i.branch_id, i.user_id, i.name, i.slug,
  i.cover_image_link, i.images_link, i.currency, i.base_price, i.inclusions,
  i.exclusions, i.notes, i.status, i.created_at, i.updated_at`;

async function readItineraries(
  db,
  organizationId,
  id = null,
  destinationId = null,
  user_id = null,
  branch_id = null,
) {
  const result = await db.query(
    `SELECT ${fields}, b.branch_name,
      COALESCE(u.name, i.deleted_user_name || ' (No longer available)') AS user_name,
      docs.policies,docs.terms,
      (SELECT count(*)::int FROM itinerary_days WHERE itinerary_id=i.id) AS total_days,
      COALESCE((SELECT json_agg(d ORDER BY d.visit_order) FROM (
        SELECT dest.*, rel.visit_order FROM itinerary_destinations rel
        JOIN destinations dest ON dest.id=rel.destination_id AND dest.organization_id=i.organization_id
        WHERE rel.itinerary_id=i.id
      ) d),'[]') AS destinations
     FROM active_itineraries i
     LEFT JOIN branches b ON b.id=i.branch_id AND b.organization_id=i.organization_id
     LEFT JOIN users u ON u.id=i.user_id AND u.organization_id=i.organization_id
     JOIN itinerary_documents docs ON docs.itinerary_id=i.id
     WHERE i.organization_id=$1 AND ($2::uuid IS NULL OR i.id=$2)
       AND ($4::uuid IS NULL OR i.user_id=$4)
       AND ($5::uuid IS NULL OR i.branch_id=$5)
       AND ($3::uuid IS NULL OR EXISTS (SELECT 1 FROM itinerary_destinations
         WHERE itinerary_id=i.id AND destination_id=$3))
     ORDER BY i.created_at DESC`,
    [organizationId, id, destinationId, user_id, branch_id],
  );
  return result.rows;
}

export async function list_itineraries(req, res) {
  const data = await readItineraries(
    pool,
    req.user.organization_id,
    null,
    null,
    req.user.id,
    req.user.branch_id,
  );
  res.json({ success: true, data });
}

export async function list_itineraries_by_destination(req, res) {
  if (!validId(req.params.id))
    return res.status(400).json({ message: "Invalid destination." });
  const data = await readItineraries(
    pool,
    req.user.organization_id,
    null,
    req.params.id,
    req.user.id,
    req.user.branch_id,
  );
  res.json({ success: true, data });
}

export async function get_itinerary(req, res) {
  if (!validId(req.params.id))
    return res.status(400).json({ message: "Invalid itinerary." });
  const org = req.user.organization_id;
  const [itinerary] = await readItineraries(
    pool,
    org,
    req.params.id,
    null,
    req.user.id,
    req.user.branch_id,
  );
  if (!itinerary)
    return res.status(404).json({ message: "Itinerary not found." });
  const days = await pool.query(
    "SELECT * FROM itinerary_days WHERE itinerary_id=$1 ORDER BY day_number",
    [itinerary.id],
  );
  res.json({
    success: true,
    data: {
      itinerary,
      destinations: itinerary.destinations,
      policies: itinerary.policies,
      terms: itinerary.terms,
      days: days.rows,
    },
  });
}

export function create_itinerary(req, res) {
  return saveItinerary(req, res, null);
}
export function update_itinerary(req, res) {
  if (!validId(req.params.id))
    return res.status(400).json({ message: "Invalid itinerary." });
  return saveItinerary(req, res, req.params.id);
}

export async function update_itinerary_price(req, res) {
  const { id } = req.params;
  const { base_price } = req.body;
  const { organization_id } = req.user;

  if (!validId(id))
    return res.status(400).json({ message: "Invalid itinerary." });
  if (
    !Number.isInteger(base_price) ||
    base_price < 0 ||
    base_price > 2147483647
  )
    return res.status(400).json({
      message: "Enter a non-negative whole itinerary price.",
    });

  const result = await pool.query(
    `UPDATE active_itineraries
     SET base_price=$1, updated_at=now()
     WHERE id=$2 AND organization_id=$3 AND user_id=$4
     RETURNING id, base_price, currency`,
    [base_price, id, organization_id, req.user.id],
  );
  if (!result.rowCount)
    return res.status(404).json({ message: "Itinerary not found." });

  return res.json({ success: true, data: result.rows[0] });
}

async function saveItinerary(req, res, id) {
  const { organization_id } = req.user;
  const {
    name,
    destination_ids,
    currency = "INR",
    base_price = 0,
    inclusions = [],
    exclusions = [],
    notes = null,
    images_link = [],
    cover_image_link,
  } = req.body || {};
  if (typeof name !== "string" || !name.trim() || name.trim().length > 200)
    return res
      .status(400)
      .json({ message: "Enter an itinerary name up to 200 characters." });
  if (
    !Array.isArray(destination_ids) ||
    !destination_ids.length ||
    !destination_ids.every(validId)
  )
    return res
      .status(400)
      .json({ message: "Choose at least one destination." });
  if (
    typeof currency !== "string" ||
    !/^[a-z]{3}$/i.test(currency) ||
    !Number.isInteger(base_price) ||
    base_price < 0 ||
    base_price > 2147483647
  )
    return res.status(400).json({
      message: "Enter a three-letter currency and a non-negative whole price.",
    });
  if (
    !validLines(inclusions) ||
    !validLines(exclusions) ||
    (notes !== null && typeof notes !== "string")
  )
    return res
      .status(400)
      .json({ message: "Check inclusions, exclusions and notes." });
  if (
    !Array.isArray(images_link) ||
    !images_link.every(
      (url) => typeof url === "string" && /^https?:\/\/\S+$/i.test(url),
    ) ||
    (cover_image_link != null &&
      (typeof cover_image_link !== "string" ||
        !/^https?:\/\/\S+$/i.test(cover_image_link)))
  )
    return res.status(400).json({ message: "Invalid itinerary image." });
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    let current;
    if (id) {
      const result = await db.query(
        `SELECT name,slug,branch_id FROM active_itineraries
         WHERE id=$1 AND organization_id=$2 AND user_id=$3
           AND branch_id IS NOT DISTINCT FROM $4::uuid FOR UPDATE`,
        [id, organization_id, req.user.id, req.user.branch_id],
      );
      current = result.rows[0];
      if (!current) throw new ImageError(404, "Itinerary not found.");
    }
    const branch_id = current ? current.branch_id : req.user.branch_id || null;
    const destinations = await db.query(
      `SELECT id FROM active_destinations WHERE organization_id=$1 AND id=ANY($2::uuid[])
       AND status='active' AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id=$3)`,
      [organization_id, destination_ids, branch_id],
    );
    if (destinations.rowCount !== destination_ids.length)
      throw new ImageError(400, "Choose distinct active destinations.");
    const slug =
      current?.name === name.trim()
        ? current.slug
        : await generateUniqueSlug({
            name,
            table: "itineraries",
            organization_id,
            branch_id,
            db,
          });
    const saved = await save_with_images(
      req,
      "itineraries",
      async (client, cover, gallery) => {
        const values = [
          name.trim(),
          slug,
          cover,
          JSON.stringify(gallery),
          currency.toLowerCase(),
          base_price,
          JSON.stringify(inclusions),
          JSON.stringify(exclusions),
          notes || null,
          organization_id,
        ];
        if (id)
          return client.query(
            `UPDATE active_itineraries SET name=$1,slug=$2,cover_image_link=$3,images_link=$4,
          currency=$5,base_price=$6,inclusions=$7,exclusions=$8,notes=$9,policy=NULL,term=NULL,updated_at=now()
         WHERE organization_id=$10 AND id=$11 RETURNING id`,
            [...values, id],
          );
        return client.query(
          `INSERT INTO itineraries(name,slug,cover_image_link,images_link,currency,base_price,
          inclusions,exclusions,notes,organization_id,branch_id,user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
          [...values, branch_id, req.user.id],
        );
      },
      db,
    );
    const itineraryId = saved.rows[0].id;
    if (id)
      await db.query(
        "DELETE FROM itinerary_destinations WHERE itinerary_id=$1",
        [id],
      );
    await db.query(
      `INSERT INTO itinerary_destinations(itinerary_id,destination_id,visit_order)
       SELECT $1,destination,position FROM unnest($2::uuid[]) WITH ORDINALITY AS route(destination,position)`,
      [itineraryId, destination_ids],
    );
    await saveDocuments(db, itineraryId, organization_id, branch_id, req.body);
    await saveDays(db, itineraryId, req.body.days, req.body.removed_day_ids);
    const [data] = await readItineraries(db, organization_id, itineraryId);
    await db.query("COMMIT");
    res.status(id ? 200 : 201).json({ success: true, data });
  } catch (error) {
    await db.query("ROLLBACK");
    if (error instanceof SectionError)
      return res.status(400).json({ success: false, message: error.message });
    if (error instanceof ImageError)
      return res
        .status(error.status)
        .json({ success: false, message: error.message });
    throw error;
  } finally {
    db.release();
  }
}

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
       WHERE id = $2 AND organization_id = $3 AND user_id = $4
       RETURNING *`,
      [status, id, organization_id, req.user.id],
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
       AND branch_id IS NOT DISTINCT FROM $3::uuid AND user_id = $4
       RETURNING *`,
      [id, req.user.organization_id, req.user.branch_id, req.user.id],
    );
    if (!result.rowCount) {
      return res
        .status(404)
        .json({ success: false, message: "Itinerary not found." });
    }
    return res
      .status(200)
      .json({ success: true, message: "Itinerary deleted successfully." });
  } catch (error) {
    if (error.code === "22P02")
      return res
        .status(400)
        .json({ success: false, message: "Invalid itinerary ID." });
    if (error.code === "23503")
      return res
        .status(409)
        .json({ success: false, message: "This itinerary is still in use." });
    return res
      .status(500)
      .json({ success: false, message: "Could not delete this itinerary." });
  }
};
