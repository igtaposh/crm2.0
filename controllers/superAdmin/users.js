import bcrypt from "bcryptjs";
import pool from "../../config/db.js";
import { generateUniqueSlug } from "../../utils/generate_unique_slug.js";

export const create_admin_user = async (req, res) => {
  const { name, email, phone, password_hash, designation } = req.body;
  const organization_id = req.params.id;

  let db;
  try {
    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 150 ||
      !email ||
      !password_hash
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields.",
      });
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        organization_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid organization ID.",
      });
    }

    if (
      typeof email !== "string" ||
      email.length > 255 ||
      !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter valid email.",
      });
    }

    if (phone) {
      if (!/^[6-9]\d{9}$/.test(phone)) {
        return res.status(400).json({
          success: false,
          message: "Please enter valid phone.",
        });
      }
    }
    if (
      typeof password_hash !== "string" ||
      Buffer.byteLength(password_hash, "utf8") > 72 ||
      !/^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(password_hash)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Password must contain at least 8 characters, one uppercase letter, one number and one special character.",
      });
    }

    const email_address = email.toLowerCase();
    const hashed_password = await bcrypt.hash(
      password_hash,
      Number(process.env.SALT_ROUNDS),
    );

    const existing = await pool.query(
      "SELECT id FROM users WHERE LOWER(email) = $1",
      [email_address],
    );
    if (existing.rowCount > 0) {
      return res
        .status(409)
        .json({ success: false, message: "Email is already in use." });
    }

    const organization = await pool.query(
      "SELECT id FROM organizations WHERE id = $1 AND status = 'active'",
      [organization_id],
    );
    if (!organization.rowCount) {
      return res
        .status(404)
        .json({ success: false, message: "Active organization not found." });
    }

    const slug = await generateUniqueSlug({
      name,
      table: "users",
      organization_id,
    });

    db = await pool.connect();
    await db.query("BEGIN");
    const result = await db.query(
      `INSERT INTO users
           (organization_id, name, email, phone, password_hash, role, designation, slug)
         VALUES ($1, $2, $3, $4, $5, 'admin', $6, $7)
         RETURNING id, organization_id, name, email, phone, role, designation`,
      [
        organization_id,
        name,
        email_address,
        phone || null,
        hashed_password,
        designation || null,
        slug,
      ],
    );
    const user = result.rows[0];

    const actions = ["create", "read", "update", "delete"];

    const modules = ["users", "branches", "organization", "permissions"];

    for (const module of modules) {
      for (const action of actions) {
        const { rowCount } = await db.query(
          `SELECT id FROM permissions WHERE module = $1 AND action = $2`,
          [module, action],
        );
        if (rowCount == 0) {
          const { rows } = await db.query(
            `INSERT INTO permissions ( module, action) VALUES ($1, $2) RETURNING id `,
            [module, action],
          );
          await db.query(
            `INSERT INTO user_permissions (user_id, permission_id) VALUES ($1, $2) `,
            [user.id, rows[0].id],
          );
        }
      }
    }

    await db.query("COMMIT");
    return res.status(201).json({
      success: true,
      message: "User created successfully. Please verify your email.",
      data: user,
    });
  } catch (error) {
    if (db) await db.query("ROLLBACK");
    console.log(error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error." });
  } finally {
    if (db) db.release();
  }
};
