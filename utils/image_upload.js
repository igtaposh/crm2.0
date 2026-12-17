import { timingSafeEqual } from "node:crypto";
import pool from "../config/db.js";
import cloudinary from "../config/cloudinary.js";

export class ImageError extends Error {
  constructor(
    status = 400,
    message = "Invalid or expired image. Please select it again.",
  ) {
    super(message);
    this.status = status;
  }
}

async function verify_image(db, upload, user, purpose, id) {
  const { public_id, version, signature } = upload || {};
  if (
    typeof public_id !== "string" ||
    !public_id.startsWith(`crm/${user.organization_id}/${purpose}/`) ||
    !Number.isSafeInteger(version) ||
    version <= 0 ||
    typeof signature !== "string" ||
    !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(signature)
  )
    throw new ImageError();

  const secret = cloudinary.config().api_secret;
  if (!secret) throw new ImageError(503, "Image verification unavailable.");
  const expected = cloudinary.utils.api_sign_request(
    { public_id, version },
    secret,
    signature.length === 64 ? "sha256" : "sha1",
    1,
  );
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(signature)))
    throw new ImageError();

  const pending = await db.query(
    `SELECT public_id FROM image_uploads
     WHERE public_id = $1 AND user_id = $2 AND organization_id = $3 AND purpose = $4
       AND record_id IS NOT DISTINCT FROM $5::uuid AND image_url IS NULL
       AND created_at > NOW() - INTERVAL '1 hour'
     FOR UPDATE`,
    [public_id, user.id, user.organization_id, purpose, id],
  );
  if (!pending.rowCount) throw new ImageError();

  let image;
  try {
    image = await cloudinary.api.resource(public_id, {
      resource_type: "image",
      type: "upload",
      timeout: 10000,
    });
  } catch (error) {
    if (error.http_code === 404 || error.error?.http_code === 404)
      throw new ImageError();
    throw new ImageError(503, "Could not verify the image. Please try again.");
  }
  if (
    image.public_id !== public_id ||
    image.version !== version ||
    image.resource_type !== "image" ||
    image.type !== "upload" ||
    !["jpg", "jpeg", "png", "webp"].includes(image.format) ||
    !Number.isSafeInteger(image.bytes) ||
    image.bytes <= 0 ||
    image.bytes > 5 * 1024 * 1024 ||
    typeof image.secure_url !== "string" ||
    !image.secure_url.startsWith("https://")
  )
    throw new ImageError();
  return image.secure_url;
}

// Itineraries already have a transaction spanning their relationship tables.
export async function save_with_images(req, purpose, save, transaction) {
  const id = req.params.id ?? null;
  const { cover_image_link, images_link, image_uploads = [] } = req.body;
  if (!Array.isArray(image_uploads) || image_uploads.length > 21)
    throw new ImageError();
  const db = transaction || (await pool.connect());
  try {
    if (!transaction) await db.query("BEGIN");
    let current = {};
    if (id) {
      const result = await db.query(
        `SELECT cover_image_link, images_link FROM ${purpose}
         WHERE id = $1 AND organization_id = $2 FOR UPDATE`,
        [id, req.user.organization_id],
      );
      if (!result.rowCount) throw new ImageError(404, "Record not found.");
      current = result.rows[0];
    }
    const cover =
      cover_image_link === undefined
        ? (current.cover_image_link ?? null)
        : cover_image_link;
    const gallery = images_link ?? current.images_link ?? [];
    const existing = new Set([
      current.cover_image_link,
      ...(current.images_link || []),
    ]);
    const added = [cover, ...gallery].filter(
      (url) => url != null && !existing.has(url),
    );
    if (
      added.length !== image_uploads.length ||
      new Set(added).size !== added.length
    )
      throw new ImageError();

    // Match every new URL exactly to an authoritative resource. Lock in stable order.
    const verified = new Map();
    const uploads = [...image_uploads].sort((a, b) =>
      String(a?.public_id).localeCompare(String(b?.public_id)),
    );
    for (const upload of uploads) {
      const url = await verify_image(db, upload, req.user, purpose, id);
      if (!added.includes(url) || verified.has(url)) throw new ImageError();
      verified.set(url, upload.public_id);
    }
    const result = await save(db, cover, gallery);
    for (const [url, public_id] of verified) {
      await db.query(
        `UPDATE image_uploads SET record_id = $1, image_url = $2, cleanup_at = NULL
         WHERE public_id = $3`,
        [result.rows[0].id, url, public_id],
      );
    }
    if (!transaction) await db.query("COMMIT");
    return result;
  } catch (error) {
    if (!transaction) await db.query("ROLLBACK");
    throw error;
  } finally {
    if (!transaction) db.release();
  }
}
