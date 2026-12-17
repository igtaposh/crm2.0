import cloudinary from "../config/cloudinary.js";
import pool from "../config/db.js";

// Claim only committed removals or expired uploads. A failed job becomes eligible again.
export async function cleanup_images() {
  const { rows } = await pool.query(
    `UPDATE image_uploads SET cleanup_at = NOW() + INTERVAL '10 minutes'
     WHERE public_id IN (
       SELECT public_id FROM image_uploads
       WHERE cleanup_at <= NOW()
       ORDER BY cleanup_at LIMIT 20 FOR UPDATE SKIP LOCKED
     ) RETURNING public_id, image_url, created_at`,
  );
  for (const { public_id, image_url, created_at } of rows) {
    try {
      if (image_url) {
        const references = await pool.query(
          ["hotels", "destinations", "transports", "itineraries"]
            .map(
              (table) =>
                `SELECT 1 FROM ${table} WHERE cover_image_link = $1 OR images_link ? $1`,
            )
            .join(" UNION ALL ") + " LIMIT 1",
          [image_url],
        );
        if (references.rowCount) continue;
      }
      const { result } = await cloudinary.uploader.destroy(public_id, {
        resource_type: "image",
        type: "upload",
        invalidate: true,
        timeout: 10000,
      });
      if (!["ok", "not found"].includes(result)) continue;
      // Recheck once the signed request can no longer recreate a removed asset.
      await pool.query(
        Date.now() - created_at.getTime() < 7200000
          ? "UPDATE image_uploads SET cleanup_at = created_at + INTERVAL '2 hours' WHERE public_id = $1"
          : "DELETE FROM image_uploads WHERE public_id = $1 AND cleanup_at IS NOT NULL",
        [public_id],
      );
    } catch {
      console.error("Image cleanup failed. Will retry.");
    }
  }
}

export function start_image_cleanup() {
  if (!cloudinary.config().api_secret) return;
  setInterval(() => {
    cleanup_images().catch(() => console.error("Image cleanup unavailable."));
  }, 60000).unref();
}
