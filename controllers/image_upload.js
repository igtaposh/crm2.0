import { randomUUID } from "node:crypto";
import cloudinary, { upload_preset } from "../config/cloudinary.js";
import pool from "../config/db.js";
import { check_permission } from "../middlewares/auth.js";

const modules = new Map([
  ["hotels", "hotels"],
  ["destinations", "destinations"],
  ["transports", "transports"],
  ["itineraries", "itineraries"],
]);

export const authorize_upload = (req, res, next) => {
  const { purpose, record_id } = req.body || {};
  if (
    !modules.has(purpose) ||
    (record_id != null &&
      (typeof record_id !== "string" ||
        !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(record_id)))
  ) {
    return res
      .status(400)
      .json({ success: false, message: "Invalid image target." });
  }
  return check_permission(
    modules.get(purpose),
    record_id ? "update" : "create",
  )(req, res, next);
};

let preset_checked_until = 0;

async function signed_preset_available() {
  if (Date.now() < preset_checked_until) return true;
  try {
    const preset = await cloudinary.api.upload_preset(upload_preset, {
      timeout: 10000,
    });
    if (preset.unsigned !== false) return false;
    preset_checked_until = Date.now() + 5 * 60 * 1000;
    return true;
  } catch {
    return false;
  }
}

export const sign_upload = async (req, res) => {
  const { cloud_name, api_key, api_secret } = cloudinary.config();
  if (
    !cloud_name ||
    !api_key ||
    !api_secret ||
    !upload_preset ||
    !(await signed_preset_available())
  )
    return res
      .status(503)
      .json({ success: false, message: "Image uploads are unavailable." });

  const { purpose, record_id = null } = req.body;
  const { organization_id, id } = req.user;
  if (record_id) {
    const target = await pool.query(
      `SELECT id FROM ${purpose} WHERE id = $1 AND organization_id = $2`,
      [record_id, organization_id],
    );
    if (!target.rowCount)
      return res
        .status(404)
        .json({ success: false, message: "Record not found." });
  }
  const params = {
    timestamp: Math.floor(Date.now() / 1000),
    public_id: `crm/${organization_id}/${purpose}/${Math.floor(1000000000 + Math.random() * 9000000000)}`,
    upload_preset,
    overwrite: false,
  };
  const signature = cloudinary.utils.api_sign_request(params, api_secret);
  await pool.query(
    `INSERT INTO image_uploads (public_id, organization_id, user_id, purpose, record_id)
     VALUES ($1, $2, $3, $4, $5)`,
    [params.public_id, organization_id, id, purpose, record_id],
  );
  return res.json({
    success: true,
    data: { cloud_name, api_key, signature, ...params },
  });
};
